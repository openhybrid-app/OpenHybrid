// =============================================================================
// PHASE 3E — keep useful workout changes
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyRetainedChanges, detectWorkoutChanges, retentionOptions, undoRetainedChanges,
} from '../js/workout/change-retention.js';
import { applyExerciseSwap, applyExerciseAlternative } from '../js/workout-order.js';
import { applyTimeAdaptation, buildTimeAdaptation } from '../js/workout/time-adaptation.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function makeProgram() {
  return {
    id: 'p_changes', name: 'Change Plan', totalWeeks: 6,
    days: {
      mon: { title: 'Upper', desc: 'Bench 4x6, Row 4x8, Curl 3x12', lifts: ['Bench Press', 'Barbell Row', 'Biceps Curl'], runs: 'Rest' },
      wed: { title: 'Lower', desc: 'Squat 4x5', lifts: ['Back Squat'], runs: 'Rest' },
    },
    prescriptions: {
      mon: {
        'Bench Press': { sets: 4, reps: '6', restSec: 180 },
        'Barbell Row': { sets: 4, reps: '8', restSec: 120 },
        'Biceps Curl': { sets: 3, reps: '12', restSec: 60 },
      },
      wed: { 'Back Squat': { sets: 4, reps: '5', restSec: 180 } },
    },
    weeklyVolModifiers: { 1: { sets: 4, reps: '6' }, 2: { sets: 4, reps: '6' }, 3: { sets: 4, reps: '6' } },
  };
}

function makeState({ custom = true } = {}) {
  const program = makeProgram();
  const state = {
    currentWeek: '2', activeProgramId: custom ? 'p_changes' : 'hybrid_engine', activeActivationId: 'act_c',
    activations: [{ id: 'act_c', programId: custom ? 'p_changes' : 'hybrid_engine', startWeek: 1, status: 'active' }],
    settings: { equipmentProfiles: [{ id: 'g', name: 'Gym', equipment: { barbell: true, dumbbells: true, bench: true }, plateSetup: {} }], activeEquipmentProfileId: 'g', substitutions: {} },
    customPrograms: custom ? [program] : [],
    routines: [],
    weeks: {
      '1': {
        activationId: 'act_c', programId: 'p_changes', dates: { mon: '2026-11-30' },
        lifts: { mon: { 'Bench Press': [{ w: '60', r: '6', c: true }, { w: '60', r: '6', c: true }] } },
        liftMeta: { mon: {} }, sessionStatus: { mon: 'finished' },
      },
      '2': {
        activationId: 'act_c', programId: 'p_changes', dates: { mon: '2026-12-07' },
        lifts: {
          mon: {
            'Bench Press': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
            'Barbell Row': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }, { w: '', r: '', c: false }],
            'Cable Curl': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
          },
        },
        liftOrder: { mon: ['Bench Press', 'Barbell Row', 'Cable Curl'] },
        liftMeta: {
          mon: {
            'Cable Curl': { origin: 'swap', replaces: 'Biceps Curl', plannedSets: 2 },
            'Face Pull': { origin: 'added', plannedSets: 2 },
            'Barbell Row': { plannedSets: 3, groupId: 'A' },
            'Bench Press': { groupId: 'A', repRange: '5' },
          },
        },
        sessionStatus: { mon: 'in_progress' },
      },
      '3': {
        activationId: 'act_c', programId: 'p_changes', dates: { mon: '2026-12-14' },
        lifts: { mon: { 'Bench Press': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }, { w: '', r: '', c: false }, { w: '', r: '', c: false }] } },
        liftMeta: { mon: {} }, sessionStatus: {},
      },
    },
  };
  // Add Face Pull lift rows to week 2 so it is detected as an added exercise.
  state.weeks['2'].lifts.mon['Face Pull'] = [{ w: '', r: '', c: false }, { w: '', r: '', c: false }];
  state.weeks['2'].liftOrder.mon.push('Face Pull');
  // Rest override on Barbell Row sets.
  for (const set of state.weeks['2'].lifts.mon['Barbell Row']) set.restSec = 75;
  return state;
}

