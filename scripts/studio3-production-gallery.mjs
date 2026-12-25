// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase 4C corrective production visual evidence gallery
//
//   node scripts/studio3-production-gallery.mjs [--out=<dir>] [--skip-baseline]
//        [--skip-prototype] [--skip-responsive]
//
// Captures fresh, deterministic, synthetic-athlete screenshots of the
// corrected production candidate, the preserved 0.39.0 baseline (extracted
// from tag v0.39.0 into the output directory) and the approved Phase B.1
// prototype, then writes a self-contained indexed HTML gallery + manifest.
// Exhaustive evidence lives OUTSIDE Git; no screenshots are copied into the
// repository. No network resources, no real athlete data.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, copyFile, stat, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const argValue = (name) => [...args].find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1) || '';
const STAMP = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
const OUT = argValue('--out') || path.join(
  os.homedir(), 'Library/Application Support/OpenHybrid/studio3-evidence-archive',
  `phase-4c-corrective-${STAMP}`,
);
const skipBaseline = args.has('--skip-baseline');
const skipPrototype = args.has('--skip-prototype');
const skipResponsive = args.has('--skip-responsive');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

function startServer(rootDir) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname === '/favicon.ico' && !existsSync(path.join(rootDir, 'favicon.ico'))) { res.writeHead(204); res.end(); return; }
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
      const file = path.resolve(rootDir, rel);
      if (!file.startsWith(`${rootDir}${path.sep}`) && file !== path.join(rootDir, 'index.html')) throw new Error('unsafe path');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      if (!res.headersSent) res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${/** @type {any} */ (server.address()).port}` }));
  });
}

async function prepareBaseline() {
  const dir = path.join(OUT, '_sources', 'v0.39.0');
  if (existsSync(path.join(dir, 'index.html'))) return dir;
  console.log('— Extracting v0.39.0 baseline source (outside Git) —');
  await mkdir(dir, { recursive: true });
  const tar = execFileSync('git', ['archive', '--format=tar', 'v0.39.0'], { cwd: ROOT, maxBuffer: 512 * 1024 * 1024 });
  const proc = spawnSync('tar', ['-x', '-C', dir], { input: tar });
  if (proc.status !== 0) throw new Error(`baseline extract failed: ${proc.stderr?.toString()}`);
  return dir;
}

const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const candidate = await startServer(ROOT);
const baselineDir = skipBaseline ? '' : await prepareBaseline();
const baseline = baselineDir ? await startServer(baselineDir) : null;

await mkdir(OUT, { recursive: true });
const shots = [];
const failures = [];
const cache = new Map();

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

const VIEWPORTS = {
  '320x568': { width: 320, height: 568, kind: 'mobile' },
  '360x800': { width: 360, height: 800, kind: 'mobile' },
  '390x844': { width: 390, height: 844, kind: 'mobile' },
  '412x915': { width: 412, height: 915, kind: 'mobile' },
  '430x932': { width: 430, height: 932, kind: 'mobile' },
  '768x1024': { width: 768, height: 1024, kind: 'tablet' },
  '820x1180': { width: 820, height: 1180, kind: 'tablet' },
  '1024x768': { width: 1024, height: 768, kind: 'tablet' },
  '1280x800': { width: 1280, height: 800, kind: 'desktop' },
  '1440x900': { width: 1440, height: 900, kind: 'desktop' },
  '1920x1080': { width: 1920, height: 1080, kind: 'desktop' },
  '844x390': { width: 844, height: 390, kind: 'landscape' },
};
const CORE_SCREENS = ['home', 'train', 'active', 'progress', 'plans'];
const ALL_DESTINATIONS = [
  'home', 'train', 'active', 'progress', 'plans', 'history', 'library', 'running', 'recovery',
  'settings', 'appearance', 'appearance-home', 'appearance-icons', 'appearance-seasons', 'onboarding',
];
const SCREEN_LABELS = {
  home: 'Home', train: 'Train', active: 'Active workout', progress: 'Progress', plans: 'Plans',
  history: 'History', library: 'Exercise Library', running: 'Running', recovery: 'Recovery',
  settings: 'Settings', appearance: 'Appearance & Personalisation', 'appearance-home': 'Appearance → Customise Home',
  'appearance-icons': 'Appearance → App icon', 'appearance-seasons': 'Appearance → Seasonal themes',
  onboarding: 'Onboarding / Welcome', 'menu-open': 'Home Today options menu', 'customise-sheet': 'Customise Home sheet',
  'finish-review': 'Finish & review sheet', 'create-menu': 'Plans create menu', 'custom-colour': 'Appearance custom colour',
  'method-open': 'Progress: how calculated', 'checkin': 'Daily check-in sheet', 'customize-progress': 'Customise Progress sheet',
};

async function dismissCelebrations(page) {
  for (let i = 0; i < 5; i += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) return;
    await overlay.click({ force: true }).catch(() => {});
    await page.waitForTimeout(60);
  }
}

async function boot(baseUrl, { width, height, theme, onboarding = false }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme === 'black' ? 'dark' : theme,
    timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  const state = buildSyntheticAthleteState({ theme: theme === 'black' ? 'dark' : theme });
  if (onboarding) {
    state.onboardingComplete = false;
    state.settings.onboardingComplete = false;
    state.settings.sex = '';
    state.settings.name = '';
    state.activeProgramId = '';
    state.weeks = {};
    state.customPrograms = [];
    state.activeActivationId = '';
    state.activations = [];
  }
  if (!onboarding) {
    await context.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  }
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
  return { context, page, errors };
}

async function gotoDestination(page, screen) {
  if (screen === 'onboarding') {
    await page.waitForSelector('#onboardingOverlay.active, #onboardingOverlay[aria-hidden="false"]', { timeout: 15000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    return;
  }
  await page.waitForFunction(() => !!document.querySelector('.view-container.active'), null, { timeout: 30000 });
  await dismissCelebrations(page);
  const nav = (target) => page.click(`.nav-item[data-target="${target}"]`);
  if (screen === 'home') {
    await nav('home');
    await page.waitForSelector('#view-home.active .today-card', { timeout: 20000 });
    await page.waitForTimeout(350);
  } else if (screen === 'train') {
    await nav('workout');
    if (!(await page.locator('#trainLanding .tl-today').isVisible().catch(() => false))) {
      await page.locator('[data-action="back-to-train-landing"]').first().click().catch(() => {});
    }
    await page.waitForSelector('#trainLanding .tl-today', { timeout: 20000 });
    await page.waitForTimeout(350);
  } else if (screen === 'active') {
    await enterCockpit(page, { day: 'mon' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible().catch(() => false)) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(450);
  } else if (screen === 'progress') {
    await nav('analytics');
    await page.waitForSelector('#view-analytics.active', { timeout: 20000 });
    await page.waitForTimeout(550);
  } else if (screen === 'plans') {
    await nav('program');
    await page.waitForSelector('#view-program.active', { timeout: 20000 });
    await page.waitForTimeout(450);
  } else if (screen === 'history') {
    await nav('analytics');
    await page.waitForSelector('#view-analytics.active', { timeout: 20000 });
    await page.locator('#view-analytics [data-action="open-activities"]:visible').first().click();
    await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 15000 });
    await page.waitForTimeout(450);
  } else if (screen === 'library') {
    await nav('workout');
    await page.waitForSelector('#trainLanding .tl-today', { timeout: 20000 });
    await page.locator('#trainLanding [data-action="open-exercise-library"]:visible').first().click();
    await page.waitForSelector('#trainLibraryScreen:not([hidden])', { timeout: 15000 });
    await page.waitForTimeout(700);
  } else if (screen === 'running') {
    await nav('workout');
    await page.waitForSelector('#trainLanding .tl-today', { timeout: 20000 });
    await page.locator('#trainLanding [data-action="qs-run"]:visible').first().click();
    await page.waitForTimeout(800);
  } else if (screen === 'recovery') {
    await page.locator('#homeRecovery [data-action="open-analytics"][data-context="recovery"]').click();
    await page.waitForSelector('#view-analytics.active', { timeout: 15000 });
    await page.waitForTimeout(650);
  } else if (screen === 'settings') {
    await nav('home');
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    await page.locator('#homeSettingsBtn').click();
    await page.waitForSelector('#settingsOverlay.active', { timeout: 15000 });
    await page.waitForTimeout(350);
  } else if (screen.startsWith('appearance')) {
    const slug = screen.replace('-', '.');
    const hashPage = slug.replace('.', '/');
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/#/settings/${hashPage}`, { waitUntil: 'load' });
    await page.waitForSelector(`#settingsPageHost [data-s3-page="${slug}"]`, { timeout: 20000 });
    await page.waitForTimeout(450);
  } else {
    throw new Error(`Unknown screen ${screen}`);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(120);
}

