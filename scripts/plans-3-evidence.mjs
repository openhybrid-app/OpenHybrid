// Plans 3.0 visual evidence capture (synthetic athlete, real Chromium).
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/plans-3');
await mkdir(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const START = '2026-11-23';
const WEEK2 = '2026-11-30';
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const rest = () => ({ title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] });
const days = Object.fromEntries(DAYS.map((d) => [d, rest()]));
days.mon = { title: 'Upper A', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Bench Press', 'Pull-Up', 'Incline Dumbbell Press', 'Barbell Row', 'Lateral Raise'] };
days.tue = { title: 'Lower A', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Dumbbell Bulgarian Split Squat', 'Standing Calf Raise', 'Hanging Leg Raise'] };
days.wed = { title: 'Conditioning · F45', badge: 'Conditioning', color: 'var(--accent-green)', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'conditioning', label: 'F45 circuit', durationMin: 45, intensity: 'hard', effortRpeMin: 7, effortRpeMax: 8 } };
days.thu = { title: 'Upper B', badge: 'Hypertrophy', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Pull-Up', 'Seated Cable Row', 'Overhead Press', 'Incline Dumbbell Press', 'Hammer Curl', 'Triceps Pushdown'] };
days.fri = { title: 'Lower B', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Romanian Deadlift', 'Leg Curl', 'Hip Thrust', 'Standing Calf Raise'] };
days.sat = { title: 'Motocross / enduro', badge: 'Ride', color: 'var(--accent-amber)', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'motocross', label: 'Enduro ride', durationMin: 150, intensity: 'moderate', effortRpeMin: 5, effortRpeMax: 7 } };
days.sun = { title: 'Recovery', badge: 'Recovery', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'recovery', label: 'Walk + mobility', durationMin: 30, intensity: 'easy' } };
const PROGRAM = {
  id: 'prog_hybrid_3', name: 'Hybrid Strength + Moto', totalWeeks: 4, category: 'hybrid', difficulty: 'intermediate',
  dossier: { creator: 'You', focus: 'Strength + moto', philosophy: '' }, progressionStyle: 'double', days,
  prescriptions: {
    mon: { 'Bench Press': { sets: 4, reps: '5', restSec: 150, targetRirMin: 1, targetRirMax: 2 }, 'Pull-Up': { sets: 3, reps: '6-8', restSec: 90 } },
    tue: { 'Back Squat': { sets: 4, reps: '6', restSec: 180 } }, thu: { 'Pull-Up': { sets: 4, reps: '8-10', restSec: 90 } },
    fri: { 'Romanian Deadlift': { sets: 3, reps: '8-10', restSec: 150 } },
  },
  weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((w) => [String(w), { sets: 3, reps: '8-10', intensityLabel: w === 4 ? 'Deload week' : (w < 3 ? 'Build' : 'Intensify'), ...(w === 4 ? { deload: true } : {}) }])),
};
function fixture(theme = 'dark', { long = false, empty = false } = {}) {
  const state = buildSyntheticAthleteState({ theme });
  if (empty) {
    state.activeProgramId = 'hybrid_engine';
    state.activeActivationId = 'act_empty';
    state.activations = [{ id: 'act_empty', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: '2026-11-23T08:00:00+11:00' }];
    state.customPrograms = [];
    state.programLibrary = { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} };
    return state;
  }
  const program = JSON.parse(JSON.stringify(PROGRAM));
  if (long) {
    program.name = 'Hybrid Strength, Motocross Conditioning and Long Endurance Build for Shift-Work Athletes';
    program.days.wed.title = 'Wednesday F45-style metabolic conditioning and sled intervals';
    program.days.thu.title = 'Upper B hypertrophy with long pull-up and overhead press focus';
  }
  state.activeProgramId = program.id;
  state.activeActivationId = 'act_p3';
  state.currentWeek = '2';
  state.weekStartedAt = WEEK2;
  state.customPrograms = [program];
  state.activations = [{ id: 'act_p3', programId: program.id, startWeek: 1, status: 'active', startedAt: `${START}T08:00:00+11:00`, startDate: START }];
  state.weeks = {
    '1': {
      activationId: 'act_p3', programId: program.id, weekStart: START,
      dates: { mon: '2026-11-23', tue: '2026-11-24' },
      lifts: { mon: { 'Bench Press': [{ w: '85', r: '5', c: true }, { w: '85', r: '5', c: true }] }, tue: { 'Back Squat': [{ w: '105', r: '6', c: true }] } },
      liftOrder: { mon: ['Bench Press'], tue: ['Back Squat'] }, liftMeta: {}, runs: {}, runSessions: {},
      notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: { mon: { time: '55:00' } }, sessionStatus: { mon: 'finished', tue: 'finished' },
    },
    '2': {
      activationId: 'act_p3', programId: program.id, weekStart: WEEK2,
      dates: {}, lifts: {}, liftOrder: {}, liftMeta: {}, runs: {}, runSessions: {},
      notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {}, sessionStatus: {}, sessionSummary: {},
    },
  };
  state.weekSchedule = {};
  state.weekScheduleMeta = {};
  state.weekScheduleExtras = {};
  state.planRevisions = {};
  state.programLibrary = { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} };
  return state;
}

