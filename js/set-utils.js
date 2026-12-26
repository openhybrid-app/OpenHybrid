// @ts-check
// ==========================================
// SET UTILITIES (set-utils.js)
// Shared helpers for interpreting and formatting a logged set.
//
// A set has one of three SHAPES. Legacy sets carry no `mode` and are rep sets;
// `mode: 'time'` reads `sec`, and `mode: 'distance'` reads `dist` (metres).
// A rep set's `r` is never reinterpreted as seconds/metres, and a hold/carry is
// never given invented reps just to satisfy an analytics reader.
// ==========================================

import { plural } from './util.js';
import { SET_MODE, isCompletedSet, isWarmupSet, setModeOf } from './workout/set-facts.js';
import { calculateSet, hasSetCalculation } from './workout/set-calculator.js';
import { isStructuredSetRow, structuredSetMetrics } from './workout/canonical-volume.js';

export { SET_MODE, isCompletedSet, isWarmupSet, setModeOf };

/** @param {any} s */
export function isRepSet(s) {
  return setModeOf(s) === SET_MODE.REPS;
}

/** @param {any} s */
export function isTimeSet(s) {
  return setModeOf(s) === SET_MODE.TIME;
}

/** @param {any} s */
export function isDistanceSet(s) {
  return setModeOf(s) === SET_MODE.DISTANCE;
}

/**
 * A set eligible for strength frequency, history and volume analytics.
 * Weight is deliberately optional (bodyweight/band work); reps, seconds or
 * metres must be positive, depending on the set's shape.
 * @param {any} s
 * @returns {boolean}
 */
export function isValidWorkingSet(s) {
  if (isStructuredSetRow(s)) return structuredSetMetrics(s).working;
  if (hasSetCalculation(s)) return calculateSet(s).workingSets > 0;
  if (!isCompletedSet(s) || isWarmupSet(s)) return false;
  const mode = setModeOf(s);
  if (mode === SET_MODE.TIME) return (parseFloat(s?.sec) || 0) > 0;
  if (mode === SET_MODE.DISTANCE) return (parseFloat(s?.dist) || 0) > 0;
  return (parseInt(s?.r, 10) || 0) > 0;
}

/** Tonnage in kilograms. Untagged rows retain the historical formula. */
export function setVolume(s) {
  if (isStructuredSetRow(s)) return structuredSetMetrics(s).volumeKg;
  return calculateSet(s).volumeKg;
}

/**
 * Performed repetitions under the set's frozen convention (paired per-side
 * reps count both sides; independent sides add each completed side; structured
 * parents sum completed segments once). Legacy rows keep their stored total.
 * @param {any} s
 * @returns {number}
 */
export function setCompletedReps(s) {
  if (!s || typeof s !== 'object') return 0;
  if (isStructuredSetRow(s)) return structuredSetMetrics(s).totalReps;
  if (hasSetCalculation(s)) return Number(calculateSet(s).totalReps) || 0;
  if (isWarmupSet(s) && !isCompletedSet(s)) return 0;
  return parseInt(s.r, 10) || 0;
}

/**
 * Sum completed-set tonnage across a day's lifts object
 * (`{ liftName: [sets] }`). Warm-ups are excluded unless `includeWarmups`.
 * @param {Record<string, any[]>} dayLifts
 * @param {{ includeWarmups?: boolean }} [opts]
 * @returns {number}
 */
export function dayVolume(dayLifts, { includeWarmups = false } = {}) {
  let vol = 0;
  for (const lift in (dayLifts || {})) {
    const sets = dayLifts[lift];
    if (!Array.isArray(sets)) continue;
    for (const s of sets) {
      const calc = hasSetCalculation(s) ? calculateSet(s) : null;
      if (calc) {
        // Working volume only: complete working sets (including fully
        // completed independent-side sets). Partial-side work and warm-ups are
        // never mixed into working volume; includeWarmups adds raw warm-up
        // work for the optional display path only.
        if (calc.workingSets > 0) vol += calc.volumeKg;
        else if (includeWarmups && isWarmupSet(s) && isCompletedSet(s)) vol += calc.volumeKg;
      } else if (includeWarmups ? isCompletedSet(s) : isValidWorkingSet(s)) {
        vol += setVolume(s);
      }
    }
  }
  return vol;
}

/**
 * Format seconds as a compact hold time: `45`, `1:30`, `1:02:05`.
 * @param {any} value
 * @returns {string}
 */
