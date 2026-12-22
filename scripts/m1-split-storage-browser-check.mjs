// =============================================================================
// M1.2 SPLIT-STORAGE BROWSER CHECK
//
// Real Chromium scenarios for the separate archived-week/recording slice DB:
//   • interrupted migration (compact write quota failure) keeps the legacy full
//     bytes untouched, cleans orphan token rows and retries cleanly next boot
//   • old cached-client writes to the compact root are merged into the token and
//     re-verified before the snapshot drops them
//   • rapid successive archived edits serialize without losing the second change
//   • Android mirror recovery restores the full state and re-splits it safely
//   • Reset clears compact storage, slice rows, staging and recovered state
//   • simultaneous startup, reload and backup restore keep the actual archived
//     workout sets/notes/stats and recording metadata (not just row counts)
//   • cleanup ordering retains the rolling pre-import backup token and sweeps
//     abandoned orphan tokens
//   • browsers without Web Locks use the conservative no-mutex fallback: complete
//     tokens are never swept by a concurrent tab, and reload recovers history
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildCompactSnapshot, mintSliceToken, STORAGE_SPLIT_VERSION } from '../js/state/split-storage.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const STORAGE_KEY = 'hybrid_engine_v2_state';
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
const CLOCK = Date.parse('2026-12-19T09:00:00+11:00');
const REC_A = 'fit_aaaaaaaaaaaaaaaa';
const REC_B = 'fit_bbbbbbbbbbbbbbbb';

function richState() {
  const week = (start, lift) => ({
    activationId: 'act_live', programId: 'hybrid_engine', dates: { mon: start },
    lifts: { mon: { [lift]: [{ c: true, w: '100', r: '5' }] } },
    liftOrder: { mon: [lift] }, liftMeta: { mon: {} }, notes: { mon: `${lift} note` },
    gymRpe: { mon: '8' }, gymStats: { mon: { time: '50:00' } },
    sessionStatus: { mon: 'finished' }, sessionSummary: { mon: { completedSets: 1 } },
    runs: {}, runSessions: {},
  });
  return {
    schemaVersion: 21, currentWeek: '2', activeProgramId: 'hybrid_engine', activeActivationId: 'act_live',
    weekStartedAt: '2026-12-14', onboardingComplete: true,
    settings: { sex: 'male', name: 'Split Athlete', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true },
    weeks: {
      1: week('2026-12-07', 'Back Squat'),
      2: week('2026-12-14', 'Barbell Bench Press'),
      'arch:act_old:1': { ...week('2025-01-06', 'Back Squat'), activationId: 'act_old' },
      [`arch:fit:${REC_A}`]: { activationId: 'imported', programId: 'imported', sessionId: 'run_a', dates: { sat: '2025-06-14' }, lifts: { sat: {} }, notes: { sat: '' }, gymRpe: {}, gymStats: {}, sessionStatus: { sat: 'finished' }, runs: {}, runSessions: {} },
    },
    activityRecordings: {
      [REC_A]: {
        id: REC_A, title: 'Old Run A', originalTitle: 'Old Run A', activityType: 'running', localDate: '2025-06-14',
        startTs: Date.parse('2025-06-14T06:00:00+10:00'), endTs: Date.parse('2025-06-14T06:25:00+10:00'),
        fileName: 'old-run-a.fit', linkedActivityId: `run:${REC_A}`, standaloneActivityId: `run:${REC_A}`,
        attachedWeekKey: `arch:fit:${REC_A}`, attachedDay: 'sat', attachmentKind: 'standalone', updatedAt: 1750000000000,
      },
    },
    activityTitles: {},
    bodyWeightLog: [{ date: '2025-01-06', weight: 82 }], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [], weekSchedule: {}, prGoals: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
  };
}

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label, detail = '') => {
  if (condition) console.log(`  ok · ${label}${detail ? ` (${detail})` : ''}`);
  else { failures.push(label); console.error(`FAIL: ${label}${detail ? ` (${detail})` : ''}`); }
};

async function rawSlices(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('HybridStateSlicesDB', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise((resolve) => {
      const out = [];
      const tx = db.transaction(['archivedWeeks', 'recordings'], 'readonly');
      for (const storeName of ['archivedWeeks', 'recordings']) {
        const req = tx.objectStore(storeName).openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          out.push({ store: storeName, key: String(cursor.key) });
          cursor.continue();
        };
      }
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => resolve([]);
    });
    db.close();
    const tokens = [...new Set(rows.map((row) => String(row.key).split('\u0000')[0]).filter(Boolean))];
    return { count: rows.length, tokens, rows };
  });
}

