"use client";

// AOI content.download: tombol "Unduh materi" di Konten 4.
// Unduhan pura-pura: tidak ada file, hanya tanda berhasil + event "download"
// (unduhan sungguhan memunculkan pop-up Chrome yang menarik pandangan dan
// bisa mengganggu layar penuh). Ukuran kartu tetap supaya kotak AOI tidak berubah.
// locked = pertanyaan pemahaman belum dijawab benar (tombol nonaktif).

import { useState } from "react";

import { LMS_AOI } from "@/lib/lms/config";

import { useLms } from "./LmsTracker";
import { CARD } from "./LmsUi";

export default function LmsDownloadButton({ locked = false }: { locked?: boolean }) {
  const { logAction } = useLms();
  const [done, setDone] = useState(false);

  const download = () => {
    if (locked) return;
    logAction("download", done ? "materi_konten_4_ulang" : "materi_konten_4", LMS_AOI.contentDownload);
    setDone(true);
  };

  return (
    <div
      data-aoi={LMS_AOI.contentDownload}
      className={`${CARD} flex min-h-[140px] w-[320px] flex-col gap-3.5 self-start p-6`}
    >
      <div className="text-[15px] text-[#4A4560]">
        {done
          ? "Materi berhasil diunduh ✓"
          : locked
            ? "Jawab pertanyaan di atas dulu untuk mengunduh."
            : "Materi Konten 4 (PDF, 2,4 MB)"}
      </div>
      <button
        type="button"
        onClick={download}
        disabled={locked}
        className={`h-14 rounded-[14px] text-base font-bold ${
          locked
            ? "cursor-not-allowed bg-[#E9E7F0] text-[#8A8699]"
            : done
              ? "bg-[#ECEBFC] text-[#3D348B]"
              : "bg-[#3D348B] text-white hover:bg-[#2f2870]"
        }`}
      >
        {done ? "Terunduh ✓" : "Unduh materi"}
      </button>
    </div>
  );
}
