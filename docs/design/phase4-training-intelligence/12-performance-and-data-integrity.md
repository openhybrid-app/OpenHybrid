# 12 — Performance and data integrity assessment

## 12.1 Startup and Phase 3 cost

**Plausible contributor (not proven causation):** Phase 3's own workflow evidence
reports app startup medians rising from the 0.37.1 baseline (518–698 ms range)
to 0.38.0 (650–865 ms), with isolated journey deltas of +26 to +130 ms while
click/input counts stayed identical (`docs/design/phase3-adaptive-planning.md`
§9.2). The static startup import closure grew over the same release
([`evidence/import-closure-0.37.1-vs-0.38.0.txt`](evidence/import-closure-0.37.1-vs-0.38.0.txt)):

- `js/app.js` closure: **487 → 501 modules (+14), 10,029 → 10,351 KB (+322 KB)**.
- `js/workout.js` closure: **219 → 226 (+7), +176 KB**.
- 14 new modules — the Phase 3 sheets + adaptive scheduling, quick builder,
  return, time adaptation, change retention, substitution engine, environment
  sheet, feature sheet — are reachable from static imports in `app.js`.
  `index.html` adds render-blocking `css/adaptive.css` (19 KB). Precache grew
  531→546 entries.

Static import growth is **consistent with** the measured startup increase and
establishes a plausible mechanism (more modules fetched/parsed/evaluated, plus
render-blocking CSS), but it **does not by itself establish causation**. The
Phase 3 measurements were single-machine, sequential, unchanged-workflow
comparisons; machine noise, code-size changes in existing modules, CPU
contention and cache/update conditions are alternative contributors. Because
the app has no bundler, these are separate module fetches/parses (precached, but
still evaluated); that remains a reasonable hypothesis to test, not a proven
cause.

**Controlled measurement required before claiming an effect (4G):**

1. Use the same machine, same browser/Chromium build, same synthetic fixture
   and pinned clock for both A (0.38.0) and B (0.38.0 + lazy-load change only).
2. Make B differ only in loading strategy: no data, copy, CSS or feature change;
   regenerate `sw.js`/build-id for both staged trees.
3. Run alternating A/B or randomised order, ≥7 repetitions per side, report
   median and p90 plus raw runs; discard cold browser cache appropriately or
   control it explicitly for first-load vs warm-precache scenarios.
4. Measure separate phases: first contentful paint, app boot ready (expected:
   bootstrap complete), Home first render, workout open, heavy-history Home and
   offline reload. Record the exact instrumentation points.
5. Keep the existing `npm run perf:baseline` assertions (FCP budget, DOM
   boundedness, offline) green; treat wall-clock deltas as reported evidence
   unless the improvement exceeds run-to-run noise.
6. Only claim lazy loading recovered startup if B improves beyond A's measured
   variance while all functional/offline checks pass. If the effect is not
   measurable, keep the change only if it is neutral and simpler than the
   alternative, or revert it.

**Recommendation (4G; no speculative lazy-loading in 4B):**

1. Replace top-level static sheet imports in `app.js` with dynamic `import()`
   inside the action handler (or one small lazy sheet loader). The pure models
   still load when a sheet opens; no new permissions/network.
2. Keep `workout.js` imports lean: move `finish-retention-ui` and heavy
   time-adaptation/return helpers behind lazy loads or import only on Finish.
3. Verify with the controlled A/B above and the existing startup workflow
   measurement; target: recover the Phase 3 startup increase on the same
   machine, no regression in offline precache/update.
4. Do not add any new always-loaded UI dependency in 4B–4F; reuse existing
   tokens/styles and lazy-load optional panels.

## 12.2 Home rendering cost and duplicate calculations

Current re-computation paths observed:

- Home computes `computeDashboardModel` once per `renderHome` — good — and
  passes it to card/insight/evidence. It also computes `buildHomeHybrid`,
  `renderHomePerformanceMetrics`, `renderHomeWeek`, `buildHomeFallbackInsight`
  and `buildHomeVolumeGuide`, each invoking their own aggregators; several call
  `indexSlotsByDate(state)` independently.
- `computeDashboardModel` calls `buildReadinessSnapshot`, which scans health
  histories and computes `buildRecoveryEvidence`; `recovery-context` calls
  `buildReadinessSnapshot` again inside logger renders (`workout.js:1524`) and
  `strength-insight` (`:325`) and `stall-list` (`:30`). On a cockpit render this
  can run readiness/risk multiple times for the same state.
- `renderWorkout` → `updateCockpitCoaching` calls `computeDashboardModel` again
  even when Home just computed it; analytics calls it again in
  `renderAnalytics`; monthly report calls it twice
  (`monthly-report.js:123, 166`); `projectScore` calls `computeHybridScore`
  twice (current + projected).
- `indexSlotsByDate` is rebuilt inside dashboard model, hybrid balance,
  weekly review, analytics views and other composers. It is pure and O(weeks ×
  days), cheap for normal histories but grows with heavy history.
- `monthly-report`/`weekly-review` are pure and only run on their screens;
  okay to optimize lazily.

