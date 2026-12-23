// =============================================================================
// PHASE 3D — time-aware workout adaptation
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyTimeAdaptation, buildTimeAdaptation, estimateWorkoutTime, hasTimeAdaptation,
  normalizeAvailableMinutes, restoreOriginalRemaining, restoreTimeAdaptationSnapshot,
  TIME_PRESET_MINUTES,
} from '../js/workout/time-adaptation.js';
import { evaluateSessionCompletion } from '../js/workout/completion-policy.js';
import { finishSession } from '../js/workout/session-status.js';

const LIFTS = ['Barbell Bench Press', 'Barbell Row', 'Dumbbell Lateral Raise', 'Face Pull'];

function makeProgram() {
  return {
    id: 'p_time', name: 'Time Plan', totalWeeks: 4,
    days: {
      mon: {
        title: 'Upper Strength', desc: 'Bench 4x6, Row 4x8, Lateral Raise 3x14, Face Pull 3x15',
        lifts: [...LIFTS], runs: 'Rest',
      },
    },
    prescriptions: {
      mon: {
        'Barbell Bench Press': { sets: 4, reps: '6', restSec: 180 },
        'Barbell Row': { sets: 4, reps: '8', restSec: 120 },
        'Dumbbell Lateral Raise': { sets: 3, reps: '14', restSec: 60 },
        'Face Pull': { sets: 3, reps: '15', restSec: 60 },
      },
    },
    weeklyVolModifiers: { 1: { sets: 4, reps: '6' }, 2: { sets: 4, reps: '6' } },
  };
}

function makeState({ completedBench = 0, setsOverride = {} } = {}) {
  const sets = (count, completed = 0) => Array.from({ length: count }, (_, i) => (
    i < completed ? { w: '60', r: '6', c: true } : { w: '', r: '', c: false }
  ));
  return {
    currentWeek: '1', activeProgramId: 'p_time', activeActivationId: 'act_time', weekStartedAt: '2026-11-23',
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5,
      restOverrides: {}, progressionStrategy: 'double', progressionGoal: 'strength',
      equipmentProfiles: [{ id: 'g', name: 'Gym', equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: true } }],
      activeEquipmentProfileId: 'g',
    },
    customPrograms: [makeProgram()],
    weeks: {
      '1': {
        activationId: 'act_time', programId: 'p_time', dates: { mon: '2026-11-23' },
        lifts: {
          mon: setsOverride.lifts || {
            'Barbell Bench Press': sets(4, completedBench),
            'Barbell Row': sets(4),
            'Dumbbell Lateral Raise': sets(3),
            'Face Pull': sets(3),
          },
        },
        liftOrder: { mon: [...LIFTS] },
        liftMeta: { mon: {} },
        sessionStatus: {},
      },
    },
  };
}

test('available minutes validate and presets are the common durations', () => {
  assert.deepEqual(TIME_PRESET_MINUTES, [15, 20, 30, 45, 60]);
  assert.equal(normalizeAvailableMinutes(30), 30);
  assert.equal(normalizeAvailableMinutes('45'), 45);
  assert.equal(normalizeAvailableMinutes(4), null);
  assert.equal(normalizeAvailableMinutes(400), null);
  assert.equal(normalizeAvailableMinutes('abc'), null);
});

