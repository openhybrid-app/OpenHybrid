// @ts-check
// =============================================================================
// PHASE 3 — visual evidence capture (before/after gallery)
//
//   node scripts/phase3-adaptive-capture.mjs --root=<tree> --out=<dir> --label=after
//
// Captures real rendered screens against a deterministic synthetic athlete.
// `--label=before` on the public 0.37.1 tree captures the existing screens;
// missing Phase 3 sheets are skipped cleanly on the older tree.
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

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const found = process.argv.find((item) => item.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
};
const ROOT = path.resolve(arg('root', HERE));
const OUT = path.resolve(arg('out', path.join(HERE, 'docs/screenshots/phase3-adaptive')));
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
    const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\//, '');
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
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

const HOME_PROFILE = {
  id: 'eq_capture_home', name: 'Home garage', environmentKind: 'home',
  notes: 'Dumbbells to 30 kg, rack and bands.',
  resistanceIncrementKg: 1,
  exerciseSetups: { 'Barbell Bench Press': { machineName: 'Garage rack', setupNotes: 'Pins at chest height.', benchSetting: 'Flat', seatSetting: '', incrementKg: 2 } },
  preferredSubstitutions: { 'Barbell Bench Press': 'Dumbbell Bench Press' },
  equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: false, pullupBar: true, bands: true, kettlebells: false, ezBar: false, treadmill: false, machine: false, smith: false, suspension: false, abWheel: false, sled: false, sandbag: false, erg: false },
  bandWeights: { L: 5, M: 15, H: 25 },
  plateSetup: { kg: { bar: 20, plates: [20, 10, 5, 2.5, 1.25], counts: {} }, lb: { bar: 45, plates: [45, 25, 10], counts: {} } },
  dumbbells: { kg: [4, 8, 12, 16, 20], lb: [] }, machineStacks: {},
};

