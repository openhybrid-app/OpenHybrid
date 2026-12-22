// M1.2 — split localStorage slices (archived weeks + activity recordings).
// Pure helpers are tested directly; IndexedDB token storage uses fake-indexeddb.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_SPLIT_VERSION, isArchivedWeekKey, mintSliceToken,
  buildCompactSnapshot, splitStateSlices, materializeStateFromSlices,
  writeTokenSlices, readTokenSlices, updateTokenSlices, cleanupTokensExcept,
  clearAllSliceData, sameSliceContent, isSplitSnapshot, hasSplitStorageMarkers,
  isValidSliceCounts, sliceCountsMatchMarker, readSplitSnapshotState,
  deleteTokenSlices, splitBootRootAction,
} from '../js/state/split-storage.js';

function stateFixture() {
  return {
    schemaVersion: 21,
    currentWeek: '2',
    settings: { name: 'Synthetic', theme: 'dark' },
    weeks: {
      1: { activationId: 'act_live', lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } }, sessionTitle: 'Live A' },
      2: { activationId: 'act_live', lifts: {}, dates: { mon: '2026-11-30' } },
      'arch:act_old:4': { activationId: 'act_old', lifts: { mon: { 'Back Squat': [{ w: '90', r: '5', c: true }] } }, dates: { mon: '2026-10-05' } },
      'arch:fit:fit_0123456789abcdef': { recordingId: 'fit_0123456789abcdef', sessionTitle: 'Garmin Run 1', dates: { sat: '2026-11-14' } },
    },
    activityRecordings: {
      fit_0123456789abcdef: { id: 'fit_0123456789abcdef', title: 'Garmin Run 1', activityType: 'running', streamSummary: { sampleCount: 10 } },
      fit_fedcba9876543210: { id: 'fit_fedcba9876543210', title: 'Garmin Run 2', activityType: 'running' },
    },
    bodyWeightLog: [{ date: '2026-11-01', weight: 80 }],
  };
}

test('archived week key detection covers all arch:* prefixes and keeps numeric live weeks', () => {
  assert.equal(isArchivedWeekKey('arch:act_old:4'), true);
  assert.equal(isArchivedWeekKey('arch:fit:fit_0123456789abcdef'), true);
  assert.equal(isArchivedWeekKey('arch:merge:file:2'), true);
  assert.equal(isArchivedWeekKey('1'), false);
  assert.equal(isArchivedWeekKey('archived'), false);
});

test('splitStateSlices separates live vs archived weeks and recordings without mutation', () => {
  const state = stateFixture();
  const before = JSON.stringify(state);
  const slices = splitStateSlices(state);
  assert.deepEqual(Object.keys(slices.archivedWeeks).sort(), ['arch:act_old:4', 'arch:fit:fit_0123456789abcdef']);
  assert.deepEqual(Object.keys(slices.recordings).sort(), ['fit_0123456789abcdef', 'fit_fedcba9876543210']);
  assert.equal(slices.counts.archivedWeeks, 2);
  assert.equal(slices.counts.recordings, 2);
  assert.equal(JSON.stringify(state), before, 'split does not mutate the live state');
  const compact = buildCompactSnapshot(state, { token: 'tok_test12345' });
  assert.deepEqual(Object.keys(compact.weeks).sort(), ['1', '2']);
  assert.deepEqual(compact.activityRecordings, {});
  assert.equal(compact.storageSplitVersion, STORAGE_SPLIT_VERSION);
  assert.equal(compact.storageSliceToken, 'tok_test12345');
  assert.deepEqual(compact.storageSliceCounts, { archivedWeeks: 2, recordings: 2 });
  assert.equal(compact.settings.name, 'Synthetic');
  assert.equal(JSON.stringify(state), before, 'compaction does not mutate live state');
});

test('compact snapshots exclude huge archived payloads and materialize back losslessly', () => {
  const state = stateFixture();
  const slices = splitStateSlices(state);
  const compact = buildCompactSnapshot(state, { token: 'tok_roundtrip' });
  const materialized = materializeStateFromSlices(JSON.parse(JSON.stringify(compact)), {
    archivedWeeks: slices.archivedWeeks,
    recordings: slices.recordings,
  });
  assert.equal('storageSplitVersion' in materialized, false);
  assert.equal('storageSliceToken' in materialized, false);
  assert.equal('storageSliceCounts' in materialized, false);
  assert.deepEqual(materialized, state);
  assert.ok(JSON.stringify(compact).length < JSON.stringify(state).length);
});

