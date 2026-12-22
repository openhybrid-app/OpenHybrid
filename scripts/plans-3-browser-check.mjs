// =============================================================================
// PLANS 3.0 REAL-BROWSER CONTRACT
//
// Drives the real Plans home overview, the training calendar (move/skip/
// postpone/copy + Undo), programme analytics, and the builder's v2 prescription
// controls, hybrid day fields, week duplication and revision history.
// Synthetic fixture only; pinned clock/timezone.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;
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

// Pinned Monday 30 November 2026 (Sydney), matching the synthetic fixture clock.
const START = '2026-11-23';
const WEEK2 = '2026-11-30';
const TODAY = SYNTHETIC_TODAY;
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const rest = () => ({ title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] });
const days = Object.fromEntries(DAYS.map((d) => [d, rest()]));
days.mon = { title: 'Upper A', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Bench Press', 'Pull-Up', 'Incline Dumbbell Press', 'Barbell Row', 'Lateral Raise'] };
days.tue = { title: 'Lower A', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Dumbbell Bulgarian Split Squat', 'Standing Calf Raise', 'Hanging Leg Raise'] };
days.wed = { title: 'Conditioning · F45', badge: 'Conditioning', color: 'var(--accent-green)', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'conditioning', label: 'F45 circuit', durationMin: 45, intensity: 'hard', effortRpeMin: 7, effortRpeMax: 8 } };
days.thu = { title: 'Upper B', badge: 'Hypertrophy', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Pull-Up', 'Seated Cable Row', 'Overhead Press', 'Incline Dumbbell Press', 'Hammer Curl', 'Triceps Pushdown'] };
days.fri = { title: 'Lower B', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Romanian Deadlift', 'Leg Curl', 'Hip Thrust', 'Standing Calf Raise'] };
days.sat = { title: 'Motocross / enduro', badge: 'Ride', color: 'var(--accent-amber)', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'motocross', label: 'Enduro ride', durationMin: 150, intensity: 'moderate', effortRpeMin: 5, effortRpeMax: 7 } };
days.sun = { title: 'Recovery', badge: 'Recovery', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'recovery', label: 'Walk + mobility', durationMin: 30, intensity: 'easy' } };
const PROGRAM = {
  id: 'prog_hybrid_3',
  name: 'Hybrid Strength + Moto',
  totalWeeks: 4,
  category: 'hybrid',
  difficulty: 'intermediate',
  dossier: { creator: 'You', focus: 'Strength + moto', philosophy: '' },
  progressionStyle: 'double',
  days,
  prescriptions: {
    mon: { 'Bench Press': { sets: 4, reps: '5', restSec: 150, targetRirMin: 1, targetRirMax: 2 }, 'Pull-Up': { sets: 3, reps: '6-8', restSec: 90 } },
    tue: { 'Back Squat': { sets: 4, reps: '6', restSec: 180 } },
    thu: { 'Pull-Up': { sets: 4, reps: '8-10', restSec: 90 } },
    fri: { 'Romanian Deadlift': { sets: 3, reps: '8-10', restSec: 150 } },
  },
  weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((w) => [String(w), { sets: 3, reps: '8-10', intensityLabel: w === 4 ? 'Deload week' : (w < 3 ? 'Build' : 'Intensify'), ...(w === 4 ? { deload: true } : {}) }])),
};

