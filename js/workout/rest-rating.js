// @ts-check
// =============================================================================
// REST SET RATING — exact identity and revalidation for rating a completed
// working set from the rest dock (C4).
//
// Pure: no DOM, no state import, no timer. A rating target is the exact
// workout session + week/day + exercise + set index captured when its rest
// began, plus a fingerprint of that row's performed shape. Re-opening the dock
// control or saving from the rating panel resolves the tuple against current
// state and refuses a missing, moved, re-typed or edited row. Effort fields are
// deliberately excluded from the fingerprint so re-editing a saved rating is
// valid while every other change to the source row is detected.
// =============================================================================
import { SET_MODE, setModeOf, isCompletedSet, isValidWorkingSet, isWarmupSet } from '../set-utils.js';
import { hasSetCalculation } from './set-calculator.js';
import { workoutSessionKey } from './session-identity.js';
import { effortForSet, formatEffort, normalizeEffortRir } from './effort.js';

/** A completed, non-warm-up working set with a real recorded value. */
export function isRestRatingEligible(set) {
  // Independent work needs an explicit side target. The dock rates whole rows.
  if (set?.calc?.sideLogging === 'independent' || set?.sides?.left || set?.sides?.right) return false;
  return !!set && !isWarmupSet(set) && isValidWorkingSet(set);
}

/**
 * Fingerprint the performed row so an index shift, re-type, value edit or
 * removal cannot silently redirect a rating. Deliberately excludes `rir`,
 * `rpe`, `note`, `failure`, PR stamps and presentation-only fields.
 * @param {any} set
 * @returns {string}
 */
export function restRatingSourceSignature(set) {
  if (!set || typeof set !== 'object' || Array.isArray(set)) return '';
  const mode = setModeOf(set);
  const value = mode === SET_MODE.TIME
    ? String(Number(set.sec) || 0)
    : mode === SET_MODE.DISTANCE
      ? String(Number(set.dist) || 0)
      : String(set.r ?? '');
  return JSON.stringify([
    String(set.type || ''),
    isCompletedSet(set) ? 1 : 0,
    mode,
    String(set.w ?? ''),
    value,
    set.basis || '',
    set.loadMode || '',
    set.bw === true,
    set.band || '',
    hasSetCalculation(set) ? JSON.stringify(set.calc, Object.keys(set.calc).sort()) : '',
  ]);
}

/**
 * Capture the exact source of a rest that just started for a ticked set.
 * Only an eligible completed working set gets a rating source; warm-ups,
 * blank rows and incomplete rows never do.
 * @param {any} state
 * @param {{ weekKey: string|number, day: string, liftName: string, setIndex: number }} identity
 * @returns {{ weekKey: string, day: string, liftName: string, setIndex: number, setCount: number, sessionKey: string, signature: string, row: any }|null}
 */
export function buildRestRatingSource(state, identity) {
  if (!state || !identity) return null;
  const weekKey = identity.weekKey == null ? '' : String(identity.weekKey);
  const day = identity.day == null ? '' : String(identity.day);
  const liftName = identity.liftName == null ? '' : String(identity.liftName);
  const setIndex = Number(identity.setIndex);
  if (!weekKey || !day || !liftName || !Number.isInteger(setIndex) || setIndex < 0) return null;
  const sets = state.weeks?.[weekKey]?.lifts?.[day]?.[liftName];
  if (!Array.isArray(sets)) return null;
  const set = sets[setIndex];
  if (!isRestRatingEligible(set)) return null;
  const sessionKey = workoutSessionKey(state, weekKey, day) || '';
  const signature = restRatingSourceSignature(set);
  if (!sessionKey || !signature) return null;
  return { weekKey, day, liftName, setIndex, setCount: sets.length, sessionKey, signature, row: set };
}

/**
 * Revalidate a captured source against the current state before painting or
 * saving a rating.
 * @param {any} state
 * @param {any} source
 * @returns {{ ok: true, weekKey: string, day: string, liftName: string, setIndex: number,
 *   sessionKey: string, signature: string, setCount: number, set: any, setNumber: number,
 *   effort: ReturnType<typeof effortForSet>, rated: boolean, value: string } |
 *   { ok: false, reason: 'missing'|'session'|'ineligible'|'changed'|'invalid' }}
 */
export function resolveRestRatingSource(state, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return { ok: false, reason: 'invalid' };
  const weekKey = source.weekKey == null ? '' : String(source.weekKey);
  const day = source.day == null ? '' : String(source.day);
  const liftName = source.liftName == null ? '' : String(source.liftName);
  const setIndex = Number(source.setIndex);
  const expectedSession = typeof source.sessionKey === 'string' ? source.sessionKey : '';
  const expectedSignature = typeof source.signature === 'string' ? source.signature : '';
  if (!weekKey || !day || !liftName || !Number.isInteger(setIndex) || setIndex < 0
    || !expectedSession || !expectedSignature) {
    return { ok: false, reason: 'invalid' };
  }
  if (!state) return { ok: false, reason: 'missing' };
  const sets = state.weeks?.[weekKey]?.lifts?.[day]?.[liftName];
  const set = Array.isArray(sets) ? sets[setIndex] : null;
  if (!set) return { ok: false, reason: 'missing' };
  const sessionKey = workoutSessionKey(state, weekKey, day) || '';
  if (sessionKey !== expectedSession) return { ok: false, reason: 'session' };
  if (!isRestRatingEligible(set)) return { ok: false, reason: 'ineligible' };
  // Repeated sets can have identical weights and reps. An index shift must
  // still refuse the write, including when the rest is restored after reload.
  if (sets.length !== source.setCount || (source.row && source.row !== set)) {
    return { ok: false, reason: 'changed' };
  }
  if (restRatingSourceSignature(set) !== expectedSignature) return { ok: false, reason: 'changed' };
  const effort = effortForSet(set);
  return {
    ok: true,
    weekKey,
    day,
    liftName,
    setIndex,
    setCount: sets.length,
    sessionKey,
    signature: expectedSignature,
    set,
    setNumber: setIndex + 1,
    effort,
    rated: effort.rated,
    value: effort.rated ? formatEffort(set, { style: 'reps-left' }) : '',
  };
}

/** The currently selected RIR half-step for the sheet, or null when unrated. */
export function restRatingSelectedValue(set) {
  const effort = effortForSet(set);
  if (!effort.rated) return null;
  return normalizeEffortRir(effort.rir);
}
