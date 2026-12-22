// =============================================================================
// MANDATORY SEX SELECTION SCREENSHOT CAPTURE (documentation evidence)
//
//   node scripts/mandatory-sex-capture.mjs
//
// Renders the real app bundle with deterministic fictional data only. No real
// athlete data, accounts or network services are used.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, 'docs/screenshots/mandatory-sex');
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

function seed(theme, sex) {
  return {
    schemaVersion: 19, unitBasis: 'kg', currentWeek: '1', activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_capture', weekStartedAt: '2026-11-23',
    activations: [{ id: 'act_capture', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: new Date(CLOCK).toISOString() }],
    settings: {
      name: 'Alex Morgan', sex, theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
      measurementUnit: 'cm', weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid',
      fitnessLevel: 'intermediate', weightGoal: 'cut', targetWeight: 76, rateGoal: -0.25,
      heightCm: 178, birthDate: '1990-04-12', reducedMotion: 'system', textSize: 'default',
      haptics: true, hybridTraining: true, modules: { running: true, fasting: true, health: true, recovery: true },
      equipmentProfiles: [], activeEquipmentProfileId: null, restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
    },
    weeks: {
      '1': {
        activationId: 'act_capture', programId: 'hybrid_engine', dates: { mon: '2026-11-23' },
        lifts: { mon: { 'Barbell Bench Press': [{ w: '80', r: '5', c: true }] } },
        runs: {}, runSessions: {}, sessionStatus: { mon: 'finished' }, sessionSummary: {},
        liftOrder: { mon: ['Barbell Bench Press'] }, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: { mon: { time: '50' } },
      },
    },
    bodyWeightLog: [{ date: '2026-11-02', weight: 80 }, { date: '2026-11-23', weight: 78.4 }],
    bodyMeasurements: [{ date: '2026-11-23', waist: 82 }], wellnessLog: [], progressPhotos: [],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [], weekSchedule: {}, prGoals: {},
    fastingSession: { active: false, history: [], goal: 16 },
  };
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath });

async function captureOnboarding({ width = 390, height = 844, theme = 'dark', text200 = false, error = false, name }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: TZ, colorScheme: theme, reducedMotion: 'reduce',
  });
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#onboardingOverlay.active');
  await page.click('[data-action="ob-start-new"]');
  await page.waitForSelector('#obNewProfileSetup');
  if (theme === 'light') await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.fill('#obName', 'Alex Morgan');
  if (text200) await page.addStyleTag({ content: 'html{font-size:32px!important;}' });
  if (error) {
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#obSexError:not([hidden])');
    await page.evaluate(() => { document.getElementById('ob-step-1')?.scrollTo(0, 0); });
  } else {
    await page.click('[data-action="ob-sex"][data-sex="female"]');
    if (text200) await page.click('#ob-step-1 [data-action="ob-next"]').catch(() => {});
  }
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, name) });
  await context.close();
}

async function captureGate({ width = 390, height = 844, theme = 'dark', text200 = false, selected = false, name }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: TZ, colorScheme: theme, reducedMotion: 'reduce',
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(seed(theme, 'other'))]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#sexGate.active');
  if (text200) await page.addStyleTag({ content: 'html{font-size:32px!important;}' });
  if (selected) await page.click('#sexGate [data-action="sex-gate-choice"][data-sex="female"]');
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(OUT, name) });
  await context.close();
}

async function captureProfile({ theme = 'dark', name }) {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: theme, reducedMotion: 'reduce',
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(seed(theme, 'female'))]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-home.active');
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="athlete"]');
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-profile"]');
  await page.click('#settingsPageHost [data-action="open-settings-profile"]');
  await page.waitForSelector('#settingsProfilePanel.active');
  await page.locator('#settingsProfilePanel [data-setting-key="sex"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, name) });
  await context.close();
}

try {
  await captureOnboarding({ theme: 'dark', name: 'onboarding-sex-390-dark.png' });
  await captureOnboarding({ theme: 'light', name: 'onboarding-sex-390-light.png' });
  await captureOnboarding({ width: 320, theme: 'dark', text200: true, error: true, name: 'onboarding-sex-error-320-dark-200.png' });
  await captureGate({ theme: 'dark', name: 'gate-390-dark.png' });
  await captureGate({ theme: 'light', name: 'gate-390-light.png' });
  await captureGate({ width: 412, theme: 'dark', selected: true, name: 'gate-selected-412-dark.png' });
  await captureGate({ width: 320, theme: 'light', text200: true, name: 'gate-320-light-200.png' });
  await captureProfile({ theme: 'dark', name: 'profile-sex-390-dark.png' });
  await captureProfile({ theme: 'light', name: 'profile-sex-390-light.png' });
  console.log(`Captured mandatory-sex screenshots in ${path.relative(ROOT, OUT)}`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
