// =============================================================================
// 0.41.1 — REAL-BROWSER LOGGER, VOLUME & PICKER RELEASE CHECK
//
// Covers the permanent critical logger release paths:
//   • ordinary live + Drop vs canonical structured golden volume explanations;
//   • card volume/progress meta and volume breakdown sheet + jump;
//   • finish review working-volume explanation (structured, partial, warm-up);
//   • previous-performance tap fill and independent W/S/D row numbering;
//   • empty workout state + multi-select picker staging/reorder/remove/add;
//   • configurable final-set rest setting + separate warm-up rest tier UI;
//   • historical linked-activity working-volume explanation.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY,
} from './lib/synthetic-athlete.mjs';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';
import { buildCompactLinkedWorkoutFixture } from './lib/connected-athlete-hr-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
};
const server = createServer(async (req, res) => {
  try {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\//, '');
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

const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

function baseGoldenState(kind, theme = 'dark') {
  const state = buildSyntheticAthleteState({ theme });
  const goldenNames = ['Barbell Bench Press', 'Dumbbell Bench Press', 'Dumbbell One Arm Lunge', 'Barbell Back Squat'];
  const program = state.customPrograms.find((entry) => entry.id === state.activeProgramId);
  if (program) {
    program.days.mon.lifts = goldenNames;
    program.prescriptions.mon = Object.fromEntries(goldenNames.map((name) => [name, { sets: 1, reps: 5 }]));
  }
  const bench1 = stampCompletedSet({ w: '100', r: '5', c: true }, 'Barbell Bench Press', state);
  const bench2 = stampCompletedSet({ w: '100', r: '4', c: true }, 'Barbell Bench Press', state);
  const warm = stampCompletedSet({ w: '60', r: '8', c: true, type: 'W' }, 'Barbell Bench Press', state);
  const db = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell Bench Press', state);
  const squat = stampCompletedSet({ w: '112.5', r: '5', c: true }, 'Barbell Back Squat', state);
  const lifts = {
    'Barbell Bench Press': [warm, bench1, bench2],
    'Dumbbell Bench Press': [db],
  };
  const order = ['Barbell Bench Press', 'Dumbbell Bench Press'];
  if (kind === 'ordinary') {
    const lunge = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell One Arm Lunge', state);
    const drop = stampCompletedSet({ w: '15', r: '8', c: true, type: 'D' }, 'Dumbbell One Arm Lunge', state);
    lifts['Dumbbell One Arm Lunge'] = [lunge, drop];
    order.push('Dumbbell One Arm Lunge');
  } else {
    const conv = catalogueLoadModel('og_3339');
    const structured = stampCompletedSet({
      class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
      loadModel: conv, loadConvention: conv, c: true,
      segments: [
        { kind: 'drop', w: '20', r: '10', c: true },
        { kind: 'drop', w: '15', r: '8', c: true },
      ],
    }, 'Dumbbell One Arm Lunge', state);
    lifts['Dumbbell One Arm Lunge'] = [structured];
    order.push('Dumbbell One Arm Lunge');
  }
  lifts['Barbell Back Squat'] = [squat];
  order.push('Barbell Back Squat');
  state.weeks['5'].lifts.mon = lifts;
  state.weeks['5'].liftOrder.mon = order;
  state.weeks['5'].liftMeta.mon = {};
  state.weeks['5'].dates.mon = SYNTHETIC_TODAY;
  state.weeks['5'].sessionStatus.mon = undefined;
  state.weeks['5'].sessionSummary.mon = undefined;
  state.weeks['5'].gymStats.mon = undefined;
  state.weeks['5'].notes.mon = undefined;
  state.weeks['5'].gymRpe.mon = undefined;
  return state;
}

async function newContext(browser, state, { theme = 'dark', width = 390, height = 844 } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, deviceScaleFactor: 2, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text())) errors.push(message.text());
  });
  await page.goto(`${BASE}/?logger-check=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  return { context, page, errors };
}

async function startGoldenWorkout(page) {
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  await enterCockpit(page, { day: 'mon' });
  const start = page.locator('#startWorkoutBtn');
  if (await start.isVisible()) await start.click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])');
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
  await page.waitForTimeout(250);
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  // ---- A: ordinary live + Drop golden day ---------------------------------
  {
    const state = baseGoldenState('ordinary');
    const { context, page, errors } = await newContext(browser, state);
    await startGoldenWorkout(page);
    const header = await page.evaluate(() => ({
      volume: document.getElementById('cockpitActiveVolume')?.textContent?.trim() || '',
      sets: document.getElementById('cockpitActiveSets')?.textContent?.trim() || '',
      cards: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise').length,
    }));
    ok(header.volume === '2,503 kg', `ordinary header shows rounded 2,503 kg (${header.volume})`);
    ok(header.sets === '6/6', `ordinary workflow counts 6 working sets (${header.sets})`);
    await page.locator('[data-action="open-volume-breakdown"]').click();
    await page.waitForSelector('[data-volume-breakdown]');
    const sheetText = await page.locator('[data-volume-breakdown]').innerText();
    ok(/2,502\.5 kg/.test(sheetText), 'ordinary breakdown keeps 0.5 kg transparency (2,502.5 kg)');
    ok(/6 working sets/.test(sheetText) && /60 reps/.test(sheetText), 'ordinary breakdown shows 6 working sets and 60 reps');
    ok(!/working-set equivalents/.test(sheetText), 'ordinary two-row drop is not mislabelled as structured');
    ok(/1 warm-up excluded/.test(sheetText), 'ordinary breakdown states the warm-up exclusion');
    ok(/Dumbbell One Arm Lunge/.test(sheetText) && /640 kg/.test(sheetText), 'ordinary breakdown attributes 640 kg to the lunge rows');
    await page.locator('[data-volume-breakdown] [data-sheet-action="jump"]').filter({ hasText: 'Dumbbell One Arm Lunge' }).click();
    await page.waitForTimeout(250);
    const jumpCard = await page.locator('.cockpit-exercise:not(.collapsed)').getAttribute('data-liftname');
    ok(jumpCard === 'Dumbbell One Arm Lunge', `volume breakdown jump opens the exercise card (${jumpCard})`);
    ok(await page.locator('[data-volume-breakdown]').count() === 0, 'volume breakdown sheet closes after jumping');

    await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
    await page.waitForSelector('#summaryModal.active');
    await page.waitForSelector('#summaryPreview [data-volume-explanation]');
    await page.locator('#summaryPreview [data-volume-explanation] > summary').click();
    const finishText = await page.locator('#summaryPreview [data-volume-explanation]').innerText();
    ok(/How working volume is calculated/.test(finishText), 'Finish review includes the working-volume explanation');
    ok(/6 working sets/.test(finishText) && /Dumbbell One Arm Lunge/.test(finishText), 'Finish review explanation names per-exercise ordinary contributions');
    ok(errors.length === 0, `ordinary golden flow has no page errors (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ---- B: canonical structured golden day ---------------------------------
  {
    const state = baseGoldenState('structured');
    const { context, page, errors } = await newContext(browser, state);
    await startGoldenWorkout(page);
    const header = await page.evaluate(() => ({
      volume: document.getElementById('cockpitActiveVolume')?.textContent?.trim() || '',
      sets: document.getElementById('cockpitActiveSets')?.textContent?.trim() || '',
      cardVolume: [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise')]
        .find((card) => card.getAttribute('data-liftname') === 'Dumbbell One Arm Lunge')
        ?.querySelector('[data-ex-volume]')?.textContent?.trim() || '',
      cardProgress: [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise')]
        .find((card) => card.getAttribute('data-liftname') === 'Dumbbell One Arm Lunge')
        ?.querySelector('[data-ex-progress-fill]')?.style.width || '',
    }));
    ok(header.volume === '2,503 kg', `structured header shows rounded 2,503 kg (${header.volume})`);
    ok(header.sets === '5/5', `structured parent counts once (${header.sets})`);
    ok(/640 kg volume/.test(header.cardVolume) && header.cardProgress === '100%', `card shows 640 kg volume and completed progress (${header.cardVolume} / ${header.cardProgress})`);

    await page.locator('[data-action="open-volume-breakdown"]').click();
    await page.waitForSelector('[data-volume-breakdown]');
    const sheetText = await page.locator('[data-volume-breakdown]').innerText();
    ok(/2,502\.5 kg/.test(sheetText), 'structured breakdown keeps exact 2,502.5 kg');
    ok(/5 working-set equivalents/.test(sheetText) && /60 reps/.test(sheetText), 'structured breakdown shows 5 working-set equivalents and 60 reps');
    ok(/1 structured \(2 segments, counted once\)/.test(sheetText), 'structured row names the two segments counted once');
    ok(/1 warm-up excluded/.test(sheetText), 'warm-up remains excluded');
    await page.locator('[data-volume-breakdown] [data-sheet-action="jump"]').filter({ hasText: 'Dumbbell One Arm Lunge' }).click();
    await page.waitForTimeout(250);
    ok(await page.locator('.cockpit-exercise:not(.collapsed)').getAttribute('data-liftname') === 'Dumbbell One Arm Lunge', 'structured breakdown jump returns to the lunge card');

    await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
    await page.waitForSelector('#summaryModal.active');
    await page.locator('#summaryPreview [data-volume-explanation] > summary').click();
    const finishText = await page.locator('#summaryPreview [data-volume-explanation]').innerText();
    ok(/5 working-set equivalents/.test(finishText) && /1 structured \(2 segments, counted once\)/.test(finishText), 'Finish review explains the structured equivalent');
    ok(/warm-up excluded/.test(finishText), 'Finish review explains warm-up exclusions');
    ok(errors.length === 0, `structured golden flow has no page errors (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ---- C: logger UX — previous tap, numbering, card progress ---------------
  {
    const state = buildSyntheticAthleteState({ theme: 'dark' });
    const { context, page, errors } = await newContext(browser, state);
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await enterCockpit(page, { day: 'mon' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
    const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
    const prevCell = card.locator('.cockpit-set-row .set-prev-col').first();
    ok(!(await prevCell.evaluate((el) => el.classList.contains('is-empty'))), 'previous-performance cell is populated from dated history');
    await prevCell.click();
    await page.waitForTimeout(250);
    const filled = await page.evaluate(() => {
      const row = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
      const weight = row?.querySelector('.input-weight-node');
      const reps = row?.querySelector('.input-reps-node');
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const lift = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')?.getAttribute('data-liftname') || '';
      const set = stored.weeks?.['5']?.lifts?.mon?.[lift]?.[0] || {};
      return {
        weight: weight?.value || '', reps: reps?.value || '',
        storedW: String(set.w ?? ''), storedR: String(set.r ?? ''), completed: set.c === true,
        toast: document.getElementById('sysToast')?.textContent?.trim() || '',
      };
    });
    ok(filled.weight !== '' && filled.reps !== '', `PREVIOUS tap fills weight × reps (${filled.weight} × ${filled.reps})`);
    ok(filled.storedW !== '' && filled.storedR !== '' && !filled.completed, 'previous tap persists values without completing the set');
    ok(/filled from last time/i.test(filled.toast), `previous tap gives honest feedback (${filled.toast})`);

    // Warm-up and working-set numbering are independent.
    await card.locator('[data-action="append-warmup-set"]').click();
    await page.waitForTimeout(200);
    const labelsAfterWarmup = await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .set-num-lbl').allTextContents();
    const cleanLabels = labelsAfterWarmup.map((text) => text.replace(/[^A-Za-z0-9]/g, ''));
    ok(cleanLabels[0] === 'W1', `warm-up row is labelled W1 (${cleanLabels.join(',')})`);
    ok(cleanLabels.slice(1).join(',') === 'S1,S2,S3,S4', `working rows restart independently at S1 (${cleanLabels.slice(1).join(',')})`);

    // Complete the working row: card meta/progress refresh immediately and Drop appends a plain D row.
    await card.locator('.cockpit-set-row').nth(1).locator('.gym-check').check();
    await page.waitForTimeout(350);
    const afterTick = await page.evaluate(() => {
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return {
        progress: card?.querySelector('[data-ex-progress-fill]')?.style.width || '',
        count: card?.querySelector('.cockpit-ex-progress-count')?.textContent?.trim() || '',
        volume: card?.querySelector('[data-ex-volume]')?.textContent?.trim() || '',
        restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
      };
    });
    ok(afterTick.count === '1/4' && afterTick.progress === '25%', `card progress excludes warm-up and refreshes (${afterTick.count}, ${afterTick.progress})`);
    ok(/kg volume/.test(afterTick.volume), `card volume meta refreshes after tick (${afterTick.volume})`);
    ok(afterTick.restActive, 'rest timer starts after a non-final working set');
    await card.locator('[data-action="append-drop-set"]').click();
    await page.waitForTimeout(220);
    const labelsAfterDrop = (await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .set-num-lbl').allTextContents())
      .map((text) => text.replace(/[^A-Za-z0-9]/g, ''));
    ok(labelsAfterDrop.includes('D') && labelsAfterDrop.includes('W1') && labelsAfterDrop.includes('S1'), `drop row keeps plain D label (${labelsAfterDrop.join(',')})`);
    ok(errors.length === 0, `logger UX flow has no page errors (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ---- D: empty workout state + multi-select picker staging ----------------
  {
    const state = buildSyntheticAthleteState({ theme: 'light' });
    // Keep the synthetic plan/history, but open a one-off empty workout.
    const { context, page, errors } = await newContext(browser, state, { theme: 'light' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-today');
    await page.locator('#trainLanding [data-action="start-empty-workout"]').first().click();
    await page.waitForSelector('#trainCockpit:not([hidden])');
    await page.waitForSelector('#cockpitExercisesContainer [data-empty-workout]');
    const emptyCopy = await page.locator('[data-empty-workout]').innerText();
    ok(/No strength exercises planned/.test(emptyCopy) && /Add exercise/.test(emptyCopy) && /Start empty workout/.test(emptyCopy), 'empty strength workout state explains and offers direct actions');
    await page.locator('[data-empty-workout] [data-action="open-add-exercise"]').click();
    await page.waitForSelector('#addExerciseModal.active');
    await page.locator('#elMultiToggle').click();
    ok(await page.locator('#elMultiToggle').getAttribute('aria-pressed') === 'true', 'multi-select mode toggles on in the picker');
    const pick = async (name) => {
      await page.locator('#elSearchInput').fill(name);
      await page.waitForTimeout(180);
      await page.locator(`#elList [data-action="el-pick"][data-exname="${name}"]`).first().click();
      await page.waitForTimeout(120);
    };
    await pick('Barbell Bench Press');
    await pick('Barbell Row');
    await pick('Back Squat');
    const trayBefore = await page.evaluate(() => ({
      count: document.querySelector('[data-el-selection-count]')?.textContent?.trim() || '',
      names: [...document.querySelectorAll('[data-el-selection-list] .el-selection-name')].map((el) => el.textContent),
      addLabel: document.getElementById('elAddSelectedBtn')?.textContent?.trim() || '',
      focus: document.activeElement?.getAttribute?.('data-exname') || '',
    }));
    ok(trayBefore.count === '3' && trayBefore.addLabel === 'Add 3 exercises', 'multi-select stages three exercises with count-aware Add label');
    ok(trayBefore.names.join('|') === 'Barbell Bench Press|Barbell Row|Back Squat', 'staged order follows selection order');
    // Reorder the middle item up and remove then re-add Back Squat.
    const middleId = await page.locator('.el-selection-row').nth(1).getAttribute('data-el-selection-uid');
    await page.locator(`.el-selection-row[data-el-selection-uid="${middleId}"] [data-action="el-move-selected"][data-dir="up"]`).click();
    await page.waitForTimeout(120);
    const namesMoved = await page.locator('[data-el-selection-list] .el-selection-name').allTextContents();
    ok(namesMoved.join('|') === 'Barbell Row|Barbell Bench Press|Back Squat', 'picker reorders staged exercises');
    const overheadId = await page.locator('.el-selection-row').nth(2).getAttribute('data-el-selection-uid');
    await page.locator(`.el-selection-row[data-el-selection-uid="${overheadId}"] [data-action="el-remove-selected"]`).click();
    await page.waitForTimeout(100);
    ok(await page.locator('[data-el-selection-count]').innerText() === '2', 'removing a staged exercise updates the count');
    // Re-add and save once.
    await pick('Back Squat');
    await page.locator('#elAddSelectedBtn').click();
    await page.waitForFunction(() => !document.getElementById('addExerciseModal')?.classList.contains('active'), null, { timeout: 5000 });
    const saved = await page.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      for (const [weekKey, week] of Object.entries(stored.weeks || {})) {
        for (const [day, lifts] of Object.entries(week?.lifts || {})) {
          const names = Object.keys(lifts || {});
          if (names.includes('Back Squat') && names.includes('Barbell Row') && names.includes('Barbell Bench Press')) {
            return { weekKey, day, order: week.liftOrder?.[day] || [], lifts: names };
          }
        }
      }
      return { weekKey: null, day: null, order: [], lifts: [] };
    });
    ok(saved.order.join('|') === 'Barbell Row|Barbell Bench Press|Back Squat', `multi-select adds all chosen exercises once in staged order (${saved.order.join('|')})`);
    ok(saved.lifts.length === 3, `three exercises saved atomically (${saved.lifts.length})`);
    ok(await page.locator('#cockpitExercisesContainer .cockpit-exercise').count() === 3, 'cockpit renders the three added exercises after one save');
    ok(errors.length === 0, `empty/picker flow has no page errors (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ---- E: configurable final-set rest + independent warm-up rest UI -------
  {
    const state = buildSyntheticAthleteState({ theme: 'dark' });
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'dark',
    });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${BASE}/?settings=${Date.now()}#/settings/workout`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#settingsPageHost input[data-setting-key="suppressFinalSetRest"]');
    const defaultOn = await page.locator('input[data-setting-key="suppressFinalSetRest"]').isChecked();
    ok(defaultOn, 'final-set rest suppression is on by default in Settings');
    await page.locator('label.s-switch:has(input[data-setting-key="suppressFinalSetRest"])').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.suppressFinalSetRest === false, null, { timeout: 5000 });
    ok(true, 'final-set rest suppression toggle persists off');
    await page.goto(`${BASE}/?settings=${Date.now()}#/settings/timer-alerts`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#settingsRestWarmup');
    const restDefaults = await page.evaluate(() => ({
      warmup: document.getElementById('settingsRestWarmup')?.value || '',
      compound: document.getElementById('settingsRestCompound')?.value || '',
      accessory: document.getElementById('settingsRestAccessory')?.value || '',
      isolation: document.getElementById('settingsRestIsolation')?.value || '',
    }));
    ok(restDefaults.warmup === '0:45' && restDefaults.compound === '3:00' && restDefaults.accessory === '2:00' && restDefaults.isolation === '1:30',
      `warm-up rest is configured independently of working-set tiers (${JSON.stringify(restDefaults)})`);
    ok(errors.length === 0, `rest settings flow has no page errors (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ---- F: historical linked activity volume explanation --------------------
  {
    const state = baseSyntheticHistoryState();
    const fixture = buildCompactLinkedWorkoutFixture();
    const stateWithLinked = fixture.state;
    const conv = catalogueLoadModel('og_3339');
    const structured = stampCompletedSet({
      class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
      loadModel: conv, loadConvention: conv, c: true,
      segments: [
        { kind: 'drop', w: '20', r: '10', c: true },
        { kind: 'drop', w: '15', r: '8', c: true },
      ],
    }, 'Dumbbell One Arm Lunge', stateWithLinked);
    const partial = stampCompletedSet({
      c: false,
      loadModel: { sideLogging: 'independent' },
      sides: { left: { w: '20', r: '8', c: true }, right: { w: '20', r: '4', c: false } },
    }, 'Bulgarian Split Squat', stateWithLinked);
    const linkedWeek = stateWithLinked.weeks['5'];
    linkedWeek.lifts.mon['Dumbbell One Arm Lunge'] = [structured];
    linkedWeek.lifts.mon['Bulgarian Split Squat'] = [partial];
    linkedWeek.liftOrder.mon.push('Dumbbell One Arm Lunge', 'Bulgarian Split Squat');
    const context = await createBrowserContext(browser, {
      viewport: { width: 412, height: 915 }, timezoneId: 'Australia/Sydney', colorScheme: 'dark',
    });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(stateWithLinked)]);
    await context.addInitScript(pinClock, fixture.startTs);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${BASE}/?history=${Date.now()}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#homeSettingsBtn') || document.querySelector('#view-home'), null, { timeout: 30000 });
    const seeded = await page.evaluate(async ({ id, samples }) => {
      const db = await import('./js/db.js');
      return db.saveActivityStream({ id, recordingId: id, samples, sets: [] });
    }, { id: fixture.recording.id, samples: fixture.stream.samples });
    ok(seeded === true, 'linked strength stream seeded for historical detail');
    const open = page.locator('#view-home [data-action="open-activities"]:visible').first();
    if (await open.count()) await open.click();
    else await page.evaluate(() => {
      const button = document.createElement('button');
      button.setAttribute('data-action', 'open-activities');
      button.style.display = 'none';
      document.body.appendChild(button);
      button.click();
      button.remove();
    });
    await page.waitForSelector('.activity-history-row');
    await page.locator('.activity-history-row').filter({ hasText: /Strength/i }).first().click();
    await page.waitForSelector('.actd-shell');
    await page.waitForSelector('.actd-volume-explanation');
    await page.locator('.actd-volume-explanation > summary').click();
    const histText = await page.locator('.actd-volume-explanation').innerText();
    ok(/How working volume is calculated/.test(histText), 'historical activity detail includes the working-volume explanation');
    ok(/1 structured \(2 segments, counted once\)/.test(histText), 'historical activity detail explains the structured drop parent');
    ok(/1 partial-side set/.test(histText) && /warm-up excluded/.test(histText), 'historical activity detail separates partial-side and warm-up work');
    ok(errors.length === 0, `historical activity detail has no page errors (${errors.join(' | ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

function baseSyntheticHistoryState() {
  return buildSyntheticAthleteState({ theme: 'dark' });
}

if (failures.length) {
  console.error(`\n${failures.length} logger-release check(s) FAILED:`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('\nLogger volume, picker, previous fill, numbering, rest settings and historical explanation checks passed.');