test('detects substitutions, additions, removals, set counts, order, rest, supersets and rep-range metadata', () => {
  const state = makeState();
  const changes = detectWorkoutChanges(state, { weekKey: '2', day: 'mon', program: state.customPrograms[0] });
  const byType = Object.fromEntries(changes.map((change) => [change.type, change]));
  assert.ok(byType.substitution, 'swap detected');
  assert.equal(byType.substitution.from, 'Biceps Curl');
  assert.equal(byType.substitution.to, 'Cable Curl');
  assert.ok(byType['added-exercise']);
  assert.equal(byType['added-exercise'].liftName, 'Face Pull');
  assert.equal(byType['removed-exercise'], undefined, 'swapped original is not also reported removed');
  const setChange = changes.find((c) => c.type === 'set-count' && c.liftName === 'Barbell Row');
  assert.ok(setChange);
  assert.equal(setChange.fromSets, 4);
  assert.equal(setChange.toSets, 3);
  const restChange = changes.find((c) => c.type === 'rest' && c.liftName === 'Barbell Row');
  assert.ok(restChange);
  assert.equal(restChange.restSec, 75);
  assert.ok(byType.superset);
  assert.deepEqual([...byType.superset.members].sort(), ['Barbell Row', 'Bench Press']);
  assert.ok(byType['rep-range']);
  assert.equal(byType['rep-range'].toReps, '5');
  assert.ok(changes.every((change) => typeof change.retainable === 'boolean'));
  assert.ok(changes.every((change) => !/weight|failure|rpe/i.test(change.type)), 'temporary weight/failure changes are not detected as retained structure');
});

test('time-adaptation and recovery-driven reductions are detected but not retained by default', () => {
  const state = makeState();
  // Remove Face Pull restore? Simpler: use clean state built from program.
  const clean = {
    ...state,
    weeks: {
      ...state.weeks,
      '2': {
        ...state.weeks['2'],
        lifts: {
          mon: {
            'Bench Press': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }, { w: '', r: '', c: false }],
            'Barbell Row': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
            'Biceps Curl': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
          },
        },
        liftOrder: { mon: ['Bench Press', 'Barbell Row', 'Biceps Curl'] },
        liftMeta: { mon: {} },
        sessionStatus: {},
      },
    },
  };
  const adaptation = buildTimeAdaptation({ state: clean, program: clean.customPrograms[0], weekKey: '2', day: 'mon', availableMinutes: 18 });
  assert.equal(adaptation.feasible, true, adaptation.message);
  applyTimeAdaptation(clean, clean.customPrograms[0], '2', 'mon', adaptation);
  const changes = detectWorkoutChanges(clean, { weekKey: '2', day: 'mon', program: clean.customPrograms[0] });
  const adaptedSetChange = changes.find((change) => change.type === 'set-count');
  assert.ok(adaptedSetChange);
  assert.equal(adaptedSetChange.retainable, false);
  assert.match(adaptedSetChange.temporaryReason, /One-off adjustment for available time/);

  const recoveryState = makeState();
  const recovery = detectWorkoutChanges(recoveryState, {
    weekKey: '2', day: 'mon', program: recoveryState.customPrograms[0], recoveryAdjusted: true,
  });
  assert.ok(recovery.length > 0);
  assert.ok(recovery.every((change) => change.retainable === false));
  assert.ok(recovery.some((change) => /Recovery-driven adjustment/.test(change.temporaryReason)));
});

test('temporary equipment switches are listed but blocked from retention', () => {
  const state = makeState();
  state.weeks['2'].equipmentByDay = { mon: 'home' };
  const changes = detectWorkoutChanges(state, { weekKey: '2', day: 'mon', program: state.customPrograms[0] });
  const equipment = changes.find((change) => change.type === 'equipment');
  assert.ok(equipment);
  assert.equal(equipment.retainable, false);
  assert.match(equipment.temporaryReason, /Temporary equipment adjustment/);
});

test('retention options expose scopes, routine availability and retainable subset', () => {
  const state = makeState();
  state.routines.push({
    id: 'rtn_mon', name: 'Monday Upper', kind: 'routine',
    days: { mon: { title: 'Upper', lifts: ['Bench Press', 'Barbell Row', 'Biceps Curl'] } },
    prescriptions: { mon: { 'Bench Press': { sets: 4, reps: '6' }, 'Barbell Row': { sets: 4, reps: '8' }, 'Biceps Curl': { sets: 3, reps: '12' } } },
  });
  const changes = detectWorkoutChanges(state, { weekKey: '2', day: 'mon', program: state.customPrograms[0] });
  const options = retentionOptions(state, { weekKey: '2', day: 'mon', changes, routineId: 'rtn_mon' });
  assert.equal(options.scopes.find((s) => s.id === 'today-only').available, true);
  assert.equal(options.scopes.find((s) => s.id === 'this-routine').available, true);
  assert.equal(options.scopes.find((s) => s.id === 'future-occurrences').available, true);
  assert.equal(options.scopes.find((s) => s.id === 'remaining-programme-weeks').available, true);
  assert.equal(options.retainableCount, changes.filter((c) => c.retainable !== false).length);
  assert.match(options.title, /You changed \d+ thing/);
  const noRoutine = retentionOptions(state, { weekKey: '2', day: 'mon', changes });
  assert.equal(noRoutine.scopes.find((s) => s.id === 'this-routine').available, false);
  assert.match(noRoutine.scopes.find((s) => s.id === 'this-routine').reason, /not started from a routine/);
});

