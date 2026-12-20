# Dashboard Perbandingan Konfigurasi Kamera (Riset 2)

Dashboard Streamlit untuk melihat hasil perbandingan 6 konfigurasi kamera
(Laptop, Logitech Brio 100, Logitech Brio 4K × 720p/1080p) pada web-based eye tracking,
dengan Tobii Pro Spark sebagai ground truth dan model SVR personal.

## Menjalankan

```bash
pip install -r dashboard/requirements.txt
cd dashboard
streamlit run app.py
```

Dashboard terbuka di http://localhost:8501. Menjalankan dari folder `dashboard/`
membuat tema di `.streamlit/config.toml` ikut terbaca.

## Data

Dashboard **tidak menghitung ulang dari CSV mentah**. Semua angka dibaca dari hasil
ekspor notebook `Analisis_Konfigurasi_Kamera_Azmi.ipynb` (bagian 15), jadi angka di
dashboard, notebook, dan laporan selalu sama.

Folder data dicari berurutan:

1. path yang diisi di sidebar (**Sumber data**),
2. environment variable `EYE_DASHBOARD_DATA`,
3. `dashboard/data/` (tidak ikut di-commit),
4. `D:\documen azmi\Folder Aifa\skripsi\data\hasil analisis konfigurasi kamera`.

File wajib: `dashboard_sesi.csv` dan `dashboard_manifest.json`. File lain yang dipakai:
`dashboard_frame.csv.gz`, `08_error_per_titik.csv`, dan tabel `01_`–`16b_`.
Jika notebook dijalankan ulang, klik **Muat ulang data** di sidebar.

## Halaman

| Halaman | Isi |
|---|---|
| Ringkasan | Konfigurasi terbaik, grafik MAngE 6 konfigurasi, rangkuman jawaban RM1–RM3 |
| Bandingkan konfigurasi | Mode **Antar-kamera (RM1)**, **Antar-resolusi (RM2)**, atau **Pilih sendiri** (kamera, resolusi, peserta); kotak kesimpulan otomatis, grafik, dan uji statistik |
| Per peserta | Heatmap peserta × konfigurasi, konfigurasi terbaik per orang, detail satu peserta, gaze per frame |
| Validitas & metode | Kewajaran perbandingan (resolusi/FPS, akurasi Tobii, kebersihan data, urutan), sensitivitas, metrik dan uji |

Detail teknis lain (audit file, sinkronisasi, faktor pengganggu, peta error per titik) ada di notebook.

Uji yang dihitung langsung di dashboard (Friedman, Wilcoxon + Holm, bootstrap CI
dengan seed yang sama) memberi angka yang identik dengan notebook. ART ANOVA dibaca
dari tabel notebook.

## Folder `engine/`

`gaze_pipeline.py` dan `pilot_params.json` dipakai oleh notebook (ekstraksi fitur,
model, parameter terkunci, rumus error sudut). Dashboard sendiri tidak memakainya.
