// @ts-check
// =============================================================================
// CATALOGUE LOAD CLASSIFICATION (js/exercises/load-classification.js)
//
// Pure, deterministic loading-convention rules for imported catalogue entries
// that do not have a hand-reviewed override. The rules use only published
// catalogue metadata (equipment, movement, bodyweight flag) plus explicit name
// cues for single/unilateral/alternating dumbbell work. They never infer a
// pair merely because the word "dumbbell" appears; single-implement and
// per-side movements keep their own conventions. Every entry gets a category
// and capability tags for the catalogue audit report.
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
const ONE_SIDE_RE = /\b(?:one|single)[\s-]?(?:arm|leg|hand|side)\b|\bconcentration\b/i;
const ALTERNATING_RE = /\b(?:alternate|alternating)\b|\bkickback\b/i;
const SINGLE_IMPLEMENT_RE = /\b(?:goblet|pullover)\b/i;
const PAIR_UNILATERAL_MOVEMENT_RE = /\b(?:split squat|bulgarian|reverse lunge|lunge|step[\s-]?up|calf raise|glute bridge|hip thrust|cossack|curtsey|squat)\b/i;
const SINGLE_LEG_DEADLIFT_RE = /\bsingle[\s-]?leg\b.*\b(?:deadlift|romanian)\b|\bromanian\b/i;
const DOUBLE_RE = /\b(?:two[\s-]?arm|double)\b/i;
const PLATE_LOADED_RE = /\bplate[- ]loaded\b|\blever\b.*\bplate\b/i;
const TIMED_RE = /\b(?:plank|side bridge|wall sit|dead hang|plate pinch|isometric|static hold|hollow hold|front lever|back lever)\b|\bhold\s*$/i;

function equipmentOf(entry) {
  return new Set((Array.isArray(entry?.equipment) ? entry.equipment : [])
    .map((value) => String(value || '').toLowerCase()));
}

function nameOf(entry) {
  return String(entry?.name || '');
}

function sideUnitFor(name) {
  const lower = String(name || '').toLowerCase();
  if (/\b(?:leg|lunge|squat|calf|step|bridge|thrust|deadlift)\b/.test(lower)) return 'leg';
  if (/\b(?:arm|curl|press|row|raise|extension|fly|triceps|bicep|wrist|shrug|kickback)\b/.test(lower)) return 'arm';
  return 'side';
}

function defaultShapeFor(entry) {
  if (entry?.movement === 'carry') return 'distance';
  if (entry?.movement === 'isometric' || TIMED_RE.test(nameOf(entry))) return 'time';
  return 'reps';
}

/**
 * Build the deterministic catalogue-rule model for a metadata-only entry.
 * Existing hand-reviewed overrides remain authoritative and bypass this.
 * @param {any} entry
 */
