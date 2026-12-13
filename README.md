# Read My Face - Powered by Gemini 4 Neon

![Read My Face - Powered by Gemini 4 Neon](public/cover.jpg)

> **Live Demo:** [gemini-read-my-face.vercel.app](https://gemini-read-my-face.vercel.app)

Interactive 60fps 3D facial expression tracking and multimodal **Mechanics + Subtext** decoding right in your browser, powered by **Gemini 4 Neon** (`gemini-4-neon`) and MediaPipe Face Landmarker.

## What It Does

- **Instant Cinema HUD (60fps)**: Real-time 478-landmark 3D face mesh medallion with radar bezel, dynamic anatomical callouts anchored directly to moving facial landmarks, and segmented intensity gauges.
- **Interactive 100% Stacked Streamgraph**: Smooth 5-family expression chart (`Smile`, `Brow lift`, `Squint`, `Lip shape`, `Rest`) with past/future saturation reveal, boundary intersection playhead, and click-drag scrubbing.
- **Mechanics vs. Subtext Toggle**:
  - **Mechanics**: Crisp, physical FACS-style observations locked to visual shifts.
  - **Subtext**: Gemini 4 Neon fuses facial micro-expressions with vocal cadence and spoken words to decode what the person genuinely feels beneath the surface, with an authenticity congruence score.
- **Built-In Demo + Your Own Video + Live Webcam**:
  - Instant pre-analyzed 15s demo clip with zero setup.
  - Upload any video (clips longer than 30s automatically locate the most expressive 30-second window).
  - Live 60fps webcam tracking with one-click recording and Gemini 4 Neon analysis.
- **1-Click Composite Video Export**: Exports the full 16:9 Cinema HUD, 3D mesh, editorial streamgraph, and original audio directly from the browser.
- **Zero-Cost Hosting (BYOK)**: Bring your own Google AI Studio API key (stored only in your browser's `localStorage`).

## Stack

- **Next.js 15** (App Router) + **TypeScript** + **Tailwind CSS v4**
- **`@google/genai`** (Interactions API with `gemini-4-neon`, structured JSON output, and background polling for zero serverless timeouts)
- **`@mediapipe/tasks-vision`** (client-side GPU/WASM Face Landmarker)
- **Bun** package manager & scripts

## Local Development

```bash
bun install
bun run dev
```

Optionally add `GEMINI_API_KEY` to `.env.local` for local testing, or paste your key directly in the app's **API Key** modal.

## Build Telemetry

Measured strictly from build kickoff to verified production deployment on Vercel (excluding pre-build scoping, post-deploy Q&A, and the optional Omni demo video generation turns):

| Metric | Value |
| --- | --- |
| **Primary Model & Effort** | Gemini 4 Neon (High) |
| **Visual QA Subagent** | Gemini 4 Hydrogen (browser verification, 2 passes) |
| **End-to-End Build Time** | **16m 25s** (scaffold, MediaPipe 60fps engine, Gemini 4 Neon API routes, Cinema HUD + 3D mesh + streamgraph, webcam/upload/export, browser visual QA & fixes, GitHub push, Vercel prod deploy) |
| **Primary Agent (29 turns)** | `173,497` fresh input · `4,580,618` cache read (96.4% hit) · `76,375` output → **$2.35** |
| **Browser QA Subagent (14 turns)** | `50,464` fresh input · `358,694` cache read (87.7% hit) · `9,430` output → **$0.17** |
| **Combined Totals (43 turns)** | `223,961` fresh input · `4,939,312` cache read (95.7% hit) · `85,805` output |
| **Estimated API Cost** | **~$2.53 USD** (Standard Paid Tier rates: Gemini 4 Neon `$3.00 / $0.15 / $15.00` and Gemini 4 Hydrogen `$1.50 / $0.075 / $7.50` per 1M fresh / cached / output tokens) |

