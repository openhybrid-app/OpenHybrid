# 07 — Progression calculation specification (normative after review)

**Status:** NORMATIVE contract accepted with corrections. The deterministic reference implementation lives in the dormant M1 modules `js/progression/`; production 0.40.0 calculations and UI are unchanged until an implementation PR is approved. All example data is synthetic. Canonical storage is kilograms; display units are converted only at boundaries.

## A. Scope and non-negotiable rules

- One pure evaluator computes recommendations. It never mutates state, logs sets, edits a plan, changes a training max or writes history.
- The pipeline has seven separate concerns, in this fixed order:
  **A** prescription/policy inheritance → **B** evidence validation and comparability → **C** base progression calculation → **D** deload, return, stall, recovery and hard-effort adjustments → **E** equipment feasibility and rounding → **F** explicit athlete selection/override → **G** final target and explanation.
- Dates and timestamps are injected (`destinationDate`, `lastCleanTrainingDate`, `capturedAt`). No evaluator reads the system clock or locale-dependent number formatting.
- Missing, malformed, conflicting or unrated inputs are neutral, never zero/inferred evidence. Missing training max or starting load is `needs-input`, never `0 kg` or a guessed load.
- An explicit athlete override is applied last and never silently rewrites policy, training max, equipment feasibility or warnings. The original recommendation is preserved beside the athlete's choice.
- First-applicable-wins applies **only** to the automatic adjustment guards in stage D. It does not suppress stage E feasibility checks, and it does not delete stage F's athlete choice.

### A0. Set structure and progression method are independent

A **set structure** is what the athlete performs in the block: ordered set classes/roles, load targets and segments (for example `top` + three `backoff` sets whose load is `85%` of the top set, a drop chain, rest-pause clusters or straight sets). A **progression method/policy** is how the anchor target changes next time (Manual, Linear, Rep, Double, Triple, autoregulated, Percentage/Training max, etc.). They are configured and reasoned about independently.

- A top set + percentage back-off structure can use **Double progression** (or Linear, autoregulated, etc.); `top-set-backoff` is merely a convenience policy preset, not a prerequisite for authoring the structure. Under any policy, `backoff` sets remain support by default (unless `anchorScope:'all-working'` explicitly includes them), and any dependent `% of top set` / relative back-off load target is recalculated from the next/held anchor target after stage E rounding. The back-off itself is never promoted to the progression anchor by the presence of the structure.
- Conversely, a policy method does not change set classes, segment counts, role defaults or volume/PR/e1RM contribution eligibility; those are owned by the canonical model and contribution matrix.
- The approved default anchor set for a block with `top` + `backoff` is the `top` set(s). If a policy explicitly sets `anchorScope:'all-working'`, all eligible non-warm-up working sets (including back-offs) join the evidence requirement.

## B. Stage A — prescription and policy inheritance

### A1. Prescription inheritance

Prescription values resolve deterministically:

1. Canonical `program.prescriptionPlan` version 2 when present (authoritative).
2. Otherwise the read-only legacy adapter for that program/week/day; legacy data is never rewritten on read.
3. Week/day-specific overrides are part of the read adapter; a deliberate edit upgrades the program to version 2 in one transaction.

No legacy field is read by the new engine once a version 2 plan exists. Exports may derive a legacy mirror on demand; mirrors are never persisted as competing writable authorities.

### A2. Progression policy inheritance

Precedence, highest first:

1. Explicit per-set policy override (`PrescriptionSet.progression` or explicit call override).
2. Block/day policy override (`ExerciseBlock.progression`; legacy day style).
3. Program policy (`plan.progression`; legacy program style).
4. Athlete exercise preference (`settings.exercisePrefs[exerciseKey].progressionStyle/policy`).
5. Global app default (`settings.progressionStrategy`/policy).
6. Built-in default: `double` (Strength goal, equipment/global increment, recovery-aware guard on).

The first **valid** candidate wins as a whole policy object. Preset defaults are filled inside that policy; fields are not merged from lower levels. An invalid/unknown candidate is skipped with an `invalid-policy-ignored` adjustment naming the source, and the next valid candidate is used. Resolution returns `{policy, source, sourceLabel, chain}` and never mutates state.

### A3. Effort and deload/training-max inheritance

