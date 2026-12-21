"""
Pemuat data dan statistik untuk dashboard.

Dashboard TIDAK menghitung ulang dari CSV mentah. Semua angka dibaca dari hasil
ekspor notebook `Analisis_Konfigurasi_Kamera_Azmi.ipynb` (bagian 15), sehingga
angka di dashboard selalu sama dengan notebook dan laporan skripsi.

Uji yang dihitung langsung di sini (untuk metrik yang dipilih pengguna) memakai
cara yang sama dengan notebook: Friedman + Kendall's W, Wilcoxon signed-rank +
koreksi Holm + rank-biserial r, dan bootstrap 5000x untuk CI 95%.
"""
from __future__ import annotations

import json
import os
from itertools import combinations
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

HERE = Path(__file__).resolve().parent

# Folder hasil notebook. Urutan pencarian: env var -> dashboard/data -> folder skripsi.
DEFAULT_DIRS = [
    os.environ.get("EYE_DASHBOARD_DATA", ""),
    str(HERE / "data"),
    r"D:\documen azmi\Folder Aifa\skripsi\data\hasil analisis konfigurasi kamera",
]
REQUIRED = ["dashboard_sesi.csv", "dashboard_manifest.json"]

# ------------------------------------------------------------------ konfigurasi
KODE = ["K1", "K2", "K3", "K4", "K5", "K6"]
KAMERA = ["Laptop ASUS", "Brio 100", "Brio 4K"]
RESOLUSI = ["720p", "1080p"]
KONFIG = [f"{k} {r}" for k in KAMERA for r in RESOLUSI]
KODE_OF = dict(zip(KONFIG, KODE))
KONFIG_OF = dict(zip(KODE, KONFIG))
LABEL = {k: f"{KODE_OF[k]} · {k}" for k in KONFIG}

# Warna = identitas kamera (3 slot pertama palet kategorikal, lolos uji CVD semua pasangan).
# 1080p = warna penuh, 720p = warna yang sama dengan arsiran (tekstur), jadi resolusi
# tidak dibedakan oleh warna saja.
CAM_COLOR = {"Laptop ASUS": "#00b894", "Brio 100": "#257de0", "Brio 4K": "#f47230"}
RES_PATTERN = {"720p": "/", "1080p": ""}

METRIK = {
    "MAngE_deg": dict(nama="Mean Angular Error", satuan="°", singkat="MAngE (°)", nd=2, lebih_kecil=True,
                      utama=True,
                      arti="Rata-rata sudut antara arah pandang hasil webcam dan arah pandang Tobii. "
                           "Tidak bergantung pada jarak duduk, jadi adil dibandingkan antarpeserta."),
    "MEE_px": dict(nama="Mean Euclidean Error", satuan="px", singkat="MEE (px)", nd=1, lebih_kecil=True,
                   arti="Rata-rata jarak lurus (piksel) titik prediksi ke titik Tobii di layar. "
                        "Mudah dibayangkan, tetapi nilainya ikut dipengaruhi jarak duduk."),
    "MAE_X_px": dict(nama="MAE horizontal", satuan="px", singkat="MAE X (px)", nd=1, lebih_kecil=True,
                     arti="Rata-rata selisih mutlak arah kiri–kanan."),
    "MAE_Y_px": dict(nama="MAE vertikal", satuan="px", singkat="MAE Y (px)", nd=1, lebih_kecil=True,
                     arti="Rata-rata selisih mutlak arah atas–bawah."),
    "RMSE_X_px": dict(nama="RMSE horizontal", satuan="px", singkat="RMSE X (px)", nd=1, lebih_kecil=True,
                      arti="Seperti MAE X, tetapi error besar diberi bobot lebih (peka terhadap lonjakan)."),
    "RMSE_Y_px": dict(nama="RMSE vertikal", satuan="px", singkat="RMSE Y (px)", nd=1, lebih_kecil=True,
                      arti="Seperti MAE Y, tetapi error besar diberi bobot lebih (peka terhadap lonjakan)."),
    "coverage_pct": dict(nama="Coverage", satuan="%", singkat="Coverage (%)", nd=1, lebih_kecil=False,
                         arti="Persentase frame test yang wajahnya terdeteksi, jadi bisa diprediksi."),
}


