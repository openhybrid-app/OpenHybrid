// @ts-check
// =============================================================================
// M2 SYNTHETIC AUTHORING EXAMPLES
// (docs/design/advanced-programming-0.41/m2/src/examples.js)
//
// Deterministic, fictional plans used by the isolated M2 preview/tests. No
// production data, credentials, personal records or athlete measurements.
// =============================================================================
import { DAY_KEYS } from '../../m1/src/prescription/model.js';
import { createDeterministicIdFactory, createTemplateBlock } from './set-plan-authoring.js';

/**
 * Explicit synthetic loading conventions mirroring corrected production
 * 0.40.1 catalogue defaults (no zeroing of legitimate weighted entries and no
 * blind doubling): paired dumbbells entered per implement count both
 * implements; a single implement is combined; ambiguous entries require an
 * explicit athlete convention in production rather than guessing. Fixtures
 * declare the convention they exercise so accounting stays deterministic.
 */
export const SYNTHETIC_LOAD_CONVENTIONS = Object.freeze({
  barbellCombined: Object.freeze({
    loadClass: 'external-load', loadMode: 'weighted', laterality: 'bilateral', sideStructure: 'paired',
    implementsMovedPerRep: 1, weightEntry: 'combined', repEntry: 'standard', e1rmPolicy: 'external',
  }),
  dumbbellPair: Object.freeze({
    loadClass: 'external-load', loadMode: 'weighted', laterality: 'bilateral', sideStructure: 'paired',
    implementsMovedPerRep: 2, weightEntry: 'per-implement', repEntry: 'standard', e1rmPolicy: 'external',
  }),
  dumbbellUnilateralPair: Object.freeze({
    loadClass: 'external-load', loadMode: 'weighted', laterality: 'unilateral', sideStructure: 'paired',
    sideLogging: 'independent', implementsMovedPerRep: 2, weightEntry: 'per-implement',
    repEntry: 'per-side', sideUnit: 'leg', e1rmPolicy: 'per-side-external',
  }),
  bodyweight: Object.freeze({
    loadClass: 'weighted-bodyweight', loadMode: 'weighted', laterality: 'bilateral', sideStructure: 'paired',
    implementsMovedPerRep: 0, weightEntry: 'combined', repEntry: 'standard',
    optionalAddedResistance: true, supportsAssistance: true, e1rmPolicy: 'suppress',
  }),
  weightedBodyweight: Object.freeze({
    loadClass: 'weighted-bodyweight', loadMode: 'weighted', laterality: 'bilateral', sideStructure: 'paired',
    implementsMovedPerRep: 0, weightEntry: 'combined', repEntry: 'standard',
    optionalAddedResistance: true, supportsAssistance: false, e1rmPolicy: 'suppress',
  }),
  assistedBodyweight: Object.freeze({
    loadClass: 'assisted-bodyweight', loadMode: 'assisted', laterality: 'bilateral', sideStructure: 'paired',
    implementsMovedPerRep: 0, weightEntry: 'combined', repEntry: 'standard',
    optionalAddedResistance: false, supportsAssistance: true, e1rmPolicy: 'suppress',
  }),
});

export const SYNTHETIC_EQUIPMENT = Object.freeze({
  unit: 'kg',
  stepKg: 2.5,
  plateSetup: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} },
  stepGuard: 'absolute',
});

export const DUMBBELL_EQUIPMENT = Object.freeze({
  unit: 'kg',
  stepKg: 2.5,
  ladder: [8, 10, 12, 15, 16, 18, 20, 22.5, 25, 27.5, 30],
  stepGuard: 'absolute',
});

export const SYNTHETIC_TMS = Object.freeze([
  Object.freeze({
    trainingMaxId: 'tm_0_bench120', exerciseId: 'barbell_bench_press', setupId: null,
    equipmentProfileId: 'gym_a', programId: null, valueKg: 120,
    effectiveDate: '2026-12-01', source: 'manual', createdAt: '2026-12-01T08:00:00.000Z',
  }),
]);

const EMPTY_DAYS = () => Object.fromEntries(DAY_KEYS.map((day) => [day, []]));

function progression(preset = 'double') {
  return {
    preset,
    ...(preset === 'double' ? { useGoalBuffer: false } : {}),
    guards: { stepGuard: 'absolute' },
  };
}

function addBlock(plan, day, seed, index, blockOptions, used) {
  const factory = createDeterministicIdFactory(`${seed}b${index}`);
  const built = createTemplateBlock({ ...blockOptions, usedIds: used, idFactory: factory, timestamp: 0 });
  if (!built.ok) throw new Error(`M2 example template failed: ${JSON.stringify(built.errors?.[0] || {})}`);
  plan.days[day].push(built.block);
  return built.block;
}

