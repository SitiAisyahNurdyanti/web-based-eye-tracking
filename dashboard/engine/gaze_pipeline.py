"""
gaze_pipeline.py
================
Satu sumber kode untuk: (1) ekstraksi fitur, (2) training ketiga model regresi,
(3) evaluasi, dan (4) ekspor model ke JSON yang dibaca website.

Dipakai oleh:
  - gaze_model_development.ipynb  (pilot study / eksplorasi)
  - train_server.py               (training otomatis setelah kalibrasi di website)

PENTING: rumus fitur di sini HARUS identik dengan lib/gaze/features.ts di website.
Jika salah satu diubah, ubah juga yang lain lalu jalankan uji paritas.
"""

from __future__ import annotations

import io
import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.multioutput import MultiOutputRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.svm import SVR

BUNDLE_VERSION = 1

# ============================================================
# 1. DEFINISI LANDMARK
# ============================================================
# Penamaan memakai SISI PARTISIPAN (subjek), bukan sisi gambar:
#   R = mata kanan partisipan  -> tampak di sisi KIRI gambar kamera
#   L = mata kiri  partisipan  -> tampak di sisi KANAN gambar kamera
# inner = sudut mata dekat hidung, outer = sudut mata dekat telinga.
EYES = {
    "R": {"inner": 133, "outer": 33, "iris": 468, "openness_col": "left_eye_openness"},
    "L": {"inner": 362, "outer": 263, "iris": 473, "openness_col": "right_eye_openness"},
}

FEATURE_NAMES = ["x_norm_R", "y_norm_R", "x_norm_L", "y_norm_L", "open_R", "open_L"]
TARGET_NAMES = ["target_x", "target_y"]
MODEL_NAMES = ["ridge", "svr", "mlp"]

# Hiperparameter bawaan. Ditimpa oleh models/pilot_params.json
# (dihasilkan notebook setelah pilot study) jika file itu ada.
# Nilai di bawah = hasil pilot awal (P02 & p01, notebook bagian 8).
DEFAULT_PARAMS = {
    "ridge": {"degree": 2, "alpha": 100.0},
    "svr": {"C": 0.3, "epsilon": 0.02, "gamma": 0.005},
    "mlp": {"hidden_layer_sizes": [16, 8], "alpha": 1.0, "activation": "tanh"},
}


# ============================================================
# 2. MEMBACA DATA KALIBRASI
# ============================================================
def load_calibration(source) -> pd.DataFrame:
    """source: path file, atau string isi CSV."""
    if isinstance(source, str) and "\n" in source:
        return pd.read_csv(io.StringIO(source))
    return pd.read_csv(source)


def as_bool(s: pd.Series) -> pd.Series:
    """Kolom boolean dari CSV ("true"/"false") -> bool, aman untuk tipe apa pun."""
    if s.dtype == bool:
        return s
    return s.astype(str).str.strip().str.lower().isin(["true", "1"])


def select_training_rows(df: pd.DataFrame, use_fixation: bool = False,
                         point_ids=None) -> pd.DataFrame:
    """
    Aturan A (default, sama seperti pilot awal):
        fase fixation (>= TRANSITION_MS) & lolos Gatekeeper (face_valid).
    Aturan B (use_fixation=True):
        aturan A & fixation_after_onset (mata diam DAN diamnya dimulai
        setelah titik muncul). Jika kolom belum ada (CSV lama), label
        dihitung dengan add_fixation_labels().
    point_ids: jika diisi, hanya titik-titik ini (mis. range(1, 10) untuk
        model "9 titik" dari rekaman HV13).
    """
    if use_fixation and "fixation_after_onset" not in df.columns:
        df = add_fixation_labels(df)
    mask = (df["phase"] == "fixation") & as_bool(df["face_valid"])
    if use_fixation:
        mask &= as_bool(df["fixation_after_onset"])
    if point_ids is not None:
        mask &= df["point_id"].isin(list(point_ids))
    return df.loc[mask].reset_index(drop=True)


