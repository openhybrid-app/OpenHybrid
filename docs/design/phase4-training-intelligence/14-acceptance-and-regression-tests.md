# 14 — Proposed acceptance and regression tests

Tests are grouped by milestone and owner. They are proposals for 4B–4G; none
were added to `tests/` in 4A (documentation only). Every proposal must be
deterministic with fixed synthetic dates/states and must not use real athlete
data.

## 14.1 4B — Daily coaching consistency acceptance

**File: `tests/coaching_disposition.test.js`**

- A1/D-01: for baseline statuses `no-history`, `first-session`, `early-weeks`,
  `sparse-history`, `returning`, with 0/1/2/6 recent RPE entries on planned
  days, `generateRecommendation`/`DayDisposition` never emits detraining,
  ramp-up, strained or ACWR-based advice; always returns neutral
  baseline-building copy when load interpretation is gated.
- Every precedence fixture yields one primary mode:
  `done > in-progress/one-off > rest > moved-away > skipped > deload >
  ease-back > recover > train`.
- Copy guard: no `/push|prime/i` in mode ∈ {done, rest, skipped, deload,
  ease-back, recover, in-progress, one-off}.
- B1/D-02: deload week + readiness 92 high confidence → mode `deload`, mission
  "Deload week — keep it light", no push in `briefingToText`; `dayVerdict`
  mode deload.
- B2/D-03: `answerCoachQuestion('train-today')` on deload/high readiness does
  not say push; routes through disposition.
- D-17: readiness recommendation text contains no "PR attempt/high-intensity"
  push; or only shown as physiology context without action instruction.
- Confidence: baseline-building → low/none; single signal → low; missing/stale
  fields listed in unknowns; no `high` from one signal.
- Dismissal fixture: exact signature suppressed for date; changed signal/date
  returns; safety card still present.

**File: `tests/effective_day.test.js` / `tests/effective_day_phase3.test.js`**

- Multi-session day cases: completed morning run + in-progress afternoon
  strength; completed strength + planned evening run; completed one-off +
  unfinished programmed session; multiple completed activities same date;
  active session crossing midnight (carryover identity/date); no duplicate
  items or false `done`.
- Overlap resolution cases: moved-away + rest; skipped + rest; moved-in replacing
  moved-away; deload + return adjustment + time adaptation (one reduction, no
  double count); high fatigue during active session (resume + caution only, no
  auto stop/reduce); historical date (no current recommendation); future date
  (preview only); rotation + week boundary; explicit user choices precedence.
- Dismissal (later, not 4B storage): pure presentation filter applied after
  computation; underlying decision/progression/availability unchanged.
- E7: weekly-review override adherence test (leave as regression in
  `weekly_review`/effective-day suite).

- EffectiveDay resolves base day, week override (rest/title/lifts), explicit
  moved-away, moved-in, skipped, one-off, adapted, return-adjusted,
  applied deload, planned rest; returns explicit `flags` and source.
- E1/D-07: moved-away Thursday → session rest/moved-away; rec/briefing/card
  contain no Thursday training mission or training advice; rest card guidance
  is rest guidance; Friday shows moved session with correct title/day.
- E2/D-08: skipped Thursday → card not `ready`, no training mission, no missed
  penalty; restoring skip returns planned session.
- E6/D-11: week override `Rest`/changed-title → recommendation, briefing, card
  and weekly review use effective blueprint (no base title/lifts).
- D-13: weekly review plannedProgress uses effective blueprint; override rest
  excluded from denominator; changed title irrelevant to completion.
- Moved-in logging: identity/day completion resolves correctly; history/logged
  sets remain untouched.
- Terminated scan: `grep`-style static assertion in a unit test (or explicit
  export check) that `dayVerdict`/disposition is imported by Home,
  recommendations, briefing, coach-qa, today-card/notifications. (Prevents
  D-04 regression.)
- One-off session: active one-off wins over programme day; disposition labels
  one-off; programme progression unchanged; return/adaptation flags surfaced.

**Existing tests requiring intentional update**

- `tests/day_verdict.test.js` (new precedence cases; existing rest/deload/
  recover expectations retained).
- `tests/morning_briefing.test.js`: add deload/high-readiness no-push test;
  update the old test that asserted `push` on any high readiness day to use a
  non-deload normal day.
- `tests/brain_recommendations.test.js` / `tests/load_baseline.test.js`: keep
  baseline-building assertion and add two-RPE bypass regression.
- `tests/home_today_card.test.js` / `home_strength_insight`: moved/skipped/
  override guidance.

