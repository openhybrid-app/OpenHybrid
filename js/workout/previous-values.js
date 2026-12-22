// @ts-check
// =============================================================================
// PREVIOUS-VALUE FILL — which fields may copy from the last session.
//
// "Use previous values" is a convenience, never a rewrite. It must not turn a
// hold into a weighted rep, put a barbell load on a bodyweight row, or touch a
// completed/special row. The old writer copied the weight BEFORE checking the
// set shape and used parseFloat, so `100kg`/`8.5`/`90s` could be treated as
// valid numbers and stamped into a new draft.
//
// PURE. No DOM, no state mutation. The workout router applies the returned
// changes through its one draft writer.
// =============================================================================
import { isCompletedSet, isWarmupSet, parseDuration, setModeOf } from '../set-utils.js';
import { resolvedLoadMode, supportedLoadModes } from './load-mode.js';
import { defaultBasisForExercise, normalizeBasis } from './load-basis.js';
import { validateSetEntry } from './set-entry.js';

const blank = (value) => value == null || String(value).trim() === '';
const validModes = new Set(['reps', 'time', 'distance']);
const validLoadModes = new Set(['bodyweight', 'weighted', 'assisted', 'banded']);
const validBases = new Set(['each', 'per-side', 'total']);
const validBands = new Set(['L', 'M', 'H']);

/**
 * @typedef {object} PreviousFill
 * @property {boolean} changed
 * @property {'missing'|'completed'|'special-row'|'special-role'|'mode'|'malformed'|'ambiguous-shape'|'none'} reason
 * @property {{ w?: string, r?: string, sec?: number, dist?: string, assistKg?: string, band?: string }} changes
 */

/** The prior value in the row's shape, before validation. */
function priorValueForMode(prior, mode) {
  if (mode === 'time') return prior?.sec;
  if (mode === 'distance') return prior?.dist;
  return prior?.r;
}

/**
 * A prior set may carry stale fields from an older shape. More than one
 * non-blank shape field, or an explicit mode that disagrees with the value
 * actually present, is ambiguous and must not be copied.
 */
function ambiguousShape(prior) {
  if (prior?.mode != null && !validModes.has(prior.mode)) return true;
  const fields = [];
  if (!blank(prior?.r)) fields.push('reps');
  if (!blank(prior?.sec)) fields.push('time');
  if (!blank(prior?.dist)) fields.push('distance');
  if (fields.length > 1) return true;
  if (prior?.mode && fields.length === 1 && prior.mode !== fields[0]) return true;
  return false;
}

/**
 * Whether the prior set's load fields still identify one meaning. The value
 * (reps/time/distance) can still copy when only the load is ambiguous; a load
 * is never copied from a contradictory or malformed context.
 */
function ambiguousLoad(prior, exerciseName, state = null) {
  const explicit = prior?.loadMode;
  if (explicit != null && !validLoadModes.has(explicit)) {
    return { ambiguous: true, mode: resolvedLoadMode(prior, exerciseName, state) };
  }
  const hasBw = !!prior?.bw;
  const hasBand = !!prior?.band;
  const mode = resolvedLoadMode(prior, exerciseName, state);
  const basisValid = prior?.basis == null || prior.basis === '' || validBases.has(prior.basis);
  const supported = supportedLoadModes(exerciseName, state);
  const ambiguous = !basisValid
    || (explicit != null && !supported.includes(explicit))
    || (hasBw && hasBand)
    || (explicit === 'weighted' && (hasBw || hasBand))
    || (explicit === 'bodyweight' && hasBand)
    || (explicit === 'banded' && !hasBand);
  return { ambiguous, mode };
}

/**
 * Resolve the fields one stored set may inherit from its prior performance.
 *
 * Eligible rows are uncompleted regular working sets. The prior set must have
 * the same value shape (reps / time / distance), and that shape is validated by
 * the SAME `validateSetEntry` owner used by the tick. Malformed numbers,
 * fractional/invalid repetitions, malformed times and ambiguous shape fields
 * are rejected without touching the stored prior row. A load copies only into
 * a weighted row whose weighted mode and basis still mean the same number.
 *
 * @param {any} current the stored draft/row
 * @param {any} prior the prior working set for the same exercise identity
 * @param {{ mode?: string, loadMode?: string, basis?: string, exerciseName?: string, state?: any }} [options]
 *   live row facts. `mode`/`loadMode`/`basis` come from the rendered row when
 *   available so a blank scaffold is judged by what it will accept.
 * @returns {PreviousFill}
 */
