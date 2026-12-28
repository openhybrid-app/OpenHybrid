// @ts-check
// =============================================================================
// READINESS SNAPSHOT (js/analytics/readiness.js)
//
// The ONE readiness calculation. Home's Today card, the Progress Readiness band
// and the Recovery screen all read this module, so the three surfaces cannot
// disagree about the same athlete on the same day.
//
// The inputs are exactly the signals the scoring model already understands:
// today's wellness check-in, the latest sleep/HRV/resting-HR readings, and the
// persisted EWMA load metrics. Freshness is part of the reading: sleep/HRV/
// resting HR older than two days are EXCLUDED rather than silently reused, and
// every component carries its evidence so a view can name what is limiting.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { addDaysISO, localDayKey, todayKey } from '../dates.js';
import { computeReadiness, readinessColor } from './scoring/readiness-scoring.js';
import { buildLoadBaselineEvidence, BUILDING_BASELINE_MESSAGE, dailyTrainingLoadTimeline, loadBaselineEvidenceFromDates } from '../metrics/training-load.js';
import { healthSeries, latestHealthReading } from '../health/health-sources.js';
import { buildRecoveryEvidence } from './recovery-baseline.js';
import { λ_ATL, λ_CTL } from '../brain/load_models.js';

/**
 * HRV status from the Health Connect log: latest vs a 30-day mean.
 * Moved here from the Home dashboard model so every readiness reader shares it.
 * @param {Array<{date?:string,value?:number,source?:string,sourceLabel?:string}>} rows
 */
export function hrvStatusFromRows(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return null;
  const sorted = [...rows].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const latestRow = sorted[sorted.length - 1];
  const latest = Number(latestRow.value);
  if (!Number.isFinite(latest) || latest <= 0) return null;
  const window = sorted.slice(-Math.min(30, sorted.length));
  const values = window.map((entry) => Number(entry.value)).filter((n) => Number.isFinite(n) && n > 0);
  if (!values.length) return null;
  const mean = values.reduce((sum, n) => sum + n, 0) / values.length;
  if (!mean) return null;
  const ratio = latest / mean;
  let status = 'baseline';
  if (ratio >= 1.10) status = 'elevated';
  else if (ratio >= 0.92) status = 'baseline';
  else if (ratio >= 0.80) status = 'suppressed';
  else status = 'low';
  return {
    status, latest, mean: Math.round(mean * 10) / 10, date: latestRow.date || null,
    pct: Math.round((ratio - 1) * 100), source: latestRow.source || null,
    sourceLabel: latestRow.sourceLabel || null,
  };
}

/** Back-compat helper for callers holding a raw healthConnect HRV series. */
export function hrvStatusFrom(log) {
  if (!Array.isArray(log) || log.length < 2) return null;
  const rows = log
    .map((entry) => ({ date: entry?.date, value: entry?.rmssd ?? entry?.value, source: 'health-connect', sourceLabel: entry?.source || 'Health Connect' }))
    .filter((row) => row.date && Number.isFinite(Number(row.value)));
  return hrvStatusFromRows(rows);
}

/**
 * The one signal holding a multi-signal read back, if any. A single signal is
 * never called "limiting" — there is nothing to compare it against.
 * @param {{ evidence?: Array<{ key?: string, label?: string, score?: number }> }} ready
 */
export function limitingSignal(ready) {
  const evidence = Array.isArray(ready?.evidence)
    ? ready.evidence.filter((item) => item && item.label)
    : [];
  if (evidence.length < 2) return null;
  const weakest = evidence.reduce((low, item) => (
    Number.isFinite(Number(item.score)) && Number(item.score) < Number(low.score) ? item : low
  ), evidence[0]);
  return Number.isFinite(Number(weakest?.score)) && Number(weakest.score) < 60
    ? String(weakest.label)
    : null;
}

/**
 * @param {any} state
 * @param {{ todayISO?: string, index?:any, tz?:string }} [options]
 */
