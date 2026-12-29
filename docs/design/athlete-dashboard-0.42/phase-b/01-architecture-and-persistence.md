# Phase B — production architecture and additive persistence (B.1 updated)

## 1. Production module map

```
js/dashboard/
  period.js                 canonical read-only period/modality projections
  strength-accounting.js    structured/ordinary/drop/partial working-set totals
  strength-metrics.js       observed working-set extraction (R1)
  strength-model.js         setup/convention-scoped performance + actual/e1RM goals
  dashboard-model.js        Today/Home read model over canonical owners
  analytics-model.js        nine Analytics area projections, selected-metric model, ranges, charts
  athlete-model.js          composed Today + Analytics model with lazy areas + bounded cache
  cache-keys.js             managed revision WeakMap + dependency-scoped detached signature (R5)
  persistence-contract.js   schema-v24 additive usualizer, fail-closed import/restore result
  layout-transfer.js        explicit portable export/import apply + atomic commit/rollback
  state.js                  production adapter + reversible experience switch + only-build adapters
  view.js                   Today + Analytics + Personalise DOM/interaction (charts, intro, transfer UI)

css/dashboard-next.css      Studio 3 token-based responsive dashboard styles + artwork
js/ui/customize.js          additive normalizeUi dashboard prefs + fresh/existing/intro helpers
js/state/import-validate.js import validation/quarantine for goals + prefs
js/state/import-merge.js    ID merge for goals; device-local prefs keep local
js/settings.js              replace restore guard for malformed strengthGoals; reset/export/import hooks
js/portability/export-sanitize.js  strips device-local dashboard/map prefs on export
js/studio3/appearance-page.js      Settings Appearance Classic/New switch
js/state.js                 baseDefaults strengthGoals + fresh-install next default + revision hooks
scripts/athlete-dashboard-042-production-browser-check.mjs permanent dashboard regression (8 groups)
scripts/athlete-dashboard-042-b1-regression-browser-check.mjs  B.1 R1/R2/R4/R7 next-mode regression (5 groups)
scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs   B.1 next-mode critical workflows (5 groups)
tests/athlete_dashboard_b_production.test.js      production goldens/persistence
tests/athlete_dashboard_b1.test.js                supplied B1 core goldens
tests/athlete_dashboard_b1_strength_integrity.test.js  11 R1 tests
tests/athlete_dashboard_b1_persistence.test.js          8 R2/R3 tests
tests/athlete_dashboard_b1_performance_cache.test.js    4 R5 tests
tests/athlete_dashboard_b1_default_intro.test.js         5 R7 tests
tests/athlete_dashboard_b1_critical_actions.test.js      2 focused owner tests
```

All models are pure/read-only over the existing `appState` and canonical owners
(activity accounting, EffectiveDay/plan, strength e1RM/records/exercise
history, readiness/recovery, running/endurance, bodyweight/body metrics,
training load, muscle credits, Garmin/Health Connect read models). No model
compares raw stored arrays with a second formula, and no prototype fixture or
preview-only module is imported by production.

### Cache and invalidation (R5)

`cache-keys.js` replaces full-state `JSON.stringify` cache keys:

- **Managed live state:** a `WeakMap` stores a monotonic revision token;
  central persistence/adopt hooks synchronously call
  `markDashboardStateChanged(state)`. Repeated reads on unchanged app state are
  O(1) with no state traversal/serialisation.
- **Detached state** (tests, previews, restored snapshots not yet adopted):
  dependency-scoped two-accumulator hash that skips huge unrelated fields
  (`progressPhotos`, `avatarDataUrl`, streams/route/GPS points, shareStudio,
  planRevisions, etc.) while hashing dashboard inputs.
- **Bounded cache:** base Today ≤2 entries, Analytics ≤4 entries; existing
  `dashboardCacheStats()` exposes counts. `analytics.areas` uses lazy getters
  and `todayOnly`/`analyticsOnly` adapters avoid evaluating inactive areas.
  Today Brief enrichment is cached per base model with a WeakMap.
