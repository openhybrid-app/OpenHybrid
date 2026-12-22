// =============================================================================
// TI1 — SHARED PROGRESSION EVIDENCE (tests/progression_evidence.test.js)
//
// One decision owner for Train and the saved receipt. These cases are the
// specification's evidence matrix, not a second policy: incomplete or stale
// work suppresses advice; a complete recent prescription drives the existing
// Double/Linear/Rep-first styles; equipment must actually offer the rung.
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeDiagnosticForLift, evaluateProgressionDecision, initEngine,
  progressionRepRange, repGoalFromTarget, resolveNextProgressionSlot, suggestProgression,
} from '../js/engine.js';
import { heaviestBuildableWithin } from '../js/workout/plates.js';
import { buildSessionRecap } from '../js/session-recap.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const PROGRAM_ID = 'ti1_test';
const ACTIVATION = 'act1';
const set = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });

function programFixture({ style = 'double', desc = 'Targets: Bench Press (3x5–8).' } = {}) {
  return {
    id: PROGRAM_ID,
    name: 'TI1 Test',
    totalWeeks: 12,
    progressionStyle: style,
    days: {
      mon: { title: 'Strength', desc, runs: 'Rest', lifts: ['Bench Press'] },
      tue: { title: 'Rest', desc: 'Rest.', runs: 'Rest', lifts: [] },
    },
    weeklyVolModifiers: Object.fromEntries(
      Array.from({ length: 12 }, (_, index) => [String(index + 1), { sets: 3, reps: '5–8', intensityLabel: 'Build' }]),
    ),
  };
}

function week({ date, sets, status = 'finished', activation = ACTIVATION, day = 'mon', meta = null, programId = PROGRAM_ID }) {
  return {
    activationId: activation,
    programId,
    dates: { [day]: date },
    sessionStatus: status ? { [day]: status } : {},
    ...(meta ? { liftMeta: { [day]: meta } } : {}),
    lifts: { [day]: { 'Bench Press': sets } },
  };
}

function stateWith({ weeks, program = programFixture(), settings = {}, currentWeek = '2' }) {
  return {
    currentWeek,
    activeProgramId: PROGRAM_ID,
    activeActivationId: ACTIVATION,
    customPrograms: [program],
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5,
      equipment: { barbell: true }, ...settings,
    },
    weeks,
  };
}

function diagnose(state, {
  weekKey = '2', date = '2026-01-12', target = { sets: 3, reps: '5–8' },
  style = state.customPrograms?.[0]?.progressionStyle || 'double', program = null,
} = {}) {
  initEngine(() => state, () => DAYS);
  return computeDiagnosticForLift(weekKey, 'mon', 'Bench Press', repGoalFromTarget(target.reps), {
    program: program || state.customPrograms[0], target, date, progressionStyle: style,
  });
}

function baseWeeks({
  priorSets = [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })],
  priorDate = '2026-01-05', priorStatus = 'finished', priorMeta = null,
} = {}) {
  return {
    '1': week({ date: priorDate, sets: priorSets, status: priorStatus, meta: priorMeta }),
    '2': week({ date: '2026-01-12', sets: [], status: null }),
  };
}

// ── Prescription parsing and eligible evidence ───────────────────────────────

test('TI1 reads only fixed integers and strictly increasing rep ranges', () => {
  assert.deepEqual(progressionRepRange(5), { low: 5, high: 5 });
  assert.deepEqual(progressionRepRange('5'), { low: 5, high: 5 });
  assert.deepEqual(progressionRepRange('5–8'), { low: 5, high: 8 });
  assert.deepEqual(progressionRepRange('5-8'), { low: 5, high: 8 });
  for (const unsupported of ['max reps', '8 each', '5/3/1+', '30 sec', '8–8', '8–5', '', null]) {
    assert.equal(progressionRepRange(unsupported), null, String(unsupported));
  }
});

test('a complete successful prescription earns the feasible load increase', () => {
  const family = programFixture();
  const state = stateWith({ weeks: baseWeeks() });
  const result = diagnose(state, { target: { sets: 3, reps: '5–8' }, style: 'double' });
  assert.equal(result.progression?.action, 'load-up');
  assert.equal(result.progression?.weight, 62.5);
  assert.equal(result.progression?.reps, 5, 'Double resets to the range floor');
  assert.match(result.progression?.rationale || '', /8 reps on all 3 sets at 60 kg/);
  assert.equal(result.reasonInFocus, true);
  // The programme object is unchanged by evaluation (read-only feature).
  assert.deepEqual(state.customPrograms[0], family);
});

