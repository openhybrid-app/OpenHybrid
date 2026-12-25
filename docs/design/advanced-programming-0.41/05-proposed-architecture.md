# 05 — Proposed architecture

**Status:** Architecture decisions accepted with corrections. M1 pure foundations are implemented only on a dormant isolated branch; nothing is imported by production UI, writes state or enables schema v24.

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

M1 implements these **dormant pure modules** (not imported by `js/app.js`, UI, storage, precache or service worker):

```
js/prescription/
  identity.js       stable IDs, occurrence IDs, recommendation IDs, copy/collision utilities
  model.js          canonical ExerciseBlock/PrescriptionSet/SetSegment/load/rep/effort/policy types + normalization + bounds
  legacy.js         read-only legacy program/week/set adapter + derived legacy mirror
  resolve.js        pure effective prescription resolution (blocks/sets/targets/TM/percent/reference/rounding/effort/timestamps)
  snapshot.js       immutable session-prescription snapshot creation/validation/freezing
  migration-rehearsal.js  isolated in-memory v23→v24 rehearsal only (not production migration)

js/progression/
  effort.js         single effort normalizer/reader/evaluator (malformed/conflicting values neutral)
  policy.js         presets, defaults, inheritance/stages, configurable deload rules
  evidence.js       date/activation/identity/setup/environment/target/convention/context comparability + stall/return helpers
  rounding.js       owned ladder/plate/step rounding, feasibility, requested/applied/tie-lower, step guards
  training-max.js   dated immutable TM records, active resolution, append-only updates
  set-accounting.js final contribution matrix + preserved legacy accounting
  evaluate.js       one deterministic seven-stage evaluator with guards, overrides, explanation
```

Later milestones add presentation/UI adapters (`recommendation.js`, `set-plan-builder.js`) and production integration only after review. No new runtime dependency; all modules are plain ESM with JSDoc checked by `jsconfig.json`.

No new runtime dependency. All modules are plain ESM with JSDoc checked by `jsconfig.json`.

## D. Data flow and single authority

```mermaid
flowchart TD
  P[program.prescriptionPlan v2<br/>authoritative when present] -->|legacy adapter if absent| N[normalizeProgramPrescription]
  N --> R[resolveEffectivePrescription(program, week, day, trainingMaxes, equipment)]
  TM[(state.trainingMaxes<br/>immutable dated records)] --> R
  EQ[(equipment profile + setup + ladders/plates)] --> R
  R --> S[Session prescription snapshot<br/>week.sessionSnapshots[sessionOccurrenceId]]
  S --> E[NextSessionRecommendation<br/>pure read]
  H[(dated history weeks/sets<br/>with identities + calc snapshots)] --> EV[evidence builder]
  EV --> E
  POL[policy inheritance<br/>set > block > program > exercise > global > default] --> E
  REC[recovery / return / deload / schedule context] --> E
  E --> U[Cockpit / Train preview / Home / recap / stall list]
  U -->|suggestion fills blanks only| L[Logged sets with prescriptionSetId + performed values]
  L --> H
  S -. no retroactive rewrite .-> H
```

**Single authority rules:**

- If `program.prescriptionPlan.version === 2`, it is the sole persisted authority for exercise blocks/set prescriptions/progression policy for that program. Legacy `days[].lifts`, `prescriptions`, `weekOverrides.prescriptions`, `weeklyVolModifiers` are **not persisted as writable mirrors**; legacy representations are derived at export/read boundaries only. `weeklyVolModifiers` phase metadata remains read-only for existing phase/calendar consumers until folded into the plan in a later milestone.
- If a program has no `prescriptionPlan`, the read-only adapter converts legacy fields into canonical blocks in memory every time (`normalizeLegacyProgram`). It never rewrites on read. The first intentional program edit upgrades that program to v2 transactionally (storage-first rollback) with no dual writable authority.
- Archived weeks and old exports are never migrated in place. History reading uses a legacy adapter for old shape; new sessions store canonical `week.sessions[sessionOccurrenceId]` + immutable `week.sessionSnapshots[sessionOccurrenceId]` + identities. Multiple sessions on the same date are separate `sessionOccurrenceId`s and never collide by week/day.

## E. Canonical prescription lifecycle

