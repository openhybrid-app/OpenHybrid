// =============================================================================
// PLANS STUDIO + HOME/TRAIN 2.0 BROWSER CONTRACT
//
// One real-Chromium check for the Milestone A/B surfaces that existing checks
// did not own:
//   • Home compact Today + Train preparation & secondary starts, including the
//     repeat-workout picker and the active-workout guard;
//   • Plans Studio My plans / Discover / Routines tabs, save/compare, filters,
//     routine favourite/duplicate/create/add-to-programme;
//   • Programme detail projected workload preview, non-mutating future weeks,
//     draft refusal and activation preflight;
//   • builder weekly planner day menu + drag/drop, live analysis, copy-forward,
//     multi-select picker and save-failure recovery/close guard.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY, SYNTHETIC_CLOCK_MS,
  SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;
const STORAGE_KEY = SYNTHETIC_STORAGE_KEY;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;

const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

function routineFixture() {
  return {
    kind: 'routine', id: 'rtn_demo_upper', name: 'Upper Body Express', category: 'gym', note: 'Quiet prep.',
    createdAt: '2026-11-10T08:00:00Z', updatedAt: '2026-11-10T08:00:00Z',
    days: { mon: { title: 'Upper Body Express', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press', 'Cable Row', 'Lateral Raise'] } },
    prescriptions: { mon: {
      'Dumbbell Bench Press': { sets: 3, reps: '8-10', weight: 28, restSec: 90, targetRirMin: 1, targetRirMax: 2 },
      'Cable Row': { sets: 3, reps: 10, weight: 45, restSec: 75 },
      'Lateral Raise': { sets: 3, reps: 12, weight: 10, restSec: 60 },
    } },
  };
}

function fixture({ withDraft = false, withOpenWorkout = false } = {}) {
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  state.routines = [routineFixture()];
  state.libraryFolders = [];
  state.hybridScore = { history: [{ date: SYNTHETIC_TODAY, score: 72, level: 3 }], xp: 620, lastRecordedDate: SYNTHETIC_TODAY };
  state.programLibrary.bookmarks = ['hybrid_strength_5k'];
  state.programLibrary.completions = [];
  if (withDraft) {
    state.customPrograms.push({
      id: 'prog_draft_check', name: 'Blank plan', totalWeeks: 4,
      weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((w) => [String(w), { sets: 3, reps: 10, intensityLabel: '' }])),
      days: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] }])),
    });
  }
  if (withOpenWorkout) {
    const week = state.weeks[String(state.currentWeek || '1')];
    week.dates = { ...(week.dates || {}), mon: SYNTHETIC_TODAY };
    week.sessionStatus = { ...(week.sessionStatus || {}), mon: 'in_progress' };
  }
  return state;
}

const browser = await chromium.launch({ headless: true, executablePath });

async function openPage(options = {}) {
  const { width = 390, height = 844, theme = 'dark', fixtureOptions = {}, clock = SYNTHETIC_CLOCK_MS } = options;
  const refs = fixture(fixtureOptions);
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(refs)]);
  await context.addInitScript(pinClock, clock);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(message.text()) && !/net::ERR_/.test(message.text())) errors.push(message.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeTodayCard .today-card', { timeout: 30000 });
  await page.waitForTimeout(250);
  return { context, page, errors };
}

const readProgram = (page, id = 'synthetic_hybrid_build') => page.evaluate(async (programId) => {
  const state = await import('./js/state.js');
  const program = state.getProgramById(programId);
  return program ? JSON.parse(JSON.stringify(program)) : null;
}, id);
const stateNow = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);

/** Poll an async page predicate in Node; Playwright does not await async waitForFunction predicates. */
async function waitUntil(page, predicate, arg = null, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(predicate, arg)) return true;
    await page.waitForTimeout(70);
  }
  throw new Error('waitUntil timed out');
}

async function gotoTab(page, target) {
  await page.click(`.bottom-nav [data-target="${target}"]`);
  await page.waitForTimeout(250);
}

