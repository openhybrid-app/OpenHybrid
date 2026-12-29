// =============================================================================
// OpenHybrid 0.42 — production Athlete Dashboard screenshot gallery capture
// -----------------------------------------------------------------------------
// Synthetic fixtures only. Writes real production renders into
// docs/design/athlete-dashboard-0.42/phase-b/previews/ for visual review against
// the approved A.3.1 preview baseline. Never touches device/browser profile
// data outside the ephemeral test context.
//
//   node scripts/athlete-dashboard-042-production-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { defaultStudio3Prefs } from '../js/theme/tokens.studio3.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b/previews');
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse(`${PREVIEW_TODAY}T10:00:00+11:00`);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

function seed({ scenario = 'experienced', experience = 'next', mode = 'dark', width = 390, height = 844 } = {}) {
  const state = buildA2State(scenario);
  state.schemaVersion = 24;
  state.settings = state.settings || {};
  state.settings.onboardingComplete = true;
  state.settings.sex = state.settings.sex || 'male';
  state.settings.name = state.settings.name || 'Alex';
  state.weeks = state.weeks || {};
  state.prGoals = state.prGoals || {};
  const ui = state.settings.ui || {};
  state.settings.ui = experience === 'next' ? { ...ui, dashboard: { ...(ui.dashboard || {}), experience: 'next' } } : ui;
  if (mode) {
    const prefs = defaultStudio3Prefs();
    state.settings.studio3 = { ...prefs, appearance: { ...prefs.appearance, mode } };
    state.settings.theme = mode === 'light' ? 'light' : 'dark';
  }
  return state;
}

const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const body = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const runtime = await resolveChromium();
if (!runtime) { server.close(); process.exit(0); }
const browser = await runtime.chromium.launch({ headless: true, executablePath: runtime.executablePath });
await mkdir(OUT, { recursive: true });

async function capture(name, opts, steps) {
  const state = seed(opts);
  const width = opts.width || 390; const height = opts.height || 844;
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: TZ, colorScheme: opts.mode === 'light' ? 'light' : 'dark' });
  await context.addInitScript(({ seed, key }) => { try { localStorage.setItem(key, JSON.stringify(seed)); } catch { /* isolated */ } }, { seed: state, key: STORAGE_KEY });
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-home.active', { timeout: 15000 });
  await page.waitForTimeout(350);
  if (steps) await steps(page);
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  await context.close();
  console.log(`captured ${name}`);
}

try {
  await capture('classic-home-390.png', { experience: 'classic', width: 390, height: 844 });
  await capture('next-home-390-dark.png', { width: 390, height: 844, mode: 'dark' });
  await capture('next-home-412-light.png', { width: 412, height: 915, mode: 'light' });
  await capture('next-home-390-black.png', { width: 390, height: 844, mode: 'black' });
  await capture('next-home-1440-dark.png', { width: 1440, height: 900, mode: 'dark' });
  await capture('next-home-empty-390.png', { scenario: 'empty', width: 390, height: 844, mode: 'dark' });
  await capture('next-home-200text-390.png', { width: 390, height: 844, mode: 'dark' }, async (page) => {
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  });
  await capture('next-analytics-overview-390.png', { width: 390, height: 844, mode: 'dark' }, async (page) => {
    await page.locator('.bottom-nav [data-target="analytics"]').click(); await page.waitForSelector('.dsh-analytics'); await page.waitForTimeout(500);
  });
  await capture('next-analytics-strength-390.png', { width: 390, height: 844, mode: 'dark' }, async (page) => {
    await page.locator('.bottom-nav [data-target="analytics"]').click(); await page.waitForSelector('.dsh-analytics'); await page.waitForTimeout(300);
    await page.locator('[data-dsh-action="area"][data-area="strength"]').click(); await page.waitForTimeout(500);
  });
  await capture('next-analytics-load-1440.png', { width: 1440, height: 900, mode: 'light' }, async (page) => {
    await page.locator('.bottom-nav [data-target="analytics"]').click(); await page.waitForSelector('.dsh-analytics'); await page.waitForTimeout(300);
    await page.locator('[data-dsh-action="area"][data-area="load"]').click(); await page.waitForTimeout(500);
  });
  await capture('next-personalise-1440.png', { width: 1440, height: 900, mode: 'dark' }, async (page) => {
    await page.locator('[data-dsh-action="open-customise"]').first().click(); await page.waitForSelector('#dshDialog[open]'); await page.waitForTimeout(250);
  });
} finally {
  await browser.close();
  server.close();
}
