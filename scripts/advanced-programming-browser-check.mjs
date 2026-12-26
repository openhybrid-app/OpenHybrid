// =============================================================================
// 0.41.0 — ADVANCED PROGRAMMING BROWSER CHECK
//
// Real-Chromium product loop over synthetic data:
//   • legacy plan converts transactionally on target save; Cancel writes nothing
//   • structured set-plan builder (drop chain), progression policy and TM manager
//   • resolved percentage target, equipment rounding and frozen session snapshot
//   • canonical cockpit: target placeholders, rest/tempo meta, segments, Why,
//     session-only override persistence and clearing on Finish
//   • session recap counts structured work once and offers the same Why sheet
//   • Settings Progression rows: TM edit appends a superseded record; Deload
//     defaults cancel/save are honest
//   • 390px overflow and page errors checked throughout.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(0);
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
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/index.html`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse('2026-12-21T09:00:00Z');
const TODAY = '2026-12-21';

const failures = [];
const check = (condition, message) => {
  if (condition) console.log(`  ok · ${message}`);
  else { failures.push(message); console.error(`FAIL: ${message}`); }
};

const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
  day, { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
]));
days.mon = { title: 'Upper strength', desc: 'Bench Press (3x8).', runs: 'Rest', lifts: ['Bench Press', 'Back Squat'] };
const program = {
  id: 'prog_adv', name: 'Advanced Synthetic', totalWeeks: 4,
  dossier: { creator: 'You', focus: 'Strength', philosophy: '' },
  days,
  prescriptions: {
    mon: {
      'Bench Press': { sets: 3, reps: '8' },
      'Back Squat': { sets: 3, reps: '5' },
    },
  },
  weeklyVolModifiers: {
    '1': { sets: 3, reps: '8', intensityLabel: 'Build' },
    '2': { sets: 3, reps: '8', intensityLabel: 'Build' },
    '3': { sets: 4, reps: '8', intensityLabel: 'Overload' },
    '4': { sets: 2, reps: '8', intensityLabel: 'Deload week' },
  },
};

function fixture() {
  return {
    schemaVersion: 20,
    currentWeek: '1',
    activeProgramId: program.id,
    activeActivationId: 'act_adv',
    weekStartedAt: '2026-12-21T08:00:00.000Z',
    activations: [{ id: 'act_adv', programId: program.id, startWeek: 1, status: 'active', startedAt: '2026-12-01T08:00:00.000Z' }],
    settings: {
      sex: 'male', name: 'Synthetic Athlete', theme: 'light', onboardingComplete: true,
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      fitnessGoal: 'strength', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      progressionGoal: 'strength', progressionStrategy: 'double', progressionIncrement: 2.5,
      effortTrackingMode: 'rir',
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Home gym',
        equipment: { barbell: true, rack: true, bench: true, dumbbells: true, cables: false },
        dumbbells: { kg: [], lb: [] }, machineStacks: {},
        bandWeights: { L: 10, M: 20, H: 30 },
        plateSetup: {
          kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} },
          lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} },
        },
        resistanceIncrementKg: 2.5,
      }],
      activeEquipmentProfileId: 'eqp_default',
      exercisePrefs: {},
      restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
    },
    customPrograms: [program],
    weeks: {
      '1': {
        activationId: 'act_adv', programId: program.id,
        dates: { mon: TODAY },
        lifts: { mon: {} }, liftOrder: { mon: [] }, liftMeta: { mon: {} },
        runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyStats: {}, gymStats: {},
        sessionStatus: {}, sessionSummary: {},
      },
      'arch:act_adv:0': {
        activationId: 'act_adv', programId: program.id,
        dates: { mon: '2026-12-14' },
        lifts: { mon: { 'Bench Press': [{ w: '80', r: '5', c: true, tr: 5 }] } },
        liftOrder: { mon: ['Bench Press'] }, liftMeta: { mon: {} },
        sessionStatus: { mon: 'finished' }, sessionSummary: { mon: {} },
        runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {},
      },
    },
    bodyWeightLog: [{ date: '2026-12-20', weight: 80 }],
    bodyMeasurements: [], wellnessLog: [], progressPhotos: [], customExercises: [],
    routines: [], libraryFolders: [], weekSchedule: {}, weekScheduleMeta: {}, weekScheduleExtras: {},
    prGoals: {}, programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0, lastRecordedDate: null },
    loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const context = await createBrowserContext(browser, {
  viewport: { width: 390, height: 900 }, timezoneId: 'UTC',
});
await context.addInitScript(([key, value]) => {
  if (!localStorage.getItem(key)) localStorage.setItem(key, value);
}, [STORAGE_KEY, JSON.stringify(fixture())]);
await context.addInitScript(pinClock, CLOCK);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => { errors.push(String(error)); console.error('PAGEERROR:', String(error)); });
page.on('console', (message) => {
  if (message.type() === 'error' && !/ERR_|Blocked call to navigator/.test(message.text())) errors.push(message.text());
});
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForSelector('#view-home.active .today-card', { timeout: 30000 });

const readState = () => page.evaluate(async () => (await import('./js/state.js')).appState);
const programNow = () => page.evaluate(() => {
  const saved = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
  return saved?.customPrograms?.find((entry) => entry.id === 'prog_adv') || null;
});

// v24 migration on boot must preserve the legacy archived week and add TM store.
{
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE_KEY);
  check(stored.schemaVersion === 24, `boot upgrade writes schema v24 (got ${stored.schemaVersion})`);
  check(Array.isArray(stored.trainingMaxes), 'v24 migration seeds trainingMaxes array');
  const live = await readState();
  const archivedWeeks = Object.values(live.weeks || {}).filter((week) => week?.lifts?.mon?.['Bench Press']?.[0]?.w === '80');
  check(archivedWeeks.length === 1, 'archived history survives upgrade and split-storage rehydration');
}

// ── 1. Builder: Cancel zero writes, target conversion, structured set plan,
//        program policy and TM manager ───────────────────────────────────────
await page.click('.bottom-nav .nav-item[data-target="program"]');
await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('prog_adv'));
await page.waitForSelector('#builderViewContainer .program-editor');
await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
await page.waitForSelector('#builderViewContainer .program-editor__day-card');

const beforeCancel = JSON.stringify(await programNow());
await page.click('#builderViewContainer [data-action="b-lift-target"]');
await page.waitForSelector('#builderTargetSheet.active');
check((await page.locator('#builderTargetSheet').innerText()).includes('% of training max'), 'target sheet exposes % of training max');
await page.fill('#bTargetSets', '5');
await page.click('[data-action="b-close-target"]');
await page.waitForTimeout(150);
check(JSON.stringify(await programNow()) === beforeCancel, 'Cancel target sheet writes nothing');

// Reopen and edit Bench Press to 3×5 @ 80% TM with rest/tempo/effort.
await page.click('#builderViewContainer [data-action="b-lift-target"]');
await page.waitForSelector('#builderTargetSheet.active');
await page.click('[data-action="b-manage-tm"]');
await page.waitForSelector('#featureSheet-training-max-manager');
await page.click('#featureSheet-training-max-manager [data-sheet-action="tm-add"]');
await page.waitForSelector('#featureSheet-training-max-manager [data-tm-field="value"]');
const tmExercise = await page.inputValue('#featureSheet-training-max-manager [data-tm-field="exerciseName"]');
check(tmExercise === 'Bench Press', `TM manager prefills target exercise (got ${tmExercise})`);
await page.fill('#featureSheet-training-max-manager [data-tm-field="value"]', '100');
await page.fill('#featureSheet-training-max-manager [data-tm-field="effectiveDate"]', TODAY);
await page.click('#featureSheet-training-max-manager [data-sheet-action="tm-save"]');
await page.waitForSelector('#featureSheet-training-max-manager .tm-row');
check((await page.locator('#featureSheet-training-max-manager').innerText()).includes('Not referenced'), 'pre-save TM manager honestly reports no canonical plan yet');
await page.click('#featureSheet-training-max-manager .feat-sheet__close');
await page.waitForSelector('#builderTargetSheet.active');
check((await page.locator('#bTargetTmStatus').innerText()).includes('Training max: 100 kg'), 'target sheet resolves the matching TM');
await page.fill('#bTargetSets', '3');
await page.fill('#bTargetReps', '5');
await page.fill('#bTargetWeight', '');
await page.fill('#bTargetPercent', '80');
await page.fill('#bTargetRest', '150');
await page.fill('#bTargetTempo', '3-1-2');
await page.fill('#bTargetRirMin', '1');
await page.fill('#bTargetRirMax', '2');
await page.click('[data-action="b-target-save"]');
await page.waitForTimeout(220);
check(!(await page.locator('#builderTargetSheet').evaluate((el) => el.classList.contains('active'))), 'target sheet closes after Save');
const afterBench = await programNow();
check(afterBench?.prescriptionPlan?.version === 2, 'Save converts legacy program to canonical v2 plan');
check(!afterBench?.prescriptions, 'commit removes redundant legacy prescriptions');
check(afterBench?.prescriptionPlan?.days?.mon?.[0]?.sets?.[0]?.load?.kind === 'trainingMaxPercent'
  && afterBench?.prescriptionPlan?.days?.mon?.[0]?.sets?.[0]?.load?.percent === 80, '80% training-max load persisted');

// Second row (Back Squat) → structured drop-chain set plan.
await page.locator('#builderViewContainer [data-action="b-lift-target"]').nth(1).click();
await page.waitForSelector('#builderTargetSheet.active');
await page.click('#builderTargetSheet [data-action="b-open-set-plan"]');
await page.waitForSelector('#featureSheet-set-plan-builder');
await page.click('#featureSheet-set-plan-builder [data-sheet-action="template"][data-template="drop-chain"]');
await page.waitForTimeout(120);
check((await page.locator('#featureSheet-set-plan-builder .set-plan-detail, #featureSheet-set-plan-builder .set-plan-row').innerText()).length > 0, 'set plan builder renders the structured sets');
await page.click('#featureSheet-set-plan-builder [data-sheet-action="save-set-plan"]');
await page.waitForSelector('#builderTargetSheet.active');
check((await page.locator('#bTargetSetPlanSummary').innerText()).toLowerCase().includes('drop'), 'target sheet summarises the Drop chain plan');
await page.click('[data-action="b-target-save"]');
await page.waitForTimeout(220);
const afterSquat = await programNow();
const squatBlock = afterSquat?.prescriptionPlan?.days?.mon?.find((block) => block.exerciseName === 'Back Squat');
check(squatBlock?.sets?.[0]?.class === 'drop' && squatBlock?.sets?.[0]?.segments?.length >= 2, 'structured drop chain persists in the canonical plan');

// Program policy: Linear via policy sheet.
await page.click('#builderViewContainer [data-action="b-close-day"]');
await page.waitForSelector('#builderViewContainer [data-action="b-section"][data-section="progression"]');
await page.click('#builderViewContainer [data-action="b-section"][data-section="progression"]');
await page.waitForSelector('#builderSection-progression');
check((await page.locator('.program-editor__policy-card').innerText()).includes('Program default'), 'progression tab shows the policy card');
await page.click('[data-action="b-open-program-policy"]');
await page.waitForSelector('#featureSheet-policy-sheet');
await page.click('#featureSheet-policy-sheet [data-sheet-action="policy-method"][data-method="linear"]');
await page.click('#featureSheet-policy-sheet [data-sheet-action="save-policy"]');
await page.waitForTimeout(220);
check((await programNow())?.prescriptionPlan?.progression?.preset === 'linear', 'program policy saves Linear on the canonical plan');

// Analysis / weekly preview: resolved target + deload week sample.
await page.click('#builderViewContainer [data-action="b-section"][data-section="analysis"]');
await page.waitForSelector('#builderSection-analysis .program-editor__preview-list');
await page.selectOption('[data-action="b-preview-week"]', '4');
await page.waitForTimeout(160);
const previewText = await page.locator('.program-editor__preview-list').innerText();
check(/Bench Press[\s\S]*2 × 5/.test(previewText), `weekly preview applies the deload (halves 3 sets to 2): ${previewText.slice(0, 140).replace(/\n/g, ' ')}`);
check(/80 kg/.test(previewText) && /80% of TM/.test(previewText), 'weekly preview shows the resolved load and training-max rule');

// Reload: canonical plan and TM persist, target sheet still resolves the TM.
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('#view-home.active .today-card', { timeout: 30000 });
await page.click('.bottom-nav .nav-item[data-target="program"]');
await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('prog_adv'));
await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
await page.click('#builderViewContainer [data-action="b-lift-target"]');
await page.waitForSelector('#builderTargetSheet.active');
check((await page.locator('#bTargetTmStatus').innerText()).includes('Training max: 100 kg'), 'TM target survives reload');
check((await page.inputValue('#bTargetPercent')) === '80', '80% load survives reload');
await page.click('[data-action="b-close-target"]');
await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('prog_adv').constructor || null).catch(() => {});
await page.click('#builderViewContainer [data-action="close-builder"]');

// ── 2. Settings: TM edit appends; Deload default cancel/save ────────────────
await page.evaluate(async () => { (await import('./js/settings.js')).openSettings('training.progression', '', document.body, null); });
await page.waitForSelector('#settingsPageHost [data-action="open-training-max-manager"]');
const progressionText = await page.locator('#settingsPageHost').innerText();
check(/Training maxes/i.test(progressionText) && /Deload defaults/i.test(progressionText), 'Settings Training → Progression lists TM and Deload rows');
await page.click('#settingsPageHost [data-action="open-training-max-manager"]');
await page.waitForSelector('#featureSheet-training-max-manager .tm-row');
await page.click('#featureSheet-training-max-manager [data-sheet-action="tm-edit"]');
await page.waitForSelector('#featureSheet-training-max-manager [data-tm-field="value"]');
await page.fill('#featureSheet-training-max-manager [data-tm-field="value"]', '105');
await page.fill('#featureSheet-training-max-manager [data-tm-field="effectiveDate"]', '2027-01-15');
await page.click('#featureSheet-training-max-manager [data-sheet-action="tm-save"]');
await page.waitForSelector('#featureSheet-training-max-manager .tm-row');
const tmState = await readState();
check(tmState.trainingMaxes.length === 2, 'editing a TM appends a second dated record');
check(tmState.trainingMaxes.some((record) => record.valueKg === 100) && tmState.trainingMaxes.some((record) => record.valueKg === 105), 'old TM is preserved while new value is stored');
await page.click('#featureSheet-training-max-manager .feat-sheet__close');

await page.evaluate(async () => { (await import('./js/settings.js')).openSettings('training.progression', '', document.body, null); });
await page.waitForSelector('#settingsPageHost [data-action="open-deload-defaults"]');
await page.click('#settingsPageHost [data-action="open-deload-defaults"]');
await page.waitForSelector('#featureSheet-policy-sheet');
await page.check('#featureSheet-policy-sheet [data-deload-include]');
await page.waitForTimeout(80);
await page.click('#featureSheet-policy-sheet [data-sheet-action="save-policy"]');
await page.waitForTimeout(220);
const deloadState = await readState();
check(deloadState.settings?.deloadDefaults?.volumeReduce === 'halve', 'Deload default saves to settings');
await page.evaluate(async () => { (await import('./js/settings.js')).openSettings('training.progression', '', document.body, null); });
await page.waitForSelector('#settingsPageHost [data-action="open-deload-defaults"]');
await page.click('#settingsPageHost [data-action="open-deload-defaults"]');
await page.waitForSelector('#featureSheet-policy-sheet');
const beforeDeloadCancel = JSON.stringify((await readState()).settings?.deloadDefaults || null);
await page.click('#featureSheet-policy-sheet [data-sheet-action="cancel-policy"]');
await page.waitForTimeout(120);
check(JSON.stringify((await readState()).settings?.deloadDefaults || null) === beforeDeloadCancel, 'Cancel Deload sheet writes nothing');
await page.evaluate(async () => { const settings = await import('./js/settings.js'); settings.closeSettings({ replaceHash: true }); });
await page.waitForTimeout(100);
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('#view-home.active .today-card', { timeout: 30000 });

// ── 3. Active canonical workout, override, structured segment logging, finish ─
await enterCockpit(page, { day: 'mon' });
if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.click('#startWorkoutBtn');
await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
await page.waitForTimeout(250);

const benchCard = page.locator('#cockpitExercisesContainer .cockpit-exercise[data-lift-display="Bench Press"]');
check(await benchCard.locator('[data-action="open-target-why"]').count() > 0, 'cockpit shows Why this target for the canonical plan');
const benchRow = benchCard.locator('.cockpit-set-row').first();
const benchPlaceholder = await benchRow.locator('.input-weight-node').getAttribute('placeholder');
check(benchPlaceholder === '80', `cockpit placeholder shows 80% of the 100 kg TM (equipment rounded; got ${benchPlaceholder})`);
check((await benchRow.locator('.input-reps-node').getAttribute('placeholder')) === '5', 'cockpit reps placeholder shows the prescribed 5');
const benchMeta = await benchRow.locator('[data-target-meta]').innerText();
check(/Tempo 3-1-2/.test(benchMeta) && /RIR 1–2/.test(benchMeta), `cockpit shows tempo and RIR metadata (${benchMeta})`);

// Explanation + manual session override.
await benchCard.locator('[data-action="open-target-why"]').click();
await page.waitForSelector('#featureSheet-next-target-why');
const whyText = await page.locator('#featureSheet-next-target-why').innerText();
check(/why/i.test(whyText) && /equipment/i.test(whyText) && /adjust for this session/i.test(whyText), 'Why sheet explains target, evidence and adjustment entry');
await page.click('#featureSheet-next-target-why [data-sheet-action="why-adjust"]');
await page.waitForSelector('#featureSheet-next-target-why [data-override-field="reps"]');
await page.fill('#featureSheet-next-target-why [data-override-field="weight"]', '75');
await page.fill('#featureSheet-next-target-why [data-override-field="reps"]', '6');
await page.fill('#featureSheet-next-target-why [data-override-field="reason"]', 'felt strong');
await page.click('#featureSheet-next-target-why [data-sheet-action="override-save"]');
await page.waitForTimeout(300);
const overrideText = await page.locator('#featureSheet-next-target-why').innerText();
check(/override/i.test(overrideText), 'saved override is shown in the explanation sheet');
await page.click('#featureSheet-next-target-why [data-sheet-action="why-close"]');
const overrideStored = await page.evaluate(async () => {
  const state = (await import('./js/state.js')).appState;
  const week = state.weeks['1'];
  const session = Object.values(week.sessions || {})[0];
  return { sessionId: session?.sessionOccurrenceId || null, overrides: week.sessionOverrides?.[session?.sessionOccurrenceId] || [], snapshot: week.sessionSnapshots?.[session?.sessionOccurrenceId] || null };
});
check(overrideStored.sessionId && overrideStored.overrides.length === 1 && overrideStored.overrides[0].target.weightKg === 75, 'override persists on the active occurrence only');
check(overrideStored.snapshot?.blocks?.[0]?.sets?.[0]?.appliedLoadKg === 80, 'frozen session snapshot keeps the pre-override 80 kg prescribed load');

// Log Bench Press set 1 (80 × 5) and Back Squat structured segments.
await benchRow.locator('.input-weight-node').fill('80');
await benchRow.locator('.input-reps-node').fill('5');
await benchRow.locator('.gym-check').check();
await page.waitForTimeout(180);

const squatCard = page.locator('#cockpitExercisesContainer .cockpit-exercise[data-lift-display="Back Squat"]');
if (!(await squatCard.locator('.set-segment-row').first().isVisible().catch(() => false))) {
  await squatCard.locator('.cockpit-header-clickzone').click();
  await page.waitForTimeout(150);
}
const segRows = squatCard.locator('.set-segment-row');
check(await segRows.count() >= 2, `structured Back Squat row renders ${await segRows.count()} segments`);
const segWeights = ['60', '50'];
const segReps = ['6', '6'];
for (let index = 0; index < 2; index += 1) {
  const segment = segRows.nth(index);
  if (await segment.locator('.input-seg-weight-node').count()) await segment.locator('.input-seg-weight-node').fill(segWeights[index]);
  await segment.locator('.input-seg-value-node').fill(segReps[index]);
}
await squatCard.locator('.cockpit-set-row .gym-check').first().check();
await page.waitForTimeout(260);
const logged = await page.evaluate(async () => {
  const state = (await import('./js/state.js')).appState;
  const week = state.weeks['1'];
  const session = Object.values(week.sessions || {})[0];
  const snapshot = week.sessionSnapshots?.[session?.sessionOccurrenceId];
  const lifts = week.lifts?.mon || {};
  return {
    sessionId: session?.sessionOccurrenceId,
    status: session?.status,
    blocks: session?.blocks?.map((block) => ({ name: block.exerciseName, sets: block.sets.map((set) => ({
      performed: set.performedSetId, completed: set.completed, segments: set.segments?.map((segment) => ({ id: segment.performedSegmentId, completed: segment.completed, reps: segment.reps, load: segment.loadKg })) || [],
    })) })) || [],
    snapshot: snapshot ? { id: snapshot.sessionOccurrenceId, applied: snapshot.blocks?.[0]?.sets?.[0]?.appliedLoadKg, capturedAt: snapshot.capturedAt } : null,
    storedSnapshot: week.sessionSnapshots?.[session?.sessionOccurrenceId] ? true : false,
    overrides: week.sessionOverrides?.[session?.sessionOccurrenceId]?.length || 0,
  };
});
check(logged.sessionId && logged.status === 'in_progress', 'active workout owns an in-progress canonical occurrence');
check(logged.blocks.some((block) => block.name === 'Bench Press' && block.sets.some((set) => /^pfs_/.test(set.performed || '') && set.completed)), 'completed bench set carries a performed identity');
const loggedSquat = logged.blocks.find((block) => block.name === 'Back Squat');
const squatPerformedSegments = loggedSquat?.sets?.[0]?.segments || [];
check(squatPerformedSegments.filter((segment) => segment.completed && /^pms_/.test(segment.id || '')).length >= 2, 'structured segments sync performed segment identities');
check(logged.snapshot?.id === logged.sessionId && logged.storedSnapshot, 'snapshot remains keyed by occurrence id');

// Optional session context marker (explicit athlete choice only).
await page.locator('#view-workout [data-action="open-workout-settings"]:visible').first().click();
await page.waitForSelector('#workoutSettingsSheet.active');
await page.check('#workoutSettingsReduced');
await page.selectOption('#workoutSettingsReducedReason', 'travel');
await page.fill('#workoutSettingsContextNote', 'Short session');
await page.click('[data-action="save-session-context"]');
await page.waitForTimeout(260);
const ctxNow = await page.evaluate(async () => {
  const state = (await import('./js/state.js')).appState;
  const week = state.weeks['1'];
  const session = Object.values(week.sessions || {})[0];
  const ctx = week.sessionContexts?.[session?.sessionOccurrenceId];
  return ctx ? { reduced: ctx.reducedTraining === true, reason: ctx.reason, note: ctx.note } : null;
});
check(ctxNow?.reduced === true && ctxNow?.reason === 'travel' && ctxNow?.note === 'Short session', 'explicit reduced-training session context persists on the occurrence');
await page.click('#workoutSettingsSheet [data-action="close-workout-settings"]');
await page.waitForTimeout(120);

// Finish: override expires; recap shows next target Why and counts segments once.
await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
await page.waitForSelector('#summaryModal.active');
await page.click('#summarySaveAction');
await page.waitForSelector('#sessionRecapScreen', { state: 'visible', timeout: 10000 });
await page.waitForTimeout(250);
const finished = await page.evaluate(async () => {
  const state = (await import('./js/state.js')).appState;
  const week = state.weeks['1'];
  const session = Object.values(week.sessions || {})[0];
  const recap = (await import('./js/session-recap.js')).buildSessionRecap(state, '1', 'mon', null, 'strength');
  return {
    status: session?.status,
    overridesLeft: week.sessionOverrides?.[session?.sessionOccurrenceId]?.length || 0,
    workingSets: recap.workingSets,
    tonnage: recap.tonnage,
    lifts: recap.lifts.map((lift) => ({ name: lift.name, sets: lift.sets, segments: lift.setList?.[0]?.segments?.length || 0 })),
    whyButtons: document.querySelectorAll('#sessionRecapContent [data-action="open-recap-target-why"]').length,
    recapText: document.getElementById('sessionRecapContent')?.textContent || '',
  };
});
check(finished.status === 'finished', 'Finish marks the canonical occurrence finished');
check(finished.overridesLeft === 0, 'session override clears on Finish');
check(finished.workingSets === 2, `recap counts 2 working-set equivalents (got ${finished.workingSets})`);
check(finished.tonnage === 1060, `recap counts segment volume once (80×5 + 60×6 + 50×6 = 1060, got ${finished.tonnage})`);
check(finished.lifts.find((lift) => lift.name === 'Back Squat')?.segments >= 2, 'recap retains segment detail');
check(/1,060|1060/.test(finished.recapText), 'rendered receipt shows the hand-checked 1,060 kg volume');
check(/Reduced training/i.test(finished.recapText), 'receipt labels the explicit reduced-training context without medical claims');

// Recap Why sheet shares the same explanation owner.
if (finished.whyButtons > 0) {
  await page.locator('#sessionRecapContent [data-action="open-recap-target-why"]').first().click();
  await page.waitForSelector('#featureSheet-next-target-why');
  check(/Next target|Next time/i.test(await page.locator('#featureSheet-next-target-why').innerText()), 'recap Why opens the shared explanation sheet');
  await page.click('#featureSheet-next-target-why [data-sheet-action="why-close"]');
}

// Layout: no horizontal overflow at 390px on the receipt/explanation surfaces.
const overflow = await page.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  return { doc: document.documentElement.scrollWidth > vw + 1, vw };
});
check(!overflow.doc, 'no horizontal document overflow at 390px');
check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`);

