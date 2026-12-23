// @ts-check
// =============================================================================
// PHASE 3 — adaptive workflow measurements
//
// Real headless Chromium against isolated synthetic state. Reports median/p90
// wall time from the first trusted click of each new workflow until its result
// is usable, plus trusted click and input counts. Fixture/browser startup is
// excluded and reported separately by the Phase 2 before/after comparison.
//
//   node scripts/phase3-workflow-metrics.mjs [--runs=5] [--out=<file>]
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
const RUNS = Math.max(1, Math.min(15, Number.parseInt(arg('runs', '5'), 10) || 5));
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
    const file = path.resolve(HERE, rel);
    if (!file.startsWith(`${HERE}${path.sep}`) && file !== path.join(HERE, 'index.html')) throw new Error('unsafe');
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

const HOME_PROFILE = {
  id: 'eq_metric_home', name: 'Home metric gym', environmentKind: 'home',
  notes: 'Dumbbells, rack and bands.', resistanceIncrementKg: 1,
  exerciseSetups: {}, preferredSubstitutions: {},
  equipment: {
    barbell: true, rack: true, dumbbells: true, bench: true, cables: false,
    pullupBar: true, bands: true, kettlebells: false, ezBar: false, treadmill: false,
    machine: false, smith: false, suspension: false, abWheel: false, sled: false,
    sandbag: false, erg: false,
  },
  bandWeights: { L: 5, M: 15, H: 25 },
  plateSetup: { kg: { bar: 20, plates: [20, 10, 5, 2.5, 1.25], counts: {} }, lb: { bar: 45, plates: [45, 25, 10], counts: {} } },
  dumbbells: { kg: [4, 8, 12, 16, 20], lb: [] }, machineStacks: {},
};

function seedState({ oldHistory = false } = {}) {
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  state.settings.equipmentProfiles.push(JSON.parse(JSON.stringify(HOME_PROFILE)));
  if (oldHistory) {
    for (const key of ['1', '2', '3', '4']) {
      const week = state.weeks[key];
      if (!week) continue;
      for (const [day, date] of Object.entries(week.dates || {})) {
        const shifted = new Date(`${date}T12:00:00Z`);
        shifted.setUTCDate(shifted.getUTCDate() - 70);
        week.dates[day] = shifted.toISOString().slice(0, 10);
      }
    }
    state.currentWeek = '5';
    state.weekStartedAt = '2026-11-30';
  }
  state.settings.schedulePreferences = {
    scheduleType: 'hybrid', preferredDays: ['mon', 'tue', 'thu', 'sat'],
    unavailableDays: ['sun'], recoveryDays: ['sun'], rotatingOffset: 0,
    fixedCommitments: [{ id: 'race_fixture', label: 'Weekend fixture event', day: 'sat' }],
  };
  return state;
}

const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
};
const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  return Math.round(sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))]);
};

async function openPage({ oldHistory = false, clockMs = SYNTHETIC_CLOCK_MS } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark',
    timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify(seedState({ oldHistory }))]);
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error?.message || String(error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  for (let i = 0; i < 4; i += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(80);
  }
  return { context, page, errors };
}

const waitState = (page, predicate, argValue) => page.waitForFunction(({ key, source, arg: value }) => {
  const raw = localStorage.getItem(key);
  if (!raw) return false;
  const state = JSON.parse(raw);
  // eslint-disable-next-line no-new-func
  return Function('state', 'arg', `return (${source})(state, arg);`)(state, value) === true;
}, { key: KEY, source: predicate.toString(), arg: argValue }, { timeout: 10000 });

