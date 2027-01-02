# OpenHybrid 0.42.0 — Athlete Dashboard design and release status

*Design and architecture specification prepared during the 0.41.2 Training
Integrity release, implemented in the Phase B production release and **shipped
in OpenHybrid 0.42.0** (Android versionCode 1665, schema v24, protected PR #46
squash merge `b9caeeae`, annotated tag `v0.42.0`) behind the reversible
Classic / New dashboard switch. Files under this `docs/design/` folder remain
documentation/evidence only and are never imported by the runtime or included in
the offline precache. See [`phase-b/README.md`](phase-b/README.md) and the
[`0.42.0 release record`](../../release-0.42.0/README.md) for final production
implementation, verification, live acceptance, rollback and deferred manual
gates.*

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

## Phase A.1 corrections delivered — isolated preview (review gate, not production)

Phase A.1 corrects the independent review findings R1–R8 on top of public
`main` `fb284d36` (OpenHybrid 0.41.2 — Training Integrity PR #43, squashed;
the branch diff therefore excludes already-merged 0.41.2 changes). **No
production screen, route, schema, service-worker or precache entry was
changed, and nothing was merged, deployed, tagged or published.**

- **Correction register (R1–R8):** [`phase-a/10-correction-register.md`](phase-a/10-correction-register.md)
  maps every review requirement to the correction, tests, browser checks and
  visual evidence.
- **Remaining limitations + additive persistence proposals:** [`phase-a/11-remaining-limitations.md`](phase-a/11-remaining-limitations.md)
  documents unavailable metrics and the separately-approved future schema/
  settings work for actual/estimated goals and indicator preferences.
- **Proposed production sequence:** [`phase-a/12-production-sequence.md`](phase-a/12-production-sequence.md)
  stages review, contracts, pure model, Studio components, Home/History/
  Progress integration, full verification and release approval.
- **Phase A documents (updated for A.1):** [`phase-a/01-audit.md`](phase-a/01-audit.md),
  [`02-mapping.md`](phase-a/02-mapping.md), [`03-dashboard-model.md`](phase-a/03-dashboard-model.md),
  [`04-metric-inventory.md`](phase-a/04-metric-inventory.md),
  [`05-activity-integration.md`](phase-a/05-activity-integration.md),
  [`06-interactions.md`](phase-a/06-interactions.md),
  [`07-navigation-preservation.md`](phase-a/07-navigation-preservation.md),
  [`08-visual-comparison.md`](phase-a/08-visual-comparison.md),
  [`09-verification.md`](phase-a/09-verification.md).
- **Interactive preview:** [`prototype/athlete-dashboard-0.42/`](../../../prototype/athlete-dashboard-0.42/README.md)
  (`node prototype/athlete-dashboard-0.42/serve.mjs`) — Today / Week / Progress
  over canonical 0.41.2 owners, date-derived weekdays and explicit rolling/
  completed/calendar-week semantics, unknown-load coverage (never measured
  zero), independent actual and estimated strength goals, configurable
  performance indicators (no fixed bench/5K), planned vs recorded days, nine
  expandable Progress analytical modules, compact mobile readiness (~223px
  at 390px vs reference ~230px), sleep in `Xh Ym`, prominent History access,
  dark/light/AMOLED + 12 accents, and `experienced / partial / empty / stale /
  planning / unrated` states. Personalisation remains in memory only.
- **Visual evidence + indexed gallery:** [`previews/index.html`](previews/index.html)
  (indexed gallery), [`previews/manifest.json`](previews/manifest.json) and
  [`phase-a/08-visual-comparison.md`](phase-a/08-visual-comparison.md) — 64
  regenerated captures including reference, responsive, themes/accents,
  planning/unrated states, expanded analytical module and side-by-side
  comparison sheets.
