// One Euro filter (Casiez, Roussel & Vogel, 2012) untuk titik tebakan gaze.
//
// Low-pass dengan cutoff yang menyesuaikan kecepatan: saat mata diam, cutoff
// rendah (goyangan diredam); saat mata pindah titik, cutoff naik (tidak telat).
// Dipakai di paper GazeFollower (Zhu dkk., 2025) dan paper MediaPipe Face Mesh
// (Kartynnik dkk., 2019) untuk meredam jitter.
//
// Uji offline (21 sesi pilot + 3 sesi Des 2026, Ridge/SVR/MLP terkunci):
// presisi RMS-S2S membaik (pilot 0,50 -> 0,31 derajat), tetapi akurasi praktis
// tidak berubah (-0,01 derajat). Karena itu hasil tanpa dan dengan filter
// selalu dicatat berdampingan; angka utama tetap TANPA filter.
//
// Satuan: posisi 0-1 layar, waktu ms. File ini tanpa import runtime, supaya
// bisa diuji langsung dengan Node terhadap hasil Python.

export type OneEuroParams = {
  minCutoffHz: number;
  beta: number;
  dCutoffHz: number;
  // Wajah hilang lebih lama dari ini -> filter mulai ulang.
  resetGapMs: number;
};

const alpha = (dtSec: number, cutoffHz: number) =>
  1 / (1 + 1 / (2 * Math.PI * cutoffHz * dtSec));

export class OneEuroFilter2D {
  private readonly p: OneEuroParams;
  private lastT = NaN;
  private x: [number, number] = [0, 0];
  private dx: [number, number] = [0, 0];

  constructor(params: OneEuroParams) {
    this.p = params;
  }

  reset(): void {
    this.lastT = NaN;
  }

  filter(t: number, x: number, y: number): [number, number] {
    if (!Number.isFinite(this.lastT) || t - this.lastT > this.p.resetGapMs) {
      this.lastT = t;
      this.x = [x, y];
      this.dx = [0, 0];
      return [x, y];
    }
    const dt = Math.max((t - this.lastT) / 1000, 1e-3);
    this.lastT = t;
    const raw: [number, number] = [x, y];
    for (let i = 0; i < 2; i++) {
      const d = (raw[i] - this.x[i]) / dt;
      this.dx[i] += alpha(dt, this.p.dCutoffHz) * (d - this.dx[i]);
      const cutoff = this.p.minCutoffHz + this.p.beta * Math.abs(this.dx[i]);
      this.x[i] += alpha(dt, cutoff) * (raw[i] - this.x[i]);
    }
    return [this.x[0], this.x[1]];
  }
}
