// =============================================================================
// ROUTINES BROWSER CHECK
// A finished strength workout becomes a reusable routine from History's action
// menu: the saved record keeps the exercise order and set count but none of the
// session's completion/PR/note detail, the program and logged weeks are
// untouched, the routine survives a reload, Undo removes it, and a run detail
// has no such action. Plans → My Plans then lists it as a routine card (never a
// program card), Start opens the cockpit from the routine's own day, rename /
// delete-with-Undo stay inside the routine library, and folders group routines
// without ever deleting or duplicating one. A routine can also carry a private
// note: the card marks it, the cockpit shows it above the exercises by
// reference, and finishing/reloading proves History does not retain it.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const STORAGE_KEY = 'hybrid_engine_v2_state';
// Screenshots are opt-in: CI must not depend on a machine-local directory.
const shotArg = process.argv.find((arg) => arg.startsWith('--screenshots='));
const shotDir = shotArg ? shotArg.slice('--screenshots='.length) : '';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// A rest-only program means boot cannot seed or reconcile any lift into the
// fixture week, so "weeks are unchanged" is a real assertion rather than a race
// with programme scaffolding.
const rest = { title: 'Rest', badge: 'Recovery', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] };
const restDays = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { ...rest }]));
const program = {
  id: 'routine_program', name: 'Routine Test', totalWeeks: 4, days: restDays,
  weeklyVolModifiers: Object.fromEntries(['1', '2', '3', '4'].map((week) => [week, { sets: 3, reps: 5 }])),
};

const state = {
  schemaVersion: 13, currentWeek: '1', activeProgramId: program.id, activeActivationId: 'act_routine',
  weekStartedAt: '2026-11-16',
  activations: [{ id: 'act_routine', programId: program.id, startWeek: 1, status: 'active', startedAt: '2026-10-26' }],
  settings: { sex: 'male',
    name: 'Browser', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true,
    fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true },
    bandWeights: { L: 10, M: 20, H: 30 }, equipmentProfiles: [],
  },
  customPrograms: [program],
  weeks: { '1': {
    activationId: 'act_routine', programId: program.id, sessionId: 'str_routine', sessionTitle: 'Push A',
    dates: { mon: '2026-11-16', tue: '2026-11-17' },
    lifts: {
      mon: {
        'Bench Press': [
          { w: '100', r: '8', c: true, tr: '8', isPR: true },
          { w: '100', r: '7', c: true, tr: '8' },
          { w: '105', r: '6', c: true, tr: '8' },
        ],
        Deadlift: [{ w: '140', r: '5', c: true, note: 'belt' }],
      },
    },
    liftOrder: { mon: ['Bench Press', 'Deadlift'] }, liftMeta: { mon: {} },
    notes: { mon: 'Session note must not travel' }, gymRpe: { mon: '' }, bodyWeight: {},
    gymStats: { mon: { time: '45:00', avgHR: '', maxHR: '', cals: '' } },
    sessionStatus: { mon: 'finished' }, sessionSummary: { mon: { plannedSets: 4, completedSets: 4, skippedSets: 0, adherencePct: 100 } },
    runs: {}, runSessions: { tue: [{ sessionId: 'run_routine', source: 'manual', localDate: '2026-11-17', dist: '5', time: '25:00' }] },
  } },
  bodyWeightLog: [], wellnessLog: [], healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  hybridScore: { history: [], xp: 0, lastRecordedDate: null }, loadMetrics: { atl: 0, ctl: 0 },
};

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => { if (condition) console.log(`  ok · ${label}`); else { failures.push(label); console.error(`FAIL: ${label}`); } };
const readState = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
const waitForRoutines = (page, count) => page.waitForFunction(
  ([key, expected]) => (JSON.parse(localStorage.getItem(key) || '{}').routines || []).length === expected,
  [STORAGE_KEY, count],
);
const numericWeekKeys = (weeks) => Object.keys(weeks || {}).filter((key) => /^\d+$/.test(key)).sort();

async function capture(page, filename) {
  if (!shotDir) return;
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, filename) });
  console.log(`  shot · ${path.join(shotDir, filename)}`);
}

async function openPlansMyPlans(page) {
  await page.click('.nav-item[data-target="program"]');
  await page.waitForFunction(() => document.getElementById('view-program')?.classList.contains('active'));
  // Plans Studio separates reusable routines from programmes into their own tab.
  await page.click('#plansTabs [data-action="plans-tab"][data-tab="routines"]');
  await page.waitForSelector('#progLibraryContent .studio-routines-intro');
  await page.waitForSelector('#progLibraryContent .routine-card');
}

async function openRoutineMenu(page, action) {
  await page.click('#progLibraryContent .routine-card [data-action="open-routine-menu"]');
  await page.waitForSelector(`.action-menu [data-action="${action}"]`);
  await page.click(`.action-menu [data-action="${action}"]`);
}

async function openRoutineMenuById(page, routineId, action) {
  await page.click(`#progLibraryContent .routine-card[data-routine-id="${routineId}"] [data-action="open-routine-menu"]`);
  await page.waitForSelector(`.action-menu [data-action="${action}"]`);
  await page.click(`.action-menu [data-action="${action}"]`);
}

/** Set a routine note through the real multiline dialog. */
async function setRoutineNote(page, routineId, text) {
  await openRoutineMenuById(page, routineId, 'edit-routine-note');
  await page.waitForSelector('.cmodal-overlay textarea[data-cm="input"]');
  await page.fill('.cmodal-overlay textarea[data-cm="input"]', text);
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await page.waitForFunction(
    ([key, id, expected]) => (JSON.parse(localStorage.getItem(key) || '{}').routines || [])
      .find((routine) => routine.id === id)?.note === expected,
    [STORAGE_KEY, routineId, text],
  );
}

