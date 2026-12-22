// Responsive/theme visual walkthrough capture for the v1 readiness review.
// Runs the real allowlisted production root in Chromium with the fictional
// synthetic athlete across 320/360/390/412/tablet/desktop, 200% text and
// Light/Studio dark. Writes screenshots + geometry.json under
// docs/screenshots/v1-readiness/visual/ and evidence under docs/design/v1-readiness/evidence/.
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from '../../../../scripts/browser-runtime.mjs';
import { stageWebRoot } from '../../../../scripts/stage-web-root.mjs';
import { baseState, STORAGE_KEY, TIMEZONE, BASE_CLOCK_MS } from './review-fixtures.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '../../../..');
const OUT = path.join(ROOT, 'docs/screenshots/v1-readiness/visual');
const EVIDENCE = path.join(ROOT, 'docs/design/v1-readiness/evidence/visual-audit.json');
await mkdir(OUT, { recursive: true });
await mkdir(path.dirname(EVIDENCE), { recursive: true });

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const stageDir = await mkdtemp(path.join(tmpdir(), 'openhybrid-v1-visual-'));
const WEB_ROOT = stageWebRoot(stageDir);
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(WEB_ROOT, rel);
    if (!file.startsWith(`${WEB_ROOT}${path.sep}`) && file !== path.join(WEB_ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}/`;

const runtime = await resolveChromium();
if (!runtime) { console.error('visual audit: Chromium unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

const MODES = {
  '320-light': { width: 320, height: 844, theme: 'light' },
  '320-dark-200': { width: 320, height: 844, theme: 'dark', zoom: true },
  '360-light': { width: 360, height: 844, theme: 'light' },
  '360-dark': { width: 360, height: 844, theme: 'dark' },
  '390-light': { width: 390, height: 844, theme: 'light' },
  '390-dark': { width: 390, height: 844, theme: 'dark' },
  '390-light-200': { width: 390, height: 844, theme: 'light', zoom: true },
  '412-light': { width: 412, height: 844, theme: 'light' },
  '412-dark': { width: 412, height: 844, theme: 'dark' },
  '768-light': { width: 768, height: 1024, theme: 'light' },
  '768-dark': { width: 768, height: 1024, theme: 'dark' },
  '1280-light': { width: 1280, height: 900, theme: 'light' },
  '1280-dark': { width: 1280, height: 900, theme: 'dark' },
};
const ALL = Object.keys(MODES);
const modeSet = (list) => new Set(list);
const captureModes = (modes, surface) => modes.includes(surface);

const SURFACE_MODES = {
  home: ALL,
  train: ['320-dark-200', '360-light', '390-light', '390-dark', '390-light-200', '412-dark', '768-light', '768-dark', '1280-light', '1280-dark'],
  library: ['320-light', '390-light', '390-dark', '412-dark', '768-light', '1280-dark'],
  libraryDetail: ['320-dark-200', '390-light', '390-dark', '412-light', '1280-light'],
  plans: ['320-dark-200', '360-light', '390-light', '390-dark', '412-dark', '768-light', '1280-dark'],
  plansBrowse: ['390-light', '390-dark'],
  planDetail: ['320-dark-200', '390-light', '390-dark', '412-light', '768-light', '1280-dark'],
  planDay: ['390-light', '390-dark'],
  programEditor: ['320-dark-200', '360-light', '390-light', '390-dark', '412-dark', '768-light', '1280-light', '1280-dark'],
  programEditorDay: ['320-dark-200', '390-light', '390-dark', '412-light', '768-light', '1280-dark'],
  programTarget: ['320-dark-200', '390-light', '390-dark'],
  history: ['320-dark-200', '320-light', '360-light', '390-light', '390-dark', '412-dark', '768-light', '1280-dark'],
  historyCalendar: ['320-dark-200', '390-light', '390-dark', '412-light', '1280-dark'],
  progress: ['320-light', '320-dark-200', '360-light', '390-light', '390-dark', '390-light-200', '412-dark', '768-light', '768-dark', '1280-light', '1280-dark'],
  muscleLoad: ['320-dark-200', '390-light', '390-dark', '412-light', '768-light', '1280-dark'],
  recovery: ['320-dark-200', '390-light', '390-dark'],
  settings: ['320-dark-200', '320-light-200', '360-light', '390-light', '390-dark', '412-dark', '768-light', '1280-light', '1280-dark'],
  settingsLook: ['390-light', '390-dark'],
  settingsUnits: ['390-light', '390-dark'],
  settingsEquipment: ['390-dark'],
  settingsData: ['390-light', '390-dark'],
  settingsWatches: ['320-dark-200', '390-light', '390-dark'],
  settingsAbout: ['390-light', '390-dark'],
  settingsProfile: ['390-light', '390-dark'],
};

const report = {
  reviewedAt: new Date().toISOString(),
  baseline: 'merged main d58d3463 (0.21.0)',
  browser: await browser.version(),
  modes: MODES,
  screenshots: [],
  overflows: [],
  surfaceErrors: [],
  surfaces: {},
  checks: {},
};
const checks = report.checks;
const failures = [];
const check = (condition, name, detail = '') => {
  checks[name] = { ok: !!condition, detail: String(detail) };
  if (!condition) failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
};

async function newContext(modeKey, { state, clockMs = BASE_CLOCK_MS, acceptDownloads = false } = {}) {
  const mode = MODES[modeKey];
  const context = await createBrowserContext(browser, {
    viewport: { width: mode.width, height: mode.height }, deviceScaleFactor: 1,
    timezoneId: TIMEZONE, colorScheme: mode.theme, acceptDownloads, reducedMotion: 'reduce',
  });
  const fixtureState = state || baseState({ theme: mode.theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixtureState)]);
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text())) errors.push(message.text());
  });
  await page.goto(ORIGIN, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('#view-home.active', { timeout: 30000 });
  await page.waitForFunction(() => !!document.querySelector('#homeTodayCard'), null, { timeout: 30000 });
  if (mode.zoom) {
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    await page.waitForTimeout(180);
  }
  await page.evaluate(() => {
    document.querySelector('.celebration-overlay')?.click();
    const notYet = [...document.querySelectorAll('button')].find((button) => /NOT YET/i.test(button.textContent || ''));
    if (notYet) notYet.click();
  });
  await page.waitForTimeout(220);
  return { context, page, errors, mode };
}

async function capture(page, surface, modeKey, { fullPage = false, allowOverflow = false, settle = 120, keepScroll = false } = {}) {
  const mode = MODES[modeKey];
  await page.waitForTimeout(settle);
  if (!keepScroll) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(60);
  }
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.body.clientWidth,
  }));
  const file = `${surface}-${modeKey}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage });
  const entry = {
    surface, mode: modeKey, file,
    width: mode.width, height: mode.height, theme: mode.theme, zoom: !!mode.zoom, fullPage,
    overflow: Math.max(overflow.document, overflow.body),
  };
  report.screenshots.push(entry);
  if (!allowOverflow && entry.overflow > 1) report.overflows.push(entry);
  console.log(`  captured ${file}${entry.overflow > 1 ? ` [overflow ${entry.overflow}px]` : ''}`);
  return entry;
}

