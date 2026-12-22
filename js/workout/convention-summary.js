// @ts-check
// =============================================================================
// CONVENTION SUMMARY — plain-language loading convention labels and examples.
//
// One pure owner for explaining what the athlete enters on a new set. Existing
// completed sets keep their frozen calculation snapshot (`setConventionLabels`
// in set-utils.js); this module describes the effective exercise/setup model
// for future sets without ever reading or rewriting history.
// =============================================================================
import {
  LOAD_CLASSES, LATERALITIES, REP_ENTRIES, SIDE_LOGGING, WEIGHT_ENTRIES,
} from './set-conventions.js';
import { validLoadModelFields } from './set-conventions.js';

const SIDE_UNIT_LABEL = Object.freeze({ leg: 'leg', arm: 'arm', side: 'side' });

/** Display values for a model (catalogue default field names included). */
export function conventionModelView(model = {}) {
  const loadClass = LOAD_CLASSES.includes(model.loadClass) ? model.loadClass : 'external-load';
  const laterality = LATERALITIES.includes(model.laterality) ? model.laterality : 'bilateral';
  const unilateral = laterality !== 'bilateral';
  const sideStructure = unilateral && model.sideStructure === 'single-side' ? 'single-side' : 'paired';
  const implementsMovedPerRep = Math.max(0, Math.min(8, Math.round(Number(model.implementsMovedPerRep) || 0)));
  const weightEntry = WEIGHT_ENTRIES.includes(model.weightEntryDefault)
    ? model.weightEntryDefault
    : (WEIGHT_ENTRIES.includes(model.weightEntry) ? model.weightEntry : (implementsMovedPerRep > 1 ? 'per-implement' : 'combined'));
  const repEntry = unilateral
    ? (REP_ENTRIES.includes(model.repEntryDefault)
      ? model.repEntryDefault
      : (REP_ENTRIES.includes(model.repEntry) ? model.repEntry : 'per-side'))
    : 'standard';
  const sideUnit = unilateral && ['leg', 'arm', 'side'].includes(model.sideUnit) ? model.sideUnit : null;
  const sideLogging = unilateral && sideStructure === 'paired' && model.sideLogging === 'independent'
    ? 'independent' : 'paired';
  return {
    loadClass,
    laterality,
    sideStructure,
    implementsMovedPerRep,
    weightEntry,
    repEntry: repEntry === 'standard' ? 'standard' : repEntry,
    sideUnit,
    sideLogging,
    defaultShape: ['reps', 'time', 'distance'].includes(model.defaultShape) ? model.defaultShape : 'reps',
    optionalAddedResistance: model.optionalAddedResistance === true,
    supportsAssistance: model.supportsAssistance === true,
    bodyMassAssistance: model.bodyMassAssistance === true,
    e1rmPolicy: ['external', 'per-side-external', 'suppress'].includes(model.e1rmPolicy) ? model.e1rmPolicy : 'suppress',
    requiresConfirmation: model.requiresConfirmation === true,
  };
}

/** Compact labels matching set-utils' frozen convention vocabulary. */
export function conventionLabelsForModel(model = {}, unit = 'kg') {
  const view = conventionModelView(model);
  const weightSuffix = view.loadClass === 'external-load' && view.implementsMovedPerRep > 1
    ? (view.weightEntry === 'per-implement' ? ' each' : ' total')
    : '';
  const repsSuffix = view.repEntry === 'per-side' ? `/${SIDE_UNIT_LABEL[view.sideUnit] || 'side'}` : '';
  return {
    weight: `${unit}${weightSuffix}`,
    reps: view.repEntry === 'total' ? 'Total reps' : `Reps${repsSuffix}`,
    weightSuffix,
    repsSuffix,
    sides: view.sideLogging === 'independent' ? 'L/R separate' : null,
  };
}

