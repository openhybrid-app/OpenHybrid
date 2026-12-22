// Backup Resilience 2.0 — remote backup orchestration, guard integration,
// credential isolation, status copy and browser session flow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  configureRemoteBackup, updateRemoteBackupPreferences, disconnectRemoteBackup, getRemoteBackupStatus,
  testRemoteConnection, listRemoteBackups, deleteRemoteBackup, openRemoteBackupSource, runRemoteBackup,
  checkScheduledRemoteBackup, describeRemoteBackupStatus, describeBackupHealth, remoteBackupSupported,
  _browserRemoteSession,
} from '../js/portability/remote-backup.js';
import { openEncryptedBackupArchive } from '../js/portability/backup-crypto.js';
import { createLocalWebDav } from './helpers/local-webdav-server.js';

const WEBDAV_PASSWORD = 'app-password-secret';
const BACKUP_PASSWORD = 'correct horse battery staple';

function sampleState(name = 'Synthetic Athlete') {
  return {
    schemaVersion: 21,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    weeks: {
      1: {
        dates: { mon: '2026-12-01' },
        lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
      },
    },
    settings: { name, sex: 'female', theme: 'dark', weightUnit: 'kg' },
    customPrograms: [],
    customExercises: [],
    activityRecordings: {},
  };
}

function createNativeRuntime(initial = {}) {
  const status = {
    status: 'ready', available: true, configured: true, platform: 'android',
    url: 'https://cloud.example.com/remote.php/dav/files/alice/', host: 'cloud.example.com',
    username: 'alice', folder: 'openHybrid', schedule: 'daily', wifiOnly: true, chargingOnly: false,
    retention: { daily: 7, weekly: 4, monthly: 12 }, hasBackupPassword: true,
    lastSuccessAt: null, lastAttemptAt: null, lastError: null, lastErrorCode: null,
    lastUploadedName: null, lastStats: null, lastFingerprint: null,
    pendingUpload: false, pendingName: null, ...initial,
  };
  const calls = [];
  const shared = { stagedBytes: null, stagedMeta: null, downloaded: null };
  let chunks = [];
  let seq = 0;
  const win = {};
  const reply = (id, payload) => queueMicrotask(() => win.__remoteBackupCB?.[id]?.(JSON.stringify(payload)));
  win.HybridRemoteBackupBridge = {
    getStatus(id) { calls.push(['getStatus']); reply(id, status); },
    configure(payloadJson, id) {
      calls.push(['configure', payloadJson]);
      const p = JSON.parse(payloadJson);
      Object.assign(status, { configured: true, url: p.url, username: p.username, folder: p.folder, schedule: p.schedule || status.schedule });
      reply(id, status);
    },
    updatePrefs(payloadJson, id) {
      calls.push(['updatePrefs', payloadJson]);
      Object.assign(status, JSON.parse(payloadJson));
      reply(id, status);
    },
    clearConfig(id) { calls.push(['clearConfig']); status.configured = false; reply(id, { status: 'disabled', available: true, configured: false }); },
    testConnection(configJson, id) {
      calls.push(['testConnection', configJson]);
      reply(id, { status: 'ok', ok: true, folderExists: true, host: 'cloud.example.com', folder: 'openHybrid' });
    },
    listBackups(id) {
      calls.push(['listBackups']);
      reply(id, { status: 'ok', ok: true, backups: [{ name: 'openhybrid-auto-2026-12-21T084200Z.ohb', kind: 'auto', managed: true, protected: false, size: 123, lastModified: null }] });
    },
    deleteBackup(name, id) { calls.push(['deleteBackup', name]); reply(id, { status: 'deleted', ok: true, name }); },
    getBackupPassword(id) {
      calls.push(['getBackupPassword']);
      reply(id, { status: 'ok', password: BACKUP_PASSWORD });
    },
    beginRemoteBackup(metaJson, id) {
      calls.push(['beginRemoteBackup']);
      shared.stagedMeta = JSON.parse(metaJson);
      chunks = [];
      reply(id, { status: 'ready', transferId: `t${++seq}` });
    },
    writeRemoteBackupChunk(_transferId, base64, id) {
      chunks.push(Buffer.from(base64, 'base64'));
      reply(id, { status: 'written' });
    },
    finishRemoteBackup(_transferId, id) {
      calls.push(['finishRemoteBackup']);
      shared.stagedBytes = Buffer.concat(chunks);
      status.lastSuccessAt = shared.stagedMeta.createdAt;
      status.lastStats = shared.stagedMeta.stats;
      status.lastFingerprint = shared.stagedMeta.fingerprint;
      status.lastUploadedName = shared.stagedMeta.filename;
      status.pendingUpload = false;
      reply(id, { status: 'queued', ok: true, pending: false, pendingName: shared.stagedMeta.filename });
    },
    abortRemoteBackup(_transferId, id) { calls.push(['abortRemoteBackup']); reply(id, { status: 'aborted' }); },
    uploadPending(id) { calls.push(['uploadPending']); reply(id, { status: 'queued', ok: true, pending: true }); },
    downloadBackup(name, id) {
      calls.push(['downloadBackup', name]);
      shared.downloaded = Buffer.from('downloaded-encrypted-bytes');
      reply(id, { status: 'ready', token: 'tok1', name, size: shared.downloaded.length, kind: 'auto' });
    },
    readDownloadedBackupChunk(_token, offset, length, id) {
      const piece = shared.downloaded.subarray(offset, Math.min(shared.downloaded.length, offset + length));
      reply(id, { status: 'ok', data: piece.toString('base64') });
    },
    releaseDownloadedBackup(_token, id) { calls.push(['releaseDownloadedBackup']); reply(id, { status: 'ok' }); },
  };
  const runtime = { window: win, setTimeout, clearTimeout };
  return { runtime, status, calls, shared, win };
}