async function createFolder(page, name) {
  await page.click('#progLibraryContent [data-action="create-routine-folder"]');
  await page.waitForSelector('.cmodal-overlay [data-cm="input"]');
  await page.fill('.cmodal-overlay [data-cm="input"]', name);
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await page.waitForFunction(
    ([key, folderName]) => (JSON.parse(localStorage.getItem(key) || '{}').libraryFolders || [])
      .some((folder) => folder.name === folderName),
    [STORAGE_KEY, name],
  );
  await page.waitForFunction(
    (folderName) => [...document.querySelectorAll('#progLibraryContent .routine-folder__name')]
      .some((el) => el.textContent === folderName),
    name,
  );
}

async function openFolderMenu(page, folderId, action) {
  await page.click(`#progLibraryContent [data-action="open-routine-folder-menu"][data-folder-id="${folderId}"]`);
  await page.waitForSelector(`.action-menu [data-action="${action}"]`);
  await page.click(`.action-menu [data-action="${action}"]`);
}

async function openHistory(page) {
  await page.click('#view-home [data-action="open-activities"]');
  await page.waitForSelector('#activitiesContent .activity-history-row--strength');
}

async function saveAsRoutine(page, name, expectedCount = 1) {
  await page.click('#activitiesHeaderActions [data-action="toggle-activity-menu"]');
  await page.waitForSelector('#activityActionMenu [data-action="save-as-routine"]');
  await page.click('#activityActionMenu [data-action="save-as-routine"]');
  await page.waitForSelector('.cmodal-overlay [data-cm="input"]');
  const copy = await page.locator('.cmodal-overlay .cmodal__msg').innerText();
  ok(!/one tap/i.test(copy), 'the prompt does not promise a start action that does not exist yet');
  ok(/routine library/i.test(copy), 'the prompt names the routine library');
  await page.fill('.cmodal-overlay [data-cm="input"]', name);
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await waitForRoutines(page, expectedCount);
}

