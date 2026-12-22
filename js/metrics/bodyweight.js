// @ts-check
// =============================================================================
// BODYWEIGHT TREND (js/metrics/bodyweight.js)
//
// Pure helpers behind the Progress → Body weight graph. A single morning can
// move more with salt and water than a real week's change, so the number worth
// steering is the trend, not one weigh-in:
//   • weekly means for the history list
//   • a least-squares weekly rate over the last 21 days
//   • an optional lose/gain/hold corridor and an on-pace verdict
// No DOM and no state mutation; the view and its tests share this vocabulary.
// =============================================================================

import { addDaysISO, calendarWeekStart, dateKey, daysBetween, localDayKey } from '../dates.js';

export const RATE_WINDOW_DAYS = 21;
export const RATE_MIN_WEIGHINS = 6;
export const RATE_MIN_SPAN_DAYS = 10;
/** Canonical-kilogram ceiling shared by the sheet and imported readings. */
export const MAX_BODYWEIGHT_KG = 500;

/**
 * @typedef {{ date: string, weight: number }} WeighIn
 * @typedef {{ dir: 'lose'|'gain'|'hold', by?: '%'|'w', lo?: number, hi?: number }} RateGoal
 */

/**
 * Valid weigh-ins, oldest first. Duplicate dates keep the last reading, matching
 * the one-entry-per-day storage rule.
 * @param {any} log
 * @returns {WeighIn[]}
 */
/**
 * The DISPLAY label for a body weight: 'kg' or 'lb'. Weigh-ins are stored in the
 * athlete's then-current unit and never converted, so this only names the number.
 * One helper because the sheet, the Measures model and the delete confirmations
 * all quote the same value.
 * @param {any} state
 * @returns {'kg'|'lb'}
 */
export function weightUnitLabel(state) {
  return state?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
}

export function normalizeWeighIns(log) {
  /** @type {Map<string, number>} */
  const byDate = new Map();
  for (const entry of Array.isArray(log) ? log : []) {
    try {
      const rawDate = typeof entry?.date === 'string' ? entry.date.trim() : '';
      const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? localDayKey(rawDate) : null;
      const rawWeight = entry?.weight;
      const weight = typeof rawWeight === 'number'
        ? rawWeight
        : (typeof rawWeight === 'string' && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(rawWeight.trim()) ? Number(rawWeight) : NaN);
      if (!date || !Number.isFinite(weight) || weight <= 0 || weight > MAX_BODYWEIGHT_KG) continue;
      byDate.set(date, weight);
    } catch { /* malformed imported row: ignore, never replace a valid reading */ }
  }
  return [...byDate.entries()]
    .map(([date, weight]) => ({ date, weight }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Write one weigh-in for a date, collapsing EVERY duplicate row.
 *
 * Readers keep the LAST valid row for a date (`normalizeWeighIns`). Writing only
 * the first match therefore made a correction invisible: storage became
 * `[80, 80]` → `[82, 80]` and every screen still showed 80. A restore or import
 * can create duplicates, so the writer must own the same rule as the reader.
 *
 * @param {any} log
 * @param {string} date
 * @param {number} weight
 * @returns {Array<{date:string, weight:number}>}
 */
export function upsertWeighIn(log, date, weight) {
  const rows = (Array.isArray(log) ? log : []).filter((row) => row?.date !== date);
  rows.push({ date, weight });
  return rows;
}

/**
 * The latest VALID weigh-in by date, not by array order. A back-dated entry
 * appended after today's must not become "current".
 * @param {any} log
 * @returns {{date: string, weight: number}|null}
 */
export function latestWeighIn(log) {
  const rows = normalizeWeighIns(log);
  if (rows.length) return rows[rows.length - 1];
  // Legacy logs written before weigh-ins carried dates are still real readings.
  // Prefer dated rows (above), but never ask for a bodyweight the athlete has
  // already logged just because the entry predates the date field.
  for (let index = (Array.isArray(log) ? log.length : 0) - 1; index >= 0; index -= 1) {
    const entry = log[index];
    const weight = Number(entry?.weight);
    if (!entry?.date && Number.isFinite(weight) && weight > 0) return { date: '', weight };
  }
  return null;
}

/** Integer local-calendar day index; DST cannot change the regression slope. */
function calendarDayNumber(dateISO) {
  const [year, month, day] = dateISO.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
}

/**
 * The calendar week a date belongs to, as an ISO date.
 * @param {string} dateISO
 * @param {'mon'|'sun'|string} [weekStartDay]
 */
export function weekStartOf(dateISO, weekStartDay = 'mon') {
  // Delegates to the ONE calendar-week rule in dates.js so bodyweight cannot
  // drift from Pulse/analytics if the rule ever changes again.
  return /** @type {string} */ (calendarWeekStart(dateISO, weekStartDay));
}

/**
 * Weekly means, newest week first. `delta` is this mean minus the previous
 * week's mean (null for the oldest week). Entries are newest first.
 * @param {any} log
 * @param {'mon'|'sun'|string} [weekStartDay]
 */
export function weeklyWeights(log, weekStartDay = 'mon') {
  /** @type {Map<string, WeighIn[]>} */
  const groups = new Map();
  for (const entry of normalizeWeighIns(log)) {
    const key = weekStartOf(entry.date, weekStartDay);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)?.push(entry);
  }
  const weeks = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, entries]) => ({
      key,
      avg: entries.reduce((sum, entry) => sum + entry.weight, 0) / entries.length,
      n: entries.length,
      entries: [...entries].sort((a, b) => b.date.localeCompare(a.date)),
      delta: /** @type {number|null} */ (null),
    }));
  weeks.forEach((week, index) => {
    if (index > 0) week.delta = week.avg - weeks[index - 1].avg;
  });
  return weeks.reverse();
}

