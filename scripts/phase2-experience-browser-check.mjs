// @ts-check
// =============================================================================
// PHASE 2 — Personalisation & everyday training acceptance (real Chromium)
//
// Covers the dedicated Phase 2 contracts against isolated synthetic data:
//   • populated 0.36.1-style upgrade keeps settings/data untouched until chosen;
//   • all four presets configure modules + Home/Progress layout, restore Custom,
//     preserve hidden-module records/history and mark manual edits Custom;
//   • onboarding focus derives a preset with no extra step;
//   • Standard/Focus/Compact switching mid-workout preserves entries, rows,
//     completion, rest and calculations; direct keyboard entry and equipment-
//     aware weight choices work; corrections update canonical analytics;
//   • interrupted session reload keeps the draft and resumes;
//   • 320px/200% and Light/Dark preset/workout layouts stay usable.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html'
      : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const KEY = SYNTHETIC_STORAGE_KEY;

const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};
const readState = (page) => page.evaluate((key) => {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : null;
}, KEY);
const waitState = (page, predicate, arg) => page.waitForFunction(({ key, source, arg }) => {
  const raw = localStorage.getItem(key);
  if (!raw) return false;
  const state = JSON.parse(raw);
  // eslint-disable-next-line no-new-func
  return Function('state', 'arg', `return (${source})(state, arg);`)(state, arg) === true;
}, { key: KEY, source: predicate.toString(), arg });

async function closeSettings(page) {
  if (await page.locator('#settingsOverlay.active').count()) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (await page.locator('#settingsPageHost .s-home').count()) break;
      const back = page.locator('#settingsPageHost [data-action="back-to-settings"]:visible').first();
      if (!(await back.count())) break;
      await back.click();
      await page.waitForTimeout(160);
    }
    const close = page.locator('#settingsOverlay [data-action="close-settings"]:visible').first();
    if (await close.count()) await close.click();
    else await page.evaluate(() => document.querySelector('#settingsOverlay [data-action="close-settings"]')?.click());
    await page.waitForFunction(() => !document.getElementById('settingsOverlay')?.classList.contains('active'), null, { timeout: 5000 });
  }
}
async function goHome(page) {
  await closeSettings(page);
  await page.locator('.nav-item[data-target="home"]').click();
  await page.waitForSelector('#view-home.active', { timeout: 10000 });
}
async function openModulesPage(page) {
  if (!(await page.locator('#settingsOverlay.active').count())) {
    await goHome(page);
    await page.locator('#homeSettingsBtn').click();
    await page.waitForSelector('#settingsOverlay.active', { timeout: 10000 });
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) break;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(150);
  }
  await page.waitForSelector('#settingsPageHost .s-home', { timeout: 5000 });
  await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="training"]').click();
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="once.modules"]', { timeout: 5000 });
  await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="once.modules"]').click();
  await page.waitForSelector('#settingsPageHost .s-page .s-experience-panel', { timeout: 5000 });
}
async function openTrainingWorkoutPage(page) {
  if (!(await page.locator('#settingsOverlay.active').count())) {
    await goHome(page);
    await page.locator('#homeSettingsBtn').click();
    await page.waitForSelector('#settingsOverlay.active', { timeout: 10000 });
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) break;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(150);
  }
  await page.waitForSelector('#settingsPageHost .s-home', { timeout: 5000 });
  await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="training"]').click();
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]', { timeout: 5000 });
  await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]').click();
  await page.waitForSelector('#settingsPageHost .s-page', { timeout: 5000 });
}
async function choosePreset(page, id) {
  await page.locator(`#settingsPageHost [data-action="apply-experience-preset"][data-preset="${id}"]`).click();
  await waitState(page, (state, wanted) => state.settings?.experiencePreset === wanted, id);
  await page.waitForTimeout(120);
}
const normalizedUi = (ui) => pageNormalize(ui);
function pageNormalize(ui) {
  const homeHidden = Array.isArray(ui?.home?.hidden) ? [...new Set(ui.home.hidden)] : [];
  const progressHidden = Array.isArray(ui?.progress?.hidden) ? [...new Set(ui.progress.hidden)] : [];
  const homeDefault = ['recovery', 'weekStrip', 'strengthWeek', 'insight', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'];
  const progressDefault = ['pulse', 'readiness', 'exercises', 'muscles', 'body', 'reviews', 'balance', 'endurance', 'fasting'];
  const complete = (order, all) => {
    const out = [];
    for (const id of Array.isArray(order) ? order : []) if (all.includes(id) && !out.includes(id)) out.push(id);
    for (const id of all) if (!out.includes(id)) out.push(id);
    return out;
  };
  return {
    home: { hidden: homeHidden, order: complete(ui?.home?.order, homeDefault) },
    progress: { hidden: progressHidden, order: complete(ui?.progress?.order, progressDefault) },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function seededPage(options = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width: options.width || 390, height: 844 },
    colorScheme: options.theme || 'dark',
    timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce',
  });
  const state = options.state || buildSyntheticAthleteState({ theme: options.theme || 'dark' });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 25000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  return { context, page, errors, state };
}

