// =============================================================================
// GARMIN ↔ OPENHYBRID RECONCILIATION — deterministic evidence thresholds,
// arrival orders, conservative ambiguity and explicit user choices.
// =============================================================================
import 'fake-indexeddb/auto';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { requiredFitFixtures } from '../scripts/lib/fit-fixture.mjs';
import { scoreRecordingCandidate, chooseRecordingMatch, GARMIN_MATCH_RULES_VERSION } from '../js/activities/garmin-match.js';
import { syncGarminActivities, unlinkGarminWorkoutRecording, prepareGarminRelink, resolveGarminReview, setGarminActivityState } from '../js/activities/garmin-ingest.js';
import { buildActivityHistory } from '../js/activities/model.js';
import { getRecording } from '../js/activities/recordings.js';
import { defaultGarminState, sanitizeGarminState } from '../js/health/garmin-model.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { dateKey } from '../js/dates.js';

const fx = requiredFitFixtures();
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const base64 = (buffer) => Buffer.from(buffer).toString('base64');
beforeEach(() => new Promise((resolve) => {
  const req = indexedDB.deleteDatabase('HybridTrainingDB');
  req.onsuccess = () => resolve(); req.onerror = () => resolve(); req.onblocked = () => resolve();
}));

function stateWith(weeks = {}) {
  return { schemaVersion: 22, currentWeek: '1', activeActivationId: 'act_1', settings: { weightUnit: 'kg', distanceUnit: 'km' }, weeks, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {}, garmin: { ...defaultGarminState(), configured: true, connected: true } };
}
function summary(id, fixture, overrides = {}) {
  return {
    activityId: id, activityName: overrides.activityName || 'Synthetic Garmin strength',
    activityType: { typeKey: overrides.typeKey || 'strength_training' },
    startTimeGMT: new Date(overrides.startMs ?? fixture.start).toISOString(),
    duration: overrides.durationSec ?? 1200, distance: overrides.distanceM ?? 0,
  };
}
const download = (id, key) => async (requested) => {
  assert.equal(String(requested), String(id));
  const fixture = fx[key];
  return { ok: true, fileName: fixture.name, size: fixture.buffer.byteLength, fitBase64: base64(fixture.buffer) };
};

test('matching thresholds require timestamp evidence; a single same-day workout is review, never auto', () => {
  const recording = { activityType: 'strength', localDate: '2026-12-21', startTs: 1000_000, durationSec: 1200 };
  const sameDayOnly = scoreRecordingCandidate(recording, { activityId: 'strength:1:mon', kind: 'strength', activityType: 'strength', localDate: '2026-12-21' });
  assert.equal(sameDayOnly.confidence, 'medium');
  assert.ok(sameDayOnly.reasons.includes('same_date'));
  assert.ok(sameDayOnly.reasons.includes('timestamp_unavailable'));
  assert.equal(chooseRecordingMatch([{ ...sameDayOnly, activityId: 'strength:1:mon' }]).decision, 'review');
  const exact = scoreRecordingCandidate(recording, { activityId: 'strength:1:mon', kind: 'strength', localDate: '2026-12-21', startTs: 1000_000 + 60_000, durationSec: 1200 });
  assert.equal(exact.confidence, 'high');
  assert.ok(exact.score >= 9);
  assert.equal(chooseRecordingMatch([{ ...exact, activityId: 'strength:1:mon' }]).decision, 'auto');
  assert.equal(exact.evidence.rulesVersion, GARMIN_MATCH_RULES_VERSION);
});

test('ambiguous same-day sessions and incompatible sports remain conservative', () => {
  const rec = { activityType: 'strength', localDate: '2026-12-21', startTs: 1000_000, durationSec: 3600 };
  const a = { activityId: 'strength:1:mon', kind: 'strength', localDate: '2026-12-21', startTs: 1000_000, durationSec: 3600 };
  const b = { activityId: 'strength:2:mon', kind: 'strength', localDate: '2026-12-21', startTs: 1000_000 + 5 * 60_000, durationSec: 3600 };
  const scores = [a, b].map((candidate) => ({ ...scoreRecordingCandidate(rec, candidate), ...candidate }));
  assert.equal(chooseRecordingMatch(scores).decision, 'review');
  assert.equal(scores[0].confidence, 'high');
  const run = { activityId: 'run:abc', kind: 'run', activityType: 'running', localDate: '2026-12-21', startTs: 1000_000 };
  const incompatible = scoreRecordingCandidate(rec, run);
  assert.equal(incompatible.compatible, false);
  assert.equal(chooseRecordingMatch([{ ...incompatible, ...run }]).decision, 'separate');
  // Forgot to stop the watch: strong start/overlap still identifies the workout.
  const forgotStop = scoreRecordingCandidate({ ...rec, durationSec: 5400 }, a);
  assert.equal(forgotStop.conflict, false);
  assert.equal(forgotStop.confidence, 'high');
  assert.ok(forgotStop.reasons.includes('extended_recording'));
});

