// SVR kernel RBF di browser, setara dengan pipeline sklearn di
// gaze-model/gaze_pipeline.py (make_svr):
//   StandardScaler()  ->  MultiOutputRegressor(SVR(kernel="rbf", C, epsilon, gamma))
// SVR hanya punya satu output, jadi target_x dan target_y dilatih terpisah
// (matriks kernel yang sama dipakai untuk keduanya).
//
// Solver = SMO seperti libsvm (yang dipakai sklearn): pemilihan pasangan
// variabel orde kedua (WSS3), toleransi 1e-3, tanpa shrinking (shrinking
// hanya mempercepat, tidak mengubah solusi). Masalah SVR konveks, jadi
// solusinya sama dengan sklearn sampai batas toleransi.
//
// File ini tanpa import, supaya bisa diuji langsung dengan Node.

export type SvrOutput = {
  // Koefisien dual (alpha - alpha*) untuk tiap support vector, dan intercept (= -rho).
  supportVectors: number[][];
  dualCoef: number[];
  intercept: number;
};

export type SvrModel = {
  kind: "svr-rbf";
  C: number;
  epsilon: number;
  gamma: number;
  featureMean: number[];
  featureScale: number[];
  outputs: SvrOutput[];
  nTrain: number;
};

const TAU = 1e-12;
const EPS_STOP = 1e-3;

function rbfKernelMatrix(Xs: number[][], gamma: number): Float64Array {
  const n = Xs.length;
  const K = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    K[i * n + i] = 1;
    for (let j = i + 1; j < n; j++) {
      let d2 = 0;
      for (let k = 0; k < Xs[i].length; k++) {
        const d = Xs[i][k] - Xs[j][k];
        d2 += d * d;
      }
      const v = Math.exp(-gamma * d2);
      K[i * n + j] = v;
      K[j * n + i] = v;
    }
  }
  return K;
}

// Epsilon-SVR untuk satu output. Formulasi libsvm dengan 2l variabel:
//   min 0.5 a'Qa + p'a,  y'a = 0,  0 <= a <= C
//   i < l : y = +1, p = eps - t_i      i >= l : y = -1, p = eps + t_i
//   Q_ij = y_i y_j K(i mod l, j mod l)
// Hasil: coef_i = a_i - a_{i+l}, f(x) = sum coef_i K(x_i, x) - rho.
function solveSvr(K: Float64Array, n: number, t: number[], C: number, eps: number) {
  const l2 = 2 * n;
  const y = new Int8Array(l2);
  const alpha = new Float64Array(l2);
  const G = new Float64Array(l2);
  for (let i = 0; i < n; i++) {
    y[i] = 1;
    y[i + n] = -1;
    G[i] = eps - t[i];
    G[i + n] = eps + t[i];
  }
  const isUpper = (i: number) => alpha[i] >= C;
  const isLower = (i: number) => alpha[i] <= 0;
  // Q_ik = y_i y_k K(i mod n, k mod n); QD = 1 untuk RBF.
  const q = (i: number, k: number) => y[i] * y[k] * K[(i % n) * n + (k % n)];

  const maxIter = Math.max(10_000_000, l2 > 2147483647 / 100 ? 2147483647 : 100 * l2);
  for (let iter = 0; iter < maxIter; iter++) {
    // Pilih i: pelanggar terbesar.
    let Gmax = -Infinity;
    let iIdx = -1;
    for (let k = 0; k < l2; k++) {
      if (y[k] === 1) {
        if (!isUpper(k) && -G[k] >= Gmax) {
          Gmax = -G[k];
          iIdx = k;
        }
      } else if (!isLower(k) && G[k] >= Gmax) {
        Gmax = G[k];
        iIdx = k;
      }
    }
    // Pilih j: penurunan objektif terbesar (orde kedua).
    let Gmax2 = -Infinity;
    let jIdx = -1;
    let objMin = Infinity;
    for (let k = 0; k < l2; k++) {
      if (y[k] === 1) {
        if (!isLower(k)) {
          const gd = Gmax + G[k];
          if (G[k] >= Gmax2) Gmax2 = G[k];
          if (gd > 0 && iIdx !== -1) {
            const quad = 2 - 2 * y[iIdx] * q(iIdx, k);
            const obj = -(gd * gd) / (quad > 0 ? quad : TAU);
            if (obj <= objMin) {
              jIdx = k;
              objMin = obj;
            }
          }
        }
      } else if (!isUpper(k)) {
        const gd = Gmax - G[k];
        if (-G[k] >= Gmax2) Gmax2 = -G[k];
        if (gd > 0 && iIdx !== -1) {
          const quad = 2 + 2 * y[iIdx] * q(iIdx, k);
          const obj = -(gd * gd) / (quad > 0 ? quad : TAU);
          if (obj <= objMin) {
            jIdx = k;
            objMin = obj;
          }
        }
      }
    }
    if (Gmax + Gmax2 < EPS_STOP || jIdx === -1) break;

    const i = iIdx;
    const j = jIdx;
    const Qij = q(i, j);
    const oldAi = alpha[i];
    const oldAj = alpha[j];
    if (y[i] !== y[j]) {
      let quad = 2 + 2 * Qij;
      if (quad <= 0) quad = TAU;
      const delta = (-G[i] - G[j]) / quad;
      const diff = alpha[i] - alpha[j];
      alpha[i] += delta;
      alpha[j] += delta;
      if (diff > 0) {
        if (alpha[j] < 0) {
          alpha[j] = 0;
          alpha[i] = diff;
        }
      } else if (alpha[i] < 0) {
        alpha[i] = 0;
        alpha[j] = -diff;
      }
      if (diff > 0) {
        if (alpha[i] > C) {
          alpha[i] = C;
          alpha[j] = C - diff;
        }
      } else if (alpha[j] > C) {
        alpha[j] = C;
        alpha[i] = C + diff;
      }
    } else {
      let quad = 2 - 2 * Qij;
      if (quad <= 0) quad = TAU;
      const delta = (G[i] - G[j]) / quad;
      const sum = alpha[i] + alpha[j];
      alpha[i] -= delta;
      alpha[j] += delta;
      if (sum > C) {
        if (alpha[i] > C) {
          alpha[i] = C;
          alpha[j] = sum - C;
        }
      } else if (alpha[j] < 0) {
        alpha[j] = 0;
        alpha[i] = sum;
      }
      if (sum > C) {
        if (alpha[j] > C) {
          alpha[j] = C;
          alpha[i] = sum - C;
        }
      } else if (alpha[i] < 0) {
        alpha[i] = 0;
        alpha[j] = sum;
      }
    }

    const dAi = alpha[i] - oldAi;
    const dAj = alpha[j] - oldAj;
    const ri = (i % n) * n;
    const rj = (j % n) * n;
    for (let k = 0; k < l2; k++) {
      const km = k % n;
      G[k] += y[k] * (y[i] * K[ri + km] * dAi + y[j] * K[rj + km] * dAj);
    }
  }

  // rho: rata-rata y*G pada variabel bebas (seperti libsvm).
  let ub = Infinity;
  let lb = -Infinity;
  let nFree = 0;
  let sumFree = 0;
  for (let k = 0; k < l2; k++) {
    const yG = y[k] * G[k];
    if (isUpper(k)) {
      if (y[k] === -1) ub = Math.min(ub, yG);
      else lb = Math.max(lb, yG);
    } else if (isLower(k)) {
      if (y[k] === 1) ub = Math.min(ub, yG);
      else lb = Math.max(lb, yG);
    } else {
      nFree++;
      sumFree += yG;
    }
  }
  const rho = nFree > 0 ? sumFree / nFree : (ub + lb) / 2;
  const coef = Array.from({ length: n }, (_, k) => alpha[k] - alpha[k + n]);
  return { coef, rho };
}