- Returned models are immutable read models; `clearDashboardCache()` remains a
  test seam. See [`12-b1-performance-and-cache.md`](12-b1-performance-and-cache.md)
  for benchmark before/after (10-year initial 2101.85 → 1103.76 ms; cached
  repeat/large-GPS repeat <0.01 ms) and invalidation matrix.

## 2. Reversible experience switch and R7 defaults

- Stored at `settings.ui.dashboard.experience` (`'classic' | 'next'`).
- **Fresh installs** (`isFreshDashboardInstallation`: no prior stored blob and
  no training data, or setup just completed) default to **New dashboard**
  (`js/state.js` fresh boot seeds explicit `experience:'next'`; onboarding
  finish/quick start writes explicit `next`). No introduction is shown.
- **Existing installations** without an explicit dashboard preference resolve
  **Classic** and show the one-time non-destructive introduction unless:
  preference is explicit; introduction is already `accepted|declined|dismissed`;
  onboarding is incomplete; a workout is active/recording; or the session is a
  restored backup (not a fresh install). “Try the new dashboard” sets
  `experience:'next'` + `introduction:'accepted'`; “Keep Classic” sets
  `experience:'classic'` + `introduction:'declined'`; Escape/Close dismisses
  (`introduction:'dismissed'`) and stays Classic. Explicit prefs always win and
  are never overwritten by intro resolution.
- **Classic** keeps the existing four-item navigation, DOM contracts and 99
  original browser checks. Nothing is deleted when switching.
- **New experience** uses five primary items: `Home · Train · History ·
  Analytics · Plans` (`presentation.nav:'five'`). The `'four'` alternative
  hides History from the bottom bar, shows a History action in the Today
  header, and retains the Analytics label. Internal Progress IDs/deep links are
  preserved; mapped `open-analytics` contexts route to the matching Analytics
  area and unmapped legacy contexts fall back to the classic Analytics renderer.
- Settings → Appearance → Personalise further exposes Classic / New dashboard;
  Personalise also offers “Switch back to classic dashboard”. Both call the
  same state owner, save, sync navigation and restore classic markup.
- `/demo` sets `experience:'next'` in its isolated demo dataset.

## 3. Additive persistence (schema remains v24)

**Why no schema bump/migration:** all new data is optional/additive on the
existing v24 document. Old builds ignore unknown fields; boot/import
normalises/bounds them without rewriting training history or legacy targets.
`schemaVersion` stays **24**.

### `state.strengthGoals` (root array, bounded to 200)

Normalised shape:
```js
{ id, exercise, label, type: 'actual' | 'estimated_1rm', weightKg, unit: 'kg', reps? }
```
- Canonical exercise name and canonical kg storage; pound inputs convert via
  the existing weight-unit owner; actual goals require positive integer reps;
  estimated goals must not carry reps; malformed entries are quarantined with
  reasons. Legacy numeric `state.prGoals` is preserved verbatim and read-only
  estimated-1RM targets.
- **Strict primitive validation (B.1.2 R16):** `normalizeStrengthGoals` checks
  field types before conversion: `id`/`exercise`/`type` require strings
  (`invalid-id`/`invalid-exercise`/`missing-exercise`/`invalid-type`), optional
  `label`/`unit` reject booleans/arrays/objects (`invalid-label`/`invalid-unit`),
  and `weightKg`/`weight`/`reps` accept only finite numbers or strict decimal
  numeric strings within documented bounds (`invalid-weight`/`invalid-reps`).
  Booleans, arrays, objects, blanks, hex/Infinity/NaN and malformed strings are
  never coerced; missing/optional semantics and legacy `prGoals` remain
  unchanged.
