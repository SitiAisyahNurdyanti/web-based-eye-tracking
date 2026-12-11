"use client";

// Halaman sesi titik lengkap (setup -> titik tampil -> selesai/batal).
// Dipakai oleh /calibration (HV9), /calibration-13 (HV13), dan
// /test-grid (TEST12, data uji). Perbedaannya hanya pada layout titik
// yang dikirim lewat props.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import WebcamFaceLandmarker from "@/components/WebcamFaceLandmarker";
import CameraSetupPanel, { type CameraDevice } from "@/components/CameraSetupPanel";
import CalibrationDot from "@/components/CalibrationDot";
import SessionSummaryCard from "@/components/SessionSummaryCard";
import TestRegionResultView from "@/components/TestRegionResultView";
import DriftResultView from "@/components/DriftResultView";

import { usePointSequence } from "@/hooks/usePointSequence";
import { useFaceValidLog } from "@/hooks/useFaceValidLog";
import { exitFullscreen, useFullscreenGuard } from "@/hooks/useFullscreenGuard";

import {
  MIN_VALID_FIXATION_SAMPLES,
  DEFAULT_CAPTURE,
  DEFAULT_GAZE_MODEL,
  LMS_GAZE_MODEL,
  DRIFT,
  FIXATION,
  GAZE_FILTER,
  GAZE_MODEL_KINDS,
  GAZE_MODELS,
  GAZE_REGION,
  HEAD_POSE,
  HEAD_STILL,
  PHYSICAL_SETUP,
  POINT_DURATION_MS,
  POSE_CONDITION,
  POSE_DIRECTIONS,
  POSE_MODE,
  PRE_START_DELAY_MS,
  RANDOMIZE_ORDER,
  REQUIRE_FULLSCREEN,
  TRANSITION_MS,
  VIDEO_RESOLUTIONS,
  VIEWING_DISTANCE_CONDITION,
  VIEWING_DISTANCE_LABEL,
  isViewingDistanceInRange,
  type GazeModelKind,
  type VideoFrameRate,
  type VideoResolutionId,
} from "@/lib/eyetracking/config";
import {
  buildCalibrationCsv,
  buildTestEvaluationCsv,
  downloadCsv,
  downloadText,
} from "@/lib/eyetracking/csv";
import {
  headPitchDeg,
  headYawDeg,
  readHeadPoseBaseline,
  saveHeadPoseBaseline,
  sessionHeadPose,
  type HeadPoseSummary,
  HeadStillMonitor,
  type HeadStillStatus,
  PitchMonitor,
  readPitchBaseline,
  savePitchBaseline,
  sessionPitchDeg,
} from "@/lib/eyetracking/headPose";
import {
  checkPose,
  framePose,
  parseNeutralPose,
  poseSessionSummary,
  poseSetting,
  PoseRangeMonitor,
  readNeutralPoseRaw,
  saveNeutralPose,
  type PoseCheck,
  type PoseSessionSummary,
  type PoseSetting,
} from "@/lib/eyetracking/pose";
import {
  cameraSessionInfo,
  matchesCalibration,
  parseSessionSetup,
  readSessionSetupRaw,
  saveSessionSetup,
  settingsMatch,
} from "@/lib/eyetracking/sessionSetup";
import { FixationDetector } from "@/lib/eyetracking/fixation";
import { computeSummary } from "@/lib/eyetracking/summary";
import { formatSessionTime, shuffle } from "@/lib/eyetracking/utils";
import { liveLog } from "@/lib/liveLog";
import {
  appliedOffset,
  computeDriftCheck,
  needsDriftRetry,
  type DriftCheck,
} from "@/lib/gaze/drift";
import { buildModelBundle } from "@/lib/gaze/exportModel";
import type { GazeModel } from "@/lib/gaze/models";
import {
  buildTrainingSet,
  parseTrainingSet,
  readTrainingRaw,
  saveTrainingSet,
  trainGazeModel,
} from "@/lib/gaze/training";
import {
  computeTestRegionResult,
  physicalSetupOf,
  type TestRegionResult,
} from "@/lib/gaze/testResult";
import type {
  CalibrationLayout,
  CameraStreamInfo,
  EyeTrackingFrame,
  LiveFps,
  LogRow,
  Phase,
  SessionInfo,
  SessionSummary,
  SetupPrefill,
  Stage,
} from "@/lib/eyetracking/types";

type CalibrationSessionProps = {
  layout: CalibrationLayout;
  prefill?: SetupPrefill;
};

const noSubscribe = () => () => {};
const parseNum = (text: string) => Number(text.trim().replace(",", "."));