async function record({ source, screen, theme, vp, stateKey = '', extra = {}, bufferImage = null, pageErrors = [] }) {
  const dimensions = typeof vp === 'string' ? VIEWPORTS[vp] : vp;
  const key = `${source}|${screen}|${theme}|${typeof vp === 'string' ? vp : `${vp.width}x${vp.height}`}|${stateKey}`;
  if (cache.has(key)) return cache.get(key);
  const label = SCREEN_LABELS[screen] || screen;
  const rel = path.join(source, dimensions?.kind || 'state', theme, `${screen}${stateKey ? `-${stateKey}` : ''}-${typeof vp === 'string' ? vp : `${vp.width}x${vp.height}`}.png`);
  const out = path.join(OUT, rel);
  await mkdir(path.dirname(out), { recursive: true });
  if (bufferImage) await writeFile(out, bufferImage);
  if (pageErrors.length) failures.push(`${source}/${screen}/${theme}/${typeof vp === 'string' ? vp : `${vp.width}x${vp.height}`}: page errors ${pageErrors.slice(0, 2).join('; ')}`);
  const info = await stat(out);
  const entry = {
    source, screen, label, theme, viewport: typeof vp === 'string' ? vp : `${vp.width}x${vp.height}`,
    width: dimensions?.width || 0, height: dimensions?.height || 0, kind: dimensions?.kind || 'state',
    file: rel.split(path.sep).join('/'), bytes: info.size, sha256: sha256File(out), generatedAt: new Date().toISOString(),
    errors: pageErrors.slice(), ...extra,
  };
  shots.push(entry);
  cache.set(key, entry);
  return entry;
}

