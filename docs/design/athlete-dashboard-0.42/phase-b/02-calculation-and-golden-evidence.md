# Phase B — calculation ownership and golden evidence

## Canonical owners reused

| Metric/question | Owner |
|---|---|
| Activity identity, duration, sRPE load, modality separation, unrated effort | `js/activities/accounting.js`, `js/activities/recordings.js`, `js/activities/manual-activities.js` |
| Structured/ordinary/drop/partial/bodyweight/assisted/banded/timed set totals, working volume/reps/sets | `js/workout/volume-accounting.js`, `js/dashboard/strength-accounting.js` |
| Strength performance, setup/convention comparability, e1RM estimates, PR/record timeline | `js/exercises/load-model.js`, `js/strength/e1rm.js`, `js/strength/pr-index.js`, `js/analytics/exercise-detail.js`, `js/workout/exercise-history.js`, `js/dashboard/strength-model.js` |
| Plan decision/status, adherence, missed/skipped/moved/upcoming | `js/coaching/effective-day.js`, `js/programs/plan-analytics.js`, `js/dashboard/dashboard-model.js` |
| Range/period resolution and previous window | `js/analytics/ranges.js`, `js/analytics/weekly-aggregate.js`, `js/dashboard/analytics-model.js` |
| Readiness, recovery baselines, freshness/confidence, sleep recovery | `js/analytics/readiness.js`, `js/analytics/recovery-baseline.js`, `js/analytics/recovery-overview-model.js` |
| Load ATL/CTL/TSB/ACWR and provider evidence | `js/metrics/hybrid-load.js`, `js/metrics/training-load.js`, `js/brain/load_models.js` |
| Running history, splits, best efforts, endurance, cadence | `js/analytics/running-detail.js`, `js/analytics/best-efforts.js`, `js/analytics/endurance.js`, `js/activities/cadence.js` |
| Bodyweight/entered-only body measurements | `js/metrics/bodyweight.js`, `js/analytics/body-metrics.js` |
| Muscle exposure credits and licensed anatomy owner | `js/analytics/strength-volume-detail.js`, `js/exercises/catalog.js`, `js/analytics/anatomy.js` |
| Garmin/Health Connect physiology (read models only) | existing provider/health owners |

## B.1 strength metric integrity (R1)

`js/dashboard/strength-metrics.js` extracts comparable observed working-set
observations from canonical accounting/canonical-set-view/set-calculator
owners: warm-ups, incomplete rows and partial-side work are excluded;
structured rows contribute only their primary contiguous piece; paired
per-side rows use per-side repetitions; independent sides remain side-specific
(or one equal-side observation when both sides completed identically); entered
load drives observed weight display/comparison while canonical volume/e1RM
owners keep total-load accounting.

`js/dashboard/analytics-model.js` builds one selected-metric model for
Strength (`actual_reps`, `e1rm`, `top_set`, `volume`, `sets`, `reps`,
`sessions`, plus time/distance for non-rep shapes; `metricOptions` and
`selectedMetric`). When an actual rep goal is selected, **Actual observed reps**
leads headline, first comparison, chart series, legend, readout and drilldown;
estimated 1RM remains a separately labelled estimate/panel and never
substitutes or satisfies an actual goal. Actual-goal observations are filtered
to completed comparable working sets at the target rep threshold or above in
the active exercise setup/convention bucket, capped through the selected
through-date (no future evidence), compared in canonical kilograms before
display rounding, and labelled exact vs qualifying (`5 reps · 3+ qualifying`).
Display labels use canonical kg → active lb/kg unit everywhere (goals, hero,
observed rows, comparison, chart/readout); no hardcoded kg leaks. Multiple
actual/estimated goals are all selectable; rep target selection shows
`No N-rep observed set` / `No qualifying N-rep observed performance` with an
honest empty chart when no evidence exists. Load uses TSB, Consistency uses
active days when no plan, and Body uses aligned comparison units.

All nine Analytics areas retain aligned headline, primary comparison, primary
chart series/points and readout/detail metric assertions (no stale e1RM or
cross-metric substitution).

## Required golden results (production tests)

`tests/athlete_dashboard_b_production.test.js` (13 tests) runs directly against
`js/dashboard/` production modules:

- Mixed week 2026-12-21..27: **6 sessions, 315 min, 1,455 sRPE**; F45 45 min at
  RPE 8 = **360** (not 720), edited RPE 7 = **315**, week total **1,410**,
  restored **1,455**; unrated walk/enduro stay `rpe: null`, load 0 (unknown, not
  measured zero); missing F45 RPE gives 3 rated/3 unrated and known load 1,095.
- Structured strength week/golden fixture: **2,502.5 kg volume, 60 reps,
  5 working-set equivalents**; warm-up excluded; structured drop 640 kg; per-side
  dumbbell 400 kg; ordinary ungrouped rows = 6 working-set equivalents with same
  volume/reps; future archived date excluded before its date.
- Actual goals: unrounded **104.96 kg × 5 fails 105 kg** (`pct 99.9`); 105 kg
  passes; **105 kg × 5 satisfies a 230 lb × 5 goal**; 122.5 kg estimated 1RM
  does **not** satisfy a 120 kg × 5 actual goal; future set on 21 Dec excluded
  when evaluated through 20 Dec; legacy `prGoals` stays verbatim/read-only.