- Target effort, highest first: set `effort` > block `effortTarget` > plan `effortTarget` > exercise preference effort > policy `effortRule.target` > none. Missing effort target means unknown, never `0 RIR`.
- Deload rule, highest first: block > plan > built-in legacy rule (`volumeReduce:'halve'`, `loadReduce:'none'`). Deload rules are preview/apply only (`autoApply` is always false).
- Training max, highest first: explicit set/block `trainingMaxId` > active program-scoped record (`programId` exact) > active global record (`programId:null`). In each scope require exact `exerciseId` and `setupId` (null matches null) and exact `equipmentProfileId` (null matches null); `effectiveDate <= sessionDate`; ties break by latest `createdAt`, then `id`. Never fall back to another exercise, setup, environment or an e1RM estimate. Missing → `needs-training-max`.

## C. Stage B — evidence validation and comparability

An occurrence is usable progression evidence only when all of the following hold:

1. Same `activationId` and `programId` as the destination (programmed sessions).
2. Same day slot when both destination and occurrence declare one (service/moved dates use actual `sessionDate`, not slot alone).
3. Same canonical `exerciseId`; a substituted exercise belongs to its own identity and never transfers evidence to the original without an explicit policy (not enabled in 0.41).
4. Same `setupId` exactly, same `equipmentProfileId` exactly, same normalized `targetSignature`, same `conventionKey` (shape, load mode/class, basis, calc cohort). Missing target/convention values are the `legacy` bucket and only match the `legacy` bucket. Legacy unstamped rows may be admitted only when the policy explicitly sets `allowLegacySetup`/`allowLegacyEnvironment`/`allowLegacyTarget`; then they carry a lowered confidence label. Two different explicit environment profiles or setups are never compared.
5. `status === 'finished'`, `complete === true`, required working anchors complete, uniform anchor load per target group, both independent sides complete, no warm-up or technique rows used as anchors.
6. No explicit non-evidence context: `adapted`, time-limited/return-adjusted, `reducedTraining`, deload session, substitution origin `swap`, or intentional technique-only session. These are reported in `excluded` and **skipped** so an older clean comparable occurrence can be used.
7. Date strictly before `destinationDate`. Same-date records are not prior evidence.
8. Effort is read by the single normalizer in §D. Invalid/out-of-range/conflicting values are neutral; an unrated set is not `0 RIR`; a failure flag conflicting with an explicit RIR above 1 is neutral.

**Hard block:** only the latest otherwise-comparable occurrence may invoke the incomplete-latest block. Occurrence-wide flags `status !== 'finished'` or `complete !== false` block naming the occurrence. Working-level incompleteness is scoped to the destination's required anchor set IDs: an explicitly incomplete required anchor in the latest relevant occurrence hard-blocks; an incomplete warm-up, non-anchor support/back-off row, foreign canonical block or unrelated exercise/block does not contaminate the evaluated anchors. A missing required anchor or identity-less mixed evidence is rejected by strict matching (`anchor-evidence:*`), not treated as occurrence-wide incompleteness. Older incomplete occurrences are excluded as `older-incomplete-session` (reported with `supersededBy`) and never invalidate newer completed evidence or enter stall windows. Older clean occurrences are not silently substituted for a genuinely incomplete latest relevant occurrence.

**Contradictory completion flags:** occurrence `complete:true`/`status:'finished'` never overrides contradictory underlying canonical evidence. An explicitly incomplete required anchor (`completed:false`) hard-blocks; missing/malformed required anchor fields, an incomplete independent side, wrong role/shape/load/convention/segment or an incomplete required anchor without a completed flag fail closed through strict evidence matching with no automatic increase. Non-required support/warm-up rows may be incomplete without blocking anchor progression; if present, their identity/role/shape/load are still validated and contradictory values reject the row.

**Ordering:** newest `sessionDate` first; ties by `sessionStartedAt` (or canonical `startedAt`) descending, then `sessionOccurrenceId` descending. Date strings are validated calendar `YYYY-MM-DD`; invalid dates are excluded as malformed. Missing, malformed or duplicated session occurrence identities are excluded rather than used ambiguously.

**Baseline:** if no comparable occurrence remains, stage C returns `action:'insufficient-evidence'`, reason `baseline`; targets show the plan prescription without a suggested load (or `needs-input` when a load reference is unresolved). No fabricated starting load.

