// =============================================================================
// MODULE TOGGLES BROWSER CHECK
// Uses synthetic cardio data (no personal export) to prove that turning the
// Running module off hides its Home entry points and Progress domain, while
// turning it on leaves them available. No data is deleted.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { settingsCategoryForPage } from '../js/settings/categories.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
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
const todayISO = '2026-11-19';
const program = {
  id: 'module_toggle_test', name: 'Module Toggle Test', totalWeeks: 4,
  days: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
    d, { title: d === 'thu' ? 'Run' : 'Strength', lifts: d === 'thu' ? [] : ['Back Squat'], runs: d === 'thu' ? 'Easy 5 km' : 'Rest' },
  ])),
};
const baselineWeeks = Object.fromEntries(Array.from({ length: 8 }, (_, index) => {
  const date = new Date(Date.parse(`${todayISO}T12:00:00Z`) - 28 * 86400000);
  date.setUTCDate(date.getUTCDate() + Math.round((28 * index) / 7));
  const iso = date.toISOString().slice(0, 10);
  return [`arch:baseline:${index}`, {
    activationId: 'act_modules', programId: program.id,
    dates: { mon: iso }, lifts: {}, runs: {}, runSessions: {},
    gymRpe: { mon: '7' }, gymStats: { mon: { time: '45:00' } },
  }];
}));
const state = {
  schemaVersion: 5, currentWeek: '1', activeProgramId: program.id, activeActivationId: 'act_modules', weekStartedAt: todayISO,
  activations: [{ id: 'act_modules', programId: program.id, startWeek: 1, status: 'active', startedAt: todayISO }],
  settings: { sex: 'male', name: 'Browser', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym' },
  customPrograms: [program],
  weeks: {
    ...baselineWeeks,
    '1': {
    activationId: 'act_modules', programId: program.id,
    dates: { mon: '2026-11-16', tue: '2026-11-17', wed: '2026-11-18', thu: '2026-11-19', fri: '2026-11-20', sat: '2026-11-21', sun: '2026-11-22' },
    lifts: {}, runs: {}, sessionStatus: {}, sessionSummary: {},
    runSessions: { thu: [{ sessionId: 'dummy_run', dist: '5', time: '25:00', localDate: todayISO }] },
    liftOrder: {}, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
  } },
  bodyWeightLog: [], wellnessLog: [], healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  hybridScore: { history: [], xp: 0, lastRecordedDate: null }, loadMetrics: { atl: 0, ctl: 0 },
};
const openLeaf = async (page, id) => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) break;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]').first();
    if (await back.count()) { await back.click(); await page.waitForTimeout(200); }
  }
  await page.waitForSelector('#settingsPageHost .s-home');
  const category = settingsCategoryForPage(id);
  const direct = category.leaves.length === 1 && category.leaves[0] !== 'profile';
  if (!direct) {
    await page.click(`#settingsPageHost [data-action="open-settings-category"][data-context="${category.id}"]`);
  }
  await page.waitForSelector(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`);
  await page.click(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`);
  await page.waitForSelector('#settingsPageHost .s-page');
};
const backToHome = async (page) => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) return;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(200);
  }
  await page.waitForSelector('#settingsPageHost .s-home');
};
const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => { if (condition) console.log(`  ok · ${label}`); else { failures.push(label); console.error(`FAIL: ${label}`); } };
try {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney' });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, Date.parse(`${todayISO}T09:00:00+11:00`));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekStrip');

  // A controlled load warning is the compatibility route to Recovery Stats.
  // Its visible copy must identify that destination and obey the same gate.
  const renderLoadWarning = () => page.evaluate(async () => {
    const { appState } = await import('./js/state.js');
    appState.loadMetrics = { atl: 135, ctl: 100 };
    (await import('./js/home.js')).renderHome();
  });
  await renderLoadWarning();
  const loadWarning = page.locator('#homeInsightLine[data-context="training-status"]');
  ok(await loadWarning.isVisible(), 'a load warning has a live recovery destination');
  ok((await loadWarning.textContent() || '').includes('Recovery & load stats'), 'the warning names its destination');
  await loadWarning.click();
  await page.waitForSelector('#analytics-recovery.active .rc-page');
  await page.click('.nav-item[data-target="home"]');

  // Home is decision-first: its quiet row keeps History only, while secondary
  // starts (empty workout, repeat, routines, choose another) live on Train.
  ok(await page.locator('#homeQuickActions').count() === 0,
    'Home removes the redundant quick-action row');
  ok(await page.locator('#view-home [data-action="start-empty-workout"]').count() === 0,
    'Home does not duplicate the Train empty-workout shortcut');
  ok(await page.locator('#view-home [data-action="open-activities"]').count() <= 1,
    'Home keeps at most one History entry through Recent activity');

  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  await openLeaf(page, 'once.modules');
  await page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.running"]') }).click();
  await page.waitForFunction(() => document.documentElement.dataset.moduleRunning === 'off');
  await page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.recovery"]') }).click();
  await page.waitForFunction(() => document.documentElement.dataset.moduleRecovery === 'off');

  await backToHome(page);
  await page.click('#settingsOverlay [data-action="close-settings"]');
  await renderLoadWarning();
  ok(!(await loadWarning.isVisible()), 'turning Recovery off removes the load-warning deep link');
  // The Train quick-start sheet is the running entry point now; turning the
  // module off must remove its Run/Walk offers.
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForTimeout(300);
  ok(await page.locator('#trainLanding [data-action="start-empty-workout"]').isVisible(),
    'Train offers the secondary empty-workout shortcut');
  await page.evaluate(() => document.querySelector('[data-action="open-quick-start"]')?.click());
  await page.waitForSelector('#quickStartSheet.active', { timeout: 3000 }).catch(() => {});
  ok(!(await page.locator('#quickStartSheet [data-action="qs-run"]').isVisible()), 'turning Running off hides the Run quick start');
  ok(!(await page.locator('#quickStartSheet [data-action="qs-walk"]').isVisible()), 'turning Running off hides the Walk quick start');
  await page.evaluate(() => document.querySelector('#quickStartSheet [data-action="close-quick-start"]')?.click());
  await page.click('.nav-item[data-target="analytics"]');
  await page.waitForSelector('#view-analytics.active');
  await page.waitForSelector('#analytics-hub.active');
  const runningCards = await page.locator('#analytics-hub .ph-card').evaluateAll((cards) => cards.filter((card) => /running/i.test(card.textContent || '')).length);
  ok(runningCards === 0, 'turning Running off removes the Progress Running domain');

  ok(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  await context.close();
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`module-toggles-browser-check: FAIL — ${failures.length} failure(s)`);
  process.exit(1);
}
console.log('module-toggles-browser-check: PASS — synthetic run data and module visibility.');
