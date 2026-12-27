# OpenHybrid 0.41.2 — Calculation inventory

Every calculation reviewed for this release carries one evidence-backed
classification. “Verified” means checked against independent expected values or
explicit contract tests in this repository; it does not imply clinical or
laboratory validation.

| Calculation | Owner | Classification | Evidence / limitations |
| --- | --- | --- | --- |
| Canonical activity session identity, date, source, eligibility, completeness | `js/activities/accounting.js` | **Corrected and independently verified** | New canonical model; tests for all sources, duplicates, links, archives, imports, contributions; synthetic histories |
| Calendar daily sRPE timeline (strength + runs + manual + imported) | `training-load.js` via `accounting.js` | **Corrected and independently verified** | A1/A2/A3 regression tests, golden 9–15, 365/730-day simulations |
| sRPE load = RPE × duration (minutes) | `training-load.js`, `accounting.js`, `session-rpe.js` | **Independently verified** | Golden 9–13, mixed week 1,455; missing RPE excluded; session RPE/effort formatting |
| Strength session RPE fallback (explicit session RPE, else mean set RPE/RIR, failed set = RPE 10) | `js/metrics/session-rpe.js` | **Independently verified** | `training_load_contract.test.js`, `load_metrics_signature.test.js` |
| Manual activity load and modality attribution | `accounting.js`, `manual-activities.js` | **Corrected and independently verified** | D-001/D-003; golden 10/11/15; subtype tests |
| Imported standalone activity load, minutes, physiology | `accounting.js`, `recordings.js` | **Corrected and independently verified** | D-002; golden 12–14; browser metadata edit |
| Duplicate detection/reconciliation rules | `accounting.js`, `import-fit.js` | **Corrected and independently verified** | Linked manual, duplicate recording identity, ambiguous same-day pairs, import preview warnings; no auto-merge |
| Hybrid load dimensions (resistance, cardio/conditioning, high intensity, external motorised, duration, effort coverage, density/tolerance) | `js/metrics/hybrid-load.js` | **Corrected and independently verified** | A1–A3, mixed week, golden 10–15, browser check; distinct units never summed |
| Hybrid balance / strength-endurance split | `hybrid-balance.js`, `js/analytics/balance.js` | **Corrected and independently verified** | Existing hybrid/balance tests + motorised/conditioning coverage test |
| EWMA ATL/CTL (λ = 2/(7+1), 2/(28+1)), TSB = CTL − ATL | `js/brain/load_models.js` | **Independently verified** | Synthetic simulation verifies independent recurrence; formula in `FORMULA-REFERENCE.md`; descriptive thresholds heuristic |
| ACWR/load ratio status and zones | `load-calcs.js`, `readiness-scoring.js`, `briefing.js` | **Heuristic with documented limitations** | Formula ratio exact; band labels product descriptors, not injury prediction; baseline gates reduce false precision |
| Load baseline evidence gates (28 observed / 8 loaded days / 21-day return gap) | `training-load.js` | **Heuristic with documented limitations** | `tests/load_baseline.test.js`; thresholds intentionally conservative, not validated clinical cut-offs |
| Training monotony, strain, consistency, load progression | `load-calcs.js` | **Independently verified** (formula) | Within-week daily mean/SD, weekly sum × monotony, % active weeks; descriptive thresholds heuristic |
| Readiness composite (HRV 0.27, sleep 0.27, load 0.23, resting HR 0.10, wellness 0.13; renormalised) | `analytics/scoring/readiness-scoring.js`, `readiness.js` | **Heuristic with documented limitations** | `readiness_scoring.test.js`, `load_baseline.test.js`; heuristic weights/boundaries, not a diagnosis; confidence by input count |
| HRV status (latest vs 30-day mean thresholds) | `readiness.js` | **Heuristic with documented limitations** | Ratio thresholds elevated ≥1.10, baseline ≥0.92, suppressed ≥0.80; consumer baseline heuristic |
| Recovery personal baselines (median/MAD robust stats + metric thresholds) | `recovery-baseline.js` | **Heuristic with documented limitations** (statistics verified) | `recovery_intelligence.test.js`, `recovery_metric_detail.test.js`; explains context without changing readiness score |
| Staleness/future/invalid recovery input exclusion | `readiness.js`, `readiness-scoring.js`, `recovery-baseline.js` | **Independently verified** | Tests for stale/future/outlier/missing; missing never scored as poor recovery |
| Sleep, resting HR, soreness, mood, wellness inputs | health/wellness readers | **Independently verified** (input handling) / **Heuristic** (readiness weighting) | Source/conflict labels, missing stays missing; consumer wellness scales |
| Strength set volume calculator (barbell, dumbbell per-hand/single/combined, unilateral/alternating, machines/cables, bodyweight/weighted/assisted, bands, holds, carries, failed/incomplete, drop/rest-pause/myo-rep/cluster, supersets) | `js/workout/set-calculator.js`, `canonical-volume.js`, `volume-accounting.js` | **Corrected and independently verified** (0.41.1 conventions preserved; independently rechecked in 0.41.2) | Golden 1–5; `release_041_load_classification.test.js`, `release_041_1_logger_volume.test.js`, `set_calculator.test.js` |
| 5,718 catalogue entries and calculation snapshots | `js/exercises/catalog.js`, load models | **Independently verified** (existing revalidation re-run) | `release_041_load_classification.test.js` audits all 5,718, zero external zero-volume risk; 278 ambiguous imported entries remain flagged |
| Muscle exposure / direct vs indirect credits | `analytics/volume-guide.js`, `weekly-strength-volume-detail`, `muscle-load.js` | **Heuristic with documented limitations** | Weighted set credits; measured sets vs heuristic credits separated in UI; never inferred from HR; `volume_guide.test.js`, `muscle_load.test.js` |
| Volume landmarks / recommendations | `analytics/calculations/volume-landmarks.js` | **Heuristic with documented limitations** | Population reference bands (MV/MEV/MAV/MRV), not individual prescription |
| e1RM Epley estimate and eligible rep range 1–12 | `js/strength/e1rm.js`, `e1rm-formula.js` | **Independently verified** | Golden 6–7; 105×5 = 122.5; single = actual load; `e1rm_correctness.test.js` |
| Actual singles, rep/weight/volume/hold/carry records, first-ever baseline, comparable cohorts, bodyweight/assisted exclusions | `js/strength/records.js`, `pr-index.js`, `records.test` | **Independently verified** | `strength_records.test.js`, `strength_calendar_e1rm.test.js`; first-ever not a PR; bodyweight/assisted not fabricated external records |
| Progression methods (15 policy methods incl. double, linear, rep, triple, autoregulated, percentage, training max, top-set/back-off, volume accumulation, time, distance, bodyweight, weighted calisthenics, assisted, manual), deload, rounding/caps, RPE/RIR, failed targets, substitutions, overrides | `js/progression/*`, `engine.js` | **Independently verified** deterministic rules / **Heuristic with documented limitations** for recovery/autoregulated guards | Existing progression tests + simulations pass; recommendations remain bounded/explainable; recovery-aware holds are product heuristics |
| Running distance/time/pace/speed/splits/elevation | `metrics-running.js`, `run-units.js`, `running-detail.js` | **Independently verified** | Golden 8, `metrics_running.test.js`, `run_sessions.test.js`, existing tests; walks excluded from run pace |
| Running cadence source semantics (stride-rate FIT once, steps/min unchanged, RPM untouched, raw retained) | `js/activities/cadence.js` | **Independently verified** (0.41.1 correction preserved) | Golden 16–17; `cadence_semantics_r1.test.js`; browser detail tests |
| Weekly average heart rate | `js/metrics/metrics-running.js` | **Corrected and independently verified** | D-006 duration-weighted with independent expected 160; rolling metric already weighted |
| HR zones and time in zone | FIT parser, `hybrid-load.js`, activity detail | **Independently verified** (summation) / **Heuristic** (provider zone boundaries) | `hybrid_load.test.js`, detail tests; missing zones unavailable not zero |
| Calories, Training Effect, provider training load, VO₂ max display | FIT/recording metadata | **Heuristic with documented limitations** | Consumer-device estimates remain in owner units, never mixed into sRPE; displayed as provider/device estimates |
| VDOT (Daniels–Gilbert), threshold pace, race projections, running economy, endurance score | `analytics/calculations/running-calcs.js`, `running-detail.js` | **Heuristic with documented limitations** | `tests/run_units?`/running metric tests; explicitly modelled estimates, not lab VO₂ max; endurance score app composite |
| Bodyweight normalization, 7-day average, weekly means, 21-day least-squares rate, goal corridor, unit conversion | `js/metrics/bodyweight.js` | **Independently verified** | `bodyweight_trend.test.js`, DST tests, `bodyweight_current.test.js`; canonical kg; missing days not zero |
| Body measurements (14 sites), cm/in display, body fat entered | `metrics/measurements.js`, sheet | **Independently verified** | `measurements` tests; body fat is entered only |
| Body-fat estimation from anthropometrics | — | **Unsupported or not implemented** | Intentionally not implemented (no estimate fabricated) |
| Goal target projection / ETA | `metrics/bodyweight.js` | **Unsupported or not implemented** | No ETA prediction shipped; goal distance and trend only |
| Relative strength / bodyweight strength records | `js/profile-stats.js`, `bodyweight-strength.js` | **Independently verified** | `relative_strength.test.js`; recent dated weigh-in required; stale excluded |
| F45/HIIT subtype, zero fabricated strength volume, contribution fallback | `classification.js`, `manual-activities.js`, `accounting.js` | **Corrected and independently verified** | New subtype tests, browser check, golden 10–15 |
| Timed conditioning recorder active/elapsed time | `conditioning-timer.js` | **Independently verified** (new) | Browser check: 60 s active + 60 s paused + 60 s active = 120 s saved of 180 s elapsed |
| Activity contribution transparency and confidence labeling | `accounting.js`, `contribution-view.js`, `view-training-load.js` | **Independently verified** | Tests and browser check; missing RPE shows not calculated |
| Athlete Dashboard 0.42 widgets / self-hosted sync | design concepts under `docs/design/athlete-dashboard-0.42/` | **Unsupported or not implemented** in production runtime | Design concepts and architecture only, isolated from precache; owner decision pending |

## Explicitly not claimed

- No calculation diagnoses injury, illness or overtraining.
- Consumer wearable HRV, sleep, calories, TE, provider load and VO₂ max are
  device estimates, not direct laboratory measurements.
- ACWR/readiness/recovery bands are descriptive product heuristics, not
  clinically validated individual thresholds.
- No nutrition, body-fat estimation, central backend/account or production
  dashboard/sync was added in 0.41.2.
