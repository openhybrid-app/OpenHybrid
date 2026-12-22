// =============================================================================
// W2 FEEDBACK CLARITY CAPTURE — documentation aid, not a product check.
//
//   node scripts/w2-feedback-capture.mjs --out=docs/screenshots/w2-feedback-clarity/before
//   node scripts/w2-feedback-capture.mjs --out=docs/screenshots/w2-feedback-clarity/after
//
// `--root=<dir>` serves another checkout (for a before/after pair). The fixture
// is deterministic and synthetic: one elevated HRV signal, one self-reported
// sleep check-in, and a single weigh-in. No real athlete data is used.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootArg = process.argv.find((arg) => arg.startsWith('--root='));
const ROOT = rootArg ? path.resolve(rootArg.slice('--root='.length)) : SCRIPT_ROOT;
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = path.resolve(process.cwd(), outArg ? outArg.slice('--out='.length) : 'docs/screenshots/w2-feedback-clarity/capture');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const runtime = await resolveChromium();
if (!runtime) { console.error('w2 capture: no Chromium available'); process.exit(1); }
const { chromium, executablePath } = runtime;

const TODAY = '2026-11-19';
const MODES = [
  { width: 390, theme: 'light', scale: 1 },
  { width: 390, theme: 'dark', scale: 1 },
  { width: 320, theme: 'light', scale: 2 },
];

const baseState = (theme) => ({
  schemaVersion: 18, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_w2_capture',
  settings: { sex: 'male',
    name: 'W2 Athlete', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
    weekStartDay: 'mon', onboardingComplete: true,
    modules: { running: true, fasting: true, health: true, recovery: true },
  },
  weeks: { '1': { activationId: 'act_w2_capture', programId: 'hybrid_engine', dates: {}, lifts: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {}, liftOrder: {}, liftMeta: {}, sessionStatus: {}, sessionSummary: {} } },
  wellnessLog: [], bodyWeightLog: [], bodyMeasurements: [],
  healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  loadMetrics: { atl: 0, ctl: 0 }, exerciseStats: {},
});

const heroState = (theme) => {
  const state = baseState(theme);
  // One wellness signal: the old Stats hero fell back to a score threshold and
  // said "Primed" while the ring and meta said "Limited signal".
  state.wellnessLog = [{ date: TODAY, sleep: 8, mood: 5, soreness: 1 }];
  return state;
};
const oneSleepState = (theme) => {
  const state = baseState(theme);
  state.wellnessLog = [{ date: TODAY, sleep: 7.5, mood: 4, soreness: 2 }];
  return state;
};

const openWellness = async (page) => {
  await page.evaluate(() => {
    const cta = document.createElement('button');
    cta.setAttribute('data-action', 'open-analytics');
    cta.setAttribute('data-context', 'recovery-score');
    cta.style.display = 'none';
    document.body.appendChild(cta);
    cta.click();
    cta.remove();
  });
  await page.waitForSelector('#analytics-recovery.active', { timeout: 15000 });
  await page.waitForSelector('#wellnessFormSection .rec-wellness', { timeout: 5000 }).catch(() => {});
  if (!(await page.locator('#wellnessSaveBtn').count()) && !(await page.locator('#wellnessEditBtn').count())) {
    await page.click('#analytics-recovery [data-an-tab="stats"]').catch(() => {});
    await page.waitForSelector('#wellnessSaveBtn, #wellnessEditBtn', { timeout: 5000 });
  }
};

const openWeighIn = async (page) => {
  await page.evaluate(() => {
    const btn = document.createElement('button');
    btn.setAttribute('data-action', 'open-bw-sheet');
    btn.style.display = 'none';
    document.body.appendChild(btn);
    btn.click();
    btn.remove();
  });
  await page.waitForSelector('#bwSheet.active');
};

const readHero = () => {
  const dashboard = document.getElementById('readinessDashboard');
  return {
    status: dashboard?.querySelector('.rec-hero__status')?.textContent?.trim() || '',
    metas: [...(dashboard?.querySelectorAll('.rec-hero__meta') || [])].map((node) => node.textContent.trim()),
    ring: document.getElementById('readinessRingContainer')?.getAttribute('aria-label') || '',
    height: document.getElementById('readinessDashboard')?.getBoundingClientRect().height || 0,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
};

const readSleep = () => {
  const section = document.getElementById('sleepTrendSection');
  const chart = document.getElementById('sleepTrendChart');
  return {
    label: section?.querySelector('.rec-panel__label')?.textContent?.trim() || '',
    value: section?.querySelector('.rec-panel__value')?.textContent?.trim() || '',
    text: chart?.textContent?.replace(/\s+/g, ' ').trim() || '',
    svg: !!chart?.querySelector('svg'),
    height: section?.getBoundingClientRect().height || 0,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
};

const readToast = () => {
  const toast = document.getElementById('sysToast');
  return toast && toast.classList.contains('show') ? toast.textContent.trim() : '';
};

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const evidence = [];
const run = async ({ id, mode, state, prepare, scroll, read, after }) => {
  const context = await createBrowserContext(browser, { viewport: { width: mode.width, height: 900 }, timezoneId: 'Australia/Sydney', colorScheme: mode.theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(state(mode.theme))]);
  await context.addInitScript(pinClock, Date.parse(`${TODAY}T09:00:00+11:00`));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'networkidle' });
  await prepare(page);
  // This synthetic HRV fixture also triggers the real Hybrid Score milestone
  // overlay; dismiss it so the evidence shows the screen underneath.
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(1600);
  if (mode.scale === 2) {
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    await page.waitForTimeout(300);
  }
  if (after) await after(page);
  if (scroll) {
    await page.evaluate((selector) => document.querySelector(selector)?.scrollIntoView({ block: 'center' }), scroll);
  }
  await page.waitForTimeout(350);
  const suffix = `${mode.width}-${mode.theme}${mode.scale === 2 ? '-200' : ''}`;
  const record = { id, ...mode, errors, state: read ? await page.evaluate(read) : null };
  await page.screenshot({ path: path.join(OUT, `${id}-${suffix}.png`) });
  evidence.push(record);
  await context.close();
};

try {
  for (const mode of MODES) {
    await run({ id: 'hero', mode, state: heroState, prepare: openWellness, scroll: '#readinessDashboard', read: readHero });
    await run({ id: 'sleep-one', mode, state: oneSleepState, prepare: openWellness, scroll: '#sleepTrendSection', read: readSleep });
    await run({ id: 'sleep-none', mode, state: baseState, prepare: openWellness, scroll: '#sleepTrendSection', read: readSleep });
  }
  for (const mode of MODES.filter((entry) => entry.scale === 1)) {
    await run({
      id: 'weighin-toast',
      mode,
      state: baseState,
      prepare: async (page) => {
        await openWeighIn(page);
        await page.fill('#bwSheetWeight', '80.5');
        await page.click('[data-action="save-bw-sheet"]');
        await page.waitForFunction(() => !document.getElementById('bwSheet')?.classList.contains('active'));
        await page.waitForTimeout(120);
      },
      read: readToast,
    });
  }
} finally {
  await browser.close();
  server.close();
}
await writeFile(path.join(OUT, 'geometry.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`W2 capture written to ${OUT}`);
