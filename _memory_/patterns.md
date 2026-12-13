# Patterns
*Dernière mise à jour : 2026-12-13*

## Architecture & API
- **BYOK strict en production** : les routes API lisent la clé depuis le header `x-gemini-api-key` ; le fallback `process.env.GEMINI_API_KEY` est limité à `NODE_ENV === "development"`. Aucune variable d'environnement sensible sur Vercel (vérifié : `POST /api/analyze` sans clé renvoie `401`).
- **Exécution asynchrone Gemini sur Vercel** : utiliser `background: true, store: true` dans `ai.interactions.create(...)` + polling côté client sur `/api/analyze/[id]` pour éviter tout timeout serverless.
- **Fusion télémétrie + multimodal** : `buildTelemetrySummaryForPrompt` injecte les pics blendshapes MediaPipe dans le prompt vidéo+audio envoyé à `gemini-4-neon` pour verrouiller les timecodes des captions sur la mécanique réelle du visage.
- **Un seul moteur de rendu HUD** : `renderHudCanvas` sert à la fois d'overlay live (`includeBottomDeck: false`, `fitMode: "cover"`) et d'export vidéo (`includeBottomDeck: true`, `fitMode: "contain"` avec bords latéraux fondus).

## UI & Design
- **Esthétique opérationnelle sans landing page** : entrée directe dans le studio plein cadre, split contrasté Cinema Dark (`#040C0E`) en haut / Editorial Ivory (`#FAFAF7`) en bas, zéro gradient violet.
- **Hiérarchie caption anti-troncature** : dans le bandeau ivoire (React et export Canvas), titre + badge `% genuine` + légende 5 familles sur la ligne 1, phrase complète de caption sur la ligne 2.
- **Feedback webcam clair** : bordure néon rougeâtre fixe en standby (`.webcam-neon-frame`), pulsation douce en REC (`.webcam-neon-frame-recording`), totalement retirée en preview.

## Tooling & Git
- **Runtime / package manager** : Bun (`bun install`, `bun run dev`, `bun run typecheck`, `bun run build`).
- **Commits** : messages courts descriptifs en anglais sur `main`, poussés sur `origin/main` (auto-deploy Vercel connecté au repo GitHub).
