"use client";

import {
  FEATURE_LOOPS,
  METRIC_MESH_DOT,
  WIREFRAME_EDGES,
} from "./face-mesh-topology";
import {
  FAMILY_ORDER,
  FAMILY_STYLES,
  METRIC_CONFIG,
  type EmojiMood,
  type ExpressionCaption,
  type ExpressionFamily,
  type MetricId,
  type TrackingFrame,
} from "./types";

export interface HudRenderOptions {
  /** Video element or canvas frame to draw underneath (optional when rendering overlay-only) */
  video?: HTMLVideoElement | null;
  /** Mirror horizontally (for live webcam preview) */
  mirror?: boolean;
  /** Current interpolated tracking frame */
  frame: TrackingFrame | null;
  /** Active Gemini caption at current timestamp */
  caption: ExpressionCaption | null;
  /** Current clip time in seconds */
  currentTime: number;
  /** Total clip duration in seconds */
  duration: number;
  /** Display mode for caption text */
  readingMode: "mechanics" | "subtext";
  /** If true, renders the full composite (73% cinema HUD + 27% ivory bottom deck) for video export */
  includeBottomDeck?: boolean;
  /** Full tracking timeline required when includeBottomDeck is true */
  allFrames?: TrackingFrame[];
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const hundredths = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(
    hundredths
  ).padStart(2, "0")}`;
}

export function formatAxisTime(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Renders the top Cinema Dark HUD (and optionally the full video + ivory bottom deck for export).
 */
export function renderHudCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: HudRenderOptions
): void {
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  const isExport = Boolean(opts.includeBottomDeck);
  const hudHeight = isExport ? Math.round(height * 0.70) : height;
  const fitMode: "cover" | "contain" = isExport ? "contain" : "cover";

  // Fill deep cinema studio base for export (so soft feathered side edges blend seamlessly)
  if (isExport) {
    ctx.fillStyle = "#040C0E";
    ctx.fillRect(0, 0, width, hudHeight);
  }

  // 1. Optional video frame (used during export or mirrored webcam canvas)
  if (opts.video && opts.video.readyState >= 2) {
    drawVideoFramed(ctx, opts.video, 0, 0, width, hudHeight, Boolean(opts.mirror), fitMode);
  }

  // 2. Cinema dark side vignettes for razor-sharp HUD contrast
  drawCinemaVignette(ctx, width, hudHeight);

  // Resolve active metric & family (prefer Gemini caption's metric when present so HUD and deck match seamlessly)
  const activeMetric: MetricId =
    opts.caption?.metric ?? opts.frame?.dominantMetric ?? "cornerLift";
  const activeFamily: ExpressionFamily =
    opts.caption?.family ??
    METRIC_CONFIG[activeMetric].family ??
    opts.frame?.dominantFamily ??
    "rest";
  const familyStyle = FAMILY_STYLES[activeFamily];
  const metricCfg = METRIC_CONFIG[activeMetric];
  const metricValue = opts.frame ? opts.frame.metrics[activeMetric] : 0.25;

  // 3. Top-left header: [ • ] EXPRESSION TRACKING
  drawTopLeftHeader(ctx, width, hudHeight, familyStyle.color);

  // 4. Top-right timecode: • 00:10.57
  drawTopRightTimecode(ctx, width, hudHeight, familyStyle.color, opts.currentTime);

  // 5. Left-side metric readout + 28-bar segmented meter + curved S-callout to face anchor
  drawMetricCallout(
    ctx,
    width,
    hudHeight,
    metricCfg.label,
    metricValue,
    familyStyle.color,
    opts.frame,
    metricCfg.anchorKey,
    Boolean(opts.mirror),
    opts.video,
    fitMode
  );

  // 6. Right-side circular 3D Face Mesh medallion with radar ticks & active zone highlight
  drawFaceMeshMedallion(
    ctx,
    width,
    hudHeight,
    opts.frame,
    activeMetric,
    familyStyle.color
  );

  // 7. Optional editorial ivory bottom deck (for 1-click MP4/WebM export)
  if (opts.includeBottomDeck) {
    drawBottomDeckForExport(
      ctx,
      0,
      hudHeight,
      width,
      height - hudHeight,
      opts
    );
  }

  ctx.restore();
}

function computeVideoDrawRect(
  w: number,
  h: number,
  vw: number,
  vh: number,
  fitMode: "cover" | "contain"
): { dx: number; dy: number; dw: number; dh: number } {
  const safeVw = vw || 1280;
  const safeVh = vh || 720;
  const scale =
    fitMode === "contain"
      ? Math.min(w / safeVw, h / safeVh)
      : Math.max(w / safeVw, h / safeVh);
  const dw = safeVw * scale;
  const dh = safeVh * scale;
  const dx = (w - dw) * 0.5;
  const dy = (h - dh) * 0.5;
  return { dx, dy, dw, dh };
}

function drawVideoFramed(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number,
  mirror: boolean,
  fitMode: "cover" | "contain"
) {
  const { dx, dy, dw, dh } = computeVideoDrawRect(
    w,
    h,
    video.videoWidth || 1280,
    video.videoHeight || 720,
    fitMode
  );

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (mirror) {
    ctx.translate(x + w, y);
    ctx.scale(-1, 1);
    ctx.drawImage(video, w - dx - dw, dy, dw, dh);
  } else {
    ctx.drawImage(video, x + dx, y + dy, dw, dh);
  }

  // Softly feather the left and right edges when letterboxed in contain mode so the video melts into the dark studio backdrop
  if (fitMode === "contain" && dx > 2) {
    const feather = Math.min(110, dw * 0.14);
    const leftEdge = ctx.createLinearGradient(x + dx, 0, x + dx + feather, 0);
    leftEdge.addColorStop(0, "rgba(4, 12, 14, 1)");
    leftEdge.addColorStop(1, "rgba(4, 12, 14, 0)");
    ctx.fillStyle = leftEdge;
    ctx.fillRect(x + dx - 1, y, feather + 2, h);

    const rightEdge = ctx.createLinearGradient(
      x + dx + dw - feather,
      0,
      x + dx + dw,
      0
    );
    rightEdge.addColorStop(0, "rgba(4, 12, 14, 0)");
    rightEdge.addColorStop(1, "rgba(4, 12, 14, 1)");
    ctx.fillStyle = rightEdge;
    ctx.fillRect(x + dx + dw - feather - 1, y, feather + 2, h);
  }
  ctx.restore();
}

function drawCinemaVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
) {
  // Left dark editorial wash
  const leftGrad = ctx.createLinearGradient(0, 0, w * 0.34, 0);
  leftGrad.addColorStop(0, "rgba(4, 14, 16, 0.90)");
  leftGrad.addColorStop(0.55, "rgba(4, 14, 16, 0.52)");
  leftGrad.addColorStop(1, "rgba(4, 14, 16, 0)");
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, 0, w * 0.35, h);

  // Right subtle wash behind medallion
  const rightGrad = ctx.createLinearGradient(w * 0.68, 0, w, 0);
  rightGrad.addColorStop(0, "rgba(4, 14, 16, 0)");
  rightGrad.addColorStop(0.65, "rgba(4, 14, 16, 0.42)");
  rightGrad.addColorStop(1, "rgba(4, 14, 16, 0.78)");
  ctx.fillStyle = rightGrad;
  ctx.fillRect(w * 0.68, 0, w * 0.32, h);

  // Top & bottom subtle edge grounding
  const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.18);
  topGrad.addColorStop(0, "rgba(4, 12, 14, 0.58)");
  topGrad.addColorStop(1, "rgba(4, 12, 14, 0)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, h * 0.18);
}

function drawTopLeftHeader(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: string
) {
  const padX = w * 0.032;
  const padY = h * 0.056;
  const boxSize = Math.max(16, Math.round(h * 0.042));
  const corner = boxSize * 0.3;

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.88)";
  ctx.lineWidth = Math.max(1.5, boxSize * 0.085);
  ctx.lineCap = "round";

  const x0 = padX;
  const y0 = padY;
  const x1 = x0 + boxSize;
  const y1 = y0 + boxSize;

  // Four viewfinder corners
  ctx.beginPath();
  // TL
  ctx.moveTo(x0, y0 + corner);
  ctx.lineTo(x0, y0);
  ctx.lineTo(x0 + corner, y0);
  // TR
  ctx.moveTo(x1 - corner, y0);
  ctx.lineTo(x1, y0);
  ctx.lineTo(x1, y0 + corner);
  // BR
  ctx.moveTo(x1, y1 - corner);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 - corner, y1);
  // BL
  ctx.moveTo(x0 + corner, y1);
  ctx.lineTo(x0, y1);
  ctx.lineTo(x0, y1 - corner);
  ctx.stroke();

  // Active center dot
  ctx.beginPath();
  ctx.arc(x0 + boxSize / 2, y0 + boxSize / 2, boxSize * 0.17, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Label
  const fontSize = Math.max(11, Math.round(h * 0.028));
  ctx.font = `600 ${fontSize}px "Inter", -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.textBaseline = "middle";
  const label = "EXPRESSION TRACKING";
  drawSpacedText(ctx, label, x1 + boxSize * 0.55, y0 + boxSize * 0.52, fontSize * 0.18);
  ctx.restore();
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number
) {
  let cursor = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + tracking;
  }
}

