// @ts-check
// =============================================================================
// RECOVERY OVERVIEW MODEL — human-readable brief for Home, Train and Recovery
//
// Pure adapters over the ONE readiness owner (`buildReadinessSnapshot`) and
// Milestone D's supporting evidence (`recovery-baseline.js`). No second score,
// no DOM, no persistence. Keeps technical evidence available for drilldowns
// while giving the primary screens short, plain-language summaries.
//
// Calculated baseline windows (28-day robust median/MAD) are deliberately
// separate from the 14-day display trend.
// =============================================================================
import { addDaysISO, localDayKey, todayKey } from '../dates.js';
import { healthSeries, latestHealthReading } from '../health/health-sources.js';
import { recoveryMetricRows } from './recovery-baseline.js';
import { buildReadinessTrend } from './readiness.js';

const DAY_MS = 86400000;
const SUBJECTIVE_METRICS = new Set(['soreness', 'mood', 'energy', 'motivation', 'perceivedRecovery']);

/**
 * The single five-band readiness scale. Every label, threshold and graphical
 * indicator reads this table so a score can never sit in "Balanced" while the
 * status calls it Low. Boundaries match readinessStatus() in readiness-scoring.
 */
export const READINESS_BANDS = Object.freeze([
  Object.freeze({ key: 'rest', label: 'Needs rest', from: 0, to: 39, statuses: ['Rest Advised'] }),
  Object.freeze({ key: 'low', label: 'Low', from: 40, to: 54, statuses: ['Low'] }),
  Object.freeze({ key: 'moderate', label: 'Moderate', from: 55, to: 69, statuses: ['Moderate'] }),
  Object.freeze({ key: 'ready', label: 'Ready', from: 70, to: 84, statuses: ['Ready', 'Developing read'] }),
  Object.freeze({ key: 'peak', label: 'Peak', from: 85, to: 100, statuses: ['Peak'] }),
]);

/** Pick the band for a numeric readiness score. @param {unknown} score */
export function readinessBand(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return null;
  return READINESS_BANDS.find((band) => n >= band.from && n <= band.to) || READINESS_BANDS[READINESS_BANDS.length - 1];
}

/** Segment widths for the 0–100 scale (derived, so they always sum to 100). */
export function readinessBandLayout() {
  return READINESS_BANDS.map((band) => ({
    ...band,
    widthPct: ((band.to - band.from + 1) / 101) * 100,
  }));
}

