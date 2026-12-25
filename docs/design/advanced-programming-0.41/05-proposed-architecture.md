# 05 — Proposed architecture

**Status:** PROPOSED for review. Nothing here is implemented in production.

## A. Design goals and constraints

1. **One canonical prescription model** — exercises, blocks and individual sets have stable identities and independent targets.
2. **One progression policy engine** — existing TI1/adaptive/legacy behaviours become adapters over one deterministic evaluator; no competing progression engines.
3. **One recommendation and explanation owner** — every surface (cockpit, Train preview, Home insight, receipt, stall list, Progress history) reads the same structured `NextSessionRecommendation`.
4. **Protected history** — completed work keeps exactly what was prescribed and performed; later program edits never rewrite past sessions.
5. **Preserve simplicity and existing behaviour** — ordinary straight sets remain one simple editor path and a fast five-column logger; advanced structures are disclosed only when requested; existing straight-set materialisation/analytics/PRs stay byte-compatible for legacy data.
6. **Local-first boundary** — no backend/account/telemetry/remote AI/new dependency; everything works offline in the PWA and Android WebView; all new state is validated and included in backup/import/export/Android mirror.
7. **Deterministic and auditable** — pure functions, explicit source/precedence labels, bounded schema, deterministic rounding, evidence arrays and reason codes; all rules unit-testable and reproducible.
8. **Sync-ready, not synced** — stable IDs, immutable date-stamped records and deterministic merge rules make a future user-controlled sync possible; no sync client is introduced.

## B. Current ownership to preserve or consolidate

| Concern | Current owner(s) | Proposed disposition |
|---|---|---|
| Plan/day/weekly targets | `js/engine.js::liftTarget`, `js/programs/editor/prescriptions.js`, `js/schema.js`, `js/programs/prescription-source.js` | Keep public function names as compatibility wrappers; canonical resolution moves to `js/prescription/resolve.js` + `js/prescription/legacy.js` |
| Per-exercise trajectory | `js/engine.js` TI1 (`evaluateProgressionDecision`, `computeTi1Diagnostic`, `resolveNextProgressionSlot`), `js/workout/adaptive-progression.js`, `suggestProgression` | Consolidate into `js/progression/evaluate.js`; keep exported wrappers until callers migrate; delete divergent reader/rule copies after regression parity |
| Style/effort precedence | `js/programs/progression-style.js`, `js/workout/exercise-progression.js` | Move into `js/progression/policy.js`; re-export to avoid churn |
| Effort read/normalize | `js/workout/effort.js`, `readSetEffort` in adaptive-progression, `progressionEffortReading` in engine | One `js/workout/effort.js` normalizer/read (RIR 0–4, RPE 6–10, conflict/invalid neutral); engine re-exports |
| Set validity/volume/shape | `js/workout/set-facts.js`, `js/set-utils.js`, `js/workout/set-calculator.js`, `js/workout/set-conventions.js` | Keep set-facts/calculator as low-level facts; add `js/progression/set-accounting.js` as the single contribution matrix; `set-utils`/records/muscle/analytics call it |
| Equipment rounding | `js/equipment-profiles.js`, `js/workout/plates.js`, adaptive `nextEquipmentStep`/`assessEquipmentLoadStep`, engine `heaviestBuildableWithin` | One `js/progression/rounding.js` + `js/progression/training-max.js`; equipment profiles remain canonical storage; environment filter passed everywhere |
| History query | `js/workout/exercise-history.js` | Keep date-strict owner; add identity/block/environment filters and comparable-evidence validation helpers |
| Records/e1RM | `js/strength/e1rm.js`, `records.js`, `pr-index.js`, `set-records.js`, `engine.computeExercisePRs` | Keep as record owners; consume `set-accounting` eligibility; no new PR rule |
| Recommendation display | cockpit `workout.js`, `session-preview.js`, `strength-insight.js`, `stall-list.js`, `session-recap.js`, `target-why.js` | All call `js/progression/recommendation.js`; remove duplicate diagnostic arguments/calls; `target-why` becomes explanation presenter adapter |
| Programs editor | `js/program_builder.js`, `js/programs/editor-model.js`, `js/programs/editor/prescriptions.js` | Extend UI around canonical model; keep undo/revision/save-failure patterns |
| Workout execution | `js/workout.js`, `templates.js`, `set-sheet.js`, `set-mutations.js`, `set-plan.js`, `timers.js` | Extend rows for set plan/snapshot/structure; keep five-column ordinary path and exactly-once completion/draft contracts |
| Backup/import | `js/state/import-validate.js`, `import-merge.js`, `import-export.js`, `../portability/*`, `js/state/migrations.js` | Add v24 normalization/validation/merge/coverage tests; no new store |
| Navigation/routes | `js/navigation/destinations.js` (524 intents) | Any new overlay/screen/intent must be declared there and tested; prefer existing sheets/routes where possible |

