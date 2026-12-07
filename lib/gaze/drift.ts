// Drift check & drift correction 1 titik, tepat sebelum test grid.
//
// Peserta menatap satu titik di tengah layar. Untuk setiap model:
//   offset  = median(tebakan) - posisi titik
//   koreksi = tebakan - offset   (hanya jika status "applied")
// Batas dan jumlah percobaan ada di DRIFT (config.ts). Jika titik diulang,
// yang dipakai selalu percobaan TERAKHIR untuk semua model.
//
// Tebakan asli tidak pernah diubah: hasil dengan dan tanpa koreksi dihitung
// terpisah dari rekaman yang sama. Frame titik drift disimpan di CSV sendiri
// dan tidak ikut dinilai.

import { DRIFT, GAZE_MODEL_KINDS, type GazeModelKind } from "@/lib/eyetracking/config";
import type { LogRow } from "@/lib/eyetracking/types";

import { frameFeatures } from "./features";
import { predictGaze, type GazeModel } from "./models";
import { angularErrorDeg, medianPoint, type PhysicalSetup } from "./region";
import { isTrainingRow } from "./training";

export type DriftStatus =
  | "not_needed" // offset < minOffsetDeg: dicatat, tidak dikoreksi
  | "applied" // minOffsetDeg <= offset <= maxOffsetDeg: dikoreksi
  | "too_large" // offset > maxOffsetDeg: tidak dikoreksi, perlu kalibrasi ulang
  | "insufficient"; // frame valid kurang: offset tidak dihitung

export type ModelDrift = {
  status: DriftStatus;
  offset: [number, number] | null; // satuan 0-1 layar (+x = kanan, +y = bawah)
  offsetDeg: number;
};

export type DriftCheck = {
  attempt: number; // 1, 2, ...
  nFrames: number; // frame yang dipakai menghitung offset
  // null jika model kalibrasi tidak tersedia (frame tetap direkam)
  models: Record<GazeModelKind, ModelDrift> | null;
};

export function driftStatusOf(offsetDeg: number): DriftStatus {
  if (!Number.isFinite(offsetDeg)) return "insufficient";
  if (offsetDeg < DRIFT.minOffsetDeg) return "not_needed";
  return offsetDeg <= DRIFT.maxOffsetDeg ? "applied" : "too_large";
}

// rows = frame dari SATU percobaan titik drift.
export function computeDriftCheck(
  rows: LogRow[],
  models: Record<GazeModelKind, GazeModel> | null,
  setup: PhysicalSetup,
  attempt: number
): DriftCheck {
  // Aturan A (fase fixation + face_valid), dan hanya bagian akhir titik
  // (t_in_point >= settleMs), saat mata sudah tenang.
  const features = rows
    .filter((r) => isTrainingRow(r) && r.tInPoint >= DRIFT.settleMs)
    .map((r) => frameFeatures(r.frame))
    .filter((f): f is number[] => f !== null);
  const nFrames = features.length;
  if (!models) return { attempt, nFrames, models: null };

  const target: [number, number] = [DRIFT.point.x / 100, DRIFT.point.y / 100];
  const result = Object.fromEntries(
    GAZE_MODEL_KINDS.map((kind): [GazeModelKind, ModelDrift] => {
      if (nFrames < DRIFT.minFrames) {
        return [kind, { status: "insufficient", offset: null, offsetDeg: NaN }];
      }
      const pred = medianPoint(features.map((f) => predictGaze(models[kind], f)));
      const offsetDeg = angularErrorDeg(target, pred, setup);
      return [
        kind,
        {
          status: driftStatusOf(offsetDeg),
          offset: [pred[0] - target[0], pred[1] - target[1]],
          offsetDeg,
        },
      ];
    })
  ) as Record<GazeModelKind, ModelDrift>;
  return { attempt, nFrames, models: result };
}

// Titik perlu diulang? (frame kurang, atau ada model dengan offset terlalu besar)
export function needsDriftRetry(check: DriftCheck): boolean {
  if (check.attempt >= DRIFT.maxAttempts) return false;
  if (check.nFrames < DRIFT.minFrames) return true;
  return (
    !!check.models && Object.values(check.models).some((m) => m.status === "too_large")
  );
}

// Offset yang benar-benar dikurangkan dari tebakan ([0, 0] = tanpa koreksi).
export function appliedOffset(drift: ModelDrift): [number, number] {
  return drift.status === "applied" && drift.offset ? drift.offset : [0, 0];
}
