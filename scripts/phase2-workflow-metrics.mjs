// @ts-check
// =============================================================================
// PHASE 2 — workflow efficiency measurements (baseline 0.36.1 vs candidate)
//
// Real Chromium against an isolated server serving `--root` (defaults to this
// repository). Repeats each journey, reports median/p90/max wall time and
// separates:
//   • fixture/browser init (context + synthetic seed)
//   • app startup (navigation → ready Home/onboarding)
//   • fixed automation waits (explicit sleeps; should be zero in a journey)
//   • interaction latency (trusted clicks/keyboard/fills)
//   • destination usability (waiting for the result screen/state to be usable)
//   • milestone overlay handling (welcome/score celebration shown on first paint)
//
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
const RUNS = Math.max(1, Math.min(15, Number.parseInt(arg('runs', '7'), 10) || 7));
const OFFLINE_RUNS = Math.max(1, Math.min(10, Number.parseInt(arg('offline-runs', '3'), 10) || 3));
const ONLY = new Set(arg('only', '').split(',').map((item) => item.trim()).filter(Boolean));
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

const round = (value) => Math.round(Number(value) || 0);
const median = (sorted) => {
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};
const percentile = (sorted, p) => {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index];
};
const enabled = (label) => ONLY.size === 0 || ONLY.has(label);

function makeTracker(page) {
  const buckets = { interactionMs: 0, destinationMs: 0, overlayMs: 0, fixedWaitMs: 0, otherMs: 0 };
  const tracker = {
    page,
    buckets,
    overlays: 0,
    error: /** @type {string|null} */ (null),
    async stage(bucket, fn) {
      const started = performance.now();
      try {
        return await fn();
      } finally {
        const key = `${bucket}Ms`;
        if (key in buckets) buckets[key] += performance.now() - started;
        else buckets.otherMs += performance.now() - started;
      }
    },
    interaction(fn) { return tracker.stage('interaction', fn); },
    destination(fn) { return tracker.stage('destination', fn); },
    overlay(fn) { return tracker.stage('overlay', fn); },
    async fixedWait(ms) {
      buckets.fixedWaitMs += Number(ms) || 0;
      await page.waitForTimeout(Number(ms) || 0);
    },
  };
  return tracker;
}

async function dismissOverlays(page, tracker = null) {
  let dismissed = 0;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    dismissed += 1;
    const close = async () => {
      try { await overlay.evaluate((el) => /** @type {HTMLElement} */ (el).click()); } catch { /* disappeared */ }
      await page.waitForFunction(() => !document.querySelector('.celebration-overlay'), null, { timeout: 4000 }).catch(() => {});
    };
    if (tracker) await tracker.overlay(close);
    else await close();
  }
  if (tracker) tracker.overlays += dismissed;
  return dismissed;
}