/**
 * @param {'bench-top-backoff'|'squat-double'|'percentage-block'|'dumbbell-drop-chain'|'lateral-rest-pause'|'pullup-modes'|'unilateral-lunge'|'timed-carry'|'repeated-bench'|'skill-targets'|'structure-lab'} id
 */
export function buildM2Example(id) {
  const days = EMPTY_DAYS();
  const plan = {
    version: 2,
    days,
    progression: progression('double'),
    deloadRule: { volumeReduce: 'halve', loadReduce: 'none', durationWeeks: 1, autoApply: false },
  };
  const used = new Set();
  const loadConventions = {};
  let programId = `prog_m2_${String(id).replace(/[^a-z0-9]/g, '_')}`;
  let name = 'Synthetic M2 Plan';
  let totalWeeks = 4;
  let weekKey = '1';
  let dayKey = 'mon';
  let sessionDate = '2026-12-20';
  let equipment = /** @type {any} */ (SYNTHETIC_EQUIPMENT);
  let trainingMaxes = /** @type {any[]} */ ([]);
  let structure = '';
  let methodLabel = 'Double progression';
  let summary = '';
  let focus = '';
  const tags = [];
  const setupContext = { programId, equipmentProfileId: 'gym_a', setupId: null };

  if (id === 'bench-top-backoff') {
    name = 'Bench Base · Top Set + Back-offs';
    structure = 'Top set + 3 back-offs';
    summary = '105 kg × 5 top set followed by three 85% (90 kg rounded) support back-offs.';
    focus = 'Top-set structure authored independently from Double progression.';
    tags.push('Top set', 'Back-offs', 'Plate rounding');
    plan.progression = progression('double');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'top-backoff', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
      parameters: { topLoadKg: 105, reps: 5, backoffCount: 3, backoffPercent: 85, topRestSec: 180, backoffRestSec: 150, tempo: '2-1-2' },
      notes: 'Top set is the anchor. Back-offs stay support and recalculate from the next or held top target.',
    }, used);
    loadConventions.barbell_bench_press = SYNTHETIC_LOAD_CONVENTIONS.barbellCombined;
  } else if (id === 'squat-double') {
    name = 'Squat Build · Double Progression';
    structure = '3 working sets · 3–5 reps';
    summary = 'Back Squat 120 kg × 3–5 reps across three working sets.';
    focus = 'Build reps inside the range before adding one equipment-feasible step.';
    tags.push('Rep range', 'Double progression');
    plan.progression = progression('double');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'double-range', exerciseId: 'barbell_squat', exerciseName: 'Barbell Back Squat',
      parameters: { loadKg: 120, reps: { kind: 'range', min: 3, max: 5 }, setCount: 3, restSec: 180, effort: { rirMin: 1, rirMax: 2 } },
    }, used);
    loadConventions.barbell_squat = SYNTHETIC_LOAD_CONVENTIONS.barbellCombined;
  } else if (id === 'percentage-block') {
    name = 'Percentage Strength Block';
    structure = 'Top set 87.5% TM + 3 × 85% back-offs';
    methodLabel = 'Percentage / Training max';
    summary = 'Bench Press loads resolve from a dated 120 kg training max (87.5% → 105 kg).';
    focus = 'Personal TM values are never included in shared plan JSON.';
    tags.push('Training max', 'Percentage', 'Back-offs');
    plan.progression = progression('percentage');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'top-backoff', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
      parameters: {
        topLoadKind: 'trainingMaxPercent', topPercent: 87.5, topLoadKg: 105, reps: 5,
        backoffCount: 3, backoffPercent: 85, topRestSec: 180, backoffRestSec: 150,
      },
      notes: 'Resolve loads from the active dated training max for the session date.',
    }, used);
    loadConventions.barbell_bench_press = SYNTHETIC_LOAD_CONVENTIONS.barbellCombined;
    trainingMaxes = [...SYNTHETIC_TMS];
  } else if (id === 'dumbbell-drop-chain') {
    name = 'Dumbbell Drop-Set Session';
    structure = 'Drop chain · 3 segments';
    equipment = DUMBBELL_EQUIPMENT;
    summary = 'Dumbbell Bench Press drop chain at 30 kg → 22.5 kg → 15 kg.';
    focus = 'One parent set-equivalent; each completed segment adds actual volume once, never a combined PR/e1RM.';
    tags.push('Drop chain', 'Segments', 'One set-equivalent');
    plan.progression = progression('double');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'drop-chain', exerciseId: 'dumbbell_bench_press', exerciseName: 'Dumbbell Bench Press',
      parameters: { loadKg: 30, segmentLoads: [30, 22.5, 15], reps: 12, dropRestSec: 10 },
      notes: 'Drop chain counts as one working set-equivalent; segments log inside the parent set.',
    }, used);
    loadConventions.dumbbell_bench_press = SYNTHETIC_LOAD_CONVENTIONS.dumbbellPair;
  } else if (id === 'lateral-rest-pause') {
    name = 'Lateral Raise Rest-Pause';
    structure = 'Rest-pause · 3 mini-sets';
    equipment = DUMBBELL_EQUIPMENT;
    summary = 'Lateral raises at 12 kg: 8 reps, rest 15 s, build paused mini-sets.';
    focus = 'Mini-sets stay inside one parent set and never become anchor evidence by default.';
    tags.push('Rest-pause', 'Mini-sets', 'Support');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'rest-pause', exerciseId: 'dumbbell_lateral_raise', exerciseName: 'Dumbbell Lateral Raise',
      parameters: { loadKg: 12, activationReps: 8, miniReps: { kind: 'fixed', reps: 4 }, finalReps: { kind: 'amrap', min: 2, cap: 6 }, restPauseSec: 15 },
      notes: 'Control tempo; stop if quality drops.',
    }, used);
    loadConventions.dumbbell_lateral_raise = SYNTHETIC_LOAD_CONVENTIONS.dumbbellPair;
  } else if (id === 'pullup-modes') {
    name = 'Pull-up Modes';
    structure = 'Bodyweight + assisted straight sets';
    summary = 'Bodyweight pull-ups 3 × 6–10 reps, then assisted pull-ups at 20 kg assistance.';
    focus = 'No external tonnage or e1RM for bodyweight/assisted targets.';
    tags.push('Bodyweight', 'Assisted', 'Pull-ups');
    equipment = { ...DUMBBELL_EQUIPMENT, ladder: [0, 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5] };
    addBlock(plan, 'mon', id, 0, {
      templateId: 'bodyweight-pullup', exerciseId: 'pull_up', exerciseName: 'Pull-Up',
      parameters: { setCount: 3, reps: { kind: 'range', min: 6, max: 10 }, restSec: 120 },
    }, used);
    addBlock(plan, 'mon', id, 1, {
      templateId: 'assisted-pullup', exerciseId: 'assisted_pull_up', exerciseName: 'Assisted Pull-Up',
      parameters: { setCount: 3, assistKg: 20, reps: 8, restSec: 120 },
      notes: 'Reduce assistance as a feasible equipment step before adding reps.',
    }, used);
    loadConventions.pull_up = SYNTHETIC_LOAD_CONVENTIONS.bodyweight;
    loadConventions.assisted_pull_up = SYNTHETIC_LOAD_CONVENTIONS.assistedBodyweight;
  } else if (id === 'unilateral-lunge') {
    name = 'Unilateral Split Squat';
    structure = '3 working sets · each side';
    equipment = DUMBBELL_EQUIPMENT;
    summary = 'Dumbbell split squats 10 kg each hand, 8–10 reps per side.';
    focus = 'Independent left/right sides must both complete; weaker side governs progression.';
    tags.push('Unilateral', 'Independent sides', 'Dumbbells');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'unilateral', exerciseId: 'dumbbell_split_squat', exerciseName: 'Dumbbell Split Squat',
      parameters: { loadKg: 10, reps: { kind: 'range', min: 8, max: 10 }, setCount: 3, restSec: 90, tempo: '3-1-1' },
      notes: 'Perform all reps on one side, then the other; both sides are required evidence.',
    }, used);
    loadConventions.dumbbell_split_squat = SYNTHETIC_LOAD_CONVENTIONS.dumbbellUnilateralPair;
  } else if (id === 'timed-carry') {
    name = 'Timed Holds & Loaded Carries';
    structure = 'Timed hold + distance carry';
    equipment = DUMBBELL_EQUIPMENT;
    summary = '45-second plank hold followed by a 40 metre loaded carry.';
    focus = 'Time and distance targets expand as their own measurement shapes.';
    tags.push('Timed', 'Distance', 'Loaded carry');
    plan.progression = progression('double');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'timed-hold', exerciseId: 'plank', exerciseName: 'Front Plank Hold',
      parameters: { durationSec: 45, restSec: 60 },
    }, used);
    addBlock(plan, 'mon', id, 1, {
      templateId: 'loaded-carry', exerciseId: 'farmer_carry', exerciseName: 'Farmer Carry',
      parameters: { distanceM: 40, loadKg: 20, restSec: 90, tempo: '1-0-1' },
      notes: 'Carry in a controlled posture for the prescribed distance.',
    }, used);
    loadConventions.plank = SYNTHETIC_LOAD_CONVENTIONS.bodyweight;
    loadConventions.farmer_carry = SYNTHETIC_LOAD_CONVENTIONS.dumbbellPair;
  } else if (id === 'repeated-bench') {
    name = 'Repeated Bench Press Blocks';
    structure = 'Two ordered Bench Press blocks';
    summary = 'Block 1 top set + back-offs, then Block 2 technique-volume working sets.';
    focus = 'Repeated blocks keep distinct blockId/setId identities and never merge by name.';
    tags.push('Repeated blocks', 'Block identity', 'Top set');
    plan.progression = progression('double');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'top-backoff', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
      parameters: { topLoadKg: 105, reps: 5, backoffCount: 2, backoffPercent: 85, topRestSec: 180, backoffRestSec: 150 },
      notes: 'Primary strength block.',
    }, used);
    addBlock(plan, 'mon', id, 1, {
      templateId: 'straight', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
      parameters: { loadKg: 80, reps: 8, setCount: 2, restSec: 120, note: 'Second Bench Press block' },
      notes: 'Secondary technique block with its own identities.',
    }, used);
    loadConventions.barbell_bench_press = SYNTHETIC_LOAD_CONVENTIONS.barbellCombined;
  } else if (id === 'skill-targets') {
    name = 'Targets & Warm-ups';
    structure = 'Warm-ups, AMRAP and failure targets';
    summary = 'Bench Press warm-ups + work sets, overhead press AMRAP, and failure dip target.';
    focus = 'Warm-ups never count as anchors or volume; AMRAP/failure remain explicit classes.';
    tags.push('Warm-up', 'AMRAP', 'Failure');
    plan.progression = progression('double');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'warmup-straight', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
      parameters: { warmupCount: 2, warmupReps: 10, warmupLoadKg: 40, setCount: 3, loadKg: 105, reps: 5, restSec: 150 },
    }, used);
    loadConventions.barbell_bench_press = SYNTHETIC_LOAD_CONVENTIONS.barbellCombined;
    addBlock(plan, 'mon', id, 1, {
      templateId: 'amrap', exerciseId: 'overhead_press', exerciseName: 'Standing Overhead Press',
      parameters: { loadKg: 50, min: 5, cap: 10, restSec: 150 },
    }, used);
    loadConventions.overhead_press = SYNTHETIC_LOAD_CONVENTIONS.barbellCombined;
    addBlock(plan, 'mon', id, 2, {
      templateId: 'failure', exerciseId: 'weighted_dip', exerciseName: 'Weighted Dip',
      parameters: { loadKg: 20, reps: 6, restSec: 180 },
      notes: 'Failure target; recorded effort drives guard decisions.',
    }, used);
    loadConventions.weighted_dip = SYNTHETIC_LOAD_CONVENTIONS.weightedBodyweight;
  } else if (id === 'structure-lab') {
    name = 'Structure Lab · Myo-reps + Cluster';
    structure = 'Myo-reps + cluster structures';
    equipment = DUMBBELL_EQUIPMENT;
    summary = 'Dumbbell curls with myo-rep mini-sets and weighted pull-ups in cluster pieces.';
    focus = 'Both are support structures: one parent set-equivalent, segment volume counted once.';
    tags.push('Myo-reps', 'Cluster', 'Support structures');
    addBlock(plan, 'mon', id, 0, {
      templateId: 'myo-reps', exerciseId: 'dumbbell_curl', exerciseName: 'Dumbbell Curl',
      parameters: { loadKg: 20, activationReps: 8, miniReps: { kind: 'amrap', min: 2, cap: 6 }, myoRestSec: 15 },
    }, used);
    loadConventions.dumbbell_curl = SYNTHETIC_LOAD_CONVENTIONS.dumbbellPair;
    addBlock(plan, 'mon', id, 1, {
      templateId: 'cluster', exerciseId: 'weighted_pull_up', exerciseName: 'Weighted Pull-Up',
      parameters: { loadKg: 10, clusterCount: 3, segmentReps: 3, clusterRestSec: 15 },
    }, used);
    loadConventions.weighted_pull_up = SYNTHETIC_LOAD_CONVENTIONS.weightedBodyweight;
  } else {
    throw new Error(`Unknown M2 example: ${String(id)}`);
  }

  const program = {
    id: programId,
    name,
    totalWeeks,
    tagline: 'Synthetic M2 authoring example',
    description: 'Fictional data for the isolated Advanced Set Programming preview only.',
    prescriptionPlan: plan,
  };
  const context = { ...setupContext, programId };
  return {
    id,
    title: name,
    structure,
    summary,
    focus,
    methodLabel,
    tags: [...tags],
    syntheticOnly: true,
    weekKey,
    dayKey,
    sessionDate,
    program,
    plan,
    equipment,
    trainingMaxes: [...trainingMaxes],
    loadConventions,
    context,
  };
}

