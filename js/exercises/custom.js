// @ts-check
// =============================================================================
// CUSTOM EXERCISE NAMES (js/exercises/custom.js) — roadmap §25 / EX1
//
// A typed name is the one place an athlete can add a new exercise. The rule is
// the same everywhere (library, picker, program editor): sanitise FIRST, then
// refuse a name the catalogue already owns, then refuse a duplicate. Pure, so
// the decision can be tested without a DOM or a live app state.
// =============================================================================
import { EXERCISES, normaliseExerciseName, resolveExercise, sanitizeExerciseName } from './catalog.js';

/**
 * @typedef {{ ok: boolean, reason: 'added'|'empty'|'catalogue'|'duplicate', name: string, exercise?: any }} CustomExercisePlan
 */

/**
 * @param {string} rawName
 * @param {string[]} [existing] the athlete's current custom names
 * @returns {CustomExercisePlan}
 */
export function planCustomExercise(rawName, existing = []) {
  const name = sanitizeExerciseName(rawName);
  if (!name) return { ok: false, reason: 'empty', name: '' };

  // A catalogue name (or one of its aliases) is already a real library row.
  // Adding a second, custom copy would split history and favourites.
  const exercise = resolveExercise(name);
  if (exercise) {
    return { ok: false, reason: 'catalogue', name: exercise.name, exercise };
  }

  const key = name.toLowerCase();
  const duplicate = (Array.isArray(existing) ? existing : [])
    .map((entry) => sanitizeExerciseName(entry))
    .find((entry) => entry && entry.toLowerCase() === key);
  if (duplicate) return { ok: false, reason: 'duplicate', name: duplicate };

  return { ok: true, reason: 'added', name };
}

/**
 * Near-duplicate suggestions for a typed custom name: existing custom names and
 * catalogue names that share a meaningful word or normalize to the same key.
 * Used to warn before an athlete creates a near-duplicate by accident.
 * @param {string} rawName
 * @param {string[]} [existing]
 * @param {number} [limit]
 */
export function similarCustomExerciseNames(rawName, existing = [], limit = 4) {
  const name = sanitizeExerciseName(rawName);
  if (!name) return [];
  const key = normaliseExerciseName(name);
  const tokens = key.split(' ').filter((token) => token.length >= 3);
  if (!tokens.length) return [];
  /** @type {Array<{ name: string, kind: 'custom'|'catalogue', score: number }>} */
  const matches = [];
  for (const raw of Array.isArray(existing) ? existing : []) {
    const candidate = sanitizeExerciseName(raw);
    if (!candidate || candidate.toLowerCase() === name.toLowerCase()) continue;
    const cKey = normaliseExerciseName(candidate);
    if (!cKey) continue;
    const hits = tokens.filter((token) => cKey.includes(token)).length;
    const score = (cKey === key ? 20 : 0) + hits * 5;
    if (score > 0) matches.push({ name: candidate, kind: 'custom', score });
  }
  for (const item of EXERCISES) {
    const keys = [item.name, ...item.aliases].map(normaliseExerciseName);
    const hits = tokens.filter((token) => keys.some((candidate) => candidate.includes(token))).length;
    if (!hits) continue;
    const exact = keys.some((candidate) => candidate === key);
    matches.push({ name: item.name, kind: 'catalogue', score: (exact ? 20 : 0) + hits * 5 });
  }
  matches.sort((a, b) => b.score - a.score || (a.kind === b.kind ? 0 : a.kind === 'custom' ? -1 : 1) || a.name.localeCompare(b.name));
  const seen = new Set();
  const out = [];
  for (const match of matches) {
    const lower = match.name.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(match);
    if (out.length >= Math.max(0, Math.floor(limit))) break;
  }
  return out;
}