# ============================================================
# 3. ALIGNMENT: MATRIKS ROTASI KEPALA
# ============================================================
def rotation_matrices(df: pd.DataFrame) -> np.ndarray:
    """
    facialTransformationMatrix disimpan column-major (matrix_0..15).
    reshape(4,4) membaca per baris, jadi perlu transpose agar kembali ke
    bentuk matematis. Ambil 3x3 kiri atas = matriks rotasi R.
    Hasil: array (n, 3, 3).
    """
    m = df[[f"matrix_{i}" for i in range(16)]].to_numpy(dtype=float)
    return m.reshape(-1, 4, 4).transpose(0, 2, 1)[:, :3, :3]


def head_pose_degrees(R: np.ndarray) -> pd.DataFrame:
    """Sudut yaw/pitch/roll (derajat) dari matriks rotasi, untuk analisis."""
    yaw = np.degrees(np.arctan2(-R[:, 2, 0], np.hypot(R[:, 2, 1], R[:, 2, 2])))
    pitch = np.degrees(np.arctan2(R[:, 2, 1], R[:, 2, 2]))
    roll = np.degrees(np.arctan2(R[:, 1, 0], R[:, 0, 0]))
    return pd.DataFrame({"yaw": yaw, "pitch": pitch, "roll": roll})


def landmark_xyz(df: pd.DataFrame, kind: str, index: int) -> np.ndarray:
    """
    Koordinat 3D landmark dalam PIKSEL, pada sumbu yang sama dengan matriks
    rotasi MediaPipe (x ke kanan, y ke ATAS, z ke ARAH kamera):
        X =  x * W
        Y = -y * H        (gambar: y ke bawah -> dibalik)
        Z = -z * W        (MediaPipe: z kecil = dekat kamera -> dibalik)
    Skala z MediaPipe kira-kira sama dengan skala x, maka dikali W.
    """
    W = df["video_w"].to_numpy(dtype=float)
    H = df["video_h"].to_numpy(dtype=float)
    x = df[f"{kind}_{index}_x"].to_numpy(dtype=float)
    y = df[f"{kind}_{index}_y"].to_numpy(dtype=float)
    z = df[f"{kind}_{index}_z"].to_numpy(dtype=float)
    return np.stack([x * W, -y * H, -z * W], axis=1)


def derotate(v: np.ndarray, R: np.ndarray) -> np.ndarray:
    """v_kepala = R^T · v_kamera  (menghapus rotasi kepala dari vektor v)."""
    return np.einsum("nji,nj->ni", R, v)


# ============================================================
# 4. FITUR
# ============================================================
def relative_vectors(df: pd.DataFrame, align: bool = True) -> dict:
    """
    LANGKAH 1 - Relative feature  (I - C):
      d_iris  = iris - sudut_dalam            "seberapa jauh iris dari sudut dalam"
      d_outer = sudut_luar - sudut_dalam      "panjang mata" (untuk normalisasi)
    Keduanya dalam piksel, setelah alignment (jika align=True).
    """
    R = rotation_matrices(df) if align else None
    out = {}
    for eye, ids in EYES.items():
        inner = landmark_xyz(df, "eye", ids["inner"])
        outer = landmark_xyz(df, "eye", ids["outer"])
        iris = landmark_xyz(df, "iris", ids["iris"])
        d_iris = iris - inner
        d_outer = outer - inner
        if align:
            d_iris = derotate(d_iris, R)
            d_outer = derotate(d_outer, R)
        out[eye] = {"d_iris": d_iris, "d_outer": d_outer}
    return out