## C. Proposed module map (new pure layers)

```
js/prescription/
  model.js          canonical types, normalization, stable IDs, cloning, bounds
  resolve.js        effective blocks/sets/targets/training-max/percent loads; returns source labels
  legacy.js         legacy program/week/set -> canonical normalization + derived legacy mirror
  snapshot.js       freeze session prescription snapshot; restore/compare; validation
  import-export.js  plan/routine JSON v3 normalization + adjustment report (or extends program-json.js)

js/progression/
  policy.js         policy definitions, defaults, inheritance/precedence, configurable deload rules
  evidence.js       date-scoped comparable history, set eligibility, environment/setup/substitution/recovery/return context, quality/confidence
  evaluate.js       ONE deterministic evaluator: outcomes + rule source + evidence + fallback
  rounding.js       percentage/absolute/relative load resolution, owned ladders/plates, requested vs applied
  training-max.js   TM history/active resolution, updates (manual/tested/estimate/automatic rule)
  set-accounting.js contribution matrix for volume/working sets/PR/e1RM/records/fatigue/progression
  recommendation.js NextSessionRecommendation builder + explanation + overrides

js/workout/
  set-plan-builder.js  pure helpers for block/set structure expansion and UI models
  ...existing owners...
```

No new runtime dependency. All modules are plain ESM with JSDoc checked by `jsconfig.json`.

## D. Data flow and single authority

```mermaid
flowchart TD
  P[program.prescriptionPlan v2<br/>authoritative when present] -->|legacy adapter if absent| N[normalizeProgramPrescription]
  N --> R[resolveEffectivePrescription(program, week, day, trainingMaxes, equipment)]
  TM[(state.trainingMaxes<br/>immutable dated records)] --> R
  EQ[(equipment profile + setup + ladders/plates)] --> R
  R --> S[Session prescription snapshot<br/>week.prescriptionSnapshot[day]]
  S --> E[NextSessionRecommendation<br/>pure read]
  H[(dated history weeks/sets<br/>with identities + calc snapshots)] --> EV[evidence builder]
  EV --> E
  POL[policy inheritance<br/>global > program > block > exercise > set] --> E
  REC[recovery / return / deload / schedule context] --> E
  E --> U[Cockpit / Train preview / Home / recap / stall list]
  U -->|suggestion fills blanks only| L[Logged sets with prescriptionSetId + performed values]
  L --> H
  S -. no retroactive rewrite .-> H
```

**Single authority rules:**

