// @ts-check
// =============================================================================
// PROGRESS OVERVIEW STORY (js/analytics/progress-overview.js) — Progress 2.0
//
// The landing's one narrative: what this period added up to, how it moved over
// time (with an equal-length previous-period series), which records were earned
// and where the muscle work went. Every number is composed from an existing
// owner:
//
//   • period totals/comparison — buildRangeSummary + comparePeriodValues
//   • series                  — collectStrengthHistory (canonical set rules)
//   • recent records          — buildRecordIndex (shared e1RM PR index)
//   • muscle map / rows       — the already-built Muscles band model
//   • pinned trends           — buildExerciseDetailModel + favourites
//
// PURE. No DOM, no state mutation. The view formats only; it never re-derives.
// =============================================================================
import { addDaysISO, daysBetween, formatDayMonthShort, localDayKey } from '../dates.js';
import { collectStrengthHistory } from './strength-detail.js';
import { buildRangeSummary } from './range-summary.js';
import { buildRecordIndex } from '../strength/pr-index.js';
import { resolveExercise } from '../exercises/catalog.js';
import { favouriteIds } from '../exercises/favourites.js';
import { comparePeriodValues } from './period-comparison.js';
import { inRange } from './ranges.js';
import { buildExerciseDetailModel } from './exercise-detail.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const OVERVIEW_METRICS = Object.freeze(['volume', 'sets', 'sessions']);

/** @param {unknown} value @returns {'volume'|'sets'|'sessions'} */
export function normalizeOverviewMetric(value) {
  return value === 'sets' || value === 'sessions' ? value : 'volume';
}

function monthStart(iso) { return `${iso.slice(0, 7)}-01`; }

function monthLabel(iso, withYear) {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  return `${MONTHS[month - 1] || month}${withYear ? ` ’${String(year).slice(-2)}` : ''}`;
}

/** Validate a calendar key; invalid/absent input returns null. */
function safeDate(value) { return localDayKey(value); }

function weekdayOf(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()] || '';
}

function inclusiveDays(startISO, endISO) {
  return Math.max(1, (daysBetween(startISO, endISO) || 0) + 1);
}

/** One bucket per calendar day — used by 7D and short custom windows. */
function dailyBuckets(startISO, endISO) {
  const out = [];
  let cursor = startISO;
  let guard = 0;
  while (cursor && cursor <= endISO && guard < 370) {
    const weekday = weekdayOf(cursor);
    out.push({
      key: cursor,
      label: weekday,
      fullLabel: `${weekday} ${formatDayMonthShort(cursor)}`,
      startISO: cursor,
      endISO: cursor,
      dateISO: cursor,
    });
    cursor = /** @type {string} */ (addDaysISO(cursor, 1));
    guard += 1;
  }
  return out;
}

/** Split a bounded window into equal-length buckets, aligned to its end. */
function segmentedBuckets(startISO, endISO, requested) {
  const totalDays = inclusiveDays(startISO, endISO);
  const count = Math.max(1, Math.min(requested, totalDays));
  const base = Math.floor(totalDays / count);
  const remainder = totalDays % count;
  const out = [];
  let cursor = startISO;
  for (let i = 0; i < count; i += 1) {
    const span = base + (i < remainder ? 1 : 0);
    const end = /** @type {string} */ (addDaysISO(cursor, span - 1));
    out.push({
      key: cursor,
      label: formatDayMonthShort(cursor),
      fullLabel: span === 1 ? formatDayMonthShort(cursor) : `${formatDayMonthShort(cursor)} – ${formatDayMonthShort(end)}`,
      startISO: cursor,
      endISO: end,
    });
    cursor = /** @type {string} */ (addDaysISO(end, 1));
  }
  return out;
}

function monthBuckets(startISO, endISO) {
  let cursor = monthStart(startISO);
  const endKey = endISO.slice(0, 7);
  const withYear = startISO.slice(0, 4) !== endISO.slice(0, 4);
  const out = [];
  let guard = 0;
  while (cursor.slice(0, 7) <= endKey && guard < 48) {
    const key = cursor.slice(0, 7);
    const year = Number(cursor.slice(0, 4));
    const month = Number(cursor.slice(5, 7));
    const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const start = cursor < startISO ? startISO : cursor;
    const monthEnd = /** @type {string} */ (addDaysISO(next, -1));
    const end = monthEnd > endISO ? endISO : monthEnd;
    const label = monthLabel(cursor, withYear);
    out.push({
      key,
      label,
      fullLabel: label,
      startISO: start,
      endISO: end,
    });
    cursor = next;
    guard += 1;
  }
  return out;
}