async function captureCandidate({ screen, baseScreen = screen, theme = 'dark', vp = '390x844', stateKey = '', interact = null, onboarding = false, extra = {} }) {
  const dims = typeof vp === 'string' ? VIEWPORTS[vp] : vp;
  const { context, page, errors } = await boot(candidate.url, { width: dims.width, height: dims.height, theme, onboarding });
  try {
    await gotoDestination(page, baseScreen);
    if (interact) await interact(page);
    const image = await page.screenshot({ type: 'png' });
    return await record({ source: 'candidate', screen, theme, vp, stateKey, extra, bufferImage: image, pageErrors: errors });
  } catch (error) {
    failures.push(`candidate ${screen} ${theme} ${typeof vp === 'string' ? vp : `${dims.width}x${dims.height}`}: ${error instanceof Error ? error.message : String(error)}`);
    await context.close();
    return null;
  } finally {
    await context.close().catch(() => {});
  }
}

async function captureBaseline({ screen, theme = 'dark', vp = '390x844' }) {
  if (!baseline || !CORE_SCREENS.includes(screen)) return null;
  const dims = typeof vp === 'string' ? VIEWPORTS[vp] : vp;
  const { context, page, errors } = await boot(baseline.url, { width: dims.width, height: dims.height, theme });
  try {
    await gotoDestination(page, screen);
    const image = await page.screenshot({ type: 'png' });
    return await record({ source: 'baseline-0.39.0', screen, theme, vp, bufferImage: image, pageErrors: errors });
  } catch (error) {
    failures.push(`baseline ${screen} ${theme} ${typeof vp === 'string' ? vp : `${dims.width}x${dims.height}`}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  } finally {
    await context.close().catch(() => {});
  }
}

async function capturePrototype({ screen, theme = 'dark', vp = '390x844', state = 'normal' }) {
  if (skipPrototype) return null;
  const dims = typeof vp === 'string' ? VIEWPORTS[vp] : vp;
  const context = await createBrowserContext(browser, {
    viewport: { width: dims.width, height: dims.height }, colorScheme: theme === 'dark' ? 'dark' : 'light',
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  try {
    const q = new URLSearchParams({
      embed: '1', freeze: '1', concept: 'performance-teal', screen, theme,
      vp: `${dims.width}x${dims.height}`, athlete: 'populated', scenario: state,
    });
    await page.goto(`${candidate.url}/prototype/studio3/index.html?${q}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__studio3Ready === true, null, { timeout: 15000 });
    await page.waitForTimeout(60);
    const image = await page.screenshot({ type: 'png' });
    return await record({ source: 'prototype-b1', screen, theme, vp, stateKey: state === 'normal' ? '' : state, bufferImage: image, pageErrors: errors });
  } catch (error) {
    failures.push(`prototype ${screen} ${theme} ${vp}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  } finally {
    await context.close().catch(() => {});
  }
}

console.log(`Studio 3.0 corrective gallery → ${OUT}`);
console.log('— 1. Candidate core destinations + Baseline + Phase B.1 reference (390 dark/light) —');
for (const screen of ALL_DESTINATIONS) {
  for (const theme of ['dark', 'light']) {
    if (screen === 'onboarding') continue;
    await captureCandidate({ screen, theme, vp: '390x844' });
  }
}
for (const screen of ALL_DESTINATIONS) {
  if (!['home', 'train', 'active', 'progress', 'plans', 'history', 'library', 'recovery', 'settings', 'onboarding'].includes(screen)) continue;
  await capturePrototype({ screen, theme: 'dark', vp: '390x844' });
  await capturePrototype({ screen, theme: 'light', vp: '390x844' });
}
for (const screen of CORE_SCREENS) {
  for (const theme of ['dark', 'light']) await captureBaseline({ screen, theme, vp: '390x844' });
}

console.log('— 2. Tablet + desktop destination coverage —');
for (const vp of ['820x1180', '1440x900']) {
  for (const screen of ALL_DESTINATIONS) {
    if (screen === 'onboarding') continue;
    await captureCandidate({ screen, theme: 'dark', vp });
  }
  for (const screen of ['home', 'train', 'active', 'progress', 'plans']) {
    await capturePrototype({ screen, theme: 'dark', vp });
  }
}
for (const screen of CORE_SCREENS) await captureBaseline({ screen, theme: 'dark', vp: '1440x900' });

console.log('— 3. Responsive + landscape matrix (5 core screens × all widths) —');
if (!skipResponsive) {
  for (const vp of Object.keys(VIEWPORTS)) {
    for (const screen of CORE_SCREENS) {
      await captureCandidate({ screen, theme: 'dark', vp });
    }
    await captureCandidate({ screen: 'home', theme: 'light', vp });
  }
}

console.log('— 4. Appearance/personalisation pages —');
for (const theme of ['dark', 'light']) {
  for (const screen of ['appearance', 'appearance-home', 'appearance-icons', 'appearance-seasons']) {
    await captureCandidate({ screen, theme, vp: '390x844' });
  }
}
for (const screen of ['appearance', 'appearance-home', 'appearance-icons', 'appearance-seasons']) {
  await captureCandidate({ screen, theme: 'dark', vp: '1440x900' });
}
await captureCandidate({ screen: 'appearance', theme: 'black', vp: '1440x900', stateKey: 'amoled' });

console.log('— 5. Interaction states & onboarding —');
const clickAndWait = async (page, selector, waitFor, waitMs = 220) => {
  await page.locator(selector).first().click();
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 10000 });
  await page.waitForTimeout(waitMs);
};
await captureCandidate({
  screen: 'menu-open', baseScreen: 'home', theme: 'dark', vp: '390x844',
  interact: async (page) => {
    await clickAndWait(page, '#homeTodayCard [data-action="workout-options"]', '.action-menu[role="menu"]');
  },
  extra: { stateLabel: 'Home Today options menu open' },
});
await captureCandidate({
  screen: 'customise-sheet', baseScreen: 'home', theme: 'dark', vp: '390x844',
  interact: async (page) => {
    await clickAndWait(page, '.home-customize-btn', '#customizeSheet.active');
  },
  extra: { stateLabel: 'Customise Home sheet open' },
});
await captureCandidate({
  screen: 'customize-progress', baseScreen: 'progress', theme: 'dark', vp: '390x844',
  interact: async (page) => {
    await clickAndWait(page, '#analytics-hub [data-action="open-customize"][data-surface="progress"]', '#customizeSheet.active');
  },
  extra: { stateLabel: 'Customise Progress sheet open' },
});
await captureCandidate({
  screen: 'finish-review', baseScreen: 'active', theme: 'dark', vp: '390x844',
  interact: async (page) => {
    const row = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row:not(.type-warmup)').first();
    await row.locator('.input-weight-node').fill('60');
    await row.locator('.input-reps-node').fill('5');
    await row.locator('.gym-check').click({ force: true });
    await page.waitForTimeout(250);
    await clickAndWait(page, '[data-action="open-finish-modal"]:visible', '#summaryModal.active', 320);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      const content = document.querySelector('#summaryModal .modal-content');
      if (content) content.scrollTop = 0;
    });
  },
  extra: { stateLabel: 'Active workout Finish & review sheet' },
});
await captureCandidate({
  screen: 'create-menu', baseScreen: 'plans', theme: 'dark', vp: '390x844',
  interact: async (page) => {
    await clickAndWait(page, '[data-action="open-plans-create-menu"]', '.action-menu[role="menu"], #plansCreateMenu.active, #plansCreateMenu');
  },
  extra: { stateLabel: 'Plans create menu open' },
});
await captureCandidate({
  screen: 'custom-colour', baseScreen: 'appearance', theme: 'dark', vp: '390x844',
  interact: async (page) => {
    await clickAndWait(page, '[data-s3-custom-open]', '#s3CustomPanel');
  },
  extra: { stateLabel: 'Appearance custom colour panel' },
});
await captureCandidate({
  screen: 'method-open', baseScreen: 'progress', theme: 'dark', vp: '390x844',
  interact: async (page) => {
    await clickAndWait(page, '.hub-head details.pg-method > summary', '.pg-method[open]');
  },
  extra: { stateLabel: 'Progress method explanation open' },
});
await captureCandidate({
  screen: 'checkin', baseScreen: 'home', theme: 'dark', vp: '390x844',
  interact: async (page) => {
    await page.locator('#homeReadiness [data-action="open-wellness-checkin"]:visible, #qaCheckin:visible').first().click(); await page.waitForTimeout(700);
  },
  extra: { stateLabel: 'Daily wellness check-in' },
});
await captureCandidate({ screen: 'onboarding', theme: 'dark', vp: '390x844', onboarding: true });
await captureCandidate({ screen: 'onboarding', theme: 'light', vp: '390x844', onboarding: true });
console.log('— 6. Copy curated reference sheets —');
const referenceDir = path.join(OUT, 'reference');
await mkdir(referenceDir, { recursive: true });
const refFiles = [
  'compare-home-390x844.jpg', 'compare-home-412x915.jpg', 'compare-active-390x844.jpg', 'compare-progress-390x844.jpg',
  'compare-plans-390x844.jpg', 'b1-27-screens.jpg', 'desktop-tablet.jpg', 'logger-gallery.jpg',
  'home-states.jpg', 'colour-gallery.jpg', 'icon-gallery.jpg', 'seasonal-gallery.jpg', 'custom-extremes.jpg',
];
for (const file of refFiles) {
  const src = path.join(ROOT, 'docs/design/studio-3.0/gallery/phase-b.1', file);
  if (existsSync(src)) await copyFile(src, path.join(referenceDir, file));
}

console.log('— 7. Build indexed HTML gallery + manifest —');
const byKey = (source, screen, theme, viewport) => shots.find((s) => s.source === source && s.screen === screen && s.theme === theme && s.viewport === viewport);
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const figure = (entry, caption = '') => entry ? `<figure class="shot">
  <a href="${esc(entry.file)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(entry.file)}" alt="${esc(entry.label)} ${esc(entry.theme)} ${esc(entry.viewport)}" width="${entry.width}" height="${entry.height}"></a>
  <figcaption><strong>${esc(caption || entry.label)}</strong><span>${esc(entry.source)} · ${esc(entry.theme)} · ${entry.width}×${entry.height} · ${(entry.bytes / 1024).toFixed(0)} KB</span>
    <a class="full" href="${esc(entry.file)}" target="_blank" rel="noopener">Open full resolution →</a></figcaption>
</figure>` : '<figure class="shot shot--missing"><figcaption><strong>Not captured</strong></figcaption></figure>';

const compareSections = CORE_SCREENS.map((screen) => `<section class="compare-card" id="compare-${screen}">
  <h3>${esc(SCREEN_LABELS[screen])} — 390×844 dark / light</h3>
  ${['dark', 'light'].map((theme) => `<div class="compare-row">
    <h4>${theme === 'dark' ? 'Dark' : 'Light'}</h4>
    <div class="compare-grid">
      ${figure(byKey('baseline-0.39.0', screen, theme, '390x844'), '0.39.0 baseline')}
      ${figure(byKey('prototype-b1', screen, theme, '390x844'), 'Approved Phase B.1 prototype')}
      ${figure(byKey('candidate', screen, theme, '390x844'), 'Corrected 0.40.0 candidate')}
    </div>
  </div>`).join('')}
</section>`).join('');

const coreSections = ['mobile', 'tablet', 'desktop'].map((kind) => {
  const vp = kind === 'mobile' ? '390x844' : kind === 'tablet' ? '820x1180' : '1440x900';
  return `<section id="dest-${kind}"><h2>${kind[0].toUpperCase() + kind.slice(1)} destinations — ${vp} dark</h2><div class="grid grid--4">
    ${ALL_DESTINATIONS.filter((s) => s !== 'onboarding').map((screen) => figure(byKey('candidate', screen, 'dark', vp))).join('')}
  </div></section>`;
}).join('');

const themeSections = `<section id="dest-light"><h2>Mobile destinations — 390×844 light</h2><div class="grid grid--4">
  ${ALL_DESTINATIONS.filter((s) => s !== 'onboarding').map((screen) => figure(byKey('candidate', screen, 'light', '390x844'))).join('')}
</div></section>`;

const responsiveSections = `<section id="responsive"><h2>Responsive + landscape matrix — 5 core screens × 12 viewports</h2>
  ${Object.keys(VIEWPORTS).map((vp) => {
    const dims = VIEWPORTS[vp];
    return `<details class="vp-block"${['390x844', '1440x900', '844x390'].includes(vp) ? ' open' : ''}>
      <summary><strong>${esc(vp)}</strong> · ${dims.kind} · dark (Home also shown light)</summary>
      <div class="grid grid--5">
        ${CORE_SCREENS.map((screen) => figure(byKey('candidate', screen, 'dark', vp))).join('')}
        ${figure(byKey('candidate', 'home', 'light', vp), 'Home · light')}
      </div>
    </details>`;
  }).join('')}
</section>`;

const appearanceShots = shots.filter((s) => s.screen.startsWith('appearance') && s.source === 'candidate');
const interactionShots = shots.filter((s) => ['menu-open', 'customise-sheet', 'customize-progress', 'finish-review', 'create-menu', 'custom-colour', 'method-open', 'checkin', 'onboarding'].includes(s.screen));
const appearanceSection = `<section id="appearance"><h2>Appearance, Home customisation, icons &amp; seasonal themes</h2>
  <div class="grid grid--4">${appearanceShots.map((entry) => figure(entry)).join('')}</div>
</section>`;
const interactionSection = `<section id="interactions"><h2>Interaction states &amp; onboarding</h2>
  <div class="grid grid--4">${interactionShots.map((entry) => figure(entry)).join('')}</div>
</section>`;
const referenceSection = `<section id="references"><h2>Curated approved reference sheets (Phase B.1)</h2>
  <p class="muted">These preserved reference sheets are copied from the approved Phase B.1 prototype evidence for offline comparison. They are not production screenshots.</p>
  <div class="grid grid--3">${refFiles.filter((f) => existsSync(path.join(referenceDir, f))).map((f) => `<figure class="shot"><a href="reference/${esc(f)}" target="_blank" rel="noopener"><img loading="lazy" src="reference/${esc(f)}" alt="${esc(f)}"></a><figcaption><strong>${esc(f)}</strong><a class="full" href="reference/${esc(f)}" target="_blank" rel="noopener">Open full resolution →</a></figcaption></figure>`).join('')}</div>
</section>`;

const html = `<!doctype html>
<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Studio 3.0 Phase 4C corrective — production visual evidence</title>
<style>
  :root { color-scheme: light; --bg:#f4f2ed; --card:#fff; --ink:#18231f; --muted:#5f6f69; --line:#d7dedb; --accent:#0b7d6b; }
  * { box-sizing: border-box; }
  body { margin:0; font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); }
  header.top { padding:28px clamp(16px,4vw,40px) 18px; border-bottom:1px solid var(--line); background:var(--card); }
  header.top h1 { margin:0 0 6px; font-size:1.55rem; letter-spacing:-.02em; }
  header.top p { margin:4px 0; max-width:90ch; color:var(--muted); }
  nav.toc { position:sticky; top:0; z-index:10; display:flex; flex-wrap:wrap; gap:4px; padding:8px clamp(16px,4vw,40px); background:rgba(255,255,255,.94); border-bottom:1px solid var(--line); backdrop-filter:blur(8px); }
  nav.toc a { padding:7px 10px; border-radius:999px; color:var(--ink); text-decoration:none; font-size:.82rem; font-weight:650; }
  nav.toc a:hover { background:#e4efe9; }
  main { padding:18px clamp(16px,4vw,40px) 64px; }
  section { margin:0 0 34px; scroll-margin-top:56px; }
  h2 { font-size:1.15rem; margin:0 0 10px; letter-spacing:-.015em; }
  h3 { font-size:1rem; margin:0 0 10px; }
  h4 { font-size:.82rem; text-transform:uppercase; letter-spacing:.04em; color:var(--muted); margin:10px 0 6px; }
  .muted { color:var(--muted); font-size:.84rem; }
  .grid { display:grid; gap:12px; align-items:start; }
  .grid--3 { grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr)); }
  .grid--4 { grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr)); }
  .grid--5 { grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr)); }
  .shot { margin:0; background:var(--card); border:1px solid var(--line); border-radius:12px; overflow:hidden; display:flex; flex-direction:column; }
  .shot img { display:block; width:100%; height:auto; max-height:640px; object-fit:cover; object-position:top center; background:#0d1210; }
  .shot figcaption { padding:8px 10px 10px; display:flex; flex-direction:column; gap:2px; font-size:.72rem; line-height:1.35; }
  .shot figcaption strong { font-size:.8rem; }
  .shot figcaption span { color:var(--muted); }
  .shot .full { color:var(--accent); font-weight:650; text-decoration:none; margin-top:2px; }
  .shot--missing { min-height:140px; align-items:center; justify-content:center; color:var(--muted); }
  .compare-card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:14px; margin-bottom:16px; }
  .compare-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
  @media (max-width:760px) { .compare-grid { grid-template-columns:1fr; } }
  details.vp-block { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:10px 12px; margin-bottom:10px; }
  details.vp-block summary { cursor:pointer; font-size:.86rem; padding:4px 0 8px; }
  code { font:0.85em ui-monospace,SFMono-Regular,Menlo,monospace; }
  .stats { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
  .stat { background:#e8f1ed; border-radius:999px; padding:5px 10px; font-size:.78rem; font-weight:650; }
</style></head>
<body>
<header class="top">
  <h1>Studio 3.0 Phase 4C corrective — production visual evidence</h1>
  <p>Fresh deterministic synthetic-athlete captures (fictional fixture, fixed clock 2026-11-30, reduced motion, isolated browser contexts). No real athlete data and no network resources.</p>
  <p>Three-way comparison: released <strong>0.39.0 baseline</strong>, approved <strong>Phase B.1 prototype</strong>, and <strong>corrected 0.40.0 production candidate</strong>. Full-resolution originals are linked from every card. All images live outside Git in this directory.</p>
  <div class="stats">
    <span class="stat">${shots.length} images</span>
    <span class="stat">${(shots.reduce((sum, s) => sum + s.bytes, 0) / 1024 / 1024).toFixed(2)} MiB</span>
    <span class="stat">${new Set(shots.map((s) => s.screen)).size} screen/state keys</span>
    <span class="stat">Generated ${esc(new Date().toISOString())}</span>
    ${failures.length ? `<span class="stat" style="background:#fbe3de;color:#8a2222">${failures.length} capture issue(s)</span>` : ''}
  </div>
</header>
<nav class="toc" aria-label="Gallery sections">
  <a href="#compare">Three-way comparisons</a>
  <a href="#dest-mobile">Mobile</a><a href="#dest-tablet">Tablet</a><a href="#dest-desktop">Desktop</a>
  <a href="#dest-light">Light</a><a href="#responsive">Responsive matrix</a><a href="#appearance">Appearance</a>
  <a href="#interactions">Interaction states</a><a href="#references">Reference sheets</a>
  <a href="manifest.json">manifest.json</a>
</nav>
<main>
  <section id="compare"><h2>Three-way comparison — 0.39.0 baseline / approved Phase B.1 prototype / corrected 0.40.0 candidate</h2>${compareSections}</section>
  ${coreSections}
  ${themeSections}
  ${responsiveSections}
  ${appearanceSection}
  ${interactionSection}
  ${referenceSection}
  ${failures.length ? `<section id="capture-issues"><h2>Capture issues (honest record)</h2><ul>${failures.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></section>` : ''}
</main>
</body></html>`;

await writeFile(path.join(OUT, 'index.html'), html);
const manifest = {
  generatedAt: new Date().toISOString(),
  candidateVersion: JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version,
  candidateVersionCode: JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).androidVersionCode,
  fixture: 'scripts/lib/synthetic-athlete.mjs (fictional synthetic athlete, fixed clock)',
  gitHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
  workingTreeDirty: execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0,
  counts: {
    images: shots.length,
    bytes: shots.reduce((sum, s) => sum + s.bytes, 0),
    bySource: Object.fromEntries([...new Set(shots.map((s) => s.source))].map((src) => [src, shots.filter((s) => s.source === src).length])),
    byScreen: Object.fromEntries([...new Set(shots.map((s) => s.screen))].map((sc) => [sc, shots.filter((s) => s.screen === sc).length])),
  },
  viewports: VIEWPORTS,
  failures,
  shots,
};
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
await browser.close();
candidate.server.close();
baseline?.server.close();
console.log(`\nGallery: ${path.join(OUT, 'index.html')}`);
console.log(`Captured ${shots.length} images (${(manifest.counts.bytes / 1024 / 1024).toFixed(2)} MiB); ${failures.length} capture issue(s).`);
if (failures.length) console.error(failures.slice(0, 12).join('\n'));
process.exitCode = failures.length ? 1 : 0;
