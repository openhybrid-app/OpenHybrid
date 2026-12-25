# 07 — Progression calculation specification (proposed)

Status: **PROPOSED**, deterministic and pure. Nothing here is implemented in production. All example numbers are synthetic. Canonical storage is kg; percentages/rounding operate at the boundary through `js/progression/rounding.js`.

## A. Function shape and stages

A recommendation is a pure function:

```
recommend(input) -> NextSessionRecommendation
input = {
  destination: { program, week, day, sessionDate, block, resolvedSets, policy, deloadRule,
                 trainingMaxCandidates, equipmentProfile, setup, unit, athleteOptions },
  history: ComparableEvidence[],   // ordered newest-first; already activation/program scoped where required
  context: {
    sessionState?: 'planned'|'in_progress'|'finished'|'adapted'|'return-adjusted',
    recoverySignal?: 'high'|'watch'|null,
    returnStage?: 'normal'|'ease-back'|'restart',
    deloadContext?: {kind:'planned'|'applied'|'none', ruleId?, source?} | null,
    schedule?: {missedSessions?:number, moved?:boolean, unplanned?:boolean},
    overrides?: RecommendationOverride[],
    todayISO: string
  }
}
```

Stages (never mutate state):

1. **Resolve policy** with explicit source chain (precedence §B), training-max candidate and rounding/equipment context.
2. **Validate destination**: policy valid, block/sets complete, shape/load/references resolved, training max available if required, setup/environment valid. Invalid → `needs-input`/`unavailable` with reason code; never substitute 0/guessed load.
3. **Build comparable evidence** (§C): filter eligible anchors by class, date, activation/program, identity, setup, environment, adaptation/return state, target compatibility, finished status, completeness and loading conventions. Count/report excluded occurrences. Use the latest *comparable* occurrence, not blindly the latest row.
4. **Apply guards in fixed order** (§D): session state/incomplete → planned or applied deload → return stage → recovery caution → repeated stall → effort/failure → policy rule.
5. **Compute targets** for every prescribed set using bounded primitives (§E), including anchor→support dependencies (top-set %), TM percentages, volume changes, duration/distance/bodyweight/assisted rules.
6. **Round and feasibility-check** (§F): requested target → equipment/profile/setup ladder or plates → applied target; blocked/infeasible holds with alternatives, never jumps outside owned equipment.
7. **Apply athlete override** if present for this session/set (recorded, expiring, with reason); compute final display/action.
8. **Attach structured explanation** (rule id, evidence, adjustments, rounding, confidence, fallback) and return. No caller re-derives.

## B. Policy representation, defaults and inheritance

Policies are normalized `ProgressionPolicy` objects (see §06). Built-in method presets are immutable code definitions with a stable `version`. Custom policies are normalized overrides/diffs that inherit from a parent preset or explicit fields.

### B.1 Deterministic precedence (highest first)

1. **Explicit per-set prescription override** (e.g., a set marked manual or fixed; or an explicit set-level `progressionOverride`).
2. **Block/day-level override** (`block.progression` or preserved legacy `day.progressionStyle`).
3. **Program-level policy** (`program.prescriptionPlan.progression`; legacy `program.progressionStyle` maps here).
4. **Exercise preference** (`settings.exercisePrefs[exerciseKey].progressionStyle/policy` and preferred effort range).
5. **Global default** (`settings.progressionStrategy` / Settings → Training → Progression policy).
6. **Built-in default** (`double`, goal `strength`, target range from prescription, step from setup/equipment/global 2.5 kg).

This preserves the 0.40 order (`override > workout/day > program > exercise > global > default`) while adding per-set/block scope. Existing authored J&T/Shed programs remain owned by their program model adapter at the same position as a specialized prescription source (block-level authored policy) and are migrated to generic policy/recipe objects where equivalent; authored assessment phases that do not fit the generic policy return `maintain`/authored-label without fabricating progression.

- Invalid/unknown policy values at any level are ignored with a validation report; the next lower valid level is used, and the UI shows “Invalid policy ignored (using …)”.
- A policy resolution returns `{policy, source, chain:[...]}`. UI/explanation must use `source/chain`, never guess.
- `manual` policy: no automatic increase/add-set/reduce actions; still evaluate evidence to display previous/reference and `maintain`/`unavailable`; athlete controls targets. It can still surface configured deload/return/recovery advisories if explicitly enabled; defaults only show them as information, not change targets.
- Target effort resolution: set effort > block effort > plan prescription effort > exercise preference effort > none. Missing effort is unknown, never 0 RIR. A policy may have its own target effort, which acts as default only when no more specific target exists; store in resolved policy/explanation.