const FAST = { minIterations: 1000 };

test('Android capture encrypts a coherent snapshot, stages it natively and keeps credentials out of status/JS', async () => {
  const native = createNativeRuntime();
  assert.equal(remoteBackupSupported(native.runtime), true);
  const status = await getRemoteBackupStatus(native.runtime);
  assert.equal(status.platform, 'android');
  assert.equal(status.configured, true);
  assert.equal(JSON.stringify(status).includes(WEBDAV_PASSWORD), false);
  assert.equal(JSON.stringify(status).includes(BACKUP_PASSWORD), false);
  assert.equal('password' in status, false);

  const result = await runRemoteBackup(sampleState(), {
    runtime: native.runtime,
    now: new Date('2026-12-21T08:42:00Z'),
    appVersion: '0.26.0',
    getRoutes: async () => [],
    streams: [],
    iterations: 1000,
    cryptoLimits: FAST,
    force: true,
  });
  assert.equal(result.status, 'queued');
  assert.equal(result.pending, false);
  assert.equal(result.filename, 'openhybrid-auto-2026-12-21T084200Z.ohb');
  assert.ok(native.shared.stagedBytes && native.shared.stagedBytes.length > 100);
  assert.equal(native.shared.stagedMeta.filename, 'openhybrid-auto-2026-12-21T084200Z.ohb');
  assert.equal(native.shared.stagedMeta.backupKind, 'comprehensive');
  assert.equal(native.shared.stagedMeta.stats.workouts, 1);
  assert.equal(native.calls.some(([name]) => name === 'getBackupPassword'), true);
  assert.equal(native.calls.filter(([name]) => name === 'beginRemoteBackup').length, 1);

  // Verify the staged bytes really are an authenticated encrypted OHB with the
  // original state, and that the WebDAV password never appears in them.
  const opened = await openEncryptedBackupArchive(new Uint8Array(native.shared.stagedBytes), BACKUP_PASSWORD, { limits: FAST });
  const restored = await opened.archive.readState();
  assert.equal(restored.settings.name, 'Synthetic Athlete');
  assert.equal(Buffer.from(native.shared.stagedBytes).toString('latin1').includes(WEBDAV_PASSWORD), false);
  assert.equal(Buffer.from(native.shared.stagedBytes).toString('latin1').includes(BACKUP_PASSWORD), false);

  // Same snapshot + unchanged fingerprint is skipped instead of uploading again.
  const beginCallsBefore = native.calls.filter(([name]) => name === 'beginRemoteBackup').length;
  const skipped = await runRemoteBackup(sampleState(), {
    runtime: native.runtime,
    now: new Date('2026-12-21T09:00:00Z'),
    appVersion: '0.26.0',
    getRoutes: async () => [],
    streams: [],
    iterations: 1000,
    cryptoLimits: FAST,
    force: false,
  });
  assert.equal(skipped.status, 'current');
  assert.equal(native.calls.filter(([name]) => name === 'beginRemoteBackup').length, beginCallsBefore);
});

