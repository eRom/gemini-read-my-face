"use client";

import type { FaceLandmarker as FaceLandmarkerType, FaceLandmarkerResult } from "@mediapipe/tasks-vision";
import {
  CALLOUT_MP_LANDMARKS,
  MESH_LANDMARK_INDICES,
} from "./face-mesh-topology";
import {
  METRIC_CONFIG,
  type AnchorPoints,
  type ExpressionFamily,
  type FamilyWeights,
  type MetricId,
  type MetricValues,
  type TrackingFrame,
} from "./types";

const MEDIAPIPE_WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm";
const FACE_LANDMARKER_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

let sharedVideoLandmarker: FaceLandmarkerType | null = null;
let sharedImageLandmarker: FaceLandmarkerType | null = null;
let loadingVideoPromise: Promise<FaceLandmarkerType> | null = null;
let loadingImagePromise: Promise<FaceLandmarkerType> | null = null;

async function createLandmarker(runningMode: "VIDEO" | "IMAGE"): Promise<FaceLandmarkerType> {
  const vision = await import("@mediapipe/tasks-vision");
  const filesetResolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);

  const options = {
    baseOptions: {
      modelAssetPath: FACE_LANDMARKER_MODEL,
      delegate: "GPU" as const,
    },
    runningMode,
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
    minFaceDetectionConfidence: 0.45,
    minFacePresenceConfidence: 0.45,
    minTrackingConfidence: 0.45,
  };

  try {
    return await vision.FaceLandmarker.createFromOptions(filesetResolver, options);
  } catch {
    // Fallback to CPU delegate if WebGL/GPU fails
    return await vision.FaceLandmarker.createFromOptions(filesetResolver, {
      ...options,
      baseOptions: {
        modelAssetPath: FACE_LANDMARKER_MODEL,
        delegate: "CPU",
      },
    });
  }
}

export async function getVideoLandmarker(): Promise<FaceLandmarkerType> {
  if (sharedVideoLandmarker) return sharedVideoLandmarker;
  if (!loadingVideoPromise) {
    loadingVideoPromise = createLandmarker("VIDEO").then((lm) => {
      sharedVideoLandmarker = lm;
      return lm;
    });
  }
  return loadingVideoPromise;
}

