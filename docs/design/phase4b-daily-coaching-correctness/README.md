# Phase 4B — Daily coaching correctness (0.38.2 / versionCode 1658)

**Status:** implemented on `opencode/phase4b-daily-coaching-correctness`,
merged through protected `main` as `ce839593081e142caa8b483bb8f4078f15c9e020`
(PR #25), and **delivered in the 0.39.0 public beta** together with Studio 2.0
(final release commit `3b16fe763897f6e899492e2533acfb58cc3ad2e6`, tag `v0.39.0`;
production Worker `006386f0-1587-456f-b5a5-b0ecc0a6522b`).
No intermediate 0.38.2 release was published. The candidate work ran on schema
**v23** (no storage migration, no new persisted fields, no new network/account/
permission or dependency) with explicit `versionCode` **1658**; the released
0.39.0 bundle carries explicit `versionCode` **1659** and reuses the same pure
effective-day/day-disposition code. The signed Garmin-enabled Android 0.39.0
candidate was built locally with the project signing identity and verified;
physical-device acceptance remains deferred and is not claimed.

## 1. Outcome

A single pure, deterministic, read-only resolver (`resolveEffectiveDay`) now
answers "which sessions/activities actually exist on this calendar date?" and
a single `resolveDayDisposition` decision (extended existing
`js/brain/day-verdict.js`) answers "what should today be?". Every daily
surface consumes that decision instead of re-deriving precedence from a
weekday template or a single day boolean.

The 4A defects in scope are closed with permanent regression tests:
baseline bypass (A1/D-01), deload/high-readiness push contradictions
(B1/B2/D-02/D-03/D-17), zero shared-verdict consumers (C1/D-04), moved-away and
skipped Home/coaching contradictions (E1/E2/D-07/D-08), fragmented deload truth
(E5/E5b/D-10/D-14), retained week-override contradictions and weekly-review
adherence (E6/E7/D-11/D-13/D-18), and one-off/adapted/return context
(D-12). Additional shared-resolver edge cases found while implementing —
cross-week moved-in sessions, hybrid component split, Train entry and week-strip
agreement, and missed-workout notifications after skips/moves/overrides — were
fixed without UI redesign or schema change.

## 2. Ownership and architecture changes

| Owner | Change | Reuses / does not own |
|---|---|---|
| `js/coaching/effective-day.js` (new) | Pure calendar-day resolution: programme week from activation/state anchor (`programWeekStartISO` logic), effective blueprint (`dayBlueprintForWeek`), stamped moves/skips/rotation, cross-week move targets, one-offs, carryover, hybrid component split, manual/activity history, adapted/return/deload metadata, deterministic ordering and `selectFocusSession`. | Reads existing owners; never writes state/history/schedule/programme. Completion remains `workout/completion-policy.js`; schedule facts remain `schedule/week.js`/`schedule/adaptive.js`; phase truth remains `programs/phase.js`. |
| `js/brain/day-verdict.js` | `resolveDayDisposition` composes effective items → focus/next action → programme context → coaching constraints → mode/advice/progression policy. Layered precedence: historical/future → active/carryover one-off/in-progress → rest/moved/skipped → deload → ease-back → recover → baseline-building → train/done. Legacy `dayVerdict` wrapper preserved for pure callers; `isProgramDeloadWeek` canonical. `applyPresentationSuppression` is a pure Layer-5 filter (date+signature; no storage). | Does not own readiness/risk scores, completion, phase or session identity. |
| `js/brain/recommendations.js` | Baseline guard uses `hasLoad` only (recent RPEs remain context, never load evidence); accepts `effectiveDay`/disposition and returns the same decision shape with disposition fields; legacy direct path preserved; removed push/PR copy. | Readiness/load baseline owners unchanged. |
| `js/home/dashboard-model.js` | Resolves/receives `effectiveDay`, computes risk once with programme context, computes disposition/recommendation from it, exposes `disposition`/`effectiveDay`/`risk`; `todayISO` threaded through readiness/streak/calendar calculations. | Still one model pass per Home render; calculation owners unchanged. |
| `js/home/today-card.js` | Effective-day card path for planned/in-progress/carryover/completed/rest/skipped/moved-away/overridden/deload/adapted/return; preview uses effective week blueprint. Legacy path retained without `effectiveDay`. | Card renderer/tokens unchanged. |
| `js/brain/morning-briefing.js`, `js/brain/coach-qa.js`, `js/analytics/scoring/readiness-scoring.js` | Consume disposition/effective day; no push/primed/PR/high-intensity action copy for deload/rest/skipped/moved/done/in-progress/one-off/ease-back/recover/baseline; readiness text describes recovery/evidence only; normal QA answer reuses disposition advice. | Readiness score inputs/thresholds unchanged. |
| `js/home.js`, `js/home/week-strip.js`, `js/train/train-landing.js`, `js/app.js`, `js/workout.js` | Home, rail, Train landing/entry validation and cockpit status resolve the effective day; start/open guards reject overridden-rest/skipped/moved-away/run-only base template entries; preview/duration use effective week. | No new navigation destination, card, palette or layout. |
| `js/notifications.js`, `js/notifications/reminder-plan.js` | Morning reminder decision/body and upcoming alarm dates use effective day (including overrides/rotation); missed-workout notification uses effective yesterday (no penalty for skipped/moved/overridden-rest). | Reminder budget/alarm owners unchanged. |
| `js/brain/weekly-review.js` | Planned-day adherence resolves each date through EffectiveDay (week overrides, moves, skips, rotation) and uses the combined parent blueprint for hybrid days. | Historical weeks remain observational; existing calendar aggregation owners unchanged. |
| `js/home/strength-insight.js` | Missed/return/effort scan resolves each date through EffectiveDay; effective blueprint for planned lifts/targets; Home suppresses competing insight on rest/done/historical/active/one-off; canonical deload. | No new action categories; existing links/routes preserved. |
| Deload consolidation: `js/programs/phase.js` + `schema.js`, `programs/progression.js`, `engine.js`, `workout/adaptive-progression.js`, `analytics/stall-list.js`, `brain/hybrid-score/config.js`/`hybrid-score.js`, `brain/risk.js`, `workout/recovery-context.js`, `analytics/block-review.js`, `analytics/lighter-week.js` | `resolveProgramPhase`/`isDeloadLabel` is the single phase truth: label, `deload:true`, applied `state.deloadApplied`, custom classifier; conditional `Deload if…` never triggers. Progression slots/diagnostics/adaptive evaluator hold; `plannedDeload` wired; stall/insight/Hybrid Score/risk copy agree; risk no longer asks for a deload during an already-planned/applied deload. | Prescribed deload workouts still train; no automatic load progression/reduction added. |
| `js/workout/session-preview.js`, `js/workout/session-duration.js` | Optional effective week number so previews/targets read retained week overrides. | Existing preview/duration logic otherwise unchanged. |

## 3. Defect closure matrix

| Defect / evidence | Status | Closure proof |
|---|---|---|
| **D-01 / A1** baseline bypass (RPEs turned unknown load into Detraining/ramp-up) | **Closed** | `tests/coaching_disposition.test.js` matrix: insufficient statuses `no-history`, `first-session`, `early-weeks`, `sparse-history`, `returning` × 0/1/2/6 recent RPE entries; legacy rec and full surfaces stay neutral baseline-building, no forbidden copy. `tests/load_baseline.test.js` preserved. |
| **D-02 / B1** deload + strong readiness push mission | **Closed** | `tests/coaching_disposition.test.js`, `tests/deload_consistency.test.js`: planned/flagged/applied deload + high readiness → mode `deload`, mission "keep it light", no push/primed/PR/high-intensity in rec/card/briefing/QA. |
| **D-03 / B2** coach answer ignores deload/day context | **Closed** | Shared disposition in `answerCoachQuestion('train-today')`; tests cover deload, rest, skipped, moved, done, in-progress, one-off, ease-back, recover, baseline and normal modes. |
| **D-04 / C1** `dayVerdict` unused; surfaces re-derive | **Closed** | Effective-day/disposition imports and consumers verified in `tests/phase4b_regressions.test.js` and `tests/coaching_disposition.test.js`; `computeDashboardModel`, card, briefing, QA, notifications, cockpit, Train, weekly review, strength insight and week strip all consume the path. |
| **D-07 / E1** moved-away day still coached as training | **Closed** | `tests/effective_day.test.js` + `tests/effective_day_phase3.test.js`: source rest/moved-away note across rec/card/briefing/QA/reminder/Train/week strip; destination moved-in planned (including cross-week Sunday→Monday) with title/preview/reminder. |
| **D-08 / E2** skipped day still ready; skipped at penalty | **Closed** | `tests/effective_day_phase3.test.js`: skipped → rest/not-missed copy, not ready, reminder silent; restore skip returns planned; weekly review excludes skipped day. |
| **D-10 / E5 / E5b** fragmented deload truth | **Closed** | `tests/deload_consistency.test.js`: label/flag/non-leading label/flag-only/applied deload all recognized; conditional rule not recognized; engine diagnostics + next slot hold; adaptive evaluator `plannedDeload` holds; stall list suppressed; strength insight deload priority; Hybrid Score/config, block/lighter-week, risk copy agree; deload workout still a ready planned session. |
| **D-11 / E6** retained week override ignored | **Closed** | `tests/effective_day.test.js`, `tests/effective_day_phase3.test.js`: rest/changed-title/lifts override authoritative across rec/card/briefing/QA/preview/Train/week strip; other weeks inherit base; Home insight suppressed on rest. |
| **D-12** one-off/adapted/return invisible to daily context | **Closed** | Effective-day items/flags carry one-off, adapted (`time`), return adjustments; disposition exposes `flags.isAdapted`/`isReturnAdjusted`, policies `hold-adapted`/`hold-return` (deload still wins) and copy; hybrid split keeps completed/remaining components; active one-off/carryover owns focus. Tests in `tests/effective_day.test.js`, `effective_day_phase3.test.js`, `coaching_disposition.test.js`. |
| **D-13 / E7** weekly review adherence ignored overrides | **Closed** | `tests/effective_day_phase3.test.js` (skipped excluded, moved-in counted, 1/2=50%; override rest excluded → 1/1=100%) and updated weekly-review/phase4B regressions. |
| **D-14** strength insight label-only deload/context | **Closed (4B share)** | Canonical phase deload guard + EffectiveDay date scanning; tests in `tests/deload_consistency.test.js`, `tests/home_strength_insight.test.js` preserved. Threshold unification remains 4C (D-15). |
| **D-17** readiness score text commands PR/high-intensity | **Closed** | `tests/readiness_scoring.test.js`, `tests/coaching_disposition.test.js`: all bands/confidences contain no push/PR/time-trial/high-intensity action; high readiness is a recovery read only; single-signal stays low confidence. |
| **D-18** recommendation/briefing base-day title/kind | **Closed** | Effective-day blueprint drives card/briefing/QA/entry previews; tests in `effective_day`/`effective_day_phase3`. |
| **D-15** return thresholds mismatch | **Deferred to 4C** | Out of 4B scope (progression parity); existing return tests preserved and adapted session still holds honestly (E3). |
| **D-05/D-06/D-16** Garmin sleep source, signal-group risk cap, Hybrid Score dated/load basis | **Deferred to 4D** | Out of 4B scope; Garmin/health tests preserved. Risk copy already respects planned/applied deload and no duplicate deload demand. |
| **D-09 / E4** environment comparability in progression/recap/insights | **Deferred to 4C** | Out of 4B scope; 4A fixture remains for 4C; no regression. |
| **R-06** `computeDashboardModel` clock determinism | **Improved** | `todayISO` threaded through readiness, streak, calendar week and effective day; new tests use deterministic dates/clock. |
| **Dismissal storage** | **Design-only in 4B** | Pure `applyPresentationSuppression` after computation; same date+signature suppresses presentation copy only, changed date/signature returns, decision/progression/flags/session unchanged, no state mutation or persistence. |

## 4. Regression tests added/converted

New permanent suites:

- `tests/coaching_disposition.test.js` — A1 baseline matrix, precedence
  matrix across done/in-progress/rest/moved-away/skipped/deload/ease-back/
  recover/train, one-off focus, B1/B2 no-push, D-17 readiness copy, C1
  consumer wiring, dismissal presentation-only, historical/future.
- `tests/effective_day.test.js` — base/override/move/skip/adapted/return/deload
  resolution, hybrid component split, one-off/carryover, multiple completed
  activities, anchored weeks/rotation/week boundaries, out-of-programme dates,
  historical identity, read-only byte-identical state.
- `tests/effective_day_phase3.test.js` — cross-feature E1/E2/E6/E7 journeys,
  weekly review effective dates, override preview, adapted E3 hold, pure
  evaluation across Phase 3 state slices.
- `tests/deload_consistency.test.js` — canonical phase truth table, E5/E5b
  progression flags/applied/conditional, adaptive hold, stall/insight/Hybrid
  Score/risk copy parity, deload workout still trains, combined
  deload+return+adaptation single policy.
- `tests/phase4b_regressions.test.js` — condensed 4A repro conversions
  (A1/B1/B2/C1/E1/E2/E5/E5b/E6/E7 + non-mutation).
- Updated existing expectations only where they encoded old defects:
  `coach_qa`, `morning_briefing`, `readiness_scoring`, `program_timeline`,
  `lighter_week` (conditional deload no longer counted as deload), and version
  tracker expectations (`release_version`, `versioning` → 0.38.2/1658).

Cross-feature and data-safety tests remain green, including Phase 3
move/skip/rotation/fit/return/retention/quick-builder, weekly progress across
Home/Plans/Pulse/History, backup/import/restore, notifications, theme guards,
PWA precache/build-id and smoke.

### Verification commands (exact candidate tree, 0.38.2 / 1658)

- `npm run verify` — **PASS** on the reconciled exact tree: TypeScript
  typecheck, privacy gate, version mirror check (0.38.2 / explicit versionCode
  1658), build-id/precache/workflow/theme guards, **4,565 Node tests passing /
  0 failing**, smoke boot/render.
- `npm run browser:verify` — required PR CI runs all 91 real-browser checks on
  this exact reconciled head (the pre-rebase candidate run passed 91/91 in
  1,281.3 s with zero failures; summary archived in
  [`evidence/final-browser-verify.txt`](evidence/final-browser-verify.txt)).
  Local focused browser checks cover the changed coaching/Home/Train surfaces.
- `node scripts/phase4b-coaching-capture.mjs` — **22 rendered captures**, 0
  page overflow, 0 sub-44px controls, 0 page errors; inspected in §6.
- `npm run phase3:rehearsal` — **PASS**: staged production root allowlist/CSP/
  headers/redirects, offline reload, `/demo` offline, 0.37.1 schema-v23 upgrade
  preserving history/settings/presets, 320px/200% planned/routine/empty
  workouts with no horizontal overflow.
- `node scripts/performance-baseline.mjs --required` — **PASS**: first paint
  well inside 3,000 ms budget online/offline, DOM bounded 372→65 nodes (0.17×)
  with 5 years of history, 30/30 legacy offline hydrations, installed-worker
  update/upgrade paths, offline render. (Wall-clock numbers are same-machine
  reported evidence, not asserted budgets.)
- Focused evidence output for the five new test files is saved in
  [`evidence/after-regressions.txt`](evidence/after-regressions.txt) (49/49).

## 5. Before / after evidence

Before output is preserved in
[`docs/design/phase4-training-intelligence/evidence/repro-output.txt`](../phase4-training-intelligence/evidence/repro-output.txt)
(0.38.0 baseline; 4A script intentionally asserts old defect behaviour and is
kept as the historical baseline). After observations:

| Fixture | Before (0.38.0 baseline) | After (0.38.2 candidate) |
|---|---|---|
| A1 insufficient baseline + RPEs | `Load is low — ramp it up`, badge `Detraining`, slipping copy | neutral baseline-building copy; badge Getting Started; surface mode train/baseline-building; no forbidden load conclusion |
| B1 deload + high readiness | mission `Complete today's gym session — you're primed, a good day to push` | mode `deload`; mission `… keep it light for your deload`; no push/primed in briefing text |
| B2 coach train-today on deload | `Great day to train … primed … push a little.` | `Deload week — keep it light. Follow the lighter prescription; no progression increase is suggested today.` |
| C1 dayVerdict consumers | 0 consumer matches (definition only) | Home/dashboard, card, briefing, QA, notifications/reminder, cockpit, Train, weekly review, strength insight, week strip consume EffectiveDay/DayDisposition |
| E1 moved-away | rec `On track — stick to the plan`, session `Gym Session`; briefing `Complete today's gym session`; rest guidance `productive zone` | rest/moved-away across rec/card/briefing/QA/reminder; moved note names destination; destination Day resolves moved-in planned |
| E2 skipped | card `ready`, title `Upper Strength`, briefing `Complete today's gym session` | card `rest`, rest guidance "not a missed session", briefing rest mission, reminder silent; restore returns planned |
| E5/E5b deload progression | `load-up` 62.5 kg / next slot returned | no progression slot; diagnostic `progression: null` with deload hold focus note; adaptive outcome `planned-deload`; stall list empty; insight deload |
| E6 week override Rest/changed title | rec `Gym Session`; briefing `Gym Session`; card `ready` / `Upper Strength` | rest override → rest everywhere; changed-title/lifts override shown in card/briefing/preview/entry |
| E7 weekly review override | `2/4 = 50%` | `2/3 = 67%` (overridden rest excluded); skipped excluded and moved-in counted in Phase 3 journey |

## 6. Rendered screenshots and layout inspection

See [`screenshots/README.md`](screenshots/README.md) and
[`screenshots/manifest.json`](screenshots/manifest.json) for all 22 captures.
Captures use only the fictional synthetic athlete fixture
(`scripts/lib/synthetic-athlete.mjs`), pinned to Monday 30 November 2026, not
real data.

| State | Light & dark | 320px | 390px | 412px | Desktop 1280 | 200% text | Overflow / small targets / errors |
|---|---|---:|---:|---:|---:|---:|---|
| Deload Home | ✓ | ✓ | ✓ | ✓ | ✓ | dark 390 + light 320 | 0 / 0 / 0 on all captures |
| Moved-away Home | ✓ | ✓ | ✓ | — | — | — | 0 / 0 / 0 |
| Skipped Home | ✓ | ✓ | ✓ | — | — | — | 0 / 0 / 0 |
| Changed-title override Home | ✓ | ✓ | ✓ | — | — | — | 0 / 0 / 0 |
| Train landing (deload/moved/override) | deload light | — | ✓ dark | — | — | — | 0 / 0 / 0 |

Opened and inspected the rendered PNGs: deload Home/Train carry "Deload week"
and "Follow your planned deload" without push/PR copy or a new palette; moved
and skipped Home show Rest day with the accurate moved/not-missed sentence and
wellness action; the override card shows **Custom Upper** with one exercise;
320px/200% reflows in one column with the week rail scrolling locally (existing
V7 contract) and no page-level horizontal scrollbar. No Studio redesign was
introduced.

## 7. Performance and data integrity

**Pure model comparison (same machine, Node 22, synthetic athlete):** baseline
is a clean `715d225a` archive; candidate includes the one effective-day +
disposition pass and shared-index plumbing.

| Surface pass | Baseline 0.38.0 median / p90 | Candidate 0.38.2 median / p90 | Delta |
|---|---:|---:|---:|
| Normal synthetic athlete (dashboard + card + briefing + QA) | 3.73 ms / 4.80 ms | 3.98 ms / 5.24 ms | +0.25 ms median |
| Heavy history (~200 archived weeks, 16k+ sets) | 127.12 ms / 128.59 ms | 124.82 ms / 125.80 ms | −2.3 ms median (no regression) |

The resolver shares the week index in the Home rail and avoids scanning stored
history for planned-slot lookups in the strength-insight window; no speculative
lazy loading or new dependency was added in 4B. Phase 3 static import growth
remains a hypothesis for controlled 4G A/B measurement, not claimed as fixed.

**Offline/PWA/browser baseline on candidate:** performance-baseline passed
(online first paint ~100 ms, offline ~108 ms; 5-year active view bounded at 65
nodes vs 372 for one week; 30/30 repeated legacy offline hydrations; installed
worker update/upgrade intact). Phase 3 release rehearsal passed production root
CSP/headers/redirects, offline reload, `/demo` offline and 0.37.1→0.38.2
schema-v23 upgrade without altering stored training data.

**Data integrity:** schema remains **v23**; no persisted fields, migrations,
network calls, accounts, permissions or dependencies were added. Every new
surface evaluation test asserts byte-identical state/programme inputs, and the
existing backup/import/restore/precache/fixture suites remain green.

## 8. Remaining limitations / out of scope

- **No dismissal storage or UI**: design approved for later; 4B supplies only
  the pure presentation-only filter and signature in the disposition.
- **4C progression/environment parity** (D-09/E4/D-15, `ProgressionContext`)
  and **4D recovery/risk policy** (D-05/D-06/D-16, Garmin sleep sources,
  load-group cap, descriptive fatigue copy, HRV/sleep baseline work) remain
  future milestones; this PR does not claim them.
- **No separate 0.38.2 artifact**: the 4B branch itself was not signed or
  published as a standalone release. Its implementation was verified, merged
  into protected `main` via PR #25 and delivered inside the 0.39.0/1659 public
  beta bundle with the project signing identity; physical-device acceptance
  remains deferred and is not claimed.
- **Release sequence:** no intermediate 0.38.2 release was published; the
  merged 4B work shipped together with Studio 2.0 in 0.39.0.