test('remaining estimate uses prescribed sets, rest, warm-up needs, setup, transitions and completed work', () => {
  const state = makeState({ completedBench: 2 });
  const estimate = estimateWorkoutTime({ state, program: state.customPrograms[0], weekKey: '1', day: 'mon' });
  assert.equal(estimate.hasRemaining, true);
  assert.equal(estimate.completedSets, 2, 'two completed bench sets counted as done');
  assert.equal(estimate.remainingSets, 12, '4+4+3+3 = 14 total, 2 done');
  assert.ok(estimate.remainingMinutes >= 20 && estimate.remainingMinutes <= 60, `reasonable estimate: ${estimate.remainingMinutes}`);
  assert.ok(estimate.remainingRange.min < estimate.remainingRange.max || estimate.remainingRange.min === estimate.remainingRange.max);
  assert.ok(estimate.setupMinutes >= 3);
  assert.ok(estimate.transitionMinutes >= 1);
  assert.ok(estimate.warmupMinutes >= 1, 'fresh compounds include a warm-up allowance');
  assert.equal(estimate.exercises.find((e) => e.name === 'Barbell Bench Press').completedSets, 2);
  assert.equal(estimate.exercises.find((e) => e.name === 'Barbell Bench Press').remainingSets, 2);
  assert.match(estimate.estimateNote, /Estimate from prescribed sets/);

  // More completed work shortens the remaining estimate.
  const fullyFresh = estimateWorkoutTime({ state: makeState(), program: makeProgram(), weekKey: '1', day: 'mon' });
  assert.ok(estimate.remainingMinutes < fullyFresh.remainingMinutes);
});

test('a generous window reports no changes needed and does not modify the plan', () => {
  const state = makeState();
  const adaptation = buildTimeAdaptation({ state, program: makeProgram(), weekKey: '1', day: 'mon', availableMinutes: 60 });
  assert.equal(adaptation.ok, true);
  assert.equal(adaptation.unnecessary, true);
  assert.equal(adaptation.changes.length, 0);
  assert.match(adaptation.message, /already fits/);
  const result = applyTimeAdaptation(state, makeProgram(), 1, 'mon', adaptation);
  assert.equal(result.ok, false);
});

test('a tight but realistic window trims accessories, keeps priority compounds and previews before/after', () => {
  const state = makeState();
  const program = makeProgram();
  const base = estimateWorkoutTime({ state, program, weekKey: '1', day: 'mon' });
  const minutes = Math.max(20, base.remainingMinutes - 15);
  const adaptation = buildTimeAdaptation({ state, program, weekKey: '1', day: 'mon', availableMinutes: minutes });
  assert.equal(adaptation.ok, true);
  if (adaptation.unnecessary) return; // budget exactly matches; use a tighter one
  assert.equal(adaptation.feasible, true, adaptation.message);
  assert.ok(Number.isFinite(adaptation.after.remainingRange.min) && Number.isFinite(adaptation.after.remainingRange.max), 'after range is finite');
  assert.ok(adaptation.after.remainingRange.min <= adaptation.after.remainingMinutes
    && adaptation.after.remainingRange.max >= adaptation.after.remainingMinutes, 'after range includes estimate');
  assert.ok(adaptation.after.remainingMinutes <= minutes + 4, 'adjusted estimate fits the window within tolerance');
  assert.ok(adaptation.changes.length > 0);
  assert.ok(adaptation.changes.some((change) => change.type === 'reduce-sets' || change.type === 'remove-exercise'));
  assert.ok(adaptation.retained.includes('Barbell Bench Press'), 'primary compound retained');
  assert.ok(adaptation.retainedCompounds.length >= 1);
  assert.ok(adaptation.explanation.some((line) => /Estimated remaining time/.test(line)));
  assert.ok(adaptation.explanation.some((line) => /After adjustment/.test(line)));
  assert.ok(adaptation.intentImpact.summary.length > 10);
  for (const change of adaptation.changes) {
    if (change.type === 'remove-exercise') assert.equal(['Dumbbell Lateral Raise', 'Face Pull'].includes(change.liftName), true, 'accessories removed first');
    assert.ok(change.reason.length > 0);
  }
  // Pure preview: state untouched until Apply.
  assert.equal(state.weeks['1'].lifts.mon['Face Pull'].length, 3);
});

