// Backup Resilience 2.0 — WebDAV client integration against a disposable local
// HTTP WebDAV server (Nextcloud-compatible methods) plus parser/validation tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createLocalWebDav } from './helpers/local-webdav-server.js';
import {
  createWebDavClient, validateWebDavConfig, parseMultiStatus, WebDavError, WEBDAV_PROPFIND_BODY,
} from '../js/portability/webdav.js';
import {
  remoteBackupFilename, parseRemoteBackupName, planRetention,
} from '../js/portability/backup-retention.js';

test('WebDAV config validation requires HTTPS in production and rejects embedded credentials/traversal', () => {
  assert.throws(() => validateWebDavConfig({ url: 'http://cloud.example/dav/', username: 'a', password: 'b' }), (e) => e instanceof WebDavError && e.code === 'insecure-url');
  assert.throws(() => validateWebDavConfig({ url: 'https://u:p@cloud.example/dav/', username: 'a', password: 'b' }), (e) => e.code === 'invalid-config');
  assert.throws(() => validateWebDavConfig({ url: 'https://cloud.example/dav/?x=1', username: 'a', password: 'b' }), (e) => e.code === 'invalid-config');
  assert.throws(() => validateWebDavConfig({ url: 'https://cloud.example/dav/', username: 'a:b', password: 'b' }), (e) => e.code === 'invalid-config');
  assert.throws(() => validateWebDavConfig({ url: 'https://cloud.example/dav/', username: 'a', password: 'b', folder: 'x/../y' }), (e) => e.code === 'invalid-config');
  const ok = validateWebDavConfig({ url: 'https://cloud.example/remote.php/dav/files/alice', username: 'alice', password: 'app-password', folder: 'openHybrid/Backups' });
  assert.equal(ok.url, 'https://cloud.example/remote.php/dav/files/alice/');
  assert.equal(ok.host, 'cloud.example');
  assert.equal(ok.folder, 'openHybrid/Backups');
  assert.deepEqual(ok.folderParts, ['openHybrid', 'Backups']);
});

