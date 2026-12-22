// =============================================================================
// W4a WORKOUT INTERACTION CAPTURE — documentation aid, not a product check.
//
//   node scripts/w4a-workout-interaction-capture.mjs --out=docs/screenshots/w4a-workout-interaction/before
//   node scripts/w4a-workout-interaction-capture.mjs --out=docs/screenshots/w4a-workout-interaction/after
//
// `--root=<dir>` serves another checkout for a before/after pair. All data is
// the deterministic synthetic athlete; no real athlete data is used.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootArg = process.argv.find((arg) => arg.startsWith('--root='));
const ROOT = rootArg ? path.resolve(rootArg.slice('--root='.length)) : SCRIPT_ROOT;
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = path.resolve(process.cwd(), outArg ? outArg.slice('--out='.length) : 'docs/screenshots/w4a-workout-interaction/capture');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) { console.error('w4a capture: no Chromium available'); process.exit(1); }
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openPage({ width = 390, zoom = false } = {}) {
  const context = await createBrowserContext(browser, { viewport: { width, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
  const state = buildSyntheticAthleteState({ theme: 'light' });
  await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(600);
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(200);
  await enterCockpit(page, { day: 'mon' });
  const start = page.locator('#startWorkoutBtn');
  if (await start.isVisible()) await start.click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])');
  return { context, page, errors };
}

async function tickFirst(page) {
  await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .gym-check');
  await page.waitForTimeout(600);
}

async function openPicker(page) {
  await page.click('#trainLanding .tl-today__secondary');
  await page.waitForSelector('#programWorkoutPicker.active');
}

async function removeSet(page, index = 1) {
  await page.click(`.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="${index}"] .set-num-lbl`);
  await page.waitForSelector('#setSheet.active');
  await page.waitForTimeout(350);
  await page.click('#setSheet [data-action="set-sheet-remove"]');
  await page.waitForTimeout(450);
}

const evidence = [];
try {
  // Cross-workout switch: before keeps the old rest; after clears it.
  {
    const { context, page, errors } = await openPage();
    await tickFirst(page);
    await page.click('[data-action="back-to-train-landing"]');
    await page.waitForTimeout(350);
    await openPicker(page);
    await page.click('#programWorkoutPicker [data-action="select-program-workout"][data-day="tue"]');
    await page.waitForTimeout(800);
    const state = await page.evaluate(() => ({
      title: document.getElementById('cockpitWorkoutTitle')?.textContent?.trim() || '',
      active: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
      next: document.getElementById('restTimerNext')?.textContent?.trim() || '',
      persisted: localStorage.getItem('hybrid_restTimer_v1'),
    }));
    await page.screenshot({ path: path.join(OUT, 'cross-workout-switch-390.png') });
    evidence.push({ scenario: 'cross-workout', ...state, errors });
    await context.close();
  }

  // Undo placement during active, paused and completed rest.
  for (const state of ['active', 'paused', 'completed']) {
    const { context, page, errors } = await openPage();
    await tickFirst(page);
    if (state === 'paused') {
      await page.click('#restPauseBtn');
      await page.waitForTimeout(200);
    }
    if (state === 'completed') {
      await page.evaluate(() => {
        for (let index = 0; index < 20; index += 1) {
          document.querySelector('[data-action="rest-adjust"][data-delta="-15"]')?.click();
        }
      });
      await page.waitForTimeout(450);
    }
    await removeSet(page);
    const metrics = await page.evaluate(() => {
      const undo = document.getElementById('activityUndoBar');
      const bar = document.getElementById('cockpitTimerBar');
      const rect = (node) => {
        const r = node?.getBoundingClientRect();
        return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) } : null;
      };
      return {
        undo: rect(undo), bar: rect(bar),
        message: undo?.querySelector('#activityUndoMessage')?.textContent?.trim() || '',
        undoHeight: Math.round(undo?.querySelector('[data-action="undo-activity-delete"]')?.getBoundingClientRect().height || 0),
        restPaused: !!bar?.classList.contains('rest-paused'),
        restDone: !!bar?.classList.contains('rest-done'),
      };
    });
    await page.screenshot({ path: path.join(OUT, `set-removed-${state}-390.png`) });
    evidence.push({ scenario: `set-removed-${state}`, ...metrics, errors });
    await context.close();
  }

  // Narrow/large-text undo placement.
  {
    const { context, page, errors } = await openPage({ width: 320, zoom: true });
    await tickFirst(page);
    await removeSet(page);
    const metrics = await page.evaluate(() => {
      const undo = document.getElementById('activityUndoBar');
      const bar = document.getElementById('cockpitTimerBar');
      return {
        undo: undo ? { top: Math.round(undo.getBoundingClientRect().top), bottom: Math.round(undo.getBoundingClientRect().bottom) } : null,
        bar: bar ? { top: Math.round(bar.getBoundingClientRect().top), bottom: Math.round(bar.getBoundingClientRect().bottom) } : null,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    await page.screenshot({ path: path.join(OUT, 'set-removed-active-320-200.png') });
    evidence.push({ scenario: 'set-removed-320-200', ...metrics, errors });
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

const fs = await import('node:fs/promises');
await fs.writeFile(path.join(OUT, 'geometry.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`W4a capture written to ${OUT}`);
