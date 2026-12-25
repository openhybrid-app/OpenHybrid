# 06 — Data model specification (proposed)

Status: **PROPOSED**, schema v24 additive proposal. All shapes are JSON-serializable, validated at import/merge boundaries, and canonical weights remain **kilograms** (display units convert only at boundaries).

## A. Identity model

| Identity | Shape | Lifetime / rule |
|---|---|---|
| `exerciseId` | canonical catalogue `id` (e.g. `barbell_bench_press`), or `custom:<normalised-name>` for custom names, eventually a stable `cx_<id>` for new custom exercises | Stable across display renames/aliases; catalogue aliases resolve to one canonical ID at read time. |
| `blockId` | `pxb_<base36-time>_<random>` | Stable per exercise block within a program day across edits/weeks; repeated occurrence of the same exercise gets a distinct `blockId`. Unique within a program (or at least within plan/day; use globally unique to make merge/sync safe). |
| `setId` | `pxs_<base36-time>_<random>` | Stable within a block; copied to a new week override keeps same set identity? **Rule:** editing a week override for a future week inherits block/set IDs for unchanged rows; duplicated week or copied day receives new IDs and records `copiedFrom`. History snapshot stores the exact IDs used. |
| `segmentId` | `pxg_<base36-time>_<random>` | For intra-set segments (drop/rest-pause/myo/cluster). Stable within a prescription set. |
| `prescriptionSnapshotVersion` | integer | 1 for first new snapshot format; snapshot is immutable once any set in the session is completed (or session started). |
| `trainingMaxId` | `tm_<base36-time>_<random>` | Immutable dated TM record. |
| `policyId` | `pol_<base36-time>_<random>` or built-in preset IDs (`double`, `linear`, `rep-first`, `autoregulated`, new presets) | Stable ID; custom policies stored as normalized objects with source/parent. |

All new IDs use collision-resistant `secureRandomSuffix` pattern like existing `rtn_`/`exs_` IDs. Imports reject/replace duplicate IDs deterministically and report the adjustment; never reuse an ID across two different definitions. Existing names remain display labels and history fallback keys for legacy data.

## B. Canonical prescription model (`program.prescriptionPlan`)

```ts
interface ProgramPrescriptionPlan {
  version: 2;
  days: Record<DayKey, ExerciseBlock[]>; // ordered; [] = rest
  progression?: ProgressionPolicyRef | null; // program-level default policy
  deloadRule?: DeloadRule | null;             // program-level default deload rule
  updatedAt?: string;
}

interface ExerciseBlock {
  blockId: string;
  exerciseId: string;             // canonical catalogue or custom identifier
  exerciseName: string;           // display snapshot / label (renaming keeps ID, updates name)
  sets: PrescriptionSet[];        // ordered; at least 1 unless draft/removed
  groupId?: string | null;        // shared with other blocks for superset/circuit
  groupKind?: 'superset' | 'triSet' | 'giantSet' | 'circuit' | null;
  notes?: string | null;          // <= 240 chars, sanitized display text
  alternatives?: string[];        // <= 6 names, each <= 80 chars, sanitized
  progression?: ProgressionPolicyRef | null; // block/exercise override
  deloadRule?: DeloadRule | null;
  trainingMaxOverride?: TrainingMaxRef | null; // explicit override for this block if justified
  createdFrom?: { kind: 'legacy' | 'template' | 'copy' | 'import' | 'new'; sourceId?: string | null };
  archived?: boolean;             // future-template archival only; never affects history
}
```

`DayKey = 'mon'|'tue'|'wed'|'thu'|'fri'|'sat'|'sun'`.

### PrescriptionSet

