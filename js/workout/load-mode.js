// Pure load-mode policy for exercises whose resistance can be body mass,
// added weight, band assistance, or the band ITSELF. `w` remains the effective
// moved load consumed by existing volume/strength readers; `band` records which
// band, and `loadMode` records which of the two opposite jobs it is doing.
//
// A band does two opposite things and the code only ever implemented one:
//
//   ASSIST  — a pull-up with a band is EASIER. Load = bodyweight − band.
//   RESIST  — a triceps pushdown with a band is the band. Load = band.
//
// Classification comes from the exercise load model (metadata + athlete
// preferences), never from "it is bodyweight, therefore a band assists". A
// push-up/plank/squat without `supportsAssistance` treats a band as resistance.

import { resolveExercise } from '../exercises/catalog.js';
import {
  bandRoleForModel, catalogueLoadModel, defaultLoadModeForModel, exerciseLoadModelForState,
  mergeLoadModel, resolveLoadModeForModel, supportedLoadModesForModel,
} from '../exercises/load-model.js';
import { getExercisePrefs } from './exercise-prefs.js';

// Legacy fallback for uncatalogued aliases/imported names. Catalogue metadata
// is the primary classification (e.g. Reverse Crunch / Plank are bodyweight).
const BODYWEIGHT_PATTERN = /\b(?:pull[ -]?ups?|chin[ -]?ups?|(?:chest |tricep )?dips?|push[ -]?ups?)\b/i;

// The conservative model for an uncatalogued bodyweight-like alias. It does
// not claim assistance support: a band on an unknown push-up-like alias resists.
const LEGACY_BODYWEIGHT_ALIAS_MODEL = Object.freeze({
  loadClass: 'bodyweight-only',
  laterality: 'bilateral',
  sideStructure: 'paired',
  implementsMovedPerRep: 0,
  weightEntryDefault: 'combined',
  repEntryDefault: 'standard',
  sideUnit: null,
  defaultShape: 'reps',
  optionalAddedResistance: true,
  supportsAssistance: false,
  bodyMassAssistance: false,
  e1rmPolicy: 'suppress',
  modelSource: 'generated-default',
  requiresConfirmation: false,
});

/**
 * Effective load model for an exercise name + app state. Catalogue metadata is
 * authoritative for known entries; saved athlete `loadModel` prefs override it.
 * Uncatalogued bodyweight-like aliases keep the legacy conservative fallback.
 * @param {string} exerciseName
 * @param {{ settings?: any }|null} [state]
 */
export function loadModelForExercise(exerciseName, state = null) {
  const name = String(exerciseName || '');
  const known = !!resolveExercise(name);
  if (known) {
    return state ? exerciseLoadModelForState(name, state) : catalogueLoadModel(name);
  }
  const base = BODYWEIGHT_PATTERN.test(name)
    ? LEGACY_BODYWEIGHT_ALIAS_MODEL
    : catalogueLoadModel(name);
  if (!state) return base;
  return mergeLoadModel(base, getExercisePrefs(state, name).loadModel);
}

/**
 * Effective model for one row: the exercise/setup model plus any explicit
 * per-set/prescribed convention override (for example an imported plan's
 * independent-side or per-hand setting). Completed rows still read their frozen
 * snapshot through the calculator; this supplies display and new-set behaviour.
 */
export function loadModelForSet(exerciseName, state = null, set = null) {
  const base = loadModelForExercise(exerciseName, state);
  return set?.loadModel && typeof set.loadModel === 'object'
    ? mergeLoadModel(base, set.loadModel)
    : base;
}

export function isBodyweightExercise(name, state = null) {
  return loadModelForExercise(name, state).loadClass !== 'external-load';
}

/**
 * Whether a row in this load mode owns an editable weight/added-load field.
 * Bodyweight and assisted rows never require a weight; added resistance (the
 * existing Weighted mode) and band resistance own a numeric load field.
 * @param {string} loadMode
 * @param {string} [_loadClass]
 */
export function loadModeShowsWeight(loadMode, _loadClass = 'external-load') {
  return loadMode === 'weighted' || loadMode === 'banded';
}

/**
 * Which job the band is doing on this exercise: metadata-driven.
 * @param {string} exerciseName
 * @param {{ settings?: any }|null} [state]
 * @returns {'assist'|'resist'}
 */
export function bandRole(exerciseName, state = null) {
  return bandRoleForModel(loadModelForExercise(exerciseName, state));
}

