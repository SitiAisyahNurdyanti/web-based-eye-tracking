// Pengaturan LMS untuk uji eye tracking (layout disepakati 10 Des 2026; tugas
// diubah 11 Des 2026 sesuai masukan dosen pembimbing: jelajahi Jadwal, Course +
// unduh materi, dan Tugas. Sesi selesai saat peserta menekan Kumpulkan).
//
// Setiap AOI di halaman diberi atribut data-aoi="<id>". Id di sini dipakai
// juga di CSV, jadi jangan diganti setelah pengambilan data dimulai.
// Aturan layout AOI: >= ~200 px, tidak tumpang tindih, jarak antar AOI 72 px
// (+-1,5 derajat = error webcam pada pilot, 1 derajat +-47 px di 55 cm), supaya
// sebaran tatapan antar-AOI tidak banyak tumpang tindih (Orquin dkk., 2016:
// perbesar jarak antar objek bila stimulus bisa didesain sendiri).
// Tatapan di dalam layar tapi di luar semua AOI dicatat sebagai "none";
// tatapan di luar layar (viewport) dicatat terpisah sebagai "offscreen".

// Daftar tugas dibacakan operator sebelum mulai (TIDAK tampil di layar LMS).
// Langkah 2 meminta peserta MEMBACA materi (masukan dosen 11 Des 2026: konten
// asli, bukan dummy, supaya peserta konsentrasi membaca). Di akhir materi ada 1
// pertanyaan pilihan ganda (klik, bukan ketik, supaya kepala tidak menunduk ke
// keyboard); tombol Unduh baru aktif setelah jawaban benar.
export const LMS_TASK_STEPS = [
  "Buka Jadwal, cari kapan kuis Interaksi Manusia dan Komputer (IMK).",
  "Buka Courses -> IMK -> Konten 4, baca materinya, jawab pertanyaan di bawahnya, lalu unduh materinya.",
  "Buka Tugas, cari tugas IMK yang belum dikumpulkan, lalu klik Kumpulkan.",
] as const;
export const LMS_TASK_TEXT = LMS_TASK_STEPS.map((t, i) => `${i + 1}. ${t}`).join(" ");

export const AOI_NONE = "none";
export const AOI_OFFSCREEN = "offscreen";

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
  contentQuiz: "content.quiz",
  contentDownload: "content.download",
} as const;

// Pilihan jawaban: content.quiz_a, content.quiz_b, content.quiz_c (kotak terpisah
// dari content.quiz = teks pertanyaan, karena AOI tidak boleh tumpang tindih).
export const quizOptionAoi = (id: string) => `content.quiz_${id}`;

export const courseCardAoi = (letter: string) => `courses.card_${letter.toLowerCase()}`;
export const courseItemAoi = (n: number) => `course.item_${n}`;
export const scheduleItemAoi = (id: string) => `schedule.item_${id}`;
export const taskItemAoi = (id: string) => `tasks.item_${id}`;

// Urutan kartu di halaman Courses (grid 3x2, baris demi baris).
// Course A sengaja di baris 2 kolom 3 (kanan bawah) agar peserta mencari dulu.
export const COURSE_ORDER = ["B", "C", "D", "E", "F", "A"] as const;
export const TARGET_COURSE = "A";

