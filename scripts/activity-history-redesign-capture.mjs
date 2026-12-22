// Before/after evidence capture for the activity-detail redesign.
//
// Runs against the real app with the deterministic synthetic FIT fixtures:
//   node scripts/activity-history-redesign-capture.mjs --out=<dir>
// Captures F45 standalone/attached, functional, strength, running, cycling and
// motocross detail screens (dark/light, 320/412, 200% text), chart inspection
// and fullscreen states, and actual share-card PNGs. The same script/fixtures
// are run before and after the redesign so the comparison is like-for-like.
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { requiredFitFixtures } from './lib/fit-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = outArg
  ? path.resolve(outArg.slice('--out='.length))
  : path.join(ROOT, 'docs/screenshots/v0.21-activity-history/redesign/after');
await mkdir(OUT, { recursive: true });
const runtime = await resolveChromium();
if (!runtime) { console.error('capture: no Chromium available'); process.exit(1); }
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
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
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const TZ = 'Australia/Sydney';
const CLOCK = Date.UTC(2026, 11, 19, 10, 0, 0);
const STORAGE_KEY = 'hybrid_engine_v2_state';
const fixtures = requiredFitFixtures();
const geometry = { screenshots: [], overflow: [], chartVisibility: {}, shareExports: [] };

function activityState() {
  const rest = { title: 'Rest', desc: '', runs: 'Rest', lifts: [] };
  const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { ...rest }]));
  days.tue = { title: 'Lower A', desc: '', runs: 'Rest', lifts: ['Back Squat'] };
  const program = {
    id: 'activity_program', name: 'Activity Test', totalWeeks: 4, days,
    weeklyVolModifiers: Object.fromEntries(['1', '2', '3', '4'].map((week) => [week, { sets: 3, reps: 5 }])),
  };
  return {
    schemaVersion: 21, currentWeek: '1', activeProgramId: program.id, activeActivationId: 'act_activity',
    customPrograms: [program], customExercises: [], activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    settings: { sex: 'male', name: 'Athlete', onboardingComplete: true, theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon' },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], routines: [], libraryFolders: [],
    weeks: {
      'arch:test:strength': {
        activationId: 'act_activity', programId: program.id, sessionId: 'str_lower_a', sessionTitle: 'Lower A', source: 'manual',
        dates: { tue: '2026-12-15' }, lifts: { tue: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
        liftOrder: { tue: ['Back Squat'] }, liftMeta: { tue: {} }, sessionStatus: { tue: 'finished' },
        gymStats: { tue: { time: '45:00', avgHR: '120' } }, runs: {}, runSessions: {}, notes: { tue: 'Good session' }, gymRpe: { tue: '' },
      },
    },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openApp(state) {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: TZ });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function');
  await page.waitForTimeout(450);
  await page.evaluate(() => {
    for (const id of ['onboardingOverlay', 'sexGate']) {
      const el = document.getElementById(id);
      if (el?.classList.contains('active')) el.classList.remove('active');
    }
    document.getElementById('app-root')?.removeAttribute('inert');
  });
  await page.waitForTimeout(150);
  await page.locator('#homeQuickActions [data-action="open-activities"]').click();
  await page.waitForSelector('#activitiesScreen', { state: 'visible' });
  await page.waitForSelector('.activity-history-row');
  return { context, page };
}

async function applyView(page, { width, theme = 'dark', zoom = false }) {
  await page.setViewportSize({ width, height: 844 });
  await page.evaluate(async ([nextTheme, textZoom]) => {
    document.getElementById('activitiesScreen')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    document.documentElement.setAttribute('data-theme', nextTheme);
    if (!document.documentElement.getAttribute('data-palette')) document.documentElement.setAttribute('data-palette', 'midnight');
    const { applyThemeTokens } = await import('./js/theme/tokens.js');
    applyThemeTokens(document.documentElement);
    document.documentElement.style.fontSize = textZoom ? '200%' : '';
  }, [theme, zoom]);
  await page.waitForTimeout(140);
}

async function capture(page, name, options = {}) {
  const { width = 390, theme = 'dark', zoom = false, fullPage = false, measureChart = false } = options;
  await applyView(page, { width, theme, zoom });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) geometry.overflow.push({ name, viewport: width, theme, zoom, overflow });
  if (measureChart) {
    const visibility = await page.evaluate(() => {
      const plot = document.querySelector('.actd-shell .ichart__plot');
      const shell = document.querySelector('.actd-shell');
      if (!plot) return { present: false };
      const rect = plot.getBoundingClientRect();
      const visible = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
      const firstHero = document.querySelector('.recap-title, .actd-title');
      return {
        present: true,
        plotTop: Math.round(rect.top),
        plotHeight: Math.round(rect.height),
        visibleHeight: Math.round(visible),
        visibleRatio: Math.round((visible / Math.max(1, rect.height)) * 100) / 100,
        title: firstHero?.textContent?.trim() || '',
        shellText: shell?.innerText?.slice(0, 80) || '',
      };
    });
    geometry.chartVisibility[name] = visibility;
  }
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage });
  geometry.screenshots.push({ name, file: path.basename(file), width, height: 844, theme, zoom, fullPage });
  console.log(name);
}

