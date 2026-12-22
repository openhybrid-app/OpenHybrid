import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/wlc-05-inline-effort');
const runtime = await resolveChromium();
if (!runtime) throw new Error('Chromium unavailable');
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const LIFT = 'Barbell Bench Press';

function baseFixture(theme, settings = {}, mutate = null) {
  const state = buildSyntheticAthleteState({ theme });
  Object.assign(state.settings, settings);
  if (mutate) mutate(state);
  return state;
}
function withBenchRatings(theme, settings, mode) {
  return baseFixture(theme, settings, (state) => {
    state.weeks['5'].lifts.mon[LIFT] = [
      { w: '82.5', r: '5', c: true, rir: 4, rpe: 6 },
      { w: '82.5', r: '5', c: true, rir: 0, rpe: 10 },
      { w: '82.5', r: '5', c: true, rir: 1, rpe: 9 },
      { w: '82.5', r: '5', c: false, rir: 2, rpe: 8 },
    ];
  });
}
function bodyweightFixture(theme, mode = 'rir', unit = 'kg') {
  return baseFixture(theme, { effortTrackingMode: mode, weightUnit: unit }, (state) => {
    state.settings.ui = { ...(state.settings.ui || {}), workout: { ...(state.settings.ui?.workout || {}), setRowHintDismissed: true } };
    const program = state.customPrograms[0];
    const names = ['Reverse Crunch', 'Plank', 'Pull-Up', 'Push-Up', 'Band Assisted Dip'];
    program.days.mon.lifts = [...names, ...program.days.mon.lifts.filter((name) => !names.includes(name))];
    for (const name of names) {
      program.prescriptions.mon[name] = { sets: name === 'Pull-Up' ? 3 : 1, reps: name === 'Plank' ? '' : '10', restSec: 0 };
    }
    state.weeks['5'].lifts.mon = {
      'Reverse Crunch': [{ w: '', r: '12', c: true, loadMode: 'bodyweight', bw: true, rir: 1.5, rpe: 8.5 }],
      Plank: [{ w: '', r: '', c: true, mode: 'time', sec: 45, loadMode: 'bodyweight', bw: true, rir: 2, rpe: 8 }],
      'Pull-Up': [
        { w: '', r: '8', c: true, loadMode: 'bodyweight', bw: true, rir: 2, rpe: 8 },
        { w: '', r: '6', c: true, loadMode: 'assisted', band: 'M', assistKg: '20', rir: 1, rpe: 9 },
        { w: '10', r: '5', c: true, loadMode: 'weighted', rir: 0, rpe: 10 },
      ],
      'Push-Up': [{ w: '20', r: '10', c: true, loadMode: 'banded', band: 'M', rir: 3, rpe: 7 }],
      'Band Assisted Dip': [{ w: '', r: '8', c: true, loadMode: 'assisted', band: 'M', assistKg: '20', rir: 1.5, rpe: 8.5 }],
      ...state.weeks['5'].lifts.mon,
    };
    state.weeks['5'].liftOrder.mon = [...names, ...(state.weeks['5'].liftOrder.mon || [])];
  });
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
await mkdir(OUT, { recursive: true });

async function open({ width, height = 900, theme, zoom = false, settings = {}, mutate = null, stateFactory = null }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
  });
  const state = stateFactory ? stateFactory() : baseFixture(theme, settings, mutate);
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await enterCockpit(page, { day: 'mon' });
  const start = page.locator('#startWorkoutBtn');
  if (await start.isVisible()) await start.click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])');
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(180);
  return { context, page };
}
const openCard = async (page, name) => {
  const card = page.locator(`.cockpit-exercise[data-liftname="${name}"]`);
  if (!(await card.count())) return card;
  if (await card.evaluate((node) => node.classList.contains('collapsed'))) {
    await card.locator('.cockpit-header-clickzone').click();
    await page.waitForTimeout(170);
  }
  return card;
};

