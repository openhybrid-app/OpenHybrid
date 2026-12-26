// =============================================================================
// 0.41.1 — before/after rendered visual acceptance gallery
//
// Captures real Chromium screenshots with synthetic data only. Supports
// --root=<tree> so the same view matrix can capture the current candidate and
// a temporary public/main baseline worktree. Map views use real geographical
// OpenStreetMap tiles (consent granted explicitly in the captured context);
// all other views are local-only.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinClock, resolveChromium } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY,
} from './lib/synthetic-athlete.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import { requiredFitFixtures } from './lib/fit-fixture.mjs';
import { importFitBytes } from '../js/fit/fit-engine.js';
import { applyStandaloneRecording } from '../js/activities/recordings.js';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback = '') => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3) || fallback;
const ROOT = path.resolve(arg('root', SCRIPT_ROOT));
const OUT = path.resolve(arg('out', path.join(SCRIPT_ROOT, 'docs/release-0.41.1/gallery')));
const SIDE = arg('prefix', 'after');
const ONLY_VIEW = arg('view', '');
const VIEWPORT_FILTER = arg('config', '');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

await mkdir(path.join(OUT, SIDE), { recursive: true });
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico' && !existsSync(path.join(ROOT, 'favicon.ico'))) { res.writeHead(204); res.end(); return; }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

const MANIFEST = [];
const issues = [];
const consoleErrors = [];

function goldenState(kind = 'structured', theme = 'dark') {
  const state = buildSyntheticAthleteState({ theme });
  const names = ['Barbell Bench Press', 'Dumbbell Bench Press', 'Dumbbell One Arm Lunge', 'Barbell Back Squat'];
  const program = state.customPrograms.find((entry) => entry.id === state.activeProgramId);
  if (program) {
    program.days.mon.lifts = names;
    program.prescriptions.mon = Object.fromEntries(names.map((name) => [name, { sets: 1, reps: 5 }]));
  }
  const bench1 = stampCompletedSet({ w: '100', r: '5', c: true }, 'Barbell Bench Press', state);
  const bench2 = stampCompletedSet({ w: '100', r: '4', c: true }, 'Barbell Bench Press', state);
  const warm = stampCompletedSet({ w: '60', r: '8', c: true, type: 'W' }, 'Barbell Bench Press', state);
  const db = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell Bench Press', state);
  const squat = stampCompletedSet({ w: '112.5', r: '5', c: true }, 'Barbell Back Squat', state);
  const conv = catalogueLoadModel('og_3339');
  const lungeDrop = stampCompletedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
    loadModel: conv, loadConvention: conv, c: true,
    segments: [
      { kind: 'drop', w: '20', r: '10', c: true },
      { kind: 'drop', w: '15', r: '8', c: true },
    ],
  }, 'Dumbbell One Arm Lunge', state);
  state.weeks['5'].lifts.mon = {
    'Barbell Bench Press': [warm, bench1, bench2],
    'Dumbbell Bench Press': [db],
    'Dumbbell One Arm Lunge': [lungeDrop],
    'Barbell Back Squat': [squat],
  };
  state.weeks['5'].liftOrder.mon = names;
  state.weeks['5'].liftMeta.mon = {};
  state.weeks['5'].dates.mon = SYNTHETIC_TODAY;
  delete state.weeks['5'].sessionStatus.mon;
  delete state.weeks['5'].sessionSummary.mon;
  delete state.weeks['5'].gymStats.mon;
  delete state.weeks['5'].notes.mon;
  delete state.weeks['5'].gymRpe.mon;
  return state;
}

const fit = requiredFitFixtures();
const importedRunning = await importFitBytes(fit.running.buffer, { fileName: fit.running.name });
const importedCycling = await importFitBytes(fit.cycling.buffer, { fileName: fit.cycling.name });
if (!importedRunning.ok || !importedCycling.ok) throw new Error('visual gallery FIT fixture import failed');

