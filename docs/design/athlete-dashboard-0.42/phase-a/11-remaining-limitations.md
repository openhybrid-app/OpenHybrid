# Phase A.1 — remaining limitations and additive persistence requirements

*This document records what the isolated Phase A.1 preview deliberately does not
do, which metrics are genuinely unavailable, and what must be separately
approved before any production implementation. It is part of the review gate;
none of the proposed production persistence below is implemented or activated
in Phase A.1.*

## 1. Preview and evidence limitations

- **Live mockup unavailable:** `https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site`
  returns HTTP 401 / ChatGPT sign-in from this environment. Visual comparison
  uses the sanitized owner-supplied HTML saved at
  `reference/owner-mockup.html`. If the live site has newer states or
  interactions, they have not been compared.
- **Read-only preview:** logging, editing, deleting with Undo, repeat, share,
  rename, plan editing, wellness check-ins, goal editing, weigh-in entry,
  provider connection and settings editing remain in their shipped screens. The
  preview only demonstrates read composition and in-memory presentation
  choices.
- **In-memory personalisation:** performance indicator selection, order,
  hidden flags, lift/goal choices and Home card layout changes live in preview
  memory and reset on reload. The preview does not write localStorage,
  IndexedDB or any app state. `settings.dashboardPerformance` and
  `state.strengthGoals` exist only in synthetic preview state/docs and are not
  production schema fields.
- **Synthetic data only:** all athlete, session, goal, weigh-in, health and
  recovery information is deterministic fictional data. Cycling is represented
  by a synthetic inner-cycling session; no real ride/GPS/power data exists.
  There are no committed photos or real athlete records.
- **Preview-only verification:** production `npm run browser:verify` (99-check
  suite), `npm run preflight`, Android Gradle/device instrumentation, physical
  Pixel acceptance, live Garmin/Health Connect validation, store publication
  and legal/licensing approval were not run because no production file changed.
  They remain required gates before production promotion.
- **Exact-head CI:** recorded in [`09-verification.md`](09-verification.md) after
  the draft PR #44 branch is pushed. No merge, deployment, tag or release is
  performed in Phase A.1.

## 2. Proposed additive persistence — separate approval required

### 2.1 Strength goals (`state.strengthGoals`)

The preview supports independent actual-performance and estimated-strength goals
using synthetic descriptors:

```js
{
  id: 'goal-bench-actual-120x5',
  exercise: 'Barbell Bench Press', // resolved with canonical catalogue identity
  label: 'Bench press',            // optional friendly display name
  type: 'actual',                  // 'actual' | 'estimated_1rm'
  weight: 120,                     // target weight
  reps: 5,                         // required for actual goals only
  unit: 'kg'                       // preview display unit; production decision required
}
```

Future production requirements (not approved or implemented here):

1. **Additive schema change only** in a separately approved next schema version
   with a validated migration from v24; never rewrite or drop legacy numeric
   `state.prGoals` entries, which remain interpreted as estimated-1RM targets
   with their original semantics.
2. **Canonical storage/normalisation:** define one canonical weight unit (or an
   explicit unit field converted once) with finite-positive range validation,
   integer reps ≥1, allowed `type` enum, stable unique goal IDs, canonical
   exercise identity resolution and safe sanitisation on import. Malformed
   entries must be dropped/quarantined without deleting valid goals.
3. **Backup, merge and restore:** include the array in encrypted backup/export,
   import validation, merge with deterministic ID conflict handling,
   round-trip and undo-safe restore tests; preserve values when merging with
   older v24 backups that only contain numeric `prGoals`.
4. **Evaluation owner:** actual goals must continue to be evaluated only from
   observed canonical working sets in the comparable setup bucket (never from
   estimated 1RM); estimated goals use `buildRecordIndex` + Epley calculated
   evidence with setup/convention isolation. No second e1RM/PR engine.
