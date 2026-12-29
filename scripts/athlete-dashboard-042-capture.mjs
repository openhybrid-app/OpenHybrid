// =============================================================================
// OpenHybrid 0.42 — Athlete Dashboard Phase A preview capture
// -----------------------------------------------------------------------------
// Renders the owner-supplied mockup reference and the isolated implementation
// preview at 320 / 390 / 412 / 768 / 1440, light/dark/accent/state variants,
// and builds side-by-side comparison sheets. Synthetic data only.
//
//   node scripts/athlete-dashboard-042-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW_DIR = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/previews');
const REF_DIR = path.join(PREVIEW_DIR, 'reference');
const TEMP = path.join(tmpdir(), `openhybrid-042-capture-${process.pid}`);
const REFERENCE_PATH = 'docs/design/athlete-dashboard-0.42/reference/owner-mockup.html';
const PREVIEW_PATH = 'prototype/athlete-dashboard-0.42/';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8',
};

function startServer() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        if (!rel || url.pathname.endsWith('/')) rel = `${rel}index.html`;
        const file = path.resolve(ROOT, rel);
        if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe path');
        const body = await readFile(file);
        res.writeHead(200, {
          'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'cache-control': 'no-store',
        });
        res.end(body);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, port: address.port });
    });
  });
}

const manifest = {
  generatedBy: 'scripts/athlete-dashboard-042-capture.mjs',
  syntheticDataOnly: true,
  reference: {
    url: 'https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site',
    note: 'The live URL requires a ChatGPT sign-in (HTTP 401). Captures use the owner-supplied HTML mockup copied to reference/owner-mockup.html with only the synthetic first name/avatar initial sanitised.',
    file: REFERENCE_PATH,
  },
  captures: [],
};

async function capture(page, url, filePath, { width, height, fullPage = false, clip = null, before = null, record = true } = {}) {
  await page.setViewportSize({ width, height });
  await page.goto(url, { waitUntil: 'networkidle' });
  if (before) await before(page);
  await page.waitForTimeout(550);
  await page.screenshot({ path: filePath, fullPage, ...(clip ? { clip } : {}) });
  if (record) {
    manifest.captures.push({
      file: path.relative(ROOT, filePath),
      width,
      height,
      fullPage,
      ...(clip ? { clip } : {}),
    });
  }
}