/** One quiet line for the active card, e.g. `kg each · Reps/leg · L/R separate`. */
export function conventionCardSummary(exerciseName, model = {}, unit = 'kg') {
  const view = conventionModelView(model);
  const labels = conventionLabelsForModel(view, unit);
  if (view.loadClass !== 'external-load') {
    if (view.loadClass === 'assisted-bodyweight') {
      return view.supportsAssistance
        ? 'Assist load · not counted as volume'
        : 'Bodyweight · not counted as volume';
    }
    if (view.supportsAssistance && view.optionalAddedResistance) return 'Bodyweight or added load · no body mass in volume';
    if (view.optionalAddedResistance && view.loadClass === 'weighted-bodyweight') return 'Optional added load · never body mass in volume';
    return view.defaultShape === 'time' ? 'Bodyweight hold · time only' : 'Bodyweight · reps only';
  }
  const bits = [];
  if (view.implementsMovedPerRep > 1) bits.push(labels.weight);
  if (view.laterality !== 'bilateral') bits.push(labels.reps);
  if (view.sideLogging === 'independent') bits.push('L/R separate');
  if (view.requiresConfirmation) bits.push('confirm to calculate');
  return bits.join(' · ');
}

/**
 * Plain-language explanation of how entries become work. Deliberately avoids
 * "tonnage"/"cohort" jargon in primary controls.
 */
export function conventionExplanation(exerciseName, model = {}, unit = 'kg') {
  const view = conventionModelView(model);
  const labels = conventionLabelsForModel(view, unit);
  const sideWord = SIDE_UNIT_LABEL[view.sideUnit] || 'side';
  if (view.requiresConfirmation && view.loadClass === 'external-load') {
    return 'This catalogue entry needs its loading convention confirmed before sets are calculated. Choose what one entered weight means, then save.';
  }
  if (view.loadClass === 'assisted-bodyweight') {
    return view.supportsAssistance
      ? `Enter the assistance amount (for example 20 ${unit} of band or machine help). Assistance is recorded but never counted as lifted volume, and body mass is never added.`
      : `Enter the assistance amount. Body mass is never added to volume.`;
  }
  if (view.loadClass === 'bodyweight-only') {
    return view.defaultShape === 'time'
      ? 'No weight is needed. Enter the hold time; body mass is never added to volume.'
      : 'No weight is needed. Enter repetitions only; body mass is never added to volume.';
  }
  if (view.loadClass === 'weighted-bodyweight') {
    return 'Enter only the added external load (for example 10 kg in a dip belt); body mass is not counted in volume. Leave the load blank or choose Bodyweight for unweighted sets.';
  }
  if (view.sideLogging === 'independent') {
    const label = view.weightEntry === 'per-implement' && view.implementsMovedPerRep > 1
      ? `Enter the weight of one implement (for example 20 ${unit} per hand)`
      : `Enter the load (${unit})`;
    return `${label} for each side row. Record left and right separately; each side keeps its own weight, reps and effort, and only completed sides count.`;
  }
  if (view.implementsMovedPerRep <= 1) {
    if (view.laterality === 'bilateral') {
      return `Enter the weight shown on the single load (${unit}) and the total repetitions.`;
    }
    if (view.repEntry === 'total') {
      return `Enter the single-implement load (${unit}) on the working side and total reps across both sides; volume counts one side per rep.`;
    }
    return `Enter the load on the working side (for example 30 ${unit} on a single-arm row) and reps per ${sideWord}; a paired set counts both sides as 2 × 30 × 10 = 600 ${unit}.`;
  }
  if (view.weightEntry === 'per-implement') {
    const base = `Enter the weight of one implement (for example 20 ${unit} per dumbbell or per hand).`;
    if (view.laterality === 'bilateral') {
      return `${base} A pair counts ${view.implementsMovedPerRep} × 20 × 10 = ${view.implementsMovedPerRep * 20 * 10} ${unit} for 10 reps.`;
    }
    return `${base} Enter reps per ${sideWord}. A paired set counts both sides and both implements: 2 sides × ${view.implementsMovedPerRep} × 20 × 10 = ${2 * view.implementsMovedPerRep * 20 * 10} ${unit}.`;
  }
  const base = `Enter the combined weight of both implements (for example 40 ${unit} total for a pair).`;
  if (view.laterality === 'bilateral') {
    return `${base} 40 × 10 reps = 400 ${unit}; the pair is already included and is not doubled again.`;
  }
  return `${base} Enter reps per ${sideWord}; both sides count, so 2 sides × 40 × 10 = 800 ${unit} (the pair is not doubled again).`;
}

