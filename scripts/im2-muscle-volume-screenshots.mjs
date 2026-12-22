// =============================================================================
// IM2 — MUSCLE VOLUME SCREENSHOTS
//
// Captures the selected-period ranked muscle list, optional body map and the
// current-week guide from the real Progress detail. Evidence utility only; the
// contract lives in muscle-load-browser-check.mjs.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = outArg ? outArg.slice('--out='.length) : path.join(ROOT, 'docs/screenshots/im2-muscle-volume');
await mkdir(OUT, { recursive: true });
const runtime = await resolveChromium();
if (!runtime) { console.error('im2 screenshots: no Chromium available'); process.exit(1); }
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TZ = 'Australia/Sydney';
const CLOCK = Date.parse('2026-11-19T09:00:00+11:00');
const set = (w, r) => ({ w, r, c: true });

function fixture(theme) {
  return {
    schemaVersion: 9, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_ml', weekStartedAt: '2026-11-16',
    activations: [{ id: 'act_ml', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: '2026-10-26' }],
    settings: { sex: 'male',
      name: 'Muscle Athlete', theme, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true,
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true }, bandWeights: { L: 10, M: 20, H: 30 },
      equipmentProfiles: [], musclePriorities: { chest: 'grow', quads: 'grow' },
    },
    customPrograms: [],
    weeks: {
      '1': {
        activationId: 'act_ml', programId: 'hybrid_engine',
        dates: { mon: '2026-11-16', tue: '2026-11-17' },
        lifts: {
          mon: {
            'Barbell Bench Press': [set('60', '8'), set('60', '8')],
            'Barbell Row': [set('50', '10'), set('50', '10')],
            'Lateral Raise': [set('8', '12')],
            'Barbell Curl': [set('20', '10')],
            'Standing Calf Raise': [set('60', '15')],
          },
          tue: {
            'Back Squat': [set('80', '5'), set('80', '5')],
            'Romanian Deadlift': [set('70', '8')],
            Plank: [{ c: true, mode: 'time', sec: '60' }],
            'Unknown Movement': [set('20', '10')],
          },
        },
        runs: {}, sessionStatus: {}, sessionSummary: {}, runSessions: {}, liftOrder: {}, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
      },
    },
    bodyWeightLog: [], wellnessLog: [], healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0, lastRecordedDate: null }, loadMetrics: { atl: 0, ctl: 0 },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openDetail({ width, theme, zoom = false, range = '3m' }) {
  const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, deviceScaleFactor: 2, timezoneId: TZ, colorScheme: theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture(theme))]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  if (zoom) await page.addStyleTag({ content: 'html{font-size:200%!important;}' });
  await page.click('.nav-item[data-target="analytics"]');
  await page.waitForSelector('#analytics-hub.active .pg-band');
  await page.click(`[data-pg-range="${range}"]`);
  await page.waitForTimeout(250);
  await page.click('#view-analytics [data-action="open-analytics"][data-context="muscle-load"]:visible');
  await page.waitForSelector('#analytics-muscle-load.active');
  await page.waitForTimeout(150);
  return { context, page };
}

try {
  for (const width of [320, 390, 412]) {
    for (const theme of ['light', 'dark']) {
      const { context, page } = await openDetail({ width, theme });
      await page.screenshot({ path: path.join(OUT, `after-muscle-load-${theme}-${width}.png`) });
      console.log(`after-muscle-load-${theme}-${width}`);
      await context.close();
    }
  }
  for (const [width, theme] of [[320, 'dark'], [390, 'light']]) {
    const { context, page } = await openDetail({ width, theme, zoom: true });
    await page.screenshot({ path: path.join(OUT, `after-muscle-load-${theme}-${width}-200.png`) });
    console.log(`after-muscle-load-${theme}-${width}-200`);
    await context.close();
  }
  {
    const { context, page } = await openDetail({ width: 390, theme: 'light' });
    await page.click('#muscleLoadBodyDetails summary');
    await page.waitForTimeout(200);
    await page.locator('#muscleLoadBodyDetails').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, 'after-muscle-load-body-light-390.png') });
    await context.close();
  }
  {
    const { context, page } = await openDetail({ width: 390, theme: 'light' });
    await page.click('#muscleWeekGuide summary');
    await page.waitForTimeout(200);
    await page.locator('#muscleWeekGuide').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, 'after-muscle-load-week-light-390.png') });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Screenshots written to ${OUT}`);
