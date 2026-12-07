"""
Dashboard evaluasi Web-Based Eye Tracking vs Tobii Pro Spark.
Jalankan dari folder repo:  streamlit run dashboard/app.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from plotly.subplots import make_subplots

import analysis as an

HERE = Path(__file__).resolve().parent
COLOR = {"ridge": "#257de0", "svr": "#f47230", "mlp": "#00b894", "tobii": "#8a5cd6", "target": "#9c9c9c",
         "res_low": "#257de0", "res_high": "#f47230"}
FONT = dict(size=13)

st.set_page_config(page_title="Dashboard Eye Tracking vs Tobii", layout="wide")


# ------------------------------------------------------------------ cache
@st.cache_data(show_spinner=False)
def load_tsv(path: str, mtime: float):
    return an.load_tobii_tsv(path)


@st.cache_data(show_spinner=False)
def discover(data_dir: str, signature: tuple):
    return an.discover_sessions(data_dir)


@st.cache_data(show_spinner=False, max_entries=1000)
def process(s_items: tuple, tsv_path: str, tsv_mtime: float, rec_key: str, meta_items: tuple, file_sig: tuple):
    recs, _ = load_tsv(tsv_path, tsv_mtime)
    return an.process_session(dict(s_items), recs[rec_key], dict(meta_items))


def mtime(p) -> float:
    return Path(p).stat().st_mtime if p and Path(p).exists() else 0.0


# ------------------------------------------------------------------ sidebar
st.sidebar.header("Pengaturan")
data_dir = st.sidebar.text_input(
    "Folder data", value=os.environ.get("EYE_DASHBOARD_DATA", str(HERE / "data")),
    help="Folder berisi CSV website (calibration_*, test_*, test-evaluation_*) dan file .tsv ekspor Tobii Pro Lab. "
         "Subfolder ikut dibaca.")
_model_by_label = {v: k for k, v in an.MODEL_LABEL.items()}
model = _model_by_label[st.sidebar.selectbox("Model", ["SVR", "Ridge", "MLP"],
                                              help="Model utama sebaiknya ditentukan sebelum data diambil.")]
filtered = st.sidebar.radio("Keluaran", ["Setelah 1-Euro (keluaran engine)", "Mentah (sebelum filter)"]) \
    .startswith("Setelah")
ref = st.sidebar.radio("Acuan error", ["Tobii (ground truth)", "Target (titik di layar)"],
                       help="Tobii = acuan utama. Target dipakai sebagai pembanding tambahan.")
ref_key = "tobii" if ref.startswith("Tobii") else "target"
dist_src = st.sidebar.radio("Jarak untuk menghitung derajat", ["Terukur Tobii", "Dicatat website"],
                            help="Jarak mata–layar dari Tobii lebih akurat daripada jarak yang diketik di website.")
dist_key = "tobii" if dist_src == "Terukur Tobii" else "website"
st.sidebar.caption(f"Parameter model terkunci dari `engine/pilot_params.json`. Offset waktu dicari dengan "
                   f"cross-correlation ({an.LAGS_MS[0]}…{an.LAGS_MS[-1]} ms).")

st.title("Dashboard Evaluasi Web-Based Eye Tracking vs Tobii")

# ------------------------------------------------------------------ load
root = Path(data_dir)
if not root.is_dir():
    st.error(f"Folder tidak ditemukan: {root}")
    st.stop()

csv_sig = tuple(sorted((str(p), mtime(p)) for p in root.rglob("*.csv")))
tsv_paths = sorted(root.rglob("*.tsv"))
sessions = discover(str(root), csv_sig)

if sessions.empty or not tsv_paths:
    st.info("Belum ada data. Taruh CSV hasil website (calibration_*, test_*, test-evaluation_*) dan file .tsv "
            "ekspor Tobii Pro Lab di folder data, lalu muat ulang halaman. Lihat tab **Cara pakai**.")

tobii_meta, tsv_of = [], {}
for p in tsv_paths:
    _, meta = load_tsv(str(p), mtime(p))
    for m in meta:
        tsv_of[m["key"]] = str(p)
    tobii_meta += meta
tobii_meta = pd.DataFrame(tobii_meta)

if not sessions.empty and not tobii_meta.empty:
    sessions["tobii"] = an.match_tobii(sessions, tobii_meta)
else:
    sessions["tobii"] = None

path_cols = ["path_test", "path_cal"] + [f"path_eval_{m}" for m in an.MODELS]
incomplete = sessions[sessions[path_cols].isna().any(axis=1)] if not sessions.empty else sessions
no_tobii = sessions[sessions["tobii"].isna()] if not sessions.empty else sessions
ready = sessions.drop(incomplete.index.union(no_tobii.index)) if not sessions.empty else sessions

results, rows = {}, []
if len(ready):
    bar = st.progress(0.0, text="Menyinkronkan sesi dengan Tobii…")
    for i, (_, s) in enumerate(ready.iterrows()):
        sd = {k: s[k] for k in sessions.columns if k != "tobii"}
        meta_row = tobii_meta.set_index("key").loc[s["tobii"]].to_dict()
        tsv = tsv_of[s["tobii"]]
        r = process(tuple(sd.items()), tsv, mtime(tsv), s["tobii"], tuple(meta_row.items()),
                    tuple(mtime(s[c]) for c in path_cols))
        results[s["session"]] = r
        setup = an.setup_for(r, dist_key)
        m = an.session_metrics(r, setup, model, filtered)
        rows.append({**{k: s[k] for k in ["session", "participant", "pose", "camera", "camera_label", "resolution",
                                          "res_w", "res_h", "fps_settings", "distance_condition_cm",
                                          "distance_recorded_cm"]},
                     **r["quality"], **m})
        bar.progress((i + 1) / len(ready), text=f"Menyinkronkan sesi {i + 1}/{len(ready)}…")
    bar.empty()
table = pd.DataFrame(rows)
if len(table):
    table["deg"] = table[f"{ref_key}_deg"]
    table["mee_cm"] = table[f"{ref_key}_mee_cm"]

# Ringkasan status
c1, c2, c3, c4 = st.columns(4)
c1.metric("Sesi dianalisis", len(table))
c2.metric("Peserta", table["participant"].nunique() if len(table) else 0)
c3.metric("Kamera", table["camera"].nunique() if len(table) else 0)
c4.metric("Rekaman Tobii", len(tobii_meta))
if len(incomplete):
    st.warning("Sesi dengan file CSV tidak lengkap (dilewati): " + ", ".join(incomplete["session"]))
if len(no_tobii):
    st.warning("Sesi tanpa rekaman Tobii yang mencakup waktunya (dilewati): " + ", ".join(no_tobii["session"]))
if not tobii_meta.empty:
    unused = sorted(set(tobii_meta["key"]) - set(sessions["tobii"].dropna()))
    if unused:
        st.caption("Rekaman Tobii tanpa CSV website di folder ini: " + ", ".join(unused))

label_ref = "Tobii" if ref_key == "tobii" else "target"
label_out = "1-Euro" if filtered else "mentah"

tab_rec, tab_all, tab_detail, tab_help = st.tabs(
    ["Rekomendasi per kamera", "Semua sesi", "Detail sesi", "Cara pakai"])

# ------------------------------------------------------------------ tab 1
with tab_rec:
    if table.empty:
        st.info("Belum ada sesi yang bisa dianalisis.")
    else:
        st.caption(f"Model **{an.MODEL_LABEL[model]}** ({label_out}), error terhadap **{label_ref}**, "
                   f"jarak: {dist_src}. Konfigurasi = resolusi × jarak, FPS konstan.")
        rec, stats = an.recommend(table)
        st.subheader("Rekomendasi konfigurasi")
        shown = rec.copy()
        for c, nd in [("Error (°)", 2), ("SD (°)", 2), ("MEE (cm)", 2), ("Coverage (%)", 1)]:
            shown[c] = [f"{v:.{nd}f}" if pd.notna(v) else "–" for v in rec[c]]
        st.dataframe(shown, hide_index=True, width="stretch")
        st.caption("Aturan: (1) error sudut rata-rata terkecil menjadi kandidat; (2) konfigurasi yang tidak berbeda "
                   "signifikan dianggap setara, lalu dipilih coverage tertinggi; (3) jika masih setara, dipilih "
                   "resolusi dengan piksel paling sedikit (lebih ringan).")

        metric_opts = {"Error sudut (°)": "deg", "MEE (cm)": "mee_cm", "Coverage (%)": "coverage_pct",
                       f"MAE x (cm)": f"{ref_key}_mae_x_cm", f"MAE y (cm)": f"{ref_key}_mae_y_cm",
                       f"RMSE x (cm)": f"{ref_key}_rmse_x_cm", f"RMSE y (cm)": f"{ref_key}_rmse_y_cm"}
        mlabel = st.selectbox("Metrik grafik", list(metric_opts))
        col = metric_opts[mlabel]

        cams = sorted(table["camera"].unique())
        fig = make_subplots(rows=1, cols=len(cams), subplot_titles=cams, shared_yaxes=True,
                            horizontal_spacing=0.04)
        legend_done = set()
        for j, cam in enumerate(cams, start=1):
            g = table[table["camera"] == cam]
            min_px = (g["res_w"] * g["res_h"]).min()
            for (res, px), gr in g.groupby(["resolution", g["res_w"] * g["res_h"]]):
                kind = "res_low" if px == min_px else "res_high"
                name = "Resolusi rendah (720p)" if kind == "res_low" else "Resolusi tertinggi"
                a = gr.groupby("distance_condition_cm")[col].agg(["mean", "std", "count"]).reset_index()
                fig.add_trace(go.Bar(
                    x=[f"{d:.0f} cm" for d in a["distance_condition_cm"]], y=a["mean"],
                    error_y=dict(type="data", array=a["std"].fillna(0), color="#666666", thickness=1.2, width=4),
                    name=name, legendgroup=kind, showlegend=kind not in legend_done,
                    marker=dict(color=COLOR[kind], cornerradius=4, line=dict(color="white", width=2)),
                    customdata=np.stack([np.full(len(a), res), a["count"]], axis=1),
                    hovertemplate=f"<b>{cam}</b><br>%{{customdata[0]}} · %{{x}}<br>{mlabel}: %{{y:.2f}}"
                                  "<br>n sesi: %{customdata[1]}<extra></extra>"), row=1, col=j)
                legend_done.add(kind)
        fig.update_layout(barmode="group", bargap=0.3, height=420, font=FONT,
                          margin=dict(t=50, b=40, l=60, r=20),
                          legend=dict(orientation="h", y=-0.15, x=0.5, xanchor="center"))
        fig.update_yaxes(title_text=mlabel, row=1, col=1)
        fig.update_yaxes(zeroline=False)
        # Jarak 45/55/65 cm selalu tampil, meski belum ada datanya.
        dists = sorted(set(table["distance_condition_cm"].dropna()) | {45.0, 55.0, 65.0})
        dist_order = [f"{d:.0f} cm" for d in dists]
        fig.update_xaxes(title_text="Jarak", showgrid=False, type="category", categoryorder="array", categoryarray=dist_order,
                         range=[-0.5, len(dist_order) - 0.5])
        st.plotly_chart(fig, width="stretch")
        st.caption("Batang = rata-rata antar peserta, garis = SD. Arahkan kursor ke batang untuk melihat resolusinya.")

        if len(stats):
            with st.expander("Uji statistik per kamera"):
                st.dataframe(stats.style.format({"p_wilcoxon": "{:.4f}", "p_holm": "{:.4f}"}, na_rep="–"),
                             hide_index=True, width="stretch")

        st.download_button("Unduh tabel rekomendasi (CSV)", rec.to_csv(index=False).encode("utf-8"),
                           "rekomendasi_per_kamera.csv", "text/csv")

# ------------------------------------------------------------------ tab 2
with tab_all:
    if table.empty:
        st.info("Belum ada sesi yang bisa dianalisis.")
    else:
        show = pd.DataFrame({
            "Sesi": table["session"], "Peserta": table["participant"], "Kamera": table["camera"],
            "Resolusi": table["resolution"],
            "Video aktual": [f"{w:.0f}×{h:.0f}" if np.isfinite(w) else "–"
                             for w, h in zip(table["video_w_actual"], table["video_h_actual"])],
            "FPS kamera": table["fps_camera_measured"], "Jarak kondisi (cm)": table["distance_condition_cm"],
            "Jarak Tobii (cm)": table["tobii_distance_cm"],
            "Error vs Tobii (°)": table["tobii_deg"], "Error vs target (°)": table["target_deg"],
            "Tobii vs target (°)": table["tobii_vs_target_deg"],
            f"MEE vs {label_ref} (cm)": table["mee_cm"],
            f"MAE x (cm)": table[f"{ref_key}_mae_x_cm"], f"MAE y (cm)": table[f"{ref_key}_mae_y_cm"],
            f"RMSE x (cm)": table[f"{ref_key}_rmse_x_cm"], f"RMSE y (cm)": table[f"{ref_key}_rmse_y_cm"],
            "Coverage (%)": table["coverage_pct"], "FPS efektif": table["effective_fps"],
            "Offset waktu (ms)": table["time_offset_ms"], "Frame berpasangan (%)": table["paired_pct"],
            "Tobii valid (%)": table["tobii_valid_pct"],
        })
        st.caption(f"Model **{an.MODEL_LABEL[model]}** ({label_out}). MEE/MAE/RMSE terhadap **{label_ref}**.")
        st.dataframe(show.style.format(precision=2, na_rep="–"), hide_index=True, width="stretch")
        mism = table[(table["video_w_actual"] != table["res_w"]) | (table["video_h_actual"] != table["res_h"])]
        if len(mism):
            st.warning("Resolusi video aktual berbeda dari pengaturan pada sesi: " + ", ".join(mism["session"]))
        st.download_button("Unduh tabel semua sesi (CSV)", table.to_csv(index=False).encode("utf-8"),
                           f"semua_sesi_{model}_{label_out}.csv", "text/csv")

# ------------------------------------------------------------------ tab 3
with tab_detail:
    if table.empty:
        st.info("Belum ada sesi yang bisa dianalisis.")
    else:
        lab = {r.session: f"{r.participant} · {r.camera} · {r.resolution} · {r.distance_condition_cm:.0f} cm "
                          f"({r.session})" for r in table.itertuples()}
        sid_by_label = {v: k for k, v in lab.items()}
        sid = sid_by_label[st.selectbox("Sesi", list(sid_by_label))]
        r = results[sid]
        setup = an.setup_for(r, dist_key)

        mrows = []
        for m in an.MODELS:
            for f in (False, True):
                x = an.session_metrics(r, setup, m, f)
                mrows.append({"Model": an.MODEL_LABEL[m], "Keluaran": "1-Euro" if f else "mentah",
                              "Error vs Tobii (°)": x["tobii_deg"], "Error vs target (°)": x["target_deg"],
                              "MEE vs Tobii (cm)": x["tobii_mee_cm"], "MAE x (cm)": x["tobii_mae_x_cm"],
                              "MAE y (cm)": x["tobii_mae_y_cm"], "RMSE x (cm)": x["tobii_rmse_x_cm"],
                              "RMSE y (cm)": x["tobii_rmse_y_cm"]})
        q = r["quality"]
        k1, k2, k3, k4, k5 = st.columns(5)
        k1.metric("Tobii vs target", f"{an.session_metrics(r, setup, model, filtered)['tobii_vs_target_deg']:.2f}°")
        k2.metric("Coverage", f"{q['coverage_pct']:.1f}%")
        k3.metric("Offset waktu", f"{q['time_offset_ms']:.0f} ms")
        k4.metric("Jarak dipakai", f"{setup['distance_cm']:.1f} cm")
        k5.metric("Tobii", f"{q['tobii_hz']:.0f} Hz")
        st.dataframe(pd.DataFrame(mrows).style.format(precision=2), hide_index=True, width="stretch")

        pp = an.per_point_table(r, setup, model, filtered)
        aspect = setup["height_cm"] / setup["width_cm"]
        fig = go.Figure()
        for _, p in pp.iterrows():
            for key, cx, cy in [("tobii", "tobii_x", "tobii_y"), (model, "webcam_x", "webcam_y")]:
                fig.add_trace(go.Scatter(x=[p["target_x"], p[cx]], y=[p["target_y"], p[cy]], mode="lines",
                                         line=dict(color=COLOR[key], width=1), opacity=0.5,
                                         showlegend=False, hoverinfo="skip"))
        fig.add_trace(go.Scatter(x=pp["target_x"], y=pp["target_y"], mode="markers", name="Target",
                                 marker=dict(symbol="cross-thin", size=16, line=dict(color=COLOR["target"], width=2)),
                                 customdata=pp["point_id"], hovertemplate="Titik %{customdata}<extra>Target</extra>"))
        fig.add_trace(go.Scatter(x=pp["tobii_x"], y=pp["tobii_y"], mode="markers", name="Tobii",
                                 marker=dict(size=10, color=COLOR["tobii"], line=dict(color="white", width=2)),
                                 customdata=np.stack([pp["point_id"], pp["tobii_vs_target_deg"]], axis=1),
                                 hovertemplate="Titik %{customdata[0]}<br>vs target %{customdata[1]:.2f}°"
                                               "<extra>Tobii</extra>"))
        fig.add_trace(go.Scatter(x=pp["webcam_x"], y=pp["webcam_y"], mode="markers",
                                 name=f"Webcam {an.MODEL_LABEL[model]}",
                                 marker=dict(size=10, color=COLOR[model], line=dict(color="white", width=2)),
                                 customdata=np.stack([pp["point_id"], pp["webcam_vs_tobii_deg"]], axis=1),
                                 hovertemplate="Titik %{customdata[0]}<br>vs Tobii %{customdata[1]:.2f}°"
                                               "<extra>Webcam</extra>"))
        fig.update_xaxes(range=[0, 1], title="x layar (0 = kiri, 1 = kanan)", zeroline=False, constrain="domain")
        fig.update_yaxes(range=[1, 0], title="y layar (0 = atas, 1 = bawah)", zeroline=False,
                         scaleanchor="x", scaleratio=aspect)
        fig.update_layout(title=f"Rata-rata gaze per titik ({label_out})", height=520, font=FONT,
                          legend=dict(orientation="h", y=-0.15, x=0.5, xanchor="center"))
        st.plotly_chart(fig, width="stretch")

        p = r["paired"]
        tw = r["tobii_window"]
        t0 = p["timestamp_ms"].min() - 600
        tw = tw[(tw["epoch_ms"] >= t0) & (tw["epoch_ms"] <= p["timestamp_ms"].max() + 300)]
        suf = "_filt" if filtered else ""
        ts = make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=0.08,
                           subplot_titles=["Sumbu x", "Sumbu y"])
        for i, ax in enumerate("xy", start=1):
            ts.add_trace(go.Scatter(x=(p["timestamp_ms"] - t0) / 1000, y=p[f"target_{ax}"], mode="markers",
                                    marker=dict(size=4, color=COLOR["target"]), name="Target",
                                    legendgroup="t", showlegend=i == 1), row=i, col=1)
            ts.add_trace(go.Scatter(x=(tw["epoch_ms"] - t0) / 1000, y=tw[f"g{ax}"], mode="lines",
                                    line=dict(color=COLOR["tobii"], width=1.2), name="Tobii",
                                    legendgroup="o", showlegend=i == 1), row=i, col=1)
            ts.add_trace(go.Scatter(x=(p["timestamp_ms"] - t0) / 1000, y=p[f"{model}{suf}_{ax}"], mode="markers",
                                    marker=dict(size=4, color=COLOR[model]), name=f"Webcam {an.MODEL_LABEL[model]}",
                                    legendgroup="w", showlegend=i == 1), row=i, col=1)
        ts.update_yaxes(range=[-0.05, 1.05], zeroline=False)
        ts.update_xaxes(title_text="Waktu sejak awal test grid (detik)", row=2, col=1)
        ts.update_layout(title="Gaze per waktu (frame yang dinilai)", height=480, font=FONT,
                         hovermode="x unified", legend=dict(orientation="h", y=-0.2, x=0.5, xanchor="center"))
        st.plotly_chart(ts, width="stretch")

        xc = r["xcorr"]
        xf = go.Figure()
        for m in an.MODELS:
            xf.add_trace(go.Scatter(x=xc["lag_ms"], y=xc[m], mode="lines", name=an.MODEL_LABEL[m],
                                    line=dict(color=COLOR[m], width=2)))
        xf.add_vline(x=q["time_offset_ms"], line=dict(color="#666666", dash="dash", width=1),
                     annotation_text=f"offset {q['time_offset_ms']:.0f} ms", annotation_position="top right")
        xf.update_layout(title="Sinkronisasi: cross-correlation webcam vs Tobii", height=340, font=FONT,
                         hovermode="x unified",
                         xaxis=dict(title="Pergeseran stream webcam (ms)"),
                         yaxis=dict(title="Korelasi (rata-rata x & y)"),
                         legend=dict(orientation="h", y=-0.3, x=0.5, xanchor="center"))
        st.plotly_chart(xf, width="stretch")
        st.caption("Offset negatif = keluaran webcam tertinggal dari gerakan mata. Error vs Tobii dihitung "
                   "setelah offset ini dikoreksi.")

# ------------------------------------------------------------------ tab 4
with tab_help:
    st.markdown(f"""