def extract_features(df: pd.DataFrame, align: bool = True) -> pd.DataFrame:
    """
    LANGKAH 2 - Normalisasi:
      x_norm = (x_iris - x_inner) / (x_outer - x_inner)
             = 0 saat iris di sudut dalam, 1 saat iris di sudut luar
      y_norm = posisi vertikal iris terhadap garis tengah kedua sudut mata,
               dibagi lebar mata yang sama. Positif = iris lebih ke BAWAH.
    Ditambah bukaan mata (open_R, open_L) yang membawa informasi arah vertikal
    (kelopak ikut turun saat melihat ke bawah).
    """
    vec = relative_vectors(df, align=align)
    feats = {}
    for eye in ("R", "L"):
        d_iris = vec[eye]["d_iris"]
        d_outer = vec[eye]["d_outer"]
        width_x = d_outer[:, 0]
        mid_y = 0.5 * d_outer[:, 1]
        feats[f"x_norm_{eye}"] = d_iris[:, 0] / width_x
        feats[f"y_norm_{eye}"] = -(d_iris[:, 1] - mid_y) / np.abs(width_x)
    feats["open_R"] = df[EYES["R"]["openness_col"]].to_numpy(dtype=float)
    feats["open_L"] = df[EYES["L"]["openness_col"]].to_numpy(dtype=float)
    return pd.DataFrame(feats)[FEATURE_NAMES]


def screen_size(df: pd.DataFrame) -> tuple[float, float]:
    return float(df["screen_w"].iloc[0]), float(df["screen_h"].iloc[0])


# ============================================================
# 5. MODEL
# ============================================================
def make_ridge(degree: int = 2, alpha: float = 1.0) -> Pipeline:
    """Polynomial orde 2 (persamaan 3.1-3.2) + regularisasi L2 (persamaan 3.3)."""
    return Pipeline([
        ("poly", PolynomialFeatures(degree=degree, include_bias=False)),
        ("scaler", StandardScaler()),
        ("ridge", Ridge(alpha=alpha)),
    ])


def make_svr(C: float = 10.0, epsilon: float = 0.01, gamma="scale") -> Pipeline:
    """SVR kernel RBF. SVR hanya punya satu output, jadi X dan Y dilatih terpisah."""
    return Pipeline([
        ("scaler", StandardScaler()),
        ("svr", MultiOutputRegressor(SVR(kernel="rbf", C=C, epsilon=epsilon, gamma=gamma))),
    ])


def make_mlp(hidden_layer_sizes=(16,), alpha: float = 1.0, activation: str = "tanh",
             random_state: int = 0) -> Pipeline:
    """MLP kecil + regularisasi L2 (alpha). Solver L-BFGS cocok untuk data kecil."""
    return Pipeline([
        ("scaler", StandardScaler()),
        ("mlp", MLPRegressor(
            hidden_layer_sizes=tuple(hidden_layer_sizes),
            alpha=alpha,
            activation=activation,
            solver="lbfgs",
            max_iter=5000,
            random_state=random_state,
        )),
    ])


MODEL_FACTORIES: dict[str, Callable[..., Pipeline]] = {
    "ridge": make_ridge,
    "svr": make_svr,
    "mlp": make_mlp,
}


def load_params(path=None) -> dict:
    params = json.loads(json.dumps(DEFAULT_PARAMS))
    if path is not None:
        try:
            with open(path, encoding="utf-8") as f:
                saved = json.load(f)
            for k in MODEL_NAMES:
                if k in saved:
                    params[k].update(saved[k])
        except FileNotFoundError:
            pass
    return params


def build_model(name: str, params: dict) -> Pipeline:
    return MODEL_FACTORIES[name](**params[name])


# ============================================================
# 6. EVALUASI
# ============================================================
def leave_one_point_out_predict(make: Callable[[], Pipeline], X: np.ndarray,
                                Y: np.ndarray, groups: np.ndarray) -> np.ndarray:
    """Latih tanpa satu titik, prediksi titik itu. Ulangi untuk semua titik."""
    pred = np.zeros_like(Y, dtype=float)
    for g in np.unique(groups):
        test = groups == g
        model = make().fit(X[~test], Y[~test])
        pred[test] = model.predict(X[test])
    return pred