**Caching opportunities:**

- Per-render `DerivedContext` (effective day, readiness snapshot, risk,
  dashboard model, index) passed down; never recompute the same owner twice in
  one render.
- Optional memoization of `indexSlotsByDate(state)`/`buildReadinessSnapshot`
  keyed by a cheap state revision signature (similar to
  `loadMetricsSignature`) while keeping pure functions available for tests.
- Avoid building heavy monthly/block reports on Home; existing lazy screens
  are appropriate.
- Keep `loadMetrics` memo: already implemented (`loadMetricsSignature` skips
  full timeline recompute on keystroke saves) — preserve and extend principle.

## 12.3 Heavy-history performance

- Stored weeks can include many archived/imported weeks; every dated reader
  uses `indexSlotsByDate` across all weeks. Home active-view DOM is bounded
  (Phase 3 perf evidence: 0.17× node growth offline heavy history); data cost
  is the scan, not DOM.
- `dailyLoadBreakdownTimeline` iterates all slots + manual activities once per
  save when signature changes; fine, but repeated boot/recompute should be
  limited to actual load-affecting edits.
- `verifyWeekStorageSchema` scaffolds current week on boot/save; confirm it does
  not cause unnecessary writes by only saving when mutations are detected.
  Existing split-storage/compact snapshot and coalesced `scheduleLocalSave`
  (400 ms) already reduce localStorage churn.
- `recordDailyScore` is idempotent per day and only writes when score/readiness
  changed — good. `reconcileStreakFreezes` writes only when changed. Avoid new
  derived persistence in 4B–4D (the verdict is recomputed, not stored).

## 12.4 Unnecessary state writes and determinism

- **Writes:** only explicit user actions + derived score/streak-freeze
  bookkeeping write. New dismissal (4B/4F) and goal/event fields must write
  only on explicit user action and support Undo/clear.
- **Reproducibility:** `computeDashboardModel` currently calls `todayKey()`
  internally for readiness/recommendation (`dashboard-model.js:108,127`) even
  when `opts.today` is supplied; several modules default to `new Date()` when
  no date is injected. Tests pin the clock for some fixtures. For deterministic
  verdicts and easier regression, thread an explicit `todayISO` through the
  EffectiveDay/Disposition API and keep clock injection at the edge; never call
  `Date.now()` inside pure evaluators.
- **Stable ordering:** reason lists/signals sorted deterministically; use
  stable tie-breakers (code alphabetical) so golden snapshots do not flap.

## 12.5 Offline, backup, schema and demo isolation

- **Schema:** no migration required for 4B–4D derived-only work; baseline stays
  **v23**. Any persisted addition in 4E/4F (event dates, goals, dismissal) must
  be additive, validated/sanitized on import, preserved in backup/restore and
  export, with defaults for older backups and demo fixtures. Do not bump schema
  unless actually required; if bumped, follow `docs/versioning.md` and update
  restore tests.
- **Backup/restore:** existing `import-validate.js`/`import-merge.js` normalize
  unknown/invalid fields; new fields need round-trip + legacy-backup tests and
  no silent destructive merge of user goals. Restore flows keep confirmation,
  backup and honest failure states.
- **Demo isolation:** new persisted fields must be included in demo dataset/
  reset and never leak to real storage; existing demo isolation checks enforce
  storage namespace isolation.
- **Offline / PWA:** no new network requests or runtime dependencies. Lazy
  imports must be included in the allowlisted precache by `npm run
  precache:gen`; verify offline open/sheet-opening after precache update and
  card/demo update (`build-id:gen`). Do not hand-edit `sw.js`.
- **Android:** no new permissions, native changes or storage model; if new UI
  reaches WebView, verify 44px/320/200% and Back behavior; AOT/JS size impact
  from lazy chunks is favourable.

## 12.6 Recommendation reproducibility and test strategy

- Golden fixtures: serialized `EffectiveDay` + `DayDisposition` + `Recommendation`
  for each scenario family (normal, deload, rest, moved, skipped, adapted,
  return, blocked by baseline, high fatigue, insufficient data). Assert stable
  JSON and explicit copy.
- Property tests: no `push` copy outside allowed modes; `baseline building`
  always suppresses load advice; skipped/moved-away never produce training
  mission; deload always yields hold policy.
- Performance tests: extend `scripts/performance-baseline.mjs` or add a small
  import-closure/startup check to prevent re-introducing eager sheet imports;
  measure heavy-history dashboard render time on same machine (reported, not
  flaky absolute assertion).
- Pure-model tests for every new function; browser checks for visual/accessibility
  and offline.

## 12.7 Data integrity findings already good (preserve)

- Completed sets are immutable; adaptation/restore preserves completed work;
  schedule/progression actions do not rewrite history or advance progression.
- Set validation rejects malformed/conflicting loads/effort; setup and
  environment stamps are additive; legacy unstamped rows remain compatible.
- Import/export/backup normalization strips invalid unknown fields rather than
  crashing; demo isolated; no external fetch/telemetry.
- `state.loadMetrics` is derived and recomputable on boot; never a source of
  truth.
