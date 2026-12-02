"use client";

// Panel setup kamera: pilih webcam, jenis kamera, resolusi, dan FPS, lalu
// tampilkan perbandingan "dipilih vs didapat vs terukur" secara live.

import {
  CAMERA_TYPES,
  VIDEO_FRAME_RATES,
  VIDEO_RESOLUTIONS,
  type VideoFrameRate,
  type VideoResolutionId,
} from "@/lib/eyetracking/config";
import type { CameraStreamInfo, LiveFps } from "@/lib/eyetracking/types";

export type CameraDevice = { deviceId: string; label: string };

type CameraSetupPanelProps = {
  devices: CameraDevice[];
  deviceId: string;
  onDeviceChange: (deviceId: string) => void;
  cameraType: string;
  onCameraTypeChange: (type: string) => void;
  resolution: VideoResolutionId;
  onResolutionChange: (r: VideoResolutionId) => void;
  frameRate: VideoFrameRate;
  onFrameRateChange: (fps: VideoFrameRate) => void;
  // Test grid berpasangan: semua pilihan dikunci sama dengan kalibrasi.
  locked: boolean;
  info: CameraStreamInfo | null;
  liveFps: LiveFps | null;
  settingsMatch: boolean;
};

const num = (v: number | undefined, digits = 0) =>
  typeof v === "number" && Number.isFinite(v) ? v.toFixed(digits) : "-";

export default function CameraSetupPanel({
  devices,
  deviceId,
  onDeviceChange,
  cameraType,
  onCameraTypeChange,
  resolution,
  onResolutionChange,
  frameRate,
  onFrameRateChange,
  locked,
  info,
  liveFps,
  settingsMatch,
}: CameraSetupPanelProps) {
  const req = VIDEO_RESOLUTIONS[resolution];
  const selectClass = "mt-1 w-full rounded-lg border border-gray-300 px-2 py-2 font-normal disabled:bg-gray-100";

  // FPS kamera terukur jauh di bawah yang didapat -> biasanya cahaya kurang.
  const cameraFpsLow =
    !!liveFps &&
    Number.isFinite(liveFps.cameraFps) &&
    typeof info?.frameRate === "number" &&
    liveFps.cameraFps < info.frameRate * 0.85;

  return (
    <div className="mb-4 rounded-lg border border-gray-200 p-3 text-left">
      <p className="mb-2 text-sm font-semibold text-gray-800">Kamera yang diuji</p>

      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-gray-700">
          Webcam
          <select
            value={deviceId}
            onChange={(e) => onDeviceChange(e.target.value)}
            disabled={locked}
            className={selectClass}
          >
            {!devices.some((d) => d.deviceId === deviceId) && <option value={deviceId}>Kamera default</option>}
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Kamera ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Jenis kamera
          <select
            value={cameraType}
            onChange={(e) => onCameraTypeChange(e.target.value)}
            disabled={locked}
            className={selectClass}
          >
            <option value="">Pilih jenis kamera</option>
            {CAMERA_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Resolusi
          <select
            value={resolution}
            onChange={(e) => onResolutionChange(e.target.value as VideoResolutionId)}
            disabled={locked}
            className={selectClass}
          >
            {(Object.keys(VIDEO_RESOLUTIONS) as VideoResolutionId[]).map((id) => (
              <option key={id} value={id}>
                {VIDEO_RESOLUTIONS[id].label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Frame rate
          <select
            value={frameRate}
            onChange={(e) => onFrameRateChange(Number(e.target.value) as VideoFrameRate)}
            disabled={locked}
            className={selectClass}
          >
            {VIDEO_FRAME_RATES.map((fps) => (
              <option key={fps} value={fps}>
                {fps} FPS
              </option>
            ))}
          </select>
        </label>
      </div>

      <table className="w-full text-xs">
        <tbody className="text-gray-700">
          <tr>
            <td className="py-0.5 text-gray-500">Dipilih</td>
            <td className="font-medium">
              {req.width}×{req.height} / {frameRate} FPS
            </td>
          </tr>
          <tr>
            <td className="py-0.5 text-gray-500">Didapat dari kamera</td>
            <td className={`font-medium ${info && !settingsMatch ? "text-red-600" : ""}`}>
              {info ? `${num(info.width)}×${num(info.height)} / ${num(info.frameRate, 1)} FPS` : "menunggu kamera..."}
              {info && (settingsMatch ? " ✓" : " ⚠ tidak sesuai pilihan")}
            </td>
          </tr>
          <tr>
            <td className="py-0.5 text-gray-500">FPS kamera terukur</td>
            <td className={`font-medium ${cameraFpsLow ? "text-amber-700" : ""}`}>
              {liveFps && Number.isFinite(liveFps.cameraFps) ? `${liveFps.cameraFps.toFixed(1)} FPS` : "tidak tersedia"}
              {cameraFpsLow && " (lebih rendah dari setting: cek pencahayaan)"}
            </td>
          </tr>
          <tr>
            <td className="py-0.5 text-gray-500">FPS diproses MediaPipe</td>
            <td className="font-medium">{liveFps ? `${liveFps.processedFps.toFixed(1)} FPS` : "-"}</td>
          </tr>
          <tr>
            <td className="py-0.5 text-gray-500">Maksimal kamera</td>
            <td className="font-medium">
              {info?.maxWidth ? `${num(info.maxWidth)}×${num(info.maxHeight)} / ${num(info.maxFrameRate, 0)} FPS` : "tidak tersedia"}
            </td>
          </tr>
        </tbody>
      </table>

      {info && !settingsMatch && !locked && (
        <p className="mt-2 rounded bg-red-50 p-2 text-xs text-red-800">
          Kamera tidak memberi setting yang dipilih. Ganti pilihan resolusi/FPS, atau centang
          &quot;tetap lanjut&quot; di bawah. Sesi akan tercatat sebagai tidak sesuai
          (<code>camera_settings_match = false</code>).
        </p>
      )}
    </div>
  );
}
