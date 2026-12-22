// =============================================================================
// V9a PROGRESS REFLOW CAPTURE — documentation aid, not a product check.
//
//   node scripts/v9a-progress-reflow-capture.mjs --out=docs/screenshots/v9a-progress-reflow/before
//
// Renders Progress and Review → Month with the deterministic synthetic athlete
// at 320/390/412 in Light and Studio dark, plus 320/390 at 200% text. It writes
// measured viewport geometry beside the renders. No real athlete data is used.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY, SYNTHETIC_CLOCK_MS } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = path.resolve(ROOT, outArg ? outArg.slice('--out='.length) : 'docs/screenshots/v9a-progress-reflow/capture');

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2',
};
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html'
      : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const body = await readFile(path.resolve(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const runtime = await resolveChromium();
if (!runtime) {
  console.error('v9a capture: no Chromium available');
  process.exit(1);
}
const { chromium, executablePath } = runtime;

const MODES = [
  { theme: 'light', width: 320, scale: 1 },
  { theme: 'light', width: 390, scale: 1 },
  { theme: 'light', width: 412, scale: 1 },
  { theme: 'dark', width: 320, scale: 1 },
  { theme: 'dark', width: 390, scale: 1 },
  { theme: 'dark', width: 412, scale: 1 },
  { theme: 'light', width: 320, scale: 2 },
  { theme: 'light', width: 390, scale: 2 },
  { theme: 'dark', width: 320, scale: 2 },
  { theme: 'dark', width: 390, scale: 2 },
];

const openHub = async (page) => {
  await page.evaluate(() => {
    const cta = document.createElement('button');
    cta.setAttribute('data-action', 'open-analytics');
    cta.setAttribute('data-context', 'hub');
    cta.style.display = 'none';
    document.body.appendChild(cta);
    cta.click();
    cta.remove();
  });
  await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 15000 });
  await page.waitForTimeout(350);
};

const readGeometry = () => {
  const hub = document.getElementById('analytics-hub');
  const review = document.getElementById('analytics-weekly-review');
  const reviewVisible = !!review && getComputedStyle(review).display !== 'none';
  const bars = reviewVisible ? review.querySelector('.wrev-bars') : null;
  const stats = reviewVisible ? review.querySelector('.wrev-stats') : null;
  const table = reviewVisible ? review.querySelector('.table-wrapper') : null;
  const block = reviewVisible ? document.getElementById('blockReviewContainer') : null;
  const vw = document.documentElement.clientWidth;
  return {
    vw,
    docOverflow: document.documentElement.scrollWidth - vw,
    bodyOverflow: document.body.scrollWidth - vw,
    hubOverflow: hub ? hub.scrollWidth - hub.clientWidth : null,
    names: hub ? [...hub.querySelectorAll('.pg-ex__name')].map((el) => ({
      text: el.textContent.trim().slice(0, 48),
      width: el.clientWidth,
      scrollWidth: el.scrollWidth,
    })) : [],
    prs: hub ? [...hub.querySelectorAll('.pg-ex__pr')].map((el) => {
      const rect = el.getBoundingClientRect();
      return { text: el.textContent.trim(), left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) };
    }) : [],
    stacks: hub ? [...hub.querySelectorAll('.pg-stack')].map((el) => getComputedStyle(el).overflowX) : [],
    sparks: hub ? [...hub.querySelectorAll('.pg-ex__spark')].map((el) => getComputedStyle(el).display) : [],
    reviewOverflow: reviewVisible ? review.scrollWidth - review.clientWidth : null,
    blockOverflow: block ? block.scrollWidth - block.clientWidth : null,
    barsOverflowX: bars ? getComputedStyle(bars).overflowX : '',
    statsColumns: stats ? getComputedStyle(stats).gridTemplateColumns : '',
    tableTabIndex: table ? table.tabIndex : null,
    tableOverflowX: table ? getComputedStyle(table).overflowX : '',
  };
};

const shot = async (page, name, selector) => {
  if (selector) {
    await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'start' }), selector);
    await page.waitForTimeout(250);
  } else {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(120);
  }
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
};

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const evidence = [];

try {
  for (const mode of MODES) {
    const state = buildSyntheticAthleteState({ theme: mode.theme, palette: 'midnight' });
    const context = await createBrowserContext(browser, {
      viewport: { width: mode.width, height: 900 },
      colorScheme: mode.theme,
    });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.locator('button', { hasText: 'NOT YET' }).click({ timeout: 500 }).catch(() => {});
    await page.waitForTimeout(300);
    if (mode.scale === 2) {
      await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      await page.waitForTimeout(300);
    }

    const suffix = `${mode.theme}-${mode.width}${mode.scale === 2 ? '-200' : ''}`;
    const record = { ...mode, screens: {}, errors };
    await openHub(page);
    record.geometry = await page.evaluate(readGeometry);
    await shot(page, `hub-${suffix}`);
    await shot(page, `hub-exercises-${suffix}`, '#band-exercises');
    await shot(page, `hub-muscles-${suffix}`, '#band-muscles');

    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.click('#analytics-weekly-review [data-an-tab="month"]');
    await page.waitForSelector('#blockReviewContainer .pg-block', { timeout: 4000 });
    await page.waitForTimeout(350);
    record.reviewGeometry = await page.evaluate(readGeometry);
    await shot(page, `review-${suffix}`);
    await shot(page, `review-chart-${suffix}`, '.wrev-bars');
    evidence.push(record);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

await writeFile(path.join(OUT, 'geometry.json'), `${JSON.stringify(evidence)}\n`);
console.log(`V9a capture written to ${OUT}`);
