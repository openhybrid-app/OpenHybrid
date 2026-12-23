# 02 — Existing capability inventory

Every capability below was inspected in the 0.38.0 source. "Owner" is the
canonical calculation module; "classification" is the recommended disposition:
**KEEP** (working, retain), **EXTEND** (keep owner, add needed inputs/outputs),
**CONSOLIDATE** (one owner already exists or is needed; remove duplicate paths),
**CORRECT** (confirmed behaviour is wrong), **RETIRE** (remove from the product
path), **BUILD** (does not exist yet).

Quick index:

| # | Capability | Classification | Canonical owner(s) |
|---|---|---|---|
| 1 | Readiness | KEEP + EXTEND | `js/analytics/readiness.js`, `scoring/readiness-scoring.js` |
| 2 | Recovery | KEEP + CONSOLIDATE | `recovery-baseline.js`, `recovery-overview-model.js`, readiness |
| 3 | HRV | EXTEND | `analytics/readiness.js::hrvStatusFromRows`, `recovery-baseline.js` |
| 4 | Resting heart rate | KEEP | `readiness-scoring.js`, `recovery-baseline.js` |
| 5 | Sleep | CONSOLIDATE | `health/health-sources.js`, readiness, `recovery-baseline.js` |
| 6 | Subjective wellness | KEEP | `metrics/wellness.js`, `readiness-scoring.js` |
| 7 | Training load (sRPE) | KEEP | `metrics/training-load.js` |
| 8 | Acute/chronic load & ACWR | CONSOLIDATE + CORRECT | `brain/load_models.js`, `state.loadMetrics`, `training-load.js` |
| 9 | Muscle-specific load | KEEP | `analytics/muscle-load.js`, `volume-guide.js`, `metrics-strength.js` |
| 10 | Fatigue / risk | CONSOLIDATE + CORRECT | `brain/risk.js` |
| 11 | Strength progression | KEEP + EXTEND | `engine.js` (TI1), `workout/adaptive-progression.js` |
| 12 | RIR / RPE | KEEP + EXTEND | `workout/effort.js`, `adaptive-progression.js` |
| 13 | Estimated 1RM | KEEP | `strength/e1rm.js`, `e1rm-formula.js` |
| 14 | Exercise-specific progression | EXTEND | `engine.js`, `exercise-history.js`, `adaptiv-progression.js` |
| 15 | Plateau detection | KEEP + EXTEND | `engine.js`, `adaptive-progression.js`, `stall-list.js` |
| 16 | Deloading | CONSOLIDATE + CORRECT | `programs/phase.js`, `workout/adaptive-progression.js` |
| 17 | Return after breaks | KEEP + EXTEND | `workout/return-to-training.js`, `adaptive-progression.js` |
| 18 | Training consistency | KEEP | `dashboard-model.js`, `hybrid-score/pillars.js`, `streak.js` |
| 19 | Programme adherence | KEEP + EXTEND | `analytics/plan-progress.js`, `workout/completion-policy.js` |
| 20 | Daily recommendations | CORRECT + CONSOLIDATE | `brain/recommendations.js`, `brain/day-verdict.js` |
| 21 | Morning briefing | CORRECT + CONSOLIDATE | `brain/morning-briefing.js` |
| 22 | Coach memory & explanations | EXTEND | `coach-memory.js`, `coach-evidence.js`, `target-why.js` |
| 23 | Weekly & monthly reviews | EXTEND | `brain/weekly-review.js`, `monthly-report.js` |
| 24 | Hybrid Score | KEEP + EXTEND | `brain/hybrid-score/*` |
| 25 | Training predictions | KEEP + EXTEND | `brain/predictions.js`, `running-calcs.js` |
| 26 | Goals & personal records | EXTEND + BUILD (goals) | `prGoals`, `strength/records.js`, `strength/pr-index.js` |
| 27 | Strength/endurance interaction | EXTEND + BUILD (interference) | `analytics/hybrid-balance.js`, `metrics/hybrid-load.js` |
| 28 | Adaptive scheduling (Phase 3) | KEEP + EXTEND | `schedule/adaptive.js`, `schedule/week.js` |
| 29 | Time adaptation / adapted sessions | KEEP + EXTEND | `workout/time-adaptation.js`, `completion-policy.js` |
| 30 | Equipment profiles/environments | KEEP + EXTEND | `equipment-profiles.js`, `equipment/environments.js` |
| 31 | Substitutions | KEEP | `workout/substitution-engine.js`, `substitutions.js` |
| 32 | Garmin / Health Connect | KEEP + CONSOLIDATE | `health/health-sources.js`, `garmin.js`, `health/health-bridge.js` |
| 33 | Activity imports & manual activities | KEEP + EXTEND | `activities/model.js`, `manual-activities.js`, `training-load.js` |
| 34 | Session completion & history | KEEP + EXTEND | `completion-policy.js`, `session-status.js`, `weekly-aggregate.js` |
| 35 | Ask-the-coach Q&A | CORRECT | `brain/coach-qa.js` |

---

## 1. Readiness — KEEP + EXTEND

- **Implementation:** `buildReadinessSnapshot` reads today's wellness, latest
  merged HRV/sleep/resting-HR (stale >2 days excluded), and load baseline gate;
  `computeReadiness` combines available signals with weights HRV .27, sleep .27,
  load .23, resting HR .10, wellness .13 and redistributes across available
  signals. Confidence is purely input count (1=low, 2=moderate, ≥3=high).
- **Inputs → outputs:** state + `todayISO` → `ready`, `readyNoLoad`, baseline,
  recovery evidence, signal dates, components, evidence list.
- **Data quality / thresholds:** baseline must be `established` (28 observed
  days, 8 loaded days) before sleep/HRV/RHR/wellness read; load component uses
  ATL/CTL ratio zones (<0.5=75 … 1.5+=15); sleep hours fixed thresholds;
  HRV status thresholds; `readyNoLoad` exists to avoid double-counting load.
- **Tests:** `readiness_snapshot`, `readiness_scoring`, `readiness_single_owner`,
  `readiness_band`, `load_baseline`, `recovery_trend_e6`, `recovery_intelligence`.
- **UI consumers:** Home Today card/readiness row, Progress Readiness band,
  Recovery screens, Hybrid Score recovery pillar (via `readyNoLoad`),
  `coach-qa`, notifications/briefing (readiness line), recovery-context.
- **Duplication:** good single owner. Duplicated *consumers* of raw health data
  exist in `risk.js` and `coach-evidence.js` (see 5/10).
- **Missing connections:** no effective-day context (deload/return/adaptation);
  preparation recommendation text in `readiness-scoring.js` says "primed for
  high-intensity training or a PR attempt today" regardless of week intent.
- **Limitations:** confidence-by-count is a useful heuristic but not statistical
  certainty; fixed sleep thresholds are population heuristics; HRV baseline
  includes the latest value and can accept 2 samples.
- **Action:** keep score owner; strip coaching "push" language from the score
  owner; make presentations consume the unified day verdict; add personal
  baseline context where evidence supports it (4D).

## 2. Recovery — KEEP + CONSOLIDATE

