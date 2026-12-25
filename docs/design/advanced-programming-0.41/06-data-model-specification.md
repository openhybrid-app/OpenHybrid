# 06 — Data model specification (normative after review)

**Status:** NORMATIVE contract for the approved additive schema **v24** proposal. Persistence is **not enabled** in Phase 1 or the authorised M1 foundation branch; v24 types are implemented as dormant pure modules/tests only. All shapes are JSON-serializable, canonical weights are **kilograms**, and no renderer or analytics module may re-derive a competing representation.

## A. Identity model and occurrence ownership

Week/day is **never** used as a session snapshot key. Multiple sessions may occur on the same local date; each actual workout owns its own immutable occurrence identity.

| Identity | Prefix / shape | Meaning and lifetime |
|---|---|---|
| Program identity | `programId` (catalogue id or `prog_…` custom) | Stable program definition; unchanged by activation, copy or session. |
| Program activation | `activationId` `act_<base36>_<suffix>` | One run of a program in state (existing `state.activations`). A program switch/restart mints a new activation. |
| Scheduled occurrence | `scheduledOccurrenceId` `occ_<hash>` | Stable deterministic identity of a planned slot: `(activationId, programId, weekNumber, dayKey, repeatIndex)`. A moved workout keeps the scheduled occurrence identity while `sessionDate` records the actual date. A repeated/copied scheduled slot increments `repeatIndex` and receives a different id. |
| Actual workout session | `sessionOccurrenceId` `ses_<time36>_<suffix>` (alias `sessionId` only at legacy boundaries) | **Immutable owner of one actual workout occurrence.** Minted at Start/Resume of a new session, backdated session, one-off session or restart. Rapid creation uses a collision-resistant crypto suffix and a uniqueness check. Discard then restart mints a new id; the discarded id is retired, never reused. Two sessions on one date have different ids. This id keys snapshots, overrides, session context and performed blocks. |
| Exercise block (template) | `blockId` `pxb_<time36>_<suffix>` | Stable block within a program plan/day. Repeated occurrences of the same exercise in one day are distinct `blockId`s. Copy/duplicate generates new ids; `copiedFrom` records provenance. |
| Prescription set | `setId` `pxs_<time36>_<suffix>` | Stable ordered set within one block. Editing set fields keeps the id; deleting and re-adding creates a new id; copies get new ids. |
| Prescription intra-set segment | `segmentId` `pxg_<time36>_<suffix>` | Stable ordered segment within a structured prescription set (drop/rest-pause/myo/cluster). |
| Performed session block | `sessionOccurrenceId + blockId` pair | Performed block rows live under the workout's blocks. The pair is unique. A session-added ad-hoc block receives a newly minted `blockId` and is marked `source:'ad_hoc'`; it never rewrites an existing snapshot. |
| Performed set | `performedSetId` `pfs_<time36>_<suffix>` | Immutable identity of one logged set row; links `setId` when prescribed. Edits keep the id; delete+undo restores the id from the undo snapshot. |
| Performed intra-set segment | `performedSegmentId` `pms_<time36>_<suffix>` | Immutable identity of one logged segment; links `segmentId`. |
| Training-max record | `trainingMaxId` `tm_<time36>_<suffix>` | Immutable dated record; edits append a superseding record, never mutate history. |
| Recommendation | `recommendationId` `rec_<16 hex>` | Deterministic id of the evaluation scope `(sessionOccurrenceId, blockId, destinationDate, policy source, evidence ids)`. Recomputed on read; never persisted. Stable across an override so the override links and the original remains visible. |
| Recommendation override | `overrideId` `ovr_<time36>_<suffix>` | Athlete's explicit session-scoped choice; stored under the session occurrence until finish/discard/restart or optional `expiresAt`. Records original recommendation summary separately from the selected target. |

### A.1 ID generation, copying, collision handling, import/merge and sync compatibility

