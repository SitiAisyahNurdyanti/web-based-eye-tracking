// File untuk set semua angka

import {  
  LEFT_EYE_LANDMARKS,
  RIGHT_EYE_LANDMARKS,
  LEFT_IRIS_LANDMARKS,
  RIGHT_IRIS_LANDMARKS,  
} from "@/lib/mediapipe/eyeLandmarks";

import type { CalibrationLayout, CalibrationPoint } from "./types";

// LANDMARK
// Urutan indeks untuk kolom csv yang tetap
export const EYE_INDICES = [...LEFT_EYE_LANDMARKS, ...RIGHT_EYE_LANDMARKS];
export const IRIS_INDICES = [...LEFT_IRIS_LANDMARKS, ...RIGHT_IRIS_LANDMARKS];

// Landmark untuk menghitung bukaan mata (sisi gambar, bukan sisi subjek).
export const LEFT_EYE_OPENNESS = { cornerA: 33, cornerB: 133, top: 159, bottom: 145 };
export const RIGHT_EYE_OPENNESS = { cornerA: 362, cornerB: 263, top: 386, bottom: 374 };

// GATEKEEPER EVALUATION (Akan disetel ulang setelah pilot study)
export const GATEKEEPER = {
  // Pusat bounding box wajah harus berada disini
  guide: { left: 0.3, right: 0.7, top: 0.15, bottom: 0.85 },
  // Semua landmark mata dan iris harus berada di dalam frame
  borderMargin: 0.02,
  // Rasio tinggi/lebar bukaan mata (dihitung dalam piksel), dibawah threshold maka frame dianggap kedipan
  minEyeOpenness: 0.15,
};

// KALIBRASI (disetel ulang berdasarkan hasil pilot study)

// HV9: grid 3x3 (tipe kalibrasi default EyeLink).
export const CALIBRATION_POINTS_HV9: CalibrationPoint[] = [
  { id: 1, x: 10, y: 10 },
  { id: 2, x: 50, y: 10 },
  { id: 3, x: 90, y: 10 },
  { id: 4, x: 10, y: 50 },
  { id: 5, x: 50, y: 50 },
  { id: 6, x: 90, y: 50 },
  { id: 7, x: 10, y: 90 },
  { id: 8, x: 50, y: 90 },
  { id: 9, x: 90, y: 90 },
];

// HV13: pola 13 titik SR Research (Experiment Builder User Manual v2.3.1,
// 2020, hlm. 78-79): grid 3x3 + 4 titik tepat di tengah antara titik pusat
// dan titik pojok. Direkomendasikan untuk mode head-free.
// Titik 1-9 SAMA dengan HV9 (posisi dan id), sehingga di notebook model
// "9 titik" bisa dilatih dari rekaman 13 titik dengan memilih point_id <= 9.
export const CALIBRATION_POINTS_HV13: CalibrationPoint[] = [
  ...CALIBRATION_POINTS_HV9,
  { id: 10, x: 30, y: 30 },
  { id: 11, x: 70, y: 30 },
  { id: 12, x: 30, y: 70 },
  { id: 13, x: 70, y: 70 },
];

// TEST GRID (evaluasi, TIDAK dipakai untuk melatih model): grid 4x3.
// x = 20/40/60/80%, y = 20/50/80%. Semua titik berada di dalam area kalibrasi
// dan tidak sama dengan titik HV9/HV13 mana pun. Layout ini dipilih karena
// jarak rata-rata ke titik kalibrasi terdekat SAMA untuk HV9 dan HV13, sehingga
// perbandingan 9 vs 13 titik tidak bias ke salah satu layout.
// Pada layar 35 cm (16:9): rata-rata 4,9° / 4,4° / 4,0° / 3,7° pada jarak
// 45 / 50 / 55 / 60 cm (minimal 4,5° / 4,0° / 3,6° / 3,3°).
export const TEST_POINTS_12: CalibrationPoint[] = [20, 50, 80].flatMap((y, row) =>
  [20, 40, 60, 80].map((x, col) => ({ id: row * 4 + col + 1, x, y }))
);