def find_data_dir(user_dir: str | None = None) -> Path | None:
    for d in [user_dir, *DEFAULT_DIRS]:
        if d and all((Path(d) / f).exists() for f in REQUIRED):
            return Path(d)
    return None


def _csv(root: Path, name: str, **kw) -> pd.DataFrame:
    p = root / name
    return pd.read_csv(p, encoding="utf-8-sig", **kw) if p.exists() else pd.DataFrame()


def load_all(root: Path) -> dict:
    sesi = _csv(root, "dashboard_sesi.csv")
    sesi["konfigurasi"] = pd.Categorical(sesi["konfigurasi"], KONFIG, ordered=True)
    sesi["kamera"] = pd.Categorical(sesi["kamera"], KAMERA, ordered=True)
    sesi["resolusi"] = pd.Categorical(sesi["resolusi"], RESOLUSI, ordered=True)
    out = {
        "manifest": json.loads((root / "dashboard_manifest.json").read_text(encoding="utf-8")),
        "sesi": sesi,
        "titik": _csv(root, "08_error_per_titik.csv"),
        "pembersihan": _csv(root, "02_ringkasan_pembersihan.csv"),
        "audit": _csv(root, "01_audit_file.csv"),
        "akuisisi": _csv(root, "03_verifikasi_akuisisi.csv"),
        "tobii": _csv(root, "04_tobii_rekaman.csv"),
        "sinkron": _csv(root, "05_sinkronisasi.csv"),
        "deskriptif": _csv(root, "07_deskriptif_semua_metrik.csv"),
        "karakter": _csv(root, "07c_karakter_error.csv"),
        "normalitas": _csv(root, "09_uji_normalitas.csv"),
        "rm1_friedman": _csv(root, "10a_rm1_friedman.csv"),
        "rm1_wilcoxon": _csv(root, "10b_rm1_wilcoxon.csv"),
        "rm2": _csv(root, "11_rm2_resolusi.csv"),
        "art": _csv(root, "12_art_anova.csv"),
        "rmanova_log": _csv(root, "12b_rmanova_log.csv"),
        "semua_metrik": _csv(root, "13_uji_semua_metrik.csv"),
        "pengganggu": _csv(root, "14_faktor_pengganggu.csv"),
        "urutan": _csv(root, "14a_urutan_perekaman.csv"),
        "efek_urutan": _csv(root, "14b_efek_urutan.csv"),
        "sensitivitas": _csv(root, "15_sensitivitas.csv"),
        "peringkat": _csv(root, "16_peringkat_konfigurasi.csv", index_col=0),
        "vs_terbaik": _csv(root, "16b_uji_vs_terbaik.csv"),
        "gambar": root / "gambar",
        "root": root,
    }
    return out


def load_frames(root: Path) -> pd.DataFrame:
    p = root / "dashboard_frame.csv.gz"
    return pd.read_csv(p) if p.exists() else pd.DataFrame()


# ------------------------------------------------------------------ statistik
def pivot(sesi: pd.DataFrame, metrik: str, cols=None) -> pd.DataFrame:
    """Baris = peserta, kolom = konfigurasi (hanya peserta lengkap)."""
    pv = sesi.pivot_table(index="participant", columns="konfigurasi", values=metrik, observed=True)
    pv = pv[[c for c in (cols or KONFIG) if c in pv.columns]]
    return pv.dropna()


def bootstrap_ci(x, n_boot=5000, seed=0, alpha=0.05):
    x = np.asarray(x, float)
    x = x[np.isfinite(x)]
    if len(x) < 2:
        return np.nan, np.nan
    rng = np.random.default_rng(seed)
    m = rng.choice(x, (n_boot, len(x))).mean(axis=1)
    lo, hi = np.percentile(m, [100 * alpha / 2, 100 * (1 - alpha / 2)])
    return float(lo), float(hi)