def temporal_split_mask(df: pd.DataFrame, train_fraction: float = 0.6) -> np.ndarray:
    """True = data training: 60% awal fase fixation di SETIAP titik."""
    rank = df.groupby("point_id")["t_in_point_ms"].rank(pct=True)
    return (rank <= train_fraction).to_numpy()


def regression_metrics(Y: np.ndarray, P: np.ndarray, screen_w: float, screen_h: float,
                       setup: dict | None = None) -> dict:
    """
    MAE, RMSE, R² per sumbu (satuan 0-1 dan piksel) + error Euclidean (piksel).
    Jika `setup` (dari physical_setup) diisi, ditambah error dalam derajat.
    """
    err = P - Y
    scale = np.array([screen_w, screen_h])
    out = {}
    for i, axis in enumerate(["x", "y"]):
        e = err[:, i]
        ss_res = float(np.sum(e ** 2))
        ss_tot = float(np.sum((Y[:, i] - Y[:, i].mean()) ** 2))
        out[f"mae_{axis}"] = float(np.mean(np.abs(e)))
        out[f"rmse_{axis}"] = float(np.sqrt(np.mean(e ** 2)))
        out[f"r2_{axis}"] = 1.0 - ss_res / ss_tot if ss_tot > 0 else float("nan")
        out[f"mae_{axis}_px"] = out[f"mae_{axis}"] * scale[i]
        out[f"rmse_{axis}_px"] = out[f"rmse_{axis}"] * scale[i]
    eucl = np.hypot(err[:, 0] * screen_w, err[:, 1] * screen_h)
    out["euclid_mean_px"] = float(eucl.mean())
    out["euclid_median_px"] = float(np.median(eucl))
    out["euclid_p95_px"] = float(np.percentile(eucl, 95))
    if setup is not None:
        deg = angular_error_deg(Y, P, setup)
        out["euclid_mean_deg"] = float(np.mean(deg))
        out["euclid_median_deg"] = float(np.median(deg))
        out["euclid_p95_deg"] = float(np.percentile(deg, 95))
    return out


def euclid_px_scorer(screen_w: float, screen_h: float):
    """Scorer untuk GridSearchCV: negatif rata-rata error Euclidean (piksel)."""
    def score(estimator, X, Y):
        P = estimator.predict(X)
        return -float(np.mean(np.hypot((P[:, 0] - Y[:, 0]) * screen_w,
                                       (P[:, 1] - Y[:, 1]) * screen_h)))
    return score


def visual_angle_deg(error_px: np.ndarray, screen_w_px: float, screen_width_cm: float,
                     distance_cm: float) -> np.ndarray:
    """Error piksel -> derajat sudut pandang. Isi ukuran layar & jarak duduk yang diukur."""
    error_cm = np.asarray(error_px) * (screen_width_cm / screen_w_px)
    return np.degrees(2 * np.arctan(error_cm / (2 * distance_cm)))


def leave_one_point_out_masked(make: Callable[[], Pipeline], X: np.ndarray, Y: np.ndarray,
                               groups: np.ndarray, train_mask: np.ndarray,
                               test_mask: np.ndarray) -> np.ndarray:
    """
    LOPO dengan data latih dan data uji yang dipilih terpisah.
    Dipakai untuk ablation: aturan seleksi hanya diterapkan pada data LATIH,
    sedangkan data UJI sama untuk semua aturan, sehingga perbandingannya adil.
    Baris yang tidak diuji bernilai NaN.
    """
    pred = np.full(Y.shape, np.nan, dtype=float)
    for g in np.unique(groups[test_mask]):
        tr = train_mask & (groups != g)
        te = test_mask & (groups == g)
        model = make().fit(X[tr], Y[tr])
        pred[te] = model.predict(X[te])
    return pred