function finite(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Human day label from a local ISO date key; never returns a raw ISO key. */
export function humanDay(iso, { weekday = false, year = false } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  const date = new Date(`${iso}T12:00:00Z`);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleDateString('en-AU', {
    ...(weekday ? { weekday: 'short' } : {}),
    day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC',
  });
}

export function humanLongDay(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  const date = new Date(`${iso}T12:00:00Z`);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function relativeDayLabel(iso, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) return '';
  const diff = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${iso}T12:00:00Z`)) / DAY_MS);
  if (!Number.isFinite(diff)) return humanDay(iso);
  if (diff <= 0) return 'today';
  if (diff === 1) return 'yesterday';
  if (diff < 7) return `${diff} days ago`;
  return humanDay(iso);
}

export function formatMetricValue(metric, value) {
  const n = finite(value);
  if (n == null) return '—';
  if (metric === 'sleepHours') return `${n.toFixed(1)} h`;
  if (metric === 'hrv') return `${Math.round(n)} ms`;
  if (metric === 'restingHR') return `${Math.round(n)} bpm`;
  if (metric === 'stress') return String(Math.round(n));
  if (metric === 'bodyBattery') return String(Math.round(n));
  if (metric === 'steps') return Math.round(n).toLocaleString('en-AU');
  if (SUBJECTIVE_METRICS.has(metric)) return `${Math.round(n * 10) / 10} / 5`;
  return String(Math.round(n * 10) / 10);
}

/** Short human status for one personal-baseline row. No ordinal percentages. */
export function humanBaselineState(baseline, today) {
  if (!baseline) return '';
  const status = baseline.status;
  if (status === 'missing') return 'No recent reading';
  if (status === 'stale') return `Last reading ${relativeDayLabel(baseline.current?.date, today) || 'is older'}`;
  if (status === 'insufficient') return 'Still learning your usual range';
  if (status === 'conflicting') return 'Garmin and Health Connect disagree';
  if (status === 'normal') return 'Within your usual range';
  if (status === 'stale' || !baseline.current) return 'No recent reading';
  const days = baseline.sustained && Number(baseline.sustainedCount) >= 2
    ? ` for ${Math.round(Number(baseline.sustainedCount))} days` : '';
  const favourable = baseline.favourable === true;
  const metric = baseline.metric;
  if (SUBJECTIVE_METRICS.has(metric)) {
    if (metric === 'soreness') return `${favourable ? 'Less sore than usual' : 'More sore than usual'}${days}`;
    if (metric === 'mood') return `${favourable ? 'Better mood than usual' : 'Lower mood than usual'}${days}`;
    if (metric === 'energy') return `${favourable ? 'More energy than usual' : 'Lower energy than usual'}${days}`;
    if (metric === 'motivation') return `${favourable ? 'More motivated than usual' : 'Less motivated than usual'}${days}`;
    if (metric === 'perceivedRecovery') return `${favourable ? 'More recovered than usual' : 'Less recovered than usual'}${days}`;
    return favourable ? 'Better than usual' : 'Below usual';
  }
  if (metric === 'sleepHours') return `${favourable ? 'More sleep than usual' : 'Less sleep than usual'}${days}`;
  if (metric === 'hrv') return `${favourable ? 'Above usual' : 'Below usual'}${days}`;
  if (metric === 'restingHR') return `${favourable ? 'Below usual' : 'Above usual'}${days}`;
  if (metric === 'stress') return `${favourable ? 'Lower than usual' : 'Higher than usual'}${days}`;
  if (metric === 'bodyBattery') return `${favourable ? 'Higher than usual' : 'Lower than usual'}${days}`;
  return favourable ? 'Favourable change' : 'Outside usual';
}

function toneForBaseline(baseline) {
  if (!baseline) return 'neutral';
  if (baseline.status === 'conflicting' || baseline.status === 'stale' || baseline.status === 'insufficient') return 'caution';
  if (['meaningful', 'sustained'].includes(baseline.status)) return baseline.favourable === true ? 'positive' : 'notable';
  return 'neutral';
}

function humanChangeLine(baseline, today) {
  if (!baseline) return '';
  const value = formatMetricValue(baseline.metric, baseline.current?.value);
  const state = humanBaselineState(baseline, today);
  return value === '—' ? state : `${value} · ${state}`;
}

/** Practical one-sentence guidance; no medical claims and no single-reading alarmism. */
export function practicalSentence(evidence) {
  if (!evidence || !evidence.baselines) return 'Check in when you’re ready to see your recovery context here.';
  const b = evidence.baselines;
  const limiting = Object.values(b).filter((row) => row && ['meaningful', 'sustained'].includes(row.status) && row.favourable === false);
  const caution = Object.values(b).filter((row) => row && row.status === 'conflicting');
  const positive = Object.values(b).filter((row) => row && ['meaningful', 'sustained'].includes(row.status) && row.favourable === true);
  const anyCurrent = Object.values(b).some((row) => row && row.current && !['missing', 'stale'].includes(row.status));
  if (!anyCurrent) return 'No recent recovery readings yet — check in when you’re ready, or train to how you feel.';
  if (limiting.length) {
    const sore = limiting.find((row) => row.metric === 'soreness');
    const poor = limiting.find((row) => row.metric === 'perceivedRecovery');
    if (sore && (Number(sore.current?.value) >= 4 || sore.status === 'sustained')) {
      return 'Keep today’s session controlled — keep planned volume or trim the accessory sets if needed, and leave a couple of reps in reserve while you’re below usual.';
    }
    if (poor) return 'Keep today’s plan flexible — stay toward the lower end of the rep range and see how the warm-up feels.';
    return 'Start the planned session and reassess during the warm-up — adjust if you still feel below your usual range.';
  }
  if (caution.length) return 'Your recovery sources disagree on one reading — check the source before changing today’s plan; for now keep the session as planned.';
  if (positive.length) return 'You’re ready for today’s plan — train as planned and keep effort honest.';
  return 'You’re in your usual range today — train as planned and adjust if anything feels off.';
}

function observationForMetric(metric, baseline, today) {
  if (!baseline) return '';
  if (baseline.current == null) return '';
  if (SUBJECTIVE_METRICS.has(metric)) {
    const value = finite(baseline.current.value);
    return value == null ? '' : `${Math.round(value * 10) / 10} / 5`;
  }
  return formatMetricValue(metric, baseline.current.value);
}

/** Last up-to-14 values for a compact sparkline (oldest → newest). */
export function metricSparkPoints(state, metric, { todayISO, days = 14, rangeDays = 28 } = /** @type {any} */ ({})) {
  const today = localDayKey(todayISO || todayKey());
  const start = addDaysISO(today, -(Number(days) - 1));
  let rows = [];
  if (metric === 'steps' || metric === 'distanceKm') {
    rows = healthSeries(state, metric, { todayISO: today, days: Number(rangeDays) })
      .map((row) => ({ date: row.date, value: Number(row.value) }))
      .filter((row) => row.date >= start && row.date <= today && finite(row.value) != null);
  } else {
    rows = recoveryMetricRows(state, metric, today)
      .map((row) => ({ date: row.date, value: Number(row.value) }))
      .filter((row) => row.date >= start && row.date <= today && finite(row.value) != null);
  }
  return rows.slice(-Number(days)).map((row) => row.value);
}

function buildSparkPath(values, width = 60, height = 20) {
  if (!Array.isArray(values) || values.length < 2) return '';
  const nums = values.map(Number).filter(Number.isFinite);
  if (nums.length < 2) return '';
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = (max - min) || 1;
  return nums.map((value, index) => {
    const x = 1 + (index / (nums.length - 1)) * (width - 2);
    const y = height - 2 - ((value - min) / span) * (height - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

function buildMetricRows(state, evidence, today) {
  const b = evidence?.baselines || {};
  const consistency = evidence?.sleepConsistency || null;
  const rows = [];
  const addBaseline = (id, config) => {
    const baseline = b[id] || null;
    if (!baseline) return;
    if (config.onlyWhenCurrent && !baseline.current) return;
    const points = metricSparkPoints(state, id, { todayISO: today, days: 14 });
    const status = String(baseline.status || '');
    const exceptional = ['meaningful', 'sustained', 'conflicting'].includes(status);
    rows.push({
      id,
      entity: config.entity || null,
      priority: config.priority === true,
      label: config.label || baseline.label,
      valueText: observationForMetric(id, baseline, today),
      stateText: humanBaselineState(baseline, today),
      status,
      exception: exceptional,
      tone: toneForBaseline(baseline),
      spark: buildSparkPath(points),
      sparkPoints: points,
      sourceLabel: baseline.current?.sourceLabel || '',
      sourceId: baseline.current?.source || '',
      updatedText: baseline.current?.date ? `Last reading ${relativeDayLabel(baseline.current.date, today)}` : '',
      detailId: config.entity,
      secondary: config.secondary === true,
    });
  };
  // Four routine rows own the overview. Meaningful exceptions elsewhere
  // surface dynamically; every other metric remains one tap away under
  // "All recovery metrics" (never a nine-row wall plus a second More toggle).
  addBaseline('hrv', { entity: 'recovery.hrv', label: 'HRV', priority: true });
  addBaseline('restingHR', { entity: 'recovery.resting-hr', label: 'Resting heart rate', priority: true });
  addBaseline('sleepHours', { entity: 'recovery.sleep', label: 'Sleep', priority: true });
  if (consistency && (consistency.available || consistency.status === 'insufficient')) {
    rows.push({
      id: 'sleepConsistency',
      entity: null,
      priority: false,
      label: 'Sleep consistency',
      valueText: consistency.available
        ? `${consistency.mean?.toFixed(1)} h ± ${Number(consistency.sd || 0).toFixed(1)} h`
        : `${consistency.count || 0} nights so far`,
      stateText: consistency.available
        ? (consistency.status === 'consistent' ? 'Consistent night to night'
          : consistency.status === 'variable' ? 'Some night-to-night variation' : 'Irregular night to night')
        : 'Still learning your usual range',
      status: consistency.available ? consistency.status : 'insufficient',
      exception: consistency.available && consistency.status === 'irregular',
      tone: consistency.available && consistency.status === 'irregular' ? 'caution' : 'neutral',
      spark: '', sparkPoints: [], sourceLabel: 'Wellness check-in', sourceId: 'self',
      updatedText: '', detailId: null, secondary: false,
    });
  }
  addBaseline('perceivedRecovery', { label: 'Recovery feel', priority: true, onlyWhenCurrent: true });
  addBaseline('soreness', { entity: 'recovery.soreness', label: 'Soreness', onlyWhenCurrent: true });
  addBaseline('energy', { label: 'Energy', onlyWhenCurrent: true });
  addBaseline('stress', { label: 'Stress', onlyWhenCurrent: true });
  addBaseline('bodyBattery', { label: 'Body Battery low', onlyWhenCurrent: true });
  addBaseline('mood', { entity: 'recovery.mood', label: 'Mood', secondary: true, onlyWhenCurrent: true });
  const steps = latestHealthReading(state, 'steps', { todayISO: today, days: 14, maxAgeDays: 2 });
  if (steps.value != null) {
    const points = metricSparkPoints(state, 'steps', { todayISO: today, days: 14 });
    rows.push({
      id: 'steps',
      entity: 'recovery.steps',
      priority: false,
      label: 'Steps',
      valueText: Math.round(Number(steps.value)).toLocaleString('en-AU'),
      stateText: steps.stale ? `Last reading ${relativeDayLabel(steps.date, today)}` : 'Latest reading',
      status: steps.stale ? 'stale' : 'normal',
      exception: false,
      tone: steps.stale ? 'caution' : 'neutral',
      spark: buildSparkPath(points), sparkPoints: points,
      sourceLabel: steps.sourceLabel || '', sourceId: steps.source || '',
      updatedText: steps.date ? `Last reading ${relativeDayLabel(steps.date, today)}` : '',
      detailId: 'recovery.steps', secondary: true,
    });
  }
  return rows;
}


/** Map technical readiness evidence labels to plain nouns for compact copy. */
export function humanEvidenceLabel(label) {
  const map = {
    'HRV vs baseline': 'HRV',
    'Latest sleep': 'Latest sleep',
    'Resting HR vs baseline': 'Resting heart rate',
    'Training load balance': 'Training load',
    'Wellness check-in': 'Check-in',
  };
  return map[String(label || '')] || String(label || '');
}

/**
 * ONE daily recovery decision shared by Home, Train, Recovery and the later
 * optional session adjustment. It never changes the workout plan by itself.
 * @param {any} input
 */
export function buildRecoveryDecision(input = {}) {
  const {
    baselineBuilding = false, stale = false, hasNonLoadSignal = false, limited = false,
    evidence = null, today = '', latestDate = null,
  } = input;
  if (baselineBuilding) {
    return {
      kind: 'baseline', tone: 'neutral',
      sentence: 'Keep logging workouts and check-ins; readiness starts once there is enough history.',
    };
  }
  if (stale) {
    const from = relativeDayLabel(latestDate, today) || 'earlier';
    return {
      kind: 'refresh', tone: 'caution',
      sentence: `Your last recovery readings are from ${from}. Sync or log a check-in for today’s read.`,
    };
  }
  if (!hasNonLoadSignal) {
    return {
      kind: 'connect', tone: 'neutral',
      sentence: 'Connect a service or log a check-in to see your recovery context for today.',
    };
  }
  if (limited) {
    const labels = Array.isArray(input.evidenceLabels) ? input.evidenceLabels : [];
    const only = labels.length === 1 ? labels[0] : '';
    return {
      kind: 'limited', tone: 'neutral',
      sentence: `${only ? `Based on ${only} only` : 'Only one recovery signal is available'} — add a check-in or another reading for a fuller picture.`,
    };
  }
  const baselines = evidence?.baselines || {};
  const rows = Object.values(baselines).filter(Boolean);
  const caution = rows.filter((row) => row.status === 'conflicting');
  const limiting = rows.filter((row) => ['meaningful', 'sustained'].includes(row.status) && row.favourable === false);
  const positive = rows.filter((row) => ['meaningful', 'sustained'].includes(row.status) && row.favourable === true);
  const sentence = practicalSentence(evidence);
  if (caution.length) return { kind: 'verify', tone: 'caution', sentence };
  if (limiting.length) return { kind: 'ease', tone: 'notable', sentence };
  if (positive.length) return { kind: 'maintain', tone: 'positive', sentence };
  return { kind: 'maintain', tone: 'neutral', sentence };
}

/** Build the plain-language summary shared by Home, Train and Recovery. */
export function buildRecoveryBrief(snapshot, state, { todayISO, trendDays = 14 } = /** @type {any} */ ({})) {
  const today = localDayKey(todayISO || snapshot?.todayISO || todayKey());
  const ready = snapshot?.ready || {};
  const evidence = ready.recoveryEvidence || snapshot?.recoveryEvidence || null;
  const baselines = evidence?.baselines || {};
  const evidenceList = Array.isArray(ready.evidence) ? ready.evidence : [];
  const hasBiometric = evidenceList.some((item) => ['hrv', 'sleep', 'restingHr'].includes(item?.key));
  const hasWellness = evidenceList.some((item) => item?.key === 'wellness');
  const hasNonLoadSignal = hasBiometric || hasWellness;
  const baselineBuilding = ready.baselineBuilding === true || (!ready.hasData && ready.baseline?.sufficient !== true);
  const score = finite(ready.score);
  const confidence = ready.confidence || 'none';
  const limited = !baselineBuilding && (confidence === 'low' || Number(ready.inputCount || 0) <= 1);
  const supported = score != null && !baselineBuilding && !limited;
  const freshness = evidence?.freshness || {};
  const latestDate = freshness.latestDate || null;
  const updatedText = latestDate
    ? (latestDate === today ? 'Updated today' : `Updated ${relativeDayLabel(latestDate, today)}`)
    : 'No wearable readings yet';
  const changePriority = { hrv: 0, restingHR: 1, sleepHours: 2, soreness: 3, perceivedRecovery: 4, energy: 5, mood: 6, stress: 7, bodyBattery: 8, motivation: 9 };
  const latestChangeCandidates = Object.values(baselines)
    .filter((row) => row && row.current && ['sustained', 'meaningful', 'conflicting'].includes(row.status))
    .sort((a, b) => {
      const statusRank = (r) => (r.status === 'conflicting' ? 2 : r.status === 'sustained' ? 0 : 1);
      const aKey = a.metric === 'sleepHours' ? (a.favourable === false ? 2 : 6) : (changePriority[a.metric] ?? 20);
      const bKey = b.metric === 'sleepHours' ? (b.favourable === false ? 2 : 6) : (changePriority[b.metric] ?? 20);
      return aKey - bKey || statusRank(a) - statusRank(b);
    });
  const changes = latestChangeCandidates.slice(0, 3).map((row) => ({
    metric: row.metric, label: row.label, tone: toneForBaseline(row),
    line: humanChangeLine(row, today),
  }));
  const rows = buildMetricRows(state, evidence, today);
  const trend = buildReadinessTrend(state, snapshot, { todayISO: today, days: trendDays });
  const limitingChanges = changes.filter((change) => change.tone === 'notable');
  const cautionChanges = changes.filter((change) => change.tone === 'caution');
  const positiveChanges = changes.filter((change) => change.tone === 'positive');
  const summaryLine = cautionChanges.length
    ? 'Garmin and Health Connect disagree on one reading.'
    : limitingChanges.length
      ? `${limitingChanges.map((change, index) => { const label = humanEvidenceLabel(change.label); return index === 0 ? label : `${label[0].toLowerCase()}${label.slice(1)}`; }).slice(0, 2).join(' and ')} ${limitingChanges.length > 1 ? 'are' : 'is'} outside your usual range.`
      : positiveChanges.length
        ? 'Your recovery signals are within or above your usual range.'
        : 'Your recovery signals are within your usual range today.';
  const baselineValues = Object.values(baselines).filter(Boolean);
  const hasAnyReading = hasNonLoadSignal || baselineValues.some((row) => row && row.current);
  // Old wearable/check-in readings can still populate usual-range rows while
  // producing no current readiness signal. Name that state as out of date
  // rather than claiming there are no readings at all.
  const staleOnly = hasAnyReading && !hasNonLoadSignal && !baselineBuilding;
  const dataAvailability = {
    hasBiometric, hasWellness, hasNonLoadSignal,
    stale: staleOnly,
    hasAny: hasAnyReading,
  };
  const evidenceLabels = evidenceList
    .filter((item) => item && item.key && item.key !== 'load')
    .map((item) => humanEvidenceLabel(item.label || item.key))
    .filter(Boolean);
  const decision = buildRecoveryDecision({
    baselineBuilding, stale: staleOnly, hasNonLoadSignal, limited,
    evidence, today, latestDate, evidenceLabels,
  });
  return {
    todayISO: today,
    baselineBuilding,
    supported,
    limited,
    hasScore: score != null,
    score: supported ? score : null,
    rawScore: score,
    status: baselineBuilding ? (ready.status || 'Building your baseline')
      : staleOnly ? 'Not up to date'
        : limited ? 'Limited signal'
          : (ready.status || ''),
    tone: limited || baselineBuilding ? 'neutral' : (ready.tone || 'neutral'),
    confidence,
    evidence: evidenceList,
    limiting: ready.limiting || null,
    updatedText,
    latestDate,
    sentence: decision.sentence,
    decision,
    summaryLine,
    changes,
    rows,
    trend,
    dataAvailability,
    baselineSufficient: ready.baseline?.sufficient === true,
    loadMissing: evidence?.load?.sufficient !== true,
  };
}

/** Trend point summary for the metric detail view (unit-aware, no conversion). */
export function buildMetricTrendSummary(rows, metric) {
  const points = (Array.isArray(rows) ? rows : [])
    .map((row) => ({ date: row.date, value: Number(row.value) }))
    .filter((row) => row.date && Number.isFinite(row.value))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!points.length) return { points: [], current: null, average: null, low: null, high: null, change: null };
  const values = points.map((p) => p.value);
  const average = values.reduce((sum, n) => sum + n, 0) / values.length;
  const first = points[0];
  const current = points[points.length - 1];
  return {
    points,
    current,
    average: Math.round(average * 10) / 10,
    low: Math.min(...values),
    high: Math.max(...values),
    change: points.length >= 2 ? Math.round((current.value - first.value) * 10) / 10 : null,
    first,
  };
}