- **Implementation:** `analytics/recovery-baseline.js` builds robust median/MAD
  baselines and status labels for HRV, RHR, sleep, soreness, mood, energy,
  motivation, perceived recovery, stress, body battery; `recovery-overview-model.js`
  builds brief/decision; `recovery-performance.js` and `readiness.js` feed the
  Recovery screen.
- **Inputs → outputs:** merged health series + wellness logs → per-metric
  deviations, sustained/meaningful/stale/conflicting status, supporting evidence,
  data gaps, practical implications.
- **Data quality:** explicitly excludes missing/stale/conflicting providers and
  avoids multiplying proprietary composites (Body Battery/stress as context
  only). Good model.
- **Tests:** `recovery_intelligence`, `recovery_metric_detail`, `recovery_performance`,
  `recovery_welcome`, `recovery_trend_e6`.
- **UI consumers:** Recovery & wellness module, Progress readiness/recovery
  metrics, Home readiness row.
- **Duplication / gap:** readiness uses simpler HRV status while recovery
  baseline uses robust stats — two explanations of the same signal; not a
  contradiction yet, but the UI can show different thresholds. Sleep/HRV readers
  are not used by `risk.js` or `coach-evidence.js`.
- **Limitations:** supporting evidence does not change the readiness score (by
  design); baselines need ~4 readings; no individual sleep-need learning.
- **Action:** keep; ensure all recovery/risk surfaces read from this evidence or
  the same merged health reader; surface "what changed" in one place.

## 3. HRV — EXTEND

- **Implementation:** `hrvStatusFromRows` computes latest ÷ mean of up to 30
  rows (including latest) with thresholds ≥1.10 elevated, ≥0.92 baseline,
  ≥0.80 suppressed, else low. `recovery-baseline.js` separately computes robust
  median/MAD meaningful change.
- **Inputs → outputs:** merged Garmin/Health Connect HRV rows → status, latest,
  mean, pct, source; recovery status separate.
- **Data quality:** requires ≥2 rows; readiness age gate max 2 days; source
  conflicts surfaced in health-sources/diagnostics.
- **Tests:** readiness tests, `recovery_intelligence`, `health`/provider tests.
- **UI consumers:** readiness evidence, recovery metrics, Home brief.
- **Duplication:** two HRV interpretations (simple ratio vs robust MAD).
- **Limitations:** 2-point "baseline" can label elevated/suppressed with no real
  history; mean includes latest; HRV varies by device/measurement window/position;
  resting HR and HRV are not interchangeable across providers.
- **Action:** keep simple status as a trend cue, require a minimum history
  (e.g. ≥7 nights) before labelling suppressed/elevated, consider log scale and
  robust median, and keep confidence explicit. Evidence supports HRV monitoring
  as one contextual signal, not a diagnosis (see 06).

## 4. Resting heart rate — KEEP

- **Implementation:** `restingHrComponent` compares today to mean of last 7
  readings (including today); deviations ≥10/6/3/0 get 15/35/60/80 else 100.
  `recovery-baseline.js` supplies robust deviation context.
- **Inputs → outputs:** dated RHR rows → component score 0–100 and evidence.
- **Data quality:** valid range 25–220 bpm, requires ≥2 readings, stale >2 days
  excluded by readiness age gate.
- **Tests:** readiness/recovery suites.
- **UI consumers:** readiness evidence, Recovery screen.
- **Limitations:** 7-day mean including today dampens a single-night deviation;
  absolute bpm thresholds ignore individual variability; source mixing is
  handled by health-sources priority (Garmin preferred) but readings from
  different devices are not flagged inside the score.
- **Action:** keep; ensure single merged source; avoid treating a single night
  as a trend (the product already requires confidence).

## 5. Sleep — CONSOLIDATE

- **Implementation:** readiness reads `latestHealthReading(state,'sleepHours')`
  from `healthSeries` (Garmin preferred, Health Connect fallback, max age 2
  days), `sleepComponent` thresholds 8.5/7.5/7/6/5 h. `risk.recentSleepAvg`
  requires 3 nights of `state.healthConnect.sleep` only (`totalHours` > 0). 
  `coach-evidence.sleepNights` likewise reads only `healthConnect.sleep`.
- **Inputs → outputs:** health rows → sleep component / sleep-debt signal /
  data completeness note.
- **Data quality:** readiness excludes stale readings; risk requires 3 nights in
  a 6-day window with latest ≤2 days old (good), but ignores Garmin daily sleep
  and other merged providers.
- **Tests:** `risk.test.js` (sleep debt/stale), readiness tests.
- **UI consumers:** readiness row/band, Recovery screen, risk card, coach
  evidence.
- **Duplication / defect:** three readers; D2 reproduces Garmin sleep visible to
  readiness but invisible to risk and coach-evidence.
- **Limitations:** fixed 8h model ignores individual need; sleep duration alone
  ignores quality/stages (present in health data but only as supporting fields).
- **Action:** read sleep only through `health/sources` in all three places;
  store personal sleep baseline; never use one bad night as a standalone
  programme rewrite (4D).

## 6. Subjective wellness — KEEP

- **Implementation:** `metrics/wellness.js` normalizes 1–5 fields (mood, energy,
  motivation, soreness, stress, perceived recovery); readiness inverts soreness
  and weights available fields; recovery-baseline keeps personal ranges; check-in
  is 30-second optional daily input.
- **Inputs → outputs:** `wellnessLog` today → wellness component/evidence,
  recovery status.
- **Data quality:** missing/unrated fields excluded; zero is only valid for
  explicit fields (no fabricated zero).
- **Tests:** readiness, recovery, home tests; wellness presence tests.
- **UI consumers:** readiness/recovery, Home check-in row/rest action, briefing
  mission on rest days, Recovery screen, Hybrid Score? (wellness feeds readiness,
  not lifestyle).
- **Missing connections:** no link from "poor sleep + low readiness + high load"
  to a concrete optional reduced session in the existing Fit/Adapt flow.
- **Limitations:** recall bias and 1–5 scale; one check-in is a prompt, not a
  diagnosis.
- **Action:** keep; use wellness as part of the single day verdict; never add a
  mandatory daily questionnaire.

## 7. Training load (sRPE) — KEEP

- **Implementation:** `metrics/training-load.js` is the canonical dated reader:
  `dayTrainingLoad` = strength session RPE (explicit `gymRpe`, else mean of set
  RPE/RIR) × duration + sum of run session RPE × duration; walks kept separate;
  manual/imported activities included if rated; `dailyLoadBreakdownTimeline`
  emits per-date strength/endurance/minutes/unrated evidence across numeric,
  archived and one-off weeks via canonical slot index; `strengthSessionRpe`
  documented.
- **Inputs → outputs:** dated slots, runSessions, run/muscle records, gymStats,
  manual activities → daily rows/load timeline.
- **Data quality:** requires RPE AND duration for sRPE; unrated durations are
  recorded as unrated minutes, never zero/inferred; walks separated; date-strict.
- **Tests:** `training_load_contract`, `load_metrics_signature`,
  `metrics_load`, `load_current_week`, `hybrid_load`, `weekly_aggregate`.
- **UI consumers:** recommendations/risk/readiness/Hybrid Score load pillars,
  hybrid-load, hybrid-balance, analytics training load views, monthly report.