function fixture(theme = 'dark') {
  const state = buildSyntheticAthleteState({ theme });
  state.activeProgramId = PROGRAM.id;
  state.activeActivationId = 'act_p3';
  state.currentWeek = '2';
  state.weekStartedAt = WEEK2;
  state.customPrograms = [JSON.parse(JSON.stringify(PROGRAM))];
  state.activations = [{ id: 'act_p3', programId: PROGRAM.id, startWeek: 1, status: 'active', startedAt: `${START}T08:00:00+11:00`, startDate: START }];
  state.weeks = {
    '1': {
      activationId: 'act_p3', programId: PROGRAM.id, weekStart: START,
      dates: { mon: '2026-11-23', tue: '2026-11-24', wed: '2026-11-25' },
      lifts: {
        mon: { 'Bench Press': [{ w: '80', r: '5', c: true }] },
        tue: { 'Back Squat': [{ w: '100', r: '6', c: true }] },
      },
      liftOrder: { mon: ['Bench Press'], tue: ['Back Squat'] }, liftMeta: {},
      runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: { mon: { time: '55:00' } },
      sessionStatus: { mon: 'finished', tue: 'finished' },
    },
    '2': {
      activationId: 'act_p3', programId: PROGRAM.id, weekStart: WEEK2,
      dates: {}, lifts: {}, liftOrder: {}, liftMeta: {}, runs: {}, runSessions: {},
      notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {}, sessionStatus: {}, sessionSummary: {},
    },
  };
  state.weekSchedule = {};
  state.weekScheduleMeta = {};
  state.weekScheduleExtras = {};
  state.planRevisions = {};
  state.programLibrary = { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} };
  return state;
}