function harbourCoordinates(count) {
  const points = [
    [-33.8568, 151.2153], [-33.8577, 151.2168], [-33.8598, 151.2190], [-33.8625, 151.2170],
    [-33.8645, 151.2130], [-33.8632, 151.2085], [-33.8603, 151.2058], [-33.8570, 151.2070],
    [-33.8542, 151.2108], [-33.8552, 151.2142], [-33.8568, 151.2153],
  ];
  const result = [];
  for (let index = 0; index < count; index += 1) {
    const t = (index / Math.max(1, count - 1)) * (points.length - 1);
    const segment = Math.min(points.length - 2, Math.floor(t));
    const local = t - segment;
    const a = points[segment]; const b = points[segment + 1];
    result.push([a[0] + (b[0] - a[0]) * local, a[1] + (b[1] - a[1]) * local]);
  }
  return result;
}

function mapState(theme, mapPrefs = null) {
  const state = {
    schemaVersion: 24, currentWeek: '1', activeProgramId: null, activeActivationId: null,
    customPrograms: [], customExercises: [], activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    settings: {
      sex: 'male', name: 'Synthetic Athlete', onboardingComplete: true, theme,
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', equipmentProfiles: [],
      ...(mapPrefs ? { map: mapPrefs } : {}),
    },
    weeks: {}, bodyWeightLog: [], wellnessLog: [],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    routines: [], libraryFolders: [],
  };
  const recording = { ...importedRunning.recording, id: 'fit_harbourloop1', title: 'Harbour loop', originalTitle: 'Harbour loop' };
  const coordinates = harbourCoordinates(importedRunning.stream.samples.length);
  const samples = importedRunning.stream.samples.map((sample, index) => ({
    ...sample,
    lat: coordinates[index][0], lng: coordinates[index][1],
  }));
  const stream = { ...importedRunning.stream, samples };
  applyStandaloneRecording(state, recording, { stream });
  return { state, stream, recording };
}

function cadenceState(theme) {
  const state = {
    schemaVersion: 24, currentWeek: '1', activeProgramId: null, activeActivationId: null,
    customPrograms: [], customExercises: [], activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    settings: {
      sex: 'male', name: 'Synthetic Athlete', onboardingComplete: true, theme,
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', equipmentProfiles: [],
    },
    weeks: {}, bodyWeightLog: [], wellnessLog: [],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    routines: [], libraryFolders: [],
  };
  const recording = { ...importedRunning.recording, id: 'fit_cadence0411', title: 'Cadence intervals', originalTitle: 'Cadence intervals' };
  const pattern = [168, 170, 0, 172, 174, 0, 169, 168, 171, 0, 173, 175];
  const samples = importedRunning.stream.samples.slice(0, 72).map((sample, index) => {
    if (index >= 30 && index < 42) return { ...sample, cadence: null };
    const value = pattern[index % pattern.length];
    return { ...sample, cadence: value, sourceCadence: value };
  });
  const stream = { ...importedRunning.stream, samples };
  applyStandaloneRecording(state, recording, { stream });
  return { state, stream, recording };
}

const MAP_STATE = mapState('dark');
const MAP_STATE_LIGHT = mapState('light');
const CADENCE = cadenceState('dark');
const CADENCE_LIGHT = cadenceState('light');

