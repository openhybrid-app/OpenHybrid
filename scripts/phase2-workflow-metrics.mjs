// @ts-check
// =============================================================================
// PHASE 2 — workflow efficiency measurements (baseline 0.36.1 vs candidate)
//
// Real Chromium against an isolated server serving `--root` (defaults to this
// repository). Reports click/key/change counts and wall-clock time for the
// representative daily journeys, plus an offline heavy-history Progress load.
// This is evidence tooling, not a pass/fail gate.
//
//   node scripts/phase2-workflow-metrics.mjs --root=/path/to/tree --label=baseline
// =============================================================================
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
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
const LABEL = arg('label', 'candidate');
const OUT = arg('out', '');
const runtime = await resolveChromium();
if (!runtime) process.exit(1);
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
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const results = {};

async function seeded(options = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce',
  });
  if (!options.fresh) {
    const state = options.state || buildSyntheticAthleteState({ theme: 'dark' });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [KEY, JSON.stringify(state)]);
  }
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  await context.addInitScript(() => {
    const counters = { clicks: 0, keys: 0, changes: 0, inputs: 0 };
    window.__phase2Metrics = counters;
    document.addEventListener('click', (event) => { if (event.isTrusted) counters.clicks += 1; }, true);
    document.addEventListener('keydown', (event) => {
      if (event.isTrusted && !['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(event.key)) counters.keys += 1;
    }, true);
    document.addEventListener('change', (event) => { if (event.isTrusted) counters.changes += 1; }, true);
    document.addEventListener('input', (event) => { if (event.isTrusted) counters.inputs += 1; }, true);
  });
  const page = await context.newPage();
  if (!options.fresh) {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 25000 });
    await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  }
  return { context, page };
}
async function resetCounters(page) {
  await page.evaluate(() => {
    const counters = window.__phase2Metrics;
    if (counters) counters.clicks = counters.keys = counters.changes = counters.inputs = 0;
  });
}
async function counters(page) {
  return page.evaluate(() => ({ ...window.__phase2Metrics }));
}
async function measure(label, fn) {
  results[label] = { ms: 0, error: null };
  const start = performance.now();
  let error = null;
  try { await fn(); } catch (caught) { error = caught instanceof Error ? caught.message : String(caught); }
  const ms = Math.round(performance.now() - start);
  results[label].ms = ms;
  results[label].error = error;
  console.log(`${LABEL} · ${label}: ${ms} ms${error ? ` (ERROR: ${error})` : ''}`);
}

async function closeSettings(page) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) break;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]:visible').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(120);
  }
  const close = page.locator('#settingsOverlay [data-action="close-settings"]:visible').first();
  if (await close.count()) await close.click();
  else await page.evaluate(() => document.querySelector('#settingsOverlay [data-action="close-settings"]')?.click());
  await page.waitForFunction(() => !document.getElementById('settingsOverlay')?.classList.contains('active'), null, { timeout: 5000 });
}

async function workflowNewStrengthAthlete() {
  let page;
  let context;
  await measure('new_strength_athlete_first_workout', async () => {
    ({ context, page } = await seeded({ fresh: true }));
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 });
    await resetCounters(page);
    await page.locator('[data-action="ob-start-new"]').click();
    await page.fill('#obName', 'Metric Athlete');
    await page.locator('[data-action="ob-sex"][data-sex="male"]').click();
    await page.locator('#ob-step-1 [data-action="ob-next"]').click();
    await page.waitForSelector('#ob-step-2.ob-step-active');
    await page.locator('[data-action="ob-interest"][data-interest="strength"]').click();
    await page.locator('#ob-step-2 [data-action="ob-next"]').click();
    await page.waitForSelector('#ob-step-3.ob-step-active');
    await page.locator('#ob-step-3 [data-action="ob-next"]').click();
    await page.waitForSelector('#ob-step-4.ob-step-active');
    await page.waitForSelector('#obProgramList .ob-prog-card');
    await page.locator('#obProgramList .ob-prog-card').first().click();
    await page.waitForSelector('#ob-step-5.ob-step-active', { timeout: 10000 });
    await page.locator('#ob-step-5 [data-action="ob-finish"]').click();
    await page.waitForFunction(() => !document.getElementById('onboardingOverlay')?.classList.contains('active'), null, { timeout: 10000 });
    await page.waitForSelector('#view-home.active');
    const primary = page.locator('#homePrimaryCta');
    if (!(await primary.count())) throw new Error('Home has no primary action after onboarding');
    await primary.click();
    await page.waitForSelector('#view-workout.active', { timeout: 15000 });
    if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)', { timeout: 10000 });
    const use = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-focus__use');
    if (await use.count()) await use.first().click();
    const firstRow = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').first();
    const weight = firstRow.locator('.input-weight-node');
    if (await weight.count()) await weight.fill('40');
    else await firstRow.locator('.input-set-value-node').fill('10');
    await firstRow.locator('.gym-check').click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
    await page.waitForSelector('#summaryModal.active', { timeout: 10000 });
    await page.locator('#summarySaveAction').click();
    await page.waitForFunction(() => !document.getElementById('summaryModal')?.classList.contains('active'), null, { timeout: 15000 });
    const c = await counters(page);
    Object.assign(results.new_strength_athlete_first_workout, c);
    await context.close();
  });
}

