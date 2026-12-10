// Layout LMS untuk uji eye tracking. Dibuka dari tombol "Mulai Tugas LMS"
// setelah test grid (tab yang sama dengan kalibrasi):
//   /lms?cal=<session_id kalibrasi>&pid=P01&model=ridge|svr|mlp[&debug=1]
// debug=1 menampilkan garis AOI (jangan dipakai saat pengambilan data).
// Layout ini tetap ter-mount saat pindah halaman, jadi kamera & log tidak restart.
import { Suspense, type ReactNode } from "react";

import LmsSidebar from "@/components/lms/LmsSidebar";
import LmsTracker from "@/components/lms/LmsTracker";

export const metadata = { title: "Belajar. — LMS" };

export default function LmsLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <LmsTracker>
        <div className="flex min-h-screen flex-1 bg-[#F3F1EC] font-sans text-[#1e1b3a]">
          <LmsSidebar />
          <main className="flex min-w-0 flex-1 flex-col gap-[72px] pb-12 pl-[72px] pr-10 pt-8">{children}</main>
        </div>
      </LmsTracker>
    </Suspense>
  );
}
