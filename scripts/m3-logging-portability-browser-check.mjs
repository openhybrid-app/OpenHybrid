// =============================================================================
// M3 — WORKOUT LOGGING + PORTABILITY BROWSER CHECK
//
// Real Chromium coverage for the stacked M3 slice:
//   • loading convention controls in Exercise settings + plain-language hint,
//     frozen snapshot on completion and convention summary on the card;
//   • independent L/R logging: partial side row, side effort, only completed
//     side work, swipe-delete markup and compact template;
//   • Set options: rest scope label, tempo prompt, duplicate set (clears
//     completion/PR/effort, keeps entered values);
//   • History saved-workout correction: convention change preview, zero-write
//     cancel, confirmed save and frozen snapshot persisted;
//   • Settings → Training context & AI brief: custom range validation, detail
//     and format options, Markdown download, copyable AI prompt with clipboard,
//     plan schema download;
//   • Plans: paste plan JSON preview/cancel/import, routine JSON file import
//     preview/cancel/confirm and routine JSON export.
//
// Screenshots are written only when M3_SCREENSHOTS is set.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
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
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse('2026-11-30T09:00:00+11:00');
const TODAY = '2026-11-30';
const SHOT_DIR = process.env.M3_SCREENSHOTS ? path.resolve(ROOT, process.env.M3_SCREENSHOTS) : null;
if (SHOT_DIR) await mkdir(SHOT_DIR, { recursive: true });

const failures = [];
const check = (condition, message) => {
  if (condition) console.log(`  ok · ${message}`);
  else { failures.push(message); console.error(`FAIL: ${message}`); }
};

async function shot(page, name) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) });
}

const program = {
  id: 'pti_demo', name: 'Personalised Strength', totalWeeks: 4,
  dossier: { creator: 'You', focus: 'Strength', philosophy: '' },
  days: {
    mon: { title: 'Upper Body', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press', 'Bulgarian Split Squat'] },
    tue: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    wed: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    thu: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    fri: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sat: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sun: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
  },
  prescriptions: {
    mon: {
      'Dumbbell Bench Press': { sets: 1, reps: '8–12' },
      'Bulgarian Split Squat': { sets: 1, reps: '8–12' },
    },
  },
  weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((week) => [
    String(week), { sets: 1, reps: '8–12', intensityLabel: 'Working Sets' },
  ])),
};

const priorSet = (w, r, extra = {}) => ({ w: String(w), r: String(r), c: true, rir: 2, rpe: 8, ...extra });

