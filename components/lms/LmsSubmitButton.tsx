"use client";

// Tombol "Kumpulkan" di halaman Tugas. Semua tugas yang belum dikumpulkan
// punya tombol yang sama; hanya tugas target yang mengakhiri sesi. Klik di
// tugas lain tetap tercatat sebagai event click (dengan AOI kartunya).

import { LMS_ROUTES, taskItemAoi } from "@/lib/lms/config";

import { useLms } from "./LmsTracker";

export default function LmsSubmitButton({ taskId, target }: { taskId: string; target: boolean }) {
  const { finish } = useLms();
  return (
    <button
      type="button"
      onClick={target ? () => finish(`kumpulkan:${taskId}:${LMS_ROUTES.tasks}`, taskItemAoi(taskId)) : undefined}
      className="mt-auto h-12 rounded-[14px] bg-[#3D348B] text-[15px] font-bold text-white hover:bg-[#2f2870]"
    >
      Kumpulkan
    </button>
  );
}