export function buildReadinessSnapshot(state, options = {}) {
  const today = localDayKey(options.todayISO || new Date()) || todayKey();
  const loadMetrics = state?.loadMetrics || {};
  const atl = parseFloat(loadMetrics.atl) || 0;
  const ctl = parseFloat(loadMetrics.ctl) || 0;

  const todayWellness = (state?.wellnessLog || []).find((entry) => entry?.date === today) || null;
  // ONE merged provider reader (Garmin Connect preferred, Health Connect
  // fallback, no averaging, source-labelled). Existing Health Connect-only
  // states and legacy shapes continue to work through the same reader.
  const hrvRows = healthSeries(state, 'hrv', { todayISO: today, days: 60 });
  const hrvStat = hrvStatusFromRows(hrvRows);
  const sleepReading = latestHealthReading(state, 'sleepHours', { todayISO: today, days: 400, maxAgeDays: 2 });
  const sleepHours = sleepReading.value != null ? Number(sleepReading.value) : 0;
  const hrvSeriesRows = healthSeries(state, 'restingHR', { todayISO: today, days: 60 });
  const restingHrValues = hrvSeriesRows.map((row) => ({
    date: row.date, bpm: Number(row.value), value: Number(row.value), source: row.source,
  }));
  const latestRestingHr = restingHrValues.length ? restingHrValues[restingHrValues.length - 1] : null;
  const signalDates = {
    hrv: hrvStat?.date || hrvRows[hrvRows.length - 1]?.date,
    sleep: sleepReading.date,
    load: today,
    restingHr: latestRestingHr?.date,
    wellness: todayWellness?.date,
  };

  // M1.4 — the dated load baseline is an evidence gate. Until it is sufficient
  // the ATL/CTL load component is excluded from readiness rather than producing
  // an alarming 15/100 after a beginner's first session.
  const baseline = buildLoadBaselineEvidence(state, { throughDate: today, index: options.index, tz: options.tz });
  const loadUsable = baseline.sufficient === true;
  const effectiveAtl = loadUsable ? atl : 0;
  const effectiveCtl = loadUsable ? ctl : 0;

  const readyRaw = computeReadiness({
    hrvStat,
    sleepHours,
    atl: effectiveAtl,
    ctl: effectiveCtl,
    todayWellness,
    restingHrValues,
    signalDates,
    asOf: today,
  });
  const baselineBuilding = !loadUsable && readyRaw.score == null;
  let ready;
  if (baselineBuilding) {
    ready = {
      ...readyRaw,
      score: null,
      components: {},
      status: 'Building your baseline',
      recommendation: BUILDING_BASELINE_MESSAGE,
      available: [],
      confidence: 'none',
      inputCount: 0,
      evidence: [],
      limiting: null,
      tone: 'none',
      color: readinessColor(null),
      hasData: false,
      scope: 'building your baseline',
      baseline,
      baselineBuilding: true,
      baselineSufficient: false,
      baselineStatus: baseline.status,
      loadExcluded: atl > 0 || ctl > 0,
    };
  } else {
    const score = readyRaw.score;
    ready = {
      ...readyRaw,
      color: readinessColor(score),
      hasData: score !== null,
      limiting: limitingSignal(readyRaw),
      // Presentation tone shared by Home and Progress: the same score never reads
      // "good" on one surface and "moderate" on the other.
      tone: score == null ? 'none' : score >= 70 ? 'good' : score >= 40 ? 'moderate' : 'rest',
      baseline,
      baselineBuilding: false,
      baselineSufficient: loadUsable,
      baselineStatus: baseline.status,
      loadExcluded: !loadUsable && (atl > 0 || ctl > 0),
    };
  }

  // Readiness WITHOUT the ACWR load component (E3): the Hybrid Score's Recovery
  // pillar uses this so ACWR isn't counted twice (Recovery + the Load pillar).
  const readyNoLoadRaw = computeReadiness({
    hrvStat,
    sleepHours,
    atl: 0, ctl: 0,   // 0 → the load component drops out (that's the point)
    todayWellness,
    restingHrValues,
    signalDates,
    asOf: today,
  });
  const readyNoLoad = {
    ...readyNoLoadRaw,
    color: readinessColor(readyNoLoadRaw.score),
    hasData: readyNoLoadRaw.score !== null,
    baseline,
    baselineBuilding: !loadUsable && readyNoLoadRaw.score == null,
    baselineSufficient: loadUsable,
    baselineStatus: baseline.status,
  };

  // Recovery Intelligence 2.0 supporting evidence. This never changes the
  // readiness score; it explains the same inputs against personal baselines.
  const recoveryEvidence = buildRecoveryEvidence(state, {
    todayISO: today,
    load: {
      sufficient: loadUsable, atl, ctl,
      ratio: ctl > 0 ? Math.round((atl / ctl) * 100) / 100 : null,
      available: atl > 0 || ctl > 0,
    },
  });
  for (const target of /** @type {any[]} */ ([ready, readyNoLoad])) {
    target.recoveryEvidence = recoveryEvidence;
    target.baselines = recoveryEvidence.baselines;
    target.dataGaps = recoveryEvidence.dataGaps;
    target.implications = recoveryEvidence.implications;
    target.whatChanged = recoveryEvidence.whatChanged;
    target.supportingConfidence = recoveryEvidence.confidence;
  }

  return {
    todayISO: today,
    ready,
    readyNoLoad,
    atl,
    ctl,
    baseline,
    baselineSufficient: loadUsable,
    hasLoad: loadUsable && ctl > 0,
    recoveryEvidence,
    signals: {
      todayWellness,
      sleepHours,
      sleepDate: sleepReading.date || null,
      sleepSource: sleepReading.source || null,
      sleepSourceLabel: sleepReading.sourceLabel || null,
      sleepReading: sleepReading.value != null ? sleepReading : null,
      hrvRows,
      hrvStat,
      restingHrValues,
      latestRestingHr: latestRestingHr || null,
      signalDates,
    },
  };
}


