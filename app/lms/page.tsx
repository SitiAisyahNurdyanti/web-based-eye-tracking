// Dashboard LMS. AOI: dash.summary (3 kartu ringkasan) & dash.tasks (daftar tugas
// aktif = tugas "Belum" di halaman Tugas, tidak bisa diklik). Tidak ada pintasan ke kursus: peserta harus lewat
// menu Courses di sidebar.
import { CARD, Pill } from "@/components/lms/LmsUi";
import { LMS_AOI, TASK_ITEMS } from "@/lib/lms/config";

const ACTIVE_TASKS = TASK_ITEMS.filter((t) => !t.submitted);

const SUMMARY = [
  { value: 6, label: "Kursus diikuti", color: "#7678ED" },
  { value: 2, label: "Kursus selesai", color: "#F7B801" },
  { value: ACTIVE_TASKS.length, label: "Tugas aktif", color: "#F18701" },
];

export default function LmsDashboardPage() {
  return (
    <>
      <div>
        <h1 className="mb-1.5 text-3xl font-bold">Dashboard</h1>
        <p className="text-[15px] text-[#5E5A72]">Selamat datang kembali. Ini ringkasan perkuliahanmu minggu ini.</p>
      </div>

      <section data-aoi={LMS_AOI.dashSummary} className="grid grid-cols-3 gap-6">
        {SUMMARY.map((s) => (
          <div key={s.label} className={`${CARD} flex min-h-[200px] flex-col gap-3.5 p-7`}>
            <div className="h-12 w-12 rounded-[14px]" style={{ background: s.color }} />
            <div className="text-[34px] font-bold leading-none">{s.value}</div>
            <div className="text-sm text-[#5E5A72]">{s.label}</div>
          </div>
        ))}
      </section>

      <section data-aoi={LMS_AOI.dashTasks} className={`${CARD} flex flex-col p-7`}>
        <h2 className="mb-3 text-lg font-bold">Daftar tugas</h2>
        {ACTIVE_TASKS.map((t) => (
          <div key={t.id} className="flex items-center gap-4 border-t border-[#E9E7F0] py-3.5">
            <div className="h-5 w-5 shrink-0 rounded-md border-2 border-[#7678ED]" />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">{t.title}</div>
              <div className="text-[13px] text-[#5E5A72]">{t.course}</div>
            </div>
            <Pill>{t.due}</Pill>
          </div>
        ))}
      </section>
    </>
  );
}
