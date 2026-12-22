// =============================================================================
// M2 HISTORY DOM-SCALE EVIDENCE (V1-HISTORY-DOM)
//
// Measures History on the readiness 10y/500-FIT fixture after paginating the
// list, and writes docs/design/m2-ux-fixes/evidence/history-scale.json. The
// before figures come from the merged v1-readiness performance evidence; every
// after value is measured in real Chromium in this run.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir, totalmem, cpus, platform, release, arch } from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { stageWebRoot } from './stage-web-root.mjs';
import { buildLargeState, stripSeedRecipe, PERF_CLOCK_MS } from '../docs/design/v1-readiness/tools/performance-fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EVIDENCE = path.join(ROOT, 'docs/design/m2-ux-fixes/evidence/history-scale.json');
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TZ = 'Australia/Sydney';
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
};
const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const scratch = await mkdtemp(path.join(tmpdir(), 'openhybrid-m2-history-'));
const webRoot = stageWebRoot(path.join(scratch, 'web'));
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/__seed') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><html><head><title>seed</title></head><body></body></html>');
      return;
    }
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(webRoot, rel);
    if (!file.startsWith(`${webRoot}${path.sep}`) && file !== path.join(webRoot, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

function cpuBrand() {
  try {
    if (platform() === 'darwin') return execFileSync('sysctl', ['-n', 'machdep.cpu.brand_string'], { encoding: 'utf8' }).trim();
    return cpus()[0]?.model || 'unknown';
  } catch { return cpus()[0]?.model || 'unknown'; }
}

let before = null;
try {
  const readiness = JSON.parse(await readFile(path.join(ROOT, 'docs/design/v1-readiness/evidence/performance.json'), 'utf8'));
  const trial = readiness?.datasets?.['10y-500fit']?.trials?.[0] || {};
  before = {
    source: 'docs/design/v1-readiness/evidence/performance.json (merged main 24b8f8de)',
    totalActivities: Number(trial.history?.countText?.match(/\d+/)?.[0]) || 2576,
    rowsRendered: trial.history?.rows ?? 2576,
    domNodes: trial.history?.domNodes ?? null,
    openMs: trial.historyOpenMs ?? null,
  };
} catch { /* optional before reference */ }

const rawState = await buildLargeState({ years: 10, fitCount: 500 });
const state = stripSeedRecipe(rawState);
const oldestId = rawState.__fitStreamSeed.items[0].id;
if (state.activityRecordings[oldestId]) {
  state.activityRecordings[oldestId].title = 'Oldest Archive Run';
  state.activityRecordings[oldestId].originalTitle = 'Oldest Archive Run';
}
const stateJson = JSON.stringify(state);
const routeCount = Object.keys(state.activityRecordings || {}).length;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--enable-precise-memory-info'] });
const failures = [];
const check = (ok, label, detail = '') => {
  if (ok) console.log(`  ok · ${label}${detail ? ` (${detail})` : ''}`);
  else { failures.push(label); console.error(`FAIL: ${label}${detail ? ` (${detail})` : ''}`); }
};
try {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    timezoneId: TZ, colorScheme: 'dark', reducedMotion: 'reduce',
  });
  await context.addInitScript(pinClock, PERF_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${base}__seed`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(({ key, json }) => localStorage.setItem(key, json), { key: STORAGE_KEY, json: stateJson });
  await page.goto(`${base}#/home`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function'
    && !!document.querySelector('#homeTodayCard #homePrimaryCta'), null, { timeout: 60000 });
  const openStart = performance.now();
  const openRenderMs = await page.evaluate(() => {
    const start = performance.now();
    document.querySelector('#view-home [data-action="open-activities"]')?.click();
    return Math.round(performance.now() - start);
  });
  await page.waitForSelector('#activitiesScreen .activity-history-row', { timeout: 30000 });
  const openMs = Math.round(performance.now() - openStart);
  const after = await page.evaluate(() => {
    const hero = document.querySelector('.activity-history-hero p')?.textContent?.trim() || '';
    const more = document.querySelector('[data-action="history-show-more"]');
    return {
      rowsRendered: document.querySelectorAll('#activitiesContent .activity-history-row').length,
      domNodes: document.getElementsByTagName('*').length,
      totalActivities: Number((hero.match(/^([\d,]+)\s+activities?/) || [])[1]?.replace(/,/g, '') || 0),
      countText: hero,
      showMoreLabel: more?.textContent?.trim() || '',
      showMoreAria: more?.getAttribute('aria-label') || '',
      shownText: document.querySelector('.activity-history-more__count')?.textContent?.trim() || '',
      scrollHeight: document.getElementById('activitiesScreen')?.scrollHeight || 0,
    };
  });
  const showMoreStart = performance.now();
  await page.click('[data-action="history-show-more"]');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 120, null, { timeout: 15000 });
  const showMoreMs = Math.round(performance.now() - showMoreStart);
  const secondPage = await page.evaluate(() => ({
    rowsRendered: document.querySelectorAll('#activitiesContent .activity-history-row').length,
    domNodes: document.getElementsByTagName('*').length,
    shownText: document.querySelector('.activity-history-more__count')?.textContent?.trim() || '',
  }));

  await page.fill('#historySearchInput', 'Oldest Archive Run');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 1, null, { timeout: 15000 });
  const oldestSearch = await page.evaluate(() => ({
    rows: document.querySelectorAll('#activitiesContent .activity-history-row').length,
    title: document.querySelector('#activitiesContent .activity-history-title')?.textContent?.trim() || '',
  }));

  await page.fill('#historySearchInput', '');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 60, null, { timeout: 15000 });
  await page.click('[data-action="set-history-view"][data-view="calendar"]');
  await page.waitForSelector('.history-calendar-grid');
  const calendar = await page.evaluate(() => ({
    visible: !!document.querySelector('.history-calendar-grid'),
    markedDays: document.querySelectorAll('.history-calendar .cal-has-activity').length,
  }));

  check(after.totalActivities === 2576, 'large History reports all 2,576 activities', String(after.totalActivities));
  check(after.rowsRendered === 60, 'first page renders only 60 rows', String(after.rowsRendered));
  check(after.domNodes < (before?.domNodes || 36172) * 0.4, 'History DOM is bounded far below the pre-pagination baseline', `${after.domNodes} nodes`);
  check(after.shownText === 'Showing 60 of 2576 activities', 'visible slice is stated honestly', after.shownText);
  check(/Show 60 more/.test(after.showMoreLabel) && /2516 remaining/.test(after.showMoreAria), 'Show more offers the next bounded batch', after.showMoreLabel);
  check(secondPage.rowsRendered === 120 && secondPage.shownText === 'Showing 120 of 2576 activities', 'Show more loads the next page', `${secondPage.rowsRendered} rows in ${showMoreMs} ms`);
  check(oldestSearch.rows === 1 && oldestSearch.title === 'Oldest Archive Run', 'search reaches the oldest activity before paging through the list');
  check(calendar.visible && calendar.markedDays > 0, 'calendar still operates on the full filtered history', `${calendar.markedDays} marked days`);
  check(errors.length === 0, 'no page errors during History scale measurement', errors.join('; ') || 'none');

  await mkdir(path.dirname(EVIDENCE), { recursive: true });
  await writeFile(EVIDENCE, `${JSON.stringify({
    reviewedAt: new Date().toISOString(),
    conditions: {
      machine: {
        platform: platform(), release: release(), arch: arch(), cpu: cpuBrand(),
        logicalCpus: cpus().length, totalMemoryBytes: totalmem(),
      },
      node: process.version,
      chromium: await browser.version(),
      timezone: TZ,
      viewport: { width: 390, height: 844 },
      origin: 'staged production allowlist served on 127.0.0.1',
      note: 'Wall-clock timings are machine-specific; compare only on the same machine/conditions.',
    },
    fixture: { years: 10, fitActivities: routeCount, stateChars: stateJson.length },
    before,
    after: {
      ...after,
      openMs,
      openRenderMs,
      showMore: { ...secondPage, ms: showMoreMs },
      oldestSearch,
      calendar,
      domReductionPct: before?.domNodes
        ? Math.round((1 - after.domNodes / before.domNodes) * 10000) / 100
        : null,
    },
    failures,
  }, null, 2)}\n`);
  console.log(`Wrote ${path.relative(ROOT, EVIDENCE)}`);
} finally {
  await browser.close().catch(() => {});
  server.close();
  await rm(scratch, { recursive: true, force: true }).catch(() => {});
}
if (failures.length) {
  console.error(`m2-history-scale: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log('m2-history-scale: PASS');
