// @ts-check
// =============================================================================
// CATALOGUE LOAD CLASSIFICATION (js/exercises/load-classification.js)
//
// Pure, deterministic loading-convention rules for imported catalogue entries
// that do not have a hand-reviewed override. The rules keep separate:
//   - implements physically moved per rep,
//   - weight entered per implement or combined,
//   - repetitions entered per side or standard,
//   - sides performed / independent-side completion,
//   - external-load eligibility and e1RM/PR policy.
// They use published catalogue metadata plus explicit movement/name cues and
// explicit reviewed overrides for known edge cases. They never infer that a
// unilateral movement is single-implement or that dumbbell equipment always
// means two implements. Genuinely ambiguous entries stay explicitly flagged
// for confirmation while still calculating a conservative non-zero default.
// =============================================================================

export const LOAD_CLASSIFICATION_CATEGORIES = Object.freeze([
  'barbell-ezbar-combined',
  'paired-dumbbells-per-implement',
  'single-dumbbell',
  'unilateral-dumbbell',
  'alternating-repetitions',
  'independent-left-right',
  'combined-weight-entry',
  'cable-machine-stack',
  'plate-loaded-machine',
  'kettlebell',
  'bodyweight',
  'added-weight-bodyweight',
  'assisted-exercise',
  'resistance-bands',
  'timed-hold',
  'loaded-carry',
  'other-supported-equipment',
]);

const CATEGORY_LABELS = Object.freeze({
  'barbell-ezbar-combined': 'Barbell / EZ bar combined load',
  'paired-dumbbells-per-implement': 'Paired dumbbells entered per implement',
  'single-dumbbell': 'Single dumbbell (combined load)',
  'unilateral-dumbbell': 'Unilateral dumbbell',
  'alternating-repetitions': 'Alternating repetitions',
  'independent-left-right': 'Independent left / right sides',
  'combined-weight-entry': 'Combined-weight entry',
  'cable-machine-stack': 'Cable / machine stack',
  'plate-loaded-machine': 'Plate-loaded machine',
  kettlebell: 'Kettlebell',
  bodyweight: 'Bodyweight',
  'added-weight-bodyweight': 'Bodyweight + added load',
  'assisted-exercise': 'Assisted bodyweight',
  'resistance-bands': 'Resistance bands',
  'timed-hold': 'Timed hold',
  'loaded-carry': 'Loaded carry',
  'other-supported-equipment': 'Other supported equipment / measurement type',
});

export function classificationLabel(category) {
  return CATEGORY_LABELS[category] || 'Other supported equipment / measurement type';
}

const ASSISTED_RE = /\bassisted\b/i;
const WEIGHTED_RE = /^(?:weighted\b)|\badded[- ]weight\b|\bweight vest\b/i;
const ONE_ARM_RE = /\b(?:one|single)[\s-]?(?:arm|hand)\b/i;
const ONE_LEG_RE = /\b(?:one|single)[\s-]?leg(?:ged)?\b/i;
const UNILATERAL_RE = /\bunilateral\b/i;
const ALTERNATING_RE = /\b(?:alternate|alternating)\b|\bkickback\b/i;
const GOBLET_RE = /\bgoblet\b/i;
const PULLOVER_RE = /\bpullover\b/i;
const SINGLE_IMPLEMENT_RE = /\b(?:goblet|pullover)\b/i;
const CONCENTRATION_RE = /\bconcentration\b/i;
const SIDE_PLANK_RE = /\bside\s+(?:plank|bridge)\b/i;
const DOUBLE_RE = /\b(?:two[\s-]?arm|two[\s-]?hand|two[\s-]?kettlebell|two[\s-]?dumbbell|double)\b|\btwo\s+(?:arms?|hands?)\b/i;
const FARMERS_RE = /\bfarmer'?s?\b|\bfarmers\b/i;
const SUITCASE_RE = /\bsuitcase\b/i;
const SINGLE_SIDE_RE = /\b(?:suitcase|pallof|turkish[\s-]?get[\s-]?up)\b/i;
const SPLIT_OR_LUNGE_RE = /\b(?:split\s+squat|bulgarian|lunge|curtsy|curtsey|cossack|pistol|step[\s-]?up)\b/i;
const WALKING_LUNGE_RE = /\bwalking\b.*\blunge\b|\blunge\b.*\bwalking\b/i;
const SINGLE_IMPLEMENT_LEG_RE = /\b(?:deadlift|rdl|romanian|glute\s+bridge|hip\s+thrust|calf\s+raise|fly|flye)\b/i;
const CARRY_NAME_RE = /\b(?:yoke\s+walk|farmers?\s+walk|farmer'?s?\s+walk|waiter'?s?\s+walk|sandbag\s+walk|timber\s+carry|shield\s+carry|overhead\s+carry|front\s+rack\s+carry|suitcase\s+carry)\b/i;
const PLATE_LOADED_RE = /\bplate[- ]loaded\b|\blever\b.*\bplate\b/i;