async function storedHydrated(page) {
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

/** Actual archived workout + recording content from live app state. */
async function appProof(page) {
  return page.evaluate(async () => {
    const stateMod = await import('/js/state.js');
    const s = stateMod.appState;
    const week = s.weeks?.['arch:act_old:1'];
    const rec = s.activityRecordings?.['fit_aaaaaaaaaaaaaaaa'];
    const set = week?.lifts?.mon?.['Back Squat']?.[0];
    return {
      name: s.settings?.name || '',
      week: {
        activationId: week?.activationId || null,
        programId: week?.programId || null,
        date: week?.dates?.mon || null,
        set: set ? { c: set.c, w: set.w, r: set.r } : null,
        note: week?.notes?.mon || null,
        rpe: week?.gymRpe?.mon || null,
        time: week?.gymStats?.mon?.time || null,
        status: week?.sessionStatus?.mon || null,
        completedSets: week?.sessionSummary?.mon?.completedSets ?? null,
      },
      recording: rec ? {
        id: rec.id, title: rec.title, activityType: rec.activityType, localDate: rec.localDate,
        attachedWeekKey: rec.attachedWeekKey, attachedDay: rec.attachedDay, attachmentKind: rec.attachmentKind,
      } : null,
    };
  });
}

function proofComplete(proof, expectedName = 'Split Athlete') {
  return proof?.name === expectedName
    && proof.week?.activationId === 'act_old'
    && proof.week?.programId === 'hybrid_engine'
    && proof.week?.date === '2025-01-06'
    && proof.week?.set?.c === true && proof.week?.set?.w === '100' && proof.week?.set?.r === '5'
    && proof.week?.note === 'Back Squat note'
    && proof.week?.rpe === '8' && proof.week?.time === '50:00'
    && proof.week?.status === 'finished' && proof.week?.completedSets === 1
    && proof.recording?.id === REC_A
    && proof.recording?.title === 'Old Run A'
    && proof.recording?.activityType === 'running'
    && proof.recording?.localDate === '2025-06-14'
    && proof.recording?.attachedWeekKey === `arch:fit:${REC_A}`
    && proof.recording?.attachedDay === 'sat'
    && proof.recording?.attachmentKind === 'standalone';
}

const scratch = await mkdtemp(path.join(tmpdir(), 'openhybrid-split-check-'));

try {
  // ── 1. Interrupted migration keeps legacy bytes, cleans orphan token, retries
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      const orig = Storage.prototype.setItem;
      window.__m1OrigSetItem = orig;
      window.__m1BlockCompact = sessionStorage.getItem('m1AllowCompact') !== '1';
      Storage.prototype.setItem = function setItem(name, value) {
        if (window.__m1BlockCompact && name === key && typeof value === 'string' && value.includes('storageSplitVersion')) {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        return orig.call(this, name, value);
      };
    }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await page.waitForTimeout(250);
    const first = await page.evaluate((key) => {
      const raw = localStorage.getItem(key) || '';
      const parsed = JSON.parse(raw || '{}');
      return {
        hasMarker: parsed.storageSplitVersion === 1,
        rawHasArchive: raw.includes('arch:act_old:1'),
        weeks: Object.keys(parsed.weeks || {}),
      };
    }, STORAGE_KEY);
    ok(first.hasMarker === false && first.rawHasArchive === true,
      'failed compact migration leaves legacy full bytes intact');
    const slicesAfterFail = await rawSlices(page);
    ok(slicesAfterFail.count === 0, 'failed compact migration removes its uncommitted token rows', `rows=${slicesAfterFail.count}`);
    const live = await storedHydrated(page);
    ok(live.weeks?.['arch:act_old:1'] && live.weeks?.['arch:act_fit_placeholder'] === undefined,
      'legacy state remains readable after the interrupted migration');
    await page.evaluate(() => { window.__m1BlockCompact = false; sessionStorage.setItem('m1AllowCompact', '1'); });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function');
    await page.waitForTimeout(250);
    const migrated = await page.evaluate((key) => {
      const raw = localStorage.getItem(key) || '';
      const parsed = JSON.parse(raw || '{}');
      return {
        marker: parsed.storageSplitVersion,
        token: parsed.storageSliceToken,
        weeks: Object.keys(parsed.weeks || {}),
        recordings: Object.keys(parsed.activityRecordings || {}),
        chars: raw.length,
      };
    }, STORAGE_KEY);
    ok(migrated.marker === 1 && typeof migrated.token === 'string', 'next boot retries and commits split migration');
    ok(!migrated.weeks.some((key) => key.startsWith('arch:')) && migrated.recordings.length === 0,
      'retried compact snapshot excludes archived weeks and recordings');
    const hydrated = await storedHydrated(page);
    ok(hydrated.weeks?.['arch:act_old:1']?.notes?.mon === 'Back Squat note' && hydrated.activityRecordings?.[REC_A]?.title === 'Old Run A',
      'split snapshot hydrates the archived week and recording after retry');
    await context.close();
  }

  // ── 2. Old cached-client root extras merge into the token; rapid edits serialize
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await page.waitForTimeout(250);

    // Simulate an older cached client spreading the compact snapshot while
    // adding a recording/archived week and preserving the root token markers.
    await page.evaluate((key) => {
      const compact = JSON.parse(localStorage.getItem(key) || '{}');
      if (compact.storageSplitVersion !== 1) throw new Error('fixture was not split');
      compact.weeks['arch:oldclient:9'] = {
        activationId: 'act_oldclient', programId: 'hybrid_engine',
        dates: { mon: '2024-09-02' }, lifts: { mon: { 'Back Squat': [{ c: true, w: '80', r: '5' }] } },
        notes: { mon: 'Added by old cached client' }, sessionStatus: { mon: 'finished' }, runs: {}, runSessions: {},
      };
      compact.activityRecordings[ 'fit_oldclient_00000000' ] = {
        id: 'fit_oldclient_00000000', title: 'Old client recording', activityType: 'running', localDate: '2024-09-03',
      };
      localStorage.setItem(key, JSON.stringify(compact));
    }, STORAGE_KEY);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await page.waitForTimeout(300);
    const merged = await page.evaluate((key) => {
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      return {
        marker: parsed.storageSplitVersion,
        counts: parsed.storageSliceCounts,
        rootArchived: Object.keys(parsed.weeks || {}).filter((k) => k.startsWith('arch:')),
        rootRecordings: Object.keys(parsed.activityRecordings || {}),
      };
    }, STORAGE_KEY);
    ok(merged.marker === 1 && merged.counts?.archivedWeeks === 3 && merged.counts?.recordings === 2,
      'old-client root additions update the compact slice counts', JSON.stringify(merged.counts));
    ok(merged.rootArchived.length === 0 && merged.rootRecordings.length === 0, 'merged compact snapshot drops root extras');
    const hydrated = await storedHydrated(page);
    ok(hydrated.weeks?.['arch:oldclient:9']?.notes?.mon === 'Added by old cached client'
      && hydrated.activityRecordings?.['fit_oldclient_00000000']?.title === 'Old client recording',
    'old cached-client additions survive reload with original history');
    ok(hydrated.weeks?.['arch:act_old:1'] && hydrated.activityRecordings?.[REC_A]?.title === 'Old Run A',
      'original archived week and recording are preserved');

    // Rapid successive archived-week edits while the first save awaits IDB.
    const rapid = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      const first = stateMod.saveStateToLocalStorage(true).catch(() => false);
      // First mutation before the save promise settles; second mutation lands
      // immediately after (the old race dropped one of these).
      const week = stateMod.appState.weeks['arch:act_old:1'];
      week.notes.mon = 'Rapid edit one';
      split.markArchivedWeekDirty('arch:act_old:1');
      const save1 = stateMod.saveStateToLocalStorage(true);
      week.notes.mon = 'Rapid edit two';
      split.markArchivedWeekDirty('arch:act_old:1');
      const save2 = stateMod.saveStateToLocalStorage(true);
      const results = await Promise.all([first, save1, save2]);
      return { results };
    });
    ok(rapid.results.every((value) => value !== false), 'rapid archived saves settle without reporting failure', JSON.stringify(rapid.results));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function');
    await page.waitForTimeout(200);
    const afterRapid = await storedHydrated(page);
    ok(afterRapid.weeks?.['arch:act_old:1']?.notes?.mon === 'Rapid edit two',
      'rapid successive archived edits keep the latest committed note', afterRapid.weeks?.['arch:act_old:1']?.notes?.mon);
    await context.close();
  }

  // ── 3. Android mirror recovery restores full state and re-splits it ───────
  {
    const full = richState();
    full.weeks['arch:mirror:1'] = {
      activationId: 'act_mirror', programId: 'hybrid_engine', dates: { tue: '2024-02-06' },
      lifts: { tue: {} }, notes: { tue: 'Recovered archived history' }, runs: {}, runSessions: {},
    };
    full.activityRecordings[REC_B] = { id: REC_B, title: 'Recovered recording', activityType: 'cycling', localDate: '2024-02-07' };
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(([key, value]) => {
      if (localStorage.getItem('m1MirrorSeeded')) return;
      localStorage.clear();
      window.__mirrorJson = value;
      window.__mirrorWrites = [];
      const reply = (id, payload) => queueMicrotask(() => window.__openhybridStateMirrorCB?.[id]?.(JSON.stringify(payload)));
      window.HybridStateMirrorBridge = {
        read(id) { reply(id, { status: 'ok', json: window.__mirrorJson, savedAt: '2026-12-19T08:00:00.000Z' }); },
        write(json, id) { window.__mirrorWrites.push(json); reply(id, { status: 'saved' }); },
        clear(id) { reply(id, { status: 'cleared' }); },
        status(id) { reply(id, { status: 'ok' }); },
      };
      localStorage.setItem('m1MirrorSeeded', '1');
    }, [STORAGE_KEY, JSON.stringify(full)]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await page.waitForTimeout(300);
    const recoveredRaw = await page.evaluate((key) => {
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      return {
        marker: parsed.storageSplitVersion,
        token: parsed.storageSliceToken,
        weeks: Object.keys(parsed.weeks || {}),
      };
    }, STORAGE_KEY);
    ok(recoveredRaw.marker === 1 && !recoveredRaw.weeks.some((key) => key.startsWith('arch:')),
      'mirror-recovered full state is written back as a compact split snapshot');
    const recovered = await storedHydrated(page);
    ok(recovered.weeks?.['arch:mirror:1']?.notes?.tue === 'Recovered archived history'
      && recovered.activityRecordings?.[REC_B]?.title === 'Recovered recording',
    'mirror recovery preserves archived weeks and recordings through the slice DB');
    await page.evaluate(async () => { const stateMod = await import('/js/state.js'); await stateMod.saveStateToLocalStorage(true); });
    await page.waitForFunction(() => window.__mirrorWrites?.length > 0, null, { timeout: 8000 });
    const mirrorPayload = JSON.parse(await page.evaluate(() => window.__mirrorWrites.at(-1)));
    ok(!!mirrorPayload.weeks?.['arch:mirror:1'] && mirrorPayload.activityRecordings?.[REC_B]?.title === 'Recovered recording',
      'subsequent Android mirror writes still contain the complete full state');
    await context.close();
  }

  // ── 4. Reset clears compact storage, slices, staging and the mirror ───────
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      window.__mirrorWrites = [];
      const reply = (id, payload) => queueMicrotask(() => window.__openhybridStateMirrorCB?.[id]?.(JSON.stringify(payload)));
      window.HybridStateMirrorBridge = {
        read(id) { reply(id, { status: 'empty' }); },
        write(json, id) { window.__mirrorWrites.push(json); reply(id, { status: 'saved' }); },
        clear(id) { reply(id, { status: 'cleared' }); },
        status(id) { reply(id, { status: 'ok' }); },
      };
    }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
    await page.waitForSelector('.s-row[data-action="reset-all-data"]', { timeout: 15000 });
    await page.waitForTimeout(200);
    // Add a staged stream so reset must clear staging too.
    await page.evaluate(async () => {
      const db = await import('/js/db.js');
      await db.putBackupStagingStreams([{
        id: 'fit_staged_00000000', version: 1, recordingId: 'fit_staged_00000000',
        samples: [{ timestamp: 1700000000000, elapsedSec: 0, hr: 120 }],
        laps: [], events: [], sets: [], lengths: [], sessions: [], workouts: [], workoutSteps: [],
        developerFields: [], routeCoordinates: [], meta: {},
      }]);
    });
    await page.click('.s-row[data-action="reset-all-data"]');
    await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
    await page.click('.cmodal-overlay [data-cm="ok"]');
    await page.waitForSelector('.cmodal-overlay [data-cm="input"]');
    await page.fill('.cmodal-overlay [data-cm="input"]', 'DELETE');
    await page.click('.cmodal-overlay [data-cm="ok"]');
    await page.waitForFunction(() => /Data cleared/i.test(document.getElementById('sysToast')?.textContent || ''), null, { timeout: 8000 });
    await page.waitForTimeout(300);
    const cleared = await page.evaluate(async (key) => {
      const stateKeys = Object.keys(localStorage).filter((name) => name.startsWith(key));
      const db = await new Promise((resolve) => {
        const req = indexedDB.open('HybridTrainingDB');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
      let staging = -1;
      if (db && db.objectStoreNames.contains('backupStaging')) {
        staging = await new Promise((resolve) => {
          const tx = db.transaction('backupStaging', 'readonly');
          const req = tx.objectStore('backupStaging').count();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(-1);
        });
      }
      if (db) db.close();
      return { stateKeys, staging, mirrorWrites: window.__mirrorWrites.length };
    }, STORAGE_KEY);
    const slicesAfterReset = await rawSlices(page);
    ok(cleared.stateKeys.length === 0, 'Reset removes compact storage, migration snapshot and rolling backup keys', cleared.stateKeys.join(','));
    ok(slicesAfterReset.count === 0, 'Reset clears separate split slice rows', `rows=${slicesAfterReset.count}`);
    ok(cleared.staging === 0, 'Reset clears staged backup stream rows', `staging=${cleared.staging}`);
    // The reset reload creates a fresh local profile; nothing from the old split token survives.
    await page.waitForLoadState('load');
    await page.waitForTimeout(400);
    const afterReload = await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      if (!raw) return { empty: true };
      const parsed = JSON.parse(raw);
      return {
        empty: false,
        archived: Object.keys(parsed.weeks || {}).filter((k) => k.startsWith('arch:')),
        recordings: Object.keys(parsed.activityRecordings || {}),
        onboarding: parsed.settings?.onboardingComplete === true,
      };
    }, STORAGE_KEY);
    ok(afterReload.empty || (afterReload.archived.length === 0 && afterReload.recordings.length === 0 && afterReload.onboarding === false),
      'after Reset reload no old archived history or recordings return', JSON.stringify(afterReload));
    await context.close();
  }

  // ── 4b. Migration slice-write failure falls back safely; crash orphan cleans ─
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      window.__m1BlockSliceMigration = sessionStorage.getItem('m1SliceMigrationBlocked') !== '0';
      const origPut = IDBObjectStore.prototype.put;
      window.__m1OrigSlicePut = origPut;
      IDBObjectStore.prototype.put = function put(val, k) {
        if (window.__m1BlockSliceMigration && (this.name === 'archivedWeeks' || this.name === 'recordings')) {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        return origPut.call(this, val, k);
      };
    }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await page.waitForTimeout(250);
    const sliceFailBoot = await page.evaluate(async (key) => {
      const stateMod = await import('/js/state.js');
      const raw = localStorage.getItem(key) || '';
      const parsed = JSON.parse(raw || '{}');
      return {
        marker: parsed.storageSplitVersion || null,
        archived: !!stateMod.appState.weeks?.['arch:act_old:1'],
        recording: stateMod.appState.activityRecordings?.['fit_aaaaaaaaaaaaaaaa']?.title || '',
        rootHasArchive: raw.includes('arch:act_old:1'),
      };
    }, STORAGE_KEY);
    ok(sliceFailBoot.marker === null && sliceFailBoot.rootHasArchive && sliceFailBoot.archived
      && sliceFailBoot.recording === 'Old Run A',
    'failed slice transaction during legacy migration keeps legacy full state readable');
    // Saving while slice DB is still unavailable uses the full fallback path.
    const fallbackSave = await page.evaluate(async (key) => {
      const stateMod = await import('/js/state.js');
      stateMod.appState.settings.name = 'Fallback full save';
      const saved = await stateMod.saveStateToLocalStorage(true);
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      return { saved, marker: parsed.storageSplitVersion || null, archived: !!parsed.weeks?.['arch:act_old:1'] };
    }, STORAGE_KEY);
    ok(fallbackSave.saved && fallbackSave.marker === null && fallbackSave.archived,
      'fallback full-state save works after slice migration failure');
    // Unblock and reload -> migration retries and cleans up an orphan token row
    // from a simulated crash before compact root write.
    await page.evaluate(() => {
      window.__m1BlockSliceMigration = false;
      sessionStorage.setItem('m1SliceMigrationBlocked', '0');
    });
    const orphan = await page.evaluate(async () => {
      const split = await import('/js/state/split-storage.js');
      const token = 'tok_orphancrash12345';
      const rich = {
        archivedWeeks: { 'arch:orphan:1': { activationId: 'act_orphan', dates: { mon: '2024-01-01' }, lifts: {} } },
        recordings: { fit_orphan_00000000: { id: 'fit_orphan_00000000', title: 'Orphan' } },
      };
      const wrote = await split.writeTokenSlices(token, rich);
      return { wrote: wrote.ok, token };
    });
    ok(orphan.wrote, 'seeded an orphan token from an interrupted migration boundary');
    // Seed a rolling pre-import backup snapshot under its own committed token.
    // The boot cleanup must sweep the abandoned orphan but retain this backup.
    const backupToken = 'tok_backupcrash12345';
    const backupSeeded = await page.evaluate(async ({ token, state }) => {
      const split = await import('/js/state/split-storage.js');
      const wrote = await split.writeTokenSlices(token, split.splitStateSlices(state));
      const compact = split.buildCompactSnapshot(state, { token });
      localStorage.setItem('hybrid_engine_v2_state_backup', JSON.stringify(compact));
      return wrote.ok;
    }, { token: backupToken, state: richState() });
    ok(backupSeeded, 'seeded a rolling backup token with archived history and recordings');
    // Reset root to legacy state to simulate boot before compact commit.
    await page.evaluate(([key, value]) => { localStorage.setItem(key, JSON.stringify(value)); }, [STORAGE_KEY, richState()]);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await page.waitForTimeout(300);
    const afterRetry = await page.evaluate(async (key) => {
      const split = await import('/js/state/split-storage.js');
      const root = JSON.parse(localStorage.getItem(key) || '{}');
      const orphanSlices = await split.readTokenSlices('tok_orphancrash12345');
      const main = root.storageSliceToken ? await split.readTokenSlices(root.storageSliceToken) : null;
      return {
        marker: root.storageSplitVersion || null,
        rootArchived: Object.keys(root.weeks || {}).filter((k) => k.startsWith('arch:')),
        orphanRows: orphanSlices.counts.archivedWeeks + orphanSlices.counts.recordings,
        mainCounts: main?.counts,
        archivedNote: main?.archivedWeeks?.['arch:act_old:1']?.notes?.mon || '',
      };
    }, STORAGE_KEY);
    ok(afterRetry.marker === 1 && afterRetry.rootArchived.length === 0 && afterRetry.mainCounts?.archivedWeeks === 2
      && afterRetry.archivedNote === 'Back Squat note',
    'retry after interrupted migration commits split storage with full history', JSON.stringify(afterRetry.mainCounts));
    ok(afterRetry.orphanRows === 0, 'retry cleans orphan slice rows left by an interrupted migration');
    const backupAfterRetry = await page.evaluate(async () => {
      const split = await import('/js/state/split-storage.js');
      const stateMod = await import('/js/state.js');
      const raw = localStorage.getItem('hybrid_engine_v2_state_backup') || '';
      const parsed = JSON.parse(raw || '{}');
      const slices = parsed.storageSliceToken ? await split.readTokenSlices(parsed.storageSliceToken) : null;
      const full = raw ? await stateMod.materializeStoredStateRaw(raw) : null;
      const week = full?.weeks?.['arch:act_old:1'];
      return {
        token: parsed.storageSliceToken || null,
        counts: slices?.counts || null,
        note: week?.notes?.mon || null,
        lift: week?.lifts?.mon?.['Back Squat']?.[0] || null,
        recording: full?.activityRecordings?.fit_aaaaaaaaaaaaaaaa?.title || null,
      };
    });
    ok(backupAfterRetry.token === backupToken && backupAfterRetry.counts?.archivedWeeks === 2
      && backupAfterRetry.counts?.recordings === 1 && backupAfterRetry.note === 'Back Squat note'
      && backupAfterRetry.lift?.w === '100' && backupAfterRetry.recording === 'Old Run A',
    'orphan cleanup retains rolling backup token rows and complete restore content', JSON.stringify(backupAfterRetry.counts));
    await context.close();
  }

  // ── 4c. Two tabs booting the same legacy document serialize migration,
  // then reload and restore an actual OHB backup with full content checks ────
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney', acceptDownloads: true });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
    const first = await context.newPage();
    const second = await context.newPage();
    await Promise.all([
      first.goto(base, { waitUntil: 'load' }),
      second.goto(base, { waitUntil: 'load' }),
    ]);
    await Promise.all([
      first.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard')),
      second.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard')),
    ]);
    await first.waitForTimeout(500);
    const root = await first.evaluate(async (key) => {
      const split = await import('/js/state/split-storage.js');
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      const loaded = await split.readSplitSnapshotState(parsed);
      return {
        loaded: loaded?.ok, token: parsed.storageSliceToken,
        note: loaded?.state?.weeks?.['arch:act_old:1']?.notes?.mon || null,
        recording: loaded?.state?.activityRecordings?.['fit_aaaaaaaaaaaaaaaa']?.title || null,
      };
    }, STORAGE_KEY);
    const slicesAfterBoot = await rawSlices(first);
    const secondHydrated = await storedHydrated(second);
    ok(root.loaded && slicesAfterBoot.tokens.length === 1 && slicesAfterBoot.tokens[0] === root.token
      && root.note === 'Back Squat note' && root.recording === 'Old Run A',
    'concurrent legacy boot locks migration, publishes one complete token and cleans the loser', JSON.stringify({ tokens: slicesAfterBoot.tokens }));
    ok(secondHydrated.weeks?.['arch:act_old:1']?.notes?.mon === 'Back Squat note'
      && secondHydrated.activityRecordings?.[REC_A]?.title === 'Old Run A',
    'both tabs keep complete archived history and recording after concurrent migration');
    const bootProofFirst = await appProof(first);
    const bootProofSecond = await appProof(second);
    ok(proofComplete(bootProofFirst) && proofComplete(bootProofSecond),
      'both tabs hydrate archived sets, notes, stats and recording metadata after simultaneous startup');

    // Reload both tabs and re-check the actual content, not only row counts.
    await Promise.all([
      first.reload({ waitUntil: 'load' }),
      second.reload({ waitUntil: 'load' }),
    ]);
    await Promise.all([
      first.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard')),
      second.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard')),
    ]);
    const reloadProofFirst = await appProof(first);
    const reloadProofSecond = await appProof(second);
    ok(proofComplete(reloadProofFirst) && proofComplete(reloadProofSecond),
      'simultaneous startup + reload keep the complete archived workout and recording in both tabs');
    const reloadSlices = await rawSlices(first);
    ok(reloadSlices.tokens.length === 1 && reloadSlices.tokens[0] === (await first.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').storageSliceToken, STORAGE_KEY)),
      'reload after concurrent migration keeps one committed token with its slice rows');

    // Export a real OHB backup, mutate the live profile, restore via Replace,
    // then prove the backup token itself survived cleanup and still restores.
    await first.goto(`${base}/#/settings/data`, { waitUntil: 'load' });
    await first.waitForSelector('.s-row[data-action="export-data"]', { timeout: 15000 });
    await first.waitForTimeout(200);
    const [download] = await Promise.all([
      first.waitForEvent('download', { timeout: 30000 }),
      first.click('.s-row[data-action="export-data"]'),
    ]);
    const archivePath = path.join(scratch, 'after-concurrent.ohb');
    await download.saveAs(archivePath);
    const archiveBytes = await readFile(archivePath);
    await first.waitForFunction(() => /Complete backup|Download started/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 20000 });
    ok(archiveBytes.length > 100 && archiveBytes.subarray(0, 10).toString('ascii') === 'OPENHYBRID',
      'concurrent-migrated history exports as a non-empty OHB backup', `${archiveBytes.length} bytes`);
    const mutated = await first.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      stateMod.appState.settings.name = 'Mutated before restore';
      await stateMod.saveStateToLocalStorage(true);
      return stateMod.appState.settings.name;
    });
    ok(mutated === 'Mutated before restore', 'pre-restore profile mutation saved');
    await first.waitForSelector('.s-row[data-action="import-data"]', { timeout: 15000 });
    await first.setInputFiles('#settingsImportFile', {
      name: 'after-concurrent.ohb', mimeType: 'application/vnd.openhybrid.backup', buffer: archiveBytes,
    });
    await first.waitForSelector('#importSheet.active', { timeout: 15000 });
    await first.click('[data-imp-mode="replace"]');
    await first.fill('#importConfirmInput', 'REPLACE');
    await first.click('#importSheetPrimary');
    await first.waitForSelector('#importResultSummary', { timeout: 30000 });
    const outcomeText = await first.locator('#importSheet').innerText();
    ok(!/could not be restored|could not be saved|could not be updated/i.test(outcomeText),
      'OHB Replace after concurrent migration reports no restore failure');
    await Promise.all([
      first.waitForNavigation({ waitUntil: 'load' }).catch(() => {}),
      first.click('#importReloadBtn'),
    ]);
    await first.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    const restoredProof = await appProof(first);
    ok(proofComplete(restoredProof),
      'OHB backup restore after simultaneous startup + reload keeps archived workouts and recordings', JSON.stringify(restoredProof));
    const restoredRoot = await first.evaluate(async (key) => {
      const split = await import('/js/state/split-storage.js');
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      const loaded = await split.readSplitSnapshotState(parsed);
      return {
        marker: parsed.storageSplitVersion,
        token: parsed.storageSliceToken || null,
        loaded: loaded?.ok,
        note: loaded?.state?.weeks?.['arch:act_old:1']?.notes?.mon || null,
      };
    }, STORAGE_KEY);
    ok(restoredRoot.marker === 1 && restoredRoot.loaded && restoredRoot.token !== null
      && restoredRoot.note === 'Back Squat note',
    'restored state persists as compact split storage with complete archived slices');
    const backupProof = await first.evaluate(async () => {
      const split = await import('/js/state/split-storage.js');
      const stateMod = await import('/js/state.js');
      const raw = localStorage.getItem('hybrid_engine_v2_state_backup') || '';
      const parsed = JSON.parse(raw || '{}');
      const slices = parsed.storageSliceToken ? await split.readTokenSlices(parsed.storageSliceToken) : null;
      const full = raw ? await stateMod.materializeStoredStateRaw(raw) : null;
      const week = full?.weeks?.['arch:act_old:1'];
      return {
        token: parsed.storageSliceToken || null,
        counts: slices?.counts || null,
        note: week?.notes?.mon || null,
        lift: week?.lifts?.mon?.['Back Squat']?.[0] || null,
        recording: full?.activityRecordings?.fit_aaaaaaaaaaaaaaaa?.title || null,
        backupName: full?.settings?.name || null,
      };
    });
    ok(backupProof.token && backupProof.counts?.archivedWeeks === 2 && backupProof.counts?.recordings === 1
      && backupProof.note === 'Back Squat note' && backupProof.lift?.w === '100'
      && backupProof.recording === 'Old Run A' && backupProof.backupName === 'Mutated before restore',
    'rolling pre-import backup token survives cleanup and restores full pre-restore history', JSON.stringify(backupProof.counts));
    await context.close();
  }

  // ── 4d. No Web Locks API: conservative fallback preserves committed data ───
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(() => {
      try {
        Object.defineProperty(Navigator.prototype, 'locks', { configurable: true, get() { return undefined; } });
      } catch { /* ignore */ }
      try {
        Object.defineProperty(window.navigator, 'locks', { configurable: true, get() { return undefined; } });
      } catch { /* ignore */ }
    });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    const first = await context.newPage();
    const second = await context.newPage();
    await Promise.all([
      first.goto(base, { waitUntil: 'load' }),
      second.goto(base, { waitUntil: 'load' }),
    ]);
    const locksSupport = await Promise.all([
      first.evaluate(() => typeof navigator.locks),
      second.evaluate(() => typeof navigator.locks),
    ]);
    ok(locksSupport.every((value) => value === 'undefined'),
      'test context runs without the Web Locks API');
    await Promise.all([
      first.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard')),
      second.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard')),
    ]);
    await first.waitForTimeout(500);
    const root = await first.evaluate(async (key) => {
      const split = await import('/js/state/split-storage.js');
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      const loaded = await split.readSplitSnapshotState(parsed);
      return { loaded: loaded?.ok, token: parsed.storageSliceToken || null, note: loaded?.state?.weeks?.['arch:act_old:1']?.notes?.mon || null };
    }, STORAGE_KEY);
    const slicesAfterBoot = await rawSlices(first);
    ok(root.loaded && !!root.token && slicesAfterBoot.tokens.includes(root.token)
      && root.note === 'Back Squat note',
    'without Web Locks a simultaneous boot keeps its committed token and complete root readable', JSON.stringify({ tokens: slicesAfterBoot.tokens }));
    const secondHydrated = await storedHydrated(second);
    ok(secondHydrated.weeks?.['arch:act_old:1']?.notes?.mon === 'Back Squat note'
      && secondHydrated.activityRecordings?.[REC_A]?.title === 'Old Run A',
    'without Web Locks both tabs retain archived history and recording');
    await Promise.all([
      first.reload({ waitUntil: 'load' }),
      second.reload({ waitUntil: 'load' }),
    ]);
    await Promise.all([
      first.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard')),
      second.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard')),
    ]);
    const reloadProofFirst = await appProof(first);
    const reloadProofSecond = await appProof(second);
    ok(proofComplete(reloadProofFirst) && proofComplete(reloadProofSecond),
      'without Web Locks both tabs reload the complete archived workout and recording after simultaneous startup');
    const reloadSlices = await rawSlices(first);
    const currentToken = await first.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').storageSliceToken || null, STORAGE_KEY);
    ok(!!currentToken && reloadSlices.tokens.includes(currentToken),
      'without Web Locks the committed token rows remain present after reload', JSON.stringify({ tokens: reloadSlices.tokens, currentToken }));
    await context.close();
  }

  // ── 4e. Early legacy read + late committed compact root adopts the token ───
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(pinClock, CLOCK);
    const first = await context.newPage();
    await first.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [STORAGE_KEY, JSON.stringify(richState())]);
    await first.goto(base, { waitUntil: 'load' });
    await first.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await first.waitForTimeout(250);
    const committed = await first.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      stateMod.appState.settings.name = 'Committed by another tab';
      stateMod.appState.weeks['arch:act_old:1'].notes.mon = 'Committed token note';
      split.markArchivedWeekDirty('arch:act_old:1');
      await stateMod.saveStateToLocalStorage(true);
      const root = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return { token: root.storageSliceToken || null, counts: root.storageSliceCounts || null };
    });
    ok(!!committed.token, 'first tab committed a current split generation', committed.token);
    const legacySnapshot = JSON.stringify(richState());
    const second = await context.newPage();
    await second.addInitScript(([key, staleJson]) => {
      const origGet = Storage.prototype.getItem;
      let intercepted = false;
      Storage.prototype.getItem = function getItem(name) {
        if (name === key && !intercepted) {
          intercepted = true;
          return staleJson;
        }
        return origGet.call(this, name);
      };
    }, [STORAGE_KEY, legacySnapshot]);
    await second.goto(base, { waitUntil: 'load' });
    await second.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await second.waitForTimeout(400);
    const adoptedProof = await appProof(second);
    ok(adoptedProof.name === 'Committed by another tab' && adoptedProof.week?.note === 'Committed token note'
      && adoptedProof.recording?.title === 'Old Run A',
    'tab with a stale early legacy read adopts the committed token and its newer history',
    JSON.stringify({ name: adoptedProof.name, note: adoptedProof.week?.note }));
    const finalRoot = await first.evaluate(async (key) => {
      const split = await import('/js/state/split-storage.js');
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      const loaded = await split.readSplitSnapshotState(parsed);
      return {
        token: parsed.storageSliceToken || null,
        loaded: loaded?.ok,
        note: loaded?.state?.weeks?.['arch:act_old:1']?.notes?.mon || null,
        recording: loaded?.state?.activityRecordings?.fit_aaaaaaaaaaaaaaaa?.title || null,
      };
    }, STORAGE_KEY);
    const finalSlices = await rawSlices(first);
    ok(finalRoot.loaded && finalRoot.token === committed.token && finalSlices.tokens.length === 1
      && finalSlices.tokens[0] === committed.token && finalRoot.note === 'Committed token note'
      && finalRoot.recording === 'Old Run A',
    'stale-early-read boot does not re-migrate or delete the committed token/history', JSON.stringify({ token: finalRoot.token, tokens: finalSlices.tokens }));
    await context.close();
  }

  // ── 5. Corrupt/missing slices and malformed split markers fail closed ─────
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await page.waitForTimeout(250);
    const rootBefore = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    const token = JSON.parse(rootBefore).storageSliceToken;
    // Corrupt one archived-week row under the committed token, then reload.
    const originalRow = await page.evaluate(async (tok) => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('HybridStateSlicesDB', 1);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const value = await new Promise((resolve) => {
        const tx = db.transaction('archivedWeeks', 'readonly');
        const req = tx.objectStore('archivedWeeks').get(`${tok}\u0000arch:act_old:1`);
        req.onsuccess = () => resolve(req.result);
        tx.onerror = () => resolve(null);
      });
      await new Promise((resolve) => {
        const tx = db.transaction('archivedWeeks', 'readwrite');
        tx.objectStore('archivedWeeks').put(null, `${tok}\u0000arch:act_old:1`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
      return value;
    }, token);
    ok(!!originalRow, 'captured the committed archived row before corrupting it');
    await page.reload({ waitUntil: 'load' }).catch(() => {});
    await page.waitForSelector('#migrationRecovery', { timeout: 10000 });
    const corruptBoot = await page.evaluate((key) => ({
      root: localStorage.getItem(key),
      overlay: !!document.getElementById('migrationRecovery'),
      home: !!document.querySelector('#homeTodayCard:not([hidden])'),
      heading: document.getElementById('migrationRecoveryTitle')?.textContent || '',
    }), STORAGE_KEY);
    ok(corruptBoot.overlay && corruptBoot.root === rootBefore,
      'corrupt archived slice fails closed and leaves the compact root bytes untouched');
    ok(corruptBoot.overlay && corruptBoot.root === rootBefore, 'corrupt archived slice stays blocked in recovery, not an empty account', JSON.stringify({ home: corruptBoot.home, heading: corruptBoot.heading }));
    ok(corruptBoot.heading.length > 0, 'corrupt archived slice recovery screen names the protected state');
    // Restore the row and prove recovery is possible without data loss.
    await page.evaluate(async ({ tok, value }) => {
      const db = await new Promise((resolve) => {
        const req = indexedDB.open('HybridStateSlicesDB', 1);
        req.onsuccess = () => resolve(req.result);
      });
      await new Promise((resolve) => {
        const tx = db.transaction('archivedWeeks', 'readwrite');
        tx.objectStore('archivedWeeks').put(value, `${tok}\u0000arch:act_old:1`);
        tx.oncomplete = () => resolve();
      });
      db.close();
    }, { tok: token, value: originalRow });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    const restored = await storedHydrated(page);
    ok(restored.weeks?.['arch:act_old:1']?.notes?.mon === 'Back Squat note',
      'restored archived slice boots again with full history intact');
    // Delete the slice row entirely -> count mismatch must fail closed too.
    await page.evaluate(async (tok) => {
      const db = await new Promise((resolve) => {
        const req = indexedDB.open('HybridStateSlicesDB', 1);
        req.onsuccess = () => resolve(req.result);
      });
      await new Promise((resolve) => {
        const tx = db.transaction('archivedWeeks', 'readwrite');
        tx.objectStore('archivedWeeks').delete(`${tok}\u0000arch:act_old:1`);
        tx.oncomplete = () => resolve();
      });
      db.close();
    }, token);
    const rootBeforeMissing = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    await page.reload({ waitUntil: 'load' }).catch(() => {});
    await page.waitForSelector('#migrationRecovery', { timeout: 10000 });
    const missingBoot = await page.evaluate((key) => ({
      root: localStorage.getItem(key),
      overlay: !!document.getElementById('migrationRecovery'),
      home: !!document.getElementById('homeTodayCard:not([hidden])'),
    }), STORAGE_KEY);
    ok(missingBoot.overlay && missingBoot.root === rootBeforeMissing,
      'missing archived slice fails closed without overwriting the root', JSON.stringify({ home: missingBoot.home, overlay: missingBoot.overlay, sameRoot: missingBoot.root === rootBeforeMissing }));
    // Put the deleted row back and prove full recovery of the archived week and
    // recording content from the preserved compact root.
    await page.evaluate(async ({ tok, value }) => {
      const db = await new Promise((resolve) => {
        const req = indexedDB.open('HybridStateSlicesDB', 1);
        req.onsuccess = () => resolve(req.result);
      });
      await new Promise((resolve) => {
        const tx = db.transaction('archivedWeeks', 'readwrite');
        tx.objectStore('archivedWeeks').put(value, `${tok}\u0000arch:act_old:1`);
        tx.oncomplete = () => resolve();
      });
      db.close();
    }, { tok: token, value: originalRow });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    const recoveredMissing = await appProof(page);
    ok(proofComplete(recoveredMissing),
      'restoring the missing archived slice recovers the full archived workout and recording');
    await context.close();
  }

  // Malformed split marker / missing counts: fresh contexts fail closed.
  for (const variant of ['missing-counts', 'bad-token']) {
    const state = richState();
    const token = mintSliceToken();
    const compact = buildCompactSnapshot(state, { token });
    if (variant === 'missing-counts') delete compact.storageSliceCounts;
    else compact.storageSliceToken = 'bad token!';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    const seededRaw = JSON.stringify(compact);
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, seededRaw]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForSelector('#migrationRecovery', { timeout: 10000 });
    const failed = await page.evaluate((key) => ({
      root: localStorage.getItem(key),
      overlay: !!document.getElementById('migrationRecovery'),
      home: !!document.querySelector('#homeTodayCard:not([hidden])'),
    }), STORAGE_KEY);
    ok(failed.overlay && failed.root === seededRaw,
      `${variant} split envelope fails closed with untouched bytes`, JSON.stringify({ home: failed.home, overlay: failed.overlay, sameRoot: failed.root === seededRaw }));
    await context.close();
  }

  // ── 6. IndexedDB unavailable during startup ────────────────────────────────
  {
    // Legacy full root: falls back to the full-state path and stays readable.
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript((key) => {
      Object.defineProperty(window, 'indexedDB', { configurable: true, get() { return undefined; } });
    }, null);
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    await page.waitForTimeout(250);
    const legacyFallback = await page.evaluate(async (key) => {
      const stateMod = await import('/js/state.js');
      const before = {
        archived: !!stateMod.appState.weeks?.['arch:act_old:1'],
        recording: stateMod.appState.activityRecordings?.['fit_aaaaaaaaaaaaaaaa']?.title || '',
        marker: JSON.parse(localStorage.getItem(key) || '{}').storageSplitVersion || null,
      };
      stateMod.appState.settings.name = 'Offline fallback saved';
      const saved = await stateMod.saveStateToLocalStorage(true);
      const raw = JSON.parse(localStorage.getItem(key) || '{}');
      return { before, saved, rawArchive: !!raw.weeks?.['arch:act_old:1'], rawMarker: raw.storageSplitVersion || null };
    }, STORAGE_KEY);
    ok(legacyFallback.before.archived && legacyFallback.before.recording === 'Old Run A',
      'IndexedDB-unavailable legacy boot hydrates archived week and recording');
    ok(legacyFallback.saved && legacyFallback.rawArchive && legacyFallback.rawMarker === null,
      'IndexedDB-unavailable save uses the full legacy state path without losing history');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    const offlineReload = await storedHydrated(page);
    ok(offlineReload.settings?.name === 'Offline fallback saved' && !!offlineReload.weeks?.['arch:act_old:1'],
      'reload with IndexedDB still unavailable keeps the complete saved history');
    await context.close();
  }
  {
    // Compact split root with IndexedDB unavailable: recovery, never empty init.
    const state = richState();
    const compact = buildCompactSnapshot(state, { token: mintSliceToken() });
    const rawCompact = JSON.stringify(compact);
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { configurable: true, get() { return undefined; } });
    }, null);
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, rawCompact]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForSelector('#migrationRecovery', { timeout: 10000 });
    const splitUnavailable = await page.evaluate((key) => ({
      root: localStorage.getItem(key),
      home: !!document.querySelector('#homeTodayCard:not([hidden])'),
      exists: !!document.getElementById('migrationRecovery'),
    }), STORAGE_KEY);
    ok(splitUnavailable.exists && splitUnavailable.root === rawCompact,
      'split root with IndexedDB unavailable stops in recovery and preserves root bytes', JSON.stringify({ home: splitUnavailable.home, exists: splitUnavailable.exists, sameRoot: splitUnavailable.root === rawCompact }));
    await context.close();
  }

  // ── 7. Two tabs: a stale generation save is refused, never overwrites ─────
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(richState())]);
    await context.addInitScript(pinClock, CLOCK);
    const staleLive = await context.newPage();
    const staleSlice = await context.newPage();
    const writer = await context.newPage();
    for (const page of [staleLive, staleSlice, writer]) {
      await page.goto(base, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    }
    await writer.waitForTimeout(250);
    const oldRoot = await writer.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    const oldToken = JSON.parse(oldRoot).storageSliceToken;
    const committed = await writer.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const next = JSON.parse(JSON.stringify(stateMod.appState));
      next.settings.name = 'Generation B committed';
      next.weeks['arch:act_old:1'].notes.mon = 'Generation B archived note';
      const raw = await stateMod.commitImportedStateSafe(next);
      const root = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
      return { resultLength: raw.length, token: root.storageSliceToken, name: stateMod.appState.settings.name };
    });
    ok(committed.token && committed.token !== oldToken && committed.name === 'Generation B committed',
      'second tab committed a new split generation', committed.token);
    await writer.waitForTimeout(300);
    // Stale live-only save must be refused and keep the new root intact.
    const staleLiveResult = await staleLive.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      stateMod.appState.settings.name = 'Stale live overwrite';
      const saved = await stateMod.saveStateToLocalStorage(true);
      return {
        saved,
        toast: document.getElementById('sysToast')?.textContent || '',
        rootName: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings?.name || '',
        rootToken: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').storageSliceToken || '',
      };
    });
    ok(staleLiveResult.saved === false && staleLiveResult.rootToken === committed.token
      && staleLiveResult.rootName === 'Generation B committed',
    'stale tab live save is refused without touching the newer compact root');
    ok(/another tab/i.test(staleLiveResult.toast) && /reload/i.test(staleLiveResult.toast),
      'stale tab reports a clear other-tab reload message');
    // Stale archived-slice save must be refused before writing slices/root.
    const staleSliceResult = await staleSlice.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      stateMod.appState.weeks['arch:act_old:1'].notes.mon = 'Stale archived overwrite';
      split.markArchivedWeekDirty('arch:act_old:1');
      const saved = await stateMod.saveStateToLocalStorage(true);
      const root = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return { saved, rootToken: root.storageSliceToken || '', toast: document.getElementById('sysToast')?.textContent || '' };
    });
    ok(staleSliceResult.saved === false && staleSliceResult.rootToken === committed.token,
      'stale tab archived save is refused before mutating the root');
    const rootCheck = await writer.evaluate(async () => {
      const split = await import('/js/state/split-storage.js');
      const root = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const loaded = await split.readSplitSnapshotState(root);
      return {
        ok: loaded?.ok,
        name: loaded?.state?.settings?.name,
        note: loaded?.state?.weeks?.['arch:act_old:1']?.notes?.mon,
      };
    });
    ok(rootCheck.ok && rootCheck.name === 'Generation B committed'
      && rootCheck.note === 'Generation B archived note',
    'newer generation remains complete and uncorrupted after refused stale saves', JSON.stringify(rootCheck));
    // Reloading the stale tab adopts the committed generation.
    await staleLive.reload({ waitUntil: 'load' });
    await staleLive.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'));
    const afterReload = await staleLive.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      return {
        name: stateMod.appState.settings.name,
        note: stateMod.appState.weeks?.['arch:act_old:1']?.notes?.mon,
      };
    });
    ok(afterReload.name === 'Generation B committed' && afterReload.note === 'Generation B archived note',
      'reloading a stale tab hydrates the newer committed generation');
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
  await rm(scratch, { recursive: true, force: true }).catch(() => {});
}

if (failures.length) {
  console.error(`\nm1-split-storage-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nm1-split-storage-browser-check: PASS — migration retry, committed-token adoption, backup retention/restore, lock-less fallback, old-client merge, rapid edits, mirror recovery and reset.');