function drawTopRightTimecode(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: string,
  currentTime: number
) {
  const padX = w * 0.032;
  const padY = h * 0.077;
  const fontSize = Math.max(12, Math.round(h * 0.031));
  const tc = formatTimecode(currentTime);

  ctx.save();
  ctx.font = `500 ${fontSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.fillText(tc, w - padX, padY);

  const textWidth = ctx.measureText(tc).width;
  const dotX = w - padX - textWidth - fontSize * 0.72;
  ctx.beginPath();
  ctx.arc(dotX, padY, Math.max(3, fontSize * 0.18), 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.restore();
}

function mapVideoPointToHud(
  normX: number,
  normY: number,
  w: number,
  h: number,
  mirror: boolean,
  video?: HTMLVideoElement | null,
  fitMode: "cover" | "contain" = "cover"
): { x: number; y: number } {
  const rawX = mirror ? 1 - normX : normX;
  const { dx, dy, dw, dh } = computeVideoDrawRect(
    w,
    h,
    video?.videoWidth || 16,
    video?.videoHeight || 9,
    fitMode
  );
  return {
    x: dx + rawX * dw,
    y: dy + normY * dh,
  };
}

function drawMetricCallout(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  label: string,
  value: number,
  accent: string,
  frame: TrackingFrame | null,
  anchorKey: keyof TrackingFrame["anchors"],
  mirror: boolean,
  video?: HTMLVideoElement | null,
  fitMode: "cover" | "contain" = "cover"
) {
  const leftX = w * 0.034;
  const labelY = h * 0.43;
  const fontSize = Math.max(15, Math.round(h * 0.044));

  ctx.save();
  // Metric title
  ctx.font = `600 ${fontSize}px "Inter", -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 10;
  ctx.fillText(label, leftX, labelY);
  ctx.shadowBlur = 0;

  // Segmented 28-bar horizontal intensity meter
  const barCount = 28;
  const meterW = Math.min(w * 0.145, 220);
  const barGap = meterW / barCount;
  const barW = Math.max(2, barGap * 0.54);
  const barH = Math.max(11, h * 0.028);
  const meterY = labelY + h * 0.028;
  const activeBars = Math.max(1, Math.round(Math.max(0, Math.min(1, value)) * barCount));

  for (let i = 0; i < barCount; i++) {
    const bx = leftX + i * barGap;
    const isActive = i < activeBars;
    ctx.fillStyle = isActive ? accent : "rgba(255, 255, 255, 0.22)";
    ctx.fillRect(bx, meterY, barW, barH);
  }

  // Dynamic callout line to exact facial landmark
  if (frame) {
    const anchorNorm = frame.anchors[anchorKey];
    const target = mapVideoPointToHud(
      anchorNorm.x,
      anchorNorm.y,
      w,
      h,
      mirror,
      video,
      fitMode
    );

    const startX = leftX + meterW + w * 0.014;
    const startY = meterY + barH * 0.5;
    const elbow1X = startX + Math.max(24, (target.x - startX) * 0.16);
    const elbow2X = elbow1X + Math.max(36, Math.min(96, (target.x - elbow1X) * 0.34));

    // Subtle dark halo behind callout line so it reads over bright skin/background
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(elbow1X, startY);
    ctx.bezierCurveTo(
      (elbow1X + elbow2X) * 0.55,
      startY,
      (elbow1X + elbow2X) * 0.45,
      target.y,
      elbow2X,
      target.y
    );
    ctx.lineTo(target.x - 10, target.y);

    ctx.strokeStyle = "rgba(0, 0, 0, 0.38)";
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 1.35;
    ctx.stroke();

    // Small origin dot next to meter
    ctx.beginPath();
    ctx.arc(startX, startY, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();

    // Concentric target ring on the face
    const ringR = Math.max(7, h * 0.017);
    ctx.beginPath();
    ctx.arc(target.x, target.y, ringR + 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(0,0,0,0.42)";
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(target.x, target.y, ringR, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(10, 20, 24, 0.38)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(target.x, target.y, Math.max(3, ringR * 0.38), 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.fill();
  }

  ctx.restore();
}

function drawFaceMeshMedallion(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frame: TrackingFrame | null,
  activeMetric: MetricId,
  accent: string
) {
  const radius = Math.min(w * 0.125, h * 0.305);
  const cx = w - radius - w * 0.042;
  const cy = h * 0.51;

  ctx.save();

  // Dark translucent glass disk
  const diskGrad = ctx.createRadialGradient(
    cx,
    cy - radius * 0.15,
    radius * 0.08,
    cx,
    cy,
    radius
  );
  diskGrad.addColorStop(0, "rgba(12, 34, 40, 0.62)");
  diskGrad.addColorStop(0.75, "rgba(6, 18, 22, 0.66)");
  diskGrad.addColorStop(1, "rgba(4, 12, 16, 0.72)");

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = diskGrad;
  ctx.fill();

  // Outer radar ring & ticks
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(210, 242, 248, 0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const tickCount = 72;
  for (let i = 0; i < tickCount; i++) {
    const angle = (i / tickCount) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const innerR = radius - (isMajor ? 7 : 3.5);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
    ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    ctx.strokeStyle = isMajor
      ? "rgba(220, 245, 250, 0.42)"
      : "rgba(220, 245, 250, 0.18)";
    ctx.lineWidth = isMajor ? 1.2 : 0.8;
    ctx.stroke();
  }

  // Orbiting pose/activity pip on the radar perimeter
  const yaw = frame?.pose.yaw ?? 0;
  const pipAngle = Math.PI * 0.35 + yaw * 1.6;
  ctx.beginPath();
  ctx.arc(
    cx + Math.cos(pipAngle) * radius,
    cy + Math.sin(pipAngle) * radius,
    3,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.shadowBlur = 0;

  if (!frame || frame.mesh.length < 90 * 3) {
    ctx.restore();
    return;
  }

  // Project normalized 92-vertex 3D mesh into medallion
  const meshScale = radius * 0.76;
  const vertCount = Math.floor(frame.mesh.length / 3);
  const projected: { x: number; y: number; z: number }[] = new Array(vertCount);

  for (let i = 0; i < vertCount; i++) {
    const mx = frame.mesh[i * 3];
    const my = frame.mesh[i * 3 + 1];
    const mz = frame.mesh[i * 3 + 2];
    const persp = 1 / (1 + mz * 0.16);
    projected[i] = {
      x: cx + mx * meshScale * persp,
      y: cy + my * meshScale * persp + radius * 0.03,
      z: mz,
    };
  }

  const drawEdges = (
    edges: [number, number][],
    stroke: string,
    lineWidth: number,
    glow = false
  ) => {
    ctx.beginPath();
    for (const [a, b] of edges) {
      const pa = projected[a];
      const pb = projected[b];
      if (!pa || !pb) continue;
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    if (glow) {
      ctx.shadowColor = stroke;
      ctx.shadowBlur = 9;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  };

  // Delicate interior triangulation web
  drawEdges(WIREFRAME_EDGES, "rgba(210, 244, 250, 0.24)", 0.75);

  // Structural facial contours
  drawEdges(FEATURE_LOOPS.faceOval, "rgba(235, 252, 255, 0.72)", 1.25);
  drawEdges(FEATURE_LOOPS.nose, "rgba(220, 246, 250, 0.48)", 0.95);
  drawEdges(FEATURE_LOOPS.rightBrow, "rgba(235, 252, 255, 0.58)", 1.05);
  drawEdges(FEATURE_LOOPS.leftBrow, "rgba(235, 252, 255, 0.58)", 1.05);
  drawEdges(FEATURE_LOOPS.rightEye, "rgba(235, 252, 255, 0.65)", 1.05);
  drawEdges(FEATURE_LOOPS.leftEye, "rgba(235, 252, 255, 0.65)", 1.05);
  drawEdges(FEATURE_LOOPS.outerLips, "rgba(235, 252, 255, 0.68)", 1.15);
  drawEdges(FEATURE_LOOPS.innerLips, "rgba(210, 242, 248, 0.48)", 0.95);

  // Subtle vertex dots
  ctx.fillStyle = "rgba(230, 250, 255, 0.45)";
  for (let i = 0; i < projected.length; i++) {
    const p = projected[i];
    ctx.fillRect(p.x - 0.85, p.y - 0.85, 1.7, 1.7);
  }

  // Highlight active anatomical region in category accent color
  const zone = METRIC_CONFIG[activeMetric].highlightZone;
  if (zone === "mouth" || zone === "jaw") {
    drawEdges(FEATURE_LOOPS.outerLips, accent, 2.0, true);
    drawEdges(FEATURE_LOOPS.innerLips, accent, 1.4, true);
  } else if (zone === "brows") {
    drawEdges(FEATURE_LOOPS.rightBrow, accent, 2.1, true);
    drawEdges(FEATURE_LOOPS.leftBrow, accent, 2.1, true);
  } else if (zone === "eyes") {
    drawEdges(FEATURE_LOOPS.rightEye, accent, 2.0, true);
    drawEdges(FEATURE_LOOPS.leftEye, accent, 2.0, true);
  }

  // Glowing targeted vertex dot on the mesh
  const dotIdx = METRIC_MESH_DOT[activeMetric];
  const dotPt = projected[dotIdx];
  if (dotPt) {
    ctx.beginPath();
    ctx.arc(dotPt.x, dotPt.y, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  ctx.restore();
}

/**
 * Renders the crisp editorial ivory bottom deck into the export canvas (1:1 match with the React UI).
 */
function drawBottomDeckForExport(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: HudRenderOptions
) {
  ctx.save();
  ctx.fillStyle = "#FAFAF7";
  ctx.fillRect(x, y, w, h);

  const padX = w * 0.032;
  const row1Y = y + h * 0.145;
  const row2Y = y + h * 0.285;
  const headerH = h * 0.365;

  const caption = opts.caption;
  const family: ExpressionFamily =
    caption?.family ?? opts.frame?.dominantFamily ?? "rest";
  const mood: EmojiMood = caption?.mood ?? "neutral";
  const familyStyle = FAMILY_STYLES[family];

  // Pictogram circle
  const emojiR = Math.min(17, h * 0.08);
  drawExportEmoji(ctx, padX + emojiR, row1Y, emojiR, familyStyle.color, mood);

  // Row 1: Title + optional Subtext authenticity pill + right-side 5-family legend
  const titleText =
    opts.readingMode === "subtext"
      ? caption?.subtextTitle || caption?.title || "Reading"
      : caption?.title || "Tracking";
  const descText =
    opts.readingMode === "subtext"
      ? caption?.subtext || caption?.mechanics || ""
      : caption?.mechanics || "";

  const titleFontSize = Math.max(17, Math.round(h * 0.105));
  ctx.font = `700 ${titleFontSize}px "Inter", -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = "#181A1F";
  ctx.textBaseline = "middle";
  const titleX = padX + emojiR * 2 + 12;
  ctx.fillText(titleText, titleX, row1Y);

  if (opts.readingMode === "subtext" && caption) {
    const titleW = ctx.measureText(titleText).width;
    const pillText = `${caption.authenticity}% genuine`;
    const pillFont = Math.max(10, Math.round(h * 0.055));
    ctx.font = `500 ${pillFont}px "JetBrains Mono", ui-monospace, monospace`;
    const pillTextW = ctx.measureText(pillText).width;
    const pillX = titleX + titleW + 12;
    const pillW = pillTextW + 16;
    const pillH = pillFont + 9;
    const pillY = row1Y - pillH * 0.5;
    ctx.fillStyle = "rgba(24, 26, 31, 0.05)";
    ctx.strokeStyle = "rgba(24, 26, 31, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillH * 0.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#2E323B";
    ctx.fillText(pillText, pillX + 8, row1Y);
  }

  // Right legend
  const legendFont = Math.max(11, Math.round(h * 0.062));
  ctx.font = `500 ${legendFont}px "Inter", -apple-system, BlinkMacSystemFont, sans-serif`;
  let lx = w - padX;
  for (let i = FAMILY_ORDER.length - 1; i >= 0; i--) {
    const f = FAMILY_STYLES[FAMILY_ORDER[i]];
    const tw = ctx.measureText(f.label).width;
    ctx.fillStyle = "#2A2D34";
    ctx.textAlign = "right";
    ctx.fillText(f.label, lx, row1Y);
    ctx.beginPath();
    ctx.arc(lx - tw - 9, row1Y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = f.color;
    ctx.fill();
    lx -= tw + 26;
  }
  ctx.textAlign = "left";

  // Row 2: Full caption sentence aligned with title (never truncated)
  const descFontSize = Math.max(13, Math.round(h * 0.072));
  ctx.font = `400 ${descFontSize}px "Inter", -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = "#3A3E47";
  const maxDescW = w - padX - titleX;
  ctx.fillText(truncateText(ctx, descText, Math.max(200, maxDescW)), titleX, row2Y);

  // Stacked area chart
  const chartX = padX;
  const chartY = y + headerH;
  const chartW = w - padX * 2;
  const chartH = h - headerH - Math.max(24, h * 0.145);
  const frames = opts.allFrames ?? [];
  const duration = Math.max(0.5, opts.duration);
  const progress = Math.max(0, Math.min(1, opts.currentTime / duration));
  const playX = chartX + progress * chartW;

  if (frames.length >= 2) {
    const drawLayers = (alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      // Stack bottom-to-top: smile, browLift, squint, lipShape, rest
      const cumBottom = new Array<number>(frames.length).fill(0);
      for (const fam of FAMILY_ORDER) {
        const cumTop = frames.map((fr, idx) =>
          Math.min(1, cumBottom[idx] + fr.weights[fam])
        );
        ctx.beginPath();
        for (let i = 0; i < frames.length; i++) {
          const px = chartX + (frames[i].t / duration) * chartW;
          const py = chartY + chartH * (1 - cumTop[i]);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        for (let i = frames.length - 1; i >= 0; i--) {
          const px = chartX + (frames[i].t / duration) * chartW;
          const py = chartY + chartH * (1 - cumBottom[i]);
          ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = FAMILY_STYLES[fam].color;
        ctx.fill();
        ctx.strokeStyle = "rgba(250, 250, 247, 0.85)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        for (let i = 0; i < frames.length; i++) cumBottom[i] = cumTop[i];
      }
      ctx.restore();
    };

    // Future pastel
    ctx.save();
    ctx.beginPath();
    ctx.rect(chartX, chartY, chartW, chartH);
    ctx.clip();
    drawLayers(0.28);
    ctx.restore();

    // Past vivid
    ctx.save();
    ctx.beginPath();
    ctx.rect(chartX, chartY, Math.max(0, playX - chartX), chartH);
    ctx.clip();
    drawLayers(0.95);
    ctx.restore();
  }

  // Playhead vertical line + boundary circles
  ctx.strokeStyle = "#14161A";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(playX, chartY - 3);
  ctx.lineTo(playX, chartY + chartH + 3);
  ctx.stroke();

  ctx.fillStyle = "#14161A";
  ctx.beginPath();
  ctx.arc(playX, chartY - 3, 3.6, 0, Math.PI * 2);
  ctx.arc(playX, chartY + chartH + 3, 3.4, 0, Math.PI * 2);
  ctx.fill();

  if (opts.frame) {
    let acc = 0;
    for (let i = 0; i < FAMILY_ORDER.length - 1; i++) {
      acc += opts.frame.weights[FAMILY_ORDER[i]];
      const iy = chartY + chartH * (1 - acc);
      if (acc > 0.04 && acc < 0.96) {
        ctx.beginPath();
        ctx.arc(playX, iy, 3.1, 0, Math.PI * 2);
        ctx.fillStyle = "#FAFAF7";
        ctx.fill();
        ctx.strokeStyle = "#14161A";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  // Time axis labels
  const stepSec = duration <= 16 ? 3 : 5;
  const axisFont = Math.max(10, Math.round(h * 0.068));
  ctx.font = `500 ${axisFont}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillStyle = "#4A4E57";
  ctx.textBaseline = "top";
  for (let s = 0; s <= Math.ceil(duration); s++) {
    const tx = chartX + Math.min(1, s / duration) * chartW;
    ctx.strokeStyle = "#CFCFC7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx, chartY + chartH + 4);
    ctx.lineTo(tx, chartY + chartH + (s % stepSec === 0 ? 8 : 6));
    ctx.stroke();
    if (s % stepSec === 0 || s === Math.round(duration)) {
      ctx.textAlign = s === 0 ? "left" : s >= duration - 0.5 ? "right" : "center";
      ctx.fillText(formatAxisTime(s), tx, chartY + chartH + 10);
    }
  }

  ctx.restore();
}

function drawExportEmoji(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  mood: EmojiMood
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  const ink = "#1B1E23";
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.5, r * 0.11);
  ctx.lineCap = "round";

  const eyeY = cy - r * 0.18;
  const eyeOff = r * 0.31;
  ctx.beginPath();
  ctx.arc(cx - eyeOff, eyeY, r * 0.11, 0, Math.PI * 2);
  ctx.arc(cx + eyeOff, eyeY, r * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  if (mood === "wideGrin" || mood === "smile" || mood === "hintSmile") {
    ctx.arc(cx, cy + r * 0.08, r * 0.36, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (mood === "jawDrop") {
    ctx.ellipse(cx, cy + r * 0.3, r * 0.2, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === "pursedLips") {
    ctx.arc(cx, cy + r * 0.28, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(cx - r * 0.28, cy + r * 0.28);
    ctx.lineTo(cx + r * 0.28, cy + r * 0.28);
    ctx.stroke();
  }
  ctx.restore();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 4 && ctx.measureText(out + "...").width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + "...";
}