async function workflowStartToday() {
  const { context, page } = await seeded();
  await measure('existing_start_todays_session', async () => {
    await resetCounters(page);
    await page.locator('#homePrimaryCta').click();
    await page.waitForSelector('#view-workout.active', { timeout: 15000 });
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise', { timeout: 15000 });
    Object.assign(results.existing_start_todays_session, await counters(page));
  });
  await context.close();
}

async function workflowLogThreeSets() {
  const { context, page } = await seeded();
  await enterCockpit(page, { day: 'mon' });
  if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
  await measure('experienced_lifter_logs_three_sets', async () => {
    await resetCounters(page);
    const rows = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
    let focusWeight = false;
    for (let index = 0; index < 3; index += 1) {
      const row = rows.nth(index);
      const weight = row.locator('.input-weight-node');
      if (await weight.count()) {
        await weight.focus();
        await page.keyboard.type('82.5');
        await page.keyboard.press('Enter');
        focusWeight = true;
      }
      await page.keyboard.type('5');
      await page.keyboard.press('Enter');
      await row.locator('.gym-check').click();
    }
    if (!focusWeight) throw new Error('first exercise had no weight field');
    Object.assign(results.experienced_lifter_logs_three_sets, await counters(page));
  });
  await context.close();
}

async function workflowHybridReview() {
  const { context, page } = await seeded();
  await measure('hybrid_review_today_and_recovery', async () => {
    await resetCounters(page);
    const recoveryLink = page.locator('#homeRecovery [data-action="open-analytics"]').first();
    if (await recoveryLink.count()) {
      await recoveryLink.click();
      await page.waitForSelector('#view-analytics.active', { timeout: 10000 });
      await page.waitForSelector('#analytics-recovery.active .rc-page, #analytics-hub.active', { timeout: 10000 });
    }
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.waitForSelector('#view-analytics.active', { timeout: 10000 });
    await page.waitForSelector('#analytics-hub.active', { timeout: 15000 });
    Object.assign(results.hybrid_review_today_and_recovery, await counters(page));
  });
  await context.close();
}

async function workflowChangeGym() {
  const seed = buildSyntheticAthleteState({ theme: 'dark' });
  const first = seed.settings.equipmentProfiles[0];
  seed.settings.equipmentProfiles.push({ ...first, id: 'eq_metric_home', name: 'Home gym' });
  const { context, page } = await seeded({ state: seed });
  await measure('athlete_changes_gym_profile', async () => {
    await resetCounters(page);
    await page.locator('#homeSettingsBtn').click();
    await page.waitForSelector('#settingsOverlay.active', { timeout: 10000 });
    await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="training"]').click();
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="once.equipment"]', { timeout: 5000 });
    await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="once.equipment"]').click();
    await page.waitForSelector('#settingsEquipmentProfile', { timeout: 5000 });
    await page.selectOption('#settingsEquipmentProfile', 'eq_metric_home');
    await page.waitForFunction((key) => {
      const raw = localStorage.getItem(key);
      return raw && JSON.parse(raw).settings?.activeEquipmentProfileId === 'eq_metric_home';
    }, KEY, { timeout: 5000 });
    Object.assign(results.athlete_changes_gym_profile, await counters(page));
  });
  await context.close();
}

