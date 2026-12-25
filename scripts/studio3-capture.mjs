// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase A evidence capture
//
//   node scripts/studio3-capture.mjs [--skip-baseline] [--skip-after] [--skip-sheets]
//
// 1. Captures the released 0.39.0 application (Studio 2.0 baseline) with the
//    deterministic synthetic athlete at 7 viewports × 2 themes × 5 screens.
// 2. Captures the three live Studio 3.0 prototypes from their embed URLs.
// 3. Builds before/after contact sheets (HTML + JPG) for visual review.
//
// No real athlete data, network resources or storage outside isolated browser
// profiles are used. Production files are never modified by this script.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs/design/studio-3.0');
const SHOTS = path.join(DOCS, 'screenshots');
const BASELINE_DIR = path.join(SHOTS, 'baseline');
const AFTER_DIR = path.join(SHOTS, 'after');
const SHEETS_DIR = path.join(DOCS, 'contact-sheets');

const VIEWPORTS = [
  { id: '360x800', width: 360, height: 800, kind: 'phone' },
  { id: '390x844', width: 390, height: 844, kind: 'phone' },
  { id: '412x915', width: 412, height: 915, kind: 'phone' },
  { id: '768x1024', width: 768, height: 1024, kind: 'tablet' },
  { id: '1024x768', width: 1024, height: 768, kind: 'tablet' },
  { id: '1440x900', width: 1440, height: 900, kind: 'desktop' },
  { id: '1920x1080', width: 1920, height: 1080, kind: 'desktop' },
];
const SCREENS = [
  { id: 'home', label: 'Home' },
  { id: 'train', label: 'Train' },
  { id: 'active', label: 'Active workout' },
  { id: 'progress', label: 'Progress' },
  { id: 'plans', label: 'Plans' },
];
const CONCEPTS = [
  { id: 'a', label: 'A · Athletic Minimal' },
  { id: 'b', label: 'B · Performance Dashboard' },
  { id: 'c', label: 'C · Premium Hybrid' },
];
const THEMES = ['dark', 'light'];
const GENERATED = '2026-12-24';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const args = new Set(process.argv.slice(2));
const skipBaseline = args.has('--skip-baseline');
const skipAfter = args.has('--skip-after');
const skipSheets = args.has('--skip-sheets');
const only = [...args].find((a) => a.startsWith('--only='))?.slice(7) || '';

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(body);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

const failures = [];
const baselineManifest = [];
const afterManifest = [];

function baselinePath(theme, screen, vp) {
  return path.join(BASELINE_DIR, theme, `${screen}-${vp}.png`);
}
function afterPath(concept, theme, screen, vp) {
  return path.join(AFTER_DIR, concept, theme, `${screen}-${vp}.png`);
}

// ── 1. Released 0.39.0 baseline ────────────────────────────────────────────
async function dismissCelebrations(page) {
  for (let index = 0; index < 5; index += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(70);
  }
}

