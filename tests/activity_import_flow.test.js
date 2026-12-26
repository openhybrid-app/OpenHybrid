// =============================================================================
// FIT IMPORT FLOW — preview, duplicate/reimport, attach/enrich/detach, atomic
// stream+state commit, rollback, cleanup and backup/merge integrity.
// =============================================================================
import 'fake-indexeddb/auto';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { requiredFitFixtures } from '../scripts/lib/fit-fixture.mjs';
import {
  parseFitFiles, previewFitItems, buildFitImportPlan, commitFitImportActions,
  summarizeFitImportResult,
} from '../js/portability/import-fit.js';
import {
  findImportMatches, findAlternateRecordingMatches, applyAttachRecording, applyLegacyEnrichment, detachRecording,
  deleteStandaloneRecordingActivity, restoreStandaloneRecordingActivity,
  setRecordingActivityType, getRecording, recordingForActivity,
} from '../js/activities/recordings.js';
import { parseFitActivityBytes, buildFitRecording } from '../js/fit/fit-engine.js';
import { compareRecordings } from '../js/activities/recording-reconcile.js';
import { buildActivityDetailModel, renderActivityDetailHTML } from '../js/activities/activity-detail.js';
import { buildActivityHistory } from '../js/activities/model.js';
import { collectRunningHistory } from '../js/analytics/running-detail.js';
import {
  getAllActivityStreams, getActivityStream, saveActivityStream, deleteActivityStream,
} from '../js/db.js';
import { validateImport } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';

const DB_NAME = 'HybridTrainingDB';
const fx = requiredFitFixtures();
const asFile = (fixture, name = fixture.name) => ({
  name, size: fixture.buffer.byteLength,
  async arrayBuffer() { return fixture.buffer.buffer.slice(fixture.buffer.byteOffset, fixture.buffer.byteOffset + fixture.buffer.byteLength); },
});
const parsedOf = async (...keys) => parseFitFiles(keys.map((key) => asFile(fx[key], fx[key].name)));
const itemOf = (recording, stream, key = 'f45') => ({
  ok: true, fileName: fx[key]?.name || 'activity.fit', fileSize: fx[key]?.buffer?.byteLength || 0, recording, stream,
});
async function parsedVariant(key, mutate, { fileName = fx[key].name } = {}) {
  const parsed = await parseFitActivityBytes(fx[key].buffer);
  assert.equal(parsed.ok, true);
  const data = structuredClone(parsed.data);
  if (mutate) mutate(data);
  const built = buildFitRecording(data, { fileName, fileSize: fx[key].buffer.byteLength });
  assert.equal(built.ok, true);
  return itemOf(built.recording, built.stream, key);
}
function stripPowerFromRunning(data) {
  for (const rec of data.records || []) delete rec.power;
  const session = data.sessions?.[0];
  if (session) { delete session.avg_power; delete session.max_power; }
  for (const lap of data.laps || []) delete lap.avg_power;
}
function makeRunningPoor(data) {
  stripPowerFromRunning(data);
  for (const rec of data.records || []) {
    delete rec.position_lat; delete rec.position_long;
    delete rec.cadence; delete rec.altitude; delete rec.temperature;
    delete rec.vertical_oscillation; delete rec.stance_time_percent;
    delete rec.stance_time; delete rec.step_length; delete rec.vertical_ratio; delete rec.stance_time_balance;
  }
  const session = data.sessions?.[0];
  if (session) {
    delete session.avg_cadence; delete session.total_ascent; delete session.total_descent;
    delete session.avg_altitude; delete session.max_altitude; delete session.min_altitude;
    delete session.avg_temperature; delete session.max_temperature;
    delete session.avg_vertical_oscillation; delete session.avg_stance_time_percent;
    delete session.avg_stance_time; delete session.avg_step_length;
    delete session.end_position_lat; delete session.end_position_long;
  }
  for (const lap of data.laps || []) {
    delete lap.total_ascent; delete lap.total_descent; delete lap.avg_altitude;
    delete lap.max_altitude; delete lap.min_altitude; delete lap.avg_temperature;
    delete lap.avg_cadence; delete lap.avg_speed;
  }
  data.records = (data.records || []).slice(0, 120);
  data.laps = [];
}
function runningVariantWithChangedCreated(data) {
  const fileId = data.file_ids?.[0] || data.file_id;
  if (fileId?.time_created instanceof Date) fileId.time_created = new Date(fileId.time_created.getTime() + 60 * 60 * 1000);
  else if (fileId) fileId.time_created = Date.parse('2026-12-20T00:00:00Z');
  if (fileId) delete fileId.serial_number;
}

function delDb() {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve(); req.onerror = () => resolve(); req.onblocked = () => resolve();
  });
}
function emptyState(weeks = {}) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1', activeActivationId: 'act_1',
    settings: { weightUnit: 'kg', distanceUnit: 'km' },
    weeks, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  };
}

beforeEach(async () => { await delDb(); });

test('import preview shows classification/duplicates/matches and never auto-attaches', async () => {
  const state = emptyState();
  const first = await parsedOf('f45', 'running', 'cycling', 'unknownSport');
  const preview = previewFitItems(state, first);
  assert.equal(preview.length, 4);
  assert.ok(preview.every((item) => item.status === 'ready' && !item.duplicate && item.defaultMode === 'new'));
  assert.deepEqual(preview.map((item) => item.selectedType), ['hiit', 'running', 'cycling', 'other']);
  assert.deepEqual(preview[0].options.map((option) => option.value), ['new']);
  const actions = buildFitImportPlan(preview, {});
  assert.equal(actions.length, 4);
  assert.ok(actions.every((action) => action.kind === 'new'));
  const result = await commitFitImportActions(state, actions, { saveState: async () => true });
  assert.equal(result.ok, true);
  assert.deepEqual(result.counts, { imported: 4, updated: 0, attached: 0, enriched: 0, skipped: 0, failed: 0 });
  assert.equal(result.writtenStreams, 4);
  assert.equal(summarizeFitImportResult(result), 'FIT import: 4 added');
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 4);
  assert.ok(rows.every((row) => row.origin === 'imported' && row.source === 'fit'));
  assert.equal(rows.find((row) => row.activityType === 'hiit').title, 'F45 Hollywood');
  assert.equal(rows.find((row) => row.activityType === 'walking'), undefined);
  assert.equal(rows.find((row) => row.activityType === 'cycling').kind, 'activity');
  // Streams live only in IndexedDB; appState summary JSON has no sample arrays.
  assert.equal((await getAllActivityStreams()).length, 4);
  const stateJson = JSON.stringify(state);
  assert.equal(stateJson.includes('"samples"'), false);
  assert.ok(stateJson.length < 100_000, 'appState stores summaries only');
});