test('Android data-loss guard blocks an emptied snapshot until the user explicitly confirms', async () => {
  const native = createNativeRuntime({
    lastSuccessAt: '2026-12-20T08:42:00.000Z',
    lastStats: { workouts: 10, activities: 4, routes: 4, streams: 2, recordings: 2, sets: 100 },
    lastFingerprint: 'previous-fingerprint',
  });
  const emptied = { schemaVersion: 21, currentWeek: '1', weeks: {}, settings: { name: 'Synthetic' }, activityRecordings: {} };
  const blocked = await runRemoteBackup(emptied, {
    runtime: native.runtime, force: true,
    getRoutes: async () => [], streams: [], iterations: 1000, cryptoLimits: FAST,
  });
  assert.equal(blocked.status, 'blocked-data-loss');
  assert.equal(blocked.code, 'history-emptied');
  assert.match(blocked.message, /workout/i);
  assert.equal(native.calls.filter(([name]) => name === 'beginRemoteBackup').length, 0);
  assert.equal(native.calls.filter(([name]) => name === 'getBackupPassword').length, 0);

  const confirmed = await runRemoteBackup(emptied, {
    runtime: native.runtime, force: true, allowReduction: true,
    getRoutes: async () => [], streams: [], iterations: 1000, cryptoLimits: FAST,
  });
  assert.equal(confirmed.status, 'queued');
  assert.equal(native.calls.filter(([name]) => name === 'beginRemoteBackup').length, 1);
});

test('configure validation and status expose no secrets; disconnect clears state', async () => {
  const native = createNativeRuntime({ configured: false });
  const weak = await configureRemoteBackup({
    url: 'https://cloud.example.com/remote.php/dav/files/alice/', username: 'alice',
    password: WEBDAV_PASSWORD, folder: 'openHybrid', backupPassword: 'short',
  }, native.runtime);
  assert.equal(weak.status, 'error');
  assert.equal(weak.code, 'weak-password');
  assert.equal(native.calls.filter(([name]) => name === 'configure').length, 0);

  const ok = await configureRemoteBackup({
    url: 'https://cloud.example.com/remote.php/dav/files/alice/', username: 'alice',
    password: WEBDAV_PASSWORD, folder: 'openHybrid', backupPassword: BACKUP_PASSWORD,
    schedule: 'weekly', wifiOnly: true, chargingOnly: false, retention: { daily: 5, weekly: 3, monthly: 12 },
  }, native.runtime);
  assert.equal(ok.configured, true);
  const configureCall = native.calls.find(([name]) => name === 'configure');
  assert.ok(configureCall);
  const sent = JSON.parse(configureCall[1]);
  assert.equal(sent.retention.daily, 5);
  assert.equal(JSON.stringify(ok).includes(WEBDAV_PASSWORD), false);
  assert.equal(JSON.stringify(ok).includes(BACKUP_PASSWORD), false);

  const tested = await testRemoteConnection(null, native.runtime);
  assert.equal(tested.ok, true);
  const listed = await listRemoteBackups(native.runtime);
  assert.equal(listed.ok, true);
  assert.equal(listed.backups[0].name, 'openhybrid-auto-2026-12-21T084200Z.ohb');
  const removed = await deleteRemoteBackup('openhybrid-auto-2026-12-21T084200Z.ohb', native.runtime);
  assert.equal(removed.ok, true);
  const rejectedName = await deleteRemoteBackup('../notes.txt', native.runtime);
  assert.equal(rejectedName.ok, false);

  const updated = await updateRemoteBackupPreferences({ schedule: 'off', wifiOnly: false, chargingOnly: true, retention: { daily: 2, weekly: 2, monthly: 2 } }, native.runtime);
  assert.equal(updated.available, true);
  const disconnected = await disconnectRemoteBackup(native.runtime);
  assert.equal(disconnected.configured, false);
  assert.equal(JSON.stringify(disconnected).includes('password'), false);
});

