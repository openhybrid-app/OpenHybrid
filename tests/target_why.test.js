// =============================================================================
// G10 — explained targets
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { explainTarget, formatProgressionSource } from '../js/workout/target-why.js';
import { buildExerciseCard } from '../js/templates.js';

test('a documented message (stall/fatigue) is the why', () => {
  assert.equal(explainTarget({ message: 'Hold the load and review recovery.' }), 'Hold the load and review recovery.');
});

test('the progression rationale explains a suggested load', () => {
  const diagnostic = { suggestedWeight: '102.5', progression: { action: 'increase', rationale: 'All top-load sets hit 5 — add load to 102.5 kg.' } };
  assert.match(explainTarget(diagnostic), /add load to 102.5 kg/);
});

test('no history sets a baseline explanation', () => {
  assert.match(explainTarget({ suggestedWeight: '', progression: null }, { week: '2', sets: 4, reps: 6 }), /sets your baseline/);
});

test('history without a rationale falls back to the program prescription', () => {
  const text = explainTarget({ suggestedWeight: '80' }, { week: '3', sets: 4, reps: 5 });
  assert.equal(text, 'Program prescription for week 3 — 4 × 5.');
});

test('an empty diagnostic never invents a reason', () => {
  assert.equal(explainTarget(null, {}), 'First time logging this — today sets your baseline.');
});

test('visible archived history is not called a first performance', () => {
  const text = explainTarget(null, { week: '2', sets: 4, reps: 5, hasVisibleHistory: true });
  assert.equal(text, 'Program prescription for week 2 — 4 × 5.');
});

test('the cockpit card renders the why line once, separate from a message', () => {
  const html = buildExerciseCard({
    displaySafeName: 'Squat', safeLiftName: 'Squat', isCompleted: false,
    diagnostic: { isStalled: false }, blueprintLabel: 'Target: 4 × 5',
    targetWhy: 'All top-load sets hit 5 — add load to 102.5 kg.', setsMarkup: '',
  });
  assert.match(html, /data-target-why/);
  assert.match(html, /add load to 102.5 kg/);
  assert.equal((html.match(/data-target-why/g) || []).length, 1);
});

test('a stall message is not duplicated by the why line', () => {
  const message = 'Squat has not improved — hold the load.';
  const html = buildExerciseCard({
    displaySafeName: 'Squat', safeLiftName: 'Squat', isCompleted: false,
    diagnostic: { isStalled: true, message }, blueprintLabel: 'Target: 4 × 5', targetWhy: message, setsMarkup: '',
  });
  assert.equal((html.match(/Squat has not improved/g) || []).length, 1);
  assert.doesNotMatch(html, /data-target-why/);
});

test('the progression source summarises the performed evidence for every loading model without a fake 0 kg', () => {
  const weighted = formatProgressionSource({
    progression: { mode: 'reps', loadMode: 'weighted', evidence: { weight: 20 } },
    performance: { workingSets: [{ r: '8' }, { r: '8' }] },
    unit: 'kg',
  });
  assert.equal(weighted, '20 kg × 8, 8');
  const lbWeighted = formatProgressionSource({
    progression: { mode: 'reps', loadMode: 'weighted', evidence: { weight: 20 } },
    performance: { workingSets: [{ r: '8' }] },
    unit: 'lbs',
  });
  assert.equal(lbWeighted, '44.1 lbs × 8');
  const bodyweight = formatProgressionSource({
    progression: { mode: 'reps', loadMode: 'bodyweight' },
    performance: { workingSets: [
      { w: '', r: '12', loadMode: 'bodyweight', bw: true },
      { w: '', r: '12', loadMode: 'bodyweight', bw: true },
    ] },
  });
  assert.equal(bodyweight, '12, 12 reps');
  assert.doesNotMatch(bodyweight, /0 kg/);
  const timed = formatProgressionSource({
    progression: { mode: 'time', loadMode: 'bodyweight' },
    performance: { workingSets: [
      { mode: 'time', sec: 45, w: '' },
      { mode: 'time', sec: 45, w: '' },
    ] },
  });
  assert.equal(timed, '45, 45 sec');
  const carry = formatProgressionSource({
    progression: { mode: 'distance', loadMode: 'weighted', evidence: { topWeight: 20 } },
    performance: { weight: 20, workingSets: [
      { mode: 'distance', dist: 40, w: '20' },
      { mode: 'distance', dist: 40, w: '20' },
    ] },
  });
  assert.equal(carry, '20 kg × 40, 40 m');
  const assisted = formatProgressionSource({
    progression: { mode: 'reps', loadMode: 'assisted', evidence: { assistKg: 20 } },
    performance: { workingSets: [
      { w: '', r: '8', loadMode: 'assisted', assistKg: '20', band: 'M' },
      { w: '', r: '8', loadMode: 'assisted', assistKg: '20', band: 'M' },
    ] },
  });
  assert.equal(assisted, 'Assist 20 kg × 8, 8');
});
