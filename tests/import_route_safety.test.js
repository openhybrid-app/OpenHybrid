import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findPreservedRouteConflict } from '../js/state/import-route-safety.js';
import { makeRouteRecord } from '../js/state/route-identity.js';

const stateWith = (week, activeActivationId = 'act_imported') => ({
  activeActivationId,
  weeks: { '1': week },
});

const record = (activationId, sessionId, week = '1', day = 'mon') => makeRouteRecord({
  activationId, sessionId, week, day, coordinates: [[1, 1], [2, 2]],
});

test('a legacy run and a preserved route in the active-activation slot conflict', () => {
  const state = stateWith({ activationId: 'act_imported', runs: { mon: { dist: '5', time: '25:00' } } });
  const conflict = findPreservedRouteConflict(state, {
    records: [record('act_imported', 'run_preserved')],
    legacyKeys: [],
  });
  assert.equal(conflict?.reason, 'activation-slot');
  assert.equal(conflict?.sessionId, null);
});

test('a legacy run and a preserved route in the week activation slot conflict', () => {
  const state = stateWith({ activationId: 'act_week', runs: { mon: { dist: '5', time: '25:00' } } }, 'act_other');
  const conflict = findPreservedRouteConflict(state, {
    records: [record('act_week', 'run_preserved')],
    legacyKeys: [],
  });
  assert.equal(conflict?.reason, 'activation-slot');
});

test('a legacy run and a raw runMaps row for the same week/day conflict', () => {
  const state = stateWith({ activationId: 'act_imported', runs: { mon: { dist: '5', time: '25:00' } } });
  const conflict = findPreservedRouteConflict(state, {
    records: [],
    legacyKeys: ['1_mon'],
  });
  assert.equal(conflict?.reason, 'legacy-week-day');
});

test('a legacy-session id uses the weak slot and conflicts', () => {
  const state = stateWith({
    activationId: 'act_imported',
    runSessions: { mon: [{ sessionId: 'run_legacy_act_imported_1_mon', dist: '5', time: '25:00' }] },
  });
  const conflict = findPreservedRouteConflict(state, {
    records: [record('act_imported', 'run_preserved')],
    legacyKeys: [],
  });
  assert.equal(conflict?.reason, 'activation-slot');
  assert.match(conflict?.sessionId || '', /^run_legacy_/);
});

test('a modern exact session id never falls back to a slot route', () => {
  const state = stateWith({
    activationId: 'act_imported',
    runSessions: { mon: [{ sessionId: 'run_new', dist: '5', time: '25:00' }] },
  });
  assert.equal(findPreservedRouteConflict(state, {
    records: [record('act_imported', 'run_preserved')],
    legacyKeys: ['1_mon'],
  }), null);
});

test('a legacy run with no preserved route in its slots is safe', () => {
  const state = stateWith({ activationId: 'act_imported', runs: { mon: { dist: '5', time: '25:00' } } });
  assert.equal(findPreservedRouteConflict(state, {
    records: [record('act_imported', 'run_preserved', '2', 'tue')],
    legacyKeys: ['2_tue'],
  }), null);
});

test('strength-only weeks and malformed route snapshots are safe', () => {
  const state = stateWith({ activationId: 'act_imported', lifts: { mon: { Squat: [{ c: true, w: '80', r: '5' }] } } });
  assert.equal(findPreservedRouteConflict(state, { records: [null, {}], legacyKeys: [null] }), null);
});
