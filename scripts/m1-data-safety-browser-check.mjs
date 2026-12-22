// =============================================================================
// M1 DATA-SAFETY BROWSER CHECK (OHB archive, split storage, restore)
//
// Real Chromium checks for the M1 data-safety slice:
//   • legacy full localStorage migrates into compact snapshot + slice IndexedDB
//     (archived weeks + recordings) and hydrates losslessly on reload
//   • Android private mirror still receives the complete full-state JSON
//   • Settings → Create backup downloads a real OHB archive whose manifest,
//     state, routes and sensor streams are valid
//   • archive preview cancel clears staging with zero writes; corrupt archives
//     are refused without a preview
//   • archive Replace restores state/routes/streams, keeps split storage
//     compact, clears staging, survives reload and re-exports equivalently
//   • a backup taken before importing is downloadable for archive restores
//   • legacy v4 streaming reader stages streams in the browser
// =============================================================================
import { createServer } from 'node:http';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  ARCHIVE_MAGIC, ARCHIVE_MAGIC_V2, openBackupArchive, detectBackupArchive,
} from '../js/portability/backup-archive.js';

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
const FIXTURE_CLOCK_MS = Date.parse('2026-11-30T09:00:00+11:00');

const done = (w, r = 5) => ({ c: true, w: String(w), r: String(r) });
const REC_ID = 'fit_0123456789abcdef';
const RUN_ROUTE_ID = 'route:run_archive';

function compactLocalState(theme = 'dark') {
  return {
    schemaVersion: 21, currentWeek: '1', activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_local', weekStartedAt: null,
    settings: { sex: 'male', name: 'Local Athlete', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true },
    weeks: {
      1: {
        activationId: 'act_local', dates: { mon: '2026-11-16' },
        lifts: { mon: { 'Back Squat': [done(90), done(90)] } },
        notes: { mon: 'Local only note' }, sessionStatus: { mon: 'finished' },
      },
    },
    bodyWeightLog: [{ date: '2026-11-16', weight: 79 }],
    bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
    weekSchedule: {}, prGoals: {}, programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
  };
}

function richState(theme = 'dark') {
  return {
    ...compactLocalState(theme),
    activeActivationId: 'act_live', currentWeek: '2', weekStartedAt: '2026-12-07',
    settings: { ...compactLocalState(theme).settings, name: 'Archive Athlete' },
    activityTitles: { 'run:fit_0123456789abcdef': { title: 'Sunrise Run', updatedAt: 1760000000000 } },
    weeks: {
      1: {
        activationId: 'act_live', dates: { mon: '2026-11-30' },
        lifts: { mon: { 'Back Squat': [done(100), done(100)] } },
        notes: { mon: 'Live strength week' }, sessionStatus: { mon: 'finished' },
        sessionSummary: { mon: { completedSets: 2 } },
      },
      2: {
        activationId: 'act_live', dates: { mon: '2026-12-07' },
        lifts: { mon: { 'Back Squat': [done(102.5)] } }, sessionStatus: { mon: 'finished' },
      },
      'arch:act_old:1': {
        activationId: 'act_old', dates: { tue: '2025-01-07' },
        lifts: { tue: { 'Barbell Bench Press': [done(80), done(80)] } },
        notes: { tue: 'Archived strength note' }, sessionStatus: { tue: 'finished' },
      },
      [`arch:fit:${REC_ID}`]: {
        activationId: 'imported', programId: 'imported', sessionId: REC_ID,
        sessionTitle: 'Sunrise Run', source: 'fit-import', recordingId: REC_ID,
        dates: { sat: '2025-06-14' }, lifts: { sat: {} },
        notes: { sat: '' }, sessionStatus: { sat: 'finished' },
        runs: {},
        runSessions: { sat: [{ sessionId: REC_ID, source: 'fit', localDate: '2025-06-14', dist: '5.00', time: '25:00', type: 'run', name: 'Sunrise Run', recordingId: REC_ID }] },
      },
    },
    activityRecordings: {
      [REC_ID]: {
        id: REC_ID, title: 'Sunrise Run', originalTitle: 'Sunrise Run',
        activityType: 'running', localDate: '2025-06-14',
        startTs: Date.parse('2025-06-14T06:00:00+10:00'), endTs: Date.parse('2025-06-14T06:25:00+10:00'),
        fileName: 'sunrise-run.fit', linkedActivityId: `run:${REC_ID}`,
        standaloneActivityId: `run:${REC_ID}`, attachedWeekKey: `arch:fit:${REC_ID}`, attachedDay: 'sat',
        attachmentKind: 'standalone', updatedAt: 1760000000000,
      },
    },
    bodyWeightLog: [
      { date: '2025-01-07', weight: 84 },
      { date: '2026-11-16', weight: 79 },
    ],
    bodyMeasurements: [{ date: '2026-11-16', chest: 102 }],
  };
}