- Unknown-load unrated overview shows **Unknown**, never `0 pts`; motorsport
  recorded distance 38 km is separate and running remains 6.0 km; range tests
  cover Monday/Sunday weeks, leap-day 2024-02-29, partial week, previous/next
  anchor and All-time no-previous; model cache invalidates after an edit;
  3-year (1,095-day) synthetic history summarises deterministically under the
  bounded performance assertion.
- Supplied B1 patch tests remain green: `tests/athlete_dashboard_b1.test.js`
  (mixed/read-only, archived structured volume/date, invalid period rejection).
- B.1 R1 suite `tests/athlete_dashboard_b1_strength_integrity.test.js` (11
  tests) locks: 105×5 actual lead vs 92.5×5 previous; exact/qualifying labels;
  122.5 estimated 1RM not satisfying 120×5 actual; 120×5 and 80×30 multiple
  goals; 30-rep no-evidence; 3-rep qualifying display; lb unit conversion;
  historical cutoff; setup/convention isolation; warm-up/partial/structured/
  independent-side extraction; all-nine-area consistency audit.
- B.1 R2/R3 suite `tests/athlete_dashboard_b1_persistence.test.js` (8 tests)
  locks fail-closed restore/merge, explicit empty-goal confirmation, structured
  transfer result/truthful layout feedback, rollback on save false/throw,
  legacy prGoals, split storage and Android mirror round-trip.

## Existing preview/owner goldens retained

The A.1–A.3.1 test suites remain unchanged and green (prototype preview models
share the same canonical owners): mixed week, RPE edit, structured/ordinary
strength arithmetic, goal evidence/historical scope, pound round-trip, 365-day
and 730-day synthetic athlete simulations, training-integrity accounting and
load classification. Phase B does not replace or weaken any threshold or
assertion.

## Rediscovered/fixed production details

- Production model config is read from canonical
  `settings.ui.dashboard.performance.indicators` (legacy synthetic
  `settings.dashboardPerformance` only as fallback).
- Data adapters convert `Date` timestamps to milliseconds for bodyweight models,
  preserving the canonical owner contract.
- Actual rep goal headline leads with observed performance; estimated 1RM stays
  a separate supporting metric, panel and chart over relevant ranges.
- Bounded dependency/revision caches (managed WeakMap revision for live state,
  dependency-scoped signature for detached state, lazy inactive Analytics)
  avoid redundant expensive projections without stale reads (R5).


## Resolved production owner observations (A.1–A.3.1)

| Observation | Production change | Regression evidence |
|---|---|---|
| `accounting.js` completeness divided by 5 while six flags exist | Completeness score now divides by the actual flag count (6), bounded 0–100% | Production owner test: all sessions ≤100%; F45 manual expected flag ratio; existing accounting suites |
| `exercise-detail.js` session e1RM rounded to whole kg vs record index one decimal | Session `e1rm` keeps one-decimal owner precision (`Math.round(e1rm*10)/10`); raw `top.e1rm` remains available for model math | Production owner test (122.5 displayed, raw top kept); existing progress tests aligned to one-decimal owner display |
| Legacy Home inline reads | Next Today uses only the canonical read model; direct classic Home refreshes delegate to the new renderer when the switch is `next`. Classic remains as the preserved rollback surface. | Production browser check #1/#8; classic 99-check suite preserved |
| `running-detail.js` real-clock `isCurrentWeek` | `buildRunningMetricDetail` uses explicit `referenceToday` (no real-clock read); callers in Running views/profile pass the UI reference date; historical selected weeks use their Sunday through-date with current reference | Production owner test compares live/completed labels from injected reference dates; running view/detail suites |
| Module-global week start | Production boot and `week-start` changes synchronize `setCalendarWeekStart`; dashboard projections pass explicit `weekStartDay` from state to range/grouping owners | Production range boundary test (Monday vs Sunday complete weeks); existing week-start tests |
| `hybrid-load.js` mixed overall high-intensity summary | Conditioning/Motorsport projections filter canonical sessions by modality at call sites so motorised physiology never enters conditioning zone minutes | Existing hybrid-load/training-integrity goldens; production mixed-week/motorsport test |
| `load-calcs.js` real-clock `todayKey` | `computeLoadAnalytics` accepts injected `throughDate`/`tz` and forwards them to timeline/baseline/recompute owners | Production owner test shows through-date changes ATL deterministically; existing load current-week/baseline suites |

## B.1 R2/R3 persistence and rollback evidence

- `importAdditivePayload` / `importDashboardTransfer` validate contract,
  schema, goals array, each goal's exercise/type/load/reps/units, layout shape
  and values before mutation. Malformed/quarantined target data fails closed
  with structured reasons; a restore with empty goals requires
  `confirmClearGoals:true` when local goals would be removed; future versions
  and invalid layouts are rejected while preserving unrelated local state.
- `applyDashboardTransfer` changes only additive goal/preference fields and
  never overwrites unrelated UI settings; `commitDashboardTransfer` snapshots
  the additive state before save, calls the supplied save, and restores both
  in-memory and persisted bytes on `false`/throw, reporting
  `rollbackPerformed`/`saveFailed` explicitly. Goals-only payloads with layout
  opt-in report `layout-not-in-payload` / preserved layout truthfully.
- General backup/export strips device-local layout and map consent; imports
  without additive goals keep local goals; explicit reserved IDs, malformed
  rows, legacy prGoals and device-local preferences remain separated (see
  [`01-architecture-and-persistence.md`](01-architecture-and-persistence.md)).