test('multistatus parser is bounded and extracts Nextcloud entries safely', () => {
  const xml = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
    <d:response><d:href>/dav/files/alice/openHybrid/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
    <d:response><d:href>/dav/files/alice/openHybrid/openhybrid-auto-2026-12-21T084200Z.ohb</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>1234</d:getcontentlength><d:displayname>openhybrid-auto-2026-12-21T084200Z.ohb</d:displayname></d:prop></d:propstat></d:response>
  </d:multistatus>`;
  const entries = parseMultiStatus(xml);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].isCollection, true);
  assert.equal(entries[1].size, 1234);
  assert.throws(() => parseMultiStatus('<x>' + 'a'.repeat(100), { maxBytes: 10 }), (e) => e.code === 'response-too-large');
  assert.throws(() => parseMultiStatus(xml, { maxEntries: 1 }), (e) => e.code === 'too-many-entries');
});

test('real local WebDAV: test connection, create folder, upload verified via MOVE, list, download and retention', async () => {
  const local = await createLocalWebDav();
  try {
    const client = createWebDavClient(local.config, { allowInsecureLocal: true });
    const tested = await client.testConnection();
    assert.equal(tested.ok, true);
    assert.equal(tested.folderExists, false);
    const body = Buffer.from('encrypted-backup-bytes');
    const name = remoteBackupFilename({ kind: 'auto', now: new Date('2026-12-21T08:42:00Z') });
    local.state.collections.add('/dav/files/alice/openHybrid/');
    local.state.files.set('/dav/files/alice/openHybrid/openhybrid-manual-2026-01-01T000000Z.ohb', { body: Buffer.from('manual'), mtime: new Date() });
    local.state.files.set('/dav/files/alice/openHybrid/notes.txt', { body: Buffer.from('keep'), mtime: new Date() });
    local.state.files.set('/dav/files/alice/openHybrid/openhybrid-auto-2026-01-01T000000Z.ohb', { body: Buffer.from('oldauto'), mtime: new Date() });
    const uploaded = await client.uploadBackup({ name, body, kind: 'auto', retention: { daily: 1, weekly: 1, monthly: 1 }, now: new Date('2026-12-21T08:42:00Z') });
    assert.equal(uploaded.ok, true);
    assert.equal(uploaded.name, name);
    assert.equal(local.state.files.has(`/dav/files/alice/openHybrid/${name}`), true);
    assert.equal(local.state.files.has(`/dav/files/alice/openHybrid/${name}.part`), false);
    assert.equal(local.state.files.has('/dav/files/alice/openHybrid/openhybrid-manual-2026-01-01T000000Z.ohb'), true);
    assert.equal(local.state.files.has('/dav/files/alice/openHybrid/notes.txt'), true);
    assert.equal(uploaded.deleted.includes('openhybrid-auto-2026-01-01T000000Z.ohb'), true);

    const listed = await client.listBackups();
    assert.ok(listed.some((entry) => entry.name === name && entry.size === body.length));
    const downloaded = await client.downloadBackup(name, { asBytes: true });
    assert.deepEqual(Buffer.from(downloaded.source), body);
    await client.deleteBackup(name);
    assert.equal(local.state.files.has(`/dav/files/alice/openHybrid/${name}`), false);
    await assert.rejects(() => client.deleteBackup(`${name}.part`), (e) => e.code === 'invalid-name');
    await assert.rejects(() => client.deleteBackup('notes.txt'), (e) => e.code === 'invalid-name');
    const testedAgain = await client.testConnection();
    assert.equal(testedAgain.folderExists, true);
  } finally {
    await local.close();
  }
});

test('real local WebDAV: auth failure, storage-full, conflict preservation and missing temp cleanup', async () => {
  const local = await createLocalWebDav();
  try {
    const badAuth = createWebDavClient({ ...local.config, password: 'wrong' }, { allowInsecureLocal: true });
    await assert.rejects(() => badAuth.testConnection(), (e) => e.code === 'auth-failed');
    const client = createWebDavClient(local.config, { allowInsecureLocal: true });
    local.state.forceStatus = 507;
    await assert.rejects(() => client.uploadBackup({ body: Buffer.from('x'), kind: 'auto' }), (e) => e.code === 'storage-full' && e.retryable === false);
    local.state.forceStatus = null;
    local.state.collections.add('/dav/files/alice/openHybrid/');
    const name = remoteBackupFilename({ kind: 'auto', now: new Date('2026-12-21T09:00:00Z') });
    local.state.files.set(`/dav/files/alice/openHybrid/${name}`, { body: Buffer.from('existing'), mtime: new Date() });
    await assert.rejects(() => client.uploadBackup({ name, body: Buffer.from('new'), kind: 'auto' }), (e) => e.code === 'conflict');
    assert.equal(local.state.files.has(`/dav/files/alice/openHybrid/${name}.part`), false, 'temporary upload removed after failed commit');
    assert.equal(Buffer.from(local.state.files.get(`/dav/files/alice/openHybrid/${name}`).body).toString(), 'existing');
  } finally {
    await local.close();
  }
});

test('real local WebDAV: redirects are never followed so credentials cannot leak to another origin', async () => {
  const other = http.createServer((req, res) => { res.writeHead(200); res.end('leak'); });
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
  const otherBase = `http://127.0.0.1:${other.address().port}`;
  const local = await createLocalWebDav({ redirectTo: otherBase });
  try {
    const client = createWebDavClient(local.config, { allowInsecureLocal: true });
    await assert.rejects(() => client.testConnection(), (e) => e.code === 'redirected');
    assert.ok(local.state.requests.filter((r) => r.method === 'PROPFIND').length >= 1);
  } finally {
    await local.close();
    await new Promise((resolve) => other.close(resolve));
  }
});

test('remote naming disambiguation and retention plan only manage positively identified automatic backups', () => {
  const now = new Date('2026-12-21T08:42:00Z');
  const name = remoteBackupFilename({ kind: 'auto', now });
  assert.equal(name, 'openhybrid-auto-2026-12-21T084200Z.ohb');
  assert.equal(parseRemoteBackupName(name).managed, true);
  assert.equal(parseRemoteBackupName('holiday.jpg'), null);
  const plan = planRetention([
    'openhybrid-auto-2026-12-21T084200Z.ohb',
    'openhybrid-auto-2026-12-20T084200Z.ohb',
    'openhybrid-auto-2026-12-19T084200Z.ohb',
    'openhybrid-manual-2026-12-01T084200Z.ohb',
    'openhybrid-protected-2026-12-01T084200Z.ohb',
    'notes.txt',
  ], { daily: 2, weekly: 2, monthly: 2 });
  assert.deepEqual(plan.delete, ['openhybrid-auto-2026-12-19T084200Z.ohb']);
  assert.equal(plan.protected.length, 2);
  assert.equal(plan.ignored.includes('notes.txt'), true);
});

test('PROPFIND body requests only the fixed safe property set', () => {
  assert.match(WEBDAV_PROPFIND_BODY, /<d:getcontentlength\/>/);
  assert.match(WEBDAV_PROPFIND_BODY, /<d:resourcetype\/>/);
  assert.doesNotMatch(WEBDAV_PROPFIND_BODY, /password|token|secret/i);
});
