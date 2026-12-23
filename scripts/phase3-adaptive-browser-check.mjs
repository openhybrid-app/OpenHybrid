// @ts-check
// =============================================================================
// PHASE 3 — adaptive planning & workout flexibility (real Chromium)
//
// Exercises the new surfaces against isolated synthetic data:
//   • schedule sheet: availability, missed sessions, preview, apply, Undo;
//   • gym & equipment sheet: temporary gym switch + completed set stamp,
//     machine setup notes and per-profile preferences;
//   • fit-to-time sheet: before/after preview, apply, restored original;
//   • substitution sheet: ranked explanations, saved preferred alternative,
//     alternative added without moving completed history;
//   • finish review "keep useful changes": select, apply, Undo;
//   • quick builder: offline preview/regenerate purity, start one workout;
//   • return-after-break sheet: evidence, choice, no programme rewrite;
//   • 320px / 200% text geometry and demo availability.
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
    const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const rel = pathname === '/' || pathname === '/demo' || pathname === '/demo/' ? 'index.html'
      : decodeURIComponent(pathname).replace(/^\//, '');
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

const HOME_PROFILE = {
  id: 'eq_test_home', name: 'Home test gym', environmentKind: 'home',
  notes: 'Dumbbells, rack and bands.',
  resistanceIncrementKg: 1,
  exerciseSetups: { 'Barbell Bench Press': { machineName: 'Garage rack', setupNotes: 'Pins at chest.', benchSetting: 'Flat', seatSetting: '', incrementKg: 2 } },
  preferredSubstitutions: { 'Barbell Bench Press': 'Dumbbell Bench Press' },
  equipment: {
    barbell: true, rack: true, dumbbells: true, bench: true, cables: false,
    pullupBar: true, bands: true, kettlebells: false, ezBar: false, treadmill: false,
    machine: false, smith: false, suspension: false, abWheel: false, sled: false,
    sandbag: false, erg: false,
  },
  bandWeights: { L: 5, M: 15, H: 25 },
  plateSetup: { kg: { bar: 20, plates: [20, 10, 5, 2.5, 1.25], counts: {} }, lb: { bar: 45, plates: [45, 25, 10], counts: {} } },
  dumbbells: { kg: [4, 8, 12, 16, 20], lb: [] },
  machineStacks: {},
};

function seedState(options = {}) {
  const state = buildSyntheticAthleteState({ theme: options.theme || 'dark' });
  state.settings.equipmentProfiles.push(JSON.parse(JSON.stringify(HOME_PROFILE)));
  if (options.oldHistory) {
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

async function newPage({ width = 390, height = 844, theme = 'dark', state = null, clockMs = SYNTHETIC_CLOCK_MS, zoom = false } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme, timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  const seeded = state || seedState({ theme });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify(seeded)]);
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(messageOf(error)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(text)) return;
    errors.push(text);
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 32px !important; } * { transition: none !important; animation: none !important; }' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const celebration = page.locator('.celebration-overlay').first();
    if (!(await celebration.count())) break;
    await celebration.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(100);
  }
  return { context, page, errors };
}

function messageOf(error) {
  return error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error);
}