- **Duplication:** `brain/load_models.js` has its own program-week aggregators
  (`strengthLoadSeries`, `recoveryCostBreakdown`, `weeklyLoadMetricsSeries`)
  alongside the dated timeline. They share `dayTrainingLoad` for numeric weeks
  but **omit archived/imported/one-off work** for series/balance.
- **Limitations:** sRPE depends on optional RPE, duration and self-report;
  unrated sessions are invisible to load-based ACWR; imported activities without
  RPE contribute minutes but not load.
- **Action:** keep the dated timeline as the one source for all training-load
  and ACWR consumers; replace program-week series in Hybrid Score / balance
  where they claim "current training".

## 8. Acute/chronic load & ACWR — CONSOLIDATE + CORRECT

- **Implementation:** `recomputeLoadMetrics` applies daily EWMA (ATL λ=2/8,
  CTL λ=2/29 ≈ 28-day time constant) over `dailyTrainingLoadTimeline`; stored on
  every save (`state.loadMetrics`). `trainingLoadStatus` labels zones; risk,
  recommendations, readiness, Hybrid Score load pillar read `state.loadMetrics`.
  Separately `programWeekLoadBalance` computes current program-week total vs mean
  of up to 4 prior loaded program weeks, returned as `model.balance`.
- **Inputs → outputs:** daily timeline → `{atl, ctl}`; ACWR `atl/ctl`.
- **Data quality:** load interpretation gated by `buildLoadBaselineEvidence`
  (28 observed days / 8 loaded days); stale/long gap = `returning`. Exceptions:
  `generateRecommendation` ignores `hasLoad` when 2 RPEs exist (A1);
  `recoverySignalForState` correctly requires baseline.
- **Tests:** `load_baseline`, `load_metrics_signature`, `brain_load_models`,
  `training_load_contract`, `load_current_week`, `risk`, `day_verdict`.
- **UI consumers:** recommendation, risk, readiness load component, Hybrid
  Score, training load analytics, status chips, coach evidence.
- **Duplication / mismatch:** two ACWR constructions (daily EWMA 7/28 vs program
  week 4-week mean) and `weeklyLoadMetricsSeries` program-week EWMA; only the
  stored daily loadMetrics is used by coaching. The 28-day CTL differs from
  TrainingPeaks/Intervals 42-day CTL (Garmin uses 28-day for ACWR).
- **Limitations / evidence:** ACWR bands are arbitrary heuristics; conceptual
  and mathematical-coupling critiques (Impellizzeri 2020; Lolli 2019) mean ACWR
  must not be framed as injury prediction. Missing load is unknown, not 0.
- **Action:** one dated load owner for all ACWR consumers; explicit baseline
  gate everywhere; rename descriptive copy; require corroboration before high
  escalation; document the 7/28 EWMA choice.

## 9. Muscle-specific load — KEEP

- **Implementation:** `analytics/muscle-load.js`, `volume-guide.js`,
  `metrics-strength.js` (`weeklyVolumeByMuscle`, `calendarVolumeByMuscle`) and
  `muscles.js` derive muscle credits/sets from the canonical exercise muscle
  map and completed working sets; volume-guide compares focus muscles against
  weekly ranges and planned work; body map reuses credits.
- **Inputs → outputs:** completed sets + catalog muscle map + plan prescriptions
  → per-muscle sets/volume, recovery/status labels, heat map, volume guide.
- **Data quality:** warm-ups/incomplete excluded; unknown exercises use exact
  name identity; recovery status is heuristic from recent exposure (not
  physiological measurement).
- **Tests:** `muscle_load`, `volume_guide`, `bodyweight_strength`, progress
  analytics.
- **UI consumers:** Home muscle map / volume guide, Progress Muscles band,
  session recap muscles, quick-builder recent exposure.
- **Missing connections:** muscle-specific load is not used by recommendation
  verdict or progression (e.g. "quads still fatigued" is decided by
  Fitbod-style heuristics; OpenHybrid only deprioritises in quick-builder).
- **Limitations:** muscle activation estimates are simplified; no EMG/volume
  equivalence claims; recovery label is exposure-based.
- **Action:** keep; if 4E adds interference, reuse muscle exposure rather than
  inventing a second fatigue model.

## 10. Fatigue / risk assessment — CONSOLIDATE + CORRECT

- **Implementation:** `brain/risk.js::assessOvertrainingRisk` scores signals:
  `acwrSpike` (3), `deepFatigue` (2), `lowReadiness` (2), `sleepDebt` (2),
  `scoreSlide` (2), `acwrElevated` (1), `readinessDip` (1), `highRpeStreak` (2);
  high ≥4, watch ≥2; load signals gated by baseline; readiness signals require
  high confidence; high risk gets acknowledgement UI and briefing suppression.
- **Inputs → outputs:** dashboard model/load/ready + state sleep/weeks/Hybrid
  Score history → level, score, signals, headline/advice, deloadPlanned.
- **Data quality:** baseline gate; readiness confidence; sleep used only when 3
  recent nights exist; stale excluded. **Defect D2:** sleep only from
  `healthConnect.sleep`, not merged source.
- **Tests:** `risk`, `load_baseline`, `recovery_*`, `progression_consistency`.
- **UI consumers:** Home overtraining card + briefing suppression, coach-qa
  ("am I overtraining?"), recovery-context (`ignoreSignals` excludes
  `highRpeStreak`/`scoreSlide`), strength-insight (uses recoverySignal).
- **Duplication / double counting:** `deepFatigue` and `acwrSpike/Elevated`
  come from the same daily sRPE series; readiness includes the load component
  when baseline sufficient but `lowReadiness`/`readinessDip` add another 2/1
  points. ACWR spike + TSB debt alone reaches high (D3 reproduced).
- **Limitations / evidence:** risk labels infer fatigue, not injury or medical
  state; no diagnostic claim is defensible. The current advice text says "may
  help reduce injury risk" — phrase as load-management guidance, not prediction.
- **Action:** keep the multi-signal owner and acknowledgement UX; require at
  least one independent non-load signal for high; cap load-only score at watch;
  read sleep from merged source; rename "Overtraining risk" to descriptive
  "High fatigue load" copy unless medical review explicitly approves.

## 11. Strength progression — KEEP + EXTEND

- **Implementation:** two existing evaluators:
  - **TI1 strict barbell** path in `engine.js` (`evaluateProgressionDecision`):
    authored barbell lift in a resolved programme day, exact prescription/target
    matching, uniform weighted reps + `tr`, effort target, return staging,
    repeated-miss plateau, recovery high/watch hold, linear/double progression.
  - **Adaptive evaluator** `workout/adaptive-progression.js::evaluateAdaptiveProgression`
    for non-barbell/custom work: weighted DB/cable/machine, bodyweight, assisted,
    banded, time, distance; validates set facts, load modes/ladders, equipment
    step policy (compound reference 10% / isolation 5%, max 20/10%),
    setup identity, history comparability, effort targets, return stage,
    recovery high/watch hold, repeated stall (3 comparable sessions over
    14–56 days), deload guard (parameter currently never passed).
- **Inputs → outputs:** programme target, stored sets, history rows,
  setup/tuning/ladder, effort target, recoverySignal, date → decision
  (`load-up`, `rep-up`, `hold`, `reduce-load`, `reduce-assistance`,
  `insufficient-evidence`, `uncomparable`, `returning`, …) with rationale,
  confidence, evidence.