test('duplicate re-import offers skip/update and never creates a duplicate row or double count', async () => {
  const state = emptyState();
  const parsed = await parsedOf('running');
  const preview = previewFitItems(state, parsed);
  const created = await commitFitImportActions(state, buildFitImportPlan(preview, {}), { saveState: async () => true });
  assert.equal(created.totalChanged, 1);
  const rowsBefore = buildActivityHistory(state);
  const runHistoryBefore = collectRunningHistory(state).records;
  assert.equal(rowsBefore.length, 1);
  assert.equal(runHistoryBefore.length, 1);
  assert.equal(runHistoryBefore[0].distanceKm, 6);

  const reimportPreview = previewFitItems(state, parsed);
  assert.equal(reimportPreview[0].duplicate, true);
  assert.equal(reimportPreview[0].defaultMode, 'skip');
  assert.deepEqual(reimportPreview[0].options.map((option) => option.value), ['skip', 'update']);
  const skipResult = await commitFitImportActions(state, buildFitImportPlan(reimportPreview, {}), { saveState: async () => true });
  assert.equal(skipResult.ok, true);
  assert.equal(skipResult.totalChanged, 0);
  assert.equal(skipResult.counts.skipped, 1);
  assert.equal(summarizeFitImportResult(skipResult), 'FIT import: 1 skipped');

  const item = reimportPreview[0];
  const updateActions = buildFitImportPlan(reimportPreview, { [item.key]: { mode: 'update' } });
  assert.equal(updateActions[0].kind, 'update');
  const updated = await commitFitImportActions(state, updateActions, { saveState: async () => true });
  assert.equal(updated.ok, true);
  assert.equal(updated.counts.updated, 1);
  assert.equal(buildActivityHistory(state).length, 1);
  const recordings = Object.values(state.activityRecordings);
  assert.equal(recordings.length, 1);
  assert.equal(recordings[0].attachmentKind, 'standalone');
  assert.equal(getRecording(state, recordings[0].id).id, recordings[0].id);
  assert.equal((await getAllActivityStreams()).length, 1);
  assert.equal(state.weeks['arch:fit:' + recordings[0].id].runSessions.sat.length, 1);
  assert.equal(collectRunningHistory(state).records.length, 1);
});

test('import-time custom workout name and classification override store custom metadata without changing FIT provenance', async () => {
  const state = emptyState();
  const parsed = await parsedOf('walking');
  const preview = previewFitItems(state, parsed);
  const item = preview[0];
  const actions = buildFitImportPlan(preview, {
    [item.key]: { mode: 'new', activityType: 'hiking', title: '  Harbour foreshore 🥾  ' },
  });
  const result = await commitFitImportActions(state, actions, { saveState: async () => true });
  assert.equal(result.ok, true);
  const row = buildActivityHistory(state)[0];
  assert.equal(row.title, 'Harbour foreshore 🥾');
  assert.equal(row.activityType, 'hiking');
  assert.equal(row.kind, 'activity');
  const rec = Object.values(state.activityRecordings)[0];
  assert.equal(rec.activityType, 'hiking');
  assert.equal(rec.detectedActivityType, 'walking');
  assert.equal(rec.activityTypeSource, 'user');
  assert.equal(rec.recordedSport, 'walking');
  assert.equal(rec.originalTitle, 'Evening Recovery Run', 'source title stays separable from custom name');
  const actions2 = buildFitImportPlan(preview, { [item.key]: { mode: 'new', title: 'x'.repeat(120) } });
  assert.equal(actions2[0].kind, 'error');
  assert.match(actions2[0].error, /80 characters/);
});

test('uploading a FIT file can attach to an existing same-date strength workout with no second History row', async () => {
  const state = emptyState({
    '1': {
      activationId: 'act_1', source: 'manual', dates: { tue: '2026-12-15' },
      lifts: { tue: { Squat: [{ c: true, w: '100', r: '5' }] } }, liftOrder: { tue: ['Squat'] }, liftMeta: { tue: {} },
      gymStats: { tue: { time: '45:00', avgHR: '120' } }, notes: { tue: '' }, gymRpe: { tue: '' },
      runs: {}, runSessions: {},
    },
  });
  const parsed = await parsedOf('f45');
  const preview = previewFitItems(state, parsed);
  const item = preview[0];
  assert.equal(item.duplicate, false);
  assert.equal(item.matches.length, 1);
  assert.equal(item.matches[0].kind, 'strength');
  assert.equal(item.matches[0].activityId, 'strength:1:tue');
  assert.ok(item.options.some((option) => option.value === 'attach:0'));
  assert.equal(item.defaultMode, 'new', 'attachment is never auto-selected');
  const actions = buildFitImportPlan(preview, { [item.key]: { mode: 'attach:0' } });
  const result = await commitFitImportActions(state, actions, { saveState: async () => true });
  assert.equal(result.ok, true);
  assert.equal(result.counts.attached, 1);
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'strength:1:tue');
  assert.equal(rows[0].recordingId, item.recording.id);
  assert.equal(rows[0].workingSets, 1);
  assert.equal(rows[0].volume, 500);
  assert.equal(state.weeks['1'].lifts.tue.Squat[0].w, '100', 'OpenHybrid-confirmed set untouched');
  assert.equal(state.weeks['1'].attachedRecordingId, item.recording.id);
  const rec = getRecording(state, item.recording.id);
  assert.equal(rec.attachmentKind, 'supplementary');
  assert.equal(rec.linkedActivityId, 'strength:1:tue');
  assert.equal(rec.standaloneActivityId, null);
  assert.equal(recordingForActivity(state, 'strength:1:tue').id, item.recording.id);
  assert.equal((await getAllActivityStreams()).length, 1);
  // Detach clears only the sensor link and keeps the logged strength workout.
  const detached = detachRecording(state, item.recording.id);
  assert.equal(detached.ok, true);
  assert.equal(detached.deleteStream, true);
  assert.equal(getRecording(state, item.recording.id), null);
  assert.equal(state.weeks['1'].attachedRecordingId, undefined);
  const after = buildActivityHistory(state);
  assert.equal(after.length, 1);
  assert.equal(after[0].recordingId, null);
  assert.equal(after[0].workingSets, 1);
  assert.equal(state.weeks['1'].lifts.tue.Squat[0].w, '100');
});

test('run-session attachment links the exact session and replaces a previous sensor recording cleanly', async () => {
  const start = fx.running.start;
  const state = emptyState({
    '1': {
      activationId: 'act_1', dates: { sat: '2026-12-12' }, lifts: { sat: {} }, gymStats: { sat: {} },
      runs: {}, runSessions: { sat: [{ sessionId: 'run_a', source: 'manual', localDate: '2026-12-12', startTs: start, dist: '5.80', time: '29:00', type: 'run', splits: [] }] },
    },
  });
  const parsed = await parsedOf('running');
  const item = previewFitItems(state, parsed)[0];
  assert.equal(item.matches[0].activityId, 'run:run_a');
  const first = await commitFitImportActions(state, buildFitImportPlan([item], { [item.key]: { mode: 'attach:0' } }), { saveState: async () => true });
  assert.equal(first.counts.attached, 1);
  let rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'run:run_a');
  assert.equal(rows[0].recordingId, item.recording.id);
  assert.equal(state.weeks['1'].runSessions.sat[0].recordingId, item.recording.id);
  assert.equal(state.weeks['1'].runSessions.sat[0].dist, '5.80', 'logged distance is not overwritten');
  assert.equal(state.weeks['1'].runSessions.sat[0].avgHR, 145, 'missing HR field filled from recording');
  // Attach a different recording id to the same run session: old recording+stream cleaned.
  const secondRec = await importRecording('cycling');
  const attachResult = applyAttachRecording(state, secondRec.recording, { weekKey: '1', day: 'sat', kind: 'run', sessionId: 'run_a', activityId: 'run:run_a' }, { stream: secondRec.stream });
  assert.equal(attachResult.ok, true);
  assert.equal(attachResult.replacedRecordingId, item.recording.id);
  assert.equal(getRecording(state, item.recording.id), null);
  rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].recordingId, secondRec.recording.id);
  assert.equal(state.weeks['1'].runSessions.sat[0].dist, '5.80');
});