async function uploadFit(page, fixture, { mode = null, title = null } = {}) {
  await page.locator('#fitUpload').setInputFiles({ name: fixture.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixture.buffer) });
  await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
  if (mode) await page.locator('.fit-imp-item [data-import-mode]').first().selectOption(mode);
  if (title) await page.locator('.fit-imp-item [data-import-title]').first().fill(title);
  await page.locator('[data-import-submit]').click();
  await page.waitForSelector('.fit-imp-dialog', { state: 'detached' });
  await page.waitForTimeout(220);
}

async function waitToastGone(page) {
  await page.waitForFunction(() => {
    const toast = document.getElementById('sysToast');
    return !toast || !toast.classList.contains('show');
  }, null, { timeout: 6000 }).catch(() => {});
}

async function openDetailByText(page, text) {
  if (await page.locator('#activitiesScreen .activity-detail-shell').count()) {
    await page.locator('#activitiesBack').click();
    await page.waitForFunction(() => {
      const screen = document.getElementById('activitiesScreen');
      return screen && screen.style.display !== 'none' && document.querySelectorAll('.activity-history-row').length > 0;
    });
  }
  await page.waitForSelector('.activity-history-row');
  await page.locator('.activity-history-row', { hasText: text }).first().click();
  await page.waitForSelector('.actd-shell .ichart');
  await page.waitForTimeout(280);
  await applyView(page, { width: 390, theme: 'dark', zoom: false });
  await page.waitForTimeout(120);
}

async function captureDetailSet(page, prefix, rowText, {
  widths = [['390-dark', 390, 'dark', false], ['390-light', 390, 'light', false], ['320-dark-200', 320, 'dark', true], ['412-dark', 412, 'dark', false]],
  charts = false,
  paceChart = false,
} = {}) {
  await openDetailByText(page, rowText);
  let firstInitial = true;
  for (const [suffix, width, theme, zoom] of widths) {
    await capture(page, `${prefix}-${suffix}`, { width, theme, zoom, measureChart: firstInitial });
    firstInitial = false;
  }
  if (charts) {
    await applyView(page, { width: 390, theme: 'light', zoom: false });
    await page.evaluate(() => {
      const chart = document.querySelector('.actd-chart');
      chart?.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(OUT, `${prefix}-chart-390-light.png`) });
    geometry.screenshots.push({ name: `${prefix}-chart-390-light`, file: `${prefix}-chart-390-light.png`, width: 390, height: 844, theme: 'light', zoom: false, fullPage: false });
    console.log(`${prefix}-chart-390-light`);
    const plot = page.locator('.actd-shell .ichart__plot').first();
    await plot.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < 48; i += 1) await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(140);
    await page.screenshot({ path: path.join(OUT, `${prefix}-chart-scrub-390-light.png`) });
    geometry.screenshots.push({ name: `${prefix}-chart-scrub-390-light`, file: `${prefix}-chart-scrub-390-light.png`, width: 390, height: 844, theme: 'light', zoom: false, fullPage: false });
    console.log(`${prefix}-chart-scrub-390-light`);
    await applyView(page, { width: 390, theme: 'dark', zoom: false });
    await page.locator('.actd-shell .ichart__expand').first().click();
    await page.waitForSelector('.ichart.is-expanded');
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(OUT, `${prefix}-chart-expanded-390-dark.png`) });
    geometry.screenshots.push({ name: `${prefix}-chart-expanded-390-dark`, file: `${prefix}-chart-expanded-390-dark.png`, width: 390, height: 844, theme: 'dark', zoom: false, fullPage: false });
    console.log(`${prefix}-chart-expanded-390-dark`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.ichart.is-expanded'));
    await page.waitForTimeout(120);
    if (paceChart) {
      await page.evaluate(() => { document.querySelector('.actd-chart')?.scrollIntoView({ block: 'center' }); });
      await page.locator('.actd-chart-tab', { hasText: 'Pace' }).click();
      await page.waitForFunction(() => document.querySelector('.actd-chart .ichart__title')?.textContent.startsWith('Pace'));
      await applyView(page, { width: 390, theme: 'dark', zoom: false });
      await page.evaluate(() => { document.querySelector('.actd-chart')?.scrollIntoView({ block: 'center' }); });
      await page.waitForTimeout(160);
      await page.screenshot({ path: path.join(OUT, `${prefix}-pace-chart-390-dark.png`) });
      geometry.screenshots.push({ name: `${prefix}-pace-chart-390-dark`, file: `${prefix}-pace-chart-390-dark.png`, width: 390, height: 844, theme: 'dark', zoom: false, fullPage: false });
      console.log(`${prefix}-pace-chart-390-dark`);
    }
  }
  await applyView(page, { width: 390, theme: 'dark', zoom: false });
}

