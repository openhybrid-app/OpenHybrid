// =============================================================================
// C4 — RATE A SET DURING REST SCREENSHOTS
//
// Real-cockpit evidence with the deterministic fictional synthetic athlete only.
// Evidence utility, not a required gate; assertions live in
// scripts/rest-timer-browser-check.mjs.
//
//   node scripts/c4-rest-rating-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState,
  SYNTHETIC_CLOCK_MS,
  SYNTHETIC_STORAGE_KEY,
  SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/c4-rest-rating');
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) {
  console.error('c4 rest rating capture: no Chromium available');
  process.exit(1);
}
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html'
      : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

const logSet = (page, index) => page.evaluate((i) => {
  const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
  const row = card?.querySelectorAll('.cockpit-set-row')[i];
  const weight = row?.querySelector('.input-weight-node');
  const reps = row?.querySelector('.input-reps-node');
  if (weight) { weight.value = '82.5'; weight.dispatchEvent(new Event('input', { bubbles: true })); }
  if (reps) { reps.value = '5'; reps.dispatchEvent(new Event('input', { bubbles: true })); }
  row?.querySelector('.gym-check')?.click();
}, index);

async function withCockpit({ width, height = 844, theme, zoom = false }, fn) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, deviceScaleFactor: 2, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
  });
  const state = buildSyntheticAthleteState({ theme });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await enterCockpit(page, { day: 'mon' });
    if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
    await fn(page);
  } finally {
    await context.close();
  }
}

async function capture(name, options) {
  await withCockpit(options, async (page) => {
    await logSet(page, 0);
    await page.waitForTimeout(350);
    await logSet(page, 1);
    await page.waitForTimeout(500);
    const metrics = await page.evaluate(() => ({
      rateLabel: document.getElementById('restRateBtn')?.textContent?.trim() || '',
      rowHidden: !!document.getElementById('restRatingRow')?.hidden,
      clock: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      barHeight: Math.round(document.getElementById('cockpitTimerBar')?.getBoundingClientRect().height || 0),
    }));
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`${name}:`, JSON.stringify(metrics));
  });
}

async function captureOpen(name, options, { save = false, edit = false } = {}) {
  await withCockpit(options, async (page) => {
    await logSet(page, 0);
    await page.waitForTimeout(350);
    await logSet(page, 1);
    await page.waitForTimeout(500);
    if (edit) {
      await page.click('#restRateBtn');
      await page.waitForTimeout(150);
      await page.click('#restRatingScale [data-rir="2"]');
      await page.waitForTimeout(250);
    }
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.waitForTimeout(180);
    if (save) {
      await page.click('#restRatingScale [data-rir="2"]');
      await page.waitForTimeout(260);
    }
    const metrics = await page.evaluate(() => ({
      title: document.getElementById('restRatingTitle')?.textContent?.trim() || '',
      panelHidden: !!document.getElementById('restRatingPanel')?.hidden,
      rateLabel: document.getElementById('restRateBtn')?.textContent?.trim() || '',
      value: document.getElementById('restRatingValue')?.textContent?.trim() || '',
      clock: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
      focused: document.activeElement?.id || document.activeElement?.getAttribute?.('data-rir') || document.activeElement?.tagName || '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      barHeight: Math.round(document.getElementById('cockpitTimerBar')?.getBoundingClientRect().height || 0),
      barTop: Math.round(document.getElementById('cockpitTimerBar')?.getBoundingClientRect().top || 0),
    }));
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`${name}:`, JSON.stringify(metrics));
  });
}

try {
  await capture('rest-unrated-dark-390', { width: 390, theme: 'dark' });
  await captureOpen('rating-open-dark-390', { width: 390, theme: 'dark' });
  await captureOpen('rating-saved-dark-390', { width: 390, theme: 'dark' }, { save: true });
  await captureOpen('rating-open-light-390', { width: 390, theme: 'light' });
  await captureOpen('rating-open-dark-320-200', { width: 320, theme: 'dark', zoom: true });
  await captureOpen('rating-open-light-390-200', { width: 390, theme: 'light', zoom: true });
  await captureOpen('rating-open-dark-412', { width: 412, theme: 'dark' });
  await captureOpen('rating-edit-dark-390', { width: 390, theme: 'dark' }, { edit: true });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Captured C4 rest rating screenshots in ${path.relative(ROOT, OUT)}`);