// Static/timed names are recognised by movement + stable word patterns.
// Dynamic variants ("Plank Jack", "Cable Side Plank Row", "Plank Walk Up")
// remain repetitions rather than inheriting a timed shape from the word plank.
const STATIC_TIMED_RE = /\b(?:plank|side bridge|side plank|wall sit|dead hang|plate pinch|hollow(?: body)? hold|front lever|back lever|static hold)\b|\bhold\s*$/i;
const ISOMETRIC_RE = /\bisometric\b/i;
const STATIC_HOLD_RE = /\bstatic\s+(?:hold|position|contraction|stretch)\b/i;
const DYNAMIC_TIMED_RE = /\b(?:jack|jump|walk|climb|climber|saw|pass[\s-]?through|row|press|curl|kickback|crunch|twist|slide|tap|hop|swing|rotation|roll|wiper|clamshell|pull|push[\s-]?up|burpee|bird[\s-]?dog|run|march|kick|extension|clean|snatch|thruster|lunge|squat|fly|flye|reach|catch|throw|toss|slam|smash|circle)\b/i;

// Explicit hand-reviewed overrides for known semantic edge cases. These
// resolve real movement questions the generic rules cannot infer safely.
export const REVIEWED_CLASSIFICATION_OVERRIDES = Object.freeze({
  // Single-dumbbell one-arm lunge variations: one dumbbell moved, reps per
  // side. 20 kg × 10 per side = 20 × 10 × 2 sides = 400 kg (not 800 kg).
  og_3339: Object.freeze({
    loadClass: 'external-load', laterality: 'unilateral', sideStructure: 'paired',
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'per-side',
    sideUnit: 'leg', defaultShape: 'reps', optionalAddedResistance: false,
    supportsAssistance: false, bodyMassAssistance: false, e1rmPolicy: 'suppress',
    modelSource: 'reviewed-override', requiresConfirmation: false,
  }),
  og_5095: Object.freeze({
    loadClass: 'external-load', laterality: 'unilateral', sideStructure: 'paired',
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'per-side',
    sideUnit: 'leg', defaultShape: 'reps', optionalAddedResistance: false,
    supportsAssistance: false, bodyMassAssistance: false, e1rmPolicy: 'suppress',
    modelSource: 'reviewed-override', requiresConfirmation: false,
  }),
  og_5096: Object.freeze({
    loadClass: 'external-load', laterality: 'unilateral', sideStructure: 'paired',
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', repEntryDefault: 'per-side',
    sideUnit: 'leg', defaultShape: 'reps', optionalAddedResistance: false,
    supportsAssistance: false, bodyMassAssistance: false, e1rmPolicy: 'suppress',
    modelSource: 'reviewed-override', requiresConfirmation: false,
  }),
});

function equipmentOf(entry) {
  return new Set((Array.isArray(entry?.equipment) ? entry.equipment : [])
    .map((value) => String(value || '').toLowerCase()));
}

function nameOf(entry) {
  return String(entry?.name || '');
}

function sideUnitFor(name) {
  const lower = String(name || '').toLowerCase();
  if (/\b(?:leg|lunge|squat|calf|step|bridge|thrust|deadlift|glute|hamstring|quad|hip)\b/.test(lower)) return 'leg';
  if (/\b(?:arm|curl|press|row|raise|extension|fly|triceps|bicep|wrist|shrug|kickback|lat|shoulder|chest|delt)\b/.test(lower)) return 'arm';
  return 'side';
}

function isStaticTimedName(lower) {
  if (ISOMETRIC_RE.test(lower)) return !/\bwith\b.*\bisometric\b/i.test(lower);
  if (STATIC_HOLD_RE.test(lower)) return true;
  if (!STATIC_TIMED_RE.test(lower)) return false;
  if (DYNAMIC_TIMED_RE.test(lower)) return false;
  return true;
}

function isSupportBodyweightEntry(entry, eq, lower) {
  if (entry?.bodyweight === true) return true;
  if (eq.has('other') && /\b(?:suspension|suspender|ring\b|rings\b|bosu|stability ball|exercise ball)\b/i.test(lower)) return true;
  return false;
}