export function formatDuration(value) {
  const total = Math.max(0, Math.round(Number(value) || 0));
  if (total < 60) return String(total);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Parse a user-typed hold time. Accepts plain seconds (`90`) and `M:SS` /
 * `H:MM:SS`. Returns null for blank/invalid/non-positive input so callers can
 * show their own message rather than storing NaN.
 * @param {any} value
 * @returns {number|null}
 */
export function parseDuration(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) {
    const seconds = Number(text);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  }
  const parts = text.split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
  const numbers = parts.map(Number);
  const seconds = parts.length === 2
    ? numbers[0] * 60 + numbers[1]
    : numbers[0] * 3600 + numbers[1] * 60 + numbers[2];
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  if (parts.length > 1 && numbers.slice(1).some((part) => part > 59)) return null;
  return seconds;
}

/**
 * Format metres for a carry: whole metres unless a fraction was recorded.
 * @param {any} value
 * @returns {string}
 */
export function formatDistance(value) {
  const metres = Number(value) || 0;
  return Number.isInteger(metres) ? String(metres) : String(Math.round(metres * 10) / 10);
}

/** Labels for the recorded convention of a versioned set. */
export function setConventionLabels(set, unit = 'kg') {
  if (!hasSetCalculation(set)) return null;
  const { weightEntry, implementsMovedPerRep, repEntry, sideUnit } = set.calc;
  const weightSuffix = implementsMovedPerRep > 1 ? (weightEntry === 'per-implement' ? ' each' : ' total') : '';
  const repsSuffix = repEntry === 'per-side' ? `/${sideUnit || 'side'}` : '';
  const reps = repEntry === 'total' ? 'Total reps' : `Reps${repsSuffix}`;
  const weight = `${unit}${weightSuffix}`;
  return { weight, reps, weightSuffix, repsSuffix };
}

/**
 * One human-readable line for a stored set, e.g. `60kg × 8`, `60kg × 1:30`,
 * `20kg × 20m`, or `8 reps` when no load was recorded.
 * @param {any} s
 * @param {string} [unit]
 * @returns {string}
 */
export function setSummary(s, unit = 'kg') {
  const sides = s?.sides && typeof s.sides === 'object' ? s.sides : null;
  const independent = !!(sides && (sides.left || sides.right))
    || s?.calc?.sideLogging === 'independent';
  if (independent) {
    const sideText = (key) => {
      const side = sides?.[key];
      if (!side || typeof side !== 'object') return '';
      // Only a completed side is performed work; an entered-but-unticked side
      // is never presented as finished in history, receipts or share summaries.
      if (!isCompletedSet(side)) return '';
      const hasWork = Number(side.r) > 0 || Number(side.sec) > 0
        || Number(side.dist) > 0 || String(side.w ?? '').trim() !== '';
      if (!hasWork) return '';
      return setSummary({ ...s, w: '', r: '', sec: '', dist: '', ...side, sides: undefined }, unit);
    };
    const left = sideText('left');
    const right = sideText('right');
    if (left || right) {
      let text = `L ${left || '—'} · R ${right || '—'}`;
      try { if (calculateSet(s).partial === true) text += ' · partial'; } catch { /* display only */ }
      return text;
    }
  }
  const mode = setModeOf(s);
  const convention = setConventionLabels(s, unit);
  const recordedMode = convention ? s.calc.loadMode : s?.loadMode;
  const bodyweightMode = recordedMode === 'bodyweight' || s?.bw === true;
  const assistedMode = recordedMode === 'assisted';
  const bandedMode = recordedMode === 'banded';
  // Body mass is never an external load. Versioned bodyweight/assisted rows and
  // newer mode-stamped rows show only the performed value in history; an
  // assisted row may state its measured assistance, clearly marked as Assist,
  // and band resistance is named as a band load rather than plain weight.
  const weight = bodyweightMode || assistedMode ? 0 : parseFloat(s?.w) || 0;
  const assist = parseFloat(s?.assistKg) || 0;
  const formatNumber = (value) => Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
  const load = assistedMode
    ? (assist > 0 ? `Assist ${formatNumber(assist)}${unit}` : 'Assisted')
    : bandedMode
      ? (weight > 0 ? `${formatNumber(weight)}${unit} band` : 'Band')
      : weight > 0 ? `${formatNumber(weight)}${unit}${convention?.weightSuffix || ''}`
        : '';
  if (mode === SET_MODE.TIME) {
    const hold = formatDuration(s?.sec);
    return load ? `${load} × ${hold}` : hold;
  }
  if (mode === SET_MODE.DISTANCE) {
    const carry = `${formatDistance(s?.dist)}m`;
    return load ? `${load} × ${carry}` : carry;
  }
  const reps = parseInt(s?.r, 10) || 0;
  const suffix = convention?.repsSuffix || '';
  return load ? `${load} × ${reps}${suffix}` : `${reps} ${plural(reps, 'rep')}${suffix}`;
}
