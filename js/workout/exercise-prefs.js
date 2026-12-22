// @ts-check
// =============================================================================
// EXERCISE PREFERENCES — the durable key/read/write primitives.
//
// Kept separate from exercise-config.js so the pure load-model metadata reader
// can merge saved per-exercise conventions without creating an import cycle
// through the UI-facing load-mode helpers.
// =============================================================================
import { resolveExercise } from '../exercises/catalog.js';

/** Stable key that follows catalogue alias resolution. */
export function exerciseConfigKey(name) {
  const canonical = resolveExercise(name);
  if (canonical?.id) return `id:${canonical.id}`;
  return `name:${String(name || '').trim().toLowerCase()}`;
}

/** Durable preferences for one exercise; never returns a shared object. */
export function getExercisePrefs(state, name) {
  const prefs = state?.settings?.exercisePrefs;
  const value = prefs?.[exerciseConfigKey(name)];
  return value && typeof value === 'object' ? { ...value } : {};
}

/** Mutate one preference. `undefined`/'' removes the key. */
export function setExercisePref(state, name, patch = {}) {
  if (!state) return false;
  if (!state.settings) state.settings = {};
  if (!state.settings.exercisePrefs || typeof state.settings.exercisePrefs !== 'object') {
    state.settings.exercisePrefs = {};
  }
  const key = exerciseConfigKey(name);
  const current = state.settings.exercisePrefs[key] && typeof state.settings.exercisePrefs[key] === 'object'
    ? { ...state.settings.exercisePrefs[key] }
    : {};
  for (const [field, value] of Object.entries(patch)) {
    if (value == null || value === '') delete current[field];
    else current[field] = value;
  }
  if (Object.keys(current).length) state.settings.exercisePrefs[key] = current;
  else delete state.settings.exercisePrefs[key];
  return true;
}
