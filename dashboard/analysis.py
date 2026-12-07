"""
Perhitungan dashboard: memuat CSV website + ekspor TSV Tobii Pro Lab,
menyinkronkan waktu, lalu menghitung error webcam terhadap Tobii dan target.

Logikanya sama dengan notebook `analisis_webcam_vs_tobii.ipynb`:
- Tobii diinterpolasi linear ke timestamp setiap frame webcam (celah maks. 70 ms).
- Time offset dicari dengan cross-correlation (model dilatih ulang dengan
  parameter terkunci untuk memprediksi semua frame test grid).
- Frame yang dinilai = frame di CSV test-evaluation (>= 500 ms setelah titik
  muncul, wajah valid).
"""
from __future__ import annotations

import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "engine"))
import gaze_pipeline as gp  # noqa: E402  (salinan dari folder gaze-model)

MODELS = ["ridge", "svr", "mlp"]
MODEL_LABEL = {"ridge": "Ridge", "svr": "SVR", "mlp": "MLP"}
PARAMS = gp.load_params(HERE / "engine" / "pilot_params.json")
MAX_GAP_MS = 70.0
LAGS_MS = np.arange(-500, 501, 10)


# ------------------------------------------------------------------ Tobii
def _parse_start(date_str, time_str):
    # Pro Lab menulis tanggal sesuai setelan Windows.
    for fmt in ("%m/%d/%Y %H:%M:%S.%f", "%d/%m/%Y %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S.%f"):
        try:
            return pd.to_datetime(f"{date_str} {time_str}", format=fmt)
        except ValueError:
            continue
    raise ValueError(f"Format tanggal tidak dikenal: {date_str} {time_str}")


def load_tobii_tsv(path) -> tuple[dict, list]:
    """Satu TSV bisa berisi beberapa rekaman. Return ({nama: df}, [meta])."""
    raw = pd.read_csv(path, sep="\t", low_memory=False)
    recs, meta = {}, []
    for rec_name, d in raw.groupby("Recording name", sort=False):
        start = _parse_start(d["Recording date UTC"].iloc[0], d["Recording start time UTC"].iloc[0])
        start_ms = (start - pd.Timestamp("1970-01-01")).total_seconds() * 1000
        duration_ms = float(d["Recording duration"].iloc[0])
        ts = d["Recording timestamp"].astype(float)
        unit = 1000.0 if ts.max() > 10 * duration_ms else 1.0  # mikrodetik atau milidetik
        W = float(d["Recording resolution width"].iloc[0])
        H = float(d["Recording resolution height"].iloc[0])

        et = d[d["Sensor"] == "Eye Tracker"].copy()
        et["epoch_ms"] = start_ms + et["Recording timestamp"].astype(float) / unit
        et["gx"] = et["Gaze point X"] / W
        et["gy"] = et["Gaze point Y"] / H
        et["valid"] = et["gx"].notna() & et["gy"].notna()
        z = et[["Eye position left Z (DACSmm)", "Eye position right Z (DACSmm)"]]
        et["eye_dist_cm"] = z.mean(axis=1) / 10
        et = et[["epoch_ms", "gx", "gy", "valid", "eye_dist_cm"]].sort_values("epoch_ms").reset_index(drop=True)
        key = f"{Path(path).name} :: {rec_name}"
        recs[key] = et

        first = d.iloc[0]
        meta.append({
            "key": key, "tsv": Path(path).name, "recording": rec_name,
            "participant_prolab": first["Participant name"],
            "start_ms": start_ms, "end_ms": start_ms + duration_ms,
            "duration_s": duration_ms / 1000,
            "sampling_hz": 1000 / np.median(np.diff(et["epoch_ms"])) if len(et) > 1 else np.nan,
            "valid_pct": 100 * et["valid"].mean(),
            "tobii_val_accuracy_deg": first.get("Average validation accuracy (degrees)"),
            "tobii_val_precision_rms_deg": first.get("Average validation precision RMS (degrees)"),
        })
    return recs, meta


