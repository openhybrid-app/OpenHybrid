// @ts-check
// =============================================================================
// RECOVERY METRIC DETAIL MODEL (js/analytics/recovery-detail.js) — roadmap 3D
//
// Recovery was the only analytics domain with NO inspectable metrics: Running
// had 30 detail screens, Strength 3, Recovery zero. Every recovery number was
// `static` or `domain-only` in the inventory, so the Progress hub's Recovery
// card drilled into a screen where nothing could be examined.
//
// This gives sleep, HRV, resting HR, soreness, mood and readiness the same
// treatment the other domains already have: a dated series, an honest
// period comparison, exact contributing entries, and stated confidence.
//
// Two things this domain must get right that the others do not face:
//
//   1. LOWER IS BETTER for several metrics (resting HR, soreness, sleep debt).
//      Direction alone is meaningless, so each definition declares `inverse`
//      and the model reports whether a change is favourable rather than
//      leaving the view to guess.
//
//   2. SELF-REPORTED vs DEVICE-MEASURED. Sleep/mood/soreness are typed by the
//      athlete; HRV/resting HR come from Health Connect. Those deserve
//      different confidence language, and the detail says which it is instead
//      of presenting both as equally objective.
//
// PURE. No DOM, no state mutation.
// =============================================================================

import { addDaysISO, formatDayMonthShort, localDayKey, todayKey } from '../dates.js';
import { wellnessValuePresent } from '../metrics/wellness.js';
import { comparePeriodValues } from './period-comparison.js';
import { healthSeries } from '../health/health-sources.js';
import { buildPersonalBaseline } from './recovery-baseline.js';
import { humanBaselineState, relativeDayLabel } from './recovery-overview-model.js';

export const RECOVERY_RANGE_OPTIONS = Object.freeze([
  { id: '4w', label: '4 weeks' },
  { id: '12w', label: '12 weeks' },
  { id: '6m', label: '6 months' },
]);

const RANGE_DAYS = Object.freeze({ '4w': 28, '12w': 84, '6m': 182 });

/** Where a recovery reading comes from — this decides its confidence wording. */
export const SOURCE_KIND = Object.freeze({
  SELF: 'self-reported',
  DEVICE: 'device',
  DERIVED: 'derived',
});

const CONFIDENCE = Object.freeze({
  [SOURCE_KIND.SELF]: 'Self-reported — depends on you logging honestly and consistently.',
  [SOURCE_KIND.DEVICE]: 'Device-measured via Garmin Connect or Health Connect — accuracy depends on the wearable and its wear time.',
  [SOURCE_KIND.DERIVED]: 'Derived from your other logged signals; it is an estimate, not a measurement.',
});

function metric(id, label, unit, sourceKind, calculation, options = {}) {
  return Object.freeze({
    id,
    label,
    unit,                                   // 'hours'|'ms'|'bpm'|'score'|'rating'
    sourceKind,
    calculation,
    // True when a LOWER reading is the better one. Resting HR and soreness
    // both improve downwards; treating every rise as progress would invert
    // the meaning of half this domain.
    inverse: !!options.inverse,
    color: options.color || 'var(--success)',
    source: options.source || (sourceKind === SOURCE_KIND.DEVICE
      ? 'Garmin Connect / Health Connect daily readings'
      : 'Daily wellness check-ins'),
    confidence: CONFIDENCE[sourceKind],
    empty: options.empty || `Log ${label.toLowerCase()} to build its history.`,
    limitations: options.limitations || [],
    // Readings outside this range are almost certainly typos or bad syncs and
    // are excluded rather than allowed to distort a baseline.
    plausible: options.plausible || null,   // [min, max]
  });
}

