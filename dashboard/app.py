"""
Dashboard perbandingan konfigurasi kamera untuk Web-Based Eye Tracking (Riset 2).

Jalankan dari folder repo:   streamlit run dashboard/app.py
Data = hasil ekspor notebook `Analisis_Konfigurasi_Kamera_Azmi.ipynb` (bagian 15).
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from plotly.subplots import make_subplots

import analysis as an
from analysis import CAM_COLOR, KAMERA, KODE_OF, KONFIG, LABEL, METRIK, RES_PATTERN, RESOLUSI, fmt, fmt_p

st.set_page_config(page_title="Dashboard Konfigurasi Kamera · Eye Tracking", page_icon=":material/visibility:",
                   layout="wide", initial_sidebar_state="expanded")

st.markdown("""
<style>
.block-container {padding-top: 2rem; padding-bottom: 3rem; max-width: 1400px;}
[data-testid="stMetricValue"] {font-size: 1.7rem;}
[data-testid="stMetricLabel"] p {font-size: .85rem; opacity: .8;}
.rm-grid {display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem;
          align-items: stretch; margin: .25rem 0 1rem 0;}
.rm-card {border: 1px solid rgba(128,128,128,.3); border-radius: .6rem; padding: 1.1rem 1.2rem;
          display: flex; flex-direction: column; gap: .5rem; height: 100%; box-sizing: border-box;}