def sample_tobii(tob, t_ms, max_gap=MAX_GAP_MS):
    """Gaze Tobii pada waktu t_ms (interpolasi linear antara 2 sampel valid yang mengapit)."""
    v = tob[tob["valid"]]
    tt = v["epoch_ms"].to_numpy()
    xx, yy, dd = v["gx"].to_numpy(), v["gy"].to_numpy(), v["eye_dist_cm"].to_numpy()
    t_ms = np.asarray(t_ms, dtype=float)
    if len(tt) < 2:
        nan = np.full(t_ms.shape, np.nan)
        return nan, nan, nan
    i = np.searchsorted(tt, t_ms)
    ok = (i > 0) & (i < len(tt))
    i0, i1 = np.clip(i - 1, 0, len(tt) - 1), np.clip(i, 0, len(tt) - 1)
    gap = tt[i1] - tt[i0]
    ok &= gap <= max_gap
    w = np.where(gap > 0, (t_ms - tt[i0]) / np.where(gap > 0, gap, 1), 0)
    x = np.where(ok, xx[i0] + w * (xx[i1] - xx[i0]), np.nan)
    y = np.where(ok, yy[i0] + w * (yy[i1] - yy[i0]), np.nan)
    d = np.where(ok, dd[i0], np.nan)
    return x, y, d


# ------------------------------------------------------------------ sesi website
def _num(v):
    try:
        v = float(v)
        return v if np.isfinite(v) else np.nan
    except (TypeError, ValueError):
        return np.nan


def discover_sessions(data_dir) -> pd.DataFrame:
    """Cari semua sesi test grid (berdasarkan test-evaluation_*_ridge.csv) di folder & subfolder."""
    data_dir = Path(data_dir)
    csvs = list(data_dir.rglob("*.csv"))

    def find(prefix, suffix):
        hits = [p for p in csvs if p.name.startswith(prefix) and p.name.endswith(suffix)]
        return str(hits[0]) if hits else None

    rows = []
    for ev_path in sorted(p for p in csvs if p.name.startswith("test-evaluation_") and p.name.endswith("_ridge.csv")):
        ev = pd.read_csv(ev_path, low_memory=False)
        s = ev[ev["record_type"] == "summary"].iloc[0]
        t = ev.loc[ev["record_type"] == "frame", "timestamp_ms"].astype(float)
        sid, cal_sid = s["test_session_id"], s["paired_calibration_session_id"]
        w, h = _num(s.get("track_settings_video_w")), _num(s.get("track_settings_video_h"))
        rows.append({
            "session": sid,
            "participant": s.get("participant_id"),
            "pose": s.get("pose_condition", "netral"),
            "camera": s.get("camera_type") if isinstance(s.get("camera_type"), str) else "tidak diketahui",
            "camera_label": s.get("camera_label"),
            "res_w": w, "res_h": h,
            "resolution": f"{int(w)}×{int(h)}" if np.isfinite(w) and np.isfinite(h) else "?",
            "fps_requested": _num(s.get("requested_frame_rate_fps")),
            "fps_settings": _num(s.get("track_settings_frame_rate_fps")),
            "distance_condition_cm": _num(s.get("viewing_distance_condition_cm")),
            "distance_recorded_cm": _num(s.get("actual_viewing_distance_cm")),
            "t_min": t.min(), "t_max": t.max(),
            "path_test": find("test_", f"_{sid}.csv"),
            "path_cal": find("calibration_", f"_{cal_sid}.csv"),
            **{f"path_eval_{m}": find("test-evaluation_", f"_{sid}_{m}.csv") for m in MODELS},
        })
    return pd.DataFrame(rows)


def match_tobii(sessions: pd.DataFrame, tobii_meta: pd.DataFrame) -> pd.Series:
    """Rekaman Tobii yang rentang waktunya mencakup seluruh sesi test grid."""
    out = []
    for _, s in sessions.iterrows():
        m = tobii_meta[(tobii_meta["start_ms"] <= s["t_min"]) & (tobii_meta["end_ms"] >= s["t_max"])]
        out.append(m["key"].iloc[0] if len(m) else None)
    return pd.Series(out, index=sessions.index)