test('legacy imported FIT week can be enriched without adding a second row or double-counting runs', async () => {
  const parsed = await parsedOf('running');
  const recording = previewFitItems(emptyState(), parsed)[0].recording;
  const state = emptyState({
    'arch:fit:1700000000': {
      sessionId: 'run_fit_old', source: 'fit-import', sessionTitle: 'Imported Run',
      dates: { sat: '2026-12-12' }, lifts: { sat: {} }, gymStats: { sat: {} },
      runs: { sat: { sessionId: 'run_fit_old', dist: '6.00', time: '30:00' } },
      runSessions: { sat: [{ sessionId: 'run_fit_old', source: 'fit', localDate: '2026-12-12', startTs: recording.startTs, dist: '6.00', time: '30:00', type: 'run', splits: [] }] },
    },
  });
  const preview = previewFitItems(state, parsed)[0];
  assert.equal(preview.matches.length, 1);
  assert.equal(preview.matches[0].weekSource, 'fit-import');
  assert.ok(preview.options.some((option) => option.value === 'enrich:0' && /Enrich/.test(option.label)));
  assert.deepEqual(preview.options.map((option) => option.value), ['new', 'enrich:0']);
  const actions = buildFitImportPlan([preview], { [preview.key]: { mode: 'enrich:0' } });
  const result = await commitFitImportActions(state, actions, { saveState: async () => true });
  assert.equal(result.ok, true);
  assert.equal(result.counts.enriched, 1);
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'run:run_fit_old');
  assert.equal(rows[0].recordingId, recording.id);
  assert.equal(rows[0].title, 'Imported Run');
  assert.equal(collectRunningHistory(state).records.length, 1, 'no duplicate run metric record');
  const rec = getRecording(state, recording.id);
  assert.equal(rec.attachmentKind, 'legacy');
  assert.equal(rec.legacyEnriched, true);
  assert.equal(state.weeks['arch:fit:1700000000'].attachedRecordingId, recording.id);
});

test('a failed IndexedDB stream write aborts before state changes; a failed state save rolls back state and streams', async () => {
  const parsed = await parsedOf('running');
  const preview = previewFitItems(emptyState(), parsed);
  const plan = buildFitImportPlan(preview, {});
  const blocked = emptyState();
  await saveActivityStream({ id: 'fit_keepstream000001', samples: [{ timestamp: 1 }], recordingId: 'fit_keepstream000001' });
  const beforeBlocked = JSON.stringify(blocked);
  const failedWrite = await commitFitImportActions(blocked, plan, {
    saveState: async () => true,
    putStreams: async () => ({ ok: false, written: 0 }),
  });
  assert.equal(failedWrite.ok, false);
  assert.equal(failedWrite.reason, 'stream-save-failed');
  assert.equal(JSON.stringify(blocked), beforeBlocked);
  assert.equal((await getActivityStream(plan[0].recording.id)), null);
  assert.equal((await getAllActivityStreams()).length, 1, 'existing stream untouched');

  const state = emptyState();
  const before = JSON.stringify(state);
  const failedSave = await commitFitImportActions(state, plan, { saveState: async () => false });
  assert.equal(failedSave.ok, false);
  assert.equal(failedSave.reason, 'state-save-failed');
  assert.equal(JSON.stringify(state), before, 'appState restored after save failure');
  assert.equal(await getActivityStream(plan[0].recording.id), null, 'newly written stream rolled back');
  // Existing recording update rollback restores the previous stream bytes.
  const ok = await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, parsed), {}), { saveState: async () => true });
  assert.equal(ok.ok, true);
  const id = plan[0].recording.id;
  const existingStream = await getActivityStream(id);
  assert.ok(existingStream);
  const updatePreview = previewFitItems(state, await parsedOf('running'));
  const updatePlan = buildFitImportPlan(updatePreview, { [updatePreview[0].key]: { mode: 'update' } });
  updatePlan[0].stream = { ...updatePlan[0].stream, samples: updatePlan[0].stream.samples.slice(0, 5) };
  const failedUpdate = await commitFitImportActions(state, updatePlan, { saveState: async () => false });
  assert.equal(failedUpdate.ok, false);
  assert.equal((await getActivityStream(id)).samples.length, existingStream.samples.length);
  assert.equal(Object.values(state.activityRecordings)[0].streamSummary.sampleCount, existingStream.samples.length);
});

test('deleting a standalone imported activity is undoable in state and removes only its own stream after finalize', async () => {
  const state = emptyState();
  const parsed = await parsedOf('f45', 'running');
  const preview = previewFitItems(state, parsed);
  await commitFitImportActions(state, buildFitImportPlan(preview, {}), { saveState: async () => true });
  const rows = buildActivityHistory(state);
  const row = rows.find((entry) => entry.kind === 'activity');
  const recording = getRecording(state, row.recordingId);
  const snapshot = deleteStandaloneRecordingActivity(state, row.week, row.day, row.id);
  assert.equal(snapshot.ok, true);
  assert.equal(getRecording(state, recording.id), null);
  assert.equal(state.weeks[row.week], undefined);
  assert.equal(buildActivityHistory(state).some((entry) => entry.id === row.id), false);
  assert.equal((await getActivityStream(recording.id)) !== null, true, 'stream retained during Undo window');
  assert.equal(restoreStandaloneRecordingActivity(state, snapshot.snapshot), true);
  const restored = buildActivityHistory(state).find((entry) => entry.id === row.id);
  assert.equal(restored.title, 'F45 Hollywood');
  assert.equal((await getAllActivityStreams()).length, 2);
  // After the Undo window the caller deletes the stream; the other activity stays intact.
  await deleteActivityStream(recording.id);
  assert.equal(await getActivityStream(recording.id), null);
  assert.equal((await getAllActivityStreams()).length, 1);
});

test('changing a standalone recording type moves it to the right History family and keeps its custom name', async () => {
  const state = emptyState();
  const parsed = await parsedOf('running');
  const preview = previewFitItems(state, parsed);
  await commitFitImportActions(state, buildFitImportPlan(preview, {}), { saveState: async () => true });
  const rec = Object.values(state.activityRecordings)[0];
  const row = buildActivityHistory(state)[0];
  state.activityTitles[row.id] = { title: 'Actually a ride', updatedAt: 1 };
  const changed = setRecordingActivityType(state, rec.id, 'cycling');
  assert.equal(changed.ok, true);
  assert.equal(changed.previousActivityId, 'run:fit_' + rec.id.slice(4));
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, `activity:${rec.id}`);
  assert.equal(rows[0].kind, 'activity');
  assert.equal(rows[0].activityType, 'cycling');
  assert.equal(rows[0].title, 'Actually a ride');
  assert.equal(rows[0].recordingId, rec.id);
  assert.equal(currentRunSessions(state), 0, 'correcting away from run removes the run-session projection');
  assert.equal(collectRunningHistory(state).records.length, 0, 'corrected ride never counts as a run');
  // Changing back to a trail run restores a run row and keeps the title.
  setRecordingActivityType(state, rec.id, 'trail_running');
  const back = buildActivityHistory(state)[0];
  assert.equal(back.kind, 'run');
  assert.equal(back.id, `run:${rec.id}`);
  assert.equal(back.title, 'Actually a ride');
  assert.equal(back.activityType, 'trail_running');
  assert.equal(currentRunSessions(state), 1);
});

