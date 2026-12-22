// =============================================================================
// BACKUP RESILIENCE 2.0 BROWSER CHECK
//
// Real Chromium flows against isolated synthetic data:
//   • Backup & data screen, contents and storage diagnostics sheets
//   • Encrypted compact/comprehensive export validated and decrypted for real
//   • Encrypted restore: wrong password stays inline, correct password shows
//     the restore preview, cancel leaves local data untouched
//   • Remote WebDAV setup, schedule/retention validation, encrypted staging,
//     upload outcome, history restore/delete and failure/offline status copy
//   • Credentials never appear in DOM storage or visible page text
//   • Responsive/no-overflow/44px checks at 360/390/412/430, Light/Studio dark
//     and desktop/large-text states
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildEncryptedBackupBytes, openEncryptedBackupArchive,
} from '../js/portability/backup-crypto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
};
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
const WEBDAV_PASSWORD = 'synthetic-nextcloud-app-password';
const BACKUP_PASSWORD = 'correct horse battery staple';
const FAST = { minIterations: 1000 };

function localState({ name = 'Synthetic Athlete', theme = 'dark', textSize = 'default' } = {}) {
  return {
    schemaVersion: 23,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_local',
    weekStartedAt: null,
    settings: {
      sex: 'male', name, theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', onboardingComplete: true, textSize,
    },
    weeks: {
      '1': {
        activationId: 'act_local',
        programId: 'hybrid_engine',
        dates: { mon: '2026-12-01' },
        lifts: { mon: { 'Back Squat': [{ c: true, w: '100', r: '5' }, { c: true, w: '100', r: '5' }] } },
        notes: { mon: 'Synthetic local note' },
        sessionStatus: { mon: 'finished' },
      },
    },
    bodyWeightLog: [{ date: '2026-12-01', weight: 80 }],
    bodyMeasurements: [],
    wellnessLog: [],
    progressPhotos: [],
    customPrograms: [],
    customExercises: [],
    routines: [],
    libraryFolders: [],
    weekSchedule: {},
    prGoals: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    activityRecordings: {},
    activityTitles: {},
    activityTypeOverrides: {},
  };
}

async function installRemoteBridge(context, statusOverrides = {}, downloadBase64 = '') {
  await context.addInitScript(({ overrides, download }) => {
    const status = {
      status: 'ready', available: true, configured: false, platform: 'android',
      url: '', host: '', username: '', folder: '', schedule: 'off', wifiOnly: true, chargingOnly: false,
      retention: { daily: 7, weekly: 4, monthly: 12 }, hasBackupPassword: false,
      lastSuccessAt: null, lastAttemptAt: null, lastError: null, lastErrorCode: null,
      lastUploadedName: null, lastStats: null, lastFingerprint: null,
      pendingUpload: false, pendingName: null, ...overrides,
    };
    const shared = { status, stagedChunks: [], meta: null, backups: [], deleted: [], download: download ? Uint8Array.from(atob(download), (c) => c.charCodeAt(0)) : new Uint8Array(), configuredPayload: null };
    window.__remoteTest = shared;
    const win = window;
    const reply = (id, payload) => queueMicrotask(() => win.__remoteBackupCB?.[id]?.(JSON.stringify(payload)));
    win.HybridRemoteBackupBridge = {
      getStatus(id) { reply(id, status); },
      configure(payloadJson, id) {
        const p = JSON.parse(payloadJson);
        shared.configuredPayload = {
          url: p.url, username: p.username, folder: p.folder,
          hasPassword: typeof p.password === 'string' && p.password.length > 0,
          hasBackupPassword: typeof p.backupPassword === 'string' && p.backupPassword.length > 0,
          schedule: p.schedule, wifiOnly: p.wifiOnly, chargingOnly: p.chargingOnly, retention: p.retention,
        };
        Object.assign(status, {
          configured: true, url: p.url, username: p.username, folder: p.folder,
          host: 'cloud.example.com', schedule: p.schedule || status.schedule,
          retention: p.retention || status.retention, hasBackupPassword: shared.configuredPayload.hasBackupPassword,
        });
        reply(id, status);
      },
      updatePrefs(payloadJson, id) {
        Object.assign(status, JSON.parse(payloadJson));
        reply(id, status);
      },
      clearConfig(id) { status.configured = false; reply(id, { status: 'disabled', available: true, configured: false }); },
      testConnection(_json, id) { reply(id, { status: 'ok', ok: true, folderExists: true, host: 'cloud.example.com', folder: 'openHybrid' }); },
      listBackups(id) { reply(id, { status: 'ok', ok: true, backups: shared.backups }); },
      deleteBackup(name, id) {
        shared.deleted.push(name);
        shared.backups = shared.backups.filter((entry) => entry.name !== name);
        reply(id, { status: 'deleted', ok: true, name });
      },
      getBackupPassword(id) { reply(id, { status: 'ok', password: 'correct horse battery staple' }); },
      beginRemoteBackup(metaJson, id) {
        shared.meta = JSON.parse(metaJson);
        shared.stagedChunks = [];
        reply(id, { status: 'ready', transferId: 'remote_test_1' });
      },
      writeRemoteBackupChunk(_transferId, chunk, id) {
        shared.stagedChunks.push(chunk);
        reply(id, { status: 'written' });
      },
      finishRemoteBackup(_transferId, id) {
        status.lastSuccessAt = new Date().toISOString();
        status.lastStats = shared.meta.stats;
        status.lastFingerprint = shared.meta.fingerprint;
        status.lastUploadedName = shared.meta.filename;
        status.pendingUpload = false;
        status.lastError = null;
        status.lastErrorCode = null;
        reply(id, { status: 'queued', ok: true, pending: false, pendingName: shared.meta.filename });
      },
      abortRemoteBackup(_transferId, id) { reply(id, { status: 'aborted' }); },
      uploadPending(id) { reply(id, { status: 'queued', ok: true, pending: true }); },
      downloadBackup(name, id) {
        reply(id, { status: 'ready', token: 'download_test', name, size: shared.download.length, kind: 'auto' });
      },
      readDownloadedBackupChunk(_token, offset, length, id) {
        const piece = shared.download.slice(offset, Math.min(shared.download.length, offset + length));
        let binary = '';
        for (const byte of piece) binary += String.fromCharCode(byte);
        reply(id, { status: 'ok', data: btoa(binary) });
      },
      releaseDownloadedBackup(_token, id) { reply(id, { status: 'ok' }); },
    };
  }, { overrides: statusOverrides, download: downloadBase64 });
}