const journeys = [
  {
    id: 'missed_session_move_preview',
    description: 'Train landing → open Schedule & missed sessions → choose missed session → Move to another day → pick target day → preview',
    oldHistory: false,
    async prepare(page) {
      await page.click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-more-ways');
      await page.waitForSelector('#trainLanding [data-action="open-schedule-sheet"]');
    },
    clockMs: Date.parse('2026-12-03T09:00:00+11:00'),
    async run(page, count) {
      await count.click(() => page.click('#trainLanding [data-action="open-schedule-sheet"]'));
      await page.waitForSelector('#featureSheet-schedule.active');
      await count.click(() => page.locator('#featureSheet-schedule [data-sheet-action="select-session"]').first().click());
      await page.waitForSelector('#featureSheet-schedule [data-sheet-action="select-option"][data-option="move-date"]:not([disabled])', { timeout: 5000 });
      await count.click(() => page.click('#featureSheet-schedule [data-sheet-action="select-option"][data-option="move-date"]'));
      await page.waitForSelector('#featureSheet-schedule [data-sheet-action="choose-target"]', { timeout: 5000 });
      await count.click(() => page.locator('#featureSheet-schedule [data-sheet-action="choose-target"]').first().click());
      await page.waitForFunction(() => {
        const preview = document.querySelector('#featureSheet-schedule .feat-preview');
        return !!preview && /Logged sets|history/i.test(preview.textContent || '');
      }, null, { timeout: 5000 });
    },
  },
  {
    id: 'temporary_gym_switch',
    description: 'Active workout → open Gym & equipment → This session on Home gym → temporary environment active',
    async prepare(page) {
      await page.click('.nav-item[data-target="home"]');
      await page.waitForSelector('#view-home.active');
      await enterCockpit(page, { day: 'mon' });
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise', { timeout: 15000 });
      await page.locator('#view-workout [data-action="open-environment-sheet"]:visible').first().waitFor({ timeout: 15000 });
    },
    async run(page, count) {
      await count.click(() => page.locator('#view-workout [data-action="open-environment-sheet"]:visible').first().click());
      await page.waitForSelector('#featureSheet-environment.active');
      const home = page.locator('#featureSheet-environment .feat-profile-card', { hasText: 'Home metric gym' }).first();
      await count.click(() => home.locator('[data-sheet-action="use-temporary"]').click());
      await waitState(page, (state) => state.settings?.equipmentProfiles?.some((p) => p.id === 'eq_metric_home')
        && state.settings?.activeEquipmentProfileId === 'eq_metric_home');
    },
  },
  {
    id: 'fit_to_time_preview_apply',
    description: 'Active workout → Fit to time → choose 20 min → Apply → adapted session active',
    async prepare(page) {
      await page.click('.nav-item[data-target="home"]');
      await page.waitForSelector('#view-home.active');
      await enterCockpit(page, { day: 'mon' });
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise', { timeout: 15000 });
      await page.locator('#view-workout [data-action="open-fit-time-sheet"]:visible').first().waitFor({ timeout: 15000 });
    },
    async run(page, count) {
      await count.click(() => page.locator('#view-workout [data-action="open-fit-time-sheet"]:visible').first().click());
      await page.waitForSelector('#featureSheet-fit-time.active');
      await count.click(() => page.click('#featureSheet-fit-time [data-sheet-action="set-minutes"][data-minutes="20"]'));
      await page.waitForSelector('#featureSheet-fit-time .feat-list__row', { timeout: 5000 });
      await count.click(() => page.click('#featureSheet-fit-time [data-sheet-action="apply"]'));
      await page.waitForSelector('#featureSheet-fit-time', { state: 'detached', timeout: 10000 });
      await waitState(page, (state) => !!state.weeks?.['5']?.sessionAdaptations?.mon);
    },
  },
  {
    id: 'substitution_ranked_swap',
    description: 'Active workout → Swap exercise → ranked alternatives load → choose first alternative → modal closes',
    async prepare(page) {
      await page.click('.nav-item[data-target="home"]');
      await page.waitForSelector('#view-home.active');
      await enterCockpit(page, { day: 'mon' });
      await page.waitForSelector('#cockpitExercisesContainer .btn-append-swap');
    },
    async run(page, count) {
      await count.click(() => page.locator('#cockpitExercisesContainer .btn-append-swap').first().click());
      await page.waitForSelector('#swapList .el-swap-card', { timeout: 10000 });
      await count.click(() => page.locator('#swapList .el-swap-option').first().click());
      await page.waitForSelector('#swapExerciseModal', { state: 'hidden', timeout: 10000 });
    },
  },
  {
    id: 'quick_builder_preview_start',
    description: 'Train landing → Build a workout → set 20 min/Upper → Generate preview → Start workout → cockpit ready',
    async prepare(page) {
      await page.click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-more-ways');
    },
    async run(page, count) {
      await count.click(() => page.click('#trainLanding [data-action="open-quick-builder"]'));
      await page.waitForSelector('#featureSheet-quick-builder.active');
      await page.fill('#qbMinutes', '20');
      await page.selectOption('#qbFocus', 'upper');
      await count.click(() => page.click('#featureSheet-quick-builder [data-sheet-action="generate"]'));
      await page.waitForSelector('#featureSheet-quick-builder .feat-builder-row', { timeout: 5000 });
      await count.click(() => page.click('#featureSheet-quick-builder [data-sheet-action="start"]'));
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise', { timeout: 15000 });
    },
  },
  {
    id: 'return_after_break_choose',
    description: 'Train landing → Return after a break → choose Reduce working sets → optional return plan stored',
    oldHistory: true,
    async prepare(page) {
      await page.click('.nav-item[data-target="workout"]');
      await page.waitForSelector('#trainLanding .tl-more-ways');
      await page.waitForSelector('#trainLanding [data-action="open-return-sheet"]');
    },
    async run(page, count) {
      await count.click(() => page.click('#trainLanding [data-action="open-return-sheet"]'));
      await page.waitForSelector('#featureSheet-return-break.active');
      await count.click(() => page.locator('#featureSheet-return-break [data-sheet-action="choose"][data-choice="reduce-sets"]').click());
      await waitState(page, (state) => !!state.returnPlan);
    },
  },
];

