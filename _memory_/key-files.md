# Key Files
*Dernière mise à jour : 2026-12-13*

## UI & Studio
- `src/app/page.tsx` : point d'entrée rendant `ReadMyFaceStudio`.
- `src/app/layout.tsx` : polices `Inter` + `JetBrains Mono` et métadonnées OG/Twitter pointant sur `/cover.jpg`.
- `src/app/globals.css` : Tailwind v4 + classes néon rougeâtre webcam (`.webcam-neon-frame`, `.webcam-neon-frame-recording`, `@keyframes webcamNeonPulse`).
- `src/components/ReadMyFaceStudio.tsx` : orchestrateur principal (Demo, Upload, Webcam 60 FPS, boucle `requestAnimationFrame`, polling Gemini, export 1-clic, beat strip).
- `src/components/StreamgraphTimeline.tsx` : bandeau ivoire `#FAFAF7`, toggle `Mechanics | Subtext`, badge `% genuine`, streamgraph SVG 100% empilé passé/futur et scrubbing tactile/souris.
- `src/components/ExpressionEmoji.tsx` : 12 pictogrammes visages SVG plats sur mesure.
- `src/components/ApiKeyModal.tsx` : modale BYOK stockant la clé Gemini uniquement dans `localStorage` (`rmf_gemini_api_key`).

## Moteur Tracking, Rendu & Vidéo
- `src/lib/types.ts` : types partagés (`TrackingFrame`, `ExpressionCaption`, `VideoAnalysisResult`) et palette des 5 familles / 6 métriques.
- `src/lib/face-mesh-topology.ts` : 92 landmarks MediaPipe curatés, triangulation wireframe, boucles anatomiques et indices d'ancrage callout.
- `src/lib/face-tracker.ts` : chargeur MediaPipe (`VIDEO` & `IMAGE`), conversion blendshapes -> métriques/poids, correction aspect ratio 3D, lissage 3-tap, scan vidéo et auto-fenêtre 30s.
- `src/lib/canvas-renderer.ts` : moteur Canvas 2D partagé (HUD live en `cover` + export composite 16:9 en `contain` fondu avec bandeau ivoire 2 lignes).
- `src/lib/video-proxy.ts` : transcode/trim navigateur < 3.6 Mo (avec piste audio) avant upload API.
- `src/lib/video-exporter.ts` : export vidéo composite 1280x720 + audio original via `MediaRecorder`.

## Backend API & Prompts
- `src/lib/analysis-prompt.ts` : constante `GEMINI_MODEL = "gemini-4-neon"`, schéma JSON strict et prompt FACS + Subtext.
- `src/app/api/analyze/route.ts` : `POST` BYOK (`x-gemini-api-key`), lance l'interaction `gemini-4-neon` avec `background: true`.
- `src/app/api/analyze/[id]/route.ts` : `GET` polling de l'interaction, sanitisation des captions et fermeture des micro-gaps temporels.

## Config & Assets
- `package.json`, `bun.lock`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs` : config Bun + Next.js 15 + Tailwind v4.
- `public/demo/demo.mp4` & `public/demo/demo-analysis.json` : démo 15s pré-analysée (0 appel API pour les visiteurs).
- `public/cover.jpg` & `README.md` : cover 1080p et documentation avec télémétrie de build.