- **Tests:** `tests/athlete_dashboard_preview.test.js` (12) +
  `tests/athlete_dashboard_corrections.test.js` (20) = 32 focused preview
  tests; `scripts/athlete-dashboard-042-browser-check.mjs` = 10 real-Chromium
  check groups covering visible values, weekday labels, unknown load, goal
  semantics, mixed planned/recorded days, configurable metrics, modules,
  responsiveness/200% text, zero external requests and zero storage writes.

**Stop point:** independent review of Phase A.1 is required before any Phase B
production work. Start with `10-correction-register.md`,
`11-remaining-limitations.md` and `12-production-sequence.md`.

## Phase A.2 — five-item/four-tab proposals, Today styles, Analytics hub & expanded evidence (isolated review)

Phase A.2 continues on a **separate isolated worktree/branch** from the reviewed
Phase A.1 head; it does not modify Phase A.1 preview files and makes **no
production, schema, version, signing or release change**. It adds:

- **P0 baseline + feature parity matrix:** [`phase-a2/baseline.json`](phase-a2/baseline.json),
  [`phase-a2/feature-parity-matrix.md`](phase-a2/feature-parity-matrix.md) with
  live 140 destinations / 552 action intents / 87 settings / 9 Progress sections /
  99 browser-checks, 731 capabilities, diff guard and production asset hash guard.
- **Two navigation proposals:** five items (`Home/Train/History/Analytics/Plans`)
  and four tabs (`Home/Train/Analytics/Plans`, Analytics as the Progress label with internal Progress IDs/deep links preserved) with prominent History and Settings
  gear; recommended Option B with evidence, fifth tab not assumed approved;
  internal Progress/History IDs and deep links preserved.
- **Today styles & local Brief:** Performance/Athletic/Overview, activity artwork
  on/off, deterministic Training Brief + Why sheet with provenance/last sync,
  active resume, reduced mode, configurable indicators/cards, 12 synthetic states.
- **History:** planned vs recorded mixed days, week semantics, source links,
  day/activity contribution sheets, Back restoring date/scroll/focus.
- **Analytics:** nine working areas, 7D/30D/3M/1Y/All + 4/8/12/26/52 completed
  weeks, custom dates, prev/next/latest, equal-previous comparisons, partial
  labelling, interactive accessible charts (click/tap/drag/keyboard, readout,
  comparison toggle, gaps, All values, drilldown), licensed front/back muscle map
  with direct/indirect credits + contributing exercises + accessible table.
- **Verification:** 63 focused preview tests (32 A.1 + 31 A.2), 17 real-Chromium
  check groups, P0 diff guard, 68 new A.2 PNG captures (~33 MiB) with
  before/reference/after indexed gallery, `npm run verify` pass (4,913 tests,
  0 fail), privacy/isolation guards. Details: [`phase-a2/06-verification.md`](phase-a2/06-verification.md).
- **Reference blocked:** the Phase A.2 reference archive
  (`OpenHybrid-042-Reference.zip`) was not supplied and the live preview URL
  returns HTTP 401; **new A.2 visual parity is unverified**. The gallery and docs
  explicitly mark this blocked and use only preserved A.1 mockup/preview as
  historical before context — no reference imagery was fabricated.
- **Docs, persistence proposals, Phase B plan & traceability:**
  [`phase-a2/README.md`](phase-a2/README.md),
  [`phase-a2/03-navigation-and-today.md`](phase-a2/03-navigation-and-today.md),
  [`phase-a2/04-analytics-and-ranges.md`](phase-a2/04-analytics-and-ranges.md),
  [`phase-a2/05-calculations-and-owners.md`](phase-a2/05-calculations-and-owners.md),
  [`phase-a2/07-phase-b-plan.md`](phase-a2/07-phase-b-plan.md),
  [`phase-a2/08-traceability.md`](phase-a2/08-traceability.md);
  visual gallery [`phase-a2/previews/index.html`](phase-a2/previews/index.html).

**Stop point:** independent review of the Phase A.2 draft PR exact head before
any Phase B production integration; no merge/deploy/tag/publication.

## Phase A.3 — independent-review corrections R0–R8 (isolated, not merged)

