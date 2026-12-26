// @ts-check
// =============================================================================
// ESTIMATED 1RM — one bounded strength-trend primitive.
//
// openHybrid uses the Epley equation for a directional estimate, not as a measured
// maximal lift or a load prescription. Rep-based 1RM equations are least
// defensible as sets get lighter and longer, so high-repetition work is kept in
// volume/session totals but excluded from e1RM, PR and plateau calculations.
// =============================================================================
import { resolveExercise } from '../exercises/catalog.js';
import { isValidWorkingSet, setModeOf } from '../set-utils.js';
import { normalizeBasis } from '../workout/load-basis.js';
import { resolvedLoadMode } from '../workout/load-mode.js';

import { MAX_E1RM_REPS, estimatedE1rm } from './e1rm-formula.js';
import { calculateSet, hasSetCalculation, setCalculationCohort } from '../workout/set-calculator.js';
import { canonicalRecordView } from '../workout/canonical-set-view.js';

export { MAX_E1RM_REPS, E1RM_PR_EPSILON, isE1rmEligible, estimatedE1rm, isE1rmPr } from './e1rm-formula.js';

/**
 * Exercise/load-mode guard for an e1RM set. Effective body mass, assistance
 * bands and nominal band resistance are not comparable external loads.
 * Unknown custom exercises remain eligible when they carry a normal load.
 * @param {string} exerciseName
 * @param {any} [set]
 */
export function isE1rmExercise(exerciseName, set = {}) {
  if (set?.bw || set?.band || set?.loadMode === 'bodyweight' || set?.loadMode === 'assisted') {
    return false;
  }
  const exercise = resolveExercise(exerciseName);
  if (!exercise) return true;
  return exercise.category !== 'conditioning'
    && !exercise.bodyweight
    && !exercise.equipment.includes('bands');
}

/** A set-aware convenience used by every persisted-workout consumer. */
export function estimatedE1rmForSet(exerciseName, set) {
  set = canonicalRecordView(set);
  if (hasSetCalculation(set)) return calculateSet(set).e1rm.value;
  if (!isE1rmExercise(exerciseName, set)) return 0;
  return estimatedE1rm(set?.w, set?.r);
}

/** Whole-string decimal; `80kg`, booleans, arrays and exponent notation are not loads. */
function strictDecimal(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/** Whole-string integer; fractional reps and partial strings are malformed. */
function strictInteger(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^[+-]?\d+$/.test(text)) return null;
  const number = Number(text);
  return Number.isInteger(number) ? number : null;
}

/**
 * The shared comparable weighted-set contract for bodyweight/strength context.
 * Ineligible sets are omitted; one high-rep, timed, bodyweight or malformed set
 * must not erase valid evidence from the same occurrence.
 *
 * @param {string} exerciseName
 * @param {any} set
 * @param {{ requireTr?: boolean }} [options]
 * @returns {null | { set:any, tr:number|null, reps:number, weight:number, basis:string, estimate:number, cohort?:string }}
 */
export function comparableWeightedSet(exerciseName, set, { requireTr = false } = {}) {
  if (!set || typeof set !== 'object' || Array.isArray(set)) return null;
  if (set.role) return null;
  if (!isValidWorkingSet(set)) return null;
  if (setModeOf(set) !== 'reps') return null;
  const calculation = hasSetCalculation(set) ? calculateSet(set) : null;
  const mode = calculation ? calculation.model.loadMode : resolvedLoadMode(set, exerciseName);
  if (mode !== 'weighted') return null;
  const reps = calculation ? calculation.e1rm.repsBasis : strictInteger(set.r);
  if (reps == null || reps < 1 || reps > MAX_E1RM_REPS) return null;
  const weight = calculation ? calculation.e1rm.loadBasis : strictDecimal(set.w);
  if (weight == null || !(weight > 0)) return null;
  const tr = strictInteger(set.tr);
  if (requireTr && (tr == null || tr < 1)) return null;
  if (!requireTr && set.tr != null && String(set.tr).trim() !== '' && tr == null) return null;
  if (tr != null && tr < 1) return null;
  const estimate = calculation ? calculation.e1rm.value : estimatedE1rmForSet(exerciseName, set);
  if (!(estimate > 0)) return null;
  return {
    set,
    tr,
    reps,
    weight,
    basis: calculation ? 'total' : normalizeBasis(set.basis),
    ...(calculation ? { cohort: setCalculationCohort(set) } : {}),
    estimate,
  };
}

/**
 * Median of a numeric population. Returns null for an empty/invalid sample.
 * The caller supplies one estimate per date, never one per set.
 * @param {Array<number|string>} values
 */
export function medianEstimate(values) {
  const numbers = (Array.isArray(values) ? values : [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (!numbers.length) return null;
  const middle = Math.floor(numbers.length / 2);
  return numbers.length % 2
    ? numbers[middle]
    : (numbers[middle - 1] + numbers[middle]) / 2;
}

/** The smallest change openHybrid treats as a real estimate move. */
export const ESTIMATE_SIMILAR_ABS_KG = 1;
export const ESTIMATE_SIMILAR_PCT = 0.03;

/**
 * Compare two half-period populations of per-date estimates.
 *
 * This is the one reducer shared by the program block review and the later
 * bodyweight/strength context. It deliberately uses the earlier median to size
 * the similar-estimate band, so a lone high day cannot change the verdict.
 *
 * @param {Array<number|string>} earlierEstimates one value per date
 * @param {Array<number|string>} laterEstimates one value per date
 * @returns {{ earlierMedian:number, laterMedian:number, delta:number,
 *   threshold:number, direction:'higher'|'similar'|'lower' }|null}
 */
export function classifyEstimateChange(earlierEstimates, laterEstimates) {
  const earlierMedian = medianEstimate(earlierEstimates);
  const laterMedian = medianEstimate(laterEstimates);
  if (earlierMedian == null || laterMedian == null || earlierMedian <= 0) return null;
  const delta = laterMedian - earlierMedian;
  const threshold = Math.max(ESTIMATE_SIMILAR_ABS_KG, earlierMedian * ESTIMATE_SIMILAR_PCT);
  const direction = Math.abs(delta) <= threshold
    ? 'similar'
    : delta > 0 ? 'higher' : 'lower';
  return { earlierMedian, laterMedian, delta, threshold, direction };
}