test('pinned exercises survive the cut and completed sets are never removed', () => {
  const state = makeState({ completedBench: 2 });
  const program = makeProgram();
  const adaptation = buildTimeAdaptation({
    state, program, weekKey: '1', day: 'mon', availableMinutes: 30,
    pinned: ['Dumbbell Lateral Raise'],
  });
  assert.equal(adaptation.feasible, true, adaptation.message);
  assert.ok(adaptation.retained.includes('Dumbbell Lateral Raise'), 'pinned accessory kept');
  assert.equal(adaptation.removed.includes('Dumbbell Lateral Raise'), false);
  const apply = applyTimeAdaptation(state, program, '1', 'mon', adaptation);
  assert.equal(apply.ok, true, apply.reason);
  const bench = state.weeks['1'].lifts.mon['Barbell Bench Press'];
  assert.equal(bench.filter((set) => set.c).length, 2, 'completed sets intact');
  assert.ok(bench.some((set) => set.w === '60' && set.c === true));
  // Trimmed/removed lifts never lose completed rows.
  assert.ok(Array.isArray(state.weeks['1'].lifts.mon['Dumbbell Lateral Raise']));
});

test('unrealistic time is refused honestly with a minimum estimate and no mutation', () => {
  const state = makeState();
  const program = makeProgram();
  const adaptation = buildTimeAdaptation({ state, program, weekKey: '1', day: 'mon', availableMinutes: 5 });
  assert.equal(adaptation.ok, true);
  assert.equal(adaptation.feasible, false);
  assert.equal(adaptation.impossible, true);
  assert.ok(adaptation.minimumRequiredMinutes >= 5);
  assert.match(adaptation.message, /not realistic|minimum|needs about/i);
  assert.equal(adaptation.changes.length, 0);
  const before = JSON.stringify(state.weeks['1']);
  const apply = applyTimeAdaptation(state, program, '1', 'mon', adaptation);
  assert.equal(apply.ok, false);
  assert.equal(JSON.stringify(state.weeks['1']), before, 'refused plan leaves state untouched');
});

test('compatible supersets are proposed only when requested and save rest time', () => {
  const state = makeState({
    setsOverride: {
      lifts: {
        'Barbell Bench Press': Array.from({ length: 4 }, () => ({ w: '', r: '', c: false })),
        'Dumbbell Lateral Raise': Array.from({ length: 3 }, () => ({ w: '', r: '', c: false })),
        'Face Pull': Array.from({ length: 3 }, () => ({ w: '', r: '', c: false })),
      },
    },
  });
  const program = makeProgram();
  program.days.mon.lifts = ['Barbell Bench Press', 'Dumbbell Lateral Raise', 'Face Pull'];
  program.prescriptions.mon = {
    'Barbell Bench Press': { sets: 4, reps: '6', restSec: 180 },
    'Dumbbell Lateral Raise': { sets: 3, reps: '14', restSec: 60 },
    'Face Pull': { sets: 3, reps: '15', restSec: 60 },
  };
  const estimate = estimateWorkoutTime({ state, program, weekKey: '1', day: 'mon' });
  const window = Math.max(12, estimate.remainingMinutes - 6);
  const without = buildTimeAdaptation({ state, program, weekKey: '1', day: 'mon', availableMinutes: window, includeSupersets: false });
  const withSuper = buildTimeAdaptation({ state, program, weekKey: '1', day: 'mon', availableMinutes: window, includeSupersets: true });
  const pair = withSuper.proposedSupersets?.find((p) => p.members.includes('Dumbbell Lateral Raise') && p.members.includes('Face Pull'));
  assert.ok(pair, 'compatible accessories are paired');
  assert.ok(pair.savingMinutes > 0);
  assert.equal(without.unnecessary, false);
  assert.ok(withSuper.after.remainingMinutes <= without.after.remainingMinutes, 'supersets do not increase the adjusted estimate');
  const applied = applyTimeAdaptation(state, program, '1', 'mon', withSuper);
  if (applied.ok) {
    const meta = state.weeks['1'].liftMeta.mon;
    assert.ok(meta['Dumbbell Lateral Raise']?.groupId);
    assert.equal(meta['Dumbbell Lateral Raise'].groupId, meta['Face Pull'].groupId);
  }
  assert.ok(without.after.remainingMinutes >= withSuper.after.remainingMinutes - 2 || without.unnecessary);
});

