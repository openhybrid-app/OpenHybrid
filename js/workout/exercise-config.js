// @ts-check
// =============================================================================
// EXERCISE CONFIG — durable per-exercise preferences.
//
// Rest overrides keep their existing name-keyed `settings.restOverrides` shape
// because the timer engine already reads it. Warm-up mode, note and a private
// reference link are new, optional additions under `settings.exercisePrefs`,
// keyed by canonical ID when the catalogue knows the lift and by a normalised
// name otherwise. Nothing is rewritten; absence means the old behaviour.
// =============================================================================
import { safeExternalHttpUrl } from '../util.js';
import { loadModelForExercise } from './load-mode.js';
import {
  defaultLoadModeForModel, supportedLoadModesForModel,
} from '../exercises/load-model.js';
import { defaultBasisForExercise, normalizeBasis } from './load-basis.js';
import { exerciseConfigKey, getExercisePrefs, setExercisePref } from './exercise-prefs.js';
import { coherentConventionDraft, conventionExplanation, conventionModelView } from './convention-summary.js';

export { exerciseConfigKey, getExercisePrefs, setExercisePref };

export const WARMUP_MODE = Object.freeze({ INHERIT: 'inherit', AUTO: 'auto', OFF: 'off' });

export function getExerciseNote(state, name) {
  return String(getExercisePrefs(state, name).note || '').trim();
}

/**
 * The athlete's private reference URL. Sanitised on READ, so a value that
 * arrived from an old/imported state can never reach an href.
 */
export function getExerciseLink(state, name) {
  return safeExternalHttpUrl(getExercisePrefs(state, name).link);
}

/**
 * Store/clear a reference link. Blank clears it; an invalid non-blank value is
 * refused and leaves the existing link untouched.
 */
export function setExerciseLink(state, name, url) {
  const raw = String(url ?? '').trim();
  const safe = safeExternalHttpUrl(raw);
  if (raw && !safe) return false;
  setExercisePref(state, name, { link: safe || null });
  return true;
}

export function getExerciseWarmupMode(state, name) {
  const mode = getExercisePrefs(state, name).warmup;
  return mode === WARMUP_MODE.AUTO || mode === WARMUP_MODE.OFF ? mode : WARMUP_MODE.INHERIT;
}

/** Per-exercise mode overrides the global switch when set. */
export function shouldAutoWarmup(state, name) {
  const mode = getExerciseWarmupMode(state, name);
  if (mode === WARMUP_MODE.OFF) return false;
  if (mode === WARMUP_MODE.AUTO) return true;
  return state?.settings?.autoWarmupRamp === true;
}

/** Existing rest override for this lift, or null for the default. */
export function getExerciseRestOverride(state, name) {
  const value = state?.settings?.restOverrides?.[name];
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds : null;
}

/** Set/clear the name-keyed rest override used by the timer engine. */
export function setExerciseRestOverride(state, name, seconds) {
  if (!state) return false;
  if (!state.settings) state.settings = {};
  if (!state.settings.restOverrides || typeof state.settings.restOverrides !== 'object') {
    state.settings.restOverrides = {};
  }
  if (seconds == null) delete state.settings.restOverrides[name];
  else state.settings.restOverrides[name] = Math.max(0, Math.min(600, Math.round(Number(seconds) || 0)));
  return true;
}

/** The load mode a NEW row of this exercise starts in. */
export function preferredLoadMode(state, name) {
  const model = loadModelForExercise(name, state);
  const pref = getExercisePrefs(state, name).loadMode;
  if (supportedLoadModesForModel(model).includes(pref)) return pref;
  return defaultLoadModeForModel(model);
}

/** The weight meaning a NEW set of this exercise starts in. */
export function preferredLoadBasis(state, name) {
  const pref = getExercisePrefs(state, name).basis;
  return normalizeBasis(pref || defaultBasisForExercise(name));
}


/**
 * Editable loading convention for future sets (WLC-02/09). Stored on the
 * existing per-exercise preference owner as `loadModel`; completed history is
 * never rewritten because calculations read frozen snapshots.
 */
export function getExerciseConvention(state, name) {
  return conventionModelView(loadModelForExercise(name, state));
}

export function setExerciseConvention(state, name, patch = {}) {
  const current = loadModelForExercise(name, state);
  const next = coherentConventionDraft(current, patch);
  setExercisePref(state, name, { loadModel: next });
  return next;
}

export function resetExerciseConvention(state, name) {
  setExercisePref(state, name, { loadModel: null });
  return conventionModelView(loadModelForExercise(name, state));
}

export function exerciseConventionExplanation(state, name, unit = 'kg') {
  return conventionExplanation(name, loadModelForExercise(name, state), unit);
}