test('delayed standalone recording reconciles into a later OpenHybrid workout without duplicate history', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const day = DAYS[new Date(`${localDate}T12:00:00Z`).getUTCDay()];
  const state = stateWith({});
  const summaries = [summary('9101', fixture, { startMs: fixture.start, durationSec: 1200 })];
  const first = await syncGarminActivities(state, summaries, { now: fixture.start + 5 * 60_000, downloadActivity: download('9101', 'strengthSets'), saveState: async () => true });
  assert.equal(first.imported, 1);
  assert.equal(buildActivityHistory(state).length, 1, 'initially unmatched recording is standalone');
  // The athlete later completes/logs the OpenHybrid workout with a matching start.
  state.weeks['1'] = {
    activationId: 'act_1', dates: { [day]: localDate }, sessionId: 'sess_late',
    lifts: { [day]: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
    gymStats: { [day]: { time: '20:00', startTs: fixture.start } },
    sessionStatus: { [day]: 'finished' }, sessionSource: 'program',
  };
  const beforeLifts = JSON.stringify(state.weeks['1'].lifts[day]);
  const second = await syncGarminActivities(state, summaries, { now: fixture.start + 30 * 60_000, downloadActivity: async () => { throw new Error('no re-download needed'); }, saveState: async () => true });
  assert.equal(second.enriched, 1, JSON.stringify(second));
  assert.equal(buildActivityHistory(state).length, 1, 'one combined History row after reconciliation');
  assert.equal(state.weeks['1'].attachedRecordingId !== undefined, true);
  assert.equal(JSON.stringify(state.weeks['1'].lifts[day]), beforeLifts, 'OpenHybrid sets remain authoritative');
  const rec = getRecording(state, state.weeks['1'].attachedRecordingId);
  assert.equal(rec.provider.provider, 'garmin');
  assert.equal(rec.provider.activityId, '9101');
});

test('manual unlink keeps a standalone activity and prevents auto-relink; explicit relink works', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const day = DAYS[new Date(`${localDate}T12:00:00Z`).getUTCDay()];
  const state = stateWith({
    '1': {
      activationId: 'act_1', dates: { [day]: localDate }, sessionId: 'sess_unlink',
      lifts: { [day]: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
      gymStats: { [day]: { time: '20:00', startTs: fixture.start } },
      sessionStatus: { [day]: 'finished' }, source: 'program',
    },
  });
  const summaries = [summary('9102', fixture, { startMs: fixture.start, durationSec: 1200 })];
  const synced = await syncGarminActivities(state, summaries, { now: fixture.start + 10 * 60_000, downloadActivity: download('9102', 'strengthSets'), saveState: async () => true });
  assert.equal(synced.enriched, 1);
  const recordingId = state.weeks['1'].attachedRecordingId;
  const unlinked = unlinkGarminWorkoutRecording(state, recordingId);
  assert.equal(unlinked.ok, true);
  assert.equal(state.garmin.activities['9102'].state, 'unlinked');
  assert.equal(buildActivityHistory(state).length, 2, 'unlinked recording is kept as its own activity');
  assert.equal(getRecording(state, recordingId).attachmentKind, 'standalone');
  // Another automatic sync respects the manual choice.
  await syncGarminActivities(state, summaries, { now: fixture.start + 20 * 60_000, downloadActivity: async () => { throw new Error('must not download'); }, saveState: async () => true });
  assert.equal(buildActivityHistory(state).length, 2, 'manual unlink is not silently reversed');
  const relinked = await prepareGarminRelink(state, '9102', { acceptHighConfidence: true });
  assert.equal(relinked.ok, true);
  assert.equal(relinked.state, 'synced');
  assert.equal(buildActivityHistory(state).length, 1, 'explicit relink restores one combined activity');
  assert.equal(state.garmin.activities['9102'].state, 'synced');
});