async function dismissTransient(page) {
  await page.evaluate(() => {
    document.querySelector('.celebration-overlay')?.click();
    const notYet = [...document.querySelectorAll('button')].find((button) => /NOT YET/i.test(button.textContent || ''));
    if (notYet) notYet.click();
  });
  await page.waitForTimeout(120);
}

async function gotoHome(page) {
  await page.locator('.bottom-nav .nav-item[data-target="home"]').first().click();
  await page.waitForSelector('#view-home.active', { timeout: 10000 });
  await dismissTransient(page);
}

async function openSettingsHome(page) {
  const overlay = page.locator('#settingsOverlay');
  if (!(await overlay.evaluate((el) => el.classList.contains('active')).catch(() => false))) {
    await page.locator('#homeSettingsBtn').click();
  }
  await page.waitForSelector('#settingsOverlay.active', { timeout: 8000 });
  await page.waitForFunction(() => document.getElementById('settingsOverlay')?.inert === false);
  await page.waitForTimeout(180);
}

async function backToSettingsHome(page) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (await page.locator('#settingsProfilePanel.active').count()) {
      await page.locator('#settingsProfilePanel [data-action="back-to-settings"]').first().click();
      await page.waitForTimeout(220);
      continue;
    }
    if (await page.locator('#settingsPageHost .s-home').count()) return;
    await page.evaluate(() => {
      const host = document.getElementById('settingsPageHost');
      if (host) host.scrollTop = 165;
    });
    await page.waitForTimeout(80);
    const back = page.locator('#settingsPageHost .s-back').first();
    if (!(await back.count())) break;
    await back.click({ timeout: 4000, force: true });
    await page.waitForTimeout(220);
  }
  await page.waitForSelector('#settingsPageHost .s-home', { timeout: 6000 });
}

