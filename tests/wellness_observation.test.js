// ==========================================
// WELLNESS OBSERVATIONS (tests/wellness_observation.test.js)
// C2 — missing is not zero. New check-ins omit unanswered fields; explicit 0 h
// sleep is a real observation. Readers, export/import and merge must preserve
// that distinction and never rewrite stored history.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  wellnessEntryFromInput, wellnessHasObservation, wellnessRatingValue, wellnessSleepValue,
  wellnessValuePresent,
} from '../js/metrics/wellness.js';
import { recoveryMetricRows, sleepDurationRows } from '../js/analytics/recovery-baseline.js';
import { buildRecoveryPerformance } from '../js/analytics/recovery-performance.js';
import { buildRecoveryMetricDetail } from '../js/analytics/recovery-detail.js';
import { computeReadiness } from '../js/analytics/scoring/readiness-scoring.js';
import { wrapExport, parseImport } from '../js/state/route-portability.js';
import { mergeStates } from '../js/state/import-merge.js';
import { buildBodyweightModel } from '../js/metrics/bodyweight.js';

const TODAY = '2026-11-19';

test('an explicit zero-hour sleep entry is an observation; an unanswered field is absent', () => {
  const zero = wellnessEntryFromInput({ date: TODAY, sleep: 0, mood: null, soreness: null });
  assert.equal(zero.ok, true);
  assert.deepEqual(zero.entry, { date: TODAY, sleep: 0, sleepObserved: true });
  assert.equal(wellnessValuePresent(zero.entry, 'sleep'), true);
  assert.equal(wellnessValuePresent(zero.entry, 'mood'), false);
  assert.equal(wellnessHasObservation(zero.entry), true);

  const moodOnly = wellnessEntryFromInput({ date: TODAY, mood: 4 });
  assert.equal(moodOnly.ok, true);
  assert.deepEqual(moodOnly.entry, { date: TODAY, mood: 4 });
  assert.equal(Object.hasOwn(moodOnly.entry, 'sleep'), false, 'missing sleep is omitted, not stored as zero');
  assert.equal(Object.hasOwn(moodOnly.entry, 'soreness'), false);
});

test('an unanswered wellness form is refused and creates no entry', () => {
  const empty = wellnessEntryFromInput({ date: TODAY, sleep: '', mood: null, soreness: '' });
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, 'empty');
});

test('wellness input rejects invalid dates, sleep and ratings', () => {
  assert.equal(wellnessEntryFromInput({ date: '', sleep: 7 }).reason, 'date');
  assert.equal(wellnessEntryFromInput({ date: TODAY, sleep: -1 }).reason, 'sleep');
  assert.equal(wellnessEntryFromInput({ date: TODAY, sleep: 13 }).reason, 'sleep');
  assert.equal(wellnessEntryFromInput({ date: TODAY, sleep: 'zzz' }).reason, 'sleep');
  assert.equal(wellnessEntryFromInput({ date: TODAY, mood: 0 }).reason, 'mood');
  assert.equal(wellnessEntryFromInput({ date: TODAY, mood: 6 }).reason, 'mood');
  assert.equal(wellnessEntryFromInput({ date: TODAY, mood: 2.5 }).reason, 'mood');
  assert.equal(wellnessEntryFromInput({ date: TODAY, soreness: 0 }).reason, 'soreness');
});

test('strict parsing rejects null, blank, boolean, array and malformed values before Number coercion', () => {
  for (const value of [null, '', '   ', true, false, [], [0], [4], {}, 'abc', '0x10', '1e2', 'NaN', Infinity]) {
    assert.equal(wellnessSleepValue(value), null, `sleep ${JSON.stringify(value)}`);
    assert.equal(wellnessRatingValue(value), null, `rating ${JSON.stringify(value)}`);
    assert.equal(wellnessValuePresent({ sleep: value, sleepObserved: true }, 'sleep'), false,
      `marked sleep ${JSON.stringify(value)}`);
    assert.equal(wellnessValuePresent({ mood: value }, 'mood'), false,
      `mood ${JSON.stringify(value)}`);
  }
  assert.equal(wellnessValuePresent({ sleep: -1 }, 'sleep'), false, 'negative sleep');
  assert.equal(wellnessValuePresent({ sleep: 25 }, 'sleep'), false, 'sleep above the read ceiling');
  assert.equal(wellnessValuePresent({ mood: -1 }, 'mood'), false, 'negative mood');
  assert.equal(wellnessValuePresent({ soreness: 6 }, 'soreness'), false, 'rating above 5');
});

test('valid numeric-string sleep and ratings remain observations', () => {
  assert.equal(wellnessSleepValue('7.5'), 7.5);
  assert.equal(wellnessSleepValue('0'), 0);
  assert.equal(wellnessValuePresent({ sleep: '7.5' }, 'sleep'), true);
  assert.equal(wellnessValuePresent({ sleep: '0', sleepObserved: true }, 'sleep'), true);
  assert.equal(wellnessValuePresent({ sleep: '0' }, 'sleep'), false, 'legacy unmarked zero stays missing');
  assert.equal(wellnessRatingValue('4'), 4);
  assert.equal(wellnessRatingValue('4.0'), 4);
  assert.equal(wellnessValuePresent({ mood: '4' }, 'mood'), true);
  assert.equal(wellnessValuePresent({ soreness: '2' }, 'soreness'), true);
});

