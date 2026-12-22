// ==========================================
// EXERCISE SWAP TEST (tests/exercise_swap.test.js)
// B3 — in-session exercise swap. Two pure pieces: the substitution engine
// (same movement pattern, equipment-filtered) and the re-key operation that
// carries the prescribed target + logged sets across. Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSubstitutions, classifyMovement } from '../js/workout/substitutions.js';
import {
  activeSessionLiftNames, applyExerciseAlternative, applyExerciseSwap,
  validateExerciseSubstitution,
} from '../js/workout-order.js';

// ── Substitution engine ───────────────────────────────────────────────────────

test('classifies exercises into movement patterns', () => {
  assert.equal(classifyMovement('Back Squat'), 'squat');
  assert.equal(classifyMovement('Barbell Row'), 'hpull');
  assert.equal(classifyMovement('Standing OHP'), 'vpush');
  assert.equal(classifyMovement('Romanian Deadlift'), 'hinge');
  assert.equal(classifyMovement('Hammer Curl'), 'biceps');
  assert.equal(classifyMovement('Made-up nonsense'), null);
});

test('suggests same-pattern swaps and never the original', () => {
  const subs = getSubstitutions('Back Squat', { barbell: true, rack: true, dumbbells: true });
  assert.ok(subs.length > 0);
  assert.ok(subs.every(s => s.pattern === 'squat'));
  assert.ok(!subs.some(s => s.name === 'Back Squat'), 'excludes the original');
});

test('hip thrust swaps stay glute-dominant instead of offering deadlifts', () => {
  const subs = getSubstitutions('Barbell Hip Thrust', { barbell: true, rack: true, dumbbells: true, cables: true, bands: true });
  assert.ok(subs.length > 0);
  assert.ok(subs.every((s) => s.pattern === 'hip_extension'));
  assert.ok(!subs.some((s) => /deadlift/i.test(s.name)), 'deadlift is not a hip-thrust substitute');
});

test('filters by available equipment', () => {
  // No barbell/rack, only bodyweight → barbell squats must drop out, Bodyweight Squat stays.
  const subs = getSubstitutions('Back Squat', { dumbbells: false });
  const names = subs.map(s => s.name);
  assert.ok(!names.includes('Front Squat'), 'barbell squat filtered out without a barbell');
  assert.ok(names.includes('Bodyweight Squat'), 'bodyweight option always offered');
});

test('unknown equipment map does not over-filter (offers everything)', () => {
  const subs = getSubstitutions('Bench Press', {}); // empty = unknown
  assert.ok(subs.length >= 3);
});

// ── The re-key operation ──────────────────────────────────────────────────────

function dayWithLoggedSquat() {
  return {
    lifts: { mon: {
      'Back Squat': [{ w: 100, r: 5, c: true, tw: 100, tr: 5 }, { w: '', r: '', c: false, tw: 100, tr: 5 }],
      'Bench Press': [{ w: 80, r: 5, c: false }],
    } },
    liftOrder: { mon: ['Back Squat', 'Bench Press'] },
    liftMeta: { mon: { 'Back Squat': { groupId: 'A' } } },
  };
}

function dayWithUnstartedSquat() {
  return {
    lifts: { mon: {
      'Back Squat': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
      'Bench Press': [{ w: 80, r: 5, c: false }],
    } },
    liftOrder: { mon: ['Back Squat', 'Bench Press'] },
    liftMeta: { mon: { 'Back Squat': { groupId: 'A', plannedSets: 2 } } },
  };
}

test('a completed set blocks the swap instead of relabelling performed work', () => {
  const wd = dayWithLoggedSquat();
  const before = JSON.stringify(wd.lifts.mon['Back Squat']);
  const res = applyExerciseSwap(wd, 'mon', 'Back Squat', 'Goblet Squat');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'logged-work');
  assert.equal(res.loggedSets, 1);
  assert.equal(JSON.stringify(wd.lifts.mon['Back Squat']), before, 'performed sets stay under the original exercise');
  assert.ok(!wd.lifts.mon['Goblet Squat'], 'no replacement key was created');
});