async function bootBaseline(theme, viewport) {
  const context = await createBrowserContext(browser, {
    viewport: { width: viewport.width, height: viewport.height },
    colorScheme: theme, timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  const state = buildSyntheticAthleteState({ theme });
  await context.addInitScript(([key, value]) => {
    try { localStorage.setItem(key, value); } catch { /* noop */ }
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error?.message || String(error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  return { context, page, errors };
}

async function clickVisible(page, selector, timeout = 15000) {
  const target = page.locator(selector).filter({ visible: true }).first();
  await target.waitFor({ state: 'visible', timeout });
  await target.click();
}

async function openBaselineScreen(page, screen) {
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 }).catch(() => {});
  await dismissCelebrations(page);
  if (screen === 'home') return;
  if (screen === 'train') {
    await clickVisible(page, '.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-today', { timeout: 15000 });
    await page.waitForTimeout(280);
    return;
  }
  if (screen === 'active') {
    await enterCockpit(page, { day: 'mon' });
    await page.waitForTimeout(350);
    const start = page.locator('#startWorkoutBtn');
    if (await start.count()) await start.first().click();
    await page.waitForSelector('#view-workout.cockpit-session-active', { timeout: 10000 }).catch(() => {});
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(650);
    return;
  }
  if (screen === 'progress') {
    await clickVisible(page, '.nav-item[data-target="analytics"]');
    await page.waitForSelector('#view-analytics.active', { timeout: 15000 });
    await page.waitForTimeout(650);
    return;
  }
  if (screen === 'plans') {
    await clickVisible(page, '.nav-item[data-target="program"]');
    await page.waitForSelector('#view-program.active', { timeout: 15000 });
    await page.waitForTimeout(480);
  }
}

async function captureBaseline() {
  console.log('— Capturing 0.39.0 baseline —');
  for (const theme of THEMES) {
    for (const viewport of VIEWPORTS) {
      for (const screen of SCREENS) {
        if (only && !`${theme}-${viewport.id}-${screen.id}`.includes(only)) continue;
        const { context, page, errors } = await bootBaseline(theme, viewport);
        try {
          await openBaselineScreen(page, screen.id);
          const metrics = await page.evaluate(() => ({
            overflowPx: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
            title: document.title,
          }));
          const out = baselinePath(theme, screen.id, viewport.id);
          await mkdir(path.dirname(out), { recursive: true });
          await page.screenshot({ path: out });
          baselineManifest.push({
            file: `baseline/${theme}/${screen.id}-${viewport.id}.png`,
            screen: screen.id, theme, viewport: viewport.id,
            width: viewport.width, height: viewport.height,
            overflowPx: metrics.overflowPx, pageErrors: errors,
          });
          if (metrics.overflowPx > 1) failures.push(`baseline ${theme} ${viewport.id} ${screen.id}: horizontal overflow ${metrics.overflowPx}px`);
          if (errors.length) failures.push(`baseline ${theme} ${viewport.id} ${screen.id}: page errors ${errors.join('; ')}`);
          console.log(`  baseline ${theme} ${viewport.id} ${screen.id}`);
        } catch (error) {
          failures.push(`baseline ${theme} ${viewport.id} ${screen.id}: ${error instanceof Error ? error.message : String(error)}`);
          console.error(`  ! baseline ${theme} ${viewport.id} ${screen.id} failed`);
        } finally {
          await context.close();
        }
      }
    }
  }
  await writeFile(path.join(BASELINE_DIR, 'manifest.json'), JSON.stringify({
    generatedAt: GENERATED,
    label: 'Released 0.39.0 baseline (Studio 2.0 presentation)',
    fixture: 'scripts/lib/synthetic-athlete.mjs (fictional synthetic athlete)',
    scenes: baselineManifest,
    failures,
  }, null, 2) + '\n');
}

// ── 2. Studio 3.0 prototypes ───────────────────────────────────────────────
function afterNeeded(screen, viewport) {
  if (['home', 'active', 'progress'].includes(screen)) return true;
  return ['390x844', '1440x900'].includes(viewport);
}

async function captureAfter() {
  console.log('— Capturing Studio 3.0 concepts —');
  for (const concept of CONCEPTS) {
    for (const theme of THEMES) {
      for (const viewport of VIEWPORTS) {
        for (const screen of SCREENS) {
          if (!afterNeeded(screen.id, viewport.id)) continue;
          if (only && !`${concept.id}-${theme}-${viewport.id}-${screen.id}`.includes(only)) continue;
          const page = await browser.newPage({
            viewport: { width: viewport.width, height: viewport.height },
            colorScheme: theme, reducedMotion: 'reduce', deviceScaleFactor: 1,
          });
          const errors = [];
          page.on('pageerror', (error) => errors.push(error?.message || String(error)));
          try {
            const url = `${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept.id}&screen=${screen.id}&theme=${theme}&vp=${viewport.id}`;
            await page.goto(url, { waitUntil: 'load' });
            await page.waitForFunction(() => window.__studio3Ready === true, null, { timeout: 8000 });
            await page.waitForTimeout(35);
            const metrics = await page.evaluate(() => {
              const app = document.querySelector('.s3-app');
              const sc = app?.querySelector(':scope > .a-scroll, :scope > .b-scroll, :scope > .c-scroll');
              return {
                overflowX: sc ? Math.max(0, sc.scrollWidth - sc.clientWidth) : -1,
                docOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
              };
            });
            const out = afterPath(concept.id, theme, screen.id, viewport.id);
            await mkdir(path.dirname(out), { recursive: true });
            await page.screenshot({ path: out });
            afterManifest.push({
              file: `after/${concept.id}/${theme}/${screen.id}-${viewport.id}.png`,
              concept: concept.id, screen: screen.id, theme, viewport: viewport.id,
              width: viewport.width, height: viewport.height,
              overflowX: metrics.overflowX, docOverflow: metrics.docOverflow, pageErrors: errors,
            });
            if (metrics.overflowX > 1 || metrics.docOverflow > 1) failures.push(`after ${concept.id} ${theme} ${viewport.id} ${screen.id}: overflowX ${metrics.overflowX}, docOverflow ${metrics.docOverflow}`);
            if (errors.length) failures.push(`after ${concept.id} ${theme} ${viewport.id} ${screen.id}: page errors ${errors.join('; ')}`);
            console.log(`  after ${concept.id} ${theme} ${viewport.id} ${screen.id}`);
          } catch (error) {
            failures.push(`after ${concept.id} ${theme} ${viewport.id} ${screen.id}: ${error instanceof Error ? error.message : String(error)}`);
            console.error(`  ! after ${concept.id} ${theme} ${viewport.id} ${screen.id} failed`);
          } finally {
            await page.close();
          }
        }
      }
    }
  }
  await writeFile(path.join(AFTER_DIR, 'manifest.json'), JSON.stringify({
    generatedAt: GENERATED,
    label: 'Studio 3.0 Phase A prototypes (local synthetic preview)',
    fixture: 'prototype/studio3/js/data.js (fictional synthetic athlete)',
    scenes: afterManifest,
  }, null, 2) + '\n');
}

// ── 3. Contact sheets ──────────────────────────────────────────────────────
function sheetHtml({ title, subtitle, rows, columns, theme, widths, kind }) {
  const sheetWidth = kind === 'phone' ? 960 : kind === 'tablet' ? 1240 : 1600;
  const cards = rows.map((row) => {
    const cells = columns.map((col) => {
      const src = col.id === 'baseline'
        ? `../screenshots/baseline/${theme}/${row.id}-${widths}.png`
        : `../screenshots/after/${col.id}/${theme}/${row.id}-${widths}.png`;
      return `<figure class="card"><figcaption><span class="dot dot--${col.id}"></span>${col.label}</figcaption><img src="${src}" alt="${row.label} — ${col.label} — ${theme} — ${widths}"></figure>`;
    }).join('');
    return `<section class="row"><div class="rowlabel"><span>${row.label}</span><small>${row.sub || ''}</small></div><div class="cells">${cells}</div></section>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #0b0e0d; color: #eef1e9; font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
    .sheet { width: ${sheetWidth}px; padding: 30px 30px 36px; }
    header { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; padding-bottom: 16px; border-bottom: 1px solid rgba(238, 241, 233, .16); }
    .kicker { margin: 0 0 5px; font-size: 11px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #a9e3bd; }
    h1 { margin: 0; font-size: 25px; line-height: 1.1; letter-spacing: -.025em; font-weight: 740; }
    .sub { margin: 5px 0 0; font-size: 12px; color: #98a29c; }
    .meta { text-align: right; font-size: 11px; line-height: 1.6; color: #98a29c; white-space: nowrap; }
    .meta strong { display: block; color: #eef1e9; font-size: 12px; }
    .row { margin-top: 22px; }
    .rowlabel { display: flex; align-items: baseline; gap: 10px; margin-bottom: 9px; }
    .rowlabel span { font-size: 14px; font-weight: 700; letter-spacing: .01em; }
    .rowlabel small { font-size: 11px; color: #87928b; }
    .cells { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; align-items: start; }
    .card { margin: 0; padding: 9px; border: 1px solid rgba(238, 241, 233, .13); border-radius: 11px; background: #111614; }
    figcaption { display: flex; align-items: center; gap: 6px; margin-bottom: 7px; font-size: 10.5px; font-weight: 650; letter-spacing: .03em; color: #c9d1cc; }
    .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #8d9992; flex: none; }
    .dot--a { background: #ff6a47; }
    .dot--b { background: #4da3ff; }
    .dot--c { background: #d8b56b; }
    img { display: block; width: 100%; height: auto; border-radius: 7px; border: 1px solid rgba(238, 241, 233, .10); background: #0c0f0e; }
  </style></head><body><div class="sheet">
    <header>
      <div><p class="kicker">OpenHybrid · Studio 3.0 Phase A</p><h1>${title}</h1><p class="sub">${subtitle}</p></div>
      <div class="meta"><strong>Synthetic athlete · local assets</strong>${columns.map((c) => c.label).join(' &nbsp;·&nbsp; ')}<br>Captured ${GENERATED}</div>
    </header>
    ${cards}
  </div></body></html>`;
}

const SHEET_COLUMNS = [{ id: 'baseline', label: '0.39.0 Baseline' }, ...CONCEPTS];
const KEY_ROWS = [
  { id: 'home', label: 'Home', sub: 'Today, readiness, week, coaching, recent' },
  { id: 'active', label: 'Active workout', sub: 'Load, reps, RIR, rest, coach cues' },
  { id: 'progress', label: 'Progress', sub: 'Trends, PRs, strength & endurance' },
];
const ALL_ROWS = [
  { id: 'home', label: 'Home', sub: 'Athlete dashboard' },
  { id: 'train', label: 'Train', sub: 'Quick start, routines, previews' },
  { id: 'active', label: 'Active workout', sub: 'Strength logger' },
  { id: 'progress', label: 'Progress', sub: 'Charts, PRs, balance, endurance' },
  { id: 'plans', label: 'Plans', sub: 'Programme, calendar, scheduling' },
];

async function renderSheet(name, html) {
  const htmlPath = path.join(SHEETS_DIR, `${name}.html`);
  const imgPath = path.join(SHEETS_DIR, `${name}.jpg`);
  await writeFile(htmlPath, html);
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  try {
    await page.goto(`${BASE}/docs/design/studio-3.0/contact-sheets/${name}.html`, { waitUntil: 'load' });
    await page.evaluate(() => Promise.all([...document.images].map((img) => (img.complete ? Promise.resolve() : new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; })))));
    await page.waitForTimeout(40);
    await page.screenshot({ path: imgPath, fullPage: true, type: 'jpeg', quality: 88 });
    console.log(`  sheet ${name}.jpg`);
  } finally {
    await page.close();
  }
}

async function buildSheets() {
  console.log('— Building contact sheets —');
  await mkdir(SHEETS_DIR, { recursive: true });
  for (const theme of THEMES) {
    for (const viewport of VIEWPORTS) {
      const title = `Before / after visual comparison — ${theme === 'dark' ? 'Dark' : 'Light'} · ${viewport.id.replace('x', ' × ')}`;
      const subtitle = `${viewport.kind === 'phone' ? 'Mobile' : viewport.kind === 'tablet' ? 'Tablet' : 'Desktop'} adaptation · same synthetic dataset · ${KEY_ROWS.length} core screens`;
      const html = sheetHtml({ title, subtitle, rows: KEY_ROWS, columns: SHEET_COLUMNS, theme, widths: viewport.id, kind: viewport.kind });
      await renderSheet(`contact-${theme}-${viewport.id}`, html);
    }
  }
  for (const theme of THEMES) {
    for (const [widths, kind] of [['390x844', 'phone'], ['1440x900', 'desktop']]) {
      const title = `All five screens — ${theme === 'dark' ? 'Dark' : 'Light'} · ${widths.replace('x', ' × ')}`;
      const subtitle = 'Home, Train, Active workout, Progress and Plans across the baseline and three directions';
      const html = sheetHtml({ title, subtitle, rows: ALL_ROWS, columns: SHEET_COLUMNS, theme, widths, kind });
      await renderSheet(`all-screens-${theme}-${widths}`, html);
    }
  }
  const sheetFiles = (await readdir(SHEETS_DIR)).filter((file) => file.endsWith('.jpg')).sort();
  await writeFile(path.join(SHEETS_DIR, 'manifest.json'), JSON.stringify({
    generatedAt: GENERATED,
    order: SHEET_COLUMNS.map((c) => c.label),
    sheets: sheetFiles.map((file) => ({ file, width: 'responsive', format: 'jpeg', fullPage: true })),
  }, null, 2) + '\n');
}


async function captureWorkbench() {
  console.log('— Capturing preview workbench —');
  const outDir = path.join(SHOTS, 'workbench');
  await mkdir(outDir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  try {
    await page.goto(`${BASE}/prototype/studio3/index.html#concept=a&screen=home&theme=dark&vp=390x844`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__studio3Ready === true);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(outDir, 'workbench-a-home-dark-1440x900.png') });
    await page.locator('[data-concept-opt="baseline"]').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, 'workbench-baseline-home-dark-1440x900.png') });
    await page.locator('[data-concept-opt="b"]').click();
    await page.locator('[data-screen-opt="progress"]').click();
    await page.locator('[data-theme-opt="light"]').click();
    await page.locator('[data-size-opt="1440x900"]').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(outDir, 'workbench-b-progress-light-1440x900.png') });
    console.log('  workbench preview captures');
  } finally {
    await page.close();
  }
}

try {
  await mkdir(BASELINE_DIR, { recursive: true });
  await mkdir(AFTER_DIR, { recursive: true });
  await mkdir(SHEETS_DIR, { recursive: true });
  if (!skipBaseline) await captureBaseline();
  if (!skipAfter) await captureAfter();
  if (!skipSheets) { await buildSheets(); await captureWorkbench(); }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Failures: ${failures.length}`);
for (const failure of failures) console.error(`FAIL ${failure}`);
if (failures.length) process.exitCode = 1;