# ============================================================
# 6b. SETUP FISIK & ERROR DALAM DERAJAT
# ============================================================
# Nilai cadangan untuk CSV lama yang belum mencatat setup fisik
# (laptop penelitian 14", lebar layar 35 cm; protokol jarak 60 cm).
DEFAULT_SCREEN_WIDTH_CM = 35.0
DEFAULT_VIEWING_DISTANCE_CM = 60.0


def physical_setup(df: pd.DataFrame, default_width_cm: float = DEFAULT_SCREEN_WIDTH_CM,
                   default_distance_cm: float = DEFAULT_VIEWING_DISTANCE_CM) -> dict:
    """
    Lebar/tinggi layar (cm) dan jarak mata-layar (cm) untuk satu sesi.
    Diambil dari kolom CSV jika ada; jika tidak, memakai nilai cadangan
    dan ditandai "asumsi" (harus disebut sebagai keterbatasan).
    Tinggi layar dihitung dari rasio layar (screen_h / screen_w).
    """
    def pick(col: str, default: float):
        if col in df.columns:
            v = pd.to_numeric(df[col], errors="coerce").iloc[0]
            if np.isfinite(v):
                return float(v), "csv"
        return float(default), "asumsi"

    width_cm, width_src = pick("screen_width_cm", default_width_cm)
    distance_cm, distance_src = pick("viewing_distance_cm", default_distance_cm)
    sw, sh = screen_size(df)
    return {
        "width_cm": width_cm,
        "height_cm": width_cm * sh / sw,
        "distance_cm": distance_cm,
        "width_source": width_src,
        "distance_source": distance_src,
    }


def angular_error_deg(Y: np.ndarray, P: np.ndarray, setup: dict) -> np.ndarray:
    """
    Error dalam derajat sudut pandang: sudut antara arah mata->target dan
    mata->prediksi. Mata diasumsikan tepat di depan pusat layar pada jarak
    `distance_cm`. Lebih tepat daripada rumus 2*atan(e/2D) untuk titik di
    pinggir layar. Y, P dalam satuan 0-1 layar (x, y).
    """
    def to_vec(A):
        A = np.asarray(A, dtype=float)
        x = (A[:, 0] - 0.5) * setup["width_cm"]
        y = (A[:, 1] - 0.5) * setup["height_cm"]
        z = np.full(len(A), setup["distance_cm"])
        return np.stack([x, y, z], axis=1)

    a, b = to_vec(Y), to_vec(P)
    cos = np.sum(a * b, axis=1) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1))
    return np.degrees(np.arccos(np.clip(cos, -1.0, 1.0)))


# ============================================================
# 6c. LAYOUT KALIBRASI (HV9 / HV13)
# ============================================================
LAYOUT_N_POINTS = {"HV9": 9, "HV13": 13}


def calibration_layout(df: pd.DataFrame) -> str:
    """Nama layout dari kolom CSV; CSV lama (tanpa kolom) ditebak dari jumlah titik."""
    if "calibration_layout" in df.columns:
        return str(df["calibration_layout"].iloc[0])
    n = df["point_id"].nunique()
    return {9: "HV9", 13: "HV13"}.get(n, f"{n} titik")


def check_targets(df: pd.DataFrame) -> dict:
    """Target valid jika jumlah titik sesuai layout dan semua posisinya berbeda."""
    layout = calibration_layout(df)
    pos = df.groupby("point_id")[TARGET_NAMES].first()
    expected = LAYOUT_N_POINTS.get(layout)
    ok = expected is not None and len(pos) == expected and len(pos.drop_duplicates()) == expected
    return {"layout": layout, "n_points": int(len(pos)), "targets_ok": bool(ok)}


# ============================================================
# 6d. LABEL FIXATION (I-DT) - port dari website
# ============================================================
# HARUS identik dengan web-eye-tracking/lib/eyetracking/fixation.ts dan
# FIXATION di web-eye-tracking/lib/eyetracking/config.ts.
FIXATION_PARAMS = {
    "min_duration_ms": 150,
    "max_dev_u": 0.010,
    "max_dev_v": 0.008,
    "max_gap_ms": 100,
}