- **Evaluation:** actual rep goals require observed completed comparable
  working sets at/above target load for the required reps within the active
  setup/convention bucket, compared in canonical kg at full precision (104.96 kg
  fails 105 kg; 105 kg satisfies 230 lb × 5). Observed evidence excludes
  warm-ups, partial/incomplete rows and double-counted structured parents;
  structured rows use their primary contiguous piece, independent sides stay
  side-specific, and entered load is displayed/compared while canonical volume/
  e1RM owners keep their total-load accounting. Evidence is scoped through the
  selected end date capped at today (no future evidence). Estimated 1RM is
  separate supporting context and never satisfies an actual goal.

### `settings.ui.dashboard` (device-local presentation)

```js
{
  experience: 'classic' | 'next',
  introduction: 'pending' | 'accepted' | 'declined' | 'dismissed',
  presentation: { nav: 'five' | 'four', todayStyle: 'performance' | 'athletic' | 'overview', artwork: boolean },
  performance: { indicators: [{ id, kind, hidden, lift?, goalId? }] }, // <= 16, allowlisted kinds
  cards: { order: [Today card ids], hidden: [ids] }                    // optional Today card layout
}
```
Allowed Today cards: `brief, readiness, weekStrip, indicators, upcoming,
context`. Indicator kinds: `load, lift, goal, running, conditioning, cycling,
bodyweight, recovery, consistency, motorsport`. Unknown/invalid entries are
dropped/quarantined; missing lift/goal references stay safe/unavailable; an
empty indicator list is valid. `settings.ui.dashboard.performance.indicators`
is read by the model (legacy synthetic `settings.dashboardPerformance` only as
read fallback).

### Operation semantics (R2/R3 updated)

| Operation | Rule |
|---|---|
| Boot normalise | `normalizeStrengthGoals`; `normalizeDashboardUi`; invalid entries repaired/quarantined without blocking boot or changing schema |
| Import validate | valid goals/prefs survive; malformed entries quarantined and reported; missing additive keys stay absent so replace handling preserves local data |
| Merge (`mergeStates`) | goals merge by stable id (local wins conflicts; unique incoming appended up to cap; reported); device-local dashboard prefs stay local; legacy `prGoals` local keys win and missing incoming keys fill |
| Replace/restore backup | validated incoming goals replace only when supplied; backups lacking `strengthGoals` keep local goals; malformed incoming `strengthGoals` are rejected before mutation; device-local layout and map tile consent stay local |
| General backup/export | `stripDeviceLocalForExport` removes `settings.ui.dashboard` and map tile consent without mutating live state |
| Android mirror / split storage | full state JSON and compact slices preserve schema v24/goals/prefs; malformed additive mirror content fails closed to fallback state; restore round-trips deterministically |
| Portable goals/layout transfer | `exportDashboardTransfer` omits layout by default; `importDashboardTransfer` validates contract/schema/shape/values, rejects invalid or quarantined target data fail-closed, reports structured status, preserves local goals on empty replacement unless `confirmClearGoals:true`, applies layout only with restore+opt-in, reports layout-not-included honestly; `applyDashboardTransfer` touches only additive fields and preserves unrelated UI; `commitDashboardTransfer` rolls back atomically on save `false`/throw |
| Reset device-local preferences | clears only dashboard presentation/indicators/preferences, keeps `experience:'next'`, training, goals, legacy `prGoals` |

## 4. Privacy and device-local boundaries

- All calculations and storage stay on-device. No analytics, remote fonts,
  remote exercise media or network calls are added. Browser/tests assert zero
  external requests and no console/page errors.
- Device-local presentation is excluded from general backups and never silently
  moved between devices. Portable layout transfer is explicit user-initiated
  text export/import with a separate restore opt-in.
- Malformed/untrusted payloads/quarantined fields fail closed without partial
  writes; rollback is verified on persistence failure.
- No real athlete data, credentials or private migration evidence is added to
  tests, fixtures, docs or screenshots; synthetic fixtures only.
