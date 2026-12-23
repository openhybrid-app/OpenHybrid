# 01 — Executive summary

## Baseline confirmed

- Repository `openhybrid-app/OpenHybrid`, `public/main` head `7b490ad5`
  ("docs(release): publish 0.38.0 Adaptive Planning & Workout Flexibility (#23)").
- `package.json`: version **0.38.0**, `androidVersionCode` **1656**; tag
  `v0.38.0` present; schema **v23**; 4,495 Node tests documented by the release.
- `opencode/phase4a-training-intelligence-audit` is based on `public/main`.
  Only files under `docs/design/phase4-training-intelligence/` were added.
- No production code, version, schema, manifest, service worker or release
  operation was touched.

## 1. What OpenHybrid already does exceptionally well

1. **Genuine one-owner discipline in most mature calculations.** Readiness has
   one owner (`js/analytics/readiness.js` + `readiness-scoring.js`); dated load
   has one timeline (`js/metrics/training-load.js`); progression has explicit
   pure evaluators (`js/engine.js`, `js/workout/adaptive-progression.js`);
   calendar analytics share `weekly-aggregate.js`; the dashboard model is one
   pure pass. Most modules document their assumptions, evidence boundaries and
   non-goals directly in the header.
2. **Honest evidence gates.** New athletes are not branded with an ACWR,
   readiness score or "overtraining" from a first session
   (`buildLoadBaselineEvidence`, 28 observed days / 8 loaded days). Missing,
   stale and conflicting health readings are named rather than zero-filled.
   High-rep sets are excluded from e1RM; first-ever lifts are not PRs.
3. **Local-first, deterministic, offline, private.** No backend, account,
   telemetry, cloud sync or external AI. `appState` in `state.js` is the single
   browser source; IndexedDB and Android mirror are additive. Deterministic
   synthetic fixtures exist for browser checks and demo isolation.
4. **Adaptive progression already handles real training edge cases.** Validated
   effort targets, setup-specific comparability, equipment increments/ladders,
   assisted/bodyweight/banded/timed/distance shapes, repeated-miss plateau
   detection, return staging, and planned-deload guards exist and are heavily
   tested. **Do not rebuild this.**
5. **Phase 3 is a strong foundation for flexible training.** Moves, skips,
   fixed run anchors, multiple environments, substitutions, time adaptation,
   retained changes, quick-builder and return-after-break are additive,
   undoable, previewed and generally do not silently rewrite history.
6. **The existing Studio visual language is calm and coherent.** Warm
   paper/charcoal, teal action, typography-led hierarchy and flat dividers already
   fit the proposed coaching UX; no redesign is needed.

## 2. What is currently broken or inconsistent (confirmed)

Reproduced against 0.38.0 in
[`repro/repro-suspected-defects.mjs`](repro/repro-suspected-defects.mjs); details
and file/line references are in
[`05-confirmed-defect-register.md`](05-confirmed-defect-register.md).