export default function CalibrationSession({ layout, prefill }: CalibrationSessionProps) {
  const pointCount = layout.points.length;
  const isTest = layout.kind === "test";
  const pairedSessionId = prefill?.pairedSessionId ?? "";
  const sessionLabel = isTest ? "Test grid" : "Kalibrasi";

  const [stage, setStage] = useState<Stage>("setup");
  const [participantId, setParticipantId] = useState(prefill?.participantId ?? "");
  const [faceIsValid, setFaceIsValid] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);

  // Setup fisik (disimpan sebagai teks agar input bisa dikosongkan saat diketik)
  const [screenWidthCm, setScreenWidthCm] = useState(
    prefill?.screenWidthCm ?? PHYSICAL_SETUP.defaultScreenWidthCm?.toString() ?? ""
  );
  const [viewingDistanceSel, setViewingDistanceSel] = useState(prefill?.viewingDistanceCm ?? "");

  // Kamera yang diuji (pilihan pengguna) + yang benar-benar didapat dari kamera.
  const [deviceIdSel, setDeviceIdSel] = useState("");
  const [cameraTypeSel, setCameraTypeSel] = useState("");
  const [resolutionSel, setResolutionSel] = useState<VideoResolutionId>(DEFAULT_CAPTURE.resolution);
  const [frameRateSel, setFrameRateSel] = useState<VideoFrameRate>(DEFAULT_CAPTURE.frameRate);
  const [cameraInfo, setCameraInfo] = useState<CameraStreamInfo | null>(null);
  const [liveFps, setLiveFps] = useState<LiveFps | null>(null);
  const [devices, setDevices] = useState<CameraDevice[]>([]);
  const [acceptMismatch, setAcceptMismatch] = useState(false);

  // Test grid berpasangan: setup kalibrasi (kamera, setting, jarak) dibaca dari
  // sessionStorage tab ini dan DIKUNCI. sessionStorage hanya ada di browser.
  const pairedSetupRaw = useSyncExternalStore(
    noSubscribe,
    () => (isTest && pairedSessionId ? readSessionSetupRaw(pairedSessionId) : null),
    () => null
  );
  const pairedSetup = useMemo(() => parseSessionSetup(pairedSetupRaw), [pairedSetupRaw]);
  const locked = !!pairedSetup;

  // Pitch kepala saat kalibrasi pasangan, untuk peringatan perubahan pose.
  const pitchBaseline = useSyncExternalStore(
    noSubscribe,
    () => (isTest ? readPitchBaseline(pairedSessionId) : null),
    () => null
  );
  const [livePitch, setLivePitch] = useState<number | null>(null);
  const [testPitchChange, setTestPitchChange] = useState<number | null>(null);
  // Pose kepala kalibrasi & test, untuk kolom head_* di CSV evaluasi.
  const [headPoseResult, setHeadPoseResult] = useState<{
    cal: HeadPoseSummary | null;
    test: HeadPoseSummary;
  } | null>(null);
  const [pitchMonitor] = useState(
    () => new PitchMonitor(HEAD_POSE.liveWindowMs, HEAD_POSE.liveMinSamples)
  );
  const lastPitchUpdateRef = useRef(0);

  // Cek kepala diam sebelum mulai (layar setup kalibrasi & test grid).
  const [headStillMonitor] = useState(() => new HeadStillMonitor(HEAD_STILL));
  const [headStill, setHeadStill] = useState<HeadStillStatus>({ heldMs: 0, stable: false });
  const lastHeadStillUpdateRef = useRef(0);
  const headReady = !HEAD_STILL.enabled || headStill.stable;

  // Mode pose: arah (rentang 5–20°) relatif terhadap posisi netral peserta.
  const [poseDirSel, setPoseDirSel] = useState<string>(POSE_CONDITION);
  const pidClean = participantId.trim().replace(/[^A-Za-z0-9_-]/g, "");
  const neutralRaw = useSyncExternalStore(
    noSubscribe,
    () => readNeutralPoseRaw(pidClean),
    () => null
  );
  const neutralPose = useMemo(() => parseNeutralPose(neutralRaw), [neutralRaw]);
  const poseSel = useMemo(() => poseSetting(poseDirSel, neutralPose), [poseDirSel, neutralPose]);
  const isPoseMode = poseSel.condition !== POSE_CONDITION;
  const [livePose, setLivePose] = useState<{ pitch: number; yaw: number } | null>(null);
  const [livePitchMon] = useState(
    () => new PitchMonitor(HEAD_POSE.liveWindowMs, HEAD_POSE.liveMinSamples)
  );
  const [liveYawMon] = useState(
    () => new PitchMonitor(HEAD_POSE.liveWindowMs, HEAD_POSE.liveMinSamples)
  );
  const poseCheck =
    isPoseMode && neutralPose && livePose ? checkPose(poseSel, livePose.pitch, livePose.yaw) : null;
  const poseReady = !isPoseMode || (!!neutralPose && !!poseCheck?.inRange);
  const [poseActual, setPoseActual] = useState<PoseSessionSummary | null>(null);
  // Selama sesi mode pose: peringatan jika kepala keluar rentang.
  const [poseRangeMonitor] = useState(() => new PoseRangeMonitor(POSE_MODE.warnAfterMs));
  const [poseWarning, setPoseWarning] = useState(false);
  const poseWarningRef = useRef(false);
  // Cek pitch test vs kalibrasi hanya bermakna jika pose keduanya sama.
  const samePoseAsCalibration =
    (pairedSetup?.poseCondition ?? POSE_CONDITION) === poseSel.condition;

  const canStart = faceIsValid && headReady && poseReady;

  const deviceId = pairedSetup?.deviceId ?? deviceIdSel;
  const cameraType = pairedSetup?.cameraType ?? cameraTypeSel;
  const resolution = pairedSetup?.resolution ?? resolutionSel;
  const frameRate = pairedSetup?.frameRate ?? frameRateSel;
  const widthText = pairedSetup ? String(pairedSetup.screenWidthCm) : screenWidthCm;
  const distanceText = pairedSetup ? String(pairedSetup.viewingDistanceCm) : viewingDistanceSel;

  const requested = VIDEO_RESOLUTIONS[resolution];
  const cameraMatch = settingsMatch(cameraInfo, requested.width, requested.height, frameRate);
  const pairedCameraMatch = !pairedSetup || matchesCalibration(cameraInfo, pairedSetup);

  const typedDistance = parseNum(distanceText);
  const distanceOutsideCondition =
    distanceText.trim() !== "" && !isViewingDistanceInRange(typedDistance);

  // Daftar webcam. Label baru terisi setelah izin kamera diberikan, jadi
  // dibaca ulang setiap kali kamera (re)start atau perangkat dicolok/dicabut.
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.enumerateDevices) return;
    let cancelled = false;
    const load = () => {
      md.enumerateDevices()
        .then((list) => {
          if (cancelled) return;
          setDevices(
            list
              .filter((d) => d.kind === "videoinput")
              .map((d) => ({ deviceId: d.deviceId, label: d.label }))
          );
        })
        .catch(() => {});
    };
    load();
    md.addEventListener("devicechange", load);
    return () => {
      cancelled = true;
      md.removeEventListener("devicechange", load);
    };
  }, [cameraInfo?.deviceId]);

  const handleCameraInfo = useCallback((info: CameraStreamInfo) => setCameraInfo(info), []);

  // Ganti kamera/setting -> kamera restart, info lama tidak berlaku lagi.
  const changeCamera = (apply: () => void) => {
    apply();
    setCameraInfo(null);
    setLiveFps(null);
    setAcceptMismatch(false);
  };

  // CSV sudah diunduh? (tombol lanjut ke test grid baru aktif setelahnya,
  // karena data sesi hilang saat pindah halaman)
  const [downloaded, setDownloaded] = useState(false);
  const [testGridHref, setTestGridHref] = useState<string | null>(null);

  // Model gaze di browser (tidak memengaruhi CSV):
  // - kalibrasi: data latih disimpan di sessionStorage untuk test grid & demo
  // - test grid: hasil tebakan per titik dalam bentuk region
  const [gazeNote, setGazeNote] = useState<string | null>(null);
  // Hasil test grid untuk ketiga model (Ridge, SVR, MLP); yang ditampilkan dipilih pengguna.
  const [regionResult, setRegionResult] = useState<{
    results: Record<GazeModelKind, TestRegionResult>;
    filtered: Record<GazeModelKind, TestRegionResult> | null;
    screenW: number;
    screenH: number;
  } | null>(null);
  const [gazeModelKind, setGazeModelKind] = useState<GazeModelKind>(DEFAULT_GAZE_MODEL);
  const [demoHref, setDemoHref] = useState<string | null>(null);
  // Drift correction: hasil percobaan terakhir + hasil test setelah koreksi.
  const [driftCheck, setDriftCheck] = useState<DriftCheck | null>(null);
  const [correctedResults, setCorrectedResults] =
    useState<Record<GazeModelKind, TestRegionResult> | null>(null);
  const [driftDownloaded, setDriftDownloaded] = useState(false);
  const [waitText, setWaitText] = useState("");
  const [exportingModel, setExportingModel] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Satu detektor fixation untuk seluruh sesi (dibuat sekali).
  const [fixationDetector] = useState(() => new FixationDetector(FIXATION));

  // Semua data yang dibaca di callback per-frame disimpan di ref
  // agar tidak terkena stale closure dan tidak memicu render.
  const stageRef = useRef<Stage>("setup");
  const logRef = useRef<LogRow[]>([]);
  const sessionRef = useRef<SessionInfo | null>(null);

  // Test grid: model dari kalibrasi pasangan, dilatih sekali sebelum titik drift.
  const modelsRef = useRef<Record<GazeModelKind, GazeModel> | null>(null);
  // Frame titik drift dipisah dari logRef, jadi tidak masuk CSV & penilaian test.
  const driftLogRef = useRef<LogRow[]>([]);
  const driftAttemptRef = useRef(0);
  const driftCheckRef = useRef<DriftCheck | null>(null);

  // FPS live hanya ditampilkan di layar setup (tidak render ulang saat sesi).
  const fpsLogCountRef = useRef(0);
  const handleLiveFps = useCallback((fps: LiveFps) => {
    if (stageRef.current === "setup") setLiveFps(fps);
    // Dipanggil +-1x/detik; tulis ke log live tiap 5 detik.
    fpsLogCountRef.current += 1;
    if (fpsLogCountRef.current % 5 === 0) {
      liveLog(
        isTest ? "test" : "kalibrasi",
        `fps kamera ${fps.cameraFps.toFixed(1)} · diproses ${fps.processedFps.toFixed(1)}`,
        fps.processedFps < 20 ? "warn" : "info"
      );
    }
  }, [isTest]);

  const changeStage = (next: Stage) => {
    stageRef.current = next;
    setStage(next);
  };

  // Alur kalibrasi
  const finishCalibration = () => {
    sequence.stop();
    setSummary(computeSummary(logRef.current, layout.points));

    // Tautan ke test grid membawa setup sesi ini, supaya data uji
    // terpasang dengan sesi kalibrasinya.
    const session = sessionRef.current;
    if (!isTest && session) {
      const q = new URLSearchParams({
        pid: session.participantId,
        cal: session.sessionId,
        w: String(session.screenWidthCm),
        d: String(session.viewingDistanceCm),
      });
      setTestGridHref(`/test-grid?${q.toString()}`);
    }

    if (session) {
      prepareGaze(session);

      const pitch = sessionPitchDeg(logRef.current);
      if (!isTest) {
        savePitchBaseline(session.sessionId, pitch);
      } else if (pitchBaseline !== null && Number.isFinite(pitch) && samePoseAsCalibration) {
        setTestPitchChange(pitch - pitchBaseline);
      }

      const pose = sessionHeadPose(logRef.current);
      if (!isTest) {
        saveHeadPoseBaseline(session.sessionId, pose);
        // Kalibrasi netral = posisi acuan untuk mode pose peserta ini.
        if (session.pose.condition === POSE_CONDITION) {
          saveNeutralPose(session.participantId, {
            pitch: pose.pitch,
            yaw: pose.yaw,
            sessionId: session.sessionId,
          });
        }
      } else {
        setHeadPoseResult({ cal: readHeadPoseBaseline(session.pairedSessionId), test: pose });
      }
      // Pose aktual selama sesi (median & % frame di rentang), dibanding target.
      setPoseActual(poseSessionSummary(logRef.current, session.pose));
    }

    // Ubah stage SEBELUM keluar layar penuh agar listener
    // fullscreenchange tidak menganggapnya pembatalan.
    changeStage("finished");
    exitFullscreen();
  };

  const prepareGaze = (session: SessionInfo) => {
    if (!isTest) {
      const set = buildTrainingSet(logRef.current, session.sessionId, session.layoutId);
      setGazeNote(
        saveTrainingSet(set)
          ? null
          : "Data latih untuk tampilan region tidak bisa disimpan di browser."
      );
      return;
    }

    const models = modelsRef.current;
    if (!models) {
      setGazeNote(
        parseTrainingSet(readTrainingRaw(session.pairedSessionId))
          ? "Frame kalibrasi valid terlalu sedikit untuk melatih model region."
          : "Hasil region tidak tersedia: data kalibrasi pasangan tidak ditemukan di tab ini. " +
              "Jalankan kalibrasi lalu test grid di tab yang sama (lewat tombol \"Lanjut ke Test Grid\")."
      );
      return;
    }

    const setup = physicalSetupOf(session);
    const evaluate = (
      offsetOf: (kind: GazeModelKind) => [number, number],
      filter: typeof GAZE_FILTER | null = null
    ) =>
      Object.fromEntries(
        GAZE_MODEL_KINDS.map((kind) => [
          kind,
          computeTestRegionResult(
            logRef.current,
            models[kind],
            GAZE_REGION,
            setup,
            offsetOf(kind),
            filter
          ),
        ])
      ) as Record<GazeModelKind, TestRegionResult>;
    const results = evaluate(() => [0, 0]);
    const drift = driftCheckRef.current?.models;
    setCorrectedResults(drift ? evaluate((kind) => appliedOffset(drift[kind])) : null);
    setRegionResult({
      results,
      // Hasil yang sama setelah One Euro filter (tanpa drift correction).
      filtered: GAZE_FILTER.enabled ? evaluate(() => [0, 0], GAZE_FILTER) : null,
      screenW: session.screenW,
      screenH: session.screenH,
    });
    const q = new URLSearchParams({ cal: session.pairedSessionId, pid: session.participantId });
    setDemoHref(`/gaze-demo?${q.toString()}`);
  };

  const sequence = usePointSequence({
    pointDurationMs: POINT_DURATION_MS,
    preStartDelayMs: PRE_START_DELAY_MS,
    onFinish: finishCalibration,
  });

  const { activeDot, activePointRef } = sequence;

  // Mulai titik utama (13 titik kalibrasi / 12 titik test).
  const startMainPoints = () => {
    fixationDetector.reset();
    setWaitText("Bersiap... tatap titik merah yang akan muncul.");
    sequence.start(RANDOMIZE_ORDER ? shuffle(layout.points) : [...layout.points]);
  };

  // Satu percobaan titik drift selesai: ulangi jika perlu, lalu lanjut ke test.
  const finishDriftAttempt = () => {
    driftSequence.stop();
    const session = sessionRef.current;
    if (!session || stageRef.current !== "calibrating") return;

    const attempt = driftAttemptRef.current;
    const check = computeDriftCheck(
      driftLogRef.current.filter((r) => r.point.order === attempt),
      modelsRef.current,
      physicalSetupOf(session),
      attempt
    );
    driftCheckRef.current = check;

    if (needsDriftRetry(check)) {
      startDriftAttempt("Sekali lagi... tatap titik merah di tengah layar.");
    } else {
      setDriftCheck(check);
      startMainPoints();
    }
  };

  // Pengatur terpisah, supaya urutan 12 titik test tidak berubah.
  const driftSequence = usePointSequence({
    pointDurationMs: DRIFT.durationMs,
    preStartDelayMs: PRE_START_DELAY_MS,
    onFinish: finishDriftAttempt,
  });
  const { activeDot: driftDot, activePointRef: driftPointRef } = driftSequence;

  // ===== LOG AKTIVITAS LIVE (lib/liveLog.ts; panel Ctrl+Shift+L / console) =====
  const logScope = isTest ? "test" : "kalibrasi";
  useEffect(() => {
    liveLog(logScope, `tahap: ${stage}${sessionId ? ` · sesi ${sessionId}` : ""}`);
  }, [logScope, stage, sessionId]);
  useEffect(() => {
    if (activeDot) liveLog(logScope, `titik ${activeDot.order}/${pointCount} (x=${activeDot.x}%, y=${activeDot.y}%)`);
  }, [logScope, activeDot, pointCount]);
  useEffect(() => {
    if (driftDot) liveLog(logScope, "drift check: titik tengah muncul");
  }, [logScope, driftDot]);
  useEffect(() => {
    if (driftCheck?.models) {
      const d = Object.entries(driftCheck.models)
        .map(([k, m]) => `${k} ${Number.isFinite(m.offsetDeg) ? m.offsetDeg.toFixed(2) : "-"}° (${m.status})`)
        .join(", ");
      liveLog(logScope, `drift check #${driftCheck.attempt}: ${driftCheck.nFrames} frame · ${d}`);
    }
  }, [logScope, driftCheck]);
  useEffect(() => {
    if (cameraInfo)
      liveLog(
        logScope,
        `kamera: ${cameraInfo.label || cameraInfo.deviceId || "default"} · ${cameraInfo.width ?? "?"}x${cameraInfo.height ?? "?"} @ ${cameraInfo.frameRate ?? "?"} fps`
      );
  }, [logScope, cameraInfo]);
  useEffect(() => {
    if (message) liveLog(logScope, message, "warn");
  }, [logScope, message]);
  useEffect(() => {
    if (poseWarning) liveLog(logScope, "pose kepala di luar rentang 5–20° > 500 ms", "warn");
  }, [logScope, poseWarning]);
  useEffect(() => {
    if (stage === "setup" && headStill.stable) liveLog(logScope, "kepala diam (siap mulai)");
  }, [logScope, stage, headStill.stable]);
  useEffect(() => {
    if (!summary) return;
    const low = summary.points.filter((p) => p.validFixation < MIN_VALID_FIXATION_SAMPLES).map((p) => p.pointId);
    liveLog(
      logScope,
      `selesai: ${summary.totalFrames} frame, valid ${summary.validFrames} · ${summary.durationS.toFixed(1)} s · kamera ${summary.cameraFps.toFixed(1)} fps, diproses ${summary.processedFps.toFixed(1)} fps` +
        (low.length ? ` · titik kurang data: ${low.join(", ")}` : ""),
      low.length ? "warn" : "info"
    );
  }, [logScope, summary]);
  useEffect(() => {
    if (downloaded) liveLog(logScope, "CSV sesi diunduh");
  }, [logScope, downloaded]);
  useEffect(() => {
    if (driftDownloaded) liveLog(logScope, "CSV drift diunduh");
  }, [logScope, driftDownloaded]);
  useFaceValidLog(logScope, faceIsValid, stage !== "setup" && stage !== "finished");

  const startDriftAttempt = (text: string) => {
    driftAttemptRef.current += 1;
    fixationDetector.reset();
    setWaitText(text);
    driftSequence.start([DRIFT.point]);
  };

  // Pencatatan setiap frame (termasuk frame tidak valid)
  const handleFrame = useCallback(
    (frame: EyeTrackingFrame) => {
      // Layar setup test grid: bandingkan pitch kepala dengan saat kalibrasi.
      // Selama titik tampil tidak ada peringatan, agar peserta tidak terganggu.
      // Layar setup: cek kepala diam + pose live (untuk mode pose).
      if (stageRef.current === "setup") {
        if (frame.faceValid) {
          const m = frame.facialTransformationMatrix;
          const p = headPitchDeg(m);
          const y = headYawDeg(m);
          if (HEAD_STILL.enabled) headStillMonitor.push(frame.timestamp, p, y);
          livePitchMon.push(frame.timestamp, p);
          liveYawMon.push(frame.timestamp, y);
        }
        if (frame.timestamp - lastHeadStillUpdateRef.current >= HEAD_POSE.liveUpdateMs) {
          lastHeadStillUpdateRef.current = frame.timestamp;
          if (HEAD_STILL.enabled) {
            const next = headStillMonitor.status(frame.timestamp);
            setHeadStill((prev) =>
              prev.stable === next.stable && Math.abs(prev.heldMs - next.heldMs) < 50 ? prev : next
            );
          }
          const lp = livePitchMon.value();
          const ly = liveYawMon.value();
          setLivePose(lp !== null && ly !== null ? { pitch: lp, yaw: ly } : null);
        }
      }

      if (stageRef.current === "setup" && pitchBaseline !== null) {
        if (frame.faceValid) {
          pitchMonitor.push(frame.timestamp, headPitchDeg(frame.facialTransformationMatrix));
        } else {
          pitchMonitor.reset();
        }
        if (frame.timestamp - lastPitchUpdateRef.current >= HEAD_POSE.liveUpdateMs) {
          lastPitchUpdateRef.current = frame.timestamp;
          setLivePitch(pitchMonitor.value());
        }
      }

      if (stageRef.current !== "calibrating") return;

      // Mode pose: peringatan kecil di layar jika kepala keluar rentang 5–20°
      // (atau sumbu lain bergeser) lebih dari POSE_MODE.warnAfterMs.
      const sessionPose = sessionRef.current?.pose;
      if (sessionPose?.axis) {
        const check = frame.faceValid
          ? framePose(sessionPose, frame.facialTransformationMatrix)
          : null;
        const warn = poseRangeMonitor.update(frame.timestamp, check);
        if (warn !== poseWarningRef.current) {
          poseWarningRef.current = warn;
          setPoseWarning(warn);
        }
      }

      // Detektor tetap diberi frame selama jeda awal (sebelum titik pertama)
      // agar jendelanya sudah terisi saat titik muncul.
      const fixation = fixationDetector.update(frame);

      const driftPoint = driftPointRef.current;
      // Untuk titik drift, point_order = nomor percobaan (1, 2, ...).
      const point = driftPoint
        ? { ...driftPoint, order: driftAttemptRef.current }
        : activePointRef.current;
      if (!point) return;

      const tInPoint = frame.timestamp - point.onset;

      // pre_onset: frame di-capture sebelum titik ini muncul
      // (masih milik tatapan ke titik sebelumnya).
      const phase: Phase =
        tInPoint < 0
          ? "pre_onset"
          : tInPoint < TRANSITION_MS
          ? "transition"
          : "fixation";

      (driftPoint ? driftLogRef : logRef).current.push({
        frame,
        point,
        tInPoint,
        phase,
        fixation,
        fixationAfterOnset:
          fixation.isFixation && fixation.startMs >= point.onset,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        isFullscreen: !!document.fullscreenElement,
      });
    },
    [
      activePointRef,
      driftPointRef,
      fixationDetector,
      headStillMonitor,
      livePitchMon,
      liveYawMon,
      pitchBaseline,
      pitchMonitor,
      poseRangeMonitor,
    ]
  );

  const abortCalibration = (reason: string) => {
    if (stageRef.current !== "calibrating") return;

    sequence.stop();
    driftSequence.stop();
    fixationDetector.reset();
    logRef.current = []; // data sesi yang tidak lengkap dibuang
    driftLogRef.current = [];
    setMessage(reason);
    changeStage("aborted");
    exitFullscreen();
  };

  // Pembatalan aman: keluar layar penuh (Esc) atau pindah tab
  useFullscreenGuard({
    requireFullscreen: REQUIRE_FULLSCREEN,
    onAbort: abortCalibration,
  });

  const startCalibration = async () => {
    setMessage(null);

    const pid = participantId.trim().replace(/[^A-Za-z0-9_-]/g, "");
    if (!pid) {
      setMessage("Isi ID partisipan (huruf, angka, - atau _).");
      return;
    }

    const widthCm = parseNum(widthText);
    const sw = PHYSICAL_SETUP.screenWidthCm;
    if (!Number.isFinite(widthCm) || widthCm < sw.min || widthCm > sw.max) {
      setMessage(`Isi lebar layar dalam cm (${sw.min}–${sw.max} cm).`);
      return;
    }

    const distanceCm = typedDistance;
    if (!isViewingDistanceInRange(distanceCm)) {
      setMessage(
        `Isi jarak aktual mata ke layar hasil ukur. Jaraknya harus ${VIEWING_DISTANCE_LABEL} cm.`
      );
      return;
    }

    if (!cameraType) {
      setMessage("Pilih jenis kamera yang diuji.");
      return;
    }
    if (!cameraInfo) {
      setMessage("Kamera belum siap. Tunggu sampai setting kamera tampil.");
      return;
    }
    if (pairedSetup && !pairedCameraMatch) {
      setMessage(
        "Kamera atau setting yang didapat tidak sama dengan saat kalibrasi. " +
          "Pastikan webcam yang sama terhubung, lalu muat ulang halaman."
      );
      return;
    }
    if (!pairedSetup && !cameraMatch && !acceptMismatch) {
      setMessage(
        "Setting yang didapat kamera tidak sama dengan pilihan. Ganti pilihan, " +
          "atau centang \"tetap lanjut\"."
      );
      return;
    }

    if (!faceIsValid) return;
    if (isPoseMode && !neutralPose) {
      setMessage(
        "Mode pose butuh posisi netral peserta ini. Jalankan kalibrasi NETRAL dulu dengan ID " +
          "yang sama di tab ini."
      );
      return;
    }
    if (!poseReady) {
      setMessage(`Arahkan kepala (${poseSel.label}) sampai indikator pose hijau.`);
      return;
    }
    if (!headReady) {
      setMessage(
        `Tahan kepala tetap diam sekitar ${HEAD_STILL.holdMs / 1000} detik sampai tanda hijau muncul.`
      );
      return;
    }

    if (REQUIRE_FULLSCREEN) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        setMessage(
          `Mode layar penuh gagal diaktifkan. ${sessionLabel} memerlukan layar penuh.`
        );
        return;
      }
    }

    sessionRef.current = {
      participantId: pid,
      sessionId: `${pid}_${formatSessionTime(new Date())}`,
      layoutId: layout.id,
      pairedSessionId,
      screenW: window.screen.width,
      screenH: window.screen.height,
      devicePixelRatio: window.devicePixelRatio,
      screenWidthCm: widthCm,
      viewingDistanceConditionCm: VIEWING_DISTANCE_CONDITION,
      viewingDistanceCm: distanceCm,
      camera: cameraSessionInfo(cameraType, cameraInfo, requested.width, requested.height, frameRate),
      pose: poseSel,
    };
    setSessionId(sessionRef.current.sessionId);
    setSessionInfo(sessionRef.current);

    // Setup kalibrasi disimpan agar test grid & demo memakai kamera/setting yang sama.
    if (!isTest) {
      saveSessionSetup(sessionRef.current.sessionId, {
        version: 1,
        cameraType,
        deviceId: cameraInfo.deviceId,
        resolution,
        frameRate,
        trackWidth: cameraInfo.width,
        trackHeight: cameraInfo.height,
        trackFrameRate: cameraInfo.frameRate,
        screenWidthCm: widthCm,
        viewingDistanceConditionCm: VIEWING_DISTANCE_CONDITION,
        viewingDistanceCm: distanceCm,
        poseCondition: poseSel.condition,
      });
    }

    fixationDetector.reset();
    logRef.current = [];
    resetDrift();
    setSummary(null);
    setDownloaded(false);
    setTestGridHref(null);
    setGazeNote(null);
    setRegionResult(null);
    setDemoHref(null);
    setTestPitchChange(null);
    setHeadPoseResult(null);
    setPoseActual(null);
    poseRangeMonitor.reset();
    poseWarningRef.current = false;
    setPoseWarning(false);
    setExportError(null);

    changeStage("calibrating");

    if (isTest && DRIFT.enabled) {
      // Model dilatih sebelum titik drift tampil, karena pelatihan menahan
      // pemrosesan frame sebentar.
      modelsRef.current = trainPairedModels();
      startDriftAttempt("Bersiap... tatap titik merah di tengah layar.");
    } else {
      if (isTest) modelsRef.current = trainPairedModels();
      startMainPoints();
    }
  };

  // Ketiga model dari kalibrasi pasangan; null jika data latih tidak ada/kurang.
  const trainPairedModels = (): Record<GazeModelKind, GazeModel> | null => {
    const set = parseTrainingSet(readTrainingRaw(pairedSessionId));
    if (!set) return null;
    const models: Partial<Record<GazeModelKind, GazeModel>> = {};
    for (const kind of GAZE_MODEL_KINDS) {
      const model = trainGazeModel(set, kind);
      if (!model) return null;
      models[kind] = model;
    }
    return models as Record<GazeModelKind, GazeModel>;
  };

  const resetDrift = () => {
    modelsRef.current = null;
    driftLogRef.current = [];
    driftAttemptRef.current = 0;
    driftCheckRef.current = null;
    setDriftCheck(null);
    setCorrectedResults(null);
    setDriftDownloaded(false);
  };

  const resetCalibration = () => {
    sequence.stop();
    driftSequence.stop();
    fixationDetector.reset();
    logRef.current = [];
    resetDrift();
    sessionRef.current = null;
    setSessionId(null);
    setSummary(null);
    setMessage(null);
    setDownloaded(false);
    setTestGridHref(null);
    setGazeNote(null);
    setRegionResult(null);
    setDemoHref(null);
    setTestPitchChange(null);
    setHeadPoseResult(null);
    setPoseActual(null);
    setExportError(null);
    pitchMonitor.reset();
    setLivePitch(null);
    changeStage("setup");
  };

  // Ekspor CSV (skema kolom tetap)
  const downloadCSV = () => {
    const rows = logRef.current;
    const session = sessionRef.current;

    if (rows.length === 0 || !session) {
      alert(`Belum ada data ${sessionLabel.toLowerCase()}.`);
      return;
    }

    // Data uji diberi awalan "test_" agar dibaca notebook sebagai test grid.
    const prefix = isTest ? "test" : "calibration";
    downloadCsv(
      buildCalibrationCsv(rows, session),
      `${prefix}_${session.layoutId}_${session.sessionId}.csv`
    );
    setDownloaded(true);
  };

  // CSV evaluasi per frame untuk model yang sedang dipilih (untuk Tobii & dashboard).
  const downloadEvaluationCSV = () => {
    const session = sessionRef.current;
    if (!session || !regionResult) return;
    downloadCsv(
      buildTestEvaluationCsv(
        regionResult.results[gazeModelKind],
        session,
        gazeModelKind,
        driftCheck && correctedResults
          ? { check: driftCheck, corrected: correctedResults[gazeModelKind] }
          : null,
        headPoseResult,
        regionResult.filtered?.[gazeModelKind] ?? null,
        poseActual
      ),
      `test-evaluation_${session.layoutId}_${session.sessionId}_${gazeModelKind}.csv`
    );
  };

  // CSV frame titik drift (semua percobaan). Awalan "drift_" supaya tidak
  // terbaca notebook sebagai data kalibrasi atau test.
  const downloadDriftCSV = () => {
    const session = sessionRef.current;
    if (!session || driftLogRef.current.length === 0) {
      alert("Belum ada data titik drift.");
      return;
    }
    downloadCsv(
      buildCalibrationCsv(driftLogRef.current, { ...session, layoutId: "DRIFT1" }),
      `drift_DRIFT1_${session.sessionId}.csv`
    );
    setDriftDownloaded(true);
  };

  // Simpan model sesi kalibrasi ini ke JSON (format sama dengan gaze_pipeline.py).
  const downloadModels = () => {
    const session = sessionRef.current;
    if (!session || isTest) return;
    const set = buildTrainingSet(logRef.current, session.sessionId, session.layoutId);
    setExportError(null);
    setExportingModel(true);
    // Beri waktu browser menampilkan status sebelum pelatihan dimulai,
    // karena pelatihan SVR & MLP menahan tampilan sebentar.
    window.setTimeout(() => {
      try {
        const bundle = buildModelBundle(set, session);
        const json = bundle ? JSON.stringify(bundle) : "";
        if (json) {
          downloadText(json, `model_${session.layoutId}_${session.sessionId}.json`, "application/json");
          liveLog(logScope, `model JSON diunduh (${(json.length / 1024).toFixed(0)} KB, ${set.X.length} frame latih)`);
        } else if (bundle) {
          setExportError("Model kosong, tidak diunduh.");
        } else {
          setExportError("Frame kalibrasi valid terlalu sedikit untuk melatih model.");
        }
      } catch (err) {
        console.error("Ekspor model gagal:", err);
        setExportError("Model gagal dibuat. Data CSV tidak terpengaruh.");
      } finally {
        setExportingModel(false);
      }
    }, 50);
  };

  // RENDER
  const isCalibrating = stage === "calibrating";
  const visibleDot = driftDot ?? activeDot;

  return (
    <main
      className={`relative min-h-screen overflow-hidden bg-gray-100 ${
        isCalibrating ? "cursor-none" : ""
      }`}
    >
      {/* =====================================
          WEBCAM / MEDIAPIPE
          Selalu ter-mount agar kamera tidak restart.
          ===================================== */}
      <div
        className={
          isCalibrating
            ? "pointer-events-none fixed left-0 top-0 w-[640px] opacity-0"
            : stage === "setup"
            ? "flex justify-center px-8 pt-8"
            : "hidden"
        }
      >
        <div className="w-full max-w-3xl">
          <WebcamFaceLandmarker
            deviceId={deviceId}
            requestedWidth={requested.width}
            requestedHeight={requested.height}
            requestedFrameRate={frameRate}
            showPreview={stage === "setup"}
            onCameraInfo={handleCameraInfo}
            onLiveFps={handleLiveFps}
            onFaceValidChange={setFaceIsValid}
            onFrame={handleFrame}
          />
        </div>
      </div>

      {/* =====================================
          SETUP
          ===================================== */}
      {stage === "setup" && (
        <div className="flex justify-center px-8 py-6">
          <div className="w-full max-w-md rounded-xl bg-white px-8 py-6 text-center shadow-lg">
            <h1 className="mb-1 text-2xl font-bold text-black">
              {isTest ? "Test Grid" : "Kalibrasi"} {pointCount} Titik
            </h1>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-400">
              Layout {layout.id}
            </p>

            <p className="mb-4 text-sm text-gray-600">
              Posisikan wajah di dalam area panduan. Selama{" "}
              {sessionLabel.toLowerCase()}, tatap titik pusat lingkaran merah
              sampai titik berpindah, dan usahakan kepala tetap diam. Tekan Esc
              untuk membatalkan.
            </p>

            {isTest && (
              <div
                className={`mb-4 rounded-lg p-3 text-left text-xs ${
                  pairedSessionId
                    ? "bg-green-50 text-green-900"
                    : "bg-amber-50 text-amber-900"
                }`}
              >
                {pairedSessionId ? (
                  <>
                    Data uji untuk sesi kalibrasi{" "}
                    <span className="font-semibold">{pairedSessionId}</span>.
                    Jangan ubah posisi duduk sejak kalibrasi.
                  </>
                ) : (
                  <>
                    Tidak terhubung dengan sesi kalibrasi. Sebaiknya buka halaman
                    ini lewat tombol &quot;Lanjut ke Test Grid&quot; setelah
                    kalibrasi, agar data uji terpasang dengan sesinya.
                  </>
                )}
              </div>
            )}

            <label className="mb-4 block text-left text-sm font-medium text-gray-700">
              ID Partisipan
              <input
                type="text"
                value={participantId}
                onChange={(e) => setParticipantId(e.target.value)}
                placeholder="contoh: P01"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-normal"
              />
            </label>

            {isTest && pairedSessionId && !pairedSetup && (
              <p className="mb-4 rounded-lg bg-amber-50 p-3 text-left text-xs text-amber-900">
                Setting kamera dari kalibrasi tidak ditemukan di tab ini. Pilih kamera,
                jenis kamera, resolusi, FPS, dan jarak yang SAMA PERSIS dengan kalibrasi.
              </p>
            )}
            {locked && (
              <p className="mb-4 rounded-lg bg-gray-50 p-3 text-left text-xs text-gray-600">
                Kamera, setting, dan jarak dikunci sama dengan sesi kalibrasi.
              </p>
            )}

            <CameraSetupPanel
              devices={devices}
              deviceId={deviceId || cameraInfo?.deviceId || ""}
              onDeviceChange={(id) => changeCamera(() => setDeviceIdSel(id))}
              cameraType={cameraType}
              onCameraTypeChange={setCameraTypeSel}
              resolution={resolution}
              onResolutionChange={(r) => changeCamera(() => setResolutionSel(r))}
              frameRate={frameRate}
              onFrameRateChange={(fps) => changeCamera(() => setFrameRateSel(fps))}
              locked={locked}
              info={cameraInfo}
              liveFps={liveFps}
              settingsMatch={cameraMatch}
            />

            {!locked && cameraInfo && !cameraMatch && (
              <label className="mb-4 flex items-start gap-2 text-left text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={acceptMismatch}
                  onChange={(e) => setAcceptMismatch(e.target.checked)}
                  className="mt-0.5"
                />
                Tetap lanjut dengan setting yang didapat kamera (tercatat tidak sesuai).
              </label>
            )}
            {locked && cameraInfo && !pairedCameraMatch && (
              <p className="mb-4 rounded-lg bg-red-50 p-2 text-left text-xs text-red-800">
                Setting yang didapat kamera tidak sama dengan saat kalibrasi.
              </p>
            )}

            <div className="mb-4 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
              <label className="block text-sm font-medium text-gray-700">
                Lebar layar (cm)
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={widthText}
                  onChange={(e) => setScreenWidthCm(e.target.value)}
                  disabled={locked}
                  placeholder="contoh: 34.5"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-normal disabled:bg-gray-100"
                />
              </label>
              <label className="block text-sm font-medium text-gray-700">
                Jarak aktual (cm, {VIEWING_DISTANCE_LABEL})
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  value={distanceText}
                  onChange={(e) => setViewingDistanceSel(e.target.value)}
                  disabled={locked}
                  placeholder={VIEWING_DISTANCE_LABEL}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-normal disabled:bg-gray-100"
                />
              </label>
            </div>

            {distanceOutsideCondition && (
              <p className="mb-4 rounded-lg bg-red-50 p-2 text-left text-xs text-red-800">
                Jarak {distanceText} cm di luar rentang {VIEWING_DISTANCE_LABEL} cm. Atur ulang
                posisi duduk.
              </p>
            )}

            <div className="mb-4 rounded-lg bg-blue-50 p-3 text-left text-xs text-blue-900">
              <p className="mb-1 font-semibold">Protokol pengukuran</p>
              <ol className="list-decimal space-y-0.5 pl-4">
                <li>
                  Lebar layar: ukur area tampilan (tanpa bingkai) dari kiri ke
                  kanan dengan penggaris.
                </li>
                <li>
                  Jarak: peserta duduk senyamannya di {VIEWING_DISTANCE_LABEL} cm dengan
                  kepala di tengah panduan. Ukur jarak mata ke layar dengan meteran, lalu isi
                  nilai sebenarnya.
                </li>
                <li>
                  Kamera: pastikan setting yang didapat sesuai pilihan dan FPS
                  kamera terukur stabil (cahaya cukup, charger terpasang).
                </li>
                <li>Pertahankan posisi duduk selama sesi.</li>
              </ol>
            </div>

            <div className="mb-4">
              {faceIsValid ? (
                <p className="font-medium text-green-600">
                  ✓ Posisi wajah sesuai
                </p>
              ) : (
                <p className="font-medium text-red-500">
                  ✕ Sesuaikan posisi wajah
                </p>
              )}
            </div>

            <div className="mb-4 rounded-lg border border-gray-200 p-3 text-left">
              <p className="mb-2 text-sm font-semibold text-gray-800">Kondisi pose kepala</p>
              <label className="block text-sm font-medium text-gray-700">
                Arah
                <select
                  value={poseDirSel}
                  onChange={(e) => setPoseDirSel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-2 py-2 font-normal"
                >
                  <option value={POSE_CONDITION}>Netral</option>
                  {POSE_DIRECTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} ({POSE_MODE.rangeDeg.min}–{POSE_MODE.rangeDeg.max}°)
                    </option>
                  ))}
                </select>
              </label>
              {isTest && !samePoseAsCalibration && (
                <p className="mt-2 text-xs text-gray-600">
                  Pose berbeda dari kalibrasi pasangan (
                  {pairedSetup?.poseCondition ?? POSE_CONDITION}). Cek pitch dibanding kalibrasi
                  tidak ditampilkan.
                </p>
              )}
              {isPoseMode && (
                <PoseGuide pose={poseSel} hasNeutral={!!neutralPose} check={poseCheck} />
              )}
            </div>

            {HEAD_STILL.enabled && faceIsValid && <HeadStillCheck status={headStill} />}

            {isTest && DRIFT.enabled && (
              <p className="mb-4 rounded-lg bg-blue-50 p-3 text-left text-xs text-blue-900">
                Sebelum {pointCount} titik test, akan muncul <strong>1 titik di tengah layar</strong>{" "}
                (drift correction). Tatap sampai hilang dan jangan menggerakkan kepala. Titik ini
                bisa muncul sekali lagi.
              </p>
            )}

            {isTest && pairedSessionId && samePoseAsCalibration && (
              <PitchCheck
                baseline={pitchBaseline}
                change={
                  pitchBaseline !== null && livePitch !== null ? livePitch - pitchBaseline : null
                }
              />
            )}

            {message && (
              <p className="mb-4 text-sm text-red-500">{message}</p>
            )}

            <button
              onClick={startCalibration}
              disabled={!canStart}
              className={`rounded-lg px-6 py-3 font-medium text-white ${
                canStart
                  ? "bg-blue-600 hover:bg-blue-700"
                  : "cursor-not-allowed bg-gray-400"
              }`}
            >
              Mulai {sessionLabel}
            </button>
          </div>
        </div>
      )}

      {/* =====================================
          KALIBRASI
          ===================================== */}
      {isCalibrating && (
        <div className="fixed inset-0 z-20 bg-gray-100">
          {visibleDot ? (
            <CalibrationDot
              key={driftDot ? "drift" : visibleDot.order}
              x={visibleDot.x}
              y={visibleDot.y}
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <p className="text-lg text-gray-500">
                {waitText}
              </p>
            </div>
          )}

          {activeDot && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-xs text-gray-400">
              {activeDot.order} / {pointCount}
            </div>
          )}

          {poseWarning && sessionInfo?.pose.axis && (
            <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded bg-amber-100 px-3 py-1 text-xs text-amber-900">
              Posisi kepala keluar rentang ({sessionInfo.pose.label}). Kembalikan kepala ke posisi
              awal, mata tetap menatap titik.
            </div>
          )}
        </div>
      )}

      {/* =====================================
          DIBATALKAN
          ===================================== */}
      {stage === "aborted" && (
        <div className="flex min-h-screen items-center justify-center p-8">
          <div className="max-w-md rounded-xl bg-white p-8 text-center shadow-lg">
            <h1 className="mb-3 text-2xl font-bold text-red-500">
              {sessionLabel} Dibatalkan
            </h1>
            <p className="mb-6 text-gray-600">{message}</p>
            <button
              onClick={resetCalibration}
              className="rounded-lg bg-gray-700 px-6 py-3 font-medium text-white hover:bg-gray-800"
            >
              Kembali
            </button>
          </div>
        </div>
      )}

      {/* =====================================
          SELESAI
          ===================================== */}
      {stage === "finished" && summary && (
        <SessionSummaryCard
          title={`${sessionLabel} Selesai`}
          summary={summary}
          sessionId={sessionId ?? undefined}
          onDownload={downloadCSV}
          onReset={resetCalibration}
          resetLabel={`Ulangi ${sessionLabel}`}
          downloaded={downloaded}
          nextReady={downloaded && (!driftCheck || driftDownloaded)}
          nextHref={(isTest ? demoHref && `${demoHref}&model=${gazeModelKind}` : testGridHref) ?? undefined}
          nextLabel={isTest ? "Coba Demo Region" : "Lanjut ke Test Grid"}
        >
          {sessionInfo && <CameraSummary session={sessionInfo} summary={summary} />}
          {testPitchChange !== null && <PitchResult change={testPitchChange} />}
          {poseActual && sessionInfo && <PoseResult pose={sessionInfo.pose} summary={poseActual} />}
          {!isTest && (
            <div className="mb-6 text-sm">
              <button
                type="button"
                onClick={downloadModels}
                disabled={exportingModel}
                className="rounded-lg border border-blue-600 px-4 py-2 font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-wait disabled:opacity-60"
              >
                {exportingModel ? "Melatih model..." : "Simpan model (JSON)"}
              </button>
              <p className="mt-1 text-xs text-gray-500">
                Opsional. Berisi model Ridge, SVR, dan MLP dari kalibrasi ini, dan bisa dibaca
                gaze_pipeline.py. Tetap unduh CSV sebagai data utama.
              </p>
              {exportError && <p className="mt-1 text-xs text-red-600">{exportError}</p>}
            </div>
          )}
          {regionResult && (
            <TestRegionResultView
              results={regionResult.results}
              filtered={regionResult.filtered}
              screenW={regionResult.screenW}
              screenH={regionResult.screenH}
              selected={gazeModelKind}
              onSelect={setGazeModelKind}
            />
          )}
          {regionResult && (
            <div className="mb-6 -mt-3 text-sm">
              <button
                type="button"
                onClick={downloadEvaluationCSV}
                className="rounded-lg border border-blue-600 px-4 py-2 font-medium text-blue-700 hover:bg-blue-50"
              >
                Unduh evaluasi per frame – {GAZE_MODELS[gazeModelKind].label} (CSV)
              </button>
              <p className="mt-1 text-xs text-gray-500">
                Berisi tebakan model per frame + timestamp untuk dicocokkan dengan data Tobii,
                dan bisa dibuka di dashboard.
              </p>
            </div>
          )}
          {driftCheck && (
            <DriftResultView
              check={driftCheck}
              raw={regionResult?.results ?? null}
              corrected={correctedResults}
              downloaded={driftDownloaded}
              onDownload={downloadDriftCSV}
            />
          )}
          {gazeNote && (
            <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{gazeNote}</p>
          )}
          {isTest && demoHref && (
            <LmsTaskLink
              href={`${demoHref.replace("/gaze-demo?", "/lms?")}&model=${LMS_GAZE_MODEL}`}
              ready={downloaded && (!driftCheck || driftDownloaded)}
            />
          )}
        </SessionSummaryCard>
      )}
    </main>
  );
}