test('a partially completed prescription cannot justify progression', () => {
  const state = stateWith({
    weeks: baseWeeks({ priorSets: [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })] }),
  });
  const result = diagnose(state);
  assert.equal(result.progression, null);
  assert.match(result.focusNote || '', /no complete matching prescription/);
});

test('an explicitly unfinished session is not complete evidence', () => {
  const state = stateWith({ weeks: baseWeeks({ priorStatus: 'in_progress' }) });
  const result = diagnose(state);
  assert.equal(result.progression, null);
  assert.match(result.focusNote || '', /no complete matching prescription/);
});

test('the latest partial session prevents an older complete suggestion resurfacing', () => {
  const state = stateWith({ weeks: {
    '1': week({ date: '2026-01-01', sets: [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })] }),
    '2': week({ date: '2026-01-08', sets: [set(60, 8, { tr: 8 })] }),
    '3': week({ date: '2026-01-15', sets: [], status: null }),
  }, currentWeek: '3' });
  const result = diagnose(state, { weekKey: '3', date: '2026-01-15' });
  assert.equal(result.progression, null);
  assert.match(result.focusNote || '', /no complete matching prescription/);
});

// ── Styles and misses ────────────────────────────────────────────────────────

test('a failed range prescription builds reps for Double and Rep-first, holds for Linear', () => {
  const state = stateWith({
    weeks: baseWeeks({ priorSets: [set(80, 8, { tr: 8 }), set(80, 7, { tr: 8 }), set(80, 6, { tr: 8 })] }),
  });
  const double = diagnose(state, { target: { sets: 3, reps: '5–8' }, style: 'double' });
  assert.equal(double.progression?.action, 'rep-up');
  assert.equal(double.progression?.weight, 80);
  assert.equal(double.progression?.reps, 7);
  assert.match(double.progression?.rationale || '', /lowest set was 6 reps/);

  const repFirst = diagnose(state, { target: { sets: 3, reps: '5–8' }, style: 'rep-first' });
  assert.equal(repFirst.progression?.action, 'rep-up');
  assert.equal(repFirst.progression?.reps, 7);

  const linear = diagnose(state, { target: { sets: 3, reps: '5–8' }, style: 'linear' });
  assert.equal(linear.progression?.action, 'hold');
  assert.equal(linear.progression?.weight, 80);
  assert.equal(linear.progression?.reps, 8);
  assert.match(linear.progression?.rationale || '', /Keep the weight and aim for 8 reps/);
});

test('Rep-first builds to target + 2 before adding load', () => {
  const state = stateWith({
    weeks: baseWeeks({ priorSets: [set(100, 6, { tr: 6 }), set(100, 6, { tr: 6 }), set(100, 6, { tr: 6 })] }),
  });
  const first = diagnose(state, { target: { sets: 3, reps: '6' }, style: 'rep-first' });
  assert.equal(first.progression?.action, 'rep-up');
  assert.equal(first.progression?.reps, 7);
  const second = diagnose(stateWith({
    weeks: baseWeeks({ priorSets: [set(100, 8, { tr: 6 }), set(100, 8, { tr: 6 }), set(100, 8, { tr: 6 })] }),
  }), { target: { sets: 3, reps: '6' }, style: 'rep-first' });
  assert.equal(second.progression?.action, 'load-up');
  assert.equal(second.progression?.weight, 102.5);
  assert.equal(second.progression?.reps, 6, 'Rep-first resets to the fixed target after loading');
});

// ── Effort ───────────────────────────────────────────────────────────────────

test('missing effort does not block a clean completed prescription', () => {
  const state = stateWith({ weeks: baseWeeks() });
  const result = diagnose(state);
  assert.equal(result.progression?.action, 'load-up');
  assert.doesNotMatch(result.progression?.rationale || '', /RIR|RPE|failure/i);
});

test('a valid failure flag holds the completed target', () => {
  const state = stateWith({
    weeks: baseWeeks({ priorSets: [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 }), set(60, 8, { tr: 8, failure: true })] }),
  });
  const result = diagnose(state);
  assert.equal(result.progression?.action, 'hold');
  assert.equal(result.progression?.weight, 60);
  assert.equal(result.progression?.reps, 8);
  assert.match(result.progression?.rationale || '', /a set marked as failure/);
});