test('the substitution validator reports reasons without mutating the day', () => {
  const wd = dayWithUnstartedSquat();
  const before = JSON.stringify(wd);
  assert.equal(validateExerciseSubstitution(wd, 'mon', 'Back Squat', 'Goblet Squat').ok, true);
  assert.equal(validateExerciseSubstitution(wd, 'mon', 'Back Squat', 'Squat').reason, 'noop');
  assert.equal(validateExerciseSubstitution(wd, 'mon', 'Back Squat', 'Bench Press').reason, 'duplicate');
  assert.equal(validateExerciseSubstitution(wd, 'mon', 'Back Squat', '__proto__').reason, 'missing');
  assert.equal(validateExerciseSubstitution(wd, 'mon', 'Ghost Lift', 'Goblet Squat').reason, 'missing');
  assert.equal(JSON.stringify(wd), before, 'validation never writes the day');
});

test('the substitution validator exposes logged work only in swap mode', () => {
  const wd = dayWithLoggedSquat();
  const swap = validateExerciseSubstitution(wd, 'mon', 'Back Squat', 'Goblet Squat', { mode: 'swap' });
  assert.equal(swap.ok, false);
  assert.equal(swap.reason, 'logged-work');
  assert.equal(swap.loggedSets, 1);
  assert.equal(validateExerciseSubstitution(wd, 'mon', 'Back Squat', 'Goblet Squat', { mode: 'alternative' }).ok, true);
});

test('a completed warm-up is performed identity too and blocks the swap', () => {
  const wd = {
    lifts: { mon: {
      'Back Squat': [{ w: '60', r: '5', c: true, type: 'W' }, { w: '', r: '', c: false }],
    } },
    liftOrder: { mon: ['Back Squat'] },
    liftMeta: { mon: {} },
  };
  const res = applyExerciseSwap(wd, 'mon', 'Back Squat', 'Goblet Squat');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'logged-work');
  assert.ok(wd.lifts.mon['Back Squat'], 'the completed warm-up stays with its exercise');
});

test('swap preserves the unstarted exercise position in the day', () => {
  const wd = dayWithUnstartedSquat();
  const res = applyExerciseSwap(wd, 'mon', 'Back Squat', 'Goblet Squat');
  assert.equal(res.ok, true);
  assert.equal(res.setCount, 2, 'the set count carries');
  assert.deepEqual(wd.liftOrder.mon, ['Goblet Squat', 'Bench Press'], 'stays first, Bench unaffected');
});

test('swap keeps its position even when no liftOrder was stored', () => {
  const wd = {
    lifts: { mon: {
      'Back Squat': [{ w: '', r: '', c: false }],
      'Bench Press': [{ w: '', r: '', c: false }],
      Row: [{ w: '', r: '', c: false }],
    } },
  };
  applyExerciseSwap(wd, 'mon', 'Back Squat', 'Goblet Squat');
  assert.deepEqual(wd.liftOrder.mon, ['Goblet Squat', 'Bench Press', 'Row']);
});

test('swap keeps structural meta and records the replaced blueprint slot', () => {
  const wd = dayWithUnstartedSquat();
  applyExerciseSwap(wd, 'mon', 'Back Squat', 'Goblet Squat');
  assert.equal(wd.liftMeta.mon['Goblet Squat']?.groupId, 'A');
  assert.equal(wd.liftMeta.mon['Goblet Squat']?.plannedSets, 2);
  assert.equal(wd.liftMeta.mon['Goblet Squat']?.origin, 'swap');
  assert.equal(wd.liftMeta.mon['Goblet Squat']?.replaces, 'Back Squat');
  assert.ok(!wd.liftMeta.mon['Back Squat']);
});

