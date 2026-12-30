# Phase A.2 — calculations, canonical owners, independent assertions and persistence proposal

*Read-only projection only. No parallel accounting engine, no schema v24 activation,
no production write path and no storage write was added by this preview.*

## 1. Canonical owner map

| Preview read model | Canonical owners consumed |
|---|---|
| Today/History base read model | A1 dashboard composition (`prototype/athlete-dashboard-0.42-a2/dashboard-model.js`, carried forward) over canonical accounting/EffectiveDay/readiness/hybrid load/bodyweight/goal owners |
| Overview totals/chart | `js/activities/accounting.js`, `js/analytics/range-summary.js`, `js/strength/pr-index.js`, `js/workout/exercise-history.js` |
| Ranges | `js/analytics/ranges.js` (`validateCustomRange`, `previousRange`), date-key arithmetic from `js/dates.js` |
| Strength | `js/strength/pr-index.js`, `js/analytics/exercise-detail.js`, `js/workout/exercise-history.js`, `js/analytics/strength-volume-detail.js`, `js/exercises/catalog.js` (muscle credits), `js/analytics/calculations/volume-landmarks.js`, `js/analytics/anatomy.js` + `js/home/body-paths.js` (licensed anatomy), `js/analytics/block-review.js` |
| Load | `js/brain/load_models.js` (`recomputeLoadMetrics`, `λ_ATL`, `λ_CTL`), `js/metrics/training-load.js` (`dailyLoadBreakdownTimeline`, baseline evidence), `js/metrics/hybrid-load.js`, `js/metrics/metrics-load.js` (`formatFormTSB`), readiness snapshot/brief |
| Conditioning / Motorsport | canonical accounting sessions + `js/activities/classification.js` + per-session physiology evidence |
| Running | `js/analytics/running-detail.js` (`collectRunningHistory`), `js/analytics/endurance.js`, `js/analytics/best-efforts.js`, `js/activities/cadence.js` (`storedRunCadence`) |
| Recovery / Body | `js/analytics/recovery-baseline.js`, `js/analytics/recovery-detail.js` definitions, `js/analytics/readiness.js`, `js/analytics/recovery-overview-model.js`, `js/analytics/body-metrics.js`, `js/metrics/bodyweight.js` |
| Consistency | `js/programs/plan-analytics.js` (`buildPlanAnalytics`), canonical accounting active days/sessions, plan modifiers |

Only presentation aggregates (sum/mean/best/weighted average over canonical rows)
and label formatting live in `analytics-model.js`/`a2-model.js`. No second
readiness, e1RM, ATL/CTL, running-pace, load or adherence formula is defined.

## 2. Independent calculation verification (P4)

`tests/athlete_dashboard_a2_analytics.test.js` (19 tests) independently computes
expected values by hand or from direct canonical owner fixtures:

- **Mixed week golden:** custom 21–27 Dec 2026 → **315 min**, **6 sessions**,
  4 rated + 2 unrated, **1,455 sRPE known**, `5h 15m`; unrated walk/endurance
  load 0/unknown; overview buckets sum to total.
- **RPE 8→7 edit:** F45 45 min changes 360 → **315** (7 × 45), week total
  **1,455 → 1,410**; missing RPE returns partial **1,095** (3 rated/3 unrated);
  restoring returns 1,455.
- **Duplicate / supplementary:** ambiguous same-day manual + imported pair stays
  **2 sessions** and is flagged for review (not auto-merged); explicit link
  reconciles to **1 session** with manual RPE fallback **360** once. Attached
  supplementary sensor recording enriches one strength session (recordingId
  present) with still **1 session / 480 sRPE**.
- **Edited / reclassified / restored:** changing F45 from functional to
  `hiit`/relabelled moves the class from F45/functional to other conditioning,
  preserves known load once, and restoring the snapshot returns F45 = 1.
- **Cadence:** 12-week run cadence **84 spm** from canonical stored cadence;
  removing cadence evidence yields `Not recorded` rather than a zero claim.
- **Chart gaps:** old recovery range has 7 buckets all null, 7 gaps, no zero
  fill; Body 1Y has 13 monthly buckets with 8 null gaps and no zero bodyweight;
  empty range shows honest empty.
- **Load verification:** across 7 range ends (`4w,8w,12w,26w,52w,30d,1y`) the
  chart endpoint equals canonical `recomputeLoadMetrics` ATL/CTL (within 0.02),
  overlay readout matches, balance TSB equals overlay TSB and `CTL − ATL`;
  12w headline `+69 TSB` (ATL 132.5 / CTL 201.6).
- **Strength owner equality:** full-week muscle direct/indirect/total credits
  equal `buildWeeklyStrengthVolumeDetail` row-for-row (triceps 3 direct / 5
  indirect / 8 total; contributing credits identify Cable Triceps Pushdown 3
  direct vs Barbell Bench Press 2 assisting). Partial custom range 24–26 Dec
  excludes Monday chest credits. 12w bench analytics: **24,540 kg / 48 working
  sets / 122.5 kg est. 1RM**, chart buckets reconcile with volume.
