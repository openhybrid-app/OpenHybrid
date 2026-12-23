# 13 — Prioritised implementation roadmap

**4A (this milestone) is complete once this documentation package is reviewed
and merged as a docs-only draft PR.** No production code is changed in 4A.
The sequence below is revised slightly from the provisional brief: a shared
effective-day/verdict core and the new-athlete baseline fix come first (4B),
environment comparability and the single deload truth are folded into 4C/4D
where their owners live, and static-import growth from Phase 3 is treated as a
plausible (not proven) startup contributor requiring controlled A/B measurement
in 4G; no speculative lazy loading is included in 4B.

Each milestone is documentation/architecture compatible with the current
schema v23 unless stated. Every milestone must keep existing tests green and
add regression coverage from
[`14-acceptance-and-regression-tests.md`](14-acceptance-and-regression-tests.md).

---

## 4A — Audit and unified architecture (this milestone)

- **User benefit:** none directly; establishes evidence, priorities and design
  so future work is coherent instead of adding more surfaces.
- **Existing functionality reused:** all existing owners (inventory §2).
- **Required changes:** documentation package only; reproducible defect
  fixtures; rendered mockups/screenshots; draft docs PR.
- **Complexity:** High analytical effort, zero runtime risk.
- **Data compatibility:** none (docs only; schema v23 untouched).
- **Risks:** over-scoping proposed architecture; mitigated by "consolidate
  first, build only three things".
- **Acceptance criteria:** package present and internally consistent; all
  reproduced defects have fixtures and file/line references; ≥30 scenarios;
  evidence ledger with verifiable references; dark/light/320px mockups rendered
  and inspected; docs-only PR opened and no production files changed.
- **Testing requirements:** `repro-suspected-defects.mjs` exit clean; targeted
  tests 119/119 pass; no production source changes (`git diff --name-only`
  shows docs only).
- **Priority:** P0 (done).
- **Excluded:** any 4B code, version bump, release.

---

## 4B — Daily coaching and recommendation consistency

- **User benefit:** one trustworthy answer to "what should I do today?", no
  contradictions between Home, notification, briefing, coach answers and the
  cockpit; new athletes stop being told they are detraining after two sessions.
- **Existing functionality reused:** `day-verdict.js`, `recommendations.js`,
  `morning-briefing.js`, `coach-qa.js`, `dashboard-model.js`,
  `today-card.js`, `schedule/week.js`, `programs/week-overrides.js`,
  `programs/phase.js`, `completion-policy.js`, `notifications` reminder path,
  `projectScore`.
- **Required changes:**
  1. Fix D-01 baseline bypass (`hasLoad` must control advice; unknown ACWR
     never treated as 0; building-baseline guard before any load-based branch).
  2. Implement `EffectiveDay` resolver (moved/skipped/week-override/one-off/
     adapted/return/deload/completion) and route Home, recommendation,
     briefing, Today card, notifications, weekly-review planned progress,
     cockpit status and coach-qa through it.
  3. Extend `dayVerdict` into `DayDisposition` with precedence from doc 08;
     make every surface consume it. Remove push copy from briefing mission,
     coach-qa and readiness-recommendation for deload/rest/skipped/ease-back/
     done/in-progress states (D-02/D-03/D-17).
  4. Fix skipped/moved-away Home (D-07/D-08) and week-override lookup in
     recommendation/briefing/card/weekly review (D-11/D-13/D-18).
  5. Deload one truth in disposition/progression gate at least for the
     surfaces in 4B (D-10/E5/E5b); if progression change is deferred to 4C,
     the disposition must not contradict it.
  6. Surface one-off/return/adapted context (D-12) in disposition; keep E3
     preserved.
- **Complexity:** Medium (pure model orchestration, many consumers; no UI
  redesign required).
- **Data compatibility:** none expected (derived objects only); no new storage.
- **Risks:** changing copy/tests across surfaces; stale duplicated logic left
  behind. Mitigate with compatibility wrapper and per-surface migration tests;
  preserve `generateRecommendation` return shape while adding fields.