export function fitSvr(
  X: number[][],
  Y: number[][],
  C: number,
  epsilon: number,
  gamma: number
): SvrModel {
  const n = X.length;
  if (n < 2) throw new Error("Data latih terlalu sedikit.");
  const d = X[0].length;

  // StandardScaler: std populasi (ddof = 0); std 0 -> skala 1 seperti sklearn.
  const featureMean = Array.from({ length: d }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
  const featureScale = featureMean.map((m, j) => {
    const sd = Math.sqrt(X.reduce((s, r) => s + (r[j] - m) ** 2, 0) / n);
    return sd > 0 ? sd : 1;
  });
  const Xs = X.map((r) => r.map((v, j) => (v - featureMean[j]) / featureScale[j]));
  const K = rbfKernelMatrix(Xs, gamma);

  const outputs: SvrOutput[] = [];
  for (let k = 0; k < Y[0].length; k++) {
    const { coef, rho } = solveSvr(K, n, Y.map((r) => r[k]), C, epsilon);
    const supportVectors: number[][] = [];
    const dualCoef: number[] = [];
    coef.forEach((c, i) => {
      if (c !== 0) {
        supportVectors.push(Xs[i]);
        dualCoef.push(c);
      }
    });
    outputs.push({ supportVectors, dualCoef, intercept: -rho });
  }
  return { kind: "svr-rbf", C, epsilon, gamma, featureMean, featureScale, outputs, nTrain: n };
}

// Tebakan posisi tatapan [x, y] dalam satuan 0-1 layar.
export function predictSvr(model: SvrModel, x: number[]): [number, number] {
  const xs = x.map((v, j) => (v - model.featureMean[j]) / model.featureScale[j]);
  const out = model.outputs.map((o) => {
    let s = o.intercept;
    for (let i = 0; i < o.supportVectors.length; i++) {
      const sv = o.supportVectors[i];
      let d2 = 0;
      for (let k = 0; k < xs.length; k++) {
        const dd = xs[k] - sv[k];
        d2 += dd * dd;
      }
      s += o.dualCoef[i] * Math.exp(-model.gamma * d2);
    }
    return s;
  });
  return [out[0], out[1]];
}
