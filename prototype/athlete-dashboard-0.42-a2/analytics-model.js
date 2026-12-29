// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 Phase A.2 — Analytics read model
// -----------------------------------------------------------------------------
// Pure, read-only composition for the nine Analytics areas over the canonical
// 0.41.2 owners. No DOM, no storage writes, no state mutation and no parallel
// formula beyond documented view aggregates of canonical owner rows.
// =============================================================================
import {
  addDaysISO, formatWeekRange, localDayKey, daysBetween,
} from '../../js/dates.js';
import { buildActivityAccounting } from '../../js/activities/accounting.js';
import {
  activitySubtypeLabel, activityTypeLabel,
} from '../../js/activities/classification.js';
import {
  validateCustomRange, previousRange, inRange,
} from '../../js/analytics/ranges.js';
import { weekStartOf, weekdayKeyOf, indexSlotsByDate } from '../../js/analytics/weekly-aggregate.js';
import { buildRangeSummary } from '../../js/analytics/range-summary.js';
import { buildRecordIndex } from '../../js/strength/pr-index.js';
import { buildExerciseDetailModel } from '../../js/analytics/exercise-detail.js';
import { exercisePerformanceHistory } from '../../js/workout/exercise-history.js';
import { activeSetupContext } from '../../js/analytics/comparability.js';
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
  buildStrengthGoalModel, buildLiftOptions, buildTodayPerformanceIndicators,
  canonicalRangeTotals, loadDisplaySummary, compareKnownLoad, formatDurationMinutes,
  formatPace, formatDistanceKm, formatWeightValue, formatSleepHoursMinutes,
} from './dashboard-model.js';
import { MUSCLE_LABELS, MUSCLE_GROUPS } from '../../js/analytics/calculations/volume-landmarks.js';
import { muscleCreditsForExercise } from '../../js/exercises/catalog.js';
import { isCompletedSet, isWarmupSet } from '../../js/set-utils.js';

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
  { id: '7d', label: '7D', longLabel: 'Last 7 days' },
  { id: '30d', label: '30D', longLabel: 'Last 30 days' },
  { id: '3m', label: '3M', longLabel: 'Last 3 months' },
  { id: '1y', label: '1Y', longLabel: 'Last 1 year' },
  { id: 'all', label: 'All', longLabel: 'All time' },
  ...COMPLETED_WEEK_RANGES.map((entry) => ({ id: entry.id, label: entry.label, longLabel: entry.longLabel })),
  { id: 'custom', label: 'Custom', longLabel: 'Custom dates' },
]);

const DAY_MS = 86400000;
const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const int = (value) => Math.round(Number(value) || 0);
const fmtNumber = (value) => int(value).toLocaleString('en-AU');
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
    const id = ['7d', '30d', '3m', '1y', 'all'].includes(String(spec)) ? String(spec) : '30d';
    const earliest = earliestISO ? localDayKey(earliestISO) : null;
    const { resolveRange } = { resolveRange: null };
    void resolveRange;
    // Standard ranges are resolved here so anchor offsets can shift the whole
    // window without changing canonical range vocabulary. 7d is rolling days;
    // 30d/3m/1y can be historical with previous/next/latest.
    let days = id === '7d' ? 7 : id === '30d' ? 30 : id === '3m' ? 90 : id === '1y' ? 365 : null;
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
  const previous = previousRange(range);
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
    return {
      hasPrevious: true, isComparable: false, direction: result.direction || 'none',
      current, previous, text: result.message || 'Not enough previous data to compare',
      kind,
    };
  }
  const favourable = lowerIsBetter ? result.absoluteChange < 0 : result.absoluteChange > 0;
  const text = result.percentageChange === 0
    ? 'Unchanged vs previous period'
    : `${result.percentageChange > 0 ? '+' : ''}${result.percentageChange}% vs previous period${unit ? ` (${unit})` : ''}`;
  return {
    hasPrevious: true,
    isComparable: true,
    direction: result.direction,
    percentageChange: result.percentageChange,
    absoluteChange: result.absoluteChange,
    favourable,
    text,
    current,
    previous,
    kind,
  };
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
  lowerIsBetter = false, emptyHeadline = 'No data in this range',
}) {
  const hasData = points.some((point) => point.value != null || (point.value2 != null));
  return {
    id, title, description, points, series, unitLabel, yLabel, xLabel, comparison, details,
    drilldownLabel, lowerIsBetter, hasData, emptyHeadline,
    gaps: points.filter((point) => point.value == null).length,
  };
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
    activityId: fields.activityId,
    sessionIds: fields.sessionIds || [],
    detail: fields.detail || { title: fields.fullLabel || fields.label || '', lines: [], rows: [] },
  };
}

// ── Shared range context ─────────────────────────────────────────────────────
function buildContext(state, options) {
  const { todayISO, tz, rangeSpec, anchorOffset, weekStartDay } = options;
  const index = indexSlotsByDate(state, { tz });
  const accounting = buildActivityAccounting(state, { throughDate: todayISO, tz, index });
  const allSessions = accounting.sessions || [];
  const earliestISO = allSessions.map((session) => session.localDate).filter(Boolean).sort()[0]
    || state?.bodyWeightLog?.map((entry) => entry?.date).filter(Boolean).sort()[0]
    || null;
  const resolved = resolveAnalyticsRange(rangeSpec, todayISO, { tz, weekStartDay, anchorOffset, earliestISO });
  const { range, previous } = resolved;
  const totals = canonicalRangeTotals(accounting, range);
  const prevTotals = previous ? canonicalRangeTotals(accounting, previous) : null;
  const summary = buildRangeSummary(state, { range, index });
  const previousSummary = previous ? buildRangeSummary(state, { range: previous, index }) : null;
  const recordIndex = buildRecordIndex(state, { feedLimit: 60 });
  const goals = buildStrengthGoalModel(state, todayISO, recordIndex);
  const liftOptions = buildLiftOptions(recordIndex, goals);
  const program = Array.isArray(state?.customPrograms)
    ? state.customPrograms.find((entry) => entry?.id === state?.activeProgramId) || null
    : null;
  const hybridLoad = buildHybridTrainingLoad(state, { todayISO, tz });
  const baseline = buildLoadBaselineEvidence(state, { throughDate: todayISO, index, tz });
  const readinessSnapshot = buildReadinessSnapshot(state, { todayISO, tz, index });
  const brief = buildRecoveryBrief(readinessSnapshot, state, { todayISO });
  return {
    state, options, todayISO, tz, weekStartDay: weekStartDay === 'sun' ? 'sun' : 'mon',
    index, accounting, allSessions, resolved, range, previous, totals, prevTotals, summary, previousSummary,
    recordIndex, goals, liftOptions, program, hybridLoad, baseline, readinessSnapshot, brief, buckets: bucketList(range),
  };
}