- **Acceptance criteria:**
  - `dayVerdict`/disposition has production consumers for all daily surfaces.
  - A1, B1, B2, E1, E2, E6 no longer reproduce; precedence table tests pass.
  - Every day state has one mode and no contradictory copy (golden fixtures).
  - Existing Phase 3 move/skip/override/adaptation tests remain green.
  - No new network/account/permission; offline and 320/200% unaffected.
- **Testing requirements:** new `coaching_disposition`, `effective_day`,
  `effective_day_phase3`, `deload_consistency`, baseline guard tests; update
  `day_verdict`/`morning_briefing`/`brain_recommendations` expectations only
  where they encoded defects; full `npm test`, `npm run smoke`, targeted
  browser check.
- **Priority:** **P0 — first implementation milestone.**
- **Excluded:** changing progression math (except deload hold needed for
  consistency), new goals/events UI, hybrid interference, UX redesign,
  schema bump, release.

---

## 4C — Personalised progression and plateau management

- **User benefit:** workout targets are explained and comparable; no load
  carries silently across gyms/machines; adapted sessions are clearly held;
  genuine plateaus vs one-off days are distinguished.
- **Reuse:** both existing evaluators, `exercise-history.js` (already supports
  `equipmentProfileId`), `setup-id`, `exercise-setups`, `exercise-progression`,
  `target-why`, `stall-list`, `strength-insight`, `session-recap`.
- **Required changes:**
  1. Introduce shared `ProgressionContext` and environment comparability
     across engine, adaptive evaluator, recap receipt, strength-insight and
     stall list (fix D-09/E4). Legacy unstamped rows stay compatible; mixed
     profile stamps uncomparable.
  2. Pass one deload truth (`resolveProgramPhase`) into both evaluators and
     next-slot resolution; delete dead `plannedDeload` or wire it; remove label
     regex duplicates (D-10).
  3. Ensure effective week blueprint and date are used by progression (already
     partly; align with EffectiveDay/return/adaptation) and `plannedSets`
     rationale names adapted session explicitly.
  4. Carry confidence/evidence into one-line "why" and Finish outcome cards;
     add no automatic load jumps/reductions beyond current conservative policy.
  5. Align return thresholds/docstrings between `strength-insight` and
     `progressionReturnStage` (D-15).
- **Complexity:** Medium (mostly pure functions and tests; extra contexts
  threaded through callers).
- **Data compatibility:** none; history remains immutable; no new stamps
  required.
- **Risks:** loosening comparability accidentally; performance from extra
  filtering. Mitigate with strict reject-on-mismatch (existing contract) and
  fixture matrix.
- **Acceptance criteria:** E4/E5/E5b/E3 parity tests pass; no cross-gym load
  suggestion unless athlete explicitly chooses starting load; adapted session
  copy names adaptation; progression tests for all load modes remain green;
  stalling a single miss stays false.
- **Testing:** `environment_comparability`, deload progression, adapted
  rationale, repeated-miss parity, return boundaries; existing
  `adaptive_progression`/`progression_consistency` preserved.
- **Priority:** **P0/P1 — immediately after 4B.**
- **Excluded:** velocity tracking, automatic exercise selection changes,
  new equipment UI, hybrid interference math.

---

## 4D — Recovery and intelligent deloading

- **User benefit:** recovery signals are consistent across surfaces (including
  Garmin), fatigue warnings are believable and not medical overreach, planned
  deloads are respected, and recovery-aware suggestions are optional not
  automatic.
- **Reuse:** `health/health-sources.js`, `readiness.js`, `recovery-baseline.js`,
  `risk.js`, `recovery-context.js`, `phase.js`, Phase 3 Fit/return previews.
- **Required changes:**
  1. Consolidate sleep/HRV/RHR readers through `health-sources` in risk and
     coach evidence (D-05/D2); ensure provider conflict/age surfaced.
  2. Implement signal-group penalty cap (§07/08): load alone max watch; high
     requires independent non-load corroboration; readiness load component not
     double-counted (D-06/D3).
  3. Clarify copy: replace "Overtraining risk"/injury-risk phrasing with
     descriptive fatigue/load-relative language; keep not-a-diagnosis line.
  4. Improve HRV baseline minimum/robustness and sleep personal baseline while
     keeping simple, explainable heuristics (R-01/R-02); no medical claims.
  5. Make high fatigue suggestions optional previews using existing
     Fit/adjust/return infrastructure; single poor night never rewrites plan.
  6. Keep recovery-context exclusions untouched; document recovery-aware
     toggle behavior across new disposition.
