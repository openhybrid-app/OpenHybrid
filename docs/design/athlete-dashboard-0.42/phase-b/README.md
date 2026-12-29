# Athlete Dashboard 0.42 — Phase B production implementation review candidate

*Version 0.42.0 · Android `androidVersionCode` 1665 · schema v24 (unchanged) ·
local implementation branch `opencode/athlete-dashboard-0.42-b`.*

This directory records the Phase B production implementation of the
owner-approved Athlete Dashboard 0.42 direction, built on the accepted A.3.1
preview head (`d7d271b6`) and the supplied B1 core patch (`7be53d00`). It is a
review candidate only: nothing is merged to `main`, deployed, tagged,
published or submitted to a store.

## What is implemented

- **B1 — shared read-only foundation.** The B1 projections were promoted into
  production `js/dashboard/` modules (`period.js`, `strength-accounting.js`,
  `strength-model.js`, `dashboard-model.js`, `analytics-model.js`,
  `athlete-model.js`). They compose the canonical activity accounting,
  strength, readiness, plan, running, body and provider owners without writing
  to state or inventing a second formula. Content-addressed in-memory cache
  entries invalidate on any state/options change.
- **B2 — reversible navigation.** Classic Home/Progress remain the default and
  unchanged. Settings → Appearance → Personalise further exposes a reversible
  **Classic / New dashboard** switch (`settings.ui.dashboard.experience`).
  The new experience uses `Home · Train · History · Analytics · Plans`; the
  four-tab alternative with a History action remains available. Internal
  Progress destination IDs/deep links are preserved and mapped or fall back to
  the classic route.
- **B3 — Today.** Real Today decision from the existing coaching owner,
  contextual vector artwork, Training Brief/Why dialog, readiness score with
  Today vs 28-day baseline, freshness/source/confidence, last seven completed
  days, configurable indicators, upcoming session, recovery/load context,
  active-workout resume, reduced-training state and honest empty/partial/stale
  states. Visible copy is athlete-facing; engineering terms stay in
  disclosures/dialogs.
- **B4 — History.** The primary History item opens the existing exact-record
  History overlay (details, edits, charts, records, maps/laps/splits/routes,
  imports/exports, multiple activities per day, planned vs recorded, morning
  walk never completing an outstanding strength plan, edit-without-duplicate,
  device-local map consent). Today day cards open a concise day sheet and
  hand off to the exact History date with focus/Back restoration.
- **B5 — Analytics.** All nine areas (Overview, Strength, Load, F45 &
  Conditioning, Running, Recovery, Body, Motorsport, Consistency) are rendered
  from production projections. Ranges 7D/30D/3M/1Y/All, 4/8/12/26/52 completed
  weeks and custom inclusive dates; previous/next/latest; selectable series,
  interactive points, aligned dashed previous series, exact dates, absolute +
  optional percentage change, gaps, coverage/freshness, expandable method,
  accessible tables, point drilldown, and back/focus restoration. Strength
  leads with observed performance at the selected rep target when an actual
  rep goal exists; estimated 1RM remains separate supporting context and never
  completes an actual goal.
- **B6 — Personalisation and additive persistence.** Add/remove/hide/replace/
  reorder indicators; hide/reorder Today cards; actual and estimated strength
  goals (legacy numeric `prGoals` remains read-only estimated-1RM targets);
  Today style, artwork, navigation style, link to Studio 3 appearance/theme/
  accent controls; explicit portable goals/layout export/restore with merge or
  restore and separate layout opt-in; reset preserves training and goals.
  Additive root `state.strengthGoals` and `settings.ui.dashboard` are
  normalised on load/import, merged by ID/local-wins, preserved through older
  backups, split storage and Android mirror, and excluded from general backups
  as device-local presentation preferences. Schema stays **v24**; no migration
  or destructive rewrite is required. See
  [`01-architecture-and-persistence.md`](01-architecture-and-persistence.md).
- **B7 — Visual/responsive quality.** Studio 3.0 tokens are reused; phone
  first view matches the A.3.1 compact hierarchy (hero < 260 px, brief
  < 280 px, readiness + seven-day strip above fixed nav at 390×844);
  all nine mobile Analytics chart plots fit above the fixed nav at 390×844 and
  412×915; widths 320–1440, Light/Studio dark/AMOLED, 200% text, reduced
  motion and 44 px controls are verified. Screenshots and the paired
  A.3.1 comparison gallery are in [`previews/index.html`](previews/index.html)
  and [`04-visual-review-and-gallery.md`](04-visual-review-and-gallery.md).
- **B8 — Review candidate evidence.** Production unit/model goldens, additive
  persistence tests, the permanent real-Chromium production dashboard check
  (`scripts/athlete-dashboard-042-production-browser-check.mjs`, added to the
  authoritative browser inventory), build-id/precache regeneration and the
  verification record are in [`05-verification.md`](05-verification.md).
  Limitations, manual physical/provider/signing gates, rollback steps and
  release notes are recorded alongside.

## Documents

| Document | Purpose |
| --- | --- |
| [01-architecture-and-persistence.md](01-architecture-and-persistence.md) | Production module map, cache, additive v24 persistence, backup/merge/restore/rollback and privacy boundaries |
| [02-calculation-and-golden-evidence.md](02-calculation-and-golden-evidence.md) | Canonical owners, B1 goldens, actual-vs-estimated goal semantics and production tests |
| [03-capability-matrix.md](03-capability-matrix.md) | Preserved baseline inventory and Phase B implementation/evidence matrix |
| [04-visual-review-and-gallery.md](04-visual-review-and-gallery.md) | Real-render review notes, A.3.1 comparisons and responsive/theme evidence |
| [05-verification.md](05-verification.md) | Exact commands/results, browser inventory and audit record |
| [06-release-notes.md](06-release-notes.md) | 0.42.0 review-candidate release notes |
| [07-rollback.md](07-rollback.md) | Feature switch, build, backup and release rollback |
| [08-physical-device-checklist.md](08-physical-device-checklist.md) | Manual Pixel 8 Pro / Android / provider gates |
| [09-limitations-register.md](09-limitations-register.md) | Honest blocked/deferred/limitation register |
| [10-interactive-synthetic-demo.md](10-interactive-synthetic-demo.md) | Isolated `/demo`, A.3.1 preview workbench and automated synthetic paths |

## Hard stops preserved

- R0 reference archive remains missing/live URL HTTP 401; visual parity against
  that archive is **unverified (blocked)**. A.3.1 preview comparisons are
  directional only and no reference image was fabricated.
- Physical Android/WebView/Pixel acceptance, signed in-place upgrade, live
  Garmin/Health Connect validation and store publication remain separate manual
  owner gates.
- No merge, deployment, tag, publication, signing identity change or branch
  protection change is performed by this candidate.