export function generateCatalogueLoadModel(entry) {
  const eq = equipmentOf(entry);
  const name = nameOf(entry);
  const lower = name.toLowerCase();
  const shape = defaultShapeFor(entry);
  const bodyweight = entry?.bodyweight === true || eq.has('bodyweight');

  if (bodyweight) {
    if (ASSISTED_RE.test(lower)) {
      return {
        loadClass: 'assisted-bodyweight',
        laterality: entry?.unilateral === true ? 'unilateral' : 'bilateral',
        sideStructure: 'paired',
        implementsMovedPerRep: 0,
        weightEntryDefault: 'combined',
        repEntryDefault: entry?.unilateral === true ? 'per-side' : 'standard',
        sideUnit: entry?.unilateral === true ? 'side' : null,
        defaultShape: shape,
        optionalAddedResistance: /\bweighted\b/.test(lower),
        supportsAssistance: true,
        bodyMassAssistance: false,
        e1rmPolicy: 'suppress',
        modelSource: 'catalogue-rule',
        requiresConfirmation: false,
      };
    }
    if (WEIGHTED_RE.test(lower)) {
      return {
        loadClass: 'weighted-bodyweight',
        laterality: entry?.unilateral === true ? 'unilateral' : 'bilateral',
        sideStructure: 'paired',
        implementsMovedPerRep: 0,
        weightEntryDefault: 'combined',
        repEntryDefault: entry?.unilateral === true ? 'per-side' : 'standard',
        sideUnit: entry?.unilateral === true ? 'side' : null,
        defaultShape: shape,
        optionalAddedResistance: true,
        supportsAssistance: false,
        bodyMassAssistance: false,
        e1rmPolicy: 'suppress',
        modelSource: 'catalogue-rule',
        requiresConfirmation: false,
      };
    }
    const supportsAssistance = shape === 'reps' && /\b(?:pull[\s-]?ups?|chin[\s-]?ups?|dips?)\b/i.test(lower);
    return {
      loadClass: 'bodyweight-only',
      laterality: entry?.unilateral === true ? 'unilateral' : 'bilateral',
      sideStructure: 'paired',
      implementsMovedPerRep: 0,
      weightEntryDefault: 'combined',
      repEntryDefault: entry?.unilateral === true ? 'per-side' : 'standard',
      sideUnit: entry?.unilateral === true ? 'side' : null,
      defaultShape: shape,
      optionalAddedResistance: shape === 'reps',
      supportsAssistance,
      bodyMassAssistance: supportsAssistance,
      e1rmPolicy: 'suppress',
      modelSource: 'catalogue-rule',
      requiresConfirmation: false,
    };
  }

  if (ASSISTED_RE.test(lower)) {
    return {
      loadClass: 'assisted-bodyweight',
      laterality: 'bilateral',
      sideStructure: 'paired',
      implementsMovedPerRep: 0,
      weightEntryDefault: 'combined',
      repEntryDefault: 'standard',
      sideUnit: null,
      defaultShape: shape,
      optionalAddedResistance: /\bweighted\b/.test(lower),
      supportsAssistance: true,
      bodyMassAssistance: false,
      e1rmPolicy: 'suppress',
      modelSource: 'catalogue-rule',
      requiresConfirmation: false,
    };
  }

  const nonBandEquipment = [...eq].filter((value) => value !== 'bands');
  const onlyBands = eq.has('bands') && nonBandEquipment.length === 0;
  const alternating = ALTERNATING_RE.test(lower) && !DOUBLE_RE.test(lower);
  const oneSide = ONE_SIDE_RE.test(lower);
  const singleCue = SINGLE_IMPLEMENT_RE.test(lower);
  const sideUnit = sideUnitFor(name);

  let implementsMovedPerRep = 1;
  let weightEntryDefault = 'combined';
  let laterality = 'bilateral';
  let repEntryDefault = 'standard';
  let resolvedSideUnit = null;
  let sideStructure = 'paired';
  let defaultLoadMode;

  if (eq.has('dumbbells')) {
    if (alternating) {
      implementsMovedPerRep = 1;
      weightEntryDefault = 'combined';
      laterality = 'alternating';
      repEntryDefault = 'per-side';
      resolvedSideUnit = sideUnit;
    } else if (singleCue) {
      implementsMovedPerRep = 1;
      weightEntryDefault = 'combined';
    } else if (DOUBLE_RE.test(lower) && !/double concentration/i.test(lower)) {
      implementsMovedPerRep = 2;
      weightEntryDefault = 'per-implement';
    } else if (oneSide) {
      laterality = 'unilateral';
      repEntryDefault = 'per-side';
      resolvedSideUnit = sideUnit;
      const pairMovement = PAIR_UNILATERAL_MOVEMENT_RE.test(lower) && !SINGLE_LEG_DEADLIFT_RE.test(lower);
      implementsMovedPerRep = pairMovement ? 2 : 1;
      weightEntryDefault = pairMovement ? 'per-implement' : 'combined';
      // Explicitly labelled one-side movements (… — Left / — Right) do not
      // halve or double the other side.
      if (/\b(?:left|right)\b/.test(lower) && !/\b(?:one|single)\s+(?:arm|leg|hand|side)\b.*\b(?:left|right)\b/.test(lower)) {
        sideStructure = 'paired';
      }
    } else {
      // Bilateral dumbbell movement: one implement in each hand.
      implementsMovedPerRep = 2;
      weightEntryDefault = 'per-implement';
    }
  } else if (eq.has('kettlebells')) {
    if (DOUBLE_RE.test(lower)) {
      implementsMovedPerRep = 2;
      weightEntryDefault = 'per-implement';
    }
    if (alternating) {
      laterality = 'alternating';
      repEntryDefault = 'per-side';
      resolvedSideUnit = /\bleg\b/.test(lower) ? 'leg' : 'arm';
    } else if (oneSide) {
      laterality = 'unilateral';
      repEntryDefault = 'per-side';
      resolvedSideUnit = /\bleg\b/.test(lower) ? 'leg' : 'arm';
    }
  } else if (eq.has('barbell') || eq.has('ezbar') || eq.has('smith')) {
    if (alternating) {
      laterality = 'alternating';
      repEntryDefault = 'per-side';
      resolvedSideUnit = sideUnit;
    } else if (oneSide) {
      laterality = 'unilateral';
      repEntryDefault = 'per-side';
      resolvedSideUnit = sideUnit;
    }
  } else if (eq.has('cables') || eq.has('machine')) {
    if (alternating) {
      laterality = 'alternating';
      repEntryDefault = 'per-side';
      resolvedSideUnit = sideUnit;
    } else if (oneSide) {
      laterality = 'unilateral';
      repEntryDefault = 'per-side';
      resolvedSideUnit = sideUnit;
    }
  } else if (eq.has('bands')) {
    defaultLoadMode = 'banded';
  } else if (oneSide || alternating) {
    laterality = alternating ? 'alternating' : 'unilateral';
    repEntryDefault = 'per-side';
    resolvedSideUnit = sideUnit;
  }

  return {
    loadClass: 'external-load',
    laterality,
    sideStructure,
    implementsMovedPerRep,
    weightEntryDefault,
    repEntryDefault,
    sideUnit: resolvedSideUnit,
    defaultShape: shape,
    optionalAddedResistance: false,
    supportsAssistance: false,
    bodyMassAssistance: false,
    e1rmPolicy: 'suppress',
    modelSource: 'catalogue-rule',
    requiresConfirmation: eq.has('other'),
    ...(onlyBands ? { defaultLoadMode: 'banded' } : {}),
  };
}