async function createComparison(browser, base, fileName, left, right, { width, labels }) {
  const page = await browser.newPage({ viewport: { width, height: 400 } });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;background:#0b0f0e;color:#e8f2ee;font:14px/1.4 system-ui,sans-serif;padding:18px}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
    figure{margin:0;min-width:0}
    figcaption{display:flex;align-items:center;gap:8px;font-weight:700;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#9fb3ac;margin:0 0 8px}
    figcaption span{display:inline-block;padding:2px 7px;border-radius:6px;background:#1c2925;color:#9fe4cf;font-size:10px}
    img{display:block;width:100%;height:auto;border:1px solid #2f403a;border-radius:10px;background:#151d1b}
    .note{margin:12px 0 0;color:#8ea39c;font-size:11px}
  </style></head><body>
    <div class="grid">
      <figure><figcaption><span>Reference</span>${labels[0]}</figcaption><img src="${base}/${left}" alt=""></figure>
      <figure><figcaption><span>0.42 preview</span>${labels[1]}</figcaption><img src="${base}/${right}" alt=""></figure>
    </div>
    <p class="note">Synthetic data only. Reference: owner-supplied HTML mockup (reference/owner-mockup.html). Preview: isolated Phase A prototype; production screens are untouched.</p>
  </body></html>`);
  await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(PREVIEW_DIR, fileName), fullPage: true });
  manifest.captures.push({ file: `docs/design/athlete-dashboard-0.42/previews/${fileName}`, width, kind: 'side-by-side comparison' });
  await page.close();
}

async function createContactSheet(browser, base, fileName, items, columns) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;background:#0b0f0e;color:#e8f2ee;font:13px/1.35 system-ui,sans-serif;padding:18px}
    h1{font-size:18px;margin:0 0 4px}p{margin:0 0 14px;color:#8ea39c;font-size:11px}
    .grid{display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));gap:12px}
    figure{margin:0}img{display:block;width:100%;height:auto;border:1px solid #2f403a;border-radius:10px}
    figcaption{font-weight:650;margin-top:5px;color:#cfe0da}
  </style></head><body>
    <h1>Existing Studio 3.0 accent options · Today preview at 390px</h1>
    <p>Same layout, surfaces and semantic tokens; accent changes via the shipped Studio 3.0 appearance model. Synthetic data.</p>
    <div class="grid">${items.map((item) => `<figure><img src="${base}/${item.file}" alt=""><figcaption>${item.label}</figcaption></figure>`).join('')}</div>
  </body></html>`);
  await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(PREVIEW_DIR, fileName), fullPage: true });
  manifest.captures.push({ file: `docs/design/athlete-dashboard-0.42/previews/${fileName}`, width: 1280, kind: 'accent contact sheet' });
  await page.close();
}

function buildGalleryHtml(captures) {
  const prefix = 'docs/design/athlete-dashboard-0.42/previews/';
  const rel = (file) => file.startsWith(prefix) ? file.slice(prefix.length) : file;
  const labelFor = (capture) => {
    const base = path.basename(capture.file, '.png');
    if (capture.kind) return `${base} · ${capture.kind}`;
    return base;
  };
  const section = (id, title, description, filter) => {
    const items = captures.filter(filter);
    if (!items.length) return '';
    return `<section id="${id}"><h2>${title}</h2><p>${description}</p><div class="grid">${items.map((capture) => `<figure><a href="${rel(capture.file)}"><img loading="lazy" src="${rel(capture.file)}" alt="${path.basename(capture.file)}"></a><figcaption>${labelFor(capture)}${capture.width ? ` · ${capture.width}px` : ''}</figcaption></figure>`).join('')}</div></section>`;
  };
  const sections = [
    section('comparisons', 'Side-by-side comparisons', 'Owner-approved mockup reference (left) beside the isolated 0.42 preview (right). Synthetic data only.', (c) => c.kind === 'side-by-side comparison'),
    section('reference', 'Approved reference mockup', 'Sanitised owner-supplied HTML reference captured locally; the live mockup URL requires ChatGPT sign-in (HTTP 401).', (c) => c.kind === 'approved mockup reference'),
    section('states', 'Phase A.1 states · planning and unknown load', 'Mixed planned/recorded day (morning walk + planned Upper A), unrated week (load unknown, never zero), and day-sheet/planning evidence.', (c) => /\/(planning|unrated|partial|stale|empty)-/.test(rel(c.file))),
    section('today', 'Today · responsive', 'Today at 320 / 390 / 412 / 768 / 1440 and full-page desktop, including compact mobile readiness and History access.', (c) => /^today-\d+(-full)?\.png$/.test(rel(c.file))),
    section('week', 'Week · responsive', 'Week/History at 320 / 390 / 412 / 768 / 1440 and full-page desktop with date-derived weekdays and planned/recorded states.', (c) => /^week-\d+(-full)?\.png$/.test(rel(c.file))),
    section('progress', 'Progress · responsive and analytical modules', 'Progress at 320 / 390 / 412 / 768 / 1440, full-page desktop, and an expanded analytical module showing current/previous comparisons and full disclosure.', (c) => /^(progress-\d+(-full|-module-open)?\.png)$/.test(rel(c.file))),
    section('themes', 'Light, AMOLED black and accents', 'Studio 3.0 semantic tokens in light and AMOLED black plus all 12 accents and a custom accent.', (c) => /^(light-|black-|custom-|accents-)/.test(rel(c.file)) || rel(c.file).startsWith('accents/')),
    section('text', '200% text stress', '390px 200% text captures used for visual inspection alongside automated overflow checks.', (c) => rel(c.file).startsWith('text200-') && /^(text200-)/.test(rel(c.file))),
  ].join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenHybrid 0.42 Athlete Dashboard — visual evidence gallery</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:24px;background:#0b0f0e;color:#e8f2ee;font:14px/1.45 system-ui,-apple-system,sans-serif}
h1{font-size:1.5rem;margin:0 0 4px}h2{font-size:1.05rem;margin:28px 0 4px;color:#9fe4cf}p{margin:0 0 12px;color:#9fb3ac;max-width:90ch;font-size:.82rem}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 4px}nav a{color:#9fe4cf;text-decoration:none;border:1px solid #2f403a;border-radius:8px;padding:4px 8px;font-size:.78rem}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}figure{margin:0;min-width:0}img{display:block;width:100%;height:auto;border:1px solid #2f403a;border-radius:10px;background:#151d1b}
figcaption{margin-top:5px;color:#cfe0da;font-size:.72rem;overflow-wrap:anywhere}a{color:inherit}
</style></head><body>
<h1>OpenHybrid 0.42 Athlete Dashboard — visual evidence gallery</h1>
<p>Generated by <code>scripts/athlete-dashboard-042-capture.mjs</code>. Isolated Phase A.1 preview, synthetic data only; no production screen, schema or service worker was changed. Reference: owner-supplied HTML mockup. Evidence index: <a href="../phase-a/08-visual-comparison.md">08-visual-comparison.md</a> and <a href="../phase-a/10-correction-register.md">10-correction-register.md</a>.</p>
<nav><a href="#comparisons">Comparisons</a><a href="#reference">Reference</a><a href="#states">States</a><a href="#today">Today</a><a href="#week">Week</a><a href="#progress">Progress</a><a href="#themes">Themes</a><a href="#text">200% text</a></nav>
${sections}
</body></html>
`;
}

async function main() {
  mkdirSync(PREVIEW_DIR, { recursive: true });
  mkdirSync(REF_DIR, { recursive: true });
  mkdirSync(TEMP, { recursive: true });
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

  // ── Reference mockup captures ─────────────────────────────────────────────
  const referenceUrl = `${base}/${REFERENCE_PATH}`;
  const referenceCapture = async (file, width, height, tabIndex = 0) => {
    await page.setViewportSize({ width, height });
    await page.goto(referenceUrl, { waitUntil: 'networkidle' });
    if (tabIndex > 0) await page.locator('#tabs button').nth(tabIndex).click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(REF_DIR, file) });
    manifest.captures.push({ file: `docs/design/athlete-dashboard-0.42/previews/reference/${file}`, width, height, kind: 'approved mockup reference' });
  };
  await referenceCapture('today-390.png', 390, 844, 0);
  await referenceCapture('today-768.png', 768, 1024, 0);
  await referenceCapture('today-1440.png', 1440, 900, 0);
  await referenceCapture('week-390.png', 390, 844, 1);
  await referenceCapture('week-1440.png', 1440, 900, 1);
  await referenceCapture('progress-390.png', 390, 844, 2);
  await referenceCapture('progress-1440.png', 1440, 900, 2);

  // ── Preview responsive screens ────────────────────────────────────────────
  const previewBase = `${base}/${PREVIEW_PATH}`;
  const widths = [[320, 720], [390, 844], [412, 915], [768, 1024], [1440, 900]];
  for (const screen of ['today', 'week', 'progress']) {
    for (const [width, height] of widths) {
      const url = `${previewBase}?embed=1&screen=${screen}`;
      await capture(page, url, path.join(PREVIEW_DIR, `${screen}-${width}.png`), { width, height });
    }
    await capture(page, `${previewBase}?embed=1&screen=${screen}`, path.join(PREVIEW_DIR, `${screen}-1440-full.png`), {
      width: 1440, height: 900, fullPage: true,
    });
  }

  // ── Light mode ────────────────────────────────────────────────────────────
  for (const [screen, width, height] of [
    ['today', 390, 844], ['today', 1440, 900], ['week', 1440, 900],
    ['progress', 390, 844], ['progress', 1440, 900],
  ]) {
    await capture(page, `${previewBase}?embed=1&screen=${screen}&theme=light`, path.join(PREVIEW_DIR, `light-${screen}-${width}.png`), { width, height });
  }

  // ── Data states ───────────────────────────────────────────────────────────
  for (const [scenario, screen, width, height] of [
    ['partial', 'today', 390, 844],
    ['partial', 'progress', 390, 844],
    ['empty', 'today', 390, 844],
    ['empty', 'week', 1440, 900],
    ['empty', 'progress', 390, 844],
    ['stale', 'today', 390, 844],
  ]) {
    await capture(page, `${previewBase}?embed=1&screen=${screen}&scenario=${scenario}`, path.join(PREVIEW_DIR, `${scenario}-${screen}-${width}.png`), { width, height });
  }

  // ── Phase A.1 correction evidence (planning, unknown load, modules) ───────
  await capture(page, `${previewBase}?embed=1&screen=today&scenario=unrated`, path.join(PREVIEW_DIR, 'unrated-today-390.png'), { width: 390, height: 844 });
  await capture(page, `${previewBase}?embed=1&screen=today&scenario=unrated`, path.join(PREVIEW_DIR, 'unrated-today-1440-full.png'), { width: 1440, height: 900, fullPage: true });
  await capture(page, `${previewBase}?embed=1&screen=week&scenario=unrated`, path.join(PREVIEW_DIR, 'unrated-week-1440.png'), { width: 1440, height: 900 });
  await capture(page, `${previewBase}?embed=1&screen=progress&scenario=unrated`, path.join(PREVIEW_DIR, 'unrated-progress-390.png'), { width: 390, height: 844 });
  await capture(page, `${previewBase}?embed=1&screen=week&scenario=planning&week=2026-12-28`, path.join(PREVIEW_DIR, 'planning-week-1440.png'), { width: 1440, height: 900 });
  await capture(page, `${previewBase}?embed=1&screen=week&scenario=planning&week=2026-12-28`, path.join(PREVIEW_DIR, 'planning-day-sheet-390.png'), {
    width: 390, height: 844,
    before: async (page) => {
      await page.locator('.ad-bar[data-date="2026-12-28"]').click();
      await page.waitForTimeout(150);
    },
  });
  await capture(page, `${previewBase}?embed=1&screen=progress`, path.join(PREVIEW_DIR, 'progress-module-open-390.png'), {
    width: 390, height: 844,
    before: async (page) => {
      await page.evaluate(() => {
        const details = document.querySelector('.ad-accordion__item');
        if (details) details.open = true;
        document.querySelector('.ad-explore')?.scrollIntoView({ block: 'start' });
      });
      await page.waitForTimeout(150);
    },
  });

  // ── 200% text + narrow stress ──────────────────────────────────────────────
  await capture(page, `${previewBase}?embed=1&screen=today&text=200`, path.join(PREVIEW_DIR, 'text200-today-390.png'), { width: 390, height: 844 });
  await capture(page, `${previewBase}?embed=1&screen=progress&text=200`, path.join(PREVIEW_DIR, 'text200-progress-390.png'), { width: 390, height: 844 });
  await capture(page, `${previewBase}?embed=1&screen=today&theme=black`, path.join(PREVIEW_DIR, 'black-today-1440.png'), { width: 1440, height: 900 });

  // ── Existing accent options (contact sheet) ───────────────────────────────
  const accents = [
    ['teal', 'OpenHybrid Teal'], ['blue', 'Performance Blue'], ['violet', 'Violet'], ['sunset', 'Sunset Orange'],
    ['crimson', 'Crimson'], ['forest', 'Forest Green'], ['rose', 'Rose'], ['amber', 'Amber'],
    ['ice', 'Ice Blue'], ['indigo', 'Indigo'], ['lime', 'Lime'], ['mono', 'Monochrome'],
  ];
  for (const [id] of accents) {
    const file = path.join(TEMP, `accent-${id}.png`);
    await capture(page, `${previewBase}?embed=1&screen=today&accent=${id}`, file, {
      width: 390, height: 620, clip: { x: 0, y: 0, width: 390, height: 620 }, record: false,
    });
  }
  // Copy the clipped accent captures into previews/accents/ so the contact sheet
  // and reviewers can load them through the static server.
  const accentDir = path.join(PREVIEW_DIR, 'accents');
  mkdirSync(accentDir, { recursive: true });
  const sheetItems = [];
  for (const [id, label] of accents) {
    const src = path.join(TEMP, `accent-${id}.png`);
    const dest = path.join(accentDir, `${id}.png`);
    writeFileSync(dest, readFileSync(src));
    manifest.captures.push({ file: path.relative(ROOT, dest), width: 390, height: 620, kind: 'accent variant' });
    sheetItems.push({ file: `docs/design/athlete-dashboard-0.42/previews/accents/${id}.png`, label });
  }
  await createContactSheet(browser, base, 'accents-390.png', sheetItems, 4);
  await capture(page, `${previewBase}?embed=1&screen=today&accent=custom&custom=%23ff5a5f`, path.join(PREVIEW_DIR, 'custom-accent-today-390.png'), {
    width: 390, height: 844,
  });

  // ── Side-by-side comparisons against the approved mockup ──────────────────
  await createComparison(browser, base, 'compare-today-390.png',
    'docs/design/athlete-dashboard-0.42/previews/reference/today-390.png',
    'docs/design/athlete-dashboard-0.42/previews/today-390.png',
    { width: 840, labels: ['Today · 390px', 'Today · 390px'] });
  await createComparison(browser, base, 'compare-today-1440.png',
    'docs/design/athlete-dashboard-0.42/previews/reference/today-1440.png',
    'docs/design/athlete-dashboard-0.42/previews/today-1440.png',
    { width: 1600, labels: ['Today · 1440px', 'Today · 1440px'] });
  await createComparison(browser, base, 'compare-week-1440.png',
    'docs/design/athlete-dashboard-0.42/previews/reference/week-1440.png',
    'docs/design/athlete-dashboard-0.42/previews/week-1440.png',
    { width: 1600, labels: ['Week · 1440px', 'Week · 1440px'] });
  await createComparison(browser, base, 'compare-progress-1440.png',
    'docs/design/athlete-dashboard-0.42/previews/reference/progress-1440.png',
    'docs/design/athlete-dashboard-0.42/previews/progress-1440.png',
    { width: 1600, labels: ['Progress · 1440px', 'Progress · 1440px'] });

  manifest.captures.sort((a, b) => a.file.localeCompare(b.file));
  writeFileSync(path.join(PREVIEW_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(path.join(PREVIEW_DIR, 'index.html'), buildGalleryHtml(manifest.captures));
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  rmSync(TEMP, { recursive: true, force: true });
  console.log(`Captured ${manifest.captures.length} preview/reference images into docs/design/athlete-dashboard-0.42/previews/`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
