// =============================================================================
// CONSOLIDATED 0.30.0 — FRESH RENDERED SCREENSHOT GALLERY
//
// Captures the required consolidated surfaces from the integrated runtime with
// isolated deterministic synthetic fixtures. Primary gallery is the owner's
// mobile profile 412×915 viewport in Studio dark; light variants and
// representative full-page / narrow / 200% captures are written alongside.
//
//   node scripts/consolidated-gallery-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';
import { buildUxFixture, TODAY as UX_TODAY } from './lib/ux-redesign-fixture.mjs';
import { buildCompactLinkedWorkoutFixture } from './lib/connected-athlete-hr-fixture.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import { buildEncryptedBackupBytes } from '../js/portability/backup-crypto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/consolidated-0.30.0');
await mkdir(OUT, { recursive: true });
await mkdir(path.join(OUT, 'light'), { recursive: true });
await mkdir(path.join(OUT, 'full'), { recursive: true });
await mkdir(path.join(OUT, 'variants'), { recursive: true });

const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const browser = await chromium.launch({ headless: true, executablePath });
const PASSWORD = 'correct horse battery staple';
const BACKUP_STORAGE_KEY = SYNTHETIC_STORAGE_KEY;
const BACKUP_CLOCK = Date.parse('2026-12-21T08:42:00+11:00');
const manifest = [];
const issues = [];

function backupState(theme = 'dark', zoom = false) {
  return {
    schemaVersion: 22, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_local', weekStartedAt: null,
    settings: { sex: 'male', name: 'Synthetic Athlete', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true, textSize: zoom ? 'large' : 'default' },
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

async function installMocks(context, remote = false) {
  await context.addInitScript(() => {
    window.__gmCB = {};
    window.HybridGarminBridge = {
      getAvailabilityStatus: () => 'AVAILABLE',
      getStatus: (id) => window.__gmCB[id](JSON.stringify({ ok: true, configured: true, tokenCached: true, keyExpiresAt: null })),
      saveApiKey: (_key, id) => window.__gmCB[id](JSON.stringify({ ok: true, configured: true, connected: true, keyExpiresAt: null })),
      clearCredentials: (id) => window.__gmCB[id](JSON.stringify({ ok: true })),
      downloadActivity: (_id, cb) => window.__gmCB[cb](JSON.stringify({ ok: false, code: 'not-found' })),
      sync: (_requestJson, id) => window.__gmCB[id](JSON.stringify({ ok: true, keyExpiresAt: null, results: [] })),
    };
    window.__hcCB = {};
    window.HybridHealthBridge = {
      getAvailabilityStatus: () => 'AVAILABLE',
      getLastBackgroundSync: (id) => window.__hcCB[id](JSON.stringify({ ok: true, syncedAt: '2026-12-16T08:00:00Z', grantedFields: ['steps', 'restingHR', 'hrv', 'sleep'], fieldCount: 4 })),
      requestPermissions: (_fields, id) => window.__hcCB[id](JSON.stringify({ granted: ['steps', 'restingHR', 'hrv', 'sleep'], denied: [] })),
      readHealthDataByDay: (_s, _e, _f, id) => window.__hcCB[id](JSON.stringify({ granted: [], days: [], errors: [] })),
    };
  });
  if (remote) {
    await context.addInitScript(() => {
      const status = {
        status: 'ready', available: true, configured: false, platform: 'android', url: '', host: '', username: '', folder: '',
        schedule: 'off', wifiOnly: true, chargingOnly: false, retention: { daily: 7, weekly: 4, monthly: 12 },
        hasBackupPassword: false, lastSuccessAt: null, lastAttemptAt: null, lastError: null, lastErrorCode: null,
        lastUploadedName: null, lastStats: null, lastFingerprint: null, pendingUpload: false, pendingName: null,
      };
      const shared = { status, backups: [], stagedChunks: [], meta: null, configuredPayload: null };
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
        finishRemoteBackup(_t, id) { reply(id, { status: 'queued', ok: true, pending: false, pendingName: shared.meta.filename }); },
        abortRemoteBackup(_t, id) { reply(id, { status: 'aborted' }); },
        uploadPending(id) { reply(id, { status: 'queued', ok: true, pending: true }); },
        downloadBackup(name, id) { reply(id, { status: 'error', code: 'not-found', message: 'No download in capture.' }); },
        readDownloadedBackupChunk(_t, _o, _l, id) { reply(id, { status: 'error', message: 'No download in capture.' }); },
        releaseDownloadedBackup(_t, id) { reply(id, { status: 'ok' }); },
      };
    });
  }
}

async function openContext({ state, theme = 'dark', width = 412, height = 915, clock = SYNTHETIC_CLOCK_MS, timezone = SYNTHETIC_TIMEZONE, remote = false }) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: timezone, colorScheme: theme, deviceScaleFactor: 1 });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    sessionStorage.setItem('captureSeeded', '1');
  }, [BACKUP_STORAGE_KEY, JSON.stringify(state)]);
  await installMocks(context, remote);
  await context.addInitScript(pinClock, clock);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(message.text()) && !/net::ERR_/.test(message.text())) errors.push(message.text());
  });
  return { context, page, errors };
}

