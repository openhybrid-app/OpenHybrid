# Phase B — production architecture and additive persistence

## 1. Production module map

```
js/dashboard/
  period.js                 canonical read-only period/modality projections
  strength-accounting.js    structured/ordinary/drop/partial working-set totals
  strength-model.js         setup/convention-scoped strength performance + goals
  dashboard-model.js        Today/Home read model over canonical owners
  analytics-model.js        nine Analytics area projections, ranges, charts
  athlete-model.js          composed Today + Analytics model with bounded cache
  persistence-contract.js   schema-v24 additive goals/preferences contract
  layout-transfer.js        explicit portable goals/layout export/import apply/rollback
  state.js                  production adapter + reversible experience switch
  view.js                   Today + Analytics + Personalise DOM/interaction

css/dashboard-next.css      Studio 3 token-based responsive dashboard styles
js/ui/customize.js          additive normalizeUi dashboard prefs + experience switch
js/state/import-validate.js import validation/quarantine for goals + prefs
js/state/import-merge.js    ID merge for goals; device-local prefs keep local
js/settings.js              replace restore keeps local layout + older-backup goals
js/portability/export-sanitize.js  strips device-local dashboard/map prefs on export
js/studio3/appearance-page.js      Settings Appearance Classic/New switch
js/state.js                 baseDefaults strengthGoals + boot normalisation
scripts/athlete-dashboard-042-production-browser-check.mjs permanent regression
tests/athlete_dashboard_b_production.test.js              production goldens/persistence
tests/athlete_dashboard_b1.test.js                         supplied B1 core goldens
```

All models are pure/read-only over the existing `appState` and canonical owners
(activity accounting, EffectiveDay/plan, strength e1RM/records/exercise
history, readiness/recovery, running/endurance, bodyweight/body metrics,
training load, muscle credits, Garmin/Health Connect read models). No model
compares raw stored arrays with a second formula, and no prototype fixture or
preview-only module is imported by production.

### Cache and invalidation

`athlete-model.js` keeps bounded caches (4 entries each) for the base Today
dashboard and Analytics projection. Every key includes a full JSON fingerprint
of the caller's state plus all explicit options (date, timezone, range,
anchor offset, area, exercise, muscle, recovery metric). Any edit, import,
unit/theme preference, split-storage materialisation or date change changes
the fingerprint and invalidates immediately. Returned models are treated as
immutable read models; cache clearing is available for tests (`clearDashboardCache`).
Measurements on the synthetic 780-day / 145-week fixture: first full model
~0.6 s in Node, cached repeat ~0.01 s; a 3-year synthetic history completes in
the unit suite under the recorded bound.

## 2. Reversible experience switch

- Stored at `settings.ui.dashboard.experience` (`'classic' | 'next'`), default
  `'classic'`. Missing/invalid values fall back to classic.
- Classic keeps the existing four-item navigation, DOM contracts and 99
  original browser checks. Nothing is deleted when switching.
- Settings → Appearance → Personalise further renders Classic / New dashboard.
  The new dashboard's Personalise dialog also offers “Switch back to classic
  dashboard”. Switching calls the same state owner, saves, syncs navigation and
  restores classic markup / re-renders.
- The new experience uses five primary items: `Home · Train · History ·
  Analytics · Plans` (`presentation.nav: 'five'`). Selecting the four-tab
  alternative (`'four'`) hides History from the bottom bar, shows a History
  action in the Today header, and retains the Analytics label. Internal
  Progress IDs/deep links remain unchanged; mapped `open-analytics` contexts
  route to the matching Analytics area and unmapped legacy contexts fall back to
  the classic Analytics renderer.
- `js/home.js` and `js/analytics.js` delegate direct refreshes/event handlers to
  the new renderer when the switch is next, so background saves cannot paint
  classic markup over the active experience.

## 3. Additive persistence (schema remains v24)

**Why no schema bump/migration:** all new data is optional and additive on the
existing v24 document. Old builds ignore unknown root fields and nested
settings properties; boot/import normalises and bounds them without rewriting
training history or legacy targets. A destructive migration would add risk
without changing stored meaning, so `schemaVersion` stays **24**.

