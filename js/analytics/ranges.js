// @ts-check
// =============================================================================
// ANALYTICS RANGES (js/analytics/ranges.js)
//
// One time-range vocabulary for the Progress surface. Every band resolves its
// window through here, so "30D" means the same 30 days on every card, and so
// the comparison window is EQUAL LENGTH by construction rather than by hope.
//
// There is deliberately NO cap function. openHybrid is FOSS and nothing is
// gated, so "how far back may this user look" does not exist as a concept.
// `tests/progress_no_paywall.test.js` fails if one is ever added.
//
// Trailing windows end TODAY, which makes the comparison inherently
// elapsed-matched: a Wednesday is compared with the same 30 days up to the
// previous Wednesday, never with a full month.
//
// 7D is a rolling seven CALENDAR days including today (not a calendar week),
// so its previous window is the immediately preceding seven calendar days.
// Custom ranges use inclusive local calendar keys; date arithmetic runs on
// calendar keys through `addDaysISO`/`daysBetween`, never on local instants, so
// DST transitions cannot shorten or duplicate a day.
// =============================================================================
import { addDaysISO, formatWeekRange, localDayKey, todayKey } from '../dates.js';
import { weekStartOf } from './weekly-aggregate.js';

/**
 * @typedef {Object} RangePreset
 * @property {'7d'|'30d'|'3m'|'1y'|'all'} id
 * @property {string} label
 * @property {number|null} days  null = unbounded
 */

/** @type {ReadonlyArray<RangePreset>} */
export const RANGE_PRESETS = Object.freeze([
  { id: '7d', label: '7D', days: 7 },
  { id: '30d', label: '30D', days: 30 },
  { id: '3m', label: '3M', days: 90 },
  { id: '1y', label: '1Y', days: 365 },
  { id: 'all', label: 'All', days: null },
]);

export const DEFAULT_RANGE_ID = '30d';
export const CUSTOM_RANGE_ID = 'custom';

/** @param {unknown} id */
export function isRangeId(id) {
  return RANGE_PRESETS.some((preset) => preset.id === id);
}

/** @param {unknown} id */
export function isCustomRangeId(id) {
  return id === CUSTOM_RANGE_ID;
}

/** @param {unknown} value */
function validCalendarKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && localDayKey(value) === value;
}

/**
 * Validate two inclusive custom calendar dates. A future end is allowed by the
 * resolver (a device clock may move), but malformed keys and reversed order are
 * refused so a broken control can never silently show an invented range.
 *
 * @param {unknown} startISO
 * @param {unknown} endISO
 * @returns {{ ok: true, startISO: string, endISO: string, days: number } | { ok: false, reason: 'invalid-start'|'invalid-end'|'start-after-end' }}
 */
export function validateCustomRange(startISO, endISO) {
  if (!validCalendarKey(startISO)) return { ok: false, reason: 'invalid-start' };
  if (!validCalendarKey(endISO)) return { ok: false, reason: 'invalid-end' };
  if (/** @type {string} */ (startISO) > /** @type {string} */ (endISO)) {
    return { ok: false, reason: 'start-after-end' };
  }
  const start = /** @type {string} */ (startISO);
  const end = /** @type {string} */ (endISO);
  const days = Math.max(1, dateSpanDays(start, end));
  return { ok: true, startISO: start, endISO: end, days };
}

/** Inclusive day count between two valid keys (DST-independent). */
function dateSpanDays(startISO, endISO) {
  const a = Date.UTC(Number(startISO.slice(0, 4)), Number(startISO.slice(5, 7)) - 1, Number(startISO.slice(8, 10)));
  const b = Date.UTC(Number(endISO.slice(0, 4)), Number(endISO.slice(5, 7)) - 1, Number(endISO.slice(8, 10)));
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000) + 1;
}

/**
 * @typedef {Object} RangeSpec
 * @property {'7d'|'30d'|'3m'|'1y'|'all'|'custom'} id
 * @property {string} [startISO]
 * @property {string} [endISO]
 */

/**
 * Accept a preset id, a custom id with `startISO`/`endISO` options, or a
 * persisted spec object (`{ id: 'custom', startISO, endISO }`). Returns the
 * default preset spec for anything unrecognised or malformed, so a stale
 * imported preference can never crash the hub.
 *
 * @param {unknown} input
 * @param {{ startISO?: unknown, endISO?: unknown }} [options]
 * @returns {RangeSpec}
 */
export function normalizeRangeSpec(input, options = {}) {
  if (typeof input === 'string') {
    if (isRangeId(input)) return { id: /** @type {any} */ (input) };
    if (input === CUSTOM_RANGE_ID) {
      const custom = validateCustomRange(options.startISO, options.endISO);
      if (custom.ok) return { id: 'custom', startISO: custom.startISO, endISO: custom.endISO };
    }
    return { id: DEFAULT_RANGE_ID };
  }
  if (input && typeof input === 'object') {
    const raw = /** @type {any} */ (input);
    if (isRangeId(raw.id)) return { id: raw.id };
    if (raw.id === CUSTOM_RANGE_ID) {
      const custom = validateCustomRange(raw.startISO ?? options.startISO, raw.endISO ?? options.endISO);
      if (custom.ok) return { id: 'custom', startISO: custom.startISO, endISO: custom.endISO };
    }
  }
  return { id: DEFAULT_RANGE_ID };
}

