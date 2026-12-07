"use client";

// Ringkasan drift correction: offset tiap model, tindakan, dan error test grid
// dengan & tanpa koreksi.

import {
  DRIFT,
  GAZE_MODEL_KINDS,
  GAZE_MODELS,
  type GazeModelKind,
} from "@/lib/eyetracking/config";
import type { DriftCheck, DriftStatus } from "@/lib/gaze/drift";
import type { TestRegionResult } from "@/lib/gaze/testResult";

type DriftResultViewProps = {
  check: DriftCheck; // percobaan terakhir (yang dipakai)
  raw: Record<GazeModelKind, TestRegionResult> | null;
  corrected: Record<GazeModelKind, TestRegionResult> | null;
  downloaded: boolean;
  onDownload: () => void;
};

const STATUS: Record<DriftStatus, { label: string; className: string }> = {
  not_needed: { label: "Tidak dikoreksi (kecil)", className: "text-gray-600" },
  applied: { label: "Dikoreksi", className: "text-green-700" },
  too_large: { label: "Terlalu besar, tidak dikoreksi", className: "text-red-600" },
  insufficient: { label: "Frame kurang, tidak dikoreksi", className: "text-red-600" },
};

const fmt = (v: number) => (Number.isFinite(v) ? `${v.toFixed(2)}°` : "-");

export default function DriftResultView({
  check,
  raw,
  corrected,
  downloaded,
  onDownload,
}: DriftResultViewProps) {
  const models = check.models;
  const tooLarge = models
    ? GAZE_MODEL_KINDS.filter((k) => models[k].status === "too_large")
    : [];

  return (
    <section className="mb-6 rounded-lg border border-gray-200 p-4 text-sm">
      <h2 className="mb-1 text-lg font-semibold text-black">Drift correction (1 titik tengah)</h2>
      <p className="mb-3 text-xs text-gray-500">
        Percobaan yang dipakai: ke-{check.attempt}, {check.nFrames} frame valid dari{" "}
        {(DRIFT.durationMs - DRIFT.settleMs) / 1000} detik terakhir titik (minimal{" "}
        {DRIFT.minFrames}). Offset {DRIFT.minOffsetDeg}–{DRIFT.maxOffsetDeg}° dikoreksi; di luar
        rentang itu hanya dicatat. Tebakan asli tidak diubah.
      </p>

      {models ? (
        <table className="mb-3 w-full">
          <thead>
            <tr className="border-b text-left text-gray-500">
              <th className="py-1.5">Model</th>
              <th className="text-right">Offset</th>
              <th className="pl-4">Tindakan</th>
              <th className="text-right">Error tanpa</th>
              <th className="text-right">Error dengan</th>
            </tr>
          </thead>
          <tbody>
            {GAZE_MODEL_KINDS.map((kind) => (
              <tr key={kind} className="border-b last:border-0">
                <td className="py-1.5 font-medium text-black">{GAZE_MODELS[kind].label}</td>
                <td className="text-right text-black">{fmt(models[kind].offsetDeg)}</td>
                <td className={`pl-4 ${STATUS[models[kind].status].className}`}>
                  {STATUS[models[kind].status].label}
                </td>
                <td className="text-right text-black">{raw ? fmt(raw[kind].meanErrorDeg) : "-"}</td>
                <td className="text-right text-black">
                  {corrected ? fmt(corrected[kind].meanErrorDeg) : "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          Offset tidak bisa dihitung karena model kalibrasi tidak tersedia di tab ini. Frame titik
          tengah tetap terekam dan bisa diolah di notebook.
        </p>
      )}

      {check.nFrames < DRIFT.minFrames && (
        <p className="mb-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">
          Frame valid di titik tengah kurang dari {DRIFT.minFrames}, jadi tidak ada koreksi. Cek
          posisi wajah, cahaya, dan FPS kamera.
        </p>
      )}
      {tooLarge.length > 0 && (
        <p className="mb-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">
          Offset {tooLarge.map((k) => GAZE_MODELS[k].label).join(", ")} masih lebih dari{" "}
          {DRIFT.maxOffsetDeg}° pada percobaan terakhir. Simpan data sesi ini, lalu lakukan
          kalibrasi ulang.
        </p>
      )}

      <button
        type="button"
        onClick={onDownload}
        className="rounded-lg border border-blue-600 px-4 py-2 font-medium text-blue-700 hover:bg-blue-50"
      >
        {downloaded ? "✓ Data drift terunduh (unduh lagi)" : "Download Data Drift (CSV)"}
      </button>
      <p className="mt-1 text-xs text-gray-500">
        Wajib diunduh. Berisi frame titik tengah dari semua percobaan, terpisah dari CSV test.
      </p>
    </section>
  );
}
