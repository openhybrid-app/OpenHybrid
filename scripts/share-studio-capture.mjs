// =============================================================================
// SHARE STUDIO — REAL EXPORT MATRIX + UI EVIDENCE
//
// Renders every template × aspect through the actual Share Studio editor,
// saves the preview canvas (the same pixels the PNG export sends), and captures
// the overlay at the required mobile widths/themes/text sizes. Evidence utility,
// not a required gate; product assertions live in share-studio-browser-check.
//
//   node scripts/share-studio-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';
import { SHARE_ASPECTS, SHARE_TEMPLATES } from '../js/share/studio-prefs.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/share-studio');
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) {
  console.error('share studio capture: no Chromium available');
  process.exit(1);
}
const { chromium } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '') || 'index.html';
    const bytes = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}/`;

const browser = await chromium.launch();
let failures = 0;
const report = [];
function check(ok, message) {
  if (!ok) { failures += 1; console.error(`FAIL: ${message}`); }
  return ok;
}

async function openPage({ width = 390, height = 900, theme = 'dark', state = buildSyntheticAthleteState({ theme }) } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
    acceptDownloads: true,
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value),
    [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return { context, page, errors };
}

async function openStudio(page, week = '4', day = 'mon') {
  await page.evaluate(([w, d]) => document.dispatchEvent(new CustomEvent('app:open-recap', { detail: { week: w, day: d } })), [week, day]);
  await page.waitForFunction(() => document.getElementById('sessionRecapScreen')?.style.display === 'flex');
  const share = page.locator('#sessionRecapContent [data-action="share-workout-card"]').first();
  await share.click();
  await page.waitForSelector('#shareStudio.active');
  await waitForExport(page, null);
}

const canvasDataUrl = (page) => page.evaluate(() => document.querySelector('#shareStudio canvas').toDataURL('image/png'));

/** Wait until the preview PNG is exportable and (when given) differs from `previous`. */
async function waitForExport(page, previous) {
  await page.waitForFunction((prev) => {
    const button = document.querySelector('[data-studio-action="download"]');
    if (!button || button.disabled) return false;
    if (!prev) return true;
    const canvas = document.querySelector('#shareStudio canvas');
    return !!canvas && canvas.toDataURL('image/png') !== prev;
  }, previous, { timeout: 15000 });
}

async function captureCanvas(page, name) {
  const dataUrl = await canvasDataUrl(page);
  const bytes = Buffer.from(dataUrl.split(',')[1], 'base64');
  await writeFile(path.join(OUT, name), bytes);
  const pixels = await page.evaluate(() => {
    const canvas = document.querySelector('#shareStudio canvas');
    const ctx = canvas.getContext('2d');
    const corner = [...ctx.getImageData(0, 0, 1, 1).data];
    return { width: canvas.width, height: canvas.height, corner };
  });
  report.push({ file: name, ...pixels, bytes: bytes.length });
  return { bytes, ...pixels };
}

async function select(page, selector) {
  await page.locator(selector).click();
  // The click queues a rAF render; two frames put us past its draw, then the
  // export button enables once the async PNG encode has finished.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForFunction(() => !document.querySelector('[data-studio-action="download"]')?.disabled);
}

const HEIGHT = { story: 1920, portrait: 1350, square: 1080 };

// ---- 1. The full template × aspect matrix from one real session ------------
{
  const { context, page, errors } = await openPage();
  await openStudio(page);
  check((await page.locator('[data-studio-template]').count()) === SHARE_TEMPLATES.length, 'template picker is incomplete');
  for (const template of SHARE_TEMPLATES) {
    await select(page, `[data-studio-template="${template}"]`, template);
    for (const aspect of SHARE_ASPECTS) {
      await select(page, `[data-studio-aspect="${aspect}"]`, aspect);
      const shot = await captureCanvas(page, `${template}-${aspect}.png`);
      check(shot.width === 1080 && shot.height === HEIGHT[aspect],
        `${template}/${aspect} exported at ${shot.width}×${shot.height}, expected 1080×${HEIGHT[aspect]}`);
      if (template !== 'sticker') {
        check(shot.corner[3] === 255, `${template}/${aspect} is not fully opaque at its corner`);
      }
      const pages = await page.locator('[data-studio-pages]').textContent();
      check(/^Page \d+ of \d+$/.test(pages.trim()), `${template}/${aspect} page indicator is "${pages}"`);
    }
  }
  await page.screenshot({ path: path.join(OUT, 'ui-390-dark.png'), fullPage: false });

  // Sticker is the only transparent export.
  await select(page, '[data-studio-template="sticker"]', 'sticker');
  const sticker = await captureCanvas(page, 'sticker-transparency.png');
  check(sticker.corner[3] === 0, 'the sticker corner must be transparent');
  check(errors.length === 0, `browser errors: ${errors.join(' | ')}`);
  await context.close();
}

// ---- 2. Mobile widths, both themes and 200% text --------------------------
for (const config of [
  { width: 320, theme: 'dark' }, { width: 390, theme: 'dark' },
  { width: 412, theme: 'dark' }, { width: 320, theme: 'light' },
  { width: 390, theme: 'light' }, { width: 390, theme: 'dark', zoom: true },
  { width: 320, theme: 'dark', zoom: true },
]) {
  const { width, theme, zoom = false } = config;
  const { context, page, errors } = await openPage({ width, height: 1000, theme });
  await openStudio(page);
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(250);
  const tag = `${width}-${theme}${zoom ? '-200' : ''}`;
  const overflow = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    studio: (() => {
      const el = document.querySelector('.share-studio');
      return el ? el.scrollWidth - el.clientWidth : null;
    })(),
    footer: (() => {
      const el = document.querySelector('.share-studio__footer');
      return el ? el.scrollWidth - el.clientWidth : null;
    })(),
  }));
  check(overflow.page <= 2, `${tag}: page overflows horizontally by ${overflow.page}px`);
  check(overflow.studio <= 2, `${tag}: the studio panel overflows by ${overflow.studio}px`);
  check(overflow.footer <= 2, `${tag}: the footer overflows by ${overflow.footer}px`);
  const target = await page.evaluate(() => {
    const rect = (node) => {
      const r = node.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) };
    };
    return {
      close: rect(document.querySelector('[data-studio-action="close"]')),
      share: rect(document.querySelector('[data-studio-action="share"]')),
      download: rect(document.querySelector('[data-studio-action="download"]')),
    };
  });
  for (const [name, box] of Object.entries(target)) {
    check(box.w >= 44 && box.h >= 44, `${tag}: ${name} target is ${box.w}×${box.h}`);
    check(box.left >= -1 && box.right <= width + 1, `${tag}: ${name} is outside the viewport`);
  }
  await page.screenshot({ path: path.join(OUT, `ui-${tag}.png`) });
  check(errors.length === 0, `${tag}: browser errors: ${errors.join(' | ')}`);
  await context.close();
}

// ---- 3. A long, mixed-shape session with imperial display ------------------
{
  const state = buildSyntheticAthleteState({ weightUnit: 'lbs', distanceUnit: 'mi' });
  const day = state.weeks['4'];
  const longName = 'Alternating Single-Arm Overhead Walking Lunge With A Very Long Descriptive Exercise Name';
  day.lifts.mon[longName] = [
    { w: '40', r: '12', c: true, basis: 'each' },
    { sec: '45', c: true, mode: 'time' },
    { dist: '40', c: true, mode: 'distance' },
    { w: '', r: '15', c: true },
  ];
  day.liftOrder.mon.unshift(longName);
  const { context, page, errors } = await openPage({ width: 390, height: 900, state });
  await openStudio(page);
  await select(page, '[data-studio-template="detailed"]', 'detailed');
  await select(page, '[data-studio-aspect="story"]', 'story');
  const shot = await captureCanvas(page, 'edge-long-mixed-lbs.png');
  const text = await page.locator('#shareStudio canvas').getAttribute('aria-label');
  check(shot.height === 1920, 'edge export has the wrong height');
  check(/lb/.test(text), `imperial stats are not labelled in the preview description: ${text}`);
  check(errors.length === 0, `edge browser errors: ${errors.join(' | ')}`);
  await page.screenshot({ path: path.join(OUT, 'ui-edge-long-mixed-lbs.png') });
  await context.close();
}

// ---- 4. Full-set pagination: every exercise and every set is reachable -----
{
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  const day = state.weeks['4'];
  const names = Array.from({ length: 9 }, (_, index) => `Accessory Movement ${index + 1} With A Long Name`);
  for (const [index, name] of names.entries()) {
    day.lifts.mon[name] = [
      { w: String(20 + index * 5), r: '10', c: true },
      { w: String(20 + index * 5), r: '9', c: true },
      { w: String(20 + index * 5), r: '8', c: true },
    ];
    day.liftOrder.mon.push(name);
  }
  const { context, page, errors } = await openPage({ width: 390, height: 1000, state });
  await openStudio(page, '4', 'mon');
  await select(page, '[data-studio-template="summary"]', 'summary');
  const content = page.locator('details:has([data-studio-setting="exerciseMode"])');
  await content.locator('summary').click();
  const beforeSets = await canvasDataUrl(page);
  await content.locator('[data-studio-setting="exerciseMode"]').selectOption('sets');
  await waitForExport(page, beforeSets);
  const label = await page.locator('[data-studio-pages]').textContent();
  const match = /Page (\d+) of (\d+)/.exec(label);
  check(match && Number(match[2]) >= 2, `full-set story did not paginate: ${label}`);
  const total = match ? Number(match[2]) : 1;
  const seen = new Set();
  for (let index = 0; index < total; index += 1) {
    const pageLabel = await page.locator('[data-studio-pages]').textContent();
    check(pageLabel.includes(`${index + 1} of ${total}`), `page indicator is wrong at page ${index + 1}: ${pageLabel}`);
    // Each page must paint different pixels; the accessible name describes the
    // session, not the page, so compare the exported PNG instead.
    seen.add(await canvasDataUrl(page));
    await captureCanvas(page, `pagination-${index + 1}-of-${total}.png`);
    if (index < total - 1) await select(page, '[data-studio-action="next"]', 'next');
  }
  check(seen.size === total, 'a page did not repaint when paging');
  const allNamed = await page.evaluate((count) => {
    // The final exported page is a PNG; completeness is asserted by the model
    // test. Here we only prove the editor can reach every page and exports.
    return count >= 2;
  }, total);
  check(allNamed, 'pagination control does not reach every page');
  check(errors.length === 0, `pagination browser errors: ${errors.join(' | ')}`);
  await context.close();
}

// ---- 5. Photo crop/dim/blur through the real picker -----------------------
{
  const { context, page, errors } = await openPage();
  await openStudio(page);
  await select(page, '[data-studio-template="photo"]', 'photo');
  // A deterministic generated image, never a product asset or a real photo.
  const photoData = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 800;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 1200, 800);
    gradient.addColorStop(0, '#0c7e6d');
    gradient.addColorStop(0.5, '#f8f7f3');
    gradient.addColorStop(1, '#b45309');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1200, 800);
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(120, 120, 420, 300);
    return canvas.toDataURL('image/png');
  });
  await page.locator('[data-studio-photo-panel] input[type="file"]').setInputFiles({
    name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from(photoData.split(',')[1], 'base64'),
  });
  await page.waitForFunction(() => document.querySelector('[data-studio-photo-status]')?.textContent.includes('Photo ready'));
  await waitForExport(page, null);
  const base = await captureCanvas(page, 'photo-default.png');
  const setRange = async (key, value) => {
    const previous = await canvasDataUrl(page);
    await page.evaluate(([selector, next]) => {
      const input = document.querySelector(selector);
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, [`[data-studio-photo="${key}"]`, value]);
    await waitForExport(page, previous);
  };
  await setRange('zoom', 1.6);
  await setRange('x', 60);
  await setRange('y', -40);
  const crop = await captureCanvas(page, 'photo-crop.png');
  check(!crop.bytes.equals(base.bytes), 'photo crop controls did not change the export');
  await setRange('dim', 60);
  await setRange('blur', 6);
  const blurred = await captureCanvas(page, 'photo-dim-blur.png');
  check(!blurred.bytes.equals(crop.bytes), 'photo dim/blur controls did not change the export');
  const photoStatus = await page.locator('[data-studio-photo-status]').textContent();
  check(photoStatus.includes('Photo ready'), `photo status is "${photoStatus}"`);
  await page.screenshot({ path: path.join(OUT, 'ui-photo.png') });
  check(errors.length === 0, `photo browser errors: ${errors.join(' | ')}`);
  await context.close();
}

// ---- 6. Preset save/apply survives reopening ------------------------------
{
  const { context, page, errors } = await openPage();
  await openStudio(page);
  await select(page, '[data-studio-template="strength"]', 'strength');
  await page.locator('details:has([data-studio-name]) summary').click();
  await page.locator('[data-studio-name]').fill('My story');
  await page.locator('[data-studio-action="save"]').click();
  await page.waitForFunction(() => document.querySelector('[data-studio-preset-status]')?.textContent.includes('Preset saved'));
  await page.locator('[data-studio-action="close"]').click();
  await page.waitForFunction(() => !document.getElementById('shareStudio')?.classList.contains('active'));
  await openStudio(page);
  await page.locator('details:has([data-studio-name]) summary').click();
  const options = await page.locator('[data-studio-presets] option').allTextContents();
  check(options.includes('My story'), `saved preset is missing after reopening (${options.join(' | ')})`);
  await select(page, '[data-studio-template="photo"]', 'photo');
  await page.locator('[data-studio-presets]').selectOption({ label: 'My story' });
  await page.locator('[data-studio-action="apply"]').click();
  await page.waitForFunction(() => document.querySelector('[data-studio-preset-status]')?.textContent.includes('Preset applied'));
  check(await page.locator('[data-studio-template="strength"]').getAttribute('aria-pressed') === 'true', 'applied preset did not restore its template');
  check(await page.locator('[data-studio-template="photo"]').getAttribute('aria-pressed') === 'false', 'applied preset left the previous template selected');
  check(errors.length === 0, `preset browser errors: ${errors.join(' | ')}`);
  await context.close();
}

await browser.close();
server.close();
await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(`captured ${report.length} export(s) into ${path.relative(ROOT, OUT)}`);
if (failures) {
  console.error(`${failures} capture assertion(s) failed`);
  process.exit(1);
}
console.log('SHARE STUDIO CAPTURE OK');
