// =============================================================================
// OpenHybrid 0.42 — Athlete Dashboard Phase A.1 browser verification
// -----------------------------------------------------------------------------
// Real-Chromium assertions for the visible corrections: calendar weekdays,
// unknown-load rendering, rep-specific vs estimated goal semantics, mixed
// planned/recorded days, configurable indicators, expandable analytical
// modules, visual prerequisites, responsive overflow, 200% text, zero external
// requests and no device storage writes. Synthetic data only.
//
//   node scripts/athlete-dashboard-042-browser-check.mjs
// =============================================================================
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW_PATH = 'prototype/athlete-dashboard-0.42/';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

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
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

const weekdayKey = (iso) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${iso}T12:00:00Z`).getUTCDay()];
const shortOf = (key) => ({ sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' }[key]);

async function main() {
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}/${PREVIEW_PATH}`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  const externalRequests = [];
  let label = 'boot';
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`${label}: console ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`${label}: pageerror ${error.message}`));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) externalRequests.push(request.url());
  });

  const go = async (query, { width = 1440, height = 900 } = {}) => {
    label = query;
    await page.setViewportSize({ width, height });
    await page.goto(`${base}?embed=1&${query}`, { waitUntil: 'networkidle' });
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const text = (selector) => page.locator(selector).innerText();
  const checked = [];
  const check = async (name, fn) => {
    await fn();
    checked.push(name);
    console.log(`ok ${checked.length} — ${name}`);
  };

  await check('all scenarios and screens load with zero console/page errors', async () => {
    for (const scenario of ['experienced', 'partial', 'empty', 'stale', 'planning', 'unrated']) {
      for (const screen of ['today', 'week', 'progress']) {
        await go(`screen=${screen}&scenario=${scenario}`);
        assert.equal(await overflow(), 0, `${scenario}/${screen} overflow`);
      }
    }
  });

  await check('R1: week and last-7 weekday labels come from real dates across month/year boundary', async () => {
    await go('screen=week&week=2026-12-30');
    const bars = await page.locator('.ad-bar').evaluateAll((nodes) => nodes.map((node) => ({
      date: node.getAttribute('data-date'),
      weekday: node.querySelector('span')?.textContent?.trim(),
      aria: node.getAttribute('aria-label'),
    })));
    assert.equal(bars.length, 7);
    assert.deepEqual(bars.map((bar) => bar.date), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05']);
    for (const bar of bars) {
      const expected = shortOf(weekdayKey(bar.date));
      assert.equal(bar.weekday, expected, `${bar.date} weekday`);
      assert.match(bar.aria, new RegExp(expected === 'Thu' ? 'Thursday' : expected === 'Fri' ? 'Friday' : expected === 'Wed' ? 'Wednesday' : expected === 'Sat' ? 'Saturday' : expected === 'Sun' ? 'Sunday' : expected === 'Mon' ? 'Monday' : 'Tuesday'));
    }
    const dayRows = await text('#adContent');
    assert.match(dayRows, /Thu 31 Dec/);
    assert.match(dayRows, /Fri 1 Jan/);

    await go('screen=today');
    const strip = await page.locator('.ad-week-strip .ad-day').evaluateAll((nodes) => nodes.map((node) => ({
      date: node.getAttribute('data-date'),
      name: node.querySelector('.ad-day__name')?.textContent?.trim(),
    })));
    assert.equal(strip.length, 7);
    for (const day of strip) assert.ok(day.name.startsWith(shortOf(weekdayKey(day.date))), `${day.date} strip weekday`);
    assert.match(await text('#adLast7Title'), /Last 7 completed days/);
  });

  await check('R2: unrated week never renders a measured zero load; partial coverage is stated', async () => {
    await go('screen=today&scenario=unrated');
    const unratedToday = await text('.ad-metrics');
    assert.match(unratedToday, /Unknown/);
    assert.match(unratedToday, /0 of 6 sessions rated/);
    assert.match(unratedToday, /6 unrated/);
    assert.equal(/\b0 pts\b/.test(unratedToday), false);

    await go('screen=week&scenario=unrated');
    const unratedWeek = await text('#adContent');
    assert.match(unratedWeek, /Load unknown|Unknown/);
    assert.match(unratedWeek, /0 of 6 sessions rated/);
    assert.equal(/\b0 pts\b/.test(unratedWeek), false);
    await page.locator('[data-action="open-day"][data-date="2026-12-26"]').first().click();
    const unratedDaySheet = await text('#adSheet');
    assert.match(unratedDaySheet, /Unknown/);
    assert.match(unratedDaySheet, /Unrated|effort unknown/i);
    assert.equal(/\b0 pts\b/.test(unratedDaySheet), false);
    await page.locator('#adSheet [data-action="close-sheet"]').first().click();

    await go('screen=today&scenario=partial');
    const partialToday = await text('.ad-metrics');
    assert.match(partialToday, /1,095/);
    assert.match(partialToday, /pts known/);
    assert.match(partialToday, /3 of 6 sessions rated/);
    assert.match(partialToday, /3 unrated/);
    await go('screen=progress&scenario=partial');
    const partialProgress = await text('.ad-mainchart');
    assert.match(partialProgress, /4,277/);
    assert.match(partialProgress, /pts known/);
    assert.match(partialProgress, /12 of 18 sessions rated/);
    assert.match(partialProgress, /6 unrated \(effort unknown\)/);
    assert.match(partialProgress, /Partially known total/);
  });

  await check('R3: rep-specific goals never show achieved from estimated 1RM alone', async () => {
    await go('screen=progress');
    const goals = page.locator('.ad-goal');
    const benchActual = goals.filter({ hasText: 'Bench press 120 kg × 5' });
    const squatActual = goals.filter({ hasText: 'Squat 140 kg × 5' });
    const benchEstimated = goals.filter({ hasText: 'Bench press 140 kg estimated 1RM' });
    assert.equal(await benchActual.count(), 1);
    assert.equal(await squatActual.count(), 1);
    assert.equal(await benchEstimated.count(), 1);
    const benchText = await benchActual.innerText();
    assert.match(benchText, /Not achieved/);
    assert.match(benchText, /105 kg × 5/);
    assert.match(benchText, /est\. 1RM 122\.5 kg is context only/);
    assert.doesNotMatch(benchText, /Achieved/);
    const benchAria = await benchActual.getAttribute('aria-label');
    assert.match(benchAria, /Not achieved/);
    assert.doesNotMatch(benchAria, /· Achieved/);
    assert.match(await squatActual.innerText(), /Achieved/);
    assert.match(await benchEstimated.innerText(), /Not achieved/);
    assert.match(await benchEstimated.innerText(), /122\.5 kg est\. 1RM/);

    await benchActual.click();
    const sheet = await text('#adSheet');
    assert.match(sheet, /Actual rep-specific performance/);
    assert.match(sheet, /Not achieved/);
    assert.match(sheet, /can never satisfy a rep-specific goal/);
    assert.match(sheet, /120 kg × 5/);
    await page.locator('#adSheet [data-action="close-sheet"]').first().click();
  });

  await check('R4: indicators can be replaced, added, hidden, reordered and drive Progress charts', async () => {
    await go('screen=today');
    let metricsText = await text('.ad-metrics');
    assert.match(metricsText, /Rated load/);
    assert.match(metricsText, /Bench Press/);
    assert.match(metricsText, /Running distance/);
    assert.equal(/5 km time/.test(metricsText), false);

    await page.locator('[data-action="open-customise"]').first().click();
    await page.locator('[data-action="set-indicator-lift"]').first().selectOption('Barbell Back Squat');
    await page.locator('#adIndicatorAdd').selectOption('consistency');
    await page.locator('[data-action="add-indicator"]').click();
    await page.locator('[data-action="toggle-indicator"]').first().click();
    // Move Consistency above Running in the personalisation list.
    const consistencyRow = page.locator('.ad-indicator-row').filter({ hasText: 'Consistency' });
    await consistencyRow.locator('[data-action="move-indicator"][data-dir="up"]').click();
    await page.locator('#adSheet [data-action="close-sheet"]').first().click();

    const order = await page.locator('.ad-metric__label > span').allInnerTexts();
    assert.deepEqual(order.map((entry) => entry.trim()), ['Back Squat', 'Consistency', 'Running distance']);
    metricsText = await text('.ad-metrics');
    assert.match(metricsText, /Back Squat/);
    assert.match(metricsText, /140/);
    assert.match(metricsText, /kg × 5/);
    assert.doesNotMatch(metricsText, /Rated load/);
    assert.doesNotMatch(metricsText, /Bench Press/);
    assert.match(metricsText, /Consistency/);
    assert.equal(await page.evaluate(() => localStorage.length), 0);

    await page.locator('.ad-switch__btn').filter({ hasText: 'Progress' }).click();
    await page.waitForSelector('#adExploreTitle');
    const metricButtons = await page.locator('[aria-label="Progress metric"] .ad-switch__btn').allInnerTexts();
    assert.ok(metricButtons.includes('Rated load'));
    assert.ok(metricButtons.includes('Back Squat'));
    assert.ok(metricButtons.includes('Running'));
    assert.equal(metricButtons.includes('5 km'), false);
    assert.equal(metricButtons.includes('Bench'), false);
  });

  await check('R5: morning walk and outstanding planned session both remain visible on Week and day sheet', async () => {
    await go('screen=week&scenario=planning&week=2026-12-28');
    const weekText = await text('#adContent');
    assert.match(weekText, /Morning walk/);
    assert.match(weekText, /Upper A/);
    assert.match(weekText, /Planned/);
    assert.match(await text('.ad-intro'), /Current calendar week/);
    await page.locator('.ad-bar[data-date="2026-12-28"]').click();
    const sheet = await text('#adSheet');
    assert.match(sheet, /Recorded sessions/i);
    assert.match(sheet, /Morning walk/);
    assert.match(sheet, /Planned sessions/i);
    assert.match(sheet, /Upper A/);
    assert.match(sheet, /Planned/);
    assert.doesNotMatch(sheet, /Completed/);
    await page.locator('#adSheet [data-action="close-sheet"]').first().click();
  });

  await check('R6: Progress exposes nine expandable modules with disclosures and no overflow when expanded', async () => {
    await go('screen=progress', { width: 390, height: 844 });
    const modules = page.locator('.ad-accordion__item');
    assert.equal(await modules.count(), 9);
    const titles = await page.locator('.ad-accordion__copy b').allInnerTexts();
    for (const required of [
      'Strength & rep-specific progression', 'Muscle-group exposure & working sets', 'Running & best efforts',
      'Conditioning & F45', 'Recovery & physiological trends', 'ATL, CTL, TSB & load coverage',
      'Bodyweight & body composition', 'Motorsport & enduro', 'Consistency & plan adherence',
    ]) assert.ok(titles.includes(required), `missing module ${required}`);
    await page.evaluate(() => document.querySelectorAll('details').forEach((details) => { details.open = true; }));
    assert.equal(await overflow(), 0);
    const explore = await text('.ad-explore');
    assert.match(explore, /Source owners:/);
    assert.match(explore, /Calculation:/);
    assert.match(explore, /Freshness:/);
    assert.match(explore, /Coverage:/);
    assert.match(explore, /Limitations:/);
    assert.match(explore, /Missing data:/);
    assert.match(explore, /ATL/);
    assert.match(explore, /CTL/);
    assert.match(explore, /TSB/);
    assert.match(explore, /Sleep/);
    assert.match(explore, /7h 48m/);
    assert.match(explore, /Not recorded/);
    assert.match(explore, /Partial period:/);
    const strengthModule = modules.filter({ hasText: 'Strength & rep-specific progression' });
    assert.match(await strengthModule.innerText(), /Bench press 120 kg × 5/);
    assert.match(await strengthModule.innerText(), /Not achieved/);

    await go('screen=progress&scenario=empty', { width: 390, height: 844 });
    await page.evaluate(() => document.querySelectorAll('details').forEach((details) => { details.open = true; }));
    assert.equal(await overflow(), 0);
    assert.equal(await page.locator('.ad-accordion__item').count(), 9);
    const emptyExplore = await text('.ad-explore');
    assert.match(emptyExplore, /Missing data:/);
  });

  await check('R7: sleep h+m, compact mobile readiness, History access, clean labels and themes', async () => {
    await go('screen=today', { width: 390, height: 844 });
    assert.equal(await page.locator('.ad-switch').first().locator('.ad-switch__btn').allInnerTexts().then((labels) => labels.join('|')), 'Today|Week|Progress');
    assert.equal((await text('body')).includes('A · Today'), false);
    assert.equal((await text('body')).includes('B · Week'), false);
    assert.equal((await text('body')).includes('C · Progress'), false);
    assert.match(await page.locator('.ad-signal').innerText(), /Sleep\s*\n?7h 48m/);
    assert.match(await text('body'), /7h 48m/);
    const readinessBox = await page.locator('[data-readiness-panel]').boundingBox();
    assert.ok(readinessBox && readinessBox.height <= 240, `mobile readiness panel height ${readinessBox?.height} should be compact (reference ~230px)`);
    const historyButton = page.locator('.ad-history-btn');
    assert.equal(await historyButton.isVisible(), true);
    assert.match(await historyButton.innerText(), /History/);
    await historyButton.click();
    assert.match(await text('h1'), /Your training week/);
    assert.equal(await historyButton.getAttribute('aria-current'), 'page');
    // History access stays prominent on Progress and at 320px.
    await go('screen=progress', { width: 320, height: 720 });
    assert.equal(await page.locator('.ad-history-btn').isVisible(), true);
    assert.equal(await overflow(), 0);
    // Themes + accent remain token-driven and overflow-free.
    for (const theme of ['dark', 'light', 'black']) {
      await go(`screen=today&theme=${theme}`, { width: 390, height: 844 });
      assert.equal(await overflow(), 0);
      assert.equal(await page.locator('[data-readiness-panel]').isVisible(), true);
    }
    await go('screen=today&text=200', { width: 390, height: 844 });
    assert.equal(await overflow(), 0);
  });

  await check('responsive overflow checks pass at 320/390/412/768/1440 and 200% text', async () => {
    for (const [width, height] of [[320, 720], [390, 844], [412, 915], [768, 1024], [1440, 900]]) {
      for (const screen of ['today', 'week', 'progress']) {
        await go(`screen=${screen}`, { width, height });
        if (screen === 'progress') await page.evaluate(() => document.querySelectorAll('details').forEach((details) => { details.open = true; }));
        assert.equal(await overflow(), 0, `${screen} at ${width}px overflowed`);
      }
    }
    for (const screen of ['today', 'week', 'progress']) {
      await go(`screen=${screen}&text=200`, { width: 390, height: 844 });
      if (screen === 'progress') await page.evaluate(() => document.querySelectorAll('details').forEach((details) => { details.open = true; }));
      assert.equal(await overflow(), 0, `${screen} at 200% text overflowed`);
    }
  });

  await check('zero external requests and zero localStorage writes across interactions', async () => {
    await go('screen=today');
    await page.locator('[data-action="open-customise"]').first().click();
    await page.locator('#adSheet [data-action="close-sheet"]').first().click();
    await page.locator('.ad-history-btn').click();
    await go('screen=progress');
    await page.locator('.ad-accordion__item summary').first().click();
    assert.deepEqual(externalRequests, []);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    assert.deepEqual(errors, []);
  });

  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  console.log(`\nBrowser verification passed: ${checked.length} checks, ${checked.length} assertions groups, 0 errors.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