/**
 * @typedef {Object} Range
 * @property {'7d'|'30d'|'3m'|'1y'|'all'|'custom'} id
 * @property {string} label
 * @property {string|null} startISO  null only for an unbounded range with no known first record
 * @property {string} endISO
 * @property {number|null} days
 * @property {number|null} elapsedDays
 * @property {boolean} isPartial     the final calendar week in the window is incomplete
 * @property {string} spanLabel      real dates, never a relative phrase
 * @property {RangeSpec} spec        the normalised selector that produced this window
 */

/**
 * Resolve a range preset (or custom range) into concrete dates.
 *
 * @param {unknown} id preset id, `'custom'` plus options.startISO/endISO, or a spec object
 * @param {string} [todayISO]
 * @param {{ earliestISO?: string|null, startISO?: string|null, endISO?: string|null }} [options]
 *   `earliestISO` bounds the `all` preset; `startISO`/`endISO` supply a custom window.
 * @returns {Range|null} null when `todayISO` is not a valid calendar key
 */
export function resolveRange(id, todayISO, options = {}) {
  const today = localDayKey(todayISO || todayKey());
  if (!today) return null;

  const spec = normalizeRangeSpec(id, options);
  const preset = RANGE_PRESETS.find((entry) => entry.id === spec.id) || null;

  let startISO;
  let days;
  let label;
  let endISO = today;
  if (spec.id === 'custom') {
    const custom = validateCustomRange(spec.startISO, spec.endISO);
    // normalizeRangeSpec already guaranteed valid; guard for hand-built specs.
    if (!custom.ok) return resolveRange(DEFAULT_RANGE_ID, today, options);
    startISO = custom.startISO;
    endISO = custom.endISO;
    days = custom.days;
    label = 'Custom';
  } else if (preset) {
    const earliest = localDayKey(options.earliestISO || '') || null;
    startISO = preset.days
      ? /** @type {string} */ (addDaysISO(today, -(preset.days - 1)))
      : earliest;
    days = preset.days;
    label = preset.label;
  } else {
    return resolveRange(DEFAULT_RANGE_ID, today, options);
  }

  // A window that ends mid-week leaves its final calendar week incomplete.
  // Charts mark that bar rather than drawing it as a full week.
  const lastWeekStart = weekStartOf(endISO);
  const isPartial = lastWeekStart
    ? endISO < /** @type {string} */ (addDaysISO(lastWeekStart, 6))
    : false;

  return {
    id: spec.id,
    label,
    startISO,
    endISO,
    days,
    elapsedDays: days,
    isPartial,
    spanLabel: startISO ? formatWeekRange(startISO, endISO) || 'Selected period' : 'All time',
    spec: /** @type {RangeSpec} */ (spec),
  };
}

/**
 * The immediately preceding window, same length, ending the day before `range`.
 * This is the ONLY comparison window the surface offers, so a period can never
 * be measured against one of a different size.
 *
 * @param {Range|null|undefined} range
 * @returns {{ id: string, startISO: string, endISO: string, days: number, label: string }|null}
 *   null for an unbounded range, which has no comparable previous window.
 */
export function previousRange(range) {
  if (!range || !range.days || !range.startISO) return null;
  const endISO = /** @type {string} */ (addDaysISO(range.startISO, -1));
  const startISO = /** @type {string} */ (addDaysISO(endISO, -(range.days - 1)));
  if (!startISO || !endISO) return null;
  return {
    id: range.id,
    startISO,
    endISO,
    days: range.days,
    label: formatWeekRange(startISO, endISO),
  };
}

/**
 * Is a calendar date inside a range? Inclusive on both ends, and an unbounded
 * range (null `startISO`) accepts everything up to `endISO`.
 *
 * @param {string} dateISO
 * @param {{ startISO: string|null, endISO: string }|null|undefined} range
 *   Only the two bounds are required, so a comparison window can be tested
 *   without inventing a full Range.
 */
export function inRange(dateISO, range) {
  const key = localDayKey(dateISO);
  if (!key || !range) return false;
  if (key > range.endISO) return false;
  return range.startISO ? key >= range.startISO : true;
}

/**
 * Persistable selection for a resolved range: presets persist as their id,
 * custom windows persist both inclusive dates.
 * @param {Range|null|undefined} range
 * @returns {RangeSpec|null}
 */
export function rangeSelectionFor(range) {
  if (!range) return null;
  if (range.id === CUSTOM_RANGE_ID && range.startISO && range.endISO) {
    return { id: 'custom', startISO: range.startISO, endISO: range.endISO };
  }
  if (isRangeId(range.id)) return { id: /** @type {any} */ (range.id) };
  return { id: DEFAULT_RANGE_ID };
}