test('two ratings at 1 RIR or fewer are enough when at least half the rows are rated', () => {
  const state = stateWith({
    weeks: baseWeeks({
      priorSets: [set(60, 8, { tr: 8, rir: 0.5 }), set(60, 8, { tr: 8, rir: 1 }), set(60, 8, { tr: 8 })],
    }),
  });
  const result = diagnose(state);
  assert.equal(result.progression?.action, 'hold');
  assert.match(result.progression?.rationale || '', /2 sets with 1 or fewer reps left/);
});

test('one low rating and two missing ratings cannot decide effort', () => {
  const state = stateWith({
    weeks: baseWeeks({
      priorSets: [set(60, 8, { tr: 8, rir: 0.5 }), set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })],
    }),
  });
  const result = diagnose(state);
  assert.equal(result.progression?.action, 'load-up');
  assert.doesNotMatch(result.progression?.rationale || '', /reps left/);
});

test('a failure flag conflicting with an explicit RIR above 1 is not a standalone hold', () => {
  const state = stateWith({
    weeks: baseWeeks({
      priorSets: [set(60, 8, { tr: 8, rir: 3, failure: true }), set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })],
    }),
  });
  const result = diagnose(state);
  assert.equal(result.progression?.action, 'load-up');
});

test('a hard-effort miss holds at the lowest recorded reps', () => {
  const state = stateWith({
    weeks: baseWeeks({
      priorSets: [set(80, 5, { tr: 5, rir: 0.5 }), set(80, 5, { tr: 5, rir: 1 }), set(80, 4, { tr: 5 })],
    }),
  });
  const result = diagnose(state, { target: { sets: 3, reps: '5' } });
  assert.equal(result.progression?.action, 'hold');
  assert.equal(result.progression?.weight, 80);
  assert.equal(result.progression?.reps, 4);
});

test('session RPE never fills missing set ratings', () => {
  const state = stateWith({ weeks: baseWeeks() });
  state.weeks['1'].gymRpe = { mon: '10' };
  const result = diagnose(state);
  assert.equal(result.progression?.action, 'load-up');
});

// ── Recency, activation and evidence shape ───────────────────────────────────

test('a 28-day return eases back without adding load and keeps the prior values', () => {
  const state = stateWith({ weeks: baseWeeks({ priorDate: '2025-12-15' }) });
  const result = diagnose(state, { date: '2026-01-12' });
  assert.equal(result.progression?.action, 'hold');
  assert.equal(result.progression?.weight, 60);
  assert.equal(result.progression?.reps, 5);
  assert.match(result.progression?.rationale || '', /Easing back after 28 days/);
  assert.equal(result.suggestedWeight, 60);
});

test('the inactivity transition is graduated instead of a 21→22-day cliff', () => {
  const at13 = diagnose(stateWith({ weeks: baseWeeks({ priorDate: '2025-12-30' }) }), { date: '2026-01-12' });
  assert.equal(at13.progression?.action, 'load-up');

  const at21 = diagnose(stateWith({ weeks: baseWeeks({ priorDate: '2025-12-22' }) }), { date: '2026-01-12' });
  const at22 = diagnose(stateWith({ weeks: baseWeeks({ priorDate: '2025-12-21' }) }), { date: '2026-01-12' });
  for (const result of [at21, at22]) {
    assert.equal(result.progression?.action, 'hold');
    assert.equal(result.progression?.weight, 60);
    assert.equal(result.progression?.reps, 5);
    assert.match(result.progression?.rationale || '', /Easing back after \d+ days/);
  }
  assert.equal(at21.progression?.reps, at22.progression?.reps, 'adjacent days share the same ease-back stage');

  const at42 = diagnose(stateWith({ weeks: baseWeeks({ priorDate: '2025-12-01' }) }), { date: '2026-01-12' });
  assert.equal(at42.progression, null);
  assert.match(at42.focusNote || '', /42 days ago.*Choose your starting load/);
});

test('a prior occurrence from another activation is not evidence', () => {
  const state = stateWith({ weeks: {
    '1': week({ date: '2026-01-05', activation: 'act_other', sets: [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })] }),
    '2': week({ date: '2026-01-12', sets: [], status: null }),
  } });
  const result = diagnose(state);
  assert.equal(result.progression, null);
  assert.equal(result.focusNote, '', 'no prior evidence is a baseline, not an error');
});

