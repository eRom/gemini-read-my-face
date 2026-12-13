"use client";

import { useMemo, useRef, useState } from "react";
import { ExpressionEmoji } from "./ExpressionEmoji";
import { formatAxisTime } from "@/lib/canvas-renderer";
import {
  FAMILY_ORDER,
  FAMILY_STYLES,
  type ExpressionCaption,
  type ExpressionFamily,
  type TrackingFrame,
} from "@/lib/types";

interface StreamgraphTimelineProps {
  frames: TrackingFrame[];
  captions: ExpressionCaption[];
  currentTime: number;
  duration: number;
  activeFrame: TrackingFrame | null;
  activeCaption: ExpressionCaption | null;
  readingMode: "mechanics" | "subtext";
  onReadingModeChange: (mode: "mechanics" | "subtext") => void;
  onSeek: (timeSec: number) => void;
}

const CHART_W = 1200;
const CHART_H = 124;

/**
 * Generates a smooth SVG path through points using Catmull-Rom -> cubic Bezier interpolation.
 */
function smoothLine(points: [number, number][]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = Math.max(0, Math.min(CHART_H, p1[1] + (p2[1] - p0[1]) / 6));
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = Math.max(0, Math.min(CHART_H, p2[1] - (p3[1] - p1[1]) / 6));
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

function smoothArea(
  topPoints: [number, number][],
  bottomPoints: [number, number][]
): string {
  if (topPoints.length === 0) return "";
  const topPath = smoothLine(topPoints);
  const revBottom = [...bottomPoints].reverse();
  const bottomStart = revBottom[0];
  const bottomRest = smoothLine(revBottom).replace(/^M [^ ]+ [^ ]+/, "");
  return `${topPath} L ${bottomStart[0].toFixed(1)} ${bottomStart[1].toFixed(1)}${bottomRest} Z`;
}

export function StreamgraphTimeline({
  frames,
  captions,
  currentTime,
  duration,
  activeFrame,
  activeCaption,
  readingMode,
  onReadingModeChange,
  onSeek,
}: StreamgraphTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{
    xPct: number;
    time: number;
    label: string;
  } | null>(null);

  const safeDuration = Math.max(0.5, duration);

  // Downsample frames to ~72 crisp points for organic smooth curves without jaggedness
  const { layers, boundaries } = useMemo(() => {
    if (frames.length < 2) {
      return {
        layers: [] as { family: ExpressionFamily; path: string; color: string }[],
        boundaries: [] as string[],
      };
    }

    const targetPts = Math.min(frames.length, 76);
    const sampled: TrackingFrame[] = [];
    for (let i = 0; i < targetPts; i++) {
      const idx = Math.round((i / (targetPts - 1)) * (frames.length - 1));
      sampled.push(frames[idx]);
    }

    const cumBottom = new Array<number>(sampled.length).fill(0);
    const outLayers: { family: ExpressionFamily; path: string; color: string }[] = [];
    const outBoundaries: string[] = [];

    for (let fIdx = 0; fIdx < FAMILY_ORDER.length; fIdx++) {
      const fam = FAMILY_ORDER[fIdx];
      const cumTop = sampled.map((fr, i) =>
        Math.min(1, cumBottom[i] + fr.weights[fam])
      );

      const topPts: [number, number][] = sampled.map((fr, i) => [
        (fr.t / safeDuration) * CHART_W,
        CHART_H * (1 - cumTop[i]),
      ]);
      const botPts: [number, number][] = sampled.map((fr, i) => [
        (fr.t / safeDuration) * CHART_W,
        CHART_H * (1 - cumBottom[i]),
      ]);

      outLayers.push({
        family: fam,
        path: smoothArea(topPts, botPts),
        color: FAMILY_STYLES[fam].color,
      });

      if (fIdx < FAMILY_ORDER.length - 1) {
        outBoundaries.push(smoothLine(topPts));
      }

      for (let i = 0; i < sampled.length; i++) cumBottom[i] = cumTop[i];
    }

    return { layers: outLayers, boundaries: outBoundaries };
  }, [frames, safeDuration]);

  const progress = Math.max(0, Math.min(1, currentTime / safeDuration));
  const playX = progress * CHART_W;

  // Hollow white circles on playhead where layer boundaries cross
  const playheadKnots = useMemo(() => {
    if (!activeFrame) return [];
    const knots: number[] = [];
    let acc = 0;
    for (let i = 0; i < FAMILY_ORDER.length - 1; i++) {
      acc += activeFrame.weights[FAMILY_ORDER[i]];
      if (acc > 0.045 && acc < 0.955) {
        knots.push(CHART_H * (1 - acc));
      }
    }
    return knots;
  }, [activeFrame]);

  const resolveTimeFromPointer = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * safeDuration;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    onSeek(resolveTimeFromPointer(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const t = ratio * safeDuration;
    if (dragging) {
      onSeek(t);
    }
    const cap = captions.find((c) => t >= c.start && t <= c.end);
    setHoverInfo({
      xPct: ratio * 100,
      time: t,
      label: cap
        ? readingMode === "subtext"
          ? cap.subtextTitle
          : cap.title
        : formatAxisTime(t),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const displayFamily: ExpressionFamily =
    activeCaption?.family ?? activeFrame?.dominantFamily ?? "rest";
  const displayMood = activeCaption?.mood ?? "neutral";
  const displayTitle =
    readingMode === "subtext"
      ? activeCaption?.subtextTitle ?? activeCaption?.title ?? "Reading subtext..."
      : activeCaption?.title ?? "Tracking face...";
  const displayDesc =
    readingMode === "subtext"
      ? activeCaption?.subtext ?? activeCaption?.mechanics ?? "Listening to voice and micro-expressions."
      : activeCaption?.mechanics ?? "Analyzing facial muscle activations.";

  // Tick marks
  const wholeDuration = Math.max(1, Math.ceil(safeDuration));
  const majorStep = wholeDuration <= 16 ? 3 : 5;
  const ticks = useMemo(() => {
    const arr: { sec: number; pct: number; major: boolean }[] = [];
    for (let s = 0; s <= wholeDuration; s++) {
      const clamped = Math.min(s, safeDuration);
      arr.push({
        sec: s,
        pct: (clamped / safeDuration) * 100,
        major: s === 0 || s % majorStep === 0 || s === wholeDuration,
      });
    }
    return arr;
  }, [wholeDuration, safeDuration, majorStep]);

  return (
    <section className="w-full bg-[#FAFAF7] text-[#181A1F] px-5 pt-3.5 pb-3 select-none border-t border-black/5">
      {/* Top editorial caption block: clean 2-line hierarchy with zero truncation */}
      <div className="mb-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ExpressionEmoji
              mood={displayMood}
              family={displayFamily}
              size={34}
              className="shrink-0 transition-transform duration-200"
            />
            <h2 className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.02em] text-[#15171C] whitespace-nowrap">
              {displayTitle}
            </h2>
            {readingMode === "subtext" && activeCaption && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-mono font-medium shrink-0 border"
                style={{
                  borderColor: "rgba(24,26,31,0.12)",
                  backgroundColor: "rgba(24,26,31,0.04)",
                  color: "#2E323B",
                }}
                title="Voice + face emotional congruence score estimated by Gemini 4 Neon"
              >
                {activeCaption.authenticity}% genuine
              </span>
            )}
          </div>

          {/* Right: 5-family legend + Mechanics/Subtext toggle */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-3.5 text-[12.5px] font-medium text-[#2A2D34]">
              {FAMILY_ORDER.map((fam) => (
                <span key={fam} className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: FAMILY_STYLES[fam].color }}
                  />
                  {FAMILY_STYLES[fam].label}
                </span>
              ))}
            </div>

            {/* Astra parity vs Gemini Neon Subtext switch */}
            <div
              className="inline-flex items-center rounded-full bg-[#ECEBE4] p-0.5 text-[11.5px] font-medium"
              role="tablist"
              aria-label="Reading layer"
            >
              <button
                type="button"
                role="tab"
                aria-selected={readingMode === "mechanics"}
                onClick={() => onReadingModeChange("mechanics")}
                className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
                  readingMode === "mechanics"
                    ? "bg-white text-[#15171C] shadow-xs"
                    : "text-[#5C606B] hover:text-[#15171C]"
                }`}
              >
                Mechanics
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={readingMode === "subtext"}
                onClick={() => onReadingModeChange("subtext")}
                className={`px-2.5 py-1 rounded-full transition-all cursor-pointer flex items-center gap-1 ${
                  readingMode === "subtext"
                    ? "bg-[#15171C] text-white shadow-xs"
                    : "text-[#5C606B] hover:text-[#15171C]"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#38D9A9]" />
                Subtext
              </button>
            </div>
          </div>
        </div>

        {/* Full editorial caption sentence, never clipped */}
        <p className="pl-[46px] text-[14px] sm:text-[15px] leading-snug text-[#3A3E47]">
          {displayDesc}
        </p>
      </div>

      {/* Interactive 100% stacked streamgraph */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setDragging(false);
          setHoverInfo(null);
        }}
        className="relative w-full cursor-ew-resize touch-none"
      >
        {hoverInfo && (
          <div
            className="pointer-events-none absolute -top-7 z-20 -translate-x-1/2 rounded-md bg-[#15171C] px-2 py-0.5 text-[11px] font-medium text-white shadow-sm whitespace-nowrap"
            style={{ left: `${Math.max(5, Math.min(95, hoverInfo.xPct))}%` }}
          >
            <span className="font-mono opacity-75 mr-1.5">
              {hoverInfo.time.toFixed(1)}s
            </span>
            {hoverInfo.label}
          </div>
        )}

        <div className="relative h-[92px] sm:h-[104px] w-full overflow-visible">
          {layers.length > 0 ? (
            <svg
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              preserveAspectRatio="none"
              className="h-full w-full block rounded-[3px] overflow-hidden"
            >
              <defs>
                <clipPath id="past-clip">
                  <rect x="0" y="0" width={playX} height={CHART_H} />
                </clipPath>
                <clipPath id="future-clip">
                  <rect
                    x={playX}
                    y="0"
                    width={Math.max(0, CHART_W - playX)}
                    height={CHART_H}
                  />
                </clipPath>
              </defs>

              {/* Future (pastel washed out) */}
              <g clipPath="url(#future-clip)" opacity="0.28">
                {layers.map((layer) => (
                  <path key={`f-${layer.family}`} d={layer.path} fill={layer.color} />
                ))}
                {boundaries.map((d, idx) => (
                  <path
                    key={`fb-${idx}`}
                    d={d}
                    fill="none"
                    stroke="#FAFAF7"
                    strokeWidth="2"
                  />
                ))}
              </g>

              {/* Past (vivid saturated) */}
              <g clipPath="url(#past-clip)" opacity="0.96">
                {layers.map((layer) => (
                  <path key={`p-${layer.family}`} d={layer.path} fill={layer.color} />
                ))}
                {boundaries.map((d, idx) => (
                  <path
                    key={`pb-${idx}`}
                    d={d}
                    fill="none"
                    stroke="#FAFAF7"
                    strokeWidth="2"
                  />
                ))}
              </g>

              {/* Subtle vertical grid lines every major step */}
              {ticks
                .filter((tk) => tk.major && tk.sec > 0 && tk.sec < wholeDuration)
                .map((tk) => (
                  <line
                    key={`grid-${tk.sec}`}
                    x1={(tk.pct / 100) * CHART_W}
                    x2={(tk.pct / 100) * CHART_W}
                    y1={0}
                    y2={CHART_H}
                    stroke="rgba(255,255,255,0.42)"
                    strokeWidth="1"
                  />
                ))}
            </svg>
          ) : (
            <div className="h-full w-full rounded-[3px] bg-gradient-to-r from-[#ECEBE4] via-[#F2F1EA] to-[#ECEBE4] animate-pulse flex items-center justify-center text-xs text-[#6B707B] font-mono">
              Scanning facial landmarks...
            </div>
          )}

          {/* Playhead overlay (non-stretched crisp circles) */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-10"
            style={{ left: `${progress * 100}%` }}
          >
            <div className="absolute -top-1 -bottom-1 -left-[1px] w-[2px] bg-[#15171C]" />
            <div className="absolute -top-[5px] -left-[4.5px] h-[9px] w-[9px] rounded-full bg-[#15171C]" />
            <div className="absolute -bottom-[4px] -left-[4px] h-[8px] w-[8px] rounded-full bg-[#15171C]" />
            {playheadKnots.map((ky, i) => (
              <div
                key={i}
                className="absolute -left-[4px] h-[8px] w-[8px] rounded-full bg-[#FAFAF7] border-[1.75px] border-[#15171C]"
                style={{ top: `calc(${(ky / CHART_H) * 100}% - 4px)` }}
              />
            ))}
          </div>
        </div>

        {/* Time axis ticks & labels */}
        <div className="relative h-5 mt-1 w-full">
          {ticks.map((tk) => (
            <div
              key={tk.sec}
              className="absolute top-0 flex flex-col items-center"
              style={{
                left: `${tk.pct}%`,
                transform:
                  tk.sec === 0
                    ? "translateX(0%)"
                    : tk.sec === wholeDuration
                      ? "translateX(-100%)"
                      : "translateX(-50%)",
              }}
            >
              <span
                className={`block w-px ${
                  tk.major ? "h-1.5 bg-[#B8B7AE]" : "h-1 bg-[#D6D5CD]"
                }`}
              />
              {tk.major && (
                <span className="mt-0.5 text-[11px] font-mono text-[#525660]">
                  {formatAxisTime(tk.sec)}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
