"use client";

// Pertanyaan pemahaman + tombol Unduh di Konten 4.
// AOI: content.quiz (teks pertanyaan + umpan balik), content.quiz_a/b/c
// (pilihan, kotak terpisah), content.download. Ukuran semua kotak tetap
// (umpan balik punya ruang sendiri) karena posisi AOI hanya dicatat saat masuk
// halaman / ukuran jendela berubah.
// Setiap jawaban dicatat sebagai event quiz_answer, detail
// "<pilihan>:<benar|salah>:percobaan_<n>". Tombol Unduh aktif setelah benar.

import { useState } from "react";

import { CONTENT_QUIZ, LMS_AOI, quizOptionAoi } from "@/lib/lms/config";

import LmsDownloadButton from "./LmsDownloadButton";
import { useLms } from "./LmsTracker";
import { CARD, Pill } from "./LmsUi";

export default function LmsContentQuiz() {
  const { logAction } = useLms();
  const [attempts, setAttempts] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const solved = picked === CONTENT_QUIZ.correct;

  const answer = (id: string) => {
    if (solved) return;
    const n = attempts + 1;
    const ok = id === CONTENT_QUIZ.correct;
    logAction("quiz_answer", `${id}:${ok ? "benar" : "salah"}:percobaan_${n}`, quizOptionAoi(id));
    setAttempts(n);
    setPicked(id);
  };

  const feedback = solved
    ? "Benar! Sekarang kamu bisa mengunduh materinya."
    : picked
      ? "Belum tepat, coba baca lagi materinya lalu pilih jawaban lain."
      : "Pilih satu jawaban.";

  return (
    <>
      <div data-aoi={LMS_AOI.contentQuiz} className={`${CARD} flex min-h-[200px] flex-col gap-3 p-6`}>
        <div>
          <Pill>Cek pemahaman</Pill>
        </div>
        <div className="text-[22px] font-bold leading-snug">{CONTENT_QUIZ.question}</div>
        <div
          className={`text-[15px] ${solved ? "text-green-700" : picked ? "text-[#B45309]" : "text-[#5E5A72]"}`}
          aria-live="polite"
        >
          {feedback}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-[72px]">
        {CONTENT_QUIZ.options.map((o) => {
          const isPicked = picked === o.id;
          const tone =
            isPicked && solved
              ? "border-green-600 bg-green-50"
              : isPicked
                ? "border-[#F18701] bg-[#FDF1C7]"
                : "hover:border-[#7678ED]";
          return (
            <button
              key={o.id}
              type="button"
              data-aoi={quizOptionAoi(o.id)}
              onClick={() => answer(o.id)}
              disabled={solved && !isPicked}
              className={`${CARD} flex min-h-[200px] flex-col items-start gap-3 p-6 text-left disabled:opacity-60 ${tone}`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ECEBFC] text-base font-bold uppercase text-[#3D348B]">
                {o.id}
              </span>
              <span className="text-[17px] font-semibold leading-snug">{o.text}</span>
            </button>
          );
        })}
      </div>

      <LmsDownloadButton locked={!solved} />
    </>
  );
}
