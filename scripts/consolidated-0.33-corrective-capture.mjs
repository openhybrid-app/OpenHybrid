// Corrective-pass visual evidence captures (synthetic athlete fixture only).
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/consolidated-0.33.0-corrective');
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
const BASE = `http://127.0.0.1:${server.address().port}`;
await mkdir(OUT, { recursive: true });

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const rest = () => ({ title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] });
const days = Object.fromEntries(DAYS.map((d) => [d, rest()]));
days.mon = { title: 'Upper A', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Bench Press', 'Pull-Up', 'Incline Dumbbell Press', 'Barbell Row', 'Lateral Raise'] };
days.tue = { title: 'Lower A', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Dumbbell Bulgarian Split Squat', 'Standing Calf Raise'] };
days.wed = { title: 'Conditioning · F45', badge: 'Conditioning', color: 'var(--accent-green)', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'conditioning', label: 'F45 circuit', durationMin: 45, intensity: 'hard', effortRpeMin: 7, effortRpeMax: 8 } };
days.thu = { title: 'Upper B', badge: 'Hypertrophy', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Pull-Up', 'Seated Cable Row', 'Overhead Press'] };
days.fri = { title: 'Lower B', badge: 'Strength', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Romanian Deadlift', 'Leg Curl', 'Hip Thrust'] };
days.sat = { title: 'Motocross / enduro', badge: 'Ride', color: 'var(--accent-amber)', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'motocross', label: 'Enduro ride', durationMin: 150, intensity: 'moderate', effortRpeMin: 5, effortRpeMax: 7 } };
const PROGRAM = {
  id: 'prog_hybrid_3', name: 'Hybrid Strength + Moto', totalWeeks: 4, category: 'hybrid', difficulty: 'intermediate',
  dossier: { creator: 'You', focus: 'Strength + moto', philosophy: '' }, progressionStyle: 'double', days,
  prescriptions: {
    mon: { 'Bench Press': { sets: 4, reps: '5', restSec: 150, targetRirMin: 1, targetRirMax: 2, progressionStyle: 'rep-first' }, 'Pull-Up': { sets: 3, reps: '6-8', restSec: 90 } },
    tue: { 'Back Squat': { sets: 4, reps: '6', restSec: 180 } },
  },
  weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((w) => [String(w), { sets: 3, reps: '8-10', intensityLabel: w === 4 ? 'Deload week' : 'Build', ...(w === 4 ? { deload: true } : {}) }])),
};
function fixture(theme) {
  const state = buildSyntheticAthleteState({ theme });
  state.activeProgramId = PROGRAM.id;
  state.activeActivationId = 'act_p3';
  state.currentWeek = '2';
  state.weekStartedAt = '2026-11-30';
  state.customPrograms = [JSON.parse(JSON.stringify(PROGRAM))];
  state.activations = [{ id: 'act_p3', programId: PROGRAM.id, startWeek: 1, status: 'active', startedAt: '2026-11-23T08:00:00+11:00', startDate: '2026-11-23' }];
  state.weeks = {
    '1': { activationId: 'act_p3', programId: PROGRAM.id, weekStart: '2026-11-23', dates: { mon: '2026-11-23' }, lifts: { mon: { 'Bench Press': [{ w: '80', r: '5', c: true }] } }, liftOrder: { mon: ['Bench Press'] }, liftMeta: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: { mon: { time: '55:00' } }, sessionStatus: { mon: 'finished' } },
    '2': { activationId: 'act_p3', programId: PROGRAM.id, weekStart: '2026-11-30', dates: {}, lifts: {}, liftOrder: {}, liftMeta: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {}, sessionStatus: {}, sessionSummary: {} },
  };
  state.weekSchedule = {}; state.weekScheduleMeta = {}; state.weekScheduleExtras = {}; state.planRevisions = {};
  state.manualActivities = [{
    id: 'manual_capture_1', activityType: 'functional', label: 'Conditioning · F45', localDate: '2026-11-30', startTime: '18:00', durationSec: 2700,
    distanceM: null, rpe: 8, intensity: 'hard', notes: 'F45 class with sled pushes and rower intervals.',
    plannedRef: 'plan:act_p3:2:wed', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), source: 'manual',
  }];
  state.plannedActivityLinks = {};
  state.programLibrary = { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} };
  return state;
}