function currentRunSessions(state) {
  return Object.values(state.weeks).reduce((sum, week) => sum + Object.values(week.runSessions || {}).reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0), 0);
}

test('reimport update never downgrades richer saved channels on equal sample counts (richer → poorer)', async () => {
  const state = emptyState();
  const rich = await parsedOf('running');
  const created = await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, rich), {}), { saveState: async () => true });
  assert.equal(created.ok, true);
  const recId = rich[0].recording.id;
  const row = buildActivityHistory(state)[0];
  state.activityTitles[row.id] = { title: 'Harbour tempo', updatedAt: 1 };
  state.activityRecordings[recId].notes = 'Keep my note';
  const poor = await parsedVariant('running', stripPowerFromRunning);
  assert.equal(poor.recording.id, recId, 'same source identity despite channel availability change');
  assert.equal(poor.stream.samples.length, rich[0].stream.samples.length);
  const comparison = compareRecordings(poor.recording, state.activityRecordings[recId]);
  assert.equal(comparison.relation, 'existing-richer');
  assert.ok(comparison.removedChannels.includes('power'));
  const preview = previewFitItems(state, [poor])[0];
  assert.equal(preview.duplicate, true);
  assert.equal(preview.reconciliation.relation, 'existing-richer');
  assert.equal(preview.defaultMode, 'skip');
  assert.deepEqual(preview.options.map((option) => option.value), ['skip', 'update']);
  assert.match(preview.options.find((option) => option.value === 'update').label, /keep richer saved data/i);
  const result = await commitFitImportActions(state, buildFitImportPlan([preview], { [preview.key]: { mode: 'update' } }), { saveState: async () => true });
  assert.equal(result.ok, true);
  assert.equal(result.counts.updated, 1);
  assert.equal(result.writtenStreams, 1);
  const stream = await getActivityStream(recId);
  assert.equal(stream.samples.length, rich[0].stream.samples.length);
  assert.ok(stream.samples.every((sample) => sample.powerW != null), 'existing power channel survives');
  assert.ok(stream.samples.every((sample) => sample.hr != null && sample.elapsedSec != null));
  assert.equal(stream.laps.length, 3);
  const saved = getRecording(state, recId);
  assert.equal(saved.avgPowerW, 245);
  assert.equal(saved.maxPowerW, 310);
  assert.equal(saved.notes, 'Keep my note');
  assert.equal(saved.activityType, 'running');
  assert.equal(saved.streamSummary.hasPower, true);
  assert.equal(saved.streamSummary.sampleCount, 361);
  assert.equal(saved.originalTitle, 'Morning run');
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Harbour tempo');
  assert.equal(collectRunningHistory(state).records.length, 1);
  const updated = result.results.find((entry) => entry.status === 'updated');
  assert.ok(updated.reconciliation.channels.prior.includes('power'));
  assert.ok(updated.reconciliation.channels.merged.includes('power'));
});

test('reimport update preserves a much poorer file without erasing samples, route, laps or metadata', async () => {
  const state = emptyState();
  const rich = await parsedOf('running');
  await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, rich), {}), { saveState: async () => true });
  const recId = rich[0].recording.id;
  const row = buildActivityHistory(state)[0];
  state.activityTitles[row.id] = { title: 'Saved tempo', updatedAt: 1 };
  state.activityRecordings[recId].notes = 'Session note';
  const poor = await parsedVariant('running', makeRunningPoor);
  assert.equal(poor.recording.id, recId);
  assert.equal(poor.stream.samples.length, 120);
  const comparison = compareRecordings(poor.recording, state.activityRecordings[recId]);
  assert.equal(comparison.conflict, false);
  assert.equal(comparison.relation, 'existing-richer');
  const preview = previewFitItems(state, [poor])[0];
  assert.equal(preview.defaultMode, 'skip');
  const result = await commitFitImportActions(state, buildFitImportPlan([preview], { [preview.key]: { mode: 'update' } }), { saveState: async () => true });
  assert.equal(result.ok, true);
  assert.equal(result.counts.updated, 1);
  const stream = await getActivityStream(recId);
  assert.equal(stream.samples.length, 361, 'the fuller saved stream stays intact');
  assert.ok(stream.samples.every((sample) => sample.powerW != null && sample.cadence != null && sample.lat != null));
  assert.equal(stream.laps.length, 3);
  assert.equal(stream.routeCoordinates.length, 361);
  const saved = getRecording(state, recId);
  assert.equal(saved.routePointCount, 361);
  assert.equal(saved.avgPowerW, 245);
  assert.equal(saved.avgCadence, 168, '84 strides/min is presented as 168 steps/min');
  assert.equal(saved.cadenceUnit, 'spm');
  assert.equal(saved.cadenceNormalization.applied, true);
  assert.equal(stream.samples.find((sample) => sample.sourceCadence != null)?.sourceCadence, 84, 'raw stride cadence is kept on the stream');
  assert.equal(saved.totalAscentM, 24);
  assert.equal(saved.avgTemperatureC, 18);
  assert.equal(saved.avgVerticalOscillationMm, 82);
  assert.equal(saved.lapCount, 3);
  assert.equal(saved.notes, 'Session note');
  assert.equal(saved.streamSummary.hasGps, true);
  assert.equal(saved.streamSummary.hasPower, true);
  assert.equal(saved.streamSummary.sampleCount, 361);
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Saved tempo');
  const updated = result.results.find((entry) => entry.status === 'updated');
  assert.equal(updated.reconciliation.samples.prior, 361);
  assert.equal(updated.reconciliation.samples.merged, 361);
  assert.equal(updated.reconciliation.samples.priorOnly, 241);
  assert.equal(updated.reconciliation.arrays.laps.merged, 3);
  assert.ok(updated.reconciliation.channels.preserved.includes('power'));
  assert.ok(updated.reconciliation.channels.preserved.includes('gps'));
});

test('reimport update enriches a poorer saved recording from a richer file (poorer → richer)', async () => {
  const state = emptyState();
  const poor = await parsedVariant('running', makeRunningPoor);
  await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, [poor]), {}), { saveState: async () => true });
  const recId = poor.recording.id;
  const row = buildActivityHistory(state)[0];
  state.activityTitles[row.id] = { title: 'Morning intervals', updatedAt: 1 };
  state.activityRecordings[recId].notes = 'Notes survive enrichment';
  assert.equal((await getActivityStream(recId)).samples.length, 120);
  const rich = await parsedOf('running');
  assert.equal(rich[0].recording.id, recId);
  const preview = previewFitItems(state, rich)[0];
  assert.equal(preview.duplicate, true);
  assert.equal(preview.reconciliation.relation, 'incoming-richer');
  assert.equal(preview.defaultMode, 'skip');
  assert.deepEqual(preview.options.map((option) => option.value), ['skip', 'update']);
  assert.match(preview.options.find((option) => option.value === 'update').label, /Update saved recording data/i);
  const result = await commitFitImportActions(state, buildFitImportPlan([preview], { [preview.key]: { mode: 'update' } }), { saveState: async () => true });
  assert.equal(result.ok, true);
  assert.equal(result.counts.updated, 1);
  const stream = await getActivityStream(recId);
  assert.equal(stream.samples.length, 361);
  assert.ok(stream.samples.every((sample) => sample.powerW != null && sample.cadence != null && sample.lat != null));
  assert.equal(stream.laps.length, 3);
  assert.equal(stream.routeCoordinates.length, 361);
  const saved = getRecording(state, recId);
  assert.equal(saved.avgPowerW, 245);
  assert.equal(saved.avgCadence, 168, '84 strides/min is presented as 168 steps/min');
  assert.equal(saved.cadenceUnit, 'spm');
  assert.equal(saved.avgVerticalOscillationMm, 82);
  assert.equal(saved.lapCount, 3);
  assert.equal(saved.notes, 'Notes survive enrichment');
  assert.equal(saved.streamSummary.hasPower, true);
  assert.equal(saved.streamSummary.sampleCount, 361);
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, `run:${recId}`);
  assert.equal(rows[0].title, 'Morning intervals');
  assert.equal(collectRunningHistory(state).records.length, 1);
  assert.equal(collectRunningHistory(state).records[0].distanceKm, 6);
  const updated = result.results.find((entry) => entry.status === 'updated');
  assert.equal(updated.reconciliation.samples.prior, 120);
  assert.equal(updated.reconciliation.samples.incoming, 361);
  assert.equal(updated.reconciliation.samples.merged, 361);
  assert.ok(updated.reconciliation.channels.added.includes('power'));
  assert.ok(updated.reconciliation.channels.added.includes('gps'));
});