| ID | Severity | Confirmed behaviour | Why it matters |
|---|---|---|---|
| **A1** | High | With an insufficient load baseline (`early-weeks`) plus two recent RPE entries, `generateRecommendation` bypasses the building-baseline guard (`hasData = hasLoad \|\| recentRpes.length >= 2`) and interprets ACWR 0 as "Load is low — ramp it up" / badge **Detraining** / "fitness is starting to slip". | A new or returning athlete with two logged sessions is told they are detraining and to ramp up — directly contradicting the evidence gate. |
| **B1** | High | On a programmed deload with high-confidence readiness ≥ 85, the morning mission says "you're primed, a good day to push" while the same briefing says "Deload week — keep it light". | A high readiness score overrides intentional recovery; contradictory advice in one screen/notification. |
| **B2** | High | `answerCoachQuestion('train-today')` says "Great day to train — … primed … push a little" on the same deload day. | Third surface repeats the contradiction. |
| **C1** | High | `dayVerdict()` has **zero production consumers** (`grep dayVerdict js` returns only its definition; only `isProgramDeloadWeek` is imported, by one analytics view). | The claimed "one verdict, quoted everywhere" does not exist. Precedence is re-derived independently in recommendation, briefing, readiness, coach-qa, ProjectScore and today-card. |
| **D2** | Medium | Garmin sleep is read by readiness (`healthSeries`), but `risk.recentSleepAvg` and `coach-evidence.sleepNights` read only `state.healthConnect.sleep`. A Garmin-primary athlete with three 5-hour nights gets readiness sleep component 30 but **no** `sleepDebt` signal. | The same physiological signal is visible to one coach surface and invisible to another. |
| **D3** | Medium (gap) | ACWR spike (1.6, weight 3) + TSB ≤ −25 (weight 2), both from the same sRPE load series, reach **high** "Overtraining risk — back off" score 5 with no sleep/wellness/RPE corroboration. Readiness itself includes the load component when the baseline is sufficient. | One underlying load spike can compound into a high-severity escalation; copy uses "overtraining risk". |
| **E1** | High | A session moved away (Thu → Fri): Home shows the rest card, but `rec`, `briefing.mission` and `briefing.session` still describe Thursday's moved workout; the rest card's guidance is drawn from the moved-away session's training advice ("Your load is in the productive zone"). | Phase 3 scheduling and the coach disagree on the same day; a rest day gets training guidance and a "Complete today's gym session" mission. |
| **E2** | High | A skipped occurrence: Home's rest card logic only handles moved-away, not skipped; `scheduledDayForDate` returns null, Home falls back to the weekday, and the card renders `state: ready` with the skipped workout title. Briefing still says "Complete today's gym session". | Skipping is not understood by coaching; the skipped workout remains due on Today. |
| **E4** | Medium | Environment stamps work in the logger (`exerciseLoggerHistory` with `equipmentProfileId`) but not in progression (`evaluateProgressionDecision`/`evaluateAdaptiveLift`), recap next-session receipt or coaching. A Gym B 100 kg bench session produces a Gym A suggestion of 102.5 kg while the logger shows no Gym A history. | Violates "never transfer loads between materially different equipment" and produces contradictory history/advice. |
| **E5/E5b** | Medium | Deload recognition is fragmented: `resolveProgramPhase` honours `deload:true` + `deloadApplied`; `schema.isDeloadModifier` matches any "deload" label; `engine.isPlannedDeloadLabel` only matches a leading "Deload"; `strength-insight` / `stall-list` use their own label regex. An applied deload (`deloadApplied`) is a deload to the phase owner but `resolveNextProgressionSlot` still returns the next progression slot. | During an intentionally easier week, progression/coaching can still project increases or progress checks. |
| **E7** | Medium | Weekly-review adherence counts a day whose effective week override is Rest (2/4 = 50% instead of 2/3 = 67%). | Retained week changes are also wrong in the review/adherence denominator. |
| **E6** | High | Retained per-week changes (`program.weekOverrides`) are honoured by engine/studio/schedule blueprint lookup, but Home recommendation, morning briefing and the Today card read the base `program.days[day]`. A retained override turning today into Rest still renders "ready · Upper Strength" and recommends a Gym Session. | Phase 3 "keep changes for remaining weeks" is not reflected on the primary decision surface. |

Preserved behaviours that must **not** be "fixed":

- **E3:** A time-adapted shortened session is treated as uncomparable by
  progression ("planned 2 working sets against a 4-set prescription") — a hold,
  never a failed target.
- **D1:** Recovery-aware progression ignores `highRpeStreak` and `scoreSlide`
  to prevent circular feedback/double counting.
- Baseline evidence gate, stale-reading exclusion, first-session/no-PR rules,
  history immutability, no silent reschedules and no automatic program rewrites.

## 3. What exists but is insufficiently connected