export const CALIBRATION_LAYOUTS = {
  HV9: { id: "HV9", kind: "calibration", points: CALIBRATION_POINTS_HV9 },
  HV13: { id: "HV13", kind: "calibration", points: CALIBRATION_POINTS_HV13 },
  TEST12: { id: "TEST12", kind: "test", points: TEST_POINTS_12 },
} as const satisfies Record<string, CalibrationLayout>;

export const POINT_DURATION_MS = 2000;

// Sampel dengan t_in_point < TRANSITION_MS diberi label "transition". Data tidak dibuang dan akan difilter saat training
export const TRANSITION_MS = 500; 

// Jeda setelah masuk layar penuh sebelum titik pertama muncul.
export const PRE_START_DELAY_MS = 1500;

// Urutan acak mencegah model mempelajari drift pose kepala/waktu
// yang berkorelasi dengan urutan titik.
export const RANDOMIZE_ORDER = true;

// Koordinat target harus sesuai dengan koordinat layar Tobii.
export const REQUIRE_FULLSCREEN = true;

// Batas minimal frame per titik di layar ringkasan. Peringatan mengulang sesi
// memakai frame latih aturan A (fase fixation + face_valid); hitungan I-DT
// hanya informasi.
export const MIN_VALID_FIXATION_SAMPLES = 30;

// Kondisi pose default. Mode pose (lib/eyetracking/pose.ts) memberi nilai lain:
// nama arah, mis. "pitch_down" = menunduk 5–20 derajat dari posisi netral.
// (Data sebelum 10 Des 2026 memakai level, mis. "pitch_down_10".)
export const POSE_CONDITION = "netral";

// MODE POSE (kalibrasi/test dengan kepala sengaja diputar)
// Sudut diukur RELATIF terhadap posisi netral peserta (median pitch & yaw saat
// kalibrasi netral terakhir dengan ID yang sama, di tab yang sama), karena
// sudut mutlak bergantung pada letak kamera.
// Tanda (dicek dari data pilot): pitch + = menunduk; yaw + = menoleh ke KIRI
// peserta (lebar mata kiri di gambar mengecil saat yaw naik, 20/21 sesi).
// Keputusan dosbing 10 Des 2026: tanpa level; satu rentang 5–20 derajat per
// arah, sudut aktual dicatat per frame (kolom pose_axis_deg) untuk analisis.
// - 5: di atas variasi alami pilot (perubahan pitch 90% sesi <= 3,6 derajat)
// - 20: sedikit di atas "eye-only range" (Stahl, 1999) dan rentang pose MPIIGaze
// suggestedDeg = tengah rentang, ditampilkan sebagai anjuran agar sudut
// peserta tidak menumpuk di dekat batas bawah.
export const POSE_MODE = {
  rangeDeg: { min: 5, max: 20 },
  suggestedDeg: 12.5,
  // Sumbu lain harus tetap dekat netral.
  offAxisMaxDeg: 4,
  // Selama sesi: peringatan jika kepala di luar rentang lebih lama dari ini.
  warnAfterMs: 500,
};

export const POSE_DIRECTIONS = [
  { id: "pitch_down", label: "Menunduk", axis: "pitch", sign: 1 },
  { id: "pitch_up", label: "Mendongak", axis: "pitch", sign: -1 },
  { id: "yaw_left", label: "Menoleh ke kiri", axis: "yaw", sign: 1 },
  { id: "yaw_right", label: "Menoleh ke kanan", axis: "yaw", sign: -1 },
] as const;