async function gotoApp(page, route = '') {
  await page.goto(`${BASE}/${route}`, { waitUntil: 'domcontentloaded' });
  if (route) return;
  await page.waitForSelector('#view-home.active', { timeout: 30000 });
  await page.waitForTimeout(450);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(320);
  }
  await page.evaluate(() => document.querySelectorAll('.celebration-canvas').forEach((el) => el.remove()));
  await page.waitForTimeout(200);
}

async function hiddenAction(page, action, attrs = {}) {
  await page.evaluate(([act, data]) => {
    const button = document.createElement('button');
    button.setAttribute('data-action', act);
    for (const [key, value] of Object.entries(data)) button.setAttribute(key, value);
    button.style.display = 'none';
    document.body.appendChild(button);
    button.click();
    button.remove();
  }, [action, attrs]);
}

async function measure(page) {
  return page.evaluate(() => ({
    overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    title: document.title,
    bodyText: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120),
  }));
}

async function shot(page, id, label, { theme = 'dark', variant = 'primary', errors = [] } = {}) {
  let rel;
  if (variant === 'primary') rel = `${id}.png`;
  else if (variant === 'light') rel = `light/${id}.jpg`;
  else rel = `${variant}/${id}.jpg`;
  await page.waitForTimeout(180);
  if (variant !== 'primary') {
    await page.screenshot({ path: path.join(OUT, rel), type: 'jpeg', quality: 82, fullPage: variant === 'full' });
  } else {
    await page.screenshot({ path: path.join(OUT, rel) });
  }
  const metrics = await measure(page);
  manifest.push({ id, label, relativePath: rel, theme, variant, width: page.viewportSize()?.width || 412, height: page.viewportSize()?.height || 915, ...metrics, errors: [...errors] });
  if (metrics.overflow > 1) issues.push(`${id} (${variant}/${theme}) horizontal overflow ${metrics.overflow}px`);
  if (errors.length) issues.push(`${id}: browser errors: ${errors.join(' | ')}`);
  console.log(`captured ${rel}${metrics.overflow > 1 ? ` OVERFLOW ${metrics.overflow}` : ''}`);
}