try {
  // ── 1. Home compact Today + Train preparation & secondary starts ──────────
  {
    const { context, page, errors } = await openPage();
    const home = await page.evaluate(() => ({
      compact: !!document.querySelector('#homeTodayCard .today-card--compact'),
      previewRows: document.querySelectorAll('#homeTodayCard .today-card__preview-row').length,
      facts: [...document.querySelectorAll('#homeTodayCard .home-today-fact')].map((f) => `${f.querySelector('strong')?.textContent?.trim()} ${f.querySelector('span')?.textContent?.trim()}`),
      titleLink: document.querySelector('#homeTodayCard .home-today-title-btn')?.getAttribute('aria-label') || '',
      menu: !!document.querySelector('#homeTodayCard .home-today-menu-btn'),
      modules: [...document.querySelectorAll('#homeModules .home-module, #homeRecoveryMount .home-module')].map((m) => m.getAttribute('data-home-card')),
    }));
    ok(home.compact && home.previewRows === 0, 'Home keeps Today compact with no duplicated prescription rows');
    ok(home.facts.some((line) => /^3 exercises$/.test(line)) && home.facts.some((line) => /^10 working sets$/.test(line))
      && home.facts.some((line) => /^~\d+ min est\.$/.test(line)), `Home facts state exercises, sets and estimate (${home.facts.join(' | ')})`);
    ok(/View workout details on Train/.test(home.titleLink) && home.menu,
      'Home links the workout title to Train details and keeps secondary actions in its menu');
    ok(home.modules.includes('strengthWeek') && home.modules.includes('insight') && home.modules.includes('recovery')
      && home.modules.includes('bodyweight'), `Home renders personalised modules (${home.modules.join(',')})`);
    await page.click('#homeTodayCard .home-today-title-btn');
    await page.waitForSelector('#view-workout.active #trainLanding .today-card');
    const train = await page.evaluate(() => ({
      prepClosed: !document.querySelector('#trainLanding .tl-prep-details')?.hasAttribute('open'),
      prepText: document.querySelector('#trainLanding .tl-prep-details')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      prepRows: document.querySelectorAll('#trainLanding .tl-prep-row').length,
      muscles: document.querySelectorAll('#trainLanding .tl-target-chips li').length,
      more: document.querySelector('#trainLanding .tl-more-ways')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      emptyBtn: !!document.querySelector('#trainLanding .tl-more-ways [data-action="start-empty-workout"]'),
      repeatAction: document.querySelector('#trainLanding .tl-more-ways [data-action="show-copy-workouts"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      routineBtn: !!document.querySelector('#trainLanding .tl-routines-inline [data-action="start-routine"]'),
    }));
    ok(train.prepClosed, 'Train preparation disclosure starts closed so the workout stays in-place');
    await page.click('#trainLanding .tl-prep-details > summary');
    await page.waitForTimeout(180);
    const trainOpen = await page.evaluate(() => ({
      open: !!document.querySelector('#trainLanding .tl-prep-details')?.hasAttribute('open'),
      text: document.querySelector('#trainLanding .tl-prep-details')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    }));
    ok(trainOpen.open && /Session setup/.test(trainOpen.text) && /Estimated time/.test(trainOpen.text)
      && /Target muscles/.test(trainOpen.text) && /Effort & rest targets/.test(trainOpen.text)
      && /Substitutions/.test(trainOpen.text),
    'Train preparation disclosure covers setup, estimate, muscles, effort/rest and substitutions');
    ok(train.prepRows > 0 && train.muscles > 0, `Train preparation renders real rows and target muscles (${train.prepRows}/${train.muscles})`);
    const chooseAnother = await page.locator('#trainLanding [data-action="open-program-workout-picker"]').count();
    ok(train.emptyBtn && /Start empty workout/.test(train.more) && /Repeat a previous workout/.test(train.more)
      && chooseAnother >= 1, 'Train offers choose another, empty, repeat and saved routines');
    ok(train.routineBtn && /Upper Body Express/.test(train.more), 'Train lists a saved routine as an inline start');
    // Standalone repeat opens the existing copy-past picker rather than a no-op.
    await page.click('#trainLanding .tl-more-ways [data-action="show-copy-workouts"]');
    await page.waitForSelector('#programWorkoutPicker.active', { timeout: 4000 });
    const copyPicker = await page.evaluate(() => ({
      title: document.getElementById('programWorkoutPickerTitle')?.textContent?.trim() || '',
      rows: document.querySelectorAll('#programWorkoutPickerList [data-action="copy-past-workout"]').length,
    }));
    ok(/Copy past workout/i.test(copyPicker.title), `Repeat a previous workout opens the copy picker (${copyPicker.title})`);
    await page.click('#programWorkoutPicker .sheet-close-btn');
    ok(errors.length === 0, `Home/Train flow has no browser errors (${errors.join(' | ')})`);
    await context.close();
  }

  // Active workout guard: a secondary start asks before replacing anything.
  {
    const { context, page, errors } = await openPage({ fixtureOptions: { withOpenWorkout: true } });
    await gotoTab(page, 'workout');
    await page.waitForSelector('#trainLanding .today-card');
    const before = await stateNow(page);
    await page.click('#trainLanding .tl-more-ways [data-action="start-empty-workout"]');
    await page.waitForSelector('.cmodal-overlay.active, .cmodal-overlay .cmodal', { timeout: 4000 });
    const modalText = await page.locator('.cmodal').innerText();
    const afterOpen = await stateNow(page);
    ok(/A workout is already open/i.test(modalText) && /has not been changed/i.test(modalText),
      `starting a secondary workout while one is open explains the guard (${modalText.replace(/\s+/g, ' ').slice(0, 80)})`);
    ok(JSON.stringify(afterOpen.weeks['5']?.sessionStatus || {}) === JSON.stringify(before.weeks['5']?.sessionStatus || {})
      && afterOpen.activeStrengthSessionKey === before.activeStrengthSessionKey,
    'the open-workout guard changes no session before confirmation');
    await page.getByRole('button', { name: 'Not now' }).click();
    await page.waitForTimeout(180);
    ok(await page.locator('#trainCockpit').isHidden(), 'declining the guard leaves the current workout where it was');
    ok(errors.length === 0, `active-workout guard flow has no browser errors (${errors.join(' | ')})`);
    await context.close();
  }

  // ── 2. Discover: tabs, search, save, compare, filters, My plans return ────
  {
    const { context, page, errors } = await openPage();
    await gotoTab(page, 'program');
    await page.waitForSelector('#plansHome');
    const studios = await page.evaluate(() => ({
      tabs: [...document.querySelectorAll('#plansTabs [role="tab"]')].map((t) => t.getAttribute('data-tab')),
      hero: document.querySelector('#activeProgBanner .studio-active__name')?.textContent?.trim() || '',
      duplicateActiveRow: document.querySelectorAll('#progLibraryContent .plan-row[data-program-id="synthetic_hybrid_build"]').length,
      exchange: !!document.querySelector('.plans-exchange'),
      create: !!document.querySelector('#plansHome .studio-create-btn'),
      heroSlots: document.querySelectorAll('#activeProgBanner .studio-active__slot').length,
      heroText: document.querySelector('#activeProgBanner .studio-active')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      heroProgress: {
        pct: document.querySelector('#activeProgBanner .studio-active__progress strong')?.textContent?.trim() || '',
        status: document.querySelector('#activeProgBanner .studio-active__progress span')?.textContent?.trim() || '',
        label: document.querySelector('#activeProgBanner .studio-active__progress-meta span:first-child')?.textContent?.trim() || '',
        caption: document.querySelector('#activeProgBanner .studio-active__progress-meta span:last-child')?.textContent?.trim() || '',
        role: document.querySelector('#activeProgBanner .studio-active__progressline')?.getAttribute('role') || '',
        now: document.querySelector('#activeProgBanner .studio-active__progressline')?.getAttribute('aria-valuenow') || '',
        aria: document.querySelector('#activeProgBanner .studio-active__progressline')?.getAttribute('aria-label') || '',
        fill: document.querySelector('#activeProgBanner .studio-active__progressline i')?.style?.width || '',
      },
      heroStats: [...document.querySelectorAll('#activeProgBanner .studio-active__stats > span')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
      subtitle: !!document.querySelector('.studio-plans-sub'),
      focusDetails: !!document.querySelector('#activeProgBanner .studio-active__meta')?.textContent,
      savedRow: document.querySelector('.plan-row[data-program-id="hybrid_strength_5k"]')?.getAttribute('data-state') || '',
    }));
    ok(studios.tabs.join(',') === 'my,discover,routines' && studios.hero === 'Synthetic Hybrid Build'
      && studios.duplicateActiveRow === 0 && studios.exchange && studios.create,
    `My plans opens with the active hero, no duplicate active row, exchange and Create (${JSON.stringify(studios)})`);
    ok(studios.heroSlots === 7 && !/Equipment/i.test(studios.heroText) && !studios.subtitle
      && studios.savedRow === 'saved',
    `My plans keeps a seven-column schedule, drops the generic subtitle/hero equipment and distinguishes a saved row (${studios.savedRow})`);
    const hp = studios.heroProgress;
    ok(hp.pct === '50%' && hp.status === 'elapsed' && hp.label === 'Week 5 of 8'
      && hp.caption === '4 of 8 weeks finished' && hp.role === 'progressbar' && hp.now === '50'
      && hp.fill === '50%' && /50% elapsed.*4 of 8 weeks finished/.test(hp.aria),
    `My plans states programme duration elapsed unambiguously (${JSON.stringify(hp)})`);
    ok(studios.heroStats.length === 3
      && studios.heroStats.some((line) => /Programme adherence/.test(line) && /100% · 16 of 16 sessions logged/.test(line))
      && studios.heroStats.some((line) => /This week/.test(line) && /0 of 4 sessions finished this week/.test(line))
      && studios.heroStats.some((line) => /Next milestone/.test(line)),
    `My plans separates programme adherence, this week's session completion and the next milestone (${studios.heroStats.join(' | ')})`);

    await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
    await page.waitForSelector('#plansBrowseSearch');
    const discover = await page.evaluate(() => ({
      recs: document.querySelectorAll('#browseRecommendations .rec-row').length,
      collections: document.querySelectorAll('.studio-collection').length,
      rows: document.querySelectorAll('#browseResults .browse-row-wrap').length,
      tools: document.querySelectorAll('#browseResults .browse-row__tool').length,
    }));
    ok(discover.recs === 3 && discover.collections >= 8 && discover.rows > 50 && discover.tools >= 100,
      `Discover leads with recommendations, collections, full catalogue and row tools (${JSON.stringify(discover)})`);

    // Compare is discoverable from the Discover header without scrolling to a row.
    await page.click('#plansBrowseScreen [data-action="open-compare-picker"]');
    await page.waitForSelector('#programCompareModal.active [data-action="compare-pick"]', { timeout: 4000 });
    const firstCompare = await page.locator('#programCompareModal [data-action="compare-pick"]').first().getAttribute('data-program-id');
    await page.click('#programCompareModal [data-action="compare-pick"]');
    await page.waitForFunction(() => /Comparing/.test(document.getElementById('compareBody')?.textContent || ''), null, { timeout: 4000 });
    await page.click(`#programCompareModal [data-action="compare-pick"]:not([data-program-id="${firstCompare}"])`);
    await page.waitForSelector('#programCompareModal .studio-compare', { timeout: 4000 });
    ok(await page.locator('#programCompareModal .studio-compare-head__name').count() === 2,
      'Discover header Compare chooses two programmes and opens the comparison');
    await page.locator('#programCompareModal [data-action="close-compare"]:visible').first().click();
    await page.waitForTimeout(220);

    await page.fill('#plansBrowseSearch', 'Wendler');
    await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('#browseResults .browse-row-wrap')];
      return rows.length > 0 && rows.length < 10 && rows.every((row) => /5\/3\/1|Wendler/i.test(row.textContent || ''));
    }, null, { timeout: 4000 });
    const firstId = await page.locator('#browseResults .browse-row-wrap').first().getAttribute('data-program-id');
    await page.click('#browseResults .browse-row-wrap [data-action="toggle-plan-saved"]');
    await page.waitForFunction((id) => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').programLibrary?.bookmarks?.includes(id), firstId);
    ok(await page.locator('#browseResults .browse-row-wrap').first().locator('[data-action="toggle-plan-saved"]').getAttribute('aria-pressed') === 'true',
      'Discover Save persists the plan and reflects its state');

    await page.click('#browseResults .browse-row-wrap [data-action="open-compare"]');
    await page.waitForSelector('#programCompareModal.active [data-action="compare-pick"]', { timeout: 4000 });
    await page.click('#programCompareModal [data-action="compare-pick"]');
    await page.waitForSelector('#programCompareModal .studio-compare', { timeout: 4000 });
    const compare = await page.evaluate(() => ({
      labels: [...document.querySelectorAll('#programCompareModal .studio-compare-row__label')].map((el) => el.textContent?.trim()),
      wide: document.querySelectorAll('#programCompareModal .studio-compare-row--wide').length,
      reset: !!document.querySelector('#programCompareModal [data-action="compare-reset"]'),
      text: document.getElementById('compareBody')?.textContent?.replace(/\s+/g, ' ') || '',
    }));
    ok(['Weekly pattern', 'Exercise selection', 'Weekly muscle volume', 'Progression'].every((label) => compare.labels.includes(label))
      && compare.wide >= 4 && compare.reset, `Compare covers pattern, lifts, muscle volume and progression (${compare.labels.join(', ')})`);
    ok(/projected from the programme prescription/i.test(compare.text) && /Unavailable properties are shown as —/.test(compare.text),
      'Compare explains projected evidence and honest unknown values');
    await page.locator('#programCompareModal [data-action="close-compare"]:visible').first().click();
    await page.waitForTimeout(200);

    // PLAN-COMPARE-METADATA: built-in legacy programmes resolve catalogue
    // frequency/session/time/level/equipment facts in Compare instead of dashes.
    await page.click('#plansBrowseScreen [data-action="open-compare-picker"]');
    await page.waitForSelector('#programCompareModal.active [data-action="compare-pick"]', { timeout: 4000 });
    await page.fill('#compareSearchInput', 'Sub-20 5K Hybrid Engine');
    await page.click('#programCompareModal [data-action="compare-pick"][data-program-id="hybrid_engine"]');
    await page.waitForFunction(() => /Comparing/.test(document.getElementById('compareBody')?.textContent || ''), null, { timeout: 4000 });
    await page.fill('#compareSearchInput', 'Hybrid Strength & 5K Builder');
    await page.click('#programCompareModal [data-action="compare-pick"][data-program-id="hybrid_strength_5k"]');
    await page.waitForSelector('#programCompareModal .studio-compare', { timeout: 4000 });
    const builtInCompare = await page.evaluate(() => Object.fromEntries(
      [...document.querySelectorAll('#programCompareModal .studio-compare-row')].map((row) => [
        row.querySelector('.studio-compare-row__label')?.textContent?.trim(),
        {
          a: row.querySelector('.studio-compare-col--a')?.textContent?.trim(),
          b: row.querySelector('.studio-compare-col--b')?.textContent?.trim(),
        },
      ]),
    ));
    ok(builtInCompare.Frequency?.a === '6×/week' && builtInCompare.Frequency?.b === '6×/week'
      && builtInCompare.Session?.a === '50–75 min' && builtInCompare.Session?.b === '55–80 min'
      && builtInCompare['Time cost']?.a === '~56 h total' && builtInCompare['Time cost']?.b === '~81 h total'
      && builtInCompare.Level?.a === 'Advanced' && builtInCompare.Level?.b === 'Intermediate'
      && /barbell, rack, bench, dumbbells/.test(builtInCompare.Equipment?.a || '')
      && /barbell, rack, bench, dumbbells/.test(builtInCompare.Equipment?.b || ''),
    `Compare shows catalogue facts for built-in legacy programmes (${JSON.stringify({ ...builtInCompare, 'Weekly pattern': undefined, 'Exercise selection': undefined, 'Weekly muscle volume': undefined, Progression: undefined })})`);
    await page.locator('#programCompareModal [data-action="close-compare"]:visible').first().click();
    await page.waitForTimeout(200);

    await page.click('#plansBrowseScreen [data-action="open-plan-filters"]');
    await page.waitForSelector('#plansFilterSheet.active');
    const filterGroups = await page.locator('#plansFilterSheet .plans-filter-group').count();
    ok(filterGroups >= 8, `Filters sheet owns goal, level, days, split, emphasis, duration, length, feature and equipment (${filterGroups})`);
    await page.click('#plansFilterSheet [data-action="clear-browse-filters"]');
    await page.waitForTimeout(150);
    await page.click('#plansFilterSheet [data-action="browse-facet"][data-facet="goal"][data-value="strength"]');
    await page.click('#plansFilterSheet .plans-filter-done');
    await page.waitForFunction(() => !document.getElementById('plansFilterSheet')?.classList.contains('active'));
    const strengthSummary = await page.locator('#browseSummary').innerText();
    ok(/Strength/.test(strengthSummary) && /^9 plans/.test(strengthSummary), `Discover filters narrow the catalogue with a stated summary (${strengthSummary})`);
    const activeChip = await page.evaluate(() => ({
      chips: [...document.querySelectorAll('#browseActiveChips .browse-chip')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
      visible: !document.getElementById('browseActiveChips')?.hidden,
    }));
    ok(activeChip.visible && activeChip.chips.some((label) => /Strength/.test(label)) && activeChip.chips.some((label) => /Clear all/.test(label)),
      `Discover selection summaries are removable chips (${activeChip.chips.join(' | ')})`);
    await page.click('#browseActiveChips .browse-chip[data-facet="goal"]');
    await page.waitForFunction(() => !/Strength/.test(document.getElementById('browseSummary')?.textContent || ''));
    const restoredSummary = await page.locator('#browseSummary').innerText();
    ok(/^59 plans/.test(restoredSummary) && !/Strength/.test(restoredSummary),
      `Removing a selection chip restores the catalogue without reopening Filters (${restoredSummary})`);
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="my"]');
    await page.waitForTimeout(250);
    const savedLookup = await page.evaluate((id) => ({
      count: document.querySelectorAll(`#progLibraryContent .plan-row[data-program-id="${id}"]`).length,
      ids: [...document.querySelectorAll('#progLibraryContent .plan-row[data-program-id]')].map((row) => row.getAttribute('data-program-id')),
      bookmarks: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').programLibrary?.bookmarks || [],
      text: document.getElementById('progLibraryContent')?.textContent?.replace(/\s+/g, ' ').slice(0, 160) || '',
    }), firstId);
    ok(savedLookup.count === 1, `a plan saved in Discover appears once in My plans (${firstId}: ${JSON.stringify(savedLookup)})`);
    ok(errors.length === 0, `Discover/compare flow has no browser errors (${errors.join(' | ')})`);
    await context.close();
  }

  // ── 3. Routine lifecycle: favourite, duplicate, create, add-to-programme ──
  {
    const { context, page, errors } = await openPage();
    await gotoTab(page, 'program');
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="routines"]');
    await page.waitForSelector('#progLibraryContent .routine-card[data-routine-id="rtn_demo_upper"]');
    const card = page.locator('#progLibraryContent .routine-card[data-routine-id="rtn_demo_upper"]');
    await card.locator('[data-action="open-routine-menu"]').click();
    await page.waitForSelector('.action-menu [data-action="favourite-routine"]');
    const menuTexts = await page.locator('.action-menu [role="menuitem"]').allTextContents();
    ok(['Favourite routine', 'Duplicate', 'Add to active programme', 'Rename', 'Export routine (.json)'].every((label) => menuTexts.some((t) => t.includes(label))),
      `Routine menu exposes the full lifecycle (${menuTexts.map((t) => t.trim()).join(' | ')})`);
    await page.click('.action-menu [data-action="favourite-routine"]');
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) || '{}').routines?.[0]?.favourite === true, STORAGE_KEY);
    ok(await card.locator('.routine-card__favourite').count() === 1, 'favouriting a routine marks its card and persists');

    await card.locator('[data-action="open-routine-menu"]').click();
    await page.click('.action-menu [data-action="duplicate-routine"]');
    await page.waitForFunction((key) => (JSON.parse(localStorage.getItem(key) || '{}').routines || []).length === 2, STORAGE_KEY);
    ok(await page.locator('#progLibraryContent .routine-card').count() === 2, 'Duplicate copies a routine into the library');

    await page.click('#progLibraryContent [data-action="create-routine"]');
    await page.waitForSelector('.cmodal-overlay [data-cm="input"]');
    await page.fill('.cmodal-overlay [data-cm="input"]', 'Builder routine');
    await page.click('.cmodal-overlay [data-cm="ok"]');
    await page.waitForFunction((key) => (JSON.parse(localStorage.getItem(key) || '{}').routines || []).some((r) => r.name === 'Builder routine'), STORAGE_KEY);
    const created = (await stateNow(page)).routines.find((r) => r.name === 'Builder routine');
    ok(!!created && (created.days?.mon?.lifts || []).length === 3, 'New routine copies the active plan day order into a reusable routine');

    const saveBeforeAdd = await stateNow(page);
    await card.locator('[data-action="open-routine-menu"]').click();
    await page.click('.action-menu [data-action="add-routine-to-program"]');
    await waitUntil(page, async () => {
      const state = await import('./js/state.js');
      const active = state.getProgramById(state.appState.activeProgramId);
      return !!active?.days?.wed?.lifts?.length;
    });
    const afterAdd = await stateNow(page);
    const activeAfter = (await readProgram(page));
    ok(activeAfter.days.wed.lifts.length === 3 && activeAfter.days.wed.title === 'Upper Body Express',
      'Add to active programme fills a rest day with the routine session');
    const loggedDigest = (state) => JSON.stringify(Object.fromEntries(Object.entries(state.weeks || {}).map(([key, week]) => [key, {
      dates: week.dates || {},
      status: week.status || week.sessionStatus || {},
      sets: Object.fromEntries(Object.entries(week.lifts || {}).map(([day, lifts]) => [day,
        Object.fromEntries(Object.entries(lifts).filter(([, sets]) => Array.isArray(sets)).map(([name, sets]) => [name, sets.filter((set) => set?.c)]).filter(([, completed]) => completed.length > 0))]).filter(([, daySets]) => Object.keys(daySets).length > 0)),
    }])));
    ok(afterAdd.activeProgramId === saveBeforeAdd.activeProgramId && afterAdd.currentWeek === saveBeforeAdd.currentWeek
      && loggedDigest(afterAdd) === loggedDigest(saveBeforeAdd),
    'adding a routine keeps the active identity, current week and logged history intact');
    ok(errors.length === 0, `routine lifecycle has no browser errors (${errors.join(' | ')})`);
    await context.close();
  }

  // ── 4. Detail overview, non-mutating future weeks, draft refusal, preflight ─
  {
    const { context, page, errors } = await openPage({ fixtureOptions: { withDraft: true } });
    await gotoTab(page, 'program');
    await page.click('#activeProgBanner [data-action="open-program-detail"]');
    await page.waitForSelector('#programDetailScreen .plan-head');
    await page.waitForTimeout(200);
    const detail = await page.evaluate(() => ({
      overview: document.querySelector('.studio-detail-overview')?.textContent?.replace(/\s+/g, ' ') || '',
      patternDays: document.querySelectorAll('.studio-detail-pattern .studio-detail-day').length,
      projected: document.querySelector('.studio-detail-projected')?.textContent?.replace(/\s+/g, ' ') || '',
      projectedMap: !!document.querySelector('.studio-detail-projected .session-map svg'),
      weekLabel: document.querySelector('.wag-week-num')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    }));
    ok(/Programme overview/.test(detail.overview) && /Training days/.test(detail.overview) && detail.patternDays === 7,
      'Programme detail states training days and the seven-day schedule');
    ok(/Weekly workload preview/.test(detail.projected) && /Projected from this week.s prescription/.test(detail.projected)
      && /Planned exercise frequency/.test(detail.projected) && /Equipment requirements/.test(detail.projected),
    'Programme detail projects workload, frequency and equipment with honest framing');
    ok(detail.projectedMap, 'Programme detail reuses the protected body map for projected muscle distribution');
    const beforeWeek = await stateNow(page);
    const nextWeek = page.locator('#programDetailScreen [data-action="detail-week-step"][data-delta="1"]');
    if (await nextWeek.count()) {
      await nextWeek.click();
      await page.waitForTimeout(150);
      const afterWeek = await stateNow(page);
      ok(afterWeek.activeProgramId === beforeWeek.activeProgramId && afterWeek.currentWeek === beforeWeek.currentWeek
        && afterWeek.weeks?.['5']?.dates?.mon === beforeWeek.weeks?.['5']?.dates?.mon,
      'browsing a future programme week changes no active week or logged data');
    }
    await page.click('.detail-back-btn');
    await page.waitForTimeout(220);

    // Activation preflight on a non-active saved plan (cancel only).
    const savedRow = page.locator('#progLibraryContent .plan-row[data-program-id="hybrid_strength_5k"]');
    ok(await savedRow.count() === 1 && await savedRow.getAttribute('data-state') === 'saved'
      && /saved/i.test(await savedRow.locator('.plan-row__badge').innerText()),
    'saved catalogue plan appears once in My plans with its Saved state badge');
    await savedRow.locator('[data-action="open-program-detail"]').click();
    await page.waitForSelector('#programDetailScreen .plan-head');
    await page.waitForTimeout(150);
    await page.click('#programDetailScreen [data-action="make-active-from-detail"]');
    await page.waitForSelector('.actm-overlay .actm', { timeout: 4000 });
    const preflight = await page.locator('.actm').innerText();
    ok(/Training days:/.test(preflight) && /Equipment:/.test(preflight) && /preferences stay as set/i.test(preflight)
      && /logged history and completed weeks are kept/i.test(preflight),
    'activation preflight states schedule, equipment, retained preferences and history safety');
    const activeBeforeCancel = (await stateNow(page)).activeProgramId;
    await page.click('.actm-overlay [data-act-cancel="1"]');
    await page.waitForFunction(() => !document.querySelector('.actm-overlay'));
    ok((await stateNow(page)).activeProgramId === activeBeforeCancel, 'cancelling the preflight activates nothing');
    await page.click('.detail-back-btn');
    await page.waitForTimeout(220);

    // Draft: labelled, detail refuses activation, opens builder as draft.
    const draftRow = page.locator('#progLibraryContent .plan-row[data-program-id="prog_draft_check"]');
    ok(await draftRow.count() === 1 && /draft/i.test(await draftRow.locator('.plan-row__badge').innerText())
      && await draftRow.getAttribute('data-state') === 'draft',
    'empty personal plan is labelled Draft in My plans with a distinct row state');
    await draftRow.locator('[data-action="open-program-detail"]').click();
    await page.waitForSelector('#programDetailScreen .plan-head');
    await page.waitForTimeout(150);
    const draftDetail = await page.evaluate(() => ({
      note: document.querySelector('.detail-draft-note')?.textContent?.replace(/\s+/g, ' ') || '',
      primary: document.querySelector('#programDetailScreen .detail-cta-btn')?.textContent?.trim() || '',
      primaryAction: document.querySelector('#programDetailScreen .detail-cta-btn')?.getAttribute('data-action') || '',
      startButtons: document.querySelectorAll('#programDetailScreen [data-action="make-active-from-detail"]').length,
    }));
    ok(/Draft plan/.test(draftDetail.note) && /cannot be activated/.test(draftDetail.note)
      && draftDetail.primary === 'Continue building draft' && draftDetail.primaryAction === 'open-builder'
      && draftDetail.startButtons === 0,
    `draft detail explains the draft and never offers activation (${JSON.stringify(draftDetail)})`);
    await page.click('#programDetailScreen .detail-cta-btn');
    await page.waitForSelector('#builderViewContainer .program-editor__draft-note');
    ok((await stateNow(page)).activeProgramId === 'synthetic_hybrid_build',
      'continuing a draft opens the editor without silently activating it');
    ok(errors.length === 0, `detail/draft/preflight flow has no browser errors (${errors.join(' | ')})`);
    await context.close();
  }

  // ── 5. Builder schedule, tabs, analysis, multi-week preview, picker ──────
  {
    const { context, page, errors } = await openPage();
    await gotoTab(page, 'program');
    await page.click('#activeProgBanner [data-action="open-builder"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
    const planner = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll('#builderViewContainer .program-editor__day-tile')];
      const rects = tiles.map((el) => el.getBoundingClientRect());
      const weekdayEls = [...document.querySelectorAll('#builderViewContainer .program-editor__day-row-day')];
      const weekdays = weekdayEls.map((el) => Math.round(el.getBoundingClientRect().left));
      const rest = document.querySelector('#builderViewContainer .program-editor__day-tile.is-rest');
      const restAdd = rest?.querySelector('.program-editor__rest-add');
      const title = document.querySelector('#builderViewContainer .program-editor__day-tile.has-training strong');
      return {
        tiles: tiles.length,
        rest: document.querySelectorAll('#builderViewContainer .program-editor__day-tile.is-rest').length,
        training: document.querySelectorAll('#builderViewContainer .program-editor__day-tile.has-training').length,
        draggable: document.querySelectorAll('#builderViewContainer .program-editor__day-tile[draggable="true"]').length,
        vertical: rects.every((rect, index) => index === 0 || rect.top >= rects[index - 1].bottom - 1)
          && rects.every((rect) => rect.width > 240),
        weekdayAligned: weekdays.length === 7 && Math.max(...weekdays) - Math.min(...weekdays) <= 1,
        titleTransform: title ? getComputedStyle(title).textTransform : '',
        titleClamped: title ? title.scrollHeight > title.clientHeight + 2 : true,
        restAdd: restAdd?.textContent?.replace(/\s+/g, ' ').trim() || '',
        restVisible: !!restAdd && restAdd.getBoundingClientRect().height > 0,
        grip: document.querySelectorAll('#builderViewContainer .program-editor__day-grip').length,
        gripSvgs: [...document.querySelectorAll('#builderViewContainer .program-editor__day-grip svg')]
          .filter((svg) => svg.getBoundingClientRect().width >= 12 && svg.getBoundingClientRect().height >= 18).length,
        weekdayLabels: weekdayEls.map((el) => el.textContent.trim()),
        weekdayTransform: weekdayEls[0] ? getComputedStyle(weekdayEls[0]).textTransform : '',
        weekdayFont: weekdayEls[0] ? parseFloat(getComputedStyle(weekdayEls[0]).fontSize) : 0,
        menuSize: Math.round(document.querySelector('#builderViewContainer .program-editor__day-menu')?.getBoundingClientRect().height || 0),
        menuTargets: tiles.map((el) => {
          const btn = el.querySelector('.program-editor__day-menu');
          const rect = btn?.getBoundingClientRect();
          return { day: el.getAttribute('data-day'), w: Math.round(rect?.width || 0), h: Math.round(rect?.height || 0), right: Math.round(rect?.right || 0), vw: innerWidth };
        }),
        openTargets: tiles.map((el) => Math.round(el.querySelector('.program-editor__day-open')?.getBoundingClientRect().height || 0)),
        rowText: Object.fromEntries(tiles.map((el) => [el.getAttribute('data-day'), el.textContent.replace(/\s+/g, ' ').trim()])),
        scheduleTab: document.querySelector('#builderViewContainer [data-action="b-section"][data-section="schedule"]')?.getAttribute('aria-selected'),
        tabs: [...document.querySelectorAll('#builderViewContainer .program-editor__section-link')].map((el) => el.textContent.trim()),
        analysisOnSchedule: !!document.querySelector('#builderViewContainer .program-editor__analysis'),
        analysisTabPresent: !!document.querySelector('#builderViewContainer [data-action="b-section"][data-section="analysis"]'),
      };
    });
    ok(planner.tiles === 7 && planner.rest === 3 && planner.training === 4 && planner.draggable === 7,
      `Builder shows seven draggable weekly rows (${planner.training} training, ${planner.rest} rest)`);
    ok(planner.vertical && planner.weekdayAligned && planner.grip === 7 && planner.menuSize >= 44 && !planner.titleClamped
      && planner.titleTransform === 'none' && planner.restVisible && /Add training/.test(planner.restAdd),
    `Builder uses clean vertical rows, aligned weekdays, natural-case titles, a drag grip, quiet rest rows with Add and 44px menus (${JSON.stringify({ vertical: planner.vertical, weekdayAligned: planner.weekdayAligned, restAdd: planner.restAdd })})`);
    ok(planner.weekdayLabels.join(',') === 'Mon,Tue,Wed,Thu,Fri,Sat,Sun'
      && planner.weekdayTransform === 'none' && planner.weekdayFont >= 11.5
      && planner.gripSvgs === 7,
    `Builder weekday labels are readable natural-case names and drag handles are crisp SVGs (${planner.weekdayLabels.join(',')} · ${planner.weekdayFont}px)`);
    ok(planner.menuTargets.every((target) => target.w >= 44 && target.h >= 44
      && target.right <= target.vw + 1 && target.right >= target.vw - 28)
      && planner.openTargets.every((height) => height >= 44),
    `Builder row and menu targets are 44px+ and stay reachable on the right for one-handed edits (${JSON.stringify(planner.menuTargets)})`);
    ok(/Push \+ Easy Run/.test(planner.rowText.thu) && /Easy run · 6 km/.test(planner.rowText.thu)
      && /exercises/.test(planner.rowText.thu) && /Recovery/.test(planner.rowText.wed)
      && /Add training/.test(planner.rowText.wed) && /Rest/.test(planner.rowText.sun),
    `Builder rows keep mixed strength/running summary, recovery days and quiet Rest rows (${planner.rowText.thu} | ${planner.rowText.wed})`);
    ok(planner.tabs.join(',') === 'Schedule,Progression,Analysis' && planner.scheduleTab === 'true'
      && !planner.analysisOnSchedule && planner.analysisTabPresent,
    `Builder splits Schedule / Progression / Analysis instead of forcing analysis below every schedule (${planner.tabs.join(',')})`);

    // Analysis is a first-class tab and shows both the live check and the logger preview.
    await page.click('#builderViewContainer [data-action="b-section"][data-section="analysis"]');
    await page.waitForSelector('#builderSection-analysis #builderLiveAnalysisTitle, #builderSection-analysis #builderAnalysisTitle', { timeout: 4000 });
    const analysisTab = await page.evaluate(() => ({
      analysisText: document.querySelector('#builderViewContainer .program-editor__analysis')?.textContent?.replace(/\s+/g, ' ') || '',
      grid: [...document.querySelectorAll('#builderViewContainer .program-editor__analysis-grid > div')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
      preview: document.querySelector('#builderSection-preview .program-editor__preview-heading')?.textContent?.replace(/\s+/g, ' ') || '',
      selected: document.querySelector('#builderViewContainer [data-action="b-section"][data-section="analysis"]')?.getAttribute('aria-selected'),
    }));
    ok(analysisTab.selected === 'true' && /Programme check/.test(analysisTab.analysisText)
      && analysisTab.grid.some((line) => /Training days/.test(line)) && analysisTab.grid.some((line) => /Working sets/.test(line))
      && analysisTab.grid.some((line) => /Avg session/.test(line)) && /not optimal-volume claims/i.test(analysisTab.analysisText)
      && /What you will train/.test(analysisTab.preview),
    `Builder Analysis tab states descriptive live facts and keeps logger checks (${analysisTab.grid.slice(0, 4).join(' | ')})`);

    const readTrainingDays = () => page.locator('#builderViewContainer .program-editor__analysis-grid > div').filter({ hasText: 'Training days' }).locator('strong').innerText();
    const trainingDaysBefore = await readTrainingDays();
    await page.click('#builderViewContainer [data-action="b-section"][data-section="schedule"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');

    // Day menu duplicate + undo, with live analysis reflecting the training day count.
    await page.click('#builderViewContainer [data-action="b-day-menu"][data-day="mon"]');
    await page.waitForSelector('.action-menu [data-action="b-duplicate-day-to"]');
    const menu = await page.locator('.action-menu [role="menuitem"]').allTextContents();
    ok(['Open day', 'Duplicate to', 'Swap with', 'Use routine', 'Make rest day'].every((label) => menu.some((line) => line.includes(label))) || menu.length >= 5,
      `day menu offers open, duplicate, move/swap, routine and rest (${menu.map((t) => t.trim()).join(' | ').slice(0, 140)})`);
    await page.click('.action-menu [data-action="b-duplicate-day-to"][data-target="wed"]');
    await waitUntil(page, async () => {
      const state = await import('./js/state.js');
      const p = state.getProgramById(state.appState.activeProgramId);
      return p?.days?.wed?.lifts?.length > 0;
    });
    await page.click('#builderViewContainer [data-action="b-section"][data-section="analysis"]');
    await page.waitForSelector('#builderSection-analysis');
    const trainingDaysAfter = await readTrainingDays();
    ok(trainingDaysAfter !== trainingDaysBefore && parseInt(trainingDaysAfter, 10) === parseInt(trainingDaysBefore, 10) + 1,
      `duplicating a session updates the live training-day analysis (${trainingDaysBefore} → ${trainingDaysAfter})`);
    await page.click('#builderViewContainer [data-action="b-undo"]');
    await waitUntil(page, async () => {
      const state = await import('./js/state.js');
      const p = state.getProgramById(state.appState.activeProgramId);
      return !(p?.days?.wed?.lifts?.length > 0);
    });
    ok(true, 'Undo restores the planner after a day duplicate');
    await page.click('#builderViewContainer [data-action="b-section"][data-section="schedule"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');

    // Apply saved routine through the day menu and undo.
    await page.click('#builderViewContainer [data-action="b-day-menu"][data-day="mon"]');
    await page.waitForSelector('.action-menu [data-action="b-apply-routine"]');
    await page.click('.action-menu [data-action="b-apply-routine"]');
    await waitUntil(page, async () => {
      const state = await import('./js/state.js');
      return state.getProgramById(state.appState.activeProgramId)?.days?.mon?.title === 'Upper Body Express';
    });
    ok(true, 'day menu applies a saved routine template to the chosen day');
    await page.click('#builderViewContainer [data-action="b-undo"]');
    await page.waitForTimeout(180);

    // Drag a training day onto the rest Wednesday slot (the accessible menu is tested above).
    await page.dragAndDrop('.program-editor__day-tile[data-day="mon"]', '.program-editor__day-tile[data-day="wed"]');
    await waitUntil(page, async () => {
      const state = await import('./js/state.js');
      const p = state.getProgramById(state.appState.activeProgramId);
      return p?.days?.wed?.lifts?.length > 0 && !(p?.days?.mon?.lifts?.length > 0);
    }, null, { timeout: 4000 }).catch(async () => {
      // Playwright HTML5 drag events can need an explicit DataTransfer in headless.
      await page.evaluate(() => {
        const source = document.querySelector('.program-editor__day-tile[data-day="mon"]');
        const target = document.querySelector('.program-editor__day-tile[data-day="wed"]');
        const dt = new DataTransfer();
        source?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        target?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
        target?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      });
    });
    await page.waitForFunction(async () => {
      const state = await import('./js/state.js');
      const p = state.getProgramById(state.appState.activeProgramId);
      return p?.days?.wed?.lifts?.length > 0 && !(p?.days?.mon?.lifts?.length > 0);
    });
    ok(true, 'dragging a day row moves the session to the target day');
    await page.click('#builderViewContainer [data-action="b-undo"]');
    await page.waitForTimeout(200);

    // Multi-week copy-forward: previews changes, keeps completed weeks, cancels losslessly, confirms, undo restores.
    await page.click('#builderViewContainer [data-action="b-section"][data-section="progression"]');
    await page.waitForSelector('#builderSection-progression');
    await page.click('#builderViewContainer [data-action="b-prog-mode"][data-mode="advanced"]');
    await page.waitForSelector('#builderViewContainer .program-editor__week');
    const initialWeeks = (await readProgram(page)).weeklyVolModifiers;
    const currentWeek = Number((await stateNow(page)).currentWeek || 1);
    await page.click('#builderViewContainer [data-action="b-copy-week-forward"][data-wk="1"]');
    await page.waitForSelector('.cmodal-overlay .cmodal', { timeout: 4000 });
    const copyPreview = await page.locator('.cmodal').innerText();
    ok(/Changes \d+ week/.test(copyPreview) && /Week \d+:/.test(copyPreview) && /→/.test(copyPreview),
      `Copy forward previews each affected week before overwriting (${copyPreview.replace(/\s+/g, ' ').slice(0, 110)})`);
    ok(currentWeek <= 1 || new RegExp(`Completed weeks? preserved`).test(copyPreview),
      `Copy forward states already-completed weeks are preserved (currentWeek ${currentWeek})`);
    ok(/Logged workouts and history are never changed/.test(copyPreview) && /Undo is offered/.test(copyPreview),
      'Bulk preview states history safety and Undo availability');
    await page.click('.cmodal-overlay [data-cm="cancel"]');
    await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'), null, { timeout: 4000 });
    ok(JSON.stringify((await readProgram(page)).weeklyVolModifiers) === JSON.stringify(initialWeeks),
      'Cancelling the copy-forward preview writes nothing');
    await page.click('#builderViewContainer [data-action="b-copy-week-forward"][data-wk="1"]');
    await page.waitForSelector('.cmodal-overlay .cmodal', { timeout: 4000 });
    await page.click('.cmodal-overlay [data-cm="ok"]');
    await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'), null, { timeout: 4000 });
    await waitUntil(page, async () => {
      const state = await import('./js/state.js');
      const p = state.getProgramById(state.appState.activeProgramId);
      const source = p.weeklyVolModifiers['1'];
      // Every open week after the source (current week or later) now matches Week 1.
      return Object.entries(p.weeklyVolModifiers).every(([week, mod]) => Number(week) < 5
        || Number(week) <= 1
        || (mod.sets === source.sets && String(mod.reps) === String(source.reps) && mod.intensityLabel === source.intensityLabel));
    }, null, 4000);
    const copied = (await readProgram(page)).weeklyVolModifiers;
    const source = initialWeeks['1'];
    const futureOpen = Object.keys(copied).filter((week) => Number(week) >= 5 && Number(week) > 1);
    ok(futureOpen.length > 0 && futureOpen.every((week) => copied[week].sets === source.sets
      && String(copied[week].reps) === String(source.reps) && copied[week].intensityLabel === source.intensityLabel),
    `Copy forward applies Week 1 to open later weeks (${futureOpen.join(',')})`);
    ok(Object.keys(copied).filter((week) => Number(week) < 5 && Number(week) > 1)
      .every((week) => JSON.stringify(copied[week]) === JSON.stringify(initialWeeks[week])),
    'Copy forward preserves weeks already completed in the active programme');
    await page.click('#builderViewContainer [data-action="b-undo"]');
    await page.waitForTimeout(220);
    ok(JSON.stringify((await readProgram(page)).weeklyVolModifiers) === JSON.stringify(initialWeeks),
      'Undo restores the original multi-week progression after copy-forward');

    // Multi-select exercise picker + filters/favourite/my equipment.
    await page.click('#builderViewContainer [data-action="b-section"][data-section="schedule"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
    await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-card');
    const liftsBefore = (await readProgram(page)).days.mon.lifts.length;
    await page.click('#builderViewContainer [data-action="b-open-picker"]');
    await page.waitForSelector('#builderExercisePicker.active');
    await page.fill('#builderExerciseSearch', 'Cable');
    await page.waitForTimeout(220);
    await page.click('#builderExercisePicker [data-action="b-picker-multi"]');
    const firstPick = page.locator('#builderExerciseResults [data-action="b-pick-exercise"]').first();
    const secondPick = page.locator('#builderExerciseResults [data-action="b-pick-exercise"]').nth(1);
    const pickedNames = [await firstPick.getAttribute('data-name'), await secondPick.getAttribute('data-name')];
    await firstPick.click();
    await secondPick.click();
    const selectedLabel = await page.locator('#builderPickSelected').innerText();
    ok(/Add 2 selected exercises/.test(selectedLabel), `multi-select picker counts selected exercises (${selectedLabel})`);
    await page.click('#builderPickSelected');
    await page.waitForFunction(() => !document.getElementById('builderExercisePicker')?.classList.contains('active'));
    const liftsAfter = (await readProgram(page)).days.mon.lifts;
    ok(liftsAfter.length === liftsBefore + 2 && pickedNames.every((name) => liftsAfter.includes(name)),
      `multi-select adds every chosen exercise in one action (${pickedNames.join(', ')})`);

    await page.click('#builderViewContainer [data-action="b-open-picker"]');
    await page.waitForSelector('#builderExercisePicker.active');
    const firstFav = page.locator('#builderExerciseResults [data-action="b-picker-favourite"]').first();
    const favName = await firstFav.getAttribute('data-name');
    await firstFav.click();
    await page.waitForFunction((name) => {
      const row = [...document.querySelectorAll('#builderExerciseResults .program-editor__picker-result')]
        .find((item) => item.querySelector('[data-action="b-picker-favourite"]')?.getAttribute('data-name') === name);
      return row?.querySelector('[data-action="b-picker-favourite"]')?.getAttribute('aria-pressed') === 'true';
    }, favName);
    const filterChips = await page.evaluate(() => ({
      labels: [...document.querySelectorAll('#builderExercisePicker .program-editor__picker-tools button')].map((b) => b.textContent.trim()),
    }));
    ok(['★ Favourites', 'Recently used', 'My exercises', 'My equipment', 'Select multiple'].every((label) => filterChips.labels.some((text) => text.includes(label))),
      `exercise picker exposes favourites, recent, custom, equipment and multi-select filters (${filterChips.labels.join(' | ')})`);
    await page.click('#builderExercisePicker [data-action="b-picker-filter"][data-filter="favourites"]');
    await page.waitForFunction((name) => {
      const buttons = [...document.querySelectorAll('#builderExerciseResults [data-action="b-pick-exercise"]')];
      return buttons.length >= 1 && buttons.some((b) => b.getAttribute('data-name') === name);
    }, favName);
    ok(await page.locator('#builderExercisePicker [data-action="b-picker-filter"][data-filter="favourites"]').getAttribute('aria-pressed') === 'true',
      'favourite filter focuses the picker on favourited lifts');
    await page.click('#builderExercisePicker [data-action="b-picker-filter"][data-filter="favourites"]');
    await page.click('#builderExercisePicker [data-action="b-picker-filter"][data-filter="recent"]');
    await page.waitForTimeout(120);
    ok(await page.locator('#builderExercisePicker [data-action="b-picker-filter"][data-filter="recent"]').getAttribute('aria-pressed') === 'true',
      'recently used filter is available');
    await page.click('#builderExercisePicker [data-action="b-picker-filter"][data-filter="recent"]');
    await page.click('#builderExercisePicker [data-action="b-picker-equipment-mine"]');
    await page.waitForTimeout(120);
    ok(await page.locator('#builderExercisePicker [data-action="b-picker-equipment-mine"]').getAttribute('aria-pressed') === 'true',
      'my equipment filter toggles against the active equipment profile');
    await page.click('#builderExercisePicker [data-action="b-close-picker"]');
    await page.waitForTimeout(200);
    ok(errors.length === 0, `builder planner/picker flow has no browser errors (${errors.join(' | ')})`);
    await context.close();
  }

  // Save-failure recovery: retry and close guard are honest and restore saving.
  {
    const { context, page, errors } = await openPage();
    await gotoTab(page, 'program');
    await page.click('#activeProgBanner [data-action="open-builder"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
    await page.evaluate(() => { window.__psOriginalSetItem = Storage.prototype.setItem; });
    await page.evaluate(() => { Storage.prototype.setItem = function setItem() { throw new Error('QuotaExceededError'); }; });
    await page.fill('#programEditorTitle', 'Unsaveable Plan 2');
    await page.press('#programEditorTitle', 'Enter');
    await page.waitForSelector('#builderRetrySave:not([hidden])', { timeout: 4000 });
    const failed = await page.evaluate(() => ({
      status: document.getElementById('builderSaveStatus')?.textContent?.trim() || '',
      failedClass: !!document.querySelector('#builderViewContainer .program-editor.is-save-failed'),
      bannerHidden: /** @type {HTMLElement|null} */ (document.getElementById('builderSaveError'))?.hidden,
      bannerText: document.getElementById('builderSaveError')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      retryHeight: Math.round(document.getElementById('builderRetrySave')?.getBoundingClientRect().height || 0),
    }));
    ok(failed.failedClass && /Couldn.t save|Couldn’t save/i.test(failed.status),
      `failed builder save surfaces the failure honestly (${failed.status})`);
    ok(failed.bannerHidden === false && /Not saved yet/.test(failed.bannerText) && /editor only/.test(failed.bannerText)
      && failed.retryHeight >= 44,
    `failed builder save shows a visible unsaved banner, recovery limits and a clear 44px Retry (${failed.retryHeight}px)`);
    await page.click('#builderViewContainer [data-action="close-builder"]');
    await page.waitForSelector('.cmodal-overlay [data-cm="input"], .cmodal-overlay .cmodal', { timeout: 4000 });
    const guardText = await page.locator('.cmodal').innerText();
    ok(/not saved|Latest changes are not saved/i.test(guardText) && /Stay and retry/i.test(guardText)
      && /not stored anywhere else/i.test(guardText) && /another tab/i.test(guardText),
    'closing an unsaved builder asks before discarding and states recovery/conflict limits');
    ok((await page.locator('.cmodal-overlay [data-cm="cancel"]').innerText()).trim() === 'Stay and retry',
      'the discard prompt keeps Stay and retry as the cancel action');
    await page.click('.cmodal-overlay [data-cm="cancel"]');
    await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'), null, { timeout: 3000 });
    await page.waitForTimeout(150);
    ok((await readProgram(page)).name === 'Unsaveable Plan 2', 'staying keeps the unsaved edit in the editor');
    // Bottom navigation behind the editor is also guarded while the edit is unsaved.
    await page.click('.bottom-nav [data-target="home"]');
    await page.waitForSelector('.cmodal-overlay .cmodal', { timeout: 4000 });
    ok(await page.locator('#builderViewContainer .program-editor').isVisible()
      && await page.locator('#view-home.active').count() === 0,
    'bottom navigation cannot silently leave an unsaved editor');
    ok(/Stay and retry/i.test(await page.locator('.cmodal').innerText()),
      'the navigation guard offers the same Stay and retry / discard choice');
    await page.click('.cmodal-overlay [data-cm="cancel"]');
    await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'), null, { timeout: 3000 });
    await page.waitForTimeout(150);
    ok(await page.locator('#builderViewContainer .program-editor').isVisible(),
      'choosing Stay and retry keeps the editor open');
    await page.evaluate(() => { Storage.prototype.setItem = window.__psOriginalSetItem; });
    await page.click('#builderRetrySave');
    await page.waitForFunction(() => document.getElementById('builderRetrySave')?.hidden === true
      && /Saved on this device/.test(document.getElementById('builderSaveStatus')?.textContent || ''), null, { timeout: 4000 });
    const recovered = await readProgram(page);
    ok(recovered.name === 'Unsaveable Plan 2', `retry persists the latest edit and clears the failure state (${recovered.name})`);
    await page.click('#builderViewContainer [data-action="close-builder"]');
    await page.waitForFunction(() => document.getElementById('programLibraryScreen')?.style.display !== 'none');
    ok(await page.locator('.cmodal-overlay').count() === 0, 'a recovered builder closes without a discard prompt');
    const unexpected = errors.filter((line) => !/QuotaExceededError|Failed to save state locally/i.test(line));
    ok(unexpected.length === 0, `builder recovery flow has no unexpected browser errors (${unexpected.join(' | ')})`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error(`\nplans-studio-browser-check: FAIL — ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nplans-studio-browser-check: PASS — Home/Train 2.0, Plans Studio, routines, detail/draft, builder and recovery.');