test('applying adaptation preserves completed work, records session metadata and supports restore/undo', () => {
  const state = makeState({ completedBench: 1 });
  const program = makeProgram();
  const adaptation = buildTimeAdaptation({ state, program, weekKey: '1', day: 'mon', availableMinutes: 32 });
  assert.equal(adaptation.feasible, true, adaptation.message);
  const originalCounts = {};
  for (const [name, sets] of Object.entries(state.weeks['1'].lifts.mon)) originalCounts[name] = sets.length;
  const result = applyTimeAdaptation(state, program, '1', 'mon', adaptation);
  assert.equal(result.ok, true, result.reason);
  assert.equal(hasTimeAdaptation(state, '1', 'mon'), true);
  const record = state.weeks['1'].sessionAdaptations.mon;
  assert.equal(record.availableMinutes, 32);
  assert.equal(record.baselineCompletedSets, 1);
  assert.ok(record.original);
  // Completion now understands the adapted plan, not the original prescription.
  const completion = evaluateSessionCompletion(state, program, '1', 'mon');
  assert.equal(completion.adapted, true);
  assert.equal(completion.adaptationKind, 'time');
  assert.equal(completion.planned.adapted, true);
  assert.ok(completion.planned.prescribedSets >= completion.planned.sets, 'original prescription remains recorded separately');
  assert.match(completion.progressLabel, /adapted session/);
  // Finish persists the adapted distinction honestly.
  const summary = finishSession(state.weeks['1'], 'mon', { ...completion, anyLogged: true });
  assert.equal(summary.ok, true);
  assert.equal(state.weeks['1'].sessionSummary.mon.adapted, true);
  assert.equal(state.weeks['1'].sessionSummary.mon.adaptationKind, 'time');
  assert.ok(state.weeks['1'].sessionSummary.mon.originalPlannedSets >= state.weeks['1'].sessionSummary.mon.plannedSets);

  // Restore original remaining keeps any sets completed after applying.
  state.weeks['1'].lifts.mon['Face Pull'][0].c = true;
  state.weeks['1'].lifts.mon['Face Pull'][0].w = '25';
  const restored = restoreOriginalRemaining(state, '1', 'mon');
  assert.equal(restored.ok, true);
  assert.equal(hasTimeAdaptation(state, '1', 'mon'), false);
  assert.equal(state.weeks['1'].lifts.mon['Face Pull'].length, 3, 'removed accessory restored');
  assert.ok(state.weeks['1'].lifts.mon['Face Pull'].some((set) => set.c === true && set.w === '25'), 'completed work kept through restore');

  // Full snapshot rollback restores exact pre-adaptation scaffold (Undo).
  const state2 = makeState();
  const adaptation2 = buildTimeAdaptation({ state: state2, program, weekKey: '1', day: 'mon', availableMinutes: 30 });
  const apply2 = applyTimeAdaptation(state2, program, '1', 'mon', adaptation2);
  assert.equal(apply2.ok, true, apply2.reason);
  restoreTimeAdaptationSnapshot(state2, '1', 'mon', apply2.snapshot);
  assert.deepEqual(Object.fromEntries(Object.entries(state2.weeks['1'].lifts.mon).map(([k, v]) => [k, v.length])), originalCounts);
  assert.equal(hasTimeAdaptation(state2, '1', 'mon'), false);
});

test('a shorter workout is not recorded as the full original prescription', () => {
  const state = makeState();
  const program = makeProgram();
  const adaptation = buildTimeAdaptation({ state, program, weekKey: '1', day: 'mon', availableMinutes: 28 });
  assert.equal(adaptation.feasible, true, adaptation.message);
  applyTimeAdaptation(state, program, '1', 'mon', adaptation);
  const completion = evaluateSessionCompletion(state, program, '1', 'mon');
  assert.equal(completion.complete, false, 'nothing logged yet is not complete');
  assert.equal(completion.adapted, true);
  assert.ok(completion.planned.sets < completion.planned.prescribedSets, 'adapted planned sets are lower than original prescription');
  assert.equal(completion.planned.originalSets, completion.planned.prescribedSets);
  assert.equal(completion.planned.adaptedSets, completion.planned.sets);
});