function fixture(theme = 'light', { includeHistory = true } = {}) {
  const weeks = {
    '2': {
      activationId: 'act_pti', programId: 'pti_demo', dates: { mon: '2026-11-30' }, sessionStatus: {},
      lifts: {
        mon: {
          'Dumbbell Bench Press': [{ w: '', r: '', c: false }],
          'Bulgarian Split Squat': [{ w: '', r: '', c: false }],
        },
      },
      liftOrder: { mon: ['Dumbbell Bench Press', 'Bulgarian Split Squat'] }, liftMeta: { mon: {} },
      runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {}, bodyWeight: {},
    },
  };
  if (includeHistory) {
    weeks['1'] = {
      activationId: 'act_pti', programId: 'pti_demo', sessionId: 'str_hist', sessionTitle: 'Legacy Push',
      dates: { mon: '2026-11-23' },
      lifts: {
        mon: {
          'Dumbbell Bench Press': [priorSet(20, 8), priorSet(20, 8)],
          // Deliberately legacy: no frozen snapshot, old basis "each" counts a pair twice.
          'Bench Press': [{ w: '100', r: '5', c: true, basis: 'each' }],
        },
      },
      liftOrder: { mon: ['Dumbbell Bench Press', 'Bench Press'] },
      liftMeta: { mon: {} }, notes: { mon: 'Original legacy note' }, gymRpe: { mon: '8' }, bodyWeight: {},
      gymStats: { mon: { time: '30:00', avgHR: '', maxHR: '', cals: '' } },
      sessionStatus: { mon: 'finished' },
      sessionSummary: { mon: { plannedSets: 3, completedSets: 3, skippedSets: 0, adherencePct: 100 } },
      runs: {}, runSessions: {},
    };
  }
  return {
    schemaVersion: 20, currentWeek: '2', activeProgramId: 'pti_demo', activeActivationId: 'act_pti',
    weekStartedAt: new Date(CLOCK).toISOString(),
    activations: [{ id: 'act_pti', programId: 'pti_demo', startWeek: 1, status: 'active', startedAt: '2026-11-23T09:00:00+11:00' }],
    settings: {
      sex: 'male', name: 'Synthetic Athlete', theme, onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', fitnessGoal: 'strength', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      progressionGoal: 'strength', progressionStrategy: 'double', progressionIncrement: 2.5,
      effortTrackingMode: 'rir',
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Gym', equipment: { dumbbells: true, barbell: true },
        dumbbells: { kg: [10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30], lb: [] },
        bandWeights: { L: 10, M: 20, H: 30 }, plateSetup: {},
      }],
      activeEquipmentProfileId: 'eqp_default',
    },
    customPrograms: [program],
    weeks,
    bodyWeightLog: [{ date: '2026-11-29', weight: 80 }], bodyMeasurements: [], wellnessLog: [], routines: [], weekSchedule: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0 }, loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openPage({ width = 390, height = 1000, theme = 'light', includeHistory = true, scale = 1, acceptDownloads = false } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: 'Australia/Sydney', colorScheme: theme, acceptDownloads,
  });
  const seed = fixture(theme, { includeHistory });
  await context.addInitScript(() => {
    try { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); } catch { /* ignore */ }
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error'
      && !/frame-ancestors.*ignored|net::ERR_|Blocked call to navigator\.vibrate/.test(message.text())) {
      errors.push(message.text());
    }
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 }).catch(() => {});
  if (scale !== 1) await page.addStyleTag({ content: `html { font-size: ${scale * 100}% !important; }` });
  return { context, page, errors, seed };
}

async function storedState(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
}

async function fillAndCommit(page, selector, value) {
  const input = page.locator(selector);
  await input.fill(String(value));
  await input.evaluate((node) => node.dispatchEvent(new Event('change', { bubbles: true })));
  await page.waitForTimeout(180);
}

async function openCockpitPage(options = {}) {
  const opened = await openPage(options);
  const { page } = opened;
  await enterCockpit(page, { day: 'mon' });
  const start = page.locator('#startWorkoutBtn');
  if (await start.isVisible().catch(() => false)) await start.click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
  return opened;
}

async function openExerciseSettings(page, liftName) {
  const card = page.locator(`.cockpit-exercise[data-liftname="${liftName}"]`);
  if (await card.count() === 0) {
    // Expand/choose the card from the workout outline if needed.
    await page.click('#cockpitExercisesContainer .cockpit-exercise');
  }
  await page.click(`.cockpit-exercise[data-liftname="${liftName}"] .btn-ex-config`);
  await page.waitForSelector('.exercise-config');
  await page.waitForTimeout(150);
}

async function saveExerciseSettings(page) {
  await page.click('.exercise-config [data-cm="ok"]');
  await page.waitForFunction(() => !document.querySelector('.exercise-config-overlay'), { timeout: 5000 });
  await page.waitForTimeout(300);
}

async function expandCard(page, liftName) {
  const collapsed = await page.locator(`.cockpit-exercise[data-liftname="${liftName}"].collapsed`).count();
  if (collapsed) {
    await page.locator(`.cockpit-exercise[data-liftname="${liftName}"] .cockpit-header-clickzone`).click();
    await page.waitForTimeout(300);
  }
}

