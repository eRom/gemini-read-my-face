import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import { GEMINI_MODEL } from "@/lib/analysis-prompt";
import type { ExpressionCaption, VideoAnalysisResult } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

function resolveApiKey(req: NextRequest): string | null {
  const headerKey = req.headers.get("x-gemini-api-key")?.trim();
  if (headerKey) return headerKey;
  if (process.env.NODE_ENV === "development" && process.env.GEMINI_API_KEY) {
    return process.env.GEMINI_API_KEY;
  }
  return null;
}

function sanitizeCaptions(raw: unknown, duration: number): ExpressionCaption[] {
  if (!Array.isArray(raw)) return [];
  const validFamilies = new Set(["smile", "browLift", "squint", "lipShape", "rest"]);
  const validMetrics = new Set([
    "cornerLift",
    "browHeight",
    "browTension",
    "eyelidGap",
    "jawOpening",
    "lipRounding",
  ]);
  const validMoods = new Set([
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
  ]);

  const cleaned: ExpressionCaption[] = raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const start = Math.max(0, Number(item.start) || 0);
      const end = Math.min(duration, Math.max(start + 0.2, Number(item.end) || start + 1));
      const family = validFamilies.has(String(item.family))
        ? (String(item.family) as ExpressionCaption["family"])
        : "rest";
      const metric = validMetrics.has(String(item.metric))
        ? (String(item.metric) as ExpressionCaption["metric"])
        : "cornerLift";
      const mood = validMoods.has(String(item.mood))
        ? (String(item.mood) as ExpressionCaption["mood"])
        : "neutral";

      return {
        start: Math.round(start * 100) / 100,
        end: Math.round(end * 100) / 100,
        family,
        metric,
        mood,
        title: String(item.title || "Expression").slice(0, 40),
        mechanics: String(item.mechanics || "").slice(0, 140),
        subtextTitle: String(item.subtextTitle || item.title || "Reading").slice(0, 44),
        subtext: String(item.subtext || item.mechanics || "").slice(0, 180),
        authenticity: Math.max(0, Math.min(100, Math.round(Number(item.authenticity) || 80))),
      };
    })
    .sort((a, b) => a.start - b.start);

  // Close tiny gaps so there is always an active caption on screen
  for (let i = 0; i < cleaned.length - 1; i++) {
    if (cleaned[i].end < cleaned[i + 1].start) {
      cleaned[i].end = cleaned[i + 1].start;
    }
  }
  if (cleaned.length > 0) {
    cleaned[0].start = 0;
    cleaned[cleaned.length - 1].end = Math.max(cleaned[cleaned.length - 1].end, duration);
  }
  return cleaned;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return NextResponse.json({ error: "Missing Gemini API key." }, { status: 401 });
    }

    const { id } = await context.params;
    const duration = Number(req.nextUrl.searchParams.get("duration")) || 15;
    const clipStart = Number(req.nextUrl.searchParams.get("clipStart")) || 0;
    const clipEnd = Number(req.nextUrl.searchParams.get("clipEnd")) || duration;

    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.get(id);

    const steps = (interaction.steps ?? []) as Array<{ type?: string }>;
    const agenticPasses = steps.filter(
      (s) => s.type === "processing_call" || s.type === "thought"
    ).length;

    if (interaction.status === "queued" || interaction.status === "in_progress") {
      return NextResponse.json({
        status: interaction.status,
        agenticPasses,
      });
    }

    if (interaction.status !== "completed") {
      return NextResponse.json(
        {
          status: interaction.status,
          error: `Gemini analysis ended with status: ${interaction.status}`,
        },
        { status: 500 }
      );
    }

    const rawText = interaction.output_text || "";
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText) as {
      summary?: string;
      overallSubtext?: string;
      captions?: unknown;
    };

    const result: VideoAnalysisResult = {
      model: GEMINI_MODEL,
      duration,
      clipStart,
      clipEnd,
      summary: String(parsed.summary || "Facial expression analysis complete."),
      overallSubtext: String(parsed.overallSubtext || ""),
      captions: sanitizeCaptions(parsed.captions, duration),
      agenticPasses,
    };

    return NextResponse.json({
      status: "completed",
      result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to poll Gemini analysis.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
