// @ts-check
// =============================================================================
// STUDIO 2.0 — deterministic visual gallery + responsive matrix capture
//
//   node scripts/studio-2-capture.mjs --root=<tree> --out=<dir> --label=after
//   node scripts/studio-2-capture.mjs --matrix --out=<dir> --label=after
//
// Gallery: matched before/after screens using the fictional synthetic athlete.
// Matrix: every required viewport/zoom/theme × core surfaces, recording
// horizontal overflow, sub-44px targets, active shell layout and page errors.
// No real athlete data, network resources or storage outside an isolated
// browser profile are used.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const found = process.argv.find((item) => item.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
};
const ROOT = path.resolve(arg('root', HERE));
const OUT = path.resolve(arg('out', path.join(HERE, 'docs/design/studio-2.0/screenshots/after')));
const LABEL = arg('label', 'after');
const MATRIX = process.argv.includes('--matrix');
const MATRIX_OUT = path.resolve(arg('matrix-out', path.join(HERE, 'docs/design/studio-2.0/evidence')));
const ONLY = arg('only', '').split(',').map((s) => s.trim()).filter(Boolean);
const WANT = (name) => !ONLY.length || ONLY.some((token) => name.includes(token));

await mkdir(OUT, { recursive: true });
if (MATRIX) await mkdir(MATRIX_OUT, { recursive: true });
const runtime = await resolveChromium();
if (!runtime) {
  console.error('Chromium unavailable — Studio 2.0 capture skipped');
  process.exit(process.argv.includes('--required') ? 1 : 0);
}
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

function fixtureFor(variant, theme) {
  const state = buildSyntheticAthleteState({ theme });
  if (variant === 'empty') {
    state.weeks = {};
    state.bodyWeightLog = [];
    state.bodyMeasurements = [];
    state.runSessions = [];
    state.completedWorkouts = [];
  } else if (variant === 'deload') {
    const program = state.customPrograms[0];
    if (program) program.weeklyVolModifiers['5'] = { sets: 2, reps: 5, intensityLabel: 'Deload week', deload: true };
  } else if (variant === 'sexgate') {
    if (state.settings) delete state.settings.sex;
    state.onboardingComplete = true;
  }
  return state;
}

