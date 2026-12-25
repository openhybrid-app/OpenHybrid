# M3 — Unified progression recommendation engine (dormant integration / draft)

**Status:** authorised M3 milestone implemented on a separate stacked draft branch
`opencode/m3-progression-engine`, based on the consolidated **0.41.0 foundation**
branch `opencode/consolidated-0.41.0` (draft PR #38). **Not merged, not deployed,
not tagged and not released.** Production schema remains **v23**; schema v24
persistence, migration entry and M4 UI/editor/active-workout integration are
**not enabled**. Production `0.40.0 / 1660` remains live until explicit owner
release approval; this branch carries the foundation's `0.41.0 / 1662` metadata
unchanged.

## A. Scope and isolation

Implemented the approved M3 outcome on top of the accepted M1 seven-stage
evaluator and M2 canonical plan expansion without creating a second calculation
engine or writing production state:

- Canonical `NextSessionRecommendation` envelope over `evaluateProgression` with
  stable deterministic recommendation IDs, validation, canonical serialization,
  structured explanation sections and readable target summaries.
- Canonical plan → evaluator input adapter using M1 effective prescription
  resolution, dated training-max records, percentage/relative loads, deload
  rules, canonical block/set identities and frozen session snapshots.
- Read-only v23-style production state → canonical evidence projection; never
  mutates weeks, lifts, rows, settings or schema.
- Production compatibility adapters (`evaluateProgressionDecision` /
  `suggestProgression` / `evaluateAdaptiveProgression` result shapes) and
  read-only shadow comparison utilities with explicit difference reporting.
- Machine-readable intentional-differences register from 0.40.0 (D-01–D-12) with
  evidence links for each difference.
- Deterministic multi-week and multi-year progression simulations covering
  successful progression, stalls, hard/recovery guards, deload/resume, missed
  practice/recovery, time away, alternating environments, substitutions/setup
  changes, training-max updates, repeated blocks, mixed loads, AMRAP/failure,
  bodyweight and structured top-set/back-off dependencies.
- Malformed/historical/adversarial input handling, immutability and performance
  evidence; expanded test suite and reproducible evidence snapshot.

Deferred/not authorised here: production UI/configuration, active-workout
logging, persisted session/snapshot writes, schema v24 migration activation,
production consumer migration (M4/M5/M6), Android/device acceptance, merge,
deployment, tag, release or store publication. Existing production engines/UI
remain the active runtime.

## B. Implementation file inventory

| Path | Role / key exports |
|---|---|
| `docs/design/advanced-programming-0.41/m3/src/recommendation.js` | `NEXT_SESSION_RECOMMENDATION_SCHEMA`, `NEXT_SESSION_RECOMMENDATION_VERSION`, `buildNextSessionRecommendation`, `validateNextSessionRecommendation`, `serializeRecommendation`, `buildStructuredExplanation`, `resolveRecommendationPolicy`, `buildOverriddenRecommendation`, `recommendationPolicySummary`, `recommendationTargetSummary`, `recommendationIsActionable`, `recommendationIsHeld` |
| `docs/design/advanced-programming-0.41/m3/src/plan-adapter.js` | `buildDestinationBlocks` (M2 canonical/legacy plan → one destination per block; M1 resolution, TM/percentage/deload, block policy/source labels), `buildRecommendationInputs`, `createM3SessionSnapshot`, `performedOccurrenceFromPreviewSet` |
| `docs/design/advanced-programming-0.41/m3/src/state-adapter.js` | `occurrencesFromProductionState` (read-only projection of v23 weeks/lifts rows, stable occurrence IDs, warm-up/drop/completion/effort/sides/convention metadata), `buildStateRecommendationInputs` (canonical plan blocks + projected history; empty/in-progress drafts skipped by default) |
| `docs/design/advanced-programming-0.41/m3/src/shadow.js` | `toLegacyDecisionShape`, `toSuggestProgressionShape`, `toAdaptiveShape`, `shadowCompare`, `shadowAgainstStrictEngine`, `shadowAgainstSuggest`, `shadowAgainstAdaptive`; re-exports production adaptive engine read-only for comparisons |
| `docs/design/advanced-programming-0.41/m3/src/differences.js` | `INTENTIONAL_DIFFERENCES` (D-01–D-12), `differencesByArea` |
| `docs/design/advanced-programming-0.41/m3/src/simulation.js` | `performedOccurrenceFromRecommendation`, `simulateProgression`, `recommendationTraceSummary`, `recommendationTargetsPerformable` |
| `docs/design/advanced-programming-0.41/m3/src/simulation-utils.js` | deterministic `cloneRecommendation` helper |
| `docs/design/advanced-programming-0.41/m3/tsconfig.json` | Isolated M3 TypeScript check (src/**/*.js) |
| `docs/design/advanced-programming-0.41/tools/m3-evidence.mjs` | Reproducible deterministic evidence collector (tests, scenario coverage, shadow probes, state/target checks, performance, inventory) |
| `docs/design/advanced-programming-0.41/m3/evidence.json` | Saved evidence from the final local M3 collector run |
| `tests/m3_progression_recommendation.test.js` | 8 tests: envelope/validation/serialization/structured explanation/policy resolution; precedence/source labels; all 15 policy methods; guard precedence; equipment ladders/rounding/caps; overrides; malformed inputs; canonical plan/TM/deload/snapshot adapter |
| `tests/m3_progression_simulations.test.js` | 7 tests: multi-week double progression; missed reps/stall/hard; deload/resume; recovery/time-away/environment/substitution/setup; TM/repeated blocks/mixed loads/AMRAP/failure/bodyweight; dependent top-set back-offs; 104-week (2-year) weekly simulation |
| `tests/m3_progression_parity_performance.test.js` | 4 tests: strict/suggest/adaptive golden shadow parity; read-only canonical+legacy v23 state projection; differences register + explicit difference report; multi-year 468-session determinism/immutability/malformed/historical + schema v24 disabled/precache isolation |

**Accepted M1 integration hardening required by M3 scenarios (kept inside M1 modules, all existing 85 M1 tests remain green):**

1. `m1/src/progression/evaluate.js` + `anchor-matching.js`: an explicitly planned deload with reduced set count passes the deload flag into anchor compatibility, so prior full-volume same-block extra set IDs do not produce a false `unmatched-evidence-set`; only same-block extras while the deload guard is active are ignored. Mixed/other-block extras still fail closed. Covered by the multi-week deload simulation.
2. `m1/src/progression/evidence.js`: an occurrence whose sets all carry canonical `blockId`s and none matches the destination blocks is classified `block-mismatch` and excluded, so evidence from one repeated exercise block cannot make a second block appear anchor-mismatched; mixed canonical/identity-less rows keep the existing strict matcher diagnostics. Covered by the repeated-block simulation and retained M1 regressions.
3. `m1/src/progression/evaluate.js`: bodyweight and assisted rep progression tracks the latest performed minimum reps (`max(bounds.high + 1, latestMinReps + 1)`) instead of repeatedly returning `bounds.high + 1`; otherwise a successful multi-week bodyweight progression would stop increasing after the first step. Covered by the bodyweight multi-week test while retaining S07.
4. `m3/src/state-adapter.js`: destination exercise ID resolves from the canonical plan block first (then request/explicit/catalogue fallback) so stored rows keyed by an exercise display name match plans whose canonical ID differs from the name heuristic; both canonical `top/backoff` rows and legacy identity-free straight rows are covered by the state-adapter parity test.

## C. Recommendation contract and behavior

- **Schema:** `NextSessionRecommendation` version `1`, deterministic `rec_…` ID, explicit `sessionOccurrenceId`, `destinationDate`, `action`, `status`, `rule`, `targets`, `setCount`, `currentSetCount`, `policy`, `evidence`, `adjustments`, `warnings`, `confidence`, `fallback`, `explanation`, `explanationStructured`, `targetSummaries`, `equipment`, `equipmentVerified`, `trainingMaxPreview`, optional `override`/`original`.
- **Actions/statuses:** actions use the single M1 vocabulary (`increase-weight`, `increase-reps`, `increase-duration`, `increase-distance`, `add-set`, `reduce-weight`, `reduce-volume`, `reduce-assistance`, `maintain`, `deload`, `resume`, `insufficient-evidence`, `manual-selection`); statuses are `actionable|held|needs-input|unavailable`; confidences are `none|low|moderate|high`. No second/legacy prose engine calculates targets.
- **Policies/methods:** all 15 accepted presets are covered by M3 executable assertions through the M1 evaluator: manual, linear, rep, double, triple, autoregulated (RIR/RPE), percentage, training-max, top-set-backoff, volume-accumulation, time, distance, bodyweight, weighted-calisthenics and assisted. Whole-policy precedence is explicit (`explicit > set > block > program > exercise > global > default`), invalid entries are skipped with the reported chain, and source labels/summaries are surfaced without recalculation.
- **Stages A–G:** plan resolution and inheritance (A), strict comparable evidence/latest incomplete handling (B), method-specific base recommendation (C), guard precedence `deload > return > stall > recovery > hard > base` (D), equipment feasibility/rounding/ladders/total-load-ratio/time-distance guards (E), explicit session override validation/preservation of the complete original (F), and final target/explanation/structured sections (G).
- **Training max / deload / overrides:** dated immutable TM records resolve through M1; a missing/stale/mismatched TM or expired/invalid override fails honestly (`needs-training-max` / original recommendation plus `invalid-override-ignored:*`), never fabricates 0 kg or mutates history/policy/TM. Session overrides preserve complete original targets, warnings and `equipmentVerified`; valid explicit set/block overrides only alter the selected non-warm-up target.
- **Determinism/immutability:** evaluation never mutates input/history/plan/TM/equipment objects; frozen snapshots stay frozen after source edits; repeated evaluation yields identical recommendations and canonical serialization.

## D. Adapter and golden parity summary

| Layer | Implementation | Golden/executable evidence |
|---|---|---|
| Canonical plan → engine input | `m3/src/plan-adapter.js` over M1 `resolveEffectivePrescription` + M2 canonical plans | `m3_progression_recommendation` plan-adapter test: bench top/back-off, percentage TM, dated TM supersede/effective date, deload volume+load, frozen snapshot immutability |
| v23 state → evidence | `m3/src/state-adapter.js` | `m3_progression_parity_performance` state test: canonical row projection/determinism, legacy straight-row positional fallback, in-progress/unrelated-lift exclusion, exact no-mutation snapshot |
| Production strict compatibility | `toLegacyDecisionShape` + `shadowAgainstStrictEngine` vs `evaluateProgressionDecision` | strict comparison identical: `load-up`, 107.5 kg, 5 reps; workout records unchanged |
| Production suggestion compatibility | `toSuggestProgressionShape` + `shadowAgainstSuggest` vs `suggestProgression` | suggestion comparison identical: `load-up`, 107.5 kg, 5 reps |
| Production adaptive compatibility | `toAdaptiveShape` + `shadowAgainstAdaptive` vs `evaluateAdaptiveProgression` | adaptive comparison identical: `load-up`, owned 44 kg ladder rung, 8 reps |
| Intentional differences | `m3/src/differences.js` | register count 12, IDs D-01–D-12 complete, every evidence path exists; explicit difference report lists action/weight fields |

**Intentional differences register D-01–D-12 (summary; exact contract in `m3/src/differences.js`):**

| ID | Area | Intentional M3 contract |
|---|---|---|
| D-01 | Evidence comparability — environment/setup | Environment/setup identity binds evidence; mismatched rows are excluded/baseline or needs-input. |
| D-02 | Technique/support/mixed-load evidence | Warm-ups and structured support/technique sets excluded from anchors; mixed-load/convention anchors fail closed. |
| D-03 | Unified effort normalizer | Malformed/out-of-range/conflicting effort is neutral, never 0 RIR; RIR/RPE aliases normalize once. |
| D-04 | Return staging/reduced sessions | 15/41-day return thresholds; adapted/reduced sessions excluded; explicit guard precedence. |
| D-05 | Guarded steps and rounding explanation | Policy-owned step guards (`legacy-ratio`, `absolute`, `total-load-ratio`, `none`); requested/applied/rule records always emitted. |
| D-06 | Training-max resolution | Dated immutable scoped TM records; missing/stale/mismatched TM is honest `needs-training-max`, no 0 kg/e1RM guess. |
| D-07 | Unified action vocabulary | One deterministic recommendation envelope; compatibility shapes only at boundary. |
| D-08 | Override preservation/identity | Session-scoped exact occurrence/block/set/field validation; complete original preserved; no history/TM/policy mutation. |
| D-09 | Repeated blocks/identities | Distinct canonical block/set identities; repeated blocks evaluated independently without positional merge. |
| D-10 | Legacy rows/schema compatibility | Legacy rows remain read-only; identity-free straight-set fallback retained; schema v24 persistence disabled. |
| D-11 | Stalled non-weighted modes | Three comparable misses over 14–56 days with no >1% improvement; hard/recovery reduces feasible load else one set, never auto-deload. |
| D-12 | Loading-convention accounting | Explicit implement/weight/rep/side dimensions; no blind doubling/zeroing; bodyweight/assisted/banded/time/distance fabricate no external tonnage. |

## E. Scenarios, simulations and edge coverage

- **S01–S23:** all 23 approved worked scenarios remain executable in `tests/m1_scenarios.test.js` through the shared M1 engine; `m3/evidence.json` records scenario-to-test mapping for **S01–S23 (23/23)** from the combined test run.
- **Multi-week simulations** (`tests/m3_progression_simulations.test.js`): exact deterministic action/load/reps sequences for double progression; repeated stall volume/weight guard precedence; deload and `resume-same-load`; recovery/return/ease-back/restart; alternating gyms/substitution/setup changes; TM updates/repeated blocks/mixed-loads/AMRAP/failure/bodyweight; dependent percentage top-set/back-off recalculation; two-year 104-step weekly simulation (21 load increases, 83 rep increases, 105 completed occurrences, deterministic, bounded).
- **Malformed/historical:** invalid input objects/dates/sets/rep prose/override targets fail closed with no mutation; missing TM fails `needs-training-max`; missing/duplicate/invalid session identity, future/same-session rows and malformed history rows are excluded while valid prior evidence still produces the same deterministic increase; legacy identity-free rows use only the scoped positional fallback.
- **State/override immutability:** frozen plan snapshots reject later source edits; input/plan/history objects are never mutated; rejected overrides leave automatic targets/warnings unchanged; in-progress/active/incomplete rows are never treated as completed anchors.

## F. Executable verification and saved evidence

Commands:

```bash
node --test tests/m3_progression_recommendation.test.js tests/m3_progression_simulations.test.js tests/m3_progression_parity_performance.test.js
node --test tests/m1_*.test.js tests/m2_*.test.js tests/m3_progression_recommendation.test.js tests/m3_progression_simulations.test.js tests/m3_progression_parity_performance.test.js
npx tsc -p docs/design/advanced-programming-0.41/m3/tsconfig.json
node docs/design/advanced-programming-0.41/tools/m3-evidence.mjs
npm run verify
```

Recorded local results at final M3 editing head (recorded in `m3/evidence.json` and this file; full commands re-run before delivery):

- **M3 tests:** 19/19 pass, 0 fail (8 recommendation/contract + 7 simulations + 4 parity/performance).
- **Combined M1/M2/M3 tests:** 124/124 pass, 0 fail (105 accepted M1/M2 + 19 M3), plus all existing production tests via `npm run verify`.
- **Isolated M3 TypeScript:** `npx tsc -p docs/design/advanced-programming-0.41/m3/tsconfig.json` exit **0**.
- **Shadow parity probes:** strict `identical: true` (`load-up` 107.5 kg × 5), suggestion `identical: true` (`load-up` 107.5 kg × 5), adaptive `identical: true` (`load-up` 44 kg × 8); state adapter read-only `true`, top target 107.5 kg; intentional difference count **12**.
- **Performance evidence (local Node v22.23.5, synthetic):** multi-year 468 sessions / 1,404 sets evaluation recorded single-digit-to-low-ms timings in `m3/evidence.json` with deterministic serialization; two-year weekly simulation 104 steps bounded and deterministic. Test budgets assert `<1500 ms` per multi-year evaluation and `<6000 ms` per full two-year simulation.
- **Isolation probes:** `CURRENT_SCHEMA_VERSION === 23`; v24 rehearsal `persistenceEnabled === false`; `sw.js` does not reference `advanced-programming-0.41/m3`; all M3 files stay under `docs/design/.../m3/`, tools and tests; no shipped `js/` import, HTML/CSS, service-worker precache, Android or package version change is introduced by this branch.

**`npm run verify` result:** **PASS (exit 0)** at the final M3 editing head — privacy check, production typecheck, isolated M3 typecheck, version `0.41.0` / `androidVersionCode` 1662, build-id, precache, workflow, theme guard, **4,760/4,760 Node tests** (4,741 consolidated foundation + 19 M3) and smoke. The verified production baseline remains 0.41.0 / versionCode 1662, schema v23; no production source or Android file is changed by M3.

## G. Remaining limits and hand-off for review

- M3 is a dormant integration/adapter/recommendation layer and golden evidence suite; production UI, engine wrappers/callers, active logging and schema v24 persistence remain unchanged until separately approved M4/M5/M6 work.
- Shadow comparisons are read-only test/evidence helpers; they do not switch production callers or delete existing engines. Existing production APIs remain authoritative at runtime until an owner-approved migration milestone.
- Wave/undulating periodisation, goal/E1RM projections, full guided myo/cluster logging and other 0.41 deferrals remain outside this milestone.
- No merge to `main`, deployment, tag, public release, signing change, schema v24 activation, M4 work or destructive migration is performed. Stop for independent review.
