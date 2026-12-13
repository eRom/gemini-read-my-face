export const GEMINI_MODEL = "gemini-4-neon";

export const ANALYSIS_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description:
        "One crisp editorial sentence summarizing the overall facial expression arc in the clip.",
    },
    overallSubtext: {
      type: "string",
      description:
        "One sharp psychological observation about what the person genuinely feels beneath the surface, fusing facial micro-expressions with vocal tone.",
    },
    captions: {
      type: "array",
      description:
        "Chronological, non-overlapping expression captions covering the entire clip from 0s to duration. Aim for ~1 caption every 0.8 to 1.4 seconds (12 to 28 captions depending on clip length) so every visible shift is captured.",
      items: {
        type: "object",
        properties: {
          start: {
            type: "number",
            description: "Start timestamp in seconds (e.g. 0.0, 1.2).",
          },
          end: {
            type: "number",
            description: "End timestamp in seconds (must be > start).",
          },
          family: {
            type: "string",
            enum: ["smile", "browLift", "squint", "lipShape", "rest"],
            description: "Primary expression family.",
          },
          metric: {
            type: "string",
            enum: [
              "cornerLift",
              "browHeight",
              "browTension",
              "eyelidGap",
              "jawOpening",
              "lipRounding",
            ],
            description: "Primary anatomical metric moving in this beat.",
          },
          mood: {
            type: "string",
            enum: [
              "smile",
              "wideGrin",
              "hintSmile",
              "browLift",
              "highArch",
              "squint",
              "furrow",
              "eyesUp",
              "eyesDown",
              "jawDrop",
              "pursedLips",
              "neutral",
            ],
            description: "Icon style matching the exact expression.",
          },
          title: {
            type: "string",
            description:
              "2-3 word mechanical expression label (e.g. 'Furrow', 'High arch', 'Jaw drop', 'Wide grin', 'Hint of a smile', 'Pursed lips', 'Squint', 'Cheek lift').",
          },
          mechanics: {
            type: "string",
            description:
              "One tight, observational sentence (6-12 words) describing purely what physically moves on the face (e.g. 'Both brows shoot up as the jaw drops open.').",
          },
          subtextTitle: {
            type: "string",
            description:
              "2-3 word emotional/psychological state label (e.g. 'Guarded skepticism', 'Genuine shock', 'Playful doubt', 'Delighted surrender').",
          },
          subtext: {
            type: "string",
            description:
              "One razor-sharp sentence (8-16 words) reading what the person really feels by fusing micro-expressions, eye engagement, and vocal inflection.",
          },
          authenticity: {
            type: "number",
            description:
              "Integer 0 to 100 indicating emotional congruence between face and voice (90+ = fully genuine/unfiltered, 50-75 = mixed/evaluating, <50 = polite mask or concealed tension).",
          },
        },
        required: [
          "start",
          "end",
          "family",
          "metric",
          "mood",
          "title",
          "mechanics",
          "subtextTitle",
          "subtext",
          "authenticity",
        ],
      },
    },
  },
  required: ["summary", "overallSubtext", "captions"],
} as const;

export function buildExpressionPrompt(
  durationSec: number,
  telemetrySummary?: string
): string {
  const targetCount = Math.max(10, Math.min(28, Math.round(durationSec * 1.05)));

  return [
    `You are a world-class facial coding analyst (FACS expert) and micro-expression profiler powered by Gemini 4 Neon.`,
    `Analyze BOTH the video frames AND the spoken audio/vocal tone of this ${durationSec.toFixed(1)}-second clip.`,
    ``,
    `Produce a tight, chronological sequence of ~${targetCount} non-overlapping expression captions covering 0.0s to ${durationSec.toFixed(1)}s with zero gaps.`,
    ``,
    `Rules for excellence:`,
    `1. Align every caption's start/end timestamps tightly to the real visual shifts on the person's face.`,
    `2. Match each metric to its natural family:`,
    `   - smile -> cornerLift`,
    `   - browLift -> browHeight`,
    `   - squint -> browTension or eyelidGap`,
    `   - lipShape -> jawOpening or lipRounding`,
    `   - rest -> eyelidGap or browHeight`,
    `3. "mechanics" must read like a minimalist design film caption: crisp, physical, objective (6-12 words, no fluff). Examples: "The inner brows draw closer.", "Teeth flash into view.", "One brow lifts as the smile fades.", "The lips push forward."`,
    `4. "subtext" must go deeper than mere muscle tracking: combine micro-expressions (Duchenne eye crinkles vs mouth-only smiles, brow asymmetry, blink pauses) WITH vocal cadence, hesitation, and spoken words to reveal what the speaker genuinely feels in that moment.`,
    `5. Keep every text strictly in English and never use em dashes.`,
    telemetrySummary
      ? `\nReference 60fps blendshape telemetry from the same clip (use this to lock timestamps to exact physical peaks):\n${telemetrySummary}`
      : "",
  ].join("\n");
}
