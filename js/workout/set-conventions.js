// @ts-check

export const SET_CALC_VERSION = 2;

export const LOAD_CLASSES = Object.freeze(['external-load', 'bodyweight-only', 'weighted-bodyweight', 'assisted-bodyweight']);
export const LATERALITIES = Object.freeze(['bilateral', 'unilateral', 'alternating']);
export const SIDE_STRUCTURES = Object.freeze(['paired', 'single-side']);
export const WEIGHT_ENTRIES = Object.freeze(['per-implement', 'combined']);
export const REP_ENTRIES = Object.freeze(['standard', 'per-side', 'total']);
export const SIDE_UNITS = Object.freeze(['leg', 'arm', 'side']);
export const SET_SHAPES = Object.freeze(['reps', 'time', 'distance']);
export const ESTIMATE_POLICIES = Object.freeze(['external', 'per-side-external', 'suppress']);
export const WORK_LOAD_MODES = Object.freeze(['weighted', 'bodyweight', 'assisted', 'banded']);
export const SIDE_LOGGING = Object.freeze(['paired', 'independent']);

const conventions = {
  loadClass: (value) => LOAD_CLASSES.includes(value),
  laterality: (value) => LATERALITIES.includes(value),
  sideStructure: (value) => SIDE_STRUCTURES.includes(value),
  implementsMovedPerRep: (value) => Number.isInteger(value) && value >= 0 && value <= 8,
  weightEntry: (value) => WEIGHT_ENTRIES.includes(value),
  repEntry: (value) => REP_ENTRIES.includes(value),
  sideUnit: (value) => value === null || SIDE_UNITS.includes(value),
  defaultShape: (value) => SET_SHAPES.includes(value),
  optionalAddedResistance: (value) => typeof value === 'boolean',
  supportsAssistance: (value) => typeof value === 'boolean',
  bodyMassAssistance: (value) => typeof value === 'boolean',
  e1rmPolicy: (value) => ESTIMATE_POLICIES.includes(value),
  sideLogging: (value) => SIDE_LOGGING.includes(value),
  side: (value) => value === 'left' || value === 'right',
};

export function validLoadModelFields(model) {
  return Object.fromEntries(Object.entries(conventions)
    .filter(([field, validate]) => Object.hasOwn(model || {}, field) && validate(model[field]))
    .map(([field]) => [field, model[field]]));
}

export function validCalculationSnapshot(snapshot) {
  if (!snapshot || snapshot.version !== SET_CALC_VERSION || !WORK_LOAD_MODES.includes(snapshot.loadMode)) return false;
  return conventions.loadClass(snapshot.loadClass)
    && conventions.laterality(snapshot.laterality)
    && conventions.sideStructure(snapshot.sideStructure)
    && conventions.implementsMovedPerRep(snapshot.implementsMovedPerRep)
    && conventions.weightEntry(snapshot.weightEntry)
    && conventions.repEntry(snapshot.repEntry)
    && conventions.sideUnit(snapshot.sideUnit)
    && conventions.e1rmPolicy(snapshot.e1rmPolicy)
    && conventions.sideLogging(snapshot.sideLogging)
    && (snapshot.side == null || conventions.side(snapshot.side))
    && (snapshot.sideLogging !== 'independent'
      || (snapshot.sideStructure === 'paired' && snapshot.laterality !== 'bilateral'))
    && (snapshot.laterality !== 'bilateral' || snapshot.repEntry === 'standard');
}
