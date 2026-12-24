// =============================================================================
// BACKUP IMPORT BROWSER CHECK (Section 0)
//
// Drives the REAL file input and the REAL sheet, because the defects this
// section fixes were invisible to unit tests:
//   • `accept` must offer the MIME labels OEM pickers report for a JSON backup
//   • a valid backup previews its contents before anything is written
//   • Merge adds without replacing, and re-importing the same file is a no-op
//   • Replace demands the typed word, then adopts the file
//   • the pre-import snapshot is downloadable, and the error log is offered only
//     when something was actually dropped
//   • corrupt JSON is refused with a readable message and no sheet
//   • the sheet fits 320/390 in light and dark with 44px controls
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { wrapExport } from '../js/state/route-portability.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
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
const SAMPLE = path.join(ROOT, 'tests/fixtures/openhybrid-sample-backup.json');
const sampleSchema = JSON.parse(await readFile(SAMPLE, 'utf8')).schemaVersion;

const done = (w, r = 5) => ({ c: true, w: String(w), r: String(r) });

/** The device's own data: a squared-away athlete with one logged week. */
const localState = (theme = 'dark') => ({
  schemaVersion: 18, unitBasis: 'kg', currentWeek: '1', activeProgramId: 'hybrid_engine',
  activeActivationId: 'act_local', weekStartedAt: null,
  settings: { sex: 'male', name: 'Local Athlete', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true },
  weeks: {
    '1': {
      activationId: 'act_local',
      dates: { mon: '2026-11-16' },
      lifts: { mon: { 'Back Squat': [done(90), done(90)] } },
      notes: { mon: 'Local only note' },
      sessionStatus: { mon: 'finished' },
    },
  },
  bodyWeightLog: [{ date: '2026-11-16', weight: 79 }],
  bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
  customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
  weekSchedule: {}, prGoals: {}, programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  fastingSession: { active: false, startTime: null, goal: 16, history: [] },
});

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => { if (condition) console.log(`  ok · ${label}`); else { failures.push(label); console.error(`FAIL: ${label}`); } };