**Return staging** uses the latest clean non-reduced, non-adapted app-origin strength session across programs when supplied as `lastCleanTrainingDate`; otherwise it uses the latest comparable occurrence. Thresholds are fixed transparent defaults: `<15` days `normal`, `15–41` days `ease-back`, `>=42` days `restart` (`PROGRESSION_RETURN.EASE_START_DAYS = 15`, `RESTART_AFTER_DAYS = 41`; day 42 restarts).

**Confidence labels** (labels, not probabilities): `none` (no evidence), `low` (legacy fallback, single set, stale resumed activation), `moderate` (complete with one uncertainty such as unrated effort used by policy or an override), `high` (complete comparable evidence with no uncertainty). Missing data never raises confidence.

## D. Evidence calculations

### D1. Anchor selection

- Warm-up rows are always excluded from progression evidence.
- Default anchors: completed `working`, `top`, `amrap`, and `failure` class sets across the block(s) being evaluated. `backoff` is support unless policy `anchorScope:'all-working'` is explicitly set.
- Top-set structure (under any policy, including the convenience `top-set-backoff` preset): anchor is the `top` set(s); if no explicit top exists, the first eligible working set is the implicit anchor (`implicit-top`). Back-offs are support and do not independently block progression; dependent percentage back-offs recalculate from the next/held top target through stage E.
- `drop`, `restPause`, `myoRep` and `cluster` parent structures are support (not anchors) by default; their primary segments may be record/e1RM candidates; progression requires an explicit policy opt-in outside 0.41 core.
- Each anchor group compares per-set targets to its own target; heterogeneous per-set loads are evaluated per target group and are not collapsed into one uniform load.
- **One-to-one matching:** prescribed anchors match performed evidence by exact canonical `setId` (and `blockId` when present), one performed set to at most one anchor. Each mapped performed set must also match its prescribed `class`/role, `shape`/measurement fields, `loadMode` and load/assist/band fields, convention/basis, applicable setup/equipment identity, both complete independent sides and, for structured classes, valid `segments` (1..12 compatible kinds with bounded measurements and unique canonical segment identities). Support/warm-up canonical rows are validated the same way but their incompleteness is not required for anchor progression; explicitly incomplete non-anchor rows may omit unperformed measurements while contradictory supplied fields still fail. Duplicate performed identities, duplicate/ambiguous destination anchor identities, missing required anchors, unmatched canonical set identities, block/exercise/role/shape/load/convention/segment conflicts, missing structured `setId`, missing/malformed load or assist/band fields, incomplete independent sides, and `complete:true` flags contradicted by incomplete/missing anchor rows fail closed with deterministic `anchor-evidence:*` warnings and `evidence.excluded` diagnostics; a complete flag never overrides contradictory underlying set evidence. Repeated exercise blocks keep distinct block identities and out-of-scope foreign-block rows cannot match or contaminate the evaluated block; copied/replaced IDs are never implicit aliases. The same matcher and eligibility rules are used for progression, missed-reset counts, repeated-stall windows and explanations.
- **Legacy fallback:** positional mapping is permitted only when the entire performed row is genuine legacy evidence with no canonical `setId`/`blockId`/`performedSetId`, the destination anchors occupy a single block, performed non-warm-up count equals anchor count, and shape/class/load-mode structure is compatible. Otherwise fallback is rejected.

### D2. Numeric target definitions

For an anchor with repetition target:

- `low` = range minimum, fixed value, or AMRAP minimum.
- `highTarget` = range maximum, fixed value, or AMRAP minimum.
- `allHit` = every anchor reaches its effective threshold with a completed valid set.
- `minReps` = smallest achieved anchor repetition count.
- `goalBonus` = `{strength:0, hypertrophy:1, endurance:2}` (policy may disable goal buffering).
- `effectiveThreshold`:
  - `double`: range ? `highTarget` : fixed `highTarget + goalBonus` (AMRAP uses minimum).
  - `rep`: range ? `highTarget` : fixed `highTarget + extraReps` (default `extraReps = 2`, capped at 100 reps).
  - `linear`, `percentage`, `training-max`, `volume-accumulation`, `triple`, `top-set-backoff`, `bodyweight`, `weighted-calisthenics`, `assisted`: `highTarget` (AMRAP uses minimum).
  - `autoregulated`: `highTarget + (validEffortReading ? 0 : goalBonus)` for fixed targets; `highTarget` for ranges/AMRAP.