/**
 * Classify a resolved entry + model into one primary category and capability tags.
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
  const sideStructure = model?.sideStructure || 'paired';

  tags.add(loadClass);
  tags.add(shape);
  if (weightEntry === 'combined') tags.add('combined-entry');
  if (weightEntry === 'per-implement' && implementsMoved > 1) tags.add('per-hand-pair');
  if (implementsMoved === 1) tags.add('single-implement');
  if (laterality !== 'bilateral') tags.add(laterality);
  if (laterality !== 'bilateral' && sideStructure === 'paired') {
    tags.add('independent-left-right-capable');
    tags.add('independent-left-right');
  }
  if (model?.sideLogging === 'independent') tags.add('independent-left-right');
  if (model?.optionalAddedResistance) tags.add('added-resistance-capable');
  if (model?.supportsAssistance) tags.add('assistance-capable');
  if (model?.defaultLoadMode === 'banded' || model?.loadMode === 'banded') tags.add('banded');
  for (const item of eq) tags.add(`equipment-${item}`);
  if (PLATE_LOADED_RE.test(lower)) tags.add('plate-loaded');

  let category;
  if (model?.sideLogging === 'independent') category = 'independent-left-right';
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
  else if (eq.has('cables') || eq.has('machine')) {
    category = PLATE_LOADED_RE.test(lower) ? 'plate-loaded-machine' : 'cable-machine-stack';
  } else if (eq.has('bands')) category = 'resistance-bands';
  else if (eq.has('other') || eq.size === 0) category = 'other-supported-equipment';
  else category = 'combined-weight-entry';

  return {
    category,
    label: classificationLabel(category),
    tags: [...tags],
    equipment: [...eq],
    laterality,
    implementsMovedPerRep: implementsMoved,
    weightEntry,
    sideLogging: model?.sideLogging === 'independent' ? 'independent' : 'paired',
    requiresConfirmation: model?.requiresConfirmation === true,
  };
}

function onlyEquipment(set, item) {
  return set.has(item) && [...set].every((value) => value === item);
}
