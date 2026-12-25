import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  newId, isValidId, newUniqueId, repairId, clonePlanWithNewIds,
  scheduledOccurrenceId, recommendationIdFor, overrideState, newSessionOccurrenceId,
  newOverrideId, ID_PREFIXES,
} from '../docs/design/advanced-programming-0.41/m1/src/prescription/identity.js';

const makeFactory = (start = 0) => {
  let n = start;
  return (prefix, options = {}) => {
    n += 1;
    assert.ok(/^(pxb|pxs|pxg|ses|ovr|tm|occ)$/.test(prefix), 'factory receives a raw prefix');
    return `${prefix}_0_test${n}${options.attempt ? `a${options.attempt}` : ''}`;
  };
};

test('deterministic ids and prefix validation', () => {
  const a = newId('pxb', { suffix: 'abc123', timestamp: 100 });
  assert.equal(a, 'pxb_2s_abc123');
  assert.equal(isValidId(a), true);
  assert.equal(isValidId(a, 'pxb'), true);
  assert.equal(isValidId(a, 'pxs'), false);
  assert.equal(isValidId('pxb_1_bad/id', 'pxb'), false);
  assert.equal(isValidId('', 'pxb'), false);
  assert.equal(newId('ses', { suffix: 's1', timestamp: 1 }), 'ses_1_s1');
  assert.notEqual(newSessionOccurrenceId({ suffix: 'a', timestamp: 1 }), newSessionOccurrenceId({ suffix: 'b', timestamp: 1 }));
  assert.equal(newId('rec', { suffix: 'ignored', timestamp: 999 }), 'rec_ignored');
});

test('unique id retry and collision repair', () => {
  const existing = new Set(['pxb_0_fixed']);
  const id = newUniqueId('pxb', existing, { suffix: 'fixed', timestamp: 0 });
  assert.equal(id, 'pxb_0_fixedx1');
  const factory = makeFactory();
  const repaired = repairId('pxb_0_fixed', 'pxb', existing, { idFactory: factory });
  assert.equal(repaired.repaired, true);
  assert.equal(repaired.reason, 'duplicate-id');
  assert.match(repaired.id, /^pxb_0_test\d+$/);
  const invalid = repairId('not-an-id', 'pxb', existing, { idFactory: factory });
  assert.equal(invalid.repaired, true);
  assert.equal(invalid.reason, 'invalid-id');
  const strict = repairId('not-an-id', 'pxb', existing, { repair: false });
  assert.equal(strict.error, true);
  assert.equal(strict.id, null);
  const allAttempts = ['pxb_0_dup', ...Array.from({ length: 7 }, (_, i) => `pxb_0_dupx${i + 1}`)];
  assert.throws(() => newUniqueId('pxb', allAttempts, { suffix: 'dup', timestamp: 0 }));
});

test('scheduled occurrence and recommendation ids are deterministic', () => {
  const base = { activationId: 'act_1_a', programId: 'p1', weekNumber: 2, dayKey: 'mon' };
  assert.equal(scheduledOccurrenceId(base), scheduledOccurrenceId({ ...base }));
  assert.notEqual(scheduledOccurrenceId(base), scheduledOccurrenceId({ ...base, weekNumber: 3 }));
  assert.notEqual(scheduledOccurrenceId(base), scheduledOccurrenceId({ ...base, repeatIndex: 1 }));
  assert.match(scheduledOccurrenceId(base), /^occ_[0-9a-f]{16}$/);
  assert.equal(recommendationIdFor({ b: 2, a: 1 }), recommendationIdFor({ a: 1, b: 2 }));
  assert.match(recommendationIdFor({ a: 1 }), /^rec_[0-9a-f]{16}$/);
  assert.throws(() => scheduledOccurrenceId({ ...base, weekNumber: 0 }));
});

test('copying a plan preserves references while issuing fresh ids', () => {
  const plan = { version: 2, days: { mon: [{ blockId: 'pxb_0_old', exerciseId: 'bench', exerciseName: 'Bench', sets: [{ setId: 'pxs_0_top', order: 0, class: 'top', shape: 'reps', load: { kind: 'absolute', kg: 100 }, reps: { kind: 'fixed', reps: 5 } }, { setId: 'pxs_0_bo', order: 1, class: 'backoff', shape: 'reps', load: { kind: 'percentOfSet', refSetId: 'pxs_0_top', percent: 80 }, reps: { kind: 'fixed', reps: 5 } }] }], tue: [] } };
  const factory = makeFactory();
  const copy = clonePlanWithNewIds(plan, { idFactory: factory, suffixPrefix: 'cp' });
  const block = copy.days.mon[0];
  assert.notEqual(block.blockId, plan.days.mon[0].blockId);
  assert.equal(block.copiedFrom.kind, 'copy');
  assert.equal(block.copiedFrom.sourceId, 'pxb_0_old');
  const top = block.sets[0];
  const backoff = block.sets[1];
  assert.notEqual(top.setId, 'pxs_0_top');
  assert.equal(backoff.load.refSetId, top.setId);
  const roundtrip = JSON.parse(JSON.stringify(copy));
  const second = clonePlanWithNewIds(roundtrip, { idFactory: makeFactory(100) });
  assert.notDeepEqual(second.days.mon[0].blockId, block.blockId);
  assert.equal(plan.days.mon[0].blockId, 'pxb_0_old', 'source plan not mutated');
});

test('override scope/expiry rules are explicit', () => {
  const id = newOverrideId({ suffix: 'ov1', timestamp: 0 });
  const base = { overrideId: id, scope: 'session', sessionOccurrenceId: 'ses_1_a', target: { reps: 5 } };
  assert.equal(overrideState(base, { sessionOccurrenceId: 'ses_1_a' }).active, true);
  assert.equal(overrideState(base, { sessionOccurrenceId: 'ses_2_b' }).reason, 'session-mismatch');
  assert.equal(overrideState({ ...base, expiresAt: '2026-12-20T00:00:00Z' }, { sessionOccurrenceId: 'ses_1_a', destinationDate: '2026-12-20' }).active, false);
  assert.equal(overrideState({ ...base, expired: true }, { sessionOccurrenceId: 'ses_1_a' }).reason, 'expired');
  assert.equal(overrideState(base, { sessionOccurrenceId: 'ses_1_a', sessionEnded: true }).reason, 'session-ended');
  assert.equal(overrideState({ ...base, overrideId: 'bad' }, {}).reason, 'invalid-id');
  assert.equal(overrideState({ ...base, scope: 'exercise-preference' }, {}).reason, 'invalid-scope');
  assert.equal(ID_PREFIXES.session, 'ses');
});

test('discard/restart mints a new session occurrence and old overrides do not carry', () => {
  const first = newSessionOccurrenceId({ suffix: 'run1', timestamp: 100 });
  const restarted = newSessionOccurrenceId({ suffix: 'run2', timestamp: 101 });
  assert.notEqual(first, restarted);
  const overrideId = newOverrideId({ suffix: 'ov', timestamp: 100 });
  const override = { overrideId, scope: 'session', sessionOccurrenceId: first, target: { reps: 5 } };
  assert.equal(overrideState(override, { sessionOccurrenceId: first }).active, true);
  assert.equal(overrideState(override, { sessionOccurrenceId: restarted }).active, false);
  assert.equal(overrideState(override, { sessionOccurrenceId: restarted }).reason, 'session-mismatch');
});