const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const pages = [];
async function openPage(width = 390, theme = 'dark') {
  const context = await createBrowserContext(browser, { viewport: { width, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(fixture(theme))]);
  await context.addInitScript(pinClock, Date.parse('2026-11-30T09:00:00+11:00'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(message.text()) && !/net::ERR_/.test(message.text())) errors.push(message.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(350);
  await page.locator('button', { hasText: 'NOT YET' }).click({ timeout: 400 }).catch(() => {});
  await page.click('.bottom-nav [data-target="program"]');
  await page.waitForSelector('#plansHome');
  await page.waitForTimeout(450);
  pages.push({ context, page, errors });
  return { context, page, errors };
}
const stateNow = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), SYNTHETIC_STORAGE_KEY);

try {
  const { context, page, errors } = await openPage(390, 'dark');
  const overview = await page.evaluate(() => {
    const root = document.getElementById('plansOverview');
    return {
      hidden: root?.hidden,
      text: root?.textContent?.replace(/\s+/g, ' ').trim() || '',
      calendarBtn: !!root?.querySelector('[data-action="open-plans-calendar"]'),
      startInput: !!root?.querySelector('[data-action="plans-calendar-set-start-date"]'),
      upcoming: root?.querySelectorAll('.plans-ov__upcoming-row').length || 0,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  ok(!overview.hidden && /Strength \+ moto/.test(overview.text) && /Build/.test(overview.text) && /Week 2 of 4/.test(overview.text),
    `Plans home shows active block overview, phase and week (${overview.text.slice(0, 110)})`);
  ok(overview.calendarBtn && overview.startInput && overview.upcoming > 0,
    `overview offers calendar, start-date editing and upcoming sessions (${overview.upcoming})`);
  ok(!overview.overflow, 'Plans home with overview has no horizontal overflow at 390px');

  // Start date editing: changes only the anchor (logged dates stay).
  await page.evaluate(() => {
    const details = document.querySelector('.plans-ov__start');
    if (details) details.open = true;
  });
  await page.fill('#plansOverview [data-action="plans-calendar-set-start-date"]', '2026-11-16');
  await page.dispatchEvent('#plansOverview [data-action="plans-calendar-set-start-date"]', 'change');
  await page.waitForTimeout(350);
  const afterStart = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
    return {
      startDate: state.appState.activations.find((a) => a.id === 'act_p3')?.startDate,
      loggedDate: stored.weeks['1'].dates.mon,
      bannerText: document.getElementById('activeProgBanner')?.textContent?.replace(/\s+/g, ' ') || '',
    };
  });
  ok(afterStart.startDate === '2026-11-16' && afterStart.loggedDate === '2026-11-23',
    'editing the programme start date moves the anchor only; logged dates stay intact');
  // Restore start date for calendar assertions (re-open the disclosure after re-render).
  await page.evaluate(() => { const details = document.querySelector('.plans-ov__start'); if (details) details.open = true; });
  await page.fill('#plansOverview [data-action="plans-calendar-set-start-date"]', START);
  await page.dispatchEvent('#plansOverview [data-action="plans-calendar-set-start-date"]', 'change');
  await page.waitForTimeout(300);

  // Open calendar.
  await page.click('#plansOverview [data-action="open-plans-calendar"]');
  await page.waitForSelector('#plansCalendarScreen[style*="block"] #plansCalendarContent .plans-cal__day');
  const cal = await page.evaluate(() => ({
    title: document.querySelector('.plans-cal__title')?.textContent?.trim() || '',
    days: document.querySelectorAll('.plans-cal__day').length,
    weekLabel: document.querySelector('.plans-cal__weeklabel')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    today: document.querySelector('.plans-cal__day.is-today .plans-cal__day-name')?.textContent?.trim() || '',
    sessions: [...document.querySelectorAll('.plans-cal__session')].map((el) => ({
      title: el.querySelector('.plans-cal__session-title')?.textContent?.trim() || '',
      status: el.getAttribute('data-session-status') || '',
      buttons: [...el.querySelectorAll('button')].map((b) => ({ text: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height) })),
    })),
    analytics: document.querySelector('.plans-cal__analytics')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));
  ok(cal.days === 7 && /Week 2 of 4/.test(cal.weekLabel) && cal.today === 'Mon',
    `calendar renders seven dated days for current week (${cal.weekLabel}, today ${cal.today})`);
  ok(cal.sessions.length >= 5 && cal.sessions.some((s) => /Upper A/.test(s.title)) && cal.sessions.some((s) => /Motocross/.test(s.title)),
    `calendar includes strength, conditioning, moto and recovery days (${cal.sessions.map((s) => s.title).join(', ')})`);
  ok(cal.sessions.every((s) => s.buttons.every((b) => b.h >= 44)),
    'calendar action buttons meet the 44px target');
  ok(/Planned vs logged sets/.test(cal.analytics) && /Session estimate/.test(cal.analytics),
    `calendar surfaces planning analytics (${cal.analytics.slice(0, 90)})`);
  ok(!cal.overflow, 'calendar has no horizontal overflow at 390px');

  // Skip Thursday, then Undo from shared bar.
  const skipBtn = page.locator('.plans-cal__session[data-session-day="thu"] [data-action="plans-calendar-skip"]').first();
  await skipBtn.click();
  await page.waitForTimeout(400);
  const skipped = await stateNow(page);
  ok(skipped.weekScheduleMeta?.[WEEK2]?.thu?.status === 'skipped', 'Skip writes a skipped stamp for the week');
  ok(await page.locator('.plans-cal__session[data-session-day="thu"][data-session-status="skipped"]').count() === 1,
    'skipped session renders with skipped state');
  const undoVisible = await page.locator('#activityUndoBar [data-action="undo-activity-delete"]').isVisible();
  ok(undoVisible, 'Skip offers Undo in the shared Undo bar');
  await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
  await page.waitForTimeout(400);
  const afterUndoSkip = await stateNow(page);
  ok(!afterUndoSkip.weekScheduleMeta?.[WEEK2]?.thu || afterUndoSkip.weekScheduleMeta[WEEK2].thu.status !== 'skipped',
    'Undo restores the skipped workout');

  // Move Thursday to Sunday via the shared move sheet (allow future week).
  await page.locator('.plans-cal__session[data-session-day="thu"] [data-action="plans-calendar-move"]').first().click();
  await page.waitForSelector('.move-sheet.active');
  const freeDate = await page.evaluate(() => {
    const option = [...document.querySelectorAll('.move-sheet__option')].find((b) => !b.disabled && b.getAttribute('data-move-date') === '2026-12-06');
    return option ? option.getAttribute('data-move-date') : null;
  });
  ok(freeDate === '2026-12-06', 'move sheet offers Sunday in the selected week');
  await page.click('.move-sheet__option[data-move-date="2026-12-06"]');
  await page.waitForTimeout(450);
  const moved = await stateNow(page);
  ok(moved.weekSchedule?.[WEEK2]?.thu === '2026-12-06' && moved.weekScheduleMeta?.[WEEK2]?.thu?.activationId === 'act_p3',
    'Move persists date and activation stamp');
  await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
  await page.waitForTimeout(400);
  const afterUndoMove = await stateNow(page);
  ok(!afterUndoMove.weekSchedule?.[WEEK2]?.thu, 'Undo restores the moved workout');

  // Postpone Friday -> next free date; then Undo.
  await page.locator('.plans-cal__session[data-session-day="fri"] [data-action="plans-calendar-postpone"]').first().click();
  await page.waitForTimeout(400);
  const postponed = await stateNow(page);
  ok(postponed.weekScheduleMeta?.[WEEK2]?.fri?.status === 'postponed' && postponed.weekSchedule?.[WEEK2]?.fri,
    `Postpone moves the workout to the next free date (${postponed.weekSchedule?.[WEEK2]?.fri})`);
  await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
  await page.waitForTimeout(400);
  const afterUndoPostpone = await stateNow(page);
  ok(afterUndoPostpone.weekScheduleMeta?.[WEEK2]?.fri?.status !== 'postponed', 'Undo restores the postponed workout');

  // Copy Upper A to Saturday via the functional copy sheet; edit copy; remove copy.
  await page.locator('.plans-cal__session[data-session-day="mon"] [data-action="plans-calendar-copy"]').first().click();
  await page.waitForSelector('#copySessionForm');
  await page.fill('#copySessionTitle', 'Upper A copied');
  await page.fill('#copySessionDate', '2026-12-05');
  await page.click('#copySessionForm button[type="submit"]');
  await page.waitForTimeout(450);
  const copied = await stateNow(page);
  ok(Array.isArray(copied.weekScheduleExtras?.[WEEK2]) && copied.weekScheduleExtras[WEEK2].length === 1,
    'Copy adds an extra planned session on the target date');
  ok(copied.weekScheduleExtras?.[WEEK2]?.[0]?.snapshot?.targets?.['Bench Press']?.sets === 4
    && Array.isArray(copied.weekScheduleExtras?.[WEEK2]?.[0]?.snapshot?.day?.lifts),
  'Copy snapshots independent day blueprint and targets');
  const saturdaySessions = await page.locator('.plans-cal__day[data-cal-date="2026-12-05"] .plans-cal__session').count();
  ok(saturdaySessions >= 2, `target date shows multiple planned sessions (${saturdaySessions})`);
  await page.locator('.plans-cal__session--copied [data-action="plans-calendar-edit-copy"]').first().click();
  await page.waitForSelector('#copySessionForm');
  await page.fill('#copySessionTitle', 'Upper A edited copy');
  const copyRows = page.locator('#copySessionList .copy-session-row');
  if (await copyRows.count() > 0) {
    const firstSets = copyRows.first().locator('[data-copy-sets]');
    await firstSets.fill('5');
  }
  await page.click('#copySessionForm button[type="submit"]');
  await page.waitForTimeout(400);
  const editedCopy = await stateNow(page);
  ok(editedCopy.weekScheduleExtras?.[WEEK2]?.[0]?.title === 'Upper A edited copy'
    && editedCopy.weekScheduleExtras?.[WEEK2]?.[0]?.snapshot?.targets?.['Bench Press']?.sets === 5,
  'Edit copy updates only the independent copied instance');
  await page.locator('.plans-cal__session--copied [data-action="plans-calendar-remove-copy"]').first().click();
  await page.waitForTimeout(350);
  const removedCopy = await stateNow(page);
  ok(!removedCopy.weekScheduleExtras?.[WEEK2], 'Remove copy clears the extra session');

  // Manual activity lifecycle from a past planned conditioning session.
  await page.click('[data-action="plans-calendar-week"][data-delta="-1"]');
  await page.waitForTimeout(350);
  await page.locator('.plans-cal__session[data-session-day="wed"] [data-action="plans-calendar-log-activity"]').first().click();
  await page.waitForSelector('#manualActivityForm');
  await page.fill('#manualActivityDuration', '45');
  await page.fill('#manualActivityRpe', '8');
  await page.fill('#manualActivityNotes', 'F45 class with sled');
  await page.click('#manualActivitySubmit, #manualActivitySave');
  await page.waitForTimeout(500);
  const manualSaved = await stateNow(page);
  ok(manualSaved.manualActivities?.length === 1 && manualSaved.manualActivities[0].activityType === 'functional'
    && manualSaved.manualActivities[0].rpe === 8 && /week1|act_p3:1:wed/.test(manualSaved.manualActivities[0].plannedRef || ''),
  `Log planned activity persists manual activity linked to the plan (${JSON.stringify(manualSaved.manualActivities?.[0]?.plannedRef || null)})`);
  ok(/completed/i.test(await page.locator('.plans-cal__session[data-session-day="wed"]').first().innerText()),
    'Completed planned activity is reflected in the calendar');
  // History shows the manual activity, its detail, edit and delete/Undo.
  await page.click('.plans-cal__back');
  await page.waitForTimeout(250);
  await page.click('.bottom-nav [data-target="home"]');
  await page.waitForTimeout(250);
  await page.click('#view-home [data-action="open-activities"]');
  await page.waitForSelector('#activitiesScreen', { state: 'visible' });
  await page.waitForSelector('.activity-history-row');
  const manualRow = page.locator('.activity-history-row', { hasText: 'Conditioning · F45' }).first();
  ok(await manualRow.count() === 1, 'manual activity appears in History');
  await manualRow.click();
  await page.waitForSelector('.manual-activity-shell');
  const manualDetail = await page.locator('.manual-activity-shell').innerText();
  ok(/45:00/.test(manualDetail) && /SESSION RPE\s*8/i.test(manualDetail) && /F45 class with sled/.test(manualDetail),
    'manual activity detail shows duration, RPE and notes');
  // Edit via the manual activity menu.
  await page.click('#activitiesScreen [data-action="toggle-activity-menu"]');
  await page.click('#activityActionMenu [data-action="edit-activity"]');
  await page.waitForSelector('#manualActivityForm');
  await page.fill('#manualActivityDuration', '50');
  await page.fill('#manualActivityNotes', 'Edited F45 class');
  await page.click('#manualActivitySave');
  await page.waitForTimeout(450);
  const editedManual = await page.locator('.manual-activity-shell').innerText();
  ok(/50:00/.test(editedManual) && /Edited F45 class/.test(editedManual), 'editing a manual activity updates History detail');
  // Delete -> confirm -> Undo restores it.
  await page.click('#activitiesScreen [data-action="toggle-activity-menu"]');
  await page.click('#activityActionMenu [data-action="delete-activity"]');
  await page.waitForSelector('.cmodal-overlay .cmodal__btn--danger');
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await page.waitForTimeout(400);
  const afterManualDelete = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').manualActivities?.length || 0, SYNTHETIC_STORAGE_KEY);
  ok(afterManualDelete === 0, 'deleting a manual activity removes it from state');
  const undoBtn = page.locator('#activityUndoBar [data-action="undo-activity-delete"], #activityUndoBar button').first();
  if (await undoBtn.isVisible().catch(() => false)) { await undoBtn.click(); await page.waitForTimeout(350); }
  const afterManualUndo = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').manualActivities?.length || 0, SYNTHETIC_STORAGE_KEY);
  ok(afterManualUndo === 1, 'Undo restores the manual activity');
  await page.click('#activitiesBack').catch(() => {});
  await page.waitForTimeout(250);
  if (await page.locator('#activitiesScreen').isVisible().catch(() => false)) await page.click('#activitiesBack').catch(() => {});
  await page.waitForTimeout(250);
  await page.click('.bottom-nav [data-target="program"]');
  await page.waitForTimeout(250);
  await page.click('#plansOverview [data-action="open-plans-calendar"]');
  await page.waitForSelector('#plansCalendarScreen[style*="block"] .plans-cal__day');
  // Week navigation.
  await page.click('[data-action="plans-calendar-week"][data-delta="1"]');
  await page.waitForTimeout(250);
  const week3 = await page.locator('.plans-cal__weeklabel').innerText();
  ok(/Week 3 of 4/.test(week3), `week navigation advances (${week3.replace(/\s+/g, ' ')})`);

  // Close calendar -> Plans home -> open detail analytics.
  await page.click('.plans-cal__back');
  await page.waitForSelector('#programLibraryScreen[style*="block"]');
  await page.click('#plansOverview [data-action="open-program-detail"]');
  await page.waitForSelector('#programDetailScreen .studio-detail-analytics');
  const analytics = await page.evaluate(() => ({
    text: document.querySelector('.studio-detail-analytics')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    rows: document.querySelectorAll('.plans-analytics-row').length,
    muscles: document.querySelectorAll('.plans-analytics-muscle').length,
  }));
  ok(/Programme analytics/.test(analytics.text) && /Programme adherence/.test(analytics.text) && /Planned vs logged sets/.test(analytics.text)
    && /Strength and conditioning balance/.test(analytics.text) && analytics.rows > 1,
  `detail shows plan analytics for active plan (${analytics.rows} rows, ${analytics.muscles} muscles)`);
  await page.click('.detail-back-btn');
  await page.waitForTimeout(300);

  // Builder: activity fields, week override, extra prescription fields, revision, duplicate week.
  await page.click('#activeProgBanner [data-action="open-builder"]');
  await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
  await page.click('#builderViewContainer [data-action="b-select-day"][data-day="wed"]');
  await page.waitForSelector('#builderViewContainer .program-editor__activity');
  await page.evaluate(() => {
    const details = document.querySelector('#builderViewContainer .program-editor__activity');
    if (details) details.open = true;
  });
  await page.fill('#builderViewContainer [data-action="b-day-activity"][data-field="durationMin"]', '50');
  await page.waitForTimeout(300);
  const afterActivity = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const program = state.getProgramById('prog_hybrid_3');
    return program?.days?.wed?.activity?.durationMin;
  });
  ok(afterActivity === 50, `builder persists hybrid day activity edits (${afterActivity})`);

  // Back to week, open Monday day, edit target with week scope + v2 fields.
  await page.click('#builderViewContainer [data-action="b-close-day"]');
  await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
  await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
  await page.waitForSelector('#builderViewContainer .program-editor__exercise-row');
  await page.click('#builderViewContainer .program-editor__target[data-i="0"]');
  await page.waitForSelector('#builderTargetSheet.active');
  const effective = await page.locator('#bTargetEffective').innerText();
  ok(/Effective:/.test(effective) && /Week 2 target|Exercise target/.test(effective), `target sheet explains effective source (${effective})`);
  await page.selectOption('#bTargetScope', '2');
  await page.fill('#bTargetSets', '5');
  await page.fill('#bTargetReps', '4');
  await page.fill('#bTargetTempo', '3-1-2');
  await page.fill('#bTargetNotes', 'Pause on chest');
  await page.fill('#bTargetAlternatives', 'Dumbbell Bench Press, Incline Press');
  await page.selectOption('#bTargetMode', 'time');
  await page.fill('#bTargetSec', '45');
  await page.click('[data-action="b-target-save"]');
  await page.waitForTimeout(400);
  const savedTarget = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const program = state.getProgramById('prog_hybrid_3');
    return {
      week2: program?.weekOverrides?.['2']?.prescriptions?.mon?.['Bench Press'] || null,
      base: program?.prescriptions?.mon?.['Bench Press'] || null,
    };
  });
  ok(savedTarget.week2?.sets === 5 && savedTarget.week2?.reps === '4' && savedTarget.week2?.tempo === '3-1-2'
    && savedTarget.week2?.mode === 'time' && savedTarget.week2?.sec === 45
    && Array.isArray(savedTarget.week2?.alternatives) && savedTarget.week2.alternatives.length === 2,
  'week-scoped target persists tempo/notes/alternatives/time shape without changing base target');
  ok(savedTarget.base?.sets === 4 && savedTarget.base?.reps === '5', 'plan-wide target stays inherited in other weeks');

  // Analysis tab: revision history + duplicate week action in progression.
  await page.click('#builderViewContainer [data-action="b-close-day"]');
  await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
  await page.click('#builderViewContainer [data-action="b-section"][data-section="analysis"]');
  await page.waitForSelector('#builderViewContainer .program-editor__revisions');
  const revisions = await page.locator('#builderViewContainer .program-editor__revision-list li').count();
  ok(revisions >= 1, `builder records plan revisions on edit (${revisions})`);
  await page.click('#builderViewContainer [data-action="b-section"][data-section="progression"]');
  await page.click('#builderViewContainer [data-action="b-prog-mode"][data-mode="advanced"]');
  await page.waitForSelector('#builderViewContainer .program-editor__week');
  await page.click('#builderViewContainer [data-action="b-duplicate-week"][data-wk="2"]');
  await page.waitForTimeout(350);
  const dupWeek = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const program = state.getProgramById('prog_hybrid_3');
    return { w3: program?.weekOverrides?.['3']?.prescriptions?.mon?.['Bench Press']?.sets, copied: program?.weeklyVolModifiers?.['3']?.sets };
  });
  ok(dupWeek.w3 === 5 && dupWeek.copied === 3,
    `Duplicate week copies week-specific targets and overrides (${JSON.stringify(dupWeek)})`);

  // Week-scoped layout editing: override a single week's day without touching the template, then reset.
  await page.click('#builderViewContainer [data-action="b-section"][data-section="schedule"]');
  await page.waitForSelector('#builderLayoutScope');
  await page.selectOption('#builderLayoutScope', '3');
  await page.waitForSelector('.program-editor__scope-banner--week');
  await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
  await page.waitForSelector('#builderViewContainer .program-editor__day-topbar');
  await page.fill('#builderViewContainer [data-action="b-day-title"]', 'Week 3 Full Body');
  await page.waitForTimeout(350);
  const scoped = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const program = state.getProgramById('prog_hybrid_3');
    return {
      base: program?.days?.mon?.title,
      week3: program?.weekOverrides?.['3']?.days?.mon?.title,
      week2: program?.weekOverrides?.['2']?.days?.mon?.title,
    };
  });
  ok(scoped.base === 'Upper A' && scoped.week3 === 'Week 3 Full Body' && !scoped.week2,
    `week-scoped day edit overrides only that week (${JSON.stringify(scoped)})`);
  // Day menu exposes a reset to template for the overridden day.
  await page.click('#builderViewContainer [data-action="b-close-day"]');
  await page.click('#builderViewContainer [data-action="b-week-layout-reset"]');
  await page.waitForTimeout(350);
  const resetScope = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const program = state.getProgramById('prog_hybrid_3');
    return { base: program?.days?.mon?.title, days: program?.weekOverrides?.['3']?.days || null };
  });
  ok(resetScope.base === 'Upper A' && !resetScope.days, `reset week restores template inheritance (${JSON.stringify(resetScope)})`);

  // Progression override control: workout-level style saved on the week day.
  await page.selectOption('#builderLayoutScope', '3');
  await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
  await page.selectOption('#builderViewContainer [data-action="b-day-progression"]', 'linear');
  await page.waitForTimeout(300);
  const progOverride = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const program = state.getProgramById('prog_hybrid_3');
    return program?.weekOverrides?.['3']?.days?.mon?.progressionStyle || null;
  });
  ok(progOverride === 'linear', `workout-level progression override persists on the week day (${progOverride})`);

  // No page errors across the flow.
  ok(errors.length === 0, `full Plans 3.0 flow has no browser errors (${errors.join(' | ') || 'none'})`);
  await context.close();

  // Executable copied session: copy Lower A to today, start, log a set and finish.
  {
    const copyCtx = await openPage(390, 'light');
    const cp = copyCtx.page;
    await cp.click('#plansOverview [data-action="open-plans-calendar"]');
    await cp.waitForSelector('#plansCalendarScreen[style*="block"] .plans-cal__day');
    await cp.locator('.plans-cal__session[data-session-day="tue"] [data-action="plans-calendar-copy"]').first().click();
    await cp.waitForSelector('#copySessionForm');
    await cp.fill('#copySessionTitle', 'Lower A copied');
    await cp.fill('#copySessionDate', '2026-11-30');
    await cp.click('#copySessionForm button[type="submit"]');
    await cp.waitForTimeout(450);
    const startBtn = cp.locator('.plans-cal__session--copied [data-action="plans-calendar-start-copy"]').first();
    ok(await startBtn.count() === 1, 'copied session today offers Start copied workout');
    await startBtn.click();
    await cp.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 9000 });
    await cp.waitForTimeout(500);
    const started = await cp.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const key = state.activeStrengthSessionKey;
      const week = key ? state.weeks?.[key] : null;
      return {
        key,
        title: document.getElementById('cockpitWorkoutTitle')?.textContent?.trim() || '',
        copyId: week?.sourceCopyId || '',
        target: document.querySelector('#cockpitExercisesContainer .cockpit-target, #cockpitExercisesContainer .cockpit-exercise')?.textContent?.replace(/\s+/g, ' ')?.slice(0, 180) || '',
        rows: document.querySelectorAll('#cockpitExercisesContainer .cockpit-set-row').length,
        copyStored: !!state.weekScheduleExtras?.['2026-11-30']?.[0]?.sessionId,
      };
    });
    ok(started.key?.startsWith('session:') && started.title === 'Lower A copied' && started.copyStored && started.rows > 0,
      `copy starts as an independent one-off session with its own identity (${JSON.stringify({ key: started.key, title: started.title, rows: started.rows })})`);
    ok(/Copied target:/.test(started.target), `cockpit shows the copied prescription target (${started.target.slice(0, 90)})`);
    // Log the first row and finish through the canonical review.
    await cp.evaluate(() => {
      const row = document.querySelector('#cockpitExercisesContainer .cockpit-set-row[data-set-index="0"]');
      const w = row?.querySelector('.input-weight-node');
      const r = row?.querySelector('.input-reps-node, .input-set-value-node');
      if (w) { w.value = '60'; w.dispatchEvent(new Event('input', { bubbles: true })); w.dispatchEvent(new Event('change', { bubbles: true })); }
      if (r) { r.value = '8'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }
      row?.querySelector('.gym-check')?.click();
    });
    await cp.waitForTimeout(500);
    await cp.click('#cockpitActiveHead [data-action="open-finish-modal"]');
    await cp.waitForSelector('#summaryModal.active');
    await cp.click('#summarySaveAction');
    await cp.waitForTimeout(900);
    const finishedCopy = await cp.evaluate(async () => {
      const raw = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const extra = raw.weekScheduleExtras?.['2026-11-30']?.[0];
      const week = extra?.sessionId ? raw.weeks?.[`session:${extra.sessionId}`] : null;
      const day = week?.sessionDay;
      return {
        status: day ? week?.sessionStatus?.[day] : null,
        copyTitle: extra?.title || '',
        modal: document.getElementById('summaryModal')?.classList.contains('active') || false,
      };
    });
    ok(finishedCopy.copyTitle === 'Lower A copied' && (finishedCopy.status === 'finished' || finishedCopy.modal),
      `finishing the copied session records completion (${JSON.stringify(finishedCopy)})`);
    ok(copyCtx.errors.length === 0, `copied-session start/finish has no browser errors (${copyCtx.errors.join(' | ') || 'none'})`);
    await copyCtx.context.close();
  }

  // Narrow 320px Light: overview and calendar stay within the viewport, 44px actions.
  const narrow = await openPage(320, 'light');
  const narrowOverview = await narrow.page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    calendar: !!document.querySelector('#plansOverview [data-action="open-plans-calendar"]'),
  }));
  ok(!narrowOverview.overflow && narrowOverview.calendar, 'Plans overview fits 320px Light with a calendar entry');
  await narrow.page.click('#plansOverview [data-action="open-plans-calendar"]');
  await narrow.page.waitForSelector('#plansCalendarScreen[style*="block"] .plans-cal__day');
  const narrowCal = await narrow.page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    small: [...document.querySelectorAll('.plans-cal__day button')].filter((b) => b.getBoundingClientRect().height < 44).length,
    days: document.querySelectorAll('.plans-cal__day').length,
  }));
  ok(!narrowCal.overflow && narrowCal.days === 7 && narrowCal.small === 0,
    `Calendar fits 320px Light with seven days and 44px actions (${JSON.stringify(narrowCal)})`);
  ok(narrow.errors.length === 0, `320px Light flow has no browser errors (${narrow.errors.join(' | ') || 'none'})`);
  await narrow.context.close();
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error(`plans-3-browser-check: FAIL (${failures.length})`);
  failures.forEach((f) => console.error(`- ${f}`));
  process.exit(1);
}
console.log('plans-3-browser-check: PASS — overview, calendar scheduling, analytics, builder prescriptions and revisions.');