function defaultShapeFor(entry, lower) {
  if (entry?.movement === 'carry') return 'distance';
  if (entry?.movement === 'isometric') return 'time';
  if (CARRY_NAME_RE.test(lower) && !/\b(?:lunge|squat|deadlift|march|stretch|pose)\b/i.test(lower)) return 'distance';
  if (isStaticTimedName(lower)) return 'time';
  return 'reps';
}

function sideInference(entry, lower) {
  const movement = String(entry?.movement || '');
  const alternating = ALTERNATING_RE.test(lower) || WALKING_LUNGE_RE.test(lower);
  const oneSide = ONE_ARM_RE.test(lower) || ONE_LEG_RE.test(lower) || UNILATERAL_RE.test(lower)
    || (CONCENTRATION_RE.test(lower) && !DOUBLE_RE.test(lower))
    || SIDE_PLANK_RE.test(lower)
    || SPLIT_OR_LUNGE_RE.test(lower) || movement === 'lunge';
  if (alternating) {
    return { laterality: 'alternating', repEntryDefault: 'per-side', sideUnit: sideUnitFor(entry?.name), unilateral: true };
  }
  if (oneSide) {
    return { laterality: 'unilateral', repEntryDefault: 'per-side', sideUnit: sideUnitFor(entry?.name), unilateral: true };
  }
  return { laterality: 'bilateral', repEntryDefault: 'standard', sideUnit: null, unilateral: false };
}

function externalAssistanceApplies(eq, lower, bodyweight) {
  if (!ASSISTED_RE.test(lower)) return false;
  if (bodyweight) return true;
  // Names like "Dumbbell Assisted Bulgarian Split Squat" or "Barbell Band
  // Assisted Deadlift" remain external-load movements.
  if (['dumbbells', 'kettlebells', 'barbell', 'ezbar', 'smith', 'sled'].some((item) => eq.has(item))) return false;
  return true;
}

function bodyweightModel(entry, lower, eq, shape, sides) {
  const assisted = ASSISTED_RE.test(lower);
  const weighted = WEIGHTED_RE.test(lower);
  const isPull = /\b(?:pull[\s-]?ups?|chin[\s-]?ups?|dips?)\b/i.test(lower);
  const optionalAdded = shape === 'reps' && !assisted;
  const base = {
    loadClass: assisted ? 'assisted-bodyweight' : weighted ? 'weighted-bodyweight' : 'bodyweight-only',
    laterality: sides.laterality,
    sideStructure: (SINGLE_SIDE_RE.test(lower) || SIDE_PLANK_RE.test(lower)) && !ONE_ARM_RE.test(lower) && !ONE_LEG_RE.test(lower) ? 'single-side' : 'paired',
    implementsMovedPerRep: 0,
    weightEntryDefault: 'combined',
    repEntryDefault: sides.repEntryDefault,
    sideUnit: sides.sideUnit,
    defaultShape: shape,
    optionalAddedResistance: assisted ? /\bweighted\b/.test(lower) : optionalAdded,
    supportsAssistance: assisted || (shape === 'reps' && isPull),
    bodyMassAssistance: assisted || (shape === 'reps' && isPull),
    e1rmPolicy: 'suppress',
    modelSource: 'catalogue-rule',
    requiresConfirmation: false,
  };
  if (assisted) {
    // "Assisted" bodyweight rows can still carry explicit added load.
    base.optionalAddedResistance = /\bweighted\b/.test(lower);
  }
  return base;
}

