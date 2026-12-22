import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stateRevision, revisionChanged } from '../js/state/import-safety.js';

const base = () => ({
  currentWeek: '1',
  activeActivationId: 'act_a',
  weeks: { '1': { activationId: 'act_a', runs: { mon: { dist: '5', time: '25:00' } } } },
  progressPhotos: [{ id: 'photo:2026-11-10', date: '2026-11-10', note: 'local' }],
  loadMetrics: { atl: 1, ctl: 2 },
  lastBackupAt: null,
});

test('an unchanged state keeps the same revision', () => {
  const state = base();
  const revision = stateRevision(state);
  assert.ok(revision);
  assert.equal(revisionChanged(state, revision), false);
});

test('derived load metrics and backup timestamps do not invalidate a preview', () => {
  const state = base();
  const revision = stateRevision(state);
  state.loadMetrics = { atl: 9, ctl: 9 };
  state.lastBackupAt = '2026-12-08T00:00:00.000Z';
  assert.equal(revisionChanged(state, revision), false);
});

test('photo metadata, runs and activation changes invalidate a preview', () => {
  const state = base();
  const revision = stateRevision(state);
  state.progressPhotos.push({ id: 'photo:2026-11-11', date: '2026-11-11', note: 'new' });
  assert.equal(revisionChanged(state, revision), true);

  const runState = base();
  const runRevision = stateRevision(runState);
  runState.weeks['1'].runs.mon.dist = '6';
  assert.equal(revisionChanged(runState, runRevision), true);

  const activationState = base();
  const activationRevision = stateRevision(activationState);
  activationState.activeActivationId = 'act_b';
  assert.equal(revisionChanged(activationState, activationRevision), true);
});

test('an unavailable revision is treated as unsafe', () => {
  assert.equal(revisionChanged(base(), null), true);
  const cyclic = base();
  cyclic.self = cyclic;
  assert.equal(stateRevision(cyclic), null);
  assert.equal(revisionChanged(cyclic, 'x'), true);
});
