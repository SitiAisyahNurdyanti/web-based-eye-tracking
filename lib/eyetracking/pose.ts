// Mode pose: kalibrasi/test dengan kepala sengaja diputar ke satu arah,
// relatif terhadap posisi netral peserta. Sudut boleh di mana saja di dalam
// rentang POSE_MODE.rangeDeg (5–20°); sudut aktual dicatat per frame di CSV.

import { POSE_CONDITION, POSE_DIRECTIONS, POSE_MODE } from "./config";
import { headPitchDeg, headYawDeg } from "./headPose";
import type { LogRow } from "./types";

export type PoseDirectionId = (typeof POSE_DIRECTIONS)[number]["id"];
export type PoseDirection = (typeof POSE_DIRECTIONS)[number];

// Pose yang diminta untuk satu sesi (dicatat di CSV).
export type PoseSetting = {
  condition: string; // "netral" atau arah, mis. "pitch_down"
  label: string; // mis. "Menunduk 5–20°"
  axis: "pitch" | "yaw" | null; // null = netral
  sign: 1 | -1 | 0; // arah positif pada sumbu (lihat POSE_DIRECTIONS)
  rangeMinDeg: number; // NaN untuk netral
  rangeMaxDeg: number;
  // Sudut anjuran (tengah rentang) sebagai selisih dari netral, bertanda:
  // pitch + = menunduk, yaw + = menoleh ke kiri. 0 untuk netral.
  targetPitchDeg: number;
  targetYawDeg: number;
  refPitchDeg: number; // posisi netral (NaN jika tidak ada)
  refYawDeg: number;
  refSessionId: string;
};

export function directionOf(id: string): PoseDirection | null {
  return POSE_DIRECTIONS.find((d) => d.id === id) ?? null;
}

const fmtRange = () =>
  `${POSE_MODE.rangeDeg.min}–${POSE_MODE.rangeDeg.max}°`;

export function poseSetting(directionId: string, ref: NeutralPose | null): PoseSetting {
  const dir = directionOf(directionId);
  const base = {
    refPitchDeg: ref?.pitch ?? NaN,
    refYawDeg: ref?.yaw ?? NaN,
    refSessionId: ref?.sessionId ?? "",
  };
  if (!dir) {
    return {
      condition: POSE_CONDITION,
      label: "Netral",
      axis: null,
      sign: 0,
      rangeMinDeg: NaN,
      rangeMaxDeg: NaN,
      targetPitchDeg: 0,
      targetYawDeg: 0,
      ...base,
    };
  }
  const suggested = dir.sign * POSE_MODE.suggestedDeg;
  return {
    condition: dir.id,
    label: `${dir.label} ${fmtRange()}`,
    axis: dir.axis,
    sign: dir.sign,
    rangeMinDeg: POSE_MODE.rangeDeg.min,
    rangeMaxDeg: POSE_MODE.rangeDeg.max,
    targetPitchDeg: dir.axis === "pitch" ? suggested : 0,
    targetYawDeg: dir.axis === "yaw" ? suggested : 0,
    ...base,
  };
}

export type PoseCheck = {
  dPitch: number; // selisih dari netral sekarang
  dYaw: number;
  // Besar putaran ke arah yang diminta (positif = searah). NaN untuk netral.
  axisDeg: number;
  offAxisDeg: number; // sumbu lain (harus dekat netral)
  onTarget: boolean; // axisDeg di dalam rentang
  offAxisOk: boolean;
  inRange: boolean;
};

export function checkPose(pose: PoseSetting, pitch: number, yaw: number): PoseCheck {
  const dPitch = pitch - pose.refPitchDeg;
  const dYaw = yaw - pose.refYawDeg;
  if (!pose.axis) {
    return { dPitch, dYaw, axisDeg: NaN, offAxisDeg: NaN, onTarget: false, offAxisOk: false, inRange: false };
  }
  const axisDeg = pose.sign * (pose.axis === "pitch" ? dPitch : dYaw);
  const offAxisDeg = pose.axis === "pitch" ? dYaw : dPitch;
  const onTarget = axisDeg >= pose.rangeMinDeg && axisDeg <= pose.rangeMaxDeg;
  const offAxisOk = Math.abs(offAxisDeg) <= POSE_MODE.offAxisMaxDeg;
  return { dPitch, dYaw, axisDeg, offAxisDeg, onTarget, offAxisOk, inRange: onTarget && offAxisOk };
}

