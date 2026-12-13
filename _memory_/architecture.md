# Architecture
*Dernière mise à jour : 2026-12-13*

## Projet
- **Type** : Web app Next.js 15 (App Router, TypeScript, Tailwind CSS v4) gérée avec **Bun**, déployée sur Vercel (`https://gemini-read-my-face.vercel.app`) et hébergée sur GitHub (`https://github.com/eRom/gemini-read-my-face`, branche `main`).
- **Objectif** : Studio interactif 60 FPS de tracking d'expressions faciales 3D + décodage multimodal **Mechanics & Subtext** (visage + voix) propulsé par **Gemini 4 Neon** (`gemini-4-neon`), en mode BYOK (zéro clé serveur en prod Vercel).

## Arborescence clé
- `src/app/` : App Router Next.js (`layout.tsx`, `page.tsx`, `globals.css`) + routes API (`api/analyze/route.ts`, `api/analyze/[id]/route.ts`).
- `src/components/` : UI studio (`ReadMyFaceStudio.tsx`, `StreamgraphTimeline.tsx`, `ExpressionEmoji.tsx`, `ApiKeyModal.tsx`).
- `src/lib/` : moteurs client & prompts (`face-tracker.ts`, `face-mesh-topology.ts`, `canvas-renderer.ts`, `video-proxy.ts`, `video-exporter.ts`, `analysis-prompt.ts`, `types.ts`).
- `public/demo/` : clip de démo 15s (`demo.mp4`, 3.5 Mo, 720p AAC 48kHz) + analyse pré-calculée (`demo-analysis.json`, 16 beats).
- `public/cover.jpg` : cover 1080p éditoriale (README + OpenGraph/Twitter card).

## Flux de données principaux
1. **Tracking 60 FPS 100% client** : `@mediapipe/tasks-vision` (FaceLandmarker GPU/WASM) extrait 478 landmarks 3D + 52 blendshapes -> normalisés en 5 familles (`smile`, `browLift`, `squint`, `lipShape`, `rest`), 6 métriques HUD et un maillage canonique de 92 sommets.
2. **Sélection & proxy** : si vidéo > 30s, scan 1fps (`findMostExpressiveWindow`) repère la fenêtre de 30s la plus expressive ; `video-proxy.ts` compresse un proxy < 3.6 Mo (480p WebM/MP4 + audio) pour rester sous la limite de 4.5 Mo des routes Vercel.
3. **Analyse Gemini 4 Neon sans timeout** : `POST /api/analyze` lance `@google/genai` Interactions API (`gemini-4-neon`, `response_format` JSON schema strict, `background: true`) -> renvoie `interactionId` -> le client poll `GET /api/analyze/[id]` jusqu'à `completed`.
4. **Rendu & export** : `canvas-renderer.ts` dessine le HUD 60 FPS sur le `<video>` en live, et en mode export (`includeBottomDeck: true`) compose vidéo `contain` + HUD + Face Mesh 3D + bandeau ivoire + audio original via `MediaRecorder`.

## Dépendances externes critiques
- `@google/genai` (`^3.5.0`, installé `3.7.0`) : Interactions API Gemini 4 Neon.
- `@mediapipe/tasks-vision` (`0.10.35`, WASM CDN jsDelivr + modèle `face_landmarker.task` GCS).
- `next` (`15.5.29`), `react` (`19.3.1`), `tailwindcss` (`4.3.5`), `lucide-react`.