const runtime = await resolveChromium();
if (!runtime) { console.error('No Chromium available'); process.exit(1); }
const browser = await runtime.chromium.launch({ headless: true, executablePath: runtime.executablePath, args: ['--no-sandbox'] });

async function capture(name, { width = 390, height = 900, theme = 'dark', long = false, empty = false, zoom = false, before } = {}) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(fixture(theme, { long, empty }))]);
  await context.addInitScript(pinClock, Date.parse('2026-11-30T09:00:00+11:00'));
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await page.locator('button', { hasText: 'NOT YET' }).click({ timeout: 400 }).catch(() => {});
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  if (before) await before(page);
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log('captured', name);
  await context.close();
}

const gotoPlans = async (page) => {
  await page.click('.bottom-nav [data-target="program"]');
  await page.waitForSelector('#plansOverview .plans-ov');
};
const gotoCalendar = async (page) => {
  await gotoPlans(page);
  await page.click('#plansOverview [data-action="open-plans-calendar"]');
  await page.waitForSelector('.plans-cal__day');
};
const gotoDetail = async (page) => {
  await gotoPlans(page);
  await page.click('#plansOverview [data-action="open-program-detail"]');
  await page.waitForSelector('.studio-detail-analytics');
};
const gotoBuilderDay = async (page) => {
  await gotoPlans(page);
  await page.click('#activeProgBanner [data-action="open-builder"]');
  await page.waitForSelector('.program-editor__day-tile');
  await page.click('[data-action="b-select-day"][data-day="wed"]');
  await page.waitForSelector('.program-editor__activity');
  await page.evaluate(() => { const d = document.querySelector('.program-editor__activity'); if (d) d.open = true; });
};
const gotoBuilderAnalysis = async (page) => {
  await gotoPlans(page);
  await page.click('#activeProgBanner [data-action="open-builder"]');
  await page.waitForSelector('.program-editor__day-tile');
  await page.click('[data-action="b-section"][data-section="analysis"]');
  await page.waitForSelector('.program-editor__analysis');
};

await capture('plans-home-390-light.png', { theme: 'light', before: gotoPlans });
await capture('plans-home-390-dark.png', { theme: 'dark', before: gotoPlans });
await capture('plans-home-320-dark.png', { width: 320, theme: 'dark', before: gotoPlans });
await capture('plans-home-412-light.png', { width: 412, theme: 'light', before: gotoPlans });
await capture('plans-home-390-dark-200.png', { theme: 'dark', zoom: true, before: gotoPlans });
await capture('plans-calendar-390-light.png', { theme: 'light', before: gotoCalendar });
await capture('plans-calendar-390-dark.png', { theme: 'dark', before: gotoCalendar });
await capture('plans-calendar-320-dark.png', { width: 320, theme: 'dark', before: gotoCalendar });
await capture('plans-calendar-390-dark-200.png', { theme: 'dark', zoom: true, before: gotoCalendar });
await capture('plans-builder-day-390-dark.png', { theme: 'dark', before: gotoBuilderDay });
await capture('plans-builder-day-360-light.png', { width: 360, theme: 'light', before: gotoBuilderDay });
await capture('plans-builder-analysis-390-light.png', { theme: 'light', before: gotoBuilderAnalysis });
await capture('plans-builder-target-390-dark.png', {
  theme: 'dark',
  before: async (page) => {
    await gotoPlans(page);
    await page.click('#activeProgBanner [data-action="open-builder"]');
    await page.waitForSelector('.program-editor__day-tile');
    await page.click('[data-action="b-select-day"][data-day="mon"]');
    await page.waitForSelector('.program-editor__target');
    await page.click('.program-editor__target[data-i="0"]');
    await page.waitForSelector('#builderTargetSheet.active');
  },
});
await capture('plans-analytics-390-dark.png', { theme: 'dark', before: gotoDetail });
await capture('plans-long-names-360-light.png', { width: 360, theme: 'light', long: true, before: gotoPlans });
await capture('plans-long-names-calendar-360-light.png', { width: 360, theme: 'light', long: true, before: gotoCalendar });
await capture('plans-empty-calendar-390-dark.png', { theme: 'dark', empty: true, before: async (page) => {
  await page.click('.bottom-nav [data-target="program"]');
  await page.waitForSelector('#plansHome');
  await page.evaluate(async () => {
    const state = await import('./js/state.js');
    state.appState.activeProgramId = '';
    const calendar = await import('./js/programs/calendar.js');
    calendar.openPlansCalendar();
  });
} });

await browser.close();
await new Promise((resolve) => server.close(resolve));
console.log('Plans 3.0 evidence captures complete.');