- AMRAP over-performance beyond `cap` is logged as actual volume but never grants more than one automatic load step in a session.
- Time shape uses `durationSec`; distance shape uses `distanceM`. Both must be positive finite values within bounds.

### D3. Single effort normalizer and effort status

`normalizeEffortReading(set)` is the only reader:

- Valid RIR is a finite number in `0..4` in `0.5` steps; valid RPE is `6..10` in `0.5` steps. RIR takes precedence when both are present; RPE is accepted when RIR is absent/blank.
- Out-of-range, non-half-step, non-numeric or contradictory RIR/RPE pairs are `invalid` and neutral; the stored raw values are never altered.
- Failure flag truthiness follows existing stored encodings (`true`, `'true'`, `1`, `'1'`). Failure with no valid rating is hard effort with `rated:false`; it never becomes a numeric RIR. Failure with a valid RIR `>1` is a conflict and neutral.
- `evaluateEffort(sets, targetEffort)` follows existing coverage rules: at least `min(2, workingSetCount)` valid ratings (or one rating for one working set) and at least half the working sets rated is `ratedEnough`. With a target range: valid ratings below `rirMin - 0.25` are harder, above `rirMax + 0.25` easier, both are `mixed`; insufficient coverage is `neutral`. Without a target: hard is two low-RIR (`<=1`) ratings covering at least half the ratings plus `ratedEnough`; easier is `average RIR >= 3`; otherwise neutral. A valid failure flag always makes effort hard.
- Policy guard uses hard evidence before stage C; `autoregulated` supports explicit `advanceOnEasy` (default true only when effort target exists) and holds on hard/mixed/failure.

### D4. Base progression calculations (stage C)

Let `currentLoad` be the uniform anchor load from the latest comparable occurrence (for weighted/added/assisted modes). Rounding in every load step is performed by stage E.

| Method | Success condition | Action and next target | Miss / hard behaviour |
|---|---|---|---|
| `manual` | none (no automatic change) | `maintain`; load `currentLoad`; reps `highTarget` | `maintain`; repeats plan target |
| `linear` | `allHit` at `effectiveThreshold` and effort not hard | `increase-weight`; next load one equipment step; reps `highTarget` (fixed or range top; AMRAP min) | miss: `maintain`, load current, reps `highTarget`; hard: `maintain`, reps `highTarget` |
| `rep` | `allHit` at `effectiveThreshold` (fixed target + extraReps, range top) | `increase-weight`; next load one step; reps reset to `low` for a range, or fixed target for a fixed target | miss & not hard: `increase-reps`, load current, reps `min(effectiveThreshold, minReps + 1)`; hard: `maintain`, reps `highTarget` |
| `double` | `allHit` at `effectiveThreshold` and effort not hard | `increase-weight`; next load one step; reps reset to `low` for a range, fixed target for fixed | miss & not hard: `increase-reps`, load current, reps `min(effectiveThreshold, minReps + 1)`; hard: `maintain`, load current, reps `highTarget` |
| `triple` | `allHit`; when set count `< maxSets` and success streak meets `everyNSuccesses` | `add-set`: working set count `current + 1` (cap `maxSets`), same load, reps `highTarget`. Otherwise at `maxSets`: `increase-weight` one step, reps `low` (or fixed target), working set count reset to `baseSets` | miss: `increase-reps` as Double; hard: `maintain`, reps `highTarget` |
| `autoregulated` | valid `easier` status with `minReps >= low` → `increase-weight` and reset reps (`low` or fixed); otherwise fall back to Double threshold/formula | `increase-weight` one step; or `increase-reps`; or `maintain` | hard/mixed/failure → `maintain`, load current, reps `highTarget`; insufficient/invalid effort falls back to Double with lower confidence |
| `percentage` / `training-max` | `allHit` at `highTarget` and effort not hard | `increase-weight` one equipment step from the resolved anchor load; reps `highTarget`; optional `trainingMaxPreview` when `loadRule.mode:'trainingMaxCycle'` (never persisted) | miss or hard: `maintain`, current load, reps `highTarget`; a failed AMRAP below `min` is a miss |
| `top-set-backoff` (convenience preset; the same structure works under any method) | top anchor `allHit` at `highTarget` and effort not hard (all-working only when explicitly configured) | `increase-weight` on the top anchor one step; top reps `highTarget`; every dependent back-off target recomputed from its declared `% of new top` through stage E | top missed & not hard: `increase-reps` (`min(effectiveThreshold, minReps+1)`) on top; back-offs recalc from held top; hard: `maintain`, top reps `highTarget` |
| `volume-accumulation` | `allHit` and success streak meets `everyNSuccesses` and set count `< maxSets` | `add-set`: working set count `current + 1`, same load, reps `highTarget` | at `maxSets`: `maintain`; miss: `maintain`, reps `highTarget`; hard: `maintain`, reps `highTarget` |
| `time` | every anchor duration `>= target` and effort not hard | `increase-duration`: `target + max(5, round(target × 0.05 / 5) × 5)` seconds | miss/hard: `maintain` duration |
| `distance` | every anchor distance `>= target` and effort not hard | `increase-distance`: `round1(max(target + 0.1, target × 1.05))` metres | miss/hard: `maintain` distance |
| `bodyweight` | every anchor reaches `highTarget` | `increase-reps`: reps `min(maxReps, highTarget + 1)` (default `maxReps=20`), load stays bodyweight | miss & not hard: `increase-reps` `min(highTarget, minReps+1)`; hard: `maintain`, reps `highTarget` |
| `weighted-calisthenics` | `allHit` and effort not hard | `increase-weight` on added load one equipment step; reps reset to `low` (range) or fixed target | miss: `increase-reps` as Double; hard: `maintain`; capped ladder follows stage E |
| `assisted` | every anchor reaches `highTarget` | if assistance `> 0`: `reduce-assistance` by `stepKg` (default 2.5 kg; bands `H→M→L→none`); reps `highTarget`. If assistance is already `0`: `increase-reps` `highTarget + 1` | miss & not hard: `increase-reps` as Double; hard: `maintain`, current assistance, reps `highTarget` |

