// =============================================================================
// V3 SETTINGS SCREENSHOT CAPTURE — documentation evidence, not a product gate.
//
//   node scripts/v3-settings-capture.mjs --out docs/screenshots/v3-settings/before
//   node scripts/v3-settings-capture.mjs --out docs/screenshots/v3-settings/after
//
// Uses the deterministic fictional athlete and the real app bundle. The same
// script captures before/after states; category screenshots are produced only
// when the six-category directory is present.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { settingsCategoryForPage, settingsCategoryForRoute } from '../js/settings/categories.js';
import { settingsPageForRoute } from '../js/settings/registry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.indexOf('--out');
const OUT = path.resolve(ROOT, outArg >= 0 ? process.argv[outArg + 1] : 'docs/screenshots/v3-settings/current');
const runtime = await resolveChromium();
if (!runtime) { console.error('Chromium is unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TZ = 'Australia/Sydney';
const CLOCK = Date.parse('2026-11-25T09:00:00+11:00');

const program = {
  id: 'hybrid_engine', name: 'Base Strength', totalWeeks: 8,
  days: {
    mon: { title: 'Upper strength', lifts: ['Barbell Bench Press', 'Barbell Row', 'Overhead Press'], runs: 'Rest' },
    tue: { title: 'Lower strength', lifts: ['Back Squat', 'Romanian Deadlift'], runs: 'Rest' },
    wed: { title: 'Rest day', lifts: [], runs: 'Rest' },
    thu: { title: 'Full body', lifts: ['Back Squat', 'Overhead Press'], runs: 'Rest' },
    fri: { title: 'Rest day', lifts: [], runs: 'Rest' },
    sat: { title: 'Easy run', lifts: [], runs: 'Easy 5 km' },
    sun: { title: 'Rest day', lifts: [], runs: 'Rest' },
  },
};

function seed(theme) {
  return {
    schemaVersion: 18, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_capture',
    weekStartedAt: '2026-11-23',
    activations: [{ id: 'act_capture', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: new Date(CLOCK).toISOString() }],
    settings: {
      name: 'Alex Morgan', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', measurementUnit: 'cm',
      weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', weightGoal: 'cut',
      targetWeight: 76, rateGoal: -0.25, heightCm: 178, birthDate: '1990-04-12', sex: 'male',
      notificationsEnabled: true, notifWeeklySummary: true, notifStreak: true, notifMissedWorkout: false,
      modality: undefined, reducedMotion: 'system', textSize: 'default', haptics: true, hybridTraining: true,
      modules: { running: true, fasting: true, health: true, recovery: true },
      livePR: true, showPlateHints: false, autoWarmupRamp: false, keepAwake: true, previousValuesScope: 'all',
      progressionIncrement: 2.5, autoAdvanceWeek: true, weeklyFrequency: 'some', sessionMinutes: 45,
      restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
      equipmentTier: 'gym', equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true, bands: true, kettlebells: false, ezBar: true, treadmill: true },
      bandWeights: { L: 10, M: 20, H: 30 },
      equipmentProfiles: [{
        id: 'eq_main', name: 'Main gym', equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true, bands: true, kettlebells: false, ezBar: true, treadmill: true },
        bandWeights: { L: 10, M: 20, H: 30 },
        plateSetup: {
          kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] },
          lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] },
        },
        pairCounts: { kg: {}, lb: {} },
        dumbbells: { kg: [5, 7.5, 10, 12.5, 15, 20, 25, 30, 35, 40], lb: [] },
        machineStacks: {},
      }],
      activeEquipmentProfileId: 'eq_main',
      ui: { home: { hidden: [], previewDensity: 'standard' }, progress: { hidden: [], order: [] } },
    },
    customPrograms: [program],
    weeks: {
      '1': {
        activationId: 'act_capture', programId: 'hybrid_engine',
        dates: { mon: '2026-11-23' },
        lifts: { mon: { 'Barbell Bench Press': [{ w: '80', r: '5', c: true }, { w: '80', r: '5', c: true }] } },
        runs: {}, runSessions: {}, sessionStatus: { mon: 'finished' }, sessionSummary: {},
        liftOrder: { mon: ['Barbell Bench Press'] }, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: { mon: { time: '50' } },
      },
    },
    bodyWeightLog: [{ date: '2026-11-02', weight: 80 }, { date: '2026-11-23', weight: 78.4 }],
    bodyMeasurements: [{ date: '2026-11-23', waist: 82, chest: 104 }],
    wellnessLog: [], progressPhotos: [],
    healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 320, lastRecordedDate: '2026-11-24' },
    loadMetrics: { atl: 20, ctl: 25 }, prGoals: { 'Bench Press': 100 },
    customExercises: [], routines: [], libraryFolders: [], fastingSession: { active: false, history: [], goal: 16 },
    weekSchedule: {},
  };
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath });

async function openSettings({ width = 390, height = 844, theme = 'light', scale = 1, route = '#/settings' } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: TZ, colorScheme: theme, reducedMotion: 'no-preference',
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(seed(theme))]);
  await context.addInitScript(pinClock, CLOCK);
  // Non-Android browser with deterministic notification permission so no
  // permission prompt state leaks into the capture.
  await context.addInitScript(() => {
    if (typeof Notification !== 'undefined') {
      try { Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' }); } catch (_) {}
    }
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekStrip');
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  await page.waitForSelector('#settingsPageHost .s-home');
  await page.waitForTimeout(360);
  if (route !== '#/settings') {
    const target = route.replace(/^#\/settings\/?/, '');
    if (target === 'profile') {
      await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="athlete"]');
      await page.waitForSelector('#settingsPageHost [data-action="open-settings-profile"]');
      await page.click('#settingsPageHost [data-action="open-settings-profile"]');
      await page.waitForSelector('#settingsProfilePanel.active');
    } else if (settingsCategoryForRoute(target)) {
      await page.click(`#settingsPageHost [data-action="open-settings-category"][data-context="${target}"]`);
      await page.waitForSelector('#settingsPageHost .s-page');
    } else {
      const leaf = settingsPageForRoute(target);
      if (leaf) {
        const category = settingsCategoryForPage(leaf.id);
        if (category) {
          await page.click(`#settingsPageHost [data-action="open-settings-category"][data-context="${category.id}"]`);
          await page.waitForSelector(`#settingsPageHost [data-action="open-settings-page"][data-context="${leaf.id}"]`);
        }
        await page.click(`#settingsPageHost [data-action="open-settings-page"][data-context="${leaf.id}"]`);
        await page.waitForSelector('#settingsPageHost .s-page');
      } else {
        await page.evaluate((hash) => { location.hash = hash; }, route);
        await page.waitForFunction((hash) => location.hash === hash, route);
      }
    }
    await page.waitForTimeout(260);
  }
  if (scale !== 1) {
    await page.addStyleTag({ content: `html { font-size: ${scale * 100}% !important; }` });
    await page.waitForTimeout(180);
  }
  await page.waitForTimeout(160);
  return { context, page };
}

async function shot(name, options = {}) {
  const { context, page } = await openSettings(options);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(60);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  await context.close();
  console.log(`captured ${name}.png`);
}

try {
  // Landing and responsive text coverage.
  for (const [name, opts] of [
    ['landing-390-light', { width: 390, theme: 'light' }],
    ['landing-390-dark', { width: 390, theme: 'dark' }],
    ['landing-412-light', { width: 412, theme: 'light' }],
    ['landing-412-dark', { width: 412, theme: 'dark' }],
    ['landing-1440-light', { width: 1440, height: 980, theme: 'light' }],
    ['landing-1440-dark', { width: 1440, height: 980, theme: 'dark' }],
    ['landing-320-light', { width: 320, theme: 'light' }],
    ['landing-390-light-200', { width: 390, theme: 'light', scale: 2 }],
    ['landing-320-dark-200', { width: 320, theme: 'dark', scale: 2 }],
  ]) await shot(name, opts);

  // Search presentation, result and empty states.
  for (const [name, query, opts] of [
    ['search-backup-390-light', 'backup', { width: 390, theme: 'light' }],
    ['search-rest-390-dark', 'rest', { width: 390, theme: 'dark' }],
    ['search-theme-1440-dark', 'theme', { width: 1440, height: 980, theme: 'dark' }],
    ['search-empty-390-light', 'zzzz', { width: 390, theme: 'light' }],
  ]) {
    const { context, page } = await openSettings(opts);
    await page.fill('#settingsSearch', query);
    await page.waitForTimeout(180);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    await context.close();
    console.log(`captured ${name}.png`);
  }

  // Representative existing leaves, same routes before/after.
  const hasCategories = await (async () => {
    const { context, page } = await openSettings({});
    const present = (await page.locator('#settingsPageHost [data-action="open-settings-category"]').count()) > 0;
    await context.close();
    return present;
  })();

  for (const [name, route, opts] of [
    ['profile-390-light', '#/settings/profile', { width: 390, theme: 'light' }],
    ['profile-390-dark', '#/settings/profile', { width: 390, theme: 'dark' }],
    ['profile-1440-light', '#/settings/profile', { width: 1440, height: 980, theme: 'light' }],
    ['workout-390-light', '#/settings/workout', { width: 390, theme: 'light' }],
    ['workout-390-dark', '#/settings/workout', { width: 390, theme: 'dark' }],
    ['workout-412-dark', '#/settings/workout', { width: 412, theme: 'dark' }],
    ['workout-320-light-200', '#/settings/workout', { width: 320, theme: 'light', scale: 2 }],
    ['look-home-390-light', '#/settings/look-home', { width: 390, theme: 'light' }],
    ['look-home-390-dark', '#/settings/look-home', { width: 390, theme: 'dark' }],
    ['data-390-light', '#/settings/data', { width: 390, theme: 'light' }],
    ['data-390-dark', '#/settings/data', { width: 390, theme: 'dark' }],
    ['data-1440-light', '#/settings/data', { width: 1440, height: 980, theme: 'light' }],
    ['equipment-390-light', '#/settings/equipment', { width: 390, theme: 'light' }],
    ['equipment-390-dark', '#/settings/equipment', { width: 390, theme: 'dark' }],
    ['reminders-390-light', '#/settings/reminders', { width: 390, theme: 'light' }],
    ['reminders-390-dark', '#/settings/reminders', { width: 390, theme: 'dark' }],
    ['about-390-light', '#/settings/about', { width: 390, theme: 'light' }],
  ]) await shot(name, { ...opts, route });

  if (hasCategories) {
    for (const [name, route, opts] of [
      ['category-athlete-390-light', '#/settings/athlete', { width: 390, theme: 'light' }],
      ['category-athlete-390-dark', '#/settings/athlete', { width: 390, theme: 'dark' }],
      ['category-training-390-light', '#/settings/training', { width: 390, theme: 'light' }],
      ['category-training-390-dark', '#/settings/training', { width: 390, theme: 'dark' }],
      ['category-training-1440-light', '#/settings/training', { width: 1440, height: 980, theme: 'light' }],
      ['category-training-1440-dark', '#/settings/training', { width: 1440, height: 980, theme: 'dark' }],
      ['category-personalisation-390-light', '#/settings/personalisation', { width: 390, theme: 'light' }],
      ['category-personalisation-390-dark', '#/settings/personalisation', { width: 390, theme: 'dark' }],
      ['category-notifications-390-light', '#/settings/notifications', { width: 390, theme: 'light' }],
      ['category-notifications-390-dark', '#/settings/notifications', { width: 390, theme: 'dark' }],
      ['category-notifications-320-dark-200', '#/settings/notifications', { width: 320, theme: 'dark', scale: 2 }],
      ['category-data-storage-390-light', '#/settings/data-storage', { width: 390, theme: 'light' }],
      ['category-data-storage-390-dark', '#/settings/data-storage', { width: 390, theme: 'dark' }],
      ['category-app-390-light', '#/settings/app-support', { width: 320, theme: 'light', scale: 2 }],
      ['category-app-support-390-dark', '#/settings/app-support', { width: 390, theme: 'dark' }],
    ]) await shot(name, { ...opts, route });
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`V3 Settings captures written to ${OUT}`);