/** Strip unknown keys and clamp the editable convention fields. */
export function normalizeConventionPrefs(patch = {}) {
  const clean = validLoadModelFields(patch);
  const out = { ...clean };
  if (out.loadClass && !LOAD_CLASSES.includes(out.loadClass)) delete out.loadClass;
  if (out.laterality && !LATERALITIES.includes(out.laterality)) delete out.laterality;
  if (out.sideStructure && !['paired', 'single-side'].includes(out.sideStructure)) delete out.sideStructure;
  if (out.weightEntry && !WEIGHT_ENTRIES.includes(out.weightEntry)) delete out.weightEntry;
  if (out.repEntry && !REP_ENTRIES.includes(out.repEntry)) delete out.repEntry;
  if (out.sideLogging && !SIDE_LOGGING.includes(out.sideLogging)) delete out.sideLogging;
  return out;
}

/**
 * Normalize a full editable convention draft against the effective model so
 * the stored override is always internally coherent and calculation-valid.
 */
export function coherentConventionDraft(model = {}, patch = {}) {
  const base = conventionModelView(model);
  const next = { ...base, ...normalizeConventionPrefs(patch) };
  if (next.loadClass === 'external-load') {
    next.implementsMovedPerRep = Math.max(1, Math.min(8, Math.round(Number(next.implementsMovedPerRep) || 1)));
    next.optionalAddedResistance = false;
    if (next.laterality === 'bilateral') {
      next.sideStructure = 'paired';
      next.repEntry = 'total';
      next.sideUnit = null;
      next.sideLogging = 'paired';
    } else if (next.sideStructure === 'single-side') {
      next.sideLogging = 'paired';
    }
    if (next.implementsMovedPerRep <= 1) {
      next.implementsMovedPerRep = 1;
      next.weightEntry = 'combined';
    }
  } else {
    next.implementsMovedPerRep = 0;
    next.weightEntry = 'combined';
    if (next.loadClass === 'assisted-bodyweight') {
      next.supportsAssistance = true;
      next.optionalAddedResistance = false;
      next.e1rmPolicy = 'suppress';
    } else if (next.loadClass === 'weighted-bodyweight') {
      next.optionalAddedResistance = true;
      next.supportsAssistance = false;
      next.e1rmPolicy = 'suppress';
    } else {
      next.optionalAddedResistance = next.optionalAddedResistance === true;
      next.supportsAssistance = false;
      next.e1rmPolicy = 'suppress';
    }
    if (next.laterality === 'bilateral') {
      next.sideStructure = 'paired';
      next.repEntry = 'total';
      next.sideUnit = null;
      next.sideLogging = 'paired';
    } else if (next.sideStructure === 'single-side') {
      next.sideLogging = 'paired';
    }
  }
  return {
    loadClass: next.loadClass,
    laterality: next.laterality,
    sideStructure: next.sideStructure,
    implementsMovedPerRep: next.implementsMovedPerRep,
    weightEntry: next.weightEntry,
    repEntry: next.laterality === 'bilateral'
      ? 'standard'
      : (next.repEntry === 'standard' ? 'per-side' : next.repEntry),
    sideUnit: next.laterality === 'bilateral' ? null : (next.sideUnit || 'side'),
    sideLogging: next.sideLogging === 'independent' ? 'independent' : 'paired',
    defaultShape: next.defaultShape,
    optionalAddedResistance: next.optionalAddedResistance === true,
    supportsAssistance: next.supportsAssistance === true,
    bodyMassAssistance: next.bodyMassAssistance === true,
    e1rmPolicy: next.e1rmPolicy,
  };
}