async function fullShot(page, name, label, { expandActivities = false } = {}) {
  await page.evaluate((expand) => {
    const hidden = [];
    for (const el of document.querySelectorAll('[data-modal-root]:not(.active), .sheet-backdrop:not(.active), .modal-overlay:not(.active)')) {
      hidden.push([el, el.style.display]);
      el.style.display = 'none';
    }
    const scroller = expand ? document.getElementById('activitiesScreen') : null;
    const nav = expand ? document.querySelector('.bottom-nav') : null;
    const saved = scroller ? {
      position: scroller.style.position, height: scroller.style.height,
      maxHeight: scroller.style.maxHeight, overflow: scroller.style.overflow,
      inset: scroller.style.inset,
    } : null;
    const savedNav = nav ? nav.style.display : null;
    if (scroller) {
      scroller.style.position = 'relative';
      scroller.style.height = 'auto';
      scroller.style.maxHeight = 'none';
      scroller.style.overflow = 'visible';
      scroller.style.inset = 'auto';
    }
    if (nav) nav.style.display = 'none';
    window.__fullShotRestore = () => {
      for (const [el, display] of hidden) el.style.display = display;
      if (scroller && saved) Object.assign(scroller.style, saved);
      if (nav) nav.style.display = savedNav;
      delete window.__fullShotRestore;
    };
  }, expandActivities);
  await page.waitForTimeout(140);
  await page.screenshot({ path: path.join(OUT, `full/${name}.jpg`), type: 'jpeg', quality: 82, fullPage: true });
  await page.evaluate(() => window.__fullShotRestore?.());
  manifest.push({ id: name, label: `${label} — full page`, relativePath: `full/${name}.jpg`, theme: 'dark', variant: 'full' });
  console.log(`captured full/${name}.jpg`);
}

async function clickActivities(page) {
  const visible = page.locator('[data-action="open-activities"]:visible').first();
  if (await visible.count()) await visible.click();
  else await hiddenAction(page, 'open-activities');
  await page.waitForSelector('.activity-history-row', { timeout: 15000 });
  await page.waitForTimeout(300);
}

async function seedLinkedStream(page, fixture) {
  const ok = await page.evaluate(async ({ id, samples, sets }) => {
    const db = await import('/js/db.js');
    return db.saveActivityStream({ id, recordingId: id, samples, sets: sets || [] });
  }, { id: fixture.recording.id, samples: fixture.stream.samples, sets: fixture.stream.sets });
  if (!ok) issues.push(`could not seed synthetic activity stream ${fixture.recording.id}`);
}

async function openSettingsRoute(page, route) {
  await page.goto(`${BASE}/#/settings/${route}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#settingsOverlay.active #settingsPageHost .s-page', { timeout: 15000 });
  await page.waitForTimeout(400);
}

async function openLibrary(page) {
  await page.locator('.bottom-nav [data-target="workout"]').first().click();
  await page.waitForSelector('#trainLanding', { timeout: 15000 });
  await page.click('#trainLanding [data-action="open-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');
  await page.waitForTimeout(260);
}

async function openExerciseDetail(page, name = 'Back Squat') {
  await page.fill('#exLibSearch', name);
  await page.waitForTimeout(220);
  const row = page.locator(`#exLibList [data-action="open-exercise-detail"][data-exname="${name}"]`);
  await row.waitFor({ state: 'visible', timeout: 6000 });
  await row.click();
  await page.waitForSelector('#trainExerciseScreen:not([hidden])', { timeout: 6000 });
  await page.waitForTimeout(260);
}

async function prepareCockpit(page) {
  await enterCockpit(page, { day: 'mon' });
  if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 10000 });
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)', { timeout: 10000 });
  await page.waitForTimeout(260);
  const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
  const use = card.locator('.cockpit-focus__use');
  if (await use.count()) await use.click();
  await page.waitForTimeout(220);
}