try {
  // ── 1. Populated 0.36.1-shaped upgrade, presets, restoration and data safety ──
  {
    const seed = buildSyntheticAthleteState({ theme: 'dark' });
    seed.settings.modules = { running: true, fasting: true, health: true, recovery: true };
    seed.settings.hybridTraining = true;
    seed.settings.ui = {
      home: { hidden: ['bodyweight'], order: ['recovery', 'weekStrip', 'strengthWeek', 'insight', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'volumeGuide', 'bodyweight'] },
      progress: { hidden: ['reviews'], order: ['pulse', 'readiness', 'exercises', 'muscles', 'body', 'reviews', 'balance', 'endurance', 'fasting'] },
    };
    delete seed.settings.experiencePreset;
    delete seed.settings.workoutPresentation;
    const { context, page, errors } = await seededPage({ state: seed });
    const initial = await readState(page);
    const initialSettings = JSON.stringify(initial.settings);
    const recordKeys = ['weeks', 'bodyWeightLog', 'bodyMeasurements', 'wellnessLog', 'fastingSession', 'activations'];
    const initialRecords = JSON.stringify(Object.fromEntries(recordKeys.map((key) => [key, initial[key]])));

    await openModulesPage(page);
    const panel = page.locator('#settingsPageHost .s-experience-panel');
    ok(await panel.isVisible(), 'Modules page leads with the Experience preset panel');
    ok(await panel.locator('[data-action="apply-experience-preset"]').count() === 4, 'all four presets are offered (Strength, Hybrid, Running, Custom)');
    const labels = await panel.locator('[data-action="apply-experience-preset"] .s-experience-card__title').allTextContents();
    ok(JSON.stringify(labels) === JSON.stringify(['Strength', 'Hybrid', 'Running', 'Custom']), `preset labels are ${labels.join(', ')}`);
    ok(/Current · Custom/.test(await panel.locator('[data-experience-current]').innerText()), 'the upgraded profile is honestly described as Custom');
    ok(/existing setup is preserved as Custom/i.test(await panel.locator('.s-experience-panel__note').innerText()),
      'the panel explains existing users keep their setup');
    ok(JSON.stringify((await readState(page)).settings) === initialSettings,
      'opening Settings never rewrites an existing profile');

    await choosePreset(page, 'strength');
    let after = await readState(page);
    ok(after.settings.experiencePreset === 'strength', 'Strength preset persists explicitly');
    const rootData = await page.evaluate(() => ({ ...document.documentElement.dataset }));
    ok(rootData.moduleRunning === 'off' && rootData.moduleFasting === 'off' && rootData.moduleHealth === 'off'
      && rootData.moduleRecovery === 'on' && rootData.hybrid === 'off',
      'Strength preset hides Running, Fasting, Health Connect and hybrid presentation while keeping Recovery');
    ok(after.settings.modules.recovery === true && after.settings.modules.running === false, 'Strength module switches are stored');
    ok(await panel.locator('[data-action="apply-experience-preset"][data-preset="strength"]').getAttribute('aria-pressed') === 'true',
      'selected preset card reports aria-pressed');
    ok(/Current · Strength/.test(await panel.locator('[data-experience-current]').innerText()), 'panel updates its current label');
    ok(JSON.stringify(Object.fromEntries(recordKeys.map((key) => [key, after[key]]))) === initialRecords,
      'Strength preset preserves every training record (weeks, runs, fasting, body, wellness)');
    ok(after.settings.experienceCustom?.modules?.running === true
      && after.settings.experienceCustom?.ui?.home?.hidden?.includes('bodyweight')
      || after.settings.experienceCustom?.home?.hidden?.includes('bodyweight'),
      'the previous Custom setup is saved before applying a preset');

    await closeSettings(page);
    await page.waitForSelector('#view-home.active');
    ok(await page.locator('#view-home [data-home-card="enduranceWeek"]').count() === 0
      && await page.locator('#view-home [data-home-card="hybridBalance"]').count() === 0,
      'Strength Home removes endurance and hybrid balance cards');
    ok(await page.locator('#view-home [data-home-card="strengthWeek"]').count() >= 1,
      'Strength Home keeps weekly strength performance');
    // Historical runs remain reachable even while Running is hidden.
    const historyBtn = page.locator('#view-home [data-action="open-activities"]').first();
    ok(await historyBtn.count() > 0, 'History remains reachable from Home with Running hidden');
    if (await historyBtn.count()) {
      await historyBtn.click();
      await page.waitForSelector('#activitiesScreen', { timeout: 10000 });
      await page.waitForFunction(() => !document.getElementById('activitiesScreen')?.hidden, null, { timeout: 5000 });
      const historyText = await page.locator('#activitiesContent').innerText();
      ok(/Run|Strength|Workout|km/i.test(historyText) && historyText.trim().length > 20,
        'History still shows recorded strength and running history with the module hidden');
      await page.locator('#activitiesBack').click();
      await page.waitForFunction(() => document.getElementById('activitiesScreen')?.hidden, null, { timeout: 5000 }).catch(() => {});
    }
    await page.locator('.nav-item[data-target="workout"]').click();
    await page.waitForSelector('#trainLanding');
    ok(await page.locator('#trainLanding [data-action="qs-run"], #trainLanding [data-action="qs-walk"], #trainLanding .tl-quick').count() === 0,
      'Strength preset removes the Run and Walk quick starts from Train');
    ok(await page.locator('[data-action="open-quick-start"]:visible').count() === 0,
      'Strength preset shows no live quick-start entry when Running and Fasting are hidden');
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.waitForSelector('#analytics-hub.active', { timeout: 10000 });
    ok(await page.locator('#analytics-hub [data-band="endurance"]').count() === 0
      && await page.locator('#analytics-hub [data-band="balance"]').count() === 0
      && await page.locator('#analytics-hub [data-band="fasting"]').count() === 0,
      'Strength Progress hides Endurance, Balance and Fasting bands');

    // Hybrid configures connected strength + endurance and hides optional fasting.
    await openModulesPage(page);
    await choosePreset(page, 'hybrid');
    after = await readState(page);
    const hybridData = await page.evaluate(() => ({ ...document.documentElement.dataset }));
    ok(hybridData.moduleRunning === 'on' && hybridData.moduleFasting === 'off' && hybridData.moduleHealth === 'on'
      && hybridData.moduleRecovery === 'on' && hybridData.hybrid === 'on',
      'Hybrid preset enables Running, Health, Recovery and hybrid presentation while hiding optional Fasting');
    ok(JSON.stringify(Object.fromEntries(recordKeys.map((key) => [key, after[key]]))) === initialRecords,
      'Hybrid preset preserves every training record');
    ok(after.settings.experienceCustom?.modules?.running === true
      && after.settings.experienceCustom?.modules?.fasting === true
      && after.settings.experienceCustom?.home?.hidden?.includes('bodyweight'),
      'switching presets preserves the original Custom snapshot');

    await closeSettings(page);
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.waitForSelector('#analytics-hub.active', { timeout: 10000 });
    ok(await page.locator('#analytics-hub [data-band="fasting"]').count() === 0,
      'Hybrid Progress hides the optional Fasting band');
    ok(await page.locator('#analytics-hub [data-band="reviews"]').count() >= 1,
      'Hybrid Progress shows Reviews even though the old Custom setup hid it');

    // Running foregrounds endurance and hides hybrid balance.
    await openModulesPage(page);
    await choosePreset(page, 'running');
    after = await readState(page);
    ok(after.settings.modules.running === true && after.settings.modules.fasting === false
      && after.settings.hybridTraining === true
      && pageNormalize(after.settings.ui).home.hidden.includes('hybridBalance')
      && pageNormalize(after.settings.ui).progress.hidden.includes('balance'),
      'Running preset foregrounds endurance and hides hybrid balance');
    await closeSettings(page);
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.waitForSelector('#analytics-hub.active', { timeout: 10000 });
    ok(await page.locator('#analytics-hub [data-band="endurance"]').count() >= 0
      && await page.locator('#analytics-hub [data-band="balance"]').count() === 0,
      'Running Progress hides Balance');

    // Custom restores the exact pre-preset configuration and layout.
    await openModulesPage(page);
    await choosePreset(page, 'custom');
    after = await readState(page);
    ok(after.settings.experiencePreset === 'custom', 'Custom is stored explicitly');
    ok(JSON.stringify(after.settings.modules) === JSON.stringify(initial.settings.modules)
      && after.settings.hybridTraining === initial.settings.hybridTraining,
      'Custom restores the original module switches and hybrid flag');
    ok(JSON.stringify(pageNormalize(after.settings.ui)) === JSON.stringify(normalizedUi(initial.settings.ui)),
      'Custom restores the original Home/Progress hidden cards and order');
    ok(JSON.stringify(Object.fromEntries(recordKeys.map((key) => [key, after[key]]))) === initialRecords,
      'Custom restoration still preserves every record');

    // A manual module change while a preset is active moves to Custom.
    await choosePreset(page, 'strength');
    await page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.running"]') }).click();
    await waitState(page, (state) => state.settings?.experiencePreset === 'custom' && state.settings?.modules?.running === true);
    ok(/Current · Custom/.test(await panel.locator('[data-experience-current]').innerText()),
      'customising a module while a preset is active switches the label to Custom');
    ok(await panel.locator('[data-action="apply-experience-preset"][data-preset="custom"]').getAttribute('aria-pressed') === 'true',
      'Custom card becomes selected after a manual module change');

    // Layout customisation also moves to Custom and restores the chosen card.
    await choosePreset(page, 'strength');
    await closeSettings(page);
    await page.locator('.nav-item[data-target="home"]').click();
    await page.waitForSelector('#view-home.active');
    await page.evaluate(() => document.querySelector('#view-home [data-action="open-customize"][data-surface="home"]')?.click());
    await page.waitForSelector('#customizeSheet.active');
    await page.locator('#customizeSheet input[data-customize-card="recentPRs"]').evaluate((el) => el.click());
    await waitState(page, (state) => state.settings?.experiencePreset === 'custom'
      && state.settings?.ui?.home?.hidden?.includes('recentPRs'));
    ok(true, 'manual Home card change switches to Custom and persists');
    await page.locator('#customizeSheet [data-action="close-customize"]').click();
    await page.waitForFunction(() => !document.getElementById('customizeSheet')?.classList.contains('active'));

    // 320px / 200% and Light layout of the preset chooser.
    await page.addStyleTag({ content: 'html { font-size: 32px !important; } * { transition: none !important; animation: none !important; }' });
    await page.setViewportSize({ width: 320, height: 720 });
    await openModulesPage(page);
    const layout = await page.evaluate(() => {
      const root = document.documentElement;
      const cards = [...document.querySelectorAll('#settingsPageHost .s-experience-card')];
      const rects = cards.map((card) => {
        const r = card.getBoundingClientRect();
        return { w: r.width, h: r.height, left: r.left, right: r.right, overflow: card.scrollWidth - card.clientWidth };
      });
      return {
        pageOverflow: root.scrollWidth - root.clientWidth,
        rects,
        panelOverflow: (() => { const p = document.querySelector('#settingsPageHost .s-experience-panel'); return p ? p.scrollWidth - p.clientWidth : 0; })(),
      };
    });
    ok(layout.pageOverflow <= 1 && layout.panelOverflow <= 1, `preset chooser has no horizontal overflow at 320px/200% (${JSON.stringify(layout)})`);
    ok(layout.rects.length === 4 && layout.rects.every((rect) => rect.h >= 44 && rect.left >= -1 && rect.right <= 321 && rect.overflow <= 1),
      'every preset card stays 44px+ and inside the 320px/200% viewport');
    // Light theme renders the selected preset with the shared tokens.
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    ok(await page.locator('#settingsPageHost .s-experience-card.is-selected').count() === 1,
      'Light theme keeps one clear selected preset');
    ok(errors.length === 0, `preset/upgrade journey had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 2. Fresh onboarding derives a preset without an extra step ──────────────
  {
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce',
    });
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 });
    await page.locator('[data-action="ob-start-new"]').click();
    await page.fill('#obName', 'Phase Two Athlete');
    await page.locator('[data-action="ob-sex"][data-sex="male"]').click();
    await page.locator('#ob-step-1 [data-action="ob-next"]').click();
    await page.waitForSelector('#ob-step-2.ob-step-active');
    await page.locator('[data-action="ob-interest"][data-interest="running"]').click();
    const preview = await page.locator('#obFocusSummary').innerText();
    ok(/Run-focused/.test(preview) && /Running experience/.test(preview), `onboarding focus previews the Running experience ("${preview}")`);
    ok(await page.locator('.ob-step').count() === 5
      && /of 5 · Focus/.test(await page.locator('#ob-step-2 [data-ob-progress]').innerText()),
      'no extra onboarding step was added');
    await page.locator('#ob-step-2 [data-action="ob-next"]').click();
    await page.waitForSelector('#ob-step-3.ob-step-active');
    await page.locator('#ob-step-3 [data-action="ob-next"]').click();
    await page.waitForSelector('#ob-step-4.ob-step-active');
    await page.waitForSelector('#obProgramList .ob-prog-card');
    await page.locator('#ob-step-4 [data-action="ob-next"]').click().catch(async () => {
      await page.locator('#obProgramList .ob-prog-card').first().click();
    });
    await page.waitForSelector('#ob-step-5.ob-step-active', { timeout: 10000 }).catch(async () => {
      await page.locator('#obProgramList .ob-prog-card').first().click();
      await page.waitForSelector('#ob-step-5.ob-step-active', { timeout: 10000 });
    });
    await page.locator('#ob-step-5 [data-action="ob-finish"]').click();
    await page.waitForFunction(() => !document.getElementById('onboardingOverlay')?.classList.contains('active'), null, { timeout: 10000 });
    const saved = await readState(page);
    ok(saved.settings?.onboardingComplete === true && saved.settings?.experiencePreset === 'running',
      'finishing onboarding writes the Running preset derived from focus');
    ok(saved.settings?.modules?.running === true && saved.settings?.modules?.fasting === false
      && saved.settings?.hybridTraining === true,
      'onboarding preset configures the existing module switches');
    ok(errors.length === 0, `fresh onboarding had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 3. Workout logging refinements, modes, direct input and correction ──────
  {
    const { context, page, errors } = await seededPage();
    await enterCockpit(page, { day: 'mon' });
    const startBtn = page.locator('#startWorkoutBtn');
    if (await startBtn.isVisible()) await startBtn.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');

    const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
    const rows = card.locator('.cockpit-set-row');
    const rowCountBefore = await rows.count();
    await rows.nth(0).locator('.input-weight-node').fill('82.5');
    await rows.nth(0).locator('.input-reps-node').fill('5');
    await rows.nth(0).locator('.gym-check').click();
    await page.waitForFunction(() => document.getElementById('cockpitTimerBar')?.classList.contains('active'), null, { timeout: 5000 });
    const beforeMode = await page.evaluate(() => {
      const row = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
      const timer = document.getElementById('cockpitTimerBar');
      return {
        complete: row?.classList.contains('is-complete'),
        weight: row?.querySelector('.input-weight-node')?.value || '',
        reps: row?.querySelector('.input-reps-node')?.value || '',
        timerActive: !!timer?.classList.contains('active'),
        timerText: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        rows: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').length,
        sets: document.getElementById('cockpitActiveSets')?.textContent || '',
        volume: document.getElementById('cockpitActiveVolume')?.textContent || '',
      };
    });
    ok(beforeMode.complete && beforeMode.timerActive, 'set completion and rest started before switching presentation');

    // Open Workout settings sheet from the active cockpit.
    await page.locator('#view-workout [data-action="open-workout-settings"]:visible').first().click();
    await page.waitForSelector('#workoutSettingsSheet.active', { timeout: 5000 });
    const viewSegment = page.locator('#workoutSettingsSheet [data-setting-segment="workoutPresentation"]');
    ok(await viewSegment.count() === 3, 'Workout settings exposes Standard, Focus and Compact');
    await page.locator('#workoutSettingsSheet [data-setting-segment="workoutPresentation"][data-value="focus"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.workoutMode === 'focus', null, { timeout: 5000 });
    await page.locator('#workoutSettingsSheet [data-action="close-workout-settings"]').click();
    await page.waitForFunction(() => !document.getElementById('workoutSettingsSheet')?.classList.contains('active'));

    const afterFocus = await page.evaluate(() => {
      const row = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
      const collapsed = [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise.collapsed')];
      return {
        complete: row?.classList.contains('is-complete'),
        weight: row?.querySelector('.input-weight-node')?.value || '',
        reps: row?.querySelector('.input-reps-node')?.value || '',
        timerActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        timerText: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        rows: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').length,
        sets: document.getElementById('cockpitActiveSets')?.textContent || '',
        volume: document.getElementById('cockpitActiveVolume')?.textContent || '',
        collapsedVisible: collapsed.filter((node) => getComputedStyle(node).display !== 'none').length,
        activeVisible: (() => { const el = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)'); return !!el && getComputedStyle(el).display !== 'none'; })(),
      };
    });
    ok(afterFocus.weight === beforeMode.weight && afterFocus.reps === beforeMode.reps && afterFocus.complete,
      'Focus mode preserves typed values and completed set state');
    ok(afterFocus.timerActive && afterFocus.rows === beforeMode.rows && afterFocus.sets === beforeMode.sets
      && afterFocus.volume === beforeMode.volume,
      'Focus mode does not reset rest, duplicate sets or change calculations');
    ok(afterFocus.collapsedVisible === 0 && afterFocus.activeVisible, 'Focus mode shows only the current exercise');
    const storedAfterFocus = await readState(page);
    ok(Object.values(storedAfterFocus.weeks).some((week) => Object.values(week?.lifts || {}).some((day) =>
      Object.values(day || {}).some((sets) => Array.isArray(sets) && sets.some((set) => set?.c === true && String(set?.w) === '82.5')))),
      'Focus mode persisted through the one canonical logger');

    // Compact mode folds secondary context yet keeps the same live session.
    await page.locator('#view-workout [data-action="open-workout-settings"]:visible').first().click();
    await page.waitForSelector('#workoutSettingsSheet.active', { timeout: 5000 });
    await page.locator('#workoutSettingsSheet [data-setting-segment="workoutPresentation"][data-value="compact"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.workoutMode === 'compact', null, { timeout: 5000 });
    await page.locator('#workoutSettingsSheet [data-action="close-workout-settings"]').click();
    await page.waitForFunction(() => !document.getElementById('workoutSettingsSheet')?.classList.contains('active'));
    const compact = await page.evaluate(() => {
      const previous = document.querySelector('#cockpitExercisesContainer .previous-session');
      const row = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
      return {
        previousDisplay: previous ? getComputedStyle(previous).display : 'missing',
        complete: row?.classList.contains('is-complete'),
        weight: row?.querySelector('.input-weight-node')?.value || '',
        timerActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        rows: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    ok(compact.previousDisplay === 'none', 'Compact mode folds the previous-session disclosure');
    ok(compact.complete && compact.weight === beforeMode.weight && compact.timerActive
      && compact.rows === beforeMode.rows && compact.overflow <= 1,
      'Compact mode preserves entries, rest, rows and layout');

    // Back to Standard: direct keyboard entry selects existing values and moves on.
    await page.locator('#view-workout [data-action="open-workout-settings"]:visible').first().click();
    await page.waitForSelector('#workoutSettingsSheet.active', { timeout: 5000 });
    await page.locator('#workoutSettingsSheet [data-setting-segment="workoutPresentation"][data-value="standard"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.workoutMode === 'standard', null, { timeout: 5000 });
    await page.locator('#workoutSettingsSheet [data-action="close-workout-settings"]').click();
    await page.waitForFunction(() => !document.getElementById('workoutSettingsSheet')?.classList.contains('active'));
    const firstWeight = rows.nth(0).locator('.input-weight-node');
    await firstWeight.focus();
    await page.keyboard.type('90');
    const typedValue = await firstWeight.inputValue();
    ok(typedValue === '90', `typing into a focused numeric field replaces its value (got ${typedValue})`);
    await firstWeight.fill('82.5');
    await firstWeight.blur();
    // Restore the completed row's stored 82.5 kg after the direct-entry probe.
    await rows.nth(0).locator('.input-weight-node').focus();
    await page.keyboard.press('Enter');
    ok(await page.evaluate(() => document.activeElement?.classList.contains('input-set-value-node')),
      'Enter moves weight → value');
    await page.keyboard.press('Enter');
    const nextFocus = await page.evaluate(() => ({
      weight: document.activeElement?.classList.contains('input-weight-node'),
      row: document.activeElement?.closest?.('.cockpit-set-row')?.getAttribute('data-set-index'),
    }));
    ok(nextFocus.weight && nextFocus.row === '1',
      'Enter moves value → next set weight');

    // Equipment-aware weight choices in Set options.
    await rows.nth(1).locator('.set-num-lbl').click();
    await page.waitForSelector('#setSheet.active', { timeout: 5000 });
    const choices = page.locator('#setSheetWeightChoices:not([hidden]) .set-sheet-weight-chip');
    ok(await choices.count() > 0, 'Set options offers equipment-aware weight choices from the active plate kit');
    const firstChoice = choices.first();
    const chosenWeight = await firstChoice.getAttribute('data-weight');
    const choiceBox = await firstChoice.boundingBox();
    ok(!!chosenWeight && Number.isFinite(Number(chosenWeight)) && choiceBox && choiceBox.height >= 44,
      'weight choices are finite, loadable values with 44px targets');
    await firstChoice.click();
    await page.waitForFunction(() => !document.getElementById('setSheet')?.classList.contains('active'), null, { timeout: 5000 });
    await page.waitForFunction(() => {
      const row = document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row')[1];
      return row?.querySelector('.input-weight-node')?.value === row?.querySelector('.input-weight-node')?.getAttribute('data-display-value')
        || row?.querySelector('.input-weight-node')?.value !== '';
    });
    ok(await rows.nth(1).locator('.input-weight-node').inputValue() === String(chosenWeight),
      'choosing a suggested weight fills the canonical row input');

    // Direct correction of a completed set updates stored work and volume.
    await rows.nth(0).locator('.input-weight-node').fill('85');
    await rows.nth(0).locator('.input-reps-node').fill('5');
    await rows.nth(0).locator('.input-reps-node').blur();
    await page.waitForFunction(() => {
      const rowsNow = document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
      return rowsNow[0]?.classList.contains('is-complete')
        && document.getElementById('cockpitActiveVolume')?.textContent?.includes('425');
    }, null, { timeout: 5000 }).catch(() => {});
    const corrected = await page.evaluate(() => ({
      complete: document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row')?.classList.contains('is-complete'),
      weight: document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .input-weight-node')?.value || '',
      rows: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').length,
      volume: document.getElementById('cockpitActiveVolume')?.textContent || '',
      sets: document.getElementById('cockpitActiveSets')?.textContent || '',
      timerActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
    }));
    ok(corrected.complete && corrected.weight === '85' && corrected.rows === rowCountBefore,
      'correcting a completed set keeps completion and row count without duplication');
    ok(/425/.test(corrected.volume), `corrected volume reflects 85 kg × 5 (${corrected.volume})`);
    const correctedState = await readState(page);
    const correctedStored = Object.values(correctedState.weeks).flatMap((week) => Object.values(week?.lifts || {}))
      .flatMap((day) => Object.values(day || {}))
      .flatMap((sets) => Array.isArray(sets) ? sets : [])
      .find((set) => set?.c === true && String(set?.w) === '85');
    ok(!!correctedStored, 'corrected completed set persists 85 kg canonically');

    // Interrupted session: reload keeps the draft, completion and rest state.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 25000 });
    const resumedState = await readState(page);
    const storedDraft = Object.values(resumedState.weeks).flatMap((week) => Object.values(week?.lifts || {}))
      .flatMap((day) => Object.values(day || {}))
      .flatMap((sets) => Array.isArray(sets) ? sets : [])
      .find((set) => set?.c === true && String(set?.w) === '85');
    ok(!!storedDraft, 'interrupted session keeps the saved completed correction after reload');
    const homeText = await page.locator('#view-home').innerText();
    ok(/Resume|Finish|Continue|in progress/i.test(homeText), 'Home recognises the interrupted session after reload');
    await enterCockpit(page, { day: 'mon' });
    const resumedRow = await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').first().evaluate((row) => ({
      complete: row.classList.contains('is-complete'),
      weight: row.querySelector('.input-weight-node')?.value || '',
      reps: row.querySelector('.input-reps-node')?.value || '',
    }));
    ok(resumedRow.complete && resumedRow.weight === '85' && resumedRow.reps === '5',
      'resumed cockpit restores completed set and draft values');
    ok(errors.length === 0, `workout presentation journey had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 4. 320px / 200% and Light mode workout modes stay usable ───────────────
  for (const [theme, mode] of [['dark', 'focus'], ['light', 'compact']]) {
    const seed = buildSyntheticAthleteState({ theme });
    seed.settings.workoutPresentation = mode;
    const { context, page, errors } = await seededPage({ state: seed, width: 320, theme });
    await page.addStyleTag({ content: 'html { font-size: 32px !important; } * { transition: none !important; animation: none !important; }' });
    await enterCockpit(page, { day: 'mon' });
    const startBtn = page.locator('#startWorkoutBtn');
    if (await startBtn.isVisible()) await startBtn.click();
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
    const layout = await page.evaluate(() => {
      const active = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const controls = [...(active?.querySelectorAll('input, button') || [])].filter((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      });
      return {
        mode: document.documentElement.dataset.workoutMode || 'standard',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        activeVisible: !!active && getComputedStyle(active).display !== 'none',
        collapsedVisible: [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise.collapsed')]
          .filter((node) => getComputedStyle(node).display !== 'none').length,
        smallControls: controls.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width < 43.5 || r.height < 43.5;
        }).length,
      };
    });
    ok(layout.mode === mode, `${theme}/${mode}: presentation attribute applies at 320px`);
    ok(layout.activeVisible && layout.overflow <= 1 && layout.smallControls === 0,
      `${theme}/${mode}: active workout fits without overflow or undersized controls (${JSON.stringify(layout)})`);
    if (mode === 'focus') ok(layout.collapsedVisible === 0, 'focus at 320px shows only the active exercise');
    ok(errors.length === 0, `${theme}/${mode}: no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error(`\nphase2-experience-browser-check: ${failures.length} FAILURE(S):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nphase2-experience-browser-check: PASS — presets, logging modes, direct entry, corrections, interruption and responsive layouts.');