export const M2_EXAMPLES = Object.freeze([
  {
    id: 'bench-top-backoff', title: 'Bench · Top set + 3 back-offs', structure: 'Top set + back-offs',
    summary: '105 kg × 5 top set followed by three 90 kg back-off sets.', tags: ['Top set', 'Back-offs'],
  },
  {
    id: 'squat-double', title: 'Squat · 3–5 Double progression', structure: '3 × 3–5 reps',
    summary: '120 kg squat across three working sets with a rep range.', tags: ['Rep range', 'Double'],
  },
  {
    id: 'percentage-block', title: 'Percentage block · 87.5% TM', structure: 'Top + back-offs at % TM',
    summary: 'Dated 120 kg training max resolves 105 kg top / 90 kg back-offs.', tags: ['Training max', 'Percentage'],
  },
  {
    id: 'dumbbell-drop-chain', title: 'Dumbbell drop-set chain', structure: 'Drop chain · 3 segments',
    summary: '30 → 22.5 → 15 kg drop segments inside one parent set.', tags: ['Drop chain', 'Segments'],
  },
  {
    id: 'lateral-rest-pause', title: 'Rest-pause lateral raises', structure: 'Rest-pause · mini-sets',
    summary: '12 kg lateral raises with paused mini-sets.', tags: ['Rest-pause', 'Mini-sets'],
  },
  {
    id: 'pullup-modes', title: 'Bodyweight + assisted pull-ups', structure: 'Bodyweight and assisted sets',
    summary: 'Pull-ups with no external load, then assisted pull-ups.', tags: ['Bodyweight', 'Assisted'],
  },
  {
    id: 'unilateral-lunge', title: 'Unilateral split squats', structure: 'Each side independently',
    summary: 'Dumbbell split squats with both sides required.', tags: ['Unilateral', 'Independent sides'],
  },
  {
    id: 'timed-carry', title: 'Timed hold + loaded carry', structure: 'Time + distance shapes',
    summary: '45-second plank and 40 m farmer carry.', tags: ['Timed', 'Distance'],
  },
  {
    id: 'repeated-bench', title: 'Repeated Bench Press blocks', structure: 'Two ordered same-exercise blocks',
    summary: 'Strength block then technique block with distinct identities.', tags: ['Repeated blocks'],
  },
  {
    id: 'skill-targets', title: 'Warm-ups, AMRAP & failure', structure: 'Warm-ups + special classes',
    summary: 'Warm-up rows, AMRAP overhead press and failure weighted dips.', tags: ['Warm-up', 'AMRAP', 'Failure'],
  },
  {
    id: 'structure-lab', title: 'Myo-reps + cluster lab', structure: 'Myo-reps and cluster structures',
    summary: 'Myo-rep curls and clustered weighted pull-ups.', tags: ['Myo-reps', 'Cluster'],
  },
]);

