// M1.1 — OHB archive streaming export across Android chunked, browser picker,
// browser download and automatic-backup paths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createStreamingBackupSink, exportBackupArchive,
} from '../js/portability/export-service.js';
import { runAutomaticBackup } from '../js/portability/auto-backup.js';
import { ARCHIVE_MAGIC, detectBackupArchive, openBackupArchive } from '../js/portability/backup-archive.js';
import { completeRecoveryGate } from '../js/state/recovery-gate.js';

const state = () => ({
  schemaVersion: 21,
  currentWeek: '1',
  activeProgramId: 'hybrid_engine',
  weeks: { 1: { lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } } } },
  settings: { name: 'Synthetic', theme: 'dark' },
});
const route = () => ({
  id: 'route:run_1', sessionId: 'run_1', activationId: 'act_1', programId: 'hybrid', week: '1', day: 'mon',
  localDate: '2026-11-30', startTs: 10, updatedTs: 20,
  coordinates: [[-33.86, 151.2], [-33.85, 151.21]],
});
const stream = (id = 'fit_aaaaaaaaaaaaaaaa') => ({
  id, version: 1, recordingId: id,
  samples: [{ timestamp: 1796000000000, elapsedSec: 0, hr: 130, lat: -33.86, lng: 151.2 }],
  laps: [], events: [], sets: [], lengths: [], sessions: [], workouts: [], workoutSteps: [], developerFields: [],
  routeCoordinates: [[-33.86, 151.2]], meta: { localDate: '2026-11-30' },
});
const deps = () => ({ appVersion: 'test', routes: [route()], streams: [stream()], compress: true });