- All generated ids use the existing crypto-backed suffix pattern (`secureRandomSuffix`), not `Math.random()`. Pure normalizers accept an injected `idFactory` for deterministic tests.
- **Validation:** ids are bounded ASCII (`[A-Za-z0-9_:.-]`, max 80 chars) and must carry the expected prefix; empty, malformed or duplicate ids are invalid.
- **Collision:** generating an id checks the target collection; a collision retries with a fresh suffix (max 8 attempts) and fails that write if still colliding. Never silently overwrite an entity with the same id.
- **Repair on import/merge:** duplicate ids on distinct entities keep the first by deterministic input order and mint a fresh id for later entities, remapping references where needed and emitting a repair record. Same id + identical content dedupes. Same id + different content keeps the local entity (merge) or rejects/reports (replace preview) without overwriting silently.
- **Copy semantics:** copying a program, day, week, routine-to-plan, or repeating a workout mints new `blockId`/`setId`/`segmentId`/`performedSetId` as appropriate; `copiedFrom`/`repeatedFromSessionId` records provenance. Snapshot creation itself never regenerates ids: it freezes the resolved template ids for that session.
- **Substitutions:** a substituted performed set keeps its `sessionOccurrenceId` and `blockId`, records its own canonical `exerciseId` and `origin:'swap'`, and `replacesExerciseId` for provenance. It never posts progression evidence to the original `exerciseId`. Replacing an exercise in the template records a new exercise identity (`replacesExerciseId`) while retaining the block occurrence history.
- **Discard/restart/move/backdate/repeat:** discard retires the `sessionOccurrenceId` and removes its snapshot/overrides from active storage (or archives a discarded record if audit is enabled); restart mints a new `sessionOccurrenceId` and captures a new snapshot. Moves change `sessionDate`/schedule metadata but keep `sessionOccurrenceId` and `scheduledOccurrenceId`; backdated sessions set an explicit valid `sessionDate` ≤ capture date and use the same identity rules; repeating a saved workout creates a new `sessionOccurrenceId`, new performed ids and a new snapshot, with `repeatedFromSessionId` provenance.
- **Restoration/merge:** backups preserve all ids. Restoring a backup keeps ids unless they collide with existing local entities (local wins/report on merge; replace uses the restored set atomically after validation). Orphaned child references are repaired/reported, never guessed.
- **Future sync compatibility:** globally unique random ids, immutable dated records, append-only snapshots/overrides scoped by session occurrence, explicit tombstones if sync is ever added, and content-based merge/report rules make later op-log sync possible. No sync client or network is part of 0.41.

## B. Canonical prescription model (`program.prescriptionPlan`)

When `program.prescriptionPlan.version === 2`, it is the single persisted authority for blocks, sets, segments, policy and deload fields. Legacy `days[].lifts`, `prescriptions`, `weekOverrides[].prescriptions` and `weeklyVolModifiers` are read only for programs without a v2 plan. No legacy mirror is written into persisted state; exports derive mirrors on demand. `weeklyVolModifiers` phase metadata remains read-only for existing phase/calendar consumers until folded into the plan in a later milestone.

```ts
interface ProgramPrescriptionPlan {
  version: 2;
  days: Record<DayKey, ExerciseBlock[]>; // ordered; [] = rest
  progression?: ProgressionPolicy | null; // program policy
  deloadRule?: DeloadRule | null;
  effortTarget?: EffortTarget | null;
  defaultRestSec?: number | null; // 0..900
  tempo?: string | null; // \d-\d-\d
}

interface ExerciseBlock {
  blockId: string;                 // pxb_…
  exerciseId: string;              // canonical catalogue id or stable custom id (cx_… / legacy name key)
  exerciseName: string;            // sanitized display snapshot, max 80
  sets: PrescriptionSet[];         // ordered, 1..20
  groupId?: string | null;         // <=40 [A-Za-z0-9_-]
  groupKind?: 'superset' | 'triSet' | 'giantSet' | 'circuit' | null;
  notes?: string | null;           // sanitized, <=240
  alternatives?: string[];         // <=6, each <=80, deduped
  progression?: ProgressionPolicy | null;
  deloadRule?: DeloadRule | null;
  effortTarget?: EffortTarget | null;
  restSec?: number | null;         // 0..900 default for block
  tempo?: string | null;
  trainingMaxId?: string | null;   // explicit TM record reference
  copiedFrom?: { kind: 'legacy'|'template'|'copy'|'import'|'new'; sourceId?: string|null } | null;
}

type SetShape = 'reps' | 'time' | 'distance';
type SetClass = 'working'|'warmup'|'top'|'backoff'|'drop'|'restPause'|'myoRep'|'cluster'|'amrap'|'failure';
type ProgressionRole = 'anchor' | 'support' | 'volumeOnly' | 'notEligible';

interface PrescriptionSet {
  setId: string;                   // pxs_…
  order: number;                   // contiguous 0..n-1
  class: SetClass;
  shape: SetShape;
  load: LoadTarget;                // required; never guessed
  reps?: RepTarget | null;         // required iff shape==='reps'; otherwise absent
  durationSec?: number | null;     // required iff shape==='time'; integer 1..86400
  distanceM?: number | null;       // required iff shape==='distance'; >0..100000
  restSec?: number | null;         // 0..900; null inherits; 0 = no timer
  tempo?: string | null;           // ^\d-\d-\d$
  effort?: EffortTarget | null;
  progressionEligible?: boolean;   // explicit override of class role default
  progressionRole?: ProgressionRole;
  segments?: SetSegment[];         // required for drop/restPause/myoRep/cluster; 1..12
  structureOptions?: {
    dropMode?: 'percentOfParent'|'absolute'|'ladderStep';
    restPauseSeconds?: number | null;  // 0..600
    myoMiniSetTarget?: number | null;  // integer 1..50
    clusterRestSec?: number | null;    // 0..600
    clusterRepsPerSegment?: number[] | null; // 1..12 integers 1..50
  } | null;
  progression?: ProgressionPolicy | null; // explicit per-set policy override
  note?: string | null;            // <=140 sanitized
}

interface SetSegment {
  segmentId: string;               // pxg_…
  order: number;                   // contiguous
  kind: 'drop' | 'miniSet' | 'clusterPiece';
  load?: LoadTarget | null;
  reps?: RepTarget | null;         // required if parent shape reps
  durationSec?: number | null;     // required if parent shape time
  distanceM?: number | null;       // required if parent shape distance
  restBeforeSec?: number | null;   // 0..600
  note?: string | null;
}

type RepTarget =
  | { kind: 'fixed'; reps: number }                       // integer 1..100
  | { kind: 'range'; min: number; max: number }           // ints 1..100, min < max
  | { kind: 'amrap'; min: number; cap?: number | null }   // min 1..100, cap 1..100 >= min
  | { kind: 'legacy'; text: string };                     // imported unparseable prose, <=24; no automatic progression
```

