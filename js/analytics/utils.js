// @ts-check
// ==========================================
// ANALYTICS UTILS (analytics/utils.js)
// ==========================================
import { CONFIG } from '../constants.js';
import { formatPaceClock } from '../workout/run-units.js';
import { fromCanonicalWeight, normalizeWeightUnit } from '../metrics/weight-unit.js';

const KM_TO_MI = 0.621371;

// Returns display string e.g. "5.2 km" or "3.2 mi"
// unit comes from appState.settings?.distanceUnit ('km' | 'mi')
export function formatDist(km, unit = 'km', decimals = 1) {
  if (!km || isNaN(km)) return unit === 'mi' ? '0.0 mi' : '0.0 km';
  const val = unit === 'mi' ? km * KM_TO_MI : km;
  return val.toFixed(decimals) + ' ' + unit;
}

/**
 * The athlete's weight unit, normalised. Settings stores 'kg' or 'lbs'.
 *
 * Note this LABELS rather than converts: the app has no weight conversion
 * anywhere by design — a set is stored in whatever unit it was entered in, so
 * the stored number is already in the athlete's unit and only needs naming
 * correctly. Hardcoding 'kg' therefore mislabels an lbs athlete's own numbers.
 *
 * @param {any} state
 */
export function weightUnitOf(state) {
  return state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
}

/**
 * Format a training volume (weight × reps) in the athlete's unit.
 *
 * Volume is stored in whatever unit the athlete entered, exactly like a set's
 * load: openHybrid never converts stored weights, so this LABELS the number
 * rather than scaling it. A pound athlete's stored 14,050 is 14,050 lb, not
 * 14,050 kg. Tonnes are metric, so only kg gets the `t` compaction; pounds stay
 * grouped as pounds.
 *
 * One helper because Weekly Review, the Training Report and the Year in Review
 * quote the same number and must not disagree.
 *
 * @param {number|string|null|undefined} volume
 * @param {string} unit  from weightUnitOf ('kg' | 'lbs')
 */
export function formatVolume(volume, unit = 'kg') {
  // ST6: tonnage is stored in kilograms. Convert, then compact in the unit the
  // athlete reads. A lb athlete keeps whole pounds (their `t` would be 2,205 lb).
  const stored = Number(volume);
  if (!Number.isFinite(stored) || stored <= 0) return normalizeWeightUnit(unit) === 'lbs' ? '0 lb' : '0 kg';
  const value = fromCanonicalWeight(stored, unit);
  if (value == null) return normalizeWeightUnit(unit) === 'lbs' ? '0 lb' : '0 kg';
  // Tonnage is a weight a lifter can picture. A compact "3.4t" made the reader
  // convert; the review asked for the real kilograms. lbs stays whole pounds.
  if (normalizeWeightUnit(unit) === 'lbs') return `${Math.round(value).toLocaleString('en-AU')} lb`;
  return `${Math.round(value).toLocaleString('en-AU')} kg`;
}

/**
 * Format a STORED weight (kilograms) for display in the athlete's unit.
 *
 * ST6: storage is canonical kg, so this converts. Every caller passes the
 * stored value; none of them may pre-convert.
 * @param {number|string|null|undefined} kg
 * @param {string} unit  from weightUnitOf
 * @param {{decimals?:number, empty?:string}} [opts]
 */
export function formatWeight(kg, unit = 'kg', { decimals = 0, empty = '--' } = {}) {
  const stored = Number(kg);
  if (!Number.isFinite(stored) || stored <= 0) return empty;
  const number = fromCanonicalWeight(stored, unit);
  if (number == null) return empty;
  const label = normalizeWeightUnit(unit);
  return `${decimals > 0 ? number.toFixed(decimals) : Math.round(number).toLocaleString()} ${label}`;
}

export function parsePaceSeconds(distKm, timeStr) {
  if (!distKm || !timeStr || parseFloat(distKm) === 0) return 0;
  const parts = timeStr.split(':').map(Number);
  let totalSecs = 0;
  if (parts.length === 2) totalSecs = parts[0] * 60 + parts[1];
  else if (parts.length === 3) totalSecs = parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (totalSecs === 0) return 0;
  return totalSecs / parseFloat(distKm);
}

