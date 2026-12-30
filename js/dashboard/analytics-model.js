// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — production Analytics read model
// -----------------------------------------------------------------------------
// Pure, read-only composition for the nine Analytics areas over the canonical
// 0.41.2 owners. No DOM, no storage writes, no state mutation and no parallel
// formula beyond documented view aggregates of canonical owner rows.
// =============================================================================
import {
  addDaysISO, formatWeekRange, localDayKey, daysBetween,
} from '../../js/dates.js';
import { dashboardSource } from './period.js';
import {
  activitySubtypeLabel, activityTypeLabel,
} from '../../js/activities/classification.js';
import {
  validateCustomRange, previousRange, inRange,
} from '../../js/analytics/ranges.js';
import { weekStartOf, weekdayKeyOf } from '../../js/analytics/weekly-aggregate.js';
import { buildRangeSummary } from '../../js/analytics/range-summary.js';
import { buildRecordIndex } from '../../js/strength/pr-index.js';
import { buildExerciseDetailModel } from '../../js/analytics/exercise-detail.js';
import { exercisePerformanceHistory } from '../../js/workout/exercise-history.js';
import { activeSetupContext } from '../../js/analytics/comparability.js';
import { setCalculationCohort } from '../../js/workout/set-calculator.js';
import { buildWeeklyStrengthVolumeDetail } from '../../js/analytics/strength-volume-detail.js';
import { buildMuscleLoadModel } from '../../js/analytics/muscle-load.js';
import { buildBlockReview } from '../../js/analytics/block-review.js';
import { buildBodyMetricsModel } from '../../js/analytics/body-metrics.js';
import { buildBodyweightModel } from '../../js/metrics/bodyweight.js';
import { RECOVERY_METRICS } from '../../js/analytics/recovery-detail.js';
import {
  recoveryMetricRows, buildPersonalBaseline, buildSleepConsistency,
  sleepDurationRows,
} from '../../js/analytics/recovery-baseline.js';
import { buildReadinessSnapshot } from '../../js/analytics/readiness.js';
import { buildRecoveryBrief } from '../../js/analytics/recovery-overview-model.js';
import { collectRunningHistory } from '../../js/analytics/running-detail.js';
import { buildEnduranceModel } from '../../js/analytics/endurance.js';
import { buildBestEfforts, formatEffortTime, formatEffortPace } from '../../js/analytics/best-efforts.js';
import { storedRunCadence } from '../../js/activities/cadence.js';
import { buildHybridTrainingLoad } from '../../js/metrics/hybrid-load.js';
import {
  buildLoadBaselineEvidence, dailyTrainingLoadTimeline, dailyLoadBreakdownTimeline,
} from '../../js/metrics/training-load.js';
import { recomputeLoadMetrics, λ_ATL, λ_CTL } from '../../js/brain/load_models.js';
import { formatFormTSB } from '../../js/metrics/metrics-load.js';
import { buildPlanAnalytics } from '../../js/programs/plan-analytics.js';
import { comparePeriodValues } from '../../js/analytics/period-comparison.js';
import {
  buildLiftOptions, buildTodayPerformanceIndicators,
  loadDisplaySummary, compareKnownLoad, formatDurationMinutes,
  formatPace, formatDistanceKm, formatWeightValue, formatSleepHoursMinutes,
} from './dashboard-model.js';
import { MUSCLE_LABELS, MUSCLE_GROUPS } from '../../js/analytics/calculations/volume-landmarks.js';
import { muscleCreditsForExercise, resolveExercise } from '../../js/exercises/catalog.js';
import { formatDistance, formatDuration, isValidWorkingSet, setSummary } from '../../js/set-utils.js';
import { fromCanonicalWeight } from '../../js/metrics/weight-unit.js';
import { strengthSetsTotals } from './strength-accounting.js';
import { betterObservation, extractStrengthObservations } from './strength-metrics.js';

export const ANALYTICS_AREAS = Object.freeze([
  { id: 'overview', label: 'Overview', icon: 'progress', gate: null },
  { id: 'strength', label: 'Strength', icon: 'train', gate: null },
  { id: 'load', label: 'Load', icon: 'pulse', gate: 'recovery' },
  { id: 'conditioning', label: 'F45 & Conditioning', icon: 'pulse', gate: null },
  { id: 'running', label: 'Running', icon: 'run', gate: 'running' },
  { id: 'recovery', label: 'Recovery', icon: 'rest', gate: 'recovery' },
  { id: 'body', label: 'Body', icon: 'body', gate: null },
  { id: 'motorsport', label: 'Motorsport', icon: 'bike', gate: null },
  { id: 'consistency', label: 'Consistency', icon: 'plans', gate: null },
]);

export const COMPLETED_WEEK_RANGES = Object.freeze([
  { id: '4w', weeks: 4, label: '4W', longLabel: '4 completed weeks' },
  { id: '8w', weeks: 8, label: '8W', longLabel: '8 completed weeks' },
  { id: '12w', weeks: 12, label: '12W', longLabel: '12 completed weeks' },
  { id: '26w', weeks: 26, label: '26W', longLabel: '26 completed weeks' },
  { id: '52w', weeks: 52, label: '52W', longLabel: '52 completed weeks' },
]);

export const ANALYTICS_RANGE_OPTIONS = Object.freeze([
  { id: '7d', label: '1W', longLabel: 'Last 7 days' },
  { id: '30d', label: '1M', longLabel: 'Last 30 days' },
  { id: '3m', label: '3M', longLabel: 'Last 3 months' },
  { id: '6m', label: '6M', longLabel: 'Last 6 months' },
  { id: '1y', label: '1Y', longLabel: 'Last 1 year' },
  { id: 'all', label: 'All', longLabel: 'All time' },
  ...COMPLETED_WEEK_RANGES.map((entry) => ({ id: entry.id, label: entry.label, longLabel: entry.longLabel })),
  { id: 'custom', label: 'Custom', longLabel: 'Custom dates' },
]);

/** Primary rolling/custom controls shown first; completed-week ranges are secondary. */
export const PRIMARY_ANALYTICS_RANGE_IDS = Object.freeze(['7d', '30d', '3m', '6m', '1y', 'all', 'custom']);

const DAY_MS = 86400000;
const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const int = (value) => Math.round(Number(value) || 0);
const fmtNumber = (value) => int(value).toLocaleString('en-AU');
const fmtVolumeValue = (value) => (Number.isInteger(Number(value)) ? fmtNumber(value) : fmtDecimal(value, 1));
const fmtDecimal = (value, decimals = 1) => {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-AU', { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
};
const fmtDate = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[m - 1]} ${y}`;
};
const shortDate = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  const [, m, d] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[m - 1]}`;
};
const inclusiveDays = (start, end) => (start && end ? Math.max(1, (daysBetween(start, end) ?? 0) + 1) : 0);
const inDateRange = (date, start, end) => !!date && date >= start && date <= end;

function mean(values) {
  const nums = values.map(Number).filter(Number.isFinite);
  if (!nums.length) return null;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}
function maxFinite(values) {
  const nums = values.map(Number).filter(Number.isFinite);
  return nums.length ? Math.max(...nums) : null;
}
function weightedMean(values, weights) {
  let total = 0;
  let weightTotal = 0;
  values.forEach((value, index) => {
    const w = Number(weights[index]) || 0;
    const v = Number(value);
    if (!Number.isFinite(v) || !(w > 0)) return;
    total += v * w;
    weightTotal += w;
  });
  return weightTotal > 0 ? total / weightTotal : null;
}

// ── Range resolution ────────────────────────────────────────────────────────
export function resolveAnalyticsRange(spec, todayISO, {
  tz = undefined, weekStartDay = 'mon', anchorOffset = 0, earliestISO = null,
} = {}) {
  const today = localDayKey(todayISO || new Date());
  const weekStart = weekStartDay === 'sun' ? 'sun' : 'mon';
  const completed = COMPLETED_WEEK_RANGES.find((entry) => entry.id === String(spec || ''));
  const offset = Math.min(0, Number.isInteger(Number(anchorOffset)) ? Number(anchorOffset) : 0);
  /** @type {any} */
  let range;
  if (completed) {
    const currentWeekStart = weekStartOf(today, weekStart);
    const lastCompletedEnd = /** @type {string} */ (addDaysISO(currentWeekStart, -1));
    const endISO = /** @type {string} */ (addDaysISO(lastCompletedEnd, offset * completed.weeks * 7));
    const startISO = /** @type {string} */ (addDaysISO(endISO, -(completed.weeks * 7 - 1)));
    range = {
      id: completed.id,
      label: completed.longLabel,
      shortLabel: completed.label,
      kind: 'completed-weeks',
      startISO,
      endISO,
      days: completed.weeks * 7,
      elapsedDays: completed.weeks * 7,
      isPartial: false,
      spanLabel: formatWeekRange(startISO, endISO),
      spec: { id: completed.id, offset },
      offset,
      weeks: completed.weeks,
      completed: true,
    };
  } else if (spec && typeof spec === 'object' && spec.id === 'custom') {
    const custom = validateCustomRange(spec.startISO, spec.endISO);
    const startISO = custom.ok ? custom.startISO : /** @type {string} */ (addDaysISO(today, -29));
    const endISO = custom.ok ? custom.endISO : today;
    const days = inclusiveDays(startISO, endISO);
    const lastWeekStart = weekStartOf(endISO, weekStart);
    const isPartial = lastWeekStart ? endISO < /** @type {string} */ (addDaysISO(lastWeekStart, 6)) : false;
    range = {
      id: 'custom', label: 'Custom', shortLabel: 'Custom', kind: 'custom',
      startISO, endISO, days, elapsedDays: days, isPartial,
      spanLabel: formatWeekRange(startISO, endISO), spec: { id: 'custom', startISO, endISO },
      offset: 0,
    };
  } else {
    const id = ['7d', '30d', '3m', '6m', '1y', 'all'].includes(String(spec)) ? String(spec) : '30d';
    const earliest = earliestISO ? localDayKey(earliestISO) : null;
    const { resolveRange } = { resolveRange: null };
    void resolveRange;
    // Standard ranges are resolved here so anchor offsets can shift the whole
    // window without changing canonical range vocabulary. 7d/30d/3m/6m/1y are
    // fixed-length rolling windows that can be historical with previous/next.
    let days = id === '7d' ? 7 : id === '30d' ? 30 : id === '3m' ? 90 : id === '6m' ? 180 : id === '1y' ? 365 : null;
    let endISO = today;
    let startISO;
    if (id === 'all') {
      startISO = earliest;
    } else {
      endISO = /** @type {string} */ (addDaysISO(today, offset * /** @type {number} */ (days)));
      startISO = /** @type {string} */ (addDaysISO(endISO, -/** @type {number} */ (days) + 1));
    }
    const lastWeekStart = weekStartOf(endISO, weekStart);
    const isPartial = offset === 0 && id !== 'all' && lastWeekStart
      ? endISO < /** @type {string} */ (addDaysISO(lastWeekStart, 6))
      : false;
    const label = ANALYTICS_RANGE_OPTIONS.find((entry) => entry.id === id)?.longLabel || id;
    range = {
      id, label, shortLabel: id.toUpperCase(), kind: id === 'all' ? 'all-time' : 'rolling',
      startISO, endISO, days, elapsedDays: days, isPartial,
      spanLabel: startISO ? formatWeekRange(startISO, endISO) : 'All time',
      spec: { id, offset }, offset,
    };
  }
  const previous = /** @type {any} */ (previousRange(range));
  if (previous) {
    previous.isPartial = false;
    previous.spanLabel = formatWeekRange(previous.startISO, previous.endISO);
  }
  return {
    range,
    previous,
    anchorOffset: offset,
    canGoNext: offset < 0,
    canGoPrevious: true,
    partial: range.isPartial === true,
    periodNote: range.id === 'all'
      ? 'All recorded history through the range end; there is no equal-length previous period.'
      : range.isPartial
        ? `${range.startISO} to ${range.endISO} ends mid-week, so the final calendar week is partial. The previous period is equal-length.`
        : `${range.startISO} to ${range.endISO} inclusive. Comparison uses the immediately preceding equal-length window.`,
  };
}

function bucketList(range) {
  if (!range) return [];
  const buckets = [];
  const start = range.startISO || range.endISO;
  const end = range.endISO;
  const totalDays = inclusiveDays(start, end);
  if (range.kind === 'completed-weeks') {
    for (let i = 0; i < range.weeks; i += 1) {
      const s = addDaysISO(start, i * 7);
      buckets.push({ key: s, startISO: s, endISO: addDaysISO(s, 6), label: shortDate(s), fullLabel: `${shortDate(s)} – ${shortDate(addDaysISO(s, 6))}` });
    }
    return buckets;
  }
  if (totalDays <= 14) {
    for (let i = 0; i < totalDays; i += 1) {
      const s = addDaysISO(start, i);
      buckets.push({ key: s, startISO: s, endISO: s, label: shortDate(s), fullLabel: fmtDate(s), dateISO: s });
    }
    return buckets;
  }
  if (totalDays <= 126) {
    let cursor = start;
    let i = 0;
    while (cursor <= end && i < 60) {
      const e = addDaysISO(cursor, 6) <= end ? addDaysISO(cursor, 6) : end;
      buckets.push({ key: cursor, startISO: cursor, endISO: e, label: shortDate(cursor), fullLabel: `${shortDate(cursor)} – ${shortDate(e)}` });
      cursor = addDaysISO(cursor, 7);
      i += 1;
    }
    return buckets;
  }
  // Monthly buckets for long ranges.
  let [y, m] = start.split('-').map(Number);
  let guard = 0;
  while (guard < 120) {
    const monthStart = `${y}-${String(m).padStart(2, '0')}-01`;
    if (monthStart > end) break;
    const nextY = m === 12 ? y + 1 : y;
    const nextM = m === 12 ? 1 : m + 1;
    const nextStart = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
    const monthEnd = addDaysISO(nextStart, -1);
    const s = monthStart < start ? start : monthStart;
    const e = monthEnd > end ? end : monthEnd;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    buckets.push({ key: monthStart, startISO: s, endISO: e, label: `${months[m - 1]} ${String(y).slice(2)}`, fullLabel: `${months[m - 1]} ${y}` });
    y = nextY; m = nextM; guard += 1;
  }
  return buckets;
}

function makeComparison(current, previous, { lowerIsBetter = false, kind = 'sum', unit = '' } = {}) {
  if (previous == null) {
    return { hasPrevious: false, isComparable: false, direction: 'none', text: 'No previous period to compare', current, previous: null };
  }
  const result = comparePeriodValues({
    currentValue: Number(current) || 0,
    previousValue: Number(previous) || 0,
    isCurrentWeek: false,
  });
  if (!result.isComparable) {
    const message = Number(previous) === 0
      ? (Number(current) === 0 ? 'No recorded activity in either period' : 'No previous recorded data to compare')
      : (result.message || 'Not enough previous data to compare');
    return {
      hasPrevious: true, isComparable: false, direction: result.direction || 'none',
      current, previous, text: message,
      kind,
    };
  }
  const favourable = lowerIsBetter ? result.absoluteChange < 0 : result.absoluteChange > 0;
  // Percentages are only meaningful against a positive baseline. Signed metrics
  // such as TSB can legitimately have a negative previous value; show the
  // absolute change there instead of the owner's signed-denominator percentage.
  const positiveBaseline = Number(previous) > 0;
  const percentageChange = positiveBaseline ? result.percentageChange : null;
  let text;
  if (result.absoluteChange === 0) text = 'Unchanged vs previous period';
  else if (percentageChange != null) text = `${percentageChange > 0 ? '+' : ''}${percentageChange}% vs previous period${unit ? ` (${unit})` : ''}`;
  else {
    const absolute = Math.round(Number(result.absoluteChange) * 10) / 10;
    text = `${absolute > 0 ? '+' : ''}${absolute}${unit ? ` ${unit}` : ''} vs previous period`;
  }
  return {
    hasPrevious: true,
    isComparable: true,
    direction: result.direction,
    percentageChange,
    absoluteChange: result.absoluteChange,
    favourable,
    text,
    current,
    previous,
    kind,
  };
}

/**
 * Duration evidence for a session list: a recorded session with no recorded
 * duration is "duration unknown", never a recorded zero-minute session.
 * @param {any[]|null|undefined} sessions
 */
function durationFacts(sessions) {
  const list = Array.isArray(sessions) ? sessions.filter(Boolean) : [];
  const known = list.filter((session) => Number(session?.durationSec) > 0);
  return { total: list.length, known: known.length, unknown: Math.max(0, list.length - known.length) };
}

/**
 * Compare recorded duration without collapsing "no sessions" or "duration
 * not recorded" into a zero-minute total.
 */
function makeDurationComparison({
  currentMinutes, previousMinutes, currentSessions, previousSessions,
  hasPrevious = true, unit = 'minutes', subject = 'activity',
}) {
  const current = durationFacts(currentSessions);
  const previous = durationFacts(previousSessions);
  const base = {
    hasPrevious: !!hasPrevious, isComparable: false, direction: 'none', kind: 'sum', unit,
    current: current.known ? currentMinutes : null,
    previous: previous.known ? previousMinutes : null,
  };
  if (!hasPrevious) return { ...base, text: 'No previous period to compare' };
  const currentAny = current.total > 0;
  const previousAny = previous.total > 0;
  if (!currentAny && !previousAny) return { ...base, text: `No recorded ${subject} in either period` };
  const currentUnknown = currentAny && !current.known;
  const previousUnknown = previousAny && !previous.known;
  if (currentUnknown && previousUnknown) return { ...base, text: 'Recorded duration unknown in both periods' };
  if (currentUnknown) {
    return { ...base, text: previousAny
      ? 'Recorded duration unknown in this period'
      : 'Recorded duration unknown in this period; no recorded activity in previous period' };
  }
  if (previousUnknown) {
    return { ...base, text: currentAny
      ? 'Recorded duration unknown in previous period'
      : 'No recorded activity in this period; recorded duration unknown in previous period' };
  }
  if (!currentAny) return { ...base, text: `No recorded ${subject} in this period` };
  if (!previousAny) return { ...base, text: `No recorded ${subject} in previous period` };
  return { ...makeComparison(currentMinutes, previousMinutes, { kind: 'sum', unit }), hasPrevious: true };
}

/** Compare values with explicit presence, so an empty observation window is not zero. */
function makePresenceComparison({
  currentValue, previousValue, currentPresent, previousPresent, hasPrevious = true,
  kind = 'sum', unit = '', lowerIsBetter = false,
  noCurrentText = 'No recorded observations in this period',
  noPreviousText = 'No recorded observations in previous period',
  noBothText = 'No recorded observations in either period',
}) {
  const base = {
    hasPrevious: !!hasPrevious, isComparable: false, direction: 'none', kind,
    current: currentPresent ? currentValue : null,
    previous: previousPresent ? previousValue : null,
  };
  if (!hasPrevious) return { ...base, text: 'No previous period to compare' };
  if (!currentPresent && !previousPresent) return { ...base, text: noBothText };
  if (!currentPresent) return { ...base, text: noCurrentText };
  if (!previousPresent) return { ...base, text: noPreviousText };
  const unitSuffix = unit === '%' ? '%' : unit ? ` ${unit}` : '';
  const currentNumber = Number(currentValue);
  const previousNumber = Number(previousValue);
  // Presence is explicit above, so a genuine recorded zero is comparable
  // data rather than the same thing as an empty window.
  if (currentNumber === 0 && previousNumber === 0) {
    return {
      ...base, hasPrevious: true, isComparable: true, direction: 'flat', favourable: false,
      absoluteChange: 0, percentageChange: null,
      text: `Unchanged vs previous period (0${unitSuffix} recorded in both periods)`,
    };
  }
  if (previousNumber === 0) {
    const diff = currentNumber;
    return {
      ...base, hasPrevious: true, isComparable: false, direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
      absoluteChange: diff, percentageChange: null,
      text: `${diff > 0 ? '+' : '−'}${fmtNumber(Math.abs(diff))}${unitSuffix} vs previous period (0${unitSuffix} recorded)`,
    };
  }
  return { ...makeComparison(currentValue, previousValue, { kind, unit, lowerIsBetter }), hasPrevious: true, kind };
}

function disclosure({ source, calculation, aggregate, freshness, coverage, limitations = [], missing = [] }) {
  return {
    source,
    calculation,
    aggregate,
    freshness: freshness || 'Not recorded',
    coverage: coverage || 'Not available',
    limitations: limitations.filter(Boolean),
    missing: missing.filter(Boolean),
  };
}

function makeChart({
  id, title, description, points, series, unitLabel, yLabel, xLabel, comparison, details = [], drilldownLabel = 'Open period detail',
  lowerIsBetter = false, emptyHeadline = 'No data in this range', previous = null,
}) {
  const hasData = points.some((point) => point.value != null || (point.value2 != null) || (point.value3 != null));
  const previousPoints = previous?.points || [];
  const hasPrevious = previousPoints.some((point) => point.value != null);
  return {
    id, title, description, points, series, unitLabel, yLabel, xLabel, comparison, details,
    drilldownLabel, lowerIsBetter, hasData, emptyHeadline,
    gaps: points.filter((point) => point.value == null).length,
    previous: previous ? {
      label: previous.label || 'Previous period',
      startISO: previous.startISO || null,
      endISO: previous.endISO || null,
      points: previousPoints,
      hasData: hasPrevious,
      gaps: previousPoints.filter((point) => point.value == null).length,
    } : null,
  };
}

function alignedPreviousBuckets(range, previous, buckets) {
  if (!previous || !range?.startISO || !previous?.startISO) return [];
  return (buckets || []).map((bucket) => {
    const offset = Math.max(0, daysBetween(range.startISO, bucket.startISO) ?? 0);
    const span = inclusiveDays(bucket.startISO, bucket.endISO);
    const startISO = addDaysISO(previous.startISO, offset);
    if (!startISO) return null;
    const rawEnd = addDaysISO(startISO, Math.max(0, span - 1));
    const endISO = rawEnd && rawEnd <= previous.endISO ? rawEnd : previous.endISO;
    const dateISO = startISO === endISO ? startISO : null;
    return {
      key: startISO, startISO, endISO, dateISO,
      label: shortDate(startISO),
      fullLabel: startISO === endISO ? fmtDate(startISO) : `${shortDate(startISO)} – ${shortDate(endISO)}`,
    };
  });
}

function previousPoint(value, fields = {}) {
  return point(value, { ...fields, key: `prev:${fields.key || fields.startISO || fields.date || ''}` });
}

function previousRangeMeta(previous) {
  if (!previous) return null;
  return {
    label: previous.spanLabel || previous.label || `${shortDate(previous.startISO)} – ${shortDate(previous.endISO)}`,
    startISO: previous.startISO || null,
    endISO: previous.endISO || null,
  };
}

function sessionCohortOf(row) {
  const cohorts = new Set((Array.isArray(row?.workingSets) ? row.workingSets : []).map((set) => setCalculationCohort(set)));
  return cohorts.size === 1 ? [...cohorts][0] : null;
}

function buildAllLiftOptions(index, recordIndex, goals) {
  const map = new Map();
  const add = (name, date = null) => {
    const raw = String(name || '').trim();
    if (!raw) return;
    const resolved = resolveExercise(raw);
    const canonicalName = resolved?.name || raw;
    const id = resolved?.id || `custom:${canonicalName}`;
    if (!map.has(id)) map.set(id, { id, name: canonicalName, label: canonicalName, lastDate: null });
    const entry = map.get(id);
    if (date && (!entry.lastDate || date > entry.lastDate)) entry.lastDate = date;
  };
  for (const [date, slots] of (index?.allByDate || new Map())) {
    for (const slot of slots || []) {
      for (const [storedName, sets] of Object.entries(slot?.lifts || {})) {
        if (!Array.isArray(sets)) continue;
        if (sets.some((set) => isValidWorkingSet(set))) add(storedName, date);
      }
    }
  }
  for (const row of recordIndex?.rows || []) add(row.lift);
  for (const goal of goals || []) add(goal.canonicalLift || goal.rawLift);
  return [...map.values()].sort((a, b) => String(b.lastDate || '').localeCompare(String(a.lastDate || '')) || a.name.localeCompare(b.name)).map(({ id, name, label }) => ({ id, name, label }));
}

function canonicalStrengthSessionStats(row, displayVolume, unit = 'kg') {
  const sets = Array.isArray(row?.workingSets) ? row.workingSets : [];
  const totals = strengthSetsTotals(sets);
  // The canonical accounting keeps full kg precision; the canonical exercise
  // detail model intentionally rounds display-unit session volume to display
  // precision. Analytics aggregates must not inherit that per-session display
  // rounding (for example 112.5 kg × 5 = 562.5 kg must remain 562.5 kg, not
  // 563 kg), so derive totals from the same raw canonical sets and only
  // convert units for display when the owner selected lbs.
  let volume = row ? totals.volumeKg : null;
  if (volume != null && unit === 'lbs') volume = fromCanonicalWeight(volume, 'lbs') || 0;
  if (volume == null) volume = displayVolume != null && Number.isFinite(Number(displayVolume)) ? Number(displayVolume) : totals.volumeKg;
  return {
    workingSets: totals.workingSets,
    partialSets: totals.partialSets,
    reps: totals.reps,
    volumeKg: volume,
    workSeconds: totals.workSeconds,
    distanceM: totals.distanceM,
  };
}

function strengthMetricConfig(kind, unit = 'kg') {
  const weightUnit = unit === 'lbs' ? 'lbs' : 'kg';
  switch (kind) {
    case 'time':
      return { key: 'time', label: 'Longest hold', unit: 'seconds', format: 'duration', aggregate: 'best', display: (v) => (v == null ? '—' : (Number(v) < 60 ? `${Math.round(Number(v))} s` : `${formatDuration(v)} min:sec`)), headline: (v) => (v == null ? '—' : `Longest hold ${Number(v) < 60 ? `${Math.round(Number(v))} s` : formatDuration(v)}`), description: 'Longest recorded hold per period from eligible timed working sets.' };
    case 'distance':
      return { key: 'distance', label: 'Longest carry / distance', unit: 'm', format: 'metres', aggregate: 'best', display: (v) => (v == null ? '—' : `${formatDistance(v)} m`), headline: (v) => (v == null ? '—' : `Longest ${formatDistance(v)} m`), description: 'Longest recorded carry or distance per period from eligible working sets.' };
    case 'reps':
      return { key: 'reps', label: 'Top set reps', unit: 'reps', format: 'number', aggregate: 'best', display: (v) => (v == null ? '—' : `${Math.round(Number(v))} reps`), headline: (v) => (v == null ? '—' : `${Math.round(Number(v))} reps`), description: 'Best top-set repetitions per period; bodyweight, assisted and banded work never invents kg tonnage.' };
    case 'weight':
      return { key: 'weight', label: 'Top set load', unit: weightUnit, format: 'weight', aggregate: 'best', display: (v) => (v == null ? '—' : `${fmtDecimal(v, 2)} ${weightUnit}`), headline: (v) => (v == null ? '—' : `${fmtDecimal(v, 2)} ${weightUnit}`), description: 'Heaviest recorded top-set load per period from eligible working sets in this setup/convention.' };
    case 'volume':
      return { key: 'volume', label: 'Working volume', unit: weightUnit, format: 'weight', aggregate: 'sum', display: (v) => (v == null ? '—' : `${fmtVolumeValue(v)} ${weightUnit}`), headline: (v) => (v == null ? '—' : `${fmtVolumeValue(v)} ${weightUnit}`), description: 'Working-set volume per period from eligible comparable sets.' };
    case 'e1rm':
    default:
      return { key: 'e1rm', label: 'Estimated 1RM', unit: weightUnit, format: 'weight', aggregate: 'best', display: (v) => (v == null ? '—' : `${Math.round(Number(v) * 10) / 10} ${weightUnit} est. 1RM`), headline: (v) => (v == null ? '—' : `${Math.round(Number(v) * 10) / 10} ${weightUnit} est. 1RM`), description: 'Estimated 1RM (Epley formula) from the best eligible comparable working set per period — an estimate, not a tested max.' };
  }
}

function point(value, fields = {}) {
  return {
    key: fields.key || fields.startISO || String(fields.date || ''),
    startISO: fields.startISO || fields.date || null,
    endISO: fields.endISO || fields.date || null,
    dateISO: fields.dateISO || fields.date || null,
    label: fields.label || shortDate(fields.startISO || fields.date || ''),
    fullLabel: fields.fullLabel || fields.label || '',
    value: value == null || !Number.isFinite(Number(value)) ? null : Number(value),
    value2: fields.value2 == null || !Number.isFinite(Number(fields.value2)) ? null : Number(fields.value2),
    value3: fields.value3 == null || !Number.isFinite(Number(fields.value3)) ? null : Number(fields.value3),
    display: fields.display != null ? String(fields.display) : (value == null || !Number.isFinite(Number(value)) ? '—' : fmtDecimal(value, 1)),
    display2: fields.display2 != null ? String(fields.display2) : undefined,
    display3: fields.display3 != null ? String(fields.display3) : undefined,
    actual: fields.actual,
    reps: fields.reps,
    actualWeightKg: fields.actualWeightKg,
    actualReps: fields.actualReps,
    exactReps: fields.exactReps,
    qualifyingReps: fields.qualifyingReps,
    qualifier: fields.qualifier,
    rawCanonical: fields.rawCanonical,
    metricId: fields.metricId,
    side: fields.side,
    perSide: fields.perSide,
    sideText: fields.sideText,
    activityId: fields.activityId,
    sessionIds: fields.sessionIds || [],
    missingText: fields.missingText || '',
    detail: fields.detail || { title: fields.fullLabel || fields.label || '', lines: [], rows: [] },
  };
}

