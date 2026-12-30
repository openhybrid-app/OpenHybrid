# Phase A.3 — R1/R2 calculations, canonical owners and previous-period series

All preview values are composed read-only from the canonical 0.41.2 owners over
synthetic fixtures. No production formula, storage or schema was changed.

## 1. R1 — Strength analytics canonical accounting

### Problem removed

The earlier preview composed Strength analytics partly from `buildRangeSummary`
(whole-kg rounded display value) and per-session display-rounded detail volume,
and could drift from the canonical strength accounting for structured sets,
independent sides, bodyweight/assisted/banded/timed/distance work, warm-ups,
setup/convention buckets and unit conversion.

### Single owner path now used

- New preview view aggregate
  [`prototype/athlete-dashboard-0.42-a2/strength-accounting.js`](../../../../prototype/athlete-dashboard-0.42-a2/strength-accounting.js)
  contains **no weight × reps arithmetic**. It only sums
  `accountStrengthSets` (`js/workout/volume-accounting.js`) and counts working
  repetitions with `setCompletedReps` (`js/set-utils.js`) / `accountStrengthSet`
  eligibility.
- **Strength area** (`analytics-model.js`):
  - selected lift history, comparable setup/convention cohort, eligibility and
    session rows come from `buildExerciseDetailModel`
    (`js/analytics/exercise-detail.js`);
  - per-session working volume/sets/reps come from the raw canonical
    `workingSets` through `strengthSetsTotals` (full kg precision in the
    canonical unit, converted only for `lbs` display via `fromCanonicalWeight`);
  - estimated 1RM is the canonical raw Epley estimate from the detail owner
    (not a tested max); first-ever lifts stay baseline; PR timeline/actual bests
    come from `buildRecordIndex` / `buildSetRecords`;
  - current/previous bucket points, volume chart, table rows, drilldown rows and
    muscle map all read those same canonical session/accounting rows;
  - muscle exposure still comes from `buildWeeklyStrengthVolumeDetail` +
    catalogue classification (`buildMuscleLoadModel`/credits); its volume/set
    credits exclude warm-ups and partial sides.
- **Overview/dashboard totals** (`analytics-model.js` + preview
  `dashboard-model.js`):
  - a `strengthRangeTotals(index, range)` projection sums canonical slot
    accounting over the same dated slots as range-summary;
  - Overview "External volume", summary string, volume comparisons and Today
    strength-volume indicators use the full-precision canonical sum instead of
    range-summary's whole-kg display rounding.
- **Why this matters:** `buildRangeSummary` intentionally rounds whole kg for
  its own display contract (`Math.round(volumeKg)`). Reusing that rounded number
  in another aggregate turned `2,502.5 kg` into `2,503 kg`. A.3 keeps the
  canonical owner for every display consumer without editing production.

### Regressions (R1)

`tests/athlete_dashboard_a3_corrections.test.js` + golden preview scenario:

| Case | Expected / verified |
|---|---|
| Dumbbell Bench Press 20 kg × 10 per side | **400 kg**, 1 working set, 10 reps |
| Dumbbell One Arm Lunge structured drop, segments 20×10 + 15×8, no parent w/r | **640 kg**, 36 reps, 1 working-set equivalent |
| Ordinary ungrouped drop rows (same two segments as rows) | **640 kg**, 36 reps, 2 working sets; total 2,502.5 kg / 60 reps / 6 sets |
| Barbell Back Squat 112.5 × 5 | **562.5 kg** (not 563 kg), 1 set, 5 reps |
| Bench working 100×5 + 100×4 plus warm-up 60×8 | 900 kg / 2 sets / 9 reps; warm-up excluded (480 kg warm-up volume preserved separately by accounting) |
| Golden week total (structured) | **2,502.5 kg / 60 reps / 5 working sets**; Overview "External volume 2,502.5 kg" |
| Partial independent side (one side complete) | 0 working sets / 0 working volume / 0 reps / 0 muscle credits; partial volume preserved separately by accounting (320 kg fixture) and never inflates analytics |
| Timed hold (Plank 45 s) | primary "Longest hold 45 s", 1 working set, 0 kg tonnage, no invented volume |
| Distance carry (40 m) | primary "Longest carry / distance 40 m", 1 set, 0 kg tonnage |
| Assisted/banded/bodyweight reps (6/10/12) | primary "Top set reps", reps counted, 1 set each, **0 kg** never fabricated |
| Warm-up-only lift | not offered as eligible exercise option |
| Equipment setups (Home dumbbells active; Gym and mixed session present) | Only active Home bucket counted (320 kg / 1 set), setup label shown, mixed session and other setup excluded; archiving Home promotes remaining active setup and only counts that bucket (480 kg) |
| Mixed calculation conventions (stamped current + unstamped legacy) | Latest active convention only (legacy 90×5 = 450 kg / 1 set / 5 reps); older stamped 100×5 row never merged into comparison |
| Unit conversion (kg → lbs) | Canonical kg accounting unchanged (400 kg); Strength display converts to ~881.85 lbs (shown 881.8 lbs), e1RM ~117.6 lbs, latest top set 44.1 lbs × 10; Overview keeps canonical kg total |
| Read-only | State snapshot unchanged before/after analytics composition; zero storage/IndexedDB writes in browser check |