```ts
type SetShape = 'reps' | 'time' | 'distance';
type SetClass =
  | 'working' | 'warmup' | 'top' | 'backoff'
  | 'drop' | 'amrap' | 'failure'
  | 'restPause' | 'myoRep' | 'cluster'
  | 'timed' | 'isometric';

interface PrescriptionSet {
  setId: string;
  order: number;                  // 0..n-1 within block, contiguous on save
  class: SetClass;                // display/structure/accounting class
  shape: SetShape;                // explicit
  load: LoadTarget;               // required; defaults {kind:'previous'|'absolute'?} see below
  reps?: RepTarget | null;        // required for shape reps; absent for time/distance
  durationSec?: number | null;    // required for shape time (or AMRAP/time target), integer 1..86400
  distanceM?: number | null;      // required for shape distance, number >0..100000
  restSec?: number | null;        // 0..1800; null = inherit precedence; 0 = no rest timer
  tempo?: string | null;          // /^\d-\d-\d$/; null = inherit/none
  effort?: EffortTarget | null;   // canonical RIR/RPE range; set-level override
  progressionEligible?: boolean;  // optional explicit override of class default
  progressionRole?: 'anchor' | 'support' | 'volumeOnly' | 'notEligible';
  segments?: SetSegment[];        // only for structured classes (drop/restPause/myoRep/cluster)
  parentSetId?: string | null;    // for displayed separate set rows if represented that way (prefer segments)
  note?: string | null;           // <= 140 chars (same as set note)
  pauseSec?: number | null;       // intra-set pause for restPause/cluster (0..600); or segment.restSec
  structureOptions?: {
    dropMode?: 'percentOfParent' | 'absolute' | 'ladderStep';
    restPauseSeconds?: number | null;
    myoMiniSetTarget?: number | null;
    clusterRestSec?: number | null;
    clusterRepsPerSegment?: number[] | null;
  } | null;
}

interface SetSegment {
  segmentId: string;
  order: number;
  kind: 'drop' | 'miniSet' | 'clusterPiece';
  load?: LoadTarget | null;       // e.g. {kind:'percentOfSet', refSetId, value:0.8}
  reps?: RepTarget | null;
  restBeforeSec?: number | null;  // 0..600
  note?: string | null;
}
```

**`RepTarget`**

```ts
type RepTarget =
  | { kind: 'fixed'; reps: number }                       // integer 1..1000 (bounded 100 per entry? entry limit 100; allow 1..100)
  | { kind: 'range'; min: number; max: number }           // 1..100, min <= max; equal allowed? normalize fixed if equal
  | { kind: 'amrap'; min: number; cap?: number | null }   // AMRAP: minimum target reps, optional cap for progression
```

- The existing free-text rep prescription ("8", "6-8", "12+", "5/3/1+") normalizes to structured target when parseable; unsupported prose remains a `legacyLabel` with `{kind:'fixed'|'range'|'legacyText'}`:
  - For 0.41 proposal, canonical `RepTarget` may include `{kind:'legacy', text:string}` only for imported J&T/program strings that cannot be parsed; the evaluator returns `insufficient-evidence`/manual for it unless an authored adapter covers it. Do not coerce "5/3/1+" into a single number; keep J&T adapter/structured J&T prescription.
  - `rawText` optional preserved for display/fidelity, bounded 24 chars.

**`LoadTarget`**

```ts
type LoadTarget =
  | { kind: 'absolute'; kg: number } // canonical >0..1000 for program targets (entry limit remains 1500); use bodyweight for no external load
  | { kind: 'unspecified' } // legacy/no prescribed weight: logger leaves blank and uses explicit suggestion/previous action only, never a guessed load
  | { kind: 'trainingMaxPercent'; percent: number; source: 'trainingMax' } // 1..150, two decimals
  | { kind: 'oneRmPercent'; percent: number; source: 'oneRmEstimate' | 'testedOneRm' } // explicit input/source; not silently computed from e1RM
  | { kind: 'percentOfSet'; refSetId: string; percent: number } // top-set/back-off/drop percentages 1..200
  | { kind: 'relativeToSet'; refSetId: string; offsetKg?: number; offsetPercent?: number } // e.g. +2.5 kg or -10%
  | { kind: 'assisted'; assistKg?: number; band?: 'L'|'M'|'H'; assistPercentBodyweight?: number } // bands/assist
  | { kind: 'bodyweight'; addedKg?: number; band?: 'L'|'M'|'H' } // bodyweight / weighted calisthenics; addedKg 0..500; band optional
  | { kind: 'banded'; band?: 'L'|'M'|'H'; bandWeightKg?: number }
  | { kind: 'previous'; fallback?: 'plan' | 'manual' | 'bodyweight' } // explicit "use last comparable" is not a silent guess; resolver requires evidence
```

**`EffortTarget`** (store canonical RIR, derive RPE):

```ts
interface EffortTarget {
  rirMin: number; // 0..4 in 0.5 steps
  rirMax: number; // 0..4, rirMin <= rirMax
  // rpeMin/rpeMax may be derived (10-rirMax, 10-rirMin); persisted canonical RIR.
}
```

**`PrescriptionPolicy`** (stored per scope or referenced by ID):