const fmtDeg = (v: number) => `${Math.abs(v).toFixed(1).replace(".", ",")}°`;

// Petunjuk arah gerak kepala agar pose masuk rentang (selisih dalam derajat
// mentah: pitch + = tundukkan, yaw + = menoleh ke kiri).
function poseHints(pose: PoseSetting, c: PoseCheck): string[] {
  const hints: string[] = [];
  if (!pose.axis) return hints;
  // Sumbu arah pose: kurang dari batas bawah -> ke batas bawah; lebih -> ke batas atas.
  const edge = c.axisDeg < pose.rangeMinDeg ? pose.rangeMinDeg : c.axisDeg > pose.rangeMaxDeg ? pose.rangeMaxDeg : NaN;
  const needAxis = Number.isFinite(edge) ? pose.sign * (edge - c.axisDeg) : 0;
  // Sumbu lain: kembali ke netral.
  const needOff = Math.abs(c.offAxisDeg) > POSE_MODE.offAxisMaxDeg ? -c.offAxisDeg : 0;
  const needPitch = pose.axis === "pitch" ? needAxis : needOff;
  const needYaw = pose.axis === "yaw" ? needAxis : needOff;
  if (needPitch !== 0) {
    hints.push(`${needPitch > 0 ? "tundukkan" : "angkat"} kepala ±${fmtDeg(needPitch)}`);
  }
  if (needYaw !== 0) {
    hints.push(`menoleh ke ${needYaw > 0 ? "kiri" : "kanan"} ±${fmtDeg(needYaw)}`);
  }
  return hints;
}