test('conflicting reimports require an explicit destructive Replace choice; Update keeps saved evidence and metadata', async () => {
  const state = emptyState();
  const rich = await parsedOf('running');
  await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, rich), {}), { saveState: async () => true });
  const recId = rich[0].recording.id;
  const row = buildActivityHistory(state)[0];
  state.activityTitles[row.id] = { title: 'Harbour tempo', updatedAt: 1 };
  state.activityRecordings[recId].notes = 'Coach note';
  // Explicit athlete classification override must survive update/replace.
  assert.equal(setRecordingActivityType(state, recId, 'trail_running', { stream: await getActivityStream(recId) }).ok, true);
  const conflict = await parsedVariant('running', (data) => {
    for (const rec of data.records || []) rec.heart_rate = 160;
    const session = data.sessions?.[0];
    if (session) { session.avg_heart_rate = 160; session.total_calories = 500; }
  });
  assert.equal(conflict.recording.id, recId);
  const comparison = compareRecordings(conflict.recording, state.activityRecordings[recId]);
  assert.equal(comparison.relation, 'conflict');
  assert.equal(comparison.conflict, true);
  assert.ok(comparison.conflicts.some((entry) => entry.field === 'avgHR'));
  assert.ok(comparison.conflicts.some((entry) => entry.field === 'calories'));
  const preview = previewFitItems(state, [conflict])[0];
  assert.equal(preview.duplicate, true);
  assert.equal(preview.reconciliation.conflict, true);
  assert.equal(preview.defaultMode, 'skip');
  assert.deepEqual(preview.options.map((option) => option.value), ['skip', 'update', 'replace']);
  // Default skip changes nothing.
  const beforeSkip = JSON.stringify(state);
  const skipped = await commitFitImportActions(state, buildFitImportPlan([preview], {}), { saveState: async () => true });
  assert.equal(skipped.counts.skipped, 1);
  assert.equal(skipped.totalChanged, 0);
  assert.equal(JSON.stringify(state), beforeSkip);
  // Safe Update keeps the existing conflicting values, channels, title/notes,
  // classification, link and run projection.
  const updated = await commitFitImportActions(state, buildFitImportPlan([preview], { [preview.key]: { mode: 'update' } }), { saveState: async () => true });
  assert.equal(updated.ok, true);
  assert.equal(updated.counts.updated, 1);
  const savedAfterUpdate = getRecording(state, recId);
  assert.equal(savedAfterUpdate.avgHR, 145);
  assert.equal(savedAfterUpdate.calories, 410);
  assert.equal(savedAfterUpdate.activityType, 'trail_running');
  assert.equal(savedAfterUpdate.activityTypeSource, 'user');
  assert.equal(savedAfterUpdate.notes, 'Coach note');
  const streamAfterUpdate = await getActivityStream(recId);
  assert.equal(streamAfterUpdate.samples[0].hr, rich[0].stream.samples[0].hr);
  let rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, `run:${recId}`);
  assert.equal(rows[0].title, 'Harbour tempo');
  assert.equal(rows[0].activityType, 'trail_running');
  assert.equal(currentRunSessions(state), 1);
  assert.equal(collectRunningHistory(state).records.length, 1);
  const updateResult = updated.results.find((entry) => entry.status === 'updated');
  assert.ok(updateResult.reconciliation.conflictCount > 0);
  // Explicit Replace is destructive for sensor data but preserves user metadata,
  // classification, link and the single run projection.
  const replacePreview = previewFitItems(state, [conflict])[0];
  const replacePlan = buildFitImportPlan([replacePreview], { [replacePreview.key]: { mode: 'replace' } });
  assert.equal(replacePlan[0].kind, 'replace');
  const replaced = await commitFitImportActions(state, replacePlan, { saveState: async () => true });
  assert.equal(replaced.ok, true);
  assert.equal(replaced.counts.updated, 1);
  const savedAfterReplace = getRecording(state, recId);
  assert.equal(savedAfterReplace.avgHR, 160);
  assert.equal(savedAfterReplace.calories, 500);
  assert.equal(savedAfterReplace.activityType, 'trail_running');
  assert.equal(savedAfterReplace.activityTypeSource, 'user');
  assert.equal(savedAfterReplace.notes, 'Coach note');
  assert.equal(savedAfterReplace.linkedActivityId, `run:${recId}`);
  assert.equal(savedAfterReplace.standaloneActivityId, `run:${recId}`);
  const streamAfterReplace = await getActivityStream(recId);
  assert.ok(streamAfterReplace.samples.every((sample) => sample.hr === 160));
  assert.equal(streamAfterReplace.laps.length, 3);
  rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, `run:${recId}`);
  assert.equal(rows[0].title, 'Harbour tempo');
  assert.equal(rows[0].activityType, 'trail_running');
  assert.equal(currentRunSessions(state), 1);
  assert.equal(collectRunningHistory(state).records.length, 1);
});