**Acceptance commands:** `node --test tests/coaching_disposition.test.js
tests/effective_day*.test.js tests/day_verdict.test.js
tests/morning_briefing.test.js ...` then full `npm run verify`.

## 14.2 4C — Progression acceptance

**File: `tests/environment_comparability.test.js`**

- E4: prior occurrence stamped `gym_b`, active `gym_a`, same setupId → logger
  `exerciseLoggerHistory` excludes; TI1 `evaluateProgressionDecision` returns
  hold/uncomparable/ask-starting-load (never `load-up` 102.5); adaptive
  evaluator same; session recap receipt next target empty/starting-load;
  strength-insight/stall-list don't suggest cross-gym load.
- Legacy unstamped rows remain compatible with stamped current session (as
  existing `equipment_environments` expects).
- Mixed profile stamps within one session make the occurrence uncomparable.
- Same profile id → normal progression behavior unchanged.

**File: `tests/progression_deload_consistency.test.js`**

- Deload detection parity across `resolveProgramPhase`, engine next-slot,
  adaptive evaluator, strength-insight, stall list:
  - `intensityLabel: 'Deload'` with no flag;
  - `deload: true` + label `Recovery week`;
  - `state.deloadApplied` on a build-labelled week;
  - conditional `Deload if stalling` must not trigger;
  - week after deload resumes normal progression from last comparable session.
- E5/E5b: no next progression slot/suggestion during deload in any variant;
  no stall list entries; recommendation/briefing/card/Hybrid Score agree.

**File: `tests/progression_rationale.test.js`**

- E3 preserved: time-adapted plannedSets 2 vs prescription 4 → hold with
  explicit adapted rationale ("Adapted session — progression held by design"),
  not `reduce-load`, not `isStalled`; next normal session still progresses.
- Return-adjusted session / substituted origin → explicit hold reason;
  no load transfer.
- Rationale includes target, actual, load, date, effort source/confidence;
  unrated effort never shows as 0 RIR; invalid/conflicting ratings remain
  neutral.
- Return threshold boundary: 14 normal, 15 ease-back, 41 ease-back, 42 restart
  across progression, strength-insight and return analysis (fix D-15).
- Single miss vs repeated miss vs rising reps inside range (S19–S22).

**Existing tests preserved:** `adaptive_progression.test.js` (all modes,
equipment steps, validation), `progression_consistency`, `progression_evidence`,
`progression_preferences`, `return_to_training`, `stall_list`,
`home_strength_insight`.

## 14.3 4D — Recovery/deload acceptance

**File: `tests/health_source_consistency.test.js`**

- D-05/D2: Garmin-only sleep 3 short nights → readiness sleep component low,
  `assessOvertrainingRisk` includes `sleepDebt`, coach evidence counts nights
  from merged source and names source; no Health Connect array needed.
- Health Connect-only fallback same; Garmin priority over HC with conflicting
  values flagged; stale >2 days excluded in all readers.
- Recovery baseline and readiness use same source rows.

**File: `tests/risk_penalty_cap.test.js`**

- Load group alone:
  - ACWR 1.6 only → watch (existing test preserved);
  - ACWR 1.6 + TSB −30 (same load series) → watch, **not high** (new cap;
    update old test that encoded D-06);
  - readiness load component present → not double-counted as independent.
- Load + independent non-load signal (e.g., sustained sleep debt or
  high-confidence low readiness with meaningful recovery evidence) → may reach
  high; copy is descriptive ("High fatigue signals", not "Overtraining risk"
  /injury probability).
- Single poor night → mode train, no deload; 3 nights debt + low readiness →
  watch/recover depending corroboration; stale sleep no signal.
- Recovery-context exclusions still return null for hard-effort streak/sliding
  score; `recoveryAwareProgression=false` keeps progression normal while risk
  warnings still render.