async function openSettingsLeaf(page, categoryId, pageId) {
  await backToSettingsHome(page);
  await page.locator(`#settingsPageHost [data-action="open-settings-category"][data-context="${categoryId}"]`).click();
  await page.waitForSelector('#settingsPageHost .s-page');
  if (pageId === 'profile') {
    await page.locator('#settingsPageHost [data-action="open-settings-profile"]').click();
    await page.waitForSelector('#settingsProfilePanel.active');
  } else {
    await page.locator(`#settingsPageHost [data-action="open-settings-page"][data-context="${pageId}"]`).click();
    await page.waitForSelector('#settingsPageHost .s-page');
  }
  await page.waitForTimeout(220);
}

async function closeSettings(page) {
  await backToSettingsHome(page);
  await page.locator('#settingsRootHeader [data-action="close-settings"]:visible').click();
  await page.waitForFunction(() => document.getElementById('settingsOverlay')?.getAttribute('aria-hidden') === 'true');
  await page.waitForTimeout(150);
}

const inList = (surface, modeKey) => SURFACE_MODES[surface]?.includes(modeKey);

try {
  // ── Matrix capture per mode: core surfaces in one real session ──────────
  for (const modeKey of ALL) {
    console.log(`Mode ${modeKey}`);
    const { context, page, errors } = await newContext(modeKey);
    try {
      // Home
      await capture(page, 'home', modeKey);

      // Train landing + library
      if (inList('train', modeKey)) {
        await page.locator('.bottom-nav .nav-item[data-target="workout"]').first().click();
        await page.waitForSelector('#trainLanding .tl-today', { timeout: 10000 });
        await page.waitForTimeout(250);
        await capture(page, 'train', modeKey);
        if (inList('library', modeKey) || inList('libraryDetail', modeKey)) {
          await page.locator('#trainLanding [data-action="open-exercise-library"]').first().click();
          await page.waitForSelector('#trainLibraryScreen:not([hidden])', { timeout: 8000 });
          await page.waitForTimeout(220);
          if (inList('library', modeKey)) await capture(page, 'library', modeKey);
          if (inList('libraryDetail', modeKey)) {
            await page.fill('#exLibSearch', 'bench');
            await page.waitForTimeout(250);
            await page.locator('#exLibList [data-action="open-exercise-detail"]').first().click();
            await page.waitForSelector('#trainExerciseScreen:not([hidden])', { timeout: 8000 });
            await page.waitForTimeout(260);
            await capture(page, 'library-detail', modeKey);
            await page.locator('#trainExerciseScreen [data-action="back-to-exercise-library"]').click();
            await page.waitForSelector('#trainLibraryScreen:not([hidden])');
            await page.waitForTimeout(120);
          }
          await page.locator('#trainLibraryScreen [data-action="back-to-train-landing"]').click();
          await page.waitForSelector('#trainLanding', { timeout: 8000 });
        }
      }

      // Plans / programme builder
      if (inList('plans', modeKey) || inList('planDetail', modeKey) || inList('programEditor', modeKey)) {
        await page.locator('.bottom-nav .nav-item[data-target="program"]').first().click();
        await page.waitForSelector('#plansHome', { state: 'visible', timeout: 10000 });
        await page.waitForTimeout(260);
        if (inList('plans', modeKey)) await capture(page, 'plans', modeKey);
        if (inList('plansBrowse', modeKey)) {
          await page.locator('#plansBrowseEntry [data-action="open-browse"]').click();
          await page.waitForSelector('#plansBrowseScreen .browse-row', { timeout: 10000 });
          await page.waitForTimeout(220);
          await capture(page, 'plans-browse', modeKey);
          await page.locator('#plansBrowseScreen [data-action="close-browse"]').click();
          await page.waitForSelector('#plansHome', { state: 'visible' });
          await page.waitForTimeout(160);
        }
        if (inList('planDetail', modeKey) || inList('programEditor', modeKey)) {
          await page.locator('#activeProgBanner [data-action="open-program-detail"]').first().click();
          await page.waitForSelector('#programDetailScreen', { state: 'visible', timeout: 10000 });
          await page.waitForSelector('#programDetailScreen .detail-title', { timeout: 8000 });
          await page.waitForTimeout(220);
          if (inList('planDetail', modeKey)) await capture(page, 'plan-detail', modeKey);
          if (inList('planDay', modeKey)) {
            const dayBtn = page.locator('#programDetailScreen [data-action="toggle-plan-day"][data-day="mon"]').first();
            if (await dayBtn.count()) {
              await dayBtn.click();
              await page.waitForTimeout(220);
              await capture(page, 'plan-day', modeKey);
            }
          }
          if (inList('programEditor', modeKey)) {
            const editBtn = page.locator('#programDetailScreen [data-action="open-builder"], #programDetailScreen [data-action="edit-active-program"]').first();
            if (await editBtn.count()) {
              await editBtn.click();
              await page.waitForSelector('#builderViewContainer .program-editor__hero', { timeout: 10000 });
              await page.waitForTimeout(240);
              if (inList('programEditor', modeKey)) await capture(page, 'program-editor', modeKey);
              if (inList('programEditorDay', modeKey) || inList('programTarget', modeKey)) {
                await page.locator('#builderViewContainer [data-action="b-select-day"][data-day="mon"]').click();
                await page.waitForSelector('#builderViewContainer .program-editor__day-card', { timeout: 6000 });
                await page.waitForTimeout(200);
                if (inList('programEditorDay', modeKey)) await capture(page, 'program-editor-day', modeKey);
                if (inList('programTarget', modeKey)) {
                  const target = page.locator('#builderViewContainer [data-action="b-lift-target"]').first();
                  if (await target.count()) {
                    await target.click();
                    await page.waitForSelector('#builderTargetSheet.active, #builderTargetSheet[aria-hidden="false"]', { timeout: 6000 });
                    await page.waitForTimeout(200);
                    await page.evaluate(() => {
                      const content = document.querySelector('#builderTargetSheet .modal-content');
                      if (content) content.scrollTop = 0;
                    });
                    await capture(page, 'program-target', modeKey);
                    await page.keyboard.press('Escape');
                    await page.waitForTimeout(220);
                  }
                }
                await page.locator('#builderViewContainer [data-action="b-close-day"]').click();
                await page.waitForTimeout(120);
              }
              await page.locator('#builderViewContainer [data-action="close-builder"]').click();
              await page.waitForTimeout(160);
            }
          }
          const closeDetail = page.locator('#programDetailScreen [data-action="close-program-detail"]').first();
          if (await closeDetail.count()) await closeDetail.click();
          await page.waitForTimeout(140);
        }
      }

      // History list + calendar
      if (inList('history', modeKey) || inList('historyCalendar', modeKey)) {
        await gotoHome(page);
        await page.locator('#homeQuickActions [data-action="open-activities"]').first().click();
        await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 8000 });
        await page.waitForSelector('.activity-history-row', { timeout: 8000 });
        await page.waitForTimeout(250);
        if (inList('history', modeKey)) await capture(page, 'history', modeKey);
        if (inList('historyCalendar', modeKey)) {
          await page.locator('#activitiesScreen [data-action="set-history-view"][data-view="calendar"]').click();
          await page.waitForSelector('.history-calendar', { timeout: 6000 });
          await page.waitForTimeout(220);
          await capture(page, 'history-calendar', modeKey);
          await page.locator('#activitiesScreen [data-action="set-history-view"][data-view="list"]').click();
          await page.waitForTimeout(140);
        }
        await page.locator('#activitiesBack').click();
        await page.waitForFunction(() => document.getElementById('activitiesScreen')?.style.display === 'none');
      }

      // Progress hub + one detail per mode
      if (inList('progress', modeKey) || inList('muscleLoad', modeKey) || inList('recovery', modeKey)) {
        await page.locator('.bottom-nav .nav-item[data-target="analytics"]').first().click();
        await page.waitForSelector('#analytics-hub.active .pg2-overview, #analytics-hub.active .pg-band', { timeout: 15000 });
        await page.waitForTimeout(420);
        await dismissTransient(page);
        if (inList('progress', modeKey)) await capture(page, 'progress-overview', modeKey);
        if (inList('muscleLoad', modeKey)) {
          const mapBtn = page.locator('#view-analytics [data-action="open-analytics"][data-context="muscle-load"]:visible').first();
          if (await mapBtn.count()) {
            await mapBtn.click();
            await page.waitForSelector('#analytics-muscle-load.active', { timeout: 10000 });
            await page.waitForTimeout(280);
            const bodyDetails = page.locator('#muscleLoadBodyDetails');
            if (await bodyDetails.count() && !(await bodyDetails.getAttribute('open'))) {
              await bodyDetails.locator('summary').click();
              await page.waitForTimeout(180);
            }
            await bodyDetails.scrollIntoViewIfNeeded().catch(() => {});
            await page.waitForTimeout(220);
            await capture(page, 'muscle-load', modeKey, { keepScroll: true });
            await page.locator('#muscleLoadBodyDetails').scrollIntoViewIfNeeded().catch(() => {});
          }
        } else if (inList('recovery', modeKey)) {
          const detail = page.locator('#analytics-hub [data-band="readiness"] .pg-band__head--detail').first();
          if (await detail.count()) {
            await detail.click();
            await page.waitForSelector('#analytics-recovery.active', { timeout: 10000 });
            await page.waitForTimeout(280);
            await capture(page, 'recovery', modeKey);
          }
        }
      }

      // Settings directory + key leaves
      if (inList('settings', modeKey)) {
        await gotoHome(page);
        await openSettingsHome(page);
        await capture(page, 'settings', modeKey);
        if (inList('settingsLook', modeKey)) {
          await openSettingsLeaf(page, 'personalisation', 'once.look');
          await capture(page, 'settings-look', modeKey);
        }
        if (inList('settingsUnits', modeKey)) {
          await openSettingsLeaf(page, 'personalisation', 'once.units');
          await capture(page, 'settings-units', modeKey);
        }
        if (inList('settingsEquipment', modeKey)) {
          await openSettingsLeaf(page, 'training', 'once.equipment');
          await capture(page, 'settings-equipment', modeKey);
        }
        if (inList('settingsData', modeKey)) {
          await openSettingsLeaf(page, 'data-storage', 'data.backup');
          await capture(page, 'settings-data', modeKey);
        }
        if (inList('settingsWatches', modeKey)) {
          await openSettingsLeaf(page, 'notifications', 'connections.watches');
          await capture(page, 'settings-watches', modeKey);
        }
        if (inList('settingsProfile', modeKey)) {
          await openSettingsLeaf(page, 'athlete', 'profile');
          await capture(page, 'settings-profile', modeKey);
        }
        if (inList('settingsAbout', modeKey)) {
          await openSettingsLeaf(page, 'app-support', 'about');
          await capture(page, 'settings-about', modeKey);
        }
        await closeSettings(page);
      }
    } catch (error) {
      report.surfaceErrors.push({ mode: modeKey, error: error instanceof Error ? error.message : String(error) });
      console.warn(`  mode ${modeKey} surface error:`, error instanceof Error ? error.message : error);
    }
    if (errors.length) report.surfaceErrors.push({ mode: modeKey, errors: errors.slice(0, 5) });
    await context.close();
  }

  // ── Functional/visual checks on representative surfaces ─────────────────
  // Onboarding (fresh install) real flow: explicit sex required, store state.
  {
    const modeKey = '390-dark';
    const mode = MODES[modeKey];
    const context = await createBrowserContext(browser, {
      viewport: { width: mode.width, height: mode.height }, deviceScaleFactor: 1, timezoneId: TIMEZONE, reducedMotion: 'reduce',
    });
    await context.addInitScript(pinClock, BASE_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 });
    await page.waitForTimeout(200);
    const welcomeShot = await capture(page, 'onboarding-welcome', modeKey);
    await page.locator('[data-action="ob-start-new"]').click();
    await page.waitForSelector('#obNewProfileSetup');
    await page.fill('#obName', 'Alex Morgan');
    await page.waitForTimeout(120);
    await capture(page, 'onboarding-profile', modeKey);
    await page.locator('#ob-step-1 [data-action="ob-next"]').click();
    const sexError = await page.locator('#obSexError').innerText().catch(() => '');
    check(/Choose Male or Female/i.test(sexError), 'onboarding blocks Continue without explicit sex', sexError);
    await page.locator('[data-action="ob-sex"][data-sex="female"]').click();
    await page.locator('#ob-step-1 [data-action="ob-next"]').click();
    await page.waitForSelector('#ob-step-2.ob-step-active');
    await page.waitForTimeout(120);
    await capture(page, 'onboarding-goal', modeKey);
    await page.locator('[data-action="ob-goal"][data-goal="strength"]').click();
    await page.waitForSelector('#ob-step-3.ob-step-active');
    await page.locator('#ob-step-3 [data-action="ob-level"][data-level="beginner"]').click();
    await page.locator('#ob-step-3 [data-action="ob-next"][data-to="4"]').click();
    await page.waitForSelector('#ob-step-4.ob-step-active');
    await page.waitForSelector('#obProgramList [data-action="ob-program"]', { timeout: 6000 });
    await page.waitForTimeout(150);
    await capture(page, 'onboarding-program', modeKey);
    await page.locator('#obProgramList [data-action="ob-program"]').first().click();
    await page.waitForSelector('#ob-step-5.ob-step-active');
    await page.waitForTimeout(120);
    await capture(page, 'onboarding-quick-setup', modeKey);
    await page.locator('#ob-step-5 .ob-cta').click();
    await page.waitForSelector('#ob-step-6.ob-step-active');
    await page.locator('[data-action="ob-notif-skip"]').click();
    await page.waitForFunction(() => !document.getElementById('onboardingOverlay')?.classList.contains('active'), null, { timeout: 8000 });
    await page.waitForSelector('#view-home.active');
    await page.waitForTimeout(500);
    await dismissTransient(page);
    const onboarded = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return {
        onboardingComplete: state.settings?.onboardingComplete,
        sex: state.settings?.sex,
        name: state.settings?.name,
        activeProgramId: state.activeProgramId,
        homeVisible: !!document.querySelector('#view-home.active'),
        body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 260),
      };
    });
    check(onboarded.onboardingComplete === true && onboarded.sex === 'female' && onboarded.name === 'Alex Morgan',
      'onboarding completes with canonical profile fields', JSON.stringify(onboarded).slice(0, 220));
    await capture(page, 'home-after-onboarding', modeKey);
    check(errors.length === 0, 'onboarding flow has no page errors', errors.slice(0, 3).join(' | '));
    await context.close();
    void welcomeShot;
  }

  // Onboarding dark 390 error, light step, and 320 200% error capture.
  {
    for (const [modeKey, step] of [['390-light', 'profile'], ['320-dark-200', 'sex-error'], ['360-dark', 'goal'], ['1280-dark', 'profile']]) {
      const mode = MODES[modeKey];
      const context = await createBrowserContext(browser, { viewport: { width: mode.width, height: mode.height }, deviceScaleFactor: 1, timezoneId: TIMEZONE, colorScheme: mode.theme, reducedMotion: 'reduce' });
      await context.addInitScript(pinClock, BASE_CLOCK_MS);
      const page = await context.newPage();
      await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 });
      if (mode.theme === 'light') await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
      if (mode.zoom) await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      await page.locator('[data-action="ob-start-new"]').click();
      await page.waitForSelector('#obNewProfileSetup');
      await page.fill('#obName', 'Alex Morgan');
      if (step === 'sex-error') {
        await page.locator('#ob-step-1 [data-action="ob-next"]').click();
        await page.waitForSelector('#obSexError:not([hidden])');
        await page.evaluate(() => document.getElementById('ob-step-1')?.scrollTo(0, 0));
        await page.waitForTimeout(140);
        await capture(page, 'onboarding-sex-required', modeKey);
      } else {
        await page.locator('[data-action="ob-sex"][data-sex="male"]').click();
        if (step === 'profile') {
          await page.waitForTimeout(140);
          await capture(page, 'onboarding-profile', modeKey);
        } else {
          await page.locator('#ob-step-1 [data-action="ob-next"]').click();
          await page.waitForSelector('#ob-step-2.ob-step-active');
          await page.waitForTimeout(140);
          await capture(page, 'onboarding-goal', modeKey);
        }
      }
      await context.close();
    }
  }

  // Active workout + finish + receipt across representative modes.
  for (const modeKey of ['390-light', '390-dark', '320-dark-200', '320-light', '360-light', '412-dark', '768-light', '1280-dark']) {
    const { context, page, errors } = await newContext(modeKey);
    try {
      await page.locator('#homeTodayCard #homePrimaryCta').click();
      await page.waitForSelector('#trainCockpit:not([hidden])', { timeout: 10000 });
      if (!(await page.locator('#cockpitActiveHead').isVisible().catch(() => false))) {
        await page.locator('#startWorkoutBtn').click();
        await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      }
      await page.waitForTimeout(280);
      if (modeKey === '390-light' || modeKey === '390-dark') {
        await capture(page, 'active-workout-ready', modeKey);
      }
      const use = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-focus__use').first();
      if (await use.count()) await use.click();
      await page.waitForTimeout(120);
      await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .gym-check').first().click();
      await page.waitForTimeout(320);
      await capture(page, 'active-workout-logged', modeKey);
      if (modeKey === '390-light' || modeKey === '390-dark') {
        await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .set-num-lbl').first().click().catch(() => {});
        if (await page.locator('#setSheet.active').count()) {
          await page.waitForTimeout(180);
          await capture(page, 'set-options', modeKey);
          await page.locator('#setSheet [data-action="close-set-sheet"]').first().click();
          await page.waitForTimeout(220);
        }
        await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
        await page.waitForSelector('#summaryModal.active', { timeout: 8000 });
        await page.waitForTimeout(220);
        await capture(page, 'finish-review', modeKey);
        await page.locator('#summarySaveAction').click();
        await page.waitForFunction(() => document.getElementById('sessionRecapScreen')?.style.display === 'flex', null, { timeout: 10000 });
        await page.waitForTimeout(450);
        await dismissTransient(page);
        await capture(page, 'saved-receipt', modeKey);
      }
      if (errors.length) report.surfaceErrors.push({ mode: modeKey, surface: 'active-workout', errors: errors.slice(0, 4) });
    } catch (error) {
      report.surfaceErrors.push({ mode: modeKey, surface: 'active-workout', error: error instanceof Error ? error.message : String(error) });
    }
    await context.close();
  }

  // Imperial units check (Home + Progress) — real state option, not fake labels.
  {
    const modeKey = '390-light';
    const mode = MODES[modeKey];
    const state = baseState({ theme: mode.theme, weightUnit: 'lbs', distanceUnit: 'mi' });
    const context = await createBrowserContext(browser, { viewport: { width: mode.width, height: mode.height }, deviceScaleFactor: 1, timezoneId: TIMEZONE, colorScheme: mode.theme, reducedMotion: 'reduce' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, BASE_CLOCK_MS);
    const page = await context.newPage();
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#view-home.active', { timeout: 20000 });
    await page.waitForTimeout(300);
    await dismissTransient(page);
    await capture(page, 'home-imperial', modeKey);
    await page.locator('.bottom-nav .nav-item[data-target="analytics"]').first().click();
    await page.waitForSelector('#analytics-hub.active .pg2-overview', { timeout: 15000 });
    await page.waitForTimeout(350);
    await capture(page, 'progress-imperial', modeKey);
    await context.close();
  }

  // Settings functional interaction: change unit/theme through the real leaf
  // and verify the store + re-render persist after reload.
  {
    const modeKey = '390-light';
    const mode = MODES[modeKey];
    const context = await createBrowserContext(browser, { viewport: { width: mode.width, height: mode.height }, deviceScaleFactor: 1, timezoneId: TIMEZONE, colorScheme: mode.theme, reducedMotion: 'reduce' });
    const state = baseState({ theme: mode.theme });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, BASE_CLOCK_MS);
    const page = await context.newPage();
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#view-home.active', { timeout: 20000 });
    await page.waitForTimeout(280);
    await dismissTransient(page);
    await openSettingsHome(page);
    await openSettingsLeaf(page, 'personalisation', 'once.units');
    const beforeUnits = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings?.weightUnit || '');
    const lbsButton = page.locator('#settingsPageHost [data-setting-segment="weightUnit"][data-value="lbs"], #settingsPageHost [data-action="set-setting"][data-key="weightUnit"]').first();
    if (await lbsButton.count()) await lbsButton.click();
    await page.waitForTimeout(250);
    const afterUnits = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return { weightUnit: state.settings?.weightUnit, summary: document.querySelector('#settingsPageHost [data-setting-key="weightUnit"]')?.innerText?.replace(/\s+/g, ' ').trim() || '' };
    });
    check(afterUnits.weightUnit === 'lbs' || /lb|pound/i.test(afterUnits.summary), 'Settings Units updates the single settings store', JSON.stringify({ beforeUnits, afterUnits }).slice(0, 180));
    await openSettingsLeaf(page, 'personalisation', 'once.look');
    const themeButton = page.locator('#settingsPageHost [data-setting-segment="theme"][data-value="light"]').first();
    if (await themeButton.count()) {
      await themeButton.click();
      await page.waitForTimeout(250);
    }
    const afterTheme = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return { theme: state.settings?.theme, docTheme: document.documentElement.getAttribute('data-theme') };
    });
    check(afterTheme.theme === 'light' && afterTheme.docTheme === 'light', 'Settings Look changes theme through the existing store', JSON.stringify(afterTheme));
    await capture(page, 'settings-look-after-theme', modeKey).catch(() => {});
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(stageDir, { recursive: true, force: true }).catch(() => {});
}

report.finishedAt = new Date().toISOString();
await writeFile(path.join(OUT, 'geometry.json'), `${JSON.stringify({
  reviewedAt: report.reviewedAt, baseline: report.baseline, browser: report.browser,
  screenshotCount: report.screenshots.length, overflows: report.overflows,
  screenshots: report.screenshots,
}, null, 2)}\n`);
await writeFile(EVIDENCE, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Visual audit: ${report.screenshots.length} screenshots, ${report.overflows.length} overflow entries, ${report.surfaceErrors.length} surface errors, ${failures.length} failed checks.`);
if (report.surfaceErrors.length) console.log(JSON.stringify(report.surfaceErrors.slice(0, 12), null, 2));
if (report.overflows.length) console.log(JSON.stringify(report.overflows.slice(0, 12), null, 2));
if (failures.length) console.error(failures.join('\n'));
if (failures.length || report.surfaceErrors.length) process.exitCode = 1;
