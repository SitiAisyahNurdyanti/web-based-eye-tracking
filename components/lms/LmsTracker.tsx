"use client";

// Perekam sesi LMS. Dipasang di app/lms/layout.tsx sehingga kamera, model dan
// log TIDAK restart saat peserta pindah halaman (navigasi Next.js di sisi klien).
//
// Alur: kalibrasi -> test grid -> "Mulai Tugas LMS" (URL: /lms?cal=..&pid=..&model=..)
//   1. Layar persiapan: cek wajah, model dilatih dari data kalibrasi tab ini.
//   2. Mulai tugas: layar penuh, halaman LMS tampil, setiap frame dicatat.
//   3. Peserta menjalankan daftar tugas (dibacakan operator): Jadwal -> Course A (IMK)
//      -> unduh materi Konten 4 -> Tugas -> Kumpulkan (akhir sesi) -> unduh CSV.

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import WebcamFaceLandmarker from "@/components/WebcamFaceLandmarker";
import { useFaceValidLog } from "@/hooks/useFaceValidLog";
import { exitFullscreen } from "@/hooks/useFullscreenGuard";
import {
  LMS_GAZE_MODEL,
  GAZE_FILTER,
  GAZE_MODELS,
  VIDEO_RESOLUTIONS,
} from "@/lib/eyetracking/config";
import { downloadCsv, downloadText } from "@/lib/eyetracking/csv";
import { headPitchDeg, headYawDeg } from "@/lib/eyetracking/headPose";
import { parseSessionSetup, readSessionSetupRaw } from "@/lib/eyetracking/sessionSetup";
import type { EyeTrackingFrame } from "@/lib/eyetracking/types";
import { epochNow, formatSessionTime } from "@/lib/eyetracking/utils";
import { FEATURE_NAMES, frameFeatures } from "@/lib/gaze/features";
import { isGazeModelKind, predictGaze } from "@/lib/gaze/models";
import { OneEuroFilter2D } from "@/lib/gaze/oneEuro";
import { parseTrainingSet, readTrainingRaw, trainGazeModel } from "@/lib/gaze/training";
import { liveLog } from "@/lib/liveLog";
import { AOI_NONE, LMS_ROUTES, LMS_TASK_STEPS, LMS_TASK_TEXT } from "@/lib/lms/config";
import {
  aoiAt,
  buildAoiCsv,
  buildEventsCsv,
  buildGazeCsv,
  snapshotAoiRects,
  type AoiRectRow,
  type GazeLogRow,
  type LmsEvent,
  type LmsEventType,
  type LmsSessionMeta,
} from "@/lib/lms/log";

type Stage = "setup" | "running" | "done";

type LmsContextValue = {
  running: boolean;
  // Catat aksi halaman (mis. unduh materi) sebagai event.
  logAction: (type: "download" | "quiz_answer", detail: string, aoi: string) => void;
  // Akhiri sesi (tombol Kumpulkan pada tugas target).
  finish: (detail: string, aoi: string) => void;
};
const LmsContext = createContext<LmsContextValue>({ running: false, logAction: () => {}, finish: () => {} });
export const useLms = () => useContext(LmsContext);

const noSubscribe = () => () => {};
const AOI_SELECTOR = "[data-aoi]";
const SCROLL_END_MS = 150;
// Log live: AOI dicatat jika dilihat >= ini (ms), status ringkas tiap STATUS_MS.
const AOI_LOG_DWELL_MS = 200;
const STATUS_MS = 5000;
const AOI_DEBUG_CSS =
  "[data-aoi]{outline:2px dashed #0E7490;outline-offset:4px}[data-aoi]:not([data-aoi-fixed]){position:relative}" +
  "[data-aoi]::after{content:attr(data-aoi);position:absolute;top:-12px;left:12px;background:#0E7490;color:#fff;font-size:11px;padding:1px 8px;border-radius:999px}";

