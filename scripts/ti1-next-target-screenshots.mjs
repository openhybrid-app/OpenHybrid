// =============================================================================
// TI1 — NEXT TARGET SCREENSHOTS
//
// Real cockpit and saved-receipt captures from the same fictional athlete used
// by the UX1/finish checks. Run once with `--root` pointing at the pre-TI1
// worktree for "before", then from this branch for "after".
//
// Usage:
//   node scripts/ti1-next-target-screenshots.mjs --root=/path/to/main --prefix=before
//   node scripts/ti1-next-target-screenshots.mjs --prefix=after
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const rootArg = process.argv.find((arg) => arg.startsWith('--root='));
const ROOT = rootArg
  ? path.resolve(rootArg.slice('--root='.length))
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = outArg
  ? outArg.slice('--out='.length)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs/screenshots/ti1-next-target');
const prefixArg = process.argv.find((arg) => arg.startsWith('--prefix='));
const PREFIX = prefixArg ? prefixArg.slice('--prefix='.length) : 'after';
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) {
  console.error('TI1 screenshots: no Chromium available');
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
const set = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), tr: 5, ...extra });

function fixture(theme, scenario) {
  const state = buildSyntheticAthleteState({ theme });
  const bench = 'Barbell Bench Press';
  if (scenario === 'partial-cockpit') {
    state.weeks['4'].lifts.mon[bench] = state.weeks['4'].lifts.mon[bench].slice(0, 2);
  }
  if (scenario === 'returning') {
    for (const key of ['1', '2', '3']) delete state.weeks[key].lifts.mon[bench];
    state.weeks['4'].dates.mon = '2026-11-02';
  }
  if (scenario === 'hard') {
    const sets = state.weeks['4'].lifts.mon[bench];
    sets[sets.length - 1].failure = true;
  }
  if (scenario === 'receipt' || scenario === 'receipt-partial') {
    state.weeks['5'].dates.mon = '2026-11-30';
    state.weeks['5'].lifts.mon[bench] = scenario === 'receipt-partial'
      ? [set(105, 5), set(105, 5)]
      : [set(105, 5), set(105, 5), set(105, 5), set(105, 5)];
    state.weeks['5'].sessionStatus = { mon: 'in_progress' };
  }
  return state;
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function pageFor({ width, theme, scenario = 'normal', zoom = false }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    timezoneId: SYNTHETIC_TIMEZONE,
    colorScheme: theme,
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    SYNTHETIC_STORAGE_KEY, JSON.stringify(fixture(theme, scenario)),
  ]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  return { context, page };
}

async function openCockpit(page, { start = true } = {}) {
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding .tl-today');
  await page.locator('#trainLanding .tl-today__primary').first().click();
  await page.waitForSelector('#trainCockpit:not([hidden])');
  if (start && !(await page.locator('#cockpitActiveHead').isVisible().catch(() => false))) {
    await page.locator('#startWorkoutBtn').click();
  }
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
  await page.waitForTimeout(250);
}

async function openReceipt(page) {
  await openCockpit(page);
  await page.evaluate(() => {
    const cta = document.createElement('button');
    cta.setAttribute('data-action', 'open-finish-modal');
    cta.style.display = 'none';
    document.body.appendChild(cta); cta.click(); cta.remove();
  });
  await page.waitForSelector('#summaryModal.active');
  await page.locator('#summarySaveAction').click();
  await page.waitForSelector('#sessionRecapScreen', { state: 'visible' });
  await page.waitForTimeout(350);
  await page.locator('#sessionRecapContent [data-recap-tab="summary"]').click().catch(() => {});
}

async function captureCockpit({ width, theme, scenario = 'normal', zoom = false, disclosure = false, prestart = false }) {
  const { context, page } = await pageFor({ width, theme, scenario, zoom });
  try {
    await openCockpit(page, { start: !prestart });
    if (disclosure) {
      const details = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .previous-session');
      await details.scrollIntoViewIfNeeded();
      await details.locator('summary').click();
      await page.waitForFunction(() => document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .previous-session')?.open);
      await details.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
    }
    const name = `${PREFIX}-${scenario === 'normal' ? 'cockpit' : scenario}-${theme}-${width}${zoom ? '-200' : ''}${disclosure ? '-disclosure' : ''}${prestart ? '-prestart' : ''}`;
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    const seen = await page.evaluate(() => {
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const focus = card?.querySelector('.cockpit-focus');
      return {
        focus: focus?.textContent?.replace(/\s+/g, ' ').trim() || '',
        value: focus?.querySelector('.cockpit-focus__value')?.textContent?.trim() || '',
        why: focus?.querySelector('.cockpit-focus__why')?.textContent?.trim() || '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    console.log(`${name}:`, JSON.stringify(seen));
  } finally {
    await context.close();
  }
}

async function captureReceipt({ width, theme, scenario = 'receipt' }) {
  const { context, page } = await pageFor({ width, theme, scenario });
  try {
    await openReceipt(page);
    const name = `${PREFIX}-${scenario}-${theme}-${width}`;
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    const seen = await page.evaluate(() => ({
      next: document.querySelector('.recap-lift__next')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      lifts: document.querySelector('.studio-recap-lifts')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    console.log(`${name}:`, JSON.stringify(seen));
  } finally {
    await context.close();
  }
}

try {
  for (const [width, theme] of [[390, 'light'], [320, 'dark'], [412, 'light'], [390, 'dark'], [320, 'light'], [412, 'dark']]) {
    await captureCockpit({ width, theme });
  }
  for (const [width, theme] of [[320, 'dark'], [390, 'light']]) {
    await captureCockpit({ width, theme, zoom: true });
  }
  await captureCockpit({ width: 390, theme: 'light', disclosure: true });
  await captureCockpit({ width: 390, theme: 'light', prestart: true });
  await captureReceipt({ width: 390, theme: 'light' });
  await captureReceipt({ width: 320, theme: 'dark' });
  await captureReceipt({ width: 390, theme: 'light', scenario: 'receipt-partial' });
  await captureCockpit({ width: 390, theme: 'light', scenario: 'partial-cockpit' });
  await captureCockpit({ width: 390, theme: 'light', scenario: 'returning' });
  await captureCockpit({ width: 390, theme: 'light', scenario: 'hard' });
  await captureCockpit({ width: 320, theme: 'dark', scenario: 'hard' });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`TI1 screenshots written to ${OUT}`);