export const RECOVERY_METRICS = Object.freeze([
  metric('recovery.sleep', 'Sleep', 'hours', SOURCE_KIND.SELF,
    'Mean logged sleep duration across the days in the selected period that have an entry. Days without an entry are skipped, never counted as zero.', {
      color: 'var(--data-5)',
      plausible: [0, 18],
      limitations: ['Duration is not sleep quality; a long night of poor sleep still reads as a long night.'],
    }),
  metric('recovery.hrv', 'HRV', 'ms', SOURCE_KIND.DEVICE,
    'Mean heart-rate variability (RMSSD) across the days in the selected period with a reading.', {
      color: 'var(--data-7)',
      plausible: [1, 300],
      limitations: [
        'HRV is highly individual — your own trend matters, comparison with other people does not.',
        'Readings taken at inconsistent times of day are not comparable with each other.',
      ],
    }),
  metric('recovery.resting-hr', 'Resting heart rate', 'bpm', SOURCE_KIND.DEVICE,
    'Mean resting heart rate across the days in the selected period with a reading.', {
      color: 'var(--warning)',
      inverse: true,
      plausible: [25, 140],
      limitations: ['A single elevated morning can reflect illness, alcohol or a late meal rather than training load.'],
    }),
  metric('recovery.soreness', 'Soreness', 'rating', SOURCE_KIND.SELF,
    'Mean self-rated soreness (1–5) across the days in the selected period with an entry.', {
      color: 'var(--danger)',
      inverse: true,
      plausible: [1, 5],
      limitations: ['Soreness is a poor proxy for adaptation — its absence does not mean a session was ineffective.'],
    }),
  metric('recovery.steps', 'Daily steps', 'steps', SOURCE_KIND.DEVICE,
    'Mean daily step count across the days in the selected period with a reading. Days the device recorded nothing are skipped rather than counted as a zero-step day.', {
      color: 'var(--data-2)',
      plausible: [1, 100000],
      limitations: [
        'Steps measure general daily movement, not training load — a heavy gym session can register very few.',
        'Phone-only step counts miss any activity done without the phone on you.',
      ],
    }),
  metric('recovery.mood', 'Mood', 'rating', SOURCE_KIND.SELF,
    'Mean self-rated mood (1–5) across the days in the selected period with an entry.', {
      color: 'var(--data-6)',
      plausible: [1, 5],
      limitations: ['Mood reflects far more than training; read it alongside the rest, not on its own.'],
    }),
]);

const METRIC_BY_ID = new Map(RECOVERY_METRICS.map((entry) => [entry.id, entry]));

/** @param {string} id */
export function recoveryMetricById(id) {
  return METRIC_BY_ID.get(String(id || '')) || null;
}

/** Read one metric's raw dated readings out of state, unfiltered. */
function rawReadings(state, definition, today) {
  const out = [];
  if (definition.id === 'recovery.sleep') {
    // Device sleep is preferred where present; self-reported wellness sleep
    // fills missing dates and stays labelled. Keep future-dated rows here so
    // the exclusion count below reports them honestly instead of hiding them.
    const byDate = new Map();
    for (const row of healthSeries(state, 'sleepHours', { todayISO: today, days: 400 })) {
      const value = Number(row.value);
      const date = localDayKey(row.date);
      if (!date || !Number.isFinite(value)) continue;
      byDate.set(date, {
        date, value, source: row.source, sourceLabel: row.sourceLabel || 'Garmin Connect / Health Connect',
        alternatives: Array.isArray(row.alternatives) ? row.alternatives : [],
        conflicting: row.conflicting === true,
      });
    }
    for (const entry of Array.isArray(state?.wellnessLog) ? state.wellnessLog : []) {
      if (!wellnessValuePresent(entry, 'sleep')) continue;
      const date = localDayKey(entry?.date);
      const value = Number(entry.sleep);
      if (!date || !Number.isFinite(value) || byDate.has(date)) continue;
      byDate.set(date, { date, value, source: 'self', sourceLabel: 'Wellness check-in', alternatives: [], conflicting: false });
    }
    return [...byDate.values()];
  }
  if (definition.sourceKind === SOURCE_KIND.SELF) {
    const field = { 'recovery.soreness': 'soreness', 'recovery.mood': 'mood' }[definition.id];
    for (const entry of Array.isArray(state?.wellnessLog) ? state.wellnessLog : []) {
      if (!wellnessValuePresent(entry, field)) continue;
      const date = localDayKey(entry?.date);
      if (!date) continue;
      out.push({ date, value: Number(entry[field]), source: 'self', sourceLabel: 'Wellness check-in' });
    }
    return out;
  }
  const metric = definition.id === 'recovery.hrv' ? 'hrv'
    : definition.id === 'recovery.steps' ? 'steps'
      : 'restingHR';
  for (const entry of healthSeries(state, metric, { todayISO: today, days: 400 })) {
    const value = Number(entry?.value);
    const date = localDayKey(entry?.date);
    if (!date || !Number.isFinite(value)) continue;
    out.push({
      date, value, source: entry.source, sourceLabel: entry.sourceLabel || 'Health Connect',
      alternatives: Array.isArray(entry.alternatives) ? entry.alternatives : [],
      conflicting: entry.conflicting === true,
    });
  }
  return out;
}