const THRESHOLD_PACE_MIN_SECONDS = 60;
const THRESHOLD_PACE_MAX_SECONDS = 3600;

/** @param {unknown} unit */
export function normalizePaceUnit(unit) {
  return String(unit || '').toLowerCase() === 'mi' || String(unit || '').toLowerCase() === 'miles'
    ? 'mi' : 'km';
}

/** Parse `mm:ss` or a legacy bare seconds integer without applying km bounds. */
function parsePaceClock(val) {
  const raw = String(val ?? '').trim();
  if (!raw) return null;
  if (raw.includes(':')) {
    const match = /^(\d{1,3}):(\d{1,2})$/.exec(raw);
    if (!match) return null;
    const minutes = Number(match[1]);
    const part = Number(match[2]);
    if (!Number.isFinite(minutes) || !Number.isFinite(part) || part >= 60) return null;
    return minutes * 60 + part;
  }
  if (!/^\d+$/.test(raw)) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) ? seconds : null;
}

/**
 * Parse the athlete's threshold pace. Accepts `mm:ss` (the Settings and
 * analytics fields) and a legacy bare integer of seconds.
 *
 * Returns null for empty, malformed or implausible input. `4.30` is a typo for
 * `4:30`, not four seconds: a dot is never a valid separator, and a pace below
 * one minute or above one hour is not a running threshold. The caller must
 * leave the stored value untouched when this returns null.
 * @param {string|number|null|undefined} val
 * @returns {number|null} seconds
 */
export function parseThresholdPace(val) {
  const seconds = parsePaceClock(val);
  if (seconds == null) return null;
  if (seconds < THRESHOLD_PACE_MIN_SECONDS || seconds > THRESHOLD_PACE_MAX_SECONDS) return null;
  return seconds;
}

/** Display seconds for one km/mile, rounded to the unit's whole second. */
export function displayPaceSeconds(secsPerKm, unit = 'km') {
  const value = Number(secsPerKm);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(normalizePaceUnit(unit) === 'mi' ? value / KM_TO_MI : value);
}

/** Canonical seconds/km from a per-unit display value. */
export function canonicalPaceSeconds(displaySeconds, unit = 'km') {
  const value = Number(displaySeconds);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(normalizePaceUnit(unit) === 'mi' ? value * KM_TO_MI : value);
}

/** `m:ss` for the selected pace unit, without a suffix. */
export function formatPaceValue(secsPerKm, unit = 'km') {
  const display = displayPaceSeconds(secsPerKm, unit);
  if (display == null) return '';
  return formatPaceClock(display);
}

/** `m:ss/km` or `m:ss/mi`. */
export function formatPace(secsPerKm, unit = 'km') {
  const value = formatPaceValue(secsPerKm, unit);
  return value ? `${value}/${normalizePaceUnit(unit)}` : '--';
}

/**
 * Parse a threshold pace entered in the athlete's selected distance unit and
 * return canonical seconds per kilometre. Invalid/implausible values return
 * null so the stored setting is never overwritten.
 */
export function parseThresholdPaceForUnit(val, unit = 'km') {
  const display = parsePaceClock(val);
  if (display == null) return null;
  const canonical = canonicalPaceSeconds(display, unit);
  if (canonical == null) return null;
  if (canonical < THRESHOLD_PACE_MIN_SECONDS || canonical > THRESHOLD_PACE_MAX_SECONDS) return null;
  return canonical;
}

export function rpeColour(rpe) {
  if (rpe === 0) return '#3b82f6';
  if (rpe < 6)  return '#10b981';
  if (rpe < 8)  return '#f59e0b';
  return '#ef4444';
}

export function paceZoneColour(secsPerKm, thresholdSecs) {
  const easy      = thresholdSecs ? thresholdSecs + 60  : (CONFIG.paceZoneEasy      || 360);
  const tempo     = thresholdSecs ? thresholdSecs + 30  : (CONFIG.paceZoneTempo     || 300);
  const threshold = thresholdSecs                       || (CONFIG.paceZoneThreshold || 270);
  if (secsPerKm === 0) return '#3b82f6';
  if (secsPerKm > easy)      return '#10b981';
  if (secsPerKm > tempo)     return '#f59e0b';
  if (secsPerKm > threshold) return '#ef4444';
  return '#a855f7';
}
