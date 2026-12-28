import test from 'node:test';
import assert from 'node:assert/strict';
import { CONDITIONING_DRAFT_KEY, conditioningTiming, readConditioningDraft, writeConditioningDraft } from '../js/activities/conditioning-draft.js';

const start = Date.parse('2026-12-20T12:55:00Z');
const draft = { version: 1, id: 'manual_cond_test01', startedAt: start, accumulatedMs: 60000, runningSince: null, localDate: '2026-12-20', startTime: '23:55', fields: { conditioningLabel: 'F45', conditioningRpe: '8' } };

test('conditioning journal resumes exact active and elapsed time across midnight and pause', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  assert.equal(writeConditioningDraft(storage, null, draft).ok, true);
  const restored = readConditioningDraft(storage);
  assert.deepEqual(restored.draft, draft);
  assert.deepEqual(conditioningTiming(restored.draft, start + 600000), { activeMs: 60000, elapsedMs: 600000 });
  const resumed = { ...draft, runningSince: start + 600000 };
  assert.equal(writeConditioningDraft(storage, restored.raw, resumed).ok, true);
  assert.deepEqual(conditioningTiming(readConditioningDraft(storage).draft, start + 660000), { activeMs: 120000, elapsedMs: 660000 });
  assert.equal(writeConditioningDraft(storage, restored.raw, null).ok, false, 'stale sheet cannot clear newer journal');
  assert.equal(readConditioningDraft(storage).draft.localDate, '2026-12-20');
  assert.equal(writeConditioningDraft(storage, readConditioningDraft(storage).raw, null).ok, true);
  assert.equal(storage.getItem(CONDITIONING_DRAFT_KEY), null);
});

test('conditioning journal leaves malformed data and quota failures untouched', () => {
  let raw = 'broken';
  const storage = { getItem: () => raw, setItem: () => { throw Error('quota'); }, removeItem: () => { throw Error('unavailable'); } };
  assert.equal(readConditioningDraft(storage).ok, false);
  assert.equal(writeConditioningDraft(storage, raw, draft).ok, false);
  assert.equal(raw, 'broken');
  assert.equal(writeConditioningDraft(storage, raw, null).ok, false);
  assert.equal(raw, 'broken');
});