async function workflowResumeInterrupted() {
  const { context, page } = await seeded();
  await enterCockpit(page, { day: 'mon' });
  if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
  const first = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').first();
  await first.locator('.input-weight-node').fill('82.5');
  await first.locator('.input-reps-node').fill('5');
  await first.locator('.gym-check').click();
  await page.waitForFunction((key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    return Object.values(JSON.parse(raw).weeks || {}).some((week) => Object.values(week?.lifts || {})
      .some((day) => Object.values(day || {}).some((sets) => Array.isArray(sets) && sets.some((set) => set?.c === true))));
  }, KEY, { timeout: 5000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 25000 });
  await page.waitForSelector('#homePrimaryCta', { timeout: 10000 });
  await measure('returning_after_interrupted_workout', async () => {
    await resetCounters(page);
    await page.locator('#homePrimaryCta').click();
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)', { timeout: 15000 });
    Object.assign(results.returning_after_interrupted_workout, await counters(page));
  });
  await context.close();
}

async function workflowReviewPrevious() {
  const { context, page } = await seeded();
  await enterCockpit(page, { day: 'mon' });
  if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
  await measure('review_previous_exercise_performance', async () => {
    await resetCounters(page);
    const summary = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .previous-session > summary').first();
    if (!(await summary.count())) throw new Error('no previous-session disclosure');
    await summary.click();
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .previous-session[open]', { timeout: 5000 });
    Object.assign(results.review_previous_exercise_performance, await counters(page));
  });
  await context.close();
}

async function workflowChangeExperience() {
  const seed = buildSyntheticAthleteState({ theme: 'dark' });
  seed.settings.modules = { running: true, fasting: true, health: true, recovery: true };
  seed.settings.hybridTraining = true;
  seed.settings.ui = {};
  delete seed.settings.experiencePreset;
  const { context, page } = await seeded({ state: seed });
  await measure('change_experience_preferences', async () => {
    await resetCounters(page);
    await page.locator('#homeSettingsBtn').click();
    await page.waitForSelector('#settingsOverlay.active', { timeout: 10000 });
    await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="training"]').click();
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="once.modules"]', { timeout: 5000 });
    await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="once.modules"]').click();
    await page.waitForSelector('#settingsPageHost .s-page', { timeout: 5000 });
    const preset = page.locator('#settingsPageHost [data-action="apply-experience-preset"][data-preset="strength"]');
    if (await preset.count()) {
      await preset.click();
      await page.waitForFunction((key) => {
        const raw = localStorage.getItem(key);
        return raw && JSON.parse(raw).settings?.experiencePreset === 'strength';
      }, KEY, { timeout: 5000 });
    } else {
      // 0.36.1 equivalent: turn the four presentation switches off by hand.
      for (const key of ['modules.running', 'modules.fasting', 'modules.health', 'hybridTraining']) {
        await page.locator(`label.s-switch`, { has: page.locator(`input[data-setting-key="${key}"]`) }).click();
        await page.waitForTimeout(80);
      }
      await page.waitForFunction(([key]) => {
        const raw = localStorage.getItem(key);
        if (!raw) return false;
        const s = JSON.parse(raw).settings || {};
        return s.modules?.running === false && s.modules?.fasting === false && s.modules?.health === false
          && s.hybridTraining === false;
      }, [KEY], { timeout: 5000 });
    }
    Object.assign(results.change_experience_preferences, await counters(page));
  });
  await context.close();
}

function heavyState() {
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  const template = state.weeks['4'];
  for (let index = 0; index < 180; index += 1) {
    const key = `arch:act_metric:${index + 1}`;
    state.weeks[key] = JSON.parse(JSON.stringify(template));
    state.weeks[key].activationId = 'act_metric';
    state.weeks[key].weekStart = '2025-01-06';
  }
  state.schemaVersion = 23;
  return state;
}

async function measureOfflineProgress() {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce',
  });
  const state = heavyState();
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30000 });
  // Reload once so the installed cache has had a chance to settle, then go
  // genuinely offline for the measured Progress navigation.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await measure('offline_progress_heavy_history', async () => {
    await resetCounters(page);
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.waitForSelector('#view-analytics.active', { timeout: 20000 });
    await page.waitForFunction(() => (document.querySelector('#analytics-hub')?.querySelectorAll('*').length || 0) > 40, null, { timeout: 20000 });
    Object.assign(results.offline_progress_heavy_history, await counters(page));
  });
  await context.close();
}

try {
  await workflowNewStrengthAthlete();
  await workflowStartToday();
  await workflowLogThreeSets();
  await workflowHybridReview();
  await workflowChangeGym();
  await workflowResumeInterrupted();
  await workflowReviewPrevious();
  await workflowChangeExperience();
  await measureOfflineProgress();
} finally {
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
const payload = { label: LABEL, root: ROOT, measuredAt: new Date().toISOString(), results };
if (OUT) await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n');
console.log(`\n${LABEL} summary:\n${JSON.stringify(results, null, 2)}`);