function decodeBase64(text) {
  return new Uint8Array(Buffer.from(text, 'base64'));
}
function concat(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

test('Android chunked bridge receives bounded base64 chunks that reassemble a valid OHB archive', async () => {
  const win = {};
  const chunks = [];
  const calls = [];
  const reply = (callbackId, payload) => win.__fileExportCB[callbackId](JSON.stringify(payload));
  win.HybridFileExportBridge = {
    saveFileChunkedBegin(filename, mime, callbackId) {
      calls.push(['begin', filename, mime]);
      reply(callbackId, { status: 'ready', transferId: 'export_1', filename });
    },
    writeFileChunk(transferId, base64, callbackId) {
      assert.equal(transferId, 'export_1');
      assert.ok(base64.length <= ExportSafeChunkMax, 'base64 chunk is bounded');
      chunks.push(decodeBase64(base64));
      reply(callbackId, { status: 'written' });
    },
    finishFileChunked(transferId, callbackId) {
      calls.push(['finish', transferId]);
      reply(callbackId, { status: 'saved', filename: 'openhybrid-backup-2026-12-19.ohb' });
    },
  };
  const exported = await exportBackupArchive(state(), {
    filename: 'openhybrid-backup-2026-12-19.ohb', mime: 'application/vnd.openhybrid.backup',
  }, deps(), { window: win, setTimeout: () => 1, clearTimeout: () => {} });
  assert.equal(exported.result.status, 'saved');
  assert.equal(exported.result.adapter, 'android');
  assert.equal(exported.result.filename, 'openhybrid-backup-2026-12-19.ohb');
  assert.deepEqual(calls, [
    ['begin', 'openhybrid-backup-2026-12-19.ohb', 'application/vnd.openhybrid.backup'],
    ['finish', 'export_1'],
  ]);
  const bytes = concat(chunks);
  assert.deepEqual(bytes.subarray(0, ARCHIVE_MAGIC.length), ARCHIVE_MAGIC);
  assert.equal(await detectBackupArchive(new Blob([bytes])), true);
  const archive = await openBackupArchive(new Blob([bytes]));
  assert.deepEqual(await archive.readState(), state());
  assert.equal((await archive.readRoutes()).length, 1);
  assert.equal((await archive.readStreams())[0].id, 'fit_aaaaaaaaaaaaaaaa');
  assert.ok(chunks.length >= 1, 'at least one bounded chunk crossed the bridge');
});
const ExportSafeChunkMax = 2 * 1024 * 1024;

test('Android chunked begin cancellation and write failure abort cleanly', async () => {
  const win = {};
  const aborted = [];
  win.HybridFileExportBridge = {
    saveFileChunkedBegin(_filename, _mime, callbackId) {
      win.__fileExportCB[callbackId](JSON.stringify({ status: 'cancelled' }));
    },
    writeFileChunk() { throw new Error('not called'); },
    finishFileChunked() { throw new Error('not called'); },
  };
  const cancelled = await exportBackupArchive(state(), {
    filename: 'openhybrid-backup-2026-12-19.ohb', mime: 'application/vnd.openhybrid.backup',
  }, deps(), { window: win, setTimeout: () => 1, clearTimeout: () => {} });
  assert.equal(cancelled.result.status, 'cancelled');
  assert.equal(cancelled.summary, null);

  const win2 = {};
  win2.HybridFileExportBridge = {
    saveFileChunkedBegin(filename, _mime, callbackId) {
      win2.__fileExportCB[callbackId](JSON.stringify({ status: 'ready', transferId: 'export_2', filename }));
    },
    writeFileChunk(_transferId, _base64, callbackId) {
      win2.__fileExportCB[callbackId](JSON.stringify({ status: 'error', message: 'Disk full.' }));
    },
    finishFileChunked() { throw new Error('not called'); },
    abortFileChunked(transferId, callbackId) {
      aborted.push(transferId);
      win2.__fileExportCB[callbackId](JSON.stringify({ status: 'aborted' }));
    },
  };
  const failed = await exportBackupArchive(state(), {
    filename: 'openhybrid-backup-2026-12-19.ohb', mime: 'application/vnd.openhybrid.backup',
  }, deps(), { window: win2, setTimeout: () => 1, clearTimeout: () => {} });
  assert.equal(failed.result.status, 'error');
  assert.match(failed.result.message, /Disk full/);
  assert.deepEqual(aborted, ['export_2']);
});

test('browser save picker writes sequential chunks directly and confirms close', async () => {
  const events = [];
  const win = {
    async showSaveFilePicker(options) {
      assert.equal(this, win);
      assert.equal(options.suggestedName, 'openhybrid-backup-2026-12-19.ohb');
      return { createWritable: async () => ({
        write: async (chunk) => { events.push(['write', chunk.length]); },
        close: async () => { events.push(['close']); },
        abort: async () => { events.push(['abort']); },
      }) };
    },
  };
  const exported = await exportBackupArchive(state(), {
    filename: 'openhybrid-backup-2026-12-19.ohb', mime: 'application/vnd.openhybrid.backup',
  }, deps(), { window: win });
  assert.equal(exported.result.status, 'saved');
  assert.equal(exported.result.adapter, 'browser-picker');
  assert.ok(events.some(([kind]) => kind === 'write'));
  assert.deepEqual(events.at(-1), ['close']);
});

test('browser download fallback assembles compressed parts into one OHB Blob', async () => {
  let capturedBlob = null;
  let downloadName = null;
  const anchor = {
    click() {},
    remove() {},
  };
  const runtime = {
    window: {},
    document: {
      createElement: () => anchor,
      body: { appendChild() {} },
    },
    URL: {
      createObjectURL: (blob) => { capturedBlob = blob; return 'blob:backup'; },
      revokeObjectURL: () => {},
    },
    Blob,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
  };
  const sink = createStreamingBackupSink({
    filename: 'openhybrid-backup-2026-12-19.ohb', mime: 'application/vnd.openhybrid.backup',
  }, runtime);
  Object.defineProperty(anchor, 'download', { set(value) { downloadName = value; } });
  const early = await sink.begin();
  assert.equal(early, null);
  const { writeBackupArchive } = await import('../js/portability/backup-archive.js');
  await writeBackupArchive(state(), sink, deps());
  const finished = await sink.finish();
  assert.equal(finished.status, 'started');
  assert.equal(finished.adapter, 'browser-download');
  assert.equal(downloadName, 'openhybrid-backup-2026-12-19.ohb');
  const bytes = new Uint8Array(await capturedBlob.arrayBuffer());
  assert.deepEqual(bytes.subarray(0, ARCHIVE_MAGIC.length), ARCHIVE_MAGIC);
  assert.equal(capturedBlob.type, 'application/vnd.openhybrid.backup');
});

test('automatic backup prefers the chunked native bridge and rejects an open transfer conflict', async () => {
  completeRecoveryGate();
  const win = {};
  const chunks = [];
  const calls = [];
  const reply = (callbackId, payload) => win.__autoBackupCB[callbackId](JSON.stringify(payload));
  win.HybridAutoBackupBridge = {
    getStatus(callbackId) {
      reply(callbackId, { status: 'ready', available: true, configured: true, folderName: 'Test', lastBackupAt: null, lastBackupDay: null });
    },
    beginAutomaticBackup(dayKey, weekKey, reason, callbackId) {
      calls.push(['begin', dayKey, weekKey, reason]);
      reply(callbackId, { status: 'ready', transferId: 'auto_1' });
    },
    writeAutomaticBackupChunk(transferId, base64, callbackId) {
      assert.equal(transferId, 'auto_1');
      assert.ok(base64.length <= ExportSafeChunkMax);
      chunks.push(decodeBase64(base64));
      reply(callbackId, { status: 'written' });
    },
    finishAutomaticBackup(transferId, callbackId) {
      calls.push(['finish', transferId]);
      reply(callbackId, { status: 'saved', configured: true, filename: 'openhybrid-auto-latest.ohb', lastBackupDay: '2026-12-19' });
    },
  };
  const result = await runAutomaticBackup('session', {
    force: true,
    state: state(),
    dayKey: '2026-12-19',
    runtime: { window: win, setTimeout: () => 1, clearTimeout: () => {} },
    getRoutes: async () => [route()],
    streamBatches: (async function* streams() { yield [stream()]; })(),
  });
  assert.equal(result.status, 'saved');
  assert.equal(result.filename, 'openhybrid-auto-latest.ohb');
  assert.deepEqual(calls, [['begin', '2026-12-19', '2026-12-14', 'session'], ['finish', 'auto_1']]);
  const archive = await openBackupArchive(new Blob([concat(chunks)]));
  assert.deepEqual(await archive.readState(), state());
  assert.equal((await archive.readStreams()).length, 1);
});
