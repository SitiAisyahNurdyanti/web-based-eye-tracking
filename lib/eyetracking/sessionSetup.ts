// Setting kamera & jarak sesi kalibrasi, disimpan di sessionStorage (tab ini)
// supaya test grid dan demo region memakai kamera dan setting yang SAMA
// dengan kalibrasinya.

import { FPS_MATCH_TOLERANCE, type VideoFrameRate, type VideoResolutionId } from "./config";
import type { CameraSessionInfo, CameraStreamInfo } from "./types";

const KEY_PREFIX = "eye-session-setup:";

export type SavedSessionSetup = {
  version: 1;
  cameraType: string;
  deviceId: string;
  resolution: VideoResolutionId;
  frameRate: VideoFrameRate;
  // Setting yang benar-benar didapat saat kalibrasi.
  trackWidth?: number;
  trackHeight?: number;
  trackFrameRate?: number;
  screenWidthCm: number;
  // "45-60" (rentang); data lama berisi angka kondisi 45/55/65.
  viewingDistanceConditionCm: string | number;
  viewingDistanceCm: number;
  // Kondisi pose kalibrasi (tidak ada di data lama = "netral").
  poseCondition?: string;
};

export function saveSessionSetup(sessionId: string, setup: SavedSessionSetup): boolean {
  try {
    // Simpan hanya setup kalibrasi terakhir agar tidak menumpuk.
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(KEY_PREFIX)) sessionStorage.removeItem(k);
    }
    sessionStorage.setItem(KEY_PREFIX + sessionId, JSON.stringify(setup));
    return true;
  } catch {
    return false;
  }
}

// Teks mentah (string stabil, aman untuk useSyncExternalStore).
export function readSessionSetupRaw(sessionId: string): string | null {
  if (!sessionId) return null;
  try {
    return sessionStorage.getItem(KEY_PREFIX + sessionId);
  } catch {
    return null;
  }
}

export function parseSessionSetup(raw: string | null): SavedSessionSetup | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as SavedSessionSetup;
    return s.version === 1 ? s : null;
  } catch {
    return null;
  }
}

// Apakah setting yang didapat sama dengan yang diminta?
export function settingsMatch(
  info: CameraStreamInfo | null,
  width: number,
  height: number,
  frameRate: number
): boolean {
  return (
    !!info &&
    info.width === width &&
    info.height === height &&
    typeof info.frameRate === "number" &&
    Math.abs(info.frameRate - frameRate) <= FPS_MATCH_TOLERANCE
  );
}

// Setting yang didapat sama dengan saat kalibrasi? (untuk test grid berpasangan)
export function matchesCalibration(info: CameraStreamInfo | null, saved: SavedSessionSetup): boolean {
  if (!info || info.deviceId !== saved.deviceId) return false;
  if (info.width !== saved.trackWidth || info.height !== saved.trackHeight) return false;
  if (typeof info.frameRate !== "number" || typeof saved.trackFrameRate !== "number") return true;
  return Math.abs(info.frameRate - saved.trackFrameRate) <= FPS_MATCH_TOLERANCE;
}

export function cameraSessionInfo(
  cameraType: string,
  info: CameraStreamInfo | null,
  width: number,
  height: number,
  frameRate: number
): CameraSessionInfo {
  return {
    cameraType,
    deviceId: info?.deviceId ?? "",
    label: info?.label ?? "",
    requestedWidth: width,
    requestedHeight: height,
    requestedFrameRate: frameRate,
    trackWidth: info?.width,
    trackHeight: info?.height,
    trackFrameRate: info?.frameRate,
    maxWidth: info?.maxWidth,
    maxHeight: info?.maxHeight,
    maxFrameRate: info?.maxFrameRate,
    settingsMatch: settingsMatch(info, width, height, frameRate),
  };
}
