// MLP regresi di browser, setara dengan pipeline sklearn di
// gaze-model/gaze_pipeline.py (make_mlp):
//   StandardScaler()  ->  MLPRegressor(hidden_layer_sizes, alpha, activation,
//                                      solver="lbfgs", max_iter=5000, random_state=0)
//
// - Bobot awal: Glorot uniform, diambil dari generator acak yang SAMA dengan
//   numpy RandomState(0) (MT19937), dengan urutan pengambilan yang sama
//   seperti sklearn. Jadi titik awal training identik dengan Python.
// - Fungsi yang diminimalkan sama dengan gradien sklearn:
//     J = sum((pred - y)^2) / (2n) + alpha * sum(W^2) / (2n)
// - Optimizer: L-BFGS (memori 10) + line search Wolfe, berhenti seperti
//   scipy L-BFGS-B: max|grad| <= 1e-4, perubahan relatif J <= 2.2e-9,
//   atau 5000 iterasi.
// MLP tidak konveks dan line search scipy sedikit berbeda, jadi bobot akhir
// bisa berbeda sedikit dari sklearn; akurasinya dicek pada data pilot.
//
// File ini tanpa import, supaya bisa diuji langsung dengan Node.

export type MlpActivation = "tanh" | "relu" | "logistic";

export type MlpModel = {
  kind: "mlp";
  hiddenLayerSizes: number[];
  alpha: number;
  activation: MlpActivation;
  featureMean: number[];
  featureScale: number[];
  // weights[l][i][j]: dari unit i lapisan l ke unit j lapisan l+1
  weights: number[][][];
  biases: number[][];
  nTrain: number;
  nIter: number;
};

// ---------- MT19937 (sama dengan numpy.random.RandomState) ----------
class MersenneTwister {
  private mt = new Uint32Array(624);
  private idx = 624;

  constructor(seed: number) {
    this.mt[0] = seed >>> 0;
    for (let i = 1; i < 624; i++) {
      const prev = this.mt[i - 1] ^ (this.mt[i - 1] >>> 30);
      this.mt[i] = (Math.imul(1812433253, prev) + i) >>> 0;
    }
  }

