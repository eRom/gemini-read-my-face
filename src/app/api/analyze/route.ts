import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import {
  ANALYSIS_RESPONSE_SCHEMA,
  buildExpressionPrompt,
  GEMINI_MODEL,
} from "@/lib/analysis-prompt";

export const runtime = "nodejs";
export const maxDuration = 60;

function resolveApiKey(req: NextRequest): string | null {
  const headerKey = req.headers.get("x-gemini-api-key")?.trim();
  if (headerKey) return headerKey;
  // Option B: only fall back to local env key in local development, never expose a shared key on Vercel
  if (process.env.NODE_ENV === "development" && process.env.GEMINI_API_KEY) {
    return process.env.GEMINI_API_KEY;
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Gemini API key required. Add your own key in the top bar (stored only in your browser).",
          code: "MISSING_API_KEY",
        },
        { status: 401 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let videoBase64 = "";
    let mimeType = "video/mp4";
    let duration = 15;
    let telemetrySummary = "";
    let useAgentic = false;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("video");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Missing video file." }, { status: 400 });
      }
      if (file.size > 4.2 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Compressed clip exceeds 4.2 MB upload limit." },
          { status: 413 }
        );
      }
      const buf = Buffer.from(await file.arrayBuffer());
      videoBase64 = buf.toString("base64");
      mimeType = file.type || "video/mp4";
      // Strip codec parameters like "video/webm;codecs=vp9,opus"
      mimeType = mimeType.split(";")[0].trim() || "video/mp4";
      duration = Number(form.get("duration")) || 15;
      telemetrySummary = String(form.get("telemetry") || "");
      useAgentic = form.get("agentic") === "true";
    } else {
      const body = await req.json();
      videoBase64 = String(body.videoBase64 || "");
      mimeType = String(body.mimeType || "video/mp4").split(";")[0].trim();
      duration = Number(body.duration) || 15;
      telemetrySummary = String(body.telemetry || "");
      useAgentic = Boolean(body.agentic);
    }

    if (!videoBase64) {
      return NextResponse.json({ error: "Empty video payload." }, { status: 400 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildExpressionPrompt(duration, telemetrySummary);

    const videoBlock: {
      type: "video";
      data: string;
      mime_type: string;
      processing?: "agentic" | "static";
    } = {
      type: "video",
      data: videoBase64,
      mime_type: mimeType,
    };
    if (useAgentic) {
      videoBlock.processing = "agentic";
    }

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: [videoBlock, { type: "text", text: prompt }],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: ANALYSIS_RESPONSE_SCHEMA as Record<string, unknown>,
      },
      background: true,
      store: true,
    });

    return NextResponse.json({
      interactionId: interaction.id,
      status: interaction.status,
      model: GEMINI_MODEL,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to start Gemini analysis.";
    const status = message.toLowerCase().includes("api key") || message.includes("401") || message.includes("403")
      ? 401
      : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
