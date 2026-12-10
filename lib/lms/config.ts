// Pengaturan LMS untuk uji eye tracking (layout disepakati 10 Des 2026,
// mockup: Dashboard -> Courses -> Course A -> Konten 4 -> Mark as done).
//
// Setiap AOI di halaman diberi atribut data-aoi="<id>". Id di sini dipakai
// juga di CSV, jadi jangan diganti setelah pengambilan data dimulai.
// Aturan layout AOI: >= ~200 px, tidak tumpang tindih, jarak antar AOI 72 px
// (+-1,5 derajat = error webcam pada pilot, 1 derajat +-47 px di 55 cm), supaya
// sebaran tatapan antar-AOI tidak banyak tumpang tindih (Orquin dkk., 2016:
// perbesar jarak antar objek bila stimulus bisa didesain sendiri).
// Tatapan di luar semua AOI dicatat sebagai "none".

export const LMS_TASK_TEXT =
  "Buka Konten 4 pada Course A, baca isinya sampai selesai, lalu tekan tombol Mark as done.";

export const AOI_NONE = "none";

export const LMS_AOI = {
  sidebar: "global.sidebar",
  dashSummary: "dash.summary",
  dashTasks: "dash.tasks",
  courseInfo: "course.info",
  contentTitle: "content.title",
  contentPara1: "content.para_1",
  contentImage: "content.image",
  contentPara2: "content.para_2",
  contentPara3: "content.para_3",
  contentDone: "content.done",
} as const;

export const courseCardAoi = (letter: string) => `courses.card_${letter.toLowerCase()}`;
export const courseItemAoi = (n: number) => `course.item_${n}`;

// Urutan kartu di halaman Courses (grid 3x2, baris demi baris).
// Course A sengaja di baris 2 kolom 3 (kanan bawah) agar peserta mencari dulu.
export const COURSE_ORDER = ["B", "C", "D", "E", "F", "A"] as const;
export const TARGET_COURSE = "A";

// Konten di Course A (grid 3x2). Konten 1-3 berstatus selesai; target = 4.
export const COURSE_ITEMS = [1, 2, 3, 4, 5, 6] as const;
export const COMPLETED_ITEMS = 3;
export const TARGET_ITEM = 4;

export const LMS_ROUTES = {
  dashboard: "/lms",
  courses: "/lms/courses",
  course: "/lms/courses/a",
  content: "/lms/courses/a/4",
} as const;

export const LMS_TASKS_DUMMY = [
  { title: "Tugas 1 · Lorem ipsum", due: "12 Des" },
  { title: "Tugas 2 · Dolor sit amet", due: "14 Des" },
  { title: "Tugas 3 · Consectetur", due: "16 Des" },
  { title: "Tugas 4 · Adipiscing elit", due: "18 Des" },
  { title: "Tugas 5 · Sed do eiusmod", due: "20 Des" },
];

export const LOREM =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.";