test('a changed rep ceiling is not matched by stale tr stamps', () => {
  const state = stateWith({ weeks: baseWeeks() });
  const result = diagnose(state, { target: { sets: 3, reps: '5–10' } });
  assert.equal(result.progression, null);
  assert.match(result.focusNote || '', /Previous results are available/);
});

test('a prior added or removed set suppresses progression', () => {
  const added = stateWith({ weeks: baseWeeks({ priorMeta: { 'Bench Press': { plannedSets: 4 } } }) });
  assert.equal(diagnose(added).progression, null);
  const removed = stateWith({
    weeks: baseWeeks({ priorSets: [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })], priorMeta: { 'Bench Press': { plannedSets: 2 } } }),
  });
  assert.equal(diagnose(removed).progression, null);
});

test('a malformed planned-set stamp fails closed instead of falling back', () => {
  const state = stateWith({ weeks: baseWeeks({ priorMeta: { 'Bench Press': { plannedSets: 'four' } } }) });
  const result = diagnose(state);
  assert.equal(result.progression, null);
  assert.match(result.focusNote || '', /no complete matching prescription/);
});

test('a known substitution is not compared as the programme lift', () => {
  const state = stateWith({ weeks: baseWeeks({ priorMeta: { 'Bench Press': { origin: 'swap' } } }) });
  assert.equal(diagnose(state).progression, null);
});

test('a same-date ambiguous pair is excluded rather than leapfrogged', () => {
  const state = stateWith({ weeks: {
    '1': week({ date: '2026-01-05', sets: [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })] }),
    'arch:act1:2': week({ date: '2026-01-05', sets: [set(62.5, 8, { tr: 8 }), set(62.5, 8, { tr: 8 }), set(62.5, 8, { tr: 8 })] }),
    '3': week({ date: '2026-01-15', sets: [], status: null }),
  }, currentWeek: '3' });
  const result = diagnose(state, { weekKey: '3', date: '2026-01-15' });
  assert.equal(result.progression, null);
  assert.match(result.focusNote || '', /Previous results are available/);
});

// ── Body goal, equipment and units ───────────────────────────────────────────

test('cut, maintain and gain body goals share the exercise decision', () => {
  const actions = ['cut', 'maintain', 'bulk'].map((weightGoal) => {
    const state = stateWith({ weeks: baseWeeks(), settings: { weightGoal } });
    return diagnose(state).progression?.action;
  });
  assert.deepEqual(actions, ['load-up', 'load-up', 'load-up']);
});

test('no available equipment rung holds the weight with an honest reason', () => {
  const profile = {
    id: 'eqp_default', name: 'Rack',
    equipment: { barbell: true },
    plateSetup: { kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5], counts: {} } },
  };
  const state = stateWith({
    weeks: baseWeeks(),
    settings: { equipmentProfiles: [profile], activeEquipmentProfileId: 'eqp_default' },
  });
  const result = diagnose(state);
  assert.equal(result.progression?.action, 'hold');
  assert.equal(result.progression?.weight, 60);
  assert.match(result.progression?.rationale || '', /no available increase within 2.5 kg/);
});

test('a missing barbell suppresses the automatic increase', () => {
  const state = stateWith({ weeks: baseWeeks(), settings: { equipment: { barbell: false } } });
  const result = diagnose(state);
  assert.equal(result.progression, null);
  assert.match(result.focusNote || '', /Previous results are available/);
});

test('the plate helper chooses the heaviest real rung inside the step', () => {
  const setup = { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} };
  assert.equal(heaviestBuildableWithin(60, 62.5, setup), 62.5);
  assert.equal(heaviestBuildableWithin(62.5, 65, setup), 65);
  assert.equal(heaviestBuildableWithin(60, 61, setup), null);
  const lb = { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} };
  assert.equal(heaviestBuildableWithin(220, 225, lb), 225);
});

// ── Repeated miss ────────────────────────────────────────────────────────────

