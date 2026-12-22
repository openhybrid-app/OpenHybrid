// Home planned-workout disclosure captures — Show all exercises + Workout options.
// Synthetic fixture; opens the real app in Chromium and captures mobile sizes,
// both themes and 200% text. Usage: node scripts/home-disclosure-capture.mjs [--prefix=after] [--out=docs/screenshots/home-disclosure-consistency]
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const prefix = (args.find((arg) => arg.startsWith('--prefix=')) || '--prefix=after').split('=')[1] || 'after';
const outDir = (args.find((arg) => arg.startsWith('--out=')) || '--out=docs/screenshots/home-disclosure-consistency').split('=')[1];
const OUT = path.join(ROOT, outDir);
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
const LIFTS = ['Barbell Romanian Deadlift', 'Barbell Full Squat', 'Nordic Hamstring Curl', 'Barbell Standing Calf Raise', 'Wheel Rollout'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const TODAY = '2026-08-03';
const CLOCK = Date.parse('2026-08-03T09:00:00+10:00');
const TODAY_DAY = DAYS[new Date(`${TODAY}T12:00:00Z`).getUTCDay()];
const testProgram = {
  id: 'home_disclosure_test', name: 'Upper / Lower — Muscle and Strength', totalWeeks: 1,
  days: Object.fromEntries(DAYS.map((day) => [day, day === TODAY_DAY
    ? { title: 'Lower B - Posterior Chain', lifts: [...LIFTS], runs: 'Rest', desc: '' }
    : { title: 'Rest', lifts: [], runs: 'Rest', desc: '' }])),
  prescriptions: { [TODAY_DAY]: Object.fromEntries(LIFTS.map((name, i) => [name, { sets: i === 0 ? 4 : i === 1 ? 3 : 2, reps: i === 0 ? 12 : i === 1 ? 10 : i === 2 ? 8 : 20 }])) },
  weeklyVolModifiers: { '1': { sets: 2, reps: 8, intensityLabel: 'Working Sets' } },
};
function fixture(theme) {
  return {
    schemaVersion: 5, currentWeek: '1', activeProgramId: testProgram.id, activeActivationId: 'act_home_disclosure',
    weekStartedAt: new Date(CLOCK).toISOString(),
    activations: [{ id: 'act_home_disclosure', programId: testProgram.id, startWeek: 1, status: 'active', startedAt: new Date(CLOCK).toISOString() }],
    settings: {
      sex: 'male', name: 'Alex', theme, onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    },
    customPrograms: [testProgram],
    weeks: {
      '1': {
        activationId: 'act_home_disclosure', programId: testProgram.id, dates: {}, sessionStatus: {}, sessionSummary: {},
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
    { width: 390, height: 1000, theme: 'light', scale: 1, exercises: false, options: false, file: 'collapsed-390-light.png' },
    { width: 390, height: 1000, theme: 'light', scale: 1, exercises: true, options: false, file: 'exercises-expanded-390-light.png' },
    { width: 390, height: 1000, theme: 'light', scale: 1, exercises: false, options: true, file: 'options-expanded-390-light.png' },
    { width: 412, height: 1100, theme: 'dark', scale: 1, exercises: true, options: true, file: 'both-expanded-412-dark.png' },
    { width: 320, height: 1300, theme: 'dark', scale: 2, exercises: false, options: false, file: 'collapsed-320-dark-200.png' },
    { width: 320, height: 1400, theme: 'dark', scale: 2, exercises: true, options: true, file: 'both-expanded-320-dark-200.png' },
    { width: 390, height: 1000, theme: 'light', scale: 1, surface: 'train', exercises: false, options: false, file: 'train-collapsed-390-light.png' },
    { width: 390, height: 1000, theme: 'light', scale: 1, surface: 'train', exercises: true, options: false, file: 'train-expanded-390-light.png' },
    { width: 412, height: 1100, theme: 'dark', scale: 1, surface: 'train', exercises: true, options: false, file: 'train-expanded-412-dark.png' },
    { width: 320, height: 1300, theme: 'dark', scale: 2, surface: 'train', exercises: true, options: false, file: 'train-expanded-320-dark-200.png' },
  ]) {
    const surface = cfg.surface === 'train' ? 'train' : 'home';
    const rootSelector = surface === 'train' ? '#trainLanding' : '#homeTodayCard';
    const context = await createBrowserContext(browser, {
      viewport: { width: cfg.width, height: cfg.height }, timezoneId: 'Australia/Sydney', colorScheme: cfg.theme,
    });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
      [STORAGE_KEY, JSON.stringify(fixture(cfg.theme))]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeTodayCard .today-card', { timeout: 15000 });
    if (surface === 'train') {
      await page.locator('.nav-item[data-target="workout"]').click();
      await page.waitForSelector('#trainLanding .today-card', { timeout: 15000 });
      await page.waitForTimeout(300);
    }
    if (cfg.scale !== 1) await page.addStyleTag({ content: `html { font-size: ${cfg.scale * 100}% !important; }` });
    await page.waitForTimeout(300);
    if (cfg.exercises) {
      await page.click(`${rootSelector} [data-action="toggle-today-card"]`);
      await page.waitForTimeout(280);
    }
    if (cfg.options) {
      const options = page.locator(`${rootSelector} [data-action="workout-options"]`);
      await options.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(80);
      await options.click();
      await page.waitForTimeout(280);
    }
    if (cfg.scale !== 1 && !cfg.options) {
      await page.locator(`${rootSelector} [data-action="toggle-today-card"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(100);
    }
    const metrics = await page.evaluate((rootSel) => {
      const card = document.querySelector(rootSel);
      const show = card?.querySelector('[data-action="toggle-today-card"]');
      const options = card?.querySelector('[data-action="workout-options"]');
      const showSvg = show?.querySelector('svg');
      const optionsSvg = options?.querySelector('svg');
      const rect = (el) => { const r = el?.getBoundingClientRect(); return r ? { left: Math.round(r.left * 100) / 100, right: Math.round(r.right * 100) / 100, top: Math.round(r.top * 100) / 100, bottom: Math.round(r.bottom * 100) / 100, width: Math.round(r.width * 100) / 100, height: Math.round(r.height * 100) / 100 } : null; };
      const rShow = rect(show); const rOptions = rect(options);
      const rShowSvg = rect(showSvg); const rOptionsSvg = rect(optionsSvg);
      const style = (el) => { if (!el) return null; const cs = getComputedStyle(el); return { paddingTop: cs.paddingTop, paddingRight: cs.paddingRight, paddingBottom: cs.paddingBottom, paddingLeft: cs.paddingLeft, fontSize: cs.fontSize, fontWeight: cs.fontWeight, minHeight: cs.minBlockSize || cs.minHeight }; };
      const optionsExpanded = options?.getAttribute('aria-expanded') ?? null;
      const exerciseExpanded = show?.getAttribute('aria-expanded') ?? null;
      const expandedChevron = (svg) => svg ? getComputedStyle(svg).transform : '';
      return {
        exercises: rShow,
        options: rOptions,
        exerciseChevron: rShowSvg,
        optionsChevron: rOptionsSvg,
        rightDelta: rShowSvg && rOptionsSvg ? Math.round((rShowSvg.right - rOptionsSvg.right) * 100) / 100 : null,
        iconDelta: rShowSvg && rOptionsSvg ? { w: rShowSvg.width - rOptionsSvg.width, h: rShowSvg.height - rOptionsSvg.height } : null,
        heightDelta: rShow && rOptions ? rShow.height - rOptions.height : null,
        styleShow: style(show),
        styleOptions: style(options),
        exerciseExpanded,
        optionsExpanded,
        exerciseTransform: expandedChevron(showSvg),
        optionsTransform: expandedChevron(optionsSvg),
        exercisePanelVisible: card?.querySelectorAll('.today-card__preview-row').length || 0,
        optionsPanelHidden: options ? !!document.getElementById('homeWorkoutOptions')?.hidden : null,
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    }, rootSelector);
    console.log(`${cfg.file}:`, JSON.stringify(metrics), errors.length ? `ERRORS=${errors.join(' | ')}` : '');
    await page.screenshot({ path: path.join(OUT, `${prefix}-${cfg.file}`) });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log('home disclosure captures written to', OUT);
