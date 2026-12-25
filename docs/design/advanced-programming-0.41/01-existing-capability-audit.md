# 01 — Existing capability audit (0.40.0 baseline)

Baseline: public `main` `8bbcd2423df834efc8ce82a392d085e57501f261` (0.40.0 Studio 3.0, schema v23, Android versionCode 1660).
Method: source review of every named capability plus targeted existing tests and the deterministic probe script [`tools/audit-current-behaviour.mjs`](tools/audit-current-behaviour.mjs). Evidence output is in [`evidence/current-behaviour.json`](evidence/current-behaviour.json). Run `npm run verify` on this baseline: **4,592 Node tests passed (0 fail, 0 skip)**, plus typecheck, version/build-id/precache/workflow/theme guards and smoke (details in [`16-verification-evidence.md`](16-verification-evidence.md)).

Classification vocabulary used below:

| Class | Meaning |
|---|---|
| **Fully implemented** | UI, persistence, calculation, execution, history, analytics and next recommendation are present and wired end-to-end in a supported scope; tests exist. |
| **Partially implemented** | Real capability exists end-to-end for part of the requirement; important cases or hooks are missing. |
| **Implemented but inaccessible** | Calculation/model/storage exists but no supported UI or normal path exposes it. |
| **Implemented but unreliable** | Capability exists but has a confirmed inconsistency/defect or fails an important supported case. |
| **Missing** | Not present beyond documentation/marketing strings. |
| **Duplicated / conflicting** | Two or more owners/rules calculate overlapping facts and can disagree. |
| **Obsolete / superseded** | Present only for legacy/compatibility or no longer on the supported path. |

## A. End-to-end capability inventory

### 1. Program creation and editing

**Classification: Fully implemented for the existing straight-set/weekly-modifier scope; Partially implemented against the 0.41 advanced-programming objective.**

Trace:

- **UI:** Plans → New plan (`js/programs/create-sheet.js`): blank, template, copy mine, start from saved routine, import JSON. Plan editor (`js/program_builder.js`) is Plan → Week → Day; day rows (`b-select-day`), add/replace/remove/reorder exercises (`js/programs/exercise-row.js`, `js/programs/editor-model.js`), per-exercise target sheet (`b-lift-target`), program/day progression style, Simple/Advanced weekly progression grid, preview/confirm bulk writes, validation, save-failure banner/retry, undo snapshot, plan revisions. Target sheet fields: sets, reps, rest, starting load, target RIR min/max, progression style, set shape (`reps`/`time`/`distance`), sec/dist, load mode, band, assist kg, basis, tempo, alternatives, notes, scope (`plan` or `week N`).
- **Persisted data:** `state.customPrograms[]` (`program.days[day].lifts[]`, `program.prescriptions[day][lift]`, `program.weekOverrides[week].prescriptions[day][lift]`, `program.weeklyVolModifiers[week]`, `program.progressionStyle`, `day.progressionStyle`, optional `weekOverrides` day blueprint). Activation history in `state.activations`, `activeProgramId`, `activeActivationId`; active run weeks under `state.weeks[numeric]`, old runs archived under `weeks['arch:<activation>:<week>']` (`js/programs/activation.js`, `js/state.js`, `js/state/activation-identity.js`).
- **Calculation:** `liftTarget(desc, liftName, weekModifier, ctx)` in `js/engine.js` resolves prescription sidecar > J&T/Shed authored model > inline description > week modifier; deload halves sets once at read time; `js/programs/editor-model.js` keeps `day.lifts` and legacy duplicate preview/desc fields aligned; `js/programs/program-json.js` bounds/imports plan v2 with adjustment report. Prescription normalization in `js/programs/editor/prescriptions.js`.
- **Execution:** `prescribeSetsForLift` materialises blank rows; `js/state.js` `verifyWeekStorageSchema`/`reconcilePrescribedSets` pads or rebuilds only untouched scaffolding; `js/workout/set-plan.js` records athlete removed-set intent (`liftMeta.plannedSets`).
- **History:** finished sessions persisted in `state.weeks`; `js/workout/edit-saved.js` edits completed records through a draft; imported/archived history uses `arch:*` keys and is read by analytics.
- **Analytics/recommendation:** `js/programs/plan-analytics.js`, `studio-model.js`, `detail.js`; `session-preview.js`; engine diagnostics as below.
- **Tests:** `tests/program_editor.test.js`, `program_editor_sync.test.js`, `program_json.test.js`, `program_isolation.test.js`, `program_activation.test.js`, `builder_progression.test.js`, `builder_progression_shapes.test.js`, `program_phase.test.js`, `program_exercise_row.test.js`; browser checks `program-editor-browser-check.mjs`, `plans-studio` checks.

Limits confirmed:

- `day.lifts` is a **unique list of exercise names**; `validateProgramDraft` rejects the same exercise twice in one day and the builder refuses duplicate identities. Storage of performed sets is keyed by display name (`lifts[day][name]`), so **repeated exercise blocks** (e.g., Bench Press block 1 top/back-off, block 2 technique) are impossible.
- Generic prescriptions only carry `{sets, reps}` plus lift-level optional fields; there is **no per-set target array** (`setPlan` is discarded by `setLiftTarget` — probe `prescription_structure`).
- No first-class training-max object or management UI. The J&T catalog model exposes `trainingMaxLifts`, but `jtLiftTarget` is called without `trainingMax`; probe shows `load: null`, `needsTrainingMax: true` for both T1 back-offs and T2a percentages. Catalog strings such as “60% 1RM” are labels, not calculated loads.
- Weekly “Advanced” mode is only the per-week `sets`/`reps`/`intensityLabel` table, not advanced programming.
- `tempo` in a prescription is stored/exported but `_blankPrescribedSet` does not copy it and the cockpit reads only `set.tempo` (set-level). Prescription notes/alternatives are also not rendered by `session-preview.js`/cockpit.

### 2. Routine creation and reuse

**Classification: Partially implemented (session templates; no blank/edit-prescription routine builder; no advanced prescription model).**

Trace:

- **UI:** History → Save as routine; plan day → Save this day as a routine (`buildRoutineFromPlanDay`); Plans → My Plans routine list; Start routine opens one-off cockpit; routine note/category/folder; JSON import/export.
- **Persisted data:** `state.routines[]` with `kind:'routine'`, `days`, `prescriptions`, `folderId`, `category`, `note`; tree under `js/routines/model.js`, `js/routines/store.js`, `js/routines/routine-json.js`.
- **Calculation/execution:** `buildRoutineFromSession` uses `buildSavedWorkoutDraft`, keeps only completed working sets and preserves load identity (`bw`/`band`/`loadMode`/`basis`); `routineSourceWeek` copies into one-off session, start does not alter active program. Circuit `groupId` travels; group pruning handled.
- **History/analytics:** session copied from routine retains `sourceRoutineId`; no program activation. Tests: `tests/routines_model.test.js`, `routine_note.test.js`, `routine_json*`, browser routine flows.

Limits: routines preserve only the exercise-level anchor prescription; per-set structure/types (warm-up/drop/AMRAP/tempo/per-set effort/notes/roles) are deliberately not saved. There is no blank routine editor with per-set prescription editing. Same name-keyed limitation for repeated blocks.

### 3. Exercise prescriptions

**Classification: Partially implemented for advanced prescriptions; Fully implemented for basic sets/reps/rest/effort/starting load.**

Trace:

- **UI:** Program builder target sheet (`openLiftTargetSheet`/`saveLiftTarget` in `js/program_builder.js`), scope plan or week; exercise options sheet (`js/workout/exercise-options.js`) for logger defaults (set shape, load default, weight meaning, rest, warm-up mode, note, progression style/effort, setups).
- **Persisted data:** `program.prescriptions[day][lift]` and week override; normalized by `setLiftTarget`; imported/exported by `program-json.js` v2; validated by `state/import-validate.js`; workout rows materialise shape/load identity fields (`editable` blank row fields), plus `tr`/`tw` stamps on first entry.
- **Calculation:** `liftTarget`, `explainLiftPrescription` (`js/programs/prescription-source.js`); `effectiveEffortTargetForEvaluation`; `prescribeSetsForLift`; deload.
- **Execution/history:** cockpit uses target; history snapshot only stores per-set performed fields plus `tr` (rep target) and `tw` (target weight). Prescription edits later do not rewrite completed sets, but the full prescribed structure is not frozen in history.
- **Analytics/recommendation:** progression reads `tr`, setup ID, calc snapshot, planned set count, target effort through current program/state; `effectiveTargetFor` reads live program, not historical snapshot.

Limits:

- One prescription per exercise block; no per-set weight/reps/percent/RIR/RPE/rest/tempo/eligibility.
- Exercise-level effort target only; no per-set target; RIR input scale 0–4 half steps; RPE derived 6–10.
- `tempo` is persisted but not materialised/displayed by logger; `notes`/`alternatives` stored but not used in cockpit/substitution candidates.
- `prescribed starting weight` is used as a starting-load hint only; no percentage/TM resolution.
- Prescription source UI selection works for simple cases; `weekTargetFor`/`baseTarget`/inline/J&T are multiple sources by design (adapter explains).

### 4. Weekly progression shapes

**Classification: Fully implemented within a narrow weekly-targets scope.**

Trace:

- **UI:** Program editor → Progression → Simple: Steady / Build volume / Build intensity + deload cadence (none/every 4th/every 6th); preview affected weeks, confirm, undo. Advanced: per-week sets/reps/phase label + “Make this a deload”, copy previous/forward, duplicate week, week-specific target overrides.
- **Persisted data:** `program.weeklyVolModifiers[week]` = `{sets, reps, intensityLabel, deload?}`; `program.weekOverrides[week]`; program revisions store snapshots.
- **Calculation:** `js/programs/progression.js` (`planProgressionShape`, `previewProgressionShape`, `applyProgressionShape`, `previewCopyForward`, `applyCopyForward`, `describeProgressionPlan`, `markWeekDeload`) writes only weekly modifiers; `liftTarget` applies deload once at read time to lifts with own set counts, while week modifier `sets` is already planned final volume.
- **Execution/history:** completed weeks are protected from bulk edits when `preservedBeforeWeek` is supplied; history weeks never rewritten.
- **Analytics/recommendation:** `block-review`, `plan-calendar`, `program schedule`, `phase.js` read weekly modifiers; `resolveProgramPhase` classifies phases (deload/taper/peak/intensify/build/work) and `state.deloadApplied`.

Limits: shapes only modify volume (adds a set every 3 weeks) or reps ladder (`12,10,8,6,5`); no load/percentage/TM/effort/autoregulation/accumulation-intensity block programming; no wave/undulating/volume-load coupling; deload is only halving sets + label.

### 5. Individual exercise progression

**Classification: Partially implemented; duplicated/conflicting in parts.**

Trace (two primary evaluators plus fallback):

1. **Strict barbell TI1 path** — `evaluateProgressionDecision`, `computeTi1Diagnostic`, `resolveNextProgressionSlot` in `js/engine.js`; `progressionOccurrence` requires exact rep prescription/set count/finished/weighted/uniform load/setup/convention, uses `tr`; supports `double`, `linear`, `rep-first`, `autoregulated`; target effort; recovery hold; return ease-back/restart; repeated-miss stall; plate snapping; `NO_INCREMENT` hold.
2. **Adaptive path** — `evaluateAdaptiveProgression` + `evaluateAdaptiveLift` + `resolveNextAdaptiveSlot` (`js/workout/adaptive-progression.js`, `js/engine.js`) for non-barbell/custom work (dumbbell/cable/machine/bodyweight/assisted/banded/time/distance): validates set count, shape, load mode, setup, conventions; supports effort target, equipment step policy (`assessEquipmentLoadStep`), bodyweight/assisted/banded/time/distance behavior, return, recovery, deload, repeated stalls, reduce load/assistance/review volume.
3. **Legacy/unprogrammed fallback** — `computeDiagnosticForLift`/`suggestProgression` for one-off/unprogrammed work; `session-recap` also calls `suggestProgression` for J&T and some paths.

- **UI/persistence:** resolution precedence in `js/workout/exercise-progression.js` + `js/programs/progression-style.js`: prescription override > day style > program style > exercise preference (`settings.exercisePrefs[key].progressionStyle`) > global (`settings.progressionStrategy`) > `double`. Target effort precedence: plan target > exercise preference > none. Global Training → Progression settings: default strategy, progression step (canonical kg), goal buffer, recovery-aware toggle. Per-exercise setups (`js/workout/exercise-setups.js`) can override increment/ladder.
- **Execution/history:** cockpit renders `diagnostic.progression` as suggestion/ghost; history stores calculation snapshots (`calcVersion:2`, `calc`) and setup stamps; progression reads history through `exercisePerformanceHistory`.
- **Analytics/recommendation:** session recap next-time projection (`resolveNextProgressionSlot`/`resolveNextAdaptiveSlot`), Home `strength-insight` repeated miss, Progress `stall-list`, exercise detail, exercise library summary.
- **Tests:** `tests/engine.test.js`, `adaptive_progression.test.js`, `progression_consistency.test.js`, `progression_evidence.test.js`, `progression_preferences.test.js`, `equipment_profiles.test.js`, `exercise_setups`, `return_to_training`, `stall_list`, `progress_comparability`; browser checks via cockpit.

Confirmed limits/defects reproduced:

- **Environment comparability:** evaluators don't pass `equipmentProfileId` from the active session profile to `exercisePerformanceHistory`; probe `machine_cross_environment` compares a Gym B 50 kg cable row with an active Gym A stack and recommends 55 kg. Logger previous-values panels do pass environment, so two surfaces can disagree.
- **Drop/role sets:** progression validators filter only warm-ups; a drop row with a different load or extra row produces `uncomparable` (probe `drop_set_interaction`). J&T role rows are excluded only by `if (set.role) return unsupported` / reject, meaning back-off/plus rows generally suppress progression rather than being classified.
- **Training max/percentages:** J&T model not wired (probe `jt_training_max`).
- **Effort validation duplication:** `progressionEffortReading` accepts RIR 0–10 while `readSetEffort` accepts 0–4 (probe imported RIR 6 is rated in TI1 but invalid in adaptive). Not currently used to admit low-RIR, but two readers can diverge on malformed imports.
- **Preview vs cockpit:** `sessionExercisePreview` calls `computeDiagnosticForLift` without `setupId`, `recoverySignal` or `date` (and uses `latestExercisePerformance` without setup/environment filter), so Home/Train preview can show a different suggestion/previous performance than the cockpit.
- **Return/adapted evidence:** `evaluateAdaptiveLift`'s `currentMeta` does not include `adapted`/`returnAdjustments`; time-adapted set-count reductions suppress via `plannedSets`, but return weight reductions with the same set count can still become progression evidence; preview doesn't show return-reduced target consistently.
- **No top-set/back-off/percentage/wave/undulating/time-based volume accumulation generic rules; no configurable deload.**
- **Explainability:** suggestions have rationale strings but no unified structured explanation/precedence source, confidence reason, rounding detail or override history accessible in one sheet.