test('identity is insensitive to sample/lap/set counts and alternate exports are offered as potential matches only', async () => {
  // Same source identity with different sample/lap/set counts keeps one id.
  const f45Parsed = await parseFitActivityBytes(fx.f45.buffer);
  assert.equal(f45Parsed.ok, true);
  const f45Data = structuredClone(f45Parsed.data);
  f45Data.records = f45Data.records.slice(0, 180);
  f45Data.laps = f45Data.laps.slice(0, 2);
  const f45Shorter = buildFitRecording(f45Data, { fileName: fx.f45.name });
  const f45Full = await parsedOf('f45');
  assert.equal(f45Shorter.ok, true);
  assert.equal(f45Shorter.recording.id, f45Full[0].recording.id, 'sample/lap count changes do not mint a second id');
  const setsParsed = await parseFitActivityBytes(fx.strengthSets.buffer);
  const setsData = structuredClone(setsParsed.data);
  setsData.sets = setsData.sets.slice(0, 1);
  const setsShorter = buildFitRecording(setsData, { fileName: fx.strengthSets.name });
  const setsFull = await parsedOf('strengthSets');
  assert.equal(setsShorter.recording.id, setsFull[0].recording.id, 'set count changes do not mint a second id');

  // Alternate export of the same workout (different creation metadata/serial)
  // gets a distinct id and is detected as a potential match — never silently
  // duplicated or auto-merged.
  const state = emptyState();
  const original = await parsedOf('running');
  const originalId = original[0].recording.id;
  await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, original), {}), { saveState: async () => true });
  const rowId = `run:${originalId}`;
  state.activityTitles[rowId] = { title: 'Saved morning run', updatedAt: 1 };
  state.activityRecordings[originalId].notes = 'Original note';
  const alternate = await parsedVariant('running', runningVariantWithChangedCreated);
  assert.notEqual(alternate.recording.id, originalId);
  assert.equal(alternate.recording.startTs, original[0].recording.startTs);
  const found = findImportMatches(state, alternate.recording);
  assert.equal(found.duplicateRecording, false);
  assert.equal(found.alternateRecordingMatches.length, 1);
  assert.equal(found.alternateRecordingMatches[0].recordingId, originalId);
  assert.equal(findAlternateRecordingMatches(state, alternate.recording).length, 1);
  const preview = previewFitItems(state, [alternate])[0];
  assert.equal(preview.duplicate, false);
  assert.equal(preview.alternateMatches.length, 1);
  assert.equal(preview.defaultMode, 'skip', 'alternate export never auto-duplicates or auto-merges');
  assert.deepEqual(preview.options.map((option) => option.value), ['skip', 'update-match:0', 'replace-match:0', 'new']);
  const skipped = await commitFitImportActions(state, buildFitImportPlan([preview], {}), { saveState: async () => true });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.counts.skipped, 1);
  assert.equal(skipped.totalChanged, 0);
  assert.equal(Object.keys(state.activityRecordings).length, 1);
  assert.equal(buildActivityHistory(state).length, 1);
  const updatePlan = buildFitImportPlan([preview], { [preview.key]: { mode: 'update-match:0' } });
  assert.equal(updatePlan[0].kind, 'update');
  assert.equal(updatePlan[0].targetRecordingId, originalId);
  const merged = await commitFitImportActions(state, updatePlan, { saveState: async () => true });
  assert.equal(merged.ok, true);
  assert.equal(merged.counts.updated, 1);
  assert.equal(merged.writtenStreams, 1);
  assert.equal(Object.keys(state.activityRecordings).length, 1, 'alternate export did not create a duplicate recording');
  assert.equal(getRecording(state, alternate.recording.id), null);
  assert.equal(await getActivityStream(alternate.recording.id), null);
  const saved = getRecording(state, originalId);
  assert.equal(saved.id, originalId);
  assert.equal(saved.linkedActivityId, rowId);
  assert.equal(saved.notes, 'Original note');
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, rowId);
  assert.equal(rows[0].title, 'Saved morning run');
  assert.equal(collectRunningHistory(state).records.length, 1);
  const storedStream = await getActivityStream(originalId);
  assert.equal(storedStream.id, originalId);
  assert.equal(storedStream.samples.length, 361);
  const replacePlan = buildFitImportPlan([preview], { [preview.key]: { mode: 'replace-match:0' } });
  assert.equal(replacePlan[0].kind, 'replace');
  assert.equal(replacePlan[0].targetRecordingId, originalId);
  // An unrelated export with a different start window is never offered as a match.
  const unrelated = await parsedVariant('running', (data) => {
    runningVariantWithChangedCreated(data);
    const shift = 10 * 60 * 1000;
    for (const rec of data.records || []) {
      if (rec.timestamp instanceof Date) rec.timestamp = new Date(rec.timestamp.getTime() + shift);
      else if (typeof rec.timestamp === 'string') rec.timestamp = new Date(Date.parse(rec.timestamp) + shift).toISOString();
    }
    const session = data.sessions?.[0];
    if (session) {
      for (const key of ['start_time', 'timestamp']) {
        if (session[key] instanceof Date) session[key] = new Date(session[key].getTime() + shift);
        else if (typeof session[key] === 'string') session[key] = new Date(Date.parse(session[key]) + shift).toISOString();
      }
    }
  });
  assert.notEqual(unrelated.recording.startTs, original[0].recording.startTs);
  assert.equal(findAlternateRecordingMatches(state, unrelated.recording).length, 0);
});

test('storage failures and failed rollbacks are reported honestly on interrupted writes and save failures', async () => {
  const parsed = await parsedOf('f45');
  // New import: stream write fails and cleanup delete also fails.
  const cleanState = emptyState();
  const before = JSON.stringify(cleanState);
  const failedNew = await commitFitImportActions(cleanState, buildFitImportPlan(previewFitItems(cleanState, parsed), {}), {
    saveState: async () => true,
    putStreams: async () => ({ ok: false, written: 0 }),
    deleteStream: async () => false,
  });
  assert.equal(failedNew.ok, false);
  assert.equal(failedNew.reason, 'stream-save-failed');
  assert.equal(failedNew.rollbackFailed, true);
  assert.ok(failedNew.rollbackErrors.length >= 1);
  assert.equal(failedNew.rollbackErrors[0].operation, 'delete');
  assert.match(failedNew.error, /Sensor data rollback also failed/);
  assert.equal(JSON.stringify(cleanState), before, 'state untouched when stream write fails');

  // Update: stream write "succeeds", state save fails, and restoring the previous
  // stream bytes also fails — the error must say so instead of hiding it.
  const state = emptyState();
  const running = await parsedOf('running');
  const created = await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, running), {}), { saveState: async () => true });
  assert.equal(created.ok, true);
  const recId = running[0].recording.id;
  const beforeUpdate = JSON.stringify(state);
  const updatePreview = previewFitItems(state, running);
  const updatePlan = buildFitImportPlan([updatePreview[0]], { [updatePreview[0].key]: { mode: 'update' } });
  let putCalls = 0;
  const failedSave = await commitFitImportActions(state, updatePlan, {
    saveState: async () => false,
    putStreams: async (list) => {
      putCalls += 1;
      if (putCalls === 1) return { ok: true, written: list.length };
      return { ok: false, written: 0 };
    },
  });
  assert.equal(failedSave.ok, false);
  assert.equal(failedSave.reason, 'state-save-failed');
  assert.equal(failedSave.rollbackFailed, true);
  assert.equal(failedSave.rollbackErrors.length, 1);
  assert.equal(failedSave.rollbackErrors[0].id, recId);
  assert.equal(failedSave.rollbackErrors[0].operation, 'restore');
  assert.match(failedSave.error, /Sensor data rollback also failed/);
  assert.ok(putCalls >= 2, 'rollback attempted to restore the previous stream bytes');
  assert.equal(JSON.stringify(state), beforeUpdate, 'appState restored despite rollback failure');
});