async function exportShareCard(page, name) {
  await page.locator('#activitiesContent [data-action="share-activity"]:visible').first().click();
  await page.waitForSelector('.actd-share-dialog');
  await page.waitForTimeout(260);
  const dataUrl = await page.evaluate(() => document.querySelector('.actd-share-canvas')?.toDataURL('image/png') || '');
  if (!dataUrl.startsWith('data:image/png;base64,')) throw new Error(`share canvas missing for ${name}`);
  const bytes = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  if (!(bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71)) throw new Error(`invalid PNG for ${name}`);
  const file = path.join(OUT, `${name}.png`);
  await writeFile(file, bytes);
  geometry.shareExports.push({
    name, file: `${name}.png`, bytes: bytes.length,
    width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20),
  });
  await page.locator('.actd-share-close').click();
  await page.waitForSelector('.actd-share-dialog', { state: 'detached' });
  console.log(name);
}

try {
  // Context A: attached F45 + standalone running/cycling/motocross/strength/functional.
  {
    const { context, page } = await openApp(activityState());
    await uploadFit(page, fixtures.f45, { mode: 'attach:0', title: 'Lunch F45 🏋️' });
    await page.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((node) => (node.textContent || '').includes('Lunch F45')));
    await uploadFit(page, fixtures.running, { title: 'Sunrise tempo 8k 🌅' });
    await uploadFit(page, fixtures.cycling);
    await uploadFit(page, fixtures.motocross);
    await uploadFit(page, fixtures.strengthSets);
    await uploadFit(page, fixtures.functionalNoDistance);
    await page.waitForFunction(() => document.querySelectorAll('.activity-history-row').length >= 6);
    await waitToastGone(page);

    await captureDetailSet(page, 'detail-f45-attached', 'Lunch F45', { charts: true });
    await captureDetailSet(page, 'detail-functional', 'Functional circuit');
    await captureDetailSet(page, 'detail-strength', 'Upper strength');
    await captureDetailSet(page, 'detail-running', 'Sunrise tempo', {
      widths: [['390-dark', 390, 'dark', false], ['390-light', 390, 'light', false], ['320-dark-200', 320, 'dark', true], ['412-light', 412, 'light', false]],
      charts: true, paceChart: true,
    });
    await captureDetailSet(page, 'detail-cycling', 'Hill ride');
    await captureDetailSet(page, 'detail-motocross', 'Saturday Motocross');

    await openDetailByText(page, 'Lunch F45');
    await applyView(page, { width: 390, theme: 'dark', zoom: false });
    await exportShareCard(page, 'share-export-f45-attached');
    await openDetailByText(page, 'Sunrise tempo');
    await applyView(page, { width: 390, theme: 'dark', zoom: false });
    await exportShareCard(page, 'share-export-running');
    await context.close();
  }

  // Context B: F45 standalone (same fixture, imported as a new activity).
  {
    const { context, page } = await openApp(activityState());
    await uploadFit(page, fixtures.f45, { title: 'F45 Hollywood 🏋️' });
    await page.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((node) => (node.textContent || '').includes('F45 Hollywood')));
    await waitToastGone(page);
    await captureDetailSet(page, 'detail-f45-standalone', 'F45 Hollywood', { charts: true });
    await context.close();
  }

  await writeFile(path.join(OUT, 'geometry.json'), JSON.stringify(geometry, null, 2) + '\n');
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`Redesign captures written to ${OUT}`);