async function measure(label, runs, setupFn, bodyFn) {
  const samples = [];
  for (let run = 1; run <= runs; run += 1) {
    let session = null;
    try {
      session = await setupFn(run);
    } catch (error) {
      samples.push({ run, error: `setup: ${error instanceof Error ? error.message : String(error)}`, totalMs: 0 });
      break;
    }
    const tracker = makeTracker(session.page);
    await resetCounters(session.page);
    const started = performance.now();
    try {
      await bodyFn({ ...session, tracker, run });
    } catch (error) {
      tracker.error = error instanceof Error ? error.message : String(error);
    }
    const totalMs = performance.now() - started;
    const counted = await counters(session.page).catch(() => ({ clicks: 0, keys: 0, changes: 0, inputs: 0 }));
    const breakdown = Object.fromEntries(Object.entries(tracker.buckets).map(([key, value]) => [key, round(value)]));
    const accounted = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
    breakdown.otherMs += Math.max(0, round(totalMs) - accounted);
    const sample = {
      run,
      totalMs: round(totalMs),
      fixtureMs: round(session.fixtureMs),
      appStartupMs: round(session.appStartupMs),
      startupOverlayMs: round(session.overlayMs),
      prepMs: round(session.prepMs),
      breakdown,
      ...counted,
      overlays: tracker.overlays,
      error: tracker.error,
    };
    samples.push(sample);
    const totalLine = `${LABEL} · ${label} run ${run}/${runs}: ${sample.totalMs} ms `
      + `(interaction ${breakdown.interactionMs}, destination ${breakdown.destinationMs}, `
      + `overlay ${breakdown.overlayMs}, fixed ${breakdown.fixedWaitMs}, other ${breakdown.otherMs})`;
    console.log(`${totalLine}${sample.error ? ` (ERROR: ${sample.error})` : ''}`);
    await session.context.close().catch(() => {});
  }
  const ok = samples.filter((sample) => !sample.error);
  const totals = ok.map((sample) => sample.totalMs).sort((a, b) => a - b);
  const pickBucket = (key) => median(ok.map((sample) => sample.breakdown[key] || 0).sort((a, b) => a - b));
  const pickField = (key) => median(ok.map((sample) => sample[key] || 0).sort((a, b) => a - b));
  const countField = (key) => median(ok.map((sample) => sample[key] || 0).sort((a, b) => a - b));
  const firstError = samples.find((sample) => sample.error)?.error || null;
  const summary = {
    runs: samples.length,
    successfulRuns: ok.length,
    error: firstError,
    ms: median(totals),
    medianMs: median(totals),
    p90Ms: percentile(totals, 0.9),
    maxMs: totals.length ? totals[totals.length - 1] : 0,
    minMs: totals.length ? totals[0] : 0,
    breakdownMedian: {
      fixtureMs: median(ok.map((sample) => sample.fixtureMs).sort((a, b) => a - b)),
      appStartupMs: median(ok.map((sample) => sample.appStartupMs).sort((a, b) => a - b)),
      startupOverlayMs: median(ok.map((sample) => sample.startupOverlayMs).sort((a, b) => a - b)),
      prepMs: median(ok.map((sample) => sample.prepMs).sort((a, b) => a - b)),
      workflowMs: median(totals),
      interactionMs: pickBucket('interactionMs'),
      destinationMs: pickBucket('destinationMs'),
      overlayMs: pickBucket('overlayMs'),
      fixedWaitMs: pickBucket('fixedWaitMs'),
      otherMs: pickBucket('otherMs'),
    },
    clicks: countField('clicks'),
    keys: countField('keys'),
    changes: countField('changes'),
    inputs: countField('inputs'),
    overlays: countField('overlays'),
    samples,
  };
  results[label] = summary;
  console.log(
    `${LABEL} · ${label}: median ${summary.medianMs} ms · p90 ${summary.p90Ms} ms · max ${summary.maxMs} ms `
    + `· startup ${summary.breakdownMedian.appStartupMs} ms · interaction ${summary.breakdownMedian.interactionMs} ms `
    + `· destination ${summary.breakdownMedian.destinationMs} ms · fixed ${summary.breakdownMedian.fixedWaitMs} ms `
    + `(${countField('clicks')} clicks, ${countField('keys')} keys)`,
  );
}

async function installCounterHooks(context) {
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

async function seededSetup(options = {}) {
  const fixtureStarted = performance.now();
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce',
  });
  const state = options.state || buildSyntheticAthleteState({ theme: 'dark' });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  await installCounterHooks(context);
  const page = await context.newPage();
  const fixtureMs = performance.now() - fixtureStarted;
  const startupStarted = performance.now();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 25000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  const appStartupMs = performance.now() - startupStarted;
  const overlayStarted = performance.now();
  const overlays = await dismissOverlays(page);
  const overlayMs = performance.now() - overlayStarted;
  return { context, page, fixtureMs, appStartupMs, overlayMs, prepMs: 0, overlaysDismissed: overlays };
}

async function freshSetup() {
  const fixtureStarted = performance.now();
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce',
  });
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  await installCounterHooks(context);
  const page = await context.newPage();
  const fixtureMs = performance.now() - fixtureStarted;
  const startupStarted = performance.now();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#onboardingOverlay.active', { timeout: 15000 });
  const appStartupMs = performance.now() - startupStarted;
  return { context, page, fixtureMs, appStartupMs, overlayMs: 0, prepMs: 0 };
}

const click = (tracker, locator) => tracker.interaction(() => locator.click());
const fill = (tracker, locator, value) => tracker.interaction(() => locator.fill(value));
const type = (tracker, value) => tracker.interaction(() => tracker.page.keyboard.type(value));
const press = (tracker, key) => tracker.interaction(() => tracker.page.keyboard.press(key));

