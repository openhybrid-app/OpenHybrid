// =============================================================================
// 0.41.1 — independent warm-up/working rest preferences and final-set rest
// suppression.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REST_TIERS, resolveRestDuration } from '../js/workout/rest-duration.js';
import { isFinalSessionWorkingSet } from '../js/workout/session-progress.js';
import { settingsEntry, validateSettingValue, settingSummary } from '../js/settings/registry.js';

const tiers = { ...DEFAULT_REST_TIERS, warmup: 45, compound: 180, accessory: 120, isolation: 90 };

test('warm-up rest preference is independent of working-set plan and per-exercise overrides', () => {
  const common = {
    liftName: 'Barbell Bench Press',
    restTiers: tiers,
    restOverrides: { 'Barbell Bench Press': 210 },
  };
  // Warm-up rows use the warm-up tier alone, even when a plan or exercise
  // working-set override would otherwise apply.
  assert.equal(resolveRestDuration({ ...common, setType: 'W', planRestSec: 120 }), 45);
  // Working rows keep the existing precedence: per-set > plan > override > tier/RPE.
  assert.equal(resolveRestDuration({ ...common, setType: '', planRestSec: 120 }), 120);
  assert.equal(resolveRestDuration({ ...common, setType: '' }), 210);
  assert.equal(resolveRestDuration({ ...common, liftName: 'Biceps Curl', setType: '' }), 90);
  // Warming up can be disabled without disabling working-set rest.
  assert.equal(resolveRestDuration({ ...common, setType: 'W', restTiers: { ...tiers, warmup: 0 } }), 0);
  assert.equal(resolveRestDuration({ ...common, setType: '', restTiers: { ...tiers, warmup: 0 } }), 210);
  // An explicit per-set rest still wins for the row it belongs to.
  assert.equal(resolveRestDuration({ ...common, setType: 'W', setRestSec: 75 }), 75);
  assert.equal(resolveRestDuration({ ...common, setType: '', setRestSec: 0 }), 0);
});

test('final-set rest suppression only triggers on the session’s last remaining working set', () => {
  const working = { c: true, w: '100', r: '5' };
  const done = (w = '100', r = '5') => ({ c: true, w, r });
  const pending = { w: '', r: '', c: false };
  const dayLifts = {
    'Barbell Bench Press': [done('100', '5'), done('100', '5')],
    'Barbell Back Squat': [done('112.5', '5'), pending],
  };
  assert.equal(isFinalSessionWorkingSet({
    dayLifts, liftName: 'Barbell Bench Press', setIndex: 0, set: working,
  }), false, 'another bench set and squat set remain');
  // Complete the bench set and the remaining squat row: now the session is done.
  dayLifts['Barbell Back Squat'][1] = { c: true, w: '112.5', r: '5' };
  assert.equal(isFinalSessionWorkingSet({
    dayLifts, liftName: 'Barbell Back Squat', setIndex: 1, set: dayLifts['Barbell Back Squat'][1],
  }), true);
  // The athlete preference can restore a final rest.
  assert.equal(isFinalSessionWorkingSet({
    dayLifts, liftName: 'Barbell Back Squat', setIndex: 1,
    set: dayLifts['Barbell Back Squat'][1], suppressFinalSetRest: false,
  }), false);
  // Warm-up and drop rows never trigger final-set suppression.
  const withWarm = {
    'Barbell Bench Press': [done('100', '5')],
    'Barbell Back Squat': [done('112.5', '5')],
  };
  assert.equal(isFinalSessionWorkingSet({
    dayLifts: withWarm, liftName: 'Barbell Bench Press', setIndex: 0,
    set: { c: true, w: '60', r: '8', type: 'W' },
  }), false);
  assert.equal(isFinalSessionWorkingSet({
    dayLifts: withWarm, liftName: 'Barbell Bench Press', setIndex: 0,
    set: { c: true, w: '80', r: '8', type: 'D' },
  }), false);
  // Structured parent rows count once through the working-set owner.
  const structuredOnly = {
    'Dumbbell One Arm Lunge': [{
      class: 'drop', shape: 'reps', loadMode: 'weighted', c: true,
      segments: [{ w: '20', r: '10', c: true }, { w: '15', r: '8', c: true }],
    }],
  };
  assert.equal(isFinalSessionWorkingSet({
    dayLifts: structuredOnly, liftName: 'Dumbbell One Arm Lunge', setIndex: 0,
    set: structuredOnly['Dumbbell One Arm Lunge'][0],
  }), true);
  // Incomplete sessions never report final.
  assert.equal(isFinalSessionWorkingSet({
    dayLifts: { 'Barbell Bench Press': [pending] }, liftName: 'Barbell Bench Press', setIndex: 0, set: pending,
  }), false);
});

test('settings registry exposes final-set rest suppression on by default and validates its toggle', () => {
  const entry = settingsEntry('suppressFinalSetRest');
  assert.ok(entry);
  assert.equal(entry.type, 'toggle');
  assert.equal(entry.default, true);
  assert.equal(entry.group, 'training');
  assert.equal(entry.page, 'training.workout');
  assert.deepEqual(validateSettingValue(entry, true), { ok: true });
  assert.deepEqual(validateSettingValue(entry, false), { ok: true });
  assert.equal(validateSettingValue(entry, 'yes').ok, false);
  assert.equal(settingSummary(entry, { settings: {} }), 'On');
  assert.equal(settingSummary(entry, { settings: { suppressFinalSetRest: false } }), 'Off');
  assert.equal(entry.enabledWhen({ settings: { restTimerEnabled: false } }).ok, false);
  assert.equal(entry.enabledWhen({ settings: { restTimerEnabled: true } }).ok, true);
});