# (sudut kiri gambar, sudut kanan gambar, pusat iris) untuk kedua mata.
# Urutan kiri->kanan gambar membuat iris kedua mata bergerak searah,
# sehingga aman dirata-rata (berbeda dengan fitur inner/outer model).
FIXATION_EYES = [(33, 133, 468), (362, 263, 473)]


def iris_uv(df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Posisi iris relatif garis sudut mata (satuan panjang mata), rata-rata kedua mata."""
    W = df["video_w"].to_numpy(dtype=float)
    H = df["video_h"].to_numpy(dtype=float)
    sum_u = np.zeros(len(df))
    sum_v = np.zeros(len(df))
    n = np.zeros(len(df))
    for a, b, ir in FIXATION_EYES:
        ax, ay = df[f"eye_{a}_x"].to_numpy(float), df[f"eye_{a}_y"].to_numpy(float)
        bx, by = df[f"eye_{b}_x"].to_numpy(float), df[f"eye_{b}_y"].to_numpy(float)
        ix, iy = df[f"iris_{ir}_x"].to_numpy(float), df[f"iris_{ir}_y"].to_numpy(float)
        ex, ey = (bx - ax) * W, (by - ay) * H
        dx, dy = (ix - ax) * W, (iy - ay) * H
        len2 = ex * ex + ey * ey
        with np.errstate(divide="ignore", invalid="ignore"):
            u = (dx * ex + dy * ey) / len2
            v = (ex * dy - ey * dx) / len2
        ok = (len2 > 0) & np.isfinite(u) & np.isfinite(v)
        sum_u += np.where(ok, u, 0.0)
        sum_v += np.where(ok, v, 0.0)
        n += ok
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where(n > 0, sum_u / n, np.nan), np.where(n > 0, sum_v / n, np.nan)


def detect_fixations(df: pd.DataFrame, params: dict | None = None) -> pd.DataFrame:
    """
    I-DT online kumulatif, sama persis dengan FixationDetector di website:
    sampel dibandingkan dengan pusat fixation yang sedang berjalan (ambang per
    sumbu), 1 sampel menyimpang ditoleransi sebagai noise, 2 berturut-turut
    berarti mata berpindah. Frame berurutan sesuai CSV.
    """
    p = {**FIXATION_PARAMS, **(params or {})}
    u_all, v_all = iris_uv(df)
    valid = as_bool(df["face_valid"]).to_numpy()
    times = df["timestamp_ms"].to_numpy(dtype=float)

    is_fix = np.zeros(len(df), dtype=bool)
    start = np.full(len(df), np.nan)
    disp = np.full(len(df), np.nan)

    group: list[tuple[float, float, float]] = []
    pending: list[tuple[float, float, float]] = []
    sum_u = sum_v = 0.0

    for i, (t, u, v, ok) in enumerate(zip(times, u_all, v_all, valid)):
        if not ok or not np.isfinite(u) or not np.isfinite(v):
            group, pending, sum_u, sum_v = [], [], 0.0, 0.0
            continue
        last = pending[-1] if pending else (group[-1] if group else None)
        if last is not None and (t < last[0] or t - last[0] > p["max_gap_ms"]):
            group, pending, sum_u, sum_v = [], [], 0.0, 0.0

        s = (t, u, v)
        if not group:
            group, sum_u, sum_v = [s], u, v
        else:
            n = len(group)
            inside = abs(u - sum_u / n) <= p["max_dev_u"] and abs(v - sum_v / n) <= p["max_dev_v"]
            if inside:
                pending = []
                group.append(s)
                sum_u += u
                sum_v += v
            else:
                pending.append(s)
                if len(pending) >= 2:
                    group = pending
                    sum_u = sum(x[1] for x in group)
                    sum_v = sum(x[2] for x in group)
                    pending = []

        if group[-1][0] - group[0][0] >= p["min_duration_ms"] and not pending:
            is_fix[i] = True
            start[i] = group[0][0]
            g = np.asarray(group)
            disp[i] = np.ptp(g[:, 1]) + np.ptp(g[:, 2])

    return pd.DataFrame(
        {"is_fixation": is_fix, "fixation_start_ms": start, "fixation_dispersion": disp},
        index=df.index,
    )


def add_fixation_labels(df: pd.DataFrame, params: dict | None = None,
                        recompute: bool = False) -> pd.DataFrame:
    """
    Pastikan kolom fixation tersedia.
    - CSV lama (tanpa kolom) atau recompute=True: label dihitung ulang di Python.
    - Selain itu: label dari website dipakai apa adanya (dikonversi ke bool).
    """
    out = df.copy()
    if recompute or "is_fixation" not in out.columns:
        out[["is_fixation", "fixation_start_ms", "fixation_dispersion"]] = detect_fixations(out, params)
        out.attrs["fixation_source"] = "python"
    else:
        out["is_fixation"] = as_bool(out["is_fixation"])
        out["fixation_start_ms"] = pd.to_numeric(out["fixation_start_ms"], errors="coerce")
        out.attrs["fixation_source"] = "csv"
    out["fixation_after_onset"] = out["is_fixation"] & (out["fixation_start_ms"] >= out["point_onset_ms"])
    return out


def fixation_latency_ms(df: pd.DataFrame) -> pd.Series:
    """Per titik: waktu dari titik muncul sampai fixation pertama setelahnya (ms)."""
    d = df if "fixation_after_onset" in df.columns else add_fixation_labels(df)
    first = d[as_bool(d["fixation_after_onset"])].groupby("point_id").first()
    return (first["fixation_start_ms"] - first["point_onset_ms"]).rename("latency_ms")


# ============================================================
# 7. EKSPOR MODEL -> JSON (dibaca website)
# ============================================================
def _arr(a) -> list:
    return np.asarray(a, dtype=float).tolist()


def _scaler(s: StandardScaler) -> dict:
    return {"mean": _arr(s.mean_), "scale": _arr(s.scale_)}


def export_ridge(model: Pipeline) -> dict:
    poly, scaler, ridge = model.named_steps["poly"], model.named_steps["scaler"], model.named_steps["ridge"]
    return {
        "type": "poly_ridge",
        "powers": poly.powers_.astype(int).tolist(),
        "scaler": _scaler(scaler),
        "coef": _arr(ridge.coef_),
        "intercept": _arr(ridge.intercept_),
    }


def export_svr(model: Pipeline) -> dict:
    scaler, multi = model.named_steps["scaler"], model.named_steps["svr"]
    outputs = []
    for est in multi.estimators_:
        outputs.append({
            "support_vectors": _arr(est.support_vectors_),
            "dual_coef": _arr(est.dual_coef_[0]),
            "intercept": float(est.intercept_[0]),
            "gamma": float(est._gamma),
        })
    return {"type": "svr_rbf", "scaler": _scaler(scaler), "outputs": outputs}


def export_mlp(model: Pipeline) -> dict:
    scaler, mlp = model.named_steps["scaler"], model.named_steps["mlp"]
    return {
        "type": "mlp",
        "scaler": _scaler(scaler),
        "activation": mlp.activation,
        "weights": [_arr(w) for w in mlp.coefs_],
        "biases": [_arr(b) for b in mlp.intercepts_],
    }


EXPORTERS = {"ridge": export_ridge, "svr": export_svr, "mlp": export_mlp}


def build_bundle(models: dict, df_raw: pd.DataFrame, params: dict, metrics: dict | None = None,
                 align: bool = True) -> dict:
    return {
        "version": BUNDLE_VERSION,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "participant_id": str(df_raw["participant_id"].iloc[0]),
        "session_id": str(df_raw["session_id"].iloc[0]),
        "features": {
            "names": FEATURE_NAMES,
            "align": align,
            "eyes": {k: {kk: v[kk] for kk in ("inner", "outer", "iris")} for k, v in EYES.items()},
        },
        "screen": {"w": screen_size(df_raw)[0], "h": screen_size(df_raw)[1]},
        "params": params,
        "models": {name: EXPORTERS[name](m) for name, m in models.items()},
        "metrics": metrics or {},
    }


# ============================================================
# 8. INFERENSI DARI JSON (versi numpy = acuan untuk website)
# ============================================================
def _apply_scaler(X, s):
    return (X - np.asarray(s["mean"])) / np.asarray(s["scale"])


def predict_bundle_model(m: dict, X: np.ndarray) -> np.ndarray:
    X = np.asarray(X, dtype=float)
    if m["type"] == "poly_ridge":
        powers = np.asarray(m["powers"])
        T = np.prod(X[:, None, :] ** powers[None, :, :], axis=2)
        T = _apply_scaler(T, m["scaler"])
        return T @ np.asarray(m["coef"]).T + np.asarray(m["intercept"])
    if m["type"] == "svr_rbf":
        Z = _apply_scaler(X, m["scaler"])
        cols = []
        for o in m["outputs"]:
            sv = np.asarray(o["support_vectors"])
            d2 = ((Z[:, None, :] - sv[None, :, :]) ** 2).sum(axis=2)
            cols.append(np.exp(-o["gamma"] * d2) @ np.asarray(o["dual_coef"]) + o["intercept"])
        return np.stack(cols, axis=1)
    if m["type"] == "mlp":
        a = _apply_scaler(X, m["scaler"])
        n = len(m["weights"])
        for i, (W, b) in enumerate(zip(m["weights"], m["biases"])):
            a = a @ np.asarray(W) + np.asarray(b)
            if i < n - 1:
                if m["activation"] == "tanh":
                    a = np.tanh(a)
                elif m["activation"] == "relu":
                    a = np.maximum(a, 0)
                elif m["activation"] == "logistic":
                    a = 1 / (1 + np.exp(-a))
        return a
    raise ValueError(f"Tipe model tidak dikenal: {m['type']}")


# ============================================================
# 9. TRAINING LENGKAP UNTUK SATU PARTISIPAN (dipakai server)
# ============================================================
@dataclass
class TrainResult:
    bundle: dict
    n_train: int
    seconds: float


def train_participant(df_raw: pd.DataFrame, params: dict, align: bool = True,
                      with_lopo: bool = True) -> TrainResult:
    t0 = time.perf_counter()
    df = select_training_rows(df_raw)
    if len(df) == 0:
        raise ValueError("Tidak ada frame fixation yang valid di data kalibrasi.")
    if df["point_id"].nunique() < 4:
        raise ValueError("Data kalibrasi kurang dari 4 titik.")

    X = extract_features(df, align=align).to_numpy()
    Y = df[TARGET_NAMES].to_numpy(dtype=float)
    groups = df["point_id"].to_numpy()
    sw, sh = screen_size(df_raw)

    metrics = {}
    if with_lopo:
        for name in MODEL_NAMES:
            P = leave_one_point_out_predict(lambda: build_model(name, params), X, Y, groups)
            metrics[name] = {"lopo": regression_metrics(Y, P, sw, sh)}

    models = {name: build_model(name, params).fit(X, Y) for name in MODEL_NAMES}
    for name, m in models.items():
        metrics.setdefault(name, {})["train"] = regression_metrics(Y, m.predict(X), sw, sh)

    bundle = build_bundle(models, df_raw, params, metrics, align=align)
    bundle["n_train"] = int(len(df))
    return TrainResult(bundle=bundle, n_train=len(df), seconds=time.perf_counter() - t0)