```ts
interface ProgressionPolicy {
  id: string;
  label?: string;
  method: 'manual' | 'linear' | 'rep' | 'double' | 'triple'
    | 'autoregulated-rir' | 'autoregulated-rpe' | 'percentage' | 'training-max'
    | 'top-set-backoff' | 'volume-accumulation'
    | 'time' | 'distance' | 'bodyweight' | 'weighted-calisthenics' | 'assisted';
  // All fields below are optional; resolver fills from method defaults and lower scopes.
  repRule?: {
    mode: 'fixed' | 'range' | 'build' | 'step';
    target?: number; rangeLow?: number; rangeHigh?: number;
    extraReps?: number;        // e.g. rep-first +2 fixed target
    maxExtra?: number;
    restAfterLoad?: 'lowestInRange' | 'fixed' | 'preserveReps';
  };
  loadRule?: {
    mode: 'none' | 'increase' | 'decrease' | 'percentage' | 'trainingMaxCycle';
    stepKg?: number;           // canonical; equipment rounding applied
    stepPercent?: number;      // % of current or TM
    everyN?: number;           // successes before step
    maxJumpPercent?: number | null; // null = use profile/rounding policy; optional explicit ceiling
    percentage?: number;       // for percentage policies
    rounding?: 'equipment' | 'nearestStep';
  };
  volumeRule?: {
    mode: 'none' | 'addSet' | 'removeSet';
    everyNSuccesses?: number; maxSets?: number; minSets?: number;
  };
  effortRule?: {
    mode: 'none' | 'targetRange' | 'holdOnHard' | 'advanceOnEasy';
    target?: EffortTarget | null;
    hardThresholdRir?: number; // 0..4
    easyThresholdRir?: number; // 0..4
    failureMeansHold?: boolean;
  };
  cadence?: {
    per: 'session' | 'week' | 'block' | 'cycle';
    maxStepsPerWeek?: number | null;
  };
  guards?: {
    requireCompletePrescription?: boolean;       // default true
    requireFinishedSession?: boolean;            // default true
    requireComparableEnvironment?: boolean;      // default true (new; legacy behavior bug A1)
    ignoreWarmups?: boolean;                     // always true; field for clarity
    excludeTechniqueSets?: boolean;              // default true for progression anchors
    respectRecoveryCaution?: boolean;            // default true (or global toggle)
    pauseOnDeload?: boolean;                     // default true
    returnPolicy?: 'progression' | 'repeat' | 'reduce';
    onSubstitution?: 'incomparable' | 'transferByPolicy';
    onEquipmentChange?: 'incomparable' | 'baseline';
  };
  deload?: DeloadRule | null;
  source?: string; // resolved only, not stored
}

interface DeloadRule {
  id: string;
  volumeReduce?: 'none' | 'halve' | 'percent'; volumePercent?: number; // 0..80
  loadReduce?: 'none' | 'percent'; loadPercent?: number;              // 0..50
  effortCap?: EffortTarget | null;                                    // e.g. >=2 RIR? represent max effort
  durationWeeks?: number;                                             // 1..4
  cadenceWeeks?: number | null;                                       // future automatic planned deloads
  autoApply?: false;                                                  // no silent write; only preview/apply
}
```

Only normalized overrides are stored; built-in method defaults are code constants and versioned in the spec/tests. `policyId` may reference built-in preset IDs or a stored custom policy object; precedence lives in `07`.

### Program-level training-max overrides/link

`program.prescriptionPlan.trainingMaxOverrides` may be an array of `{ exerciseId, setupId?, equipmentProfileId?, valueKg, source, note? }` when a program needs its own TM independent of global profile? **Recommendation:** keep one canonical TM store in `state.trainingMaxes` keyed by exercise+setup+environment and allow program/block to reference an explicit `trainingMaxId` override only when intentionally independent. Blocks can include `trainingMaxRef?: string` (ID) or `trainingMaxOverride?: {valueKg, source:'manual'}` (stored as a new TM record on save). Simpler for 0.41: global TM records with optional per-program override records in `program.trainingMaxOverrides` normalized via same record shape; snapshot records the chosen record. Document both as allowed but one active precedence: block override > program override > global record active by date. No implicit fallback to e1RM.

## C. Root state additions (schema v24)

```ts
// Existing state gets additive fields:
interface AppStateV24 extends AppStateV23 {
  schemaVersion: 24;
  trainingMaxes: TrainingMaxRecord[];              // bounded array
  progressionPolicies?: ProgressionPolicy[];       // optional user custom policies, bounded
  // recommendationOverrides is week-scoped (week.recommendationOverrides), not a root array
}

interface TrainingMaxRecord {
  id: string;                 // tm_...
  exerciseId: string;
  setupId?: string | null;    // exerciseSetupId or null/legacy
  equipmentProfileId?: string | null; // null = applies regardless of environment? Prefer explicit profile or '*' global; see rule below
  valueKg: number;            // >0..1500
  effectiveDate: string;      // local YYYY-MM-DD
  source: 'manual' | 'tested' | 'estimated' | 'programIncrement' | 'import';
  note?: string;              // <= 140 sanitized
  createdAt: string;          // ISO timestamp
  supersedes?: string | null; // prior record id
}
```