Policy fields that are not relevant to the chosen method are ignored and reported as `ignored-policy-fields`. A policy can lower `maxJumpPercent`/set `stepGuard`, but cannot invent a load.

### D5. Stage D — automatic adjustment guard precedence

Evaluate conditions independently and record every observed condition in `adjustments[]` with `{type, observed:true, applied, deferredBy?}`. The **single** winning automatic adjustment follows this strict order:

1. **Invalid destination/input** → status `unavailable`/`needs-input`, action `insufficient-evidence`, reason `invalid-input` or `needs-training-max`/`needs-load-reference`.
2. **No comparable evidence** → action `insufficient-evidence`, reason `baseline`; show plan target only.
3. **Incomplete/unfinished latest comparable occurrence** → action `maintain` (or `insufficient-evidence` when no prior load), status `held`, reason `incomplete-latest`.
4. **Deload** (`planned` or `applied`) → action `deload`, status `held`; targets are the deload-resolved prescription; no increase. Deload sessions are not progression evidence. A completed planned deload does not trigger a second reduction on the next normal week.
5. **Return** — `restart` (≥42 days) or `ease-back` (15–41 days): action `resume`, no automatic increase. Ease-back holds last clean load and rebuilds reps (`low` for a range, fixed target for fixed, `min` for AMRAP); time/distance hold last duration/distance. Restart keeps the same rebuild target but requires the athlete to choose a starting load (`requiresStartingLoad:true`, `loadKg:null`, status `needs-input`). `<15` days is normal.
6. **Repeated stall** — three latest clean comparable misses at the same load/target/convention, each complete/finished, span `14–56` days, no >1% e1RM improvement (or equivalent minimum metric for non-weighted shapes), latest anchor below ceiling. If latest effort is hard/failure or recovery caution is present: `reduce-weight` one equipment step down when feasible; if no lighter step exists or the mode is non-weighted: `reduce-volume` with set count `max(1, currentSetCount - 1)`. Otherwise `reduce-volume` with `max(1, currentSetCount - 1)`, load unchanged. No automatic deload or TM reduction.
7. **Recovery caution** (`watch`/`high`, when `recoveryAwareProgression`/policy guard enabled) — computed after the base candidate C. If the candidate would increase load, reps, sets, duration, distance or reduce assistance, replace it with `maintain` at the pre-increase current target; record `recovery-hold` applied and explain the signal/source and what clears it. If the candidate is already a hold/maintain, keep it and record recovery as observed. Never reduce load/volume solely for recovery.
8. **Hard effort/failure** — if the base candidate would increase (or effort is hard/failure), hold at `maintain`: current load, `highTarget` reps (range top, fixed target or AMRAP min); time/distance target unchanged. Never turn a single hard session into a deload or load reduction.
9. **Base result** — stage C result applies when none of 1–8 wins.

