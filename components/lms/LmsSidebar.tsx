"use client";

// Sidebar LMS: satu AOI, selalu tampil (sticky, tanpa tombol hide).
// Yang bisa diklik: Dashboard, Courses, Tugas, Jadwal; Pengaturan sengaja mati.

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { LMS_AOI, LMS_ROUTES } from "@/lib/lms/config";

const icon = (d: ReactNode) => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    {d}
  </svg>
);

const ICONS = {
  dashboard: icon(
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  courses: icon(
    <>
      <path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2" />
      <path d="M19 17H6" />
    </>
  ),
  tasks: icon(
    <>
      <path d="M9 11l3 3 8-8" />
      <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
    </>
  ),
  schedule: icon(
    <>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M3 9h18M8 2v4M16 2v4" />
    </>
  ),
  settings: icon(
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
};

const itemBase = "flex items-center gap-3 rounded-xl px-3.5 py-3";

export default function LmsSidebar() {
  const pathname = usePathname();
  const onCourses = pathname.startsWith(LMS_ROUTES.courses);

  const navLink = (href: string, label: string, ico: ReactNode, active: boolean) => (
    <Link
      href={href}
      className={`${itemBase} ${
        active ? "bg-[#3D348B] font-semibold text-[#FCFBF8]" : "font-medium text-[#4A4560] hover:bg-[#ECEBFC]"
      }`}
    >
      {ico}
      {label}
    </Link>
  );

  const deadItem = (label: string, ico: ReactNode) => (
    <div className={`${itemBase} text-[#5E5A72]`}>
      {ico}
      {label}
    </div>
  );

  return (
    <aside
      data-aoi={LMS_AOI.sidebar}
      data-aoi-fixed=""
      aria-label="Menu utama"
      className="sticky top-0 flex h-screen w-[260px] shrink-0 flex-col gap-1.5 border-r border-[#E9E7F0] bg-[#FCFBF8] px-5 py-7"
    >
      <div className="flex items-center gap-2.5 px-3.5 pb-7 pt-2 text-2xl font-bold text-[#3D348B]">
        <span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-[#F7B801]">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3D348B" strokeWidth="2.5">
            <path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2" />
          </svg>
        </span>
        <span>
          Belajar<span className="text-[#F35B04]">.</span>
        </span>
      </div>
      {navLink(LMS_ROUTES.dashboard, "Dashboard", ICONS.dashboard, pathname === LMS_ROUTES.dashboard)}
      {navLink(LMS_ROUTES.courses, "Courses", ICONS.courses, onCourses)}
      {navLink(LMS_ROUTES.tasks, "Tugas", ICONS.tasks, pathname === LMS_ROUTES.tasks)}
      {navLink(LMS_ROUTES.schedule, "Jadwal", ICONS.schedule, pathname === LMS_ROUTES.schedule)}
      {deadItem("Pengaturan", ICONS.settings)}
      <div className="mt-auto flex items-center gap-3 border-t border-[#E9E7F0] px-3.5 pb-1 pt-4">
        <div className="h-10 w-10 shrink-0 rounded-full bg-[#F18701]" />
        <div>
          <div className="text-sm font-semibold">Peserta</div>
          <div className="text-xs text-[#5E5A72]">Mahasiswa</div>
        </div>
      </div>
    </aside>
  );
}
