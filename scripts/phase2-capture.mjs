// @ts-check
// =============================================================================
// PHASE 2 — real rendered before/after screenshot capture (synthetic athlete)
//   node scripts/phase2-capture.mjs --root=/path --out=/path --label=before
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';
import { applyExperiencePreset } from '../js/experience-presets.js';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const found = process.argv.find((item) => item.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
};
const ROOT = path.resolve(arg('root', HERE));
const OUT = path.resolve(arg('out', path.join(HERE, 'docs/screenshots/phase2-personalisation')));
const LABEL = arg('label', 'after');
await mkdir(OUT, { recursive: true });
const runtime = await resolveChromium();
if (!runtime) process.exit(1);
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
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
const KEY = SYNTHETIC_STORAGE_KEY;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function pageFor({ theme = 'dark', width = 390, state = null, zoom = false }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height: 844 }, colorScheme: theme, timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce', deviceScaleFactor: 2,
  });
  const seed = state || buildSyntheticAthleteState({ theme });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 32px !important; } * { transition: none !important; animation: none !important; }' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 25000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const celebration = page.locator('.celebration-overlay').first();
    if (!(await celebration.count())) break;
    await celebration.click();
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(120);
  return { context, page };
}
async function backToSettingsHome(page) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) return;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]:visible').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(120);
  }
}
async function openModules(page) {
  await page.locator('#homeSettingsBtn').click();
  await page.waitForSelector('#settingsOverlay.active', { timeout: 10000 });
  await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="training"]').click();
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="once.modules"]', { timeout: 5000 });
  await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="once.modules"]').click();
  await page.waitForSelector('#settingsPageHost .s-page', { timeout: 5000 });
  await page.waitForTimeout(250);
}

const prefix = LABEL === 'before' ? 'before-' : '';
try {
  // Home before/after (Hybrid default and Strength preset where supported).
  for (const theme of ['dark', 'light']) {
    let { context, page } = await pageFor({ theme });
    await page.screenshot({ path: path.join(OUT, `${prefix}home-hybrid-${theme}-390.png`) });
    await context.close();

    const strength = buildSyntheticAthleteState({ theme });
    applyExperiencePreset(strength, 'strength');
    ({ context, page } = await pageFor({ theme, state: strength }));
    await page.screenshot({ path: path.join(OUT, `${prefix}home-strength-${theme}-390.png`) });
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.waitForSelector('#analytics-hub.active', { timeout: 15000 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${prefix}progress-strength-${theme}-390.png`) });
    await context.close();
  }

  // Settings Modules / Experience chooser. Strength shows the explicit
  // Health-preserving copy and the distinct Restore previous layout action.
  for (const [theme, width, zoom] of [['dark', 390, false], ['light', 390, false], ['dark', 320, true]]) {
    const state = buildSyntheticAthleteState({ theme });
    applyExperiencePreset(state, 'strength');
    const { context, page } = await pageFor({ theme, width, zoom, state });
    await openModules(page);
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(OUT, `${prefix}modules-${theme}-${width}${zoom ? '-200' : ''}.png`),
      fullPage: false,
    });
    await context.close();
  }

  // Active workout Standard / Focus / Compact + Set options weight choices.
  for (const theme of ['dark', 'light']) {
    for (const mode of ['standard', 'focus', 'compact']) {
      const state = buildSyntheticAthleteState({ theme });
      state.settings.workoutPresentation = mode;
      const { context, page } = await pageFor({ theme, state });
      await enterCockpit(page, { day: 'mon' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').first();
      await card.locator('.input-weight-node').fill('82.5');
      await card.locator('.input-reps-node').fill('5');
      await card.locator('.gym-check').click();
      await page.waitForTimeout(250);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(120);
      await page.screenshot({ path: path.join(OUT, `${prefix}workout-${mode}-${theme}-390.png`) });
      if (mode === 'standard') {
        await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').nth(1).locator('.set-num-lbl').click();
        await page.waitForSelector('#setSheet.active', { timeout: 5000 });
        await page.waitForTimeout(150);
        await page.screenshot({ path: path.join(OUT, `${prefix}set-options-${theme}-390.png`) });
      }
      await context.close();
    }
  }
  // Workout Focus at 320 / 200% Light for the strongest reflow evidence.
  {
    const state = buildSyntheticAthleteState({ theme: 'light' });
    state.settings.workoutPresentation = 'focus';
    const { context, page } = await pageFor({ theme: 'light', width: 320, state, zoom: true });
    await enterCockpit(page, { day: 'mon' });
    if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
    await page.screenshot({ path: path.join(OUT, `${prefix}workout-focus-light-320-200.png`) });
    await context.close();
  }
  console.log(`Captured ${LABEL} screenshots into ${OUT}`);
} finally {
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