function externalModel(entry, lower, eq, shape, sides) {
  const equipment = eq;
  const onlyBands = equipment.has('bands') && [...equipment].every((value) => value === 'bands');
  const requiresConfirmation = equipment.has('other') || !equipment.size;
  const laterality = sides.laterality;
  const repEntryDefault = sides.repEntryDefault;
  const sideUnit = sides.sideUnit;
  let implementsMovedPerRep = 1;
  let weightEntryDefault = 'combined';
  let sideStructure = SINGLE_SIDE_RE.test(lower) && !ONE_ARM_RE.test(lower) ? 'single-side' : 'paired';
  let confirm = requiresConfirmation;
  let ambiguity = '';

  const dumbbells = equipment.has('dumbbells');
  const kettlebells = equipment.has('kettlebells');
  const barbellLike = equipment.has('barbell') || equipment.has('ezbar') || equipment.has('smith');
  const cableMachine = equipment.has('cables') || equipment.has('machine') || equipment.has('sled') || equipment.has('plates');
  const armCue = ONE_ARM_RE.test(lower);
  const legCue = ONE_LEG_RE.test(lower);
  const alternating = sides.laterality === 'alternating';
  const splitOrLunge = SPLIT_OR_LUNGE_RE.test(lower) || entry?.movement === 'lunge';

  if (dumbbells) {
    if (alternating) {
      const heldPairDuringLegWork = (WALKING_LUNGE_RE.test(lower) || entry?.movement === 'lunge')
        && !ONE_ARM_RE.test(lower) && !SINGLE_IMPLEMENT_RE.test(lower) && !CONCENTRATION_RE.test(lower);
      if (heldPairDuringLegWork) {
        // Walking/alternating lunges use two dumbbells; sides alternate.
        implementsMovedPerRep = 2;
        weightEntryDefault = 'per-implement';
      } else {
        // One implement moves per rep while sides alternate; per-side reps count both sides.
        implementsMovedPerRep = 1;
        weightEntryDefault = 'combined';
      }
      sideStructure = 'paired';
    } else if (armCue) {
      // Explicit one/single arm or hand movement uses one dumbbell, never a pair.
      implementsMovedPerRep = 1;
      weightEntryDefault = 'combined';
      sideStructure = 'paired';
    } else if (UNILATERAL_RE.test(lower) && FARMERS_RE.test(lower)) {
      implementsMovedPerRep = 1;
      weightEntryDefault = 'combined';
    } else if (FARMERS_RE.test(lower)) {
      implementsMovedPerRep = 2;
      weightEntryDefault = 'per-implement';
      sideStructure = 'paired';
    } else if (SINGLE_IMPLEMENT_RE.test(lower) || SUITCASE_RE.test(lower)
      || (CONCENTRATION_RE.test(lower) && !DOUBLE_RE.test(lower))) {
      implementsMovedPerRep = 1;
      weightEntryDefault = 'combined';
      sideStructure = SINGLE_SIDE_RE.test(lower) ? 'single-side' : 'paired';
    } else if (DOUBLE_RE.test(lower)) {
      // Double/Two Arm explicitly names a pair (including double concentration).
      implementsMovedPerRep = 2;
      weightEntryDefault = 'per-implement';
      sideStructure = 'paired';
    } else if (legCue || splitOrLunge) {
      // Unilateral leg work with dumbbells normally holds two implements, but
      // single-leg hinges/calf raises/hip thrusts commonly hold one. Goblet,
      // arm, and suitcase cues were resolved before this branch.
      if (SINGLE_IMPLEMENT_LEG_RE.test(lower) && legCue) {
        implementsMovedPerRep = 1;
        weightEntryDefault = 'combined';
      } else {
        implementsMovedPerRep = 2;
        weightEntryDefault = 'per-implement';
      }
      sideStructure = 'paired';
      if (legCue && /\b(?:squat|step[\s-]?up)\b/i.test(lower) && !/\b(?:split\s+squat|bulgarian)\b/i.test(lower)) {
        confirm = true;
        ambiguity = 'one-leg dumbbell squat/step-up: confirm one or two dumbbells';
      }
    } else {
      // Bilateral dumbbell movement: one dumbbell in each hand entered per hand.
      implementsMovedPerRep = 2;
      weightEntryDefault = 'per-implement';
      sideStructure = 'paired';
    }
  } else if (kettlebells) {
    if (alternating) {
      implementsMovedPerRep = DOUBLE_RE.test(lower) ? 2 : 1;
      weightEntryDefault = DOUBLE_RE.test(lower) ? 'per-implement' : 'combined';
      sideStructure = 'paired';
    } else if (armCue || UNILATERAL_RE.test(lower)) {
      implementsMovedPerRep = 1;
      weightEntryDefault = 'combined';
      sideStructure = 'paired';
    } else if (FARMERS_RE.test(lower)) {
      implementsMovedPerRep = 2;
      weightEntryDefault = 'per-implement';
      sideStructure = 'paired';
    } else if (DOUBLE_RE.test(lower)) {
      implementsMovedPerRep = 2;
      weightEntryDefault = 'per-implement';
      sideStructure = 'paired';
    } else {
      implementsMovedPerRep = 1;
      weightEntryDefault = 'combined';
      sideStructure = 'paired';
      if (/\b(?:front\s+squat|front\s+rack)\b/i.test(lower) && !/\bsingle\b/i.test(lower)) {
        confirm = true;
        ambiguity = 'kettlebell front squat/rack: confirm one kettlebell or a pair';
      } else if (entry?.movement === 'carry' && /\boverhead\s+carry\b/i.test(lower) && !/\bsingle\s+arm\b/i.test(lower)) {
        confirm = true;
        ambiguity = 'kettlebell overhead carry: confirm one kettlebell or a pair';
      }
    }
  } else if (barbellLike) {
    implementsMovedPerRep = 1;
    weightEntryDefault = 'combined';
    sideStructure = SINGLE_SIDE_RE.test(lower) ? 'single-side' : 'paired';
  } else if (cableMachine || equipment.has('bands')) {
    implementsMovedPerRep = 1;
    weightEntryDefault = 'combined';
    sideStructure = SINGLE_SIDE_RE.test(lower) ? 'single-side' : 'paired';
  } else if (equipment.has('dumbbells') || equipment.has('kettlebells')) {
    implementsMovedPerRep = 1;
    weightEntryDefault = 'combined';
  }

  // Bands-only resistance work defaults to the separate banded mode; equipment
  // with a primary external implement (e.g. barbell + band) stays weighted.
  const defaultLoadMode = onlyBands ? 'banded' : undefined;

  return {
    loadClass: 'external-load',
    laterality,
    sideStructure,
    implementsMovedPerRep,
    weightEntryDefault,
    repEntryDefault,
    sideUnit,
    defaultShape: shape,
    optionalAddedResistance: false,
    supportsAssistance: false,
    bodyMassAssistance: false,
    e1rmPolicy: 'suppress',
    modelSource: 'catalogue-rule',
    requiresConfirmation: confirm,
    ...(ambiguity ? { requiresConfirmationReason: ambiguity } : {}),
    ...(defaultLoadMode ? { defaultLoadMode } : {}),
  };
}