**TM active selection:** match exerciseId + setupId (`null` matches legacy/unset only unless explicit `anySetup`? Keep exact setup bucket: null matches unstamped; a block with setup resolves same setup; if no TM for exact setup, no fallback to a different setup unless athlete creates one); environment/profile: exact `equipmentProfileId` match wins, otherwise records with `equipmentProfileId:null` (global) apply; latest `effectiveDate <= sessionDate`, tie by `createdAt` then id. Never silently use a different exercise/setup; UI prompts "Set training max" if needed.

```ts
interface RecommendationOverride {
  id: string;
  scope: 'session' | 'exercise-preference'; // long-term preference writes existing exercisePrefs/policy; session persists on week only
  weekKey?: string; day?: string;
  blockId: string; setId?: string | null;
  action: string;                 // selected target/action identifier
  target?: { weightKg?: number|null; reps?: number|null; durationSec?: number|null; distanceM?: number|null; sets?: number|null };
  reason?: string;                // <= 240 chars
  createdAt: string;
  expiresAt?: string | null;      // e.g. end of session/week
}
```

**Storage rule:** session-scoped overrides live in `week.recommendationOverrides[day]` (atomic with deletion/archival/backup). Manual “save as exercise default” writes existing `settings.exercisePrefs`/program policy through normal owners. There is no root recommendation-override array.

## D. Week/session history additions

```ts
// Existing week record gets additive fields:
interface WeekV24 {
  // ...existing fields...
  prescriptionSnapshot?: Record<DayKey, SessionPrescriptionSnapshot>;
  recommendationOverrides?: Record<DayKey, RecommendationOverride[]>;
  sessionContext?: Record<DayKey, {
    reducedTraining?: boolean;
    reason?: 'illness' | 'travel' | 'fatigue' | 'other';
    note?: string;              // <= 140, sanitized; optional self-declared context, never medical inference
    createdAt: string;
  }>;
  // optional per-day snapshot for one-off/imported sessions; archived weeks remain in slices
}

interface SessionPrescriptionSnapshot {
  version: 1;
  capturedAt: string;             // ISO, first start/materialisation
  programId: string | null;
  weekKey: string; day: DayKey;
  sessionDate: string;            // local YYYY-MM-DD
  unit: 'kg' | 'lbs';             // display unit at capture; storage remains kg
  equipmentProfileId: string | null;
  setupIds: Record<string, string | null>; // blockId -> resolved setupId
  blocks: SnapshotBlock[];        // resolved targets, not the raw template
  warnings?: string[];            // unresolved TM, missing equipment, etc.
}

interface SnapshotBlock {
  blockId: string; exerciseId: string; exerciseName: string;
  groupId?: string | null; groupKind?: string | null;
  policy: { id: string; method: string; source: string; summary: string };
  sets: SnapshotSet[];
}

interface SnapshotSet {
  setId: string;
  class: SetClass; shape: SetShape;
  requested: { load: LoadTarget; reps?: RepTarget; durationSec?: number|null; distanceM?: number|null; effort?: EffortTarget|null; restSec?: number|null; tempo?: string|null; segments?: SnapshotSegment[] };
  resolved: { weightKg?: number|null; assistKg?: number|null; band?: string|null; reps?: number|null; durationSec?: number|null; distanceM?: number|null; effort?: EffortTarget|null; restSec?: number|null; tempo?: string|null; status: 'resolved'|'needs-training-max'|'needs-input'|'unresolved'; note?: string|null };
  trainingMaxId?: string | null;
  rounding?: RoundingRecord | null; // requested/applied/rule
}
```

**Per-set performed fields (new sessions):**

```ts
interface PerformedSetV24 {
  // all existing fields preserved: w (canonical kg), r, sec, dist, c, type, failure, rir/rpe, tempo, note, restSec, sides, calcVersion/calc, setupId, equipmentProfileId, etc.
  blockId?: string;             // link to ExerciseBlock occurrence
  setId?: string;               // link to PrescriptionSet
  exerciseId?: string;          // canonical/custom identity snapshot
  prescriptionSnapshotVersion?: number;
  prescribed?: {                // frozen expected target for this set at logging time
    weightKg?: number|null; assistKg?: number|null; band?: string|null;
    reps?: number|null; repsMin?: number|null; repsMax?: number|null;
    durationSec?: number|null; distanceM?: number|null;
    effort?: EffortTarget|null; restSec?: number|null; tempo?: string|null;
    class?: SetClass; segments?: Array<{ segmentId:string; weightKg?:number|null; reps?:number|null; restBeforeSec?:number|null }>;
  } | null;
  segmentResults?: Array<{ segmentId:string; w?:string; r?:string; c?:boolean; restSec?:number|null }> | null;
  progressionEligible?: boolean; // resolved at completion from class+policy; anchors/technique flags
}
```

