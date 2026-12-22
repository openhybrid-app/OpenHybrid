// =============================================================================
// RECOVERY INTELLIGENCE 2.0 TESTS
// Personal baselines (robust statistics), evidence states, merged provider
// source preference, subjective ratings, 7/28/90-day context and the one
// readiness score owner. Synthetic fixtures only.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  robustStats, buildPersonalBaseline, buildRecoveryEvidence, buildSleepConsistency,
  sleepDurationRows, RECOVERY_BASELINE_RULES,
} from '../js/analytics/recovery-baseline.js';
import { buildRecoveryBrief } from '../js/analytics/recovery-overview-model.js';
import { buildReadinessSnapshot } from '../js/analytics/readiness.js';
import { computeReadiness } from '../js/analytics/scoring/readiness-scoring.js';
import { wellnessEntryFromInput, wellnessValuePresent } from '../js/metrics/wellness.js';
import { addDaysISO } from '../js/dates.js';
import { buildHomeFallbackInsight } from '../js/home/home-model.js';

const TODAY = '2026-12-20';
const day = (offset) => addDaysISO(TODAY, offset);

function loadHistory(state, { today = TODAY, loadedDays = 8, spanDays = 28 } = {}) {
  const weeks = {};
  for (let i = 0; i < loadedDays; i += 1) {
    const date = addDaysISO(today, -spanDays + Math.round((spanDays * i) / Math.max(1, loadedDays - 1)));
    weeks[`baseline_${i}`] = {
      dates: { mon: date }, lifts: { mon: { Squat: [{ c: true, w: '100', r: '5' }] } },
      gymRpe: { mon: '8' }, gymStats: { mon: { time: '45:00' } }, runs: {},
    };
  }
  return { ...state, weeks };
}

function garminSeries(values, { field = 'hrv', source = 'garmin', extra = {} } = {}) {
  const daily = {};
  values.forEach((value, index) => {
    const offset = index - (values.length - 1);
    const date = day(offset);
    daily[date] = { ...(daily[date] || {}), ...(field === 'hrv' ? { hrv: value } : {}), ...(field === 'restingHR' ? { restingHR: value } : {}), ...(field === 'sleep' ? { sleepHours: value } : {}), ...extra };
  });
  return { daily };
}

function mergeGarmin(...series) {
  const daily = {};
  for (const entry of series) {
    for (const [date, fields] of Object.entries(entry.daily)) daily[date] = { ...(daily[date] || {}), ...fields };
  }
  return { daily };
}

function wellnessLog(values) {
  return values.map((entry, index) => ({
    date: entry.date || day(index - (values.length - 1)),
    ...(entry.sleep != null ? { sleep: entry.sleep, sleepObserved: true } : {}),
    ...(entry.soreness != null ? { soreness: entry.soreness } : {}),
    ...(entry.mood != null ? { mood: entry.mood } : {}),
    ...(entry.energy != null ? { energy: entry.energy } : {}),
    ...(entry.motivation != null ? { motivation: entry.motivation } : {}),
    ...(entry.perceivedRecovery != null ? { perceivedRecovery: entry.perceivedRecovery } : {}),
  }));
}

test('robust statistics resist a single outlier and expose sample count', () => {
  const stats = robustStats([50, 51, 49, 50, 52, 48, 50, 51, 500]);
  assert.equal(stats.count, 9);
  assert.equal(stats.median, 50);
  assert.ok(stats.mad <= 2);
  assert.ok(stats.sigma <= 3, `MAD sigma ${stats.sigma} should not be dominated by 500`);
  assert.deepEqual(robustStats([]), { count: 0, median: null, mean: null, sd: null, mad: null, sigma: null, min: null, max: null });
});