async function captureBackupSurface(theme, encryptedFixture) {
  const state = backupState(theme);
  const { context, page, errors } = await openContext({ state, theme, clock: BACKUP_CLOCK, remote: true });
  try {
    await page.goto(`${BASE}/#/settings/data`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-action="open-encrypted-export-sheet"]', { timeout: 15000 });
    await page.waitForFunction(() => {
      const el = document.getElementById('settingsBackupHealthLabel');
      return el && !/Checking/i.test(el.textContent || '');
    });
    await shot(page, '21-backup-settings', 'Backup settings — Data & backup', { theme, variant: theme === 'dark' ? 'primary' : 'light', errors });
    if (theme === 'dark') {
      await page.click('[data-action="open-encrypted-export-sheet"]');
      await page.waitForSelector('#encryptedExportSheet.active');
      await shot(page, '22-encrypted-backup-creation', 'Encrypted backup creation sheet', { theme, errors });
      await page.click('#encryptedExportSheet [data-bkp-close]');
      await page.waitForFunction(() => !document.getElementById('encryptedExportSheet')?.classList.contains('active'));
      await page.click('#settingsRemoteBackupConnectBtn');
      await page.waitForSelector('#remoteBackupSetupSheet.active');
      await shot(page, '23-webdav-setup', 'WebDAV / Nextcloud backup setup', { theme, errors });
      await page.click('#remoteBackupSetupSheet [data-bkp-close]');
      await page.waitForFunction(() => !document.getElementById('remoteBackupSetupSheet')?.classList.contains('active'));
      await page.setInputFiles('#settingsImportFile', {
        name: 'openhybrid-encrypted-2026-12-21.ohb', mimeType: 'application/octet-stream', buffer: Buffer.from(encryptedFixture.bytes),
      });
      await page.waitForSelector('#backupPasswordSheet.active');
      await page.fill('#backupPasswordInput', PASSWORD);
      await page.click('#backupPasswordSubmit');
      await page.waitForSelector('#importSheet.active', { timeout: 30000 });
      await shot(page, '24-restore-preview', 'Encrypted restore preview', { theme, errors });
      await page.click('#importSheetCancel');
      return;
    }
  } finally {
    await context.close();
  }
}