test('classification consistency across the activity editor keeps ids, titles, run projections and analytics aligned', async () => {
  const state = emptyState();
  const parsed = await parsedOf('running');
  await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, parsed), {}), { saveState: async () => true });
  const recId = Object.keys(state.activityRecordings)[0];
  const runId = `run:${recId}`;
  const activityId = `activity:${recId}`;
  state.activityTitles[runId] = { title: 'Harbour intervals', updatedAt: 1 };
  let rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, runId);
  assert.equal(rows[0].kind, 'run');
  assert.equal(rows[0].title, 'Harbour intervals');
  assert.equal(collectRunningHistory(state).records.length, 1);
  assert.equal(collectRunningHistory(state).records[0].distanceKm, 6);

  // run → functional: family/id/title move, run projection and totals disappear.
  let changed = setRecordingActivityType(state, recId, 'functional', { stream: await getActivityStream(recId) });
  assert.equal(changed.ok, true);
  assert.equal(changed.previousActivityId, runId);
  assert.equal(changed.activityId, activityId);
  rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, activityId);
  assert.equal(rows[0].kind, 'activity');
  assert.equal(rows[0].activityType, 'functional');
  assert.equal(rows[0].title, 'Harbour intervals');
  assert.equal(getRecording(state, recId).linkedActivityId, activityId);
  assert.equal(recordingForActivity(state, activityId).id, recId);
  assert.equal(state.activityTitles[runId], undefined, 'custom title moved to the new canonical id');
  assert.equal(state.activityTitles[activityId].title, 'Harbour intervals');
  assert.equal(currentRunSessions(state), 0, 'no stale run-session projection');
  assert.equal(collectRunningHistory(state).records.length, 0, 'corrected functional activity never counts as a run');

  // functional → run (trail): run row/session restored, title and distance intact.
  changed = setRecordingActivityType(state, recId, 'trail_running', { stream: await getActivityStream(recId) });
  assert.equal(changed.ok, true);
  assert.equal(changed.activityId, runId);
  rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, runId);
  assert.equal(rows[0].kind, 'run');
  assert.equal(rows[0].activityType, 'trail_running');
  assert.equal(rows[0].title, 'Harbour intervals');
  assert.equal(currentRunSessions(state), 1);
  assert.equal(RunSessionsForTest(state)[0].recordingId, recId);
  assert.equal(collectRunningHistory(state).records.length, 1);
  assert.equal(collectRunningHistory(state).records[0].distanceKm, 6);

  // run → motocross: motorised activity, no run projection, detail/analytics adapt.
  changed = setRecordingActivityType(state, recId, 'motocross', {});
  assert.equal(changed.ok, true);
  rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, activityId);
  assert.equal(rows[0].kind, 'activity');
  assert.equal(rows[0].activityType, 'motocross');
  assert.equal(rows[0].title, 'Harbour intervals');
  assert.equal(currentRunSessions(state), 0);
  assert.equal(collectRunningHistory(state).records.length, 0);
  const motoModel = buildActivityDetailModel(state, rows[0], getRecording(state, recId), await getActivityStream(recId));
  assert.equal(motoModel.motorized, true);
  assert.equal(motoModel.chartFields.some((field) => field.field === 'pace'), false);
  assert.ok(motoModel.tiles.some((tile) => tile.label === 'Recorded distance'));

  // cycling → motorised keeps the activity-row id while switching motorised semantics.
  const cycleState = emptyState();
  const cycle = await parsedOf('cycling');
  await commitFitImportActions(cycleState, buildFitImportPlan(previewFitItems(cycleState, cycle), {}), { saveState: async () => true });
  const cycleRecId = cycle[0].recording.id;
  const cycleId = `activity:${cycleRecId}`;
  cycleState.activityTitles[cycleId] = { title: 'Hill loop', updatedAt: 1 };
  const cycleChanged = setRecordingActivityType(cycleState, cycleRecId, 'motorcycling', {});
  assert.equal(cycleChanged.ok, true);
  assert.equal(cycleChanged.activityId, cycleId);
  const cycleRows = buildActivityHistory(cycleState);
  assert.equal(cycleRows.length, 1);
  assert.equal(cycleRows[0].id, cycleId);
  assert.equal(cycleRows[0].activityType, 'motorcycling');
  assert.equal(cycleRows[0].title, 'Hill loop');
  assert.equal(currentRunSessions(cycleState), 0);
  const cycleModel = buildActivityDetailModel(cycleState, cycleRows[0], getRecording(cycleState, cycleRecId), await getActivityStream(cycleRecId));
  assert.equal(cycleModel.motorized, true);
  assert.equal(cycleModel.layoutType, 'motorcycling');
  assert.ok(cycleModel.tiles.some((tile) => tile.label === 'Recorded distance'));

  // The FIT reimport preview/update path uses the same canonical reconciliation.
  const previewState = emptyState();
  await commitFitImportActions(previewState, buildFitImportPlan(previewFitItems(previewState, parsed), {}), { saveState: async () => true });
  const rec3 = Object.keys(previewState.activityRecordings)[0];
  previewState.activityTitles[`run:${rec3}`] = { title: 'Preview renamed', updatedAt: 1 };
  const previewRun = await parsedOf('running');
  const firstPreview = previewFitItems(previewState, previewRun)[0];
  const functionalPlan = buildFitImportPlan([firstPreview], { [firstPreview.key]: { mode: 'update', activityType: 'functional' } });
  assert.equal(functionalPlan[0].recording.activityType, 'functional');
  assert.equal(functionalPlan[0].recording.activityTypeSource, 'user');
  const functionalResult = await commitFitImportActions(previewState, functionalPlan, { saveState: async () => true });
  assert.equal(functionalResult.ok, true);
  let previewRows = buildActivityHistory(previewState);
  assert.equal(previewRows.length, 1);
  assert.equal(previewRows[0].id, `activity:${rec3}`);
  assert.equal(previewRows[0].kind, 'activity');
  assert.equal(previewRows[0].activityType, 'functional');
  assert.equal(previewRows[0].title, 'Preview renamed');
  assert.equal(currentRunSessions(previewState), 0);
  assert.equal(collectRunningHistory(previewState).records.length, 0);
  const secondPreview = previewFitItems(previewState, previewRun)[0];
  const trailPlan = buildFitImportPlan([secondPreview], { [secondPreview.key]: { mode: 'update', activityType: 'trail_running' } });
  const trailResult = await commitFitImportActions(previewState, trailPlan, { saveState: async () => true });
  assert.equal(trailResult.ok, true);
  previewRows = buildActivityHistory(previewState);
  assert.equal(previewRows.length, 1);
  assert.equal(previewRows[0].id, `run:${rec3}`);
  assert.equal(previewRows[0].kind, 'run');
  assert.equal(previewRows[0].activityType, 'trail_running');
  assert.equal(previewRows[0].title, 'Preview renamed');
  assert.equal(currentRunSessions(previewState), 1);
  assert.equal(collectRunningHistory(previewState).records.length, 1);
});

function RunSessionsForTest(state) {
  const out = [];
  for (const week of Object.values(state.weeks)) {
    for (const list of Object.values(week.runSessions || {})) if (Array.isArray(list)) out.push(...list);
  }
  return out;
}

