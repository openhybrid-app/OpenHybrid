// @ts-check
// =============================================================================
// CUSTOM EXERCISE PROFILES (js/exercises/custom-exercises.js)
//
// Optional structured metadata for an athlete's own exercises. Stored on the
// existing preference owner (`settings.exercisePrefs[name:<lower>].custom`) so
// no new storage key or schema migration is introduced. Names remain the stable
// identity used by stored workout keys; renaming keeps previous names as
// history aliases and never rewrites past workouts.
// =============================================================================
import {
  EQUIPMENT, MOVEMENT_PATTERNS, MUSCLES, resolveExercise, sanitizeExerciseName,
} from './catalog.js';
import { getExercisePrefs, setExercisePref } from '../workout/exercise-prefs.js';

export const MAX_CUSTOM_ALIASES = 8;
export const MAX_CUSTOM_NOTES = 600;
export const MAX_CUSTOM_SETUP_NOTES = 400;
export const MAX_CUSTOM_PREVIOUS_NAMES = 12;

export const CUSTOM_LOAD_TYPES = Object.freeze([
  'external-load', 'bodyweight-only', 'weighted-bodyweight', 'assisted-bodyweight',
]);
export const CUSTOM_LOAD_TYPE_LABELS = Object.freeze({
  'external-load': 'External load',
  'bodyweight-only': 'Bodyweight only',
  'weighted-bodyweight': 'Bodyweight + added weight',
  'assisted-bodyweight': 'Assisted bodyweight',
});
export const CUSTOM_RECORDING_TYPES = Object.freeze(['reps', 'time', 'distance']);
export const CUSTOM_RECORDING_TYPE_LABELS = Object.freeze({
  reps: 'Repetitions', time: 'Time / hold', distance: 'Distance',
});

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/** Strip control characters and cap free text (rendered escaped later). */
function cleanText(value, max) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** @param {unknown} raw */
function cleanList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const entry of raw) {
    const name = sanitizeExerciseName(typeof entry === 'string' ? entry : '');
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/**
 * Normalize an untrusted custom profile. Unknown fields are dropped; invalid
 * muscles/equipment/movement are removed rather than guessed.
 * @param {unknown} raw
 */
export function normalizeCustomProfile(raw) {
  const source = isRecord(raw) ? /** @type {any} */ (raw) : {};
  const equipment = [];
  for (const key of Array.isArray(source.equipment) ? source.equipment : []) {
    if (EQUIPMENT.includes(key) && !equipment.includes(key)) equipment.push(key);
  }
  const muscles = {};
  for (const [key, credit] of Object.entries(isRecord(source.muscles) ? source.muscles : {})) {
    if (MUSCLES.includes(key) && [0.25, 0.5, 1].includes(Number(credit))) muscles[key] = Number(credit);
  }
  const movement = MOVEMENT_PATTERNS.includes(source.movement) ? String(source.movement) : '';
  const loadType = CUSTOM_LOAD_TYPES.includes(source.loadType) ? String(source.loadType) : '';
  const recordingType = CUSTOM_RECORDING_TYPES.includes(source.recordingType) ? String(source.recordingType) : '';
  return {
    aliases: cleanList(source.aliases).slice(0, MAX_CUSTOM_ALIASES),
    equipment,
    muscles,
    movement,
    loadType,
    recordingType,
    unilateral: source.unilateral === true,
    notes: cleanText(source.notes, MAX_CUSTOM_NOTES),
    setupNotes: cleanText(source.setupNotes, MAX_CUSTOM_SETUP_NOTES),
    previousNames: cleanList(source.previousNames).slice(0, MAX_CUSTOM_PREVIOUS_NAMES),
    archived: source.archived === true,
  };
}

/** @param {any} state @param {string} name */
export function readCustomExerciseProfile(state, name) {
  const cleaned = sanitizeExerciseName(name);
  if (!cleaned) return normalizeCustomProfile(null);
  const prefs = getExercisePrefs(state, cleaned);
  const profile = normalizeCustomProfile(prefs.custom);
  profile.aliases = profile.aliases.filter((alias) => alias.toLowerCase() !== cleaned.toLowerCase());
  profile.previousNames = profile.previousNames.filter((old) => old.toLowerCase() !== cleaned.toLowerCase());
  return profile;
}

/** Searchable names for a custom exercise: its name, aliases and old names. */
export function customExerciseAliases(state, name) {
  const profile = readCustomExerciseProfile(state, name);
  return [...new Set([...profile.aliases, ...profile.previousNames])];
}

/** @param {any} state @param {string} name */
export function isCustomExerciseArchived(state, name) {
  return readCustomExerciseProfile(state, name).archived === true;
}

/**
 * Persist metadata for an existing custom exercise. Returns the normalized
 * profile; validation failures return null and leave state untouched.
 * @param {any} state @param {string} name @param {Record<string, any>} patch
 */
export function updateCustomExerciseProfile(state, name, patch = {}) {
  const cleaned = sanitizeExerciseName(name);
  if (!cleaned || !state) return null;
  const current = readCustomExerciseProfile(state, cleaned);
  const next = normalizeCustomProfile({ ...current, ...patch });
  next.aliases = next.aliases.filter((alias) => alias.toLowerCase() !== cleaned.toLowerCase());
  const exists = Array.isArray(state.customExercises)
    && state.customExercises.some((entry) => String(entry || '').trim().toLowerCase() === cleaned.toLowerCase());
  if (!exists) return null;
  setExercisePref(state, cleaned, { custom: next });
  return next;
}

/**
 * Rename a custom exercise while preserving every stored workout key and
 * preference. The old name is kept in `previousNames` so history queries and
 * search aliases continue to resolve.
 * @param {any} state
 * @param {string} oldName
 * @param {string} rawNewName
 */
export function renameCustomExercise(state, oldName, rawNewName) {
  const from = sanitizeExerciseName(oldName);
  const to = sanitizeExerciseName(rawNewName);
  if (!state || !from || !to) return { ok: false, reason: 'empty', name: '' };
  if (!Array.isArray(state.customExercises)) state.customExercises = [];
  const index = state.customExercises.findIndex(
    (entry) => sanitizeExerciseName(entry).toLowerCase() === from.toLowerCase(),
  );
  if (index < 0) return { ok: false, reason: 'missing', name: from };
  const catalogue = resolveExercise(to);
  if (catalogue) return { ok: false, reason: 'catalogue', name: catalogue.name };
  if (to.toLowerCase() === from.toLowerCase()) {
    // Case-only change is still a rename for stored display text.
  } else {
    const duplicate = state.customExercises.some((entry, i) =>
      i !== index && sanitizeExerciseName(entry).toLowerCase() === to.toLowerCase());
    if (duplicate) return { ok: false, reason: 'duplicate', name: to };
  }
  const current = readCustomExerciseProfile(state, from);
  const previousNames = [...new Set([
    ...current.previousNames,
    from,
  ])].filter((name) => name.toLowerCase() !== to.toLowerCase()).slice(0, MAX_CUSTOM_PREVIOUS_NAMES);
  // Move the stored preference entry (keep its other fields) to the new key.
  const settings = state.settings && typeof state.settings === 'object' ? state.settings : (state.settings = {});
  if (!settings.exercisePrefs || typeof settings.exercisePrefs !== 'object') settings.exercisePrefs = {};
  const oldKey = `name:${from.toLowerCase()}`;
  const rawPref = settings.exercisePrefs[oldKey];
  const nextPref = isRecord(rawPref) ? { ...rawPref } : {};
  nextPref.custom = normalizeCustomProfile({ ...current, previousNames });
  settings.exercisePrefs[`name:${to.toLowerCase()}`] = nextPref;
  if (oldKey !== `name:${to.toLowerCase()}`) delete settings.exercisePrefs[oldKey];
  state.customExercises[index] = to;
  // Move a favourite; history keys stay untouched.
  const favourites = settings.favouriteExercises;
  if (isRecord(favourites) && favourites[from]) {
    delete favourites[from];
    favourites[to] = true;
  }
  return { ok: true, reason: 'renamed', name: to, previousName: from };
}

/** @param {any} state @param {string} name @param {boolean} archived */
export function setCustomExerciseArchived(state, name, archived) {
  return updateCustomExerciseProfile(state, name, { archived: archived === true });
}

// Keep the import path used by Settings validation simple.
export function sanitizeCustomExerciseProfile(raw) {
  return normalizeCustomProfile(raw);
}