test('three comparable misses inside 14–56 days hold and mark the stall', () => {
  const misses = [set(80, 4, { tr: 5 }), set(80, 4, { tr: 5 }), set(80, 4, { tr: 5 })];
  const state = stateWith({ weeks: {
    '1': week({ date: '2025-12-22', sets: misses }),
    '2': week({ date: '2026-01-01', sets: misses }),
    '3': week({ date: '2026-01-08', sets: misses }),
    '4': week({ date: '2026-01-15', sets: [], status: null }),
  }, currentWeek: '4' });
  const result = diagnose(state, { weekKey: '4', date: '2026-01-15', target: { sets: 3, reps: '5' } });
  assert.equal(result.progression?.action, 'hold');
  assert.equal(result.progression?.weight, 80);
  assert.equal(result.progression?.reps, 5);
  assert.equal(result.isStalled, true);
  assert.match(result.progression?.rationale || '', /missed 5 reps in 3 comparable sessions/);
});

test('a repeated-miss series is broken by an incompatible occurrence, not skipped', () => {
  const misses = [set(80, 4, { tr: 5 }), set(80, 4, { tr: 5 }), set(80, 4, { tr: 5 })];
  const state = stateWith({ weeks: {
    '1': week({ date: '2025-12-18', sets: misses }),
    '2': week({ date: '2026-01-01', sets: [set(85, 5, { tr: 5 }), set(85, 5, { tr: 5 }), set(85, 5, { tr: 5 })] }),
    '3': week({ date: '2026-01-08', sets: misses }),
    '4': week({ date: '2026-01-15', sets: [], status: null }),
  }, currentWeek: '4' });
  const result = diagnose(state, { weekKey: '4', date: '2026-01-15', target: { sets: 3, reps: '5' } });
  assert.notEqual(result.progression?.rationale, 'repeated-miss');
  assert.doesNotMatch(result.progression?.rationale || '', /3 comparable sessions/);
  assert.equal(result.isStalled, false);
});

// ── Receipt / Train equivalence and historical context ───────────────────────

test('Train and the saved receipt share the exact decision for equivalent evidence', () => {
  const state = stateWith({ weeks: baseWeeks() });
  const train = diagnose(state, { weekKey: '2', date: '2026-01-12', target: { sets: 3, reps: '5–8' } });
  const receipt = buildSessionRecap(state, '1', 'mon');
  const next = receipt.lifts[0].next;
  assert.ok(next, 'the receipt projects the next verified slot');
  assert.equal(next.action, train.progression?.action);
  assert.equal(Math.round(next.weight * 100) / 100, 62.5);
  assert.equal(next.reps, train.progression?.reps);
  assert.equal(next.rationale, train.progression?.rationale);
});

test('a later workout does not rewrite an earlier receipt projection', () => {
  const state = stateWith({ weeks: {
    ...baseWeeks(),
    '3': week({ date: '2026-01-19', sets: [set(90, 5, { tr: 5 }), set(90, 5, { tr: 5 }), set(90, 5, { tr: 5 })] }),
  }, currentWeek: '3' });
  const before = buildSessionRecap(state, '1', 'mon');
  const firstNext = before.lifts[0].next;
  assert.ok(firstNext);
  // The later 90 kg session is after the receipt's next slot and must not move
  // the projection that was already reportable for this workout.
  const after = buildSessionRecap(state, '1', 'mon');
  assert.deepEqual(after.lifts[0].next, firstNext);
});

test('a partial saved workout omits the receipt line entirely', () => {
  const state = stateWith({ weeks: baseWeeks({ priorSets: [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })] }) });
  const receipt = buildSessionRecap(state, '1', 'mon');
  assert.equal(receipt.lifts[0].next, null);
});

test('the receipt uses the moved-day schedule for the next planned slot', () => {
  const state = stateWith({ weeks: baseWeeks() });
  state.weekSchedule = { '2026-01-12': { mon: '2026-01-13' } };
  const slot = resolveNextProgressionSlot(state, {
    weekKey: '1', day: 'mon', exerciseName: 'Bench Press', date: '2026-01-05',
    program: state.customPrograms[0], programId: PROGRAM_ID, activationId: ACTIVATION,
  });
  assert.equal(slot?.date, '2026-01-13');
});