# ------------------------------------------------------------------ sinkronisasi
def _predict_full_stream(cal, test):
    tr = gp.select_training_rows(cal)
    X = gp.extract_features(tr).to_numpy()
    Y = tr[gp.TARGET_NAMES].to_numpy(dtype=float)
    te = test[gp.as_bool(test["face_valid"])].reset_index(drop=True)
    Xt = gp.extract_features(te).to_numpy()
    out = te[["timestamp_ms"]].copy()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for m in MODELS:
            P = gp.build_model(m, PARAMS).fit(X, Y).predict(Xt)
            out[f"py_{m}_x"], out[f"py_{m}_y"] = P[:, 0], P[:, 1]
    return out


def _xcorr(stream, tob):
    t = stream["timestamp_ms"].to_numpy(float)
    rows = []
    for lag in LAGS_MS:
        x, y, _ = sample_tobii(tob, t + lag)
        ok = ~np.isnan(x)
        row = {"lag_ms": int(lag)}
        for m in MODELS:
            if ok.sum() < 10:
                row[m] = np.nan
                continue
            rx = np.corrcoef(stream[f"py_{m}_x"].to_numpy()[ok], x[ok])[0, 1]
            ry = np.corrcoef(stream[f"py_{m}_y"].to_numpy()[ok], y[ok])[0, 1]
            row[m] = (rx + ry) / 2
        rows.append(row)
    df = pd.DataFrame(rows)
    df["rata2"] = df[MODELS].mean(axis=1)
    return df


def process_session(s: dict, tob: pd.DataFrame, tobii_meta_row: dict) -> dict:
    """Bagian berat (dijalankan sekali per sesi): sinkronisasi + paired log + kualitas data."""
    test = pd.read_csv(s["path_test"], low_memory=False)
    cal = pd.read_csv(s["path_cal"], low_memory=False)

    xc = _xcorr(_predict_full_stream(cal, test), tob)
    offset = float(xc.loc[xc["rata2"].idxmax(), "lag_ms"]) if xc["rata2"].notna().any() else 0.0

    # Paired log: frame test-evaluation untuk ketiga model
    base = None
    for m in MODELS:
        e = pd.read_csv(s[f"path_eval_{m}"], low_memory=False)
        e = e[e["record_type"] == "frame"]
        cols = {"predicted_gaze_x": f"{m}_x", "predicted_gaze_y": f"{m}_y",
                "filtered_gaze_x": f"{m}_filt_x", "filtered_gaze_y": f"{m}_filt_y"}
        e = e[["frame_index", "timestamp_ms", "point_id", "target_x", "target_y", *cols]].rename(columns=cols)
        base = e if base is None else base.merge(e.drop(columns=["timestamp_ms", "point_id", "target_x", "target_y"]),
                                                 on="frame_index", how="outer")
    base = base.sort_values("timestamp_ms").reset_index(drop=True)
    t = base["timestamp_ms"].to_numpy(float)
    base["tobii_x"], base["tobii_y"], base["tobii_eye_dist_cm"] = sample_tobii(tob, t)
    base["tobii_al_x"], base["tobii_al_y"], _ = sample_tobii(tob, t + offset)

    # Kualitas data webcam & Tobii selama test grid
    tt = test[test["phase"] != "pre_onset"]
    t0, t1 = tt["timestamp_ms"].min(), tt["timestamp_ms"].max()
    dur_s = (t1 - t0) / 1000
    valid = gp.as_bool(tt["face_valid"])
    tob_win = tob[(tob["epoch_ms"] >= t0) & (tob["epoch_ms"] <= t1)]

    def first(col):
        return _num(test[col].iloc[0]) if col in test.columns else np.nan

    quality = {
        "coverage_pct": 100 * valid.mean(),
        "effective_fps": valid.sum() / dur_s if dur_s > 0 else np.nan,
        "fps_camera_measured": first("measured_delivered_frame_rate_fps"),
        "fps_processed": first("measured_processed_frame_rate_fps"),
        "video_w_actual": first("video_w"), "video_h_actual": first("video_h"),
        "detection_ms_mean": tt["detection_ms"].mean() if "detection_ms" in tt else np.nan,
        "tobii_valid_pct": 100 * tob_win["valid"].mean() if len(tob_win) else np.nan,
        "tobii_hz": 1000 / np.median(np.diff(tob_win["epoch_ms"])) if len(tob_win) > 1 else np.nan,
        "tobii_distance_cm": float(np.nanmedian(tob_win["eye_dist_cm"])) if len(tob_win) else np.nan,
        "paired_pct": 100 * base["tobii_al_x"].notna().mean(),
        "time_offset_ms": offset,
        "tobii_val_accuracy_deg": _num(tobii_meta_row.get("tobii_val_accuracy_deg")),
    }
    return {
        "paired": base,
        "xcorr": xc,
        "setup_csv": gp.physical_setup(test),
        "quality": quality,
        "tobii_window": tob_win[["epoch_ms", "gx", "gy", "valid"]].reset_index(drop=True),
    }


