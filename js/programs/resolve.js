// @ts-check
// =============================================================================
// PROGRAM RESOLUTION — the pure resolver shared by the app and pure models.
//
// One owner for "which program object does this id mean?": a custom program
// record wins its own id (and fails closed when corrupt), then the built-in
// PROGRAMS map, then a catalog entry normalized to the workout-compatible shape.
//
// This lives outside `js/state.js` so pure modules (the streak calendar, the
// dashboard model) can resolve the program that owned a historical date without
// importing the state manager and its storage/DOM wiring. `state.js` re-exports
// both functions, so every existing caller keeps its import.
// =============================================================================
import { PROGRAMS } from '../constants.js';
import { getCatalogEntry } from './catalog.js';

/**
 * @param {any} program
 * @returns {boolean}
 */
export function isUsableProgram(program) {
  if (!program || typeof program !== 'object') return false;
  if (!program.days || typeof program.days !== 'object' || Array.isArray(program.days)) return false;
  const weeks = Number(program.totalWeeks ?? program.durationWeeks);
  return Number.isInteger(weeks) && weeks > 0 && weeks <= 104;
}

/**
 * Resolve a program id against a state snapshot. Pure.
 *
 * @param {any} state
 * @param {string|undefined|null} id
 * @returns {any|null}
 */
export function resolveProgramForState(state, id) {
  if (typeof id !== 'string' || !id.trim()) return null;
  const custom = Array.isArray(state?.customPrograms)
    ? state.customPrograms.find((p) => p?.id === id)
    : null;
  // A matching custom record owns its ID. If it is corrupt, fail closed rather
  // than silently rendering a catalog/system program that happens to share it.
  if (custom) return isUsableProgram(custom) ? custom : null;
  // Built-in legacy programs own the trainable execution shape (days,
  // prescriptions, weekly modifiers, dossier), while the catalogue owns the
  // discovery metadata (frequency, session duration, difficulty, equipment,
  // tags, training-focus metrics). Merge catalogue metadata underneath the
  // legacy fields so Compare/detail can read the facts the catalogue actually
  // holds without replacing any legacy execution overrides.
  const catalogEntry = getCatalogEntry(id);
  if (PROGRAMS[id]) {
    if (!isUsableProgram(PROGRAMS[id])) return null;
    return catalogEntry ? { ...catalogEntry, ...PROGRAMS[id] } : PROGRAMS[id];
  }
  // Catalog-only programs — normalize to workout-compatible shape
  if (catalogEntry) {
    const normalized = {
      ...catalogEntry,
      totalWeeks: catalogEntry.durationWeeks || 12,
      weeklyVolModifiers: catalogEntry.weeklyVolModifiers || {},
      dossier: catalogEntry.dossier || {
        creator: catalogEntry.author?.name || 'openHybrid',
        focus: catalogEntry.tagline || '',
        philosophy: catalogEntry.description || '',
      },
    };
    return isUsableProgram(normalized) ? normalized : null;
  }
  return null;
}
