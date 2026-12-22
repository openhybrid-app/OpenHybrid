// =============================================================================
// DESIGN REVIEW EVIDENCE CAPTURE — realistic synthetic fixtures, before/after
//
// Owner design review (20 Dec 2026): captures Home/Train/Plans Studio surfaces
// with realistic synthetic workout/programme names, genuine populated mid-week
// history and Monday-zero/rest/active/completed states. Output is selected with
// --out=<directory> so the same script captures the baseline (before) and final
// (after) candidates. Synthetic fixtures only; no real athlete data.
//
//   node scripts/design-review-evidence.mjs --out=docs/design/home-train-plans-2/evidence/design-review/after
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
const OUT_ARG = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = path.resolve(ROOT, OUT_ARG ? OUT_ARG.slice('--out='.length) : 'docs/design/home-train-plans-2/evidence/design-review/after');
const MATRIX = process.argv.includes('--matrix');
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

const MIDWEEK_CLOCK = Date.parse('2026-12-03T09:00:00+11:00'); // Thursday
const REST_CLOCK = Date.parse('2026-12-02T09:00:00+11:00'); // Wednesday
const MONDAY_CLOCK = SYNTHETIC_CLOCK_MS;

function clone(value) { return JSON.parse(JSON.stringify(value)); }

function makeDays(trainingDays, titleFor, runFor = {}) {
  const rest = { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] };
  const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((key) => [key, { ...rest }]));
  const layouts = {
    full: [['Barbell Bench Press', 'Barbell Row', 'Overhead Press'], ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'], ['Incline Dumbbell Press', 'Lateral Raise', 'Cable Triceps Pushdown'], ['Back Squat', 'Barbell Bench Press', 'Barbell Row'], ['Romanian Deadlift', 'Overhead Press', 'Cable Triceps Pushdown']],
    upper_lower: [['Barbell Bench Press', 'Barbell Row', 'Overhead Press'], ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'], ['Incline Dumbbell Press', 'Lateral Raise', 'Cable Triceps Pushdown'], ['Back Squat', 'Barbell Row', 'Romanian Deadlift']],
    ppl: [['Barbell Bench Press', 'Overhead Press', 'Cable Triceps Pushdown'], ['Barbell Row', 'Lateral Raise', 'Incline Dumbbell Press'], ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'], ['Barbell Bench Press', 'Barbell Row', 'Overhead Press'], ['Back Squat', 'Lateral Raise', 'Cable Triceps Pushdown']],
  };
  trainingDays.forEach((day, index) => {
    const liftSet = layouts.full[index % layouts.full.length];
    days[day] = {
      title: titleFor(day, index), badge: 'Training', color: 'var(--accent-blue)', desc: 'Synthetic programme day',
      runs: runFor[day] || 'Rest', lifts: [...liftSet],
    };
  });
  return days;
}

function makeCustomProgram({ id, name, totalWeeks = 8, days, imported = false, archived = false, focus = 'Strength and conditioning', category = 'general_fitness' }) {
  const prescriptions = {};
  for (const [day, blueprint] of Object.entries(days)) {
    if (!Array.isArray(blueprint.lifts) || !blueprint.lifts.length) continue;
    prescriptions[day] = {};
    for (const lift of blueprint.lifts) {
      prescriptions[day][lift] = { sets: 3, reps: 8, restSec: 90, targetRirMin: 2, targetRirMax: 3 };
    }
  }
  return {
    id, name, totalWeeks, category, difficulty: 'intermediate', sessionsPerWeek: Object.values(days).filter((d) => d.lifts.length || (d.runs && !/^rest$/i.test(d.runs))).length,
    dossier: { focus, creator: 'Synthetic fixture' },
    progressionStyle: 'double',
    days,
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: totalWeeks }, (_, index) => [String(index + 1), {
      sets: 3, reps: 8, intensityLabel: index < 2 ? 'Base' : index < totalWeeks - 1 ? 'Build' : 'Peak',
    }])),
    prescriptions,
    ...(imported ? { importedAt: '2026-11-20T08:00:00Z', source: 'imported' } : {}),
    ...(archived ? { archived: true } : {}),
  };
}

