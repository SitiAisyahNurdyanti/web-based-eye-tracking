"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { MIN_VALID_FIXATION_SAMPLES } from "@/lib/eyetracking/config";
import type { SessionSummary } from "@/lib/eyetracking/types";

type SessionSummaryCardProps = {
  title: string;
  summary: SessionSummary;
  sessionId: string | undefined;
  onDownload: () => void;
  onReset: () => void;
  resetLabel: string;
  downloaded: boolean;
  // Tautan lanjutan (mis. ke test grid). Baru aktif setelah CSV diunduh,
  // karena data sesi hilang saat pindah halaman.
  nextHref?: string;
  nextLabel?: string;
  // Semua data wajib sudah diunduh? Bawaan: sama dengan `downloaded`.
  nextReady?: boolean;
  // Konten tambahan di atas tombol (mis. hasil tebakan region pada test grid).
  children?: ReactNode;
};

// Tampilan "... Selesai" beserta ringkasan per titik.
export default function SessionSummaryCard({
  title,
  summary,
  sessionId,
  onDownload,
  onReset,
  resetLabel,
  downloaded,
  nextHref,
  nextLabel,
  nextReady = downloaded,
  children,
}: SessionSummaryCardProps) {
  // Peringatan mengulang memakai aturan A (fase fixation + face_valid), yaitu
  // frame yang benar-benar dipakai melatih model. Hitungan I-DT hanya informasi.
  const lowPoints = summary.points.filter(
    (p) => p.validFixation < MIN_VALID_FIXATION_SAMPLES
  );
  const lowIdtPoints = summary.points.filter(
    (p) => p.idtFixation < MIN_VALID_FIXATION_SAMPLES
  );

  const fmtMs = (v: number) => (Number.isFinite(v) ? `${v.toFixed(0)} ms` : "-");

  return (
    <div className="flex min-h-screen items-center justify-center p-8">
      <div className="w-full max-w-2xl rounded-xl bg-white p-8 shadow-lg">
        <h1 className="mb-1 text-center text-2xl font-bold text-green-600">
          {title}
        </h1>
        <p className="mb-6 text-center text-sm text-gray-500">
          Sesi {sessionId}
        </p>

        <div className="mb-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-gray-500">Frame valid</p>
            <p className="font-semibold text-black">
              {summary.validFrames} / {summary.totalFrames}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-gray-500">Effective FPS</p>
            <p className="font-semibold text-black">
              {Number.isFinite(summary.effectiveFps)
                ? summary.effectiveFps.toFixed(1)
                : "-"}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-gray-500">Rata-rata deteksi</p>
            <p className="font-semibold text-black">
              {Number.isFinite(summary.meanDetectionMs)
                ? `${summary.meanDetectionMs.toFixed(1)} ms`
                : "-"}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-gray-500">Timestamp capture</p>
            <p className="font-semibold text-black">
              {(summary.captureTimeRatio * 100).toFixed(0)}%
            </p>
          </div>
        </div>

        <table className="mb-4 w-full text-sm">
          <thead>
            <tr className="border-b text-left text-gray-500">
              <th className="py-2">Titik</th>
              <th>Posisi (%)</th>
              <th className="text-right">Total</th>
              <th className="text-right">Valid</th>
              <th className="text-right">Fiksasi valid</th>
              <th className="text-right">Fixation I-DT</th>
              <th className="text-right">Latensi stabil</th>
            </tr>
          </thead>
          <tbody>
            {summary.points.map((p) => {
              const low = p.validFixation < MIN_VALID_FIXATION_SAMPLES;
              const lowIdt = p.idtFixation < MIN_VALID_FIXATION_SAMPLES;
              return (
                <tr key={p.pointId} className="border-b last:border-0">
                  <td className="py-1.5 text-black">{p.pointId}</td>
                  <td className="text-black">
                    ({p.x}, {p.y})
                  </td>
                  <td className="text-right text-black">{p.total}</td>
                  <td className="text-right text-black">{p.valid}</td>
                  <td
                    className={`text-right font-medium ${
                      low ? "text-red-500" : "text-black"
                    }`}
                  >
                    {p.validFixation}
                  </td>
                  <td
                    className={`text-right ${
                      lowIdt ? "text-amber-600" : "text-black"
                    }`}
                  >
                    {p.idtFixation}
                  </td>
                  <td className="text-right text-black">
                    {fmtMs(p.fixationLatencyMs)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <p className="mb-4 text-xs text-gray-500">
          Rata-rata latensi mata stabil setelah titik muncul:{" "}
          <span className="font-medium text-black">
            {fmtMs(summary.meanFixationLatencyMs)}
          </span>
          . Angka ini bisa dipakai sebagai acuan TRANSITION_MS.
        </p>

        {lowPoints.length > 0 && (
          <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
            Titik {lowPoints.map((p) => p.pointId).join(", ")} memiliki
            kurang dari {MIN_VALID_FIXATION_SAMPLES} frame &quot;Fiksasi valid&quot;.
            Pertimbangkan untuk mengulang sesi.
          </p>
        )}

        {lowIdtPoints.length > 0 && (
          <p className="mb-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
            Info: titik {lowIdtPoints.map((p) => p.pointId).join(", ")} memiliki
            kurang dari {MIN_VALID_FIXATION_SAMPLES} frame fixation I-DT. Ini
            saja bukan alasan mengulang, karena model memakai frame
            &quot;Fiksasi valid&quot;. Ulangi jika peserta terlihat tidak menatap
            titik.
          </p>
        )}

        {children}

        <div className="flex flex-wrap justify-center gap-3">
          <button
            onClick={onDownload}
            className="rounded-lg bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700"
          >
            {downloaded ? "✓ CSV Terunduh (unduh lagi)" : "Download Dataset CSV"}
          </button>
          <button
            onClick={onReset}
            className="rounded-lg bg-gray-700 px-6 py-3 font-medium text-white hover:bg-gray-800"
          >
            {resetLabel}
          </button>
          {nextHref &&
            (nextReady ? (
              <Link
                href={nextHref}
                className="rounded-lg bg-green-600 px-6 py-3 font-medium text-white hover:bg-green-700"
              >
                {nextLabel} →
              </Link>
            ) : (
              <span
                title="Download semua CSV wajib dulu agar data sesi ini tidak hilang"
                className="cursor-not-allowed rounded-lg bg-gray-300 px-6 py-3 font-medium text-gray-500"
              >
                {nextLabel} →
              </span>
            ))}
        </div>

        {nextHref && !nextReady && (
          <p className="mt-3 text-center text-xs text-gray-500">
            Download semua CSV wajib dulu sebelum lanjut, karena data sesi ini hilang saat
            pindah halaman.
          </p>
        )}
      </div>
    </div>
  );
}