// SETUP FISIK (untuk konversi error ke derajat sudut pandang)
export const PHYSICAL_SETUP = {
  // Lebar area tampilan layar (cm), diukur dengan penggaris.
  // Isi di sini jika semua partisipan memakai laptop yang sama.
  // 35 cm = laptop penelitian ASUS Vivobook 16 (V3607VU), 16" 16:9, 1920x1080.
  // Diukur dengan meteran: area layar menyala 35 x 20 cm.
  defaultScreenWidthCm: 35 as number | null,
  // Protokol jarak (keputusan dosbing 10 Des 2026): SATU rentang 45–60 cm,
  // peserta duduk senyamannya di dalam rentang, peneliti memastikan kepala di
  // tengah. Jarak aktual tetap diukur dengan meteran dan dicatat (dipakai untuk
  // derajat). Data sebelumnya memakai 3 kondisi 45/55/65 cm.
  viewingDistanceRangeCm: { min: 45, max: 60 },
  // Rentang wajar untuk validasi input (di luar ini input ditolak).
  screenWidthCm: { min: 15, max: 100 },
  viewingDistanceCm: { min: 30, max: 120 },
};

// Nama kondisi jarak di CSV (kolom viewing_distance_condition_cm), mis. "45-60".
export const VIEWING_DISTANCE_CONDITION = `${PHYSICAL_SETUP.viewingDistanceRangeCm.min}-${PHYSICAL_SETUP.viewingDistanceRangeCm.max}`;

// Teks rentang untuk tampilan, mis. "45–60".
export const VIEWING_DISTANCE_LABEL = `${PHYSICAL_SETUP.viewingDistanceRangeCm.min}–${PHYSICAL_SETUP.viewingDistanceRangeCm.max}`;

// Rentang tertutup: 45 dan 60 cm termasuk.
export function isViewingDistanceInRange(actualCm: number): boolean {
  const r = PHYSICAL_SETUP.viewingDistanceRangeCm;
  return Number.isFinite(actualCm) && actualCm >= r.min && actualCm <= r.max;
}

// KAMERA & AKUISISI (dipilih di halaman setup, dicatat di CSV)
// Satu webcam diuji per sesi; Tobii Pro Spark merekam terpisah sebagai pembanding.
export type CameraType = "laptop" | "brio100" | "brio4k" | "realsense-d455";

export const CAMERA_TYPES: { id: CameraType; label: string }[] = [
  { id: "laptop", label: "Kamera laptop (bawaan)" },
  { id: "brio100", label: "Logitech Brio 100" },
  { id: "brio4k", label: "Logitech Brio 4K" },
  { id: "realsense-d455", label: "Intel RealSense D455 (RGB)" },
];

export const VIDEO_RESOLUTIONS = {
  "720p": { width: 1280, height: 720, label: "720p (1280×720)" },
  "1080p": { width: 1920, height: 1080, label: "1080p (1920×1080)" },
} as const;
export type VideoResolutionId = keyof typeof VIDEO_RESOLUTIONS;

export const VIDEO_FRAME_RATES = [30, 60] as const;
export type VideoFrameRate = (typeof VIDEO_FRAME_RATES)[number];

export const DEFAULT_CAPTURE: { resolution: VideoResolutionId; frameRate: VideoFrameRate } = {
  resolution: "720p",
  frameRate: 30,
};

// FPS yang didapat dianggap sesuai pilihan jika selisihnya <= nilai ini
// (driver sering melaporkan 29,97 atau 30,00003 untuk 30 FPS).
export const FPS_MATCH_TOLERANCE = 1;

// FIXATION (I-DT online kumulatif, lihat lib/eyetracking/fixation.ts)
// Posisi iris diukur relatif terhadap sudut mata, dalam satuan "panjang mata".
// Dari data pilot (4 sesi, 40 titik):
// - geser 20% lebar layar  -> u berubah ~0,038
// - geser 20% tinggi layar -> v berubah ~0,008 (sinyal vertikal ~5x lebih kecil)
// - noise saat mata diam: u ~0,006, v ~0,003 (persentil 95 rentang 5 frame)
// Ambang dipilih lewat simulasi pada data pilot: 39/40 titik punya >= 30 sampel
// fixation (ambang lama 0,04 hanya 30/40).
export const FIXATION = {
  // Durasi minimal mata stabil agar dianggap fixation.
  minDurationMs: 150,
  // Simpangan maksimal sampel dari pusat fixation, per sumbu.
  maxDeviationU: 0.010,
  maxDeviationV: 0.008,
  // Jeda antarframe lebih dari ini memutus fixation (frame hilang).
  maxGapMs: 100,
};