const mean = (rows) => (rows.length
  ? Math.round((rows.reduce((sum, row) => sum + row.value, 0) / rows.length) * 10) / 10
  : null);

/**
 * Build one recovery metric's detail model.
 *
 * @param {any} state
 * @param {string} metricId
 * @param {{range?:string, today?:string, tz?:string}} [options]
 */
export function buildRecoveryMetricDetail(state, metricId, options = {}) {
  const definition = recoveryMetricById(metricId);
  if (!definition) return null;

  const today = options.today || todayKey(options.tz);
  const range = RECOVERY_RANGE_OPTIONS.some((entry) => entry.id === options.range) ? options.range : '4w';
  const days = RANGE_DAYS[range];

  const raw = rawReadings(state, definition, today);

  // Exclusions, counted rather than silently dropped — the detail states them.
  const future = raw.filter((row) => row.date > today).length;
  const [lo, hi] = definition.plausible || [-Infinity, Infinity];
  const implausible = raw.filter((row) => row.date <= today && (row.value < lo || row.value > hi)).length;

  const usable = raw
    .filter((row) => row.date <= today && row.value >= lo && row.value <= hi)
    .sort((a, b) => a.date.localeCompare(b.date));

  const periodStart = /** @type {string} */ (addDaysISO(today, -(days - 1)));
  const previousEnd = /** @type {string} */ (addDaysISO(periodStart, -1));
  const previousStart = /** @type {string} */ (addDaysISO(previousEnd, -(days - 1)));

  const current = usable.filter((row) => row.date >= periodStart);
  const previous = usable.filter((row) => row.date >= previousStart && row.date <= previousEnd);

  const value = mean(current);
  const previousValue = mean(previous);

  const comparison = value != null
    ? {
      ...comparePeriodValues({
        currentValue: value,
        previousValue: previous.length ? previousValue : null,
        // Rolling windows are always full-vs-full, never elapsed-matched.
        isCurrentWeek: false,
      }),
      previousStart,
      previousEnd,
      // Direction alone does not say whether things improved: for resting HR
      // and soreness, down IS the good direction.
      favourable: previousValue == null || value === previousValue
        ? null
        : (definition.inverse ? value < previousValue : value > previousValue),
    }
    : null;

  const baselineId = {
    'recovery.sleep': 'sleepHours', 'recovery.hrv': 'hrv', 'recovery.resting-hr': 'restingHR',
    'recovery.soreness': 'soreness', 'recovery.mood': 'mood',
  }[definition.id] || null;
  const personalBaseline = baselineId ? buildPersonalBaseline(state, baselineId, { todayISO: today }) : null;
  const latest = usable.length ? usable[usable.length - 1] : null;
  const hasDeviceSource = definition.id === 'recovery.sleep'
    ? current.some((row) => row.source === 'garmin' || row.source === 'health-connect')
    : definition.sourceKind === SOURCE_KIND.DEVICE;
  const effectiveSource = hasDeviceSource
    ? { label: 'Garmin Connect / Health Connect daily readings', confidence: CONFIDENCE[SOURCE_KIND.DEVICE] }
    : { label: 'Daily wellness check-ins', confidence: CONFIDENCE[SOURCE_KIND.SELF] };
  const periodNoun = hasDeviceSource ? 'readings' : 'check-ins';
  const median = personalBaseline?.baseline?.median ?? null;
  const threshold = personalBaseline?.threshold ?? null;
  const clampRange = definition.plausible || [-Infinity, Infinity];
  const normalRange = median != null && threshold != null
    ? {
      median,
      low: Math.max(clampRange[0], median - threshold),
      high: Math.min(clampRange[1], median + threshold),
    }
    : null;
  const latestRaw = latest ? raw.find((row) => row.date === latest.date && Number(row.value) === Number(latest.value)) : null;
  const sourceConflict = latestRaw?.conflicting === true;
  const alternatives = (latestRaw?.alternatives || []).map((item) => ({
    source: item.source || '',
    sourceLabel: item.sourceLabel || (item.source === 'health-connect' ? 'Health Connect' : item.source === 'garmin' ? 'Garmin Connect' : String(item.source || 'Provider')),
    value: Number(item.value),
  }));
  // The check-in is kept as its own record even when device sleep is preferred.
  // Surface it beside a conflicting/different device reading so the athlete can
  // see exactly why the detail's headline uses the selected source.
  let checkinReading = null;
  if (definition.id === 'recovery.sleep') {
    const entries = (Array.isArray(state?.wellnessLog) ? state.wellnessLog : [])
      .filter((entry) => wellnessValuePresent(entry, 'sleep'))
      .map((entry) => ({ date: localDayKey(entry?.date), value: Number(entry.sleep) }))
      .filter((entry) => entry.date && Number.isFinite(entry.value) && entry.date <= today)
      .sort((a, b) => b.date.localeCompare(a.date));
    const targetDate = latest?.date || today;
    checkinReading = entries.find((entry) => entry.date === targetDate) || entries[0] || null;
    if (checkinReading && latest && latestRaw?.source === 'self') checkinReading = null;
  }
  const currentStateText = value == null
    ? ''
    : sourceConflict ? 'Garmin and Health Connect disagree'
      : personalBaseline ? humanBaselineState(personalBaseline, today)
        : 'No usual range yet';
  const sourceValue = (label, number) => {
    if (!Number.isFinite(Number(number))) return '';
    if (definition.unit === 'hours') return `${Number(number).toFixed(1)} h`;
    if (definition.unit === 'ms') return `${Math.round(Number(number))} ms`;
    if (definition.unit === 'bpm') return `${Math.round(Number(number))} bpm`;
    if (definition.unit === 'steps') return `${Math.round(Number(number)).toLocaleString()} steps`;
    return `${Number(number).toFixed(1)} / 5`;
  };
  const sourceParts = [];
  if (sourceConflict && latest) {
    sourceParts.push(`${effectiveSource.label.split(' / ')[0]} is preferred, so ${sourceValue('', latest.value)} is shown.`);
    for (const alt of alternatives) sourceParts.push(`${alt.sourceLabel} reports ${sourceValue('', alt.value)}.`);
  }
  if (checkinReading && latest && Math.abs(Number(checkinReading.value) - Number(latest.value)) >= 0.05) {
    sourceParts.push(`Your check-in recorded ${sourceValue('', checkinReading.value)} and is kept separately, not averaged.`);
  }
  const sourceNote = sourceParts.join(' ');
  const humanInterpretation = (() => {
    if (value == null) return definition.empty;
    const shownPeriod = formatRecoveryValue(definition, value);
    const latestShown = latest ? formatRecoveryValue(definition, latest.value) : shownPeriod;
    const baseState = currentStateText || (personalBaseline ? humanBaselineState(personalBaseline, today) : '');
    if (definition.unit === 'rating') {
      // Never apply percentages to subjective ordinal ratings.
      const delta = comparison && comparison.isComparable && previousValue != null ? Math.round((value - previousValue) * 10) / 10 : null;
      const change = delta == null ? '' : ` · ${delta === 0 ? 'unchanged' : `${Math.abs(delta)} point${Math.abs(delta) === 1 ? '' : 's'} ${delta > 0 ? 'higher' : 'lower'} than the previous period`}`;
      return `${baseState || `Average ${shownPeriod}`}. Period average ${shownPeriod}${change}.`;
    }
    const comparisonText = comparison && comparison.isComparable && previousValue != null
      ? ` · period average ${shownPeriod} — ${Math.abs(comparison.percentageChange)}% ${comparison.favourable ? 'better' : 'worse'} than the previous period`
      : '';
    return `${baseState || `Latest ${latestShown}`}${comparisonText}.`;
  })();
  return {
    definition,
    metricId: definition.id,
    range,
    rangeOptions: RECOVERY_RANGE_OPTIONS,
    value,
    period: { start: periodStart, end: today, label: `Last ${days} days · through ${formatDayMonthShort(today) || 'Date unavailable'}` },
    comparison,
    // Oldest → newest, one point per real reading. No zero-filling: a day
    // without a reading is missing data, not a zero-hour night.
    series: current.map((row) => ({ key: row.date, date: row.date, value: row.value })),
    contributing: [...current].reverse(),
    readingCount: current.length,
    recordCount: usable.length,
    empty: value == null,
    // Self-reported metrics have "check-ins"; device metrics have "readings".
    // The visible headline names the missing evidence instead of a bare dash.
    emptyHeadline: hasDeviceSource ? 'No readings' : 'No check-ins',
    exclusions: { future, implausible },
    interpretation: interpretationFor(definition, value, current.length, comparison),
    // Redesigned detail fields (presentation uses these; legacy fields stay for
    // existing contracts/tests).
    latest: latest ? { value: latest.value, date: latest.date, source: latest.source || '', sourceLabel: latest.sourceLabel || effectiveSource.label } : null,
    currentStateText,
    sourceConflict,
    sourceAlternatives: alternatives,
    checkinReading,
    sourceNote,
    today,
    averages: { period: value, previous: previousValue, latest: latest?.value ?? null },
    baseline: personalBaseline,
    normalRange,
    effectiveSource,
    updatedText: latest ? `Updated ${relativeDayLabel(latest.date, today)}` : '',
    periodNoun,
    humanInterpretation,
  };
}