// ── 1. Overview ──────────────────────────────────────────────────────────────
function buildOverviewArea(ctx) {
  const { state, accounting, range, previous, totals, prevTotals, summary, previousSummary, buckets, recordIndex, goals, todayISO } = ctx;
  const categoryLabel = {
    strength: 'Strength', running: 'Running', walking: 'Walking', conditioning: 'Conditioning',
    endurance: 'Endurance', motorised: 'Motorsport', mindBody: 'Mind-body', other: 'Other',
  };
  const mixOrder = ['strength', 'conditioning', 'running', 'walking', 'endurance', 'motorised', 'mindBody', 'other'];
  const mixRows = mixOrder.map((category) => {
    const bucket = totals.categories[category] || {};
    const prev = prevTotals?.categories?.[category] || {};
    return {
      category,
      label: categoryLabel[category] || category,
      minutes: round1(bucket.minutes || 0),
      sessions: int(bucket.sessions || 0),
      loadKnown: round1(bucket.load || 0),
      ratedMinutes: round1(bucket.ratedMin || 0),
      unratedMinutes: round1(bucket.unratedMin || 0),
      sharePct: totals.totalMinutes > 0 ? Math.round(((Number(bucket.minutes) || 0) / totals.totalMinutes) * 1000) / 10 : 0,
      previousMinutes: round1(prev.minutes || 0),
    };
  }).filter((row) => row.minutes > 0 || row.sessions > 0);

  const points = buckets.map((bucket) => {
    const bucketSessions = totals.sessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const bucketDays = accounting.daily.filter((row) => row.date >= bucket.startISO && row.date <= bucket.endISO);
    const time = bucketSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const known = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const unknown = bucketSessions.filter((session) => !(session.rpe != null && Number(session.durationSec) > 0));
    const knownLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const isFuture = bucket.startISO > todayISO;
    const volume = bucketDays.reduce((sum, row) => sum + (Number(row.categories?.strength?.min) || 0), 0);
    const sessionList = bucketSessions.map((session) => ({
      id: session.id, title: session.title, date: session.localDate,
      minutes: Math.round((Number(session.durationSec) || 0) / 60),
      rated: session.rpe != null, rpe: session.rpe, load: session.rpe != null && Number(session.durationSec) > 0 ? round1(session.load) : null,
      category: session.category,
    }));
    return point(isFuture ? null : round1(time), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture ? '—' : formatDurationMinutes(time),
      value2: known.length > 0 ? round1(knownLoad) : (bucketSessions.length > 0 ? null : 0),
      display2: bucketSessions.length === 0 ? '0 pts (no sessions)' : known.length > 0 ? `${fmtNumber(knownLoad)} pts known${unknown.length ? ` · ${unknown.length} unrated` : ''}` : 'Load unknown (unrated)',
      value3: bucketSessions.length,
      display3: `${bucketSessions.length} session${bucketSessions.length === 1 ? '' : 's'}`,
      sessionIds: bucketSessions.map((session) => session.id),
      detail: {
        title: bucket.fullLabel,
        lines: [
          `${isFuture ? 'Future bucket' : `Training time ${formatDurationMinutes(time)}`} · ${bucketSessions.length} session${bucketSessions.length === 1 ? '' : 's'}`,
          bucketSessions.length
            ? `${known.length} rated · ${unknown.length} unrated · ${known.length ? `${fmtNumber(knownLoad)} pts known` : 'effort unknown'}`
            : 'No sessions recorded in this bucket',
          `Strength category duration ${formatDurationMinutes(volume)}`,
        ],
        rows: sessionList,
        sessionIds: bucketSessions.map((session) => session.id),
      },
    });
  });

  const timeComparison = makeComparison(totals.totalMinutes, prevTotals?.totalMinutes ?? null, { kind: 'sum', unit: 'minutes' });
  const sessionsComparison = makeComparison(totals.sessionCount, prevTotals?.sessionCount ?? null, { kind: 'sum' });
  const volumeComparison = makeComparison(summary.volumeKg, previousSummary?.volumeKg ?? null, { kind: 'sum', unit: 'kg' });
  const setsComparison = makeComparison(summary.workingSets, previousSummary?.workingSets ?? null, { kind: 'sum' });
  const loadComparison = prevTotals ? compareKnownLoad(totals, prevTotals) : { hasPrevious: false, direction: 'none', text: 'No previous period to compare' };
  const loadDisplay = totals.loadDisplay;
  const achievedGoals = goals.filter((goal) => goal.achieved).length;

  const metrics = [
    { label: 'Training time', value: formatDurationMinutes(totals.totalMinutes), note: `${totals.sessionCount} canonical session${totals.sessionCount === 1 ? '' : 's'} · ${totals.activeDays} active day${totals.activeDays === 1 ? '' : 's'}` },
    { label: 'Known load', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
    { label: 'Sessions', value: fmtNumber(totals.sessionCount), note: `${totals.ratedSessions} rated · ${totals.unratedSessions} unrated` },
    { label: 'External volume', value: `${fmtNumber(summary.volumeKg)} kg`, note: `${fmtNumber(summary.workingSets)} working sets · working-set volume only` },
    { label: 'Active days', value: fmtNumber(totals.activeDays), note: `${range.days ? `${Math.round((totals.activeDays / range.days) * 100)}% of ${range.days} days` : 'All-time range'}` },
    { label: 'Strength goals', value: `${achievedGoals} of ${goals.length}`, note: goals.length ? 'Actual rep goals require observed sets; estimated targets use e1RM' : 'No goals set' },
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
        : (goal.currentE1rm != null ? `${Math.round(goal.currentE1rm * 10) / 10} ${goal.unit} est. 1RM` : '—'),
      note: `${goal.statusLabel} · ${goal.goalType === 'actual' ? `target ${goal.targetWeight} ${goal.unit} × ${goal.targetReps}` : `target ${goal.targetE1rm} ${goal.unit} estimated 1RM`}`,
    })),
  ];

  const chart = makeChart({
    id: 'overview-time',
    title: 'Training time',
    description: 'Recorded minutes by bucket; known load and session count are carried in the readout and table. Unrated buckets carry unknown effort, never zero.',
    points,
    series: [
      { id: 'time', label: 'Training time', unit: 'minutes', format: 'minutes', axis: 'primary' },
      { id: 'load', label: 'Known sRPE load', unit: 'pts', format: 'number', axis: 'readout' },
      { id: 'sessions', label: 'Sessions', unit: 'count', format: 'number', axis: 'readout' },
    ],
    unitLabel: 'minutes', yLabel: 'Recorded minutes', xLabel: 'Period',
    comparison: timeComparison,
    emptyHeadline: 'No sessions in this range',
  });

  return {
    id: 'overview', label: 'Overview',
    headline: formatDurationMinutes(totals.totalMinutes),
    headlineLabel: `${range.label} · ${fmtNumber(totals.sessionCount)} sessions`,
    summary: `${formatDurationMinutes(totals.totalMinutes)} across ${totals.sessionCount} sessions · ${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''} (${loadDisplay.coverageText}) · ${fmtNumber(summary.volumeKg)} kg lifted · ${achievedGoals}/${goals.length} goals achieved`,
    metrics, comparisons: meaningfulChanges, details, mixRows, goals, meaningfulChanges,
    charts: [chart], chart,
    tables: [{ title: 'Sport mix', rows: mixRows.map((row) => ({ label: row.label, value: `${formatDurationMinutes(row.minutes)} · ${row.sessions} session${row.sessions === 1 ? '' : 's'} · ${row.sharePct}% of time`, note: row.loadKnown > 0 ? `${fmtNumber(row.loadKnown)} pts known` : (row.minutes > 0 ? 'Load unknown (unrated)' : '') })) }],
    insights: [
      `Training time ${timeComparison.text.toLowerCase()}.`,
      `Known load coverage: ${loadDisplay.coverageText}.`,
      goals.length ? `${achievedGoals} of ${goals.length} strength goals achieved; actual rep goals require observed sets.` : 'No strength goals set.',
      meaningfulChanges.some((row) => row.isComparable) ? 'Comparisons use the equal-length previous window.' : 'No comparable previous period for this range.',
    ],
    empty: totals.sessionCount === 0 && summary.workingSets === 0,
    partial: ctx.resolved.partial,
    periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'activities/accounting.js · analytics/range-summary.js · strength/pr-index.js · workout/exercise-history.js',
      calculation: 'Training time and sessions are sums over canonical sessions; known load is summed only where both RPE and duration exist (unknown otherwise); external volume/working sets come from the canonical range-summary owner; goals from the canonical goal evaluator.',
      aggregate: 'Sum for training time, sessions, known load, external volume, working sets; period-end goal status.',
      freshness: totals.sessions[0]?.localDate ? `Latest session in range ${totals.sessions[0].localDate}` : 'No session in range',
      coverage: `${loadDisplay.coverageText} · ${totals.sessionCount} sessions`,
      limitations: ['sRPE requires both RPE and duration; missing effort stays unknown and is never zero.', 'External volume is logged working-set volume; it is not a total physiological load.'],
      missing: [
        totals.sessionCount === 0 ? 'No sessions in the selected range.' : '',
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
  const { state, range, previous, index, recordIndex, goals, liftOptions, todayISO, tz } = ctx;
  const requested = String(options.exercise || '').trim();
  const fallbackLift = liftOptions.find((option) => option.name === 'Barbell Bench Press')?.name || liftOptions[0]?.name || null;
  const selectedLift = liftOptions.find((option) => option.id === requested || option.name === requested)?.name || fallbackLift;
  const previousRangeSpec = previous ? { id: 'custom', startISO: previous.startISO, endISO: previous.endISO } : null;
  const rangeSpec = { id: 'custom', startISO: range.startISO, endISO: range.endISO };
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
    return {
      id: row.id, label: MUSCLE_LABELS[row.id] || row.id,
      direct: row.direct, indirect: row.indirect, total: row.total,
      exercises: exDetails, workoutIds: row.workoutIds,
      lastDate: workoutDates[workoutDates.length - 1] || null,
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
      calculation: 'Weekly canonical strength-volume rows are summed across calendar weeks overlapping the selected range; a muscle credit >= 1 is direct, < 1 assisting. Sets are completed working sets only; warm-ups excluded.',
      aggregate: 'Sum of canonical set credits over range.',
      freshness: muscleExposure.workouts[0]?.date ? `Latest strength workout in range ${muscleExposure.workouts[0].date}` : 'No strength workouts in range',
      coverage: `${muscleExposure.workouts.length} workouts · ${muscleExposure.totalWorkingSets} working sets · ${muscleRows.length} muscles with credits`,
      limitations: ['Set credits are a transparent heuristic from exercise classification, not measured muscle stimulus or damage.', 'Muscle map geometry is the licensed original body map; heat is derived only from logged working sets.'],
      missing: muscleExposure.workouts.length === 0 ? ['No logged strength working sets in range.'] : [],
    }),
  };

  if (!selectedLift) {
    return {
      id: 'strength', label: 'Strength', headline: 'No lifts yet', headlineLabel: 'No eligible strength sets',
      summary: 'No strength working sets have been logged yet.', metrics: [], comparisons: [], details: [],
      charts: [], chart: null, tables: [], insights: [],
      exerciseOptions: liftOptions, selectedExercise: null, muscleMap, empty: true, partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
      disclosure: disclosure({
        source: 'strength/pr-index.js · analytics/exercise-detail.js · workout/exercise-history.js',
        calculation: 'No strength working sets in the fixture.', aggregate: 'Not available',
        freshness: 'No strength sessions', coverage: '0 sets',
        limitations: ['No comparable strength sets yet.'], missing: ['No eligible lift sets logged.'],
      }),
    };
  }

  let detail = null;
  try {
    detail = buildExerciseDetailModel(state, selectedLift, {
      rangeSpec, metric: 'e1rm', now: new Date(`${range.endISO}T12:00:00Z`),
    });
  } catch { detail = null; }
  let previousDetail = null;
  if (previousRangeSpec) {
    try {
      // Same canonical exercise-detail owner for the equal-length previous
      // window; raw Epley values avoid the whole-kg display rounding drift.
      previousDetail = buildExerciseDetailModel(state, selectedLift, {
        rangeSpec: previousRangeSpec, metric: 'e1rm', now: new Date(`${previous.endISO}T12:00:00Z`),
      });
    } catch { previousDetail = null; }
  }
  const rawE1rmOf = (entry) => {
    const raw = entry?.top?.e1rm != null ? Number(entry.top.e1rm) : Number(entry?.top?.value ?? entry?.e1rm);
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  };
  const setup = activeSetupContext(state, selectedLift);
  const history = exercisePerformanceHistory(state, selectedLift, { setupId: setup.setupId });
  const identity = goals.find((goal) => goal.canonicalLift === selectedLift || goal.rawLift === selectedLift)?.identity
    || liftOptions.find((option) => option.name === selectedLift)?.id || selectedLift;
  const rangeSets = [];
  const rangeHistoryRows = [];
  for (const row of history) {
    if (!row || row.date < range.startISO || row.date > range.endISO) continue;
    rangeHistoryRows.push(row);
    for (const set of row.workingSets || []) {
      if (!isCompletedSet(set) || isWarmupSet(set)) continue;
      const weight = Number.parseFloat(set?.w);
      const reps = Number.parseInt(set?.r, 10);
      if (!(weight > 0) || !(reps > 0)) continue;
      rangeSets.push({ date: row.date, activityId: row.activityId, weight, reps, rir: set.rir ?? null });
    }
  }
  const bestByReps = new Map();
  for (const set of rangeSets) {
    const current = bestByReps.get(set.reps);
    if (!current || set.weight > current.weight || (set.weight === current.weight && set.date > current.date)) {
      bestByReps.set(set.reps, { reps: set.reps, weight: set.weight, date: set.date, activityId: set.activityId });
    }
  }
  const repRows = [...bestByReps.values()].sort((a, b) => a.reps - b.reps);
  const previousSets = previous ? history.filter((row) => row.date >= previous.startISO && row.date <= previous.endISO).flatMap((row) => (row.workingSets || []).filter((set) => isCompletedSet(set) && !isWarmupSet(set))) : [];
  const previousVolumeKg = previousSets.reduce((sum, set) => sum + (Number.parseFloat(set.w) || 0) * (Number.parseInt(set.r, 10) || 0), 0);
  const currentVolumeKg = rangeSets.reduce((sum, set) => sum + set.weight * set.reps, 0);
  const currentReps = rangeSets.reduce((sum, set) => sum + set.reps, 0);
  const detailSessions = detail?.sessions || [];
  const latest = detailSessions[0] || null;
  const best = detail?.rangeBest || detail?.best || null;
  const rawBestValues = detailSessions.map(rawE1rmOf).filter((value) => value != null);
  const bestE1rm = rawBestValues.length ? Math.max(...rawBestValues) : (best ? Number(rawE1rmOf(best) ?? best.e1rm) : null);
  const previousSessionPoints = previousDetail?.sessions || [];
  const previousBestRawValues = previousSessionPoints.map(rawE1rmOf).filter((value) => value != null);
  const previousBestE1rm = previousBestRawValues.length ? Math.max(...previousBestRawValues) : null;
  const weeksSpan = Math.max(1, inclusiveDays(range.startISO, range.endISO) / 7);
  const frequency = rangeHistoryRows.length / weeksSpan;
  const goalRows = goals.filter((goal) => goal.identity === identity || goal.canonicalLift === selectedLift || goal.rawLift === selectedLift);
  const liftIdentity = identity;
  const prEvents = (recordIndex.allEvents || [])
    .filter((event) => {
      const resolved = liftOptions.find((option) => option.name === event.lift);
      const eventIdentity = resolved?.id || event.lift;
      return (eventIdentity === liftIdentity || event.lift === selectedLift) && event.date >= range.startISO && event.date <= range.endISO;
    })
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((event) => ({ date: event.date, e1rm: round1(event.e1rm), previousBest: event.previousBest != null ? round1(event.previousBest) : null, unit: 'kg' }));

  const sessionPoints = detailSessions.slice().reverse().map((entry) => {
    const top = entry.top || {};
    const e1rmRaw = rawE1rmOf(entry) ?? Number(entry.e1rm);
    return point(e1rmRaw, {
      key: `${entry.date}-${entry.activityId || ''}`,
      date: entry.date, dateISO: entry.date, label: shortDate(entry.date), fullLabel: fmtDate(entry.date),
      display: `${Math.round(Number(e1rmRaw) * 10) / 10} kg e1RM`,
      actual: top.weight, reps: top.reps, activityId: entry.activityId,
      value2: top.weight != null ? Number(top.weight) : null,
      display2: top.weight != null ? `${top.weight} kg × ${top.reps ?? '—'}` : '—',
      value3: Number(entry.volume) || null,
      display3: `${fmtNumber(entry.volume || 0)} kg volume`,
      detail: {
        title: `${selectedLift} · ${fmtDate(entry.date)}`,
        lines: [
          `Top working set: ${top.text || `${top.weight ?? '—'} kg × ${top.reps ?? '—'}`}`,
          `Epley estimated 1RM: ${Math.round(Number(e1rmRaw) * 10) / 10} kg (estimate, not a tested max)`,
          `${entry.sets ?? '—'} working sets · ${entry.reps ?? '—'} reps · ${fmtNumber(entry.volume || 0)} kg volume`,
          entry.isPr ? 'Comparable estimated-1RM record event (not a first-ever baseline).' : 'No new comparable record on this date.',
        ],
        rows: (history.find((row) => row.date === entry.date)?.workingSets || []).map((set) => ({
          label: `${set.w ?? '—'} kg × ${set.r ?? '—'}`,
          value: set.rir != null ? `RIR ${set.rir}` : (set.rpe != null ? `RPE ${set.rpe}` : 'Effort not recorded'),
        })),
        activityId: entry.activityId, date: entry.date, exercise: selectedLift,
        sessionIds: entry.activityId ? [entry.activityId] : [],
      },
    });
  });

  let blockReview = null;
  try {
    blockReview = buildBlockReview(state, { todayISO, weeks: 4, program: ctx.program });
  } catch { blockReview = null; }
  const blockSummary = blockReview ? {
    label: `Completed block ${blockReview.startISO} – ${blockReview.endISO}`,
    recordedVolumeKg: blockReview.volumeKg ?? blockReview.recorded?.volumeKg ?? null,
    recordedSessions: blockReview.recorded?.sessions ?? blockReview.sessions ?? null,
    workingSets: blockReview.recorded?.workingSets ?? blockReview.workingSets ?? null,
    previousVolumeKg: blockReview.previousVolumeKg ?? null,
    volumeDeltaPct: blockReview.volumeDeltaPct ?? null,
    observation: blockReview.observation || '',
    notEnoughComparable: blockReview.notEnoughComparable === true,
    nextWeekIsDeload: blockReview.nextWeekIsDeload === true,
  } : null;

  const volumePoints = ctx.buckets.map((bucket) => {
    const sets = rangeSets.filter((set) => set.date >= bucket.startISO && set.date <= bucket.endISO);
    const volume = sets.reduce((sum, set) => sum + set.weight * set.reps, 0);
    const isFuture = bucket.startISO > todayISO;
    return point(isFuture ? null : volume, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture ? '—' : `${fmtNumber(volume)} kg`,
      value2: sets.length, display2: `${sets.length} working set${sets.length === 1 ? '' : 's'}`,
      detail: {
        title: `${selectedLift} · ${bucket.fullLabel}`,
        lines: [isFuture ? 'Future period' : `${fmtNumber(volume)} kg volume across ${sets.length} working sets`],
        rows: sets.map((set) => ({ label: `${fmtDate(set.date)} · ${set.weight} kg × ${set.reps}`, value: set.rir != null ? `RIR ${set.rir}` : '' })),
      },
    });
  });

  const e1rmChart = makeChart({
    id: 'strength-e1rm', title: `${selectedLift} · estimated 1RM`,
    description: 'Epley estimated 1RM by comparable session (estimate, not a tested max). Actual top sets and sets are shown in the readout and tables.',
    points: sessionPoints,
    series: [
      { id: 'e1rm', label: 'Estimated 1RM', unit: 'kg', format: 'weight', axis: 'primary' },
      { id: 'top', label: 'Latest top set', unit: 'kg × reps', format: 'top-set', axis: 'readout' },
    ],
    unitLabel: 'kg', yLabel: 'Estimated 1RM (kg)', xLabel: 'Session date',
    comparison: makeComparison(bestE1rm, previous ? previousBestE1rm : null, { kind: 'best', unit: 'kg' }),
    emptyHeadline: `No ${selectedLift} comparable sets in range`,
  });
  const volumeChart = makeChart({
    id: 'strength-volume', title: `${selectedLift} · working-set volume`,
    description: 'External working-set volume by bucket for the selected lift.',
    points: volumePoints,
    series: [{ id: 'volume', label: 'Volume', unit: 'kg', format: 'weight', axis: 'primary' }, { id: 'sets', label: 'Working sets', unit: 'sets', format: 'number', axis: 'readout' }],
    unitLabel: 'kg', yLabel: 'Volume (kg)', xLabel: 'Period',
    comparison: makeComparison(currentVolumeKg, previous ? round1(previousVolumeKg) : null, { kind: 'sum', unit: 'kg' }),
    emptyHeadline: 'No volume in range',
  });

  const metrics = [
    { label: 'Estimated 1RM', value: bestE1rm != null ? `${Math.round(bestE1rm * 10) / 10} kg` : '—', note: 'Epley estimate from comparable working sets; not a tested maximum' },
    { label: 'Latest top set', value: latest?.top?.text || '—', note: latest ? fmtDate(latest.date) : 'No session in range' },
    { label: 'Volume', value: `${fmtNumber(currentVolumeKg)} kg`, note: `${rangeSets.length} working sets · ${currentReps} reps` },
    { label: 'Frequency', value: `${fmtDecimal(frequency, 1)} / week`, note: `${rangeHistoryRows.length} session${rangeHistoryRows.length === 1 ? '' : 's'} in range` },
    { label: 'Setup bucket', value: detail?.setupContext?.label || setup.label || 'Default / legacy setup', note: detail?.cohortLabel ? `${detail.cohortLabel} · comparisons isolated to this bucket` : 'Comparisons isolated to active setup/convention' },
    { label: 'Goals', value: goalRows.length ? `${goalRows.filter((goal) => goal.achieved).length} of ${goalRows.length} achieved` : 'No goal set', note: goalRows.map((goal) => goal.label).join(' · ') || 'Create goals separately when approved' },
  ];
  const comparisons = [
    { label: 'Estimated 1RM vs previous period', ...e1rmChart.comparison },
    { label: 'Volume vs previous period', ...volumeChart.comparison },
    { label: 'Working sets vs previous period', ...makeComparison(rangeSets.length, previousSets.length, { kind: 'sum' }) },
  ];
  const details = [
    ...goalRows.map((goal) => ({
      label: goal.label,
      value: goal.goalType === 'actual'
        ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps}` : '—')
        : (goal.currentE1rm != null ? `${Math.round(goal.currentE1rm * 10) / 10} ${goal.unit} est. 1RM` : '—'),
      note: `${goal.statusLabel} · ${goal.goalType === 'actual' ? goal.actualNote : 'estimated-strength goal'}`,
    })),
    ...(blockSummary ? [{
      label: blockSummary.label,
      value: blockSummary.recordedVolumeKg != null ? `${fmtNumber(blockSummary.recordedVolumeKg)} kg` : '—',
      note: `${blockSummary.recordedSessions ?? 0} sessions · ${blockSummary.workingSets ?? 0} sets${blockSummary.volumeDeltaPct != null ? ` · ${blockSummary.volumeDeltaPct > 0 ? '+' : ''}${blockSummary.volumeDeltaPct}% vs prior block` : ''} · ${blockSummary.nextWeekIsDeload ? 'next week is deload' : 'block comparison'}`,
    }] : []),
  ];
  const tables = [
    { title: 'Actual best working sets by rep count', columns: ['Reps', 'Best weight', 'Date', 'Source'], rows: repRows.map((row) => ({ label: `${row.reps} rep${row.reps === 1 ? '' : 's'}`, value: `${row.weight} kg`, note: `${fmtDate(row.date)}${row.activityId ? ` · ${row.activityId}` : ''}` })) },
    { title: 'Estimated 1RM record timeline', columns: ['Date', 'e1RM', 'Previous'], rows: prEvents.map((event) => ({ label: fmtDate(event.date), value: `${event.e1rm} kg est.`, note: event.previousBest != null ? `previous ${event.previousBest} kg` : 'No prior comparable best' })) },
    { title: 'Muscle exposure (direct vs indirect)', columns: ['Muscle', 'Credits', 'Context'], rows: muscleMap.tableRows.map((row) => ({ label: row.label, value: row.value, note: row.note })) },
  ];

  return {
    id: 'strength', label: 'Strength',
    headline: bestE1rm != null ? `${Math.round(bestE1rm * 10) / 10} kg est. 1RM` : (latest?.top?.text || '—'),
    headlineLabel: `${selectedLift} · ${range.label}`,
    summary: `${selectedLift}: ${latest?.top?.text || 'no sets'} latest top set · ${fmtNumber(currentVolumeKg)} kg volume across ${rangeSets.length} working sets · best est. 1RM ${bestE1rm != null ? `${Math.round(bestE1rm * 10) / 10} kg` : '—'}`,
    selectedExercise: selectedLift, exerciseOptions: liftOptions,
    metrics, comparisons, details, charts: [e1rmChart, volumeChart], chart: e1rmChart,
    tables, muscleMap, repRows, prEvents, goalRows, blockSummary,
    insights: [
      `Epley estimated 1RM is an estimate from comparable setup/convention working sets, not a tested max.`,
      goalRows.length ? `${goalRows.filter((goal) => goal.achieved).length} of ${goalRows.length} goal(s) achieved; rep goals need observed working sets.` : 'No goal is set for this lift.',
      chartHasGaps(e1rmChart) ? 'Some sessions are missing comparable estimates; dotted gaps are not zeroes.' : 'Every visible session has a comparable estimate.',
    ].filter(Boolean),
    empty: !detail?.hasData && rangeSets.length === 0,
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'analytics/exercise-detail.js · strength/pr-index.js · workout/exercise-history.js · analytics/strength-volume-detail.js · analytics/calculations/volume-landmarks.js',
      calculation: 'Estimated 1RM uses Epley from canonical comparable working sets in one setup/convention bucket. Actual best sets by rep count are raw completed working sets. Volume is weight × reps over those sets. Muscle credits use canonical catalogue classification and weekly strength-volume owner rows; >=1 credit is direct, <1 assisting. Block comparison uses canonical four-completed-week block review.',
      aggregate: 'Best for 1RM and actual best sets; sum for volume/sets/reps/credits; weighted frequency = sessions per week.',
      freshness: latest ? `Latest ${selectedLift} session ${latest.date}` : 'No session in range',
      coverage: `${rangeHistoryRows.length} sessions · ${rangeSets.length} working sets · setup ${detail?.setupContext?.label || setup.label || 'default/legacy'} · cohort ${detail?.cohortLabel || 'not mixed'}`,
      limitations: [
        'Estimated 1RM is a model estimate, not a tested maximum.',
        'Mixed setup or calculation conventions are never merged into one lift comparison.',
        'Actual rep goals require observed working sets at target load and reps; e1RM never satisfies them.',
        'Muscle credits are heuristics, not measured stimulus or damage.',
        blockSummary?.notEnoughComparable ? 'Block review reports not enough comparable workouts for a full block comparison.' : '',
      ],
      missing: [
        rangeSets.length === 0 ? `No comparable ${selectedLift} working sets in range.` : '',
        prEvents.length === 0 ? 'No comparable record events in this range (first-ever sets are baseline, not PRs).' : '',
        muscleMap.rows.length === 0 ? 'No muscle credits in range.' : '',
      ],
    }),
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
  // Use the canonical owner snapshot for headline; verify chart sample matches it.
  const currentATL = Number(canonicalEnd.atl) || 0;
  const currentCTL = Number(canonicalEnd.ctl) || 0;
  const currentTSB = currentCTL - currentATL;
  const form = formatFormTSB(currentCTL, currentATL);
  const hasAccumulated = (currentCTL > 0 || currentATL > 0);
  const loadDisplay = totals.loadDisplay;
  const prevLoadDisplay = prevTotals?.loadDisplay || null;
  const loadComparison = prevTotals ? compareKnownLoad(totals, prevTotals) : { hasPrevious: false, direction: 'none', text: 'No previous period to compare' };
  const timelinePoints = buckets.map((bucket) => {
    const sample = seriesByDate.get(bucket.endISO) || { atl: 0, ctl: 0, tsb: 0 };
    const bucketSessions = totals.sessions.filter((session) => session.localDate >= bucket.startISO && session.localDate <= bucket.endISO);
    const known = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const unknown = bucketSessions.length - known.length;
    const bucketLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const hasAny = bucketSessions.length > 0;
    const hasKnown = known.length > 0;
    const isFuture = bucket.startISO > todayISO;
    return point(isFuture || (!hasAccumulated && !hasKnown) ? null : sample.atl, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: `${fmtDecimal(sample.atl, 1)} ATL`,
      value2: isFuture || !hasAccumulated ? null : sample.ctl,
      display2: `${fmtDecimal(sample.ctl, 1)} CTL`,
      value3: isFuture || !hasAccumulated ? null : sample.tsb,
      display3: `${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} TSB`,
      detail: {
        title: bucket.fullLabel,
        lines: [
          `ATL ${fmtDecimal(sample.atl, 1)} · CTL ${fmtDecimal(sample.ctl, 1)} · TSB ${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)}`,
          hasAny ? `${known.length} rated · ${unknown} unrated · ${hasKnown ? `${fmtNumber(bucketLoad)} pts known` : 'load unknown (unrated)'}` : 'No sessions in this bucket',
          'EWMA carries prior load history; selecting a range does not reset accumulated load.',
        ],
        rows: bucketSessions.map((session) => ({
          label: `${session.title} · ${session.localDate}`,
          value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts (RPE ${session.rpe} × ${Math.round(Number(session.durationSec) / 60)} min)` : 'Effort unknown · load not calculated',
        })),
        sessionIds: bucketSessions.map((session) => session.id),
      },
    });
  });
  const tsbPoints = buckets.map((bucket) => {
    const sample = seriesByDate.get(bucket.endISO) || { tsb: 0 };
    const isFuture = bucket.startISO > todayISO;
    return point(isFuture || !hasAccumulated ? null : sample.tsb, {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: `${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} TSB`,
      value2: isFuture || !hasAccumulated ? null : (sample.ctl || 0),
      display2: `${fmtDecimal(sample.ctl || 0, 1)} CTL`,
      detail: {
        title: bucket.fullLabel,
        lines: [`TSB ${sample.tsb > 0 ? '+' : ''}${fmtDecimal(sample.tsb, 1)} = CTL − ATL`, 'Positive = acute below chronic baseline; descriptive training context, not an injury prediction.'],
        rows: [],
      },
    });
  });
  const overlayChart = makeChart({
    id: 'load-overlay', title: 'ATL / CTL overlays', description: 'Aligned acute (7-day) and chronic (28-day) EWMA load by bucket; selecting a range never resets accumulated load.',
    points: timelinePoints, series: [
      { id: 'atl', label: 'ATL (7-day EWMA)', unit: 'load pts', format: 'number', axis: 'primary' },
      { id: 'ctl', label: 'CTL (28-day EWMA)', unit: 'load pts', format: 'number', axis: 'primary' },
    ],
    unitLabel: 'load points', yLabel: 'EWMA load (sRPE points)', xLabel: 'Period',
    comparison: makeComparison(currentATL, null, { kind: 'snapshot' }),
    emptyHeadline: 'No rated load history yet',
  });
  const balanceChart = makeChart({
    id: 'load-form', title: 'TSB · balance view', description: 'Training stress balance (CTL − ATL) as a separate balance view; descriptive context, not diagnosis.',
    points: tsbPoints, series: [{ id: 'tsb', label: 'TSB', unit: 'load pts', format: 'signed', axis: 'primary' }],
    unitLabel: 'load points', yLabel: 'TSB (CTL − ATL)', xLabel: 'Period',
    comparison: makeComparison(currentTSB, null, { kind: 'snapshot' }),
    emptyHeadline: 'Not enough rated load history for TSB',
  });
  const loadSessions = totals.sessions.slice().sort((a, b) => String(b.localDate).localeCompare(String(a.localDate)) || (Number(b.startTs) || 0) - (Number(a.startTs) || 0));
  const contributionRows = loadSessions.slice(0, 16).map((session) => ({
    label: session.title,
    value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts` : 'Unknown effort',
    note: `${fmtDate(session.localDate)} · ${Math.round((Number(session.durationSec) || 0) / 60)} min${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'} · ${session.category}`,
  }));
  const baselineLabel = baseline?.sufficient ? 'Baseline established' : (baseline?.label || 'Building baseline');
  const recoveryLatest = brief?.latestDate || null;
  const metrics = [
    { label: 'ATL · acute 7-day EWMA', value: hasAccumulated ? fmtDecimal(currentATL, 1) : 'Not enough history', note: 'Canonical recomputeLoadMetrics owner, through range end' },
    { label: 'CTL · chronic 28-day EWMA', value: hasAccumulated ? fmtDecimal(currentCTL, 1) : 'Not enough history', note: 'Canonical recomputeLoadMetrics owner, through range end' },
    { label: 'TSB · CTL − ATL', value: hasAccumulated ? form.value : '—', note: hasAccumulated ? form.sub : 'Rated load history needed; zero is not shown as a confident form score' },
    { label: 'Known load · selected range', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
    { label: 'Load baseline', value: baselineLabel, note: baseline?.message || 'Dated load evidence gate' },
    { label: 'Recovery context', value: brief?.hasScore && brief.score != null ? `${brief.score}/100` : (brief?.baselineBuilding ? 'Baseline building' : 'No score'), note: `${brief?.confidence || 'none'} confidence${recoveryLatest ? ` · latest health ${recoveryLatest}` : ''}`, separate: true },
  ];
  const comparisons = [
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
    headline: hasAccumulated ? `${form.value} TSB` : '—',
    headlineLabel: hasAccumulated ? `ATL ${fmtDecimal(currentATL, 1)} · CTL ${fmtDecimal(currentCTL, 1)} · through ${range.endISO}` : 'Not enough rated load',
    summary: `ATL ${hasAccumulated ? fmtDecimal(currentATL, 1) : '—'} · CTL ${hasAccumulated ? fmtDecimal(currentCTL, 1) : '—'} · TSB ${hasAccumulated ? form.value : '—'} · selected range ${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''} (${loadDisplay.coverageText})`,
    metrics, comparisons, details: contributionRows,
    charts: [overlayChart, balanceChart], chart: overlayChart,
    tables: [
      { title: 'Session load contributions', rows: contributionRows },
      { title: 'Load timeline table', rows: timelinePoints.map((p) => ({ label: p.fullLabel, value: p.display, note: `CTL ${p.display2 || '—'} · TSB ${p.display3 || '—'}` })) },
    ],
    contributionRows, chartVerification: { canonicalEnd: { atl: round2(currentATL), ctl: round2(currentCTL) }, seriesEnd: { atl: round2(endSnapshot.atl), ctl: round2(endSnapshot.ctl) } },
    insights: [
      loadDisplay.state === 'unknown' ? 'Selected range has no rated load; totals stay unknown, never zero.' : loadDisplay.coverageText,
      hasAccumulated ? 'ATL/CTL/TSB are computed from the full dated timeline through range end; changing the selected range does not reset accumulated load.' : 'Not enough rated load history for EWMA interpretation yet.',
      'Tolerance context uses the rolling 7-day window including today (separate from the selected historical range).',
      'Recovery context is shown for today; it is descriptive and not causal.',
    ],
    empty: totals.sessionCount === 0 && !hasAccumulated,
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'brain/load_models.js · metrics/training-load.js · metrics/hybrid-load.js · metrics/metrics-load.js · analytics/readiness.js · activities/accounting.js',
      calculation: 'ATL (7-day) and CTL (28-day) use the canonical EWMA owner constants and recomputeLoadMetrics over the canonical daily sRPE timeline through range end; TSB = CTL − ATL. Chart values iterate the same dated timeline from first recorded load so a selected range never resets history. Known load is summed only where RPE and duration exist.',
      aggregate: 'Period-end snapshot for ATL/CTL/TSB; sum for known load; coverage from canonical sessions.',
      freshness: totals.sessions[0]?.localDate ? `Latest session in selected range ${totals.sessions[0].localDate}` : 'No session in range',
      coverage: loadDisplay.coverageText,
      limitations: [
        'sRPE requires RPE and duration; unrated sessions keep effort unknown and never count as zero load.',
        'Unrated days contribute no load to the canonical EWMA timeline, so read ATL/CTL with coverage.',
        'ATL/CTL/TSB are descriptive training context, not injury prediction or medical advice.',
        'Recovery context is today’s snapshot and is not causal with historical load.',
      ],
      missing: [
        loadDisplay.state === 'unknown' ? 'No rated session in range — selected load is unknown.' : '',
        !hasAccumulated ? 'No rated load history for EWMA.' : '',
      ],
    }),
  };
}