# ------------------------------------------------------------------ metrik
def setup_for(result: dict, distance_source: str) -> dict:
    """distance_source: 'tobii' = jarak terukur Tobii, 'website' = jarak dicatat website."""
    setup = dict(result["setup_csv"])
    d_tobii = result["quality"]["tobii_distance_cm"]
    if distance_source == "tobii" and np.isfinite(d_tobii):
        setup["distance_cm"] = d_tobii
    return setup


def _errors(p, setup, ref_cols, pred_cols):
    ok = p[list(ref_cols) + list(pred_cols)].notna().all(axis=1)
    q = p[ok]
    if q.empty:
        return None
    ref, pred = q[list(ref_cols)].to_numpy(float), q[list(pred_cols)].to_numpy(float)
    scale = np.array([setup["width_cm"], setup["height_cm"]])
    err_cm = (pred - ref) * scale
    deg = gp.angular_error_deg(ref, pred, setup)
    per_point = pd.Series(deg, index=q.index).groupby(q["point_id"]).mean()
    return {
        "n_frame": int(ok.sum()),
        "deg": float(per_point.mean()),          # rata-rata per titik (tiap titik berbobot sama)
        "deg_frame": float(deg.mean()),
        "deg_sd_titik": float(per_point.std(ddof=1)) if len(per_point) > 1 else np.nan,
        "mee_cm": float(np.hypot(err_cm[:, 0], err_cm[:, 1]).mean()),
        "mae_x_cm": float(np.abs(err_cm[:, 0]).mean()), "mae_y_cm": float(np.abs(err_cm[:, 1]).mean()),
        "rmse_x_cm": float(np.sqrt((err_cm[:, 0] ** 2).mean())), "rmse_y_cm": float(np.sqrt((err_cm[:, 1] ** 2).mean())),
    }


def session_metrics(result: dict, setup: dict, model: str, filtered: bool) -> dict:
    p = result["paired"]
    suf = "_filt" if filtered else ""
    pred = (f"{model}{suf}_x", f"{model}{suf}_y")
    vs_tobii = _errors(p, setup, ("tobii_al_x", "tobii_al_y"), pred) or {}
    vs_target = _errors(p, setup, ("target_x", "target_y"), pred) or {}
    tobii_target = _errors(p, setup, ("target_x", "target_y"), ("tobii_x", "tobii_y")) or {}
    out = {f"tobii_{k}": v for k, v in vs_tobii.items()}
    out.update({f"target_{k}": v for k, v in vs_target.items()})
    out["tobii_vs_target_deg"] = tobii_target.get("deg", np.nan)
    out["distance_used_cm"] = setup["distance_cm"]
    return out


def per_point_table(result: dict, setup: dict, model: str, filtered: bool) -> pd.DataFrame:
    p = result["paired"]
    suf = "_filt" if filtered else ""
    g = p.groupby("point_id")
    df = g[["target_x", "target_y"]].first()
    df[["tobii_x", "tobii_y"]] = g[["tobii_x", "tobii_y"]].mean()
    df[["webcam_x", "webcam_y"]] = g[[f"{model}{suf}_x", f"{model}{suf}_y"]].mean().to_numpy()
    rows = []
    for pid, q in g:
        e1 = _errors(q, setup, ("tobii_al_x", "tobii_al_y"), (f"{model}{suf}_x", f"{model}{suf}_y"))
        e2 = _errors(q, setup, ("target_x", "target_y"), ("tobii_x", "tobii_y"))
        rows.append({"point_id": pid, "webcam_vs_tobii_deg": e1["deg"] if e1 else np.nan,
                     "tobii_vs_target_deg": e2["deg"] if e2 else np.nan})
    return df.join(pd.DataFrame(rows).set_index("point_id")).reset_index()


