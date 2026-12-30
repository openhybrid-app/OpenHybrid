// =============================================================================
// OpenHybrid 0.42 Phase A.3 — review-correction browser verification
// -----------------------------------------------------------------------------
// Real-Chromium checks over the isolated read-only preview for the A.3 review
// corrections R1–R5: canonical strength volumes, previous-period chart series
// across all nine areas, compact Today/Analytics hierarchy, five-item preferred
// navigation with four-tab alternative, URL/Back/focus preservation, phone
// first-view fit, accessibility targets, themes/200% text and isolation.
// Synthetic data only; no production code, storage or network is touched.
//
//   node scripts/athlete-dashboard-042-a3-browser-check.mjs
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
const AREAS = ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'];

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
    window.__a3Writes = 0;
    for (const method of ['setItem', 'removeItem', 'clear']) {
      Storage.prototype[method] = function blockedStorageWrite() {
        window.__a3Writes += 1;
        throw new Error(`Device storage write blocked: ${method}`);
      };
    }
    indexedDB.open = () => { window.__a3Writes += 1; throw new Error('IndexedDB open blocked'); };
  });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  let label = 'boot';
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`${label}: console ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`${label}: pageerror ${error.message}`));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname) && !['data:', 'blob:'].includes(url.protocol)) external.push(request.url());
  });

  const go = async (query = '', { width = 1440, height = 900 } = {}) => {
    label = query || 'today';
    await page.setViewportSize({ width, height });
    await page.goto(`${base}?embed=1${query ? `&${query}` : ''}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(90);
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const txt = async (selector) => ((await page.locator(selector).first().textContent()) || '').replace(/\s+/g, ' ').trim();
  const inner = async (selector) => ((await page.locator(selector).first().innerText()) || '').replace(/\s+/g, ' ').trim();
  const sheetOpen = () => page.locator('#adSheet').evaluate((dialog) => dialog.open);
  const wait = (ms = 140) => page.waitForTimeout(ms);
  const openArea = async (area) => { await page.locator(`.ad-area-tab[data-area="${area}"]`).click(); await wait(220); };
  const openDetails = async (selector) => {
    const details = page.locator(selector).first();
    if (await details.count()) {
      if (!(await details.evaluate((node) => node.hasAttribute('open')))) await details.locator('summary').first().click();
      await wait(70);
    }
  };
  const closeSheet = async () => { await page.locator('#adSheet [data-action="close-sheet"]').first().click(); await wait(180); };
  const checked = [];
  const check = async (name, fn) => {
    await fn();
    checked.push(name);
    console.log(`ok ${String(checked.length).padStart(2, '0')} — ${name}`);
  };

  await check('R3 Today: compact contextual barbell hero, compact Brief, Today/28-day readiness columns, compact freshness, strip, cards; no engineering leakage', async () => {
    await go('', { width: 1440, height: 900 });
    assert.equal(await page.locator('.ad-hero').getAttribute('data-art-topic'), 'strength');
    assert.equal(await page.locator('.ad-hero__art').getAttribute('data-artwork-topic'), 'strength');
    assert.ok(await page.locator('.ad-hero__art rect').count() >= 5, 'barbell artwork drawn with bar/plates');
    assert.equal(await page.locator('.ad-hero__art use[href="#disc"]').count(), 2);
    const brief = await inner('.ad-brief');
    assert.doesNotMatch(brief, /Upper A is today’s session/i);
    assert.match(brief, /Training Brief/i);
    assert.match(brief, /Barbell Bench Press · 4 × 5/i);
    assert.match(brief, /Readiness 82 \/ 100/i);
    assert.match(brief, /Load balance 0\.48× usual/i);
    assert.match(brief, /Next: Lower A · 31 Dec/i);
    assert.ok(await page.locator('.ad-brief__fact').count() <= 3, 'Brief facts stay compact');
    const readiness = await inner('[data-readiness-panel]');
    assert.match(readiness, /Readiness.*Updated today · Garmin Connect · high confidence/i);
    assert.match(readiness, /TODAY.*28-DAY BASELINE/i);
    assert.match(readiness, /Sleep\s*7h 48m\s*7h 51m/i);
    assert.match(readiness, /HRV\s*68 ms\s*66 ms/i);
    assert.match(readiness, /Resting heart rate\s*49 bpm\s*49 bpm/i);
    assert.equal(await page.locator('.ad-week-strip .ad-day').count(), 7);
    assert.equal(await page.locator('.ad-metrics .ad-metric').count(), 3);
    // Hidden engineering terms/filenames must not appear in normal visible copy (closed disclosures excluded).
    const visible = await page.locator('#adRoot').innerText();
    assert.doesNotMatch(visible, /EWMA|\bsRPE\b|\be1RM\b|\.js\b|\bcanonical\b|\bowner\b|\bschema\b|\bproduction\b/i, 'Today visible copy is athlete-facing');
    // Compact mobile first view: hero + Brief + readiness + seven-day strip fit above fixed nav.
    for (const [width, height] of [[390, 844], [412, 915]]) {
      await go('', { width, height });
      const fit = await page.evaluate(() => {
        const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect();
        return {
          heroHeight: rect('.ad-hero')?.height,
          briefHeight: rect('.ad-brief')?.height,
          stripBottom: rect('.ad-strip-panel')?.bottom,
          navTop: rect('.ad-nav')?.top,
          days: document.querySelectorAll('.ad-week-strip .ad-day').length,
        };
      });
      assert.ok(fit.heroHeight < 260, `${width}: contextual hero is compact (${Math.round(fit.heroHeight)}px)`);
      assert.ok(fit.briefHeight < 280, `${width}: Brief is compact (${Math.round(fit.briefHeight)}px)`);
      assert.equal(fit.days, 7);
      assert.ok(fit.stripBottom <= fit.navTop, `${width}: Today decision + Brief + readiness + strip above fixed nav (${Math.round(fit.stripBottom)} <= ${Math.round(fit.navTop)})`);
    }
    // Athletic / Overview / artwork-off remain preserved (via Personalise sheet).
    await go('', { width: 1440, height: 900 });
    await page.locator('[data-action="open-customise"]').click(); await wait();
    assert.match(await inner('#adSheet'), /Navigation & Today composition/i);
    await page.locator('#adSheet [data-action="set-today-style"][data-value="athletic"]').click(); await wait();
    assert.equal(await page.locator('#adSheet').evaluate((dialog) => dialog.open), true);
    await closeSheet();
    assert.equal(await page.locator('.ad-hero__stats').isVisible(), true);
    await page.locator('[data-action="open-customise"]').click(); await wait();
    await page.locator('#adSheet [data-action="set-today-style"][data-value="overview"]').click(); await wait();
    await closeSheet();
    assert.equal(await page.locator('.ad-hero__art').count(), 0, 'Overview style stays text-led without art');
    await page.locator('[data-action="open-customise"]').click(); await wait();
    await page.locator('#adSheet [data-action="set-today-style"][data-value="performance"]').click();
    await page.locator('#adSheet [data-action="set-artwork"][data-value="off"]').click(); await wait();
    await closeSheet();
    assert.equal(await page.locator('.ad-hero__art').count(), 0, 'artwork-off control preserved');
  });

  await check('R4 Analytics compact hierarchy: nine-area selector, compact range/dates, hero metric + change, chart first, expandable method, supporting metrics, no duplicate captions; phone first view all nine areas', async () => {
    await go('screen=analytics&range=12w');
    assert.equal(await page.locator('.ad-area-tab').count(), 9);
    assert.equal(await page.locator('.ad-area-tab.is-active').count(), 1);
    assert.equal(await page.locator('.ad-intro .ad-switch').count(), 0, 'no redundant intro nav/style controls');
    assert.equal(await page.locator('.ad-analytics .ad-range-switch').count(), 1, 'one compact range selector');
    assert.equal(await page.locator('.ad-range-title h2').count(), 1);
    assert.equal(await page.locator('.ad-area-hero').count(), 1);
    assert.equal(await page.locator('.ad-area-hero__value').count(), 1);
    assert.equal(await page.locator('.ad-area-hero__change').count(), 1);
    assert.equal(await page.locator('.ad-analytics-disclosure').evaluate((node) => node.hasAttribute('open')), false, 'methodology starts collapsed');
    assert.match(await txt('[data-area-disclosure] > summary'), /How this is calculated & data notes/i);
    // Normal visible copy (before expanding disclosures) must be athlete-facing.
    const analyticsVisible = await page.locator('#adRoot').innerText();
    assert.doesNotMatch(analyticsVisible, /EWMA|\bsRPE\b|\be1RM\b|\.js\b|\bcanonical\b|\bowner\b|\bschema\b/i);
    // Supporting metric button changes selected series and its readout.
    assert.ok(await page.locator('.ad-support-metric[data-action="chart-metric"]').count() >= 1);
    const firstSupport = page.locator('.ad-support-metric[data-action="chart-metric"]').first();
    await firstSupport.click(); await wait(120);
    assert.equal(await firstSupport.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.ad-chart[data-chart-id="overview-time"]').getAttribute('data-chart-active-series'), '1');
    // Phone first viewport: metric hero + chart plot visible above fixed nav for every area.
    for (const [width, height] of [[390, 844], [412, 915]]) {
      for (const area of AREAS) {
        await go(`screen=analytics&range=12w&area=${area}`, { width, height });
        const fit = await page.evaluate(() => {
          const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect();
          return { heroTop: rect('.ad-area-hero')?.top, plotTop: rect('[data-chart-plot]')?.top, plotBottom: rect('[data-chart-plot]')?.bottom, navTop: rect('.ad-nav')?.top };
        });
        assert.ok(fit.heroTop < fit.navTop, `${width}/${area}: selected metric starts above fixed nav`);
        assert.ok(fit.plotTop < fit.navTop, `${width}/${area}: chart plot starts in first view`);
        assert.ok(fit.plotBottom <= fit.navTop + 4, `${width}/${area}: chart plot fits above fixed nav (${Math.round(fit.plotBottom)} <= ${Math.round(fit.navTop)})`);
        assert.equal(await page.locator("[data-chart-plot] circle.ad-chart__dot").evaluateAll(dots => dots.every(dot => Number(dot.getAttribute("cy")) >= 30 && Number(dot.getAttribute("cy")) <= 196)), true, "Current and previous points stay within the plot");
        assert.equal(await overflow(), 0, `${width}/${area}: no horizontal overflow`);
      }
    }
    // Sport-mix table wraps at 320px with no internal horizontal overflow.
    await go('screen=analytics&range=custom&start=2026-12-21&end=2026-12-27', { width: 320, height: 720 });
    await openDetails('[data-area-details]');
    assert.equal(await overflow(), 0);
    const clipped = await page.evaluate(() => {
      const table = document.querySelector('[data-analytics-table="Sport mix"]');
      return table ? table.scrollWidth - table.clientWidth : 0;
    });
    assert.ok(clipped <= 1, `sport-mix table wraps without internal overflow (${clipped}px)`);
    assert.match(await txt('[data-analytics-table="Sport mix"]'), /Strength\s*1h 55m · 2 sessions/i);
    await openDetails('[data-area-disclosure]');
    assert.match(await txt('[data-area-disclosure]'), /Calculation & disclosure/i);
  });

  await check('R2/R4 previous-period chart series across all nine areas: dashed overlay, accessible legend, exact current/previous dates, values/change, comparable table, compare toggle, metric switch, All/partial honesty', async () => {
    await go('screen=analytics&range=12w');
    for (const area of AREAS) {
      await openArea(area);
      const at = (selector) => page.locator('.ad-chart').first().locator(selector);
      const textAt = async (selector) => ((await at(selector).first().textContent()) || '').replace(/\s+/g, ' ').trim();
      const legend = await textAt('.ad-chart__legend');
      assert.match(legend, /Previous period · 13 Jul – 4 Oct/i, `${area}: legend names exact previous period`);
      const readout = await textAt('.ad-chart-readout');
      assert.match(readout, /21 December 2026 – 27 December 2026/i, `${area}: exact current bucket dates`);
      assert.match(readout, /28 September 2026 – 4 October 2026/i, `${area}: exact aligned previous bucket dates`);
      assert.match(readout, /Current|Current period/i, `${area}: current readout label`);
      assert.match(readout, /Previous/i, `${area}: previous readout label`);
      assert.match(readout, /Change/i, `${area}: change readout label`);
      assert.doesNotMatch(readout, /NaN|undefined|Infinity/i);
      const previousLine = at('[data-chart-series="previous"]');
      const previousDots = at('[data-chart-prev-dot]');
      if (await previousLine.count()) {
        assert.ok(await previousDots.count() > 0, `${area}: previous dashed series has data points`);
        assert.match(await previousLine.locator('path, circle').first().getAttribute('class'), /previous/, `${area}: previous series styled dashed`);
      } else {
        assert.match(legend, /no data/i, `${area}: absent previous data is labelled honestly, not zero-filled`);
        assert.match(readout, /No previous value for this period/i, `${area}: readout states no previous value`);
      }
      // Compare toggle hides previous series + comparison block and restores.
      const compare = at('[data-action="chart-compare"]').first();
      assert.equal(await compare.getAttribute('aria-pressed'), 'true');
      await compare.click(); await wait(90);
      assert.equal(await at('[data-action="chart-compare"]').first().getAttribute('aria-pressed'), 'false');
      assert.equal(await at('[data-chart-series="previous"]').count(), 0, `${area}: previous series hidden when compare off`);
      assert.equal(await at('[data-chart-readout-compare]').count(), 0, `${area}: compare readout hidden when compare off`);
      assert.equal(await at('[data-chart-readout-off]').isVisible(), true);
      await at('[data-action="chart-compare"]').first().click(); await wait(90);
      assert.equal(await at('[data-action="chart-compare"]').first().getAttribute('aria-pressed'), 'true');
      // All-values table contains current, previous, and change per row.
      if (!(await at('[data-chart-table]').evaluate((node) => node.hasAttribute('open')))) {
        await at('[data-chart-table] > summary').click(); await wait(80);
      }
      const tableText = await textAt('[data-chart-table]');
      assert.match(tableText, /Previous/i, `${area}: previous column`);
      assert.match(tableText, /Change/i, `${area}: change column`);
      assert.ok(await at('[data-chart-table] tbody tr').count() === await at('.ad-chart__xbtn').count(), `${area}: table rows match buckets`);
      assert.match(tableText, /vs \d+ \w+ 2026/i, `${area}: aligned previous bucket date in table`);
      // Supporting metric button selects another series in the chart.
      const secondMetric = at('.ad-chart__metric-btn').nth(1);
      if (await secondMetric.count()) {
        await secondMetric.click(); await wait(110);
        assert.equal(await page.locator('.ad-chart').first().getAttribute('data-chart-active-series'), '1');
        assert.match(await textAt('.ad-chart__metrics .is-active'), new RegExp((await secondMetric.textContent()).trim().slice(0, 12), 'i'));
        await at('.ad-chart__metric-btn').first().click(); await wait(110);
        assert.equal(await page.locator('.ad-chart').first().getAttribute('data-chart-active-series'), '0');
      }
    }
    // All-time range has no fictitious previous period.
    await go('screen=analytics&range=all&area=overview');
    assert.equal(await page.locator('[data-chart-series="previous"]').count(), 0);
    assert.equal(await page.locator('.ad-chart [data-action="chart-compare"]').count(), 0);
    assert.doesNotMatch(await txt('.ad-chart__legend'), /Previous period/i);
    assert.equal(await page.locator('.ad-chart [data-chart-readout-compare]').count(), 0);
    // Partial custom range is labelled and keeps aligned equal-length previous buckets.
    await go('screen=analytics&range=custom&start=2026-12-21&end=2026-12-24');
    assert.match(await txt('[data-partial-label]'), /Partial week/i);
    assert.equal(await page.locator('.ad-chart__xbtn').count(), 4);
    assert.match(await txt('.ad-chart-readout'), /24 December 2026.*20 December 2026/is);
    // Missing history (partial scenario) keeps previous series as gaps, not fake zeros.
    await go('scenario=partial&screen=analytics&range=12w&area=overview');
    assert.match(await txt('.ad-chart__legend'), /Previous period.*no data/i);
    assert.equal(await page.locator('[data-chart-series="previous"]').count(), 0);
    assert.equal(await page.locator('.ad-chart .ad-chart__gap-line').count() > 0, true, 'current gaps visible');
  });

  await check('R2 Load previous snapshot UI: historical ATL/CTL/TSB from full history, exact previous values/change, no "No previous period" defect, range change does not reset', async () => {
    await go('screen=analytics&range=12w&area=load');
    assert.match(await txt('.ad-area-hero__value'), /\+69 TSB/);
    assert.match(await txt('.ad-area-hero__change'), /\+131\.2 load pts vs previous period/i);
    const readout = await txt('.ad-chart[data-chart-id="load-overlay"] .ad-chart-readout');
    assert.match(readout, /Current\s*132\.5 ATL/i);
    assert.match(readout, /201\.6 CTL/i);
    assert.match(readout, /Previous\s*317\.9 ATL/i);
    assert.match(readout, /Change\s*−185\.4 load pts \(−58\.3%\)/i);
    assert.doesNotMatch(readout, /No previous period/i);
    assert.match(await txt('.ad-chart[data-chart-id="load-overlay"] .ad-chart__legend'), /ATL · 7-day load.*CTL · 28-day load.*Previous period · 13 Jul – 4 Oct · dashed/i);
    assert.equal(await page.locator('.ad-chart[data-chart-id="load-overlay"] [data-chart-series="previous"]').count(), 1);
    await openDetails('[data-area-charts]');
    const formPrev = await txt('.ad-chart[data-chart-id="load-form"] .ad-chart-readout');
    assert.match(formPrev, /Previous\s*-62\.1 TSB/i, 'previous TSB snapshot shown (CTL − ATL)');
    // Change range to 4w: same end date, same historical 30 Nov bucket values; previous end persists.
    await page.locator('[data-action="set-analytics-range"][data-range="4w"]').click(); await wait(220);
    const readout4 = await txt('.ad-chart[data-chart-id="load-overlay"] .ad-chart-readout');
    assert.match(readout4, /132\.5 ATL.*201\.6 CTL.*\+69\.1 TSB/is, 'same range end keeps full-history ATL/CTL/TSB');
    const chart = page.locator('.ad-chart[data-chart-id="load-overlay"]').first();
    await page.locator('[data-action="chart-pick"][data-chart="load-overlay"][data-index="0"]').click(); await wait(90);
    assert.match(await txt('.ad-chart[data-chart-id="load-overlay"] .ad-chart-readout'), /30 November 2026/i);
    assert.match(await txt('.ad-chart[data-chart-id="load-overlay"] .ad-chart-readout'), /2 November 2026/i);
    assert.equal(await chart.count(), 1);
    // All-time has no previous period and remains honest.
    await go('screen=analytics&range=all&area=load');
    assert.equal(await page.locator('.ad-chart[data-chart-id="load-overlay"] [data-chart-series="previous"]').count(), 0);
    assert.equal(await page.locator('.ad-chart[data-chart-id="load-overlay"] [data-action="chart-compare"]').count(), 0);
  });

  await check('R1 golden strength reproduction UI: 2,502.5 kg / 60 reps / 5 sets; 400 kg dumbbell; 640 kg structured drop; 562.5 kg squat; muscle map and drilldown', async () => {
    await go('scenario=golden&screen=analytics&range=30d&area=overview');
    assert.match(await txt('.ad-support-metrics'), /External volume\s*2,502\.5 kg/i);
    assert.match(await txt('.ad-support-metrics'), /5 working sets · working-set volume only/i);
    await openArea('strength');
    const expectations = [
      ['Barbell Bench Press', /900 kg/, /2 working sets · 9 reps/i],
      ['Dumbbell Bench Press', /400 kg/, /1 working sets · 10 reps/i],
      ['Dumbbell One Arm Lunge', /640 kg/, /1 working sets · 36 reps/i],
      ['Barbell Back Squat', /562\.5 kg/, /1 working sets · 5 reps/i],
    ];
    for (const [lift, volumeRe, noteRe] of expectations) {
      await page.selectOption('#anaExercise', lift); await wait(240);
      const support = await txt('.ad-support-metrics');
      assert.match(support, new RegExp(`Volume\\s*${volumeRe.source}`, 'i'), `${lift} canonical volume`);
      assert.match(support, noteRe, `${lift} sets/reps`);
    }
    // Lunge: select volume supporting metric, read 640 kg, open drilldown and check contributing set context.
    await page.selectOption('#anaExercise', 'Dumbbell One Arm Lunge'); await wait(240);
    await page.locator('.ad-support-metric[data-action="chart-metric"]', { hasText: 'Volume' }).first().click(); await wait(140);
    assert.equal(await page.locator('.ad-chart[data-chart-id="strength-e1rm"]').getAttribute('data-chart-active-series'), '1');
    assert.match(await txt('.ad-chart[data-chart-id="strength-e1rm"] .ad-chart-readout'), /640 kg/i);
    await page.locator('.ad-chart[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').click(); await wait(180);
    assert.equal(await sheetOpen(), true);
    const drill = await txt('#adSheet');
    assert.match(drill, /640 kg working volume/i);
    assert.match(drill, /36 reps/i);
    assert.match(drill, /1 working sets/i);
    assert.match(drill, /Contributing records/i);
    await page.locator('#adSheet [data-action="close-sheet"]').first().click(); await wait(220);
    assert.equal(await sheetOpen(), false);
    // Muscle map reflects the canonical 640 kg lunge and 400 kg dumbbell volumes.
    await page.locator('[data-action="select-muscle"][data-muscle="glutes"]').click(); await wait(220);
    assert.match(await txt('.ad-muscle-detail'), /Dumbbell One Arm Lunge.*1 working set.*640 kg total volume/is);
    await openDetails('[data-muscle-table]');
    assert.match(await txt('[data-muscle-table]'), /Dumbbell One Arm Lunge \(1 direct\)/i);
    await page.selectOption('#anaExercise', 'Dumbbell Bench Press'); await wait(240);
    await page.locator('[data-action="select-muscle"][data-muscle="chest"]').click(); await wait(220);
    assert.match(await txt('.ad-muscle-detail'), /Dumbbell Bench Press.*1 working set.*400 kg total volume/is);
    // Previous range in golden fixture has no data, honestly labelled (not a zero line).
    assert.match(await txt('.ad-chart__legend'), /Previous period.*no data/i);
    assert.equal(await page.locator('[data-chart-series="previous"]').count(), 0);
    const visible = await page.locator('#adRoot').innerText();
    assert.doesNotMatch(visible, /EWMA|\bsRPE\b|\be1RM\b|\.js\b|\bcanonical\b|\bowner\b/i);
  });

  await check('R5 navigation preservation: five-item preferred default, four-tab alternative, legacy aliases, History filter/search URL reload + Back, day/activity sheets, selected date/scroll/focus, notifications', async () => {
    await go('');
    assert.deepEqual((await page.locator('.ad-nav[data-nav-option="five"] .ad-nav__btn').allInnerTexts()).map((value) => value.trim()), ['Home', 'Train', 'History', 'Analytics', 'Plans']);
    await page.locator('[data-action="open-customise"]').click(); await wait();
    await page.locator('#adSheet [data-action="set-nav-style"][data-value="four"]').click(); await wait();
    await page.locator('#adSheet [data-action="close-sheet"]').first().click(); await wait(180);
    assert.deepEqual((await page.locator('.ad-nav[data-nav-option="four"] .ad-nav__btn').allInnerTexts()).map((value) => value.trim()), ['Home', 'Train', 'Analytics', 'Plans']);
    assert.equal(await page.locator('.ad-header .ad-history-btn').isVisible(), true, 'prominent History action preserved in four-tab alternative');
    // Legacy aliases map without changing production IDs.
    await go('screen=progress&range=12w');
    assert.equal(await page.locator('h1').first().innerText().then((value) => value.trim()), 'Analytics');
    assert.equal(await page.locator('.ad-analytics').getAttribute('data-range-id'), '12w');
    await go('screen=week');
    assert.match(await txt('h1'), /week|History/i);
    assert.equal(await page.locator('#adHistoryTitle').count(), 1);
    // History filter/search persisted in URL and restored on reload + Back from detail.
    await go('screen=history');
    await page.locator('[data-action="set-week-filter"][data-filter="running"]').click(); await wait();
    assert.match(page.url(), /filter=running/);
    assert.equal(await page.locator('section[aria-labelledby="adHistoryTitle"] [data-action="open-activity"]').count(), 1);
    await page.reload({ waitUntil: 'networkidle' }); await wait();
    assert.equal(await page.locator('[data-action="set-week-filter"][data-filter="running"]').getAttribute('aria-pressed'), 'true');
    await page.locator('#adWeekSearch').fill('Easy'); await wait(220);
    assert.match(page.url(), /q=Easy/);
    await page.reload({ waitUntil: 'networkidle' }); await wait();
    assert.equal(await page.locator('#adWeekSearch').inputValue(), 'Easy');
    assert.equal(await page.locator('section[aria-labelledby="adHistoryTitle"] [data-action="open-activity"]').count(), 1);
    // Day sheet → Back restores selected date, scroll and focus.
    await page.locator('[data-action="set-week-filter"][data-filter="all"]').click(); await wait();
    await page.locator('#adWeekSearch').fill(''); await wait(220);
    const day = page.locator('.ad-bar[data-date="2026-12-25"]');
    await day.scrollIntoViewIfNeeded();
    const yBefore = await page.evaluate(() => window.scrollY);
    await day.click(); await wait();
    assert.equal(await sheetOpen(), true);
    assert.match(page.url(), /date=2026-12-25/);
    await page.goBack(); await wait(260);
    assert.equal(await sheetOpen(), false);
    assert.equal(await page.locator('.ad-bar.is-selected').getAttribute('data-date'), '2026-12-25');
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - yBefore) <= 2, 'History scroll restored on browser Back');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.date || ''), '2026-12-25', 'focus returns to selected day');
    // Activity detail exact-record sheet + filter preserved on Back.
    await page.locator('[data-action="set-week-filter"][data-filter="running"]').click(); await wait();
    await page.locator('#adContent [data-action="open-activity"]').first().click(); await wait();
    assert.equal(await sheetOpen(), true);
    assert.match(await txt('#adSheet'), /Activity contribution/i);
    assert.match(await txt('#adSheet'), /Data origin/i);
    await page.goBack(); await wait(260);
    assert.equal(await sheetOpen(), false);
    assert.equal(await page.locator('[data-action="set-week-filter"][data-filter="running"]').getAttribute('aria-pressed'), 'true');
    // Notification entry opens locally and Back closes, focus restored.
    await go('');
    const notif = page.locator('[data-action="notification-entry"]').first();
    await notif.click(); await wait();
    assert.match(await txt('#adSheet'), /Notification entry · local context/i);
    await page.goBack(); await wait(220);
    assert.equal(await sheetOpen(), false);
    const visible = await page.locator('#adRoot').innerText();
    assert.doesNotMatch(visible, /\.js\b|\bcanonical\b|\bproduction\b|\bschema\b/i);
  });

  await check('R4/R3 accessibility, themes/AMOLED/light, responsive 320/390/412/768/1440, 200% text and 44px targets', async () => {
    for (const theme of ['dark', 'light', 'black']) {
      await go(`screen=analytics&range=12w&area=strength&theme=${theme}`, { width: 390, height: 844 });
      assert.equal(await page.locator('.ad-app').getAttribute('data-theme'), theme === 'light' ? 'light' : 'dark');
      assert.equal(await overflow(), 0, `${theme} theme no overflow`);
      assert.equal(await page.locator('.ad-chart__plot').first().getAttribute('role'), 'img');
      assert.match(await page.locator('.ad-chart__plot').first().getAttribute('aria-label'), /Solid current period and dashed previous period/i);
    }
    for (const [width, height] of [[320, 720], [390, 844], [412, 915], [768, 1024], [1440, 900]]) {
      for (const area of AREAS) {
        await go(`screen=analytics&range=12w&area=${area}`, { width, height });
        assert.equal(await overflow(), 0, `${width}/${area} no overflow`);
      }
    }
    // 200% text across views; expand all disclosures and check still no overflow.
    for (const query of ['', 'screen=history', 'screen=analytics&range=12w&area=overview', 'screen=analytics&range=12w&area=strength', 'scenario=golden&screen=analytics&range=30d&area=strength']) {
      await go(`${query}${query ? '&' : ''}text=200`, { width: 390, height: 844 });
      await page.evaluate(() => document.querySelectorAll('details').forEach((details) => { details.open = true; }));
      assert.equal(await overflow(), 0, `200% text ${query || 'today'} no overflow`);
    }
    // 44px controls on key interactive surfaces.
    await go('screen=analytics&range=12w&area=strength', { width: 390, height: 844 });
    for (const selector of ['.ad-nav__btn', '.ad-area-tab', '.ad-range-nav .ad-filter', '.ad-range-switch .ad-switch__btn', '.ad-chart__compare-btn', '.ad-chart__metric-btn', '.ad-chart__xbtn', '.ad-chart__slider', '#anaExercise', '.ad-muscle-chip']) {
      const heights = await page.locator(selector).evaluateAll((nodes) => nodes.slice(0, 10).map((node) => node.getBoundingClientRect().height));
      assert.ok(heights.length > 0, `${selector} present`);
      for (const height of heights) assert.ok(height >= 43.5, `${selector} height ${height} >= 44px`);
    }
    // Native dialog semantics + accessible names for icon-only controls.
    for (const selector of ['.ad-settings-gear', '.ad-range-nav [data-action="analytics-prev"]', '.ad-range-nav [data-action="analytics-next"]', '.ad-chart__xbtn']) {
      const first = page.locator(selector).first();
      assert.ok(await first.count() > 0, `${selector} exists`);
      const aria = await first.getAttribute('aria-label');
      const text = (await first.innerText().catch(() => '')).trim();
      assert.ok((aria && aria.length > 2) || text.length > 0, `${selector} has accessible name`);
    }
    await page.locator('.ad-settings-gear').click(); await wait();
    assert.equal(await page.locator('#adSheet').evaluate((dialog) => dialog.tagName), 'DIALOG');
    assert.equal(await sheetOpen(), true);
    await page.goBack(); await wait(220);
    assert.equal(await sheetOpen(), false);
  });

  await check('Isolation: zero external requests, zero device storage/IndexedDB writes, zero console/page errors across A.3 journeys', async () => {
    assert.deepEqual(external, [], 'no external network request');
    assert.deepEqual(errors, [], `no console/page error: ${errors.join(' | ')}`);
    assert.equal(await page.evaluate(() => window.__a3Writes), 0, 'no storage or IndexedDB write attempted');
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
  });

  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  console.log(`\nPhase A.3 browser verification passed: ${checked.length} check groups, 0 errors.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