- **`dayVerdict`** exists, is pure and tested, but is wired to nothing.
- **`buildHybridBalance` / `buildHybridLoad` / `hybrid_score` pillars** give a
  strong descriptive strength/endurance picture, but **no scheduling
  interference intelligence** exists. There is no race/event date field, no
  lower-body-before-long-run conflict rule, no "intervals after heavy legs"
  awareness, and no optional move/shorten proposal of that kind. Imported
  cycling/swimming/motorsport/manual activity data is dated and labelled, but
  is not used for interference or recovery scheduling.
- **Goals** are partial: `prGoals` are lift-target numbers shown in the profile,
  `targetWeight`/`rateGoal` are body goals, `thresholdPaceSeconds` drives race
  predictions. There is no unified goal model, no rep/distance/time/event/
  consistency goal, and no goal-progress coaching. Predictions use a linear
  trend with R²/horizon gating and honestly suppress weak trends — keep that.
- **Return after break** analyses inactivity from app sessions only and is
  good, but the daily briefing/coach-qa don't know a return plan is active, so
  high readiness could still say "push" during an ease-back session.
- **Week overrides, skipped/moved days, one-off sessions and applied deloads**
  are not represented in a single effective-day model, so every surface
  partially re-implements them (and diverges).
- **`model.balance` (program-week ACWR)** and `state.loadMetrics` (calendar
  EWMA ATL/CTL) use different windows/series; `risk`, `recommendations`,
  readiness, Hybrid Score and weekly-review each read load differently.
- **Garmin vs Health Connect sleep** is connected in readiness only; risk and
  coach evidence still read the legacy Health Connect array directly.

## 4. What genuinely needs building

Only three substantial new capabilities are justified; everything else is
consolidation or correction:

1. **A single effective-day and disposition model** that every surface reads
   (recommendation, briefing, notification, today card, coach-qa, projection,
   progression, weekly review). It must understand: rest, scheduled session,
   completed/in-progress, planned deload, applied deload, moved-to/moved-away,
   skipped, adapted/shortened, return-adjusted, temporary gym, one-off,
   week-override, high fatigue/risk, and missing/stale/insufficient evidence.
2. **A shared compatibility/evidence resolver** for progression and goals:
   same exercise identity + same setup + same equipment environment + same
   prescription + same week context, with explicit "hold / ask starting load"
   when incomparable. (Most of the arithmetic already exists.)
3. **Optional hybrid scheduling intelligence** (Phase 4E): event dates (optional,
   user-entered), modality load rather than duration, and previewable
   move/shorten/adjust suggestions using the existing Phase 3 adaptation
   infrastructure. Must be optional, explainable, never automatic, and must not
   treat a walk/cycle/motorsport minute as equivalent physiological stress.

Explicitly **not** being built: new navigation destinations, backend/cloud,
LLM/chat coach, new permissions, mandatory questionnaires, card-stack
dashboards, universal readiness score proliferation, injury prediction, or a
replacement progression engine.

## 5. What should be simplified or removed

- Remove the duplicate "push" voice from surfaces that do not know the day
  disposition (briefing mission, coach-qa, readiness recommendation text).
  Readiness describes physiology; the verdict translates it into today's action.
- Retire the duplicate deload predicates (keep one exported resolver) and the
  dead `plannedDeload` branch (either wire it or delete it; wiring is cheaper
  than inventing another flag).
- Stop treating a 0/absent ACWR as a low ratio (unknown ≠ 0). The `hasLoad`
  boolean exists — use it in `buildAdvice`.
- Consolidate health-source readers: one sleep/HRV/RHR reader for readiness,
  risk, coach evidence and recovery baselines (already exists in
  `health-sources.js`).
- Reduce repeated Home recomputation: one dashboard model per render already
  exists; extend that discipline to the cockpit/analytics cross-calls when
  cheap to do so.
- Simplify copy that over-claims ("Overtraining risk", "fitness slipping",
  "injury risk") to descriptive, load-relative language.

