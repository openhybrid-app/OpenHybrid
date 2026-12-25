# M1 — Dormant pure foundations implementation record

**Status:** isolated M1 complete on stacked draft branch `opencode/advanced-programming-m1`, based on corrected Phase 1 commit `2e9573ece44cde71684d9c21e30265d0134a17a7` (PR #34). **No production app import, UI integration, schema v24 persistence, migration entry, version bump, deployment, release or merge.** Stop for independent review.

## A. Scope and isolation

Implemented the authorised M1 pure layers:

- `docs/design/advanced-programming-0.41/m1/src/prescription/`: canonical model, identities/occurrence utilities, read-only legacy adapter, effective resolution, immutable snapshots, isolated in-memory migration rehearsal.
- `docs/design/advanced-programming-0.41/m1/src/progression/`: unified effort normalization/evaluation, policy presets/inheritance, training-max records/selection, equipment rounding/feasibility, comparable evidence/stall/return helpers, final set contribution accounting, deterministic seven-stage evaluator.
- `tests/m1_*.test.js`: executable synthetic fixtures/tests for every applicable worked scenario S01–S23, the complete precedence truth tables, legacy parity, malformed effort, complex accounting, identity/snapshots, migration rehearsal and multi-year performance.
- Modules live outside the shipped production `js/` allowlist at `docs/design/advanced-programming-0.41/m1/src/` so `npm run precache:check`, build-id, version, production app graph and the runtime module hygiene guard remain completely unchanged; no test allowlist entry was needed.
- `docs/design/advanced-programming-0.41/tools/m1-evidence.mjs` + `m1/evidence.json`: reproducible evidence snapshot (test results, scenario coverage, probes, timing, inventory).

Nothing imports these modules from `js/app.js`, production UI, storage, service worker or Android shell. `CURRENT_SCHEMA_VERSION` remains **23**; `package.json` remains **0.40.0** / `androidVersionCode` **1660**. No existing production calculation/default/UI was modified.

## B. Implementation file inventory

| File | Role / key exports |
|---|---|
| `docs/design/advanced-programming-0.41/m1/src/prescription/identity.js` | `newId`, `newUniqueId`, `repairId`, `clonePlanWithNewIds`, `scheduledOccurrenceId`, `newSessionOccurrenceId`, `recommendationIdFor`, `overrideState`, `canonicalStringify`, `stableHash` |
| `docs/design/advanced-programming-0.41/m1/src/prescription/model.js` | `normalizeProgramPrescriptionPlan`, `validateProgramPrescriptionPlan`, `normalizeLoadTarget`, `normalizeRepTarget`, `parseLegacyRepTarget`, `sanitizeText`, bounds/classes/default roles, effort re-export |
| `docs/design/advanced-programming-0.41/m1/src/prescription/legacy.js` | `normalizeLegacyProgram` (read-only v23→canonical adapter), `deriveLegacyProgramMirror` (derived non-authoritative export mirror with omissions report) |
| `docs/design/advanced-programming-0.41/m1/src/prescription/resolve.js` | `resolveEffectivePrescription` (prescription/TM/percentage/relative/reference resolution, deload volume/load, rest/tempo/effort inheritance, source/policy labels, requested/applied/rounding) |
| `docs/design/advanced-programming-0.41/m1/src/prescription/snapshot.js` | `createPrescriptionSnapshot` (deep-frozen, occurrence-keyed), `validateSnapshot`, `getSessionSnapshot`, `deepFreeze`, `isDeepFrozen` |
| `docs/design/advanced-programming-0.41/m1/src/prescription/migration-rehearsal.js` | `rehearseV24Migration`, `rehearseBackupRestore` — isolated in-memory only; no storage/migration source change |
| `docs/design/advanced-programming-0.41/m1/src/progression/effort.js` | `normalizeEffortRir/Rpe/Target`, `normalizeEffortReading`, `evaluateEffort`, `formatEffortTarget` |
| `docs/design/advanced-programming-0.41/m1/src/progression/policy.js` | `normalizeProgressionPolicy`, `resolvePolicy`, `resolveEffortTarget`, `normalizeDeloadRule`, `effectiveDeloadRule`, `policySummary`, aliases/defaults |
| `docs/design/advanced-programming-0.41/m1/src/progression/training-max.js` | `normalizeTrainingMaxRecord`, `createTrainingMaxRecord`, `appendTrainingMaxRecord`, `resolveActiveTrainingMax`, `resolveTrainingMaxPercent`, date validators |
| `docs/design/advanced-programming-0.41/m1/src/progression/rounding.js` | `normalizeEquipmentContext`, `resolveLoadChange`/Increase/Decrease/Nearest, `verifyLoadFeasible`, `snapDisplayToStep`, `reduceBandAssistance`, `applyLoadReduction`, tie-lower rules |
| `docs/design/advanced-programming-0.41/m1/src/progression/evidence.js` | `classifyOccurrence`, `buildComparableEvidence`, `detectRepeatedStall`, `returnStageForDays`, `resolveReturnStage` |
| `docs/design/advanced-programming-0.41/m1/src/progression/set-accounting.js` | `accountPerformedSet`, `accountLegacyPerformedSet`, `accountPerformedSets`, `STRUCTURE_ACCOUNTING` |
| `docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js` | `evaluateProgression` — stages A–G, 96-row automatic guard precedence, E feasibility, F override preserving original/warnings/equipmentVerified, deterministic recommendation ID/explanation |
| `tests/m1_*.test.js` | 7 files / **64 tests** (see §C) |
| `docs/design/advanced-programming-0.41/tools/m1-evidence.mjs` | Local deterministic evidence collector |
| `docs/design/advanced-programming-0.41/m1/evidence.json` | Saved evidence from the final local run |

## C. Executable test and evidence results

Command: `node --test tests/m1_*.test.js` (also collected via `node docs/design/advanced-programming-0.41/tools/m1-evidence.mjs`).

- **64 tests / 64 pass / 0 fail** on the M1 branch.
- Scenario coverage **S01–S23 all mapped** to executable tests in `tests/m1_scenarios.test.js` (including bench 105×5,5,4,4 and squat 120×5,3,3, top-set/back-off under both the top-set-backoff preset and ordinary Double progression, cap/equipment cases, bodyweight/assisted/weighted pull-ups, AMRAP, stalls, return thresholds, reduced marker, deload, missed workouts, baseline/replacement/program changes, alternating gyms, recovery hold, recipes).
- Guard truth table: **96/96 combinations** asserted against the explicit winner/action/status/applied-adjustment rules in `18`.
- Stage E/F override table: **20/20 feasibility/override cells** asserted (automatic feasible/infeasible/hold/decrease/needs-input × no override/valid feasible/valid infeasible/invalid-expired), including original recommendation/warnings preservation and honest `equipmentVerified:false`.
- Legacy parity: straight-set legacy adapter parity against `liftTarget` (including week override/deload/effort/tempo/rest); progression parity against existing `evaluateProgressionDecision` (bench → `rep-up` 105×5) and shared `suggestProgression` (squat → `rep-up` 120×4).
- Accounting: warm-ups zero; ordinary/top/backoff one each; drop/rest-pause/myo/cluster parent one each; actual segment volume once; primary/best contiguous segment only for PR/e1RM; bodyweight/assisted/banded no fake tonnage/records; independent sides partial zero/both complete one; legacy type-D drop row preserves existing working-set/tonnage accounting and is excluded from progression anchors.
- Identity/snapshot/migration: duplicate/invalid ID repair reports; copy/remap; multiple same-day snapshots independent; deep freeze/immutability after plan/TM edits; restart new occurrence rejects old override; additive v23→v24 rehearsal keeps weeks/archives/custom legacy fields unchanged, preserves active legacy drafts, reports corrupt plan/TM drops, rejects future schema, isolated failure states don't mutate input, restores v23 backup into a v24 current state without changing live state.
- Performance (Node v22.23.5 local run, synthetic): **468 sessions / 1,404 sets**; first evaluation **4.92 ms**, repeat **1.66 ms**, direct evidence lookup **1.28 ms**, deterministic result `true`, comparable rows 468. Test budget asserts `<1500 ms` per evaluation; recorded values are in `m1/evidence.json`.

## D. Local repository verification

Final local command on the M1 branch: `npm run verify` — **exit 0**:

- privacy check PASS, production typecheck PASS, isolated M1 typecheck `npx tsc -p docs/design/advanced-programming-0.41/m1/tsconfig.json` PASS (exit 0; all modules carry `// @ts-check` + JSDoc), version 0.40.0 / versionCode 1660 PASS, build-id PASS, precache PASS, workflow check PASS, theme guard PASS, **4,656 Node tests pass (4,592 existing + 64 new, 0 fail/skip)** and smoke OK.
- No shipped HTML/CSS/JS/app asset changed; `sw.js`, `js/build-info.js`, `package.json`, schema, Android files and production state remain unchanged.
- Privacy hooks installed/checked via `privacy:setup` / `privacy:setup:check`; normal commit/push hooks used, not bypassed.
- Modules live under `docs/` outside the shipped `js/` allowlist; `npm run typecheck`, runtime module graph hygiene and `precache:check` remain unchanged and prove none entered production/precache. The isolated `m1/tsconfig.json` type-checks the pure modules separately.

Not run/claimed in M1: production browser suite (`browser:verify`), Android Gradle/instrumentation tests, real-device acceptance, real v24 storage/IndexedDB/mirror migration, or any M2+ implementation. These remain gates for later approved milestones.

## E. Limits and hand-off for review

- M1 is an executable pure contract/fixture layer, not a production write path. No v24 persistence, storage key, migration entry, UI route, service-worker asset, Android bridge or version change exists.
- Production consumers still use existing 0.40.0 engines/UI unchanged; M2+ must wire adapters/wrappers with golden parity, then enable v24 writes only under separate approval and full migration/backup/Android/browser gates.
- The evaluator accepts canonical resolved sets plus optional snapshot-shaped sets; later M3/M5 may add thin presentation/caller adapters around this contract without re-deriving calculations.
- Any change to policy defaults, contribution eligibility, precedence, ID rules or rounding requires synchronized updates to `06`/`07`/`18`, M1 modules and `tests/m1_*` in one reviewed change.