.rm-card .label {font-size: .72rem; letter-spacing: .06em; text-transform: uppercase; opacity: .6; font-weight: 600;}
.rm-card .judul {font-size: 1.05rem; font-weight: 700; line-height: 1.3;}
.rm-card .angka {font-size: 1.9rem; font-weight: 700; line-height: 1.1; color: #7c5ce6;}
.rm-card .ket {font-size: .8rem; opacity: .65; margin-top: -.35rem;}
.rm-card p {margin: 0; font-size: .93rem; line-height: 1.55;}
.rm-card .kesimpulan {margin-top: auto; padding-top: .6rem; border-top: 1px solid rgba(128,128,128,.2);
                      font-size: .88rem; opacity: .85;}
</style>
""", unsafe_allow_html=True)

SEQ_BLUE = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]
INK_SOFT = "#888888"
ACCENT = "#7c5ce6"  # rata-rata / acuan Tobii, terbaca di tema terang dan gelap


# ================================================================== data
@st.cache_data(show_spinner="Memuat hasil analisis…")
def load(root: str, sig: float) -> dict:
    return an.load_all(Path(root))


@st.cache_data(show_spinner="Memuat data per frame…")
def load_frames(root: str, sig: float) -> pd.DataFrame:
    return an.load_frames(Path(root))


@st.cache_data(show_spinner=False)
def describe(root: str, sig: float, metrik: str) -> pd.DataFrame:
    return an.describe(load(root, sig)["sesi"], metrik)


@st.cache_data(show_spinner=False)
def pairs(root: str, sig: float, metrik: str, pasangan: tuple) -> pd.DataFrame:
    return an.pairwise(an.pivot(load(root, sig)["sesi"], metrik), list(pasangan))


@st.cache_data(show_spinner=False)
def per_kamera(root: str, sig: float, metrik: str) -> pd.DataFrame:
    """Rata-rata 720p & 1080p per peserta per kamera."""
    s = load(root, sig)["sesi"]
    return s.pivot_table(index="participant", columns="kamera", values=metrik, aggfunc="mean", observed=True)[KAMERA]


def resolve_root() -> Path | None:
    if "data_dir" not in st.session_state:
        found = an.find_data_dir()
        st.session_state.data_dir = str(found) if found else ""
    return an.find_data_dir(st.session_state.data_dir)


# ================================================================== gaya grafik
def style(fig: go.Figure, height=420, legend=True, **kw) -> go.Figure:
    base = dict(
        height=height, separators=",.", margin=dict(t=40, b=40, l=10, r=10),
        font=dict(family="system-ui, -apple-system, 'Segoe UI', sans-serif", size=13),
        hoverlabel=dict(font_size=13), bargap=0.35, barcornerradius=4,
        showlegend=legend, legend=dict(orientation="h", y=1.08, x=0, xanchor="left", title_text=""))
    fig.update_layout(**{**base, **kw})
    fig.update_xaxes(showgrid=False, zeroline=False)
    fig.update_yaxes(gridwidth=1, zeroline=False)
    return fig


def show(fig: go.Figure, key=None):
    st.plotly_chart(fig, use_container_width=True, key=key,
                    config={"displaylogo": False, "toImageButtonOptions": {"format": "png", "scale": 3}})


def bar_marker(kamera: str, resolusi: str, highlight=True) -> dict:
    c = CAM_COLOR[kamera]
    m = dict(color=c, line=dict(width=0), opacity=1 if highlight else 0.35)
    if RES_PATTERN[resolusi]:
        m["pattern"] = dict(shape=RES_PATTERN[resolusi], fgcolor="rgba(255,255,255,.75)", fillmode="overlay",
                            size=7, solidity=0.35)
    return m


def legend_kamera(fig: go.Figure):
    """Legenda: warna = kamera, arsiran = 720p."""
    for k in KAMERA:
        fig.add_trace(go.Bar(x=[None], y=[None], name=k, marker=dict(color=CAM_COLOR[k]), showlegend=True,
                             hoverinfo="skip"))
    fig.add_trace(go.Bar(x=[None], y=[None], name="arsiran = 720p", hoverinfo="skip",
                         marker=dict(color="#9a9a9a", pattern=dict(shape="/", fgcolor="rgba(255,255,255,.8)",
                                                                   fillmode="overlay", solidity=0.35))))


def metric_picker(key: str, label="Metrik", default="MAngE_deg") -> str:
    opts = list(METRIK)
    return st.selectbox(label, opts, index=opts.index(default), key=key,
                        format_func=lambda m: METRIK[m]["singkat"] + ("  · utama" if METRIK[m].get("utama") else ""),
                        help="MAngE adalah metrik utama. Metrik lain adalah pendukung.")


def table(df: pd.DataFrame, height=None, **kw):
    st.dataframe(df, hide_index=True, use_container_width=True, height=height, **kw)


def download(df: pd.DataFrame, name: str, label="Unduh CSV"):
    st.download_button(label, df.to_csv(index=False).encode("utf-8-sig"), name, "text/csv",
                       icon=":material/download:", key=f"dl_{name}")


def sig_badge(p) -> str:
    return "signifikan" if p < 0.05 else "tidak signifikan"


# ================================================================== halaman
def page_ringkasan():
    D = load(ROOT, SIG)
    s, mf = D["sesi"], D["manifest"]
    desc = describe(ROOT, SIG, "MAngE_deg")
    best = desc.loc[desc["mean"].idxmin()]
    worst = desc.loc[desc["mean"].idxmax()]
    tobii = s["MAngE_tobii_vs_target_deg"]

    st.title("Perbandingan Konfigurasi Kamera")
    st.caption(f"Web-based eye tracking (MediaPipe + model personal **SVR**) dibandingkan dengan **Tobii Pro Spark** "
               f"sebagai ground truth · {mf['n_peserta']} peserta × 6 konfigurasi · target 30 FPS · "
               f"jarak mata–layar 45–60 cm")

    c = st.columns([1.5, 1, 1, 1, 1.15])
    c[0].metric(f"Konfigurasi terbaik ({best['kode']})", best["konfigurasi"], border=True,
                help="Rata-rata Mean Angular Error terkecil terhadap Tobii.")
    c[1].metric("Error terbaik", f"{fmt(best['mean'])}°", f"{fmt(best['mean'] - worst['mean'])}° vs {worst['kode']}",
                delta_color="inverse", border=True,
                help=f"Terburuk: {worst['kode']} {worst['konfigurasi']} ({fmt(worst['mean'])}°).")
    c[2].metric("Peserta · sesi", f"{mf['n_peserta']} · {mf['n_sesi']}", border=True,
                help="Setiap peserta merekam keenam konfigurasi (desain within-subject).")
    c[3].metric("Frame dinilai", fmt(mf["n_frame_dinilai"], 0), border=True,
                help="Frame fase fixation dengan wajah terdeteksi dan pasangan Tobii tersedia.")
    c[4].metric("Akurasi Tobii (acuan)", f"{fmt(tobii.mean())}°", border=True,
                help="Error Tobii sendiri terhadap titik target. Ini batas bawah yang wajar untuk webcam.")

    # ---- grafik utama
    with st.container(border=True):
        h1, h2 = st.columns([3, 1])
        h1.subheader("Mean Angular Error per konfigurasi")
        urut = h2.segmented_control("Urutan", ["Per kamera", "Terbaik dulu"], default="Per kamera",
                                    key="rk_urut", label_visibility="collapsed")
        d = desc.sort_values("mean") if urut == "Terbaik dulu" else desc
        fig = go.Figure()
        for _, r in d.iterrows():
            fig.add_trace(go.Bar(
                x=[LABEL[r["konfigurasi"]]], y=[r["mean"]], showlegend=False,
                marker=bar_marker(r["kamera"], r["resolusi"]),
                error_y=dict(type="data", symmetric=False, array=[r["ci_hi"] - r["mean"]],
                             arrayminus=[r["mean"] - r["ci_lo"]], color=INK_SOFT, thickness=1.5, width=6),
                customdata=[[r["ci_lo"], r["ci_hi"], r["median"], r["sd"]]],
                hovertemplate="<b>%{x}</b><br>Rata-rata %{y:.2f}°<br>CI 95%% %{customdata[0]:.2f}–%{customdata[1]:.2f}°"
                              "<br>Median %{customdata[2]:.2f}° · SD %{customdata[3]:.2f}°<extra></extra>"))
        fig.add_hline(y=tobii.mean(), line=dict(color=ACCENT, width=2), layer="above",
                      annotation_text=f"akurasi Tobii {fmt(tobii.mean())}°", annotation_position="top right",
                      annotation_font_color=ACCENT, annotation_bgcolor="rgba(128,128,128,.15)")
        fig.add_annotation(x=LABEL[best["konfigurasi"]], y=best["ci_hi"], text="<b>terbaik</b>", showarrow=False,
                           yshift=14)
        legend_kamera(fig)
        style(fig, 430, yaxis_title="MAngE (°) · lebih kecil = lebih akurat",
              xaxis=dict(categoryorder="array", categoryarray=[LABEL[k] for k in d["konfigurasi"]]))
        fig.update_yaxes(rangemode="tozero")
        show(fig, "rk_bar")
        st.caption("Batang = rata-rata 30 peserta; garis = interval kepercayaan 95% (bootstrap). Warna = kamera, "
                   "arsiran = 720p, polos = 1080p. Arahkan kursor ke batang untuk melihat angkanya.")

    # ---- jawaban rumusan masalah
    st.subheader("Jawaban rumusan masalah")
    w = D["rm1_wilcoxon"]
    avg = w[w["kelompok"].str.startswith("rata-rata")].set_index("pasangan")
    art = D["art"].set_index("efek")
    rm2 = D["rm2"]
    rm2_avg = rm2[rm2["kelompok"].str.startswith("rata-rata")].iloc[0]
    rm2_cam = rm2[rm2["kelompok"] == "per kamera"]
    pk = D["peringkat"]
    setara = pk[pk["status"].str.startswith("setara")]["kode"].tolist()
    lebih_buruk = pk[pk["status"].str.startswith("lebih buruk")]["kode"].tolist()

    b100, b4k, bb = avg.loc["Brio 100 − Laptop"], avg.loc["Brio 4K − Laptop"], avg.loc["Brio 4K − Brio 100"]
    sel_lo = min(abs(b100["selisih_rata2"]), abs(b4k["selisih_rata2"]))
    sel_hi = max(abs(b100["selisih_rata2"]), abs(b4k["selisih_rata2"]))
    b4k_res = rm2_cam[rm2_cam["pasangan"].str.startswith("Brio 4K")].iloc[0]
    n_sv = len(D["sensitivitas"])
    kamera_ok = art.loc["kamera", "p"] < 0.05
    res_ok = art.loc["resolusi", "p"] < 0.05
    st.markdown(f"""<div class="rm-grid">
<div class="rm-card">
  <span class="label">RM1 · Pengaruh jenis kamera</span>
  <span class="judul">{"Jenis kamera berpengaruh nyata" if kamera_ok else "Jenis kamera tidak berpengaruh nyata"}</span>
  <span class="angka">{fmt(sel_lo, 1)}–{fmt(sel_hi, 1)}°</span>
  <span class="ket">error lebih kecil dengan Brio dibanding laptop</span>
  <p>Kamera eksternal <b>Brio 100</b> dan <b>Brio 4K</b> sama-sama lebih akurat daripada kamera bawaan laptop.
  Di antara kedua Brio sendiri, perbedaannya tidak nyata.</p>
  <p class="kesimpulan">Menggunakan webcam eksternal memberi peningkatan akurasi yang jelas.</p>
</div>
<div class="rm-card">
  <span class="label">RM2 · Pengaruh resolusi</span>
  <span class="judul">{"Resolusi berpengaruh nyata" if res_ok else "Resolusi tidak berpengaruh nyata"}</span>
  <span class="angka">{fmt(rm2_avg['selisih_rata2'])}°</span>
  <span class="ket">perubahan rata-rata dari 720p ke 1080p</span>
  <p>Menaikkan resolusi dari 720p ke 1080p tidak membuat akurasi lebih baik secara konsisten. Hanya Brio 4K yang
  cenderung membaik ({fmt(b4k_res['selisih_rata2'])}°), tetapi tidak signifikan.</p>
  <p class="kesimpulan">720p sudah cukup; resolusi lebih tinggi tidak menjamin hasil lebih akurat.</p>
</div>
<div class="rm-card">
  <span class="label">RM3 · Konfigurasi terbaik</span>
  <span class="judul">{best['konfigurasi']} ({best['kode']})</span>
  <span class="angka">{fmt(best['mean'])}°</span>
  <span class="ket">error rata-rata terkecil dari 6 konfigurasi</span>
  <p>Konfigurasi ini paling akurat dan tetap terbaik di semua {n_sv} versi analisis. Namun hasilnya setara dengan
  konfigurasi Brio lainnya ({', '.join(setara)}); yang jelas tertinggal hanya kamera laptop ({', '.join(lebih_buruk)}).</p>
  <p class="kesimpulan">Rekomendasi: Brio 4K 1080p, atau Brio lain bila tidak tersedia.</p>
</div>
</div>""", unsafe_allow_html=True)

    with st.expander("Lihat angka statistiknya", icon=":material/functions:"):
        st.markdown(f"""
| | Hasil uji |
|---|---|
| **RM1** | Brio 100 − Laptop {fmt(b100['selisih_rata2'])}° (p Holm {fmt_p(b100['p_holm'])}); Brio 4K − Laptop {fmt(b4k['selisih_rata2'])}° (p Holm {fmt_p(b4k['p_holm'])}); Brio 4K − Brio 100 {fmt(bb['selisih_rata2'])}° (p Holm {fmt_p(bb['p_holm'])}). ART ANOVA kamera F = {fmt(art.loc['kamera', 'F'])}, p {fmt_p(art.loc['kamera', 'p'])} |
| **RM2** | 1080p − 720p (rata-rata 3 kamera) {fmt(rm2_avg['selisih_rata2'])}°, p = {fmt_p(rm2_avg['p'])}. Per kamera: {'; '.join(f"{r['pasangan'].split(' 1080p')[0]} {fmt(r['selisih_rata2'])}° (p Holm {fmt_p(r['p_holm'])})" for _, r in rm2_cam.iterrows())}. ART ANOVA resolusi p = {fmt_p(art.loc['resolusi', 'p'])}, interaksi p = {fmt_p(art.loc['kamera:resolusi', 'p'])} |
| **RM3** | {best['kode']} signifikan lebih akurat daripada {', '.join(lebih_buruk)}; setara dengan {', '.join(setara)} (Wilcoxon + Holm) |
""")

    with st.expander("Cara membaca dashboard ini", icon=":material/help:"):
        st.markdown("""
- **Angka lebih kecil = lebih akurat** untuk semua metrik error. Untuk *coverage*, lebih besar lebih baik.
- **K1–K6** adalah kode konfigurasi: K1/K2 = Laptop 720p/1080p, K3/K4 = Brio 100, K5/K6 = Brio 4K.
- **p < 0,05** berarti perbedaannya nyata (signifikan), bukan kebetulan. **p<sub>Holm</sub>** sudah dikoreksi karena
  banyak perbandingan dilakukan sekaligus.
- Menu di samping: **Bandingkan konfigurasi** (antar-kamera, antar-resolusi, atau pilih sendiri),
  **Per peserta**, dan **Validitas & metode** (apakah perbandingannya adil).
""", unsafe_allow_html=True)


# ------------------------------------------------------------------
def forest(df: pd.DataFrame, satuan: str, nd: int, labels=None, lebih_kecil=True) -> go.Figure:
    """Selisih rata-rata berpasangan + CI 95%. Titik penuh = berbeda nyata (Holm)."""
    df = df.iloc[::-1]
    lab = labels[::-1] if labels else [f"{a} − {b}" for a, b in zip(df["A"], df["B"])]
    fig = go.Figure()
    fig.add_vline(x=0, line=dict(color=INK_SOFT, width=1.5))
    fig.add_trace(go.Scatter(
        x=df["selisih"], y=lab, mode="markers", showlegend=False,
        error_x=dict(type="data", symmetric=False, array=df["ci_hi"] - df["selisih"],
                     arrayminus=df["selisih"] - df["ci_lo"], color=INK_SOFT, thickness=2, width=0),
        marker=dict(size=13, color=[ACCENT if p < 0.05 else "rgba(0,0,0,0)" for p in df["p_holm"]],
                    line=dict(color=ACCENT, width=2)),
        customdata=np.stack([df["p_holm"], df["ci_lo"], df["ci_hi"]], axis=1),
        hovertemplate=f"<b>%{{y}}</b><br>selisih %{{x:.{nd}f}} {satuan}<br>CI 95%% %{{customdata[1]:.{nd}f}} – "
                      f"%{{customdata[2]:.{nd}f}}<br>p Holm %{{customdata[0]:.4f}}<extra></extra>"))
    style(fig, 90 + 60 * len(df), legend=False,
          xaxis_title=f"Selisih ({satuan}) · {'kiri dari 0 = A lebih akurat' if lebih_kecil else 'kanan dari 0 = A lebih tinggi'}")
    fig.update_yaxes(showgrid=False)
    fig.update_xaxes(showgrid=True)
    return fig


def kalimat_pasangan(r, info, nama=lambda k: k) -> str:
    """Satu kalimat sederhana untuk satu pasangan uji Wilcoxon."""
    nd, sat = info["nd"], info["satuan"]
    selisih = f"{fmt(abs(r['selisih']), nd)}{'' if sat == '°' else ' '}{sat}"
    if not r["signifikan"]:
        return f"**{nama(r['A'])}** dan **{nama(r['B'])}**: **setara** (selisih {selisih}, tidak berbeda nyata)"
    a_baik = (r["selisih"] < 0) == info["lebih_kecil"]
    win, lose = (r["A"], r["B"]) if a_baik else (r["B"], r["A"])
    kata = "lebih akurat" if info["lebih_kecil"] else "lebih tinggi"
    return f"**{nama(win)}** {kata} daripada **{nama(lose)}** (selisih {selisih}, **berbeda nyata**)"


def kotak_kesimpulan(judul: str, kalimat: list[str], nyata: bool):
    isi = f"**{judul}**\n\n" + "\n".join(f"- {k}" for k in kalimat)
    (st.success if nyata else st.info)(isi, icon=":material/check_circle:" if nyata else ":material/balance:")


def tabel_uji(pr: pd.DataFrame, info: dict, nama=lambda k: k):
    nd = info["nd"]
    t = pd.DataFrame({
        "Pasangan (A − B)": [f"{nama(a)} − {nama(b)}" for a, b in zip(pr["A"], pr["B"])],
        f"Selisih ({info['satuan']})": pr["selisih"].map(lambda v: fmt(v, nd)),
        "CI 95%": [f"{fmt(l, nd)} s.d. {fmt(h, nd)}" for l, h in zip(pr["ci_lo"], pr["ci_hi"])],
        "p Holm": pr["p_holm"].map(fmt_p), "Efek (r)": pr["r"].map(fmt),
        "A lebih kecil": [f"{a}/{n}" for a, n in zip(pr["a_lebih_kecil"], pr["n"])],
        "Kesimpulan": pr["signifikan"].map({True: "berbeda nyata", False: "setara"})})
    table(t)


def bar_rata(pv: pd.DataFrame, cols: list[str], info: dict, xlabel, key: str, height=360):
    nd = info["nd"]
    fig = go.Figure()
    for k in cols:
        kam, res = (k.rsplit(" ", 1) if k in KONFIG else (k, "1080p"))
        mu = pv[k].mean()
        lo, hi = an.bootstrap_ci(pv[k])
        fig.add_trace(go.Bar(
            x=[f"{xlabel(k)}<br><b>{fmt(mu, nd)}{'' if info['satuan'] == '°' else ' '}{info['satuan']}</b>"], y=[mu],
            marker=bar_marker(kam, res), showlegend=False,
            error_y=dict(type="data", symmetric=False, array=[hi - mu], arrayminus=[mu - lo],
                         color=INK_SOFT, thickness=1.5, width=6),
            hovertemplate=f"<b>{xlabel(k)}</b><br>rata-rata %{{y:.{nd}f}} {info['satuan']}"
                          f"<br>CI 95% {fmt(lo, nd)} – {fmt(hi, nd)}<extra></extra>"))
    style(fig, height, legend=False, yaxis_title=info["singkat"])
    if not info["lebih_kecil"]:
        fig.update_yaxes(range=[max(0, pv[cols].min().min() - 2), 101])
    else:
        fig.update_yaxes(rangemode="tozero")
    show(fig, key)


def garis_peserta(pv: pd.DataFrame, cols: list[str], info: dict, xlabel, key: str):
    nd = info["nd"]
    fig = go.Figure()
    for p, r in pv[cols].iterrows():
        fig.add_trace(go.Scatter(x=[xlabel(k) for k in cols], y=r.values, mode="lines+markers", showlegend=False,
                                 line=dict(color="rgba(140,140,140,.35)", width=1), marker=dict(size=4),
                                 hovertemplate=f"<b>{p}</b><br>%{{x}}: %{{y:.{nd}f}}<extra></extra>"))
    fig.add_trace(go.Scatter(x=[xlabel(k) for k in cols], y=pv[cols].mean().values, mode="lines+markers",
                             name="rata-rata", line=dict(color=ACCENT, width=3.5), marker=dict(size=11),
                             hovertemplate=f"rata-rata %{{x}}: %{{y:.{nd}f}}<extra></extra>"))
    style(fig, 380, yaxis_title=info["singkat"])
    fig.update_xaxes(type="category")
    show(fig, key)


# ------------------------------------------------------------------
def page_bandingkan():
    D = load(ROOT, SIG)
    s = D["sesi"]
    st.title("Bandingkan konfigurasi")
    st.caption("Pilih apa yang ingin dibandingkan. Kesimpulan di kotak berwarna dihitung langsung dari data "
               "30 peserta (uji Friedman dan Wilcoxon + koreksi Holm).")

    with st.container(border=True):
        c1, c2 = st.columns([3, 2])
        mode = c1.segmented_control("Yang ingin dibandingkan",
                                    ["Antar-kamera (RM1)", "Antar-resolusi (RM2)", "Pilih sendiri"],
                                    default="Antar-kamera (RM1)", key="bk_mode")
        with c2:
            m = metric_picker("bk_m")
        mode = mode or "Antar-kamera (RM1)"
        if mode.startswith("Antar-kamera"):
            basis = st.segmented_control("Pada resolusi", ["Gabungan 720p & 1080p", "720p", "1080p"],
                                         default="Gabungan 720p & 1080p", key="bk_basis") or "Gabungan 720p & 1080p"
        elif mode == "Pilih sendiri":
            a, b = st.columns([2, 1])
            kam = a.pills("Kamera", KAMERA, selection_mode="multi", default=KAMERA, key="bk_kam")
            res = b.pills("Resolusi", RESOLUSI, selection_mode="multi", default=RESOLUSI, key="bk_res")
            semua = sorted(s["participant"].unique())
            ps = st.multiselect("Peserta (kosongkan = semua peserta)", semua, key="bk_ps",
                                placeholder="Semua peserta")
    info = METRIK[m]
    st.caption(f"**{info['nama']} ({info['satuan']})**: {info['arti']} "
               f"{'Lebih kecil = lebih baik.' if info['lebih_kecil'] else 'Lebih besar = lebih baik.'}")

    if mode.startswith("Antar-kamera"):
        _antar_kamera(s, m, info, basis)
    elif mode.startswith("Antar-resolusi"):
        _antar_resolusi(s, m, info)
    else:
        _pilih_sendiri(s, m, info, kam, res, ps)


def _antar_kamera(s, m, info, basis):
    if basis.startswith("Gabungan"):
        pv = per_kamera(ROOT, SIG, m)
        cols = KAMERA
        nama = lambda k: k
    else:
        cols = [f"{k} {basis}" for k in KAMERA]
        pv = an.pivot(s, m, cols)
        nama = lambda k: k.rsplit(" ", 1)[0]
    pr = an.pairwise(pv, [(cols[1], cols[0]), (cols[2], cols[0]), (cols[2], cols[1])])
    fr = an.friedman(pv[cols])
    nyata = fr["p"] < 0.05
    kotak_kesimpulan(
        f"{'Jenis kamera berpengaruh nyata' if nyata else 'Jenis kamera tidak berpengaruh nyata'} "
        f"({'gabungan 720p & 1080p' if basis.startswith('Gabungan') else basis})",
        [kalimat_pasangan(r, info, nama) for _, r in pr.iterrows()], nyata)

    a, b = st.columns(2)
    with a, st.container(border=True):
        st.markdown(f"**Rata-rata {info['singkat']} per kamera**")
        bar_rata(pv, cols, info, nama, f"bk_k_bar_{basis}")
        st.caption("Garis tipis = interval kepercayaan 95%." +
                   (" Nilai gabungan = rata-rata 720p dan 1080p tiap peserta." if basis.startswith("Gabungan") else ""))
    with b, st.container(border=True):
        st.markdown("**Selisih antar-kamera**")
        show(forest(pr, info["satuan"], info["nd"], [f"{nama(x)} − {nama(y)}" for x, y in zip(pr["A"], pr["B"])],
                    info["lebih_kecil"]), f"bk_k_forest_{basis}")
        st.caption("Titik penuh = berbeda nyata, titik kosong = setara. Jika garis melewati 0, perbedaannya "
                   "tidak meyakinkan.")
    with st.expander("Lihat nilai tiap peserta", icon=":material/group:"):
        garis_peserta(pv, cols, info, nama, f"bk_k_line_{basis}")
        st.caption("Garis abu-abu = satu peserta, garis ungu = rata-rata.")
    with st.expander("Lihat angka uji statistik", icon=":material/functions:"):
        st.markdown(f"Friedman χ²({fr['df']}) = {fmt(fr['chi2'])}, p = {fmt_p(fr['p'])}, Kendall's W = "
                    f"{fmt(fr['W'])} (n = {fr['n']} peserta).")
        tabel_uji(pr, info, nama)


def _antar_resolusi(s, m, info):
    nd = info["nd"]
    pr = pairs(ROOT, SIG, m, tuple((f"{k} 1080p", f"{k} 720p") for k in KAMERA))
    pv_all = an.pivot(s, m)
    avg = an.wilcoxon_pair(pv_all[[f"{k} 1080p" for k in KAMERA]].mean(axis=1),
                           pv_all[[f"{k} 720p" for k in KAMERA]].mean(axis=1))
    nyata = bool(pr["signifikan"].any())
    sat = info["satuan"] if info["satuan"] == "°" else " " + info["satuan"]
    kal = []
    for _, r in pr.iterrows():
        cam = r["A"].rsplit(" ", 1)[0]
        baik = (r["selisih"] < 0) == info["lebih_kecil"]
        kal.append(f"**{cam}**: 1080p {'lebih baik' if baik else 'lebih buruk'} {fmt(abs(r['selisih']), nd)}{sat} "
                   f"daripada 720p, {'**berbeda nyata**' if r['signifikan'] else 'tidak berbeda nyata'}")
    kal.append(f"**Gabungan 3 kamera**: 1080p − 720p = {fmt(avg['selisih'], nd)}{sat} "
               f"(p = {fmt_p(avg['p'])}, {'berbeda nyata' if avg['p'] < 0.05 else 'tidak berbeda nyata'})")
    kotak_kesimpulan("Resolusi berpengaruh nyata pada sebagian kamera" if nyata else
                     "Resolusi tidak berpengaruh nyata: 1080p tidak terbukti lebih baik daripada 720p", kal, nyata)

    with st.container(border=True):
        st.markdown(f"**{info['singkat']}: 720p vs 1080p di setiap kamera**")
        fig = go.Figure()
        for r in RESOLUSI:
            ys, lo_, hi_ = [], [], []
            for k in KAMERA:
                x = pv_all[f"{k} {r}"]
                lo, hi = an.bootstrap_ci(x)
                ys.append(x.mean()); lo_.append(x.mean() - lo); hi_.append(hi - x.mean())
            fig.add_trace(go.Bar(
                x=KAMERA, y=ys, name=r, text=[f"{r}<br>{fmt(v, nd)}" for v in ys], textposition="inside",
                insidetextanchor="start", textfont=dict(color="white", size=12),
                marker=dict(color=[CAM_COLOR[k] for k in KAMERA],
                            pattern=dict(shape=RES_PATTERN[r], fgcolor="rgba(255,255,255,.75)", fillmode="overlay",
                                         size=7, solidity=0.35) if RES_PATTERN[r] else None),
                error_y=dict(type="data", symmetric=False, array=hi_, arrayminus=lo_, color=INK_SOFT,
                             thickness=1.5, width=5),
                hovertemplate=f"<b>%{{x}} {r}</b><br>%{{y:.{nd}f}} {info['satuan']}<extra></extra>"))
        style(fig, 400, legend=False, yaxis_title=info["singkat"], barmode="group", bargap=0.3, bargroupgap=0.08)
        if not info["lebih_kecil"]:
            fig.update_yaxes(range=[max(0, pv_all.min().min() - 2), 101])
        show(fig, "bk_r_bar")
        st.caption("Pasangan batang di tiap kamera: kiri berarsir = 720p, kanan polos = 1080p. "
                   "Garis tipis = interval kepercayaan 95%.")

    with st.container(border=True):
        st.markdown("**Perubahan tiap peserta dari 720p ke 1080p**")
        fig = make_subplots(rows=1, cols=3, subplot_titles=KAMERA, shared_yaxes=True, horizontal_spacing=0.04)
        for j, k in enumerate(KAMERA, start=1):
            pv = pv_all[[f"{k} 720p", f"{k} 1080p"]]
            for p, r in pv.iterrows():
                better = (r.iloc[1] < r.iloc[0]) if info["lebih_kecil"] else (r.iloc[1] > r.iloc[0])
                fig.add_trace(go.Scatter(
                    x=RESOLUSI, y=r.values, mode="lines+markers", showlegend=False,
                    line=dict(color=CAM_COLOR[k] if better else "rgba(140,140,140,.45)", width=1.2),
                    marker=dict(size=5), hovertemplate=f"{p}<br>%{{x}}: %{{y:.{nd}f}}<extra></extra>"),
                    row=1, col=j)
            fig.add_trace(go.Scatter(x=RESOLUSI, y=pv.mean().values, mode="lines+markers", showlegend=False,
                                     line=dict(color=ACCENT, width=3.5), marker=dict(size=10),
                                     hovertemplate="rata-rata %{x}: %{y:.2f}<extra></extra>"), row=1, col=j)
            n_b = int(((pv.iloc[:, 1] < pv.iloc[:, 0]) if info["lebih_kecil"] else (pv.iloc[:, 1] > pv.iloc[:, 0])).sum())
            fig.layout.annotations[j - 1].text = f"<b>{k}</b> · {n_b}/{len(pv)} membaik"
        style(fig, 420, legend=False)
        fig.update_yaxes(title_text=info["singkat"], row=1, col=1)
        fig.update_xaxes(type="category")
        show(fig, "bk_r_slope")
        st.caption("Garis berwarna = peserta yang membaik di 1080p, abu-abu = memburuk. Garis ungu = rata-rata. "
                   "Jika jumlah yang membaik dan memburuk hampir sama, resolusi tidak memberi efek yang konsisten.")
    with st.expander("Lihat angka uji statistik", icon=":material/functions:"):
        tabel_uji(pr, info)
        art = load(ROOT, SIG)["semua_metrik"]
        row = art[art["metrik"] == info["singkat"]]
        if len(row):
            r = row.iloc[0]
            st.caption(f"ART ANOVA dua faktor: kamera p {fmt_p(r['ART kamera p'])}, resolusi p "
                       f"{fmt_p(r['ART resolusi p'])}, interaksi kamera × resolusi p {fmt_p(r['ART interaksi p'])}.")


def _pilih_sendiri(s, m, info, kam, res, ps):
    nd = info["nd"]
    sel = [f"{k} {r}" for k in KAMERA for r in RESOLUSI if k in (kam or []) and r in (res or [])]
    if len(sel) < 2:
        st.info("Pilih minimal **dua konfigurasi**, misalnya 1 kamera × 2 resolusi atau 2 kamera × 1 resolusi.",
                icon=":material/touch_app:")
        return
    x = s[s["konfigurasi"].isin(sel)]
    if ps:
        x = x[x["participant"].isin(ps)]
    pv = x.pivot_table(index="participant", columns="konfigurasi", values=m, observed=True)[sel].dropna()
    n = len(pv)
    mean = pv.mean()
    best = mean.idxmin() if info["lebih_kecil"] else mean.idxmax()
    menang = (pv.idxmin(axis=1) if info["lebih_kecil"] else pv.idxmax(axis=1)).value_counts()

    if n >= 6:
        pr = an.pairwise(pv, [(a, b) for i, a in enumerate(sel) for b in sel[i + 1:]])
        nyata = bool(pr["signifikan"].any())
        kal = [f"Rata-rata terbaik: **{LABEL[best]}** ({fmt(mean[best], nd)} {info['satuan']}), terbaik untuk "
               f"{int(menang.get(best, 0))} dari {n} peserta."]
        kal += [kalimat_pasangan(r, info, LABEL.get) for _, r in pr.iterrows()]
        kotak_kesimpulan(f"{len(sel)} konfigurasi, {n} peserta", kal, nyata)
    else:
        pr = None
        st.info(f"Rata-rata terbaik: **{LABEL[best]}** ({fmt(mean[best], nd)} {info['satuan']}). "
                f"Uji statistik butuh minimal 6 peserta (sekarang {n}), jadi hanya angka rata-rata yang ditampilkan.",
                icon=":material/info:")

    a, b = st.columns([2, 3])
    with a, st.container(border=True):
        st.markdown(f"**Rata-rata {info['singkat']}**")
        bar_rata(pv, sel, info, lambda k: KODE_OF[k], "bk_s_bar", height=380)
        st.caption(" · ".join(f"{KODE_OF[k]} = {k}" for k in sel))
    with b, st.container(border=True):
        st.markdown("**Hasil tiap peserta**")
        urut = pv.mean(axis=1).sort_values(ascending=info["lebih_kecil"]).index
        fig = go.Figure()
        for p in urut:
            fig.add_trace(go.Scatter(x=[pv.loc[p].min(), pv.loc[p].max()], y=[p, p], mode="lines", showlegend=False,
                                     line=dict(color="rgba(140,140,140,.35)", width=1.5), hoverinfo="skip"))
        for k in sel:
            kk, rr = k.rsplit(" ", 1)
            fig.add_trace(go.Scatter(
                x=pv.loc[urut, k], y=list(urut), mode="markers", name=LABEL[k],
                marker=dict(size=10, color=CAM_COLOR[kk] if rr == "1080p" else "rgba(0,0,0,0)",
                            line=dict(color=CAM_COLOR[kk], width=2), symbol="circle" if rr == "1080p" else "diamond"),
                hovertemplate=f"%{{y}}<br>{LABEL[k]}: %{{x:.{nd}f}}<extra></extra>"))
        style(fig, max(320, 90 + 24 * n), xaxis_title=info["singkat"], yaxis=dict(autorange="reversed"))
        fig.update_xaxes(showgrid=True)
        fig.update_yaxes(showgrid=False, tickfont=dict(size=11))
        show(fig, "bk_s_dot")
        st.caption("Satu baris = satu peserta, diurutkan dari rata-rata terbaik. Lingkaran penuh = 1080p, "
                   "belah ketupat kosong = 720p.")
    if pr is not None:
        with st.expander("Lihat angka uji statistik", icon=":material/functions:"):
            if len(sel) >= 3:
                fr = an.friedman(pv)
                st.markdown(f"Friedman χ²({fr['df']}) = {fmt(fr['chi2'])}, p = {fmt_p(fr['p'])}, Kendall's W = "
                            f"{fmt(fr['W'])}.")
            tabel_uji(pr, info, LABEL.get)


# ------------------------------------------------------------------
def page_peserta():
    D = load(ROOT, SIG)
    s = D["sesi"]
    st.title("Hasil per peserta")
    st.caption("Setiap peserta merekam keenam konfigurasi, jadi bisa dilihat konfigurasi mana yang terbaik "
               "untuk tiap orang.")
    m = metric_picker("ps_m")
    info, nd = METRIK[m], METRIK[m]["nd"]
    pv = s.pivot_table(index="participant", columns="konfigurasi", values=m, observed=True)[KONFIG]
    best_of = pv.idxmin(axis=1) if info["lebih_kecil"] else pv.idxmax(axis=1)
    cnt = best_of.value_counts().reindex(KONFIG, fill_value=0)
    top = cnt.idxmax()
    brio = int(cnt[[k for k in KONFIG if not k.startswith("Laptop")]].sum())
    st.info(f"**{LABEL[top]}** paling sering menjadi yang terbaik ({cnt[top]} dari {len(pv)} peserta). "
            f"Secara keseluruhan, konfigurasi **Brio** menjadi yang terbaik untuk **{brio} dari {len(pv)} peserta**, "
            f"sedangkan kamera laptop hanya {len(pv) - brio}. Konfigurasi terbaik tidak sama untuk semua orang.",
            icon=":material/person_search:")

    a, b = st.columns([3, 2])
    with a, st.container(border=True):
        st.markdown(f"**{info['singkat']} tiap peserta × konfigurasi**")
        order = pv.mean(axis=1).sort_values(ascending=info["lebih_kecil"]).index
        z = pv.loc[order]
        fig = go.Figure(go.Heatmap(z=z.values, x=[KODE_OF[k] for k in KONFIG], y=z.index,
                                   colorscale=SEQ_BLUE if info["lebih_kecil"] else SEQ_BLUE[::-1], xgap=2, ygap=1,
                                   colorbar=dict(title=info["singkat"], thickness=12),
                                   customdata=np.array([[LABEL[k] for k in KONFIG]] * len(z)),
                                   hovertemplate="%{y}<br>%{customdata}<br>%{z:.2f}<extra></extra>"))
        fig.add_trace(go.Scatter(x=[KODE_OF[best_of[p]] for p in z.index], y=z.index, mode="markers",
                                 name="terbaik untuk peserta ini",
                                 marker=dict(symbol="star", size=10, color="#f2a600",
                                             line=dict(color="#444444", width=1)), hoverinfo="skip"))
        style(fig, 760, yaxis=dict(autorange="reversed", tickfont=dict(size=11)))
        fig.update_layout(legend=dict(y=1.04))
        show(fig, "ps_hm")
        st.caption("Makin gelap = makin besar error" + ("" if info["lebih_kecil"] else " (dibalik untuk coverage)") +
                   ". Peserta diurutkan dari rata-rata terbaik. Bintang = konfigurasi terbaik peserta itu. "
                   + " · ".join(f"{KODE_OF[k]} = {k}" for k in KONFIG))
    with b:
        with st.container(border=True):
            st.markdown("**Berapa kali tiap konfigurasi menjadi yang terbaik?**")
            fig = go.Figure()
            for k, v in cnt.items():
                kam, res = k.rsplit(" ", 1)
                fig.add_trace(go.Bar(y=[LABEL[k]], x=[v], orientation="h", marker=bar_marker(kam, res),
                                     showlegend=False, text=[v], textposition="outside", cliponaxis=False,
                                     hovertemplate=f"{LABEL[k]}: %{{x}} peserta<extra></extra>"))
            style(fig, 300, legend=False, xaxis_title="Jumlah peserta", yaxis=dict(autorange="reversed"))
            show(fig, "ps_cnt")
        with st.container(border=True):
            st.markdown("**Detail satu peserta**")
            p = st.selectbox("Peserta", sorted(pv.index), key="ps_p")
            r = pv.loc[p]
            fig = go.Figure()
            for k in KONFIG:
                kam, res = k.rsplit(" ", 1)
                fig.add_trace(go.Bar(x=[KODE_OF[k]], y=[r[k]], marker=bar_marker(kam, res), showlegend=False,
                                     hovertemplate=f"{LABEL[k]}<br>{p}: %{{y:.{nd}f}}<extra></extra>"))
            fig.add_trace(go.Scatter(x=[KODE_OF[k] for k in KONFIG], y=pv.mean().values, mode="markers",
                                     name="rata-rata 30 peserta",
                                     marker=dict(symbol="line-ew", size=26, line=dict(color=ACCENT, width=3)),
                                     hovertemplate=f"rata-rata %{{y:.{nd}f}}<extra></extra>"))
            style(fig, 300, yaxis_title=info["singkat"])
            show(fig, "ps_one")
            st.caption(f"Terbaik untuk {p}: **{LABEL[best_of[p]]}** ({fmt(r[best_of[p]], nd)} {info['satuan']}). "
                       f"Jarak duduk {fmt(s[s['participant'] == p]['jarak_cm'].iloc[0], 0)} cm.")

    with st.expander("Lihat rekaman gaze per frame (webcam vs Tobii)", icon=":material/timeline:"):
        c1, c2 = st.columns(2)
        names = sorted(pv.index)
        p2 = c1.selectbox("Peserta", names, key="ps_p2", index=names.index(st.session_state.get("ps_p", names[0])))
        k = c2.selectbox("Konfigurasi", KONFIG, index=5, key="ps_k", format_func=lambda x: LABEL[x])
        F = load_frames(ROOT, SIG)
        f = F[(F["participant"] == p2) & (F["konfigurasi"] == k)].sort_values("timestamp_ms")
        if f.empty:
            st.info("Tidak ada data frame untuk pilihan ini.")
        else:
            kam = k.rsplit(" ", 1)[0]
            t = (f["timestamp_ms"] - f["timestamp_ms"].min()) / 1000
            fig = make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=0.1,
                                subplot_titles=["Horizontal (0 = kiri, 1 = kanan)", "Vertikal (0 = atas, 1 = bawah)"])
            for i, ax in enumerate("xy", start=1):
                for col, nm, color, grp in [(f"target_{ax}", "Titik target", "#c2c2c2", "t"),
                                            (f"ref_{ax}", "Tobii (acuan)", ACCENT, "o"),
                                            (f"svr_{ax}", f"Webcam {kam}", CAM_COLOR[kam], "w")]:
                    fig.add_trace(go.Scatter(x=t, y=f[col], mode="markers", name=nm, legendgroup=grp,
                                             showlegend=i == 1, marker=dict(color=color, size=4),
                                             hovertemplate=f"{nm} %{{y:.3f}}<extra></extra>"), row=i, col=1)
            style(fig, 520)
            fig.update_layout(legend=dict(y=1.14), margin=dict(t=70))
            fig.update_xaxes(title_text="Waktu sejak titik pertama (detik)", row=2, col=1)
            show(fig, "ps_frame")
            st.caption(f"{fmt(len(f), 0)} frame dinilai, MAngE sesi ini "
                       f"{fmt(f.groupby('point_id')['MAngE_deg'].mean().mean())}°. Makin dekat titik webcam ke "
                       "titik Tobii, makin akurat. Hanya frame fase fixation dengan wajah terdeteksi.")


# ------------------------------------------------------------------
def page_validitas():
    D = load(ROOT, SIG)
    s, ak, sv = D["sesi"], D["akuisisi"], D["sensitivitas"]
    st.title("Validitas & metode")
    st.caption("Apakah perbandingannya adil dan hasilnya bisa dipercaya?")

    fr_tobii = an.friedman(an.pivot(s, "MAngE_tobii_vs_target_deg"))
    fps = ak.assign(kam=ak["konfigurasi"].str.rsplit(" ", n=1).str[0]).groupby("kam", sort=False)["fps_diproses"].mean()
    pb = D["pembersihan"].set_index(D["pembersihan"].columns[0]).iloc[:, 0]
    buang = next((v for k, v in pb.items() if "dibuang" in str(k)), np.nan)
    eu = D["efek_urutan"]
    p_urut = eu["p"].iloc[0] if len(eu) else np.nan
    n_k6 = int((sv["terbaik"] == best_kode()).sum())
    cocok = ak["setting_cocok_pct"].min()

    def kartu(label, judul, isi, ok=True):
        ikon = "✔" if ok else "!"
        return (f'<div class="rm-card"><span class="label">{ikon} {label}</span><span class="judul">{judul}</span>'
                f'<p>{isi}</p></div>')

    st.markdown('<div class="rm-grid">' + "".join([
        kartu("Pengaturan kamera", "Resolusi sesuai di semua sesi",
              f"Resolusi yang diterima cocok {fmt(cocok, 0)}% dengan yang diminta. FPS rata-rata: "
              + ", ".join(f"{k} {fmt(v, 1)}" for k, v in fps.items())
              + ". Brio 4K sedikit di bawah target 30 FPS (dicatat sebagai keterbatasan)."),
        kartu("Acuan Tobii", "Sama akuratnya di semua konfigurasi",
              f"Error Tobii terhadap titik target {fmt(s['MAngE_tobii_vs_target_deg'].mean())}°, tidak berbeda "
              f"antar-konfigurasi (p = {fmt_p(fr_tobii['p'])}). Jadi perbedaan error berasal dari kamera, bukan "
              "dari acuannya.", fr_tobii["p"] >= 0.05),
        kartu("Kebersihan data", f"{D['manifest']['n_sesi']} sesi lolos kriteria mutu",
              f"Hanya {fmt(buang, 2)}% frame yang dibuang karena wajah tidak terdeteksi. Wajah terdeteksi di "
              f"{fmt(s['coverage_pct'].mean(), 1)}% frame test."),
        kartu("Urutan perekaman", "Tidak memengaruhi hasil",
              f"Laptop selalu direkam pertama; urutan Brio diselang-seling. Sesi Brio yang direkam lebih akhir tidak "
              f"lebih akurat (p = {fmt_p(p_urut)}).", p_urut >= 0.05),
        kartu("Ketahanan hasil", f"{best_kode()} tetap terbaik di {n_k6} dari {len(sv)} versi analisis",
              "Konfigurasi terbaik tidak berubah walaupun cara hitungnya diganti (model lain, median, filter, "
              "acuan target, ukuran layar berbeda).", n_k6 == len(sv)),
    ]) + "</div>", unsafe_allow_html=True)

    with st.container(border=True):
        st.markdown("**Analisis sensitivitas: MAngE tiap konfigurasi pada 10 cara hitung**")
        fig = go.Figure()
        for kode in KODE_OF.values():
            k = an.KONFIG_OF[kode]
            kam, res = k.rsplit(" ", 1)
            fig.add_trace(go.Scatter(
                x=sv[kode], y=sv["versi"], mode="markers", name=LABEL[k],
                marker=dict(size=12, color=CAM_COLOR[kam] if res == "1080p" else "rgba(0,0,0,0)",
                            line=dict(color=CAM_COLOR[kam], width=2.5)),
                hovertemplate=f"<b>{LABEL[k]}</b><br>%{{y}}<br>%{{x:.2f}}°<extra></extra>"))
        style(fig, 120 + 44 * len(sv), xaxis_title="MAngE (°) · lebih kiri = lebih akurat",
              yaxis=dict(autorange="reversed"))
        fig.update_xaxes(showgrid=True)
        show(fig, "vd_sens")
        st.caption("Setiap baris = satu cara hitung. Lingkaran penuh = 1080p, kosong = 720p. Titik oranye penuh "
                   "(Brio 4K 1080p) selalu paling kiri.")

    a, b = st.columns(2)
    with a, st.container(border=True):
        st.markdown("""**Metrik yang dipakai**

| Metrik | Arti singkat |
|---|---|
| **MAngE (°)**, utama | Sudut antara arah pandang webcam dan Tobii; adil untuk jarak duduk 45–60 cm yang berbeda |
| MEE (px) | Jarak titik webcam ke titik Tobii di layar |
| MAE / RMSE X, Y (px) | Error kiri–kanan dan atas–bawah; RMSE peka terhadap lonjakan |
| Coverage (%) | Persentase frame yang wajahnya terdeteksi |

Error dirata-rata per titik (12 titik), lalu per sesi, lalu antarpeserta.""")
    with b, st.container(border=True):
        st.markdown("""**Uji statistik yang dipakai**

| Uji | Untuk apa |
|---|---|
| Shapiro–Wilk | Mengecek data normal atau tidak → sebagian tidak normal, jadi dipakai uji non-parametrik |
| Friedman | Ada perbedaan di antara ≥ 3 konfigurasi? |
| Wilcoxon + koreksi Holm | Pasangan mana yang berbeda nyata? |
| ART ANOVA | Efek kamera, resolusi, dan interaksinya sekaligus |

**p < 0,05** = berbeda nyata. Model: SVR personal, ground truth: Tobii Pro Spark.""")


def best_kode() -> str:
    return load(ROOT, SIG)["peringkat"]["kode"].iloc[0]


# ================================================================== navigasi
with st.sidebar:
    st.markdown("### :material/visibility: Eye Tracking · Riset 2")
    st.caption("Optimasi akuisisi citra: 3 kamera × 2 resolusi")

root_path = resolve_root()
with st.sidebar.expander("Sumber data", icon=":material/folder_open:", expanded=root_path is None):
    st.text_input("Folder hasil notebook", key="data_dir",
                  help="Folder `hasil analisis konfigurasi kamera` yang dibuat notebook (berisi dashboard_sesi.csv). "
                       "Bisa juga diatur lewat environment variable EYE_DASHBOARD_DATA.")
    root_path = an.find_data_dir(st.session_state.data_dir)
    if root_path:
        st.caption(f"Terbaca: `{root_path}`")
    if st.button("Muat ulang data", icon=":material/refresh:", use_container_width=True):
        st.cache_data.clear()
        st.rerun()

if root_path is None:
    st.title("Dashboard Konfigurasi Kamera")
    st.error("Folder hasil notebook belum ditemukan. Jalankan notebook `Analisis_Konfigurasi_Kamera_Azmi.ipynb` "
             "sampai bagian 15, lalu isi path folder `hasil analisis konfigurasi kamera` di sidebar "
             "(bagian **Sumber data**).", icon=":material/error:")
    st.stop()

ROOT = str(root_path)
SIG = max((root_path / f).stat().st_mtime for f in an.REQUIRED)

nav = st.navigation([
    st.Page(page_ringkasan, title="Ringkasan", icon=":material/dashboard:", default=True),
    st.Page(page_bandingkan, title="Bandingkan konfigurasi", icon=":material/compare_arrows:", url_path="bandingkan"),
    st.Page(page_peserta, title="Per peserta", icon=":material/group:", url_path="peserta"),
    st.Page(page_validitas, title="Validitas & metode", icon=":material/verified:", url_path="validitas"),
])
nav.run()
