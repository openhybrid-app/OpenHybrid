import test from 'node:test';
import assert from 'node:assert/strict';
import { buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { buildAnalyticsModel } from '../prototype/athlete-dashboard-0.42-a2/analytics-model.js';
import { buildStrengthGoalModel } from '../prototype/athlete-dashboard-0.42-a2/dashboard-model.js';
import { exportAdditivePayload, importAdditivePayload } from '../prototype/athlete-dashboard-0.42-a2/persistence-contract.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';

const exercise = 'Barbell Bench Press';
function fixture(weight = 105) {
  const state = buildA2State('experienced');
  state.strengthGoals = [{ id: 'bench-five', exercise, type: 'actual', weight: 105, reps: 5 }];
  state.prGoals = { [exercise]: 120 };
  const week = Object.values(state.weeks).find(w => w.dates?.mon === '2026-12-21');
  week.lifts.mon[exercise] = [stampCompletedSet({ c: true, w: String(weight), r: '5' }, exercise, state)];
  return state;
}
const goals = (s, end = '2026-12-21') => buildStrengthGoalModel(s, end, null, '2026-12-21');

test('Analytics as-of includes the end date and excludes future evidence for both goal types', () => {
  const range = { id: 'custom', startISO: '2026-09-01', endISO: '2026-09-30' };
  const september = s => buildAnalyticsModel(s, { todayISO: PREVIEW_TODAY, tz: PREVIEW_TIMEZONE, range }).selectedArea.goals;
  const result = september(fixture());
  assert.deepEqual(result, september(fixture(170)));
  assert.equal(result[0].currentActual.weight, 99);
  assert.equal(result[1].legacy, true);
  assert.deepEqual(result.map(g => g.achieved), [false, false]);
  assert.deepEqual(goals(fixture()).map(g => g.achieved), [true, true]);
  assert.equal(goals(fixture())[0].bestDate, '2026-12-21');
  assert.equal(goals(fixture(), '2000-01-01')[0].hasData, false);
});

test('Never award a goal on rounded display evidence', () => {
  const [short] = goals(fixture(104.96));
  assert.equal(short.achieved, false);
  assert.equal(short.pct, 99.9);
  assert.equal(short.currentActual.weight, 104.96);
  assert.equal(goals(fixture(105.01))[0].achieved, true);
  const s = fixture(105.25);
  s.strengthGoals[0].weight = 105.3;
  assert.equal(goals(s)[0].achieved, false);
});

test('Pound entry survives round-trip and switching units without reinterpreting legacy kg', () => {
  const s = fixture();
  Object.assign(s.strengthGoals[0], { unit: 'lbs', weight: 230 });
  s.settings.weightUnit = 'lbs';
  const [actual, legacy] = goals(s);
  assert.equal(actual.targetText, '230 lbs × 5');
  assert.equal(actual.currentActual.weight, 231.5);
  assert.equal(actual.achieved, true);
  assert.equal(legacy.targetWeight, 264.6);
  const restored = importAdditivePayload(exportAdditivePayload(s), s, { mode: 'restore' });
  assert.equal(restored.ok, true);
  assert.equal(goals(restored.state)[0].targetText, actual.targetText);
  restored.state.settings.weightUnit = 'kg';
  assert.equal(goals(restored.state)[0].targetWeight, 104.33);
  assert.equal(goals(restored.state)[0].achieved, true);
});
