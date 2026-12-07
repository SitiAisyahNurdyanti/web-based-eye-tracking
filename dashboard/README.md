# Dashboard Evaluasi Webcam vs Tobii

Dashboard Streamlit untuk membandingkan keluaran web eye tracking (Ridge, SVR, MLP)
dengan Tobii Pro Spark sebagai ground truth, termasuk rekomendasi konfigurasi
(resolusi × jarak) untuk setiap kamera.

## Menjalankan

Dari folder repo (Python 3.10+):

```bash
pip install -r dashboard/requirements.txt
streamlit run dashboard/app.py
```

Dashboard terbuka di browser (http://localhost:8501).

## Data

Taruh file berikut di `dashboard/data/` (boleh dalam subfolder per peserta), atau
isi path folder lain di sidebar:

| File | Asal |
|---|---|
| `calibration_*.csv` | website, setelah kalibrasi |
| `test_*.csv` | website, setelah test grid |
| `test-evaluation_*_ridge.csv`, `_svr.csv`, `_mlp.csv` | website, setelah test grid |
| `*.tsv` | Tobii Pro Lab → Analyze → Data Export: Select all, format TSV, Times of Interest "Recording gaze data" dicentang |

- Rekaman Tobii dipasangkan dengan sesi website **otomatis berdasarkan waktu**, jadi
  Pro Lab harus merekam selama test grid berjalan. Satu TSV boleh berisi banyak rekaman.
- Isi pilihan **kamera** dan **jarak** di halaman setup website sebelum kalibrasi.
  Dashboard mengelompokkan sesi memakai kolom `camera_type`,
  `track_settings_video_w/h`, dan `viewing_distance_condition_cm`.
- Isi folder `data/` tidak ikut di-commit (lihat `.gitignore`), karena berisi data peserta.

## Isi dashboard

| Tab | Isi |
|---|---|
| Rekomendasi per kamera | Konfigurasi terbaik per kamera, grafik per resolusi × jarak, uji statistik |
| Semua sesi | Tabel metrik per sesi (unduh CSV) |
| Detail sesi | Error ketiga model, sebaran per titik, gaze per waktu, sinkronisasi |
| Cara pakai | Ringkasan cara hitung |

Pilihan di sidebar: model, keluaran (mentah atau setelah 1-Euro), acuan error
(Tobii atau target), dan jarak untuk menghitung derajat (terukur Tobii atau dicatat website).

## Cara hitung (singkat)

1. Gaze Tobii diinterpolasi ke timestamp setiap frame webcam (celah maks. 70 ms).
2. Selisih waktu webcam–Tobii dicari dengan cross-correlation (−500…+500 ms), lalu dikoreksi.
3. Frame yang dinilai: ≥ 500 ms setelah titik muncul dan wajah valid.
4. Metrik: error sudut (°, utama), MEE (cm), MAE/RMSE x dan y (cm), coverage (%),
   serta Tobii vs target sebagai akurasi acuan.
5. Rekomendasi: error terkecil; jika ≥ 3 peserta, konfigurasi yang tidak berbeda
   signifikan (Friedman, Wilcoxon + Holm) dianggap setara, lalu dipilih coverage
   tertinggi, kemudian resolusi paling ringan.

## Folder `engine/`

`gaze_pipeline.py` dan `pilot_params.json` adalah **salinan** dari folder `gaze-model`
(ekstraksi fitur, model, parameter terkunci, rumus error sudut). Jika file aslinya
diubah, salin ulang ke sini supaya hasil dashboard tetap sama dengan notebook.