### B.2 Policy primitive fields and method defaults

| Method | Default rep rule | Default load rule | Default volume rule | Default effort behaviour | Guard defaults |
|---|---|---|---|---|---|
| `manual` | preserve target | none | none | info only | standard validity |
| `linear` | fixed target; no rep build | + one equipment step on all working anchors meeting target (all working sets or configured anchor set) | none | hard effort/failure holds; optional easier trigger | complete, finished, comparable |
| `rep` (rep-first) | fixed/range: add +1 rep per session until target ceiling (fixed target may use configurable `extraReps`, default +2 like current rep-first; explicit range caps at prescribed top unless configured) | + one step when reps reach ceiling and effort allows; reset to range low/fixed target | none | hard/failure holds | complete, finished, comparable |
| `double` (default) | range/fixed: add +1 rep to lowest anchor set's next target, capped at top; fixed target uses configurable goal buffer (+0/+1/+2) | + one step when all anchors meet top and effort allows; reset to range low | none | hard/failure holds | complete, finished, comparable |
| `triple` | reps → sets → load configurable order | + one step only after set ceiling reached? Define default: reach rep ceiling → add set (up to maxSets) on next session; once at maxSets, all sets hit ceiling → add load and reset sets to base/min and reps to low | add set per `volumeRule.everyNSuccesses` (default 1) until maxSets; reset on load step if configured | hard/failure holds; easy can accelerate step if explicit | complete, finished, comparable |
| `autoregulated-rir` / `autoregulated-rpe` | same as double unless `effortRule.advanceOnEasy` allows early load; range/fixed rules | load step or early load when valid enough ratings are easier than target range and min reps met; hold on harder/failure; insufficient ratings → completed-work rule (Double) | optional volume rule | target range required for range comparison; else easier/harder heuristics | effort validation; incomplete ratings neutral/partial |
| `percentage` | fixed target reps | percentage of resolved TM/1RM/anchor; progression increments TM per schedule/rule | optional | hard/failure holds TM update | TM resolved and dated; compare sets to resolved targets |
| `training-max` | fixed/range depending block | TM cycle increment after successful cycle/week; percentage sets resolved from TM | optional | as configured | TM resolved; explicit update preview |
| `top-set-backoff` | top set target; back-off loads = % of top set or TM/anchor, back-off reps fixed/range | progression applied to top-set anchor; back-off targets recomputed from new top target; optional back-off progression rule separately | optional | top-set effort/AMRAP evidence; back-offs support | top set present; references ordered |
| `volume-accumulation` | fixed/range | none unless load rule present | +1 set per configured N successful sessions until maxSets; deload may reduce sets | holds on hard/failure; misses do not add sets | complete, finished, comparable |
| `time` | none (time shape) | duration increment (default +5% rounded to 5 s, min +5 s) on all anchor sets meeting duration; effort holds; reset? no | optional | hard holds | duration target numeric >0 |
| `distance` | none (distance shape) | distance increment (default +5% rounded 0.1 m min? configurable; current adaptive +5% rounded 0.1 m) | optional | hard holds | numeric >0 |
| `bodyweight` | reps build (range/fixed) | no external load; add reps to ceiling; optional transition to weighted rule only via explicit config | optional | hard holds | complete reps; bodyweight not stored as fake load |
| `weighted-calisthenics` | reps then added load | initial added load can be 0/bodyweight; + configured added-load step (e.g. 2.5 kg) once rep ceiling met; rounding applies to added load; equipment step policy uses total system load when bodyweight known or explicit absolute-step config | optional | hard holds | bodyweight value optional for display/ratio; added load tracked |
| `assisted` | reps build | reduce assistance by configured step (assist kg or band tier L→M→H→none) once all reps met; no reduction when assistance already 0 (then reps increase) | optional | hard holds | assist value/band identity present |
| `custom/configured` | explicit primitives | explicit | explicit | explicit | explicit |

All methods share base guards: finished status (unless policy allows in-progress; default requires finished), complete prescribed anchor sets, valid shapes/load modes, no role/origin unless explicitly allowed. Goal buffers (`strength 0`, `hypertrophy +1`, `endurance +2`) are optional policy defaults, not hardcoded globally; legacy Double retains existing goal buffer behaviour for compatibility when no explicit policy replaces it. Policy versioning in code ensures changing defaults is a reviewed change with regression tests.

### B.3 Existing behaviour parity (preserve unless owner approves change)