try {
  // ── A. Active workout: conventions, independent sides, set options ──────
  {
    const { context, page, errors } = await openCockpitPage({ width: 390, height: 1000, theme: 'light' });

    // Exercise settings: convention controls exist, explain themselves and save.
    await openExerciseSettings(page, 'Dumbbell Bench Press');
    check(await page.locator('#exerciseConfigConventionSection').count() === 1, 'exercise settings exposes the loading convention section');
    const hintText = (await page.locator('#exerciseConfigConventionHint').innerText()).trim();
    check(/implement|dumbbell|rep/i.test(hintText), 'convention hint explains the entered meaning in plain language');
    await page.click('.exercise-config [data-conv-field="implementsMovedPerRep"][data-conv-value="2"]');
    await page.click('.exercise-config [data-conv-field="weightEntry"][data-conv-value="combined"]');
    const summary = (await page.locator('#exerciseConfigConventionSummary').innerText()).trim();
    check(/total/.test(summary), `combined pair convention summary updates (${summary})`);
    await shot(page, '01-exercise-convention-settings');
    await saveExerciseSettings(page);
    await expandCard(page, 'Dumbbell Bench Press');
    const cardSummary = await page.locator('.cockpit-exercise[data-liftname="Dumbbell Bench Press"] [data-convention-summary]').innerText();
    check(/kg total/i.test(cardSummary), `active card shows the saved convention summary (${cardSummary})`);

    // Set options: rest scope, tempo prompt, duplicate set.
    await fillAndCommit(page, '.cockpit-exercise[data-liftname="Dumbbell Bench Press"] .cockpit-set-row[data-set-index="0"] .input-weight-node', '40');
    await fillAndCommit(page, '.cockpit-exercise[data-liftname="Dumbbell Bench Press"] .cockpit-set-row[data-set-index="0"] .input-reps-node', '10');
    await page.click('.cockpit-exercise[data-liftname="Dumbbell Bench Press"] .cockpit-set-row[data-set-index="0"] .set-num-lbl');
    await page.waitForSelector('#setSheet.active');
    await page.waitForTimeout(300);
    const restScope = (await page.locator('#setSheetRestScope').innerText()).trim();
    check(/Remembered for this exercise/.test(restScope) && /Effective:/.test(restScope), `set options labels rest scope and effective value (${restScope})`);
    check(await page.locator('#setSheetSidesWrap').isHidden(), 'bilateral exercise hides separate L/R option');
    check(await page.locator('#setSheetTempoState').count() === 1, 'set options offers tempo');
    await shot(page, '02-set-options-rest-tempo-duplicate');
    await page.click('#setSheet [data-action="set-sheet-tempo"]');
    await page.waitForSelector('.cmodal-overlay .cmodal [data-cm="input"]');
    await page.fill('.cmodal-overlay .cmodal [data-cm="input"]', '3-1-2');
    await page.click('.cmodal-overlay .cmodal [data-cm="ok"]');
    await page.waitForFunction(() => !document.querySelector('.cmodal-overlay .cmodal'), { timeout: 4000 });
    await page.waitForTimeout(250);
    const tempoStored = await storedState(page);
    check(tempoStored.weeks['2'].lifts.mon['Dumbbell Bench Press'][0].tempo === '3-1-2', 'tempo saved on the set');
    await page.click('#setSheet [data-action="set-sheet-duplicate"]');
    await page.waitForFunction(() => !document.getElementById('setSheet')?.classList.contains('active'), { timeout: 5000 });
    await page.waitForTimeout(300);
    const duplicated = await storedState(page);
    const benchRows = duplicated.weeks['2'].lifts.mon['Dumbbell Bench Press'];
    check(benchRows.length === 2, 'duplicate set inserts a second row');
    check(benchRows[1].w === '40' && benchRows[1].r === '10' && benchRows[1].tempo === '3-1-2'
      && benchRows[1].c === undefined && benchRows[1].calcVersion === undefined,
    'duplicated row keeps entered values/tempo but clears completion and snapshot');

    // Complete the source row (combined 40 × 10 = 400 kg), then check frozen snapshot.
    await page.locator('.cockpit-exercise[data-liftname="Dumbbell Bench Press"] .cockpit-set-row[data-set-index="0"] .gym-check').click();
    await page.waitForTimeout(450);
    const completedState = await storedState(page);
    const completedRow = completedState.weeks['2'].lifts.mon['Dumbbell Bench Press'][0];
    const completedVolume = await page.evaluate(async (row) => {
      const { calculateSet } = await import('/js/workout/set-calculator.js');
      return calculateSet(row).volumeKg;
    }, completedRow);
    check(completedRow.calcVersion === 2 && completedRow.calc?.weightEntry === 'combined'
      && completedVolume === 400, `completed set froze combined-pair snapshot and calculated 400 kg (${completedVolume})`);

    // Independent L/R on Bulgarian Split Squat.
    await openExerciseSettings(page, 'Bulgarian Split Squat');
    const sidesChoice = page.locator('.exercise-config [data-conv-field="sideLogging"][data-conv-value="independent"]');
    check(await sidesChoice.count() === 1, 'unilateral exercise offers separate L/R logging');
    await sidesChoice.click();
    check(/separate sides|each side|left and right/i.test(await page.locator('#exerciseConfigConventionHint').innerText()),
      'independent-sides hint explains side-specific counting');
    await shot(page, '03-independent-sides-settings');
    await saveExerciseSettings(page);
    await expandCard(page, 'Bulgarian Split Squat');
    await page.waitForSelector('.cockpit-exercise[data-liftname="Bulgarian Split Squat"] .cockpit-set-row.is-independent-sides', { timeout: 5000 });
    await page.waitForTimeout(200);
    const sideRow = '.cockpit-exercise[data-liftname="Bulgarian Split Squat"] .cockpit-set-row[data-set-index="0"]';
    check(await page.locator(`${sideRow} .side-check[data-side="left"]`).count() === 1
      && await page.locator(`${sideRow} .side-check[data-side="right"]`).count() === 1,
    'independent row shows Left and Right completion checks');
    await fillAndCommit(page, `${sideRow} .input-side-weight-node[data-side="left"]`, '20');
    await fillAndCommit(page, `${sideRow} .input-side-value-node[data-side="left"]`, '10');
    await fillAndCommit(page, `${sideRow} .input-side-weight-node[data-side="right"]`, '22.5');
    await fillAndCommit(page, `${sideRow} .input-side-value-node[data-side="right"]`, '8');
    await page.locator(`${sideRow} .side-check[data-side="left"]`).evaluate((node) => node.click());
    await page.waitForFunction(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const set = state.weeks?.['2']?.lifts?.mon?.['Bulgarian Split Squat']?.[0];
      return set?.sides?.left?.c === true && !set?.c && set?.calcVersion === 2;
    }, null, { timeout: 6000 });
    const partialState = await storedState(page);
    const partial = partialState.weeks['2'].lifts.mon['Bulgarian Split Squat'][0];
    const partialCalc = await page.evaluate(async (row) => {
      const { calculateSet } = await import('/js/workout/set-calculator.js');
      return { partial: calculateSet(row).partial, workingSets: calculateSet(row).workingSets, volumeKg: calculateSet(row).volumeKg };
    }, partial);
    check(partialCalc.partial === true && partialCalc.workingSets === 0 && partialCalc.volumeKg === 400,
      `one completed side is partial with only its work counted (${JSON.stringify(partialCalc)})`);
    check(await page.locator(`${sideRow}.has-partial-side`).count() === 1, 'partial side row is marked visually');
    await shot(page, '04-independent-sides-partial');

    // Side effort picker writes to the side only.
    await page.click(`${sideRow} .side-effort-btn[data-side="left"]`);
    await page.waitForSelector('#effortPicker.active');
    await page.click('#effortPickerScale [data-rir="2"]');
    await page.waitForFunction(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const set = state.weeks?.['2']?.lifts?.mon?.['Bulgarian Split Squat']?.[0];
      return set?.sides?.left?.rir === 2 && set?.rir == null;
    }, null, { timeout: 5000 });
    await page.waitForFunction(() => !document.getElementById('effortPicker')?.classList.contains('active'), null, { timeout: 4000 });
    check(true, 'side effort picker stores RIR on the left side only and closes');

    await page.locator(`${sideRow} .side-check[data-side="right"]`).evaluate((node) => node.click());
    await page.waitForFunction(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const set = state.weeks?.['2']?.lifts?.mon?.['Bulgarian Split Squat']?.[0];
      return set?.c === true && set?.sides?.right?.c === true;
    }, null, { timeout: 6000 });
    const fullState = await storedState(page);
    const fullVolume = await page.evaluate(async (row) => {
      const { calculateSet } = await import('/js/workout/set-calculator.js');
      return calculateSet(row).volumeKg;
    }, fullState.weeks['2'].lifts.mon['Bulgarian Split Squat'][0]);
    check(fullVolume === 760, `both completed sides count 20×2×10 + 22.5×2×8 = 760 kg (${fullVolume})`);
    check(await page.locator(`${sideRow} .gym-check-container--swipe-only .set-row-delete-action[data-action="remove-set"]`).count() === 1,
      'independent row keeps the swipe-to-delete action');
    check(await page.locator(`${sideRow} .side-check[data-side="left"]`).isChecked()
      && await page.locator(`${sideRow} .side-check[data-side="right"]`).isChecked(),
    'both side checks are visibly checked after completion');
    await page.waitForTimeout(400);
    await shot(page, '05-independent-sides-complete');
    check(errors.length === 0, `active workout page has no errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── B. Historical correction preview + transactional save ────────────────
  {
    const { context, page, errors } = await openPage({ width: 390, height: 1000 });
    await page.click('#view-home [data-action="open-activities"]');
    await page.waitForSelector('#activitiesScreen .activity-history-row--strength');
    await page.click('#activitiesScreen .activity-history-row--strength');
    await page.waitForSelector('#activitiesScreen .activity-detail-shell');
    const beforeRaw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);

    await page.click('.recap-actions [data-action="edit-activity"]');
    await page.waitForSelector('#editSavedSheet.active');
    const correction = page.locator('#editSavedBody [data-edit-convention="Bench Press"]');
    check(await correction.count() === 1, 'saved workout editor exposes convention correction');
    check(await page.locator('#editSavedBody [data-edit-setup="Bench Press"]').count() === 0,
      'setup selector is omitted when the exercise has no personal setups');
    await correction.selectOption('combined');
    await page.waitForTimeout(250);
    const preview = (await page.locator('#editSavedPreview').innerText()).trim();
    check(/Volume /.test(preview) && /→/.test(preview) && /Convention|corrected/i.test(preview),
      `inline correction preview names before → after volume and comparability (${preview})`);
    check(await page.locator('#editSavedPreview').getAttribute('data-material') === 'true',
      'material correction is flagged in the preview');
    await page.locator('#editSavedPreview').scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await shot(page, '06-history-correction-preview');
    await page.click('#editSavedSheet [data-action="close-edit-saved"]');
    await page.waitForFunction(() => !document.getElementById('editSavedSheet')?.classList.contains('active'));
    check(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY) === beforeRaw,
      'cancelling the correction leaves stored history byte-identical');

    await page.click('.recap-actions [data-action="edit-activity"]');
    await page.waitForSelector('#editSavedSheet.active');
    await page.locator('#editSavedBody [data-edit-convention="Bench Press"]').selectOption('combined');
    await page.click('#editSavedSheet [data-action="save-edit-saved"]');
    await page.waitForFunction(() => !document.getElementById('editSavedSheet')?.classList.contains('active'), { timeout: 6000 });
    await page.waitForTimeout(300);
    const saved = await storedState(page);
    const corrected = saved.weeks['1'].lifts.mon['Bench Press'][0];
    const correctedCalc = await page.evaluate(async (row) => {
      const { calculateSet } = await import('/js/workout/set-calculator.js');
      return calculateSet(row).volumeKg;
    }, corrected);
    check(corrected.calcVersion === 2 && correctedCalc === 500,
      `saved correction resealed snapshot and volume is now 500 kg (${correctedCalc})`);
    check(saved.weeks['1'].sessionId === 'str_hist' && saved.weeks['1'].notes.mon === 'Original legacy note',
      'correction preserves session identity and unrelated note');
    check(errors.length === 0, `history correction page has no errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── C. Training context v2 options, Markdown, prompt, schema ─────────────
  {
    const { context, page, errors } = await openPage({ width: 390, height: 1000, acceptDownloads: true });
    try { await context.grantPermissions(['clipboard-read', 'clipboard-write']); } catch { /* clipboard optional */ }
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay.active');
    await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="data-storage"]');
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
    await page.waitForSelector('#settingsPageHost [data-action="open-training-context-sheet"]');
    await page.click('#settingsPageHost [data-action="open-training-context-sheet"]');
    await page.waitForSelector('.training-context-sheet');
    await page.waitForTimeout(200);
    check(await page.locator('.training-context-check').count() === 13, 'training context sheet lists all 13 inclusion groups');
    check(await page.locator('[data-tc-include="notes"]').isChecked() === false, 'private training notes are opt-in (off by default)');
    check((await page.locator('#trainingContextDetail option').allInnerTexts()).join('|') === 'Compact|Detailed'
      && /Compact gives totals and working sets; Detailed adds conventions, sides and estimates/.test(await page.locator('.training-context-sheet').innerText()),
    'detail selector keeps short labels plus an explanatory hint at narrow widths');

    await page.selectOption('#trainingContextRange', 'custom');
    await page.fill('#trainingContextFrom', '2026-11-30');
    await page.fill('#trainingContextTo', '2026-11-01');
    await page.click('[data-tc-action="export-context"]');
    await page.waitForTimeout(250);
    check(await page.locator('#trainingContextRangeError').isVisible()
      && /valid start date/i.test(await page.locator('#trainingContextRangeError').innerText()),
    'invalid custom range is refused with an inline message');

    await page.fill('#trainingContextFrom', '2026-11-16');
    await page.fill('#trainingContextTo', '2026-11-23');
    await page.selectOption('#trainingContextDetail', 'detailed');
    await page.selectOption('#trainingContextFormat', 'markdown');
    await page.waitForTimeout(150);
    await shot(page, '07-training-context-sheet');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      page.click('[data-tc-action="export-context"]'),
    ]);
    check(download?.suggestedFilename() === `openhybrid-training-context-${TODAY}.md`,
      `Markdown context downloads with dated .md filename (${download?.suggestedFilename?.() || 'none'})`);
    if (download) {
      const body = await readFile(await download.path(), 'utf8');
      check(/^# openHybrid training context/.test(body) && /Range: 2026-11-16 to 2026-11-23 \(8 days\)/.test(body)
        && /Detail: detailed/.test(body), 'Markdown brief carries the chosen range and detail');
      check(!body.includes('Synthetic Athlete') && !body.includes('Original legacy note'),
        'Markdown brief excludes the athlete name and private notes by default');
    }
    await page.click('[data-tc-action="copy-prompt"]');
    await page.waitForTimeout(500);
    const status = (await page.locator('#trainingContextStatus').innerText()).trim();
    check(/copied/i.test(status), `AI prompt copy reports status (${status})`);
    check(await page.locator('[data-tc-action="copy-brief"]').count() === 1
      && await page.locator('[data-tc-action="copy-example"]').count() === 1,
    'brief, prompt and example copy controls are present');
    await page.click('.training-context-details summary');
    await page.waitForSelector('[data-tc-action="export-schema"]', { state: 'visible' });
    const [schemaDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      page.click('[data-tc-action="export-schema"]'),
    ]);
    check(schemaDownload?.suggestedFilename() === `openhybrid-plan-schema-${TODAY}.json`,
      `plan schema downloads with dated filename (${schemaDownload?.suggestedFilename?.() || 'none'})`);
    if (schemaDownload) {
      const schema = JSON.parse(await readFile(await schemaDownload.path(), 'utf8'));
      check(schema.$schema?.includes('2020-12') && schema.properties?.format?.const === 'openhybrid-plan'
        && schema.properties?.version?.const === 2, 'downloaded JSON Schema matches openhybrid-plan v2');
    }
    await page.click('.training-context-sheet [data-cm="cancel"]');
    await page.waitForFunction(() => !document.querySelector('.training-context-sheet'), { timeout: 4000 });
    check(errors.length === 0, `training context sheet has no errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── D. Plans: paste plan JSON, routine import/export, 320 dark capture ──
  {
    const { context, page, errors } = await openPage({ width: 390, height: 1000, acceptDownloads: true });
    await page.click('.nav-item[data-target="program"]');
    await page.waitForSelector('#plansHome');
    await page.click('#plansHome [data-action="open-plans-create-menu"]');
    await page.waitForSelector('.action-menu');
    const menuText = await page.locator('.action-menu').innerText();
    check(/Import routine \(\.json\)/.test(menuText) && /Paste plan JSON/.test(menuText),
      'Plans create menu offers routine import and paste plan JSON');
    await page.click('.action-menu [data-action="open-plan-paste"]');
    await page.waitForSelector('.plan-paste-sheet');
    const pastedPlan = {
      format: 'openhybrid-plan', version: 2,
      plan: {
        name: 'Pasted AI Block', totalWeeks: 4, notes: 'Progressive overload; deload if needed.',
        days: {
          mon: { title: 'Strength', badge: 'Training', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: ['Back Squat'] },
          tue: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
          wed: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
          thu: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
          fri: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
          sat: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
          sun: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
        },
        prescriptions: { mon: { 'Back Squat': { sets: 4, reps: '5', weight: 100, restSec: 150, targetRirMin: 1, targetRirMax: 2 } } },
        progressionStyle: 'double',
      },
    };
    await page.fill('#planPasteText', JSON.stringify(pastedPlan));
    await page.click('.plan-paste-sheet [data-cm="ok"]');
    await page.waitForSelector('.cmodal-overlay .cmodal');
    const previewText = await page.locator('.cmodal').last().innerText();
    check(/Pasted AI Block · 4 weeks · 1 training day/.test(previewText) && /No normalization changes are needed/.test(previewText),
      'pasted plan opens the same normalization preview before writing');
    await page.waitForTimeout(350);
    await shot(page, '08-plan-paste-preview');
    const beforeConfirm = await storedState(page);
    check(!beforeConfirm.customPrograms.some((entry) => entry.name === 'Pasted AI Block'),
      'pasted plan writes nothing before confirmation');
    await page.click('.cmodal-overlay .cmodal [data-cm="cancel"]');
    await page.waitForFunction(() => !document.querySelector('.cmodal-overlay .cmodal'), { timeout: 4000 });
    check(!(await storedState(page)).customPrograms.some((entry) => entry.name === 'Pasted AI Block'),
      'cancelling paste preview leaves My Plans unchanged');

    await page.click('#plansHome [data-action="open-plans-create-menu"]');
    await page.waitForSelector('.action-menu');
    await page.click('.action-menu [data-action="open-plan-paste"]');
    await page.waitForSelector('.plan-paste-sheet');
    await page.fill('#planPasteText', JSON.stringify(pastedPlan));
    await page.click('.plan-paste-sheet [data-cm="ok"]');
    await page.waitForSelector('.cmodal-overlay .cmodal');
    await page.click('.cmodal-overlay .cmodal [data-cm="ok"]');
    await page.waitForFunction(() => document.querySelector('#progLibraryContent')?.textContent?.includes('Pasted AI Block'), null, { timeout: 8000 });
    const afterPaste = await storedState(page);
    const pastedSaved = afterPaste.customPrograms.find((entry) => entry.name === 'Pasted AI Block');
    check(!!pastedSaved && pastedSaved.prescriptions.mon['Back Squat'].targetRirMin === 1
      && pastedSaved.notes === 'Progressive overload; deload if needed.',
    'confirmed paste saves the structured v2 plan to My Plans');
    check(afterPaste.activeProgramId === 'pti_demo', 'importing a plan never activates it automatically');

    // Routine JSON import via the hidden file picker.
    const routineFile = {
      format: 'openhybrid-routine', version: 1,
      routine: {
        name: 'Imported M3 Routine', note: 'Keep elbows tucked.', category: 'gym',
        days: { mon: { title: 'Imported M3 Routine', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Barbell Row'] } },
        prescriptions: { mon: { 'Barbell Row': { sets: 3, reps: '8', weight: 60, restSec: 90, targetRirMin: 1, targetRirMax: 2 } } },
      },
    };
    const routinePath = path.join(os.tmpdir(), `openhybrid-routine-${process.pid}.json`);
    await writeFile(routinePath, JSON.stringify(routineFile, null, 2));
    await page.setInputFiles('#routineImportFile', routinePath);
    await page.waitForSelector('.cmodal-overlay .cmodal');
    const routinePreview = await page.locator('.cmodal').last().innerText();
    check(/Imported M3 Routine · 1 exercise · 3 sets/.test(routinePreview)
      && /Nothing is saved until you confirm/.test(routinePreview),
    'routine JSON import opens a preview with counts and no-write promise');
    await page.click('.cmodal-overlay .cmodal [data-cm="cancel"]');
    await page.waitForFunction(() => !document.querySelector('.cmodal-overlay .cmodal'), { timeout: 4000 });
    check((await storedState(page)).routines.length === 0, 'cancelling routine import writes nothing');
    await page.setInputFiles('#routineImportFile', routinePath);
    await page.waitForSelector('.cmodal-overlay .cmodal');
    await page.click('.cmodal-overlay .cmodal [data-cm="ok"]');
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').routines || []).length === 1, null, { timeout: 8000 });
    const routineSaved = (await storedState(page)).routines[0];
    check(routineSaved.name === 'Imported M3 Routine' && routineSaved.note === 'Keep elbows tucked.'
      && routineSaved.prescriptions.mon['Barbell Row'].sets === 3,
    'confirmed routine import saves template content to the routine library');
    await page.waitForSelector('#progLibraryContent .routine-card');
    await page.click('#progLibraryContent .routine-card [data-action="open-routine-menu"]');
    await page.waitForSelector('.action-menu');
    check(/Export routine \(\.json\)/.test(await page.locator('.action-menu').innerText()), 'routine menu offers portable JSON export');
    const [routineDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      page.click('.action-menu [data-action="export-routine-json"]'),
    ]);
    check(routineDownload?.suggestedFilename() === 'imported-m3-routine.json',
      `routine export downloads a dated-safe filename (${routineDownload?.suggestedFilename?.() || 'none'})`);
    if (routineDownload) {
      const exportedRoutine = JSON.parse(await readFile(await routineDownload.path(), 'utf8'));
      check(exportedRoutine.format === 'openhybrid-routine' && exportedRoutine.version === 1
        && exportedRoutine.routine.name === 'Imported M3 Routine'
        && !JSON.stringify(exportedRoutine).includes(routineSaved.id),
      'exported routine JSON carries template content only, no stored identity');
    }
    check(errors.length === 0, `plans flows have no errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── E. 320px Studio dark 200% text screenshot for the new sheets ─────────
  {
    const { context, page, errors } = await openPage({ width: 320, height: 760, theme: 'dark', scale: 2 });
    await page.evaluate(async () => {
      const { confirmModal } = await import('/js/ui/confirm-modal.js');
      window.__m3DarkConfirm = confirmModal({ title: 'Import plan?', message: 'Preview stays local.' });
    });
    await page.waitForSelector('.cmodal-overlay .cmodal__title');
    const titleColor = await page.locator('.cmodal-overlay .cmodal__title').evaluate((node) => getComputedStyle(node).color);
    const rgb = (titleColor.match(/\d+/g) || []).map(Number);
    const luminance = rgb.length >= 3 ? 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] : 0;
    check(luminance > 170, `confirm modal title is light on the Studio dark panel (${titleColor})`);
    await page.click('.cmodal-overlay [data-cm="cancel"]');
    await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'), { timeout: 3000 });
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay.active');
    await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="data-storage"]');
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
    await page.waitForSelector('#settingsPageHost [data-action="open-training-context-sheet"]');
    await page.click('#settingsPageHost [data-action="open-training-context-sheet"]');
    await page.waitForSelector('.training-context-sheet');
    await page.waitForTimeout(300);
    const geometry = await page.evaluate(() => {
      const sheet = document.querySelector('.training-context-sheet');
      const rect = sheet?.getBoundingClientRect();
      const controls = [...sheet.querySelectorAll('button, select, input[type="checkbox"]')].map((node) => node.getBoundingClientRect());
      const small = controls.filter((box) => box.height > 0 && box.height < 32).length;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        sheetWidth: rect?.width || 0,
        viewport: window.innerWidth,
        small,
      };
    });
    check(geometry.scrollWidth <= geometry.clientWidth + 1, '320px @200% text training context sheet does not overflow horizontally');
    check(geometry.sheetWidth <= geometry.viewport, '320px sheet fits inside the viewport');
    await shot(page, '09-training-context-320-dark-200pct');
    await page.click('.training-context-sheet [data-cm="cancel"]');
    await page.waitForFunction(() => !document.querySelector('.training-context-sheet'), { timeout: 4000 });
    check(errors.length === 0, `320 dark flow has no errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  try { await rm(path.join(os.tmpdir(), `openhybrid-routine-${process.pid}.json`), { force: true }); } catch { /* best effort */ }
}

if (failures.length) {
  console.error(`\nm3-logging-portability-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nm3-logging-portability-browser-check: PASS — conventions, sides, corrections, context and portability.');