// ── Shared range context ─────────────────────────────────────────────────────
function buildContext(state, options) {
  const { todayISO, tz, rangeSpec, anchorOffset, weekStartDay } = options;
  const { index, accounting, period } = dashboardSource(state, { todayISO, tz });
  const allSessions = accounting.sessions || [];
  const earliestISO = allSessions.map((session) => session.localDate).filter(Boolean).sort()[0]
    || state?.bodyWeightLog?.map((entry) => entry?.date).filter(Boolean).sort()[0]
    || null;
  const resolved = resolveAnalyticsRange(rangeSpec, todayISO, { tz, weekStartDay, anchorOffset, earliestISO });
  const { range, previous } = resolved;
  const { totals, strengthTotals, goals } = period(range);
  const prior = previous ? period(previous) : null;
  const prevTotals = prior?.totals ?? null;
  const previousStrengthTotals = prior?.strengthTotals ?? null;
  const summary = buildRangeSummary(state, { range, index });
  const previousSummary = previous ? buildRangeSummary(state, { range: previous, index }) : null;
  const recordIndex = buildRecordIndex(state, { feedLimit: 60 });
  const liftOptions = buildAllLiftOptions(index, recordIndex, goals);
  const program = Array.isArray(state?.customPrograms)
    ? state.customPrograms.find((entry) => entry?.id === state?.activeProgramId) || null
    : null;
  const hybridLoad = buildHybridTrainingLoad(state, { todayISO, tz });
  const baseline = buildLoadBaselineEvidence(state, { throughDate: todayISO, index, tz });
  const readinessSnapshot = buildReadinessSnapshot(state, { todayISO, tz, index });
  const brief = buildRecoveryBrief(readinessSnapshot, state, { todayISO });
  const buckets = bucketList(range);
  return {
    state, options, todayISO, tz, weekStartDay: weekStartDay === 'sun' ? 'sun' : 'mon',
    index, accounting, allSessions, resolved, range, previous, totals, prevTotals, summary, previousSummary, strengthTotals, previousStrengthTotals,
    recordIndex, goals, liftOptions, program, hybridLoad, baseline, readinessSnapshot, brief, buckets,
    previousBuckets: alignedPreviousBuckets(range, previous, buckets),
  };
}