// Nama asli mata kuliah (11 Des 2026). Huruf A-F tetap dipakai sebagai id AOI
// (courses.card_a, schedule.item_a, ...) supaya format CSV tidak berubah.
// Materi diadaptasi dari bahan kuliah Teknik Informatika Unpad.
export const COURSES: Record<string, { name: string; short: string; semester: string; desc: string }> = {
  A: {
    name: "Interaksi Manusia dan Komputer",
    short: "IMK",
    semester: "Semester 6",
    desc: "Prinsip desain interaksi, user research, arsitektur informasi, dan prototyping.",
  },
  B: {
    name: "Algoritma dan Pemrograman",
    short: "Alprog",
    semester: "Semester 1",
    desc: "Dasar algoritma, sistem bilangan, dan pemrograman C++.",
  },
  C: {
    name: "Kalkulus 1",
    short: "Kalkulus 1",
    semester: "Semester 1",
    desc: "Sistem bilangan real, fungsi, limit, turunan, dan integral.",
  },
  D: {
    name: "Proyek Perangkat Lunak 1",
    short: "PPL 1",
    semester: "Semester 6",
    desc: "SDLC, CI/CD dan API, user research, serta design thinking.",
  },
  E: {
    name: "Telematika",
    short: "Telematika",
    semester: "Semester 5",
    desc: "Arsitektur telematika, IoT, cloud computing, dan big data.",
  },
  F: {
    name: "Rekayasa Perangkat Lunak",
    short: "RPL",
    semester: "Semester 5",
    desc: "Model proses, manajemen proyek, desain, dan pengujian perangkat lunak.",
  },
};

// Konten di Course A (grid 3x2). Konten 1-3 berstatus selesai; target = 4.
export const COURSE_ITEMS = [1, 2, 3, 4, 5, 6] as const;
export const COURSE_ITEM_TITLES: Record<number, string> = {
  1: "Pendahuluan IMK",
  2: "Psikologi Kognitif Manusia",
  3: "Mendefinisikan Kebutuhan",
  4: "Arsitektur Informasi dan Prototyping",
  5: "Interfaces",
  6: "Interaksi Sosial dalam Desain Interaksi",
};
export const COMPLETED_ITEMS = 3;
export const TARGET_ITEM = 4;

export const LMS_ROUTES = {
  dashboard: "/lms",
  courses: "/lms/courses",
  course: "/lms/courses/a",
  content: "/lms/courses/a/4",
  schedule: "/lms/jadwal",
  tasks: "/lms/tugas",
} as const;

// Halaman Jadwal (grid 3x2). Target = kuis IMK / Course A (baris 2, kolom 2);
// kuis RPL / Course F (sehari sebelumnya) sebagai pengecoh.
export type ScheduleKind = "Kelas" | "Kuis" | "Deadline";
export const SCHEDULE_ITEMS: { id: string; kind: ScheduleKind; title: string; day: string; time: string }[] = [
  { id: "b", kind: "Kelas", title: "Kelas Algoritma dan Pemrograman", day: "Senin, 14 Des", time: "08.00 - 09.40" },
  { id: "d", kind: "Deadline", title: "Deadline Tugas PPL 1", day: "Selasa, 15 Des", time: "23.59" },
  { id: "c", kind: "Kelas", title: "Kelas Kalkulus 1", day: "Rabu, 16 Des", time: "10.00 - 11.40" },
  { id: "f", kind: "Kuis", title: "Kuis Rekayasa Perangkat Lunak", day: "Kamis, 17 Des", time: "13.00 - 14.00" },
  { id: "a", kind: "Kuis", title: "Kuis Interaksi Manusia dan Komputer", day: "Jumat, 18 Des", time: "09.00 - 10.00" },
  { id: "e", kind: "Kelas", title: "Kelas Telematika", day: "Jumat, 18 Des", time: "14.00 - 15.40" },
];

// Halaman Tugas (grid 3x2). Course A punya 2 tugas: satu sudah dikumpulkan
// (pengecoh), satu belum (target). Semua tugas "Belum" punya tombol Kumpulkan
// yang sama, tapi hanya target yang mengakhiri sesi (klik lain tetap dicatat).
export const TASK_ITEMS: { id: string; title: string; course: string; due: string; submitted: boolean }[] = [
  { id: "b1", title: "Tugas 1 · Program Percabangan (if-else)", course: "Alprog", due: "12 Des", submitted: true },
  { id: "a2", title: "Tugas 2 · Analisis Data User Research", course: "IMK", due: "10 Des", submitted: true },
  { id: "d1", title: "Tugas 1 · Dokumen SDLC Proyek", course: "PPL 1", due: "15 Des", submitted: false },
  { id: "c3", title: "Tugas 3 · Soal Limit dan Kekontinuan", course: "Kalkulus 1", due: "11 Des", submitted: true },
  { id: "a3", title: "Tugas 3 · Wireframe Low-Fidelity", course: "IMK", due: "17 Des", submitted: false },
  { id: "e2", title: "Tugas 2 · Desain Arsitektur IoT", course: "Telematika", due: "19 Des", submitted: false },
];
export const TARGET_TASK = "a3";