try {
  // This check is about routine persistence, not offline caching. Blocking the
  // worker avoids the known headless Chromium full-reload module-fetch race
  // while the active worker serves the graph; dedicated SW checks cover it.
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney', serviceWorkers: 'block',
  });
  await context.addInitScript(([key, value]) => {
    // Seed ONLY on first load — the init script re-runs on reload, and clobbering
    // localStorage there would hide whether the routine actually persisted.
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, Date.parse('2026-11-20T09:00:00+11:00'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('#homeWeekDays .home-week-day').length === 7);

  await openHistory(page);
  await page.click('#activitiesContent .activity-history-row--strength');
  await page.waitForSelector('#activitiesScreen .activity-detail-shell');
  const before = await readState(page);

  await saveAsRoutine(page, 'Push day');
  let saved = await readState(page);
  const routine = (saved.routines || [])[0] || {};
  ok(saved.routines.length === 1, 'the routine is stored in its own root array');
  ok(routine.kind === 'routine', 'the record is discriminated from a program');
  ok(routine.name === 'Push day', 'the typed name is kept');
  ok(JSON.stringify(routine.days.mon.lifts) === JSON.stringify(['Bench Press', 'Deadlift']), 'exercise order matches the session');
  ok(routine.prescriptions.mon['Bench Press'].sets === 3, 'only the completed working sets are counted');
  ok(routine.prescriptions.mon['Bench Press'].weight === 105, 'the heaviest working load is kept');
  const routineText = JSON.stringify(routine);
  ok(!/"(c|isPR|note|notes|rir|rpe|failure)":/.test(routineText), 'completion, PR, effort and note fields never travel');
  ok(!/Session note must not travel/.test(routineText), 'session notes never travel');
  ok(JSON.stringify(saved.weeks) === JSON.stringify(before.weeks), 'logged weeks are byte-identical after saving');
  ok(saved.activeProgramId === before.activeProgramId, 'the active program is unchanged');
  ok(saved.currentWeek === before.currentWeek, 'the current program week is unchanged');
  ok(JSON.stringify(saved.customPrograms) === JSON.stringify(before.customPrograms), 'no program was created or edited');

  // Undo is the reversible half: the routine leaves state and storage.
  await page.waitForSelector('#activityUndoBar.show');
  await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
  await waitForRoutines(page, 0);
  ok((await readState(page)).routines.length === 0, 'Undo removes the routine');

  // Save again and prove a reload keeps it (a real device write, not just memory).
  await saveAsRoutine(page, 'Push day');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('#homeWeekDays .home-week-day').length === 7);
  const reloaded = await readState(page);
  const reloadedRoutine = (reloaded.routines || [])[0] || null;
  ok((reloaded.routines || []).length === 1, 'the routine survives a reload');
  ok(JSON.stringify(reloadedRoutine?.days?.mon?.lifts) === JSON.stringify(['Bench Press', 'Deadlift']), 'the reloaded routine keeps its order');

  // A second routine proves delete/Undo and folder moves restore the RIGHT record.
  await openHistory(page);
  await page.click('#activitiesContent .activity-history-row--strength');
  await page.waitForSelector('#activitiesScreen .activity-detail-shell');
  await saveAsRoutine(page, 'Second routine', 2);
  const twoSaved = await readState(page);
  ok(twoSaved.routines.length === 2, 'two routines can live in the library');
  await page.click('#activitiesBack');
  await page.waitForSelector('#activitiesContent .activity-history-row');

  // A run is not a strength session, so its detail must not offer the action.
  await page.click('#activitiesContent .activity-history-row--run');
  await page.waitForSelector('#activitiesScreen .activity-detail-shell');
  await page.click('#activitiesHeaderActions [data-action="toggle-activity-menu"]');
  const runSaveCount = await page.locator('#activityActionMenu [data-action="save-as-routine"]').count();
  ok(runSaveCount === 0, 'a run detail has no Save-as-routine action');

  // ── Plans → My Plans: the routine is a startable library item ────────────
  // History's first Back returns from the detail to the list; the second closes
  // the full-screen destination so the Plans nav is reachable again.
  await page.click('#activitiesBack');
  await page.waitForSelector('#activitiesContent .activity-history-row');
  await page.click('#activitiesBack');
  await page.waitForFunction(() => document.getElementById('activitiesScreen')?.style.display === 'none');
  const baseline = await readState(page);

  await openPlansMyPlans(page);
  const card = page.locator('#progLibraryContent .routine-card').first();
  ok(await page.locator('#progLibraryContent .routine-card').count() === 2, 'Your plans lists both routines');
  ok(await page.locator('#progLibraryContent .plan-row[data-routine-id]').count() === 0, 'a routine never renders as a plan row');
  ok((await card.getAttribute('data-routine-id') || '').startsWith('rtn_'), 'the card carries the routine id');
  ok((await card.locator('.routine-card__name').innerText()) === 'Push day', 'the card shows the routine name');
  const cardSummary = await card.locator('.routine-card__meta').innerText();
  ok(cardSummary === '2 exercises · 4 working sets', `the card summarises the routine (${cardSummary})`);
  // Each Studio tab carries its own count; My plans holds the active programme
  // once (as the focal hero) and never repeats it in the list underneath.
  const routinesCount = await page.locator('#progLibraryContent .filtered-grid-count').first().innerText();
  ok(routinesCount === '2', `the routines header counts routines (${routinesCount})`);
  const sectionTitle = await page.locator('#progLibraryContent .filtered-grid-title').first().innerText();
  ok(sectionTitle === 'Routines', `the routines section is labelled (${sectionTitle})`);
  await page.click('#plansTabs [data-action="plans-tab"][data-tab="my"]');
  await page.waitForTimeout(200);
  const myPlans = await page.evaluate((programId) => ({
    hero: document.querySelector('#activeProgBanner .studio-active__name')?.textContent?.trim() || '',
    duplicateRow: !!document.querySelector(`#progLibraryContent .plan-row[data-program-id="${programId}"]`),
    tabMy: document.getElementById('plansTabCountMy')?.textContent || '',
    tabRoutines: document.getElementById('plansTabCountRoutines')?.textContent || '',
  }), program.id);
  ok(myPlans.hero === 'Routine Test', `My plans shows the active programme hero (${myPlans.hero})`);
  ok(!myPlans.duplicateRow, 'the active programme is not duplicated as a row in Your plans');
  ok(myPlans.tabMy === '1', `My plans tab counts the plan once (${myPlans.tabMy})`);
  ok(myPlans.tabRoutines === '2', `Routines tab counts the routines (${myPlans.tabRoutines})`);
  await page.click('#plansTabs [data-action="plans-tab"][data-tab="routines"]');
  await page.waitForSelector('#progLibraryContent .routine-card');

  // ── Categories + filter ──────────────────────────────────────────────────
  const pushId = await card.getAttribute('data-routine-id');
  await openRoutineMenuById(page, pushId, 'open-routine-category');
  await page.waitForSelector('#routineCategorySheet.active');
  const categoryChoices = await page.locator('#routineCategoryList [data-action="choose-routine-category"]').count();
  ok(categoryChoices === 10, `the category sheet offers 9 categories plus none (${categoryChoices})`);
  await page.click('#routineCategoryList [data-category="home"]');
  await page.waitForFunction(([key, id]) => {
    const state = JSON.parse(localStorage.getItem(key) || '{}');
    return (state.routines || []).find((routine) => routine.id === id)?.category === 'home';
  }, [STORAGE_KEY, pushId]);
  ok((await page.locator(`#progLibraryContent .routine-card[data-routine-id="${pushId}"] .routine-card__category`).textContent()) === 'At home',
    'the card marks its category');

  const secondCard = page.locator('#progLibraryContent .routine-card').nth(1);
  const secondId = await secondCard.getAttribute('data-routine-id');
  await openRoutineMenuById(page, secondId, 'open-routine-category');
  await page.waitForSelector('#routineCategorySheet.active');
  await page.click('#routineCategoryList [data-category="travel"]');
  await page.waitForFunction(([key, id]) => {
    const state = JSON.parse(localStorage.getItem(key) || '{}');
    return (state.routines || []).find((routine) => routine.id === id)?.category === 'travel';
  }, [STORAGE_KEY, secondId]);

  const filterHeight = await page.locator('#progLibraryContent [data-routine-category]').evaluate((el) => Math.round(el.getBoundingClientRect().height));
  ok(filterHeight >= 44, `the routine filter is ${filterHeight}px`);
  await page.selectOption('#progLibraryContent [data-routine-category]', 'home');
  await page.waitForFunction(() => document.querySelectorAll('#progLibraryContent .routine-card').length === 1);
  const filteredCards = await page.locator('#progLibraryContent .routine-card').count();
  ok(filteredCards === 1, `the category filter narrows the library (${filteredCards})`);
  const filteredName = await page.locator('#progLibraryContent .routine-card__name').innerText();
  ok(filteredName === 'Push day', `the filtered card is the Push routine (${filteredName})`);
  await page.selectOption('#progLibraryContent [data-routine-category]', 'all');
  await page.waitForFunction(() => document.querySelectorAll('#progLibraryContent .routine-card').length === 2);
  ok(await page.locator('#progLibraryContent .routine-card').count() === 2, 'All routines restores both');

  const afterCategory = await readState(page);
  ok(JSON.stringify(afterCategory.weeks) === JSON.stringify(baseline.weeks), 'categories never rewrite logged weeks');
  ok(afterCategory.activeProgramId === baseline.activeProgramId, 'categories never move the active program');
  ok(afterCategory.currentWeek === baseline.currentWeek, 'categories never move the program week');

  const startButton = card.locator('[data-action="start-routine"]');
  const menuButton = card.locator('[data-action="open-routine-menu"]');
  const startBox = await startButton.boundingBox();
  const menuBox = await menuButton.boundingBox();
  const cardBox = await card.boundingBox();
  ok(!!startBox && startBox.width >= 44 && startBox.height >= 44,
    `Start is a 44px target (${startBox ? `${Math.round(startBox.width)}×${Math.round(startBox.height)}` : 'missing'})`);
  ok(!!menuBox && menuBox.width >= 44 && menuBox.height >= 44,
    `the routine menu is a 44px target (${menuBox ? `${Math.round(menuBox.width)}×${Math.round(menuBox.height)}` : 'missing'})`);
  ok(!!cardBox && cardBox.y >= 0 && cardBox.y + cardBox.height <= 844,
    `the routine card is inside the 390×844 viewport (y ${cardBox ? Math.round(cardBox.y) : '?'}, h ${cardBox ? Math.round(cardBox.height) : '?'})`);
  await capture(page, 'routine-card.png');

  // ── Routine note: a private prep note, read by reference ────────────────
  // The card only says a note EXISTS; the text belongs to the cockpit banner.
  const pushRoutineId = await card.getAttribute('data-routine-id');
  const noteText = 'Pause every rep; brace hard.';
  await setRoutineNote(page, pushRoutineId, noteText);
  const noted = await readState(page);
  ok(noted.routines.find((routine) => routine.id === pushRoutineId)?.note === noteText,
    'the routine note is persisted on the routine');
  ok(await card.locator('.routine-card__note-flag').count() === 1,
    'the card marks that a routine note exists');
  ok((await card.locator('.routine-card__note-flag').textContent()).trim() === 'Note',
    'the card uses the small Note indicator, not the text');
  ok((await card.locator('.routine-card__meta').innerText()) === '2 exercises · 4 working sets',
    'the note does not change the compact card summary');
  ok(!/Pause every rep/.test(await card.innerText()),
    'the note text never prints on the routine card');
  const notedCardBox = await card.boundingBox();
  ok(!!notedCardBox && notedCardBox.y >= 0 && notedCardBox.y + notedCardBox.height <= 844,
    `the card with its Note indicator stays inside 390×844 (y ${notedCardBox ? Math.round(notedCardBox.y) : '?'}, h ${notedCardBox ? Math.round(notedCardBox.height) : '?'})`);

  // Start copies the routine into a one-off session; it never activates a plan.
  await startButton.click();
  await page.waitForFunction(() => !document.getElementById('trainCockpit')?.hidden);
  await page.waitForSelector('#trainCockpit .cockpit-ex-name');
  // The top-level view fades in for 200ms; capture the settled cockpit, not a
  // half-transparent frame of the transition.
  await page.waitForTimeout(350);
  const cockpitNames = await page.$$eval('#trainCockpit .cockpit-ex-name', (els) => els.map((el) => el.textContent.trim()));
  const cockpitWeights = await page.$$eval('#trainCockpit .input-weight-node', (els) => els.map((el) => el.value));
  const cockpitReps = await page.$$eval('#trainCockpit .input-reps-node', (els) => els.map((el) => el.value));
  ok(JSON.stringify(cockpitNames) === JSON.stringify(['Bench Press', 'Deadlift']), `Start opens the routine's exercises (${cockpitNames.join(', ')})`);
  // The routine prescribes one load per lift (its heaviest working set), so all
  // three Bench rows seed 105 and the Deadlift row 140.
  ok(JSON.stringify(cockpitWeights) === JSON.stringify(['105', '105', '105', '140']), `Start seeds the routine's loads (${cockpitWeights.join(', ')})`);
  ok(JSON.stringify(cockpitReps) === JSON.stringify(['8', '8', '8', '5']), `Start seeds the routine's rep targets (${cockpitReps.join(', ')})`);

  // Start must be a REAL start. A started session has no big Start CTA, shows
  // the running clock bar and active-session chrome, and is bound to the one-off.
  const chrome = await page.evaluate(() => {
    const startBtn = document.getElementById('startWorkoutBtn');
    const durationBar = document.getElementById('workoutDurationBar');
    const view = document.getElementById('view-workout');
    return {
      startButtonVisible: !!startBtn && getComputedStyle(startBtn).display !== 'none',
      clockRunning: !!durationBar && durationBar.classList.contains('active'),
      sessionActive: !!view && view.classList.contains('cockpit-session-active'),
      activeHeadShown: !document.getElementById('cockpitActiveHead')?.hidden,
      activeSets: document.getElementById('cockpitActiveSets')?.textContent || '',
      statusText: document.getElementById('cockpitSessionStatus')?.textContent || '',
    };
  });
  ok(!chrome.startButtonVisible, 'Start removes the big START WORKOUT button');
  ok(chrome.clockRunning, 'Start leaves the session clock running (duration bar active)');
  ok(chrome.sessionActive && chrome.activeHeadShown, 'the cockpit switches to its active-session chrome');
  ok(chrome.activeSets === '0/4', `the active header counts the routine's sets (${chrome.activeSets})`);
  ok(/one-off/i.test(chrome.statusText), `the cockpit names the one-off session (${chrome.statusText.trim()})`);

  // The routine note appears above the exercises on a routine-started session.
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-routine-note');
  const bannerText = await page.locator('#cockpitExercisesContainer .cockpit-routine-note').innerText();
  ok(/Routine note/i.test(bannerText) && /Pause every rep; brace hard\./.test(bannerText),
    `the cockpit shows the routine note on start (${JSON.stringify(bannerText)})`);
  // Let the "Routine saved · Undo" bar finish so the audit shot is the cockpit,
  // not a transient toast over it.
  await page.waitForFunction(() => !document.getElementById('activityUndoBar')?.classList.contains('show'), null, { timeout: 12000 });
  await page.evaluate(() => document.querySelector('#cockpitExercisesContainer .cockpit-routine-note')
    ?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await capture(page, 'routine-note.png');

  await capture(page, 'routine-start.png');

  const started = await readState(page);
  ok(started.activeProgramId === baseline.activeProgramId, 'starting a routine leaves the active program unchanged');
  ok(started.currentWeek === baseline.currentWeek, 'starting a routine leaves the program week unchanged');
  ok(JSON.stringify(started.weeks['1']) === JSON.stringify(baseline.weeks['1']), 'starting a routine leaves the logged program week untouched');
  ok(JSON.stringify(numericWeekKeys(started.weeks)) === JSON.stringify(numericWeekKeys(baseline.weeks)),
    'starting a routine creates no program week slot');
  const oneOffKey = Object.keys(started.weeks).find((key) => key.startsWith('session:'));
  ok(!!oneOffKey && started.weeks[oneOffKey].sessionTitle === 'Push day', 'the routine opened as a one-off copy session');
  const oneOff = started.weeks[oneOffKey] || {};
  const oneOffDay = oneOff.sessionDay;
  const timer = await page.evaluate(() => ({
    start: localStorage.getItem('hybrid_workoutStartTime'),
    session: localStorage.getItem('hybrid_workoutSessionKey'),
  }));
  ok(oneOff.sessionStatus?.[oneOffDay] === 'in_progress', 'the one-off session is persisted as in progress');
  ok(timer.session === `session:${oneOff.sessionId}:${oneOffDay}` && Number(timer.start) > 0,
    'the running clock is bound to the one-off session');

  // A started session accepts work immediately: tick the first seeded set.
  await page.check('#cockpitExercisesContainer .cockpit-exercise:first-of-type .cockpit-set-row:first-of-type .gym-check');
  await page.waitForFunction(
    ([key, weekKey]) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      const week = state.weeks?.[weekKey];
      return week?.lifts?.[week.sessionDay]?.['Bench Press']?.[0]?.c === true;
    },
    [STORAGE_KEY, oneOffKey],
  );
  const ticked = await readState(page);
  ok(ticked.weeks[oneOffKey].lifts[oneOffDay]['Bench Press'][0].c === true, 'a set can be ticked straight after Start');
  ok((await page.locator('#cockpitActiveSets').innerText()) === '1/4', 'the active header counts the ticked set');
  await capture(page, 'routine-start-active.png');

  // Editing the routine mid-session must change the LIVE banner, because the
  // cockpit reads the current routine by `sourceRoutineId` rather than a copy.
  await openPlansMyPlans(page);
  await setRoutineNote(page, pushRoutineId, 'Updated cue: brace hard and pause.');
  ok(await card.locator('.routine-card__note-flag').count() === 1,
    'the edited routine still marks its note');
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding .tl-today__primary');
  const resumeLabel = (await page.locator('#trainLanding .tl-today__primary').innerText()).trim();
  ok(/Resume workout/i.test(resumeLabel), `Train leads back to the live session (${resumeLabel})`);
  await page.click('#trainLanding .tl-today__primary');
  await page.waitForFunction(() => !document.getElementById('trainCockpit')?.hidden);
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-routine-note');
  const updatedBanner = await page.locator('#cockpitExercisesContainer .cockpit-routine-note').innerText();
  ok(/Updated cue: brace hard and pause\./.test(updatedBanner),
    `editing the routine updates the live banner (${JSON.stringify(updatedBanner)})`);
  ok(!/Pause every rep; brace hard\./.test(updatedBanner),
    'the old routine note is not left behind in the banner');
  ok((await readState(page)).weeks[oneOffKey].notes[oneOffDay] === '',
    'editing the routine note never writes into the one-off session note');

  // Rename: persisted, and the card re-renders with it.
  await openPlansMyPlans(page);
  await openRoutineMenu(page, 'rename-routine');
  await page.waitForSelector('.cmodal-overlay [data-cm="input"]');
  await page.fill('.cmodal-overlay [data-cm="input"]', 'Push day A');
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await page.waitForFunction(
    ([key]) => (JSON.parse(localStorage.getItem(key) || '{}').routines || [])[0]?.name === 'Push day A',
    [STORAGE_KEY],
  );
  await page.waitForFunction(() => document.querySelector('#progLibraryContent .routine-card__name')?.textContent === 'Push day A');
  const renamed = await readState(page);
  ok(renamed.routines[0].name === 'Push day A', 'the renamed routine is persisted');
  ok(renamed.routines[0].days.mon.title === 'Push day A', 'the routine day title follows the rename');
  ok(JSON.stringify(renamed.routines[0].prescriptions) === JSON.stringify(baseline.routines[0].prescriptions),
    'renaming never rewrites the saved training');
  ok(renamed.activeProgramId === baseline.activeProgramId && renamed.currentWeek === baseline.currentWeek,
    'renaming never moves the active program or week');

  // Delete with Undo: the right record leaves, the other one stays, then it returns.
  await openRoutineMenu(page, 'delete-routine');
  await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await waitForRoutines(page, 1);
  ok(await page.locator('#progLibraryContent .routine-card').count() === 1, 'Delete removes the routine card');
  ok((await page.locator('#progLibraryContent .routine-card__name').innerText()) === 'Second routine',
    'the other routine is untouched by the delete');
  // The routines header counts routines; the plan section counts plans.
  const routinesAfterDelete = await page.locator('#progLibraryContent .filtered-grid-count').first().innerText();
  ok(routinesAfterDelete === '1', `the routines count drops the deleted routine (${routinesAfterDelete})`);
  await page.waitForSelector('#activityUndoBar.show');
  ok(/Routine deleted/.test(await page.locator('#activityUndoMessage').innerText()), 'Delete offers Undo');
  await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
  await waitForRoutines(page, 2);
  await page.waitForFunction(() => document.querySelectorAll('#progLibraryContent .routine-card').length === 2);
  const restored = await readState(page);
  ok(restored.routines[0]?.name === 'Push day A' && restored.routines[1]?.name === 'Second routine',
    'Undo restores the deleted routine in its place, not the other one');
  ok(restored.activeProgramId === baseline.activeProgramId
    && restored.currentWeek === baseline.currentWeek
    && JSON.stringify(restored.weeks['1']) === JSON.stringify(baseline.weeks['1']),
  'the routine library actions never touched the program or its weeks');

  // ── Folders: create, move, reorder, delete with Undo ────────────────────
  const folderBaseline = await readState(page);
  ok(await page.locator('#progLibraryContent .routine-folder__name').count() === 0,
    'the flat Routines list has no folder headers yet');
  const newFolderBox = await page.locator('#progLibraryContent [data-action="create-routine-folder"]').boundingBox();
  ok(!!newFolderBox && newFolderBox.height >= 44,
    `New folder is a 44px target (${newFolderBox ? Math.round(newFolderBox.height) : 'missing'}px high)`);

  await createFolder(page, 'Travel');
  await createFolder(page, 'Home');
  const folderState = await readState(page);
  const travel = folderState.libraryFolders.find((folder) => folder.name === 'Travel');
  const home = folderState.libraryFolders.find((folder) => folder.name === 'Home');
  ok(!!travel && !!home && travel.sortOrder === 0 && home.sortOrder === 1, 'folders are created in display order');
  ok(folderState.libraryFolders.every((folder) => !('routines' in folder) && !('members' in folder) && !('routineIds' in folder)),
    'folders store no member list — membership is one-way on the routine');
  ok(await page.locator('.routine-folder--unfiled .routine-card').count() === 2,
    'both unfiled routines move to the Unfiled bucket');
  ok(await page.locator('.routine-folder--empty').count() === 2,
    'empty folders stay visible so they can be filled');
  const folderMenuBox = await page.locator(`#progLibraryContent [data-action="open-routine-folder-menu"][data-folder-id="${travel.id}"]`).boundingBox();
  ok(!!folderMenuBox && folderMenuBox.width >= 44 && folderMenuBox.height >= 44,
    `the folder menu is a 44px target (${folderMenuBox ? `${Math.round(folderMenuBox.width)}×${Math.round(folderMenuBox.height)}` : 'missing'})`);

  // Move the first routine (Push day A) into Travel through its own menu.
  await openRoutineMenu(page, 'move-routine-to-folder');
  await page.waitForSelector('#routineFolderSheet.active');
  const choiceNames = await page.locator('#routineFolderList .routine-folder-choice strong').allTextContents();
  ok(JSON.stringify(choiceNames) === JSON.stringify(['Unfiled', 'Travel', 'Home']),
    `the move sheet lists folders in order (${choiceNames.join(', ')})`);
  const choiceBox = await page.locator('#routineFolderList .routine-folder-choice').first().boundingBox();
  ok(!!choiceBox && choiceBox.height >= 44, `each folder choice is a 44px target (${choiceBox ? Math.round(choiceBox.height) : 'missing'}px high)`);
  await page.locator('#routineFolderList .routine-folder-choice', { hasText: 'Travel' }).click();
  await page.waitForFunction(
    ([key, folderId]) => (JSON.parse(localStorage.getItem(key) || '{}').routines || [])[0]?.folderId === folderId,
    [STORAGE_KEY, travel.id],
  );
  await page.waitForFunction(
    (folderId) => document.querySelectorAll(`#progLibraryContent .routine-folder[data-folder-id="${folderId}"] .routine-card`).length === 1,
    travel.id,
  );
  await page.waitForFunction(() => !document.getElementById('routineFolderSheet')?.classList.contains('active'));
  ok(await page.locator('#routineFolderSheet.active, #routineFolderBackdrop.active').count() === 0,
    'choosing a folder closes the move sheet');
  await page.waitForTimeout(350); // let the 0.3s sheet slide-down finish before the screenshot
  ok((await page.locator(`.routine-folder[data-folder-id="${travel.id}"] .routine-card__name`).innerText()) === 'Push day A',
    'the routine renders inside its folder');
  ok((await page.locator('.routine-folder--unfiled .routine-card__name').innerText()) === 'Second routine',
    'the second routine stays under Unfiled');

  const travelBox = await page.locator(`.routine-folder[data-folder-id="${travel.id}"]`).boundingBox();
  ok(!!travelBox && travelBox.y >= 0 && travelBox.y + travelBox.height <= 844,
    `the folder with its routine is inside the 390×844 viewport (y ${travelBox ? Math.round(travelBox.y) : '?'}, h ${travelBox ? Math.round(travelBox.height) : '?'})`);
  // Let the "Moved to …" toast finish its fade so the audit shot shows the
  // folder list, not a translucent toast over it.
  await page.waitForFunction(() => !document.getElementById('sysToast')?.classList.contains('show'), null, { timeout: 5000 });
  await page.waitForTimeout(400);
  await capture(page, 'routine-folders.png');

  // Reorder: move Home above Travel, then prove the order survives a reload.
  await openFolderMenu(page, home.id, 'move-routine-folder-up');
  await page.waitForFunction(
    ([key, homeId]) => {
      const folders = JSON.parse(localStorage.getItem(key) || '{}').libraryFolders || [];
      return folders.find((folder) => folder.id === homeId)?.sortOrder === 0;
    },
    [STORAGE_KEY, home.id],
  );
  const folderOrder = () => page.$$eval(
    '#progLibraryContent .routine-folder:not(.routine-folder--unfiled) .routine-folder__name',
    (els) => els.map((el) => el.textContent),
  );
  ok(JSON.stringify(await folderOrder()) === JSON.stringify(['Home', 'Travel']), 'Move up reorders the folder sections');

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('#homeWeekDays .home-week-day').length === 7);
  await openPlansMyPlans(page);
  const reloadedFolders = await readState(page);
  const reloadedOrder = reloadedFolders.libraryFolders.slice()
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))
    .map((folder) => folder.name);
  ok(JSON.stringify(reloadedOrder) === JSON.stringify(['Home', 'Travel']), 'folder order survives a reload');
  ok(JSON.stringify(await folderOrder()) === JSON.stringify(['Home', 'Travel']), 'the reloaded My Plans renders the saved order');
  ok(reloadedFolders.routines[0].folderId === travel.id, 'folder membership survives a reload');
  ok(await page.locator(`.routine-folder[data-folder-id="${travel.id}"] .routine-card`).count() === 1,
    'the reloaded list keeps the routine in its folder');

  // Deleting the folder must keep the routine and file it under Unfiled.
  await openFolderMenu(page, travel.id, 'delete-routine-folder');
  await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await page.waitForFunction(
    ([key, expected]) => (JSON.parse(localStorage.getItem(key) || '{}').libraryFolders || []).length === expected,
    [STORAGE_KEY, 1],
  );
  const afterFolderDelete = await readState(page);
  ok(afterFolderDelete.routines.length === 2
    && afterFolderDelete.routines.every((routine) => routine.folderId === null),
  'deleting a folder moves its routines to Unfiled and deletes none');
  ok(JSON.stringify(afterFolderDelete.routines[0].prescriptions) === JSON.stringify(folderBaseline.routines[0].prescriptions),
    'deleting a folder never rewrites the routine');
  ok(await page.locator('.routine-folder--unfiled .routine-card').count() === 2, 'both routines render under Unfiled');

  await page.waitForSelector('#activityUndoBar.show');
  ok(/Folder deleted/.test(await page.locator('#activityUndoMessage').innerText()), 'folder deletion offers Undo');
  await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
  await page.waitForFunction(
    ([key, expected]) => (JSON.parse(localStorage.getItem(key) || '{}').libraryFolders || []).length === expected,
    [STORAGE_KEY, 2],
  );
  const afterFolderUndo = await readState(page);
  const travelAfterUndo = afterFolderUndo.libraryFolders.find((folder) => folder.name === 'Travel');
  ok(!!travelAfterUndo && afterFolderUndo.routines[0].folderId === travelAfterUndo.id,
    'Undo restores the folder and its membership');
  await page.waitForFunction(
    (folderId) => document.querySelectorAll(`#progLibraryContent .routine-folder[data-folder-id="${folderId}"] .routine-card`).length === 1,
    travelAfterUndo.id,
  );
  ok(JSON.stringify(await folderOrder()) === JSON.stringify(['Home', 'Travel']),
    'Undo restores the folder at its display position, not the end');
  ok((await page.locator(`.routine-folder[data-folder-id="${travelAfterUndo.id}"] .routine-card__name`).innerText()) === 'Push day A',
    'Undo puts the right routine back in the restored folder');
  ok((await page.locator('.routine-folder--unfiled .routine-card__name').innerText()) === 'Second routine',
    'the other routine stays Unfiled through the folder Undo');
  ok(JSON.stringify(afterFolderUndo.weeks) === JSON.stringify(folderBaseline.weeks)
    && afterFolderUndo.activeProgramId === folderBaseline.activeProgramId
    && afterFolderUndo.currentWeek === folderBaseline.currentWeek,
  'folder actions never touch weeks, the active program or the program week');

  // An unknown folderId is filed under Unfiled at read time (never rewritten),
  // and the move sheet marks/counts it the same way the library does.
  const orphanTarget = afterFolderUndo.routines.find((routine) => routine.name === 'Second routine');
  await page.evaluate(([key, routineId, folderId]) => {
    const state = JSON.parse(localStorage.getItem(key) || '{}');
    const routine = (state.routines || []).find((entry) => entry.id === routineId);
    if (routine) routine.folderId = folderId;
    localStorage.setItem(key, JSON.stringify(state));
  }, [STORAGE_KEY, orphanTarget.id, 'fld_missing']);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('#homeWeekDays .home-week-day').length === 7);
  await openPlansMyPlans(page);
  ok((await page.locator('.routine-folder--unfiled .routine-card__name').innerText()) === 'Second routine',
    'an unknown folderId renders under Unfiled');
  await page.click('.routine-folder--unfiled .routine-card [data-action="open-routine-menu"]');
  await page.waitForSelector('.action-menu [data-action="move-routine-to-folder"]');
  await page.click('.action-menu [data-action="move-routine-to-folder"]');
  await page.waitForSelector('#routineFolderSheet.active');
  const unfiledChoice = page.locator('#routineFolderList .routine-folder-choice[data-folder-id=""]');
  ok((await unfiledChoice.getAttribute('aria-pressed')) === 'true',
    'the move sheet marks an orphaned routine as Unfiled');
  ok((await unfiledChoice.locator('.program-workout-choice__main span').innerText()) === '1 routine',
    'the Unfiled count matches where the library files it');
  await page.click('#routineFolderSheet [data-action="close-routine-folder-sheet"]');
  await page.waitForFunction(() => !document.getElementById('routineFolderSheet')?.classList.contains('active'));

  // Start while a session is already open must not replace or orphan it.
  const sessionKeysOf = (state) => Object.keys(state.weeks || {})
    .filter((key) => key.startsWith('session:')).sort();
  const beforeGuard = await readState(page);
  await page.click(`.routine-folder[data-folder-id="${travelAfterUndo.id}"] [data-action="start-routine"]`);
  await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
  ok(/already open/i.test(await page.locator('.cmodal-overlay .cmodal__title').innerText()),
    'Start while a session is open explains why it cannot start');
  await page.click('.cmodal-overlay [data-cm="cancel"]');
  await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'));
  const afterRefuse = await readState(page);
  ok(JSON.stringify(sessionKeysOf(afterRefuse)) === JSON.stringify(sessionKeysOf(beforeGuard)),
    'a refused Start creates no new session');
  ok(afterRefuse.activeStrengthSessionKey === beforeGuard.activeStrengthSessionKey,
    'a refused Start leaves the running session active');

  await page.click(`.routine-folder[data-folder-id="${travelAfterUndo.id}"] [data-action="start-routine"]`);
  await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await page.waitForFunction(() => !document.getElementById('trainCockpit')?.hidden);
  const afterResume = await readState(page);
  ok(JSON.stringify(sessionKeysOf(afterResume)) === JSON.stringify(sessionKeysOf(beforeGuard)),
    'Resume opens the existing session instead of replacing it');
  ok(afterResume.activeStrengthSessionKey === beforeGuard.activeStrengthSessionKey,
    'Resume keeps the same one-off session key');
  const resumedWeek = afterResume.weeks?.[afterResume.activeStrengthSessionKey];
  ok((await page.locator('#cockpitWorkoutTitle').innerText()) === (resumedWeek?.sessionTitle || ''),
    'Resume opens the workout that was already in progress');
  ok(JSON.stringify(afterResume.weeks) === JSON.stringify(folderBaseline.weeks)
    && afterResume.activeProgramId === folderBaseline.activeProgramId
    && afterResume.currentWeek === folderBaseline.currentWeek,
  'no routine, folder or guard action touched the program week');

  // ── The note is preparation, NOT history ─────────────────────────────────
  // Finish the routine-started session, reload, and prove History shows only
  // the session record: no routine-note label and no note text.
  await page.click('.cockpit-active-head__finish');
  await page.waitForSelector('#summaryModal.active');
  await page.click('#summarySaveAction');
  await page.locator('#sessionRecapScreen').waitFor({ state: 'visible' });
  const finishRecapText = await page.locator('#sessionRecapContent').innerText();
  ok(!/Routine note/i.test(finishRecapText) && !/Updated cue: brace hard/.test(finishRecapText),
    'the finish recap does not show the routine note');
  await page.click('#sessionRecapScreen [data-action="close-session-recap"]');

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('#homeWeekDays .home-week-day').length === 7);
  await openHistory(page);
  await page.click('#activitiesContent .activity-history-row--strength');
  await page.waitForSelector('#activitiesScreen .activity-detail-shell');
  const historyDetail = await page.locator('#activitiesScreen .activity-detail-shell').innerText();
  ok(!/Routine note/i.test(historyDetail), 'History has no routine-note label');
  ok(!/Updated cue: brace hard/.test(historyDetail), 'History does not show the routine note');
  const finishedState = await readState(page);
  ok(finishedState.weeks[oneOffKey]?.notes?.[oneOffDay] === '',
    'the routine note never entered the stored workout note');
  ok(finishedState.weeks[oneOffKey]?.sourceRoutineId === pushRoutineId,
    'the finished session still remembers which routine it came from (without copying the note)');

  ok(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  await context.close();
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
if (failures.length) {
  console.error(`\nroutines-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nroutines-browser-check: PASS — save, list, start, rename, delete/Undo, folders and run isolation.');