function prepareRealisticProgram(state, theme) {
  const program = state.customPrograms.find((p) => p.id === state.activeProgramId);
  program.name = 'Hybrid Strength & Conditioning';
  program.dossier = { ...(program.dossier || {}), focus: 'Hybrid strength and conditioning', creator: 'Synthetic fixture' };
  program.days.mon = { ...program.days.mon, title: 'Upper A – Chest & Back', badge: 'Upper', runs: 'Rest' };
  program.days.tue = { ...program.days.tue, title: 'Lower B – Posterior Chain', badge: 'Lower', runs: 'Easy aerobic run · 5 km' };
  program.days.wed = { ...program.days.wed, title: 'Recovery', badge: 'Rest', runs: 'Rest' };
  program.days.thu = { ...program.days.thu, title: 'Push Pull Legs', badge: 'Strength', runs: 'Easy run · 6 km' };
  program.days.fri = { ...program.days.fri, title: 'Recovery', badge: 'Rest', runs: 'Rest' };
  program.days.sat = { ...program.days.sat, title: 'Long Run', badge: 'Run', runs: 'Long run · 12 km' };
  program.days.sun = { ...program.days.sun, title: 'Rest', badge: 'Rest', runs: 'Rest' };
  const saved = [
    makeCustomProgram({
      id: 'prog_push_pull_legs', name: 'Push Pull Legs', totalWeeks: 10,
      days: makeDays(['mon', 'tue', 'wed', 'thu', 'fri'], (_, index) => ['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B'][index]),
      focus: 'Hypertrophy · 5-day split',
    }),
    makeCustomProgram({
      id: 'prog_upper_lower', name: 'Upper / Lower', totalWeeks: 8,
      days: makeDays(['mon', 'tue', 'thu', 'sat'], (_, index) => ['Upper A', 'Lower A', 'Upper B', 'Lower B'][index]),
      focus: 'Strength · 4-day split',
    }),
    makeCustomProgram({
      id: 'prog_three_day_full', name: 'Three-Day Full Body', totalWeeks: 6,
      days: makeDays(['mon', 'wed', 'fri'], () => 'Full Body'),
      focus: 'General strength · 3 days',
    }),
    makeCustomProgram({
      id: 'prog_f45_imported', name: 'F45 Hollywood Conditioning', totalWeeks: 4, imported: true,
      days: makeDays(['mon', 'wed', 'sat'], () => 'F45 Hollywood', { mon: 'Conditioning · 45 min', wed: 'Conditioning · 45 min', sat: 'Conditioning · 45 min' }),
      focus: 'Functional conditioning', category: 'hybrid',
    }),
    makeCustomProgram({
      id: 'prog_draft_upper_lower', name: 'Upper / Lower Draft', totalWeeks: 6,
      days: makeDays([], () => 'Rest'),
      focus: 'Draft · 4-day split',
    }),
    makeCustomProgram({
      id: 'prog_archived_strength', name: 'Old Strength Block', totalWeeks: 6, archived: true,
      days: makeDays(['mon', 'thu'], (_, index) => index === 0 ? 'Upper A' : 'Lower A'),
      focus: 'Strength',
    }),
  ];
  state.customPrograms.push(...saved);
  state.programLibrary.bookmarks = ['hybrid_strength_5k'];
  state.programLibrary.completions = [];
  state.routines = [
    {
      kind: 'routine', id: 'rtn_upper_a', name: 'Upper A – Chest & Back', category: 'gym', favourite: true,
      note: 'Pause bench; control the row.', createdAt: '2026-11-10T08:00:00Z', updatedAt: '2026-11-10T08:00:00Z',
      days: { mon: { title: 'Upper A – Chest & Back', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Barbell Bench Press', 'Barbell Row', 'Overhead Press'] } },
      prescriptions: { mon: {
        'Barbell Bench Press': { sets: 4, reps: 5, weight: 82.5, restSec: 180 },
        'Barbell Row': { sets: 3, reps: 8, weight: 72.5, restSec: 120 },
        'Overhead Press': { sets: 3, reps: 5, weight: 47.5, restSec: 120 },
      } },
    },
    {
      kind: 'routine', id: 'rtn_f45_hollywood', name: 'F45 Hollywood Conditioning', category: 'gym', note: '',
      createdAt: '2026-11-11T08:00:00Z', updatedAt: '2026-11-11T08:00:00Z',
      days: { mon: { title: 'F45 Hollywood Conditioning', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Conditioning · 45 min', lifts: [] } },
      prescriptions: { mon: {} },
    },
    {
      kind: 'routine', id: 'rtn_lower_b', name: 'Lower B – Posterior Chain', category: 'gym', note: '',
      createdAt: '2026-11-12T08:00:00Z', updatedAt: '2026-11-12T08:00:00Z',
      days: { mon: { title: 'Lower B – Posterior Chain', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'] } },
      prescriptions: { mon: { 'Back Squat': { sets: 4, reps: 5, weight: 102.5, restSec: 180 } } },
    },
  ];
  state.libraryFolders = [];
  state.settings.name = 'Synthetic Athlete';
  state.settings.theme = theme;
  return program;
}

function addRunSession(week, day, date, { dist, time, sessionId, type = 'run', name = '' }) {
  week.runSessions ||= {};
  const existing = Array.isArray(week.runSessions[day]) ? week.runSessions[day] : [];
  week.runSessions[day] = [...existing, {
    sessionId, source: 'manual', type, ...(name ? { name } : {}), localDate: date, dist: String(dist), time, rpe: '6',
  }];
}

function baseFixture(theme = 'dark') {
  const state = buildSyntheticAthleteState({ theme });
  delete state.hybridScore;
  prepareRealisticProgram(state, theme);
  return state;
}

function midweekFixture(theme = 'dark', { currentWeek = 'ready' } = {}) {
  const state = baseFixture(theme);
  const program = state.customPrograms.find((p) => p.id === state.activeProgramId);
  const weeks = state.weeks;
  const week4 = weeks['4'];
  const week5 = weeks['5'];
  // Previous-week same-point fixture: Mon/Tue completed + Tuesday easy run.
  for (const key of ['thu', 'sat']) {
    if (week4.dates) delete week4.dates[key];
    if (week4.lifts) delete week4.lifts[key];
    if (week4.liftOrder) delete week4.liftOrder[key];
    if (week4.sessionStatus) delete week4.sessionStatus[key];
    if (week4.sessionSummary) delete week4.sessionSummary[key];
    if (week4.gymStats) delete week4.gymStats[key];
    if (week4.runSessions) delete week4.runSessions[key];
    if (week4.runs) delete week4.runs[key];
  }
  addRunSession(week4, 'tue', '2026-11-24', { dist: 4.8, time: '28:00', sessionId: 'synth-run-4-tue' });
  week4.sessionStatus.tue = 'finished';

  // Current week: Mon/Tue completed from the prior week's progressed loads.
  const liftOrder = week5.liftOrder || {};
  const lifts = {};
  for (const day of ['mon', 'tue']) {
    const source = week4.lifts?.[day] || {};
    lifts[day] = Object.fromEntries(Object.entries(source).map(([name, sets]) => [
      name,
      (Array.isArray(sets) ? sets : []).map((set) => ({ ...set, w: String((Number(set.w) || 0) + 2.5) })),
    ]));
  }
  lifts.thu = clone(week5.lifts?.thu || {});
  week5.lifts = lifts;
  week5.liftOrder = {
    mon: liftOrder.mon || Object.keys(lifts.mon || {}),
    tue: liftOrder.tue || Object.keys(lifts.tue || {}),
    thu: liftOrder.thu || Object.keys(lifts.thu || {}),
  };
  week5.dates = { mon: '2026-11-30', tue: '2026-12-01' };
  week5.sessionStatus = { mon: 'finished', tue: 'finished' };
  week5.sessionSummary = {
    mon: clone(week4.sessionSummary?.mon || { plannedSets: 10, completedSets: 10, adherencePct: 100, runLogged: false, finishedAt: '2026-11-30T08:40:00+11:00' }),
    tue: clone(week4.sessionSummary?.tue || { plannedSets: 10, completedSets: 10, adherencePct: 100, runLogged: false, finishedAt: '2026-12-01T08:50:00+11:00' }),
  };
  week5.sessionSummary.mon.finishedAt = '2026-11-30T08:40:00+11:00';
  week5.sessionSummary.tue.finishedAt = '2026-12-01T08:50:00+11:00';
  week5.sessionSummary.tue.runLogged = true;
  week5.sessionSummary.tue.plannedRun = true;
  week5.gymStats = {
    mon: { ...(clone(week4.gymStats?.mon || {})), time: '54:00' },
    tue: { ...(clone(week4.gymStats?.tue || {})), time: '61:00' },
  };
  week5.gymRpe = { mon: '7', tue: '7.5' };
  week5.notes = { mon: 'Synthetic upper session.', tue: 'Synthetic lower session.' };
  addRunSession(week5, 'tue', '2026-12-01', { dist: 5.0, time: '27:00', sessionId: 'synth-run-5-tue' });

  if (currentWeek === 'active') {
    const firstLift = Object.keys(week5.lifts.thu || {})[0];
    if (firstLift) {
      if (!Array.isArray(week5.lifts.thu[firstLift]) || !week5.lifts.thu[firstLift].length) week5.lifts.thu[firstLift] = [{ r: '' }];
      week5.lifts.thu[firstLift][0] = { ...week5.lifts.thu[firstLift][0], w: '30', r: '10', c: true, tr: '10' };
    }
    week5.dates.thu = '2026-12-03';
    week5.sessionStatus.thu = 'in_progress';
  } else if (currentWeek === 'completed') {
    // Copy week 3 Thursday's completed Push + easy run onto today.
    const week3 = weeks['3'];
    week5.lifts.thu = Object.fromEntries(Object.entries(clone(week3.lifts?.thu || {})).map(([name, sets]) => [
      name, (Array.isArray(sets) ? sets : []).map((set) => ({ ...set, w: String((Number(set.w) || 0) + 2.5) })),
    ]));
    week5.liftOrder.thu = Object.keys(week5.lifts.thu);
    week5.dates.thu = '2026-12-03';
    week5.sessionStatus.thu = 'finished';
    week5.sessionSummary.thu = { ...(clone(week3.sessionSummary?.thu || {})), finishedAt: '2026-12-03T10:15:00+11:00', runLogged: true, plannedRun: true };
    week5.gymStats.thu = { ...(clone(week3.gymStats?.thu || {})), time: '52:00' };
    week5.gymRpe.thu = '7';
    week5.runSessions ||= {};
    const runs = clone(week3.runSessions?.thu || []);
    if (runs.length) {
      runs[0] = { ...runs[0], sessionId: 'synth-run-5-thu', localDate: '2026-12-03', rpe: '6' };
      week5.runSessions.thu = runs;
    } else {
      addRunSession(week5, 'thu', '2026-12-03', { dist: 6.0, time: '31:20', sessionId: 'synth-run-5-thu' });
    }
  }
  week5.weekStart = '2026-11-30';
  week5.activationId = state.activeActivationId;
  week5.programId = state.activeProgramId;
  week4.weekStart = '2026-11-23';
  week4.activationId = state.activeActivationId;
  week4.programId = state.activeProgramId;
  return state;
}

function mondayZeroFixture(theme = 'dark') {
  return baseFixture(theme);
}

const runtime = await resolveChromium({ required: true });
const browser = await runtime.chromium.launch({ headless: true, executablePath: runtime.executablePath });
const captured = [];

async function open(state, { width = 390, height = 844, theme = 'dark', clock = MIDWEEK_CLOCK, scale = 1 } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, clock);
  if (scale !== 1) {
    await context.addInitScript((s) => {
      document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${s * 100}%`; });
    }, scale);
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeTodayCard .today-card', { timeout: 30000 });
  await page.waitForTimeout(240);
  // Evidence captures need the settled page, not an app-level milestone
  // celebration queued by the synthetic score history. Remove that overlay and
  // any transient confetti canvas, and reset scroll after any alert dismissal.
  for (let i = 0; i < 3; i += 1) {
    await page.evaluate(() => {
      document.querySelectorAll('.celebration-overlay, .celebration-canvas').forEach((el) => el.remove());
    });
    await page.waitForTimeout(180);
  }
  const alertVisible = await page.locator('#homeOvertrainingCard').isVisible().catch(() => false);
  if (alertVisible) {
    const summary = page.locator('#homeOvertrainingCard summary');
    if (await summary.count()) { await summary.click().catch(() => {}); await page.waitForTimeout(80); }
    const ack = page.locator('#homeOvertrainingCard [data-action="ack-overtraining"]');
    if (await ack.count()) { await ack.click().catch(() => {}); await page.waitForTimeout(160); }
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  return { context, page, errors };
}

async function shot(page, name, { fullPage = false } = {}) {
  await page.waitForTimeout(140);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  captured.push(name);
  if (fullPage) {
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
}

async function nav(page, target, selector) {
  await page.click(`.bottom-nav [data-target="${target}"]`);
  if (selector) await page.waitForSelector(selector, { timeout: 10000 });
  await page.waitForTimeout(300);
}

async function openPlans(page) {
  await nav(page, 'program', '#plansHome');
  await page.waitForFunction(() => document.getElementById('plansHome')?.style.display !== 'none', null, { timeout: 8000 });
}

async function openDiscover(page) {
  await openPlans(page);
  await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
  await page.waitForSelector('#plansBrowseSearch', { timeout: 8000 });
  await page.waitForTimeout(280);
}

async function openBuilder(page) {
  await openPlans(page);
  await page.click('#activeProgBanner [data-action="open-builder"]');
  await page.waitForSelector('#builderViewContainer .program-editor__day-tile', { timeout: 10000 });
  await page.waitForTimeout(260);
}

async function openAnalysis(page) {
  const analysisSection = page.locator('#builderViewContainer [data-action="b-section"][data-section="analysis"]');
  if (await analysisSection.count()) {
    await analysisSection.first().click();
    await page.waitForSelector('#builderSection-analysis', { timeout: 5000 });
    await page.waitForTimeout(220);
  } else {
    await page.evaluate(() => document.querySelector('#builderViewContainer .program-editor__analysis')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(200);
  }
}

async function prepForTrain(page) {
  await nav(page, 'workout', '#trainLanding .today-card');
  await page.waitForTimeout(200);
  const details = page.locator('#trainLanding .tl-prep-details');
  if (await details.count()) {
    const isOpen = await details.first().evaluate((el) => el.open);
    if (!isOpen) await details.first().locator('summary').click();
  }
  await page.waitForTimeout(180);
}

async function captureHomeMatrix() {
  const states = [
    ['home-midweek', () => midweekFixture('dark'), MIDWEEK_CLOCK],
    ['home-monday-zero', () => mondayZeroFixture('dark'), MONDAY_CLOCK],
    ['home-rest', () => midweekFixture('dark'), REST_CLOCK],
    ['home-active', () => midweekFixture('dark', { currentWeek: 'active' }), MIDWEEK_CLOCK],
    ['home-completed', () => midweekFixture('dark', { currentWeek: 'completed' }), MIDWEEK_CLOCK],
  ];
  for (const [base, stateFn, clock] of states) {
    {
      const { context, page, errors } = await open(stateFn(), { clock });
      await shot(page, `${base}-390-dark`, { fullPage: ['home-midweek', 'home-rest'].includes(base) });
      if (errors.length) console.error(`ERROR ${base} dark: ${errors.join(' | ')}`);
      await context.close();
    }
    {
      const { context, page, errors } = await open(stateFn(), { theme: 'light', clock });
      await shot(page, `${base}-390-light`);
      if (errors.length) console.error(`ERROR ${base} light: ${errors.join(' | ')}`);
      await context.close();
    }
  }
  for (const [width, height, theme, name] of [
    [320, 844, 'dark', 'home-midweek-320-dark'],
    [360, 844, 'dark', 'home-midweek-360-dark'],
    [412, 844, 'dark', 'home-midweek-412-dark'],
    [1440, 1000, 'dark', 'home-midweek-1440-dark'],
  ]) {
    const { context, page } = await open(midweekFixture(theme), { width, height, theme, clock: MIDWEEK_CLOCK });
    await shot(page, name);
    await context.close();
  }
  for (const [width, height, name] of [[390, 1000, 'home-midweek-390-dark-200pct'], [320, 900, 'home-monday-zero-320-dark-200pct']]) {
    const fixture = name.includes('monday') ? mondayZeroFixture('dark') : midweekFixture('dark');
    const clock = name.includes('monday') ? MONDAY_CLOCK : MIDWEEK_CLOCK;
    const { context, page } = await open(fixture, { width, height, theme: 'dark', clock, scale: 2 });
    await shot(page, name);
    await context.close();
  }
}

async function captureTrain() {
  for (const [width, height, theme, name, scale] of [
    [390, 844, 'dark', 'train-preparation-390-dark', 1],
    [390, 844, 'light', 'train-preparation-390-light', 1],
    [320, 844, 'dark', 'train-preparation-320-dark', 1],
    [412, 844, 'dark', 'train-preparation-412-dark', 1],
    [390, 1000, 'dark', 'train-preparation-390-dark-200pct', 2],
  ]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, scale, clock: MIDWEEK_CLOCK });
    await prepForTrain(page);
    await shot(page, name, { fullPage: width === 390 && theme === 'dark' && scale === 1 });
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
}

async function captureMyPlans() {
  for (const [width, height, theme, name, scale, fullPage] of [
    [390, 844, 'dark', 'my-plans-390-dark', 1, true],
    [390, 844, 'light', 'my-plans-390-light', 1, false],
    [320, 844, 'dark', 'my-plans-320-dark', 1, false],
    [360, 844, 'dark', 'my-plans-360-dark', 1, false],
    [412, 844, 'dark', 'my-plans-412-dark', 1, false],
    [1440, 1000, 'dark', 'my-plans-1440-dark', 1, false],
    [390, 1000, 'dark', 'my-plans-390-dark-200pct', 2, false],
    [320, 900, 'dark', 'my-plans-320-dark-200pct', 2, false],
  ]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, scale, clock: MIDWEEK_CLOCK });
    await openPlans(page);
    await shot(page, name, { fullPage });
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
}

async function captureDiscover() {
  for (const [width, height, theme, name, scale, fullPage] of [
    [390, 844, 'dark', 'discover-390-dark', 1, false],
    [390, 844, 'light', 'discover-390-light', 1, false],
    [320, 844, 'dark', 'discover-320-dark', 1, false],
    [360, 844, 'dark', 'discover-360-dark', 1, false],
    [412, 844, 'dark', 'discover-412-dark', 1, false],
    [1440, 1000, 'dark', 'discover-1440-dark', 1, false],
    [390, 1000, 'dark', 'discover-390-dark-200pct', 2, false],
  ]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, scale, clock: MIDWEEK_CLOCK });
    await openDiscover(page);
    await shot(page, name, { fullPage });
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
  // Results with an active filter + selection summary; scroll into the list.
  {
    const { context, page } = await open(midweekFixture('dark'), { width: 390, height: 844 });
    await openDiscover(page);
    await page.evaluate(() => document.querySelector('#browseResults')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(180);
    await shot(page, 'discover-results-390-dark');
    await page.click('#plansBrowseScreen [data-action="open-plan-filters"]');
    await page.waitForSelector('#plansFilterSheet.active');
    await page.waitForTimeout(220);
    await shot(page, 'discover-filters-390-dark');
    await context.close();
  }
  // Filters applied: removable selection chips plus narrowed results summary.
  {
    const { context, page } = await open(midweekFixture('dark'), { width: 390, height: 844 });
    await openDiscover(page);
    await page.click('#plansBrowseScreen [data-action="open-plan-filters"]');
    await page.waitForSelector('#plansFilterSheet.active');
    await page.click('#plansFilterSheet [data-action="browse-facet"][data-facet="goal"][data-value="strength"]');
    await page.click('#plansFilterSheet [data-action="browse-facet"][data-facet="days"][data-value="4"]');
    await page.click('#plansFilterSheet .plans-filter-done');
    await page.waitForFunction(() => !document.getElementById('plansFilterSheet')?.classList.contains('active'));
    await page.evaluate(() => document.getElementById('browseSummary')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(220);
    await shot(page, 'discover-filtered-chips-390-dark');
    await context.close();
  }
  // Discover header Compare opens a two-step A/B picker.
  {
    const { context, page } = await open(midweekFixture('dark'), { width: 390, height: 844 });
    await openDiscover(page);
    await page.click('#plansBrowseScreen [data-action="open-compare-picker"]');
    await page.waitForSelector('#programCompareModal.active .studio-compare-option', { timeout: 5000 });
    await page.waitForTimeout(220);
    await shot(page, 'discover-compare-picker-390-dark');
    await context.close();
  }
}

async function captureCompare() {
  for (const [width, height, theme, name] of [[390, 844, 'dark', 'compare-390-dark'], [390, 844, 'light', 'compare-390-light'], [320, 844, 'dark', 'compare-320-dark']]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, clock: MIDWEEK_CLOCK });
    await openDiscover(page);
    await page.fill('#plansBrowseSearch', 'Wendler');
    await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('#browseResults .browse-row-wrap')];
      return rows.length > 0 && rows.length < 10;
    }, null, { timeout: 5000 });
    await page.click('#browseResults .browse-row-wrap [data-action="open-compare"]');
    await page.waitForSelector('#programCompareModal.active [data-action="compare-pick"]', { timeout: 5000 });
    await page.click('#programCompareModal [data-action="compare-pick"]');
    await page.waitForSelector('#programCompareModal .studio-compare', { timeout: 5000 });
    await page.waitForTimeout(240);
    await shot(page, name);
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
}

async function captureDetail() {
  for (const [width, height, theme, name] of [[390, 844, 'dark', 'detail-390-dark'], [390, 844, 'light', 'detail-390-light'], [320, 844, 'dark', 'detail-320-dark']]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, clock: MIDWEEK_CLOCK });
    await openPlans(page);
    await page.click('#activeProgBanner [data-action="open-program-detail"]');
    await page.waitForSelector('#programDetailScreen .plan-head', { timeout: 8000 });
    await page.waitForTimeout(260);
    await shot(page, name);
    if (theme === 'dark' && width === 390) {
      await page.evaluate(() => document.querySelector('.studio-detail-projected')?.scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(180);
      await shot(page, 'detail-projected-390-dark');
    }
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
}

async function captureBuilder() {
  for (const [width, height, theme, name, scale] of [
    [390, 844, 'dark', 'planner-390-dark', 1],
    [390, 844, 'light', 'planner-390-light', 1],
    [320, 844, 'dark', 'planner-320-dark', 1],
    [360, 844, 'dark', 'planner-360-dark', 1],
    [412, 844, 'dark', 'planner-412-dark', 1],
    [1440, 1000, 'dark', 'planner-1440-dark', 1],
    [390, 1000, 'dark', 'planner-390-dark-200pct', 2],
    [320, 900, 'dark', 'planner-320-dark-200pct', 2],
  ]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, scale, clock: MIDWEEK_CLOCK });
    await openBuilder(page);
    await shot(page, name, { fullPage: width === 390 && theme === 'dark' && scale === 1 });
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
  // Progression: Simple default with block impact summary.
  {
    const { context, page, errors } = await open(midweekFixture('dark'), { width: 390, height: 844, theme: 'dark', clock: MIDWEEK_CLOCK });
    await openBuilder(page);
    await page.click('#builderViewContainer [data-action="b-section"][data-section="progression"]');
    await page.waitForSelector('#builderSection-progression');
    await page.waitForTimeout(220);
    await shot(page, 'progression-simple-390-dark');
    if (errors.length) console.error(`ERROR progression-simple: ${errors.join(' | ')}`);
    await context.close();
  }
  // Progression: advanced weekly targets.
  for (const [width, height, theme, name] of [[390, 844, 'dark', 'progression-390-dark'], [390, 844, 'light', 'progression-390-light'], [320, 844, 'dark', 'progression-320-dark']]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, clock: MIDWEEK_CLOCK });
    await openBuilder(page);
    await page.click('#builderViewContainer [data-action="b-section"][data-section="progression"]');
    await page.waitForTimeout(220);
    await page.click('#builderViewContainer [data-action="b-prog-mode"][data-mode="advanced"]');
    await page.waitForTimeout(220);
    await page.evaluate(() => document.querySelector('#builderSection-progression, #builderFold-progression')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(180);
    await shot(page, name);
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
  // Copy-forward preview/confirmation modal (shows changed weeks and preserved completed weeks).
  {
    const { context, page, errors } = await open(midweekFixture('dark'), { width: 390, height: 844, theme: 'dark', clock: MIDWEEK_CLOCK });
    await openBuilder(page);
    await page.click('#builderViewContainer [data-action="b-section"][data-section="progression"]');
    await page.waitForSelector('#builderSection-progression');
    await page.click('#builderViewContainer [data-action="b-prog-mode"][data-mode="advanced"]');
    await page.waitForSelector('#builderViewContainer .program-editor__week');
    await page.click('#builderViewContainer [data-action="b-copy-week-forward"][data-wk="1"]');
    await page.waitForSelector('.cmodal-overlay .cmodal', { timeout: 5000 });
    await page.waitForTimeout(220);
    await shot(page, 'progression-copy-preview-390-dark');
    if (errors.length) console.error(`ERROR progression-copy-preview: ${errors.join(' | ')}`);
    await context.close();
  }
  // Live analysis.
  for (const [width, height, theme, name, scale] of [
    [390, 844, 'dark', 'analysis-390-dark', 1],
    [390, 844, 'light', 'analysis-390-light', 1],
    [320, 844, 'dark', 'analysis-320-dark', 1],
    [390, 1000, 'dark', 'analysis-390-dark-200pct', 2],
  ]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, scale, clock: MIDWEEK_CLOCK });
    await openBuilder(page);
    await openAnalysis(page);
    await shot(page, name);
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
}

async function captureRoutines() {
  for (const [width, height, theme, name] of [[390, 844, 'dark', 'routines-390-dark'], [390, 844, 'light', 'routines-390-light'], [320, 844, 'dark', 'routines-320-dark']]) {
    const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, clock: MIDWEEK_CLOCK });
    await openPlans(page);
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="routines"]');
    await page.waitForSelector('#progLibraryContent .routine-card', { timeout: 8000 });
    await page.waitForTimeout(240);
    await shot(page, name);
    if (theme === 'dark' && width === 390) {
      await page.click('#progLibraryContent .routine-card [data-action="open-routine-menu"]');
      await page.waitForSelector('.action-menu [data-action="favourite-routine"]', { timeout: 4000 });
      await page.waitForTimeout(160);
      await shot(page, 'routines-menu-390-dark');
    }
    if (errors.length) console.error(`ERROR ${name}: ${errors.join(' | ')}`);
    await context.close();
  }
}

async function captureDraftRecovery() {
  for (const [theme, name] of [['dark', 'draft-recovery-390-dark'], ['light', 'draft-recovery-390-light']]) {
    const { context, page } = await open(midweekFixture(theme), { width: 390, height: 844, theme, clock: MIDWEEK_CLOCK });
    await openBuilder(page);
    await page.evaluate(() => { window.__drOriginalSetItem = Storage.prototype.setItem; });
    await page.evaluate(() => { Storage.prototype.setItem = function setItem() { throw new Error('QuotaExceededError'); }; });
    const title = page.locator('#programEditorTitle');
    await title.fill('Hybrid Strength & Conditioning — revised');
    await title.press('Enter');
    await page.waitForSelector('#builderRetrySave:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      document.getElementById('sysToast')?.classList.remove('show');
      window.scrollTo(0, 0);
    });
    await shot(page, name);
    if (theme === 'dark') {
      await page.click('#builderViewContainer [data-action="close-builder"]');
      await page.waitForSelector('.cmodal-overlay .cmodal', { timeout: 4000 });
      await page.waitForTimeout(160);
      await shot(page, 'draft-recovery-guard-390-dark');
    }
    await context.close();
  }
}


async function captureAcceptanceMatrix() {
  for (const width of [320, 390, 412]) {
    for (const theme of ['light', 'dark']) {
      for (const scale of [1, 2]) {
        const height = scale === 2 ? 1200 : 900;
        const tag = `${width}-${theme}${scale === 2 ? '-200pct' : ''}`;
        const { context, page, errors } = await open(midweekFixture(theme), { width, height, theme, scale, clock: MIDWEEK_CLOCK });
        const measure = async (name) => {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(140);
          const overflow = await page.evaluate(() => ({
            sw: document.documentElement.scrollWidth,
            bsw: document.body.scrollWidth,
            vw: document.documentElement.clientWidth,
          }));
          await page.screenshot({ path: path.join(OUT, `acceptance-${name}-${tag}.png`) });
          captured.push(`acceptance-${name}-${tag}`);
          if (overflow.sw > overflow.vw + 1 || overflow.bsw > overflow.vw + 1) {
            console.error(`OVERFLOW ${name}-${tag}: document ${overflow.sw}/${overflow.bsw} > ${overflow.vw}`);
          }
        };
        await measure('home');
        await prepForTrain(page);
        await measure('train');
        await openPlans(page);
        await measure('my-plans');
        await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
        await page.waitForSelector('#plansBrowseSearch', { timeout: 8000 });
        await page.waitForTimeout(240);
        await measure('discover');
        await page.click('#plansTabs [data-action="plans-tab"][data-tab="routines"]');
        await page.waitForSelector('#progLibraryContent .routine-card', { timeout: 8000 });
        await page.waitForTimeout(240);
        await measure('routines');
        await page.click('#plansTabs [data-action="plans-tab"][data-tab="my"]');
        await page.waitForSelector('#activeProgBanner .studio-active', { timeout: 8000 });
        await page.waitForTimeout(220);
        await page.click('#activeProgBanner [data-action="open-program-detail"]');
        await page.waitForSelector('#programDetailScreen .plan-head', { timeout: 8000 });
        await page.waitForTimeout(240);
        await measure('programme-detail');
        await page.click('.detail-back-btn');
        await page.waitForTimeout(300);
        await page.click('#activeProgBanner [data-action="open-builder"]');
        await page.waitForSelector('#builderViewContainer .program-editor__day-tile', { timeout: 10000 });
        await page.waitForTimeout(240);
        await measure('schedule');
        await page.click('#builderViewContainer [data-action="b-section"][data-section="progression"]');
        await page.waitForSelector('#builderSection-progression', { timeout: 6000 });
        await page.waitForTimeout(220);
        await measure('progression');
        await page.click('#builderViewContainer [data-action="b-section"][data-section="analysis"]');
        await page.waitForSelector('#builderSection-analysis', { timeout: 6000 });
        await page.waitForTimeout(220);
        await measure('analysis');
        if (errors.length) console.error(`ERROR acceptance-${tag}: ${errors.join(' | ')}`);
        await context.close();
      }
    }
  }
}

try {
  if (MATRIX) {
    await captureAcceptanceMatrix();
  } else {
    await captureHomeMatrix();
    await captureTrain();
    await captureMyPlans();
    await captureDiscover();
    await captureCompare();
    await captureDetail();
    await captureBuilder();
    await captureRoutines();
    await captureDraftRecovery();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(JSON.stringify({ out: OUT, count: captured.length, captures: captured }, null, 2));