// Isi teks Konten 4 (IMK, Arsitektur Informasi dan Prototyping). Ditulis ulang
// dan diringkas dari slide kuliah IMK (Preece, Sharp & Rogers; Rosenfeld,
// Morville & Arango; Gothelf & Seiden). Panjang tiap paragraf +-100-120 kata,
// mirip teks dummy sebelumnya, supaya ukuran AOI paragraf tidak banyak berubah.
export const CONTENT_PARAGRAPHS = [
  "Arsitektur informasi adalah desain struktural dari lingkungan informasi yang digunakan bersama. Menurut Rosenfeld, Morville, dan Arango, desain ini mencakup cara informasi dikelompokkan, diberi label, dicari, dan dinavigasi di dalam sebuah situs web atau aplikasi. Analogi yang mudah adalah perpustakaan: buku disusun per kategori, setiap rak diberi label, dan tersedia katalog untuk mencari judul tertentu. Tanpa susunan itu, pengunjung harus memeriksa rak satu per satu. Hal yang sama terjadi di aplikasi. Jika menu dan label tidak sesuai dengan cara pengguna berpikir, pengguna akan kesulitan menemukan informasi walaupun informasinya sebenarnya tersedia.",
  "Arsitektur informasi terdiri atas empat komponen utama. Sistem organisasi menentukan cara konten dikelompokkan, misalnya berdasarkan topik, waktu, atau jenis pengguna. Sistem pelabelan menentukan nama untuk setiap kelompok dan tautan. Sistem navigasi membantu pengguna berpindah antarhalaman, misalnya menu samping atau breadcrumb. Sistem pencarian memungkinkan pengguna langsung mengetik apa yang dicari. Keempat komponen ini dirancang berdasarkan perilaku pencarian informasi pengguna. Sebagian pengguna tahu persis apa yang dicari, sebagian hanya menjelajah, dan sebagian kembali mencari informasi yang pernah ditemukan. Tugas perancang adalah memahami kebutuhan informasi utama pengguna dan pola pencarian yang paling mungkin dilakukan.",
  "Setelah struktur informasi disusun, rancangan perlu diuji melalui prototyping. Gothelf dan Seiden mendefinisikan prototipe sebagai perkiraan dari sebuah pengalaman yang dapat menyimulasikan penggunaan produk sebelum produk itu dibangun. Prototipe low-fidelity, seperti sketsa kertas, storyboard, atau wireframe sederhana, murah dan cepat dibuat sehingga cocok untuk menguji ide di tahap awal. Prototipe high-fidelity sudah menyerupai produk akhir dari segi tampilan dan interaksi, sehingga cocok untuk menguji detail desain, tetapi membutuhkan waktu dan biaya lebih besar. Ada juga teknik Wizard of Oz: sistem tampak berjalan otomatis, padahal responsnya diatur oleh manusia di balik layar. Tingkat fidelity dipilih sesuai tujuan pengujian dan tahap desain.",
] as const;

// Pertanyaan pemahaman di Konten 4 (jawaban ada di paragraf 3). 3 pilihan
// berjajar menyamping (error vertikal webcam lebih besar); jawaban benar di
// tengah. Salah -> boleh coba lagi tanpa batas; setiap jawaban dicatat sebagai
// event quiz_answer, dan jawaban percobaan PERTAMA dipakai sebagai tanda membaca.
export const CONTENT_QUIZ = {
  question: "Manakah contoh prototipe low-fidelity?",
  options: [
    { id: "a", text: "Tampilan akhir lengkap dengan warna dan animasi" },
    { id: "b", text: "Sketsa di kertas" },
    { id: "c", text: "Basis data aplikasi" },
  ],
  correct: "b",
} as const;