// ── 1. Overview ──────────────────────────────────────────────────────────────
function buildOverviewArea(ctx) {
  const { state, accounting, range, previous, totals, prevTotals, summary, previousSummary, strengthTotals, previousStrengthTotals, buckets, recordIndex, goals, todayISO } = ctx;
  const categoryLabel = {
    strength: 'Strength', running: 'Running', walking: 'Walking', conditioning: 'Conditioning',
    endurance: 'Endurance', motorised: 'Motorsport', mindBody: 'Mind-body', other: 'Other',
  };
  const mixOrder = ['strength', 'conditioning', 'running', 'walking', 'endurance', 'motorised', 'mindBody', 'other'];
  const mixRows = mixOrder.map((category) => {
    const bucket = totals.categories[category] || {};
    const prev = prevTotals?.categories?.[category] || {};
    const categorySessions = totals.sessions.filter((session) => session.category === category);
    const facts = durationFacts(categorySessions);
    return {
      category,
      label: categoryLabel[category] || category,
      minutes: round1(bucket.minutes || 0),
      sessions: int(bucket.sessions || 0),
      durationKnown: facts.known > 0,
      durationUnknown: facts.unknown,
      loadKnown: round1(bucket.load || 0),
      ratedMinutes: round1(bucket.ratedMin || 0),
      unratedMinutes: round1(bucket.unratedMin || 0),
      sharePct: totals.totalMinutes > 0 ? Math.round(((Number(bucket.minutes) || 0) / totals.totalMinutes) * 1000) / 10 : 0,
      previousMinutes: round1(prev.minutes || 0),
    };
  }).filter((row) => row.minutes > 0 || row.sessions > 0);

  const overviewFacts = durationFacts(totals.sessions);
  const overviewHasSessions = overviewFacts.total > 0;
  const overviewHasDuration = overviewFacts.known > 0;
  const overviewHasWorkingSets = Number(strengthTotals.workingSets) > 0;
  const overviewVolumeText = overviewHasWorkingSets
    ? `${fmtVolumeValue(strengthTotals.volumeKg)} kg`
    : 'No working sets';
  const overviewHeadline = !overviewHasSessions
    ? 'No sessions recorded'
    : !overviewHasDuration
      ? 'Duration unknown'
      : formatDurationMinutes(totals.totalMinutes);
  const overviewHeadlineLabel = !overviewHasSessions
    ? `${range.label} · no recorded sessions`
    : !overviewHasDuration
      ? `${range.label} · ${fmtNumber(totals.sessionCount)} recorded session${totals.sessionCount === 1 ? '' : 's'} · duration not recorded`
      : `${range.label} · ${fmtNumber(totals.sessionCount)} session${totals.sessionCount === 1 ? '' : 's'}${overviewFacts.unknown ? ` · ${overviewFacts.unknown} duration unknown` : ''}`;

  const points = buckets.map((bucket) => {
    const bucketSessions = totals.sessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const bucketDays = accounting.daily.filter((row) => row.date >= bucket.startISO && row.date <= bucket.endISO);
    const facts = durationFacts(bucketSessions);
    const time = bucketSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const known = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const unknown = bucketSessions.filter((session) => !(session.rpe != null && Number(session.durationSec) > 0));
    const knownLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const isFuture = bucket.startISO > todayISO;
    const volume = bucketDays.reduce((sum, row) => sum + (Number(row.categories?.strength?.min) || 0), 0);
    const strengthFacts = durationFacts(bucketSessions.filter((session) => session.category === 'strength'));
    const sessionList = bucketSessions.map((session) => {
      const durationKnown = Number(session.durationSec) > 0;
      return {
        id: session.id, title: session.title, date: session.localDate,
        durationKnown,
        minutes: durationKnown ? Math.round(Number(session.durationSec) / 60) : null,
        rated: session.rpe != null, rpe: session.rpe,
        load: durationKnown && session.rpe != null ? round1(session.load) : null,
        category: session.category,
      };
    });
    const hasBucketSessions = bucketSessions.length > 0;
    const hasKnownDuration = facts.known > 0;
    const missingText = isFuture
      ? 'Future period — no sessions yet'
      : !hasBucketSessions
        ? 'No sessions recorded in this period'
        : !hasKnownDuration
          ? `Duration unknown for ${facts.total} recorded session${facts.total === 1 ? '' : 's'}`
          : '';
    const durationLine = isFuture
      ? 'Future period — no sessions yet'
      : !hasBucketSessions
        ? 'No sessions recorded in this period'
        : !hasKnownDuration
          ? `Duration unknown for ${facts.total} recorded session${facts.total === 1 ? '' : 's'} — no training time claimed`
          : `Training time ${formatDurationMinutes(time)} across ${facts.total} session${facts.total === 1 ? '' : 's'}${facts.unknown ? ` · ${facts.unknown} duration unknown` : ''}`;
    const bucketUnrated = bucketSessions.filter((session) => session.rpe == null).length;
    const ratedMissingDuration = bucketSessions.filter((session) => session.rpe != null && !(Number(session.durationSec) > 0)).length;
    const loadLine = !hasBucketSessions
      ? 'No training load recorded in this period'
      : `${known.length} rated with duration${ratedMissingDuration ? ` · ${ratedMissingDuration} rated without duration` : ''}${bucketUnrated ? ` · ${bucketUnrated} unrated` : ''} · ${known.length ? `${fmtNumber(knownLoad)} pts known` : 'load unknown'}`;
    const strengthLine = hasBucketSessions
      ? (volume > 0 ? `Strength category duration ${formatDurationMinutes(volume)}`
        : (strengthFacts.total && !strengthFacts.known ? 'Strength session duration not recorded' : ''))
      : '';
    return point(isFuture || !hasKnownDuration ? null : round1(time), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture || !hasBucketSessions ? '—' : !hasKnownDuration ? 'Duration unknown' : formatDurationMinutes(time),
      missingText,
      value2: known.length > 0 ? round1(knownLoad) : null,
      display2: !hasBucketSessions ? '—' : known.length > 0 ? `${fmtNumber(knownLoad)} pts known${unknown.length ? ` · ${unknown.length} unrated` : ''}` : 'Load unknown (unrated)',
      value3: hasBucketSessions ? bucketSessions.length : null,
      display3: hasBucketSessions ? `${bucketSessions.length} session${bucketSessions.length === 1 ? '' : 's'}` : '—',
      sessionIds: bucketSessions.map((session) => session.id),
      detail: {
        title: bucket.fullLabel,
        lines: [durationLine, loadLine, strengthLine].filter(Boolean),
        rows: sessionList.map((session) => ({
          label: `${session.title} · ${fmtDate(session.date)}`,
          value: session.rpe != null
            ? `${session.durationKnown ? `${session.minutes} min` : 'Duration unknown'} · RPE ${session.rpe}${session.load != null ? ` · ${fmtNumber(session.load)} pts` : ''}`
            : `${session.durationKnown ? `${session.minutes} min` : 'Duration unknown'} · Effort unknown`,
        })),
        sessionIds: bucketSessions.map((session) => session.id),
      },
    });
  });

  const prevSessionsList = prevTotals?.sessions || [];
  const timeComparison = makeDurationComparison({
    currentMinutes: totals.totalMinutes, previousMinutes: prevTotals?.totalMinutes ?? null,
    currentSessions: totals.sessions, previousSessions: prevSessionsList, hasPrevious: !!previous, unit: 'minutes',
  });
  const sessionsComparison = makePresenceComparison({
    currentValue: totals.sessionCount, previousValue: prevTotals?.sessionCount ?? 0,
    currentPresent: totals.sessionCount > 0, previousPresent: (prevTotals?.sessionCount ?? 0) > 0,
    hasPrevious: !!previous, kind: 'sum',
    noCurrentText: 'No recorded sessions in this period',
    noPreviousText: 'No recorded sessions in previous period',
    noBothText: 'No recorded activity in either period',
  });
  const volumeComparison = makePresenceComparison({
    currentValue: strengthTotals.volumeKg, previousValue: previousStrengthTotals?.volumeKg ?? 0,
    currentPresent: Number(strengthTotals.workingSets) > 0,
    previousPresent: Number(previousStrengthTotals?.workingSets) > 0,
    hasPrevious: !!previous, kind: 'sum', unit: 'kg',
    noCurrentText: 'No recorded working sets in this period',
    noPreviousText: 'No recorded working sets in previous period',
    noBothText: 'No recorded working sets in either period',
  });
  const setsComparison = makePresenceComparison({
    currentValue: strengthTotals.workingSets, previousValue: previousStrengthTotals?.workingSets ?? 0,
    currentPresent: Number(strengthTotals.workingSets) > 0,
    previousPresent: Number(previousStrengthTotals?.workingSets) > 0,
    hasPrevious: !!previous, kind: 'sum', unit: 'sets',
    noCurrentText: 'No recorded working sets in this period',
    noPreviousText: 'No recorded working sets in previous period',
    noBothText: 'No recorded working sets in either period',
  });
  const loadComparison = prevTotals ? compareKnownLoad(totals, prevTotals) : { hasPrevious: false, direction: 'none', text: 'No previous period to compare' };
  const loadDisplay = totals.loadDisplay;
  const achievedGoals = goals.filter((goal) => goal.achieved).length;

  const metrics = [
    {
      label: 'Training time',
      value: !overviewHasSessions ? 'No sessions' : !overviewHasDuration ? 'Duration unknown' : formatDurationMinutes(totals.totalMinutes),
      note: !overviewHasSessions
        ? 'No sessions recorded in this range'
        : !overviewHasDuration
          ? `${totals.sessionCount} recorded session${totals.sessionCount === 1 ? '' : 's'} · duration not recorded`
          : `${totals.sessionCount} recorded session${totals.sessionCount === 1 ? '' : 's'}${overviewFacts.unknown ? ` · ${overviewFacts.unknown} duration unknown` : ''} · ${totals.activeDays} active day${totals.activeDays === 1 ? '' : 's'}`,
    },
    { label: 'Known load', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
    { label: 'Sessions', value: fmtNumber(totals.sessionCount), note: totals.sessionCount ? `${totals.ratedSessions} rated · ${totals.unratedSessions} unrated` : 'No sessions recorded' },
    { label: 'External volume', value: overviewVolumeText, note: overviewHasWorkingSets ? `${fmtNumber(strengthTotals.workingSets)} working sets · working-set volume only` : 'No working sets recorded in this range' },
    { label: 'Active days', value: fmtNumber(totals.activeDays), note: !overviewHasSessions ? 'No active days · no sessions recorded' : `${range.days ? `${Math.round((totals.activeDays / range.days) * 100)}% of ${range.days} days` : 'All-time range'}` },
    { label: 'Strength goals', value: goals.length ? `${achievedGoals} of ${goals.length}` : 'No goals set', note: goals.length ? 'Current targets assessed at period end' : 'No goals set' },
  ];

  const meaningfulChanges = [
    { label: 'Training time', ...timeComparison },
    { label: 'Sessions', ...sessionsComparison },
    { label: 'Known load', ...loadComparison },
    { label: 'External volume', ...volumeComparison },
    { label: 'Working sets', ...setsComparison },
  ];

  const details = [
    ...goals.map((goal) => ({
      label: goal.label,
      value: goal.goalType === 'actual'
        ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps}` : '—')
        : (goal.currentE1rm != null ? `${goal.currentE1rm} ${goal.unit} est. 1RM` : '—'),
      note: `${goal.statusLabel} as of ${goal.throughISO} · ${goal.periodNote} · ${goal.goalType === 'actual' ? `target ${goal.targetWeight} ${goal.unit} × ${goal.targetReps}` : `target ${goal.targetE1rm} ${goal.unit} estimated 1RM`}`,
    })),
  ];

  const previousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const bucketSessions = (prevTotals?.sessions || []).filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const facts = durationFacts(bucketSessions);
    const time = bucketSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const known = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const unknown = bucketSessions.filter((session) => !(session.rpe != null && Number(session.durationSec) > 0));
    const knownLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const hasPreviousSessions = facts.total > 0;
    const hasKnownDuration = facts.known > 0;
    return previousPoint(hasPreviousSessions && hasKnownDuration ? round1(time) : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: !hasPreviousSessions ? '—' : !hasKnownDuration ? 'Duration unknown' : formatDurationMinutes(time),
      missingText: !hasPreviousSessions ? 'No sessions recorded in previous period' : !hasKnownDuration ? 'Duration unknown in previous period' : '',
      value2: known.length > 0 ? round1(knownLoad) : null,
      display2: !hasPreviousSessions ? '—' : known.length > 0 ? `${fmtNumber(knownLoad)} pts known${unknown.length ? ` · ${unknown.length} unrated` : ''}` : 'Load unknown (unrated)',
      value3: hasPreviousSessions ? bucketSessions.length : null,
      display3: hasPreviousSessions ? `${bucketSessions.length} session${bucketSessions.length === 1 ? '' : 's'}` : '—',
      sessionIds: bucketSessions.map((session) => session.id),
      detail: {
        title: bucket.fullLabel,
        lines: [
          !hasPreviousSessions ? 'No sessions recorded in previous period'
            : !hasKnownDuration ? `Duration unknown for ${facts.total} recorded session${facts.total === 1 ? '' : 's'} in previous period`
              : `Previous-period training time ${formatDurationMinutes(time)} across ${facts.total} session${facts.total === 1 ? '' : 's'}${facts.unknown ? ` · ${facts.unknown} duration unknown` : ''}`,
        ],
        rows: [],
      },
    });
  }).filter(Boolean);
  const overviewEmptyHeadline = overviewHasSessions && !overviewHasDuration
    ? 'Recorded sessions have no duration — training time is unknown'
    : 'No sessions recorded in this range';
  const chart = makeChart({
    id: 'overview-time',
    title: 'Training time',
    description: 'Recorded minutes by period. Periods with no sessions or no recorded duration are gaps, never zero minutes. Dashed line is the equal-length previous period.',
    points,
    series: [
      { id: 'time', label: 'Training time', unit: 'minutes', format: 'minutes', axis: 'primary', field: 'value' },
      { id: 'load', label: 'Known RPE load', unit: 'pts', format: 'number', axis: 'readout', field: 'value2' },
      { id: 'sessions', label: 'Sessions', unit: 'count', format: 'number', axis: 'readout', field: 'value3' },
    ],
    unitLabel: 'minutes', yLabel: 'Recorded minutes', xLabel: 'Period',
    comparison: timeComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousPoints } : null,
    emptyHeadline: overviewEmptyHeadline,
  });

  const overviewVolumeSummary = overviewHasWorkingSets ? `${fmtVolumeValue(strengthTotals.volumeKg)} kg lifted` : 'no working sets recorded';
  const overviewSummary = !overviewHasSessions
    ? `No recorded activity in this range: no sessions recorded, no training time or load to total.`
    : !overviewHasDuration
      ? `${fmtNumber(totals.sessionCount)} recorded session${totals.sessionCount === 1 ? '' : 's'} · duration not recorded (training time unknown) · ${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''} (${loadDisplay.coverageText}) · ${overviewVolumeSummary} · ${achievedGoals}/${goals.length} goals achieved`
      : `${formatDurationMinutes(totals.totalMinutes)} across ${totals.sessionCount} sessions${overviewFacts.unknown ? ` (${overviewFacts.unknown} duration unknown)` : ''} · ${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''} (${loadDisplay.coverageText}) · ${overviewVolumeSummary} · ${achievedGoals}/${goals.length} goals achieved`;

  return {
    id: 'overview', label: 'Overview',
    headline: overviewHeadline,
    headlineLabel: overviewHeadlineLabel,
    summary: overviewSummary,
    metrics, comparisons: meaningfulChanges, details, mixRows, goals, meaningfulChanges,
    charts: [chart], chart,
    tables: [{ title: 'Sport mix', empty: 'No sport mix recorded in this range.', rows: mixRows.map((row) => ({
      label: row.label,
      value: `${row.durationKnown ? formatDurationMinutes(row.minutes) : 'Duration unknown'} · ${row.sessions} session${row.sessions === 1 ? '' : 's'}${row.minutes > 0 ? ` · ${row.sharePct}% of time` : ''}`,
      note: `${row.durationUnknown ? `${row.durationUnknown} duration unknown · ` : ''}${row.loadKnown > 0 ? `${fmtNumber(row.loadKnown)} pts known` : (row.sessions > 0 ? 'Load unknown (unrated)' : '')}`,
    })) }],
    insights: [
      overviewHasSessions && overviewHasDuration ? `Training time ${timeComparison.text.toLowerCase()}.`
        : !overviewHasSessions ? 'No sessions recorded in this range; training time is not shown as zero.'
          : 'Recorded sessions exist, but duration is not recorded; training time is unknown.',
      `Known load coverage: ${loadDisplay.coverageText}.`,
      goals.length ? `${achievedGoals} of ${goals.length} strength goals achieved; actual rep goals require observed sets.` : 'No strength goals set.',
      meaningfulChanges.some((row) => /** @type {any} */ (row).isComparable) ? 'Comparisons use the equal-length previous window.' : 'No comparable previous period for this range.',
    ],
    empty: totals.sessionCount === 0 && summary.workingSets === 0,
    emptyHeadline: overviewEmptyHeadline,
    emptyNote: !overviewHasSessions
      ? 'Try another range. Nothing was logged in this period; missing sessions are not replaced with zero.'
      : 'Recorded sessions exist, but duration was not recorded; training time stays unknown.',
    partial: ctx.resolved.partial,
    periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'activities/accounting.js · analytics/range-summary.js · strength/pr-index.js · workout/exercise-history.js',
      calculation: 'Training time and sessions are sums over canonical sessions; known load is summed only where both RPE and duration exist (unknown otherwise); external volume/working sets come from the canonical range-summary owner; goals from the canonical goal evaluator.',
      aggregate: 'Sum for training time, sessions, known load, external volume, working sets; period-end evidence against current targets. Target creation dates are unknown.',
      freshness: totals.sessions[0]?.localDate ? `Latest session in range ${totals.sessions[0].localDate}` : 'No session in range',
      coverage: `${loadDisplay.coverageText} · ${totals.sessionCount} sessions`,
      limitations: ['RPE load requires both RPE and duration; missing effort stays unknown and is never zero.', 'External volume is logged working-set volume; it is not a total physiological load.'],
      missing: [
        totals.sessionCount === 0 ? 'No sessions in the selected range.' : '',
        overviewHasSessions && !overviewHasDuration ? 'Duration is not recorded for any session in range — training time is unknown.' : '',
        overviewFacts.unknown > 0 && overviewHasDuration ? `${overviewFacts.unknown} session(s) have no recorded duration; training time is the recorded-duration total.` : '',
        loadDisplay.state === 'unknown' ? 'All sessions in range are unrated — load is unknown.' : '',
        goals.length === 0 ? 'No strength goals set.' : '',
      ],
    }),
  };
}

// ── 2. Strength + muscle map ──────────────────────────────────────────────────
function aggregateMuscleExposure(state, range, index, todayISO, weekStartDay = 'mon') {
  const weeks = [];
  let cursor = weekStartOf(range.startISO, weekStartDay === 'sun' ? 'sun' : 'mon');
  const end = range.endISO;
  let guard = 0;
  while (cursor && cursor <= end && guard < 4000) {
    weeks.push(cursor);
    cursor = addDaysISO(cursor, 7);
    guard += 1;
  }
  const muscles = new Map();
  const exercises = new Map();
  const workouts = new Map();
  const addExercise = (workoutExercise, weekDetail, workoutId) => {
    const exerciseId = workoutExercise?.id || workoutExercise?.name;
    if (!exerciseId) return;
    const workingSets = Number(workoutExercise.workingSets) || 0;
    const volumeKg = Number(workoutExercise.volumeKg) || 0;
    const reps = Number(workoutExercise.reps) || 0;
    if (workingSets <= 0) return;
    if (!exercises.has(exerciseId)) exercises.set(exerciseId, { id: exerciseId, name: workoutExercise.name || exerciseId, workingSets: 0, volumeKg: 0, reps: 0 });
    const ex = exercises.get(exerciseId);
    ex.workingSets += workingSets;
    ex.volumeKg += volumeKg;
    ex.reps += reps;
    // Use the canonical owner's stored exercise names for classification, so
    // muscle credits stay identical to strength-volume-detail.js while the
    // date clipping is exact for partial boundary weeks.
    const ownerExercise = (weekDetail.exercises || []).find((entry) => entry.id === exerciseId);
    const storedName = ownerExercise?.storedNames?.[0] || workoutExercise.name || exerciseId;
    const credits = muscleCreditsForExercise(storedName) || {};
    for (const [muscleId, creditValue] of Object.entries(credits)) {
      const credit = Number(creditValue) || 0;
      if (!(credit > 0)) continue;
      if (!muscles.has(muscleId)) muscles.set(muscleId, { id: muscleId, direct: 0, indirect: 0, total: 0, exerciseIds: new Set(), workoutIds: new Set(), exerciseCredits: new Map() });
      const target = muscles.get(muscleId);
      const setCredit = workingSets * credit;
      if (credit >= 1) target.direct += setCredit;
      else target.indirect += setCredit;
      target.total += setCredit;
      target.exerciseIds.add(exerciseId);
      target.workoutIds.add(workoutId);
      if (!target.exerciseCredits.has(exerciseId)) {
        target.exerciseCredits.set(exerciseId, { id: exerciseId, name: workoutExercise.name || exerciseId, directSets: 0, indirectSets: 0, totalSetCredits: 0 });
      }
      const exerciseCredit = target.exerciseCredits.get(exerciseId);
      if (credit >= 1) exerciseCredit.directSets += setCredit;
      else exerciseCredit.indirectSets += setCredit;
      exerciseCredit.totalSetCredits += setCredit;
    }
  };
  for (const weekStart of weeks) {
    let detail;
    try {
      detail = buildWeeklyStrengthVolumeDetail(state, { weekStart, today: addDaysISO(weekStart, 7) });
    } catch {
      continue;
    }
    if (!detail) continue;
    for (const workout of detail.workouts || []) {
      if (!workout?.date || workout.date < range.startISO || workout.date > range.endISO) continue;
      workouts.set(workout.id, {
        id: workout.id, date: workout.date, title: workout.title || 'Strength Workout',
        volumeKg: Number(workout.volumeKg) || 0, workingSets: Number(workout.workingSets) || 0, reps: Number(workout.reps) || 0,
      });
      for (const exercise of workout.exercises || []) addExercise(exercise, detail, workout.id);
    }
  }
  for (const row of muscles.values()) {
    row.direct = round2(row.direct);
    row.indirect = round2(row.indirect);
    row.total = round2(row.total);
    row.exerciseIds = [...row.exerciseIds];
    row.workoutIds = [...row.workoutIds];
    row.exerciseCredits = [...row.exerciseCredits.values()]
      .map((credit) => ({
        ...credit,
        directSets: round2(credit.directSets),
        indirectSets: round2(credit.indirectSets),
        totalSetCredits: round2(credit.totalSetCredits),
      }))
      .sort((a, b) => b.totalSetCredits - a.totalSetCredits || b.directSets - a.directSets || a.name.localeCompare(b.name));
  }
  for (const row of exercises.values()) {
    row.workingSets = round1(row.workingSets);
    row.volumeKg = Math.round(row.volumeKg);
    row.reps = int(row.reps);
  }
  const workoutList = [...workouts.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.id).localeCompare(String(b.id)));
  const totalVolumeKg = workoutList.reduce((sum, w) => sum + (Number(w.volumeKg) || 0), 0);
  const totalWorkingSets = workoutList.reduce((sum, w) => sum + (Number(w.workingSets) || 0), 0);
  const totalReps = workoutList.reduce((sum, w) => sum + (Number(w.reps) || 0), 0);
  return {
    muscles: [...muscles.values()].sort((a, b) => b.total - a.total || a.id.localeCompare(b.id)),
    exercises: [...exercises.values()].sort((a, b) => b.volumeKg - a.volumeKg || a.name.localeCompare(b.name)),
    workouts: workoutList,
    totalVolumeKg: Math.round(totalVolumeKg), totalWorkingSets, totalReps,
  };
}
function buildStrengthArea(ctx, options) {
  const { state, range, previous, index, recordIndex, goals, liftOptions, todayISO } = ctx;
  const requested = String(options.exercise || '').trim();
  const fallbackLift = liftOptions.find((option) => option.name === 'Barbell Bench Press')?.name || liftOptions[0]?.name || null;
  const selectedLift = liftOptions.find((option) => option.id === requested || option.name === requested)?.name || fallbackLift;
  const muscleExposure = aggregateMuscleExposure(state, range, index, todayISO, ctx.weekStartDay);
  const previousMuscleExposure = previous ? aggregateMuscleExposure(state, previous, index, todayISO, ctx.weekStartDay) : null;
  const selectedMuscle = String(options.muscle || '').trim();
  const muscleRows = muscleExposure.muscles.map((row) => {
    const creditById = new Map((row.exerciseCredits || []).map((credit) => [credit.id, credit]));
    const exDetails = row.exerciseIds.map((id) => {
      const ex = muscleExposure.exercises.find((entry) => entry.id === id);
      const credit = creditById.get(id);
      return {
        id, name: ex?.name || credit?.name || id, workingSets: ex?.workingSets ?? 0, volumeKg: ex?.volumeKg ?? 0,
        direct: (Number(credit?.directSets) || 0) > 0,
        directSets: round2(credit?.directSets || 0),
        indirectSets: round2(credit?.indirectSets || 0),
        credits: round2(credit?.totalSetCredits || 0),
      };
    }).sort((a, b) => (b.credits || 0) - (a.credits || 0) || b.workingSets - a.workingSets || a.name.localeCompare(b.name));
    const workoutDates = muscleExposure.workouts.filter((w) => row.workoutIds.includes(w.id)).map((w) => w.date).sort();
    const uniqueWorkoutDates = [...new Set(workoutDates)];
    return {
      id: row.id, label: MUSCLE_LABELS[row.id] || row.id,
      direct: row.direct, indirect: row.indirect, total: row.total,
      exercises: exDetails, workoutIds: row.workoutIds,
      sessionCount: uniqueWorkoutDates.length,
      sessionDates: uniqueWorkoutDates,
      lastDate: uniqueWorkoutDates[uniqueWorkoutDates.length - 1] || null,
    };
  });
  const maxMuscle = Math.max(1, ...muscleRows.map((row) => row.total));
  const intensities = Object.fromEntries(muscleRows.map((row) => [row.id, row.total / maxMuscle]));
  const valueText = Object.fromEntries(muscleRows.map((row) => [row.id, `${row.direct} direct · ${row.indirect} indirect credits`]));
  const muscleFocus = muscleRows.find((row) => row.id === selectedMuscle)
    || muscleRows.find((row) => row.id === String(options.defaultMuscle || ''))
    || muscleRows[0] || null;
  const muscleMap = {
    frontIntensities: intensities,
    backIntensities: intensities,
    labels: Object.fromEntries(muscleRows.map((row) => [row.id, row.label])),
    valueText,
    rows: muscleRows,
    selectedId: muscleFocus?.id || null,
    selected: muscleFocus,
    previousTotal: previousMuscleExposure ? round2(previousMuscleExposure.muscles.reduce((sum, row) => sum + row.total, 0)) : null,
    currentTotal: round2(muscleRows.reduce((sum, row) => sum + row.total, 0)),
    groupRows: Object.entries(MUSCLE_GROUPS).map(([group, members]) => ({
      group,
      muscles: members.filter((id) => muscleRows.some((row) => row.id === id)),
      total: round2(muscleRows.filter((row) => members.includes(row.id)).reduce((sum, row) => sum + row.total, 0)),
      direct: round2(muscleRows.filter((row) => members.includes(row.id)).reduce((sum, row) => sum + row.direct, 0)),
      indirect: round2(muscleRows.filter((row) => members.includes(row.id)).reduce((sum, row) => sum + row.indirect, 0)),
    })).filter((row) => row.total > 0),
    tableRows: muscleRows.map((row) => ({ label: row.label, value: `${row.total} credits`, note: `${row.direct} direct · ${row.indirect} assisting · ${row.exercises.length} exercise${row.exercises.length === 1 ? '' : 's'} · last ${row.lastDate || 'not in range'}` })),
    disclosure: disclosure({
      source: 'analytics/strength-volume-detail.js · exercises/catalog.js (muscle credits) · analytics/anatomy.js (licensed body map)',
      calculation: 'Weekly strength-volume rows are summed across calendar weeks overlapping the selected range; only workouts dated inside the range are counted. A muscle credit >= 1 is direct, < 1 assisting. Sets are completed working sets only; warm-ups and partial sides are excluded from working credits.',
      aggregate: 'Sum of set credits over the selected dates.',
      freshness: muscleExposure.workouts[0]?.date ? `Latest strength workout in range ${muscleExposure.workouts[0].date}` : 'No strength workouts in range',
      coverage: `${muscleExposure.workouts.length} workouts · ${muscleExposure.totalWorkingSets} working sets · ${muscleRows.length} muscles with credits`,
      limitations: ['Set credits are a transparent heuristic from exercise classification, not measured muscle stimulus or damage.', 'Muscle map geometry is the licensed original body map; heat is derived only from logged working sets.'],
      missing: muscleExposure.workouts.length === 0 ? ['No logged strength working sets in range.'] : [],
    }),
  };

  if (!selectedLift) {
    return {
      id: 'strength', label: 'Strength', headline: 'No eligible working sets', headlineLabel: 'No eligible strength working sets',
      summary: 'No completed working strength sets have been logged yet. Partial-side work and warm-ups are tracked separately and never inflate working volume.', metrics: [],
      comparisons: [{
        label: 'Strength working sets vs previous period',
        hasPrevious: !!previous, isComparable: false, direction: 'none',
        text: previous ? 'No recorded strength working sets in either period' : 'No previous period to compare',
      }],
      details: [],
      charts: [], chart: null, tables: [], insights: [],
      exerciseOptions: liftOptions, selectedExercise: null, muscleMap, empty: true,
      emptyHeadline: 'No eligible strength working sets recorded in this range',
      emptyNote: 'Try another range. Warm-ups, partial sides and missing sets are never replaced with zero.',
      partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
      observed: { targetReps: null, rows: [], qualifyingCount: 0, unit: state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg' },
      metricOptions: [], selectedMetric: null, goalOptions: [], selectedGoalId: null, goalProgress: null,
      disclosure: disclosure({
        source: 'strength/pr-index.js · analytics/exercise-detail.js · workout/exercise-history.js',
        calculation: 'No strength working sets in the fixture.', aggregate: 'Not available',
        freshness: 'No strength sessions', coverage: '0 sets',
        limitations: ['No comparable strength sets yet.'], missing: ['No eligible lift sets logged.'],
      }),
    };
  }

  const throughISO = range.endISO < todayISO ? range.endISO : todayISO;
  const effectiveRangeSpec = range.startISO <= throughISO
    ? { id: 'custom', startISO: range.startISO, endISO: throughISO }
    : null;
  const setup = activeSetupContext(state, selectedLift);
  let detail = null;
  if (effectiveRangeSpec) {
    try {
      detail = buildExerciseDetailModel(state, selectedLift, {
        rangeSpec: effectiveRangeSpec, now: new Date(`${throughISO}T12:00:00Z`),
      });
    } catch { detail = null; }
  }
  const setupId = detail?.setupContext?.setupId ?? setup.setupId;
  const rawHistory = exercisePerformanceHistory(state, selectedLift, { setupId, beforeDate: throughISO });
  // Derive the active convention from history through the selected cutoff only
  // so a future-stamped convention can never hide earlier historical evidence.
  const newestComparable = rawHistory.find((row) => sessionCohortOf(row) != null);
  const selectedCohort = newestComparable ? sessionCohortOf(newestComparable) : null;
  const comparableRows = selectedCohort == null
    ? []
    : rawHistory.filter((row) => sessionCohortOf(row) === selectedCohort);
  const comparableSessions = comparableRows.map((row) => {
    const totals = strengthSetsTotals(row.workingSets);
    return {
      date: row.date,
      activityId: row.activityId,
      rawRow: row,
      statsRaw: {
        volumeKg: totals.volumeKg,
        workingSets: totals.workingSets,
        partialSets: totals.partialSets,
        reps: totals.reps,
        workSeconds: totals.workSeconds,
        distanceM: totals.distanceM,
      },
    };
  });
  const allObs = extractStrengthObservations(comparableSessions, selectedLift);
  const previousThrough = previous ? (previous.endISO < todayISO ? previous.endISO : todayISO) : null;
  const inCurrentRange = (date) => !!date && date >= range.startISO && date <= throughISO;
  const inPreviousRange = (date) => !!date && !!previous && date >= previous.startISO && date <= previousThrough;
  const currentSessions = comparableSessions.filter((entry) => inCurrentRange(entry.date));
  const previousSessions = previous ? comparableSessions.filter((entry) => inPreviousRange(entry.date)) : [];
  const currentObs = allObs.filter((entry) => inCurrentRange(entry.date));
  const previousObs = previous ? allObs.filter((entry) => inPreviousRange(entry.date)) : [];
  const allObsThrough = allObs;
  const allSessionsThrough = comparableSessions;

  const unit = detail?.unit === 'lbs' ? 'lbs' : 'kg';
  const shape = detail?.shape || 'reps';
  const weightDecimals = unit === 'lbs' ? 1 : 2;
  const toDisplayWeight = (kg) => {
    const value = fromCanonicalWeight(Number(kg), unit);
    return Number.isFinite(value) ? value : 0;
  };
  const fmtDisplayWeightNumber = (kg, { decimals = weightDecimals } = {}) => fmtDecimal(toDisplayWeight(kg), decimals);
  const weightText = (kg, opts) => `${fmtDisplayWeightNumber(kg, opts)} ${unit}`;
  const fmtVolume = (kg) => `${fmtVolumeValue(toDisplayWeight(kg))} ${unit}`;
  const fmtE1rm = (kg) => `${fmtDecimal(toDisplayWeight(kg), 1)} ${unit}`;

  const identity = goals.find((goal) => goal.canonicalLift === selectedLift || goal.rawLift === selectedLift)?.identity
    || liftOptions.find((option) => option.name === selectedLift)?.id || selectedLift;
  const liftIdentity = identity;
  const goalRows = goals.filter((goal) => goal.identity === identity || goal.canonicalLift === selectedLift || goal.rawLift === selectedLift);
  const goalOptions = goalRows.map((goal) => ({
    id: goal.id,
    label: goal.label,
    goalType: goal.goalType,
    targetReps: goal.targetReps,
    targetKg: goal.targetKg,
    legacy: goal.legacy === true,
  }));
  const explicitGoalId = typeof options.goalId === 'string' ? options.goalId : null;
  let selectedGoal = null;
  if (explicitGoalId === 'none') selectedGoal = null;
  else if (explicitGoalId) selectedGoal = goalRows.find((goal) => goal.id === explicitGoalId)
    || goalRows.find((goal) => goal.goalType === 'actual') || goalRows[0] || null;
  else selectedGoal = goalRows.find((goal) => goal.goalType === 'actual') || goalRows[0] || null;

  const actualGoalRows = goalRows.filter((goal) => goal.goalType === 'actual');
  const observedRepTargets = allObs
    .filter((entry) => entry.shape === 'reps' && Number.isInteger(entry.reps) && entry.reps > 0)
    .map((entry) => entry.reps);
  const targetRepsSet = new Set([...observedRepTargets, ...actualGoalRows.map((goal) => goal.targetReps)]);
  if (shape === 'reps') [1, 3, 5, 8, 10, 12].forEach((value) => targetRepsSet.add(value));
  const allTargets = [...targetRepsSet].filter((value) => Number.isInteger(value) && value > 0).sort((a, b) => a - b);
  const repTargetOptions = allTargets.slice(0, 60).map((value) => ({ value: String(value), label: `${value}+ reps` }));
  let targetReps = 5;
  if (selectedGoal?.goalType === 'actual' && Number.isInteger(Number(selectedGoal.targetReps))) {
    targetReps = Number(selectedGoal.targetReps);
  } else if (Number.isInteger(Number(options.reps)) && Number(options.reps) > 0) {
    targetReps = Number(options.reps);
  }

  const inShape = (entry) => entry.shape === shape;
  const actualCandidates = (list, reps = targetReps) => list.filter((entry) => entry.shape === 'reps'
    && Number.isFinite(entry.weightKg) && entry.weightKg > 0 && Number.isInteger(entry.reps) && entry.reps >= reps);
  const e1rmCandidates = (list) => list.filter((entry) => entry.shape === 'reps' && Number.isFinite(entry.estimateKg) && entry.estimateKg > 0);
  const topSetCandidates = (list) => list.filter((entry) => inShape(entry) && Number.isFinite(entry.weightKg) && entry.weightKg > 0);
  const timeCandidates = (list) => list.filter((entry) => entry.shape === 'time' && Number(entry.value) > 0);
  const distanceCandidates = (list) => list.filter((entry) => entry.shape === 'distance' && Number(entry.value) > 0);

  // Metric definitions are bound to the shape of the exercise. Weight metrics
  // compare raw canonical kilograms before any display-unit rounding.
  /** @type {Array<any>} */
  const metricDefs = shape === 'reps'
    ? [
      { id: 'actual_reps', label: `Observed ${targetReps}-rep best`, seriesLabel: `${targetReps}-rep observed`, aggregate: 'best', format: 'weight', unit,
        description: `Observed qualifying working sets at ${targetReps}+ repetitions from the comparable setup and convention; exact ${targetReps}-rep sets are distinguished from sets exceeding ${targetReps} reps. Estimated 1RM is never substituted.` },
      { id: 'e1rm', label: 'Estimated 1RM', seriesLabel: 'Estimated 1RM', aggregate: 'best', format: 'weight', unit,
        description: 'Estimated 1RM (Epley formula) from the best eligible comparable working set per period — an estimate, not a tested max.' },
      { id: 'top_set', label: 'Top set load', seriesLabel: 'Top set load', aggregate: 'best', format: 'weight', unit,
        description: 'Heaviest recorded working set load per period in this setup and convention, regardless of target repetitions.' },
      { id: 'volume', label: 'Working volume', seriesLabel: 'Working volume', aggregate: 'sum', format: 'weight', unit,
        description: 'Working-set volume per period from eligible comparable sets; warm-ups and partial sides never inflate working volume.' },
      { id: 'sets', label: 'Working sets', seriesLabel: 'Working sets', aggregate: 'sum', format: 'number', unit: 'sets',
        description: 'Completed working-set equivalents per period; structured rows count once and partial sides are excluded.' },
      { id: 'reps', label: 'Working repetitions', seriesLabel: 'Working repetitions', aggregate: 'sum', format: 'number', unit: 'reps',
        description: 'Completed working repetitions per period using the canonical repetition accounting.' },
      { id: 'sessions', label: 'Sessions', seriesLabel: 'Sessions', aggregate: 'sum', format: 'number', unit: 'sessions',
        description: 'Sessions with eligible working sets of this exercise in the comparable setup and convention.' },
    ]
    : shape === 'time'
      ? [
        { id: 'time', label: 'Longest hold', seriesLabel: 'Longest hold', aggregate: 'best', format: 'duration', unit: 'seconds',
          description: 'Longest recorded hold per period from eligible timed working sets.' },
        { id: 'top_set', label: 'Loaded top set', seriesLabel: 'Loaded top set', aggregate: 'best', format: 'weight', unit,
          description: 'Heaviest recorded working-set load on timed work in this setup and convention.' },
        { id: 'sets', label: 'Working sets', seriesLabel: 'Working sets', aggregate: 'sum', format: 'number', unit: 'sets',
          description: 'Completed working sets per period; warm-ups and partial sides are excluded.' },
        { id: 'sessions', label: 'Sessions', seriesLabel: 'Sessions', aggregate: 'sum', format: 'number', unit: 'sessions',
          description: 'Sessions with eligible working sets of this exercise in the comparable setup and convention.' },
      ]
      : [
        { id: 'distance', label: 'Longest carry / distance', seriesLabel: 'Longest carry', aggregate: 'best', format: 'metres', unit: 'm',
          description: 'Longest recorded carry or distance per period from eligible working sets.' },
        { id: 'top_set', label: 'Loaded top set', seriesLabel: 'Loaded top set', aggregate: 'best', format: 'weight', unit,
          description: 'Heaviest recorded working-set load on carry/distance work in this setup and convention.' },
        { id: 'sets', label: 'Working sets', seriesLabel: 'Working sets', aggregate: 'sum', format: 'number', unit: 'sets',
          description: 'Completed working sets per period; warm-ups and partial sides are excluded.' },
        { id: 'sessions', label: 'Sessions', seriesLabel: 'Sessions', aggregate: 'sum', format: 'number', unit: 'sessions',
          description: 'Sessions with eligible working sets of this exercise in the comparable setup and convention.' },
      ];
  const metricById = new Map(metricDefs.map((entry) => [entry.id, entry]));
  const explicitMetric = typeof options.metric === 'string' && metricById.has(options.metric) ? options.metric : null;
  const defaultMetric = selectedGoal?.goalType === 'actual' ? 'actual_reps'
    : selectedGoal?.goalType === 'estimated_1rm' ? 'e1rm'
      : shape === 'time' ? 'time' : shape === 'distance' ? 'distance' : 'e1rm';
  const selectedMetricId = explicitMetric || (metricById.has(defaultMetric) ? defaultMetric : metricDefs[0].id);
  const metric = metricById.get(selectedMetricId) || metricDefs[0];
  const metricLabelLower = metric.label.toLowerCase().replace(/1rm/g, '1RM');
  const metricOptions = metricDefs.map((entry) => ({ id: entry.id, label: entry.label }));

  const rawObsValue = (entry) => {
    switch (selectedMetricId) {
      case 'actual_reps': return entry.weightKg;
      case 'e1rm': return entry.estimateKg;
      case 'top_set': return entry.weightKg;
      case 'time': return entry.shape === 'time' ? entry.value : null;
      case 'distance': return entry.shape === 'distance' ? entry.value : null;
      default: return null;
    }
  };
  const bestCandidates = (list) => {
    switch (selectedMetricId) {
      case 'actual_reps': return actualCandidates(list);
      case 'e1rm': return e1rmCandidates(list);
      case 'top_set': return topSetCandidates(list);
      case 'time': return timeCandidates(list);
      case 'distance': return distanceCandidates(list);
      default: return [];
    }
  };
  const bestOf = (list, valueOf, candidates = list) => candidates.reduce((winner, entry) => betterObservation(winner, entry, valueOf), null);
  const sessionSum = (sessions) => {
    if (!sessions.length) return null;
    if (selectedMetricId === 'volume') return sessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.volumeKg) || 0), 0);
    if (selectedMetricId === 'sets') return sessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.workingSets) || 0), 0);
    if (selectedMetricId === 'reps') return sessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.reps) || 0), 0);
    if (selectedMetricId === 'sessions') return sessions.length;
    return null;
  };
  const isSumMetric = metric.aggregate === 'sum';
  const currentBestObs = isSumMetric ? null : bestOf(currentObs, rawObsValue, bestCandidates(currentObs));
  const previousBestObs = isSumMetric ? null : bestOf(previousObs, rawObsValue, bestCandidates(previousObs));
  const lifetimeBestObs = isSumMetric ? null : bestOf(allObsThrough, rawObsValue, bestCandidates(allObsThrough));
  const currentRaw = isSumMetric ? sessionSum(currentSessions) : (currentBestObs ? rawObsValue(currentBestObs) : null);
  const previousRaw = isSumMetric ? (previous ? sessionSum(previousSessions) : null) : (previousBestObs ? rawObsValue(previousBestObs) : null);
  const lifetimeRaw = isSumMetric ? sessionSum(allSessionsThrough) : (lifetimeBestObs ? rawObsValue(lifetimeBestObs) : null);

  const displayNumeric = (raw) => {
    if (raw == null) return null;
    if (selectedMetricId === 'volume' || selectedMetricId === 'e1rm' || selectedMetricId === 'actual_reps' || selectedMetricId === 'top_set') {
      return toDisplayWeight(raw);
    }
    return Number(raw);
  };
  const qualifierFor = (entry) => {
    if (selectedMetricId !== 'actual_reps' || !entry) return '';
    if (entry.reps === targetReps) return `exact ${targetReps} rep${targetReps === 1 ? '' : 's'}`;
    return `${entry.reps} reps · ${targetReps}+ qualifying`;
  };
  const observationDisplay = (entry, selectedId = selectedMetricId, { full = false } = {}) => {
    if (!entry) return '—';
    const sideSuffix = entry.perSide ? (entry.side && entry.side !== 'both' ? ` ${entry.side} side` : ' per side') : '';
    if (selectedId === 'actual_reps' || selectedId === 'top_set') {
      const base = `${weightText(entry.weightKg)} × ${entry.reps}${sideSuffix}`;
      if (selectedId === 'actual_reps') {
        const exact = entry.reps === targetReps;
        if (full) return `${base} · ${exact ? `exact ${targetReps} rep${targetReps === 1 ? '' : 's'}` : `${entry.reps} reps (${targetReps}+ qualifying)`}`;
        return base;
      }
      return base;
    }
    if (selectedId === 'e1rm') return `${fmtE1rm(entry.estimateKg)} est. 1RM`;
    if (selectedId === 'time') return `${formatDuration(entry.value)}${Number(entry.value) < 60 ? ' s' : ''}`;
    if (selectedId === 'distance') return `${formatDistance(entry.value)} m`;
    return '—';
  };
  const rawDisplay = (raw) => {
    if (raw == null) return '—';
    if (selectedMetricId === 'volume') return fmtVolume(raw);
    if (selectedMetricId === 'sets') return `${fmtNumber(raw)} working set${int(raw) === 1 ? '' : 's'}`;
    if (selectedMetricId === 'reps') return `${fmtNumber(raw)} working rep${int(raw) === 1 ? '' : 's'}`;
    if (selectedMetricId === 'sessions') return `${fmtNumber(raw)} session${int(raw) === 1 ? '' : 's'}`;
    return '—';
  };

  // Build the selected-metric period comparison from canonical values first.
  // Display unit conversion happens only after the difference/percentage.
  const hasPreviousPeriod = !!previous;
  const missingEvidenceDisplay = `No ${isSumMetric ? 'recorded ' : ''}${metricLabelLower} evidence`;
  const currentDisplay = isSumMetric
    ? (currentRaw == null ? missingEvidenceDisplay : rawDisplay(currentRaw))
    : currentBestObs ? observationDisplay(currentBestObs, selectedMetricId)
      : (selectedMetricId === 'actual_reps' ? `No ${targetReps}-rep observed set` : missingEvidenceDisplay);
  const previousDisplay = isSumMetric
    ? (previousRaw == null ? missingEvidenceDisplay : rawDisplay(previousRaw))
    : previousBestObs ? observationDisplay(previousBestObs, selectedMetricId)
      : (selectedMetricId === 'actual_reps' ? `No ${targetReps}-rep observed set` : missingEvidenceDisplay);
  const metricComparison = (() => {
    const base = {
      hasPrevious: hasPreviousPeriod,
      isComparable: false,
      direction: 'none',
      current: displayNumeric(currentRaw),
      previous: displayNumeric(previousRaw),
      currentRaw,
      previousRaw,
      currentDisplay,
      previousDisplay,
      text: '',
    };
    if (!hasPreviousPeriod) return { ...base, text: 'No previous period to compare' };
    if (currentRaw == null && previousRaw == null) {
      return { ...base, text: selectedMetricId === 'actual_reps'
        ? `No qualifying ${targetReps}-rep observed performance in either period`
        : `No ${isSumMetric ? 'recorded ' : ''}${metricLabelLower} evidence in either period` };
    }
    if (currentRaw == null) {
      return { ...base, text: selectedMetricId === 'actual_reps'
        ? `No qualifying ${targetReps}-rep observed performance in this range`
        : `No ${isSumMetric ? 'recorded ' : ''}${metricLabelLower} evidence in this range` };
    }
    if (previousRaw == null) {
      return {
        ...base,
        text: selectedMetricId === 'actual_reps'
          ? `First qualifying ${targetReps}-rep performance in range · no comparable previous-period evidence`
          : 'No comparable previous-period evidence',
      };
    }
    const rawDiff = Number(currentRaw) - Number(previousRaw);
    const percentage = Number(previousRaw) > 0 ? Math.round((rawDiff / Number(previousRaw)) * 1000) / 10 : null;
    const displayDiff = displayNumeric(rawDiff);
    const isWeightMetric = ['actual_reps', 'e1rm', 'top_set', 'volume'].includes(selectedMetricId);
    const unitSuffix = isWeightMetric ? ` ${unit}` : selectedMetricId === 'time' ? ' s' : selectedMetricId === 'distance' ? ' m' : '';
    const absDiffText = `${Math.abs(Number(displayDiff)).toLocaleString('en-AU', { maximumFractionDigits: unit === 'lbs' ? 1 : 2 })}${unitSuffix}`;
    const pct = percentage == null ? '' : ` · ${percentage > 0 ? '+' : percentage < 0 ? '−' : ''}${Math.abs(percentage)}%${selectedMetricId === 'actual_reps' ? (percentage > 0 ? ' observed improvement' : percentage < 0 ? ' observed decline' : ' observed change') : ''}`;
    let text;
    if (rawDiff === 0) {
      text = selectedMetricId === 'actual_reps'
        ? `Unchanged observed performance vs ${previousDisplay} (previous period)`
        : `Unchanged vs previous period (${previousDisplay})`;
    } else if (selectedMetricId === 'actual_reps') {
      text = `${rawDiff > 0 ? '+' : '−'}${absDiffText} vs ${previousDisplay} (previous period)${pct}`;
    } else {
      const sign = rawDiff > 0 ? '+' : '−';
      text = `${sign}${absDiffText} vs ${previousDisplay} (previous period)${percentage == null ? '' : ` · ${percentage > 0 ? '+' : '−'}${Math.abs(percentage)}%`}`;
    }
    return {
      ...base,
      isComparable: true,
      direction: rawDiff > 0 ? 'up' : rawDiff < 0 ? 'down' : 'flat',
      favourable: rawDiff > 0,
      absoluteChange: displayDiff,
      canonicalAbsoluteChange: rawDiff,
      percentageChange: percentage,
      text,
    };
  })();

  const pointDisplayFor = (entry) => observationDisplay(entry, selectedMetricId);
  const pointFieldsForObs = (entry) => {
    const value = rawObsValue(entry);
    const sideText = entry.perSide ? (entry.side && entry.side !== 'both' ? `${entry.side} side` : 'per side') : '';
    return {
      key: entry.date,
      startISO: entry.date,
      endISO: entry.date,
      display: pointDisplayFor(entry),
      rawCanonical: value,
      actualWeightKg: entry.weightKg || null,
      actual: entry.weightKg > 0 ? toDisplayWeight(entry.weightKg) : null,
      reps: entry.reps ?? null,
      actualReps: entry.reps ?? null,
      exactReps: selectedMetricId === 'actual_reps' ? entry.reps === targetReps : null,
      qualifyingReps: selectedMetricId === 'actual_reps' ? entry.reps > targetReps : null,
      qualifier: qualifierFor(entry),
      side: entry.side || null,
      perSide: entry.perSide === true,
      sideText,
      activityId: entry.activityId || null,
      metricId: selectedMetricId,
    };
  };
  const selectedMetricValueForPlot = (raw) => displayNumeric(raw);

  const bucketObservationPoint = (bucket, observations, { previousMode = false } = {}) => {
    if (!bucket) return null;
    const isFuture = !previousMode && bucket.startISO > todayISO;
    const inBucket = observations.filter((entry) => entry.date >= bucket.startISO && entry.date <= bucket.endISO);
    const winner = isFuture ? null : (isSumMetric ? null : bestOf(inBucket, rawObsValue, bestCandidates(inBucket)));
    const raw = isFuture ? null : (isSumMetric ? null : (winner ? rawObsValue(winner) : null));
    const display = raw == null ? '—' : pointDisplayFor(winner);
    const detailedRows = inBucket
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.setIndex || 0) - (a.setIndex || 0))
      .map((entry) => ({
        label: `${fmtDate(entry.date)} · ${observationDisplay(entry, 'actual_reps', { full: true })}`,
        value: selectedMetricId === 'actual_reps' ? qualifierFor(entry) : observationDisplay(entry, selectedMetricId, { full: true }),
      }));
    const missingText = selectedMetricId === 'actual_reps'
      ? `No qualifying ${targetReps}-rep observed working set recorded in this period`
      : `No ${metricLabelLower} evidence recorded in this period`;
    const lines = [
      isFuture ? 'Future period — no sets yet' : winner
        ? `${metric.label}: ${display}${selectedMetricId === 'actual_reps' ? ` · ${qualifierFor(winner)}` : ''} on ${fmtDate(winner.date)}`
        : missingText,
      inBucket.length && selectedMetricId === 'actual_reps'
        ? `${inBucket.length} working set${inBucket.length === 1 ? '' : 's'} in this period; qualifying sets require ${targetReps}+ reps`
        : inBucket.length ? `${inBucket.length} eligible working set${inBucket.length === 1 ? '' : 's'} in this period` : '',
    ].filter(Boolean);
    const fields = winner ? pointFieldsForObs(winner) : {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO,
      display: '—', missingText, rawCanonical: null, metricId: selectedMetricId,
    };
    const p = previousMode
      ? previousPoint(raw == null ? null : selectedMetricValueForPlot(raw), {
        ...fields, key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO,
        dateISO: fields.startISO || null, label: bucket.label, fullLabel: bucket.fullLabel,
        detail: {
          title: `${selectedLift} · ${bucket.fullLabel}`,
          lines: isFuture ? ['Future period'] : lines,
          rows: detailedRows,
          date: winner?.date || null,
          sessionIds: [...new Set(inBucket.map((entry) => entry.activityId).filter(Boolean))],
          metricId: selectedMetricId,
        },
      })
      : point(raw == null ? null : selectedMetricValueForPlot(raw), {
        ...fields, key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO,
        label: bucket.label, fullLabel: bucket.fullLabel,
        detail: {
          title: `${selectedLift} · ${bucket.fullLabel}`,
          lines,
          rows: detailedRows,
          date: winner?.date || null,
          exercise: selectedLift,
          activityId: winner?.activityId || null,
          sessionIds: [...new Set(inBucket.map((entry) => entry.activityId).filter(Boolean))],
          metricId: selectedMetricId,
          metricLabel: metric.label,
          qualifier: winner ? qualifierFor(winner) : null,
        },
      });
    return p;
  };

  const bucketSumPoint = (bucket, sessions, { previousMode = false } = {}) => {
    if (!bucket) return null;
    const isFuture = !previousMode && bucket.startISO > todayISO;
    const inBucket = sessions.filter((entry) => entry.date >= bucket.startISO && entry.date <= bucket.endISO);
    const raw = isFuture || !inBucket.length ? null : sessionSum(inBucket);
    const display = raw == null ? '—' : rawDisplay(raw);
    const rows = inBucket.map((entry) => ({
      label: `${fmtDate(entry.date)} · Strength session`,
      value: rawDisplay(sessionSum([entry])),
      note: `${fmtNumber(entry.statsRaw?.workingSets || 0)} working sets · ${fmtNumber(entry.statsRaw?.reps || 0)} reps`,
    }));
    const missingText = raw == null
      ? (isFuture ? 'Future period — no sets yet' : `No ${selectedLift} working sets recorded in this period`)
      : '';
    const lines = [
      isFuture ? 'Future period — no sets yet' : raw == null ? missingText : `${metric.label}: ${display}`,
      inBucket.length ? `${inBucket.length} session${inBucket.length === 1 ? '' : 's'} in this period` : '',
    ].filter(Boolean);
    const baseFields = {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO,
      display, missingText, rawCanonical: raw, metricId: selectedMetricId,
      activityId: inBucket[0]?.activityId || null,
    };
    const detail = {
      title: `${selectedLift} · ${bucket.fullLabel}`,
      lines,
      rows,
      exercise: selectedLift,
      date: inBucket[0]?.date || null,
      sessionIds: inBucket.map((entry) => entry.activityId).filter(Boolean),
      metricId: selectedMetricId,
      metricLabel: metric.label,
    };
    return previousMode
      ? previousPoint(raw == null ? null : selectedMetricValueForPlot(raw), { ...baseFields, key: bucket.key, label: bucket.label, fullLabel: bucket.fullLabel, detail })
      : point(raw == null ? null : selectedMetricValueForPlot(raw), { ...baseFields, label: bucket.label, fullLabel: bucket.fullLabel, detail });
  };

  const points = ctx.buckets.map((bucket) => isSumMetric
    ? bucketSumPoint(bucket, currentSessions)
    : bucketObservationPoint(bucket, currentObs));
  const previousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    return isSumMetric
      ? bucketSumPoint(bucket, previousSessions, { previousMode: true })
      : bucketObservationPoint(bucket, previousObs, { previousMode: true });
  }).filter(Boolean);

  const chartTitle = `${selectedLift} · ${metric.seriesLabel}`;
  const chartYLabel = metric.format === 'weight' ? `${metric.label} (${unit})`
    : metric.format === 'duration' ? 'Seconds' : metric.format === 'metres' ? 'Metres (m)' : `${metric.label} (${metric.unit})`;
  const strengthEmptyHeadline = currentSessions.length === 0
    ? `No eligible ${selectedLift} working sets recorded in this range`
    : (selectedMetricId === 'actual_reps'
      ? `No qualifying ${targetReps}-rep observed working set recorded in this range`
      : `No ${metricLabelLower} evidence recorded in this range`);
  const primaryChart = makeChart({
    id: 'strength-primary', title: chartTitle,
    description: `${metric.description}${previous ? ' Dashed line is the equal-length previous period.' : ''}`,
    points,
    series: [{
      id: selectedMetricId, label: metric.seriesLabel, unit: metric.unit, format: metric.format, axis: 'primary', field: 'value',
      comparison: metricComparison,
    }],
    unitLabel: metric.unit, yLabel: chartYLabel, xLabel: 'Period',
    comparison: metricComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousPoints } : null,
    emptyHeadline: strengthEmptyHeadline,
  });

  // Observed performance panel data (rep-specific). Always available even
  // when no explicit goal is configured, with an explicit target-rep selector.
  const currentActualBest = bestOf(currentObs, (entry) => entry.weightKg, actualCandidates(currentObs));
  const previousActualBest = previous ? bestOf(previousObs, (entry) => entry.weightKg, actualCandidates(previousObs)) : null;
  const lifetimeActualBest = bestOf(allObsThrough, (entry) => entry.weightKg, actualCandidates(allObsThrough));
  const latestActual = allObsThrough
    .filter((entry) => entry.shape === 'reps' && entry.weightKg > 0 && entry.reps >= targetReps)
    .reduce((latest, entry) => (!latest || entry.date >= latest.date ? entry : latest), null);
  const observedRows = currentObs
    .filter((entry) => entry.shape === 'reps' && entry.reps >= targetReps && entry.weightKg > 0)
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.setIndex || 0) - (a.setIndex || 0))
    .map((entry) => ({
      date: entry.date,
      activityId: entry.activityId || null,
      reps: entry.reps,
      weightKg: entry.weightKg,
      weight: toDisplayWeight(entry.weightKg),
      unit,
      exact: entry.reps === targetReps,
      qualifying: entry.reps > targetReps,
      perSide: entry.perSide === true,
      side: entry.side || null,
      display: `${weightText(entry.weightKg)} × ${entry.reps}${entry.perSide ? (entry.side && entry.side !== 'both' ? ` ${entry.side} side` : ' per side') : ''}`,
      qualifier: entry.reps === targetReps ? `exact ${targetReps} rep${targetReps === 1 ? '' : 's'}` : `${entry.reps} reps · ${targetReps}+ qualifying`,
    }));
  const observed = {
    targetReps,
    unit,
    shape,
    hasGoal: !!selectedGoal && selectedGoal.goalType === 'actual',
    selectedGoalId: selectedGoal?.id || null,
    qualifyingCount: observedRows.length,
    exactCount: observedRows.filter((row) => row.exact).length,
    exceedingCount: observedRows.filter((row) => row.qualifying).length,
    rows: observedRows,
    currentBest: currentActualBest ? {
      ...pointFieldsForObs(currentActualBest), displayFull: observationDisplay(currentActualBest, 'actual_reps', { full: true }),
      qualifier: qualifierFor(currentActualBest),
    } : null,
    previousBest: previousActualBest ? {
      ...pointFieldsForObs(previousActualBest), displayFull: observationDisplay(previousActualBest, 'actual_reps', { full: true }),
      qualifier: qualifierFor(previousActualBest),
    } : null,
    lifetimeBest: lifetimeActualBest ? {
      ...pointFieldsForObs(lifetimeActualBest), displayFull: observationDisplay(lifetimeActualBest, 'actual_reps', { full: true }),
      qualifier: qualifierFor(lifetimeActualBest),
    } : null,
    latest: latestActual ? {
      ...pointFieldsForObs(latestActual), displayFull: observationDisplay(latestActual, 'actual_reps', { full: true }),
      qualifier: qualifierFor(latestActual), inRange: inCurrentRange(latestActual.date),
    } : null,
    noEvidenceText: `No qualifying ${targetReps}-rep observed working set in range`,
  };

  const selectedGoalProgress = (() => {
    if (!selectedGoal) return null;
    const isActual = selectedGoal.goalType === 'actual';
    const goalTargetReps = isActual ? Number(selectedGoal.targetReps) : null;
    const candidates = isActual
      ? allObsThrough.filter((entry) => entry.shape === 'reps' && entry.weightKg > 0 && entry.reps >= goalTargetReps)
      : e1rmCandidates(allObsThrough);
    const best = bestOf(candidates, (entry) => (isActual ? entry.weightKg : entry.estimateKg), candidates);
    const currentKg = best ? (isActual ? best.weightKg : best.estimateKg) : null;
    const targetKg = Number(selectedGoal.targetKg);
    const achieved = currentKg != null && currentKg >= targetKg;
    const remainingKg = currentKg != null && !achieved ? Math.max(0, targetKg - currentKg) : null;
    return {
      selected: selectedGoal,
      goalType: selectedGoal.goalType,
      achieved,
      currentKg,
      targetKg,
      remainingKg,
      currentDisplay: currentKg == null ? null : (isActual ? observationDisplay(best, 'actual_reps', { full: true }) : `${fmtE1rm(currentKg)} est. 1RM`),
      remainingDisplay: remainingKg == null ? null : `${fmtDisplayWeightNumber(remainingKg)} ${unit}`,
      targetText: selectedGoal.targetText,
      statusText: achieved ? 'Achieved' : best ? 'In progress' : `No qualifying ${isActual ? `${goalTargetReps}-rep observed working set` : 'estimated 1RM evidence'} yet`,
    };
  })();
  const selectedGoalSuffix = selectedGoalProgress
    ? selectedGoalProgress.goalType === 'actual'
      ? ` · Goal ${selectedGoalProgress.targetText}${selectedGoalProgress.achieved ? ' · achieved' : selectedGoalProgress.remainingKg != null ? ` · ${selectedGoalProgress.remainingDisplay} remaining` : ' · no qualifying observed set'}`
      : ` · Goal ${selectedGoalProgress.targetText}${selectedGoalProgress.achieved ? ' · achieved' : selectedGoalProgress.currentKg != null ? ` · ${fmtDisplayWeightNumber(Math.max(0, selectedGoalProgress.targetKg - selectedGoalProgress.currentKg))} ${unit} remaining (estimate)` : ' · no estimated-1RM evidence'}`
    : '';

  const noCurrentEvidence = currentRaw == null && !currentBestObs && selectedMetricId !== 'actual_reps';
  const headlineValue = selectedMetricId === 'actual_reps'
    ? (currentBestObs ? observationDisplay(currentBestObs, 'actual_reps') : `No ${targetReps}-rep observed set`)
    : noCurrentEvidence
      ? (currentSessions.length === 0 ? 'No eligible working sets' : `No qualifying ${metricLabelLower}`)
      : selectedMetricId === 'e1rm'
        ? (currentBestObs ? fmtE1rm(rawObsValue(currentBestObs)) : '—')
        : selectedMetricId === 'top_set'
          ? (currentBestObs ? observationDisplay(currentBestObs, 'top_set') : '—')
          : selectedMetricId === 'time'
            ? (currentBestObs ? observationDisplay(currentBestObs, 'time') : '—')
            : selectedMetricId === 'distance'
              ? (currentBestObs ? observationDisplay(currentBestObs, 'distance') : '—')
              : rawDisplay(currentRaw);
  const actualObservedQualifier = selectedMetricId === 'actual_reps' && currentBestObs ? ` · ${qualifierFor(currentBestObs)}` : '';
  const headlineLabel = `${selectedLift} · ${metric.label}${actualObservedQualifier} · ${range.label}${selectedGoalSuffix}`;

  // Supporting context: always clearly separate estimated 1RM from observed
  // actual performance; every value uses the athlete's display unit.
  const bestE1rmObs = bestOf(allObsThrough, (entry) => entry.estimateKg, e1rmCandidates(allObsThrough));
  const latestPerformanceObs = (() => {
    if (isSumMetric) {
      const latest = allSessionsThrough.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
      return latest ? { date: latest.date, display: rawDisplay(sessionSum([latest])) } : null;
    }
    const candidates = bestCandidates(allObsThrough);
    const latest = candidates.reduce((winner, entry) => {
      if (!winner) return entry;
      if (String(entry.date) > String(winner.date)) return entry;
      if (String(entry.date) === String(winner.date) && (entry.setIndex || 0) >= (winner.setIndex || 0)) return entry;
      return winner;
    }, null);
    return latest ? { date: latest.date, display: observationDisplay(latest, selectedMetricId, { full: true }), entry: latest } : null;
  })();
  const lifetimeDisplay = lifetimeRaw == null ? null
    : isSumMetric ? rawDisplay(lifetimeRaw)
      : lifetimeBestObs ? observationDisplay(lifetimeBestObs, selectedMetricId, { full: selectedMetricId === 'actual_reps' }) : null;
  const lifetimeDate = lifetimeBestObs?.date || null;

  const currentSets = currentSessions.length ? currentSessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.workingSets) || 0), 0) : null;
  const currentReps = currentSessions.length ? currentSessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.reps) || 0), 0) : null;
  const currentVolumeRaw = currentSessions.length ? currentSessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.volumeKg) || 0), 0) : null;
  const previousVolumeRaw = previous && previousSessions.length ? previousSessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.volumeKg) || 0), 0) : null;
  const previousSets = previous && previousSessions.length ? previousSessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.workingSets) || 0), 0) : null;
  const previousReps = previous && previousSessions.length ? previousSessions.reduce((sum, entry) => sum + (Number(entry.statsRaw?.reps) || 0), 0) : null;
  const currentFreq = currentSessions.length ? currentSessions.length / Math.max(1, inclusiveDays(range.startISO, throughISO) / 7) : null;
  const pureCompare = (cur, prevVal, unitLabelText, kind = 'sum') => {
    if (!previous) return { hasPrevious: false, isComparable: false, direction: 'none', text: 'No previous period to compare', current: cur, previous: null };
    if (cur == null && prevVal == null) return { hasPrevious: true, isComparable: false, direction: 'none', text: 'No evidence in either period', current: null, previous: null };
    if (cur == null) return { hasPrevious: true, isComparable: false, direction: 'none', text: 'No evidence in this period', current: null, previous: prevVal };
    if (prevVal == null) return { hasPrevious: true, isComparable: false, direction: 'none', text: 'No comparable previous-period evidence', current: cur, previous: null };
    const rawDiff = Number(cur) - Number(prevVal);
    const pct = Number(prevVal) > 0 ? Math.round((rawDiff / Number(prevVal)) * 1000) / 10 : null;
    const abs = unitLabelText === 'weight' ? Math.abs(toDisplayWeight(rawDiff)) : Math.abs(rawDiff);
    const displayCurrent = unitLabelText === 'weight' ? `${fmtVolumeValue(toDisplayWeight(cur))} ${unit}` : `${fmtNumber(cur)} ${unitLabelText || ''}`.trim();
    const displayPrev = unitLabelText === 'weight' ? `${fmtVolumeValue(toDisplayWeight(prevVal))} ${unit}` : `${fmtNumber(prevVal)} ${unitLabelText || ''}`.trim();
    const suffix = unitLabelText === 'weight' ? ` ${unit}` : '';
    const text = rawDiff === 0
      ? `Unchanged vs previous period (${displayPrev})`
      : `${rawDiff > 0 ? '+' : '−'}${fmtDecimal(abs, 2)}${suffix} vs ${displayPrev} (previous period)${pct == null ? '' : ` · ${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`}`;
    return {
      hasPrevious: true, isComparable: true, direction: rawDiff > 0 ? 'up' : rawDiff < 0 ? 'down' : 'flat',
      favourable: rawDiff > 0, current: cur, previous: prevVal, absoluteChange: rawDiff,
      percentageChange: pct, text, currentDisplay: displayCurrent, previousDisplay: displayPrev, kind,
    };
  };

  const setRecords = detail?.setRecords || {};
  const observedRepCounts = [...new Set(allObsThrough
    .filter((entry) => entry.shape === 'reps' && Number.isInteger(entry.reps) && entry.reps > 0)
    .map((entry) => entry.reps))].sort((a, b) => a - b);
  const repRows = observedRepCounts.map((repsTarget) => {
    const candidates = actualCandidates(allObsThrough, repsTarget);
    const best = bestOf(candidates, (entry) => entry.weightKg, candidates);
    return best ? { reps: repsTarget, weightKg: best.weightKg, weight: toDisplayWeight(best.weightKg), formattedWeight: fmtDisplayWeightNumber(best.weightKg), date: best.date, activityId: best.activityId || null, actualReps: best.reps } : null;
  }).filter(Boolean);
  const actualBestRows = shape === 'reps'
    ? repRows.map((row) => ({
      label: `${row.reps}+ rep best`,
      value: `${row.formattedWeight} ${unit} × ${row.actualReps}`,
      note: `${fmtDate(row.date)}${row.activityId ? ` · ${row.activityId}` : ''}`,
    }))
    : [];
  if (shape === 'time') {
    const bestHold = bestOf(allObsThrough, (entry) => entry.value, timeCandidates(allObsThrough));
    if (bestHold) actualBestRows.push({ label: 'Longest hold', value: `${formatDuration(bestHold.value)}${Number(bestHold.value) < 60 ? ' s' : ''}`, note: fmtDate(bestHold.date) });
  } else if (shape === 'distance') {
    const bestCarry = bestOf(allObsThrough, (entry) => entry.value, distanceCandidates(allObsThrough));
    if (bestCarry) actualBestRows.push({ label: 'Longest carry / distance', value: `${formatDistance(bestCarry.value)} m`, note: fmtDate(bestCarry.date) });
  }
  const prEvents = (recordIndex.allEvents || [])
    .filter((event) => {
      const resolved = liftOptions.find((option) => option.name === event.lift);
      const eventIdentity = resolved?.id || event.lift;
      return (eventIdentity === liftIdentity || event.lift === selectedLift)
        && event.date >= range.startISO && event.date <= throughISO;
    })
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((event) => ({
      date: event.date,
      e1rm: round1(toDisplayWeight(event.e1rm)),
      previousBest: event.previousBest != null ? round1(toDisplayWeight(event.previousBest)) : null,
      unit,
    }));

  const metrics = [
    { id: 'selected', label: metric.label, value: currentDisplay, note: metric.description },
    ...(isSumMetric ? [{
      id: 'lifetime', label: `Lifetime total through ${throughISO}`, value: lifetimeDisplay || '—',
      note: 'All comparable recorded sessions on or before the selected cutoff; no future evidence.',
    }] : [{
      id: 'lifetime', label: `Lifetime personal best through ${throughISO}`,
      value: lifetimeDisplay || '—',
      note: lifetimeDate ? `Set ${fmtDate(lifetimeDate)} · comparable setup/convention only` : 'No qualifying evidence through this date',
    }]),
    {
      id: 'latest', label: 'Latest observed performance',
      value: latestPerformanceObs?.display || '—',
      note: latestPerformanceObs ? fmtDate(latestPerformanceObs.date) : 'No qualifying observed set through this date',
    },
    ...(shape === 'reps' ? [{
      id: 'estimated', label: 'Estimated 1RM (separate estimate)',
      value: bestE1rmObs ? fmtE1rm(bestE1rmObs.estimateKg) : '—',
      note: bestE1rmObs ? `From ${weightText(bestE1rmObs.weightKg)} × ${bestE1rmObs.reps} on ${fmtDate(bestE1rmObs.date)} · never satisfies an actual rep goal` : 'No eligible weighted working set for an estimate',
    }] : []),
    {
      id: 'volume', label: 'Working volume',
      value: currentVolumeRaw == null ? '—' : fmtVolume(currentVolumeRaw),
      note: currentSets == null ? 'No eligible sessions in range' : `${fmtNumber(currentSets)} working sets · ${fmtNumber(currentReps)} reps`,
    },
    {
      id: 'sets', label: 'Working sets',
      value: currentSets == null ? '—' : `${fmtNumber(currentSets)} set${int(currentSets) === 1 ? '' : 's'}`,
      note: currentSets == null ? 'No eligible sessions in range' : 'Warm-ups and partial sides excluded',
    },
    {
      id: 'setup', label: 'Exercise setup',
      value: detail?.setupContext?.label || setup.label || 'Default / legacy setup',
      note: detail?.cohortLabel ? `${detail.cohortLabel} · comparisons stay within this setup and convention` : 'Comparisons stay within the active setup and convention',
    },
    {
      id: 'goals', label: 'Goals', value: goalRows.length ? `${goalRows.filter((goal) => goal.achieved).length} of ${goalRows.length} achieved` : 'No goal set',
      note: goalRows.map((goal) => goal.label).join(' · ') || 'Create goals in Personalise',
    },
  ];
  const comparisons = [
    { label: `${metric.label} vs previous period`, ...metricComparison },
    { label: 'Working volume vs previous period', ...pureCompare(currentVolumeRaw, previousVolumeRaw, 'weight') },
    { label: 'Working sets vs previous period', ...pureCompare(currentSets, previousSets, 'sets') },
    { label: 'Working repetitions vs previous period', ...pureCompare(currentReps, previousReps, 'reps') },
  ];
  const details = [
    ...goalRows.map((goal) => ({
      label: goal.label,
      value: goal.goalType === 'actual'
        ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps}` : '—')
        : (goal.currentE1rm != null ? `${goal.currentE1rm} ${goal.unit} est. 1RM` : '—'),
      note: `${goal.statusLabel} as of ${goal.throughISO} · ${goal.periodNote}${goal.goalType === 'actual' ? ` · ${goal.actualNote}` : ' · estimated-strength goal'}`,
    })),
    ...(blockReviewSummaryForStrength(state, ctx) ? [blockReviewSummaryForStrength(state, ctx)] : []),
  ];
  const tables = [
    ...(shape === 'reps' ? [{
      title: `Observed ${targetReps}-rep working sets in range`,
      columns: ['Date', 'Observed performance', 'Classification'],
      rows: observedRows.map((row) => ({ label: fmtDate(row.date), value: row.display, note: row.qualifier })),
      empty: observedRows.length === 0 ? `No qualifying ${targetReps}-rep observed working sets in range.` : undefined,
    }] : []),
    ...(actualBestRows.length || shape === 'reps' ? [{ title: shape === 'reps' ? 'Actual best working sets by rep count' : 'Actual best working sets', columns: ['Target', 'Best observed set', 'Date'], rows: actualBestRows, empty: actualBestRows.length ? undefined : 'No recorded working sets yet.' }] : []),
    { title: 'Estimated 1RM record timeline', columns: ['Date', 'Estimated 1RM', 'Previous'], rows: prEvents.map((event) => ({ label: fmtDate(event.date), value: `${event.e1rm} ${unit} est.`, note: event.previousBest != null ? `previous ${event.previousBest} ${unit}` : 'No prior comparable best' })) },
    { title: 'Muscle exposure (direct vs indirect)', columns: ['Muscle', 'Credits', 'Context'], rows: muscleMap.tableRows.map((row) => ({ label: row.label, value: row.value, note: row.note })) },
  ];
  const summary = selectedMetricId === 'actual_reps'
    ? `${selectedLift}: ${currentBestObs ? observationDisplay(currentBestObs, 'actual_reps', { full: true }) : `no qualifying ${targetReps}-rep observed set`} · ${metricComparison.text}${bestE1rmObs ? ` · Estimated 1RM ${fmtE1rm(bestE1rmObs.estimateKg)} (separate estimate)` : ''}`
    : `${selectedLift}: ${metric.label} ${currentDisplay}${metricComparison.text ? ` · ${metricComparison.text}` : ''} · ${currentSets == null ? 'no eligible sets' : `${fmtNumber(currentSets)} working sets · ${fmtNumber(currentReps)} reps`}`;
  return {
    id: 'strength', label: 'Strength',
    headline: headlineValue,
    headlineLabel,
    summary,
    selectedExercise: selectedLift, exerciseOptions: liftOptions,
    strengthShape: shape,
    selectedMetric: selectedMetricId,
    metricOptions,
    selectedGoalId: selectedGoal?.id || null,
    goalOptions,
    goalProgress: selectedGoalProgress,
    observed,
    metrics, comparisons, details, charts: [primaryChart], chart: primaryChart,
    tables, muscleMap, repRows, prEvents, goalRows, setRecords,
    primaryKind: selectedMetricId,
    provenance: {
      volumeKg: currentVolumeRaw == null ? null : round2(toDisplayWeight(currentVolumeRaw)),
      workingSets: currentSets, reps: currentReps,
      previousVolumeKg: previousVolumeRaw == null ? null : round2(toDisplayWeight(previousVolumeRaw)),
      previousWorkingSets: previousSets, previousReps,
      primaryKind: selectedMetricId, primaryValue: currentRaw, previousPrimaryValue: previousRaw,
      canonicalUnit: 'kg', displayUnit: unit, targetReps,
      currentBest: currentBestObs ? observationDisplay(currentBestObs, selectedMetricId, { full: true }) : null,
      previousBest: previousBestObs ? observationDisplay(previousBestObs, selectedMetricId, { full: true }) : null,
      lifetimeBest: lifetimeBestObs ? observationDisplay(lifetimeBestObs, selectedMetricId, { full: true }) : null,
      latestObserved: latestPerformanceObs?.display || null,
      sessionCount: currentSessions.length, previousSessionCount: previousSessions.length,
    },
    insights: [
      metric.description,
      goalRows.length
        ? `${goalRows.filter((goal) => goal.achieved).length} of ${goalRows.length} goal(s) achieved; actual rep goals require observed working sets and estimated 1RM never completes an actual goal.`
        : 'No goal is set for this lift. Observed performance remains available as a metric.',
      currentSessions.length
        ? 'Volume, working sets and repetitions come from the same set accounting used by the logger and session recap; comparisons use canonical kilograms before display rounding.'
        : 'No eligible working sets for this lift in the period.',
    ].filter(Boolean),
    empty: currentSessions.length === 0 && selectedMetricId !== 'actual_reps',
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'analytics/exercise-detail.js · strength/pr-index.js · workout/exercise-history.js · workout/volume-accounting.js · set-utils.js · analytics/strength-volume-detail.js · analytics/calculations/volume-landmarks.js',
      calculation: `Selected metric: ${metric.label}. ${metric.description} Observed rep performance filters completed comparable working sets at ${targetReps}+ reps (warm-ups and partial sides excluded; structured sets use their primary piece; independent sides remain side-specific), compares canonical kilograms before display rounding, and never substitutes estimated 1RM for missing observed performance. Volume/working sets/reps come from canonical set accounting over the same setup/convention bucket. Estimated 1RM is the canonical raw Epley estimate (not a tested max). Muscle credits use catalogue classification and weekly strength-volume rows; >=1 credit is direct, <1 assisting.`,
      aggregate: metric.aggregate === 'sum'
        ? `Sum over the selected period for ${metric.label}; highlighted comparison uses the same metric.`
        : `Best observed value on the selected metric; previous period is the immediately preceding equal-length window; lifetime personal best is through ${throughISO} only.`,
      freshness: latestPerformanceObs?.date ? `Latest observed ${metric.label} ${fmtDate(latestPerformanceObs.date)}` : 'No qualifying observation through the selected cutoff',
      coverage: `${currentSessions.length} comparable session${currentSessions.length === 1 ? '' : 's'} in range · setup ${detail?.setupContext?.label || setup.label || 'default/legacy'} · cohort ${detail?.cohortLabel || 'not mixed'}`,
      limitations: [
        selectedMetricId === 'e1rm' ? 'Estimated 1RM is an estimate, not a tested maximum, and never satisfies an actual rep goal.' : 'Observed rep performance requires quantified working sets; estimated 1RM is shown only as a separate estimate.',
        'Mixed setup or calculation conventions are never merged into one comparison.',
        'Partial-side work, warm-ups and incomplete rows do not inflate observed performance, working volume or working sets.',
        'Sets above the minimum rep target are labelled as qualifying, with the actual observed repetition count shown.',
        'Muscle credits are heuristics, not measured stimulus or damage.',
      ],
      missing: [
        currentRaw == null ? (selectedMetricId === 'actual_reps' ? `No qualifying ${targetReps}-rep observed working set in range.` : `No ${metricLabelLower} evidence in range.`) : '',
        currentSets === 0 ? `No comparable ${selectedLift} working sets in range.` : '',
        prEvents.length === 0 ? 'No comparable estimated-1RM record events in this range (first-ever sets are baseline, not PRs).' : '',
        muscleMap.rows.length === 0 ? 'No muscle credits in range.' : '',
      ],
    }),
  };
}