test('browser WebDAV is session-only and runs one real manual encrypted upload/restore against a local server', async () => {
  const local = await createLocalWebDav();
  const runtime = { window: {}, fetch: globalThis.fetch, setTimeout, clearTimeout, allowInsecureLocal: true };
  try {
    const configured = await configureRemoteBackup({
      ...local.config,
      backupPassword: BACKUP_PASSWORD,
      schedule: 'daily', wifiOnly: true, chargingOnly: false,
      retention: { daily: 1, weekly: 1, monthly: 1 },
    }, runtime);
    assert.equal(configured.configured, true);
    assert.equal(configured.platform, 'browser');
    assert.equal(configured.autoSupported, false);
    assert.equal(JSON.stringify(configured).includes(local.config.password), false);
    assert.equal(JSON.stringify(configured).includes(BACKUP_PASSWORD), false);
    assert.equal('password' in configured, false);

    const tested = await testRemoteConnection(null, runtime);
    assert.equal(tested.ok, true);
    const result = await runRemoteBackup(sampleState('Browser Athlete'), {
      runtime, force: true,
      now: new Date('2026-12-21T08:42:00Z'),
      appVersion: '0.26.0',
      getRoutes: async () => [],
      streams: [],
      iterations: 1000,
      cryptoLimits: FAST,
    });
    assert.equal(result.status, 'saved');
    assert.equal(result.filename, 'openhybrid-auto-2026-12-21T084200Z.ohb');
    assert.equal(local.state.files.has('/dav/files/alice/openHybrid/openhybrid-auto-2026-12-21T084200Z.ohb'), true);
    const listed = await listRemoteBackups(runtime);
    assert.equal(listed.ok, true);
    assert.equal(listed.backups.length, 1);
    const name = listed.backups[0].name;
    const source = await openRemoteBackupSource(name, runtime);
    const opened = await openEncryptedBackupArchive(source.source, BACKUP_PASSWORD, { limits: FAST });
    assert.equal((await opened.archive.readState()).settings.name, 'Browser Athlete');
    await source.release();
    const deleted = await deleteRemoteBackup(name, runtime);
    assert.equal(deleted.ok, true);
    assert.equal(local.state.files.has(`/dav/files/alice/openHybrid/${name}`), false);
    const disconnected = await disconnectRemoteBackup(runtime);
    assert.equal(disconnected.configured, false);
    assert.equal(_browserRemoteSession.config, null);
  } finally {
    await local.close();
  }
});