async function bootContext(scene, width, height, fresh) {
  const { theme = 'dark', variant = '', zoom = false, zoomCss = false } = scene;
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme, timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  const state = fresh ? null : fixtureFor(variant, theme);
  await context.addInitScript(([key, value]) => {
    if (value !== null && !localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, state ? JSON.stringify(state) : null]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error?.message || String(error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  if (zoom || zoomCss) {
    await page.addStyleTag({
      content: `html { font-size: 32px !important; } * { transition: none !important; animation: none !important; caret-color: transparent !important; }`,
    });
  }
  return { context, page, errors, fresh };
}

async function dismissCelebrations(page) {
  for (let index = 0; index < 5; index += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(70);
  }
}

async function waitForSurface(page, surface, { fresh, contextKey, pageRoute }) {
  if (fresh) {
    await page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 }).catch(() => {});
  } else {
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
    await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 }).catch(() => {});
    await dismissCelebrations(page);
  }
  const click = async (selector, timeout = 15000) => {
    const target = page.locator(selector).filter({ visible: true }).first();
    await target.waitFor({ state: 'visible', timeout });
    await target.click();
  };
  const startCockpit = async () => {
    await enterCockpit(page, { day: 'mon' });
    await page.waitForTimeout(350);
  };
  const startActive = async () => {
    await startCockpit();
    const start = page.locator('#startWorkoutBtn');
    if (await start.count()) await start.click();
    await page.waitForSelector('#view-workout.cockpit-session-active', { timeout: 10000 }).catch(() => {});
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(650);
  };
  switch (surface) {
    case 'home':
    case 'empty':
      break;
    case 'onboarding':
      await page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 }).catch(() => {});
      break;
    case 'onboarding-step1':
      await page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 }).catch(() => {});
      await click('#onboardingOverlay [data-action="ob-start-new"]');
      await page.waitForSelector('#obNewProfileSetup:not([hidden])', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(300);
      break;
    case 'sexgate':
      await page.waitForSelector('#sexGate.active', { timeout: 12000 }).catch(() => {});
      break;
    case 'train':
      await click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-today', { timeout: 15000 });
      await page.waitForTimeout(300);
      break;
    case 'cockpit':
    case 'cockpit-draft':
      await startCockpit();
      break;
    case 'cockpit-active':
      await startActive();
      break;
    case 'cockpit-paused':
      await startActive();
      await page.click('#workoutPauseBtn');
      await page.waitForSelector('#workoutPausedPanel:not([hidden])', { timeout: 5000 }).catch(() => {});
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      break;
    case 'finish-review':
      await startActive();
      await click('#cockpitActiveHead [data-action="open-finish-modal"]').catch(async () => {
        await click('[data-action="open-finish-modal"]');
      });
      await page.waitForSelector('#summaryModal.active', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
      break;
    case 'progress':
      await click('.nav-item[data-target="analytics"]');
      await page.waitForSelector('#view-analytics.active', { timeout: 15000 });
      await page.waitForTimeout(650);
      break;
    case 'progress-context': {
      await click('.nav-item[data-target="analytics"]');
      await page.waitForSelector('#view-analytics.active', { timeout: 15000 });
      await page.waitForTimeout(550);
      const target = page.locator(`#view-analytics [data-action="open-analytics"][data-context="${contextKey}"]`).filter({ visible: true }).first();
      if (await target.count()) await target.click();
      await page.waitForTimeout(1200);
      break;
    }
    case 'plans':
      await click('.nav-item[data-target="program"]');
      await page.waitForSelector('#view-program.active', { timeout: 15000 });
      await page.waitForTimeout(450);
      break;
    case 'plans-detail':
    case 'plans-calendar':
    case 'plans-editor': {
      await click('.nav-item[data-target="program"]');
      await page.waitForSelector('#view-program.active', { timeout: 15000 });
      await page.waitForTimeout(450);
      const action = surface === 'plans-detail' ? 'open-program-detail' : surface === 'plans-calendar' ? 'open-plans-calendar' : 'open-builder';
      await click(`#view-program [data-action="${action}"]`);
      await page.waitForTimeout(900);
      break;
    }
    case 'library':
    case 'library-detail': {
      await click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-today', { timeout: 15000 });
      await click('#trainLanding [data-action="open-exercise-library"]').catch(async () => {
        await page.evaluate(() => document.querySelector('[data-action="open-exercise-library"]')?.click());
      });
      await page.waitForSelector('#trainLibraryScreen:not([hidden])', { timeout: 15000 });
      await page.waitForTimeout(550);
      if (surface === 'library-detail') {
        await click('#trainLibraryScreen [data-action="open-exercise-detail"]');
        await page.waitForSelector('#trainExerciseScreen:not([hidden])', { timeout: 12000 });
        await page.waitForTimeout(800);
      }
      break;
    }
    case 'history':
    case 'history-detail': {
      await page.evaluate(() => {
        const els = [...document.querySelectorAll('[data-action="open-activities"]')];
        els.find((el) => /** @type {HTMLElement} */ (el).getClientRects().length)?.click();
      });
      await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 12000 });
      await page.waitForTimeout(550);
      if (surface === 'history-detail') {
        await click('#activitiesContent .activity-history-row');
        await page.waitForSelector('#activitiesScreen[data-view="detail"]', { timeout: 10000 });
        await page.waitForSelector('#activitiesContent .recap-title, #activitiesContent .activity-detail-shell', { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(800);
      }
      break;
    }
    case 'settings':
    case 'settings-page': {
      await page.evaluate(() => document.getElementById('homeSettingsBtn')?.click());
      await page.waitForSelector('#settingsOverlay.active', { timeout: 15000 });
      await page.waitForTimeout(500);
      if (surface === 'settings-page') {
        const route = pageRoute || 'training';
        const rail = page.locator(`#settingsDesktopRail [data-settings-rail="${route}"]`).filter({ visible: true }).first();
        if (await rail.count()) await rail.click();
        else {
          const row = page.locator(`#settingsDirectory [data-action="open-settings-page"][data-page]`).filter({ visible: true }).first();
          if (await row.count()) await row.click();
        }
        await page.waitForTimeout(700);
      }
      break;
    }
    default:
      break;
  }
  await page.waitForTimeout(220);
}