export async function getImageLandmarker(): Promise<FaceLandmarkerType> {
  if (sharedImageLandmarker) return sharedImageLandmarker;
  if (!loadingImagePromise) {
    loadingImagePromise = createLandmarker("IMAGE").then((lm) => {
      sharedImageLandmarker = lm;
      return lm;
    });
  }
  return loadingImagePromise;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function getBlendshapeMap(result: FaceLandmarkerResult): Record<string, number> {
  const map: Record<string, number> = {};
  const categories = result.faceBlendshapes?.[0]?.categories;
  if (!categories) return map;
  for (const cat of categories) {
    map[cat.categoryName] = cat.score;
  }
  return map;
}

function extractPose(result: FaceLandmarkerResult): { yaw: number; pitch: number; roll: number } {
  const mat = result.facialTransformationMatrixes?.[0]?.data;
  if (!mat || mat.length < 16) return { yaw: 0, pitch: 0, roll: 0 };
  // Column-major 4x4 rotation submatrix
  const r00 = mat[0];
  const r10 = mat[1];
  const r20 = mat[2];
  const r21 = mat[6];
  const r22 = mat[10];
  const pitch = Math.atan2(r21, r22);
  const yaw = Math.atan2(-r20, Math.hypot(r21, r22));
  const roll = Math.atan2(r10, r00);
  return { yaw, pitch, roll };
}

/**
 * Converts MediaPipe FaceLandmarkerResult into our normalized TrackingFrame.
 */
export function resultToTrackingFrame(
  result: FaceLandmarkerResult,
  timestampSec: number,
  aspectRatio = 16 / 9
): TrackingFrame | null {
  const landmarks = result.faceLandmarks?.[0];
  if (!landmarks || landmarks.length < 468) return null;

  const bs = getBlendshapeMap(result);
  const g = (name: string) => bs[name] ?? 0;

  // Compute the 6 surgical HUD metrics
  const cornerLift = clamp01(
    Math.max(g("mouthSmileLeft"), g("mouthSmileRight")) * 0.7 +
      ((g("mouthSmileLeft") + g("mouthSmileRight")) * 0.5) * 0.4 +
      ((g("cheekSquintLeft") + g("cheekSquintRight")) * 0.5) * 0.25
  );

  const browHeight = clamp01(
    g("browInnerUp") * 0.55 +
      Math.max(g("browOuterUpLeft"), g("browOuterUpRight")) * 0.75
  );

  const browTension = clamp01(
    ((g("browDownLeft") + g("browDownRight")) * 0.5) * 1.15 +
      ((g("noseSneerLeft") + g("noseSneerRight")) * 0.5) * 0.35
  );

  const squintStrength = clamp01(
    ((g("eyeSquintLeft") + g("eyeSquintRight")) * 0.5) * 1.1 +
      ((g("eyeBlinkLeft") + g("eyeBlinkRight")) * 0.5) * 0.35
  );
  // Eyelid gap is high when eyes are wide open, low when squinting/closing
  const eyeWide = (g("eyeWideLeft") + g("eyeWideRight")) * 0.5;
  const eyelidGap = clamp01(0.58 + eyeWide * 0.55 - squintStrength * 0.78);

  const jawOpening = clamp01(g("jawOpen") * 1.35);

  const lipRounding = clamp01(
    g("mouthPucker") * 0.95 +
      g("mouthFunnel") * 0.85 +
      ((g("mouthPressLeft") + g("mouthPressRight")) * 0.5) * 0.35
  );

  const metrics: MetricValues = {
    cornerLift,
    browHeight,
    browTension,
    eyelidGap,
    jawOpening,
    lipRounding,
  };

  // Compute raw activations for the 5 stacked streamgraph families
  const rawSmile = Math.pow(cornerLift, 0.85) * 1.35;
  const rawBrowLift = Math.pow(browHeight, 0.85) * 1.25;
  const rawSquint = Math.pow(Math.max(squintStrength, browTension * 0.95), 0.85) * 1.25;
  const rawLipShape = Math.pow(Math.max(jawOpening, lipRounding), 0.85) * 1.15;

  const activeSum = rawSmile + rawBrowLift + rawSquint + rawLipShape;
  const rawRest = Math.max(0.06, 0.42 - activeSum * 0.28);

  const total = rawSmile + rawBrowLift + rawSquint + rawLipShape + rawRest;
  const weights: FamilyWeights = {
    smile: rawSmile / total,
    browLift: rawBrowLift / total,
    squint: rawSquint / total,
    lipShape: rawLipShape / total,
    rest: rawRest / total,
  };

  // Determine dominant metric & family
  const metricScores: [MetricId, number][] = [
    ["cornerLift", cornerLift * 1.05],
    ["browHeight", browHeight * 1.0],
    ["browTension", browTension * 1.05],
    ["eyelidGap", Math.abs(eyelidGap - 0.58) * 1.4 + squintStrength * 0.45],
    ["jawOpening", jawOpening * 0.98],
    ["lipRounding", lipRounding * 0.98],
  ];
  metricScores.sort((a, b) => b[1] - a[1]);
  const dominantMetric = metricScores[0][0];

  const familyScores: [ExpressionFamily, number][] = [
    ["smile", weights.smile],
    ["browLift", weights.browLift],
    ["squint", weights.squint],
    ["lipShape", weights.lipShape],
    ["rest", weights.rest * 0.65],
  ];
  familyScores.sort((a, b) => b[1] - a[1]);
  const dominantFamily = familyScores[0][0];

  // Extract video-space anchors for the left-side callout line
  const pick = (mpIdx: number) => ({
    x: landmarks[mpIdx].x,
    y: landmarks[mpIdx].y,
  });

  const anchors: AnchorPoints = {
    mouthCorner: pick(CALLOUT_MP_LANDMARKS.mouthCorner),
    browOuter: pick(CALLOUT_MP_LANDMARKS.browOuter),
    browInner: pick(CALLOUT_MP_LANDMARKS.browInner),
    eyelid: pick(CALLOUT_MP_LANDMARKS.eyelid),
    jaw: pick(CALLOUT_MP_LANDMARKS.jaw),
    lipCenter: pick(CALLOUT_MP_LANDMARKS.lipCenter),
  };

  // Normalize curated 92 mesh vertices into centered [-1..1] face space
  // Center on nose bridge/mid-face and scale by face height (forehead 10 -> chin 152)
  const top = landmarks[10];
  const chin = landmarks[152];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  const cx = (leftCheek.x + rightCheek.x) * 0.5;
  const cy = (top.y + chin.y) * 0.5;
  const cz = (top.z + chin.z) * 0.5;
  const faceHeight = Math.max(
    0.08,
    Math.hypot((chin.x - top.x) * aspectRatio, chin.y - top.y)
  );
  const scale = 1.62 / faceHeight;

  const mesh: number[] = new Array(MESH_LANDMARK_INDICES.length * 3);
  for (let i = 0; i < MESH_LANDMARK_INDICES.length; i++) {
    const lm = landmarks[MESH_LANDMARK_INDICES[i]];
    mesh[i * 3] = Math.round((lm.x - cx) * aspectRatio * scale * 1000) / 1000;
    mesh[i * 3 + 1] = Math.round((lm.y - cy) * scale * 1000) / 1000;
    mesh[i * 3 + 2] = Math.round((lm.z - cz) * aspectRatio * scale * 1000) / 1000;
  }

  return {
    t: Math.round(timestampSec * 1000) / 1000,
    weights,
    metrics,
    dominantMetric,
    dominantFamily,
    anchors,
    pose: extractPose(result),
    mesh,
  };
}

/**
 * Smooths tracking frames with a gentle Gaussian-like 3-tap kernel so the streamgraph
 * and callouts feel silk-smooth without lagging sharp micro-expressions.
 */
export function smoothTrackingFrames(frames: TrackingFrame[]): TrackingFrame[] {
  if (frames.length < 3) return frames;
  const out: TrackingFrame[] = [];

  for (let i = 0; i < frames.length; i++) {
    const prev = frames[Math.max(0, i - 1)];
    const curr = frames[i];
    const next = frames[Math.min(frames.length - 1, i + 1)];

    const mix = (a: number, b: number, c: number) => a * 0.22 + b * 0.56 + c * 0.22;

    const w: FamilyWeights = {
      smile: mix(prev.weights.smile, curr.weights.smile, next.weights.smile),
      browLift: mix(prev.weights.browLift, curr.weights.browLift, next.weights.browLift),
      squint: mix(prev.weights.squint, curr.weights.squint, next.weights.squint),
      lipShape: mix(prev.weights.lipShape, curr.weights.lipShape, next.weights.lipShape),
      rest: mix(prev.weights.rest, curr.weights.rest, next.weights.rest),
    };
    const wSum = w.smile + w.browLift + w.squint + w.lipShape + w.rest || 1;
    w.smile /= wSum;
    w.browLift /= wSum;
    w.squint /= wSum;
    w.lipShape /= wSum;
    w.rest /= wSum;

    const metrics: MetricValues = {
      cornerLift: mix(prev.metrics.cornerLift, curr.metrics.cornerLift, next.metrics.cornerLift),
      browHeight: mix(prev.metrics.browHeight, curr.metrics.browHeight, next.metrics.browHeight),
      browTension: mix(prev.metrics.browTension, curr.metrics.browTension, next.metrics.browTension),
      eyelidGap: mix(prev.metrics.eyelidGap, curr.metrics.eyelidGap, next.metrics.eyelidGap),
      jawOpening: mix(prev.metrics.jawOpening, curr.metrics.jawOpening, next.metrics.jawOpening),
      lipRounding: mix(prev.metrics.lipRounding, curr.metrics.lipRounding, next.metrics.lipRounding),
    };

    const anchors: AnchorPoints = {
      mouthCorner: {
        x: mix(prev.anchors.mouthCorner.x, curr.anchors.mouthCorner.x, next.anchors.mouthCorner.x),
        y: mix(prev.anchors.mouthCorner.y, curr.anchors.mouthCorner.y, next.anchors.mouthCorner.y),
      },
      browOuter: {
        x: mix(prev.anchors.browOuter.x, curr.anchors.browOuter.x, next.anchors.browOuter.x),
        y: mix(prev.anchors.browOuter.y, curr.anchors.browOuter.y, next.anchors.browOuter.y),
      },
      browInner: {
        x: mix(prev.anchors.browInner.x, curr.anchors.browInner.x, next.anchors.browInner.x),
        y: mix(prev.anchors.browInner.y, curr.anchors.browInner.y, next.anchors.browInner.y),
      },
      eyelid: {
        x: mix(prev.anchors.eyelid.x, curr.anchors.eyelid.x, next.anchors.eyelid.x),
        y: mix(prev.anchors.eyelid.y, curr.anchors.eyelid.y, next.anchors.eyelid.y),
      },
      jaw: {
        x: mix(prev.anchors.jaw.x, curr.anchors.jaw.x, next.anchors.jaw.x),
        y: mix(prev.anchors.jaw.y, curr.anchors.jaw.y, next.anchors.jaw.y),
      },
      lipCenter: {
        x: mix(prev.anchors.lipCenter.x, curr.anchors.lipCenter.x, next.anchors.lipCenter.x),
        y: mix(prev.anchors.lipCenter.y, curr.anchors.lipCenter.y, next.anchors.lipCenter.y),
      },
    };

    const mesh = curr.mesh.map((val, idx) =>
      mix(prev.mesh[idx] ?? val, val, next.mesh[idx] ?? val)
    );

    out.push({
      ...curr,
      weights: w,
      metrics,
      anchors,
      mesh,
    });
  }

  return out;
}

/**
 * Linearly interpolates a TrackingFrame at any continuous timestamp t (for silky 60fps playback).
 */
export function sampleTrackingFrame(frames: TrackingFrame[], t: number): TrackingFrame | null {
  if (frames.length === 0) return null;
  if (t <= frames[0].t) return frames[0];
  if (t >= frames[frames.length - 1].t) return frames[frames.length - 1];

  // Binary search
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid;
    else hi = mid;
  }

  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const alpha = clamp01((t - a.t) / span);
  const lerp = (x: number, y: number) => x + (y - x) * alpha;

  const mesh = new Array<number>(a.mesh.length);
  for (let i = 0; i < a.mesh.length; i++) {
    mesh[i] = lerp(a.mesh[i], b.mesh[i] ?? a.mesh[i]);
  }

  return {
    t,
    weights: {
      smile: lerp(a.weights.smile, b.weights.smile),
      browLift: lerp(a.weights.browLift, b.weights.browLift),
      squint: lerp(a.weights.squint, b.weights.squint),
      lipShape: lerp(a.weights.lipShape, b.weights.lipShape),
      rest: lerp(a.weights.rest, b.weights.rest),
    },
    metrics: {
      cornerLift: lerp(a.metrics.cornerLift, b.metrics.cornerLift),
      browHeight: lerp(a.metrics.browHeight, b.metrics.browHeight),
      browTension: lerp(a.metrics.browTension, b.metrics.browTension),
      eyelidGap: lerp(a.metrics.eyelidGap, b.metrics.eyelidGap),
      jawOpening: lerp(a.metrics.jawOpening, b.metrics.jawOpening),
      lipRounding: lerp(a.metrics.lipRounding, b.metrics.lipRounding),
    },
    dominantMetric: alpha < 0.5 ? a.dominantMetric : b.dominantMetric,
    dominantFamily: alpha < 0.5 ? a.dominantFamily : b.dominantFamily,
    anchors: {
      mouthCorner: {
        x: lerp(a.anchors.mouthCorner.x, b.anchors.mouthCorner.x),
        y: lerp(a.anchors.mouthCorner.y, b.anchors.mouthCorner.y),
      },
      browOuter: {
        x: lerp(a.anchors.browOuter.x, b.anchors.browOuter.x),
        y: lerp(a.anchors.browOuter.y, b.anchors.browOuter.y),
      },
      browInner: {
        x: lerp(a.anchors.browInner.x, b.anchors.browInner.x),
        y: lerp(a.anchors.browInner.y, b.anchors.browInner.y),
      },
      eyelid: {
        x: lerp(a.anchors.eyelid.x, b.anchors.eyelid.x),
        y: lerp(a.anchors.eyelid.y, b.anchors.eyelid.y),
      },
      jaw: {
        x: lerp(a.anchors.jaw.x, b.anchors.jaw.x),
        y: lerp(a.anchors.jaw.y, b.anchors.jaw.y),
      },
      lipCenter: {
        x: lerp(a.anchors.lipCenter.x, b.anchors.lipCenter.x),
        y: lerp(a.anchors.lipCenter.y, b.anchors.lipCenter.y),
      },
    },
    pose: {
      yaw: lerp(a.pose.yaw, b.pose.yaw),
      pitch: lerp(a.pose.pitch, b.pose.pitch),
      roll: lerp(a.pose.roll, b.pose.roll),
    },
    mesh,
  };
}