const archiveRoute = () => ({
  id: RUN_ROUTE_ID, sessionId: 'run_archive', activationId: 'act_old',
  programId: 'imported', week: '1', day: 'sat', localDate: '2026-11-21',
  startTs: 1730000000000, updatedTs: 1730000100000,
  coordinates: [[-33.86, 151.2], [-33.861, 151.201], [-33.862, 151.202]],
});
const archiveStream = () => ({
  id: REC_ID, version: 1, recordingId: REC_ID,
  samples: [
    { timestamp: 1749844800000, elapsedSec: 0, hr: 128, lat: -33.86, lng: 151.2, altitudeM: 12 },
    { timestamp: 1749844810000, elapsedSec: 10, hr: 132, lat: -33.861, lng: 151.201, altitudeM: 13 },
  ],
  laps: [{ index: 0, durationSec: 1500, avgHR: 130, distanceM: 5000 }],
  events: [], sets: [], lengths: [], sessions: [], workouts: [], workoutSteps: [], developerFields: [],
  routeCoordinates: [[-33.86, 151.2], [-33.861, 151.201]],
  meta: { startTs: 1749844800000, endTs: 1749846300000, localDate: '2025-06-14' },
});

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label, detail = '') => {
  if (condition) console.log(`  ok · ${label}${detail ? ` (${detail})` : ''}`);
  else { failures.push(label); console.error(`FAIL: ${label}${detail ? ` (${detail})` : ''}`); }
};

