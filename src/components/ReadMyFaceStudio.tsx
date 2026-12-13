"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Download,
  KeyRound,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
  Film,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { ApiKeyModal } from "./ApiKeyModal";
import { StreamgraphTimeline } from "./StreamgraphTimeline";
import { renderHudCanvas } from "@/lib/canvas-renderer";
import {
  buildTelemetrySummaryForPrompt,
  findMostExpressiveWindow,
  getVideoLandmarker,
  resultToTrackingFrame,
  sampleTrackingFrame,
  scanVideoTracking,
} from "@/lib/face-tracker";
import { exportCompositeVideo } from "@/lib/video-exporter";
import { buildUploadProxy } from "@/lib/video-proxy";
import {
  FAMILY_STYLES,
  type ExpressionCaption,
  type TrackingFrame,
  type VideoAnalysisResult,
} from "@/lib/types";

type SourceMode = "demo" | "upload" | "webcam";
type PipelineStatus =
  | { phase: "idle" }
  | { phase: "scanning"; label: string; pct: number }
  | { phase: "analyzing"; label: string; elapsedSec: number }
  | { phase: "exporting"; pct: number }
  | { phase: "error"; message: string };

const API_KEY_STORAGE = "rmf_gemini_api_key";

export function ReadMyFaceStudio() {
  const [sourceMode, setSourceMode] = useState<SourceMode>("demo");
  const [videoUrl, setVideoUrl] = useState<string>("/demo/demo.mp4");
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [clipStart, setClipStart] = useState(0);
  const [clipEnd, setClipEnd] = useState(15);
  const [totalDuration, setTotalDuration] = useState(15);

  const [frames, setFrames] = useState<TrackingFrame[]>([]);
  const [analysis, setAnalysis] = useState<VideoAnalysisResult | null>(null);
  const [readingMode, setReadingMode] = useState<"mechanics" | "subtext">("mechanics");

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 0.5>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [status, setStatus] = useState<PipelineStatus>({ phase: "idle" });

  // BYOK key state
  const [apiKey, setApiKey] = useState("");
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [keyModalReason, setKeyModalReason] = useState<string | null>(null);

  // Webcam state
  const [webcamActive, setWebcamActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [liveFrames, setLiveFrames] = useState<TrackingFrame[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const liveFramesRef = useRef<TrackingFrame[]>([]);
  const objectUrlRef = useRef<string | null>(null);
  const scanAbortRef = useRef(0);

  // Load saved BYOK key on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(API_KEY_STORAGE);
      if (saved) setApiKey(saved);
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const saveApiKey = useCallback((nextKey: string) => {
    setApiKey(nextKey);
    try {
      if (nextKey) window.localStorage.setItem(API_KEY_STORAGE, nextKey);
      else window.localStorage.removeItem(API_KEY_STORAGE);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const clipDuration = Math.max(0.5, clipEnd - clipStart);

  const activeFrame = useMemo(() => {
    if (sourceMode === "webcam" && webcamActive) {
      return liveFrames[liveFrames.length - 1] ?? null;
    }
    return sampleTrackingFrame(frames, currentTime);
  }, [sourceMode, webcamActive, liveFrames, frames, currentTime]);

  const activeCaption: ExpressionCaption | null = useMemo(() => {
    if (sourceMode === "webcam" && webcamActive) return null;
    const caps = analysis?.captions ?? [];
    if (caps.length === 0) return null;
    return (
      caps.find((c) => currentTime >= c.start && currentTime < c.end) ??
      caps[caps.length - 1]
    );
  }, [sourceMode, webcamActive, analysis, currentTime]);

  // Cleanup webcam helper
  const stopWebcam = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    if (webcamStreamRef.current) {
      for (const t of webcamStreamRef.current.getTracks()) t.stop();
      webcamStreamRef.current = null;
    }
    setIsRecording(false);
    setWebcamActive(false);
  }, []);

  // Load built-in pre-analyzed Gemini 4 Neon demo
  const loadDemo = useCallback(async () => {
    stopWebcam();
    const runId = ++scanAbortRef.current;
    setSourceMode("demo");
    setVideoUrl("/demo/demo.mp4");
    setSourceBlob(null);
    setClipStart(0);
    setClipEnd(15);
    setTotalDuration(15);
    setCurrentTime(0);
    setIsPlaying(false);
    setFrames([]);
    setStatus({ phase: "scanning", label: "Mapping 478 facial landmarks...", pct: 10 });

    try {
      const [analysisRes, scanRes] = await Promise.all([
        fetch("/demo/demo-analysis.json").then((r) => r.json() as Promise<VideoAnalysisResult>),
        scanVideoTracking("/demo/demo.mp4", {
          startSec: 0,
          endSec: 15,
          fps: 10,
          onProgress: (pct) => {
            if (scanAbortRef.current === runId) {
              setStatus({ phase: "scanning", label: "Mapping 478 facial landmarks...", pct });
            }
          },
        }),
      ]);

      if (scanAbortRef.current !== runId) return;
      setAnalysis(analysisRes);
      setFrames(scanRes.frames);
      setClipStart(0);
      setClipEnd(scanRes.duration);
      setTotalDuration(scanRes.duration);
      setStatus({ phase: "idle" });
    } catch (err) {
      if (scanAbortRef.current !== runId) return;
      setStatus({
        phase: "error",
        message: err instanceof Error ? err.message : "Failed to load demo clip.",
      });
    }
  }, [stopWebcam]);

  useEffect(() => {
    loadDemo();
    return () => {
      stopWebcam();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, [loadDemo, stopWebcam]);

  // Run Gemini 4 Neon semantic + subtext analysis on a clip
  const runGeminiAnalysis = useCallback(
    async (
      blob: Blob,
      cStart: number,
      cEnd: number,
      totDur: number,
      trackedFrames: TrackingFrame[],
      keyOverride?: string
    ) => {
      const effectiveKey = (keyOverride ?? apiKey).trim();
      const startTime = Date.now();
      const clipLen = Math.max(1, cEnd - cStart);

      setStatus({ phase: "scanning", label: "Compressing proxy clip for Gemini 4 Neon...", pct: 15 });

      try {
        const proxy = await buildUploadProxy(blob, cStart, cEnd, totDur, (pct) => {
          setStatus({
            phase: "scanning",
            label: "Preparing audio + video stream...",
            pct,
          });
        });

        setStatus({
          phase: "analyzing",
          label: "Gemini 4 Neon reading facial micro-expressions + voice...",
          elapsedSec: 0,
        });

        const formData = new FormData();
        formData.append("video", proxy.blob, "clip.webm");
        formData.append("duration", clipLen.toFixed(2));
        formData.append("telemetry", buildTelemetrySummaryForPrompt(trackedFrames));

        const headers: Record<string, string> = {};
        if (effectiveKey) headers["x-gemini-api-key"] = effectiveKey;

        const startRes = await fetch("/api/analyze", {
          method: "POST",
          headers,
          body: formData,
        });
        const startJson = await startRes.json();

        if (startRes.status === 401) {
          setStatus({ phase: "idle" });
          setKeyModalReason(
            startJson.error || "Enter your Gemini API key to analyze your own video with Gemini 4 Neon."
          );
          setKeyModalOpen(true);
          return;
        }
        if (!startRes.ok) {
          throw new Error(startJson.error || "Gemini 4 Neon request failed.");
        }

        const interactionId = String(startJson.interactionId);
        // Poll background interaction cleanly (never hits Vercel timeout)
        while (true) {
          const elapsedSec = Math.round((Date.now() - startTime) / 1000);
          setStatus({
            phase: "analyzing",
            label: "Gemini 4 Neon reading micro-expressions & vocal subtext...",
            elapsedSec,
          });

          await new Promise((r) => setTimeout(r, 1800));
          const pollRes = await fetch(
            `/api/analyze/${encodeURIComponent(interactionId)}?duration=${clipLen.toFixed(
              2
            )}&clipStart=${cStart.toFixed(2)}&clipEnd=${cEnd.toFixed(2)}`,
            { headers }
          );
          const pollJson = await pollRes.json();

          if (!pollRes.ok) {
            throw new Error(pollJson.error || "Polling failed.");
          }
          if (pollJson.status === "completed" && pollJson.result) {
            setAnalysis(pollJson.result as VideoAnalysisResult);
            setStatus({ phase: "idle" });
            return;
          }
        }
      } catch (err) {
        setStatus({
          phase: "error",
          message: err instanceof Error ? err.message : "Gemini analysis failed.",
        });
      }
    },
    [apiKey]
  );

  // Process any user-supplied video Blob (from upload or webcam recording)
  const processUserVideo = useCallback(
    async (blob: Blob, nextMode: SourceMode) => {
      stopWebcam();
      const runId = ++scanAbortRef.current;

      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;

      setSourceMode(nextMode);
      setVideoUrl(url);
      setSourceBlob(blob);
      setAnalysis(null);
      setFrames([]);
      setCurrentTime(0);
      setIsPlaying(false);

      try {
        // Step 1: If > 30s, find the most expressive 30s window automatically
        setStatus({ phase: "scanning", label: "Inspecting video duration...", pct: 5 });
        const win = await findMostExpressiveWindow(url, 30, (pct) => {
          if (scanAbortRef.current === runId) {
            setStatus({
              phase: "scanning",
              label: "Finding the most expressive 30s window...",
              pct,
            });
          }
        });
        if (scanAbortRef.current !== runId) return;

        setClipStart(win.startSec);
        setClipEnd(win.endSec);
        setTotalDuration(win.totalDuration);

        // Step 2: Dense 10fps landmark scan on the selected window
        const dense = await scanVideoTracking(url, {
          startSec: win.startSec,
          endSec: win.endSec,
          fps: 10,
          onProgress: (pct) => {
            if (scanAbortRef.current === runId) {
              setStatus({
                phase: "scanning",
                label: "Extracting 3D face mesh & 52 blendshapes...",
                pct,
              });
            }
          },
        });
        if (scanAbortRef.current !== runId) return;

        setFrames(dense.frames);

        // Step 3: Send to Gemini 4 Neon for Mechanics + Subtext captions
        await runGeminiAnalysis(
          blob,
          win.startSec,
          win.endSec,
          win.totalDuration,
          dense.frames
        );
      } catch (err) {
        if (scanAbortRef.current !== runId) return;
        setStatus({
          phase: "error",
          message: err instanceof Error ? err.message : "Could not process video.",
        });
      }
    },
    [stopWebcam, runGeminiAnalysis]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    processUserVideo(file, "upload");
  };

  // Start Live Webcam 60 FPS mode
  const startWebcamMode = useCallback(async () => {
    stopWebcam();
    setSourceMode("webcam");
    setAnalysis(null);
    setFrames([]);
    liveFramesRef.current = [];
    setLiveFrames([]);
    setCurrentTime(0);
    setRecordSeconds(0);
    setStatus({ phase: "scanning", label: "Starting camera & MediaPipe GPU...", pct: 40 });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: true,
      });
      webcamStreamRef.current = stream;
      await getVideoLandmarker();

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.muted = true;
        await video.play();
      }
      setWebcamActive(true);
      setStatus({ phase: "idle" });
    } catch (err) {
      setStatus({
        phase: "error",
        message:
          err instanceof Error
            ? `Camera access failed: ${err.message}`
            : "Camera access denied.",
      });
    }
  }, [stopWebcam]);

  const stopRecordingAndAnalyze = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    }
    setIsRecording(false);
  }, []);

  const startRecordingWebcam = useCallback(() => {
    const stream = webcamStreamRef.current;
    if (!stream) return;

    recordedChunksRef.current = [];
    const preferred = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
      "video/mp4",
    ];
    const mimeType =
      preferred.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";

    const rec = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 2_000_000,
    });
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) recordedChunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, {
        type: mimeType.split(";")[0],
      });
      if (blob.size > 0) {
        processUserVideo(blob, "upload");
      }
    };
    mediaRecorderRef.current = rec;
    rec.start(250);
    setIsRecording(true);
    setRecordSeconds(0);

    const startedAt = Date.now();
    recordTimerRef.current = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      setRecordSeconds(sec);
      if (sec >= 20) {
        stopRecordingAndAnalyze();
      }
    }, 250);
  }, [processUserVideo, stopRecordingAndAnalyze]);

  // 60 FPS Cinema HUD Render Loop (works for Demo, Upload, AND Live Webcam)
  useEffect(() => {
    let rafId = 0;
    let lastLiveTs = 0;
    let liveStartMs = performance.now();

    const loop = async () => {
      const video = videoRef.current;
      const canvas = hudCanvasRef.current;

      if (canvas && video) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.max(320, Math.round(rect.width * dpr));
        const targetH = Math.max(180, Math.round(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext("2d");

        if (ctx) {
          if (sourceMode === "webcam" && webcamActive && video.readyState >= 2) {
            const nowMs = performance.now();
            if (nowMs - lastLiveTs > 32) {
              lastLiveTs = nowMs;
              try {
                const lm = await getVideoLandmarker();
                const res = lm.detectForVideo(video, nowMs);
                const relSec = (nowMs - liveStartMs) / 1000;
                const aspect = (video.videoWidth || 1280) / Math.max(1, video.videoHeight || 720);
                const fr = resultToTrackingFrame(res, relSec, aspect);
                if (fr) {
                  const arr = liveFramesRef.current;
                  arr.push(fr);
                  // Keep rolling 12-second live buffer
                  const cutoff = relSec - 12;
                  while (arr.length > 180 || (arr.length > 2 && arr[0].t < cutoff)) {
                    arr.shift();
                  }
                  const baseT = arr[0]?.t ?? 0;
                  const normalized = arr.map((f) => ({ ...f, t: f.t - baseT }));
                  setLiveFrames(normalized);
                  setCurrentTime(normalized[normalized.length - 1]?.t ?? 0);
                }
              } catch {
                // Skip single frame errors during stream teardown
              }
            }

            const latest = liveFramesRef.current[liveFramesRef.current.length - 1] ?? null;
            renderHudCanvas(ctx, targetW, targetH, {
              video: null,
              mirror: true,
              frame: latest,
              caption: null,
              currentTime: isRecording ? recordSeconds : (nowMs - liveStartMs) / 1000,
              duration: 12,
              readingMode,
            });
          } else {
            // Playback mode (Demo or Upload)
            if (!video.paused && !video.ended) {
              const relT = video.currentTime - clipStart;
              if (relT >= clipDuration - 0.03) {
                video.currentTime = clipStart;
                setCurrentTime(0);
              } else {
                setCurrentTime(Math.max(0, relT));
              }
            }

            const relNow = Math.max(0, Math.min(clipDuration, video.currentTime - clipStart));
            const frame = sampleTrackingFrame(frames, relNow);
            const caps = analysis?.captions ?? [];
            const caption =
              caps.find((c) => relNow >= c.start && relNow < c.end) ??
              caps[caps.length - 1] ??
              null;

            renderHudCanvas(ctx, targetW, targetH, {
              video,
              mirror: false,
              frame,
              caption,
              currentTime: relNow,
              duration: clipDuration,
              readingMode,
            });
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    liveStartMs = performance.now();
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    sourceMode,
    webcamActive,
    isRecording,
    recordSeconds,
    frames,
    analysis,
    clipStart,
    clipDuration,
    readingMode,
  ]);

  // Sync video element source/playback settings in non-webcam mode
  useEffect(() => {
    const video = videoRef.current;
    if (!video || sourceMode === "webcam") return;
    video.srcObject = null;
    video.src = videoUrl;
    video.muted = isMuted;
    video.playbackRate = playbackRate;
    video.load();
  }, [videoUrl, sourceMode]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || sourceMode === "webcam") return;
    video.muted = isMuted;
    video.playbackRate = playbackRate;
  }, [isMuted, playbackRate, sourceMode]);

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video || sourceMode === "webcam") return;
    if (video.paused) {
      if (video.currentTime < clipStart || video.currentTime >= clipEnd - 0.05) {
        video.currentTime = clipStart;
      }
      await video.play().catch(() => undefined);
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  }, [sourceMode, clipStart, clipEnd]);

  const handleSeek = useCallback(
    (relSec: number) => {
      const video = videoRef.current;
      if (!video || sourceMode === "webcam") return;
      const clamped = Math.max(0, Math.min(clipDuration, relSec));
      video.currentTime = clipStart + clamped;
      setCurrentTime(clamped);
    },
    [sourceMode, clipStart, clipDuration]
  );

  // Spacebar toggles play/pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === "Space" &&
        !keyModalOpen &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlay, keyModalOpen]);

  const handleExport = async () => {
    if (sourceMode === "webcam" || frames.length < 2) return;
    const video = videoRef.current;
    if (video && !video.paused) {
      video.pause();
      setIsPlaying(false);
    }
    setStatus({ phase: "exporting", pct: 0 });
    try {
      const { blob, filename } = await exportCompositeVideo({
        videoUrl,
        clipStart,
        clipEnd,
        frames,
        captions: analysis?.captions ?? [],
        readingMode,
        onProgress: (pct) => setStatus({ phase: "exporting", pct }),
      });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 5000);
      setStatus({ phase: "idle" });
    } catch (err) {
      setStatus({
        phase: "error",
        message: err instanceof Error ? err.message : "Export failed.",
      });
    }
  };

  const timelineFrames = sourceMode === "webcam" && webcamActive ? liveFrames : frames;
  const timelineDuration =
    sourceMode === "webcam" && webcamActive
      ? Math.max(12, liveFrames[liveFrames.length - 1]?.t ?? 12)
      : clipDuration;

  return (
    <div className="min-h-screen bg-[#080B0D] text-white flex flex-col">
      {/* Compact studio header */}
      <header className="w-full border-b border-white/8 bg-[#0A0E11]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between px-4 sm:px-6 gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="relative flex h-6 w-6 items-center justify-center rounded border border-white/30">
                <span className="h-2 w-2 rounded-full bg-[#38D9A9]" />
              </span>
              <span className="text-[14px] font-semibold tracking-tight text-white">
                Read My Face
              </span>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#38D9A9]/25 bg-[#38D9A9]/10 px-2.5 py-0.5 text-[11px] font-mono text-[#6CEAC3]">
              <Sparkles className="h-3 w-3" />
              gemini-4-neon
            </span>
          </div>

          {/* Center source switcher */}
          <div className="flex items-center gap-1 rounded-lg bg-white/5 p-1 border border-white/8">
            <button
              type="button"
              onClick={loadDemo}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                sourceMode === "demo"
                  ? "bg-white text-[#0B0F12]"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              Demo
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                sourceMode === "upload"
                  ? "bg-white text-[#0B0F12]"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Upload
            </button>
            <button
              type="button"
              onClick={startWebcamMode}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                sourceMode === "webcam"
                  ? "bg-white text-[#0B0F12]"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Webcam
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              disabled={sourceMode === "webcam" || frames.length < 2 || status.phase !== "idle"}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/6 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/12 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              title="Export composite video with HUD, 3D mesh, streamgraph, and audio"
            >
              <Download className="h-3.5 w-3.5" />
              Export Video
            </button>

            <button
              type="button"
              onClick={() => {
                setKeyModalReason(null);
                setKeyModalOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                apiKey
                  ? "border-[#38D9A9]/35 bg-[#38D9A9]/12 text-[#80F0CC] hover:bg-[#38D9A9]/20"
                  : "border-white/15 bg-white/6 text-zinc-200 hover:bg-white/12"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{apiKey ? "API Key Set" : "API Key"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main studio canvas */}
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 sm:px-6 py-4 sm:py-5 flex flex-col gap-4">
        {/* Status / error banner when active */}
        {status.phase !== "idle" && (
          <div
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
              status.phase === "error"
                ? "border-red-400/30 bg-red-500/12 text-red-200"
                : "border-[#38D9A9]/25 bg-[#0F1B1D] text-zinc-200"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {status.phase === "error" ? (
                <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
              ) : (
                <Loader2 className="h-4 w-4 text-[#38D9A9] animate-spin shrink-0" />
              )}
              <span>
                {status.phase === "scanning" && `${status.label} (${status.pct}%)`}
                {status.phase === "analyzing" &&
                  `${status.label} (${status.elapsedSec}s)`}
                {status.phase === "exporting" &&
                  `Rendering composite video + audio (${status.pct}%)...`}
                {status.phase === "error" && status.message}
              </span>
            </div>
            {status.phase === "scanning" && (
              <div className="w-32 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#38D9A9] transition-all duration-150"
                  style={{ width: `${status.pct}%` }}
                />
              </div>
            )}
            {status.phase === "error" && (
              <button
                type="button"
                onClick={() => setStatus({ phase: "idle" })}
                className="text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* Primary 16:9 Cinema Stage + Editorial Ivory Bottom Deck */}
        <div className="w-full overflow-hidden rounded-xl border border-white/10 bg-[#050C0E] shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
          {/* Top Cinema Video + 60fps HUD Overlay */}
          <div className="group relative aspect-[16/9.1] max-h-[64vh] w-full bg-[#040B0D] overflow-hidden">
            <video
              ref={videoRef}
              playsInline
              crossOrigin="anonymous"
              onClick={sourceMode === "webcam" ? undefined : togglePlay}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              className={`h-full w-full object-cover ${
                sourceMode === "webcam" ? "-scale-x-100" : "cursor-pointer"
              }`}
            />

            {/* Crisp 60fps Canvas HUD Layer */}
            <canvas
              ref={hudCanvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />

            {/* Browser-Use style reddish neon border while webcam is active (fixed on standby, smooth pulse on REC, removed on preview) */}
            {sourceMode === "webcam" && webcamActive && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 z-10 rounded-t-xl ${
                  isRecording
                    ? "webcam-neon-frame-recording"
                    : "webcam-neon-frame"
                }`}
              />
            )}

            {/* Subtle Playback Controls (bottom center of cinema viewport, fade on idle) */}
            {sourceMode !== "webcam" && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full border border-white/14 bg-[#071114]/80 px-2.5 py-1.5 backdrop-blur-md opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#081012] hover:bg-zinc-200 transition cursor-pointer"
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? (
                    <Pause className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleSeek(0)}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                  aria-label="Restart"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                  aria-label={isMuted ? "Unmute" : "Mute"}
                >
                  {isMuted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPlaybackRate((r) => (r === 1 ? 0.5 : 1))}
                  className="rounded-full px-2 py-0.5 font-mono text-[11px] text-zinc-200 hover:bg-white/10 transition cursor-pointer"
                  title="Toggle 0.5x slow motion for micro-expression inspection"
                >
                  {playbackRate === 1 ? "1.0x" : "0.5x"}
                </button>
              </div>
            )}

            {/* Center Play prompt when paused at 0s on Demo */}
            {sourceMode !== "webcam" && !isPlaying && currentTime < 0.05 && status.phase === "idle" && (
              <button
                type="button"
                onClick={togglePlay}
                className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-[#071316]/75 text-white backdrop-blur-md shadow-2xl hover:scale-105 hover:bg-[#071316]/90 transition cursor-pointer z-10"
                aria-label="Play expression tracking demo"
              >
                <Play className="h-7 w-7 fill-white ml-1" />
              </button>
            )}

            {/* Live Webcam Recording Controls */}
            {sourceMode === "webcam" && webcamActive && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 rounded-full border border-white/15 bg-[#071114]/85 px-4 py-2 backdrop-blur-md">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startRecordingWebcam}
                    className="inline-flex items-center gap-2 rounded-full bg-[#F06A5B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#f47d6f] transition cursor-pointer"
                  >
                    <span className="h-2.5 w-2.5 rounded-full bg-white" />
                    Click to record up to 20s &amp; Analyse with Gemini
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecordingAndAnalyze}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#0B0F12] hover:bg-zinc-200 transition cursor-pointer"
                  >
                    <Square className="h-3 w-3 fill-[#F06A5B] text-[#F06A5B]" />
                    Stop &amp; Analyze ({recordSeconds}s / 20s)
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Bottom Editorial Ivory Streamgraph Deck */}
          <StreamgraphTimeline
            frames={timelineFrames}
            captions={analysis?.captions ?? []}
            currentTime={currentTime}
            duration={timelineDuration}
            activeFrame={activeFrame}
            activeCaption={activeCaption}
            readingMode={readingMode}
            onReadingModeChange={setReadingMode}
            onSeek={handleSeek}
          />
        </div>

        {/* Bottom Analytical Strip: Gemini 4 Neon Summary + Jumpable Expression Beats */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#0E1317] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#38D9A9] whitespace-nowrap">
                  {readingMode === "subtext"
                    ? "Gemini 4 Neon · Subtext"
                    : "Gemini 4 Neon · Facial Arc"}
                </span>
                {analysis && (
                  <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap">
                    {analysis.captions.length} beats · {clipDuration.toFixed(1)}s
                    {totalDuration > clipDuration + 1
                      ? ` (auto-cut from ${Math.round(totalDuration)}s)`
                      : ""}
                  </span>
                )}
              </div>
              <p className="text-[13.5px] leading-relaxed text-zinc-200">
                {sourceMode === "webcam" && webcamActive
                  ? "Live 60fps MediaPipe tracking active. Make expressions in front of the camera, then record a clip for Gemini 4 Neon to decode both mechanics and vocal subtext."
                  : readingMode === "subtext"
                    ? analysis?.overallSubtext ||
                      analysis?.summary ||
                      "Run Gemini 4 Neon analysis to decode micro-expressions and vocal subtext."
                    : analysis?.summary ||
                      "Drop any video or record yourself to track 478 3D landmarks and generate frame-locked captions."}
              </p>
            </div>

            {sourceBlob && !analysis && status.phase === "idle" && (
              <div>
                <button
                  type="button"
                  onClick={() =>
                    runGeminiAnalysis(sourceBlob, clipStart, clipEnd, totalDuration, frames)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#38D9A9] px-3 py-1.5 text-xs font-semibold text-[#081214] hover:bg-[#4ce6b8] transition cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Analyze with Gemini 4 Neon
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#0E1317] p-4">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-400">
                Expression Beats (Click to Inspect)
              </span>
              <span className="text-[11px] text-zinc-500">
                Space to play · Drag timeline to scrub
              </span>
            </div>

            {analysis && analysis.captions.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {analysis.captions.map((cap, idx) => {
                  const isActive =
                    activeCaption &&
                    cap.start === activeCaption.start &&
                    cap.title === activeCaption.title;
                  const famColor = FAMILY_STYLES[cap.family].color;
                  return (
                    <button
                      key={`${cap.start}-${idx}`}
                      type="button"
                      onClick={() => handleSeek(cap.start + 0.05)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] transition cursor-pointer ${
                        isActive
                          ? "border-white/30 bg-white/14 text-white font-medium"
                          : "border-white/8 bg-white/[0.03] text-zinc-300 hover:bg-white/8 hover:text-white"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: famColor }}
                      />
                      <span className="font-mono text-[10.5px] text-zinc-400">
                        {cap.start.toFixed(1)}s
                      </span>
                      <span>
                        {readingMode === "subtext" ? cap.subtextTitle : cap.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                {status.phase === "analyzing"
                  ? "Waiting for Gemini 4 Neon beat timestamps..."
                  : "Expression beats will appear here once Gemini 4 Neon finishes analyzing the clip."}
              </p>
            )}
          </div>
        </div>
      </main>

      <ApiKeyModal
        open={keyModalOpen}
        currentKey={apiKey}
        reason={keyModalReason}
        onSave={(key) => {
          saveApiKey(key);
          if (key && sourceBlob && !analysis) {
            runGeminiAnalysis(sourceBlob, clipStart, clipEnd, totalDuration, frames, key);
          }
        }}
        onClose={() => setKeyModalOpen(false)}
      />
    </div>
  );
}
