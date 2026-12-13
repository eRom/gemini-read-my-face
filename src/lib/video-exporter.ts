"use client";

import { renderHudCanvas } from "./canvas-renderer";
import { sampleTrackingFrame } from "./face-tracker";
import type { ExpressionCaption, TrackingFrame } from "./types";

export interface ExportCompositeOptions {
  videoUrl: string;
  clipStart: number;
  clipEnd: number;
  frames: TrackingFrame[];
  captions: ExpressionCaption[];
  readingMode: "mechanics" | "subtext";
  onProgress?: (pct: number) => void;
}

/**
 * Renders the complete 16:9 Cinema HUD + 3D Face Mesh + Editorial Ivory Streamgraph
 * + original audio into a downloadable video ready for X / YouTube.
 */
export async function exportCompositeVideo(
  opts: ExportCompositeOptions
): Promise<{ blob: Blob; filename: string }> {
  const { videoUrl, clipStart, clipEnd, frames, captions, readingMode, onProgress } = opts;
  const duration = Math.max(0.5, clipEnd - clipStart);

  const video = document.createElement("video");
  video.src = videoUrl;
  video.crossOrigin = "anonymous";
  video.playsInline = true;
  video.preload = "auto";
  video.muted = false;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("Could not load video for export."));
    video.load();
  });

  const width = 1280;
  const height = 720;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable.");

  const stream = canvas.captureStream(30);
  let audioCtx: AudioContext | null = null;
  try {
    audioCtx = new AudioContext();
    const src = audioCtx.createMediaElementSource(video);
    const dest = audioCtx.createMediaStreamDestination();
    src.connect(dest);
    for (const track of dest.stream.getAudioTracks()) {
      stream.addTrack(track);
    }
  } catch {
    // Proceed video-only if audio stream is unavailable
  }

  const mimeCandidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  const mimeType =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";
  const ext = mimeType.includes("mp4") ? "mp4" : "webm";

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 4_500_000,
    audioBitsPerSecond: 128_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType.split(";")[0] }));
    };
  });

  video.currentTime = Math.max(0, clipStart);
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
  });

  recorder.start(250);
  await video.play();

  await new Promise<void>((resolve) => {
    let rafId = 0;
    const renderTick = () => {
      const relT = Math.max(0, Math.min(duration, video.currentTime - clipStart));
      const frame = sampleTrackingFrame(frames, relT);
      const caption =
        captions.find((c) => relT >= c.start && relT < c.end) ??
        captions[captions.length - 1] ??
        null;

      renderHudCanvas(ctx, width, height, {
        video,
        frame,
        caption,
        currentTime: relT,
        duration,
        readingMode,
        includeBottomDeck: true,
        allFrames: frames,
      });

      onProgress?.(Math.min(99, Math.round((relT / duration) * 100)));

      if (video.currentTime >= clipEnd - 0.04 || video.ended) {
        cancelAnimationFrame(rafId);
        video.pause();
        resolve();
        return;
      }
      rafId = requestAnimationFrame(renderTick);
    };
    rafId = requestAnimationFrame(renderTick);
  });

  recorder.stop();
  const blob = await donePromise;
  if (audioCtx) {
    await audioCtx.close().catch(() => undefined);
  }
  onProgress?.(100);

  return {
    blob,
    filename: `read-my-face-gemini-neon-${readingMode}.${ext}`,
  };
}
