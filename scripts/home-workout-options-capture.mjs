// =============================================================================
// HOME WORKOUT OPTIONS — rendered after captures
//
// Synthetic, deterministic Home fixture at the pinned 2026-08-03 morning. Runs
// the real app in Chromium and captures the inline Workout options group in its
// collapsed/expanded states, including 200% text and both Studio themes. The
// matching before images in the gallery were captured from the pre-fix base
// tree (0.15.0) using the same fixture and viewport matrix.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/home-workout-options');
const runtime = await resolveChromium();
if (!runtime) throw new Error('Chromium unavailable');
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const body = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const LIFTS = ['Barbell Romanian Deadlift', 'Barbell Full Squat', 'Nordic Hamstring Curl', 'Barbell Standing Calf Raise', 'Wheel Rollout', 'Hanging Leg Raise'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const TODAY = '2026-08-03';
const CLOCK = Date.parse('2026-08-03T09:00:00+10:00');
const TODAY_DAY = DAYS[new Date(`${TODAY}T12:00:00Z`).getUTCDay()];
const testProgram = {
  id: 'home_options_test', name: 'Upper / Lower — Muscle and Strength', totalWeeks: 1,
  days: Object.fromEntries(DAYS.map((day) => [day, day === TODAY_DAY
    ? { title: 'Lower B - Posterior Chain', lifts: [...LIFTS], runs: 'Rest', desc: '' }
    : { title: 'Rest', lifts: [], runs: 'Rest', desc: '' }])),
  prescriptions: { [TODAY_DAY]: Object.fromEntries(LIFTS.map((name, i) => [name, { sets: i === 0 ? 4 : i === 1 ? 3 : 2, reps: i === 0 ? 12 : i === 1 ? 10 : i === 2 ? 8 : 20 }])) },
  weeklyVolModifiers: { '1': { sets: 2, reps: 8, intensityLabel: 'Working Sets' } },
};
function fixture(theme) {
  return {
    schemaVersion: 5, currentWeek: '1', activeProgramId: testProgram.id, activeActivationId: 'act_home_opts',
    weekStartedAt: new Date(CLOCK).toISOString(),
    activations: [{ id: 'act_home_opts', programId: testProgram.id, startWeek: 1, status: 'active', startedAt: new Date(CLOCK).toISOString() }],
    settings: {
      sex: 'male', name: 'Alex', theme, onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    },
    customPrograms: [testProgram],
    weeks: {
      '1': {
        activationId: 'act_home_opts', programId: testProgram.id, dates: {}, sessionStatus: {}, sessionSummary: {},
        lifts: { [TODAY_DAY]: Object.fromEntries(LIFTS.map((name) => [name, [{ w: '', r: '8', c: false }, { w: '', r: '8', c: false }]])) },
        liftOrder: {}, liftMeta: { [TODAY_DAY]: {} }, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
      },
    },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0 }, loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: { connected: true, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
await mkdir(OUT, { recursive: true });
try {
  for (const cfg of [
    { width: 412, height: 1000, theme: 'dark', scale: 1, open: false, file: 'after-412-dark-collapsed.png' },
    { width: 412, height: 1000, theme: 'dark', scale: 1, open: true, file: 'after-412-dark-expanded.png' },
    { width: 390, height: 1000, theme: 'light', scale: 1, open: true, file: 'after-390-light-expanded.png' },
    { width: 320, height: 1100, theme: 'dark', scale: 2, open: true, file: 'after-320-dark-200-expanded.png' },
    { width: 412, height: 1200, theme: 'dark', scale: 2, open: true, file: 'after-412-dark-200-expanded.png' },
    { width: 412, height: 1200, theme: 'light', scale: 2, open: true, file: 'after-412-light-200-expanded.png' },
  ]) {
    const context = await createBrowserContext(browser, {
      viewport: { width: cfg.width, height: cfg.height }, timezoneId: 'Australia/Sydney', colorScheme: cfg.theme,
    });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
      [STORAGE_KEY, JSON.stringify(fixture(cfg.theme))]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeTodayCard .today-card', { timeout: 15000 });
    if (cfg.scale !== 1) await page.addStyleTag({ content: `html { font-size: ${cfg.scale * 100}% !important; }` });
    await page.waitForTimeout(320);
    await page.locator('#homeTodayCard [data-action="workout-options"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(100);
    if (cfg.open) {
      await page.click('#homeTodayCard [data-action="workout-options"]');
      await page.waitForTimeout(260);
    }
    await page.screenshot({ path: path.join(OUT, cfg.file) });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log('home workout options captures written to', OUT);