async function newPage(state, { width = 390, theme = 'dark', mirror = null, bridges = {} } = {}) {
  const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, colorScheme: theme, timezoneId: 'Australia/Sydney', acceptDownloads: true });
  await context.addInitScript(([key, value]) => {
    if (sessionStorage.getItem('importCheckSeeded')) return;
    localStorage.setItem(key, value);
    sessionStorage.setItem('importCheckSeeded', '1');
  }, [STORAGE_KEY, JSON.stringify(state)]);
  if (bridges.exportStatus) {
    await context.addInitScript((status) => {
      const reply = (callbackId, payload) => queueMicrotask(() => {
        window.__fileExportCB?.[callbackId]?.(JSON.stringify(payload));
      });
      window.HybridFileExportBridge = {
        saveTextFile(filename, content, mime, callbackId) {
          void content; void mime;
          const payload = status === 'saved'
            ? { status: 'saved', filename }
            : status === 'cancelled'
              ? { status: 'cancelled' }
              : { status: 'error', message: 'The file could not be written.' };
          reply(callbackId, payload);
        },
        saveFileChunkedBegin(filename, mime, callbackId) {
          void mime;
          if (status === 'cancelled') reply(callbackId, { status: 'cancelled' });
          else if (status === 'error') reply(callbackId, { status: 'error', message: 'The file could not be written.' });
          else reply(callbackId, { status: 'ready', transferId: 'export_mock', filename });
        },
        writeFileChunk(transferId, base64, callbackId) {
          void transferId; void base64;
          if (status === 'saved') reply(callbackId, { status: 'written' });
          else reply(callbackId, { status: 'error', message: 'The file could not be written.' });
        },
        finishFileChunked(transferId, callbackId) {
          void transferId;
          const payload = status === 'saved'
            ? { status: 'saved', filename: 'openhybrid-backup.ohb' }
            : status === 'cancelled'
              ? { status: 'cancelled' }
              : { status: 'error', message: 'The file could not be written.' };
          reply(callbackId, payload);
        },
      };
    }, bridges.exportStatus);
  }
  if (bridges.forceDownload) {
    await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
  }
  if (bridges.autoBackup) {
    await context.addInitScript((config) => {
      const reply = (id, payload) => queueMicrotask(() => {
        window.__autoBackupCB?.[id]?.(JSON.stringify(payload));
      });
      window.HybridAutoBackupBridge = {
        getStatus(id) {
          if (config.error) {
            reply(id, { status: 'error', message: config.message || 'Automatic backup timed out.' });
            return;
          }
          reply(id, {
            status: 'ready', available: true, configured: config.configured === true,
            folderName: 'Test folder', lastBackupAt: config.lastBackupAt || null,
            lastError: config.lastError || null,
          });
        },
        chooseFolder(id) {
          if (config.denied) reply(id, { status: 'error', message: 'Could not open the folder picker.' });
          else reply(id, { status: 'cancelled' });
        },
        writeAutomaticBackup(_content, dayKey, _weekKey, _reason, id) {
          reply(id, { status: 'saved', configured: true, lastBackupDay: dayKey, lastBackupAt: new Date().toISOString() });
        },
        disable(id) { reply(id, { status: 'disabled', configured: false }); },
      };
    }, bridges.autoBackup);
  }
  if (mirror) {
    await context.addInitScript((mode) => {
      const reply = (id, payload) => queueMicrotask(() => {
        window.__openhybridStateMirrorCB?.[id]?.(JSON.stringify(payload));
      });
      window.HybridStateMirrorBridge = {
        read(id) { reply(id, { status: 'empty' }); },
        write(json, id) { void json; reply(id, mode === 'error' ? { status: 'error', message: 'disk full' } : { status: 'saved' }); },
        clear(id) { reply(id, { status: 'cleared' }); },
        status(id) { reply(id, { status: 'ok' }); },
      };
    }, mirror);
  }
  await context.addInitScript(pinClock, Date.parse('2026-11-30T09:00:00+11:00'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
  await page.waitForSelector('[data-action="import-data"]');
  return { context, page, errors };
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

/** Confirm a restore and wait for the app's scheduled document reload. */
async function confirmRestoreAndReload(page) {
  await page.evaluate(() => { window.__openHybridRestoreReloadPending = true; });
  await page.click('[data-cm="ok"]');
  // Same-document route updates do not clear this marker; only the reload does.
  await page.waitForFunction(() => !window.__openHybridRestoreReloadPending, null, { timeout: 20000 });
  await page.waitForLoadState('load').catch(() => {});
}

const localPhotoMetadata = () => [
  { id: 'photo:2026-11-10', date: '2026-11-10', note: 'Local chest', width: 400, height: 300, bytes: 40, updatedAt: 111 },
  { id: 'photo:2026-11-17', date: '2026-11-17', note: 'Local waist', width: 400, height: 300, bytes: 41, updatedAt: 222 },
];
const photoMetadataKey = (photos) => JSON.stringify(
  [...(Array.isArray(photos) ? photos : [])].sort((a, b) => String(a?.id).localeCompare(String(b?.id))),
);
const v0LocalState = (theme = 'dark') => ({
  ...localState(theme),
  settings: { sex: 'male', ...localState(theme).settings, name: 'Local V0 Athlete' },
  progressPhotos: localPhotoMetadata(),
});
const v0ImportedState = () => ({
  ...localState('dark'),
  settings: { sex: 'male', ...localState('dark').settings, name: 'Imported V0 Athlete' },
  activeActivationId: 'act_imported',
  weeks: {
    '1': {
      activationId: 'act_imported',
      dates: { mon: '2026-11-16' },
      lifts: { mon: { 'Back Squat': [done(100), done(100)] } },
      sessionStatus: { mon: 'finished' },
    },
  },
  progressPhotos: [
    { id: 'photo:2026-11-10', date: '2026-11-10', note: 'Foreign same date', width: 100, height: 100, bytes: 10, updatedAt: 999 },
    { id: 'photo:2026-11-03', date: '2026-11-03', note: 'Foreign other date', width: 100, height: 100, bytes: 10, updatedAt: 999 },
  ],
});
const v0Backup = (overrides = {}) => {
  const routeRecords = overrides.routeRecords || [
    { id: 'route:run_a', sessionId: 'run_a', activationId: 'act_imported', week: '1', day: 'mon', startTs: 100, coordinates: [[10, 10], [11, 11]] },
    { id: 'route:run_b', sessionId: 'run_b', activationId: 'act_imported', week: '1', day: 'mon', startTs: 200, coordinates: [[12, 12], [13, 13]] },
  ];
  const routes = overrides.routes || {};
  const recordCount = routeRecords.length;
  const mapCount = Object.keys(routes).length;
  const source = recordCount > 0 || mapCount === 0 ? 'records' : 'routes';
  return {
    format: 'openhybrid-export',
    version: 4,
    schemaVersion: 18,
    state: overrides.state || v0ImportedState(),
    routeRecords,
    routes,
    routeCoverage: { complete: true, source, count: source === 'records' ? recordCount : mapCount },
    ...overrides,
  };
};
const withoutCoverage = (backup) => {
  const copy = { ...backup };
  delete copy.routeCoverage;
  return copy;
};
const v0LocalRoutes = () => [
  { week: '1', day: 'mon', coordinates: [[1, 1], [2, 2]], activationId: 'act_local', sessionId: 'run_local', startTs: 10 },
];

async function seedLocalMedia(page, { photos = [], routes = [] } = {}) {
  return page.evaluate(async ({ photos, routes }) => {
    const { putPhotoBlob, saveMapToDB } = await import('/js/db.js');
    const stored = {};
    for (const photo of photos) {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = photo.color || '#0f766e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      await putPhotoBlob(photo.id, blob);
      stored[photo.id] = Array.from(new Uint8Array(await blob.arrayBuffer()));
    }
    for (const route of routes) {
      await saveMapToDB(route.week, route.day, route.coordinates, {
        activationId: route.activationId, sessionId: route.sessionId, startTs: route.startTs,
      });
    }
    return stored;
  }, { photos, routes });
}

async function readLocalMedia(page, photoIds) {
  return page.evaluate(async ({ photoIds }) => {
    const { getPhotoBlob, getAllRouteRecords } = await import('/js/db.js');
    const photos = {};
    for (const id of photoIds) {
      const blob = await getPhotoBlob(id);
      photos[id] = blob ? Array.from(new Uint8Array(await blob.arrayBuffer())) : null;
    }
    const records = (await getAllRouteRecords()).map((record) => ({
      id: record.id, sessionId: record.sessionId, week: record.week, day: record.day,
      coordinates: record.coordinates,
    }));
    return { photos, records };
  }, { photoIds });
}

async function openReplaceSheet(page, backup) {
  await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
  await page.waitForSelector('[data-action="import-data"]');
  await page.setInputFiles('#settingsImportFile', {
    name: 'v0-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.waitForSelector('#importSheet.active', { timeout: 10000 });
  await page.click('[data-imp-mode="replace"]');
  await page.fill('#importConfirmInput', 'REPLACE');
}

try {
  // ── 0. Data page names the right files, adapter and activity ─────────────
  {
    const { context, page } = await newPage(localState(), { bridges: { exportStatus: 'saved' } });
    const text = await page.locator('body').innerText();
    ok(/Create backup/.test(text), 'Data leads with Create backup');
    ok(text.indexOf('Create backup') < text.indexOf('Automatic backup'), 'manual backup appears before automatic backup');
    ok(/Last export activity/.test(text), 'the timestamp is named as export activity');
    ok(!/Last export activity\s+Last export activity/i.test(text), 'the Last export activity row does not repeat its own label');
    ok(/No export recorded yet/.test(text), 'no history is stated honestly');
    ok(/Save method/.test(text) && /Android file picker · confirms the save/.test(text),
      'the save method states what the adapter can confirm');
    ok(/Backup archives do not include progress photo images/.test(text), 'backup archives exclude photo images');
    ok(/separate photo ZIP/.test(text), 'the separate photo ZIP is named');
    ok(/App state text/.test(text) && /routes and photos are separate/.test(text),
      'storage copy does not imply a combined size');
    ok(/Delete every workout, run, route, measurement, setting and progress photo/.test(text),
      'Reset copy names the stored domains');
    ok(/Available in the Android app/.test(text)
      && !/Choose folder/.test(text)
      && !/Back up now/.test(text)
      && !/Turn off automatic backup/.test(text),
      'browser status hides inapplicable folder actions');
    await context.close();
  }

  // ── 0b. Native save, browser download, cancel and failure outcomes ───────
  {
    const { context, page } = await newPage(localState(), { bridges: { exportStatus: 'saved' } });
    await page.click('.s-row[data-action="export-data"]');
    await page.waitForFunction(() => /android confirmed/i.test(document.getElementById('sysToast')?.innerText || ''));
    const stored = await readStored(page);
    ok(Boolean(stored.lastBackupAt), 'a confirmed Android save records export activity');
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.s-row[data-action="export-data"]');
    const reloadedText = await page.locator('body').innerText();
    ok(/Last export activity\s+today/i.test(reloadedText) && !/Last export activity\s+Last export activity/i.test(reloadedText),
      'the recorded activity is shown on Data after reload without repeating the row label');
    await context.close();
  }
  {
    const { context, page } = await newPage(localState(), { bridges: { forceDownload: true } });
    ok(/Browser download · only confirms it started/i.test(await page.locator('body').innerText()),
      'the download fallback is labelled as start-only');
    await page.click('.s-row[data-action="export-data"]');
    await page.waitForFunction(() => /Download started — check your Downloads folder/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(Boolean((await readStored(page)).lastBackupAt), 'a started browser download records export activity');
    await context.close();
  }
  {
    const { context, page } = await newPage(localState(), { bridges: { exportStatus: 'cancelled' } });
    const before = (await readStored(page)).lastBackupAt || null;
    await page.click('.s-row[data-action="export-data"]');
    await page.waitForFunction(() => /Export cancelled/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(((await readStored(page)).lastBackupAt || null) === before, 'a cancelled export leaves the timestamp untouched');
    await context.close();
  }
  {
    const { context, page } = await newPage(localState(), { bridges: { exportStatus: 'error' } });
    const before = (await readStored(page)).lastBackupAt || null;
    await page.click('.s-row[data-action="export-data"]');
    await page.waitForFunction(() => /could not be written/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(((await readStored(page)).lastBackupAt || null) === before, 'a failed export leaves the timestamp untouched');
    await context.close();
  }

  // ── 0c. Automatic folder status and denied-folder outcome ────────────────
  {
    const { context, page } = await newPage(localState(), { bridges: { autoBackup: { configured: true, lastBackupAt: '2026-11-29T09:00:00Z' } } });
    await page.waitForFunction(() => /Automatic backup on/i.test(document.getElementById('settingsAutoBackupLabel')?.innerText || ''));
    const status = await page.locator('#settingsAutoBackupStatus').innerText();
    ok(/Test folder · Last saved yesterday/i.test(status), 'folder status shows the last successful write');
    await context.close();
  }
  {
    const { context, page } = await newPage(localState(), { bridges: { autoBackup: { configured: false, denied: true } } });
    await page.waitForFunction(() => /Automatic backup not configured/i.test(document.getElementById('settingsAutoBackupLabel')?.innerText || ''));
    await page.click('[data-action="auto-backup-folder"]');
    await page.waitForFunction(() => /Could not open the folder picker/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(true, 'a denied automatic-backup folder reports its own outcome');
    await context.close();
  }
  {
    const { context, page } = await newPage(localState(), {
      bridges: { autoBackup: { error: true, message: 'Automatic backup timed out.' } },
    });
    await page.waitForFunction(() => /Couldn.t check automatic backup/i.test(document.getElementById('settingsAutoBackupLabel')?.innerText || ''));
    const status = await page.locator('#settingsAutoBackupStatus').innerText();
    ok(/timed out/i.test(status) && /not changed/i.test(status),
      'a failed status request preserves its error and does not imply a lost folder');
    ok(!/not configured/i.test(status), 'a failed status request is not reported as unconfigured');
    ok(await page.locator('#settingsAutoBackupFolderRow').isHidden(),
      'a failed status request does not invite a new folder selection');
    await context.close();
  }

  // ── 0d. Data page reflow at 320/390 with 200% text ───────────────────────
  for (const width of [320, 390]) {
    const { context, page } = await newPage(localState(), { width });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(overflow <= 1, `Data page has no horizontal overflow at ${width}px/200% (${overflow}px)`);
    await context.close();
  }

  // ── 1. Merge, then idempotency ────────────────────────────────────────────
  {
    const { context, page, errors } = await newPage(localState());
    const accept = await page.getAttribute('#settingsImportFile', 'accept');
    ok(/application\/octet-stream/.test(accept) && /text\/plain/.test(accept) && /application\/json/.test(accept),
      'the backup picker offers every MIME label a provider may report');

    await page.setInputFiles('#settingsImportFile', SAMPLE);
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    const preview = await page.locator('#importSheetBody').innerText();
    ok(/logged days/.test(preview), 'the preview states the logged days');
    ok(new RegExp(`schema v${sampleSchema}\\b`).test(preview), 'the preview states the file’s schema version');
    ok(/openhybrid-sample-backup\.json/.test(preview), 'the preview names the file');
    ok(await page.locator('[data-imp-mode="merge"][aria-pressed="true"]').count() === 1, 'Merge is the default choice');
    ok(await page.locator('#importConfirmInput').count() === 0, 'Merge asks for no confirmation word');

    const before = await readStored(page);
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/imported|Nothing changed/i.test(outcome), 'the outcome states what happened');
    ok(await page.locator('#importSheet .imp__warn').count() === 0, 'a clean file reports no failures');
    ok(await page.locator('#importSnapshotBtn').count() === 1, 'the pre-import snapshot is downloadable');
    ok(await page.locator('#importErrorLogBtn').count() === 0, 'no error log is offered when nothing failed');

    const after = await readStored(page);
    ok(after.settings.name === before.settings.name, 'Merge keeps the device’s own name');
    ok(after.weeks['1'].lifts.mon['Back Squat'][0].w === '90', 'Merge keeps the device’s logged sets');
    // The file came from a DIFFERENT program run, so its weeks become history
    // instead of appearing in the workout the athlete is on now.
    ok(!!after.weeks['arch:merge:act_sample:2'], 'Merge keeps the file’s second week as history');
    ok(!after.weeks['2'], 'a foreign run never takes the active numeric slot');
    ok(/kept as history/i.test(outcome), 'the outcome explains why the weeks are history');
    ok(after.bodyWeightLog.length === 3, 'Merge adds the file’s missing weigh-in dates');

    // Rejecting the sheet leaves everything alone.
    await page.click('#importReloadBtn');
    await page.waitForLoadState('load');
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });

    // Same file again: a no-op, and it says so.
    await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
    await page.waitForSelector('[data-action="import-data"]');
    await page.setInputFiles('#settingsImportFile', SAMPLE);
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const second = await page.locator('#importSheet').innerText();
    ok(/Nothing changed/i.test(second), 're-importing the same file adds nothing and says so');
    ok(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 2. A legacy-shaped file is REPAIRED and reported, not refused ────────
  {
    const { context, page } = await newPage(localState());
    const legacy = {
      schemaVersion: 12,
      currentWeek: '1',
      activeProgramId: 'hybrid_engine',
      activeActivationId: 'act_legacy',
      settings: { sex: 'male', name: 'Legacy Athlete', weightUnit: 'kg', onboardingComplete: true },
      weeks: {
        // A week slot the active program does not scaffold, so this asserts the
        // imported records themselves rather than the app's own empty rows.
        '9': {
          dates: { mon: '2026-10-05' },
          // A lift written by an older writer as a string, not a list of sets.
          lifts: { mon: { 'Bench Press': '80x5', 'Zercher Carry': [done(60)] } },
          notes: 'a note, not a day map',
          runSessions: { mon: 'one run, not a list' },
        },
      },
      // A weigh-in with no date cannot be placed on the chart.
      bodyWeightLog: [{ weight: 80 }, { date: '2026-10-05', weight: 79.5 }],
      bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
      customPrograms: 'not a list', routines: {}, libraryFolders: {},
    };
    await page.setInputFiles('#settingsImportFile', {
      name: 'legacy-openhybrid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    ok(await page.locator('#importSheetBody').innerText().then((text) => /1 logged day/.test(text)),
      'a legacy file previews the records it can read');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/could not be read/.test(outcome) && !/0 could not be read/.test(outcome),
      'the repaired records are counted as failures, in words');
    ok(await page.locator('#importErrorLogBtn').count() === 1, 'a repair offers the downloadable error log');
    const stored = await readStored(page);
    const repaired = stored.weeks['9'];
    ok(repaired?.lifts?.mon?.['Zercher Carry']?.[0]?.w === '60', 'the readable set survived the repair');
    ok(!('Bench Press' in (repaired?.lifts?.mon || {})), 'the unreadable lift was dropped');
    ok(stored.bodyWeightLog.every((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date)),
      'an undated weigh-in never reaches the log');
    await context.close();
  }

  // ── 3. Route repairs are reported; future envelope formats are refused ───
  {
    const { context, page } = await newPage(localState());
    const backup = {
      format: 'openhybrid-export',
      version: 4,
      schemaVersion: 18,
      state: localState(),
      routeRecords: [
        { id: 'route:bad', sessionId: 'wrong', week: '1', day: 'mon', coordinates: [[1, 2], [3, 4]] },
      ],
      routes: { 'invalid key': [[1, 2], [3, 4]] },
    };
    await page.setInputFiles('#settingsImportFile', {
      name: 'routes-needing-repair.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    ok(/2 records need repair/.test(await page.locator('#importSheetBody').innerText()), 'the preview warns about route repairs before applying the file');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/2 records could not be read or needed repair/.test(outcome), 'route repair failures are described in the import result');
    ok(/needed repair/.test(outcome), 'the outcome explains that a record needed repair');
    ok(await page.locator('#importErrorLogBtn').count() === 1, 'route repairs offer the error log');
    ok((await readStored(page)).settings.name === 'Local Athlete', 'route repair leaves current settings intact in Merge mode');
    await context.close();
  }
  {
    const { context, page } = await newPage(localState());
    const future = {
      format: 'openhybrid-export', version: 99, schemaVersion: 18,
      state: localState(), routeRecords: [], routes: {},
    };
    await page.setInputFiles('#settingsImportFile', {
      name: 'future-format.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(future)),
    });
    await page.waitForFunction(() => /newer export format/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(await page.locator('#importSheet.active').count() === 0, 'an unknown newer envelope opens no import sheet');
    ok((await readStored(page)).settings.name === 'Local Athlete', 'refusing a newer envelope preserves stored data');
    await context.close();
  }

  // ── 4. Cancel writes nothing ─────────────────────────────────────────────
  {
    const { context, page } = await newPage(localState());
    const before = JSON.stringify(await readStored(page));
    await page.setInputFiles('#settingsImportFile', SAMPLE);
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.click('#importSheetCancel');
    await page.waitForSelector('#importSheet.active', { state: 'detached', timeout: 5000 }).catch(() => {});
    const after = JSON.stringify(await readStored(page));
    ok(before === after, 'cancelling the sheet writes nothing');
    await context.close();
  }

  // ── 5. Replace is guarded and adopts the file ─────────────────────────────
  {
    const { context, page } = await newPage(localState('light'));
    await page.setInputFiles('#settingsImportFile', SAMPLE);
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.click('[data-imp-mode="replace"]');
    await page.waitForSelector('#importConfirmInput');
    ok(await page.locator('#importSheetPrimary[disabled]').count() === 1, 'Replace is disabled until the word is typed');
    await page.fill('#importConfirmInput', 'replace');
    ok(await page.locator('#importSheetPrimary[disabled]').count() === 0, 'typing REPLACE (any case) enables it');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const replaced = await readStored(page);
    ok(replaced.settings.name === 'Sample Athlete', 'Replace adopts the file’s profile');
    ok(!replaced.weeks['arch:local:1'], 'Replace does not keep the replaced device’s weeks');
    ok(replaced.weeks['1'].lifts.mon['Back Squat'][0].w === '100', 'Replace adopts the file’s sets');
    await context.close();
  }

  // ── 5b. V0: Replace preserves local photos and replaces verified GPS ─────
  {
    const { context, page, errors } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [
        { id: photos[0].id, color: '#0f766e' },
        { id: photos[1].id, color: '#b45309' },
      ],
      routes: v0LocalRoutes(),
    });
    await openReplaceSheet(page, v0Backup());
    const replaceCopy = await page.locator('#importSheetBody').innerText();
    ok(/Progress photos already on this device stay here/.test(replaceCopy),
      'Replace states that local photos stay');
    ok(/2 GPS routes in this file replace/.test(replaceCopy),
      'Replace states the verified GPS scope before confirmation');

    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/Progress photos already on this device were kept/.test(outcome),
      'the result states local photos were kept');
    ok(/2 GPS routes restored/.test(outcome), 'the result states the verified routes were restored');
    ok(!/could not be restored/.test(outcome), 'a clean route replace is not reported as a failure');

    const stored = await readStored(page);
    ok(stored.settings.name === 'Imported V0 Athlete', 'Replace adopts the imported training');
    ok(photoMetadataKey(stored.progressPhotos) === photoMetadataKey(photos),
      'local photo metadata survives verbatim');
    const media = await readLocalMedia(page, photos.map((photo) => photo.id));
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'local photo A bytes survive');
    ok(media.photos[photos[1].id]?.join(',') === seeded[photos[1].id].join(','),
      'local photo B bytes survive');
    ok(!media.photos['photo:2026-11-03'], 'a foreign JSON photo is not restored as an image');
    ok(media.records.map((record) => record.id).sort().join(',') === 'route:run_a,route:run_b',
      'verified routes replace the old route');

    await page.click('#importReloadBtn');
    await page.waitForLoadState('load');
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForSelector('.bottom-nav [data-target="analytics"]');
    await page.click('.bottom-nav [data-target="analytics"]');
    await page.click('[data-band="body"] [data-context="measures"]');
    await page.waitForSelector('#analytics-measures.active', { timeout: 15000 });
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('#analytics-measures img[data-photo-thumb]')];
      return images.length >= 2 && images.every((image) => image.src.startsWith('blob:'));
    }, undefined, { timeout: 10000 });
    ok(true, 'both local photos reopen from IndexedDB after reload');

    // The previous-copy entry is state-only: it restores training, keeps the
    // routes now on the device, and never touches photo bytes.
    await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
    await page.waitForSelector('[data-action="restore-import-backup"]');
    await page.click('[data-action="restore-import-backup"]');
    await page.waitForSelector('.cmodal-overlay');
    const restoreCopy = await page.locator('.cmodal__msg').innerText();
    ok(/GPS routes and progress photos already on this device are kept/.test(restoreCopy),
      'previous-copy confirmation states the kept stores');
    // The recovery path commits, then reloads after 1.2s. Wait for the real
    // navigation so indexed reads cannot race the reload.
    await confirmRestoreAndReload(page);
    const restored = await readStored(page);
    ok(restored.settings.name === 'Local V0 Athlete',
      'previous-copy restore restores the local training state');
    ok(photoMetadataKey(restored.progressPhotos) === photoMetadataKey(photos),
      'previous-copy restore keeps local photo metadata');
    const restoredMedia = await readLocalMedia(page, photos.map((photo) => photo.id));
    ok(restoredMedia.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'previous-copy restore keeps photo A bytes');
    ok(restoredMedia.records.map((record) => record.id).sort().join(',') === 'route:run_a,route:run_b',
      'a state-only recovery copy does not purge the routes on this device');
    ok(errors.length === 0, `V0 replace had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 5c. Verified empty GPS clears routes, never the photos ───────────────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    await openReplaceSheet(page, v0Backup({ routeRecords: [], routes: {} }));
    const copy = await page.locator('#importSheetBody').innerText();
    ok(/confirms no GPS routes/.test(copy), 'Replace distinguishes a verified empty GPS set');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/No GPS routes were in this backup/.test(outcome), 'the result states the explicit GPS zero');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.length === 0, 'an explicit GPS zero leaves no obsolete route records');
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'an explicit GPS zero never deletes a local photo');
    await context.close();
  }

  // ── 5d. Repaired GPS keeps local routes while training still commits ──────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    await openReplaceSheet(page, v0Backup({
      routeRecords: [
        { id: 'route:bad', sessionId: 'wrong', activationId: 'act_imported', week: '1', day: 'mon', startTs: 100, coordinates: [[1, 2], [3, 4]] },
      ],
      routes: {},
    }));
    const copy = await page.locator('#importSheetBody').innerText();
    ok(/route data needs repair/.test(copy), 'Replace warns that repaired GPS keeps local routes');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/route data needed repair/.test(outcome), 'the result explains why GPS was kept');
    const stored = await readStored(page);
    ok(stored.settings.name === 'Imported V0 Athlete', 'training still commits when GPS needs repair');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'repaired GPS never deletes the prior route');
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'repaired GPS never deletes a local photo');
    await context.close();
  }

  // ── 5e. A failed route transaction keeps the prior routes and photos ──────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      window.__restoreRoutePut = () => { IDBObjectStore.prototype.put = original; };
      IDBObjectStore.prototype.put = function put(value, key) {
        if (value && value.id === 'route:force-fail') throw new Error('quota');
        return original.call(this, value, key);
      };
    });
    await openReplaceSheet(page, v0Backup({
      routeRecords: [
        { id: 'route:run_ok', sessionId: 'run_ok', activationId: 'act_imported', week: '1', day: 'mon', startTs: 100, coordinates: [[5, 5], [6, 6]] },
        { id: 'route:force-fail', sessionId: 'force-fail', activationId: 'act_imported', week: '1', day: 'mon', startTs: 200, coordinates: [[7, 7], [8, 8]] },
      ],
    }));
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/could not be restored/.test(outcome) && /routes already on this device were kept/.test(outcome),
      'a failed route transaction is reported without claiming a complete restore');
    const stored = await readStored(page);
    ok(stored.settings.name === 'Imported V0 Athlete', 'training remains committed after the route failure');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'an aborted route transaction leaves the prior route intact');
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'a route failure never deletes a local photo');
    await page.evaluate(() => window.__restoreRoutePut?.());
    await context.close();
  }

  // ── 5f. An active GPS recording blocks Replace before any write ───────────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ sessionId: 'live' })),
      `${STORAGE_KEY}_active_gps_session`);
    const before = JSON.stringify(await readStored(page));
    await openReplaceSheet(page, v0Backup());
    await page.click('#importSheetPrimary');
    await page.waitForFunction(() => /active GPS recording/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(JSON.stringify(await readStored(page)) === before, 'an active GPS recording blocks Replace with no state write');
    ok(await page.locator('#importSheet.active').count() === 0, 'the blocked Replace sheet closes');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'a blocked Replace leaves routes untouched');
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'a blocked Replace leaves photos untouched');
    await context.close();
  }

  // ── 5g. Missing metadata stays missing; orphan bytes stay untouched ───────
  {
    const missingMetadata = [
      { id: 'photo:2026-11-30', date: '2026-11-30', note: 'Missing local bytes', width: 400, height: 300, bytes: 12, updatedAt: 333 },
    ];
    const { context, page } = await newPage({ ...v0LocalState(), progressPhotos: missingMetadata });
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: 'photo:2026-11-01', color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    await openReplaceSheet(page, v0Backup());
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const stored = await readStored(page);
    ok(photoMetadataKey(stored.progressPhotos) === photoMetadataKey(missingMetadata),
      'explicitly valid missing photo metadata remains exactly as it was');
    const media = await readLocalMedia(page, ['photo:2026-11-30', 'photo:2026-11-01']);
    ok(media.photos['photo:2026-11-30'] === null, 'a missing photo is not invented');
    ok(media.photos['photo:2026-11-01']?.join(',') === seeded['photo:2026-11-01'].join(','),
      'pre-existing orphan bytes are left untouched');
    await context.close();
  }

  // ── 5h. Historical empty v4 without a coverage marker preserves routes ───
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    const historical = withoutCoverage(v0Backup({ routeRecords: [], routes: {} }));
    await openReplaceSheet(page, historical);
    const copy = await page.locator('#importSheetBody').innerText();
    ok(/does not prove a complete GPS scope/.test(copy),
      'a historical empty v4 is not treated as verified zero');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/does not confirm its GPS scope/.test(outcome),
      'a historical empty v4 result keeps the existing routes');
    ok((await readStored(page)).settings.name === 'Imported V0 Athlete',
      'a historical empty v4 still imports its training');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'a historical empty v4 never deletes the local route');
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'a historical empty v4 never deletes the local photo');
    await context.close();
  }

  // ── 5i. An incomplete wrapped export cannot authorise route deletion ─────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    const incomplete = wrapExport(v0ImportedState(), [
      { id: 'route:run_incomplete', sessionId: 'run_incomplete', activationId: 'act_imported', week: '1', day: 'mon', startTs: 100, coordinates: [[10, 10], [11, 11]] },
      { id: 'route:bad', sessionId: 'bad', activationId: 'act_imported', week: '1', day: 'tue', startTs: 200, coordinates: [[1, 2]] },
    ], { routeRead: { complete: true, count: 2 } });
    ok(incomplete.routeCoverage.complete === false,
      'wrapExport refuses to mark a repaired read complete');
    await openReplaceSheet(page, incomplete);
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/does not confirm its GPS scope/.test(outcome),
      'an incomplete export cannot clear the existing GPS scope');
    ok((await readStored(page)).settings.name === 'Imported V0 Athlete',
      'an incomplete export still imports its training');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'an incomplete export leaves the local route untouched');
    await context.close();
  }

  // ── 5j. Weak legacy-run attribution blocks Replace before mutation ────────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: [{ week: '1', day: 'mon', coordinates: [[1, 1], [2, 2]], activationId: 'act_imported', sessionId: 'run_local', startTs: 10 }],
    });
    const weakState = v0ImportedState();
    weakState.weeks['1'].runs = { mon: { dist: '5', time: '25:00' } };
    const backup = withoutCoverage(v0Backup({ routeRecords: [], routes: {}, state: weakState }));
    const before = JSON.stringify(await readStored(page));
    await openReplaceSheet(page, backup);
    await page.click('#importSheetPrimary');
    await page.waitForFunction(() => /stopped before changing/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(JSON.stringify(await readStored(page)) === before,
      'weak legacy-run attribution blocks with no state write');
    ok(await page.locator('#importSheet.active').count() === 0,
      'the blocked weak-attribution sheet closes');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'weak legacy-run attribution leaves the route untouched');
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'weak legacy-run attribution leaves the photo untouched');
    await context.close();
  }

  // ── 5k. Exact session-linked runs never use weak slot fallback ────────────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: [{ week: '1', day: 'mon', coordinates: [[1, 1], [2, 2]], activationId: 'act_imported', sessionId: 'run_local', startTs: 10 }],
    });
    const modernState = v0ImportedState();
    modernState.weeks['1'].runSessions = { mon: [{ sessionId: 'run_new', dist: '5', time: '25:00' }] };
    const backup = withoutCoverage(v0Backup({ routeRecords: [], routes: {}, state: modernState }));
    await openReplaceSheet(page, backup);
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    ok(/does not confirm its GPS scope/.test(await page.locator('#importSheet').innerText()),
      'an exact-session file still preserves unrelated routes');
    ok((await readStored(page)).settings.name === 'Imported V0 Athlete',
      'an exact-session Replace still imports training');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'an exact-session Replace leaves the unrelated route untouched');
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'an exact-session Replace leaves the local photo untouched');
    await context.close();
  }

  // ── 5l. Stale confirmation after a concurrent photo/state change ──────────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    const seeded = await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    const before = JSON.stringify(await readStored(page));
    await openReplaceSheet(page, v0Backup());
    await page.evaluate(async () => {
      const { appState } = await import('/js/state.js');
      appState.progressPhotos = [...(Array.isArray(appState.progressPhotos) ? appState.progressPhotos : []), {
        id: 'photo:2026-12-01', date: '2026-12-01', note: 'Concurrent change',
        width: 1, height: 1, bytes: 1, updatedAt: 1,
      }];
    });
    await page.click('#importSheetPrimary');
    await page.waitForFunction(() => /data changed while preparing/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(JSON.stringify(await readStored(page)) === before,
      'a stale confirmation writes no state');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'a stale confirmation leaves the route untouched');
    ok(media.photos[photos[0].id]?.join(',') === seeded[photos[0].id].join(','),
      'a stale confirmation leaves the photo untouched');
    await context.close();
  }

  // ── 5m. An applicable Android mirror failure is reported as partial ──────
  {
    const { context, page } = await newPage(v0LocalState(), { mirror: 'error' });
    const photos = localPhotoMetadata();
    await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    await openReplaceSheet(page, v0Backup());
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/Android recovery copy could not be confirmed/.test(outcome),
      'an applicable Android mirror failure is reported as a partial outcome');
    ok((await readStored(page)).settings.name === 'Imported V0 Athlete',
      'training still commits when the Android mirror fails');
    await context.close();
  }

  // ── 5n. GPS activity starting during preparation stops the Replace ───────
  {
    const { context, page } = await newPage(v0LocalState());
    const photos = localPhotoMetadata();
    await seedLocalMedia(page, {
      photos: [{ id: photos[0].id, color: '#0f766e' }],
      routes: v0LocalRoutes(),
    });
    const before = JSON.stringify(await readStored(page));
    await openReplaceSheet(page, v0Backup());
    await page.evaluate((key) => {
      setTimeout(() => localStorage.setItem(key, JSON.stringify({ sessionId: 'live' })), 0);
    }, `${STORAGE_KEY}_active_gps_session`);
    await page.click('#importSheetPrimary');
    await page.waitForFunction(() => /active GPS recording/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(JSON.stringify(await readStored(page)) === before,
      'GPS activity during preparation blocks with no state write');
    const media = await readLocalMedia(page, [photos[0].id]);
    ok(media.records.map((record) => record.id).join(',') === 'route:run_local',
      'GPS activity during preparation leaves the route untouched');
    await context.close();
  }

  // ── 6. Corrupt JSON is refused with a message and no sheet ────────────────
  {
    const { context, page } = await newPage(localState());
    await page.setInputFiles('#settingsImportFile', {
      name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{ nope'),
    });
    await page.waitForTimeout(800);
    const toast = await page.locator('#sysToast').innerText();
    ok(/not valid JSON/i.test(toast), `corrupt JSON is refused in words (${toast})`);
    ok(await page.locator('#importSheet.active').count() === 0, 'no preview opens for an unreadable file');
    await context.close();
  }

  // ── 6b. V7 Home previewDensity: Merge / Replace / Restore / cancel / conflicts ──
  {
    const local = localState('dark');
    local.settings.ui = {
      home: { hidden: ['bodyweight'] },
      progress: { hidden: ['endurance'], order: ['pulse'] },
    };
    const imported = localState('dark');
    imported.settings = {
      ...imported.settings,
      name: 'Imported Density',
      ui: { home: { hidden: ['insight'], previewDensity: 'compact' }, progress: { hidden: [], order: [] } },
    };
    imported.activeActivationId = 'act_imported_density';
    imported.weeks = {
      '7': {
        activationId: 'act_imported_density',
        dates: { tue: '2026-11-17' },
        lifts: { tue: { 'Front Squat': [done(60), done(60)] } },
        sessionStatus: { tue: 'finished' },
      },
    };
    const backup = wrapExport(imported, []);
    const { context, page } = await newPage(local);

    // Merge fills an unset density without disturbing local siblings or training.
    await page.setInputFiles('#settingsImportFile', {
      name: 'density.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const merged = await readStored(page);
    ok(merged.settings.ui.home.previewDensity === 'compact', 'Merge fills an unset Home previewDensity from a valid imported choice');
    ok(JSON.stringify(merged.settings.ui.home.hidden) === JSON.stringify(['bodyweight']),
      'Merge keeps the local Home card visibility when filling density');
    ok(JSON.stringify(merged.settings.ui.progress.hidden) === JSON.stringify(['endurance'])
      && merged.settings.ui.progress.order[0] === 'pulse',
      'Merge keeps the local Progress order and visibility');
    ok(merged.settings.name === 'Local Athlete' && merged.weeks['1'].lifts.mon['Back Squat'][0].w === '90',
      'Merge keeps local profile and training records alongside the preference');

    // Cancel leaves both the saved density and training untouched.
    const beforeCancel = JSON.stringify(await readStored(page));
    await page.click('#importReloadBtn');
    await page.waitForLoadState('load');
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
    await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
    await page.waitForSelector('[data-action="import-data"]');
    await page.setInputFiles('#settingsImportFile', {
      name: 'density.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.click('#importSheetCancel');
    await page.waitForTimeout(150);
    ok(JSON.stringify(await readStored(page)) === beforeCancel, 'cancelling the import changes neither preference nor training');

    // Replace adopts the imported compact choice; restore brings back the local unset/default.
    await page.setInputFiles('#settingsImportFile', {
      name: 'density.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.click('[data-imp-mode="replace"]');
    await page.fill('#importConfirmInput', 'REPLACE');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const replaced = await readStored(page);
    ok(replaced.settings.ui.home.previewDensity === 'compact'
      && JSON.stringify(replaced.settings.ui.home.hidden) === JSON.stringify(['insight'])
      && replaced.settings.name === 'Imported Density',
      'Replace adopts the imported Home previewDensity and settings');
    await context.close();
  }
  {
    // Replace adopts the imported choice; Restore previous import backup
    // recovers the local explicit Standard and sibling preferences/training.
    const local = localState('dark');
    local.settings.ui = {
      home: { hidden: ['bodyweight'], previewDensity: 'standard' },
      progress: { hidden: ['endurance'], order: ['pulse'] },
    };
    const imported = localState('dark');
    imported.settings = {
      ...imported.settings,
      name: 'Imported Density',
      ui: { home: { hidden: ['insight'], previewDensity: 'compact' }, progress: { hidden: [], order: [] } },
    };
    imported.activeActivationId = 'act_imported_restore';
    imported.weeks = {
      '7': {
        activationId: 'act_imported_restore',
        dates: { tue: '2026-11-17' },
        lifts: { tue: { 'Front Squat': [done(60), done(60)] } },
        sessionStatus: { tue: 'finished' },
      },
    };
    const backup = wrapExport(imported, []);
    const { context, page } = await newPage(local);
    await openReplaceSheet(page, backup);
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const replaced = await readStored(page);
    ok(replaced.settings.ui.home.previewDensity === 'compact' && replaced.settings.name === 'Imported Density',
      'Replace adopts the imported Home previewDensity and settings');
    await page.locator('#importReloadBtn').click();
    await page.waitForLoadState('load');
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
    await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
    await page.waitForSelector('[data-action="restore-import-backup"]');
    await page.click('[data-action="restore-import-backup"]');
    await page.waitForSelector('.cmodal-overlay');
    await confirmRestoreAndReload(page);
    const restored = await readStored(page);
    ok(restored.settings.name === 'Local Athlete'
      && restored.settings.ui.home.previewDensity === 'standard'
      && JSON.stringify(restored.settings.ui.home.hidden) === JSON.stringify(['bodyweight'])
      && JSON.stringify(restored.settings.ui.progress.hidden) === JSON.stringify(['endurance']),
      'Restore previous import backup recovers the local Standard choice, siblings and profile');
    ok(restored.weeks['1'].lifts.mon['Back Squat'][0].w === '90',
      'Restore keeps local training records intact');
    await context.close();
  }
  {
    // Conflicting explicit local choice wins; invalid imported values never overwrite.
    const local = localState('dark');
    local.settings.ui = { home: { hidden: [], previewDensity: 'standard' }, progress: { hidden: [], order: [] } };
    const imported = localState('dark');
    imported.activeActivationId = 'act_imp2';
    imported.settings = {
      ...imported.settings,
      ui: { home: { hidden: ['bodyweight'], previewDensity: 'compact' }, progress: { hidden: [], order: [] } },
    };
    imported.weeks = {};
    const backup = wrapExport(imported, []);
    const { context, page } = await newPage(local);
    await page.setInputFiles('#settingsImportFile', {
      name: 'conflict.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const merged = await readStored(page);
    ok(merged.settings.ui.home.previewDensity === 'standard',
      'an explicit local Standard is never overwritten by an imported Compact on Merge');
    ok(JSON.stringify(merged.settings.ui.home.hidden) === JSON.stringify([]),
      'conflicting Merge keeps local siblings');
    await context.close();
  }
  {
    const local = localState('dark');
    local.settings.ui = { home: { hidden: [], previewDensity: 'compact' }, progress: { hidden: [], order: [] } };
    const imported = localState('dark');
    imported.activeActivationId = 'act_imp3';
    imported.settings = {
      ...imported.settings,
      ui: { home: { hidden: [], previewDensity: 'giant' }, progress: { hidden: [], order: [] } },
    };
    imported.weeks = {};
    const backup = wrapExport(imported, []);
    const { context, page } = await newPage(local);
    await page.setInputFiles('#settingsImportFile', {
      name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 20000 });
    const merged = await readStored(page);
    ok(merged.settings.ui.home.previewDensity === 'compact',
      'an invalid imported density cannot overwrite a valid local choice on Merge');
    await context.close();
  }

  // ── 7. Layout at 320 in light mode, 44px controls ─────────────────────────
  {
    const { context, page } = await newPage(localState('light'), { width: 320, theme: 'light' });
    await page.setInputFiles('#settingsImportFile', SAMPLE);
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    const metrics = await page.evaluate(() => {
      const panel = document.querySelector('#importSheet .imp__panel');
      const buttons = [...document.querySelectorAll('#importSheet button')];
      const rect = panel.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        panelRight: rect.right,
        panelLeft: rect.left,
        minButton: Math.min(...buttons.map((b) => b.getBoundingClientRect().height)),
        buttonCount: buttons.length,
      };
    });
    ok(metrics.overflow <= 1, `no horizontal overflow at 320 (${metrics.overflow}px)`);
    ok(metrics.panelRight <= 320.5 && metrics.panelLeft >= -0.5, 'the sheet stays inside the viewport');
    ok(metrics.buttonCount >= 3 && metrics.minButton >= 43.5, `every control is 44px (${metrics.minButton.toFixed(1)}px)`);

    // V0 adds two Replace-mode hints. Exercise them at 320 and 390 with 200%
    // text, where long copy is most likely to escape the sheet.
    await page.click('[data-imp-mode="replace"]');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const zoom = await page.evaluate(() => {
        const panel = document.querySelector('#importSheet .imp__panel');
        const buttons = [...document.querySelectorAll('#importSheet button')];
        const rect = panel.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          panelRight: rect.right,
          panelLeft: rect.left,
          minButton: Math.min(...buttons.map((button) => button.getBoundingClientRect().height)),
          hints: document.querySelectorAll('#importSheet .imp__hint').length,
        };
      });
      ok(zoom.overflow <= 1, `Replace copy has no horizontal overflow at ${width}px/200% (${zoom.overflow}px)`);
      ok(zoom.panelRight <= width + 0.5 && zoom.panelLeft >= -0.5, `${width}px/200%: the sheet stays inside the viewport`);
      ok(zoom.minButton >= 43.5, `${width}px/200%: every control is 44px (${zoom.minButton.toFixed(1)}px)`);
      ok(zoom.hints >= 2, `${width}px/200%: both photo and GPS consequences remain visible`);
    }
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error(`\nbackup-import-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nbackup-import-browser-check: PASS — preview, merge, replace, photo/route preservation, safety fences and layout.');
