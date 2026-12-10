// File Berisikan Semua Tipe Data

import type { PoseSetting } from "./pose";

// FRAME (Hasil WebcamFaceLandmarker)
export type LandmarkPoint = {
  index: number;
  x: number;
  y: number;
  z: number;
};

export type EyeTrackingFrame = {
  frameIndex: number;
  timestamp: number;
  // "captureTime": waktu capture kamera dari requestVideoFrameCallback.
  // "now": waktu saat frame mulai diproses (fallback).
  timestampSource: "captureTime" | "now"; 
  detectionMs: number; // Durasi detectForVideo (ms)
  // Jumlah kumulatif frame yang dikirim kamera ke browser sejak kamera menyala
  // (presentedFrames dari requestVideoFrameCallback). Selisih antarbaris - 1 =
  // frame kamera yang terlewat (tidak sempat diproses). NaN jika tidak tersedia.
  cameraFrameCount: number;

  videoWidth: number;
  videoHeight: number;

  // Hasil Gatekeeper Evaluation
  faceDetected: boolean;
  centerValid: boolean;
  borderValid: boolean;
  eyesOpen: boolean;
  faceValid: boolean;

  leftEyeOpenness: number;
  rightEyeOpenness: number;
  
  // Panjang selalu tetap (sesuai EYE_INDICES / IRIS_INDICES)
  // Jika wajah tidak terdeteksi, maka Nilai NaN
  eyeLandmarks: LandmarkPoint[];
  irisLandmarks: LandmarkPoint[];

  // 16 nilai, column-major (translasi di indeks 12, 13, 14). Jika tidak tersedia bernilai NaN.
  facialTransformationMatrix: number[];
};

// SESI KALIBRASI
export type CalibrationPoint = {
  id: number;
  x: number; // persen lebar layar
  y: number; // persen tinggi layar
};

// Layout titik: nama tipe (HV9/HV13 mengikuti istilah EyeLink) + daftar titik.
// kind "calibration" = data latih model, "test" = data uji (test grid).
export type CalibrationLayout = {
  id: "HV9" | "HV13" | "TEST12";
  kind: "calibration" | "test";
  points: readonly CalibrationPoint[];
};

// Nilai awal form setup (mis. dari sesi kalibrasi sebelumnya via URL).
export type SetupPrefill = {
  participantId?: string;
  screenWidthCm?: string;
  viewingDistanceConditionCm?: string; // kondisi jarak (tidak dipakai lagi; satu rentang)
  viewingDistanceCm?: string;          // jarak aktual hasil ukur
  pairedSessionId?: string;
};

// Info stream kamera yang benar-benar didapat (dilaporkan WebcamFaceLandmarker).
export type CameraStreamInfo = {
  deviceId: string;
  label: string;
  // track.getSettings(): resolusi/FPS yang disetujui kamera
  width?: number;
  height?: number;
  frameRate?: number;
  // track.getCapabilities(): batas maksimal kamera (tidak semua browser)
  maxWidth?: number;
  maxHeight?: number;
  maxFrameRate?: number;
};

// FPS terukur selama ~1 detik terakhir (untuk tampilan live).
export type LiveFps = {
  cameraFps: number;    // frame yang dikirim kamera
  processedFps: number; // frame yang selesai diproses MediaPipe
};

// Setting kamera satu sesi (dicatat di CSV).
export type CameraSessionInfo = {
  cameraType: string;
  deviceId: string;
  label: string;
  requestedWidth: number;
  requestedHeight: number;
  requestedFrameRate: number;
  trackWidth?: number;
  trackHeight?: number;
  trackFrameRate?: number;
  maxWidth?: number;
  maxHeight?: number;
  maxFrameRate?: number;
  // true jika resolusi & FPS yang didapat sama dengan yang dipilih
  settingsMatch: boolean;
};

export type Stage = "setup" | "calibrating" | "finished" | "aborted";
export type Phase = "pre_onset" | "transition" | "fixation";

export type ActivePoint = {
  pointId: number; 
  order: number; // urutan titik ditampilkan
  x: number;
  y: number;
  onset: number; // epoch ms saat titik ditampilkan
};

export type ActiveDot = {
  order: number;
  x: number; // persen
  y: number; // persen
};

export type SessionInfo = {
  participantId: string;
  sessionId: string;
  // "DRIFT1" hanya dipakai di CSV frame titik drift correction.
  layoutId: CalibrationLayout["id"] | "DRIFT1";
  // Untuk test grid: session_id kalibrasi pasangannya ("" jika tidak ada).
  pairedSessionId: string;
  screenW: number;
  screenH: number;
  devicePixelRatio: number;
  screenWidthCm: number;     // lebar fisik area layar
  viewingDistanceConditionCm: string; // kondisi jarak: rentang, mis. "45-60"
  viewingDistanceCm: number; // jarak aktual mata ke layar (dipakai untuk derajat)
  camera: CameraSessionInfo;
  // Pose kepala yang diminta (netral, atau mode pose relatif terhadap netral).
  pose: PoseSetting;
};

// Hasil detektor fixation (I-DT) untuk satu frame
export type FixationResult = {
  isFixation: boolean;
  dispersion: number; // NaN jika jendela belum penuh atau frame tidak valid
  startMs: number;    // epoch ms awal fixation yang sedang berjalan, NaN jika bukan fixation
};

export type LogRow = {
  frame: EyeTrackingFrame;
  point: ActivePoint;
  tInPoint: number;
  phase: Phase;
  fixation: FixationResult;
  // Fixation yang dimulai SETELAH titik ini muncul
  // (mata sudah berpindah ke titik baru, bukan sisa tatapan titik lama).
  fixationAfterOnset: boolean;
  viewportW: number;
  viewportH: number;
  isFullscreen: boolean;
};

// SUMMARY
export type PointSummary = {
  pointId: number;
  x: number;
  y: number;
  total: number;
  valid: number;
  validFixation: number;
  // Frame valid, fase fixation, DAN lolos I-DT setelah titik muncul
  idtFixation: number;
  // Waktu dari titik muncul sampai mata pertama kali stabil (ms)
  fixationLatencyMs: number;
};

export type SessionSummary = {
  points: PointSummary[];
  totalFrames: number;
  validFrames: number;
  durationS: number;
  // FPS kamera = frame yang dikirim kamera; processed = frame yang diproses.
  cameraFps: number;
  processedFps: number;
  effectiveFps: number;
  meanDetectionMs: number;
  captureTimeRatio: number;
  meanFixationLatencyMs: number;
};