test('personal HRV baseline classifies normal, meaningful, sustained, insufficient, stale and conflicting', () => {
  const base = [60, 61, 59, 60, 62, 58, 60, 61, 59, 60, 61, 60];
  const normal = { garmin: garminSeries([...base, 61]) };
  const normalModel = buildPersonalBaseline(normal, 'hrv', { todayISO: TODAY });
  assert.equal(normalModel.status, 'normal');
  assert.equal(normalModel.confidence, 'moderate');
  assert.equal(normalModel.current.value, 61);
  assert.ok(normalModel.baseline.median >= 59 && normalModel.baseline.median <= 61);

  const meaningful = { garmin: garminSeries([...base, 47]) };
  const meaningfulModel = buildPersonalBaseline(meaningful, 'hrv', { todayISO: TODAY });
  assert.equal(meaningfulModel.status, 'meaningful');
  assert.equal(meaningfulModel.favourable, false);
  assert.equal(meaningfulModel.deviationStatus, 'meaningful');

  const sustained = { garmin: garminSeries([...base, 47, 46, 48]) };
  const sustainedModel = buildPersonalBaseline(sustained, 'hrv', { todayISO: TODAY });
  assert.equal(sustainedModel.status, 'sustained');
  assert.equal(sustainedModel.sustained, true);
  assert.ok(sustainedModel.sustainedCount >= 2);

  const insufficient = { garmin: garminSeries([60, 61, 47]) };
  const insModel = buildPersonalBaseline(insufficient, 'hrv', { todayISO: TODAY });
  assert.equal(insModel.status, 'insufficient');
  assert.equal(insModel.confidence, 'none');

  const stale = { garmin: garminSeries([...base, 47].map((v, i, a) => v)) };
  // Remove the latest days so the newest value is 4 days old.
  const daily = stale.garmin.daily;
  for (let offset = -3; offset <= 0; offset += 1) delete daily[day(offset)];
  const staleModel = buildPersonalBaseline(stale, 'hrv', { todayISO: TODAY });
  assert.equal(staleModel.status, 'stale');
  assert.ok(staleModel.ageDays > 2);

  const missing = buildPersonalBaseline({}, 'hrv', { todayISO: TODAY });
  assert.equal(missing.status, 'missing');
  assert.equal(missing.current, null);

  const conflicting = {
    garmin: garminSeries([...base, 47]),
    healthConnect: { hrv: [{ date: day(0), rmssd: 80, source: 'com.garmin.app' }] },
  };
  const conflictModel = buildPersonalBaseline(conflicting, 'hrv', { todayISO: TODAY });
  assert.equal(conflictModel.status, 'conflicting');
  assert.equal(conflictModel.conflicting, true);
  assert.equal(conflictModel.current.source, 'garmin');
});

test('resting HR direction is lower-is-better and sleep uses device data with self-report fallback', () => {
  const base = [50, 51, 49, 50, 52, 48, 50, 51, 49, 50];
  const highRhr = { garmin: garminSeries([...base, 57], { field: 'restingHR' }) };
  const model = buildPersonalBaseline(highRhr, 'restingHR', { todayISO: TODAY });
  assert.equal(model.status, 'meaningful');
  assert.equal(model.favourable, false);
  const lowRhr = { garmin: garminSeries([...base, 44], { field: 'restingHR' }) };
  assert.equal(buildPersonalBaseline(lowRhr, 'restingHR', { todayISO: TODAY }).favourable, true);

  const state = {
    garmin: { daily: { [day(0)]: { sleepHours: 7.8 }, [day(-2)]: { sleepHours: 7.2 } } },
    wellnessLog: [{ date: day(-1), sleep: 6.5, sleepObserved: true }, { date: day(0), sleep: 9, sleepObserved: true }],
  };
  const rows = sleepDurationRows(state, { todayISO: TODAY });
  assert.deepEqual(rows.map((row) => [row.date, row.value, row.source]), [
    [day(-2), 7.2, 'garmin'],
    [day(-1), 6.5, 'self'],
    [day(0), 7.8, 'garmin'],
  ], 'device sleep wins on shared dates; self-report fills a missing date');
});

test('sleep consistency distinguishes missing/insufficient/consistent/irregular', () => {
  assert.equal(buildSleepConsistency({}, { todayISO: TODAY }).status, 'missing');
  const few = { wellnessLog: wellnessLog([{ sleep: 7 }, { sleep: 8 }]) };
  assert.equal(buildSleepConsistency(few, { todayISO: TODAY }).status, 'insufficient');
  const irregular = { wellnessLog: wellnessLog([7, 4, 9, 5, 10, 6].map((sleep, i) => ({ sleep, date: day(-5 + i) }))) };
  const irregularModel = buildSleepConsistency(irregular, { todayISO: TODAY });
  assert.equal(irregularModel.available, true);
  assert.equal(irregularModel.status, 'irregular');
  assert.ok(irregularModel.sd > 1);
  const consistent = {
    wellnessLog: wellnessLog([7.2, 7.4, 7.1, 7.3, 7.5, 7.2].map((sleep, i) => ({ sleep, date: day(-5 + i) }))),
  };
  assert.equal(buildSleepConsistency(consistent, { todayISO: TODAY }).status, 'consistent');
});