/**
 * Least-squares trend through the weigh-ins of the last `days` days.
 * Returns `{ enough: false }` until there are enough readings spread far enough
 * apart; a single salty dinner must not produce a confident weekly rate.
 * @param {any} log
 * @param {{ now?: number, days?: number, tz?: string }} [options]
 */
export function weightRate(log, { now = Date.now(), days = RATE_WINDOW_DAYS, tz = undefined } = {}) {
  const toKey = dateKey(new Date(now), tz);
  const fromKey = addDaysISO(toKey, -(days - 1));
  if (!fromKey || !toKey) return { enough: /** @type {const} */ (false), n: 0, spanDays: 0, days };
  const points = normalizeWeighIns(log)
    .filter((entry) => entry.date >= fromKey && entry.date <= toKey)
    .map((entry) => ({ date: entry.date, x: calendarDayNumber(entry.date), y: entry.weight }));

  const n = points.length;
  const spanDays = n ? daysBetween(points[0].date, points[n - 1].date) : 0;
  if (n < RATE_MIN_WEIGHINS || spanDays < RATE_MIN_SPAN_DAYS - 0.5) {
    return { enough: /** @type {const} */ (false), n, spanDays, days, from: fromKey, to: toKey };
  }

  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const point of points) {
    num += (point.x - meanX) * (point.y - meanY);
    den += (point.x - meanX) ** 2;
  }
  const perDay = den > 0 ? num / den : 0;
  const perWeek = perDay * 7;
  return {
    enough: /** @type {const} */ (true),
    n,
    spanDays,
    days,
    perWeek,
    pct: meanY > 0 ? (perWeek / meanY) * 100 : 0,
    mean: meanY,
    from: fromKey,
    to: toKey,
  };
}

/**
 * Normalise a corridor into signed bounds in the chosen unit.
 * `%` values are percentages per week; `w` values are the profile's weight unit.
 * @param {RateGoal|null|undefined} goal
 * @returns {{ dir: 'lose'|'gain'|'hold', by: '%'|'w', min: number, max: number }|null}
 */