- **Strength golden workflows (independent hand arithmetic via canonical
  set/accounting owners):**
  - 2,502.5 kg total = bench 900 kg (100×5 + 100×4) + DB bench 400 kg
    (20×2×10) + lunge drop 640 kg (20×10×2 + 15×8×2) + squat 562.5 kg (112.5×5);
  - **60 working reps**; warm-up 60×8 excluded;
  - **5 structured working-set equivalents** (structured drop parent = 1) or
    **6 ordinary working sets** (two ungrouped lunge rows), same volume/reps;
  - drop 640 kg edit/calculation; unilateral **20 kg × 10 per side × 2 sides =
    400 kg**;
  - Epley anchors: 105×5 → **122.5**, single 120 → 120, 112.5×6 → **135.0**;
  - partial side (left 20×8 complete, right 20×4 incomplete) = **320 kg partial volume / 0 working-set equivalents / not positive working tonnage**; timed Plank 45 s = work but 0 kg tonnage; assisted Pull-Up 20 kg assist × 6 and banded Pull-Up × 10 = working set with 0 fabricated kg tonnage; unit labels/conversions (kg/lbs) remain covered by the preserved production suite.
- **Bench +12.5 kg:** two independent fixtures: (a) previous 105×5 = 122.5 →
  current 112.5×6 = 135.0 gives e1RM comparison +12.5 kg; (b) exact requirement
  **105 kg × 5 versus 92.5 kg × 5 = +12.5 kg on the bar**, both 5-rep Epley
  estimates 122.5 vs 107.9 kg; +10% rounded comparison text, direction up.
- **Actual rep goals vs e1RM:** fixture actual `Bench press 120 kg × 5` stays
  **Not achieved** even though best estimated 1RM is 122.5; an added estimated
  target 122 kg is **Achieved** from e1RM; actual goal has no achieved evidence.
  Legacy numeric `prGoals` remain estimated-1RM goals (`legacy: true`). A squat
  actual `140 kg × 5` goal stays unachieved when only 120×5 (140 kg estimated
  1RM) exists — an estimated 140 kg max never satisfies 140 kg × 5.
- **Running (12w):** 72.0 km, 7h 7m, 5:56 /km, longest 6.0 km, 143 avg / 164 max
  bpm, 84 spm, efficiency 2.49 s/km per bpm, walks separate 0; 12 runs, 12 split
  rows, best 5 km 29:10, splits table contains Lap 1 5:50 (1.00 km · 140 bpm);
  other sports include indoor cycling, functional training, walking and
  motorised entries with their own units.
- **Recovery (30d):** sleep mean 7h 48m, 30/30 days coverage, source Garmin/
  Health Connect, baseline “Within your normal range” with median 7h 51m over
  28 readings, sleep consistency; HRV mean **66 ms** / latest **68 ms**; resting
  HR 49 bpm and lower-is-better flag; missing/stale yields unscored.
- **Body:** measured body fat **18.1%**, waist **84.4 cm**, 4 tape sites; removing
  entered measurements yields `Not recorded`; bodyweight never zero-filled.
- **Conditioning/Motorsport:** 12w F45/functional 12 classes, zone minutes
  `Not available`, provider load `Not supplied`; last week motorised 1h 30m,
  38.0 km recorded, load Unknown, HR 151 avg/178 max, 20 min zones 4–5, provider
  load 88; motorised distance never enters run distance.
- **Consistency:** 12 weeks 100% (12/12); 30d 92% (12 of 13 due, 2 upcoming, 11
  extra activities); missed 4w 11/12 = 92% with 1 missed; partial 4w 9/12 = 75%
  with 3 missed; no-plan state unavailable with nullable adherence.

`tests/athlete_dashboard_a2_model.test.js` (8 tests) additionally verifies
Training Brief/Why/provenance, active resume, reduced mode, disabled module
gating without data deletion, no-plan/rest/missed/mixed-planning separation,
readiness staleness/sync, read-only state and bounded performance on the 780-day
fixture.

## 3. Phase A.1 owner observations — explicit A.2 disposition

None of these production owners is modified by A.2 (isolation requirement). The
preview resolves/avoids each observation for its own read model as below; owner
fixes remain required before production promotion.

