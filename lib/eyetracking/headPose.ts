// Perubahan sudut pitch kepala (menunduk/mendongak) dari kalibrasi ke test grid.
//
// Model gaze dilatih pada satu posisi kepala. Di data pilot, perubahan pitch
// setelah kalibrasi berhubungan dengan pergeseran vertikal tebakan (lihat
// HEAD_POSE di config.ts). File ini hanya untuk PERINGATAN di layar: data latih,
// model, dan CSV tidak berubah (matriks kepala sudah tersimpan di matrix_0..15).
//
// File ini sengaja tanpa import runtime (hanya tipe), supaya bisa diuji
// langsung dengan Node terhadap hasil Python.

import type { LogRow } from "./types";

const KEY_PREFIX = "eye-head-pitch:";

// Pitch dalam derajat, sama dengan head_pose_degrees() di gaze_pipeline.py:
// atan2(R[2][1], R[2][2]). Matriks column-major: (baris i, kolom j) = j*4 + i.
// Positif = menunduk, negatif = mendongak. NaN jika matriks tidak tersedia.
export function headPitchDeg(m: number[]): number {
  if (m.length !== 16) return NaN;
  return (Math.atan2(m[6], m[10]) * 180) / Math.PI;
}

// Yaw (menoleh) dalam derajat, sama dengan head_pose_degrees() di Python:
// atan2(-R[2][0], hypot(R[2][1], R[2][2])).
export function headYawDeg(m: number[]): number {
  if (m.length !== 16) return NaN;
  return (Math.atan2(-m[2], Math.hypot(m[6], m[10])) * 180) / Math.PI;
}

// Roll (miring) dalam derajat, sama dengan Python: atan2(R[1][0], R[0][0]).
export function headRollDeg(m: number[]): number {
  if (m.length !== 16) return NaN;
  return (Math.atan2(m[1], m[0]) * 180) / Math.PI;
}

function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Median pitch satu sesi, dari frame yang sama dengan data latih (aturan A).
export function sessionPitchDeg(rows: LogRow[]): number {
  return median(
    rows
      .filter((r) => r.phase === "fixation" && r.frame.faceValid)
      .map((r) => headPitchDeg(r.frame.facialTransformationMatrix))
      .filter(Number.isFinite)
  );
}

// Median pitch beberapa saat terakhir, agar tampilan live tidak bergoyang.
export class PitchMonitor {
  private samples: { t: number; pitch: number }[] = [];
  private readonly windowMs: number;
  private readonly minSamples: number;

  constructor(windowMs: number, minSamples: number) {
    this.windowMs = windowMs;
    this.minSamples = minSamples;
  }

  reset(): void {
    this.samples = [];
  }

  push(t: number, pitch: number): void {
    if (!Number.isFinite(pitch)) return;
    this.samples.push({ t, pitch });
    this.samples = this.samples.filter((s) => t - s.t <= this.windowMs);
  }

  // null jika sampel belum cukup.
  value(): number | null {
    return this.samples.length >= this.minSamples
      ? median(this.samples.map((s) => s.pitch))
      : null;
  }
}

// Ringkasan pose kepala satu sesi (frame aturan A), untuk CSV evaluasi.
// Median = posisi kepala; SD (n-1, sama dengan pandas .std()) = seberapa goyang.
export type HeadPoseSummary = {
  n: number;
  pitch: number;
  yaw: number;
  roll: number;
  pitchSd: number;
  yawSd: number;
  rollSd: number;
};

function sd(values: number[]): number {
  if (values.length < 2) return NaN;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (values.length - 1));
}

export function sessionHeadPose(rows: LogRow[]): HeadPoseSummary {
  const mats = rows
    .filter((r) => r.phase === "fixation" && r.frame.faceValid)
    .map((r) => r.frame.facialTransformationMatrix)
    .filter((m) => m.length === 16);
  const pitch = mats.map(headPitchDeg);
  const yaw = mats.map(headYawDeg);
  const roll = mats.map(headRollDeg);
  return {
    n: mats.length,
    pitch: median(pitch),
    yaw: median(yaw),
    roll: median(roll),
    pitchSd: sd(pitch),
    yawSd: sd(yaw),
    rollSd: sd(roll),
  };
}

const POSE_KEY_PREFIX = "eye-head-pose:";