async function openContext({ state, stream = null, recordingId = null, width, height, theme = 'dark', allowTiles = false }) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1,
    timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
  });
  // Allow only task-local app resources plus OpenStreetMap tiles in explicitly
  // consenting map contexts; every other external host is blocked.
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const local = url.protocol === 'http:' || url.protocol === 'https:'
      ? (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
      : true;
    if (local || (allowTiles && url.protocol === 'https:' && url.hostname.toLowerCase() === 'tile.openstreetmap.org')) {
      await route.continue(); return;
    }
    await route.abort('blockedbyclient');
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|Failed to load resource|Blocked call to navigator\.vibrate/.test(message.text())) errors.push(message.text());
  });
  await page.goto(`${BASE}/?gallery=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#homeSettingsBtn') || document.querySelector('.view-container.active'), null, { timeout: 30000 });
  if (stream && recordingId) {
    const saved = await page.evaluate(async ({ id, samples, sets, laps }) => {
      const db = await import('./js/db.js');
      return db.saveActivityStream({ id, recordingId: id, samples, sets, laps });
    }, { id: recordingId, samples: stream.samples, sets: stream.sets || [], laps: stream.laps || [] });
    if (!saved) throw new Error('could not seed synthetic stream');
  }
  return { context, page, errors };
}

async function clickIfVisible(page, selector, options = {}) {
  const locator = typeof selector === 'string' ? page.locator(selector).first() : selector;
  if (!(await locator.count())) return false;
  if (!(await locator.isVisible().catch(() => false))) return false;
  await locator.click({ timeout: options.timeout || 3000 }).catch(() => {});
  return true;
}

async function openActivities(page, titlePattern = null, { openRow = true } = {}) {
  const visible = page.locator('#view-home [data-action="open-activities"]:visible').first();
  if (await visible.count()) await visible.click();
  else await page.evaluate(() => {
    const button = document.createElement('button');
    button.setAttribute('data-action', 'open-activities');
    button.style.display = 'none';
    document.body.appendChild(button);
    button.click();
    button.remove();
  });
  await page.waitForSelector('.activity-history-row', { timeout: 12000 });
  await page.waitForTimeout(300);
  if (!openRow) return;
  const rows = titlePattern ? page.locator('.activity-history-row', { hasText: titlePattern }) : page.locator('.activity-history-row');
  await rows.first().click();
  await page.waitForSelector('#activitiesScreen .activity-detail-shell, .actd-shell', { timeout: 12000 });
  await page.waitForTimeout(400);
}

async function captureLiveMap(page) {
  const hasInteractive = await clickIfVisible(page, '[data-action="map-mode"][data-map-mode="interactive"]');
  if (!hasInteractive) return { baseline: true, tileCount: 0 };
  await page.waitForSelector('.cmodal-overlay');
  await page.locator('.cmodal-overlay [data-cm="ok"]').click();
  await page.waitForFunction(() => document.querySelector('[data-route-section]')?.dataset.mapReady === 'true', null, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('[data-route-leaflet] img.leaflet-tile-loaded')];
    return imgs.some((img) => img.complete && img.naturalWidth > 0);
  }, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1800);
  const tileCount = await page.locator('[data-route-leaflet] img.leaflet-tile-loaded').count();
  return { baseline: false, tileCount };
}

const CONFIGS = {
  '390-dark': { width: 390, height: 844, theme: 'dark', kind: 'mobile', label: 'Mobile 390 · Studio dark' },
  '390-light': { width: 390, height: 844, theme: 'light', kind: 'mobile', label: 'Mobile 390 · Light' },
  '320-dark': { width: 320, height: 720, theme: 'dark', kind: 'narrow', label: 'Narrow 320 · Studio dark' },
  '820-dark': { width: 820, height: 1180, theme: 'dark', kind: 'tablet', label: 'Tablet 820 · Studio dark' },
  '1280-dark': { width: 1280, height: 900, theme: 'dark', kind: 'desktop', label: 'Desktop 1280 · Studio dark' },
  '1280-light': { width: 1280, height: 900, theme: 'light', kind: 'desktop', label: 'Desktop 1280 · Light' },
};

const VIEWS = [
  { id: '01-empty-workout', label: 'Empty strength workout', description: 'Purpose-built empty strength day with direct Add exercise and Start empty workout actions.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark', '1280-light'] },
  { id: '02-multi-select-picker', label: 'Multi-select exercise picker', description: 'Staging tray with count, ordered selection, reorder/remove/clear and one-save add.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark'] },
  { id: '03-active-card-grid', label: 'Active exercise card and set grid', description: 'Single focused exercise, load decision, set grid and previous-performance cells.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark', '1280-light'] },
  { id: '04-completed-cards', label: 'Completed exercise cards', description: 'Completed structured workout in the active cockpit with volume and progress summaries.', configs: ['390-dark', '390-light', '820-dark', '1280-dark'] },
  { id: '05-exercise-navigator', label: 'Exercise navigator', description: 'Named exercise rail navigation with active/done progress states.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark'] },
  { id: '06-warmup-working-numbering', label: 'Warm-up and working-set numbering', description: 'Independent W1/W2, S1/S2 numbering with plain D drop row.', configs: ['390-dark', '390-light', '320-dark'] },
  { id: '07-rest-timer', label: 'Rest timer', description: 'Rest dock with countdown, next-set context, accessible progress and controls.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark'] },
  { id: '08-volume-explanation-sheet', label: 'Volume explanation sheet', description: 'Interactive per-exercise working-volume breakdown with structured/partial/warm-up transparency.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark'] },
  { id: '09-finish-review', label: 'Finish review', description: 'Pre-finish review with working-volume explanation expanded.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark', '1280-light'] },
  { id: '10-historical-editor', label: 'Historical workout editor', description: 'Saved-workout correction editor with recorded convention labels and preview.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark', '1280-light'] },
  { id: '11-interactive-map', label: 'Interactive geographical map', description: 'Real OpenStreetMap tiles rendered after explicit one-time consent with attribution.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark', '1280-light'] },
  { id: '12-fullscreen-map', label: 'Full-screen map', description: 'Expanded full-screen route map with controls and attribution.', configs: ['390-dark', '390-light', '820-dark', '1280-dark'] },
  { id: '13-map-overlays-laps', label: 'Map overlays and split/lap highlighting', description: 'Heart-rate route overlay legend and highlighted lap on the interactive map.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark'] },
  { id: '14-cadence-zero-samples', label: 'Corrected cadence chart with zero samples', description: 'Running cadence chart with genuine zeros inside plot bounds and missing-sample breaks.', configs: ['390-dark', '390-light', '320-dark', '820-dark', '1280-dark', '1280-light'] },
  { id: '15-chart-map-sync', label: 'Chart inspection and map synchronisation', description: 'Selecting a chart timestamp marks the matching route position on the map.', configs: ['390-dark', '390-light', '820-dark', '1280-dark', '1280-light'] },
];

async function screenshot(page, view, config, { note = '', fullPage = false, metricsExtra = {} } = {}) {
  const rel = `${SIDE}/${view.id}--${config.id}.png`;
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(OUT, rel), fullPage });
  const metrics = await page.evaluate(() => ({
    overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
    title: document.title,
    bodyStart: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 180),
  }));
  if (metrics.overflowX > 1) issues.push(`${SIDE}/${view.id} · ${config.id}: horizontal overflow ${metrics.overflowX}px`);
  MANIFEST.push({
    side: SIDE, viewId: view.id, label: view.label, description: view.description,
    configId: config.id, configLabel: config.label, kind: config.kind, theme: config.theme,
    width: config.width, height: config.height, relativePath: rel, note, ...metrics, ...metricsExtra,
  });
  console.log(`${SIDE} ${view.id} · ${config.id}${note ? ` · ${note}` : ''}`);
}

async function captureView(view, config) {
  const theme = config.theme;
  const common = { width: config.width, height: config.height, theme };
  try {
    if (view.id === '01-empty-workout') {
      const state = buildSyntheticAthleteState({ theme });
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await page.click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-today');
      await page.locator('#trainLanding [data-action="start-empty-workout"]').first().click();
      await page.waitForSelector('#trainCockpit:not([hidden])');
      await page.waitForSelector('#cockpitExercisesContainer [data-empty-workout], #cockpitExercisesContainer .empty-state-card');
      await page.waitForTimeout(250);
      await screenshot(page, view, config, { metricsExtra: { errors } });
      await context.close();
      return;
    }
    if (view.id === '02-multi-select-picker') {
      const state = buildSyntheticAthleteState({ theme });
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await page.click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-today');
      await page.locator('#trainLanding [data-action="start-empty-workout"]').first().click();
      await page.waitForSelector('#trainCockpit:not([hidden])');
      await page.waitForTimeout(300);
      const addButton = page.locator('[data-empty-workout] [data-action="open-add-exercise"]:visible, #view-workout [data-action="open-add-exercise"]:visible').first();
      await addButton.click();
      await page.waitForSelector('#addExerciseModal.active');
      const hasMulti = await clickIfVisible(page, '#elMultiToggle');
      if (hasMulti) {
        for (const name of ['Barbell Bench Press', 'Barbell Row', 'Back Squat']) {
          await page.locator('#elSearchInput').fill(name);
          await page.waitForTimeout(160);
          await clickIfVisible(page, `#elList [data-action="el-pick"][data-exname="${name}"]`);
          await page.waitForTimeout(100);
        }
        await page.locator('#elSearchInput').fill('');
        await page.waitForTimeout(180);
        if (!hasMulti) await page.locator('#elSearchInput').fill('Bench');
      } else {
        await page.locator('#elSearchInput').fill('Bench');
        await page.waitForTimeout(220);
      }
      await screenshot(page, view, config, {
        note: hasMulti ? 'multi-select staging tray visible' : 'baseline 0.41.0 lacks multi-select staging; closest baseline picker surface shown',
        metricsExtra: { errors, afterFeatureAvailable: hasMulti },
      });
      await context.close();
      return;
    }
    if (view.id === '03-active-card-grid') {
      const state = buildSyntheticAthleteState({ theme });
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await enterCockpit(page, { day: 'mon' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      await clickIfVisible(page, '#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-focus__use');
      await page.waitForTimeout(300);
      await page.evaluate(() => window.scrollTo(0, 0));
      await screenshot(page, view, config, { metricsExtra: { errors } });
      await context.close();
      return;
    }
    if (view.id === '04-completed-cards') {
      const state = goldenState('structured', theme);
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await enterCockpit(page, { day: 'mon' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
      await page.waitForTimeout(350);
      await page.evaluate(() => window.scrollTo(0, 0));
      await screenshot(page, view, config, { metricsExtra: { errors } });
      await context.close();
      return;
    }
    if (view.id === '05-exercise-navigator') {
      const state = buildSyntheticAthleteState({ theme });
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await enterCockpit(page, { day: 'mon' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      const railItem = page.locator('#cockpitExerciseRail .cockpit-exercise-rail__item').nth(1);
      if (await railItem.count()) { await railItem.click(); await page.waitForTimeout(300); }
      await page.evaluate(() => window.scrollTo(0, 0));
      await screenshot(page, view, config, { metricsExtra: { errors } });
      await context.close();
      return;
    }
    if (view.id === '06-warmup-working-numbering') {
      const state = buildSyntheticAthleteState({ theme });
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await enterCockpit(page, { day: 'mon' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
      await clickIfVisible(page, card.locator('[data-action="append-warmup-set"]'));
      await page.waitForTimeout(180);
      await clickIfVisible(page, card.locator('.cockpit-set-row .set-prev-col').nth(1));
      await page.waitForTimeout(180);
      await clickIfVisible(page, card.locator('.cockpit-set-row .gym-check').nth(1));
      await page.waitForTimeout(350);
      await clickIfVisible(page, card.locator('[data-action="append-drop-set"]'));
      await page.waitForTimeout(250);
      await page.waitForFunction(() => !document.getElementById('sysToast')?.classList.contains('show'), null, { timeout: 5000 }).catch(() => {});
      await card.scrollIntoViewIfNeeded().catch(() => {});
      await screenshot(page, view, config, { metricsExtra: { errors } });
      await context.close();
      return;
    }
    if (view.id === '07-rest-timer') {
      const state = buildSyntheticAthleteState({ theme });
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await enterCockpit(page, { day: 'mon' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
      await clickIfVisible(page, card.locator('.cockpit-focus__use'));
      await page.waitForTimeout(200);
      await clickIfVisible(page, card.locator('.cockpit-set-row .gym-check').first());
      await page.waitForSelector('#cockpitTimerBar.active');
      await page.waitForTimeout(250);
      await screenshot(page, view, config, { metricsExtra: { errors } });
      await context.close();
      return;
    }
    if (view.id === '08-volume-explanation-sheet') {
      const state = goldenState('structured', theme);
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await enterCockpit(page, { day: 'mon' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      const clicked = await clickIfVisible(page, '[data-action="open-volume-breakdown"]');
      if (clicked) await page.waitForSelector('[data-volume-breakdown]').catch(() => {});
      await screenshot(page, view, config, {
        note: clicked ? 'volume breakdown sheet visible' : 'baseline 0.41.0 has no interactive volume sheet; baseline active header shown',
        metricsExtra: { errors, afterFeatureAvailable: clicked },
      });
      await context.close();
      return;
    }
    if (view.id === '09-finish-review') {
      const state = goldenState('structured', theme);
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await enterCockpit(page, { day: 'mon' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      await clickIfVisible(page, '#cockpitActiveHead [data-action="open-finish-modal"]');
      await page.waitForSelector('#summaryModal.active');
      const explanation = page.locator('#summaryPreview [data-volume-explanation] > summary').first();
      if (await explanation.count()) await explanation.click().catch(() => {});
      await page.waitForTimeout(200);
      await screenshot(page, view, config, {
        note: await explanation.count() ? 'volume explanation expanded' : 'baseline finish review shown without volume explanation',
        metricsExtra: { errors, afterFeatureAvailable: await explanation.count() > 0 },
      });
      await context.close();
      return;
    }
    if (view.id === '10-historical-editor') {
      const state = buildSyntheticAthleteState({ theme });
      const { context, page, errors } = await openContext({ ...common, state });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached' });
      await openActivities(page, null, { openRow: false });
      const strengthRow = page.locator('.activity-history-row--strength', { hasText: /Upper Strength|Lower Strength|Push/i }).first();
      if (await strengthRow.count()) await strengthRow.click();
      await page.waitForSelector('#activitiesScreen .activity-detail-shell, .actd-shell', { timeout: 12000 }).catch(() => {});
      await page.waitForFunction(() => !!document.querySelector('.recap-actions [data-action="edit-activity"], [data-action="edit-activity"]'), null, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(250);
      const edit = page.locator('.recap-actions [data-action="edit-activity"], [data-action="edit-activity"]').first();
      if (await edit.count()) await edit.click().catch(() => {});
      await page.waitForSelector('#editSavedSheet.active', { timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(220);
      await screenshot(page, view, config, { metricsExtra: { errors, editorOpen: await page.locator('#editSavedSheet.active').count() > 0 } });
      await context.close();
      return;
    }
    if (['11-interactive-map', '12-fullscreen-map', '13-map-overlays-laps', '15-chart-map-sync'].includes(view.id)) {
      const mapFixture = theme === 'light' ? MAP_STATE_LIGHT : MAP_STATE;
      const state = await fixtureStateForTheme(mapFixture, theme);
      const { context, page, errors } = await openContext({
        ...common, state, stream: mapFixture.stream, recordingId: mapFixture.recording.id, allowTiles: true,
      });
      await openActivities(page, 'Harbour loop');
      await page.waitForFunction(() => document.querySelector('[data-route-section]') || document.querySelector('.actd-route-card, .actd-route, .actd-section'), null, { timeout: 12000 });
      const hasRouteSection = await page.locator('[data-route-section]').count();
      if (hasRouteSection) await page.locator('[data-route-section]').scrollIntoViewIfNeeded().catch(() => {});
      else await page.locator('.actd-route-card, .actd-route, .actd-section').first().scrollIntoViewIfNeeded().catch(() => {});
      const mapInfo = await captureLiveMap(page);
      if (view.id === '13-map-overlays-laps' && !mapInfo.baseline) {
        await clickIfVisible(page, '[data-map-overlay="heartRate"]');
        await page.waitForFunction(() => document.querySelector('[data-route-section]')?.dataset.mapReady === 'true', null, { timeout: 12000 }).catch(() => {});
        await page.waitForSelector('[data-route-legend]:not([hidden])').catch(() => {});
        await page.locator('[data-route-lap]').first().click().catch(() => {});
        await page.waitForTimeout(350);
      }
      if (view.id === '12-fullscreen-map' && !mapInfo.baseline) {
        await clickIfVisible(page, '[data-action="route-map-expand"]');
        await page.waitForSelector('[data-route-map-wrap].is-expanded').catch(() => {});
        await page.waitForTimeout(350);
      }
      if (view.id === '15-chart-map-sync' && !mapInfo.baseline) {
        const plot = page.locator('.actd-shell .ichart__plot').first();
        if (await plot.count()) {
          await plot.scrollIntoViewIfNeeded().catch(() => {});
          await plot.focus().catch(() => {});
          await page.keyboard.press('Home').catch(() => {});
          await page.waitForTimeout(250);
          await page.locator('[data-route-section]').scrollIntoViewIfNeeded().catch(() => {});
          await page.waitForTimeout(250);
        }
      }
      const note = mapInfo.baseline
        ? 'baseline 0.41.0 has no consent-gated interactive map/full-screen/overlay/sync; closest baseline route surface shown'
        : `real OSM tiles loaded: ${mapInfo.tileCount}`;
      await screenshot(page, view, config, {
        note, metricsExtra: { errors, realTileCount: mapInfo.tileCount, afterFeatureAvailable: !mapInfo.baseline },
      });
      await context.close();
      return;
    }
    if (view.id === '14-cadence-zero-samples') {
      const cadenceFixture = theme === 'light' ? CADENCE_LIGHT : CADENCE;
      const state = await fixtureStateForTheme(cadenceFixture, theme);
      const { context, page, errors } = await openContext({
        ...common, state, stream: cadenceFixture.stream, recordingId: cadenceFixture.recording.id,
      });
      await openActivities(page, 'Cadence intervals');
      const cadenceTab = page.locator('[data-action="set-activity-chart"][data-chart-field="cadence"]').first();
      if (await cadenceTab.count()) await cadenceTab.click().catch(() => {});
      await page.waitForSelector('.actd-shell .ichart').catch(() => {});
      await page.locator('.actd-chart-section').scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(350);
      await screenshot(page, view, config, { metricsExtra: { errors } });
      await context.close();
      return;
    }
  } catch (error) {
    issues.push(`${SIDE}/${view.id} · ${config.id}: ${error instanceof Error ? error.message : String(error)}`);
    console.error(`ERROR ${SIDE}/${view.id} · ${config.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function fixtureStateForTheme(fixture, theme) {
  // Fixture state objects are already generated per theme; keep IDs stable.
  return fixture.state;
}

try {
  for (const view of VIEWS) {
    if (ONLY_VIEW && view.id !== ONLY_VIEW) continue;
    for (const configId of view.configs) {
      if (VIEWPORT_FILTER && configId !== VIEWPORT_FILTER) continue;
      await captureView(view, { id: configId, ...CONFIGS[configId] });
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

const manifestPath = path.join(OUT, `manifest-${SIDE}.json`);
let previousCaptures = [];
try {
  const previous = JSON.parse(await readFile(manifestPath, 'utf8'));
  previousCaptures = Array.isArray(previous.captures) ? previous.captures : [];
} catch { previousCaptures = []; }
const currentKeys = new Set(MANIFEST.map((entry) => `${entry.viewId}__${entry.configId}`));
const mergedCaptures = [
  ...previousCaptures.filter((entry) => !currentKeys.has(`${entry.viewId}__${entry.configId}`)),
  ...MANIFEST,
].sort((a, b) => {
  const vi = VIEWS.findIndex((v) => v.id === a.viewId) - VIEWS.findIndex((v) => v.id === b.viewId);
  if (vi) return vi;
  return Object.keys(CONFIGS).indexOf(a.configId) - Object.keys(CONFIGS).indexOf(b.configId);
});
await writeFile(manifestPath, `${JSON.stringify({
  side: SIDE,
  root: SIDE === 'after' ? '0.41.1 candidate tree' : 'public main 0.41.0 at 6feb8c88',
  generatedAt: new Date().toISOString(), views: VIEWS, configs: CONFIGS,
  captures: mergedCaptures, issues,
}, null, 2)}\n`);
console.log(`\nCaptured ${MANIFEST.length} ${SIDE} screenshots → ${path.relative(SCRIPT_ROOT, manifestPath)}`);
if (issues.length) {
  console.error(`\n${issues.length} gallery issue(s):`);
  for (const issue of issues) console.error(`- ${issue}`);
  process.exit(SIDE === 'after' ? 1 : 0);
}