test('subjective energy, motivation and perceived recovery are validated, read and contribute to wellness', () => {
  const built = wellnessEntryFromInput({
    date: TODAY, sleep: 7.5, mood: 3, soreness: 4, energy: 2, motivation: 5, perceivedRecovery: 2,
  });
  assert.equal(built.ok, true);
  assert.deepEqual(built.entry, {
    date: TODAY, sleep: 7.5, sleepObserved: true, mood: 3, soreness: 4,
    energy: 2, motivation: 5, perceivedRecovery: 2,
  });
  assert.equal(wellnessValuePresent(built.entry, 'energy'), true);
  assert.equal(wellnessEntryFromInput({ date: TODAY, energy: 6 }).ok, false);
  const component = computeReadiness({ todayWellness: built.entry }).components.wellness;
  // (mood 60 + energy 40 + motivation 100 + perceived 40 + soreness 40) / 5 = 56
  assert.equal(component, 56);
});

test('Garmin readings feed the one readiness snapshot and attach personal-baseline evidence', () => {
  const baseHrv = [60, 61, 59, 60, 62, 58, 60, 61, 59, 60, 61, 60];
  const state = loadHistory({
    settings: {},
    wellnessLog: wellnessLog([{ sleep: 6.0, mood: 2, soreness: 4, energy: 2, motivation: 2, perceivedRecovery: 2, date: TODAY }]),
    loadMetrics: { atl: 60, ctl: 70 },
    healthConnect: { hrv: [{ date: day(-5), rmssd: 20 }] },
    garmin: {
      configured: true, connected: true,
      daily: mergeGarmin(
        garminSeries([...baseHrv, 60], { field: 'hrv' }),
        garminSeries([50, 51, 49, 50, 52, 48, 50, 51, 49, 50, 51, 50, 50], { field: 'restingHR' }),
      ).daily,
    },
  });
  const snapshot = buildReadinessSnapshot(state, { todayISO: TODAY });
  assert.ok(snapshot.ready.available.includes('hrv'));
  assert.ok(snapshot.ready.available.includes('restingHr'));
  assert.equal(snapshot.signals.hrvStat.date, TODAY);
  assert.equal(snapshot.signals.hrvStat.latest, 60, 'fresh Garmin HRV is used instead of the stale Health Connect row');
  assert.ok(snapshot.recoveryEvidence);
  assert.ok(snapshot.ready.baselines.hrv);
  assert.equal(snapshot.ready.baselines.hrv.current.source, 'garmin');
  assert.ok(Array.isArray(snapshot.ready.implications));
  assert.ok(snapshot.ready.implications.length > 0);
  // Still one readiness score owner; supporting evidence adds no second score.
  assert.equal(typeof snapshot.ready.score, 'number');
});

