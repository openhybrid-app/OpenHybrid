// =============================================================================
// PL9 — PLAN EDITOR SCREENSHOTS
//
// Captures the plan identity region from the real editor with the synthetic
// athlete fixture (Synthetic Hybrid Build, 8 weeks, 4 strength days, 1 run day,
// 12 exercises), in both themes, at 320/390/412 and with 200% text. Evidence
// utility only; assertions live in program-editor-browser-check.mjs.
//
// Usage:
//   node scripts/pl9-plan-editor-screenshots.mjs --out=/path/to/dir
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState,
  SYNTHETIC_CLOCK_MS,
  SYNTHETIC_PROGRAM_ID,
  SYNTHETIC_STORAGE_KEY,
  SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const rootArg = process.argv.find((arg) => arg.startsWith('--root='));
const ROOT = rootArg
  ? path.resolve(rootArg.slice('--root='.length))
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const DEFAULT_OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs/screenshots/pl9-plan-editor');
const OUT = outArg ? outArg.slice('--out='.length) : DEFAULT_OUT;
const prefixArg = process.argv.find((arg) => arg.startsWith('--prefix='));
const PREFIX = prefixArg ? prefixArg.slice('--prefix='.length) : 'after';
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) {
  console.error('pl9 screenshots: no Chromium available');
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

async function capture({ name, width, height = 844, theme, zoom = false, longName = false }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height },
    deviceScaleFactor: 2,
    timezoneId: SYNTHETIC_TIMEZONE,
    colorScheme: theme,
  });
  const state = buildSyntheticAthleteState({ theme });
  await context.addInitScript(([key, value]) => {
    localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.click('.nav-item[data-target="program"]');
    await page.evaluate(async (id) => {
      const builder = await import('./js/program_builder.js');
      builder.openBuilder(id);
    }, SYNTHETIC_PROGRAM_ID);
    await page.waitForSelector('#programEditorTitle', { timeout: 5000 });
    if (longName) {
      await page.fill('#programEditorTitle', 'Progressive Hybrid Strength and Endurance Build for Spring');
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(150);

    const metrics = await page.evaluate(() => {
      const rect = (selector) => {
        const element = document.querySelector(selector);
        const r = element?.getBoundingClientRect();
        return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) } : null;
      };
      const name = /** @type {HTMLTextAreaElement} */ (document.getElementById('programEditorTitle'));
      return {
        theme: document.documentElement.dataset.theme,
        width: innerWidth,
        text: getComputedStyle(document.documentElement).fontSize,
        heading: rect('#programEditorTitleHeading'),
        name: rect('#programEditorTitle'),
        focus: rect('#programEditorFocus'),
        length: rect('#programEditorWeeks'),
        stacked: (document.getElementById('programEditorWeeks')?.getBoundingClientRect().top || 0)
          > (document.getElementById('programEditorFocus')?.getBoundingClientRect().top || 0) + 20,
        nameHeight: Math.round(name?.getBoundingClientRect().height || 0),
        nameValue: name?.value || '',
        summary: document.querySelector('.program-editor__summary')?.textContent.replace(/\s+/g, ' ').trim() || '',
        note: document.querySelector('.program-editor__active-note')?.textContent.replace(/\s+/g, ' ').trim() || '',
        anchors: [...document.querySelectorAll('.program-editor__section-link')]
          .map((element) => Math.round(element.getBoundingClientRect().height)),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        status: document.getElementById('builderSaveStatus')?.textContent.trim() || '',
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
      await capture({ name: `${PREFIX}-plan-editor-${theme}-${width}`, width, theme });
    }
  }
  for (const width of [320, 390]) {
    for (const theme of ['light', 'dark']) {
      await capture({ name: `${PREFIX}-plan-editor-${theme}-${width}-200`, width, theme, zoom: true });
    }
  }
  await capture({ name: `${PREFIX}-plan-editor-long-name-light-390`, width: 390, theme: 'light', longName: true });
  await capture({ name: `${PREFIX}-plan-editor-long-name-dark-320`, width: 320, theme: 'dark', longName: true });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Screenshots written to ${OUT}`);
