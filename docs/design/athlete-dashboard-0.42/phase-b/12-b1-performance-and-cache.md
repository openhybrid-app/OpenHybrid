# Phase B.1 — R5 dependency/revision caching and performance evidence

## What was wrong

The original production cache key in `js/dashboard/athlete-model.js` called
`JSON.stringify(appState)` for every Today/Analytics projection, including
inactive areas and huge unrelated fields (GPS tracks/streams, photos, share
presets, plan revision snapshots). Repeated UI interactions and cache hits
therefore still serialised multi-megabyte state, and selecting one Analytics
area lazily built other areas/context.

## Implemented design (R5)

- **Managed live state (`js/dashboard/cache-keys.js`)**: a `WeakMap` maps the
  live `appState` object to a monotonic revision token. Central state paths
  (`adoptState`, load/write/schedule/boot hydration) call
  `markDashboardStateChanged(state)` synchronously, so any persisted mutation
  invalidates in O(1) without traversing state. Cache hits on unchanged live
  state perform no serialisation. Detached test/preview/restored objects use a
  deterministic dependency-scoped signature with a fast two-accumulator hash;
  heavy GPS/route/stream/photo/share/revision/avatar fields are skipped.
- **Bounded caches**: base Today entries capped at 2; Analytics entries capped
  at 4; oldest entry evicted. `dashboardCacheStats()` exposes bounded counts for
  tests and diagnostics.
- **Lazy inactive evaluation**: `analytics.areas` members are lazy getters so
  only the selected area (and explicitly requested overview context) evaluate;
  `buildProductionToday` uses `todayOnly` and
  `buildProductionAnalytics` uses `analyticsOnly`. Today enrichment is cached
  per base model with a WeakMap (`strengthBriefContext`/activity context) so
  hover/selection/range interactions do not recompute briefing evidence.
- **Correctness**: every mutation path (goal add/remove, activity
  reclassification, recording import, restore/adopt, split storage, Android
  mirror, unit/theme preference, week start) changes the managed revision or
  dependency signature and produces fresh output; returned models remain
  read-only by convention.

`tests/athlete_dashboard_b1_performance_cache.test.js` locks:
1. managed-state revision invalidation after writes/adopt and cached repeat
   without reserialising state;
2. detached-state dependency signature ignores huge GPS/stream/photo fields but
   changes when dashboard inputs change;
3. lazy Analytics areas do not evaluate inactive areas; only-area adapters do
   not build Today;
4. bounded cache entries + `dashboardCacheStats()` + Today enrichment reuse.

## Benchmark (before vs after)

Same script `scripts/athlete-dashboard-042-b1-performance.mjs`, Node v22.23.5,
macOS arm64, synthetic fixtures only. Before = reviewed pre-B.1 checkout measured in an isolated temporary worktree; after = current tree
[`performance-b1.json`](performance-b1.json). Lower is better; `0` displayed in
JSON means below timing precision (<0.01 ms). This is a relative engineering
measurement, not a device performance guarantee.

| Dataset (synthetic) | Metric | Before (ms) | After (ms) | Change |
|---|---|---:|---:|---:|
| 10 years history (658 weeks, 2.23 MB) | initial Today/Analytics load | 2101.85 | 1103.76 | **−47.5%** |
| 10 years history | cached repeat | 33.59 | <0.01 | **~instant** |
| 10 years history | Analytics area switch | 918.36 | 566.11 | **−38.4%** |
| 10 years history | range switch | 980.42 | 623.22 | **−36.4%** |
| 10 years history | backup restore/adopt | 2086.01 | 444.50 | **−78.7%** |
| Large GPS tracks (14.56 MB state) | initial load | 373.62 | 123.73 | **−66.9%** |
| Large GPS tracks | cached repeat / chart point | 160.35 | <0.01 | **~instant** |
| Large GPS tracks | Analytics area switch | 255.37 | 67.72 | **−73.5%** |
| Large GPS tracks | restore/adopt | 374.46 | 49.65 | **−86.7%** |
| Large strength (592 weeks) | initial load | 1237.14 | 714.81 | **−42.2%** |
| Large strength | cached repeat | 19.34 | <0.01 | **~instant** |
| Garmin/FIT recordings (24 recordings) | initial load | 225.85 | 123.63 | **−45.3%** |
| 1 year history | initial load | 231.71 | 129.35 | **−44.2%** |
| 90 days history | initial load | 208.60 | 115.96 | **−44.4%** |

Full ten-dataset raw timings and heap/cache stats are in
[`performance-b1.json`](performance-b1.json). Cache memory is bounded to 2 base
+ 4 analytics entries; the heap delta in the benchmark includes JIT/fixture
allocation variance and is not a leak claim.

## Invalidation matrix

| Change path | Token path | Verified by |
|---|---|---|
| Goal add/edit/remove; indicator/card prefs; experience/theme/unit/week-start | `saveStateToLocalStorage`/central write hook → `markDashboardStateChanged` | cache-key test; B1 persistence/strength tests; browser personalisation tests |
| Activity edit/reclassification; recording import; manual activity | central state write/adopt hook | cache-key test; benchmark reclassify/import |
| Restore backup / split storage / Android mirror / rollback | `adoptState`/hydration hook + restored object marked | B1 persistence tests; benchmark restore/adopt |
| Detached fixture clone mutation (tests/preview) | dependency scoped signature (skips heavy unrelated fields) | cache-key test; benchmark synthetic fixtures |
| Today hover/selection/indicator open | same base model + Today enrichment WeakMap | cache-key test |
| Analytics area/range/exercise/point interaction | bounded options cache keyed by state token + options | cache-key test; PB/BR browser interactions |
