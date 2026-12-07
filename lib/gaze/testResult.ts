// Hasil test grid dalam bentuk region: model (dilatih dari kalibrasi) menebak
// setiap frame test, lalu dinilai per titik dan per frame.

import type { LogRow, SessionInfo } from "@/lib/eyetracking/types";

import { frameFeatures } from "./features";
import { predictGaze, type GazeModel } from "./models";
import { OneEuroFilter2D, type OneEuroParams } from "./oneEuro";
import {
  angularErrorDeg,
  hitCentered,
  medianPoint,
  regionOf,
  type PhysicalSetup,
  type Region,
  type RegionGrid,
} from "./region";
import { isTrainingRow } from "./training";

export type PointRegionResult = {
  pointId: number;
  target: [number, number];
  // Median tebakan selama titik ini (null jika tidak ada frame valid)
  pred: [number, number] | null;
  predRegion: Region | null;
  nFrames: number;
  hit: boolean | null;
  frameHitPct: number;
  errorDeg: number;
};

// Tebakan per frame (untuk CSV evaluasi & pencocokan dengan Tobii lewat waktu).
export type FrameGazePrediction = {
  frameIndex: number;
  timestampMs: number;
  pointId: number;
  targetX: number;
  targetY: number;
  predictedX: number;
  predictedY: number;
  predictedRegion: Region | null;
  hit: boolean;
  errorDeg: number;
};

export type TestRegionResult = {
  grid: RegionGrid;
  points: PointRegionResult[];
  framePredictions: FrameGazePrediction[];
  pointHitPct: number;
  frameHitPct: number;
  meanErrorDeg: number;
  // Presisi RMS sample-to-sample (derajat), rata-rata per titik.
  precisionRmsS2SDeg: number;
  nFrames: number;
  nTrain: number;
};

export function physicalSetupOf(session: SessionInfo): PhysicalSetup {
  return {
    widthCm: session.screenWidthCm,
    heightCm: (session.screenWidthCm * session.screenH) / session.screenW,
    distanceCm: session.viewingDistanceCm,
  };
}

export function computeTestRegionResult(
  rows: LogRow[],
  model: GazeModel,
  grid: RegionGrid,
  setup: PhysicalSetup,
  // Drift correction: offset dikurangkan dari setiap tebakan ([0, 0] = tebakan asli).
  offset: [number, number] = [0, 0],
  // One Euro filter pada tebakan (null = tanpa filter). Filter berjalan kausal
  // pada SEMUA frame face_valid sesuai urutan waktu (seperti real-time), lalu
  // yang dinilai tetap frame aturan A.
  filter: OneEuroParams | null = null
): TestRegionResult {
  // Frame yang dinilai: fase fixation + face_valid (sama dengan data latih).
  const byPoint = new Map<number, { target: [number, number]; preds: [number, number][] }>();
  const framePredictions: FrameGazePrediction[] = [];
  const euro = filter ? new OneEuroFilter2D(filter) : null;
  for (const row of rows) {
    const entry = byPoint.get(row.point.pointId) ?? {
      target: [row.point.x, row.point.y] as [number, number],
      preds: [],
    };
    byPoint.set(row.point.pointId, entry);
    const f = row.frame.faceValid ? frameFeatures(row.frame) : null;
    if (!f) continue;
    let raw = predictGaze(model, f);
    if (euro) raw = euro.filter(row.frame.timestamp, raw[0], raw[1]);
    if (!isTrainingRow(row)) continue;
    const p: [number, number] = [raw[0] - offset[0], raw[1] - offset[1]];
    entry.preds.push(p);
    framePredictions.push({
      frameIndex: row.frame.frameIndex,
      timestampMs: row.frame.timestamp,
      pointId: row.point.pointId,
      targetX: entry.target[0],
      targetY: entry.target[1],
      predictedX: p[0],
      predictedY: p[1],
      predictedRegion: regionOf(p[0], p[1], grid),
      hit: hitCentered(entry.target, p, grid),
      errorDeg: angularErrorDeg(entry.target, p, setup),
    });
  }

  let frameHits = 0;
  let nFrames = 0;
  let errSum = 0;
  const points: PointRegionResult[] = [...byPoint.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([pointId, { target, preds }]) => {
      let hits = 0;
      for (const p of preds) {
        if (hitCentered(target, p, grid)) hits++;
        errSum += angularErrorDeg(target, p, setup);
      }
      frameHits += hits;
      nFrames += preds.length;
      const pred = preds.length ? medianPoint(preds) : null;
      return {
        pointId,
        target,
        pred,
        predRegion: pred ? regionOf(pred[0], pred[1], grid) : null,
        nFrames: preds.length,
        hit: pred ? hitCentered(target, pred, grid) : null,
        frameHitPct: preds.length ? (100 * hits) / preds.length : NaN,
        errorDeg: pred ? angularErrorDeg(target, pred, setup) : NaN,
      };
    });

  // Presisi: RMS jarak sudut antar-frame berurutan di setiap titik, dirata-rata
  // antar titik (sama dengan point_quality() di notebook pilot).
  const s2s: number[] = [];
  for (const { preds } of byPoint.values()) {
    if (preds.length < 2) continue;
    let sq = 0;
    for (let i = 1; i < preds.length; i++) sq += angularErrorDeg(preds[i - 1], preds[i], setup) ** 2;
    s2s.push(Math.sqrt(sq / (preds.length - 1)));
  }

  const judged = points.filter((p) => p.hit !== null);
  return {
    grid,
    points,
    framePredictions,
    pointHitPct: judged.length ? (100 * judged.filter((p) => p.hit).length) / judged.length : NaN,
    frameHitPct: nFrames ? (100 * frameHits) / nFrames : NaN,
    meanErrorDeg: nFrames ? errSum / nFrames : NaN,
    precisionRmsS2SDeg: s2s.length ? s2s.reduce((a, b) => a + b, 0) / s2s.length : NaN,
    nFrames,
    nTrain: model.nTrain,
  };
}
