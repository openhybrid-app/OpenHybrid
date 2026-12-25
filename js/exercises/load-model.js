// @ts-check
// =============================================================================
// EXERCISE LOAD MODEL (js/exercises/load-model.js)
//
// Explicit, reviewable metadata for how a set's numbers become work. The
// runtime reads this metadata plus the athlete's saved per-exercise prefs; it
// never derives loading semantics from exercise names or muscle groups.
//
// Metadata-only catalogue entries without a reviewed override use a clearly
// marked conservative fallback (generated-default): one implement moved per
// rep (never double-counted), bilateral, standard reps, no body-mass
// assumption. Athletes can override any field in exercise settings.
// =============================================================================
import { resolveExercise } from './catalog.js';

import { getExercisePrefs } from '../workout/exercise-prefs.js';
import { calculateSet, hasSetCalculation, hasPerformedIndependentSide } from '../workout/set-calculator.js';
import { SET_CALC_VERSION, validLoadModelFields, WORK_LOAD_MODES } from '../workout/set-conventions.js';
import { generateCatalogueLoadModel } from './load-classification.js';

const BASE = Object.freeze({
  loadClass: 'external-load',
  laterality: 'bilateral',
  sideStructure: 'paired',
  implementsMovedPerRep: 1,
  weightEntryDefault: 'combined',
  repEntryDefault: 'standard',
  sideUnit: null,
  defaultShape: 'reps',
  optionalAddedResistance: false,
  supportsAssistance: false,
  bodyMassAssistance: false,
  e1rmPolicy: 'external',
  modelSource: 'generated-default',
  requiresConfirmation: false,
});

function freezeModel(model) {
  const laterality = model.laterality === 'unilateral' || model.laterality === 'alternating'
    ? model.laterality : 'bilateral';
  const unilateral = laterality !== 'bilateral';
  return Object.freeze({
    ...model,
    laterality,
    sideStructure: unilateral ? (model.sideStructure || 'paired') : 'paired',
    sideUnit: unilateral ? (model.sideUnit ?? null) : null,
    repEntryDefault: unilateral ? (model.repEntryDefault === 'total' ? 'total' : 'per-side') : 'standard',
    weightEntryDefault: Number(model.implementsMovedPerRep) > 1
      ? (model.weightEntryDefault || 'per-implement') : 'combined',
    requiresConfirmation: model.requiresConfirmation === true,
  });
}

/** @param {any} [overrides] */
function coreModel(overrides = {}) {
  return freezeModel({ ...BASE, modelSource: 'core-reviewed', ...overrides });
}

const UNILATERAL_PAIRED = (sideUnit, extra = {}) => ({
  laterality: 'unilateral',
  sideStructure: 'paired',
  repEntryDefault: 'per-side',
  sideUnit,
  e1rmPolicy: 'per-side-external',
  ...extra,
});
const SINGLE_IMPLEMENT = { implementsMovedPerRep: 1, weightEntryDefault: 'combined' };
const PAIR_EACH = { implementsMovedPerRep: 2, weightEntryDefault: 'per-implement' };
const BODYWEIGHT_BASE = {
  loadClass: 'bodyweight-only',
  implementsMovedPerRep: 0,
  weightEntryDefault: 'combined',
  repEntryDefault: 'standard',
  sideUnit: null,
  defaultShape: 'reps',
  optionalAddedResistance: true,
  supportsAssistance: false,
  bodyMassAssistance: false,
  e1rmPolicy: 'suppress',
};

