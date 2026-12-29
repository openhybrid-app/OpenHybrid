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
- Bounded content-fingerprinted caches avoid redundant expensive projections
  without stale reads.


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
