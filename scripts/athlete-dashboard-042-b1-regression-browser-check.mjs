// =============================================================================
// OpenHybrid 0.42 Phase B.1 — production dashboard correction regressions
// -----------------------------------------------------------------------------
// Real Chromium checks over the shipped app (synthetic fixtures only):
//   R1 strength metric/observed comparison integrity and unit consistency
//   R2/R3 portable transfer fail-closed, confirmation and truthful feedback
//   R4 chart readability (actual rendered labels), responsive/accessibility matrix
//   R7 fresh default, existing introduction, explicit preference and dismissal
// =============================================================================
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock, browserIsRequired } from './browser-runtime.mjs';
import { buildA2State, buildLongHistoryState, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';
import { STUDIO3_ACCENTS, defaultStudio3Prefs } from '../js/theme/tokens.studio3.js';
import { CONTRACT_ID, exportAdditivePayload } from '../js/dashboard/persistence-contract.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STORAGE_KEY = 'hybrid_engine_v2_state';
const REQUIRED = browserIsRequired();
const CLOCK = Date.parse(`${PREVIEW_TODAY}T10:00:00+11:00`);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const clone = (v) => JSON.parse(JSON.stringify(v));

function startServer() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
        const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
        let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        if (!path.extname(rel)) rel = 'index.html';
        const file = path.resolve(ROOT, rel);
        if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe');
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
      } catch { if (!res.headersSent) res.writeHead(404); res.end('Not found'); }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function baseNext(scenario = 'experienced', mutate = null, { mode = 'dark', accent = 'teal', experience = 'next' } = {}) {
  const state = buildA2State(scenario);
  state.schemaVersion = 24;
  state.settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
  state.settings.onboardingComplete = true;
  state.settings.sex = state.settings.sex || 'male';
  state.settings.name = state.settings.name || 'Alex';
  state.weeks = state.weeks && typeof state.weeks === 'object' ? state.weeks : {};
  state.prGoals = state.prGoals && typeof state.prGoals === 'object' ? state.prGoals : {};
  const ui = state.settings.ui && typeof state.settings.ui === 'object' ? state.settings.ui : {};
  if (experience) state.settings.ui = { ...ui, dashboard: { ...(ui.dashboard || {}), experience } };
  else { const { dashboard: _d, ...rest } = ui; state.settings.ui = rest; }
  if (mode) {
    const prefs = defaultStudio3Prefs();
    prefs.appearance.mode = mode;
    prefs.appearance.accent = accent;
    state.settings.studio3 = prefs;
    state.settings.theme = mode === 'light' ? 'light' : 'dark';
  }
  if (mutate) mutate(state);
  return state;
}