function blockReviewSummaryForStrength(state, ctx) {
  let blockReview = null;
  try { blockReview = buildBlockReview(state, { todayISO: ctx.todayISO, weeks: 4, program: ctx.program }); } catch { blockReview = null; }
  if (!blockReview) return null;
  const recordedVolumeKg = blockReview.volumeKg ?? blockReview.recorded?.volumeKg ?? null;
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const displayVolume = recordedVolumeKg != null ? fromCanonicalWeight(recordedVolumeKg, unit) : null;
  return {
    label: `Completed block ${blockReview.startISO} – ${blockReview.endISO}`,
    value: displayVolume != null ? `${fmtVolumeValue(displayVolume)} ${unit}` : '—',
    note: `${blockReview.recorded?.sessions ?? blockReview.sessions ?? 0} sessions · ${blockReview.recorded?.workingSets ?? blockReview.workingSets ?? 0} sets${blockReview.volumeDeltaPct != null ? ` · ${blockReview.volumeDeltaPct > 0 ? '+' : ''}${blockReview.volumeDeltaPct}% vs prior block` : ''}${blockReview.nextWeekIsDeload ? ' · next week is deload' : ''}${blockReview.notEnoughComparable === true ? ' · not enough comparable workouts' : ''}`,
  };
}

function chartHasGaps(chart) {
  return !!chart && chart.points && chart.points.some((p) => p.value == null);
}

