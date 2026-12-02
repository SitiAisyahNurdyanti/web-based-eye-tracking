import {
  FaceLandmarker,
  FilesetResolver,
} from "@mediapipe/tasks-vision";

let faceLandmarkerPromise: Promise<FaceLandmarker> | null = null;

const MODEL_ASSET_PATH =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task";

// Satu instance dipakai bersama (satu webcam per sesi).
// GPU dicoba dulu; jika gagal (driver/browser tidak mendukung), pakai CPU.
export function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (!faceLandmarkerPromise) {
    faceLandmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm"
      );
      const options = {
        runningMode: "VIDEO" as const,
        numFaces: 1,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: true,
      };
      try {
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_ASSET_PATH, delegate: "GPU" },
          ...options,
        });
      } catch (gpuError) {
        console.warn("MediaPipe GPU gagal dijalankan, pindah ke CPU.", gpuError);
        return FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_ASSET_PATH, delegate: "CPU" },
          ...options,
        });
      }
    })();
    // Jika gagal total, izinkan percobaan ulang saat komponen dibuka lagi.
    faceLandmarkerPromise.catch(() => {
      faceLandmarkerPromise = null;
    });
  }
  return faceLandmarkerPromise;
}