- For old weeks, per-set fields are absent; read adapters derive legacy identity from week/session/day/name/index and set `prescriptionSnapshotStatus:'legacy'`. Never write new fields into archived old weeks.
- New weeks use `blockId` as storage key for repeated blocks. **Storage transition:** `week.lifts[day]` remains for legacy/one-off shape, while new sessions can store `week.blocks[day]` as an ordered array of `{blockId, exerciseId, exerciseName, groupId?, sets: PerformedSetV24[], meta: {...}}`. The runtime adapter exposes a unified `getDayBlocks(week, day)` view; all analytics/history use `createCanonicalDayView`, so both old `lifts[day][name]` and new `blocks[day]` work. New writes always use `blocks` for repeated/multi-block days; simple days may still use `lifts` via adapter? To maintain one storage truth, prefer **all new sessions store `blocks[]`**, while legacy weeks use `lifts` read adapter. Mirrors/backups preserve both. This is a larger change; alternatively key `lifts` by `blockId` with `blockMeta` mapping, but older app versions would display opaque IDs and break (though backup import old version ignores unknown? old version expects name keys). Compatibility recommendation: keep `lifts[day][displayName]` mirror for simple/unique names for old-client readability, and add `blocks[day]` canonical for new sessions? That creates dual storage for new sessions. Better: new sessions store canonical `blocks[day]`, and `lifts[day]` is a **read-derived compatibility view** in the adapter only, not persisted for new weeks? Old app importing a v24 backup would not see sessions if it only reads `lifts`. Backward app compatibility with newer backup isn't guaranteed (old app ignores unknown fields but would lose display until updated; that's typical with schema bumps). Since the proposal is to keep v24 migration additive and old backups readable, we don't need future backups readable by old app versions. Still, keeping `lifts` mirror for legacy clients/export is possible but dual-truth risk. Recommend:
  - **Authoritative new-session storage:** `week.blocks[day] = OrderedExerciseBlockRun[]`; `week.lifts` is absent for new weeks.
  - **Legacy storage:** `week.lifts[day]` remains readable and untouched.
  - **Compatibility export/CSV/recap** output from canonical view, no mirror write.
  - **Migration v24 does not rewrite existing weeks.** Only new sessions write `blocks`. `verifyWeekStorageSchema`/materialisation must write `blocks` for active week; `lifts` is never used for new weeks. However many existing consumers read `week.lifts`; they must be migrated to the adapter or the adapter must build an ephemeral `lifts` view. This is material M1/M5 work; document in migration and risk register. To reduce blast radius, an alternative is to keep new sessions in `lifts` by unique `storageKey` while adding `blockId` map; but repeated blocks need keys not names. The canonical `blocks` array is cleaner. Decision proposed: canonical `blocks` for new sessions, legacy `lifts` read support via adapter; adapter exposes legacy-shaped view for old renderers during transition, but only one owner reads/writes.
- `week.liftMeta` similarly gets block-keyed meta under `week.blockMeta[day][blockId]`; legacy `liftMeta[day][name]` read adapter. Existing fields (plannedSets, origin, groupId, autoRamp, roles) move per block/set.

## E. Set contribution matrix (normative)

This is the single policy used by volume, working-set counts, PRs/e1RM, muscle credits, fatigue/effort analytics and progression eligibility. No renderer/analytics may re-derive differently.