- Deload + high fatigue copy stays recovery-focused, no duplicate deload demand.
- No medical wording assertions (no "diagnos", "injury risk", "overtraining
  diagnosed").

**Browser/a11y:** Home risk card text, 320px/200% no overflow, acknowledgement
signature resurfacing behavior.

## 14.4 4E — Hybrid interference acceptance

**File: `tests/hybrid_interference.test.js`**

- S23 heavy squats today + fixed long run tomorrow → optional hint with
  preview; no automatic move; fixed run date unchanged; applying Move uses
  existing schedule preview/Undo.
- S24 heavy lower-body yesterday + intervals today → low-confidence optional
  easing hint; easy run today → no hint; no wellness data → unknown not
  invented.
- S25 event date 3 days away → event-aware note/taper suggestion only if
  programmed/appropriate; no event effect when no event/disabled; past event
  ignored; no duplicate adjustment if programme already taper/deload.
- S26 high-volume endurance week → load caution, no high overtraining from
  load only; optional reduce preview.
- Imported/motorised: same duration cycling/swimming/motocross do not receive
  equivalent human strength interference; motorised excluded from human load;
  duplicate import counted once (with S27/S28 fixtures).
- User disables interference → no hint; fixed anchors never moved; max one
  hint per day; deload/rest/skipped/return states suppress hints; no hint
  during safety high risk except existing safety card.
- Preview/apply/Undo and history immutability assertions.

**File: `tests/event_goal_migration.test.js`** (if event fields persist)

- Additive field validation, sanitization, backup/export/import roundtrip,
  restoration of legacy backup, demo isolation.

## 14.5 4F — Goals and weekly review acceptance

**File: `tests/goals_model.test.js`**

- Goal types: strength target (e1RM/lift), rep target, running distance/time,
  consistency, event prep, general/hybrid; validation bounds/units; weight
  conversion; clearing goal; invalid/malformed import rejected/dropped.
- Existing `prGoals`/`targetWeight`/`thresholdPaceSeconds` migrate or remain
  visible without duplication; backup restore preserves.

**File: `tests/goal_progress_honesty.test.js`**

- Insufficient data/flat/noisy trend → "not enough consistent data", no ETA;
  iR²/horizon gating reused; strong consistent trend shows range/ETA per
  confidence; e1RM labelled estimate; no medical/body-shaming language.
- Weekly review: effective day/skip/override reflected in adherence; one focus
  action from same disposition evidence; goal progress section; historical
  week remains observational (no live score arc/plan leakage).
- Baseline/no-plan weeks don't invent goal progress.

## 14.6 4G — UX, performance, offline, data safety acceptance

**Automated browser/UI:**

- Home/Workout/Finish/Progress render in dark/Light at 390/320 and 200% text;
  no horizontal overflow; all interactive target ≥44×44; focus return on
  Back/Escape; reduced motion respected.
- No push copy on deload/rest/skipped/ease-back/done states in browser DOM.
- No new bottom destinations; one primary action per screen; no repeated
  readiness gauge.
- Offline reload, precached lazy chunks available and sheet opening works
  offline after `precache:gen`.
- Demo isolation: demo session does not leak/alter real state; reset works.

**Performance:**

- Static import closure regression check or script: `js/app.js` startup closure
  does not include Phase 3 contextual sheets (or stays within agreed budget);
  same-machine startup median not above 0.37.1 baseline + noise (use existing
  workflow/perf scripts).
- Heavy-history render: active-view DOM bounded (existing assert); report
  dashboard compute time before/after; no O(N) new scans per render.

**Data safety/portability:**

- 0.38.0 backup restore through any new schema changes preserves all existing
  weeks/lifts/sets/routines/programmes/settings; byte-equivalent history where
  untouched.
- Export/import round-trip for new goals/events/dismissal; invalid values
  sanitized; no data loss on cancel/failure.
- Android unit/lint/instrumentation/device checklist requirements per change
  classification (docs/DEPLOYMENT + AGENTS) when UI/native touched.

**Release gates:** `npm run verify`, `browser:verify`, `preflight` for
high-risk changes, `version:check`, `build-id:gen`, `precache:gen`, contrast
audit, tap map; owner approval exact commit before merge/release.

## 14.7 Traceability matrix

| Defect / scenario | Primary regression |
|---|---|
| D-01 / S01 | A1 baseline bypass matrix |
| D-02/D-03/D-17 / S09 | deload no-push across briefing, QA, readiness |
| D-04 | consumer import assertion + golden disposition |
| D-05 / S05 | merged-source sleep/HRV/RHR parity |
| D-06 / S26 | penalty cap: load-only max watch |
| D-07 / S31 | moved-away/moved-in effective day |
| D-08 / S32 | skipped effective day |
| D-09 / S16 | environment comparability across all readers |
| D-10 / S34 | deload parity phase↔progression↔stall/insight |
| D-11/D-13 / S33 | week override on Home/briefing/weekly review (E7 executable) |
| D-12 / S14/S15/S29 | one-off/adaptation/return/opt-out context |
| D-15 / S17/S18 | return threshold boundaries |
| D-16 / S02/S03 | Hybrid Score dated-series consistency |
| S19–S22 | plateau vs single miss vs rep improvement |
| S23–S28 | hybrid interference + imports/dedup |
| S30 | legacy backup restore |
| S06–S08 | incomplete/stale/single night confidence |