test('token slice DB writes, reads, updates and deletes atomically by token', async () => {
  await clearAllSliceData();
  const token = mintSliceToken();
  const other = mintSliceToken();
  assert.match(token, /^[A-Za-z0-9_-]{12,64}$/);
  assert.notEqual(token, other);
  const slices = splitStateSlices(stateFixture());
  const written = await writeTokenSlices(token, slices);
  assert.equal(written.ok, true);
  assert.deepEqual(written.counts, { archivedWeeks: 2, recordings: 2 });
  assert.equal(sameSliceContent(await readTokenSlices(token), slices), true);

  const otherSlices = { archivedWeeks: { 'arch:other:1': { lifts: {} } }, recordings: {} };
  assert.equal((await writeTokenSlices(other, otherSlices)).ok, true);
  assert.equal(sameSliceContent(await readTokenSlices(token), slices), true, 'tokens are isolated');
  assert.equal(sameSliceContent(await readTokenSlices(other), otherSlices), true);

  const updated = await updateTokenSlices(token, {
    archiveUpserts: { 'arch:act_old:4': { ...slices.archivedWeeks['arch:act_old:4'], notes: { mon: 'edited' } }, 'arch:new:1': { lifts: {} } },
    archiveDeletes: ['arch:fit:fit_0123456789abcdef'],
    recordingUpserts: { fit_0123456789abcdef: { ...slices.recordings.fit_0123456789abcdef, title: 'Renamed' } },
    recordingDeletes: ['fit_fedcba9876543210'],
  });
  assert.equal(updated.ok, true);
  const after = await readTokenSlices(token);
  assert.equal(after.ok, true);
  assert.equal(after.archivedWeeks['arch:fit:fit_0123456789abcdef'], undefined);
  assert.equal(after.archivedWeeks['arch:new:1'] !== undefined, true);
  assert.equal(after.archivedWeeks['arch:act_old:4'].notes.mon, 'edited');
  assert.equal(after.recordings.fit_0123456789abcdef.title, 'Renamed');
  assert.equal(after.recordings.fit_fedcba9876543210, undefined);
  assert.equal(after.counts.archivedWeeks, 2);
  assert.equal(after.counts.recordings, 1);

  const kept = await cleanupTokensExcept([token]);
  assert.equal(kept.ok, true);
  assert.equal((await readTokenSlices(other)).counts.archivedWeeks, 0);
  assert.equal((await readTokenSlices(token)).ok, true);
});

test('token read/write reports failure honestly when IndexedDB is unavailable', async () => {
  const saved = globalThis.indexedDB;
  // Simulate a missing/failed database without deleting the real fake database.
  try {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true });
    const result = await readTokenSlices('tok_missing');
    assert.equal(result.ok, false);
    const write = await writeTokenSlices('tok_missing', { archivedWeeks: {}, recordings: {} });
    assert.equal(write.ok, false);
  } finally {
    Object.defineProperty(globalThis, 'indexedDB', { value: saved, configurable: true });
  }
});


test('split marker/count integrity helpers fail closed on missing or corrupt markers', () => {
  const state = stateFixture();
  const compact = buildCompactSnapshot(state, { token: 'tok_marker12345' });
  assert.equal(isSplitSnapshot(compact), true);
  assert.equal(hasSplitStorageMarkers(compact), true);
  assert.equal(isValidSliceCounts(compact.storageSliceCounts), true);
  assert.equal(isValidSliceCounts(undefined), false);
  assert.equal(isValidSliceCounts({ archivedWeeks: '2', recordings: 2 }), false);
  assert.equal(isValidSliceCounts({ archivedWeeks: -1, recordings: 0 }), false);
  assert.equal(hasSplitStorageMarkers({ weeks: {} }), false);

  const slices = splitStateSlices(state);
  assert.equal(sliceCountsMatchMarker(compact, slices).ok, true);
  const noCounts = { ...compact };
  delete noCounts.storageSliceCounts;
  assert.equal(isSplitSnapshot(noCounts), true, 'marker + token still identify a split root');
  assert.equal(hasSplitStorageMarkers(noCounts), true);
  const missing = sliceCountsMatchMarker(noCounts, slices);
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'slice-count-marker-invalid');
  const wrongCounts = { ...compact, storageSliceCounts: { archivedWeeks: 2, recordings: 1 } };
  assert.equal(sliceCountsMatchMarker(wrongCounts, slices).reason, 'slice-count-mismatch');

  const malformedToken = { ...compact, storageSliceToken: 'bad token!' };
  assert.equal(isSplitSnapshot(malformedToken), false);
  assert.equal(hasSplitStorageMarkers(malformedToken), true);
  assert.equal(isSplitSnapshot({ ...compact, storageSplitVersion: 2 }), false);
  assert.equal(hasSplitStorageMarkers({ ...compact, storageSplitVersion: 2 }), true);
});