// Layar setup mode pose: posisi kepala sekarang vs target (relatif netral).
// Diagram dilihat dari sudut pandang peserta: kiri = menoleh ke kiri,
// bawah = menunduk.
function PoseGuide({
  pose,
  hasNeutral,
  check,
}: {
  pose: PoseSetting;
  hasNeutral: boolean;
  check: PoseCheck | null;
}) {
  if (!hasNeutral) {
    return (
      <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-800">
        Posisi netral peserta ini belum ada di tab ini. Jalankan kalibrasi <strong>Netral</strong>{" "}
        dulu dengan ID partisipan yang sama, lalu kembali ke mode pose.
      </p>
    );
  }
  const R = 30; // rentang diagram (derajat)
  const S = 160;
  const k = S / 2 / R;
  const px = (dYaw: number) => S / 2 - Math.max(-R, Math.min(R, dYaw)) * k;
  const py = (dPitch: number) => S / 2 + Math.max(-R, Math.min(R, dPitch)) * k;
  const pitchAxis = pose.axis === "pitch";
  const off = POSE_MODE.offAxisMaxDeg;
  // Pita target dalam derajat mentah: [yawMin, yawMax] x [pitchMin, pitchMax]
  const a = pose.sign * pose.rangeMinDeg;
  const b = pose.sign * pose.rangeMaxDeg;
  const band: [number, number] = [Math.min(a, b), Math.max(a, b)];
  const [y0, y1] = pitchAxis ? [-off, off] : band;
  const [p0, p1] = pitchAxis ? band : [-off, off];
  // Garis anjuran (tengah rentang).
  const sx = px(pose.targetYawDeg);
  const sy = py(pose.targetPitchDeg);
  const hints = check ? poseHints(pose, check) : [];
  const range = `${pose.rangeMinDeg}–${pose.rangeMaxDeg}°`;

  return (
    <div className="mt-3 flex items-start gap-3">
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} className="shrink-0 rounded bg-gray-50">
        <line x1={S / 2} y1={0} x2={S / 2} y2={S} stroke="#d1d5db" />
        <line x1={0} y1={S / 2} x2={S} y2={S / 2} stroke="#d1d5db" />
        <rect
          x={px(y1)}
          y={py(p0)}
          width={px(y0) - px(y1)}
          height={py(p1) - py(p0)}
          fill={check?.inRange ? "#bbf7d0" : "#fde68a"}
          stroke={check?.inRange ? "#16a34a" : "#d97706"}
        />
        {pitchAxis ? (
          <line x1={px(off)} x2={px(-off)} y1={sy} y2={sy} stroke="#6b7280" strokeDasharray="3 2" />
        ) : (
          <line x1={sx} x2={sx} y1={py(-off)} y2={py(off)} stroke="#6b7280" strokeDasharray="3 2" />
        )}
        <circle cx={S / 2} cy={S / 2} r={3} fill="#9ca3af" />
        {check && (
          <circle
            cx={px(check.dYaw)}
            cy={py(check.dPitch)}
            r={6}
            fill={check.inRange ? "#16a34a" : "#dc2626"}
          />
        )}
        <text x={4} y={S / 2 - 4} fontSize={9} fill="#6b7280">kiri</text>
        <text x={S - 26} y={S / 2 - 4} fontSize={9} fill="#6b7280">kanan</text>
        <text x={S / 2 + 4} y={10} fontSize={9} fill="#6b7280">atas</text>
        <text x={S / 2 + 4} y={S - 4} fontSize={9} fill="#6b7280">bawah</text>
      </svg>
      <div className="text-xs">
        <p className="mb-1 font-semibold text-gray-800">Target: {pose.label}</p>
        {check ? (
          <>
            <p className="text-gray-700">
              Sekarang: <strong>{fmtDeg(check.axisDeg)}</strong> ke arah target
              {check.axisDeg < 0 ? " (berlawanan arah)" : ""}; sumbu lain {fmtDeg(check.offAxisDeg)}
            </p>
            <p className={`mt-1 font-medium ${check.inRange ? "text-green-700" : "text-amber-700"}`}>
              {check.inRange
                ? "✓ Pose sesuai. Tahan sampai tombol mulai aktif."
                : `Arahkan: ${hints.join(", ")}`}
            </p>
          </>
        ) : (
          <p className="text-gray-500">Mengukur pose kepala...</p>
        )}
        <p className="mt-2 text-gray-500">
          Titik abu-abu = posisi netral. Pita = rentang {range} (sumbu lain maks. {off}°). Garis
          putus-putus = anjuran sekitar {fmtDeg(POSE_MODE.suggestedDeg)}; sudut berapa pun di
          dalam pita boleh dan dicatat. Mata tetap menatap titik di layar, kepala yang diputar.
        </p>
      </div>
    </div>
  );
}