1. **Authoring:** UI edits a draft copy of `program.prescriptionPlan` (or normalizes legacy program into draft). Structural edits keep block/set IDs stable where possible (rename exercise keeps blockId/setId; replace exercise may keep blockId but marks identity replacement with new exerciseId and keeps old snapshot in history). Set edits assign new `setId` only for new rows; existing sets preserve IDs.
2. **Resolution (read):** for a given date/week/day, resolve effective week overrides/policies/deload/TM/equipment into concrete targets for each block/set. Each resolved target includes:
   - `target` (display + canonical kg/seconds/metres/reps/effort),
   - `source` (`legacy`, `plan`, `weekOverride`, `trainingMax`, `percent`, `deload`, `policy`, etc.),
   - `requested` vs `applied` load with rounding explanation,
   - `policy` source + rule summary,
   - unresolved state (`awaitingTrainingMax`, `needsSetup`, `uncomparable`, etc.) rendered honestly—never `0`/fabricated weight.
3. **Session start/materialisation:** mint an immutable `sessionOccurrenceId` (`ses_…`) and `scheduledOccurrenceId` if the session comes from a planned slot. Before any set is completed, freeze `week.sessionSnapshots[sessionOccurrenceId]` containing resolved blocks/sets, policy resolution, TM ids/values used, equipment profile/setup/unit, actual `sessionDate`, capture timestamp and generator version. The snapshot is authoritative for that actual session; later program/TM/equipment edits never change it. A second session on the same day gets a new `sessionOccurrenceId` and its own snapshot. Restart after discard mints a new id; moved/backdated sessions keep the occurrence id and record the actual date.
4. **Logging:** completed sets live in `week.sessions[sessionOccurrenceId].blocks[]` with stable `blockId`, `setId`, `performedSetId`, `performedSegmentId`, `exerciseId`, `prescribed` target copy and snapshot version. Duplicate/replace/insert rows preserve/clear identity per existing draft rules. Duplicate/replace/insert rows preserve/clear identity per existing draft rules; row removal keeps `plannedSets` contract extended per block.
5. **Finish:** session summary stores snapshot reference/version and factual performed summary; archived/moved/edited sessions preserve snapshot; editing a saved session updates performed values but never rewrites the historical prescribed snapshot unless the athlete uses an explicit correction path (documented).
6. **Recommendation:** computed on read from comparable history up to destination date; recommendations never persist onto the plan or history automatically. For historical receipts, evaluate using evidence rows at/before that session's date and the frozen next-slot target; later sessions cannot retroactively change an old receipt.

## F. Seven-stage progression contract

The single deterministic contract is normative in [`07-progression-calculation-specification.md`](07-progression-calculation-specification.md), with the full order table in [`18-precedence-truth-table.md`](18-precedence-truth-table.md):

1. **A — Inheritance:** prescription authority (v2 plan else read adapter) and policy precedence: set override > block/day > program > exercise preference > global > built-in default (`double`). First valid candidate wins; invalid candidates are skipped with a report.
2. **B — Evidence validation/comparability:** same activation/program/exercise/setup/environment/target/convention/slot, finished/complete, strict prior date; explicit adapted/reduced/deload/substitution contexts are skipped; an incomplete latest comparable occurrence hard-blocks; unrated/invalid effort is neutral.
3. **C — Base calculation:** deterministic policy formulas for every supported method (see 07 §D4), with goal buffers only where specified.
4. **D — Automatic guards:** fixed priority `deload > return > stall > recovery > hard effort > base`, after input/baseline/incomplete-evidence gates. All observed conditions remain in `adjustments[]`; only one wins. Recovery only holds automatic increases and never rewrites policy.
5. **E — Equipment feasibility/rounding:** owned ladder/plate/step/band logic, requested vs applied, tie chooses lower; blocked automatic increases become held `maintain` with alternatives.
6. **F — Explicit athlete override:** applied last for this `sessionOccurrenceId`; preserves the complete original recommendation and warnings, never rewrites policy/TM/history, and marks infeasible choices `equipmentVerified:false` instead of hiding the warning.
7. **G — Final target/explanation:** one `NextSessionRecommendation` and deterministic `recommendationId`; every surface consumes it, no duplicate derivation.