- Default legacy program/athlete with no new policy resolves to Double with goal buffer from `settings.progressionGoal`, step from setup/equipment/global, target effort from prescription/exercise, recovery caution when `recoveryAwareProgression` on, return thresholds 15/42 days, deload hold.
- Existing outputs for TI1 and adaptive for supported shapes must match in golden tests except documented fixes A1/A2/A7/A8 and any owner-approved policy changes. Where compatibility conflicts with corrected behaviour, the fix is explicit and listed in the audit/decision record.
- New structured-set defaults are applied only to new v2 plans; legacy straight-set logs keep remaining legacy analytic semantics (see §06).

## C. Comparable evidence builder (normative)

### C.1 Scope

- **Activation/program:** progression history is scoped to the same `activationId` and `programId` for programmed sessions. One-off sessions do not become programmed progression requirements; import/archived sessions are available reference/history but not active-program progression evidence unless an explicit policy asks for all-history (default: activation only, matching current). Exercise-history screens may show all history with source labels.
- **Slot/day:** same weekday/day slot for the same program day by default (preserves existing `days:[day]` scoping). Policy option `slotScope:'program-day'|'exercise-day'|'any-day'` (default program-day). Reference setting `samePlanDay` vs `lastWorkout` is configurable at exercise/policy level (new; default same day preserving existing).
- **Identity:** exact canonical `exerciseId` (catalogue aliases resolved) or exact custom identity. Never transfer evidence across different exercises or substitutions unless policy explicitly `onSubstitution:'transferByPolicy'` (not default; still no automatic transfer from replaced exercise to a different lift). Substituted rows have `origin` and are marked incomparable for the original destination; the substitute builds its own evidence under its own identity.
- **Setup identity:** exact `setupId` bucket; `null` legacy/unstamped bucket separate; mixed/malformed sessions fail closed. Existing behavior preserved.
- **Environment identity:** exact `equipmentProfileId` match; legacy/unstamped rows only compatible with legacy/unstamped or when the destination has no active stamped profile? Policy: if both prior and destination have stamps and differ → incomparable; if prior unstamped, mark `legacyEnvironment` and usable as reference only (or comparable if `allowLegacyUnstamped` policy true; default current behavior keeps legacy usable only when destination has no stamped environment? Need deterministic). Approved proposal: environment-stamped destination requires same environment or legacy-unstamped rows marked `legacy-fallback` with lower confidence; **never** compare two different stamped environments. If no active/session profile, use legacy behavior. UI shows “Different gym: treated as a new baseline” when strict. Configurable `environmentPolicy:'strict'|'allow-legacy'`; default strict for new v24 with legacy compatibility flag in migration/explanation.
- **Machine/setup identity:** setupId plus profile environment; machine stack differs by profile; setupId name/ID captures exercise setup (bench height/seat etc.). Display machine name/setup in explanation.

### C.2 Set eligibility for progression anchors

- Exclude warm-ups (`W`/warmup), uncompleted rows, invalid shape values, and (`excludeTechniqueSets` default true) drop/rest-pause/myo/cluster segments/rows, failure-only extras, standalone technique rows.
- Include `working`, `top`, `amrap` (when configured as anchor), timed/isometric, distance/carry, bodyweight/weighted/assisted/banded according to policy shape/load support. Back-off rows are support (volume/evidence) unless policy `anchorScope:'allWorking'` explicitly includes them (different loads must then be normalized as separate set targets; a policy comparing all sets requires same shape/target or evaluates each group by target equivalence).
- For `top-set-backoff`: anchor = top set(s); back-offs are support; if no class top exists, first eligible working set is implicit anchor (with source `implicit-top`) unless policy requires explicit top.
- For `allWorking` (uniform prescription): all eligible working rows must have a uniform actual load signature/shape/convention; mixed loads within same target class fail closed as `uncomparable` with reason (unless policy explicitly uses `perSet` targets and compares each set to its own target group). For per-set heterogeneous targets (pyramid, top/backoff), compare each set to its own target/role group rather than requiring all equal.
- AMRAP/failure: per policy; failure on a non-AMRAP working set is hard effort evidence; AMRAP below min target is a miss; AMRAP above cap still logs but progression uses configured cap/effort rule. Failure flag is valid even unrated; contradictory failure with RIR>1 is neutral per existing rule (unified).
- Timed/distance: shape-specific; no e1RM.

### C.3 Occurrence validation

An occurrence is comparable only when:

1. `sessionStatus === 'finished'` (default; policy may require explicit finish; in-progress/partial → `incomplete`, not comparable, no suggestion except hold/wait).
2. Session is not `adapted`/`return-adjusted`/time-reduced/reduced-by-policy for progression evidence by default (reason code `adapted-session`, `return-reduced`, `reduced-session`; display as reference but no automatic increase). If athlete completed full original prescription after an adapted start? Use snapshot comparison: if actual completed eligible anchor sets match original prescribed count/load target within tolerance and no return reduction applied to anchors, may be comparable; else not. Simpler default: any session with `adapted/returnAdjustments/reduced` summary is `non-progression-evidence`; explicit `progressionEligible` per set can override with explanation.
3. Planned set count matches destination target count for the anchor scope, unless policy supports flexible/AMRAP sets. Partial prescribed sets or extra unplanned sets → insufficient/uncomparable as configured (default incomplete/uncomparable; current behavior holds on both). Show counts in explanation.
4. All required anchor sets have valid completed values (shape-valid, non-negative/positive, rep count within entry limits; weighted requires positive load; bodyweight/assisted/banded according to mode).
5. Load mode uniform per policy target group; conventions/load basis/calc cohort compatible (frozen frozen snapshots; never compare legacy and versioned cohort as identical improvement without flagging; existing current behavior fails closed for mixed conventions; maintain).
6. Effort data valid; invalid/conflicting ignored as unknown; unrated is neutral (not zero RIR). Ratings counted only if at least 2 ratings and ≥ half eligible sets (existing threshold; small set special case existing `ratedEnough`), or explicit failure flag; partial ratings reported as partial/neutral.
7. Prescription compatibility: destination target shape/range/effort/set count/role matches the occurrence's captured prescription snapshot/target. Older legacy rows use `tr`/target stamps and current plan if no snapshot; if no trustworthy stamp, incomparable. For policy edit changes, existing history with old target is not compared as current evidence (user sees history but progress starts a new baseline). Resolved target snapshot at session capture prevents retroactive mismatch.
8. Environment/setup identity compatible as §C.1.
9. Completed on a date strictly before destination date; same-date records excluded from prior evidence by default (current behavior).
10. Incomplete/partial independent sides: both sides complete required; equal sides for a single target (current behavior); mismatched sides → uncomparable/partial; no e1RM from partial.

### C.4 Evidence quality/confidence

`confidence` is a reasoned label, not a statistical probability:

- `high`: complete finished comparable recent evidence, uniform target, valid effort (if policy uses effort), low ambiguity, same environment/setup, no recovery/return/deload layer.
- `moderate`: complete comparable evidence but one uncertainty (unrated effort when policy uses effort, legacy environment fallback, new setup baseline, short history, adapted? adapted is excluded not moderate).
- `low`: sparse/partial confidence (e.g., one set special case, legacy row, no bodyweight for weighted calisthenics display, no setup history, stale by gap but not return).
- `none`: no evidence/baseline/needs-input.
Missing data never raises confidence. Explanation lists why confidence is lower.

## D. Guard precedence (deterministic)

Order when multiple conditions apply (first applicable wins for the overall action; each condition still recorded in `adjustments[]`/`evidence[]` for explanation):

1. **Input/destination validity** (unresolved TM, missing setup/equipment for required mode, invalid policy/target, unknown shape) → `needs-input`/`unavailable`; no target guess.
2. **No evidence yet** (first time baseline) → action `baseline`/`insufficient-evidence`, targets show plan prescription only, explanation “Today sets your baseline”; no automatic increase.
3. **Session evidence invalid** (unfinished/partial/uncomparable/adapted/reduced/return-reduced/stale incompatible prescription) → hold/maintain or `insufficient-evidence` with specific reason; no increase. (For a latest uncomparable occurrence, do not silently skip to older occurrence for standard progression? Proposal: if latest session for destination is incomplete/uncomparable/adapted, **stop and explain**, matching current conservative behavior; older history is shown in evidence/reference only. Exception: a session with a different target program/replaced exercise is filtered out before "latest".)
4. **Planned/applied/custom deload current week** → no increase; action `deload` or `maintain` with deload context; follow prescription/deload rule; explanation “Planned deload — follow lighter prescription; no increase suggested.” If no deload target resolved, maintain.
5. **Return stage** (`ease-back`/`restart` from `progressionReturnStage` based on last app-origin session date; existing thresholds ≤14 normal, 15–41 ease-back, 42+ restart):
   - restart: action `resume`, no automatic target increase; recommend choosing starting load/plan reference; optional configured reduction preview (e.g. 10–15% / reduce sets) presented as non-binding choices; target may be `repeat-session` scaled by user choice.
   - ease-back: action `resume`/hold with load maintained and reps reset to range floor (current behavior) or configured ease-back; no load increase; if RPE/hard effort, hold. Explanation names gap days; never medical.