Validation normalizes equal-range to fixed, sorts none, rejects reversed/over-bound targets, and never coerces unparseable prose into a number. `legacy` reps are display-only and evaluate as `insufficient-evidence` unless an authored adapter supplies a canonical target.

**Structure vs method:** `ExerciseBlock`/`PrescriptionSet`/`SetSegment` and `class`/`load` references define the **set structure** (what is performed). `ProgressionPolicy` defines the **method** (how anchors advance). A top-set + back-off structure is authored with `class:'top'`/`backoff` and `percentOfSet`/`relativeToSet` load targets; it can inherit `double` (or any method) as easily as the convenience `top-set-backoff` preset. Back-offs are `support` by default and dependent percentage loads re-resolve from the next/held anchor target; a method never rewrites structure or accounting eligibility.

### B.1 Load targets

```ts
type LoadTarget =
  | { kind: 'absolute'; kg: number }                                  // >0..1500
  | { kind: 'unspecified' }                                           // no prescribed load; prompt/choose; never guessed
  | { kind: 'trainingMaxPercent'; percent: number; trainingMaxId?: string | null } // 1..150, 2 decimals
  | { kind: 'oneRmPercent'; percent: number }                         // explicit 1RM reference required; never auto e1RM
  | { kind: 'percentOfSet'; refSetId: string; percent: number }       // ref earlier set in same block; 1..200
  | { kind: 'relativeToSet'; refSetId: string; offsetKg?: number; offsetPercent?: number } // one offset only; ref earlier
  | { kind: 'bodyweight' }                                            // no external load
  | { kind: 'addedLoad'; kg: number }                                 // weighted calisthenics; 0..500
  | { kind: 'assisted'; assistKg?: number; band?: 'L'|'M'|'H' }       // exactly one of assistKg/band; assist 0..500
  | { kind: 'banded'; band?: 'L'|'M'|'H'; resistanceKg?: number }     // optional explicit band resistance
  | { kind: 'previous'; fallback?: 'unspecified' | 'bodyweight' };    // explicit previous/fallback only
```

References (`percentOfSet`, `relativeToSet`) must point to an earlier set in the same block. Forward references and cycles are validation errors. Resolution occurs in set order; unresolved references yield `needs-input` (never a fabricated load). Band weights resolve from the active equipment profile (defaults L=10, M=20, H=30 kg).

### B.2 Effort, policy and deload shapes

```ts
interface EffortTarget { rirMin: number; rirMax: number; } // RIR 0..4 half-steps, min<=max; RPE derived 10-RIR

interface ProgressionPolicy {
  preset: 'manual'|'linear'|'rep'|'double'|'triple'|'autoregulated'|'percentage'|'training-max'
        | 'top-set-backoff'|'volume-accumulation'|'time'|'distance'|'bodyweight'|'weighted-calisthenics'|'assisted';
  label?: string;                        // <=60
  anchorScope?: 'default'|'all-working';
  repRule?: { extraReps?: number; maxExtra?: number }; // 0..10
  loadRule?: { stepKg?: number; stepPercent?: number; mode?: 'equipment'|'trainingMaxCycle' };
  volumeRule?: { mode?: 'none'|'addSet'; everyNSuccesses?: number; maxSets?: number; baseSets?: number }; // 1..20; baseSets 1..maxSets
  effortRule?: { advanceOnEasy?: boolean; holdOnHard?: boolean; target?: EffortTarget | null };
  guards?: {
    respectRecoveryCaution?: boolean;         // default true
    excludeTechniqueSets?: boolean;          // default true
    requireFinishedSession?: boolean;        // default true
    requireCompletePrescription?: boolean;   // default true
    allowLegacySetup?: boolean;              // default false
    allowLegacyEnvironment?: boolean;        // default false
    allowLegacyTarget?: boolean;             // default false
    stepGuard?: 'legacy-ratio'|'absolute'|'total-load-ratio'|'none';
    onSubstitution?: 'incomparable'|'transferByPolicy'; // only incomparable in 0.41
  };
  useGoalBuffer?: boolean;               // default true for double only
  maxReps?: number;                      // bodyweight/rep ceiling 1..100, default 20 for bodyweight
  atEquipmentCap?: 'hold'|'repProgression'; // default hold; repProgression explicit opt-in
}

interface DeloadRule {
  volumeReduce: 'none'|'halve'|'percent'; // default halve
  volumePercent?: number;                 // 1..80 when percent
  loadReduce: 'none'|'percent';           // default none (legacy compatible)
  loadPercent?: number;                   // 1..50 when percent
  effortCapRir?: number | null;           // 0..4 minimum RIR target; null = none
  durationWeeks?: number;                 // 1..4 default 1
  cadenceWeeks?: number | null;           // optional planned cadence 2..12
  autoApply: false;                       // always false; preview/apply only
}
```

