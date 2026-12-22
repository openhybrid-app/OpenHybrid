// =============================================================================
// UX4 — WORKOUT REST SCREENSHOTS
//
// Captures the design-review scenario against the real cockpit: a second bench
// set ticked while the rest dock is live, at 390 Light/dark and at 320 with
// enlarged text. It is an evidence utility, not a required gate; assertions
// live in ux-active-workout-browser-check.mjs and rest-timer-browser-check.mjs.
//
// Usage:
//   node scripts/ux4-workout-rest-screenshots.mjs --out=/path/to/dir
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

const rootArg = process.argv.find((arg) => arg.startsWith('--root='));
const ROOT = rootArg
  ? path.resolve(rootArg.slice('--root='.length))
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = outArg ? outArg.slice('--out='.length) : path.join(ROOT, 'docs/screenshots/ux4-workout-rest');
const prefixArg = process.argv.find((arg) => arg.startsWith('--prefix='));
const PREFIX = prefixArg ? prefixArg.slice('--prefix='.length) : 'after';
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) {
  console.error('ux4 screenshots: no Chromium available');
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

async function capture({ name, width, height = 844, theme, zoom = false, pause = false, complete = false, safeBottom = 0 }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height },
    deviceScaleFactor: 2,
    timezoneId: SYNTHETIC_TIMEZONE,
    colorScheme: theme,
  });
  if (safeBottom > 0) {
    await context.addInitScript((px) => {
      const apply = () => document.documentElement?.style?.setProperty('--app-safe-bottom', `${px}px`);
      if (!apply()) document.addEventListener('DOMContentLoaded', apply, { once: true });
    }, safeBottom);
  }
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

    const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
    const use = card.locator('.cockpit-focus__use');
    if (await use.count()) await use.click();
    const rows = card.locator('.cockpit-set-row');
    await rows.nth(0).locator('.gym-check').click();
    await page.waitForTimeout(250);
    await rows.nth(1).locator('.gym-check').click();
    await page.waitForTimeout(450);

    if (pause) {
      await page.click('#restPauseBtn');
      await page.waitForTimeout(180);
    }
    if (complete) {
      await page.click('[data-action="rest-adjust"][data-delta="-15"]');
      await page.evaluate(() => {
        const bar = document.getElementById('cockpitTimerBar');
        for (let i = 0; i < 20 && bar?.classList.contains('active'); i += 1) {
          document.querySelector('[data-action="rest-adjust"][data-delta="-15"]')?.click();
        }
      });
      await page.waitForTimeout(450);
    }

    const metrics = await page.evaluate(() => {
      const bar = document.getElementById('cockpitTimerBar');
      const nav = document.querySelector('.bottom-nav');
      const row = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row.is-next')
        || document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
      const rect = (node) => {
        const r = node?.getBoundingClientRect();
        return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) } : null;
      };
      const controls = [...(bar?.querySelectorAll('button') || [])].map((button) => {
        const r = button.getBoundingClientRect();
        return { label: button.getAttribute('aria-label') || button.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) };
      });
      return {
        theme: document.documentElement.dataset.theme,
        width: innerWidth,
        height: innerHeight,
        zoom: getComputedStyle(document.documentElement).fontSize,
        bar: rect(bar),
        nav: rect(nav),
        nextRow: rect(row),
        gapToNav: bar && nav ? Math.round(nav.getBoundingClientRect().top - bar.getBoundingClientRect().bottom) : null,
        status: document.getElementById('restTimerStatus')?.textContent?.trim() || '',
        clock: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        next: document.getElementById('restTimerNext')?.textContent?.trim() || '',
        nextHidden: !!document.getElementById('restTimerNext')?.hidden,
        action: document.getElementById('restPauseBtn')?.getAttribute('data-action') || '',
        fillStyle: document.getElementById('restProgressFill')?.style.width || '',
        focusedRow: document.activeElement?.closest?.('.cockpit-set-row')?.getAttribute('data-set-index') ?? '',
        focusedClass: document.activeElement?.className || '',
        controls,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        toast: document.getElementById('sysToast')?.textContent?.trim() || '',
        toastShown: !!document.getElementById('sysToast')?.classList.contains('show'),
        announcer: document.getElementById('workoutLiveAnnouncer')?.textContent?.trim() || '',
      };
    });
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`${name}:`, JSON.stringify(metrics));
  } finally {
    await context.close();
  }
}

try {
  for (const width of [320, 390, 412]) {
    for (const theme of ['light', 'dark']) {
      await capture({ name: `${PREFIX}-rest-second-set-${theme}-${width}`, width, theme });
    }
  }
  for (const width of [320, 390]) {
    for (const theme of ['light', 'dark']) {
      await capture({ name: `${PREFIX}-rest-second-set-${theme}-${width}-200`, width, theme, zoom: true });
    }
  }
  await capture({ name: `${PREFIX}-rest-second-set-light-390-inset`, width: 390, theme: 'light', safeBottom: 48 });
  await capture({ name: `${PREFIX}-rest-paused-dark-390`, width: 390, theme: 'dark', pause: true });
  await capture({ name: `${PREFIX}-rest-complete-dark-390`, width: 390, theme: 'dark', complete: true });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Screenshots written to ${OUT}`);
