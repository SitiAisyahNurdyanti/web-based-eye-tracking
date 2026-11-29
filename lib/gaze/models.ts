// Satu pintu untuk ketiga model gaze di browser (Ridge, SVR, MLP).
// Parameter diambil dari GAZE_MODELS di config (hasil tuning pilot study).

import { GAZE_MODEL_KINDS, GAZE_MODELS, type GazeModelKind } from "@/lib/eyetracking/config";

import { fitMlp, predictMlp, type MlpModel } from "./mlp";
import { fitRidge, predictRidge, type RidgeModel } from "./ridge";
import { fitSvr, predictSvr, type SvrModel } from "./svr";

export type GazeModel = RidgeModel | SvrModel | MlpModel;

export function isGazeModelKind(v: unknown): v is GazeModelKind {
  return typeof v === "string" && (GAZE_MODEL_KINDS as string[]).includes(v);
}

export function fitGazeModel(kind: GazeModelKind, X: number[][], Y: number[][]): GazeModel {
  if (kind === "ridge") {
    const p = GAZE_MODELS.ridge;
    if (p.degree !== 1) throw new Error("Browser hanya mendukung Ridge linear (degree 1).");
    return fitRidge(X, Y, p.alpha);
  }
  if (kind === "svr") {
    const p = GAZE_MODELS.svr;
    return fitSvr(X, Y, p.C, p.epsilon, p.gamma);
  }
  const p = GAZE_MODELS.mlp;
  return fitMlp(X, Y, p.hiddenLayerSizes, p.alpha, p.activation);
}

// Tebakan posisi tatapan [x, y] dalam satuan 0-1 layar.
export function predictGaze(model: GazeModel, x: number[]): [number, number] {
  if (model.kind === "ridge-linear") return predictRidge(model, x);
  if (model.kind === "svr-rbf") return predictSvr(model, x);
  return predictMlp(model, x);
}
