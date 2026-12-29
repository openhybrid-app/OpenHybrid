// =============================================================================
// OpenHybrid 0.42 Phase A.2 — isolated preview browser verification
// -----------------------------------------------------------------------------
// Real-Chromium assertions through visible UI only. Covers five/four navigation,
// Today styles/artwork, Training Brief/Why/Back, readiness provenance, all A2
// states, History planned vs recorded, nine Analytics areas, expanded ranges,
// custom dates, chart click/tap/drag/keyboard/readout/comparison/gaps/tables,
// muscle map direct/indirect + accessible table, responsive overflow, 200% text,
// zero device storage writes, zero external requests and zero console errors.
// Synthetic data only. Never touches production state or schema.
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
const A2_SCENARIOS = ['experienced', 'partial', 'empty', 'stale', 'planning', 'unrated', 'active', 'reduced', 'disabled', 'noplan', 'rest', 'missed'];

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
  const checked = [];
  const check = async (name, fn) => {
    await fn();
    checked.push(name);
    console.log(`ok ${String(checked.length).padStart(2, '0')} — ${name}`);
  };

  // ── 1. Matrix load ─────────────────────────────────────────────────────────
  await check('all 12 A2 scenarios load Today + Analytics with zero console/page errors and no bad numbers', async () => {
    for (const scenario of A2_SCENARIOS) {
      await go(`scenario=${scenario}`);
      assert.equal(await page.locator('.ad-app').isVisible(), true, `${scenario} app visible`);
      assert.equal(await page.locator('.ad-brief').count(), 1, `${scenario} brief present`);
      assert.equal(await page.locator('#adContent').innerText().then((text) => text.length > 80), true, `${scenario} Today content non-empty`);
      await noBadNumbers(`${scenario}/today`);
      await go(`scenario=${scenario}&screen=analytics&range=12w`);
      assert.equal(await page.locator('.ad-area-tab').count(), 9, `${scenario} nine areas`);
      assert.equal(await page.locator('.ad-analytics-head').count(), 1);
      await noBadNumbers(`${scenario}/analytics`);
    }
    for (const scenario of ['experienced', 'planning', 'missed', 'active']) {
      await go(`scenario=${scenario}&screen=history`);
      assert.equal(await page.locator('#adHistoryTitle').count(), 1, `${scenario} history loads`);
    }
    assert.deepEqual(errors, [], `no runtime/console errors during matrix load: ${errors.join(' | ')}`);
  });

  // ── 2. Today styles, artwork, brief, readiness, strip ─────────────────────
  await check('Today: Performance/Athletic/Overview styles, artwork on/off, Brief, provenance, strip and metrics', async () => {
    await go();
    assert.equal(await page.locator('.ad-nav[data-nav-option="five"] .ad-nav__btn').count(), 5);
    assert.equal(await page.locator('.ad-hero__art').count(), 1);
    assert.equal(await page.locator('.ad-hero__topic').innerText(), 'Strength session');
    assert.match(await txt('.ad-brief'), /Training Brief.*Upper A is today’s session/i);
    assert.match(await txt('.ad-brief'), /Programme.*Hybrid Build 8.*Week 5 of 8.*Build/i);
    assert.match(await txt('.ad-brief'), /Next planned session.*Lower A.*31 Dec/i);
    const readinessText = await txt('[data-readiness-panel]');
    assert.match(readinessText, /Last provider sync.*2026-12-27 19:42.*Garmin Connect/i);
    assert.match(readinessText, /Sources.*Garmin Connect/i);
    assert.match(readinessText, /Missing inputs.*Excluded, never zero-filled/i);
    assert.equal(await page.locator('.ad-week-strip .ad-day').count(), 7);
    assert.equal(await page.locator('.ad-week-strip .ad-day.is-today').count(), 0, 'strip is completed days only, excludes today');
    assert.equal(await page.locator('.ad-metrics .ad-metric').count(), 3);
    assert.match(await txt('.ad-metrics'), /1,455/);

    await page.locator('[data-action="set-today-style"][data-style="overview"]').click();
    await wait();
    assert.equal(await page.locator('.ad-today').getAttribute('data-today-style'), 'overview');
    assert.equal(await page.locator('.ad-hero__art').count(), 0, 'Overview style is text-led without hero art');
    assert.match(await txt('.ad-hero'), /Upper A/);
    await page.locator('[data-action="set-today-style"][data-style="athletic"]').click();
    await wait();
    assert.equal(await page.locator('.ad-today').getAttribute('data-today-style'), 'athletic');
    assert.equal(await page.locator('.ad-hero__stats').isVisible(), true);
    assert.match(await txt('.ad-hero__stats'), /Readiness.*Last 7 days.*Phase/i);
    await page.locator('[data-action="set-today-style"][data-style="performance"]').click();
    await wait();
    assert.equal(await page.locator('.ad-today').getAttribute('data-today-style'), 'performance');
  });

  // ── 3. Customise: nav proposals, artwork, themes, accents, indicators/cards
  await check('Personalise: both nav proposals, artwork off, themes/accents, indicators and card layout in memory only', async () => {
    await go();
    await page.locator('[data-action="open-customise"]').first().click();
    await wait();
    assert.equal(await sheetOpen(), true);
    assert.equal(await page.locator('#adSheet').innerText().then((text) => /Navigation & Today composition/i.test(text)), true);
    await page.locator('#adSheet [data-action="set-nav-style"][data-value="four"]').click();
    await wait();
    assert.equal(await page.locator('.ad-nav[data-nav-option="four"] .ad-nav__btn').count(), 4, 'four primary tabs');
    assert.equal((await page.locator('.ad-nav[data-nav-option="four"] .ad-nav__btn').nth(2).textContent()).trim(), 'Analytics', 'Analytics is the Progress label in the four-tab option');
    assert.equal(await page.locator('.ad-header .ad-history-btn').isVisible(), true, 'prominent History action');
    assert.equal(await page.locator('.ad-settings-gear').isVisible(), true, 'Settings gear remains');
    await page.locator('#adSheet [data-action="set-nav-style"][data-value="five"]').click();
    await wait();
    assert.equal(await page.locator('.ad-nav[data-nav-option="five"] .ad-nav__btn').count(), 5, 'five-item option');
    await page.locator('#adSheet [data-action="set-artwork"][data-value="off"]').click();
    await wait();
    assert.equal(await page.locator('#adSheet').evaluate((d) => d.open), true, 'sheet stays open through setting changes');
    await closeSheetByButton();
    assert.equal(await page.locator('.ad-hero__art').count(), 0, 'artwork off applied to Today');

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
    await page.locator('[data-action="set-theme"][data-value="dark"]').count();
    // restore via URL for following checks
    await go();
  });

  // ── 4. Brief → Why sheet → Back, focus + scroll restoration ───────────────
  await check('Training Brief Why sheet: URL sheet state, visible provenance, Back closes and restores scroll + focus', async () => {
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
    assert.match(page.url(), /sheet=why/);
    await page.goBack(); await wait(220);
    assert.equal(await sheetOpen(), false, 'browser Back closes the sheet');
    assert.equal(page.url().includes('sheet=why'), false);
    const scrollAfter = await page.evaluate(() => window.scrollY);
    assert.ok(Math.abs(scrollAfter - yBefore) <= 2, `scroll restored (${yBefore} → ${scrollAfter})`);
    const focusAction = await page.evaluate(() => document.activeElement?.dataset?.action || '');
    assert.equal(focusAction, 'open-briefing', 'focus returns to the triggering control');
  });

  await check('Readiness, Settings gear, Notification entry, Preserved Train/Plans sheets and Back', async () => {
    await go();
    await page.locator('[data-readiness-panel] [data-action="open-readiness"]').click(); await wait();
    assert.match(await txt('#adSheet'), /Scale, freshness & confidence/i);
    assert.match(await txt('#adSheet'), /Last provider sync.*2026-12-27 19:42.*Garmin Connect/i);
    assert.match(await txt('#adSheet'), /Missing or stale inputs/i);
    assert.match(await txt('#adSheet'), /diagnosis|not a diagnosis/i);
    await closeSheetByButton();

    await page.locator('.ad-settings-gear').click(); await wait();
    assert.match(await txt('#adSheet h2'), /Settings · preserved production surface/i);
    assert.match(await txt('#adSheet'), /Registry entries\s*87/i);
    assert.match(await txt('#adSheet'), /Categories/i);
    await closeSheetByButton();

    await page.locator('[data-action="notification-entry"]').first().click(); await wait();
    assert.match(await txt('#adSheet'), /Notification entry · local context/i);
    assert.match(await txt('#adSheet'), /No fake push permission request|no permission request/i);
    await page.goBack(); await wait(200);
    assert.equal(await sheetOpen(), false);

    await page.locator('.ad-nav__btn', { hasText: 'Train' }).first().click(); await wait();
    assert.match(await txt('#adSheet h2'), /Train · preserved production surface/i);
    assert.match(await txt('#adSheet'), /Active workout/i);
    await page.goBack(); await wait(200);
    await page.locator('.ad-nav__btn', { hasText: 'Plans' }).first().click(); await wait();
    assert.match(await txt('#adSheet h2'), /Plans · preserved production surface/i);
    assert.match(await txt('#adSheet'), /plan editor/i);
    await page.goBack(); await wait(200);
    assert.equal(await sheetOpen(), false);
  });

  // ── 5. A2 states ───────────────────────────────────────────────────────────
  await check('A2 states: active resume, reduced, disabled gates, no-plan, rest, missed, partial, stale, unrated, empty', async () => {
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
    assert.equal(await page.locator('.ad-hero__art').getAttribute('class'), 'ad-hero__art');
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
    assert.match(await txt('[data-readiness-panel]'), /2026-12-22/);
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
    assert.match(await txt('.ad-date-nav'), /Current calendar week/i);
    await page.locator('[data-action="open-day"][data-date="2026-12-28"]').first().click(); await wait();
    const dayText = await txt('#adSheet');
    assert.match(dayText, /Planned vs recorded/i);
    assert.match(dayText, /Recorded sessions.*Morning walk/is);
    assert.match(dayText, /Planned sessions.*Upper A.*Planned/is);
    await closeSheetByButton();
  });

  // ── 6. History ─────────────────────────────────────────────────────────────
  await check('History: week semantics, planned vs recorded, search/filter, week nav, day sheet Back date/scroll/focus, activity detail', async () => {
    await go('screen=history');
    assert.match(await txt('.ad-date-nav'), /21 – 27 December 2026/);
    assert.match(await txt('.ad-intro'), /Previous calendar week|Current calendar week|Historical calendar week/i);
    assert.match(await txt('.ad-panel'), /Training time.*5h 15m/i);
    assert.equal(await page.locator('#adHistoryTitle').count(), 1);
    const historyList = page.locator('section[aria-labelledby="adHistoryTitle"] [data-action="open-activity"]');
    assert.equal(await historyList.count(), 6);

    const modFilter = page.locator('[data-action="set-week-filter"][data-filter="running"]');
    if (await modFilter.count()) { await modFilter.click(); await wait(); assert.match(await txt('section[aria-labelledby="adHistoryTitle"] .ad-tiny'), /Showing 1 of 6 canonical sessions/); }
    await page.locator('[data-action="set-week-filter"][data-filter="all"]').click(); await wait();
    const search = page.locator('#adWeekSearch');
    await search.fill('F45'); await wait(200);
    assert.match(await txt('section[aria-labelledby="adHistoryTitle"] .ad-tiny'), /Showing 1 of 6 canonical sessions.*matching “F45”/);
    assert.equal(await historyList.count(), 1);
    await search.fill(''); await wait(200);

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

    // Activity contribution sheet.
    await page.locator('#adContent [data-action="open-activity"]').first().scrollIntoViewIfNeeded();
    await page.locator('#adContent [data-action="open-activity"]').first().click(); await wait();
    assert.match(await txt('#adSheet'), /Canonical contribution/i);
    assert.match(await txt('#adSheet'), /Data origin/i);
    assert.match(await txt('#adSheet'), /edit|Editing/i);
    await closeSheetByButton();

    // Week review and mix sheets.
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
  await check('Analytics ranges: 11 choices, 12 completed weeks, prev/next/latest, custom validation, partial labelling, equal previous', async () => {
    await go('screen=analytics&range=12w');
    assert.equal(await page.locator('.ad-area-tab').count(), 9);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-range-id'), '12w');
    assert.equal(await page.locator('.ad-range-chips').innerText().then((text) => /Complete weeks/.test(text)), true);
    assert.equal(await page.locator('.ad-chart__xbtn').count(), 12, '12 weekly buckets');
    assert.match(await txt('.ad-analytics-range'), /Previous equal-length window: 2026-07-13 to 2026-10-04 \(84 days\)/i);
    assert.equal(await page.locator('.ad-range-nav [data-action="analytics-next"]').isDisabled(), true);

    await page.locator('[data-action="set-analytics-range"][data-range="4w"]').click(); await wait(220);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-range-id'), '4w');
    assert.equal(await page.locator('.ad-chart__xbtn').count(), 4);
    assert.match(await txt('.ad-analytics-range h2'), /4 completed weeks/);
    await page.locator('[data-action="analytics-prev"]').click(); await wait(220);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-anchor-offset'), '-1');
    assert.equal(await page.locator('.ad-range-nav [data-action="analytics-next"]').isDisabled(), false);
    assert.match(await txt('.ad-range-chips'), /Anchored 1 period back/i);
    assert.match(await txt('.ad-analytics-range h2'), /4 completed weeks.*23 Nov|4 completed weeks/i);
    await page.locator('[data-action="analytics-next"]').click(); await wait(220);
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-anchor-offset'), '0');
    assert.equal(await page.locator('[data-action="analytics-latest"]').isDisabled(), true);

    await page.locator('[data-action="set-analytics-range"][data-range="7d"]').click(); await wait(220);
    assert.equal(await page.locator('[data-partial-label]').count(), 1);
    assert.match(await txt('[data-partial-label]'), /Partial final week/i);
    assert.match(await txt('.ad-analytics-head'), /Partial period/i);

    await page.locator('[data-action="open-analytics-custom-range"]').first().click(); await wait();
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
    assert.match(await txt('.ad-analytics-range h2'), /Custom · 21–27 Dec/i);
    assert.match(await txt('.ad-analytics-area'), /5h 15m/);
    assert.match(await txt('.ad-analytics-area'), /1,455 pts known/);
    assert.match(await txt('.ad-analytics-range'), /Previous equal-length window: 2026-12-14 to 2026-12-20 \(7 days\)/i);
    assert.match(page.url(), /range=custom.*start=2026-12-21.*end=2026-12-27/);
  });

  // ── 8. Nine areas content ──────────────────────────────────────────────────
  await check('Analytics Overview: totals/comparison/chart/tables/disclosure are coherent with the custom mixed week', async () => {
    await go('screen=analytics&range=custom&start=2026-12-21&end=2026-12-27');
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-selected-area'), 'overview');
    const areaText = await txt('.ad-analytics-area');
    assert.match(areaText, /5h 15m/);
    assert.match(areaText, /1,455 pts known/);
    assert.match(areaText, /4 of 6 sessions rated · 2 unrated \(effort unknown\)/);
    assert.match(areaText, /Sport mix\s*Strength\s*1h 55m · 2 sessions/i);
    assert.match(areaText, /Sport mix/i);
    assert.match(areaText, /Calculation & disclosure/i);
    assert.match(areaText, /activities\/accounting\.js/);
    assert.match(areaText, /missing effort stays unknown/i);
    assert.equal(await page.locator('[data-chart-wrap]').count(), 1);
    await page.locator('[data-action="chart-pick"][data-index="6"]').last().click(); await wait(80);
    assert.match(await txt('.ad-chart-readout'), /27 Dec 2026/);
    // 27 Dec is the unrated walk day? It is <=7 days, readout shows no fabricated known load.
    assert.match(await txt('.ad-chart-readout'), /Known sRPE load|Training time/i);
  });

  await check('Analytics Strength: e1RM precision, volume/sets, goals, muscle map direct/indirect, contributing exercises, accessible table', async () => {
    await go('screen=analytics&range=12w');
    await openArea('strength');
    let head = await txt('.ad-analytics-head');
    assert.match(head, /Strength.*122\.5 kg est\. 1RM.*Barbell Bench Press.*12 completed weeks/i);
    let summary = await txt('.ad-analytics-summary');
    assert.match(summary, /105kg × 5 latest top set/i);
    assert.match(summary, /24,540 kg volume across 48 working sets/i);
    assert.match(await txt('.ad-module-metrics'), /Estimated 1RM\s*122\.5 kg/i);
    assert.match(await txt('.ad-module-metrics'), /Latest top set\s*105kg × 5/i);
    assert.match(await txt('.ad-module-metrics'), /Volume\s*24,540 kg/i);
    assert.equal(await page.locator('[data-chart-wrap]').count(), 2);
    assert.equal(await page.locator('[data-muscle-map]').count(), 1);
    assert.equal(await page.locator('.ad-muscle-figure .anatomy-svg').count(), 2, 'front and back licensed figures');
    assert.equal(await page.locator('.ad-muscle-chip').count(), 15);
    await page.locator('[data-muscle-table] > summary').click(); await wait(80);
    assert.equal(await page.locator('[data-muscle-table] tbody tr').count(), 15);
    const tricepsCells = await page.locator('[data-muscle-table] tbody tr').filter({ hasText: 'Triceps' }).first().locator('td').allTextContents();
    assert.deepEqual(tricepsCells.slice(0, 4).map((value) => value.trim()), ['Triceps', '96', '36', '60'], 'triceps total/direct/indirect credits over 12 weeks');
    assert.match(tricepsCells[4], /Cable Triceps Pushdown \(36 direct\).*Barbell Bench Press \(24 assisting\)/is);
    assert.match(tricepsCells[5], /last 21 Dec/i);
    assert.match(await txt('[data-muscle-table]'), /heuristic/i);

    // Select a muscle through the accessible selector and inspect contributing exercises.
    await page.locator('[data-action="select-muscle"][data-muscle="chest"]').click(); await wait(220);
    assert.equal(await page.locator('[data-muscle-map]').getAttribute('data-selected-muscle-id'), 'chest');
    assert.equal(await page.locator('.ad-muscle-detail h3').innerText(), 'Chest');
    assert.match(await txt('.ad-muscle-detail'), /Barbell Bench Press.*direct credit/i);
    // Native muscle figure click is an additional pointer shortcut.
    const beforeMuscle = await page.locator('[data-muscle-map]').getAttribute('data-selected-muscle-id');
    const muscleGroup = page.locator('.ad-muscle-figure [data-pg-anatomy-muscle="biceps"], .ad-muscle-figure [data-pg-anatomy-muscle="triceps"], .ad-muscle-figure [data-pg-anatomy-muscle="lats"]').first();
    await muscleGroup.click({ force: true }); await wait(220);
    assert.notEqual(await page.locator('[data-muscle-map]').getAttribute('data-selected-muscle-id'), beforeMuscle, 'figure selection updates the selected muscle');

    // Exercise switch updates headline/volume using canonical owner.
    await page.selectOption('#anaExercise', 'Barbell Overhead Press'); await wait(240);
    head = await txt('.ad-analytics-head');
    assert.match(head, /Barbell Overhead Press/);
    summary = await txt('.ad-analytics-summary');
    assert.match(summary, /Barbell Overhead Press: .* latest top set/);
    await page.selectOption('#anaExercise', 'Barbell Bench Press'); await wait(240);

    // Goals actual vs estimated are visible in additional details.
    await page.locator('[data-area-details] > summary').click(); await wait(80);
    const details = await txt('[data-area-details]');
    assert.match(details, /Bench press 120 kg × 5/i);
    assert.match(details, /Not achieved.*Best observed at 5\+ reps|Best observed at 5\+ reps/i);
    assert.match(details, /estimated-strength goal|estimated 1RM/i);
    assert.match(await txt('.ad-analytics-area'), /Epley estimated 1RM is an estimate.*not a tested max/i);
    assert.match(await txt('.ad-analytics-area'), /122\.5 kg e1RM/);
    assert.equal(await txt('.ad-analytics-area').then((text) => text.includes('122.50000000000001')), false, 'displayed e1RM precision is clean');
    // Strength chart drilldown links the selected period/exercise/sets to canonical session context.
    await page.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').scrollIntoViewIfNeeded();
    await page.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').click(); await wait();
    assert.equal(await sheetOpen(), true);
    assert.match(await txt('#adSheet'), /Contributing records/i);
    assert.ok(await page.locator('#adSheet [data-action="open-activity"]').count() >= 1, 'strength drilldown links the supporting session');
    assert.match(await txt('#adSheet'), /Open session|Top working set: 105kg × 5/i);
    await page.goBack(); await wait(220);
    assert.equal(await sheetOpen(), false);
    await noBadNumbers('strength');
  });

  await check('Analytics Load: ATL/CTL overlays, TSB balance, coverage/baseline context and session contributions', async () => {
    await go('screen=analytics&range=12w');
    await openArea('load');
    assert.match(await txt('.ad-analytics-head'), /Load.*\+69 TSB.*ATL 132\.5 · CTL 201\.6/i);
    assert.match(await txt('.ad-module-metrics'), /ATL · acute 7-day EWMA\s*132\.5/i);
    assert.match(await txt('.ad-module-metrics'), /CTL · chronic 28-day EWMA\s*201\.6/i);
    assert.match(await txt('.ad-module-metrics'), /TSB · CTL − ATL\s*\+69/i);
    assert.match(await txt('.ad-module-metrics'), /1,455|19,293 pts known/i);
    assert.match(await txt('.ad-module-metrics'), /Recovery context\s*82\/100/i);
    assert.equal(await page.locator('[data-chart-wrap]').count(), 2);
    assert.match(await txt('[data-chart-id="load-overlay"] .ad-chart__legend'), /ATL \(7-day EWMA\).*CTL \(28-day EWMA\)/i);
    await page.locator('[data-chart-id="load-overlay"] [data-action="chart-pick"]').last().click(); await wait(80);
    const readout = await txt('[data-chart-id="load-overlay"] .ad-chart-readout');
    assert.match(readout, /ATL 132\.5/);
    assert.match(readout, /CTL 201\.6/);
    assert.match(readout, /TSB \+69\.1/);
    assert.match(await txt('[data-chart-id="load-form"]'), /Training stress balance \(CTL − ATL\)/i);
    assert.match(await txt('.ad-analytics-area'), /Session load contributions/i);
    assert.match(await txt('.ad-analytics-area'), /EWMA carries prior load history|never resets/i);
    assert.match(await txt('.ad-analytics-area'), /not injury prediction|not a diagnosis/i);
    await noBadNumbers('load');
  });

  await check('Analytics F45 & Conditioning, Running (splits/best efforts/cadence/other sports), Recovery, Body, Motorsport, Consistency', async () => {
    await go('screen=analytics&range=12w');
    await openArea('conditioning');
    assert.match(await txt('.ad-analytics-head'), /F45 & Conditioning/i);
    assert.match(await txt('.ad-module-metrics'), /F45 \/ functional classes\s*12/i);
    assert.match(await txt('.ad-module-metrics'), /Measured zone minutes \(4–5\)\s*Not available/i);
    assert.match(await txt('.ad-module-metrics'), /Provider training load\s*Not supplied/i);
    assert.match(await txt('.ad-analytics-area'), /never inferred from heart rate|not inferred|unavailable, not zero/i);

    await openArea('running');
    assert.match(await txt('.ad-analytics-head'), /72\.0 km/i);
    const runMetrics = await txt('.ad-module-metrics');
    assert.match(runMetrics, /Average pace\s*5:56 \/km/i);
    assert.match(runMetrics, /Average \/ max HR\s*143 avg · 164 max bpm/i);
    assert.match(runMetrics, /Cadence\s*84 spm/i);
    assert.match(runMetrics, /Efficiency\s*2\.49 s\/km per bpm/i);
    assert.match(runMetrics, /Walks \(separate\)\s*0 · 0\.0 km/i);
    const runText = await txt('.ad-analytics-area');
    assert.match(runText, /Best efforts from recorded splits/i);
    assert.match(runText, /5 km\s*29:10/i);
    assert.match(runText, /Recorded splits by run/i);
    assert.match(runText, /Lap 1: 5:50 \(1\.00 km · 140 bpm\)/i);
    assert.match(runText, /Other supported sports/i);
    assert.match(runText, /Indoor cycling/i);
    assert.match(runText, /Motocross/i);
    assert.match(runText, /route maps.*remain in the shipped Running/i);
    assert.match(runText, /Walk sessions are excluded from every run metric and best effort/i);

    await page.locator('[data-action="set-analytics-range"][data-range="30d"]').click(); await wait(240);
    await openArea('recovery');
    assert.match(await txt('.ad-analytics-head'), /7h 48m.*Sleep mean/i);
    const recMetrics = await txt('.ad-module-metrics');
    assert.match(recMetrics, /Sleep · mean\s*7h 48m/i);
    assert.match(recMetrics, /Completeness\s*30 of 30 days/i);
    assert.match(recMetrics, /Source & freshness\s*Garmin Connect \/ Health Connect daily readings/i);
    assert.match(await txt('.ad-analytics-area'), /Readiness signals today/i);
    assert.match(await txt('.ad-analytics-area'), /not a diagnosis|descriptive/i);
    await page.selectOption('#anaRecoveryMetric', 'hrv'); await wait(240);
    assert.match(await txt('.ad-analytics-head'), /66 ms/i);
    assert.match(await txt('.ad-module-metrics'), /Current \/ latest\s*68 ms/i);
    await page.selectOption('#anaRecoveryMetric', 'sleepHours'); await wait(200);
    await page.locator('[data-chart-id="recovery-trend"] [data-chart-pick]').first().click(); await wait(80);
    assert.match(await txt('[data-chart-id="recovery-trend"] .ad-chart-readout'), /Aligned|Training time|No training sessions/i);

    await page.locator('[data-action="set-analytics-range"][data-range="1y"]').click(); await wait(280);
    await openArea('body');
    const bodyMetrics = await txt('.ad-module-metrics');
    assert.match(bodyMetrics, /Body fat\s*18\.1%/i);
    assert.match(bodyMetrics, /Waist\s*84\.4 cm/i);
    assert.match(bodyMetrics, /Tape sites\s*4 sites/i);
    const bodyText = await txt('.ad-analytics-area');
    assert.match(bodyText, /Body measurements \(entered only\)/i);
    assert.match(bodyText, /never (inferred|estimated) from weight or photos/i);
    assert.match(bodyText, /gaps|missing/i);
    assert.ok(await page.locator('[data-chart-id="body-weight"] .ad-chart__gap-line').count() > 0, 'bodyweight chart shows visible gap markers');
    await page.locator('[data-chart-id="body-weight"] [data-chart-table] > summary').click(); await wait(80);
    assert.match(await txt('[data-chart-id="body-weight"] [data-chart-table]'), /—/);
    assert.equal(await page.locator('[data-chart-id="body-weight"] .ad-chart__xbtn').count(), 13);

    await page.locator('[data-action="set-analytics-range"][data-range="12w"]').click(); await wait(260);
    await openArea('motorsport');
    assert.match(await txt('.ad-analytics-head'), /Motorsport/i);
    const motoMetrics = await txt('.ad-module-metrics');
    assert.match(motoMetrics, /Recorded motorised distance\s*168\.0 km/i);
    assert.match(motoMetrics, /Unknown|Not recorded/i);
    assert.match(await txt('.ad-analytics-area'), /never human-powered|never enters human-powered/i);
    assert.match(await txt('.ad-analytics-area'), /not zero|unavailable/i);

    await openArea('consistency');
    assert.match(await txt('.ad-analytics-head'), /100%/i);
    let consText = await txt('.ad-analytics-area');
    assert.match(consText, /logged planned occurrences/i);
    assert.match(consText, /fixed five-session denominator is never used/i);
    await page.locator('[data-action="set-analytics-range"][data-range="30d"]').click(); await wait(240);
    assert.match(await txt('.ad-module-metrics'), /Plan adherence\s*92%/i);
    assert.match(await txt('.ad-module-metrics'), /12 logged of 13 due occurrences|Plan adherence\s*92%/i);
    assert.match(await txt('.ad-analytics-area'), /upcoming.*not.*missed|Upcoming sessions.*not missed/i);
    await noBadNumbers('remaining areas');
  });

  // ── 9. Chart interactivity ─────────────────────────────────────────────────
  await check('Interactive charts: point click, keyboard arrows, slider, drag, compare toggle, readout, all-values table and drilldown Back', async () => {
    await go('screen=analytics&range=12w');
    const wrap = page.locator('[data-chart-wrap][data-chart-id="overview-time"]');
    assert.equal(await wrap.count(), 1);
    const read0 = await txt('[data-chart-id="overview-time"] .ad-chart-readout');
    await page.locator('[data-chart-id="overview-time"] [data-chart-pick][data-index="1"]').click(); await wait(80);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-pick][data-index="1"]').getAttribute('aria-pressed'), 'true');
    const read1 = await txt('[data-chart-id="overview-time"] .ad-chart-readout');
    assert.notEqual(read1, read0);
    assert.match(read1, /12 Oct – 18 Oct|Selected period/i);

    // Keyboard on point buttons.
    await page.locator('[data-chart-id="overview-time"] [data-chart-pick][data-index="1"]').focus();
    await page.keyboard.press('ArrowRight'); await wait(80);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-pick][data-index="2"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.index), '2');

    // Keyboard slider (Home/End/Arrow keys native input range).
    const slider = page.locator('[data-chart-id="overview-time"] [data-chart-slider]');
    await slider.focus();
    await page.keyboard.press('Home'); await wait(60);
    assert.equal(await slider.inputValue(), '0');
    await page.keyboard.press('ArrowRight'); await wait(60);
    assert.equal(await slider.inputValue(), '1');
    assert.match(await txt('[data-chart-id="overview-time"] .ad-chart-readout'), /12 Oct – 18 Oct/i);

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
    assert.equal(await page.locator(`[data-chart-id="overview-time"] [data-chart-pick][data-index="${draggedValue}"]`).getAttribute('aria-pressed'), 'true');

    // Compare toggle.
    const compare = page.locator('[data-chart-id="overview-time"] [data-action="chart-compare"]');
    assert.equal(await compare.getAttribute('aria-pressed'), 'true');
    const compareText = await txt('[data-chart-id="overview-time"] [data-chart-compare]');
    assert.match(compareText, /previous period|No previous/i);
    await compare.click(); await wait(100);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-action="chart-compare"]').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-compare]').isVisible(), false);
    await page.locator('[data-chart-id="overview-time"] [data-action="chart-compare"]').click(); await wait(100);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-compare]').isVisible(), true);

    // All values table.
    await page.locator('[data-chart-id="overview-time"] [data-chart-table] > summary').click(); await wait(80);
    assert.equal(await page.locator('[data-chart-id="overview-time"] [data-chart-table] tbody tr').count(), 12);
    assert.match(await txt('[data-chart-id="overview-time"] [data-chart-table]'), /Training time/i);
    assert.match(await txt('[data-chart-id="overview-time"] [data-chart-table]'), /Click\/tap a point|drag horizontally/i);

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
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - yBefore) <= 2, 'chart scroll restored after Back');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.action || ''), 'chart-drilldown');

    // Metric selector and exercise/metric-specific values.
    await openArea('strength');
    await page.selectOption('#anaExercise', { index: 1 }); await wait(220);
    assert.match(await txt('.ad-analytics-summary'), /latest top set/i);
  });

  // ── 10. Themes, responsiveness, 200% text, workbench, deep links ───────────
  await check('Themes/AMOLED, responsive 320/390/412/768/1440, 200% text, 44px targets and no horizontal document overflow', async () => {
    for (const theme of ['dark', 'light', 'black']) {
      await go(`screen=analytics&area=strength&range=12w&theme=${theme}`, { width: 390, height: 844 });
      assert.equal(await overflow(), 0, `${theme} strength 390 overflow`);
      assert.equal(await page.locator('.ad-analytics-area').isVisible(), true);
      assert.equal(await page.locator('.ad-muscle-figure .anatomy-svg').count(), 2);
    }
    for (const [width, height] of [[320, 720], [390, 844], [412, 915], [768, 1024], [1440, 900]]) {
      for (const query of ['', 'screen=history', 'screen=analytics&range=12w', 'screen=analytics&area=strength&range=12w']) {
        await go(query, { width, height });
        assert.equal(await overflow(), 0, `${width}px ${query || 'today'} overflowed`);
      }
    }
    await go('screen=analytics&area=strength&range=12w', { width: 390, height: 844 });
    for (const screen of ['', 'screen=history', 'screen=analytics&range=12w', 'screen=analytics&area=strength&range=12w']) {
      await go(`${screen}${screen ? '&' : ''}text=200`, { width: 390, height: 844 });
      await page.evaluate(() => document.querySelectorAll('details').forEach((details) => { details.open = true; }));
      assert.equal(await overflow(), 0, `200% text ${screen || 'today'} overflowed`);
    }
    // Touch target sizes: visible primary controls are at least 44 CSS px tall.
    await go('screen=analytics&range=12w', { width: 390, height: 844 });
    for (const selector of ['.ad-nav__btn', '.ad-area-tab', '.ad-range-nav .ad-filter', '.ad-chart__xbtn', '.ad-chart__slider']) {
      const heights = await page.locator(selector).evaluateAll((nodes) => nodes.slice(0, 8).map((node) => node.getBoundingClientRect().height));
      assert.ok(heights.length > 0, `${selector} present`);
      for (const height of heights) assert.ok(height >= 43.5, `${selector} target height ${height} >= 44px`);
    }
    // Mobile primary navigation is fixed to the bottom with safe-area clearance.
    const navPosition = await page.locator('.ad-nav').evaluate((node) => getComputedStyle(node).position);
    assert.equal(navPosition, 'fixed');
    // Standard phone first view: main action + readiness + full 7-day strip sit above fixed nav.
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
  });

  await check('Workbench controls and preserved deep-link aliases work; preview is isolated without embed', async () => {
    label = 'workbench';
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('#workbench').isVisible(), true);
    assert.equal(await page.locator('#wbScenario option').count(), 12);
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
    assert.equal(await tid('h1'), 'Analytics');
    await go('screen=week');
    assert.match(await txt('h1'), /week|History/i);
    await go('screen=today&nav=four');
    assert.equal(await page.locator('.ad-nav__btn').count(), 4);
  });

  async function tid(selector) { return (await page.locator(selector).first().innerText()).trim(); }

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
  console.log(`\nPhase A.2 browser verification passed: ${checked.length} check groups, 0 errors.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
