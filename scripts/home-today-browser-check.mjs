// Home Today-card browser contract:
// - the header leads with the calendar day, one session context, and one-way Start
//   (no duplicate Workout quick action);
// - one primary action in the first decision surface;
// - calendar-day routing, including resume/review/rest/no-plan states;
// - no horizontal overflow and 44px controls at narrow mobile widths.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') {
      res.writeHead(204); res.end(); return;
    }
    const rel = (req.url || '/') === '/'
      ? 'index.html'
      : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

// PINNED, not read from the clock. Two things went wrong while these dates came
// from `new Date()`: the browser context declared no timezone, so node and the
// page could disagree about which calendar day it was, and a run that crossed
// midnight computed the fixture for one day and asserted against another.
const TZ = 'Australia/Sydney';
const todayISO = '2026-08-03';   // a Monday in Australia/Sydney
const CLOCK = Date.parse(`${todayISO}T09:00:00+10:00`);
const now = new Date(CLOCK);
// Noon UTC so the weekday cannot shift with the host's timezone.
const todayDay = DAY_KEYS[new Date(`${todayISO}T12:00:00Z`).getUTCDay()];
const otherDay = DAY_KEYS[(DAY_KEYS.indexOf(todayDay) + 6) % 7];
const yesterdayISO = new Date(Date.parse(`${todayISO}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
const lastWeekISO = new Date(Date.parse(`${todayISO}T12:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
const oldTrainingISO = new Date(Date.parse(`${todayISO}T12:00:00Z`) - 60 * 86400000).toISOString().slice(0, 10);

function program(restToday = false) {
  return {
    id: 'today_card_test',
    name: 'Today Card Test',
    totalWeeks: 4,
    days: Object.fromEntries(DAY_KEYS.map((day) => [day, restToday && day === todayDay
      ? { title: 'Rest Day', lifts: [], runs: 'Rest', desc: '' }
      : { title: `${day === todayDay ? 'Today' : day.toUpperCase()} Strength`, lifts: ['EZ-Bar Curl'], runs: 'Rest', desc: '' }])),
    weeklyVolModifiers: { '1': { sets: 2, reps: 8, intensityLabel: 'Working Sets' } },
  };
}

const LONG_WORKOUT = ['EZ-Bar Curl', 'Barbell Bench Press', 'Barbell Row', 'Overhead Press', 'Back Squat', 'Romanian Deadlift'];

function fixture({ state = 'ready', theme = 'dark', hideWeekStrip = false, pastWeek = false, backupNudge = false, longWorkout = false } = {}) {
  const testProgram = program(state === 'rest');
  if (state === 'run_only') testProgram.days[todayDay] = { title: 'Easy Run', lifts: [], runs: 'Easy 5 km', desc: '' };
  if (longWorkout) testProgram.days[todayDay].lifts = [...LONG_WORKOUT];
  const lifts = Object.fromEntries(DAY_KEYS.map((day) => [
    day,
    testProgram.days[day].lifts.length
      ? Object.fromEntries(testProgram.days[day].lifts.map((name) => [name, [{ w: '', r: '8', c: false }, { w: '', r: '8', c: false }]]))
      : {},
  ]));
  const week = {
    activationId: 'act_today', programId: testProgram.id,
    dates: {}, sessionStatus: {}, sessionSummary: {},
    lifts, liftOrder: {}, liftMeta: {}, runs: {}, runSessions: {},
    notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
  };

  if (state === 'in_progress' || state === 'completed') {
    week.lifts[todayDay]['EZ-Bar Curl'][0] = { w: '25', r: '8', c: true };
    week.dates[todayDay] = todayISO;
    week.sessionStatus[todayDay] = state === 'completed' ? 'finished' : 'in_progress';
    if (state === 'completed') {
      week.lifts[todayDay]['EZ-Bar Curl'][1] = { w: '25', r: '8', c: true };
      week.sessionSummary[todayDay] = { plannedSets: 2, completedSets: 2, adherencePct: 100 };
    }
  }
  if (state === 'unresolved') {
    week.lifts[otherDay]['EZ-Bar Curl'][0] = { w: '25', r: '8', c: true };
    week.dates[otherDay] = yesterdayISO;
    week.sessionStatus[otherDay] = 'in_progress';
  }

  // A deterministic HIGH overtraining assessment: the load metrics are
  // recomputed on boot from the dated timeline (not read from a seeded field),
  // so seed the dates those EWMAs need — a hard weekend + today, against a
  // moderate month — and let the product's own recompute produce the warning.
  const dayOffset = (days) => new Date(Date.parse(`${todayISO}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  let warningWeeks = {};
  if (state === 'warning') {
    // Seed the EWMAs through the weekend (150 minutes at RPE 10 on both days),
    // not through today: a run/strength session today would make the Today card
    // in-progress, and the acceptance case is a READY day with a warning.
    warningWeeks = {
      // One older loaded day extends the dated baseline beyond 28 observed days
      // (M1.4): the heavy weekend + moderate month still stacks ACWR spike and
      // deep fatigue into the high-risk warning this Home layout exercises.
      'arch:warn:0': {
        activationId: 'warn', programId: testProgram.id,
        dates: { mon: dayOffset(-30) },
        lifts: {}, runSessions: {}, gymRpe: { mon: '5' }, gymStats: { mon: { time: '60' } },
      },
      'arch:warn:1': {
        activationId: 'warn', programId: testProgram.id,
        dates: { sat: dayOffset(-2), sun: dayOffset(-1) },
        lifts: {}, runSessions: {}, gymRpe: { sat: '10', sun: '10' },
        gymStats: { sat: { time: '150' }, sun: { time: '150' } },
      },
      ...Object.fromEntries([2, 3, 4].map((n) => [`arch:warn:${n}`, {
        activationId: 'warn', programId: testProgram.id,
        dates: { mon: dayOffset(-7 * (n - 1) - 1), wed: dayOffset(-7 * (n - 1) - 3), fri: dayOffset(-7 * (n - 1) - 5) },
        lifts: {}, runSessions: {},
        gymRpe: { mon: '5', wed: '5', fri: '5' },
        gymStats: { mon: { time: '60' }, wed: { time: '60' }, fri: { time: '60' } },
      }])),
    };
  }

  return {
    schemaVersion: 5,
    currentWeek: '1',
    activeProgramId: state === 'no_plan' ? 'missing_program' : testProgram.id,
    activeActivationId: 'act_today',
    weekStartedAt: now.toISOString(),
    activations: [{ id: 'act_today', programId: testProgram.id, startWeek: 1, status: 'active', startedAt: now.toISOString() }],
    settings: { sex: 'male',
      name: 'Browser', theme, onboardingComplete: true,
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      ...(hideWeekStrip ? { ui: { home: { hidden: ['weekStrip'] }, progress: { hidden: [] } } } : {}),
    },
    customPrograms: [testProgram],
    weeks: {
      '1': week,
      ...warningWeeks,
      ...(pastWeek || backupNudge ? {
        'arch:old:1': {
          activationId: 'old', programId: testProgram.id,
          dates: { mon: backupNudge ? oldTrainingISO : lastWeekISO },
          lifts: { mon: { 'EZ-Bar Curl': [{ w: '20', r: '10', c: true }] } },
          runs: {}, runSessions: {}, sessionStatus: {}, sessionSummary: {}, gymStats: {},
          liftOrder: {}, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {},
        },
      } : {}),
    },
    ...(backupNudge ? {
      // A 20-day-old manual backup with 60 days of history: the one state Home
      // is allowed to remind about (browser/PWA, where export is the only path).
      lastBackupAt: new Date(Date.parse(`${todayISO}T12:00:00Z`) - 20 * 86400000).toISOString(),
      backupNudgeDismissedAt: null,
    } : {}),
    loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: { connected: true, hrv: [], restingHR: [], sleep: [{ date: todayISO, totalHours: 6.2 }], steps: [], vo2max: [] },
    wellnessLog: [{ date: todayISO, mood: 4, soreness: 2 }], bodyWeightLog: [],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0, lastRecordedDate: null },
  };
}

/**
 * TI2 coaching states. A separate seed keeps the long-standing Home matrix
 * fixture (no prior evidence) untouched while exercising each real route.
 * @param {'missed'|'return'|'effortLong'|'none'} mode
 * @param {string} theme
 */
function coachingState(mode, theme = 'dark') {
  const longLift = 'CableCrossoverVariationWithExtremeGripAndRangeXYZQ';
  const set = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
  const week = (dates, lifts) => ({
    activationId: 'act_coach', programId: 'coach_test',
    dates, lifts,
    sessionStatus: Object.fromEntries(Object.keys(lifts).map((day) => [day, 'finished'])),
    runs: {}, runSessions: {}, gymStats: {}, liftMeta: {}, notes: {}, bodyWeight: {},
  });
  const program = {
    id: 'coach_test',
    name: 'TI2 Coaching Test',
    totalWeeks: 12,
    days: {
      mon: mode === 'missed'
        ? { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' }
        : { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: mode === 'missed'
        ? { title: 'Lower', lifts: ['Back Squat'], runs: 'Rest', desc: 'Back Squat (4x5)' }
        : { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: {
        title: 'Upper',
        lifts: [mode === 'effortLong' ? longLift : 'Bench Press'],
        runs: 'Rest',
        desc: `Bench Press (4x5)`,
      },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 12 }, (_, index) => [
      String(index + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' },
    ])),
  };
  const weeks = mode === 'none' ? { '3': week({}, {}) } : mode === 'missed' ? {
    '1': week({ fri: '2026-11-06' }, { fri: { 'Bench Press': [set(100, 4), set(100, 4), set(100, 4), set(100, 4)] } }),
    '2': week({ mon: '2026-11-09', wed: '2026-11-11' }, {
      mon: { 'Bench Press': [set(100, 4), set(100, 4), set(100, 4), set(100, 4)] },
      wed: { 'Back Squat': [set(120, 4), set(120, 4), set(120, 4), set(120, 4)] },
    }),
    '3': week({}, {}),
  } : mode === 'effortLong' ? {
    '4': week({ fri: '2026-11-06' }, { fri: { [longLift]: [
      set(50, 8, { rir: '0' }), set(50, 8, { rir: '1' }), set(50, 8), set(50, 8, { rir: '3' }),
    ] } }),
    '5': week({ fri: '2026-11-13' }, { fri: { [longLift]: [
      set(50, 8, { rir: '1' }), set(50, 8, { rir: '1' }), set(50, 8), set(50, 8),
    ] } }),
    '6': week({}, {}),
  } : {
    '1': week({ fri: '2026-10-16' }, { fri: { 'Bench Press': [set(100, 5), set(100, 5), set(100, 5), set(100, 5)] } }),
    '3': week({}, {}),
  };
  return {
    schemaVersion: 5,
    currentWeek: mode === 'effortLong' ? '6' : '3',
    activeProgramId: 'coach_test',
    activeActivationId: 'act_coach',
    weekStartedAt: '2026-11-16',
    activations: [{ id: 'act_coach', programId: 'coach_test', startWeek: 1, status: 'active' }],
    settings: { sex: 'male',
      name: 'Coaching', theme, onboardingComplete: true,
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    },
    customPrograms: [program],
    weeks,
    loadMetrics: { atl: 0, ctl: 0 },
    hybridScore: { history: [], xp: 0 },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
  };
}

const COACH_CLOCK = Date.parse('2026-11-20T09:00:00+11:00');

async function openState({ state, theme = 'dark', width = 390, height = 844, hideWeekStrip = false, pastWeek = false, backupNudge = false, longWorkout = false, customState = null, clockMs = CLOCK }) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: TZ });
  const seed = customState || fixture({ state, theme, hideWeekStrip, pastWeek, backupNudge, longWorkout });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  if (state === 'no_plan' && !customState) await page.locator('#view-program.active').waitFor();
  else await page.locator('.today-card').waitFor();
  return { context, page };
}

/** The Today card's text must be fully readable and its action above the nav. */
async function todayFit(page, label, { requirePrimary = true } = {}) {
  const fit = await page.evaluate(() => {
    const card = document.querySelector('.today-card');
    if (!card) return { missing: true };
    const clipped = [...card.querySelectorAll('.today-card__title, .today-card__meta, .today-card__preview--workout, .today-card__preview--workout .today-card__preview-name, .today-card__preview--workout .today-card__preview-target, .today-card__readiness, .today-card__show-all, .today-card__options, .today-card__option')]
      .filter((el) => {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || !el.getClientRects().length) return false;
        return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      })
      .map((el) => ({ className: String(el.className), text: (el.textContent || '').trim().slice(0, 60) }));
    const rect = card.getBoundingClientRect();
    const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect();
    const primary = document.querySelector('#homePrimaryCta');
    const primaryRect = primary?.getBoundingClientRect();
    return {
      clipped,
      bottom: Math.round(rect.bottom),
      navTop: Math.round(nav?.top || innerHeight),
      primaryVisible: !!primaryRect && primaryRect.height > 0 && primaryRect.bottom <= (nav?.top || innerHeight),
    };
  });
  ok(!fit.missing, `${label}: Today card exists`);
  if (fit.missing) return;
  ok(fit.clipped.length === 0, `${label}: Today text is not clipped (${JSON.stringify(fit.clipped)})`);
  if (requirePrimary) ok(fit.primaryVisible, `${label}: the primary action is above the bottom nav`);
  return fit;
}

try {
  for (const theme of ['dark', 'light']) {
    for (const width of [320, 390, 412]) {
      const { context, page } = await openState({ state: 'ready', theme, width });
      const layout = await page.evaluate(() => {
        const card = document.querySelector('#homeTodayCard .today-card');
        const primary = document.querySelector('.today-card__primary');
        const cardRect = card?.getBoundingClientRect();
        const meta = document.querySelector('.home-header-meta');
        const metaRect = meta?.getBoundingClientRect();
        const insight = document.getElementById('homeInsightCard');
        const todayMount = document.getElementById('homeTodayCard');
        const modules = document.getElementById('homeModules');
        const weekHost = document.getElementById('homeWeekStrip');
        return {
          state: card?.getAttribute('data-today-state'),
          compact: !!card?.classList.contains('today-card--compact'),
          actionsCount: card?.querySelectorAll('.home-today-actions > button, .home-today-actions .today-card__primary, .home-today-actions .home-today-menu-btn').length || 0,
          primaryCount: card?.querySelectorAll('.today-card__primary').length || 0,
          previewRows: card?.querySelectorAll('.today-card__preview-row').length || 0,
          toggles: card?.querySelectorAll('[data-action="toggle-today-card"]').length || 0,
          facts: [...(card?.querySelectorAll('.home-today-fact') || [])].map((fact) => ({
            value: fact.querySelector('strong')?.textContent?.trim() || '',
            label: fact.querySelector('span')?.textContent?.trim() || '',
          })),
          details: card?.querySelector('.home-today-title-btn')?.getAttribute('aria-label') || '',
          detailsAction: card?.querySelector('.home-today-title-btn')?.getAttribute('data-action') || '',
          detailsTarget: card?.querySelector('.home-today-title-btn')?.getAttribute('data-target') || '',
          titleButtonHeight: card?.querySelector('.home-today-title-btn')?.getBoundingClientRect().height || 0,
          menuButtonHeight: card?.querySelector('.home-today-menu-btn')?.getBoundingClientRect().height || 0,
          menuAction: card?.querySelector('.home-today-menu-btn')?.getAttribute('data-action') || '',
          menuPopup: card?.querySelector('.home-today-menu-btn')?.getAttribute('aria-haspopup') || '',
          cardWithinViewport: !!cardRect && cardRect.left >= 0 && cardRect.right <= innerWidth && cardRect.bottom <= innerHeight,
          headline: document.getElementById('homeWeekBlockIndicator')?.textContent?.trim() || '',
          headerFits: !!metaRect && metaRect.left >= 0 && metaRect.right <= innerWidth,
          primaryHeight: primary?.getBoundingClientRect().height || 0,
          primaryBeforeRail: primary?.getBoundingClientRect().bottom <= document.getElementById('homeWeekDays').getBoundingClientRect().top,
          quickActionsPresent: !!document.getElementById('homeQuickActions'),
          metricsCard: !!document.querySelector('#homeModules .home-metrics[data-home-card="strengthWeek"]'),
          firstRunVisible: !!document.getElementById('homeFirstRun') && !document.getElementById('homeFirstRun').hidden,
          weekTrack: !!weekHost?.querySelector('.home-week-progress__track, .home-week-progress__pct'),
          insightInsideModules: !!insight && !!modules && modules.contains(insight),
          insightAfterToday: !!(insight && todayMount && (todayMount.compareDocumentPosition(insight) & Node.DOCUMENT_POSITION_FOLLOWING)),
          insightVisible: !!insight && !insight.hidden,
          insightHeight: insight?.getBoundingClientRect().height || 0,
          insightChips: (() => {
            const chips = [...document.querySelectorAll('#homeInsightCard .home-insight__chip')];
            return {
              count: chips.length,
              labels: chips.map((chip) => chip.textContent.trim()),
              heights: chips.map((chip) => Math.round(chip.getBoundingClientRect().height)),
              insideGroup: !!document.querySelector('#homeInsightCard [role="group"][aria-label="Ask the coach"]'),
            };
          })(),
          readiness: (() => {
            const row = document.querySelector('#homeReadiness .today-card__readiness');
            if (!row) return null;
            const box = row.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return {
              text: row.textContent.replace(/\s+/g, ' ').trim(),
              aria: row.getAttribute('aria-label') || '',
              height: Math.round(box.height),
              reachable: !!hit && (row === hit || row.contains(hit)),
            };
          })(),
          nextUp: document.getElementById('homeWeekNext')?.textContent?.trim() || '',
          nextUpVisible: (document.getElementById('homeWeekNext')?.getBoundingClientRect().height || 0) > 0,
          metaText: card?.querySelector('.today-card__meta')?.textContent?.trim() || '',
          weekLogged: document.getElementById('homeWeekCount')?.textContent?.trim() || '',
          weekFinished: document.getElementById('homeWeekFinished')?.textContent?.trim() || '',
          weekLoggedHidden: !document.getElementById('homeWeekCount'),
          weekFinishedVisible: !!document.getElementById('homeWeekFinished') && document.getElementById('homeWeekFinished').getBoundingClientRect().height > 0,
          weekCompletionInHeading: !!document.querySelector('#homeWeekLabel')?.closest('.home-week__heading-line')?.querySelector('#homeWeekFinished'),
          weekRangeClipped: (() => {
            const range = document.getElementById('homeWeekRange');
            return !!range && range.scrollWidth > range.clientWidth + 1;
          })(),
          inFocusCards: document.querySelectorAll('#strengthBarChart, #runBarChart, #homeInFocus').length,
          glanceGrids: document.querySelectorAll('#glanceGrid').length,
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      });
      ok(layout.state === 'ready' && layout.compact, `${theme} ${width}px renders the compact ready Today card`);
      ok(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),? \d{1,2} [A-Z][a-z]+$/.test(layout.headline), `${theme} ${width}px date line is the calendar day (got "${layout.headline}")`);
      ok(!/^Week \d/.test(layout.headline), `${theme} ${width}px date line never claims a program week`);
      ok(layout.headerFits, `${theme} ${width}px keeps the dated header inside the viewport`);
      ok(layout.primaryBeforeRail, `${theme} ${width}px puts the primary action before the weekly overview`);
      ok(layout.primaryCount === 1 && layout.primaryHeight >= 48, `${theme} ${width}px has one Today primary action at 48px+ (${layout.primaryHeight})`);
      ok(layout.previewRows === 0 && layout.toggles === 0, `${theme} ${width}px never duplicates the exercise prescription on Home`);
      ok(layout.facts.some((f) => f.value === '1' && f.label === 'exercise')
        && layout.facts.some((f) => f.value === '2' && f.label === 'working sets')
        && layout.facts.some((f) => /^~\d+$/.test(f.value) && f.label === 'min est.'),
      `${theme} ${width}px states compact facts and an estimate (${JSON.stringify(layout.facts)})`);
      ok(/Today Card Test/.test(layout.metaText) && /Week 1 of 4 · Working Sets/.test(layout.metaText),
        `${theme} ${width}px names programme, week and phase once (${layout.metaText})`);
      ok(/View workout details on Train/.test(layout.details) && layout.detailsAction === 'switch-tab' && layout.detailsTarget === 'workout'
        && layout.titleButtonHeight >= 44,
      `${theme} ${width}px links the full prescription to Train through the workout title without a separate row`);
      ok(layout.actionsCount === 2 && layout.menuButtonHeight >= 44 && layout.menuAction === 'workout-options' && layout.menuPopup === 'menu',
        `${theme} ${width}px keeps one primary start plus a 44px contextual workout menu`);
      ok(!layout.quickActionsPresent, `${theme} ${width}px removes the redundant bottom History quick action`);
      ok(layout.firstRunVisible ? !layout.metricsCard : layout.metricsCard,
        `${theme} ${width}px shows weekly performance once beyond first run, or the honest start-here card`);
      ok(layout.insightInsideModules && layout.insightAfterToday && layout.insightVisible && layout.insightHeight >= 44,
        `${theme} ${width}px renders the coach module after Today at 44px or taller`);
      ok(layout.insightChips.count === 2 && layout.insightChips.insideGroup, `${theme} ${width}px offers both ask-the-coach chips in one named group`);
      ok(layout.insightChips.labels.includes('Train today?') && layout.insightChips.labels.includes('How recovered am I?'),
        `${theme} ${width}px names the coach questions (${layout.insightChips.labels.join(' · ')})`);
      ok(layout.insightChips.heights.every((h) => h >= 44), `${theme} ${width}px coach chips meet 44px (${layout.insightChips.heights.join(', ')})`);

      await page.getByRole('button', { name: 'Train today?' }).click();
      const answered = await page.evaluate(() => {
        const el = document.getElementById('coachAnswer');
        return {
          hidden: !!el?.hidden,
          text: el?.textContent?.trim() || '',
          live: el?.getAttribute('aria-live') || '',
        };
      });
      ok(!answered.hidden && answered.text.length > 20, `${theme} ${width}px answers "Train today?" (${answered.text})`);
      ok(answered.live === 'polite', `${theme} ${width}px announces the coach answer`);

      ok(/1 exercise|1 exercise/.test(`${layout.facts[0].value} ${layout.facts[0].label}`), `${theme} ${width}px facts name the planned exercise count`);
      ok(layout.nextUpVisible && /^Next up · /.test(layout.nextUp), `${theme} ${width}px names the next planned session (${layout.nextUp})`);
      ok(!!layout.readiness, `${theme} ${width}px shows the readiness row in Recovery & wellness`);
      if (layout.readiness) {
        ok(/^Readiness (?:limited signal|\d+)/.test(layout.readiness.aria), `${theme} ${width}px names the readiness read ("${layout.readiness.aria}")`);
        ok(/Limited signal|Developing read|Ready|Moderate|Peak|Low|Rest Advised/.test(layout.readiness.text), `${theme} ${width}px states the readiness status (${layout.readiness.text})`);
        if (/Limited signal/.test(layout.readiness.text)) {
          ok(!/\/ 100/.test(layout.readiness.text), `${theme} ${width}px never pairs Limited signal with a precise x/100 score`);
        }
        ok(layout.readiness.height >= 44, `${theme} ${width}px readiness row meets 44px`);
        const readinessHit = await page.evaluate(() => {
          const row = document.querySelector('#homeReadiness .today-card__readiness');
          if (!row) return false;
          row.scrollIntoView({ block: 'center' });
          const box = row.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          const okHit = !!hit && (row === hit || row.contains(hit));
          window.scrollTo(0, 0);
          return okHit;
        });
        ok(readinessHit, `${theme} ${width}px readiness row is reachable and not covered`);
      }
      ok(layout.cardWithinViewport, `${theme} ${width}px keeps the complete Today decision in the first viewport`);
      ok(layout.inFocusCards === 0, `${theme} ${width}px removes the In Focus cards`);
      ok(layout.glanceGrids === 0, `${theme} ${width}px removes the repeated At-a-Glance grid`);
      ok(!layout.overflow, `${theme} ${width}px has no horizontal overflow`);
      ok(/^\d+ of \d+ planned days? finished$/.test(layout.weekFinished), `${theme} ${width}px week overview names the planned-days finished basis ("${layout.weekFinished}")`);
      ok(layout.weekLoggedHidden && layout.weekFinishedVisible, `${theme} ${width}px equal weekly counts show finished once`);
      ok(layout.weekCompletionInHeading && !layout.weekTrack, `${theme} ${width}px combines completion with the heading and omits percentage/bar repeats`);
      ok(!layout.weekRangeClipped, `${theme} ${width}px shows the whole week range`);
      await todayFit(page, `${theme} ${width}px ready`);

      await page.locator('.home-week-day.is-today').click();
      const selected = await page.evaluate(() => {
        const card = document.querySelector('#homeTodayCard .today-card');
        const cell = document.querySelector('.home-week-day.is-today');
        const options = card?.querySelector('[data-action="workout-options"]');
        return {
          cellPressed: cell?.getAttribute('aria-pressed') === 'true',
          cellCurrent: cell?.getAttribute('aria-current') === 'date',
          noDisclosure: !card?.querySelector('[data-action="toggle-today-card"]'),
          optionsHeight: options?.getBoundingClientRect().height || 0,
          detail: document.getElementById('homeWeekDetail')?.textContent?.replace(/\s+/g, ' ').trim() || '',
          cardStable: !!document.querySelector('#homeTodayCard .today-card[data-today-state="ready"]'),
        };
      });
      ok(selected.cellPressed && selected.cellCurrent, `${theme} ${width}px selected today is pressed and marked as the current date`);
      ok(selected.noDisclosure, `${theme} ${width}px compact Home needs no exercise disclosure`);
      ok(selected.optionsHeight >= 44, `${theme} ${width}px Workout options meets 44px (${selected.optionsHeight}px)`);
      ok(selected.detail === '', `${theme} ${width}px selecting today does not repeat the scheduled summary below the week`);
      ok(selected.cardStable, `${theme} ${width}px selecting today keeps the session sheet stable`);
      await context.close();
    }
  }

  // A long workout stays compact on Home; the complete ordered prescription and
  // single disclosure live on Train, at default and doubled text.
  for (const [width, theme, scale] of [[390, 'light', 1], [320, 'dark', 2]]) {
    const label = `${width}px ${theme} ${scale === 2 ? '200%' : 'default'} long workout`;
    const { context, page } = await openState({ state: 'ready', width, theme, height: scale === 2 ? 1100 : 844, longWorkout: true, pastWeek: true });
    if (scale === 2) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(200);
    const compact = await page.evaluate(() => {
      const card = document.querySelector('#homeTodayCard .today-card');
      return {
        rows: card?.querySelectorAll('.today-card__preview-row').length || 0,
        toggles: card?.querySelectorAll('[data-action="toggle-today-card"]').length || 0,
        facts: [...(card?.querySelectorAll('.home-today-fact') || [])].map((fact) => `${fact.querySelector('strong')?.textContent?.trim()} ${fact.querySelector('span')?.textContent?.trim()}`),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    ok(compact.rows === 0 && compact.toggles === 0, `${label}: Home stays compact for a six-exercise day`);
    ok(compact.facts.some((line) => /^6 exercises$/.test(line)) && compact.facts.some((line) => /^12 working sets$/.test(line))
      && compact.facts.some((line) => /^~\d+ min est\.$/.test(line)),
      `${label}: Home facts state all six exercises and twelve sets (${compact.facts.join(' | ')})`);
    ok(!compact.overflow, `${label}: Home has no horizontal overflow`);
    await todayFit(page, label, { requirePrimary: false });
    const persisted = () => page.evaluate((key) => JSON.stringify(JSON.parse(localStorage.getItem(key)).weeks), STORAGE_KEY);
    const before = await persisted();
    await page.locator('#homeTodayCard .home-today-title-btn').click();
    await page.waitForSelector('#view-workout.active #trainLanding .today-card');
    const rowNames = () => page.locator('#trainLanding .today-card__preview-row:visible .today-card__preview-name').allTextContents();
    const show = page.getByRole('button', { name: 'Show all 6 exercises', exact: true });
    ok(JSON.stringify(await rowNames()) === JSON.stringify(LONG_WORKOUT.slice(0, 3)), `${label}: Train shows the first three exercises initially`);
    ok(await show.evaluate((el) => el.getBoundingClientRect().height >= 44 && el.getAttribute('aria-expanded') === 'false'), `${label}: Train keeps an explicit 44px full-workout disclosure`);
    await show.click();
    const hide = page.getByRole('button', { name: 'Show fewer exercises', exact: true });
    ok(JSON.stringify(await rowNames()) === JSON.stringify(LONG_WORKOUT), `${label}: all six exercises appear in plan order on Train`);
    ok((await page.locator('#trainLanding .today-card__preview-target:visible').allTextContents()).every((target) => target === '2 × 8'), `${label}: every exercise keeps its real prescription`);
    ok(await page.locator('#trainLanding .today-card__preview-detail:visible').count() > 0, `${label}: expanded view includes available last-time results`);
    ok(await hide.getAttribute('aria-expanded') === 'true' && await hide.getAttribute('aria-controls') === 'trainTodayWorkoutList' && await page.locator('#trainLanding [data-action="toggle-today-card"]').count() === 1, `${label}: one explicit disclosure controls the Train list`);
    ok(await page.locator('#view-workout.active').count() === 1 && await page.locator('#trainLanding .tl-today__primary').count() === 1, `${label}: stays on Train with one primary action`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${label}: no page-level horizontal overflow on Train`);
    await hide.focus();
    await hide.click();
    ok((await rowNames()).length === 3 && await show.isVisible(), `${label}: collapses back to three exercises`);
    ok(await page.evaluate(() => document.activeElement?.getAttribute('data-action') === 'toggle-today-card'), `${label}: collapse keeps focus on the disclosure`);
    ok(await persisted() === before, `${label}: expanding and collapsing never change stored training`);
    await context.close();
  }

  // ---- 200% text on the real Home: no page overflow, dates remain usable ------
  for (const width of [320, 390]) {
    const { context, page } = await openState({ state: 'ready', width, height: 1100 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(450);
    const zoom = await page.evaluate(() => {
      const days = document.getElementById('homeWeekDays');
      const cells = [...(days?.querySelectorAll('.home-week-day') || [])];
      const labels = [...document.querySelectorAll('.nav-item > span:last-child')]
        .map((el) => el.getBoundingClientRect());
      const range = document.getElementById('homeWeekRange');
      const today = days?.querySelector('.home-week-day.is-today');
      const daysRect = days?.getBoundingClientRect();
      const todayRect = today?.getBoundingClientRect();
      return {
        scrolls: !!days && days.scrollWidth > days.clientWidth + 1,
        overflowX: days ? getComputedStyle(days).overflowX : '',
        cellsOverlap: cells.some((cell, i) => i > 0
          && cell.getBoundingClientRect().left < cells[i - 1].getBoundingClientRect().right - 0.5),
        todayVisible: !!daysRect && !!todayRect
          && todayRect.left >= daysRect.left - 1 && todayRect.right <= daysRect.right + 1,
        rangeClipped: !!range && range.scrollWidth > range.clientWidth + 1,
        navOverlap: labels.some((rect, i) => i > 0 && rect.left < labels[i - 1].right - 0.5),
        navSizes: [...document.querySelectorAll('.nav-item')].map((el) => parseFloat(getComputedStyle(el).fontSize)),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    ok(!zoom.scrolls || zoom.overflowX === 'auto',
      `${width}/200% text: the week row scrolls locally only when needed (${zoom.scrolls}/${zoom.overflowX})`);
    ok(!zoom.cellsOverlap, `${width}/200% text: week cells never overlap`);
    ok(zoom.todayVisible, `${width}/200% text: today stays visible in the week row`);
    ok(!zoom.rangeClipped, `${width}/200% text: the week range is not clipped`);
    ok(!zoom.navOverlap, `${width}/200% text: bottom-nav labels do not overlap`);
    ok(zoom.navSizes.every((size) => size >= 12), `${width}/200% text: nav labels keep the 12px floor (${zoom.navSizes.join(', ')})`);
    ok(!zoom.overflow, `${width}/200% text: no page-level horizontal overflow`);
    await context.close();
  }

  // ---- The safety escalation is ONE row; Today stays in the first screen ----
  // docs/UI_REVIEW.md #3: the expanded overtraining card was 342px tall at
  // 390x844, pushing the week strip to 459px and Today to 603px. The evidence,
  // advice and actions now live in a disclosure; the banner is one row and the
  // collapsed Today card stacks its action below the text so nothing ellipsises.
  for (const [width, scale] of [[320, 1], [390, 1], [390, 2]]) {
    const label = `${width}px ${scale === 2 ? '200%' : 'default'}`;
    const { context, page } = await openState({ state: 'warning', width, height: scale === 2 ? 1100 : 844 });
    if (scale === 2) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForFunction(() => {
      const card = document.getElementById('homeOvertrainingCard');
      return !!card && card.style.display !== 'none' && card.getBoundingClientRect().height > 0;
    });
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => {
      const card = document.getElementById('homeOvertrainingCard');
      const details = document.getElementById('homeOvertrainingDetails');
      const summary = card?.querySelector('.home-alert-summary');
      const desc = document.getElementById('homeOvertrainingDesc');
      const today = document.getElementById('homeTodayCard');
      const nav = document.querySelector('.bottom-nav');
      const nodes = [...document.querySelectorAll('#homeOvertrainingCard .home-alert-summary__title, #homeOvertrainingCard .home-alert-summary__sub, .today-card__title, .today-card__meta, .today-card__preview--workout')];
      const clipped = nodes.filter((el) => {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      }).map((el) => ({ className: String(el.className), text: (el.textContent || '').trim().slice(0, 50) }));
      const text = (card?.textContent || '').toLowerCase();
      return {
        cardH: Math.round(card.getBoundingClientRect().height),
        summaryH: Math.round(summary.getBoundingClientRect().height),
        open: !!details?.open,
        descVisible: !!desc && desc.getBoundingClientRect().height > 0 && !details?.open === false,
        todayBottom: Math.round(today.getBoundingClientRect().bottom),
        navTop: Math.round(nav?.getBoundingClientRect().top || innerHeight),
        clipped,
        medicalMentions: (text.match(/medical/g) || []).length,
        signals: card?.querySelectorAll('.ot-signal').length || 0,
      };
    });
    ok(await page.locator('#homeInsightLine').isHidden(), `${label}: safety suppression hides the coach line`);
    ok(before.cardH <= (scale === 1 ? 80 : 200), `${label}: the safety banner is one row (${before.cardH}px)`);
    ok(before.summaryH >= 44, `${label}: the safety summary is a real target (${before.summaryH}px)`);
    ok(!before.open, `${label}: the evidence starts collapsed`);
    ok(!before.descVisible, `${label}: the advice is not visible while collapsed`);
    ok(before.clipped.length === 0, `${label}: banner/Today text is not clipped (${JSON.stringify(before.clipped)})`);
    ok(before.medicalMentions <= 1, `${label}: the medical disclaimer is stated once (${before.medicalMentions})`);
    if (scale === 1) ok(before.todayBottom <= before.navTop, `${label}: Today is fully above the nav with a warning (${before.todayBottom} vs ${before.navTop})`);

    await page.click('#homeOvertrainingDetails summary');
    const opened = await page.evaluate(() => {
      const card = document.getElementById('homeOvertrainingCard');
      const details = document.getElementById('homeOvertrainingDetails');
      const desc = document.getElementById('homeOvertrainingDesc');
      const dismiss = card?.querySelector('.home-alert-dismiss');
      const actions = [dismiss].filter(Boolean).map((b) => Math.round(b.getBoundingClientRect().height));
      return {
        open: !!details?.open,
        descVisible: !!desc && desc.getBoundingClientRect().height > 0,
        signals: card?.querySelectorAll('.ot-signal').length || 0,
        advisory: !!document.getElementById('homeDeloadSuggestionCard'),
        deloadButton: !!document.getElementById('homeOvertrainingDeload'),
        mutationControls: document.querySelectorAll('[data-action="execute-deload-week"], [data-action="close-deload-modal"]').length,
        family: card?.querySelectorAll('.home-alert-dismiss').length || 0,
        dismissFilled: !!dismiss && dismiss.classList.contains('btn-action-block'),
        actions,
      };
    });
    ok(opened.open, `${label}: tapping the banner opens the evidence`);
    ok(opened.descVisible && opened.signals >= 2, `${label}: the opened banner shows the advice and signals`);
    ok(!opened.advisory, `${label}: the retired advisory deload card is absent`);
    ok(!opened.deloadButton && opened.mutationControls === 0, `${label}: the warning has no direct programme mutation`);
    ok(opened.family === 1, `${label}: the warning keeps exactly one dismiss action`);
    ok(!opened.dismissFilled, `${label}: dismiss is the quiet action`);
    ok(opened.actions.every((h) => h >= 44), `${label}: the dismiss action meets 44px (${opened.actions.join(', ')})`);
    await page.click('#homeOvertrainingCard .home-alert-dismiss');
    await page.waitForTimeout(200);
    const dismissed = await page.evaluate(() => {
      const card = document.getElementById('homeOvertrainingCard');
      const today = document.getElementById('homeTodayCard');
      return {
        hidden: !card || card.style.display === 'none',
        focus: document.activeElement === today,
        locked: document.body.classList.contains('sheet-scroll-locked'),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    ok(dismissed.hidden, `${label}: dismiss removes the warning`);
    ok(dismissed.focus, `${label}: dismiss returns focus to Today`);
    ok(!dismissed.locked, `${label}: dismiss leaves no scroll lock`);
    ok(!dismissed.overflow, `${label}: dismiss leaves no horizontal overflow`);
    await context.close();
  }

  // The header shows the calendar date and the session owns its plan context.
  {
    const { context, page } = await openState({ state: 'ready' });
    const header = await page.evaluate(() => ({
      headline: document.getElementById('homeWeekBlockIndicator')?.textContent?.trim() || '',
      context: (document.querySelector('#homeTodayCard .today-card__meta')?.innerText || '').replace(/\s+/g, ' ').trim(),
      headerMeta: document.querySelector('.home-header-meta')?.innerText || '',
      quickActionsPresent: !!document.getElementById('homeQuickActions'),
      historyLinks: document.querySelectorAll('#view-home [data-action="open-activities"]').length,
      primaryCtas: document.querySelectorAll('#homePrimaryCta').length,
      weekDays: document.querySelectorAll('.home-week-day').length,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    ok(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),? \d{1,2} [A-Z][a-z]+$/.test(header.headline), `Home headline is the calendar day (got "${header.headline}")`);
    ok(!/^Week \d/.test(header.headline), 'Home headline never claims a program week');
    ok(/Week 1 of 4 · Working Sets/.test(header.context) && !/Week 1/.test(header.headerMeta),
      `the session shows week and phase once (${header.context})`);
    ok(!header.quickActionsPresent, 'Home removes the separate bottom quick-action row');
    ok(await page.locator('#view-home [data-action="start-empty-workout"]').count() === 0,
      'Home leaves Empty workout to Train');
    ok(header.historyLinks <= 1, `Home keeps at most one History entry point (${header.historyLinks})`);
    ok(await page.locator('#homeRecovery #qaCheckin').isVisible(), 'Check-in lives with Recovery & wellness');
    ok(header.primaryCtas === 1, 'Home still offers exactly one primary Start');
    ok(header.weekDays === 7, 'Home still renders the seven-day rail');
    ok(!header.overflow, 'the Home header does not overflow the viewport');
    await context.close();
  }

  const expected = {
    in_progress: 'Resume workout',
    completed: 'Review workout',
    rest: 'Review wellness check-in',
    unresolved: 'Resume workout',
  };
  for (const [state, label] of Object.entries(expected)) {
    const { context, page } = await openState({ state });
    ok(await page.locator('.today-card').getAttribute('data-today-state') === state, `${state} state is explicit`);
    ok((await page.locator('#homePrimaryCta').textContent())?.trim() === label, `${state} state uses "${label}"`);
    if (state === 'completed') {
      ok(await page.locator('.session-summary').count() === 0, 'completed Today stays compact without the full session body map');
      const doneFacts = (await page.locator('#homeTodayCard .home-today-facts').innerText()).replace(/\s+/g, ' ').trim();
      ok(/2\s+working sets/.test(doneFacts) && /1\s+exercise/.test(doneFacts), `completed Today shows compact real session facts (${doneFacts})`);
      ok(await page.locator('#homeTodayCard .home-today-menu-btn').count() === 1, 'completed Today keeps secondary actions in the contextual menu');
    }
    if (state === 'unresolved') {
      ok(await page.locator('#homeTodayCard .today-card__secondary, #homeChooseWorkout').count() === 0,
        'unresolved work does not show a separate competing another-workout link');
    }
    await todayFit(page, `${state} state`);
    if (state === 'in_progress') {
      const rail = await page.evaluate(() => ({
        logged: document.getElementById('homeWeekCount')?.textContent?.trim() || '',
        finished: document.getElementById('homeWeekFinished')?.textContent?.trim() || '',
        bothVisible: !document.getElementById('homeWeekCount').hidden && !document.getElementById('homeWeekFinished').hidden,
      }));
      ok(/^· 1 of \d+ planned days? logged$/.test(rail.logged), `in-progress rail is logged, not done ("${rail.logged}")`);
      ok(/^0 of \d+ planned days? finished$/.test(rail.finished), `in-progress rail has 0 finished ("${rail.finished}")`);
      ok(rail.bothVisible, 'partial work displays both logged and finished counts');
    }
    await context.close();
  }

  {
    const { context, page } = await openState({ state: 'ready' });
    const overview = await page.evaluate(() => ({
      hasPrevNext: !!document.querySelector('#view-home [data-action="home-week-prev"], #view-home [data-action="home-week-next"], #view-home [data-action="home-week-today"]'),
      label: document.getElementById('homeWeekLabel')?.textContent?.trim() || '',
      days: document.querySelectorAll('#homeWeekDays .home-week-day').length,
      detailVisible: !!document.getElementById('homeWeekDetail') && document.getElementById('homeWeekDetail').getBoundingClientRect().height > 0,
      weekHistoryButton: !!document.querySelector('#view-home .home-week__history[data-action="open-activities"]'),
      quickHistory: !!document.querySelector('#homeQuickActions [data-action="open-activities"]'),
      insightVisible: !!document.getElementById('homeInsightCard') && !document.getElementById('homeInsightCard').hidden,
    }));
    ok(!overview.hasPrevNext && overview.label === 'This week' && overview.days === 7 && !overview.detailVisible
      && !overview.weekHistoryButton && !overview.quickHistory,
    `Home weekly overview is one concise current calendar week without duplicate today/History entries (${JSON.stringify(overview)})`);
    ok(overview.insightVisible, 'the coach module stays visible beside the compact current-week overview');
    await context.close();
    const withHistory = await openState({ state: 'ready', pastWeek: true });
    const historyCount = await withHistory.page.locator('#view-home [data-action="open-activities"]').count();
    ok(historyCount === 1, `Home exposes one History entry point through Recent activity (${historyCount})`);
    await withHistory.page.locator('#view-home [data-action="open-activities"]').click();
    await withHistory.page.waitForSelector('#activitiesScreen', { state: 'visible' });
    ok(true, 'the single Home History action opens the activity history destination');
    await withHistory.context.close();
  }

  {
    const { context, page } = await openState({ state: 'ready' });
    await page.locator('#homePrimaryCta').click();
    ok(await page.locator('#view-workout').evaluate((el) => el.classList.contains('active')), 'Start workout opens Train');
    ok(await page.locator('#cockpitDaySelectorBar .day-pill.active').getAttribute('data-day') === todayDay, 'Start workout selects the calendar day');
    ok(await page.locator('#cockpitActiveHead').isVisible(), 'one Home tap opens the active workout header');
    ok(await page.locator('#startWorkoutBtn').isHidden(), 'one Home tap removes the second Start gate');
    const record = await page.evaluate(([key, day]) => {
      const s = JSON.parse(localStorage.getItem(key));
      const week = s.weeks[s.currentWeek];
      return { status: week.sessionStatus[day], date: week.dates[day], start: localStorage.getItem('hybrid_workoutStartTime'), key: localStorage.getItem('hybrid_workoutSessionKey'), completed: Object.values(week.lifts[day]).flat().filter(set => set.c).length };
    }, [STORAGE_KEY, todayDay]);
    ok(record.status === 'in_progress' && record.date === todayISO && record.completed === 0, 'Start persists an unfinished session on the real date without fabricating a logged set');
    ok(!!record.start && !!record.key, 'Start binds the existing session clock');
    const activeSettings = page.locator('.cockpit-active-settings');
    ok(await activeSettings.isVisible() && (await activeSettings.boundingBox()).height >= 44, 'a direct Home start still exposes workout-wide Settings');
    await activeSettings.click();
    await page.locator('#workoutSettingsSheet.active').waitFor();
    await page.locator('#workoutSettingsSheet [data-action="close-workout-settings"]').click();
    ok(await page.locator('#cockpitActiveHead').isVisible(), 'closing workout Settings returns to the same active session');
    await page.locator('.nav-item[data-target="home"]').click();
    ok((await page.locator('#homePrimaryCta').textContent())?.trim() === 'Resume workout', 'returning Home offers Resume even before the first set');
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#homePrimaryCta').click();
    ok(await page.locator('#cockpitActiveHead').isVisible() && await page.locator('#startWorkoutBtn').isHidden(), 'one-tap Resume works after reload');
    const resumed = await page.evaluate(() => ({ start: localStorage.getItem('hybrid_workoutStartTime'), key: localStorage.getItem('hybrid_workoutSessionKey') }));
    ok(resumed.start === record.start && resumed.key === record.key, 'Resume retains the original clock and session key');
    await context.close();
  }

  {
    const { context, page } = await openState({ state: 'run_only' });
    ok((await page.locator('#homePrimaryCta').textContent())?.trim() === 'Open run session', 'a run-only day offers the run panel, not a gym timer');
    await page.locator('#homePrimaryCta').click();
    ok(await page.locator('#trainCockpit').isVisible() && await page.locator('#startWorkoutBtn').isHidden(), 'run-only opens the cockpit without a strength start');
    ok(await page.evaluate(() => !localStorage.getItem('hybrid_workoutStartTime')), 'opening a run does not start the strength clock');
    await context.close();
  }

  {
    const { context, page } = await openState({ state: 'completed' });
    await page.locator('#homePrimaryCta').click();
    await page.waitForSelector('#activitiesScreen', { state: 'visible' });
    ok(await page.locator('#activitiesScreen .activity-detail-shell').isVisible(), 'Review workout opens the canonical activity detail');
    await context.close();
  }

  {
    const { context, page } = await openState({ state: 'no_plan' });
    ok(await page.locator('#view-program').evaluate((el) => el.classList.contains('active')), 'missing active plan opens the safe Plans recovery surface');
    ok((await page.locator('.active-prog-card--recovery').textContent())?.includes('logged history is still safe'), 'plan recovery explains that history is safe');
    await context.close();
  }

  {
    const { context, page } = await openState({ state: 'unresolved' });
    await page.locator('#homePrimaryCta').click();
    ok(await page.locator('#view-workout').evaluate((el) => el.classList.contains('active')), 'Resume opens Train');
    ok(await page.locator('#cockpitDaySelectorBar .day-pill.active').getAttribute('data-day') === otherDay, 'Resume restores the unresolved workout day');
    await context.close();
  }

  {
    const { context, page } = await openState({ state: 'ready', pastWeek: true });
    await page.locator('.home-week-day.is-today').click();
    ok(await page.locator('#view-home.active').count() === 1, 'today date stays on Home');
    ok(await page.locator('#homeTodayCard .today-card[data-today-state="ready"]').count() === 1, 'today stays stable while selecting a date');
    const other = page.locator('#homeWeekDays .home-week-day:not(.is-today)').first();
    await other.click();
    await page.waitForTimeout(80);
    const detail = await page.locator('#homeWeekDetail').innerText();
    ok(await page.locator('#homeTodayCard .today-card').isVisible()
      && await page.locator('#homeTodayCard .today-card[data-today-state="ready"]').count() === 1,
      'Today remains stable while inspecting another date in the compact week');
    ok(detail.length > 0 && !/Start workout/.test(detail), 'another date shows a concise observational detail, never a Start');
    ok(await page.locator('#homeInsightCard').isVisible(), 'inspecting another current-week date keeps the coaching module');
    await page.locator('.home-week-day.is-today').click();
    ok(await page.locator('#homeWeekDetail').innerText().then((text) => text.trim() === ''),
      'returning to today leaves the secondary detail empty instead of repeating Today');
    await context.close();
  }

  {
    const { context, page } = await openState({ state: 'completed' });
    await page.locator('.home-week-day.is-today').click();
    ok(await page.locator('#view-home.active').count() === 1, 'completed today stays on Home');
    ok(await page.locator('.today-card[data-today-state="completed"]').count() === 1, 'completed today shows the Today summary');
    await context.close();
  }

  {
    // A genuinely empty profile: no completed work and no weigh-in. One honest
    // start-here card instead of four cards of dashes.
    const { context, page } = await openState({ state: 'ready' });
    ok(await page.locator('#homeFirstRun').isVisible(), 'a first run shows the start-here card');
    ok(await page.locator('#homeHybridSection').count() === 0
      && await page.locator('#homeStrengthWeekCard, #homeMetrics').count() === 0
      && await page.locator('#homeBalanceCard').count() === 0, 'a first run omits the empty metrics/hybrid modules');
    ok(await page.locator('#homeBodyweightCard').count() === 0, 'a first run omits the empty bodyweight module');
    ok(await page.locator('#homeModules [data-home-card="recovery"], #homeRecoveryMount [data-home-card="recovery"]').count() === 1,
      'a first run keeps the useful baseline readiness module');
    ok((await page.locator('#homeFirstRun button').boundingBox()).height >= 44, 'the first-run action meets 44px');
    await context.close();
  }

  {
    // Any logged work ends the first run and restores the real cards.
    const { context, page } = await openState({ state: 'in_progress' });
    ok(await page.locator('#homeFirstRun').isHidden(), 'logged work ends the first run');
    ok(await page.locator('#homeModules .home-metrics[data-home-card="strengthWeek"]').isVisible(),
      'logged work restores the weekly performance metrics');
    ok(await page.locator('#homeBodyweightCard').count() === 0, 'no weigh-in means no empty bodyweight section');
    ok(await page.locator('#homeBalanceCard').count() <= 1, 'training balance renders only with real split data');
    await context.close();
  }

  {
    const { context, page } = await openState({ state: 'ready', hideWeekStrip: true });
    const hidden = await page.evaluate(() => {
      const strip = document.getElementById('homeWeekStrip');
      return {
        hiddenClass: !!strip?.classList.contains('home-card-hidden'),
        height: strip?.getBoundingClientRect().height || 0,
      };
    });
    ok(hidden.hiddenClass && hidden.height === 0, 'hiding the weekly overview removes only that module');
    ok(await page.locator('#homeTodayCard .today-card').isVisible(), 'the pinned Today decision survives a hidden weekly overview');
    ok(await page.locator('#homePrimaryCta').isVisible(), 'the primary action survives a hidden weekly overview');
    await context.close();
  }

  {
    // The daily check-in is the one readiness input the athlete supplies; it
    // had no entry point on a training day. It must be a real 44px control that
    // opens the wellness form, and it must stop asking once the day is logged.
    const { context, page } = await openState({ state: 'ready' });
    const checkIn = page.locator('#qaCheckin');
    ok(await checkIn.isVisible(), 'the check-in quick action is on Home');
    ok((await checkIn.boundingBox()).height >= 44, 'the check-in quick action meets 44px');
    ok(/✓ Done today/.test(await page.locator('#qaCheckinSub').textContent()), 'a logged check-in shows its done state');
    await checkIn.click();
    await page.waitForSelector('#wellnessFormSection');
    const savedCheckin = await page.evaluate(() => ({
      visible: (document.getElementById('wellnessFormSection')?.getBoundingClientRect().height || 0) > 0,
      saved: !!document.querySelector('#wellnessFormSection .rec-wellness--saved'),
      edit: !!document.getElementById('wellnessEditBtn'),
      form: !!document.getElementById('wellnessSaveBtn'),
      rows: [...document.querySelectorAll('#wellnessFormSection .rec-wellness__observation')].map((row) => ({
        label: row.querySelector('dt')?.textContent?.trim() || '',
        value: row.querySelector('dd')?.textContent?.trim() || '',
      })),
    }));
    ok(savedCheckin.visible && savedCheckin.saved && savedCheckin.edit && !savedCheckin.form,
      'a logged check-in opens its compact completed state');
    ok(savedCheckin.rows.some((row) => row.label === 'Mood' && row.value === '4 / 5')
      && savedCheckin.rows.some((row) => row.label === 'Soreness' && row.value === '2 / 5'),
      'the completed state shows the recorded observations');
    await page.click('#wellnessEditBtn');
    await page.waitForSelector('#wellnessSleepInput');
    ok(await page.locator('#wellnessFormSection .rec-wellness').isVisible(),
      'Edit check-in opens the form');
    await context.close();
  }

  {
    // The same rest day without a saved check-in still asks for the check-in.
    const seed = fixture({ state: 'rest', theme: 'dark' });
    seed.wellnessLog = [];
    const { context, page } = await openState({ state: 'rest', customState: seed });
    ok((await page.locator('#homePrimaryCta').textContent())?.trim() === 'Log wellness check-in',
      'a rest day with no check-in still offers Log');
    await context.close();
  }

  {
    // Sleep-only is a real observation even though readiness's wellness
    // component only uses mood/soreness; Home must still show it as done.
    const seed = fixture({ state: 'rest', theme: 'dark' });
    seed.wellnessLog = [{ date: todayISO, sleep: 0, sleepObserved: true }];
    const { context, page } = await openState({ state: 'rest', customState: seed });
    ok(/✓ Done today/.test(await page.locator('#qaCheckinSub').textContent()),
      'a sleep-only check-in shows its done state');
    ok((await page.locator('#homePrimaryCta').textContent())?.trim() === 'Review wellness check-in',
      'a sleep-only check-in changes the rest action to Review');
    await context.close();
  }

  {
    // With the Recovery module off the check-in is not offered: the readiness
    // form it opens belongs to that module (data-module hides the entry point).
    const { context, page } = await openState({ state: 'ready' });
    await page.evaluate(() => document.documentElement.setAttribute('data-module-recovery', 'off'));
    const hidden = await page.evaluate(() => {
      const btn = document.getElementById('qaCheckin');
      return getComputedStyle(btn).display === 'none' || btn.getBoundingClientRect().height === 0;
    });
    ok(hidden, 'a disabled Recovery module removes the check-in entry point');
    await context.close();
  }
  {
    // A rest that outlived a tab switch: the countdown had no UI outside the
    // cockpit, so checking History mid-rest meant guessing when to return.
    const { context, page } = await openState({ state: 'in_progress' });
    await page.evaluate(() => {
      const now = Date.now();
      localStorage.setItem('hybrid_restTimer_v1', JSON.stringify({
        v: 1, lift: 'EZ-Bar Curl', working: true, duration: 90, total: 90,
        paused: false, remaining: 90, endsAt: now + 90_000, savedAt: now,
      }));
    });
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.locator('.nav-item[data-target="home"]').click();
    await page.waitForSelector('#view-home.active');
    ok(await page.locator('#homeRestPill').isVisible(), 'a rest that outlived a tab switch shows on Home');
    ok((await page.locator('#homeRestPill').boundingBox()).y < (await page.locator('#homeTodayCard').boundingBox()).y, 'a live rest is above Today');
    const clock1 = (await page.locator('#homeRestPillClock').textContent())?.trim() || '';
    ok(/^1:[0-5]\d$/.test(clock1), `the pill states the remaining rest (${clock1})`);
    const pillBtn = page.locator('#homeRestPill .home-rest-pill__btn');
    ok(/remaining/.test((await pillBtn.getAttribute('aria-label')) || ''), 'the pill names its remaining time for a screen reader');
    ok((await pillBtn.boundingBox()).height >= 44, 'the rest pill meets 44px');
    await pillBtn.click();
    ok(await page.locator('#view-workout').evaluate((el) => el.classList.contains('active')), 'the pill returns to the workout');
    ok(await page.locator('#trainCockpit').isVisible(), 'the pill returns directly to the cockpit, not Train landing');
    await context.close();
  }

  {
    // A finished rest leaves no pill behind.
    const { context, page } = await openState({ state: 'in_progress' });
    await page.evaluate(() => {
      const now = Date.now();
      localStorage.setItem('hybrid_restTimer_v1', JSON.stringify({
        v: 1, lift: 'EZ-Bar Curl', paused: false, remaining: 5, total: 90,
        endsAt: now - 5_000, savedAt: now - 10_000,
      }));
    });
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.locator('.nav-item[data-target="home"]').click();
    await page.waitForSelector('#view-home.active');
    ok(await page.locator('#homeRestPill').isHidden(), 'a finished rest never resurrects a pill on Home');
    await context.close();
  }
  {
    // A local-only app: the JSON export is the only copy of this device's
    // training. The reminder must be rare, dismissible, and honest about age.
    const { context, page } = await openState({ state: 'ready', backupNudge: true });
    const nudge = page.locator('#homeBackupNudge');
    ok(await nudge.isVisible(), 'a stale backup is raised on Home');
    ok(/Last backup 20 days ago/.test((await page.locator('#homeBackupNudgeText').textContent()) || ''), 'the nudge states how old the backup is');
    ok((await page.locator('#homeBackupNudge .home-backup-nudge__export').boundingBox()).height >= 44, 'the export action meets 44px');
    ok((await page.locator('#homeBackupNudge .home-backup-nudge__dismiss').boundingBox()).height >= 44, 'the dismiss control meets 44px');
    await page.locator('#homeBackupNudge .home-backup-nudge__dismiss').click();
    ok(await nudge.isHidden(), 'dismissing the backup reminder hides it');
    const stored = await page.evaluate(() => {
      const raw = localStorage.getItem('hybrid_engine_v2_state');
      return raw ? JSON.parse(raw).backupNudgeDismissedAt : undefined;
    });
    ok(typeof stored === 'string' && stored.length > 0, 'the dismissal is remembered');
    await context.close();
  }

  // ---- TI2: one grounded coaching action on Home ---------------------------
  // The card keeps its established place after Today/quick actions; the action,
  // evidence and quiet route must survive every width, both themes and 200%.
  {
    const expected = {
      missed: {
        action: 'Start with your next planned workout.',
        evidence: 'In the past 14 days, 3 of 6 scheduled strength sessions had no workout logged.',
        link: 'View this week’s plan',
      },
      return: {
        // 35 days is inside the 15–41 day ease-back stage; 42+ days is the
        // choose-a-starting-load restart stage.
        action: 'Ease back into this plan.',
        evidence: 'Last strength workout in this plan was 35 days ago.',
        link: 'View last workout',
      },
      effortLong: {
        action: 'Review your effort before adding weight.',
        evidence: '4 of 5 rated sets for CableCrossoverVariationWithExtremeGripAndRangeXYZQ were within 1 rep of failure across 2 workouts.',
        link: 'View latest workout',
      },
    };
    for (const [mode, width, theme, scale] of [
      ['missed', 320, 'light', 1], ['missed', 390, 'dark', 1], ['missed', 412, 'light', 1],
      ['missed', 390, 'light', 2], ['effortLong', 320, 'dark', 1],
    ]) {
      const label = `TI2 ${mode} ${width}px ${theme}${scale === 2 ? ' 200%' : ''}`;
      const { context, page } = await openState({
        customState: coachingState(mode, theme), clockMs: COACH_CLOCK,
        width, height: scale === 2 ? 1200 : 844,
      });
      if (scale === 2) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(350);
      const seen = await page.evaluate(() => {
        const card = document.getElementById('homeInsightCard');
        const line = document.getElementById('homeInsightLine');
        const nodes = ['homeInsightText', 'homeInsightEvidence', 'homeInsightAction']
          .map((id) => document.getElementById(id));
        const clipped = nodes.filter((el) => el && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
          .map((el) => el.id);
        return {
          cardVisible: !!card && !card.hidden,
          lineVisible: !!line && !line.hidden,
          action: document.getElementById('homeInsightText')?.textContent || '',
          evidence: document.getElementById('homeInsightEvidence')?.textContent || '',
          link: document.getElementById('homeInsightAction')?.textContent || '',
          linkHeight: line?.getBoundingClientRect().height || 0,
          clipped,
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          overflowers: [...document.querySelectorAll('body *')]
            .filter((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && el.scrollWidth > el.clientWidth + 2 && cs.overflowX === 'visible'; })
            .slice(0, 6).map((el) => `${el.tagName}#${el.id}.${String(el.className).slice(0, 40)}:${el.scrollWidth}/${el.clientWidth}@${Math.round(el.getBoundingClientRect().right)}`),
          primaryCount: document.querySelectorAll('#homePrimaryCta').length,
          primaryVisible: (() => {
            const primary = document.getElementById('homePrimaryCta');
            return !!primary && primary.getBoundingClientRect().height >= 48;
          })(),
        };
      });
      ok(seen.cardVisible && seen.lineVisible, `${label}: the one coaching row is visible`);
      ok(seen.action === expected[mode].action, `${label}: action copy is exact (${seen.action})`);
      ok(seen.evidence === expected[mode].evidence, `${label}: evidence copy is exact (${seen.evidence})`);
      ok(seen.link === expected[mode].link, `${label}: the quiet route is named (${seen.link})`);
      ok(seen.linkHeight >= 44, `${label}: the route keeps a 44px target (${seen.linkHeight}px)`);
      ok(seen.clipped.length === 0, `${label}: action and evidence wrap without clipping (${seen.clipped.join(', ')})`);
      ok(!seen.overflow, `${label}: no horizontal overflow (${seen.overflowers.join(' | ')})`);
      ok(seen.primaryCount === 1 && seen.primaryVisible, `${label}: the Home primary CTA is unchanged`);
      await context.close();
    }
  }

  // Opening the exact planned week and returning to the invoking row.
  {
    const { context, page } = await openState({
      customState: coachingState('missed', 'light'), clockMs: COACH_CLOCK, width: 390,
    });
    await page.waitForTimeout(900);
    const passiveBefore = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    await page.waitForTimeout(400);
    const passiveAfter = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    ok(passiveBefore === passiveAfter, 'passive coaching refreshes write nothing');

    await page.locator('#homeInsightLine').click();
    await page.waitForSelector('#programDetailScreen', { state: 'visible' });
    const detail = await page.evaluate(() => ({
      tab: document.querySelector('.view-container.active')?.id || '',
      text: document.getElementById('programDetailContent')?.textContent?.replace(/\s+/g, ' ') || '',
    }));
    ok(detail.tab === 'view-program', 'the missed-session route opens Plans');
    ok(/Week 3 of 12/.test(detail.text), 'the missed-session route opens the exact plan week');
    ok(!/Week 1 of 12/.test(detail.text), 'the route does not fall back to the plan start');

    await page.locator('.detail-back-btn').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#view-home.active');
    await page.waitForTimeout(250);
    ok(await page.evaluate(() => document.activeElement?.id === 'homeInsightLine'),
      'keyboard Back restores focus to the Home coaching row');
    ok(await page.locator('#homeInsightText').textContent() === 'Start with your next planned workout.',
      'the Home row is unchanged after Back');

    // Existing Customize still owns visibility.
    await page.locator('.home-customize-btn').click();
    await page.waitForSelector('#customizeSheet.active');
    await page.locator('input[data-customize-card="insight"]').evaluate((el) => el.click());
    await page.waitForTimeout(250);
    ok(await page.locator('#homeInsightCard').isHidden(), 'Customize can hide the coaching card');
    const hidden = await page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      return state.settings?.ui?.home?.hidden || [];
    }, STORAGE_KEY);
    ok(hidden.includes('insight'), 'the Customize choice is persisted');
    await context.close();
  }

  // Exact activity source, Back, and removal of that source.
  {
    const { context, page } = await openState({
      customState: coachingState('return', 'light'), clockMs: COACH_CLOCK, width: 390,
    });
    await page.waitForTimeout(400);
    ok(await page.locator('#homeInsightText').textContent() === 'Ease back into this plan.',
      'the return coaching row is grounded in the saved workout');
    await page.locator('#homeInsightLine').click();
    await page.waitForSelector('#activitiesScreen', { state: 'visible' });
    const activity = await page.evaluate(() => ({
      view: document.getElementById('activitiesScreen')?.getAttribute('data-view') || '',
      title: document.querySelector('#activitiesScreen .recap-title')?.textContent?.trim() || '',
    }));
    ok(activity.view === 'detail', 'the return route opens the exact saved activity');
    ok(activity.title === 'Upper', 'the activity detail names the saved workout');

    await page.locator('#activitiesBack').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#view-home.active');
    await page.waitForTimeout(250);
    ok(await page.evaluate(() => document.activeElement?.id === 'homeInsightLine'),
      'keyboard Back restores focus from the exact activity');

    await page.addInitScript((key) => {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const state = JSON.parse(raw);
      if (state.weeks) delete state.weeks['1'];
      localStorage.setItem(key, JSON.stringify(state));
    }, STORAGE_KEY);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.today-card');
    await page.waitForTimeout(400);
    const stale = await page.evaluate(() => ({
      action: document.getElementById('homeInsightText')?.textContent || '',
      evidence: document.getElementById('homeInsightEvidence')?.textContent || '',
      actionAttr: document.getElementById('homeInsightLine')?.getAttribute('data-action') || '',
    }));
    ok(!/Last strength workout/.test(stale.action + stale.evidence),
      'deleting the source suppresses the stale return action');
    ok(stale.actionAttr !== 'open-activity-detail', 'no dead activity link survives source deletion');
    await context.close();
  }

  // Contextual workout menu: a compact overflow trigger beside the one primary
  // action, anchoring no inline full-width disclosure. The anchored menu is
  // clamped to the viewport, every item is 44px+ and hit-testable, selecting an
  // action closes it before opening the existing sheet, and Android Back
  // dismisses it before navigating away.
  for (const [width, theme, scale] of [
    [320, 'dark', 2], [320, 'light', 2], [390, 'dark', 1], [390, 'light', 1], [412, 'dark', 1], [412, 'light', 2],
  ]) {
    const label = `${width}px ${theme} ${scale === 2 ? '200%' : 'default'} Workout menu`;
    const { context, page } = await openState({
      state: 'ready', width, theme, height: scale === 2 ? 1100 : 900, longWorkout: true,
    });
    if (scale === 2) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(180);
    const readMenu = () => page.evaluate(() => {
      const card = document.querySelector('#homeTodayCard .today-card');
      const trigger = card?.querySelector('[data-action="workout-options"]');
      const menu = document.querySelector('.action-menu[role="menu"]');
      const rect = (el) => {
        const r = el?.getBoundingClientRect();
        return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } : null;
      };
      return {
        activeTab: document.querySelector('.view-container.active')?.id || '',
        expanded: trigger?.getAttribute('aria-expanded') || '',
        popup: trigger?.getAttribute('aria-haspopup') || '',
        triggerHeight: trigger?.getBoundingClientRect().height || 0,
        menu: !!menu,
        menuLabel: menu?.getAttribute('aria-label') || '',
        menuRect: rect(menu),
        viewport: { width: innerWidth, height: innerHeight },
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        inlinePanel: !!document.getElementById('homeWorkoutOptions'),
        items: [...(menu?.querySelectorAll('[role="menuitem"]') || [])].map((el) => {
          const r = el.getBoundingClientRect();
          const x = Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(r.width / 2, 40)));
          const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
          const hit = document.elementFromPoint(x, y);
          return {
            action: el.getAttribute('data-action') || '',
            text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
            left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height,
            visible: r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none',
            clipped: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
            hit: !!hit && (hit === el || el.contains(hit)),
          };
        }),
        focused: document.activeElement?.getAttribute('role') || '',
        scrollY: window.scrollY,
      };
    });
    await page.locator('#homeTodayCard [data-action="workout-options"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(60);
    const closed0 = await readMenu();
    ok(closed0.expanded === 'false' && closed0.popup === 'menu' && closed0.triggerHeight >= 44 && !closed0.menu && !closed0.inlinePanel,
      `${label}: starts closed as a 44px contextual menu with no inline disclosure panel`);
    const scroll0 = closed0.scrollY;
    const primaryBefore = await page.locator('#homePrimaryCta').boundingBox();
    await page.locator('#homeTodayCard [data-action="workout-options"]').click();
    await page.waitForTimeout(220);
    const open1 = await readMenu();
    ok(open1.expanded === 'true' && open1.menu && open1.menuLabel === 'Workout options',
      `${label}: tapping the overflow trigger opens the anchored action menu`);
    ok(open1.items.length === 2 && open1.items.map((item) => item.text).join('|') === 'Choose another workout|Move this workout…',
      `${label}: both secondary actions are present in order (${open1.items.map((item) => item.text).join('|')})`);
    ok(open1.items.every((item) => item.visible && item.height >= 43.5
      && item.left >= 0 && item.right <= open1.viewport.width + 0.5
      && item.top >= 0 && item.bottom <= open1.viewport.height + 0.5
      && !item.clipped && item.hit),
    `${label}: every menu action is fully visible, 44px+, unclipped and hit-testable (${JSON.stringify(open1.items)})`);
    ok(open1.menuRect && open1.menuRect.left >= 0 && open1.menuRect.right <= open1.viewport.width + 0.5
      && open1.menuRect.top >= 0 && open1.menuRect.bottom <= open1.viewport.height + 0.5,
    `${label}: the anchored menu is clamped inside the viewport`);
    ok(!open1.pageOverflow, `${label}: opening the menu does not create page overflow`);
    ok(open1.focused === 'menuitem', `${label}: keyboard focus moves into the menu`);
    const primaryAfter = await page.locator('#homePrimaryCta').boundingBox();
    ok(primaryBefore && primaryAfter && Math.abs(primaryBefore.height - primaryAfter.height) <= 0.75,
      `${label}: the primary Start action stays stable beside the menu`);

    // Android Back dismisses the menu before navigating away.
    const back = await page.evaluate(() => {
      const handled = window.__onAndroidBack();
      const trigger = document.querySelector('#homeTodayCard [data-action="workout-options"]');
      return {
        handled,
        open: !!document.querySelector('.action-menu[role="menu"]'),
        expanded: trigger?.getAttribute('aria-expanded') || '',
        activeTab: document.querySelector('.view-container.active')?.id || '',
        focused: document.activeElement === trigger,
      };
    });
    ok(back.handled === 'handled' && !back.open && back.expanded === 'false' && back.activeTab === 'view-home' && back.focused,
      `${label}: Android Back dismisses the menu, restores focus and stays on Home (${JSON.stringify(back)})`);

    // Choosing an action closes the menu before opening its existing sheet.
    await page.locator('#homeTodayCard [data-action="workout-options"]').click();
    await page.waitForSelector('.action-menu [data-action="open-program-workout-picker"]');
    await page.click('.action-menu [data-action="open-program-workout-picker"]');
    await page.waitForSelector('#programWorkoutPicker.active');
    await page.waitForTimeout(150);
    const picked = await page.evaluate(() => ({
      expanded: document.querySelector('#homeTodayCard [data-action="workout-options"]')?.getAttribute('aria-expanded') || '',
      menu: !!document.querySelector('.action-menu[role="menu"]'),
      sheetActive: !!document.getElementById('programWorkoutPicker')?.classList.contains('active'),
    }));
    ok(picked.expanded === 'false' && !picked.menu && picked.sheetActive,
      `${label}: choosing an action closes the menu and opens its sheet (${JSON.stringify(picked)})`);
    await page.click('#programWorkoutPicker .sheet-close-btn');
    await page.waitForTimeout(160);
    ok(Math.abs((await readMenu()).scrollY - scroll0) <= 1, `${label}: menu interaction keeps the page scroll position`);
    await context.close();
  }

  {
    // On the Android app, automatic backups exist; Home must never nag.
    const { context, page } = await openState({ state: 'ready', backupNudge: true });
    await page.evaluate(() => {
      window.HybridAutoBackupBridge = window.HybridAutoBackupBridge || {};
    });
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.locator('.nav-item[data-target="home"]').click();
    await page.waitForSelector('#view-home.active');
    ok(await page.locator('#homeBackupNudge').isHidden(), 'a build with automatic backups is never nagged');
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(`\nHome Today browser check failed (${failures.length}).`);
  process.exit(1);
}
console.log('\nHome Today browser check passed.');