test('swap keeps compatible rep drafts but never reuses the prior load or role', () => {
  const wd = {
    lifts: { mon: {
      'Back Squat': [{
        w: '100', r: '8', c: false, tw: '100', tr: '8', basis: 'total',
        loadMode: 'weighted', role: 'repmax', roleReps: 8,
        rpe: 9, rir: 1, failure: true, type: 'F',
      }],
    } },
    liftOrder: { mon: ['Back Squat'] },
    liftMeta: { mon: {} },
  };
  const res = applyExerciseSwap(wd, 'mon', 'Back Squat', 'Goblet Squat', null, {
    oldMode: 'reps', newMode: 'reps',
  });
  assert.equal(res.ok, true);
  const moved = wd.lifts.mon['Goblet Squat'][0];
  assert.equal(moved.r, '8', 'a compatible rep draft may carry');
  assert.equal(moved.w, '', 'the old load is not reused for a different exercise');
  assert.equal(moved.tw, undefined);
  assert.equal(moved.tr, undefined);
  assert.equal(moved.basis, undefined);
  assert.equal(moved.loadMode, undefined);
  assert.equal(moved.role, undefined);
  assert.equal(moved.roleReps, undefined);
  assert.equal(moved.rpe, undefined);
  assert.equal(moved.rir, undefined);
  assert.equal(moved.failure, undefined);
  assert.equal(moved.type, undefined);
  assert.equal(moved.c, false);
});

test('swap to a carry resets incompatible rep targets', () => {
  const wd = {
    lifts: { mon: {
      'Back Squat': [{ w: '100', r: '5', c: false, tw: '100', tr: '5' }],
    } },
    liftOrder: { mon: ['Back Squat'] },
    liftMeta: { mon: {} },
  };
  const res = applyExerciseSwap(wd, 'mon', 'Back Squat', 'Farmer Carry', null, {
    oldMode: 'reps', newMode: 'distance',
  });
  assert.equal(res.ok, true);
  assert.equal(res.resetCount, 1);
  const moved = wd.lifts.mon['Farmer Carry'][0];
  assert.deepEqual(moved, { w: '', r: '', c: false }, 'no rep or load target survives into a carry');
});

test('swap from a carry resets an incompatible distance draft', () => {
  const wd = {
    lifts: { mon: {
      'Farmer Carry': [{ w: '40', dist: '40', c: false, mode: 'distance' }],
    } },
    liftOrder: { mon: ['Farmer Carry'] },
    liftMeta: { mon: {} },
  };
  const res = applyExerciseSwap(wd, 'mon', 'Farmer Carry', 'Back Squat', null, {
    oldMode: 'distance', newMode: 'reps',
  });
  assert.equal(res.ok, true);
  assert.deepEqual(wd.lifts.mon['Back Squat'][0], { w: '', r: '', c: false });
});

test('refuses to clobber an exercise already in the session', () => {
  const wd = dayWithUnstartedSquat();
  const res = applyExerciseSwap(wd, 'mon', 'Back Squat', 'Bench Press');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'duplicate');
  assert.ok(wd.lifts.mon['Back Squat'], 'original untouched on refusal');
});

test('no-ops on a missing source, identical name or canonical alias', () => {
  const wd = dayWithUnstartedSquat();
  assert.equal(applyExerciseSwap(wd, 'mon', 'Ghost Lift', 'X').reason, 'missing');
  assert.equal(applyExerciseSwap(wd, 'mon', 'Back Squat', 'Back Squat').reason, 'noop');
  assert.equal(applyExerciseSwap(wd, 'mon', 'Back Squat', 'Squat').reason, 'noop',
    'the catalogue alias is the same exercise, not a substitute');
});

test('refuses unsafe record keys at the substitution boundary', () => {
  const wd = dayWithUnstartedSquat();
  const proto = Object.getPrototypeOf(wd.lifts.mon);
  for (const unsafe of ['__proto__', 'constructor', 'prototype']) {
    assert.equal(applyExerciseSwap(wd, 'mon', 'Back Squat', unsafe).ok, false, unsafe);
    assert.equal(applyExerciseAlternative(wd, 'mon', 'Back Squat', unsafe).ok, false, unsafe);
    assert.equal(applyExerciseSwap(wd, 'mon', unsafe, 'Goblet Squat').ok, false, unsafe);
  }
  assert.equal(Object.getPrototypeOf(wd.lifts.mon), proto, 'the day map prototype was not replaced');
  assert.ok(wd.lifts.mon['Back Squat'], 'the source is untouched');
});