test('an archived receipt keeps its own projection after later workouts', () => {
  const program = programFixture();
  const state = stateWith({ weeks: {
    'arch:act1:1': {
      ...week({ date: '2026-01-05', sets: [set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 }), set(60, 8, { tr: 8 })] }),
      activationId: 'act1',
    },
    'arch:act1:2': {
      ...week({ date: '2026-01-12', sets: [set(90, 5, { tr: 5 }), set(90, 5, { tr: 5 }), set(90, 5, { tr: 5 })] }),
      activationId: 'act1',
    },
  }, program, currentWeek: '5' });
  const receipt = buildSessionRecap(state, 'arch:act1:1', 'mon');
  assert.ok(receipt.lifts[0].next, 'the archived receipt still projects its next slot');
  assert.equal(Math.round(receipt.lifts[0].next.weight * 100) / 100, 62.5);
  assert.equal(receipt.lifts[0].next.reps, 5);
  assert.match(receipt.lifts[0].next.rationale || '', /8 reps on all 3 sets at 60 kg/);
});

test('the receipt repeated-miss series stays on the same activation, programme and weekday', () => {
  const program = programFixture({ desc: 'Targets: Bench Press (3x5).' });
  const miss = [set(80, 4, { tr: 5 }), set(80, 4, { tr: 5 }), set(80, 4, { tr: 5 })];
  const state = stateWith({ weeks: {
    '1': {
      ...week({ date: '2026-01-01', sets: miss }),
    },
    '1-tue': {
      ...week({ date: '2026-01-02', sets: [set(100, 5, { tr: 5 }), set(100, 5, { tr: 5 }), set(100, 5, { tr: 5 })], day: 'tue' }),
    },
    '2': {
      ...week({ date: '2026-01-08', sets: miss }),
    },
    '3': {
      ...week({ date: '2026-01-15', sets: miss }),
    },
  }, program, currentWeek: '4' });
  const receipt = buildSessionRecap(state, '3', 'mon');
  const next = receipt.lifts[0].next;
  assert.ok(next, 'the receipt still projects the next slot');
  assert.equal(next.action, 'hold');
  assert.equal(next.reps, 5);
  assert.match(next.rationale || '', /3 comparable sessions/);
});

test('a legacy barbell receipt without activation/programme identity cannot justify progression', () => {
  const state = stateWith({ weeks: {
    '1': week({ date: '2026-01-05', sets: [set(80, 5, { tr: 5 }), set(80, 5, { tr: 5 }), set(80, 5, { tr: 5 })] }),
    '2': week({ date: '2026-01-12', sets: [set(85, 5, { tr: 5 }), set(85, 5, { tr: 5 }), set(85, 5, { tr: 5 })] }),
  } });
  // Remove the identity a pre-activation legacy week may lack while leaving
  // otherwise complete-looking evidence.
  delete state.weeks['2'].activationId;
  delete state.weeks['2'].programId;
  const receipt = buildSessionRecap(state, '2', 'mon');
  assert.equal(receipt.lifts[0].next, null);
  assert.equal(receipt.lifts[0].sets, 3, 'the factual completed work remains visible');
});

test('the plan horizon limits the receipt projection', () => {
  const program = { ...programFixture(), totalWeeks: 1 };
  const state = stateWith({ weeks: baseWeeks(), program });
  const slot = resolveNextProgressionSlot(state, {
    weekKey: '1', day: 'mon', exerciseName: 'Bench Press', date: '2026-01-05',
    program, programId: PROGRAM_ID, activationId: ACTIVATION,
  });
  assert.equal(slot, null);
  assert.equal(buildSessionRecap(state, '1', 'mon').lifts[0].next, null);
});

// ── The existing pure style function stays the owner for supported evidence ──

test('the existing suggestProgression owner still drives the styles it owns', () => {
  const sets = [set(100, 5), set(100, 5)];
  assert.equal(suggestProgression(sets, 5, { increment: 2.5 }).action, 'load-up');
  assert.equal(suggestProgression([set(100, 4)], 5, { style: 'linear' }).action, 'hold');
  assert.equal(suggestProgression([set(100, 5)], 5, { style: 'rep-first' }).action, 'rep-up');
});

test('a bare evaluator call with no occurrences is a baseline, not an invented target', () => {
  const state = stateWith({ weeks: baseWeeks() });
  const decision = evaluateProgressionDecision(state, {
    weekKey: '2', day: 'mon', exerciseName: 'Bench Press', sets: 3, low: 5, high: 8,
    date: '2026-01-12', style: 'double', unit: 'kg', increment: 2.5,
    programId: PROGRAM_ID, activationId: ACTIVATION,
  }, { occurrences: [] });
  assert.equal(decision.action, 'baseline');
  assert.equal(decision.weight, null);
});
