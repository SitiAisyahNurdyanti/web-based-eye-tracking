// Mode pose: kalibrasi/test dengan kepala sengaja diputar ke arah & level
// tertentu, relatif terhadap posisi netral peserta. Lihat POSE_MODE di config.

import { POSE_CONDITION, POSE_DIRECTIONS, POSE_MODE } from "./config";

export type PoseDirectionId = (typeof POSE_DIRECTIONS)[number]["id"];
export type PoseDirection = (typeof POSE_DIRECTIONS)[number];

// Pose yang diminta untuk satu sesi (dicatat di CSV).
export type PoseSetting = {
  condition: string; // "netral" atau mis. "pitch_down_10"
  label: string; // mis. "Menunduk 10°"
  targetPitchDeg: number; // selisih dari netral (+ = menunduk)
  targetYawDeg: number; // selisih dari netral (+ = menoleh ke kiri)
  refPitchDeg: number; // posisi netral (NaN jika tidak ada)
  refYawDeg: number;
  refSessionId: string;
};

export function directionOf(id: string): PoseDirection | null {
  return POSE_DIRECTIONS.find((d) => d.id === id) ?? null;
}

export function poseSetting(
  directionId: string,
  levelDeg: number,
  ref: NeutralPose | null
): PoseSetting {
  const dir = directionOf(directionId);
  const base = {
    refPitchDeg: ref?.pitch ?? NaN,
    refYawDeg: ref?.yaw ?? NaN,
    refSessionId: ref?.sessionId ?? "",
  };
  if (!dir) {
    return { condition: POSE_CONDITION, label: "Netral", targetPitchDeg: 0, targetYawDeg: 0, ...base };
  }
  const delta = dir.sign * levelDeg;
  return {
    condition: `${dir.id}_${levelDeg}`,
    label: `${dir.label} ${levelDeg}°`,
    targetPitchDeg: dir.axis === "pitch" ? delta : 0,
    targetYawDeg: dir.axis === "yaw" ? delta : 0,
    ...base,
  };
}

export type PoseCheck = {
  dPitch: number; // selisih dari netral sekarang
  dYaw: number;
  onTarget: boolean; // sumbu target di dalam level ± toleransi
  offAxisOk: boolean; // sumbu lain tetap dekat netral
  inRange: boolean;
};

export function checkPose(pose: PoseSetting, pitch: number, yaw: number): PoseCheck {
  const dPitch = pitch - pose.refPitchDeg;
  const dYaw = yaw - pose.refYawDeg;
  const pitchAxis = pose.targetPitchDeg !== 0;
  const onAxis = pitchAxis ? dPitch - pose.targetPitchDeg : dYaw - pose.targetYawDeg;
  const offAxis = pitchAxis ? dYaw : dPitch;
  const onTarget = Math.abs(onAxis) <= POSE_MODE.toleranceDeg;
  const offAxisOk = Math.abs(offAxis) <= POSE_MODE.offAxisMaxDeg;
  return { dPitch, dYaw, onTarget, offAxisOk, inRange: onTarget && offAxisOk };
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