const results = {};
try {
  for (const journey of journeys) {
    const samples = [];
    const errors = [];
    let clicks = 0;
    let inputs = 0;
    for (let run = 0; run < RUNS; run += 1) {
      const { context, page } = await openPage({ oldHistory: journey.oldHistory, clockMs: journey.clockMs || SYNTHETIC_CLOCK_MS });
      try {
        await journey.prepare(page);
        const count = {
          async click(fn) { clicks += 1; await fn(); },
        };
        const started = performance.now();
        if (journey.id === 'quick_builder_preview_start') inputs += 2;
        await journey.run(page, count);
        samples.push(performance.now() - started);
        if (errors.length === 0 && journey.id === 'missed_session_move_preview') {
          // Ensure action stays read-only until explicit Apply: no schedule written by preview.
          const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), KEY);
          if (Object.keys(stored.weekSchedule || {}).length !== 0) errors.push('preview wrote weekSchedule');
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      } finally {
        await context.close();
      }
    }
    const successful = samples.length;
    results[journey.id] = {
      description: journey.description,
      runs: RUNS,
      successfulRuns: successful,
      error: successful === RUNS ? null : (errors[0] || 'failed'),
      medianMs: median(samples),
      p90Ms: percentile(samples, 0.9),
      maxMs: samples.length ? Math.round(Math.max(...samples)) : 0,
      trustedClicksPerRun: Math.round(clicks / Math.max(1, successful)),
      textInputsPerRun: Math.round(inputs / Math.max(1, successful)),
      samplesMs: samples.map((value) => Math.round(value)),
    };
    console.log(`${journey.id}: median ${results[journey.id].medianMs} ms (p90 ${results[journey.id].p90Ms}) · ${results[journey.id].trustedClicksPerRun} clicks · ${results[journey.id].error || 'ok'}`);
  }
} finally {
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
const payload = {
  phase: 'Phase 3 adaptive planning & workout flexibility',
  candidateVersion: '0.38.0',
  measuredAt: new Date().toISOString(),
  methodology: 'Real headless Chromium, isolated synthetic state, trusted Playwright clicks. Wall time starts at the first trusted workflow click and ends when the result is usable; fixture/browser startup and navigation are excluded. Median/p90 of repeated runs are reported with click and text-input counts.',
  runs: RUNS,
  results,
};
if (OUT) await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n');
if (Object.values(results).some((entry) => entry.error)) process.exitCode = 1;