// PERINGATAN POSE KEPALA (hanya tampilan; data, model, dan CSV tidak berubah)
// Pitch = sudut menunduk (+) / mendongak (-). Yang dibandingkan adalah median
// pitch saat test grid dengan median pitch saat kalibrasi.
// Batas dipilih dari data pilot (21 sesi, 6 peserta; Ridge terkunci, HV13,
// aturan A):
// - perubahan pitch vs pergeseran vertikal tebakan: Spearman rho = -0,67
// - |perubahan| > 2 derajat: 6 sesi, error rata-rata 6,0 derajat
// - |perubahan| <= 2 derajat: 15 sesi, error rata-rata 3,3 derajat
// - 4 dari 6 sesi dengan error > 5 derajat melewati batas ini
// Batas ini eksploratif (dipilih dan dinilai pada data yang sama), jadi
// dipakai sebagai peringatan, bukan syarat otomatis membuang sesi.
export const HEAD_POSE = {
  maxPitchChangeDeg: 2,
  // Tampilan live: median pitch selama jendela ini.
  liveWindowMs: 1000,
  liveMinSamples: 10,
  liveUpdateMs: 250,
};

// CEK KEPALA DIAM SEBELUM MULAI (kalibrasi & test grid)
// Tombol mulai baru aktif setelah pitch & yaw kepala tidak bergeser lebih dari
// maxDeviationDeg selama holdMs. Hanya syarat mulai; data & CSV tidak berubah.
// Batas dipilih dari rekaman: derau pitch/yaw saat kepala diam ~0,2-0,35
// derajat (SD), jadi 1 derajat ~3-4x derau. Simulasi pada 24 rekaman kalibrasi
// (pilot + Des 2026): semua sesi mencapai 2 detik diam dalam <= 10,5 detik.
export const HEAD_STILL = {
  enabled: true,
  holdMs: 2000,
  maxDeviationDeg: 1,
  // Wajah hilang lebih lama dari ini (bukan kedip) -> hitungan diulang.
  maxGapMs: 500,
};

// DRIFT CORRECTION 1 TITIK (hanya test grid, tepat sebelum 12 titik)
// Titik tampil selama durationMs. Offset hanya dihitung dari frame dengan
// t_in_point >= settleMs (+ aturan A), karena di awal titik mata belum tenang.
// Uji 1 Des 2026 (sesi 1c402): memakai frame >= 500 ms memberi offset SVR
// 3,30 derajat dan koreksinya menaikkan error test 1,83 -> 2,35. Frame >= 1500 ms
// memberi offset 2,96 derajat (tidak dikoreksi). Masih 1 sesi, perlu data baru.
// Batas masih perlu diuji dengan data baru:
// - minOffsetDeg 3: simulasi pilot (notebook bagian 11.3). Koreksi merugikan
//   saat offset kecil (< 2,5) dan membantu saat offset >= 3.
// - maxOffsetDeg 5: diadaptasi dari EyeLink 1000 Plus User Manual v1.0.12
//   (hlm. 92 dan 94), yang jauh lebih akurat daripada webcam.
// Test tetap dilanjutkan walaupun offset terlalu besar, supaya datanya bisa
// dipakai untuk menguji batas ini. Sesinya ditandai perlu kalibrasi ulang.
export const DRIFT = {
  enabled: true,
  // Tengah layar; tidak termasuk 12 titik test. id 0 = bukan titik test.
  point: { id: 0, x: 50, y: 50 } as CalibrationPoint,
  durationMs: 3000,
  // Hanya 1,5 detik terakhir yang dipakai (~45 frame pada 30 FPS).
  settleMs: 1500,
  minOffsetDeg: 3,
  maxOffsetDeg: 5,
  minFrames: 30,
  // Titik diulang jika frame valid kurang atau offset salah satu model terlalu
  // besar. Yang dipakai selalu percobaan terakhir, untuk semua model.
  maxAttempts: 2,
};