test('today-only keeps nothing persisted and is a valid no-op', () => {
  const state = makeState();
  const before = JSON.stringify(state.customPrograms);
  const changes = detectWorkoutChanges(state, { weekKey: '2', day: 'mon', program: state.customPrograms[0] });
  const result = applyRetainedChanges(state, {
    weekKey: '2', day: 'mon', program: state.customPrograms[0],
    scope: 'today-only', changeIds: changes.map((c) => c.id),
  });
  assert.equal(result.ok, true);
  assert.equal(result.applied.length, 0);
  assert.equal(JSON.stringify(state.customPrograms), before);
});

test('this-routine updates the selected changes and Undo restores the exact routine', () => {
  const state = makeState();
  state.weeks['2'].sourceRoutineId = 'rtn_mon';
  const routine = {
    id: 'rtn_mon', name: 'Monday Upper', kind: 'routine', updatedAt: '2026-01-01T00:00:00Z',
    days: { mon: { title: 'Upper', lifts: ['Bench Press', 'Barbell Row', 'Biceps Curl'] } },
    prescriptions: { mon: { 'Bench Press': { sets: 4, reps: '6', restSec: 180 }, 'Barbell Row': { sets: 4, reps: '8', restSec: 120 }, 'Biceps Curl': { sets: 3, reps: '12', restSec: 60 } } },
  };
  state.routines.push(routine);
  const original = JSON.parse(JSON.stringify(routine));
  const changes = detectWorkoutChanges(state, { weekKey: '2', day: 'mon', program: state.customPrograms[0] });
  const ids = changes.filter((change) => ['substitution', 'set-count', 'rest', 'superset'].includes(change.type)).map((change) => change.id);
  const result = applyRetainedChanges(state, {
    weekKey: '2', day: 'mon', program: state.customPrograms[0], scope: 'this-routine', changeIds: ids,
  });
  assert.equal(result.ok, true, result.reason);
  assert.ok(routine.days.mon.lifts.includes('Cable Curl'));
  assert.equal(routine.days.mon.lifts.includes('Biceps Curl'), false);
  assert.deepEqual(routine.prescriptions.mon['Cable Curl'], { sets: 2, reps: '12', restSec: 60 });
  assert.equal(routine.prescriptions.mon['Barbell Row'].sets, 3);
  assert.equal(routine.prescriptions.mon['Barbell Row'].restSec, 75);
  assert.equal(routine.prescriptions.mon['Barbell Row'].groupId, 'A');
  assert.equal(routine.prescriptions.mon['Bench Press'].groupId, 'A');
  assert.notEqual(routine.updatedAt, '2026-01-01T00:00:00Z');
  // No unintended fields copied.
  assert.equal('equipmentProfileId' in routine.prescriptions.mon['Barbell Row'], false);
  assert.equal(undoRetainedChanges(state, result.snapshot), true);
  assert.deepEqual(routine, original, 'undo restores exact routine');
});

test('future occurrences edits a personal programme template and forks built-ins, with Undo', () => {
  const state = makeState();
  const beforeWeeks = JSON.stringify(state.weeks);
  const changes = detectWorkoutChanges(state, { weekKey: '2', day: 'mon', program: state.customPrograms[0] });
  const result = applyRetainedChanges(state, {
    weekKey: '2', day: 'mon', program: state.customPrograms[0], scope: 'future-occurrences',
    changeIds: changes.filter((change) => ['substitution', 'set-count', 'rep-range'].includes(change.type)).map((change) => change.id),
  });
  assert.equal(result.ok, true, result.reason);
  const program = state.customPrograms.find((p) => p.id === 'p_changes');
  assert.ok(program.days.mon.lifts.includes('Cable Curl'));
  assert.equal(program.days.mon.lifts.includes('Biceps Curl'), false);
  assert.equal(program.prescriptions.mon['Barbell Row'].sets, 3);
  assert.equal(program.prescriptions.mon['Bench Press'].reps, '5');
  assert.equal(JSON.stringify(state.weeks), beforeWeeks, 'logged/historical weeks are untouched');
  assert.equal(undoRetainedChanges(state, result.snapshot), true);
  assert.ok(state.customPrograms.find((p) => p.id === 'p_changes').days.mon.lifts.includes('Biceps Curl'));

  // Built-in plan: a personal copy is created, active identity transfers, activation preserved.
  const builtIn = makeState({ custom: false });
  const builtDetected = detectWorkoutChanges(builtIn, { weekKey: '2', day: 'mon', program: makeProgram() });
  const builtIds = builtDetected.filter((change) => change.type === 'substitution').map((change) => change.id);
  const forked = applyRetainedChanges(builtIn, {
    weekKey: '2', day: 'mon', program: makeProgram(), scope: 'future-occurrences', changeIds: builtIds,
  });
  assert.equal(forked.ok, true, forked.reason);
  assert.equal(forked.forked, true);
  assert.notEqual(builtIn.activeProgramId, 'hybrid_engine');
  assert.equal(builtIn.activations[0].programId, builtIn.activeProgramId);
  assert.equal(builtIn.activations[0].id, 'act_c', 'activation identity is preserved');
  const personal = builtIn.customPrograms.find((p) => p.id === builtIn.activeProgramId);
  assert.equal(personal.sourceProgramId, 'hybrid_engine');
  assert.equal(personal.isPrimaryCustomization, true);
  assert.equal(undoRetainedChanges(builtIn, forked.snapshot), true);
  assert.equal(builtIn.activeProgramId, 'hybrid_engine');
  assert.equal(builtIn.customPrograms.some((p) => p.id === personal.id), false);
  assert.equal(builtIn.activations[0].programId, 'hybrid_engine');
});