// ── 3. Load ──────────────────────────────────────────────────────────────────
function buildLoadArea(ctx) {
  const { state, index, range, previous, totals, prevTotals, buckets, todayISO, tz, baseline, brief, readinessSnapshot, hybridLoad } = ctx;
  const endForLoad = range.endISO;
  let canonicalEnd = { atl: 0, ctl: 0 };
  try { canonicalEnd = recomputeLoadMetrics(state, { throughDate: endForLoad, tz, index }); } catch { canonicalEnd = { atl: 0, ctl: 0 }; }
  const timeline = (() => {
    try { return dailyLoadBreakdownTimeline(state, { throughDate: endForLoad, tz, index }); } catch { return []; }
  })();
  const loadByDate = new Map(timeline.map((row) => [row.date, Number(row.total) || 0]));
  const firstDate = timeline.find((row) => (Number(row.total) || 0) > 0)?.date
    || timeline[0]?.date
    || range.startISO;
  const checkpoints = new Map();
  for (const bucket of buckets) checkpoints.set(bucket.endISO, bucket);
  const seriesByDate = new Map();
  let atl = 0; let ctl = 0;
  let cursor = firstDate;
  let guard = 0;
  while (cursor && cursor <= endForLoad && guard < 4000) {
    const load = loadByDate.get(cursor) || 0;
    atl = load * λ_ATL + atl * (1 - λ_ATL);
    ctl = load * λ_CTL + ctl * (1 - λ_CTL);
    seriesByDate.set(cursor, { atl, ctl, tsb: ctl - atl });
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }
  const endSnapshot = seriesByDate.get(endForLoad) || { atl: canonicalEnd.atl, ctl: canonicalEnd.ctl, tsb: canonicalEnd.ctl - canonicalEnd.atl };
  // Canonical owner snapshot for the previous period end; chart samples use
  // the same full-history timeline so changing range never resets load.
  let canonicalPreviousEnd = null;
  if (previous) {
    try { canonicalPreviousEnd = recomputeLoadMetrics(state, { throughDate: previous.endISO, tz, index }); } catch { canonicalPreviousEnd = null; }
  }
  const previousEndSnapshot = previous ? seriesByDate.get(previous.endISO) || null : null;
  const currentATL = Number(canonicalEnd.atl) || 0;
  const currentCTL = Number(canonicalEnd.ctl) || 0;
  const currentTSB = currentCTL - currentATL;
  const previousATL = canonicalPreviousEnd ? Number(canonicalPreviousEnd.atl) || 0 : 0;
  const previousCTL = canonicalPreviousEnd ? Number(canonicalPreviousEnd.ctl) || 0 : 0;
  const previousTSB = previousCTL - previousATL;
  const previousHasAccumulated = Boolean(previous) && (previousATL > 0 || previousCTL > 0);
  const form = formatFormTSB(currentCTL, currentATL);
  const hasAccumulated = (currentCTL > 0 || currentATL > 0);
  const loadDisplay = totals.loadDisplay;
  const prevLoadDisplay = prevTotals?.loadDisplay || null;
  const loadComparison = prevTotals ? compareKnownLoad(totals, prevTotals) : { hasPrevious: false, direction: 'none', text: 'No previous period to compare' };
  const timelinePoints = buckets.map((bucket) => {
    const sample = seriesByDate.get(bucket.endISO) || { atl: 0, ctl: 0, tsb: 0 };
    const bucketSessions = totals.sessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const known = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const ratedMissingDuration = bucketSessions.filter((session) => session.rpe != null && !(Number(session.durationSec) > 0)).length;
    const unrated = bucketSessions.filter((session) => session.rpe == null).length;
    const bucketLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const hasAny = bucketSessions.length > 0;
    const hasKnown = known.length > 0;
    const isFuture = bucket.startISO > todayISO;
    const missingText = isFuture
      ? 'Future period — no load recorded yet'
      : !hasAny
        ? 'No recorded sessions in this period'
        : !hasKnown
          ? (ratedMissingDuration ? 'Rated session duration unknown in this period — load not calculated' : 'No rated sessions in this period — load unknown')
          : '';
    const loadLine = !hasAny
      ? 'No sessions recorded in this period'
      : `${known.length} rated with duration${ratedMissingDuration ? ` · ${ratedMissingDuration} rated without duration` : ''}${unrated ? ` · ${unrated} unrated` : ''} · ${hasKnown ? `${fmtNumber(bucketLoad)} pts known` : 'load unknown'}`;
    const hasTimelineValue = !isFuture && (hasAccumulated || hasKnown);
    const pointMissingText = hasTimelineValue ? '' : missingText;
    const sessionValue = (session) => {
      if (session.rpe != null && Number(session.durationSec) > 0) return `${Math.round(session.load)} pts (RPE ${session.rpe} × ${Math.round(Number(session.durationSec) / 60)} min)`;
      if (!(Number(session.durationSec) > 0)) return 'Duration unknown · load not calculated';
      return 'Effort unknown · load not calculated';
    };
    return point(hasTimelineValue ? sample.atl : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: hasTimelineValue ? `${fmtDecimal(sample.atl, 1)} ATL` : '—',
      missingText: pointMissingText,
      value2: hasTimelineValue ? sample.ctl : null,
      display2: hasTimelineValue ? `${fmtDecimal(sample.ctl, 1)} CTL` : '—',
      value3: hasTimelineValue ? sample.tsb : null,
      display3: hasTimelineValue ? `${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} TSB` : '—',
      detail: {
        title: bucket.fullLabel,
        lines: [
          hasTimelineValue ? `ATL ${fmtDecimal(sample.atl, 1)} · CTL ${fmtDecimal(sample.ctl, 1)} · TSB ${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)}` : pointMissingText,
          loadLine,
          'Prior load history carries into each point; selecting a range does not reset accumulated load.',
        ],
        rows: bucketSessions.map((session) => ({
          label: `${session.title} · ${session.localDate}`,
          value: sessionValue(session),
        })),
        sessionIds: bucketSessions.map((session) => session.id),
      },
    });
  });
  const tsbPoints = buckets.map((bucket) => {
    const sample = seriesByDate.get(bucket.endISO) || { tsb: 0 };
    const isFuture = bucket.startISO > todayISO;
    const hasTsbValue = !isFuture && hasAccumulated;
    const missingText = isFuture
      ? 'Future period — no TSB yet'
      : totals.sessionCount > 0
        ? 'Not enough rated load with recorded duration for TSB in this period'
        : 'Not enough rated load history in this period';
    const pointMissingText = hasTsbValue ? '' : missingText;
    return point(hasTsbValue ? sample.tsb : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: hasTsbValue ? `${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} TSB` : '—',
      missingText: pointMissingText,
      value2: hasTsbValue ? (sample.ctl || 0) : null,
      display2: hasTsbValue ? `${fmtDecimal(sample.ctl || 0, 1)} CTL` : '—',
      detail: {
        title: bucket.fullLabel,
        lines: [hasTsbValue ? `TSB ${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} = CTL − ATL` : pointMissingText, 'Positive = acute below chronic baseline; descriptive training context, not an injury prediction.'],
        rows: [],
      },
    });
  });
  const previousTimelinePoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const sample = seriesByDate.get(bucket.endISO);
    const bucketSessions = (prevTotals?.sessions || []).filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const known = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const ratedMissingDuration = bucketSessions.filter((session) => session.rpe != null && !(Number(session.durationSec) > 0)).length;
    const unrated = bucketSessions.filter((session) => session.rpe == null).length;
    const authorized = Boolean(sample) && previousHasAccumulated;
    const missingText = authorized ? '' : 'No accumulated load history at this previous-period point';
    const loadLine = !bucketSessions.length
      ? 'No sessions recorded in previous period'
      : `${known.length} rated with duration${ratedMissingDuration ? ` · ${ratedMissingDuration} rated without duration` : ''}${unrated ? ` · ${unrated} unrated` : ''} · ${known.length ? `${fmtNumber(known.reduce((sum, session) => sum + (Number(session.load) || 0), 0))} pts known` : 'load unknown'}`;
    return previousPoint(authorized ? sample.atl : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: authorized ? `${fmtDecimal(sample.atl, 1)} ATL` : '—',
      missingText,
      value2: authorized ? sample.ctl : null, display2: authorized ? `${fmtDecimal(sample.ctl, 1)} CTL` : '—',
      value3: authorized ? sample.tsb : null, display3: authorized ? `${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} TSB` : '—',
      detail: {
        title: bucket.fullLabel,
        lines: [
          authorized ? `ATL ${fmtDecimal(sample.atl, 1)} · CTL ${fmtDecimal(sample.ctl, 1)} · TSB ${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)}` : missingText,
          loadLine,
          'Historical snapshot from the same accumulated load timeline — the selected range never resets load.',
        ],
        rows: bucketSessions.map((session) => ({
          label: `${session.title} · ${session.localDate}`,
          value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts (RPE ${session.rpe} × ${Math.round(Number(session.durationSec) / 60)} min)` : (!(Number(session.durationSec) > 0) ? 'Duration unknown · load not calculated' : 'Effort unknown · load not calculated'),
        })),
      },
    });
  }).filter(Boolean);
  const previousTsbPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const sample = seriesByDate.get(bucket.endISO);
    const authorized = Boolean(sample) && previousHasAccumulated;
    const missingText = authorized ? '' : 'No accumulated load history at this previous-period point';
    return previousPoint(authorized ? sample.tsb : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: authorized ? `${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} TSB` : '—',
      missingText,
      value2: authorized ? sample.ctl : null, display2: authorized ? `${fmtDecimal(sample.ctl, 1)} CTL` : '—',
      detail: { title: bucket.fullLabel, lines: [authorized ? `TSB ${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} = CTL − ATL` : missingText], rows: [] },
    });
  }).filter(Boolean);
  const loadAtlComparison = previous
    ? makePresenceComparison({
      currentValue: currentATL, previousValue: previousATL,
      currentPresent: hasAccumulated, previousPresent: previousHasAccumulated,
      hasPrevious: true, kind: 'snapshot', unit: 'load pts',
      noCurrentText: 'No rated load history in this period',
      noPreviousText: 'No rated load history in previous period',
      noBothText: 'No rated load history in either period',
    })
    : { hasPrevious: false, isComparable: false, direction: 'none', text: 'No previous period to compare', kind: 'snapshot' };
  const loadTsbComparison = previous
    ? makePresenceComparison({
      currentValue: currentTSB, previousValue: previousTSB,
      currentPresent: hasAccumulated, previousPresent: previousHasAccumulated,
      hasPrevious: true, kind: 'snapshot', unit: 'load pts',
      noCurrentText: 'No rated load history in this period',
      noPreviousText: 'No rated load history in previous period',
      noBothText: 'No rated load history in either period',
    })
    : { hasPrevious: false, isComparable: false, direction: 'none', text: 'No previous period to compare', kind: 'snapshot' };
  const loadOverlayEmptyHeadline = totals.sessionCount > 0
    ? 'No rated load with recorded duration in this range'
    : 'No rated load history in this range';
  const overlayChart = makeChart({
    id: 'load-overlay', title: 'ATL / CTL load', description: 'Acute (7-day) and chronic (28-day) training load from recorded sessions. Periods with no rated load history or recorded duration are missing observations, not zero load. The dashed line is the equal-length previous period; selecting a range never resets accumulated load.',
    points: timelinePoints, series: [
      { id: 'atl', label: 'ATL · 7-day load', unit: 'load pts', format: 'number', axis: 'primary', field: 'value' },
      { id: 'ctl', label: 'CTL · 28-day load', unit: 'load pts', format: 'number', axis: 'primary', field: 'value2' },
      { id: 'tsb', label: 'TSB · balance', unit: 'load pts', format: 'signed', axis: 'readout', field: 'value3' },
    ],
    unitLabel: 'load points', yLabel: 'Training load (points)', xLabel: 'Period',
    comparison: loadAtlComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousTimelinePoints } : null,
    emptyHeadline: loadOverlayEmptyHeadline,
  });
  const balanceChart = makeChart({
    id: 'load-form', title: 'Training balance (TSB)', description: 'Training stress balance (CTL − ATL) is shown separately as descriptive context, not a diagnosis. Missing rated load history or recorded duration is never shown as a zero score. Dashed line is the equal-length previous period.',
    points: tsbPoints, series: [{ id: 'tsb', label: 'TSB · balance', unit: 'load pts', format: 'signed', axis: 'primary', field: 'value' }],
    unitLabel: 'load points', yLabel: 'TSB (CTL − ATL)', xLabel: 'Period',
    comparison: loadTsbComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousTsbPoints } : null,
    emptyHeadline: totals.sessionCount > 0
      ? 'Not enough rated load with recorded duration for TSB in this range'
      : 'Not enough rated load history for TSB in this range',
  });
  const loadSessions = totals.sessions.slice().sort((a, b) => String(b.localDate).localeCompare(String(a.localDate)) || (Number(b.startTs) || 0) - (Number(a.startTs) || 0));
  const contributionRows = loadSessions.slice(0, 16).map((session) => ({
    label: session.title,
    value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts`
      : !(Number(session.durationSec) > 0) ? 'Duration unknown' : 'Unknown effort',
    note: `${fmtDate(session.localDate)} · ${Number(session.durationSec) > 0 ? `${Math.round(Number(session.durationSec) / 60)} min` : 'Duration unknown'}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'} · ${session.category}`,
  }));
  const baselineLabel = baseline?.sufficient ? 'Baseline established' : (baseline?.label || 'Building baseline');
  const recoveryLatest = brief?.latestDate || null;
  const metrics = [
    { label: 'ATL · 7-day load', value: hasAccumulated ? fmtDecimal(currentATL, 1) : 'Not enough history', note: 'Acute training load through range end' },
    { label: 'CTL · 28-day load', value: hasAccumulated ? fmtDecimal(currentCTL, 1) : 'Not enough history', note: 'Chronic training load through range end' },
    { label: 'TSB · CTL − ATL', value: hasAccumulated ? form.value : 'Not enough history', note: hasAccumulated ? form.sub : 'Rated load history needed; zero is not shown as a confident form score' },
    { label: 'Known load · selected range', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
    { label: 'Load baseline', value: baselineLabel, note: baseline?.message || 'Dated load evidence gate' },
    { label: 'Recovery context', value: brief?.hasScore && brief.score != null ? `${brief.score}/100` : (brief?.baselineBuilding ? 'Baseline building' : 'No score'), note: `${brief?.confidence || 'none'} confidence${recoveryLatest ? ` · latest health ${recoveryLatest}` : ''}`, separate: true },
  ];
  const comparisons = [
    { label: 'TSB vs previous period', ...balanceChart.comparison },
    { label: 'ATL vs previous period', ...overlayChart.comparison },
    { label: 'Known load vs previous period', ...loadComparison },
    ...Object.entries(hybridLoad?.summary?.tolerance || {}).map(([key, entry]) => ({
      label: `Rolling 7-day tolerance · ${entry.label || key}`,
      text: entry.text || (entry.ratio != null ? `${entry.ratio.toFixed(2)}× usual` : 'Building baseline'),
      direction: entry.ratio == null ? 'none' : entry.ratio >= 1 ? 'up' : 'down',
      isComparable: entry.ratio != null,
    })),
  ];
  return {
    id: 'load', label: 'Load',
    headline: hasAccumulated ? `${form.value} TSB` : 'No rated load history',
    headlineLabel: hasAccumulated ? `ATL ${fmtDecimal(currentATL, 1)} · CTL ${fmtDecimal(currentCTL, 1)} · through ${range.endISO}` : 'Not enough rated load history in this range',
    summary: hasAccumulated
      ? `ATL ${fmtDecimal(currentATL, 1)} · CTL ${fmtDecimal(currentCTL, 1)} · TSB ${form.value} · selected range ${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''} (${loadDisplay.coverageText})`
      : `No rated load history in this range · selected range ${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''} (${loadDisplay.coverageText}) · TSB not computed`,
    metrics, comparisons, details: contributionRows,
    charts: [balanceChart, overlayChart], chart: balanceChart,
    tables: [
      { title: 'Session load contributions', rows: contributionRows, empty: 'No sessions recorded in this range.' },
      { title: 'Load timeline table', rows: timelinePoints.map((p) => ({ label: p.fullLabel, value: p.value == null ? (p.missingText || 'Not recorded') : p.display, note: `CTL ${p.display2 || '—'} · TSB ${p.display3 || '—'}` })) },
    ],
    contributionRows,
    chartVerification: {
      canonicalEnd: { atl: round2(currentATL), ctl: round2(currentCTL) },
      seriesEnd: { atl: round2(endSnapshot.atl), ctl: round2(endSnapshot.ctl) },
      previousCanonicalEnd: previous ? { atl: round2(previousATL), ctl: round2(previousCTL), tsb: round2(previousTSB) } : null,
      previousSeriesEnd: previous ? { atl: previousEndSnapshot ? round2(previousEndSnapshot.atl) : null, ctl: previousEndSnapshot ? round2(previousEndSnapshot.ctl) : null } : null,
    },
    insights: [
      loadDisplay.state === 'unknown' ? 'Selected range has no rated load; totals stay unknown, never zero.' : loadDisplay.coverageText,
      hasAccumulated ? 'ATL, CTL and TSB are calculated from full recorded history through the range end; changing the selected range does not reset accumulated load.' : 'Not enough rated load history for training-load context yet.',
      'Tolerance context uses the rolling 7-day window including today (separate from the selected historical range).',
      'Recovery context is shown for today; it is descriptive and not causal.',
    ],
    empty: totals.sessionCount === 0 && !hasAccumulated,
    emptyHeadline: loadOverlayEmptyHeadline,
    emptyNote: totals.sessionCount > 0
      ? 'Recorded sessions exist, but no rated session has a recorded duration; load and TSB stay unknown.'
      : 'Try another range. Unrated sessions or missing duration remain unknown load rather than zero.',
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'brain/load_models.js · metrics/training-load.js · metrics/hybrid-load.js · metrics/metrics-load.js · analytics/readiness.js · activities/accounting.js',
      calculation: 'ATL (7-day acute) and CTL (28-day chronic) use the canonical load owner constants and recomputeLoadMetrics over the daily session-RPE timeline through range end; TSB = CTL − ATL. Current and equal-length previous-period chart points iterate the same full dated timeline from first recorded load, so a selected range never resets history. Known load is summed only where RPE and duration exist.',
      aggregate: 'Period-end snapshot for ATL/CTL/TSB; sum for known load; coverage from canonical sessions.',
      freshness: totals.sessions[0]?.localDate ? `Latest session in selected range ${totals.sessions[0].localDate}` : 'No session in range',
      coverage: loadDisplay.coverageText,
      limitations: [
        'Session RPE load requires RPE and duration; unrated sessions keep effort unknown and never count as zero load.',
        'Unrated days contribute no load to the training-load timeline, so read ATL/CTL with coverage.',
        'ATL/CTL/TSB are descriptive training context, not injury prediction or medical advice.',
        'Recovery context is today’s snapshot and is not causal with historical load.',
      ],
      missing: [
        loadDisplay.state === 'unknown' ? 'No rated session in range — selected load is unknown.' : '',
        !hasAccumulated ? 'No rated load history for this period.' : '',
      ],
    }),
  };
}

// ── 4. Conditioning / F45 ───────────────────────────────────────────────────
function buildConditioningArea(ctx) {
  const { totals, prevTotals, previous, buckets, todayISO } = ctx;
  const all = totals.sessions.filter((session) => session.category === 'conditioning');
  const isFunctional = (session) => session.activityType === 'functional' || /f45/i.test(String(session.title || ''));
  const functional = all.filter(isFunctional);
  const other = all.filter((session) => !isFunctional(session));
  const allFacts = durationFacts(all);
  const otherFacts = durationFacts(other);
  const hasKnownDuration = allFacts.known > 0;
  const prevAll = prevTotals?.sessions?.filter((session) => session.category === 'conditioning') || [];
  const minutes = round1(all.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
  const prevMinutes = round1(prevAll.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
  const known = all.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
  const knownLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
  const loadDisplay = loadDisplaySummary({
    knownLoad, sessionCount: all.length, loadKnownSessions: known.length,
    ratedSessions: all.filter((session) => session.rpe != null).length,
    unratedSessions: all.filter((session) => session.rpe == null).length,
  });
  const prevKnown = prevAll.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
  const prevLoad = prevKnown.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
  const focusCounts = {};
  for (const session of all) {
    const label = session.activitySubtype ? activitySubtypeLabel(session.activitySubtype) : (isFunctional(session) ? 'Functional class' : activityTypeLabel(session.activityType));
    focusCounts[label] = (focusCounts[label] || 0) + 1;
  }
  const rpes = all.map((session) => Number(session.rpe)).filter((value) => Number.isFinite(value) && value > 0);
  const avgRpe = mean(rpes);
  const hrSessions = all.filter((session) => session.physiology && (session.physiology.avgHR != null || session.physiology.maxHR != null));
  const avgHR = hrSessions.length ? mean(hrSessions.map((session) => session.physiology.avgHR).filter((v) => v != null)) : null;
  const maxHR = maxFinite(hrSessions.map((session) => session.physiology.maxHR));
  const zoneSessions = all.filter((session) => session.physiology?.highIntensityMin != null);
  const zoneMinutes = zoneSessions.length ? round1(zoneSessions.reduce((sum, session) => sum + Number(session.physiology.highIntensityMin), 0)) : null;
  const providerLoad = all.map((session) => session.physiology?.trainingLoad).filter((v) => v != null);
  const sessionsPerWeek = rangeWeeks(ctx.range) ? all.length / rangeWeeks(ctx.range) : null;

  const points = buckets.map((bucket) => {
    const bucketSessions = all.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const bucketFacts = durationFacts(bucketSessions);
    const bucketMinutes = bucketSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const bucketKnown = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const bucketUnrated = bucketSessions.filter((session) => session.rpe == null).length;
    const bucketRatedMissingDuration = bucketSessions.filter((session) => session.rpe != null && !(Number(session.durationSec) > 0)).length;
    const bucketLoad = bucketKnown.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const isFuture = bucket.startISO > todayISO;
    const hasBucketClasses = bucketFacts.total > 0;
    const hasBucketDuration = bucketFacts.known > 0;
    const missingText = isFuture ? 'Future period — no classes yet'
      : !hasBucketClasses ? 'No conditioning classes recorded in this period'
        : !hasBucketDuration ? `Duration unknown for ${bucketFacts.total} recorded class${bucketFacts.total === 1 ? '' : 'es'}` : '';
    const loadDetail = !hasBucketClasses
      ? 'No recorded load in this period'
      : `${bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known across ${bucketKnown.length} rated with duration` : 'Load unknown — not calculated'}${bucketRatedMissingDuration ? ` · ${bucketRatedMissingDuration} rated without duration` : ''}${bucketUnrated ? ` · ${bucketUnrated} unrated` : ''}`;
    return point(isFuture || !hasBucketClasses || !hasBucketDuration ? null : round1(bucketMinutes), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture || !hasBucketClasses ? '—' : !hasBucketDuration ? 'Duration unknown' : formatDurationMinutes(bucketMinutes),
      missingText,
      value2: bucketKnown.length ? round1(bucketLoad) : null,
      display2: !hasBucketClasses ? '—' : bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known${bucketRatedMissingDuration ? ` · ${bucketRatedMissingDuration} missing duration` : ''}${bucketUnrated ? ` · ${bucketUnrated} unrated` : ''}` : 'Load unknown (effort or duration missing)',
      value3: hasBucketClasses ? bucketSessions.length : null, display3: hasBucketClasses ? `${bucketSessions.length} class${bucketSessions.length === 1 ? '' : 'es'}` : '—',
      detail: {
        title: bucket.fullLabel,
        lines: [
          isFuture ? 'Future period — no classes yet'
            : !hasBucketClasses ? 'No conditioning classes recorded in this period'
              : !hasBucketDuration ? `Duration unknown for ${bucketFacts.total} recorded class${bucketFacts.total === 1 ? '' : 'es'} — no training time claimed`
                : `${bucketFacts.total} conditioning class${bucketFacts.total === 1 ? '' : 'es'} · ${formatDurationMinutes(bucketMinutes)}${bucketFacts.unknown ? ` · ${bucketFacts.unknown} duration unknown` : ''}`,
          loadDetail,
          bucketSessions.some((session) => session.physiology?.highIntensityMin != null)
            ? `HR-zone minutes ${round1(bucketSessions.reduce((sum, session) => sum + Number(session.physiology?.highIntensityMin || 0), 0))} min`
            : 'HR-zone minutes not recorded',
        ],
        rows: bucketSessions.map((session) => ({
          label: `${session.title} · ${fmtDate(session.localDate)}`,
          value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts` : 'Unknown effort',
          note: `${Number(session.durationSec) > 0 ? `${Math.round(Number(session.durationSec) / 60)} min` : 'Duration unknown'}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}${session.activitySubtype ? ` · ${activitySubtypeLabel(session.activitySubtype)}` : ''}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}`,
        })),
        sessionIds: bucketSessions.map((session) => session.id),
      },
    });
  });
  const previousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const bucketSessions = prevAll.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const bucketFacts = durationFacts(bucketSessions);
    const bucketMinutes = bucketSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const bucketKnown = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const bucketUnrated = bucketSessions.filter((session) => session.rpe == null).length;
    const bucketRatedMissingDuration = bucketSessions.filter((session) => session.rpe != null && !(Number(session.durationSec) > 0)).length;
    const bucketLoad = bucketKnown.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const hasPreviousClasses = bucketFacts.total > 0;
    const hasPreviousDuration = bucketFacts.known > 0;
    return previousPoint(hasPreviousClasses && hasPreviousDuration ? round1(bucketMinutes) : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: !hasPreviousClasses ? '—' : !hasPreviousDuration ? 'Duration unknown' : formatDurationMinutes(bucketMinutes),
      missingText: !hasPreviousClasses ? 'No conditioning classes recorded in previous period' : !hasPreviousDuration ? 'Duration unknown in previous period' : '',
      value2: bucketKnown.length ? round1(bucketLoad) : null,
      display2: !hasPreviousClasses ? '—' : bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known${bucketRatedMissingDuration ? ` · ${bucketRatedMissingDuration} missing duration` : ''}${bucketUnrated ? ` · ${bucketUnrated} unrated` : ''}` : 'Load unknown (effort or duration missing)',
      value3: hasPreviousClasses ? bucketSessions.length : null,
      display3: hasPreviousClasses ? `${bucketSessions.length} class${bucketSessions.length === 1 ? '' : 'es'}` : '—',
      sessionIds: bucketSessions.map((session) => session.id),
    });
  }).filter(Boolean);
  const conditioningComparison = makeDurationComparison({
    currentMinutes: minutes, previousMinutes: prevAll.length ? prevMinutes : null,
    currentSessions: all, previousSessions: prevAll, hasPrevious: !!previous, unit: 'minutes', subject: 'conditioning classes',
  });
  const conditioningEmptyHeadline = !allFacts.total
    ? 'No conditioning or F45 classes recorded in this range'
    : !hasKnownDuration
      ? 'Recorded conditioning classes have no duration — conditioning time is unknown'
      : 'No conditioning or F45 classes recorded in this range';
  const chart = makeChart({
    id: 'conditioning-time', title: 'Conditioning time', description: 'Conditioning and F45 duration by period; known load and class counts stay separate. Periods with no classes or no recorded duration are gaps, never zero minutes. Dashed line is the equal-length previous period.',
    points, series: [
      { id: 'minutes', label: 'Conditioning time', unit: 'minutes', format: 'minutes', axis: 'primary', field: 'value' },
      { id: 'load', label: 'Known load', unit: 'pts', format: 'number', axis: 'readout', field: 'value2' },
      { id: 'classes', label: 'Classes', unit: 'count', format: 'number', axis: 'readout', field: 'value3' },
    ],
    unitLabel: 'minutes', yLabel: 'Conditioning minutes', xLabel: 'Period',
    comparison: conditioningComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousPoints } : null,
    emptyHeadline: conditioningEmptyHeadline,
  });
  const contributionRows = all.slice().sort((a, b) => String(b.localDate).localeCompare(String(a.localDate))).map((session) => {
    const durationKnown = Number(session.durationSec) > 0;
    return {
      label: session.title,
      value: session.rpe != null && durationKnown ? `${Math.round(session.load)} pts` : (!durationKnown ? 'Duration unknown' : 'Unknown effort'),
      note: `${fmtDate(session.localDate)} · ${durationKnown ? `${Math.round(Number(session.durationSec) / 60)} min` : 'Duration unknown'} · ${session.activitySubtype ? activitySubtypeLabel(session.activitySubtype) : 'focus not recorded'}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}${session.physiology?.highIntensityMin != null ? ` · ${round1(session.physiology.highIntensityMin)} min zones 4–5` : ''}`,
    };
  });
  const metrics = [
    { label: 'F45 / functional classes', value: fmtNumber(functional.length), note: functional.length ? functional.map((session) => session.activitySubtype ? activitySubtypeLabel(session.activitySubtype) : 'focus not recorded').join(' · ') : 'No functional classes recorded in range' },
    { label: 'Other conditioning', value: fmtNumber(other.length), note: !other.length ? 'No other conditioning recorded in range' : otherFacts.known ? `${formatDurationMinutes(other.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0))} · kept separate from F45` : 'Duration not recorded · kept separate from F45' },
    { label: 'Total conditioning time', value: !allFacts.total ? 'No classes' : !hasKnownDuration ? 'Duration unknown' : formatDurationMinutes(minutes), note: !allFacts.total ? 'No conditioning sessions recorded' : `${all.length} session${all.length === 1 ? '' : 's'}${allFacts.unknown ? ` · ${allFacts.unknown} duration unknown` : ''}${sessionsPerWeek != null && hasKnownDuration ? ` · ${fmtDecimal(sessionsPerWeek, 2)} / week` : ''}` },
    { label: 'Focus mix', value: Object.keys(focusCounts).length ? Object.entries(focusCounts).map(([label, count]) => `${count} ${label}`).join(' · ') : '—', note: 'Class subtype/focus where recorded; never inferred from HR' },
    { label: 'Session RPE', value: avgRpe != null ? `${fmtDecimal(avgRpe, 1)} / 10` : 'Not recorded', note: !all.length ? 'No sessions recorded in range' : `${rpes.length} rated of ${all.length} sessions` },
    { label: 'Known load', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
    { label: 'Heart rate', value: avgHR != null ? `${Math.round(avgHR)} avg${maxHR != null ? ` · ${Math.round(maxHR)} max` : ''} bpm` : 'Not recorded', note: hrSessions.length ? `${hrSessions.length} session${hrSessions.length === 1 ? '' : 's'} with HR` : 'No recording supplied HR' },
    { label: 'Measured zone minutes (4–5)', value: zoneMinutes != null ? `${zoneMinutes} min` : 'Not available', note: zoneSessions.length ? `${zoneSessions.length} session${zoneSessions.length === 1 ? '' : 's'} with HR zones` : 'No recording supplied zone data — unavailable, not zero' },
    { label: 'Provider training load', value: providerLoad.length ? fmtNumber(providerLoad.reduce((sum, value) => sum + Number(value), 0)) : 'Not supplied', note: 'Provider units, never merged into session RPE load' },
  ];
  const conditioningSummary = !allFacts.total
    ? 'No conditioning or F45 classes recorded in this range — no training time or load to total.'
    : !hasKnownDuration
      ? `${all.length} recorded conditioning class${all.length === 1 ? '' : 'es'} · duration not recorded · ${loadDisplay.coverageText} · zone minutes ${zoneMinutes != null ? `${zoneMinutes} min` : 'not recorded'}`
      : `${all.length} class${all.length === 1 ? '' : 'es'} · ${formatDurationMinutes(minutes)}${allFacts.unknown ? ` (${allFacts.unknown} duration unknown)` : ''} · ${loadDisplay.coverageText} · zone minutes ${zoneMinutes != null ? `${zoneMinutes} min` : 'not recorded'}`;
  return {
    id: 'conditioning', label: 'F45 & Conditioning',
    headline: !allFacts.total ? 'No recorded classes' : !hasKnownDuration ? 'Duration unknown' : formatDurationMinutes(minutes),
    headlineLabel: !allFacts.total
      ? `${rangeLabel(ctx)} · no conditioning sessions recorded`
      : `${rangeLabel(ctx)} · ${functional.length} F45/functional · ${other.length} other${allFacts.unknown ? ` · ${allFacts.unknown} duration unknown` : ''}`,
    summary: conditioningSummary,
    metrics,
    comparisons: [
      { label: 'Conditioning time vs previous period', ...conditioningComparison },
      { label: 'Class count vs previous period', ...makePresenceComparison({
        currentValue: all.length, previousValue: prevAll.length, currentPresent: all.length > 0, previousPresent: prevAll.length > 0,
        hasPrevious: !!previous, kind: 'sum',
        noCurrentText: 'No conditioning classes recorded in this period',
        noPreviousText: 'No conditioning classes recorded in previous period',
        noBothText: 'No conditioning classes recorded in either period',
      }) },
      { label: 'Known load vs previous period', ...(prevAll.length ? makeComparison(knownLoad, prevLoad, { kind: 'sum', unit: 'pts' }) : { label: 'Known load vs previous period', text: previous ? (all.length ? 'No rated load in previous period' : 'No rated load in either period') : 'No previous period to compare', direction: 'none', isComparable: false }) },
    ],
    details: contributionRows,
    charts: [chart], chart,
    tables: [{ title: 'Individual conditioning contributions', rows: contributionRows, empty: 'No conditioning classes recorded in this range.' }],
    contributionRows, focusCounts,
    insights: [
      'F45/functional and other conditioning are summed separately; class focus is never inferred from heart rate.',
      zoneMinutes != null ? 'Measured zone minutes come only from sessions with recorded HR zones.' : 'No conditioning session recorded HR zones; zone minutes are unavailable, not zero.',
      loadDisplay.hasKnownLoad ? loadDisplay.coverageText : (all.length ? 'No rated conditioning sessions; effort stays unknown.' : 'No conditioning sessions recorded in this range.'),
    ],
    empty: all.length === 0,
    emptyHeadline: conditioningEmptyHeadline,
    emptyNote: allFacts.total
      ? 'Recorded conditioning classes exist, but duration was not recorded; conditioning time stays unknown.'
      : 'Try another range. Conditioning time is not shown as zero when no class was recorded.',
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'activities/accounting.js · metrics/hybrid-load.js · activities/classification.js',
      calculation: 'Conditioning class counts and duration are read from canonical accounting sessions in category conditioning and split by canonical activity type/subtype. Session RPE is averaged only over rated sessions; known load is RPE × minutes where both exist; HR/zone minutes/provider load only from attached recording physiology.',
      aggregate: 'Sum for time/load/classes; mean for session RPE; max/average for recorded HR; provider load kept separate.',
      freshness: all.map((session) => session.localDate).sort().pop() ? `Latest conditioning session in range ${all.map((session) => session.localDate).sort().pop()}` : 'No conditioning in range',
      coverage: `${all.length} sessions · ${loadDisplay.coverageText} · ${zoneSessions.length}/${all.length} with HR zones`,
      limitations: ['Conditioning/F45 contributes duration and session RPE only; no strength sets or running distance are fabricated.', 'Unrated effort remains unknown and never zero.', 'HR-zone minutes unavailable without recording zones.'],
      missing: [
        all.length === 0 ? 'No conditioning or F45 sessions in range.' : '',
        all.length > 0 && zoneMinutes == null ? 'No conditioning recording supplied zone minutes.' : '',
        all.length > 0 && hrSessions.length === 0 ? 'No conditioning recording supplied heart rate.' : '',
      ],
    }),
  };
}