/**
 * Scans a video URL across [startSec, endSec] at ~10 fps using MediaPipe IMAGE mode
 * to build the complete pre-computed streamgraph + 3D mesh timeline in 2-4 seconds.
 */
export async function scanVideoTracking(
  videoUrl: string,
  options: {
    startSec?: number;
    endSec?: number;
    fps?: number;
    onProgress?: (pct: number) => void;
  } = {}
): Promise<{ frames: TrackingFrame[]; duration: number; width: number; height: number }> {
  const landmarker = await getImageLandmarker();

  const video = document.createElement("video");
  video.src = videoUrl;
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Could not load video for facial scanning."));
    };
    const cleanup = () => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("error", onError);
    video.load();
  });

  const totalDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 15;
  const startSec = options.startSec ?? 0;
  const endSec = Math.min(totalDuration, options.endSec ?? totalDuration);
  const clipDuration = Math.max(0.5, endSec - startSec);
  const fps = options.fps ?? (clipDuration <= 20 ? 10 : 8);
  const totalSamples = Math.max(10, Math.ceil(clipDuration * fps));

  // Offscreen canvas scaled to max 640px wide for fast GPU/WASM MediaPipe inference
  const scale = Math.min(1, 640 / Math.max(1, video.videoWidth));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(160, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(90, Math.round(video.videoHeight * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  const frames: TrackingFrame[] = [];
  let lastValid: TrackingFrame | null = null;

  for (let i = 0; i <= totalSamples; i++) {
    const relT = (i / totalSamples) * clipDuration;
    const seekT = Math.min(totalDuration - 0.02, startSec + relT);

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        video.removeEventListener("seeked", done);
        resolve();
      };
      video.addEventListener("seeked", done, { once: true });
      video.currentTime = Math.max(0, seekT);
      setTimeout(done, 450);
    });

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const result = landmarker.detect(canvas);
    const aspect = canvas.width / Math.max(1, canvas.height);
    const frame = resultToTrackingFrame(result, relT, aspect);

    if (frame) {
      frames.push(frame);
      lastValid = frame;
    } else if (lastValid) {
      frames.push({ ...lastValid, t: Math.round(relT * 1000) / 1000 });
    }

    options.onProgress?.(Math.round(((i + 1) / (totalSamples + 1)) * 100));
  }

  return {
    frames: smoothTrackingFrames(frames),
    duration: clipDuration,
    width: video.videoWidth,
    height: video.videoHeight,
  };
}