// Responsive/theme pass on the largest new sheets (target, TM manager, Why).
for (const variant of [
  { width: 320, height: 700, theme: 'dark', scale: 2 },
  { width: 820, height: 1100, theme: 'light', scale: 1 },
  { width: 1440, height: 900, theme: 'dark', scale: 1 },
]) {
  await page.setViewportSize({ width: variant.width, height: variant.height });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#view-home.active .today-card', { timeout: 30000 });
  if (variant.theme === 'dark') await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  if (variant.scale !== 1) await page.addStyleTag({ content: `html{font-size:${variant.scale * 100}%!important;}` });
  await page.click('.bottom-nav .nav-item[data-target="program"]');
  await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('prog_adv'));
  await page.waitForSelector('#builderViewContainer .program-editor');
  await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
  await page.click('#builderViewContainer [data-action="b-lift-target"]');
  await page.waitForSelector('#builderTargetSheet.active');
  await page.waitForTimeout(420);
  const sheetFit = await page.evaluate(() => {
    const root = document.getElementById('builderTargetSheet');
    const sheet = root.querySelector('.program-editor__target-sheet');
    const close = root.querySelector('[data-action="b-close-target"]');
    const save = root.querySelector('[data-action="b-target-save"]');
    const r = sheet.getBoundingClientRect();
    return {
      docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      sheetInside: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5,
      closeHeight: close.getBoundingClientRect().height,
      saveVisible: save.getBoundingClientRect().bottom <= innerHeight + 1 && save.getBoundingClientRect().top >= 0,
    };
  });
  check(!sheetFit.docOverflow && sheetFit.sheetInside, `${variant.width}px ref ${variant.theme}: target sheet stays inside the viewport`);
  check(sheetFit.closeHeight >= 44 && sheetFit.saveVisible, `${variant.width}px ref ${variant.theme}: target actions remain 44px and reachable (close=${sheetFit.closeHeight}, saveVisible=${sheetFit.saveVisible})`);
  await page.click('[data-action="b-close-target"]');
  // Shared explanation sheet in the same responsive/theme context.
  await page.evaluate(async () => {
    const state = (await import('./js/state.js')).appState;
    const program = state.customPrograms.find((entry) => entry.id === 'prog_adv');
    const ui = await import('./js/progression/recommendation-ui.js');
    ui.openRecommendationExplanation({
      state, program, weekKey: '1', dayKey: 'mon', liftKey: 'Bench Press',
      unit: 'kg', onUseTarget: () => {}, onChanged: () => {},
    });
  });
  await page.waitForSelector('#featureSheet-next-target-why');
  const whyFit = await page.evaluate(() => {
    const root = document.getElementById('featureSheet-next-target-why');
    const r = root.getBoundingClientRect();
    const close = root.querySelector('.feat-sheet__close');
    return {
      inside: r.left >= -0.5 && r.right <= innerWidth + 0.5,
      bodyOverflow: root.querySelector('.feat-sheet__body').scrollWidth > root.querySelector('.feat-sheet__body').clientWidth + 1,
      closeHeight: close.getBoundingClientRect().height,
      docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  check(whyFit.inside && !whyFit.bodyOverflow && !whyFit.docOverflow, `${variant.width}px ref ${variant.theme}: Why sheet fits without horizontal overflow`);
  check(whyFit.closeHeight >= 44, `${variant.width}px ref ${variant.theme}: Why close control is 44px`);
  await page.click('#featureSheet-next-target-why [data-sheet-action="why-close"]');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
}

await context.close();
await browser.close();
await new Promise((resolve) => server.close(resolve));

if (failures.length) {
  console.error(`\nFAIL — advanced programming browser regressions (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nPASS — 0.41.0 advanced programming browser check');
