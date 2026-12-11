// Halaman Course A (IMK): course.info (banner + deskripsi + progress) dan 6 konten
// bernomor (grid 3x2, bukan list vertikal karena error vertikal webcam lebih
// besar). Hanya Konten 4 yang bisa diklik. AOI: course.item_1 ... course.item_6.
import Link from "next/link";

import { CARD, CourseIllustration, Pill, ProgressBar } from "@/components/lms/LmsUi";
import {
  COMPLETED_ITEMS,
  COURSES,
  COURSE_ITEM_TITLES,
  COURSE_ITEMS,
  LMS_AOI,
  LMS_ROUTES,
  TARGET_ITEM,
  courseItemAoi,
} from "@/lib/lms/config";

function ItemBody({ n }: { n: number }) {
  const done = n <= COMPLETED_ITEMS;
  return (
    <>
      <div className="flex items-center justify-between">
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-full text-lg font-bold ${
            done ? "bg-[#3D348B] text-[#FCFBF8]" : "bg-[#ECEBFC] text-[#3D348B]"
          }`}
        >
          {n}
        </div>
        <Pill tone={done ? "indigo" : "amber"}>{done ? "Selesai" : "Belum"}</Pill>
      </div>
      <div className="text-lg font-bold">
        Konten {n} · {COURSE_ITEM_TITLES[n]}
      </div>
      <div className="text-sm text-[#5E5A72]">Bacaan · 10 menit</div>
    </>
  );
}

export default function LmsCourseAPage() {
  const pct = Math.round((100 * COMPLETED_ITEMS) / COURSE_ITEMS.length);
  return (
    <>
      <section data-aoi={LMS_AOI.courseInfo} className={`${CARD} flex flex-wrap items-center gap-7 p-6`}>
        <div className="h-[180px] w-[280px] shrink-0 overflow-hidden rounded-2xl">
          <CourseIllustration />
        </div>
        <div className="flex min-w-[320px] flex-1 flex-col gap-2.5">
          <div className="text-[13px] text-[#5E5A72]">Courses / {COURSES.A.name}</div>
          <h1 className="text-3xl font-bold">{COURSES.A.name}</h1>
          <p className="text-[15px] leading-relaxed text-[#5E5A72]">
            Mata kuliah {COURSES.A.semester}. Membahas prinsip desain interaksi, user research, arsitektur
            informasi, dan prototyping.
          </p>
          <div className="flex items-center gap-3 text-[13px] text-[#4A4560]">
            <div className="max-w-[360px] flex-1">
              <ProgressBar pct={pct} color="#F18701" />
            </div>
            {COMPLETED_ITEMS} / {COURSE_ITEMS.length} konten
          </div>
        </div>
      </section>

      <section className="grid grid-cols-3 gap-[72px]">
        {COURSE_ITEMS.map((n) => {
          const cls = `${CARD} flex min-h-[200px] flex-col gap-3.5 p-6`;
          return n === TARGET_ITEM ? (
            <Link key={n} href={LMS_ROUTES.content} data-aoi={courseItemAoi(n)} className={`${cls} hover:border-[#7678ED]`}>
              <ItemBody n={n} />
            </Link>
          ) : (
            <div key={n} data-aoi={courseItemAoi(n)} className={cls}>
              <ItemBody n={n} />
            </div>
          );
        })}
      </section>
    </>
  );
}