try {
  // ── 1. Main adaptive workflows on a modern synthetic athlete ──────────────
  {
    const { context, page, errors } = await newPage();
    // Train landing "More ways to train" exposes the adaptive surfaces quietly.
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    for (const action of ['open-quick-builder', 'open-schedule-sheet', 'open-environment-sheet']) {
      ok(await page.locator(`#trainLanding [data-action="${action}"]`).count() === 1, `Train landing offers ${action}`);
    }
    ok(await page.locator('#trainLanding .tl-more-ways .tl-way-row').evaluateAll((els) => els.every((el) => el.getBoundingClientRect().height >= 44)),
      'Train landing adaptive rows are 44px touch targets');
    // Open cockpit on Monday's planned upper session.
    await page.click('.nav-item[data-target="home"]');
    await page.waitForSelector('#view-home.active');
    await enterCockpit(page, { day: 'mon' });
    const cockpitReady = await page.evaluate(() => ({
      gym: !!document.querySelector('#view-workout [data-action="open-environment-sheet"]'),
      fit: !!document.querySelector('#view-workout [data-action="open-fit-time-sheet"]'),
    }));
    ok(cockpitReady.gym && cockpitReady.fit, 'cockpit exposes Gym and Fit to time controls');

    // Gym & equipment: temporary switch to home gym, save machine notes.
    await page.locator('#view-workout [data-action="open-environment-sheet"]:visible').first().click();
    await page.waitForSelector('#featureSheet-environment.active');
    ok((await page.locator('#featureSheet-environment .feat-profile-card').count()) >= 2, 'environment sheet lists both gym profiles');
    const homeCard = page.locator('#featureSheet-environment .feat-profile-card', { hasText: 'Home test gym' }).first();
    await homeCard.locator('[data-sheet-action="use-temporary"]').click();
    await waitState(page, (state) => state.settings?.activeEquipmentProfileId === 'eq_test_home');
    ok((await page.locator('#featureSheet-environment').innerText()).includes('temporary for this workout'), 'temporary gym switch is labelled honestly');
    await page.selectOption('#envExercise', 'Barbell Bench Press');
    await page.waitForTimeout(120);
    ok((await page.inputValue('#envMachineName')) === 'Garage rack', 'machine identity notes load for the active environment');
    await page.fill('#envSetupNotes', 'Pins at chest height; bench flat.');
    await page.click('[data-sheet-action="save-exercise-setup"]');
    await waitState(page, (state) => state.settings?.equipmentProfiles?.some((p) => p.id === 'eq_test_home' && p.exerciseSetups?.['Barbell Bench Press']?.setupNotes?.includes('Pins at chest height')));
    ok(true, 'machine setup notes persist on the environment profile');
    await page.click('#featureSheet-environment [data-sheet-action="close"]');
    await page.waitForSelector('#featureSheet-environment', { state: 'detached' });

    // Fit to time: preview, apply, restore original remaining.
    await page.locator('#view-workout [data-action="open-fit-time-sheet"]:visible').first().click();
    await page.waitForSelector('#featureSheet-fit-time.active');
    const fitTextInitial = await page.locator('#featureSheet-fit-time').textContent() || '';
    ok(/Remaining before/.test(fitTextInitial) && /min/.test(fitTextInitial), 'fit-to-time shows a before estimate');
    await page.click('#featureSheet-fit-time [data-sheet-action="set-minutes"][data-minutes="20"]');
    await page.waitForTimeout(160);
    const fitPreview = await page.evaluate(() => {
      const root = document.getElementById('featureSheet-fit-time');
      return {
        text: root?.innerText || '',
        applyDisabled: root?.querySelector('[data-sheet-action="apply"]')?.disabled,
        rows: [...(root?.querySelectorAll('.feat-list__row') || [])].length,
      };
    });
    ok(/After adjustment/.test(fitPreview.text) && fitPreview.rows > 0, 'fit-to-time previews retained/removed/reduced changes');
    ok(fitPreview.text.includes('completed sets') || fitPreview.text.includes('Completed sets'), 'fit-to-time promises completed work is unchanged');
    await page.click('#featureSheet-fit-time [data-sheet-action="apply"]');
    await page.waitForSelector('#featureSheet-fit-time', { state: 'detached', timeout: 10000 });
    const adapted = await waitState(page, (state) => !!state.weeks?.['5']?.sessionAdaptations?.mon).then(() => readState(page));
    ok(!!adapted.weeks['5'].sessionAdaptations.mon, 'fit-to-time applies adaptation metadata to the session');
    ok(/Adjusted for 20 min/.test(await page.locator('#cockpitScheduleContext').innerText()), 'cockpit shows an adapted-session notice');
    await page.locator('#view-workout [data-action="open-fit-time-sheet"]:visible').first().click();
    await page.waitForSelector('#featureSheet-fit-time.active');
    await page.click('#featureSheet-fit-time [data-sheet-action="restore-original"]');
    await page.waitForSelector('#featureSheet-fit-time', { state: 'detached', timeout: 10000 });
    const restored = await waitState(page, (state) => !state.weeks?.['5']?.sessionAdaptations?.mon).then(() => readState(page));
    ok(!restored.weeks['5'].sessionAdaptations.mon, 'restore removes the adaptation and keeps the original scaffold');

    // Start the workout and complete one set: it is stamped with the home gym.
    await page.evaluate(() => document.getElementById('startWorkoutBtn')?.click());
    await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 15000 });
    const firstCard = page.locator('#cockpitExercisesContainer .cockpit-exercise').first();
    await firstCard.locator('.input-weight-node').first().fill('20');
    await firstCard.locator('.input-set-value-node').first().fill('10');
    await firstCard.locator('.gym-check').first().click();
    await waitState(page, (state) => {
      const lifts = state.weeks?.['5']?.lifts?.mon || {};
      return Object.values(lifts).some((sets) => Array.isArray(sets) && sets.some((set) => set?.c === true));
    });
    const stamped = await readState(page);
    const stampedSets = Object.values(stamped.weeks['5'].lifts.mon).flat();
    const completedSet = stampedSets.find((set) => set && set.c === true);
    ok(completedSet?.equipmentProfileId === 'eq_test_home', 'completed set records the temporary gym used at completion');

    // Swap/alternative sheet: ranked explanations + save preferred + add alternative.
    const swapButton = page.locator('#cockpitExercisesContainer .cockpit-exercise .btn-append-swap').first();
    await swapButton.click();
    await page.waitForSelector('#swapExerciseModal.active');
    await page.waitForSelector('#swapList .el-swap-card');
    const swapCards = await page.locator('#swapList .el-swap-card').count();
    ok(swapCards >= 1, 'swap sheet lists ranked substitution cards with guidance');
    const firstSwap = await page.locator('#swapList .el-swap-card').first().innerText();
    ok(/starting weight|own history|Close match|Broader/i.test(firstSwap), 'substitution card explains weight guidance and match tier');
    const prefButton = page.locator('#swapList .el-swap-card .el-swap-pref').first();
    if (await prefButton.count()) {
      const candidate = await prefButton.getAttribute('data-exname');
      await prefButton.click();
      await waitState(page, (state, name) => !!state.settings?.substitutions?.preferred?.['Barbell Bench Press'] === !!name && !!state.settings?.substitutions?.preferred?.['Barbell Bench Press'], candidate || '');
      ok(!!(await readState(page)).settings.substitutions.preferred['Barbell Bench Press'], 'saving a preferred alternative persists on substitution prefs');
    }
    // Add an alternative without relabelling the completed set.
    const pick = page.locator('#swapList .el-swap-option').first();
    const pickedName = await pick.getAttribute('data-exname');
    await pick.click();
    await page.waitForSelector('#swapExerciseModal', { state: 'hidden' }).catch(() => {});
    await page.waitForTimeout(400);
    const afterSwap = await readState(page);
    const benchSets = afterSwap.weeks['5'].lifts.mon['Barbell Bench Press'] || [];
    ok(benchSets.some((set) => set.c === true && set.equipmentProfileId === 'eq_test_home'), 'completed set keeps its original identity and equipment after substitution');
    ok(!!pickedName && Object.hasOwn(afterSwap.weeks['5'].lifts.mon, pickedName), 'picked alternative is added under its own identity');

    // Finish review: keep useful changes (the added alternative) + Undo.
    await page.click('#cockpitActiveHead [data-action="open-finish-modal"]');
    await page.waitForSelector('#summaryModal.active');
    await page.waitForSelector('#finishKeepChanges:not([hidden])', { timeout: 10000 });
    const keepTitle = await page.locator('#finishKeepChanges').innerText();
    ok(/You changed \d+ thing/.test(keepTitle), 'finish review offers optional keep-changes section');
    const addedCheckbox = page.locator('#finishKeepChanges [data-keep-change^="added:"]').first();
    ok(await addedCheckbox.count() === 1, 'added exercise is listed as a retainable change');
    await addedCheckbox.check();
    await page.selectOption('#finishKeepScope', 'future-occurrences');
    await page.click('#finishKeepChanges [data-keep-action="apply"]');
    await waitState(page, (state, name) => {
      const p = state.customPrograms?.find((item) => item.id === state.activeProgramId);
      return !!p?.days?.mon?.lifts?.includes(name);
    }, pickedName);
    ok(true, 'keep selected applies the change to future occurrences of this workout');
    await page.click('#finishKeepChanges [data-keep-action="undo"]');
    await waitState(page, (state, name) => {
      const p = state.customPrograms?.find((item) => item.id === state.activeProgramId);
      return !!p && !p.days?.mon?.lifts?.includes(name);
    }, pickedName);
    ok(true, 'Undo keep restores the programme template');
    await page.click('#summaryModal [data-action="cancel-finish-modal"]');
    await page.waitForTimeout(150);
    ok(errors.length === 0, `main Phase 3 workflows emitted no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 2. Missed sessions on a later weekday: preview, apply, Undo ───────────
  {
    const thursday = Date.parse('2026-12-03T09:00:00+11:00');
    const { context, page, errors } = await newPage({ clockMs: thursday });
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    await page.click('#trainLanding [data-action="open-schedule-sheet"]');
    await page.waitForSelector('#featureSheet-schedule.active');
    const content = await page.locator('#featureSheet-schedule').innerText();
    ok(/This week/.test(content) && /Needs attention/.test(content), 'schedule sheet shows the week and sessions needing attention');
    ok(/Missed/.test(content), 'missed weekday sessions are detected from dated workout state');
    const missedChip = page.locator('#featureSheet-schedule [data-sheet-action="select-session"]').first();
    await missedChip.click();
    await page.waitForTimeout(120);
    const optionButton = page.locator('#featureSheet-schedule [data-sheet-action="select-option"][data-option="move-date"]');
    if (await optionButton.count() && await optionButton.isEnabled()) {
      await optionButton.click();
      await page.waitForTimeout(120);
      const target = page.locator('#featureSheet-schedule [data-sheet-action="choose-target"]').first();
      const targetDate = await target.getAttribute('data-date');
      await target.click();
      await page.waitForTimeout(120);
      ok((await page.locator('#featureSheet-schedule .feat-preview').innerText()).includes('Logged sets'), 'schedule preview promises history is untouched');
      await page.click('#featureSheet-schedule [data-sheet-action="apply-plan"]');
      await page.waitForSelector('#featureSheet-schedule', { state: 'detached', timeout: 10000 });
      const applied = await readState(page);
      ok(Object.values(applied.weekSchedule || {}).some((week) => Object.values(week).includes(targetDate)), 'schedule move persists to the existing weekSchedule owner');
      const undo = page.locator('#activityUndoBar [data-action="undo-activity-delete"]');
      if (await undo.isVisible().catch(() => false)) {
        await undo.click();
        await page.waitForTimeout(350);
        const undone = await readState(page);
        ok(Object.keys(undone.weekSchedule || {}).length === 0, 'Undo restores the schedule snapshot');
      }
    } else {
      ok(/Skip this occurrence|Keep the existing schedule/.test(content), 'schedule options render with reasons when no free date exists');
    }
    // Reopen schedule sheet and test preferences persistence.
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    await page.click('#trainLanding [data-action="open-schedule-sheet"]');
    await page.waitForSelector('#featureSheet-schedule.active');
    await page.click('#featureSheet-schedule .feat-details summary');
    await page.selectOption('#schedType', 'rotating');
    await page.click('[data-sheet-action="save-prefs"]');
    await waitState(page, (state) => state.settings?.schedulePreferences?.scheduleType === 'rotating');
    ok(true, 'schedule preferences persist');
    await page.click('#featureSheet-schedule .feat-sheet__close');
    ok(errors.length === 0, `schedule workflow emitted no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 3. Quick builder: preview, regenerate purity, start one session ───────
  {
    const { context, page, errors } = await newPage();
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    await page.click('#trainLanding [data-action="open-quick-builder"]');
    await page.waitForSelector('#featureSheet-quick-builder.active');
    await page.fill('#qbMinutes', '20');
    await page.selectOption('#qbFocus', 'upper');
    await page.click('[data-sheet-action="generate"]');
    await page.waitForTimeout(200);
    const draftOne = await page.locator('#featureSheet-quick-builder .feat-builder-row').count();
    ok(draftOne >= 1, 'quick builder generates a preview from time and focus');
    const weeksBefore = Object.keys((await readState(page)).weeks || {}).length;
    await page.click('[data-sheet-action="regenerate"]');
    await page.waitForTimeout(200);
    const afterRegen = await readState(page);
    ok(Object.keys(afterRegen.weeks || {}).length === weeksBefore, 'regenerate writes no workout records');
    ok(/Nothing was logged/.test(await page.locator('#featureSheet-quick-builder').innerText()), 'regenerate states that nothing was logged');
    await page.click('#featureSheet-quick-builder [data-sheet-action="start"]');
    await page.waitForSelector('#trainCockpit:not([hidden])', { timeout: 15000 }).catch(() => {});
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise', { timeout: 15000 });
    const afterStart = await readState(page);
    ok(Object.keys(afterStart.weeks || {}).length === weeksBefore + 1, 'starting a quick draft creates exactly one independent session');
    const newKey = Object.keys(afterStart.weeks).find((key) => key.startsWith('session:'));
    ok(!!newKey && afterStart.weeks[newKey].sessionTitle === '20-Min Upper Body'.replace('20-Min', '20-min') || /20-min Upper Body/i.test(afterStart.weeks[newKey]?.sessionTitle || ''),
      'started session carries the draft title');
    ok(errors.length === 0, `quick builder emitted no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 4. Return after a break: evidence, choice, no rewrite ─────────────────
  {
    const { context, page, errors } = await newPage({ state: seedState({ oldHistory: true }) });
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    await page.click('#trainLanding [data-action="open-return-sheet"]');
    await page.waitForSelector('#featureSheet-return-break.active');
    const text = await page.locator('#featureSheet-return-break').innerText();
    ok(/Last logged session|days ago/.test(text), 'return sheet explains dated inactivity evidence');
    ok(/Resume unchanged/.test(text) && /Reduce working weights/.test(text) && /Repeat the current week/.test(text), 'return choices include resume, reduce loads/sets, lighter session and repeat week');
    ok(/not medical advice/i.test(text), 'return sheet avoids medical claims');
    await page.click('#featureSheet-return-break [data-sheet-action="choose"][data-choice="reduce-sets"]');
    await waitState(page, (state) => state.returnPlan?.mode === 'reduce-sets');
    const after = await readState(page);
    ok(after.returnPlan.mode === 'reduce-sets', 'chosen return adjustment is stored as an optional plan');
    const programAfter = after.customPrograms.find((p) => p.id === after.activeProgramId);
    ok(programAfter?.days?.mon?.lifts?.length === 3, 'programme template was not rewritten by the return adjustment');
    ok(errors.length === 0, `return workflow emitted no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 5. 320px / 200% text geometry for new sheets ──────────────────────────
  {
    const { context, page, errors } = await newPage({ width: 320, height: 700, zoom: true });
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    await page.click('#trainLanding [data-action="open-schedule-sheet"]');
    await page.waitForSelector('#featureSheet-schedule.active');
    const geometry = await page.evaluate(() => {
      const sheet = document.querySelector('#featureSheet-schedule');
      const rect = sheet.getBoundingClientRect();
      const body = sheet.querySelector('.feat-sheet__body');
      const buttons = [...sheet.querySelectorAll('.feat-sheet__close, .feat-sheet__footer .feat-btn, .feat-btn--primary')];
      return {
        left: Math.round(rect.left), right: Math.round(rect.right), viewport: innerWidth,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        bodyOverflow: body ? body.scrollWidth > body.clientWidth + 1 : false,
        small: buttons.filter((button) => button.getBoundingClientRect().height < 44).length,
      };
    });
    ok(geometry.left >= -1 && geometry.right <= geometry.viewport + 1, `schedule sheet fits 320px (${geometry.left}–${geometry.right})`);
    ok(!geometry.overflow && !geometry.bodyOverflow, 'no horizontal overflow at 320px / 200% text');
    ok(geometry.small === 0, 'primary sheet controls remain 44px or taller');
    ok(errors.length === 0, `320px/200% sheet run emitted no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 6. Demo route exposes the new tools in isolation ──────────────────────
  {
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE,
    });
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(messageOf(error)));
    await page.goto(`${BASE}/demo`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#demoModeChip', { state: 'visible', timeout: 20000 });
    await page.locator('.nav-item[data-target="workout"]').click();
    await page.waitForSelector('#trainLanding .tl-more-ways', { timeout: 15000 });
    ok(await page.locator('#trainLanding [data-action="open-quick-builder"]').count() === 1, 'demo Train landing exposes Build a workout');
    ok(await page.locator('#trainLanding [data-action="open-schedule-sheet"]').count() === 1, 'demo Train landing exposes Schedule & missed sessions');
    await page.click('#trainLanding [data-action="open-quick-builder"]');
    await page.waitForSelector('#featureSheet-quick-builder.active');
    ok((await page.locator('#featureSheet-quick-builder .feat-builder-row').count()) >= 1, 'demo quick builder generates a synthetic draft');
    await page.click('#featureSheet-quick-builder [data-sheet-action="close"]');
    ok(await page.evaluate(() => localStorage.getItem('hybrid_engine_v2_state') === null || !JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings?.name?.includes('Riley')), 'demo interactions stay isolated from real storage');
    ok(errors.length === 0, `demo route emitted no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error('phase3-adaptive-browser-check: FAIL');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('phase3-adaptive-browser-check: PASS — adaptive scheduling, gyms, substitutions, fit-to-time, retention, quick builder, return and 320px/200% demo.');
