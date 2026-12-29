// =============================================================================
// OpenHybrid 0.42 Phase B.1 — focused production-owner tests for critical
// capability gaps that are not asserted by the broader browser matrices.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  editFastStartTime, stopFastAtTime, editHistoryFast,
} from '../js/fasting.js';

const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();

test('B1 critical actions: active fast start/end edits validate and persist canonical history', () => {
  let saves = 0;
  const state = {
    fastingSession: {
      active: true,
      startTime: hoursAgo(8),
      goal: 16,
      history: [],
    },
  };
  const originalStart = state.fastingSession.startTime;
  const newStart = hoursAgo(6);
  editFastStartTime(state, newStart, () => { saves += 1; });
  assert.equal(state.fastingSession.startTime, newStart, 'valid past start updates');
  assert.equal(saves, 1);
  editFastStartTime(state, hoursAgo(-2), () => { saves += 1; });
  assert.equal(state.fastingSession.startTime, newStart, 'future start rejected');
  assert.equal(saves, 1);
  editFastStartTime(state, 'not-a-date', () => { saves += 1; });
  assert.equal(state.fastingSession.startTime, newStart, 'invalid start rejected');

  const end = hoursAgo(1);
  stopFastAtTime(state, end, () => { saves += 1; });
  assert.equal(state.fastingSession.active, false, 'end edit closes the active fast');
  assert.equal(state.fastingSession.history.length, 1);
  assert.equal(state.fastingSession.history[0].startTime, newStart);
  assert.equal(state.fastingSession.history[0].endTime, end);
  assert.equal(state.fastingSession.history[0].durationHours, 5);
  assert.equal(state.fastingSession.history[0].goalHours, 16);
  assert.equal(saves, 2);

  // Inverted/invalid end times are ignored without mutating history.
  const before = JSON.stringify(state.fastingSession);
  state.fastingSession.active = true;
  state.fastingSession.startTime = newStart;
  stopFastAtTime(state, hoursAgo(7), () => { saves += 1; });
  assert.equal(state.fastingSession.history.length, 1, 'end before start rejected');
  assert.equal(state.fastingSession.active, true);
  assert.equal(saves, 2);
  state.fastingSession = JSON.parse(before);
  assert.equal(state.fastingSession.active, false);
  void originalStart;
});

test('B1 critical actions: history fast edit recomputes duration and rejects bad ranges', () => {
  let saves = 0;
  const state = {
    fastingSession: {
      active: false,
      startTime: null,
      goal: 16,
      history: [{ startTime: hoursAgo(12), endTime: hoursAgo(4), durationHours: 8, goalHours: 16 }],
    },
  };
  assert.equal(editHistoryFast(state, 0, hoursAgo(10), hoursAgo(2), () => { saves += 1; }), true);
  assert.equal(state.fastingSession.history[0].durationHours, 8);
  assert.equal(saves, 1);
  assert.equal(editHistoryFast(state, 0, hoursAgo(2), hoursAgo(10), () => { saves += 1; }), false, 'inverted range rejected');
  assert.equal(editHistoryFast(state, 0, hoursAgo(10), hoursAgo(-1), () => { saves += 1; }), false, 'future end rejected');
  assert.equal(editHistoryFast(state, 9, hoursAgo(10), hoursAgo(2), () => { saves += 1; }), false, 'missing entry rejected');
  assert.equal(saves, 1, 'rejected edits never save');
});