async function captureUxCohort(theme, { light = false } = {}) {
  const clock = Date.parse(`${UX_TODAY}T09:00:00+11:00`);
  const stateFor = (scenario) => buildUxFixture(scenario, { theme });
  const variant = light ? 'light' : 'primary';
  const suffix = light ? '' : '';
  const extra = light ? {} : { theme, variant };

  async function withUx(scenario, fn) {
    const { context, page, errors } = await openContext({ state: stateFor(scenario), theme, clock, timezone: 'Australia/Sydney' });
    try { await gotoApp(page); await fn(page, errors); } finally { await context.close(); }
  }

  // Home
  await withUx('normal', async (page, errors) => {
    await page.waitForSelector('#homeTodayCard .today-card', { timeout: 15000 });
    await shot(page, '01-home', 'Home — editorial daily brief', { theme, variant: light ? 'light' : 'primary', errors });
    if (!light) {
      await fullShot(page, '01-home', 'Home');
    }
  });

  // Train + Programme Studio + Progress + History from one normal fixture
  await withUx('normal', async (page, errors) => {
    await page.click('.bottom-nav [data-target="workout"]');
    await page.waitForSelector('#trainLanding', { timeout: 15000 });
    await page.waitForTimeout(350);
    await shot(page, '02-train', 'Train — today and preparation', { theme, variant: light ? 'light' : 'primary', errors });

    await page.click('.bottom-nav [data-target="plans"]').catch(async () => { await page.click('.bottom-nav [data-target="program"]').catch(() => {}); });
    await page.waitForSelector('#plansHome', { timeout: 15000 });
    await page.waitForTimeout(350);
    await shot(page, '11-programme-studio', 'Programme Studio — Plans home', { theme, variant: light ? 'light' : 'primary', errors });
    if (!light) await fullShot(page, '11-programme-studio', 'Programme Studio');

    await page.click('.bottom-nav [data-target="analytics"]');
    await page.waitForSelector('#analytics-hub.active', { timeout: 15000 });
    await page.waitForTimeout(400);
    await shot(page, '17-progress', 'Progress — overview', { theme, variant: light ? 'light' : 'primary', errors });
    if (!light) await fullShot(page, '17-progress', 'Progress');

    // Recovery via Progress readiness band detail.
    const band = page.locator('#analytics-hub [data-band="readiness"] .pg-band__head--detail');
    if (await band.count()) await band.first().click();
    else await hiddenAction(page, 'open-analytics', { 'data-context': 'recovery', 'data-parent-context': 'hub' });
    await page.waitForSelector('#analytics-recovery.active', { timeout: 15000 });
    await page.waitForTimeout(400);
    await shot(page, '18-recovery', 'Recovery — overview', { theme, variant: light ? 'light' : 'primary', errors });

    const trainingLoad = page.locator('#hybridLoadOverview [data-context="training-load"]');
    if (await trainingLoad.count()) await trainingLoad.first().click();
    else await hiddenAction(page, 'open-analytics', { 'data-context': 'training-load', 'data-parent-context': 'recovery' });
    await page.waitForSelector('#analytics-training-load.active', { timeout: 15000 });
    await page.waitForTimeout(400);
    await shot(page, '19-training-load', 'Training load — detail', { theme, variant: light ? 'light' : 'primary', errors });

    await page.click('.bottom-nav [data-target="home"]');
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    await page.waitForTimeout(250);
    await clickActivities(page);
    await shot(page, '16-history', 'History — exact activity record list', { theme, variant: light ? 'light' : 'primary', errors });
  });

  // Connected services + activity matching
  {
    const { context, page, errors } = await openContext({ state: stateFor('conflict'), theme, clock, timezone: 'Australia/Sydney' });
    try {
      await page.goto(`${BASE}/#/settings/integrations`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#settingsOverlay.active #settingsPageHost .s-page', { timeout: 15000 });
      await page.waitForTimeout(450);
      await shot(page, '20-connected-services', 'Connected services', { theme, variant: light ? 'light' : 'primary', errors });
      await openSettingsRoute(page, 'activity-matching');
      await shot(page, '15-activity-matching', 'Activity matching — review decisions', { theme, variant: light ? 'light' : 'primary', errors });
    } finally { await context.close(); }
  }
}

const backupEncrypted = await buildEncryptedBackupBytes((() => {
  const s = backupState('light');
  s.settings.name = 'Synthetic Restore Athlete';
  s.weeks['1'].dates.mon = '2026-11-30';
  return s;
})(), PASSWORD, { routes: [], streams: [], backupKind: 'comprehensive', now: '2026-12-21T08:42:00.000Z', appVersion: '0.30.0' });

try {
  // Primary dark 412×915 gallery + light variants.
  for (const theme of ['dark', 'light']) {
    const isLight = theme === 'light';
    await captureUxCohort(theme, { light: isLight });

    // Synthetic athlete surfaces: workout logger, rest timer, picker, completion,
    // exercise library/detail, and backup settings/sheets.
    {
      const { context, page, errors } = await openContext({ state: buildSyntheticAthleteState({ theme }), theme });
      try {
        await gotoApp(page);
        await prepareCockpit(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, '03-workout-logger', 'Active workout logger', { theme, variant: isLight ? 'light' : 'primary', errors });
        if (!isLight) {
          const checkpoint = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .gym-check').first();
          await checkpoint.click();
          await page.waitForSelector('#cockpitTimerBar.active', { timeout: 5000 });
          await page.waitForTimeout(350);
          await shot(page, '04-rest-timer', 'Rest timer dock', { theme, variant: 'primary', errors });
        } else {
          const checkpoint = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .gym-check').first();
          await checkpoint.click();
          await page.waitForSelector('#cockpitTimerBar.active', { timeout: 5000 });
          await page.waitForTimeout(350);
          await page.evaluate(() => window.scrollTo(0, 0));
          await shot(page, '04-rest-timer', 'Rest timer dock', { theme, variant: 'light', errors });
        }
      } finally { await context.close(); }
    }
    {
      const { context, page, errors } = await openContext({ state: buildSyntheticAthleteState({ theme }), theme });
      try {
        await gotoApp(page);
        await enterCockpit(page, { day: 'mon' });
        const add = page.getByRole('button', { name: /Add Unplanned Exercise/i });
        await add.click();
        await page.waitForSelector('#addExerciseModal.active', { timeout: 8000 });
        await page.waitForTimeout(350);
        await shot(page, '05-exercise-picker', 'Exercise picker', { theme, variant: isLight ? 'light' : 'primary', errors });
      } finally { await context.close(); }
    }
    {
      const { context, page, errors } = await openContext({ state: buildSyntheticAthleteState({ theme }), theme });
      try {
        await gotoApp(page);
        await prepareCockpit(page);
        const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
        const checkboxes = card.locator('.cockpit-set-row .gym-check');
        const count = await checkboxes.count();
        for (let i = 0; i < count; i += 1) {
          const input = checkboxes.nth(i);
          if (!(await input.isChecked().catch(() => false))) await input.click();
          await page.waitForTimeout(80);
        }
        await page.click('#cockpitActiveHead [data-action="open-finish-modal"]');
        await page.locator('#summaryModal.active').waitFor({ state: 'visible' });
        await page.locator('#summarySaveAction').click();
        await page.locator('#sessionRecapScreen').waitFor({ state: 'visible', timeout: 15000 });
        await page.waitForTimeout(450);
        await shot(page, '12-workout-completion', 'Workout completion — saved recap receipt', { theme, variant: isLight ? 'light' : 'primary', errors });
        if (!isLight) await fullShot(page, '12-workout-completion', 'Workout completion');
      } catch (error) {
        issues.push(`12-workout-completion ${theme}: ${error instanceof Error ? error.message : String(error)}`);
        console.error(error);
      } finally { await context.close(); }
    }
    {
      const { context, page, errors } = await openContext({ state: buildSyntheticAthleteState({ theme }), theme });
      try {
        await gotoApp(page);
        await openLibrary(page);
        await shot(page, '06-exercise-library', 'Exercise Library 2.1 — discovery', { theme, variant: isLight ? 'light' : 'primary', errors });
        const anatomy = page.locator('#exLibAnatomy');
        if (await anatomy.count()) {
          const isOpen = await anatomy.evaluate((el) => el.hasAttribute('open'));
          if (!isOpen) await page.click('#exLibAnatomy > summary');
          await anatomy.scrollIntoViewIfNeeded();
          await page.waitForTimeout(260);
          await shot(page, '07-anatomy', 'Exercise anatomy illustration', { theme, variant: isLight ? 'light' : 'primary', errors });
          await page.evaluate(() => window.scrollTo(0, 0));
        }
        await openExerciseDetail(page, 'Back Squat');
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, '08-exercise-overview', 'Exercise Overview', { theme, variant: isLight ? 'light' : 'primary', errors });
        if (!isLight) await fullShot(page, '08-exercise-overview', 'Exercise Overview');
        await page.click('[data-action="ex-lib-detail-tab"][data-tab="performance"]');
        await page.waitForTimeout(280);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, '09-exercise-performance', 'Exercise Performance', { theme, variant: isLight ? 'light' : 'primary', errors });
        await page.click('[data-action="ex-lib-detail-tab"][data-tab="technique"]');
        await page.waitForTimeout(280);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, '10-exercise-technique', 'Exercise Technique guide', { theme, variant: isLight ? 'light' : 'primary', errors });
      } catch (error) {
        issues.push(`exercise library/detail ${theme}: ${error instanceof Error ? error.message : String(error)}`);
        console.error(error);
      } finally { await context.close(); }
    }
    {
      const fixture = buildCompactLinkedWorkoutFixture();
      if (theme === 'light') { fixture.state.settings.theme = 'light'; fixture.state.settings.palette = 'day'; }
      const { context, page, errors } = await openContext({ state: fixture.state, theme, clock: fixture.startTs, timezone: 'Australia/Sydney' });
      try {
        await gotoApp(page);
        await seedLinkedStream(page, fixture);
        await clickActivities(page);
        await page.locator('.activity-history-row', { hasText: 'Strength B' }).first().click();
        await page.waitForSelector('.actd-shell .ichart', { timeout: 15000 });
        await page.waitForTimeout(450);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, '13-linked-garmin-strength', 'Linked Garmin strength workout', { theme, variant: isLight ? 'light' : 'primary', errors });
        const completed = page.locator('.actd-completed-strength').first();
        if (!isLight) {
          const recordingData = page.locator('.actd-set-info').first();
          if (await recordingData.count()) {
            const summary = recordingData.locator('summary').first();
            if (await summary.count()) { try { await summary.click({ timeout: 2000 }); } catch { /* optional */ } }
            await page.waitForTimeout(200);
          }
          await fullShot(page, '13-linked-garmin-strength', 'Linked Garmin strength', { expandActivities: true });
          if (await completed.count()) {
            await page.evaluate(() => {
              const scroller = document.getElementById('activitiesScreen');
              const el = document.querySelector('.actd-completed-strength');
              if (!scroller || !el) return;
              const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
              scroller.scrollTop = Math.max(0, top - 12);
            });
            await page.waitForTimeout(250);
            await shot(page, '13b-linked-strength-sets', 'Completed linked sets grouped by OpenHybrid exercise with Garmin durations', { theme, variant: 'primary', errors });
          }
          if (await recordingData.count()) {
            await page.evaluate(() => {
              const scroller = document.getElementById('activitiesScreen');
              const el = document.querySelector('.actd-rest-intervals') || document.querySelector('.actd-unassigned-recording');
              if (!scroller || !el) return;
              const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
              scroller.scrollTop = Math.max(0, top - 12);
            });
            await page.waitForTimeout(200);
            await shot(page, '13c-linked-strength-rest-data', 'Garmin rest intervals kept separate from logged sets', { theme, variant: 'primary', errors });
          }
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(150);
          const chart = page.locator('.actd-chart').first();
          if (await chart.count()) {
            await chart.scrollIntoViewIfNeeded();
            await page.waitForTimeout(250);
            const marker = page.locator('.actd-shell .ichart__marker-chip, .actd-shell .ichart__marker').first();
            if (await marker.count()) {
              try { await marker.click({ timeout: 3000 }); } catch { /* marker may already be selected */ }
              await page.waitForTimeout(200);
            }
            await shot(page, '14-hr-chart-set-markers', 'Heart rate chart with selected set markers', { theme, variant: 'primary', errors });
            const expanded = page.locator('.actd-chart .ichart__expand').first();
            if (await expanded.count()) {
              try { await expanded.click({ timeout: 2000 }); await page.waitForTimeout(250); } catch { /* optional */ }
            }
          }
        } else if (await completed.count()) {
          await page.evaluate(() => {
            const scroller = document.getElementById('activitiesScreen');
            const el = document.querySelector('.actd-completed-strength');
            if (!scroller || !el) return;
            const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
            scroller.scrollTop = Math.max(0, top - 12);
          });
          await page.waitForTimeout(250);
          await shot(page, '13b-linked-strength-sets', 'Completed linked sets grouped by OpenHybrid exercise with Garmin durations', { theme, variant: 'light', errors });
        }
      } catch (error) {
        issues.push(`linked Garmin strength ${theme}: ${error instanceof Error ? error.message : String(error)}`);
        console.error(error);
      } finally { await context.close(); }
    }
    await captureBackupSurface(theme, backupEncrypted);
  }

  // Representative full-page, narrow and 200% text captures (dark unless noted).
  {
    const { context, page, errors } = await openContext({ state: buildSyntheticAthleteState({ theme: 'dark' }), theme: 'dark', width: 360, height: 844 });
    try {
      await gotoApp(page);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(200);
      await shot(page, '01-home-360-dark-200pct', 'Home 360 dark 200% text', { theme: 'dark', variant: 'variants', errors });
    } finally { await context.close(); }
  }
  {
    const { context, page, errors } = await openContext({ state: buildUxFixture('normal', { theme: 'light' }), theme: 'light', width: 360, height: 844, clock: Date.parse(`${UX_TODAY}T09:00:00+11:00`), timezone: 'Australia/Sydney' });
    try {
      await gotoApp(page);
      await shot(page, '01-home-360-light', 'Home 360 light', { theme: 'light', variant: 'variants', errors });
      await page.click('.bottom-nav [data-target="workout"]');
      await page.waitForSelector('#trainLanding', { timeout: 15000 });
      await page.waitForTimeout(300);
      await shot(page, '02-train-360-light', 'Train 360 light', { theme: 'light', variant: 'variants', errors });
    } finally { await context.close(); }
  }
  {
    const fixture = buildCompactLinkedWorkoutFixture();
    const { context, page, errors } = await openContext({ state: fixture.state, theme: 'dark', width: 360, height: 844, clock: fixture.startTs });
    try {
      await gotoApp(page);
      await seedLinkedStream(page, fixture);
      await clickActivities(page);
      await page.locator('.activity-history-row', { hasText: 'Strength B' }).first().click();
      await page.waitForSelector('.actd-shell .ichart', { timeout: 15000 });
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(300);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, '13-linked-garmin-strength-360-dark-200pct', 'Linked Garmin strength 360 dark 200% text', { theme: 'dark', variant: 'variants', errors });
      await page.evaluate(() => {
        const scroller = document.getElementById('activitiesScreen');
        const el = document.querySelector('.actd-completed-strength');
        if (scroller && el) {
          const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
          scroller.scrollTop = Math.max(0, top - 12);
        }
      });
      await page.waitForTimeout(200);
      await shot(page, '13b-linked-strength-sets-360-dark-200pct', 'Compact linked strength table 360 dark 200% responsive grid', { theme: 'dark', variant: 'variants', errors });
    } finally { await context.close(); }
  }
  {
    const { context, page, errors } = await openContext({ state: backupState('light'), theme: 'light', width: 360, height: 844, clock: BACKUP_CLOCK, remote: true });
    try {
      await page.goto(`${BASE}/#/settings/data`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-action="open-encrypted-export-sheet"]', { timeout: 15000 });
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(250);
      await shot(page, '21-backup-settings-360-light-200pct', 'Backup settings 360 light 200% text', { theme: 'light', variant: 'variants', errors });
    } finally { await context.close(); }
  }
} finally {
  await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify({ generatedFrom: 'integrated 0.30.0 runtime', primaryViewport: '412x915', primaryTheme: 'Studio dark', captures: manifest, issues }, null, 2)}\n`);
  await writeFile(path.join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>openHybrid 0.30.0 consolidated gallery</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;background:#f6f2ea;color:#222}h1{font-size:22px}h2{font-size:15px;margin:24px 0 8px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px}figure{margin:0;background:#fff;padding:8px;border:1px solid #ddd}img{width:100%;height:auto;display:block}figcaption{font-size:12px;margin-top:6px;color:#555}</style>
<h1>openHybrid 0.30.0 — fresh consolidated screenshot gallery</h1><p>Primary viewport 412×915 (owner mobile profile), Studio dark. Light, full-page, narrow and 200% variants are linked from the same case names.</p>
${['primary', 'light', 'full', 'variants'].map((variant) => `<h2>${variant}</h2><div class="grid">${manifest.filter((entry) => entry.variant === variant).map((entry) => `<figure><img src="${entry.relativePath}" alt="${entry.id} ${entry.label}"><figcaption><strong>${entry.id}</strong> — ${entry.label}</figcaption></figure>`).join('')}</div>`).join('\n')}
`).catch(() => {});
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
const manifestLines = [
  '# Consolidated 0.30.0 screenshot gallery',
  '',
  'Generated from the integrated runtime with deterministic synthetic fixtures. Primary viewport: 412×915 (mobile profile); primary theme: Studio dark. See `manifest.json` for measurements, overflow checks and browser errors.',
  '',
  '## Required surfaces',
  '',
  ...manifest.filter((entry) => entry.variant === 'primary').map((entry) => `- **${entry.id}** — ${entry.label} (\`${entry.relativePath}\`)`),
  '',
  '## Variants',
  '',
  `- Light: ${manifest.filter((entry) => entry.variant === 'light').length} captures in \`light/\`.`,
  `- Full-page: ${manifest.filter((entry) => entry.variant === 'full').length} captures in \`full/\`.`,
  `- Narrow / 200%: ${manifest.filter((entry) => entry.variant === 'variants').length} captures in \`variants/\`.`,
  '',
  '## Issues',
  '',
  ...(issues.length ? issues.map((entry) => `- ${entry}`) : ['- None recorded (zero horizontal overflow, no browser errors).']),
  '',
];
await writeFile(path.join(OUT, 'MANIFEST.md'), `${manifestLines.join('\n')}\n`);
console.log(`Screenshots captions: ${manifest.length}; issues: ${issues.length}`);
if (issues.length) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
}