// Pose satu frame dari matriks kepala. null jika tidak bisa dihitung
// (tidak ada posisi netral atau matriks).
export function framePose(pose: PoseSetting, matrix: number[]): PoseCheck | null {
  if (!Number.isFinite(pose.refPitchDeg) || !Number.isFinite(pose.refYawDeg)) return null;
  const p = headPitchDeg(matrix);
  const y = headYawDeg(matrix);
  if (!Number.isFinite(p) || !Number.isFinite(y)) return null;
  return checkPose(pose, p, y);
}

function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Ringkasan pose satu sesi mode pose (frame aturan A): sudut aktual (median)
// dan persentase frame di dalam rentang.
export type PoseSessionSummary = PoseCheck & { n: number; inRangePct: number };

export function poseSessionSummary(rows: LogRow[], pose: PoseSetting): PoseSessionSummary | null {
  if (!pose.axis) return null;
  const checks = rows
    .filter((r) => r.phase === "fixation" && r.frame.faceValid)
    .map((r) => framePose(pose, r.frame.facialTransformationMatrix))
    .filter((c): c is PoseCheck => c !== null);
  if (checks.length === 0) return null;
  const summary = checkPose(
    pose,
    pose.refPitchDeg + median(checks.map((c) => c.dPitch)),
    pose.refYawDeg + median(checks.map((c) => c.dYaw))
  );
  return {
    ...summary,
    n: checks.length,
    inRangePct: (100 * checks.filter((c) => c.inRange).length) / checks.length,
  };
}

// Peringatan selama sesi: kepala keluar rentang lebih lama dari warnAfterMs.
// Frame tanpa wajah valid tidak mengubah status.
export class PoseRangeMonitor {
  private outSince = NaN;
  private readonly warnAfterMs: number;

  constructor(warnAfterMs: number) {
    this.warnAfterMs = warnAfterMs;
  }

  reset(): void {
    this.outSince = NaN;
  }

  // true = tampilkan peringatan.
  update(t: number, check: PoseCheck | null): boolean {
    if (!check) return Number.isFinite(this.outSince) && t - this.outSince >= this.warnAfterMs;
    if (check.inRange) {
      this.outSince = NaN;
      return false;
    }
    if (!Number.isFinite(this.outSince)) this.outSince = t;
    return t - this.outSince >= this.warnAfterMs;
  }
}

// Posisi netral peserta, dari kalibrasi netral terakhir (sessionStorage tab ini).
export type NeutralPose = { pitch: number; yaw: number; sessionId: string };

const KEY_PREFIX = "eye-neutral-pose:";

export function saveNeutralPose(participantId: string, pose: NeutralPose): void {
  if (!Number.isFinite(pose.pitch) || !Number.isFinite(pose.yaw)) return;
  try {
    sessionStorage.setItem(KEY_PREFIX + participantId, JSON.stringify(pose));
  } catch {
    // Tidak fatal: mode pose akan meminta kalibrasi netral lagi.
  }
}

// Teks mentah (string stabil, aman untuk useSyncExternalStore).
export function readNeutralPoseRaw(participantId: string): string | null {
  if (!participantId) return null;
  try {
    return sessionStorage.getItem(KEY_PREFIX + participantId);
  } catch {
    return null;
  }
}

export function parseNeutralPose(raw: string | null): NeutralPose | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as NeutralPose;
    return Number.isFinite(p.pitch) && Number.isFinite(p.yaw) ? p : null;
  } catch {
    return null;
  }
}