Unknown policy keys and irrelevant method fields are dropped with a report; invalid candidate policies are skipped during inheritance. Custom policies are normalized inline; there is no separate mutable policy registry. Built-in preset defaults live in code with a policy version and regression fixtures.

## C. Training-max records

```ts
interface TrainingMaxRecord {
  trainingMaxId: string;       // tm_…
  exerciseId: string;
  setupId: string | null;      // canonical setup id or legacy null (exact match only)
  equipmentProfileId: string | null; // exact profile or environment-neutral null
  programId: string | null;    // program-scoped record or global null
  valueKg: number;             // >0..1500, 2 decimals
  effectiveDate: string;       // YYYY-MM-DD valid calendar date
  source: 'manual'|'tested'|'estimated'|'programIncrement'|'import';
  note?: string;               // <=140 sanitized
  createdAt: string;           // ISO timestamp
  supersedes?: string | null;  // prior trainingMaxId in same scope, if any
}
```

Active selection is exact on exercise/setup/environment and deterministic by `effectiveDate` then `createdAt` then `trainingMaxId` (rules in `07` §B). Editing appends a new record; it never rewrites old records or completed snapshots. A missing TM yields `needs-training-max`; no fallback to e1RM or a first-ever set. Bounds: <=2,000 records total, <=200 per exercise.

## D. Session and history storage (schema v24 proposal, dormant)