let closing = false;
let browser = await chromium.launch({ headless: true, executablePath });
async function ensureBrowser() {
  if (browser && browser.isConnected()) return browser;
  browser = await chromium.launch({ headless: true, executablePath });
  return browser;
}
const failures = [];
const ok = (condition, label, detail = '') => {
  if (condition) console.log(`  ok · ${label}${detail ? ` (${detail})` : ''}`);
  else { failures.push(label); console.error(`FAIL: ${label}${detail ? ` (${detail})` : ''}`); }
};

async function newPage(state = localState(), { width = 390, height = 844, theme = 'dark', remote = null } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let context = null;
    try {
      await ensureBrowser();
      context = await createBrowserContext(browser, {
        viewport: { width, height }, colorScheme: theme, timezoneId: 'Australia/Sydney', acceptDownloads: true,
      });
      await context.addInitScript(([key, value]) => {
        if (sessionStorage.getItem('backupRes2Seeded')) return;
        localStorage.setItem(key, value);
        sessionStorage.setItem('backupRes2Seeded', '1');
      }, [STORAGE_KEY, JSON.stringify(state)]);
      if (remote) await installRemoteBridge(context, remote.status || {}, remote.downloadBase64 || '');
      await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
      await context.addInitScript(pinClock, Date.parse('2026-12-21T08:42:00+11:00'));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
      await page.waitForSelector('[data-action="open-encrypted-export-sheet"]', { timeout: 15000 });
      await page.waitForFunction(() => {
        const el = document.getElementById('settingsBackupHealthLabel');
        return el && !/Checking/i.test(el.textContent || '');
      }, null, { timeout: 15000 });
      return { context, page, errors };
    } catch (error) {
      lastError = error;
      if (context) await context.close().catch(() => {});
      if (!browser.isConnected()) browser = null;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError;
}

const readStored = (page) => page.evaluate(async (key) => {
  const raw = localStorage.getItem(key);
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (parsed?.storageSplitVersion === 1 && parsed?.storageSliceToken) {
    const { readSplitSnapshotState } = await import('/js/state/split-storage.js');
    const loaded = await readSplitSnapshotState(parsed);
    if (loaded?.ok) return loaded.state;
  }
  return parsed;
}, STORAGE_KEY);

const readStorageText = (page) => page.evaluate(() => {
  const out = [];
  for (let i = 0; i < localStorage.length; i += 1) out.push(`${localStorage.key(i)}=${localStorage.getItem(localStorage.key(i))}`);
  return out.join('\n') + '\n' + document.body.innerText;
});

async function assertNoOverflow(page, label) {
  const overflow = await page.evaluate(() => Math.max(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    document.body.scrollWidth - document.body.clientWidth,
  ));
  ok(overflow <= 1, `${label}: no horizontal overflow`, `${overflow}px`);
}

async function assertActiveSheetFits(page, selector, label) {
  const metrics = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const panel = root?.querySelector('.bkp-sheet__panel, .imp__panel, .cmodal');
    if (!root || !panel) return null;
    const rect = panel.getBoundingClientRect();
    const controls = [...panel.querySelectorAll('button, input, select, [role="button"]')]
      .filter((el) => !el.hasAttribute('disabled') && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
      .filter((el) => !(el.tagName === 'INPUT' && ['checkbox', 'radio'].includes(el.getAttribute('type'))))
      .map((el) => ({ tag: el.tagName, id: el.id || el.getAttribute('data-action') || el.textContent?.trim().slice(0, 20), h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width }));
    return {
      left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
      vw: window.innerWidth, vh: window.innerHeight,
      controls: controls.filter((c) => c.h > 0 && c.w > 0),
    };
  }, selector);
  ok(!!metrics, `${label}: sheet is rendered`);
  if (!metrics) return;
  ok(metrics.left >= -1 && metrics.right <= metrics.vw + 1 && metrics.top >= -1 && metrics.bottom <= metrics.vh + 1,
    `${label}: sheet stays inside the viewport`, `${Math.round(metrics.left)}..${Math.round(metrics.right)} / ${metrics.vw}`);
  const small = metrics.controls.filter((c) => c.h < 43.5 || c.w < 43.5);
  ok(small.length === 0, `${label}: interactive controls meet the 44px target`,
    small.length ? small.map((c) => `${c.id || c.tag}:${c.h.toFixed(1)}x${c.w.toFixed(1)}`).join(', ') : `${metrics.controls.length} controls`);
}

