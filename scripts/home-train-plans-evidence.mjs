// =============================================================================
// HOME/TRAIN 2.0 + PLANS STUDIO EVIDENCE CAPTURE
//
// Synthetic-only visual evidence for the Milestone A/B design surfaces. Every
// screenshot uses scripts/lib/synthetic-athlete.mjs (no real health data) and
// the real app/Playwright. Run after npm run precache:gen so offline captures
// use the current worker:
//   node scripts/home-train-plans-evidence.mjs
// Output: docs/design/home-train-plans-2/evidence/after/
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY, SYNTHETIC_CLOCK_MS,
  SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/design/home-train-plans-2/evidence/after');
await mkdir(OUT, { recursive: true });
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

function fixture({ theme = 'dark', withDraft = false, withBookmark = true } = {}) {
  const state = buildSyntheticAthleteState({ theme });
  state.routines = [
    {
      kind: 'routine', id: 'rtn_upper', name: 'Upper Body Express', category: 'gym', note: 'Bench, row, press superset.',
      createdAt: '2026-11-10T08:00:00Z', updatedAt: '2026-11-10T08:00:00Z',
      days: { mon: { title: 'Upper Body Express', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press', 'Cable Row', 'Lateral Raise'] } },
      prescriptions: { mon: {
        'Dumbbell Bench Press': { sets: 3, reps: '8-10', weight: 28, restSec: 90, targetRirMin: 1, targetRirMax: 2 },
        'Cable Row': { sets: 3, reps: 10, weight: 45, restSec: 75 },
        'Lateral Raise': { sets: 3, reps: 12, weight: 10, restSec: 60 },
      } },
    },
    {
      kind: 'routine', id: 'rtn_lower', name: 'Lower Body + Core', category: 'gym', note: '',
      createdAt: '2026-11-11T08:00:00Z', updatedAt: '2026-11-11T08:00:00Z',
      days: { mon: { title: 'Lower Body + Core', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'] } },
      prescriptions: { mon: { 'Back Squat': { sets: 4, reps: 5, weight: 100, restSec: 180 } } },
    },
  ];
  state.libraryFolders = [];
  state.hybridScore = { history: [{ date: SYNTHETIC_TODAY, score: 72, level: 3 }], xp: 620, lastRecordedDate: SYNTHETIC_TODAY };
  state.programLibrary.bookmarks = withBookmark ? ['hybrid_strength_5k'] : [];
  state.programLibrary.completions = [];
  if (withDraft) {
    state.customPrograms.push({
      id: 'prog_draft_evidence', name: 'Spring draft', totalWeeks: 6,
      weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4, 5, 6].map((w) => [String(w), { sets: 3, reps: 10, intensityLabel: '' }])),
      days: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] }])),
    });
  }
  return state;
}

function stateWithSession(theme, sessionState) {
  const state = fixture({ theme });
  const week = state.weeks[String(state.currentWeek || '5')];
  week.dates = { ...(week.dates || {}), mon: SYNTHETIC_TODAY };
  if (sessionState === 'in_progress') {
    week.sessionStatus = { ...(week.sessionStatus || {}), mon: 'in_progress' };
    const lifts = week.lifts?.mon || {};
    const first = Object.keys(lifts)[0];
    if (first && lifts[first]?.[0]) lifts[first][0] = { ...lifts[first][0], w: '80', r: '8', c: true };
  } else if (sessionState === 'completed') {
    week.sessionStatus = { ...(week.sessionStatus || {}), mon: 'finished' };
    week.sessionSummary = { ...(week.sessionSummary || {}), mon: { finishedAt: `${SYNTHETIC_TODAY}T10:15:00+11:00` } };
    const lifts = week.lifts?.mon || {};
    for (const [name, sets] of Object.entries(lifts)) {
      if (!Array.isArray(sets) || !sets.length) continue;
      lifts[name] = sets.map((set, index) => (index === 0 ? { ...set, w: '80', r: '8', c: true } : set));
    }
    week.gymStats = { ...(week.gymStats || {}), mon: { time: '48:00' } };
  } else if (sessionState === 'rest') {
    const index = state.customPrograms.findIndex((p) => p.id === state.activeProgramId);
    const program = index >= 0 ? state.customPrograms[index] : null;
    if (program?.days?.mon) {
      program.days.mon = { title: 'Rest Day', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] };
      if (program.prescriptions) delete program.prescriptions.mon;
    }
  } else if (sessionState === 'moved') {
    state.weekSchedule = { [SYNTHETIC_TODAY]: { mon: '2026-12-01' } };
  } else if (sessionState === 'new_user') {
    state.weeks = {};
    state.bodyWeightLog = [];
    state.wellnessLog = [];
  }
  return state;
}