```ts
interface WeekV24 {
  // existing week fields remain; legacy weeks keep `lifts`/`liftMeta` untouched
  sessions?: Record<string, SessionRun>;             // key = sessionOccurrenceId; ordered blocks per session
  sessionSnapshots?: Record<string, SessionPrescriptionSnapshot>; // key = sessionOccurrenceId
  sessionOverrides?: Record<string, RecommendationOverride[]>;   // key = sessionOccurrenceId
  sessionContexts?: Record<string, SessionContext>;               // key = sessionOccurrenceId
  // no day-keyed snapshot/override maps
}

interface SessionRun {
  sessionOccurrenceId: string;   // ses_…, immutable owner
  scheduledOccurrenceId?: string | null; // occ_… planned slot if any
  dayKey: DayKey;                // planned weekday slot; not identity
  sessionDate: string;           // actual local YYYY-MM-DD (may be backdated or moved)
  status: 'in_progress'|'finished'|'discarded';
  startedAt: string;             // ISO timestamp; deterministic tie-break
  finishedAt?: string | null;
  programId?: string | null;
  activationId?: string | null;
  equipmentProfileId?: string | null;
  setupId?: string | null;
  blocks: SessionBlockRun[];     // canonical ordered blocks for this actual session
  repeatedFromSessionId?: string | null;
}

interface SessionContext {
  sessionOccurrenceId?: string; // present when stored in a session map (also embedded for standalone export)
  reducedTraining?: boolean;
  reason?: 'illness'|'travel'|'fatigue'|'other';
  note?: string;                // <=140 sanitized, self-declared optional; never medical inference
  deload?: boolean;             // session used the deload prescription
  adapted?: boolean;
  createdAt: string;
}

interface SessionBlockRun {
  blockId: string;              // template blockId or new ad_hoc blockId
  exerciseId: string;
  exerciseName: string;
  source: 'planned'|'ad_hoc'|'substituted';
  replacesExerciseId?: string | null;
  groupId?: string | null;
  groupKind?: string | null;
  sets: PerformedSetV24[];
}

interface PerformedSetV24 {
  performedSetId: string;       // pfs_…
  setId?: string | null;        // prescribed setId link
  order: number;
  class: SetClass;              // resolved class at logging
  shape: SetShape;
  completed: boolean;           // existing `c` normalized; legacy flags preserved
  reps?: number | null;
  loadKg?: number | null;       // canonical external load (weighted/added); null for BW/assisted
  assistKg?: number | null;
  band?: 'L'|'M'|'H'|null;
  durationSec?: number | null;
  distanceM?: number | null;
  rir?: number | null;          // raw entered values preserved; invalid values stay raw for truthful display
  rpe?: number | null;
  failure?: boolean;
  restSec?: number | null;
  tempo?: string | null;
  notes?: string | null;
  setupId?: string | null;
  equipmentProfileId?: string | null;
  calc?: any;                   // existing frozen calculation snapshot/cohort
  calcVersion?: number;
  sides?: { left?: any; right?: any } | null;
  prescribed?: {
    load?: LoadTarget; appliedLoadKg?: number | null; requestedLoadKg?: number | null;
    reps?: RepTarget; durationSec?: number | null; distanceM?: number | null;
    effort?: EffortTarget | null; restSec?: number | null; tempo?: string | null;
    class?: SetClass;
  } | null;
  segments?: PerformedSetSegment[];
  progressionEligible?: boolean;
  origin?: 'swap'|'ad_hoc'|'manual'|null;
  repeatedFromPerformedSetId?: string | null;
}

interface PerformedSetSegment {
  performedSegmentId: string;   // pms_…
  segmentId?: string | null;    // prescribed segment link
  order: number;
  kind: 'drop'|'miniSet'|'clusterPiece';
  completed: boolean;
  reps?: number | null;
  loadKg?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
  restSec?: number | null;
  rir?: number | null;
  rpe?: number | null;
  failure?: boolean;
}

interface SessionPrescriptionSnapshot {
  version: 1;
  sessionOccurrenceId: string;      // authoritative key; copied into snapshot
  scheduledOccurrenceId: string | null;
  programId: string | null;
  activationId: string | null;
  programRevision?: string | null;
  sessionDate: string;              // YYYY-MM-DD actual date
  capturedAt: string;               // ISO timestamp, injected
  unit: 'kg'|'lbs';
  equipmentProfileId: string | null;
  setupId: string | null;
  blocks: SnapshotBlock[];          // resolved targets, frozen IDs, policy, rounding and warnings
  trainingMaxIds: string[];         // records actually used
  warnings: string[];
  resolutionSource: 'canonical'|'legacy-adapter';
  deloadApplied: boolean;
}

interface SnapshotBlock {
  blockId: string; exerciseId: string; exerciseName: string;
  groupId?: string | null; groupKind?: string | null;
  policy: { preset: string; source: string; sourceLabel: string; summary: string };
  sets: SnapshotSet[];
  warnings: string[];
}

interface SnapshotSet {
  setId: string; order: number; class: SetClass; shape: SetShape;
  progressionRole: ProgressionRole;
  requested: {
    load: LoadTarget; reps?: RepTarget | null; durationSec?: number | null; distanceM?: number | null;
    effort?: EffortTarget | null; restSec?: number | null; tempo?: string | null;
    segments?: Array<{ segmentId: string; order: number; kind: string; load?: LoadTarget | null; reps?: RepTarget | null; durationSec?: number | null; distanceM?: number | null; restBeforeSec?: number | null }>;
  };
  resolved: {
    status: 'resolved'|'needs-training-max'|'needs-input'|'unsupported-reps'|'reference-unresolved';
    loadMode: 'weighted'|'bodyweight'|'assisted'|'banded'|'addedLoad';
    loadKg?: number | null; externalLoadKg?: number | null; assistKg?: number | null;
    band?: string | null; reps?: number | null; durationSec?: number | null; distanceM?: number | null;
    effort?: EffortTarget | null; effortSource?: string | null; restSec?: number | null;
    tempo?: string | null; note?: string | null;
  };
  requestedLoadKg?: number | null;
  appliedLoadKg?: number | null;
  rounding?: { requestedKg: number; appliedKg: number; requestedDisplay: number; appliedDisplay: number; rule: string; tiedLower?: boolean } | null;
  trainingMaxId?: string | null;
  referenceSetId?: string | null;
  warnings: string[];
}
```

**Immutability and authority:** the snapshot is captured before the first completed set and is deep-frozen; later program/TM/equipment edits never mutate it. `performed` rows carry links plus a copy of the expected target for that set. Logging uses `sessionOccurrenceId`; edits to saved workouts change performed values only, never the prescription snapshot. Legacy weeks without snapshots report `legacy-unknown`; no snapshot is invented. `week.sessions[sessionOccurrenceId]` is the canonical new-session store (including its ordered `blocks`); legacy `week.lifts[day]` stays untouched and is read through the adapter only. **Multiple sessions on the same day** each have a distinct `sessionOccurrenceId` and entry in `week.sessions` (or, for one-off/out-of-horizon dates, a distinct week record keyed to the occurrence), so snapshots, overrides, contexts, blocks and summaries never collide and week/day is never a snapshot key. Existing active/completed v23 weeks receive no `sessions` entries; they remain legacy reads. If a second session starts on a day whose old session used legacy `lifts`, the new one is a new `sessionOccurrenceId` in `week.sessions`; the legacy row is not overwritten. Adapters expose a unified ordered day view for old and new sessions.

