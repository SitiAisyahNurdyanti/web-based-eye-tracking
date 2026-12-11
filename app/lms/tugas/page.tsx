// Halaman Tugas: 6 tugas (grid 3x2, jarak 72 px). IMK (Course A) punya 2 tugas:
// Tugas 2 sudah dikumpulkan (pengecoh), Tugas 3 belum (target, baris 2 kolom 2).
// Tombol Kumpulkan pada tugas target mengakhiri sesi LMS.
// AOI: tasks.item_<id>.
import LmsSubmitButton from "@/components/lms/LmsSubmitButton";
import { CARD, Pill } from "@/components/lms/LmsUi";
import { TARGET_TASK, TASK_ITEMS, taskItemAoi } from "@/lib/lms/config";

export default function LmsTasksPage() {
  return (
    <>
      <div>
        <h1 className="mb-1.5 text-3xl font-bold">Tugas</h1>
        <p className="text-[15px] text-[#5E5A72]">Semua tugas dari kursus yang kamu ikuti.</p>
      </div>

      <section className="grid grid-cols-3 gap-[72px]">
        {TASK_ITEMS.map((t) => (
          <div key={t.id} data-aoi={taskItemAoi(t.id)} className={`${CARD} flex min-h-[200px] flex-col gap-3 p-6`}>
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#5E5A72]">{t.course}</span>
              <Pill tone={t.submitted ? "indigo" : "amber"}>{t.submitted ? "Dikumpulkan" : "Belum"}</Pill>
            </div>
            <div className="text-lg font-bold">{t.title}</div>
            <div className="text-sm text-[#5E5A72]">Tenggat {t.due}</div>
            {!t.submitted && <LmsSubmitButton taskId={t.id} target={t.id === TARGET_TASK} />}
          </div>
        ))}
      </section>
    </>
  );
}