async function workflowNewStrengthAthlete() {
  await measure('new_strength_athlete_first_workout', RUNS, freshSetup, async ({ page, tracker }) => {
    await click(tracker, page.locator('[data-action="ob-start-new"]'));
    await fill(tracker, page.locator('#obName'), 'Metric Athlete');
    await click(tracker, page.locator('[data-action="ob-sex"][data-sex="male"]'));
    await click(tracker, page.locator('#ob-step-1 [data-action="ob-next"]'));
    await tracker.destination(() => page.waitForSelector('#ob-step-2.ob-step-active'));
    await click(tracker, page.locator('[data-action="ob-interest"][data-interest="strength"]'));
    await click(tracker, page.locator('#ob-step-2 [data-action="ob-next"]'));
    await tracker.destination(() => page.waitForSelector('#ob-step-3.ob-step-active'));
    await click(tracker, page.locator('#ob-step-3 [data-action="ob-next"]'));
    await tracker.destination(() => page.waitForSelector('#ob-step-4.ob-step-active'));
    await tracker.destination(() => page.waitForSelector('#obProgramList .ob-prog-card'));
    await click(tracker, page.locator('#obProgramList .ob-prog-card').first());
    await tracker.destination(() => page.waitForSelector('#ob-step-5.ob-step-active', { timeout: 10000 }));
    await click(tracker, page.locator('#ob-step-5 [data-action="ob-finish"]'));
    await tracker.destination(() => page.waitForFunction(() => !document.getElementById('onboardingOverlay')?.classList.contains('active'), null, { timeout: 10000 }));
    await tracker.destination(() => page.waitForSelector('#view-home.active'));
    await dismissOverlays(page, tracker);
    await tracker.destination(() => page.waitForSelector('#homePrimaryCta', { timeout: 10000 }));
    await click(tracker, page.locator('#homePrimaryCta'));
    await tracker.destination(() => page.waitForSelector('#view-workout.active', { timeout: 15000 }));
    if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) {
      await click(tracker, page.locator('#startWorkoutBtn'));
    }
    await tracker.destination(() => page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)', { timeout: 10000 }));
    const use = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-focus__use');
    if (await use.count()) await click(tracker, use.first());
    const firstRow = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').first();
    const weight = firstRow.locator('.input-weight-node');
    if (await weight.count()) await fill(tracker, weight, '40');
    else await fill(tracker, firstRow.locator('.input-set-value-node'), '10');
    await click(tracker, firstRow.locator('.gym-check'));
    await tracker.destination(() => page.waitForSelector('#cockpitActiveHead:not([hidden])'));
    await click(tracker, page.locator('#cockpitActiveHead [data-action="open-finish-modal"]'));
    await tracker.destination(() => page.waitForSelector('#summaryModal.active', { timeout: 10000 }));
    await click(tracker, page.locator('#summarySaveAction'));
    await tracker.destination(() => page.waitForFunction(() => !document.getElementById('summaryModal')?.classList.contains('active'), null, { timeout: 15000 }));
  });
}

