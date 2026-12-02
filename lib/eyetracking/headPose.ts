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
