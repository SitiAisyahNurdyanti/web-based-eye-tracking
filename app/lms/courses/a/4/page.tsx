// Halaman Konten 4 (target): IMK "Arsitektur Informasi dan Prototyping".
// Teks asli (bukan dummy, masukan dosen 11 Des 2026) supaya peserta benar-benar
// membaca. Panjang +-1,5-2 layar sehingga peserta perlu scroll.
// AOI: content.title, content.para_1, content.image, content.para_2,
// content.para_3, content.quiz + content.quiz_a/b/c (pertanyaan pilihan ganda),
// content.download (tombol Unduh materi, aktif setelah jawaban benar).
import LmsContentQuiz from "@/components/lms/LmsContentQuiz";
import { Pill } from "@/components/lms/LmsUi";
import { CONTENT_PARAGRAPHS, COURSES, COURSE_ITEM_TITLES, LMS_AOI, TARGET_ITEM } from "@/lib/lms/config";

const PARA = "text-[17px] leading-[1.8] text-[#2F2A48]";

// Diagram buatan sendiri (bukan gambar dari slide): low-fidelity vs high-fidelity.
function FidelityDiagram() {
  return (
    <svg
      role="img"
      aria-label="Perbandingan prototipe low-fidelity dan high-fidelity"
      width="100%"
      height="100%"
      viewBox="0 0 860 360"
      preserveAspectRatio="xMidYMid meet"
    >
      <rect width="860" height="360" fill="#F4F3FB" />

      {/* Low-fidelity: sketsa garis abu-abu */}
      <text x="200" y="40" textAnchor="middle" fontSize="20" fontWeight="700" fill="#2F2A48">
        Low-fidelity
      </text>
      <g fill="none" stroke="#8A8699" strokeWidth="2.5" strokeDasharray="7 5">
        <rect x="70" y="62" width="260" height="230" rx="10" />
        <rect x="90" y="82" width="220" height="30" />
        <rect x="90" y="128" width="100" height="80" />
        <path d="M90 228h220M90 248h180M90 268h200" />
      </g>
      <path d="M90 128l100 80M190 128l-100 80" stroke="#8A8699" strokeWidth="2" />
      <path d="M210 140h100M210 160h80M210 180h90" stroke="#8A8699" strokeWidth="2.5" />
      <text x="200" y="330" textAnchor="middle" fontSize="15" fill="#5E5A72">
        Sketsa / wireframe: cepat dan murah
      </text>

      {/* Panah */}
      <path d="M375 177h100" stroke="#3D348B" strokeWidth="4" />
      <path d="M475 165l18 12-18 12z" fill="#3D348B" />

      {/* High-fidelity: mirip produk akhir */}
      <text x="660" y="40" textAnchor="middle" fontSize="20" fontWeight="700" fill="#2F2A48">
        High-fidelity
      </text>
      <rect x="530" y="62" width="260" height="230" rx="12" fill="#FCFBF8" stroke="#3D348B" strokeWidth="2" />
      <rect x="530" y="62" width="260" height="40" rx="12" fill="#3D348B" />
      <rect x="530" y="86" width="260" height="16" fill="#3D348B" />
      <circle cx="552" cy="82" r="8" fill="#F7B801" />
      <rect x="550" y="118" width="100" height="80" rx="8" fill="#7678ED" />
      <circle cx="625" cy="140" r="10" fill="#F7B801" />
      <rect x="664" y="122" width="108" height="12" rx="6" fill="#2F2A48" />
      <rect x="664" y="144" width="88" height="10" rx="5" fill="#B9B6C9" />
      <rect x="664" y="162" width="98" height="10" rx="5" fill="#B9B6C9" />
      <rect x="550" y="214" width="220" height="10" rx="5" fill="#B9B6C9" />
      <rect x="550" y="232" width="180" height="10" rx="5" fill="#B9B6C9" />
      <rect x="550" y="254" width="96" height="26" rx="8" fill="#F18701" />
      <text x="660" y="330" textAnchor="middle" fontSize="15" fill="#5E5A72">
        Mirip produk akhir: detail, butuh waktu
      </text>
    </svg>
  );
}

export default function LmsContentPage() {
  return (
    <article className="flex w-full max-w-[860px] flex-col gap-[72px] pt-2">
      <div data-aoi={LMS_AOI.contentTitle} className="flex min-h-[160px] flex-col gap-3 py-1">
        <nav aria-label="Breadcrumb" className="text-[13px] text-[#5E5A72]">
          Courses / {COURSES.A.name} / Konten {TARGET_ITEM}
        </nav>
        <h1 className="text-[34px] font-bold leading-tight">
          Konten {TARGET_ITEM} · {COURSE_ITEM_TITLES[TARGET_ITEM]}
        </h1>
        <div className="flex gap-2.5">
          <Pill>Bacaan</Pill>
          <Pill tone="neutral">10 menit</Pill>
        </div>
      </div>
      <p data-aoi={LMS_AOI.contentPara1} className={PARA}>
        {CONTENT_PARAGRAPHS[0]}
      </p>
      <figure data-aoi={LMS_AOI.contentImage} className="h-[360px] overflow-hidden rounded-[20px]">
        <FidelityDiagram />
      </figure>
      <p data-aoi={LMS_AOI.contentPara2} className={PARA}>
        {CONTENT_PARAGRAPHS[1]}
      </p>
      <p data-aoi={LMS_AOI.contentPara3} className={PARA}>
        {CONTENT_PARAGRAPHS[2]}
      </p>
      <LmsContentQuiz />
    </article>
  );
}
