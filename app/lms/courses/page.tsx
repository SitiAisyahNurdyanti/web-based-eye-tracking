// Halaman Courses: 6 kartu seragam (grid 3x2) yang hanya beda judul.
// Course A di kanan bawah dan satu-satunya yang bisa diklik.
// AOI: courses.card_a ... courses.card_f.
import Link from "next/link";

import { CARD, CourseIllustration, Pill, ProgressBar } from "@/components/lms/LmsUi";
import { COURSE_ORDER, LMS_ROUTES, TARGET_COURSE, courseCardAoi } from "@/lib/lms/config";

function CardBody({ letter }: { letter: string }) {
  return (
    <>
      <div className="h-[120px] overflow-hidden rounded-[14px]">
        <CourseIllustration />
      </div>
      <div>
        <Pill>Lorem</Pill>
      </div>
      <div className="text-lg font-bold">Course {letter}</div>
      <div className="text-sm text-[#5E5A72]">Lorem ipsum dolor sit amet, consectetur.</div>
      <ProgressBar pct={0} />
    </>
  );
}

export default function LmsCoursesPage() {
  return (
    <>
      <div>
        <h1 className="mb-1.5 text-3xl font-bold">Courses</h1>
        <p className="text-[15px] text-[#5E5A72]">Pilih kursus. Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>
      </div>
      <section className="grid grid-cols-3 gap-[72px]">
        {COURSE_ORDER.map((letter) => {
          const cls = `${CARD} flex flex-col gap-3 px-4 pb-5 pt-4`;
          return letter === TARGET_COURSE ? (
            <Link key={letter} href={LMS_ROUTES.course} data-aoi={courseCardAoi(letter)} className={`${cls} hover:border-[#7678ED]`}>
              <CardBody letter={letter} />
            </Link>
          ) : (
            <div key={letter} data-aoi={courseCardAoi(letter)} className={cls}>
              <CardBody letter={letter} />
            </div>
          );
        })}
      </section>
    </>
  );
}