test('evidence states distinguish missing/insufficient/stale/conflicting from poor recovery and keep useful implications', () => {
  const noWearable = buildRecoveryEvidence({ settings: {}, wellnessLog: [] }, { todayISO: TODAY });
  assert.equal(noWearable.freshness.status, 'missing');
  assert.equal(noWearable.confidence, 'none');
  assert.equal(noWearable.baselines.hrv.status, 'missing');
  assert.ok(noWearable.implications.some((line) => /No wearable recovery data yet/i.test(line)));
  assert.ok(noWearable.implications.some((line) => /does not cancel training/i.test(line)));

  const base = [60, 61, 59, 60, 62, 58, 60, 61];
  const onlySelf = {
    wellnessLog: wellnessLog([...base.map((v, i) => ({ mood: 4, soreness: 2, date: day(-8 + i) })), { mood: 4, soreness: 2, date: TODAY }]),
  };
  const selfEvidence = buildRecoveryEvidence(onlySelf, { todayISO: TODAY });
  assert.equal(selfEvidence.baselines.mood.status, 'normal');
  assert.ok(selfEvidence.confidence !== 'none', 'subjective data still provides useful evidence without a wearable');

  const poor = {
    garmin: {
      daily: mergeGarmin(
        garminSeries([...base, 42, 41, 43], { field: 'hrv' }),
        garminSeries([48, 49, 47, 48, 50, 49, 48, 50, 49, 48, 49, 48, 48, 56], { field: 'restingHR' }),
      ).daily,
    },
    wellnessLog: wellnessLog([{ sleep: 8, date: day(-1) }, { sleep: 7.8, date: TODAY }, { soreness: 5, perceivedRecovery: 1, date: TODAY }]),
  };
  const evidence = buildRecoveryEvidence(poor, { todayISO: TODAY });
  assert.equal(evidence.baselines.hrv.status, 'sustained');
  assert.equal(evidence.baselines.hrv.favourable, false);
  assert.ok(evidence.contributors.limiting.some((item) => item.metric === 'hrv'));
  assert.ok(evidence.implications.some((line) => /Consider maintaining planned loads|Several recovery signals/i.test(line)));
  assert.match(evidence.note, /not medical diagnoses|estimates/i);

  // Several limiting signals must never be followed by "no meaningful deviation".
  const severalLimiting = {
    garmin: {
      daily: mergeGarmin(
        garminSeries([60, 61, 59, 60, 62, 58, 60, 61, 59, 60, 61, 60, 48], { field: 'hrv' }),
        garminSeries([50, 51, 49, 50, 52, 48, 50, 51, 49, 50, 51, 50, 58], { field: 'restingHR' }),
      ).daily,
    },
    wellnessLog: wellnessLog([
      ...Array.from({ length: 10 }, (_, i) => ({ sleep: 7.5, date: day(-10 + i), mood: 4, soreness: 2, perceivedRecovery: 4 })),
      { date: TODAY, sleep: 7.4, mood: 3, soreness: 4, perceivedRecovery: 2 },
    ]),
  };
  const severalEvidence = buildRecoveryEvidence(severalLimiting, { todayISO: TODAY });
  assert.equal(severalEvidence.baselines.hrv.favourable, false);
  assert.ok(severalEvidence.implications.length > 0);
  assert.ok(!severalEvidence.implications.some((line) => /No meaningful recovery deviation/i.test(line)),
    'limiting recovery signals cannot coexist with a no-deviation message');
  assert.ok(severalEvidence.implications.some((line) => /outside your usual range|Soreness|perceived recovery/i.test(line)));
});

test('recovery brief exposes a compact human summary, trend and metric rows', () => {
  const state = loadHistory({
    settings: {},
    wellnessLog: wellnessLog([
      ...Array.from({ length: 20 }, (_, i) => ({ sleep: 7.5, date: day(-20 + i), mood: 4, soreness: 2 })),
      { sleep: 7.4, date: TODAY, mood: 4, soreness: 2, energy: 4 },
    ]),
    garmin: { daily: garminSeries([...Array(12).fill(60), 61], { field: 'hrv' }).daily },
    loadMetrics: { atl: 60, ctl: 70 },
  });
  const snapshot = buildReadinessSnapshot(state, { todayISO: TODAY });
  const brief = buildRecoveryBrief(snapshot, state, { todayISO: TODAY });
  assert.equal(brief.dataAvailability.hasNonLoadSignal, true);
  assert.ok(['low', 'moderate', 'high'].includes(brief.confidence));
  assert.ok(brief.rows.some((row) => row.entity === 'recovery.hrv'));
  assert.ok(brief.rows.some((row) => row.entity === 'recovery.sleep'));
  assert.equal(typeof brief.sentence, 'string');
  assert.ok(brief.sentence.length > 0);
  assert.ok(Array.isArray(brief.trend.points));
  assert.ok(brief.trend.points.length >= 1);
  for (const row of brief.rows) {
    assert.equal(typeof row.label, 'string');
    assert.equal(/[()]\s*%|%\s*$/.test(row.stateText) && row.entity === 'recovery.soreness', false,
      'subjective ordinal ratings never show a percentage');
  }
  assert.ok(Object.keys(RECOVERY_BASELINE_RULES).includes('perceivedRecovery'));
});

test('an optional readiness rating counts as today\'s check-in on Home', () => {
  const base = { settings: { weightUnit: 'kg' }, currentWeek: '1', currentActivationId: 'act', weeks: {} };
  const readiness = { confidence: 'low', hasData: true, score: 50, evidence: [{ label: 'HRV' }] };
  const missing = buildHomeFallbackInsight({ state: base, readiness, today: TODAY });
  assert.equal(missing?.action, 'Add a check-in for a clearer recovery read.');
  const energyOnly = buildHomeFallbackInsight({
    state: { ...base, wellnessLog: [{ date: TODAY, energy: 2 }] }, readiness, today: TODAY,
  });
  assert.notEqual(energyOnly?.action, 'Add a check-in for a clearer recovery read.');
});
