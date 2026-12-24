# Pristino design system — "Registro de campo"

A field ledger for shrimp export evidence, not a SaaS dashboard. Paper and ink by daylight, deep mangrove ink at night, with one signal colour for what needs attention.

## Visual world

- **Ink & paper.** Light theme uses limed paper (`#F2F4EE`) with white surfaces, deep pine ink (`#11221D`) and hairline rules. Dark theme uses abyss green (`#0A1411`) with `#0F1E19` surfaces and paper-toned text.
- **One signal colour.** Stamp vermilion (`#BC442D` light / `#F07457` dark) marks active steps, links and things that need attention. Primary actions use ink, not the signal colour. Traffic-light tokens (green / amber / red) remain reserved for market semaphores and WSSV evidence.
- **Typography.** IBM Plex Sans carries copy and controls. IBM Plex Mono is restricted to machine-facing data: lot codes, hashes, measurements, step counters. IBM Plex Serif is used only for the public report title so it reads as a certificate. Mobile bundles the same Plex families through `@expo-google-fonts/*`.
- **Structure over boxes.** Grouping comes from hairlines, top rules and a strong spacing rhythm (4/8/12/16/24/32). Cards stay at 12–16 px radius with a single border and no shadow; elevation is reserved for the toast and the floating Copiloto launcher.
- **Sequence only where it is real.** `01–05` appears only on the traceability rail and the inspection stages, where order carries meaning. No decorative eyebrows, numbered card codes or uppercase mono labels.

## Surfaces

- **Mobile (`apps/mobile`)** — tokens in `src/design/theme.ts`, styles in `src/design/styles.ts`, typography helper in `src/design/typography.ts`. Copiloto styles live in `src/assistant/pristino-assistant.tsx` and use the same helper. Camera chrome is always dark with paper-white controls regardless of theme.
- **Dashboard (`apps/dashboard`)** — tokens and component rules in `src/app/globals.css`; fonts in `src/app/layout.tsx` via `next/font/google`. The login and loading frames use dark tokens; the main dashboard follows the current theme.
- **Public report (`/public/report/[hash]`)** — always a light paper document, independent of the dashboard theme, with a serif title and the shared trace rail.

## Copy

- Actions name their result: "Ingresar", "Abrir cámara", "Seleccionar de galería", "Revisar registro".
- Provenance labels always say what they mean: "Evaluación manual", "Análisis visual", "Laboratorio firmado", "Sandbox".
- Sentences are plain Spanish; no filler or slogan-style openers.

## Motion

- 160–220 ms, strong ease-out (`cubic-bezier(0.23, 1, 0.32, 1)`), only transform/opacity/background/border.
- Buttons answer press with `scale(0.98)` (web) and a 0.94–1 scale on mobile.
- `prefers-reduced-motion` is respected on web; mobile respects the stored reduced-motion preference.
- No decorative animations beyond the single `enter-up` on the dashboard content.