async function workflowStartToday() {
  await measure('existing_start_todays_session', RUNS, () => seededSetup(), async ({ page, tracker }) => {
    await click(tracker, page.locator('#homePrimaryCta'));
    await tracker.destination(() => page.waitForSelector('#view-workout.active', { timeout: 15000 }));
    await tracker.destination(() => page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise', { timeout: 15000 }));
  });
}

async function workflowLogThreeSets() {
  const setup = async () => {
    const session = await seededSetup();
    const prepStarted = performance.now();
    await enterCockpit(session.page, { day: 'mon' });
    if (await session.page.locator('#startWorkoutBtn').isVisible().catch(() => false)) {
      await session.page.locator('#startWorkoutBtn').click();
    }
    await session.page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
    return { ...session, prepMs: performance.now() - prepStarted };
  };
  await measure('experienced_lifter_logs_three_sets', RUNS, setup, async ({ page, tracker }) => {
    const rows = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
    let focusWeight = false;
    for (let index = 0; index < 3; index += 1) {
      const row = rows.nth(index);
      const weight = row.locator('.input-weight-node');
      if (await weight.count()) {
        await tracker.interaction(() => weight.focus());
        await type(tracker, '82.5');
        await press(tracker, 'Enter');
        focusWeight = true;
      }
      await type(tracker, '5');
      await press(tracker, 'Enter');
      await click(tracker, row.locator('.gym-check'));
    }
    if (!focusWeight) throw new Error('first exercise had no weight field');
  });
}

async function workflowHybridReview() {
  await measure('hybrid_review_today_and_recovery', RUNS, () => seededSetup(), async ({ page, tracker }) => {
    const recoveryLink = page.locator('#homeRecovery [data-action="open-analytics"]').first();
    if (await recoveryLink.count()) {
      await click(tracker, recoveryLink);
      await tracker.destination(() => page.waitForSelector('#view-analytics.active', { timeout: 10000 }));
      await tracker.destination(() => page.waitForSelector('#analytics-recovery.active .rc-page, #analytics-hub.active', { timeout: 10000 }));
    }
    await click(tracker, page.locator('.nav-item[data-target="analytics"]'));
    await tracker.destination(() => page.waitForSelector('#view-analytics.active', { timeout: 10000 }));
    await tracker.destination(() => page.waitForSelector('#analytics-hub.active', { timeout: 15000 }));
  });
}

async function workflowChangeGym() {
  const setup = async () => {
    const seed = buildSyntheticAthleteState({ theme: 'dark' });
    const first = seed.settings.equipmentProfiles[0];
    seed.settings.equipmentProfiles.push({ ...first, id: 'eq_metric_home', name: 'Home gym' });
    return seededSetup({ state: seed });
  };
  await measure('athlete_changes_gym_profile', RUNS, setup, async ({ page, tracker }) => {
    await click(tracker, page.locator('#homeSettingsBtn'));
    await tracker.destination(() => page.waitForSelector('#settingsOverlay.active', { timeout: 10000 }));
    await click(tracker, page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="training"]'));
    await tracker.destination(() => page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="once.equipment"]', { timeout: 5000 }));
    await click(tracker, page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="once.equipment"]'));
    await tracker.destination(() => page.waitForSelector('#settingsEquipmentProfile', { timeout: 5000 }));
    await tracker.interaction(() => page.selectOption('#settingsEquipmentProfile', 'eq_metric_home'));
    await tracker.destination(() => page.waitForFunction((key) => {
      const raw = localStorage.getItem(key);
      return raw && JSON.parse(raw).settings?.activeEquipmentProfileId === 'eq_metric_home';
    }, KEY, { timeout: 5000 }));
  });
}

async function workflowResumeInterrupted() {
  const setup = async () => {
    const session = await seededSetup();
    const prepStarted = performance.now();
    const { page } = session;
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
    await dismissOverlays(page);
    return { ...session, prepMs: performance.now() - prepStarted };
  };
  await measure('returning_after_interrupted_workout', RUNS, setup, async ({ page, tracker }) => {
    await click(tracker, page.locator('#homePrimaryCta'));
    await tracker.destination(() => page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)', { timeout: 15000 }));
  });
}

async function workflowReviewPrevious() {
  const setup = async () => {
    const session = await seededSetup();
    const prepStarted = performance.now();
    const { page } = session;
    await enterCockpit(page, { day: 'mon' });
    if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
    return { ...session, prepMs: performance.now() - prepStarted };
  };
  await measure('review_previous_exercise_performance', RUNS, setup, async ({ page, tracker }) => {
    const summary = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .previous-session > summary').first();
    if (!(await summary.count())) throw new Error('no previous-session disclosure');
    await click(tracker, summary);
    await tracker.destination(() => page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .previous-session[open]', { timeout: 5000 }));
  });
}

async function workflowChangeExperience() {
  const setup = async () => {
    const seed = buildSyntheticAthleteState({ theme: 'dark' });
    seed.settings.modules = { running: true, fasting: true, health: true, recovery: true };
    seed.settings.hybridTraining = true;
    seed.settings.ui = {};
    delete seed.settings.experiencePreset;
    return seededSetup({ state: seed });
  };
  await measure('change_experience_preferences', RUNS, setup, async ({ page, tracker }) => {
    await click(tracker, page.locator('#homeSettingsBtn'));
    await tracker.destination(() => page.waitForSelector('#settingsOverlay.active', { timeout: 10000 }));
    await click(tracker, page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="training"]'));
    await tracker.destination(() => page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="once.modules"]', { timeout: 5000 }));
    await click(tracker, page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="once.modules"]'));
    await tracker.destination(() => page.waitForSelector('#settingsPageHost .s-page', { timeout: 5000 }));
    const preset = page.locator('#settingsPageHost [data-action="apply-experience-preset"][data-preset="strength"]');
    if (await preset.count()) {
      await click(tracker, preset);
      await tracker.destination(() => page.waitForFunction((key) => {
        const raw = localStorage.getItem(key);
        return raw && JSON.parse(raw).settings?.experiencePreset === 'strength';
      }, KEY, { timeout: 5000 }));
    } else {
      // 0.36.1 equivalent: turn the four presentation switches off by hand.
      for (const key of ['modules.running', 'modules.fasting', 'modules.health', 'hybridTraining']) {
        await click(tracker, page.locator('label.s-switch', { has: page.locator(`input[data-setting-key="${key}"]`) }));
        await tracker.destination(() => page.waitForFunction(([storageKey, settingKey]) => {
          const raw = localStorage.getItem(storageKey);
          if (!raw) return false;
          const settings = JSON.parse(raw).settings || {};
          if (settingKey === 'hybridTraining') return settings.hybridTraining === false;
          const moduleId = settingKey.split('.')[1];
          return settings.modules?.[moduleId] === false;
        }, [KEY, key], { timeout: 5000 }));
      }
    }
  });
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
  const setup = async () => {
    const fixtureStarted = performance.now();
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce',
    });
    const state = heavyState();
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    await installCounterHooks(context);
    const page = await context.newPage();
    const fixtureMs = performance.now() - fixtureStarted;
    const startupStarted = performance.now();
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
    const appStartupMs = performance.now() - startupStarted;
    const prepStarted = performance.now();
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30000 });
    // Reload once so the installed cache has had a chance to settle, then go
    // genuinely offline for the measured Progress navigation.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
    await dismissOverlays(page);
    return { context, page, fixtureMs, appStartupMs, overlayMs: 0, prepMs: performance.now() - prepStarted };
  };
  await measure('offline_progress_heavy_history', OFFLINE_RUNS, setup, async ({ page, tracker }) => {
    await click(tracker, page.locator('.nav-item[data-target="analytics"]'));
    await tracker.destination(() => page.waitForSelector('#view-analytics.active', { timeout: 20000 }));
    await tracker.destination(() => page.waitForFunction(() => (document.querySelector('#analytics-hub')?.querySelectorAll('*').length || 0) > 40, null, { timeout: 20000 }));
  });
}