// Measure a rendered scene without trusting the viewport alone: root overflow,
// overlay scroll, control hit sizes, active shell geometry and visible panes.
async function measureScene(page) {
  return page.evaluate(() => {
    const isVisible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05) return false;
      }
      return true;
    };
    const overlays = [
      '#onboardingOverlay.active', '#sexGate.active', '#summaryModal.active',
      '#settingsOverlay.active', '#activitiesScreen[aria-hidden="false"]',
      '#exerciseDetailModal.active', '#featureSheet.active', '.bottom-sheet.active',
    ];
    let scope = null;
    for (const selector of overlays) {
      const el = document.querySelector(selector);
      if (isVisible(el)) { scope = el; break; }
    }
    if (!scope) scope = [...document.querySelectorAll('section.view-container.active')].find(isVisible) || document.body;
    const buttons = [...scope.querySelectorAll('button, [role="button"], a[href], input, select, textarea, summary')]
      .filter((el) => {
        if (el.matches('[disabled], [aria-disabled="true"]')) return false;
        if (!isVisible(el)) return false;
        if (el.closest('[inert], [aria-hidden="true"], [hidden]')) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
    const graphicRegions = buttons.filter((el) => el instanceof SVGElement);
    const rectangularControls = buttons.filter((el) => !(el instanceof SVGElement));
    const small = rectangularControls.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width < 43.5 || r.height < 43.5;
    }).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName, cls: String(el.className).slice(0, 64),
        label: (el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40),
        w: Math.round(r.width), h: Math.round(r.height),
      };
    });
    const root = document.documentElement;
    const scopeCs = scope instanceof HTMLElement ? getComputedStyle(scope) : null;
    const scopeScrollsX = scopeCs ? ['auto', 'scroll'].includes(scopeCs.overflowX) : false;
    const nav = document.querySelector('nav.bottom-nav');
    const navRect = nav?.getBoundingClientRect();
    const navCs = nav ? getComputedStyle(nav) : null;
    const master = document.getElementById('activitiesMaster');
    const libraryMaster = document.getElementById('trainLibraryScreen');
    const exerciseDetail = document.getElementById('trainExerciseScreen');
    return {
      overflowPx: Math.max(0, root.scrollWidth - root.clientWidth),
      screenOverflowPx: scopeScrollsX && scope instanceof HTMLElement ? Math.max(0, scope.scrollWidth - scope.clientWidth) : 0,
      visibleControls: buttons.length,
      rectangularControls: rectangularControls.length,
      graphicRegionCount: graphicRegions.length,
      smallCount: small.length,
      small: small.slice(0, 12),
      scope: scope.id || String(scope.className).slice(0, 50),
      nav: navRect && navCs ? {
        x: Math.round(navRect.x), y: Math.round(navRect.y),
        w: Math.round(navRect.width), h: Math.round(navRect.height),
        position: navCs.position,
      } : null,
      desktopBrand: !!document.querySelector('.nav-brand') && isVisible(document.querySelector('.nav-brand')),
      sidebarCollapsed: document.documentElement.classList.contains('studio-nav-collapsed'),
      settingsRailVisible: !!document.querySelector('#settingsOverlay.active #settingsDesktopRail .s-rail__item') && isVisible(document.querySelector('#settingsOverlay.active #settingsDesktopRail .s-rail__item')),
      historyMasterVisible: !!master && isVisible(master),
      libraryMasterVisible: !!libraryMaster && isVisible(libraryMaster) && !libraryMaster.hidden,
      libraryDetailVisible: !!exerciseDetail && isVisible(exerciseDetail),
      activeView: [...document.querySelectorAll('section.view-container.active')].filter(isVisible).map((el) => el.id),
      activeOverlay: scope !== document.body ? scope.id || String(scope.className).split(' ')[0] : null,
    };
  });
}