A higher-priority guard applies even if lower guards also trigger; lower guards remain visible as observed/deferred. Recovery never suppresses a reduction suggested by stall; stall never overrides deload or return; invalid evidence never falls through to return/stall/base.

### D6. Stage E — equipment feasibility and rounding

All load changes and percentage/relative targets resolve in the display unit through one owner:

- **Owned ladder** (setup ladder, dumbbell per-unit ladder, machine stack): the next rung is the first owned rung strictly greater than current for an increase; decrease is the first owned rung strictly less; nearest target picks the closest rung and on an exact tie chooses the **lower** rung. A ladder end returns `equipment-cap` and the automatic action becomes `maintain` with requested/applied values retained.
- **Plate-loaded barbell** (profile plate setup): increase chooses the heaviest exact plate-buildable total in `(currentDisplay, currentDisplay + stepDisplay]`; decrease chooses the heaviest buildable strictly below current; nearest target picks the closest buildable total and on an exact tie chooses the lower. No buildable value inside the interval returns `equipment-step` and a hold, with requested/applied and alternatives. A target below the bar or with no plates is infeasible.
- **No ladder/plates**: snap to the nearest display-unit step grid; ties choose the lower value. Display values convert back to canonical kg rounded to 2 decimals.
- **Assisted bands** step `H→M→L→none` (highest assistance to none); band weights/assisted steps must be present in the equipment context.
- **Bodyweight** has no external load step; it advances reps only. Weighted calisthenics uses added-load ladders/step and, when bodyweight is known, the `total-load-ratio` guard on `(bodyweight + addedLoad)`.
- **Step guard** applies only to an increase/nearest external load:
  - `legacy-ratio`: compound reference 10%, ceiling 20%; isolation reference 5%, ceiling 10%; an increase above the reference is allowed only with `strongEvidence` (extra reps beyond threshold or effort rated easier) and never above the ceiling. (This is the compatibility default for migrated legacy policies.)
  - `absolute`: owned rung/step is authoritative; no relative guard.
  - `total-load-ratio`: same reference/ceiling bands computed on `bodyweight + load`; if bodyweight is unknown, falls back to `legacy-ratio`.
  - `none`: owned rung/step is authoritative.
- The result records `{requestedKg, requestedDisplay, appliedKg, appliedDisplay, rule, equipmentVerified, blockedReason?, tiedLower?}`. An automatic infeasible request becomes `maintain`/held with `equipment-step` or `equipment-cap` adjustment and warning; it never jumps outside the owned rung or step policy. Time/distance/reps-only targets have `equipmentVerified:true` with `rule:'not-applicable'`.

### D7. Stage F — explicit athlete selection and overrides

An override is valid for this session only when:

- `sessionOccurrenceId` is present in the override and exactly matches the destination's immutable session occurrence; `scope:'session'`. Missing binding, malformed/mismatched scope or occurrence is rejected.
- It is not expired (no finish/discard/restart; optional `expiresAt` strictly after `destinationDate`).
- At least one target field is present and valid: weight `>0..1500 kg`, reps integer `1..100`, duration `>0..86400 s`, distance `>0..100000 m`, sets integer `1..20`, assist `0..500 kg`, band in `L/M/H`.
- Explicit `blockId`/`setId` values must be canonical, unique and present in the destination; cross-block combinations, stale/deleted/unknown identities, ambiguous identities and warm-up-only targets are rejected. Never redirect an invalid explicit target to another set/block or to a fallback first target.
- Every supplied field must be compatible with the selected target mode/shape: weight only for `weighted`/`addedLoad`; reps for `reps`; duration for `time`; distance for `distance`; assist for `assisted`; band for `assisted`/`banded`. Incompatible fields reject the whole override rather than partially applying.
- A malformed/expired/mismatched/incompatible override is ignored with an `invalid-override-ignored:<reason>` warning; the complete automatic recommendation (including targets, warnings, adjustments, equipment state and confidence) is unchanged except for that warning/adjustment record.