function yearBuckets(startISO, endISO) {
  const first = Number(startISO.slice(0, 4));
  const last = Number(endISO.slice(0, 4));
  if (!Number.isFinite(first) || !Number.isFinite(last)) return [];
  const out = [];
  for (let year = first; year <= last && out.length < 30; year += 1) {
    out.push({
      key: String(year),
      label: String(year),
      fullLabel: String(year),
      startISO: `${year}-01-01`,
      endISO: `${year}-12-31`,
    });
  }
  return out;
}

/** The bucket plan for a range, chosen from the window length (never > 48). */
export function planOverviewBuckets(range, earliestISO) {
  if (!range || !range.endISO) return [];
  const startISO = safeDate(range.startISO) || safeDate(earliestISO) || safeDate(range.endISO);
  const endISO = safeDate(range.endISO);
  if (!startISO || !endISO) return [];
  const span = daysBetween(startISO, endISO);
  if (range.id === '7d') return dailyBuckets(startISO, endISO);
  if (range.id === '30d') return segmentedBuckets(startISO, endISO, 5);
  if (range.id === '3m') return segmentedBuckets(startISO, endISO, 6);
  if (range.id === '1y') return monthBuckets(startISO, endISO);
  if (range.id === 'custom') {
    if (span != null && span <= 13) return dailyBuckets(startISO, endISO);
    if (span != null && span <= 120) return segmentedBuckets(startISO, endISO, Math.min(6, inclusiveDays(startISO, endISO)));
    if (span != null && span > 1460) return yearBuckets(startISO, endISO);
    return monthBuckets(startISO, endISO);
  }
  if (span != null && span <= 120) return segmentedBuckets(startISO, endISO, 6);
  if (span != null && span > 1460) return yearBuckets(startISO, endISO);
  return monthBuckets(startISO, endISO);
}

/**
 * @param {Array<{ date: string, volumeKg: number, workingSets: number }>} records
 * @param {Array<{ key: string, label: string, fullLabel?: string, startISO: string, endISO: string, dateISO?: string }>} buckets
 */
function seriesFromRecords(records, buckets) {
  return buckets.map((bucket) => {
    let volumeKg = 0;
    let workingSets = 0;
    let sessions = 0;
    for (const record of records) {
      if (record.date < bucket.startISO || record.date > bucket.endISO) continue;
      volumeKg += Number(record.volumeKg) || 0;
      workingSets += Number(record.workingSets) || 0;
      sessions += 1;
    }
    return {
      key: bucket.key,
      label: bucket.label,
      fullLabel: bucket.fullLabel || bucket.label,
      startISO: bucket.startISO,
      endISO: bucket.endISO,
      dateISO: bucket.dateISO || bucket.endISO,
      volumeKg: Math.round(volumeKg),
      workingSets,
      sessions,
      hasSession: sessions > 0,
      isRest: sessions === 0,
      previous: null,
      prEvents: [],
      prCount: 0,
    };
  });
}

/** Attach the aligned previous-period values to every current bucket. */
function attachPreviousSeries(series, historyRecords, range, previous, buckets) {
  if (!previous || !buckets.length) return series;
  const totalDays = range?.days || inclusiveDays(range.startISO, range.endISO);
  const previousRecords = historyRecords.filter((record) => inRange(record.date, previous));
  return series.map((point, index) => {
    const bucket = buckets[index];
    const shift = totalDays;
    const prevStart = addDaysISO(bucket.startISO, -shift);
    const prevEnd = addDaysISO(bucket.endISO, -shift);
    let volumeKg = 0;
    let workingSets = 0;
    let sessions = 0;
    if (prevStart && prevEnd) {
      for (const record of previousRecords) {
        if (record.date < prevStart || record.date > prevEnd) continue;
        volumeKg += Number(record.volumeKg) || 0;
        workingSets += Number(record.workingSets) || 0;
        sessions += 1;
      }
    }
    return {
      ...point,
      previous: {
        volumeKg: Math.round(volumeKg),
        workingSets,
        sessions,
        startISO: prevStart,
        endISO: prevEnd,
      },
    };
  });
}

function compareFor(current, previous, key) {
  if (previous == null) return null;
  const currentValue = Number(current?.[key]) || 0;
  const previousValue = Number(previous?.[key]) || 0;
  const comparison = comparePeriodValues({ currentValue, previousValue, isCurrentWeek: false });
  return {
    currentValue,
    previousValue,
    direction: comparison.direction,
    percentageChange: comparison.percentageChange,
    isComparable: comparison.isComparable,
    absoluteChange: comparison.absoluteChange,
    message: comparison.message,
  };
}

