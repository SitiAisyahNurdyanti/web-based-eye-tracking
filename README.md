# Web Eye Tracking

Aplikasi web untuk mengumpulkan data kalibrasi eye tracking menggunakan webcam.
Landmark mata, iris, dan pose kepala dideteksi dengan MediaPipe Face Landmarker,
dipasangkan dengan posisi titik target di layar, lalu diekspor sebagai CSV untuk
melatih model estimasi tatapan (gaze).

## Setup di laptop baru (mis. laptop penelitian)

Syarat: **Node.js 20.9 atau lebih baru** (laptop pengembangan memakai Node 22.21,
npm 10.9), Git, Google Chrome, dan koneksi internet (model MediaPipe diunduh saat
halaman dibuka).

```bash
# 1. Ambil kode (pertama kali: git clone <url-repo>, berikutnya cukup pull)
git pull

# 2. Pasang library persis sesuai package-lock.json
npm ci

# 3. Build lalu jalankan versi produksi
npm run build
npm start
```

Buka [http://localhost:3000](http://localhost:3000), lalu pilih jenis kalibrasi.
Browser harus diberi izin akses kamera. Webcam hanya bisa diakses dari
`localhost` atau `https`, jadi website harus dijalankan di laptop yang sama
dengan webcam peserta.

Untuk pengembangan (bukan pengambilan data), pakai `npm run dev`.

### Checklist sebelum setiap sesi

1. Pakai `npm start`, bukan `npm run dev` (mode dev menampilkan tombol "Issue"
   Next.js yang bisa mengganggu peserta).
2. Zoom browser 100% (**Ctrl + 0**).
3. Ukur **lebar layar** laptop yang dipakai (area tampilan, tanpa bingkai) dan
   **jarak mata–layar** (protokol sejak 10 Des 2026: satu rentang **45–60 cm**, peserta duduk
   senyamannya dengan kepala di tengah panduan), lalu isi angka sebenarnya di form. Kolom
   `viewing_distance_condition_cm` berisi `45-60` (data lama: 45/55/65).
4. Pakai ID peserta baru dan unik (mis. `PL01`).
5. Alur: `/calibration-13` → Download CSV → Lanjut ke Test Grid → Download CSV →
   (opsional) Coba Demo Region. Semua langkah harus di **tab yang sama**.

| Halaman | Layout | Titik |
|---|---|---|
| `/calibration` | HV9 | grid 3×3 (10/50/90%) |
| `/calibration-13` | HV13 | grid 3×3 + 4 titik di (30,30), (70,30), (30,70), (70,70) |
| `/test-grid` | TEST12 | **data uji**: grid 4×3, x = 20/40/60/80%, y = 20/50/80% |
| `/gaze-demo` | – | demo region pandangan real-time (tidak merekam data) |

**Test grid** dibuka lewat tombol "Lanjut ke Test Grid" di layar ringkasan
kalibrasi (aktif setelah CSV kalibrasi diunduh). ID partisipan, lebar layar,
jarak duduk, dan `session_id` kalibrasi terbawa lewat URL, lalu dicatat di kolom
`paired_session_id`. File hasilnya `test_TEST12_<sessionId>.csv`. Titik test
tidak sama dengan titik HV9/HV13 mana pun, dan jarak rata-rata ke titik
kalibrasi terdekat sama untuk kedua layout (3,2°), sehingga perbandingan
9 vs 13 titik tidak bias.

Layout HV13 mengikuti pola 13 titik SR Research (Experiment Builder User Manual
v2.3.1, 2020, hlm. 78–79). Titik 1–9 pada HV13 identik dengan HV9 (posisi dan
`point_id`), sehingga model 9 titik bisa dilatih dari rekaman 13 titik dengan
memilih `point_id <= 9`. File CSV diberi nama `calibration_<HV9|HV13>_<sessionId>.csv`
dan memiliki kolom `calibration_layout`.

## Alur kalibrasi

1. **Setup**: isi ID partisipan dan posisikan wajah di dalam area panduan.
2. **Kalibrasi**: layar penuh, titik merah muncul satu per satu (urutan acak).
   Tekan Esc atau pindah tab untuk membatalkan; data sesi yang batal dibuang.
3. **Selesai**: ringkasan per titik ditampilkan, lalu dataset dapat diunduh
   sebagai `calibration_<HV9|HV13>_<sessionId>.csv`.

## Struktur

| Lokasi | Isi |
|---|---|
| `app/calibration/page.tsx`, `app/calibration-13/page.tsx` | Halaman kalibrasi 9 dan 13 titik (hanya memilih layout) |
| `components/CalibrationSession.tsx` | Alur kalibrasi bersama: setup → kalibrasi → selesai |
| `components/WebcamFaceLandmarker.tsx` | Webcam + MediaPipe, menghasilkan data per frame |
| `components/CalibrationDot.tsx` | Titik kalibrasi |
| `components/SessionSummaryCard.tsx` | Ringkasan sesi setelah selesai |
| `hooks/usePointSequence.ts` | Pengatur waktu tampil titik |
| `hooks/useFullscreenGuard.ts` | Pembatalan saat keluar layar penuh / pindah tab |
| `lib/eyetracking/config.ts` | Semua parameter penelitian (titik, durasi, ambang gatekeeper) |
| `lib/eyetracking/gatekeeper.ts` | Validasi frame: posisi wajah, batas frame, kedipan |
| `lib/eyetracking/csv.ts` | Skema kolom dan ekspor CSV |
| `lib/mediapipe/` | Pemuatan model dan indeks landmark mata/iris |
| `lib/gaze/` | Fitur gaze, Ridge linear, region, dan hasil test grid di browser |
| `components/TestRegionResultView.tsx` | Hasil test grid dalam bentuk region |
| `components/GazeRegionDemo.tsx` | Demo region real-time (`/gaze-demo`) |

## Catatan data

- Koordinat landmark mengikuti gambar asli kamera (tidak di-mirror).
  "Left" pada nama konstanta berarti sisi kiri gambar, yaitu **mata kanan
  partisipan** (landmark 33, 133, …, iris 468–472).
- Setiap frame diberi label fase: `pre_onset`, `transition` (< `TRANSITION_MS`
  setelah titik muncul), atau `fixation`. Semua frame disimpan, termasuk yang
  tidak valid; penyaringan dilakukan saat training.
- Label fixation berbasis data (I-DT online kumulatif, `lib/eyetracking/fixation.ts`):
  - `is_fixation`: posisi iris tetap dekat pusat fixation (simpangan per sumbu
    <= `FIXATION.maxDeviationU/V`) selama minimal `FIXATION.minDurationMs`.
  - `fixation_dispersion`: dispersi kelompok fixation yang sedang berjalan.
    Label juga bisa dihitung ulang di notebook dari kolom landmark.
  - `fixation_start_ms`: waktu awal fixation yang sedang berjalan.
  - `fixation_after_onset`: fixation dimulai setelah titik muncul (mata sudah
    berpindah ke titik baru). Rekomendasi seleksi data training:
    `face_valid & phase == "fixation" & fixation_after_onset`.
- Setup fisik `screen_width_cm` dan `viewing_distance_cm` dicatat per sesi untuk
  konversi error ke derajat sudut pandang:
  `deg = 2 * atan((err_px * screen_width_cm / screen_w) / (2 * viewing_distance_cm))`.

## Cek kepala diam sebelum mulai

Di layar setup kalibrasi dan test grid, tombol **Mulai** baru aktif setelah kepala
diam selama 2 detik. "Diam" artinya pitch (menunduk/mendongak) dan yaw (menoleh)
tidak bergeser lebih dari 1 derajat dari median sampel sebelumnya. Kalau bergeser,
hitungan diulang dari nol. Kedip tidak mengulang hitungan, tetapi wajah hilang lebih
dari 0,5 detik mengulang hitungan. Pengaturannya ada di `HEAD_STILL`
(`lib/eyetracking/config.ts`), kodenya `HeadStillMonitor` di
`lib/eyetracking/headPose.ts`.

Ini hanya syarat sebelum mulai. Data, model, dan isi CSV tidak berubah, dan selama
titik tampil tidak ada peringatan.

### Kolom pose kepala di CSV evaluasi

`test-evaluation_*.csv` punya 17 kolom `head_*` di akhir (nilainya sama di semua
baris), dihitung dari frame aturan A, dengan rumus yang sama dengan
`head_pose_degrees()` di `gaze_pipeline.py`:

- `head_n_cal_frames`, `head_n_test_frames`: jumlah frame yang dipakai.
- `head_cal_*_deg`, `head_test_*_deg`: median pitch/yaw/roll saat kalibrasi dan test.
- `head_change_*_deg`: test - kalibrasi (pitch + = lebih menunduk).
- `head_cal_*_sd_deg`, `head_test_*_sd_deg`: SD (seberapa goyang kepala selama sesi).

Kolom kalibrasi kosong jika test grid tidak dibuka di tab yang sama dengan
kalibrasinya. Matriks lengkap per frame tetap ada di CSV mentah (`matrix_0..15`).

## Mode pose (kalibrasi/test dengan kepala diputar)

Di layar setup ada pilihan **Kondisi pose kepala**: Netral, atau satu dari 4 arah
(menunduk, mendongak, menoleh kiri, menoleh kanan) dengan **rentang 5–20 derajat**
(keputusan dosbing 10 Des 2026; sebelumnya level 5/10/15/25). Pengaturan ada di
`POSE_MODE` dan `POSE_DIRECTIONS` (`config.ts`), kodenya `lib/eyetracking/pose.ts`.

1. Jalankan **kalibrasi Netral dulu** untuk peserta itu. Median pitch & yaw-nya jadi
   posisi acuan (disimpan per ID partisipan di tab yang sama).
2. Pilih arah. Diagram menunjukkan posisi kepala sekarang, pita 5–20 derajat, dan garis
   anjuran di tengah (±12,5 derajat, supaya sudut peserta tidak menumpuk di dekat 5).
   Tombol Mulai aktif jika sudut di dalam pita, sumbu lain maksimal 4 derajat dari
   netral, dan kepala diam 2 detik.
3. Selama sesi, muncul peringatan kecil di atas layar jika kepala keluar rentang lebih
   dari 0,5 detik.
4. Setelah sesi, ringkasan menampilkan sudut aktual (median) dan % frame di dalam rentang
   (peringatan jika < 80%).

Tanda: pitch + = menunduk, yaw + = menoleh ke kiri peserta (dicek dari data pilot).
CSV mentah dan evaluasi: `pose_condition` (nama arah, mis. `pitch_down`; data lama
`pitch_down_10`) + `pose_target_pitch_deg`, `pose_target_yaw_deg` (sudut anjuran),
`pose_ref_pitch_deg`, `pose_ref_yaw_deg`, `pose_ref_session_id`, `pose_range_min_deg`,
`pose_range_max_deg`. CSV mentah per frame: `head_pitch_rel_deg`, `head_yaw_rel_deg`
(relatif netral), `pose_axis_deg` (besar putaran ke arah pose), `pose_in_range`.
CSV evaluasi: `pose_actual_axis_deg`, `pose_actual_off_axis_deg`, `pose_in_range_pct`.
Test grid memakai model dari **satu** kalibrasi pasangannya.
Model gabungan (netral + pose) dilatih di notebook. Cek pitch test vs kalibrasi hanya
ditampilkan jika pose keduanya sama.

## One Euro filter (peredam goyangan tebakan)

`GAZE_FILTER` di `config.ts` (1 Hz, beta 1), kodenya `lib/gaze/oneEuro.ts`. Filter berjalan
kausal pada semua frame `face_valid` sesuai urutan waktu, lalu yang dinilai tetap frame
aturan A. Hasil test grid dihitung **tanpa dan dengan** filter dari rekaman yang sama.
Angka utama tetap tanpa filter. Demo region memakai filter untuk titik tebakan.

Kolom tambahan di akhir `test-evaluation_*.csv` (tanpa drift correction):
`precision_rms_s2s_deg`, `filtered_point_hit_pct`, `filtered_frame_hit_pct`,
`filtered_mean_error_deg`, `filtered_precision_rms_s2s_deg` (sama di semua baris), serta
`filtered_gaze_x`, `filtered_gaze_y`, `filtered_frame_hit`, `filtered_frame_error_deg`
(per frame).

## Drift correction (1 titik tengah)

Di `/test-grid`, satu titik di tengah layar (50%, 50%) tampil 3 detik **tepat sebelum**
12 titik test. Pengaturannya ada di `DRIFT` (`lib/eyetracking/config.ts`), kodenya di
`lib/gaze/drift.ts`.

1. Frame yang dipakai: fase `fixation` + `face_valid` (aturan A) **dan**
   `t_in_point_ms >= 1500` (1,5 detik terakhir, saat mata sudah tenang), minimal 30 frame.
   Alasannya: pada sesi uji 1 Des 2026, frame awal titik membuat offset terlalu besar
   dan koreksinya memperburuk error test. Di notebook, pakai filter yang sama.
2. Untuk setiap model: `offset = median(tebakan) - posisi titik`.
3. Offset < 3 derajat: hanya dicatat. Offset 3-5 derajat: `tebakan - offset`.
   Offset > 5 derajat: tidak dikoreksi, dan sesinya ditandai perlu kalibrasi ulang.
4. Titik diulang maksimal satu kali jika frame valid kurang atau offset salah satu
   model > 5 derajat. Percobaan **terakhir** dipakai untuk semua model. Test tetap
   dilanjutkan supaya datanya bisa dipakai untuk menguji batas ini.

Tebakan asli tidak diubah. Hasil dengan dan tanpa koreksi dihitung dari rekaman yang
sama, dan titik tengah tidak ikut dinilai.

- `drift_DRIFT1_<session_id test>.csv`: frame titik tengah dari semua percobaan
  (`point_id = 0`, `point_order` = nomor percobaan). Kolom
  `measured_processed_frame_rate_fps` ikut menghitung jeda antar percobaan, jadi
  jangan dipakai jika ada 2 percobaan.
- CSV evaluasi per model punya kolom tambahan `drift_*` dan `corrected_*` di akhir.
  Kolom lama tetap berisi hasil **tanpa** koreksi.
- `test_TEST12_*.csv` tetap berisi 12 titik. Demo `/gaze-demo` tidak memakai koreksi ini.

## Tampilan region (model di browser)

Tampilan ini hanya untuk umpan balik ke pengguna. **CSV penelitian tidak berubah.**

1. Setelah kalibrasi selesai, fitur dan target frame latih (fase `fixation` +
   `face_valid`, aturan A) disimpan di `sessionStorage` tab tersebut.
2. Setelah test grid selesai, model terpilih (default **SVR** sejak pilot study 2;
   Ridge/MLP bisa dipilih, parameter sama dengan
   `gaze-model/models/pilot_params.json` yang dikunci 15 November 2026)
   dilatih di browser. Lalu ditampilkan:
   - peta tebakan per titik test dalam bentuk region (benar = tebakan di dalam
     kotak seukuran 1 region yang berpusat di target), dan
   - error rata-rata dalam derajat.
3. Tombol **Coba Demo Region** membuka `/gaze-demo`: layar dibagi menjadi
   region, dan region yang sedang dilihat menyala (median tebakan 0,5 detik
   agar tidak berkedip).

Fitur dan model di browser sudah dicek **identik** dengan `gaze_pipeline.py` /
scikit-learn pada data pilot (selisih < 1e-13). Ukuran grid diatur di
`GAZE_REGION` (`lib/eyetracking/config.ts`). Default **4×2** dipilih dari data
pilot (notebook bagian 12).

## Tugas LMS (eye tracking saat navigasi)

Alur: kalibrasi → test grid → unduh data → tombol **Mulai Tugas LMS**
(`/lms?cal=<id kalibrasi>&pid=P01&model=svr`). Model LMS **selalu SVR**
(`LMS_GAZE_MODEL`, dipilih dari pilot study 2: error vs Tobii terkecil di pose
netral), apa pun model yang dipilih di halaman test. Harus di tab yang sama,
karena model dilatih dari data kalibrasi di `sessionStorage`. Tambah `&debug=1`
untuk melihat garis AOI (jangan dipakai saat ambil data).

Daftar tugas dibacakan operator (tidak tampil di layar), sesi mulai di Dashboard:

1. Buka **Jadwal**, cari kapan kuis Interaksi Manusia dan Komputer (IMK).
2. Buka **Courses → IMK → Konten 4**, **baca** materinya, **jawab pertanyaan**
   pilihan ganda di bawahnya, lalu **Unduh materi** (tombol aktif setelah
   jawaban benar; unduhan pura-pura: hanya tanda "berhasil diunduh" + event
   `download`).
3. Buka **Tugas**, cari tugas IMK yang belum dikumpulkan, lalu klik
   **Kumpulkan** (akhir sesi).

Konten LMS memakai mata kuliah asli (masukan dosen, 11 Des 2026), diadaptasi
dari bahan kuliah: A = IMK (target), B = Algoritma dan Pemrograman,
C = Kalkulus 1, D = PPL 1, E = Telematika, F = RPL. Huruf A–F tetap dipakai
sebagai id AOI. Konten 4 = "Arsitektur Informasi dan Prototyping" (3 paragraf
ringkasan + diagram low- vs high-fidelity buatan sendiri). Di bawahnya ada
pertanyaan "Manakah contoh prototipe low-fidelity?" dengan 3 pilihan berjajar
(jawaban benar = b, "Sketsa di kertas"). Pilihan ganda dipakai (klik, bukan
ketik) supaya kepala tidak menunduk ke keyboard. Salah boleh coba lagi; setiap
jawaban dicatat sebagai event `quiz_answer`
(`<pilihan>:<benar|salah>:percobaan_<n>`), dan jawaban percobaan pertama
dipakai sebagai tanda peserta membaca.

Layar penuh wajib; kamera & log tidak restart saat pindah halaman
(`app/lms/layout.tsx`).

Layar selesai LMS punya tombol **Kembali ke kalibrasi** (nonaktif sampai
"Unduh data" diklik). Tombol ini membuka `/calibration-13?pid=<ID>` di tab yang
sama (tanpa reload, log aktivitas tetap ada) dengan ID peserta terisi otomatis,
untuk lanjut ke fase rotasi. Jarak duduk tetap diisi ulang.

AOI ditandai `data-aoi` di halaman (id di `lib/lms/config.ts`):
`global.sidebar`, `dash.summary`, `dash.tasks`, `courses.card_a..f`,
`course.info`, `course.item_1..6`, `content.title`, `content.para_1`,
`content.image`, `content.para_2`, `content.para_3`, `content.quiz`,
`content.quiz_a..c`, `content.download`,
`schedule.item_a..f`, `tasks.item_<id>` (mis. `tasks.item_a3` = target).
Tatapan di luar AOI = `none`.

File yang diunduh di akhir sesi:

| File | Isi |
|---|---|
| `lms_gaze_*.csv` | per frame: waktu (epoch ms), halaman, fitur mata, pose kepala, tebakan gaze (0–1 dan px, sebelum/sesudah One Euro), scroll, AOI, posisi mouse, status layar penuh |
| `lms_events_*.csv` | mulai tugas, masuk halaman, klik (termasuk klik di bagian yang tidak bisa diklik), akhir scroll, keluar layar penuh, pindah tab, jawaban pertanyaan (`quiz_answer`), unduh materi (`download`), Kumpulkan (`task_done`) |
| `lms_aoi_*.csv` | kotak AOI per halaman dalam koordinat dokumen (sidebar: koordinat layar, `fixed_on_screen=1`) |
| `lms_meta_*.json` | peserta, ID kalibrasi, model, ukuran layar, waktu mulai/selesai |

Fitur mata ikut disimpan sehingga tebakan bisa dihitung ulang offline dengan
model lain (bundle JSON dari kalibrasi).

## Log aktivitas live (untuk peneliti)

Semua halaman (kalibrasi, test grid, demo region, LMS) menulis log aktivitas ke
console browser (F12 → Console, cari label `ET`) dan ke panel log:
**Ctrl+Shift+L** atau tombol **Log** di pojok kiri bawah (tombol disembunyikan
saat layar penuh agar tidak mengganggu peserta; Ctrl+Shift+L tetap bisa).
Panel bisa **Unduh** (.txt) dan **Bersihkan**. Isi log: tahap sesi, titik
kalibrasi, kamera & FPS (tiap 5 detik), wajah hilang > 500 ms, pose di luar
rentang, drift check, ringkasan akhir; di LMS juga pindah halaman, klik, scroll,
keluar layar penuh, AOI yang dilihat (>= 200 ms) dan status tiap 5 detik.
Baris log juga dikirim ke `app/api/log` dan dicetak di terminal `npm run dev`/`npm start` (awalan `[ET]`, peringatan berwarna kuning).
Log ini hanya alat pantau; data penelitian tetap dari CSV.
Catatan: saat `npm run dev`, beberapa baris bisa muncul dobel (React Strict Mode).
