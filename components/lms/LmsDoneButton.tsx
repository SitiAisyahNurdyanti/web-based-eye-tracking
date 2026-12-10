"use client";

// AOI content.done: tombol "Mark as done" yang mengakhiri sesi LMS.

import { LMS_AOI } from "@/lib/lms/config";

import { useLms } from "./LmsTracker";
import { CARD } from "./LmsUi";

export default function LmsDoneButton() {
  const { finish } = useLms();
  return (
    <div data-aoi={LMS_AOI.contentDone} className={`${CARD} flex min-h-[140px] w-[320px] flex-col gap-3.5 self-start p-6`}>
      <div className="text-[15px] text-[#4A4560]">Sudah selesai membaca?</div>
      <button
        type="button"
        onClick={finish}
        className="h-14 rounded-[14px] bg-[#3D348B] text-base font-bold text-white hover:bg-[#2f2870]"
      >
        Mark as done
      </button>
    </div>
  );
}