export default function LmsTracker({ children }: { children: ReactNode }) {
  const searchParams = useSearchParams();
  // Parameter hanya ada di URL pertama (/lms?cal=..); simpan sekali.
  const [params] = useState(() => {
    const model = searchParams.get("model");
    return {
      cal: searchParams.get("cal") ?? "",
      pid: searchParams.get("pid") ?? "",
      // Tanpa ?model= yang valid -> model LMS (SVR, hasil pilot study 2).
      model: isGazeModelKind(model) ? model : LMS_GAZE_MODEL,
      // debug=1: tampilkan garis AOI (hanya untuk mengecek layout).
      debug: searchParams.get("debug") === "1",
    };
  });
  const pathname = usePathname();
  const router = useRouter();

  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const raw = useSyncExternalStore(noSubscribe, () => readTrainingRaw(params.cal), () => null);
  const trainingSet = useMemo(() => parseTrainingSet(raw), [raw]);
  const setupRaw = useSyncExternalStore(noSubscribe, () => readSessionSetupRaw(params.cal), () => null);
  const setup = useMemo(() => parseSessionSetup(setupRaw), [setupRaw]);
  const capture = setup ? VIDEO_RESOLUTIONS[setup.resolution] : undefined;
  const model = useMemo(
    () => (trainingSet ? trainGazeModel(trainingSet, params.model) : null),
    [trainingSet, params.model]
  );

  const [stage, setStage] = useState<Stage>("setup");
  const [faceIsValid, setFaceIsValid] = useState(false);
  const [fullscreenLost, setFullscreenLost] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<DoneCardProps | null>(null);

  const runningRef = useRef(false);
  const pathRef = useRef(pathname);
  const gazeRef = useRef<GazeLogRow[]>([]);
  const eventsRef = useRef<LmsEvent[]>([]);
  const rectsRef = useRef<AoiRectRow[]>([]);
  const metaRef = useRef<LmsSessionMeta | null>(null);
  const aoiElsRef = useRef<Element[]>([]);
  const mouseRef = useRef<[number, number]>([NaN, NaN]);
  const [euro] = useState(() => new OneEuroFilter2D(GAZE_FILTER));
  const aoiLogRef = useRef({ cand: "", since: 0, logged: "" });
  const statusRef = useRef({ since: 0, frames: 0, valid: 0 });

  useFaceValidLog("lms", faceIsValid, stage === "running");

  // Log kesiapan model di layar persiapan.
  useEffect(() => {
    if (!hydrated) return;
    if (model) liveLog("lms", `siap: model ${params.model}, ${model.nTrain} frame latih, kalibrasi ${params.cal}`);
    else liveLog("lms", trainingSet ? "frame latih terlalu sedikit" : `data kalibrasi tidak ada di tab ini (cal=${params.cal || "-"})`, "warn");
  }, [hydrated, model, trainingSet, params.model, params.cal]);

  // Status ringkas + AOI yang sedang dilihat (hanya untuk log live).
  const trackLive = useCallback((t: number, valid: boolean, aoi: string) => {
    const st = statusRef.current;
    st.frames += 1;
    if (valid) st.valid += 1;
    if (t - st.since >= STATUS_MS) {
      const secs = (t - st.since) / 1000;
      if (st.since > 0) {
        liveLog(
          "lms",
          `status: ${(st.frames / secs).toFixed(1)} fps · wajah valid ${((100 * st.valid) / st.frames).toFixed(0)}% · ${pathRef.current} · aoi=${aoiLogRef.current.logged || "-"} · total ${gazeRef.current.length} frame`,
          st.valid / st.frames < 0.8 ? "warn" : "info"
        );
      }
      statusRef.current = { since: t, frames: 0, valid: 0 };
    }
    if (!valid) return;
    const a = aoiLogRef.current;
    if (aoi !== a.cand) {
      a.cand = aoi;
      a.since = t;
    } else if (t - a.since >= AOI_LOG_DWELL_MS && aoi !== a.logged) {
      a.logged = aoi;
      liveLog("lms", `lihat ${aoi}`);
    }
  }, []);

  const logEvent = useCallback(
    (type: LmsEventType, detail = "", aoi = "", x = NaN, y = NaN) => {
      if (!runningRef.current) return;
      eventsRef.current.push({ timestamp: epochNow(), type, page: pathRef.current, aoi, detail, x, y });
      const parts = [type, pathRef.current, aoi && `aoi=${aoi}`, detail].filter(Boolean);
      const warn = type === "fullscreen_exit" || type === "tab_hidden";
      liveLog("lms", parts.join(" · "), warn ? "warn" : "info");
    },
    []
  );

  // Ambil ulang daftar AOI + catat posisinya (setelah halaman selesai digambar).
  // Beberapa pemicu di saat yang sama (mis. page_enter + resize saat mulai)
  // digabung jadi satu pengambilan; posisi yang sama persis dengan catatan
  // terakhir halaman ini tidak dicatat ulang (mencegah baris AOI ganda).
  const refreshPendingRef = useRef(false);
  const refreshAois = useCallback(() => {
    if (refreshPendingRef.current) return;
    refreshPendingRef.current = true;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        refreshPendingRef.current = false;
        if (!runningRef.current) return;
        const els = Array.from(document.querySelectorAll(AOI_SELECTOR));
        aoiElsRef.current = els;
        const snap = snapshotAoiRects(els, pathRef.current, epochNow());
        const key = (rows: AoiRectRow[]) =>
          rows.map((r) => [r.aoi, r.left, r.top, r.width, r.height, r.viewportW, r.viewportH, r.docH].join(",")).join(";");
        const prev = rectsRef.current.filter((r) => r.page === pathRef.current);
        const lastTs = prev.length ? prev[prev.length - 1].timestamp : NaN;
        if (prev.length && key(prev.filter((r) => r.timestamp === lastTs)) === key(snap)) return;
        rectsRef.current.push(...snap);
      })
    );
  }, []);

  // Masuk halaman baru.
  useEffect(() => {
    pathRef.current = pathname;
    if (stage !== "running") return;
    logEvent("page_enter", pathname);
    refreshAois();
  }, [pathname, stage, logEvent, refreshAois]);

  // Klik, scroll, ukuran jendela, layar penuh, pindah tab.
  useEffect(() => {
    if (stage !== "running") return;
    let scrollTimer: number | undefined;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const aoi = target?.closest(AOI_SELECTOR)?.getAttribute("data-aoi") ?? AOI_NONE;
      const control = target?.closest("a,button");
      const detail = control
        ? `${control.tagName.toLowerCase()}:${control.getAttribute("href") ?? control.textContent?.trim() ?? ""}`
        : "non_clickable";
      logEvent("click", detail, aoi, e.clientX, e.clientY);
    };
    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current = [e.clientX, e.clientY];
    };
    const onScroll = () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(
        () => logEvent("scroll", `scroll_y=${Math.round(window.scrollY)}`, "", window.scrollX, window.scrollY),
        SCROLL_END_MS
      );
    };
    const onResize = () => {
      logEvent("resize", `${window.innerWidth}x${window.innerHeight}`);
      refreshAois();
    };
    const onFullscreenChange = () => {
      const lost = !document.fullscreenElement;
      setFullscreenLost(lost);
      logEvent(lost ? "fullscreen_exit" : "fullscreen_enter");
    };
    const onVisibility = () => logEvent(document.hidden ? "tab_hidden" : "tab_visible");

    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(scrollTimer);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [stage, logEvent, refreshAois]);

  const handleFrame = useCallback(
    (frame: EyeTrackingFrame) => {
      if (!runningRef.current || !model) return;
      const m = frame.facialTransformationMatrix;
      const [mouseX, mouseY] = mouseRef.current;
      const base = {
        timestamp: frame.timestamp,
        page: pathRef.current,
        headPitchDeg: headPitchDeg(m),
        headYawDeg: headYawDeg(m),
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        mouseX,
        mouseY,
        fullscreen: !!document.fullscreenElement,
      };

      const features = frame.faceValid ? frameFeatures(frame) : null;
      if (!features) {
        gazeRef.current.push({
          ...base,
          faceValid: false,
          features: null,
          rawX: NaN,
          rawY: NaN,
          x: NaN,
          y: NaN,
          px: NaN,
          py: NaN,
          aoi: "",
        });
        trackLive(frame.timestamp, false, "");
        return;
      }

      const [rawX, rawY] = predictGaze(model, features);
      const [x, y] = GAZE_FILTER.enabled ? euro.filter(frame.timestamp, rawX, rawY) : [rawX, rawY];
      // Layar penuh: viewport = layar, jadi 0-1 layar langsung jadi px viewport.
      const px = x * window.innerWidth;
      const py = y * window.innerHeight;
      const aoi = aoiAt(aoiElsRef.current, px, py);
      trackLive(frame.timestamp, true, aoi);
      gazeRef.current.push({
        ...base,
        faceValid: true,
        features,
        rawX,
        rawY,
        x,
        y,
        px,
        py,
        aoi,
      });
    },
    [euro, model, trackLive]
  );

  const start = async () => {
    setMessage(null);
    if (!model || !faceIsValid) return;
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      setMessage("Mode layar penuh gagal diaktifkan. Tugas LMS memerlukan layar penuh.");
      liveLog("lms", "gagal masuk layar penuh", "warn");
      return;
    }
    const now = epochNow();
    gazeRef.current = [];
    eventsRef.current = [];
    rectsRef.current = [];
    euro.reset();
    aoiLogRef.current = { cand: "", since: 0, logged: "" };
    statusRef.current = { since: 0, frames: 0, valid: 0 };
    metaRef.current = {
      lmsSessionId: `lms-${formatSessionTime(new Date())}`,
      participantId: params.pid,
      calSessionId: params.cal,
      model: params.model,
      nTrain: model.nTrain,
      gazeFilter: GAZE_FILTER.enabled,
      screenW: window.screen.width,
      screenH: window.screen.height,
      devicePixelRatio: window.devicePixelRatio,
      userAgent: navigator.userAgent,
      startedAt: now,
      endedAt: null,
      task: LMS_TASK_TEXT,
    };
    runningRef.current = true;
    logEvent("task_start", LMS_TASK_TEXT);
    if (pathname !== LMS_ROUTES.dashboard) router.replace(LMS_ROUTES.dashboard);
    window.scrollTo(0, 0);
    setStage("running");
  };

  const logAction = useCallback(
    (type: "download" | "quiz_answer", detail: string, aoi: string) => logEvent(type, detail, aoi),
    [logEvent]
  );

  const finish = useCallback((detail: string, aoi: string) => {
    if (!runningRef.current) return;
    logEvent("task_done", detail, aoi);
    runningRef.current = false;
    const meta = metaRef.current;
    if (meta) {
      meta.endedAt = epochNow();
      setResult({ meta, gaze: gazeRef.current, events: eventsRef.current, rects: rectsRef.current });
      const valid = gazeRef.current.filter((r) => r.faceValid).length;
      liveLog(
        "lms",
        `selesai: ${((meta.endedAt - meta.startedAt) / 1000).toFixed(1)} s · ${gazeRef.current.length} frame · valid ${gazeRef.current.length ? ((100 * valid) / gazeRef.current.length).toFixed(0) : 0}% · ${eventsRef.current.length} event`
      );
    }
    setStage("done");
    setFullscreenLost(false);
    exitFullscreen();
  }, [logEvent]);

  const ctx = useMemo(() => ({ running: stage === "running", logAction, finish }), [stage, logAction, finish]);

  return (
    <LmsContext.Provider value={ctx}>
      {/* Kamera selalu ter-mount agar tidak restart saat tugas dimulai. */}
      <div
        className={
          stage === "setup"
            ? "flex justify-center px-8 pt-8"
            : "pointer-events-none fixed left-0 top-0 -z-10 w-[640px] opacity-0"
        }
      >
        <div className="w-full max-w-3xl">
          <WebcamFaceLandmarker
            deviceId={setup?.deviceId}
            requestedWidth={capture?.width}
            requestedHeight={capture?.height}
            requestedFrameRate={setup?.frameRate}
            showPreview={stage === "setup"}
            onFaceValidChange={setFaceIsValid}
            onFrame={handleFrame}
          />
        </div>
      </div>

      {stage === "setup" && (
        <SetupCard
          hydrated={hydrated}
          hasTraining={!!trainingSet}
          modelReady={!!model}
          modelLabel={GAZE_MODELS[params.model].label}
          nTrain={model?.nTrain ?? 0}
          calSessionId={params.cal}
          participantId={params.pid}
          faceIsValid={faceIsValid}
          message={message}
          onStart={start}
        />
      )}

      {stage === "running" && (
        <>
          {params.debug && <style>{AOI_DEBUG_CSS}</style>}
          {children}
          {fullscreenLost && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e1b3a]/60 p-6">
              <div className="max-w-sm rounded-2xl bg-[#FCFBF8] p-6 text-center text-[#1e1b3a]">
                <p className="mb-4 font-semibold">Layar penuh terhenti. Kembali ke layar penuh untuk melanjutkan.</p>
                <button
                  type="button"
                  onClick={() => document.documentElement.requestFullscreen().catch(() => {})}
                  className="rounded-xl bg-[#3D348B] px-5 py-3 font-semibold text-white"
                >
                  Lanjutkan layar penuh
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {stage === "done" && result && <DoneCard {...result} />}
    </LmsContext.Provider>
  );
}

type SetupCardProps = {
  hydrated: boolean;
  hasTraining: boolean;
  modelReady: boolean;
  modelLabel: string;
  nTrain: number;
  calSessionId: string;
  participantId: string;
  faceIsValid: boolean;
  message: string | null;
  onStart: () => void;
};

function SetupCard(p: SetupCardProps) {
  return (
    <div className="flex justify-center px-8 py-6">
      <div className="w-full max-w-md rounded-xl bg-white px-8 py-6 text-center text-black shadow-lg">
        <h1 className="mb-1 text-2xl font-bold">Tugas LMS</h1>
        <p className="mb-4 text-xs font-medium uppercase tracking-wide text-gray-400">
          Model {p.modelLabel}
        </p>
        {!p.hydrated ? (
          <p className="mb-4 text-sm text-gray-500">Memuat data kalibrasi...</p>
        ) : !p.modelReady ? (
          <div className="mb-4 rounded-lg bg-amber-50 p-3 text-left text-sm text-amber-900">
            {p.hasTraining
              ? "Frame kalibrasi valid terlalu sedikit untuk melatih model."
              : "Data kalibrasi tidak ditemukan di tab ini. Jalankan kalibrasi → test grid → Mulai Tugas LMS di tab yang sama."}
            <div className="mt-3">
              <Link href="/calibration-13" className="font-medium underline">
                Mulai kalibrasi 13 titik
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4 rounded-lg bg-gray-50 p-3 text-left text-sm text-gray-700">
              <p className="mb-1 font-semibold">Bacakan ke peserta (tidak tampil saat tugas):</p>
              <ol className="list-decimal space-y-0.5 pl-5">
                {LMS_TASK_STEPS.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </div>
            <p className="mb-4 text-xs text-gray-500">
              Kalibrasi {p.calSessionId}
              {p.participantId ? ` · peserta ${p.participantId}` : ""} · {p.nTrain} frame latih
            </p>
            <div className="mb-4">
              {p.faceIsValid ? (
                <p className="font-medium text-green-600">✓ Posisi wajah sesuai</p>
              ) : (
                <p className="font-medium text-red-500">✕ Sesuaikan posisi wajah</p>
              )}
            </div>
            {p.message && <p className="mb-4 text-sm text-red-500">{p.message}</p>}
            <button
              type="button"
              onClick={p.onStart}
              disabled={!p.faceIsValid}
              className={`rounded-lg px-6 py-3 font-medium text-white ${
                p.faceIsValid ? "bg-blue-600 hover:bg-blue-700" : "cursor-not-allowed bg-gray-400"
              }`}
            >
              Mulai Tugas
            </button>
          </>
        )}
      </div>
    </div>
  );
}

type DoneCardProps = {
  meta: LmsSessionMeta;
  gaze: GazeLogRow[];
  events: LmsEvent[];
  rects: AoiRectRow[];
};

function DoneCard({ meta, gaze, events, rects }: DoneCardProps) {
  const [downloaded, setDownloaded] = useState(false);
  const durationS = ((meta.endedAt ?? meta.startedAt) - meta.startedAt) / 1000;
  const validPct = gaze.length ? (100 * gaze.filter((r) => r.faceValid).length) / gaze.length : 0;
  const pages = events.filter((e) => e.type === "page_enter").map((e) => e.page);
  const base = `${meta.lmsSessionId}${meta.participantId ? `_${meta.participantId}` : ""}`;
  const backHref = meta.participantId
    ? `/calibration-13?${new URLSearchParams({ pid: meta.participantId })}`
    : "/calibration-13";

  const downloadAll = () => {
    downloadCsv(buildGazeCsv(gaze, meta, FEATURE_NAMES), `lms_gaze_${base}.csv`);
    // Beberapa browser menolak unduhan beruntun tanpa jeda.
    window.setTimeout(() => downloadCsv(buildEventsCsv(events, meta), `lms_events_${base}.csv`), 300);
    window.setTimeout(() => downloadCsv(buildAoiCsv(rects, meta), `lms_aoi_${base}.csv`), 600);
    window.setTimeout(
      () => downloadText(JSON.stringify(meta, null, 2), `lms_meta_${base}.json`, "application/json"),
      900
    );
    setDownloaded(true);
    liveLog("lms", `unduh data: lms_*_${base} (${gaze.length} frame, ${events.length} event, ${rects.length} kotak AOI)`);
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-8">
      <div className="w-full max-w-lg rounded-xl bg-white p-8 text-black shadow-lg">
        <h1 className="mb-1 text-center text-2xl font-bold text-green-600">Tugas LMS Selesai</h1>
        <p className="mb-6 text-center text-sm text-gray-500">Sesi {meta.lmsSessionId}</p>
        <dl className="mb-6 grid grid-cols-2 gap-y-2 text-sm">
          <dt className="text-gray-500">Durasi</dt>
          <dd>{durationS.toFixed(1)} s</dd>
          <dt className="text-gray-500">Frame tercatat</dt>
          <dd>{gaze.length}</dd>
          <dt className="text-gray-500">Frame wajah valid</dt>
          <dd>{validPct.toFixed(1)}%</dd>
          <dt className="text-gray-500">Urutan halaman</dt>
          <dd className="break-words">{pages.join(" → ")}</dd>
        </dl>
        <button
          type="button"
          onClick={downloadAll}
          className="w-full rounded-lg bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700"
        >
          Unduh data (3 CSV + 1 JSON)
        </button>
        <p className="mt-2 text-center text-xs text-gray-500">
          {downloaded
            ? "Jika ada file yang tidak terunduh, izinkan unduhan ganda di browser lalu klik lagi."
            : "Data hilang jika tab ditutup sebelum diunduh."}
        </p>
        {/* Kembali ke kalibrasi untuk fase rotasi. Aktif setelah Unduh diklik
            (website tidak bisa memastikan file tersimpan; operator cek 4 file).
            Pakai Link (tanpa reload) supaya log aktivitas di memori tab tetap ada.
            ID peserta ikut terbawa lewat ?pid=. */}
        {downloaded ? (
          <Link
            href={backHref}
            onClick={() => liveLog("lms", "kembali ke kalibrasi (fase rotasi)")}
            className="mt-5 block w-full rounded-lg border border-blue-600 px-6 py-3 text-center font-medium text-blue-700 hover:bg-blue-50"
          >
            Kembali ke kalibrasi
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className="mt-5 w-full cursor-not-allowed rounded-lg border border-gray-300 px-6 py-3 font-medium text-gray-400"
          >
            Kembali ke kalibrasi
          </button>
        )}
        <p className="mt-2 text-center text-xs text-gray-500">
          {downloaded
            ? "Pastikan 4 file LMS sudah ada di folder Downloads sebelum kembali."
            : "Unduh data dulu untuk mengaktifkan tombol ini."}
        </p>
      </div>
    </div>
  );
}
