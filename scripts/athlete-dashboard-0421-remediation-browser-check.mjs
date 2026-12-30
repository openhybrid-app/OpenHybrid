// =============================================================================
// OpenHybrid 0.42.1 — Critical UX remediation & feature restoration regression
// -----------------------------------------------------------------------------
// Real-Chromium checks using the deterministic synthetic athlete:
//  1. Full-width edge-to-edge layout, safe gutters and chart widths 320–1440.
//  2. One coherent range system (rolling 1W/1M/3M/6M/1Y/All/Custom + completed
//     weeks secondary selector) with no chip scroller/duplicate controls.
//  3. Genuine primary History destination with persistent bottom navigation,
//     tab state/scroll, detail Back, Android Back and browser Back/Forward.
//  4. Restored Home shortcuts/modules and every detailed Analytics report
//     inside the New shell (weekly/monthly/year reviews, Progress bands, full
//     Strength/Running/Recovery/Body reports) through the visible report
//     links without switching to Classic.
//  5. Phone History record-first layout and preserved four-tab History modal.
//  (Seven permanent check groups plus the final R2/R3 groups below.)
//  6. All nine Analytics categories readable at 320 and desktop: full-row
//     controls, wrapped point buttons, picker/label fit and 200% tick/reflow.
//  7. Analytics missing-data UI (R2): empty categories, unknown duration,
//     recorded zeros and missing observations agree across hero, comparison,
//     chart, selected point and detail dialog.
//  8. Category picker accessibility (R3): true 200% text enlargement with
//     container-driven reflow, keyboard navigation/focus return, accessible
//     names and 44px targets at 390 and 320.
//
//   node scripts/athlete-dashboard-0421-remediation-browser-check.mjs
// =============================================================================
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock, browserIsRequired } from './browser-runtime.mjs';
import { buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STORAGE_KEY = 'hybrid_engine_v2_state';
const REQUIRED = browserIsRequired();
const CLOCK_MS = Date.parse(`${PREVIEW_TODAY}T10:00:00+11:00`);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
};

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

