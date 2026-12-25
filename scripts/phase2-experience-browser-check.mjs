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
import { applyExperiencePreset } from '../js/experience-presets.js';
import { buildBackupArchiveBytes } from '../js/portability/backup-archive.js';
import { FIXTURE_ROUTINE } from './lib/restore-continuity-fixture.mjs';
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
async function openEquipmentPage(page) {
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
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="once.equipment"]', { timeout: 5000 });
  await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="once.equipment"]').click();
  await page.waitForSelector('#settingsEquipmentProfile', { timeout: 5000 });
}
async function openDataPage(page) {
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
  const direct = page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
  if (await direct.count()) {
    await direct.first().click();
  } else {
    await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="data-storage"]').click();
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]', { timeout: 5000 });
    await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]').click();
  }
  await page.waitForSelector('#settingsImportFile', { state: 'attached', timeout: 5000 });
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
  const homeDefault = ['weekStrip', 'insight', 'recovery', 'strengthWeek', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'];
  const progressDefault = ['pulse', 'readiness', 'exercises', 'muscles', 'body', 'reviews', 'balance', 'endurance', 'fasting'];
  const complete = (order, all) => {
    const out = [];
    for (const id of Array.isArray(order) ? order : []) if (all.includes(id) && !out.includes(id)) out.push(id);
    for (const id of all) if (!out.includes(id)) out.push(id);
    return out;
  };
  // The approved Studio 3.0 reading order pins the weekly calendar first while
  // preserving the relative order of every other saved module.
  const homeOrder = complete(ui?.home?.order, homeDefault);
  return {
    home: { hidden: homeHidden, order: ['weekStrip', ...homeOrder.filter((id) => id !== 'weekStrip')] },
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
    seed.garmin = { configured: true, connected: true, syncHealth: true, syncActivities: true, lastSync: 1700000000000 };
    seed.healthConnect = { connected: true, lastSync: 1700000000001, hrv: [], restingHR: [], sleep: [], steps: [{ date: '2026-11-29', value: 7200, count: 7200 }], syncFields: { steps: true, restingHR: true, hrv: true, sleep: true }, fieldStatus: {} };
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
    ok(rootData.moduleRunning === 'off' && rootData.moduleFasting === 'off' && rootData.moduleHealth === 'on'
      && rootData.moduleRecovery === 'on' && rootData.hybrid === 'off',
      'Strength preset hides Running, Fasting and hybrid presentation while keeping Recovery and connected Health on');
    ok(after.settings.modules.recovery === true && after.settings.modules.running === false && after.settings.modules.health === true,
      'Strength module switches are stored without changing health');
    ok(await panel.locator('[data-action="apply-experience-preset"][data-preset="strength"]').getAttribute('aria-pressed') === 'true',
      'selected preset card reports aria-pressed');
    ok(/Current · Strength/.test(await panel.locator('[data-experience-current]').innerText()), 'panel updates its current label');
    ok(JSON.stringify(Object.fromEntries(recordKeys.map((key) => [key, after[key]]))) === initialRecords,
      'Strength preset preserves every training record (weeks, runs, fasting, body, wellness)');
    ok(after.settings.experienceCustom?.modules?.running === true
      && (after.settings.experienceCustom?.ui?.home?.hidden?.includes('bodyweight')
        || after.settings.experienceCustom?.home?.hidden?.includes('bodyweight'))
      && !('health' in (after.settings.experienceCustom?.modules || {})),
      'the previous Custom setup is saved without storing health');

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

    // Distinct Restore previous layout action returns to the saved Custom setup.
    await openModulesPage(page);
    const restoreAction = panel.locator('[data-action="restore-experience-layout"]');
    ok(await restoreAction.isVisible(), 'a distinct Restore previous layout action is offered while a preset is active');
    await restoreAction.click();
    await waitState(page, (state) => state.settings?.experiencePreset === 'custom');
    await page.waitForFunction(() => document.querySelector('#settingsPageHost [data-experience-current]')?.textContent?.includes('Custom'));
    after = await readState(page);
    ok(after.settings.experiencePreset === 'custom', 'Custom is stored explicitly after restore');
    ok(JSON.stringify(after.settings.modules) === JSON.stringify(initial.settings.modules)
      && after.settings.hybridTraining === initial.settings.hybridTraining,
      'Restore previous layout restores the original module switches and hybrid flag');
    ok(JSON.stringify(pageNormalize(after.settings.ui)) === JSON.stringify(normalizedUi(initial.settings.ui)),
      'Restore previous layout restores the original Home/Progress hidden cards and order');
    ok(JSON.stringify(Object.fromEntries(recordKeys.map((key) => [key, after[key]]))) === initialRecords,
      'Restore previous layout preserves every record');
    const beforeRepeatedCustom = JSON.stringify({ ui: after.settings.ui, custom: after.settings.experienceCustom, modules: after.settings.modules });
    await choosePreset(page, 'custom');
    after = await readState(page);
    ok(JSON.stringify({ ui: after.settings.ui, custom: after.settings.experienceCustom, modules: after.settings.modules }) === beforeRepeatedCustom,
      'selecting the already-active Custom preset is idempotent');

    // A manual module change while a preset is active moves to Custom and
    // refreshes the snapshot; clicking Custom again must not overwrite it.
    await choosePreset(page, 'strength');
    await page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.running"]') }).click();
    await waitState(page, (state) => state.settings?.experiencePreset === 'custom' && state.settings?.modules?.running === true);
    ok(/Current · Custom/.test(await panel.locator('[data-experience-current]').innerText()),
      'customising a module while a preset is active switches the label to Custom');
    ok(await panel.locator('[data-action="apply-experience-preset"][data-preset="custom"]').getAttribute('aria-pressed') === 'true',
      'Custom card becomes selected after a manual module change');
    ok((await readState(page)).settings.experienceCustom?.modules?.running === true,
      'manual module change refreshes the saved Custom snapshot');
    await choosePreset(page, 'custom');
    after = await readState(page);
    ok(after.settings.modules.running === true && after.settings.experiencePreset === 'custom',
      'clicking active Custom does not restore a stale snapshot over the manual change');

    // Layout customisation also moves to Custom and refreshes the snapshot.
    await choosePreset(page, 'strength');
    await closeSettings(page);
    await page.locator('.nav-item[data-target="home"]').click();
    await page.waitForSelector('#view-home.active');
    await page.evaluate(() => document.querySelector('#view-home [data-action="open-customize"][data-surface="home"]')?.click());
    await page.waitForSelector('#customizeSheet.active');
    await page.locator('#customizeSheet input[data-customize-card="recentPRs"]').evaluate((el) => el.click());
    await waitState(page, (state) => state.settings?.experiencePreset === 'custom'
      && state.settings?.ui?.home?.hidden?.includes('recentPRs'));
    ok((await readState(page)).settings.experienceCustom?.home?.hidden?.includes('recentPRs') === true,
      'manual Home card change refreshes the Custom snapshot');
    await page.locator('#customizeSheet [data-action="close-customize"]').click();
    await page.waitForFunction(() => !document.getElementById('customizeSheet')?.classList.contains('active'));
    await openModulesPage(page);
    await choosePreset(page, 'custom');
    after = await readState(page);
    ok(after.settings.ui?.home?.hidden?.includes('recentPRs') === true,
      'repeated active Custom selection preserves recent manual layout changes');

    // Health integrations stay separate from presets: explicit disablement is
    // never re-enabled and provider credentials/history are untouched.
    const healthSwitch = page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.health"]') });
    await healthSwitch.click();
    await waitState(page, (state) => state.settings?.modules?.health === false);
    const providersBefore = JSON.stringify({ garmin: (await readState(page)).garmin, healthConnect: (await readState(page)).healthConnect });
    for (const preset of ['strength', 'hybrid', 'running', 'custom']) {
      await choosePreset(page, preset);
      const checked = await readState(page);
      ok(checked.settings.modules.health === false
        && JSON.stringify({ garmin: checked.garmin, healthConnect: checked.healthConnect }) === providersBefore,
        `${preset} preserves explicit Health disablement and provider history`);
    }
    const healthData = await page.evaluate(() => ({ ...document.documentElement.dataset }));
    ok(healthData.moduleHealth === 'off', 'Health stays off in the live DOM after preset switches');
    await healthSwitch.click();
    await waitState(page, (state) => state.settings?.modules?.health === true);
    ok((await page.evaluate(() => document.documentElement.dataset.moduleHealth)) === 'on',
      're-enabling Health restores the live module state normally');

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
      const active = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const collapsedHeader = document.querySelector('#cockpitExercisesContainer .cockpit-exercise.collapsed .cockpit-header');
      return {
        complete: row?.classList.contains('is-complete'),
        weight: row?.querySelector('.input-weight-node')?.value || '',
        reps: row?.querySelector('.input-reps-node')?.value || '',
        timerActive: !!timer?.classList.contains('active'),
        timerText: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        rows: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').length,
        sets: document.getElementById('cockpitActiveSets')?.textContent || '',
        volume: document.getElementById('cockpitActiveVolume')?.textContent || '',
        activeHeight: active ? Math.round(active.getBoundingClientRect().height) : 0,
        collapsedHeaderHeight: collapsedHeader ? Math.round(collapsedHeader.getBoundingClientRect().height) : 0,
      };
    });
    ok(beforeMode.complete && beforeMode.timerActive, 'set completion and rest started before switching presentation');
    // Pause state and scroll position must survive presentation-only switches.
    await page.evaluate(() => window.scrollTo(0, 160));
    await page.waitForFunction(() => window.scrollY > 0);
    await page.locator('#restPauseBtn').click();
    await page.waitForFunction(() => document.getElementById('restPauseBtn')?.getAttribute('aria-pressed') === 'true');
    const beforeSwitch = await page.evaluate(() => ({
      scrollY: Math.round(window.scrollY),
      restPausePressed: document.getElementById('restPauseBtn')?.getAttribute('aria-pressed') || '',
      timerText: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
    }));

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
      const previous = document.querySelector('#cockpitExercisesContainer .previous-session');
      const active = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return {
        complete: row?.classList.contains('is-complete'),
        weight: row?.querySelector('.input-weight-node')?.value || '',
        reps: row?.querySelector('.input-reps-node')?.value || '',
        timerActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        timerText: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        restPausePressed: document.getElementById('restPauseBtn')?.getAttribute('aria-pressed') || '',
        scrollY: Math.round(window.scrollY),
        rows: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').length,
        sets: document.getElementById('cockpitActiveSets')?.textContent || '',
        volume: document.getElementById('cockpitActiveVolume')?.textContent || '',
        collapsedVisible: collapsed.filter((node) => getComputedStyle(node).display !== 'none').length,
        activeVisible: (() => !!active && getComputedStyle(active).display !== 'none')(),
        previousDisplay: previous ? getComputedStyle(previous).display : 'missing',
        previousText: previous?.querySelector('summary')?.textContent?.trim() || '',
        activeHeight: active ? Math.round(active.getBoundingClientRect().height) : 0,
      };
    });
    ok(afterFocus.weight === beforeMode.weight && afterFocus.reps === beforeMode.reps && afterFocus.complete,
      'Focus mode preserves typed values and completed set state');
    ok(afterFocus.timerActive && afterFocus.rows === beforeMode.rows && afterFocus.sets === beforeMode.sets
      && afterFocus.volume === beforeMode.volume,
      'Focus mode does not reset rest, duplicate sets or change calculations');
    ok(afterFocus.collapsedVisible === 0 && afterFocus.activeVisible, 'Focus mode shows only the current exercise');
    ok(afterFocus.previousDisplay !== 'none' && /Last performed/i.test(afterFocus.previousText),
      'Focus mode keeps previous performance prominent');
    ok(afterFocus.restPausePressed === 'true' && afterFocus.timerText === beforeSwitch.timerText
      && afterFocus.timerActive,
      'Focus mode preserves paused rest state and timer readout');
    ok(Math.abs(afterFocus.scrollY - beforeSwitch.scrollY) <= 2,
      `Focus mode preserves scroll position (${beforeSwitch.scrollY} → ${afterFocus.scrollY})`);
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
      const active = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const collapsedHeader = document.querySelector('#cockpitExercisesContainer .cockpit-exercise.collapsed .cockpit-header');
      return {
        previousDisplay: previous ? getComputedStyle(previous).display : 'missing',
        complete: row?.classList.contains('is-complete'),
        weight: row?.querySelector('.input-weight-node')?.value || '',
        timerActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        restPausePressed: document.getElementById('restPauseBtn')?.getAttribute('aria-pressed') || '',
        timerText: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        scrollY: Math.round(window.scrollY),
        rows: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        activeHeight: active ? Math.round(active.getBoundingClientRect().height) : 0,
        collapsedHeaderHeight: collapsedHeader ? Math.round(collapsedHeader.getBoundingClientRect().height) : 0,
      };
    });
    ok(compact.previousDisplay === 'none', 'Compact mode folds the previous-session disclosure');
    ok(compact.complete && compact.weight === beforeMode.weight && compact.timerActive
      && compact.rows === beforeMode.rows && compact.overflow <= 1,
      'Compact mode preserves entries, rest, rows and layout');
    ok(compact.restPausePressed === 'true' && compact.timerText === beforeSwitch.timerText,
      'Compact mode preserves paused rest state');
    ok(Math.abs(compact.scrollY - beforeSwitch.scrollY) <= 2,
      `Compact mode preserves scroll position (${beforeSwitch.scrollY} → ${compact.scrollY})`);
    ok(compact.activeHeight < beforeMode.activeHeight || beforeMode.activeHeight === 0,
      `Compact mode is denser than Standard (${beforeMode.activeHeight} → ${compact.activeHeight} px)`);
    ok(beforeMode.collapsedHeaderHeight === 0 || compact.collapsedHeaderHeight <= beforeMode.collapsedHeaderHeight,
      `Compact mode keeps collapsed exercise headers at least as compact (${beforeMode.collapsedHeaderHeight} → ${compact.collapsedHeaderHeight} px)`);

    // Back to Standard: direct keyboard entry selects existing values and moves on.
    await page.locator('#view-workout [data-action="open-workout-settings"]:visible').first().click();
    await page.waitForSelector('#workoutSettingsSheet.active', { timeout: 5000 });
    await page.locator('#workoutSettingsSheet [data-setting-segment="workoutPresentation"][data-value="standard"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.workoutMode === 'standard', null, { timeout: 5000 });
    await page.locator('#workoutSettingsSheet [data-action="close-workout-settings"]').click();
    await page.waitForFunction(() => !document.getElementById('workoutSettingsSheet')?.classList.contains('active'));
    const afterStandard = await page.evaluate(() => ({
      scrollY: Math.round(window.scrollY),
      restPausePressed: document.getElementById('restPauseBtn')?.getAttribute('aria-pressed') || '',
    }));
    ok(afterStandard.restPausePressed === 'true' && Math.abs(afterStandard.scrollY - beforeSwitch.scrollY) <= 2,
      'Standard mode preserves paused rest state and scroll position');
    await page.locator('#restPauseBtn').click();
    await page.waitForFunction(() => document.getElementById('restPauseBtn')?.getAttribute('aria-pressed') === 'false');
    ok(await page.evaluate(() => !!document.getElementById('cockpitTimerBar')?.classList.contains('active')),
      'rest timer can resume after presentation switches');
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
    // Manual entry remains available alongside suggested chips.
    await rows.nth(1).locator('.input-weight-node').fill('77.7');
    await rows.nth(1).locator('.input-weight-node').blur();
    await waitState(page, (state) => Object.values(state.weeks || {}).some((week) => Object.values(week?.lifts || {})
      .some((day) => Object.values(day || {}).some((sets) => Array.isArray(sets) && sets.some((set) => String(set?.w) === '77.7')))));
    ok(await rows.nth(1).locator('.input-weight-node').inputValue() === '77.7',
      'manual weight entry remains editable after using a suggested chip');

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

  // ── 4. 320/390/412px at 200% text: every presentation stays usable ────────
  for (const mode of ['standard', 'focus', 'compact']) {
    for (const width of [320, 390, 412]) {
      const theme = width === 390 ? 'light' : 'dark';
      const seed = buildSyntheticAthleteState({ theme });
      seed.settings.workoutPresentation = mode;
      const { context, page, errors } = await seededPage({ state: seed, width, theme });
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
        const previous = active?.querySelector('.previous-session');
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
          previousDisplay: previous ? getComputedStyle(previous).display : 'missing',
          previousText: previous?.querySelector('summary')?.textContent?.trim() || '',
        };
      });
      ok(layout.mode === mode, `${theme}/${mode}/${width}px@200%: presentation attribute applies`);
      ok(layout.activeVisible && layout.overflow <= 1 && layout.smallControls === 0,
        `${theme}/${mode}/${width}px@200%: active workout fits without overflow or undersized controls (${JSON.stringify(layout)})`);
      if (mode === 'focus') {
        ok(layout.collapsedVisible === 0 && layout.previousDisplay !== 'none' && /Last performed/i.test(layout.previousText),
          `focus at ${width}px@200% shows only the active exercise and previous performance`);
      }
      if (mode === 'compact') {
        ok(layout.previousDisplay === 'none', `compact at ${width}px@200% folds secondary previous-session detail`);
      }
      ok(errors.length === 0, `${theme}/${mode}/${width}px@200%: no page errors (${errors.join('; ') || 'none'})`);
      await context.close();
    }
  }

  // ── 4b. Routine one-off diagnostic keeps header controls inside the card ─
  // A routine-started session carries a long one-off session key in its target
  // explanation. Standard view must still fit the 44px superset/settings
  // controls inside the card at narrow widths and large text.
  for (const [width, zoom] of [[320, false], [390, false], [412, false], [320, true], [390, true]]) {
    const theme = width === 390 ? 'light' : 'dark';
    const seed = buildSyntheticAthleteState({ theme });
    seed.routines = [FIXTURE_ROUTINE];
    const { context, page, errors } = await seededPage({ state: seed, width, theme });
    if (zoom) await page.addStyleTag({ content: 'html { font-size: 32px !important; } * { transition: none !important; animation: none !important; }' });
    await page.locator('.nav-item[data-target="workout"]').click();
    await page.waitForSelector('#trainLanding .tl-routine-quick__start[data-routine-id="rtn_fixture_push"]', { timeout: 10000 });
    await page.locator('#trainLanding .tl-routine-quick__start[data-routine-id="rtn_fixture_push"]').click();
    await page.waitForSelector('#view-workout.active', { timeout: 15000 });
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-ex-diagnostic', { timeout: 10000 });
    await page.waitForTimeout(350);
    const layout = await page.evaluate(() => {
      const active = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const card = active?.getBoundingClientRect();
      const header = active?.querySelector('.cockpit-header');
      const controls = [...(active?.querySelectorAll('.cockpit-header .btn-ss-link, .cockpit-header .btn-ex-config') || [])]
        .map((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return {
            cls: el.className,
            visible: rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden',
            left: rect.left, right: rect.right, top: rect.top, height: rect.height,
          };
        });
      const diagnostic = active?.querySelector('.cockpit-ex-diagnostic')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        card: card ? { left: card.left, right: card.right } : null,
        headerOverflow: header ? header.scrollWidth - header.clientWidth : 0,
        controls,
        diagnosticInside: !!diagnostic && !!card && diagnostic.left >= card.left - 1 && diagnostic.right <= card.right + 1,
      };
    });
    ok(layout.overflow <= 1 && layout.headerOverflow <= 1 && !!layout.card
      && layout.controls.length === 2 && layout.controls.every((control) => control.visible
        && control.height >= 43.5 && control.left >= layout.card.left - 1 && control.right <= layout.card.right + 1),
      `routine diagnostic at ${width}px${zoom ? '@200%' : ''}: header controls stay inside the card (${JSON.stringify(layout)})`);
    ok(layout.diagnosticInside, `routine diagnostic at ${width}px${zoom ? '@200%' : ''} stays inside the card`);
    ok(errors.length === 0, `routine diagnostic at ${width}px${zoom ? '@200%' : ''}: no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 5. Equipment-aware weight selection: independent sides + profile switch ─
  {
    const seed = buildSyntheticAthleteState({ theme: 'dark' });
    seed.settings.equipmentProfiles[0].equipment = {
      barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true, bench: true, bands: true, machine: true,
    };
    seed.settings.equipmentProfiles[0].dumbbells = { kg: [10, 15, 20, 25, 30, 35], lb: [20, 25, 30, 35] };
    seed.settings.equipmentProfiles[0].plateSetup.kg = {
      bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: { 20: 1 },
    };
    seed.settings.equipmentProfiles[0].plateSetup.lb = {
      bar: 45, plates: [45, 35, 25, 10, 5], counts: {},
    };
    seed.settings.equipmentProfiles[0].machineStacks = { cable_triceps_pushdown: { unit: 'kg', weights: [15, 20, 25, 30, 35] } };
    seed.settings.equipmentProfiles.push({
      id: 'eq_phase2_home', name: 'Home gym',
      equipment: { barbell: false, rack: false, dumbbells: true, cables: false, pullupBar: true, bench: true, bands: true, machine: false },
      bandWeights: { L: 5, M: 12, H: 25 },
      plateSetup: {
        kg: { bar: 15, plates: [20, 10, 5], counts: { '20': 2, '10': 1, '5': 0 } },
        lb: { bar: 35, plates: [25, 10, 5], counts: {} },
      },
      dumbbells: { kg: [12.5, 17.5, 22.5], lb: [15, 25, 35] },
      machineStacks: {},
    });
    seed.customPrograms[0].days.mon.lifts = ['One-Arm Dumbbell Row', 'Walking Lunge'];
    seed.customPrograms[0].prescriptions.mon = {
      'One-Arm Dumbbell Row': { sets: 2, reps: 8, restSec: 90 },
      'Walking Lunge': { sets: 2, reps: 10, restSec: 90 },
    };
    seed.weeks['5'].lifts.mon = {
      'One-Arm Dumbbell Row': [{ r: '' }, { r: '' }],
      'Walking Lunge': [{ r: '' }, { r: '' }],
    };
    seed.weeks['5'].liftOrder.mon = ['One-Arm Dumbbell Row', 'Walking Lunge'];
    const { context, page, errors } = await seededPage({ state: seed });
    await enterCockpit(page, { day: 'mon' });
    if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
    const row = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').first();
    await row.locator('.set-num-lbl').click();
    await page.waitForSelector('#setSheet.active', { timeout: 5000 });
    await page.locator('#setSheet [data-action="set-sheet-sides"][data-sides="independent"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .input-side-weight-node').length === 2, null, { timeout: 5000 });
    if (await page.locator('#setSheet.active').count()) {
      await page.locator('#setSheet [data-action="close-set-sheet"]').first().click();
      await page.waitForFunction(() => !document.getElementById('setSheet')?.classList.contains('active'), null, { timeout: 5000 });
    }
    const sideRow = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').first();
    await sideRow.locator('.set-num-lbl').click();
    await page.waitForSelector('#setSheet.active', { timeout: 5000 });
    const sideLabels = await page.locator('#setSheetWeightChoiceList .set-sheet-weight-group__label').allTextContents();
    const sideChips = page.locator('#setSheetWeightChoices:not([hidden]) .set-sheet-weight-chip');
    ok(sideLabels.length === 2 && /Left side/i.test(sideLabels[0]) && /Right side/i.test(sideLabels[1]),
      `independent L/R set offers separate side suggestion groups (${sideLabels.join(', ')})`);
    ok(await sideChips.count() >= 2, 'independent sides receive achievable dumbbell choices');
    const leftChip = page.locator('#setSheetWeightChoices .set-sheet-weight-chip[data-side="left"]').first();
    const leftValue = await leftChip.getAttribute('data-weight');
    await leftChip.click();
    await page.waitForFunction(() => !document.getElementById('setSheet')?.classList.contains('active'), null, { timeout: 5000 });
    ok(await sideRow.locator('.input-side-weight-node[data-side="left"]').inputValue() === String(leftValue),
      'choosing a Left suggestion fills the independent left side only');
    ok(await sideRow.locator('.input-side-weight-node[data-side="right"]').inputValue() === '',
      'independent right side remains untouched');
    await sideRow.locator('.set-num-lbl').click();
    await page.waitForSelector('#setSheet.active', { timeout: 5000 });
    const rightChip = page.locator('#setSheetWeightChoices .set-sheet-weight-chip[data-side="right"]').first();
    await rightChip.click();
    await page.waitForFunction(() => !document.getElementById('setSheet')?.classList.contains('active'), null, { timeout: 5000 });
    ok((await sideRow.locator('.input-side-weight-node[data-side="right"]').inputValue()).length > 0,
      'choosing a Right suggestion fills the independent right side');
    await waitState(page, (state) => Object.values(state.weeks || {}).some((week) => Object.values(week?.lifts || {})
      .some((day) => Object.values(day || {}).some((sets) => Array.isArray(sets)
        && sets.some((set) => set?.sides?.left?.w && set?.sides?.right?.w)))));
    // Switching equipment profile changes achievable suggestions but never
    // rewrites stored sets/history.
    if (await page.locator('#workoutSettingsSheet.active').count()) {
      await page.locator('#workoutSettingsSheet [data-action="close-workout-settings"]').click();
      await page.waitForFunction(() => !document.getElementById('workoutSettingsSheet')?.classList.contains('active'), null, { timeout: 5000 });
    }
    await openEquipmentPage(page);
    const beforeSwitch = await readState(page);
    await page.selectOption('#settingsEquipmentProfile', 'eq_phase2_home');
    await waitState(page, (state) => state.settings?.activeEquipmentProfileId === 'eq_phase2_home');
    const afterSwitch = await readState(page);
    const historyOf = (state) => JSON.stringify({
      weeks: Object.fromEntries(Object.entries(state.weeks || {}).map(([key, week]) => [key, {
        lifts: week?.lifts, runSessions: week?.runSessions, notes: week?.notes, gymStats: week?.gymStats,
      }])),
      bodyWeightLog: state.bodyWeightLog,
      wellnessLog: state.wellnessLog,
      bodyMeasurements: state.bodyMeasurements,
      activations: state.activations,
    });
    ok(historyOf(afterSwitch) === historyOf(beforeSwitch),
      'switching equipment profile leaves logged sets and history unchanged');
    ok(afterSwitch.settings.activeEquipmentProfileId === 'eq_phase2_home'
      && beforeSwitch.settings.activeEquipmentProfileId !== 'eq_phase2_home'
      && JSON.stringify(afterSwitch.settings.equipmentProfiles) === JSON.stringify(beforeSwitch.settings.equipmentProfiles),
      'equipment profile switch only changes the active profile id without rewriting history');
    await closeSettings(page);
    ok(errors.length === 0, `equipment weight-selection journey had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 6. Backup restore preserves new preset & presentation preferences ─────
  {
    const backupSeed = buildSyntheticAthleteState({ theme: 'dark' });
    backupSeed.settings.name = 'Restored Preset Athlete';
    backupSeed.settings.modules = { running: true, fasting: true, health: false, recovery: true };
    applyExperiencePreset(backupSeed, 'strength');
    applyExperiencePreset(backupSeed, 'hybrid');
    backupSeed.settings.workoutPresentation = 'focus';
    const expectedCustom = JSON.parse(JSON.stringify(backupSeed.settings.experienceCustom));
    const archive = await buildBackupArchiveBytes(backupSeed);
    const localSeed = buildSyntheticAthleteState({ theme: 'dark' });
    localSeed.settings.name = 'Local Before Restore';
    const { context, page, errors } = await seededPage({ state: localSeed });
    await openDataPage(page);
    await page.setInputFiles('#settingsImportFile', {
      name: 'phase2-preset-backup.ohb',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(archive.bytes),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    await page.locator('#importSheet [data-imp-mode="replace"]').click();
    await page.waitForSelector('#importConfirmInput', { timeout: 5000 });
    await page.fill('#importConfirmInput', 'REPLACE');
    await page.locator('#importSheetPrimary').click();
    await page.waitForSelector('#importResultSummary', { timeout: 25000 });
    const imported = await readState(page);
    ok(imported.settings?.name === 'Restored Preset Athlete', 'backup restore adopts the saved profile');
    ok(imported.settings?.experiencePreset === 'hybrid'
      && imported.settings?.workoutPresentation === 'focus'
      && imported.settings?.modules?.health === false
      && imported.settings?.modules?.fasting === false,
      'backup restore preserves the active preset, workout view and health disablement');
    ok(JSON.stringify(imported.settings?.experienceCustom) === JSON.stringify(expectedCustom),
      'backup restore preserves the saved Custom layout snapshot');
    const restoredRecord = Object.values(imported.weeks || {})
      .flatMap((week) => Object.values(week?.lifts || {}))
      .flatMap((day) => Object.values(day || {}))
      .flatMap((sets) => Array.isArray(sets) ? sets : [])
      .find((set) => set?.c === true && String(set?.w) === '82.5');
    ok(!!restoredRecord, 'backup restore keeps recorded training history');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => null),
      page.locator('#importReloadBtn').click(),
    ]);
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active')
      || document.getElementById('settingsOverlay')?.classList.contains('active'), null, { timeout: 25000 });
    const afterReload = await readState(page);
    ok(afterReload.settings?.experiencePreset === 'hybrid'
      && afterReload.settings?.workoutPresentation === 'focus'
      && afterReload.settings?.modules?.health === false,
      'restored preset preferences persist across reload');
    await openModulesPage(page);
    ok(/Current · Hybrid/.test(await page.locator('#settingsPageHost [data-experience-current]').innerText()),
      'Modules page shows the restored Hybrid preset');
    await choosePreset(page, 'custom');
    const restoredCustom = await readState(page);
    ok(restoredCustom.settings?.experiencePreset === 'custom'
      && restoredCustom.settings?.modules?.fasting === true
      && restoredCustom.settings?.modules?.health === false,
      'Custom restore after backup keeps the restored layout and explicit health disablement');
    await closeSettings(page);
    ok(errors.length === 0, `backup restore journey had no page errors (${errors.join('; ') || 'none'})`);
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
