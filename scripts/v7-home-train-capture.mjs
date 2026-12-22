// =============================================================================
// V7 HOME AND TRAIN — production capture evidence
//
// Renders the shipped implementation (not the design mockup) with the
// deterministic fictional athlete fixture at the approved gallery sizes.
// Writes into docs/screenshots/v7-home-train/implementation/.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { stageWebRoot } from './stage-web-root.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/v7-home-train/implementation');
const runtime = await resolveChromium();
if (!runtime) { console.error('Chromium is unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const webRoot = stageWebRoot(await mkdtemp(path.join(tmpdir(), 'openhybrid-v7-capture-')));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(webRoot, rel);
    if (!file.startsWith(`${webRoot}${path.sep}`)) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TZ = 'Australia/Sydney';
const TODAY = '2026-08-03';
const CLOCK = Date.parse(`${TODAY}T09:00:00+10:00`);
const PROGRAM_ID = 'v7_base_strength';
const ACTIVATION = 'act_v7';
const PRIOR_DATE = '2026-07-27';

const EXERCISES = [
  { name: 'Barbell Bench Press', sets: 4, reps: '5–8', weight: 60 },
  { name: 'Barbell Row', sets: 3, reps: '8' },
  { name: 'Overhead Press', sets: 3, reps: '5', weight: 37.5 },
  { name: 'Incline Dumbbell Press', sets: 2, reps: '10–12' },
  { name: 'Cable Face Pull', sets: 2, reps: '12–15' },
];
const program = {
  id: PROGRAM_ID, name: 'Base Strength', totalWeeks: 8,
  days: {
    mon: { title: 'Upper strength', lifts: EXERCISES.map((e) => e.name), runs: 'Rest', desc: '' },
    tue: { title: 'Lower strength', lifts: ['Back Squat', 'Romanian Deadlift'], runs: 'Rest', desc: '' },
    wed: { title: 'Rest day', lifts: [], runs: 'Rest', desc: '' },
    thu: { title: 'Full body', lifts: ['Back Squat', 'Overhead Press'], runs: 'Rest', desc: '' },
    fri: { title: 'Rest day', lifts: [], runs: 'Rest', desc: '' },
    sat: { title: 'Easy run', lifts: [], runs: 'Easy 5 km', desc: '' },
    sun: { title: 'Rest day', lifts: [], runs: 'Rest', desc: '' },
  },
  weeklyVolModifiers: { '1': { sets: 3, reps: 5, intensityLabel: 'Build' }, '2': { sets: 3, reps: 5, intensityLabel: 'Build' } },
  prescriptions: {
    mon: Object.fromEntries(EXERCISES.map((e) => [e.name, { sets: e.sets, reps: e.reps, ...(e.weight != null ? { weight: e.weight } : {}) }])),
    tue: { 'Back Squat': { sets: 4, reps: '5', weight: 100 }, 'Romanian Deadlift': { sets: 3, reps: '8', weight: 80 } },
    thu: { 'Back Squat': { sets: 3, reps: '5', weight: 100 }, 'Overhead Press': { sets: 3, reps: '5', weight: 40 } },
  },
};
const logged = (w, r) => ({ w: String(w), r: String(r), c: true });
const blank = (r = '5') => ({ w: '', r, c: false });

function seed({ theme, density, restDay = false, active = false, completed = false } = {}) {
  const week = {
    activationId: ACTIVATION, programId: PROGRAM_ID,
    dates: {}, sessionStatus: {}, sessionSummary: {},
    lifts: {}, liftOrder: {}, liftMeta: {}, runs: {}, runSessions: {},
    notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
  };
  const activeProgram = restDay
    ? { ...program, days: { ...program.days, mon: { title: 'Rest day', lifts: [], runs: 'Rest', desc: '' } } }
    : program;
  if (active || completed) {
    week.dates.mon = TODAY;
    week.sessionStatus.mon = completed ? 'finished' : 'in_progress';
    week.lifts.mon = {
      'Barbell Bench Press': [logged(60, 5), logged(60, 5), blank('5'), blank('5')],
      'Barbell Row': [logged(50, 8), blank('8'), blank('8')],
      'Overhead Press': [blank('5'), blank('5'), blank('5')],
      'Incline Dumbbell Press': [blank('10'), blank('10')],
      'Cable Face Pull': [blank('12'), blank('12')],
    };
  }
  if (completed) {
    week.gymStats.mon = { time: '32:00' };
    week.sessionSummary.mon = { finishedAt: new Date(CLOCK).toISOString() };
    week.runSessions.mon = [
      { sessionId: 'morning', type: 'run', name: 'Morning run', dist: '5', time: '26:00', localDate: TODAY },
      { sessionId: 'lunch', type: 'walk', name: 'Lunch walk', dist: '2', time: '22:00', localDate: TODAY },
    ];
  }
  return {
    schemaVersion: 18, currentWeek: '1', activeProgramId: PROGRAM_ID, activeActivationId: ACTIVATION,
    weekStartedAt: '2026-08-03',
    activations: [{ id: ACTIVATION, programId: PROGRAM_ID, startWeek: 1, status: 'active', startedAt: new Date(CLOCK).toISOString() }],
    settings: { sex: 'male',
      name: 'Sam', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      equipmentProfiles: [{ id: 'eq_main', name: 'Main gym', equipment: {}, bandWeights: { L: 10, M: 20, H: 30 }, plateSetup: null, dumbbells: { kg: [], lb: [] }, machineStacks: {} }],
      activeEquipmentProfileId: 'eq_main',
      modules: { recovery: true, running: true, fasting: true, health: true },
      ...(density ? { ui: { home: { hidden: [], previewDensity: density }, progress: { hidden: [], order: [] } } } : {}),
    },
    customPrograms: [activeProgram],
    weeks: {
      '1': week,
      'arch:prior': {
        activationId: ACTIVATION, programId: PROGRAM_ID, dates: { mon: PRIOR_DATE },
        lifts: { mon: { 'Barbell Bench Press': [logged(57.5, 8)], 'Barbell Row': [logged(52.5, 8)] } },
        sessionStatus: { mon: 'finished' }, runs: {}, runSessions: {}, gymStats: {},
      },
    },
    bodyWeightLog: [{ date: '2026-07-20', weight: 82 }, { date: '2026-07-30', weight: 81.4 }],
    bodyMeasurements: [], wellnessLog: [{ date: TODAY, sleep: 7.5, mood: 4, soreness: 2 }],
    progressPhotos: [], loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: { connected: true, hrv: [], restingHR: [], sleep: [{ date: TODAY, totalHours: 7.5 }], steps: [], vo2max: [] },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0 }, customExercises: [], routines: [], libraryFolders: [], prGoals: {},
  };
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath });

