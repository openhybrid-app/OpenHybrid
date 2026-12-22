// =============================================================================
// INSTALLED VERSION SCREENSHOT CAPTURE (documentation evidence)
//
//   node scripts/versioning-capture.mjs
//
// Renders the real Settings → App & support installed-version panel and About
// row with deterministic fictional data only.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, 'docs/screenshots/versioning');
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

function seed(theme) {
  return {
    schemaVersion: 19, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_capture',
    weekStartedAt: '2026-11-23',
    settings: {
      sex: 'male',
      name: 'Alex Morgan', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate',
      reducedMotion: 'system', textSize: 'default', modules: { running: true, fasting: true, health: true, recovery: true },
      equipmentProfiles: [], activeEquipmentProfileId: null, restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
    },
    weeks: { '1': { activationId: 'act_capture', dates: { mon: '2026-11-23' }, lifts: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {}, bodyWeight: {} } },
    bodyWeightLog: [{ date: '2026-11-23', weight: 78.4 }], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [], weekSchedule: {}, prGoals: {},
    fastingSession: { active: false, history: [], goal: 16 },
  };
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath });

async function capture({ width = 390, height = 844, theme = 'dark', text200 = false, leaf = null, name }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: TZ, colorScheme: theme, reducedMotion: 'reduce',
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(seed(theme))]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekStrip');
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  await page.waitForSelector('#settingsPageHost .s-home');
  await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="app-support"]');
  await page.waitForSelector('#settingsInstalledVersionTitle');
  if (leaf) {
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="about"]');
    await page.waitForSelector('#settingsPageHost .s-page[aria-label="About"]');
  }
  if (text200) await page.addStyleTag({ content: 'html{font-size:32px!important;}' });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, name) });
  await context.close();
}

try {
  await capture({ theme: 'dark', name: 'app-support-390-dark.png' });
  await capture({ theme: 'light', name: 'app-support-390-light.png' });
  await capture({ width: 320, height: 1120, theme: 'light', text200: true, name: 'app-support-320-light-200.png' });
  await capture({ width: 390, theme: 'dark', leaf: 'about', name: 'about-installed-version-390-dark.png' });
  console.log(`Captured versioning screenshots in ${path.relative(ROOT, OUT)}`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