| Unit | Counts as working set? (set-equivalence) | Tonnage/volume | Muscle/set credits | PR / set records | e1RM eligible | Progression anchor by default? | sRPE/fatigue evidence |
|---|---|---|---|---|---|---|---|
| Warm-up set (`W`, class warmup) | **0** | Excluded (optionally displayed as warm-up total, never in working tonnage) | 0 | No | No | No | No for per-set progression; warm-up session time still counts in duration; optional warm-up effort stored not used for progression |
| Straight working / working class | **1** | `weight × reps` canonical (each-side basis handled by frozen calc) | 1× exercise credits | Yes, shape-aware | Yes if eligible weighted rep & reps ≤ max | Yes | Effort reading if rated; set count/time |
| Top set | **1** | Yes | 1× | Yes | Yes | **Yes (primary anchor for top-set/backoff policy)** | Yes |
| Back-off set | **1** | Yes | 1× | Yes | Yes | **No by default** (support; progression uses top-set anchor or all-set policy explicitly configured) | Yes |
| Drop segment/row (drop chain) | Parent set structure = **1 set-equivalent total**; each segment = 0 additional set-equivalents (standalone legacy drop row = **0.5**? Policy choice below) | Actual tonnage sums each segment's own `w×reps` once (never parent load applied to drop reps) | Parent/whole structure 1× set credit; no extra segment credits | Records? **No** by default for drop segments; parent set eligible | No for drop segments; parent set only if original parent is eligible | No by default | Counts within parent session effort/time; optional intensity-technique flag |
| Rest-pause structure (parent + mini-sets) | **1** set-equivalent total | Sum actual reps×load across all mini-sets once | 1× | Record on best contiguous mini-set or parent? **Policy:** PR/e1RM evaluated only on longest/first contiguous segment; no combined-rep e1RM | No on combined total; first segment may be eligible if marked primary | No by default (optional anchor if configured) | Counts in session fatigue; effort may be high |
| Myo-rep structure (activation + mini-sets) | **1** set-equivalent total | Sum actual reps×load across activation + mini-sets once | 1× | Activation set can be record/e1RM eligible; mini-sets not | Activation only (if configured); not total | No by default (activation may be anchor configurable) | Optional high-effort marker |
| Cluster set (intra-set rest) | **1** set-equivalent | Sum reps×load of cluster pieces | 1× | Best contiguous piece can be record; no summed-reps e1RM | Max contiguous piece, never summed | No by default / configurable | Intra-set rest recorded; intensity estimate optional |
| AMRAP set | **1** | Yes | 1× | Yes if shape eligible and reps within record/e1RM rules | Yes if rep cap eligibility (Epley bounded) | **Yes if configured as anchor; AMRAP target used** | Rated/failure if flagged |
| Failure set | **1** | Yes | 1× | Yes if eligible | Yes if in rep bounds | Same as its class; failure is effort evidence | Failure flag hard effort |
| Timed hold / isometric | **1** | Tonnage 0; seconds work volume separate; never invented reps | 1× set credit | Hold record (seconds) | No | Yes for time progression policies | Effort optional; set count/time |
| Distance/carry | **1** | Tonnage 0; metres work volume separate | 1× | Carry record (metres) | No | Yes for distance policies | Effort optional |
| Timed working set not hold (if any) | **1** | Tonnage 0, seconds | 1× | Shape record | No | Yes for time/distance policy with explicit `shape` | Effort optional |
| Superset/tri-set/giant-set/circuit members | Each member set is its own 1 (no extra credit for grouping) | Each set once | Each set's credits | Yes per member | Yes per member | Per member rules | Group rest rule; no double count |
| Independent L/R set (both sides complete) | **1** (not 2) | Sum both sides' actual work (one side basis per side; frozen calc) | 1× | 1 set record; partial = 0 working credit, no PR | Both sides needed; if equal, normal calc; if unequal, no e1RM/only explicit rule | Yes only when both sides complete; partial not comparable | Per-side effort stored; not double count |
| Paired/combined L/R set (one row, total reps) | **1** | As frozen calc (each/per-side basis) | 1× | Yes (shape-aware, per-side basis rules) | Existing rules (e1RM uses per-side or total per convention) | Yes if complete | One set reading |
| Partial/incomplete set | **0** | 0 (or actual successful portions shown only as unincluded diagnostic? Not in working tonnage) | 0 | No | No | No | Does not count as effort evidence for progression; session notes only |
| Adapted/reduced/return session set | Counts as performed working set for history/volume | Actual tonnage | Actual credits | Real PR? Existing PR rules still apply to actual work if genuinely all-time comparable (but partial/technique as above) | Actual eligible set | **No default for progression evidence** (marked adapted/non-standard; not used to increase next target; may be shown as reference) | Actual effort/time; context labelled |