5. **Goal editor UI and routes:** add/edit/delete actual and estimated goals
   only after destination registry/action intents, validation, accessibility
   and mobile tests are approved; preview goal sheet remains read-only.
6. **Documentation and tests:** migration, reload, export/import/merge/Undo,
   rounding consistency and activation tests; update metric inventory and
   privacy docs when schema changes.

### 2.2 Performance indicator preferences (`settings.dashboardPerformance` / `settings.ui.dashboard.performance`)

The preview uses an in-memory `settings.dashboardPerformance.indicators` array:

```js
{
  indicators: [
    { id: 'ind-load', kind: 'load', hidden: false },
    { id: 'ind-lift-bench', kind: 'lift', lift: 'Barbell Bench Press', hidden: false },
    { id: 'ind-running', kind: 'running', hidden: false }
  ]
}
```

Future production requirements (not approved or implemented here):

1. **Settings/schema owner decision:** choose one additive device-local
   preference location (e.g. `settings.ui.dashboard.performance` or
   `settings.dashboardPerformance`) and register it in the existing settings
   registry/sanitizer/merge path. Do not let `normalizeUi` silently strip it or
   silently re-seed a custom list.
2. **Validation:** allowlisted kinds (`load`, `lift`, `goal`, `running`,
   `conditioning`, `cycling`, `bodyweight`, `recovery`, `consistency`,
   `motorsport`), stable unique indicator IDs, boolean hidden flag,
   canonical lift identity/name validation, goal ID reference validation,
   bounded list length, safe handling of entries whose lift/goal no longer
   exists (keep preference, show honest unavailable state or omit with
   explanation — never fabricate data). Defaults derive from available data
   when the field is absent.
3. **Persistence boundaries:** export/import/encrypted backup/merge/restore
   round-trip tests; unknown future kinds must fail closed without crashing;
   device-local preference order/hide state only (no training data loss).
4. **Progress chart contract:** chart metrics must be derived from the same
   validated configuration (or explicitly remain available as load), with no
   hardcoded bench-press/5 km dependence; navigation from a card to a chart
   must resolve deterministically when an indicator has no historical series
   (recovery currently has no fabricated historical readiness series).
5. **Goal editor and customised layout UI:** if production exposes indicator
   customisation outside the existing Customise sheet, add destination registry
   entries/action intents, 44px touch targets, keyboard reorder alternatives,
   focus management and screen-reader announcements.
6. **Documentation and review:** settings registry/privacy docs and
   merge/round-trip tests; separate owner approval before any activation.

## 3. Genuinely unavailable or intentionally not fabricated metrics

These remain honest empty/unavailable states rather than invented values:

- **Tested 1RM:** never measured in the data model; only Epley estimated 1RM
  from valid comparable working sets is shown and labelled estimated.
- **Body fat:** only displayed when an entered measurement exists; never
  estimated from weight, photos or circumferences. Tape sites/photos show
  “not recorded/0” when absent.
- **Bodyweight goal ETA / tissue change:** never predicted; bodyweight is a
  weight trend only.
- **Muscle damage/stimulus:** weighted set credits are a transparent heuristic;
  never presented as measured stimulus, and never inferred from F45/HR.
- **Race/pace projections:** intentionally not added to the preview; the shipped
  Running screen remains the owner of labelled VDOT/race estimates.
- **Readiness score:** no score when signals/baseline are insufficient or stale;
  readiness is a descriptive product heuristic, not a diagnosis or medical
  clearance.
- **HR zones / high-intensity minutes:** unavailable when no recording carries
  zones, never zero. Motorised physiology is retained separately and never
  attributed to conditioning.
- **Provider training load / TE / VO2max:** only when supplied by a recording;
  kept in provider units, never merged into sRPE.
- **RPE / load:** unrated session effort is unknown, never measured zero.
  Partially known totals show rated-session coverage. ATL/CTL/TSB come from the
  canonical EWMA owner using known sRPE only; unrated days contribute no load
  to that timeline, so the module discloses coverage alongside the values.