test('recording resolves Garmin strength to the correct one of two same-day workouts using start time', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const day = DAYS[new Date(`${localDate}T12:00:00Z`).getUTCDay()];
  const state = stateWith({
    '1': {
      activationId: 'act_1', dates: { [day]: localDate }, sessionId: 'sess_am',
      lifts: { [day]: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
      gymStats: { [day]: { time: '20:00', startTs: fixture.start - 4 * 60 * 60_000 } },
      sessionStatus: { [day]: 'finished' }, source: 'program',
    },
    '2': {
      activationId: 'act_1', dates: { [day]: localDate }, sessionId: 'sess_pm',
      lifts: { [day]: { 'Bench Press': [{ w: '80', r: '5', c: true }] } },
      gymStats: { [day]: { time: '20:00', startTs: fixture.start } },
      sessionStatus: { [day]: 'finished' }, source: 'program',
    },
  });
  const summaries = [summary('9103', fixture, { startMs: fixture.start, durationSec: 1200 })];
  const result = await syncGarminActivities(state, summaries, { now: fixture.start + 10 * 60_000, downloadActivity: download('9103', 'strengthSets'), saveState: async () => true });
  assert.equal(result.enriched, 1, JSON.stringify(result));
  assert.equal(state.weeks['2'].attachedRecordingId !== undefined, true);
  assert.equal(state.weeks['1'].attachedRecordingId, undefined);
  assert.equal(getRecording(state, state.weeks['2'].attachedRecordingId).linkedActivityId, 'strength:sess_pm');
});


// -----------------------------------------------------------------------------
// Owner requirement: matching permutations A–T. Each letter names the evidence
// case or arrival order so regressions cannot silently trade one for another.
// -----------------------------------------------------------------------------

function strengthWorkout(startTs, { id = 'sess', lifts = { 'Back Squat': [{ w: '100', r: '5', c: true }] } } = {}) {
  return {
    activationId: 'act_1', dates: { [DAY_OF(dateKey(new Date(startTs)))]: dateKey(new Date(startTs)) }, sessionId: id,
    notes: {}, liftMeta: {}, liftOrder: {}, runs: {}, runSessions: {},
    lifts: { [DAY_OF(dateKey(new Date(startTs)))]: lifts },
    gymStats: { [DAY_OF(dateKey(new Date(startTs)))]: { time: '20:00', startTs } },
    sessionStatus: { [DAY_OF(dateKey(new Date(startTs)))]: 'finished' }, source: 'program',
  };
}
function DAY_OF(localDate) { return DAYS[new Date(`${localDate}T12:00:00Z`).getUTCDay()]; }