// Pose kalibrasi disimpan di sessionStorage tab ini untuk test grid pasangannya.
export function saveHeadPoseBaseline(sessionId: string, pose: HeadPoseSummary): void {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(POSE_KEY_PREFIX)) sessionStorage.removeItem(k);
    }
    sessionStorage.setItem(POSE_KEY_PREFIX + sessionId, JSON.stringify(pose));
  } catch {
    // Tidak fatal: kolom pose kalibrasi di CSV evaluasi akan kosong.
  }
}

export function readHeadPoseBaseline(sessionId: string): HeadPoseSummary | null {
  if (!sessionId) return null;
  try {
    const raw = sessionStorage.getItem(POSE_KEY_PREFIX + sessionId);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<HeadPoseSummary>;
    // JSON menyimpan NaN sebagai null; ubah kembali ke NaN.
    const num = (v: unknown) => (typeof v === "number" ? v : NaN);
    return {
      n: num(p.n),
      pitch: num(p.pitch),
      yaw: num(p.yaw),
      roll: num(p.roll),
      pitchSd: num(p.pitchSd),
      yawSd: num(p.yawSd),
      rollSd: num(p.rollSd),
    };
  } catch {
    return null;
  }
}

export type HeadStillStatus = {
  heldMs: number; // sudah berapa lama kepala diam tanpa terputus
  stable: boolean; // heldMs >= holdMs
};

// Cek "kepala diam" sebelum sesi dimulai. Sampel pitch & yaw dikumpulkan;
// jika satu sampel menyimpang lebih dari maxDeviationDeg dari median sampel
// sebelumnya (kepala bergerak), hitungan diulang dari nol. Frame tanpa wajah
// valid dilewati (kedip tidak mengulang hitungan), tetapi jeda lebih dari
// maxGapMs mengulang hitungan.
export class HeadStillMonitor {
  // Sampel terbaru (paling lama 2x holdMs) untuk median.
  private samples: { t: number; pitch: number; yaw: number }[] = [];
  // Waktu sampel pertama sejak hitungan terakhir diulang; NaN = belum ada.
  private runStart = NaN;
  private readonly opts: { holdMs: number; maxDeviationDeg: number; maxGapMs: number };

  constructor(opts: { holdMs: number; maxDeviationDeg: number; maxGapMs: number }) {
    this.opts = opts;
  }

  reset(): void {
    this.samples = [];
    this.runStart = NaN;
  }

  push(t: number, pitch: number, yaw: number): void {
    if (!Number.isFinite(pitch) || !Number.isFinite(yaw)) return;
    const last = this.samples[this.samples.length - 1];
    if (last && t - last.t > this.opts.maxGapMs) this.reset();
    // Minimal 5 sampel agar median tidak goyah oleh satu frame.
    if (this.samples.length >= 5) {
      const moved =
        Math.abs(pitch - median(this.samples.map((s) => s.pitch))) > this.opts.maxDeviationDeg ||
        Math.abs(yaw - median(this.samples.map((s) => s.yaw))) > this.opts.maxDeviationDeg;
      if (moved) this.reset();
    }
    if (!Number.isFinite(this.runStart)) this.runStart = t;
    this.samples.push({ t, pitch, yaw });
    const keepFrom = t - 2 * this.opts.holdMs;
    if (this.samples[0].t < keepFrom) {
      this.samples = this.samples.filter((s) => s.t >= keepFrom);
    }
  }

  // now = waktu frame terbaru (termasuk frame tanpa wajah valid).
  status(now: number): HeadStillStatus {
    const last = this.samples[this.samples.length - 1];
    if (!last || now - last.t > this.opts.maxGapMs) return { heldMs: 0, stable: false };
    const heldMs = last.t - this.runStart;
    return { heldMs, stable: heldMs >= this.opts.holdMs };
  }
}

// Pitch kalibrasi disimpan di sessionStorage tab ini untuk test grid pasangannya.
export function savePitchBaseline(sessionId: string, pitchDeg: number): void {
  try {
    // Simpan hanya kalibrasi terakhir agar tidak menumpuk.
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(KEY_PREFIX)) sessionStorage.removeItem(k);
    }
    if (Number.isFinite(pitchDeg)) {
      sessionStorage.setItem(KEY_PREFIX + sessionId, String(pitchDeg));
    }
  } catch {
    // Tidak fatal: peringatan pose tidak tersedia, perekaman tetap berjalan.
  }
}

// Angka (aman untuk useSyncExternalStore), atau null jika tidak tersedia.
export function readPitchBaseline(sessionId: string): number | null {
  if (!sessionId) return null;
  try {
    const raw = sessionStorage.getItem(KEY_PREFIX + sessionId);
    const v = raw === null ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
