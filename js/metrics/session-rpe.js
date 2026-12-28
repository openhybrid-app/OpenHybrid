// @ts-check
// =============================================================================
// SESSION RPE (js/metrics/session-rpe.js)
//
// One parser and one strength-session RPE derivation shared by the canonical
// activity accounting timeline, the program-week load adapters and the hybrid
// load model. Missing effort is null, never zero and never a guessed default.
// =============================================================================
import { isValidWorkingSet } from '../set-utils.js';
import { effortForSet } from '../workout/effort.js';

/**
 * Parse a valid session RPE (0 < value <= 10). Anything missing/malformed is
 * null so callers can distinguish "not rated" from a zero load.
 * @param {unknown} value
 * @returns {number|null}
 */
export function validSessionRpe(value) {
  if (value == null || value === '' || typeof value === 'boolean' || Array.isArray(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= 10 ? n : null;
}

/**
 * Session RPE for a strength day: explicit gymRpe first, otherwise the mean of
 * logged working-set effort (RPE or RIR → RPE; an unrated failed set is RPE 10).
 * Returns 0 when no effort evidence exists, preserving the historical API.
 * @param {any} week
 * @param {string} day
 */
export function strengthSessionRpe(week, day) {
  const explicit = parseFloat(week?.gymRpe?.[day]) || 0;
  if (explicit > 0 && explicit <= 10) return explicit;
  const lifts = week?.lifts?.[day] || {};
  let total = 0;
  let count = 0;
  for (const sets of Object.values(lifts)) {
    if (!Array.isArray(sets)) continue;
    for (const set of sets) {
      if (!isValidWorkingSet(set)) continue;
      const { rpe } = effortForSet(set);
      if (rpe != null && rpe > 0 && rpe <= 10) { total += rpe; count++; }
    }
  }
  return count ? Math.round((total / count) * 10) / 10 : 0;
}
