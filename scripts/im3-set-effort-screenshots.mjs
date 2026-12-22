// =============================================================================
// IM3 — SET EFFORT SCREENSHOTS
//
// Captures the recorded-effort detail from the real Progress surface with a
// fixed, fictional athlete: seven rated working sets, one failure-only set and
// one unrated set across two qualifying weeks. Evidence utility only; the
// contract lives in progress-hub-browser-check.mjs.
//
// Usage:
//   node scripts/im3-set-effort-screenshots.mjs --out=/path/to/dir
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const rootArg = process.argv.find((arg) => arg.startsWith('--root='));
const ROOT = rootArg
  ? path.resolve(rootArg.slice('--root='.length))
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const DEFAULT_OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs/screenshots/im3-set-effort');
const OUT = outArg ? outArg.slice('--out='.length) : DEFAULT_OUT;
const prefixArg = process.argv.find((arg) => arg.startsWith('--prefix='));
const PREFIX = prefixArg ? prefixArg.slice('--prefix='.length) : 'after';
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) {
  console.error('im3 screenshots: no Chromium available');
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
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TZ = 'Australia/Sydney';
const CLOCK = Date.parse('2026-12-06T12:00:00+11:00');
const MON = '2026-11-30';
const set = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });

function fixture(theme, { ratings = true } = {}) {
  return {
    schemaVersion: 5, currentWeek: '2', activeProgramId: 'hybrid_engine', activeActivationId: 'current',
    settings: { sex: 'male', name: 'Effort Athlete', theme, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true },
    weeks: {
      '1': {
        dates: { mon: '2026-11-23', wed: '2026-11-25' },
        lifts: {
          mon: { 'Bench Press': [
            set(100, 5, ratings ? { rir: 2 } : {}),
            set(100, 5, ratings ? { rir: 1 } : {}),
            set(100, 5),
            set(100, 5, ratings ? { failure: true } : {}),
          ] },
          wed: { 'Back Squat': [set(140, 5, ratings ? { rir: 3 } : {})] },
        },
        runs: {},
      },
      '2': {
        dates: { mon: MON, tue: '2026-12-01' },
        lifts: {
          mon: { 'Bench Press': [set(105, 5, ratings ? { rir: 0 } : {}), set(105, 5, ratings ? { rir: 4 } : {})] },
          tue: { 'Back Squat': [set(142.5, 5, ratings ? { rir: 3.5 } : {})] },
        },
        runs: { tue: { dist: '6.0', time: '29:00' } },
      },
      'arch:past:1': {
        dates: { mon: '2026-11-16' },
        lifts: { mon: { 'Back Squat': [set(135, 5, ratings ? { rir: 2 } : {})] } },
      },
    },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openPage({ width, theme, zoom = false, noRatings = false }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    timezoneId: TZ,
    colorScheme: theme,
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    STORAGE_KEY, JSON.stringify(fixture(theme, { ratings: !noRatings })),
  ]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  if (zoom) await page.addStyleTag({ content: 'html{font-size:200%!important;}' });
  await page.click('.nav-item[data-target="analytics"]');
  await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 10000 });
  return { context, page };
}

async function captureDetail({ name, width, theme, zoom = false, noRatings = false }) {
  const { context, page } = await openPage({ width, theme, zoom, noRatings });
  try {
    await page.click('#analytics-hub [data-band="exercises"] .se-entry');
    await page.waitForSelector('#analytics-set-effort.active', { timeout: 5000 });
    await page.waitForTimeout(150);
    const metrics = await page.$eval('#analytics-set-effort', (el) => ({
      width: innerWidth,
      theme: document.documentElement.dataset.theme,
      text: getComputedStyle(document.documentElement).fontSize,
      hero: el.querySelector('.se-hero__value')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      share: el.querySelector('.se-hero__share')?.textContent?.trim() || '',
      rows: [...el.querySelectorAll('.se-row')].map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
      trend: el.querySelectorAll('.se-trend__svg').length,
      table: el.querySelectorAll('.pg-data tbody tr').length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`${name}:`, JSON.stringify(metrics));
  } finally {
    await context.close();
  }
}

async function captureSurface({ name, width, theme, action }) {
  const { context, page } = await openPage({ width, theme });
  try {
    if (action === 'stats') {
      await page.evaluate(() => document.querySelector('[data-action="open-analytics"][data-context="strength"]')?.click());
      await page.waitForSelector('#analytics-strength.active', { timeout: 5000 });
      await page.click('#analytics-strength [data-an-tab="stats"]');
      await page.waitForSelector('#strengthMixSection .se-entry', { timeout: 5000 });
      await page.locator('#strengthMixSection').scrollIntoViewIfNeeded();
    } else {
      await page.locator('#analytics-hub [data-band="exercises"]').scrollIntoViewIfNeeded();
    }
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`${name}: captured`);
  } finally {
    await context.close();
  }
}

try {
  for (const width of [320, 390, 412]) {
    for (const theme of ['light', 'dark']) {
      await captureDetail({ name: `${PREFIX}-set-effort-${theme}-${width}`, width, theme });
    }
  }
  for (const [width, theme] of [[320, 'dark'], [390, 'light']]) {
    await captureDetail({ name: `${PREFIX}-set-effort-${theme}-${width}-200`, width, theme, zoom: true });
  }
  await captureDetail({ name: `${PREFIX}-set-effort-empty-light-390`, width: 390, theme: 'light', noRatings: true });
  await captureSurface({ name: `${PREFIX}-main-exercises-row-light-390`, width: 390, theme: 'light', action: 'hub' });
  await captureSurface({ name: `${PREFIX}-strength-rep-ranges-light-390`, width: 390, theme: 'light', action: 'stats' });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Screenshots written to ${OUT}`);