test('strength recording attached to an existing workout keeps logged sets/links through retag and reimport', async () => {
  const parsed = await parsedOf('strengthSets');
  const localDate = parsed[0].recording.localDate;
  const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${localDate}T12:00:00Z`).getUTCDay()];
  const state = emptyState({
    '1': {
      activationId: 'act_1', source: 'manual', dates: { [day]: localDate },
      lifts: { [day]: { 'Bench Press': [{ c: true, w: '80', r: '5' }] } },
      liftOrder: { [day]: ['Bench Press'] }, liftMeta: { [day]: {} },
      notes: { [day]: 'Logged note' }, gymRpe: { [day]: '' },
      gymStats: { [day]: { time: '20:00' } }, runs: {}, runSessions: {},
    },
  });
  const preview = previewFitItems(state, parsed)[0];
  assert.equal(preview.duplicate, false);
  assert.equal(preview.defaultMode, 'new');
  const strengthMatch = preview.matches.find((match) => match.kind === 'strength' && match.activityId === `strength:1:${day}`);
  assert.ok(strengthMatch, 'same-date strength workout is offered as an explicit attach candidate');
  const attachOption = preview.options.find((option) => option.value.startsWith('attach:'));
  assert.ok(attachOption);
  const attached = await commitFitImportActions(state, buildFitImportPlan([preview], { [preview.key]: { mode: attachOption.value } }), { saveState: async () => true });
  assert.equal(attached.ok, true);
  assert.equal(attached.counts.attached, 1);
  const recId = parsed[0].recording.id;
  const rowId = `strength:1:${day}`;
  let rows = buildActivityHistory(state);
  assert.equal(rows.length, 1, 'attaching adds no duplicate History row');
  assert.equal(rows[0].id, rowId);
  assert.equal(rows[0].kind, 'strength');
  assert.equal(rows[0].workingSets, 1);
  assert.equal(rows[0].volume, 400);
  assert.deepEqual(rows[0].exercises, ['Bench Press']);
  assert.equal(state.weeks['1'].lifts[day]['Bench Press'][0].w, '80');
  assert.equal(state.weeks['1'].notes[day], 'Logged note');
  let rec = getRecording(state, recId);
  assert.equal(rec.attachmentKind, 'supplementary');
  assert.equal(rec.linkedActivityId, rowId);
  assert.equal(rec.standaloneActivityId, null);
  assert.equal(recordingForActivity(state, rowId).id, recId);
  assert.equal(currentRunSessions(state), 0);
  state.activityTitles[rowId] = { title: 'Logged upper', updatedAt: 1 };

  // Poorer reimport (no HR) updates the attached recording without touching the
  // logged workout or downgrading the saved HR samples.
  const poor = await parsedVariant('strengthSets', (data) => {
    for (const record of data.records || []) delete record.heart_rate;
    const session = data.sessions?.[0];
    if (session) { delete session.avg_heart_rate; delete session.max_heart_rate; }
  });
  assert.equal(poor.recording.id, recId);
  const poorPreview = previewFitItems(state, [poor])[0];
  assert.equal(poorPreview.duplicate, true);
  assert.equal(poorPreview.reconciliation.relation, 'existing-richer');
  const poorResult = await commitFitImportActions(state, buildFitImportPlan([poorPreview], { [poorPreview.key]: { mode: 'update' } }), { saveState: async () => true });
  assert.equal(poorResult.ok, true);
  rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, rowId);
  assert.equal(rows[0].kind, 'strength');
  assert.equal(rows[0].workingSets, 1);
  assert.equal(rows[0].volume, 400);
  assert.equal(rows[0].title, 'Logged upper');
  assert.equal(state.weeks['1'].lifts[day]['Bench Press'][0].w, '80');
  assert.equal(state.weeks['1'].notes[day], 'Logged note');
  rec = getRecording(state, recId);
  assert.equal(rec.attachmentKind, 'supplementary');
  assert.equal(rec.linkedActivityId, rowId);
  assert.equal(rec.avgHR, 126);
  const streamAfterPoor = await getActivityStream(recId);
  assert.equal(streamAfterPoor.samples.length, 21);
  assert.ok(streamAfterPoor.samples.every((sample) => sample.hr != null), 'saved HR samples survive a poorer reimport');

  // Retagging the attached sensor recording via the editor keeps the logged
  // strength workout as the single History row with its sets, notes and link.
  const retagged = setRecordingActivityType(state, recId, 'functional', { stream: await getActivityStream(recId) });
  assert.equal(retagged.ok, true);
  rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, rowId);
  assert.equal(rows[0].kind, 'strength');
  assert.equal(rows[0].activityType, 'strength');
  assert.equal(rows[0].workingSets, 1);
  assert.equal(rows[0].volume, 400);
  assert.equal(rows[0].title, 'Logged upper');
  assert.equal(state.weeks['1'].lifts[day]['Bench Press'][0].w, '80');
  assert.equal(state.weeks['1'].notes[day], 'Logged note');
  rec = getRecording(state, recId);
  assert.equal(rec.activityType, 'functional');
  assert.equal(rec.activityTypeSource, 'user');
  assert.equal(rec.linkedActivityId, rowId);
  assert.equal(rec.attachmentKind, 'supplementary');
  assert.equal(currentRunSessions(state), 0);
  const model = buildActivityDetailModel(state, rows[0], rec, await getActivityStream(recId));
  assert.equal(model.layoutType, 'functional');
  assert.deepEqual(model.primaryMetrics.map((metric) => metric.label), ['Duration', 'Calories', 'Avg HR', 'Max HR']);
  assert.equal(model.linkedWorkout.exercises[0], 'Bench Press');
  assert.equal(model.linkedWorkout.workingSets, 1);
  assert.equal(model.linkedWorkout.notes, 'Logged note');
  const html = renderActivityDetailHTML(model);
  assert.match(html, /OpenHybrid workout/);
  assert.match(html, /Bench Press/);

  // A later reimport of the original source FIT keeps the user override and the
  // logged workout evidence rather than silently reclassifying it.
  const lastPreview = previewFitItems(state, parsed)[0];
  assert.equal(lastPreview.duplicate, true);
  const lastResult = await commitFitImportActions(state, buildFitImportPlan([lastPreview], { [lastPreview.key]: { mode: 'update' } }), { saveState: async () => true });
  assert.equal(lastResult.ok, true);
  rec = getRecording(state, recId);
  assert.equal(rec.activityType, 'functional');
  assert.equal(rec.activityTypeSource, 'user');
  assert.equal(rec.activityClass, 'activity');
  assert.equal(rec.linkedActivityId, rowId);
  assert.equal(rec.attachmentKind, 'supplementary');
  rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, rowId);
  assert.equal(rows[0].title, 'Logged upper');
  assert.equal(rows[0].workingSets, 1);
  assert.equal(state.weeks['1'].lifts[day]['Bench Press'][0].w, '80');
});

async function importRecording(key) {
  const parsed = await parsedOf(key);
  return previewFitItems(emptyState(), parsed)[0];
}

test('recordings round-trip through import validation and backup merge, and hostile recordings are dropped', async () => {
  const state = emptyState();
  const parsed = await parsedOf('f45', 'strengthSets');
  await commitFitImportActions(state, buildFitImportPlan(previewFitItems(state, parsed), {}), { saveState: async () => true });
  const checked = validateImport(JSON.parse(JSON.stringify(state)), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true);
  assert.equal(Object.keys(checked.state.activityRecordings).length, 2);
  assert.equal(checked.dropped.length, 0);
  const other = emptyState();
  const parsed2 = await parsedOf('cycling');
  await commitFitImportActions(other, buildFitImportPlan(previewFitItems(other, parsed2), {}), { saveState: async () => true });
  const merged = mergeStates(state, other).state;
  assert.equal(Object.keys(merged.activityRecordings).length, 3);
  assert.ok(Object.keys(merged.weeks).filter((key) => key.startsWith('arch:fit:')).length === 3);
  const hostile = JSON.parse(JSON.stringify(state));
  hostile.activityRecordings.bad = { id: 'bad', title: 'nope', startTs: -1 };
  hostile.activityRecordings.fit_0000000000000000 = {
    id: 'fit_0000000000000000', title: 'Bad start', startTs: -5, localDate: 'not-a-date',
  };
  const cleaned = validateImport(hostile, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(cleaned.ok, true);
  assert.equal(cleaned.state.activityRecordings.bad, undefined);
  assert.equal(cleaned.state.activityRecordings.fit_0000000000000000, undefined);
  assert.ok(cleaned.dropped.some((entry) => entry.kind === 'activity recording'));
});