| # | Phase A.1 observation | A.2 resolution in preview | Production action before promotion |
|---|---|---|---|
| 1 | `accounting.js` completeness score divides by 5 while six flags exist | A.2 does not display or consume that completeness score; coverage/completeness labels are explicit day/session counts from canonical rows. | Fix owner denominator/flags with owner tests; never reimplement score in UI. |
| 2 | `exercise-detail.js` rounds session e1RM to whole kg vs `buildRecordIndex` one decimal | **Resolved in A.2 Strength:** e1RM chart/readout/headline use the canonical detail's raw `top.e1rm` (Epley) at one-decimal display; previous period computed from the same owner over the previous range; record timeline keeps recordIndex one decimal. Verified 122.5 / 135.0 and no `122.50000000000001` display. | Align owner display precision during promotion rather than keeping an adapter forever. |
| 3 | Legacy Home inline reads remain unused | A.2 Today is composed from canonical owners/A2 model; no legacy inline Big-3/bodyweight/pace/health/real-clock reads are imported or called. | Redirect/retire legacy inline reads in production promotion. |
| 4 | `running-detail.js` `buildRunningMetricDetail` real-clock `isCurrentWeek` | A.2 uses `collectRunningHistory(state,{today,tz})` + explicit range filtering + `buildEnduranceModel`/`buildBestEfforts` with injected history; no real-clock `isCurrentWeek` path. | Harden production running owner to accept injected today/date. |
| 5 | `weekStartOf` module-global week start | A.2 passes explicit week start preference into range resolution and muscle week grouping; P0 baseline records the production setting. | Keep production boot global synchronized or migrate owner to explicit parameter. |
| 6 | `hybrid-load.js` high-intensity summary mixes overall recordings | A.2 Conditioning and Motorsport compute zone/high-intensity values only from that area's canonical sessions; motorised physiology never appears in conditioning zone minutes. | Consider modality-specific owner convenience fields or filter at call sites. |
| 7 | `load-calcs.js` `computeLoadAnalytics` uses real-clock `todayKey` | A.2 Load uses `recomputeLoadMetrics(state,{throughDate:range.endISO,tz,index})` + `formatFormTSB`, with verified alignment across seven ranges; no `computeLoadAnalytics` real-clock call. | Inject through-date into production load owner. |

## 4. Additive persistence proposal — NOT activated in A.2

Schema remains **v24**; nothing below is in production code, storage or a
migration. Preview settings/goals live only in synthetic in-memory state and URL
query. No version bump, backup format change or Settings registry key is added.

### 4.1 Strength goals — `state.strengthGoals` (additive, future schema)

```js
state.strengthGoals = [{
  id: 'goal-bench-actual-120x5',          // stable unique id
  exercise: 'Barbell Bench Press',         // canonical catalogue identity resolution
  label: 'Bench press',                    // optional friendly label
  type: 'actual',                          // 'actual' | 'estimated_1rm'
  weight: 120,                             // actual target load, finite > 0
  reps: 5,                                 // integer >= 1 (actual only)
  unit: 'kg'                               // explicit unit or single canonical normalisation
}]
```

Requirements before activation:
1. Additive migration from v24 in a separately approved schema version; never
   rewrite/drop legacy numeric `state.prGoals` (kept as estimated-1RM targets with
   original semantics and legacy flag/label).
2. Validate finite positive weight, integer reps ≥1, allowed type enum, stable
   unique IDs, bounded list; normalise unit once; resolve canonical exercise
   identity; quarantine/sanitize malformed import entries without deleting valid
   goals.
3. Include in export/encrypted backup/import/merge/restore/Undo/round-trip;
   deterministic ID conflict handling; preserve older v24 backups.
4. Evaluation owner only: actual goals compare observed canonical completed
   working sets in the comparable setup/convention bucket (weight ≥ target and
   reps ≥ target); estimated goals use canonical `buildRecordIndex`/Epley with
   setup/convention isolation. e1RM never satisfies an actual goal; first-ever
   lifts stay baseline. Add scripted goal editor/routes only after registry and
   accessibility review.

### 4.2 Performance indicator preferences — `settings.ui.dashboard.performance`

```js
settings.ui.dashboard.performance = {
  indicators: [
    { id: 'ind-load', kind: 'load', hidden: false },
    { id: 'ind-lift-bench', kind: 'lift', lift: 'Barbell Bench Press', hidden: false },
    { id: 'ind-running', kind: 'running', hidden: false }
  ]
}
```

Requirements before activation:
1. Choose one device-local preference location and register it in settings
   registry/sanitizer/merge; do not let `normalizeUi` silently strip it or
   re-seed a custom list. Defaults derive dynamically from available data (no
   fixed bench/5K slot).
2. Validate allowlisted kinds (`load`, `lift`, `goal`, `running`, `conditioning`,
   `cycling`, `bodyweight`, `recovery`, `consistency`, `motorsport`), stable unique
   IDs, boolean hidden, canonical lift/goal references, bounded list length;
   unknown/future kinds fail closed without crashing; deleted lifts/goals keep
   preference with honest unavailable state or explicit omission.
3. Device-local preference only; include in settings backup/import/merge/restore
   round-trip tests; no training data loss on reset/hide.
4. Optional companion additive preference keys (if owner approves): navigation
   proposal (`five` | `four`) and Today style (`performance` | `athletic` |
   `overview`) + artwork on/off under `settings.ui.dashboard.presentation`,
   validated with defaults and in-memory only until approved. Not required for
   Phase A.2 acceptance; not persisted today.

### 4.3 Review gate for persistence

Any schema/settings change requires separate maintainer approval, migration +
backup/merge/restore/Undo tests, settings registry/privacy/docs updates,
destination/action-intent declarations for any new editor route, and full
production preflight/Android gates. **Phase A.2 does none of this activation.**
