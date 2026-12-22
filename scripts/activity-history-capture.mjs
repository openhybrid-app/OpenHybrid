// Evidence capture for v0.21 activity history: FIT import preview, naming,
// premium activity detail across widths/themes/text sizes, share sheet and the
// restored pre-#541 body map. Writes to docs/screenshots/v0.21-activity-history.
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { requiredFitFixtures } from './lib/fit-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = outArg ? outArg.slice('--out='.length) : path.join(ROOT, 'docs/screenshots/v0.21-activity-history');
await mkdir(OUT, { recursive: true });
const runtime = await resolveChromium();
if (!runtime) { console.error('capture: no Chromium available'); process.exit(1); }
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/index.html`;
const TZ = 'Australia/Sydney';
const CLOCK = Date.UTC(2026, 11, 19, 10, 0, 0);
const STORAGE_KEY = 'hybrid_engine_v2_state';
const fixtures = requiredFitFixtures();
const geometry = { screenshots: [], overflow: [], shareExports: [] };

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
    settings: { sex: 'male', name: 'Athlete', onboardingComplete: true, theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon' },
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

function muscleState(theme) {
  const set = (w, r) => ({ w, r, c: true });
  return {
    schemaVersion: 21, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_ml', weekStartedAt: '2026-11-16',
    activations: [{ id: 'act_ml', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: '2026-10-26' }],
    settings: {
      sex: 'male', name: 'Muscle Athlete', theme, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true,
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true }, bandWeights: { L: 10, M: 20, H: 30 },
      equipmentProfiles: [], musclePriorities: { chest: 'grow', quads: 'grow' },
    },
    activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    customPrograms: [],
    routines: [], libraryFolders: [], bodyMeasurements: [], bodyWeightLog: [],
    weeks: {
      '1': {
        activationId: 'act_ml', programId: 'hybrid_engine', dates: { mon: '2026-11-16', tue: '2026-11-17' },
        lifts: {
          mon: { 'Barbell Bench Press': [set('60', '8'), set('60', '8')], 'Barbell Row': [set('50', '10'), set('50', '10')], 'Lateral Raise': [set('8', '12')], 'Barbell Curl': [set('20', '10')], 'Standing Calf Raise': [set('60', '15')] },
          tue: { 'Back Squat': [set('80', '5'), set('80', '5')], 'Romanian Deadlift': [set('70', '8')], Plank: [{ c: true, mode: 'time', sec: '60' }], 'Unknown Movement': [set('20', '10')] },
        },
        runs: {}, sessionStatus: {}, sessionSummary: {}, runSessions: {}, liftOrder: {}, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
      },
    },
    bodyWeightLog: [], wellnessLog: [], healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0, lastRecordedDate: null }, loadMetrics: { atl: 0, ctl: 0 },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openApp(state) {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: TZ });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function');
  await page.waitForTimeout(450);
  // Dismiss any onboarding overlay (a fresh storage seed can race the boot check).
  await page.evaluate(() => {
    for (const id of ['onboardingOverlay', 'sexGate']) {
      const el = document.getElementById(id);
      if (el?.classList.contains('active')) el.classList.remove('active');
    }
    document.getElementById('app-root')?.removeAttribute('inert');
  });
  await page.waitForTimeout(150);
  return { context, page };
}

async function capture(page, name, { fullPage = false, viewport = { width: 390, height: 844 }, theme = 'dark', zoom = false, checkOverflow = true } = {}) {
  await page.setViewportSize(viewport);
  await page.evaluate(async ([nextTheme, textZoom]) => {
    document.documentElement.setAttribute('data-theme', nextTheme);
    if (!document.documentElement.getAttribute('data-palette')) document.documentElement.setAttribute('data-palette', 'midnight');
    const { applyThemeTokens } = await import('./js/theme/tokens.js');
    applyThemeTokens(document.documentElement);
    document.documentElement.style.fontSize = textZoom ? '200%' : '';
  }, [theme, zoom]);
  await page.waitForTimeout(120);
  if (checkOverflow) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) geometry.overflow.push({ name, viewport: viewport.width, theme, zoom, overflow });
  }
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage });
  geometry.screenshots.push({ name, file: path.basename(file), width: viewport.width, height: viewport.height, theme, zoom, fullPage });
  console.log(name);
}

async function uploadFit(page, fixture, { mode = null, title = null } = {}) {
  await page.locator('#fitUpload').setInputFiles({ name: fixture.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixture.buffer) });
  await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
  if (mode) await page.locator('.fit-imp-item [data-import-mode]').selectOption(mode);
  if (title) await page.locator('.fit-imp-item [data-import-title]').fill(title);
  return page.locator('.fit-imp-dialog');
}

async function waitToastGone(page) {
  await page.waitForFunction(() => {
    const toast = document.getElementById('sysToast');
    return !toast || !toast.classList.contains('show');
  }, null, { timeout: 6000 }).catch(() => {});
}

async function exportSharePng(page, name) {
  const dataUrl = await page.evaluate(() => document.querySelector('.actd-share-canvas')?.toDataURL('image/png') || '');
  if (!dataUrl.startsWith('data:image/png;base64,')) throw new Error(`share canvas missing for ${name}`);
  const bytes = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  await writeFile(path.join(OUT, `${name}.png`), bytes);
  geometry.shareExports.push({
    name, file: `${name}.png`, bytes: bytes.length,
    width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20),
  });
  console.log(name);
}

try {
  // Empty history state first.
  {
    const empty = activityState();
    empty.weeks = {};
    const { context, page } = await openApp(empty);
    await page.locator('#homeQuickActions [data-action="open-activities"]').click();
    await page.waitForSelector('#activitiesScreen', { state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#activitiesContent')?.innerText.includes('No training logged'));
    await capture(page, 'history-empty-390-dark');
    await capture(page, 'history-empty-390-light', { theme: 'light' });
    await context.close();
  }

  // Populated activity history: import via the cockpit watch input.
  const { context, page } = await openApp(activityState());
  await page.locator('#homeQuickActions [data-action="open-activities"]').click();
  await page.waitForSelector('#activitiesScreen', { state: 'visible' });
  await page.waitForSelector('.activity-history-row');
  // Import preview screenshot (leave modal open).
  await uploadFit(page, fixtures.f45);
  await page.locator('.fit-imp-item [data-import-mode]').selectOption('attach:0');
  await page.locator('.fit-imp-item [data-import-title]').fill('Lunch F45 🏋️');
  await capture(page, 'import-preview-390-dark');
  await capture(page, 'import-preview-390-light', { theme: 'light' });
  await capture(page, 'import-preview-320-dark-200', { viewport: { width: 320, height: 844 }, zoom: true });
  await page.locator('[data-import-submit]').click();
  await page.waitForSelector('.fit-imp-dialog', { state: 'detached' });
  await page.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((node) => (node.textContent || '').includes('Lunch F45')));
  await uploadFit(page, fixtures.running, { title: 'Sunrise tempo 8k 🌅' });
  await page.locator('[data-import-submit]').click();
  await page.waitForSelector('.fit-imp-dialog', { state: 'detached' });
  await page.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((node) => (node.textContent || '').includes('Sunrise tempo')));
  for (const key of ['cycling', 'motocross', 'multisport', 'strengthSets', 'functionalNoDistance']) {
    await uploadFit(page, fixtures[key]);
    await page.locator('[data-import-submit]').click();
    await page.waitForSelector('.fit-imp-dialog', { state: 'detached' });
    await page.waitForTimeout(220);
  }
  await page.waitForFunction(() => document.querySelectorAll('.activity-history-row').length >= 7);
  await waitToastGone(page);

  // History list/calendar/filters.
  for (const [name, width, theme, zoom] of [
    ['history-list-390-dark', 390, 'dark', false],
    ['history-list-390-light', 390, 'light', false],
    ['history-list-320-dark-200', 320, 'dark', true],
    ['history-list-412-light', 412, 'light', false],
  ]) {
    await capture(page, name, { viewport: { width, height: 844 }, theme, zoom });
  }
  await page.locator('[data-action="set-history-view"][data-view="calendar"]').click();
  await page.waitForSelector('.history-calendar');
  for (const [name, width, theme, zoom] of [
    ['history-calendar-390-dark', 390, 'dark', false],
    ['history-calendar-390-light', 390, 'light', false],
    ['history-calendar-320-light-200', 320, 'light', true],
  ]) {
    await capture(page, name, { viewport: { width, height: 844 }, theme, zoom });
  }
  await page.locator('[data-action="set-history-view"][data-view="list"]').click();

  // Detail captures for each activity; helper opens by row text.
  async function openDetailByText(text) {
    if (await page.locator('#activitiesScreen .activity-detail-shell').count()) {
      await page.locator('#activitiesBack').click();
      await page.waitForFunction(() => {
        const screen = document.getElementById('activitiesScreen');
        return screen && screen.style.display !== 'none' && document.querySelectorAll('.activity-history-row').length > 0;
      });
    }
    await page.waitForSelector('.activity-history-row');
    await page.locator('.activity-history-row', { hasText: text }).first().click();
    await page.waitForSelector('.actd-shell .ichart, .activity-detail-shell');
    await page.waitForTimeout(260);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const detailNames = [
    ['Lunch F45', 'detail-f45-attached'],
    ['Sunrise tempo', 'detail-running'],
    ['Hill ride', 'detail-cycling'],
    ['Saturday Motocross', 'detail-motocross'],
    ['Triathlon brick', 'detail-multisport'],
    ['Upper strength', 'detail-strength-sets'],
    ['Functional circuit', 'detail-functional'],
  ];
  for (const [rowText, prefix] of detailNames) {
    await openDetailByText(rowText);
    // Top viewport capture + chart-in-view capture.
    await capture(page, `${prefix}-390-dark`, { viewport: { width: 390, height: 844 } });
    await capture(page, `${prefix}-390-light`, { viewport: { width: 390, height: 844 }, theme: 'light' });
    if (prefix === 'detail-running' || prefix === 'detail-f45-attached') {
      await capture(page, `${prefix}-320-dark-200`, { viewport: { width: 320, height: 844 }, theme: 'dark', zoom: true });
      await capture(page, `${prefix}-360-light`, { viewport: { width: 360, height: 844 }, theme: 'light' });
      await capture(page, `${prefix}-412-dark`, { viewport: { width: 412, height: 844 }, theme: 'dark' });
      await capture(page, `${prefix}-768-tablet-light`, { viewport: { width: 768, height: 1024 }, theme: 'light' });
      await capture(page, `${prefix}-1280-desktop-dark`, { viewport: { width: 1280, height: 900 }, theme: 'dark' });
      // Scroll chart into view for a chart-focused capture.
      await page.evaluate(() => { document.querySelector('.actd-chart')?.scrollIntoView({ block: 'center' }); });
      await page.waitForTimeout(150);
      await capture(page, `${prefix}-chart-390-light`, { viewport: { width: 390, height: 844 }, theme: 'light' });
    }
  }

  // Running detail: pace tab, share sheet, rename dialog.
  await openDetailByText('Sunrise tempo');
  await page.locator('.actd-chart-tab', { hasText: 'Pace' }).click();
  await page.waitForFunction(() => document.querySelector('.actd-chart .ichart__title')?.textContent.startsWith('Pace'));
  await page.evaluate(() => { document.querySelector('.actd-chart')?.scrollIntoView({ block: 'center' }); });
  await capture(page, 'detail-running-pace-chart-390-dark', { viewport: { width: 390, height: 844 }, theme: 'dark' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.actd-head-more[data-action="toggle-activity-menu"]').click();
  await page.waitForSelector('#activityActionMenu:not([hidden])');
  await page.locator('#activityActionMenu [data-action="rename-activity"]').click();
  await page.waitForSelector('.activity-rename-dialog');
  await capture(page, 'rename-dialog-390-dark', { viewport: { width: 390, height: 844 }, checkOverflow: false });
  await capture(page, 'rename-dialog-390-light', { viewport: { width: 390, height: 844 }, theme: 'light', checkOverflow: false });
  await page.locator('[data-rename-cancel]').click();
  await page.waitForSelector('.activity-rename-dialog', { state: 'detached' });
  await page.locator('.actd-head-share[data-action="share-activity"]').click();
  await page.waitForSelector('.actd-share-dialog');
  await capture(page, 'share-sheet-390-dark', { viewport: { width: 390, height: 844 }, checkOverflow: false });
  await exportSharePng(page, 'share-export-running-default-390-dark');
  await capture(page, 'share-sheet-390-light', { viewport: { width: 390, height: 844 }, theme: 'light', checkOverflow: false });
  await capture(page, 'share-sheet-320-dark-200', { viewport: { width: 320, height: 844 }, theme: 'dark', zoom: true, checkOverflow: false });
  await page.locator('[data-share-option="includeRoute"]').check().catch(() => {});
  await page.waitForTimeout(160);
  await exportSharePng(page, 'share-export-running-route-optin-390-light');
  await capture(page, 'share-sheet-route-optin-390-light', { viewport: { width: 390, height: 844 }, theme: 'light', checkOverflow: false });
  await page.locator('.actd-share-close').click();
  await context.close();

  // F45 standalone context (same synthetic fixture imported as a new activity).
  {
    const { context: soloContext, page: soloPage } = await openApp(activityState());
    await soloPage.locator('#homeQuickActions [data-action="open-activities"]').click();
    await soloPage.waitForSelector('#activitiesScreen', { state: 'visible' });
    await soloPage.waitForSelector('.activity-history-row');
    await uploadFit(soloPage, fixtures.f45, { title: 'F45 Hollywood 🏋️' });
    await soloPage.locator('[data-import-submit]').click();
    await soloPage.waitForSelector('.fit-imp-dialog', { state: 'detached' });
    await soloPage.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((node) => (node.textContent || '').includes('F45 Hollywood')));
    await waitToastGone(soloPage);
    await soloPage.locator('.activity-history-row', { hasText: 'F45 Hollywood' }).first().click();
    await soloPage.waitForSelector('.actd-shell .ichart');
    await soloPage.waitForTimeout(240);
    for (const [name, width, theme, zoom] of [
      ['detail-f45-standalone-390-dark', 390, 'dark', false],
      ['detail-f45-standalone-390-light', 390, 'light', false],
      ['detail-f45-standalone-320-dark-200', 320, 'dark', true],
      ['detail-f45-standalone-412-dark', 412, 'dark', false],
    ]) {
      await capture(soloPage, name, { viewport: { width, height: 844 }, theme, zoom });
    }
    await soloPage.evaluate(() => { document.querySelector('.actd-chart')?.scrollIntoView({ block: 'center' }); });
    await soloPage.waitForTimeout(150);
    await capture(soloPage, 'detail-f45-standalone-chart-390-light', { viewport: { width: 390, height: 844 }, theme: 'light' });
    await soloContext.close();
  }

  await writeFile(path.join(OUT, 'geometry.json'), JSON.stringify(geometry, null, 2) + '\n');
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Screenshots written to ${OUT}`);