- Effort target precedence: set > block > plan > exercise preference > policy target > none.
- Training-max resolution: explicit `trainingMaxId` > program-scoped active record > global active record, exact exercise/setup/environment and effective date; no cross-setup/environment/e1RM fallback. Missing is `needs-training-max`.
- Deload/return/stall/recovery/hard guards sit outside policy inheritance and never mutate stored policy.
- Legacy parity: adapters must reproduce `liftTarget` straight sets/deload halving/week modifiers and existing straight-set outcomes except approved fixes A1/A2/A7/A8 and the explicit fixes documented in 17. M1 includes legacy adapter/accounting/parity tests.

## G. One evaluator, explicit outcomes and recommendation object

The evaluator returns reason-coded outcomes, not prose-only strings:

```ts
type RecommendationAction =
  | 'increase-weight' | 'increase-reps' | 'increase-duration' | 'increase-distance'
  | 'add-set' | 'maintain' | 'reduce-weight' | 'reduce-volume' | 'reduce-assistance'
  | 'deload' | 'resume' | 'insufficient-evidence' | 'manual-selection';

interface NextSessionRecommendation {
  recommendationId: string;              // deterministic scope id; stable across override
  sessionOccurrenceId: string;
  destinationDate: string;
  action: RecommendationAction;
  status: 'actionable' | 'held' | 'needs-input' | 'unavailable';
  targets: ResolvedSetTarget[];          // per block/set, requested/applied/equipmentVerified
  original?: NextSessionRecommendation;  // present when overridden; preserves warnings
  override?: RecommendationOverride;
  policy: { preset, source, sourceLabel, chain, summary };
  rule?: { id, description, parameters };
  evidence: { latest?: EvidenceItem|null; excluded?: ExcludedEvidence[]; stall?: any };
  adjustments: { type: string; observed: boolean; applied: boolean; deferredBy?: string; detail?: any }[];
  warnings: string[];
  confidence: 'none'|'low'|'moderate'|'high';
  fallback?: string;
  explanation: string[];
}
```

Existing action names (`load-up`, `rep-up`, `hold`, `reduce-load`, `reduce-assistance`, `returning`, `uncomparable`, etc.) are mapped only at compatibility boundaries; new UI uses plain language. No surface computes its own diagnostic again. Explicit athlete overrides are stage F, applied after feasibility regardless of guard precedence, and always preserve `original` and warnings.

## H. History integrity and snapshots

- **Immutable snapshot:** `week.sessionSnapshots[sessionOccurrenceId]` is written before/at first completion of a session and deep-frozen; program/TM/equipment edits never change it. Multiple sessions on one date each own a distinct `sessionOccurrenceId`; week/day is never the snapshot key. Legacy weeks have no snapshot and report `legacy-unknown`; read adapters use available recorded per-set `tr`/role/calc without inventing prescription details.
- **Performed rows retain:** canonical block/set/segment/occurrence ids, `performedSetId`/`performedSegmentId`, shape, load conventions, setup/environment stamps, calc cohort, effort/failure/rest/tempo/notes, `sides`, prescribed copy and snapshot version.
- **Program edits:** no mutation of `state.weeks`; editing a program never touches archived or active completed sets; only untouched future scaffolding may reconcile through block-aware owners.
- **Editing saved workout:** same draft/Cancel zero-write contract; corrects performed values only; historical prescription snapshot is immutable (an explicit correction is a separate audited feature if ever added).
- **Repeated blocks:** distinct `blockId`s (and session block entries) distinguish repeated exercise occurrences; analytics aggregate by canonical `exerciseId` across blocks; UI/history preserve block order/identity and never collapse blocks by name.
- **Deletion/undo:** template edits never affect history; undo restores exact ids/order/contents; deleting a block from today's session leaves past sessions unchanged.

## I. Equipment, environment, setup and training max ownership