try {
  if (enabled('new_strength_athlete_first_workout')) await workflowNewStrengthAthlete();
  if (enabled('existing_start_todays_session')) await workflowStartToday();
  if (enabled('experienced_lifter_logs_three_sets')) await workflowLogThreeSets();
  if (enabled('hybrid_review_today_and_recovery')) await workflowHybridReview();
  if (enabled('athlete_changes_gym_profile')) await workflowChangeGym();
  if (enabled('returning_after_interrupted_workout')) await workflowResumeInterrupted();
  if (enabled('review_previous_exercise_performance')) await workflowReviewPrevious();
  if (enabled('change_experience_preferences')) await workflowChangeExperience();
  if (enabled('offline_progress_heavy_history')) await measureOfflineProgress();
} finally {
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
const payload = {
  label: LABEL,
  root: ROOT,
  runs: RUNS,
  offlineRuns: OFFLINE_RUNS,
  measuredAt: new Date().toISOString(),
  methodology: 'Median and p90 of repeated runs. Workflow time separates interaction latency, destination usability, milestone overlay handling and explicit fixed waits; fixture/browser init, app startup and per-workflow preparation are reported separately.',
  results,
};
if (OUT) await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n');
console.log(`\n${LABEL} summary (median / p90 ms, startup, interaction, destination, fixed wait):`);
for (const [name, entry] of Object.entries(results)) {
  const b = entry.breakdownMedian || {};
  console.log(`  ${name}: ${entry.medianMs} / ${entry.p90Ms} ms · startup ${b.appStartupMs} · interaction ${b.interactionMs} · destination ${b.destinationMs} · fixed ${b.fixedWaitMs} · ${entry.error ? `ERROR ${entry.error}` : 'ok'}`);
}