test('malformed imported wellness rows do not reach analytics or readiness', () => {
  const malformed = [
    { date: '2026-11-18', sleep: null, sleepObserved: true, mood: true, soreness: [4] },
    { date: '2026-11-19', sleep: ' ', mood: '', soreness: 'abc' },
  ];
  assert.deepEqual(recoveryMetricRows({ wellnessLog: malformed }, 'sleepHours', TODAY), []);
  assert.deepEqual(recoveryMetricRows({ wellnessLog: malformed }, 'mood', TODAY), []);
  assert.deepEqual(recoveryMetricRows({ wellnessLog: malformed }, 'soreness', TODAY), []);
  assert.equal(buildRecoveryPerformance({ wellnessLog: malformed }, {
    today: TODAY, range: '7d', metric: 'sleep',
  }).recordCount, 0);

  const read = computeReadiness({ todayWellness: malformed[0] });
  assert.equal(read.components.wellness, undefined);
  assert.deepEqual(read.available, []);

  const validStrings = computeReadiness({ todayWellness: { date: TODAY, mood: '4', soreness: '2' } });
  assert.equal(validStrings.components.wellness, 80);
  assert.ok(validStrings.available.includes('wellness'));
});

test('recovery series include explicit zero sleep and skip missing fields', () => {
  const log = [
    { date: '2026-11-18', sleep: 0, sleepObserved: true },
    { date: '2026-11-19', mood: 4 },
    { date: '2026-11-20', sleep: 7 }, // future relative to TODAY
  ];
  assert.deepEqual(sleepDurationRows({ wellnessLog: log }, { todayISO: TODAY }).map((row) => ({ date: row.date, value: row.value })), [{ date: '2026-11-18', value: 0 }]);
  assert.deepEqual(recoveryMetricRows({ wellnessLog: log }, 'mood', TODAY).map((row) => ({ date: row.date, value: row.value })), [{ date: '2026-11-19', value: 4 }]);
  assert.deepEqual(recoveryMetricRows({ wellnessLog: log }, 'soreness', TODAY), []);
});

test('recovery performance and detail keep explicit zero sleep as evidence', () => {
  const state = { wellnessLog: [
    { date: '2026-11-18', sleep: 0, sleepObserved: true },
    { date: '2026-11-19', mood: 4 },
  ] };
  const perf = buildRecoveryPerformance(state, { today: TODAY, range: '7d', metric: 'sleep' });
  assert.equal(perf.recordCount, 1);
  assert.equal(perf.total, 0);
  assert.equal(perf.formattedTotal, '0.0 h');

  const detail = buildRecoveryMetricDetail(state, 'recovery.sleep', { today: TODAY, range: '7d' });
  assert.equal(detail.value, 0);
  assert.deepEqual(detail.series, [{ key: '2026-11-18', date: '2026-11-18', value: 0 }]);
  assert.equal(detail.empty, false, 'zero is a real reading, not empty');
});

test('export/import and merge preserve missing fields and explicit zero sleep', () => {
  const state = {
    schemaVersion: 5,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act1',
    settings: { weightUnit: 'kg' },
    weeks: {},
    wellnessLog: [
      { date: '2026-11-18', sleep: 0, sleepObserved: true },
      { date: '2026-11-19', mood: 3 },
    ],
  };
  const parsed = parseImport(JSON.parse(JSON.stringify(wrapExport(state, []))));
  assert.ok(parsed);
  assert.deepEqual(parsed.state.wellnessLog, state.wellnessLog);

  const merged = mergeStates({ weeks: {}, wellnessLog: [], exerciseStats: {}, settings: {} }, parsed.state);
  assert.deepEqual(merged.state.wellnessLog, state.wellnessLog);
  assert.equal(Object.hasOwn(merged.state.wellnessLog[1], 'sleep'), false);
  assert.equal(merged.state.wellnessLog[0].sleep, 0);
});

test('legacy zero-filled records stay missing; marked zero sleep is observed', () => {
  const legacy = [{ date: '2026-11-18', sleep: 0, mood: 0, soreness: 0 }];
  assert.equal(wellnessValuePresent(legacy[0], 'sleep'), false,
    'an unmarked legacy zero is the old unanswered encoding, not a zero-hour night');
  assert.equal(wellnessValuePresent(legacy[0], 'mood'), false, '0 is outside the mood scale');
  assert.equal(wellnessValuePresent(legacy[0], 'soreness'), false);

  const marked = { date: '2026-11-19', sleep: 0, sleepObserved: true };
  assert.equal(wellnessValuePresent(marked, 'sleep'), true, 'a new explicit zero carries the marker');
  const legacyPositive = { date: '2026-11-17', sleep: 7.5 };
  assert.equal(wellnessValuePresent(legacyPositive, 'sleep'), true, 'a legacy positive reading remains real');
});

test('a goal with no weigh-ins is not plotted as a measurement', () => {
  const model = buildBodyweightModel(
    { bodyWeightLog: [], settings: { targetWeight: 80 } },
    { now: Date.parse('2026-11-19T09:00:00+11:00'), tz: 'Australia/Sydney' },
  );
  assert.deepEqual(model.points, []);
  assert.equal(model.latest, null);
  assert.equal(model.targetWeight, 80, 'the goal stays separate context');
});
