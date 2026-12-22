// =============================================================================
// BACKUP RESILIENCE 2.0 — ACTUAL RENDERED SCREENSHOT CAPTURE
//
// Captures the real Settings → Data & backup surfaces in Chromium using only
// isolated synthetic state. Output: docs/screenshots/backup-resilience-2/.
// Run: node scripts/backup-resilience-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildEncryptedBackupBytes } from '../js/portability/backup-crypto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/backup-resilience-2');
await mkdir(OUT, { recursive: true });
const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const PASSWORD = 'correct horse battery staple';
const WEBDAV_PASSWORD = 'synthetic-nextcloud-app-password';

function state(theme = 'dark', textSize = 'default') {
  return {
    schemaVersion: 22, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_local', weekStartedAt: null,
    settings: { sex: 'male', name: 'Synthetic Athlete', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true, textSize },
    weeks: {
      '1': {
        activationId: 'act_local', programId: 'hybrid_engine', dates: { mon: '2026-12-01', wed: '2026-12-03' },
        lifts: { mon: { 'Back Squat': [{ c: true, w: '100', r: '5' }, { c: true, w: '100', r: '5' }] }, wed: { 'Bench Press': [{ c: true, w: '72.5', r: '6' }] } },
        notes: { mon: 'Synthetic local note' }, sessionStatus: { mon: 'finished', wed: 'finished' },
      },
    },
    bodyWeightLog: [{ date: '2026-12-01', weight: 80 }, { date: '2026-12-15', weight: 79.6 }],
    bodyMeasurements: [], wellnessLog: [{ date: '2026-12-20', sleep: 7.5, mood: 4, soreness: 2 }], progressPhotos: [],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [], weekSchedule: {}, prGoals: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    activityRecordings: {}, activityTitles: {}, activityTypeOverrides: {},
  };
}

async function installMock(context, statusOverrides = {}, backups = []) {
  await context.addInitScript(({ overrides, backupList }) => {
    const status = {
      status: 'ready', available: true, configured: false, platform: 'android', url: '', host: '', username: '', folder: '',
      schedule: 'off', wifiOnly: true, chargingOnly: false, retention: { daily: 7, weekly: 4, monthly: 12 },
      hasBackupPassword: false, lastSuccessAt: null, lastAttemptAt: null, lastError: null, lastErrorCode: null,
      lastUploadedName: null, lastStats: null, lastFingerprint: null, pendingUpload: false, pendingName: null,
      ...overrides,
    };
    const shared = { status, backups: backupList, stagedChunks: [], meta: null, deleted: [], configuredPayload: null };
    window.__remoteTest = shared;
    const win = window;
    const reply = (id, payload) => queueMicrotask(() => win.__remoteBackupCB?.[id]?.(JSON.stringify(payload)));
    win.HybridRemoteBackupBridge = {
      getStatus(id) { reply(id, status); },
      configure(payloadJson, id) {
        const p = JSON.parse(payloadJson);
        shared.configuredPayload = { hasPassword: !!p.password, hasBackupPassword: !!p.backupPassword };
        Object.assign(status, { configured: true, url: p.url, username: p.username, folder: p.folder, host: 'cloud.example.com', schedule: p.schedule || status.schedule, retention: p.retention || status.retention, hasBackupPassword: !!p.backupPassword });
        reply(id, status);
      },
      updatePrefs(payloadJson, id) { Object.assign(status, JSON.parse(payloadJson)); reply(id, status); },
      clearConfig(id) { status.configured = false; reply(id, { status: 'disabled', available: true, configured: false }); },
      testConnection(_json, id) { reply(id, { status: 'ok', ok: true, folderExists: true }); },
      listBackups(id) { reply(id, { status: 'ok', ok: true, backups: shared.backups }); },
      deleteBackup(name, id) { reply(id, { status: 'deleted', ok: true, name }); },
      getBackupPassword(id) { reply(id, { status: 'ok', password: 'correct horse battery staple' }); },
      beginRemoteBackup(metaJson, id) { shared.meta = JSON.parse(metaJson); shared.stagedChunks = []; reply(id, { status: 'ready', transferId: 't1' }); },
      writeRemoteBackupChunk(_t, chunk, id) { shared.stagedChunks.push(chunk); reply(id, { status: 'written' }); },
      finishRemoteBackup(_t, id) { status.lastSuccessAt = new Date().toISOString(); status.pendingUpload = false; reply(id, { status: 'queued', ok: true, pending: false, pendingName: shared.meta.filename }); },
      abortRemoteBackup(_t, id) { reply(id, { status: 'aborted' }); },
      uploadPending(id) { reply(id, { status: 'queued', ok: true, pending: true }); },
      downloadBackup(name, id) { reply(id, { status: 'error', code: 'not-found', message: 'No download in capture.' }); },
      readDownloadedBackupChunk(_t, _o, _l, id) { reply(id, { status: 'error', message: 'No download in capture.' }); },
      releaseDownloadedBackup(_t, id) { reply(id, { status: 'ok' }); },
    };
  }, { overrides: statusOverrides, backupList: backups });
}