- **Cycling:** supported only when canonical cycling/indoor-cycling/mountain-bike
  sessions exist; no speed/power is estimated when absent. In the default
  fixture the one cycling session sits outside the last-7-day card window, so
  the Today card honestly says “No cycling sessions in the last 7 completed
  days”; the 30-day Progress chart/module has the recorded session.
- **Plan adherence:** unavailable without an active plan; manually logged
  unlinked activities count as activity/consistency but not planned-session
  adherence; moved/skipped/missed remain distinct.
- **Best efforts:** require recorded GPS/FIT splits from runs inside the selected
  range; runs without splits produce no guessed effort; walks are always
  excluded. Range-filtered best efforts are shown in the analytical module.
- **Recovery physiological detail:** the canonical owner supports rolling
  4-week/12-week/6-month ranges; the module maps the selected Progress range to
  the closest owner range and discloses the exact period rather than inventing
  a custom rolling series. Missing/stale readings remain missing.
- **Readiness/history on cards:** the recovery indicator card shows today's
  readiness; it does not fabricate a historical readiness trend chart.
- **True custom-range physiological/muscle windows:** muscle credits use the
  canonical last completed calendar week; recovery uses its canonical owner
  ranges; selected-range working sets are shown alongside. Further custom-window
  extensions require owner review.

## 4. Owner observations still open for production review

1. `js/activities/accounting.js` `completeness.score` divides by 5 while there
   are six boolean flags (`hasStartTime` added later); preview displays the
   owner value as returned. Fix in production with owner tests.
2. `js/analytics/exercise-detail.js` rounds session e1RM to whole kg while
   `buildRecordIndex` reports one decimal (e.g. module detail “163 kg” vs goal
   “163.3 kg”). Preview uses each canonical owner faithfully; align display
   precision in the owner during promotion rather than adding a second formula.
3. Legacy `js/home/dashboard-model.js` inline reads (Big 3/bodyweight/pace/health
   and real-clock fasting) remain untouched; production promotion should
   redirect/retire them to canonical owners.
4. `js/analytics/running-detail.js` `buildRunningMetricDetail` uses real
   `new Date()` for `isCurrentWeek` even when `today` is passed; preview avoids
   that real clock by injecting dates/canonical models. Harden in production.
5. `weekStartOf` in `weekly-aggregate.js` relies on module-global week start;
   preview passes explicit `weekStartDay`/`weekStart` values. Production boot
   must keep global state synchronized or accept explicit parameters.
6. `js/metrics/hybrid-load.js` high-intensity summary includes all recordings;
   preview filters conditioning sessions for conditioning attribution and keeps
   motorised physiology separate. Consider exposing modality-specific
   convenience fields in the owner if production consumers need them.
7. `js/analytics/calculations/load-calcs.js` `computeLoadAnalytics` uses real
   `todayKey()` internally; preview uses `recomputeLoadMetrics`/`formatFormTSB`
   with injected through-date instead. Inject through-date in production owner.

## 5. Visual/review questions for maintainers

- Confirm compact mobile readiness (~223px at 390px, reference ~230px) and the
  shortened readiness provenance line are approved.
- Confirm production-intended tab labels `Today / Week / Progress` (no concept
  prefixes) while History is a prominent header action and bottom nav remains
  the four destinations Home / Train / Progress / Plans.
- Confirm default screenshot indicator set (synthetic fixture chooses Rated
  load / Bench Press / Running distance; model default without stored config
  chooses the first eligible lift dynamically). No fixed bench/5K calculation
  path remains.
- Confirm no need for a recovery indicator chart on Progress (readiness sheet
  and recovery module remain the disclosure path) or specify a desired
  historical readiness chart contract in Phase B.
- Confirm goal/indicator config should not be persisted until the additive
  schema/settings proposals in §2 are separately approved.