// Reviewed overrides keyed by canonical exercise ID. Any core entry not listed
// takes the deterministic core default below; the full core catalogue is
// therefore complete without a 157-row repetition table.
const CORE_OVERRIDES = Object.freeze({
  // Dumbbell single-implement / alternating / unilateral corrections.
  overhead_triceps_extension: coreModel(SINGLE_IMPLEMENT),
  dumbbell_triceps_kickback: coreModel({
    laterality: 'alternating', sideStructure: 'paired', repEntryDefault: 'per-side', sideUnit: 'arm',
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', e1rmPolicy: 'per-side-external',
  }),
  one_arm_dumbbell_row: coreModel({
    ...UNILATERAL_PAIRED('arm'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  renegade_row: coreModel({
    laterality: 'alternating', sideStructure: 'paired', repEntryDefault: 'per-side', sideUnit: 'arm',
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', e1rmPolicy: 'per-side-external',
  }),
  dumbbell_pullover: coreModel(SINGLE_IMPLEMENT),
  concentration_curl: coreModel({
    ...UNILATERAL_PAIRED('arm'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  goblet_squat: coreModel(SINGLE_IMPLEMENT),
  dumbbell_sumo_squat: coreModel(SINGLE_IMPLEMENT),
  bulgarian_split_squat: coreModel({
    ...UNILATERAL_PAIRED('leg'), implementsMovedPerRep: 2, weightEntryDefault: 'per-implement',
  }),
  reverse_lunge: coreModel({
    ...UNILATERAL_PAIRED('leg'), implementsMovedPerRep: 2, weightEntryDefault: 'per-implement',
  }),
  step_up: coreModel({
    ...UNILATERAL_PAIRED('leg'), implementsMovedPerRep: 2, weightEntryDefault: 'per-implement',
  }),
  single_leg_romanian_deadlift: coreModel({
    ...UNILATERAL_PAIRED('leg'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  single_leg_dumbbell_calf_raise: coreModel({
    ...UNILATERAL_PAIRED('leg'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  dumbbell_hip_thrust: coreModel(SINGLE_IMPLEMENT),
  dumbbell_lying_leg_curl: coreModel(SINGLE_IMPLEMENT),
  seated_calf_raise: coreModel(SINGLE_IMPLEMENT),
  farmer_carry: coreModel({
    ...PAIR_EACH, defaultShape: 'distance', e1rmPolicy: 'suppress',
  }),
  suitcase_carry: coreModel({
    laterality: 'unilateral', sideStructure: 'single-side', repEntryDefault: 'per-side', sideUnit: 'side',
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', defaultShape: 'distance', e1rmPolicy: 'suppress',
  }),

  // Non-dumbbell unilateral / carry / banded core entries.
  kettlebell_press: coreModel({
    ...UNILATERAL_PAIRED('arm'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  kettlebell_row: coreModel({
    ...UNILATERAL_PAIRED('arm'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  landmine_row: coreModel({
    ...UNILATERAL_PAIRED('arm'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  barbell_bulgarian_split_squat: coreModel({
    ...UNILATERAL_PAIRED('leg'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  barbell_reverse_lunge: coreModel({
    ...UNILATERAL_PAIRED('leg'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  barbell_step_up: coreModel({
    ...UNILATERAL_PAIRED('leg'), implementsMovedPerRep: 1, weightEntryDefault: 'combined',
  }),
  walking_lunge: coreModel({
    ...BODYWEIGHT_BASE, laterality: 'alternating', sideStructure: 'paired', repEntryDefault: 'per-side',
    sideUnit: 'leg', optionalAddedResistance: true, e1rmPolicy: 'suppress',
  }),
  single_leg_calf_raise: coreModel({
    ...BODYWEIGHT_BASE, laterality: 'unilateral', sideStructure: 'paired', repEntryDefault: 'per-side',
    sideUnit: 'leg', optionalAddedResistance: true,
  }),
  side_plank: coreModel({
    ...BODYWEIGHT_BASE, laterality: 'unilateral', sideStructure: 'single-side', repEntryDefault: 'per-side',
    sideUnit: 'side', defaultShape: 'time', optionalAddedResistance: false,
  }),
  bird_dog: coreModel({
    ...BODYWEIGHT_BASE, laterality: 'alternating', sideStructure: 'paired', repEntryDefault: 'per-side',
    sideUnit: 'side', optionalAddedResistance: true,
  }),
  pallof_press: coreModel({
    loadClass: 'external-load', laterality: 'unilateral', sideStructure: 'single-side',
    repEntryDefault: 'per-side', sideUnit: 'side', implementsMovedPerRep: 1,
    weightEntryDefault: 'combined', e1rmPolicy: 'suppress',
  }),
  turkish_get_up: coreModel({
    loadClass: 'external-load', laterality: 'unilateral', sideStructure: 'single-side',
    repEntryDefault: 'per-side', sideUnit: 'side', implementsMovedPerRep: 1,
    weightEntryDefault: 'combined', e1rmPolicy: 'suppress',
  }),
  sandbag_lunge: coreModel({
    loadClass: 'external-load', laterality: 'alternating', sideStructure: 'paired',
    repEntryDefault: 'per-side', sideUnit: 'leg', implementsMovedPerRep: 1,
    weightEntryDefault: 'combined', e1rmPolicy: 'suppress',
  }),

  // Bodyweight core: explicit default shape / assistance / added resistance.
  pull_up: coreModel({
    ...BODYWEIGHT_BASE, loadClass: 'weighted-bodyweight', supportsAssistance: true,
    bodyMassAssistance: true, optionalAddedResistance: true,
  }),
  chin_up: coreModel({
    ...BODYWEIGHT_BASE, loadClass: 'weighted-bodyweight', supportsAssistance: true,
    bodyMassAssistance: true, optionalAddedResistance: true,
  }),
  dip: coreModel({
    ...BODYWEIGHT_BASE, loadClass: 'weighted-bodyweight', supportsAssistance: true,
    bodyMassAssistance: true, optionalAddedResistance: true,
  }),
  bench_dip: coreModel({
    ...BODYWEIGHT_BASE, optionalAddedResistance: true, supportsAssistance: false, bodyMassAssistance: false,
  }),
  push_up: coreModel({ ...BODYWEIGHT_BASE, optionalAddedResistance: true }),
  feet_elevated_push_up: coreModel({ ...BODYWEIGHT_BASE, optionalAddedResistance: true }),
  diamond_push_up: coreModel({ ...BODYWEIGHT_BASE, optionalAddedResistance: true }),
  pike_push_up: coreModel({ ...BODYWEIGHT_BASE, optionalAddedResistance: true }),
  inverted_row: coreModel({ ...BODYWEIGHT_BASE, optionalAddedResistance: true }),
  dead_hang: coreModel({
    ...BODYWEIGHT_BASE, defaultShape: 'time', optionalAddedResistance: false,
  }),
  plank: coreModel({
    ...BODYWEIGHT_BASE, defaultShape: 'time', optionalAddedResistance: false,
  }),
  hollow_body_hold: coreModel({
    ...BODYWEIGHT_BASE, defaultShape: 'time', optionalAddedResistance: false,
  }),
  burpee_broad_jump: coreModel({
    ...BODYWEIGHT_BASE, optionalAddedResistance: false,
  }),
  // Exercise Library 2.0 reviewed core additions.
  seated_barbell_shoulder_press: coreModel({}),
  preacher_curl: coreModel({}),
  cable_overhead_triceps_extension: coreModel({ defaultShape: 'reps' }),
  weighted_push_up: coreModel({
    ...BODYWEIGHT_BASE, loadClass: 'weighted-bodyweight', optionalAddedResistance: true,
    supportsAssistance: false, bodyMassAssistance: false,
  }),
  weighted_dip: coreModel({
    ...BODYWEIGHT_BASE, loadClass: 'weighted-bodyweight', optionalAddedResistance: true,
    supportsAssistance: false, bodyMassAssistance: false,
  }),
  wall_sit: coreModel({
    ...BODYWEIGHT_BASE, defaultShape: 'time', optionalAddedResistance: false,
  }),
});

// Metadata-only entries with known structured corrections (ids from the
// generated openGym catalogue). Everything else uses derivedGeneratedModel.
const GENERATED_OVERRIDES = Object.freeze({
  og_1760: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', modelSource: 'reviewed-override' }), // Dumbbell Goblet Squat
  og_4295: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'alternating', implementsMovedPerRep: 2, weightEntryDefault: 'per-implement', repEntryDefault: 'per-side', sideUnit: 'leg', modelSource: 'reviewed-override' }), // Dumbbell Walking Lunge
  og_2960: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'unilateral', implementsMovedPerRep: 2, weightEntryDefault: 'per-implement', repEntryDefault: 'per-side', sideUnit: 'leg', e1rmPolicy: 'per-side-external', modelSource: 'reviewed-override' }), // Dumbbell Split Squat
  og_3691: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'unilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'per-side', sideUnit: 'leg', e1rmPolicy: 'per-side-external', modelSource: 'reviewed-override' }), // Dumbbell Goblet Split Squat
  og_0381: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'unilateral', implementsMovedPerRep: 2, weightEntryDefault: 'per-implement', repEntryDefault: 'per-side', sideUnit: 'leg', e1rmPolicy: 'per-side-external', modelSource: 'reviewed-override' }), // Dumbbell Rear Lunge
  og_1204: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'unilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'per-side', sideUnit: 'arm', e1rmPolicy: 'per-side-external', modelSource: 'reviewed-override' }), // Cable One Arm Lat Pulldown
  og_1203: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'unilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'per-side', sideUnit: 'arm', e1rmPolicy: 'per-side-external', modelSource: 'reviewed-override' }), // Cable One Arm Inner Biceps Curl
  og_0733: freezeModel({ ...BODYWEIGHT_BASE, laterality: 'unilateral', sideStructure: 'paired', repEntryDefault: 'per-side', sideUnit: 'leg', optionalAddedResistance: true, modelSource: 'reviewed-override' }), // Single Leg Step Up
  og_0463: freezeModel({ ...BODYWEIGHT_BASE, defaultShape: 'time', optionalAddedResistance: false, modelSource: 'reviewed-override' }), // Front Plank
  og_0867: freezeModel({ ...BODYWEIGHT_BASE, defaultShape: 'time', optionalAddedResistance: false, modelSource: 'reviewed-override' }), // Reverse Plank
  og_0133: freezeModel({ ...BODYWEIGHT_BASE, laterality: 'unilateral', sideStructure: 'single-side', repEntryDefault: 'per-side', sideUnit: 'side', defaultShape: 'time', optionalAddedResistance: false, modelSource: 'reviewed-override' }), // Bent Knee Side Plank
  og_0706: freezeModel({ ...BODYWEIGHT_BASE, defaultShape: 'time', optionalAddedResistance: false, modelSource: 'reviewed-override' }), // Side Bridge
  og_0714: freezeModel({ ...BODYWEIGHT_BASE, defaultShape: 'time', optionalAddedResistance: false, modelSource: 'reviewed-override' }), // Side Plank V.2

  // Exercise Library 2.0 promoted imported entries: reviewed external/bodyweight
  // loading conventions, no generic "needs confirmation" prompt for known kit.
  og_0748: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Smith Machine Bench Press
  og_0770: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Smith Machine Squat
  og_1436: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Barbell High Bar Squat
  og_1435: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Barbell Low Bar Squat
  og_1455: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Machine Chest Press
  og_1454: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Machine Shoulder Press
  og_1350: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Machine Seated Row
  og_0743: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Hack Squat
  og_1206: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Cable Pull-Through
  og_0178: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'external', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Cable Lateral Raise
  og_0082: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'suppress', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Reverse Wrist Curl
  og_1412: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'reps', e1rmPolicy: 'suppress', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Wrist Curl
  og_1044: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'bilateral', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'standard', defaultShape: 'time', e1rmPolicy: 'suppress', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Plate Pinch
  og_1202: freezeModel({ ...BASE, loadClass: 'external-load', laterality: 'unilateral', sideStructure: 'single-side', implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'per-side', sideUnit: 'side', defaultShape: 'reps', e1rmPolicy: 'suppress', requiresConfirmation: false, modelSource: 'reviewed-override' }), // Cable Pallof Press
});


// Exercise Library 2.1 reviewed overrides for the promoted high-value imported
// identities (all 115 technique-complete imported guides plus any common kit
// corrections). Every convention below follows the exercise itself; catalogue
// entries with genuinely ambiguous loading remain unresolved and keep the
// conservative generated-default fallback.
const REVIEWED_EXTERNAL = (extra = {}) => freezeModel({
  ...BASE,
  loadClass: 'external-load',
  laterality: 'bilateral',
  sideStructure: 'paired',
  implementsMovedPerRep: 1,
  weightEntryDefault: 'combined',
  repEntryDefault: 'standard',
  sideUnit: null,
  defaultShape: 'reps',
  optionalAddedResistance: false,
  supportsAssistance: false,
  bodyMassAssistance: false,
  e1rmPolicy: 'external',
  requiresConfirmation: false,
  modelSource: 'reviewed-override',
  ...extra,
});
const REVIEWED_UNILATERAL = (sideUnit, extra = {}) => REVIEWED_EXTERNAL({
  laterality: 'unilateral', sideStructure: 'paired', repEntryDefault: 'per-side',
  sideUnit, e1rmPolicy: 'per-side-external', ...extra,
});
const REVIEWED_ALTERNATING = (sideUnit, extra = {}) => REVIEWED_EXTERNAL({
  laterality: 'alternating', sideStructure: 'paired', repEntryDefault: 'per-side',
  sideUnit, e1rmPolicy: 'per-side-external', ...extra,
});
const REVIEWED_PAIR = (extra = {}) => REVIEWED_EXTERNAL({
  implementsMovedPerRep: 2, weightEntryDefault: 'per-implement', ...extra,
});
const REVIEWED_BODYWEIGHT = (extra = {}) => freezeModel({
  ...BASE, ...BODYWEIGHT_BASE, modelSource: 'reviewed-override', ...extra,
});
const REVIEWED_WEIGHTED_BODYWEIGHT = (extra = {}) => REVIEWED_BODYWEIGHT({
  loadClass: 'weighted-bodyweight', ...extra,
});
const CARRY_SUPPRESS = { defaultShape: 'distance', e1rmPolicy: 'suppress' };
const REVIEWED_BW_UNILATERAL = (sideUnit, extra = {}) => REVIEWED_BODYWEIGHT({
  laterality: 'unilateral', sideStructure: 'paired', repEntryDefault: 'per-side', sideUnit, ...extra,
});
const REVIEWED_BW_ALTERNATING = (sideUnit, extra = {}) => REVIEWED_BODYWEIGHT({
  laterality: 'alternating', sideStructure: 'paired', repEntryDefault: 'per-side', sideUnit, ...extra,
});

const LIBRARY_21_OVERRIDES = Object.freeze({
  // Cable stack: one combined stack weight unless a single arm/leg is working.
  og_0166: REVIEWED_EXTERNAL(),
  og_0187: REVIEWED_EXTERNAL(),
  og_0163: REVIEWED_EXTERNAL(),
  og_2291: REVIEWED_EXTERNAL(),
  og_2661: REVIEWED_EXTERNAL(),
  og_1547: REVIEWED_UNILATERAL('leg'),
  og_1609: REVIEWED_UNILATERAL('arm'),
  og_0183: REVIEWED_EXTERNAL(),
  og_11763: REVIEWED_EXTERNAL(),
  og_3359: REVIEWED_EXTERNAL(),
  og_3349: REVIEWED_EXTERNAL(),
  og_2744: REVIEWED_EXTERNAL(),
  og_1046: REVIEWED_EXTERNAL(),
  og_2689: REVIEWED_UNILATERAL('arm'),
  og_2924: REVIEWED_UNILATERAL('arm'),

  // Machines, sleds and Smith entries: one combined load.
  og_2267: REVIEWED_EXTERNAL(),
  og_2224: REVIEWED_EXTERNAL(),
  og_1579: REVIEWED_UNILATERAL('leg'),
  og_1583: REVIEWED_EXTERNAL(),
  og_1194: REVIEWED_EXTERNAL(),
  og_1195: REVIEWED_EXTERNAL(),
  og_1030: REVIEWED_EXTERNAL(),
  og_1029: REVIEWED_EXTERNAL(),
  og_10671: REVIEWED_EXTERNAL(),
  og_2962: REVIEWED_EXTERNAL(),
  og_1590: REVIEWED_UNILATERAL('leg'),
  og_1586: REVIEWED_UNILATERAL('leg'),
  og_1232: REVIEWED_EXTERNAL(),
  og_2950: REVIEWED_EXTERNAL(),
  og_11303: REVIEWED_EXTERNAL(),
  og_1595: REVIEWED_EXTERNAL(),
  og_1224: REVIEWED_EXTERNAL(),
  og_3110: REVIEWED_EXTERNAL(),
  og_1032: REVIEWED_ALTERNATING('arm'),
  og_2919: REVIEWED_EXTERNAL(),
  og_1857: REVIEWED_EXTERNAL(),

  // Dumbbells and barbells.
  og_1557: REVIEWED_PAIR(REVIEWED_ALTERNATING('leg', { implementsMovedPerRep: 2, weightEntryDefault: 'per-implement' })),
  og_2393: REVIEWED_UNILATERAL('arm'),
  og_2234: REVIEWED_PAIR(),
  og_2487: REVIEWED_PAIR(),
  og_10329: REVIEWED_UNILATERAL('arm'),
  og_1215: REVIEWED_PAIR(REVIEWED_ALTERNATING('leg', { implementsMovedPerRep: 2, weightEntryDefault: 'per-implement' })),
  og_2968: REVIEWED_PAIR(),
  og_2980: REVIEWED_ALTERNATING('arm'),
  og_3335: REVIEWED_EXTERNAL(),
  og_2323: REVIEWED_EXTERNAL(),
  og_3400: REVIEWED_PAIR({ e1rmPolicy: 'suppress' }),
  og_3368: REVIEWED_EXTERNAL({ e1rmPolicy: 'suppress' }),
  og_3398: REVIEWED_PAIR(REVIEWED_ALTERNATING('leg', { implementsMovedPerRep: 2, weightEntryDefault: 'per-implement' })),
  og_3399: REVIEWED_UNILATERAL('leg'),
  og_3030: REVIEWED_UNILATERAL('leg'),
  og_1543: REVIEWED_EXTERNAL(),
  og_1063: REVIEWED_EXTERNAL(),
  og_1199: REVIEWED_EXTERNAL({ e1rmPolicy: 'suppress' }),
  og_1162: REVIEWED_EXTERNAL(),
  og_1527: REVIEWED_EXTERNAL(),
  og_3530: REVIEWED_EXTERNAL(),
  og_2912: REVIEWED_EXTERNAL(CARRY_SUPPRESS),
  og_3652: REVIEWED_UNILATERAL('leg'),
  og_3525: REVIEWED_UNILATERAL('arm'),
  og_2976: REVIEWED_EXTERNAL(),
  og_3338: REVIEWED_UNILATERAL('leg'),
  og_3681: REVIEWED_PAIR(),

  // Kettlebells (one implement unless explicitly a pair).
  og_2916: REVIEWED_EXTERNAL(CARRY_SUPPRESS),
  og_3322: REVIEWED_EXTERNAL(),
  og_3572: REVIEWED_UNILATERAL('arm'),
  og_3574: REVIEWED_UNILATERAL('leg'),
  og_3575: REVIEWED_UNILATERAL('leg'),
  og_3573: REVIEWED_UNILATERAL('arm'),
  og_1568: REVIEWED_ALTERNATING('arm', { e1rmPolicy: 'suppress' }),
  og_10673: REVIEWED_EXTERNAL(),
  og_2934: REVIEWED_UNILATERAL('arm'),

  // Bodyweight, weighted-bodyweight and timed/assistance conventions.
  og_0612: REVIEWED_BW_ALTERNATING('leg'),
  og_0781: REVIEWED_BW_UNILATERAL('leg'),
  og_1581: REVIEWED_BW_ALTERNATING('leg'),
  og_2375: REVIEWED_BW_UNILATERAL('leg'),
  og_1580: REVIEWED_BODYWEIGHT(),
  og_2569: REVIEWED_BW_ALTERNATING('leg'),
  og_3366: REVIEWED_BW_UNILATERAL('leg'),
  og_3367: REVIEWED_BW_UNILATERAL('leg'),
  og_2071: REVIEWED_BW_UNILATERAL('leg'),
  og_2473: REVIEWED_BW_UNILATERAL('leg'),
  og_3443: REVIEWED_BODYWEIGHT(),
  og_3381: REVIEWED_BODYWEIGHT(),
  og_3388: REVIEWED_BODYWEIGHT(),
  og_3436: REVIEWED_BODYWEIGHT(),
  og_3622: REVIEWED_BODYWEIGHT(),
  og_10951: REVIEWED_BODYWEIGHT(),
  og_2890: REVIEWED_BODYWEIGHT(),
  og_2471: REVIEWED_BODYWEIGHT(),
  og_3395: REVIEWED_BODYWEIGHT(),
  og_3501: REVIEWED_BODYWEIGHT({ optionalAddedResistance: false }),
  og_3263: REVIEWED_BODYWEIGHT(),
  og_1845: REVIEWED_BODYWEIGHT(),
  og_11091: REVIEWED_BODYWEIGHT({ optionalAddedResistance: false }),
  og_1184: REVIEWED_WEIGHTED_BODYWEIGHT(),
  og_2127: REVIEWED_WEIGHTED_BODYWEIGHT(),
  og_11714: REVIEWED_WEIGHTED_BODYWEIGHT({ supportsAssistance: true, bodyMassAssistance: true }),

  // Carries and strongman/sandbag entries.
  og_2910: freezeModel({ ...REVIEWED_EXTERNAL(CARRY_SUPPRESS), laterality: 'unilateral', sideStructure: 'single-side', repEntryDefault: 'per-side', sideUnit: 'side', e1rmPolicy: 'suppress' }),
  og_2911: REVIEWED_PAIR(CARRY_SUPPRESS),
  og_2913: REVIEWED_PAIR(CARRY_SUPPRESS),
  og_2914: REVIEWED_EXTERNAL(CARRY_SUPPRESS),
  og_2915: REVIEWED_EXTERNAL(CARRY_SUPPRESS),
  og_2917: REVIEWED_PAIR(CARRY_SUPPRESS),
  og_3576: REVIEWED_PAIR(CARRY_SUPPRESS),
  og_2729: REVIEWED_EXTERNAL(),
  og_10383: REVIEWED_EXTERNAL({ e1rmPolicy: 'suppress' }),
  og_10384: REVIEWED_EXTERNAL({ e1rmPolicy: 'suppress' }),
});

// Machine- and band-assisted bodyweight catalogue entries are not tagged
// bodyweight in the generated source (their equipment is machine/bands/other),
// so they would otherwise fall back to an external-load weight stack. Review
// the common assisted pull-up/dip/push/core/leg movements explicitly: they own
// a measurable assistance value, no external tonnage and suppressed e1rm.
const GENERATED_ASSISTED_IDS = [
  'og_1028', 'og_1222', 'og_3415', 'og_3747', 'og_4204', 'og_4205', 'og_4206',
  'og_4716', 'og_4717', 'og_4718', 'og_4719', 'og_4920', 'og_4970', 'og_4985',
  'og_5801', 'og_6959', 'og_9510', 'og_0009', 'og_0010', 'og_0011', 'og_0012',
  'og_0013', 'og_0015', 'og_0017', 'og_0019', 'og_0572', 'og_0970', 'og_0971',
  'og_1431', 'og_1432', 'og_1758', 'og_2364', 'og_10660', 'og_10661', 'og_10903',
  'og_1093', 'og_1094', 'og_1095', 'og_1027', 'og_1099', 'og_2997',
];

const CORE_DUMBBELL_PAIRS = new Set([
  'dumbbell_bench_press', 'incline_dumbbell_press', 'dumbbell_floor_press', 'dumbbell_fly',
  'dumbbell_shoulder_press', 'arnold_press', 'dumbbell_lateral_raise', 'front_raise',
  'skull_crusher', 'chest_supported_dumbbell_row', 'rear_delt_fly', 'dumbbell_shrug',
  'dumbbell_curl', 'hammer_curl', 'incline_dumbbell_curl', 'dumbbell_front_squat',
  'dumbbell_romanian_deadlift', 'standing_calf_raise',
]);
const CORE_BODYWEIGHT_REPS = new Set([
  'bodyweight_squat', 'hip_hinge', 'glute_bridge', 'back_extension', 'nordic_curl',
  'dead_bug', 'ab_wheel_rollout', 'hanging_leg_raise', 'hanging_knee_raise',
  'lying_leg_raise', 'bicycle_crunch',
]);

function coreDefault(entry) {
  if (CORE_BODYWEIGHT_REPS.has(entry.id)) return coreModel(BODYWEIGHT_BASE);
  if (CORE_DUMBBELL_PAIRS.has(entry.id)) return coreModel(PAIR_EACH);
  return coreModel({
    defaultShape: entry.movement === 'carry' ? 'distance' : 'reps',
    e1rmPolicy: entry.category === 'conditioning' || entry.equipment.includes('bands') ? 'suppress' : 'external',
  });
}

function generatedDefault(entry) {
  // Deterministic, catalogue-wide equipment/name rules. They classify every
  // imported entry without guessing a pair from the word "dumbbell"; single,
  // unilateral, alternating, kettlebell, band, timed and carry conventions are
  // handled explicitly. A legitimate weighted repetition entry therefore has
  // a non-zero default instead of silently requiring confirmation.
  return freezeModel(generateCatalogueLoadModel(entry));
}

/**
 * Resolve the catalogue metadata load model for an exercise name/id. Pure; no
 * app state read. A custom/unknown exercise receives the conservative fallback.
 * @param {string} nameOrId
 */
const GENERATED_ASSISTED_MODEL = freezeModel({
  ...BASE,
  ...BODYWEIGHT_BASE,
  loadClass: 'assisted-bodyweight',
  supportsAssistance: true,
  bodyMassAssistance: false,
  optionalAddedResistance: false,
  modelSource: 'reviewed-override',
});

export function catalogueLoadModel(nameOrId) {
  const entry = resolveExercise(nameOrId);
  if (!entry) return freezeModel({ ...BASE, e1rmPolicy: 'suppress', requiresConfirmation: true });
  let model;
  if (CORE_OVERRIDES[entry.id]) model = CORE_OVERRIDES[entry.id];
  else if (GENERATED_ASSISTED_IDS.includes(entry.id)) {
    // Keep the reviewed assistance classification but derive side handling
    // from the movement name (single-arm assisted pull-ups are unilateral).
    const generated = generateCatalogueLoadModel(entry);
    model = freezeModel({ ...generated, loadClass: 'assisted-bodyweight', supportsAssistance: true, requiresConfirmation: false, modelSource: 'reviewed-override' });
  }
  else if (GENERATED_OVERRIDES[entry.id]) model = GENERATED_OVERRIDES[entry.id];
  else if (LIBRARY_21_OVERRIDES[entry.id]) model = LIBRARY_21_OVERRIDES[entry.id];
  else model = entry.sourceId ? generatedDefault(entry) : coreDefault(entry);
  const equipment = Array.isArray(entry.equipment) ? entry.equipment : [];
  if (!model.defaultLoadMode && model.loadClass === 'external-load'
    && equipment.length > 0 && equipment.every((item) => item === 'bands')) {
    model = freezeModel({ ...model, defaultLoadMode: 'banded' });
  }
  return model;
}

export function mergeLoadModel(model, overrides) {
  const fields = validLoadModelFields(overrides);
  const { weightEntry, repEntry, ...patch } = fields;
  return freezeModel({
    ...model,
    ...patch,
    weightEntryDefault: weightEntry ?? model.weightEntryDefault,
    repEntryDefault: repEntry ?? model.repEntryDefault,
    modelSource: Object.keys(fields).length ? 'user-pref' : model.modelSource,
    requiresConfirmation: model.requiresConfirmation && weightEntry == null && patch.implementsMovedPerRep == null,
  });
}

export function exerciseLoadModelForState(name, state) {
  const prefs = getExercisePrefs(state, name);
  const base = mergeLoadModel(catalogueLoadModel(name), prefs.loadModel);
  const activeId = typeof prefs.activeSetupId === 'string' ? prefs.activeSetupId : '';
  const activeSetup = activeId && Array.isArray(prefs.setups)
    ? prefs.setups.find((setup) => setup && setup.archived !== true && setup.id === activeId)
    : null;
  return activeSetup?.loadModel ? mergeLoadModel(base, activeSetup.loadModel) : base;
}

/**
 * Which job a band does for a movement. Metadata decides: only exercises that
 * explicitly support assistance treat a band as help. Bodyweight alone is not
 * enough (a push-up or plank is not band-assisted just because it is bodyweight).
 * @param {any} model
 * @returns {'assist'|'resist'}
 */
export function bandRoleForModel(model) {
  return model?.supportsAssistance === true ? 'assist' : 'resist';
}

/** Default load mode for a NEW row with no explicit athlete choice. */
export function defaultLoadModeForModel(model) {
  if (model?.defaultLoadMode === 'banded' && model?.loadClass === 'external-load') return 'banded';
  if (model?.loadClass === 'external-load') return 'weighted';
  if (model?.loadClass === 'assisted-bodyweight' && model?.supportsAssistance === true) return 'assisted';
  return 'bodyweight';
}

/**
 * Load controls that are meaningful for this exercise metadata (+ athlete
 * preferences). `'banded'` is the Band control; its stored mode resolves to
 * `'assisted'` when the band assists or `'banded'` when the band resists.
 * @param {any} model
 * @returns {string[]}
 */
export function supportedLoadModesForModel(model) {
  const external = model?.loadClass === 'external-load';
  const bodyweight = !external;
  const added = bodyweight && model?.optionalAddedResistance === true;
  const assist = bodyweight && model?.supportsAssistance === true;
  const modes = [];
  if (external || added) modes.push('weighted');
  if (bodyweight) modes.push('bodyweight');
  if (assist) modes.push('assisted');
  if (external || added || assist) modes.push('banded');
  return modes;
}

/**
 * Resolve the effective stored load mode for a set under one load model.
 * Explicit stored modes are historical facts and win; otherwise metadata,
 * legacy flags and the declared class decide. Mirrors load-mode.js without
 * importing it (which would create a cycle).
 * @param {any} set
 * @param {any} model
 */
export function resolveLoadModeForModel(set, model) {
  if (WORK_LOAD_MODES.includes(set?.loadMode)) return set.loadMode;
  if (set?.band) return bandRoleForModel(model) === 'assist' ? 'assisted' : 'banded';
  if (set?.bw) return 'bodyweight';
  if (model?.loadClass !== 'external-load' && !Number.isFinite(Number.parseFloat(set?.w))) {
    return defaultLoadModeForModel(model);
  }
  if (model?.loadClass === 'external-load' && model?.defaultLoadMode === 'banded') {
    return 'banded';
  }
  return 'weighted';
}

/** Resolve a new row from its declared model and effective load mode. */
export function calculationSnapshotFor(set, exerciseName, state) {
  const model = mergeLoadModel(exerciseLoadModelForState(exerciseName, state), set?.loadModel);
  const { weightEntryDefault, repEntryDefault } = model;
  const loadMode = resolveLoadModeForModel(set, model);
  return {
    ...validLoadModelFields(model),
    version: SET_CALC_VERSION,
    loadMode,
    weightEntry: weightEntryDefault,
    repEntry: repEntryDefault,
    implementsMovedPerRep: model.implementsMovedPerRep,
    optionalAddedResistance: model.optionalAddedResistance,
    sideLogging: model.laterality !== 'bilateral' && model.sideStructure === 'paired'
      && model.sideLogging === 'independent' ? 'independent' : 'paired',
  };
}

/** Seal an explicitly configured row. Legacy rows have no declared model. */
export function stampSetCalculation(set, exerciseName, state) {
  if (hasSetCalculation(set) || !set?.loadModel || set.c !== true) return set;
  return { ...set, calcVersion: SET_CALC_VERSION, calc: calculationSnapshotFor(set, exerciseName, state) };
}

/**
 * Seal a newly completed row at the logger boundary. Existing/legacy completed
 * rows are never rewritten; callers invoke this only for a completion that is
 * happening now. The snapshot makes later catalogue/preference changes unable
 * to reinterpret completed bodyweight or added-resistance records.
 */
export function stampCompletedSet(set, exerciseName, state) {
  if (!set || (set.c !== true && !hasPerformedIndependentSide(set)) || hasSetCalculation(set)) return set;
  const stamped = { ...set, calcVersion: SET_CALC_VERSION, calc: calculationSnapshotFor(set, exerciseName, state) };
  // Additive equipment-environment identity (Phase 3B). Only stamped when the
  // athlete actually has named equipment profiles; legacy/penless fixtures
  // remain byte-identical. Existing stamps are never rewritten.
  if (!stamped.equipmentProfileId) {
    const settings = state?.settings;
    const profiles = Array.isArray(settings?.equipmentProfiles) ? settings.equipmentProfiles : [];
    if (profiles.length) {
      const activeId = settings?.activeEquipmentProfileId;
      const active = profiles.find((profile) => profile && profile.id === activeId) || profiles[0];
      if (active && typeof active.id === 'string' && active.id.trim()) stamped.equipmentProfileId = active.id.trim();
    }
  }
  return stamped;
}

/** Show prospective arithmetic without touching the stored row. */
export function previewSetCalculation(set, exerciseName, state = null) {
  if (hasSetCalculation(set)) return calculateSet(set);
  return calculateSet({
    ...set, c: true, calcVersion: SET_CALC_VERSION,
    calc: calculationSnapshotFor(set, exerciseName, state),
  });
}
