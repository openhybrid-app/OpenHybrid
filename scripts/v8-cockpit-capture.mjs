// =============================================================================
// V8 — ACTIVE WORKOUT COCKPIT SCREENSHOTS
//
// Real-cockpit evidence with deterministic fictional data only. This is an
// evidence utility, not a required gate; assertions live in the real-browser
// checks (ux-active-workout, finish-review, set-row, keyboard and rest-timer).
//
//   node scripts/v8-cockpit-capture.mjs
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
const OUT = path.join(ROOT, 'docs/screenshots/v8-cockpit');
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) {
  console.error('v8 cockpit capture: no Chromium available');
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

async function captureActive(name, options) {
  await withCockpit(options, async (page) => {
    const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
    const use = card.locator('.cockpit-focus__use');
    if (await use.count()) await use.click();
    await card.locator('.cockpit-set-row').nth(0).locator('.gym-check').click();
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);
    const metrics = await page.evaluate(() => {
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const position = card?.querySelector('.cockpit-ex-position')?.textContent?.trim() || '';
      const next = card?.querySelector('.cockpit-set-row.is-next');
      return {
        position,
        nextAria: next?.getAttribute('aria-current') || '',
        restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        build: document.getElementById('settingsInstalledBuildId')?.textContent || '',
      };
    });
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`${name}:`, JSON.stringify(metrics));
  });
}

async function captureFinish(name, options, fail = false) {
  await withCockpit(options, async (page) => {
    const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
    const use = card.locator('.cockpit-focus__use');
    if (await use.count()) await use.click();
    await card.locator('.cockpit-set-row').nth(0).locator('.gym-check').click();
    await page.waitForTimeout(350);
    await page.click('#cockpitActiveHead [data-action="open-finish-modal"]');
    await page.locator('#summaryModal.active').waitFor({ state: 'visible' });
    if (fail) {
      await page.evaluate((key) => {
        document.getElementById('summaryNotes').value = 'Keep this draft if saving fails';
        window.__captureSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function setItem(name, value) {
          if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
          return window.__captureSetItem.call(this, name, value);
        };
      }, SYNTHETIC_STORAGE_KEY);
      await page.click('#summarySaveAction');
      await page.waitForSelector('#summarySaveStatus:not([hidden])');
    }
    await page.waitForTimeout(150);
    const metrics = await page.evaluate(() => ({
      modal: document.getElementById('summaryModal')?.classList.contains('active') || false,
      statusVisible: !document.getElementById('summarySaveStatus')?.hidden,
      recoveryVisible: !document.getElementById('summarySaveRecovery')?.hidden,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`${name}:`, JSON.stringify(metrics));
  });
}

try {
  await captureActive('active-light-390', { width: 390, theme: 'light' });
  await captureActive('active-dark-390', { width: 390, theme: 'dark' });
  await captureActive('active-light-412', { width: 412, theme: 'light' });
  await captureActive('active-dark-390-200', { width: 390, height: 1100, theme: 'dark', zoom: true });
  await captureActive('active-dark-320-200', { width: 320, height: 1100, theme: 'dark', zoom: true });
  await captureFinish('finish-review-dark-390', { width: 390, theme: 'dark' });
  await captureFinish('finish-storage-failure-light-390', { width: 390, theme: 'light' }, true);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Captured V8 cockpit screenshots in ${path.relative(ROOT, OUT)}`);