try {
  // Default RIR rows 390 Light (unrated; hint visible like first use).
  {
    const { context, page } = await open({ width: 390, height: 1000, theme: 'light' });
    const card = await openCard(page, LIFT);
    await card.locator('.set-rows').screenshot({ path: path.join(OUT, 'after-rows-390-light.png') });
    await context.close();
  }
  // Default RIR rows 320 dark 200%.
  {
    const { context, page } = await open({ width: 320, height: 1800, theme: 'dark', zoom: true });
    const card = await openCard(page, LIFT);
    await card.locator('.set-rows').screenshot({ path: path.join(OUT, 'after-rows-320-dark-200.png') });
    await context.close();
  }
  // Rated RIR rows 390 Light and 320 dark 200%.
  for (const cfg of [
    { width: 390, height: 1000, theme: 'light', zoom: false, file: 'after-rated-rows-390-light.png' },
    { width: 320, height: 2000, theme: 'dark', zoom: true, file: 'after-rated-rows-320-dark-200.png' },
  ]) {
    const { context, page } = await open({
      width: cfg.width, height: cfg.height, theme: cfg.theme, zoom: cfg.zoom,
      stateFactory: () => withBenchRatings(cfg.theme, { effortTrackingMode: 'rir' }, 'rir'),
    });
    const card = await openCard(page, LIFT);
    await card.locator('.set-rows').screenshot({ path: path.join(OUT, cfg.file) });
    await context.close();
  }
  // RPE rows 390 Light.
  {
    const { context, page } = await open({
      width: 390, height: 1000, theme: 'light',
      stateFactory: () => withBenchRatings('light', { effortTrackingMode: 'rpe' }, 'rpe'),
    });
    const card = await openCard(page, LIFT);
    await card.locator('.set-rows').screenshot({ path: path.join(OUT, 'after-rpe-rows-390-light.png') });
    await context.close();
  }
  // Off rows and Off stored-rating set sheet 390 Light.
  {
    const { context, page } = await open({
      width: 390, height: 1000, theme: 'light',
      stateFactory: () => withBenchRatings('light', { effortTrackingMode: 'off' }, 'off'),
    });
    const card = await openCard(page, LIFT);
    await card.locator('.set-rows').screenshot({ path: path.join(OUT, 'after-off-rows-390-light.png') });
    await card.locator('.set-num-lbl').first().click();
    await page.waitForSelector('#setSheet.active');
    await page.waitForTimeout(330);
    await page.locator('#setSheet').screenshot({ path: path.join(OUT, 'after-off-setsheet-390-light.png') });
    await context.close();
  }
  // Picker captures.
  for (const cfg of [
    { width: 390, height: 1000, theme: 'light', zoom: false, mode: 'rir', file: 'after-picker-rir-390-light.png' },
    { width: 320, height: 2400, theme: 'dark', zoom: true, mode: 'rir', file: 'after-picker-rir-320-dark-200.png' },
    { width: 390, height: 1000, theme: 'light', zoom: false, mode: 'rpe', file: 'after-picker-rpe-390-light.png' },
  ]) {
    const { context, page } = await open({
      width: cfg.width, height: cfg.height, theme: cfg.theme, zoom: cfg.zoom,
      stateFactory: () => withBenchRatings(cfg.theme, { effortTrackingMode: cfg.mode }, cfg.mode),
    });
    const card = await openCard(page, LIFT);
    await card.locator('.cockpit-set-row').first().locator('.set-effort-btn').click();
    await page.waitForSelector('#effortPicker.active');
    await page.waitForTimeout(330);
    await page.locator('#effortPicker').screenshot({ path: path.join(OUT, cfg.file) });
    await context.close();
  }
  // Combined set options 390 Light and 320 dark 200% (Barbell Bench Press).
  for (const cfg of [
    { width: 390, height: 1500, theme: 'light', zoom: false, file: 'after-setsheet-390-light.png' },
    { width: 320, height: 2600, theme: 'dark', zoom: true, file: 'after-setsheet-320-dark-200.png' },
  ]) {
    const { context, page } = await open({ width: cfg.width, height: cfg.height, theme: cfg.theme, zoom: cfg.zoom });
    const card = await openCard(page, LIFT);
    await card.locator('.set-num-lbl').first().click();
    await page.waitForSelector('#setSheet.active');
    await page.waitForTimeout(330);
    await page.locator('#setSheet').screenshot({ path: path.join(OUT, cfg.file) });
    await context.close();
  }
  // Combined bodyweight, timed, mixed, band-resisted and assisted rows.
  for (const cfg of [
    { lift: 'Reverse Crunch', file: 'after-bodyweight-effort-390-light.png' },
    { lift: 'Plank', file: 'after-timed-effort-390-light.png' },
    { lift: 'Pull-Up', file: 'after-mixed-effort-390-light.png' },
    { lift: 'Push-Up', file: 'after-band-effort-390-light.png' },
  ]) {
    const { context, page } = await open({
      width: 390, height: 1100, theme: 'light',
      stateFactory: () => bodyweightFixture('light', 'rir', 'kg'),
    });
    const card = await openCard(page, cfg.lift);
    await card.locator('.set-rows').screenshot({ path: path.join(OUT, cfg.file) });
    await context.close();
  }
  // Combined assisted row in lbs with RPE, and combined assisted set sheet 390 Light.
  {
    const { context, page } = await open({
      width: 390, height: 1100, theme: 'light',
      stateFactory: () => bodyweightFixture('light', 'rpe', 'lbs'),
    });
    const card = await openCard(page, 'Band Assisted Dip');
    await card.locator('.set-rows').screenshot({ path: path.join(OUT, 'after-assist-effort-lbs-390-light.png') });
    const pull = await openCard(page, 'Pull-Up');
    await pull.locator('.cockpit-set-row').nth(1).locator('.set-num-lbl').click();
    await page.waitForSelector('#setSheet.active');
    await page.waitForTimeout(330);
    await page.locator('#setSheet').screenshot({ path: path.join(OUT, 'after-combined-assist-sheet-390-light.png') });
    await context.close();
  }
  // Combined assisted set sheet at 320 dark 200%.
  {
    const { context, page } = await open({
      width: 320, height: 2600, theme: 'dark', zoom: true,
      stateFactory: () => bodyweightFixture('dark', 'rir', 'kg'),
    });
    const pull = await openCard(page, 'Pull-Up');
    await pull.locator('.cockpit-set-row').nth(1).locator('.set-num-lbl').click();
    await page.waitForSelector('#setSheet.active');
    await page.waitForTimeout(330);
    await page.locator('#setSheet').screenshot({ path: path.join(OUT, 'after-combined-assist-sheet-320-dark-200.png') });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log('WLC-05 captures written to', OUT);
