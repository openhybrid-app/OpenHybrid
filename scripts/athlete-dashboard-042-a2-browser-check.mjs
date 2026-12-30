// =============================================================================
// OpenHybrid 0.42 Phase A.2/A.3 — isolated preview browser verification
// -----------------------------------------------------------------------------
// Real-Chromium assertions through visible UI only. Updated for the A.3 review
// corrections (canonical strength accounting, previous-period chart series,
// compact Today/Analytics hierarchy, five-item preferred nav + four-tab
// alternative, History filter/search URL persistence) while retaining the
// original scenario, navigation, accessibility, responsive, isolation and
// zero-storage/network coverage. Synthetic data only.
//
//   node scripts/athlete-dashboard-042-a2-browser-check.mjs
// =============================================================================
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW_PATH = 'prototype/athlete-dashboard-0.42-a2/';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};
const A2_SCENARIOS = ['experienced', 'partial', 'empty', 'stale', 'planning', 'unrated', 'active', 'reduced', 'disabled', 'noplan', 'rest', 'missed', 'golden'];

function startServer() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        if (!rel || url.pathname.endsWith('/')) rel = `${rel}index.html`;
        const file = path.resolve(ROOT, rel);
        if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe path');
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}/${PREVIEW_PATH}`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.__a2Writes = 0;
    const block = (proto) => {
      for (const method of ['setItem', 'removeItem', 'clear']) {
        const original = proto[method];
        proto[method] = function patchedStorageWrite(...args) {
          window.__a2Writes += 1;
          throw new Error(`Device storage write blocked in preview: ${method}`);
        };
        void original;
      }
    };
    block(Storage.prototype);
    const originalOpen = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...args) => { window.__a2Writes += 1; throw new Error('IndexedDB open blocked in preview'); };
    void originalOpen;
  });
  const page = await context.newPage();
  const errors = [];
  const externalRequests = [];
  let label = 'boot';
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`${label}: console ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`${label}: pageerror ${error.message}`));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname) && !['data:', 'blob:'].includes(url.protocol)) externalRequests.push(request.url());
  });

  const go = async (query = '', { width = 1440, height = 900 } = {}) => {
    label = query || 'empty-query';
    await page.setViewportSize({ width, height });
    await page.goto(`${base}?embed=1${query ? `&${query}` : ''}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(80);
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const txt = async (selector) => ((await page.locator(selector).first().textContent()) || '').replace(/\s+/g, ' ').trim();
  const visibleTxt = async (selector) => ((await page.locator(selector).first().innerText()) || '').replace(/\s+/g, ' ').trim();
  const sheetOpen = () => page.locator('#adSheet').evaluate((dialog) => dialog.open);
  const closeSheetByButton = async () => {
    await page.locator('#adSheet [data-action="close-sheet"]').first().click();
    await page.waitForTimeout(180);
  };
  const wait = (ms = 140) => page.waitForTimeout(ms);
  const noBadNumbers = async (contextLabel) => {
    const body = await page.locator('#adRoot').innerText();
    assert.equal(/NaN|Infinity|undefined|null%/.test(body), false, `${contextLabel}: no NaN/Infinity/undefined text`);
  };
  const openArea = async (areaName) => {
    await page.locator(`.ad-area-tab[data-area="${areaName}"]`).click();
    await wait(220);
  };
  const openDetails = async (selector) => {
    const details = page.locator(selector).first();
    if (await details.count()) {
      const isOpen = await details.evaluate((node) => node.hasAttribute('open'));
      if (!isOpen) await details.locator('summary').first().click();
      await wait(80);
    }
  };
  const checked = [];
  const check = async (name, fn) => {
    await fn();
    checked.push(name);
    console.log(`ok ${String(checked.length).padStart(2, '0')} — ${name}`);
  };

  // ── 1. Matrix load ─────────────────────────────────────────────────────────
  await check('all 13 preview scenarios load Today + Analytics + History with zero console/page errors and no bad numbers', async () => {
    for (const scenario of A2_SCENARIOS) {
      await go(`scenario=${scenario}`);
      assert.equal(await page.locator('.ad-app').isVisible(), true, `${scenario} app visible`);
      assert.equal(await page.locator('.ad-brief').count(), 1, `${scenario} brief present`);
      assert.equal(await page.locator('#adContent').innerText().then((text) => text.length > 80), true, `${scenario} Today content non-empty`);
      await noBadNumbers(`${scenario}/today`);
      await go(`scenario=${scenario}&screen=analytics&range=12w`);
      assert.equal(await page.locator('.ad-area-tab').count(), 9, `${scenario} nine areas`);
      assert.equal(await page.locator('.ad-analytics').count(), 1);
      await noBadNumbers(`${scenario}/analytics`);
    }
    for (const scenario of ['experienced', 'planning', 'missed', 'active', 'golden']) {
      await go(`scenario=${scenario}&screen=history`);
      assert.equal(await page.locator('#adHistoryTitle').count(), 1, `${scenario} history loads`);
    }
    assert.deepEqual(errors, [], `no runtime/console errors during matrix load: ${errors.join(' | ')}`);
  });

  // ── 2. Today styles, artwork, brief, readiness, strip ─────────────────────
  await check('Today: five-item nav, contextual hero art, compact Brief, Today/28-day readiness columns, seven-day strip and cards', async () => {
    await go();
    assert.equal(await page.locator('.ad-nav[data-nav-option="five"] .ad-nav__btn').count(), 5);
    assert.equal(await page.locator('.ad-hero').getAttribute('data-art-topic'), 'strength');
    assert.equal(await page.locator('.ad-hero__art').getAttribute('data-artwork-topic'), 'strength');
    assert.match(await page.locator('.ad-hero__art').getAttribute('aria-label'), /Strength workout illustration/);
    assert.equal(await page.locator('.ad-hero__art rect').count() >= 4, true, 'barbell artwork uses rect plates/bar');
    assert.equal(await page.locator('.ad-hero--athletic').count(), 0);
    const briefText = await txt('.ad-brief');
    assert.match(briefText, /Training Brief.*Barbell Bench Press · 4 × 5.*Why this brief/i);
    assert.match(briefText, /Readiness 82 \/ 100/i);
    assert.match(briefText, /Hybrid Build 8 · Week 5 of 8 · Build/i);
    assert.match(briefText, /Next: Lower A · 31 Dec/i);
    assert.match(briefText, /Programme.*Reminders/i);
    const readinessText = await txt('[data-readiness-panel]');
    assert.match(readinessText, /Readiness.*Updated today · Garmin Connect · high confidence/i);
    assert.match(readinessText, /TODAY.*28-DAY BASELINE/i);
    assert.match(readinessText, /Sleep\s*7h 48m\s*7h 51m/i);
    assert.match(readinessText, /HRV\s*68 ms\s*66 ms/i);
    assert.match(readinessText, /Resting heart rate\s*49 bpm\s*49 bpm/i);
    assert.equal(await page.locator('.ad-week-strip .ad-day').count(), 7);
    assert.equal(await page.locator('.ad-week-strip .ad-day.is-today').count(), 0, 'strip is completed days only, excludes today');
    assert.equal(await page.locator('.ad-metrics .ad-metric').count(), 3);
    assert.match(await txt('.ad-metrics'), /1,455/);
    await noBadNumbers('today');
  });

  // ── 3. Customise: nav proposals, artwork, themes, accents, indicators/cards
  await check('Personalise: five-item preferred + four-tab alternative, Today styles/artwork, themes/accents, indicators/cards in memory only', async () => {
    await go();
    await page.locator('[data-action="open-customise"]').first().click(); await wait();
    assert.equal(await sheetOpen(), true);
    assert.match(await txt('#adSheet'), /Appearance/i);
    assert.match(await txt('#adSheet'), /Navigation & Today composition/i);
    await page.locator('#adSheet [data-action="set-nav-style"][data-value="four"]').click(); await wait();
    assert.equal(await page.locator('.ad-nav[data-nav-option="four"] .ad-nav__btn').count(), 4, 'four primary tabs');
    assert.equal((await page.locator('.ad-nav[data-nav-option="four"] .ad-nav__btn').nth(2).textContent()).trim(), 'Analytics', 'Analytics is the Progress label in the four-tab option');
    assert.equal(await page.locator('.ad-header .ad-history-btn').isVisible(), true, 'prominent History action');
    assert.equal(await page.locator('.ad-settings-gear').isVisible(), true, 'Settings gear remains');
    await page.locator('#adSheet [data-action="set-nav-style"][data-value="five"]').click(); await wait();
    assert.equal(await page.locator('.ad-nav[data-nav-option="five"] .ad-nav__btn').count(), 5, 'five-item preferred option');
    await page.locator('#adSheet [data-action="set-artwork"][data-value="off"]').click(); await wait();
    assert.equal(await page.locator('#adSheet').evaluate((d) => d.open), true, 'sheet stays open through setting changes');
    await closeSheetByButton();
    assert.equal(await page.locator('.ad-hero__art').count(), 0, 'artwork off applied to Today');

    // Styles via Personalise sheet (Performance / Athletic / Overview).
    await page.locator('[data-action="open-customise"]').first().click(); await wait();
    await page.locator('#adSheet [data-action="set-artwork"][data-value="on"]').click(); await wait();
    await page.locator('#adSheet [data-action="set-today-style"][data-value="overview"]').click(); await wait();
    await closeSheetByButton();
    assert.equal(await page.locator('.ad-today').getAttribute('data-today-style'), 'overview');
    assert.equal(await page.locator('.ad-hero__art').count(), 0, 'Overview style is text-led without hero art');
    assert.match(await txt('.ad-hero'), /Upper A/);
    await page.locator('[data-action="open-customise"]').first().click(); await wait();
    await page.locator('#adSheet [data-action="set-today-style"][data-value="athletic"]').click(); await wait();
    await closeSheetByButton();
    assert.equal(await page.locator('.ad-today').getAttribute('data-today-style'), 'athletic');
    assert.equal(await page.locator('.ad-hero__stats').isVisible(), true);
    assert.match(await txt('.ad-hero__stats'), /Readiness.*Last 7 days.*Phase/i);
    await page.locator('[data-action="open-customise"]').first().click(); await wait();
    await page.locator('#adSheet [data-action="set-today-style"][data-value="performance"]').click(); await wait();
    await closeSheetByButton();
    assert.equal(await page.locator('.ad-today').getAttribute('data-today-style'), 'performance');

    // Theme + accent from the Personalise sheet.
    await page.locator('[data-action="open-customise"]').first().click(); await wait();
    await page.locator('#adSheet [data-action="set-theme"][data-value="light"]').click(); await wait();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    assert.equal(await page.locator('.ad-app').getAttribute('data-theme'), 'light');
    await page.locator('#adSheet [data-action="set-accent"][data-value="custom"]').click(); await wait();
    const hexInput = page.locator('#adCustomHex');
    await hexInput.fill('not-a-colour'); await page.locator('#adSheet [data-action="apply-custom-accent"]').click(); await wait(80);
    assert.equal(await hexInput.getAttribute('aria-invalid'), 'true', 'invalid custom hex is refused');
    await hexInput.fill('#ff5500'); await page.locator('#adSheet [data-action="apply-custom-accent"]').click(); await wait();
    assert.equal(await page.locator('#adSheet').evaluate((d) => d.open), true);

    // Configurable indicators: hide first, add another, verify counts/list.
    const initialIndicatorRows = await page.locator('#adSheet .ad-indicator-row').count();
    await page.locator('#adSheet .ad-indicator-row input[type="checkbox"]').first().uncheck(); await wait();
    assert.equal(await page.locator('#adSheet .ad-indicator-row').first().innerText().then((text) => /hidden/i.test(text)), true);
    const addSelect = page.locator('#adIndicatorAdd');
    const optionValues = await addSelect.locator('option:not([disabled])').evaluateAll((options) => options.map((option) => option.value));
    assert.ok(optionValues.length > 0);
    await addSelect.selectOption(optionValues[0]);
    await page.locator('#adSheet [data-action="add-indicator"]').click(); await wait();
    assert.equal(await page.locator('#adSheet .ad-indicator-row').count(), initialIndicatorRows + 1);
    await page.locator('#adSheet [data-action="reset-performance"]').click(); await wait();
    assert.equal(await page.locator('#adSheet .ad-indicator-row').count(), initialIndicatorRows);

    // Optional Today card hide/restore.
    const recentCheckbox = page.locator('#adSheet [data-action="toggle-home-card"][data-id="recentActivity"]');
    await recentCheckbox.uncheck(); await wait();
    await closeSheetByButton();
    assert.equal(await page.locator('[data-module="recentActivity"]').count(), 0, 'hidden Today card disappears without deleting data');
    await page.locator('[data-action="open-customise"]').first().click(); await wait();
    await page.locator('#adSheet [data-action="reset-home-layout"]').click(); await wait();
    await closeSheetByButton();
    assert.equal(await page.locator('[data-module="recentActivity"]').count(), 1, 'restore default layout brings card back');
    await go();
  });

  // ── 4. Brief → Why sheet → Back, focus + scroll restoration ───────────────
  await check('Training Brief Why sheet: URL sheet state, visible provenance + technical disclosure, Back closes and restores scroll + focus', async () => {
    await go();
    const trigger = page.locator('.ad-brief [data-action="open-briefing"]').first();
    await trigger.scrollIntoViewIfNeeded();
    const yBefore = await page.evaluate(() => window.scrollY);
    await trigger.click(); await wait();
    assert.equal(await sheetOpen(), true);
    assert.match(await txt('#adSheet'), /Training Brief · why today/);
    assert.match(await txt('#adSheet'), /Why today looks like this/);
    assert.match(await txt('#adSheet'), /Programme target/);
    assert.match(await txt('#adSheet'), /AI \/ cloud\s*No AI service/i);
    assert.match(await txt('#adSheet'), /Technical provenance/);
    assert.doesNotMatch(await visibleTxt('#adSheet .ad-dialog__section'), /readiness-owners|\.js\b/i, 'normal Why view keeps engineering filenames inside technical disclosure');
    await openDetails('#adSheet .ad-technical');
    assert.match(await txt('#adSheet .ad-technical'), /locally|local readiness|deterministic/i);
    assert.match(page.url(), /sheet=why/);
    await page.goBack(); await wait(220);
    assert.equal(await sheetOpen(), false, 'browser Back closes the sheet');
    assert.equal(page.url().includes('sheet=why'), false);
    const scrollAfter = await page.evaluate(() => window.scrollY);
    assert.ok(Math.abs(scrollAfter - yBefore) <= 2, `scroll restored (${yBefore} → ${scrollAfter})`);
    const focusAction = await page.evaluate(() => document.activeElement?.dataset?.action || '');
    assert.equal(focusAction, 'open-briefing', 'focus returns to the triggering control');
  });

  await check('Readiness, Settings gear, Reminder entry, preserved Train/Plans sheets and Back', async () => {
    await go();
    await page.locator('[data-readiness-panel] [data-action="open-readiness"]').click(); await wait();
    assert.match(await txt('#adSheet'), /Scale, freshness & confidence/i);
    assert.match(await txt('#adSheet'), /Last provider sync.*2026-12-27 19:42.*Garmin Connect/i);
    assert.match(await txt('#adSheet'), /Missing or stale inputs/i);
    assert.match(await txt('#adSheet'), /diagnosis|not a diagnosis/i);
    await closeSheetByButton();

    await page.locator('.ad-settings-gear').click(); await wait();
    assert.match(await txt('#adSheet h2'), /Settings · unchanged in this preview/i);
    assert.match(await txt('#adSheet'), /Registry entries\s*87/i);
    assert.match(await txt('#adSheet'), /Categories/i);
    await closeSheetByButton();

    await page.locator('[data-action="notification-entry"]').first().click(); await wait();
    assert.match(await txt('#adSheet'), /Notification entry · local context/i);
    assert.match(await txt('#adSheet'), /No fake push permission request|no permission request/i);
    await page.goBack(); await wait(200);
    assert.equal(await sheetOpen(), false);

    await page.locator('.ad-nav__btn', { hasText: 'Train' }).first().click(); await wait();
    assert.match(await txt('#adSheet h2'), /Train · unchanged in this preview/i);
    assert.match(await txt('#adSheet'), /Active workout/i);
    await page.goBack(); await wait(200);
    await page.locator('.ad-nav__btn', { hasText: 'Plans' }).first().click(); await wait();
    assert.match(await txt('#adSheet h2'), /Plans · unchanged in this preview/i);
    assert.match(await txt('#adSheet'), /plan editor/i);
    await page.goBack(); await wait(200);
    assert.equal(await sheetOpen(), false);
  });

  // ── 5. A2 states ───────────────────────────────────────────────────────────
  await check('Preview states: active resume, reduced, disabled gates, no-plan, rest, missed, partial, stale, unrated, empty', async () => {
    await go('scenario=active');
    assert.match(await txt('.ad-hero .ad-cta'), /Resume workout/i);
    assert.equal(await page.locator('.ad-brief__actions [data-action="open-train"]').count(), 1);
    await page.locator('.ad-hero .ad-cta').click(); await wait();
    assert.match(await txt('#adSheet h2'), /Train · resume workout/i);
    assert.match(await txt('#adSheet'), /resume state offered|Workout return/i);
    await closeSheetByButton();

    await go('scenario=reduced');
    assert.match(await txt('.ad-brief'), /Reduced training.*returning from illness/i);
    assert.match(await txt('.ad-hero'), /Recovery day|today’s workout/i);
    assert.equal(await page.locator('.ad-hero').getAttribute('data-art-topic'), 'recovery');

    await go('scenario=disabled');
    assert.match(await txt('.ad-gate-notices'), /Feature modules off/i);
    assert.match(await txt('.ad-gate-notices'), /Running.*off/i);
    assert.match(await txt('.ad-gate-notices'), /Health & body.*off/i);
    assert.equal(await page.locator('[data-module="enduranceWeek"]').count(), 0);
    await go('scenario=disabled&screen=analytics&range=12w&area=running');
    assert.equal(await page.locator('[data-analytics-disabled]').count(), 1);
    assert.match(await txt('[data-analytics-disabled]'), /gated off.*Running module is off/i);
    assert.equal(await page.locator('.ad-area-tab.is-gated').count(), 3);
    await openArea('overview');
    assert.equal(await page.locator('[data-analytics-disabled]').count(), 0, 'non-gated overview still works');

    await go('scenario=noplan');
    assert.match(await txt('.ad-hero'), /No plan yet/i);
    assert.match(await txt('.ad-brief'), /No active plan/i);
    await go('scenario=rest');
    assert.match(await txt('.ad-hero'), /Recovery day/i);
    assert.match(await txt('.ad-brief'), /Rest day/i);
    await go('scenario=missed');
    assert.equal(await page.locator('.ad-day__state[data-state="missed"]').count(), 1);
    assert.equal(await page.locator('.ad-day__state[data-state="missed"]').textContent(), 'Miss');
    await go('scenario=stale');
    assert.match(await txt('[data-readiness-panel]'), /Stale|Not up to date/i);
    await go('scenario=partial');
    assert.match(await txt('[data-readiness-panel]'), /Baseline|No score/i);
    await go('scenario=unrated');
    assert.match(await txt('.ad-metrics'), /Effort unknown|unrated|Unknown/i);
    await go('scenario=empty');
    assert.match(await txt('.ad-hero'), /No plan yet/i);
    await go('scenario=empty&screen=analytics&range=7d');
    assert.match(await txt('.ad-analytics-area'), /No data in this range/i);
    assert.match(await txt('.ad-analytics-area'), /never replaced with zero/i);
    await go('scenario=planning&screen=history');
    await page.locator('[data-action="week-current"]').click(); await wait();
    assert.match(await txt('.ad-date-nav'), /Current week/i);
    await page.locator('[data-action="open-day"][data-date="2026-12-28"]').first().click(); await wait();
    const dayText = await txt('#adSheet');
    assert.match(dayText, /Planned vs recorded/i);
    assert.match(dayText, /Recorded sessions.*Morning walk/is);
    assert.match(dayText, /Planned sessions.*Upper A.*Planned/is);
    await closeSheetByButton();
  });

  // ── 6. History ─────────────────────────────────────────────────────────────
  await check('History: week semantics, planned vs recorded, filter/search URL persistence, week nav, day Back date/scroll/focus, activity detail', async () => {
    await go('screen=history');
    assert.match(await txt('.ad-date-nav'), /21 – 27 December 2026/);
    assert.equal(await page.locator('#adHistoryTitle').count(), 1);
    const historyList = page.locator('section[aria-labelledby="adHistoryTitle"] [data-action="open-activity"]');
    assert.equal(await historyList.count(), 6);

    const modFilter = page.locator('[data-action="set-week-filter"][data-filter="running"]');
    if (await modFilter.count()) {
      await modFilter.click(); await wait();
      assert.match(await txt('section[aria-labelledby="adHistoryTitle"] .ad-tiny'), /Showing 1 of 6 recorded sessions/);
      assert.match(page.url(), /filter=running/);
      await page.reload({ waitUntil: 'networkidle' }); await wait();
      assert.equal(await page.locator('[data-action="set-week-filter"][data-filter="running"]').getAttribute('aria-pressed'), 'true', 'filter survives reload from URL');
      assert.equal(await historyList.count(), 1);
    }
    await page.locator('[data-action="set-week-filter"][data-filter="all"]').click(); await wait();
    const search = page.locator('#adWeekSearch');
    await search.fill('F45'); await wait(200);
    assert.match(await txt('section[aria-labelledby="adHistoryTitle"] .ad-tiny'), /Showing 1 of 6 recorded sessions.*matching “F45”/);
    assert.equal(await historyList.count(), 1);
    assert.match(page.url(), /q=F45/);
    await page.reload({ waitUntil: 'networkidle' }); await wait();
    assert.equal(await page.locator('#adWeekSearch').inputValue(), 'F45', 'search survives reload from URL');
    assert.equal(await historyList.count(), 1);
    await page.locator('#adWeekSearch').fill(''); await wait(200);

    await page.locator('[data-action="week-prev"]').first().click(); await wait();
    assert.match(await txt('.ad-date-nav'), /14 – 20 December 2026/);
    await page.locator('[data-action="week-next"]').first().click(); await wait();
    assert.match(await txt('.ad-date-nav'), /21 – 27 December 2026/);
    await page.locator('[data-action="week-current"]').click(); await wait();
    assert.match(await txt('.ad-date-nav'), /28 Dec 2026|28 December 2026|Current calendar week/i);
    await page.locator('[data-action="week-prev"]').first().click(); await wait();
    assert.match(await txt('.ad-date-nav'), /21 – 27 December 2026/);

    // Open a day sheet and use browser Back: date+scroll+focus restored.
    const dayButton = page.locator('.ad-bar[data-date="2026-12-24"]');
    await dayButton.scrollIntoViewIfNeeded();
    const yBefore = await page.evaluate(() => window.scrollY);
    await dayButton.click(); await wait();
    assert.equal(await sheetOpen(), true);
    assert.match(await txt('#adSheet'), /Planned vs recorded/i);
    assert.match(await txt('#adSheet'), /Lower A/);
    assert.match(page.url(), /date=2026-12-24/);
    await page.goBack(); await wait(260);
    assert.equal(await sheetOpen(), false);
    assert.match(page.url(), /date=2026-12-24/);
    assert.equal(await page.locator('.ad-bar.is-selected').getAttribute('data-date'), '2026-12-24', 'selected date persists after Back');
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - yBefore) <= 2, 'History scroll restored after Back');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.date || ''), '2026-12-24', 'focus returns to selected day');

    // Filtered sheet Back restores the filter/search state.
    await page.locator('[data-action="set-week-filter"][data-filter="running"]').click(); await wait();
    assert.equal(await historyList.count(), 1);
    await page.locator('#adContent [data-action="open-activity"]').first().click(); await wait();
    assert.match(await txt('#adSheet'), /Activity contribution/i);
    assert.match(await txt('#adSheet'), /Data origin/i);
    assert.match(await txt('#adSheet'), /edit|Editing/i);
    await page.goBack(); await wait(260);
    assert.equal(await sheetOpen(), false);
    assert.equal(await page.locator('[data-action="set-week-filter"][data-filter="running"]').getAttribute('aria-pressed'), 'true', 'filter survives Back from activity sheet');
    assert.match(page.url(), /filter=running/);
    await page.locator('[data-action="set-week-filter"][data-filter="all"]').click(); await wait();

    // Load sheet and week review/mix sheets.
    await page.locator('[data-action="open-load"][data-scope="week"]').first().click(); await wait();
    assert.match(await txt('#adSheet'), /How load adds up/i);
    assert.match(await txt('#adSheet'), /RPE load = RPE × minutes/i);
    await closeSheetByButton();
    await page.locator('[data-action="open-week-review"]').first().click(); await wait();
    assert.match(await txt('#adSheet'), /Week review/i);
    assert.match(await txt('#adSheet'), /Planned vs recorded/i);
    await closeSheetByButton();
    await page.locator('[data-action="open-mix"]').first().click(); await wait();
    assert.match(await txt('#adSheet'), /Training time & mix/i);
    await closeSheetByButton();
  });

  await check('History planning week: recorded walk and outstanding planned session stay separate for the same date', async () => {
    await go('scenario=planning&screen=history');
    await page.locator('[data-action="week-current"]').click(); await wait();
    await page.locator('[data-action="open-day"][data-date="2026-12-28"]').first().click(); await wait();
    const text = await txt('#adSheet');
    assert.match(text, /Recorded sessions/i);
    assert.match(text, /Morning walk/);
    assert.match(text, /Planned sessions/i);
    assert.match(text, /Upper A.*Planned/is);
    assert.match(text, /Recorded \/ planned.*1 recorded · 1 outstanding/is);
    await page.goBack(); await wait(220);
    assert.equal(await sheetOpen(), false);
  });

  // ── 7. Analytics ranges ────────────────────────────────────────────────────
  await check('Analytics ranges: 11 choices, completed weeks, prev/next/latest, custom validation, partial labelling, aligned previous dates', async () => {
    await go('screen=analytics&range=12w');
    assert.equal(await page.locator('.ad-area-tab').count(), 9);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-range-id'), '12w');
    assert.equal(await page.locator('.ad-range-switch .ad-switch__btn').count(), 11);
    assert.equal(await page.locator('.ad-chart__xbtn').count(), 12, '12 weekly buckets');
    assert.match(await txt('.ad-analytics-range'), /12 completed weeks.*5 Oct – 27 Dec/i);
    assert.match(await txt('.ad-chart__legend'), /Previous period · 13 Jul – 4 Oct · dashed/i);
    assert.equal(await page.locator('.ad-range-nav [data-action="analytics-next"]').isDisabled(), true);

    await page.locator('[data-action="set-analytics-range"][data-range="4w"]').click(); await wait(220);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-range-id'), '4w');
    assert.equal(await page.locator('.ad-chart__xbtn').count(), 4);
    assert.match(await txt('.ad-analytics-range h2'), /4 completed weeks/);
    await page.locator('[data-action="analytics-prev"]').click(); await wait(220);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-anchor-offset'), '-1');
    assert.equal(await page.locator('.ad-range-nav [data-action="analytics-next"]').isDisabled(), false);
    assert.match(await txt('.ad-analytics-range'), /1 period back/i);
    assert.equal(await page.locator('.ad-range-nav [data-action="analytics-latest"]').isDisabled(), false);
    await page.locator('[data-action="analytics-next"]').click(); await wait(220);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-anchor-offset'), '0');
    assert.equal(await page.locator('.ad-range-nav [data-action="analytics-latest"]').isDisabled(), true);

    await page.locator('[data-action="set-analytics-range"][data-range="7d"]').click(); await wait(220);
    assert.equal(await page.locator('[data-partial-label]').count(), 1);
    assert.match(await txt('[data-partial-label]'), /Partial week/i);
    assert.match(await txt('.ad-range-note'), /partial/i);

    await page.locator('[data-action="set-analytics-range"][data-range="custom"]').click(); await wait();
    assert.equal(await sheetOpen(), true);
    await page.locator('#adRangeStart').fill('2026-11-30');
    await page.locator('#adRangeEnd').fill('2026-11-01');
    await page.locator('[data-action="apply-custom-range"]').click(); await wait(120);
    assert.equal(await page.locator('#adRangeError').isVisible(), true);
    assert.match(await txt('#adRangeError'), /Start date must be on or before the end date/i);
    assert.equal(await sheetOpen(), true, 'invalid custom range does not close or apply');
    await page.locator('#adRangeStart').fill('2026-12-21');
    await page.locator('#adRangeEnd').fill('2026-12-27');
    await page.locator('[data-action="apply-custom-range"]').click(); await wait(260);
    assert.equal(await sheetOpen(), false);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-range-id'), 'custom');
    assert.match(await txt('.ad-analytics-range h2'), /Custom/);
    assert.match(await txt('.ad-area-hero'), /5h 15m/);
    assert.match(page.url(), /range=custom.*start=2026-12-21.*end=2026-12-27/);
  });

  // ── 8. Nine areas content ──────────────────────────────────────────────────
  await check('Analytics Overview: totals, previous comparison readout, selectable supporting metric, chart, tables and disclosure for the custom mixed week', async () => {
    await go('screen=analytics&range=custom&start=2026-12-21&end=2026-12-27');
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-selected-area'), 'overview');
    assert.match(await txt('.ad-area-hero'), /5h 15m.*\+40% vs previous period \(minutes\)/i);
    assert.match(await txt('.ad-support-metrics'), /Known load\s*1,455 pts known/i);
    assert.match(await txt('.ad-support-metrics'), /Sessions\s*6/i);
    assert.match(await txt('.ad-chart-readout'), /26 December 2026.*19 December 2026.*1h 30m/is);
    assert.match(await txt('.ad-chart-readout'), /28 September 2026 – 4 October 2026|No previous value/i);
    assert.equal(await page.locator('[data-chart-series="previous"]').count(), 1);
    assert.ok(await page.locator('[data-chart-prev-dot]').count() > 0, 'dashed previous series rendered');
    // Select a point: exact current + aligned previous dates/values.
    await page.locator('[data-action="chart-pick"][data-chart="overview-time"][data-index="0"]').click(); await wait(80);
    const customReadout = await txt('.ad-chart-readout');
    assert.match(customReadout, /21 December 2026/);
    assert.match(customReadout, /14 December 2026/);
    assert.match(customReadout, /Current\s*1h.*Previous\s*1h.*Change\s*No change/is);
    // Supporting metric switches active chart series and readout.
    await page.locator('.ad-support-metric[data-action="chart-metric"][data-index="1"]').first().click(); await wait(120);
    assert.equal(await page.locator('.ad-chart[data-chart-id="overview-time"]').getAttribute('data-chart-active-series'), '1');
    assert.match(await txt('.ad-chart-readout'), /Known RPE load/i);
    await page.locator('.ad-chart__metric-btn[data-index="0"]').click(); await wait(120);
    // Open details + disclosure (tables/sport mix and technical sources).
    await openDetails('[data-area-details]');
    const detailsText = await txt('[data-area-details]');
    assert.match(detailsText, /Sport mix/i);
    assert.match(detailsText, /Strength\s*1h 55m · 2 sessions/i);
    assert.match(detailsText, /Bench press 120 kg × 5/i);
    // sport-mix wide label wrapping check on phone viewport later; here check table exists.
    assert.equal(await page.locator('[data-analytics-table="Sport mix"]').count(), 1);
    await openDetails('[data-area-disclosure]');
    assert.match(await txt('[data-area-disclosure]'), /activities\/accounting\.js/);
    assert.match(await txt('[data-area-disclosure]'), /missing effort stays unknown/i);
    // All values table has current + previous + change columns.
    await openDetails('[data-chart-table]');
    const tableText = await txt('[data-chart-id="overview-time"] [data-chart-table]');
    assert.match(tableText, /Previous Training time/i);
    assert.match(tableText, /vs 14 December 2026/i);
    assert.match(tableText, /27 December 2026vs 20 December 2026/i);
    assert.match(tableText, /Change/i);
    await noBadNumbers('overview');
  });

  await check('Analytics Strength: e1RM/volume/sets, goal details, muscle map direct/indirect + contributing exercises + accessible table, previous series and drilldown', async () => {
    await go('screen=analytics&range=12w&area=strength');
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-selected-area'), 'strength');
    assert.match(await txt('.ad-area-hero__value'), /122\.5 kg est\. 1RM/);
    assert.match(await txt('.ad-area-hero__change'), /\+6% vs previous period \(kg\)/);
    const support = await txt('.ad-support-metrics');
    assert.match(support, /Latest top set\s*105kg × 5/i);
    assert.match(support, /Volume\s*24,540 kg/i);
    assert.match(support, /Working sets\s*48/i);
    assert.match(support, /Exercise setup\s*Default \/ legacy setup/i);
    assert.match([await txt('.ad-chart__head'), await txt('.ad-chart__controls')].join(" "), /Barbell Bench Press · estimated 1RM.*Compare previous ✓.*Open period detail/i);
    assert.equal(await page.locator('[data-chart-wrap]').count(), 2, 'e1RM + volume charts present (secondary chart in More charts)');
    // Previous dashed series and readout on the strength chart.
    assert.equal(await page.locator('[data-chart-id="strength-e1rm"] [data-chart-series="previous"]').count(), 1);
    assert.match(await txt('[data-chart-id="strength-e1rm"] .ad-chart-readout'), /21 December 2026 – 27 December 2026.*28 September 2026 – 4 October 2026/is);
    assert.match(await txt('[data-chart-id="strength-e1rm"] .ad-chart-readout'), /122\.5 kg est\. 1RM.*115\.5 kg est\. 1RM.*\+7 kg \(\+6\.1%\)/is);
    // Supporting metric selectable: switch e1RM chart to Working volume.
    await page.locator('.ad-support-metric[data-action="chart-metric"]', { hasText: 'Volume' }).first().click(); await wait(140);
    assert.equal(await page.locator('.ad-chart[data-chart-id="strength-e1rm"]').getAttribute('data-chart-active-series'), '1');
    assert.match(await txt('[data-chart-id="strength-e1rm"] .ad-chart-readout'), /2,100 kg working volume|Working volume/i);
    await page.locator('.ad-chart__metric-btn[data-chart="strength-e1rm"][data-index="0"]').click(); await wait(140);

    // Muscle map (canonical 12-week direct/indirect credits).
    assert.equal(await page.locator('[data-muscle-map]').count(), 1);
    assert.equal(await page.locator('.ad-muscle-figure .anatomy-svg').count(), 2, 'front and back licensed figures');
    assert.equal(await page.locator('.ad-muscle-chip').count(), 15);
    await openDetails('[data-muscle-table]');
    assert.equal(await page.locator('[data-muscle-table] tbody tr').count(), 15);
    const tricepsCells = await page.locator('[data-muscle-table] tbody tr').filter({ hasText: 'Triceps' }).first().locator('td').allTextContents();
    assert.deepEqual(tricepsCells.slice(0, 4).map((value) => value.trim()), ['Triceps', '96', '36', '60'], 'triceps total/direct/indirect credits over 12 weeks');
    assert.match(tricepsCells[4], /Cable Triceps Pushdown \(36 direct\).*Barbell Bench Press \(24 assisting\)/is);
    await page.locator('[data-action="select-muscle"][data-muscle="chest"]').click(); await wait(220);
    assert.equal(await page.locator('[data-muscle-map]').getAttribute('data-selected-muscle-id'), 'chest');
    assert.equal(await page.locator('.ad-muscle-detail h3').innerText(), 'Chest');
    assert.match(await txt('.ad-muscle-detail'), /Barbell Bench Press.*direct credit/i);
    const beforeMuscle = await page.locator('[data-muscle-map]').getAttribute('data-selected-muscle-id');
    const muscleGroup = page.locator('.ad-muscle-figure [data-pg-anatomy-muscle="biceps"], .ad-muscle-figure [data-pg-anatomy-muscle="triceps"], .ad-muscle-figure [data-pg-anatomy-muscle="lats"]').first();
    await muscleGroup.click({ force: true }); await wait(220);
    assert.notEqual(await page.locator('[data-muscle-map]').getAttribute('data-selected-muscle-id'), beforeMuscle, 'figure selection updates the selected muscle');

    // Exercise switch updates headline using canonical owner.
    await page.selectOption('#anaExercise', 'Barbell Overhead Press'); await wait(240);
    assert.match(await txt('.ad-chart__head'), /Barbell Overhead Press · estimated 1RM/i);
    assert.match(await txt('.ad-area-hero__value'), /\d+(\.\d)? kg est\. 1RM/i);
    await page.selectOption('#anaExercise', 'Barbell Bench Press'); await wait(240);

    // Goals actual vs estimated are in expanded details; disclosure stays technical.
    await openDetails('[data-area-details]');
    const details = await txt('[data-area-details]');
    assert.match(details, /Bench press 120 kg × 5/i);
    assert.match(details, /Not achieved.*Best observed at 5\+ reps/is);
    assert.match(details, /estimated-strength goal/i);
    await openDetails('[data-area-disclosure]');
    assert.match(await txt('[data-area-disclosure]'), /Estimated 1RM is an estimate.*not a tested max/i);
    assert.match(await txt('[data-area-disclosure]'), /accounts|accountStrengthSets/i);
    assert.equal((await txt('.ad-analytics-area')).includes('122.50000000000001'), false, 'displayed e1RM precision is clean');
    // Strength chart drilldown links selected period/exercise sets to session context.
    const drilldown = page.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]');
    await drilldown.scrollIntoViewIfNeeded();
    await drilldown.click(); await wait();
    assert.equal(await sheetOpen(), true);
    assert.match(await txt('#adSheet'), /What this point means/i);
    assert.match(await txt('#adSheet'), /Contributing records/i);
    assert.ok(await page.locator('#adSheet [data-action="open-activity"]').count() >= 1, 'strength drilldown links a supporting session');
    assert.match(await txt('#adSheet'), /Open session|Top working set: 105kg × 5/i);
    await page.goBack(); await wait(220);
    assert.equal(await sheetOpen(), false);
    await noBadNumbers('strength');
  });

  await check('Analytics Load: ATL/CTL overlay + TSB balance, full-history previous snapshots, coverage/baseline context and contributions', async () => {
    await go('screen=analytics&range=12w');
    await openArea('load');
    assert.match(await txt('.ad-area-hero__value'), /\+69 TSB/);
    assert.match(await txt('.ad-area-hero__change'), /\+131\.2 load pts vs previous period/i);
    const support = await txt('.ad-support-metrics');
    assert.match(support, /CTL · 28-day load\s*201\.6/i);
    assert.match(support, /Known load.*19,293 pts known/i);
    assert.match(support, /Load baseline\s*Baseline established/i);
    assert.match(support, /Recovery context\s*82\/100/i);
    assert.equal(await page.locator('[data-chart-id="load-overlay"] [data-chart-series="previous"]').count(), 1);
    assert.equal(await page.locator('[data-chart-id="load-form"] [data-chart-series="previous"]').count(), 1);
    const legend = await txt('[data-chart-id="load-overlay"] .ad-chart__legend');
    assert.match(legend, /ATL · 7-day load.*CTL · 28-day load.*Previous period · 13 Jul – 4 Oct · dashed/i);
    const readout = await txt('[data-chart-id="load-overlay"] .ad-chart-readout');
    assert.match(readout, /132\.5 ATL.*201\.6 CTL.*\+69\.1 TSB/is);
    assert.match(readout, /Previous\s*317\.9 ATL.*Change\s*−185\.4 load pts \(−58\.3%\)/is);
    assert.match(await txt('[data-area-comparisons]'), /More period comparisons/i);
    await openDetails('[data-area-charts]');
    assert.match(await txt('[data-chart-id="load-form"]'), /Training balance \(TSB\)/i);
    await openDetails('[data-area-details]');
    assert.match(await txt('[data-area-details]'), /Session load contributions/i);
    await openDetails('[data-area-disclosure]');
    assert.match(await txt('[data-area-disclosure]'), /selected range never resets history/i);
    assert.match(await txt('[data-area-disclosure]'), /not injury prediction|not a diagnosis/i);
    await noBadNumbers('load');
  });

  await check('Analytics F45 & Conditioning, Running, Recovery, Body, Motorsport, Consistency including previous series', async () => {
    await go('screen=analytics&range=12w');
    await openArea('conditioning');
    assert.match(await txt('.ad-area-hero__value'), /9h/);
    const condSupport = await txt('.ad-support-metrics');
    assert.match(condSupport, /F45 \/ functional classes\s*12/i);
    assert.match(condSupport, /Measured zone minutes \(4–5\)\s*Not available/i);
    assert.match(condSupport, /Provider training load\s*Not supplied/i);
    assert.equal(await page.locator('[data-chart-id="conditioning-time"] [data-chart-series="previous"]').count(), 1);
    await openDetails('[data-area-disclosure]');
    assert.match(await txt('[data-area-disclosure]'), /never inferred from heart rate|not inferred|unavailable, not zero/i);

    await openArea('running');
    assert.match(await txt('.ad-area-hero__value'), /72\.0 km/i);
    const runMetrics = await txt('.ad-support-metrics');
    assert.match(runMetrics, /Average pace\s*5:56 \/km/i);
    assert.match(runMetrics, /Average \/ max HR\s*143 avg · 164 max bpm/i);
    assert.match(runMetrics, /Cadence\s*84 spm/i);
    assert.match(runMetrics, /Efficiency\s*2\.49 s\/km per bpm/i);
    assert.match(runMetrics, /Walks \(separate\)\s*0 · 0\.0 km/i);
    assert.equal(await page.locator('[data-chart-id="running-distance"] [data-chart-series="previous"]').count(), 1);
    await openDetails('[data-area-details]');
    const runDetails = await txt('[data-area-details]');
    assert.match(runDetails, /Best efforts from recorded splits/i);
    assert.match(runDetails, /5 km\s*29:10/i);
    assert.match(runDetails, /Recorded splits by run/i);
    assert.match(runDetails, /Lap 1: 5:50 \(1\.00 km · 140 bpm\)/i);
    assert.match(runDetails, /Other supported sports/i);
    assert.match(runDetails, /Indoor cycling/i);
    assert.match(runDetails, /Motocross/i);
    await openDetails('[data-area-disclosure]');
    const runText = await txt('[data-area-disclosure]');
    assert.match(runText, /route maps.*remain in the shipped Running/i);
    assert.match(runText, /Walk sessions are excluded from every run metric and best effort/i);

    await page.locator('[data-action="set-analytics-range"][data-range="30d"]').click(); await wait(240);
    await openArea('recovery');
    assert.match(await txt('.ad-area-hero__value'), /7h 48m/i);
    const recMetrics = await txt('.ad-support-metrics');
    assert.match(recMetrics, /Completeness\s*30 of 30 days/i);
    assert.match(recMetrics, /Source & freshness\s*Garmin Connect \/ Health Connect daily readings/i);
    assert.equal(await page.locator('[data-chart-id="recovery-trend"] [data-chart-series="previous"]').count(), 1);
    await openDetails('[data-area-details]');
    assert.match(await txt('[data-area-details]'), /Readiness signals today/i);
    await openDetails('[data-area-disclosure]');
    assert.match(await txt('[data-area-disclosure]'), /not a diagnosis|descriptive/i);
    await page.selectOption('#anaRecoveryMetric', 'hrv'); await wait(240);
    assert.match(await txt('.ad-area-hero__value'), /66 ms/i);
    assert.match(await txt('.ad-support-metrics'), /Current \/ latest\s*68 ms/i);
    await page.selectOption('#anaRecoveryMetric', 'sleepHours'); await wait(200);
    await page.locator('[data-chart-id="recovery-trend"] [data-action="chart-pick"]').first().click(); await wait(80);
    assert.match(await txt('[data-chart-id="recovery-trend"] .ad-chart-readout'), /Aligned|Training time|Previous/i);

    await page.locator('[data-action="set-analytics-range"][data-range="1y"]').click(); await wait(280);
    await openArea('body');
    const bodyMetrics = await txt('.ad-support-metrics');
    assert.match(bodyMetrics, /Body fat\s*18\.1%/i);
    assert.match(bodyMetrics, /Waist\s*84\.4 cm/i);
    assert.match(bodyMetrics, /Tape sites\s*4 sites/i);
    await openDetails('[data-area-details]');
    const bodyText = await txt('[data-area-details]');
    assert.match(bodyText, /Body measurements \(entered only\)/i);
    await openDetails('[data-area-disclosure]');
    assert.match(await txt('[data-area-disclosure]'), /never (inferred|estimated) from weight or photos/i);
    assert.ok(await page.locator('[data-chart-id="body-weight"] .ad-chart__gap-line').count() > 0, 'bodyweight chart shows visible gap markers');
    await openDetails('[data-chart-id="body-weight"] [data-chart-table]');
    assert.match(await txt('[data-chart-id="body-weight"] [data-chart-table]'), /—/);
    assert.equal(await page.locator('[data-chart-id="body-weight"] .ad-chart__xbtn').count(), 13);

    await page.locator('[data-action="set-analytics-range"][data-range="12w"]').click(); await wait(260);
    await openArea('motorsport');
    assert.match(await txt('.ad-area-hero__value'), /9h/);
    const motoMetrics = await txt('.ad-support-metrics');
    assert.match(motoMetrics, /Recorded motorised distance\s*168\.0 km/i);
    assert.match(motoMetrics, /Unknown|Not recorded/i);
    await openDetails('[data-area-details]');
    await openDetails('[data-area-disclosure]');
    const motoText = await txt('[data-area-disclosure]');
    assert.match(motoText, /never human-powered|never enters human-powered/i);
    assert.match(motoText, /not zero|unavailable/i);

    await openArea('consistency');
    assert.match(await txt('.ad-area-hero__value'), /100%/i);
    await openDetails('[data-area-disclosure]');
    const consText = await txt('[data-area-disclosure]');
    assert.match(consText, /logged planned occurrences/i);
    assert.match(consText, /fixed five-session denominator is never used/i);
    await page.locator('[data-action="set-analytics-range"][data-range="30d"]').click(); await wait(240);
    assert.match(await txt('.ad-area-hero__value'), /92%/i);
    assert.match(await txt('.ad-support-metrics'), /Planned occurrences\s*15 planned · 13 due/i);
    assert.match(await txt('.ad-support-metrics'), /12 finished/i);
    await openDetails('[data-area-disclosure]');
    assert.match(await txt('[data-area-disclosure]'), /upcoming.*not.*missed|Upcoming sessions.*not missed/i);
    await noBadNumbers('remaining areas');
  });

  // ── 9. Chart interactivity ─────────────────────────────────────────────────
  await check('Interactive charts: point click, keyboard, slider, drag, previous compare toggle, readout dates/change, all-values table and drilldown Back', async () => {
    await go('screen=analytics&range=12w');
    const wrap = page.locator('[data-chart-wrap][data-chart-id="overview-time"]');
    assert.equal(await wrap.count(), 1);
    const read0 = await txt('[data-chart-id="overview-time"] .ad-chart-readout');
    await page.locator('[data-chart-id="overview-time"] [data-action="chart-pick"][data-index="1"]').click(); await wait(80);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-action="chart-pick"][data-index="1"]').getAttribute('aria-pressed'), 'true');
    const read1 = await txt('[data-chart-id="overview-time"] .ad-chart-readout');
    assert.notEqual(read1, read0);
    assert.match(read1, /12 October 2026 – 18 October 2026|Selected period/i);
    assert.match(read1, /20 July 2026 – 26 July 2026/, 'previous aligned bucket date shown');

    // Keyboard on point buttons.
    await page.locator('[data-chart-id="overview-time"] [data-action="chart-pick"][data-index="1"]').focus();
    await page.keyboard.press('ArrowRight'); await wait(80);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-action="chart-pick"][data-index="2"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.index), '2');

    // Keyboard slider.
    const slider = page.locator('[data-chart-id="overview-time"] [data-chart-slider]');
    await slider.focus();
    await page.keyboard.press('Home'); await wait(60);
    assert.equal(await slider.inputValue(), '0');
    await page.keyboard.press('ArrowRight'); await wait(60);
    assert.equal(await slider.inputValue(), '1');
    assert.match(await txt('[data-chart-id="overview-time"] .ad-chart-readout'), /12 October 2026 – 18 October 2026|12 Oct/i);

    // Drag horizontally across the chart plot selects a late bucket.
    const plot = page.locator('[data-chart-id="overview-time"] [data-chart-plot]');
    const box = await plot.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.5, { steps: 6 });
    await page.mouse.up(); await wait(100);
    const draggedValue = Number(await slider.inputValue());
    assert.ok(draggedValue >= 6, `drag selects a later point (${draggedValue})`);
    assert.equal(await page.locator(`[data-chart-id="overview-time"] [data-action="chart-pick"][data-index="${draggedValue}"]`).getAttribute('aria-pressed'), 'true');

    // Compare toggle: hides dashed previous series + readout comparison; keeps current readout.
    const compare = page.locator('[data-chart-id="overview-time"] [data-action="chart-compare"]');
    assert.equal(await compare.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-series="previous"]').count(), 1);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-readout-compare]').isVisible(), true);
    await compare.click(); await wait(100);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-action="chart-compare"]').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-series="previous"]').count(), 0);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-readout-compare]').count(), 0);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-readout-off]').isVisible(), true);
    assert.match(await txt('[data-chart-id="overview-time"] .ad-chart-readout'), /Selected period/i);
    assert.match(await txt('[data-chart-id="overview-time"] .ad-chart-readout'), /Training time/i);
    await page.locator('[data-chart-id="overview-time"] [data-action="chart-compare"]').click(); await wait(100);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-series="previous"]').count(), 1);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-readout-compare]').isVisible(), true);

    // All values table includes current + previous + change.
    await openDetails('[data-chart-id="overview-time"] [data-chart-table]');
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-table] tbody tr').count(), 12);
    const tableText = await txt('[data-chart-id="overview-time"] [data-chart-table]');
    assert.match(tableText, /Previous Training time/i);
    assert.match(tableText, /Change/i);
    assert.match(tableText, /Click\/tap a point|drag horizontally/i);

    // Drilldown sheet and Back focus/scroll.
    const drilldown = page.locator('[data-chart-id="overview-time"] [data-action="chart-drilldown"]');
    await drilldown.scrollIntoViewIfNeeded();
    const yBefore = await page.evaluate(() => window.scrollY);
    await drilldown.click(); await wait();
    assert.equal(await sheetOpen(), true);
    assert.match(await txt('#adSheet h2'), /^Training time · /i);
    assert.match(await txt('#adSheet'), /What this point means/i);
    assert.match(await txt('#adSheet'), /Contributing records/i);
    assert.match(await txt('#adSheet'), /Comparison:/i);
    await page.locator('#adSheet [data-action="close-sheet"]').first().click(); await wait(240);
    assert.equal(await sheetOpen(), false);
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - yBefore) <= 2, 'chart scroll restored after close');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.action || ''), 'chart-drilldown');
  });

  await check('Analytics Golden strength reproduction: 2,502.5 kg / 60 reps / 5 sets, 640 kg structured drop, 400 kg dumbbell', async () => {
    await go('scenario=golden&screen=analytics&range=30d&area=overview');
    assert.match(await txt('.ad-support-metrics'), /External volume\s*2,502\.5 kg/i);
    assert.match(await txt('.ad-support-metrics'), /5 working sets/i);
    await openArea('strength');
    await page.selectOption('#anaExercise', 'Dumbbell One Arm Lunge'); await wait(240);
    assert.match(await txt('.ad-area-hero__value'), /26\.7 kg est\. 1RM/i);
    assert.match(await txt('.ad-support-metrics'), /Volume\s*640 kg/i);
    assert.match(await txt('.ad-support-metrics'), /1 working sets · 36 reps/i);
    await page.locator('.ad-support-metric[data-action="chart-metric"]', { hasText: 'Volume' }).first().click(); await wait(140);
    assert.match(await txt('.ad-chart-readout'), /640 kg/i);
    await page.locator('.ad-chart__metric-btn[data-chart="strength-e1rm"][data-index="0"]').click(); await wait(120);
    await openDetails('[data-muscle-table]');
    assert.match(await txt('[data-muscle-table]'), /Dumbbell One Arm Lunge \(1 direct\)/i);
    await page.selectOption('#anaExercise', 'Dumbbell Bench Press'); await wait(240);
    assert.match(await txt('.ad-support-metrics'), /Volume\s*400 kg/i);
    assert.match(await txt('.ad-area-hero__value'), /53\.3 kg est\. 1RM/i);
    await noBadNumbers('golden');
  });

  // ── 10. Themes, responsiveness, 200% text, workbench, deep links ───────────
  await check('Themes/AMOLED, responsive 320/390/412/768/1440, 200% text, 44px targets, no overflow, first-view fit', async () => {
    for (const theme of ['dark', 'light', 'black']) {
      await go(`screen=analytics&area=strength&range=12w&theme=${theme}`, { width: 390, height: 844 });
      assert.equal(await overflow(), 0, `${theme} strength 390 overflow`);
      assert.equal(await page.locator('.ad-analytics-area').isVisible(), true);
      assert.equal(await page.locator('.ad-muscle-figure .anatomy-svg').count(), 2);
    }
    for (const [width, height] of [[320, 720], [390, 844], [412, 915], [768, 1024], [1440, 900]]) {
      for (const query of ['', 'screen=history', 'screen=analytics&range=12w', 'screen=analytics&area=strength&range=12w', 'scenario=golden&screen=analytics&area=strength&range=30d']) {
        await go(query, { width, height });
        assert.equal(await overflow(), 0, `${width}px ${query || 'today'} overflowed`);
      }
    }
    // 200% text: every page + expanded details stay overflow-free.
    for (const screen of ['', 'screen=history', 'screen=analytics&range=12w', 'screen=analytics&area=strength&range=12w', 'scenario=golden&screen=analytics&area=strength&range=30d']) {
      await go(`${screen}${screen ? '&' : ''}text=200`, { width: 390, height: 844 });
      await page.evaluate(() => document.querySelectorAll('details').forEach((details) => { details.open = true; }));
      assert.equal(await overflow(), 0, `200% text ${screen || 'today'} overflowed`);
    }
    // Touch target sizes.
    await go('screen=analytics&range=12w', { width: 390, height: 844 });
    for (const selector of ['.ad-nav__btn', '.ad-area-tab', '.ad-range-nav .ad-filter', '.ad-chart__xbtn', '.ad-chart__slider', '.ad-chart__compare-btn']) {
      const heights = await page.locator(selector).evaluateAll((nodes) => nodes.slice(0, 8).map((node) => node.getBoundingClientRect().height));
      assert.ok(heights.length > 0, `${selector} present`);
      for (const height of heights) assert.ok(height >= 43.5, `${selector} target height ${height} >= 44px`);
    }
    // Mobile primary navigation fixed with safe-area clearance; Today first view contains action + brief + readiness + full strip.
    const navPosition = await page.locator('.ad-nav').evaluate((node) => getComputedStyle(node).position);
    assert.equal(navPosition, 'fixed');
    for (const [width, height] of [[390, 844], [412, 915]]) {
      await go('', { width, height });
      const fit = await page.evaluate(() => {
        const strip = document.querySelector('.ad-strip-panel')?.getBoundingClientRect();
        const nav = document.querySelector('.ad-nav')?.getBoundingClientRect();
        return { stripBottom: strip?.bottom, navTop: nav?.top, days: document.querySelectorAll('.ad-week-strip .ad-day').length };
      });
      assert.equal(fit.days, 7);
      assert.ok(fit.stripBottom <= fit.navTop, `${width}×${height}: full seven-day strip (${Math.round(fit.stripBottom)}px) sits above fixed nav (${Math.round(fit.navTop)}px)`);
    }
    // Mobile Analytics first view: selected metric + chart plot begin above fixed nav.
    for (const [width, height] of [[390, 844], [412, 915]]) {
      await go('screen=analytics&range=12w&area=strength', { width, height });
      const fit = await page.evaluate(() => {
        const hero = document.querySelector('.ad-area-hero')?.getBoundingClientRect();
        const plot = document.querySelector('[data-chart-plot]')?.getBoundingClientRect();
        const nav = document.querySelector('.ad-nav')?.getBoundingClientRect();
        return { heroTop: hero?.top, plotTop: plot?.top, plotBottom: plot?.bottom, navTop: nav?.top };
      });
      assert.ok(fit.heroTop < fit.navTop, `${width}: selected metric hero starts above the fixed nav`);
      assert.ok(fit.plotTop < fit.navTop, `${width}: chart plot starts within the first phone viewport`);
      assert.ok(fit.plotBottom <= fit.navTop + 4, `${width}: chart plot fits above the fixed nav (${Math.round(fit.plotBottom)} vs ${Math.round(fit.navTop)})`);
    }
    // Sport-mix label wrapping at 320px (no horizontal overflow inside the table).
    await go('screen=analytics&range=custom&start=2026-12-21&end=2026-12-27', { width: 320, height: 720 });
    await openDetails('[data-area-details]');
    assert.equal(await overflow(), 0, '320px sport mix/details no horizontal document overflow');
  });

  await check('Workbench controls and preserved deep-link aliases work; preview is isolated without embed', async () => {
    label = 'workbench';
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('#workbench').isVisible(), true);
    assert.equal(await page.locator('#wbScenario option').count(), 13);
    assert.equal(await page.locator('#wbArea option').count(), 9);
    assert.equal(await page.locator('#wbNav option').count(), 2);
    await page.selectOption('#wbScenario', 'active'); await wait(200);
    assert.match(await txt('.ad-hero .ad-cta'), /Resume workout/i);
    await page.selectOption('#wbNav', 'four'); await wait(180);
    assert.equal(await page.locator('.ad-nav__btn').count(), 4);
    assert.equal(await page.locator('.ad-history-btn').isVisible(), true);
    await page.selectOption('#wbTodayStyle', 'overview'); await wait(180);
    assert.equal(await page.locator('.ad-today').getAttribute('data-today-style'), 'overview');
    await page.selectOption('#wbArt', 'off'); await wait(150);
    assert.equal(await page.locator('.ad-hero__art').count(), 0);
    await page.locator('[data-wb-screen="analytics"]').click(); await wait(220);
    await page.selectOption('#wbArea', 'running'); await wait(220);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-selected-area'), 'running');
    await page.selectOption('#wbRange', '12w'); await wait(240);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-range-id'), '12w');
    await page.selectOption('#wbTheme', 'light'); await wait(180);
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');

    await go('screen=progress&range=12w');
    assert.equal(await page.locator('h1').first().innerText().then((text) => text.trim()), 'Analytics');
    await go('screen=week');
    assert.match(await txt('h1'), /week|History/i);
    await go('screen=today&nav=four');
    assert.equal(await page.locator('.ad-nav__btn').count(), 4);
  });

  // ── 11. Isolation guarantees ───────────────────────────────────────────────
  await check('Zero external requests, zero device storage/IndexedDB writes, no console/page errors across all journeys', async () => {
    assert.deepEqual(externalRequests, [], 'no external network requests');
    assert.deepEqual(errors, [], `no console/page errors: ${errors.join(' | ')}`);
    assert.equal(await page.evaluate(() => window.__a2Writes), 0, 'no storage or IndexedDB writes attempted');
    assert.equal(await page.evaluate(() => localStorage.length), 0, 'localStorage remains empty');
    assert.equal(await page.evaluate(() => sessionStorage.length), 0, 'sessionStorage remains empty');
  });

  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  console.log(`\nPhase A.2/A.3 preview browser verification passed: ${checked.length} check groups, 0 errors.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