- **Equipment profile + setup identity:** keep `settings.equipmentProfiles` as canonical; stable `profileId` and `setupId` identities already exist, machine stacks key by canonical exercise id. Evidence carries exact `equipmentProfileId` and `setupId`; every evaluator resolves the session/active profile for the destination date. Different explicit profiles/setups are never compared; legacy unstamped rows are admissible only when the policy explicitly enables legacy fallback (lower confidence), never as an excuse to compare two stamped environments.
- **Environment switch:** session uses `sessionEquipmentProfileId` from `equipment/environments.js`; recommendation resolution uses that profile on destination date, not simply the global active profile when a session/week has a switch. Preview must pass the same resolution.
- **Rounding:** owned plate setup/dumbbell ladder/machine stack/setup ladder are hard constraints for *applied* load; requested target preserved. Percentage loads resolved via `trainingMax` then rounded via the same rounding owner. If no feasible value within step policy, return hold/unavailable with requested/applied explanation and alternatives (smaller step/add microplate/change setup); never silently jump outside configured ladder.
- **Training max:** stored as immutable records with date/source/exercise/setup/environment/profile; active selection deterministic (latest effective ≤ date; ties broken by createdAt/id). Update only via explicit athlete action or an explicit training-max progression rule with preview; never from e1RM automatically without opt-in. Snapshot the TM used in the session prescription snapshot.

## J. Recovery, return, deload and hybrid context

- Build a `RecommendationContext` from existing pure owners: `resolveProgramPhase` (planned/applied deload), `recoverySignalForState` (readiness/risk caution), `analyzeReturnToTraining`/return stage, schedule/effective day (moved/skipped/unplanned), activation/absence evidence, adapted/return metadata, and objective session history.
- Automatic guard order (after input/baseline/incomplete-evidence gates) is fixed in 07 §D5: **deload > return > stall > recovery > hard effort > base**; stage E feasibility follows and stage F athlete override is applied last while preserving the original recommendation/warnings.
- Planned/applied deload returns action `deload`; return returns `resume` (15–41 ease-back, 42+ restart requiring a chosen starting load); stall returns `reduce-weight` (one step down, when feasible) or `reduce-volume`; recovery caution only converts automatic increases to `maintain` and explains what clears it; hard effort/failure holds the current target.
- Equipment feasibility/rounding is applied to automatic targets before the override; blocked automatic increases become held `maintain` with alternatives (never silent substitution).
- Athlete override is session-occurrence-scoped (`week.sessionOverrides[sessionOccurrenceId]`), expires on finish/discard/restart (and optional `expiresAt`), preserves the original recommendation, never suppresses warnings, and reports feasibility honestly (`equipmentVerified:false` for an unbuildable manual target).
- `reduce-volume` is an advisory recommendation; applying volume reduction requires explicit preview/apply/undo on a future session/block.
- Hybrid hard running: existing training-load/readiness/risk data may contribute to recovery caution; the explanation names the evidence without inventing interference rules; no automatic program change.
- Reduced training: approved optional user-controlled marker `week.sessionContexts[sessionOccurrenceId] = { reducedTraining:true, reason? }` (not medical inference). Marked sessions remain history/volume but are excluded from progression anchors and return staging uses last clean session; reason is optional and no diagnosis is inferred.

## K. Backup, import/export and migration architecture

- **Schema v24 additive migration (normative design in 10):** adds `state.trainingMaxes` bounded immutable records, optional `program.prescriptionPlan` v2, optional `week.sessions[sessionOccurrenceId]`, `week.sessionSnapshots[sessionOccurrenceId]`, `week.sessionOverrides[sessionOccurrenceId]`, `week.sessionContexts[sessionOccurrenceId]`; preserves all legacy fields and v23 weeks untouched. No persisted legacy mirror alongside v2 plans. No schema/persistence is enabled in Phase 1 or M1.
- Plan/export formats: plan JSON version 3 / routine JSON version 2 include structured set plans while excluding personal training-max values, setup stamps and history; legacy plan JSON v1/v2 remains readable. CSV/context formats stay additive and report what they cannot carry. Backup coverage includes TMs, structured plans, snapshots/overrides/contexts.
- Split storage/IndexedDB: active plan in compact root `customPrograms`; TMs in compact root bounded ≤2,000; snapshots/overrides/contexts live with their week/session (archived weeks in slices). IndexedDB stores/routes/photos/streams remain untouched; quota/failure paths preserve previous token (see 10).
- Android mirror receives full state automatically; no new native store/permission; full-state serialization/restore tests required in enabling PR. No new network/sync/account.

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