/**
 * For videos longer than 30s, quickly scans at 1fps to locate the most expressive 30s window.
 */
export async function findMostExpressiveWindow(
  videoUrl: string,
  windowSec = 30,
  onProgress?: (pct: number) => void
): Promise<{ startSec: number; endSec: number; totalDuration: number }> {
  const { frames, duration } = await scanVideoTracking(videoUrl, {
    fps: 1,
    onProgress,
  });

  if (duration <= windowSec + 1 || frames.length < 4) {
    return { startSec: 0, endSec: Math.min(duration, windowSec), totalDuration: duration };
  }

  // Score each frame by expressive change + non-rest intensity
  const energies = frames.map((f, idx) => {
    const prev = frames[Math.max(0, idx - 1)];
    const delta =
      Math.abs(f.metrics.cornerLift - prev.metrics.cornerLift) +
      Math.abs(f.metrics.browHeight - prev.metrics.browHeight) +
      Math.abs(f.metrics.browTension - prev.metrics.browTension) +
      Math.abs(f.metrics.jawOpening - prev.metrics.jawOpening) +
      Math.abs(f.metrics.lipRounding - prev.metrics.lipRounding);
    const active = 1 - f.weights.rest;
    return active + delta * 2.4;
  });

  let bestStart = 0;
  let bestScore = -1;
  for (let i = 0; i < frames.length; i++) {
    const startT = frames[i].t;
    const endT = startT + windowSec;
    if (endT > duration + 0.5) break;

    let sum = 0;
    let count = 0;
    for (let j = i; j < frames.length && frames[j].t <= endT; j++) {
      sum += energies[j];
      count++;
    }
    const avg = count > 0 ? sum / count : 0;
    if (avg > bestScore) {
      bestScore = avg;
      bestStart = startT;
    }
  }

  return {
    startSec: Math.max(0, Math.floor(bestStart)),
    endSec: Math.min(duration, Math.floor(bestStart) + windowSec),
    totalDuration: duration,
  };
}

/**
 * Generates a clean, lightweight summary of blendshape peaks to fuse with Gemini 4 Neon's
 * native video+audio understanding so timestamps align tightly to actual facial mechanics.
 */
export function buildTelemetrySummaryForPrompt(frames: TrackingFrame[]): string {
  if (frames.length === 0) return "";
  const lines: string[] = [];
  const step = Math.max(1, Math.floor(frames.length / 30));
  for (let i = 0; i < frames.length; i += step) {
    const f = frames[i];
    const m = f.metrics;
    const dom = METRIC_CONFIG[f.dominantMetric].label;
    lines.push(
      `${f.t.toFixed(1)}s: dom=${dom} | smile=${(m.cornerLift * 100).toFixed(0)} browUp=${(m.browHeight * 100).toFixed(0)} browDown=${(m.browTension * 100).toFixed(0)} eyeGap=${(m.eyelidGap * 100).toFixed(0)} jaw=${(m.jawOpening * 100).toFixed(0)} lipRound=${(m.lipRounding * 100).toFixed(0)}`
    );
  }
  return lines.join("\n");
}
