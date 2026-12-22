// =============================================================================
// SETTINGS 3.0 SCREENSHOT CAPTURE — documentation evidence, not a product gate.
//
//   node scripts/settings-3-capture.mjs
//
// Captures the deterministic synthetic athlete in the real app bundle:
// Settings home, every category, search results, Profile anchor navigation,
// Notifications, connected/disconnected Connection states at 320/360/390/412
// in Light and Studio dark, plus 200% text for home/search/leaf.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/settings-3');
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

function fixture(theme, { connected = false } = {}) {
  return {
    schemaVersion: 18, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_capture',
    weekStartedAt: '2026-11-23',
    activations: [{ id: 'act_capture', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: new Date(CLOCK).toISOString() }],
    settings: {
      name: 'Alex Morgan', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', measurementUnit: 'cm',
      weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', weightGoal: 'cut',
      targetWeight: 76, rateGoal: -0.25, heightCm: 178, birthDate: '1990-04-12', sex: 'male',
      notificationsEnabled: true, notifWeeklySummary: true, notifStreak: true, notifMissedWorkout: false,
      activeWorkoutNotification: true, activeWorkoutSound: true, activeWorkoutLockScreen: 'summary',
      notifFastingStage: true, reducedMotion: 'system', textSize: 'default', haptics: true, hybridTraining: true,
      modules: { running: true, fasting: true, health: true, recovery: true },
      livePR: true, showPlateHints: false, autoWarmupRamp: false, keepAwake: true, previousValuesScope: 'all',
      effortTrackingMode: 'rir', rateWarmupEffort: false, progressionIncrement: 2.5, autoAdvanceWeek: true,
      weeklyFrequency: 'some', sessionMinutes: 45, reminderTime: { hour: 7, minute: 30 },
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
      healthSourcePriority: 'garmin',
      ui: { home: { hidden: [], previewDensity: 'standard' }, progress: { hidden: [], order: [] } },
    },
    customPrograms: [{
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
    }],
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
    healthConnect: connected
      ? {
        connected: true, lastSync: CLOCK - 3600e3,
        hrv: [{ date: '2026-11-24', value: 58 }], restingHR: [{ date: '2026-11-24', value: 54 }],
        sleep: [{ date: '2026-11-24', totalHours: 7.4 }], steps: [{ date: '2026-11-24', value: 10420 }], vo2max: [],
        stepGoal: 10000, syncFields: { steps: true, restingHR: true, hrv: true, sleep: true },
        fieldStatus: { steps: { permission: 'granted', days: 7 }, hrv: { permission: 'granted', days: 7 }, restingHR: { permission: 'granted', days: 7 }, sleep: { permission: 'granted', days: 7 } },
      }
      : { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [], stepGoal: 10000, syncFields: { steps: true, restingHR: true, hrv: true, sleep: true } },
    garmin: connected
      ? {
        configured: true, connected: true, lastSync: CLOCK - 7200e3, syncHealth: true, syncActivities: true,
        daily: {}, healthFields: [], activityStates: { needsReview: {}, ignored: {}, errors: {} },
      }
      : { configured: false, connected: false, daily: {}, healthFields: [], activityStates: { needsReview: {}, ignored: {}, errors: {} } },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 320, lastRecordedDate: '2026-11-24' },
    loadMetrics: { atl: 20, ctl: 25 }, prGoals: { 'Bench Press': 100 },
    customExercises: [], routines: [], libraryFolders: [], fastingSession: { active: false, history: [], goal: 16 },
    weekSchedule: {},
  };
}

const browser = await chromium.launch({ headless: true, executablePath });
let captured = 0;

async function openContext({ width, theme, connected = false, zoom = false }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: theme, reducedMotion: 'no-preference',
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(fixture(theme, { connected }))]);
  await context.addInitScript(pinClock, CLOCK);
  await context.addInitScript(() => {
    if (typeof Notification !== 'undefined') {
      try { Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' }); } catch (_) {}
    }
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekStrip');
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  await page.waitForSelector('#settingsPageHost .s-home');
  await page.waitForTimeout(320);
  if (zoom) {
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(220);
  }
  return { context, page };
}

async function navigate(page, surface) {
  const categoryRoutes = {
    'category-profile': 'athlete',
    'category-training': 'training',
    'category-connected-apps': 'connected-apps',
    'category-notifications': 'notifications',
    'category-appearance': 'personalisation',
    'category-data-privacy': 'data-storage',
    'category-about': 'app-support',
  };
  if (surface === 'home') return;
  if (surface === 'connected-apps-disconnected' || surface === 'connected-apps-connected') {
    await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="connected-apps"]');
    await page.waitForSelector('#settingsPageHost .s-page');
    await page.waitForTimeout(260);
    return;
  }
  if (categoryRoutes[surface]) {
    const category = settingsCategoryById(categoryRoutes[surface]);
    if (category?.leaves.length === 1 && category.leaves[0] !== 'profile') {
      await page.click(`#settingsPageHost [data-action="open-settings-page"][data-context="${category.leaves[0]}"]`);
    } else {
      await page.click(`#settingsPageHost [data-action="open-settings-category"][data-context="${categoryRoutes[surface]}"]`);
    }
    await page.waitForSelector('#settingsPageHost .s-page');
    await page.waitForTimeout(260);
    return;
  }
  if (surface === 'search-results' || surface === 'profile-anchor') {
    await page.fill('#settingsSearch', surface === 'profile-anchor' ? 'name' : 'rest');
    await page.waitForTimeout(240);
    if (surface === 'profile-anchor') {
      await page.click('#settingsPageHost [data-action="open-settings-result"][data-context="name"]');
      await page.waitForSelector('#settingsProfilePanel.active');
      await page.waitForFunction(() => location.hash === '#/settings/profile/name');
      await page.waitForTimeout(240);
    }
    return;
  }
  if (surface === 'notifications') {
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.reminders"]');
    await page.waitForSelector('#settingsPageHost .s-page');
    await page.waitForTimeout(260);
  }
}

async function shot(surface, width, theme, { zoom = false, connected = false } = {}) {
  const { context, page } = await openContext({ width, theme, connected, zoom });
  await navigate(page, surface);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(80);
  const dir = path.join(OUT, surface);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${surface}-${width}-${theme}${zoom ? '-200' : ''}.png`);
  await page.screenshot({ path: file });
  await context.close();
  captured += 1;
  console.log(`captured ${path.relative(ROOT, file)}`);
}

try {
  const widths = [320, 360, 390, 412];
  const themes = ['light', 'dark'];
  const surfaces = [
    'home',
    'category-profile',
    'category-training',
    'category-connected-apps',
    'category-notifications',
    'category-appearance',
    'category-data-privacy',
    'category-about',
    'search-results',
    'profile-anchor',
    'notifications',
    'connected-apps-disconnected',
    'connected-apps-connected',
  ];
  for (const surface of surfaces) {
    for (const width of widths) {
      for (const theme of themes) {
        await shot(surface, width, theme, {
          connected: surface === 'connected-apps-connected',
        });
      }
    }
  }
  // 200% text states for home, search and a leaf at the narrow and common widths.
  for (const [surface, width, theme] of [
    ['home', 320, 'light'], ['home', 390, 'dark'],
    ['search-results', 320, 'light'], ['search-results', 390, 'dark'],
    ['notifications', 320, 'light'], ['notifications', 390, 'dark'],
  ]) {
    await shot(surface, width, theme, { zoom: true });
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Settings 3.0 captures written: ${captured} images in ${path.relative(ROOT, OUT)}`);