6. **Recovery caution** (`recoverySignalForState` high/watch, only when `settings.recoveryAwareProgression !== false`; policy guard `respectRecoveryCaution`): if the policy rule would increase load/reps/sets, convert to `maintain`/`repeat-session` (hold current target) with adjustment `recovery-hold`, explanation names signal/source and “readiness/load caution; progression policy unchanged; cleared when signals ease”. Never auto-reduce based solely on recovery; if policy explicitly configures recovery reduction and athlete enabled it, action `reduce-volume`/`reduce-weight` with explicit preview/apply—never silent. Do not apply caution to deload/return stages (already handled earlier) or to insufficient evidence baseline.
7. **Repeated stall** (3 latest comparable misses at same ceiling within 14–56 days, no >1% e1RM improvement; or policy-defined N/span; existing thresholds default):
   - If hard effort/failure or recovery watch/high present → action `reduce-weight` (one equipment step down) if feasible, else `reduce-volume`/`maintain` with review; default current adaptive behavior for weighted; for non-weighted assisted/bodyweight/time/distance use explicit `reduce-volume`/`review-volume` (assisted could reduce? reducing assistance is progress, not deload; use review/maintain with explanation).
   - Without hard effort/fatigue → `reduce-volume`/maintain and review; hold load/reps; never auto-deload from stall alone.
   - Explanation names comparable sessions, dates, loads/reps, span, progress check.
8. **Hard effort/failure** on comparable latest session (failure flag valid or >=2 ratings & >=half sets RIR≤1, or target effort harder/mixed; for autoregulated, prescribed range comparison): action `maintain` at current load/achieved target (current behavior holds target reps = target high or achieved minimum; define: hold current load, target = prescribed top if all sets completed target? If missed and hard → hold load, repeat achieved min/target; keep current rule: held reps = targetHigh on hit, else min(targetHigh, actualMin)). Do not reduce load unless repeated stall/reduce rule. Explanation quotes effort/failure.
9. **Policy rule** now computes action/target from comparable latest evidence & policy:
   - If latest hit all anchors and effort allows → `increase-weight` (or `increase-reps`/duration/distance/assistance depending method).
   - If missed and policy is rep-building/double/rep/autoregulated and not hard → `increase-reps` (target next rep = deterministic rule; see §E).
   - If miss under linear → maintain (repeat target).
   - If met but hard → maintain (handled in 8).
   - If policy says add-set (triple/volume) and conditions met → action `add-set` with target set count (does not change weight/reps) unless set ceiling forces load step.
   - If policy manual → maintain/repeat with previous reference.
10. **Equipment feasibility/rounding** applied at step 9 output; if requested load has no feasible rung/plate within policy, action `maintain`/`insufficient-evidence` with `outcome:'equipment-step'`/`no-increment` and alternatives; never silently exceed configured step policy. For weighted calisthenics added load rounding uses added-load ladder/step; proportion guard optionally total load (bodyweight known) per policy.
11. **Athlete override** (if present and valid for this session/set/block) → final action/target uses override with `override` adjustment; preserves original recommendation in explanation (“You chose …; suggestion was …”). Overrides never modify policy/history unless athlete explicitly saves default through normal settings/program editor with confirmation.

**Tie-breaking:** higher-precedence guard wins; within policy, first anchor set order determines target; rounding chooses nearest feasible within step policy (see §F); if two feasible values equidistant, choose lower (never overshoot). Dates/ties use stable ordering by date, session timestamp, week/day, activityId.

## E. Policy rule primitives (default formulas)

Let anchors = eligible anchor sets for the occurrence/destination, `targetLow/high` = parsed rep range (fixed target: low=high=reps; extraReps only for fixed target when policy allows), `minReps = min(anchor reps)`, `allHit = every anchor reps >= targetHigh`, `effort` = effort evaluation of anchors, `incrementKg` = resolved setup/equipment/global step (canonical), `anchorWeight` = uniform anchor load (weighted) / assist / band / duration / distance / bodyweight reps.

### E.1 Rep targets (reps/duration/distance)