  private nextUint32(): number {
    if (this.idx >= 624) {
      for (let k = 0; k < 624; k++) {
        const y = (this.mt[k] & 0x80000000) | (this.mt[(k + 1) % 624] & 0x7fffffff);
        this.mt[k] = this.mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this.idx = 0;
    }
    let y = this.mt[this.idx++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  // numpy random_sample(): 53 bit dari dua angka 32 bit.
  random(): number {
    const a = this.nextUint32() >>> 5;
    const b = this.nextUint32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }

  uniform(low: number, high: number): number {
    return low + (high - low) * this.random();
  }
}

// ---------- jaringan ----------
function act(name: MlpActivation, z: number): number {
  if (name === "tanh") return Math.tanh(z);
  if (name === "relu") return z > 0 ? z : 0;
  return 1 / (1 + Math.exp(-z));
}

// Turunan dinyatakan dari nilai aktivasi a (seperti sklearn).
function actDeriv(name: MlpActivation, a: number): number {
  if (name === "tanh") return 1 - a * a;
  if (name === "relu") return a > 0 ? 1 : 0;
  return a * (1 - a);
}

type Layout = { sizes: number[]; wOff: number[]; bOff: number[]; total: number };

function makeLayout(sizes: number[]): Layout {
  // Urutan vektor parameter sama dengan sklearn _pack: semua W dulu, lalu semua b.
  const wOff: number[] = [];
  const bOff: number[] = [];
  let p = 0;
  for (let l = 0; l < sizes.length - 1; l++) {
    wOff.push(p);
    p += sizes[l] * sizes[l + 1];
  }
  for (let l = 0; l < sizes.length - 1; l++) {
    bOff.push(p);
    p += sizes[l + 1];
  }
  return { sizes, wOff, bOff, total: p };
}

// J dan gradiennya (backprop) untuk vektor parameter theta.
function lossGrad(
  theta: Float64Array,
  L: Layout,
  Xs: number[][],
  Y: number[][],
  alpha: number,
  activation: MlpActivation,
  grad: Float64Array
): number {
  const n = Xs.length;
  const nL = L.sizes.length;
  grad.fill(0);
  let loss = 0;
  const a: Float64Array[] = L.sizes.map((s) => new Float64Array(s));
  const delta: Float64Array[] = L.sizes.map((s) => new Float64Array(s));

  for (let r = 0; r < n; r++) {
    a[0].set(Xs[r]);
    for (let l = 0; l < nL - 1; l++) {
      const nin = L.sizes[l];
      const nout = L.sizes[l + 1];
      const w = L.wOff[l];
      const b = L.bOff[l];
      const last = l === nL - 2;
      for (let j = 0; j < nout; j++) {
        let z = theta[b + j];
        for (let i = 0; i < nin; i++) z += a[l][i] * theta[w + i * nout + j];
        a[l + 1][j] = last ? z : act(activation, z);
      }
    }
    // Output identitas + squared loss: delta = pred - y.
    const out = nL - 1;
    for (let j = 0; j < L.sizes[out]; j++) {
      const e = a[out][j] - Y[r][j];
      delta[out][j] = e;
      loss += e * e;
    }
    for (let l = nL - 2; l >= 0; l--) {
      const nin = L.sizes[l];
      const nout = L.sizes[l + 1];
      const w = L.wOff[l];
      const b = L.bOff[l];
      for (let j = 0; j < nout; j++) grad[b + j] += delta[l + 1][j];
      for (let i = 0; i < nin; i++) {
        let s = 0;
        for (let j = 0; j < nout; j++) {
          grad[w + i * nout + j] += a[l][i] * delta[l + 1][j];
          s += theta[w + i * nout + j] * delta[l + 1][j];
        }
        if (l > 0) delta[l][i] = s * actDeriv(activation, a[l][i]);
      }
    }
  }

  let reg = 0;
  for (let l = 0; l < nL - 1; l++) {
    const w = L.wOff[l];
    const cnt = L.sizes[l] * L.sizes[l + 1];
    for (let k = w; k < w + cnt; k++) {
      reg += theta[k] * theta[k];
      grad[k] += alpha * theta[k];
    }
  }
  for (let k = 0; k < L.total; k++) grad[k] /= n;
  return loss / (2 * n) + (alpha * reg) / (2 * n);
}

// ---------- L-BFGS ----------
const dot = (u: Float64Array, v: Float64Array) => {
  let s = 0;
  for (let i = 0; i < u.length; i++) s += u[i] * v[i];
  return s;
};

type Fn = (x: Float64Array, g: Float64Array) => number;

// Line search Wolfe kuat (Nocedal & Wright, alg. 3.5/3.6), c1 = 1e-3, c2 = 0.9 seperti scipy.
function lineSearch(fn: Fn, x: Float64Array, f0: number, g0: Float64Array, d: Float64Array, step0: number) {
  const c1 = 1e-3;
  const c2 = 0.9;
  const dg0 = dot(g0, d);
  const xt = new Float64Array(x.length);
  const gt = new Float64Array(x.length);
  let evals = 0;
  let lastStep = NaN;
  const evalAt = (s: number) => {
    lastStep = s;
    for (let i = 0; i < x.length; i++) xt[i] = x[i] + s * d[i];
    evals++;
    const f = fn(xt, gt);
    return { f, dg: dot(gt, d) };
  };

  let sPrev = 0;
  let fPrev = f0;
  let dgPrev = dg0;
  let s = step0;
  const zoom = (lo: number, flo: number, dglo: number, hi: number, fhi: number, dghi: number) => {
    for (let k = 0; k < 30; k++) {
      // Interpolasi kubik, aman dengan batas ke tengah selang.
      const d1 = dglo + dghi - (3 * (flo - fhi)) / (lo - hi);
      const d2sq = d1 * d1 - dglo * dghi;
      let sj = (lo + hi) / 2;
      if (d2sq >= 0) {
        const d2 = Math.sign(hi - lo) * Math.sqrt(d2sq);
        const c = hi - (hi - lo) * ((dghi + d2 - d1) / (dghi - dglo + 2 * d2));
        const a = Math.min(lo, hi);
        const b = Math.max(lo, hi);
        const margin = 0.1 * (b - a);
        if (Number.isFinite(c) && c > a + margin && c < b - margin) sj = c;
      }
      const r = evalAt(sj);
      if (r.f > f0 + c1 * sj * dg0 || r.f >= flo) {
        hi = sj;
        fhi = r.f;
        dghi = r.dg;
      } else {
        if (Math.abs(r.dg) <= -c2 * dg0) return { s: sj, f: r.f };
        if (r.dg * (hi - lo) >= 0) {
          hi = lo;
          fhi = flo;
          dghi = dglo;
        }
        lo = sj;
        flo = r.f;
        dglo = r.dg;
      }
      if (Math.abs(hi - lo) < 1e-14) break;
    }
    const r = evalAt(lo);
    return { s: lo, f: r.f };
  };

  for (let k = 0; k < 20; k++) {
    const r = evalAt(s);
    let res: { s: number; f: number } | null = null;
    if (r.f > f0 + c1 * s * dg0 || (k > 0 && r.f >= fPrev)) {
      res = zoom(sPrev, fPrev, dgPrev, s, r.f, r.dg);
    } else if (Math.abs(r.dg) <= -c2 * dg0) {
      res = { s, f: r.f };
    } else if (r.dg >= 0) {
      res = zoom(s, r.f, r.dg, sPrev, fPrev, dgPrev);
    }
    if (res) {
      if (lastStep !== res.s) evalAt(res.s); // pastikan xt/gt = titik terpilih
      return { s: res.s, f: res.f, x: xt, g: gt, evals };
    }
    sPrev = s;
    fPrev = r.f;
    dgPrev = r.dg;
    s *= 2;
  }
  return { s, f: fPrev, x: xt, g: gt, evals };
}

function lbfgs(fn: Fn, x0: Float64Array, maxIter: number, maxFun: number) {
  const m = 10;
  const gtol = 1e-4;
  const ftol = 1e7 * 2.220446049250313e-16;
  let x = Float64Array.from(x0);
  let g = new Float64Array(x.length);
  let f = fn(x, g);
  let nFun = 1;
  const S: Float64Array[] = [];
  const Yv: Float64Array[] = [];
  let iter = 0;

  while (iter < maxIter && nFun < maxFun) {
    let gmax = 0;
    for (let i = 0; i < g.length; i++) gmax = Math.max(gmax, Math.abs(g[i]));
    if (gmax <= gtol) break;

    // Arah: dua-loop recursion.
    const q = Float64Array.from(g);
    const al: number[] = [];
    for (let k = S.length - 1; k >= 0; k--) {
      const rho = 1 / dot(Yv[k], S[k]);
      const a = rho * dot(S[k], q);
      al[k] = a;
      for (let i = 0; i < q.length; i++) q[i] -= a * Yv[k][i];
    }
    if (S.length) {
      const k = S.length - 1;
      const gamma = dot(S[k], Yv[k]) / dot(Yv[k], Yv[k]);
      for (let i = 0; i < q.length; i++) q[i] *= gamma;
    }
    for (let k = 0; k < S.length; k++) {
      const rho = 1 / dot(Yv[k], S[k]);
      const b = rho * dot(Yv[k], q);
      for (let i = 0; i < q.length; i++) q[i] += S[k][i] * (al[k] - b);
    }
    const d = q.map((v) => -v);
    if (dot(d, g) >= 0) {
      // Bukan arah turun: ulang dari steepest descent.
      S.length = 0;
      Yv.length = 0;
      for (let i = 0; i < d.length; i++) d[i] = -g[i];
    }

    const step0 = S.length === 0 ? Math.min(1 / Math.sqrt(dot(d, d)), 1e10) : 1;
    const ls = lineSearch(fn, x, f, g, d, step0);
    nFun += ls.evals;
    iter++;

    const s = new Float64Array(x.length);
    const yv = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) {
      s[i] = ls.x[i] - x[i];
      yv[i] = ls.g[i] - g[i];
    }
    const fOld = f;
    x = Float64Array.from(ls.x);
    g = Float64Array.from(ls.g);
    f = ls.f;
    if (dot(s, yv) > 2.2e-16 * dot(yv, yv)) {
      S.push(s);
      Yv.push(yv);
      if (S.length > m) {
        S.shift();
        Yv.shift();
      }
    }
    if ((fOld - f) / Math.max(Math.abs(fOld), Math.abs(f), 1) <= ftol) break;
  }
  return { x, f, iter };
}

export function fitMlp(
  X: number[][],
  Y: number[][],
  hiddenLayerSizes: readonly number[],
  alpha: number,
  activation: MlpActivation = "tanh",
  randomState = 0,
  maxIter = 5000
): MlpModel {
  const n = X.length;
  if (n < 2) throw new Error("Data latih terlalu sedikit.");
  const d = X[0].length;

  const featureMean = Array.from({ length: d }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
  const featureScale = featureMean.map((m, j) => {
    const sd = Math.sqrt(X.reduce((s, r) => s + (r[j] - m) ** 2, 0) / n);
    return sd > 0 ? sd : 1;
  });
  const Xs = X.map((r) => r.map((v, j) => (v - featureMean[j]) / featureScale[j]));

  const sizes = [d, ...hiddenLayerSizes, Y[0].length];
  const L = makeLayout(sizes);
  const theta = new Float64Array(L.total);

  // Inisialisasi seperti sklearn _init_coef: per lapisan W (baris demi baris), lalu b.
  const rng = new MersenneTwister(randomState);
  const factor = activation === "logistic" ? 2 : 6;
  for (let l = 0; l < sizes.length - 1; l++) {
    const bound = Math.sqrt(factor / (sizes[l] + sizes[l + 1]));
    const cnt = sizes[l] * sizes[l + 1];
    for (let k = 0; k < cnt; k++) theta[L.wOff[l] + k] = rng.uniform(-bound, bound);
    for (let k = 0; k < sizes[l + 1]; k++) theta[L.bOff[l] + k] = rng.uniform(-bound, bound);
  }

  const fn: Fn = (x, g) => lossGrad(x, L, Xs, Y, alpha, activation, g);
  const res = lbfgs(fn, theta, maxIter, 15000);

  const weights: number[][][] = [];
  const biases: number[][] = [];
  for (let l = 0; l < sizes.length - 1; l++) {
    const nin = sizes[l];
    const nout = sizes[l + 1];
    weights.push(
      Array.from({ length: nin }, (_, i) =>
        Array.from(res.x.subarray(L.wOff[l] + i * nout, L.wOff[l] + (i + 1) * nout))
      )
    );
    biases.push(Array.from(res.x.subarray(L.bOff[l], L.bOff[l] + nout)));
  }
  return {
    kind: "mlp",
    hiddenLayerSizes: [...hiddenLayerSizes],
    alpha,
    activation,
    featureMean,
    featureScale,
    weights,
    biases,
    nTrain: n,
    nIter: res.iter,
  };
}

// Tebakan posisi tatapan [x, y] dalam satuan 0-1 layar.
export function predictMlp(model: MlpModel, x: number[]): [number, number] {
  let a = x.map((v, j) => (v - model.featureMean[j]) / model.featureScale[j]);
  const nL = model.weights.length;
  for (let l = 0; l < nL; l++) {
    const W = model.weights[l];
    const b = model.biases[l];
    const next = b.map((bj, j) => {
      let z = bj;
      for (let i = 0; i < a.length; i++) z += a[i] * W[i][j];
      return l === nL - 1 ? z : act(model.activation, z);
    });
    a = next;
  }
  return [a[0], a[1]];
}

// Untuk pengujian: n angka pertama generator (bandingkan dengan numpy).
export function mtSample(seed: number, n: number): number[] {
  const rng = new MersenneTwister(seed);
  return Array.from({ length: n }, () => rng.random());
}