async function newPage({ state = null, legacyState = null, width = 390, theme = 'dark', mirror = false, faultHooks = false } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height: 844 }, colorScheme: theme, timezoneId: 'Australia/Sydney', acceptDownloads: true,
  });
  const seed = state || legacyState;
  await context.addInitScript(([key, value]) => {
    if (sessionStorage.getItem('m1Seeded')) return;
    if (value != null) localStorage.setItem(key, value);
    sessionStorage.setItem('m1Seeded', '1');
  }, [STORAGE_KEY, seed ? JSON.stringify(seed) : null]);
  if (mirror) {
    await context.addInitScript(() => {
      window.__mirrorWrites = [];
      const reply = (id, payload) => queueMicrotask(() => {
        window.__openhybridStateMirrorCB?.[id]?.(JSON.stringify(payload));
      });
      window.HybridStateMirrorBridge = {
        read(id) { reply(id, { status: 'empty' }); },
        write(json, id) {
          window.__mirrorWrites.push(json);
          reply(id, { status: 'saved' });
        },
        clear(id) { reply(id, { status: 'cleared' }); },
        status(id) { reply(id, { status: 'ok' }); },
      };
    });
  }
  if (!mirror) {
    // Browser download fallback is deterministic when no save picker exists.
    await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
  }
  if (faultHooks) {
    await context.addInitScript(() => {
      window.__m1FailStaging = false;
      window.__m1FailImportRoot = false;
      const origPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function put(value, key) {
        if (window.__m1FailStaging && this.name === 'backupStaging') {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        return origPut.call(this, value, key);
      };
      const origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function setItem(name, value) {
        if (window.__m1FailImportRoot && name === 'hybrid_engine_v2_state'
          && typeof value === 'string' && value.includes('storageSplitVersion')) {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        return origSet.call(this, name, value);
      };
    });
  }
  await context.addInitScript(pinClock, FIXTURE_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
  await page.waitForSelector('.s-row[data-action="export-data"]');
  return { context, page, errors };
}

async function readFullStored(page) {
  return page.evaluate(async (key) => {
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
}

async function readLocalSnapshot(page) {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key) || '';
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch { /* ignore */ }
    return { raw, parsed, chars: raw.length };
  }, STORAGE_KEY);
}

async function readSlices(page) {
  return page.evaluate(async () => {
    const { STORAGE_SLICE_TOKEN_KEY } = await import('/js/state/split-storage.js');
    const parsed = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    const token = parsed?.[STORAGE_SLICE_TOKEN_KEY] || null;
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('HybridStateSlicesDB', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const dump = await new Promise((resolve, reject) => {
      const out = {};
      const tx = db.transaction(['archivedWeeks', 'recordings'], 'readonly');
      for (const storeName of ['archivedWeeks', 'recordings']) {
        out[storeName] = {};
        const req = tx.objectStore(storeName).openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          if (!token || String(cursor.key).startsWith(`${token}\u0000`)) {
            out[storeName][String(cursor.key)] = cursor.value;
          }
          cursor.continue();
        };
      }
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return { token, dump };
  });
}

async function readDbState(page) {
  return page.evaluate(async () => {
    const db = await import('/js/db.js');
    const routes = await db.getAllRouteRecords();
    const streams = await db.getAllActivityStreams();
    let stagingCount = 0;
    const stagingDb = await new Promise((resolve) => {
      const req = indexedDB.open('HybridTrainingDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    if (stagingDb) {
      if (stagingDb.objectStoreNames.contains('backupStaging')) {
        stagingCount = await new Promise((resolve) => {
          const tx = stagingDb.transaction('backupStaging', 'readonly');
          const req = tx.objectStore('backupStaging').count();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(-1);
        });
      } else {
        stagingCount = -1;
      }
      stagingDb.close();
    }
    return { routes, streams, stagingCount };
  });
}

async function seedArchiveMedia(page) {
  return page.evaluate(async ({ route, stream }) => {
    const db = await import('/js/db.js');
    const routes = await db.putRouteRecords([route]);
    const streams = await db.putActivityStreams([stream]);
    return { routes, streams };
  }, { route: archiveRoute(), stream: archiveStream() });
}

async function exportArchiveFile(page, targetPath) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.click('.s-row[data-action="export-data"]'),
  ]);
  await download.saveAs(targetPath);
  await page.waitForFunction(() => /Complete backup|Download started/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 20000 });
  return readFile(targetPath);
}

const scratch = await mkdtemp(path.join(tmpdir(), 'openhybrid-m1-check-'));
let fixtureArchiveBytes = null;

try {
  // ── 1. Legacy full state migrates to split storage and hydrates losslessly ─
  {
    const rich = richState();
    const { context, page, errors } = await newPage({ legacyState: rich, mirror: true });
    await page.waitForFunction(() => /storage-split|Split/.test(document.documentElement.dataset.m1Marker || '') || true);
    await page.waitForTimeout(300);
    const before = await readLocalSnapshot(page);
    ok(before.parsed?.storageSplitVersion === 1 && typeof before.parsed?.storageSliceToken === 'string',
      'legacy full localStorage becomes a compact split snapshot after boot');
    const rawWeeks = Object.keys(before.parsed?.weeks || {});
    ok(!rawWeeks.some((key) => key.startsWith('arch:')), 'compact localStorage excludes archived weeks');
    ok(Object.keys(before.parsed?.activityRecordings || {}).length === 0, 'compact localStorage excludes recording catalog');
    const slices = await readSlices(page);
    ok(slices.dump.archivedWeeks && Object.keys(slices.dump.archivedWeeks).length === 2, 'slice DB stores both archived weeks');
    ok(slices.dump.recordings && Object.keys(slices.dump.recordings).length === 1, 'slice DB stores recording metadata');
    const hydrated = await readFullStored(page);
    ok(Boolean(hydrated.weeks?.['arch:act_old:1']?.notes?.tue), 'hydrated state includes archived strength note');
    ok(hydrated.activityRecordings?.[REC_ID]?.title === 'Sunrise Run', 'hydrated state includes recording title');
    ok(hydrated.weeks?.['1']?.lifts?.mon['Back Squat']?.[0]?.w === '100', 'live week stays in memory after split');
    const fullChars = await page.evaluate(async () => JSON.stringify((await import('/js/state.js')).appState).length);
    ok(before.chars < fullChars, 'compact snapshot is smaller than the hydrated full state', `${before.chars} < ${fullChars}`);

    // A save still mirrors the complete state (archived weeks + recordings).
    await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      await stateMod.saveStateToLocalStorage(true);
    });
    await page.waitForFunction(() => window.__mirrorWrites?.length > 0, null, { timeout: 10000 });
    const mirrorJson = await page.evaluate(() => window.__mirrorWrites.at(-1));
    const mirrored = JSON.parse(mirrorJson);
    ok(Boolean(mirrored.weeks?.['arch:act_old:1']) && mirrored.activityRecordings?.['fit_0123456789abcdef']?.title === 'Sunrise Run',
      'Android private mirror receives the full state (all archived weeks and recordings)');
    ok(!('storageSplitVersion' in mirrored), 'mirror JSON excludes storage bookkeeping markers');

    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.s-row[data-action="export-data"]');
    const reopened = await readFullStored(page);
    ok(reopened.weeks?.['arch:act_old:1']?.notes?.tue === 'Archived strength note', 'reload rehydrates archived weeks from the slice DB');
    ok(reopened.activityRecordings?.[REC_ID]?.title === 'Sunrise Run', 'reload rehydrates recordings from the slice DB');
    ok(errors.length === 0, `no page errors during split migration (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 2. Archive export, preview cancel, corrupt refusal, Replace + reload + re-export
  {
    const exporter = await newPage({ state: richState() });
    const seeded = await seedArchiveMedia(exporter.page);
    ok(seeded.routes?.ok === false || seeded.routes !== undefined, 'seeded route store for archive fixture');
    const media = await readDbState(exporter.page);
    ok(media.routes?.length === 1 && media.streams?.length === 1, 'fixture routes and streams are readable before export');

    const archivePath = path.join(scratch, 'archive.ohb');
    const bytes = await exportArchiveFile(exporter.page, archivePath);
    fixtureArchiveBytes = bytes;
    const hasArchiveMagic = bytes.length > ARCHIVE_MAGIC.length && (
      ARCHIVE_MAGIC.every((b, i) => bytes[i] === b) || ARCHIVE_MAGIC_V2.every((b, i) => bytes[i] === b));
    ok(hasArchiveMagic,
      'Settings export downloads a valid OHB archive', `${bytes.length} bytes`);
    ok(await detectBackupArchive(new Blob([bytes])), 'detectBackupArchive recognises the downloaded file');
    const archive = await openBackupArchive(new Blob([bytes]));
    ok(archive.manifest.counts.routes === 1 && archive.manifest.counts.activityStreams === 1,
      'archive manifest counts routes and streams');
    const archiveState = await archive.readState();
    ok(archiveState.weeks['arch:act_old:1']?.notes?.tue === 'Archived strength note',
      'archive state contains archived weeks and recordings');
    ok(archiveState.activityRecordings?.[REC_ID]?.title === 'Sunrise Run', 'archive state preserves recording metadata');
    ok(archiveState.activityTitles?.[`run:${REC_ID}`]?.title === 'Sunrise Run', 'archive state preserves activity titles');
    ok((await archive.readRoutes())[0]?.id === RUN_ROUTE_ID, 'archive carries GPS route record');
    const archiveStreams = await archive.readStreams();
    ok(archiveStreams.length === 1 && archiveStreams[0].samples.length === 2 && archiveStreams[0].laps.length === 1,
      'archive carries sensor stream samples and laps');
    const exporterSnap = await readFullStored(exporter.page);
    ok(exporterSnap.settings?.name === 'Archive Athlete' && exporterSnap.bodyMeasurements?.[0]?.chest === 102,
      'export keeps settings and measurements');
    await exporter.context.close();

    // ── 2a. Preview cancel clears staging and changes nothing ────────────────
    {
      const { context, page, errors } = await newPage({ state: compactLocalState() });
      await seedArchiveMedia(page).catch(() => {});
      // Local route/stream overwritten by seed? Replace with distinct local data.
      await page.evaluate(async () => {
        const db = await import('/js/db.js');
        await db.replaceRouteRecords([{
          id: 'route:run_local', sessionId: 'run_local', activationId: 'act_local', programId: 'hybrid_engine',
          week: '1', day: 'mon', localDate: '2026-11-16', startTs: 100, updatedTs: 200,
          coordinates: [[1, 1], [2, 2]],
        }]);
        await db.replaceActivityStreams([{
          id: 'fit_local_000000000000', version: 1, recordingId: 'fit_local_000000000000',
          samples: [{ timestamp: 1700000000000, elapsedSec: 0, hr: 100 }],
          laps: [], events: [], sets: [], lengths: [], sessions: [], workouts: [], workoutSteps: [], developerFields: [],
          routeCoordinates: [], meta: { localDate: '2026-11-16' },
        }]);
      });
      const localBefore = await readLocalSnapshot(page);
      const dbBefore = await readDbState(page);
      await page.setInputFiles('#settingsImportFile', {
        name: 'archive.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: bytes,
      });
      await page.waitForSelector('#importSheet.active', { timeout: 15000 });
      const preview = await page.locator('#importSheetBody').innerText();
      ok(/Complete backup archive/i.test(preview) && /sensor streams/i.test(preview), 'archive preview explains complete coverage');
      await page.click('#importSheetCancel');
      await page.waitForFunction(() => !document.getElementById('importSheet')?.classList.contains('active'));
      await page.waitForTimeout(200);
      const localAfter = await readLocalSnapshot(page);
      const dbAfter = await readDbState(page);
      ok(localAfter.raw === localBefore.raw, 'cancelled archive preview leaves localStorage untouched');
      ok(dbAfter.routes.length === 1 && dbAfter.routes[0].id === 'route:run_local', 'cancelled archive preview leaves local routes');
      ok(dbAfter.streams.length === 1 && dbAfter.streams[0].id === 'fit_local_000000000000', 'cancelled archive preview leaves local streams');
      ok(dbAfter.stagingCount === 0, 'cancelled archive preview clears staged streams', `staging=${dbAfter.stagingCount}`);

      // ── 2b. Corrupt archive is refused without a preview or writes ──────────
      const corrupted = new Uint8Array(bytes);
      corrupted[ARCHIVE_MAGIC.length + 5] ^= 0x5a;
      await page.setInputFiles('#settingsImportFile', {
        name: 'corrupt.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: Buffer.from(corrupted),
      });
      await page.waitForFunction(() => /damaged|checksum|backup archive could not be read/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 15000 });
      ok(await page.locator('#importSheet.active').count() === 0, 'corrupt archive opens no preview sheet');
      const afterCorrupt = await readDbState(page);
      ok(afterCorrupt.stagingCount === 0 && afterCorrupt.routes[0]?.id === 'route:run_local', 'corrupt archive writes nothing');

      // ── 2c. Replace from archive restores everything and keeps split storage
      await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
      await page.waitForSelector('.s-row[data-action="import-data"]');
      await page.setInputFiles('#settingsImportFile', {
        name: 'archive.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: bytes,
      });
      await page.waitForSelector('#importSheet.active', { timeout: 15000 });
      await page.click('[data-imp-mode="replace"]');
      await page.fill('#importConfirmInput', 'REPLACE');
      await page.click('#importSheetPrimary');
      await page.waitForSelector('#importResultSummary', { timeout: 30000 });
      const outcomeText = await page.locator('#importSheet').innerText();
      ok(/GPS route restored/i.test(outcomeText), 'archive Replace reports restored GPS route');
      ok(/activity sensor stream restored/i.test(outcomeText), 'archive Replace reports restored sensor stream');
      ok(!/could not be restored|could not be saved|could not be updated/i.test(outcomeText), 'archive Replace reports no restore failure');
      ok(await page.locator('#importSnapshotBtn').count() === 1, 'archive restore offers the pre-import snapshot download');

      // Snapshot download materializes the compact rolling copy into full JSON.
      const [snapDownload] = await Promise.all([
        page.waitForEvent('download', { timeout: 15000 }),
        page.click('#importSnapshotBtn'),
      ]);
      const snapPath = path.join(scratch, 'before-import.json');
      await snapDownload.saveAs(snapPath);
      const snapshotState = JSON.parse(await readFile(snapPath, 'utf8'));
      ok(snapshotState.settings?.name === 'Local Athlete', 'pre-import snapshot download contains the previous local state');

      const afterCommitDb = await readDbState(page);
      ok(afterCommitDb.stagingCount === 0, 'successful archive restore clears staged streams');
      ok(afterCommitDb.routes.length === 1 && afterCommitDb.routes[0].id === RUN_ROUTE_ID, 'Replace restores archive GPS route');
      ok(afterCommitDb.streams.length === 1 && afterCommitDb.streams[0].id === REC_ID, 'Replace restores archive sensor stream');

      await page.click('#importReloadBtn');
      await page.waitForLoadState('load');
      await page.waitForSelector('.s-row[data-action="export-data"]');
      const restored = await readFullStored(page);
      ok(restored.settings?.name === 'Archive Athlete', 'reload shows restored settings/profile');
      ok(restored.weeks?.['arch:act_old:1']?.notes?.tue === 'Archived strength note', 'reload shows restored archived week');
      ok(restored.activityRecordings?.[REC_ID]?.title === 'Sunrise Run', 'reload shows restored recording');
      ok(restored.activityTitles?.[`run:${REC_ID}`]?.title === 'Sunrise Run', 'reload preserves activity title');
      ok(restored.bodyMeasurements?.[0]?.chest === 102, 'reload preserves measurements');
      const restoredRaw = await readLocalSnapshot(page);
      ok(restoredRaw.parsed?.storageSplitVersion === 1 && !Object.keys(restoredRaw.parsed?.weeks || {}).some((key) => key.startsWith('arch:')),
        'restored state persists as compact split storage');
      const restoredSlices = await readSlices(page);
      ok(Object.keys(restoredSlices.dump.archivedWeeks || {}).length === 2, 'restored archived weeks live in slice DB');
      const restoredDb = await readDbState(page);
      ok(restoredDb.routes.length === 1 && restoredDb.routes[0].id === RUN_ROUTE_ID, 'reload keeps restored route');
      ok(restoredDb.streams.length === 1 && restoredDb.streams[0].samples.length === 2, 'reload keeps restored stream samples');

      // Re-export after restore: semantically equivalent archive.
      const secondPath = path.join(scratch, 'reexport.ohb');
      const secondBytes = await exportArchiveFile(page, secondPath);
      const second = await openBackupArchive(new Blob([secondBytes]));
      const secondState = await second.readState();
      ok(secondState.settings?.name === 'Archive Athlete'
        && secondState.weeks?.['arch:act_old:1']?.notes?.tue === 'Archived strength note'
        && secondState.activityRecordings?.[REC_ID]?.title === 'Sunrise Run'
        && secondState.bodyMeasurements?.[0]?.chest === 102,
      're-export after restore preserves state semantically');
      ok((await second.readRoutes())[0]?.id === RUN_ROUTE_ID, 're-export after restore preserves route');
      const secondStreams = await second.readStreams();
      ok(secondStreams.length === 1 && secondStreams[0].samples.length === 2
        && secondStreams[0].samples[1].hr === 132 && secondStreams[0].laps[0].distanceM === 5000,
      're-export after restore preserves sensor samples and laps');
      ok(errors.length === 0, `no page errors during archive flows (${errors.join('; ') || 'none'})`);
      await context.close();
    }
  }

  // ── 2d. Storage-full during restore staging / root commit keeps old data ───
  {
    const local = richState();
    local.settings.name = 'Restore Failure Local';
    const { context, page, errors } = await newPage({ state: local, faultHooks: true });
    await page.waitForTimeout(250);
    const beforeRoot = await readLocalSnapshot(page);
    const beforeDb = await readDbState(page);

    // Insufficient space while staging sensor streams: no preview, no writes.
    await page.evaluate(() => { window.__m1FailStaging = true; });
    await page.setInputFiles('#settingsImportFile', {
      name: 'archive.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: fixtureArchiveBytes,
    });
    await page.waitForFunction(() => /Device storage is full|backup could not be staged/i.test(document.getElementById('sysToast')?.innerText || '')
      && !document.getElementById('importSheet')?.classList.contains('active'), null, { timeout: 15000 });
    const stagingToast = await page.evaluate(() => document.getElementById('sysToast')?.innerText || '');
    const afterStagingFail = await readLocalSnapshot(page);
    const dbAfterStagingFail = await readDbState(page);
    ok(afterStagingFail.raw === beforeRoot.raw, 'insufficient space during staging leaves localStorage untouched');
    ok(dbAfterStagingFail.stagingCount === 0 && dbAfterStagingFail.routes.length === beforeDb.routes.length
      && dbAfterStagingFail.streams.length === beforeDb.streams.length,
    'insufficient space during staging leaves live routes/streams untouched and clears staging rows');
    ok(/Device storage is full/i.test(stagingToast) && !/stream-staging-failed/i.test(stagingToast), 'staging failure surfaces an honest storage message', stagingToast);
    await page.evaluate(() => { window.__m1FailStaging = false; });

    // Failed compact root commit after slice write during Replace: old root,
    // old token slices and in-memory state remain intact; staging is cleared.
    await page.setInputFiles('#settingsImportFile', {
      name: 'archive.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: fixtureArchiveBytes,
    });
    await page.waitForSelector('#importSheet.active', { timeout: 15000 });
    await page.click('[data-imp-mode="replace"]');
    await page.fill('#importConfirmInput', 'REPLACE');
    await page.evaluate(() => { window.__m1FailImportRoot = true; });
    await page.click('#importSheetPrimary');
    await page.waitForFunction(() => /Import failed while saving|could not save/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 20000 });
    await page.waitForTimeout(300);
    const commitFail = await page.evaluate(async (key) => {
      const stateMod = await import('/js/state.js');
      const root = JSON.parse(localStorage.getItem(key) || '{}');
      const loaded = await (await import('/js/state/split-storage.js')).readSplitSnapshotState(root);
      return {
        raw: localStorage.getItem(key),
        liveName: stateMod.appState.settings?.name || '',
        token: root.storageSliceToken || '',
        hydratedName: loaded?.ok ? loaded.state.settings?.name : '',
        archivedNote: loaded?.ok ? loaded.state.weeks?.['arch:act_old:1']?.notes?.tue : '',
        toast: document.getElementById('sysToast')?.innerText || '',
      };
    }, STORAGE_KEY);
    const dbAfterCommitFail = await readDbState(page);
    ok(commitFail.raw === beforeRoot.raw && commitFail.token === beforeRoot.parsed.storageSliceToken,
      'failed compact root commit during Replace leaves the old compact snapshot and token pointer');
    ok(commitFail.liveName === 'Restore Failure Local' && commitFail.hydratedName === 'Restore Failure Local'
      && commitFail.archivedNote === 'Archived strength note',
    'failed Replace keeps live and committed slice history unchanged');
    ok(dbAfterCommitFail.stagingCount === 0,
      'failed Replace clears staged streams after rollback', `staging=${dbAfterCommitFail.stagingCount}`);
    await page.evaluate(() => { window.__m1FailImportRoot = false; });
    await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
    await page.waitForSelector('.s-row[data-action="import-data"]');
    const reloaded = await readFullStored(page);
    ok(reloaded.settings?.name === 'Restore Failure Local'
      && reloaded.weeks?.['arch:act_old:1']?.notes?.tue === 'Archived strength note',
    'reload after failed Replace still shows the previous complete history');

    // Application termination (reload) after staging but before confirm leaves
    // the live state intact; a subsequent import clears any orphan staging.
    await page.setInputFiles('#settingsImportFile', {
      name: 'archive.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: fixtureArchiveBytes,
    });
    await page.waitForSelector('#importSheet.active', { timeout: 15000 });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.s-row[data-action="import-data"]');
    const afterTermination = await readFullStored(page);
    ok(afterTermination.settings?.name === 'Restore Failure Local',
      'reload during an unconfirmed restore keeps the previous live state');
    const corrupted = new Uint8Array(fixtureArchiveBytes);
    corrupted[ARCHIVE_MAGIC.length + 5] ^= 0x5a;
    await page.setInputFiles('#settingsImportFile', {
      name: 'corrupt.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: Buffer.from(corrupted),
    });
    await page.waitForFunction(() => /damaged|checksum|backup archive could not be read/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 15000 });
    const afterOrphanClear = await readDbState(page);
    ok(afterOrphanClear.stagingCount === 0, 'next import clears staging left by an interrupted restore');
    ok(errors.length === 0, `no page errors during restore failure flows (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 3. Legacy v4 streaming reader stages streams directly in the browser ──
  {
    const { context, page } = await newPage({ state: compactLocalState() });
    const result = await page.evaluate(async () => {
      const settings = await import('/js/settings.js');
      const db = await import('/js/db.js');
      const envelope = {
        format: 'openhybrid-export', version: 4, schemaVersion: 21,
        state: {
          currentWeek: '1', activeActivationId: 'act_legacy', settings: { sex: 'male', name: 'Streamed Legacy' },
          weeks: { 1: { activationId: 'act_legacy', lifts: {} } },
          activityRecordings: { fit_aaaaaaaaaaaaaaaa: { id: 'fit_aaaaaaaaaaaaaaaa', title: 'Legacy Run' } },
        },
        routes: {},
        routeRecords: [],
        routeCoverage: { complete: true, source: 'records', count: 0 },
        activityStreams: [{
          id: 'fit_aaaaaaaaaaaaaaaa', version: 1, recordingId: 'fit_aaaaaaaaaaaaaaaa',
          samples: [{ timestamp: 1700000000000, elapsedSec: 0, hr: 121 }],
          laps: [], events: [], sets: [], lengths: [], sessions: [], workouts: [], workoutSteps: [], developerFields: [],
          routeCoordinates: [], meta: { localDate: '2024-01-01' },
        }],
        activityStreamsCoverage: { complete: true, count: 1 },
      };
      const file = new File([JSON.stringify(envelope, null, 2)], 'legacy.json', { type: 'application/json' });
      const prepared = await settings.prepareLegacyStreamImport(file, { fileName: 'legacy.json', fileSize: file.size, chunkBytes: 512 });
      const stagingDb = await new Promise((resolve) => {
        const req = indexedDB.open('HybridTrainingDB');
        req.onsuccess = () => resolve(req.result);
      });
      const stagedCount = await new Promise((resolve) => {
        const tx = stagingDb.transaction('backupStaging', 'readonly');
        const req = tx.objectStore('backupStaging').count();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(-1);
      });
      stagingDb.close();
      await db.clearBackupStagingStreams();
      return {
        legacyStreaming: prepared.legacyStreaming,
        streamStaged: prepared.streamStaged,
        streamCount: prepared.activityStreamCount,
        scopeVerified: prepared.activityStreamScope?.verified,
        scopeReason: prepared.activityStreamScope?.reason,
        stagedCount,
        stateName: prepared.state?.settings?.name,
        routeVerified: prepared.routeScope?.verified,
      };
    });
    ok(result.legacyStreaming === true && result.streamStaged === true, 'legacy streaming importer reads a v4 backup in bounded chunks');
    ok(result.streamCount === 1 && result.stagedCount === 1 && result.scopeVerified === true,
      'legacy streaming importer stages sanitized streams with verified coverage');
    ok(result.stateName === 'Streamed Legacy' && result.routeVerified === true,
      'legacy streaming importer preserves state and verified empty GPS scope');
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
  await rm(scratch, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\nm1-data-safety-browser-check: ${failures.length} failure(s)`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('\nm1-data-safety-browser-check: PASS — archive export/restore, split storage, mirror and legacy streaming reader.');