const scratch = await mkdtemp(path.join(tmpdir(), 'openhybrid-backup-res2-'));
try {
  // ── 1. Screen hierarchy, contents, diagnostics, responsive matrix ─────────
  {
    const { context, page, errors } = await newPage();
    const text = await page.locator('body').innerText();
    ok(/Create encrypted backup/.test(text) && /Create compact backup/.test(text), 'manual encrypted and compact backup actions are visible');
    ok(/Automatic backup/.test(text) && /Encrypted remote backup/.test(text), 'local and encrypted remote backup groups are present');
    ok(/No backup recorded yet/.test(text), 'combined backup status explains there is no backup yet');
    ok(/Available in the Android app/.test(text), 'browser automatic-folder status stays honest');
    ok(!/Choose folder/.test(text) && !/Back up now/.test(text) && !/Turn off automatic backup/.test(text),
      'browser hides Android folder-only actions');
    ok(await page.locator('#settingsRemoteBackupNowRow').isHidden(), 'remote Back up now row is hidden before connecting');
    ok(/Backup archives do not include progress photo images/.test(text) && /separate photo ZIP/.test(text), 'photo image exclusion stays explicit');

    await page.click('[data-action="open-backup-contents-sheet"]');
    await page.waitForSelector('#backupContentsSheet.active');
    const contents = await page.locator('#backupContentsSheet').innerText();
    ok(/Sensor streams/.test(contents) && /GPS routes/.test(contents) && /Not included/.test(contents) && /Original FIT files/.test(contents),
      'Backup contents names included and excluded datasets including FIT originals');
    ok(/WebDAV\/Nextcloud app passwords/.test(contents) && /backup encryption passwords/i.test(contents),
      'Backup contents names excluded credentials and secrets');
    await assertActiveSheetFits(page, '#backupContentsSheet', 'backup contents');
    await page.click('#backupContentsClose');
    await page.waitForFunction(() => !document.getElementById('backupContentsSheet')?.classList.contains('active'));

    await page.click('[data-action="open-storage-diagnostics-sheet"]');
    await page.waitForSelector('#storageDiagnosticsSheet.active');
    const diagnostics = await page.locator('#storageDiagnosticsSheet').innerText();
    ok(/App state text/.test(diagnostics) && /Split slice storage/.test(diagnostics) && /GPS routes/.test(diagnostics) && /Sensor streams/.test(diagnostics),
      'storage diagnostics reports live storage domains');
    ok(/Recovery mode/.test(diagnostics), 'storage diagnostics explains recovery mode');
    await page.click('#storageDiagnosticsClose');
    await page.waitForFunction(() => !document.getElementById('storageDiagnosticsSheet')?.classList.contains('active'));
    ok(errors.length === 0, 'no page errors on Data & backup', errors.join('; ') || 'none');
    await context.close();
  }

  // Responsive matrix for settings screen and export sheet.
  for (const width of [360, 390, 412, 430]) {
    for (const theme of ['dark', 'light']) {
      const { context, page } = await newPage(localState({ theme }), { width, theme });
      await assertNoOverflow(page, `Data page ${width}/${theme}`);
      await page.click('[data-action="open-encrypted-export-sheet"]');
      await page.waitForSelector('#encryptedExportSheet.active');
      await assertActiveSheetFits(page, '#encryptedExportSheet', `Encrypted export ${width}/${theme}`);
      await page.click('#encryptedExportSheet [data-bkp-close]');
      await context.close();
    }
  }
  {
    const { context, page } = await newPage(localState(), { width: 360 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.click('[data-action="open-encrypted-export-sheet"]');
    await page.waitForSelector('#encryptedExportSheet.active');
    await assertNoOverflow(page, 'Encrypted export 360/200%');
    await assertActiveSheetFits(page, '#encryptedExportSheet', 'Encrypted export 360/200%');
    await context.close();
    const desktop = await newPage(localState(), { width: 1440, height: 900 });
    await assertNoOverflow(desktop.page, 'Data page desktop 1440');
    await desktop.context.close();
  }

  // ── 2. Encrypted export: validation, real download, decryption ────────────
  let compactEncryptedBytes = null;
  {
    const { context, page, errors } = await newPage(localState());
    await page.click('[data-action="open-encrypted-export-sheet"]');
    await page.waitForSelector('#encryptedExportSheet.active');
    await page.click('#encryptedExportSubmit');
    ok(/password/i.test(await page.locator('#encryptedExportError').innerText()), 'empty export password is refused inline');
    await page.fill('#encryptedExportPassword', 'short');
    await page.fill('#encryptedExportConfirm', 'short');
    await page.click('#encryptedExportSubmit');
    ok(/at least 8 characters/i.test(await page.locator('#encryptedExportError').innerText()), 'short export password is refused with policy copy');
    await page.fill('#encryptedExportPassword', BACKUP_PASSWORD);
    await page.fill('#encryptedExportConfirm', 'different phrase entirely');
    await page.click('#encryptedExportSubmit');
    ok(/do not match/i.test(await page.locator('#encryptedExportError').innerText()), 'mismatched confirm password is refused inline');
    await page.fill('#encryptedExportPassword', BACKUP_PASSWORD);
    await page.fill('#encryptedExportConfirm', BACKUP_PASSWORD);
    await page.check('#encryptedExportUnderstand');
    await page.click('input[name="encryptedExportKind"][value="compact"]');
    const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
    await page.click('#encryptedExportSubmit');
    const download = await downloadPromise;
    const dest = path.join(scratch, 'compact-encrypted.ohb');
    await download.saveAs(dest);
    compactEncryptedBytes = new Uint8Array(await readFile(dest));
    ok(/^openhybrid-encrypted(-compact)?-\d{4}-\d{2}-\d{2}\.ohb$/.test(download.suggestedFilename()), 'encrypted export uses the encrypted-date filename', download.suggestedFilename());
    const opened = await openEncryptedBackupArchive(compactEncryptedBytes, BACKUP_PASSWORD, { limits: FAST });
    ok(opened.archive.manifest.version === 2 && opened.archive.backupKind === 'compact', 'downloaded encrypted backup is OHB v2 compact');
    ok(opened.archive.manifest.coverage.includes.gpsRoutes === false && opened.archive.manifest.coverage.includes.sensorStreams === false,
      'compact manifest declares omitted GPS routes and sensor streams');
    const restored = await opened.archive.readState();
    ok(restored.settings.name === 'Synthetic Athlete' && restored.weeks['1'].lifts.mon['Back Squat'].length === 2,
      'decrypted compact archive preserves the synthetic training record');
    const bytesText = Buffer.from(compactEncryptedBytes).toString('latin1');
    ok(!bytesText.includes(BACKUP_PASSWORD) && !bytesText.includes('Synthetic Athlete'), 'encrypted file contains no password or plaintext athlete data');
    await page.waitForFunction(() => /Encrypted backup saved|Download started/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 15000 });
    ok(!(await readStorageText(page)).includes(BACKUP_PASSWORD), 'export password never enters DOM storage or visible text');
    ok(errors.length === 0, 'no page errors during encrypted export', errors.join('; ') || 'none');
    await context.close();
  }

  // ── 3. Encrypted restore preview: wrong password, correct preview, cancel ─
  let encryptedPreviewBytes = null;
  {
    const imported = localState({ name: 'Encrypted Preview Athlete' });
    imported.weeks['1'].dates.mon = '2026-11-30';
    imported.settings.theme = 'light';
    imported.bodyWeightLog = [{ date: '2026-12-01', weight: 80 }, { date: '2026-12-15', weight: 78.5 }];
    imported.customPrograms = [{ id: 'remote-plan', name: 'Remote Plan' }];
    const built = await buildEncryptedBackupBytes(imported, BACKUP_PASSWORD, {
      routes: [], streams: [], backupKind: 'comprehensive',
      now: '2026-12-21T08:42:00.000Z', appVersion: '0.26.0',
    });
    encryptedPreviewBytes = built.bytes;
    const { context, page, errors } = await newPage(localState());
    await page.setInputFiles('#settingsImportFile', {
      name: 'preview-encrypted.ohb', mimeType: 'application/octet-stream', buffer: Buffer.from(built.bytes),
    });
    await page.waitForSelector('#backupPasswordSheet.active', { timeout: 15000 });
    await page.fill('#backupPasswordInput', 'wrong backup password');
    await page.click('#backupPasswordSubmit');
    await page.waitForFunction(() => /did not unlock|Incorrect password|damaged/i.test(document.getElementById('backupPasswordError')?.innerText || ''), null, { timeout: 15000 });
    ok(await page.locator('#backupPasswordSheet.active').count() === 1, 'wrong password keeps the password sheet open safely');
    ok(await page.locator('#importSheet.active').count() === 0, 'wrong password never opens a restore preview');
    await page.fill('#backupPasswordInput', BACKUP_PASSWORD);
    await page.click('#backupPasswordSubmit');
    await page.waitForSelector('#importSheet.active', { timeout: 30000 });
    const preview = await page.locator('#importSheet').innerText();
    ok(/Encrypted — password required/.test(preview) && /Encrypted OHB v2/.test(preview), 'restore preview states encryption and format');
    ok(/created 2026-12-21T08:42:00\.000Z/.test(preview) && /from openHybrid 0\.26\.0/.test(preview), 'restore preview states creation time and app version');
    ok(/Workouts: 1/.test(preview) && /Programmes: 2/.test(preview) && /Custom exercises: 0/.test(preview) && /Activities: 0/.test(preview),
      'restore preview states record counts');
    ok(/Health data: 2 weigh-ins/.test(preview), 'restore preview states health-data coverage');
    ok(/Sensor streams: No saved sensor streams · GPS routes: No saved GPS routes/.test(preview), 'restore preview states stream and GPS coverage');
    ok(/Restore size: .*backup file/.test(preview) && /Date range:/.test(preview) && /Compatibility: Compatible with this version/.test(preview),
      'restore preview states size, range and compatibility');
    ok(/Conflicts: This device already has 1 workout/.test(preview), 'restore preview states local conflicts');
    ok(/Choose categories to merge/.test(preview), 'restore preview offers safe selected-category merge');
    ok(/Replace everything/.test(preview) && /Merge/.test(preview), 'restore preview offers merge and replacement choices');
    await page.click('#importSheetCancel');
    await page.waitForFunction(() => !document.getElementById('importSheet')?.classList.contains('active'));
    const stored = await readStored(page);
    ok(stored.settings.name === 'Synthetic Athlete', 'cancelling the encrypted restore preview leaves local data untouched');
    ok(errors.length === 0, 'no page errors during encrypted restore preview', errors.join('; ') || 'none');
    await context.close();
  }

  // Selected-category merge adds only the chosen coherent domain.
  {
    const { context, page } = await newPage(localState());
    await page.setInputFiles('#settingsImportFile', {
      name: 'category-merge.ohb', mimeType: 'application/octet-stream', buffer: Buffer.from(encryptedPreviewBytes),
    });
    await page.waitForSelector('#backupPasswordSheet.active', { timeout: 15000 });
    await page.fill('#backupPasswordInput', BACKUP_PASSWORD);
    await page.click('#backupPasswordSubmit');
    await page.waitForSelector('#importSheet.active', { timeout: 30000 });
    await page.click('#importCategories summary');
    for (const id of ['history', 'plans', 'setup', 'preferences']) {
      await page.uncheck(`input[data-imp-category="${id}"]`);
    }
    const primaryLabel = await page.locator('#importSheetPrimary').innerText();
    ok(/Merge 1 selected categor/i.test(primaryLabel), 'selected-category merge labels the exact subset', primaryLabel);
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 30000 });
    const stored = await readStored(page);
    ok(stored.bodyWeightLog?.some((entry) => entry.date === '2026-12-15' && entry.weight === 78.5),
      'selected body & recovery category merges the new weigh-in');
    ok((stored.customPrograms || []).length === 0, 'unselected plans/routines are left untouched');
    ok(stored.settings.name === 'Synthetic Athlete' && stored.settings.theme === 'dark',
      'unselected preferences are left untouched');
    const outcome = await page.locator('#importSheet').innerText();
    ok(/Merge only: body & recovery/i.test(outcome), 'restore outcome records the selected-category scope');
    await context.close();
  }

  // Compact encrypted preview states omitted GPS/routes explicitly.
  {
    const { context, page } = await newPage();
    await page.setInputFiles('#settingsImportFile', {
      name: 'compact.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: Buffer.from(compactEncryptedBytes),
    });
    await page.waitForSelector('#backupPasswordSheet.active', { timeout: 15000 });
    await page.fill('#backupPasswordInput', BACKUP_PASSWORD);
    await page.click('#backupPasswordSubmit');
    await page.waitForSelector('#importSheet.active', { timeout: 30000 });
    const preview = await page.locator('#importSheet').innerText();
    ok(/Compact backup archive/.test(preview) && /Routes and streams already on this device are kept on Replace/i.test(preview),
      'compact restore preview explains preserved local routes and streams');
    ok(/Sensor streams: Sensor streams are not included in a compact backup/.test(preview) && /GPS routes: GPS routes are not included in a compact backup/.test(preview),
      'compact restore preview states omitted physiological datasets');
    await page.click('#importSheetCancel');
    await context.close();
  }

  // Corrupt encrypted file fails safely with no preview and no state change.
  {
    const corrupted = new Uint8Array(compactEncryptedBytes.slice(0, 80));
    const { context, page } = await newPage();
    await page.setInputFiles('#settingsImportFile', {
      name: 'truncated.ohb', mimeType: 'application/octet-stream', buffer: Buffer.from(corrupted),
    });
    await page.waitForSelector('#backupPasswordSheet.active', { timeout: 15000 });
    await page.fill('#backupPasswordInput', BACKUP_PASSWORD);
    await page.click('#backupPasswordSubmit');
    await page.waitForFunction(() => /truncated|incomplete|damaged|invalid|could not|missing|not valid/i.test(document.getElementById('backupPasswordError')?.innerText || ''), null, { timeout: 15000 });
    ok(await page.locator('#importSheet.active').count() === 0, 'corrupt encrypted file never opens a restore preview');
    await page.click('#backupPasswordCancel');
    ok((await readStored(page)).settings.name === 'Synthetic Athlete', 'corrupt encrypted file leaves local data untouched');
    await context.close();
  }

  // ── 4. Remote WebDAV setup, encrypted upload, history restore/delete ─────
  {
    const remoteImport = localState({ name: 'Remote Preview Athlete' });
    const remoteFixture = await buildEncryptedBackupBytes(remoteImport, BACKUP_PASSWORD, {
      routes: [], streams: [], backupKind: 'comprehensive', now: '2026-12-20T08:42:00.000Z',
      appVersion: '0.26.0',
    });
    const remoteBase64 = Buffer.from(remoteFixture.bytes).toString('base64');
    const { context, page, errors } = await newPage(localState(), { remote: { status: {}, downloadBase64: remoteBase64 } });
    ok(/Set up encrypted remote backup/.test(await page.locator('#settingsRemoteBackupStatus').innerText()), 'first-time remote setup state is clear and non-alarming');
    await page.click('#settingsRemoteBackupConnectBtn');
    await page.waitForSelector('#remoteBackupSetupSheet.active');
    await assertActiveSheetFits(page, '#remoteBackupSetupSheet', 'Remote setup');
    const setupText = await page.locator('#remoteBackupSetupSheet').innerText();
    ok(/HTTPS only/.test(setupText) && /dedicated app password/i.test(setupText) && /cannot recover/i.test(setupText),
      'remote setup explains HTTPS, app passwords and password recovery limits');
    await page.fill('#remoteUrl', 'http://insecure.example/dav/');
    await page.fill('#remoteUsername', 'alice');
    await page.fill('#remotePassword', WEBDAV_PASSWORD);
    await page.fill('#remoteFolder', 'openHybrid');
    await page.click('#remoteTestBtn');
    ok(/HTTPS/.test(await page.locator('#remoteFormError').innerText()), 'remote test refuses an HTTP address');
    await page.fill('#remoteUrl', 'https://cloud.example.com/remote.php/dav/files/alice/');
    await page.click('#remoteTestBtn');
    await page.waitForFunction(() => /Connected/.test(document.getElementById('remoteTestResult')?.innerText || ''), null, { timeout: 15000 });
    ok(true, 'Test connection reports success through the native bridge');
    await page.fill('#remoteBackupPassword', 'short');
    await page.fill('#remoteBackupPasswordConfirm', 'short');
    await page.click('#remoteSaveBtn');
    ok(/at least 8 characters/i.test(await page.locator('#remoteFormError').innerText()), 'remote setup refuses a weak backup password');
    await page.fill('#remoteBackupPassword', BACKUP_PASSWORD);
    await page.fill('#remoteBackupPasswordConfirm', BACKUP_PASSWORD);
    await page.selectOption('#remoteSchedule', 'daily');
    await page.fill('#remoteRetainDaily', '5');
    await page.click('#remoteSaveBtn');
    await page.waitForFunction(() => !document.getElementById('remoteBackupSetupSheet')?.classList.contains('active'), null, { timeout: 15000 });
    const configuredPayload = await page.evaluate(() => window.__remoteTest.configuredPayload);
    ok(configuredPayload?.hasPassword === true && configuredPayload?.hasBackupPassword === true && configuredPayload.schedule === 'daily' && configuredPayload.retention.daily === 5,
      'remote setup sends credentials/schedule/retention to the native bridge once');
    await page.waitForFunction(() => /Connected — no backup uploaded yet/.test(document.getElementById('settingsRemoteBackupLabel')?.innerText || ''), null, { timeout: 15000 });
    ok(await page.locator('#settingsRemoteBackupNowRow').isVisible(), 'configured remote backup shows Back up now');
    ok(!(await readStorageText(page)).includes(WEBDAV_PASSWORD) && !(await readStorageText(page)).includes(BACKUP_PASSWORD),
      'remote credentials and backup password are never in DOM storage or visible text');

    await page.click('#settingsRemoteBackupNowBtn');
    await page.waitForFunction(() => /Encrypted backup uploaded/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 30000 });
    const stagedChunks = await page.evaluate(() => window.__remoteTest.stagedChunks);
    const stagedBytes = Buffer.concat(stagedChunks.map((chunk) => Buffer.from(chunk, 'base64')));
    ok(stagedBytes.length > 100, 'remote backup stages a non-empty encrypted archive', `${stagedBytes.length} bytes`);
    const openedRemote = await openEncryptedBackupArchive(new Uint8Array(stagedBytes), BACKUP_PASSWORD, { limits: FAST });
    ok((await openedRemote.archive.readState()).settings.name === 'Synthetic Athlete', 'staged remote archive decrypts to the real synthetic state');
    ok(!stagedBytes.toString('latin1').includes(WEBDAV_PASSWORD) && !stagedBytes.toString('latin1').includes(BACKUP_PASSWORD),
      'staged remote archive never contains remote credentials or password');
    ok(!(await readStorageText(page)).includes(WEBDAV_PASSWORD) && !(await readStorageText(page)).includes(BACKUP_PASSWORD),
      'credentials remain absent after remote upload');
    await page.waitForFunction(() => /Your training data was backed up today at/.test(document.getElementById('settingsRemoteBackupLabel')?.innerText || ''), null, { timeout: 15000 });
    ok(true, 'connected status answers when the training data was backed up');

    // Restore from remote history -> same password/preview path -> cancel.
    const remoteName = 'openhybrid-auto-2026-12-20T084200Z.ohb';
    await page.evaluate((name) => {
      window.__remoteTest.backups = [{
        name, kind: 'auto', managed: true, protected: false, size: window.__remoteTest.download.length,
        lastModified: 'Sun, 20 Dec 2026 08:42:00 GMT',
      }];
    }, remoteName);
    await page.click('#settingsRemoteBackupHistoryBtn');
    await page.waitForSelector('#remoteBackupsSheet.active');
    await page.waitForSelector(`[data-bkp-restore="${remoteName}"]`, { timeout: 15000 });
    await assertActiveSheetFits(page, '#remoteBackupsSheet', 'Remote backups');
    await page.click(`[data-bkp-restore="${remoteName}"]`);
    await page.waitForSelector('#backupPasswordSheet.active', { timeout: 20000 });
    await page.fill('#backupPasswordInput', BACKUP_PASSWORD);
    await page.click('#backupPasswordSubmit');
    await page.waitForSelector('#importSheet.active', { timeout: 30000 });
    const remotePreview = await page.locator('#importSheet').innerText();
    ok(/Remote Preview Athlete/.test(remotePreview) || /Workouts: 1/.test(remotePreview), 'remote restore reaches the validated preview');
    ok(/Encrypted — password required/.test(remotePreview), 'remote restore preview states encryption');
    await page.click('#importSheetCancel');
    await page.waitForFunction(() => !document.getElementById('importSheet')?.classList.contains('active'));

    // Delete a remote backup with explicit confirmation.
    await page.click('#settingsRemoteBackupHistoryBtn');
    await page.waitForSelector('#remoteBackupsSheet.active');
    await page.waitForSelector(`[data-bkp-delete="${remoteName}"]`, { timeout: 15000 });
    await page.click(`[data-bkp-delete="${remoteName}"]`);
    await page.waitForSelector('.cmodal [data-cm="ok"]', { timeout: 10000 });
    await page.click('.cmodal [data-cm="ok"]');
    await page.waitForFunction(() => document.querySelectorAll('#remoteBackupsList [data-backup-name]').length === 0, null, { timeout: 15000 });
    const deleted = await page.evaluate(() => window.__remoteTest.deleted);
    ok(deleted.includes(remoteName), 'user-confirmed remote delete removes only the chosen backup');
    await page.click('#remoteHistoryClose');
    await page.waitForFunction(() => !document.getElementById('remoteBackupsSheet')?.classList.contains('active'));
    ok(errors.length === 0, 'no page errors during remote backup flows', errors.join('; ') || 'none');
    await context.close();
  }

  // ── 5. Remote failure status copy and narrow layouts ─────────────────────
  for (const failure of [
    { lastError: 'Nextcloud rejected the username or app password.', lastErrorCode: 'auth-failed', expected: /Nextcloud rejected the app password/ },
    { lastError: 'The Nextcloud server is out of storage space.', lastErrorCode: 'storage-full', expected: /Nextcloud storage is full/ },
    { lastErrorCode: 'unreachable', expected: /Backup server unreachable/ },
    { pendingUpload: true, pendingName: 'openhybrid-auto-2026-12-21T084200Z.ohb', schedule: 'weekly', expected: /Encrypted backup waiting to upload/ },
  ]) {
    const { context, page } = await newPage(localState(), {
      width: 360,
      remote: { status: { configured: true, url: 'https://cloud.example.com/remote.php/dav/files/alice/', host: 'cloud.example.com', username: 'alice', folder: 'openHybrid', hasBackupPassword: true, ...failure } },
    });
    await page.waitForFunction((source) => new RegExp(source).test(document.getElementById('settingsRemoteBackupLabel')?.innerText || ''), failure.expected.source, { timeout: 15000 });
    const model = await page.locator('#settingsRemoteBackupStatus').innerText();
    ok(failure.expected.test(model), `remote failure state renders honestly: ${failure.expected.source}`);
    if (failure.lastErrorCode === 'unreachable') ok(/local training is safe/i.test(model), 'unreachable state reassures without blocking local use');
    if (failure.pendingUpload) ok(await page.locator('#settingsRemoteBackupRetryRow').isVisible(), 'pending upload exposes a Retry upload action');
    await assertNoOverflow(page, `Remote failure ${failure.expected.source} 360`);
    await context.close();
  }

  // 6. Track credential text after reload (no plaintext in browser storage).
  {
    const { context, page } = await newPage(localState(), { remote: { status: {} } });
    await page.click('#settingsRemoteBackupConnectBtn');
    await page.waitForSelector('#remoteBackupSetupSheet.active');
    await page.fill('#remoteUrl', 'https://cloud.example.com/remote.php/dav/files/alice/');
    await page.fill('#remoteUsername', 'alice');
    await page.fill('#remotePassword', WEBDAV_PASSWORD);
    await page.fill('#remoteFolder', 'openHybrid');
    await page.fill('#remoteBackupPassword', BACKUP_PASSWORD);
    await page.fill('#remoteBackupPasswordConfirm', BACKUP_PASSWORD);
    await page.click('#remoteSaveBtn');
    await page.waitForFunction(() => !document.getElementById('remoteBackupSetupSheet')?.classList.contains('active'), null, { timeout: 15000 });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-action="open-encrypted-export-sheet"]');
    const storage = await readStorageText(page);
    ok(!storage.includes(WEBDAV_PASSWORD) && !storage.includes(BACKUP_PASSWORD), 'reload keeps browser storage free of remote credentials');
    await context.close();
  }
} finally {
  closing = true;
  if (browser) await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
  await rm(scratch, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\nbackup-resilience-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nbackup-resilience-browser-check: PASS — encrypted backup/restore, WebDAV setup/upload/history, diagnostics and responsive matrices.');