test('adding an alternative keeps every performed set under its original exercise', () => {
  const wd = dayWithLoggedSquat();
  const before = JSON.stringify(wd.lifts.mon['Back Squat']);
  const res = applyExerciseAlternative(wd, 'mon', 'Back Squat', 'Cable Chest Fly');
  assert.equal(res.ok, true);
  assert.equal(res.addedSets, 1, 'one remaining unlogged source row');
  assert.equal(JSON.stringify(wd.lifts.mon['Back Squat']), before, 'original work is byte-identical');
  assert.deepEqual(wd.lifts.mon['Cable Chest Fly'], [{ w: '', r: '', c: false }]);
  assert.deepEqual(wd.liftOrder.mon, ['Back Squat', 'Cable Chest Fly', 'Bench Press'],
    'the alternative sits beside the source, without moving unrelated work');
  assert.deepEqual(wd.liftMeta.mon['Cable Chest Fly'], {
    origin: 'alternative', alternativeFor: 'Back Squat', plannedSets: 1,
  });
});

test('an alternative refuses a duplicate or canonical-alias name', () => {
  const wd = dayWithLoggedSquat();
  assert.equal(applyExerciseAlternative(wd, 'mon', 'Back Squat', 'Bench Press').reason, 'duplicate');
  assert.equal(applyExerciseAlternative(wd, 'mon', 'Back Squat', 'Squat').reason, 'noop');
  assert.ok(!wd.lifts.mon['Squat']);
});

test('the active logger keeps alternatives alongside the planned and performed work', () => {
  const week = {
    lifts: { mon: {
      'Back Squat': [{ c: true, w: '100', r: '5' }],
      'Cable Chest Fly': [{ c: false, w: '', r: '' }],
      Bench: [{ c: false, w: '', r: '5' }],
    } },
    liftOrder: { mon: ['Back Squat', 'Cable Chest Fly', 'Bench'] },
    liftMeta: { mon: {
      'Back Squat': { origin: 'swap', replaces: 'Squat' },
      'Cable Chest Fly': { origin: 'alternative', alternativeFor: 'Back Squat' },
    } },
  };
  assert.deepEqual(
    activeSessionLiftNames(week, 'mon', { lifts: ['Squat', 'Bench'] }),
    ['Back Squat', 'Cable Chest Fly', 'Bench'],
  );
});

test('active logger quarantines trailing completed exercises leaked from an older workout', () => {
  const week = {
    lifts: { mon: {
      Squat: [{ c: false, w: '', r: '5' }],
      Bench: [{ c: false, w: '', r: '5' }],
      'Romanian Deadlift': [{ c: true, w: '120', r: '5' }],
      'Calf Raise': [{ c: true, w: '60', r: '12' }],
    } },
    liftOrder: { mon: ['Squat', 'Bench', 'Romanian Deadlift', 'Calf Raise'] },
    liftMeta: { mon: {} },
  };
  assert.deepEqual(
    activeSessionLiftNames(week, 'mon', { lifts: ['Squat', 'Bench'] }),
    ['Squat', 'Bench'],
  );
  assert.equal(week.lifts.mon['Romanian Deadlift'][0].w, '120');
});

test('active logger keeps explicit additions and swaps', () => {
  const week = {
    lifts: { mon: {
      'Front Squat': [{ c: false, w: '', r: '5' }],
      Bench: [{ c: false, w: '', r: '5' }],
      Curl: [{ c: false, w: '', r: '10' }],
    } },
    liftOrder: { mon: ['Front Squat', 'Bench', 'Curl'] },
    liftMeta: { mon: { 'Front Squat': { origin: 'swap' }, Curl: { origin: 'added' } } },
  };
  assert.deepEqual(
    activeSessionLiftNames(week, 'mon', { lifts: ['Squat', 'Bench'] }),
    ['Front Squat', 'Bench', 'Curl'],
  );
});

// ── C4c neighbourDay (swipe between days) ─────────────────────────────────────
import { neighborDay } from '../js/workout-order.js';

test('neighborDay walks the day list and stops at the ends', () => {
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  assert.equal(neighborDay(days, 'wed', 1), 'thu');
  assert.equal(neighborDay(days, 'wed', -1), 'tue');
  assert.equal(neighborDay(days, 'sun', 1), null, 'no wrap past the last day');
  assert.equal(neighborDay(days, 'mon', -1), null, 'no wrap before the first day');
  assert.equal(neighborDay(days, 'nope', 1), null);
});