Phase A.3 applies the reviewer's CHANGES REQUESTED corrections on the same PR
#45 branch (`opencode/athlete-dashboard-0.42-a2`, base
`opencode/athlete-dashboard-0.42` @ `04f228f2`) and **makes no production,
schema, version, signing, release or merge change**. Highlights:

- **R0 blocked:** `OpenHybrid-042-Reference.zip` still missing and live URL HTTP
  401; reference column explicit blocked, A.1 not substituted.
- **R1/R2:** Strength analytics now uses canonical `accountStrengthSets` /
  `setCompletedReps` / `buildExerciseDetailModel` end-to-end (2,502.5 kg /
  60 reps / 5 sets golden; 400 kg dumbbell; 640 kg structured drop; 562.5 kg
  squat; partials/warm-ups/bodyweight/assisted/banded/timed/distance, setup &
  convention buckets, lbs conversion); every Analytics area has a genuine
  aligned previous-period series with dashed overlay, exact dates,
  values/delta/optional %, rows/table/readout, honest gaps/partials; Load
  previous ATL/CTL/TSB snapshots come from the full-history owner and never
  reset on range change.
- **R3/R4:** compact contextual barbell hero, compact Brief, Today + 28-day
  readiness columns/freshness, seven-day strip, cards; compact Analytics
  hierarchy with hero metric + change, chart-first phone view for all nine
  areas, selectable supporting metrics, expandable methodology, sport-mix
  wrapping and athlete-facing copy (technical terms only in Why/disclosure).
- **R5:** five-item navigation is the preferred review candidate; four-tab
  alternative retained; legacy routes, Progress hub, History exact-record links,
  notifications, Back/date/filter/search/scroll/focus preserved; no production
  nav change.
- **R6:** 731-capability register preserved with source-resolved owners/visible
  entries/proposed destinations; risk-prioritised production regression plan
  for all 731; 10 representative existing production browser workflows executed
  and passed against unchanged 0.41.2; inventory/simulated/real coverage kept
  separate.
- **R7:** pure, unwired additive actual-goals + device-local dashboard
  preferences contract (schema v24 preserved; legacy numeric `prGoals`/history
  preserved; validation/migration/import/export/restore/merge/rollback/Android
  mirror/device-local behaviour documented/tested; no persistence change).
- **R8:** `npm run verify` PASS (4,935 tests, 0 fail), updated 18-group preview
  browser check, new 8-group A.3 browser check, 102 synthetic captures and
  390/412/768/1440 before/reference/after comparison sheets, contrast audit
  PASS.

Docs/evidence: [`phase-a3/README.md`](phase-a3/README.md),
[`phase-a3/00-correction-register.md`](phase-a3/00-correction-register.md),
[`phase-a3/07-verification.md`](phase-a3/07-verification.md),
[`phase-a3/previews/index.html`](phase-a3/previews/index.html),
[`phase-a3/sheets/index.html`](phase-a3/sheets/index.html).
**Stop point:** independent review of the corrected PR #45 exact head before
any Phase B production integration; no merge/deploy/tag/publication.


## Phase B — production implementation and shipped 0.42.0 (B.1.2 corrections)

Phase B promotes the accepted A.3.1 direction and supplied B1 core into
production `js/dashboard/` modules with a reversible experience switch in
Settings → Appearance. Fresh installs default to New dashboard; existing
installations stay Classic until the clear once-only dismissible introduction
(explicit preferences always win; Classic remains lossless/reversible).
Highlights:

- **Production implementation:** Today, nine-area Analytics, History
  navigation via the existing exact-record overlay, configurable indicators and
  Today cards, actual + estimated goals, Studio 3 theme/accent link, explicit
  portable goals/layout transfer, reset and lossless rollback.
