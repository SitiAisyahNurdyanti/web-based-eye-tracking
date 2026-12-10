// Komponen tampilan kecil yang dipakai beberapa halaman LMS (tanpa logika).

import type { ReactNode } from "react";

// Ilustrasi yang SAMA untuk semua kursus, banner dan gambar konten, supaya
// tidak ada kartu yang lebih menarik mata dari yang lain.
export function CourseIllustration({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width="100%"
      height="100%"
      viewBox="0 0 200 120"
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="200" height="120" fill="#7678ED" />
      <circle cx="150" cy="36" r="18" fill="#F7B801" />
      <path d="M0 120V82Q50 50 100 82T200 76V120Z" fill="#F18701" />
      <path d="M0 120V100Q60 74 120 98T200 94V120Z" fill="#3D348B" />
      <rect x="34" y="28" width="44" height="34" rx="4" fill="#FCFBF8" />
      <path d="M42 38h28M42 46h20" stroke="#3D348B" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Pill({ children, tone = "amber" }: { children: ReactNode; tone?: "amber" | "indigo" | "neutral" }) {
  const cls =
    tone === "amber"
      ? "bg-[#FDF1C7] text-[#6B4500]"
      : tone === "indigo"
        ? "bg-[#ECEBFC] text-[#3D348B]"
        : "bg-[#F3F1EC] text-[#4A4560]";
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${cls}`}>{children}</span>;
}

export function ProgressBar({ pct, color = "#3D348B" }: { pct: number; color?: string }) {
  return (
    <div className="h-1.5 rounded-full bg-[#E9E7F0]">
      <div className="h-1.5 rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export const CARD = "rounded-[20px] border border-[#E9E7F0] bg-[#FCFBF8]";
