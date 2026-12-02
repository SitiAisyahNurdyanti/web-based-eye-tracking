// Ekspor model gaze (Ridge, SVR, MLP) ke JSON.
//
// Formatnya sama dengan build_bundle() di gaze-model/gaze_pipeline.py, sehingga
// tiap model di bundle["models"] bisa langsung dipakai di Python:
//   gp.predict_bundle_model(bundle["models"]["ridge"], X)
// Bagian "browser" adalah info tambahan yang tidak ada di bundle buatan Python.

import { GAZE_MODEL_KINDS, GAZE_MODELS, type GazeModelKind } from "@/lib/eyetracking/config";
import type { SessionInfo } from "@/lib/eyetracking/types";

import { FEATURE_NAMES, FEATURE_EYES } from "./features";
import type { GazeModel } from "./models";
import { trainGazeModel, type TrainingSet } from "./training";

// Sama dengan BUNDLE_VERSION di gaze_pipeline.py.
const BUNDLE_VERSION = 1;

export function exportGazeModel(model: GazeModel) {
  const scaler = { mean: model.featureMean, scale: model.featureScale };

  if (model.kind === "ridge-linear") {
    // Degree 1 = fitur asli, jadi matriks pangkatnya matriks identitas.
    const d = model.featureMean.length;
    const powers = Array.from({ length: d }, (_, i) =>
      Array.from({ length: d }, (_, j) => (i === j ? 1 : 0))
    );
    return {
      type: "poly_ridge",
      powers,
      scaler,
      coef: model.coef,
      intercept: model.intercept,
    };
  }

  if (model.kind === "svr-rbf") {
    return {
      type: "svr_rbf",
      scaler,
      outputs: model.outputs.map((o) => ({
        support_vectors: o.supportVectors,
        dual_coef: o.dualCoef,
        intercept: o.intercept,
        gamma: model.gamma,
      })),
    };
  }

  return {
    type: "mlp",
    scaler,
    activation: model.activation,
    weights: model.weights,
    biases: model.biases,
  };
}

// Melatih ketiga model dari data kalibrasi lalu menyusun bundle.
// Pelatihannya deterministik, jadi hasilnya sama dengan model di test grid.
// null jika frame latih terlalu sedikit.
export function buildModelBundle(set: TrainingSet, session: SessionInfo) {
  const models: Partial<Record<GazeModelKind, ReturnType<typeof exportGazeModel>>> = {};
  for (const kind of GAZE_MODEL_KINDS) {
    const model = trainGazeModel(set, kind);
    if (!model) return null;
    models[kind] = exportGazeModel(model);
  }

  const { ridge, svr, mlp } = GAZE_MODELS;
  return {
    version: BUNDLE_VERSION,
    created_at: new Date().toISOString(),
    participant_id: session.participantId,
    session_id: set.sessionId,
    features: { names: FEATURE_NAMES, align: true, eyes: FEATURE_EYES },
    screen: { w: session.screenW, h: session.screenH },
    params: {
      ridge: { degree: ridge.degree, alpha: ridge.alpha },
      svr: { C: svr.C, epsilon: svr.epsilon, gamma: svr.gamma },
      mlp: {
        hidden_layer_sizes: mlp.hiddenLayerSizes,
        alpha: mlp.alpha,
        activation: mlp.activation,
      },
    },
    models,
    metrics: {},
    n_train: set.X.length,
    browser: {
      calibration_layout: set.layoutId,
      training_rule: "A (phase=fixation & face_valid)",
      screen_width_cm: session.screenWidthCm,
      viewing_distance_cm: session.viewingDistanceCm,
      camera_type: session.camera.cameraType,
      video_w: session.camera.trackWidth ?? null,
      video_h: session.camera.trackHeight ?? null,
      frame_rate_fps: session.camera.trackFrameRate ?? null,
    },
  };
}