const browser = await chromium.launch({ headless: true, executablePath });

async function openPage({ width = 390, height = 844, theme = 'dark', remote = null, textSize = 'default' } = {}) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, colorScheme: theme, timezoneId: 'Australia/Sydney', acceptDownloads: true });
  await context.addInitScript(([key, value]) => {
    if (sessionStorage.getItem('captureSeeded')) return;
    localStorage.setItem(key, value);
    sessionStorage.setItem('captureSeeded', '1');
  }, [STORAGE_KEY, JSON.stringify(state(theme, textSize))]);
  if (remote) await installMock(context, remote.status || {}, remote.backups || []);
  await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
  await context.addInitScript(pinClock, Date.parse('2026-12-21T08:42:00+11:00'));
  const page = await context.newPage();
  await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
  await page.waitForSelector('[data-action="open-encrypted-export-sheet"]');
  await page.waitForFunction(() => {
    const el = document.getElementById('settingsBackupHealthLabel');
    return el && !/Checking/i.test(el.textContent || '');
  });
  await page.waitForTimeout(250);
  return { context, page };
}

async function shot(page, name) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, animations: 'disabled' });
  console.log(`captured ${name}`);
}

const importedState = state('light');
importedState.settings.name = 'Synthetic Restore Athlete';
importedState.weeks['1'].dates.mon = '2026-11-30';
const encryptedFixture = await buildEncryptedBackupBytes(importedState, PASSWORD, {
  routes: [], streams: [], backupKind: 'comprehensive', now: '2026-12-21T08:42:00.000Z', appVersion: '0.26.0',
});