```ts
interface RecommendationOverride {
  overrideId: string;              // ovr_…
  sessionOccurrenceId: string;     // must match owning session; never inherited by another session/restart
  recommendationId: string;        // deterministic recommendation scope id
  scope: 'session';
  blockId?: string | null;
  setId?: string | null;
  target: { weightKg?: number|null; reps?: number|null; durationSec?: number|null; distanceM?: number|null; sets?: number|null; assistKg?: number|null; band?: 'L'|'M'|'H'|null };
  reason?: string;                 // <=240 sanitized
  original: { action: string; targetSummary: string; policySource: string; recommendationId: string; warnings?: string[] };
  equipmentVerified: boolean;      // computed for the chosen target; never forced true
  createdAt: string;
  expiresAt?: string | null;       // optional ISO; expiry also on finish/discard/restart
}
```

Overrides are **not** a root state array. Session-scoped overrides live in `week.sessionOverrides[sessionOccurrenceId]`; finish/discard/restart clears them for that occurrence. `expiresAt` is checked against injected time/date. "Save as exercise default" and "edit prescription" are separate normal writes to `settings.exercisePrefs`/program plan with confirmation and Undo; they never silently rewrite historical snapshots.

## E. Set contribution matrix (final, normative)

Every new structured set is parsed by the single accounting owner; analytics, recap, muscle credits, records, effort/fatigue and progression all read its result. **Historical legacy rows keep the existing 0.40 accounting byte-for-byte** (including legacy type `D` drop rows counting as one working set and their actual tonnage where existing code did so). New structured segments use the matrix below. No module may sum segments and then also count the parent as an additional set.

| Structure / class | Working-set equivalents | Working volume (tonnage) | Muscle credit units | PR eligible | e1RM eligible | Effort/fatigue reading | Progression anchor default |
|---|---:|---|---:|---|---|---|---|
| Warm-up (`warmup`/`W`) | **0** | 0; optional warm-up tonnage shown separately, never in working volume | 0 | No | No | No for progression; duration still counts in session time | No |
| Ordinary working (`working`) | **1** if complete, both sides complete for independent sides | External weighted actual `loadKg × reps` once using the frozen explicit loading convention (paired per-implement entries count declared implements; combined/single entries are never blindly doubled; legacy `basis:'each'` rows keep their historical formula; added load only; bodyweight/assisted/banded = 0 external tonnage; unknown/ambiguous catalogue entries require an explicit convention rather than zeroing work) | 1 | Yes when shape/bounds allow (weighted reps, hold, carry) | Yes only weighted external/added reps within 1..MAX_E1RM_REPS and eligible declaration | 1 reading if valid; invalid/conflicting neutral | Yes |
| Top (`top`) | **1** if complete | Actual, once | 1 | Yes, same rules as working | Yes same rules | 1 | Yes |
| Back-off (`backoff`) | **1** if complete | Actual, once | 1 | Yes same rules | Yes same rules | 1 | No by default; support unless policy opts into all-working |
| AMRAP (`amrap`) | **1** if complete | Actual reps performed × load once (even over cap) | 1 | Yes within rep bounds | Yes if reps ≤ max bound | 1 | Yes when configured as anchor; over-cap gives no extra automatic load step |
| Failure (`failure`) | **1** if complete | Actual once | 1 | Yes within bounds | Yes within bounds | 1; failure flag hard unless conflicting RIR>1 (then neutral) | Yes if configured |
| Drop chain parent (`drop`) | **1** per parent structure if any segment completed | Sum each completed eligible segment's actual `loadKg × reps` once; never parent load × child reps | 1 | Primary segment only (no combined chain PR) | Primary segment only, normal weighted rep bounds; drop segments excluded | One parent reading; segment readings do not add extra set credits | No (support; primary segment is not anchor by default) |
| Rest-pause parent (`restPause`) | **1** per parent structure if any segment completed | Sum actual completed mini-segment work once | 1 | Primary contiguous segment only | Primary contiguous segment only; never combined reps | One parent reading; counts toward session fatigue | No by default |
| Myo-rep parent (`myoRep`) | **1** per parent structure if any segment completed | Activation + completed mini-sets summed once | 1 | Activation segment only | Activation segment only; mini-sets excluded | One parent reading; counts toward session fatigue | No by default (activation may be configured explicitly later) |
| Cluster parent (`cluster`) | **1** per parent structure if any segment completed | Sum each completed cluster piece once | 1 | Best single contiguous piece only | Best single contiguous piece only; summed cluster reps excluded | One parent reading; intra-set rest recorded | No by default |
| Timed hold / isometric (any class, shape `time`) | **1** if complete | Tonnage 0; actual completed seconds summed once | 1 | Hold record (seconds) | No | 1 reading if valid | Yes for time policy (class rule applies) |
| Distance / carry (any class, shape `distance`) | **1** if complete | Tonnage 0; actual completed metres summed once | 1 | Carry record (metres) | No | 1 reading if valid | Yes for distance policy (class rule applies) |
| Superset/tri-set/giant-set/circuit member | Each member contributes its own row per this matrix; group adds no extra credit | Each set once | Each member once | Yes per member | Yes per member | Per member; group rest does not alter credits | Per member |
| Independent L/R paired set | **1** only when both sides complete; otherwise **0** | Complete both sides summed once; partial sides excluded from working volume but preserved separately as `partialVolumeKg`/`partialTonnage` for display/diagnostics | 0 if partial, else 1 | Only when both complete and equal/eligible; partial none | Only both complete and equal per frozen calculator; partial none | Valid 1 reading | Only when both sides complete |
| Paired/combined L/R set | **1** if complete | Frozen calculator actual (basis/rep-entry aware) once | 1 | Yes same rules | Yes same rules | 1 | Yes |
| Bodyweight / banded / assisted set | **1** if complete | 0 external tonnage (body mass / assistance / band resistance never external tonnage); optional band metric separate | 1 | Holds/carries only; no rep-load PR | No | 1 reading if valid | Yes according to class/method (bodyweight/assisted methods) |
| Adapted / reduced / return-adjusted session | **1** per completed eligible working set-equivalent for history/volume | Actual performed working volume once | 1 | Existing record rules may apply to genuine performed work; no fabricated PRs | Actual eligible set (not progression evidence) | Actual effort recorded | **No** default progression evidence; skipped to last clean comparable session |
| Incomplete set / uncompleted row / partial independent side | **0** | 0 in working totals; partial independent-side work preserved separately (`partialVolumeKg`/`partialTonnage`) | 0 | No | No | Not progression evidence; may show entry as draft only | No |
| Legacy performed rows (no structured ids) | Exact existing 0.40 rules: `isValidWorkingSet`, `setVolume`, `calculateSet`; legacy type `D` remains one working set if existing rule counts it | Exact existing calculation | Existing rules | Existing rules preserved | Existing rules preserved | Unified reader may classify invalid values neutral for new progression; historical stored values unchanged | Legacy technique `D` excluded as anchor; straight sets mapped through adapter |