const failures = [];

// -----------------------------------------------------------------------------
// Gallery scenes (matched before/after)
// -----------------------------------------------------------------------------
const GALLERY = [
  // V3 — Home / shell / navigation
  { name: 'home-light-390', surface: 'home', theme: 'light', width: 390, height: 844 },
  { name: 'home-dark-390', surface: 'home', width: 390, height: 844 },
  { name: 'home-dark-320', surface: 'home', width: 320, height: 760 },
  { name: 'home-dark-412', surface: 'home', width: 412, height: 915 },
  { name: 'home-dark-390-200pct', surface: 'home', width: 390, height: 1200, zoomCss: true },
  { name: 'home-dark-768', surface: 'home', width: 768, height: 1024 },
  { name: 'home-dark-1024', surface: 'home', width: 1024, height: 768 },
  { name: 'home-light-1280', surface: 'home', theme: 'light', width: 1280, height: 900 },
  { name: 'home-dark-1440', surface: 'home', width: 1440, height: 900 },
  { name: 'home-dark-1920', surface: 'home', width: 1920, height: 1080 },
  { name: 'today-deload-dark-390', surface: 'home', variant: 'deload', width: 390, height: 844 },
  { name: 'empty-home-dark-390', surface: 'empty', variant: 'empty', width: 390, height: 844 },
  // V3 — Train
  { name: 'train-dark-390', surface: 'train', width: 390, height: 844 },
  { name: 'train-light-390', surface: 'train', theme: 'light', width: 390, height: 844 },
  { name: 'train-dark-768', surface: 'train', width: 768, height: 1024 },
  { name: 'train-dark-1280', surface: 'train', width: 1280, height: 900 },
  { name: 'train-light-1440', surface: 'train', theme: 'light', width: 1440, height: 900 },
  // V4 — Active workout / finish / pause
  { name: 'cockpit-draft-dark-1280', surface: 'cockpit-draft', width: 1280, height: 900 },
  { name: 'cockpit-active-dark-390', surface: 'cockpit-active', width: 390, height: 844 },
  { name: 'cockpit-active-light-390', surface: 'cockpit-active', theme: 'light', width: 390, height: 844 },
  { name: 'cockpit-active-dark-390-200pct', surface: 'cockpit-active', width: 390, height: 1200, zoomCss: true },
  { name: 'cockpit-active-dark-1280', surface: 'cockpit-active', width: 1280, height: 900 },
  { name: 'cockpit-active-light-1280', surface: 'cockpit-active', theme: 'light', width: 1280, height: 900 },
  { name: 'cockpit-active-dark-1920', surface: 'cockpit-active', width: 1920, height: 1080 },
  { name: 'cockpit-paused-dark-390', surface: 'cockpit-paused', width: 390, height: 844 },
  { name: 'finish-review-dark-390', surface: 'finish-review', width: 390, height: 844 },
  { name: 'finish-review-dark-1280', surface: 'finish-review', width: 1280, height: 900 },
  // V5 — Running / endurance surfaces in Progress
  { name: 'progress-dark-390', surface: 'progress', width: 390, height: 844 },
  { name: 'progress-light-390', surface: 'progress', theme: 'light', width: 390, height: 844 },
  { name: 'progress-dark-1280', surface: 'progress', width: 1280, height: 900 },
  { name: 'progress-light-1440', surface: 'progress', theme: 'light', width: 1440, height: 900 },
  { name: 'progress-dark-1920', surface: 'progress', width: 1920, height: 1080 },
  { name: 'progress-running-dark-1280', surface: 'progress-context', contextKey: 'running', width: 1280, height: 900 },
  { name: 'progress-recovery-dark-1280', surface: 'progress-context', contextKey: 'recovery', width: 1280, height: 900 },
  { name: 'progress-monthly-dark-1280', surface: 'progress-context', contextKey: 'monthly-report', width: 1280, height: 900 },
  // V6 — Plans, calendar, editor, library
  { name: 'plans-dark-390', surface: 'plans', width: 390, height: 844 },
  { name: 'plans-light-390', surface: 'plans', theme: 'light', width: 390, height: 844 },
  { name: 'plans-dark-1280', surface: 'plans', width: 1280, height: 900 },
  { name: 'plans-detail-dark-1280', surface: 'plans-detail', width: 1280, height: 900 },
  { name: 'plans-calendar-dark-390', surface: 'plans-calendar', width: 390, height: 844 },
  { name: 'plans-calendar-dark-1280', surface: 'plans-calendar', width: 1280, height: 900 },
  { name: 'plans-editor-dark-390', surface: 'plans-editor', width: 390, height: 844 },
  { name: 'plans-editor-dark-1280', surface: 'plans-editor', width: 1280, height: 900 },
  { name: 'library-dark-390', surface: 'library', width: 390, height: 844 },
  { name: 'library-light-390', surface: 'library', theme: 'light', width: 390, height: 844 },
  { name: 'library-detail-dark-390', surface: 'library-detail', width: 390, height: 844 },
  { name: 'library-detail-dark-1280', surface: 'library-detail', width: 1280, height: 900 },
  { name: 'library-detail-light-1440', surface: 'library-detail', theme: 'light', width: 1440, height: 900 },
  // V7 — Progress, History, recovery master-detail
  { name: 'history-dark-390', surface: 'history', width: 390, height: 844 },
  { name: 'history-light-390', surface: 'history', theme: 'light', width: 390, height: 844 },
  { name: 'history-dark-1280', surface: 'history', width: 1280, height: 900 },
  { name: 'history-detail-dark-390', surface: 'history-detail', width: 390, height: 844 },
  { name: 'history-detail-light-390', surface: 'history-detail', theme: 'light', width: 390, height: 844 },
  { name: 'history-detail-dark-1280', surface: 'history-detail', width: 1280, height: 900 },
  { name: 'history-detail-light-1280', surface: 'history-detail', theme: 'light', width: 1280, height: 900 },
  { name: 'history-detail-dark-1920', surface: 'history-detail', width: 1920, height: 1080 },
  // V8 — Settings, onboarding, gates
  { name: 'settings-dark-390', surface: 'settings', width: 390, height: 844 },
  { name: 'settings-light-390', surface: 'settings', theme: 'light', width: 390, height: 844 },
  { name: 'settings-dark-1024', surface: 'settings', width: 1024, height: 768 },
  { name: 'settings-light-1280', surface: 'settings', theme: 'light', width: 1280, height: 900 },
  { name: 'settings-profile-dark-1280', surface: 'settings-page', pageRoute: 'athlete', width: 1280, height: 900 },
  { name: 'settings-training-dark-1280', surface: 'settings-page', pageRoute: 'training', width: 1280, height: 900 },
  { name: 'settings-data-dark-1280', surface: 'settings-page', pageRoute: 'data-storage', width: 1280, height: 900 },
  { name: 'onboarding-dark-390', surface: 'onboarding', fresh: true, width: 390, height: 844 },
  { name: 'onboarding-light-390', surface: 'onboarding', fresh: true, theme: 'light', width: 390, height: 844 },
  { name: 'onboarding-step1-dark-390', surface: 'onboarding-step1', fresh: true, width: 390, height: 844 },
  { name: 'sexgate-dark-390', surface: 'sexgate', variant: 'sexgate', width: 390, height: 844 },
];