/** Map a hub range onto the exercise-detail window vocabulary. */
function exerciseWindowFor(range) {
  if (!range) return 'all';
  if (range.id === 'custom' && range.startISO && range.endISO) {
    return { id: 'custom', startISO: range.startISO, endISO: range.endISO };
  }
  if (['7d', '30d', '3m', '1y', 'all'].includes(range.id)) return range.id;
  return 'all';
}

/** Pinned favourite exercises with their performance trend in this window. */
function buildPinnedExercises(state, range) {
  let ids = [];
  try { ids = favouriteIds(state); } catch { ids = []; }
  if (!ids.length) return [];
  const windowSpec = exerciseWindowFor(range);
  const now = new Date(`${range.endISO}T12:00:00`);
  const out = [];
  for (const id of ids.slice(0, 8)) {
    const canonical = resolveExercise(id);
    const name = canonical?.name || id;
    try {
      const model = buildExerciseDetailModel(state, name, { rangeSpec: windowSpec, metric: 'e1rm', now });
      const latestPoint = model.series[model.series.length - 1] || null;
      out.push({
        id: canonical?.id || `custom:${name}`,
        name,
        setupLabel: model.setupContext?.displayLabel || '',
        hasData: !!model.hasData,
        latestText: model.latest?.top?.text || '',
        latestDate: model.latest?.dateLabel || '',
        latestDateISO: model.latest?.date || '',
        changeText: model.change?.text || '',
        changeDirection: model.change?.direction || '',
        bestText: model.bestText || '',
        bestDate: model.best?.dateLabel || '',
        bestDateISO: model.best?.date || '',
        sessions: model.totals.sessions,
        prCount: model.prCount || 0,
        lastOutside: model.outsideRange?.latest
          ? { dateLabel: model.outsideRange.latest.dateLabel, topText: model.outsideRange.latest.top.text }
          : null,
        series: model.series.map((point) => ({
          date: point.date,
          dateLabel: point.dateLabel,
          value: Number(point.value) || 0,
          isPr: !!point.isPr,
        })).filter((point) => point.value > 0),
        latestPointDate: latestPoint?.date || '',
      });
    } catch {
      out.push({
        id: canonical?.id || `custom:${name}`,
        name,
        setupLabel: '',
        hasData: false,
        latestText: '',
        latestDate: '',
        latestDateISO: '',
        changeText: '',
        changeDirection: '',
        bestText: '',
        bestDate: '',
        bestDateISO: '',
        sessions: 0,
        prCount: 0,
        lastOutside: null,
        series: [],
        latestPointDate: '',
      });
    }
  }
  return out;
}

/**
 * Build the Progress overview story.
 *
 * @param {any} state
 * @param {{
 *   range: any,
 *   previous?: any,
 *   summary?: any,
 *   previousSummary?: any,
 *   todayISO?: string,
 *   models?: { muscles?: any, exercises?: any },
 * }} options
 */