test('readSplitSnapshotState reports invalid split envelopes and missing counts instead of partial state', async () => {
  await clearAllSliceData();
  const token = mintSliceToken();
  const state = stateFixture();
  const slices = splitStateSlices(state);
  assert.equal((await writeTokenSlices(token, slices)).ok, true);
  const compact = buildCompactSnapshot(state, { token });

  const loaded = await readSplitSnapshotState(JSON.parse(JSON.stringify(compact)));
  assert.equal(loaded.ok, true);
  assert.deepEqual(loaded.state.weeks, state.weeks);

  const invalidToken = await readSplitSnapshotState({ ...compact, storageSliceToken: 'bad token!' });
  assert.equal(invalidToken.ok, false);
  assert.equal(invalidToken.reason, 'split-snapshot-invalid');

  const missingCounts = { ...compact };
  delete missingCounts.storageSliceCounts;
  const missing = await readSplitSnapshotState(missingCounts);
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'slice-count-marker-invalid');

  const missingToken = await readSplitSnapshotState({ ...compact, storageSliceToken: 'tok_doesnotexist1' });
  assert.equal(missingToken.ok, false);
  assert.equal(missingToken.reason, 'slice-count-mismatch');

  assert.equal(await readSplitSnapshotState({ weeks: {} }), null, 'legacy full state stays legacy');

  // Invalid slice values must not be accepted as history: they are ignored on
  // read, so the marker count no longer matches and boot fails closed.
  await new Promise((resolve, reject) => {
    const req = indexedDB.open('HybridStateSlicesDB', 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('archivedWeeks', 'readwrite');
      tx.objectStore('archivedWeeks').put(null, `${token}\u0000arch:act_old:4`);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  });
  const corrupt = await readSplitSnapshotState(JSON.parse(JSON.stringify(compact)));
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.reason, 'slice-count-mismatch');
});

test('writeTokenSlices rejects invalid slice payloads before writing any rows', async () => {
  await clearAllSliceData();
  const token = mintSliceToken();
  const badWeek = await writeTokenSlices(token, {
    archivedWeeks: { 'arch:bad:1': null },
    recordings: {},
  });
  assert.equal(badWeek.ok, false);
  assert.equal((await readTokenSlices(token)).counts.archivedWeeks, 0);
  const badRecording = await writeTokenSlices(token, {
    archivedWeeks: {},
    recordings: { fit_bad: { title: 'Missing id' } },
  });
  assert.equal(badRecording.ok, false);
  assert.equal((await readTokenSlices(token)).counts.recordings, 0);
});

test('deleteTokenSlices removes only the named abandoned generation', async () => {
  await clearAllSliceData();
  const kept = mintSliceToken();
  const abandoned = mintSliceToken();
  const slices = splitStateSlices(stateFixture());
  assert.equal((await writeTokenSlices(kept, slices)).ok, true);
  assert.equal((await writeTokenSlices(abandoned, slices)).ok, true);
  const deleted = await deleteTokenSlices(abandoned);
  assert.equal(deleted.ok, true);
  assert.equal((await readTokenSlices(abandoned)).counts.archivedWeeks, 0);
  assert.equal(sameSliceContent(await readTokenSlices(kept), slices), true);
});

test('an old cached client saving the compact root preserves split markers and live edits', async () => {
  await clearAllSliceData();
  const token = mintSliceToken();
  const state = stateFixture();
  const slices = splitStateSlices(state);
  assert.equal((await writeTokenSlices(token, slices)).ok, true);
  const compact = JSON.parse(JSON.stringify(buildCompactSnapshot(state, { token })));
  // Old client spreads the parsed compact object into appState, edits a live
  // setting/weeks entry it understands, and writes JSON.stringify(appState).
  compact.settings.theme = 'light';
  compact.weeks['2'].notes = { mon: 'Edited by stale cached client' };
  assert.equal(isSplitSnapshot(compact), true, 'old-client save keeps split markers');
  const loaded = await readSplitSnapshotState(compact);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.state.settings.theme, 'light');
  assert.equal(loaded.state.weeks['2'].notes.mon, 'Edited by stale cached client');
  assert.equal(loaded.state.weeks['arch:act_old:4'].notes, undefined);
  assert.equal(loaded.state.weeks['arch:act_old:4'].lifts.mon['Back Squat'][0].w, '90');
  assert.equal(loaded.state.activityRecordings.fit_fedcba9876543210.title, 'Garmin Run 2');
});

test('boot root decision adopts a later committed token and fails closed when the loaded one is gone', () => {
  const tokenA = mintSliceToken();
  const tokenB = mintSliceToken();
  assert.equal(splitBootRootAction({ currentToken: null, loadedToken: null }), 'continue');
  assert.equal(splitBootRootAction({ currentToken: tokenA, loadedToken: tokenA }), 'continue');
  // Early legacy read followed by another tab's committed split root: adopt
  // instead of migrating a second time and racing token cleanup.
  assert.equal(splitBootRootAction({ currentToken: tokenA, loadedToken: null }), 'adopt');
  assert.equal(splitBootRootAction({ currentToken: tokenB, loadedToken: tokenA }), 'adopt');
  assert.equal(splitBootRootAction({ currentToken: null, loadedToken: tokenA }), 'reload');
});