**Rules:**

- A structure counts **one** working-set equivalent once any segment/primary segment is completed; additional completed segments add volume and segment results but never additional working sets or muscle credits.
- Separated repetitions across drop/rest-pause/myo/cluster segments are never summed into one continuous rep count for a rep record or e1RM; only the declared primary/best contiguous piece is eligible, and only if it independently meets normal bounds.
- A completed structured row with missing/corrupt segment data never fabricates a combined PR/e1RM; its working-set credit is at most 1 and warnings are recorded.
- All new rows store the frozen calculator cohort/model needed for deterministic accounting. Existing legacy rows remain readable without re-stamping. `set-accounting` returns the full eligibility record so PR, e1RM, muscle, fatigue and progression callers cannot diverge.

## F. Invariants, bounds and validation

1. Every entity's id is valid and unique in its collection. Duplicate/invalid ids on import are repaired with a report (new id for later distinct entity) or rejected; references remap only after confirmation. Generators retry collisions and never overwrite.
2. Arrays are ordered arrays; `order` equals index after normalization. Days, blocks, sets and segments preserve declaration order.
3. Shape/target coherence: reps requires `RepTarget`; time requires positive `durationSec`; distance requires positive `distanceM`; other shape fields are absent. `legacy` rep text is display-only.
4. Load targets satisfy bounds in §B.1; percentage refs point only to earlier sets in the same block; cycles/forward refs fail validation. `bodyweight` has no external load; `addedLoad` is external added load; `assisted` requires assistKg or band; `banded` uses band/resistance.
5. Structured classes `drop`, `restPause`, `myoRep`, `cluster` require 1..12 segments with kinds compatible with the class (`drop` => `drop`; `restPause`/`myoRep` => `miniSet`; `cluster` => `clusterPiece`). `warmup` may never be an anchor. `amrap` target kinds must be `fixed`/`range`/`amrap`; AMRAP target min/cap bounded.
6. Effort bounds: `rirMin/rirMax` integers or half-steps 0..4, `rirMin <= rirMax`. RPE target input converts to RIR and must not contradict it.
7. `restSec` is integer `0..900` or null (null inherits; 0 means no timer). Existing runtime rest-timer clamp of 600 seconds is a production behavior; M5 must align it to 900 with tests or keep documented legacy clamp for legacy rows only. (Decision for implementation: align runtime timer to prescribed 900 in M5; preserve legacy values read as stored.)
8. Tempo matches `^\d-\d-\d$` (digits 0..9) or null.
9. Text is capped and sanitized (strip control chars/HTML-like markup at render/import; no scripts/URLs in note fields): exercise name ≤80, notes ≤240, set note ≤140, alternatives ≤6×80, override reason ≤240, context note ≤140.
10. Bounds: blocks/day ≤30, sets/block ≤20, segments/set ≤12, total sets/day ≤200, training max records ≤2,000 total and ≤200/exercise, deload duration 1..4 weeks, cadence 2..12, policy field bounds above. Excess/malformed imported entries are dropped with a structured report; no unbounded growth.
11. Snapshot immutability: once captured for a `sessionOccurrenceId`, the snapshot object is frozen/deep-cloned and never modified by program, training-max or equipment edits. All references to snapshot/override/context use `sessionOccurrenceId`; week/day is never a snapshot key. Snapshot validation rejects duplicate blockIds and duplicate setIds across blocks; stored lookup rejects a snapshot whose embedded `sessionOccurrenceId` does not match its key.
12. Overrides expire with their `sessionOccurrenceId`/finish/discard/restart and never alter policy, TM or history. Original recommendation and warnings are retained. An override requires exact canonical `sessionOccurrenceId` binding and `scope:'session'`, validated existing non-warm-up target identities and field/mode compatibility.
12a. Performed anchor/support evidence must match prescribed canonical role/class, shape/measurement fields, load mode/fields, convention/equipment identity and bounded independent sides/segments. Occurrence `complete:true` cannot override contradictory required-anchor evidence; foreign-block/support/warm-up incompleteness does not contaminate anchor scope.
13. Training-max selection follows exact exercise/setup/environment/program scope and effective date; explicit set/block `trainingMaxId` resolves only an exact-scope, effective record and never falls back to another record when stale/mismatched; missing TM is an unresolved state.
14. Legacy rows are read-only: migration creates no snapshots or rewritten fields for old weeks. New sessions only write canonical `blocks` + snapshot + performed ids. Legacy mirrors are derived for exports, not persisted.
15. Schema additions are validated at import/merge/restore; a critical invalid plan/snapshot is reported and not silently adopted; legacy fallback remains intact if a new plan is rejected.
16. All pure modules accept injected dates/ids/equipment and return new objects; deterministic outputs on fixed inputs.

