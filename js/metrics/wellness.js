// @ts-check
// =============================================================================
// WELLNESS OBSERVATIONS (js/metrics/wellness.js)
//
// A wellness check-in records only what the athlete actually observed. Missing
// is not zero: an unanswered sleep field is absent, while an explicit 0 h sleep
// is stored as `sleep: 0`. Mood and soreness are ratings 1–5; 0 is not a valid
// observation there.
//
// Historical records written before this owner stored 0 for unanswered fields.
// They are left byte-for-byte as stored. New writers omit missing fields and
// mark a supplied sleep value with `sleepObserved: true`, including an explicit
// 0 h night. Readers treat a positive legacy sleep as observed but a legacy
// `sleep: 0` without the marker as missing, so old blank check-ins are not
// retrospectively turned into zero-hour nights. Mood/soreness 0 are outside
// their 1–5 scale and remain missing.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { localDayKey } from '../dates.js';

/** The form's supported sleep range. */
export const WELLNESS_SLEEP_MAX = 12;
/** Imported/older readings may exceed the form range; readers still validate. */
export const WELLNESS_SLEEP_READ_MAX = 24;

export const WELLNESS_RATING_FIELDS = Object.freeze(['mood', 'soreness', 'energy', 'motivation', 'perceivedRecovery']);
export const WELLNESS_FIELDS = Object.freeze(
  /** @type {ReadonlyArray<'sleep'|'mood'|'soreness'|'energy'|'motivation'|'perceivedRecovery'>} */ (['sleep', ...WELLNESS_RATING_FIELDS]),
);

const hasOwn = (entry, field) => !!entry && typeof entry === 'object' && Object.hasOwn(entry, field);

/**
 * Strict numeric read BEFORE any coercion. Numbers and canonical decimal
 * strings are accepted; null, blank strings, booleans, arrays, objects,
 * exponent/hex forms and other malformed values are not observations.
 * @param {any} value
 * @param {{ integer?: boolean }} [options]
 * @returns {number|null}
 */
function strictNumber(value, { integer = false } = {}) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    if (integer && !Number.isInteger(value)) return null;
    return value;
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  // Ratings may arrive as "4" or "4.0"; both still mean the integer 4.
  const pattern = integer ? /^\d+(?:\.0+)?$/ : /^(?:\d+(?:\.\d+)?|\.\d+)$/;
  if (!pattern.test(text)) return null;
  const number = Number(text);
  if (!Number.isFinite(number) || (integer && !Number.isInteger(number))) return null;
  return number;
}

export function wellnessSleepValue(value) {
  return strictNumber(value);
}

export function wellnessRatingValue(value) {
  return strictNumber(value, { integer: true });
}

/**
 * True when the field is a real observation, not a missing value.
 * @param {any} entry
 * @param {'sleep'|'mood'|'soreness'|'energy'|'motivation'|'perceivedRecovery'} field
 */
export function wellnessValuePresent(entry, field) {
  if (!hasOwn(entry, field)) return false;
  if (field === 'sleep') {
    const hours = wellnessSleepValue(entry.sleep);
    if (hours == null || hours < 0 || hours > WELLNESS_SLEEP_READ_MAX) return false;
    // New writers mark every supplied sleep value, including 0. A positive
    // legacy value is still a real observation; a legacy unmarked 0 is the old
    // "unanswered" encoding and must stay missing.
    return entry.sleepObserved === true || hours > 0;
  }
  if (WELLNESS_RATING_FIELDS.includes(field)) {
    const value = wellnessRatingValue(entry[field]);
    return value != null && value >= 1 && value <= 5;
  }
  return false;
}

/** At least one real observation, including an explicit zero-hour sleep. */
export function wellnessHasObservation(entry) {
  return WELLNESS_FIELDS.some((field) => wellnessValuePresent(entry, field));
}

/**
 * Build a check-in from explicit form values. Omit every missing field; an
 * explicit zero sleep stays `sleep: 0`. The date is a local calendar key.
 *
 * @param {{ date?: string, sleep?: number|string|null, mood?: number|string|null, soreness?: number|string|null, energy?: number|string|null, motivation?: number|string|null, perceivedRecovery?: number|string|null }} [input]
 * @returns {{ ok: true, entry: { date: string, sleep?: number, sleepObserved?: true, mood?: number, soreness?: number, energy?: number, motivation?: number, perceivedRecovery?: number } } |
 *   { ok: false, reason: 'date'|'sleep'|'mood'|'soreness'|'energy'|'motivation'|'perceivedRecovery'|'empty' }}
 */
export function wellnessEntryFromInput(input = {}) {
  const date = String(input.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || localDayKey(date) !== date) return { ok: false, reason: 'date' };

  /** @type {{ date: string, sleep?: number, sleepObserved?: true, mood?: number, soreness?: number, energy?: number, motivation?: number, perceivedRecovery?: number }} */
  const entry = { date };

  const rawSleep = input.sleep;
  if (rawSleep !== null && rawSleep !== undefined && !(typeof rawSleep === 'string' && rawSleep.trim() === '')) {
    const hours = wellnessSleepValue(rawSleep);
    if (hours == null || hours < 0 || hours > WELLNESS_SLEEP_MAX) {
      return { ok: false, reason: 'sleep' };
    }
    entry.sleep = hours;
    entry.sleepObserved = true;
  }

  for (const field of WELLNESS_RATING_FIELDS) {
    const raw = input[field];
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) continue;
    const value = wellnessRatingValue(raw);
    if (value == null || value < 1 || value > 5) {
      return { ok: false, reason: /** @type {any} */ (field) };
    }
    entry[field] = value;
  }

  return wellnessHasObservation(entry) ? { ok: true, entry } : { ok: false, reason: 'empty' };
}