const runtime = await resolveChromium({ required: true });
const browser = await runtime.chromium.launch({ headless: true, executablePath: runtime.executablePath });
const captured = [];

async function open(state, { width = 390, height = 844, theme = 'dark', clock = SYNTHETIC_CLOCK_MS, scale = 1 } = {}) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, clock);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  if (scale !== 1) {
    await context.addInitScript((s) => {
      document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${s * 100}%`; });
    }, scale);
  }
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeTodayCard .today-card', { timeout: 30000 });
  await page.waitForTimeout(260);
  return { context, page, errors };
}

async function shot(page, name, { fullPage = false } = {}) {
  await page.waitForTimeout(120);
  // Always keep a clean viewport capture (matches the before gallery). When a
  // full-page companion is requested, temporarily hide off-canvas modal roots,
  // action menus and fixed chrome: Chromium's fullPage capture expands fixed
  // transforms and would otherwise paint hidden bottom sheets into the image.
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  captured.push(name);
  if (!fullPage) return;
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.id = 'evidence-fullpage-style';
    style.textContent = 'body > :not(#app-root) { display: none !important; } #app-root .bottom-nav { display: none !important; }';
    document.head.appendChild(style);
  });
  await page.screenshot({ path: path.join(OUT, `${name}-full.png`), fullPage: true });
  captured.push(`${name}-full`);
  await page.evaluate(() => document.getElementById('evidence-fullpage-style')?.remove());
}

async function nav(page, target, selector) {
  await page.click(`.bottom-nav [data-target="${target}"]`);
  if (selector) await page.waitForSelector(selector, { timeout: 10000 });
  await page.waitForTimeout(320);
}

try {
  // ── Home 2.0 ──────────────────────────────────────────────────────────────
  for (const [width, height, theme, name, fullPage] of [
    [390, 844, 'dark', 'home-ready-390-dark', true],
    [390, 844, 'light', 'home-ready-390-light', true],
    [320, 844, 'dark', 'home-ready-320-dark', false],
    [360, 844, 'light', 'home-ready-360-light', false],
    [412, 844, 'dark', 'home-ready-412-dark', false],
    [768, 1024, 'light', 'home-ready-768-light', false],
    [1440, 1000, 'dark', 'home-ready-1440-dark', false],
  ]) {
    const { context, page, errors } = await open(fixture({ theme }), { width, height, theme });
    await shot(page, name, { fullPage });
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
  for (const [width, height, name] of [[390, 1000, 'home-ready-390-dark-200pct'], [320, 900, 'home-ready-320-dark-200pct']]) {
    const { context, page } = await open(fixture({ theme: 'dark' }), { width, height, theme: 'dark', scale: 2 });
    await shot(page, name);
    await context.close();
  }
  for (const [sessionState, name] of [
    ['in_progress', 'home-in-progress-390-dark'],
    ['completed', 'home-completed-390-dark'],
    ['rest', 'home-rest-390-dark'],
    ['moved', 'home-rescheduled-390-dark'],
    ['new_user', 'home-first-run-390-dark'],
  ]) {
    const { context, page } = await open(stateWithSession('dark', sessionState));
    await shot(page, name, { fullPage: sessionState === 'rest' });
    await context.close();
  }
  {
    // Missed planned days in the current week (Thursday clock, no logged dates).
    const state = fixture({ theme: 'dark' });
    const week = state.weeks['5'];
    week.dates = {}; week.sessionStatus = {}; week.lifts = {};
    const { context, page } = await open(state, { clock: Date.parse('2026-12-03T09:00:00+11:00') });
    await page.click('#homeWeekDays .home-week-day[data-home-date="2026-12-01"]').catch(() => {});
    await shot(page, 'home-missed-week-390-dark');
    await context.close();
  }
  {
    // Contextual load warning (canonical insight) and rest-timer cue.
    const { context, page } = await open(fixture({ theme: 'dark' }));
    await page.evaluate(async () => {
      const state = await import('./js/state.js');
      state.appState.loadMetrics = { atl: 135, ctl: 100 };
      (await import('./js/home.js')).renderHome();
    });
    await page.waitForTimeout(260);
    await shot(page, 'home-load-warning-390-dark');
    await context.close();
  }
  {
    const { context, page } = await open(stateWithSession('dark', 'in_progress'));
    await page.evaluate(() => {
      const now = Date.now();
      localStorage.setItem('hybrid_restTimer_v1', JSON.stringify({
        v: 1, lift: 'Barbell Bench Press', working: true, duration: 90, total: 90,
        paused: false, remaining: 90, endsAt: now + 90_000, savedAt: now,
      }));
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#homeTodayCard .today-card');
    await page.waitForTimeout(300);
    await shot(page, 'home-rest-pill-390-dark');
    await context.close();
  }
  {
    const { context, page } = await open(fixture({ theme: 'dark' }));
    await page.click('.home-customize-btn');
    await page.waitForSelector('#customizeSheet.active');
    await page.waitForTimeout(260);
    await shot(page, 'home-customize-390-dark');
    await context.close();
  }

  // ── Train 2.0 ─────────────────────────────────────────────────────────────
  for (const [width, height, theme, name, fullPage] of [
    [390, 844, 'dark', 'train-ready-390-dark', true],
    [390, 844, 'light', 'train-ready-390-light', true],
    [320, 844, 'dark', 'train-ready-320-dark', false],
    [412, 844, 'dark', 'train-ready-412-dark', false],
    [768, 1024, 'light', 'train-ready-768-light', false],
    [1440, 1000, 'dark', 'train-ready-1440-dark', false],
  ]) {
    const { context, page, errors } = await open(fixture({ theme }), { width, height, theme });
    await nav(page, 'workout', '#trainLanding .today-card');
    await shot(page, name, { fullPage });
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
  for (const [width, height, name] of [[390, 1000, 'train-ready-390-dark-200pct'], [320, 900, 'train-ready-320-dark-200pct']]) {
    const { context, page } = await open(fixture({ theme: 'dark' }), { width, height, theme: 'dark', scale: 2 });
    await nav(page, 'workout', '#trainLanding .today-card');
    await shot(page, name);
    await context.close();
  }
  for (const [sessionState, name] of [['in_progress', 'train-active-return-390-dark'], ['rest', 'train-rest-390-dark'], ['moved', 'train-rescheduled-390-dark']]) {
    const { context, page } = await open(stateWithSession('dark', sessionState));
    await nav(page, 'workout', '#trainLanding .today-card');
    await shot(page, name);
    await context.close();
  }
  {
    const { context, page } = await open(fixture({ theme: 'dark' }));
    await nav(page, 'workout', '#trainLanding .today-card');
    await page.click('#trainLanding .tl-more-ways [data-action="show-copy-workouts"]');
    await page.waitForSelector('#programWorkoutPicker.active');
    await page.waitForTimeout(260);
    await shot(page, 'train-copy-picker-390-dark');
    await context.close();
  }

  // ── Plans 2.0 / Programme Studio ──────────────────────────────────────────
  for (const [width, height, theme, name, fullPage] of [
    [390, 844, 'dark', 'plans-myplans-390-dark', true],
    [390, 844, 'light', 'plans-myplans-390-light', true],
    [320, 844, 'dark', 'plans-myplans-320-dark', false],
    [412, 844, 'dark', 'plans-myplans-412-dark', false],
    [768, 1024, 'light', 'plans-myplans-768-light', false],
    [1440, 1000, 'dark', 'plans-myplans-1440-dark', false],
  ]) {
    const { context, page, errors } = await open(fixture({ theme, withDraft: true }), { width, height, theme });
    await nav(page, 'program', '#plansHome');
    await shot(page, name, { fullPage });
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
  for (const [width, height, name] of [[390, 1000, 'plans-myplans-390-dark-200pct'], [320, 900, 'plans-myplans-320-dark-200pct']]) {
    const { context, page } = await open(fixture({ theme: 'dark', withDraft: true }), { width, height, theme: 'dark', scale: 2 });
    await nav(page, 'program', '#plansHome');
    await shot(page, name);
    await context.close();
  }
  // Discover / filters / compare
  for (const [width, height, theme, name, fullPage] of [
    [390, 844, 'dark', 'plans-discover-390-dark', true],
    [390, 844, 'light', 'plans-discover-390-light', true],
    [320, 844, 'dark', 'plans-discover-320-dark', false],
    [412, 844, 'dark', 'plans-discover-412-dark', false],
    [768, 1024, 'light', 'plans-discover-768-light', false],
    [1440, 1000, 'dark', 'plans-discover-1440-dark', false],
  ]) {
    const { context, page, errors } = await open(fixture({ theme, withDraft: true }), { width, height, theme });
    await nav(page, 'program', '#plansHome');
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
    await page.waitForSelector('#plansBrowseSearch');
    await page.waitForTimeout(300);
    await shot(page, name, { fullPage });
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
  {
    const { context, page } = await open(fixture({ theme: 'dark' }), { width: 390, height: 1000, scale: 2 });
    await nav(page, 'program', '#plansHome');
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
    await page.waitForSelector('#plansBrowseSearch');
    await page.waitForTimeout(320);
    await shot(page, 'plans-discover-390-dark-200pct');
    await context.close();
  }
  {
    const { context, page } = await open(fixture({ theme: 'dark' }));
    await nav(page, 'program', '#plansHome');
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
    await page.waitForSelector('#plansBrowseSearch');
    await page.waitForTimeout(260);
    await page.click('#plansBrowseScreen [data-action="open-plan-filters"]');
    await page.waitForSelector('#plansFilterSheet.active');
    await page.waitForTimeout(260);
    await shot(page, 'plans-filters-390-dark');
    await page.click('#plansFilterSheet [data-action="close-plan-filters"]');
    await page.waitForTimeout(200);
    await page.fill('#plansBrowseSearch', 'Wendler');
    await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('#browseResults .browse-row-wrap')];
      return rows.length > 0 && rows.length < 10;
    }, null, { timeout: 4000 });
    await page.click('#browseResults .browse-row-wrap [data-action="open-compare"]');
    await page.waitForSelector('#programCompareModal.active [data-action="compare-pick"]');
    await page.click('#programCompareModal [data-action="compare-pick"]');
    await page.waitForSelector('#programCompareModal .studio-compare');
    await page.waitForTimeout(260);
    await shot(page, 'plans-compare-390-dark');
    await page.click('#programCompareModal [data-action="compare-rebuild"], #programCompareModal [data-action="compare-reset"]').catch(() => {});
    await page.locator('#programCompareModal [data-action="close-compare"]:visible').first().click();
    await page.waitForTimeout(200);
    // Empty search state
    await page.fill('#plansBrowseSearch', 'zzzz-no-such-plan');
    await page.waitForTimeout(500);
    await shot(page, 'plans-discover-empty-390-dark');
    await context.close();
  }
  // Routines tab + menu
  for (const theme of ['dark', 'light']) {
    const { context, page } = await open(fixture({ theme }));
    await nav(page, 'program', '#plansHome');
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="routines"]');
    await page.waitForSelector('#progLibraryContent .routine-card');
    await page.waitForTimeout(260);
    await shot(page, `plans-routines-390-${theme}`, { fullPage: theme === 'dark' });
    if (theme === 'dark') {
      await page.click('#progLibraryContent .routine-card [data-action="open-routine-menu"]');
      await page.waitForSelector('.action-menu [data-action="favourite-routine"]');
      await page.waitForTimeout(160);
      await shot(page, 'plans-routine-menu-390-dark');
    }
    await context.close();
  }
  // Detail: active, projected, catalog + activation, draft
  {
    const { context, page } = await open(fixture({ theme: 'dark' }), { height: 1000 });
    await nav(page, 'program', '#plansHome');
    await page.click('#activeProgBanner [data-action="open-program-detail"]');
    await page.waitForSelector('#programDetailScreen .plan-head');
    await page.waitForTimeout(300);
    await shot(page, 'plans-detail-active-390-dark', { fullPage: true });
    await page.evaluate(() => document.querySelector('.studio-detail-projected')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(200);
    await shot(page, 'plans-detail-projected-390-dark');
    await context.close();
  }
  {
    const { context, page } = await open(fixture({ theme: 'light', withDraft: true }), { height: 900 });
    await nav(page, 'program', '#plansHome');
    await page.click('#progLibraryContent .plan-row[data-program-id="hybrid_strength_5k"] [data-action="open-program-detail"]');
    await page.waitForSelector('#programDetailScreen .plan-head');
    await page.waitForTimeout(260);
    await shot(page, 'plans-detail-catalog-390-light', { fullPage: true });
    await page.click('#programDetailScreen [data-action="make-active-from-detail"]');
    await page.waitForSelector('.actm-overlay .actm', { timeout: 4000 });
    await page.waitForTimeout(240);
    await shot(page, 'plans-activation-preflight-390-light');
    await page.click('.actm-overlay [data-act-cancel="1"]');
    await page.waitForFunction(() => !document.querySelector('.actm-overlay'));
    await page.click('.detail-back-btn');
    await page.waitForTimeout(220);
    await page.click('#progLibraryContent .plan-row[data-program-id="prog_draft_evidence"] [data-action="open-program-detail"]');
    await page.waitForSelector('#programDetailScreen .detail-draft-note');
    await page.waitForTimeout(220);
    await shot(page, 'plans-detail-draft-390-light', { fullPage: true });
    await context.close();
  }
  // Builder: planner, analysis, day editor, picker, progression, draft builder
  {
    const { context, page } = await open(fixture({ theme: 'dark' }), { height: 1000 });
    await nav(page, 'program', '#plansHome');
    await page.click('#activeProgBanner [data-action="open-builder"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
    await page.waitForTimeout(260);
    await shot(page, 'plans-builder-planner-390-dark', { fullPage: true });
    await page.evaluate(() => document.querySelector('#builderViewContainer .program-editor__analysis')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(180);
    await shot(page, 'plans-builder-analysis-390-dark');
    await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-card');
    await page.waitForTimeout(220);
    await shot(page, 'plans-builder-day-390-dark');
    await page.click('#builderViewContainer [data-action="b-open-picker"]');
    await page.waitForSelector('#builderExercisePicker.active');
    await page.fill('#builderExerciseSearch', 'Cable');
    await page.waitForTimeout(220);
    await page.click('#builderExercisePicker [data-action="b-picker-multi"]');
    await page.locator('#builderExerciseResults [data-action="b-pick-exercise"]').nth(0).click();
    await page.locator('#builderExerciseResults [data-action="b-pick-exercise"]').nth(1).click();
    await page.waitForTimeout(160);
    await shot(page, 'plans-builder-picker-multi-390-dark');
    await page.click('#builderExercisePicker [data-action="b-close-picker"]');
    await page.waitForTimeout(180);
    await page.click('#builderViewContainer [data-action="b-close-day"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
    await page.click('#builderViewContainer [data-action="b-section"][data-section="progression"]');
    await page.click('#builderViewContainer [data-action="b-prog-mode"][data-mode="advanced"]');
    await page.waitForTimeout(220);
    await page.evaluate(() => document.querySelector('#builderSection-progression')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(180);
    await shot(page, 'plans-builder-progression-390-dark');
    await context.close();
  }
  for (const theme of ['light', 'dark']) {
    const { context, page } = await open(fixture({ theme }), { height: 1000 });
    await nav(page, 'program', '#plansHome');
    await page.click('#activeProgBanner [data-action="open-builder"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
    await page.waitForTimeout(260);
    await shot(page, `plans-builder-planner-390-${theme}`);
    await context.close();
  }
  for (const [width, height, name] of [[320, 900, 'plans-builder-planner-320-dark'], [412, 900, 'plans-builder-planner-412-dark']]) {
    const { context, page } = await open(fixture({ theme: 'dark' }), { width, height });
    await nav(page, 'program', '#plansHome');
    await page.click('#activeProgBanner [data-action="open-builder"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
    await page.waitForTimeout(220);
    await shot(page, name);
    await context.close();
  }
  {
    const { context, page } = await open(fixture({ theme: 'dark', withDraft: true }), { height: 900 });
    await nav(page, 'program', '#plansHome');
    await page.click('#progLibraryContent .plan-row[data-program-id="prog_draft_evidence"] [data-action="open-program-detail"]');
    await page.waitForSelector('#programDetailScreen .detail-cta-btn');
    await page.click('#programDetailScreen .detail-cta-btn');
    await page.waitForSelector('#builderViewContainer .program-editor__draft-note');
    await page.waitForTimeout(240);
    await shot(page, 'plans-builder-draft-390-dark');
    await context.close();
  }

  // ── Offline (installed worker) ────────────────────────────────────────────
  {
    const { context, page } = await open(fixture({ theme: 'dark' }));
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 30000 }).catch(() => {});
    if (await page.evaluate(() => Boolean(navigator.serviceWorker?.controller))) {
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#homeTodayCard .today-card', { timeout: 30000 });
      await page.waitForTimeout(320);
      await shot(page, 'offline-home-390-dark');
      await nav(page, 'program', '#plansHome');
      await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
      await page.waitForSelector('#plansBrowseSearch', { timeout: 10000 });
      await page.waitForTimeout(280);
      await shot(page, 'offline-discover-390-dark');
    }
    await context.close();
  }
  // Keyboard focus visible on Home Today action.
  {
    const { context, page } = await open(fixture({ theme: 'dark' }));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(120);
    await shot(page, 'home-keyboard-focus-390-dark');
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(JSON.stringify({ out: OUT, count: captured.length, captures: captured }, null, 2));