- **Data quality:** strict validation of set facts, load mode, convention,
  setup, prescription; missing/invalid ratings neutral; never fabricates load.
- **Tests:** `adaptive_progression`, `progression_consistency`,
  `progression_evidence`, `progression_preferences`, `recommendation_fit`,
  `engine`, `home_strength_insight`, `stall_list`.
- **UI consumers:** cockpit diagnostic/progression, previous session targets,
  session recap receipt projection, Home strength insight, Progress stall list,
  exercise details.
- **Duplication / gaps:** deload rules differ from phase owner (E5/E5b);
  environment stamp not filtered (E4); week override blueprint used in engine
  but not Home (E6); adaptive `plannedDeload` branch has no caller; logger uses
  equipment profile in previous-values but engine does not.
- **Limitations:** no velocity data; RIR self-report uncertainty; plate/equipment
  ladder granularity; history requires exact authored context; intentionally
  strict (prefers hold over guess).
- **Action:** keep both evaluators; fix comparability (environment) and wire
  one deload/effective-day truth; improve rationale/confidence display; do not
  loosen validation.

## 12. RIR / RPE — KEEP + EXTEND

- **Implementation:** `workout/effort.js` reads RIR/RPE/failure with invalid and
  contradictory pairs neutral; `adaptive-progression.js` validates per-set
  effort and `evaluateEffortTarget`; logger UI supports optional RIR/RPE per set;
  intensity mix shows recorded effort bands.
- **Inputs → outputs:** set RIR/RPE/failure + target RIR/RPE → effort status
  (easier/on-target/harder/mixed/unrated, failure count).
- **Data quality:** missing = unknown, never zero RIR; invalid/conflicting =
  neutral; failure flag conflicts handled.
- **Tests:** adaptive progression effort tests, intensity mix, set validation.
- **UI consumers:** set sheet/picker, progression rationale, recap effort,
  analytics intensity mix, risk high-RPE list, recovery exclusions.
- **Limitations / evidence:** RIR estimates are imperfect and vary by load,
  exercise, experience and fatigue; treat as subjective context, not failure
  classification; avoid requiring ratings for progress.
- **Action:** keep validation; surface "unrated" honestly; do not make RIR
  mandatory; use confidence weighting when ratings are sparse.

## 13. Estimated 1RM — KEEP

- **Implementation:** `strength/e1rm.js` uses Epley from `e1rm-formula.js`,
  bounded to `MAX_E1RM_REPS`; excludes high-rep/bodyweight/assisted/banded/
  conditioning; `strength/records.js`, `pr-index.js`, dashboard `big3` and
  weekly-review PR logic reuse estimates; first-ever lift is not a PR.
- **Inputs → outputs:** completed working set → e1RM estimate, PR flags, best
  per lift/week.
- **Data quality:** strict decimal/integer parsing, ineligible sets omitted,
  same-basis/calculation cohort comparability; no estimate from high reps.
- **Tests:** `strength_records`, `pr_index`, `pr_count_consistency`,
  `exercise_pr_label`, `vdot`, `pr_*`, dashboard tests.
- **UI consumers:** Home big-3, Progress Strength/Exercises, recap PRs, share
  cards, predictions, stall list, hybrid score strength pillar.
- **Duplication / limitations:** numeric weekly series (program weeks only) in
  `metrics-strength.js` vs calendar series in `strength-calendar.js`; Hybrid
  Score strength pillar uses program-week series (misses imported/archived
  history). Epley is a directional estimate, not a measured max.
- **Action:** keep; present as "est. 1RM"; align Hybrid Score/pillar series
  with dated calendar data where product claims all-history.

## 14. Exercise-specific progression — EXTEND

- **Implementation:** as #11; identity resolution via `exercise-history.js`
  (catalogue aliases/custom previous names), setup buckets via `setup-id.js` and
  `exercise-setups.js`, equipment increments/ladders via `equipment-profiles.js`,
  per-exercise progression preference via `exercise-progression.js`.
- **Inputs → outputs:** history rows scoped by activation/program/day/setup;
  suggestion decision per lift.
- **Data quality:** setup filters; origin/substitution rejection; prescription
  matching; equipment steps bounded.
- **Tests:** progression tests, setup/profile/environment tests,
  `substitution_engine`.
- **UI consumers:** logger, recap, Home insight, analytics detail/stall.
- **Gaps:** equipment environment not applied (E4); one-off/activation scope
  mostly explicit; week override and deload truth (E5/E6); adapted session
  currently holds (preserved E3) but the reason shown to athlete should say
  "adapted session — no automatic change" rather than generic "insufficient
  evidence".
- **Limitations:** exact-name/catalogue identity; no automatic transfer across
  substituted or different-equipment exercises (correct); different gyms can
  have different machine leverage/weight stacks.
- **Action:** add environment comparability to all progression/recap/coaching
  reads; retain strict no-transfer rule; make adapted hold copy explicit.

## 15. Plateau detection — KEEP + EXTEND

- **Implementation:** TI1 repeated miss (3 same-ceiling complete occurrences in
  14–56 days, latest e1RM not >1% better, same weight/basis/convention, minimum
  < target high); adaptive repeated stall (3 comparable misses, or rising reps
  inside range not stalled; hard effort + fatigue → reduce load or review
  volume); `stall-list.js` reuses engine diagnostic; `strength-insight` surfaces
  repeated misses and near-failure streaks.
- **Inputs → outputs:** comparable occurrence rows + current target → stall
  boolean/reason/evidence; Progress stalls list; Home coaching action.
- **Data quality:** requires finished, comparable, complete occurrences; ignores
  non-matching prescriptions/adaptations (good); window bounds.
- **Tests:** progression suites, `stall_list`, `home_strength_insight`.
- **Duplication:** repeated-miss logic exists in both TI1 and adaptive paths
  (different shapes by design); `stall-list` uses label-only deload check.
- **Limitations:** a single poor session is not a plateau (correct); missing/
  unrated effort weakens conclusion; no fatigue-independent trend model; not a
  diagnosis.
- **Action:** keep; ensure deload/applied-deload suppresses stall list; display
  "one off day — no change" vs "repeated — consider …" clearly; add scenario
  coverage for isolated failure, repeated failure, improving reps.

## 16. Deloading — CONSOLIDATE + CORRECT

- **Implementation:** `programs/phase.js::resolveProgramPhase` is the richest
  phase resolver: `modifier.deload===true`, label classification
  (deload/recovery/reduced-load), or `state.deloadApplied===week`. Consumers:
  recommendation, dayVerdict, Hybrid Score config, Recovery risk copy,
  recovery-context? (risk); **but** `schema.isDeloadModifier` (flag or any
  "deload" word), `engine.isPlannedDeloadLabel` (leading "Deload", excluding
  "Deload if"), `strength-insight.isDeloadWeek` (leading "Deload"),
  `stall-list` (leading "Deload"), `workout/adaptive-progression` `plannedDeload`
  (never passed), `hybrid-score/config.isDeloadWeek` (any "deload" in label)
  each have their own rule.
- **Inputs → outputs:** program weekly modifier + state.deloadApplied → phase
  kind/label/isDeload; downstream copy/suppression.
