// File untuk susun & download CSV

import type { GazeModelKind } from "@/lib/eyetracking/config";
import { appliedOffset, type DriftCheck } from "@/lib/gaze/drift";
import type { TestRegionResult } from "@/lib/gaze/testResult";

import { EYE_INDICES, IRIS_INDICES, PHYSICAL_SETUP, POSE_CONDITION } from "./config";
import { headPitchDeg, headYawDeg, type HeadPoseSummary } from "./headPose";
import { framePose, type PoseSessionSummary } from "./pose";
import { cameraFpsOf } from "./summary";
import type { LogRow, SessionInfo } from "./types";

type Cell = number | boolean | string | null | undefined;

// Nilai kosong/NaN -> "", teks dengan koma/kutip/baris baru diberi tanda kutip.
function fmt(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

// Kolom setting kamera & jarak, sama untuk CSV raw dan CSV evaluasi.
// Nama kolom mengikuti dashboard (repo rekan) agar bisa langsung dibaca.
const SESSION_SETUP_HEADERS = [
  "camera_type",
  "camera_label",
  "requested_video_w",
  "requested_video_h",
  "requested_frame_rate_fps",
  "track_settings_video_w",
  "track_settings_video_h",
  "track_settings_frame_rate_fps",
  "camera_max_video_w",
  "camera_max_video_h",
  "camera_max_frame_rate_fps",
  "camera_settings_match",
  "viewing_distance_condition_cm",
  "viewing_distance_range_min_cm",
  "viewing_distance_range_max_cm",
];

function sessionSetupValues(session: SessionInfo): Cell[] {
  const c = session.camera;
  // Rentang jarak tertutup [min, max] (sejak 10 Des 2026: 45–60 cm).
  const range = PHYSICAL_SETUP.viewingDistanceRangeCm;
  return [
    c.cameraType,
    c.label,
    c.requestedWidth,
    c.requestedHeight,
    c.requestedFrameRate,
    c.trackWidth,
    c.trackHeight,
    c.trackFrameRate,
    c.maxWidth,
    c.maxHeight,
    c.maxFrameRate,
    c.settingsMatch,
    session.viewingDistanceConditionCm,
    range.min,
    range.max,
  ];
}

// Kolom mode pose (raw & evaluasi). Target = sudut anjuran (tengah rentang)
// sebagai selisih dari netral; ref = posisi netral peserta (dari kalibrasi
// netral); range = rentang sudut yang diperbolehkan pada sumbu arah pose.
const POSE_HEADERS = [
  "pose_target_pitch_deg",
  "pose_target_yaw_deg",
  "pose_ref_pitch_deg",
  "pose_ref_yaw_deg",
  "pose_ref_session_id",
  // Tambahan 10 Des 2026: rentang sudut (kosong untuk netral).
  "pose_range_min_deg",
  "pose_range_max_deg",
];

function poseValues(session: SessionInfo): Cell[] {
  const p = session.pose;
  return [
    p?.targetPitchDeg,
    p?.targetYawDeg,
    p?.refPitchDeg,
    p?.refYawDeg,
    p?.refSessionId,
    p?.rangeMinDeg,
    p?.rangeMaxDeg,
  ];
}

// Kolom per frame (raw): sudut kepala relatif netral & status rentang.
// pose_axis_deg = besar putaran ke arah pose (+ = searah); pose_in_range =
// di dalam rentang DAN sumbu lain <= offAxisMaxDeg. Kosong jika tidak ada
// posisi netral/matriks; pose_* kosong untuk sesi netral.
const POSE_FRAME_HEADERS = [
  "head_pitch_rel_deg",
  "head_yaw_rel_deg",
  "pose_axis_deg",
  "pose_in_range",
];

function poseFrameValues(session: SessionInfo, matrix: number[]): Cell[] {
  const p = session.pose;
  if (!p) return [undefined, undefined, undefined, undefined];
  const relPitch = headPitchDeg(matrix) - p.refPitchDeg;
  const relYaw = headYawDeg(matrix) - p.refYawDeg;
  const c = p.axis ? framePose(p, matrix) : null;
  return [relPitch, relYaw, c?.axisDeg, c ? c.inRange : undefined];
}

// Skema kolom tetap untuk raw log kalibrasi.
// Kolom baru selalu ditambahkan di AKHIR agar urutan kolom lama tidak berubah.
export function buildCalibrationCsv(rows: LogRow[], session: SessionInfo): string {
  const headers: string[] = [
    "participant_id",
    "session_id",
    "pose_condition",
    "calibration_layout",
    "paired_session_id",
    "frame_index",
    "timestamp_ms",
    "timestamp_source",
    "detection_ms",
    "point_id",
    "point_order",
    "point_onset_ms",
    "t_in_point_ms",
    "phase",
    "is_fixation",
    "fixation_dispersion",
    "fixation_start_ms",
    "fixation_after_onset",
    "target_x",
    "target_y",
    "target_x_px",
    "target_y_px",
    "viewport_w",
    "viewport_h",
    "screen_w",
    "screen_h",
    "device_pixel_ratio",
    "screen_width_cm",
    "viewing_distance_cm",
    "is_fullscreen",
    "video_w",
    "video_h",
    "face_detected",
    "center_valid",
    "border_valid",
    "eyes_open",
    "face_valid",
    "left_eye_openness",
    "right_eye_openness",
  ];

  for (const i of EYE_INDICES) {
    headers.push(`eye_${i}_x`, `eye_${i}_y`, `eye_${i}_z`);
  }
  for (const i of IRIS_INDICES) {
    headers.push(`iris_${i}_x`, `iris_${i}_y`, `iris_${i}_z`);
  }
  for (let i = 0; i < 16; i++) {
    headers.push(`matrix_${i}`);
  }

  // Tambahan 29 Nov 2026: setting kamera, FPS, dan kondisi jarak.
  headers.push(
    ...SESSION_SETUP_HEADERS,
    // Per frame: hitungan kumulatif frame dari kamera (selisih - 1 = frame terlewat)
    "camera_frame_count",
    // Per sesi (sama untuk semua baris):
    "measured_delivered_frame_rate_fps", // FPS kamera (frame yang dikirim kamera)
    "measured_processed_frame_rate_fps", // FPS olahan (frame yang diproses MediaPipe)
    // Tambahan 3 Des 2026: mode pose (sudut relatif terhadap posisi netral).
    ...POSE_HEADERS,
    // Tambahan 10 Des 2026: pose per frame (rentang 5–20 derajat).
    ...POSE_FRAME_HEADERS
  );

  const setup = sessionSetupValues(session);
  const pose = poseValues(session);
  const durationMs = rows.length > 1 ? rows[rows.length - 1].frame.timestamp - rows[0].frame.timestamp : 0;
  const processedFps = durationMs > 0 ? ((rows.length - 1) * 1000) / durationMs : NaN;
  const cameraFps = cameraFpsOf(rows);

  const lines = rows.map((r) => {
    const f = r.frame;
    const values: Cell[] = [
      session.participantId,
      session.sessionId,
      session.pose?.condition ?? POSE_CONDITION,
      session.layoutId,
      session.pairedSessionId,
      f.frameIndex,
      f.timestamp.toFixed(3),
      f.timestampSource,
      f.detectionMs,
      r.point.pointId,
      r.point.order,
      r.point.onset.toFixed(3),
      r.tInPoint,
      r.phase,
      r.fixation.isFixation,
      r.fixation.dispersion,
      Number.isFinite(r.fixation.startMs) ? r.fixation.startMs.toFixed(3) : "",
      r.fixationAfterOnset,
      r.point.x,
      r.point.y,
      r.point.x * r.viewportW,
      r.point.y * r.viewportH,
      r.viewportW,
      r.viewportH,
      session.screenW,
      session.screenH,
      session.devicePixelRatio,
      session.screenWidthCm,
      session.viewingDistanceCm,
      r.isFullscreen,
      f.videoWidth,
      f.videoHeight,
      f.faceDetected,
      f.centerValid,
      f.borderValid,
      f.eyesOpen,
      f.faceValid,
      f.leftEyeOpenness,
      f.rightEyeOpenness,
    ];

    for (const lm of f.eyeLandmarks) values.push(lm.x, lm.y, lm.z);
    for (const lm of f.irisLandmarks) values.push(lm.x, lm.y, lm.z);
    values.push(...f.facialTransformationMatrix);
    values.push(...setup, f.cameraFrameCount, cameraFps, processedFps, ...pose);
    values.push(...poseFrameValues(session, f.facialTransformationMatrix));

    return values.map(fmt).join(",");
  });

  return [headers.join(","), ...lines].join("\n");
}

// CSV evaluasi test grid untuk satu model: 1 baris "summary" + 1 baris per
// frame yang dinilai. timestamp_ms (epoch ms) dipakai untuk mencocokkan
// dengan data Tobii. Format "record_type" dibaca dashboard Streamlit.
// Kolom lama selalu berisi tebakan ASLI. Hasil drift correction ada di kolom
// tambahan di akhir (drift_* dan corrected_*), kosong jika tidak tersedia.
const HEAD_POSE_HEADERS = [
  "head_n_cal_frames",
  "head_n_test_frames",
  "head_cal_pitch_deg",
  "head_cal_yaw_deg",
  "head_cal_roll_deg",
  "head_test_pitch_deg",
  "head_test_yaw_deg",
  "head_test_roll_deg",
  "head_change_pitch_deg",
  "head_change_yaw_deg",
  "head_change_roll_deg",
  "head_cal_pitch_sd_deg",
  "head_cal_yaw_sd_deg",
  "head_cal_roll_sd_deg",
  "head_test_pitch_sd_deg",
  "head_test_yaw_sd_deg",
  "head_test_roll_sd_deg",
];

export function buildTestEvaluationCsv(
  result: TestRegionResult,
  session: SessionInfo,
  modelKind: GazeModelKind,
  drift: { check: DriftCheck; corrected: TestRegionResult } | null = null,
  headPose: { cal: HeadPoseSummary | null; test: HeadPoseSummary } | null = null,
  // Hasil yang sama setelah One Euro filter (tanpa drift correction).
  filtered: TestRegionResult | null = null,
  // Mode pose: sudut aktual (median) & % frame di dalam rentang (frame aturan A).
  poseSummary: PoseSessionSummary | null = null
): string {
  const headers = [
    "record_type",
    "participant_id",
    "test_session_id",
    "paired_calibration_session_id",
    "model_version",
    ...SESSION_SETUP_HEADERS,
    "actual_viewing_distance_cm",
    "screen_width_cm",
    "region_cols",
    "region_rows",
    "point_hit_pct",
    "frame_hit_pct",
    "mean_error_deg",
    "n_valid_test_frames",
    "n_training_frames",
    "frame_index",
    "timestamp_ms",
    "point_id",
    "target_x",
    "target_y",
    "predicted_gaze_x",
    "predicted_gaze_y",
    "predicted_region_col",
    "predicted_region_row",
    "frame_hit",
    "frame_error_deg",
    // Tambahan 1 Des 2026: drift correction
    "drift_attempt",
    "drift_n_frames",
    "drift_status",
    "drift_offset_x",
    "drift_offset_y",
    "drift_offset_deg",
    "drift_applied_x",
    "drift_applied_y",
    "corrected_point_hit_pct",
    "corrected_frame_hit_pct",
    "corrected_mean_error_deg",
    "corrected_gaze_x",
    "corrected_gaze_y",
    "corrected_frame_hit",
    "corrected_frame_error_deg",
    // Tambahan 2 Des 2026: pose kepala (frame aturan A, nilai sama di semua baris).
    // Median & SD dalam derajat; change = test - kalibrasi.
    ...HEAD_POSE_HEADERS,
    // Tambahan 3 Des 2026: presisi + One Euro filter (tanpa drift correction).
    "precision_rms_s2s_deg",
    "filtered_point_hit_pct",
    "filtered_frame_hit_pct",
    "filtered_mean_error_deg",
    "filtered_precision_rms_s2s_deg",
    "filtered_gaze_x",
    "filtered_gaze_y",
    "filtered_frame_hit",
    "filtered_frame_error_deg",
    // Tambahan 3 Des 2026: mode pose (sama di semua baris).
    "pose_condition",
    ...POSE_HEADERS,
    // Tambahan 10 Des 2026: pose aktual test (sama di semua baris).
    "pose_actual_axis_deg",
    "pose_actual_off_axis_deg",
    "pose_in_range_pct",
  ];
  const poseCols: Cell[] = [
    session.pose?.condition ?? POSE_CONDITION,
    ...poseValues(session),
    poseSummary?.axisDeg,
    poseSummary?.offAxisDeg,
    poseSummary?.inRangePct,
  ];
  const filteredCommon: Cell[] = [
    result.precisionRmsS2SDeg,
    filtered?.pointHitPct,
    filtered?.frameHitPct,
    filtered?.meanErrorDeg,
    filtered?.precisionRmsS2SDeg,
  ];
  const cal = headPose?.cal;
  const test = headPose?.test;
  const diff = (a?: number, b?: number) =>
    typeof a === "number" && typeof b === "number" ? a - b : undefined;
  const headCols: Cell[] = [
    cal?.n,
    test?.n,
    cal?.pitch,
    cal?.yaw,
    cal?.roll,
    test?.pitch,
    test?.yaw,
    test?.roll,
    diff(test?.pitch, cal?.pitch),
    diff(test?.yaw, cal?.yaw),
    diff(test?.roll, cal?.roll),
    cal?.pitchSd,
    cal?.yawSd,
    cal?.rollSd,
    test?.pitchSd,
    test?.yawSd,
    test?.rollSd,
  ];
  const common: Cell[] = [
    session.participantId,
    session.sessionId,
    session.pairedSessionId,
    modelKind,
    ...sessionSetupValues(session),
    session.viewingDistanceCm,
    session.screenWidthCm,
    result.grid.cols,
    result.grid.rows,
    result.pointHitPct,
    result.frameHitPct,
    result.meanErrorDeg,
    result.nFrames,
    result.nTrain,
  ];
  const nFrameCols = 11;
  const nCorrectedFrameCols = 4;
  const m = drift?.check.models?.[modelKind];
  const corrected = drift?.corrected;
  const applied = m ? appliedOffset(m) : null;
  const driftCommon: Cell[] = [
    drift?.check.attempt,
    drift?.check.nFrames,
    m?.status,
    m?.offset?.[0],
    m?.offset?.[1],
    m?.offsetDeg,
    applied?.[0],
    applied?.[1],
    corrected?.pointHitPct,
    corrected?.frameHitPct,
    corrected?.meanErrorDeg,
  ];
  const summaryRow: Cell[] = [
    "summary",
    ...common,
    ...Array<Cell>(nFrameCols).fill(""),
    ...driftCommon,
    ...Array<Cell>(nCorrectedFrameCols).fill(""),
    ...headCols,
    ...filteredCommon,
    ...Array<Cell>(4).fill(""),
    ...poseCols,
  ];
  // Hasil asli dan terkoreksi dihitung dari baris yang sama, jadi urutannya sama.
  const frameRows = result.framePredictions.map((p, i): Cell[] => [
    "frame",
    ...common,
    p.frameIndex,
    p.timestampMs.toFixed(3),
    p.pointId,
    p.targetX,
    p.targetY,
    p.predictedX,
    p.predictedY,
    p.predictedRegion ? p.predictedRegion.col + 1 : "",
    p.predictedRegion ? p.predictedRegion.row + 1 : "",
    p.hit,
    p.errorDeg,
    ...driftCommon,
    corrected?.framePredictions[i]?.predictedX,
    corrected?.framePredictions[i]?.predictedY,
    corrected?.framePredictions[i]?.hit,
    corrected?.framePredictions[i]?.errorDeg,
    ...headCols,
    ...filteredCommon,
    filtered?.framePredictions[i]?.predictedX,
    filtered?.framePredictions[i]?.predictedY,
    filtered?.framePredictions[i]?.hit,
    filtered?.framePredictions[i]?.errorDeg,
    ...poseCols,
  ]);
  return [headers, summaryRow, ...frameRows].map((r) => r.map(fmt).join(",")).join("\n");
}

export function downloadCsv(csv: string, filename: string): void {
  downloadText(csv, filename, "text/csv;charset=utf-8;");
}

export function downloadText(text: string, filename: string, mimeType: string): void {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Beri waktu browser menyelesaikan unduhan sebelum URL dilepas. 1 detik
  // terlalu singkat bila browser menanyakan lokasi simpan (file jadi 0 byte,
  // terjadi pada model_*.json uji coba 10 Des 2026).
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
}