function rangeWeeks(range) {
  return range?.days ? range.days / 7 : null;
}
function rangeLabel(ctx) {
  return ctx.range.label || ctx.range.spanLabel || 'selected range';
}

// ── 5. Running ───────────────────────────────────────────────────────────────
function buildRunningArea(ctx) {
  const { state, range, previous, buckets, todayISO, tz, totals, prevTotals } = ctx;
  const history = collectRunningHistory(state, { today: todayISO, tz });
  const records = history.records || [];
  const inRange = (record, r) => inDateRange(record.date, r.startISO, r.endISO);
  const currentRecords = records.filter((record) => inRange(record, range));
  const previousRecords = previous ? records.filter((record) => inRange(record, previous)) : [];
  const runs = currentRecords.filter((record) => record.type !== 'walk');
  const walks = currentRecords.filter((record) => record.type === 'walk');
  const prevRuns = previousRecords.filter((record) => record.type !== 'walk');
  const hasRuns = runs.length > 0;
  const runDurationUnknown = runs.filter((run) => !(Number(run.durationSec) > 0)).length;
  const hasRunDuration = runs.some((run) => Number(run.durationSec) > 0);
  const endurance = buildEnduranceModel(state, { range, previous });
  const prevEndurance = previous ? buildEnduranceModel(state, { range: previous }) : null;
  const rangeHistory = { ...history, records: currentRecords };
  const bestEfforts = buildBestEfforts(state, { todayISO, history: rangeHistory });
  const paceRecords = runs.filter((record) => record.paceEligible && record.distanceKm > 0);
  const avgPace = weightedMean(paceRecords.map((r) => r.paceSecPerKm), paceRecords.map((r) => r.distanceKm));
  const prevPaceRecords = prevRuns.filter((record) => record.paceEligible && record.distanceKm > 0);
  const prevPace = weightedMean(prevPaceRecords.map((r) => r.paceSecPerKm), prevPaceRecords.map((r) => r.distanceKm));
  const hrRuns = runs.filter((record) => record.averageHeartRate != null);
  const cadenceRuns = runs.filter((record) => record.cadence > 0);
  const avgHeart = hrRuns.length ? weightedMean(hrRuns.map((r) => r.averageHeartRate), hrRuns.map((r) => r.durationSec)) : null;
  const maxHeart = maxFinite(hrRuns.map((r) => r.maximumHeartRate));
  const cadence = cadenceRuns.length ? weightedMean(cadenceRuns.map((r) => r.cadence), cadenceRuns.map((r) => r.durationSec)) : null;
  const efficiencyRuns = runs.filter((r) => r.paceEligible && r.distanceKm > 0 && r.averageHeartRate > 0);
  const efficiency = efficiencyRuns.length
    ? weightedMean(efficiencyRuns.map((r) => r.paceSecPerKm / r.averageHeartRate), efficiencyRuns.map((r) => r.distanceKm))
    : null;
  const metrics = [
    { label: 'Run distance', value: hasRuns ? formatDistanceKm(endurance.runKm, ctx.state.settings?.distanceUnit === 'mi' ? 'mi' : 'km') : 'No runs', note: `${runs.length} run${runs.length === 1 ? '' : 's'} · walks separate` },
    { label: 'Run duration', value: !hasRuns ? 'No runs' : !hasRunDuration ? 'Duration unknown' : formatDurationMinutes(endurance.runTimeSec / 60), note: !hasRuns ? 'No runs recorded in range' : `${runs.length} run${runs.length === 1 ? '' : 's'}${runDurationUnknown ? ` · ${runDurationUnknown} duration unknown` : ''}` },
    { label: 'Average pace', value: formatPace(avgPace) || 'Not eligible', note: 'Distance-weighted across pace-eligible runs; walks excluded' },
    { label: 'Longest run', value: !hasRuns ? 'No runs' : endurance.longestRunKm > 0 ? formatDistanceKm(endurance.longestRunKm, ctx.state.settings?.distanceUnit === 'mi' ? 'mi' : 'km') : 'Not recorded', note: !hasRuns ? 'No runs recorded in range' : 'Longest single run by recorded distance' },
    { label: 'Average / max HR', value: avgHeart != null ? `${Math.round(avgHeart)} avg${maxHeart != null ? ` · ${Math.round(maxHeart)} max` : ''} bpm` : 'Not recorded', note: `${hrRuns.length} run${hrRuns.length === 1 ? '' : 's'} with HR` },
    { label: 'Cadence', value: cadence != null ? `${Math.round(cadence)} spm` : 'Not recorded', note: 'Duration-weighted average from recorded cadence' },
    { label: 'Efficiency', value: efficiency != null ? `${fmtDecimal(efficiency, 2)} s/km per bpm` : 'Not enough HR+pace', note: 'Pace ÷ average HR (lower is better); descriptive, not causal' },
    { label: 'Walks (separate)', value: `${walks.length} · ${formatDistanceKm(endurance.walkKm, 'km')}`, note: 'Never included in run distance, pace or best efforts' },
  ];
  const bestRows = (bestEfforts.targets || []).map((target) => ({
    label: target.label,
    value: target.best ? target.timeLabel : '—',
    note: target.best ? `${fmtDate(target.best.date)} · ${formatEffortPace(target.best.seconds, target.km)}` : 'No recorded splits in range',
  }));
  const runRows = runs.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).map((run) => ({
    label: `${run.title || 'Run'} · ${fmtDate(run.date)}`,
    value: `${formatDistanceKm(run.distanceKm, 'km')}${run.paceEligible && run.paceSecPerKm ? ` · ${formatPace(run.paceSecPerKm)}` : ''}`,
    note: `${Number(run.durationSec) > 0 ? formatDurationMinutes(run.durationSec / 60) : 'Duration unknown'}${run.averageHeartRate != null ? ` · ${Math.round(run.averageHeartRate)} bpm avg` : ''}${run.cadence > 0 ? ` · ${Math.round(run.cadence)} spm` : ''}${run.sourceLabel ? ` · ${run.sourceLabel}` : ''}${run.rpe != null ? ` · RPE ${run.rpe}` : ' · unrated'}`,
    splits: (run.splits || []).map((split, index) => ({ label: `Lap ${split.lap ?? index + 1}`, value: split.time != null ? formatEffortTime(split.time) : '—', note: `${split.dist != null ? `${(Number(split.dist) / 1000).toFixed(2)} km` : ''}${split.avgHR != null ? ` · ${split.avgHR} bpm` : ''}` })),
    activityId: run.activityId,
  }));
  const otherSportsMap = new Map();
  for (const session of totals.sessions) {
    if (session.category === 'running') continue;
    const key = session.activityType || session.category;
    if (!['walking', 'endurance', 'mindBody', 'conditioning', 'motorised'].includes(session.category)) continue;
    if (!otherSportsMap.has(key)) {
      otherSportsMap.set(key, {
        id: key, label: activityTypeLabel(key), category: session.category, sessions: 0, knownDurationSessions: 0, durationUnknown: 0, minutes: 0, distanceM: 0, rated: 0, loadKnown: 0,
      });
    }
    const target = otherSportsMap.get(key);
    target.sessions += 1;
    if (Number(session.durationSec) > 0) target.knownDurationSessions += 1;
    else target.durationUnknown += 1;
    target.minutes += (Number(session.durationSec) || 0) / 60;
    target.distanceM += session.distanceM != null ? Number(session.distanceM) : 0;
    if (session.rpe != null) target.rated += 1;
    if (session.rpe != null && Number(session.durationSec) > 0) target.loadKnown += Number(session.load) || 0;
  }
  const otherSports = [...otherSportsMap.values()].map((sport) => ({
    ...sport, minutes: round1(sport.minutes), distanceM: sport.distanceM > 0 ? sport.distanceM : null,
    unitNote: sport.category === 'motorised' ? 'Motorised recorded distance stays separate from human-powered totals' : (sport.category === 'conditioning' ? 'Duration and session RPE only; no distance/pace fabricated' : ''),
  })).sort((a, b) => b.minutes - a.minutes);

  const points = buckets.map((bucket) => {
    const bucketRuns = runs.filter((run) => run.date >= bucket.startISO && run.date <= bucket.endISO);
    const bucketPaceRuns = bucketRuns.filter((run) => run.paceEligible && run.distanceKm > 0);
    const km = bucketRuns.reduce((sum, run) => sum + run.distanceKm, 0);
    const pace = weightedMean(bucketPaceRuns.map((r) => r.paceSecPerKm), bucketPaceRuns.map((r) => r.distanceKm));
    const isFuture = bucket.startISO > todayISO;
    return point(isFuture || !bucketRuns.length ? null : round1(km), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture || !bucketRuns.length ? '—' : formatDistanceKm(km, 'km'),
      missingText: isFuture ? 'Future period — no runs yet' : bucketRuns.length ? '' : 'No runs recorded in this period',
      value2: pace != null ? round1(pace) : null,
      display2: pace != null ? formatPace(pace) : '—',
      value3: bucketRuns.length ? bucketRuns.length : null, display3: bucketRuns.length ? `${bucketRuns.length} run${bucketRuns.length === 1 ? '' : 's'}` : '—',
      detail: {
        title: bucket.fullLabel,
        lines: [
          bucketRuns.length ? `${bucketRuns.length} run${bucketRuns.length === 1 ? '' : 's'} · ${formatDistanceKm(km, 'km')}${pace ? ` · ${formatPace(pace)}` : ''}` : 'No runs recorded in this period',
          'Walk sessions are never included in run distance, pace or best efforts.',
        ],
        rows: bucketRuns.map((run) => ({
          label: `${run.title || 'Run'} · ${fmtDate(run.date)}`,
          value: `${formatDistanceKm(run.distanceKm, 'km')}${run.paceSecPerKm ? ` · ${formatPace(run.paceSecPerKm)}` : ''}`,
          note: `${run.durationSec > 0 ? formatDurationMinutes(run.durationSec / 60) : 'Duration unknown'}${run.averageHeartRate != null ? ` · ${Math.round(run.averageHeartRate)} bpm` : ''}${run.splits?.length ? ` · ${run.splits.length} splits` : ' · no splits'}`,
        })),
        runSplits: bucketRuns.map((run) => ({ id: run.activityId, title: `${run.title || 'Run'} · ${fmtDate(run.date)}`, splits: (run.splits || []).map((split, index) => ({ lap: split.lap ?? index + 1, distM: split.dist, time: split.time, avgHR: split.avgHR })) })),
        sessionIds: bucketRuns.map((run) => run.activityId),
      },
    });
  });
  const previousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const bucketRuns = prevRuns.filter((run) => run.date >= bucket.startISO && run.date <= bucket.endISO);
    const bucketPaceRuns = bucketRuns.filter((run) => run.paceEligible && run.distanceKm > 0);
    const km = bucketRuns.reduce((sum, run) => sum + run.distanceKm, 0);
    const pace = weightedMean(bucketPaceRuns.map((r) => r.paceSecPerKm), bucketPaceRuns.map((r) => r.distanceKm));
    return previousPoint(bucketRuns.length ? round1(km) : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: bucketRuns.length ? formatDistanceKm(km, 'km') : '—',
      missingText: bucketRuns.length ? '' : 'No runs recorded in previous period',
      value2: pace != null ? round1(pace) : null,
      display2: pace != null ? formatPace(pace) : '—',
      value3: bucketRuns.length ? bucketRuns.length : null,
      display3: bucketRuns.length ? `${bucketRuns.length} run${bucketRuns.length === 1 ? '' : 's'}` : '—',
      sessionIds: bucketRuns.map((run) => run.activityId),
    });
  }).filter(Boolean);
  const distanceComparison = makePresenceComparison({
    currentValue: endurance.runKm, previousValue: prevEndurance?.runKm ?? 0,
    currentPresent: hasRuns, previousPresent: prevRuns.length > 0,
    hasPrevious: !!previous, kind: 'sum', unit: 'km',
    noCurrentText: 'No runs recorded in this period',
    noPreviousText: 'No runs recorded in previous period',
    noBothText: 'No recorded runs in either period',
  });
  const runsCountComparison = makePresenceComparison({
    currentValue: runs.length, previousValue: prevRuns.length,
    currentPresent: hasRuns, previousPresent: prevRuns.length > 0,
    hasPrevious: !!previous, kind: 'sum',
    noCurrentText: 'No runs recorded in this period',
    noPreviousText: 'No runs recorded in previous period',
    noBothText: 'No recorded runs in either period',
  });
  const paceComparison = makePresenceComparison({
    currentValue: avgPace, previousValue: prevPace,
    currentPresent: avgPace != null, previousPresent: prevPace != null,
    hasPrevious: !!previous, kind: 'weighted-average', lowerIsBetter: true,
    noCurrentText: 'No pace-eligible runs in this period',
    noPreviousText: 'No pace-eligible runs in previous period',
    noBothText: 'No pace-eligible runs in either period',
  });
  const runningEmptyHeadline = 'No runs recorded in this range';
  const distanceChart = makeChart({
    id: 'running-distance', title: 'Run distance', description: 'Run distance per period; a period with no recorded run is a visible gap, never a zero-distance claim. Dashed line is the equal-length previous period.',
    points, series: [
      { id: 'distance', label: 'Run distance', unit: 'km', format: 'distance', axis: 'primary', field: 'value' },
      { id: 'pace', label: 'Average pace', unit: 'min/km', format: 'pace', axis: 'readout', field: 'value2' },
      { id: 'runs', label: 'Runs', unit: 'count', format: 'number', axis: 'readout', field: 'value3' },
    ],
    unitLabel: 'km', yLabel: 'Run distance (km)', xLabel: 'Period',
    comparison: distanceComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousPoints } : null,
    emptyHeadline: runningEmptyHeadline,
  });
  const runningSummary = !hasRuns
    ? `No runs recorded in this range.${walks.length ? ` ${walks.length} walk${walks.length === 1 ? '' : 's'} recorded separately and excluded from run metrics.` : ''} Best efforts are unavailable rather than guessed.`
    : `${formatDistanceKm(endurance.runKm, 'km')} across ${runs.length} runs${avgPace ? ` · ${formatPace(avgPace)}` : ''} · ${walks.length} walks separate · best 5 km ${bestEfforts.targets?.find((t) => t.id === '5k')?.timeLabel || '—'}`;
  return {
    id: 'running', label: 'Running',
    headline: hasRuns ? formatDistanceKm(endurance.runKm, 'km') : 'No runs recorded',
    headlineLabel: hasRuns ? `${rangeLabel(ctx)} · ${runs.length} run${runs.length === 1 ? '' : 's'}` : `${rangeLabel(ctx)} · no runs recorded`,
    summary: runningSummary,
    metrics,
    comparisons: [
      { label: 'Run distance vs previous period', ...distanceComparison },
      { label: 'Runs vs previous period', ...runsCountComparison },
      { label: 'Average pace vs previous period', ...paceComparison },
    ],
    details: bestRows,
    charts: [distanceChart], chart: distanceChart,
    tables: [
      { title: 'Best efforts from recorded splits', rows: bestRows },
      { title: 'Runs in range', rows: runRows, empty: 'No runs recorded in this range.' },
      { title: 'Recorded splits by run', empty: 'No runs in range have recorded splits.', rows: runRows.filter((run) => run.splits?.length).map((run) => ({ label: run.label, value: `${run.splits.length} lap${run.splits.length === 1 ? '' : 's'} · ${run.value}`, note: run.splits.map((split) => `${split.label}: ${split.value}${split.note ? ` (${split.note})` : ''}`).join(' · ') })) },
      { title: 'Other supported sports', rows: otherSports.map((sport) => ({
        label: sport.label,
        value: `${sport.sessions} session${sport.sessions === 1 ? '' : 's'} · ${sport.knownDurationSessions ? formatDurationMinutes(sport.minutes) : 'Duration unknown'}${sport.knownDurationSessions && sport.durationUnknown ? ` · ${sport.durationUnknown} duration unknown` : ''}${sport.distanceM ? ` · ${(sport.distanceM / 1000).toFixed(1)} km` : ''}`,
        note: `${sport.category}${sport.unitNote ? ` · ${sport.unitNote}` : ''}`,
      })) },
    ],
    bestEfforts: bestEfforts.targets || [],
    runRows, otherSports, splitDetails: runRows,
    insights: [
      bestEfforts.runsWithSplits ? `${bestEfforts.runsWithSplits} of ${bestEfforts.runs} recorded runs in range have splits for best efforts.` : 'No runs in range have recorded splits; best efforts are unavailable rather than guessed.',
      efficiency != null ? 'Efficiency uses pace ÷ average heart rate; terrain, weather and workout type can affect it — descriptive, not causal.' : 'Efficiency needs runs with both valid pace and average heart rate.',
      'Detailed route maps, overlays, map controls and route-sharing privacy remain in the shipped Running screens; this preview never fabricates GPS routes.',
      otherSports.length ? 'Walking, cycling, swimming and other supported sports are listed with their own valid metrics and one-off units.' : 'No other sports in range.',
    ],
    empty: runs.length === 0 && walks.length === 0,
    emptyHeadline: runningEmptyHeadline,
    emptyNote: 'Try another range. No runs were recorded in this period; distance, pace and best efforts are not shown as zero.',
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'analytics/running-detail.js · analytics/endurance.js · analytics/best-efforts.js · activities/cadence.js · activities/accounting.js',
      calculation: 'Run distance, duration, pace, HR and cadence come from the canonical dated running history; walks are excluded from all run metrics. Best efforts use recorded splits via best-efforts owner; cadence uses storedRunCadence normalization; efficiency is pace divided by average HR.',
      aggregate: 'Sum for distance/time/count; distance-weighted average for pace/efficiency/cadence; best for best efforts.',
      freshness: runs.map((run) => run.date).sort().pop() ? `Latest run in range ${runs.map((run) => run.date).sort().pop()}` : 'No run in range',
      coverage: `${runs.length} runs · ${bestEfforts.runsWithSplits} with splits · ${hrRuns.length} with HR · ${cadenceRuns.length} with cadence`,
      limitations: [
        'Walk sessions are excluded from every run metric and best effort.',
        'Best efforts require recorded splits; runs without splits produce no guessed effort.',
        'Route maps, map overlays and route-sharing privacy remain in the shipped Running owner.',
        'Efficiency and cadence are descriptive, not causal performance predictions.',
      ],
      missing: [
        runs.length === 0 ? 'No runs in range.' : '',
        !bestEfforts.runsWithSplits && runs.length ? 'No run in range has recorded splits.' : '',
        runs.length && hrRuns.length === 0 ? 'No run in range has recorded heart rate.' : '',
        runs.length && cadenceRuns.length === 0 ? 'No run in range has recorded cadence.' : '',
      ],
    }),
  };
}

// ── 6. Recovery ──────────────────────────────────────────────────────────────
const RECOVERY_METRIC_KEYS = Object.freeze([
  { id: 'sleepHours', label: 'Sleep', entity: 'recovery.sleep', unit: 'hours', inverse: false },
  { id: 'hrv', label: 'HRV', entity: 'recovery.hrv', unit: 'ms', inverse: false },
  { id: 'restingHR', label: 'Resting heart rate', entity: 'recovery.resting-hr', unit: 'bpm', inverse: true },
  { id: 'soreness', label: 'Soreness', entity: 'recovery.soreness', unit: 'rating', inverse: true },
  { id: 'mood', label: 'Mood', entity: 'recovery.mood', unit: 'rating', inverse: false },
]);

function formatRecoveryMetricValue(metric, value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  if (metric.unit === 'hours') return formatSleepHoursMinutes(Number(value));
  if (metric.unit === 'ms') return `${Math.round(Number(value))} ms`;
  if (metric.unit === 'bpm') return `${Math.round(Number(value))} bpm`;
  return `${Number(value).toFixed(1)} / 5`;
}

function buildRecoveryArea(ctx, options) {
  const { state, range, previous, buckets, todayISO, brief, readinessSnapshot, totals, accounting, prevTotals } = ctx;
  const selectedKey = RECOVERY_METRIC_KEYS.some((entry) => entry.id === options.recoveryMetric)
    ? options.recoveryMetric : 'sleepHours';
  const metric = RECOVERY_METRIC_KEYS.find((entry) => entry.id === selectedKey);
  const metricNameLower = metric.label === 'HRV' ? 'HRV' : metric.label.toLowerCase();
  const definition = RECOVERY_METRICS.find((entry) => entry.id === metric.entity) || null;
  let rows = [];
  try { rows = recoveryMetricRows(state, selectedKey, todayISO) || []; } catch { rows = []; }
  const cleanRows = rows.map((row) => ({
    date: localDayKey(row.date), value: Number(row.value),
    source: row.source || '', sourceLabel: row.sourceLabel || '',
  }))
    .filter((row) => row.date && Number.isFinite(row.value) && row.date <= todayISO)
    .sort((a, b) => a.date.localeCompare(b.date));
  const currentRows = cleanRows.filter((row) => inDateRange(row.date, range.startISO, range.endISO));
  const previousRows = previous ? cleanRows.filter((row) => inDateRange(row.date, previous.startISO, previous.endISO)) : [];
  const currentMean = mean(currentRows.map((row) => row.value));
  const previousMean = mean(previousRows.map((row) => row.value));
  const latest = cleanRows[cleanRows.length - 1] || null;
  let baseline = null;
  try { baseline = buildPersonalBaseline(state, selectedKey, { todayISO }); } catch { baseline = null; }
  let consistency = null;
  try { consistency = buildSleepConsistency(state, { todayISO }); } catch { consistency = null; }
  const currentDays = range.days || inclusiveDays(range.startISO, range.endISO);
  const coveragePct = currentDays > 0 ? Math.round((currentRows.length / currentDays) * 100) : null;
  const metricOptions = RECOVERY_METRIC_KEYS.map((entry) => ({ id: entry.id, label: entry.label }));
  const hasDeviceSource = cleanRows.some((row) => row.source === 'garmin' || row.source === 'health-connect' || /Garmin|Health Connect/i.test(row.sourceLabel || ''));
  const effectiveSource = hasDeviceSource
    ? 'Garmin Connect / Health Connect daily readings'
    : (definition?.source || 'Daily wellness check-ins');
  const initialBaselineLabel = baseline?.status === 'missing' ? 'No recent reading' : baseline?.statusLabel || baseline?.status || 'No baseline yet';
  const currentStatus = baseline ? initialBaselineLabel : 'No baseline yet';

  const points = buckets.map((bucket) => {
    const bucketRows = currentRows.filter((row) => row.date >= bucket.startISO && row.date <= bucket.endISO);
    const value = mean(bucketRows.map((row) => row.value));
    const trainSessions = totals.sessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const trainFacts = durationFacts(trainSessions);
    const trainMinutes = trainSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const known = trainSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const ratedSessions = trainSessions.filter((session) => session.rpe != null).length;
    const knownLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const isFuture = bucket.startISO > todayISO;
    const missingText = isFuture
      ? 'Future period — no readings yet'
      : value == null ? `No ${metricNameLower} reading recorded in this period (missing observation, not zero)` : '';
    const trainingLine = !trainSessions.length
      ? 'No training sessions recorded in this period'
      : !trainFacts.known
        ? `${trainSessions.length} training session${trainSessions.length === 1 ? '' : 's'} · duration not recorded · ${ratedSessions ? `${ratedSessions} rated` : 'effort unknown'}`
        : `${trainSessions.length} training session${trainSessions.length === 1 ? '' : 's'} · ${formatDurationMinutes(trainMinutes)}${trainFacts.unknown ? ` · ${trainFacts.unknown} duration unknown` : ''} · ${ratedSessions ? `${ratedSessions} rated${known.length ? ` · ${fmtNumber(knownLoad)} pts known` : ' · load not calculated'}` : 'effort unknown'}`;
    return point(isFuture || value == null ? null : round2(value), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture ? '—' : formatRecoveryMetricValue(metric, value),
      missingText,
      value2: trainFacts.known ? round1(trainMinutes) : null,
      display2: trainFacts.known ? formatDurationMinutes(trainMinutes) : (trainSessions.length ? 'Duration unknown' : '—'),
      value3: known.length ? round1(knownLoad) : null,
      display3: trainSessions.length ? `${ratedSessions}/${trainSessions.length} rated · ${known.length ? `${fmtNumber(knownLoad)} pts known` : 'load unknown'}` : 'No training sessions',
      detail: {
        title: `${metric.label} · ${bucket.fullLabel}`,
        lines: [
          bucketRows.length ? `${formatRecoveryMetricValue(metric, value)} mean from ${bucketRows.length} reading${bucketRows.length === 1 ? '' : 's'}` : `No ${metricNameLower} reading recorded in this period (missing observation, not zero)`,
          trainingLine,
          'Aligned descriptively by date; no causal claim is made.',
        ],
        rows: [
          ...bucketRows.map((row) => ({ label: fmtDate(row.date), value: formatRecoveryMetricValue(metric, row.value) })),
          ...trainSessions.slice(0, 5).map((session) => ({ label: `${session.title} · ${fmtDate(session.localDate)}`, value: Number(session.durationSec) > 0 ? `${Math.round((session.durationSec || 0) / 60)} min` : 'Duration unknown' })),
        ],
        sessionIds: trainSessions.map((session) => session.id),
      },
    });
  });
  const previousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const bucketRows = previousRows.filter((row) => row.date >= bucket.startISO && row.date <= bucket.endISO);
    const value = mean(bucketRows.map((row) => row.value));
    const trainSessions = (prevTotals?.sessions || []).filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const trainFacts = durationFacts(trainSessions);
    const trainMinutes = trainSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const known = trainSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const ratedSessions = trainSessions.filter((session) => session.rpe != null).length;
    const knownLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    return previousPoint(value == null ? null : round2(value), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: formatRecoveryMetricValue(metric, value),
      missingText: value == null ? `No ${metricNameLower} reading recorded in previous period (missing observation, not zero)` : '',
      value2: trainFacts.known ? round1(trainMinutes) : null,
      display2: trainFacts.known ? formatDurationMinutes(trainMinutes) : (trainSessions.length ? 'Duration unknown' : '—'),
      value3: known.length ? round1(knownLoad) : null,
      display3: trainSessions.length ? `${ratedSessions}/${trainSessions.length} rated · ${known.length ? `${fmtNumber(knownLoad)} pts known` : 'load unknown'}` : 'No training sessions',
      sessionIds: trainSessions.map((session) => session.id),
    });
  }).filter(Boolean);
  const recoveryEmptyHeadline = `No ${metricNameLower} readings recorded in this range`;
  const recoveryComparison = makePresenceComparison({
    currentValue: currentMean, previousValue: previousMean,
    currentPresent: currentRows.length > 0 && currentMean != null,
    previousPresent: previousRows.length > 0 && previousMean != null,
    hasPrevious: !!previous, kind: 'average', lowerIsBetter: metric.inverse,
    noCurrentText: `No ${metricNameLower} readings recorded in this period`,
    noPreviousText: `No ${metricNameLower} readings recorded in previous period`,
    noBothText: `No ${metricNameLower} readings recorded in either period`,
  });
  const chart = makeChart({
    id: 'recovery-trend', title: `${metric.label} trend`,
    description: `Mean ${metricNameLower} across days with a reading (missing days are gaps, never zero). Dashed line is the equal-length previous period; aligned training rows are descriptive only.`,
    points, series: [
      { id: 'recovery', label: metric.label, unit: metric.unit, format: metric.unit === 'hours' ? 'sleep' : 'number', axis: 'primary', field: 'value' },
      { id: 'training', label: 'Training time', unit: 'minutes', format: 'minutes', axis: 'readout', field: 'value2' },
      { id: 'load', label: 'Known load', unit: 'pts', format: 'number', axis: 'readout', field: 'value3' },
    ],
    unitLabel: metric.unit, yLabel: `${metric.label} (${metric.unit})`, xLabel: 'Period',
    comparison: recoveryComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousPoints } : null,
    lowerIsBetter: metric.inverse,
    emptyHeadline: recoveryEmptyHeadline,
  });
  const freshText = latest ? `Latest reading ${fmtDate(latest.date)}` : 'No readings in history';
  const comparison = recoveryComparison;
  const metrics = [
    { label: `${metric.label} · mean`, value: currentRows.length ? formatRecoveryMetricValue(metric, currentMean) : 'No readings', note: currentRows.length ? `${currentRows.length} reading${currentRows.length === 1 ? '' : 's'} · ${coveragePct != null ? `${coveragePct}% day coverage` : 'no range days'}` : 'No readings recorded in range; missing days are not zero-filled' },
    { label: 'Current / latest', value: latest ? formatRecoveryMetricValue(metric, latest.value) : 'No readings', note: freshText },
    { label: 'Readiness', value: brief?.hasScore && brief.score != null ? `${brief.score}/100` : (brief?.baselineBuilding ? 'Baseline building' : 'No score'), note: `${brief?.status || 'No readiness'} · ${brief?.confidence || 'none'} confidence` },
    { label: 'Personal baseline', value: initialBaselineLabel, note: baseline?.baseline?.median != null ? `Median ${formatRecoveryMetricValue(metric, baseline.baseline.median)} over ${baseline.baseline.count} readings` : 'Needs enough recent readings' },
    { label: 'Source & freshness', value: effectiveSource, note: `${freshText}${latest ? ` · ${latest.sourceLabel || 'source recorded'}` : ''}` },
    { label: 'Completeness', value: coveragePct != null ? `${currentRows.length} of ${currentDays} days` : 'No range days', note: 'Days without a reading are skipped, never zero-filled' },
    ...(selectedKey === 'sleepHours' && consistency ? [{ label: 'Sleep consistency', value: consistency.available ? `${formatSleepHoursMinutes(consistency.mean)} ± ${formatSleepMinutes(consistency.sd)}` : 'Insufficient nights', note: consistency.explanation }] : []),
  ];
  const recoveryHeadline = currentRows.length
    ? formatRecoveryMetricValue(metric, currentMean)
    : `No ${metricNameLower} readings`;
  return {
    id: 'recovery', label: 'Recovery',
    headline: recoveryHeadline,
    headlineLabel: currentRows.length ? `${metric.label} mean · ${rangeLabel(ctx)}` : `${metric.label} mean · ${rangeLabel(ctx)} · no readings recorded`,
    summary: currentRows.length
      ? `${metric.label} mean ${formatRecoveryMetricValue(metric, currentMean)} from ${currentRows.length} readings (${coveragePct != null ? `${coveragePct}%` : '—'} coverage) · readiness ${brief?.hasScore ? `${brief.score}/100` : 'unscored'} · ${freshText}`
      : `No ${metricNameLower} readings recorded in this range (missing observations, not zero) · readiness ${brief?.hasScore ? `${brief.score}/100` : 'unscored'} · ${freshText}`,
    metrics, metricOptions, selectedMetric: selectedKey,
    comparisons: [
      { label: `${metric.label} vs previous period`, ...comparison },
    ],
    details: currentRows.slice(-10).reverse().map((row) => ({ label: fmtDate(row.date), value: formatRecoveryMetricValue(metric, row.value) })),
    charts: [chart], chart,
    tables: [
      { title: `${metric.label} readings in range`, rows: currentRows.slice().reverse().map((row) => ({ label: fmtDate(row.date), value: formatRecoveryMetricValue(metric, row.value), note: 'Reading present; missing days omitted' })), empty: `No ${metricNameLower} readings recorded in this range.` },
      { title: 'Aligned recovery & training buckets', rows: points.map((p) => ({ label: p.fullLabel, value: p.value == null ? (p.missingText || 'Not recorded') : p.display, note: `${p.display2 || '—'} · ${p.display3 || ''}` })) },
      { title: 'Readiness signals today', rows: (brief?.rows || []).map((row) => ({ label: row.label, value: row.valueText || row.stateText || '—', note: `${row.stateText || ''}${row.sourceLabel ? ` · ${row.sourceLabel}` : ''}` })) },
    ],
    baseline, consistency, freshness: freshText, coveragePct,
    insights: [
      'Recovery trends average only days with a reading; a missing day is a gap and is never zero-filled.',
      comparison.isComparable ? `${metric.label} mean ${comparison.text.toLowerCase()} (descriptive; not causal with training).` : `${comparison.text}; no comparable previous-period recovery mean is invented.`,
      brief?.sentence || 'Readiness uses available dated signals only; missing/stale signals are excluded, not scored as poor.',
      'Aligned training/recovery rows are descriptive comparisons only, with sample counts shown; no causal claim is made.',
    ],
    empty: currentRows.length === 0,
    emptyHeadline: recoveryEmptyHeadline,
    emptyNote: 'Try another range. Days without a reading are missing observations, not zero values.',
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'analytics/recovery-baseline.js · health/health-sources.js · analytics/readiness.js · analytics/recovery-overview-model.js · analytics/recovery-detail.js definitions',
      calculation: `${metric.label} period mean averages readings that exist in the selected range (missing days skipped). Personal baseline uses the canonical recovery-baseline owner; readiness is today's canonical snapshot/brief. Aligned training time/load are canonical accounting sums by bucket.`,
      aggregate: 'Mean of readings with sample count; readiness is a current snapshot; aligned training rows are sums.',
      freshness: freshText,
      coverage: `${currentRows.length} of ${currentDays} days have a reading`,
      limitations: [
        ...(definition?.limitations || []),
        'Readiness is a descriptive product heuristic, not a diagnosis.',
        'Recovery/performance alignment is descriptive only; no causal conclusion is made.',
        'Missing or stale signals are excluded, never scored as poor.',
      ],
      missing: [
        currentRows.length === 0 ? `No ${metric.label} readings in selected range.` : '',
        brief?.dataAvailability && !brief.dataAvailability.hasNonLoadSignal ? 'No recent recovery signals for readiness.' : '',
      ],
    }),
  };
}
function formatSleepMinutes(hours) {
  if (hours == null || !Number.isFinite(Number(hours))) return '—';
  return formatSleepHoursMinutes(Number(hours));
}