**1. Data yang dibutuhkan per sesi** (taruh di `{root}`, boleh dalam subfolder per peserta):

| File | Dari |
|---|---|
| `calibration_*.csv` | website, setelah kalibrasi |
| `test_*.csv` | website, setelah test grid |
| `test-evaluation_*_ridge.csv`, `_svr.csv`, `_mlp.csv` | website, setelah test grid |
| `*.tsv` | Tobii Pro Lab → Analyze → Data Export (Select all, TSV, Times of Interest "Recording gaze data" dicentang) |

Satu file TSV boleh berisi banyak rekaman. Rekaman Tobii dipasangkan dengan sesi website **otomatis berdasarkan waktu**,
jadi Pro Lab harus merekam selama test grid berjalan.

**2. Cara hitung**

- Gaze Tobii diinterpolasi ke waktu setiap frame webcam (celah maks. {an.MAX_GAP_MS:.0f} ms), lalu selisih waktunya
  dikoreksi dengan cross-correlation.
- Frame yang dinilai: ≥ 500 ms setelah titik muncul dan wajah valid (sama dengan website).
- **Error sudut (°)**: rata-rata per titik, lalu dirata-rata semua titik. Mata diasumsikan di depan pusat layar.
- **MEE (cm)**: jarak rata-rata titik prediksi ke acuan di layar.
- **MAE/RMSE x, y (cm)**: kesalahan per sumbu.
- **Coverage (%)**: frame test grid dengan wajah valid ÷ semua frame test grid.
- **Tobii vs target**: akurasi Tobii sendiri, sebagai batas acuan.

**3. Rekomendasi per kamera**: konfigurasi (resolusi × jarak) dengan error terkecil. Jika ≥ 3 peserta, konfigurasi yang
tidak berbeda signifikan (Friedman, Wilcoxon + koreksi Holm) dianggap setara, lalu dipilih coverage tertinggi, kemudian
resolusi paling ringan.

**4. Kolom penting di CSV website**: `camera_type`, `track_settings_video_w/h`, `viewing_distance_condition_cm`.
Isi pilihan kamera dan jarak dengan benar di halaman setup sebelum kalibrasi.
""")