const runtime = await resolveChromium();
if (!runtime) { console.error('Chromium unavailable'); process.exit(1); }
const browser = await runtime.chromium.launch({ headless: true, executablePath: runtime.executablePath, args: ['--no-sandbox'] });
try {
  for (const theme of ['dark', 'light']) {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 950 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme, deviceScaleFactor: 1 });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(fixture(theme))]);
    await context.addInitScript(pinClock, Date.parse('2026-11-30T09:00:00+11:00'));
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(350);
    await page.locator('button', { hasText: 'NOT YET' }).click({ timeout: 400 }).catch(() => {});
    await page.click('.bottom-nav [data-target="program"]');
    await page.waitForSelector('#plansHome');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `plans-overview-390-${theme}.png`) });
    await page.click('#plansOverview [data-action="open-plans-calendar"]');
    await page.waitForSelector('#plansCalendarScreen[style*="block"] .plans-cal__day');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `plans-calendar-390-${theme}.png`) });
    // Copy sheet from Monday.
    await page.locator('.plans-cal__session[data-session-day="mon"] [data-action="plans-calendar-copy"]').first().click();
    await page.waitForSelector('#copySessionForm');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(OUT, `copy-session-sheet-390-${theme}.png`) });
    await page.fill('#copySessionTitle', 'Upper A · copied');
    await page.fill('#copySessionDate', '2026-12-05');
    await page.click('#copySessionForm button[type="submit"]');
    await page.waitForTimeout(420);
    // Edit copy sheet.
    await page.locator('.plans-cal__session--copied [data-action="plans-calendar-edit-copy"]').first().click();
    await page.waitForSelector('#copySessionForm');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `edit-copy-sheet-390-${theme}.png`) });
    await page.click('#copySessionCancel');
    await page.waitForTimeout(160);
    // Planned activity completed sheet + manual log sheet (past Wed week 1 or current? use Monday hybrid? capture manual sheet via Log activity button on copied? skip; use History Log activity button).
    await page.click('.plans-cal__back');
    await page.waitForTimeout(200);
    await page.click('.bottom-nav [data-target="home"]');
    await page.waitForTimeout(200);
    await page.click('#view-home [data-action="open-activities"]');
    await page.waitForSelector('.activity-history-row');
    await page.waitForTimeout(2600);
    await page.screenshot({ path: path.join(OUT, `history-with-manual-activity-390-${theme}.png`) });
    await page.locator('.activity-history-row', { hasText: 'Conditioning · F45' }).first().click();
    await page.waitForSelector('.manual-activity-shell');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(OUT, `manual-activity-detail-390-${theme}.png`) });
    await page.click('#activitiesScreen [data-action="toggle-activity-menu"]');
    await page.click('#activityActionMenu [data-action="edit-activity"]');
    await page.waitForSelector('#manualActivityForm');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `manual-activity-sheet-390-${theme}.png`) });
    await page.click('#manualActivityCancel');
    await page.waitForTimeout(150);
    for (let i = 0; i < 4; i += 1) {
      if (!(await page.locator('#activitiesScreen').isVisible().catch(() => false))) break;
      await page.click('#activitiesBack').catch(() => {});
      await page.waitForTimeout(260);
    }
    // Builder: open, week scope, week day editor, target sheet progression.
    await page.click('.bottom-nav [data-target="program"]');
    await page.waitForTimeout(250);
    await page.click('#activeProgBanner [data-action="open-builder"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-tile');
    await page.selectOption('#builderLayoutScope', '3');
    await page.waitForSelector('.program-editor__scope-banner--week');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `builder-week-scope-390-${theme}.png`) });
    await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-topbar');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(OUT, `builder-week-day-390-${theme}.png`) });
    await page.click('#builderViewContainer .program-editor__target[data-i="0"]');
    await page.waitForSelector('#builderTargetSheet.active');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(OUT, `builder-target-progression-390-${theme}.png`) });
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`Corrective captures written to ${OUT}`);