- **Data quality:** label-based heuristics; conditional "Deload if…" must not
  trigger; applied deload must count.
- **Tests:** `program_phase`, `plan_deload`, `block_deload`, `lighter_week`?
  (no `lighter-week` test name in list; `block_deload*`), `day_verdict`,
  `progression_consistency`, adaptive progression deload tests.
- **UI consumers:** Home today/context/Hybrid Score, recommendations, briefing,
  strength insights, stall list, block/lighter-week tools, progression.
- **Defect:** E5/E5b — flagged `deload:true` with label "Recovery week" or
  applied `deloadApplied` is deload to phase owner but progression still
  suggests next slot; recommendation/briefing differ from progression.
- **Limitations / evidence:** deload evidence is sparse/low certainty (expert
  Delphi consensus, surveys); product heuristic is reasonable: reduced volume
  while preserving some intensity, never push on deload, do not silently rewrite
  programme.
- **Action:** export one `resolveDeloadContext`/phase resolver and use it
  everywhere (phase/label/flag/applied); wire progression guard; keep plan
  preview/undo for deload changes.

## 17. Return after breaks — KEEP + EXTEND

- **Implementation:** `workout/return-to-training.js` scans app-origin sessions
  (imported-only not proof of inactivity), thresholds `PROGRESSION_RETURN`:
  15 days ease-back, >41 days restart; consistent recent trainers get gentler
  reduction; deload week not doubled; choices resume/reduce weight/sets/lighter
  session/repeat week/manual; optional `returnPlan` and `week.returnAdjustments`
  with Undo; progression `progressionReturnStage` mirrors thresholds for
  automatic ease-back/restart; strength-insight has a 14–41 day return action.
- **Inputs → outputs:** dated app sessions + programme context → analysis,
  recommended percentages/sets, choices, stored optional plan; per-lift return
  profile considers equipment change/new exercise.
- **Data quality:** app-origin vs imported distinction; restored backup
  evidence note; date-strict; no illness/injury inference; no automatic rewrite.
- **Tests:** `return_to_training`, adaptive progression return tests,
  `progression_consistency`, `phase3` rehearsal.
- **UI consumers:** Train landing return row, return sheet, logger suggested
  load reduction, progression ease-back/restart.
- **Gaps:** daily briefing/coach-qa/model rec don't read `returnPlan` or
  `returnAdjustments`; high readiness could still say push during ease-back;
  strength-insight uses 14 days while progression uses 15 (inconsistent
  boundary) and docstring says ">21 days".
- **Limitations / evidence:** 15/41 thresholds are conservative heuristics, not
  validated cut-offs; detraining magnitude varies by training status, age,
  duration (Bosquet 2013).
- **Action:** keep; align thresholds and make verdict/briefing aware of active
  return adjustment; label as conservative guidance; never infer illness.

## 18. Training consistency — KEEP

- **Implementation:** dashboard model computes week-to-date and whole-week
  consistency from stored slots, plus workout quality (`workoutQuality`),
  `consistencyPillar` blends baseline adherence + scheduled-to-date + streak +
  quality haircut; `streak.js` and `streak-calendar.js` handle planned rest
  neutral, freezes, activation-aware rest days.
- **Inputs → outputs:** week plan + logged sets/runs + dates → counts, pct,
  streak; Hybrid Score consistency pillar.
- **Data quality:** modality-aware (`requiredLogged`), warm-ups excluded,
  planned rest neutral, dates strict, streak freeze explicit.
- **Tests:** `hybrid_score_consistency_todate`, `hybrid_score_partial_week`,
  `streak_freeze`, `streak_rest_days`, `cross_surface_weekly_progress`.
- **UI consumers:** Home week rail/streak, Progress consistency, Hybrid Score,
  weekly review.
- **Limitations / gap:** consistency counts from base programme days, not
  effective week override/skipped/moved; one-off sessions are not programme
  adherence (correct) but may still affect streak (check scenario). 
- **Action:** keep; feed effective schedule/skips so consistency matches
  weekly review.

## 19. Programme adherence — KEEP + EXTEND

- **Implementation:** `completion-policy.js::evaluateSessionCompletion` is the
  canonical rule: planned slots resolved from effective week-override blueprint,
  substitution links, set plans, warmups; run/walk distinction; adapted flags;
  `planProgress.plannedDayProgress` applies modality-aware "did the plan
  happen?" for Home/Plans/Pulse; weekly-review uses `scheduledDayForDate` +
  `plannedDayProgress`.
- **Inputs → outputs:** state, programme, week/day → outcome, requiredLogged,
  finished, planned/actual set counts, adapted metadata, progress label.
- **Data quality:** explicit finished lifecycle; linked substitution accepted;
  unplanned added work counted in totals but not prescribed completion;
  adapted expectedSets respects set plan.
- **Tests:** completion/finish review, `time_adaptation`, `program_progress`,
  `weekly_review`, `pulse`, `cross_surface_weekly_progress`.
- **UI consumers:** Home Today card, Week rail, Plans, Pulse, Weekly review,
  session summary, progression.
- **Gaps:** Home Today card's title/classification and recommendation use
  `program.days` base rather than effective blueprint (E6); skipped/moved-away
  handling differs between Home and weekly review (E1/E2). One-off/return
  adjustments lack a unified effective-day resolver.
- **Limitations:** a run on a lifting day is history but not plan completion
  (correct); missed session never advances progression (correct).
- **Action:** keep `completion-policy`; expose an effective-day record built
  once for all surfaces (session type, title, done state, adaptation, schedule
  status, overrides).

## 20. Daily recommendations — CORRECT + CONSOLIDATE

- **Implementation:** `brain/recommendations.js::generateRecommendation`
  classifies today's planned session from `activeProgram.days[selectedDay]`;
  uses `state.loadMetrics` ATL/CTL with baseline gate; branches for session
  done / rest / deload / ACWR zones / high RPE streak; advice copy in
  `buildAdvice`.
- **Inputs → outputs:** state, days, program, selectedDay, todayISO → severity,
  badge, headline, advice, sessionLabel, acwr, status.
- **Data quality:** baseline gate intended; **defect A1** `hasData = hasLoad ||
  recentRpes.length >= 2` lets 2 RPEs bypass gate and acwr=0 falls into
  "ramping up"/Detraining. **Defect E1/E2/E6:** uses base programme day and
  ignores moved-away/skipped/week override; ignored during active one-off and
  return adjustments.
- **Tests:** `brain_recommendations`, `load_baseline`, `day_verdict`,
  `home_brain_consistency`, `recommendation_fit`.
- **UI consumers:** dashboard model rec, Today card guidance, cockpit status
  (`updateCockpitCoaching`), coach evidence, Home insight, notifications.
- **Duplication:** overlaps `dayVerdict`, readiness recommendation, coach-qa,
  Hybrid Score topOpportunity action.
- **Action:** fix A1 first; make recommendation a consumer of the unified day
  verdict/effective day; keep one deterministic precedence (see 08).

## 21. Morning briefing — CORRECT + CONSOLIDATE