**Standalone legacy drop rows** (old data with `type:'D'` stored as separate row, not segments): treat as linked technique row if parent/previous working row exists in same exercise/session: count 0 additional set-equivalents, tonnage actual counts once (it is real performed work), muscle credits 0 additional, PR/e1RM excluded by default for type D, progression not anchor; if no parent recognizable, count 0.5? Simpler/consistent: legacy type D rows also count 0 set-equivalents and no PR/e1RM; tonnage actual counts (so total work isn't erased), and muscle credits 0 additional. Show a migration note; new drop chains store segments under one parent set. This avoids double counting sets and keeps real tonnage. Confirm owner decision #3. **One exception:** existing 0.40 behavior counted type D as a full working set in existing historical analytics; changing legacy analytics would rewrite past numbers. To preserve historical records, do NOT retroactively reclassify old type D rows in existing history analytics; apply new contribution matrix only to new structured set data (v24 snapshots/segments) and for old data keep legacy `set-utils` reading rules (type D as working row as before) unless flag `isLegacyRow`? This means two accounting paths for legacy vs new. The prompt says preserve existing ordinary straight-set behaviour and protect history. We should preserve legacy computed history; document that old rows retain historical accounting, and new structured prescriptions/logs use matrix. To avoid double counting new logs, new drop chain stored as segments -> one set. For old type D rows, historical analytics remain as stored; show a clear note that old logs used legacy counting. New recommendation evaluator should exclude legacy D rows from progression anchors (since they are technique rows) even if analytics counts them. This is nuanced; include in invariants. Maybe better new policy applies to new logs only, legacy history remains exact prior values. Good.

**Progression anchor selection by class/policy:**

- Default `allWorking` anchor for double/linear/rep-first/autoregulated: all eligible working sets excluding warmup/drop/restPause/myo/cluster/backoff/support unless explicitly policy says `allWorking`.
- `topSetBackoff`: anchor = `top` set(s) (or first working set if class not top); back-offs support evidence (volume/effort only); target top computed from top anchor; backoff targets computed from top set result (%) or TM.
- `percentage`/`trainingMax`: resolved loads from TM records; progression increments TM at cycle/week boundary; actual sets are evidence; if all prescribed sets hit targets under effort guard → TM increase preview.
- `amrap` anchor: AMRAP set target/min reps; failed AMRAP (fewer than min) triggers hold/review per policy; over-performance beyond cap/RIR may inform increase but cap respected.
- `manual`: no automatic change; still show history/previous and insight (repeat/adjust manually).

## F. Invariants, bounds and validation

1. Every `ExerciseBlock` has unique `blockId` in program; every `PrescriptionSet` unique `setId` in block; segments unique in set. Imports with duplicates fail closed or repair with report (never silently reuse).
2. Days contain ordered arrays; order matches array index (`order` must equal index after normalization).
3. Shape/target coherence: reps sets require `reps`; time sets require positive `durationSec`; distance sets require positive `distanceM`; other fields must be absent/normalized out. A timed hold cannot carry a fake reps target.
4. `LoadTarget` is required; `absolute kg` must be >0 and ≤1000 (use `bodyweight` for no external load); `unspecified` is allowed only for legacy/blank starting loads; percentage values are 1..150; `percentOfSet`/`relativeToSet` references must point to an earlier set in the same block; cycles/unresolvable references are rejected at validation (no runtime loops).
5. `class` structured constraints: `warmup` may not be a progression anchor; `drop` segments only within structured drop parent or allowed standalone; `restPause/myoRep/cluster` require segments and compatible shape (reps); `amrap` reps target kind `amrap`; `timed`/`isometric` require `shape:'time'`; `failure` allowed for reps/time/distance with failure intent.
6. `effort` canonical `rirMin`/`rirMax` 0..4 half steps, rirMin<=rirMax; RPE derived (6..10). No conflict.
7. `restSec` is an integer in `0..900` (the existing prescription max; `0` means no timer). The existing runtime rest-timer helper clamps to 600 seconds; proposed implementation either preserves that documented runtime cap or aligns it to 900 in M5 with tests and explanation—owner/reviewer decision noted in risk register.
8. `tempo` must match `^\d-\d-\d$` (one digit per eccentric/pause/concentric phase, 0..9), or be absent/null.
9. Notes sanitized/escaped; lengths bounded; no HTML/script; URLs not stored in prescription notes.
10. ID immutable in history; editing identity (exercise replacement) creates new exerciseId and keeps old snapshot/evidence; no retroactive reassignment.
11. Completed set never changes `prescribed`/snapshot through program edits; editing saved performed values is draft/commit with Undo; deleting session removes its sets and PR restamps per existing owner.
12. Calculations deterministic: same inputs/date/unit/equipment/policy/evidence → identical output; locale-independent numeric math; display conversion only at boundary.
13. Legacy fields not read by new engine when v2 plan exists; derived mirror never authoritative; program writer keeps mirror for compatibility.
14. State additions are bounded and reject/report excess on import (no unbounded growth): training-max records ≤ 2,000 total (and ≤ 200 per exercise), custom policies ≤ 100, blocks/day ≤ 30, sets/block ≤ 20, segments/set ≤ 12, total sets/day ≤ 200. Legacy program editor `MAX_SETS` remains 12 for legacy scalar targets; new v2 prescription sets allow up to 20 with explicit bounds. Existing custom-exercise/routine limits remain unchanged.
15. `trainingMaxes` active selection deterministic with dates; no future effective TM used before effective date; no TM fallback across setup/environment except explicit global (`equipmentProfileId:null`) records; if unresolved -> `needs-training-max` and no fabricated load.
16. Policy inheritance sources recorded; overrides invalid/unknown ignored with report; never escalate to write state during read.
17. Backup/tests: migration v23→v24 valid, idempotent; sparse/legacy state accepted; roundtrip OHB/JSON/merge preserves all; split storage/slices and Android mirror full-state okay.

## G. Example canonical JSON (synthetic)

```json
{
  "version": 2,
  "days": {
    "mon": [
      {
        "blockId": "pxb_9x2k_ab12cd",
        "exerciseId": "barbell_bench_press",
        "exerciseName": "Barbell Bench Press",
        "sets": [
          {
            "setId": "pxs_9x2k_ef34gh", "order": 0, "class": "top", "shape": "reps",
            "load": { "kind": "trainingMaxPercent", "percent": 87.5, "source": "trainingMax" },
            "reps": { "kind": "fixed", "reps": 5 },
            "restSec": 180, "tempo": "2-1-2",
            "effort": { "rirMin": 1, "rirMax": 2 },
            "progressionRole": "anchor"
          },
          {
            "setId": "pxs_9x2k_ij56kl", "order": 1, "class": "backoff", "shape": "reps",
            "load": { "kind": "percentOfSet", "refSetId": "pxs_9x2k_ef34gh", "percent": 85 },
            "reps": { "kind": "fixed", "reps": 5 },
            "restSec": 150, "progressionRole": "support"
          }
        ],
        "groupId": "A"
      },
      {
        "blockId": "pxb_9x2k_mn78op",
        "exerciseId": "barbell_bench_press",
        "exerciseName": "Barbell Bench Press",
        "sets": [
          {
            "setId": "pxs_9x2k_qr90st", "order": 0, "class": "restPause", "shape": "reps",
            "load": { "kind": "absolute", "kg": 82.5 },
            "reps": { "kind": "fixed", "reps": 8 },
            "segments": [
              { "segmentId": "pxg_9x2k_uv12wx", "order": 0, "kind": "miniSet", "reps": { "kind": "fixed", "reps": 8 }, "restBeforeSec": 15 },
              { "segmentId": "pxg_9x2k_yz34ab", "order": 1, "kind": "miniSet", "reps": { "kind": "amrap", "min": 2, "cap": 6 }, "restBeforeSec": 15 }
            ],
            "progressionRole": "notEligible"
          }
        ]
      }
    ]
  },
  "progression": { "id": "double" },
  "deloadRule": { "id": "halve-sets", "volumeReduce": "halve", "loadReduce": "none" }
}
```

## H. Legacy compatibility examples

- Legacy target `{sets:4, reps:'5', restSec:120, tempo:'3-1-2', targetRirMin:1, targetRirMax:2}` expands to four `class:'working'` sets with load `{kind:'unspecified'}` (a legacy prescription with no starting weight leaves the logger blank and uses history/suggestion only through an explicit athlete action; it is never a guessed target). For legacy target with starting `weight` -> each set `{kind:'absolute', kg:weight}`; effort spread all sets (legacy behavior); rest/tempo copied.
- Legacy `type:'W'` rows map to warmup; `type:'D'` standalone maps to legacy technique row (see matrix); `type:'F'` maps to `class:'amrap'` with `reps` parsed from `tr`/target or legacy label. Legacy J&T roles map to `top`/`backoff`/`support` via adapter without changing J&T program behavior until M3 migration.
- Legacy inline description `"Bench Press (4x5)"` normalizes to 4 working sets/5 reps; week modifier fills when no target.
- Legacy deload weekly modifier maps to read-time resolver `effectiveSets = max(2, round(sets/2))` (preserve floor 2) and resolved snapshot marks deload applied.

## I. Deprecations (only after migration gates pass)

- `program.prescriptions` / `weekOverrides[].prescriptions` / `day.lifts` remain compatibility fields in exported plans and legacy programs; after M4/M8 owner approval they can be generated-only mirrors. Do not delete them in 0.41.0 migration.
- `js/engine.js` progression exports, `adaptive-progression.js` evaluator, `suggestProgression` remain wrappers/deprecated (not removed until all callers/tests migrate and owner approves; removal can be later release).
- `day.lifts` name-keyed storage for new sessions replaced by `week.blocks` canonical; legacy `lifts` stays for old weeks and one-off/import shapes until adapter coverage is complete.