test('scheduled catch-up runs when due, retries pending uploads without capturing, and backs off when off', async () => {
  const native = createNativeRuntime({
    schedule: 'daily',
    lastSuccessAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    lastStats: null,
    lastFingerprint: null,
  });
  const due = await checkScheduledRemoteBackup(sampleState(), {
    runtime: native.runtime, getRoutes: async () => [], streams: [], iterations: 1000, cryptoLimits: FAST,
  });
  assert.equal(due.status, 'queued');
  assert.equal(native.calls.some(([name]) => name === 'beginRemoteBackup'), true);

  const pendingNative = createNativeRuntime({ schedule: 'daily', pendingUpload: true, pendingName: 'openhybrid-auto-2026-12-21T084200Z.ohb' });
  const pending = await checkScheduledRemoteBackup(sampleState(), { runtime: pendingNative.runtime });
  assert.equal(pending.status, 'pending');
  assert.equal(pendingNative.calls.some(([name]) => name === 'uploadPending'), true);
  assert.equal(pendingNative.calls.some(([name]) => name === 'beginRemoteBackup'), false);

  const offNative = createNativeRuntime({ schedule: 'off' });
  const off = await checkScheduledRemoteBackup(sampleState(), { runtime: offNative.runtime });
  assert.equal(off.status, 'not-scheduled');

  const browser = await checkScheduledRemoteBackup(sampleState(), { runtime: { window: {}, setTimeout, clearTimeout } });
  assert.equal(browser.status, 'not-supported');
});

test('status presentation covers setup, connected, pending/error, offline, stale, credential and browser states', () => {
  const now = new Date('2026-12-21T09:00:00Z');
  const setup = describeRemoteBackupStatus({ platform: 'android', configured: false }, { now });
  assert.equal(setup.state, 'setup');
  assert.match(setup.detail, /Optional/);

  const connected = describeRemoteBackupStatus({
    platform: 'android', configured: true, host: 'cloud.example.com', folder: 'openHybrid',
    schedule: 'daily', wifiOnly: true, lastSuccessAt: '2026-12-21T08:42:00Z', pendingUpload: false,
  }, { now });
  assert.equal(connected.state, 'connected');
  assert.match(connected.label, /Your training data was backed up today at/);
  assert.equal(connected.attention, false);

  const pending = describeRemoteBackupStatus({ platform: 'android', configured: true, pendingUpload: true, pendingName: 'x.ohb' }, { now });
  assert.equal(pending.state, 'pending');
  assert.equal(pending.attention, true);
  const auth = describeRemoteBackupStatus({ platform: 'android', configured: true, lastError: 'Rejected', lastErrorCode: 'auth-failed' }, { now });
  assert.equal(auth.state, 'credential-error');
  const full = describeRemoteBackupStatus({ platform: 'android', configured: true, lastError: 'Full', lastErrorCode: 'storage-full' }, { now });
  assert.equal(full.state, 'storage-full');
  const offline = describeRemoteBackupStatus({ platform: 'android', configured: true, lastErrorCode: 'unreachable' }, { now });
  assert.equal(offline.state, 'offline');
  assert.match(offline.detail, /safe/i);
  const stale = describeRemoteBackupStatus({ platform: 'android', configured: true, lastSuccessAt: '2026-12-01T08:00:00Z', pendingUpload: false }, { now });
  assert.equal(stale.state, 'stale');
  const browser = describeRemoteBackupStatus({ platform: 'browser', configured: true, host: 'cloud.example.com', lastSuccessAt: '2026-12-21T08:42:00Z' }, { now });
  assert.equal(browser.state, 'browser-session');
  assert.match(browser.detail, /browsers?|browser/i);
  const unsupported = describeRemoteBackupStatus(null, { supported: false });
  assert.equal(unsupported.state, 'unavailable');

  const healthRemote = describeBackupHealth({ state: { lastBackupAt: null }, remote: connected, now });
  assert.equal(healthRemote.source, 'remote');
  assert.equal(healthRemote.tone, 'success');
  const healthManual = describeBackupHealth({
    state: { lastBackupAt: '2026-12-21T03:00:00Z' },
    localAuto: describeRemoteBackupStatus(null, { supported: false }),
    remote: setup, now,
  });
  assert.equal(healthManual.source, 'manual');
  assert.match(healthManual.label, /backed up today/);
  const healthNone = describeBackupHealth({ state: {}, localAuto: null, remote: setup, now });
  assert.equal(healthNone.source, 'none');
  assert.match(healthNone.label, /No backup recorded yet/);
});
