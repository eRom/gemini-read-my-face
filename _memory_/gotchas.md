# Gotchas
*Dernière mise à jour : 2026-12-13*

## Tracking & Rendu Canvas
- **Compression horizontale du Face Mesh 3D** : MediaPipe renvoie les landmarks `(x, y)` normalisés `[0..1]` dans l'espace de la vidéo 16:9. Sans multiplier `(lm.x - cx)` et `z` par `aspectRatio = width / height` avant normalisation par `faceHeight`, le mesh 3D apparaît écrasé horizontalement d'un facteur ~1.78x (corrigé dans `face-tracker.ts`).
- **Crop vertical du haut de la tête dans l'export 16:9** : dans l'export composite `1280x720`, la zone vidéo haute ne fait que `70%` de la hauteur (`1280x504`, ratio `2.54:1`). Un `object-cover` rogne le haut de la tête ; l'export doit utiliser `fitMode: "contain"` avec fondu latéral doux dans `#040C0E` et le même `computeVideoDrawRect` dans `mapVideoPointToHud` pour garder le callout aligné.

## Next.js / Dev local
- **Ne pas lancer `bun run build` pendant que `next dev` tourne** : `next build` écrase `.next/` sous le serveur dev et provoque un `Internal Server Error` sur `localhost:3042`. En présence d'un `next dev` actif, lancer seulement `bun run typecheck` (ou redémarrer `next dev` après un build).
- **Badge `1 Issue` en mode dev Next.js** : MediaPipe/TFLite WASM loggue `"INFO: Created TensorFlow Lite XNNPACK delegate for CPU."` via `console.error`, ce qui affiche le badge dev Next.js en local (sans erreur JS réelle et absent en prod Vercel).
- **Audio coupé dans le panneau navigateur intégré d'Antigravity** : la webview interne de l'IDE coupe l'audio par défaut alors que `public/demo/demo.mp4` contient bien une piste AAC-LC 48kHz stéréo (`-0.8 dB` peak) ; tester l'audio dans un vrai navigateur (Chrome/Safari/Arc). `[candidat 1x - session 2026-12-13]`

## Bun & Gemini SDK
- **Politique `minimum-release-age` globale de Bun** : le poste local bloque les paquets publiés depuis moins de 7 jours (`@google/genai@^3.8.0` rejeté au resolve) ; `@google/genai: "^3.5.0"` résout proprement en `3.7.0` avec le support complet de l'Interactions API.
- **Mode vidéo Gemini 4 (`static` vs `agentic`)** : selon la doc officielle Gemini, le mode `static` (défaut) est recommandé pour les clips courts (< 5 min) nécessitant une précision frame-level ; `agentic` est réservé aux vidéos longues (> 5-10 min).
- **Limites Vercel Serverless (4.5 Mo)** : les vidéos uploadées/webcam doivent passer par `buildUploadProxy` (< 3.6 Mo) et le MIME type envoyé au SDK doit être nettoyé des paramètres codec (`video/webm;codecs=vp9,opus` -> `video/webm`).