test('remaining programme weeks overrides only unstarted weeks and never rewrites historical work', () => {
  const state = makeState();
  const beforeWeek1 = JSON.stringify(state.weeks['1']);
  const detected = detectWorkoutChanges(state, { weekKey: '2', day: 'mon', program: state.customPrograms[0] });
  const ids = detected.filter((change) => change.type === 'set-count' && change.liftName === 'Barbell Row').map((change) => change.id);
  const result = applyRetainedChanges(state, {
    weekKey: '2', day: 'mon', program: state.customPrograms[0], scope: 'remaining-programme-weeks',
    changeIds: ids,
  });
  assert.equal(result.ok, true, result.reason);
  const program = state.customPrograms.find((p) => p.id === 'p_changes');
  // Week 2 is in progress with logged work on Monday so it is skipped; week 3 is unstarted.
  assert.equal(program.weekOverrides?.['2']?.days?.mon, undefined, 'started week 2 is not edited');
  assert.ok(program.weekOverrides?.['3']?.days?.mon, 'unstarted week 3 gets an override for the changed prescription');
  assert.equal(JSON.stringify(state.weeks['1']), beforeWeek1, 'completed week 1 untouched');
  // Week 3 Scaffold (unstarted) now reflects set count and removed Wednesday lift.
  assert.equal(state.weeks['3'].lifts.mon['Barbell Row'], undefined, 'no synthetic row is added to an untouched scaffold');
  assert.ok(program.weekOverrides?.['3']?.prescriptions?.mon?.['Barbell Row'], 'per-week prescription override written');
  assert.equal(program.weekOverrides['3'].prescriptions.mon['Barbell Row'].sets, 3);
  // Template day itself was not changed for remaining-weeks scope.
  assert.equal(program.days.mon.lifts.includes('Biceps Curl'), true);
  assert.equal(undoRetainedChanges(state, result.snapshot), true);
  assert.equal(program.weekOverrides?.['3']?.prescriptions?.mon?.['Barbell Row'], undefined);
});

test('failed selection returns an honest error and does not write', () => {
  const state = makeState();
  const before = JSON.stringify(state);
  const result = applyRetainedChanges(state, {
    weekKey: '2', day: 'mon', program: state.customPrograms[0], scope: 'future-occurrences', changeIds: [],
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /Select at least one change/);
  assert.equal(JSON.stringify(state), before);
});

test('swapping a started workout falls back to alternative and is detected as an added exercise, not a substitution', () => {
  const state = makeState();
  const week = state.weeks['2'];
  applyExerciseSwap(week, 'mon', 'Barbell Row', 'Machine Row', { lifts: ['Bench Press', 'Barbell Row', 'Biceps Curl'] });
  applyExerciseAlternative(week, 'mon', 'Bench Press', 'Dumbbell Bench Press', { lifts: ['Bench Press', 'Barbell Row', 'Biceps Curl'] });
  const changes = detectWorkoutChanges(state, { weekKey: '2', day: 'mon', program: state.customPrograms[0] });
  assert.ok(changes.some((c) => c.type === 'substitution' && c.from === 'Barbell Row' && c.to === 'Machine Row'));
  assert.ok(changes.some((c) => c.type === 'added-exercise' && c.liftName === 'Dumbbell Bench Press'));
});