/** Empty draft-only block for the "no sets yet" authoring state. */
export function createEmptySetPlanExample() {
  return {
    id: 'empty',
    title: 'New set plan (empty draft)',
    structure: 'No sets yet',
    summary: 'Start from a template or Add set; Save stays disabled until one valid set exists.',
    focus: 'Empty is a draft state only; an invalid empty plan cannot be saved.',
    methodLabel: 'Double progression',
    tags: ['Empty draft', 'Validation'],
    syntheticOnly: true,
    weekKey: '1',
    dayKey: 'mon',
    sessionDate: '2026-12-20',
    equipment: SYNTHETIC_EQUIPMENT,
    trainingMaxes: [],
    loadConventions: {},
    context: { programId: 'prog_m2_empty', equipmentProfileId: 'gym_a', setupId: null },
    plan: {
      version: 2,
      days: { mon: [{ blockId: 'pxb_0_empty1', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press', sets: [] }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
      progression: progression('double'),
    },
    program: {
      id: 'prog_m2_empty', name: 'New set plan (synthetic draft)', totalWeeks: 1,
      prescriptionPlan: {
        version: 2,
        days: { mon: [{ blockId: 'pxb_0_empty1', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press', sets: [] }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
        progression: progression('double'),
      },
    },
  };
}
