// @ts-check
// =============================================================================
// PHASE 4B — rendered screenshot + accessibility/overflow capture
//
// Runs the real built app against deterministic synthetic athlete fixtures
// (never real data) for the daily-coaching states changed in 0.38.1:
//   deload, moved-away, skipped and retained changed-title override.
// Captures 320/390/412/desktop, light/dark and 200% text, and records measured
// overflow/control geometry in manifest.json.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_ACTIVATION_ID, SYNTHETIC_CLOCK_MS,
  SYNTHETIC_PROGRAM_ID, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(HERE, 'docs/design/phase4b-daily-coaching-correctness/screenshots');
await mkdir(OUT, { recursive: true });
const runtime = await resolveChromium();
if (!runtime) {
  console.error('Chromium unavailable — capture skipped');
  process.exit(process.argv.includes('--required') ? 1 : 0);
}
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\//, '');
    const file = path.resolve(HERE, rel);
    if (!file.startsWith(`${HERE}${path.sep}`) && file !== path.join(HERE, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
const KEY = SYNTHETIC_STORAGE_KEY;
const TODAY = '2026-11-30';
const WEEK_START = '2026-11-30';

function fixture(scenario, theme) {
  const state = buildSyntheticAthleteState({ theme });
  const program = state.customPrograms[0];
  if (scenario === 'deload') {
    program.weeklyVolModifiers['5'] = { sets: 2, reps: 5, intensityLabel: 'Deload week', deload: true };
  } else if (scenario === 'moved') {
    state.weekSchedule = { [WEEK_START]: { mon: '2026-12-04' } };
    state.weekScheduleMeta = {
      [WEEK_START]: { mon: { activationId: SYNTHETIC_ACTIVATION_ID, programId: SYNTHETIC_PROGRAM_ID, status: 'moved' } },
    };
  } else if (scenario === 'skipped') {
    state.weekSchedule = { [WEEK_START]: {} };
    state.weekScheduleMeta = {
      [WEEK_START]: { mon: { activationId: SYNTHETIC_ACTIVATION_ID, programId: SYNTHETIC_PROGRAM_ID, status: 'skipped' } },
    };
  } else if (scenario === 'override') {
    program.weekOverrides = {
      '5': {
        days: {
          mon: {
            title: 'Custom Upper', badge: 'Training', color: 'var(--accent-blue)',
            desc: 'Barbell Bench Press (3x5)', runs: 'Rest', lifts: ['Barbell Bench Press'],
          },
        },
      },
    };
  }
  return state;
}

const manifest = [];
const failures = [];
async function capture(name, {
  scenario = 'deload', theme = 'dark', width = 390, height = 900, zoom = false, fullPage = false,
  surface = 'home',
} = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme, timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(fixture(scenario, theme))]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error?.message || String(error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  if (zoom) {
    await page.addStyleTag({ content: 'html { font-size: 32px !important; } * { transition: none !important; animation: none !important; }' });
  }
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  for (let i = 0; i < 4; i += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(70);
  }
  if (surface === 'train') {
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-today', { timeout: 15000 });
    await page.locator('#trainLanding .tl-today').scrollIntoViewIfNeeded().catch(() => {});
  }
  await page.waitForTimeout(220);
  const metrics = await page.evaluate(({ view, zoomed }) => {
    const root = document.documentElement;
    const scope = view === 'train' ? document.getElementById('trainLanding') : document.getElementById('view-home');
    const text = (scope?.innerText || '').replace(/\s+/g, ' ').trim();
    const buttons = [...(scope?.querySelectorAll('button, [role="button"], a[href], input, select, textarea') || [])]
      .filter((el) => {
        const r = /** @type {HTMLElement} */ (el).getBoundingClientRect();
        const style = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      });
    const small = buttons.filter((el) => {
      const r = /** @type {HTMLElement} */ (el).getBoundingClientRect();
      return r.height < 43.5 || r.width < 43.5;
    }).length;
    return {
      overflow: root.scrollWidth > root.clientWidth + 1,
      overflowPx: Math.max(0, root.scrollWidth - root.clientWidth),
      zoomed,
      buttonCount: buttons.length,
      smallTargets: small,
      todayState: document.querySelector('#homeTodayCardArticle')?.getAttribute('data-today-state') || null,
      cardTitle: document.querySelector('#homeTodayCardArticle .today-card__title')?.textContent?.trim() || null,
      cardMeta: document.querySelector('#homeTodayCardArticle .today-card__meta')?.textContent?.replace(/\s+/g, ' ').trim() || null,
      guidance: document.querySelector('#homeTodayCardArticle .today-card__status-copy')?.textContent?.trim() || null,
      excerpt: text.slice(0, 420),
    };
  }, { view: surface, zoomed: zoom });
  const file = `${name}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage });
  manifest.push({
    file, surface, scenario, theme, viewport: `${width}x${height}`, textScale: zoom ? '200%' : '100%',
    ...metrics, pageErrors: errors,
  });
  if (metrics.overflow) failures.push(`${name}: horizontal overflow ${metrics.overflowPx}px`);
  if (errors.length) failures.push(`${name}: page errors ${errors.join('; ')}`);
  await context.close();
  console.log(`captured ${file}`);
}

const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
try {
  // Core deload state across required widths/themes/text scale.
  await capture('home-deload-dark-390', { scenario: 'deload', theme: 'dark', width: 390 });
  await capture('home-deload-light-390', { scenario: 'deload', theme: 'light', width: 390 });
  await capture('home-deload-dark-320', { scenario: 'deload', theme: 'dark', width: 320, height: 760 });
  await capture('home-deload-light-320', { scenario: 'deload', theme: 'light', width: 320, height: 760 });
  await capture('home-deload-dark-412', { scenario: 'deload', theme: 'dark', width: 412 });
  await capture('home-deload-light-412', { scenario: 'deload', theme: 'light', width: 412 });
  await capture('home-deload-dark-desktop', { scenario: 'deload', theme: 'dark', width: 1280, height: 900 });
  await capture('home-deload-dark-390-200pct', { scenario: 'deload', theme: 'dark', width: 390, height: 1200, zoom: true });
  await capture('home-deload-light-320-200pct', { scenario: 'deload', theme: 'light', width: 320, height: 1200, zoom: true });
  // Moved-away / skipped / retained override render as rest or custom title.
  for (const scenario of ['moved', 'skipped', 'override']) {
    await capture(`home-${scenario}-dark-390`, { scenario, theme: 'dark', width: 390 });
    await capture(`home-${scenario}-light-390`, { scenario, theme: 'light', width: 390 });
    await capture(`home-${scenario}-dark-320`, { scenario, theme: 'dark', width: 320, height: 760 });
  }
  // Workout entry (Train landing) agrees with Home for the same states.
  await capture('train-deload-dark-390', { scenario: 'deload', theme: 'dark', width: 390, surface: 'train' });
  await capture('train-deload-light-390', { scenario: 'deload', theme: 'light', width: 390, surface: 'train' });
  await capture('train-moved-dark-390', { scenario: 'moved', theme: 'dark', width: 390, surface: 'train' });
  await capture('train-override-dark-390', { scenario: 'override', theme: 'dark', width: 390, surface: 'train' });
} finally {
  await browser.close();
  server.close();
}
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({
  capturedAt: '2026-12-24', fixture: 'scripts/lib/synthetic-athlete.mjs (fictional synthetic athlete)',
  today: TODAY, manifest,
}, null, 2) + '\n');
if (failures.length) {
  console.error('CAPTURE FAILURES:\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log(`Phase 4B capture complete: ${manifest.length} images → ${path.relative(HERE, OUT)}`);