- **Implementation:** `brain/morning-briefing.js::buildMorningBriefing` composes
  greeting, context, score line, readiness line, optional forward projection
  ("train and it rises to X" via simulated score), streak risk, coach memory,
  deload note, session summary, mission, coach line/evidence, deferred flag
  when overtraining card is active; `briefingToText` for push.
- **Inputs → outputs:** state, dashboard model, Hybrid Score, projection,
  programme, selectedDay, now, firstSession, overtrainingActive, days →
  structured briefing + text.
- **Data quality / gaps:** session label from `model.rec`; deload note from
  phase; **defect B1** mission ignores deload and says push at high readiness;
  session title/`bp` uses base `program.days`; moved/skipped/adapted/one-off/
  return not understood; projection only when caller passes it (Home passes
  null; notifications passes real projection).
- **Tests:** `morning_briefing`, `load_baseline`, `home_brain_consistency`,
  `error_observability`, `notifications`, `coach_evidence`, `coach_memory`.
- **UI consumers:** Home briefing/insight/memory/streak card, notifications
  (`composeMorningReminder`), Today card evidence.
- **Duplication:** mission/advice duplicate `recommendations` and `coach-qa`.
- **Action:** make briefing mission/coach read the unified verdict; never push
  on deload/return/rest; align with effective day; use consistent projection.

## 22. Coach memory & explanations — EXTEND

- **Implementation:** `coach-memory.js` produces one true historical line (PB,
  monthly high, strong-week run, longest streak); `coach-evidence.js` builds
  bullets from load/readiness/working sets/running distance + sleep completeness
  and "what clears it"; `target-why.js` explains progression target rationale
  and formatted source; progression decisions carry confidence/evidence.
- **Inputs → outputs:** state/model/rec/today → concise memory/evidence bullets;
  progression diagnostic → why/source line.
- **Data quality:** all lines from stored data; no invented history; evidence
  uses shared aggregates. Sleep completeness still reads only Health Connect
  (D2 family).
- **Tests:** `coach_memory`, `coach_evidence`, `progression_evidence`,
  `target_why`/home insight tests.
- **UI consumers:** Home insight/evidence disclosure, cockpit why lines, recap,
  weekly review evidence.
- **Gaps:** no unified evidence object per recommendation (currently coach
  evidence and recommendation produce overlapping inputs); no "confidence
  reason" for progression beyond low/moderate; no dismissal memory/override
  state.
- **Action:** extend evidence to name source, freshness, confidence and what
  would change it; use for dismissal/override and "why" disclosures.

## 23. Weekly & monthly reviews — EXTEND

- **Implementation:** `weekly-review.js` uses calendar-week totals from
  `weekly-aggregate`, planned-day adherence via `scheduledDayForDate` +
  `plannedDayProgress`, PRs from calendar e1RM, score arc from history, and one
  coaching action from `strength-insight` (`selectCoachingAction`) for the live
  week. `monthly-report.js` builds calendar-month and trailing 4-week/12-month
  rollups using `computeDashboardModel`, `datedSessions`, `buildPredictions`,
  CTL trend. `block-review.js` and `year-review.js` add period reviews.
- **Inputs → outputs:** state/days/program/date → totals, deltas, adherence,
  PRs, arc, coaching action, projections.
- **Data quality:** calendar-week correct (independent of currentWeek); live
  week only gets plan/score arc/coaching; historical selections observational;
  planned days modality-aware.
- **Tests:** `weekly_review`, `weekly_review_view`, `monthly_report`,
  `block_review*`, `year_review*`, `sync`/cross-surface tests.
- **UI consumers:** Progress Reviews band/Weekly review/Monthly report/Year
  review, share cards, notifications summary.
- **Gaps:** weekly-review `plannedProgress` passes base `plan.days[scheduled.day]`
  rather than week-effective blueprint (same E6 family); `selectCoachingAction`
  has its own deload/return/missed logic and doesn't read the unified verdict;
  no goal progress or multi-week trend narrative; no explicit "what next week"
  coaching beyond one strength action.
- **Limitations:** linear trend projections with R²/horizon suppression (good);
  no causal claims.
- **Action:** keep calendar owners; feed from unified effective-day/verdict;
  add goal progress and one weekly focus (4F).

## 24. Hybrid Score — KEEP + EXTEND

- **Implementation:** `computeHybridScore` composes 8 pillars (consistency,
  recovery via `readyNoLoad`, strength, endurance, load/balance, momentum,
  body, lifestyle) with goal-dependent weights; provisional onboarding priors
  displayed but not counted as real confidence/XP; deload weighting shifts
  toward recovery/consistency; additive contributions sum to score−50; history
  recorder idempotent per day, XP milestones; `projectScore` simulates completing
  today's session through the real engine.
- **Inputs → outputs:** dashboard model/state/days/program → score, band,
  confidence, pillars, drivers, recommendation, momentum, delta/breakdown.
- **Data quality:** empty pillars dropped/renormalized; provisional priors not
  counted in confidence; readiness load excluded via readyNoLoad (good);
  momentum reads stored history; no score for provisional-only days recorded.
- **Tests:** `hybrid_score`, `hybrid_score_*` (partial week, consistency to-date,
  project, share), `strength_pillar_e8`, `recovery_trend_e6`,
  `onboarding_provisional_score`.
- **UI consumers:** Home compact score row/celebration, Progress gauge/dials,
  share card, notifications, coach-qa, briefing.
- **Duplication / limitations:** load pillar `recoveryCostBreakdown` uses
  program-week numeric series (misses imported/archived/one-off work and can
  disagree with calendar balance); strength/endurance pillars also use program
  week series; momentum may include today's updated history entry; `loadPillar`
  reward curve encodes ACWR heuristics as score; body/lifestyle are self-reported
  or wearables only.
- **Action:** keep score composition and honesty; align series with dated
  calendar data; avoid double-counting recovery/load; keep provisional priors.

## 25. Training predictions — KEEP + EXTEND

- **Implementation:** `predictions.js` linear least-squares trend over last 6
  non-zero weekly points, requires ≥3 points, computes R² and confidence level;
  `weeksToTarget` only when improving and horizon by confidence (high 78 wk,
  moderate 26, low 8); strength projections to next 10-unit plate above e1RM;
  running 5k targets from VDOT/threshold or recent pace; `running-calcs` race
  predictors from threshold; `topPredictionLine` for share/briefing.
- **Inputs → outputs:** calendar/program series + threshold pace → projections,
  target, ETA weeks, confidence, note.
- **Data quality:** honest null when insufficient/flat/inconsistent; dated
  history preferred; VDOT from manual threshold or best recent run; high-rep
  excluded from strength e1RM.
- **Tests:** `predictions`, `vdot`, running metric tests.
- **UI consumers:** Progress projections, Monthly report, share, briefing (when
  provided).
- **Gaps:** no goal-aware progress model (only next round-number plate / next
  5k bracket); no event target date; no strength-endurance tradeoff projection;
  ETA still linear extrapolation despite confidence gating.
- **Limitations / action:** keep conservative gating; add goals layer that shows
  range/uncertainty and "not enough consistent data" instead of false dates
  (4F); never promise an ETA from 3 noisy weeks.

## 26. Goals & personal records — EXTEND (goals) / KEEP (PRs)