function fixture(mutate = null) {
  const state = buildA2State('experienced');
  state.schemaVersion = 24;
  state.settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
  state.settings.onboardingComplete = true;
  state.settings.sex = state.settings.sex || 'male';
  state.settings.name = state.settings.name || 'Avery';
  state.settings.modules = { running: true, fasting: true, health: true, recovery: true };
  state.settings.ui = {
    ...(state.settings.ui || {}),
    dashboard: {
      experience: 'next', introduction: 'accepted',
      presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
    },
  };
  state.weeks = state.weeks && typeof state.weeks === 'object' ? state.weeks : {};
  state.prGoals = state.prGoals && typeof state.prGoals === 'object' ? state.prGoals : {};
  state.strengthGoals = state.strengthGoals || [];
  state.bodyWeightLog = Array.isArray(state.bodyWeightLog) && state.bodyWeightLog.length ? state.bodyWeightLog : [
    { date: '2026-12-01', weight: 82 }, { date: '2026-12-08', weight: 81.5 }, { date: '2026-12-15', weight: 81 },
  ];
  state.bodyMeasurements = Array.isArray(state.bodyMeasurements) && state.bodyMeasurements.length ? state.bodyMeasurements : [
    { date: '2026-12-01', waist: 82, bodyFat: 18 }, { date: '2026-12-15', waist: 81, bodyFat: 17.5 },
  ];
  state.fastingSession = {
    active: true, startTime: new Date(CLOCK_MS - 4 * 3600 * 1000).toISOString(), goal: 16,
    history: [{ startTime: new Date(CLOCK_MS - 28 * 3600 * 1000).toISOString(), endTime: new Date(CLOCK_MS - 12 * 3600 * 1000).toISOString(), durationHours: 16, goalHours: 16 }],
  };
  if (mutate) mutate(state);
  return state;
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

  async function openState({ width = 1440, height = 900, mutate = null, colorScheme = 'dark' } = {}) {
    const state = fixture(mutate);
    const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: TZ, colorScheme, preserveDashboardPreference: true });
    const errors = []; const external = [];
    await context.addInitScript(({ seed, key }) => {
      try { if (!sessionStorage.getItem('__remediation_seeded')) { localStorage.setItem(key, JSON.stringify(seed)); sessionStorage.setItem('__remediation_seeded', '1'); } } catch { /* isolated */ }
    }, { seed: state, key: STORAGE_KEY });
    await context.addInitScript(pinClock, CLOCK_MS);
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/frame-ancestors.*ignored/.test(m.text())) errors.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !['data:', 'blob:'].includes(u.protocol)) external.push(r.url()); });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.dsh-home', { timeout: 15000 });
    await wait(300);
    return { context, page, errors, external };
  }

  const revealAreas = async (page) => {
    const picker = page.locator('.dsh-picker');
    if (await picker.isVisible() && await picker.getAttribute('aria-expanded') !== 'true') await picker.click();
  };
  const txt = async (page, selector) => ((await page.locator(selector).first().innerText()) || '').replace(/\s+/g, ' ').trim();
  const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  try {
    await check('full-width layout: 12–16px mobile gutters, edge-to-edge hero, usable chart width and no cumulative padding 320–1440', async () => {
      for (const width of [320, 360, 390, 412, 448, 768, 1024, 1440]) {
        const { context, page, errors } = await openState({ width, height: width <= 448 ? 844 : 900 });
        try {
          const home = await page.evaluate(() => {
            const r = (s) => document.querySelector(s)?.getBoundingClientRect();
            const nav = r('.bottom-nav');
            return {
              vw: innerWidth,
              header: r('.dsh-header'),
              hero: r('.dsh-hero'),
              view: r('#view-home'),
              navRailWidth: nav && nav.width < 300 && nav.height > 300 ? nav.width : 0,
              scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
          assert.equal(home.scroll, 0, `${width}: Home no horizontal overflow`);
          assert.ok(home.view.width >= width - home.navRailWidth - 1, `${width}: Home uses full available width (${home.view.width})`);
          assert.ok(home.view.width > 600 || width <= 600, `${width}: New shell is not constrained by the 600px mobile container`);
          if (width <= 448) {
            assert.ok(home.header.left >= 11.5 && home.header.left <= 16.5, `${width}: left gutter ${home.header.left} in 12–16px`);
            assert.ok(home.vw - home.header.right >= 11.5 && home.vw - home.header.right <= 16.5, `${width}: right gutter ${home.vw - home.header.right} in 12–16px`);
            assert.ok(Math.abs(home.hero.left) <= 1 && Math.abs(home.hero.width - home.vw) <= 1, `${width}: hero artwork is edge-to-edge`);
          }
          assert.ok(home.header.width >= home.view.width - 90, `${width}: content spans the available shell width, not a 600px mobile container (${home.header.width}/${home.view.width})`);
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics');
          await wait(320);
          const analytics = await page.evaluate(() => {
            const r = (s) => document.querySelector(s)?.getBoundingClientRect();
            const chart = document.querySelector('.dsh-chart-svg');
            return {
              header: r('.dsh-header'),
              analyticsHead: r('.dsh-analytics-head'),
              view: r('#view-analytics'),
              stage: r('.dsh-chart-stage'),
              chart: chart?.getBoundingClientRect(),
              scrollW: document.querySelector('.dsh-range-bar')?.scrollWidth || 0,
              clientW: document.querySelector('.dsh-range-bar')?.clientWidth || 0,
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
          assert.equal(analytics.overflow, 0, `${width}: Analytics no horizontal overflow`);
          if (width <= 448) {
            assert.ok(analytics.analyticsHead.left >= 11.5 && analytics.analyticsHead.left <= 16.5, `${width}: Analytics header aligned to same gutter`);
            assert.ok(analytics.chart.width >= width - 44, `${width}: chart uses available width (${analytics.chart.width})`);
          } else {
            assert.ok(analytics.chart.width >= Math.min(1050, width - 320), `${width}: desktop chart uses available width (${analytics.chart.width})`);
          }
          assert.ok(analytics.scrollW <= analytics.clientW + 1, `${width}: range controls do not scroll horizontally`);
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
    });

    await check('unified Analytics range control: 1W/1M/3M/6M/1Y/All/Custom, secondary completed weeks, exact dates, persistence across areas, no duplicates', async () => {
      const { context, page, errors } = await openState({ width: 390, height: 844 });
      try {
        await page.locator('.bottom-nav [data-target="analytics"]').click();
        await page.waitForSelector('.dsh-analytics');
        await wait(320);
        const labels = (await page.locator('.dsh-range-chips .dsh-chip').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(labels, ['1W', '1M', '3M', '6M', '1Y', 'All', 'Custom']);
        assert.equal(await page.locator('.dsh-range-chips [data-range="4w"], .dsh-range-chips [data-range="8w"], .dsh-range-chips [data-range="12w"], .dsh-range-chips [data-range="26w"], .dsh-range-chips [data-range="52w"]').count(), 0, 'completed weeks are not a second chip row');
        assert.equal(await page.locator('.dsh-range-advanced').count(), 1, 'one clearly labelled secondary completed-weeks selector');
        assert.equal(await page.locator('.dsh-range-advanced > span').innerText(), 'Completed weeks');
        await page.locator('[data-dsh-action="range"][data-range="6m"]').click();
        await wait(320);
        assert.match(await txt(page, '.dsh-range-title'), /Last 6 months/);
        assert.match(await txt(page, '.dsh-range-title'), /–/);
        assert.equal(await page.locator('[data-dsh-change="range-weeks"]').inputValue(), '');
        await page.locator('[data-dsh-change="range-weeks"]').selectOption('12w');
        await wait(320);
        assert.match(await txt(page, '.dsh-range-title'), /12 completed weeks/);
        await revealAreas(page);
        await page.locator('[data-dsh-action="area"][data-area="running"]').click();
        await wait(320);
        assert.match(await txt(page, '.dsh-range-title'), /12 completed weeks/, 'selected range persists across compatible categories');
        assert.equal(await page.locator('[data-dsh-change="range-weeks"]').inputValue(), '12w');
        assert.equal(await page.locator('[aria-label="Analytics date range"]:visible').count(), 1, 'one visible primary range group');
        assert.equal(await overflow(page), 0);
        const dates = () => page.locator('.dsh-analytics').evaluate(el => [el.dataset.start, el.dataset.end]);
        const latest = await dates();
        await page.locator('[data-dsh-action="prev"]').click();
        const historical = await dates();
        assert.ok(historical[1] < latest[0], 'previous completed weeks end before current weeks');
        await revealAreas(page);
        await page.locator('[data-dsh-action="area"][data-area="overview"]').click();
        assert.deepEqual(await dates(), historical, 'switching category must preserve exact dates');
        await page.locator('[data-dsh-action="jump-reports"]').click();
        assert.ok(await page.locator('.dsh-report-links button:focus').count());
        await page.locator('.dsh-report-links [data-dsh-action="open-reports-hub"]').click();
        await page.waitForSelector('#analytics-hub.active');
        assert.deepEqual(await page.locator('#analytics-hub input[type=date]').evaluateAll(inputs => inputs.slice(0, 2).map(input => input.value)), historical);
        await page.locator('#view-analytics .subview-back-btn:visible').click();
        await page.waitForSelector('.dsh-analytics');
        assert.deepEqual(await dates(), historical);
        await page.locator('[data-dsh-action="latest"]').click();
        // Real 200% text reflow: controls wrap rather than being clipped inside hidden surfaces.
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        await wait(250);
        const clipped = await page.evaluate(() => {
          const vw = document.documentElement.clientWidth;
          return [...document.querySelectorAll('.dsh-home button, .dsh-home .dsh-panel, .dsh-analytics button, .dsh-analytics .dsh-range-bar')]
            .filter((el) => {
              const style = getComputedStyle(el);
              const rect = el.getBoundingClientRect();
              if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) return false;
              if (el.closest('.dsh-xstrip, .dsh-chart-series')) return false; // intentionally scrollable data-point/series rails
              return rect.left < -1 || rect.right > vw + 1;
            })
            .map((el) => `${el.tagName}:${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 20)}`)
            .slice(0, 5);
        });
        assert.deepEqual(clipped, [], `controls remain within the 200% viewport (${clipped.join(', ')})`);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    });

    await check('Phone History shows records early and keeps four-tab History modal', async () => {
      for (const nav of ['five', 'four']) {
        const { context, page, errors } = await openState({ width: 390, height: 844, mutate: st => { st.settings.ui.dashboard.presentation.nav = nav; } });
        try {
          await page.locator(nav === 'five' ? '#navHistoryItem' : '.dsh-home [data-action="open-activities"]').first().click();
          await page.waitForSelector('.activity-history-row');
          const position = await page.locator('#activitiesScreen').evaluate(el => getComputedStyle(el).position);
          assert.equal(position, nav === 'five' ? 'static' : 'fixed');
          if (nav === 'five') {
            assert.equal(await page.locator('#activitiesScreen .activity-history-eyebrow:visible').count(), 0);
            assert.ok((await page.locator('.activity-history-row').first().boundingBox()).y < 400);
            assert.equal(await page.locator('#historySourceFilter').isVisible(), true);
            assert.equal(await page.locator('#historyTypeFilter').isVisible(), true);
            await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
            for (const width of [320, 390, 412]) {
              await page.setViewportSize({ width, height: 844 });
              const row = page.locator('.activity-history-row').first();
              const badge = await row.locator('.activity-source-badge').boundingBox();
              const metrics = await row.locator('.activity-history-metrics').boundingBox();
              assert.ok(badge && metrics && badge.y + badge.height <= metrics.y + 1, 'source badge clears metrics at ' + width);
              assert.equal(await overflow(page), 0);
            }
          } else {
            await page.locator('#activitiesBack').click();
            await page.waitForSelector('.dsh-home');
          }
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
    });

    await check('History is a primary destination: persistent dock, active tab, scroll/tab memory, detail Back, browser Back/Forward and Android Back', async () => {
      const { context, page, errors } = await openState({ width: 1440, height: 900 });
      try {
        await page.evaluate(() => window.scrollTo(0, 420));
        await wait(120);
        const homeScroll = await page.evaluate(() => window.scrollY);
        await page.locator('.bottom-nav [data-target="analytics"]').click();
        await page.waitForSelector('.dsh-analytics');
        await wait(250);
        await page.locator('#navHistoryItem').click();
        await page.waitForSelector('#activitiesScreen', { state: 'visible' });
        await wait(250);
        const state = await page.evaluate(() => ({
          navVisible: !!document.querySelector('.bottom-nav').getClientRects().length,
          navInert: document.querySelector('.bottom-nav').hasAttribute('inert'),
          appInert: document.querySelector('#app-root').hasAttribute('inert'),
          active: document.querySelector('#navHistoryItem').getAttribute('aria-current'),
          historyActive: document.querySelector('#navHistoryItem').classList.contains('active'),
          backHidden: getComputedStyle(document.querySelector('#activitiesBack')).display === 'none',
          position: getComputedStyle(document.querySelector('#activitiesScreen')).position,
          homeActive: document.querySelector('#view-home').classList.contains('active'),
          analyticsActive: document.querySelector('#view-analytics').classList.contains('active'),
        }));
        assert.equal(state.navVisible, true);
        assert.equal(state.navInert, false);
        assert.equal(state.appInert, false);
        assert.equal(state.active, 'page');
        assert.equal(state.historyActive, true);
        assert.equal(state.backHidden, true, 'root History tab has no overlay Back');
        assert.equal(state.position, 'static', 'History is a real view, not a fixed overlay');
        assert.equal(state.homeActive || state.analyticsActive, false);
        // Detail and Back to list.
        await page.locator('.activity-history-row').first().click();
        await page.waitForSelector('#activitiesScreen .activity-detail-shell');
        assert.equal(await page.locator('#activitiesBack').isVisible(), true, 'detail has contextual Back to list');
        await page.locator('#activitiesBack').click();
        await wait(250);
        assert.ok(await page.locator('.activity-history-row').count() > 0);
        assert.equal(await page.locator('#activitiesBack').isVisible(), false);
        // Re-tapping selected History returns to list top predictably.
        await page.evaluate(() => window.scrollTo(0, 300));
        await page.locator('#navHistoryItem').click();
        await wait(150);
        assert.ok(await page.evaluate(() => window.scrollY) <= 2);
        // Browser Back closes History and restores the previous root; Forward reopens it.
        await page.goBack();
        await page.waitForSelector('#activitiesScreen', { state: 'hidden' });
        assert.equal(await page.locator('#view-analytics').evaluate((el) => el.classList.contains('active')), true, 'browser Back restores originating root');
        assert.equal(await page.locator('.bottom-nav [data-target="analytics"]').getAttribute('aria-current'), 'page');
        await page.goForward();
        await page.waitForSelector('#activitiesScreen', { state: 'visible' });
        assert.equal(await page.locator('#navHistoryItem').getAttribute('aria-current'), 'page');
        // Android Back and Home tab return; tab scroll position is preserved.
        await page.evaluate(() => window.__onAndroidBack());
        await page.waitForSelector('#activitiesScreen', { state: 'hidden' });
        await page.locator('.bottom-nav [data-target="home"]').click();
        await page.waitForSelector('.dsh-home');
        await wait(200);
        const returned = await page.evaluate(() => window.scrollY);
        assert.ok(Math.abs(returned - homeScroll) <= 4, `Home scroll restored (${returned} vs ${homeScroll})`);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    });

    await check('Home restoration: quick logging shortcuts, classic modules/customisation and alternative workout chooser work in New', async () => {
      const { context, page, errors } = await openState({ width: 390, height: 844 });
      try {
        const quick = (await page.locator('.dsh-quick-actions .dsh-quick-chip').allInnerTexts()).map((t) => t.trim());
        for (const label of ['Log weigh-in', 'Daily check-in', 'Empty workout', 'Log activity', 'Log past']) assert.ok(quick.includes(label), `quick action ${label}`);
        assert.ok((await page.locator('.dsh-quick-actions .dsh-quick-chip--active').innerText()).includes('Fasting'), 'live fast status preserved on Home');
        await page.locator('.dsh-quick-actions [data-action="open-bw-sheet"]').click();
        await page.waitForSelector('#bwSheet.active');
        await page.locator('#bwSheet [data-action="close-bw-sheet"], #bwSheet .sheet-close-btn').first().click();
        await page.waitForFunction(() => !document.getElementById('bwSheet')?.classList.contains('active'));
        await page.locator('.dsh-hero [data-action="open-program-workout-picker"]').click();
        await page.waitForSelector('#programWorkoutPicker.active');
        assert.match(await txt(page, '#programWorkoutPicker'), /Choose|Start empty workout|workout/i);
        await page.locator('#programWorkoutPicker [data-action="close-program-workout-picker"]').first().click();
        await page.waitForFunction(() => !document.getElementById('programWorkoutPicker')?.classList.contains('active'));
        await page.locator('#dshLegacyModules summary').click();
        await wait(160);
        assert.ok(await page.locator('#dshLegacyModulesMount #homeModules .home-module').count() >= 4, 'classic Home modules remain available');
        assert.ok(await page.locator('#dshLegacyModulesMount .home-module--recentActivity, #dshLegacyModulesMount .home-module--recentPRs, #dshLegacyModulesMount .home-module--muscleMap').count() >= 1);
        await page.locator('.dsh-home-more__head [data-action="open-customize"][data-surface="home"]').click();
        await page.waitForSelector('#customizeSheet.active');
        assert.ok(await page.locator('#customizeSheet [data-action="reset-customize"]').count() >= 1);
        await page.locator('#customizeSheet [data-action="close-customize"]').first().click();
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    });

    await check('Analytics depth restored: full Progress hub, weekly/monthly/year reviews and legacy detailed reports open inside New with persistent nav and Back', async () => {
      const { context, page, errors } = await openState({ width: 1440, height: 900 });
      try {
        await page.locator('.bottom-nav [data-target="analytics"]').click();
        await page.waitForSelector('.dsh-analytics');
        await wait(300);
        // Full Progress hub / reports bands.
        await page.locator('.dsh-report-links [data-dsh-action="open-reports-hub"]').click();
        await wait(550);
        assert.equal(await page.locator('#view-analytics').getAttribute('data-dsh-next'), 'legacy');
        assert.equal(await page.locator('#analytics-hub.active').isVisible(), true);
        assert.ok(await page.locator('#analytics-hub .pg-band, #analytics-hub .pg-summary').count() >= 3, 'old Progress bands render inside New');
        assert.ok(await page.locator('#analytics-hub [data-action="share-progress"]').count() >= 1, 'report sharing preserved');
        assert.equal(await page.locator('.bottom-nav [data-target="analytics"]').getAttribute('aria-current'), 'page');
        assert.equal(await page.locator('.bottom-nav').isVisible(), true);
        assert.match(await txt(page, '#view-analytics .subview-back-btn:visible'), /Back to Analytics/);
        await page.locator('#view-analytics .subview-back-btn:visible').click();
        await page.waitForSelector('.dsh-analytics');
        await wait(350);
        // Reviews: actual Week / Month / Year screens, not a generic Consistency substitute.
        const reviews = [
          ['weekly-review', 'analytics-weekly-review', /week in review|week/i],
          ['monthly-report', 'analytics-weekly-review', /month|12 months|review/i],
          ['year-review', 'analytics-weekly-review', /year|best month|PR/i],
        ];
        for (const [context, sectionId, pattern] of reviews) {
          await page.locator(`.dsh-report-links [data-context="${context}"]`).click();
          await wait(500);
          assert.equal(await page.locator(`#${sectionId}.active`).isVisible(), true, `${context} opens its real review section`);
          assert.equal(await page.locator('.dsh-analytics').isVisible(), false);
          assert.match(await txt(page, `#${sectionId}`), pattern);
          assert.equal(await page.locator('.bottom-nav').isVisible(), true, `${context} keeps bottom navigation`);
          await page.locator('#view-analytics .subview-back-btn:visible').click();
          await page.waitForSelector('.dsh-analytics');
          await wait(300);
        }
        // Detailed reports across all analytical domains.
        // Use the public UI. Injecting synthetic buttons here hides broken or
        // missing entry points even when the destination renderer still works.
        const contexts = [
          ['strength', 'strength', 'analytics-strength'],
          ['strength', 'strength_pr', 'analytics-strength'],
          ['strength', 'strength-volume', 'analytics-strength-volume'],
          ['strength', 'strength', 'analytics-strength-entity', 'exercise'],
          ['strength', 'muscle-load', 'analytics-muscle-load'],
          ['strength', 'set-effort', 'analytics-set-effort'],
          ['running', 'running', 'analytics-running'],
          ['running', 'running', 'analytics-running-metric', 'running-metric'],
          ['running', 'run-performance', 'analytics-run-performance'],
          ['running', 'projections', 'analytics-projections'],
          ['recovery', 'recovery', 'analytics-recovery'],
          ['recovery', 'recovery', 'analytics-recovery-metric', 'recovery-metric'],
          ['recovery', 'recovery-metrics', 'analytics-recovery-metrics'],
          ['recovery', 'recovery-performance', 'analytics-recovery-performance'],
          ['load', 'training-load', 'analytics-training-load'],
          ['body', 'bodyweight', 'analytics-bodyweight'],
          ['body', 'measures', 'analytics-measures'],
          ['body', 'fasting', 'analytics-fasting'],
        ];
        for (const [area, context, sectionId, child] of contexts) {
          await revealAreas(page);
          await page.locator(`[data-dsh-action="area"][data-area="${area}"]`).click();
          await page.locator('[data-dsh-action="jump-reports"]').click();
          await page.locator(`.dsh-report-links [data-context="${context}"]`).click();
          if (child === 'exercise') await page.locator('#analytics-strength [data-an-tab="stats"]').click();
          if (child) {
            await page.locator(`#view-analytics [data-context="${child}"][data-entity]:visible`).first().click({ timeout: 8000 });
          }
          await wait(380);
          assert.equal(await page.locator(`#${sectionId}.active`).isVisible(), true, `${context} renders its full canonical section #${sectionId}`);
          assert.equal(await page.locator('.bottom-nav').isVisible(), true, `${context} keeps persistent bottom nav`);
          assert.equal(await page.locator('.bottom-nav [data-target="analytics"]').getAttribute('aria-current'), 'page');
          await page.locator('#view-analytics .subview-back-btn:visible').click();
          if (child) {
            await page.waitForSelector(`#analytics-${context}.active`);
            await page.locator('#view-analytics .subview-back-btn:visible').click();
          }
          await page.waitForSelector('.dsh-analytics');
          await wait(250);
        }
        // Body-specific handlers (weight log, measures/photos) also open from Settings Profile into New.
        await page.locator('.bottom-nav [data-target="home"]').click();
        await page.waitForSelector('.dsh-home');
        await wait(180);
        await page.locator('.dsh-header [data-action="open-settings"]').first().click();
        await page.waitForSelector('#settingsOverlay.active');
        await page.waitForTimeout(200);
        const profileEntry = page.locator('#settingsOverlay [data-action="open-settings-profile"]').first();
        if (await profileEntry.count()) await profileEntry.click();
        await page.waitForSelector('#settingsProfilePanel.active');
        await page.locator('#settingsProfilePanel [data-action="open-analytics"][data-context="bodyweight"]').first().click();
        await page.waitForSelector('#analytics-bodyweight.active');
        assert.equal(await page.locator('.dsh-analytics').isVisible(), false);
        assert.equal(await page.locator('.bottom-nav').isVisible(), true);
        await page.locator('#view-analytics .subview-back-btn:visible').click();
        await page.waitForSelector('.dsh-home');
        assert.equal(await page.locator('#view-home').evaluate((el) => el.classList.contains('active')), true, 'Back restores the originating Home root');
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    });

    await check('All nine Analytics categories stay readable at 320 and desktop: full-width controls, wrapped point buttons, no clipped labels or horizontal overflow', async () => {
      const areas = ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'];
      for (const width of [320, 1440]) {
        const { context, page, errors } = await openState({ width, height: width === 320 ? 844 : 900 });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics');
          await wait(280);
          for (const area of areas) {
            if (width <= 900) await revealAreas(page);
            await page.locator(`[data-dsh-action="area"][data-area="${area}"]`).click();
            await wait(220);
            const info = await page.evaluate(() => {
              const root = document.querySelector('.dsh-analytics');
              const xstrip = document.querySelector('.dsh-chart-x');
              const xbuttons = xstrip ? [...xstrip.querySelectorAll('.dsh-xbtn')] : [];
              const xr = xstrip?.getBoundingClientRect();
              const range = document.querySelector('.dsh-range-bar');
              const controls = [...document.querySelectorAll('.dsh-controls .dsh-select-label')];
              return {
                selected: root?.dataset.selectedArea,
                overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                rangeScroll: range ? range.scrollWidth - range.clientWidth : 0,
                xstripScroll: xstrip ? xstrip.scrollWidth - xstrip.clientWidth : 0,
                xbuttonsOutside: xr ? xbuttons.filter((button) => {
                  const rect = button.getBoundingClientRect();
                  return rect.left < xr.left - 1 || rect.right > xr.right + 1 || rect.top < xr.top - 1 || rect.bottom > xr.bottom + 1;
                }).length : 0,
                labels: controls.map((label) => ({
                  text: (label.textContent || '').trim().slice(0, 24),
                  width: Math.round(label.getBoundingClientRect().width),
                  fits: label.scrollWidth <= label.clientWidth + 1,
                })),
                reportLinks: [...document.querySelectorAll('.dsh-report-links button')].length,
                chart: !!document.querySelector('.dsh-chart-svg, .dsh-chart .dsh-empty'),
                hero: !!document.querySelector('.dsh-area-hero .dsh-hero-value'),
                tabsInside: [...document.querySelectorAll('#dshAreas .dsh-area-tab')].every((tab) => {
                  const rect = tab.getBoundingClientRect();
                  return rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1;
                }),
              };
            });
            assert.equal(info.selected, area, `${width}: ${area} selected`);
            assert.equal(info.overflow, 0, `${width}: ${area} no horizontal overflow`);
            assert.equal(info.rangeScroll, 0, `${width}: ${area} range control fits`);
            assert.equal(info.xstripScroll, 0, `${width}: ${area} point strip does not hide points`);
            assert.equal(info.xbuttonsOutside, 0, `${width}: ${area} point buttons stay inside the strip`);
            assert.equal(info.tabsInside, true, `${width}: ${area} category tabs stay inside the viewport`);
            assert.equal(info.hero, true, `${width}: ${area} hero rendered`);
            assert.ok(info.chart, `${width}: ${area} chart or explicit empty state rendered`);
            assert.ok(info.reportLinks >= 3, `${width}: ${area} report links present`);
            for (const label of info.labels) {
              assert.ok(label.fits, `${width}: ${area} control label fits (${label.text})`);
              if (width === 320 && area === 'recovery') assert.ok(label.width >= 240, `${width}: recovery metric control uses the full row (${label.width})`);
            }
          }
          if (width === 1440) {
            await revealAreas(page);
            await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
            await wait(220);
            const zoom = await page.evaluate(() => {
              const vw = document.documentElement.clientWidth;
              const tabs = [...document.querySelectorAll('#dshAreas .dsh-area-tab')];
              return {
                overflow: document.documentElement.scrollWidth - vw,
                clipped: tabs.filter((tab) => {
                  const rect = tab.getBoundingClientRect();
                  return rect.left < -1 || rect.right > vw + 1 || tab.scrollWidth > tab.clientWidth + 2;
                }).length,
              };
            });
            assert.equal(zoom.overflow, 0);
            assert.equal(zoom.clipped, 0);
          }
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
    });

    await check('R2 missing-data UI: empty categories, unknown duration and recorded zeros agree across hero, comparison, chart, selected point and detail dialog', async () => {
      const clearTraining = (state) => {
        state.weeks = {}; state.manualActivities = [];
        state.bodyWeightLog = []; state.bodyMeasurements = []; state.wellnessLog = [];
        state.garmin = { configured: false, connected: false, daily: {}, activities: {}, fieldStatus: {} };
        state.healthConnect = {};
        state.prGoals = {}; state.strengthGoals = [];
      };
      // Empty state across all nine categories: explicit absence, never zero and never the old generic gap wording.
      {
        const { context, page, errors } = await openState({
          width: 390, height: 844,
          mutate: (state) => {
            clearTraining(state);
            Object.assign(state, { customPrograms: [], activations: [], activeProgramId: null, activeActivationId: null });
          },
        });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics'); await wait(280);
          const areas = ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'];
          for (const area of areas) {
            await revealAreas(page);
            await page.locator(`[data-dsh-action="area"][data-area="${area}"]`).click();
            await wait(220);
            const text = (await txt(page, '.dsh-analytics')).replace(/\s+/g, ' ');
            const hero = await txt(page, '.dsh-hero-value');
            assert.match(hero, /^No /, `${area}: empty hero states absence (${hero})`);
            assert.doesNotMatch(hero, /\b0\b|%/, `${area}: empty hero never claims zero`);
            assert.doesNotMatch(text, /gap, not zero/i, `${area}: old generic gap wording removed`);
            if (area !== 'strength') {
              assert.match(text, /No |Not enough /, `${area}: explicit missing data copy present`);
            }
            assert.equal(await overflow(page), 0, `${area}: empty state has no horizontal overflow`);
          }
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
      // Unknown duration: chart, selected point and detail dialog carry the same explicit reason.
      {
        const { context, page, errors } = await openState({
          width: 390, height: 844,
          mutate: (state) => {
            clearTraining(state);
            const base = { source: 'manual', createdAt: '2026-12-22T18:00:00.000Z', updatedAt: '2026-12-22T18:00:00.000Z', notes: '', label: '', plannedRef: null, startTime: null, distanceM: null, intensity: null };
            state.manualActivities = [
              { ...base, id: 'r2-no-duration-f45', activityType: 'functional', localDate: '2026-12-22', durationSec: 0, rpe: 8 },
              { ...base, id: 'r2-no-duration-moto', activityType: 'motocross', localDate: '2026-12-23', durationSec: 0, rpe: null },
              { ...base, id: 'r2-no-duration-run', activityType: 'running', localDate: '2026-12-24', durationSec: 0, rpe: null, distanceM: 5000 },
            ];
          },
        });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics'); await wait(320);
          assert.equal(await txt(page, '.dsh-hero-value'), 'Duration unknown');
          assert.match(await txt(page, '.dsh-change'), /Recorded duration unknown in this period/);
          const emptyChart = await txt(page, '.dsh-chart .dsh-empty');
          assert.match(emptyChart, /no duration|unknown/i);
          await page.locator('.dsh-xbtn', { hasText: '20 Dec' }).click();
          await wait(220);
          const readoutValue = await txt(page, '.dsh-readout__value');
          assert.equal(readoutValue, 'Duration unknown for 3 recorded sessions');
          assert.doesNotMatch(readoutValue, /0 min|gap, not zero/);
          await page.locator('.dsh-chart-actions [data-dsh-action="drilldown"]').click();
          await page.waitForSelector('#dshDialog[open]');
          const dialog = (await txt(page, '#dshDialog')).replace(/\s+/g, ' ');
          assert.match(dialog, /What this point means/);
          assert.match(dialog, /Duration unknown for 3 recorded sessions — no training time claimed/);
          assert.match(dialog, /Duration unknown for 3 recorded sessions/);
          assert.doesNotMatch(dialog, /gap, not zero/i);
          await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
      // Recorded zero adherence (due sessions exist, none logged) remains 0%, not "no due sessions" or a gap.
      {
        const { context, page, errors } = await openState({
          width: 1440, height: 900,
          mutate: (state) => { state.weeks = {}; state.manualActivities = []; state.bodyWeightLog = []; state.bodyMeasurements = []; state.wellnessLog = []; },
        });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics'); await wait(300);
          await page.locator('[data-dsh-action="area"][data-area="consistency"]').click();
          await wait(260);
          await page.locator('[data-dsh-change="range-weeks"]').selectOption('4w');
          await wait(320);
          assert.equal(await txt(page, '.dsh-hero-value'), '0%');
          assert.equal(await txt(page, '.dsh-readout__value'), '0% adherence');
          assert.ok(await page.locator('.dsh-chart-svg').count() >= 1, '0% adherence is plotted as recorded data');
          assert.match(await txt(page, '[data-dsh-action="drilldown"]'), /Open period detail/);
          await page.locator('.dsh-chart-actions [data-dsh-action="drilldown"]').click();
          await page.waitForSelector('#dshDialog[open]');
          const dialog = (await txt(page, '#dshDialog')).replace(/\s+/g, ' ');
          assert.match(dialog, /0 of \d+ due planned sessions logged \(0%\)/);
          assert.doesNotMatch(dialog, /gap, not zero/i);
          await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
      // Missing body observations stay missing while a separate tape measurement remains visible.
      {
        const { context, page, errors } = await openState({
          width: 390, height: 844,
          mutate: (state) => {
            clearTraining(state);
            state.bodyMeasurements = [{ date: '2026-12-17', waist: 80 }];
          },
        });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics'); await wait(280);
          await revealAreas(page);
          await page.locator('[data-dsh-action="area"][data-area="body"]').click();
          await wait(240);
          assert.equal(await txt(page, '.dsh-hero-value'), 'No weigh-ins');
          assert.match(await txt(page, '.dsh-chart .dsh-empty'), /No weigh-ins recorded in this range/);
          assert.match(await txt(page, '.dsh-analytics'), /tape site/i);
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
    });

    await check('R3 category picker accessibility: real 200% text enlargement with compact reflow, meaningful names, keyboard navigation, Escape focus return and 44px targets', async () => {
      for (const width of [390, 320]) {
        const { context, page, errors } = await openState({ width, height: 844 });
        try {
          await page.locator('.bottom-nav [data-target="analytics"]').click();
          await page.waitForSelector('.dsh-analytics'); await wait(280);
          const picker = page.locator('.dsh-picker');
          assert.equal(await picker.isVisible(), true, `${width}: compact picker is available`);
          assert.match(await picker.getAttribute('aria-label'), /Change analytics category, Overview/);
          assert.ok((await picker.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) >= 23.5, `${width}: picker starts at normal heading size`);
          // Normal text keeps the compact 3-column picker on 390; 320 also remains compact.
          await picker.click(); await wait(180);
          const normal = await page.evaluate(() => {
            const nav = document.querySelector('#dshAreas');
            const tabs = [...nav.querySelectorAll('.dsh-area-tab')];
            const rects = tabs.map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: r.width, h: r.height }; });
            return {
              cols: new Set(rects.map((r) => r.x)).size,
              rows: new Set(rects.map((r) => r.y)).size,
              font: parseFloat(getComputedStyle(tabs[0]).fontSize),
              short: rects.filter((r) => r.w < 43.5 || r.h < 43.5).length,
            };
          });
          assert.equal(normal.cols, 3, `${width}: normal text keeps 3 compact columns`);
          assert.equal(normal.rows, Math.ceil(9 / normal.cols), `${width}: all nine categories present normally`);
          assert.ok(normal.font >= 12.5 && normal.font <= 13, `${width}: normal tab text is compact (${normal.font}px)`);
          assert.equal(normal.short, 0, `${width}: normal category targets >=44px`);
          await page.keyboard.press('Escape');
          assert.equal(await picker.getAttribute('aria-expanded'), 'false');
          assert.ok(await picker.evaluate((el) => document.activeElement === el), `${width}: Escape returns focus to picker`);
          // True 200% text: no viewport cap; grid reflows 2 columns at 390 and 1 at 320.
          await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
          await wait(260);
          const pickerFont = await picker.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
          const pickerHeight = await picker.evaluate((el) => el.getBoundingClientRect().height);
          assert.ok(pickerFont >= 47.5, `${width}: picker text truly enlarges to 200% (${pickerFont}px)`);
          assert.ok(pickerHeight >= 43.5, `${width}: picker target >=44px at 200%`);
          // Keyboard: Enter/ArrowDown opens and focuses the current tab; arrows/Home/End move; Escape returns.
          await picker.focus();
          await page.keyboard.press('ArrowDown'); await wait(120);
          assert.equal(await picker.getAttribute('aria-expanded'), 'true');
          const activeLabel = () => page.evaluate(() => ({
            text: document.activeElement?.textContent?.trim() || '',
            aria: document.activeElement?.getAttribute('aria-label') || '',
            cls: document.activeElement?.className || '',
          }));
          let active = await activeLabel();
          assert.match(active.cls, /dsh-area-tab/, `${width}: opening picker moves focus into category list`);
          assert.match(active.aria, /^Overview analytics/);
          await page.keyboard.press('ArrowRight');
          active = await activeLabel();
          assert.match(active.aria, /^Strength analytics/);
          await page.keyboard.press('End');
          active = await activeLabel();
          assert.match(active.aria, /^Consistency analytics/);
          await page.keyboard.press('Home');
          active = await activeLabel();
          assert.match(active.aria, /^Overview analytics/);
          await page.keyboard.press('Escape');
          assert.equal(await picker.getAttribute('aria-expanded'), 'false');
          assert.ok(await picker.evaluate((el) => document.activeElement === el), `${width}: Escape returns focus to picker after arrow navigation`);
          // Reopen with ArrowDown, move to Strength and activate with Enter; focus returns to the mobile picker.
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('ArrowRight');
          await page.keyboard.press('Enter'); await wait(300);
          assert.equal(await page.locator('.dsh-analytics').getAttribute('data-selected-area'), 'strength');
          assert.equal(await picker.getAttribute('aria-expanded'), 'false');
          assert.match(await picker.getAttribute('aria-label'), /Strength/);
          assert.ok(await picker.evaluate((el) => document.activeElement === el), `${width}: selecting a category returns focus to picker`);
          await picker.click(); await wait(180);
          const zoomed = await page.evaluate(() => {
            const nav = document.querySelector('#dshAreas');
            const tabs = [...nav.querySelectorAll('.dsh-area-tab')];
            const rects = tabs.map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: r.width, h: r.height }; });
            const vw = document.documentElement.clientWidth;
            return {
              cols: new Set(rects.map((r) => r.x)).size,
              rows: new Set(rects.map((r) => r.y)).size,
              font: parseFloat(getComputedStyle(tabs[0]).fontSize),
              short: rects.filter((r) => r.w < 43.5 || r.h < 43.5).length,
              clipped: tabs.filter((el) => el.scrollWidth > el.clientWidth + 2).length,
              outside: rects.filter((r) => r.x < -1 || r.x + r.w > vw + 1).length,
              names: tabs.map((el) => el.getAttribute('aria-label') || ''),
              current: tabs.filter((el) => el.getAttribute('aria-current') === 'page').map((el) => el.getAttribute('aria-label')),
              overflow: document.documentElement.scrollWidth - vw,
              navLabel: nav.getAttribute('aria-label'),
            };
          });
          const expectedCols = width === 390 ? 2 : 1;
          assert.equal(zoomed.overflow, 0, `${width}: 200% no horizontal overflow`);
          assert.equal(zoomed.cols, expectedCols, `${width}: 200% reflows to ${expectedCols} readable column(s)`);
          assert.equal(zoomed.rows, Math.ceil(9 / expectedCols), `${width}: all nine categories remain available at 200%`);
          assert.ok(zoomed.font >= 24.9, `${width}: category text truly enlarges to 200% (${zoomed.font}px)`);
          assert.equal(zoomed.short, 0, `${width}: 200% category targets >=44px`);
          assert.equal(zoomed.clipped, 0, `${width}: 200% labels are not clipped`);
          assert.equal(zoomed.outside, 0, `${width}: 200% categories stay inside viewport`);
          assert.equal(zoomed.names.length, 9);
          assert.ok(zoomed.names.every((name) => /analytics/.test(name)), `${width}: every category has a meaningful accessible name`);
          assert.deepEqual(zoomed.current, ['Strength analytics, current category'], `${width}: one current category is named`);
          assert.equal(zoomed.navLabel, 'Analytics areas');
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
    });
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) {
    console.error(`\nAthlete Dashboard 0.42.1 remediation browser check FAILED — ${failures.length} failed, ${checks} passed.`);
    process.exitCode = 1;
  } else {
    console.log(`\nAthlete Dashboard 0.42.1 remediation browser check PASSED — ${checks} checks.`);
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