function strengthFixture(weightUnit = 'kg', extraGoals = []) {
  return (state) => {
    state.settings.weightUnit = weightUnit;
    state.weeks = {};
    state.manualActivities = [];
    state.bodyWeightLog = [];
    state.strengthGoals = [
      { id: 'goal-120x5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 },
      ...extraGoals,
    ];
    state.prGoals = {};
    const add = (dateISO, weight) => {
      const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${dateISO}T12:00:00Z`).getUTCDay()];
      const set = stampCompletedSet({ c: true, w: String(weight), r: '5' }, 'Barbell Bench Press', state);
      const key = `b1-${dateISO}`;
      state.weeks[key] = {
        sessionId: key, activationId: 'b1_act', programId: 'b1_prog', dates: { [day]: dateISO },
        lifts: { [day]: { 'Barbell Bench Press': [set] } }, liftOrder: { [day]: ['Barbell Bench Press'] }, liftMeta: {},
        notes: { [day]: '' }, gymRpe: { [day]: '8' }, gymStats: { [day]: { time: '30:00' } }, sessionStatus: { [day]: 'finished' }, sessionSummary: {}, runs: {}, runSessions: {},
      };
    };
    add('2026-12-20', 92.5);
    add('2026-12-27', 105);
  };
}

function largeValuesMutator(state) {
  for (const week of Object.values(state.weeks || {})) {
    for (const day of Object.keys(week?.lifts || {})) {
      const sets = week.lifts[day]?.['Barbell Bench Press'];
      if (Array.isArray(sets) && sets[0]) { sets[0].w = '1205.5'; sets[0].r = '10'; sets[0].c = true; break; }
    }
  }
}
function longNamesMutator(state) {
  state.settings.name = 'Alexandria-Cassandra Montgomery-Wellington';
  if (state.customPrograms?.[0]) {
    state.customPrograms[0].name = 'Hybrid Strength, Endurance & Long-Horizon Precision Build 2026–27';
    if (state.customPrograms[0].days?.mon) state.customPrograms[0].days.mon.title = 'Upper A · Heavy Press, Rows & Shoulder Accessories';
  }
  const week = Object.values(state.weeks || {}).find((w) => w?.dates?.mon === '2026-12-28') || Object.values(state.weeks || {}).find((w) => w?.sessionTitle);
  if (week) week.sessionTitle = 'Upper A · Heavy Press, Rows & Shoulder Accessories';
}

async function main() {
  const runtime = await resolveChromium();
  if (!runtime) { if (REQUIRED) process.exit(1); return; }
  const { chromium, executablePath } = runtime;
  const { server, port } = await startServer();
  const BASE = `http://127.0.0.1:${port}/`;
  const browser = await chromium.launch({ headless: true, executablePath });
  const failures = []; let checks = 0;
  const fail = (message) => { failures.push(message); console.error(`FAIL: ${message}`); };
  const check = async (name, fn) => {
    const before = failures.length;
    try { await fn(); } catch (error) { fail(`${name}: ${error?.stack || error?.message || error}`); }
    if (failures.length === before) { checks += 1; console.log(`ok ${String(checks).padStart(2, '0')} — ${name}`); }
  };
  const wait = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms));

  async function openState({ state = null, width = 390, height = 844, colorScheme = 'dark', reducedMotion = 'no-preference', fresh = false, demo = false, keepStorage = false } = {}) {
    const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: TZ, colorScheme, reducedMotion, preserveDashboardPreference: true });
    if (!fresh) {
      const seed = state || baseNext();
      await context.addInitScript(({ value, key, keep, isDemo }) => {
        try {
          if (keep) return;
          if (isDemo) return;
          if (!sessionStorage.getItem('__b1_seeded')) {
            localStorage.setItem(key, JSON.stringify(value));
            sessionStorage.setItem('__b1_seeded', '1');
          }
        } catch { /* isolated */ }
      }, { value: seed, key: STORAGE_KEY, keep: keepStorage, isDemo: demo });
    }
    await context.addInitScript(pinClock, CLOCK);
    const errors = []; const external = [];
    const page = await context.newPage();
    page.on('console', (msg) => { if (msg.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_/.test(msg.text())) errors.push(`console: ${msg.text()}`); });
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('request', (request) => { const url = new URL(request.url()); if (!['127.0.0.1', 'localhost'].includes(url.hostname) && !['data:', 'blob:'].includes(url.protocol)) external.push(request.url()); });
    await page.goto(demo ? `${BASE}demo` : BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(420);
    // Boot applies data-theme after load and the tablet rail transitions
    // #app-root padding over 220ms. Wait for that transition to finish so
    // geometry assertions never measure a mid-transition layout under load.
    await page.waitForFunction(() => {
      if (!document.documentElement.dataset.theme) return false;
      const root = document.getElementById('app-root');
      const animations = typeof root?.getAnimations === 'function' ? root.getAnimations() : [];
      return animations.every((animation) => animation.playState !== 'running');
    }, null, { timeout: 10000 });
    return { context, page, errors, external };
  }
  const txt = async (page, selector) => ((await page.locator(selector).first().innerText()) || '').replace(/\s+/g, ' ').trim();
  const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
  const clickAnalytics = async (page) => { await page.locator('.bottom-nav [data-target="analytics"]').click(); await page.waitForSelector('.dsh-analytics'); await page.waitForTimeout(220); };
  const revealAreas = async (page) => {
    const picker = page.locator('.dsh-picker');
    if (await picker.isVisible() && await picker.getAttribute('aria-expanded') !== 'true') await picker.click();
  };
  const openArea = async (page, area) => {
    await revealAreas(page);
    await page.locator(`[data-dsh-action="area"][data-area="${area}"]`).click();
    await page.waitForTimeout(240);
  };
  const openCustomise = async (page) => { await page.locator('[data-dsh-action="open-customise"]').first().click(); await page.waitForSelector('#dshDialog[open]'); await page.waitForTimeout(180); };

  try {
    // ── 1. R1 strength metric/comparison integrity UI ───────────────────────
    await check('R1 strength UI: 105×5 vs 92.5×5, exact/qualifying labels, metric/goal switches, no-e1RM-substitution and lb units', async () => {
      const { context, page, errors, external } = await openState({ state: baseNext('noplan', strengthFixture('kg')), width: 1440, height: 900 });
      try {
        await clickAnalytics(page);
        await openArea(page, 'strength');
        await page.locator('[data-dsh-action="range"][data-range="7d"]').click(); await wait(280);
        assert.equal(await page.locator('[data-dsh-change="strength-metric"]').inputValue(), 'actual_reps');
        let hero = await txt(page, '.dsh-area-hero');
        assert.match(hero, /105 kg × 5/);
        assert.match(hero, /\+12\.5 kg vs 92\.5 kg × 5 \(previous period\) · \+13\.5% observed improvement/);
        assert.match(hero, /Goal 120 kg × 5 · 15 kg remaining/);
        assert.match(await txt(page, '[data-dsh-observed-reps]'), /Current period best.*105 kg × 5 · exact 5 reps/);
        assert.match(await txt(page, '[data-dsh-observed-reps]'), /Previous comparable period.*92\.5 kg × 5 · exact 5 reps/);
        assert.match(await txt(page, '.dsh-chart'), /5-rep observed/);
        assert.match(await txt(page, '.dsh-readout'), /105 kg × 5/);
        assert.match(await txt(page, '.dsh-support-grid'), /estimated 1rm \(separate estimate\).*122\.5 kg/i);
        // Metric switch keeps hero/chart/readout consistent.
        await page.locator('[data-dsh-change="strength-metric"]').selectOption('e1rm'); await wait(260);
        hero = await txt(page, '.dsh-area-hero');
        assert.match(hero, /122\.5 kg/);
        assert.match(hero, /Estimated 1RM/i);
        assert.doesNotMatch(hero, /105 kg × 5/);
        assert.match(await txt(page, '.dsh-chart-title'), /Estimated 1RM/i);
        assert.match(await txt(page, '.dsh-readout'), /122\.5 kg/);
        await page.locator('[data-dsh-change="strength-metric"]').selectOption('volume'); await wait(260);
        assert.match(await txt(page, '.dsh-area-hero'), /525 kg/);
        assert.match(await txt(page, '.dsh-chart-title'), /Working volume/);
        // Actual metric available without a goal, with selected rep target and qualifying label.
        await page.locator('[data-dsh-change="strength-goal"]').selectOption('none'); await wait(260);
        await page.locator('[data-dsh-change="strength-metric"]').selectOption('actual_reps'); await wait(240);
        assert.equal(await page.locator('[data-dsh-change="strength-reps"]').inputValue(), '5');
        await page.locator('[data-dsh-change="strength-reps"]').selectOption('8'); await wait(260);
        assert.match(await txt(page, '[data-dsh-observed-reps]'), /8-rep observed performance/);
        assert.match(await txt(page, '.dsh-area-hero'), /No 8-rep observed set/);
        assert.match(await txt(page, '.dsh-area-hero'), /No qualifying 8-rep observed performance/);
        assert.match(await txt(page, '.dsh-support-grid'), /estimated 1rm \(separate estimate\)/i);
        assert.doesNotMatch(await txt(page, '.dsh-area-hero'), /vs .*observed (improvement|decline)/);
      } finally { assert.deepEqual(errors, []); assert.deepEqual(external, []); await context.close(); }
      // Multiple goals + 30-rep no-evidence scenario.
      const multi = strengthFixture('kg', [
        { id: 'goal-130x3', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 130, reps: 3 },
        { id: 'goal-80x30', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 80, reps: 30 },
      ]);
      const second = await openState({ state: baseNext('noplan', multi), width: 1440, height: 900 });
      try {
        await clickAnalytics(second.page); await openArea(second.page, 'strength');
        await second.page.locator('[data-dsh-action="range"][data-range="7d"]').click(); await wait(240);
        const goalValues = await second.page.locator('[data-dsh-change="strength-goal"] option').evaluateAll((opts) => opts.map((o) => o.value));
        assert.ok(goalValues.includes('goal-130x3') && goalValues.includes('goal-80x30'));
        await second.page.locator('[data-dsh-change="strength-goal"]').selectOption('goal-130x3'); await wait(260);
        assert.match(await txt(second.page, '[data-dsh-observed-reps]'), /3-rep observed performance/);
        // 105×5 qualifies at ≥3 reps; actual observed reps are shown as qualifying, not exact 3.
        assert.match(await txt(second.page, '[data-dsh-observed-reps]'), /5 reps · 3\+ qualifying/);
        await second.page.locator('[data-dsh-change="strength-goal"]').selectOption('goal-80x30'); await wait(260);
        assert.match(await txt(second.page, '.dsh-area-hero'), /No 30-rep observed set/);
        assert.match(await txt(second.page, '.dsh-area-hero'), /No qualifying 30-rep observed performance/);
        assert.match(await txt(second.page, '.dsh-support-grid'), /estimated 1rm \(separate estimate\).*122\.5 kg/i);
        assert.match(await txt(second.page, '.dsh-chart'), /No qualifying 30-rep observed working set/);
        assert.doesNotMatch(await txt(second.page, '.dsh-area-hero'), /observed improvement/i);
      } finally { await second.context.close(); }
      // lb unit state: consistent lbs labels, no hardcoded kg in visible strength output.
      const lbs = await openState({ state: baseNext('noplan', strengthFixture('lbs')), width: 1440, height: 900 });
      try {
        await clickAnalytics(lbs.page); await openArea(lbs.page, 'strength');
        await lbs.page.locator('[data-dsh-action="range"][data-range="7d"]').click(); await wait(240);
        const hero = await txt(lbs.page, '.dsh-area-hero');
        assert.match(hero, /231\.5 lbs × 5/);
        assert.match(hero, /\+27\.6 lbs vs 203\.9 lbs × 5/);
        assert.match(hero, /Goal 264\.6 lbs × 5 · 33\.1 lbs remaining/);
        assert.match(await txt(lbs.page, '.dsh-support-grid'), /270\.1 lbs/);
        const observed = await txt(lbs.page, '[data-dsh-observed-reps]');
        assert.match(observed, /231\.5 lbs × 5/);
        assert.doesNotMatch(`${hero} ${observed}`, /\bkg\b/i);
      } finally { await lbs.context.close(); }
    });

    // ── 2. R2/R3 transfer UI feedback, fail-closed, confirmation, rollback ──
    await check('R2/R3 transfer UI: malformed replacement fails closed, empty goals need confirmation, layout claims are truthful and save failure rolls back', async () => {
      const initial = baseNext('experienced');
      const { context, page, errors } = await openState({ state: initial, width: 1440, height: 900 });
      try {
        await openCustomise(page);
        const malformed = JSON.parse(exportAdditivePayload(initial, { includeLayout: true }));
        malformed.strengthGoals[0].weightKg = -1;
        await page.locator('#dshTransferPayload').fill(JSON.stringify(malformed));
        await page.locator('#dshTransferMode').selectOption('restore');
        await page.locator('#dshTransferLayout').check();
        await page.locator('[data-dsh-action="transfer-import"]').click();
        await wait(320);
        await page.waitForSelector('#dshDialog[open]');
        assert.match(await txt(page, '#dshTransferStatus'), /malformed or incomplete.*Nothing changed/i);
        let state = await stored(page);
        assert.equal(state.strengthGoals.length, 3);
        assert.equal(state.strengthGoals[0].weightKg, 120);
        assert.equal(state.settings.ui.dashboard.experience, 'next');
        // Null goal field is malformed, never an empty list; rejected before mutation.
        const nullList = JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, strengthGoals: null, legacyPrGoals: {} });
        await page.locator('#dshTransferPayload').fill(nullList);
        await page.locator('#dshTransferMode').selectOption('restore');
        await page.locator('[data-dsh-action="transfer-import"]').click();
        await wait(300);
        assert.match(await txt(page, '#dshTransferStatus'), /malformed or incomplete.*Nothing changed/i);
        assert.deepEqual((await stored(page)).strengthGoals.map((g) => g.id), initial.strengthGoals.map((g) => g.id));
        // Empty valid goal list -> explicit confirmation, no change until confirmed.
        const empty = JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, strengthGoals: [], legacyPrGoals: {} });
        await page.locator('#dshTransferPayload').fill(empty);
        await page.locator('#dshTransferMode').selectOption('restore');
        await page.locator('[data-dsh-action="transfer-import"]').click();
        await wait(300);
        assert.match(await txt(page, '#dshTransferStatus'), /empty goal list.*Confirm explicitly/i);
        assert.deepEqual((await stored(page)).strengthGoals.map((g) => g.id).slice(0, 1), ['goal-bench-actual-120x5']);
        const confirm = page.locator('[data-dsh-action="transfer-confirm-clear"]');
        assert.equal(await confirm.count(), 1);
        await confirm.click(); await wait(350);
        state = await stored(page);
        assert.deepEqual(state.strengthGoals, []);
        assert.equal(state.settings.ui.dashboard.experience, 'next', 'layout preserved while goals cleared');
        // restore goals for next checks
        await page.locator('#dshTransferPayload').fill(exportAdditivePayload(initial, { includeLayout: false }));
        await page.locator('#dshTransferMode').selectOption('restore');
        await page.locator('[data-dsh-action="transfer-import"]').click(); await wait(320);
        assert.deepEqual((await stored(page)).strengthGoals.map((g) => g.id), initial.strengthGoals.map((g) => g.id));
      } finally { assert.deepEqual(errors, []); await context.close(); }
      // Goals-only payload with layout opt-in ticked: never claims layout applied.
      const remote = baseNext('experienced');
      remote.strengthGoals = [{ id: 'goal-remote', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 130, reps: 5 }];
      const layoutRemote = baseNext('experienced');
      layoutRemote.settings.ui.dashboard.presentation = { nav: 'four', todayStyle: 'overview', artwork: false };
      const ctx2 = await openState({ state: layoutRemote, width: 1440, height: 900 });
      try {
        await openCustomise(ctx2.page);
        await ctx2.page.locator('#dshTransferPayload').fill(exportAdditivePayload(remote, { includeLayout: false }));
        await ctx2.page.locator('#dshTransferMode').selectOption('restore');
        await ctx2.page.locator('#dshTransferLayout').check();
        await ctx2.page.locator('[data-dsh-action="transfer-import"]').click(); await wait(320);
        const status = await txt(ctx2.page, '#dshTransferStatus');
        assert.match(status, /1 goal replaced/i);
        assert.match(status, /did not include a layout|layout was preserved/i);
        assert.doesNotMatch(status, /layout applied/i);
        const saved = await stored(ctx2.page);
        assert.equal(saved.settings.ui.dashboard.presentation.nav, 'four', 'local layout preserved');
        assert.deepEqual(saved.strengthGoals.map((g) => g.id), ['goal-remote']);
        // Malformed layout with opt-in rejects and preserves layout.
        const badLayout = JSON.parse(exportAdditivePayload(remote, { includeLayout: true }));
        badLayout.dashboardPreferences.presentation.nav = 'six';
        await ctx2.page.locator('#dshTransferPayload').fill(JSON.stringify(badLayout));
        await ctx2.page.locator('[data-dsh-action="transfer-import"]').click(); await wait(300);
        assert.match(await txt(ctx2.page, '#dshTransferStatus'), /malformed or incomplete.*Nothing changed|layout.*preserved/i);
        const afterBad = await stored(ctx2.page);
        assert.equal(afterBad.settings.ui.dashboard.presentation.nav, 'four');
        // Save failure rolls back live state and persisted bytes.
        await ctx2.page.evaluate(() => { window.__origSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function setItem() { throw new Error('QuotaExceededError'); }; });
        const nextGoals = baseNext('experienced');
        nextGoals.strengthGoals = [{ id: 'goal-save-fail', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 140, reps: 5 }];
        await ctx2.page.locator('#dshTransferPayload').fill(exportAdditivePayload(nextGoals, { includeLayout: false }));
        await ctx2.page.locator('#dshTransferMode').selectOption('restore');
        await ctx2.page.locator('[data-dsh-action="transfer-import"]').click(); await wait(500);
        assert.match(await txt(ctx2.page, '#dshTransferStatus'), /Could not save.*previous.*restored/i);
        let afterFail = await stored(ctx2.page);
        assert.deepEqual(afterFail.strengthGoals.map((g) => g.id), ['goal-remote'], 'failed save keeps committed state');
        await ctx2.page.evaluate(() => { Storage.prototype.setItem = window.__origSetItem; delete window.__origSetItem; });
        await ctx2.page.reload({ waitUntil: 'networkidle' }); await wait(350);
        afterFail = await stored(ctx2.page);
        assert.deepEqual(afterFail.strengthGoals.map((g) => g.id), ['goal-remote']);
      } finally { await ctx2.context.close(); }
    });

    // ── 2b. R10 general JSON import/restore strength-goal boundary matrix ────
    await check('R10 general backup restore: null/malformed goals fail closed with reasons, missing field preserves local, empty list needs confirm, quota rollback and reload preserve data', async () => {
      const initial = baseNext('experienced', (s) => {
        s.strengthGoals = [
          { id: 'goal-bench-120x5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 },
          { id: 'goal-squat-150x3', exercise: 'Barbell Back Squat', type: 'actual', weightKg: 150, reps: 3 },
        ];
        s.prGoals = { ...(s.prGoals || {}), 'Legacy Odd': 'preserve-me', 'Barbell Bench Press': 140 };
        s.settings.map = { mode: 'interactive', tileConsent: true, overlay: 'standard', tileTemplate: '' };
      });
      const backup = (mutate) => { const copy = clone(initial); mutate(copy); return copy; };
      const { context, page, errors, external } = await openState({ state: initial, width: 1440, height: 900 });
      const openBackupPage = async () => {
        if (!(await page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active')).catch(() => false))) {
          await page.locator('.bottom-nav [data-action="open-settings"]').first().click();
          await page.waitForSelector('#settingsOverlay.active');
          await wait(200);
        }
        await page.evaluate(() => {
          const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]'); };
          const back = [...document.querySelectorAll('#settingsOverlay [data-action="back-to-settings"]')].find(visible);
          if (back) back.click();
        });
        await wait(220);
        const category = page.locator('#settingsOverlay [data-action="open-settings-category"][data-context="data-storage"]');
        if (await category.count()) { await category.first().click(); await wait(240); }
        await page.locator('#settingsOverlay [data-action="open-settings-page"][data-context="data.backup"]').first().click();
        await page.waitForSelector('#settingsPageHost .s-page');
        await wait(240);
      };
      const uploadBackup = async (object, name) => {
        await page.setInputFiles('#settingsImportFile', {
          name: name || 'r10-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(object)),
        });
        await page.waitForSelector('#importSheet.active', { timeout: 10000 });
      };
      const chooseReplace = async () => {
        await page.locator('[data-imp-mode="replace"]').click();
        await page.locator('#importConfirmInput').fill('REPLACE');
        await page.locator('#importSheetPrimary').click();
      };
      const loggedSets = (weeks) => Object.fromEntries(Object.entries(weeks && typeof weeks === 'object' ? weeks : {}).map(([weekKey, week]) => [
        weekKey,
        Object.fromEntries(Object.entries(week?.lifts && typeof week.lifts === 'object' ? week.lifts : {}).map(([day, lifts]) => [
          day,
          Object.fromEntries(Object.entries(lifts && typeof lifts === 'object' ? lifts : {}).map(([lift, sets]) => [
            lift,
            Array.isArray(sets) ? sets.filter((set) => set && (set.c === true || String(set.w ?? '').trim() || String(set.r ?? '').trim())) : [],
          ]).filter(([, sets]) => sets.length)),
        ]).filter(([, lifts]) => Object.keys(lifts).length)),
      ]).filter(([, lifts]) => Object.keys(lifts).length));
      const programSummary = (programs) => (Array.isArray(programs) ? programs.map((program) => ({
        id: program?.id, name: program?.name, totalWeeks: program?.totalWeeks, days: Object.keys(program?.days || {}),
      })) : programs);
      const assertRichPreserved = (after, before, expectedGoals, { exactWeeks = true } = {}) => {
        assert.deepEqual(after.strengthGoals, expectedGoals, 'strength goals preserved');
        assert.deepEqual(after.prGoals, before.prGoals, 'legacy prGoals preserved');
        if (exactWeeks) assert.deepEqual(after.weeks, before.weeks, 'training history/draft preserved');
        else assert.deepEqual(loggedSets(after.weeks), loggedSets(before.weeks), 'logged training history preserved');
        if (exactWeeks) assert.deepEqual(after.customPrograms, before.customPrograms, 'programmes preserved');
        else assert.deepEqual(programSummary(after.customPrograms), programSummary(before.customPrograms), 'programmes preserved');
        assert.deepEqual(after.activityRecordings, before.activityRecordings, 'recordings preserved');
        assert.equal(after.settings.name, before.settings.name, 'unrelated settings preserved');
        assert.equal(after.settings.map.tileConsent, true, 'map consent preserved');
      };
      try {
        await openBackupPage();
        const before = await stored(page);
        assert.equal(before.strengthGoals.length, 2);
        // Null top-level goal field -> reject with accurate reason; nothing mutated.
        await uploadBackup(backup((copy) => { copy.strengthGoals = null; }), 'null-goals.json');
        await chooseReplace();
        await page.waitForFunction(() => /malformed strength-goal data.*goals-null/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 10000 });
        await wait(300);
        assert.equal(await page.locator('#importSheet.active').count(), 0, 'rejected replace closes the sheet');
        assertRichPreserved(await stored(page), before, before.strengthGoals);

        // Wrong type / malformed object -> reject with goals-not-array, nothing mutated.
        await uploadBackup(backup((copy) => { copy.strengthGoals = { bad: true }; }), 'wrong-type-goals.json');
        await chooseReplace();
        await page.waitForFunction(() => /malformed strength-goal data.*goals-not-array/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 10000 });
        await wait(250);
        assertRichPreserved(await stored(page), before, before.strengthGoals);

        // Mixed valid + invalid array -> replace rejects whole file and reports invalid-weight.
        await uploadBackup(backup((copy) => {
          copy.strengthGoals = [...copy.strengthGoals, { id: 'bad-weight', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -1, reps: 5 }];
        }), 'mixed-goals.json');
        await chooseReplace();
        await page.waitForFunction(() => /malformed strength-goal data.*invalid-weight/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 10000 });
        await wait(250);
        assertRichPreserved(await stored(page), before, before.strengthGoals);

        // R16 malformed primitive types must fail closed with accurate reasons
        // (booleans/arrays are never coerced by Number()/String()) and preserve
        // the complete local state, including for mixed valid+malformed files.
        const r16Cases = [
          ['r16-bool-goals.json', { id: 'bad-bool', exercise: 'Barbell Bench Press', type: 'actual', weightKg: true, reps: true }, /malformed strength-goal data.*invalid-weight/i],
          ['r16-array-goals.json', { id: 'bad-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: [120], reps: [5] }, /malformed strength-goal data.*invalid-weight/i],
          ['r16-reps-goals.json', { id: 'bad-reps', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: true }, /malformed strength-goal data.*invalid-reps/i],
          ['r16-label-goals.json', { id: 'bad-label', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5, label: true }, /malformed strength-goal data.*invalid-label/i],
          ['r16-mixed-goals.json', null, /malformed strength-goal data.*invalid-weight/i],
        ];
        for (const [fileName, row, toastPattern] of r16Cases) {
          await uploadBackup(backup((copy) => {
            copy.strengthGoals = row
              ? [...copy.strengthGoals, row]
              : [
                  { id: 'r16-valid-new', exercise: 'Barbell Bench Press', type: 'actual', weightKg: '130', reps: '5' },
                  { id: 'r16-bad-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: [130], reps: [5] },
                ];
          }), fileName);
          await page.evaluate(() => { const t = document.getElementById('sysToast'); if (t) t.textContent = ''; });
          await chooseReplace();
          await page.waitForFunction((pattern) => new RegExp(pattern, 'i').test(document.getElementById('sysToast')?.innerText || ''), toastPattern.source, { timeout: 10000 });
          await wait(250);
          assert.equal(await page.locator('#importSheet.active').count(), 0, `${fileName}: rejected replace closes the sheet`);
          assertRichPreserved(await stored(page), before, before.strengthGoals);
          assert.equal((await stored(page)).settings.ui.dashboard.experience, 'next', `${fileName}: device-local layout preserved`);
        }

        // Older v24 backup with no strengthGoals field preserves local goals; reload keeps them.
        await page.waitForSelector('#settingsPageHost');
        await uploadBackup(backup((copy) => { delete copy.strengthGoals; }), 'older-missing-goals.json');
        await chooseReplace();
        await page.waitForSelector('#importResultSummary', { timeout: 20000 });
        assertRichPreserved(await stored(page), before, before.strengthGoals, { exactWeeks: false });
        await Promise.all([
          page.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).catch(() => null),
          page.locator('#importReloadBtn').click().catch(() => null),
        ]);
        await page.waitForTimeout(500);
        await page.goto(BASE, { waitUntil: 'networkidle' });
        await page.waitForSelector('.dsh-home', { timeout: 15000 });
        const baseline = await stored(page);
        assertRichPreserved(baseline, before, before.strengthGoals, { exactWeeks: false });

        // Explicit [] requires dedicated confirmation; cancel leaves state untouched.
        await openBackupPage();
        await uploadBackup(backup((copy) => { copy.strengthGoals = []; }), 'empty-goals.json');
        await chooseReplace();
        await page.waitForSelector('.cmodal-overlay [data-cm="cancel"]', { timeout: 10000 });
        assert.match(await txt(page, '.cmodal-overlay'), /Clear strength goals/i);
        await page.locator('.cmodal-overlay [data-cm="cancel"]').click();
        await wait(350);
        assert.match(await txt(page, '#sysToast'), /cancelled|left unchanged/i);
        assertRichPreserved(await stored(page), baseline, baseline.strengthGoals);

        // Confirming [] explicitly clears goals while preserving unrelated state; reload keeps the explicit empty list.
        await uploadBackup(backup((copy) => { copy.strengthGoals = []; }), 'empty-goals.json');
        await chooseReplace();
        await page.waitForSelector('.cmodal-overlay [data-cm="ok"]', { timeout: 10000 });
        await page.locator('.cmodal-overlay [data-cm="ok"]').click();
        await page.waitForSelector('#importResultSummary', { timeout: 20000 });
        const afterClear = await stored(page);
        assertRichPreserved(afterClear, baseline, []);
        assert.equal(afterClear.settings.ui.dashboard.experience, 'next', 'device-local layout preserved');
        await Promise.all([
          page.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).catch(() => null),
          page.locator('#importReloadBtn').click().catch(() => null),
        ]);
        await page.waitForTimeout(500);
        await page.goto(BASE, { waitUntil: 'networkidle' });
        await page.waitForSelector('.dsh-home', { timeout: 15000 });
        assert.deepEqual((await stored(page)).strengthGoals, [], 'explicit clear survives reload');
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }

      // General JSON replace under a storage quota failure leaves memory + persisted state unchanged.
      const quotaCtx = await openState({ state: initial, width: 1440, height: 900 });
      try {
        const q = quotaCtx.page;
        await q.locator('.bottom-nav [data-action="open-settings"]').first().click();
        await q.waitForSelector('#settingsOverlay.active');
        await wait(200);
        await q.evaluate(() => {
          const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]'); };
          const back = [...document.querySelectorAll('#settingsOverlay [data-action="back-to-settings"]')].find(visible);
          if (back) back.click();
        });
        await wait(220);
        const qCategory = q.locator('#settingsOverlay [data-action="open-settings-category"][data-context="data-storage"]');
        if (await qCategory.count()) { await qCategory.first().click(); await wait(240); }
        await q.locator('#settingsOverlay [data-action="open-settings-page"][data-context="data.backup"]').first().click();
        await q.waitForSelector('#settingsPageHost .s-page');
        await wait(240);
        const qBefore = await stored(q);
        await q.evaluate(() => { window.__origSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function setItem() { throw new Error('QuotaExceededError'); }; });
        const validReplacement = backup((copy) => {
          copy.strengthGoals = [{ id: 'goal-quota-new', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 140, reps: 5 }];
        });
        await q.setInputFiles('#settingsImportFile', {
          name: 'quota-replace.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(validReplacement)),
        });
        await q.waitForSelector('#importSheet.active', { timeout: 10000 });
        await q.locator('[data-imp-mode="replace"]').click();
        await q.locator('#importConfirmInput').fill('REPLACE');
        await q.locator('#importSheetPrimary').click();
        await q.waitForFunction(() => /Import failed while saving|unchanged/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 10000 });
        await wait(350);
        await q.evaluate(() => { Storage.prototype.setItem = window.__origSetItem; delete window.__origSetItem; });
        const qAfter = await stored(q);
        assert.deepEqual(qAfter.strengthGoals, qBefore.strengthGoals, 'quota failure keeps existing goals');
        assert.deepEqual(qAfter.prGoals, qBefore.prGoals);
        assert.deepEqual(qAfter.weeks, qBefore.weeks);
        await q.reload({ waitUntil: 'networkidle' });
        await q.goto(BASE, { waitUntil: 'networkidle' });
        await q.waitForSelector('.dsh-home', { timeout: 15000 });
        assert.deepEqual((await stored(q)).strengthGoals, qBefore.strengthGoals, 'quota-rejected replace leaves persisted bytes unchanged');
        assert.deepEqual(quotaCtx.errors, []);
      } finally { await quotaCtx.context.close(); }
    });

    // ── 3. R7 introduction, defaults, explicit preference, dismissal, demo ──
    await check('R7 introduction and defaults: existing profile prompts once, Keep/Try/Classic switch persist, explicit preference skips intro, active workout defers, fresh installs default New, demo showcases New', async () => {
      // Existing profile without dashboard preference gets the intro; Keep Classic persists.
      const existing = baseNext('experienced', null, { experience: null });
      const intro = await openState({ state: existing, width: 1440, height: 900 });
      try {
        await intro.page.waitForSelector('#dshDialog[open]', { timeout: 6000 });
        assert.match(await txt(intro.page, '#dshDialog'), /New Athlete Dashboard/);
        assert.equal(await intro.page.locator('.dsh-home').count(), 0);
        await intro.page.locator('[data-dsh-action="intro-keep"]').click(); await wait(450);
        assert.equal(await intro.page.locator('.dsh-home').count(), 0, 'Classic kept');
        assert.equal(await intro.page.locator('#homeGreeting').isVisible(), true);
        assert.equal((await stored(intro.page)).settings.ui.dashboard.experience, 'classic');
        await intro.page.reload({ waitUntil: 'networkidle' }); await wait(600);
        assert.equal(await intro.page.locator('#dshDialog[open]').count(), 0, 'intro not repeated after keep');
        // Settings Appearance switches immediately and persists through reload; intro never returns.
        await intro.page.locator('.bottom-nav [data-action="open-settings"]').first().click();
        await intro.page.waitForSelector('#settingsOverlay.active');
        await intro.page.locator('[data-action="open-settings-category"][data-context="personalisation"]').click(); await wait(220);
        await intro.page.locator('[data-action="open-settings-page"], [data-action="open-settings-result"]').filter({ hasText: 'Appearance & Personalisation' }).first().click(); await wait(260);
        await intro.page.locator('[data-s3-dashboard="next"]').click(); await wait(350);
        for (let i = 0; i < 6; i += 1) {
          const active = await intro.page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active')).catch(() => false);
          if (!active) break;
          const closed = await intro.page.evaluate(() => {
            const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]'); };
            const close = [...document.querySelectorAll('#settingsOverlay [data-action="close-settings"]')].find(visible);
            if (close) { close.click(); return 'close'; }
            const back = [...document.querySelectorAll('#settingsOverlay [data-action="back-to-settings"]')].find(visible);
            if (back) { back.click(); return 'back'; }
            return '';
          });
          if (closed === 'close') break;
          await wait(240);
        }
        await wait(450);
        await intro.page.waitForSelector('.dsh-home');
        assert.equal((await stored(intro.page)).settings.ui.dashboard.experience, 'next');
        assert.equal(await intro.page.locator('.nav-item:visible').count() >= 5, true);
        await intro.page.reload({ waitUntil: 'networkidle' }); await wait(600);
        assert.equal(await intro.page.locator('.dsh-home').count(), 1);
        assert.equal(await intro.page.locator('#dshDialog[open]').count(), 0);
      } finally { await intro.context.close(); }
      // Try New is immediate/reversible; dismissal via Escape is remembered; explicit classic has no intro.
      const tryNew = await openState({ state: baseNext('experienced', null, { experience: null }), width: 390, height: 844 });
      try {
        await tryNew.page.waitForSelector('#dshDialog[open]', { timeout: 6000 });
        assert.equal(await overflow(tryNew.page), 0);
        await tryNew.page.locator('[data-dsh-action="intro-accept"]').click(); await wait(500);
        await tryNew.page.waitForSelector('.dsh-home');
        assert.equal((await stored(tryNew.page)).settings.ui.dashboard.experience, 'next');
        assert.equal((await stored(tryNew.page)).settings.ui.dashboard.introduction, 'accepted');
        await openCustomise(tryNew.page);
        await tryNew.page.locator('#dshDialog [data-dsh-action="experience"][data-value="classic"]').click(); await wait(500);
        assert.equal(await tryNew.page.locator('.dsh-home').count(), 0);
        assert.equal((await stored(tryNew.page)).settings.ui.dashboard.experience, 'classic');
      } finally { await tryNew.context.close(); }
      const dismiss = await openState({ state: baseNext('experienced', null, { experience: null }), width: 390, height: 844 });
      try {
        await dismiss.page.waitForSelector('#dshDialog[open]', { timeout: 6000 });
        await dismiss.page.keyboard.press('Escape'); await wait(420);
        assert.equal((await stored(dismiss.page)).settings.ui.dashboard.introduction, 'dismissed');
        await dismiss.page.reload({ waitUntil: 'networkidle' }); await wait(650);
        assert.equal(await dismiss.page.locator('#dshDialog[open]').count(), 0);
        assert.equal(await dismiss.page.locator('.dsh-home').count(), 0);
      } finally { await dismiss.context.close(); }
      const explicit = await openState({ state: baseNext('experienced', null, { experience: 'classic' }), width: 390, height: 844 });
      try {
        await explicit.page.waitForTimeout(700);
        assert.equal(await explicit.page.locator('#dshDialog[open]').count(), 0);
        assert.equal(await explicit.page.locator('#homeGreeting').isVisible(), true);
      } finally { await explicit.context.close(); }
      // Active workout existing profile defers the intro.
      const active = await openState({ state: baseNext('active', null, { experience: null }), width: 390, height: 844 });
      try {
        await active.page.waitForTimeout(900);
        assert.equal(await active.page.locator('#dshDialog[open]').count(), 0);
        assert.equal((await stored(active.page)).settings.ui.dashboard, undefined);
        assert.equal(await active.page.locator('#homeGreeting').isVisible(), true);
      } finally { await active.context.close(); }
      // Fresh install onboarding -> defaults to New dashboard, no intro.
      const fresh = await openState({ fresh: true, width: 390, height: 844 });
      try {
        await fresh.page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 });
        await fresh.page.locator('[data-action="ob-start-new"]').click();
        await fresh.page.fill('#obName', 'New Athlete');
        await fresh.page.locator('[data-action="ob-sex"][data-sex="male"]').click();
        await fresh.page.locator('#ob-step-1 [data-action="ob-next"]').click();
        await fresh.page.waitForSelector('#ob-step-2.ob-step-active');
        await fresh.page.locator('[data-action="ob-interest"][data-interest="strength"]').click();
        await fresh.page.locator('#ob-step-2 [data-action="ob-next"]').click();
        await fresh.page.waitForSelector('#ob-step-3.ob-step-active');
        await fresh.page.locator('[data-action="ob-level"][data-level="advanced"]').click();
        await fresh.page.locator('[data-action="ob-frequency"][data-freq="high"]').click();
        await fresh.page.locator('[data-action="ob-session"][data-minutes="60"]').click();
        await fresh.page.locator('[data-action="ob-equipment"][data-tier="home"]').click();
        await fresh.page.locator('[data-action="ob-body-goal"][data-body-goal="bulk"]').click();
        await fresh.page.locator('[data-action="ob-recovery"][data-recovery="fresh"]').click();
        await fresh.page.locator('#ob-step-3 [data-action="ob-next"]').click();
        await fresh.page.waitForSelector('#ob-step-4.ob-step-active');
        await fresh.page.locator('#obProgramList .ob-prog-card').first().click();
        await fresh.page.waitForSelector('#ob-step-5.ob-step-active', { timeout: 10000 });
        await fresh.page.locator('#ob-step-5 [data-action="ob-finish"]').click();
        await fresh.page.waitForFunction(() => !document.getElementById('onboardingOverlay')?.classList.contains('active'), null, { timeout: 10000 });
        await fresh.page.waitForSelector('.dsh-home', { timeout: 8000 });
        const saved = await stored(fresh.page);
        assert.equal(saved.settings.ui.dashboard.experience, 'next');
        assert.equal(saved.settings.onboardingComplete, true);
        assert.equal(await fresh.page.locator('#dshDialog[open]').count(), 0);
        await fresh.page.reload({ waitUntil: 'networkidle' }); await wait(500);
        assert.equal(await fresh.page.locator('.dsh-home').count(), 1);
        assert.equal(await fresh.page.locator('.nav-item:visible').count() >= 5, true);
      } finally { await fresh.context.close(); }
      // Demo showcases New dashboard.
      const demo = await openState({ demo: true, width: 390, height: 844 });
      try {
        await demo.page.waitForSelector('.dsh-home', { timeout: 20000 });
        assert.equal(await demo.page.locator('.nav-item:visible').count() >= 5, true);
        assert.match(await txt(demo.page, '.dsh-home'), /Training Brief|Good morning/);
      } finally { await demo.context.close(); }
    });

    // ── 4. R4 chart readability + responsive matrix ─────────────────────────
    await check('R4 chart readability: every Analytics area has readable rendered labels, no overlaps/clipped points, phone first view and 44px targets', async () => {
      const state = baseNext('experienced');
      for (const [width, height] of [[390, 844], [412, 915], [448, 998], [768, 1024], [1440, 900]]) {
        const { context, page } = await openState({ state, width, height });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics'); await wait(250);
          for (const area of ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency']) {
            await openArea(page, area);
            const result = await page.evaluate(() => {
              const svg = document.querySelector('.dsh-chart-svg');
              if (!svg) return { missing: true, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
              const vb = svg.getAttribute('viewBox').split(' ').map(Number);
              const sr = svg.getBoundingClientRect();
              const scaleY = sr.height / vb[3];
              const texts = [...svg.querySelectorAll('text')].map((t) => {
                const r = t.getBoundingClientRect(); const cs = getComputedStyle(t);
                return { text: t.textContent, x: r.x, y: r.y, right: r.right, bottom: r.bottom, h: r.height, renderedFont: parseFloat(cs.fontSize) * scaleY, inside: r.left >= sr.left - 1.5 && r.right <= sr.right + 1.5 && r.top >= sr.top - 1.5 && r.bottom <= sr.bottom + 1.5 };
              });
              const overlaps = [];
              for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
                const a = texts[i], b = texts[j];
                if (a.right > b.x + 1 && b.right > a.x + 1 && a.bottom > b.y + 1 && b.bottom > a.y + 1) overlaps.push(`${a.text}/${b.text}`);
              }
              const dotsInside = [...svg.querySelectorAll('circle')].every((c) => {
                const r = c.getBoundingClientRect();
                return r.left >= sr.left - 2 && r.right <= sr.right + 2 && r.top >= sr.top - 2 && r.bottom <= sr.bottom + 2;
              });
              const shortTargets = [...document.querySelectorAll('.dsh button:not([disabled]):not([hidden]), .dsh select, .dsh summary')].filter((el) => {
                const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false;
                if (el.closest('details:not([open]) > summary ~ *')) return false;
                return r.height < 43.5;
              }).map((el) => `${el.tagName}.${el.className}:${el.getBoundingClientRect().height.toFixed(1)}`);
              return {
                minFont: Math.min(...texts.map((t) => t.renderedFont)), outside: texts.filter((t) => !t.inside).map((t) => t.text), overlaps, dotsInside,
                overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                svgBottom: sr.bottom, chartTop: sr.top, navTop: document.querySelector('.bottom-nav')?.getBoundingClientRect().top ?? innerHeight, shortTargets,
              };
            });
            assert.equal(result.missing, undefined, `${width}/${area}: chart missing`);
            assert.ok(result.minFont >= 10.8, `${width}/${area}: rendered label font ${result.minFont}`);
            assert.deepEqual(result.outside, [], `${width}/${area}: chart text outside SVG`);
            assert.deepEqual(result.overlaps, [], `${width}/${area}: chart text overlap`);
            assert.equal(result.dotsInside, true, `${width}/${area}: marker clipped`);
            assert.equal(result.overflow, 0, `${width}/${area}: horizontal overflow`);
            if (width <= 448) {
              assert.ok(result.svgBottom <= result.navTop + 2, `${width}/${area}: chart extends below fixed nav (${result.svgBottom} > ${result.navTop})`);
            }
            assert.deepEqual(result.shortTargets, [], `${width}/${area}: interactive target under 44px`);
          }
        } finally { await context.close(); }
      }
    });

    await check('R4 responsive/accessibility: widths 320–1440, themes, accents, 200% text, reduced motion, long names, large values and long history stay usable', async () => {
      // Today across widths/themes/accents, long names and large values.
      for (const [width, height] of [[320, 720], [360, 800], [390, 844], [412, 915], [448, 998], [768, 1024], [1024, 768], [1440, 900]]) {
        const { context, page } = await openState({ state: baseNext('experienced'), width, height });
        try {
          await page.waitForSelector('.dsh-home');
          assert.equal(await overflow(page), 0, `${width}: Today horizontal overflow`);
          const metrics = await page.evaluate(() => {
            const r = (s) => document.querySelector(s)?.getBoundingClientRect();
            const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect();
            const heroCopy = document.querySelector('.dsh-hero__copy');
            const clip = [...document.querySelectorAll('.dsh-hero__copy h2, .dsh-brief h2, .dsh-brief > p, .dsh-hero p')].filter((el) => el.scrollWidth > el.clientWidth + 1).length;
            const short = [...document.querySelectorAll('.dsh button:not([disabled]):not([hidden]), .dsh select')].filter((el) => {
              const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && !el.closest('[hidden]') && b.height < 43.5;
            }).map((el) => `${el.className}:${el.getBoundingClientRect().height.toFixed(1)}`);
            return { hero: r('.dsh-hero'), cta: r('.dsh-hero .dsh-cta'), nav, clip, short, heroCopyScroll: heroCopy ? heroCopy.scrollWidth <= heroCopy.clientWidth + 1 : true, innerWidth, innerHeight };
          });
          assert.ok(metrics.hero && metrics.cta, `${width}: hero/CTA present`);
          assert.ok(metrics.hero.height < (width <= 448 ? 280 : 320), `${width}: hero not excessively tall (${metrics.hero.height})`);
          if (metrics.nav.width > metrics.nav.height) assert.ok(metrics.cta.bottom <= metrics.nav.top + 4, `${width}: primary CTA above fixed nav`);
          else { assert.ok(metrics.cta.top >= 0 && metrics.cta.bottom <= metrics.innerHeight + 1, `${width}: primary CTA inside viewport`); assert.ok(metrics.cta.left >= metrics.nav.right - 1, `${width}: primary CTA clear of side nav`); }
          assert.equal(metrics.clip, 0, `${width}: text clipped horizontally`);
          assert.equal(metrics.heroCopyScroll, true, `${width}: hero copy overflows`);
          assert.deepEqual(metrics.short, [], `${width}: Today interactive target under 44px`);
        } finally { await context.close(); }
      }
      for (const mode of ['dark', 'light', 'black']) {
        const { context, page } = await openState({ state: baseNext('experienced', null, { mode }), width: 390, height: 844, colorScheme: mode === 'light' ? 'light' : 'dark' });
        try {
          assert.equal(await overflow(page), 0, `${mode}: overflow`);
          const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
          assert.ok(bg, `${mode}: background token present`);
          await page.locator('.bottom-nav [data-target="analytics"]').click(); await page.waitForSelector('.dsh-analytics'); await wait(220);
          await openArea(page, 'strength');
          assert.equal(await overflow(page), 0, `${mode}: analytics overflow`);
          assert.ok(await page.locator('.dsh-chart-svg').count() === 1);
        } finally { await context.close(); }
      }
      for (const accent of STUDIO3_ACCENTS) {
        const { context, page } = await openState({ state: baseNext('experienced', null, { accent: accent.id }), width: 390, height: 844, colorScheme: 'dark' });
        try {
          const color = await page.evaluate(() => getComputedStyle(document.querySelector('.dsh-hero .dsh-cta')).backgroundColor);
          assert.ok(color && color !== 'rgba(0, 0, 0, 0)', `${accent.id}: CTA resolves`);
          assert.equal(await overflow(page), 0, `${accent.id}: overflow`);
        } finally { await context.close(); }
      }
      for (const [label, mutate] of [['long names', longNamesMutator], ['large values', largeValuesMutator]]) {
        const { context, page } = await openState({ state: baseNext('experienced', mutate), width: 320, height: 720 });
        try {
          assert.equal(await overflow(page), 0, `${label}: Today overflow`);
          await page.locator('.bottom-nav [data-target="analytics"]').click(); await page.waitForSelector('.dsh-analytics'); await wait(220);
          await openArea(page, 'strength');
          assert.equal(await overflow(page), 0, `${label}: Analytics overflow`);
        } finally { await context.close(); }
      }
      // 200% text reflow + reduced motion.
      const zoom = await openState({ state: baseNext('experienced'), width: 390, height: 844, reducedMotion: 'reduce' });
      try {
        await zoom.page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        await wait(250);
        assert.equal(await overflow(zoom.page), 0, '200% Today overflow');
        await zoom.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await wait(120);
        const state = await zoom.page.evaluate(() => ({ scrollable: document.documentElement.scrollHeight > innerHeight, transition: getComputedStyle(document.querySelector('.dsh-day')).transitionDuration, anim: getComputedStyle(document.querySelector('.dsh-day')).animationName }));
        assert.equal(state.scrollable, true);
        assert.ok(['0s', '1e-05s', '0.00001s'].includes(state.transition) || parseFloat(state.transition) < 0.02, `reduced motion transition ${state.transition}`);
        assert.equal(state.anim, 'none');
        await zoom.page.locator('.bottom-nav [data-target="analytics"]').click(); await zoom.page.waitForSelector('.dsh-analytics'); await wait(250);
        await openArea(zoom.page, 'strength');
        assert.equal(await overflow(zoom.page), 0, '200% Analytics overflow');
        const small = await zoom.page.evaluate(() => [...document.querySelectorAll('.dsh button:not([disabled]):not([hidden]), .dsh select')].filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && !el.closest('[hidden]') && b.height < 43.5; }).length);
        assert.equal(small, 0, '200% interactive targets under 44px');
      } finally { await zoom.context.close(); }
      // Long history chart with dynamic labels.
      const longState = baseNext('noplan', null);
      const long = buildLongHistoryState(1095);
      long.schemaVersion = 24;
      long.settings = { ...long.settings, onboardingComplete: true, sex: 'male', name: 'Long History Athlete', ui: { ...(long.settings.ui || {}), dashboard: { experience: 'next' } } };
      const longCtx = await openState({ state: long, width: 390, height: 844 });
      try {
        await clickAnalytics(longCtx.page);
        await longCtx.page.locator('[data-dsh-action="range"][data-range="1y"]').click(); await wait(380);
        const info = await longCtx.page.evaluate(() => {
          const svg = document.querySelector('.dsh-chart-svg'); const texts = [...svg.querySelectorAll('text')].map((t) => { const r = t.getBoundingClientRect(); return { t: r, text: t.textContent }; });
          const overl = [];
          for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) if (texts[i].t.right > texts[j].t.x + 1 && texts[j].t.right > texts[i].t.x + 1 && texts[i].t.bottom > texts[j].t.y + 1 && texts[j].t.bottom > texts[i].t.y + 1) overl.push(`${texts[i].text}/${texts[j].text}`);
          return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, labels: texts.filter((x) => x.t.y > svg.getBoundingClientRect().top + svg.getBoundingClientRect().height * 0.65).length, overlaps: overl };
        });
        assert.equal(info.overflow, 0);
        assert.deepEqual(info.overlaps, []);
      } finally { await longCtx.context.close(); }
    });

    // ── 7. R12 targeted visual polish regressions ───────────────────────────
    await check('R12 visual polish: 3×3 mobile Analytics categories with accessible current state, tablet/desktop layouts, chart-first, grouped Strength controls and informative multi-session weekly strip', async () => {
      // Mobile 3×3, tablet 3×3, desktop 9-column category layouts.
      for (const [width, height, cols, rows] of [[390, 844, 3, 3], [768, 1024, 3, 3], [1440, 900, 9, 1]]) {
        const { context, page } = await openState({ state: baseNext('experienced'), width, height });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics'); await wait(240);
          const plot = await page.evaluate(() => {
            const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect();
            const stage = document.querySelector('.dsh-chart-stage')?.getBoundingClientRect();
            const support = document.querySelector('.dsh-support-grid')?.getBoundingClientRect();
            return { navTop: nav?.top || 0, stageBottom: stage?.bottom || 0, stageTop: stage?.top || 0, supportTop: support?.top || 0 };
          });
          await revealAreas(page);
          const tabs = await page.evaluate(() => {
            const buttons = [...document.querySelectorAll('.dsh-area-tabs .dsh-area-tab')];
            const rects = buttons.map((button) => { const r = button.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: r.width, h: r.height, label: button.getAttribute('aria-label') || '', current: button.getAttribute('aria-current'), text: button.textContent.trim(), sw: button.scrollWidth, cw: button.clientWidth }; });
            const xs = [...new Set(rects.map((r) => r.x))];
            const ys = [...new Set(rects.map((r) => r.y))];
            return { count: buttons.length, xs: xs.length, ys: ys.length, rects, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
          });
          if (await page.locator('.dsh-picker').isVisible()) {
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('.dsh-picker').getAttribute('aria-expanded'), 'false');
            assert.ok(await page.locator('.dsh-picker').evaluate(el => document.activeElement === el));
          }
          assert.equal(tabs.count, 9, `${width}: nine categories`);
          assert.equal(tabs.xs, cols, `${width}: ${cols} columns`);
          assert.equal(tabs.ys, rows, `${width}: ${rows} rows`);
          assert.equal(tabs.overflow, 0, `${width}: no horizontal overflow`);
          for (const tab of tabs.rects) {
            assert.ok(tab.h >= 43.5, `${width}: ${tab.text} is 44px tall`);
            assert.ok(tab.w >= 43.5, `${width}: ${tab.text} is 44px wide`);
            assert.match(tab.label, new RegExp(`${tab.text} analytics`), `${width}: full accessible name for ${tab.text}`);
            assert.ok(tab.sw <= tab.cw + 2, `${width}: ${tab.text} label not clipped`);
          }
          const current = tabs.rects.filter((tab) => tab.current === 'page');
          assert.equal(current.length, 1, `${width}: one current category`);
          assert.match(current[0].label, /current category/i);
          if (width <= 448) assert.ok(plot.stageTop >= 0 && plot.stageBottom <= plot.navTop + 2, `${width}: chart remains in first view above nav (${plot.stageBottom} <= ${plot.navTop})`);
          else assert.ok(plot.stageTop >= 0 && plot.stageTop < height, `${width}: chart stage remains in the viewport flow`);
          assert.ok(plot.stageTop < plot.supportTop, `${width}: chart precedes supporting cards`);
          await openArea(page, 'strength');
          const active = await page.evaluate(() => {
            const element = document.querySelector('.dsh-area-tab.is-active');
            return { area: element?.getAttribute('data-area'), current: element?.getAttribute('aria-current'), label: element?.getAttribute('aria-label'), controls: document.querySelectorAll('.dsh-strength-controls').length, order: [...document.querySelectorAll('.dsh-strength-controls select')].map((select) => select.getAttribute('data-dsh-change')), groupLabel: document.querySelector('.dsh-strength-controls')?.getAttribute('aria-label'), cols: getComputedStyle(document.querySelector('.dsh-strength-controls')).gridTemplateColumns.split(' ').length };
          });
          assert.deepEqual(active, { area: 'strength', current: 'page', label: 'Strength analytics, current category', controls: 1, order: ['exercise', 'strength-goal', 'strength-metric'], groupLabel: 'Strength exercise, goal and metric controls', cols: width <= 750 ? 2 : 3 });
          const short = await page.evaluate(() => [...document.querySelectorAll('.dsh-strength-controls select')].filter((el) => el.getBoundingClientRect().height < 43.5).length);
          assert.equal(short, 0, `${width}: strength selects 44px`);
        } finally { await context.close(); }
      }

      // Weekly strip labels/icon/duration/state/multi-session/tap/accessibility + 320px targets.
      const multiState = baseNext('experienced', (state) => {
        state.manualActivities = state.manualActivities || [];
        for (const [id, activityType, label, durationSec, startTime] of [
          ['manual_r12_morning', 'walking', 'Morning Walk', 1200, '07:00'],
          ['manual_r12_mobility', 'functional', 'Evening Mobility', 600, '18:00'],
        ]) {
          state.manualActivities.push({
            id, activityType, localDate: '2026-12-27', startTime, durationSec, distanceM: null, rpe: 4,
            intensity: null, notes: '', label, plannedRef: null,
            createdAt: '2026-12-27T07:00:00.000Z', updatedAt: '2026-12-27T07:00:00.000Z', source: 'manual',
          });
        }
      });
      for (const [width, height] of [[320, 720], [390, 844]]) {
        const { context, page } = await openState({ state: multiState, width, height });
        try {
          assert.equal(await overflow(page), 0, `${width}: Today/overflow`);
          const strip = await page.evaluate(() => {
            const buttons = [...document.querySelectorAll('.dsh-strip .dsh-day')];
            const multi = document.querySelector('.dsh-day[data-date="2026-12-27"]');
            const rect = multi?.getBoundingClientRect();
            return {
              count: buttons.length,
              shortTargets: buttons.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).length,
              sessionCount: multi?.getAttribute('data-session-count'),
              outcome: multi?.getAttribute('data-outcome'),
              hasMultiple: multi?.classList.contains('has-multiple'),
              title: multi?.querySelector('.dsh-day__title')?.textContent?.trim(),
              meta: multi?.querySelector('.dsh-day__meta')?.textContent?.replace(/\s+/g, ' ').trim(),
              state: multi?.querySelector('.dsh-day__state')?.textContent?.trim(),
              badge: multi?.querySelector('.dsh-day__count')?.textContent?.trim(),
              aria: multi?.getAttribute('aria-label') || '',
              titleAttr: multi?.getAttribute('title') || '',
              haspopup: multi?.getAttribute('aria-haspopup'),
              icon: multi?.querySelector('.dsh-day__icon .ic, .dsh-day__icon svg')?.getAttribute('data-icon') || '',
              width: rect?.width || 0, height: rect?.height || 0,
            };
          });
          assert.equal(strip.count, 7, `${width}: seven days`);
          assert.equal(strip.shortTargets, 0, `${width}: every day target at least 44px`);
          assert.equal(strip.sessionCount, '2');
          assert.equal(strip.outcome, 'Recorded');
          assert.equal(strip.hasMultiple, true);
          assert.match(strip.title, /(?:Morning Walk|Evening Mobility) \+1/);
          assert.match(strip.meta, /30m · 2×/);
          assert.equal(strip.state, 'Logged');
          assert.equal(strip.badge, '2×');
          assert.match(strip.aria, /2 sessions: (?:Morning Walk, Evening Mobility|Evening Mobility, Morning Walk)/);
          assert.match(strip.aria, /30 minutes recorded/);
          assert.match(strip.aria, /Open day details/);
          assert.equal(strip.haspopup, 'dialog');
          assert.match(strip.titleAttr, /Recorded · 30m · (?:Morning Walk|Evening Mobility) \+1/);
          await page.locator('.dsh-day[data-date="2026-12-27"]').click();
          await page.waitForSelector('#dshDialog[open]');
          const dialog = await txt(page, '#dshDialog');
          assert.match(dialog, /Recorded · 2 sessions on this day · 30m/);
          assert.match(dialog, /Recorded sessions \(2 · 30 min total\)/);
          assert.match(dialog, /Morning Walk/);
          assert.match(dialog, /Evening Mobility/);
          await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
          await wait(160);
        } finally { await context.close(); }
      }

      // 200% text reflow for the category grid and grouped strength controls.
      // Normal 390px keeps 3×3 (asserted above); at 200% text the picker must
      // enlarge labels to a true 25px+ (never viewport-capped) and reflow
      // accessibly to 2 columns without overflow or clipped labels.
      const zoomCtx = await openState({ state: baseNext('experienced'), width: 390, height: 844, reducedMotion: 'reduce' });
      try {
        await zoomCtx.page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        await wait(250);
        await zoomCtx.page.locator('.bottom-nav [data-target="analytics"]').click();
        await zoomCtx.page.waitForSelector('.dsh-analytics'); await wait(250);
        await openArea(zoomCtx.page, 'strength');
        await revealAreas(zoomCtx.page);
        const zoomed = await zoomCtx.page.evaluate(() => {
          const tabEls = [...document.querySelectorAll('.dsh-area-tabs .dsh-area-tab')];
          const tabs = tabEls.map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), h: r.height, w: r.width, sw: el.scrollWidth, cw: el.clientWidth }; });
          const controls = document.querySelector('.dsh-strength-controls');
          const selects = [...document.querySelectorAll('.dsh-strength-controls select')];
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            tabCols: new Set(tabs.map((r) => r.x)).size,
            tabRows: new Set(tabs.map((r) => r.y)).size,
            tabShort: tabs.filter((r) => r.h < 43.5).length,
            tabClipped: tabEls.filter((el) => el.scrollWidth > el.clientWidth + 2).length,
            tabFont: parseFloat(getComputedStyle(tabEls[0]).fontSize) || 0,
            controlsRight: controls?.getBoundingClientRect().right || 0,
            innerWidth,
            selectShort: selects.filter((el) => el.getBoundingClientRect().height < 43.5).length,
            chart: !!document.querySelector('.dsh-chart-svg'),
            count: tabEls.length,
          };
        });
        assert.equal(zoomed.overflow, 0, '200%: no horizontal overflow');
        assert.ok(zoomed.tabCols >= 2 && zoomed.tabCols <= 3, `200%: category grid reflows compactly (${zoomed.tabCols} columns)`);
        assert.equal(zoomed.tabRows, Math.ceil(zoomed.count / zoomed.tabCols), '200%: all nine categories flow into the reflowed grid');
        assert.ok(zoomed.tabFont >= 24.9, `200%: category text really enlarges (${zoomed.tabFont}px)`);
        assert.equal(zoomed.tabClipped, 0, '200%: category labels are not clipped');
        assert.equal(zoomed.tabShort, 0, '200%: category targets >=44px');
        assert.ok(zoomed.controlsRight <= zoomed.innerWidth + 1, '200%: strength controls stay in viewport');
        assert.equal(zoomed.selectShort, 0, '200%: strength selects >=44px');
        assert.equal(zoomed.chart, true);
      } finally { await zoomCtx.context.close(); }
    });
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) { console.error(`\n${failures.length} B1 regression browser check failure(s).`); process.exitCode = 1; }
  else console.log(`\nAthlete Dashboard 0.42 B.1 regression check PASSED — ${checks} checks.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