// ── 4. Conditioning / F45 ───────────────────────────────────────────────────
function buildConditioningArea(ctx) {
  const { totals, prevTotals, buckets, todayISO } = ctx;
  const all = totals.sessions.filter((session) => session.category === 'conditioning');
  const isFunctional = (session) => session.activityType === 'functional' || /f45/i.test(String(session.title || ''));
  const functional = all.filter(isFunctional);
  const other = all.filter((session) => !isFunctional(session));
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
    const bucketMinutes = bucketSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const bucketKnown = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const bucketUnknown = bucketSessions.length - bucketKnown.length;
    const bucketLoad = bucketKnown.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const isFuture = bucket.startISO > todayISO;
    return point(isFuture ? null : round1(bucketMinutes), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture ? '—' : formatDurationMinutes(bucketMinutes),
      value2: isFuture || (bucketSessions.length > 0 && bucketKnown.length === 0) ? null : round1(bucketLoad),
      display2: bucketSessions.length === 0 ? 'No classes' : bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known${bucketUnknown ? ` · ${bucketUnknown} unrated` : ''}` : 'Load unknown (unrated)',
      value3: bucketSessions.length, display3: `${bucketSessions.length} class${bucketSessions.length === 1 ? '' : 'es'}`,
      detail: {
        title: bucket.fullLabel,
        lines: [
          bucketSessions.length ? `${bucketSessions.length} conditioning class${bucketSessions.length === 1 ? '' : 'es'} · ${formatDurationMinutes(bucketMinutes)}` : 'No conditioning sessions in this bucket',
          bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known across ${bucketKnown.length} rated sessions` : (bucketSessions.length ? 'Effort unknown — no rated sessions' : ''),
          `HR-zone minutes ${bucketSessions.some((session) => session.physiology?.highIntensityMin != null) ? `${round1(bucketSessions.reduce((sum, session) => sum + Number(session.physiology?.highIntensityMin || 0), 0))} min` : 'not recorded'}`,
        ],
        rows: bucketSessions.map((session) => ({
          label: `${session.title} · ${fmtDate(session.localDate)}`,
          value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts` : 'Unknown effort',
          note: `${Math.round((Number(session.durationSec) || 0) / 60)} min${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}${session.activitySubtype ? ` · ${activitySubtypeLabel(session.activitySubtype)}` : ''}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}`,
        })),
        sessionIds: bucketSessions.map((session) => session.id),
      },
    });
  });
  const chart = makeChart({
    id: 'conditioning-time', title: 'Conditioning time', description: 'F45/functional and other conditioning duration by bucket; known load and class counts stay separate from strength/running.',
    points, series: [
      { id: 'minutes', label: 'Conditioning time', unit: 'minutes', format: 'minutes', axis: 'primary' },
      { id: 'load', label: 'Known load', unit: 'pts', format: 'number', axis: 'readout' },
      { id: 'classes', label: 'Classes', unit: 'count', format: 'number', axis: 'readout' },
    ],
    unitLabel: 'minutes', yLabel: 'Conditioning minutes', xLabel: 'Period',
    comparison: makeComparison(minutes, prevAll.length ? prevMinutes : null, { kind: 'sum', unit: 'min' }),
    emptyHeadline: 'No conditioning or F45 classes in range',
  });
  const contributionRows = all.slice().sort((a, b) => String(b.localDate).localeCompare(String(a.localDate))).map((session) => ({
    label: session.title,
    value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts` : 'Unknown effort',
    note: `${fmtDate(session.localDate)} · ${Math.round((Number(session.durationSec) || 0) / 60)} min · ${session.activitySubtype ? activitySubtypeLabel(session.activitySubtype) : 'focus not recorded'}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}${session.physiology?.highIntensityMin != null ? ` · ${round1(session.physiology.highIntensityMin)} min zones 4–5` : ''}`,
  }));
  const metrics = [
    { label: 'F45 / functional classes', value: fmtNumber(functional.length), note: functional.length ? functional.map((session) => session.activitySubtype ? activitySubtypeLabel(session.activitySubtype) : 'focus not recorded').join(' · ') : 'No functional classes in range' },
    { label: 'Other conditioning', value: fmtNumber(other.length), note: `${formatDurationMinutes(other.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0))} · kept separate from F45` },
    { label: 'Total conditioning time', value: formatDurationMinutes(minutes), note: `${all.length} session${all.length === 1 ? '' : 's'}${sessionsPerWeek != null ? ` · ${fmtDecimal(sessionsPerWeek, 2)} / week` : ''}` },
    { label: 'Focus mix', value: Object.keys(focusCounts).length ? Object.entries(focusCounts).map(([label, count]) => `${count} ${label}`).join(' · ') : '—', note: 'Class subtype/focus where recorded; never inferred from HR' },
    { label: 'Session RPE', value: avgRpe != null ? `${fmtDecimal(avgRpe, 1)} / 10` : 'Not recorded', note: `${rpes.length} rated of ${all.length} sessions` },
    { label: 'Known load', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
    { label: 'Heart rate', value: avgHR != null ? `${Math.round(avgHR)} avg${maxHR != null ? ` · ${Math.round(maxHR)} max` : ''} bpm` : 'Not recorded', note: hrSessions.length ? `${hrSessions.length} session${hrSessions.length === 1 ? '' : 's'} with HR` : 'No recording supplied HR' },
    { label: 'Measured zone minutes (4–5)', value: zoneMinutes != null ? `${zoneMinutes} min` : 'Not available', note: zoneSessions.length ? `${zoneSessions.length} session${zoneSessions.length === 1 ? '' : 's'} with HR zones` : 'No recording supplied zone data — unavailable, not zero' },
    { label: 'Provider training load', value: providerLoad.length ? fmtNumber(providerLoad.reduce((sum, value) => sum + Number(value), 0)) : 'Not supplied', note: 'Provider units, never merged into sRPE' },
  ];
  return {
    id: 'conditioning', label: 'F45 & Conditioning',
    headline: formatDurationMinutes(minutes),
    headlineLabel: `${rangeLabel(ctx)} · ${functional.length} F45/functional · ${other.length} other`,
    summary: `${all.length} class${all.length === 1 ? '' : 'es'} · ${formatDurationMinutes(minutes)} · ${loadDisplay.coverageText} · zone minutes ${zoneMinutes != null ? `${zoneMinutes} min` : 'not recorded'}`,
    metrics,
    comparisons: [
      { label: 'Conditioning time vs previous period', ...makeComparison(minutes, prevAll.length ? prevMinutes : null, { kind: 'sum', unit: 'min' }) },
      { label: 'Class count vs previous period', ...makeComparison(all.length, prevAll.length, { kind: 'sum' }) },
      { label: 'Known load vs previous period', ...(prevAll.length ? makeComparison(knownLoad, prevLoad, { kind: 'sum', unit: 'pts' }) : { label: 'Known load vs previous period', text: 'No previous period to compare', direction: 'none', isComparable: false }) },
    ],
    details: contributionRows,
    charts: [chart], chart,
    tables: [{ title: 'Individual conditioning contributions', rows: contributionRows }],
    contributionRows, focusCounts,
    insights: [
      'F45/functional and other conditioning are summed separately; class focus is never inferred from heart rate.',
      zoneMinutes != null ? 'Measured zone minutes come only from sessions with recorded HR zones.' : 'No conditioning session recorded HR zones; zone minutes are unavailable, not zero.',
      loadDisplay.hasKnownLoad ? loadDisplay.coverageText : 'No rated conditioning sessions; effort stays unknown.',
    ],
    empty: all.length === 0,
    partial: ctx.resolved.partial, periodNote: ctx.resolved.periodNote,
    disclosure: disclosure({
      source: 'activities/accounting.js · metrics/hybrid-load.js · activities/classification.js',
      calculation: 'Conditioning class counts and duration are read from canonical accounting sessions in category conditioning and split by canonical activity type/subtype. Session RPE is averaged only over rated sessions; known load is RPE × minutes where both exist; HR/zone minutes/provider load only from attached recording physiology.',
      aggregate: 'Sum for time/load/classes; mean for session RPE; max/average for recorded HR; provider load kept separate.',
      freshness: all.map((session) => session.localDate).sort().pop() ? `Latest conditioning session in range ${all.map((session) => session.localDate).sort().pop()}` : 'No conditioning in range',
      coverage: `${all.length} sessions · ${loadDisplay.coverageText} · ${zoneSessions.length}/${all.length} with HR zones`,
      limitations: ['Conditioning/F45 contributes duration and sRPE only; no strength sets or running distance are fabricated.', 'Unrated effort remains unknown and never zero.', 'HR-zone minutes unavailable without recording zones.'],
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
    { label: 'Run distance', value: formatDistanceKm(endurance.runKm, ctx.state.settings?.distanceUnit === 'mi' ? 'mi' : 'km'), note: `${runs.length} run${runs.length === 1 ? '' : 's'} · walks separate` },
    { label: 'Run duration', value: formatDurationMinutes(endurance.runTimeSec / 60), note: `${runs.length} eligible dated haul` },
    { label: 'Average pace', value: formatPace(avgPace) || 'Not eligible', note: 'Distance-weighted across pace-eligible runs; walks excluded' },
    { label: 'Longest run', value: endurance.longestRunKm > 0 ? formatDistanceKm(endurance.longestRunKm, ctx.state.settings?.distanceUnit === 'mi' ? 'mi' : 'km') : '—', note: 'Longest single run by recorded distance' },
    { label: 'Average / max HR', value: avgHeart != null ? `${Math.round(avgHeart)} avg${maxHeart != null ? ` · ${Math.round(maxHeart)} max` : ''} bpm` : 'Not recorded', note: `${hrRuns.length} run${hrRuns.length === 1 ? '' : 's'} with HR` },
    { label: 'Cadence', value: cadence != null ? `${Math.round(cadence)} spm` : 'Not recorded', note: 'Duration-weighted average; canonical storedRunCadence normalization' },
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
    note: `${formatDurationMinutes(run.durationSec / 60)}${run.averageHeartRate != null ? ` · ${Math.round(run.averageHeartRate)} bpm avg` : ''}${run.cadence > 0 ? ` · ${Math.round(run.cadence)} spm` : ''}${run.sourceLabel ? ` · ${run.sourceLabel}` : ''}${run.rpe != null ? ` · RPE ${run.rpe}` : ' · unrated'}`,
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
        id: key, label: activityTypeLabel(key), category: session.category, sessions: 0, minutes: 0, distanceM: 0, rated: 0, loadKnown: 0,
      });
    }
    const target = otherSportsMap.get(key);
    target.sessions += 1;
    target.minutes += (Number(session.durationSec) || 0) / 60;
    target.distanceM += session.distanceM != null ? Number(session.distanceM) : 0;
    if (session.rpe != null) target.rated += 1;
    if (session.rpe != null && Number(session.durationSec) > 0) target.loadKnown += Number(session.load) || 0;
  }
  const otherSports = [...otherSportsMap.values()].map((sport) => ({
    ...sport, minutes: round1(sport.minutes), distanceM: sport.distanceM > 0 ? sport.distanceM : null,
    unitNote: sport.category === 'motorised' ? 'Motorised recorded distance stays separate from human-powered totals' : (sport.category === 'conditioning' ? 'Duration/sRPE only; no distance/pace fabricated' : ''),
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
      value2: pace != null ? round1(pace) : null,
      display2: pace != null ? formatPace(pace) : '—',
      value3: bucketRuns.length, display3: `${bucketRuns.length} run${bucketRuns.length === 1 ? '' : 's'}`,
      detail: {
        title: bucket.fullLabel,
        lines: [
          bucketRuns.length ? `${bucketRuns.length} run${bucketRuns.length === 1 ? '' : 's'} · ${formatDistanceKm(km, 'km')}${pace ? ` · ${formatPace(pace)}` : ''}` : 'No runs in this bucket',
          'Walk sessions are never included in run distance, pace or best efforts.',
        ],
        rows: bucketRuns.map((run) => ({
          label: `${run.title || 'Run'} · ${fmtDate(run.date)}`,
          value: `${formatDistanceKm(run.distanceKm, 'km')}${run.paceSecPerKm ? ` · ${formatPace(run.paceSecPerKm)}` : ''}`,
          note: `${formatDurationMinutes(run.durationSec / 60)}${run.averageHeartRate != null ? ` · ${Math.round(run.averageHeartRate)} bpm` : ''}${run.splits?.length ? ` · ${run.splits.length} splits` : ' · no splits'}`,
        })),
        runSplits: bucketRuns.map((run) => ({ id: run.activityId, title: `${run.title || 'Run'} · ${fmtDate(run.date)}`, splits: (run.splits || []).map((split, index) => ({ lap: split.lap ?? index + 1, distM: split.dist, time: split.time, avgHR: split.avgHR })) })),
        sessionIds: bucketRuns.map((run) => run.activityId),
      },
    });
  });
  const distanceChart = makeChart({
    id: 'running-distance', title: 'Run distance', description: 'Dated run distance by bucket; a bucket with no run is a visible gap, not a zero-distance claim.',
    points, series: [
      { id: 'distance', label: 'Run distance', unit: 'km', format: 'distance', axis: 'primary' },
      { id: 'pace', label: 'Average pace', unit: 'min/km', format: 'pace', axis: 'readout' },
      { id: 'runs', label: 'Runs', unit: 'count', format: 'number', axis: 'readout' },
    ],
    unitLabel: 'km', yLabel: 'Run distance (km)', xLabel: 'Period',
    comparison: makeComparison(endurance.runKm, prevEndurance?.runKm ?? null, { kind: 'sum', unit: 'km' }),
    emptyHeadline: 'No runs in this range',
  });
  return {
    id: 'running', label: 'Running',
    headline: endurance.runs ? formatDistanceKm(endurance.runKm, 'km') : '—',
    headlineLabel: `${rangeLabel(ctx)} · ${runs.length} run${runs.length === 1 ? '' : 's'}`,
    summary: `${formatDistanceKm(endurance.runKm, 'km')} across ${runs.length} runs${avgPace ? ` · ${formatPace(avgPace)}` : ''} · ${walks.length} walks separate · best 5 km ${bestEfforts.targets?.find((t) => t.id === '5k')?.timeLabel || '—'}`,
    metrics,
    comparisons: [
      { label: 'Run distance vs previous period', ...makeComparison(endurance.runKm, prevEndurance?.runKm ?? null, { kind: 'sum', unit: 'km' }) },
      { label: 'Runs vs previous period', ...makeComparison(runs.length, prevRuns.length, { kind: 'sum' }) },
      { label: 'Average pace vs previous period', ...makeComparison(avgPace, prevPace, { kind: 'weighted-average', lowerIsBetter: true }) },
    ],
    details: bestRows,
    charts: [distanceChart], chart: distanceChart,
    tables: [
      { title: 'Best efforts from recorded splits', rows: bestRows },
      { title: 'Runs in range', rows: runRows },
      { title: 'Recorded splits by run', empty: 'No runs in range have recorded splits.', rows: runRows.filter((run) => run.splits?.length).map((run) => ({ label: run.label, value: `${run.splits.length} lap${run.splits.length === 1 ? '' : 's'} · ${run.value}`, note: run.splits.map((split) => `${split.label}: ${split.value}${split.note ? ` (${split.note})` : ''}`).join(' · ') })) },
      { title: 'Other supported sports', rows: otherSports.map((sport) => ({ label: sport.label, value: `${sport.sessions} session${sport.sessions === 1 ? '' : 's'} · ${formatDurationMinutes(sport.minutes)}${sport.distanceM ? ` · ${(sport.distanceM / 1000).toFixed(1)} km` : ''}`, note: `${sport.category}${sport.unitNote ? ` · ${sport.unitNote}` : ''}` })) },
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
  const { state, range, previous, buckets, todayISO, brief, readinessSnapshot, totals, accounting } = ctx;
  const selectedKey = RECOVERY_METRIC_KEYS.some((entry) => entry.id === options.recoveryMetric)
    ? options.recoveryMetric : 'sleepHours';
  const metric = RECOVERY_METRIC_KEYS.find((entry) => entry.id === selectedKey);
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
    const trainMinutes = trainSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
    const known = trainSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const knownLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const isFuture = bucket.startISO > todayISO;
    return point(isFuture || value == null ? null : round2(value), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture ? '—' : formatRecoveryMetricValue(metric, value),
      value2: round1(trainMinutes), display2: formatDurationMinutes(trainMinutes),
      value3: known.length ? round1(knownLoad) : null,
      display3: trainSessions.length ? `${known.length}/${trainSessions.length} rated · ${known.length ? `${fmtNumber(knownLoad)} pts known` : 'load unknown'}` : 'No training sessions',
      detail: {
        title: `${metric.label} · ${bucket.fullLabel}`,
        lines: [
          bucketRows.length ? `${formatRecoveryMetricValue(metric, value)} mean from ${bucketRows.length} reading${bucketRows.length === 1 ? '' : 's'}` : 'No recovery reading in this bucket (gap, not zero)',
          `${trainSessions.length} training session${trainSessions.length === 1 ? '' : 's'} · ${formatDurationMinutes(trainMinutes)} · ${known.length ? `${known.length} rated` : 'effort unknown'}`,
          'Aligned descriptively by date; no causal claim is made.',
        ],
        rows: [
          ...bucketRows.map((row) => ({ label: fmtDate(row.date), value: formatRecoveryMetricValue(metric, row.value) })),
          ...trainSessions.slice(0, 5).map((session) => ({ label: `${session.title} · ${fmtDate(session.localDate)}`, value: `${Math.round((session.durationSec || 0) / 60)} min` })),
        ],
        sessionIds: trainSessions.map((session) => session.id),
      },
    });
  });
  const chart = makeChart({
    id: 'recovery-trend', title: `${metric.label} trend`,
    description: `Mean ${metric.label.toLowerCase()} across days with a reading (missing days are gaps, never zero). Training time/known load in the readout are aligned by bucket for descriptive comparison only.`,
    points, series: [
      { id: 'recovery', label: metric.label, unit: metric.unit, format: metric.unit === 'hours' ? 'sleep' : 'number', axis: 'primary' },
      { id: 'training', label: 'Training time', unit: 'minutes', format: 'minutes', axis: 'readout' },
      { id: 'load', label: 'Known load', unit: 'pts', format: 'number', axis: 'readout' },
    ],
    unitLabel: metric.unit, yLabel: `${metric.label} (${metric.unit})`, xLabel: 'Period',
    comparison: makeComparison(currentMean, previousRows.length ? previousMean : null, { kind: 'average', lowerIsBetter: metric.inverse }),
    lowerIsBetter: metric.inverse,
    emptyHeadline: `No ${metric.label} readings in range`,
  });
  const freshText = latest ? `Latest reading ${fmtDate(latest.date)}` : 'No readings in history';
  const comparison = makeComparison(currentMean, previousRows.length ? previousMean : null, { kind: 'average', lowerIsBetter: metric.inverse });
  const metrics = [
    { label: `${metric.label} · mean`, value: formatRecoveryMetricValue(metric, currentMean), note: `${currentRows.length} reading${currentRows.length === 1 ? '' : 's'} · ${coveragePct != null ? `${coveragePct}% day coverage` : 'no range days'}` },
    { label: 'Current / latest', value: latest ? formatRecoveryMetricValue(metric, latest.value) : '—', note: freshText },
    { label: 'Readiness', value: brief?.hasScore && brief.score != null ? `${brief.score}/100` : (brief?.baselineBuilding ? 'Baseline building' : 'No score'), note: `${brief?.status || 'No readiness'} · ${brief?.confidence || 'none'} confidence` },
    { label: 'Personal baseline', value: initialBaselineLabel, note: baseline?.baseline?.median != null ? `Median ${formatRecoveryMetricValue(metric, baseline.baseline.median)} over ${baseline.baseline.count} readings` : 'Needs enough recent readings' },
    { label: 'Source & freshness', value: effectiveSource, note: `${freshText}${latest ? ` · ${latest.sourceLabel || 'source recorded'}` : ''}` },
    { label: 'Completeness', value: coveragePct != null ? `${currentRows.length} of ${currentDays} days` : '—', note: 'Days without a reading are skipped, never zero-filled' },
    ...(selectedKey === 'sleepHours' && consistency ? [{ label: 'Sleep consistency', value: consistency.available ? `${formatSleepHoursMinutes(consistency.mean)} ± ${formatSleepMinutes(consistency.sd)}` : 'Insufficient nights', note: consistency.explanation }] : []),
  ];
  return {
    id: 'recovery', label: 'Recovery',
    headline: formatRecoveryMetricValue(metric, currentMean),
    headlineLabel: `${metric.label} mean · ${rangeLabel(ctx)}`,
    summary: `${metric.label} mean ${formatRecoveryMetricValue(metric, currentMean)} from ${currentRows.length} readings (${coveragePct != null ? `${coveragePct}%` : '—'} coverage) · readiness ${brief?.hasScore ? `${brief.score}/100` : 'unscored'} · ${freshText}`,
    metrics, metricOptions, selectedMetric: selectedKey,
    comparisons: [
      { label: `${metric.label} vs previous period`, ...comparison },
    ],
    details: currentRows.slice(-10).reverse().map((row) => ({ label: fmtDate(row.date), value: formatRecoveryMetricValue(metric, row.value) })),
    charts: [chart], chart,
    tables: [
      { title: `${metric.label} readings in range`, rows: currentRows.slice().reverse().map((row) => ({ label: fmtDate(row.date), value: formatRecoveryMetricValue(metric, row.value), note: 'Reading present; missing days omitted' })) },
      { title: 'Aligned recovery & training buckets', rows: points.map((p) => ({ label: p.fullLabel, value: p.display, note: `${p.display2 || '—'} · ${p.display3 || ''}` })) },
      { title: 'Readiness signals today', rows: (brief?.rows || []).map((row) => ({ label: row.label, value: row.valueText || row.stateText || '—', note: `${row.stateText || ''}${row.sourceLabel ? ` · ${row.sourceLabel}` : ''}` })) },
    ],
    baseline, consistency, freshness: freshText, coveragePct,
    insights: [
      'Recovery trends average only days with a reading; a missing day is a gap and is never zero-filled.',
      comparison.isComparable ? `${metric.label} mean ${comparison.text.toLowerCase()} (descriptive; not causal with training).` : 'No comparable previous-period recovery mean.',
      brief?.sentence || 'Readiness uses available dated signals only; missing/stale signals are excluded, not scored as poor.',
      'Aligned training/recovery rows are descriptive comparisons only, with sample counts shown; no causal claim is made.',
    ],
    empty: currentRows.length === 0,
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
  const weight = buildBodyweightModel(state, { now: new Date(`${range.endISO}T12:00:00Z`), rangeDays: range.days || 0, tz });
  const prevWeight = previous ? buildBodyweightModel(state, { now: new Date(`${previous.endISO}T12:00:00Z`), rangeDays: previous.days || 0, tz }) : null;
  const rawWeighIns = (state?.bodyWeightLog || []).filter((entry) => entry?.date >= range.startISO && entry?.date <= range.endISO && Number(entry?.weight) > 0)
    .slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const points = buckets.map((bucket) => {
    const inBucket = rawWeighIns.filter((entry) => entry.date >= bucket.startISO && entry.date <= bucket.endISO);
    const last = inBucket[inBucket.length - 1] || null;
    const isFuture = bucket.startISO > todayISO;
    const medianOrMean = mean(inBucket.map((entry) => Number(entry.weight)));
    return point(isFuture || last == null ? null : Number(last.weight), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture || last == null ? '—' : formatWeightValue(last.weight, body?.unit || 'kg'),
      value2: medianOrMean != null ? round1(medianOrMean) : null,
      display2: medianOrMean != null ? `Bucket mean ${formatWeightValue(medianOrMean, body?.unit || 'kg')}` : 'No weigh-in',
      detail: {
        title: bucket.fullLabel,
        lines: [
          last ? `Latest weigh-in ${formatWeightValue(last.weight, body?.unit || 'kg')} on ${fmtDate(last.date)}` : 'No weigh-in in this bucket (gap, not zero)',
          inBucket.length ? `${inBucket.length} weigh-in${inBucket.length === 1 ? '' : 's'} · mean ${formatWeightValue(medianOrMean, body?.unit || 'kg')}` : 'No readings to average',
          'Weight trends are not a fat or muscle measurement.',
        ],
        rows: inBucket.map((entry) => ({ label: fmtDate(entry.date), value: formatWeightValue(entry.weight, body?.unit || 'kg') })),
      },
    });
  });
  const chart = makeChart({
    id: 'body-weight', title: 'Bodyweight trend', description: 'Latest recorded weigh-in per bucket; empty buckets are gaps, not zero. Raw weigh-ins and rolling 7-day average stay in tables.',
    points, series: [
      { id: 'weight', label: 'Latest weigh-in', unit: body?.unit || 'kg', format: 'weight', axis: 'primary' },
      { id: 'mean', label: 'Bucket mean', unit: body?.unit || 'kg', format: 'weight', axis: 'readout' },
    ],
    unitLabel: body?.unit || 'kg', yLabel: `Weight (${body?.unit || 'kg'})`, xLabel: 'Period',
    comparison: makeComparison(body?.weight?.latest ?? null, prevBody?.weight?.latest ?? null, { kind: 'snapshot' }),
    emptyHeadline: 'No weigh-ins in range',
  });
  const metrics = [
    { label: 'Latest weight', value: body?.weight?.latest != null ? formatWeightValue(body.weight.latest, body.unit) : '—', note: body?.weight?.date ? `Recorded ${fmtDate(body.weight.date)}` : 'No weigh-in in range' },
    { label: '7-day average', value: weight?.average7 != null ? formatWeightValue(weight.average7, weight.unit) : '—', note: 'Rolling 7-day mean of valid weigh-ins' },
    { label: 'Range change', value: body?.weight?.change != null ? `${body.weight.change > 0 ? '+' : ''}${body.weight.change} ${body.unit}` : '—', note: 'First to latest weigh-in in range' },
    { label: '21-day trend', value: weight?.rate?.enough ? `${weight.rate.perWeek >= 0 ? '+' : '−'}${Math.abs(weight.rate.perWeek).toFixed(2)} ${weight.unit}/wk` : 'Needs 6 weigh-ins over 10 days', note: 'Least-squares trend; no goal ETA predicted' },
    { label: 'Target', value: weight?.targetWeight ? formatWeightValue(weight.targetWeight, weight.unit) : 'Not set', note: 'No tissue-change or ETA prediction' },
    { label: 'Body fat', value: body?.bodyFat ? `${round1(body.bodyFat.latestPct)}%` : 'Not recorded', note: body?.bodyFat ? `Entered ${fmtDate(body.bodyFat.date)}${body.bodyFat.deltaPp != null ? ` · ${body.bodyFat.deltaPp > 0 ? '+' : ''}${round1(body.bodyFat.deltaPp)} pp change` : ''}` : 'Never inferred from weight or photos' },
    { label: 'Waist', value: body?.sites?.find((site) => site.key === 'waist')?.latestCm != null ? `${round1(body.sites.find((site) => site.key === 'waist').latestCm)} ${body.measurementUnit}` : 'Not recorded', note: 'Tape measurement only when entered' },
    { label: 'Tape sites', value: body?.siteCount ? `${body.siteCount} site${body.siteCount === 1 ? '' : 's'}` : 'None recorded', note: body?.sites?.slice(0, 4).map((site) => site.label).join(' · ') || 'No body measurements in history' },
  ];
  const siteRows = (body?.sites || []).map((site) => ({ label: site.label, value: site.latestCm != null ? `${round1(site.latestCm)} ${body.measurementUnit}` : '—', note: `${site.latestDate ? fmtDate(site.latestDate) : 'date unavailable'}${site.deltaCm != null ? ` · ${site.deltaCm > 0 ? '+' : ''}${round1(site.deltaCm)} ${body.measurementUnit}` : ''}${site.legacy ? ' · legacy site' : ''}` }));
  const rawRows = rawWeighIns.slice().reverse().map((entry) => ({ label: fmtDate(entry.date), value: formatWeightValue(Number(entry.weight), body?.unit || weight?.unit || 'kg'), note: 'Raw entered weigh-in' }));
  const tables = [
    { title: 'Raw weigh-ins in range', rows: rawRows },
    ...(siteRows.length ? [{ title: 'Body measurements (entered only)', rows: siteRows }] : [{ title: 'Body measurements', rows: [], empty: 'No waist or tape measurements recorded. Body fat/composition are never inferred from weight.' }]),
  ];
  return {
    id: 'body', label: 'Body',
    headline: body?.weight?.latest != null ? formatWeightValue(body.weight.latest, body.unit) : '—',
    headlineLabel: `${rangeLabel(ctx)} · ${rawWeighIns.length} weigh-in${rawWeighIns.length === 1 ? '' : 's'}`,
    summary: body?.weight?.latest != null ? `${formatWeightValue(body.weight.latest, body.unit)} latest · 7-day avg ${weight?.average7 != null ? formatWeightValue(weight.average7, body.unit) : '—'} · body fat ${body.bodyFat ? `${round1(body.bodyFat.latestPct)}% entered` : 'not recorded'} · waist ${body.sites?.find((s) => s.key === 'waist')?.latestCm != null ? `${round1(body.sites.find((s) => s.key === 'waist').latestCm)} ${body.measurementUnit}` : 'not recorded'}` : 'No weigh-ins or body measurements in range',
    metrics,
    comparisons: [
      { label: 'Latest weight vs previous period latest', ...makeComparison(body?.weight?.latest ?? null, prevBody?.weight?.latest ?? null, { kind: 'snapshot', unit: body?.unit || 'kg' }) },
      { label: 'Range change vs previous period', ...makeComparison(body?.weight?.change ?? null, prevBody?.weight?.change ?? null, { kind: 'sum', unit: body?.unit || 'kg' }) },
      { label: 'Tape sites', ...makeComparison(body?.siteCount ?? 0, prevBody?.siteCount ?? 0, { kind: 'count' }) },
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
  const { totals, prevTotals, buckets, todayISO } = ctx;
  const sessions = totals.sessions.filter((session) => session.category === 'motorised');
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
    const bucketUnknown = bucketSessions.length - bucketKnown.length;
    const bucketLoad = bucketKnown.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const isFuture = bucket.startISO > todayISO;
    const distance = bucketSessions.reduce((sum, session) => sum + (Number(session.recordedDistanceM) || 0), 0);
    return point(isFuture ? null : round1(bucketMinutes), {
      key: bucket.key, startISO: bucket.startISO, endISO: bucket.endISO, label: bucket.label, fullLabel: bucket.fullLabel,
      display: isFuture ? '—' : formatDurationMinutes(bucketMinutes),
      value2: isFuture || (bucketSessions.length > 0 && bucketKnown.length === 0) ? null : round1(bucketLoad),
      display2: bucketSessions.length === 0 ? 'No motorised sessions' : bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known${bucketUnknown ? ` · ${bucketUnknown} unrated` : ''}` : 'Load unknown (unrated)',
      value3: distance > 0 ? round1(distance / 1000) : null,
      display3: distance > 0 ? `${(distance / 1000).toFixed(1)} km recorded (motorised)` : 'No recorded distance',
      detail: {
        title: bucket.fullLabel,
        lines: [
          bucketSessions.length ? `${bucketSessions.length} motorised session${bucketSessions.length === 1 ? '' : 's'} · ${formatDurationMinutes(bucketMinutes)}` : 'No motorised sessions in bucket',
          bucketSessions.length ? `Load: ${bucketKnown.length ? `${fmtNumber(bucketLoad)} pts known` : 'effort unknown'}` : '',
          distance > 0 ? `${(distance / 1000).toFixed(1)} km recorded motorised distance — never human-powered` : 'No recorded motorised distance',
        ],
        rows: bucketSessions.map((session) => ({
          label: `${session.title} · ${fmtDate(session.localDate)}`,
          value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts` : 'Unknown effort',
          note: `${Math.round((session.durationSec || 0) / 60)} min${session.recordedDistanceM != null ? ` · ${(session.recordedDistanceM / 1000).toFixed(1)} km recorded` : ''}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}`,
        })),
        sessionIds: bucketSessions.map((session) => session.id),
      },
    });
  });
  const chart = makeChart({
    id: 'motorsport-time', title: 'Motorised time & recorded distance', description: 'Enduro/motocross duration by bucket; recorded motorised distance and known load stay separate from human-powered totals.',
    points, series: [
      { id: 'minutes', label: 'Motorised time', unit: 'minutes', format: 'minutes', axis: 'primary' },
      { id: 'load', label: 'Known load', unit: 'pts', format: 'number', axis: 'readout' },
      { id: 'distance', label: 'Recorded motorised distance', unit: 'km', format: 'distance', axis: 'readout' },
    ],
    unitLabel: 'minutes', yLabel: 'Motorised minutes', xLabel: 'Period',
    comparison: makeComparison(minutes, prevSessions.length ? prevMinutes : null, { kind: 'sum', unit: 'min' }),
    emptyHeadline: 'No motorised sessions in range',
  });
  const contributionRows = sessions.slice().sort((a, b) => String(b.localDate).localeCompare(String(a.localDate))).map((session) => ({
    label: session.title,
    value: session.rpe != null && Number(session.durationSec) > 0 ? `${Math.round(session.load)} pts` : 'Unknown effort',
    note: `${fmtDate(session.localDate)} · ${Math.round((session.durationSec || 0) / 60)} min${session.recordedDistanceM != null ? ` · ${(session.recordedDistanceM / 1000).toFixed(1)} km recorded (not human-powered)` : ''}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}${session.physiology?.highIntensityMin != null ? ` · ${round1(session.physiology.highIntensityMin)} min zones 4–5` : ''}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}`,
  }));
  const metrics = [
    { label: 'Motorised time', value: formatDurationMinutes(minutes), note: `${sessions.length} session${sessions.length === 1 ? '' : 's'}` },
    { label: 'Recorded motorised distance', value: recordedDistanceM > 0 ? `${(recordedDistanceM / 1000).toFixed(1)} km` : 'Not recorded', note: 'Recorded evidence only — never human-powered distance or pace' },
    { label: 'Known load', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
    { label: 'Session RPE', value: rpes.length ? `${fmtDecimal(mean(rpes), 1)} / 10` : 'Not recorded', note: `${rpes.length} rated of ${sessions.length} sessions` },
    { label: 'Heart rate', value: avgHR != null ? `${Math.round(avgHR)} avg${maxHR != null ? ` · ${Math.round(maxHR)} max` : ''} bpm` : 'Not recorded', note: hrSessions.length ? `${hrSessions.length} session${hrSessions.length === 1 ? '' : 's'} with HR` : 'No recording supplied HR' },
    { label: 'Measured zone minutes (4–5)', value: zoneMinutes != null ? `${zoneMinutes} min` : 'Not available', note: zoneSessions.length ? `${zoneSessions.length} session${zoneSessions.length === 1 ? '' : 's'} with zone data` : 'Unavailable when no HR zones — never zero' },
    { label: 'Provider training load', value: providerLoads.length ? fmtNumber(providerLoads.reduce((sum, v) => sum + Number(v), 0)) : 'Not supplied', note: 'Provider units; kept separate from sRPE' },
  ];
  return {
    id: 'motorsport', label: 'Motorsport',
    headline: formatDurationMinutes(minutes),
    headlineLabel: `${rangeLabel(ctx)} · ${sessions.length} session${sessions.length === 1 ? '' : 's'}`,
    summary: `${sessions.length} motorised session${sessions.length === 1 ? '' : 's'} · ${formatDurationMinutes(minutes)}${recordedDistanceM > 0 ? ` · ${(recordedDistanceM / 1000).toFixed(1)} km recorded` : ''} · ${loadDisplay.coverageText}`,
    metrics,
    comparisons: [
      { label: 'Motorised time vs previous period', ...makeComparison(minutes, prevSessions.length ? prevMinutes : null, { kind: 'sum', unit: 'min' }) },
      { label: 'Sessions vs previous period', ...makeComparison(sessions.length, prevSessions.length, { kind: 'sum' }) },
      { label: 'Recorded distance vs previous period', ...makeComparison(recordedDistanceM / 1000, prevDistanceM / 1000, { kind: 'sum', unit: 'km' }) },
    ],
    details: contributionRows,
    charts: [chart], chart,
    tables: [{ title: 'Motorised session contributions', rows: contributionRows }],
    insights: [
      'Motorised duration, sRPE (when supplied) and physiology stay separate from running, walking and cycling.',
      recordedDistanceM > 0 ? 'Recorded motorised distance is evidence only and never enters human-powered distance or pace.' : 'No recorded motorised distance; no distance is fabricated.',
      zoneMinutes != null ? 'Zone minutes come only from recordings with HR zone data.' : 'No motorised recording supplied HR zones; zone minutes are unavailable, not zero.',
    ],
    empty: sessions.length === 0,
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
        'Provider training load is not merged into sRPE.',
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
      value2: bucketLogged, display2: `${bucketLogged}/${bucketDue} planned logged`,
      value3: sessions.length, display3: `${sessions.length} total session${sessions.length === 1 ? '' : 's'} · ${activeDates.size} active day${activeDates.size === 1 ? '' : 's'}`,
      detail: {
        title: bucket.fullLabel,
        lines: [
          bucketDue > 0 ? `${bucketLogged} of ${bucketDue} due planned sessions logged (${pct}%)` : 'No planned sessions due in this bucket',
          `Missed ${bucketMissed} · skipped ${bucketSkipped} · moved ${bucketMoved} · extra/unlinked activities ${bucketExtra}`,
          `${sessions.length} canonical sessions across ${activeDates.size} active days`,
        ],
        rows: sessions.map((session) => ({ label: `${session.title} · ${fmtDate(session.localDate)}`, value: session.category, note: `${Math.round((session.durationSec || 0) / 60)} min${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}` })),
        sessionIds: sessions.map((session) => session.id),
        weekRows: bucketWeeks.map((week) => ({ week: week.weekNumber, planned: week.planned, due: week.due, logged: week.logged, finished: week.finished, missed: week.missed, skipped: week.skipped, moved: week.moved, adherencePct: week.adherencePct })),
      },
    });
  });
  const chart = makeChart({
    id: 'consistency-adherence', title: 'Plan adherence & activity',
    description: 'Adherence uses eligible due planned occurrences from canonical plan analytics (not a fixed session denominator); buckets with no due sessions are gaps, never 0% adherence.',
    points, series: [
      { id: 'adherence', label: 'Plan adherence', unit: '%', format: 'percent', axis: 'primary' },
      { id: 'planned', label: 'Logged / due', unit: 'sessions', format: 'number', axis: 'readout' },
      { id: 'activities', label: 'Total sessions', unit: 'sessions', format: 'number', axis: 'readout' },
    ],
    unitLabel: '%', yLabel: 'Adherence (%)', xLabel: 'Period',
    comparison: null,
    emptyHeadline: 'No plan or activity history in range',
  });
  const prevPlan = previous && planAvailable ? (plan.weeks || []).filter((week) => week.weekStart <= previous.endISO && week.weekEnd >= previous.startISO) : [];
  const prevDue = prevPlan.reduce((sum, week) => sum + (Number(week.due) || 0), 0);
  const prevLogged = prevPlan.reduce((sum, week) => sum + (Number(week.logged) || 0), 0);
  const prevAdherence = prevDue > 0 ? Math.round((prevLogged / prevDue) * 100) : null;
  const activeDayCount = totals.activeDays;
  const daysInRange = range.days || inclusiveDays(range.startISO, range.endISO);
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
    { label: 'Active days', value: `${activeDayCount} of ${daysInRange}`, note: `${totalPct(activeDayCount, daysInRange)}% of calendar days in range` },
    { label: 'Blocks & deloads', value: program ? (blocks.find((block) => block.active)?.label || program.name || 'Active plan') : 'No active plan', note: program ? `${blocks.length} phase block${blocks.length === 1 ? '' : 's'}${program.weeklyVolModifiers?.[String(state?.currentWeek || '1')]?.deload ? ' · current week deload' : ''}` : 'No plan context' },
  ];
  return {
    id: 'consistency', label: 'Consistency',
    headline: planAvailable ? (adherencePct != null ? `${adherencePct}%` : 'No due') : `${activeDayCount} days`,
    headlineLabel: planAvailable ? `Adherence · ${rangeLabel(ctx)}` : `Active days · ${rangeLabel(ctx)}`,
    summary: planAvailable
      ? `${adherencePct != null ? `${adherencePct}% adherence (${loggedPlanned}/${due} due)` : 'No due planned occurrences'} · ${missed} missed · ${skipped} skipped · ${moved} moved · ${activeDayCount} active days · ${extraActivities} extra activities`
      : `No active plan adherence · ${activeDayCount} active days across ${totals.sessionCount} sessions`,
    metrics,
    comparisons: [
      { label: 'Active days vs previous period', ...makeComparison(activeDayCount, prevTotals?.activeDays ?? null, { kind: 'sum' }) },
      { label: 'Sessions vs previous period', ...makeComparison(totals.sessionCount, prevTotals?.sessionCount ?? null, { kind: 'sum' }) },
      ...(planAvailable && (prevDue > 0 || due > 0)
        ? [{ label: 'Adherence vs previous period', ...makeComparison(adherencePct, prevAdherence, { kind: 'average', unit: '%' }) }]
        : [{ label: 'Adherence vs previous period', text: 'No comparable previous plan window', direction: 'none', isComparable: false }]),
    ],
    details: plannedWeekRows,
    charts: [chart], chart,
    tables: [
      { title: 'Program weeks in range', rows: plannedWeekRows },
      { title: 'Block & deload context', rows: blocks.map((block) => ({ label: block.label || `Block ${block.from}–${block.to}`, value: `${block.planned || 0} planned · ${block.logged || 0} logged · ${block.missed || 0} missed`, note: `${fmtDate(block.startISO || '')}` })) },
    ],
    planAvailable, adherencePct, planned, due, loggedPlanned, finished, missed, skipped, moved, upcoming, extraActivities, blocks,
    insights: [
      'Adherence = logged planned occurrences ÷ due eligible planned occurrences in the canonical plan analytics rows; a fixed five-session denominator is never used.',
      'Missed, skipped and moved planned occurrences remain distinct; moved sessions are not counted as missed.',
      'Extra/unlinked activities count as activity/consistency but not as planned-session adherence.',
      'Deload and phase blocks come from the active plan context; partial current weeks are labelled and upcoming sessions are not missed.',
    ],
    empty: totals.sessionCount === 0 && !planAvailable,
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
  };
  const ctx = buildContext(state, normalizedOptions);
  const { range, previous, resolved, totals, buckets } = ctx;
  const areas = {
    overview: buildOverviewArea(ctx),
    strength: buildStrengthArea(ctx, normalizedOptions),
    load: buildLoadArea(ctx),
    conditioning: buildConditioningArea(ctx),
    running: buildRunningArea(ctx),
    recovery: buildRecoveryArea(ctx, normalizedOptions),
    body: buildBodyArea(ctx),
    motorsport: buildMotorsportArea(ctx),
    consistency: buildConsistencyArea(ctx),
  };
  const modules = state?.settings?.modules || {};
  const moduleOff = {
    running: modules.running === false,
    recovery: modules.recovery === false,
    health: modules.health === false,
    fasting: modules.fasting === false,
    hybridTraining: state?.settings?.hybridTraining === false,
  };
  const areaList = ANALYTICS_AREAS.map((entry) => {
    const area = areas[entry.id];
    const gatedOff = entry.gate === 'running' ? moduleOff.running : entry.gate === 'recovery' ? (moduleOff.recovery || moduleOff.health) : false;
    return {
      id: entry.id, label: entry.label, icon: entry.icon,
      gate: entry.gate, disabled: gatedOff,
      disabledReason: gatedOff ? (entry.gate === 'running' ? 'Running module is off in Settings' : 'Recovery or Health module is off in Settings') : null,
      headline: gatedOff ? 'Module off' : area.headline,
      headlineLabel: gatedOff ? (entry.gate === 'running' ? 'Running module disabled' : 'Recovery / Health module disabled') : area.headlineLabel,
      summary: gatedOff ? 'This analytics area is gated by a disabled feature module. Enable it in Settings; no data was deleted.' : area.summary,
      empty: area.empty, partial: area.partial,
      available: !gatedOff,
    };
  });
  const selectedAreaId = ANALYTICS_AREAS.some((entry) => entry.id === options.area) ? options.area : 'overview';
  const selectedMeta = areaList.find((entry) => entry.id === selectedAreaId) || areaList[0];
  const selectedArea = selectedMeta.disabled
    ? {
      ...areas[selectedAreaId],
      disabled: true, disabledReason: selectedMeta.disabledReason, empty: true,
      summary: selectedMeta.summary, headline: 'Module off', headlineLabel: selectedMeta.disabledReason,
      charts: [], chart: null, metrics: [], comparisons: [], details: [], tables: [], insights: [],
    }
    : areas[selectedAreaId];
  return {
    meta: {
      todayISO, tz: tz || null, weekStartDay, rangeSpec: range.spec, anchorOffset: normalizedOptions.anchorOffset,
      selectedArea: selectedAreaId, exercise: areas.strength.selectedExercise, muscle: areas.strength.muscleMap.selectedId,
      recoveryMetric: areas.recovery.selectedMetric, generatedFor: 'OpenHybrid Athlete Dashboard 0.42 Phase A.2 preview',
    },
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