// Ringkasan sesi mode pose: pose aktual (median) & % frame di dalam rentang.
// Peringatan jika median di luar rentang atau < 80% frame di dalam rentang.
const POSE_IN_RANGE_OK_PCT = 80;

function PoseResult({ pose, summary }: { pose: PoseSetting; summary: PoseSessionSummary }) {
  const ok = summary.inRange && summary.inRangePct >= POSE_IN_RANGE_OK_PCT;
  return (
    <p
      className={`mb-6 rounded-lg p-3 text-sm ${
        ok ? "bg-gray-50 text-gray-700" : "bg-amber-50 text-amber-900"
      }`}
    >
      {ok ? "✓" : "⚠"} Pose aktual selama sesi ({pose.label}): <strong>{fmtDeg(summary.axisDeg)}</strong>{" "}
      (median), sumbu lain {fmtDeg(summary.offAxisDeg)};{" "}
      {summary.inRangePct.toFixed(0)}% frame di dalam rentang.
      {!ok && " Kepala sering keluar rentang; catat, dan pertimbangkan mengulang sesi ini."}
    </p>
  );
}

// Layar setup: kepala sudah diam cukup lama? Tombol mulai baru aktif jika ya.
function HeadStillCheck({ status }: { status: HeadStillStatus }) {
  const pct = Math.min(100, (100 * status.heldMs) / HEAD_STILL.holdMs);
  return (
    <div
      className={`mb-4 rounded-lg p-3 text-left text-xs ${
        status.stable ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900"
      }`}
    >
      <p className="mb-1.5 font-medium">
        {status.stable
          ? "✓ Kepala sudah diam. Pertahankan posisi ini selama sesi."
          : `Tatap tengah layar dan tahan kepala diam ${HEAD_STILL.holdMs / 1000} detik...`}
      </p>
      <div className="h-1.5 w-full overflow-hidden rounded bg-white">
        <div
          className={`h-full transition-[width] duration-200 ${
            status.stable ? "bg-green-500" : "bg-amber-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {!status.stable && (
        <p className="mt-1.5 text-amber-800">
          Duduk bersandar dengan nyaman. Hitungan diulang jika kepala bergerak lebih dari{" "}
          {HEAD_STILL.maxDeviationDeg}°. Berkedip boleh.
        </p>
      )}
    </div>
  );
}

const fmtPitchChange = (v: number) =>
  `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1).replace(".", ",")}°`;
const isPitchChanged = (v: number) => Math.abs(v) > HEAD_POSE.maxPitchChangeDeg;

// Layar setup test grid: pitch kepala sekarang dibanding saat kalibrasi.
// Hanya peringatan, tidak menghalangi tombol mulai.
function PitchCheck({ baseline, change }: { baseline: number | null; change: number | null }) {
  if (baseline === null || change === null) {
    return (
      <p className="mb-4 rounded-lg bg-gray-50 p-3 text-left text-xs text-gray-600">
        {baseline === null
          ? "Perubahan pose kepala tidak bisa dicek: data pose kalibrasi tidak ada di tab ini."
          : "Mengukur pose kepala..."}
      </p>
    );
  }
  const changed = isPitchChanged(change);
  return (
    <p
      className={`mb-4 rounded-lg p-3 text-left text-xs ${
        changed ? "bg-amber-50 text-amber-900" : "bg-green-50 text-green-900"
      }`}
    >
      {changed ? "⚠" : "✓"} Pose kepala dibanding kalibrasi: {fmtPitchChange(change)} (batas ±
      {HEAD_POSE.maxPitchChangeDeg}°).
      {changed &&
        ` Kepala lebih ${change > 0 ? "menunduk" : "mendongak"} daripada saat kalibrasi. ` +
          "Kembalikan posisi duduk sambil menatap tengah layar sebelum mulai."}
    </p>
  );
}

// Ringkasan test grid: perubahan median pitch dari kalibrasi ke test.
function PitchResult({ change }: { change: number }) {
  const changed = isPitchChanged(change);
  return (
    <p
      className={`mb-6 rounded-lg p-3 text-sm ${
        changed ? "bg-amber-50 text-amber-900" : "bg-gray-50 text-gray-700"
      }`}
    >
      {changed ? "⚠" : "✓"} Perubahan pose kepala (pitch) kalibrasi → test:{" "}
      {fmtPitchChange(change)} (batas ±{HEAD_POSE.maxPitchChangeDeg}°).
      {changed &&
        ` Kepala lebih ${change > 0 ? "menunduk" : "mendongak"}, sehingga tebakan rawan ` +
          "bergeser ke atas atau bawah. Catat, lalu ikuti aturan pengulangan sesi."}
    </p>
  );
}

// Ringkasan setting kamera & FPS sesi (dipilih vs didapat vs terukur).
function CameraSummary({ session, summary }: { session: SessionInfo; summary: SessionSummary }) {
  const c = session.camera;
  const n = (v: number | undefined, d = 0) =>
    typeof v === "number" && Number.isFinite(v) ? v.toFixed(d) : "-";
  const cameraFpsLow =
    Number.isFinite(summary.cameraFps) &&
    typeof c.trackFrameRate === "number" &&
    summary.cameraFps < c.trackFrameRate * 0.85;
  return (
    <section className="mb-6 rounded-lg border border-gray-200 p-4 text-sm">
      <h2 className="mb-2 text-lg font-semibold text-black">Kamera & FPS sesi ini</h2>
      <p className="mb-2 text-xs text-gray-500">
        {c.label || "Kamera"} · jenis: {c.cameraType} · jarak {session.viewingDistanceConditionCm} cm
        (aktual {session.viewingDistanceCm} cm)
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg bg-gray-50 p-3">
          <p className="text-gray-500">Dipilih</p>
          <p className="font-semibold text-black">
            {c.requestedWidth}×{c.requestedHeight} / {c.requestedFrameRate} FPS
          </p>
        </div>
        <div className={`rounded-lg p-3 ${c.settingsMatch ? "bg-gray-50" : "bg-red-50"}`}>
          <p className="text-gray-500">Didapat {c.settingsMatch ? "✓" : "⚠"}</p>
          <p className="font-semibold text-black">
            {n(c.trackWidth)}×{n(c.trackHeight)} / {n(c.trackFrameRate, 1)} FPS
          </p>
        </div>
        <div className={`rounded-lg p-3 ${cameraFpsLow ? "bg-amber-50" : "bg-gray-50"}`}>
          <p className="text-gray-500">FPS kamera terukur</p>
          <p className="font-semibold text-black">
            {Number.isFinite(summary.cameraFps) ? summary.cameraFps.toFixed(1) : "tidak terukur"}
          </p>
        </div>
        <div className="rounded-lg bg-gray-50 p-3">
          <p className="text-gray-500">FPS diproses</p>
          <p className="font-semibold text-black">{n(summary.processedFps, 1)}</p>
        </div>
      </div>
      {cameraFpsLow && (
        <p className="mt-2 text-xs text-amber-800">
          FPS kamera lebih rendah dari setting. Penyebab umum: cahaya kurang (exposure otomatis).
        </p>
      )}
    </section>
  );
}

// Tautan ke tugas LMS (app/lms) setelah test grid; memakai kalibrasi & model yang sama.
function LmsTaskLink({ href, ready }: { href: string; ready: boolean }) {
  return (
    <div className="mb-6 rounded-lg border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
      <p className="mb-2 font-semibold">Tugas LMS (eye tracking saat navigasi)</p>
      {ready ? (
        <Link
          href={href}
          className="inline-block rounded-lg bg-indigo-700 px-4 py-2 font-medium text-white hover:bg-indigo-800"
        >
          Mulai Tugas LMS
        </Link>
      ) : (
        <p className="text-xs">Unduh semua data test grid dulu, baru tombol ini aktif.</p>
      )}
    </div>
  );
}
