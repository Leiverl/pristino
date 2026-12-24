# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

Field operators and supervisors in Ecuadorian shrimp aquaculture (farm, plant, port) register lot inspections, worker health checks and evidence from a phone, often outdoors and with intermittent connectivity. Administrators maintain companies, users, lots and market rules from the web dashboard; importers consult traceability; laboratories, markets and auditors read the public report.

## Product Purpose

Pristino turns each shrimp lot's pre-export control into a verifiable chain: photographic and manual screening (WSSV, metabisulfite), worker health records, signed laboratory evidence, market traffic lights, an immutable snapshot report with QR, and an integrity anchor. Success means a reader can tell what was observed, what was signed by a laboratory, and what remains pending, without confusing one for another.

## Positioning

Evidence is explicit about provenance. Manual observations, unvalidated model screening and sandbox simulations are labelled as such and never promoted to trusted laboratory evidence. Reports are immutable snapshots with cryptographic hashes and a verifiable anchor.

## Operating Context

- Mobile field app (Expo/React Native APK) with offline queue; camera capture with live visual screening, gallery selection, inspection stages lot → photo → findings → review, health records, lot dossier and report generation.
- Web dashboard (Next.js) for overview, lots, evidence, market rules, administration.
- Public read-only report in Spanish, English, Japanese and Chinese, opened by QR.
- Copiloto Pristino assistant (text and voice) that navigates and prefills drafts; the user always confirms before submitting.

## Capabilities and Constraints

- Roles: ADMIN, SUPERVISOR, IMPORTER (read-only). Company isolation in services, not RLS.
- Only laboratory evidence from a verified HMAC webhook is trusted; model screening is `MODEL_UNVALIDATED`; rules default to `UNAPPROVED` and expire after 365 days.
- Dashboard requires `NEXT_PUBLIC_API_URL`; mobile defaults to the production Railway API when unset.
- Accessibility: Android blocks storage/phone-state permissions; galleries on Android 13+ use the system picker. Touch targets ≥44pt; reduced motion is respected.

## Brand Commitments

- Name: Pristino / Prístino Trace. Existing mark: green shield on white (`apps/mobile/assets/icon-pristino.png`, `apps/dashboard/public/pristino-mark.png`).
- The product speaks Spanish (Ecuador), with English, Japanese and Chinese in the public report.
- The interface is an instrument of field evidence; copy names the action and the evidentiary status plainly.

## Evidence on Hand

Repository flows, demo accounts, seeded demo lots, sync and field scripts are in `AGENTS.md` and `README.md`. No photographic library, laboratory partner data or real export certificate is bundled; do not invent claims or scores.

## Product Principles

1. Provenance before confidence: show where a value came from, not just its number.
2. The field operator is the primary user: outdoor legibility, one clear action per step, resumable offline work.
3. A verified report should read as a document, not as a dashboard.
4. Calm, precise language; errors state what happened and how to recover.

## Accessibility & Inclusion

- Body text ≥4.5:1 contrast on every surface, large text ≥3:1.
- Touch targets at least 44×44pt on mobile; focus-visible rings on web.
- `prefers-reduced-motion` respected on web; mobile respects the stored reduced-motion preference.
