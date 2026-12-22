// =============================================================================
// WORKOUT RESTART / FLUSH GUARD
//
// The guard reads the existing session, draft, timer and pending-save owners.
// V15b must refuse a restart while a workout could be interrupted.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkoutRestartGuard, RESTART_BLOCKER_TEXT } from '../js/workout/lifecycle.js';

function baseState(overrides = {}) {
  return {
    currentWeek: '1',
    settings: {},
    weeks: {
      '1': {
        dates: { mon: '2026-11-30' },
        lifts: { mon: { 'Bench Press': [{ w: '', r: '', c: false }] } },
        liftOrder: { mon: ['Bench Press'] },
        liftMeta: { mon: {} },
        notes: { mon: '' },
        gymRpe: { mon: '' },
        gymStats: { mon: { time: '', avgHR: '', maxHR: '', cals: '' } },
        runs: {},
        runSessions: {},
        sessionStatus: {},
        sessionSummary: {},
      },
    },
    ...overrides,
  };
}

test('a clean or finished workout is restart-safe', () => {
  const blank = buildWorkoutRestartGuard({ state: baseState(), selectedDay: 'mon' });
  assert.equal(blank.blocked, false);
  assert.equal(blank.restartSafe, true);
  assert.deepEqual(blank.reasons, []);

  const finished = baseState();
  finished.weeks['1'].lifts.mon['Bench Press'][0] = { w: '80', r: '5', c: true };
  finished.weeks['1'].sessionStatus = { mon: 'finished' };
  const result = buildWorkoutRestartGuard({ state: finished, selectedDay: 'mon' });
  assert.equal(result.blocked, false);
  assert.equal(result.hasDraft, false);
});

test('an edited draft, in-progress session and active one-off block restart', () => {
  const draftState = baseState();
  draftState.weeks['1'].lifts.mon['Bench Press'][0] = { w: '60', r: '', c: false };
  const draft = buildWorkoutRestartGuard({ state: draftState, selectedDay: 'mon' });
  assert.equal(draft.blocked, true);
  assert.equal(draft.hasDraft, true);
  assert.ok(draft.reasons.includes('workout-draft'));
  assert.equal(draft.message, RESTART_BLOCKER_TEXT['workout-draft']);
  assert.equal(draft.sessionKey, 'program:legacy:1:mon');

  const inProgressState = baseState();
  inProgressState.weeks['1'].sessionStatus = { mon: 'in_progress' };
  const inProgress = buildWorkoutRestartGuard({ state: inProgressState, selectedDay: 'mon' });
  assert.equal(inProgress.blocked, true);
  assert.ok(inProgress.reasons.includes('workout-in-progress'));

  const oneOffState = baseState();
  oneOffState.activeStrengthSessionKey = 'session:abc';
  oneOffState.weeks['session:abc'] = {
    sessionId: 'str_abc', sessionKind: 'empty', sessionDay: 'mon', programId: null,
    dates: { mon: '2026-11-30' }, lifts: { mon: {} }, notes: { mon: '' }, gymRpe: { mon: '' },
    gymStats: { mon: {} }, runs: {}, runSessions: {},
  };
  const oneOff = buildWorkoutRestartGuard({ state: oneOffState, selectedDay: 'tue' });
  assert.equal(oneOff.blocked, true);
  assert.equal(oneOff.week, 'session:abc');
  assert.equal(oneOff.day, 'mon');
  assert.equal(oneOff.sessionKey, 'session:str_abc:mon');
});

test('timer, rest and pending local save each block with an explicit reason', () => {
  const timer = buildWorkoutRestartGuard({ state: baseState(), selectedDay: 'mon', timerActive: true });
  assert.equal(timer.blocked, true);
  assert.ok(timer.reasons.includes('active-timer'));
  assert.equal(timer.message, RESTART_BLOCKER_TEXT['active-timer']);

  const rest = buildWorkoutRestartGuard({ state: baseState(), selectedDay: 'mon', restActive: true });
  assert.equal(rest.blocked, true);
  assert.ok(rest.reasons.includes('rest-timer'));
  assert.equal(rest.message, RESTART_BLOCKER_TEXT['rest-timer']);

  const pending = buildWorkoutRestartGuard({ state: baseState(), selectedDay: 'mon', pendingSave: true });
  assert.equal(pending.blocked, true);
  assert.ok(pending.reasons.includes('pending-save'));
  assert.equal(pending.message, RESTART_BLOCKER_TEXT['pending-save']);

  const all = buildWorkoutRestartGuard({
    state: baseState(), selectedDay: 'mon', timerActive: true, restActive: true, pendingSave: true,
  });
  assert.deepEqual(all.reasons, ['active-timer', 'rest-timer', 'pending-save']);
});

test('a missing state fails open to inactive but pending work still blocks', () => {
  const none = buildWorkoutRestartGuard();
  assert.equal(none.blocked, false);
  assert.equal(none.active, false);
  assert.equal(none.sessionKey, null);
  const pending = buildWorkoutRestartGuard({ pendingSave: true });
  assert.equal(pending.blocked, true);
});
