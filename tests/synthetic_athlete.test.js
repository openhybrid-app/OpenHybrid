// ==========================================
// SYNTHETIC ATHLETE FIXTURE (tests/synthetic_athlete.test.js)
//
// UX0 is only useful if the fixture is BOTH deterministic and realistic enough
// for the product's own models to read. This test pins the contract the UX1
// browser check relies on: progressive history with target stamps, a current
// week that is still blank, a real PR, a bodyweight trend and hybrid days.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSyntheticAthleteState,
  SYNTHETIC_ACTIVATION_ID,
  SYNTHETIC_PROGRAM_ID,
  SYNTHETIC_TODAY,
} from '../scripts/lib/synthetic-athlete.mjs';
import { computeDiagnosticForLift, initEngine } from '../js/engine.js';
import { buildExerciseDetailModel } from '../js/analytics/exercise-detail.js';
import { buildBodyweightModel } from '../js/metrics/bodyweight.js';
import { collectRunningHistory } from '../js/analytics/running-detail.js';

test('synthetic athlete is deterministic and entirely fictional', () => {
  const a = buildSyntheticAthleteState();
  const b = buildSyntheticAthleteState();
  assert.deepEqual(a, b, 'the same options must produce byte-identical state');
  assert.equal(a.settings.name, 'Synthetic Athlete');
  assert.equal(a.activeProgramId, SYNTHETIC_PROGRAM_ID);
  assert.equal(a.activeActivationId, SYNTHETIC_ACTIVATION_ID);
  assert.equal(a.currentWeek, '5');
});

test('four completed weeks carry target stamps and the current week stays blank', () => {
  const state = buildSyntheticAthleteState();
  for (const week of ['1', '2', '3', '4']) {
    const data = state.weeks[week];
    assert.equal(data.activationId, SYNTHETIC_ACTIVATION_ID);
    const bench = data.lifts.mon['Barbell Bench Press'];
    assert.ok(bench.length >= 4, `week ${week} bench rows`);
    assert.ok(bench.every((set) => set.c === true && Number(set.tr) === 5),
      `week ${week} bench sets carry the captured 5-rep target`);
    assert.equal(data.sessionStatus.mon, 'finished');
    assert.equal(data.sessionSummary.mon.adherencePct, 100);
  }
  const current = state.weeks['5'];
  assert.equal(current.dates.mon, undefined, 'today is not logged in the fixture');
  assert.ok(current.lifts.mon['Barbell Bench Press'].every((set) => set.c !== true && !set.w),
    'current-week rows are blank');
  assert.equal(current.sessionStatus.mon, undefined);
});

test('the real engine can suggest the next load from the fixture history', () => {
  const state = buildSyntheticAthleteState();
  initEngine(() => state, () => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  const diagnostic = computeDiagnosticForLift('5', 'mon', 'Barbell Bench Press', 5);
  assert.equal(diagnostic.progression?.action, 'load-up');
  assert.equal(diagnostic.progression?.weight, 82.5, '80 kg × 5 clean should add 2.5 kg');
  assert.equal(diagnostic.progression?.reps, 5);
  assert.match(diagnostic.progression?.rationale || '', /add load|more/i);
});

test('the fixture produces a dated PR, bodyweight trend and hybrid run history', () => {
  const state = buildSyntheticAthleteState();
  const detail = buildExerciseDetailModel(state, 'Barbell Bench Press', { range: 'all' });
  assert.ok(detail, 'the exercise detail model should read the fixture');
  assert.ok(detail.best?.top?.weight > 0, 'a best working set is available');
  assert.equal(detail.best.top.weight, 80, 'the latest clean bench week is the best set');
  assert.ok(detail.sessions.length >= 4, 'all four completed weeks are visible');
  assert.ok(detail.sessions.some((row) => row.isPr), 'at least one dated PR event is derived from the history');

  const bodyweight = buildBodyweightModel(state, { now: Date.parse(`${SYNTHETIC_TODAY}T12:00:00+11:00`), rangeDays: 60 });
  assert.ok(bodyweight.latest?.weight > 0, 'latest weigh-in is available');
  assert.ok(bodyweight.points.length >= 5, 'the weigh-in trend has enough points to draw');

  const runs = collectRunningHistory(state, { today: SYNTHETIC_TODAY }).records;
  assert.ok(runs.filter((run) => run.type === 'run').length >= 6, 'hybrid run history is present');
  const hybridDay = state.weeks['4'];
  assert.ok(hybridDay.lifts.thu['Incline Dumbbell Press'].length > 0, 'the hybrid day has strength work');
  assert.ok(hybridDay.runSessions.thu.length > 0, 'the same hybrid day has a run');
  assert.equal(hybridDay.dates.thu, hybridDay.runSessions.thu[0].localDate);
});
