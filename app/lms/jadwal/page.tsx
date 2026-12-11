// Halaman Jadwal: 6 kegiatan minggu ini (grid 3x2, jarak 72 px seperti halaman
// lain). Target tugas = kuis IMK (baris 2, kolom 2); kuis RPL jadi
// pengecoh. Tidak ada yang bisa diklik. AOI: schedule.item_<id kursus>.
import { CARD, Pill } from "@/components/lms/LmsUi";
import { SCHEDULE_ITEMS, scheduleItemAoi, type ScheduleKind } from "@/lib/lms/config";

const TONE: Record<ScheduleKind, "amber" | "indigo" | "neutral"> = {
  Kuis: "amber",
  Kelas: "indigo",
  Deadline: "neutral",
};

export default function LmsSchedulePage() {
  return (
    <>
      <div>
        <h1 className="mb-1.5 text-3xl font-bold">Jadwal</h1>
        <p className="text-[15px] text-[#5E5A72]">Kegiatan minggu ini, 14 - 18 Desember.</p>
      </div>

      <section className="grid grid-cols-3 gap-[72px]">
        {SCHEDULE_ITEMS.map((it) => (
          <div key={it.id} data-aoi={scheduleItemAoi(it.id)} className={`${CARD} flex min-h-[200px] flex-col gap-3.5 p-6`}>
            <div>
              <Pill tone={TONE[it.kind]}>{it.kind}</Pill>
            </div>
            <div className="text-lg font-bold">{it.title}</div>
            <div className="text-[15px] text-[#4A4560]">{it.day}</div>
            <div className="text-sm text-[#5E5A72]">{it.time} WIB</div>
          </div>
        ))}
      </section>
    </>
  );
}