## G. Example canonical JSON (synthetic)

```json
{
  "version": 2,
  "progression": { "preset": "top-set-backoff", "guards": { "stepGuard": "absolute" } },
  "deloadRule": { "volumeReduce": "halve", "loadReduce": "none", "autoApply": false },
  "days": {
    "mon": [
      {
        "blockId": "pxb_demo_01",
        "exerciseId": "barbell_bench_press",
        "exerciseName": "Barbell Bench Press",
        "sets": [
          {
            "setId": "pxs_demo_top", "order": 0, "class": "top", "shape": "reps",
            "load": { "kind": "trainingMaxPercent", "percent": 87.5 },
            "reps": { "kind": "fixed", "reps": 5 }, "restSec": 180, "tempo": "2-1-2",
            "effort": { "rirMin": 1, "rirMax": 2 }, "progressionRole": "anchor"
          },
          {
            "setId": "pxs_demo_bo1", "order": 1, "class": "backoff", "shape": "reps",
            "load": { "kind": "percentOfSet", "refSetId": "pxs_demo_top", "percent": 85 },
            "reps": { "kind": "fixed", "reps": 5 }, "restSec": 150, "progressionRole": "support"
          }
        ]
      },
      {
        "blockId": "pxb_demo_02",
        "exerciseId": "barbell_bench_press",
        "exerciseName": "Barbell Bench Press",
        "sets": [
          {
            "setId": "pxs_demo_pause", "order": 0, "class": "restPause", "shape": "reps",
            "load": { "kind": "absolute", "kg": 82.5 }, "reps": { "kind": "fixed", "reps": 8 },
            "progressionRole": "support",
            "segments": [
              { "segmentId": "pxg_demo_01", "order": 0, "kind": "miniSet", "reps": { "kind": "fixed", "reps": 8 }, "restBeforeSec": 15 },
              { "segmentId": "pxg_demo_02", "order": 1, "kind": "miniSet", "reps": { "kind": "amrap", "min": 2, "cap": 6 }, "restBeforeSec": 15 }
            ]
          }
        ]
      }
    ]
  }
}
```

## H. Legacy compatibility examples

- Legacy target `{sets:4, reps:'5', restSec:120, tempo:'3-1-2', targetRirMin:1, targetRirMax:2}` with no starting weight expands to four `working` sets with `load:{kind:'unspecified'}` and copies rest/tempo/effort. Four sets with starting weight 100 kg use `absolute 100`. A legacy deload week is resolved by the adapter using `max(min(2, sets), round(sets/2))` (4→2, 3→2, 2→2, 1→1); the result is recorded as `deloadApplied` and never double-halved.
- Legacy `type:'W'` maps to `warmup`; `type:'D'` maps to legacy technique accounting (preserved historical volume/working-set rules, excluded from anchors); `type:'F'` maps to `amrap` with parsed/legacy target; legacy J&T/Shed targets map through their existing authored model outputs, with unsupported structured roles left as legacy display/insufficient-evidence until the authored adapter is completed.
- Legacy inline descriptions `"Bench Press (4×5)"` and `"Push-Ups 4×max"` parse via the read adapter; unparseable prose becomes `{kind:'legacy', text}` and never invents reps.
- Legacy deload `weeklyVolModifiers` phase metadata remains readable; new structured plan edits create v2 plan data transactionally without rewriting archived weeks.