- **Complexity:** Medium (health source unification + risk policy/tests + copy).
- **Data compatibility:** none; if storing a new baseline cache, derived only.
- **Risks:** raising/lowering alarm rates unintentionally; copy changes
  affecting tests/screenshots. Mitigate with explicit fixture matrix and UX
  review.
- **Acceptance criteria:** Garmin sleep affects risk/evidence identically to
  readiness; load-only signals never reach high; single-night sleep keeps mode
  `train`; deload hold copy consistent; all old risk tests updated only where
  they encoded the defect and new cap tests added; no medical wording.
- **Testing:** `health_source_consistency`, risk cap matrix, deload/recovery
  interaction, stale/conflict fixtures, recovery-context exclusions preserved.
- **Priority:** **P1 — after 4B (can overlap 4C).**
- **Excluded:** medical-grade sleep staging, new sensors/permissions, automatic
  deload scheduling, illness inference.

---

## 4E — Hybrid interference and scheduling intelligence

- **User benefit:** optional, understandable awareness when strength/endurance
  sessions may conflict (heavy squats before a long run, intervals after heavy
  legs, upcoming event, high-volume endurance week, imported cycling/etc.),
  with previewable move/shorten actions.
- **Reuse:** Phase 3 `schedule/adaptive.js`, `week.js`, `time-adaptation.js`,
  `substitution-engine`, `hybrid-load.js`, `hybrid-balance.js`,
  `muscle-load.js`, `return/to-training`, `completion-policy`,
  `health/activity imports`.
- **Required changes:**
  1. Add optional local user event dates (race/event type/distance/priority)
     and optional session-priority preferences; additive validated model.
  2. Build a deterministic, explainable `InterferenceHint` model using
     modality (strength pattern/muscle exposure vs running/cycling/swim/
     imported sport-type duration/intensity/RPE), temporal distance, session
     load, upcoming event and fixed anchors. Distinguish duration from stress;
     never treat all minutes equivalently; motorised sport not human load.
  3. Surface **optional** suggestions on Home/Workout only when evidence is
     material and not already addressed by programme/taper; actions reuse Move
     / Fit to time / Swap previews with Undo; no automatic change; no
     insurance against injury claims.
  4. Respect user disable/setting and fixed anchors; never interfere with
     deload/rest/return/skipped states; max one hint per day.
- **Complexity:** High (new domain model + UI + tests; optional must not become
  a second coach).
- **Data compatibility:** additive event/preference fields; validation/import/
  export/restore/demo tests; no migration if optional defaults.
- **Risks:** over-claiming interference; noisy warnings; creating a competing
  recommendation card. Mitigate with low-confidence optional copy, evidence
  ledger thresholds, one-hint cap, and UX review.
- **Acceptance criteria:** scenarios S23–S26, S28 produce expected optional
  hint/no-hint; no hint when programme intentionally places sessions or user
  disables; zero automatic mutations; fixed run stays fixed; all previews
  undoable; no medical/injury claims.
- **Testing:** `hybrid_interference.test.js`, event model migration tests,
  schedule preview/undo integration, imported activity modality tests.
- **Priority:** **P1/P2 — after core consistency/progression/recovery;
  optional behind a setting if schedule pressure.**
- **Excluded:** automatic plan generation, new wearable permissions, cloud
  calendar sync, medical inference, equal-weight duration conversion.

---

## 4F — Goals and weekly coaching reviews

- **User benefit:** meaningful long-term goals (strength, reps, running
  distance/time, consistency, event prep, general/hybrid) with honest progress
  and one weekly focus; no false completion dates.
- **Reuse:** `predictions.js` (R²/horizon gating), weekly-review/monthly-report
  calendar owners, `prGoals`/`targetWeight`/`rateGoal`/`thresholdPaceSeconds`,
  e1RM/records, `weekly-aggregate`, EffectiveDay/Disposition evidence.