### `state.strengthGoals` (root array, bounded to 200)

Normalised shape:
```js
{ id, exercise, label, type: 'actual' | 'estimated_1rm', weightKg, unit: 'kg', reps? }
```
- Canonical exercise name and canonical kg storage; pound inputs convert via
  the existing weight-unit owner; actual goals require integer reps; estimated
  goals must not carry reps; malformed entries are quarantined with reasons.
- Legacy numeric `state.prGoals` is preserved verbatim and remains read-only
  estimated-1RM targets; it is never re-typed as actual goals.
- **Goal evaluation:** actual rep goals require observed completed working sets
  at/above target load for the required reps within the comparable setup/
  convention bucket, compared at full precision (104.96 kg fails 105 kg;
  105 kg satisfies 230 lb). Estimated 1RM is supporting context and never
  satisfies an actual goal. Evidence is scoped through the selected end date
  capped at today (no future evidence).

### `settings.ui.dashboard` (device-local presentation)

```js
{
  experience: 'classic' | 'next',
  presentation: { nav: 'five' | 'four', todayStyle: 'performance' | 'athletic' | 'overview', artwork: boolean },
  performance: { indicators: [{ id, kind, hidden, lift?, goalId? }] }, // <= 16, allowlisted kinds
  cards: { order: [Today card ids], hidden: [ids] }                    // optional Today card layout
}
```
- Allowed card ids: `brief, readiness, weekStrip, indicators, upcoming, context`.
- Indicator kinds: `load, lift, goal, running, conditioning, cycling,
  bodyweight, recovery, consistency, motorsport`.
- Unknown/invalid entries are dropped/quarantined; a missing lift/goal ref
  remains safe or shows unavailable; empty indicator list is valid.
- `settings.ui.dashboard.performance.indicators` is the production source read
  by the read model (the legacy synthetic `settings.dashboardPerformance` is
  only a read fallback).

### Operation semantics

| Operation | Rule |
|---|---|
| Boot normalise | `normalizeStrengthGoals`; `normalizeDashboardUi`; invalid entries repaired without blocking boot; no schema bump |
| Import validate | Valid goals/prefs survive; malformed entries quarantined and reported in import drops; missing `strengthGoals` stays absent for replace handling; invalid dashboard prefs repaired |
| Merge (`mergeStates`) | Goals merge by stable id (local wins conflicts; unique incoming appended up to cap; reported in counts/dropped); device-local dashboard prefs stay local (incoming never adopted); legacy `prGoals` local keys win and missing incoming keys fill |
| Replace/restore backup | Validated incoming goals replace when supplied; backups lacking `strengthGoals` keep local additive goals; device-local dashboard layout keeps the destination device's preferences (never adopted implicitly); map tile consent likewise device-local |
| General backup/export | `stripDeviceLocalForExport` removes `settings.ui.dashboard` (and clears map tile consent) without mutating live state; complete/auto/remote/route/import-backup exports all use it |
| Android mirror / split storage | Full state JSON mirror and compact-root + slices preserve schema v24, strengths goals and dashboard prefs; corrupt mirror fails closed to fallback |
| Explicit portable layout transfer | `exportDashboardTransfer(..., {includeLayout})` omits layout by default; `importDashboardTransfer` validates contract/schema; merge keeps local layout; restore applies incoming layout only with explicit `restoreLayout` opt-in; malformed/future payloads fail closed; `applyDashboardTransfer`/`rollbackDashboardTransfer` allow save-failure rollback |

General backups remain offline JSON; no credentials/network/sync introduced.

## 4. Privacy and device-local boundaries

- All calculations and storage stay on-device. No analytics, remote fonts,
  remote exercise media or network calls are added.
- Device-local presentation (dashboard layout, map tile consent) is excluded
  from general backups and never silently moved between devices. Portable
  layout transfer is an explicit user-initiated text export/import with a
  separate layout opt-in on restore.
- No real athlete data, credentials or private migration evidence is added to
  tests, fixtures, docs or screenshots; synthetic fixtures only.
