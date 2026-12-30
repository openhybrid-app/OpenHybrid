# Athlete Dashboard 0.42 — Phase B production implementation (shipped 0.42.0)

*Version 0.42.0 · Android `androidVersionCode` 1665 · schema v24 (unchanged) ·
released 30 December 2026 (protected PR #46 squash merge `b9caeeae`, tag
`v0.42.0`, build `b55954c7f0338`, cache
`openhybrid-v122-merge-h52cfaeb4241d`).*

This directory records the Phase B production implementation of the
owner-approved Athlete Dashboard 0.42 direction, built on the accepted A.3.1
preview head (`d7d271b6`) and the supplied B1 core patch (`7be53d00`), including
the independent-review **B.1 corrections R1–R9** (strength metric integrity,
fail-closed/atomic transfer persistence, approved visual quality and readable
charts, dependency/revision caching, all-capability register + next-mode
workflow tests, fresh-install New default with existing-install introduction,
indexed production gallery and final verification). The hardened candidate was
approved, merged to `main` through protected PR #46, deployed to production,
tagged `v0.42.0` and published as the signed Android public beta and PWA
release on 30 December 2026; no Play Store submission or public AAB publication
was performed. Final release evidence is in
[`docs/release-0.42.0/README.md`](../../../release-0.42.0/README.md).

## What is implemented

- **B1 — shared read-only foundation.** The B1 projections were promoted into
  production `js/dashboard/` modules (`period.js`, `strength-accounting.js`,
  `strength-model.js`, `dashboard-model.js`, `analytics-model.js`,
  `athlete-model.js`). They compose the canonical activity accounting,
  strength, readiness, plan, running, body and provider owners without writing
  to state or inventing a second formula. Content-addressed in-memory cache
  entries invalidate on any state/options change.
- **B2 — reversible navigation.** Fresh installs default to the New dashboard;
  existing installs stay Classic until an explicit once-only dismissible
  introduction choice (R7), and Settings → Appearance → Personalise further
  exposes a reversible **Classic / New dashboard** switch
  (`settings.ui.dashboard.experience`) with explicit preferences always
  winning. Classic Home/Progress remain unchanged and lossless.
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
  accessible tables, point drilldown, and back/focus restoration. R1 selected-
  metric integrity keeps headline/comparison/chart/legend/readout/drilldown
  aligned; observed working reps lead when an actual goal is selected, exact
  vs qualifying is labelled, types/units/history/setup scope are enforced, and
  estimated 1RM remains separate supporting context that never completes or
  substitutes for an actual goal. Chart viewBox re-renders from measured width
  so labels stay readable (11–12 px rendered) with collision filtering.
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
- **B8 — Review candidate evidence (B.1 / B.1.1).** Production unit/model
  goldens, additive persistence/rollback tests (incl. R10 `strengthGoals`
  missing/null/malformed/`[]` boundaries), R5 cache tests + benchmark,
  766-entry capability register (**153/153 Critical verified** with full
  per-capability metadata + explicit 9 Phase B Critical results; 116 direct
  next-dashboard workflow + 37 New-shell navigation/return), and four permanent
  real-Chromium dashboard/navigation checks (production dashboard 8 groups,
  B.1 regression 7 groups, new-dashboard critical workflows 5 groups, B.1.1
  new-navigation 4 groups — inventory **103** at 0.42.0 (104 with the 0.42.1 remediation check)) are recorded in
  [`05-verification.md`](05-verification.md). B.1 corrections:
  [`11-b1-correction-register.md`](11-b1-correction-register.md) and
  [`13-b11-correction-register.md`](13-b11-correction-register.md); Android
  private candidate evidence:
  [`14-android-candidate-and-upgrades.md`](14-android-candidate-and-upgrades.md);
  performance: [`12-b1-performance-and-cache.md`](12-b1-performance-and-cache.md);
  register: [`capability-register.md`](capability-register.md) /
  `.json`. Limitations, manual physical/provider/signing gates, rollback steps
  and release notes are recorded alongside.

## Documents

| Document | Purpose |
| --- | --- |
| [01-architecture-and-persistence.md](01-architecture-and-persistence.md) | Production module map, cache, additive v24 persistence, backup/merge/restore/rollback and privacy boundaries |
| [02-calculation-and-golden-evidence.md](02-calculation-and-golden-evidence.md) | Canonical owners, B1 goldens, actual-vs-estimated goal semantics and production tests |
| [03-capability-matrix.md](03-capability-matrix.md) | Preserved baseline inventory and Phase B implementation/evidence matrix |
| [04-visual-review-and-gallery.md](04-visual-review-and-gallery.md) | Real-render review notes, A.3.1 comparisons and responsive/theme evidence |
| [05-verification.md](05-verification.md) | Exact commands/results, browser inventory and audit record |
| [06-release-notes.md](06-release-notes.md) | Historical 0.42.0 review-candidate draft release notes (final notes: [`docs/release-notes/0.42.0.md`](../../../release-notes/0.42.0.md)) |
| [07-rollback.md](07-rollback.md) | Feature switch, build, backup and release rollback |
| [08-physical-device-checklist.md](08-physical-device-checklist.md) | Manual Pixel 8 Pro / Android / provider gates |
| [09-limitations-register.md](09-limitations-register.md) | Honest blocked/deferred/limitation register |
| [10-interactive-synthetic-demo.md](10-interactive-synthetic-demo.md) | Isolated `/demo` (now New dashboard), A.3.1 preview workbench and automated synthetic paths |
| [11-b1-correction-register.md](11-b1-correction-register.md) | R1–R9 correction register, defect reproductions and hard boundaries |
| [12-b1-performance-and-cache.md](12-b1-performance-and-cache.md) | R5 dependency/revision cache design, before/after benchmark and invalidation matrix |
| [13-b11-correction-register.md](13-b11-correction-register.md) | B.1.1 hardening correction register (R10–R15), null-goal reproduction and complete restore/transfer matrix |
| [14-android-candidate-and-upgrades.md](14-android-candidate-and-upgrades.md) | Private Android 0.42.0/1665 candidate artifacts, signing identity and upgrade/WebView evidence |
| [15-consolidated-final-report.md](15-consolidated-final-report.md) | Consolidated B.1.1 final report: identity, R10–R15 evidence, release sequence, rollback and stop boundary |
| [16-b12-strength-goal-validation-and-final-verification.md](16-b12-strength-goal-validation-and-final-verification.md) | B.1.2 R16–R18 strict goal validation, false-positive test audit, final verification and stop boundary |
| [capability-register.md](capability-register.md) / [capability-register.json](capability-register.json) | Machine-readable 766-capability register (731 baseline + 35 Phase B; all 153 Critical verified with metadata) |

## Hard stops preserved

- R0 reference archive remains missing/live URL HTTP 401; visual parity against
  that archive is **unverified (blocked)**. A.3.1 preview comparisons are
  directional only and no reference image was fabricated.
- Physical Pixel 8 Pro acceptance, live Garmin/Health Connect validation and
  any store submission remain separate manual owner gates after the 30 December
  2026 release (the signed in-place upgrade was verified on the emulator and
  the public APK was independently downloaded/checked).
- Historical review boundary: during candidate preparation no merge, deployment,
  tag, publication, signing identity change or branch protection change was
  performed. Final owner-authorised release actions are recorded separately in
  [`docs/release-0.42.0/README.md`](../../../release-0.42.0/README.md).
