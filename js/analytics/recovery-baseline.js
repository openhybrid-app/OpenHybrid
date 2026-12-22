// @ts-check
// =============================================================================
// RECOVERY INTELLIGENCE — personal baselines & evidence (Milestone D)
//
// ONE supporting-evidence model for the existing readiness owner. It does NOT
// calculate a second readiness score: `buildReadinessSnapshot` remains the only
// score owner. This module compares each current recovery signal with that
// athlete's own recent baseline, states whether the deviation is missing,
// insufficient, stale, conflicting, normal, meaningful or sustained, and
// explains positive/limiting contributors and practical training implications.
//
// Design rules:
//   • Robust statistics: median + MAD (median absolute deviation) resist a
//     single bad night/outlier; thresholds combine an absolute floor, a
//     percentage of baseline and robust variability — never a single universal
//     cut-off for all athletes or metrics.
//   • Missing is not poor recovery. Insufficient history, stale readings and
//     conflicting providers are named rather than scored as a bad signal.
//   • Highly correlated proprietary composites are not counted as extra
//     independent evidence alongside their components; Body Battery/stress are
//     supporting context only and never multiply HRV/sleep evidence.
//   • Consumer wearables are estimates. These are training-context signals, not
//     medical measurements or injury predictions.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { addDaysISO, localDayKey, todayKey } from '../dates.js';
import { healthSeries } from '../health/health-sources.js';
import { wellnessValuePresent } from '../metrics/wellness.js';

const DAY_MS = 86400000;

/** Threshold rules per metric. `sustainedWindowDays` asks for 2 of the last 3
 * readings within this window beyond the same threshold. */
export const RECOVERY_BASELINE_RULES = Object.freeze({
  hrv: Object.freeze({
    label: 'HRV', unit: 'ms', better: 'higher', meaningfulAbs: 5, meaningfulPct: 0.10,
    sigmaMult: 1.5, minSamples: 4, baselineDays: 28, maxAgeDays: 2, sustainedWindowDays: 4,
  }),
  restingHR: Object.freeze({
    label: 'Resting heart rate', unit: 'bpm', better: 'lower', meaningfulAbs: 3, meaningfulPct: 0.05,
    sigmaMult: 1.5, minSamples: 4, baselineDays: 28, maxAgeDays: 2, sustainedWindowDays: 4,
  }),
  sleepHours: Object.freeze({
    label: 'Sleep duration', unit: 'h', better: 'higher', meaningfulAbs: 0.75, meaningfulPct: 0.08,
    sigmaMult: 1.2, minSamples: 4, baselineDays: 28, maxAgeDays: 1, sustainedWindowDays: 4,
  }),
  soreness: Object.freeze({
    label: 'Soreness', unit: '/5', better: 'lower', meaningfulAbs: 1, meaningfulPct: 0,
    sigmaMult: 1.2, minSamples: 3, baselineDays: 21, maxAgeDays: 0, sustainedWindowDays: 3,
  }),
  mood: Object.freeze({
    label: 'Mood', unit: '/5', better: 'higher', meaningfulAbs: 1, meaningfulPct: 0,
    sigmaMult: 1.2, minSamples: 3, baselineDays: 21, maxAgeDays: 0, sustainedWindowDays: 3,
  }),
  energy: Object.freeze({
    label: 'Energy', unit: '/5', better: 'higher', meaningfulAbs: 1, meaningfulPct: 0,
    sigmaMult: 1.2, minSamples: 3, baselineDays: 21, maxAgeDays: 0, sustainedWindowDays: 3,
  }),
  motivation: Object.freeze({
    label: 'Motivation', unit: '/5', better: 'higher', meaningfulAbs: 1, meaningfulPct: 0,
    sigmaMult: 1.2, minSamples: 3, baselineDays: 21, maxAgeDays: 0, sustainedWindowDays: 3,
  }),
  perceivedRecovery: Object.freeze({
    label: 'Perceived recovery', unit: '/5', better: 'higher', meaningfulAbs: 1, meaningfulPct: 0,
    sigmaMult: 1.2, minSamples: 3, baselineDays: 21, maxAgeDays: 0, sustainedWindowDays: 3,
  }),
  stress: Object.freeze({
    label: 'Stress', unit: 'score', better: 'lower', meaningfulAbs: 8, meaningfulPct: 0.10,
    sigmaMult: 1.2, minSamples: 4, baselineDays: 28, maxAgeDays: 1, sustainedWindowDays: 4,
  }),
  bodyBattery: Object.freeze({
    label: 'Body Battery low', unit: 'score', better: 'higher', meaningfulAbs: 8, meaningfulPct: 0.10,
    sigmaMult: 1.2, minSamples: 4, baselineDays: 28, maxAgeDays: 1, sustainedWindowDays: 4,
  }),
});