- `double`: if !allHit and not hard → next reps = `min(targetHigh, minReps + 1)` (for range), or fixed target with goal buffer: if fixed and policy allows buffer, next = min(targetHigh + buffer, minReps+1) while below targetHigh+buffer? Preserve existing: Double fixed target with goal buffer only loads after `targetHigh + goalBonus`? Existing adaptive: threshold = targetHigh + goalBonus for extraRepsAllowed (fixed); then when actualMin >= threshold load up; else rep-up next min(threshold, actualMin+1). For explicit range threshold=targetHigh. Use this exact rule as Double default. For rep target next, cap at threshold.
- `rep-first`: fixed target with extraReps (default +2, or goal buffer max 2 as existing); range explicit caps at top (no extra). If below threshold → rep-up next `min(threshold, minReps+1)`; if reached threshold → load-up reset to `targetHigh` for linear? Existing rep-first resets to target low for range or targetHigh for fixed? Existing adaptive `resetReps = strategy==='linear' ? targetHigh : targetLow`; for rep-first fixed low=high=target so resets to target. Good. Range rep-first reset to rangeLow.
- `linear`: fixed reps; if allHit → load-up at targetHigh reps; else maintain at targetHigh and same load (no rep-up).
- `autoregulated`:
  - effort easier than target (valid enough ratings) and minReps >= targetLow (or target) → advance load one step even if below top? Existing adaptive: if easier and all sets reached at least targetLow → load-up reset to targetLow. Keep.
  - effort harder/mixed/failure → hold/maintain (if missed or hit, hold load; target reps: if missed, current/ min? existing hard branch on miss holds min(targetHigh, actualMin); on hit holds targetHigh).
  - effort in-range → use Double/linear-like: hit target → load-up; miss → rep-up to min(targetHigh, minReps+1) (unless policy says hold).
  - insufficient/unrated → fallback Double with goal buffer (existing), confidence lower and explanation.
- `triple` default:
  - Track success streak / reps respected per anchor group; if not allHit ≤ rep threshold → rep-up as Double; if allHit and sets below maxSets and volume rule due → action `add-set` (next session target = current prescribed sets + 1, max maxSets; same load/reps? Default next load/reps same; after set added, set count becomes new baseline). When at maxSets and allHit → load-up one step, reset sets to base/min and reps to rangeLow (or target); never add set and load in same session unless explicit config. Volume addition requires explicit policy and preview? Recommendation `add-set` is advisory; applying to future template requires confirmation; UI can accept suggestion or athlete overrides. Policy at set/prescription can set initial/target sets.