# ------------------------------------------------------------------ rekomendasi
def _holm(pvals):
    p = np.asarray(pvals, float)
    order = np.argsort(p)
    adj = np.empty_like(p)
    running = 0.0
    for rank, i in enumerate(order):
        running = max(running, (len(p) - rank) * p[i])
        adj[i] = min(1.0, running)
    return adj


def recommend(table: pd.DataFrame, alpha: float = 0.05) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    table: satu baris per sesi dengan kolom participant, camera, resolution, res_w, res_h,
           distance_condition_cm, deg (metrik utama), mee_cm, coverage_pct.
    Aturan (disepakati sebelum ambil data):
      1. Error sudut rata-rata terkecil = kandidat.
      2. Konfigurasi yang tidak berbeda signifikan dari kandidat dianggap setara;
         di antara yang setara pilih coverage tertinggi.
      3. Jika masih setara, pilih piksel paling sedikit (lebih ringan diproses).
    Return (tabel rekomendasi per kamera, tabel uji statistik per kamera).
    """
    rec_rows, stat_rows = [], []
    t = table.copy()
    t["config"] = t["resolution"] + " · " + t["distance_condition_cm"].map(lambda v: f"{v:.0f} cm" if np.isfinite(v) else "? cm")
    t["pixels"] = t["res_w"] * t["res_h"]
    for cam, g in t.groupby("camera"):
        agg = (g.groupby("config")
               .agg(deg=("deg", "mean"), deg_sd=("deg", "std"), mee_cm=("mee_cm", "mean"),
                    coverage_pct=("coverage_pct", "mean"), pixels=("pixels", "first"),
                    n_peserta=("participant", "nunique"))
               .reset_index())
        best = agg.loc[agg["deg"].idxmin(), "config"]
        piv = g.pivot_table(index="participant", columns="config", values="deg").dropna()
        n, k = piv.shape
        tied = {best}
        if n >= 3 and k >= 2:
            from scipy.stats import friedmanchisquare, wilcoxon
            p_fried = friedmanchisquare(*[piv[c] for c in piv.columns]).pvalue if k >= 3 else np.nan
            others = [c for c in piv.columns if c != best]
            if k >= 3 and p_fried >= alpha:
                tied = set(piv.columns)
                basis = f"Friedman tidak signifikan (p = {p_fried:.3f}): semua konfigurasi setara"
            else:
                raw = []
                for c in others:
                    try:
                        raw.append(wilcoxon(piv[best], piv[c]).pvalue)
                    except ValueError:
                        raw.append(1.0)
                adj = _holm(raw)
                tied |= {c for c, pa in zip(others, adj) if pa >= alpha}
                for c, pr, pa in zip(others, raw, adj):
                    stat_rows.append({"kamera": cam, "dibanding": f"{best} vs {c}", "p_wilcoxon": pr, "p_holm": pa})
                basis = (f"Friedman p = {p_fried:.3f}; " if k >= 3 else "") + \
                        f"{len(tied) - 1} konfigurasi lain setara (Wilcoxon + Holm)"
            stat_rows.append({"kamera": cam, "dibanding": "Friedman (semua konfigurasi)",
                              "p_wilcoxon": np.nan, "p_holm": p_fried, "n_peserta": n})
        else:
            basis = f"Deskriptif: baru {n} peserta lengkap (uji statistik perlu ≥ 3)"
        cand = agg[agg["config"].isin(tied)].sort_values(["coverage_pct", "pixels", "deg"],
                                                         ascending=[False, True, True])
        ch = cand.iloc[0]
        rec_rows.append({
            "Kamera": cam, "Rekomendasi": ch["config"], "Error (°)": ch["deg"], "SD (°)": ch["deg_sd"],
            "MEE (cm)": ch["mee_cm"], "Coverage (%)": ch["coverage_pct"], "Peserta": int(ch["n_peserta"]),
            "Error terkecil": best, "Dasar keputusan": basis,
        })
    rec = pd.DataFrame(rec_rows)
    for c in ["Error (°)", "SD (°)", "MEE (cm)", "Coverage (%)"]:
        if c in rec:
            rec[c] = pd.to_numeric(rec[c], errors="coerce")
    return rec, pd.DataFrame(stat_rows)