export function previousValueFill(current, prior, options = {}) {
  /** @type {PreviousFill} */
  const none = { changed: false, reason: 'none', changes: {} };
  if (!current || !prior || typeof current !== 'object' || typeof prior !== 'object') {
    return { ...none, reason: 'missing' };
  }
  if (isCompletedSet(current)) return { ...none, reason: 'completed' };
  if (isWarmupSet(current) || current.type === 'D' || current.type === 'F' || current.failure === true) {
    return { ...none, reason: 'special-row' };
  }
  if (current.role) {
    return { ...none, reason: 'special-role' };
  }

  const rowMode = validModes.has(options.mode) ? options.mode : setModeOf(current);
  if (rowMode !== setModeOf(prior)) return { ...none, reason: 'mode' };
  if (ambiguousShape(prior)) return { ...none, reason: 'ambiguous-shape' };

  const exerciseName = options.exerciseName || '';
  const state = options.state || null;
  const priorLoad = ambiguousLoad(prior, exerciseName, state);
  const rowLoadMode = validLoadModes.has(options.loadMode)
    ? options.loadMode : resolvedLoadMode(current, exerciseName, state);
  const rowBasis = normalizeBasis(
    validBases.has(options.basis)
      ? options.basis
      : (current.basis || defaultBasisForExercise(exerciseName)),
  );
  const priorBasis = normalizeBasis(prior.basis || 'total');

  // The prior row is historical evidence, not a new input. Validate its exact
  // shape with the tick's strict owner before copying any field.
  const verdict = validateSetEntry({
    weight: prior.w,
    value: priorValueForMode(prior, rowMode),
    mode: rowMode,
    loadMode: priorLoad.mode,
  });
  if (!verdict.ok) return { ...none, reason: 'malformed' };

  /** @type {{ w?: string, r?: string, sec?: number, dist?: string, assistKg?: string, band?: string }} */
  const changes = {};
  const priorWeight = Number(prior.w);
  const hasPriorWeight = Number.isFinite(priorWeight) && priorWeight > 0;
  const priorBand = validBands.has(String(prior.band || '')) ? String(prior.band) : '';
  const currentBand = validBands.has(String(current.band || '')) ? String(current.band) : '';
  const bandCompatible = !priorBand || !currentBand || currentBand === priorBand;

  // A load is evidence about a specific meaning of the number (per hand, per
  // side, total) and a specific resistance mode. Copy it only when both still
  // match; never let an assisted/banded/bodyweight value become free weight.
  if (rowLoadMode === 'weighted' && priorLoad.mode === 'weighted' && !priorLoad.ambiguous
    && rowBasis === priorBasis && blank(current.w) && hasPriorWeight) {
    changes.w = String(prior.w);
  }
  if (rowLoadMode === 'banded' && priorLoad.mode === 'banded' && !priorLoad.ambiguous
    && bandCompatible) {
    if (blank(current.w) && hasPriorWeight) changes.w = String(prior.w);
    if (!currentBand && priorBand) changes.band = priorBand;
  }
  const priorAssist = Number(prior.assistKg);
  if (rowLoadMode === 'assisted' && priorLoad.mode === 'assisted' && !priorLoad.ambiguous
    && bandCompatible) {
    if (blank(current.assistKg) && Number.isFinite(priorAssist) && priorAssist > 0) {
      changes.assistKg = String(prior.assistKg);
    }
    if (!currentBand && priorBand) changes.band = priorBand;
  }

  if (rowMode === 'time') {
    // `validateSetEntry` accepts formatted holds (`1:30`, `1:02:05`). Store the
    // canonical seconds from the SAME parser so a valid history never becomes
    // `NaN` in the draft or the saved state.
    const seconds = parseDuration(prior.sec);
    if (blank(current.sec) && seconds != null) changes.sec = seconds;
  } else if (rowMode === 'distance') {
    if (blank(current.dist)) changes.dist = String(prior.dist);
  } else if (blank(current.r)) {
    changes.r = String(prior.r);
  }

  if (!Object.keys(changes).length) return none;
  return { changed: true, reason: 'none', changes };
}