## 6. Recommended implementation sequence

| Milestone | Focus | Priority | Why first |
|---|---|---|---|
| **4B — Daily coaching consistency** | Wire one verdict/effective-day model; fix A1, B1/B2, C1, E1, E2, E5/E5b (deload), E6 (week overrides), D2/D3 evidence/penalty handling, one-off/return awareness. | **P0** | Every athlete, every day; removes contradictions and unsafe new-athlete advice. Low schema risk. |
| **4C — Personalised progression & plateaus** | Environment comparability (E4), effective week blueprint, deload truth end-to-end, per-exercise confidence and "why", microloading/equipment step copy, visible stall vs hold distinction. | **P0/P1** | Protects the core strength promise; mostly pure-model fixes. |
| **4D — Recovery & intelligent deloading** | Unified health source, one risk/penalty policy (no double counting), recovery-aware deload suggestions that never rewrite without preview; preserve circular exclusions. | **P1** | Safety and trust; depends on 4B verdict wiring. |
| **4E — Hybrid interference** | Optional event dates + modality-aware conflict rules + move/shorten previews using Phase 3. | **P1/P2** | High differentiation, optional; must not block core fixes. |
| **4F — Goals & weekly review** | One goal model (strength/rep/distance/time/consistency/event), honest progress/no false ETA, one weekly coaching focus derived from the same recommendations. | **P2** | Adds meaning over time without dashboard clutter. |
| **4G — UX, performance & release** | Adopt the proposed Home/Workout/Finish/Progress presentation, run controlled A/B measurement of lazy-loading Phase 3 sheets (import growth is a plausible contributor, not proven cause), verify 320/200%/dark/light, release. | **P1** (measurement plan in 4G; no speculative lazy-loading in 4B) | Startup regression from Phase 3 should be measured before further UI work. |

Phase 4A stays documentation-only; no 4B code is started here.

## 7. Highest-value improvements

1. **Fix A1** (10-line change): never use ACWR/advice when `hasLoad` is false;
   baseline building must win over any `recentRpes` fallback.
2. **Wire `dayVerdict` as the single day disposition** and make briefing,
   coach-qa, recommendation, today card and notifications consume it. This
   fixes B1/B2/C1 and gives future features one place to plug into.
3. **Unify effective-day resolution** (moved, skipped, week override, one-off,
   adapted, deload) so Home and coaching see the same session as the scheduler.
4. **Make deload one truth** (phase resolver) and make progression honour it.
5. **Make equipment/environment comparability consistent** across logger,
   progression, recap and coaching (E4).
6. **Read health signals from the one merged source** in risk and coach
   evidence (D2), and require an independent signal for high escalation (D3).
7. **Measure lazy loading against the Phase 3 startup regression before
   claiming a fix** — static import growth is a plausible contributor, not
   causation; use the controlled A/B in `12-performance-and-data-integrity.md`
   and avoid speculative lazy loading in 4B.

## 8. Decisions requiring owner input

See [`15-owner-decisions-and-report.md`](15-owner-decisions-and-report.md) for
the full list. The short version:

1. Confirm **4B is the next implementation milestone** and that Phase 4B may
   change the day-verdict contract and copy (no schema change expected).
2. Approve **readiness semantics**: physiology-only readiness (recommended) vs
   a context-aware readiness score; approve removing "push" language from the
   score owner.
3. Approve **risk-escalation policy**: keep ACWR/TSB as descriptive load
   signals; require a non-load signal for "high" escalation; rename
   "Overtraining risk" to descriptive copy.
4. Approve **optional event/goal model** shape (dates and target types) before
   4F, including whether event dates are strictly local and opt-in.
5. Approve **hybrid interference scope** for 4E: which imported activities
   count, whether cycling/swimming are first-class, and whether recommendations
   stay preview-only.
6. Confirm **performance approach**: no speculative lazy loading in 4B; run a
   controlled same-machine A/B measurement before claiming startup recovery.