// ── 7. Body ──────────────────────────────────────────────────────────────────
function buildBodyArea(ctx) {
  const { state, range, previous, buckets, todayISO, tz } = ctx;
  let body = null;
  let prevBody = null;
  try { body = buildBodyMetricsModel(state, { range }); } catch { body = null; }
  try { prevBody = previous ? buildBodyMetricsModel(state, { range: previous }) : null; } catch { prevBody = null; }
  const weight = buildBodyweightModel(state, { now: new Date(`${range.endISO}T12:00:00Z`).getTime(), rangeDays: range.days || 0, tz });
  const prevWeight = previous ? buildBodyweightModel(state, { now: new Date(`${previous.endISO}T12:00:00Z`).getTime(), rangeDays: previous.days || 0, tz }) : null;
  const rawWeighIns = (state?.bodyWeightLog || []).filter((entry) => entry?.date >= range.startISO && entry?.date <= range.endISO && Number(entry?.weight) > 0)
    .slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const points = buckets.map((bucket) => {
    const inBucket = rawWeighIns.filter((entry) => entry.date >= bucket.startISO && entry.date <= bucket.endISO);
    const last = inBucket[inBucket.length - 1] || null;
    const isFuture = bucket.startISO > todayISO;
    const medianOrMean = mean(inBucket.map((entry) => Number(entry.weight)));
    const missingText = isFuture ? 'Future period — no weigh-ins yet' : last == null ? 'No weigh-in recorded in this period (missing observation, not zero)' : '';
    return point(isFuture || last == null ? null : Number(last.weight), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture || last == null ? '—' : formatWeightValue(last.weight, body?.unit || 'kg'),
      missingText,
      value2: medianOrMean != null ? round1(medianOrMean) : null,
      display2: medianOrMean != null ? `Bucket mean ${formatWeightValue(medianOrMean, body?.unit || 'kg')}` : 'No weigh-in',
      detail: {
        title: bucket.fullLabel,
        lines: [
          last ? `Latest weigh-in ${formatWeightValue(last.weight, body?.unit || 'kg')} on ${fmtDate(last.date)}` : 'No weigh-in recorded in this period (missing observation, not zero)',
          inBucket.length ? `${inBucket.length} weigh-in${inBucket.length === 1 ? '' : 's'} · mean ${formatWeightValue(medianOrMean, body?.unit || 'kg')}` : 'No readings to average',
          'Weight trends are not a fat or muscle measurement.',
        ],
        rows: inBucket.map((entry) => ({ label: fmtDate(entry.date), value: formatWeightValue(entry.weight, body?.unit || 'kg') })),
      },
    });
  });
  const rawWeighInsPrevious = previous
    ? (state?.bodyWeightLog || []).filter((entry) => entry?.date >= previous.startISO && entry?.date <= previous.endISO && Number(entry?.weight) > 0).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))
    : [];
  const previousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const inBucket = rawWeighInsPrevious.filter((entry) => entry.date >= bucket.startISO && entry.date <= bucket.endISO);
    const last = inBucket[inBucket.length - 1] || null;
    const bucketMean = mean(inBucket.map((entry) => Number(entry.weight)));
    return previousPoint(last == null ? null : Number(last.weight), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: last == null ? '—' : formatWeightValue(last.weight, body?.unit || 'kg'),
      missingText: last == null ? 'No weigh-in recorded in previous period (missing observation, not zero)' : '',
      value2: bucketMean != null ? round1(bucketMean) : null,
      display2: bucketMean != null ? `Previous bucket mean ${formatWeightValue(bucketMean, body?.unit || 'kg')}` : 'No weigh-in',
    });
  }).filter(Boolean);
  const weightComparison = makePresenceComparison({
    currentValue: body?.weight?.latest ?? null, previousValue: prevBody?.weight?.latest ?? null,
    currentPresent: body?.weight?.latest != null, previousPresent: prevBody?.weight?.latest != null,
    hasPrevious: !!previous, kind: 'snapshot', unit: body?.unit || 'kg',
    noCurrentText: 'No weigh-ins recorded in this period',
    noPreviousText: 'No weigh-ins recorded in previous period',
    noBothText: 'No weigh-ins recorded in either period',
  });
  const changeComparison = makePresenceComparison({
    currentValue: body?.weight?.change ?? null, previousValue: prevBody?.weight?.change ?? null,
    currentPresent: body?.weight?.change != null, previousPresent: prevBody?.weight?.change != null,
    hasPrevious: !!previous, kind: 'sum', unit: body?.unit || 'kg',
    noCurrentText: 'Not enough weigh-ins for a range change in this period',
    noPreviousText: 'Not enough weigh-ins for a previous-period range change',
    noBothText: 'Not enough weigh-ins for a range change in either period',
  });
  const bodyEmptyHeadline = 'No weigh-ins or body measurements recorded in this range';
  const chart = makeChart({
    id: 'body-weight', title: 'Bodyweight trend', description: 'Latest recorded weigh-in per period; periods with no weigh-in are missing observations (gaps), not zero weight. Dashed line is the equal-length previous period.',
    points, series: [
      { id: 'weight', label: 'Latest weigh-in', unit: body?.unit || 'kg', format: 'weight', axis: 'primary', field: 'value' },
      { id: 'mean', label: 'Bucket mean', unit: body?.unit || 'kg', format: 'weight', axis: 'readout', field: 'value2' },
    ],
    unitLabel: body?.unit || 'kg', yLabel: `Weight (${body?.unit || 'kg'})`, xLabel: 'Period',
    comparison: weightComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousPoints } : null,
    emptyHeadline: 'No weigh-ins recorded in this range',
  });
  const metrics = [
    { label: 'Latest weight', value: body?.weight?.latest != null ? formatWeightValue(body.weight.latest, body.unit) : 'No weigh-ins', note: body?.weight?.date ? `Recorded ${fmtDate(body.weight.date)}` : 'No weigh-in recorded in range' },
    { label: '7-day average', value: weight?.average7 != null ? formatWeightValue(weight.average7, weight.unit) : (body?.weight?.latest != null ? 'Not enough data' : 'No weigh-ins'), note: 'Rolling 7-day mean of valid weigh-ins' },
    { label: 'Range change', value: body?.weight?.change != null ? `${body.weight.change > 0 ? '+' : ''}${body.weight.change} ${body.unit}` : (rawWeighIns.length < 2 ? 'Not enough weigh-ins' : 'No change data'), note: 'First to latest weigh-in in range' },
    { label: '21-day trend', value: weight?.rate?.enough ? `${weight.rate.perWeek >= 0 ? '+' : '−'}${Math.abs(weight.rate.perWeek).toFixed(2)} ${weight.unit}/wk` : 'Needs 6 weigh-ins over 10 days', note: 'Least-squares trend; no goal ETA predicted' },
    { label: 'Target', value: weight?.targetWeight ? formatWeightValue(weight.targetWeight, weight.unit) : 'Not set', note: 'No tissue-change or ETA prediction' },
    { label: 'Body fat', value: body?.bodyFat ? `${round1(body.bodyFat.latestPct)}%` : 'Not recorded', note: body?.bodyFat ? `Entered ${fmtDate(body.bodyFat.date)}${body.bodyFat.deltaPp != null ? ` · ${body.bodyFat.deltaPp > 0 ? '+' : ''}${round1(body.bodyFat.deltaPp)} pp change` : ''}` : 'Never inferred from weight or photos' },
    { label: 'Waist', value: body?.sites?.find((site) => site.key === 'waist')?.latestCm != null ? `${round1(body.sites.find((site) => site.key === 'waist').latestCm)} ${body.measurementUnit}` : 'Not recorded', note: 'Tape measurement only when entered' },
    { label: 'Tape sites', value: body?.siteCount ? `${body.siteCount} site${body.siteCount === 1 ? '' : 's'}` : 'None recorded', note: body?.sites?.slice(0, 4).map((site) => site.label).join(' · ') || 'No body measurements in history' },
  ];
  const siteRows = (body?.sites || []).map((site) => ({ label: site.label, value: site.latestCm != null ? `${round1(site.latestCm)} ${body.measurementUnit}` : '—', note: `${site.latestDate ? fmtDate(site.latestDate) : 'date unavailable'}${site.deltaCm != null ? ` · ${site.deltaCm > 0 ? '+' : ''}${round1(site.deltaCm)} ${body.measurementUnit}` : ''}${site.legacy ? ' · legacy site' : ''}` }));
  const rawRows = rawWeighIns.slice().reverse().map((entry) => ({ label: fmtDate(entry.date), value: formatWeightValue(Number(entry.weight), body?.unit || weight?.unit || 'kg'), note: 'Raw entered weigh-in' }));
  const tables = [
    { title: 'Raw weigh-ins in range', rows: rawRows, empty: 'No weigh-ins recorded in this range.' },
    ...(siteRows.length ? [{ title: 'Body measurements (entered only)', rows: siteRows }] : [{ title: 'Body measurements', rows: [], empty: 'No waist or tape measurements recorded. Body fat/composition are never inferred from weight.' }]),
  ];
  const hasWeight = body?.weight?.latest != null;
  const hasSites = Number(body?.siteCount) > 0;
  const hasBodyFat = !!body?.bodyFat;
  return {
    id: 'body', label: 'Body',
    headline: hasWeight ? formatWeightValue(body.weight.latest, body.unit) : 'No weigh-ins',
    headlineLabel: hasWeight ? `${rangeLabel(ctx)} · ${rawWeighIns.length} weigh-in${rawWeighIns.length === 1 ? '' : 's'}` : `${rangeLabel(ctx)} · no weigh-ins recorded`,
    summary: hasWeight
      ? `${formatWeightValue(body.weight.latest, body.unit)} latest · 7-day avg ${weight?.average7 != null ? formatWeightValue(weight.average7, body.unit) : '—'} · body fat ${body.bodyFat ? `${round1(body.bodyFat.latestPct)}% entered` : 'not recorded'} · waist ${body.sites?.find((s) => s.key === 'waist')?.latestCm != null ? `${round1(body.sites.find((s) => s.key === 'waist').latestCm)} ${body.measurementUnit}` : 'not recorded'}`
      : (hasSites || hasBodyFat)
        ? `No weigh-ins recorded in this range${hasSites ? ` · ${body.siteCount} tape site${body.siteCount === 1 ? '' : 's'} entered` : ''}${hasBodyFat ? ' · body fat entered' : ''}. Missing weigh-ins are not zero weight.`
        : 'No weigh-ins or body measurements recorded in this range.',
    metrics,
    comparisons: [
      { label: 'Latest weight vs previous period latest', ...weightComparison },
      { label: 'Range change vs previous period', ...changeComparison },
      { label: 'Tape sites', ...makePresenceComparison({
        currentValue: body?.siteCount ?? 0, previousValue: prevBody?.siteCount ?? 0,
        currentPresent: hasSites, previousPresent: Number(prevBody?.siteCount) > 0,
        hasPrevious: !!previous, kind: 'count',
        noCurrentText: 'No tape measurements recorded in this period',
        noPreviousText: 'No tape measurements recorded in previous period',
        noBothText: 'No tape measurements recorded in either period',
      }) },
    ],
    details: [
      ...(body?.bodyFat ? [{ label: 'Entered body fat', value: `${round1(body.bodyFat.latestPct)}%`, note: `${fmtDate(body.bodyFat.date)} · entered reading only` }] : []),
      ...siteRows,
    ],
    charts: [chart], chart,
    tables, rawWeighIns, sites: body?.sites || [], bodyFat: body?.bodyFat || null,
    insights: [
      'Bodyweight is a weight trend only — not a fat or muscle measurement.',
      body?.bodyFat ? 'Body fat is an entered reading (scale/calipers/DEXA), never estimated from weight or photos.' : 'No entered body-fat reading in range; body fat is never inferred from weight or photos.',
      body?.siteCount ? 'Tape measurements are shown only when actually entered; no circumference is estimated.' : 'No waist or tape measurements recorded; only genuinely measured sites appear.',
      'Missing days/buckets are gaps, not zero weight. No weight-loss ETA is predicted.',
    ],
    empty: !body || (!body.weight?.latest && !body.siteCount && !body.bodyFat),
    emptyHeadline: bodyEmptyHeadline,
    emptyNote: 'Try another range. Missing weigh-ins and measurements are not shown as zero.',
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'analytics/body-metrics.js · metrics/bodyweight.js · metrics/measurements.js',
      calculation: 'Latest weight, range change, 7-day mean, 21-day least-squares rate, raw weigh-ins, tape sites and entered body fat come from canonical bodyweight/measurement owners. No body composition is inferred.',
      aggregate: 'Period-end snapshot for latest weight; range change; mean for 7-day average; least-squares rate for trend; sum/count for tape sites.',
      freshness: body?.weight?.date ? `Latest weigh-in ${fmtDate(body.weight.date)}` : rawWeighIns.length ? `Latest weigh-in ${fmtDate(rawWeighIns[rawWeighIns.length - 1].date)}` : 'No weigh-ins',
      coverage: `${rawWeighIns.length} weigh-ins in range · ${body?.siteCount || 0} tape sites · body fat ${body?.bodyFat ? 'recorded' : 'not recorded'}`,
      limitations: [
        'Weight fluctuates with water/food/training; not a fat or muscle measurement.',
        'Body fat and tape measurements are shown only when entered/measured; never inferred.',
        'No goal ETA or tissue-change prediction is made.',
      ],
      missing: [
        rawWeighIns.length === 0 ? 'No weigh-ins in range.' : '',
        !body?.bodyFat ? 'No entered body-fat reading.' : '',
        !body?.siteCount ? 'No waist/tape measurements recorded.' : '',
      ],
    }),
  };
}

// ── 8. Motorsport ────────────────────────────────────────────────────────────
function buildMotorsportArea(ctx) {
  const { totals, prevTotals, previous, buckets, todayISO } = ctx;
  const sessions = totals.sessions.filter((session) => session.category === 'motorised');
  const allFacts = durationFacts(sessions);
  const hasKnownDuration = allFacts.known > 0;
  const prevSessions = prevTotals?.sessions?.filter((session) => session.category === 'motorised') || [];
  const minutes = round1(sessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
  const prevMinutes = round1(prevSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
  const recordedDistanceM = sessions.reduce((sum, session) => sum + (Number(session.recordedDistanceM) || 0), 0);
  const prevDistanceM = prevSessions.reduce((sum, session) => sum + (Number(session.recordedDistanceM) || 0), 0);
  const known = sessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
  const loadKnown = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
  const loadDisplay = loadDisplaySummary({ knownLoad: loadKnown, sessionCount: sessions.length, loadKnownSessions: known.length, ratedSessions: sessions.filter((s) => s.rpe != null).length, unratedSessions: sessions.filter((s) => s.rpe == null).length });
  const hrSessions = sessions.filter((session) => session.physiology && (session.physiology.avgHR != null || session.physiology.maxHR != null));
  const avgHR = hrSessions.length ? mean(hrSessions.map((session) => session.physiology.avgHR).filter((v) => v != null)) : null;
  const maxHR = maxFinite(hrSessions.map((session) => session.physiology.maxHR));
  const zoneSessions = sessions.filter((session) => session.physiology?.highIntensityMin != null);
  const zoneMinutes = zoneSessions.length ? round1(zoneSessions.reduce((sum, session) => sum + Number(session.physiology.highIntensityMin), 0)) : null;
  const providerLoads = sessions.map((session) => session.physiology?.trainingLoad).filter((v) => v != null);
  const rpes = sessions.map((session) => Number(session.rpe)).filter((v) => Number.isFinite(v) && v > 0);
  const points = buckets.map((bucket) => {
    const bucketSessions = sessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const bucketMinutes = bucketSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const bucketKnown = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const bucketUnrated = bucketSessions.filter((session) => session.rpe == null).length;
    const bucketRatedMissingDuration = bucketSessions.filter((session) => session.rpe != null && !(Number(session.durationSec) > 0)).length;
    const bucketLoad = bucketKnown.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const isFuture = bucket.startISO > todayISO;
    const distance = bucketSessions.reduce((sum, session) => sum + (Number(session.recordedDistanceM) || 0), 0);
    const bucketFacts = durationFacts(bucketSessions);
    const hasBucketMoto = bucketFacts.total > 0;
    const hasBucketDuration = bucketFacts.known > 0;
    const missingText = isFuture ? 'Future period — no motorised sessions yet'
      : !hasBucketMoto ? 'No motorised sessions recorded in this period'
        : !hasBucketDuration ? `Duration unknown for ${bucketFacts.total} recorded motorised session${bucketFacts.total === 1 ? '' : 's'}` : '';
    const loadDetail = !hasBucketMoto
      ? 'No recorded motorised load in this period'
      : `Load: ${bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known` : 'unknown — not calculated'}${bucketRatedMissingDuration ? ` · ${bucketRatedMissingDuration} rated without duration` : ''}${bucketUnrated ? ` · ${bucketUnrated} unrated` : ''}`;
    return point(isFuture || !hasBucketMoto || !hasBucketDuration ? null : round1(bucketMinutes), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture || !hasBucketMoto ? '—' : !hasBucketDuration ? 'Duration unknown' : formatDurationMinutes(bucketMinutes),
      missingText,
      value2: bucketKnown.length ? round1(bucketLoad) : null,
      display2: !hasBucketMoto ? '—' : bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known${bucketRatedMissingDuration ? ` · ${bucketRatedMissingDuration} missing duration` : ''}${bucketUnrated ? ` · ${bucketUnrated} unrated` : ''}` : 'Load unknown (effort or duration missing)',
      value3: distance > 0 ? round1(distance / 1000) : null,
      display3: distance > 0 ? `${(distance / 1000).toFixed(1)} km recorded (motorised)` : 'No recorded distance',
      detail: {
        title: bucket.fullLabel,
        lines: [
          isFuture ? 'Future period — no motorised sessions yet'
            : !hasBucketMoto ? 'No motorised sessions recorded in this period'
              : !hasBucketDuration ? `Duration unknown for ${bucketFacts.total} recorded motorised session${bucketFacts.total === 1 ? '' : 's'} — no motorised time claimed`
                : `${bucketFacts.total} motorised session${bucketFacts.total === 1 ? '' : 's'} · ${formatDurationMinutes(bucketMinutes)}${bucketFacts.unknown ? ` · ${bucketFacts.unknown} duration unknown` : ''}`,
          loadDetail,
          distance > 0 ? `${(distance / 1000).toFixed(1)} km recorded motorised distance — never human-powered` : 'No recorded motorised distance',
        ],
        rows: bucketSessions.map((session) => ({
          label: `${session.title} · ${fmtDate(session.localDate)}`,
          value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts` : (!(Number(session.durationSec) > 0) ? 'Duration unknown' : 'Unknown effort'),
          note: `${Number(session.durationSec) > 0 ? `${Math.round(Number(session.durationSec) / 60)} min` : 'Duration unknown'}${session.recordedDistanceM != null ? ` · ${(session.recordedDistanceM / 1000).toFixed(1)} km recorded` : ''}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}`,
        })),
        sessionIds: bucketSessions.map((session) => session.id),
      },
    });
  });
  const previousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const bucketSessions = prevSessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const bucketFacts = durationFacts(bucketSessions);
    const bucketMinutes = bucketSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const bucketKnown = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const bucketUnrated = bucketSessions.filter((session) => session.rpe == null).length;
    const bucketRatedMissingDuration = bucketSessions.filter((session) => session.rpe != null && !(Number(session.durationSec) > 0)).length;
    const bucketLoad = bucketKnown.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const distance = bucketSessions.reduce((sum, session) => sum + (Number(session.recordedDistanceM) || 0), 0);
    const hasPreviousMoto = bucketFacts.total > 0;
    const hasPreviousDuration = bucketFacts.known > 0;
    return previousPoint(hasPreviousMoto && hasPreviousDuration ? round1(bucketMinutes) : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: !hasPreviousMoto ? '—' : !hasPreviousDuration ? 'Duration unknown' : formatDurationMinutes(bucketMinutes),
      missingText: !hasPreviousMoto ? 'No motorised sessions recorded in previous period' : !hasPreviousDuration ? 'Duration unknown in previous period' : '',
      value2: bucketKnown.length ? round1(bucketLoad) : null,
      display2: !hasPreviousMoto ? '—' : bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known${bucketRatedMissingDuration ? ` · ${bucketRatedMissingDuration} missing duration` : ''}${bucketUnrated ? ` · ${bucketUnrated} unrated` : ''}` : 'Load unknown (effort or duration missing)',
      value3: distance > 0 ? round1(distance / 1000) : null,
      display3: distance > 0 ? `${(distance / 1000).toFixed(1)} km recorded (motorised)` : 'No recorded distance',
      sessionIds: bucketSessions.map((session) => session.id),
    });
  }).filter(Boolean);
  const motorsportComparison = makeDurationComparison({
    currentMinutes: minutes, previousMinutes: prevSessions.length ? prevMinutes : null,
    currentSessions: sessions, previousSessions: prevSessions, hasPrevious: !!previous, unit: 'minutes', subject: 'motorised sessions',
  });
  const motorsportSessionsComparison = makePresenceComparison({
    currentValue: sessions.length, previousValue: prevSessions.length,
    currentPresent: sessions.length > 0, previousPresent: prevSessions.length > 0,
    hasPrevious: !!previous, kind: 'sum',
    noCurrentText: 'No motorised sessions recorded in this period',
    noPreviousText: 'No motorised sessions recorded in previous period',
    noBothText: 'No motorised sessions recorded in either period',
  });
  const motorsportDistanceComparison = makePresenceComparison({
    currentValue: recordedDistanceM / 1000, previousValue: prevDistanceM / 1000,
    currentPresent: recordedDistanceM > 0, previousPresent: prevDistanceM > 0,
    hasPrevious: !!previous, kind: 'sum', unit: 'km',
    noCurrentText: 'No recorded motorised distance in this period',
    noPreviousText: 'No recorded motorised distance in previous period',
    noBothText: 'No recorded motorised distance in either period',
  });
  const motorsportEmptyHeadline = !allFacts.total
    ? 'No motorised sessions recorded in this range'
    : !hasKnownDuration
      ? 'Recorded motorised sessions have no duration — motorised time is unknown'
      : 'No motorised sessions recorded in this range';
  const chart = makeChart({
    id: 'motorsport-time', title: 'Motorised time & recorded distance', description: 'Motorised duration by period; recorded motorised distance and known load stay separate from human-powered totals. Periods with no session or no recorded duration are gaps, never zero minutes. Dashed line is the equal-length previous period.',
    points, series: [
      { id: 'minutes', label: 'Motorised time', unit: 'minutes', format: 'minutes', axis: 'primary', field: 'value' },
      { id: 'load', label: 'Known load', unit: 'pts', format: 'number', axis: 'readout', field: 'value2' },
      { id: 'distance', label: 'Recorded motorised distance', unit: 'km', format: 'distance', axis: 'readout', field: 'value3' },
    ],
    unitLabel: 'minutes', yLabel: 'Motorised minutes', xLabel: 'Period',
    comparison: motorsportComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: previousPoints } : null,
    emptyHeadline: motorsportEmptyHeadline,
  });
  const contributionRows = sessions.slice().sort((a, b) => String(b.localDate).localeCompare(String(a.localDate))).map((session) => {
    const durationKnown = Number(session.durationSec) > 0;
    return {
      label: session.title,
      value: session.rpe != null && durationKnown ? `${Math.round(session.load)} pts` : (!durationKnown ? 'Duration unknown' : 'Unknown effort'),
      note: `${fmtDate(session.localDate)} · ${durationKnown ? `${Math.round(Number(session.durationSec) / 60)} min` : 'Duration unknown'}${session.recordedDistanceM != null ? ` · ${(session.recordedDistanceM / 1000).toFixed(1)} km recorded (not human-powered)` : ''}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}${session.physiology?.highIntensityMin != null ? ` · ${round1(session.physiology.highIntensityMin)} min zones 4–5` : ''}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}`,
    };
  });
  const metrics = [
    { label: 'Motorised time', value: !allFacts.total ? 'No sessions' : !hasKnownDuration ? 'Duration unknown' : formatDurationMinutes(minutes), note: !allFacts.total ? 'No motorised sessions recorded' : `${sessions.length} session${sessions.length === 1 ? '' : 's'}${allFacts.unknown ? ` · ${allFacts.unknown} duration unknown` : ''}` },
    { label: 'Recorded motorised distance', value: recordedDistanceM > 0 ? `${(recordedDistanceM / 1000).toFixed(1)} km` : 'Not recorded', note: 'Recorded evidence only — never human-powered distance or pace' },
    { label: 'Known load', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
    { label: 'Session RPE', value: rpes.length ? `${fmtDecimal(mean(rpes), 1)} / 10` : 'Not recorded', note: !sessions.length ? 'No sessions recorded in range' : `${rpes.length} rated of ${sessions.length} sessions` },
    { label: 'Heart rate', value: avgHR != null ? `${Math.round(avgHR)} avg${maxHR != null ? ` · ${Math.round(maxHR)} max` : ''} bpm` : 'Not recorded', note: hrSessions.length ? `${hrSessions.length} session${hrSessions.length === 1 ? '' : 's'} with HR` : 'No recording supplied HR' },
    { label: 'Measured zone minutes (4–5)', value: zoneMinutes != null ? `${zoneMinutes} min` : 'Not available', note: zoneSessions.length ? `${zoneSessions.length} session${zoneSessions.length === 1 ? '' : 's'} with zone data` : 'Unavailable when no HR zones — never zero' },
    { label: 'Provider training load', value: providerLoads.length ? fmtNumber(providerLoads.reduce((sum, v) => sum + Number(v), 0)) : 'Not supplied', note: 'Provider units; kept separate from session RPE load' },
  ];
  const motorsportSummary = !allFacts.total
    ? 'No motorised sessions recorded in this range — no duration or load to total.'
    : !hasKnownDuration
      ? `${sessions.length} recorded motorised session${sessions.length === 1 ? '' : 's'} · duration not recorded${recordedDistanceM > 0 ? ` · ${(recordedDistanceM / 1000).toFixed(1)} km recorded` : ''} · ${loadDisplay.coverageText}`
      : `${sessions.length} motorised session${sessions.length === 1 ? '' : 's'} · ${formatDurationMinutes(minutes)}${allFacts.unknown ? ` (${allFacts.unknown} duration unknown)` : ''}${recordedDistanceM > 0 ? ` · ${(recordedDistanceM / 1000).toFixed(1)} km recorded` : ''} · ${loadDisplay.coverageText}`;
  return {
    id: 'motorsport', label: 'Motorsport',
    headline: !allFacts.total ? 'No motorised sessions' : !hasKnownDuration ? 'Duration unknown' : formatDurationMinutes(minutes),
    headlineLabel: !allFacts.total ? `${rangeLabel(ctx)} · no motorised sessions recorded` : `${rangeLabel(ctx)} · ${sessions.length} session${sessions.length === 1 ? '' : 's'}${allFacts.unknown ? ` · ${allFacts.unknown} duration unknown` : ''}`,
    summary: motorsportSummary,
    metrics,
    comparisons: [
      { label: 'Motorised time vs previous period', ...motorsportComparison },
      { label: 'Sessions vs previous period', ...motorsportSessionsComparison },
      { label: 'Recorded distance vs previous period', ...motorsportDistanceComparison },
    ],
    details: contributionRows,
    charts: [chart], chart,
    tables: [{ title: 'Motorised session contributions', rows: contributionRows, empty: 'No motorised sessions recorded in this range.' }],
    insights: [
      'Motorised duration, session RPE (when supplied) and physiology stay separate from running, walking and cycling.',
      recordedDistanceM > 0 ? 'Recorded motorised distance is evidence only and never enters human-powered distance or pace.' : 'No recorded motorised distance; no distance is fabricated.',
      zoneMinutes != null ? 'Zone minutes come only from recordings with HR zone data.' : 'No motorised recording supplied HR zones; zone minutes are unavailable, not zero.',
    ],
    empty: sessions.length === 0,
    emptyHeadline: motorsportEmptyHeadline,
    emptyNote: allFacts.total
      ? 'Recorded motorised sessions exist, but duration was not recorded; motorised time stays unknown.'
      : 'Try another range. Motorised time is not shown as zero when no session was recorded.',
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'activities/accounting.js · metrics/hybrid-load.js · activities/classification.js',
      calculation: 'Motorised sessions are canonical accounting sessions in category motorised; duration/summed recorded distance and physiology come from session evidence; sRPE only when both RPE and duration exist; provider load kept in its own units.',
      aggregate: 'Sum for time, recorded distance, known load; mean for RPE; average/max for HR; provider load separate.',
      freshness: sessions.map((s) => s.localDate).sort().pop() ? `Latest motorised session in range ${sessions.map((s) => s.localDate).sort().pop()}` : 'No motorised session in range',
      coverage: `${sessions.length} sessions · ${loadDisplay.coverageText} · ${hrSessions.length} with HR · ${zoneSessions.length} with zones`,
      limitations: [
        'Recorded motorised distance is never treated as human-powered distance or pace.',
        'Unrated effort stays unknown, never zero.',
        'Provider training load is not merged into session RPE load.',
      ],
      missing: [
        sessions.length === 0 ? 'No motorised sessions in range.' : '',
        sessions.length && recordedDistanceM === 0 ? 'No recorded motorised distance.' : '',
        sessions.length && zoneMinutes == null ? 'No recorded motorised HR zones.' : '',
      ],
    }),
  };
}

