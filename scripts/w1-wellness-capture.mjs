// =============================================================================
// W1 WELLNESS CHECK-IN CAPTURE — documentation aid, not a product check.
//
//   node scripts/w1-wellness-capture.mjs --out=docs/screenshots/w1-wellness-checkin/before
//
// Renders today's completed check-in with the deterministic fixture at
// 320/390/412 in Light and Studio dark, plus 320/390 at 200% text. The after
// capture also opens Edit. No real athlete data is used.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = path.resolve(ROOT, outArg ? outArg.slice('--out='.length) : 'docs/screenshots/w1-wellness-checkin/capture');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const body = await readFile(path.resolve(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const runtime = await resolveChromium();
if (!runtime) { console.error('w1 capture: no Chromium available'); process.exit(1); }
const { chromium, executablePath } = runtime;

const TODAY = '2026-11-19';
const MODES = [
  { theme: 'light', width: 320, scale: 1 },
  { theme: 'light', width: 390, scale: 1 },
  { theme: 'light', width: 412, scale: 1 },
  { theme: 'dark', width: 320, scale: 1 },
  { theme: 'dark', width: 390, scale: 1 },
  { theme: 'dark', width: 412, scale: 1 },
  { theme: 'light', width: 320, scale: 2 },
  { theme: 'light', width: 390, scale: 2 },
  { theme: 'dark', width: 320, scale: 2 },
  { theme: 'dark', width: 390, scale: 2 },
];

const stateFor = (theme) => ({
  schemaVersion: 18, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_w1_capture',
  settings: { sex: 'male',
    name: 'Wellness Athlete', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
    weekStartDay: 'mon', onboardingComplete: true,
    modules: { running: true, fasting: true, health: true, recovery: true },
  },
  weeks: { '1': { activationId: 'act_w1_capture', programId: 'hybrid_engine', dates: {}, lifts: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {}, liftOrder: {}, liftMeta: {}, sessionStatus: {}, sessionSummary: {} } },
  wellnessLog: [{ date: TODAY, sleep: 7.5, mood: 4, soreness: 2 }],
  bodyWeightLog: [], bodyMeasurements: [],
  healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  loadMetrics: { atl: 0, ctl: 0 }, exerciseStats: {},
});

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

const read = () => {
  const rows = [...document.querySelectorAll('#wellnessFormSection .rec-wellness__observation')].map((row) => ({
    label: row.querySelector('dt')?.textContent?.trim() || '',
    value: row.querySelector('dd')?.textContent?.trim() || '',
  }));
  const edit = document.getElementById('wellnessEditBtn');
  const section = document.getElementById('wellnessFormSection');
  return {
    saved: !!document.querySelector('#wellnessFormSection .rec-wellness--saved'),
    form: !!document.getElementById('wellnessSaveBtn'),
    edit: !!edit,
    rows,
    status: document.getElementById('wellnessFormStatus')?.textContent?.trim() || '',
    editHeight: edit?.getBoundingClientRect().height || 0,
    sectionHeight: section?.getBoundingClientRect().height || 0,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
};

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const evidence = [];
try {
  for (const mode of MODES) {
    const context = await createBrowserContext(browser, { viewport: { width: mode.width, height: 900 }, timezoneId: 'Australia/Sydney', colorScheme: mode.theme });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(stateFor(mode.theme))]);
    await context.addInitScript(pinClock, Date.parse(`${TODAY}T09:00:00+11:00`));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(base, { waitUntil: 'networkidle' });
    await openWellness(page);
    if (mode.scale === 2) {
      await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      await page.waitForTimeout(300);
    }
    await page.waitForTimeout(350);
    await page.evaluate(() => document.getElementById('wellnessFormSection')?.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(250);
    const suffix = `${mode.theme}-${mode.width}${mode.scale === 2 ? '-200' : ''}`;
    const record = { ...mode, errors, saved: await page.evaluate(read) };
    await page.screenshot({ path: path.join(OUT, `wellness-saved-${suffix}.png`) });
    if (await page.locator('#wellnessEditBtn').count()) {
      await page.click('#wellnessEditBtn');
      await page.waitForSelector('#wellnessSleepInput');
      await page.waitForTimeout(250);
      await page.evaluate(() => document.getElementById('wellnessFormSection')?.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(200);
      record.edit = await page.evaluate(read);
      await page.screenshot({ path: path.join(OUT, `wellness-edit-${suffix}.png`) });
    }
    evidence.push(record);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
await writeFile(path.join(OUT, 'geometry.json'), `${JSON.stringify(evidence)}\n`);
console.log(`W1 capture written to ${OUT}`);