def describe(sesi: pd.DataFrame, metrik: str) -> pd.DataFrame:
    rows = []
    for k in KONFIG:
        x = sesi.loc[sesi["konfigurasi"] == k, metrik].dropna().to_numpy()
        lo, hi = bootstrap_ci(x)
        q1, q3 = np.percentile(x, [25, 75]) if len(x) else (np.nan, np.nan)
        rows.append(dict(konfigurasi=k, kode=KODE_OF[k], kamera=k.rsplit(" ", 1)[0], resolusi=k.rsplit(" ", 1)[1],
                         n=len(x), mean=x.mean(), sd=x.std(ddof=1), median=np.median(x), q1=q1, q3=q3,
                         ci_lo=lo, ci_hi=hi, min=x.min(), max=x.max()))
    return pd.DataFrame(rows)


def friedman(pv: pd.DataFrame) -> dict:
    n, k = pv.shape
    chi2, p = stats.friedmanchisquare(*[pv[c] for c in pv.columns])
    return dict(chi2=float(chi2), df=k - 1, p=float(p), n=n, W=float(chi2 / (n * (k - 1))))


def holm(pvals) -> np.ndarray:
    p = np.asarray(pvals, float)
    order = np.argsort(p)
    adj = np.empty_like(p)
    running = 0.0
    for rank, i in enumerate(order):
        running = max(running, (len(p) - rank) * p[i])
        adj[i] = min(1.0, running)
    return adj


def wilcoxon_pair(a, b) -> dict:
    """Wilcoxon signed-rank untuk d = a − b, rank-biserial r (negatif = a lebih kecil)."""
    d = np.asarray(a, float) - np.asarray(b, float)
    d = d[np.isfinite(d)]
    res = stats.wilcoxon(d)
    nz = d[d != 0]
    ranks = stats.rankdata(np.abs(nz))
    wp, wm = ranks[nz > 0].sum(), ranks[nz < 0].sum()
    lo, hi = bootstrap_ci(d)
    return dict(selisih=float(d.mean()), selisih_median=float(np.median(d)), ci_lo=lo, ci_hi=hi,
                W=float(res.statistic), p=float(res.pvalue), r=float((wp - wm) / (wp + wm)) if wp + wm else 0.0,
                a_lebih_kecil=int((d < 0).sum()), n=len(d))


def pairwise(pv: pd.DataFrame, pairs) -> pd.DataFrame:
    rows = [dict(A=a, B=b, **wilcoxon_pair(pv[a], pv[b])) for a, b in pairs]
    df = pd.DataFrame(rows)
    if len(df):
        df["p_holm"] = holm(df["p"])
        df["signifikan"] = df["p_holm"] < 0.05
    return df


def all_pairs(pv: pd.DataFrame) -> pd.DataFrame:
    return pairwise(pv, list(combinations(pv.columns, 2)))


def shapiro_all(sesi: pd.DataFrame, metrik: str) -> pd.DataFrame:
    rows = []
    for k in KONFIG:
        x = sesi.loc[sesi["konfigurasi"] == k, metrik].dropna()
        w, p = stats.shapiro(x)
        rows.append(dict(konfigurasi=LABEL[k], W=w, p=p, normal=p >= 0.05))
    return pd.DataFrame(rows)


def per_point_summary(titik: pd.DataFrame) -> pd.DataFrame:
    t = titik.copy()
    t["tx"], t["ty"] = t["target_x"].round(2), t["target_y"].round(2)
    return (t.groupby(["konfigurasi", "point_id"])
            .agg(target_x=("tx", "first"), target_y=("ty", "first"),
                 ref_x=("ref_x", "mean"), ref_y=("ref_y", "mean"),
                 svr_x=("svr_x", "mean"), svr_y=("svr_y", "mean"),
                 MAngE_deg=("MAngE_deg", "mean"), sd=("MAngE_deg", "std"), n=("participant", "nunique"))
            .reset_index())


# ------------------------------------------------------------------ format angka (gaya Indonesia)
def fmt(v, nd=2) -> str:
    if v is None or (isinstance(v, float) and not np.isfinite(v)):
        return "–"
    return f"{v:,.{nd}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def fmt_p(p) -> str:
    if p is None or not np.isfinite(p):
        return "–"
    return "< 0,001" if p < 0.001 else fmt(p, 3)
