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
import { addDaysISO, daysBetween, formatWeekRange, localDayKey } from '../../js/dates.js';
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
  buildCalendarWeekStrength, indexSlotsByDate, weekStartOf, weekdayKeyOf,
} from '../../js/analytics/weekly-aggregate.js';
import { resolveRange, previousRange, inRange } from '../../js/analytics/ranges.js';
import { comparePeriodValues } from '../../js/analytics/period-comparison.js';
import { planOverviewBuckets } from '../../js/analytics/progress-overview.js';
import { buildRangeSummary } from '../../js/analytics/range-summary.js';
import { strengthRangeTotals } from './strength-accounting.js';
import { buildEnduranceModel } from '../../js/analytics/endurance.js';
import { buildExerciseDetailModel } from '../../js/analytics/exercise-detail.js';
import {
  bestEffortForRun, buildBestEfforts, formatEffortPace, formatEffortTime,
} from '../../js/analytics/best-efforts.js';
import { collectRunningHistory } from '../../js/analytics/running-detail.js';
import { buildRecordIndex } from '../../js/strength/pr-index.js';
import { exercisePerformanceHistory } from '../../js/workout/exercise-history.js';
import { activeSetupContext } from '../../js/analytics/comparability.js';
import { buildRecoveryMetricDetail } from '../../js/analytics/recovery-detail.js';
import { buildBodyMetricsModel } from '../../js/analytics/body-metrics.js';
import { buildPlanAnalytics } from '../../js/programs/plan-analytics.js';
import { recomputeLoadMetrics } from '../../js/brain/load_models.js';
import { formatFormTSB, streakView } from '../../js/metrics/metrics-load.js';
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
const PERFORMANCE_KINDS = Object.freeze([
  'load', 'lift', 'goal', 'running', 'conditioning', 'cycling',
  'bodyweight', 'recovery', 'consistency', 'motorsport',
]);
const CYCLING_TYPES = Object.freeze(['cycling', 'indoor_cycling', 'mountain_biking']);
const PERFORMANCE_KIND_LABELS = Object.freeze({
  load: 'Training load',
  lift: 'Strength lift',
  goal: 'Strength goal',
  running: 'Running',
  conditioning: 'Conditioning / F45',
  cycling: 'Cycling',
  bodyweight: 'Bodyweight',
  recovery: 'Recovery',
  consistency: 'Consistency',
  motorsport: 'Motorsport',
});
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

function formatNumberText(value) {
  return Math.round(Number(value) || 0).toLocaleString('en-AU');
}

function formatVolumeText(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '0';
  return Number.isInteger(numeric)
    ? numeric.toLocaleString('en-AU')
    : numeric.toLocaleString('en-AU', { maximumFractionDigits: 1, minimumFractionDigits: 0 });
}

// Canonical range summary view with full-precision strength totals from the
// single accounting owner (never the rounded display string of another view).
function buildCanonicalRangeSummary(state, options) {
  const owner = buildRangeSummary(state, options);
  const index = options?.index || indexSlotsByDate(state, {});
  const canonical = strengthRangeTotals(index, options?.range);
  return {
    ...owner,
    volumeKg: canonical.volumeKg,
    workingSets: canonical.workingSets,
    strengthReps: canonical.reps,
  };
}

function weekdayInfo(dateISO) {
  const key = weekdayKeyOf(dateISO) || 'mon';
  return { key, short: WEEKDAY_SHORT[key], long: WEEKDAY_LONG[key] };
}

function configuredWeekStart(state, dateISO) {
  const day = state?.settings?.weekStartDay === 'sun' ? 'sun' : 'mon';
  return weekStartOf(dateISO, day);
}

function addDaysRange(startISO, count) {
  return Array.from({ length: count }, (_, index) => ({
    dateISO: addDaysISO(startISO, index),
    week: weekdayInfo(addDaysISO(startISO, index)),
  }));
}