/**
 * One plain sentence. States the reading, then whether it moved in the
 * direction that counts as better FOR THIS METRIC, and never issues medical
 * advice or a training instruction.
 */
function interpretationFor(definition, value, count, comparison) {
  if (value == null) return definition.empty;
  if (count < 3) {
    return `Only ${count} reading${count === 1 ? '' : 's'} in this period — too few to read as a trend yet.`;
  }
  // Quote the SAME formatted value the headline shows. Using the raw mean here
  // printed "54.6 bpm" under a "55 bpm" headline — one number, two answers.
  const shown = formatRecoveryValue(definition, value);
  if (!comparison || !comparison.isComparable || comparison.favourable == null) {
    return `Averaging ${shown} across ${count} readings. No comparable previous period yet.`;
  }
  const direction = comparison.favourable ? 'better' : 'worse';
  return `Averaging ${shown} across ${count} readings — ${Math.abs(comparison.percentageChange)}% ${direction} than the previous period.`;
}

/** @param {any} definition */
export function unitWord(definition) {
  if (definition.unit === 'hours') return 'hours';
  if (definition.unit === 'ms') return 'ms';
  if (definition.unit === 'bpm') return 'bpm';
  if (definition.unit === 'steps') return 'steps';
  return 'out of 5';
}

/** Format a recovery value for display. */
export function formatRecoveryValue(definition, value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const number = Number(value);
  if (definition.unit === 'hours') return `${number.toFixed(1)} h`;
  if (definition.unit === 'ms') return `${Math.round(number)} ms`;
  if (definition.unit === 'bpm') return `${Math.round(number)} bpm`;
  if (definition.unit === 'steps') return `${Math.round(number).toLocaleString()} steps`;
  return `${number.toFixed(1)} / 5`;
}
