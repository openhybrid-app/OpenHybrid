// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — preview read-only view model
// -----------------------------------------------------------------------------
// One pure composition layer over the canonical 0.41.2 owners:
//   canonical accounting → daily modality totals & session rows
//   readiness/recovery   → score, confidence, signals, rows, trend
//   hybrid load          → tolerance/dimensions/duplicates
//   ranges/summary       → selected period + equal-length previous period
//   running/strength/bodyweight/muscle owners → drill-down evidence
//
// It NEVER mutates state, never derives a competing formula and never reads
// DOM/storage. Display strings are largely left to the view; numbers keep
// their canonical units (kg, km, seconds, sRPE pts) until the view formats them.
// =============================================================================
import { addDaysISO, formatWeekRange, localDayKey } from '../../js/dates.js';
import {
  ACTIVITY_CATEGORIES, buildActivityAccounting, buildActivityContributionModel,
} from '../../js/activities/accounting.js';
import { activitySubtypeLabel, activityTypeLabel } from '../../js/activities/classification.js';
import { buildHybridTrainingLoad } from '../../js/metrics/hybrid-load.js';
import { buildLoadBaselineEvidence } from '../../js/metrics/training-load.js';
import { buildReadinessSnapshot } from '../../js/analytics/readiness.js';
import { buildRecoveryBrief, humanLongDay } from '../../js/analytics/recovery-overview-model.js';
import { buildBodyweightModel, rateStatusLabel } from '../../js/metrics/bodyweight.js';
import { buildBalanceModel } from '../../js/analytics/balance.js';
import { buildMuscleLoadModel } from '../../js/analytics/muscle-load.js';
import {
  buildCalendarWeekStrength, indexSlotsByDate, weekStartOf,
} from '../../js/analytics/weekly-aggregate.js';
import { resolveRange, previousRange, inRange } from '../../js/analytics/ranges.js';
import { planOverviewBuckets } from '../../js/analytics/progress-overview.js';
import { buildRangeSummary } from '../../js/analytics/range-summary.js';
import { buildEnduranceModel } from '../../js/analytics/endurance.js';
import { buildExerciseDetailModel } from '../../js/analytics/exercise-detail.js';
import {
  bestEffortForRun, buildBestEfforts, formatEffortTime,
} from '../../js/analytics/best-efforts.js';
import { collectRunningHistory } from '../../js/analytics/running-detail.js';
import { buildRecordIndex } from '../../js/strength/pr-index.js';
import { resolveExercise } from '../../js/exercises/catalog.js';
import { resolveEffectiveDay } from '../../js/coaching/effective-day.js';
import { buildTodayCardModel } from '../../js/home/today-card.js';
import { buildHomeTodayDetails } from '../../js/home/home-model.js';
import {
  HOME_CARDS, HOME_PINNED_CARD, isCardVisible, normalizeUi, orderedCards,
} from '../../js/ui/customize.js';
import { studio3PrefsFromState } from '../../js/theme/tokens.studio3.js';

const WEEKDAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const WEEKDAY_SHORT = Object.freeze({ mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' });
const WEEKDAY_LONG = Object.freeze({ mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' });
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CATEGORY_LABELS = Object.freeze({
  strength: 'Strength',
  running: 'Running',
  walking: 'Walking',
  conditioning: 'Conditioning',
  endurance: 'Endurance',
  motorised: 'Motorsport',
  mindBody: 'Mind-body',
  other: 'Other',
});

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function round0(value) {
  return Math.round(Number(value) || 0);
}

function weekdayKeyOf(dateISO) {
  const [y, m, d] = String(dateISO).split('-').map(Number);
  if (!y || !m || !d) return 'mon';
  return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()];
}

function monthShort(dateISO) {
  const month = Number(String(dateISO).slice(5, 7));
  return MONTHS_SHORT[month - 1] || '';
}

function longDate(dateISO) {
  return humanLongDay(dateISO) || String(dateISO || '');
}

function longWeekRange(startISO, endISO) {
  if (!startISO || !endISO) return '';
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  if (sy === ey && sm === em) return `${sd} – ${ed} ${MONTHS_LONG[em - 1]} ${ey}`;
  const startMonth = MONTHS_SHORT[sm - 1] || '';
  const endMonth = MONTHS_SHORT[em - 1] || '';
  if (sy !== ey) return `${sd} ${startMonth} ${sy} – ${ed} ${endMonth} ${ey}`;
  return `${sd} ${startMonth} – ${ed} ${endMonth} ${ey}`;
}

function greetingFor(name) {
  const first = String(name || '').trim().split(/\s+/)[0] || 'Athlete';
  return `Good morning, ${first}`;
}

function formatDurationMinutes(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function formatPace(secondsPerKm) {
  const n = Number(secondsPerKm);
  if (!(n > 0)) return '';
  const total = Math.round(n);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} /km`;
}

function unitLabel(state) {
  return state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
}

function distanceUnit(state) {
  return state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
}

function formatDistanceKm(km, unit) {
  const n = Number(km) || 0;
  const value = unit === 'mi' ? n * 0.621371 : n;
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${unit}`;
}

function sessionSourceLabel(session) {
  if (session.sourceKind === 'manual') return 'Manual log';
  if (session.provenance && /garmin|fit/i.test(session.provenance)) return 'Garmin / FIT';
  if (session.provenance && /csv/i.test(session.provenance)) return 'CSV import';
  if (session.provenance && /gps/i.test(session.provenance)) return 'GPS activity';
  return session.origin === 'imported' ? 'Imported' : 'OpenHybrid';
}

function sessionToView(session) {
  const minutes = round1((Number(session.durationSec) || 0) / 60);
  const category = ACTIVITY_CATEGORIES.includes(session.category) ? session.category : 'other';
  return {
    id: session.id,
    title: session.title || activityTypeLabel(session.activityType),
    activityType: session.activityType,
    activityTypeLabel: activityTypeLabel(session.activityType),
    activitySubtype: session.activitySubtype || null,
    activitySubtypeLabel: session.activitySubtype ? activitySubtypeLabel(session.activitySubtype) : '',
    category,
    categoryLabel: CATEGORY_LABELS[category],
    localDate: session.localDate,
    startTime: session.startTime,
    startTs: session.startTs,
    minutes,
    durationSec: session.durationSec,
    rpe: session.rpe,
    rpeSource: session.rpeSource,
    rated: session.rpe != null,
    load: round1(session.load),
    distanceKm: session.distanceM != null ? Number(session.distanceM) / 1000 : null,
    recordedDistanceKm: session.recordedDistanceM != null ? Number(session.recordedDistanceM) / 1000 : null,
    motorised: session.motorised === true,
    avgHR: session.physiology?.avgHR ?? null,
    maxHR: session.physiology?.maxHR ?? null,
    highIntensityMinutes: session.physiology?.highIntensityMin ?? null,
    providerLoad: session.physiology?.trainingLoad ?? null,
    aerobicTE: session.physiology?.aerobicTrainingEffect ?? null,
    anaerobicTE: session.physiology?.anaerobicTrainingEffect ?? null,
    calories: session.physiology?.calories ?? null,
    sourceKind: session.sourceKind,
    origin: session.origin,
    sourceLabel: sessionSourceLabel(session),
    provenance: session.provenance || '',
    notes: session.notes || '',
    recordingId: session.recordingId || null,
    completeness: { ...session.completeness },
    eligibility: { ...session.eligibility },
  };
}

function emptyCategoryTotals() {
  return Object.fromEntries(ACTIVITY_CATEGORIES.map((category) => [category, {
    minutes: 0, load: 0, sessions: 0, ratedMinutes: 0, unratedMinutes: 0,
  }]));
}

/** Sum canonical daily output and canonical sessions for one inclusive window. */
function canonicalRangeTotals(accounting, range) {
  const categories = emptyCategoryTotals();
  let totalLoad = 0;
  let totalMinutes = 0;
  for (const row of accounting.daily) {
    if (!inRange(row.date, range)) continue;
    totalLoad += Number(row.total) || 0;
    for (const category of ACTIVITY_CATEGORIES) {
      const source = row.categories?.[category];
      if (!source) continue;
      const bucket = categories[category];
      bucket.minutes += Number(source.min) || 0;
      bucket.load += Number(source.load) || 0;
      bucket.sessions += Number(source.sessions) || 0;
      bucket.ratedMinutes += Number(source.ratedMin) || 0;
      bucket.unratedMinutes += Number(source.unratedMin) || 0;
    }
  }
  const sessions = accounting.sessions
    .filter((session) => inRange(session.localDate, range))
    .sort((a, b) => String(b.localDate).localeCompare(String(a.localDate))
      || Number(b.startTs || 0) - Number(a.startTs || 0)
      || String(a.id).localeCompare(String(b.id)));
  for (const category of ACTIVITY_CATEGORIES) totalMinutes += categories[category].minutes;
  let highIntensityMinutes = null;
  let zoneSessions = 0;
  let recordedMotorisedDistanceM = 0;
  for (const session of sessions) {
    if (session.physiology?.highIntensityMin != null) {
      highIntensityMinutes = (highIntensityMinutes || 0) + Number(session.physiology.highIntensityMin);
      zoneSessions += 1;
    }
    if (session.category === 'motorised' && session.recordedDistanceM != null) {
      recordedMotorisedDistanceM += Number(session.recordedDistanceM) || 0;
    }
  }
  const registeredSessions = sessions.filter((session) => session.registered !== true);
  const activeDaySet = new Set(sessions.map((session) => session.localDate).filter(Boolean));
  return {
    range,
    sessions,
    sessionCount: sessions.length,
    activeDays: activeDaySet.size,
    ratedSessions: sessions.filter((session) => session.rpe != null).length,
    unratedSessions: sessions.filter((session) => session.rpe == null).length,
    totalLoad: round1(totalLoad),
    totalMinutes: round1(totalMinutes),
    categories,
    highIntensityMinutes: highIntensityMinutes == null ? null : round1(highIntensityMinutes),
    zoneSessions,
    recordedMotorisedDistanceM: recordedMotorisedDistanceM > 0 ? recordedMotorisedDistanceM : null,
  };
}

function metricTotalsForRange(state, totals, rangeSummary) {
  const categories = totals.categories;
  const distanceUnitName = distanceUnit(state);
  return {
    sessions: totals.sessionCount,
    ratedSessions: totals.ratedSessions,
    unratedSessions: totals.unratedSessions,
    totalLoad: totals.totalLoad,
    totalMinutes: totals.totalMinutes,
    strengthMinutes: round1(categories.strength.minutes),
    conditioningMinutes: round1(categories.conditioning.minutes),
    runningMinutes: round1(categories.running.minutes),
    walkingMinutes: round1(categories.walking.minutes),
    enduranceMinutes: round1(categories.endurance.minutes),
    motorisedMinutes: round1(categories.motorised.minutes),
    mindBodyMinutes: round1(categories.mindBody.minutes),
    otherMinutes: round1(categories.other.minutes),
    strengthVolumeKg: rangeSummary?.volumeKg ?? 0,
    workingSets: rangeSummary?.workingSets ?? 0,
    activeDays: totals.activeDays ?? rangeSummary?.activeDays ?? 0,
    runKm: rangeSummary?.runKm ?? 0,
    walkKm: rangeSummary?.walkKm ?? 0,
    distanceUnit: distanceUnitName,
    highIntensityMinutes: totals.highIntensityMinutes,
    zoneSessions: totals.zoneSessions,
    recordedMotorisedDistanceM: totals.recordedMotorisedDistanceM,
    conditioningSessions: round0(categories.conditioning.sessions),
    strengthSessions: round0(categories.strength.sessions),
    runningSessions: round0(categories.running.sessions),
    walkingSessions: round0(categories.walking.sessions),
    motorisedSessions: round0(categories.motorised.sessions),
    enduranceSessions: round0(categories.endurance.sessions),
    mindBodySessions: round0(categories.mindBody.sessions),
    otherSessions: round0(categories.other.sessions),
  };
}

function averagePaceForRuns(runningHistory, range) {
  const runs = (runningHistory?.records || []).filter((record) => record.type === 'run'
    && record.paceEligible && inRange(record.date, range));
  const km = runs.reduce((sum, record) => sum + record.distanceKm, 0);
  const sec = runs.reduce((sum, record) => sum + record.durationSec, 0);
  return km > 0 && sec > 0 ? sec / km : null;
}

function best5kByRange(runningHistory, range) {
  let best = null;
  for (const record of runningHistory?.records || []) {
    if (record.type !== 'run' || !Array.isArray(record.splits) || !record.splits.length) continue;
    if (!inRange(record.date, range)) continue;
    const effort = bestEffortForRun(record, 5);
    if (!effort || !(effort.seconds > 0)) continue;
    if (!best || effort.seconds < best.seconds) {
      best = { seconds: effort.seconds, date: record.date, activityId: record.activityId, sessionId: record.sessionId || null };
    }
  }
  return best;
}

function seriesForWeeks(dailyRows, endWeekStart, weekCount, pick) {
  const points = [];
  for (let i = weekCount - 1; i >= 0; i -= 1) {
    const start = addDaysISO(endWeekStart, -7 * i);
    const end = addDaysISO(start, 6);
    let total = 0;
    let hasRow = false;
    for (const row of dailyRows) {
      if (row.date < start || row.date > end) continue;
      hasRow = true;
      total += Number(pick(row)) || 0;
    }
    points.push({ start, end, value: round1(total), hasRow });
  }
  return points;
}

function buildHomeWindow(state, accounting, index, runningHistory, todayISO, tz) {
  const endISO = addDaysISO(todayISO, -1);
  const startISO = addDaysISO(todayISO, -7);
  const range = {
    id: '7d',
    label: 'Last 7 days',
    startISO,
    endISO,
    days: 7,
    elapsedDays: 7,
    isPartial: false,
    spanLabel: formatWeekRange(startISO, endISO),
    spec: { id: '7d' },
  };
  const totals = canonicalRangeTotals(accounting, range);
  const summary = buildRangeSummary(state, { range, index });
  const balance = buildBalanceModel(state, { range });
  const metrics = metricTotalsForRange(state, totals, summary);
  const strengthWeek = totals.categories.strength;
  const strengthVolume = buildCalendarWeekStrength(state, { today: endISO, weekStart: weekStartOf(endISO), tz, index });
  const pace = averagePaceForRuns(runningHistory, range);
  return {
    range,
    startISO,
    endISO,
    label: formatWeekRange(startISO, endISO),
    days: WEEKDAYS.map((day, indexDay) => {
      const date = addDaysISO(startISO, indexDay);
      const daySessions = totals.sessions.filter((session) => session.localDate === date).map(sessionToView);
      const categoryMinutes = Object.fromEntries(ACTIVITY_CATEGORIES.map((category) => [category, 0]));
      const categoryLoad = Object.fromEntries(ACTIVITY_CATEGORIES.map((category) => [category, 0]));
      for (const session of totals.sessions) {
        if (session.localDate !== date) continue;
        const category = ACTIVITY_CATEGORIES.includes(session.category) ? session.category : 'other';
        categoryMinutes[category] += (Number(session.durationSec) || 0) / 60;
        categoryLoad[category] += Number(session.load) || 0;
      }
      const dominant = Object.entries(categoryMinutes).sort((a, b) => b[1] - a[1])[0];
      const minutes = round1(Object.values(categoryMinutes).reduce((sum, value) => sum + value, 0));
      const load = round1(Object.values(categoryLoad).reduce((sum, value) => sum + value, 0));
      return {
        dateISO: date,
        day,
        weekday: WEEKDAY_SHORT[day],
        dayNumber: Number(date.slice(8, 10)),
        monthShort: monthShort(date),
        isToday: date === todayISO,
        sessions: daySessions,
        minutes,
        load,
        ratedSessions: daySessions.filter((session) => session.rated).length,
        unratedSessions: daySessions.filter((session) => !session.rated).length,
        modality: minutes > 0 && dominant && dominant[1] > 0 ? dominant[0] : 'rest',
        categoryMinutes: Object.fromEntries(Object.entries(categoryMinutes).map(([key, value]) => [key, round1(value)])),
      };
    }),
    totals,
    metrics,
    summary,
    strength: {
      volumeKg: summary.volumeKg,
      sets: summary.workingSets,
      sessions: metrics.strengthSessions,
      minutes: metrics.strengthMinutes,
      volumeDeltaPct: null,
      mode: strengthWeek?.totalVolumeKg > 0 ? 'calendar-week' : 'window',
    },
    running: {
      km: summary.runKm,
      sessions: metrics.runningSessions,
      minutes: metrics.runningMinutes,
      paceSecPerKm: pace,
      walks: metrics.walkingSessions,
      walkKm: summary.walkKm,
    },
    conditioning: {
      minutes: metrics.conditioningMinutes,
      sessions: metrics.conditioningSessions,
      highIntensityMinutes: metrics.highIntensityMinutes,
      zoneSessions: metrics.zoneSessions,
    },
    motorised: {
      minutes: metrics.motorisedMinutes,
      sessions: metrics.motorisedSessions,
      recordedDistanceM: metrics.recordedMotorisedDistanceM,
    },
    balance,
  };
}

function buildProgressSection({
  state, accounting, index, runningHistory, todayISO, tz, rangeSpec, readiness, brief, program, last7,
}) {
  const earliest = accounting.sessions[0]?.localDate
    || state?.bodyWeightLog?.map((entry) => entry?.date).filter(Boolean).sort()[0]
    || null;
  const range = resolveRange(rangeSpec || '30d', todayISO, { earliestISO: earliest });
  const previous = previousRange(range);
  const totals = canonicalRangeTotals(accounting, range);
  const summary = buildRangeSummary(state, { range, index });
  const previousSummary = previous ? buildRangeSummary(state, { range: previous, index }) : null;
  const balance = buildBalanceModel(state, { range, previous });
  const endurance = buildEnduranceModel(state, { range, previous });
  const metrics = metricTotalsForRange(state, totals, summary);

  const rangeLabel = range.startISO ? longWeekRange(range.startISO, range.endISO) : 'All time';
  const previousRangeLabel = previous ? longWeekRange(previous.startISO, previous.endISO) : '';

  // Chart buckets use the existing Progress bucket owner.
  const buckets = planOverviewBuckets(range, range.startISO || earliest || range.endISO);
  const bucketSeries = buckets.map((bucket) => {
    let load = 0;
    let strengthLoad = 0;
    let conditioningLoad = 0;
    let runningLoad = 0;
    let motorisedLoad = 0;
    let sessions = 0;
    for (const row of accounting.daily) {
      if (row.date < bucket.startISO || row.date > bucket.endISO) continue;
      load += Number(row.total) || 0;
      strengthLoad += Number(row.categories?.strength?.load) || 0;
      conditioningLoad += Number(row.categories?.conditioning?.load) || 0;
      runningLoad += Number(row.categories?.running?.load) || 0;
      motorisedLoad += Number(row.categories?.motorised?.load) || 0;
      sessions += Number(row.sessions) || 0;
    }
    return {
      ...bucket,
      load: round1(load),
      strengthLoad: round1(strengthLoad),
      conditioningLoad: round1(conditioningLoad),
      runningLoad: round1(runningLoad),
      motorisedLoad: round1(motorisedLoad),
      sessions,
    };
  });

  // Strength chart series through the exercise-detail owner.
  const benchDetail = buildExerciseDetailModel(state, 'Barbell Bench Press', {
    rangeSpec: {
      id: range.id,
      ...(range.id === 'custom' ? { startISO: range.startISO, endISO: range.endISO } : {}),
    },
    metric: 'e1rm',
    now: new Date(`${todayISO}T12:00:00`),
  });
  const benchSessionSeries = (benchDetail.sessions || []).slice().reverse().map((entry) => ({
    date: entry.date,
    dateLabel: entry.dateLabel,
    value: entry.top?.weight != null ? Number(entry.top.weight) : null,
    reps: entry.top?.reps ?? null,
    e1rm: Number(entry.e1rm) || 0,
    topText: entry.top?.text || '',
    isPr: entry.isPr === true,
    activityId: entry.activityId,
  }));
  const benchChartValues = benchSessionSeries.map((point) => point.e1rm);

  // 5 km best-effort series within the selected buckets.
  const fiveKBuckets = bucketSeries.map((bucket) => {
    const effort = best5kByRange(runningHistory, { startISO: bucket.startISO, endISO: bucket.endISO });
    return {
      ...bucket,
      best5kSeconds: effort ? effort.seconds : null,
      best5kDate: effort ? effort.date : null,
      best5kActivityId: effort ? effort.activityId : null,
    };
  });
  const fiveKPointSeries = fiveKBuckets.map((bucket) => ({
    label: bucket.label,
    fullLabel: bucket.fullLabel || bucket.label,
    date: bucket.best5kDate,
    dateLabel: bucket.best5kDate ? `${monthShort(bucket.best5kDate)} ${Number(bucket.best5kDate.slice(8, 10))}` : '',
    value: bucket.best5kSeconds,
    activityId: bucket.best5kActivityId,
  }));
  const currentBest5k = best5kByRange(runningHistory, range);
  const previousBest5k = previous ? best5kByRange(runningHistory, previous) : null;
  const bestEfforts = buildBestEfforts(state, { todayISO, history: runningHistory });
  const best5kTarget = (bestEfforts.targets || []).find((target) => target.id === '5k') || null;

  const comparison = (current, previousValue) => {
    if (previousValue == null) return { hasPrevious: false, direction: 'none', text: 'No previous period to compare' };
    if (!previousValue && !current) return { hasPrevious: true, direction: 'flat', text: 'No activity in either period' };
    if (!previousValue) return { hasPrevious: true, direction: 'up', text: 'No previous-period activity' };
    const change = ((current - previousValue) / previousValue) * 100;
    const rounded = Math.round(change);
    if (rounded === 0) return { hasPrevious: true, direction: 'flat', text: 'Even with previous period' };
    return {
      hasPrevious: true,
      direction: rounded > 0 ? 'up' : 'down',
      text: `${rounded > 0 ? '+' : ''}${rounded}% vs previous period`,
    };
  };
  const prevTotals = previous ? canonicalRangeTotals(accounting, previous) : null;
  const comparisons = {
    load: comparison(totals.totalLoad, prevTotals?.totalLoad ?? null),
    sessions: comparison(totals.sessionCount, prevTotals?.sessionCount ?? null),
    minutes: comparison(totals.totalMinutes, prevTotals?.totalMinutes ?? null),
    volume: comparison(summary.volumeKg, previousSummary?.volumeKg ?? null),
    sets: comparison(summary.workingSets, previousSummary?.workingSets ?? null),
    runKm: comparison(summary.runKm, previousSummary?.runKm ?? null),
  };

  const benchLatest = benchSessionSeries[benchSessionSeries.length - 1] || null;
  const benchBest = benchDetail.rangeBest || benchDetail.best || null;
  const fiveKChange = () => {
    if (!currentBest5k) return { hasPrevious: false, direction: 'none', text: bestEfforts.note || 'No 5 km effort from recorded splits' };
    if (!previousBest5k) return { hasPrevious: false, direction: 'none', text: 'No previous-period 5 km effort' };
    const diff = Math.round(currentBest5k.seconds - previousBest5k.seconds);
    if (diff === 0) return { hasPrevious: true, direction: 'flat', text: 'Even with previous period' };
    // Lower time is faster.
    return {
      hasPrevious: true,
      direction: diff < 0 ? 'up' : 'down',
      text: `${diff < 0 ? '−' : '+'}${formatEffortTime(Math.abs(diff))} vs previous period`,
    };
  };

  const chartMetrics = {
    load: {
      id: 'load',
      label: 'Rated load',
      switchLabel: 'Rated load',
      value: round0(totals.totalLoad),
      valueText: Math.round(totals.totalLoad).toLocaleString('en-AU'),
      unit: 'pts',
      sub: `${totals.ratedSessions} of ${totals.sessionCount} sessions rated`,
      change: comparisons.load,
      points: bucketSeries.map((bucket) => ({ label: bucket.label, value: bucket.load, startISO: bucket.startISO, endISO: bucket.endISO })),
      hasData: totals.totalLoad > 0 || totals.ratedSessions > 0,
      provenance: 'loaded',
      note: 'Session RPE × duration. Unrated sessions contribute duration only — effort stays unknown.',
      lowerIsBetter: false,
      unitKind: 'load',
    },
    bench: {
      id: 'bench',
      label: 'Bench press',
      switchLabel: 'Bench',
      value: benchLatest?.value ?? null,
      valueText: benchLatest ? String(benchLatest.value) : '—',
      unit: benchLatest ? `${unitLabel(state)} × ${benchLatest.reps ?? '—'}` : '',
      sub: benchBest ? `Best est. 1RM ${Math.round(Number(benchBest.e1rm))} ${unitLabel(state)}` : 'No bench sets logged yet',
      change: benchDetail.change?.direction
        ? {
          hasPrevious: true,
          direction: benchDetail.change.direction === 'up' ? 'up' : benchDetail.change.direction === 'down' ? 'down' : 'flat',
          text: `${benchDetail.change.text || ''} over range`,
        }
        : { hasPrevious: false, direction: 'none', text: 'Not enough comparable sets to compare' },
      points: benchSessionSeries.map((point) => ({
        label: point.dateLabel,
        date: point.date,
        value: point.e1rm,
        actual: point.value,
        isPr: point.isPr,
        activityId: point.activityId,
      })),
      hasData: !!benchLatest,
      provenance: 'estimated',
      note: 'Dots plot Epley estimated 1RM; headline shows the latest top working set. Estimates, not tested maxes.',
      lowerIsBetter: false,
      unitKind: 'weight',
    },
    fiveK: {
      id: 'fiveK',
      label: '5 km time',
      switchLabel: '5 km',
      value: currentBest5k ? Math.round(currentBest5k.seconds) : null,
      valueText: currentBest5k ? formatEffortTime(currentBest5k.seconds) : '—',
      unit: '',
      sub: currentBest5k
        ? `Fastest 5 km in range · ${monthShort(currentBest5k.date)} ${Number(currentBest5k.date.slice(8, 10))}`
        : (best5kTarget && best5kTarget.timeLabel !== '—'
          ? `Best recorded effort ${best5kTarget.timeLabel}`
          : 'No 5 km effort from recorded splits yet'),
      change: fiveKChange(),
      points: fiveKPointSeries,
      hasData: !!currentBest5k,
      provenance: 'measured',
      note: 'Fastest contiguous 5 km from recorded run splits (lap-aligned; final partial lap interpolated). Walks are excluded.',
      lowerIsBetter: true,
      unitKind: 'duration',
    },
  };

  // Strength goals use the existing prGoals (target e1RM) and record index.
  const recordIndex = buildRecordIndex(state, { feedLimit: 20 });
  const goals = Object.entries(state?.prGoals || {})
    .map(([liftName, targetValue]) => {
      const target = Number(targetValue);
      if (!(target > 0)) return null;
      const canonical = resolveExercise(liftName);
      const identity = canonical?.id || `custom:${liftName}`;
      const row = (recordIndex.rows || []).find((candidate) => {
        const resolved = resolveExercise(candidate.lift);
        return (resolved?.id || `custom:${candidate.lift}`) === identity;
      });
      const current = row ? Number(row.bestE1rm) : null;
      const pct = current != null ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;
      return {
        lift: canonical?.name || liftName,
        rawLift: liftName,
        identity,
        currentE1rm: current,
        targetE1rm: target,
        unit: unitLabel(state),
        pct: Math.round(pct * 10) / 10,
        bestDate: row?.bestDate || null,
        hasData: current != null,
      };
    })
    .filter(Boolean);

  const highIntensityAvailable = totals.zoneSessions > 0;
  const muscle = buildMuscleLoadModel(state, {
    today: todayISO,
    weekStart: weekStartOf(last7.endISO),
    program,
  });
  const topMuscles = (muscle.muscles || [])
    .filter((row) => row.logged.total > 0)
    .sort((a, b) => b.logged.total - a.logged.total)
    .map((row) => ({
      id: row.id,
      name: row.name || row.id,
      credits: round1(row.logged.total),
      direct: round1(row.logged.direct),
      indirect: round1(row.logged.indirect),
      priority: row.priority,
      status: row.status,
      recovery: row.recovery,
      lastTrained: row.lastTrained,
      daysSince: row.daysSince,
    }));

  const bodyweightRangeDays = range.id === '7d' ? 7 : range.id === '30d' ? 30 : range.id === '3m' ? 90 : range.id === '1y' ? 365 : 0;
  const bodyweight = buildBodyweightModel(state, {
    now: new Date(`${todayISO}T12:00:00+11:00`),
    rangeDays: bodyweightRangeDays,
    tz,
  });

  const originCounts = {};
  const categoryCounts = {};
  for (const session of totals.sessions) {
    const source = sessionSourceLabel(session);
    originCounts[source] = (originCounts[source] || 0) + 1;
    categoryCounts[session.category] = (categoryCounts[session.category] || 0) + 1;
  }
  const ambiguous = (accounting.duplicates || []).filter((entry) => entry.ambiguous === true);
  const excluded = (accounting.excluded || []).length;

  return {
    range,
    rangeLabel,
    previousRange: previous,
    previousRangeLabel,
    summary: {
      ...summary,
      sessionCount: totals.sessionCount,
      ratedSessions: totals.ratedSessions,
      unratedSessions: totals.unratedSessions,
      totalLoad: totals.totalLoad,
      totalMinutes: totals.totalMinutes,
      ...metrics,
    },
    previousSummary: previousSummary ? {
      ...previousSummary,
      sessionCount: prevTotals?.sessionCount ?? 0,
      totalLoad: prevTotals?.totalLoad ?? 0,
      totalMinutes: prevTotals?.totalMinutes ?? 0,
      ...(prevTotals ? metricTotalsForRange(state, prevTotals, previousSummary) : {}),
    } : null,
    comparisons,
    totals,
    balance,
    endurance,
    buckets: bucketSeries,
    chartMetrics,
    strength: {
      goals,
      benchDetail,
      benchSessionSeries,
      records: recordIndex,
      recentEvents: recordIndex.allEvents.slice(0, 12),
    },
    running: {
      ...endurance,
      paceSecPerKm: averagePaceForRuns(runningHistory, range),
      bestEfforts,
      best5k: currentBest5k,
      best5kPoints: fiveKPointSeries,
      totalSessionsAllTime: (runningHistory.records || []).filter((record) => record.type === 'run').length,
    },
    conditioning: {
      minutes: metrics.conditioningMinutes,
      sessions: metrics.conditioningSessions,
      highIntensityMinutes: highIntensityAvailable ? totals.highIntensityMinutes : null,
      highIntensityAvailable,
      zoneSessions: totals.zoneSessions,
    },
    motorsport: {
      minutes: metrics.motorisedMinutes,
      sessions: metrics.motorisedSessions,
      recordedDistanceM: metrics.recordedMotorisedDistanceM,
      sessionsInRange: totals.sessions.filter((session) => session.category === 'motorised').map(sessionToView),
    },
    muscle: {
      ...muscle,
      topMuscles,
      label: `Week ${formatWeekRange(muscle.weekStart, muscle.weekEnd)}`,
    },
    bodyweight,
    provenance: {
      sources: originCounts,
      categories: categoryCounts,
      ambiguousDuplicates: ambiguous.length,
      ambiguousDetail: ambiguous.slice(0, 5),
      excludedCount: excluded,
      unratedSessions: totals.unratedSessions,
      missingPhysiology: totals.sessions.filter((session) => !session.physiology).length,
      missingDuration: totals.sessions.filter((session) => !(session.durationSec > 0)).length,
      missingRpe: totals.unratedSessions,
      latestSessionDate: totals.sessions[0]?.localDate || null,
      healthLatestDate: brief?.latestDate || null,
      bodyweightEntries: Array.isArray(state?.bodyWeightLog) ? state.bodyWeightLog.length : 0,
    },
  };
}

function buildProgressCards(state) {
  const ui = normalizeUi(state?.settings?.ui);
  return orderedCards('progress', state)
    .filter((card) => !ui.progress.hidden.includes(card.id))
    .map((card) => card.id);
}

/**
 * Build the full read-only Athlete Dashboard view model.
 *
 * @param {any} state
 * @param {{ todayISO?: string, tz?: string, now?: Date, range?: any, selectedWeekStart?: string, selectedDate?: string }} [options]
 */
export function buildAthleteDashboard(state, options = {}) {
  const todayISO = localDayKey(options.todayISO || new Date()) || localDayKey(new Date());
  const tz = options.tz;
  const now = options.now || new Date(`${todayISO}T12:00:00Z`);
  const index = indexSlotsByDate(state, { tz });
  const accounting = buildActivityAccounting(state, { throughDate: todayISO, tz, index });
  const program = Array.isArray(state?.customPrograms)
    ? state.customPrograms.find((entry) => entry?.id === state?.activeProgramId) || null
    : null;

  // ---- Recovery / readiness (one owner) ------------------------------------
  const readinessSnapshot = buildReadinessSnapshot(state, { todayISO, tz, index });
  const brief = buildRecoveryBrief(readinessSnapshot, state, { todayISO });
  const recoveryRows = Array.isArray(brief.rows) ? brief.rows : [];
  const signalRow = (id) => recoveryRows.find((row) => row.id === id) || null;
  const signals = {
    sleep: signalRow('sleepHours'),
    hrv: signalRow('hrv'),
    restingHR: signalRow('restingHR'),
  };

  // ---- Today decision (EffectiveDay + Today card owner) ---------------------
  const effectiveDay = resolveEffectiveDay({
    state, program, dateISO: todayISO, todayISO, index,
  });
  const todayCard = buildTodayCardModel({
    state,
    program,
    now,
    tz,
    effectiveDay,
  });
  const details = buildHomeTodayDetails({ state, program, card: todayCard, now });
  const cardFacts = details.facts || [];
  const exerciseFact = cardFacts.find((fact) => fact.key === 'exercises');
  const durationFact = cardFacts.find((fact) => fact.key === 'duration');
  const subtitleParts = [];
  if (todayCard.state === 'ready' && exerciseFact) {
    subtitleParts.push(`${exerciseFact.value} ${exerciseFact.label}`);
    if (durationFact) subtitleParts.push(`~${String(durationFact.value).replace('~', '')} min`);
  } else if (todayCard.state === 'ready' && todayCard.meta) {
    subtitleParts.push(todayCard.meta);
  } else if (todayCard.state === 'rest' || todayCard.state === 'completed' || todayCard.state === 'no_plan') {
    if (todayCard.meta) subtitleParts.push(todayCard.meta);
    else if (todayCard.guidance) subtitleParts.push(todayCard.guidance);
  } else if (todayCard.guidance) {
    subtitleParts.push(todayCard.guidance);
  }
  const decision = {
    state: todayCard.state || 'no_plan',
    tone: todayCard.tone || 'quiet',
    eyebrow: todayCard.eyebrow || 'Today',
    title: todayCard.title || 'Today',
    subtitle: subtitleParts.join(' · ') || todayCard.guidance || '',
    meta: todayCard.meta || '',
    guidance: todayCard.guidance || todayCard.description || '',
    primary: todayCard.primary || null,
    secondary: todayCard.secondary || null,
    preview: Array.isArray(todayCard.preview) ? todayCard.preview : [],
    programName: details.programName || todayCard.programName || '',
    weekContext: details.phaseLine || todayCard.weekContext || '',
    durationLabel: details.durationLabel || '',
    separateActivity: todayCard.separateActivity || null,
    completedEarlier: Array.isArray(todayCard.completedEarlier) ? todayCard.completedEarlier : [],
  };

  // ---- Home last-7-days window + weekly/daily owners -----------------------
  const runningHistory = collectRunningHistory(state, { today: todayISO, tz });
  const last7 = buildHomeWindow(state, accounting, index, runningHistory, todayISO, tz);
  const hybridLoad = buildHybridTrainingLoad(state, { todayISO, tz });
  const baselineEvidence = buildLoadBaselineEvidence(state, { throughDate: todayISO, index, tz });

  // ---- Weekly calendar (default: last completed Monday–Sunday week) --------
  const defaultWeekStart = weekStartOf(addDaysISO(todayISO, -1));
  const selectedWeekStart = options.selectedWeekStart || defaultWeekStart;
  const selectedWeekEnd = addDaysISO(selectedWeekStart, 6);
  const weekRange = {
    id: 'custom',
    label: 'Week',
    startISO: selectedWeekStart,
    endISO: selectedWeekEnd,
    days: 7,
    elapsedDays: 7,
    spanLabel: formatWeekRange(selectedWeekStart, selectedWeekEnd),
    spec: { id: 'custom', startISO: selectedWeekStart, endISO: selectedWeekEnd },
  };
  const weekTotals = canonicalRangeTotals(accounting, { startISO: selectedWeekStart, endISO: selectedWeekEnd });
  const weekSummary = buildRangeSummary(state, { range: weekRange, index });
  const weekMetrics = metricTotalsForRange(state, weekTotals, weekSummary);
  const weekBalance = buildBalanceModel(state, { range: weekRange });
  const weekDuplicates = (accounting.duplicates || []).filter((entry) => {
    const date = entry.date || null;
    if (!date) return false;
    return date >= selectedWeekStart && date <= selectedWeekEnd;
  });
  const weekDays = WEEKDAYS.map((day, offset) => {
    const dateISO = addDaysISO(selectedWeekStart, offset);
    const daySessions = weekTotals.sessions.filter((session) => session.localDate === dateISO).map(sessionToView);
    const effective = resolveEffectiveDay({
      state, program, dateISO, todayISO, index,
    });
    const plannedItems = (effective.items || []).filter((item) => item.source !== 'activity-only' && item.source !== 'manual-activity');
    const plannedTitles = plannedItems.map((item) => item.title).filter(Boolean);
    const plannedState = plannedItems.some((item) => item.state === 'planned' || item.state === 'in_progress')
      ? 'planned'
      : plannedItems.some((item) => item.state === 'completed') ? 'completed' : null;
    const totalsByCategory = emptyCategoryTotals();
    for (const session of daySessions) {
      const category = ACTIVITY_CATEGORIES.includes(session.category) ? session.category : 'other';
      totalsByCategory[category].minutes += session.minutes;
      totalsByCategory[category].load += session.load;
      totalsByCategory[category].sessions += 1;
    }
    const minutes = round1(daySessions.reduce((sum, session) => sum + session.minutes, 0));
    const load = round1(daySessions.reduce((sum, session) => sum + session.load, 0));
    const isToday = dateISO === todayISO;
    const isFuture = dateISO > todayISO;
    let status = 'rest';
    if (daySessions.length) status = 'completed';
    else if (plannedState === 'planned') status = isFuture ? 'planned' : 'planned';
    else if (plannedTitles.length && plannedState === 'completed' && !daySessions.length) status = 'rest';
    else if (!plannedTitles.length && !daySessions.length) status = isFuture ? 'rest' : 'rest';
    else if (daySessions.length && plannedTitles.length) status = 'completed';
    let title = '';
    if (daySessions.length) title = daySessions.map((session) => session.title).join(' · ');
    else if (plannedTitles.length) title = plannedTitles.join(' · ');
    else if (effective.restInfo?.skipped?.length) title = `Skipped: ${effective.restInfo.skipped.map((item) => item.title).join(', ')}`;
    else if (plannedState === 'completed' && plannedTitles.length) title = plannedTitles.join(' · ');
    else title = program ? 'Rest' : 'No activity';
    const categoriesWithTime = Object.entries(totalsByCategory).filter(([, value]) => value.minutes > 0);
    const dominant = categoriesWithTime.sort((a, b) => b[1].minutes - a[1].minutes)[0];
    const modality = dominant ? dominant[0] : (status === 'planned' ? 'planned' : 'rest');
    return {
      dateISO,
      day,
      weekday: WEEKDAY_SHORT[day],
      weekdayLong: WEEKDAY_LONG[day],
      dayNumber: Number(dateISO.slice(8, 10)),
      monthShort: monthShort(dateISO),
      isToday,
      isFuture,
      status,
      title,
      sessions: daySessions,
      plannedTitles,
      minutes,
      load,
      categoryMinutes: Object.fromEntries(Object.entries(totalsByCategory).map(([key, value]) => [key, round1(value.minutes)])),
      categoryLoad: Object.fromEntries(Object.entries(totalsByCategory).map(([key, value]) => [key, round1(value.load)])),
      modality,
      effectiveDay: {
        isRest: effective.restInfo?.isRest !== false,
        skipped: effective.restInfo?.skipped || [],
        movedAway: effective.restInfo?.movedAway || [],
        items: plannedItems.map((item) => ({ title: item.title, state: item.state, source: item.source })),
      },
    };
  });
  const week = {
    startISO: selectedWeekStart,
    endISO: selectedWeekEnd,
    range: weekRange,
    label: longWeekRange(selectedWeekStart, selectedWeekEnd),
    shortLabel: formatWeekRange(selectedWeekStart, selectedWeekEnd),
    isCurrentWeek: selectedWeekStart === weekStartOf(todayISO),
    containsToday: todayISO >= selectedWeekStart && todayISO <= selectedWeekEnd,
    previousWeekStart: addDaysISO(selectedWeekStart, -7),
    nextWeekStart: addDaysISO(selectedWeekStart, 7),
    days: weekDays,
    sessions: weekTotals.sessions.map(sessionToView),
    totals: weekTotals,
    metrics: weekMetrics,
    summary: weekSummary,
    balance: weekBalance,
    duplicates: weekDuplicates,
    selectedDate: options.selectedDate && options.selectedDate >= selectedWeekStart && options.selectedDate <= selectedWeekEnd
      ? options.selectedDate
      : (todayISO >= selectedWeekStart && todayISO <= selectedWeekEnd ? todayISO : null),
    title: 'Your training week',
  };

  // ---- Progress -------------------------------------------------------------
  const progress = buildProgressSection({
    state, accounting, index, runningHistory, todayISO, tz,
    rangeSpec: options.range || state?.settings?.ui?.progress?.range || '30d',
    readiness: readinessSnapshot,
    brief,
    program,
    last7,
  });

  // ---- Today performance cards ---------------------------------------------
  const weekEnd = last7.range.endISO;
  const weekStart = last7.range.startISO;
  const loadSpark = seriesForWeeks(accounting.daily, weekStart, 8, (row) => row.total)
    .map((point) => point.value);
  const benchDetail12w = buildExerciseDetailModel(state, 'Barbell Bench Press', {
    rangeSpec: { id: '12w', label: '12 weeks', days: 84 },
    metric: 'e1rm',
    now: new Date(`${todayISO}T12:00:00`),
  });
  const benchSeries = benchDetail12w.series || [];
  const benchLatest = benchSeries[benchSeries.length - 1] || null;
  const benchSession = benchDetail12w.sessions?.[0] || null;
  const fiveKPoints = [];
  for (let i = 7; i >= 0; i -= 1) {
    const start = addDaysISO(weekStart, -7 * i);
    const end = addDaysISO(start, 6);
    const effort = best5kByRange(runningHistory, { startISO: start, endISO: end });
    if (effort) fiveKPoints.push({ start, end, seconds: effort.seconds, date: effort.date });
  }
  const best5kAll = (buildBestEfforts(state, { todayISO, history: runningHistory }).targets || []).find((target) => target.id === '5k');
  const metrics = [
    {
      id: 'load',
      label: 'Rated load',
      value: last7.totals.totalLoad,
      valueText: Math.round(last7.totals.totalLoad).toLocaleString('en-AU'),
      unit: 'pts',
      sub: `${last7.totals.ratedSessions} of ${last7.totals.sessionCount} sessions rated`,
      sparkValues: loadSpark,
      hasSpark: loadSpark.some((value) => value > 0),
      targetText: '',
      provenance: 'loaded',
      note: 'Session RPE × duration, counted once per session. Unrated sessions stay unrated.',
    },
    {
      id: 'bench',
      label: 'Bench press',
      value: benchSession?.top?.weight ?? null,
      valueText: benchSession?.top?.weight != null ? String(benchSession.top.weight) : '—',
      unit: benchSession?.top?.weight != null ? `${unitLabel(state)} × ${benchSession.top.reps ?? '—'}` : '',
      sub: state?.prGoals?.['Barbell Bench Press']
        ? `Goal: ${state.prGoals['Barbell Bench Press']} ${unitLabel(state)} e1RM`
        : (benchLatest?.e1rm ? `Best est. 1RM ${Math.round(benchLatest.e1rm)} ${unitLabel(state)}` : 'No bench sets logged yet'),
      estimatedNote: benchLatest?.e1rm ? `Est. 1RM ${Math.round(benchLatest.e1rm)} ${unitLabel(state)}` : '',
      sparkValues: benchSeries.map((point) => Number(point.e1rm) || 0),
      hasSpark: benchSeries.length > 1,
      targetText: state?.prGoals?.['Barbell Bench Press'] ? String(state.prGoals['Barbell Bench Press']) : '',
      provenance: 'estimated',
      note: 'Epley e1RM is an estimate from valid working sets, not a tested max.',
    },
    {
      id: 'fiveK',
      label: '5 km time',
      value: best5kAll?.best?.seconds ?? null,
      valueText: best5kAll?.best ? best5kAll.timeLabel : '—',
      unit: '',
      sub: best5kAll?.best
        ? `Best recorded effort · ${monthShort(best5kAll.best.date)} ${Number(best5kAll.best.date.slice(8, 10))}`
        : 'No 5 km effort from splits yet',
      sparkValues: fiveKPoints.map((point) => point.seconds),
      hasSpark: fiveKPoints.length > 1,
      targetText: '',
      provenance: 'measured',
      note: 'Fastest contiguous 5 km from recorded run splits; walks excluded.',
    },
  ];

  // ---- Optional Today module cards (reusing settings.ui.home) --------------
  const ui = normalizeUi(state?.settings?.ui);
  const orderedHome = orderedCards('home', state)
    .filter((card) => !ui.home.hidden.includes(card.id))
    .map((card) => card.id);
  const volumeUsesLastCompletedWeek = buildMuscleLoadModel(state, {
    today: todayISO,
    weekStart: weekStartOf(last7.endISO),
    program,
  });
  const recentSessions = accounting.sessions
    .filter((session) => session.localDate <= todayISO)
    .slice()
    .sort((a, b) => String(b.localDate).localeCompare(String(a.localDate))
      || Number(b.startTs || 0) - Number(a.startTs || 0)
      || String(a.id).localeCompare(String(b.id)))
    .slice(0, 8)
    .map(sessionToView);
  const recentPrs = (progress.strength.records.allEvents || []).slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || Number(b.e1rm) - Number(a.e1rm) || String(a.lift).localeCompare(String(b.lift)))
    .slice(0, 6)
    .map((event) => ({
      lift: event.lift,
      date: event.date,
      e1rm: Math.round(Number(event.e1rm) * 10) / 10,
      previousBest: event.previousBest != null ? Math.round(Number(event.previousBest) * 10) / 10 : null,
      unit: unitLabel(state),
      setupLabel: event.setupLabel || '',
      conventionLabel: event.conventionLabel || '',
    }));
  const bodyweight = buildBodyweightModel(state, {
    now: new Date(`${todayISO}T12:00:00+11:00`),
    rangeDays: 30,
    tz,
  });
  const topMuscles = (volumeUsesLastCompletedWeek.muscles || [])
    .filter((row) => row.logged.total > 0)
    .sort((a, b) => b.logged.total - a.logged.total)
    .slice(0, 6)
    .map((row) => ({
      id: row.id,
      name: row.name || row.id,
      credits: round1(row.logged.total),
      direct: round1(row.logged.direct),
      indirect: round1(row.logged.indirect),
      status: row.status,
      recovery: row.recovery,
    }));

  const briefingReasons = [];
  briefingReasons.push({
    id: 'readiness',
    label: 'Readiness',
    value: brief.score != null ? `${brief.score} / 100` : (brief.baselineBuilding ? 'Building baseline' : 'Not enough signal'),
    tone: brief.tone === 'good' ? 'good' : brief.tone === 'moderate' ? 'warn' : 'neutral',
    note: brief.sentence,
    source: 'analytics/readiness.js · recovery-overview-model.js',
    provenance: 'estimated',
  });
  const toleranceEntries = Object.values(hybridLoad.summary.tolerance || {}).filter(Boolean);
  const primaryTolerance = toleranceEntries.find((item) => item.label === 'Resistance load') || toleranceEntries[0] || null;
  briefingReasons.push({
    id: 'load',
    label: 'Load balance',
    value: primaryTolerance && primaryTolerance.ratio != null
      ? `${primaryTolerance.ratio.toFixed(2)}× usual`
      : (baselineEvidence.sufficient ? 'Baseline established' : 'Building baseline'),
    tone: 'neutral',
    note: primaryTolerance?.text
      || baselineEvidence.message
      || 'Not enough dated training history to compare with your usual week yet.',
    source: 'metrics/hybrid-load.js · metrics/training-load.js',
    provenance: 'measured',
  });
  briefingReasons.push({
    id: 'consistency',
    label: 'Last 7 days',
    value: `${last7.totals.sessionCount} session${last7.totals.sessionCount === 1 ? '' : 's'}`,
    tone: 'good',
    note: `${last7.totals.ratedSessions} rated · ${last7.totals.unratedSessions} unrated · ${formatDurationMinutes(last7.totals.totalMinutes)} recorded. Unrated effort stays unknown.`,
    source: 'activities/accounting.js',
    provenance: 'measured',
  });
  if (brief.changes && brief.changes.length) {
    const change = brief.changes[0];
    briefingReasons.push({
      id: 'recovery-change',
      label: 'Recovery change',
      value: change.label,
      tone: change.tone === 'notable' ? 'warn' : change.tone === 'positive' ? 'good' : 'neutral',
      note: change.line,
      source: 'analytics/recovery-baseline.js',
      provenance: 'estimated',
    });
  } else {
    briefingReasons.push({
      id: 'recovery-context',
      label: 'Recovery context',
      value: brief.baselineBuilding ? 'Baseline' : (brief.updatedText || 'No readings'),
      tone: 'neutral',
      note: brief.summaryLine || brief.sentence,
      source: 'analytics/recovery-overview-model.js',
      provenance: brief.dataAvailability?.hasBiometric ? 'measured' : 'entered',
    });
  }

  const homeCards = {
    weekStrip: { id: 'weekStrip', pinned: true },
    insight: {
      id: 'insight',
      eyebrow: 'Training intelligence',
      headline: decision.state === 'ready'
        ? `${decision.title} is ready when you are`
        : decision.title,
      summary: brief.sentence,
      reasons: briefingReasons,
      linkLabel: 'Open daily briefing',
    },
    recovery: {
      id: 'recovery',
      rows: recoveryRows,
      changes: brief.changes || [],
      trend: brief.trend,
      summaryLine: brief.summaryLine,
      sentence: brief.sentence,
      dataAvailability: brief.dataAvailability,
      updatedText: brief.updatedText,
    },
    strengthWeek: { id: 'strengthWeek', metrics },
    recentActivity: { id: 'recentActivity', rows: recentSessions.slice(0, 4) },
    recentPRs: { id: 'recentPRs', events: recentPrs.slice(0, 4) },
    muscleMap: { id: 'muscleMap', muscles: topMuscles, label: `Week ${formatWeekRange(weekStartOf(last7.endISO), last7.endISO)}`, recovery: 'heuristic set credits from logged strength sets' },
    enduranceWeek: {
      id: 'enduranceWeek',
      running: last7.running,
      conditioning: last7.conditioning,
      motorised: last7.motorised,
    },
    hybridBalance: {
      id: 'hybridBalance',
      balance: last7.balance,
      totals: last7.metrics,
    },
    bodyweight: {
      id: 'bodyweight',
      model: bodyweight,
      statusLabel: rateStatusLabel(bodyweight.status),
    },
    volumeGuide: {
      id: 'volumeGuide',
      muscles: volumeUsesLastCompletedWeek.muscles.filter((row) => row.status && (row.logged.total > 0 || row.priority !== 'track')).slice(0, 8).map((row) => ({
        id: row.id,
        name: row.name || row.id,
        credits: round1(row.logged.total),
        priority: row.priority,
        status: row.status,
      })),
      summary: volumeUsesLastCompletedWeek.summary,
      label: `Week ${formatWeekRange(volumeUsesLastCompletedWeek.weekStart, volumeUsesLastCompletedWeek.weekEnd)}`,
    },
  };

  // ---- Today hero + readiness shape ----------------------------------------
  const homeMetrics = {
    last7,
    metrics,
    balance: last7.balance,
    strength: last7.strength,
    running: last7.running,
    conditioning: last7.conditioning,
    motorised: last7.motorised,
    bodyweight,
    bodyweightStatusLabel: rateStatusLabel(bodyweight.status),
    topMuscles,
    muscleMap: homeCards.muscleMap,
    volumeGuide: homeCards.volumeGuide,
    recentActivity: homeCards.recentActivity,
    recentPRs: homeCards.recentPRs,
    insight: homeCards.insight,
    recovery: homeCards.recovery,
    enduranceWeek: homeCards.enduranceWeek,
    hybridBalance: homeCards.hybridBalance,
  };

  // ---- Provenance & data quality -------------------------------------------
  const ambiguousAll = (accounting.duplicates || []).filter((entry) => entry.ambiguous === true);
  const dataQuality = {
    schemaVersion: state?.schemaVersion ?? null,
    localOnly: true,
    readOnly: true,
    sessionCount: accounting.sessions.length,
    duplicateCandidates: ambiguousAll.length,
    duplicateDetails: accounting.duplicates || [],
    excludedCount: (accounting.excluded || []).length,
    excludedDetails: accounting.excluded || [],
    missingWearable: !brief.dataAvailability?.hasNonLoadSignal,
    missingBodyweight: !bodyweight.latest,
    baselineBuilding: brief.baselineBuilding,
    loadBaseline: baselineEvidence,
    updatedDate: accounting.sessions[accounting.sessions.length - 1]?.localDate || null,
    notes: [
      'One physical session is counted once across Home, Week/History and Progress.',
      'Missing RPE means effort unknown, never zero load.',
      'Motorised duration/physiology is retained separately; recorded motorised distance never enters human-powered distance or pace.',
      'Readiness is a descriptive product heuristic, not a medical diagnosis.',
    ],
  };

  const athlete = {
    name: String(state?.settings?.name || 'Athlete').trim() || 'Athlete',
    greeting: greetingFor(state?.settings?.name || 'Athlete'),
    fitnessGoal: state?.settings?.fitnessGoal || null,
    fitnessLevel: state?.settings?.fitnessLevel || null,
    programName: program?.name || '',
    weekNumber: Number(state?.currentWeek || 0) || null,
    totalWeeks: Number(program?.totalWeeks || 0) || null,
    phaseLabel: details.phase?.authoredLabel || '',
    units: { weight: unitLabel(state), distance: distanceUnit(state) },
  };

  const today = {
    dateISO: todayISO,
    dateLabel: longDate(todayISO),
    weekday: WEEKDAY_LONG[weekdayKeyOf(todayISO)],
    greeting: athlete.greeting,
    decision,
    card: todayCard,
    details,
    effectiveDay,
    readiness: {
      hasScore: brief.hasScore === true && brief.score != null,
      score: brief.score != null ? brief.score : null,
      rawScore: brief.rawScore != null ? brief.rawScore : null,
      status: brief.status || '',
      tone: brief.tone || 'neutral',
      confidence: brief.confidence || 'none',
      inputCount: Number(readinessSnapshot.ready?.inputCount) || 0,
      limiting: brief.limiting || null,
      baselineBuilding: brief.baselineBuilding === true,
      baselineSufficient: brief.baselineSufficient === true,
      loadMissing: brief.loadMissing === true,
      updatedText: brief.updatedText || '',
      sentence: brief.sentence || '',
      summaryLine: brief.summaryLine || '',
      changes: brief.changes || [],
      rows: recoveryRows,
      signals,
      trend: brief.trend || null,
      dataAvailability: brief.dataAvailability || null,
      recommendation: readinessSnapshot.ready?.recommendation || '',
      evidence: readinessSnapshot.ready?.evidence || [],
      snapshot: readinessSnapshot,
      brief,
    },
    briefing: {
      headline: decision.title,
      summary: brief.sentence || decision.guidance,
      reasons: briefingReasons,
      readinessText: brief.score != null
        ? `${brief.score} / 100 · ${brief.status} · ${brief.confidence} confidence`
        : `${brief.status || 'No readiness score'} · ${brief.sentence}`,
      missing: brief.dataAvailability || null,
      updatedText: brief.updatedText || '',
    },
    last7,
    metrics,
    ...homeMetrics,
  };

  return {
    meta: {
      todayISO,
      tz: tz || null,
      generatedFor: 'OpenHybrid Athlete Dashboard 0.42 preview',
      readOnly: true,
      localOnly: true,
      cardLayout: orderedHome,
    },
    athlete,
    today,
    week,
    progress,
    // The canonical accounting snapshot is useful for the activity-detail sheet
    // and tests without each consumer re-running the engine.
    accounting: {
      sessions: accounting.sessions,
      duplicates: accounting.duplicates,
      excluded: accounting.excluded,
      daily: accounting.daily,
    },
    hybridLoad: {
      today: hybridLoad.today,
      summary: hybridLoad.summary,
      dimensions: hybridLoad.dimensions,
      windows: hybridLoad.windows,
      series: hybridLoad.series,
      duplicates: hybridLoad.duplicates,
      excluded: hybridLoad.excluded,
    },
    dataQuality,
  };
}

/**
 * Build the exact drill-down for one canonical activity. Read-only, on demand.
 * @param {any} state
 * @param {string} sessionId
 * @param {{ tz?: string }} [options]
 */
export function buildActivityDetail(state, sessionId, options = {}) {
  const accounting = buildActivityAccounting(state, { tz: options.tz });
  const session = accounting.sessions.find((entry) => entry.id === sessionId) || null;
  if (!session) return null;
  const contribution = buildActivityContributionModel(state, session, { tz: options.tz });
  return {
    session: sessionToView(session),
    contribution,
    raw: session,
  };
}

export {
  HOME_CARDS, HOME_PINNED_CARD, CATEGORY_LABELS, WEEKDAYS, WEEKDAY_SHORT, WEEKDAY_LONG,
  formatDurationMinutes, formatPace, formatDistanceKm, longWeekRange as formatLongWeekRange,
  isCardVisible, normalizeUi, studio3PrefsFromState,
};
