// =============================================================================
// OpenHybrid 0.42 — production Athlete Dashboard real-Chromium regression
// -----------------------------------------------------------------------------
// Exercises the shipped production dashboard behind the reversible
// settings.ui.dashboard.experience switch using synthetic fixtures only:
// classic→next switch, Today + personalisation/persistence, portable layout
// opt-in, nine Analytics areas/ranges/charts/muscle map, History integration,
// states, responsive widths, 200% text, themes, keyboard/Back/focus and zero
// external requests. It never writes to production/dev/remote services.
//
//   node scripts/athlete-dashboard-042-production-browser-check.mjs
// =============================================================================
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock, browserIsRequired } from './browser-runtime.mjs';
import { buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { defaultStudio3Prefs } from '../js/theme/tokens.studio3.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STORAGE_KEY = 'hybrid_engine_v2_state';
const REQUIRED = browserIsRequired();
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};
const AREAS = ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'];
const RANGE_LABELS = ['1W', '1M', '3M', '6M', '1Y', 'All', 'Custom'];
const WEEK_RANGE_LABELS = ['', '4w', '8w', '12w', '26w', '52w'];
const CLOCK_MS = Date.parse(`${PREVIEW_TODAY}T10:00:00+11:00`);

function startServer() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
        const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
        const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const file = path.resolve(ROOT, rel);
        if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe');
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
      } catch {
        if (!res.headersSent) res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function makeState({ scenario = 'experienced', experience = 'next', mutate = null } = {}) {
  const state = buildA2State(scenario);
  state.schemaVersion = 24;
  state.settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
  state.settings.onboardingComplete = true;
  state.settings.sex = state.settings.sex || 'male';
  state.settings.name = state.settings.name || 'Alex';
  state.weeks = state.weeks && typeof state.weeks === 'object' ? state.weeks : {};
  state.prGoals = state.prGoals && typeof state.prGoals === 'object' ? state.prGoals : {};
  if (state.manualActivities == null) state.manualActivities = [];
  if (state.bodyWeightLog == null) state.bodyWeightLog = [];
  const ui = state.settings.ui && typeof state.settings.ui === 'object' ? state.settings.ui : {};
  if (experience === 'next') {
    state.settings.ui = { ...ui, dashboard: { ...(ui.dashboard || {}), experience: 'next' } };
  } else {
    state.settings.ui = { ...ui, dashboard: { ...(ui.dashboard || {}), experience: 'classic' } };
  }
  if (typeof mutate === 'function') mutate(state);
  return state;
}

async function main() {
  const runtime = await resolveChromium();
  if (!runtime) { if (REQUIRED) process.exit(1); return; }
  const { chromium, executablePath } = runtime;
  const { server, port } = await startServer();
  const BASE = `http://127.0.0.1:${port}/`;
  const browser = await chromium.launch({ headless: true, executablePath });
  const failures = [];
  let checks = 0;
  const fail = (message) => { failures.push(message); console.error(`FAIL: ${message}\n`); };
  const check = async (name, fn) => {
    const before = failures.length;
    try { await fn(); } catch (error) { fail(`${name}: ${error?.message || error}`); }
    if (failures.length === before) { checks += 1; console.log(`ok ${String(checks).padStart(2, '0')} — ${name}`); }
  };
  const wait = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms));

  async function openState({ scenario = 'experienced', experience = 'next', mutate = null, width = 1440, height = 900, colorScheme = 'dark' } = {}) {
    const state = makeState({ scenario, experience, mutate });
    const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: TZ, colorScheme });
    const errors = [];
    const external = [];
    await context.addInitScript(({ seed, storageKey }) => {
      try {
        if (!sessionStorage.getItem('__dsh_prod_seeded')) {
          localStorage.setItem(storageKey, JSON.stringify(seed));
          sessionStorage.setItem('__dsh_prod_seeded', '1');
        }
      } catch { /* storage isolated by context */ }
    }, { seed: state, storageKey: STORAGE_KEY });
    await context.addInitScript(pinClock, CLOCK_MS);
    const page = await context.newPage();
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (!['127.0.0.1', 'localhost'].includes(url.hostname) && !['data:', 'blob:'].includes(url.protocol)) external.push(request.url());
    });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    await wait(350);
    return { context, page, errors, external, state };
  }

  const txt = async (page, selector) => ((await page.locator(selector).first().innerText()) || '').replace(/\s+/g, ' ').trim();
  const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const storedState = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
  const waitNextDialog = async (page) => { await page.waitForSelector('#dshDialog[open]', { timeout: 5000 }); await wait(120); };
  const clickVisibleInSettings = async (page, selector) => page.evaluate((sel) => {
    const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]'); };
    const el = [...document.querySelectorAll(sel)].find(visible);
    if (!el) return false;
    el.click(); return true;
  }, selector);
  const closeSettings = async (page) => {
    for (let i = 0; i < 5; i += 1) {
      const active = await page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active')).catch(() => false);
      if (!active) break;
      if (await clickVisibleInSettings(page, '#settingsOverlay [data-action="close-settings"]')) break;
      await clickVisibleInSettings(page, '#settingsOverlay [data-action="back-to-settings"]');
      await wait(220);
    }
    await wait(350);
  };
  const revealAreas = async (page) => {
    const picker = page.locator('.dsh-picker');
    if (await picker.isVisible() && await picker.getAttribute('aria-expanded') !== 'true') await picker.click();
  };
  const openAnalyticsArea = async (page, area) => {
    await revealAreas(page);
    await page.locator(`[data-dsh-action="area"][data-area="${area}"]`).click();
    await wait(320);
  };

  try {
    // ── 1. Explicit Classic preference preserved, Settings Appearance switch, five-item nav ──
    await check('reversible switch: explicit Classic preference → New dashboard via Settings Appearance → five-item navigation → back to classic', async () => {
      const { context, page, errors, external } = await openState({ experience: 'classic', width: 1440, height: 900 });
      try {
        assert.equal(await page.locator('.nav-item').count(), 4, 'classic preserves four primary navigation items');
        assert.equal(await page.locator('.dsh').count(), 0, 'explicit Classic keeps the new dashboard off');
        assert.equal(await page.evaluate(() => document.documentElement.dataset.dashboardExperience), 'classic');
        await page.locator('.bottom-nav [data-action="open-settings"]').first().click();
        await page.waitForSelector('#settingsOverlay.active');
        await page.locator('[data-action="open-settings-category"][data-context="personalisation"]').click();
        await wait(250);
        await page.locator('[data-action="open-settings-page"], [data-action="open-settings-result"]').filter({ hasText: 'Appearance & Personalisation' }).first().click();
        await wait(350);
        assert.equal(await page.locator('[data-s3-dashboard]').count(), 2, 'appearance page exposes reversible dashboard experience');
        await page.locator('[data-s3-dashboard="next"]').click();
        await wait(350);
        assert.equal((await storedState(page)).settings.ui.dashboard.experience, 'next');
        assert.equal(await page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active')), true, 'settings stays open while toggling');
        assert.match(await txt(page, '#settingsOverlay'), /Appearance|Personalisation/);
        await closeSettings(page);
        await page.waitForSelector('.dsh-home');
        assert.equal(await page.locator('.nav-item').count(), 5, 'next uses five primary items');
        const navTexts = await page.locator('.bottom-nav .nav-item').evaluateAll((nodes) => nodes.filter((n) => !n.hidden).map((n) => n.innerText.trim()));
        assert.deepEqual(navTexts, ['Home', 'Train', 'History', 'Analytics', 'Plans']);
        assert.equal(await page.locator('#navHistoryItem').isVisible(), true);
        assert.match(await txt(page, '.dsh-home'), /Good morning, Avery|Upper A|Training Brief/);
        // History nav opens the exact-record production History overlay.
        await page.locator('#navHistoryItem').click();
        await page.waitForSelector('#activitiesScreen', { state: 'visible' });
        assert.match(await txt(page, '#activitiesScreen'), /History|activities|Upper A|F45/i);
        assert.equal(await page.locator('.bottom-nav').isVisible(), true, 'History keeps persistent bottom navigation');
        assert.equal(await page.locator('.bottom-nav').evaluate((el) => el.hasAttribute('inert')), false);
        assert.equal(await page.locator('#navHistoryItem').getAttribute('aria-current'), 'page', 'History is the active primary destination');
        await page.keyboard.press('Escape');
        await page.waitForSelector('#activitiesScreen', { state: 'hidden' });
        // Reversible back to classic from the next dashboard Personalise sheet.
        await page.locator('[data-dsh-action="open-customise"]').first().click();
        await waitNextDialog(page);
        await page.locator('#dshDialog [data-dsh-action="experience"][data-value="classic"]').click();
        await wait(550);
        assert.equal(await page.locator('.dsh').count(), 0, 'classic restored losslessly');
        assert.equal(await page.locator('.nav-item').count(), 4);
        assert.equal(await page.locator('#homeGreeting').isVisible(), true);
        assert.equal(await page.locator('#view-home > #homeFirstRun').count(), 1, 'classic first-run node returned to classic Home');
        assert.equal(await page.locator('#view-home > #homeBackupNudge').count(), 1, 'classic backup nudge returned to classic Home');
        assert.equal(await page.locator('#homeAlerts > #homeOvertrainingCard').count(), 1, 'classic overtraining card returned to alerts');
        assert.equal(await page.locator('#view-home .hm-layout > #homeModules').count(), 1, 'classic Home modules returned to classic layout');
        assert.equal((await storedState(page)).settings.ui.dashboard.experience, 'classic');
        assert.equal(await overflow(page), 0);
        assert.deepEqual(errors, []);
        assert.deepEqual(external, [], 'no external requests');
      } finally { await context.close(); }
    });

    // ── 2. Today golden content, first-view fit and responsive widths ───────────
    await check('Today production model: real golden values, no engineering leakage, compact phone first view and responsive widths', async () => {
      const { context, page, errors, external } = await openState({ width: 390, height: 844 });
      try {
        const body = await txt(page, '.dsh-home');
        assert.match(body, /Upper A/);
        assert.match(body, /1,455 pts known/);
        assert.match(body, /4 of 6 sessions rated · 2 unrated \(effort unknown\)/);
        assert.match(body, /105 kg × 5/);
        assert.match(body, /Running|6\.0 km/);
        assert.match(body, /Readiness/);
        assert.match(body, /82/);
        assert.match(body, /Sleep/);
        assert.match(body, /7h 48m/);
        assert.match(body, /7h 51m/);
        assert.doesNotMatch(body, /EWMA|\bsRPE\b|\be1RM\b|\.js\b|\bcanonical\b|\bowner\b|\bschema\b|\bproduction\b/i, 'Today visible copy is athlete-facing');
        assert.equal(await page.locator('[data-dsh-card="weekStrip"] .dsh-day').count(), 7);
        assert.equal(await page.locator('[data-dsh-card="indicators"] .dsh-indicator').count(), 3);
        for (const [width, height] of [[390, 844], [412, 915]]) {
          await page.setViewportSize({ width, height });
          await wait(150);
          const fit = await page.evaluate(() => {
            const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect();
            return {
              heroHeight: rect('.dsh-hero')?.height || 0,
              briefHeight: rect('.dsh-brief')?.height || 0,
              stripBottom: rect('[data-dsh-card="weekStrip"]')?.bottom || 0,
              navTop: rect('.bottom-nav')?.top || 0,
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
          assert.ok(fit.heroHeight < 260, `${width}: compact hero (${fit.heroHeight})`);
          assert.ok(fit.briefHeight < 280, `${width}: compact brief (${fit.briefHeight})`);
          assert.ok(fit.stripBottom <= fit.navTop + 1, `${width}: decision + brief + readiness + strip above fixed nav (${fit.stripBottom} <= ${fit.navTop})`);
          assert.equal(fit.overflow, 0, `${width}: no horizontal overflow`);
        }
        for (const width of [320, 360, 390, 412, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: width <= 412 ? 844 : 900 });
          await wait(120);
          assert.equal(await overflow(page), 0, `${width}px Today has no horizontal overflow`);
          const fiveVisible = await page.locator('.bottom-nav .nav-item').evaluateAll((nodes) => nodes.filter((n) => !n.hidden).length);
          assert.equal(fiveVisible, 5, `${width}px shows five primary items`);
          const shortTargets = await page.evaluate(() => {
            const bad = [];
            for (const el of document.querySelectorAll('.dsh button, .dsh summary, .bottom-nav .nav-item')) {
              const style = getComputedStyle(el);
              const rect = el.getBoundingClientRect();
              if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) continue;
              if (rect.height < 43.5) bad.push(`${el.tagName}:${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}:${rect.height.toFixed(1)}`);
            }
            return bad;
          });
          assert.deepEqual(shortTargets, [], `${width}px interactive targets are at least 44px high`);
        }
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }
    });

    // ── 3. Personalisation: indicators, cards, goals, export/import, reload ─────
    await check('personalisation persists across reload: indicators replace/add/hide/reorder, card hide, actual+estimated goals, explicit portable transfer, reset and opt-in layout restore', async () => {
      const { context, page, errors, external } = await openState({ width: 1440, height: 900 });
      try {
        await page.locator('[data-dsh-action="open-customise"]').first().click();
        await waitNextDialog(page);
        const initialIndicators = await page.locator('[data-indicator-id]').count();
        assert.equal(initialIndicators, 3);
        charge: {
          await page.locator('[data-dsh-change="indicator-lift"]').first().selectOption('Barbell Back Squat');
          await wait(320);
          await waitNextDialog(page);
          await page.locator('#dshIndicatorKind').selectOption('consistency');
          await page.locator('[data-dsh-action="indicator-add"]').click();
          await wait(320);
          await waitNextDialog(page);
          const loadRow = page.locator('[data-indicator-id]').filter({ hasText: 'Training load' }).first();
          await loadRow.locator('[data-dsh-action="indicator-toggle"]').click();
          await wait(320);
          await waitNextDialog(page);
          const consistencyRow = page.locator('[data-indicator-id]').filter({ hasText: 'Consistency' }).first();
          await consistencyRow.locator('[data-dsh-action="indicator-move"]').first().click();
          await wait(320);
          await waitNextDialog(page);
        }
        await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
        await wait(200);
        const metricLabels = (await page.locator('.dsh-indicator .dsh-eyebrow').allInnerTexts()).map((entry) => entry.trim().toLowerCase());
        assert.equal(metricLabels.length, 3);
        assert.match(metricLabels[0], /squat/);
        assert.deepEqual(metricLabels.slice(1), ['consistency', 'running distance']);
        assert.match(await txt(page, '[data-dsh-card="indicators"]'), /Squat/i);
        assert.match(await txt(page, '[data-dsh-card="indicators"]'), /Consistency/i);
        assert.doesNotMatch(await txt(page, '[data-dsh-card="indicators"]'), /Rated load|Bench Press/);

        // Hide the week strip card.
        await page.locator('[data-dsh-action="open-customise"]').first().click();
        await waitNextDialog(page);
        await page.locator('[data-dsh-card-row="weekStrip"] [data-dsh-action="card-toggle"]').click();
        await wait(320);
        await waitNextDialog(page);
        await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
        await wait(180);
        assert.equal(await page.locator('[data-dsh-card="weekStrip"]').count(), 0);
        assert.equal(await page.locator('[data-dsh-card]').count(), 5);

        // Add actual and estimated goals; actual leads with unrounded evidence.
        await page.locator('[data-dsh-action="open-customise"]').first().click();
        await waitNextDialog(page);
        const goalsBefore = await page.locator('[data-goal-id]').count();
        await page.locator('#dshGoalExercise').fill('Barbell Bench Press');
        await page.locator('#dshGoalType').selectOption('actual');
        await page.locator('#dshGoalWeight').fill('130');
        await page.locator('#dshGoalUnit').selectOption('kg');
        await page.locator('#dshGoalReps').fill('5');
        await page.locator('[data-dsh-action="goal-add"]').click();
        await wait(320);
        await waitNextDialog(page);
        assert.equal(await page.locator('[data-goal-id]').count(), goalsBefore + 1);
        await page.locator('#dshGoalExercise').fill('Barbell Bench Press');
        await page.locator('#dshGoalType').selectOption('estimated_1rm');
        await page.locator('#dshGoalWeight').fill('160');
        await page.locator('#dshGoalUnit').selectOption('kg');
        await page.locator('[data-dsh-action="goal-add"]').click();
        await wait(320);
        await waitNextDialog(page);
        assert.equal(await page.locator('[data-goal-id]').count(), goalsBefore + 2);
        assert.equal(await page.locator('#dshGoalError').isVisible(), false);
        assert.match(await txt(page, '[data-dsh-goals]'), /Legacy prGoals target · read-only/);

        // Export goals-only excludes layout; layout export includes it explicitly.
        await page.locator('[data-dsh-action="transfer-export-goals"]').click();
        await wait(250);
        await waitNextDialog(page);
        const goalsPayload = await page.locator('#dshTransferPayload').inputValue();
        const parsedGoals = JSON.parse(goalsPayload);
        assert.equal(Object.hasOwn(parsedGoals, 'dashboardPreferences'), false, 'goals-only export excludes device-local layout');
        assert.equal(parsedGoals.schemaVersion, 24);
        await page.locator('[data-dsh-action="transfer-export-layout"]').click();
        await wait(250);
        await waitNextDialog(page);
        const layoutPayload = await page.locator('#dshTransferPayload').inputValue();
        const parsedLayout = JSON.parse(layoutPayload);
        assert.equal(parsedLayout.dashboardPreferences.experience, 'next');
        assert.ok(parsedLayout.dashboardPreferences.cards.hidden.includes('weekStrip'));
        await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
        await wait(160);

        // Reload: persisted indicator order, hidden card and added goals survive.
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForSelector('.dsh-home');
        await wait(350);
        assert.equal(await page.locator('[data-dsh-card="weekStrip"]').count(), 0, 'card preference persists');
        const persistedLabels = (await page.locator('.dsh-indicator .dsh-eyebrow').allInnerTexts()).map((entry) => entry.trim().toLowerCase());
        assert.deepEqual(persistedLabels, metricLabels);
        const stored = await storedState(page);
        assert.equal(stored.strengthGoals.length, goalsBefore + 2, 'goals persist in additive strengthGoals');
        assert.equal(Object.hasOwn(stored.prGoals, 'Barbell Bench Press'), true, 'legacy prGoals preserved');

        // Malformed transfer is rejected without changing data.
        await page.locator('[data-dsh-action="open-customise"]').first().click();
        await waitNextDialog(page);
        await page.locator('#dshTransferPayload').fill('{not-json');
        await page.locator('[data-dsh-action="transfer-import"]').click();
        await wait(250);
        assert.match(await txt(page, '#dshTransferStatus'), /not valid JSON/i);
        assert.equal((await storedState(page)).strengthGoals.length, goalsBefore + 2);
        assert.equal(await page.locator('#dshDialog').evaluate((d) => d.open), true, 'dialog remains open on error');

        // Restore without layout opt-in keeps local layout; with opt-in applies incoming layout.
        const modifiedRestore = JSON.parse(layoutPayload);
        modifiedRestore.dashboardPreferences.cards.hidden = [];
        modifiedRestore.dashboardPreferences.presentation = { nav: 'four', todayStyle: 'athletic', artwork: false };
        await page.locator('#dshTransferPayload').fill(JSON.stringify(modifiedRestore));
        await page.locator('#dshTransferMode').selectOption('restore');
        assert.equal(await page.locator('#dshTransferLayout').isChecked(), false);
        await page.locator('[data-dsh-action="transfer-import"]').click();
        await wait(450);
        await waitNextDialog(page);
        assert.equal(await page.locator('[data-dsh-card="weekStrip"]').count(), 0, 'layout kept without opt-in');
        assert.equal(await page.locator('#dshDialog').evaluate((d) => d.open), true);
        // Clear any error from prior invalid attempt, then opt in explicitly.
        await page.locator('#dshTransferPayload').fill(JSON.stringify(modifiedRestore));
        await page.locator('#dshTransferMode').selectOption('restore');
        await page.locator('#dshTransferLayout').check();
        await page.locator('[data-dsh-action="transfer-import"]').click();
        await wait(500);
        await waitNextDialog(page);
        await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
        await wait(200);
        assert.equal((await page.locator('.bottom-nav .nav-item').count()), 4, 'four-item nav layout applied on explicit restore opt-in');
        assert.equal(await page.locator('.dsh-home').getAttribute('data-today-style'), 'athletic');
        assert.ok(await page.locator('[data-dsh-card="weekStrip"]').count() === 1);
        assert.ok((await page.locator('[data-dsh-card="weekStrip"]')).isVisible());
        // Restore to five-item next for remaining checks.
        await page.locator('[data-dsh-action="open-customise"]').first().click();
        await waitNextDialog(page);
        await page.locator('#dshDialog [data-dsh-action="nav"][data-value="five"]').click();
        await wait(350);
        await waitNextDialog(page);
        // Reset dashboard layout/indicators while preserving goals.
        await page.locator('#dshDialog [data-dsh-action="reset-preferences"]').click();
        await wait(450);
        await waitNextDialog(page);
        const afterResetStored = await storedState(page);
        assert.equal(afterResetStored.strengthGoals.length, goalsBefore + 2, 'reset preserves goals');
        assert.equal(afterResetStored.settings.ui.dashboard.experience, 'next');
        assert.equal(afterResetStored.settings.ui.dashboard.cards, undefined);
        assert.equal(afterResetStored.settings.ui.dashboard.performance, undefined);
        await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
        await wait(180);
        assert.match(await txt(page, '[data-dsh-card="weekStrip"]'), /Last 7 completed days/);
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }
    });

    // ── 4. Nine Analytics areas, ranges, charts, strength/muscle map ───────────
    await check('nine Analytics areas: ranges/previous/latest/custom, selectable series + points + compare + tables + drilldown focus, strength actual-vs-estimated and muscle map', async () => {
      const { context, page, errors, external } = await openState({ width: 1440, height: 900 });
      try {
        await page.locator('.bottom-nav [data-target="analytics"]').click();
        await page.waitForSelector('.dsh-analytics');
        await wait(350);
        assert.equal(await page.locator('.dsh-analytics-head h1').innerText(), 'Analytics');
        assert.equal(await page.locator('.dsh-area-tab').count(), 9);
        const rangeTexts = (await page.locator('.dsh-range-chips .dsh-chip').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(rangeTexts, RANGE_LABELS);
        for (const area of AREAS) {
          await openAnalyticsArea(page, area);
          assert.equal(await page.locator('.dsh-analytics').getAttribute('data-selected-area'), area);
          const content = await txt(page, '.dsh-analytics');
          assert.ok(content.length > 180, `${area} renders meaningful content`);
          assert.equal(await overflow(page), 0, `${area} desktop no overflow`);
          assert.equal(await page.locator('.dsh-analytics .dsh-panel').count() > 0 || await page.locator('.dsh-analytics .dsh-chart').count() > 0, true, `${area} has panels`);
        }
        // Range controls: completed weeks, previous/next/latest, custom validation.
        await openAnalyticsArea(page, 'overview');
        assert.deepEqual(await page.locator('[data-dsh-change="range-weeks"] option').evaluateAll((opts) => opts.map((o) => o.value)), WEEK_RANGE_LABELS);
        await page.locator('[data-dsh-change="range-weeks"]').selectOption('8w');
        await wait(280);
        assert.match(await txt(page, '.dsh-range-title'), /8 completed weeks/);
        const beforePrev = await txt(page, '.dsh-range-title');
        await page.locator('[data-dsh-action="prev"]').click();
        await wait(280);
        const afterPrev = await txt(page, '.dsh-range-title');
        assert.notEqual(afterPrev, beforePrev);
        assert.equal(await page.locator('[data-dsh-action="latest"]').count(), 1);
        await page.locator('[data-dsh-action="latest"]').click();
        await wait(280);
        assert.match(await txt(page, '.dsh-range-title'), /8 completed weeks/);
        await page.locator('[data-dsh-action="range"][data-range="custom"]').click();
        await waitNextDialog(page);
        await page.locator('#dshRangeStart').fill('2026-12-27');
        await page.locator('#dshRangeEnd').fill('2026-12-21');
        await page.locator('[data-dsh-action="apply-custom-range"]').click();
        await wait(160);
        assert.equal(await page.locator('#dshDialog').evaluate((d) => d.open), true);
        assert.match(await txt(page, '#dshRangeError'), /on or before/i);
        await page.locator('#dshRangeStart').fill('2026-12-21');
        await page.locator('#dshRangeEnd').fill('2026-12-27');
        await page.locator('[data-dsh-action="apply-custom-range"]').click();
        await wait(350);
        assert.match(await txt(page, '.dsh-range-title'), /21–27 Dec|21 Dec – 27 Dec/);
        assert.equal(await page.locator('.dsh-analytics').getAttribute('data-range-id'), 'custom');
        await page.locator('[data-dsh-change="range-weeks"]').selectOption('12w');
        await wait(350);

        // Overview chart interactions + drilldown focus return + accessible table.
        const chart = page.locator('.dsh-chart').first();
        assert.equal(await chart.locator('.dsh-chart-series .dsh-chip').count(), 3);
        await chart.locator('.dsh-chart-series .dsh-chip').nth(1).click();
        await wait(220);
        assert.equal(await page.locator('.dsh-chart').first().locator('.dsh-chart-series .dsh-chip').nth(1).getAttribute('aria-pressed'), 'true');
        const pointButtons = page.locator('.dsh-chart-x .dsh-xbtn');
        assert.ok(await pointButtons.count() >= 4);
        await pointButtons.nth(1).click();
        await wait(220);
        const readout = await txt(page, '.dsh-readout');
        assert.match(readout, /Selected period/i);
        assert.match(readout, /Previous period/i);
        assert.match(readout, /Change/i);
        assert.match(readout, /%|−|\+|No change/);
        const compare = page.locator('[data-dsh-action="compare"]').first();
        assert.equal(await compare.getAttribute('aria-pressed'), 'true');
        await compare.click();
        await wait(220);
        assert.equal(await page.locator('[data-dsh-action="compare"]').first().getAttribute('aria-pressed'), 'false');
        await page.locator('.dsh-chart-details summary').first().click();
        await wait(120);
        assert.ok(await page.locator('.dsh-chart-details table tbody tr').count() >= 4);
        // Geometry stays inside the plot viewBox.
        const geometry = await page.evaluate(() => {
          const svg = document.querySelector('.dsh-chart-svg');
          const circles = [...svg.querySelectorAll('circle')].map((c) => ({ cx: Number(c.getAttribute('cx')), cy: Number(c.getAttribute('cy')) }));
          return { w: Number(svg.getAttribute('viewBox').split(' ')[2]), h: Number(svg.getAttribute('viewBox').split(' ')[3]), circles };
        });
        assert.ok(geometry.circles.length > 0);
        assert.equal(geometry.circles.every((p) => p.cx >= 0 && p.cx <= geometry.w && p.cy >= 0 && p.cy <= geometry.h), true);
        const drill = page.locator('[data-dsh-action="drilldown"]').first();
        await drill.click();
        await waitNextDialog(page);
        assert.match(await txt(page, '#dshDialog'), /What this point means/);
        await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
        await wait(250);
        assert.equal(await page.locator('#dshDialog').evaluate((d) => d.open), false);
        assert.equal(await drill.evaluate((el) => el === document.activeElement), true, 'focus returns to trigger after dialog close');
        // Browser Back closes a reopened dialog.
        await drill.click();
        await waitNextDialog(page);
        await page.goBack();
        await wait(350);
        assert.equal(await page.locator('#dshDialog').evaluate((d) => d.open), false, 'Back closes drilldown dialog');
        assert.equal(await page.locator('#view-analytics.active').count(), 1, 'Back stays on Analytics');

        // Strength: observed reps, actual goal semantics, separate e1RM, muscle map.
        await openAnalyticsArea(page, 'strength');
        assert.equal(await page.locator('[data-dsh-muscle-map] svg.anatomy-svg').count(), 2);
        assert.ok(await page.locator('[data-dsh-goal]').count() >= 2);
        const actualGoal = page.locator('[data-dsh-goal][data-goal-type="actual"]').first();
        assert.match(await actualGoal.innerText(), /Actual rep goal/);
        assert.match(await actualGoal.innerText(), /Not achieved/);
        assert.equal(await actualGoal.getAttribute('data-goal-achieved'), 'false');
        const estimatedGoal = page.locator('[data-dsh-goal][data-goal-type="estimated_1rm"], [data-dsh-goal][data-goal-type="estimated_1rm"]').first();
        assert.ok(await estimatedGoal.count() >= 1);
        assert.match(await page.locator('[data-dsh-goal]').filter({ hasText: /estimated 1RM/i }).first().innerText(), /estimated 1RM/i);
        assert.ok(await page.locator('[data-dsh-observed-reps]').count() === 1);
        // B1 R1: actual goal leads observed performance; metric and goal selection stay on one metric.
        assert.equal(await page.locator('[data-dsh-change="strength-metric"]').inputValue(), 'actual_reps');
        assert.match(await txt(page, '.dsh-area-hero'), /105 kg × 5/);
        const metricSelect = page.locator('[data-dsh-change="strength-metric"]');
        const metricValues = await metricSelect.locator('option').evaluateAll((opts) => opts.map((o) => o.value));
        for (const id of ['actual_reps', 'e1rm', 'volume', 'sets', 'reps', 'top_set', 'sessions']) assert.ok(metricValues.includes(id), `strength metric ${id} selectable`);
        await metricSelect.selectOption('e1rm');
        await wait(260);
        assert.match(await txt(page, '.dsh-area-hero'), /122\.5 kg/);
        assert.match(await txt(page, '.dsh-chart-title'), /Estimated 1RM/);
        assert.match(await txt(page, '.dsh-readout'), /Estimated 1RM/);
        await metricSelect.selectOption('volume');
        await wait(260);
        assert.match(await txt(page, '.dsh-area-hero'), /kg/);
        assert.match(await txt(page, '.dsh-chart-title'), /Working volume/);
        await metricSelect.selectOption('actual_reps');
        await wait(220);
        const goalSelect = page.locator('[data-dsh-change="strength-goal"]');
        const goalValues = await goalSelect.locator('option').evaluateAll((opts) => opts.map((o) => o.value));
        assert.ok(goalValues.length >= 2, 'goal selection options available');
        await goalSelect.selectOption('none');
        await wait(260);
        const repSelect = page.locator('[data-dsh-change="strength-reps"]');
        assert.ok(await repSelect.locator('option').count() >= 2);
        const targetOptions = await repSelect.locator('option').evaluateAll((opts) => opts.map((o) => o.value));
        const chosen = targetOptions.find((v) => v !== '5') || targetOptions[0];
        await repSelect.selectOption(chosen);
        await wait(260);
        assert.match(await txt(page, '[data-dsh-observed-reps]'), new RegExp(`${chosen}-rep observed performance`));
        assert.match(await txt(page, '[data-dsh-observed-reps]'), /exact|qualifying/i);
        const exerciseSelect = page.locator('[data-dsh-change="exercise"]');
        await exerciseSelect.selectOption('Barbell Back Squat');
        await wait(400);
        assert.equal(await page.locator('[data-dsh-change="exercise"]').inputValue(), 'Barbell Back Squat');
        const muscleChip = page.locator('[data-dsh-muscle-map] .dsh-chip').nth(1);
        const muscleLabel = (await muscleChip.innerText()).split(' ')[0];
        await muscleChip.click();
        await wait(280);
        assert.match(await txt(page, '[data-dsh-muscle-map]'), new RegExp(muscleLabel, 'i'));
        assert.match(await txt(page, '[data-dsh-muscle-map]'), /Contributing sessions/i);
        assert.ok(await page.locator('[data-dsh-muscle-map] details table tbody tr').count() >= 3);
        // Strength mobile chart still fits the first view above fixed nav.
        await page.setViewportSize({ width: 390, height: 844 });
        await wait(220);
        const sf = await page.evaluate(() => {
          const r = (s) => document.querySelector(s)?.getBoundingClientRect();
          return { top: r('.dsh-chart-svg')?.top || 0, bottom: r('.dsh-chart-svg')?.bottom || 0, navTop: r('.bottom-nav')?.top || 0 };
        });
        assert.ok(sf.top < sf.navTop && sf.bottom <= sf.navTop + 2, `strength chart fits first view (${sf.top}-${sf.bottom} <= ${sf.navTop})`);
        assert.equal(await overflow(page), 0);
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }
    });

    // ── 5. Mobile Analytics: all nine chart plots fit first view at 390/412 ─────
    await check('mobile Analytics: all nine areas chart plot fits the first view above fixed nav at 390×844 and 412×915 with no overflow', async () => {
      for (const [width, height] of [[390, 844], [412, 915]]) {
        const { context, page, errors } = await openState({ width, height });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics');
          await wait(300);
          for (const area of AREAS) {
            await openAnalyticsArea(page, area);
            const fit = await page.evaluate(() => {
              const r = (s) => document.querySelector(s)?.getBoundingClientRect();
              const svg = document.querySelector('.dsh-chart-svg');
              const box = svg?.getBoundingClientRect();
              const rects = svg ? [...svg.querySelectorAll('circle')].map((c) => c.getBoundingClientRect()) : [];
              return {
                heroTop: r('.dsh-area-hero')?.top || 0,
                chartTop: box?.top || 0,
                chartBottom: box?.bottom || 0,
                navTop: r('.bottom-nav')?.top || 0,
                overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                circlesInside: rects.every((c) => c.width >= 0 && c.left >= (box?.left || 0) - 1 && c.right <= (box?.right || 0) + 1 && c.top >= (box?.top || 0) - 1 && c.bottom <= (box?.bottom || 0) + 1),
              };
            });
            assert.ok(fit.heroTop < fit.navTop, `${width}/${area}: hero starts above fixed nav`);
            assert.ok(fit.chartTop < fit.navTop, `${width}/${area}: chart plot starts in first view`);
            assert.ok(fit.chartBottom <= fit.navTop + 2, `${width}/${area}: chart plot fits above fixed nav (${fit.chartBottom} <= ${fit.navTop})`);
            assert.equal(fit.overflow, 0, `${width}/${area}: no horizontal overflow`);
            assert.equal(fit.circlesInside, true, `${width}/${area}: plotted points stay inside bounds`);
          }
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
    });

    // ── 6. States, History day dialog and reduced/active/empty honesty ──────────
    await check('scenario states render honestly (active resume, empty/no-plan, unrated, planning, reduced, stale) without errors or overflow', async () => {
      for (const scenario of ['active', 'empty', 'noplan', 'unrated', 'planning', 'reduced', 'stale', 'missed', 'rest']) {
        const { context, page, errors } = await openState({ scenario, width: 390, height: 844 });
        try {
          const body = await txt(page, '.dsh-home');
          assert.ok(body.length > 80, `${scenario}: Today renders meaningful content`);
          assert.equal(await overflow(page), 0, `${scenario}: no horizontal overflow`);
          if (scenario === 'active') {
            assert.match(await txt(page, '.dsh-cta'), /Resume workout/i);
            assert.match(body, /Upper A/);
          }
          if (scenario === 'noplan') {
            assert.match(await txt(page, '.dsh-cta'), /Choose a plan/i);
            assert.equal(await page.locator('.dsh-cta').getAttribute('data-target'), 'program');
          }
          if (scenario === 'unrated') {
            assert.match(await txt(page, '[data-dsh-card="indicators"]'), /Unknown/);
            assert.doesNotMatch(await txt(page, '[data-dsh-card="indicators"]'), /\b0 pts\b/);
          }
          if (scenario === 'reduced') assert.match(body, /Reduced|return|returning/i);
          assert.deepEqual(errors, [], `${scenario}: no console/page errors`);
          // Open the first day dialog, verify recorded details then close with Back.
          if (await page.locator('.dsh-day').count()) {
            await page.locator('.dsh-day').first().click();
            await waitNextDialog(page);
            const dialogText = await txt(page, '#dshDialog');
            assert.match(dialogText, /Recorded sessions/i);
            assert.match(dialogText, /Planned sessions/i);
            assert.equal(await page.locator('#dshDialog').evaluate((d) => d.open), true);
            await page.keyboard.press('Escape');
            await wait(300);
            assert.equal(await page.locator('#dshDialog').evaluate((d) => d.open), false, `${scenario}: Escape closes day dialog`);
          }
        } finally { await context.close(); }
      }
    });

    // ── 7. Themes, 200% text, reduced motion ────────────────────────────────────
    await check('Light / Studio dark / AMOLED surfaces, 200% text reflow and reduced-motion preference remain usable without overflow', async () => {
      const backgroundFor = async (mode) => {
        const { context, page, errors } = await openState({
          width: 390, height: 844, colorScheme: mode === 'light' ? 'light' : 'dark',
          mutate: (state) => {
            const prefs = defaultStudio3Prefs();
            state.settings.studio3 = { ...prefs, appearance: { ...prefs.appearance, mode } };
            state.settings.theme = mode === 'light' ? 'light' : 'dark';
          },
        });
        try {
          await page.waitForSelector('.dsh-home');
          const colors = await page.evaluate(() => ({
            body: getComputedStyle(document.body).backgroundColor,
            text: getComputedStyle(document.querySelector('.dsh') || document.body).color,
          }));
          assert.equal(await overflow(page), 0, `${mode}: no overflow`);
          assert.match(await txt(page, '.dsh-home'), /Training Brief|Upper A/);
          assert.deepEqual(errors, []);
          return colors;
        } finally { await context.close(); }
      };
      const light = await backgroundFor('light');
      const dark = await backgroundFor('dark');
      const black = await backgroundFor('black');
      assert.notEqual(light.body, dark.body, 'Light and dark surfaces differ');
      assert.notEqual(black.body, light.body, 'AMOLED differs from light');
      assert.notEqual(light.body, light.text, 'Text contrasts the surface');

      const { context, page, errors } = await openState({ width: 390, height: 844 });
      try {
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        await wait(250);
        assert.equal(await overflow(page), 0, 'Today no horizontal overflow at 200% text');
        await page.locator('.bottom-nav [data-target="analytics"]').click();
        await page.waitForSelector('.dsh-analytics');
        await wait(300);
        assert.equal(await overflow(page), 0, 'Analytics no horizontal overflow at 200% text');
        await openAnalyticsArea(page, 'strength');
        assert.equal(await overflow(page), 0, 'Strength no horizontal overflow at 200% text');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await wait(100);
        const motion = await page.evaluate(() => {
          const el = document.querySelector('.dsh button') || document.querySelector('.dsh');
          const style = getComputedStyle(el);
          return { transition: style.transitionDuration, animation: style.animationDuration };
        });
        assert.ok(motion.transition.split(',').every((part) => parseFloat(part) < 0.001), `reduced motion disables transitions (${motion.transition})`);
        assert.ok(motion.animation.split(',').every((part) => parseFloat(part) < 0.001), `reduced motion disables animations (${motion.animation})`);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    });

    // ── 8. Analytics contexts/deep links and History opener integration ─────────
    await check('History integration and Analytics deep-link context fallback preserve existing destinations', async () => {
      const { context, page, errors } = await openState({ width: 1440, height: 900 });
      try {
        // Indicator card opens matching Analytics area.
        await page.locator('.dsh-indicator').filter({ hasText: 'Running distance' }).click();
        await page.waitForSelector('.dsh-analytics');
        await wait(400);
        assert.equal(await page.locator('.dsh-analytics').getAttribute('data-selected-area'), 'running');
        // Day dialog → Open in History filtered.
        await page.locator('.bottom-nav [data-target="home"]').click();
        await page.waitForSelector('.dsh-home');
        await wait(250);
        await page.locator('.dsh-day').last().click();
        await waitNextDialog(page);
        await page.locator('#dshDialog [data-dsh-action="open-history-day"]').first().click();
        await page.waitForSelector('#activitiesScreen', { state: 'visible' });
        assert.equal(await page.locator('#dshDialog').evaluate((d) => d.open), false);
        assert.match(await txt(page, '#activitiesScreen'), /History|activities|Rest|Upper A|F45/i);
        await page.keyboard.press('Escape');
        await page.waitForSelector('#activitiesScreen', { state: 'hidden' });
        // Existing open-analytics action/deep link renders the full canonical
        // Strength screen inside the New Analytics shell (not a generic summary).
        // Existing open-analytics action/deep link still resolves in the next experience.
        await page.evaluate(() => {
          const link = document.createElement('button');
          link.id = 'dshExistingDeepLink';
          link.type = 'button';
          link.dataset.action = 'open-analytics';
          link.dataset.context = 'strength';
          link.textContent = 'Deep link';
          document.body.appendChild(link);
          link.click();
          link.remove();
        });
        await wait(650);
        assert.equal(await page.locator('#view-analytics.active').count(), 1);
        assert.equal(await page.locator('#view-analytics').getAttribute('data-dsh-next'), 'legacy', 'explicit legacy context opens the complete canonical report in the New shell');
        assert.equal(await page.locator('#analytics-strength.active').isVisible(), true, 'full Strength report is interactive in New');
        assert.equal(await page.locator('.bottom-nav').isVisible(), true, 'bottom navigation persists in detailed reports');
        // An unmapped legacy Progress context falls back to the classic owner surface.
        await page.evaluate(() => {
          const link = document.createElement('button');
          link.id = 'dshClassicFallbackLink';
          link.type = 'button';
          link.dataset.action = 'open-analytics';
          link.dataset.context = 'hybrid-score';
          link.textContent = 'Classic fallback';
          document.body.appendChild(link);
          link.click();
          link.remove();
        });
        await wait(800);
        assert.equal(await page.locator('#view-analytics.active').count(), 1);
        assert.equal(await page.locator('.dsh-analytics').isVisible(), false, 'legacy detail hides the summary mount while keeping classic DOM intact');
        assert.equal(await page.locator('#view-analytics').getAttribute('data-dsh-next'), 'legacy');
        assert.equal(await page.locator('#analytics-hybrid-score.active').count(), 1, 'legacy Hybrid Score destination preserved');
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    });
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) {
    console.error(`\nAthlete Dashboard 0.42 production browser check FAILED — ${failures.length} failed, ${checks} passed.`);
    process.exitCode = 1;
  } else {
    console.log(`\nAthlete Dashboard 0.42 production browser check PASSED — ${checks} checks.`);
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