- **Required changes:**
  1. Add unified additive goal model (local only) with units/validation and
     optional target dates; migrate existing `prGoals`/weight/pace inputs into
     it without data loss or duplication.
  2. Goal progress model: compute current/progress/trend with confidence;
     suppress ETA unless trend quality supports it; show range/unknown when not.
  3. Weekly review: one focus grounded in same evidence; goal progress section;
     effective day/skips/overrides reflected; no second coaching engine.
  4. Optional event-preparation goals read by 4E; bodyweight rate goal remains
     cautious.
- **Complexity:** Medium/High (schema additive + UI in Progress/Profile/Weekly
  review).
- **Data compatibility:** additive fields; migration defaults; backup/restore/
  export/import; demo state; no network.
- **Risks:** goal overload/card clutter; false precision. Mitigate with limited
  goal types at launch, quiet Progress section, explicit unknown/confidence.
- **Acceptance criteria:** goals round-trip and survive legacy restore; no
  fabricated ETA when trend insufficient; weekly review shows one focus and
  goal progress; Home remains one recommendation; no extra nav.
- **Testing:** goal model validation, migration, export/import, predictions
  honesty, weekly-review tests (updated for effective blueprint), golden copy.
- **Priority:** **P2 — after 4B–4D; can be sized small.**
- **Excluded:** social challenges, public goals, automated calendar/coach
  chat, body-composition medical advice.

---

## 4G — UX refinement, performance and release validation

- **User benefit:** calm, consistent Studio UI across all states; faster
  startup restored; accessible 320/200%/dark/light; confident release.
- **Reuse:** existing Studio tokens/components, `css/adaptive.css` patterns,
  the mockups in this package, existing screenshot/browser/perf tooling.
- **Required changes:**
  1. Implement Home/Workout/Finish/Progress refinements from
     [`10-ux-proposal.md`](10-ux-proposal.md) using existing tokens/components;
     no new nav/cards.
  2. Test lazy-loading Phase 3 sheets/engines using the controlled same-machine
     A/B plan from [`12-performance-and-data-integrity.md`](12-performance-and-data-integrity.md)
     (import growth is a plausible contributor, not established causation);
     reap only measured improvements. Regenerate build-id and precache; measure
     startup against 0.37.1/0.38.0 on the same machine.
  3. Remove duplicate computations in one render (shared derived context/index
     where cheap); keep memoization; no persisted derived verdict.
  4. Full visual/accessibility review 320/390/412 + 200% + dark/light + reduced
     motion; contrast audit; tap map; offline reload.
  5. Run full verification (typecheck, version/build/precache/theme guards,
     tests, smoke, browser suite, Android unit/lint/instrumentation as
     required by change classification) and follow protected release process.
- **Complexity:** Medium/High (UI integration + lazy loading + full verification).
- **Data compatibility:** none; precache/build-id regenerated; no schema unless
  prior milestones added fields (then include schema migration validation and
  update baseline docs).
- **Risks:** regression from lazy loading/offline cache; visual regressions;
  scope creep. Mitigate with staged browser checks, before/after screenshots,
  no UI change on unrelated screens.
- **Acceptance criteria:** startup not worse than 0.37.1 baseline within
  run noise; all visual states approved; no horizontal overflow at
  320/390/412/200%; no sub-44px targets; offline works; full required gates
  green; docs/AGENTS baseline updated only when owner-approved release occurs.
- **Testing:** `npm run verify`, `browser:verify`, `perf:baseline`,
  `contrast:audit`, `tap:map`, targeted Android checks; visual screenshots
  dark/light/narrow.
- **Priority:** **P1 for lazy-load/performance; full UX release P2 after
  4B–4F, or ship 4B–4D as a focused 4.0.0-quality milestone after owner
  review.**
- **Excluded:** visual rebrand, new palette, new navigation, broad platform
  changes not requested.

## Milestone dependency summary

```text
4A (done) → 4B (P0)
               ├─→ 4C (P0/P1)
               ├─→ 4D (P1)
               └─→ 4G perf lazy-load (P1, can begin with 4B)
4B+4C+4D → 4E (P1/P2) → 4F (P2) → 4G UX/release
```

No milestone requires a backend, account, telemetry, external AI, cloud
dependency or new permission. All persist only local, versioned/validated data
and keep preview/apply/Undo as the mutation contract.