### 6. Workout execution

**Classification: Fully implemented for ordinary logging and adaptive flexibility; Partially implemented for advanced set structures.**

Trace:

- **UI:** Home/Train Today + `start-today-workout` → active cockpit (`js/workout.js`, `js/templates.js`), exercise rail, one expanded exercise, sticky metrics/Finish, rest dock (`js/timers.js`), Session View Standard/Focus/Compact (`phase2`), settings gear sheet, finish review and Studio receipt (`js/workout/finish-review.js`, `js/session-recap.js`), resume/discard/Undo, keep-screen-awake, live PR banner (`settings.livePR` only suppresses presentation).
- **Persistence/execution:** one active `week` (`state.weeks[activationWeek]`) and one-off `session:` weeks; `week.lifts[day][name]`, `liftMeta`, `sessionStatus`, `sessionSummary`, `gymStats`, `gymRpe`, `notes`, `dates`; typed drafts debounce 800 ms, flush on visibility/pagehide, scoped to session context; exactly-once completion identity; `storage-first` rollback on failed save.
- **Adaptive planning hooks:** time-limited “Fit to” adaptation (`js/workout/time-adaptation.js`), substitution (`substitution-engine.js`/`substitutions.js`), temporary/persistent environment switch (`equipment/environments.js`, `environment-sheet.js`), Return after break (`return-to-training.js`), Finish → Keep useful changes (`change-retention.js`), quick builder (`quick-builder.js`).
- **History:** Finish review displays draft; Finish saves explicit finished status/summary; History exact rows, Edit saved (`edit-saved.js`), Repeat, Save as routine, Delete+Undo; partial sessions remain history.
- **Analytics/recommendation:** session comparisons, muscle credits, volume; recap next-time target; Home/Train progress; PR detection.
- **Tests:** large suite including `workout_logging`, `workout_correctness`, `set_calculator`, `m3_conventions_sides`, `time_adaptation`, `return_to_training`, `substitution_engine`, `backdated_session`, `session_completion_policy`, `edit_saved`, `performed_set_identity`, browser cockpit/finish/set-row checks.

Limits for this milestone: set rows cannot be grouped into a prescribed complex structure (top set + back-offs considered attached blocks, clusters/drop chains/rest-pause rounds), no per-set prescribed load/percentage/rest/tempo carried into execution; checkbox completion still one flag per row, no cluster mini-reps; adding drop rows changes analytics/progression as noted. Existing ordinary straight-set speed and layout must be preserved.

### 7. Set logging

**Classification: Fully implemented for current shapes/fields; Partially implemented for advanced structures.**

Trace:

- **Shapes:** `js/workout/set-facts.js` `SET_MODE` reps/time/distance; `js/set-utils.js` validity/volume/summary; `js/workout/set-shape.js` default shape from catalogue; `js/workout/set-calculator.js` frozen calculation snapshots (`calcVersion`, `calc`, `stampCompletedSet` in `exercises/load-model.js`, `set-conventions.js`).
- **Fields:** weight (`w` canonical kg; `basis` each/total/per-side; load modes weighted/bodyweight/assisted/banded; `assistKg`, `band`), reps (`r`), `sec`, `dist`, `type` (`''`/`W`/`D`/`F`), `failure`, `rir`/`rpe`, `tempo` (d-d-d), `note` 140 chars, `restSec` legacy/imported, `setupId`, `equipmentProfileId`, `tr` target reps, `tw` target weight, `role`/`roleReps`/`boPct`/`boSrc` (J&T only), `sides` independent L/R, `isPR`/`prKind`, `completedAt`, calc snapshot.
- **UI:** five-column set row + effort cell (`js/workout/effort-cell.js`, `effort-picker.js`, `templates.js`), Set options sheet (`set-sheet.js`) for type, shape, load mode, basis, sides, rest (writes exercise override), effort, failure, note, tempo, duplicate/insert, plates, remove; swipe/delete with Undo; `previous` column; ghost following previous set; suggestion fills blank rows only via explicit action.
- **Calculation/analytics:** `isValidWorkingSet` (warm-up excluded, positive reps/sec/dist); `setVolume` uses weight × reps; holds/carries volume 0 but count as sets/volume frequency; `set-calculator` bodyweight/assisted external load 0; `muscle credits` owner `exercises/catalog` + `home/session-muscles`; e1RM suppression rules; PR records shape-aware (`strength/records.js`, `pr-index.js`, `set-records.js`); weekly aggregates date-strict.
- **Tests:** `set_utils`, `set_calculator`, `workout_logging`, `m3_conventions_sides`, `m3_portability`, `set_records`, `e1rm_correctness`, `pr_index`, etc.

Confirmed limits:

- Only `W`/`D`/`F` types; no top/back-off/cluster/rest-pause/myo/pyramid/percentage-drop classes in the common model (J&T `role` is separate and only stamped for authored J&T).
- Drop sets count as ordinary working sets in volume/muscle/PR/records/progression; they are not attached to a parent set. Probe `drop_set_interaction`.
- AMRAP `F` is a label/rest rule; no AMRAP target object or failure-rep semantics, no cap/extra-rep logic in progression. Failure is a separate boolean used for effort/hold.
- Per-set rest UI absent (writes exercise override; legacy per-set `restSec` still outranks); per-set tempo exists only on logged sets, not copied from prescription.
- No per-set prescription identity: rows have positional indexes; inserting/deleting shifts indexes (J&T role stamps preserved separately; generic doesn't have role).

### 8. RIR and RPE

**Classification: Partially implemented (logging and exercise-level targets work; per-set prescription targets, one consistent reader and richer autoregulation are missing).**

Trace:

- **UI:** Settings → Training → Workout → Effort tracking (Off/RIR/RPE, default RIR); rate warm-up sets; complete set on effort; inline effort cell/picker; set sheet secondary effort row; effort targets in program target sheet (`Target RIR min/max`); exercise preference target RIR range via exercise options/progression preferences.
- **Persisted data:** set `rir` (0–4 half steps; 4 means 4+) and derived `rpe = 10 - rir`; imported RPE-only accepted by readers; target stored on prescription/exercisePrefs as `targetRirMin/targetRirMax` (RPE normalized).
- **Calculation:** `js/workout/effort.js` (`effortForSet`, `normalizeEffortRir`, `EFFORT_OPTIONS`, `effortCellModel`, `isFailedSet`, `formatEffort`); `evaluateEffortTarget(sets,target)` in adaptive-progression; `normalizeEffortTarget`, `formatEffortTarget`; engine duplicate `progressionEffortReading`; `target-why`/diagnostic rationale includes effort source/status.
- **Execution/history:** effort saved on set, included in sRPE (`js/metrics/training-load.js`), intensity mix, recovery/risk signals; load memo signature includes failure.
- **Analytics/recommendation:** progression "hard effort" holds; autoregulated/easier can advance; repeated near-failure Home action (`strength-insight`); risk `highRpeStreak`; recovery-context deliberately ignores `highRpeStreak`/`scoreSlide` for progression caution.
- **Tests:** `effort_scale`, `adaptive_progression`, `progression_evidence`, `progression_consistency`, `workout_logging`, `intensity_mix`, browser effort checks.

Limits: targets are exercise/lift level only, not per set; no RPE-specific distinct engine (display differs but same stored RIR); target range only RIR 0–4 / RPE 6–10; two effort readers disagree on imported out-of-range RIR (`progressionEffortReading` vs `readSetEffort`, probe); RIR accuracy not presented as measurement/confidence; built-in autoregulated style mostly falls back to completed work when unrated (documented).

### 9. Automatic load recommendations

**Classification: Partially implemented (strong deterministic foundation, but split across two engines + fallback, with confirmed comparability/UI gaps and limited policy surface).**

Trace:

- **UI:** Active cockpit suggestion/ghost + focus note (`workout.js` line ~714; `target-why.js` copy); Home strength insight; Train session preview (`session-preview.js`); session recap next-time target; Progress stall list; exercise detail/history; no dedicated explanation sheet.
- **Calculations:** TI1 strict (`engine.js`) + adaptive (`adaptive-progression.js`) + legacy `suggestProgression`; equipment rounding via `equipment-profiles.js`/`plates.js` (plate `heaviestBuildableWithin`, dumbbell/machine ladders, `assessEquipmentLoadStep` ratio guard), setup increment precedence; recovery hold via `recovery-context.js`; return via `progressionReturnStage`/`applyReturnWeightReduction`; deload guard; effort target; selection of style precedence.
- **Persistence:** no stored recommendation object except one-off suggestion filling; `week.returnPlan`, `week.returnAdjustments`, goal/training data in current program; `state.loadMetrics`; PR/goals; historical evidence from weeks/calc snapshots.
- **Execution/History/Analytics:** suggestion only fills blanks or is explicitly applied; actual values stored; history retains performed values; recap projects next target from frozen rows at workout date (`session-recap.js`); Home/stall list read active program's current week.
- **Tests:** `engine`, `adaptive_progression`, `progression_consistency`, `progression_evidence`, `progression_preferences`, `equipment_profiles`, `return_to_training`, `block_review`, `message/reason` tests.

Limits/defects: environment gap; drop/role set interaction; preview/cockpit parameter mismatch; J&T TM absent; legacy fallback uses different conditions and can disagree with strict path for same lift; suggestion doesn't expose rounding details/confidence/rule source beyond rationale string; long-term goal not considered; recovery caution is hold-only (appropriate) but preview omits it; `recoveryAwareProgression` toggle disables bridge; no user override log/scope.

### 10. Training history

**Classification: Fully implemented.**

Trace:

- **UI/record:** History destination (`js/activities.js`, `model.js`, `calendar.js`), Calendar/List, source filter, search, pagination (60/page), exact activity detail (`activity-detail.js`), Edit saved draft (`workout/edit-saved.js`), Repeat (one-off clone), Save as routine, Delete + Undo, rename (`activity-titles.js`); strength and run sessions on same date remain separate; imported/archived sessions (`arch:import:*`, `arch:fit:*`, `session:*`) remain readable.
- **Persisted data:** `state.weeks` numeric + archived; split storage slices (`HybridStateSlicesDB`) for archived weeks/recordings; activity titles/recordings/overrides; IndexedDB routes/photos/streams (`HybridTrainingDB`, `DB_VERSION = 5` in `js/db.js`, with legacy DB v3 references in older architecture notes).
- **Calculation/analytics:** `activities/model.js` exact rows, `weekly-aggregate.js` date-strict calendar aggregation dedupes same-date sessions by sessionId/program day and merges fields; `exercise-history.js` chronological date-strict; `pr-index` all-time PR; `analytics/calculations/*`; `session-recap.js` factual.
- **Tests:** activities/calendar/detail/edit/repeat/delete undo/import/merge/cross-surface/replay.

No material gap for the Phase 1 scope except advanced per-set structures need to appear truthfully in exact records and analytics.

### 11. Personal records

**Classification: Fully implemented for current shapes and identities; Partially implemented for advanced set structures (drop/back-off/AMRAP eligibility policy missing).**

Trace:

- **UI:** live PR badge/banner (`detectSetPR`, `settings.livePR`), finish/History recap (`session-recap.js`), Progress Records sheet (`records-sheet.js`), exercise detail (`exercise-detail.js`), exercise library (`pr-label.js`), Home big-3/records (`home-model.js`), share cards.
- **Persisted data:** `set.isPR`/`prKind`; `state.exerciseStats` (derived cache; excluded from compact persistence in phase 2? It is rebuilt); `state.prGoals` target weights (profile goal display).
- **Calculation:** `strength/records.js` shape-aware record kinds (`e1rm`, `hold`, `carry`, `reps` per load bucket), cohort/setup bucketing; `strength/pr-index.js` all-time dated E1RM event index separate by setup bucket and calculation cohort; `strength/set-records.js` heaviest at rep targets; `e1rm.js` bounded Epley; `engine.computeExercisePRs` legacy aggregate derived max + legacy rescue.
- **History/analytics:** `records.js` re-derives stamps; `edit-saved.js`/`delete-day` restamp PR evidence; `collectE1rmPrEvents` used by year review/records/comparison; first-ever baseline not PR; ties not PR (`E1RM_PR_EPSILON`).
- **Tests:** `strength_records`, `pr_index`, `pr_count_consistency`, `set_records`, `e1rm_correctness`, `exercise_pr_label`, `performed_set_identity`, `progress_comparability`, etc.

Limits: drop/back-off/technique rows are treated as eligible ordinary working sets in records (only warmups excluded), so advanced set classifications need explicit eligibility policy; legacy aggregate `exerciseStats` and new index coexist for compatibility (documented, not necessarily conflicting; library PR label reads legacy cache, Progress reads index). No advanced set PR scope yet.

### 12. Estimated 1RM

**Classification: Fully implemented for eligible weighted rep sets; Partially implemented for advanced structures (eligibility policy per set class required).**

Trace: `js/strength/e1rm-formula.js` + `e1rm.js` Epley bounded by `MAX_E1RM_REPS`; eligible excludes bodyweight/assisted/banded/conditioning/high-rep/malformed/mixed setup; frozen `calc` snapshots; estimated labels `(est.)` in Progress/exercise detail/share; estimated values from bodyweight/assisted not invented. Tests `e1rm_correctness`, `set_calculator`, `exercise_detail`, `pr_index`, etc.

Limits: cluster/drop total-rep e1RM would be misleading; design specifies primary contiguous segment only (see §7). 1RM prediction error is not shown as confidence intervals; product displays the estimate label and the approved explanation copy labels it an estimate.

### 13. Equipment profiles, increments and rounding

**Classification: Equipment profiles/selection/ladders = Fully implemented; progression-aware equipment comparability = Implemented but unreliable (gap); step/rounding = Partially implemented (proportion heuristic blocks legitimate steps, weighted calisthenics issue).**

Trace:

- **UI:** Settings → Training → Equipment (`js/settings.js`, `js/equipment-profiles.js`), profile add/rename/delete/switch, equipment toggles, plate setup kg/lb, barbell/plates/counts, dumbbell per-unit ladders, machine stacks per exercise id/unit, per-profile exercise setups/machine notes/increment, preferred substitutions; session Environment sheet (`js/equipment/environment-sheet.js`) temporary/persistent switch; logger plate calculator (`plate-sheet.js`) and plate hint line (`plate-hint-dom.js`), weight choices (`weight-choices.js`), warm-up ramp (`warmup-ramp.js`).
- **Persisted data:** `settings.equipmentProfiles[]` (`id,name,kind,equipment,bandWeights,plateSetup,dumbbells,machineStacks,exerciseSetups,preferredSubstitutions`), `activeEquipmentProfileId`; projections `settings.equipment`/`bandWeights`; session `week.equipmentProfileId`/environment; completed set `equipmentProfileId`; exercise setups in `settings.exercisePrefs[key]`.
- **Calculation:** `getActivePlateSetup`, `getActiveDumbbells`, `getActiveMachineStack`, `getExerciseSetup`; `plates.js` `heaviestBuildableWithin`/`computePlateBreakdown`; adaptive `nextEquipmentStep`/`previousEquipmentStep`; `assessEquipmentLoadStep` relative step bounds (`EQUIPMENT_STEP_POLICY`: compound 10% reference/20% ceiling, isolation 5%/10%, hints ACSM/NASM-anchored heuristic); `suggestProgression` rounds in display unit; J&T `roundLoad` fixed increment; return rounding down to 0.5.
- **Execution/history:** completed sets stamped with environment profile + setup + frozen calc; logger previous values filter environment/setup; history reads canonical kg.
- **Analytics/recommendation:** `analytics/comparability.js` scopes trends/PRs by setup; progression does **not** filter environment (limited probe).
- **Tests:** `equipment_profiles`, `equipment_environments`, `equipment_environments`, `exercise_setups`, `warmup_ramp`, `plate_*`, `weight_choices`, `m3_conventions_sides`, `progress_comparability`, phase2/3 browser checks.

Limits:

- No global/per-set/rule-specific rounding policy beyond increment/ladder/plate setup; no show of requested vs rounded in recommendation (plate hint exists only for barbell rows/typed weight).
- Ladder chosen by equipment name classification (dumbbells vs machine id; otherwise no ladder); machine stacks keyed by catalogue id, custom machine exercises rely on setup ladders/increment.
- `assessEquipmentLoadStep` computes relative to current load; for weighted pull-ups 10 kg added → 12.5 kg is 25% and blocked (probe), although total system load increased only ~2%; similarly 20→22.5 dumbbell (12.5%) blocked despite explicit 2.5 kg ladder. Approved contract: configurable step guard with owned-ladder/absolute/total-load-ratio modes (`07` §D6).
- No per-machine identity beyond profile name/setup/stack; setup ID is per exercise not per machine instance beyond profile+setup. Design adds stable machine/setup identity in profile.

### 14. Recovery intelligence

**Classification: Fully implemented as evidence-gated context; Partially implemented for sophisticated recovery-to-program context (illness/reduced training, consistent progression explanation).**

Trace:

- **UI:** Home readiness row/recovery card/check-in (`js/home/`), Progress Readiness and Recovery details (`analytics/views/view-readiness.js`, `view-recovery*.js`), Progress Overview/Readiness band, `block-review`/`lighter-week`, morning briefing/coach Q&A, Home risk card (`brain/risk.js`).
- **Data:** `wellnessLog`, `healthConnect` fields, `healthSeries` merged sources (Garmin/Health Connect); `loadMetrics`; `hybridScore` history; `state.overtrainingAck`.
- **Calculation:** `analytics/readiness.js` `buildReadinessSnapshot` (single owner; baseline gate 28 observed/8 loaded days; excludes stale >2 days), `recovery-baseline.js` robust median/MAD, `brain/risk.js` multi-signal `assessOvertrainingRisk` (baseline gated), `training-load.js` dated sRPE timeline/EWMA ATL/CTL, `workout/recovery-context.js` maps to progression caution (`high`/`watch`/null; ignores `highRpeStreak`/`scoreSlide` for progression), `analytics/lighter-week.js` evidence gate for deload.
- **Execution/History:** recovery never rewrites workouts/program; progression holds load on caution; GUI use `settings.recoveryAwareProgression` opt-out; risk pushes acknowledgements/suppresses briefings; history unchanged.
- **Analytics/recommendation:** Home/Train recommendations; daily verdict `coaching/effective-day.js`; morning briefing; risk advice; block review; lighter-week preview/apply. Tests: `readiness_*`, `recovery_*`, `risk`, `load_*`, `day_verdict`, `progression_consistency`, `block_review`, `block_deload`, `lighter_week`.

Limits: heuristic scores (confidence by count, fixed thresholds); no "illness"/"reduced training" context object (only returnPlan after gaps, time adaptation/manual); `recoverySignal` omitted from session preview; `recoveryAwareProgression` only holds increases on high/watch (never suggests reduce); no single explanation showing why a recommendation was held by recovery; lighter-week only volume halves, no load/percentage deload, only for custom active untouched standard plan; block review uses current schedule projection for past dates (documented).

### 15. Deloads

**Classification: Partially implemented (canonical phase recognition + read-time volume reduction + block-review lighter-week preview work; no general configurable deload engine).**

Trace:

- **UI:** Program editor → Progression/Advanced → mark week deload/“Make this a deload”; Simple shape deload cadence; weekly phase label; Programs/Home/Train show planned deload; Block Review → “Review a lighter week” sheet → Apply/Undo; return sheet avoids double reduction; `state.deloadApplied` legacy/application path; recovery risk advice (“consider a deload week”).
- **Persisted data:** `weeklyVolModifiers[week].deload:boolean/intensityLabel`, `state.deloadApplied`, `planRevisions`, `sessionSummary`/adaptation metadata, weekly modifiers after lighter week.
- **Calculation:** `programs/phase.js` `resolveProgramPhase`/`classifyPhase` one canonical phase truth (flag or label or applied, excludes conditional “Deload if…”); `liftTarget` halves prescribed/inline sets once; `markWeekDeload`/`applyLighterWeekPreview` write/halve stored week modifier; `block-review`/`lighter-week` evidence gate (4-week review, attendance, two+ lifts decline + hard sets, untouched next week); J&T authored models own their deloads.
- **Execution/History:** deload weeks still train; `liftTarget` applies at read; progression returns hold “Planned deload week” and no automatic progression out of deload; completed deload sessions are valid history; `volume-guide` labels planned deload.
- **Analytics/recommendation:** day verdict/coaching/briefing/risk/readiness/score/stall list all use canonical phase; block review identifies next planned deload; recovery advice suggests consider deload; lighter-week sheet preview/apply/undo (`block-deload.js`).
- **Tests:** `program_phase`, `plan_deload`, `block_review`, `block_deload`, `block_deload_wiring`, `deload_consistency`, `lighter-week`, `day_verdict`, `progression_consistency`.

Limits: planned deload changes only sets halved (labels may say reduce load 10–15% but no computed load reduction; J&T text only); no configurable deload templates (load %, set %, frequency, effort cap); no automatic/manual "start deload this week" from risk directly except block-review/manual week mark; lighter week only eligible under narrow evidence and custom plan, not forced; deload completion review not distinct beyond normal progress; no load/% deload in logger. Design adds configurable deload rules with preview and no silent writes.

### 16. Adaptive planning

**Classification: Fully implemented for Phase 3 flexibility (schedule, environments, substitutions, time-fit, retention, quick builder, return after break); Partially integrated with advanced progression recommendations.**

Trace:

- **Schedule/missed sessions:** `schedule/adaptive.js` + `schedule/week.js` + `home/strength-insight.js`/`home/move-day-sheet.js`/`effective-day.js`; preferences fixed/flexible/rotating/hybrid, unavailable days, rest days, fixed commitments; missed session options (complete/move/shift/skip/keep); preview/apply Undo; no progression advance on missed; `schedule/week.js` canonical `scheduledDayForDate`/week moves used by Home, Plans, reviews, reminders. Tests `adaptive_schedule`, `week_schedule`, `effective_day`, `cross_surface`.
- **Equipment/gyms:** `equipment/environments.js`; temporary/persistent session switch; stamps completed sets; environment notes; current recommendation ignores environment (gap).
- **Substitutions:** `substitution-engine.js`/`substitutions.js`/`exercise-picker.js`; preferred/exclusions, ranked reasons, load guidance from own history/conservative baseline; preserves completed sets, marks `liftMeta.origin='swap'`; progression rejects origin rows (no automatic transfer); tests `substitution_engine`, `phase3`.
- **Fit to time:** `workout/time-adaptation.js`, `time-adaptation-sheet.js`; 15/20/30/45/60/custom minutes; estimates from prescriptions/rest/setup/warm-up; priority/pins; preview before/after, impossible window refusal, never increases intensity; applies only unstarted scaffold, records `sessionAdaptations`, completion adapted metadata; restore/undo; tests `time_adaptation`, phase3 browser.
- **Finish Keep useful changes:** `change-retention.js` + `finish-retention-ui.js`; optional scopes today/routine/future occurrences/remaining program week, undo, no rewrite history; tests phase3.
- **Quick builder:** `quick-builder.js`/sheet; deterministic generation offline, no write until start/save routine; tests phase3.
- **Return after break:** `return-to-training.js`; thresholds 15/41 (`PROGRESSION_RETURN`: ≤14 normal, 15–41 ease-back, 42+ restart; test probe confirms); app-origin evidence, imported-only not proof, reason/feedback, choices resume/reduce weight/sets/lighter session/repeat week/manual, preview + Undo, no semantic medical claim; tests `return_to_training`, phase3.
- **Persistence/analytics:** `state.weekSchedule`, `weekScheduleMeta`, `weekScheduleExtras`, `schedulePreferences`, `substitutions`, `returnPlan`, `week.returnAdjustments`, `sessionSummary.adapted`, `weekRepeat` etc.; Home/Plans/Coach use effective-day; Block Review uses schedule; backup/validate merge coverage exists.

Limits: no unified recommendation object across schedule/environment/substitution/time/return/recovery/progression; preview omits recovery/setup/date; return-adjusted sessions can still be progression evidence if same set count; no explicit low-energy/illness context; time adaptation not carried into recommendation target explanation; no automatic scheduling (appropriate).

### 17. Training block reviews

**Classification: Fully implemented (Block Review + lighter-week eligibility) with documented scope limits.**

Trace:

- **UI:** Progress → Reviews → Weekly review → Block Review (`analytics/views/view-block-review.js`), 4 completed calendar weeks before current, schedule adherence, saved targets vs actual, comparable lifts, review action; lighter-week sheet.
- **Calculation:** `analytics/block-review.js` `buildBlockReview` (calendar weeks from `weekly-aggregate`/`ranges`; evaluates planned strength attendance using current schedule projection, saved finish targets, comparable lift cohorts by canonical exercise/setup/convention, medians, change classification; `explicitFinished` requirement; partial/mixed exclusions; `lighter-week.js` evaluates attendance/coverage/decline/hard sets/two lifts/untouched next week).
- **Persistence/execution:** read-only; lighter week `block-deload.js` writes one next-week modifier with preview/undo only if untouched; no history rewrite.
- **Analytics/recommendation:** Weekly/Monthly reviews use related models; `home/strength-insight.js` coaching; no auto changes.
- **Tests:** `block_review`, `block_review_view`, `block_deload`, `block_deload_wiring`, `cross_surface_weekly_progress`, `weekly_review`.

Limits: Block Review is calendar-week based, not arbitrary user-defined training block; it does not infer planned vs performed volume per set structure; lighter week only halves sets; no per-exercise block progression summary beyond comparable cohort evidence; no automatic next-block design.

### 18. Backup and restore

**Classification: Fully implemented.**

Trace:

- **UI/settings:** Settings → Data & backup; export/import OHB/JSON, encrypted backups, restore preview/merge/replace, rolling snapshot, CSV/FIT/body measures import, automatic backup folder on Android, optional encrypted WebDAV. `js/settings/backup-sheets.js`, `js/portability/*`, `js/state/import-validate.js`, `import-merge.js`, `import-export.js`, `backup-archive.js`, `backup-crypto.js`, `remote-backup.js`, `auto-backup.js`, `backup-coverage.js`, `backup-guard.js`.
- **Persisted data:** state schema v23; split-slice storage (`js/state/split-storage.js`, `HybridStateSlicesDB` v1) for archived weeks/recordings; OHB v1 archive sections with CRC/coverage; IndexedDB routes/photos/activity streams; Android atomic app-private mirror (`js/state/mirror.js`, `StateMirrorSafe.kt`).
- **Validation:** import validation repairs/drops with report; merge local-wins/precedence rules; replace requires confirmation; recovery snapshot; migration pipeline (`js/state/migrations.js`) isolated step validation; corruption recovery gate; split write rollback.
- **Tests:** `state_migrations`, `migration_restore`, `import_validate`, `import_merge`, `import_roundtrip`, `import_safety`, `import_atomicity`, `backup_archive`, `backup_crypto`, `backup_coverage_guard`, `backup_trust_wiring`, `remote_backup`, `auto_backup`, `split-storage` tests, `phase2_reliability`, browser backup checks.

Limits for 0.41: new schema v24 must extend validation/merge/roundtrip/coverage/archive/Android mirror/split storage tests; no sync/account; optional user-configured WebDAV is not backend sync. No pruning/compaction issue found in scope; performance with years of history is tested by `performance-baseline.mjs` but new block/prescription histories need perf coverage.

### 19. Exercise catalogue

**Classification: Fully implemented.**

Trace:

- **Data/owners:** `js/exercises/catalog.js` core 163 reviewed entries + `opengym-catalogue.js` 5,555 metadata entries (total 5,718), `aliases`, muscle credits, equipment, `volumeEligible`, `compound`, `unilateral`, `bodyweight`, instructions/safety for reviewed core; imported metadata only, no media; `js/exercises/detail.js` technique; `opengym-plan.js` resolves imported plan IDs via `OPENGYM_ID_NAMES`; custom exercises (`custom.js`/`custom-exercises.js`), favourites; `library-model.js`/`library-detail-model.js`/views; library detail/analytics use canonical `resolveExercise`/`canonicalExerciseId` and aliases; `equipment-profiles.js` equipment keys.
- **Calculation/history:** canonical aliases merge history in `exercisePerformanceHistory`, PR comparability by canonical id + setup cohort; `muscleCreditsForExercise` used by volume/heatmaps; `resolveExercise` classification drives load model/equipment/e1RM eligibility.
- **Tests:** `exercise_catalog`, `exercise_library*`, `exercise_history`, `exercise_setups`, `custom_exercises`, `opengym_plan`, `muscle_load`, `volume_guide`, `pr_index`, `exercise_technique`, etc.

Limits: imported 5,555 entries have metadata but no reviewed instructions; custom exercises lack stable UUID identity (stored by name + prefs `name:` key/previousNames); repeated blocks and per-set exercise identity should use canonical catalog id + custom stable id; no movement media by product decision.

### 20. Android and browser behaviour

**Classification: Fully implemented for current offline/local-first architecture; advanced features must preserve it (no new sync dependency).**

Trace:

- **Web/PWA:** static `index.html` + ES modules + CSS; `sw.js` generated precache allowlist (`scripts/gen-precache.mjs`); `manifest.json`; CSP `script-src 'self'`, `connect-src 'self'` in `index.html`/`_headers`; no account/backend; local state + IndexedDB (`js/db.js` schema) + split slices; relative resources; offline install/reload (`tests/cache_upgrade_compat`, `runtime_graph_hygiene`, `web_root_allowlist`, browser runner).
- **Android:** Kotlin shell (`MainActivity.kt`, `TrustedOrigin.kt` exact allowed origin, `WebViewAssetLoader`), JS bridges: `HybridStateMirrorBridge` atomic full-state mirror (`StateMirrorBridge.kt`/`StateMirrorSafe.kt`/`js/state/mirror.js`), `HybridFileExportBridge`, `HybridAutoBackupBridge`, `HybridHealthBridge`, `HybridGpsBridge`, `HybridNotifyBridge`, `HybridRemoteBackupBridge` (WebDAV user-configured), optional Garmin bridge behind build flag; WorkManager gates for health/Garmin; foreground GPS service/journal; reminders; launcher icons; `allowBackup=false` (ADR-002); targetSdk 36.
- **Data safety:** localStorage source + Android mirror newest-wins; split storage transactional fallback; failed-write rollback; no analytics/crash reporter; network only map tiles + user-selected connected-service features; backups exclude secrets.
- **Tests:** `tests/android*`? Kotlin unit tests under `android/app/src/test/...`; web tests `web_root_allowlist`, `csp_vendored_runtime`, `runtime_graph_hygiene`, `precache_manifest`, `cache_upgrade_compat`, `phase2_reliability`; browser checks `offline`, `demo`, `safe-area`, `touch-target`, etc.; Android Gradle test/lint/assemble and instrumentation (manual/CI notes in HANDOFF).
- **Design implications:** no bundler/framework, no remote fonts/CDN, no new permissions or network requirement; schema additions must be included in backup/export/import/mirror; offline prototype/gallery stays under docs not shipped. Performance: current 4,592 tests / browser 94; new large-history performance benchmark needed.

## B. Additional advanced set-programming audit (requirement §3)

| Capability | Current status | Actual basis and gap |
|---|---|---|
| Straight sets | **Fully implemented** | `prescriptions[day][lift]` sets/reps; rows materialised; all analytics; default. |
| Warm-up sets (logged) | **Fully implemented** | `type:'W'`/legacy `isWarmup`; excluded from volume/PR/progression; rest warm-up tier. |
| Automatically generated warm-ups | **Fully implemented (opt-in)** | `js/workout/warmup-ramp.js` for barbell plates/dumbbells with owned ladders; `settings.autoWarmupRamp`; first working weight triggers once; `liftMeta.autoRamp`; no ramp when unconfigured. |
| Warm-up sets in plan/routine prescription | **Missing / inaccessible** | OpenGym import parses `warmup`/`warmupRows` but `liftTarget`/`_blankPrescribedSet` do not use them; no editor field or routine save; generated ramp is runtime only. |
| Top sets / back-off sets (generic) | **Missing** (J&T only, inaccessible TM) | J&T T1 model stamps `role` (`repmax`/`backoff`/`plus`) and live block-2 back-off from entered top weight; generic program target has no set roles; `set.role` suppresses progression; no top-set progression rule. |
| Ascending pyramids | **Missing** | No per-set load/rep targets; only single sets/reps per exercise. |
| Descending pyramids | **Missing** | Same. |
| Reverse pyramids | **Missing** | Same. |
| Drop sets | **Partially implemented** | Set sheet type `D`; append drop row seeds 80% of previous working weight rounded display step, copies shape/reps/load identity; logged as separate full working set in volume/muscle/record/progression; no percentage chain/prescription; probe shows progression becomes uncomparable. |
| Percentage-based drop sets | **Missing** | Seed is fixed 80%; no prescribed percentage or multi-drop chain. |
| Rest-pause sets | **Missing** | No mini-set/rest cluster model; only manual rows. |
| Myo-reps | **Missing** (J&T labels `MRS` only) | J&T sets `role:'mrs'` label/UI; no activation/mini-set reps/rest structure or volume/PR rules. |
| Cluster sets | **Missing** | No intra-set rest segments. |
| AMRAP sets | **Partially implemented** | `type:'F'` label + rest rule; no prescribed AMRAP target/rep cap; progression may treat as ordinary working set; `failure` independent flag. |
| Failure sets | **Partially implemented** | `failure` boolean is genuine per-set fact used by effort/risk/records; no distinct set class/colour except `type:'D'`/`F`; failure not shown as badge outside row/sheet? It is data. |
| Timed sets | **Fully implemented** | `mode:'time', sec`; set row input MM:SS/seconds; valid working set; volume 0 counts frequency; hold records; adaptive progression duration; prescription target `mode`+`sec` with `liftTarget`; edge: generic barbell timed target can fall into strict TI1 rep path. |
| Isometric holds | **Fully implemented** | Same as timed sets; catalogue `isometric`/time defaults (`set-shape.js`); hold PR/records; progression adds 5% rounded 5s; no invented reps. |
| Tempo prescriptions | **Implemented but inaccessible / partially wired** | Prescription `tempo` validated/stored/exported/imported and shown in target sheet; not copied to materialised rows, not displayed in cockpit/session preview; logged set tempo stored/exported; no tempo prescription effect on progression/volume. |
| Individual set rest periods | **Implemented but inaccessible** | `resolveRestDuration` precedence supports per-set `restSec` > warm-up tier > AMRAP 120s > plan rest > exercise override > tier+RPE; `set-sheet` "Custom rest…" writes exercise override and **clears** per-set `restSec`; legacy/imported per-set values remain and outrank; no UI to set per-set hold/EMOM rest or prescribe per-set rest. |
| Supersets / circuits / tri-sets / giant sets | **Partially implemented** | `js/workout/superset.js` generic group of any same-day lifts sharing `groupId` (A..ZZ, colours), group rest after last member catches up; add/remove/unlink; routine/plan sidecar carries `groupId`; no separate superset/tri-set/giant/circuit semantics or labels; round state tracked by group, drop excluded, warmups keep their tier. |
| Unilateral and independent-side training | **Fully implemented** | `load-basis.js` each/total/per-side; `independent-sides.js` paired vs independent L/R, partial rows, per-side effort/failure/completion, computed volume/e1RM rules, source/restore stamps; UI segment in set sheet; history/recap/share support; paired per-side reps display. |
| Repeated exercise blocks within one workout | **Missing** | duplicate exercise validation and name-keyed storage prevent same exercise twice; no block identity; `liftMeta`/meta maps keyed name; history grouped by name. |
| Per-set independent prescriptions (weight/reps/range/%/RIR/RPE/rest/tempo/class/eligibility/notes) | **Missing** (only J&T roles and exercise-level targets) | Current prescription is exercise-level; set row metadata is logged after the fact. |
| Progress/PR/volume/fatigue accounting for complex sets | **Partially/undefined** | Current rules handle W excluded, holds no tonnage, drop full row, failure flag; no formal set-class contribution matrix; requirement §3 needs new deterministic spec (see §6/§7). |

## C. Verified defects, edge cases and contradictions

| ID | Finding | Evidence | Impact / required handling |
|---|---|---|---|
| A1 | Cross-gym machine loads can be treated as comparable by progression | Probe `machine_cross_environment`: Gym B 50 kg -> active Gym A 55 kg `load-up`; engine calls `exercisePerformanceHistory` without `equipmentProfileId`; logger previous-values passes it | Wrong machine load recommendation; filter environment in every evaluator or classify uncomparable; show gym in evidence |
| A2 | Drop/mixed-load technique sets invalidate the next recommendation | Probe `drop_set_interaction`: 4 rows vs 3 sets -> insufficient/uncomparable; 3 rows with drop load -> mixed loads uncomparable | Athletes using drop sets lose progression guidance; define contribution/eligibility and exclude technique rows from anchor validation by explicit classification |
| A3 | J&T percentage/TM programming not actually delivered | Probe `jt_training_max`: `load:null`, `needsTrainingMax:true`; no `trainingMax` in state/UI | Marketing/editor promise not fulfilled; add TM object/UI and persist/resolve; or clearly label as label-only until implemented |
| A4 | Prescription tempo is not carried into the workout | Probe `prescription_structure`: `tempo` in saved target/liftTarget but materialised rows only `{w,r,c}`; `_blankPrescribedSet` does not copy tempo; logger shows only set tempo | Athletes must re-enter prescribed tempo; same for prescription notes/alternatives not surfaced |
| A5 | Per-set rest cannot be set in current UI | `setSetRest` in `set-mutations.js` writes `setExerciseRestOverride` and deletes row `restSec`; `editSetRest` copy says “Remembered for this exercise” | Requirement per-set rest missing; preserve precedence but add per-set prescription/input explicitly |
| A6 | Preview and cockpit differ | `session-preview.js` passes no `setupId`, `recoverySignal`, `date`; uses `latestExercisePerformance` without setup/environment | Home/Train may show a different next target/last performance than logger; unify through one recommendation owner |
| A7 | Effort readers disagree on out-of-range imported RIR | Probe `effort_reader_inconsistency`: RIR 6 is rated in `progressionEffortReading`, invalid in `readSetEffort` | Imported/legacy malformed effort treated differently by barbell vs adaptive path; one validator/normalizer |
| A8 | Return/adapted sessions not explicitly excluded from progression evidence | `evaluateAdaptiveLift` `currentMeta` lacks `adapted`/`returnAdjustments`; time adaptation only holds incidentally via set count; return weight reduction same set count can be followed by load-up | Mark adapted/return-reduced sessions `progressionEligible` per policy, explain not compare as normal evidence |
| A9 | Two progression engines plus legacy fallback | TI1 vs adaptive have different validation/effort/equipment rules; legacy `suggestProgression` still used in recap/one-offs; test suites separate | Drift risk; unify under one policy engine with capability adapters and explicit fallback statuses |
| A10 | Repeated exercise impossible | `validateProgramDraft` error; builder duplicate check; `lifts` object keyed name | Blocks advanced structures that repeat an exercise; stable block IDs required |
| A11 | `prGoals` not used by progression | `prGoals` target-weight map used in profile/records; progression reads goal buffer only | Long-term goal 120×5 not reflected in recommendations; add goal-aware intermediate step (advisory, no fabricated ETA) |
| A12 | Set-type/description and UI labels overpromise | Program editor labels weekly grid “Advanced”, target fields include many structured fields but no per-set plan; J&T label shows % without kg | Honesty: labels must match delivered capability; revise UI copy and surface computed loads once wired |

## D. Trace summary: UI → data → calculation → execution → history → analytics → next recommendation

| Capability | UI entry | Persisted source | Calculation owner | Execution | History | Analytics | Next recommendation |
|---|---|---|---|---|---|---|---|
| Plan/day/routine | Plans editor/create sheet/routines | `customPrograms`, `routines`, `weekOverrides`, `weeklyVolModifiers` | `liftTarget`, `prescriptions.js`, `program-json`, `editor-model` | `prescribeSetsForLift`, cockpit | `state.weeks` (archived on activation switch) | plan analytics/block review/exercise history | `computeDiagnosticForLift` etc. |
| Set logging | Cockpit set rows/set sheet | `weeks[wk].lifts[day][name][]`, `liftMeta`, `sessionStatus/Summary` | `set-utils`, `set-calculator`, `set-conventions`, `set-mutations` | `workout.js`, `set-entry`, `set-plan`, timers | `activities` + `exercise-history` | `weekly-aggregate`, `analytics/*`, `session-muscles`, records | PR flags, suggestion eligibility, recap next target |
| Progression | Program target/exercise sheet/Settings | `prescriptions`, `exercisePrefs`, `progressionStyle`, `setups`, `equipmentProfiles`, calc snapshots | `engine.js` TI1 + `adaptive-progression.js` + `progression-style.js` + `exercise-progression.js` | suggestion/ghost fill | `weeks` with `tr`/setup/calc/equipment stamps | `stall-list`, `strength-insight`, exercise detail, recap | Cockpit/Home/Train/recap/stall list |
| Recovery/deload | Home check-in/readiness, Plans deload, Block Review | wellness/health/load metrics, phase labels, `deloadApplied`, `weekOverrides`, `returnPlan` | `readiness`, `risk`, `recovery-context`, `phase`, `lighter-week`, `block-review` | advisory displays/return sheet/time fit; no silent rewrite | session metadata, history untouched | Progress bands, reviews, risk cards | holds/verdict/deload suggestions; not fully unified with progression explanation |
| Equipment | Settings Equipment/environment sheet/plate sheet | profiles, active id, session profile, completed-set stamp, setup prefs | `equipment-profiles`, `plates`, `equipment/environments`, `comparability` | plate/hint/choices/ramp, environment switch | set stamps; previous-values filter | setup-scoped analytics/PRs | progression filters setup only — environment gap A1 |
| Adaptive planning | Schedule sheet/return sheet/substitution sheet/quick builder/time-fit | schedule prefs/overrides, `returnPlan`/`returnAdjustments`, substitution prefs, `sessionAdaptations` | `adaptive.js`, `return-to-training`, `substitution-engine`, `time-adaptation`, `completion-policy` | preview/apply/undo scaffolds; no history rewrite | metadata on summaries/days | block review/effective day/adherence | coaching advice/return hints; not combined with progression object yet |
| Backup/import | Settings Data & backup + file choosers | state v23, split slices, IndexedDB (routes/photos/streams), OHB archive | `backup-archive`, `backup-crypto`, `import-validate`, `import-merge`, `migrations` | validated merge/replace, recovery gate | all restored/merged | rebuilt on hydration | n/a (preserves all above) |

## E. What “actual end-to-end functionality” means for this audit

- Existing tests were not assumed as proof of each capability. Each row above was traced through the actual owner functions and the probe script reproduced the key arithmetic/edge cases against 0.40.0.
- Where a capability exists only in a model/test (J&T training max, OpenGym warm-up rows, prescription tempo in rows, per-set rest control), it is classified **inaccessible/partial**, not “implemented”.
- Baseline verification was rerun on the unchanged tree: `npm run verify` returned exit 0 with 4,592 passing tests and smoke OK (see §16 evidence document).