- **Additive persistence (schema v24):** root `state.strengthGoals` and nested
  device-local `settings.ui.dashboard`; legacy numeric `prGoals` preserved
  read-only as estimated 1RM; malformed entries quarantined; general backups
  strip device-local layout; explicit layout restore requires opt-in; merge
  keeps local prefs and reports conflicts; Android mirror/split storage retain
  additive fields. No destructive migration; see
  [`phase-b/01-architecture-and-persistence.md`](phase-b/01-architecture-and-persistence.md).
- **B.1 corrections R1–R9:** strength metric integrity (actual observed reps
  lead, no e1RM substitution, multiple goals/units/history/setup scope,
  all-nine audit); fail-closed/atomic portable persistence with explicit empty
  goal confirmation and truthful rollback feedback; approved contextual
  artwork/Brief/Analytics hierarchy and readable measured chart labels;
  dependency/revision caching with lazy Analytics (10-year initial ~47%
  faster, cached repeats <0.01 ms); 766-capability register (731 + 35 new;
  153/153 Critical verified after B.1.1 with per-capability metadata); new-dashboard-enabled critical
  workflows; fresh-install defaults/existing intro; 62-entry indexed gallery (53 screenshots + 9 comparison/contact sheets) + 12 accents; full verification evidence.
- **B.1.1 hardening R10–R15:** `strengthGoals` missing/null/malformed/`[]`
  persistence boundaries (fails closed with accurate reasons, explicit empty
  confirmation, mirror/bridge/snapshot/split/rollback coverage); 153 Critical
  register with 37 executable New-shell navigation/return checks; targeted
  visual polish (3×3 mobile/tablet Analytics grid, grouped Strength controls,
  multi-session weekly strip); private signed Android 0.42.0/1665 candidate and
  emulator upgrade/WebView evidence; consolidated main-target PR #46 candidate.
- **Verification:** production goldens + 3-year/10-year synthetic history,
  persistence/cache/intro/integrity tests, four permanent production
  dashboard/navigation browser checks added to the authoritative inventory
  (**104 checks** after the 0.42.1 remediation addition: 103 from 0.42.0 + 1 remediation check), build-id/precache regeneration and
  gate results recorded in [`phase-b/05-verification.md`](phase-b/05-verification.md);
  correction registers
  [`phase-b/11-b1-correction-register.md`](phase-b/11-b1-correction-register.md)
  and [`phase-b/13-b11-correction-register.md`](phase-b/13-b11-correction-register.md);
- **B.1.2 strict validation R16–R18:** primitive type validation before
  conversion in `normalizeStrengthGoals` (booleans/arrays/objects/blanks and
  malformed numeric inputs rejected with accurate reasons across replace,
  merge, portable transfer, archive/snapshot, Android mirror/bridge, split
  storage, rollback and boot; valid numeric strings and missing/optional
  semantics preserved); R17 false-positive test audit (comma-operator tuples
  and tautological assertions corrected); final verification, rebuilt private
  Android artifacts and exact-head CI evidence in
  [`phase-b/16-b12-strength-goal-validation-and-final-verification.md`](phase-b/16-b12-strength-goal-validation-and-final-verification.md).
  Android evidence [`phase-b/14-android-candidate-and-upgrades.md`](phase-b/14-android-candidate-and-upgrades.md).
  The hardened build shipped as public 0.42.0/1665; final production
  verification, live acceptance and rollback evidence are in
  [`docs/release-0.42.0/README.md`](../../release-0.42.0/README.md) and
  [`docs/release-notes/0.42.0.md`](../../release-notes/0.42.0.md).
- **Visual evidence:** real production renders + A.3.1 paired gallery at
  [`phase-b/previews/index.html`](phase-b/previews/index.html); R0 external
  reference archive remains missing/HTTP 401 and parity is explicitly blocked.
- **Manual gates:** physical Pixel 8 Pro acceptance, live Garmin/Health Connect
  validation and any Play Store submission remain owner gates after the 30
  December 2026 release. The signed in-place upgrade was verified on the
  emulator and the published APK was independently downloaded/verified; final
  release actions are recorded in
  [`docs/release-0.42.0/README.md`](../../release-0.42.0/README.md).