/**
 * Build the deterministic catalogue-rule model for a metadata-only entry.
 * Explicit reviewed overrides bypass the generic rules.
 * @param {any} entry
 */
export function generateCatalogueLoadModel(entry) {
  const override = REVIEWED_CLASSIFICATION_OVERRIDES[entry?.id];
  if (override) return { ...override };
  const eq = equipmentOf(entry);
  const name = nameOf(entry);
  const lower = name.toLowerCase();
  const shape = defaultShapeFor(entry, lower);
  const sides = sideInference(entry, lower);
  const bodyweight = entry?.bodyweight === true || eq.has('bodyweight')
    || isSupportBodyweightEntry(entry, eq, lower)
    || (eq.has('pullupbar') && !eq.has('plates'));
  const externalPrimary = ['dumbbells', 'kettlebells', 'barbell', 'ezbar', 'smith', 'sled'].some((item) => eq.has(item));
  const assistedBodyweight = externalAssistanceApplies(eq, lower, bodyweight);

  if (assistedBodyweight) {
    const model = bodyweightModel(entry, lower, eq, shape, sides);
    model.loadClass = 'assisted-bodyweight';
    model.supportsAssistance = true;
    model.bodyMassAssistance = true;
    model.optionalAddedResistance = /\bweighted\b/.test(lower);
    return model;
  }
  if (bodyweight) return bodyweightModel(entry, lower, eq, shape, sides);

  // Equipment-less/unknown custom catalogue entries still use external-load
  // fallback with explicit review rather than silently zeroing.
  if (!externalPrimary && !eq.has('cables') && !eq.has('machine') && !eq.has('bands') && !eq.has('plates') && !eq.has('other')) {
    const model = externalModel(entry, lower, eq, shape, sides);
    model.requiresConfirmation = true;
    model.requiresConfirmationReason = model.requiresConfirmationReason || 'unrecognised equipment metadata';
    return model;
  }
  return externalModel(entry, lower, eq, shape, sides);
}

/**
 * Classify a resolved entry + model into one primary category and capability
 * flags while keeping every convention dimension explicit.
 * @param {any} entry
 * @param {any} model
 */