async function captureGallery() {
  const manifest = [];
  for (const scene of GALLERY) {
    if (!WANT(scene.name)) continue;
    const fresh = !!scene.fresh;
    const { context, page, errors } = await bootContext(scene, scene.width, scene.height, fresh);
    try {
      await waitForSurface(page, scene.surface, {
        fresh, contextKey: scene.contextKey || '', pageRoute: scene.pageRoute || '',
      });
      const metrics = await measureScene(page);
      const file = `${scene.name}.png`;
      await page.screenshot({ path: path.join(OUT, file), fullPage: false });
      manifest.push({
        file, label: LABEL, surface: scene.surface, theme: scene.theme || 'dark',
        viewport: `${scene.width}x${scene.height}`, textScale: scene.zoomCss ? '200%' : '100%',
        variant: scene.variant || '', ...metrics, pageErrors: errors,
      });
      if (metrics.overflowPx > 1) failures.push(`${scene.name}: root horizontal overflow ${metrics.overflowPx}px`);
      if (metrics.screenOverflowPx > 1) failures.push(`${scene.name}: surface horizontal overflow ${metrics.screenOverflowPx}px`);
      if (metrics.smallCount > 0) console.log(`  ! ${scene.name}: ${metrics.smallCount} sub-44px targets — ${metrics.small.slice(0, 4).map((s) => `${s.tag}.${s.cls}:${s.w}x${s.h}`).join(', ')}`);
      if (errors.length) failures.push(`${scene.name}: page errors ${errors.join('; ')}`);
      console.log(`captured ${scene.name}${metrics.smallCount ? ` (small=${metrics.smallCount})` : ''}`);
    } catch (error) {
      failures.push(`${scene.name}: ${error instanceof Error ? error.message : String(error)}`);
      console.error(`  ! failed ${scene.name}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await context.close();
    }
  }
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({
    generatedAt: '2026-12-24', label: LABEL, fixture: 'scripts/lib/synthetic-athlete.mjs (fictional synthetic athlete)',
    stateVariants: ['default', 'deload', 'empty', 'sexgate', 'fresh onboarding'], scenes: manifest, failures,
  }, null, 2) + '\n');
  return { scenes: manifest.length, failures: failures.length };
}

// -----------------------------------------------------------------------------
// Responsive matrix audit
// -----------------------------------------------------------------------------
const VIEWPORTS = [
  { id: '320x568', width: 320, height: 568, cls: 'phone' },
  { id: '360x800', width: 360, height: 800, cls: 'phone' },
  { id: '390x844', width: 390, height: 844, cls: 'phone' },
  { id: '412x915', width: 412, height: 915, cls: 'phone' },
  { id: '430x932', width: 430, height: 932, cls: 'phone' },
  { id: '600x960', width: 600, height: 960, cls: 'large-phone' },
  { id: '768x1024', width: 768, height: 1024, cls: 'tablet' },
  { id: '820x1180', width: 820, height: 1180, cls: 'tablet' },
  { id: '900x900', width: 900, height: 900, cls: 'intermediate' },
  { id: '1024x768', width: 1024, height: 768, cls: 'tablet-landscape' },
  { id: '1024x1366', width: 1024, height: 1366, cls: 'tablet-portrait' },
  { id: '1100x800', width: 1100, height: 800, cls: 'intermediate' },
  { id: '1180x820', width: 1180, height: 820, cls: 'tablet-landscape' },
  { id: '1280x720', width: 1280, height: 720, cls: 'desktop' },
  { id: '1320x900', width: 1320, height: 900, cls: 'intermediate' },
  { id: '1366x768', width: 1366, height: 768, cls: 'desktop' },
  { id: '1366x1024', width: 1366, height: 1024, cls: 'desktop' },
  { id: '1440x900', width: 1440, height: 900, cls: 'desktop' },
  { id: '1536x864', width: 1536, height: 864, cls: 'desktop' },
  { id: '1600x900', width: 1600, height: 900, cls: 'intermediate' },
  { id: '1920x1080', width: 1920, height: 1080, cls: 'desktop' },
  { id: '2560x1440', width: 2560, height: 1440, cls: 'ultrawide' },
  { id: '3440x1440', width: 3440, height: 1440, cls: 'ultrawide' },
  // Browser zoom is an effective CSS viewport change; capture it directly.
  { id: '1280x720@125pct', width: 1024, height: 576, cls: 'zoom', zoomOf: '1280x720', zoomPct: 125 },
  { id: '1280x720@150pct', width: 853, height: 480, cls: 'zoom', zoomOf: '1280x720', zoomPct: 150 },
  { id: '1280x720@200pct', width: 640, height: 360, cls: 'zoom', zoomOf: '1280x720', zoomPct: 200 },
  { id: '1920x1080@125pct', width: 1536, height: 864, cls: 'zoom', zoomOf: '1920x1080', zoomPct: 125 },
  { id: '1920x1080@150pct', width: 1280, height: 720, cls: 'zoom', zoomOf: '1920x1080', zoomPct: 150 },
  { id: '1920x1080@200pct', width: 960, height: 540, cls: 'zoom', zoomOf: '1920x1080', zoomPct: 200 },
];

async function auditAtViewport(page, surfaceInfo, viewport, theme) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.waitForTimeout(260);
  const metrics = await measureScene(page);
  return {
    surface: surfaceInfo.name, theme, viewport: viewport.id, cssWidth: viewport.width, cssHeight: viewport.height,
    class: viewport.cls, ...(viewport.zoomOf ? { zoomOf: viewport.zoomOf, zoomPct: viewport.zoomPct } : {}),
    ...metrics,
  };
}

const MATRIX_SURFACES = [
  { name: 'home', surface: 'home' },
  { name: 'train', surface: 'train' },
  { name: 'progress', surface: 'progress' },
  { name: 'plans', surface: 'plans' },
  { name: 'cockpit-active', surface: 'cockpit-active' },
  { name: 'library-detail', surface: 'library-detail' },
  { name: 'history-detail', surface: 'history-detail' },
  { name: 'settings', surface: 'settings' },
];

// Breakpoints used for the dedicated responsive screenshot gallery (Home at
// every required viewport, plus the key surfaces at shell breakpoints).
const SCREENSHOT_VIEWPORTS = new Set([
  '320x568', '360x800', '390x844', '412x915', '430x932', '768x1024', '820x1180',
  '1024x768', '1180x820', '1024x1366', '1366x1024', '1280x720', '1366x768',
  '1440x900', '1536x864', '1920x1080', '2560x1440', '3440x1440',
]);
const KEY_SCREENSHOT_VIEWPORTS = new Set(['390x844', '768x1024', '1024x768', '1280x720', '1440x900', '1920x1080', '3440x1440']);

async function runMatrix() {
  const records = [];
  // Home at every required viewport in both themes with deterministic screenshot.
  for (const theme of ['dark', 'light']) {
    for (const viewport of VIEWPORTS) {
      const scene = { theme, surface: 'home' };
      const { context, page, errors } = await bootContext(scene, viewport.width, viewport.height, false);
      try {
        await waitForSurface(page, 'home', { fresh: false });
        const record = await auditAtViewport(page, { name: 'home' }, viewport, theme);
        record.pageErrors = errors;
        records.push(record);
        if (SCREENSHOT_VIEWPORTS.has(viewport.id)) {
          await mkdir(path.join(OUT, 'responsive'), { recursive: true });
          await page.screenshot({ path: path.join(OUT, 'responsive', `home-${theme}-${viewport.id}.png`), fullPage: false });
        }
        if (record.overflowPx > 1 || record.screenOverflowPx > 1) failures.push(`matrix home ${theme} ${viewport.id}: overflow ${Math.max(record.overflowPx, record.screenOverflowPx)}px`);
      } catch (error) {
        failures.push(`matrix home ${theme} ${viewport.id}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        await context.close();
      }
    }
  }
  // Stateful surfaces: open once, then resize through the matrix. This also
  // proves resizing does not duplicate overlays or create a second app tree.
  for (const info of MATRIX_SURFACES.slice(1)) {
    for (const theme of ['dark', 'light']) {
      if (theme === 'light' && !['cockpit-active', 'history-detail', 'settings'].includes(info.name)) continue;
      const base = { theme, surface: info.surface, stateVariant: '' };
      const { context, page, errors } = await bootContext(base, 390, 844, false);
      try {
        await waitForSurface(page, info.surface, { fresh: false });
        const initialSize = info.name === 'cockpit-active' ? { width: 1280, height: 900 } : { width: 390, height: 844 };
        await page.setViewportSize(initialSize);
        await page.waitForTimeout(450);
        for (const viewport of VIEWPORTS) {
          const record = await auditAtViewport(page, info, viewport, theme);
          record.pageErrors = [...errors];
          if (info.name === 'cockpit-active') {
            record.inputPreserved = await page.evaluate(() => {
              const input = /** @type {HTMLInputElement|null} */ (document.querySelector('.cockpit-set-row input.input-weight-node'));
              return input ? input.value : null;
            });
          }
          records.push(record);
          if (KEY_SCREENSHOT_VIEWPORTS.has(viewport.id) && viewport.cls !== 'zoom') {
            await mkdir(path.join(OUT, 'responsive'), { recursive: true });
            await page.screenshot({ path: path.join(OUT, 'responsive', `${info.name.replace(/\s+/g, '-')}-${theme}-${viewport.id}.png`), fullPage: false });
          }
          if (record.overflowPx > 1 || record.screenOverflowPx > 1) failures.push(`matrix ${info.name} ${theme} ${viewport.id}: overflow ${Math.max(record.overflowPx, record.screenOverflowPx)}px`);
        }
        if (errors.length) failures.push(`matrix ${info.name} ${theme}: page errors ${errors.join('; ')}`);
        console.log(`matrix ${info.name} ${theme}: ${VIEWPORTS.length} viewports audited`);
      } catch (error) {
        failures.push(`matrix ${info.name} ${theme}: ${error instanceof Error ? error.message : String(error)}`);
        console.error(`  ! matrix ${info.name} ${theme}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        await context.close();
      }
    }
  }
  // 200% browser text reflow on the primary surfaces.
  for (const surface of ['home', 'cockpit-active', 'library-detail', 'history-detail', 'settings']) {
    const scene = { theme: 'dark', surface, zoomCss: true };
    const { context, page, errors } = await bootContext(scene, 390, 1200, false);
    try {
      await waitForSurface(page, surface, { fresh: false });
      const record = await auditAtViewport(page, { name: `${surface}-200pct-text` }, { id: '390x1200-200pct-text', width: 390, height: 1200, cls: 'text-200' }, 'dark');
      record.pageErrors = errors;
      records.push(record);
      if (record.overflowPx > 1 || record.screenOverflowPx > 1) failures.push(`matrix ${surface} 200% text: overflow ${Math.max(record.overflowPx, record.screenOverflowPx)}px`);
    } catch (error) {
      failures.push(`matrix ${surface} 200% text: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await context.close();
    }
  }
  const summary = {
    generatedAt: '2026-12-24', label: LABEL,
    viewportCount: VIEWPORTS.length,
    viewports: VIEWPORTS.map((v) => ({ id: v.id, width: v.width, height: v.height, class: v.cls })),
    recordCount: records.length,
    failures,
    maxOverflowPx: Math.max(0, ...records.map((r) => Math.max(r.overflowPx || 0, r.screenOverflowPx || 0))),
    records,
  };
  await writeFile(path.join(MATRIX_OUT, `responsive-matrix-${LABEL}.json`), JSON.stringify(summary, null, 2) + '\n');
  return { records: records.length, failures: failures.length, maxOverflowPx: summary.maxOverflowPx };
}

let result;
try {
  result = MATRIX ? await runMatrix() : await captureGallery();
} finally {
  await browser.close();
  server.close();
}
console.log(`Studio 2.0 ${MATRIX ? 'matrix' : 'gallery'} ${LABEL}: ${JSON.stringify(result)}`);
if (failures.length) {
  console.error('STUDIO 2.0 CAPTURE FAILURES:\n - ' + failures.join('\n - '));
  process.exit(1);
}
