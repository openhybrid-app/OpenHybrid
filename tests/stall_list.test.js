// =============================================================================
// A1 — the analytics stall list uses the engine's own decision
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { initEngine } from '../js/engine.js';
import { getProgramById } from '../js/state.js';
import { buildStallList } from '../js/analytics/stall-list.js';
import { selectCoachingAction } from '../js/home/strength-insight.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const act = 'act';
const set = (w, r) => ({ w: String(w), r: String(r), tr: 5, c: true });
const week = (date, sets) => ({
  activationId: act, programId: 'hybrid_engine', dates: { wed: date },
  sessionStatus: { wed: 'finished' },
  lifts: { wed: { 'Back Squat': sets } }, liftMeta: { wed: {} }, gymStats: {}, runSessions: {},
});

function stateWith(sessions) {
  const weeks = {};
  sessions.forEach(([date, sets], index) => { weeks[String(index + 1)] = week(date, sets); });
  weeks['5'] = {
    activationId: act, programId: 'hybrid_engine', dates: { wed: '2026-11-25' },
    lifts: {}, sessionStatus: {}, liftMeta: { wed: {} }, gymStats: {}, runSessions: {},
  };
  return {
    currentWeek: '5', activeProgramId: 'hybrid_engine', activeActivationId: act,
    settings: { weightUnit: 'kg', equipmentProfiles: [] }, weeks,
    bodyWeightLog: [], bodyMeasurements: [], hybridScore: { history: [], xp: 0 }, loadMetrics: { atl: 0, ctl: 0 },
    weekStartedAt: '2026-11-23T09:00:00+11:00',
    activations: [{ id: act, programId: 'hybrid_engine', startWeek: 1, status: 'active' }],
  };
}

test('three comparable missed prescriptions produce a TI1-consistent progress check', () => {
  const misses = [set(100, 4), set(100, 4), set(100, 4), set(100, 4)];
  const state = stateWith([
    ['2026-11-04', misses],
    ['2026-11-11', misses],
    ['2026-11-18', misses],
  ]);
  initEngine(() => state, () => DAYS);
  const stalls = buildStallList(state, getProgramById('hybrid_engine'));
  const squat = stalls.find((entry) => entry.lift === 'Back Squat');
  assert.ok(squat, 'the stalled lift is listed');
  assert.equal(squat.day, 'wed');
  assert.match(squat.message, /missed 5 reps in 3 comparable sessions/);
  assert.match(squat.target, /\d+ × \d+/);
});

test('a later isolated miss after two successful sessions is not a TI1 repeated-miss stall', () => {
  const hit = [set(100, 5), set(100, 5), set(100, 5), set(100, 5)];
  const miss = [set(100, 3), set(100, 3), set(100, 3), set(100, 3)];
  const state = stateWith([
    ['2026-11-04', hit],
    ['2026-11-11', hit],
    ['2026-11-18', miss],
  ]);
  initEngine(() => state, () => DAYS);
  assert.deepEqual(buildStallList(state, getProgramById('hybrid_engine')), []);
});

test('improving sessions produce no stall', () => {
  const reps = (w, r) => [set(w, r), set(w, r), set(w, r), set(w, r)];
  const state = stateWith([
    ['2026-11-04', reps(100, 5)],
    ['2026-11-11', reps(105, 5)],
    ['2026-11-18', reps(110, 5)],
  ]);
  initEngine(() => state, () => DAYS);
  assert.deepEqual(buildStallList(state, getProgramById('hybrid_engine')), []);
});

test('no programme means no list, never an invented one', () => {
  assert.deepEqual(buildStallList({ currentWeek: '1', weeks: {} }, null), []);
});

test('Progress and Home routes share the same TI1 decision for repeated misses', () => {
  const misses = [set(100, 4), set(100, 4), set(100, 4), set(100, 4)];
  const state = stateWith([
    ['2026-11-04', misses],
    ['2026-11-11', misses],
    ['2026-11-18', misses],
  ]);
  initEngine(() => state, () => DAYS);
  const stalls = buildStallList(state, getProgramById('hybrid_engine'));
  assert.equal(stalls.length, 1);
  assert.match(stalls[0].message, /missed 5 reps in 3 comparable sessions/);
});