async function capture(name, { width, height, theme, surface = 'home', state, after }) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: TZ, colorScheme: theme });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-home.active .today-card');
  if (surface === 'train') {
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .today-card');
  }
  if (after) await after(page);
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`captured ${name}.png`);
  await context.close();
}

try {
  for (const [name, options] of Object.entries({
    'home-standard-390-light': { width: 390, height: 844, theme: 'light', state: seed({ theme: 'light' }) },
    'home-standard-390-dark': { width: 390, height: 844, theme: 'dark', state: seed({ theme: 'dark' }) },
    'home-standard-1440-dark': { width: 1440, height: 980, theme: 'dark', state: seed({ theme: 'dark' }) },
    'home-standard-1440-light': { width: 1440, height: 980, theme: 'light', state: seed({ theme: 'light' }) },
    'home-compact-390-light': { width: 390, height: 844, theme: 'light', state: seed({ theme: 'light', density: 'compact' }) },
    'home-compact-1440-dark': { width: 1440, height: 980, theme: 'dark', state: seed({ theme: 'dark', density: 'compact' }) },
    'home-compact-expanded-390-light': {
      width: 390, height: 900, theme: 'light', state: seed({ theme: 'light', density: 'compact' }),
      after: async (page) => {
        await page.locator('#view-home .today-card__show-all').click();
        await page.waitForTimeout(80);
      },
    },
    'home-active-390-dark': { width: 390, height: 844, theme: 'dark', state: seed({ theme: 'dark', active: true }) },
    'home-active-1440-light': { width: 1440, height: 980, theme: 'light', state: seed({ theme: 'light', active: true }) },
    'home-rest-390-light': { width: 390, height: 844, theme: 'light', state: seed({ theme: 'light', restDay: true }) },
    'home-rest-1440-dark': { width: 1440, height: 980, theme: 'dark', state: seed({ theme: 'dark', restDay: true }) },
    'train-390-light': { width: 390, height: 844, theme: 'light', surface: 'train', state: seed({ theme: 'light' }) },
    'train-390-dark': { width: 390, height: 844, theme: 'dark', surface: 'train', state: seed({ theme: 'dark' }) },
    'train-1440-light': { width: 1440, height: 980, theme: 'light', surface: 'train', state: seed({ theme: 'light' }) },
    'home-320-200-dark': {
      width: 320, height: 1100, theme: 'dark', state: seed({ theme: 'dark' }),
      after: async (page) => { await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(200); },
    },
    'train-320-200-light': {
      width: 320, height: 1100, theme: 'light', surface: 'train', state: seed({ theme: 'light' }),
      after: async (page) => { await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); },
    },
    'home-today-recap-1440-light': {
      width: 1440, height: 980, theme: 'light', state: seed({ theme: 'light', completed: true }),
      after: async (page) => {
        await page.locator('#homeWeekDays [aria-current="date"]').click();
        await page.locator('#homeWeekDetail .day-recap').waitFor();
      },
    },
    'home-390-200-light': {
      width: 390, height: 1100, theme: 'light', state: seed({ theme: 'light' }),
      after: async (page) => { await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(200); },
    },
  })) {
    await capture(name, options);
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(webRoot, { recursive: true, force: true });
}
