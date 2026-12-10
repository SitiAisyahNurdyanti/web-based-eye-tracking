// Halaman Konten 4 (target). Panjang +-1,5-2 layar sehingga peserta perlu scroll.
// AOI: content.title, content.para_1, content.image, content.para_2,
// content.para_3, content.done (tombol Mark as done = akhir sesi).
import LmsDoneButton from "@/components/lms/LmsDoneButton";
import { CourseIllustration, Pill } from "@/components/lms/LmsUi";
import { LMS_AOI, LOREM } from "@/lib/lms/config";

const PARA = "text-[17px] leading-[1.8] text-[#2F2A48]";

export default function LmsContentPage() {
  return (
    <article className="flex w-full max-w-[860px] flex-col gap-[72px] pt-2">
      <div data-aoi={LMS_AOI.contentTitle} className="flex min-h-[160px] flex-col gap-3 py-1">
        <nav aria-label="Breadcrumb" className="text-[13px] text-[#5E5A72]">
          Courses / Course A / Konten 4
        </nav>
        <h1 className="text-[34px] font-bold leading-tight">Konten 4 · Lorem ipsum dolor sit amet</h1>
        <div className="flex gap-2.5">
          <Pill>Bacaan</Pill>
          <Pill tone="neutral">10 menit</Pill>
        </div>
      </div>
      <p data-aoi={LMS_AOI.contentPara1} className={PARA}>
        {LOREM}
      </p>
      <figure data-aoi={LMS_AOI.contentImage} className="h-[360px] overflow-hidden rounded-[20px]">
        <CourseIllustration />
      </figure>
      <p data-aoi={LMS_AOI.contentPara2} className={PARA}>
        {LOREM}
      </p>
      <p data-aoi={LMS_AOI.contentPara3} className={PARA}>
        {LOREM}
      </p>
      <LmsDoneButton />
    </article>
  );
}
