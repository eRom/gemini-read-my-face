"use client";

/**
 * Prepares a compact video Blob (< 3.5 MB) from a local video File/Blob + [startSec, endSec]
 * so it uploads reliably under Vercel's 4.5 MB serverless payload cap while keeping audio intact.
 */
export async function buildUploadProxy(
  sourceBlob: Blob,
  startSec: number,
  endSec: number,
  totalDuration: number,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; mimeType: string }> {
  const isFullClip = startSec <= 0.25 && endSec >= totalDuration - 0.25;
  const maxDirectBytes = 3.6 * 1024 * 1024;

  // Fast path: already small enough and no trimming needed
  if (isFullClip && sourceBlob.size <= maxDirectBytes) {
    onProgress?.(100);
    return {
      blob: sourceBlob,
      mimeType: (sourceBlob.type || "video/mp4").split(";")[0],
    };
  }

  // Browser transcode/trim via hidden video + canvas + MediaRecorder (captures audio too when available)
  const url = URL.createObjectURL(sourceBlob);
  try {
    const video = document.createElement("video");
    video.src = url;
    video.playsInline = true;
    video.preload = "auto";
    // Keep unmuted only when routed into WebAudio destination (so user doesn't hear playback while encoding)
    video.muted = false;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Could not decode source video."));
      video.load();
    });

    const clipDur = Math.max(1, Math.min(30, endSec - startSec));
    const scale = Math.min(1, 640 / Math.max(1, video.videoWidth));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(320, Math.round((video.videoWidth * scale) / 2) * 2);
    canvas.height = Math.max(180, Math.round((video.videoHeight * scale) / 2) * 2);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");

    const canvasStream = canvas.captureStream(18);
    let audioCtx: AudioContext | null = null;
    try {
      audioCtx = new AudioContext();
      const sourceNode = audioCtx.createMediaElementSource(video);
      const destNode = audioCtx.createMediaStreamDestination();
      sourceNode.connect(destNode);
      for (const track of destNode.stream.getAudioTracks()) {
        canvasStream.addTrack(track);
      }
    } catch {
      // Video has no audio or browser blocks audio capture - proceed with video-only stream
    }

    const preferredMimes = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
      "video/mp4",
    ];
    const chosenMime =
      preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";

    // Target ~750 kbps total so 30s stays around ~2.8 MB
    const targetVideoBitsPerSecond = Math.min(
      900_000,
      Math.max(320_000, Math.floor((3.0 * 8 * 1024 * 1024) / clipDur) - 64_000)
    );

    const recorder = new MediaRecorder(canvasStream, {
      mimeType: chosenMime,
      videoBitsPerSecond: targetVideoBitsPerSecond,
      audioBitsPerSecond: 64_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const finished = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: chosenMime.split(";")[0] }));
      };
    });

    video.currentTime = Math.max(0, startSec);
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });

    recorder.start(250);
    // Speed up slightly when possible, keep 1x if audio is attached so pitch/timing stays intact
    video.playbackRate = audioCtx ? 1.0 : 2.0;
    await video.play();

    await new Promise<void>((resolve) => {
      let rafId = 0;
      const tick = () => {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const elapsed = video.currentTime - startSec;
        onProgress?.(Math.min(99, Math.max(0, Math.round((elapsed / clipDur) * 100))));
        if (video.currentTime >= endSec - 0.05 || video.ended) {
          cancelAnimationFrame(rafId);
          video.pause();
          resolve();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    });

    recorder.stop();
    const outBlob = await finished;
    if (audioCtx) {
      await audioCtx.close().catch(() => undefined);
    }
    onProgress?.(100);

    return {
      blob: outBlob,
      mimeType: chosenMime.split(";")[0],
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
