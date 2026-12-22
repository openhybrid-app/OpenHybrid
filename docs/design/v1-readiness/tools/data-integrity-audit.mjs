// Disposable local-first data-integrity experiments for the v1 readiness review.
// Uses only fictional synthetic state in isolated Chromium contexts; never reads
// or writes any real installation, account or production data.
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from '../../../../scripts/browser-runtime.mjs';
import { stageWebRoot } from '../../../../scripts/stage-web-root.mjs';
import { requiredFitFixtures } from '../../../../scripts/lib/fit-fixture.mjs';
import { baseState, STORAGE_KEY, TIMEZONE, BASE_CLOCK_MS } from './review-fixtures.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '../../../..');
const EVIDENCE = path.join(ROOT, 'docs/design/v1-readiness/evidence/data-integrity.json');
await mkdir(path.dirname(EVIDENCE), { recursive: true });

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const stageDir = await mkdtemp(path.join(tmpdir(), 'openhybrid-v1-integrity-'));
const WEB_ROOT = stageWebRoot(stageDir);
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(WEB_ROOT, rel);
    if (!file.startsWith(`${WEB_ROOT}${path.sep}`) && file !== path.join(WEB_ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}/`;

const runtime = await resolveChromium();
if (!runtime) { console.error('data integrity audit: Chromium unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const fixtures = requiredFitFixtures();
const report = {
  reviewedAt: new Date().toISOString(),
  baseline: 'merged main d58d3463 (0.21.0)',
  browser: await browser.version(),
  scenarios: [], checks: [], observations: [], failures: [], artifacts: {},
};
const check = (ok, name, detail = '') => {
  report.checks.push({ ok: !!ok, name, detail: String(detail) });
  if (!ok) report.failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
};
const observe = (name, detail) => report.observations.push({ name, detail });

async function newPage({ state = null, rawState = null, seedOnce = false, acceptDownloads = false, goto = ORIGIN, clockMs = BASE_CLOCK_MS } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    timezoneId: TIMEZONE, colorScheme: 'dark', acceptDownloads, reducedMotion: 'reduce',
  });
  if (state != null || rawState != null) {
    await context.addInitScript(([key, value, raw, once]) => {
      if (once && sessionStorage.getItem('__v1_seeded')) return;
      if (!once || !localStorage.getItem(key)) localStorage.setItem(key, value);
      if (raw != null) localStorage.setItem(key, raw);
      sessionStorage.setItem('__v1_seeded', '1');
    }, [STORAGE_KEY, state ? JSON.stringify(state) : '', rawState, seedOnce]);
  }
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate|Failed to parse local storage/.test(message.text())) errors.push(message.text());
  });
  await page.goto(goto, { waitUntil: 'domcontentloaded', timeout: 45000 });
  return { context, page, errors };
}

function activityState() {
  const rest = { title: 'Rest', desc: '', runs: 'Rest', lifts: [] };
  const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { ...rest }]));
  days.tue = { title: 'Lower A', desc: '', runs: 'Rest', lifts: ['Back Squat'] };
  const program = {
    id: 'activity_program', name: 'Activity Test', totalWeeks: 4, days,
    weeklyVolModifiers: Object.fromEntries(['1', '2', '3', '4'].map((week) => [week, { sets: 3, reps: 5 }])),
  };
  return {
    schemaVersion: 21, currentWeek: '1', activeProgramId: program.id, activeActivationId: 'act_activity',
    customPrograms: [program], customExercises: [], activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    settings: { sex: 'male', name: 'Backup Athlete', onboardingComplete: true, theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon' },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], routines: [], libraryFolders: [],
    weeks: {
      'arch:test:strength': {
        activationId: 'act_activity', programId: program.id, sessionId: 'str_lower_a', sessionTitle: 'Lower A', source: 'manual',
        dates: { tue: '2026-12-15' }, lifts: { tue: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
        liftOrder: { tue: ['Back Squat'] }, liftMeta: { tue: {} }, sessionStatus: { tue: 'finished' },
        gymStats: { tue: { time: '45:00', avgHR: '120' } }, runs: {}, runSessions: {}, notes: { tue: 'Good session' }, gymRpe: { tue: '' },
      },
    },
  };
}

try {
  // ── 1. Legacy state migrates additively with pre-migration snapshot ─────
  {
    const legacy = baseState({ theme: 'dark' });
    legacy.schemaVersion = 18;
    delete legacy.activityTitles;
    delete legacy.activityRecordings;
    delete legacy.activityTypeOverrides;
    // Add a legacy PR flag that must not be rewritten or lost.
    const monLift = Object.keys(legacy.weeks['4'].lifts.mon)[0];
    legacy.weeks['4'].lifts.mon[monLift][0].isPR = true;
    legacy.weeks['4'].lifts.mon[monLift][0].prKind = 'e1rm';
    const legacySet = JSON.parse(JSON.stringify(legacy.weeks['4'].lifts.mon[monLift][0]));
    const rawBefore = JSON.stringify(legacy);
    const { context, page, errors } = await newPage({ state: legacy });
    try {
      await page.waitForSelector('#view-home.active', { timeout: 30000 });
      await page.waitForTimeout(700);
      const outcome = await page.evaluate(({ key, expectedLift, expectedSet }) => {
        const stored = JSON.parse(localStorage.getItem(key) || '{}');
        const pre = localStorage.getItem(`${key}_pre_migration`);
        const lift = Object.keys(stored.weeks?.['4']?.lifts?.mon || {})[0] || expectedLift;
        const first = stored.weeks?.['4']?.lifts?.mon?.[lift]?.[0] || null;
        return {
          schemaVersion: stored.schemaVersion,
          hasTitles: stored.activityTitles && typeof stored.activityTitles === 'object' && Object.keys(stored.activityTitles).length === 0,
          hasRecordings: stored.activityRecordings && typeof stored.activityRecordings === 'object' && Object.keys(stored.activityRecordings).length === 0,
          hasOverrides: stored.activityTypeOverrides && typeof stored.activityTypeOverrides === 'object' && Object.keys(stored.activityTypeOverrides).length === 0,
          firstSet: first ? { w: first.w, r: first.r, c: first.c, isPR: first.isPR, prKind: first.prKind } : null,
          legacyWeekCount: Object.keys(stored.weeks || {}).length,
          preSnapshotPresent: !!pre,
          preSchema: pre ? JSON.parse(pre).schemaVersion : null,
          preSetSame: pre ? JSON.stringify(JSON.parse(pre).weeks['4'].lifts.mon[expectedLift][0]) === JSON.stringify(expectedSet) : false,
        };
      }, { key: STORAGE_KEY, expectedLift: monLift, expectedSet: legacySet });
      const scenario = { id: 'migration-v18-v21', ...outcome };
      report.scenarios.push(scenario);
      check(outcome.schemaVersion === 21, 'schema v18 state migrates to current v21', outcome.schemaVersion);
      check(outcome.hasTitles && outcome.hasRecordings && outcome.hasOverrides, 'v21 additive activity maps are created empty', JSON.stringify(outcome));
      check(outcome.firstSet?.isPR === true && outcome.firstSet?.prKind === 'e1rm' && outcome.firstSet?.w === legacySet.w,
        'legacy completed set and PR identity are preserved byte-for-value', JSON.stringify(outcome.firstSet));
      check(outcome.preSnapshotPresent && outcome.preSchema === 18 && outcome.preSetSame,
        'pre-migration snapshot retains the original v18 bytes', `schema ${outcome.preSchema}`);
      check(errors.length === 0, 'migration journey has no page errors', errors.slice(0, 2).join(' | '));
    } catch (error) {
      check(false, 'legacy migration scenario completed', error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }

  // ── 2. Corrupt JSON is preserved and blocks overwrite with recovery UI ──
  {
    const { context, page, errors } = await newPage({ rawState: '{broken-json' });
    try {
      await page.waitForSelector('#migrationRecovery', { timeout: 15000 });
      const outcome = await page.evaluate((key) => ({
        original: localStorage.getItem(key),
        corruptCopy: localStorage.getItem(`${key}_corrupt`),
        title: document.getElementById('migrationRecoveryTitle')?.textContent?.trim() || '',
        message: document.getElementById('migrationRecoveryMessage')?.textContent?.trim() || '',
        hasExport: [...document.querySelectorAll('#migrationRecovery button')].some((b) => /Export a copy/i.test(b.textContent || '')),
        hasStartFresh: [...document.querySelectorAll('#migrationRecovery button')].some((b) => /Start fresh/i.test(b.textContent || '')),
        onboardingActive: !!document.getElementById('onboardingOverlay')?.classList.contains('active'),
        text: document.getElementById('migrationRecovery')?.innerText?.replace(/\s+/g, ' ').slice(0, 300) || '',
      }), STORAGE_KEY);
      report.scenarios.push({ id: 'corrupt-json-protection', ...outcome });
      check(outcome.original === '{broken-json' && outcome.corruptCopy === '{broken-json', 'corrupt bytes stay intact and are copied beside the live key', JSON.stringify({ original: outcome.original, corruptCopy: outcome.corruptCopy }));
      check(/needs attention|safe/i.test(outcome.title) && outcome.hasExport && outcome.hasStartFresh, 'recovery UI offers Export a copy and guarded Start fresh', outcome.text);
      check(!outcome.onboardingActive, 'fresh onboarding does not overwrite unreadable saved data');
      void errors;
    } catch (error) {
      check(false, 'corrupt JSON scenario completed', error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }

  // ── 3. Complete backup export → merge import round-trip with FIT streams, titles, cancel, refusal ─
  {
    const backupPath = path.join(ROOT, 'docs/design/v1-readiness/evidence/backup-roundtrip-export.json');
    await mkdir(path.dirname(backupPath), { recursive: true });
    let exportedBytes = null;
    {
      const state = activityState();
      state.settings.theme = 'dark';
      const { context, page, errors } = await newPage({ state, acceptDownloads: true, clockMs: Date.parse('2026-12-19T10:00:00+11:00') });
      try {
        await page.waitForSelector('#view-home.active', { timeout: 30000 });
        await page.waitForTimeout(850);
        await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
        await page.waitForTimeout(220);
        // Import F45 and attach to the archived strength row, then rename it.
        await page.locator('#homeQuickActions [data-action="open-activities"]').first().click();
        await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 8000 });
        await page.waitForSelector('.activity-history-row');
        await page.waitForTimeout(350);
        await page.locator('#fitUpload').setInputFiles({ name: fixtures.f45.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.f45.buffer) });
        await page.waitForSelector('.fit-imp-dialog .fit-imp-item', { timeout: 10000 });
        await page.locator('.fit-imp-item [data-import-mode]').selectOption('attach:0');
        await page.locator('[data-import-submit]').click();
        await page.waitForSelector('.fit-imp-dialog', { state: 'detached', timeout: 10000 });
        await page.waitForTimeout(250);
        await page.locator('.activity-history-row').first().click();
        await page.waitForSelector('.recap-title');
        await page.locator('#activitiesHeaderActions [data-action="toggle-activity-menu"], .actd-head-more[data-action="toggle-activity-menu"]').first().click();
        await page.waitForSelector('#activityActionMenu [data-action="rename-activity"]');
        await page.locator('#activityActionMenu [data-action="rename-activity"]').click();
        await page.waitForSelector('.activity-rename-dialog');
        await page.locator('[data-rename-input]').fill('Backup Test Day');
        await page.locator('[data-rename-save]').click();
        await page.waitForSelector('.activity-rename-dialog', { state: 'detached' });
        await page.waitForFunction(() => document.querySelector('.recap-title')?.textContent === 'Backup Test Day');
        // Go to Settings → Data & backup and export a real complete backup file.
        await page.goto(`${ORIGIN}#/settings/data`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-action="import-data"]', { timeout: 15000 });
        await page.waitForTimeout(250);
        await page.evaluate(() => { window.showSaveFilePicker = undefined; });
        const [download] = await Promise.all([
          page.waitForEvent('download', { timeout: 20000 }),
          page.locator('.s-row[data-action="export-data"]').click(),
        ]);
        const file = await download.path();
        exportedBytes = await readFile(file);
        await writeFile(backupPath, exportedBytes);
        const parsed = JSON.parse(exportedBytes.toString('utf8'));
        const summary = {
          format: parsed.format, version: parsed.version, schemaVersion: parsed.schemaVersion,
          titles: parsed.state?.activityTitles || {},
          recordings: Object.keys(parsed.state?.activityRecordings || {}),
          streams: Array.isArray(parsed.activityStreams) ? parsed.activityStreams.length : -1,
          coverage: parsed.activityStreamsCoverage || parsed.state?.activityStreamCoverage || null,
          streamSamples: Array.isArray(parsed.activityStreams) ? (parsed.activityStreams[0]?.samples?.length || 0) : 0,
          filename: download.suggestedFilename(),
          bytes: exportedBytes.length,
        };
        report.artifacts.backupExport = summary;
        report.scenarios.push({ id: 'backup-export', ...summary });
        check(parsed.format === 'openhybrid-export' && parsed.version === 4 && parsed.schemaVersion === 21,
          'real backup export uses envelope v4 and schema v21', JSON.stringify({ format: parsed.format, version: parsed.version, schemaVersion: parsed.schemaVersion }));
        check(Object.values(summary.titles).some((entry) => entry?.title === 'Backup Test Day'),
          'backup carries the custom workout title', JSON.stringify(summary.titles).slice(0, 140));
        check(summary.recordings.length === 1 && summary.streams === 1 && summary.streamSamples > 100,
          'backup carries the FIT recording summary and full sensor stream', JSON.stringify({ recordings: summary.recordings.length, streams: summary.streams, samples: summary.streamSamples }));
        const coverageComplete = summary.coverage?.complete === true || summary.coverage?.verified === true;
        check(coverageComplete, 'backup affirms complete route/stream coverage', JSON.stringify(summary.coverage));
        check(errors.length === 0, 'backup export journey has no page errors', errors.slice(0, 2).join(' | '));
      } catch (error) {
        check(false, 'backup export journey completed', error instanceof Error ? error.message : String(error));
      }
      await context.close();
    }

    // Recipient import: cancel leaves bytes untouched; merge adopts data + streams; reload persists.
    {
      const recipient = baseState({ theme: 'dark' });
      recipient.settings.name = 'Recipient Athlete';
      const { context, page, errors } = await newPage({ state: recipient, seedOnce: true });
      try {
        await page.waitForSelector('#view-home.active', { timeout: 30000 });
        await page.waitForTimeout(400);
        await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
        await page.goto(`${ORIGIN}#/settings/data`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-action="import-data"]', { timeout: 12000 });
        await page.waitForTimeout(250);
        const before = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
        // Cancel first.
        await page.setInputFiles('#settingsImportFile', { name: 'roundtrip.json', mimeType: 'application/json', buffer: exportedBytes });
        await page.waitForSelector('#importSheet.active', { timeout: 10000 });
        const preview = await page.locator('#importSheetBody').innerText();
        await page.locator('#importSheetCancel').click();
        await page.waitForSelector('#importSheet.active', { state: 'detached', timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(220);
        const afterCancel = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
        check(afterCancel === before, 'cancelling a backup preview writes nothing');
        // Invalid JSON refusal.
        await page.setInputFiles('#settingsImportFile', { name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{ nope') });
        await page.waitForTimeout(600);
        const badToast = await page.locator('#sysToast').innerText().catch(() => '');
        const sheetCount = await page.locator('#importSheet.active').count();
        const afterBad = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
        check(/not valid JSON/i.test(badToast) && sheetCount === 0 && afterBad === before,
          'corrupt JSON is refused with a readable message and zero state change', `${badToast} / sheet=${sheetCount}`);
        // Future envelope refusal.
        await page.setInputFiles('#settingsImportFile', { name: 'future.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'openhybrid-export', version: 99, schemaVersion: 99, state: {} })) });
        await page.waitForTimeout(650);
        const futureToast = await page.locator('#sysToast').innerText().catch(() => '');
        const afterFuture = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
        check(/newer|export format|version|unsupported/i.test(futureToast) && afterFuture === before,
          'unknown future envelope is refused without changing state', futureToast);
        // Merge import.
        await page.setInputFiles('#settingsImportFile', { name: 'roundtrip.json', mimeType: 'application/json', buffer: exportedBytes });
        await page.waitForSelector('#importSheet.active', { timeout: 10000 });
        await page.locator('#importSheetPrimary').click();
        await page.waitForSelector('#importResultSummary', { timeout: 20000 });
        await page.waitForTimeout(500);
        const after = await page.evaluate(async (key) => {
          const stored = JSON.parse(localStorage.getItem(key) || '{}');
          const db = await import('/js/db.js');
          const streams = await db.getAllActivityStreams();
          return {
            name: stored.settings?.name || '',
            titles: stored.activityTitles || {},
            recordings: Object.keys(stored.activityRecordings || {}),
            importedStrengthWeek: Object.keys(stored.weeks || {}).filter((week) => /arch:test|arch:import|arch:fit/.test(week)),
            recipientWeeks: Object.keys(stored.weeks || {}).filter((week) => /^[1-5]$/.test(week)),
            streams: streams.length,
            streamSamples: streams[0]?.samples?.length || 0,
            outcome: document.getElementById('importSheet')?.innerText?.replace(/\s+/g, ' ').slice(0, 300) || '',
          };
        }, STORAGE_KEY);
        const recipientMerged = { ...after, preview: preview.replace(/\s+/g, ' ').slice(0, 160), recipientNameBefore: 'Recipient Athlete' };
        report.scenarios.push({ id: 'backup-merge-import', ...recipientMerged });
        check(/logged days|week|runs|custom program/i.test(preview) && /KB|MB|bytes/i.test(preview), 'preview states the incoming backup scope before applying', preview.replace(/\s+/g, ' ').slice(0, 120));
        check(Object.values(after.titles).some((entry) => entry?.title === 'Backup Test Day'), 'merge imports the custom title', JSON.stringify(after.titles).slice(0, 140));
        check(after.recordings.length === 1 && after.streams === 1 && after.streamSamples > 100, 'merge restores the FIT recording and IndexedDB sensor stream', JSON.stringify({ recordings: after.recordings.length, streams: after.streams }));
        check(after.recipientWeeks.length >= 5 && after.name === 'Recipient Athlete', 'merge keeps the recipient athlete and existing programme weeks', `${after.name} / ${after.recipientWeeks.join(',')}`);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#view-home.active', { timeout: 20000 });
        await page.waitForTimeout(350);
        const persisted = await page.evaluate(async (key) => {
          const stored = JSON.parse(localStorage.getItem(key) || '{}');
          const db = await import('/js/db.js');
          return {
            title: Object.values(stored.activityTitles || {}).some((entry) => entry?.title === 'Backup Test Day'),
            streams: (await db.getAllActivityStreams()).length,
            recordings: Object.keys(stored.activityRecordings || {}).length,
          };
        }, STORAGE_KEY);
        check(persisted.title && persisted.streams === 1 && persisted.recordings === 1, 'merged title/recording/stream persist after reload', JSON.stringify(persisted));
        check(errors.length === 0, 'backup import journey has no page errors', errors.slice(0, 2).join(' | '));
      } catch (error) {
        check(false, 'backup merge import journey completed', error instanceof Error ? error.message : String(error));
      }
      await context.close();
    }
  }

  // ── 4. Storage quota failure while ticking a set: observe rollback + retry ─
  {
    const { context, page, errors } = await newPage({ state: baseState({ theme: 'dark' }) });
    try {
      await page.waitForSelector('#view-home.active', { timeout: 30000 });
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
      await page.locator('#homeTodayCard #homePrimaryCta').click();
      await page.waitForSelector('#trainCockpit:not([hidden])', { timeout: 10000 });
      if (!(await page.locator('#cockpitActiveHead').isVisible().catch(() => false))) {
        await page.locator('#startWorkoutBtn').click();
        await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      }
      await page.waitForTimeout(250);
      const use = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-focus__use').first();
      if (await use.count()) await use.click();
      await page.waitForTimeout(120);
      // Simulate quota exhaustion for every localStorage write.
      await page.evaluate(() => {
        window.__realSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function setItem() {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        };
      });
      const tick = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .gym-check').first();
      await tick.click();
      await page.waitForTimeout(900);
      const failed = await page.evaluate(async () => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const week = state.weeks?.[state.currentWeek] || {};
        const day = week.lifts?.mon || {};
        const firstLift = Object.keys(day)[0] || '';
        const storedDone = (day[firstLift] || []).filter((set) => set?.c === true).length;
        const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
        const domText = card?.innerText?.replace(/\s+/g, ' ').slice(0, 240) || '';
        const toast = document.getElementById('sysToast')?.innerText?.trim() || '';
        const checked = card?.querySelector('.cockpit-set-row .gym-check')?.getAttribute('aria-pressed') || '';
        const stateMod = await import('/js/state.js');
        const liveWeek = stateMod.appState.weeks?.[stateMod.appState.currentWeek] || {};
        const liveDay = liveWeek.lifts?.mon || {};
        const liveLift = Object.keys(liveDay)[0] || '';
        const liveDone = (liveDay[liveLift] || []).filter((set) => set?.c === true).length;
        return { storedDone, liveDone, domText, toast, checked, storageWriteFailed: !localStorage.getItem('hybrid_engine_v2_state') ? false : true };
      });
      report.scenarios.push({ id: 'quota-failure-tick', ...failed });
      // Restore storage and reload: a false completion must not have persisted.
      await page.evaluate(() => { Storage.prototype.setItem = window.__realSetItem; });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#view-home.active', { timeout: 20000 });
      await page.waitForTimeout(350);
      const afterReload = await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const week = state.weeks?.[state.currentWeek] || {};
        const day = week.lifts?.mon || {};
        const firstLift = Object.keys(day)[0] || '';
        return { persistedCompleted: (day[firstLift] || []).filter((set) => set?.c === true).length };
      });
      check(failed.storedDone === 0 && afterReload.persistedCompleted === 0,
        'quota-failed tick never persists a false completed set', JSON.stringify({ failed: failed.storedDone, afterReload: afterReload.persistedCompleted }));
      const honestError = /full|not saved|could not|failed|storage/i.test(failed.toast + ' ' + failed.domText);
      check(honestError, 'quota failure shows an honest storage failure message', (failed.toast || failed.domText).slice(0, 160));
      if (failed.liveDone > 0) {
        observe('quota-failure tick in-memory rollback', `After a failed localStorage write, the in-memory set was completed=${failed.liveDone} before reload while stored data remained 0. The user is warned; reload restores the stored state.`);
      }
      const unexpectedQuotaErrors = errors.filter((text) => !/Failed to save state locally: Quota/i.test(text));
      check(unexpectedQuotaErrors.length === 0, 'quota-failure scenario has no unexpected page errors', unexpectedQuotaErrors.slice(0, 2).join(' | '));
    } catch (error) {
      check(false, 'quota-failure scenario completed', error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }

  // ── 5. Disabled module hides entry points but preserves Historical runs ──
  {
    const state = baseState({ theme: 'dark' });
    state.settings.modules = { running: false, fasting: true, health: true, recovery: true };
    state.settings.hybridTraining = false;
    const { context, page, errors } = await newPage({ state });
    try {
      await page.waitForSelector('#view-home.active', { timeout: 30000 });
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
      await page.locator('.bottom-nav .nav-item[data-target="workout"]').first().click();
      await page.waitForSelector('#trainLanding .tl-today', { timeout: 10000 });
      await page.waitForTimeout(220);
      const trainText = await page.locator('#trainLanding').innerText();
      await page.locator('.bottom-nav .nav-item[data-target="analytics"]').first().click();
      await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 15000 });
      await page.waitForTimeout(300);
      const progress = await page.evaluate(() => ({
        hasEndurance: !!document.querySelector('#analytics-hub [data-band="endurance"]'),
        text: document.querySelector('#analytics-hub')?.innerText?.replace(/\s+/g, ' ').slice(0, 400) || '',
      }));
      await page.evaluate(() => document.querySelector('.bottom-nav .nav-item[data-target="home"]')?.click());
      await page.waitForSelector('#view-home.active');
      await page.locator('#homeQuickActions [data-action="open-activities"]').first().click();
      await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 8000 });
      await page.waitForSelector('.activity-history-row');
      const history = await page.evaluate(() => ({
        rows: document.querySelectorAll('.activity-history-row').length,
        runRows: [...document.querySelectorAll('.activity-history-row--run')].length,
        text: document.querySelector('#activitiesContent')?.innerText?.replace(/\s+/g, ' ').slice(0, 320) || '',
      }));
      report.scenarios.push({ id: 'disabled-running-module', trainHasRunQuickStart: /Quick start[\s\S]*\bRun\b/i.test(trainText), progressHasEndurance: progress.hasEndurance, history });
      check(!/tl-quick[\s\S]*\bRun\b/i.test(trainText), 'disabling Running removes its quick start entry', trainText.slice(0, 160));
      check(!progress.hasEndurance, 'disabling Running hides the Endurance band');
      check(history.runRows >= 4 && history.rows >= 16, 'historical runs remain in exact History after the module is disabled', JSON.stringify(history));
      check(errors.length === 0, 'disabled-module scenario has no page errors', errors.slice(0, 2).join(' | '));
    } catch (error) {
      check(false, 'disabled-module scenario completed', error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }

  // ── 6. Offline service-worker launch + offline log + offline reload ─────
  {
    const { context, page, errors } = await newPage({ state: baseState({ theme: 'dark' }), seedOnce: true });
    try {
      await page.waitForFunction(() => typeof window._hybridGetProgram === 'function', null, { timeout: 20000 });
      await page.waitForFunction(async () => {
        try { return !!(await navigator.serviceWorker.ready).active && (await caches.keys()).length > 0; }
        catch { return false; }
      }, null, { timeout: 20000 });
      if (await page.locator('#homeTodayCard #homePrimaryCta').count()) {
        await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
      }
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#view-home.active', { timeout: 20000 });
      await page.waitForFunction(() => typeof window._hybridGetProgram === 'function', null, { timeout: 20000 });
      await page.waitForTimeout(350);
      const offlineHome = await page.evaluate(() => ({
        title: document.getElementById('homeTodayCard')?.innerText?.replace(/\s+/g, ' ').slice(0, 120) || '',
        controlled: !!navigator.serviceWorker.controller,
      }));
      await page.locator('#homeTodayCard #homePrimaryCta').click();
      await page.waitForSelector('#trainCockpit:not([hidden])', { timeout: 10000 });
      if (!(await page.locator('#cockpitActiveHead').isVisible().catch(() => false))) {
        await page.locator('#startWorkoutBtn').click();
        await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      }
      await page.waitForTimeout(250);
      const use = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-focus__use').first();
      if (await use.count()) await use.click();
      await page.waitForTimeout(120);
      await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .gym-check').first().click();
      await page.waitForTimeout(500);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#view-home.active', { timeout: 20000 });
      await page.waitForTimeout(450);
      const offlineReload = await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const week = state.weeks?.[state.currentWeek] || {};
        const day = week.lifts?.mon || {};
        const firstLift = Object.keys(day)[0] || '';
        const completed = (day[firstLift] || []).filter((set) => set?.c === true).length;
        return { completed, title: document.getElementById('homeTodayCard')?.innerText?.replace(/\s+/g, ' ').slice(0, 120) || '' };
      });
      report.scenarios.push({ id: 'offline-offline-reload', offlineHome, offlineReload });
      check(offlineHome.controlled && offlineHome.title.length > 10, 'service worker serves Home after an offline reload', JSON.stringify(offlineHome));
      check(offlineReload.completed === 1, 'a set logged offline survives an offline reload', JSON.stringify(offlineReload));
      await context.setOffline(false);
      const relevantErrors = errors.filter((text) => !/net::ERR_|Failed to fetch|NetworkError|Load failed/i.test(text));
      check(relevantErrors.length === 0, 'offline scenario has no non-network page errors', relevantErrors.slice(0, 2).join(' | '));
    } catch (error) {
      check(false, 'offline scenario completed', error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(stageDir, { recursive: true, force: true }).catch(() => {});
}

report.finishedAt = new Date().toISOString();
report.passed = report.checks.filter((entry) => entry.ok).length;
report.failed = report.checks.filter((entry) => !entry.ok).length;
await writeFile(EVIDENCE, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Data-integrity audit: ${report.passed} passed, ${report.failed} failed, ${report.observations.length} observation(s).`);
if (report.failures.length) {
  console.error(report.failures.join('\n'));
  process.exitCode = 1;
}