// MODEL GAZE DI BROWSER (demo region & hasil test grid; TIDAK mengubah data CSV)
// Hiperparameter hasil tuning pilot study, DIKUNCI 15 November 2026, sama
// dengan gaze-model/models/pilot_params.json. Ketiga model dilatih langsung di
// browser dari data kalibrasi (lib/gaze/ridge.ts, svr.ts, mlp.ts) dan sudah
// dicek terhadap scikit-learn pada 21 sesi pilot:
//   - Ridge & SVR: prediksi identik (Ridge ~1e-14, SVR dalam toleransi solver)
//   - MLP: error rata-rata sama (3,77°); per sesi bisa beda sedikit karena
//     MLP tidak konveks (bobot awal sama persis dengan sklearn random_state=0)
// Data latih = frame kalibrasi fase "fixation" + face_valid (aturan A).
export type GazeModelKind = "ridge" | "svr" | "mlp";

export const GAZE_MODELS = {
  ridge: { label: "Polynomial/Ridge", detail: "linear, alpha 10", degree: 1, alpha: 10 },
  svr: { label: "SVR", detail: "RBF, C 0,3, gamma 0,005", C: 0.3, epsilon: 0.02, gamma: 0.005 },
  mlp: {
    label: "MLP",
    detail: "16-8 tanh, alpha 30",
    hiddenLayerSizes: [16, 8],
    alpha: 30,
    activation: "tanh",
  },
} as const;

export const GAZE_MODEL_KINDS: GazeModelKind[] = ["ridge", "svr", "mlp"];

// Model yang dipilih pertama kali. Pilot study 2 (pose netral, n = 8): SVR
// error vs Tobii terkecil dan paling konsisten (2,38° vs Ridge 2,50°, MLP 3,09°).
// (Ukuran region 4x2 dulu dipilih dengan Ridge.)
export const DEFAULT_GAZE_MODEL: GazeModelKind = "svr";

// Model untuk tugas LMS: selalu SVR (keputusan dari pilot study 2), tidak
// mengikuti model yang sedang dipilih di halaman test.
export const LMS_GAZE_MODEL: GazeModelKind = "svr";

// ONE EURO FILTER pada titik tebakan (lib/gaze/oneEuro.ts)
// Setelan (1 Hz; beta 1) dipilih dari 2 setelan yang diuji offline: pada pilot
// presisi terbaik (0,31 derajat) dengan akurasi sama. Hasil test grid dicatat
// tanpa DAN dengan filter; demo region memakai filter untuk titik tebakan.
export const GAZE_FILTER = {
  enabled: true,
  minCutoffHz: 1,
  beta: 1,
  dCutoffHz: 1,
  resetGapMs: 200,
};

// REGION: layar dibagi kolom x baris. 4x2 dipilih dari data pilot
// (gaze-model/pilot_study_analysis.ipynb bagian 12): grid dengan kotak
// terbanyak yang tebakannya masih >= 75% benar (4x2 ~76%, 3x3 hanya ~62%,
// karena arah atas-bawah jauh lebih sulit daripada kiri-kanan).
export const GAZE_REGION = {
  cols: 4,
  rows: 2,
  // Median tebakan selama waktu ini (ms) agar region tidak berkedip.
  smoothingMs: 500,
  // Minimal tebakan valid di dalam jendela sebelum region ditampilkan.
  minSamples: 3,
  // Jika tidak ada frame valid selama ini (ms), region dimatikan.
  lostAfterMs: 700,
};