export function classifyLoadEntry(entry, model) {
  const eq = equipmentOf(entry);
  const name = nameOf(entry);
  const lower = name.toLowerCase();
  const tags = new Set();
  const shape = model?.defaultShape || 'reps';
  const loadClass = model?.loadClass || 'external-load';
  const laterality = model?.laterality || 'bilateral';
  const implementsMoved = Number(model?.implementsMovedPerRep) || 0;
  const weightEntry = model?.weightEntryDefault || model?.weightEntry || 'combined';
  const repEntry = model?.repEntryDefault || model?.repEntry || (laterality !== 'bilateral' ? 'per-side' : 'standard');
  const sideStructure = model?.sideStructure || 'paired';
  const sideLogging = model?.sideLogging === 'independent' ? 'independent' : 'paired';
  const e1rmPolicy = model?.e1rmPolicy || 'suppress';
  const externalLoadEligible = loadClass === 'external-load'
    || (model?.optionalAddedResistance === true && (loadClass === 'bodyweight-only' || loadClass === 'weighted-bodyweight'));
  const sidesPerformed = laterality === 'bilateral' ? 'both' : laterality === 'alternating' ? 'alternating-sides' : 'one-side-per-set';

  tags.add(loadClass);
  tags.add(shape);
  if (weightEntry === 'combined') tags.add('combined-entry');
  if (weightEntry === 'per-implement' && implementsMoved > 1) tags.add('per-hand-pair');
  if (implementsMoved === 1) tags.add('single-implement');
  if (implementsMoved > 1) tags.add('multi-implement');
  if (laterality !== 'bilateral') tags.add(laterality);
  if (laterality !== 'bilateral' && sideStructure === 'paired') {
    tags.add('independent-left-right-capable');
    tags.add('independent-left-right');
  }
  if (sideLogging === 'independent') tags.add('independent-left-right');
  if (model?.optionalAddedResistance) tags.add('added-resistance-capable');
  if (model?.supportsAssistance) tags.add('assistance-capable');
  if (model?.defaultLoadMode === 'banded' || model?.loadMode === 'banded') tags.add('banded');
  if (repEntry === 'per-side') tags.add('rep-entry-per-side');
  if (repEntry === 'standard') tags.add('rep-entry-standard');
  for (const item of eq) tags.add(`equipment-${item}`);
  if (PLATE_LOADED_RE.test(lower)) tags.add('plate-loaded');
  if (shape === 'time') tags.add('timed-shape');
  if (shape === 'distance') tags.add('distance-shape');

  let category;
  if (sideLogging === 'independent') category = 'independent-left-right';
  else if (shape === 'time') category = 'timed-hold';
  else if (shape === 'distance') category = 'loaded-carry';
  else if (loadClass === 'assisted-bodyweight') category = 'assisted-exercise';
  else if (loadClass === 'weighted-bodyweight') category = 'added-weight-bodyweight';
  else if (loadClass === 'bodyweight-only') category = 'bodyweight';
  else if (model?.defaultLoadMode === 'banded' && onlyEquipment(eq, 'bands')) category = 'resistance-bands';
  else if (eq.has('dumbbells')) {
    if (laterality === 'alternating') category = 'alternating-repetitions';
    else if (laterality === 'unilateral') category = 'unilateral-dumbbell';
    else if (implementsMoved > 1) category = 'paired-dumbbells-per-implement';
    else category = 'single-dumbbell';
  } else if (eq.has('barbell') || eq.has('ezbar')) category = 'barbell-ezbar-combined';
  else if (eq.has('kettlebells')) category = 'kettlebell';
  else if (eq.has('cables') || eq.has('machine') || eq.has('sled')) {
    category = PLATE_LOADED_RE.test(lower) ? 'plate-loaded-machine' : 'cable-machine-stack';
  } else if (eq.has('bands')) category = 'resistance-bands';
  else if (eq.has('other') || eq.size === 0) category = 'other-supported-equipment';
  else category = 'combined-weight-entry';

  return {
    category,
    label: classificationLabel(category),
    tags: [...tags],
    equipment: [...eq],
    shape,
    loadClass,
    laterality,
    sideStructure,
    sideLogging,
    sidesPerformed,
    independentSideCompletion: sideLogging === 'independent',
    implementsMovedPerRep: implementsMoved,
    weightEntry,
    repEntry,
    sideUnit: model?.sideUnit ?? null,
    externalLoadEligible,
    e1rmPolicy,
    e1rmEligibleByDefault: e1rmPolicy !== 'suppress',
    defaultLoadMode: model?.defaultLoadMode || (loadClass === 'external-load' ? 'weighted' : loadClass === 'assisted-bodyweight' ? 'assisted' : 'bodyweight'),
    requiresConfirmation: model?.requiresConfirmation === true,
    ambiguityReason: model?.requiresConfirmation === true ? (model?.requiresConfirmationReason || 'ambiguous loading convention') : '',
  };
}

function onlyEquipment(set, item) {
  return set.has(item) && [...set].every((value) => value === item);
}