export const RECOVERY_STATUS_LABELS = Object.freeze({
  missing: 'No readings',
  insufficient: 'Building a baseline',
  stale: 'Stale reading',
  conflicting: 'Conflicting sources',
  normal: 'Within your normal range',
  meaningful: 'Meaningful change',
  sustained: 'Sustained change',
});

function isDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function finite(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function ageInDays(date, today) {
  if (!isDate(date) || !isDate(today)) return null;
  const a = Date.parse(`${date}T12:00:00Z`);
  const b = Date.parse(`${today}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / DAY_MS));
}

function round1(value) {
  return Math.round(Number(value) * 10) / 10;
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

/** Robust summary: median, MAD-based sigma (fallback SD), mean and range. */
export function robustStats(values) {
  const numbers = (Array.isArray(values) ? values : []).map(finite).filter((n) => n != null).sort((a, b) => a - b);
  const count = numbers.length;
  if (!count) return { count: 0, median: null, mean: null, sd: null, mad: null, sigma: null, min: null, max: null };
  const mid = Math.floor(count / 2);
  const median = count % 2 ? numbers[mid] : (numbers[mid - 1] + numbers[mid]) / 2;
  const mean = numbers.reduce((sum, n) => sum + n, 0) / count;
  const variance = numbers.reduce((sum, n) => sum + (n - mean) ** 2, 0) / count;
  const sd = Math.sqrt(variance);
  const deviations = numbers.map((n) => Math.abs(n - median)).sort((a, b) => a - b);
  const mad = deviations.length % 2
    ? deviations[Math.floor(deviations.length / 2)]
    : (deviations[deviations.length / 2 - 1] + deviations[deviations.length / 2]) / 2;
  return {
    count,
    median: round2(median),
    mean: round2(mean),
    sd: round2(sd),
    mad: round2(mad),
    sigma: round2(mad > 0 ? mad * 1.4826 : sd),
    min: numbers[0],
    max: numbers[count - 1],
  };
}

/** Rows for device metrics from the unified Garmin/Health Connect reader. */
function deviceRows(state, metric, today) {
  return healthSeries(state, metric, { todayISO: today, days: 60 });
}

/** Device sleep preferred; self-reported wellness sleep fills missing dates. */
export function sleepDurationRows(state, { todayISO } = /** @type {any} */ ({})) {
  const today = localDayKey(todayISO || todayKey());
  /** @type {Map<string, any>} */
  const byDate = new Map();
  for (const row of healthSeries(state, 'sleepHours', { todayISO: today, days: 60 })) {
    byDate.set(row.date, {
      date: row.date, value: Number(row.value), source: row.source, sourceLabel: row.sourceLabel,
      conflicting: row.conflicting === true,
    });
  }
  const cutoff = addDaysISO(today, -59);
  for (const entry of Array.isArray(state?.wellnessLog) ? state.wellnessLog : []) {
    const date = localDayKey(entry?.date);
    if (!date || date < cutoff || date > today || byDate.has(date)) continue;
    if (!wellnessValuePresent(entry, 'sleep')) continue;
    const value = finite(entry.sleep);
    if (value == null) continue;
    byDate.set(date, { date, value, source: 'self', sourceLabel: 'Wellness check-in', conflicting: false });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Subjective rating rows from check-ins. */
export function subjectiveRows(state, field, { todayISO } = /** @type {any} */ ({})) {
  const today = localDayKey(todayISO || todayKey());
  const rows = [];
  for (const entry of Array.isArray(state?.wellnessLog) ? state.wellnessLog : []) {
    const date = localDayKey(entry?.date);
    if (!date || date > today) continue;
    if (!wellnessValuePresent(entry, field)) continue;
    const value = finite(entry[field]);
    if (value == null) continue;
    rows.push({ date, value, source: 'self', sourceLabel: 'Wellness check-in', conflicting: false });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

export function recoveryMetricRows(state, metric, today) {
  return rowsForMetric(state, metric, today);
}

function rowsForMetric(state, metric, today) {
  if (metric === 'sleepHours') return sleepDurationRows(state, { todayISO: today });
  if (metric === 'hrv' || metric === 'restingHR' || metric === 'stress' || metric === 'bodyBattery') {
    const metricName = metric === 'bodyBattery' ? 'bodyBatteryMin' : metric === 'stress' ? 'stressAvg' : metric;
    return deviceRows(state, metricName, today).map((row) => ({
      date: row.date, value: row.value, source: row.source, sourceLabel: row.sourceLabel,
      conflicting: row.conflicting === true,
    }));
  }
  return subjectiveRows(state, metric, { todayISO: today });
}

/**
 * Compare one metric's latest reading with the athlete's previous 28 days
 * (metric-specific window).
 */
export function buildPersonalBaseline(state, metric, { todayISO } = /** @type {any} */ ({})) {
  const rule = RECOVERY_BASELINE_RULES[metric];
  const today = localDayKey(todayISO || todayKey());
  if (!rule) return null;
  const rows = rowsForMetric(state, metric, today)
    .filter((row) => isDate(row.date) && row.date <= today && finite(row.value) != null)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = rows.length ? rows[rows.length - 1] : null;
  const baseResult = {
    metric,
    label: rule.label,
    unit: rule.unit,
    better: rule.better,
    maxAgeDays: rule.maxAgeDays,
    today,
    current: latest ? { value: latest.value, date: latest.date, source: latest.source, sourceLabel: latest.sourceLabel } : null,
    ageDays: latest ? ageInDays(latest.date, today) : null,
    baseline: { median: null, mean: null, sd: null, mad: null, sigma: null, count: 0, startDate: null, endDate: null },
    delta: null,
    percent: null,
    threshold: null,
    direction: null,
    favourable: null,
    status: 'missing',
    statusLabel: RECOVERY_STATUS_LABELS.missing,
    deviationStatus: 'missing',
    confidence: 'none',
    sustained: false,
    sourceChanged: false,
    sourceSwitches: 0,
    sources: [],
    conflicting: false,
    explanation: 'No readings yet.',
  };
  if (!latest) return baseResult;

  const baselineStart = addDaysISO(latest.date, -rule.baselineDays);
  const baselineEnd = addDaysISO(latest.date, -1);
  const baselineRows = rows.filter((row) => row.date >= baselineStart && row.date <= baselineEnd);
  const stats = robustStats(baselineRows.map((row) => row.value));
  const sourceList = [...new Set(rows.map((row) => row.source || 'unknown'))];
  let sourceSwitches = 0;
  for (let i = 1; i < rows.length; i += 1) if (rows[i].source !== rows[i - 1].source) sourceSwitches += 1;
  const baselineSources = baselineRows.map((row) => row.source || 'unknown');
  const dominantSource = baselineSources.length
    ? Object.entries(baselineSources.reduce((acc, source) => { acc[source] = (acc[source] || 0) + 1; return acc; }, {})).sort((a, b) => b[1] - a[1])[0][0]
    : null;
  const sourceChanged = !!dominantSource && latest.source !== dominantSource;
  const conflicting = latest.conflicting === true;
  const age = ageInDays(latest.date, today);
  const stale = age != null && age > rule.maxAgeDays;
  const delta = stats.count ? latest.value - stats.median : null;
  const percent = stats.count && stats.median ? (delta / Math.abs(stats.median)) * 100 : null;
  const threshold = stats.count
    ? Math.max(
      rule.meaningfulAbs,
      Math.abs(stats.median) * rule.meaningfulPct,
      (stats.sigma || 0) * rule.sigmaMult,
    )
    : null;
  const confidence = stats.count >= 20 ? 'high' : stats.count >= 10 ? 'moderate' : stats.count >= rule.minSamples ? 'low' : 'none';
  const direction = delta == null ? null : delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const beyond = delta != null && threshold != null && Math.abs(delta) > threshold;
  const sustainedWindowStart = addDaysISO(latest.date, -rule.sustainedWindowDays + 1);
  const recent = rows.filter((row) => row.date >= sustainedWindowStart);
  let sameDirectionCount = 0;
  if (beyond && rule.better) {
    for (const row of recent) {
      const rowDelta = finite(row.value) - stats.median;
      if (rowDelta != null && Math.abs(rowDelta) > threshold && Math.sign(rowDelta) === Math.sign(delta)) sameDirectionCount += 1;
    }
  }
  const sustained = beyond && sameDirectionCount >= 2;
  let deviationStatus = 'normal';
  if (stats.count < rule.minSamples) deviationStatus = 'insufficient';
  else if (beyond) deviationStatus = sustained ? 'sustained' : 'meaningful';
  else deviationStatus = 'normal';
  const favourable = beyond && rule.better
    ? (rule.better === 'higher' ? delta > 0 : delta < 0)
    : null;

  let status = deviationStatus;
  if (stale) status = 'stale';
  else if (stats.count < rule.minSamples) status = 'insufficient';
  else if (conflicting) status = 'conflicting';

  const format = (value) => {
    if (value == null || !Number.isFinite(Number(value))) return '—';
    const n = Number(value);
    if (rule.unit === 'h') return `${n.toFixed(1)} h`;
    if (rule.unit === 'ms') return `${Math.round(n)} ms`;
    if (rule.unit === 'bpm') return `${Math.round(n)} bpm`;
    if (rule.unit === '/5') return `${round1(n)} / 5`;
    return `${Math.round(n * 10) / 10}`;
  };
  let explanation;
  if (status === 'stale') explanation = `Latest reading is ${age} day${age === 1 ? '' : 's'} old (${latest.date}).`;
  else if (status === 'insufficient') explanation = `${stats.count} previous reading${stats.count === 1 ? '' : 's'} — keep logging to build a personal baseline.`;
  else if (status === 'conflicting') explanation = `Providers disagree for ${latest.date}; ${latest.sourceLabel} is the preferred reading and the values were not averaged.`;
  else if (status === 'normal') explanation = `Current ${format(latest.value)} is within your usual range around ${format(stats.median)} (${stats.count} readings).`;
  else {
    const pct = percent == null ? '' : ` (${percent > 0 ? '+' : ''}${round1(percent)}%)`;
    explanation = `${format(latest.value)} vs your usual ${format(stats.median)}${pct}${sustained ? `, sustained across ${sameDirectionCount} recent readings` : ''}.`;
  }
  return {
    ...baseResult,
    current: {
      value: latest.value, date: latest.date, source: latest.source, sourceLabel: latest.sourceLabel,
      ageDays: age, stale,
    },
    baseline: {
      ...stats,
      startDate: baselineStart,
      endDate: baselineEnd,
    },
    delta: delta == null ? null : round2(delta),
    percent: percent == null ? null : Math.round(percent),
    threshold: threshold == null ? null : round2(threshold),
    direction,
    favourable,
    status,
    statusLabel: RECOVERY_STATUS_LABELS[status] || status,
    deviationStatus,
    deviationLabel: RECOVERY_STATUS_LABELS[deviationStatus] || deviationStatus,
    confidence,
    sustained,
    sustainedCount: sameDirectionCount,
    sourceChanged,
    sourceSwitches,
    sources: sourceList,
    conflicting,
    explanation,
  };
}

/** Sleep regularity from duration variability over the latest 14 days. */
export function buildSleepConsistency(state, { todayISO } = /** @type {any} */ ({})) {
  const today = localDayKey(todayISO || todayKey());
  const rows = sleepDurationRows(state, { todayISO: today });
  const cutoff = addDaysISO(today, -13);
  const recent = rows.filter((row) => row.date >= cutoff && row.date <= today);
  if (!recent.length) {
    return { available: false, status: 'missing', label: 'Sleep consistency', count: 0, mean: null, sd: null, cv: null, explanation: 'Log sleep to see your night-to-night consistency.' };
  }
  const stats = robustStats(recent.map((row) => row.value));
  if (stats.count < 4) {
    return {
      available: false, status: 'insufficient', label: 'Sleep consistency', count: stats.count,
      mean: stats.mean, sd: stats.sd, cv: null,
      explanation: `${stats.count} night${stats.count === 1 ? '' : 's'} in the last 14 days — four or more are needed to read consistency.`,
    };
  }
  const sd = stats.sd || 0;
  const cv = stats.mean ? sd / stats.mean : null;
  const status = sd <= 0.5 ? 'consistent' : sd <= 1.0 ? 'variable' : 'irregular';
  const label = status === 'consistent' ? 'Consistent sleep' : status === 'variable' ? 'Some night-to-night variation' : 'Irregular sleep timing/duration';
  return {
    available: true,
    status,
    label: 'Sleep consistency',
    count: stats.count,
    mean: stats.mean,
    sd: round2(sd),
    cv: cv == null ? null : Math.round(cv * 100),
    explanation: `${label} — nightly average ${stats.mean?.toFixed(1)} h, typical night-to-night spread ±${sd.toFixed(1)} h across ${stats.count} nights.`,
  };
}

function contributorFor(baseline) {
  if (!baseline || !['meaningful', 'sustained', 'conflicting'].includes(baseline.status) && baseline.status !== 'normal') return null;
  if (baseline.status === 'normal') return null;
  if (baseline.status === 'conflicting') {
    return {
      metric: baseline.metric, label: baseline.label, tone: 'caution', state: 'conflicting',
      text: baseline.explanation,
    };
  }
  if (!baseline.current || baseline.delta == null) return null;
  return {
    metric: baseline.metric,
    label: baseline.label,
    tone: baseline.favourable ? 'positive' : 'limiting',
    state: baseline.sustained ? 'sustained' : 'meaningful',
    text: baseline.explanation,
  };
}

function buildImplications({ baselines, sleepConsistency, load, todayWellness }) {
  const implications = [];
  const get = (id) => baselines[id] || null;
  const hrv = get('hrv');
  const rhr = get('restingHR');
  const sleep = get('sleepHours');
  const soreness = get('soreness');
  const perceived = get('perceivedRecovery');
  const adversePhysiology = [hrv, rhr].filter((b) => b && ['meaningful', 'sustained'].includes(b.status) && b.favourable === false);
  const adverseSustained = adversePhysiology.filter((b) => b.status === 'sustained').length
    + (sleep && sleep.status === 'sustained' && sleep.favourable === false ? 1 : 0);
  const sleepShort = sleep && ['meaningful', 'sustained'].includes(sleep.status) && sleep.favourable === false;
  const sorenessHigh = soreness && ['meaningful', 'sustained'].includes(soreness.status) && soreness.favourable === false;
  const poorPerceived = perceived && ['meaningful', 'sustained'].includes(perceived.status) && perceived.favourable === false;
  const loadHigh = load && load.sufficient === true && Number(load.ratio) > 1.3;
  const loadMissing = !load || load.sufficient !== true;
  const limitingSignals = Object.values(baselines)
    .filter((b) => b && ['meaningful', 'sustained'].includes(b.status) && b.favourable === false).length;

  if (sorenessHigh && (todayWellness?.soreness >= 4 || soreness.status === 'sustained')) {
    implications.push('Soreness is notably above your usual range. Keeping today at planned volume or reducing accessory sets may be sensible; avoid chasing a personal record.');
  }
  if (poorPerceived) {
    implications.push('You rated perceived recovery below your usual range. A lighter session or staying at the lower end of the prescribed rep range is a reasonable option.');
  }
  if (adverseSustained >= 1 || (adversePhysiology.length >= 2 && !loadMissing)) {
    implications.push('Several recovery signals are below your usual range over more than one day. Consider maintaining planned loads, using the lower end of rep ranges, or adding an easy day — the choice stays yours.');
  } else if (sleepShort && !adversePhysiology.some((b) => b.status === 'sustained')) {
    implications.push('A shorter night is not a reason to cancel training by itself. Keep the planned session, stay away from an all-out effort, and reassess during the warm-up.');
  } else if (loadHigh && adversePhysiology.length) {
    implications.push('Recent training load has risen while a recovery signal is below your usual range. Keep the session optional to adjust rather than adding extra volume.');
  } else if (limitingSignals > 0) {
    implications.push('Some recovery signals are outside your usual range today. Keep the planned session optional to adjust and reassess during the warm-up — no single reading decides your training.');
  } else if (hrv && hrv.favourable === true && ('meaningful' === hrv.status || hrv.status === 'sustained') && (!sleep || sleep.favourable !== false)) {
    implications.push('Recovery signals are within or above your usual range. Proceeding with the planned session is a reasonable default — no automatic adjustment is needed.');
  } else if (sleepConsistency?.available && sleepConsistency.status === 'irregular') {
    implications.push('Sleep duration has varied noticeably night to night. A more regular sleep/wake window may help your baseline become easier to read.');
  } else {
    const hasWearable = ['hrv', 'restingHR', 'sleepHours'].some((id) => get(id)?.current);
    implications.push(hasWearable
      ? 'No meaningful recovery deviation is flagged today. Train as planned and keep logging; this is context, not a prediction.'
      : 'No wearable recovery data yet. Your check-ins and logged training still provide context; one poor night alone does not cancel training.');
  }
  if (loadMissing) implications.push('Training-load context is still building. Readiness excludes load ratios until there is enough dated history.');
  return implications;
}

/**
 * Build the complete supporting-evidence model for Recovery and Training
 * Intelligence. Does not change the readiness score.
 *
 * @param {any} state
 * @param {{ todayISO?: string, load?: any }} [options]
 */
export function buildRecoveryEvidence(state, options = {}) {
  const today = localDayKey(options.todayISO || todayKey());
  /** @type {Record<string, any>} */
  const baselines = {};
  for (const metric of Object.keys(RECOVERY_BASELINE_RULES)) {
    baselines[metric] = buildPersonalBaseline(state, metric, { todayISO: today });
  }
  const sleepConsistency = buildSleepConsistency(state, { todayISO: today });
  const todayWellness = (Array.isArray(state?.wellnessLog) ? state.wellnessLog : [])
    .find((entry) => entry?.date === today) || null;

  let load = options.load || null;
  if (!load) {
    const lm = state?.loadMetrics || {};
    const atl = finite(lm.atl) || 0;
    const ctl = finite(lm.ctl) || 0;
    load = {
      sufficient: false, atl, ctl, ratio: ctl > 0 ? round2(atl / ctl) : null, available: atl > 0 || ctl > 0,
    };
  }

  const contributors = Object.values(baselines).map(contributorFor).filter(Boolean);
  const positives = contributors.filter((item) => item.tone === 'positive');
  const limiting = contributors.filter((item) => item.tone === 'limiting');
  const cautions = contributors.filter((item) => item.tone === 'caution');
  const gaps = Object.values(baselines)
    .filter((b) => ['missing', 'insufficient', 'stale'].includes(b.status))
    .map((b) => ({
      metric: b.metric, label: b.label, status: b.status, statusLabel: b.statusLabel,
      explanation: b.explanation, days: b.baseline?.count || 0,
    }));
  const usableMetrics = Object.values(baselines)
    .filter((b) => b.current && !['missing', 'stale', 'insufficient', 'conflicting'].includes(b.status));
  const strongBaselines = usableMetrics.filter((b) => ['moderate', 'high'].includes(b.confidence)).length;
  let confidence = 'none';
  if (usableMetrics.length >= 4 && strongBaselines >= 2) confidence = 'high';
  else if (usableMetrics.length >= 2) confidence = 'moderate';
  else if (usableMetrics.length >= 1) confidence = 'low';
  // Device freshness is about real wearable readings only. Self-reported sleep
  // may fill a missing date in the sleep baseline, but it must never make a
  // stale wearable look current or be labelled as a device reading.
  const DEVICE_METRICS = ['hrv', 'restingHR', 'sleepHours'];
  const deviceReadings = DEVICE_METRICS.map((metric) => {
    const rows = healthSeries(state, metric, { todayISO: today, days: 60 })
      .filter((row) => isDate(row.date) && row.date <= today && finite(row.value) != null)
      .sort((a, b) => a.date.localeCompare(b.date));
    const latest = rows.length ? rows[rows.length - 1] : null;
    return {
      metric, date: latest?.date || null,
      ageDays: latest ? ageInDays(latest.date, today) : null,
      maxAgeDays: RECOVERY_BASELINE_RULES[metric]?.maxAgeDays ?? 2,
    };
  });
  const deviceWithReading = deviceReadings.filter((entry) => entry.date);
  const deviceMissing = deviceWithReading.length === 0;
  const deviceCurrent = deviceWithReading.some((entry) => entry.ageDays != null && entry.ageDays <= entry.maxAgeDays);
  const latestDeviceDate = deviceWithReading.map((entry) => entry.date).filter(isDate).sort().slice(-1)[0] || null;
  const freshnessStatus = deviceMissing ? 'missing' : deviceCurrent ? 'current' : 'stale';
  const deviceBaselines = DEVICE_METRICS.map((id) => baselines[id]).filter(Boolean);

  const implications = buildImplications({ baselines, sleepConsistency, load, todayWellness });
  const whatChanged = [...contributors].map((item) => ({
    metric: item.metric, label: item.label, tone: item.tone, state: item.state, text: item.text,
  }));

  return {
    todayISO: today,
    baselines,
    sleepConsistency,
    load,
    contributors: { positive: positives, limiting, caution: cautions, all: contributors },
    dataGaps: gaps,
    whatChanged,
    implications,
    confidence,
    usableSignals: usableMetrics.length,
    freshness: {
      status: freshnessStatus,
      latestDate: latestDeviceDate,
      deviceAvailable: !deviceMissing,
      subjectiveToday: !!todayWellness,
    },
    note: 'Personal baseline comparisons use your own recent readings with robust statistics. Consumer wearable values are estimates and associations are not medical diagnoses or injury predictions.',
  };
}

/** Compact per-metric status row for Training Intelligence consumers. */
export function recoveryStatusSummary(evidence) {
  return Object.values(evidence?.baselines || {}).map((b) => ({
    metric: b.metric,
    status: b.status,
    deviationStatus: b.deviationStatus,
    favourable: b.favourable,
    value: b.current?.value ?? null,
    baseline: b.baseline?.median ?? null,
    unit: b.unit,
    sustained: b.sustained === true,
    confidence: b.confidence,
  }));
}
