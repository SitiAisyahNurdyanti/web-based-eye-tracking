// Pencatatan sesi LMS: tatapan per frame, event (pindah halaman, klik, scroll)
// dan posisi kotak AOI. Semua waktu memakai epoch ms (sama dengan CSV
// kalibrasi), sehingga bisa disinkronkan dengan Tobii.
//
// Posisi AOI dicatat dalam koordinat DOKUMEN (sudah ditambah scroll), jadi
// cukup dicatat saat masuk halaman / ukuran jendela berubah. Untuk tahu AOI
// di layar pada frame tertentu: rect_dokumen - scroll pada frame itu.
// Pengecualian: AOI sticky (fixed_on_screen = 1, mis. sidebar) dicatat dalam
// koordinat layar dan tidak dikurangi scroll.

import { AOI_NONE, AOI_OFFSCREEN } from "./config";

export type GazeLogRow = {
  timestamp: number;
  page: string;
  faceValid: boolean;
  features: number[] | null;
  headPitchDeg: number;
  headYawDeg: number;
  // Tebakan model (0-1 layar) sebelum dan sesudah One Euro filter.
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  // Titik tatapan (setelah filter) dalam px viewport.
  px: number;
  py: number;
  scrollX: number;
  scrollY: number;
  viewportW: number;
  viewportH: number;
  // AOI yang terkena titik tatapan (setelah filter); "" jika wajah tidak valid.
  aoi: string;
  mouseX: number;
  mouseY: number;
  fullscreen: boolean;
};

export type LmsEventType =
  | "task_start"
  | "page_enter"
  | "click"
  | "scroll"
  | "resize"
  | "fullscreen_exit"
  | "fullscreen_enter"
  | "tab_hidden"
  | "tab_visible"
  | "download"
  | "quiz_answer"
  | "task_done";

export type LmsEvent = {
  timestamp: number;
  type: LmsEventType;
  page: string;
  aoi: string;
  // Keterangan tambahan: target klik, posisi scroll, dll.
  detail: string;
  x: number;
  y: number;
};

export type AoiRectRow = {
  timestamp: number;
  page: string;
  aoi: string;
  left: number;
  top: number;
  width: number;
  height: number;
  viewportW: number;
  viewportH: number;
  docH: number;
  // true = elemen sticky/fixed (mis. sidebar): posisinya tetap di LAYAR,
  // jadi left/top adalah koordinat viewport, bukan dokumen.
  fixed: boolean;
};

export type LmsSessionMeta = {
  lmsSessionId: string;
  participantId: string;
  calSessionId: string;
  model: string;
  nTrain: number;
  gazeFilter: boolean;
  screenW: number;
  screenH: number;
  devicePixelRatio: number;
  userAgent: string;
  startedAt: number;
  endedAt: number | null;
  task: string;
};

type Cell = string | number | boolean | null | undefined;

function fmt(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 1e4) / 1e4) : "";
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const toCsv = (rows: Cell[][]) => rows.map((r) => r.map(fmt).join(",")).join("\n");

// AOI di bawah titik (px viewport). Elemen [data-aoi] tidak boleh tumpang tindih,
// jadi kotak pertama yang memuat titik langsung dipakai.
// Titik di luar viewport = "offscreen" (dipisah dari "none" = di layar, di luar AOI).
export function aoiAt(els: readonly Element[], x: number, y: number): string {
  if (!(x >= 0 && x <= window.innerWidth && y >= 0 && y <= window.innerHeight)) return AOI_OFFSCREEN;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
      return el.getAttribute("data-aoi") ?? AOI_NONE;
    }
  }
  return AOI_NONE;
}

export function snapshotAoiRects(els: readonly Element[], page: string, timestamp: number): AoiRectRow[] {
  const sx = window.scrollX;
  const sy = window.scrollY;
  const docH = document.documentElement.scrollHeight;
  return els.map((el) => {
    const r = el.getBoundingClientRect();
    const fixed = el.hasAttribute("data-aoi-fixed");
    return {
      timestamp,
      page,
      aoi: el.getAttribute("data-aoi") ?? "",
      left: fixed ? r.left : r.left + sx,
      top: fixed ? r.top : r.top + sy,
      width: r.width,
      height: r.height,
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      docH,
      fixed,
    };
  });
}

export function buildGazeCsv(rows: GazeLogRow[], meta: LmsSessionMeta, featureNames: readonly string[]): string {
  const headers = [
    "lms_session_id",
    "participant_id",
    "timestamp_ms",
    "t_rel_ms",
    "page",
    "face_valid",
    ...featureNames,
    "head_pitch_deg",
    "head_yaw_deg",
    "gaze_x_norm_raw",
    "gaze_y_norm_raw",
    "gaze_x_norm",
    "gaze_y_norm",
    "gaze_x_px",
    "gaze_y_px",
    "scroll_x",
    "scroll_y",
    "viewport_w",
    "viewport_h",
    "aoi",
    "mouse_x",
    "mouse_y",
    "fullscreen",
  ];
  const body = rows.map((r) => [
    meta.lmsSessionId,
    meta.participantId,
    r.timestamp.toFixed(3),
    r.timestamp - meta.startedAt,
    r.page,
    r.faceValid,
    ...(r.features ?? featureNames.map(() => null)),
    r.headPitchDeg,
    r.headYawDeg,
    r.rawX,
    r.rawY,
    r.x,
    r.y,
    r.px,
    r.py,
    r.scrollX,
    r.scrollY,
    r.viewportW,
    r.viewportH,
    r.aoi,
    r.mouseX,
    r.mouseY,
    r.fullscreen,
  ]);
  return toCsv([headers, ...body]);
}

export function buildEventsCsv(events: LmsEvent[], meta: LmsSessionMeta): string {
  const headers = ["lms_session_id", "timestamp_ms", "t_rel_ms", "type", "page", "aoi", "detail", "x", "y"];
  const body = events.map((e) => [
    meta.lmsSessionId,
    e.timestamp.toFixed(3),
    e.timestamp - meta.startedAt,
    e.type,
    e.page,
    e.aoi,
    e.detail,
    e.x,
    e.y,
  ]);
  return toCsv([headers, ...body]);
}

export function buildAoiCsv(rects: AoiRectRow[], meta: LmsSessionMeta): string {
  const headers = [
    "lms_session_id",
    "timestamp_ms",
    "t_rel_ms",
    "page",
    "aoi",
    "doc_left_px",
    "doc_top_px",
    "width_px",
    "height_px",
    "viewport_w",
    "viewport_h",
    "doc_h",
    "fixed_on_screen",
  ];
  const body = rects.map((r) => [
    meta.lmsSessionId,
    r.timestamp.toFixed(3),
    r.timestamp - meta.startedAt,
    r.page,
    r.aoi,
    r.left,
    r.top,
    r.width,
    r.height,
    r.viewportW,
    r.viewportH,
    r.docH,
    r.fixed,
  ]);
  return toCsv([headers, ...body]);
}