try {
  // Landing across 360/390/412/430 both themes + desktop + large text.
  for (const width of [360, 390, 412, 430]) {
    for (const theme of ['dark', 'light']) {
      const { context, page } = await openPage({ width, theme });
      await shot(page, `data-${theme}-${width}.png`);
      await context.close();
    }
  }
  {
    const { context, page } = await openPage({ width: 1440, height: 900, theme: 'light' });
    await shot(page, 'data-light-desktop-1440.png');
    await context.close();
  }
  {
    const { context, page } = await openPage({ width: 360, height: 844, theme: 'dark' });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(150);
    await shot(page, 'data-dark-360-200.png');
    await context.close();
  }

  // First-time remote setup (Android bridge configuration state).
  for (const theme of ['dark', 'light']) {
    const { context, page } = await openPage({ width: 390, theme, remote: { status: {} } });
    await page.click('#settingsRemoteBackupConnectBtn');
    await page.waitForSelector('#remoteBackupSetupSheet.active');
    await page.fill('#remoteUrl', 'https://cloud.example.com/remote.php/dav/files/alex/');
    await page.fill('#remoteUsername', 'alex');
    await page.fill('#remotePassword', WEBDAV_PASSWORD);
    await page.fill('#remoteFolder', 'openHybrid');
    await shot(page, `remote-setup-${theme}-390.png`);
    await page.click('#remoteBackupSetupSheet [data-bkp-close]');
    await context.close();
  }
  {
    const { context, page } = await openPage({ width: 412, theme: 'dark', remote: { status: {} } });
    await page.click('#settingsRemoteBackupConnectBtn');
    await page.waitForSelector('#remoteBackupSetupSheet.active');
    await shot(page, 'remote-setup-dark-412.png');
    await context.close();
  }

  const populatedBackups = [
    { name: 'openhybrid-auto-2026-12-21T084200Z.ohb', kind: 'auto', managed: true, protected: false, size: 2_418_932, lastModified: 'Sun, 21 Dec 2026 08:40:20 GMT' },
    { name: 'openhybrid-auto-2026-12-20T084200Z.ohb', kind: 'auto', managed: true, protected: false, size: 391_228, lastModified: 'Sun, 20 Dec 2026 08:40:20 GMT' },
    { name: 'openhybrid-manual-2026-12-12T191500Z.ohb', kind: 'manual', managed: false, protected: true, size: 390_011, lastModified: 'Sat, 12 Dec 2026 19:14:00 GMT' },
    { name: 'openhybrid-protected-2026-12-01T073000Z.ohb', kind: 'protected', managed: false, protected: true, size: 389_720, lastModified: 'Tue, 01 Dec 2026 07:30:00 GMT' },
  ];
  const connectedStatus = {
    configured: true, url: 'https://cloud.example.com/remote.php/dav/files/alex/', host: 'cloud.example.com', username: 'alex',
    folder: 'openHybrid', schedule: 'daily', wifiOnly: true, chargingOnly: false, retention: { daily: 7, weekly: 4, monthly: 12 },
    hasBackupPassword: true, lastSuccessAt: '2026-12-21T08:42:00+11:00', lastAttemptAt: '2026-12-21T08:42:00+11:00', pendingUpload: false,
  };

  // Connected backup history sheet, both themes.
  for (const theme of ['dark', 'light']) {
    const { context, page } = await openPage({ width: 390, theme, remote: { status: connectedStatus, backups: populatedBackups } });
    await page.waitForFunction(() => /Your training data was backed up today/.test(document.getElementById('settingsRemoteBackupLabel')?.innerText || ''));
    await page.click('#settingsRemoteBackupHistoryBtn');
    await page.waitForSelector('#remoteBackupsSheet.active');
    await page.waitForSelector('#remoteBackupsList [data-backup-name]');
    await shot(page, `remote-history-${theme}-390.png`);
    await page.click('#remoteHistoryClose');
    await context.close();
  }

  // Storage management sheet.
  for (const theme of ['dark', 'light']) {
    const { context, page } = await openPage({ width: 390, theme });
    await page.click('[data-action="open-storage-diagnostics-sheet"]');
    await page.waitForSelector('#storageDiagnosticsSheet.active');
    await shot(page, `storage-diagnostics-${theme}-390.png`);
    await page.click('#storageDiagnosticsClose');
    await context.close();
  }

  // Backup contents coverage sheet.
  {
    const { context, page } = await openPage({ width: 390, theme: 'dark' });
    await page.click('[data-action="open-backup-contents-sheet"]');
    await page.waitForSelector('#backupContentsSheet.active');
    await shot(page, 'backup-contents-dark-390.png');
    await context.close();
  }

  // Encrypted restore preview + wrong-password safety.
  for (const [theme, width] of [['dark', 390], ['light', 390], ['dark', 412], ['light', 430]]) {
    const { context, page } = await openPage({ width, theme });
    await page.setInputFiles('#settingsImportFile', {
      name: 'openhybrid-encrypted-2026-12-21.ohb', mimeType: 'application/octet-stream', buffer: Buffer.from(encryptedFixture.bytes),
    });
    await page.waitForSelector('#backupPasswordSheet.active');
    if (theme === 'dark' && width === 390) {
      await page.fill('#backupPasswordInput', 'wrong backup password');
      await page.click('#backupPasswordSubmit');
      await page.waitForFunction(() => /did not unlock/i.test(document.getElementById('backupPasswordError')?.innerText || ''));
      await shot(page, 'restore-wrong-password-dark-390.png');
    }
    await page.fill('#backupPasswordInput', PASSWORD);
    await page.click('#backupPasswordSubmit');
    await page.waitForSelector('#importSheet.active', { timeout: 30000 });
    await shot(page, `restore-preview-${theme}-${width}.png`);
    await page.click('#importSheetCancel');
    await context.close();
  }
  {
    const { context, page } = await openPage({ width: 360, theme: 'dark' });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.setInputFiles('#settingsImportFile', {
      name: 'openhybrid-encrypted-2026-12-21.ohb', mimeType: 'application/octet-stream', buffer: Buffer.from(encryptedFixture.bytes),
    });
    await page.waitForSelector('#backupPasswordSheet.active');
    await page.fill('#backupPasswordInput', PASSWORD);
    await page.click('#backupPasswordSubmit');
    await page.waitForSelector('#importSheet.active', { timeout: 30000 });
    await shot(page, 'restore-preview-dark-360-200.png');
    await page.click('#importSheetCancel');
    await context.close();
  }

  // Failure / pending / recovery states on the Data page.
  const failureStates = [
    ['offline', { lastErrorCode: 'unreachable', lastError: 'The WebDAV server could not be reached.' }, 'dark', 390],
    ['credential-error', { lastErrorCode: 'auth-failed', lastError: 'Nextcloud rejected the username or app password.' }, 'light', 390],
    ['storage-full', { lastErrorCode: 'storage-full', lastError: 'The Nextcloud server is out of storage space.' }, 'dark', 412],
    ['pending-upload', { pendingUpload: true, pendingName: 'openhybrid-auto-2026-12-21T084200Z.ohb', schedule: 'weekly' }, 'light', 430],
  ];
  for (const [slug, override, theme, width] of failureStates) {
    const { context, page } = await openPage({
      width, theme,
      remote: { status: { ...connectedStatus, ...override } },
    });
    await page.waitForFunction((source) => new RegExp(source).test(document.getElementById('settingsRemoteBackupLabel')?.innerText || ''),
      override.pendingUpload ? 'waiting to upload' : (override.lastErrorCode === 'unreachable' ? 'unreachable' : override.lastErrorCode === 'auth-failed' ? 'rejected' : 'storage is full'));
    await shot(page, `state-${slug}-${theme}-${width}.png`);
    await context.close();
  }
} finally {
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
  await rm(path.join(tmpdir(), 'openhybrid-backup-resilience-capture-unused'), { recursive: true, force: true });
}
console.log('backup-resilience-capture: done');