/** Lightweight sparkline path for a readiness trend series (oldest → newest). */
export function buildReadinessSparkPath(values, width = 60, height = 20) {
  const nums = (Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite);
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

/**
 * Daily readiness history estimated from recorded daily signals using the ONE
 * scoring owner. Today is always the authoritative snapshot value. Baseline
 * calculations (28-day personal median/MAD) are unchanged by the display span.
 */
export function buildReadinessTrend(state, snapshot, { todayISO, days = 14 } = /** @type {any} */ ({})) {
  const today = localDayKey(todayISO || snapshot?.todayISO || todayKey());
  const count = Math.max(2, Math.min(31, Number(days) || 14));
  const start = addDaysISO(today, -(count - 1));
  const loadRows = dailyTrainingLoadTimeline(state, { throughDate: today });
  let atl = 0;
  let ctl = 0;
  const rolling = new Map();
  const loadedDates = [];
  for (const row of loadRows) {
    const load = Number(row.load) || 0;
    if (load > 0) loadedDates.push(row.date);
    atl += (load - atl) * λ_ATL;
    ctl += (load - ctl) * λ_CTL;
    rolling.set(row.date, { atl, ctl });
  }
  const points = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = addDaysISO(today, -offset);
    if (date === today) {
      const ready = snapshot?.ready || {};
      if (ready.score != null) {
        points.push({
          date, score: Number(ready.score), status: ready.status || '', confidence: ready.confidence || 'none',
          authoritative: true, recorded: true, estimated: false, limited: ready.confidence === 'low',
        });
      }
      continue;
    }
    const hrvRows = healthSeries(state, 'hrv', { todayISO: date, days: 60 });
    const hrvStat = hrvStatusFromRows(hrvRows);
    const sleepReading = latestHealthReading(state, 'sleepHours', { todayISO: date, days: 400, maxAgeDays: 2 });
    const restingRows = healthSeries(state, 'restingHR', { todayISO: date, days: 60 })
      .map((row) => ({ date: row.date, bpm: Number(row.value), value: Number(row.value) }));
    const latestResting = restingRows.length ? restingRows[restingRows.length - 1] : null;
    const wellness = (Array.isArray(state?.wellnessLog) ? state.wellnessLog : [])
      .find((entry) => entry?.date === date) || null;
    const baseline = loadBaselineEvidenceFromDates(loadedDates, date);
    const load = rolling.get(date) || { atl: 0, ctl: 0 };
    const usableLoad = baseline.sufficient === true;
    const result = computeReadiness({
      hrvStat,
      sleepHours: sleepReading.value != null ? Number(sleepReading.value) : 0,
      atl: usableLoad ? load.atl : 0,
      ctl: usableLoad ? load.ctl : 0,
      todayWellness: wellness,
      restingHrValues: restingRows,
      signalDates: {
        hrv: hrvStat?.date || hrvRows[hrvRows.length - 1]?.date,
        sleep: sleepReading.date,
        load: date,
        restingHr: latestResting?.date,
        wellness: wellness?.date,
      },
      asOf: date,
    });
    if (result.score != null) {
      points.push({
        date, score: Number(result.score), status: result.status || '',
        confidence: result.confidence || 'none', authoritative: false, recorded: false, estimated: true,
        limited: result.confidence === 'low',
      });
    }
  }
  return {
    start, end: today, days: count, points,
    sparkPath: buildReadinessSparkPath(points.map((point) => point.score)),
  };
}
