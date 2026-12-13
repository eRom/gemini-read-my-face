export type ExpressionFamily =
  | "smile"
  | "browLift"
  | "squint"
  | "lipShape"
  | "rest";

export type MetricId =
  | "cornerLift"
  | "browHeight"
  | "browTension"
  | "eyelidGap"
  | "jawOpening"
  | "lipRounding";

export type EmojiMood =
  | "smile"
  | "wideGrin"
  | "hintSmile"
  | "browLift"
  | "highArch"
  | "squint"
  | "furrow"
  | "eyesUp"
  | "eyesDown"
  | "jawDrop"
  | "pursedLips"
  | "neutral";

export interface FamilyWeights {
  smile: number;
  browLift: number;
  squint: number;
  lipShape: number;
  rest: number;
}

export interface MetricValues {
  cornerLift: number;
  browHeight: number;
  browTension: number;
  eyelidGap: number;
  jawOpening: number;
  lipRounding: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface AnchorPoints {
  mouthCorner: Point2D;
  browOuter: Point2D;
  browInner: Point2D;
  eyelid: Point2D;
  jaw: Point2D;
  lipCenter: Point2D;
}

/**
 * Compact per-frame tracking sample computed at 15-30Hz and smoothly interpolated at 60fps.
 */
export interface TrackingFrame {
  /** Timestamp in seconds relative to clip start */
  t: number;
  /** Normalized 0..1 stacked family proportions (sum = 1) */
  weights: FamilyWeights;
  /** Raw intensity 0..1 for the 6 HUD metrics */
  metrics: MetricValues;
  /** Active metric automatically inferred from blendshapes */
  dominantMetric: MetricId;
  /** Active expression family */
  dominantFamily: ExpressionFamily;
  /** Normalized 0..1 video-space coordinates for callout targets */
  anchors: AnchorPoints;
  /** Head pose Euler angles in radians (yaw, pitch, roll) */
  pose: { yaw: number; pitch: number; roll: number };
  /**
   * Subsampled canonical mesh points in normalized face-local coordinates [-1..1]
   * used to draw the right-side 3D wireframe medallion with zero extra runtime cost.
   * For live/video tracking we store the 68+ key wireframe vertices + contour indices,
   * OR all 468 points quantized when live.
   */
  mesh: number[]; // flat [x0, y0, z0, x1, y1, z1, ...]
}

export interface ExpressionCaption {
  /** Start time in seconds */
  start: number;
  /** End time in seconds */
  end: number;
  /** Dominant family for color coding */
  family: ExpressionFamily;
  /** Dominant mechanical metric for HUD callout */
  metric: MetricId;
  /** Custom flat face pictogram style */
  mood: EmojiMood;
  /** Short crisp title, e.g. "High arch", "Wide grin", "Furrow" */
  title: string;
  /** Concise mechanical description (Astra parity) */
  mechanics: string;
  /** Gemini 4 Neon deeper reading: real emotion / subtext combining micro-expressions + vocal tone */
  subtextTitle: string;
  subtext: string;
  /** Perceived emotional congruence 0..100 (100 = fully genuine, lower = masked/guarded) */
  authenticity: number;
}

export interface VideoAnalysisResult {
  model: string;
  duration: number;
  clipStart: number;
  clipEnd: number;
  summary: string;
  overallSubtext: string;
  captions: ExpressionCaption[];
  agenticPasses?: number;
}

export interface FamilyStyle {
  id: ExpressionFamily;
  label: string;
  color: string;
  softColor: string;
  darkAccent: string;
}

export const FAMILY_STYLES: Record<ExpressionFamily, FamilyStyle> = {
  smile: {
    id: "smile",
    label: "Smile",
    color: "#F4B433",
    softColor: "rgba(244, 180, 51, 0.28)",
    darkAccent: "#F7C552",
  },
  browLift: {
    id: "browLift",
    label: "Brow lift",
    color: "#38D9A9",
    softColor: "rgba(56, 217, 169, 0.25)",
    darkAccent: "#4CE6B8",
  },
  squint: {
    id: "squint",
    label: "Squint",
    color: "#F06A5B",
    softColor: "rgba(240, 106, 91, 0.25)",
    darkAccent: "#F57E70",
  },
  lipShape: {
    id: "lipShape",
    label: "Lip shape",
    color: "#5BA8F7",
    softColor: "rgba(91, 168, 247, 0.25)",
    darkAccent: "#74B8FA",
  },
  rest: {
    id: "rest",
    label: "Rest",
    color: "#CFD6DC",
    softColor: "rgba(207, 214, 220, 0.26)",
    darkAccent: "#AEB8C2",
  },
};

export const FAMILY_ORDER: ExpressionFamily[] = [
  "smile",
  "browLift",
  "squint",
  "lipShape",
  "rest",
];

export const METRIC_CONFIG: Record<
  MetricId,
  {
    label: string;
    family: ExpressionFamily;
    anchorKey: keyof AnchorPoints;
    highlightZone: "mouth" | "brows" | "eyes" | "jaw";
  }
> = {
  cornerLift: {
    label: "Corner lift",
    family: "smile",
    anchorKey: "mouthCorner",
    highlightZone: "mouth",
  },
  browHeight: {
    label: "Brow height",
    family: "browLift",
    anchorKey: "browOuter",
    highlightZone: "brows",
  },
  browTension: {
    label: "Brow tension",
    family: "squint",
    anchorKey: "browInner",
    highlightZone: "brows",
  },
  eyelidGap: {
    label: "Eyelid gap",
    family: "squint",
    anchorKey: "eyelid",
    highlightZone: "eyes",
  },
  jawOpening: {
    label: "Jaw opening",
    family: "lipShape",
    anchorKey: "jaw",
    highlightZone: "jaw",
  },
  lipRounding: {
    label: "Lip rounding",
    family: "lipShape",
    anchorKey: "lipCenter",
    highlightZone: "mouth",
  },
};
