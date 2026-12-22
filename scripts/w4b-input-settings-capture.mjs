// =============================================================================
// W4b INPUT/SETTINGS CAPTURE — documentation aid, not a product check.
//
//   node scripts/w4b-input-settings-capture.mjs --out=docs/screenshots/w4b-input-settings/before
//   node scripts/w4b-input-settings-capture.mjs --out=docs/screenshots/w4b-input-settings/after
//
// `--root=<dir>` serves another checkout for a before/after pair. Synthetic
// athlete/config only.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { settingsCategoryForPage } from '../js/settings/categories.js';
import { enterCockpit } from './cockpit-entry.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootArg = process.argv.find((arg) => arg.startsWith('--root='));
const ROOT = rootArg ? path.resolve(rootArg.slice('--root='.length)) : SCRIPT_ROOT;
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = path.resolve(process.cwd(), outArg ? outArg.slice('--out='.length) : 'docs/screenshots/w4b-input-settings/capture');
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
if (!runtime) { console.error('w4b capture: no Chromium available'); process.exit(1); }
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function pageFor(theme) {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
  const state = buildSyntheticAthleteState({ theme });
  state.settings.distanceUnit = 'mi';
  state.thresholdPaceSeconds = 270;
  state.settings.restPeriods = { warmup: 45, compound: 180, accessory: 120, isolation: 90 };
  await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(500);
  return { context, page, errors };
}

async function openSettings(page, id) {
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) break;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]').first();
    if (await back.count()) { await back.click(); await page.waitForTimeout(200); }
  }
  const category = settingsCategoryForPage(id);
  await page.click(`#settingsPageHost [data-action="open-settings-category"][data-context="${category.id}"]`);
  await page.waitForSelector(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`);
  await page.click(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`);
  await page.waitForSelector('#settingsPageHost .s-page');
  await page.waitForTimeout(350);
}

const evidence = [];
try {
  // Exercise picker at 320/200% in both themes.
  for (const theme of ['light', 'dark']) {
    const { context, page, errors } = await pageFor(theme);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.setViewportSize({ width: 320, height: 900 });
    await enterCockpit(page, { day: 'mon' });
    await page.getByRole('button', { name: /Add Unplanned Exercise/i }).click();
    await page.waitForSelector('#addExerciseModal.active');
    await page.waitForTimeout(500);
    const metrics = await page.evaluate(() => {
      const sheet = document.querySelector('#addExerciseModal .el-sheet');
      const row = document.querySelector('.el-filter-row');
      const browse = document.querySelector('.el-browse-all');
      const custom = document.querySelector('.el-custom-row');
      const name = document.querySelector('#elList .el-chip-copy strong');
      return {
        columns: row ? getComputedStyle(row).gridTemplateColumns.split(/\s+/).filter(Boolean).length : 0,
        name: name?.textContent?.trim() || '',
        nameWhiteSpace: name ? getComputedStyle(name).whiteSpace : '',
        browse: browse?.querySelector('.el-browse-all__title')?.textContent?.trim() || '',
        sheetBottom: Math.round(sheet?.getBoundingClientRect().bottom || 0),
        browseBottom: Math.round(browse?.getBoundingClientRect().bottom || 0),
        customBottom: Math.round(custom?.getBoundingClientRect().bottom || 0),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    await page.screenshot({ path: path.join(OUT, `exercise-picker-320-200-${theme}.png`) });
    evidence.push({ scenario: 'exercise-picker', theme, ...metrics, errors });
    await context.close();
  }

  // Threshold pace in miles and rest presets, both themes.
  for (const theme of ['light', 'dark']) {
    {
      const { context, page, errors } = await pageFor(theme);
      await openSettings(page, 'once.units');
      const metrics = await page.evaluate(() => ({
        value: document.getElementById('settingsThresholdPace')?.value || '',
        unit: document.getElementById('settingsThresholdPaceUnit')?.textContent?.trim() || '',
        aria: document.getElementById('settingsThresholdPace')?.getAttribute('aria-label') || '',
      }));
      await page.screenshot({ path: path.join(OUT, `threshold-pace-mi-${theme}.png`) });
      evidence.push({ scenario: 'threshold-pace', theme, ...metrics, errors });
      await context.close();
    }
    {
      const { context, page, errors } = await pageFor(theme);
      await openSettings(page, 'training.timers');
      const metrics = await page.evaluate(() => [...document.querySelectorAll('[data-action="rest-preset"]')].map((button) => ({
        preset: button.getAttribute('data-preset'),
        selected: button.classList.contains('is-selected'),
        pressed: button.getAttribute('aria-pressed'),
      })));
      await page.screenshot({ path: path.join(OUT, `rest-presets-${theme}.png`) });
      evidence.push({ scenario: 'rest-presets', theme, presets: metrics, errors });
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
const fs = await import('node:fs/promises');
await fs.writeFile(path.join(OUT, 'geometry.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`W4b capture written to ${OUT}`);