export function rateCorridor(goal) {
  if (!goal || !['lose', 'gain', 'hold'].includes(goal.dir)) return null;
  const lo = Math.abs(Number(goal.lo) || 0);
  const hi = Math.abs(Number(goal.hi) || 0);
  const [a, b] = lo <= hi ? [lo, hi] : [hi, lo];
  if (!(b > 0)) return null;
  const by = goal.by === 'w' ? 'w' : '%';
  if (goal.dir === 'hold') return { dir: 'hold', by, min: -b, max: b };
  return goal.dir === 'lose' ? { dir: 'lose', by, min: -b, max: -a } : { dir: 'gain', by, min: a, max: b };
}

/**
 * @param {ReturnType<typeof weightRate>} rate
 * @param {RateGoal|null|undefined} goal
 * @returns {'in'|'slow'|'fast'|'off'|null}
 */
export function rateStatus(rate, goal) {
  const corridor = rateCorridor(goal);
  if (!corridor || !rate?.enough) return null;
  const value = corridor.by === 'w' ? rate.perWeek : rate.pct;
  const rounded = Math.round(value * 100) / 100;
  if (rounded >= corridor.min && rounded <= corridor.max) return 'in';
  if (corridor.dir === 'hold') return 'off';
  if (corridor.dir === 'lose') return rounded < corridor.min ? 'fast' : 'slow';
  return rounded > corridor.max ? 'fast' : 'slow';
}

/**
 * The verdict for a weekly rate against the athlete's own corridor. One owner
 * for the words: Progress and the Home card must never phrase the same status
 * differently.
 * @param {'in'|'slow'|'fast'|'off'|null|undefined} status
 * @returns {string}
 */
export function rateStatusLabel(status) {
  return {
    in: 'On pace',
    slow: 'Slower than planned',
    fast: 'Faster than planned',
    off: 'Outside your range',
  }[status] || '';
}

/**
 * Everything the Progress bodyweight view needs.
 * @param {any} state
 * @param {{ now?: number, rangeDays?: number, tz?: string }} [options]
 */
export function buildBodyweightModel(state, { now = Date.now(), rangeDays = 90, tz = undefined } = {}) {
  const today = dateKey(new Date(now), tz);
  // A weigh-in dated in the future is a data-entry or import artefact; it must
  // never become "latest" or drive the change for a window that ends today.
  const log = normalizeWeighIns(state?.bodyWeightLog).filter((entry) => entry.date <= today);
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
  // Inclusive window: 30 days ENDING today is today-29 … today, not 31 days.
  const from = rangeDays > 0 ? addDaysISO(today, -(rangeDays - 1)) : '';
  const points = from ? log.filter((entry) => entry.date >= from) : log;
  const latest = log.length ? log[log.length - 1] : null;
  const recentFrom = addDaysISO(today, -6);
  const recent = log.filter((entry) => entry.date >= recentFrom);
  const average7 = recent.length
    ? recent.reduce((sum, entry) => sum + entry.weight, 0) / recent.length
    : null;
  const rate = weightRate(log, { now, tz });
  const goal = rateCorridor(state?.settings?.rateGoal);
  const status = rateStatus(rate, state?.settings?.rateGoal);
  const target = Number(state?.settings?.targetWeight);
  // Values stay CANONICAL KILOGRAMS: this model is shared with rate maths and
  // thresholds. Display surfaces convert through `formatWeight` / `fromCanonicalWeight`
  // exactly once, so a view can never double-convert.
  return {
    unit,
    points,
    latest,
    average7,
    weekly: weeklyWeights(points, state?.settings?.weekStartDay),
    rate,
    corridor: goal,
    status,
    targetWeight: Number.isFinite(target) && target > 0 ? target : null,
    rangeDays,
  };
}