When valid:

1. Apply the override target to the validated explicit block/set, or by default to all non-warm-up working sets in the primary block of the recommendation; never mutate an unselected target.
2. Keep the athlete's requested load as the applied display target; do not silently round it to an owned rung.
3. Independently verify feasibility through stage E's exact check: `equipmentVerified:true` only if the chosen load is an owned rung/exact plate-buildable/step-grid-valid (or no external load applies). If not, `equipmentVerified:false` and warning `manual-target-not-equipment-verified` is added; the target is still shown as the athlete's explicit choice, never labelled equipment-verified.
4. Preserve `original`: the complete pre-override automatic recommendation (action, targets, policy, warnings, adjustments, equipment records, fallback, explanation). Do not remove or suppress any original warning.
5. Set the final `action:'manual-selection'`, `status:'actionable'` (unless a stage-A invalid input still blocks), attach `override:{overrideId, scope, target, reason?, equipmentVerified, originalAction}`, and explain both: “Your override …; suggestion was …”.
6. Overrides never change history, policy, training max or program. “Use target” fills blank set rows only and never ticks completion. Long-term change requires the normal program/policy editor or explicit “save as exercise default” with confirmation; those are separate writes.

### D8. Stage G — final result and explanation

`NextSessionRecommendation` contains: deterministic `recommendationId` (hash of session occurrence/block/policy/evidence context, independent of override), `sessionOccurrenceId`, `destinationDate`, `action`, `status` (`actionable|held|needs-input|unavailable`), `targets[]` (one per destination set with role, requested/applied target, equipment record), optional `original` (when overridden), `override`, `policy: {preset, source, sourceLabel, chain, summary}`, `rule`, `evidence` (latest comparable, excluded rows and reasons, stall summary), `adjustments[]` (all observed conditions with applied/deferred status), `warnings[]`, `confidence`, `fallback`, and `explanation[]` generated only from these structured fields.

Status/action mapping:

- actionable: `increase-weight`, `increase-reps`, `increase-duration`, `increase-distance`, `reduce-assistance`, `add-set`, `reduce-weight`, `reduce-volume`, `manual-selection`.
- held: `maintain`, `deload`, ease-back `resume`, incomplete-latest hold.
- needs-input: baseline/restart needing starting load, missing training max/reference, invalid destination input without a safe target.
- unavailable: malformed destination that cannot be evaluated safely.

No caller re-derives weights, actions or rationale; surfaces consume this object (and the existing 0.40 wrappers map old names only at compatibility boundaries).

## E. Deterministic conflict handling and truth table

The complete guard combination table is in [`18-precedence-truth-table.md`](18-precedence-truth-table.md). Its rules are:

1. Automatic guard priority is `deload > return > stall > recovery > hard-effort > base`, after the input/baseline/incomplete-evidence gates. A higher guard's action wins; lower guards are still recorded as observed/deferred.
2. Recovery converts only an automatic **increase** into `maintain`; it never reduces load/volume and never rewrites policy/training max.
3. Stall uses hard-evidence or recovery flags to choose its reduction mode, but stall remains higher priority than recovery/hard for selecting the action.
4. Stage E feasibility can convert an automatic increase/reduction into `maintain`/held (or `reduce-volume` for infeasible stall reduction) and must preserve requested/applied/warning.
5. Stage F override is applied **after** all automatic layers. It always wins the displayed target, always preserves `original`, never removes warnings, and reports its own `equipmentVerified` state. It never retroactively changes stages A–E.

## F. Rounding and determinism examples

See [`08-worked-calculation-examples.md`](08-worked-calculation-examples.md) for scenarios S01–S23 and the M1 regression suite for executable expectations. All constants are exported from the dormant modules; no magic numbers are duplicated in renderers. Numeric rounding uses canonical kg with 2-decimal storage precision and display-unit step/plate rounding; ties always choose the lower value. No evaluator depends on locale, `Date.now()`, mutable inputs or iteration order of an unordered map.