- `time`: target seconds; allHit (all anchors >= target) & effort allows → next duration = `target + max(5s, round(target*0.05/5)*5)` (or policy increment) ; miss → maintain target (current behavior) or build within range if configured.
- `distance`: target metres; allHit → `target + max(1m? current max(1, round(target*0.05*10)/10) ; use policy increment)`, rounded to 0.1m; miss → maintain.
- `bodyweight`: same as Double/rep policy on reps; load stays bodyweight; once configured rep ceiling and `weightedTransition` enabled, action `increase-weight` with added load minimum step (only if policy explicitly enables).
- `weighted-calisthenics`: rep build to ceiling, then increase added load by configured step (e.g., 2.5 kg) if available/within step policy; reset reps to low; use total-system ratio if bodyweight known for step guard, otherwise explicit absolute policy. Rounding based on added-load ladder/step.
- `assisted`: on allHit reps, reduce assist by configured increment (kg or band tier); if assist reaches 0 and allHit -> increase reps (current behavior: if no assistance left, rep-up +1); miss -> rep-up/hold as Double; hold effort. Round assist to 0.25/0.5? Use configured assist step (existing incrementKg); band tiers order L<M<H assistance weights (L light, M medium, H heavy); reduce assistance from H→M→L→none; if assistKg from band weights use effective weight values to step.
- `percentage/training-max`: target load computed from TM/1RM %; actual performed weight may be rounded; all prescribed anchor sets completed at resolved load and target reps, effort allows → progression action per cycle rule: `update-training-max`/`increase-weight` target recomputed next week/cycle, with preview action (store new TM only on explicit apply or auto-increment rule if athlete enabled). If no cycle update due, action `maintain` with next set targets same; on miss -> maintain/repeat; repeated stall -> review/reduce per §D (TM reduction only via explicit rule/preview; don't mutate TM silently).
- `top-set-backoff`: top anchor = top set (or first working). Evaluate top set against its own target; back-off sets are support: if top set hit and effort allows → top load increase one step; back-offs recalc % of new top target for next session (or configured TM); if top missed → hold top load, target top reps next (Double/linear as configured); back-off targets remain % of held/top actual? For next session target, back-offs computed from the *next* top target (planned) if top increases, else current top target; show both requested/applied. Back-off sets do not independently block top progression unless policy `anchorScope:'topAndBackoffs'` (then require all hit).
- `volume-accumulation`: all anchor sets hit reps & effort allows and success count meets everyN and current sets < maxSets → action `add-set` with target set count +1; if maxSets reached → route to load progression rule if configured else maintain; on miss hold (no add); deload/recovery guards apply.
- `manual`: maintain/no automatic change; targets resolved from plan (static); if no static load -> athlete chooses.

### E.2 Load progression and rounding

- `incrementKg` resolution: setup increment (`exerciseSetup.incrementKg`) > active/session equipment profile exercise override (`profile.exerciseSetups[key].incrementKg`) > `settings.progressionIncrement` > 2.5 kg. Existing `setupIncrementKg`/profile does this; ensure environment-aware and canonical kg. Display step converted in display unit and rounded to display increments when rounding (existing behavior: suggestProgression rounds display to step; adaptive ladders use display values converted to canonical). Keep canonical storage; `displayWeightString`.
- Candidate next load:
  - If an owned ladder (setup ladder, dumbbell ladder for dumbbells, machine stack for exercise id) exists for the display unit: choose the first rung **strictly greater** than current display load (or first rung ≥ current + configured step? Current `nextEquipmentStep` chooses first rung > current, ignoring step if ladder exists; preserve: ladder is authoritative and "next owned rung"). If no rung above → hold `no-increment` (dumbbell cap).
  - Else plate-equipped barbell: choose heaviest plate-buildable display weight `> current` and `<= current + displayStep` using owned plate setup/bar/counts; if none → hold `no-increment` (existing `heaviestBuildableWithin`). Preserve plate rounding exactness; note plates are per-unit UI data.
  - Else (cable without ladder, machine no stack, custom): add display step (`incrementKg` converted) and round to step/0.25 display; convert back to canonical kg. If policy step is percentage (e.g., 2.5%), compute display percent and round to configured minimum increment/ladder.
  - Bodyweight/assisted/banded: no external load rounding; assistance step as above; band tiers discrete; band weights are per-unit UI data.
- Percentage/relative loads: compute requested display from TM/anchor in display unit? `TM` stored canonical kg; convert to display, multiply percent, round to equipment/step, convert back to canonical. Store `requested` and `applied` with rule/rounding record. For `% of top set`, use the actual resolved top target/load (or performed top set when config uses day max) — define reference in policy: default uses resolved next top target for next session target; day-max live back-off suggestion uses current entered top weight (existing J&T behavior) for in-workout guidance, clearly labeled.
- Equipment step guard (`assessEquipmentLoadStep`) remains available but is configurable per policy/setup: default legacy heuristic for backward compatibility (compound reference 10%/ceiling 20%, isolation 5%/10%); new policy option `stepGuard: 'legacy-ratio' | 'absolute' | 'total-load-ratio' | 'none'` default for new structured prescriptions? Recommend:
  - `absolute`: configured increment always allowed if owned (fixes 2.5 kg dumbbells/weighted pullups).
  - `total-load-ratio`: for weighted bodyweight/added-load use bodyweight+added load denominator; for normal lifts same as legacy ratio.
  - `legacy-ratio`: preserves current behavior when migrated.
  - `none`: always use owned rung/step (explicit athlete trust).
  New policies default to `total-load-ratio` when bodyweight is known for weighted calisthenics, otherwise `legacy-ratio` for legacy compatibility; allow athlete override per exercise/setup. When guard blocks, outcome `equipment-step`, action `maintain`, explanation names current/next/absolute/% and alternatives (smaller step/modify setup/use microplates).
- Never reduce below bodyweight? For weighted/assisted handle separately. For `reduce-weight`, choose previous owned rung (strictly lighter) if ladder; else current display − step rounded to step/equipment; if none exists, `reduce-volume`/maintain with review. For bodyweight/banded reduce reps/volume, not fabricated weight.

### E.3 Volume and effort rules

- `add-set` target set count = current prescribed sets + 1 (cap `volumeRule.maxSets` default 12/20; existing plan max sets 12; new default cap maybe 12 to avoid huge sessions; policy explicit). Applies to working anchor class only; warmups/backoff/drop segments not inflated. Applying to template future changes requires preview/confirmation; applying to current session un-started can add a set row via existing scaffold rules/preview; completed history never changed.
- `reduce-volume`: advisory target set count = current − 1 (floor 1/2) or per deload/volume rule; requires explicit athlete apply/preview; explanation cites evidence/reason.
- Effort comparison: compute status exactly like existing `evaluateEffortTarget` (unrated/invalid neutral/neutral/harder/easier/in-range/mixed, ratedEnough thresholds). Need define target-aware vs no-target: with target range, any rated anchor below rirMin−0.25 = harder; any above rirMax+0.25 = easier; both = mixed; valid only if ratedEnough. Without target range, hardEnough = ≥2 ratings and lowRir (≤1) ≥2 and ≥half rated; easier if ratedEnough and avg RIR ≥3. Failure flag always valid hard unless conflicts with direct RIR>1 (existing rule). Missing/invalid/conflicting ratings are neutral, never 0; report invalid/conflict counts.
- Failure: `failure` true valid hard; if AMRAP target has failure flag, effort rule uses it; on failure never increase load; if repeated stalls with failure see stall rule; `failure: true` with RIR >1 conflict is neutral (store as entered but evaluator doesn't use it; UI flags conflict maybe).
- Recovery guard as §D; history quality.

### E.4 Stall/deload/return rules

- Repeated stall exact default: 3 latest comparable occurrences (date groups) at the same load/basis/convention/target, each complete and finished; the latest has an anchor below the target ceiling; span 14–56 days; latest e1RM ≤1% above the best of the prior two; no >1% e1RM improvement. For weighted lifts use the comparable e1RM rule (legacy parity uses row e1rm); for time/distance/bodyweight/assisted where e1RM is unavailable use the corresponding measured value/minimum. This replaces both the TI1 repeated-miss rule and the adaptive previous-miss slice with one implementation.
- Stall action per §D7; never automatic deload; explicit `deload` recommendation can be offered separately when block-review/recovery evidence satisfies existing thresholds (e.g. `evaluateLighterWeek` or recovery high + repeated stalls); requires preview/apply.
- Return thresholds: use `PROGRESSION_RETURN` constants in `js/workout/adaptive-progression.js`: `EASE_START_DAYS = 15`, `RESTART_AFTER_DAYS = 41`; `progressionReturnStage(age)` returns `normal` for 0–14 days, `ease-back` for 15–41 days, and `restart` for 42+ days. Verified by probe `return_thresholds`.
- Ease-back default: hold load/current duration/distance; rebuild reps from the range low when the target is a range, or the fixed target value when fixed (`rebuildReps = low < high ? low : high`); no load increase; action `resume`/maintain with adjustment `ease-back`. Restart: action `resume`, no computed target increase; recommend choosing a starting load; optional configured reduction is previewed/applied explicitly, never silently.
- Deload rule default: existing planned deload halves sets floor 2 at read time; preserve for legacy. New DeloadRule fields allow volume halve/percent, load percent reduction applied to resolved target (preview/applied), effort cap; `autoApply:false` always; applying writes only untouched future week modifier/plan policy or a week-level deload override with Undo; progression guards hold during deload; after deload completion, next normal week resumes policy from last clean evidence; no jump beyond configured step; explanation says deload ended and what evidence is reused.
- Reduced training/illness: no medical inference. Optional self-declared `week.sessionContext[day] = { reducedTraining: true, reason?: 'illness'|'travel'|'fatigue'|'other', note?, createdAt }` marks an intentionally reduced/eased session; it remains in history/volume/recovery context but is excluded from progression anchors. Return staging for the athlete's readiness context uses the last clean non-reduced session date, so light sessions during illness do not reset a break or become load-up evidence. Existing return-plan/time-adaptation markers are also non-anchor. The UI provides an explicit optional “Mark as reduced session” action (owner decision #5); the system never infers illness from notes or symptoms.

## F. Worked decision examples & tests references

Full worked examples are in `08-worked-calculation-examples.md`; regression test matrix in `11`. Every worked scenario will have an automated test ID and a snapshot fixture using synthetic dates/loads.

## G. Explanations and overrides

- Explanation content is generated from structured fields, not freeform computed separately per screen:
  - Heading action + target per set/block.
  - “Last time” evidence (date, performed sets/actual load/reps, completion vs prescription, effort, role).
  - “Rule” (policy method + source chain + human summary; e.g., “Double progression · program override”).
  - “Why” bullets (all sets reached top; effort easier/hard; RPE/RIR; missed set; repeated misses; return gap; recovery hold; deload; equipment rounding; environment baseline).
  - “Equipment” (requested → applied, rule/plate/ladder; unavailable).
  - “Your choice” overrides (current override, clear).
- Override scope: “This session only” stored under `week.recommendationOverrides[day]`, expires with session; “Make default for this exercise” writes exercise preference/policy via normal settings/editor flow with explicit confirmation; “Edit prescription” edits program plan (future occurrences) with existing undo/revision. Override never edits historical sets or policy silently.
- If athlete uses suggestion, it only fills eligible blank fields (existing suggestion behavior); does not tick complete. Showing previous vs prescribed vs suggestion remains three distinct concepts.

## H. Determinism and testability requirements

- No `Date.now()`/`new Date()` inside pure evaluator except injected `todayISO`/`sessionDate`.
- No state mutation; snapshot input deep-frozen in tests.
- All outputs include reason codes, policy source, evidence and rounding records; tests assert structured fields, not only prose.
- Numeric math uses canonical kg internally with explicit rounding at display boundaries; avoid floating drift tests (use fixed precision helpers like existing `round2`/weight unit conversions). Decimal kg precision bounded 2 decimals; display formatting existing helpers.
- All filtering thresholds/constants exported and named for tests; no magic numbers spread across modules.