export function buildProgressOverview(state, options) {
  const range = options?.range;
  if (!range) throw new Error('buildProgressOverview: range is required');
  const summary = options.summary || buildRangeSummary(state, { range });
  const previousSummary = options.previous
    ? (options.previousSummary || buildRangeSummary(state, { range: options.previous }))
    : null;

  const history = collectStrengthHistory(state || { weeks: {} }, { today: range.endISO });
  const records = history.records.filter((record) => inRange(record.date, range));
  const earliest = records[0]?.date || range.startISO || null;
  const buckets = planOverviewBuckets(range, earliest);

  // Record index is built before the series so PR events can mark the bucket
  // they happened in without a second PR rule.
  let recordIndex = null;
  try {
    recordIndex = buildRecordIndex(state || { weeks: {} });
  } catch { recordIndex = null; }

  let series = seriesFromRecords(records, buckets);
  series = attachPreviousSeries(series, history.records, range, options.previous, buckets);

  const bucketForDate = (date) => series.find((point) => date >= point.startISO && date <= point.endISO);
  const inRangePrEvents = (recordIndex?.allEvents ?? recordIndex?.feed ?? []).filter((event) => inRange(event.date, range));
  for (const event of inRangePrEvents) {
    const point = bucketForDate(event.date);
    if (!point) continue;
    point.prEvents.push({
      lift: event.lift,
      liftId: resolveExercise(event.lift)?.id || `custom:${event.lift}`,
      setupId: event.setupId || null,
      setupLabel: event.setupLabel || '',
      cohort: event.cohort || 'legacy',
      conventionLabel: event.conventionLabel || '',
      e1rm: event.e1rm,
      previousBest: event.previousBest,
      date: event.date,
    });
  }
  for (const point of series) {
    point.prCount = point.prEvents.length;
  }

  const comparisons = {
    volume: compareFor(summary, previousSummary, 'volumeKg'),
    sets: compareFor(summary, previousSummary, 'workingSets'),
    sessions: compareFor(summary, previousSummary, 'sessions'),
  };

  // Record cards: recent PR events inside the selected range, else the
  // athlete's all-time bests as an honest "Personal bests" fallback. The model
  // keeps canonical e1rm values; the view converts once at the unit boundary.
  const recent = [...inRangePrEvents]
    .sort((a, b) => b.date.localeCompare(a.date) || b.e1rm - a.e1rm || a.lift.localeCompare(b.lift))
    .slice(0, 6)
    .map((event) => {
      const canonical = resolveExercise(event.lift);
      const previousBest = Number(event.previousBest) || 0;
      const deltaKg = previousBest > 0 ? Math.round((event.e1rm - previousBest) * 10) / 10 : null;
      const deltaPct = previousBest > 0
        ? Math.round(((event.e1rm - previousBest) / previousBest) * 1000) / 10
        : null;
      return {
        kind: 'pr',
        isEstimate: true,
        lift: event.lift,
        liftId: canonical?.id || `custom:${event.lift}`,
        setupId: event.setupId || null,
        setupLabel: event.setupLabel || '',
        cohort: event.cohort || 'legacy',
        conventionLabel: event.conventionLabel || '',
        e1rm: event.e1rm,
        previousBest,
        deltaKg,
        deltaPct,
        date: event.date,
        prCount: 1,
      };
    });
  const bests = recent.length
    ? recent
    : (recordIndex?.rows || []).slice(0, 4).map((row) => ({
      kind: 'best',
      isEstimate: true,
      lift: row.lift,
      liftId: resolveExercise(row.lift)?.id || `custom:${row.lift}`,
      setupId: row.setupId || null,
      setupLabel: row.setupLabel || '',
      cohort: row.cohort || 'legacy',
      conventionLabel: row.conventionLabel || '',
      e1rm: row.bestE1rm,
      previousBest: null,
      deltaKg: null,
      deltaPct: null,
      date: row.bestDate,
      prCount: row.prCount,
    }));

  const muscleModel = options.models?.muscles || null;
  const allMuscles = Array.isArray(muscleModel?.muscles)
    ? muscleModel.muscles.map((row) => ({
      key: row.key,
      label: row.label,
      group: row.group,
      sets: row.sets,
      directSets: row.directSets ?? row.sets,
      assistingSets: row.assistingSets ?? 0,
      sharePct: row.sharePct,
      deltaPct: row.deltaPct,
      previousSets: row.previousSets ?? null,
      status: row.status,
      sessions: row.sessions,
      sessionsDelta: row.sessionsDelta ?? null,
      weekly: Array.isArray(row.weekly) ? row.weekly : [],
      exercises: Array.isArray(row.exercises) ? row.exercises : [],
      workouts: Array.isArray(row.workouts) ? row.workouts : [],
    }))
    : [];

  return {
    range,
    previousRange: options.previous || null,
    unit: state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
    summary,
    previousSummary,
    hasData: !!summary?.hasData,
    comparisons,
    hasStrengthSeries: series.some((point) => point.sessions > 0),
    strengthSessionCount: records.length,
    series,
    metrics: {
      volume: summary.volumeKg,
      sets: summary.workingSets,
      sessions: summary.strengthSessions,
    },
    records: {
      cards: bests,
      featured: bests[0] || null,
      supporting: bests.slice(1, 5),
      isFallback: recent.length === 0,
      total: recordIndex?.feedTotal || 0,
      inRange: inRangePrEvents.length,
    },
    trainingMap: {
      hasData: !!muscleModel?.hasData,
      totalSets: muscleModel?.totalSets || 0,
      totalWorkingSets: muscleModel?.totalWorkingSets || 0,
      muscles: allMuscles,
      bodyMap: muscleModel?.bodyMap || null,
      range,
    },
    pinned: buildPinnedExercises(state, range),
  };
}