// ── 9. Consistency ───────────────────────────────────────────────────────────
function buildConsistencyArea(ctx) {
  const { state, range, previous, totals, prevTotals, buckets, program, todayISO, tz, index } = ctx;
  let plan = null;
  try {
    plan = buildPlanAnalytics({ state, program, now: new Date(`${todayISO}T12:00:00Z`), tz, weekNumber: state?.currentWeek ? Number(state.currentWeek) : null });
  } catch { plan = null; }
  const planAvailable = !!plan?.available;
  const weeksInRange = planAvailable ? (plan.weeks || []).filter((week) => week.weekStart <= range.endISO && week.weekEnd >= range.startISO) : [];
  const sumPlan = (key) => weeksInRange.reduce((sum, week) => sum + (Number(week[key]) || 0), 0);
  const planned = sumPlan('planned');
  const due = sumPlan('due');
  const loggedPlanned = sumPlan('logged');
  const finished = sumPlan('finished');
  const missed = sumPlan('missed');
  const skipped = sumPlan('skipped');
  const moved = sumPlan('moved');
  const upcoming = sumPlan('upcoming');
  const adherencePct = due > 0 ? Math.round((loggedPlanned / due) * 100) : null;
  const extraActivities = Math.max(0, totals.sessionCount - loggedPlanned);
  const blocks = planAvailable ? (plan.blocks || []).map((block) => ({ ...block, active: Number(plan.currentWeek) >= block.from && Number(plan.currentWeek) <= block.to })) : [];
  const plannedWeeks = planAvailable ? weeksInRange : [];
  const prevPlan = previous && planAvailable ? (plan.weeks || []).filter((week) => week.weekStart <= previous.endISO && week.weekEnd >= previous.startISO) : [];
  const prevDue = prevPlan.reduce((sum, week) => sum + (Number(week.due) || 0), 0);
  const prevLogged = prevPlan.reduce((sum, week) => sum + (Number(week.logged) || 0), 0);
  const prevAdherence = prevDue > 0 ? Math.round((prevLogged / prevDue) * 100) : null;
  const points = buckets.map((bucket) => {
    const sessions = totals.sessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const activeDates = new Set(sessions.map((session) => session.localDate));
    const bucketWeeks = plannedWeeks.filter((week) => week.weekStart <= bucket.endISO && week.weekEnd >= bucket.startISO);
    const bucketDue = bucketWeeks.reduce((sum, week) => sum + (Number(week.due) || 0), 0);
    const bucketLogged = bucketWeeks.reduce((sum, week) => sum + (Number(week.logged) || 0), 0);
    const bucketMissed = bucketWeeks.reduce((sum, week) => sum + (Number(week.missed) || 0), 0);
    const bucketSkipped = bucketWeeks.reduce((sum, week) => sum + (Number(week.skipped) || 0), 0);
    const bucketMoved = bucketWeeks.reduce((sum, week) => sum + (Number(week.moved) || 0), 0);
    const bucketExtra = Math.max(0, sessions.length - bucketLogged);
    const pct = bucketDue > 0 ? Math.round((bucketLogged / bucketDue) * 100) : null;
    const isFuture = bucket.startISO > todayISO;
    return point(isFuture ? null : pct, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture ? '—' : bucketDue > 0 ? `${pct}% adherence` : 'No due sessions',
      missingText: isFuture ? 'Future period — no planned sessions yet' : bucketDue > 0 ? '' : 'No planned sessions due in this period',
      value2: bucketLogged, display2: `${bucketLogged}/${bucketDue} planned logged`,
      value3: sessions.length, display3: `${sessions.length} total session${sessions.length === 1 ? '' : 's'} · ${activeDates.size} active day${activeDates.size === 1 ? '' : 's'}`,
      detail: {
        title: bucket.fullLabel,
        lines: [
          isFuture ? 'Future period — no adherence recorded yet' : bucketDue > 0 ? `${bucketLogged} of ${bucketDue} due planned sessions logged (${pct}%)` : 'No planned sessions due in this period',
          `Missed ${bucketMissed} · skipped ${bucketSkipped} · moved ${bucketMoved} · extra/unlinked activities ${bucketExtra}`,
          `${sessions.length} recorded sessions across ${activeDates.size} active days`,
        ],
        rows: sessions.map((session) => ({ label: `${session.title} · ${fmtDate(session.localDate)}`, value: session.category, note: `${Number(session.durationSec) > 0 ? `${Math.round((session.durationSec || 0) / 60)} min` : 'Duration unknown'}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}` })),
        sessionIds: sessions.map((session) => session.id),
        weekRows: bucketWeeks.map((week) => ({ week: week.weekNumber, planned: week.planned, due: week.due, logged: week.logged, finished: week.finished, missed: week.missed, skipped: week.skipped, moved: week.moved, adherencePct: week.adherencePct })),
      },
    });
  });
  const previousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const prevSessions = (prevTotals?.sessions || []).filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const prevActiveDates = new Set(prevSessions.map((session) => session.localDate));
    const bucketWeeks = prevPlan.filter((week) => week.weekStart <= bucket.endISO && week.weekEnd >= bucket.startISO);
    const bucketDue = bucketWeeks.reduce((sum, week) => sum + (Number(week.due) || 0), 0);
    const bucketLogged = bucketWeeks.reduce((sum, week) => sum + (Number(week.logged) || 0), 0);
    const bucketMissed = bucketWeeks.reduce((sum, week) => sum + (Number(week.missed) || 0), 0);
    const bucketSkipped = bucketWeeks.reduce((sum, week) => sum + (Number(week.skipped) || 0), 0);
    const bucketMoved = bucketWeeks.reduce((sum, week) => sum + (Number(week.moved) || 0), 0);
    const bucketExtra = Math.max(0, prevSessions.length - bucketLogged);
    const pct = bucketDue > 0 ? Math.round((bucketLogged / bucketDue) * 100) : null;
    return previousPoint(pct, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: bucketDue > 0 ? `${pct}% adherence` : 'No due sessions',
      missingText: bucketDue > 0 ? '' : 'No planned sessions due in previous period',
      value2: bucketLogged, display2: `${bucketLogged}/${bucketDue} planned logged`,
      value3: prevSessions.length, display3: `${prevSessions.length} total session${prevSessions.length === 1 ? '' : 's'} · ${prevActiveDates.size} active day${prevActiveDates.size === 1 ? '' : 's'}`,
      detail: {
        title: bucket.fullLabel,
        lines: [
          bucketDue > 0 ? `${bucketLogged} of ${bucketDue} due planned sessions logged (${pct}%)` : 'No planned sessions due in this previous period',
          `Missed ${bucketMissed} · skipped ${bucketSkipped} · moved ${bucketMoved} · extra/unlinked activities ${bucketExtra}`,
          `${prevSessions.length} sessions across ${prevActiveDates.size} active days`,
        ],
        rows: prevSessions.map((session) => ({ label: `${session.title} · ${fmtDate(session.localDate)}`, value: session.category, note: `${Math.round((session.durationSec || 0) / 60)} min${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}` })),
        sessionIds: prevSessions.map((session) => session.id),
      },
    });
  }).filter(Boolean);
  const activeDayCount = totals.activeDays;
  const daysInRange = range.days || inclusiveDays(range.startISO, range.endISO);
  const planPrimaryAvailable = planAvailable && (adherencePct != null || due > 0);
  // When there is no plan (or no due sessions), the hero and comparison are
  // activity days. Keep chart/legend/readout on that same selected metric
  // instead of rendering an all-gap adherence chart beside an activity hero.
  const activityPoints = buckets.map((bucket) => {
    const sessions = totals.sessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const activeDays = new Set(sessions.map((session) => session.localDate)).size;
    const isFuture = bucket.startISO > todayISO;
    const facts = durationFacts(sessions);
    const minutes = sessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    return point(isFuture || sessions.length === 0 ? null : activeDays, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture || sessions.length === 0 ? '—' : `${activeDays} active day${activeDays === 1 ? '' : 's'}`,
      missingText: isFuture ? 'Future period — no activity yet' : sessions.length > 0 ? '' : 'No recorded activity in this period',
      value2: sessions.length || null, display2: sessions.length ? `${sessions.length} session${sessions.length === 1 ? '' : 's'}` : '—',
      value3: facts.known ? round1(minutes) : null,
      detail: {
        title: bucket.fullLabel,
        lines: [
          sessions.length ? `${activeDays} active day${activeDays === 1 ? '' : 's'} across ${sessions.length} recorded session${sessions.length === 1 ? '' : 's'}` : 'No recorded activity in this period',
          sessions.length
            ? (facts.known ? `${formatDurationMinutes(minutes)} recorded training time${facts.unknown ? ` · ${facts.unknown} duration unknown` : ''}` : `Duration unknown for ${facts.total} recorded session${facts.total === 1 ? '' : 's'} — no training time claimed`)
            : 'No training time recorded',
        ],
        rows: sessions.map((session) => ({ label: `${session.title} · ${fmtDate(session.localDate)}`, value: Number(session.durationSec) > 0 ? `${Math.round((session.durationSec || 0) / 60)} min` : 'Duration unknown', note: session.rpe != null ? `RPE ${session.rpe}` : 'Effort unknown' })),
        sessionIds: sessions.map((session) => session.id),
      },
    });
  });
  const activityPreviousPoints = (ctx.previousBuckets || []).map((bucket) => {
    if (!bucket) return null;
    const prevSessions = (prevTotals?.sessions || []).filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const activeDays = new Set(prevSessions.map((session) => session.localDate)).size;
    return previousPoint(prevSessions.length ? activeDays : null, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, dateISO: bucket.dateISO || null,
      label: bucket.label, fullLabel: bucket.fullLabel,
      display: prevSessions.length ? `${activeDays} active day${activeDays === 1 ? '' : 's'}` : '—',
      missingText: prevSessions.length ? '' : 'No recorded activity in previous period',
      value2: prevSessions.length || null, display2: prevSessions.length ? `${prevSessions.length} session${prevSessions.length === 1 ? '' : 's'}` : '—',
    });
  }).filter(Boolean);
  const activityComparison = makePresenceComparison({
    currentValue: activeDayCount, previousValue: prevTotals?.activeDays ?? 0,
    currentPresent: totals.sessionCount > 0, previousPresent: (prevTotals?.sessionCount ?? 0) > 0,
    hasPrevious: !!previous, kind: 'sum', unit: 'days',
    noCurrentText: 'No recorded activity in this period',
    noPreviousText: 'No recorded activity in previous period',
    noBothText: 'No recorded activity in either period',
  });
  const adherenceComparison = makePresenceComparison({
    currentValue: adherencePct, previousValue: prevAdherence,
    currentPresent: adherencePct != null, previousPresent: prevAdherence != null,
    hasPrevious: !!previous, kind: 'average', unit: '%',
    noCurrentText: 'No planned sessions due in this period',
    noPreviousText: 'No planned sessions due in previous period',
    noBothText: 'No planned sessions due in either period',
  });
  const consistencyActivityEmptyHeadline = 'No recorded activity in this range';
  const consistencyPlanEmptyHeadline = 'No planned sessions recorded in this range';
  const chart = makeChart(planPrimaryAvailable ? {
    id: 'consistency-adherence', title: 'Plan adherence & activity',
    description: 'Adherence is logged planned sessions divided by due planned occurrences — never a fixed five-session target. Periods with no due sessions are gaps, not 0%. Dashed line is the equal-length previous period.',
    points, series: [
      { id: 'adherence', label: 'Plan adherence', unit: '%', format: 'percent', axis: 'primary', field: 'value' },
      { id: 'planned', label: 'Logged / due', unit: 'sessions', format: 'number', axis: 'readout', field: 'value2' },
      { id: 'activities', label: 'Total sessions', unit: 'sessions', format: 'number', axis: 'readout', field: 'value3' },
    ],
    unitLabel: '%', yLabel: 'Adherence (%)', xLabel: 'Period',
    comparison: previous ? adherenceComparison : null,
    previous: previous ? { ...previousRangeMeta(previous), points: previousPoints } : null,
    emptyHeadline: consistencyPlanEmptyHeadline,
  } : {
    id: 'consistency-activity', title: 'Active days & sessions',
    description: 'Active days per period from recorded sessions. Periods with no recorded activity are gaps, not zero; dashed line is the equal-length previous period.',
    points: activityPoints, series: [
      { id: 'activeDays', label: 'Active days', unit: 'days', format: 'number', axis: 'primary', field: 'value' },
      { id: 'sessions', label: 'Sessions', unit: 'sessions', format: 'number', axis: 'readout', field: 'value2' },
    ],
    unitLabel: 'days', yLabel: 'Active days', xLabel: 'Period',
    comparison: activityComparison,
    previous: previous ? { ...previousRangeMeta(previous), points: activityPreviousPoints } : null,
    emptyHeadline: consistencyActivityEmptyHeadline,
  });
  const plannedWeekRows = plannedWeeks.map((week) => ({
    label: `Week ${week.weekNumber} · ${fmtDate(week.weekStart)} – ${fmtDate(week.weekEnd)}`,
    value: week.adherencePct != null ? `${week.adherencePct}% adherence` : 'No due sessions',
    note: `${week.logged}/${week.due} due logged · ${week.finished} finished · ${week.missed} missed · ${week.skipped} skipped · ${week.moved} moved${week.isCurrent ? ' · current partial week' : ''}`,
  }));
  const metrics = [
    { label: 'Plan adherence', value: planAvailable ? (adherencePct != null ? `${adherencePct}%` : 'No due sessions') : 'No active plan', note: planAvailable ? `${loggedPlanned} logged of ${due} due occurrences` : 'Plan analytics unavailable without an active program' },
    { label: 'Planned occurrences', value: planAvailable ? `${planned} planned · ${due} due` : '—', note: planAvailable ? `${finished} finished · ${upcoming} upcoming` : 'No active plan' },
    { label: 'Missed / skipped / moved', value: planAvailable ? `${missed} missed · ${skipped} skipped · ${moved} moved` : '—', note: 'Kept distinct; never collapsed into a completed day' },
    { label: 'Extra / unlinked activities', value: fmtNumber(extraActivities), note: 'Recorded sessions beyond logged planned occurrences; consistency still counts them as activity' },
    { label: 'Active days', value: totals.sessionCount > 0 ? `${activeDayCount} of ${daysInRange}` : 'No sessions', note: totals.sessionCount > 0 ? `${totalPct(activeDayCount, daysInRange)}% of calendar days in range` : 'No recorded sessions in this range' },
    { label: 'Blocks & deloads', value: program ? (blocks.find((block) => block.active)?.label || program.name || 'Active plan') : 'No active plan', note: program ? `${blocks.length} phase block${blocks.length === 1 ? '' : 's'}${program.weeklyVolModifiers?.[String(state?.currentWeek || '1')]?.deload ? ' · current week deload' : ''}` : 'No plan context' },
  ];
  const hasRecordedActivity = totals.sessionCount > 0;
  const consistencyDefaultHeadline = planPrimaryAvailable
    ? `${adherencePct}%`
    : hasRecordedActivity
      ? `${activeDayCount} day${activeDayCount === 1 ? '' : 's'}`
      : 'No active days recorded';
  const consistencyActions = [
    planPrimaryAvailable
      ? { label: 'Plan adherence vs previous period', ...adherenceComparison }
      : { label: 'Active days vs previous period', ...activityComparison },
    { label: 'Sessions vs previous period', ...makePresenceComparison({
      currentValue: totals.sessionCount, previousValue: prevTotals?.sessionCount ?? 0,
      currentPresent: totals.sessionCount > 0, previousPresent: (prevTotals?.sessionCount ?? 0) > 0,
      hasPrevious: !!previous, kind: 'sum',
      noCurrentText: 'No recorded sessions in this period',
      noPreviousText: 'No recorded sessions in previous period',
      noBothText: 'No recorded activity in either period',
    }) },
    ...(planPrimaryAvailable ? [{ label: 'Active days vs previous period', ...activityComparison }] : []),
  ];
  return {
    id: 'consistency', label: 'Consistency',
    headline: consistencyDefaultHeadline,
    headlineLabel: planPrimaryAvailable ? `Adherence · ${rangeLabel(ctx)}` : `Active days · ${rangeLabel(ctx)}`,
    summary: planPrimaryAvailable
      ? `${adherencePct}% adherence (${loggedPlanned}/${due} due) · ${missed} missed · ${skipped} skipped · ${moved} moved · ${activeDayCount} active days · ${extraActivities} extra activities`
      : hasRecordedActivity
        ? `${planAvailable ? 'No due planned occurrences' : 'No active plan adherence'} · ${activeDayCount} active days across ${totals.sessionCount} sessions`
        : 'No recorded activity or active plan in this range — no adherence or active-day count to show as a result.',
    metrics,
    comparisons: consistencyActions,
    details: plannedWeekRows,
    charts: [chart], chart,
    tables: [
      { title: 'Program weeks in range', empty: 'No program weeks overlap this range.', rows: plannedWeekRows },
      { title: 'Block & deload context', empty: 'No active program blocks to show.', rows: blocks.map((block) => ({ label: block.label || `Block ${block.from}–${block.to}`, value: `${block.planned || 0} planned · ${block.logged || 0} logged · ${block.missed || 0} missed`, note: `${fmtDate(/** @type {any} */ (block).startISO || '')}` })) },
    ],
    planAvailable, adherencePct, planned, due, loggedPlanned, finished, missed, skipped, moved, upcoming, extraActivities, blocks,
    insights: [
      'Adherence = logged planned occurrences ÷ due eligible planned occurrences in the canonical plan analytics rows; a fixed five-session denominator is never used.',
      'Missed, skipped and moved planned occurrences remain distinct; moved sessions are not counted as missed.',
      'Extra/unlinked activities count as activity/consistency but not as planned-session adherence.',
      'Deload and phase blocks come from the active plan context; partial current weeks are labelled and upcoming sessions are not missed.',
    ],
    empty: totals.sessionCount === 0 && !planAvailable,
    emptyHeadline: planPrimaryAvailable ? consistencyPlanEmptyHeadline : consistencyActivityEmptyHeadline,
    emptyNote: 'Try another range. No activity or plan history was recorded in this period; zero counts are not substituted for missing data.',
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'programs/plan-analytics.js · activities/accounting.js · programs/plan-dates.js',
      calculation: 'Plan counts are summed from canonical plan-analytics week rows overlapping the selected range. Adherence = logged planned sessions ÷ due planned sessions where due > 0; no fixed denominator. Active days/sessions come from canonical activity accounting.',
      aggregate: 'Sum of planned/due/logged/missed/skipped/moved and canonical sessions; percentage adherence computed only when due > 0.',
      freshness: planAvailable ? `Plan analytics through ${plan.today || todayISO}` : 'No active plan',
      coverage: planAvailable ? `${plannedWeeks.length} program weeks overlapping range` : 'No active plan',
      limitations: [
        'Unlinked manual activities do not satisfy planned occurrences; they count as extra activity.',
        'Upcoming sessions in a partial current week are not missed.',
        'Deload/phase labels come from the active plan context.',
      ],
      missing: [
        !planAvailable ? 'No active program — plan adherence unavailable.' : '',
        !planAvailable && totals.sessionCount === 0 ? 'No recorded sessions in range.' : '',
        planAvailable && due === 0 ? 'No due planned sessions in range.' : '',
      ],
    }),
  };
}
function totalPct(part, total) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

// ── Public entry point ───────────────────────────────────────────────────────
export function buildAnalyticsModel(state, options = {}) {
  const todayISO = localDayKey(options.todayISO || new Date()) || localDayKey(new Date());
  const tz = options.tz;
  const weekStartDay = state?.settings?.weekStartDay === 'sun' ? 'sun' : 'mon';
  const normalizedOptions = {
    todayISO,
    tz,
    weekStartDay,
    rangeSpec: options.range || '30d',
    anchorOffset: Number(options.anchorOffset) || 0,
    exercise: options.exercise || '',
    muscle: options.muscle || '',
    recoveryMetric: options.recoveryMetric || 'sleepHours',
    metric: options.metric || options.strengthMetric || '',
    reps: options.reps ?? options.strengthRepTarget ?? null,
    goalId: options.goalId ?? options.strengthGoalId ?? null,
  };
  const ctx = buildContext(state, normalizedOptions);
  const { range, previous, resolved, totals, buckets } = ctx;
  const modules = state?.settings?.modules || {};
  const moduleOff = {
    running: modules.running === false,
    recovery: modules.recovery === false,
    health: modules.health === false,
    fasting: modules.fasting === false,
    hybridTraining: state?.settings?.hybridTraining === false,
  };
  const areaFactories = {
    overview: () => buildOverviewArea(ctx),
    strength: () => buildStrengthArea(ctx, normalizedOptions),
    load: () => buildLoadArea(ctx),
    conditioning: () => buildConditioningArea(ctx),
    running: () => buildRunningArea(ctx),
    recovery: () => buildRecoveryArea(ctx, normalizedOptions),
    body: () => buildBodyArea(ctx),
    motorsport: () => buildMotorsportArea(ctx),
    consistency: () => buildConsistencyArea(ctx),
  };
  const areaCache = new Map();
  const buildArea = (id) => {
    if (!areaFactories[id]) return null;
    if (!areaCache.has(id)) areaCache.set(id, areaFactories[id]());
    return areaCache.get(id);
  };
  const gateDisabled = (entry) => entry.gate === 'running' ? moduleOff.running
    : entry.gate === 'recovery' ? (moduleOff.recovery || moduleOff.health) : false;
  const gateReason = (entry) => entry.gate === 'running' ? 'Running module is off in Settings'
    : entry.gate === 'recovery' ? 'Recovery or Health module is off in Settings' : null;
  // `areas` remains API-compatible for callers that read another area, but
  // each area is evaluated only when accessed. Rendering one Analytics area
  // never runs the other eight expensive projections.
  const areas = {};
  for (const entry of ANALYTICS_AREAS) {
    Object.defineProperty(areas, entry.id, {
      enumerable: true,
      configurable: false,
      get() { return buildArea(entry.id); },
    });
  }
  const areaList = ANALYTICS_AREAS.map((entry) => {
    const disabled = gateDisabled(entry);
    const meta = {
      id: entry.id, label: entry.label, icon: entry.icon,
      gate: entry.gate, disabled,
      disabledReason: disabled ? gateReason(entry) : null,
    };
    Object.defineProperties(meta, {
      headline: { enumerable: true, get() { return disabled ? 'Module off' : buildArea(entry.id).headline; } },
      headlineLabel: { enumerable: true, get() { return disabled ? gateReason(entry) : buildArea(entry.id).headlineLabel; } },
      summary: { enumerable: true, get() { return disabled ? 'This analytics area is gated by a disabled feature module. Enable it in Settings; no data was deleted.' : buildArea(entry.id).summary; } },
      empty: { enumerable: true, get() { return disabled ? false : buildArea(entry.id).empty; } },
      partial: { enumerable: true, get() { return disabled ? ctx.resolved.partial : buildArea(entry.id).partial; } },
      available: { enumerable: true, get() { return !disabled; } },
    });
    return meta;
  });
  const selectedAreaId = ANALYTICS_AREAS.some((entry) => entry.id === options.area) ? options.area : 'overview';
  const selectedMeta = areaList.find((entry) => entry.id === selectedAreaId) || areaList[0];
  const selectedBase = buildArea(selectedAreaId);
  const selectedArea = selectedMeta.disabled
    ? {
      ...selectedBase,
      disabled: true, disabledReason: selectedMeta.disabledReason, empty: true,
      summary: selectedMeta.summary, headline: 'Module off', headlineLabel: selectedMeta.disabledReason,
      charts: [], chart: null, metrics: [], comparisons: [], details: [], tables: [], insights: [],
    }
    : selectedBase;
  const meta = {
    todayISO, tz: tz || null, weekStartDay, rangeSpec: range.spec, anchorOffset: normalizedOptions.anchorOffset,
    selectedArea: selectedAreaId, generatedFor: 'OpenHybrid Athlete Dashboard 0.42 production',
  };
  Object.defineProperties(meta, {
    exercise: { enumerable: true, get() { return buildArea('strength').selectedExercise; } },
    muscle: { enumerable: true, get() { return buildArea('strength').muscleMap.selectedId; } },
    recoveryMetric: { enumerable: true, get() { return buildArea('recovery').selectedMetric; } },
    strengthMetric: { enumerable: true, get() { return buildArea('strength').selectedMetric || null; } },
  });
  return {
    meta,
    range, previous, resolved, periodNote: resolved.periodNote, partial: resolved.partial,
    rangeOptions: ANALYTICS_RANGE_OPTIONS,
    canGoNext: resolved.canGoNext, canGoPrevious: resolved.canGoPrevious, anchorOffset: resolved.anchorOffset,
    areas, areaList, selectedAreaId, selectedArea,
    modules: moduleOff,
    totals,
  };
}

export function analyticsRangeSummaryText(range) {
  if (!range) return '';
  return `${range.startISO || 'All time'} – ${range.endISO}`;
}