- If `program.prescriptionPlan.version === 2`, it is the sole authority for exercise blocks/set prescriptions/progression policy for that program. Legacy `days[].lifts`, `prescriptions`, `weekOverrides.prescriptions`, `weeklyVolModifiers` are compatibility projections generated by the writer for old readers/export and are **not read** by the new engine (except `weeklyVolModifiers` phase metadata needed by existing phase/plan-calendar consumers until that is folded into the plan's week policy; those metadata fields remain authoritative for phase labels only until M4 completes the fold).
- If a program has no `prescriptionPlan`, the read-only adapter converts legacy fields into canonical blocks in memory every time (`normalizeProgramPrescription`). It never rewrites on read. The first intentional program edit upgrades that program to v2 and writes the compatibility mirror in the same transaction (storage-first rollback).
- Archived weeks and old exports are never migrated in place. History reading uses a legacy adapter for old shape; new sessions store snapshot + identities.

## E. Canonical prescription lifecycle

1. **Authoring:** UI edits a draft copy of `program.prescriptionPlan` (or normalizes legacy program into draft). Structural edits keep block/set IDs stable where possible (rename exercise keeps blockId/setId; replace exercise may keep blockId but marks identity replacement with new exerciseId and keeps old snapshot in history). Set edits assign new `setId` only for new rows; existing sets preserve IDs.
2. **Resolution (read):** for a given date/week/day, resolve effective week overrides/policies/deload/TM/equipment into concrete targets for each block/set. Each resolved target includes:
   - `target` (display + canonical kg/seconds/metres/reps/effort),
   - `source` (`legacy`, `plan`, `weekOverride`, `trainingMax`, `percent`, `deload`, `policy`, etc.),
   - `requested` vs `applied` load with rounding explanation,
   - `policy` source + rule summary,
   - unresolved state (`awaitingTrainingMax`, `needsSetup`, `uncomparable`, etc.) rendered honestly—never `0`/fabricated weight.
3. **Session start/materialisation:** before any set is completed, freeze `week.prescriptionSnapshot[day]` containing resolved blocks/sets, policy resolution, TM used, equipment profile/setup/unit, date, and generator version. The snapshot is authoritative for the session. Later program edits apply only to future sessions (or explicit "apply to this workout" preview before first completed set if supported; no silent mutation after a completed set).
4. **Logging:** completing a set persists performed fields plus `blockId`, `setId`, `exerciseId`, `prescriptionSetId`, `prescribed` target snapshot (expected load/reps/effort/rest/tempo), `prescriptionSnapshotVersion`. Duplicate/replace/insert rows preserve/clear identity per existing draft rules; row removal keeps `plannedSets` contract extended per block.
5. **Finish:** session summary stores snapshot reference/version and factual performed summary; archived/moved/edited sessions preserve snapshot; editing a saved session updates performed values but never rewrites the historical prescribed snapshot unless the athlete uses an explicit correction path (documented).
6. **Recommendation:** computed on read from comparable history up to destination date; recommendations never persist onto the plan or history automatically. For historical receipts, evaluate using evidence rows at/before that session's date and the frozen next-slot target; later sessions cannot retroactively change an old receipt.

## F. Progression policy inheritance and precedence

Single deterministic resolver (full details in `07`):

```
1. Exported specialized program model adapter (J&T/Shed authored model) — only where a block/set explicitly references it
2. Prescription-set / individual prescription override (highest authored level)
3. Exercise-block override
4. Program-level policy
5. Exercise preference (athlete default per exercise identity)
6. Global app default (Settings → Progression)
7. Built-in conservative default (Double progression, strength goal, 2.5 kg step unless equipment says otherwise)
```

- Workout/day-level style (`day.progressionStyle`) is carried as a block/day-level override preserving existing 0.40 behaviour: day style outranks program style. Proposed precedence: set override > block/day style > program > exercise > global > default. This matches existing `override > workout > program > exercise > global > default` order with block replacing workout. Include.
- A policy is a normalized immutable descriptor; higher-level entries include `source` and do not silently mutate lower levels. Resolving a policy returns `{policy, source, chain}`.
- Training max resolution: explicit set/block override TM > exercise+setup+environment active TM as of session date > none (unresolved, prompt/disable percentage set—never fallback to e1RM silently). Global TM manager writes dated records.
- Effort targets: set target > block target > plan target > exercise preference > none (consistent with current plan > exercise). Missing/invalid effort = unknown, not zero.
- Deload/return/recovery guards sit outside the policy and are returned as explicit adjustments/layers; they do not rewrite the resolved policy. Precedence order in §07.
- Migration parity: for legacy programs, the adapter must reproduce current `liftTarget`/J&T outputs for straight sets, weekly modifiers, deload halving, and existing progression style outcomes (except explicitly approved fixes A1/A2/A3/A6/A7/A8). A golden parity suite compares old vs new on generated legacy fixtures.

## G. One evaluator, explicit outcomes and recommendation object

The evaluator returns reason-coded outcomes, not prose-only strings:

```ts
type RecommendationAction =
  | 'increase-weight' | 'increase-reps' | 'increase-duration' | 'increase-distance'
  | 'add-set' | 'maintain' | 'reduce-weight' | 'reduce-volume' | 'reduce-assistance'
  | 'repeat-session' | 'deload' | 'resume' | 'insufficient-evidence';

interface NextSessionRecommendation {
  action: RecommendationAction;
  status: 'actionable' | 'held' | 'needs-input' | 'unavailable';
  targets: ResolvedSetTarget[];         // per block/set, with requested/applied/rounding
  policy: { id, method, source, chain, summary };
  rule?: { id, description, parameters }; // which rule fired
  evidence: EvidenceItem[];              // previous sets, effort, completeness, environment etc.
  adjustments: Adjustment[];             // recovery hold, return easing, deload, override, rounding
  confidence: 'none'|'low'|'moderate'|'high'; // with reason, never a fake probability
  fallback?: string;                     // why no increase was suggested
  explanation: string[];                 // rendered bullets from structured data
  overridable: boolean;
}
```

Existing action names (`load-up`, `rep-up`, `hold`, `reduce-load`, `reduce-assistance`, `returning`, `uncomparable`, etc.) are mapped at compatibility boundaries; new UI uses plain language. No surface computes its own diagnostic again.

## H. History integrity and snapshots

- **Immutable snapshot:** `week.prescriptionSnapshot[day]` is written before/at first completion of a session and never overwritten by program edits. For legacy weeks, no snapshot exists; the read adapter marks `snapshotStatus:'legacy-unknown'` and uses recorded per-set `tr`/`tw`/role/calc as available; never invents missing prescription details.
- **Performed rows retain:** original `w` (kg), shape, load mode, basis, setup/environment stamps, `calcVersion`/`calc`, effort, failure, notes, tempo, rest, `sides`, completion identity, and prescription link/snapshot. Existing fields remain; new fields additive.
- **Program edits:** no mutation of `state.weeks`; editing a program never touches archived or active completed sets; only untouched future scaffolding may be reconciled through existing `set-plan.js`/`verifyWeekStorageSchema` with block-aware rules.
- **Editing saved workout:** same draft/Cancel zero-write contract; can correct performed values; cannot silently change historical prescription snapshot; explicit "prescription was different" correction is separate/audited if added.
- **Repeated blocks:** `blockId` distinguishes repeated occurrences; analytics aggregate by canonical `exerciseId` across blocks; UI groups/records preserve block order/identity. History keys move from name-only to block identity for new sessions; legacy name map read adapter handles old weeks.
- **Deletion/undo:** remove block/set from future template independent of history; undo restores exact IDs/order; deleting an exercise from today's session never affects past.

## I. Equipment, environment, setup and training max ownership

- **Equipment profile + setup identity:** keep `settings.equipmentProfiles` as canonical; add stable `profileId` already exists, `setupId` exists; add optional per-profile machine/setup stable id map if needed (machine stacks keyed by canonical exercise id). History evidence must include `equipmentProfileId` and `setupId`; every evaluator passes the session/active profile for the destination date. Legacy unstamped rows remain compatible but are labelled `legacy/unstamped` and, by policy, compare only to legacy/unstamped or same profile when configured; never compare two different stamped profiles.
- **Environment switch:** session uses `sessionEquipmentProfileId` from `equipment/environments.js`; recommendation resolution uses that profile on destination date, not simply the global active profile when a session/week has a switch. Preview must pass the same resolution.
- **Rounding:** owned plate setup/dumbbell ladder/machine stack/setup ladder are hard constraints for *applied* load; requested target preserved. Percentage loads resolved via `trainingMax` then rounded via the same rounding owner. If no feasible value within step policy, return hold/unavailable with requested/applied explanation and alternatives (smaller step/add microplate/change setup); never silently jump outside configured ladder.
- **Training max:** stored as immutable records with date/source/exercise/setup/environment/profile; active selection deterministic (latest effective ≤ date; ties broken by createdAt/id). Update only via explicit athlete action or an explicit training-max progression rule with preview; never from e1RM automatically without opt-in. Snapshot the TM used in the session prescription snapshot.

## J. Recovery, return, deload and hybrid context

- Build a `RecommendationContext` from existing pure owners: `resolveProgramPhase` (planned/applied deload), `recoverySignalForState` (readiness/risk caution), `analyzeReturnToTraining`/return stage, schedule/effective day (moved/skipped/unplanned), activation/absence evidence, adapted/return metadata, and objective session history.
- Precedence is explicit and layered:
  1. Incomplete/uncomparable/needs-input evidence validates first (no fabricated increase).
  2. Planned/applied deload → no increase; action `deload`/`maintain` with deload rule preview.
  3. Return/restart/ease-back → resume/ease-back target; never compare reduced/adapted sessions as standard evidence.
  4. Recovery caution (`high`/`watch`) → hold/repeat or reduce only if configured; **advisory layer** with explanation (“held because …; cleared when …”), never mutating policy/TM/program.
  5. Policy rule outcome from comparable evidence.
  6. Equipment rounding/feasibility applied; if blocked → hold with alternatives (never silent substitution).
  7. Athlete override (if provided) sits above recommendation display, recorded with scope/reason.
- `reduce-volume` is an advisory recommendation (e.g., repeated misses + hard effort, or reported low recovery if configured); applying volume reduction requires explicit preview/apply/undo on a future session/block.
- Hybrid hard running: existing training-load/readiness/risk data may contribute to recovery caution; the explanation names the evidence (e.g., “hard running session in the last 24h + readiness watch”) without inventing interference rules; no automatic program change.
- Illness/reduced training: no medical inference; introduce an optional user-chosen context (`easeBack` / `reducedTraining` reason not medical) that marks sessions as non-progression evidence and offers return/reduced targets; alternatively athlete can use existing `return`/`time adaptation`/manual override. Design detail in §07/§09.

## K. Backup, import/export and migration architecture

- Proposed **schema v24** additive migration (details §10):
  - Adds `state.trainingMaxes` normalized bounded array, optional `program.prescriptionPlan` (normalized when present), optional snapshot/identity fields on future weeks/sets, `recommendationOverrides` only where stored, `progressionPolicy` fields/overrides; retains legacy fields and all v23 data.
  - Migration is additive/repairing, does not rewrite archived history or invent prescriptions; validation confirms invariants; export/merge/roundtrip tests required before merge.
- Plan/export formats: bump plan JSON to version 3 (or additive v2 fields if compatible); exported plan/routine includes canonical block/set plan with bounded validation and transparent adjustment report; legacy v1/v2 read remains.
- Backup coverage/category `calculationEvidence`/`programsRoutines` must describe new data; OHB archive manifest/version accepts new state; split storage root/slices decision: keep active program plan in compact root (`customPrograms`) and week snapshots in week storage (archived weeks in slices); TM records in compact root? TM history can grow; bounded to e.g. 2,000 records per exercise? Better cap total (e.g., 5,000) and guard import; active/latest in compact root; old TM records can remain root (small) or archive slice; design says keep compact bounded. Import validation bounds arrays/strings/numbers; merge preserves local/newest per deterministic policy and reports omissions.
- Android mirror receives full state; no native changes expected beyond staged assets/versionCode when production ships. No new permissions/network.

## L. Performance and scale

- History retrieval must avoid rescanning every week per lift per render: build/normalize a bounded in-memory index or cache keyed by state revision for `exercisePerformanceHistory` (already date-scoped; add indexes by canonical exerciseId/setupId/environment/date) with invalidation on state commit/import. Pure functions should accept a prepared history index for recommendation evaluation; renderers should read recommendation models once per render/session revision, not per set.
- Avoid deep cloning entire weeks/programs on every set tick; snapshot only at materialized session start; use immutable/versioned references or one JSON clone per session boundary.
- Bound arrays/maps (blocks/day, sets/block, segments/set, policies, TM records, overrides, snapshot strings); no unbounded user notes in rules; all imported text sanitized/escaped.
- Performance budget proposal: for synthetic 3-year history (~600 sessions, 20k sets, 30 exercises, 6 profiles), cold boot and Progress/Workout render within existing baseline tolerance; recommendation evaluation p95 < 50 ms on desktop Chromium test fixture and no observable long task > 200 ms; exact budgets to be measured against `scripts/performance-baseline.mjs` before implementation approval.

## M. Navigation and UI integration

- No new bottom destinations. Program editor remains Plans → plan → week → day; progression/set sheets are existing managed bottom sheets (`data-modal-root`) or an existing pushed face if a dedicated progression history screen is needed. Any new screen/overlay/intent (e.g., `sheet/progression-rule`, `sheet/exercise-history`, `sheet/next-target-explanation`, `open-exercise-progression-history`) must be declared in `js/navigation/destinations.js` with parent/back/module gates and tests (`tests/destination_registry.test.js`, origin browser checks). Prefer reusing existing sheets/routes where possible to keep the 524-intent inventory manageable.
- All interactive surfaces use existing Studio tokens/components; no new gradient/palette/card stack; 44 px targets; safe areas; 320/390/412/820/1440; Light/Studio/AMOLED/large text; reduced motion; native Back/focus return.

## N. Explicit non-goals in architecture

- No backend, account, sync service, telemetry, analytics SDK, remote AI/LLM, remote fonts/assets.
- No second app state/store, second program library, second workout logger or second progression engine.
- No background automatic writes/recommendations that mutate program/history without explicit athlete action.
- No rewrite of v23 archived weeks; no mandatory migration to advanced structures for simple users.
