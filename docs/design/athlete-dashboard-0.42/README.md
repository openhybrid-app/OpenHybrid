# OpenHybrid 0.42.0 — Athlete Dashboard foundation

*Design and architecture specification prepared during the 0.41.2 Training
Integrity release. This is a proposed foundation, not a shipped feature. Nothing
under this folder is imported by the runtime or included in the offline
precache.*

## Purpose

The 0.42 dashboard turns OpenHybrid's corrected local training record into a
comprehensive personal athlete dashboard: strength, running, conditioning/F45,
motorsport, recovery, body composition, goals, records and long-term trends in
one quiet, explainable surface.

It must answer six questions before it asks the athlete to browse data:

1. **How am I recovering?** — readiness, confidence, limiting signal, stale or
   missing inputs.
2. **What should I train today?** — one decision from the existing
   EffectiveDay/coaching owners, not a second recommendation engine.
3. **Am I becoming a better athlete?** — strength performance, running pace/VO₂
   trend, conditioning capacity, records, only on comparable evidence.
4. **What is contributing to my fatigue?** — modality-separated session load,
   duration and high-intensity exposure; motorised sport retained separately.
5. **Am I progressing towards my goals?** — body composition trend, target
   corridor, plan progress, records without predicting tissue change.
6. **Is my training balanced?** — strength vs human-powered endurance/
   conditioning split, muscle exposure, unrated coverage.

## Concepts

| Concept | File | Primary idea | Interaction |
| --- | --- | --- | --- |
| **A — The Daily Brief** | [concepts/concept-a-editorial-briefing.html](concepts/concept-a-editorial-briefing.html) | Editorial, question-led briefing; one calm decision and reasons | Selectable week ledger, 7/28/90-day modality ranges, light/dark toggle |
| **B — Signal Deck** | [concepts/concept-b-signal-deck.html](concepts/concept-b-signal-deck.html) | Configurable modular widgets with explicit provenance/confidence | Show/hide widgets, reorder up/down, 7/28-day toggle, briefing dialog |
| **C — Week Canvas** | [concepts/concept-c-week-canvas.html](concepts/concept-c-week-canvas.html) | Calendar-first unified training week across all modalities | Modality filters, day selection, focus day detail, week review dialog |

Open [concepts/index.html](concepts/index.html) for the local gallery. Every
concept is standalone, offline, synthetic-data-only, responsive at 320/390/412,
tablet and desktop, and consumes the real Studio 3.0 semantic tokens from
`css/tokens.css`. They are intentionally outside `js/`, the staged web root and
the service worker asset graph.

## Supporting documents

- [ARCHITECTURE.md](ARCHITECTURE.md) — proposed pure model boundaries, widget
  contract, data provenance/confidence and optional self-hosted sync boundary.
- [VISUAL-DIRECTION.md](VISUAL-DIRECTION.md) — Studio 3.0 layout direction,
  typography, hierarchy, responsive behaviour and accessibility.
- [CONCEPTS.md](CONCEPTS.md) — comparison of the three concepts, trade-offs and
  recommendation for 0.42 implementation.
- [SYNTHETIC-DATA.md](SYNTHETIC-DATA.md) — synthetic athlete/test data
  description and privacy isolation.

## Hard constraints for 0.42 implementation

- Local-first remains complete: every dashboard widget works offline with no
  account, backend, telemetry, remote font or remote image.
- One calculation owner per metric: widgets consume existing pure models
  (`buildReadinessSnapshot`, canonical activity accounting, `buildHybridTrainingLoad`,
  `buildVolumeGuideModel`, strength records/e1RM, running detail/endurance,
  bodyweight model, coaching EffectiveDay). No widget re-derives a metric from
  DOM or stored raw arrays.
- No fabricated values: missing data is missing, unrated effort is unknown,
  modelled values are labelled estimated, provider metrics keep their own units.
- No incompatible unit sums: strength kg, running km/pace, conditioning
  minutes/sRPE, provider training load and muscle credits stay in their own
  definitions.
- Activity counts remain identity-safe: one physical session contributes once
  across Home, History, Analytics and Recovery, with ambiguous duplicates
  flagged for review rather than auto-merged.
- Existing schema v24 remains sufficient for dashboard reads. A future optional
  sync protocol is a separate additive contract.

## Owner-approved direction

The interactive [Today / Week / Progress mockup](https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site)
is the owner-approved visual reference. The three concepts in this directory
are supplementary design research. Use Today for Home (primary workout,
mountain art, readiness gauge, weekly activity strip, performance summaries),
Week for History, and Progress for Analytics. Retain Train and Plans
functionality and adopt matching styling in the separately reviewed 0.42
implementation. No 0.42 production changes are authorised by this PR.

The live mockup site requires ChatGPT sign-in (HTTP 401 from this environment);
the owner-supplied HTML mockup is preserved for review at
[`reference/owner-mockup.html`](reference/owner-mockup.html) (synthetic first
name/avatar sanitised only).

## Phase A delivered — implementation preview (for review, not production)

Phase A architecture planning and isolated implementation previews are now
delivered on branch `opencode/athlete-dashboard-0.42` (base: verified 0.41.2
corrections head `915f62d0`). **No production screen, route, schema, service
worker or precache entry was changed.**

- **Phase A documents:** [`phase-a/01-audit.md`](phase-a/01-audit.md),
  [`02-mapping.md`](phase-a/02-mapping.md),
  [`03-dashboard-model.md`](phase-a/03-dashboard-model.md),
  [`04-metric-inventory.md`](phase-a/04-metric-inventory.md),
  [`05-activity-integration.md`](phase-a/05-activity-integration.md),
  [`06-interactions.md`](phase-a/06-interactions.md),
  [`07-navigation-preservation.md`](phase-a/07-navigation-preservation.md),
  [`08-visual-comparison.md`](phase-a/08-visual-comparison.md),
  [`09-verification.md`](phase-a/09-verification.md).
- **Interactive preview:** [`prototype/athlete-dashboard-0.42/`](../../../prototype/athlete-dashboard-0.42/README.md)
  (`node prototype/athlete-dashboard-0.42/serve.mjs`) — Today / Week / Progress
  over the real canonical 0.41.2 owners, responsive at 320/390/412/768/1440,
  light/dark/black, 12 accents + custom, empty/partial/stale/experienced
  states, drill-down sheets and card/appearance personalisation.
- **Evidence gallery:** [`previews/manifest.json`](previews/manifest.json) and
  [`phase-a/08-visual-comparison.md`](phase-a/08-visual-comparison.md)
  (reference captures, responsive/state/theme/200% text captures, accent
  contact sheet and side-by-side comparison sheets).
- **Tests:** `tests/athlete_dashboard_preview.test.js` (mixed-week 1,455 sRPE /
  315 min / 6 sessions once, missing effort unknown not zero, F45/motorised
  attribution, readiness states, range comparison, existing `settings.ui.home`
  preferences, 730-day performance/immutability, precache exclusion).

**Stop point:** independent visual and architectural review is required before
replacing production Home/History/Progress screens or adding routes/settings/
schema changes. Delivery milestones M1–M8 are scoped in
`phase-a/03-dashboard-model.md`.