- **Implementation:** `prGoals` (per-lift target weight) edited in athlete
  profile; `targetWeight` + `rateGoal`; `thresholdPaceSeconds`; exercise PRs and
  estimated 1RM records via `strength/records.js`, `pr-index.js`, share; weekly
  PRs; monthly/quarterly goals absent. No unified goal object or progress
  surface beyond weight/body and PR chips.
- **Inputs → outputs:** stored goal maps + logs → progress numbers; PR flags.
- **Data quality:** PR requires prior history; e1RM eligibility strict; goals
  converted with weight unit canonicalization; no fabricated completion dates.
- **Tests:** `pr_*`, records, bodyweight, profile/settings tests.
- **UI consumers:** athlete profile goals, Progress records, share cards,
  dashboard big-3, Hybrid Score body pillar? (targetWeight used in bodyweight
  card/guide).
- **Gaps:** no rep target, running distance/time target, consistency target,
  event preparation target or hybrid goal; no goal coaching in daily verdict or
  weekly review; `prGoals` shown as stat only.
- **Limitations:** bodyweight goal progress is noisy; strength target progress
  from e1RM is directional.
- **Action:** build one additive `goals` model (local, opt-in, schema-additive
  with validation/import/export/migration tests) in 4F; keep PR owners as-is.

## 27. Strength/endurance interaction — EXTEND (descriptive) + BUILD (4E)

- **Implementation:** `analytics/hybrid-balance.js` computes calendar-week
  strength vs endurance share using sRPE when all timed sessions have RPE, else
  minutes; `metrics/hybrid-load.js` reports separate resistance/conditioning/
  external-sport/high-intensity dimensions with missing≠zero; Hybrid Score load
  pillar includes a 50/50 balance term for hybrid goal; Home balance card uses
  `buildHybridBalance`. Load timeline includes manual activities and external
  activity sessions (motorised excluded from human distance).
- **Inputs → outputs:** dated slot timeline + activity history + recordings →
  modality split, load/minutes, high-intensity minutes, external sport context.
- **Data quality:** no mixing of unrated sRPE/minutes without labelling; motorised
  never treated as human-powered; walks separate; day formula single owner.
- **Tests:** `hybrid_balance`, `hybrid_load`, `training_load_contract`,
  `muscle_load`.
- **Gaps:** no interference rules/conflict detection; no schedule awareness of
  long run vs heavy squats, intervals after lower-body; no event/race date;
  cycling/swimming/manual activities contribute load/minutes but are not used to
  adjust strength or vice versa; "balance" 50/50 target is a heuristic that may
  not fit strength- or endurance-focused goals (Hybrid Score handles goal, Home
  card shows split neutrally).
- **Limitations / evidence:** concurrent training meta-analyses show maximal
  strength/hypertrophy generally compatible; explosive/power performance shows
  modest interference especially same-session; running vs cycling differences
  context-dependent. Avoid universal interference rules or injury prediction.
- **Action:** keep descriptive owners; build optional, explainable, preview-only
  interference suggestions (4E) powered by modality load, session timing and
  user event dates—not duration equality.

## 28. Adaptive scheduling (Phase 3) — KEEP + EXTEND

- **Implementation:** `schedule/adaptive.js` models fixed/flexible/rotating/
  hybrid preferences, unavailable/recovery/preferred days, fixed commitments,
  missed/unfinished sessions, ranked options (complete today, move date, shift
  remaining, skip, continue/resume), preview/apply with undo snapshots; reuses
  `schedule/week.js` (`weekSchedule`, `weekScheduleMeta`, move/undo/skip,
  `scheduledDayForDate`), `completion-policy`, `weekOverrides`.
- **Inputs → outputs:** state/program/preferences/today → week plan slots,
  conflicts, missed sessions, options, preview changes, applied overrides.
- **Data quality:** fixed activities never moved; conflicts surfaced; history/
  progression never rewritten; skips recorded as metadata; undo snapshot.
- **Tests:** `adaptive_schedule`, `week_schedule`, `program_schedule`,
  `phase3` browser checks.
- **UI consumers:** Train landing schedule sheet/missed row, week panel, Home
  Today card (moved handling), plan calendar, notifications reminder plan.
- **Gaps:** Home/coaching doesn't consume skipped/effective week (E1/E2/E6);
  `buildAdaptiveWeekPlan` uses override blueprint but gates on base
  `hasPlan(program, day)`; rotating preferences only affect planning surfaces
  when applied as explicit schedule entries; coaching missed-session logic in
  `strength-insight` has its own scan.
- **Limitations:** heuristics for ranking/free dates are conservative; no auto
  reschedule (good); fixed activities stay anchors.
- **Action:** keep preview/undo model; expose one effective-day resolver that
  reads schedule/override/skip/move and feeds every surface.

## 29. Time adaptation & adapted sessions — KEEP + EXTEND

- **Implementation:** `time-adaptation.js` estimates time from prescribed sets,
  rest tiers/overrides, setup, transitions, warm-up allowance, supersets and
  history; `buildTimeAdaptation` previews set trimming/accessory removal/order/
  supersets with priority scoring; refuses impossible windows honestly;
  `applyTimeAdaptation` mutates unstarted scaffold only, records session plan +
  `sessionAdaptations` snapshot; restore preserves completed sets;
  `completion-policy`/`session-status`/`exercise-history` mark `adapted`,
  `adaptationKind`, original/adapted sets; progression treats set-count mismatch
  as uncomparable (preserved E3).
- **Inputs → outputs:** state, programme, week/day, available minutes, pins →
  estimate, feasibility, changes, preview; applied metadata.
- **Data quality:** completed work immutable; intensity never increased;
  warm-ups/rest retained; impossible cases rejected; adapted recorded separately
  from missed target.
- **Tests:** `time_adaptation`, `completion`, `session_status`, phase 3 browser.
- **UI consumers:** cockpit Fit control/sheet/notice, finish review, history/
  recap adapted label, progression (hold).
- **Gaps:** Home recommendation/briefing don't know today is adapted or return
  adjusted; progression's hold reason copies "insufficient evidence" for
  adapted sets instead of naming the adaptation; return-adjusted sets also
  become adapted but no coaching awareness.
- **Limitations:** time estimates are heuristics; duration includes only
  prescribed work; history duration not copied blindly.
- **Action:** keep; make effective day include adaptation/return flags so
  verdict copy explains "adapted session — progression held by design".

## 30. Equipment profiles & environments — KEEP + EXTEND

- **Implementation:** `equipment-profiles.js` stores multiple gym profiles
  (equipment flags, plates, dumbbell ladders, machine stacks, increments, notes,
  per-exercise setups, preferred substitutions); `equipment/environments.js`
  supports temporary/persistent session switches, stamps completed sets with
  `equipmentProfileId`, restores temporary profile, filters history helpers;
  `exercise-history.js` supports optional `equipmentProfileId` filter (excludes
  different stamped gym, keeps legacy unstamped rows); logger previous values
  pass both `setupId` and session equipment profile.
- **Inputs → outputs:** settings profiles + per-session switch → equipment
  catalog/plate math/increment; set stamps; filtered history.
- **Data quality:** temporary switch recorded on week, stamp immutable; machine
  notes profile-scoped never copied; original equipment on historical sets.