/** Load controls this exercise supports (metadata + athlete prefs). */
export function supportedLoadModes(exerciseName, state = null) {
  return supportedLoadModesForModel(loadModelForExercise(exerciseName, state));
}

/** Default load mode for a new row of this exercise. */
export function defaultLoadMode(exerciseName, state = null) {
  return defaultLoadModeForModel(loadModelForExercise(exerciseName, state));
}

/**
 * Effective load mode for a stored/display row. Explicit stored modes remain
 * historical facts; legacy flags and metadata resolve the rest.
 * @param {any} set
 * @param {string} [exerciseName]
 * @param {{ settings?: any }|null} [state]
 */
export function resolvedLoadMode(set, exerciseName = '', state = null) {
  return resolveLoadModeForModel(set, loadModelForSet(exerciseName, state, set));
}

export const DEFAULT_BAND_WEIGHTS = Object.freeze({ L: 10, M: 20, H: 30 });

/**
 * Effective configured band weights: every configured positive weight wins,
 * otherwise the product default for that tier. Accepts app state or a settings
 * object so callers share one convention instead of falling back to zero.
 * @param {any} stateOrSettings
 * @returns {{ L: number, M: number, H: number }}
 */
export function effectiveBandWeights(stateOrSettings = null) {
  const settings = stateOrSettings?.settings && typeof stateOrSettings.settings === 'object'
    ? stateOrSettings.settings
    : stateOrSettings;
  const configured = settings?.bandWeights && typeof settings.bandWeights === 'object'
    ? settings.bandWeights : {};
  const out = {};
  for (const band of ['L', 'M', 'H']) {
    const value = Number(configured[band]);
    out[band] = Number.isFinite(value) && value > 0 ? value : DEFAULT_BAND_WEIGHTS[band];
  }
  return out;
}

function positive(value, fallback = 0) {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * The athlete's mass, or null when it is genuinely unknown.
 *
 * There is no default. A hardcoded 75 kg used to stand in whenever no body
 * weight had been logged, which silently recorded a stranger's mass as the
 * athlete's load on every bodyweight and band-assisted set — and then fed it
 * into volume, PRs and the Hybrid Score as if it were measured. An empty
 * weight the athlete fills in is worth more than a confident wrong number.
 */
function knownMass(bodyweight) {
  const n = Number.parseFloat(bodyweight);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function applyLoadMode(set, mode, { bodyweight = null, bandWeights = {} } = {}) {
  const next = { ...(set || {}) };
  delete next.bw;
  delete next.band;
  next.loadMode = mode;

  const mass = knownMass(bodyweight);
  if (mode === 'bodyweight') {
    next.bw = true;
    // Still a bodyweight set; we just decline to guess what it weighed.
    next.w = mass == null ? '' : String(mass);
  } else if (mode === 'assisted') {
    next.band = set?.band || 'M';
    const assistance = positive(bandWeights[next.band], 0);
    next.w = mass == null ? '' : String(Math.max(0, mass - assistance));
  } else {
    next.loadMode = 'weighted';
    next.w = '';
  }
  return next;
}

export function applyBandAssistance(set, band, { bodyweight = null, bandWeights = {} } = {}) {
  const mass = knownMass(bodyweight);
  const assistance = positive(bandWeights?.[band], 0);
  const next = {
    ...(set || {}),
    loadMode: 'assisted',
    band,
    w: mass == null ? '' : String(Math.max(0, mass - assistance)),
  };
  delete next.bw;
  return next;
}

/**
 * The band IS the load. No body mass involved — a pushdown does not lift you.
 */
export function applyBandResistance(set, band, { bandWeights = {} } = {}) {
  const next = {
    ...(set || {}),
    loadMode: 'banded',
    band,
    w: String(positive(bandWeights?.[band], 0)),
  };
  delete next.bw;
  return next;
}

/**
 * Apply a band to a set, using whichever role the exercise calls for.
 *
 * The single entry point the cockpit should use: picking assistance vs
 * resistance is a property of the EXERCISE metadata (+ athlete prefs), not
 * something a caller should have to remember.
 *
 * @param {any} set
 * @param {string} band 'L' | 'M' | 'H'
 * @param {{exercise?:string, bodyweight?:number, bandWeights?:Record<string,number>, state?:any}} ctx
 */
export function applyBandLoad(set, band, { exercise = '', bodyweight = null, bandWeights = {}, state = null } = {}) {
  return bandRole(exercise, state) === 'assist'
    ? applyBandAssistance(set, band, { bodyweight, bandWeights })
    : applyBandResistance(set, band, { bandWeights });
}