function seed(options = {}) {
  const state = buildSyntheticAthleteState({ theme: options.theme || 'dark' });
  if (Array.isArray(state.settings.equipmentProfiles)) {
    state.settings.equipmentProfiles.push(JSON.parse(JSON.stringify(HOME_PROFILE)));
  }
  if (options.oldHistory) {
    for (const key of ['1', '2', '3', '4']) {
      const week = state.weeks[key];
      if (!week) continue;
      for (const [day, date] of Object.entries(week.dates || {})) {
        const d = new Date(`${date}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() - 70);
        week.dates[day] = d.toISOString().slice(0, 10);
      }
    }
    state.currentWeek = '5';
    state.weekStartedAt = '2026-11-30';
  }
  return state;
}

async function screenshot(name, { width = 390, height = 844, theme = 'dark', fullPage = false, zoom = false, oldHistory = false, clockMs = SYNTHETIC_CLOCK_MS, prepare = null } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme, timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify(seed({ theme, oldHistory }))]);
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error?.message || String(error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 32px !important; } * { transition: none !important; animation: none !important; }' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  for (let i = 0; i < 4; i += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(80);
  }
  if (prepare) await prepare(page);
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(OUT, `${LABEL}-${name}.png`), fullPage });
  await context.close();
  if (errors.length) console.error(`  ! ${name}: page errors: ${errors.join('; ')}`);
  console.log(`captured ${name}`);
}

async function openScheduleFromTrain(page) {
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding .tl-more-ways');
  const button = page.locator('#trainLanding [data-action="open-schedule-sheet"]');
  if (!(await button.count())) return false;
  await button.click();
  await page.waitForSelector('#featureSheet-schedule.active');
  return true;
}

async function openCockpit(page) {
  await page.click('.nav-item[data-target="home"]');
  await page.waitForSelector('#view-home.active');
  await enterCockpit(page, { day: 'mon' });
}

async function openSheetFromCockpit(page, action, selector) {
  const control = page.locator(`#view-workout [data-action="${action}"]:visible`).first();
  if (!(await control.count())) return false;
  await control.click();
  await page.waitForSelector(selector, { timeout: 5000 }).catch(() => {});
  return (await page.locator(selector).count()) > 0;
}

try {
  // Existing primary screens in both themes / widths / desktop / 200% text.
  for (const theme of ['dark', 'light']) {
    await screenshot(`home-${theme}-390`, { theme });
  }
  await screenshot('home-dark-320', { width: 320, height: 760 });
  await screenshot('home-dark-412', { width: 412, height: 900 });
  await screenshot('home-dark-desktop', { width: 1280, height: 900 });
  await screenshot('home-dark-390-200pct', { zoom: true, height: 900 });
  await screenshot('train-dark-390', { prepare: async (page) => {
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    await page.locator('#trainLanding .tl-more-ways').scrollIntoViewIfNeeded();
  } });
  await screenshot('train-light-390', { theme: 'light', prepare: async (page) => {
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    await page.locator('#trainLanding .tl-more-ways').scrollIntoViewIfNeeded();
  } });
  await screenshot('cockpit-dark-390', { prepare: openCockpit });
  await screenshot('cockpit-dark-320-200pct', { width: 320, height: 760, zoom: true, prepare: openCockpit });

  if (LABEL === 'after') {
    await screenshot('schedule-dark-390', { prepare: async (page) => { await openScheduleFromTrain(page); } });
    await screenshot('schedule-light-390', { theme: 'light', prepare: async (page) => { await openScheduleFromTrain(page); } });
    await screenshot('schedule-dark-320-200pct', { width: 320, height: 760, zoom: true, prepare: async (page) => { await openScheduleFromTrain(page); } });
    await screenshot('schedule-missed-dark-390', {
      clockMs: Date.parse('2026-12-03T09:00:00+11:00'),
      prepare: async (page) => {
        if (!await openScheduleFromTrain(page)) return;
        const move = page.locator('#featureSheet-schedule [data-sheet-action="select-option"][data-option="move-date"]');
        if (await move.count() && await move.isEnabled()) await move.click();
        await page.waitForTimeout(120);
      },
    });
    await screenshot('environment-dark-390', { prepare: async (page) => {
      await openCockpit(page);
      await openSheetFromCockpit(page, 'open-environment-sheet', '#featureSheet-environment.active');
    } });
    await screenshot('environment-light-390', { theme: 'light', prepare: async (page) => {
      await openCockpit(page);
      await openSheetFromCockpit(page, 'open-environment-sheet', '#featureSheet-environment.active');
    } });
    await screenshot('fit-time-dark-390', { prepare: async (page) => {
      await openCockpit(page);
      if (!await openSheetFromCockpit(page, 'open-fit-time-sheet', '#featureSheet-fit-time.active')) return;
      await page.click('#featureSheet-fit-time [data-sheet-action="set-minutes"][data-minutes="20"]').catch(() => {});
      await page.waitForTimeout(120);
      await page.locator('#featureSheet-fit-time .feat-preview').scrollIntoViewIfNeeded().catch(() => {});
    } });
    await screenshot('fit-time-light-390', { theme: 'light', prepare: async (page) => {
      await openCockpit(page);
      if (!await openSheetFromCockpit(page, 'open-fit-time-sheet', '#featureSheet-fit-time.active')) return;
      await page.click('#featureSheet-fit-time [data-sheet-action="set-minutes"][data-minutes="20"]').catch(() => {});
      await page.waitForTimeout(120);
      await page.locator('#featureSheet-fit-time .feat-preview').scrollIntoViewIfNeeded().catch(() => {});
    } });
    await screenshot('quick-builder-dark-390', { prepare: async (page) => {
      await page.click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-more-ways');
      const open = page.locator('#trainLanding [data-action="open-quick-builder"]');
      if (!(await open.count())) return;
      await open.click();
      await page.waitForSelector('#featureSheet-quick-builder.active');
      await page.locator('#featureSheet-quick-builder .feat-builder-list').scrollIntoViewIfNeeded().catch(() => {});
    } });
    await screenshot('quick-builder-light-390', { theme: 'light', prepare: async (page) => {
      await page.click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-more-ways');
      const open = page.locator('#trainLanding [data-action="open-quick-builder"]');
      if (!(await open.count())) return;
      await open.click();
      await page.waitForSelector('#featureSheet-quick-builder.active');
      await page.locator('#featureSheet-quick-builder .feat-builder-list').scrollIntoViewIfNeeded().catch(() => {});
    } });
    await screenshot('return-break-dark-390', { oldHistory: true, prepare: async (page) => {
      await page.click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-more-ways');
      const open = page.locator('#trainLanding [data-action="open-return-sheet"]');
      if (!(await open.count())) return;
      await open.click();
      await page.waitForSelector('#featureSheet-return-break.active');
    } });
    await screenshot('swap-substitution-dark-390', { prepare: async (page) => {
      await openCockpit(page);
      const swap = page.locator('#cockpitExercisesContainer .btn-append-swap').first();
      if (!(await swap.count())) return;
      await swap.click();
      await page.waitForSelector('#swapExerciseModal.active');
      await page.waitForTimeout(150);
    } });
    await screenshot('finish-keep-changes-dark-390', { prepare: async (page) => {
      await openCockpit(page);
      const card = page.locator('#cockpitExercisesContainer .cockpit-exercise').first();
      await card.locator('.input-weight-node').first().fill('20');
      await card.locator('.input-set-value-node').first().fill('10');
      await card.locator('.gym-check').first().click();
      await page.waitForTimeout(200);
      const swap = page.locator('#cockpitExercisesContainer .btn-append-swap').first();
      if (await swap.count()) {
        await swap.click();
        await page.waitForSelector('#swapExerciseModal.active');
        const pick = page.locator('#swapList .el-swap-option').first();
        if (await pick.count()) await pick.click();
        await page.waitForTimeout(400);
      }
      const start = page.locator('#cockpitActiveHead [data-action="open-finish-modal"]');
      if (await start.count()) await start.click();
      await page.waitForSelector('#summaryModal.active');
      await page.waitForTimeout(250);
      const keep = page.locator('#finishKeepChanges:not([hidden])');
      if (await keep.count()) await keep.scrollIntoViewIfNeeded().catch(() => {});
    } });
  }
} finally {
  await browser.close();
  server.close();
}