Golden reproduction fixture: `scenario=golden` in
`prototype/athlete-dashboard-0.42-a2/fixtures.js` (`Golden strength reproduction`,
week of 2026-12-21) — added additively to the synthetic scenario list.

## 2. R2 — genuine previous-period chart series

### Model behaviour

Every Analytics area chart now carries a real `chart.previous` series built from
actual previous-period data:

- `alignedPreviousBuckets(range, previous, buckets)` maps each current bucket to
  its equal-length previous bucket using day offsets, with exact
  `startISO`/`endISO`, dead `null` gaps and honest boundary clamping.
- Previous points are computed from the previous period's canonical rows
  (sessions, activities, runs, wellness/body/plan weeks, full load timeline),
  not from a scaled/estimated copy of the current series.
- Exact previous period range metadata (`label`, `startISO`, `endISO`, point
  labels/full labels/dates) is attached to each chart.
- `makeComparison` keeps absolute change; percentage is shown only against a
  positive baseline (signed TSB with a negative baseline shows absolute
  load-point change instead of a misleading signed-denominator percentage).
- Activity-time previous buckets with no recorded sessions are `null` gaps, not
  fabricated zero lines (Overview, Conditioning, Motorsport, Running); missing
  body/recovery/plan buckets stay `null`; Load with no prior rated history stays
  `null`/`hasData:false`. Range `all` has no previous period (`chart.previous:
  null`); partial custom periods are labelled and still have an equal-length
  previous window.

### Verified across all nine areas and ranges

`tests/athlete_dashboard_a3_corrections.test.js` verifies:

- all nine areas (`Overview, Strength, Load, Conditioning, Running, Recovery,
  Body, Motorsport, Consistency`) across `12w`, `4w`, `30d` and custom ranges:
  previous metadata matches the resolved previous range, points align by
  relative day offset/span, and dates stay inside the previous range;
- previous series values (and secondary series) for every area/range equal an
  independent model built directly over the previous window;
- `all` has no previous series; empty/partial fixtures keep previous points as
  gaps (`previous.hasData === false`) rather than zero-filled lines;
- partial custom periods (e.g. 2026-12-21..24) are labelled partial and aligned
  to 2026-12-17..20.

### Load historical snapshots from the full-history owner

- Load area computes the current and previous end snapshots with
  `recomputeLoadMetrics` through each range end (full recorded load history),
  and iterates the same daily timeline from first recorded load for every
  bucket; range selection never resets accumulated load.
- `chartVerification.previousCanonicalEnd` (ATL/CTL/TSB) and
  `previousSeriesEnd` are asserted for `7d, 30d, 3m, 1y, 4w, 8w, 12w, 26w, 52w`
  and custom ranges against the owner snapshot at `previous.endISO`.
- 12-week example: previous end ATL **317.9**, CTL **255.81**, TSB **−62.09**
  (no "No previous period" defect); current end ATL 132.5, CTL 201.61,
  TSB +69.1; the same date bucket has identical ATL/CTL/TSB across 4w and 12w
  models; a 12w previous bucket equals a direct small-window model snapshot.
- All-values table carries current series columns + previous active metric +
  change; compare toggle hides/restores the dashed previous series and readout
  comparison; readout shows exact current/previous dates, values, delta and
  optional percentage. Verified in the A.3 browser check for every area.