- **Tests:** `equipment_profiles`, `equipment_environments`, `exercise_setups`,
  phase 3 browser checks.
- **Gaps:** progression engine, session recap next-session projection, strength
  insight, stall list, volume? do **not** pass `equipmentProfileId`; only the
  logger's previous-value lookup uses it (confirmed E4). `filterHistoryForEnvironment`
  helper is unused. Temporary gym switch during a workout can stamp mixed
  profiles; progression currently doesn't detect environment mismatch because
  ignores stamp.
- **Limitations:** profiles are manual identity, no location/GPS; machine
  stack/lever differences make cross-gym load comparison unreliable.
- **Action:** make environment identity part of the shared compatibility context
  used by every progression/recap/coaching reader; never silently carry load
  across profiles.

## 31. Substitutions — KEEP

- **Implementation:** `substitutions.js` catalogue alternatives + per-exercise
  preferences; `substitution-engine.js` ranks candidates by movement pattern,
  primary/secondary muscles, equipment, objective, familiarity, accepted
  history, preferences/exclusions; honest difference lines and own-history
  starting weights; never transfers source load; session/persistent
  substitution metadata (`liftMeta.origin`, `replaces`, `alternativeFor`);
  completion policy accepts explicitly linked substitutions; progression rejects
  origin substitutions from auto-change.
- **Inputs → outputs:** exercise + state/profile/context → ranked alternatives
  with reasons, differences, own-history or conservative start; applied swap.
- **Data quality:** no equivalence claims; equipment availability; completed
  sets preserved; history identity resolved by explicit catalogue aliases.
- **Tests:** `substitution_engine`, `substitutions`, phase 3 browser.
- **UI consumers:** cockpit swap sheet, session picker, quick-builder,
  completion summary.
- **Limitations:** ranking weights heuristics; catalogue coverage limits; no
  auto load transfer (correct); substituted sets not comparable to original
  prescription (correct).
- **Action:** keep; ensure effective-day/progression rationales name substitution
  when it affects hold.

## 32. Garmin / Health Connect integration — KEEP + CONSOLIDATE

- **Implementation:** `health/health-sources.js` merges Garmin daily and Health
  Connect series by date with source priority (Garmin default, configurable
  `healthSourcePriority`), labels source, reports conflicts/staleness and never
  averages; `health/health-bridge.js` native Health Connect bucket merge;
  `garmin.js`/`garmin-sync.js` imports Garmin activities/health; `activities`
  import parsing; readiness/recovery consume merged series; risk/coach-evidence
  still read legacy Health Connect arrays (D2).
- **Inputs → outputs:** native/API/Garmin daily records → dated health readings
  with source metadata; activity imports.
- **Data quality:** no synthetic averages; stale excluded; conflict surfaced;
  missing null.
- **Tests:** `garmin_provider`, `fit_import_identity`, `connected_services`,
  health/recovery tests.
- **UI consumers:** Recovery & wellness, readiness, Connected services
  diagnostics, Home health metrics, activity imports.
- **Gaps:** duplicate legacy readers in `risk.js`, `coach-evidence.js`; recovery
  baseline uses merged healthSeries (good); Garmin activities with no sets
  contribute duration/HR load? Timeline counts manual activities/external only
  when mapped via activity storage; verify in 4D.
- **Limitations:** provider data is estimates; HRV device differences; no
  medical claims; no network dependency for core app.
- **Action:** consolidate every health reader through `health-sources`; expose
  source/age on evidence; keep optional connections.

## 33. Activity imports & manual activities — KEEP + EXTEND

- **Implementation:** `activities/model.js` builds a unified dated activity
  history (strength, runs, manual activities, imported FIT/GPX, Garmin, etc.)
  with dedup/identity and custom titles; `manual-activities.js` records
  duration/RPE/type; `training-load.js` maps manual activities to endurance
  load/minutes (walk separated); `hybrid-load.js` classifies modalities
  (resistance, conditioning, motorised external sport, endurance, mind-body);
  activity import dialogs/flow; duplicate handling in model.
- **Inputs → outputs:** imported/manual activity records → dated activity rows,
  load/minutes, display titles, physiology fields.
- **Data quality:** modality classification with activity definitions; unknown
  types not treated as running; motorised separate; duplicate activities
  deduplicated; missing physiology null.
- **Tests:** `activity_import_flow`, `fit_import_identity`, `hybrid_load`,
  `hybrid_balance`, `training_load_contract`.
- **UI consumers:** History/Activities, home recent activities, hybrid balance/
  load analytics, load timeline, training calendar.
- **Gaps:** imported cycling/swimming/other activities are not mapped into
  scheduling/interference or progression (4E opportunity); manual activities
  don't distinguish cycling/swimming load weighting beyond minutes/RPE.
- **Limitations:** HR/zone data availability varies; duration is not
  physiological equivalence.
- **Action:** keep import/classification; add modality-aware descriptors for 4E
  (duration vs intensity vs impact) without claiming equivalence.

## 34. Session completion & history — KEEP + EXTEND

- **Implementation:** `completion-policy.js` canonical completion/planned/
  actual/adapted/modified; `session-status.js` explicit in_progress/finished
  lifecycle + summary snapshot; `session-recap.js` pure recap/PR/next-session
  projection; `weekly-aggregate.js` date-strict slot index + calendar week
  builder; `logged-days.js`; history UI; safe undo/clear-log; `session-preview`.
- **Inputs → outputs:** week data/programme → completion state, status,
  summary, recap, calendar aggregates.
- **Data quality:** explicit finish; no set completion until materialised and
  valid; adapted/return metadata; dedup slots; date-strict; warm-ups separated;
  no history rewrite on scheduler/progression actions.
- **Tests:** large coverage (`time_adaptation`, `change_retention`,
  `restore_continuity`, `weekly_aggregate`, `session_review`, `finish_review`,
  `set_records`, etc.).
- **UI consumers:** all surfaces.
- **Gaps:** recap `receiptRowsFor` ignores equipmentProfileId for next-session
  projection (E4 family); today card/rec don't read effective week blueprint;
  one-off session not represented in daily briefing/rec.
- **Limitations:** adaptation/return represented via sidecar flags; legacy rows
  without dates excluded from calendar (documented, honest).
- **Action:** keep canonical completion/history; extend effective-day resolver
  and environment-aware recap history.

## 35. Ask-the-coach Q&A — CORRECT

- **Implementation:** `coach-qa.js` deterministic regex intent classifier +
  five intents (train-today, why-score, overtraining, projection, readiness)
  answered from model/score/risk/session; `classifyCoachIntent`.
- **Inputs → outputs:** text/intent + context → answer string; no LLM.
- **Data quality:** answers from existing facts; low-confidence readiness not
  used to push/back off; risk high answer adopts risk advice.
- **Tests:** `coach_qa`, `home` tests.
- **UI consumers:** Home "Ask the coach" chips/input.
- **Gap:** `answerTrainToday` ignores deload/return/rest/moved etc except
  `session.isRest`; B2 reproduces push on deload. It also does not use
  `dayVerdict`. `why-score` only works when deltaBreakdown exists; projection
  says "keep logging" if none.
- **Limitations:** regex intents are narrow; no medical questions.
- **Action:** route `train-today` through unified verdict; keep deterministic,
  no chatbot.