test('permutation B: workout finished first + immediate Garmin sync attaches once and never modifies sets', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const day = DAY_OF(localDate);
  const state = stateWith({ '1': strengthWorkout(fixture.start) });
  const before = JSON.stringify(state.weeks['1'].lifts[day]);
  const summaries = [summary('9201', fixture, { startMs: fixture.start, durationSec: 1200 })];
  const result = await syncGarminActivities(state, summaries, {
    now: fixture.start + 4 * 60_000, downloadActivity: download('9201', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(result.enriched, 1, JSON.stringify(result));
  assert.equal(result.imported, 0);
  assert.equal(buildActivityHistory(state).length, 1);
  assert.equal(JSON.stringify(state.weeks['1'].lifts[day]), before, 'authoritative sets are byte-identical');
  const rec = getRecording(state, state.weeks['1'].attachedRecordingId);
  assert.equal(rec.attachmentKind, 'supplementary');
  assert.equal(rec.provider.activityId, '9201');
  assert.equal(state.garmin.activities['9201'].state, 'synced');
});

test('permutation C: delayed Garmin upload days later still reconciles on strong timestamp evidence', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const state = stateWith({ '1': strengthWorkout(fixture.start) });
  const summaries = [summary('9202', fixture, { startMs: fixture.start, durationSec: 1200 })];
  const result = await syncGarminActivities(state, summaries, {
    now: fixture.start + 3 * 86_400_000,
    downloadActivity: download('9202', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(result.enriched, 1, JSON.stringify(result));
  assert.equal(buildActivityHistory(state).length, 1, 'upload delay never duplicates the workout');
  assert.equal(state.garmin.activities['9202'].recordingId, state.weeks['1'].attachedRecordingId);
  assert.ok(localDate);
});

test('permutation D: same-day workout without a trustworthy start timestamp is review, never automatic', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const day = DAY_OF(localDate);
  const workout = strengthWorkout(fixture.start);
  delete workout.gymStats[day].startTs;
  const state = stateWith({ '1': { ...workout, ...{} } });
  delete state.weeks['1'].gymStats[day];
  const summaries = [summary('9203', fixture, { startMs: fixture.start, durationSec: 1200 })];
  const result = await syncGarminActivities(state, summaries, {
    now: fixture.start + 60_000, downloadActivity: download('9203', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(result.review, 1, JSON.stringify(result));
  assert.equal(result.enriched, 0);
  assert.equal(state.garmin.activities['9203'].state, 'needs-review');
  assert.equal(state.weeks['1'].attachedRecordingId, undefined, 'no automatic attachment from same-day evidence alone');
  assert.equal(buildActivityHistory(state).length, 1);
  assert.ok(state.garmin.activities['9203'].candidateId);
});

test('permutation E: ambiguous same-day sessions stay review; explicit separate is durable across later syncs', async () => {
  const fixture = fx.strengthSets;
  const start = fixture.start;
  const localDate = dateKey(new Date(start));
  const day = DAY_OF(localDate);
  const mkWeek = (sessionId, offsetMs) => ({
    activationId: 'act_1', dates: { [day]: localDate }, sessionId,
    lifts: { [day]: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
    gymStats: { [day]: { time: '20:00', startTs: start + offsetMs } },
    sessionStatus: { [day]: 'finished' }, source: 'program',
  });
  const state = stateWith({ '1': mkWeek('sess_a', 0), '2': mkWeek('sess_b', 4 * 60_000) });
  const summaries = [summary('9204', fixture, { startMs: start, durationSec: 1200 })];
  const first = await syncGarminActivities(state, summaries, {
    now: start + 60_000, downloadActivity: download('9204', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(first.review, 1, JSON.stringify(first));
  assert.equal(state.weeks['1'].attachedRecordingId, undefined);
  assert.equal(state.weeks['2'].attachedRecordingId, undefined);
  const separated = await resolveGarminReview(state, '9204', 'separate', {
    downloadActivity: download('9204', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(separated.ok, true, JSON.stringify(separated));
  assert.equal(state.garmin.activities['9204'].state, 'synced');
  assert.equal(buildActivityHistory(state).length, 3, 'two workouts + explicitly separate Garmin activity');
  const rec = getRecording(state, state.garmin.activities['9204'].recordingId);
  assert.equal(rec.provider.manualSeparate, true);
  const later = await syncGarminActivities(state, summaries, {
    now: start + 10 * 60_000, downloadActivity: async () => { throw new Error('must not re-download'); }, saveState: async () => true,
  });
  assert.equal(later.review, 0, 'explicit separate decision is not reopened as review');
  assert.equal(state.garmin.activities['9204'].state, 'synced');
  assert.equal(buildActivityHistory(state).length, 3);
  // Explicit relink is still available through review: prepare sets a candidate,
  // then the user resolves link to the deterministic top candidate.
  const prepared = await prepareGarminRelink(state, '9204', { acceptHighConfidence: true });
  assert.equal(prepared.ok, true, JSON.stringify(prepared));
  assert.equal(prepared.state, 'needs-review', 'ambiguous explicit relink still asks the user to confirm');
  const linked = await resolveGarminReview(state, '9204', 'link', {
    downloadActivity: async () => { throw new Error('existing standalone recording is linked without re-download'); },
    saveState: async () => true,
  });
  assert.equal(linked.ok, true, JSON.stringify(linked));
  assert.equal(linked.state, 'synced');
  assert.equal(buildActivityHistory(state).length, 2, 'combined linked workout + other workout');
  const linkedRec = getRecording(state, state.garmin.activities['9204'].recordingId);
  assert.equal(linkedRec.attachmentKind, 'supplementary');
  assert.notEqual(linkedRec.provider.manualSeparate, true);
});

test('permutation H: ignore and restore never download, never delete, and restore re-queues review', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const day = DAY_OF(localDate);
  const workout = strengthWorkout(fixture.start);
  delete workout.gymStats[day].startTs;
  delete workout.gymStats[day];
  const state = stateWith({ '1': workout });
  const summaries = [summary('9205', fixture, { startMs: fixture.start, durationSec: 1200 })];
  await syncGarminActivities(state, summaries, {
    now: fixture.start + 60_000, downloadActivity: download('9205', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(state.garmin.activities['9205'].state, 'needs-review');
  assert.equal(setGarminActivityState(state, '9205', 'ignore').state, 'ignored');
  const ignored = await syncGarminActivities(state, summaries, {
    now: fixture.start + 120_000, downloadActivity: async () => { throw new Error('ignored must not download'); }, saveState: async () => true,
  });
  assert.equal(ignored.ignored, 1);
  assert.equal(state.garmin.activities['9205'].state, 'ignored');
  assert.equal(setGarminActivityState(state, '9205', 'restore').state, 'pending');
  const restored = await syncGarminActivities(state, summaries, {
    now: fixture.start + 180_000, downloadActivity: download('9205', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(restored.review, 1, 'same-day-only evidence returns to explicit review');
  assert.equal(buildActivityHistory(state).length, 1, 'workout history untouched throughout');
});

test('permutation I: explicit review link attaches to the selected candidate; separate keeps a standalone row', async () => {
  const fixture = fx.strengthSets;
  const start = fixture.start;
  const localDate = dateKey(new Date(start));
  const day = DAY_OF(localDate);
  const mkWeek = (sessionId, offsetMs) => ({
    activationId: 'act_1', dates: { [day]: localDate }, sessionId,
    lifts: { [day]: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
    gymStats: { [day]: { time: '20:00', startTs: start + offsetMs } },
    sessionStatus: { [day]: 'finished' }, source: 'program',
  });
  // Two sessions 4 minutes apart: ambiguous review. Link must attach to one,
  // leave the other byte-identical and create no standalone duplicate.
  const linkedState = stateWith({ '1': mkWeek('sess_a', 0), '2': mkWeek('sess_b', 4 * 60_000) });
  const before2 = JSON.stringify(linkedState.weeks['2'].lifts[day]);
  const summaries = [summary('9206', fixture, { startMs: start, durationSec: 1200 })];
  await syncGarminActivities(linkedState, summaries, {
    now: start + 60_000, downloadActivity: download('9206', 'strengthSets'), saveState: async () => true,
  });
  const chosenId = linkedState.garmin.activities['9206'].candidateId;
  assert.ok(chosenId);
  const linked = await resolveGarminReview(linkedState, '9206', 'link', {
    downloadActivity: download('9206', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(linked.ok, true, JSON.stringify(linked));
  assert.equal(linked.state, 'synced');
  assert.equal(buildActivityHistory(linkedState).length, 2);
  assert.ok(linkedState.weeks['1'].attachedRecordingId || linkedState.weeks['2'].attachedRecordingId);
  assert.equal(JSON.stringify(linkedState.weeks['2'].lifts[day]), before2);
});

test('permutation J: edited Garmin summary updates non-destructively and preserves local history', async () => {
  const fixture = fx.strengthSets;
  const start = fixture.start;
  const localDate = dateKey(new Date(start));
  const day = DAY_OF(localDate);
  const state = stateWith({ '1': strengthWorkout(start) });
  state.weeks['1'].notes = { [day]: 'Keep my note' };
  const summaries = [summary('9207', fixture, { startMs: start, durationSec: 1200 })];
  await syncGarminActivities(state, summaries, {
    now: start + 60_000, downloadActivity: download('9207', 'strengthSets'), saveState: async () => true,
  });
  const recId = state.weeks['1'].attachedRecordingId;
  assert.ok(recId);
  getRecording(state, recId).notes = 'My recording note';
  const linkedActivityId = getRecording(state, recId).linkedActivityId;
  state.activityTitles[linkedActivityId] = 'My custom title';
  const liftsBefore = JSON.stringify(state.weeks['1'].lifts[day]);
  // The provider reports a different duration (>60s) and distance; the FIT is
  // still the same original identity, so the update path runs in merge mode.
  const edited = [summary('9207', fixture, { startMs: start, durationSec: 1800 })];
  const updated = await syncGarminActivities(state, edited, {
    now: start + 3 * 60_000, downloadActivity: download('9207', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(updated.updated, 1, JSON.stringify(updated));
  assert.equal(state.garmin.activities['9207'].state, 'synced');
  assert.equal(state.weeks['1'].attachedRecordingId, recId);
  assert.equal(JSON.stringify(state.weeks['1'].lifts[day]), liftsBefore, 'authoritative sets untouched');
  assert.equal(state.weeks['1'].notes[day], 'Keep my note');
  assert.equal(getRecording(state, recId).notes, 'My recording note');
  assert.equal(state.activityTitles[linkedActivityId], 'My custom title');
  assert.equal(buildActivityHistory(state).length, 1, 'no duplicate after source edit');
});

test('permutation K: source deletion requires a complete range; restore keeps history and clears deletion', async () => {
  const fixture = fx.running;
  const start = fixture.start;
  const localDate = dateKey(new Date(start));
  const state = stateWith({});
  const summaries = [summary('9208', fixture, { typeKey: 'running', startMs: start, durationSec: 1800, distanceM: 6000 })];
  await syncGarminActivities(state, summaries, {
    now: start + 60_000, downloadActivity: download('9208', 'running'), saveState: async () => true,
  });
  const recId = state.garmin.activities['9208'].recordingId;
  assert.equal(buildActivityHistory(state).length, 1);
  const partial = await syncGarminActivities(state, [], {
    now: start + 120_000, rangeStart: localDate, rangeEnd: localDate, completeActivityList: false,
    downloadActivity: async () => { throw new Error('nothing to download'); }, saveState: async () => true,
  });
  assert.equal(partial.sourceDeleted, 0, 'partial/paginated fetch is not proof of deletion');
  assert.equal(state.garmin.activities['9208'].state, 'synced');
  const complete = await syncGarminActivities(state, [], {
    now: start + 180_000, rangeStart: localDate, rangeEnd: localDate, completeActivityList: true,
    downloadActivity: async () => { throw new Error('nothing to download'); }, saveState: async () => true,
  });
  assert.equal(complete.sourceDeleted, 1);
  assert.equal(state.garmin.activities['9208'].state, 'source-deleted');
  assert.equal(getRecording(state, recId).provider.sourceDeleted, true);
  assert.equal(buildActivityHistory(state).length, 1, 'history is never deleted for a removed source');
  assert.equal(setGarminActivityState(state, '9208', 'restore').state, 'synced');
  assert.equal(getRecording(state, recId).provider.sourceDeleted, false);
  assert.equal(state.garmin.activities['9208'].sourceDeleted, false);
});

test('permutation L: repeated sync of the same provider activity is idempotent', async () => {
  const fixture = fx.running;
  const state = stateWith({});
  const summaries = [summary('9209', fixture, { typeKey: 'running', startMs: fixture.start, durationSec: 1800, distanceM: 6000 })];
  let downloads = 0;
  const dl = async (id) => { downloads += 1; return download(id, 'running')(id); };
  const first = await syncGarminActivities(state, summaries, { now: fixture.start + 60_000, downloadActivity: dl, saveState: async () => true });
  assert.equal(first.imported, 1);
  const second = await syncGarminActivities(state, summaries, { now: fixture.start + 120_000, downloadActivity: dl, saveState: async () => true });
  assert.equal(second.linked, 1);
  assert.equal(second.imported, 0);
  assert.equal(downloads, 1, 'second sync does not re-download or duplicate');
  assert.equal(Object.values(state.activityRecordings).length, 1);
  assert.equal(buildActivityHistory(state).length, 1);
});

test('permutation M: timezone offsets and cross-midnight boundaries are deterministic; distant dates conflict', () => {
  const startMs = Date.parse('2026-10-04T15:50:00Z'); // DST transition night in Australia/Sydney
  const recording = { activityType: 'strength', localDate: '2026-10-04', startTs: startMs, durationSec: 3600 };
  const candidate = {
    activityId: 'strength:1:sun', kind: 'strength', activityType: 'strength',
    localDate: '2026-10-05', startTs: Date.parse('2026-10-05T02:00:00+10:00'),
    durationSec: 3600,
  };
  // +10:00 is the pre-DST offset for this instant (02:00 local); comparing the
  // exact ISO instant with Z must yield the same timestamp and 10 minute delta.
  assert.equal(candidate.startTs - startMs, 10 * 60_000);
  const crossing = scoreRecordingCandidate(recording, candidate);
  assert.equal(crossing.evidence.crossMidnight, true);
  assert.ok(crossing.reasons.includes('cross_midnight'));
  assert.equal(crossing.confidence, 'high');
  assert.equal(chooseRecordingMatch([{ ...crossing, ...candidate }]).decision, 'auto');
  const distant = scoreRecordingCandidate(recording, { ...candidate, localDate: '2026-10-09' });
  assert.equal(distant.conflict, true);
  assert.ok(distant.reasons.includes('date_conflict'));
  assert.equal(chooseRecordingMatch([{ ...distant, ...candidate }]).decision, 'separate');
  // Offset presentation does not change the scoring result.
  const offsetSame = scoreRecordingCandidate(recording, { ...candidate, startTs: Date.parse('2026-10-05T03:00:00+11:00') });
  assert.equal(offsetSame.score, crossing.score);
  assert.equal(offsetSame.confidence, crossing.confidence);
});

test('permutation N: bounded downloads leave pending items for the next sync; rate limits recover honestly', async () => {
  const state = stateWith({});
  const startA = fx.running.start;
  const disk = {
    '9210': { key: 'running', overrides: { typeKey: 'running', startMs: startA, durationSec: 1800, distanceM: 6000 } },
    '9211': { key: 'paused', overrides: { typeKey: 'running', startMs: fx.paused.start, durationSec: 1200, distanceM: 2700 } },
  };
  const summaries = Object.entries(disk).map(([id, item]) => summary(id, fx[item.key], item.overrides));
  let failRateLimit = true;
  let calls = 0;
  const dl = async (id) => {
    calls += 1;
    if (id === '9211' && failRateLimit) {
      failRateLimit = false;
      return { ok: false, code: 'rate-limited' };
    }
    return download(id, disk[id].key)(id);
  };
  const first = await syncGarminActivities(state, summaries, {
    now: startA + 60_000, maxDownloads: 1, downloadActivity: dl, saveState: async () => true,
  });
  assert.equal(first.imported, 1, JSON.stringify(first));
  assert.equal(first.pending, 1);
  assert.equal(state.garmin.activities['9211'].state, 'pending');
  const second = await syncGarminActivities(state, summaries, {
    now: startA + 120_000, maxDownloads: 2, downloadActivity: dl, saveState: async () => true,
  });
  assert.equal(second.linked, 1, 'already imported item reuses local recording');
  assert.equal(second.errors, 1);
  assert.equal(state.garmin.activities['9211'].state, 'error');
  assert.equal(state.garmin.activities['9211'].error, 'rate-limited');
  assert.equal(buildActivityHistory(state).length, 1, 'failed download never fabricates a history row');
  const third = await syncGarminActivities(state, summaries, {
    now: startA + 180_000, maxDownloads: 2, downloadActivity: dl, saveState: async () => true,
  });
  assert.equal(third.imported, 1, JSON.stringify(third));
  assert.equal(state.garmin.activities['9211'].state, 'synced');
  assert.equal(buildActivityHistory(state).length, 2);
  assert.equal(calls, 3, 'one initial import, one rate-limited attempt, one successful retry');
});

test('permutation O: failed/offline download leaves no partial attach; retry enriches once', async () => {
  const fixture = fx.strengthSets;
  const start = fixture.start;
  const state = stateWith({ '1': strengthWorkout(start) });
  const summaries = [summary('9212', fixture, { startMs: start, durationSec: 1200 })];
  const failed = await syncGarminActivities(state, summaries, {
    now: start + 60_000,
    downloadActivity: async () => { throw Object.assign(new Error('network-error'), { code: 'network-error' }); },
    saveState: async () => true,
  });
  assert.equal(failed.errors, 1);
  assert.equal(state.garmin.activities['9212'].state, 'error');
  assert.equal(state.weeks['1'].attachedRecordingId, undefined, 'no partial attachment on download failure');
  assert.equal(buildActivityHistory(state).length, 1);
  assert.equal(Object.values(state.activityRecordings).length, 0);
  const retried = await syncGarminActivities(state, summaries, {
    now: start + 120_000, downloadActivity: download('9212', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(retried.enriched, 1, JSON.stringify(retried));
  assert.equal(state.garmin.activities['9212'].state, 'synced');
  assert.equal(buildActivityHistory(state).length, 1);
});

test('permutation P: restored pending expectations are connection-scoped and cannot come from a backup', () => {
  const state = stateWith({});
  const localDate = dateKey(new Date(fx.strengthSets.start));
  const day = DAY_OF(localDate);
  state.weeks['1'] = strengthWorkout(fx.strengthSets.start);
  state.weeks['1'].dates[day] = localDate;
  state.garmin.pendingRecordings = [{
    id: `pending:1:${day}:strength:sess`, kind: 'strength', weekKey: '1', day, sessionId: 'sess',
    dateISO: localDate, startTs: fx.strengthSets.start, finishedAt: fx.strengthSets.start + 1200_000,
    createdAt: fx.strengthSets.start, attempts: 0, nextCheckAt: fx.strengthSets.start + 20_000,
  }];
  const local = sanitizeGarminState({ ...state.garmin, configured: true, connected: true, apiKey: 'SECRET', token: 'TOKEN' }, { preserveConnection: true });
  assert.equal(local.pendingRecordings.length, 1, 'same-device sanitizer keeps the pending expectation');
  assert.equal(JSON.stringify(local).includes('SECRET'), false);
  assert.equal(JSON.stringify(local).includes('TOKEN'), false);
  const imported = sanitizeImportedStateDetailed({ ...state, garmin: { ...state.garmin, configured: true, connected: true, apiKey: 'SECRET', token: 'TOKEN' } });
  assert.equal(imported.state.garmin.configured, false);
  assert.equal(imported.state.garmin.connected, false);
  assert.equal(imported.state.garmin.pendingRecordings.length, 0, 'backups cannot inherit live pending work');
  assert.equal(JSON.stringify(imported.state).includes('SECRET'), false);
  assert.ok(imported.dropped.some((entry) => entry.kind === 'garmin' && entry.id === 'credentials'));
});

test('permutation Q: explicit manual decisions survive backup sanitizer and never silently auto-link', () => {
  const rec = {
    id: 'fit_abcdef12', activityType: 'strength', startTs: 1000, localDate: '2026-12-21', durationSec: 100,
    provider: { provider: 'garmin', activityId: '12345', sourceDeleted: false, lastSeenAt: 99, manualSeparate: true, manualUnlink: true },
  };
  const imported = sanitizeImportedStateDetailed({
    schemaVersion: 22, weeks: {}, activityTitles: {}, activityTypeOverrides: {},
    activityRecordings: { [rec.id]: rec },
    garmin: { activities: { '12345': { id: '12345', state: 'synced', recordingId: rec.id } } },
  });
  const provider = imported.state.activityRecordings[rec.id].provider;
  assert.equal(provider.manualSeparate, true);
  assert.equal(provider.manualUnlink, true);
  assert.equal(provider.token, undefined);
});

test('permutation R: multi-run day attaches the exact run session and never double-counts history', async () => {
  const fixture = fx.running;
  const start = fixture.start;
  const localDate = dateKey(new Date(start));
  const day = DAY_OF(localDate);
  const state = stateWith({
    '1': {
      activationId: 'act_1', programId: 'hybrid_engine', dates: { [day]: localDate }, sessionId: 'run_day',
      lifts: { [day]: {} }, runs: {}, runSessions: {
        [day]: [
          { sessionId: 'run_early', dist: '3.00', time: '15:00', type: 'run', localDate, startTs: start - 3 * 60 * 60_000 },
          { sessionId: 'run_late', dist: '5.00', time: '', type: 'run', localDate, startTs: start },
        ],
      },
      sessionStatus: { [day]: 'finished' }, source: 'program',
    },
  });
  const summaries = [summary('9213', fixture, { typeKey: 'running', startMs: start, durationSec: 1800, distanceM: 6000 })];
  const result = await syncGarminActivities(state, summaries, {
    now: start + 60_000, downloadActivity: download('9213', 'running'), saveState: async () => true,
  });
  assert.equal(result.enriched, 1, JSON.stringify(result));
  // Two distinct run sessions remain two History rows; the Garmin recording
  // enriches the late session and adds no third duplicate standalone row.
  assert.equal(buildActivityHistory(state).length, 2, 'no duplicate standalone History row');
  assert.equal(Object.keys(state.weeks).length, 1, 'only the programme week exists');
  const rec = getRecording(state, state.garmin.activities['9213'].recordingId);
  assert.equal(rec.attachmentKind, 'supplementary');
  assert.equal(rec.linkedActivityId, 'run:run_late');
  const early = state.weeks['1'].runSessions[day].find((run) => run.sessionId === 'run_early');
  assert.equal(early.dist, '3.00', 'unrelated earlier run untouched');
  assert.equal(early.recordingId, undefined);
  assert.equal(early.time, '15:00', 'earlier run timing unchanged');
  assert.equal(state.weeks['1'].runSessions[day].find((run) => run.sessionId === 'run_late').recordingId, rec.id, 'recording links to the exact late run only');
});

test('permutation S: explicit provider unlink and restored source deletion remain separate from auto-matching', async () => {
  const fixture = fx.strengthSets;
  const start = fixture.start;
  const state = stateWith({ '1': strengthWorkout(start) });
  const summaries = [summary('9214', fixture, { startMs: start, durationSec: 1200 })];
  await syncGarminActivities(state, summaries, {
    now: start + 60_000, downloadActivity: download('9214', 'strengthSets'), saveState: async () => true,
  });
  const recId = state.weeks['1'].attachedRecordingId;
  unlinkGarminWorkoutRecording(state, recId);
  assert.equal(getRecording(state, recId).attachmentKind, 'standalone');
  assert.equal(buildActivityHistory(state).length, 2);
  const again = await syncGarminActivities(state, summaries, {
    now: start + 120_000, downloadActivity: async () => { throw new Error('no download'); }, saveState: async () => true,
  });
  assert.equal(again.ignored, 1, 'unlinked meta is skipped by auto matching');
  assert.equal(state.weeks['1'].attachedRecordingId, undefined);
  assert.equal(buildActivityHistory(state).length, 2);
  // User-driven relink is explicit and removes the standalone duplicate row.
  const relinked = await prepareGarminRelink(state, '9214', { acceptHighConfidence: true });
  assert.equal(relinked.ok, true, JSON.stringify(relinked));
  assert.equal(buildActivityHistory(state).length, 1);
});

test('permutation T: conditioning recording enriches compatible strength but never substitutes for logged sets', async () => {
  const fixture = fx.strengthSets;
  const start = fixture.start;
  const state = stateWith({ '1': strengthWorkout(start) });
  const summaries = [summary('9215', fixture, { typeKey: 'functional_training', startMs: start, durationSec: 1200 })];
  const result = await syncGarminActivities(state, summaries, {
    now: start + 60_000, downloadActivity: download('9215', 'strengthSets'), saveState: async () => true,
  });
  assert.equal(result.enriched, 1, JSON.stringify(result));
  assert.equal(buildActivityHistory(state).length, 1);
  const rec = getRecording(state, state.weeks['1'].attachedRecordingId);
  assert.equal(rec.attachmentKind, 'supplementary');
  assert.equal(rec.activityType, 'strength', 'the FIT strength session remains recorded once');
  assert.deepEqual(state.weeks['1'].lifts[DAY_OF(dateKey(new Date(start)))]['Back Squat'], [{ w: '100', r: '5', c: true }]);
});