/** Sleep is stored in decimal hours; the athlete-facing readout uses h + m. */
function formatSleepHoursMinutes(hours) {
  if (hours == null || hours === '') return '—';
  const value = Number(hours);
  if (!Number.isFinite(value) || value < 0) return '—';
  const totalMinutes = Math.round(value * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h <= 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatSmartSleep(valueText) {
  const match = String(valueText || '').match(/^\s*(\d+(?:\.\d+)?)\s*h\s*$/);
  return match ? formatSleepHoursMinutes(Number(match[1])) : String(valueText || '');
}

function decorateRecoveryRow(row) {
  if (!row || typeof row !== 'object') return row;
  if (row.id === 'sleepHours' || row.metric === 'sleepHours') {
    return { ...row, valueText: formatSmartSleep(row.valueText) };
  }
  if (row.id === 'sleepConsistency' && typeof row.valueText === 'string') {
    const match = row.valueText.match(/^\s*(\d+(?:\.\d+)?)\s*h\s*±\s*(\d+(?:\.\d+)?)\s*h\s*$/);
    if (match) {
      return { ...row, valueText: `${formatSleepHoursMinutes(Number(match[1]))} ± ${formatSleepHoursMinutes(Number(match[2]))}` };
    }
  }
  return row;
}

function loadDisplaySummary({ knownLoad, sessionCount, loadKnownSessions, ratedSessions, unratedSessions }) {
  const total = Math.max(0, Number(sessionCount) || 0);
  const known = Math.max(0, Number(loadKnownSessions) || 0);
  const rated = Math.max(0, Number(ratedSessions) || 0);
  const unknown = Math.max(0, total - known);
  const knownValue = round1(knownLoad);
  const unrated = Math.max(0, Number(unratedSessions) || 0);
  const ratedWording = known === rated
    ? `${known} of ${total} session${total === 1 ? '' : 's'} rated`
    : `${known} of ${total} sessions with known load`;
  let state = 'complete';
  if (total === 0) state = 'empty';
  else if (known === 0) state = 'unknown';
  else if (unknown > 0) state = 'partial';
  const coverageText = total === 0
    ? 'No sessions recorded'
    : `${ratedWording}${unknown > 0 ? ` · ${unknown} unrated (effort unknown)` : ''}`;
  if (state === 'empty') {
    return {
      state, hasKnownLoad: false, knownLoad: knownValue, sessionCount: total,
      loadKnownSessions: known, ratedSessions: rated, unratedSessions: unrated,
      unknownSessions: 0, coverageText, headline: 'No sessions',
      valueText: '—', unit: '', detail: 'Nothing logged in this window.',
      tooltip: 'No sessions recorded. Missing effort is not zero load.',
    };
  }
  if (state === 'unknown') {
    const parts = [];
    if (unrated > 0) parts.push(`${unrated} unrated`);
    if (unknown > unrated) parts.push(`${unknown - unrated} missing duration`);
    return {
      state, hasKnownLoad: false, knownLoad: knownValue, sessionCount: total,
      loadKnownSessions: known, ratedSessions: rated, unratedSessions: unrated,
      unknownSessions: unknown, coverageText, headline: 'Load unknown',
      valueText: 'Unknown', unit: '', detail: `Effort unknown — ${parts.join(', ') || 'no rated sessions'}.`,
      tooltip: `Load is unknown, not zero: 0 of ${total} sessions have both RPE and duration.`,
    };
  }
  if (state === 'partial') {
    return {
      state, hasKnownLoad: true, knownLoad: knownValue, sessionCount: total,
      loadKnownSessions: known, ratedSessions: rated, unratedSessions: unrated,
      unknownSessions: unknown, coverageText, headline: formatNumberText(knownValue),
      valueText: formatNumberText(knownValue), unit: 'pts known',
      detail: `Partially known total — ${unknown} session${unknown === 1 ? '' : 's'} still unrated (effort unknown).`,
      tooltip: `Known sRPE load from ${known} of ${total} sessions; missing effort is unknown, not zero.`,
    };
  }
  return {
    state, hasKnownLoad: true, knownLoad: knownValue, sessionCount: total,
    loadKnownSessions: known, ratedSessions: rated, unratedSessions: unrated,
    unknownSessions: 0, coverageText, headline: formatNumberText(knownValue),
    valueText: formatNumberText(knownValue), unit: 'pts',
    detail: 'Every session has duration and RPE; load total is complete.',
    tooltip: `Complete sRPE load from ${known} of ${total} rated sessions.`,
  };
}

function dayLoadSummary(daySessions) {
  const known = daySessions.filter((session) => session.loadKnown);
  const rated = daySessions.filter((session) => session.rated);
  const unrated = daySessions.filter((session) => !session.rated);
  return loadDisplaySummary({
    knownLoad: known.reduce((sum, session) => sum + (Number(session.load) || 0), 0),
    sessionCount: daySessions.length,
    loadKnownSessions: known.length,
    ratedSessions: rated.length,
    unratedSessions: unrated.length,
  });
}

function compareKnownLoad(currentTotals, previousTotals, { isCurrentWeek = false } = {}) {
  if (!previousTotals) {
    return { hasPrevious: false, direction: 'none', text: 'No previous period to compare', isComparable: false };
  }
  const currentKnown = currentTotals.loadKnownSessions || 0;
  const previousKnown = previousTotals.loadKnownSessions || 0;
  if (!currentKnown && !previousKnown) {
    return { hasPrevious: true, direction: 'none', isComparable: false, text: 'No rated load in either period' };
  }
  if (!currentKnown) {
    return { hasPrevious: true, direction: 'none', isComparable: false, text: 'No rated load in this period' };
  }
  if (!previousKnown) {
    return { hasPrevious: true, direction: 'none', isComparable: false, text: 'No rated load in previous period' };
  }
  const base = comparePeriodValues({
    currentValue: Number(currentTotals.totalLoad) || 0,
    previousValue: Number(previousTotals.totalLoad) || 0,
    isCurrentWeek,
  });
  const partial = currentTotals.loadUnknownSessions > 0 || previousTotals.loadUnknownSessions > 0;
  const suffix = partial
    ? ` (known from ${currentKnown}/${currentTotals.sessionCount} vs ${previousKnown}/${previousTotals.sessionCount} rated)`
    : '';
  let text = base.isComparable
    ? `${base.percentageChange > 0 ? '+' : ''}${base.percentageChange}% vs previous period${suffix}`
    : `${base.message || 'Not enough rated load to compare'}${suffix}`;
  if (base.isComparable && currentTotals.loadUnknownSessions > 0) text = `Known load ${text}`;
  return {
    hasPrevious: true,
    isComparable: base.isComparable,
    direction: base.direction === 'up' ? 'up' : base.direction === 'down' ? 'down' : 'flat',
    percentageChange: base.percentageChange,
    partial,
    text,
  };
}

function comparisonText(current, previous, { lowerIsBetter = false, unit = '', decimals = 0, none = null } = {}) {
  if (previous == null || previous === 0) {
    return {
      hasPrevious: false, direction: 'none', isComparable: false,
      text: none || 'No previous-period value to compare',
    };
  }
  if (current == null) {
    return { hasPrevious: true, direction: 'none', isComparable: false, text: 'No value in this period' };
  }
  const currentNumber = Number(current);
  const previousNumber = Number(previous);
  if (!Number.isFinite(currentNumber) || !Number.isFinite(previousNumber)) {
    return { hasPrevious: false, direction: 'none', isComparable: false, text: 'No previous-period value to compare' };
  }
  // Canonical equal-length period comparison owner; the view only adds units.
  const base = comparePeriodValues({
    currentValue: currentNumber,
    previousValue: previousNumber,
    isCurrentWeek: false,
  });
  if (!base.isComparable) {
    return {
      hasPrevious: true,
      direction: base.direction || 'none',
      isComparable: false,
      text: base.message || none || 'No previous-period value to compare',
    };
  }
  const change = base.absoluteChange;
  const pct = base.percentageChange;
  const direction = base.direction;
  const favourable = lowerIsBetter ? change < 0 : change > 0;
  let text;
  if (pct === 0) text = 'Even with previous period';
  else if (Math.abs(pct) >= 1) text = `${pct > 0 ? '+' : ''}${pct}% vs previous period`;
  else {
    const delta = decimals > 0 ? Number(change.toFixed(decimals)) : Math.round(change);
    text = `${change > 0 ? '+' : ''}${delta}${unit ? ` ${unit}` : ''} vs previous period`;
  }
  return { hasPrevious: true, direction, isComparable: true, percentageChange: pct, favourable, text };
}

function moduleDisclosure({ source, calculation, freshness, coverage, limitations = [], missing = [] }) {
  return {
    source,
    calculation,
    freshness: freshness || 'Not recorded',
    coverage: coverage || 'Coverage not available',
    limitations: limitations.filter(Boolean),
    missing: missing.filter(Boolean),
  };
}

function periodNote(range) {
  if (!range) return '';
  if (range.id === 'all') return 'All recorded history through today; there is no previous equal-length period.';
  if (range.isPartial) {
    return `${range.startISO} to ${range.endISO} ends mid-week, so the final calendar week is incomplete. The previous period is equal-length and complete.`;
  }
  return `Inclusive local dates ${range.startISO} to ${range.endISO}; the previous period is the equal-length window immediately before it. Rolling periods end today.`;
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
    loadKnown: session.rpe != null && Number(session.durationSec) > 0,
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
  const ratedSessions = sessions.filter((session) => session.rpe != null).length;
  const unratedSessions = sessions.filter((session) => session.rpe == null).length;
  const loadKnownSessions = sessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0).length;
  const loadUnknownSessions = sessions.length - loadKnownSessions;
  const loadDisplay = loadDisplaySummary({
    knownLoad: totalLoad,
    sessionCount: sessions.length,
    loadKnownSessions,
    ratedSessions,
    unratedSessions,
  });
  return {
    range,
    sessions,
    sessionCount: sessions.length,
    activeDays: activeDaySet.size,
    ratedSessions,
    unratedSessions,
    loadKnownSessions,
    loadUnknownSessions,
    loadDisplay,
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
    loadKnownSessions: totals.loadKnownSessions,
    loadUnknownSessions: totals.loadUnknownSessions,
    loadDisplay: totals.loadDisplay,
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
    label: 'Last 7 completed days',
    shortLabel: 'Last 7 days',
    semantics: 'rolling-completed-days',
    includesToday: false,
    startISO,
    endISO,
    days: 7,
    elapsedDays: 7,
    isPartial: false,
    spanLabel: formatWeekRange(startISO, endISO),
    spec: { id: '7d' },
  };
  const totals = canonicalRangeTotals(accounting, range);
  const summary = buildCanonicalRangeSummary(state, { range, index });
  const balance = buildBalanceModel(state, { range });
  const metrics = metricTotalsForRange(state, totals, summary);
  const strengthWeek = totals.categories.strength;
  const strengthVolume = buildCalendarWeekStrength(state, { today: endISO, weekStart: configuredWeekStart(state, endISO), tz, index });
  const pace = averagePaceForRuns(runningHistory, range);
  const conditioningSessions = totals.sessions.filter((session) => session.category === 'conditioning');
  const conditioningZoneMinutes = conditioningSessions
    .map((session) => session.physiology?.highIntensityMin)
    .filter((value) => value != null);
  const conditioningZoneCount = conditioningSessions
    .filter((session) => session.physiology?.highIntensityMin != null).length;
  return {
    range,
    startISO,
    endISO,
    label: formatWeekRange(startISO, endISO),
    labelText: 'Last 7 completed days',
    includesToday: false,
    days: addDaysRange(startISO, 7).map(({ dateISO: date, week }) => {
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
      const loadSummary = dayLoadSummary(daySessions);
      return {
        dateISO: date,
        day: week.key,
        weekday: week.short,
        weekdayLong: week.long,
        dayNumber: Number(date.slice(8, 10)),
        monthShort: monthShort(date),
        isToday: date === todayISO,
        isCompletedDay: date <= addDaysISO(todayISO, -1),
        sessions: daySessions,
        minutes,
        load,
        loadSummary,
        loadState: loadSummary.state,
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
      highIntensityMinutes: conditioningZoneMinutes.length
        ? round1(conditioningZoneMinutes.reduce((sum, value) => sum + Number(value), 0))
        : null,
      highIntensityAvailable: conditioningZoneCount > 0,
      zoneSessions: conditioningZoneCount,
    },
    motorised: {
      minutes: metrics.motorisedMinutes,
      sessions: metrics.motorisedSessions,
      recordedDistanceM: metrics.recordedMotorisedDistanceM,
    },
    balance,
  };
}

function canonicalLiftIdentity(name) {
  const canonical = resolveExercise(name);
  return {
    canonicalName: canonical?.name || String(name || ''),
    identity: canonical?.id || `custom:${String(name || '').trim()}`,
  };
}

function buildStrengthGoalModel(state, todayISO, recordIndex) {
  const unit = unitLabel(state);
  const rows = Array.isArray(recordIndex?.rows) ? recordIndex.rows : [];
  const rowFor = (rawLift) => {
    const { identity } = canonicalLiftIdentity(rawLift);
    const row = rows.find((candidate) => {
      const resolved = resolveExercise(candidate.lift);
      return (resolved?.id || `custom:${candidate.lift}`) === identity;
    }) || null;
    return { identity, row };
  };
  const actualPerformance = (rawLift, targetReps) => {
    const { canonicalName } = canonicalLiftIdentity(rawLift);
    const setup = activeSetupContext(state, canonicalName);
    let history = [];
    try {
      history = exercisePerformanceHistory(state, canonicalName, {
        setupId: setup.setupId,
        beforeDate: todayISO,
      });
    } catch {
      history = [];
    }
    let bestAtReps = null;
    let achievedSet = null;
    for (const session of history) {
      for (const set of session.workingSets || []) {
        const weight = Number.parseFloat(set?.w);
        const reps = Number.parseInt(set?.r, 10);
        if (!(weight > 0) || !(reps >= targetReps)) continue;
        const candidate = { date: session.date, weight: round1(weight), reps };
        if (!bestAtReps || candidate.weight > bestAtReps.weight
          || (candidate.weight === bestAtReps.weight && String(candidate.date) > String(bestAtReps.date))) {
          bestAtReps = candidate;
        }
        if (candidate.weight > 0) {
          if (!achievedSet || candidate.weight > achievedSet.weight
            || (candidate.weight === achievedSet.weight && String(candidate.date) > String(achievedSet.date))) {
            achievedSet = candidate;
          }
        }
      }
    }
    return { bestAtReps, achievedSet, sessions: history.length, setupLabel: setup.label || setup.displayLabel || '' };
  };

  const goals = [];
  const descriptors = Array.isArray(state?.strengthGoals) ? state.strengthGoals : [];
  descriptors.forEach((descriptor, index) => {
    if (!descriptor || typeof descriptor !== 'object') return;
    const rawLift = String(descriptor.exercise || descriptor.lift || '').trim();
    if (!rawLift) return;
    const type = String(descriptor.type || descriptor.kind || '').trim().toLowerCase();
    const goalType = ['actual', 'reps', 'rep'].includes(type) ? 'actual' : 'estimated_1rm';
    const friendly = String(descriptor.label || '').trim();
    const { canonicalName, identity } = canonicalLiftIdentity(rawLift);
    const name = friendly || canonicalName;
    const { row } = rowFor(rawLift);
    const currentE1rm = row ? Number(row.bestE1rm) : null;
    const bestDate = row?.bestDate || null;
    const goalUnit = String(descriptor.unit || unit) === 'lbs' || String(descriptor.unit || unit) === 'lb' ? 'lb' : 'kg';
    const id = String(descriptor.id || `goal-${goalType}-${identity}-${index}`);
    if (goalType === 'actual') {
      const targetWeight = Number(descriptor.weight ?? descriptor.targetWeight ?? descriptor.weightKg);
      const targetReps = Number.parseInt(descriptor.reps ?? descriptor.targetReps, 10);
      if (!(targetWeight > 0) || !(targetReps >= 1)) return;
      const performance = actualPerformance(rawLift, targetReps);
      const achieved = !!(performance.achievedSet
        && performance.achievedSet.weight >= targetWeight
        && performance.achievedSet.reps >= targetReps);
      const bestAtReps = performance.bestAtReps;
      const pct = achieved
        ? 100
        : bestAtReps
          ? Math.max(0, Math.min(100, Math.round((bestAtReps.weight / targetWeight) * 1000) / 10))
          : 0;
      const targetText = `${targetWeight} ${goalUnit} × ${targetReps}`;
      const actualNote = achieved && performance.achievedSet
        ? `Observed ${performance.achievedSet.weight} ${goalUnit} × ${performance.achievedSet.reps} on ${performance.achievedSet.date}`
        : bestAtReps
          ? `Best observed at ${targetReps}+ reps: ${bestAtReps.weight} ${goalUnit} × ${bestAtReps.reps} on ${bestAtReps.date}`
          : `No observed ${targetReps}-rep working set yet`;
      goals.push({
        id, lift: name, canonicalLift: canonicalName, rawLift, identity,
        goalType: 'actual', type: 'actual', legacy: false,
        label: `${name} ${targetWeight} ${goalUnit} × ${targetReps}`,
        targetWeight, targetReps, targetE1rm: null, targetText,
        unit: goalUnit,
        currentE1rm, bestDate, hasData: currentE1rm != null || !!performance.bestAtReps,
        currentActual: bestAtReps,
        achievedEvidence: achieved ? performance.achievedSet : null,
        achieved, pct: Math.round(pct * 10) / 10,
        status: achieved ? 'achieved' : bestAtReps ? 'in_progress' : 'no_evidence',
        statusLabel: achieved ? 'Achieved' : 'Not achieved',
        actualNote,
        e1rmNote: currentE1rm != null
          ? `Best est. 1RM ${Math.round(currentE1rm * 10) / 10} ${goalUnit} (estimate; does not satisfy an actual rep goal)`
          : '',
        setupLabel: performance.setupLabel,
        source: 'workout/exercise-history.js',
      });
      return;
    }
    const targetE1rm = Number(descriptor.weight ?? descriptor.targetE1rm ?? descriptor.target ?? descriptor.weightKg);
    if (!(targetE1rm > 0)) return;
    const pct = currentE1rm != null ? Math.max(0, Math.min(100, (currentE1rm / targetE1rm) * 100)) : 0;
    const achieved = currentE1rm != null && currentE1rm >= targetE1rm;
    goals.push({
      id, lift: name, canonicalLift: canonicalName, rawLift, identity,
      goalType: 'estimated_1rm', type: 'estimated_1rm', legacy: false,
      label: `${name} ${targetE1rm} ${goalUnit} estimated 1RM`,
      targetWeight: targetE1rm, targetReps: null, targetE1rm, targetText: `${targetE1rm} ${goalUnit} estimated 1RM`,
      unit: goalUnit,
      currentE1rm, bestDate, hasData: currentE1rm != null,
      achieved, pct: Math.round(pct * 10) / 10,
      status: achieved ? 'achieved' : currentE1rm != null ? 'in_progress' : 'no_evidence',
      statusLabel: achieved ? 'Achieved' : 'Not achieved',
      actualNote: '',
      e1rmNote: 'Epley estimated 1RM from valid comparable working sets — not a tested maximum.',
      setupLabel: row?.setupLabel || '',
      source: 'strength/pr-index.js',
    });
  });

  for (const [liftName, targetValue] of Object.entries(state?.prGoals || {})) {
    const target = Number(targetValue);
    if (!(target > 0)) continue;
    const { canonicalName, identity } = canonicalLiftIdentity(liftName);
    const { row } = rowFor(liftName);
    const current = row ? Number(row.bestE1rm) : null;
    const pct = current != null ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;
    const achieved = current != null && current >= target;
    goals.push({
      id: `legacy-prgoal-${identity}`,
      lift: canonicalName,
      canonicalLift: canonicalName,
      rawLift: liftName,
      identity,
      goalType: 'estimated_1rm', type: 'estimated_1rm', legacy: true,
      label: `${canonicalName} ${target} ${unit} estimated 1RM`,
      targetWeight: target, targetReps: null, targetE1rm: target,
      targetText: `${target} ${unit} estimated 1RM`,
      unit,
      currentE1rm: current,
      targetE1rm: target,
      bestDate: row?.bestDate || null,
      hasData: current != null,
      achieved,
      pct: Math.round(pct * 10) / 10,
      status: achieved ? 'achieved' : current != null ? 'in_progress' : 'no_evidence',
      statusLabel: achieved ? 'Achieved' : 'Not achieved',
      actualNote: '',
      e1rmNote: 'Existing prGoals target: interpreted as an estimated 1RM target, preserving the original goal semantics.',
      setupLabel: row?.setupLabel || '',
      source: 'strength/pr-index.js',
    });
  }
  return goals;
}

function buildLiftOptions(recordIndex, goals) {
  const options = [];
  const seen = new Set();
  const add = (name) => {
    const { canonicalName, identity } = canonicalLiftIdentity(name);
    if (!canonicalName || seen.has(identity)) return;
    seen.add(identity);
    options.push({ id: identity, name: canonicalName, label: canonicalName });
  };
  for (const row of recordIndex?.rows || []) add(row.lift);
  for (const goal of goals || []) add(goal.canonicalLift || goal.rawLift);
  return options;
}

function normalizePerformanceConfig(rawConfig, { liftOptions = [], goals = [] } = {}) {
  const hasConfig = rawConfig && typeof rawConfig === 'object' && Array.isArray(rawConfig.indicators);
  const rawIndicators = hasConfig ? rawConfig.indicators : null;
  const indicators = [];
  const usedIds = new Set();
  const defaultLift = liftOptions[0]?.name || null;
  const defaultGoal = goals[0]?.id || null;
  const source = rawIndicators || [
    { kind: 'load' },
    ...(defaultLift ? [{ kind: 'lift', lift: defaultLift }] : []),
    { kind: 'running' },
  ];
  source.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const kind = String(entry.kind || entry.type || '').trim();
    if (!PERFORMANCE_KINDS.includes(kind)) return;
    let id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : `ind-${kind}-${index}`;
    if (usedIds.has(id)) id = `${id}-${index}`;
    usedIds.add(id);
    const normalized = { id, kind, hidden: entry.hidden === true };
    if (kind === 'lift') {
      const requested = String(entry.lift || '').trim();
      const matchLift = liftOptions.find((option) => option.name === requested || option.id === requested)
        || liftOptions[0]
        || null;
      normalized.lift = matchLift?.name || null;
      normalized.liftId = matchLift?.id || null;
    }
    if (kind === 'goal') {
      const requested = String(entry.goalId || '').trim();
      const matchGoal = goals.find((goal) => goal.id === requested)
        || goals.find((goal) => goal.rawLift === requested || goal.lift === requested || goal.label === requested)
        || goals[0]
        || null;
      normalized.goalId = matchGoal?.id || null;
    }
    indicators.push(normalized);
  });
  return { indicators };
}

function buildAnalyticalModules(ctx) {
  const {
    state, accounting, index, runningHistory, todayISO, tz, range, previous, rangeLabel, previousRangeLabel,
    totals, prevTotals, summary, previousSummary, balance, endurance, previousEndurance, metrics,
    bucketSeries, bestEfforts, bodyweight, muscle, topMuscles, brief, program, goals, recordIndex, last7,
  } = ctx;
  const unit = unitLabel(state);
  const distUnit = distanceUnit(state);
  const modules = [];
  const exerciseRangeSpec = {
    id: range.id,
    ...(range.id === 'custom' ? { startISO: range.startISO, endISO: range.endISO } : {}),
  };
  const daysInRange = range.days || (range.startISO && range.endISO ? Math.max(1, (daysBetween(range.startISO, range.endISO) ?? 0) + 1) : null);
  const selectedPartialNote = periodNote(range);
  const latestSessionDate = totals.sessions[0]?.localDate || null;
  const latestStrengthDate = totals.sessions.filter((session) => session.category === 'strength')
    .map((session) => session.localDate).sort().pop() || null;

  const makeDelta = (label, current, previousValue, { lowerIsBetter = false, unitLabelText = '', decimals = 0, format = null } = {}) => {
    const fmt = format || ((value) => {
      if (value == null) return '—';
      if (decimals > 0) return `${Number(value).toFixed(decimals)}${unitLabelText ? ` ${unitLabelText}` : ''}`;
      return `${Math.round(Number(value)).toLocaleString('en-AU')}${unitLabelText ? ` ${unitLabelText}` : ''}`;
    });
    if (previousValue == null) {
      return { label, current: fmt(current), previous: '—', text: 'No previous period to compare', direction: 'none', isComparable: false };
    }
    const result = comparisonText(current, previousValue, { lowerIsBetter, unit: unitLabelText, decimals });
    const currentDisplay = fmt(current);
    const previousDisplay = fmt(previousValue);
    let text = result.text;
    if (result.isComparable && decimals > 0 && Math.abs(Number(current) - Number(previousValue)) < 1) {
      const delta = Number(current) - Number(previousValue);
      const rounded = Number(delta.toFixed(decimals));
      text = `${rounded > 0 ? '+' : ''}${rounded} ${unitLabelText} vs previous period`.replace('  ', ' ');
    }
    return { ...result, label, current: currentDisplay, previous: previousDisplay, text };
  };

  // ── 1. Strength + rep-specific progression ────────────────────────────────
  {
    const configuredLifts = (ctx.performanceConfig?.indicators || [])
      .filter((entry) => !entry.hidden && entry.kind === 'lift' && entry.lift)
      .map((entry) => entry.lift);
    const goalLifts = goals.map((goal) => goal.canonicalLift || goal.rawLift);
    const recordLifts = (recordIndex.rows || []).slice(0, 3).map((row) => row.lift);
    const liftNames = [];
    for (const name of [...configuredLifts, ...goalLifts, ...recordLifts]) {
      if (name && !liftNames.includes(name)) liftNames.push(name);
    }
    const liftDetails = liftNames.slice(0, 5).map((name) => {
      const detail = buildExerciseDetailModel(state, name, {
        rangeSpec: exerciseRangeSpec, metric: 'e1rm', now: new Date(`${todayISO}T12:00:00Z`),
      });
      const latestSession = (detail.sessions || [])[0] || null;
      const best = detail.rangeBest || detail.best || null;
      const latestDate = latestSession?.date || best?.date || null;
      return {
        lift: name,
        latestTop: latestSession?.top?.text || '—',
        latestDate,
        bestE1rm: best ? Math.round(Number(best.e1rm) * 10) / 10 : null,
        unit,
        change: detail.change?.text || null,
        hasData: detail.hasData === true,
      };
    });
    const goalRows = goals.map((goal) => ({
      label: goal.label,
      value: goal.goalType === 'actual'
        ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps}` : '—')
        : (goal.currentE1rm != null ? `${Math.round(goal.currentE1rm * 10) / 10} ${goal.unit} est. 1RM` : '—'),
      note: `${goal.statusLabel} · ${goal.goalType === 'actual' ? goal.actualNote : `target ${goal.targetE1rm} ${goal.unit} est. 1RM`}`,
      achieved: goal.achieved,
      goalType: goal.goalType,
    }));
    const comparisons = [
      makeDelta('Strength volume', summary.volumeKg, previousSummary?.volumeKg ?? null, { unitLabelText: unit }),
      makeDelta('Working sets', summary.workingSets, previousSummary?.workingSets ?? null),
    ];
    modules.push({
      id: 'strengthProgression',
      title: 'Strength & rep-specific progression',
      eyebrow: 'Strength',
      summary: `${formatNumberText(summary.workingSets)} working sets · ${formatVolumeText(summary.volumeKg)} ${unit} lifted · ${goals.filter((goal) => goal.achieved).length} of ${goals.length} strength goals achieved`,
      headline: `${formatVolumeText(summary.volumeKg)} ${unit}`,
      headlineLabel: 'Volume lifted in selected period',
      rangeLabel,
      previousLabel: previousRangeLabel,
      partial: range.isPartial === true,
      partialNote: selectedPartialNote,
      empty: summary.workingSets === 0 && liftDetails.every((entry) => !entry.hasData),
      emptyHeadline: 'No comparable strength sets in this range',
      metrics: [
        { label: 'Working sets', value: formatNumberText(summary.workingSets), note: 'Completed working sets; warm-ups excluded' },
        { label: 'Volume lifted', value: `${formatVolumeText(summary.volumeKg)} ${unit}`, note: 'Completed working-set volume from shared set accounting' },
        { label: 'Strength time', value: formatDurationMinutes(metrics.strengthMinutes), note: `${metrics.strengthSessions} strength session${metrics.strengthSessions === 1 ? '' : 's'}` },
        { label: 'Best estimated 1RM', value: liftDetails.filter((entry) => entry.bestE1rm != null).sort((a, b) => b.bestE1rm - a.bestE1rm)[0]
          ? `${liftDetails.filter((entry) => entry.bestE1rm != null).sort((a, b) => b.bestE1rm - a.bestE1rm)[0].bestE1rm} ${unit}` : '—' },
      ],
      comparisons,
      details: [
        ...liftDetails.map((entry) => ({
          label: entry.lift,
          value: entry.latestTop,
          note: `${entry.bestE1rm != null ? `Range best est. 1RM ${entry.bestE1rm} ${unit} · ` : ''}${entry.latestDate ? `latest ${entry.latestDate}` : 'no sets in range'}${entry.change ? ` · ${entry.change}` : ''}`,
        })),
        ...goalRows,
      ],
      notes: ['Actual rep goals require an observed working set at the target load and reps; estimated 1RM never substitutes for an actual rep goal.'],
      disclosure: moduleDisclosure({
        source: 'analytics/exercise-detail.js · analytics/range-summary.js · workout/exercise-history.js',
        calculation: 'Volume and working sets are sums from the canonical range-summary owner. Estimated 1RM is Epley from comparable setup/convention working sets; actual goals check observed working sets at or above the target weight and reps.',
        freshness: latestStrengthDate ? `Latest strength session date in range ${latestStrengthDate}` : 'No strength session in range',
        coverage: `${summary.strengthSessions} strength sessions · ${summary.workingSets} working sets · comparison period ${previousSummary?.workingSets ?? 0} sets`,
        limitations: [
          'Estimated 1RM is a model estimate, not a tested maximum.',
          'Different setups or calculation conventions are never merged into one lift comparison.',
          'Rep-specific goals are not marked achieved from estimated 1RM alone.',
        ],
        missing: summary.workingSets === 0 ? ['No comparable working sets in the selected range.'] : [],
      }),
    });
  }

  // ── 2. Muscle-group exposure / working sets ───────────────────────────────
  {
    const currentWeekStart = configuredWeekStart(state, addDaysISO(todayISO, -1));
    const previousWeekStart = addDaysISO(currentWeekStart, -7);
    const currentMuscle = buildMuscleLoadModel(state, { today: todayISO, weekStart: currentWeekStart, program });
    const previousMuscle = buildMuscleLoadModel(state, { today: todayISO, weekStart: previousWeekStart, program });
    const currentTop = (currentMuscle.muscles || []).filter((row) => row.logged.total > 0)
      .sort((a, b) => b.logged.total - a.logged.total);
    const prevTotal = round1((previousMuscle.muscles || []).reduce((sum, row) => sum + (Number(row.logged?.total) || 0), 0));
    const currentTotal = round1((currentMuscle.muscles || []).reduce((sum, row) => sum + (Number(row.logged?.total) || 0), 0));
    const displayWeek = (model) => `${formatWeekRange(model.weekStart, model.weekEnd)}`;
    modules.push({
      id: 'muscleExposure',
      title: 'Muscle-group exposure & working sets',
      eyebrow: 'Muscle load',
      summary: `${formatNumberText(currentTotal)} set credits across ${currentTop.length} trained muscle${currentTop.length === 1 ? '' : 's'} · ${formatNumberText(summary.workingSets)} working sets in selected range`,
      headline: `${formatNumberText(summary.workingSets)} sets`,
      headlineLabel: `Working sets in ${rangeLabel}`,
      rangeLabel: `Week ${displayWeek(currentMuscle)} (last completed calendar week)`,
      previousLabel: `Week ${displayWeek(previousMuscle)}`,
      partial: false,
      partialNote: 'Muscle exposure uses the last completed calendar week regardless of the selected range; selected-range working sets are shown alongside. Missing muscles are not zero.',
      empty: currentTop.length === 0,
      emptyHeadline: 'No strength sets logged in the last completed week',
      metrics: [
        { label: 'Logged set credits', value: formatNumberText(currentTotal), note: 'Weighted exercise-classification heuristic' },
        { label: 'Previous week credits', value: formatNumberText(prevTotal), note: 'Same muscle-load owner, prior calendar week' },
        { label: 'Working sets · selected range', value: formatNumberText(summary.workingSets), note: 'Canonical range-summary owner' },
        { label: 'Muscles trained', value: String(currentTop.length), note: `${currentMuscle.summary?.recovering ?? 0} recovering · ${currentMuscle.summary?.ready ?? 0} ready · ${currentMuscle.summary?.fresh ?? 0} fresh` },
      ],
      comparisons: [
        makeDelta('Weekly set credits', currentTotal, prevTotal || null),
        makeDelta('Selected-range working sets', summary.workingSets, previousSummary?.workingSets ?? null),
      ],
      details: currentTop.slice(0, 8).map((row) => ({
        label: row.name || row.id,
        value: `${round1(row.logged.total)} credits`,
        note: `${round1(row.logged.direct)} direct · ${round1(row.logged.indirect)} assisting · ${row.priority || 'track'} · ${row.status?.label || 'tracked'}${row.daysSince != null ? ` · ${row.daysSince} day${row.daysSince === 1 ? '' : 's'} since trained` : ''}`,
      })),
      notes: ['Muscle credits are a transparent heuristic from logged strength working sets; heart rate and class type never create muscle volume.'],
      disclosure: moduleDisclosure({
        source: 'analytics/muscle-load.js → analytics/volume-guide.js · analytics/range-summary.js',
        calculation: 'Weekly weighted exercise set credits come from the canonical muscle-load/volume-guide owner; selected-range working sets come from the canonical range-summary owner.',
        freshness: `Current week ${displayWeek(currentMuscle)}; previous week ${displayWeek(previousMuscle)}`,
        coverage: `${currentTop.length} muscles with credits in current week; ${summary.workingSets} working sets in selected range`,
        limitations: [
          'Weighted set credits are a heuristic, not measured muscle damage or stimulus.',
          'General volume ranges are population references, not personal limits.',
          'Weekly muscle exposure is not re-computed as a competing range engine.',
        ],
        missing: currentTop.length === 0 ? ['No logged strength working sets in the last completed week.'] : [],
      }),
    });
  }

  // ── 3. Running & best efforts ─────────────────────────────────────────────
  {
    const runRangeHistory = {
      ...(runningHistory || { records: [] }),
      records: ((runningHistory?.records) || []).filter((record) => inRange(record.date, range)),
    };
    const rangeBestEfforts = buildBestEfforts(state, { todayISO, history: runRangeHistory });
    const targets = rangeBestEfforts?.targets || [];
    const bestRows = targets.map((target) => ({
      label: target.label,
      value: target.best ? target.timeLabel : '—',
      note: target.best
        ? `${target.best.date} · ${formatEffortPace(target.best.seconds, target.km)}`
        : (rangeBestEfforts?.note || 'No recorded split evidence'),
    }));
    const runRecords = (runningHistory?.records || []).filter((record) => record.type === 'run' && inRange(record.date, range));
    const latestRunDate = runRecords.map((record) => record.date).sort().pop() || null;
    modules.push({
      id: 'runningEfforts',
      title: 'Running & best efforts',
      eyebrow: 'Endurance',
      summary: `${formatDistanceKm(endurance.runKm, distUnit)} across ${endurance.runs} run${endurance.runs === 1 ? '' : 's'}${endurance.avgPaceSecPerKm ? ` · ${formatPace(endurance.avgPaceSecPerKm)}` : ''} · ${endurance.walks} walk${endurance.walks === 1 ? '' : 's'} separate`,
      headline: endurance.runs ? formatDistanceKm(endurance.runKm, distUnit) : '—',
      headlineLabel: `Run distance in ${rangeLabel}`,
      rangeLabel,
      previousLabel: previousRangeLabel,
      partial: range.isPartial === true,
      partialNote: selectedPartialNote,
      empty: endurance.runs === 0,
      emptyHeadline: 'No runs recorded in this range',
      metrics: [
        { label: 'Run distance', value: formatDistanceKm(endurance.runKm, distUnit), note: `${endurance.runs} run${endurance.runs === 1 ? '' : 's'}` },
        { label: 'Average pace', value: formatPace(endurance.avgPaceSecPerKm) || 'Not eligible', note: 'Distance-weighted across eligible runs; walks excluded' },
        { label: 'Longest run', value: endurance.longestRunKm > 0 ? formatDistanceKm(endurance.longestRunKm, distUnit) : '—' },
        { label: 'Walks (separate)', value: `${endurance.walks} · ${formatDistanceKm(endurance.walkKm, distUnit)}`, note: 'Never included in run distance, pace or best efforts' },
      ],
      comparisons: [
        makeDelta('Run distance', endurance.runKm, previousEndurance?.runKm ?? null, { format: (value) => formatDistanceKm(value, distUnit) }),
        makeDelta('Runs', endurance.runs, previousEndurance?.runs ?? null),
        makeDelta('Average pace', endurance.avgPaceSecPerKm, previousEndurance?.avgPaceSecPerKm ?? null, { lowerIsBetter: true, format: (value) => formatPace(value) || 'Not eligible' }),
      ],
      details: bestRows,
      notes: rangeBestEfforts?.note ? [rangeBestEfforts.note] : [],
      disclosure: moduleDisclosure({
        source: 'analytics/endurance.js · analytics/best-efforts.js · analytics/running-detail.js',
        calculation: 'Run distance/time/pace are composed by the canonical endurance model from the dated running history; best efforts use recorded splits from runs inside the selected range with lap-aligned interpolation and walks excluded.',
        freshness: latestRunDate ? `Latest run in range ${latestRunDate}` : 'No run in range',
        coverage: `${rangeBestEfforts?.runsWithSplits ?? 0} of ${rangeBestEfforts?.runs ?? 0} recorded runs in range have splits for best efforts`,
        limitations: [
          'Best efforts require GPS/FIT splits; runs without splits produce no guessed effort.',
          'Walks are excluded from every run figure.',
          'Race/pace projections are not shown here; the shipped Running screen owns labelled VDOT/race estimates.',
        ],
        missing: [
          !(rangeBestEfforts?.runsWithSplits > 0) ? 'No run in the selected range has recorded splits yet.' : '',
          endurance.runs === 0 ? 'No run in the selected range.' : '',
        ],
      }),
    });
  }

  // ── 4. Conditioning / F45 ─────────────────────────────────────────────────
  {
    const condSessions = totals.sessions.filter((session) => session.category === 'conditioning');
    const prevCond = prevTotals?.categories?.conditioning || { minutes: 0, load: 0, sessions: 0, ratedMin: 0, unratedMin: 0 };
    const condMinutes = round1(condSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
    const ratedKnown = condSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const unrated = condSessions.filter((session) => session.rpe == null);
    const condLoad = round1(condSessions.reduce((sum, session) => sum + (Number(session.load) || 0), 0));
    const condLoadDisplay = loadDisplaySummary({
      knownLoad: condLoad,
      sessionCount: condSessions.length,
      loadKnownSessions: ratedKnown.length,
      ratedSessions: condSessions.filter((session) => session.rpe != null).length,
      unratedSessions: unrated.length,
    });
    const hrSessions = condSessions.filter((session) => session.physiology?.highIntensityMin != null);
    const highMinutes = hrSessions.length ? round1(hrSessions.reduce((sum, session) => sum + Number(session.physiology.highIntensityMin), 0)) : null;
    const providerLoads = condSessions.map((session) => session.physiology?.trainingLoad).filter((value) => value != null);
    const subtypes = {};
    for (const session of condSessions) {
      const label = session.activitySubtype ? activitySubtypeLabel(session.activitySubtype) : session.activityTypeLabel || 'Conditioning';
      subtypes[label] = (subtypes[label] || 0) + 1;
    }
    const latestCondDate = condSessions.map((session) => session.localDate).sort().pop() || null;
    modules.push({
      id: 'conditioningClass',
      title: 'Conditioning & F45',
      eyebrow: 'Conditioning',
      summary: `${formatDurationMinutes(condMinutes)} across ${condSessions.length} session${condSessions.length === 1 ? '' : 's'} · ${condLoadDisplay.coverageText}`,
      headline: formatDurationMinutes(condMinutes),
      headlineLabel: 'Conditioning time in selected period',
      rangeLabel,
      previousLabel: previousRangeLabel,
      partial: range.isPartial === true,
      partialNote: selectedPartialNote,
      empty: condSessions.length === 0,
      emptyHeadline: 'No conditioning or F45 sessions logged in this range',
      metrics: [
        { label: 'Conditioning time', value: formatDurationMinutes(condMinutes), note: `${condSessions.length} session${condSessions.length === 1 ? '' : 's'}` },
        { label: 'Rated load', value: `${condLoadDisplay.valueText}${condLoadDisplay.unit ? ` ${condLoadDisplay.unit}` : ''}`, note: condLoadDisplay.coverageText },
        { label: 'HR zones 4–5', value: highMinutes != null ? `${highMinutes} min` : 'Not available (no HR zones)', note: 'Unavailable is not zero' },
        { label: 'Provider load', value: providerLoads.length ? providerLoads.reduce((sum, value) => sum + Number(value), 0).toLocaleString('en-AU') : 'Not supplied', note: 'Provider units, never merged into sRPE' },
      ],
      comparisons: [
        makeDelta('Conditioning time', condMinutes, prevCond.minutes || null, { format: (value) => formatDurationMinutes(value) }),
        makeDelta('Conditioning sessions', condSessions.length, prevCond.sessions || null),
        makeDelta('Rated conditioning load', condLoad, prevTotals?.categories?.conditioning?.load ?? null, { unitLabelText: 'pts' }),
      ],
      details: [
        ...Object.entries(subtypes).map(([label, count]) => ({ label: 'Class focus', value: `${count} · ${label}` })),
        ...condSessions.slice(0, 5).map((session) => ({
          label: session.title,
          value: session.rpe != null && session.durationSec > 0 ? `${Math.round((session.load || 0) * 10) / 10} pts` : 'Effort unknown',
          note: `${session.localDate} · ${Math.round((session.durationSec || 0) / 60)} min${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}`,
        })),
      ],
      notes: condLoadDisplay.state === 'unknown' || condLoadDisplay.state === 'partial'
        ? ['Unrated conditioning sessions contribute duration only; effort stays unknown and is never shown as zero load.']
        : [],
      disclosure: moduleDisclosure({
        source: 'activities/accounting.js · metrics/hybrid-load.js',
        calculation: 'Conditioning/F45 duration, rated sRPE and physiology are read from the canonical accounting sessions; HR-zone minutes appear only when a recording supplies zones.',
        freshness: latestCondDate ? `Latest conditioning session ${latestCondDate}` : 'No conditioning session in range',
        coverage: `${condSessions.length} sessions · ${condLoadDisplay.coverageText}`,
        limitations: [
          'Conditioning/F45 contributes duration and sRPE only — no running distance, paces or fabricated strength sets.',
          'Provider training load and HR-zone minutes stay in their own units.',
          'Unrated effort is unknown, not zero.',
        ],
        missing: [
          condSessions.length === 0 ? 'No conditioning sessions in this range.' : '',
          highMinutes == null && condSessions.length > 0 ? 'No conditioning recording supplied heart-rate zones.' : '',
        ],
      }),
    });
  }

  // ── 5. Recovery / physiological trends ────────────────────────────────────
  {
    const recoveryRange = range.days && range.days <= 28 ? '4w' : range.days && range.days <= 84 ? '12w' : '6m';
    const metricIds = ['recovery.hrv', 'recovery.resting-hr', 'recovery.sleep'];
    const details = metricIds.map((id) => buildRecoveryMetricDetail(state, id, { today: todayISO, range: recoveryRange }));
    const formatDetailValue = (detail, value) => {
      if (value == null) return '—';
      if (detail.metricId === 'recovery.sleep') return formatSleepHoursMinutes(Number(value));
      if (detail.metricId === 'recovery.hrv') return `${Math.round(Number(value))} ms`;
      return `${Math.round(Number(value))} bpm`;
    };
    const readiness = readySummaryForModules(brief, readinessSnapshotSafe(ctx));
    const metricRows = details.map((detail) => ({
      label: detail.definition.label,
      value: formatDetailValue(detail, detail.value),
      note: detail.empty ? detail.emptyHeadline : `${detail.readingCount} reading${detail.readingCount === 1 ? '' : 's'} · ${detail.updatedText || detail.period.label}`,
    }));
    const comparisonRows = details.map((detail) => {
      if (detail.empty || !detail.comparison) {
        return { label: detail.definition.label, current: formatDetailValue(detail, detail.value), previous: '—', text: detail.empty ? 'No readings in period' : 'No comparable previous period', direction: 'none', isComparable: false };
      }
      const comparison = detail.comparison;
      const direction = comparison.direction === 'up' ? 'up' : comparison.direction === 'down' ? 'down' : 'flat';
      const text = comparison.isComparable
        ? `${comparison.percentageChange > 0 ? '+' : ''}${comparison.percentageChange}% vs previous period · ${comparison.favourable ? 'favourable' : 'less favourable'}`
        : (comparison.message || 'Not enough previous data to compare');
      return {
        label: detail.definition.label,
        current: formatDetailValue(detail, detail.value),
        previous: comparison.previousTotal != null ? formatDetailValue(detail, comparison.previousTotal) : '—',
        text,
        direction: comparison.favourable ? direction : (direction === 'up' ? 'down' : direction === 'down' ? 'up' : 'flat'),
        isComparable: comparison.isComparable === true,
      };
    });
    const allEmpty = details.every((detail) => detail.empty);
    const mappedLabel = details[0]?.period?.label || `Last ${recoveryRange} days`;
    modules.push({
      id: 'recoveryPhysiology',
      title: 'Recovery & physiological trends',
      eyebrow: 'Recovery',
      summary: readiness.score != null
        ? `Readiness ${readiness.score}/100 (${readiness.status || 'current'}) · ${metricRows.map((row) => `${row.label} ${row.value}`).join(' · ')}`
        : `${readiness.status || 'No readiness score'} · ${metricRows.map((row) => `${row.label} ${row.value}`).join(' · ')}`,
      headline: readiness.score != null ? `${readiness.score}/100` : '—',
      headlineLabel: readiness.score != null ? `Readiness · ${readiness.confidence || 'no'} confidence` : (readiness.baselineBuilding ? 'Building baseline' : 'No readiness score yet'),
      rangeLabel: mappedLabel,
      previousLabel: 'Equal-length previous period from the recovery detail owner',
      partial: false,
      partialNote: `The selected ${rangeLabel} range maps to the recovery owner's ${recoveryRange} rolling range; each metric shows its exact period and previous-period comparison.`,
      empty: allEmpty,
      emptyHeadline: 'No recent recovery readings or check-ins',
      metrics: metricRows,
      comparisons: comparisonRows,
      details: details.map((detail) => ({
        label: detail.definition.label,
        value: formatDetailValue(detail, detail.value),
        note: detail.humanInterpretation || detail.interpretation || '',
      })),
      notes: readiness.sentence ? [readiness.sentence] : [],
      disclosure: moduleDisclosure({
        source: 'analytics/recovery-detail.js · analytics/recovery-overview-model.js · analytics/readiness.js',
        calculation: 'Recovery averages and period comparisons come from the canonical recovery-detail owner (days without readings are skipped, never zero-filled); readiness comes from the single readiness snapshot/brief owner.',
        freshness: details.map((detail) => `${detail.definition.label}: ${detail.updatedText || 'no reading'}`).join(' · '),
        coverage: details.map((detail) => `${detail.definition.label} ${detail.readingCount} reading${detail.readingCount === 1 ? '' : 's'}${detail.exclusions?.future || detail.exclusions?.implausible ? ` (${detail.exclusions.future} future, ${detail.exclusions.implausible} implausible excluded)` : ''}`).join(' · '),
        limitations: [
          ...new Set(details.flatMap((detail) => detail.definition.limitations || [])),
          'Readiness is a descriptive product heuristic, not a diagnosis or medical clearance.',
        ],
        missing: details.filter((detail) => detail.empty).map((detail) => `${detail.definition.label}: ${detail.emptyHeadline.toLowerCase()}.`),
      }),
    });
  }

  // ── 6. ATL / CTL / TSB & load coverage ────────────────────────────────────
  {
    const loadMetrics = recomputeLoadMetrics(state, { throughDate: todayISO, tz, index });
    const form = formatFormTSB(loadMetrics.ctl, loadMetrics.atl);
    const hasLoadMetrics = (Number(loadMetrics.ctl) || 0) > 0 || (Number(loadMetrics.atl) || 0) > 0;
    const hybridSummary = ctx.hybridLoad?.summary || {};
    const hybridTrailingStart = addDaysISO(todayISO, -6);
    const unratedMinutesIn = (categories) => round1(accounting.sessions
      .filter((session) => session.localDate >= hybridTrailingStart && session.localDate <= todayISO
        && categories.includes(session.category) && session.rpe == null && Number(session.durationSec) > 0)
      .reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
    const unratedLoadMinutes = {
      resistance: unratedMinutesIn(['strength']),
      cardiovascular: unratedMinutesIn(['running', 'conditioning', 'endurance']),
    };
    const toleranceEntries = Object.entries(ctx.hybridLoad?.summary?.tolerance || {}).map(([key, entry]) => {
      const unknownDimension = (key === 'resistance' || key === 'cardiovascular')
        && (Number(entry.current7) || 0) === 0
        && (unratedLoadMinutes[key] || 0) > 0;
      if (unknownDimension) {
        return {
          label: entry.label || key,
          value: 'Unknown',
          note: `${unratedLoadMinutes[key]} unrated minutes in the last 7 days — effort unknown, so load is not shown as zero.`,
          unknown: true,
        };
      }
      return {
        label: entry.label || key,
        value: entry.ratio != null ? `${entry.ratio.toFixed(2)}× usual` : 'Building baseline',
        note: entry.text || `7-day ${entry.current7 ?? '—'} vs prior weekly ${entry.priorWeekly ?? '—'}`,
        unknown: false,
      };
    });
    const baseline = ctx.baselineEvidence || null;
    const selectedLoadComparison = prevTotals ? compareKnownLoad(totals, prevTotals) : null;
    const coveragePct = totals.sessionCount > 0
      ? Math.round((totals.loadKnownSessions / totals.sessionCount) * 100)
      : null;
    const latestLoadDate = accounting.sessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0)
      .map((session) => session.localDate).sort().pop() || null;
    modules.push({
      id: 'loadBalance',
      title: 'ATL, CTL, TSB & load coverage',
      eyebrow: 'Training load',
      summary: totals.loadDisplay.hasKnownLoad
        ? `ATL ${Math.round(loadMetrics.atl || 0)} · CTL ${Math.round(loadMetrics.ctl || 0)} · TSB ${hasLoadMetrics ? form.value : '—'} · ${totals.loadDisplay.coverageText}`
        : `Load unknown · ${totals.loadDisplay.coverageText}${hasLoadMetrics ? ` · TSB ${form.value}` : ''}`,
      headline: hasLoadMetrics ? form.value : '—',
      headlineLabel: hasLoadMetrics ? `Training stress balance · ${form.sub}` : 'Not enough load history for TSB',
      rangeLabel,
      previousLabel: previousRangeLabel,
      partial: range.isPartial === true,
      partialNote: `${selectedPartialNote} ATL/CTL/TSB are calculated by the canonical load owner from the full dated timeline through today; the 7-day tolerance window includes today and can differ from the completed-day last-7 strip by design.`,
      empty: !totals.loadDisplay.hasKnownLoad && !hasLoadMetrics && totals.sessionCount === 0,
      emptyHeadline: 'No rated training load to summarise yet',
      metrics: [
        { label: 'ATL · acute 7-day EWMA', value: hasLoadMetrics ? (Math.round(loadMetrics.atl * 10) / 10).toLocaleString('en-AU') : 'Not enough history', note: 'Canonical recomputeLoadMetrics owner' },
        { label: 'CTL · chronic 28-day EWMA', value: hasLoadMetrics ? (Math.round(loadMetrics.ctl * 10) / 10).toLocaleString('en-AU') : 'Not enough history', note: 'Canonical recomputeLoadMetrics owner' },
        { label: 'TSB · CTL − ATL', value: hasLoadMetrics ? form.value : '—', note: hasLoadMetrics ? form.sub : 'Log rated training to build a baseline; zero load is not shown as a confident form score' },
        { label: 'Rated load · selected period', value: `${totals.loadDisplay.valueText}${totals.loadDisplay.unit ? ` ${totals.loadDisplay.unit}` : ''}`, note: `${totals.loadDisplay.coverageText} · ${coveragePct != null ? `${coveragePct}% of sessions have known load` : 'no sessions'}` },
        { label: '7-day tolerance · includes today', value: `${hybridSummary.ratedSessions7 ?? 0} rated of ${hybridSummary.sessions7 ?? 0} sessions`, note: `Effort coverage ${hybridSummary.effortCoveragePct != null ? `${hybridSummary.effortCoveragePct}%` : 'not available'} of non-walk timed minutes` },
      ],
      comparisons: [
        selectedLoadComparison
          ? { label: 'Rated load vs previous period', current: totals.loadDisplay.valueText, previous: prevTotals?.loadDisplay?.valueText || '—', text: selectedLoadComparison.text, direction: selectedLoadComparison.direction, isComparable: selectedLoadComparison.isComparable === true }
          : { label: 'Rated load vs previous period', current: totals.loadDisplay.valueText, previous: '—', text: 'No previous period to compare', direction: 'none', isComparable: false },
        ...toleranceEntries.slice(0, 3).map((entry) => ({
          label: `Tolerance · ${entry.label}`,
          current: entry.value, previous: 'prior 4-week weekly average',
          text: entry.note, direction: entry.unknown ? 'none' : (entry.value.includes('×') ? (parseFloat(entry.value) >= 1 ? 'up' : 'down') : 'none'), isComparable: !entry.unknown && entry.value.includes('×'),
        })),
      ],
      details: [
        { label: 'Resistance load · 7 days incl. today', value: `${formatNumberText(hybridSummary.resistanceLoad7 || 0)} pts`, note: `${hybridSummary.strengthSessions7 || 0} strength session(s)` },
        { label: 'Cardiovascular load · 7 days incl. today', value: `${formatNumberText(hybridSummary.cardiovascularRatedLoad7 || 0)} pts`, note: 'Running, conditioning and human-powered endurance; motorised excluded' },
        { label: 'Load baseline gate', value: baseline?.sufficient ? 'Baseline established' : (baseline?.label || 'Building baseline'), note: baseline?.message || 'Needs dated rated history' },
      ],
      notes: [
        totals.loadDisplay.state === 'unknown' || totals.loadDisplay.state === 'partial'
          ? 'Partially known or unknown load totals show rated-session coverage; unrated sessions are never treated as zero effort.'
          : '',
        'ATL/CTL/TSB are descriptive training-load context, not an injury prediction or medical advice.',
      ].filter(Boolean),
      disclosure: moduleDisclosure({
        source: 'brain/load_models.js · metrics/training-load.js · metrics/hybrid-load.js · metrics/metrics-load.js · activities/accounting.js',
        calculation: 'ATL/CTL come from the canonical recomputeLoadMetrics EWMA owner (7-day/28-day spans) over the canonical daily load timeline; TSB is the canonical formatted CTL−ATL form. Tolerance uses the hybrid-load owner window (trailing 7 days including today vs prior 4-week weekly average).',
        freshness: latestLoadDate ? `Latest rated session in range ${latestLoadDate}` : 'No rated session in range',
        coverage: `${totals.loadDisplay.coverageText} · selected period ${totals.sessionCount} sessions`,
        limitations: [
          'sRPE needs both session RPE and duration; missing either keeps load unknown, not zero.',
          'ATL/CTL/TSB use only known sRPE from the canonical EWMA owner; unrated days contribute no load to that timeline, so read them with rated-session coverage.',
          'Tolerance windows include today (7 days) while the Home last-7 strip shows completed days only.',
          'Readiness and load are descriptive context, not diagnoses.',
        ],
        missing: [
          !totals.loadDisplay.hasKnownLoad ? 'No rated session in the selected period.' : '',
          !hasLoadMetrics ? 'Not enough dated rated load history to compute ATL/CTL/TSB.' : '',
        ],
      }),
    });
  }

  // ── 7. Bodyweight & body composition ──────────────────────────────────────
  {
    const currentBody = buildBodyMetricsModel(state, { range });
    const previousBody = previous ? buildBodyMetricsModel(state, { range: previous }) : null;
    const latestWeight = currentBody.weight.latest;
    const previousWeight = previousBody?.weight.latest ?? null;
    const rate = bodyweight.rate;
    const rateText = rate?.enough
      ? `${rate.perWeek >= 0 ? '+' : '−'}${Math.abs(rate.perWeek).toFixed(2)} ${bodyweight.unit}/week · 21-day least-squares`
      : 'Needs 6 weigh-ins across 10+ days';
    const siteRows = (currentBody.keySites || []).map((site) => ({
      label: site.label,
      value: site.latestCm != null ? `${round1(site.latestCm)} ${currentBody.measurementUnit}` : '—',
      note: `${site.latestDate || 'date unavailable'}${site.deltaCm != null ? ` · change ${site.deltaCm > 0 ? '+' : ''}${round1(site.deltaCm)} ${currentBody.measurementUnit}` : ''}${site.legacy ? ' · legacy site' : ''}`,
    }));
    const bodyFatRow = currentBody.bodyFat
      ? { label: 'Body fat (entered reading)', value: `${round1(currentBody.bodyFat.latestPct)}%`, note: `${currentBody.bodyFat.date}${currentBody.bodyFat.deltaPp != null ? ` · change ${currentBody.bodyFat.deltaPp > 0 ? '+' : ''}${round1(currentBody.bodyFat.deltaPp)} pp` : ''}` }
      : { label: 'Body fat', value: 'Not recorded', note: 'Never estimated from weight or photos' };
    const latestWeighIn = (currentBody.weight.points || []).map((point) => point.date).sort().pop() || null;
    modules.push({
      id: 'bodyComposition',
      title: 'Bodyweight & body composition',
      eyebrow: 'Body',
      summary: latestWeight != null
        ? `${formatWeightValue(latestWeight, currentBody.unit)} · 7-day avg ${bodyweight.average7 != null ? formatWeightValue(bodyweight.average7, currentBody.unit) : '—'} · ${currentBody.siteCount} tape site${currentBody.siteCount === 1 ? '' : 's'} · body fat ${currentBody.bodyFat ? `${round1(currentBody.bodyFat.latestPct)}% entered` : 'not recorded'}`
        : `No weigh-ins · ${currentBody.siteCount} tape site${currentBody.siteCount === 1 ? '' : 's'} · body fat not recorded`,
      headline: latestWeight != null ? formatWeightValue(latestWeight, currentBody.unit) : '—',
      headlineLabel: `Latest weigh-in in ${rangeLabel}`,
      rangeLabel,
      previousLabel: previousRangeLabel,
      partial: range.isPartial === true,
      partialNote: selectedPartialNote,
      empty: !currentBody.hasData,
      emptyHeadline: 'No weigh-ins or body measurements recorded',
      metrics: [
        { label: 'Latest weight', value: latestWeight != null ? formatWeightValue(latestWeight, currentBody.unit) : '—', note: latestWeighIn ? `Recorded ${latestWeighIn}` : 'No weigh-in in range' },
        { label: '7-day average', value: bodyweight.average7 != null ? formatWeightValue(bodyweight.average7, currentBody.unit) : '—', note: 'Canonical bodyweight owner' },
        { label: '21-day trend', value: rateText, note: bodyweight.latest ? rateStatusLabel(bodyweight.status) || '' : '' },
        { label: 'Range change', value: currentBody.weight.change != null ? `${currentBody.weight.change > 0 ? '+' : ''}${currentBody.weight.change} ${currentBody.unit}` : '—', note: 'First to latest weigh-in in selected range' },
        { label: 'Target', value: currentBody.weight.targetWeight ? formatWeightValue(currentBody.weight.targetWeight, currentBody.unit) : 'Not set', note: 'No ETA or tissue-change prediction' },
        { label: 'Body fat', value: currentBody.bodyFat ? `${round1(currentBody.bodyFat.latestPct)}%` : 'Not recorded', note: currentBody.bodyFat ? 'Entered reading, not estimated' : 'No estimate fabricated from weight' },
      ],
      comparisons: [
        makeDelta('Latest weight vs previous period latest', latestWeight, previousWeight, { format: (value) => formatWeightValue(value, currentBody.unit), decimals: 1, unitLabelText: currentBody.unit }),
        makeDelta('Range weight change', currentBody.weight.change, previousBody?.weight?.change ?? null, { format: (value) => (value == null ? '—' : `${value > 0 ? '+' : ''}${value} ${currentBody.unit}`), decimals: 1, unitLabelText: currentBody.unit }),
      ],
      details: [
        ...siteRows,
        bodyFatRow,
        ...(currentBody.photos?.length ? [{ label: 'Progress photos in range', value: String(currentBody.photos.length), note: 'Stored locally; not displayed in this preview' }] : []),
      ],
      notes: ['Weight fluctuates with water, food and training; body fat is only an entered reading and is never estimated from weight or photos.'],
      disclosure: moduleDisclosure({
        source: 'analytics/body-metrics.js · metrics/bodyweight.js · metrics/measurements.js',
        calculation: 'Weight trend, 7-day mean, 21-day least-squares rate, tape sites and entered body fat come from the canonical body-metrics/bodyweight/measurement owners; previous period reuses the same owners on the equal-length window.',
        freshness: latestWeighIn ? `Latest weigh-in in range ${latestWeighIn}` : 'No weigh-in in range',
        coverage: `${(currentBody.weight.points || []).length} weigh-in${(currentBody.weight.points || []).length === 1 ? '' : 's'} · ${currentBody.siteCount} tape site${currentBody.siteCount === 1 ? '' : 's'} · body fat ${currentBody.bodyFat ? 'recorded' : 'not recorded'} · photos ${currentBody.photos?.length || 0}`,
        limitations: [
          'Bodyweight is a weight trend only — not a fat or muscle measurement.',
          'Body fat is shown only when entered; never estimated.',
          'Missing measurement sites and missed weigh-in days are missing, not zero.',
        ],
        missing: [
          latestWeight == null ? 'No weigh-in in selected range.' : '',
          currentBody.siteCount === 0 ? 'No tape measurements recorded.' : '',
          !currentBody.bodyFat ? 'No body-fat reading recorded.' : '',
        ],
      }),
    });
  }

  // ── 8. Motorsport / enduro ────────────────────────────────────────────────
  {
    const motorised = totals.sessions.filter((session) => session.category === 'motorised');
    const prevMotorised = prevTotals?.sessions?.filter((session) => session.category === 'motorised') || [];
    const minutes = round1(motorised.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
    const prevMinutes = round1(prevMotorised.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
    const recordedDistanceM = motorised.reduce((sum, session) => sum + (Number(session.recordedDistanceM) || 0), 0);
    const prevDistanceM = prevMotorised.reduce((sum, session) => sum + (Number(session.recordedDistanceM) || 0), 0);
    const physiologyCount = motorised.filter((session) => !!session.physiology).length;
    const hrSessions = motorised.filter((session) => session.physiology?.avgHR != null || session.physiology?.maxHR != null);
    const highMinutes = motorised.filter((session) => session.physiology?.highIntensityMin != null);
    const providerLoads = motorised.map((session) => session.physiology?.trainingLoad).filter((value) => value != null);
    const ratedKnown = motorised.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const loadKnown = ratedKnown.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const loadDisplay = loadDisplaySummary({
      knownLoad: loadKnown,
      sessionCount: motorised.length,
      loadKnownSessions: ratedKnown.length,
      ratedSessions: motorised.filter((session) => session.rpe != null).length,
      unratedSessions: motorised.filter((session) => session.rpe == null).length,
    });
    const latestMotorDate = motorised.map((session) => session.localDate).sort().pop() || null;
    modules.push({
      id: 'motorsportEnduro',
      title: 'Motorsport & enduro',
      eyebrow: 'Motorised',
      summary: `${formatDurationMinutes(minutes)} across ${motorised.length} session${motorised.length === 1 ? '' : 's'}${recordedDistanceM > 0 ? ` · ${(recordedDistanceM / 1000).toFixed(1)} km recorded` : ''} · kept separate from human-powered work`,
      headline: formatDurationMinutes(minutes),
      headlineLabel: 'Motorised time in selected period',
      rangeLabel,
      previousLabel: previousRangeLabel,
      partial: range.isPartial === true,
      partialNote: selectedPartialNote,
      empty: motorised.length === 0,
      emptyHeadline: 'No motorsport or enduro sessions in this range',
      metrics: [
        { label: 'Motorised time', value: formatDurationMinutes(minutes), note: `${motorised.length} session${motorised.length === 1 ? '' : 's'}` },
        { label: 'Recorded distance', value: recordedDistanceM > 0 ? `${(recordedDistanceM / 1000).toFixed(1)} km` : 'Not recorded', note: 'Recorded evidence only; never human-powered distance or pace' },
        { label: 'Rated load', value: `${loadDisplay.valueText}${loadDisplay.unit ? ` ${loadDisplay.unit}` : ''}`, note: loadDisplay.coverageText },
        { label: 'Physiology retained', value: `${physiologyCount} of ${motorised.length} session${motorised.length === 1 ? '' : 's'}`, note: hrSessions.length ? `${hrSessions.length} with HR${highMinutes.length ? ` · ${round1(highMinutes.reduce((sum, session) => sum + Number(session.physiology.highIntensityMin), 0))} min HR zones 4–5` : ''}` : 'No HR physiology recorded' },
        { label: 'Provider training load', value: providerLoads.length ? providerLoads.reduce((sum, value) => sum + Number(value), 0).toLocaleString('en-AU') : 'Not supplied', note: 'Provider units, separate from sRPE' },
      ],
      comparisons: [
        makeDelta('Motorised time', minutes, prevMinutes || null, { format: (value) => formatDurationMinutes(value) }),
        makeDelta('Sessions', motorised.length, prevMotorised.length || null),
        makeDelta('Recorded motorised distance', recordedDistanceM, prevDistanceM || null, { format: (value) => (value > 0 ? `${(value / 1000).toFixed(1)} km` : '—') }),
      ],
      details: motorised.slice(0, 5).map((session) => ({
        label: session.title,
        value: session.rpe != null && session.durationSec > 0 ? `${Math.round((session.load || 0) * 10) / 10} pts` : 'Effort unknown',
        note: `${session.localDate} · ${Math.round((session.durationSec || 0) / 60)} min${session.recordedDistanceM != null ? ` · ${(session.recordedDistanceM / 1000).toFixed(1)} km recorded (motorised)` : ''}${session.physiology?.avgHR != null ? ` · ${Math.round(session.physiology.avgHR)} bpm avg` : ''}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · unrated'}`,
      })),
      notes: ['Motorised duration, sRPE (when supplied) and physiology are retained separately; recorded motorised distance never enters running, walking or cycling distance or pace.'],
      disclosure: moduleDisclosure({
        source: 'activities/accounting.js · metrics/hybrid-load.js',
        calculation: 'Motorised sessions and recorded distance are read from canonical activity accounting; rated sRPE only when both RPE and duration exist; physiology and provider load stay in their own units.',
        freshness: latestMotorDate ? `Latest motorised session ${latestMotorDate}` : 'No motorised session in range',
        coverage: `${motorised.length} sessions · ${loadDisplay.coverageText} · physiology ${physiologyCount}/${motorised.length}`,
        limitations: [
          'Recorded motorised distance is evidence only and is never treated as human-powered distance or pace.',
          'Unrated motorised effort is unknown, not zero.',
          'Provider training load is not merged with sRPE.',
        ],
        missing: [
          motorised.length === 0 ? 'No motorised sessions in range.' : '',
          motorised.length > 0 && physiologyCount === 0 ? 'No recorded physiology attached to motorised sessions.' : '',
          motorised.length > 0 && !loadDisplay.hasKnownLoad ? 'No motorised session has both RPE and duration.' : '',
        ],
      }),
    });
  }

  // ── 9. Consistency & adherence ────────────────────────────────────────────
  {
    let planAnalytics = null;
    try {
      planAnalytics = buildPlanAnalytics({
        state,
        program,
        now: new Date(`${todayISO}T12:00:00Z`),
        tz,
        weekNumber: state?.currentWeek ? Number(state.currentWeek) : null,
      });
    } catch {
      planAnalytics = null;
    }
    const streak = streakView(state?.streakData, todayISO);
    const consistencyPct = daysInRange ? Math.round((totals.activeDays / daysInRange) * 100) : null;
    const planTotals = planAnalytics?.available ? planAnalytics.totals : null;
    const planAvailable = !!planTotals;
    const planCurrentWeek = planAnalytics?.available
      ? planAnalytics.weeks.find((week) => week.weekNumber === planAnalytics.currentWeek) || null
      : null;
    const activeDaysPrev = prevTotals?.activeDays ?? null;
    const recentWeeks = planAnalytics?.available ? planAnalytics.weeks.slice(0, 4) : [];
    modules.push({
      id: 'consistencyAdherence',
      title: 'Consistency & plan adherence',
      eyebrow: 'Consistency',
      summary: `${totals.activeDays} active day${totals.activeDays === 1 ? '' : 's'}${daysInRange ? ` of ${daysInRange} (${consistencyPct}%)` : ''} · ${planAvailable && planTotals.adherencePct != null ? `${planTotals.adherencePct}% plan adherence (${planTotals.logged}/${planTotals.due} due sessions)` : 'No active plan adherence'} · current streak ${streak.current} day${streak.current === 1 ? '' : 's'}`,
      headline: consistencyPct != null ? `${consistencyPct}%` : `${totals.activeDays} days`,
      headlineLabel: 'Active-day consistency in selected period',
      rangeLabel,
      previousLabel: previousRangeLabel,
      partial: range.isPartial === true || planCurrentWeek?.isCurrent === true,
      partialNote: `${selectedPartialNote}${planCurrentWeek?.isCurrent ? ' The current program week is partial (due/logged so far); adherence counts due planned sessions only.' : ''}`,
      empty: totals.sessionCount === 0 && !planAvailable,
      emptyHeadline: 'No activity or active plan to measure consistency',
      metrics: [
        { label: 'Active days', value: `${totals.activeDays}${daysInRange ? ` of ${daysInRange}` : ''}`, note: consistencyPct != null ? `${consistencyPct}% of calendar days in range` : 'All-time range' },
        { label: 'Sessions', value: formatNumberText(totals.sessionCount), note: totals.loadDisplay.coverageText },
        { label: 'Current streak', value: streak.hasData ? `${streak.current} day${streak.current === 1 ? '' : 's'}${streak.broken ? ' (broken)' : ''}` : 'No streak yet', note: streak.hasData ? `Longest ${streak.longest} day${streak.longest === 1 ? '' : 's'}` : 'Derived from stored streak owner' },
        { label: 'Plan adherence', value: planAvailable && planTotals.adherencePct != null ? `${planTotals.adherencePct}%` : 'No active plan', note: planAvailable ? `${planTotals.logged} logged of ${planTotals.due} due · ${planTotals.finished} finished` : 'Plan analytics unavailable without an active program' },
        { label: 'Planned sessions', value: planAvailable ? `${planTotals.planned} planned · ${planTotals.missed} missed · ${planTotals.skipped} skipped · ${planTotals.moved} moved` : '—', note: planAvailable ? `${planTotals.upcoming} upcoming · ${planTotals.inProgress} in progress` : 'No active plan' },
      ],
      comparisons: [
        makeDelta('Active days', totals.activeDays, activeDaysPrev),
        makeDelta('Sessions', totals.sessionCount, prevTotals?.sessionCount ?? null),
        makeDelta('Recorded minutes', totals.totalMinutes, prevTotals?.totalMinutes ?? null, { format: (value) => formatDurationMinutes(value) }),
      ],
      details: recentWeeks.map((week) => ({
        label: `Week ${week.weekNumber} · ${formatWeekRange(week.weekStart, week.weekEnd)}`,
        value: week.adherencePct != null ? `${week.adherencePct}% adherence` : 'No due sessions yet',
        note: `${week.logged}/${week.due} due logged · ${week.finished} finished · ${week.missed} missed · ${week.skipped} skipped · ${week.moved} moved${week.isCurrent ? ' · current partial week' : ''}`,
      })),
      notes: ['Plan adherence counts due planned sessions that were actually logged; unlinked extra activities count as activity/consistency but not as planned-session adherence.'],
      disclosure: moduleDisclosure({
        source: 'programs/plan-analytics.js · metrics/metrics-load.js · activities/accounting.js',
        calculation: 'Plan adherence, missed/skipped/moved counts come from the canonical plan-analytics owner; active days/sessions come from canonical activity accounting; consistency is active days divided by calendar days in the selected range; streak comes from the canonical streakView owner.',
        freshness: planAvailable ? `Plan analytics through ${planAnalytics.today || todayISO}` : 'No active plan',
        coverage: `${planAvailable ? `${planAnalytics.weeks.length} program weeks analysed` : 'No program'} · selected period ${totals.sessionCount} sessions across ${totals.activeDays} active days`,
        limitations: [
          'Adherence measures planned sessions logged by their due date; unlinked activities do not satisfy a planned session.',
          'Moved/skipped/missed sessions remain distinct rather than collapsed into one completed day.',
          'The current program week is partial; upcoming sessions are not treated as missed.',
        ],
        missing: [
          !planAvailable ? 'No active program — plan adherence unavailable.' : '',
          totals.sessionCount === 0 ? 'No sessions in selected period.' : '',
        ],
      }),
    });
  }

  return modules;
}

function readinessSnapshotSafe(ctx) {
  return ctx?.readinessSnapshot || ctx?.readiness?.snapshot || null;
}

function readySummaryForModules(brief, snapshot) {
  if (!brief) {
    return { score: null, status: 'No readiness score', confidence: 'none', baselineBuilding: false, sentence: '' };
  }
  return {
    score: brief.hasScore === true && brief.score != null ? brief.score : null,
    status: brief.status || 'No readiness score',
    confidence: brief.confidence || 'none',
    baselineBuilding: brief.baselineBuilding === true,
    sentence: brief.sentence || brief.summaryLine || '',
    snapshot,
  };
}

function buildProgressSection({
  state, accounting, index, runningHistory, todayISO, tz, rangeSpec, readiness, brief, program, last7,
  goals, recordIndex, performanceConfig, hybridLoad, baselineEvidence, readinessSnapshot,
}) {
  const earliest = accounting.sessions[0]?.localDate
    || state?.bodyWeightLog?.map((entry) => entry?.date).filter(Boolean).sort()[0]
    || null;
  const range = resolveRange(rangeSpec || '30d', todayISO, { earliestISO: earliest });
  const previous = previousRange(range);
  const totals = canonicalRangeTotals(accounting, range);
  const prevTotals = previous ? canonicalRangeTotals(accounting, previous) : null;
  const summary = buildCanonicalRangeSummary(state, { range, index });
  const previousSummary = previous ? buildCanonicalRangeSummary(state, { range: previous, index }) : null;
  const balance = buildBalanceModel(state, { range, previous });
  const endurance = buildEnduranceModel(state, { range, previous });
  const previousEndurance = previous ? buildEnduranceModel(state, { range: previous }) : null;
  const metrics = metricTotalsForRange(state, totals, summary);
  const unit = unitLabel(state);
  const distUnit = distanceUnit(state);

  const rangeLabel = range.startISO ? longWeekRange(range.startISO, range.endISO) : 'All time';
  const previousRangeLabel = previous ? longWeekRange(previous.startISO, previous.endISO) : '';

  const runningRecords = runningHistory?.records || [];
  const buckets = planOverviewBuckets(range, range.startISO || earliest || range.endISO);
  const bucketSeries = buckets.map((bucket) => {
    const bucketRange = { startISO: bucket.startISO, endISO: bucket.endISO };
    const bucketSessions = accounting.sessions.filter((session) => inRange(session.localDate, bucketRange));
    const known = bucketSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    const rated = bucketSessions.filter((session) => session.rpe != null);
    const unrated = bucketSessions.filter((session) => session.rpe == null);
    let strengthLoad = 0;
    let conditioningLoad = 0;
    let runningLoad = 0;
    let motorisedLoad = 0;
    let conditioningMinutes = 0;
    let motorisedMinutes = 0;
    let runningMinutes = 0;
    let activeDays = 0;
    const activeDateSet = new Set();
    for (const row of accounting.daily) {
      if (row.date < bucket.startISO || row.date > bucket.endISO) continue;
      strengthLoad += Number(row.categories?.strength?.load) || 0;
      conditioningLoad += Number(row.categories?.conditioning?.load) || 0;
      runningLoad += Number(row.categories?.running?.load) || 0;
      motorisedLoad += Number(row.categories?.motorised?.load) || 0;
      conditioningMinutes += Number(row.categories?.conditioning?.min) || 0;
      motorisedMinutes += Number(row.categories?.motorised?.min) || 0;
      runningMinutes += Number(row.categories?.running?.min) || 0;
      if ((Number(row.sessions) || 0) > 0) activeDateSet.add(row.date);
    }
    for (const session of bucketSessions) if (session.localDate) activeDateSet.add(session.localDate);
    activeDays = activeDateSet.size;
    const knownLoad = known.reduce((sum, session) => sum + (Number(session.load) || 0), 0);
    const loadSummary = loadDisplaySummary({
      knownLoad,
      sessionCount: bucketSessions.length,
      loadKnownSessions: known.length,
      ratedSessions: rated.length,
      unratedSessions: unrated.length,
    });
    const bucketRuns = runningRecords.filter((record) => record.type === 'run' && inRange(record.date, bucketRange));
    const runningKm = round1(bucketRuns.reduce((sum, record) => sum + (Number(record.distanceKm) || 0), 0));
    const cyclingSessions = bucketSessions.filter((session) => CYCLING_TYPES.includes(session.activityType));
    const cyclingMinutes = round1(cyclingSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
    const cyclingDistanceKm = round1(cyclingSessions.reduce((sum, session) => sum + (session.distanceM != null ? Number(session.distanceM) / 1000 : 0), 0));
    return {
      ...bucket,
      load: round1(knownLoad),
      loadKnown: round1(knownLoad),
      loadSummary,
      strengthLoad: round1(strengthLoad),
      conditioningLoad: round1(conditioningLoad),
      runningLoad: round1(runningLoad),
      motorisedLoad: round1(motorisedLoad),
      conditioningMinutes: round1(conditioningMinutes),
      motorisedMinutes: round1(motorisedMinutes),
      runningMinutes: round1(runningMinutes),
      runningKm,
      runningSessions: bucketRuns.length,
      cyclingMinutes,
      cyclingDistanceKm,
      cyclingSessions: cyclingSessions.length,
      activeDays,
      sessions: bucketSessions.length,
    };
  });

  const bestEfforts = buildBestEfforts(state, { todayISO, history: runningHistory });
  const prevTotalsSafe = prevTotals;

  const comparison = (current, previousValue) => {
    if (previousValue == null) return { hasPrevious: false, direction: 'none', text: 'No previous period to compare' };
    if (!previousValue && !current) return { hasPrevious: true, direction: 'flat', text: 'No activity in either period' };
    if (!previousValue) return { hasPrevious: true, direction: 'up', text: 'No previous-period activity' };
    const base = comparePeriodValues({
      currentValue: Number(current) || 0,
      previousValue: Number(previousValue) || 0,
      isCurrentWeek: false,
    });
    const rounded = base.percentageChange ?? 0;
    if (rounded === 0) return { hasPrevious: true, direction: 'flat', text: 'Even with previous period' };
    return {
      hasPrevious: true,
      direction: rounded > 0 ? 'up' : 'down',
      text: `${rounded > 0 ? '+' : ''}${rounded}% vs previous period`,
    };
  };
  const comparisons = {
    load: prevTotalsSafe
      ? compareKnownLoad(totals, prevTotalsSafe)
      : { hasPrevious: false, direction: 'none', text: 'No previous period to compare' },
    sessions: comparison(totals.sessionCount, prevTotalsSafe?.sessionCount ?? null),
    minutes: comparison(totals.totalMinutes, prevTotalsSafe?.totalMinutes ?? null),
    volume: comparison(summary.volumeKg, previousSummary?.volumeKg ?? null),
    sets: comparison(summary.workingSets, previousSummary?.workingSets ?? null),
    runKm: comparison(summary.runKm, previousSummary?.runKm ?? null),
  };

  const conditioningSessionsInRange = totals.sessions.filter((session) => session.category === 'conditioning');
  const conditioningZoneMinutes = conditioningSessionsInRange
    .map((session) => session.physiology?.highIntensityMin)
    .filter((value) => value != null);
  const conditioningZoneCount = conditioningSessionsInRange
    .filter((session) => session.physiology?.highIntensityMin != null).length;
  const conditioningHighIntensity = conditioningZoneMinutes.length
    ? round1(conditioningZoneMinutes.reduce((sum, value) => sum + Number(value), 0))
    : null;
  const muscle = buildMuscleLoadModel(state, {
    today: todayISO,
    weekStart: configuredWeekStart(state, addDaysISO(todayISO, -1)),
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

  // ── Dynamic, configurable chart metrics (no fixed lift/5K dependence) ─────
  const chartMetrics = {};
  const chartMetricOrder = [];
  const liftDetailCache = {};
  const registerChart = (metric) => {
    if (!metric?.id) return;
    if (!chartMetrics[metric.id]) chartMetricOrder.push(metric.id);
    chartMetrics[metric.id] = metric;
  };
  const exerciseRangeSpec = {
    id: range.id,
    ...(range.id === 'custom' ? { startISO: range.startISO, endISO: range.endISO } : {}),
  };
  const liftDetailFor = (liftName) => {
    if (!liftName) return null;
    if (!liftDetailCache[liftName]) {
      liftDetailCache[liftName] = buildExerciseDetailModel(state, liftName, {
        rangeSpec: exerciseRangeSpec,
        metric: 'e1rm',
        now: new Date(`${todayISO}T12:00:00Z`),
      });
    }
    return liftDetailCache[liftName];
  };
  const liftChartMetric = (liftName, { id = null, goal = null } = {}) => {
    const detail = liftDetailFor(liftName);
    if (!detail) return null;
    const sessionSeries = (detail.sessions || []).slice().reverse().map((entry) => ({
      date: entry.date,
      dateLabel: entry.dateLabel,
      value: entry.top?.weight != null ? Number(entry.top.weight) : null,
      reps: entry.top?.reps ?? null,
      e1rm: Number(entry.e1rm) || 0,
      topText: entry.top?.text || '',
      isPr: entry.isPr === true,
      activityId: entry.activityId,
    }));
    const latestPoint = sessionSeries[sessionSeries.length - 1] || null;
    const best = detail.rangeBest || detail.best || null;
    const metricId = id || `lift:${canonicalLiftIdentity(liftName).identity}`;
    const points = sessionSeries.map((point) => ({
      label: point.dateLabel,
      date: point.date,
      value: point.e1rm,
      display: `${Math.round(point.e1rm * 10) / 10}`,
      actual: point.value,
      reps: point.reps,
      isPr: point.isPr,
      activityId: point.activityId,
      topText: point.topText,
    }));
    const change = detail.change?.direction
      ? {
        hasPrevious: true,
        direction: detail.change.direction === 'up' ? 'up' : detail.change.direction === 'down' ? 'down' : 'flat',
        text: `${detail.change.text || ''} over range`,
      }
      : { hasPrevious: false, direction: 'none', text: 'Not enough comparable sets to compare' };
    const label = goal ? goal.label : shortLiftLabel(liftName);
    const valueText = goal
      ? (goal.goalType === 'actual'
        ? (goal.currentActual ? `${goal.currentActual.weight} ${unit} × ${goal.currentActual.reps}` : '—')
        : (goal.currentE1rm != null ? `${Math.round(goal.currentE1rm * 10) / 10} ${unit}` : '—'))
      : (latestPoint ? String(latestPoint.value) : '—');
    return {
      id: metricId,
      kind: goal ? 'goal' : 'lift',
      liftName,
      label,
      switchLabel: shortLiftLabel(liftName),
      value: goal
        ? (goal.goalType === 'actual' ? (goal.currentActual?.weight ?? null) : (goal.currentE1rm ?? null))
        : (latestPoint?.value ?? null),
      valueText,
      unit: goal
        ? (goal.goalType === 'actual' ? `${unit} × ${goal.targetReps}` : `${unit} est. 1RM`)
        : (latestPoint ? `${unit} × ${latestPoint.reps ?? '—'}` : ''),
      sub: goal
        ? `${goal.statusLabel} · target ${goal.targetText}${goal.goalType === 'actual' && goal.currentE1rm != null ? ` · est. 1RM ${Math.round(goal.currentE1rm * 10) / 10} ${unit} (not this goal)` : ''}`
        : (best ? `Best est. 1RM ${Math.round(Number(best.e1rm) * 10) / 10} ${unit}${best.top?.text ? ` · ${best.top.text}` : ''}` : `No ${shortLiftLabel(liftName).toLowerCase()} working sets in this range`),
      change,
      points,
      hasData: points.length > 0,
      provenance: 'estimated',
      note: 'Dots plot Epley estimated 1RM from comparable working sets; headline shows the latest top working set (or observed goal performance). Estimates, not tested maxes.',
      lowerIsBetter: false,
      unitKind: 'weight',
      format: 'e1rm',
      emptyHeadline: `No ${liftName} sets`,
      goal: goal || null,
    };
  };

  // Always keep the rated-load owner series available on Progress; Today's
  // indicator cards follow the athlete's configured order.
  registerChart({
    id: 'load',
    kind: 'load',
    label: 'Rated load',
    switchLabel: 'Rated load',
    value: totals.loadDisplay.hasKnownLoad ? round0(totals.totalLoad) : null,
    valueText: totals.loadDisplay.valueText,
    unit: totals.loadDisplay.unit,
    sub: totals.loadDisplay.coverageText,
    detail: totals.loadDisplay.detail,
    change: comparisons.load,
    points: bucketSeries.map((bucket) => ({
      label: bucket.label,
      startISO: bucket.startISO,
      endISO: bucket.endISO,
      value: bucket.loadSummary.hasKnownLoad ? bucket.loadSummary.knownLoad : null,
      display: bucket.loadSummary.hasKnownLoad ? formatNumberText(bucket.loadSummary.knownLoad) : '—',
      coverage: bucket.loadSummary.coverageText,
      loadState: bucket.loadSummary.state,
    })),
    hasData: totals.loadDisplay.hasKnownLoad,
    provenance: 'loaded',
    note: 'Session RPE × duration counted once. Unrated sessions contribute duration only — effort stays unknown and their load is never shown as zero.',
    lowerIsBetter: false,
    unitKind: 'load',
    format: 'load',
    emptyHeadline: totals.loadDisplay.headline,
    loadSummary: totals.loadDisplay,
  });

  const visibleIndicators = (performanceConfig?.indicators || []).filter((entry) => !entry.hidden);
  const cyclingSessions = totals.sessions.filter((session) => CYCLING_TYPES.includes(session.activityType));
  const cyclingMinutes = round1(cyclingSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
  const cyclingDistanceKm = round1(cyclingSessions.reduce((sum, session) => sum + (session.distanceM != null ? Number(session.distanceM) / 1000 : 0), 0));
  const prevCyclingSessions = prevTotalsSafe ? prevTotalsSafe.sessions.filter((session) => CYCLING_TYPES.includes(session.activityType)) : [];
  const prevCyclingMinutes = round1(prevCyclingSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));

  for (const indicator of visibleIndicators) {
    if (indicator.kind === 'load') continue;
    if (indicator.kind === 'lift') {
      if (!indicator.lift) continue;
      const metric = liftChartMetric(indicator.lift, { id: `lift:${indicator.liftId || canonicalLiftIdentity(indicator.lift).identity}` });
      if (metric) registerChart(metric);
      continue;
    }
    if (indicator.kind === 'goal') {
      const goal = goals.find((entry) => entry.id === indicator.goalId);
      if (!goal) continue;
      const metric = liftChartMetric(goal.canonicalLift || goal.rawLift, { id: `goal:${goal.id}`, goal });
      if (metric) registerChart(metric);
      continue;
    }
    if (indicator.kind === 'running') {
      registerChart({
        id: 'running',
        kind: 'running',
        label: 'Running distance',
        switchLabel: 'Running',
        value: endurance.runKm,
        valueText: endurance.runs > 0 ? formatDistanceKm(endurance.runKm, distUnit) : '—',
        unit: '',
        sub: endurance.runs > 0
          ? `${endurance.runs} run${endurance.runs === 1 ? '' : 's'} · ${formatPace(endurance.avgPaceSecPerKm) || 'pace not eligible'} · ${endurance.walks} walk${endurance.walks === 1 ? '' : 's'} kept separate`
          : 'No runs recorded in this range (walks stay separate)',
        change: comparisonText(endurance.runKm, previousEndurance?.runKm, { unit: distUnit, decimals: 1, none: 'No previous-period run distance' }),
        points: bucketSeries.map((bucket) => ({
          label: bucket.label,
          startISO: bucket.startISO,
          endISO: bucket.endISO,
          value: bucket.runningKm,
          display: bucket.runningSessions > 0 ? formatDistanceKm(bucket.runningKm, distUnit) : '—',
          count: bucket.runningSessions,
        })),
        hasData: endurance.runs > 0,
        provenance: 'measured',
        note: 'Sum of recorded run distance from the canonical running history; walks are excluded, runs without duration/pace are retained without a guessed pace.',
        lowerIsBetter: false,
        unitKind: 'distance',
        format: 'distance',
        emptyHeadline: 'No runs in this range',
      });
      continue;
    }
    if (indicator.kind === 'conditioning') {
      registerChart({
        id: 'conditioning',
        kind: 'conditioning',
        label: 'Conditioning / F45',
        switchLabel: 'Conditioning',
        value: metrics.conditioningMinutes,
        valueText: formatDurationMinutes(metrics.conditioningMinutes),
        unit: '',
        sub: `${metrics.conditioningSessions} conditioning session${metrics.conditioningSessions === 1 ? '' : 's'} · ${(() => {
          const cond = totals.sessions.filter((session) => session.category === 'conditioning');
          const known = cond.filter((session) => session.rpe != null && Number(session.durationSec) > 0).length;
          const unrated = cond.filter((session) => session.rpe == null).length;
          return `${known} of ${cond.length} rated${unrated ? ` · ${unrated} unrated (effort unknown)` : ''}`;
        })()}`,
        change: comparison(metrics.conditioningMinutes, prevTotalsSafe?.categories?.conditioning?.minutes ?? null),
        points: bucketSeries.map((bucket) => ({
          label: bucket.label,
          startISO: bucket.startISO,
          endISO: bucket.endISO,
          value: bucket.conditioningMinutes,
          display: bucket.conditioningMinutes > 0 ? formatDurationMinutes(bucket.conditioningMinutes) : '—',
        })),
        hasData: metrics.conditioningSessions > 0 || metrics.conditioningMinutes > 0,
        provenance: 'measured',
        note: 'Conditioning/F45 duration and rated sRPE count once; no running distance or strength sets are fabricated from class type.',
        lowerIsBetter: false,
        unitKind: 'minutes',
        format: 'minutes',
        emptyHeadline: 'No conditioning logged',
      });
      continue;
    }
    if (indicator.kind === 'cycling') {
      registerChart({
        id: 'cycling',
        kind: 'cycling',
        label: 'Cycling',
        switchLabel: 'Cycling',
        value: cyclingMinutes,
        valueText: cyclingSessions.length ? formatDurationMinutes(cyclingMinutes) : '—',
        unit: '',
        sub: cyclingSessions.length
          ? `${cyclingSessions.length} ride${cyclingSessions.length === 1 ? '' : 's'}${cyclingDistanceKm > 0 ? ` · ${formatDistanceKm(cyclingDistanceKm, distUnit)} recorded` : ' · no recorded distance'}`
          : 'No cycling sessions recorded in this range',
        change: comparison(cyclingMinutes, prevCyclingMinutes),
        points: bucketSeries.map((bucket) => ({
          label: bucket.label,
          startISO: bucket.startISO,
          endISO: bucket.endISO,
          value: bucket.cyclingMinutes,
          display: bucket.cyclingSessions > 0 ? formatDurationMinutes(bucket.cyclingMinutes) : '—',
        })),
        hasData: cyclingSessions.length > 0,
        provenance: 'measured',
        note: 'Canonical cycling, indoor cycling and mountain-bike sessions from the endurance category. No speed/power estimate is fabricated when missing.',
        lowerIsBetter: false,
        unitKind: 'minutes',
        format: 'minutes',
        emptyHeadline: 'No cycling recorded',
      });
      continue;
    }
    if (indicator.kind === 'bodyweight') {
      const points = bucketSeries.map((bucket) => {
        const inBucket = (bodyweight.points || []).filter((point) => point.date >= bucket.startISO && point.date <= bucket.endISO);
        const latest = inBucket.length ? inBucket[inBucket.length - 1] : null;
        return {
          label: bucket.label,
          startISO: bucket.startISO,
          endISO: bucket.endISO,
          value: latest ? latest.weight : null,
          display: latest ? formatWeightValue(latest.weight, bodyweight.unit) : '—',
          date: latest?.date || null,
        };
      });
      const latestWeight = bodyweight.latest?.weight ?? null;
      const firstInRange = (bodyweight.points || []).find((point) => inRange(point.date, range)) || null;
      const weightChange = latestWeight != null && firstInRange && (bodyweight.points || []).length > 1
        ? Math.round((latestWeight - firstInRange.weight) * 10) / 10
        : null;
      registerChart({
        id: 'bodyweight',
        kind: 'bodyweight',
        label: 'Bodyweight',
        switchLabel: 'Bodyweight',
        value: latestWeight,
        valueText: latestWeight != null ? formatWeightValue(latestWeight, bodyweight.unit) : '—',
        unit: '',
        sub: latestWeight != null
          ? `7-day average ${bodyweight.average7 != null ? formatWeightValue(bodyweight.average7, bodyweight.unit) : '—'}${bodyweight.targetWeight ? ` · target ${formatWeightValue(bodyweight.targetWeight, bodyweight.unit)}` : ''}`
          : 'No weigh-ins logged in this range',
        change: weightChange == null
          ? { hasPrevious: false, direction: 'none', text: 'Not enough weigh-ins in range to show change' }
          : { hasPrevious: true, direction: weightChange > 0 ? 'up' : weightChange < 0 ? 'down' : 'flat', text: `${weightChange > 0 ? '+' : ''}${weightChange} ${bodyweight.unit} across this range` },
        points,
        hasData: latestWeight != null && points.some((point) => point.value != null),
        provenance: 'measured',
        note: 'Latest recorded weigh-in and 7-day mean from the bodyweight owner; missing days are not zero and no fat/muscle change is estimated.',
        lowerIsBetter: false,
        unitKind: 'weight',
        format: 'weight',
        emptyHeadline: 'No weigh-ins yet',
      });
      continue;
    }
    if (indicator.kind === 'consistency') {
      registerChart({
        id: 'consistency',
        kind: 'consistency',
        label: 'Consistency',
        switchLabel: 'Consistency',
        value: totals.activeDays,
        valueText: `${totals.activeDays} active day${totals.activeDays === 1 ? '' : 's'}`,
        unit: '',
        sub: range.days
          ? `${totals.sessionCount} session${totals.sessionCount === 1 ? '' : 's'} across ${range.days} days · ${totals.loadDisplay.coverageText}`
          : `${totals.sessionCount} session${totals.sessionCount === 1 ? '' : 's'} · ${totals.loadDisplay.coverageText}`,
        change: comparison(totals.activeDays, prevTotalsSafe?.activeDays ?? null),
        points: bucketSeries.map((bucket) => ({
          label: bucket.label,
          startISO: bucket.startISO,
          endISO: bucket.endISO,
          value: bucket.activeDays,
          display: `${bucket.activeDays} active day${bucket.activeDays === 1 ? '' : 's'}`,
        })),
        hasData: totals.sessionCount > 0,
        provenance: 'measured',
        note: 'Active calendar days with at least one canonical session from activity accounting; a session is counted once across sources.',
        lowerIsBetter: false,
        unitKind: 'days',
        format: 'days',
        emptyHeadline: 'No sessions in this range',
      });
      continue;
    }
    if (indicator.kind === 'motorsport') {
      const motorisedSessions = totals.sessions.filter((session) => session.category === 'motorised');
      const prevMotorisedSessions = prevTotalsSafe ? prevTotalsSafe.sessions.filter((session) => session.category === 'motorised') : [];
      registerChart({
        id: 'motorsport',
        kind: 'motorsport',
        label: 'Motorsport · separate',
        switchLabel: 'Motorsport',
        value: metrics.motorisedMinutes,
        valueText: motorisedSessions.length ? formatDurationMinutes(metrics.motorisedMinutes) : '—',
        unit: '',
        sub: motorisedSessions.length
          ? `${motorisedSessions.length} session${motorisedSessions.length === 1 ? '' : 's'}${metrics.recordedMotorisedDistanceM ? ` · ${(metrics.recordedMotorisedDistanceM / 1000).toFixed(1)} km recorded (not human-powered)` : ' · no recorded distance'}`
          : 'No motorised sessions recorded in this range',
        change: comparison(metrics.motorisedMinutes, prevMotorisedSessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0)),
        points: bucketSeries.map((bucket) => ({
          label: bucket.label,
          startISO: bucket.startISO,
          endISO: bucket.endISO,
          value: bucket.motorisedMinutes,
          display: bucket.motorisedMinutes > 0 ? formatDurationMinutes(bucket.motorisedMinutes) : '—',
        })),
        hasData: motorisedSessions.length > 0,
        provenance: 'measured',
        note: 'Motorised duration, rated sRPE (when supplied) and physiology stay separate; recorded motorised distance never enters human-powered distance or pace.',
        lowerIsBetter: false,
        unitKind: 'minutes',
        format: 'minutes',
        emptyHeadline: 'No motorsport recorded',
      });
      continue;
    }
    if (indicator.kind === 'recovery') {
      // Readiness is today's snapshot; no fabricated historical readiness series.
      continue;
    }
  }

  const modules = buildAnalyticalModules({
    state, accounting, index, runningHistory, todayISO, tz, range, previous, rangeLabel, previousRangeLabel,
    totals, prevTotals, summary, previousSummary, balance, endurance, previousEndurance, metrics,
    bucketSeries, bestEfforts, bodyweight, muscle, topMuscles, readiness, brief, program, goals, recordIndex,
    last7, highIntensityAvailable: conditioningZoneCount > 0, hybridLoad, baselineEvidence, performanceConfig, readinessSnapshot,
  });

  return {
    range,
    rangeLabel,
    previousRange: previous,
    previousRangeLabel,
    periodNote: periodNote(range),
    isPartial: range.isPartial === true,
    summary: {
      ...summary,
      sessionCount: totals.sessionCount,
      ratedSessions: totals.ratedSessions,
      unratedSessions: totals.unratedSessions,
      loadKnownSessions: totals.loadKnownSessions,
      loadUnknownSessions: totals.loadUnknownSessions,
      loadDisplay: totals.loadDisplay,
      totalLoad: totals.totalLoad,
      totalMinutes: totals.totalMinutes,
      ...metrics,
    },
    previousSummary: previousSummary ? {
      ...previousSummary,
      sessionCount: prevTotals?.sessionCount ?? 0,
      ratedSessions: prevTotals?.ratedSessions ?? 0,
      unratedSessions: prevTotals?.unratedSessions ?? 0,
      loadKnownSessions: prevTotals?.loadKnownSessions ?? 0,
      loadUnknownSessions: prevTotals?.loadUnknownSessions ?? 0,
      loadDisplay: prevTotals?.loadDisplay || null,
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
    chartMetricOrder,
    defaultChartMetric: chartMetricOrder.includes('load') ? 'load' : chartMetricOrder[0] || null,
    performanceConfig,
    strength: {
      goals,
      records: recordIndex,
      recentEvents: recordIndex.allEvents.slice(0, 12),
      liftDetails: liftDetailCache,
    },
    running: {
      ...endurance,
      paceSecPerKm: averagePaceForRuns(runningHistory, range),
      bestEfforts,
      totalSessionsAllTime: (runningHistory.records || []).filter((record) => record.type === 'run').length,
    },
    cycling: {
      minutes: cyclingMinutes,
      sessions: cyclingSessions.length,
      distanceKm: cyclingDistanceKm,
      sessionsInRange: cyclingSessions.map(sessionToView),
      previousMinutes: prevCyclingMinutes,
    },
    conditioning: {
      minutes: metrics.conditioningMinutes,
      sessions: metrics.conditioningSessions,
      highIntensityMinutes: conditioningHighIntensity,
      highIntensityAvailable: conditioningZoneCount > 0,
      zoneSessions: conditioningZoneCount,
      sessionsInRange: conditioningSessionsInRange.map(sessionToView),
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
    modules,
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

function shortLiftLabel(name) {
  return String(name || '')
    .replace(/^Barbell\s+/i, '')
    .replace(/^Dumbbell\s+/i, '')
    .replace(/^Cable\s+/i, '')
    .replace(/^Machine\s+/i, '');
}

function formatWeightValue(weight, unit = 'kg') {
  if (weight == null || !Number.isFinite(Number(weight))) return '—';
  return `${Number(weight).toFixed(1).replace(/\.0$/, '')} ${unit === 'lbs' || unit === 'lb' ? 'lb' : 'kg'}`;
}

const PLANNED_STATUS_LABELS = Object.freeze({
  planned: 'Planned',
  in_progress: 'In progress',
  unfinished: 'Unfinished',
  missed: 'Missed',
  completed: 'Completed',
  substituted: 'Substituted',
  skipped: 'Skipped',
  moved: 'Moved',
});

function substitutionEntriesFor(state, item) {
  if (!item || !item.weekKey || !item.day) return [];
  const week = state?.weeks?.[item.weekKey];
  const meta = week?.liftMeta?.[item.day];
  if (!meta || typeof meta !== 'object') return [];
  const out = [];
  for (const [name, entry] of Object.entries(meta)) {
    if (!entry || typeof entry !== 'object') continue;
    if (typeof entry.replaces === 'string' && entry.replaces) {
      out.push({ replacement: name, replaced: entry.replaces });
    } else if (typeof entry.alternativeFor === 'string' && entry.alternativeFor) {
      out.push({ replacement: name, replaced: entry.alternativeFor, alternative: true });
    }
  }
  return out;
}

function buildPlannedItemView(state, item, { dateISO, todayISO }) {
  let status = String(item.state || 'planned');
  if (status === 'moved_away') status = 'moved';
  if (status === 'unfinished_carryover') status = 'unfinished';
  if (status === 'planned' && dateISO < todayISO) status = 'missed';
  const substitutions = status === 'completed' ? substitutionEntriesFor(state, item) : [];
  if (status === 'completed' && substitutions.length) status = 'substituted';
  return {
    id: item.id,
    title: item.title || 'Planned session',
    source: item.source || '',
    rawState: item.state || 'planned',
    status,
    statusLabel: PLANNED_STATUS_LABELS[status] || status,
    kindLabel: item.kind?.label || '',
    carryover: item.carryover === true,
    movedTo: item.schedule?.movedTo || null,
    movedFrom: item.schedule?.movedFrom || dateISO,
    substitutions,
    isPending: ['planned', 'in_progress', 'unfinished', 'missed'].includes(status),
    isSatisfied: ['completed', 'substituted'].includes(status),
  };
}

function weekDayOutcome({ plannedItems, recordedSessions, dateISO, todayISO }) {
  const pending = plannedItems.filter((item) => item.isPending);
  const satisfied = plannedItems.filter((item) => item.isSatisfied);
  const skipped = plannedItems.filter((item) => item.status === 'skipped');
  const moved = plannedItems.filter((item) => item.status === 'moved');
  const hasRecorded = recordedSessions.length > 0;
  let outcome = 'rest';
  if (pending.length) {
    if (pending.some((item) => item.status === 'in_progress' || item.status === 'unfinished')) outcome = 'in_progress';
    else if (pending.some((item) => item.status === 'planned')) outcome = 'planned';
    else if (pending.some((item) => item.status === 'missed')) outcome = 'missed';
    else outcome = 'planned';
  } else if (plannedItems.length) {
    if (satisfied.length) {
      if (skipped.length || moved.length) outcome = 'partial';
      else if (satisfied.every((item) => item.status === 'substituted')) outcome = 'substituted';
      else outcome = 'completed';
    } else if (skipped.length && moved.length) outcome = 'skipped';
    else if (skipped.length) outcome = 'skipped';
    else if (moved.length) outcome = 'moved';
    else outcome = hasRecorded ? 'recorded' : 'rest';
  } else {
    outcome = hasRecorded ? 'recorded' : 'rest';
  }
  if (dateISO === todayISO && outcome === 'missed') outcome = 'planned';
  return {
    outcome,
    label: PLANNED_STATUS_LABELS[outcome] || (outcome === 'recorded' ? 'Recorded' : outcome === 'rest' ? 'Rest' : outcome === 'planned' ? 'Planned' : outcome === 'partial' ? 'Partially completed' : outcome),
    pendingCount: pending.length,
    completedCount: satisfied.length,
    missedCount: plannedItems.filter((item) => item.status === 'missed').length,
    skippedCount: skipped.length,
    movedCount: moved.length,
    substitutedCount: plannedItems.filter((item) => item.status === 'substituted').length,
    hasRecorded,
    hasPending: pending.length > 0,
  };
}

function buildTodayPerformanceIndicators(ctx) {
  const {
    state, accounting, runningHistory, todayISO, tz, last7, readiness, brief,
    goals, recordIndex, performanceConfig, liftOptions, bodyweight,
  } = ctx;
  const unit = unitLabel(state);
  const distUnit = distanceUnit(state);
  const weekEndWeekStart = configuredWeekStart(state, last7.endISO);
  const documentedWeekly = (pick) => seriesForWeeks(accounting.daily, weekEndWeekStart, 8, pick).map((point) => point.value);
  const weekRangeFor = (offset) => {
    const end = addDaysISO(weekEndWeekStart, -7 * offset);
    return { startISO: addDaysISO(end, -6), endISO: end };
  };
  const cyclingTypes = new Set(CYCLING_TYPES);
  const cyclingInLast7 = last7.totals.sessions.filter((session) => cyclingTypes.has(session.activityType));
  const cyclingMinutesLast7 = round1(cyclingInLast7.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
  const cyclingDistanceLast7 = round1(cyclingInLast7.reduce((sum, session) => sum + (session.distanceM != null ? Number(session.distanceM) / 1000 : 0), 0));
  const cyclingSpark = Array.from({ length: 8 }, (_, index) => {
    const week = weekRangeFor(7 - index);
    return round1(accounting.sessions
      .filter((session) => cyclingTypes.has(session.activityType) && session.localDate >= week.startISO && session.localDate <= week.endISO)
      .reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0));
  });
  const runningSpark = Array.from({ length: 8 }, (_, index) => {
    const week = weekRangeFor(7 - index);
    return round1((runningHistory.records || [])
      .filter((record) => record.type === 'run' && record.date >= week.startISO && record.date <= week.endISO)
      .reduce((sum, record) => sum + (Number(record.distanceKm) || 0), 0));
  });
  const activeDaySpark = Array.from({ length: 8 }, (_, index) => {
    const week = weekRangeFor(7 - index);
    const dates = new Set(accounting.sessions
      .filter((session) => session.localDate >= week.startISO && session.localDate <= week.endISO)
      .map((session) => session.localDate));
    return dates.size;
  });
  const liftCache = {};
  const liftDetailFor = (name) => {
    if (!name) return null;
    if (!liftCache[name]) {
      liftCache[name] = buildExerciseDetailModel(state, name, {
        rangeSpec: { id: '12w', days: 84 }, metric: 'e1rm', now: new Date(`${todayISO}T12:00:00Z`),
      });
    }
    return liftCache[name];
  };
  const cyclingDaily = (row) => {
    const sessions = accounting.sessions.filter((session) => session.localDate === row.date && cyclingTypes.has(session.activityType));
    return sessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0) / 60, 0);
  };
  const cyclingBuilt = seriesForWeeks(accounting.daily, weekEndWeekStart, 8, (row) => cyclingDaily(row)).map((point) => point.value);
  void cyclingSpark;
  const loadSpark = Array.from({ length: 8 }, (_, index) => {
    const week = weekRangeFor(7 - index);
    const weekSessions = accounting.sessions.filter((session) => session.localDate >= week.startISO && session.localDate <= week.endISO);
    if (!weekSessions.length) return null;
    const known = weekSessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0);
    if (!known.length) return null;
    return round1(known.reduce((sum, session) => sum + (Number(session.load) || 0), 0));
  });
  const conditioningSpark = documentedWeekly((row) => row.categories?.conditioning?.min || 0);
  const motorsportSpark = documentedWeekly((row) => row.categories?.motorised?.min || 0);
  const weightSpark = (bodyweight.points || []).map((point) => point.weight).slice(-21);

  const indicators = [];
  for (const indicator of (performanceConfig?.indicators || [])) {
    if (indicator.hidden) continue;
    const base = { id: indicator.id, kind: indicator.kind, config: indicator, chartId: indicator.kind === 'load' ? 'load' : null };
    if (indicator.kind === 'load') {
      const loadDisplay = last7.totals.loadDisplay;
      indicators.push({
        ...base,
        label: 'Rated load',
        value: loadDisplay.hasKnownLoad ? round0(last7.totals.totalLoad) : null,
        valueText: loadDisplay.valueText,
        unit: loadDisplay.unit,
        sub: loadDisplay.coverageText,
        detail: loadDisplay.detail,
        sparkValues: loadSpark,
        hasSpark: loadSpark.filter((value) => value != null).length > 1,
        targetText: '',
        provenance: 'loaded',
        note: 'Session RPE × duration, counted once per session. Unrated sessions stay unknown, never zero.',
        chartId: 'load',
        loadSummary: loadDisplay,
      });
      continue;
    }
    if (indicator.kind === 'lift') {
      const liftName = indicator.lift;
      if (!liftName) {
        indicators.push({
          ...base, label: 'Strength lift', value: null, valueText: '—', unit: '',
          sub: 'No eligible lift sets logged yet', sparkValues: [], hasSpark: false,
          targetText: '', provenance: 'measured', note: 'Log working sets to add an eligible lift indicator.',
          chartId: null, lift: null,
        });
        continue;
      }
      const detail = liftDetailFor(liftName);
      const session = detail?.sessions?.[0] || null;
      const series = detail?.series || [];
      const latestPoint = series[series.length - 1] || null;
      const liftIdentity = canonicalLiftIdentity(liftName).identity;
      const matchingGoals = goals.filter((goal) => goal.identity === liftIdentity);
      const goal = matchingGoals[0] || null;
      const estimatedNote = latestPoint?.value ? `Est. 1RM ${Math.round(Number(latestPoint.value) * 10) / 10} ${unit}` : '';
      indicators.push({
        ...base,
        label: shortLiftLabel(liftName),
        value: session?.top?.weight ?? null,
        valueText: session?.top?.weight != null ? String(session.top.weight) : '—',
        unit: session?.top?.weight != null ? `${unit} × ${session.top.reps ?? '—'}` : '',
        sub: session?.top
          ? `${session.date} · ${session.top.text || ''}`
          : `No ${shortLiftLabel(liftName).toLowerCase()} sets in last 12 weeks`,
        goalLabel: goal ? `Goal: ${goal.label} · ${goal.statusLabel}` : '',
        estimatedNote,
        sparkValues: series.map((point) => Number(point.value) || 0),
        hasSpark: series.length > 1,
        targetText: goal && goal.goalType === 'estimated_1rm' ? String(goal.targetE1rm) : '',
        provenance: 'estimated',
        note: 'Headline is the latest actual working set; sparkline plots Epley estimated 1RM (an estimate, not a tested max).',
        chartId: `lift:${liftIdentity}`,
        lift: liftName,
        liftId: liftIdentity,
      });
      continue;
    }
    if (indicator.kind === 'goal') {
      const goal = goals.find((entry) => entry.id === indicator.goalId);
      if (!goal) {
        indicators.push({
          ...base, label: 'Strength goal', value: null, valueText: '—', unit: '',
          sub: 'No strength goal set', sparkValues: [], hasSpark: false, targetText: '',
          provenance: 'measured', note: 'Add actual or estimated strength goals in the future goal editor.', chartId: null,
        });
        continue;
      }
      const detail = liftDetailFor(goal.canonicalLift || goal.rawLift);
      const series = detail?.series || [];
      const isActual = goal.goalType === 'actual';
      indicators.push({
        ...base,
        label: goal.label,
        value: isActual ? (goal.currentActual?.weight ?? null) : goal.currentE1rm,
        valueText: isActual
          ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps}` : '—')
          : (goal.currentE1rm != null ? `${Math.round(goal.currentE1rm * 10) / 10} ${goal.unit}` : '—'),
        unit: isActual ? '' : 'est. 1RM',
        sub: `${goal.statusLabel} · target ${goal.targetText}`,
        detail: isActual ? goal.actualNote : `Best est. 1RM ${goal.currentE1rm ?? '—'} ${goal.unit}`,
        estimatedNote: isActual ? `Est. 1RM ${goal.currentE1rm ?? '—'} ${goal.unit} is context only` : '',
        sparkValues: series.map((point) => Number(point.value) || 0),
        hasSpark: series.length > 1,
        targetText: isActual ? '' : String(goal.targetE1rm),
        provenance: isActual ? 'measured' : 'estimated',
        note: isActual
          ? 'Actual rep goal: achieved only by an observed working set at the target load and reps — never from estimated 1RM alone.'
          : 'Estimated-strength goal: evaluated from comparable-set Epley e1RM, an estimate not a tested maximum.',
        chartId: `goal:${goal.id}`,
        goalId: goal.id,
        goal,
      });
      continue;
    }
    if (indicator.kind === 'running') {
      const r = last7.running;
      const pace = formatPace(r.paceSecPerKm);
      indicators.push({
        ...base,
        label: 'Running distance',
        value: r.km,
        valueText: r.sessions > 0 ? formatDistanceKm(r.km, distUnit) : '—',
        unit: '',
        sub: r.sessions > 0
          ? `${r.sessions} run${r.sessions === 1 ? '' : 's'} · ${pace || 'pace not eligible'} · walks separate`
          : 'No runs in the last 7 completed days',
        sparkValues: runningSpark,
        hasSpark: runningSpark.filter((value) => value > 0).length > 1,
        targetText: '',
        provenance: 'measured',
        note: 'Canonical running history; walks are excluded from run distance and pace.',
        chartId: 'running',
      });
      continue;
    }
    if (indicator.kind === 'conditioning') {
      const c = last7.conditioning;
      indicators.push({
        ...base,
        label: 'Conditioning / F45',
        value: c.minutes,
        valueText: c.sessions > 0 ? formatDurationMinutes(c.minutes) : '—',
        unit: '',
        sub: c.sessions > 0
          ? `${c.sessions} class${c.sessions === 1 ? '' : 'es'} · ${c.highIntensityMinutes != null ? `${c.highIntensityMinutes} min HR zones 4–5` : 'HR zones not recorded'}`
          : 'No conditioning logged in the last 7 completed days',
        sparkValues: conditioningSpark,
        hasSpark: conditioningSpark.some((value) => value > 0),
        targetText: '',
        provenance: 'measured',
        note: 'F45/conditioning contributes duration and sRPE once; no fabricated distance or strength sets.',
        chartId: 'conditioning',
      });
      continue;
    }
    if (indicator.kind === 'cycling') {
      indicators.push({
        ...base,
        label: 'Cycling',
        value: cyclingInLast7.length ? cyclingMinutesLast7 : null,
        valueText: cyclingInLast7.length ? formatDurationMinutes(cyclingMinutesLast7) : '—',
        unit: '',
        sub: cyclingInLast7.length
          ? `${cyclingInLast7.length} ride${cyclingInLast7.length === 1 ? '' : 's'}${cyclingDistanceLast7 > 0 ? ` · ${formatDistanceKm(cyclingDistanceLast7, distUnit)}` : ' · no recorded distance'}`
          : 'No cycling sessions in the last 7 completed days',
        sparkValues: cyclingBuilt,
        hasSpark: cyclingBuilt.some((value) => value > 0),
        targetText: '',
        provenance: 'measured',
        note: 'Cycling/indoor cycling/mountain biking from canonical endurance sessions; no speed or power is estimated.',
        chartId: 'cycling',
      });
      continue;
    }
    if (indicator.kind === 'bodyweight') {
      indicators.push({
        ...base,
        label: 'Bodyweight',
        value: bodyweight.latest?.weight ?? null,
        valueText: bodyweight.latest ? formatWeightValue(bodyweight.latest.weight, bodyweight.unit) : '—',
        unit: '',
        sub: bodyweight.latest
          ? `7-day avg ${bodyweight.average7 != null ? formatWeightValue(bodyweight.average7, bodyweight.unit) : '—'}${bodyweight.targetWeight ? ` · target ${formatWeightValue(bodyweight.targetWeight, bodyweight.unit)}` : ''}`
          : 'No weigh-ins logged yet',
        sparkValues: weightSpark,
        hasSpark: weightSpark.length > 1,
        targetText: bodyweight.targetWeight ? String(bodyweight.targetWeight) : '',
        provenance: 'measured',
        note: 'Latest weigh-in and 7-day mean from the bodyweight owner; no fat/muscle change or ETA is estimated.',
        chartId: 'bodyweight',
      });
      continue;
    }
    if (indicator.kind === 'recovery') {
      indicators.push({
        ...base,
        label: 'Readiness',
        value: readiness.hasScore ? readiness.score : null,
        valueText: readiness.hasScore ? String(readiness.score) : (readiness.baselineBuilding ? 'Baseline' : '—'),
        unit: readiness.hasScore ? '/100' : '',
        sub: readiness.hasScore
          ? `${readiness.status} · ${readiness.confidence} confidence · sleep ${formatSleepHoursMinutesFromRow(readiness.signals?.sleep)}`
          : (readiness.status || 'No readiness score yet'),
        sparkValues: [],
        hasSpark: false,
        targetText: '',
        provenance: 'estimated',
        note: 'Descriptive recovery heuristic from the readiness owner; missing signals are excluded, not scored as poor.',
        chartId: null,
      });
      continue;
    }
    if (indicator.kind === 'consistency') {
      indicators.push({
        ...base,
        label: 'Consistency',
        value: last7.totals.activeDays,
        valueText: `${last7.totals.activeDays} day${last7.totals.activeDays === 1 ? '' : 's'}`,
        unit: '',
        sub: `${last7.totals.sessionCount} session${last7.totals.sessionCount === 1 ? '' : 's'} in last 7 completed days · ${last7.totals.loadDisplay.coverageText}`,
        sparkValues: activeDaySpark,
        hasSpark: activeDaySpark.some((value) => value > 0),
        targetText: '',
        provenance: 'measured',
        note: 'Active calendar days with at least one canonical session in the last 7 completed days.',
        chartId: 'consistency',
      });
      continue;
    }
    if (indicator.kind === 'motorsport') {
      const m = last7.motorised;
      indicators.push({
        ...base,
        label: 'Motorsport · separate',
        value: m.minutes,
        valueText: m.sessions > 0 ? formatDurationMinutes(m.minutes) : '—',
        unit: '',
        sub: m.sessions > 0
          ? `${m.sessions} session${m.sessions === 1 ? '' : 's'}${m.recordedDistanceM ? ` · ${(m.recordedDistanceM / 1000).toFixed(1)} km recorded` : ''}`
          : 'No motorised sessions in the last 7 completed days',
        sparkValues: motorsportSpark,
        hasSpark: motorsportSpark.some((value) => value > 0),
        targetText: '',
        provenance: 'measured',
        note: 'Motorised sport stays separate; recorded distance never enters human-powered distance or pace.',
        chartId: 'motorsport',
      });
      continue;
    }
  }
  return {
    indicators,
    catalog: PERFORMANCE_KINDS.map((kind) => ({
      kind,
      label: PERFORMANCE_KIND_LABELS[kind],
      available: kind === 'lift' ? liftOptions.length > 0 : kind === 'goal' ? goals.length > 0 : true,
    })),
    liftOptions,
    goalOptions: goals.map((goal) => ({ id: goal.id, label: goal.label, goalType: goal.goalType })),
    recordRows: recordIndex?.rows || [],
  };
}

function formatSleepHoursMinutesFromRow(row) {
  if (!row) return '—';
  return formatSmartSleep(row.valueText || row.value || '');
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
  const recoveryRows = (Array.isArray(brief.rows) ? brief.rows : []).map(decorateRecoveryRow);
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

  // ---- Strength goals + configurable performance indicators -----------------
  const recordIndex = buildRecordIndex(state, { feedLimit: 20 });
  const goals = buildStrengthGoalModel(state, todayISO, recordIndex);
  const liftOptions = buildLiftOptions(recordIndex, goals);
  const performanceConfig = normalizePerformanceConfig(state?.settings?.dashboardPerformance, { liftOptions, goals });

  // ---- Weekly calendar: explicit current / previous / historical semantics --
  const weekStartDay = state?.settings?.weekStartDay === 'sun' ? 'sun' : 'mon';
  const currentWeekStart = weekStartOf(todayISO, weekStartDay);
  const previousWeekStart = addDaysISO(currentWeekStart, -7);
  const defaultWeekStart = previousWeekStart; // last completed calendar week
  const selectedWeekStart = options.selectedWeekStart || defaultWeekStart;
  const selectedWeekEnd = addDaysISO(selectedWeekStart, 6);
  const weekRange = {
    id: 'custom',
    label: 'Week',
    semantics: 'calendar-week',
    startISO: selectedWeekStart,
    endISO: selectedWeekEnd,
    days: 7,
    elapsedDays: 7,
    isPartial: todayISO >= selectedWeekStart && todayISO <= selectedWeekEnd && todayISO < selectedWeekEnd,
    spanLabel: formatWeekRange(selectedWeekStart, selectedWeekEnd),
    spec: { id: 'custom', startISO: selectedWeekStart, endISO: selectedWeekEnd },
  };
  const weekTotals = canonicalRangeTotals(accounting, weekRange);
  const weekSummary = buildCanonicalRangeSummary(state, { range: weekRange, index });
  const weekMetrics = metricTotalsForRange(state, weekTotals, weekSummary);
  const weekBalance = buildBalanceModel(state, { range: weekRange });
  const weekDuplicates = (accounting.duplicates || []).filter((entry) => {
    const date = entry.date || null;
    if (!date) return false;
    return date >= selectedWeekStart && date <= selectedWeekEnd;
  });
  const weekDays = addDaysRange(selectedWeekStart, 7).map(({ dateISO, week: dayWeek }) => {
    const daySessions = weekTotals.sessions.filter((session) => session.localDate === dateISO).map(sessionToView);
    const effective = resolveEffectiveDay({
      state, program, dateISO, todayISO, index,
    });
    const plannedItems = (effective.items || [])
      .filter((item) => item.source !== 'activity-only' && item.source !== 'manual-activity')
      .map((item) => buildPlannedItemView(state, item, { dateISO, todayISO }));
    const outcomeInfo = weekDayOutcome({ plannedItems, recordedSessions: daySessions, dateISO, todayISO });
    const totalsByCategory = emptyCategoryTotals();
    for (const session of daySessions) {
      const category = ACTIVITY_CATEGORIES.includes(session.category) ? session.category : 'other';
      totalsByCategory[category].minutes += session.minutes;
      totalsByCategory[category].load += session.load;
      totalsByCategory[category].sessions += 1;
    }
    const minutes = round1(daySessions.reduce((sum, session) => sum + session.minutes, 0));
    const loadSummary = dayLoadSummary(daySessions);
    const load = loadSummary.hasKnownLoad ? loadSummary.knownLoad : null;
    const isToday = dateISO === todayISO;
    const isFuture = dateISO > todayISO;
    const recordedTitles = daySessions.map((session) => session.title).filter(Boolean);
    const scheduledPieces = plannedItems
      .filter((item) => item.isPending || item.status === 'skipped' || item.status === 'moved')
      .map((item) => `${item.title} (${item.statusLabel.toLowerCase()})`);
    const titlePieces = [];
    if (recordedTitles.length) titlePieces.push(recordedTitles.join(' · '));
    if (scheduledPieces.length) titlePieces.push(scheduledPieces.join(' · '));
    else if (plannedItems.some((item) => item.status === 'substituted')) {
      const substitutions = plannedItems.flatMap((item) => item.substitutions.map((sub) => `${sub.replacement} for ${sub.replaced}`));
      titlePieces.push(substitutions.length ? `Substituted: ${substitutions.join(', ')}` : 'Substituted planned session');
    }
    if (!titlePieces.length && plannedItems.some((item) => item.isSatisfied) && !recordedTitles.length) {
      titlePieces.push(plannedItems.filter((item) => item.isSatisfied).map((item) => item.title).join(' · '));
    }
    const title = titlePieces.length ? titlePieces.join(' · ') : (program ? 'Rest' : 'No activity');
    const categoriesWithTime = Object.entries(totalsByCategory).filter(([, value]) => value.minutes > 0);
    const dominant = categoriesWithTime.sort((a, b) => b[1].minutes - a[1].minutes)[0];
    const modality = dominant ? dominant[0] : (['planned', 'in_progress', 'missed', 'skipped', 'moved', 'partial', 'substituted'].includes(outcomeInfo.outcome) ? 'planned' : 'rest');
    return {
      dateISO,
      day: dayWeek.key,
      weekday: dayWeek.short,
      weekdayLong: dayWeek.long,
      dayNumber: Number(dateISO.slice(8, 10)),
      monthShort: monthShort(dateISO),
      isToday,
      isFuture,
      isPast: dateISO < todayISO,
      status: outcomeInfo.outcome,
      outcome: outcomeInfo,
      title,
      sessions: daySessions,
      plannedItems,
      plannedTitles: plannedItems.map((item) => item.title).filter(Boolean),
      pendingTitles: plannedItems.filter((item) => item.isPending).map((item) => item.title),
      recordedTitles,
      hasRecorded: daySessions.length > 0,
      hasPendingPlanned: outcomeInfo.hasPending,
      hasPlanned: plannedItems.length > 0,
      minutes,
      load,
      loadSummary,
      loadState: loadSummary.state,
      ratedSessions: daySessions.filter((session) => session.rated).length,
      unratedSessions: daySessions.filter((session) => !session.rated).length,
      categoryMinutes: Object.fromEntries(Object.entries(totalsByCategory).map(([key, value]) => [key, round1(value.minutes)])),
      categoryLoad: Object.fromEntries(Object.entries(totalsByCategory).map(([key, value]) => [key, round1(value.load)])),
      modality,
      effectiveDay: {
        isRest: effective.restInfo?.isRest !== false,
        skipped: effective.restInfo?.skipped || [],
        movedAway: effective.restInfo?.movedAway || [],
        items: plannedItems.map((item) => ({ title: item.title, state: item.status, rawState: item.rawState, source: item.source, substitutions: item.substitutions })),
      },
    };
  });
  const week = {
    startISO: selectedWeekStart,
    endISO: selectedWeekEnd,
    range: weekRange,
    label: longWeekRange(selectedWeekStart, selectedWeekEnd),
    shortLabel: formatWeekRange(selectedWeekStart, selectedWeekEnd),
    kind: selectedWeekStart === currentWeekStart ? 'current-calendar-week'
      : selectedWeekStart === previousWeekStart ? 'previous-calendar-week'
        : 'historical-calendar-week',
    isCurrentWeek: selectedWeekStart === currentWeekStart,
    isPreviousWeek: selectedWeekStart === previousWeekStart,
    containsToday: todayISO >= selectedWeekStart && todayISO <= selectedWeekEnd,
    currentWeekStart,
    calendarPreviousWeekStart: previousWeekStart,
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
    goals,
    recordIndex,
    performanceConfig,
    hybridLoad,
    baselineEvidence,
    readinessSnapshot,
  });

  // ---- Configurable Today performance indicators ----------------------------
  const bodyweight = buildBodyweightModel(state, {
    now: new Date(`${todayISO}T12:00:00+11:00`),
    rangeDays: 30,
    tz,
  });
  const readinessForCards = {
    hasScore: brief.hasScore === true && brief.score != null,
    score: brief.score != null ? brief.score : null,
    status: brief.status || '',
    confidence: brief.confidence || 'none',
    baselineBuilding: brief.baselineBuilding === true,
    signals,
  };
  const performance = buildTodayPerformanceIndicators({
    state, accounting, runningHistory, todayISO, tz, last7,
    readiness: readinessForCards, brief, goals, recordIndex, performanceConfig, liftOptions, bodyweight,
  });
  const metrics = performance.indicators;

  // ---- Optional Today module cards (reusing settings.ui.home) --------------
  const ui = normalizeUi(state?.settings?.ui);
  const orderedHome = orderedCards('home', state)
    .filter((card) => !ui.home.hidden.includes(card.id))
    .map((card) => card.id);
  const volumeUsesLastCompletedWeek = buildMuscleLoadModel(state, {
    today: todayISO,
    weekStart: configuredWeekStart(state, last7.endISO),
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
  const hybridRated7 = Number(hybridLoad.summary.ratedSessions7) || 0;
  const hybridSessions7 = Number(hybridLoad.summary.sessions7) || 0;
  const loadBalanceUnknown = hybridSessions7 > 0 && hybridRated7 === 0;
  briefingReasons.push({
    id: 'load',
    label: 'Load balance',
    value: loadBalanceUnknown
      ? 'Load unknown'
      : primaryTolerance && primaryTolerance.ratio != null
        ? `${primaryTolerance.ratio.toFixed(2)}× usual`
        : (baselineEvidence.sufficient ? 'Baseline established' : 'Building baseline'),
    tone: 'neutral',
    note: loadBalanceUnknown
      ? `${hybridRated7} of ${hybridSessions7} sessions in the last 7 days are rated · unrated effort is unknown, never zero.`
      : (primaryTolerance?.text
        || baselineEvidence.message
        || 'Not enough dated training history to compare with your usual week yet.'),
    source: 'metrics/hybrid-load.js · metrics/training-load.js',
    provenance: 'measured',
  });
  briefingReasons.push({
    id: 'consistency',
    label: 'Last 7 completed days',
    value: `${last7.totals.sessionCount} session${last7.totals.sessionCount === 1 ? '' : 's'}`,
    tone: 'good',
    note: `${last7.totals.loadDisplay.valueText}${last7.totals.loadDisplay.unit ? ` ${last7.totals.loadDisplay.unit}` : ''} · ${last7.totals.loadDisplay.coverageText} · ${formatDurationMinutes(last7.totals.totalMinutes)} recorded. Unrated effort stays unknown.`,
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
    muscleMap: { id: 'muscleMap', muscles: topMuscles, label: `Week ${formatWeekRange(configuredWeekStart(state, last7.endISO), last7.endISO)}`, recovery: 'heuristic set credits from logged strength sets' },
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
    performance: {
      config: performanceConfig,
      indicators: metrics,
      catalog: performance.catalog,
      liftOptions: performance.liftOptions,
      goalOptions: performance.goalOptions,
    },
    ...homeMetrics,
  };

  const calendar = {
    todayISO,
    weekStartDay,
    rolling7Completed: {
      startISO: addDaysISO(todayISO, -7),
      endISO: addDaysISO(todayISO, -1),
      days: 7,
      includesToday: false,
      completedDays: 7,
      label: 'Last 7 completed days',
      semantics: 'rolling-completed-days',
    },
    currentWeek: {
      startISO: currentWeekStart,
      endISO: addDaysISO(currentWeekStart, 6),
      includesToday: true,
      isPartial: todayISO < addDaysISO(currentWeekStart, 6),
      label: 'Current calendar week',
      semantics: 'calendar-week',
    },
    previousWeek: {
      startISO: previousWeekStart,
      endISO: addDaysISO(previousWeekStart, 6),
      includesToday: false,
      completed: true,
      label: 'Previous calendar week',
      semantics: 'calendar-week',
    },
  };

  return {
    meta: {
      todayISO,
      tz: tz || null,
      generatedFor: 'OpenHybrid Athlete Dashboard 0.42 preview',
      readOnly: true,
      localOnly: true,
      cardLayout: orderedHome,
      calendar,
    },
    calendar,
    athlete,
    today,
    week,
    progress,
    performance: {
      config: performanceConfig,
      indicators: metrics,
      catalog: performance.catalog,
      liftOptions: performance.liftOptions,
      goalOptions: performance.goalOptions,
    },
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
  PERFORMANCE_KINDS, PERFORMANCE_KIND_LABELS, PLANNED_STATUS_LABELS,
  formatDurationMinutes, formatPace, formatDistanceKm, formatSleepHoursMinutes, formatWeightValue,
  longWeekRange as formatLongWeekRange, isCardVisible, normalizeUi, studio3PrefsFromState,
  canonicalRangeTotals, dayLoadSummary, loadDisplaySummary, compareKnownLoad,
  buildStrengthGoalModel, buildLiftOptions, normalizePerformanceConfig, comparisonText,
  metricTotalsForRange, buildTodayPerformanceIndicators,
};
