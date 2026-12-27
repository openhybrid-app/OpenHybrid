// =============================================================================
// PROGRESS HUB BROWSER CHECK — roadmap Phase 3A
//
// Roadmap §16: the hub is a strength-first band list with ONE home per
// destination. This check verifies the registry contract on the real surface:
// no "More detail" footer, header History/info icons, a Details control on every
// band with a drilldown, the single Reviews Week | Month | Year row, origin-aware
// Back to the band, Customize rows/toggles/reorder/Open, a hidden-section case,
// 44px controls, 320–412px, light/dark and 200% text. V9a adds the
// whole-document 320/200% assertion for the hub and Block Review, plus the
// synthetic athlete's PR badge, long lift names and keyboard-scrollable table.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY, SYNTHETIC_CLOCK_MS } from './lib/synthetic-athlete.mjs';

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
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
const BASE = `http://127.0.0.1:${port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';

const TZ = 'Australia/Sydney';
const realToday = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const addDays = (key, amount) => {
  const date = new Date(`${key}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + amount); return date.toISOString().slice(0, 10);
};
// Monday of the current calendar week, so the fixture always lands inside the
// week the hub is showing regardless of the day this check runs.
const mondayOf = (key) => {
  const dow = (new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  return addDays(key, -dow);
};
const MON = mondayOf(realToday);
// Pin the fixture to the middle of its own week. On a Monday, a Tuesday
// session is in the future and the date-bucketed effort/muscle readers
// correctly exclude it, which made this check fail only on Mondays.
const today = addDays(MON, 2);
const MAIN_CLOCK = Date.parse(`${today}T09:00:00+11:00`);

async function mainContext(browser, options) {
  const context = await createBrowserContext(browser, options);
  await context.addInitScript(pinClock, MAIN_CLOCK);
  return context;
}
// The hub's labels are derived from the pinned clock, so the expectations must
// be too: a hardcoded window goes stale the moment the calendar moves past it
// (and a hardcoded same-month range rejects the week that straddles a month).
const fmtDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekEndKey = addDays(MON, 6);
const weekStartLabel = fmtDay(MON);
const weekEndLabel = fmtDay(weekEndKey);
// "23–29 Nov" within one month; "30 Nov – 6 Dec" across months; the shared
// formatter includes both years when the week straddles New Year.
const PULSE_RANGE = MON.slice(0, 4) !== weekEndKey.slice(0, 4)
  ? `${weekStartLabel} ${MON.slice(0, 4)} – ${weekEndLabel} ${weekEndKey.slice(0, 4)}`
  : weekStartLabel.slice(-3) === weekEndLabel.slice(-3)
    ? `${weekStartLabel.split(' ')[0]}–${weekEndLabel}`
    : `${weekStartLabel} – ${weekEndLabel}`;
// Block Review reviews the four COMPLETED weeks, ending the Sunday before this one.
const BLOCK_END = addDays(MON, -1);
const BLOCK_START = addDays(MON, -28);
const BLOCK_RANGE = `${fmtDay(BLOCK_START)} – ${fmtDay(BLOCK_END)} ${BLOCK_END.slice(0, 4)}`;
const set = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });

// A trained athlete: sessions this week and last week, so every domain has a
// real value AND a real like-for-like comparison to render. One archived week
// sits two weeks back so the navigator can be stepped backwards twice.
function fixture(theme) {
  return {
    schemaVersion: 5, currentWeek: '2', activeProgramId: 'hybrid_engine', activeActivationId: 'current',
    settings: { sex: 'male', name: 'Progress Athlete', theme, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true },
    // Body data INSIDE the selected range, so the Body band renders and its
    // route into Measures can be exercised. Without it the band is absent by
    // design (it only appears when it has something true to say).
    bodyWeightLog: [{ date: addDays(MON, -20), weight: 80 }, { date: addDays(MON, -2), weight: 78.4 }],
    bodyMeasurements: [{ date: addDays(MON, -2), waist: 82, chest: 104, bodyFat: 18 }],
    weeks: {
      '1': {
        dates: { mon: addDays(MON, -7), tue: addDays(MON, -6), wed: addDays(MON, -5) },
        lifts: {
          mon: { 'Bench Press': [set(100, 5, { rir: 2 }), set(100, 5, { rir: 1 }), set(100, 5), set(100, 5, { failure: true })] },
          wed: { 'Back Squat': [set(140, 5, { rir: 3 })] },
        },
        runs: { tue: { dist: '5.0', time: '25:00' } },
      },
      '2': {
        dates: { mon: MON, tue: addDays(MON, 1) },
        lifts: {
          mon: { 'Bench Press': [set(105, 5, { rir: 0 }), set(105, 5, { rir: 4 })] },
          tue: { 'Back Squat': [set(142.5, 5, { rir: 3.5 })] },
        },
        runs: { tue: { dist: '6.0', time: '29:00' } },
      },
      'arch:past:1': {
        dates: { mon: addDays(MON, -14) },
        lifts: { mon: { 'Back Squat': [set(135, 5, { rir: 2 })] } },
      },
      // Inside the 30-day PREVIOUS window, so the comparison ghost has a shape.
      'arch:prev:1': {
        dates: { mon: addDays(MON, -45) },
        lifts: { mon: { 'Back Squat': [set(120, 5)] } },
        runSessions: { mon: [{ sessionId: 'prev-run', dist: '4.0', time: '22:00', type: 'run', source: 'gps' }] },
      },
    },
    wellnessLog: [
      { date: today, sleep: 7.5, mood: 4, soreness: 2 },
      { date: addDays(today, -1), sleep: 8, mood: 4, soreness: 2 },
    ],
  };
}

// TI2: a live, empty calendar week whose prior planned strength sessions were
// missed. Today is Thursday; the next planned gym slot is Friday, so Week in
// Review owns the one coaching row (Home owns it only on the day itself).
function coachingFixture(theme = 'dark') {
  const set = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
  const week = (dates, lifts) => ({
    activationId: 'act_coach', programId: 'week_coaching',
    dates, lifts,
    sessionStatus: Object.fromEntries(Object.keys(lifts).map((day) => [day, 'finished'])),
    runs: {}, runSessions: {}, gymStats: {}, liftMeta: {}, notes: {}, bodyWeight: {},
  });
  return {
    schemaVersion: 5,
    currentWeek: '3',
    weekStartedAt: '2026-11-16',
    activeProgramId: 'week_coaching',
    activeActivationId: 'act_coach',
    activations: [{ id: 'act_coach', programId: 'week_coaching', startWeek: 1, status: 'active' }],
    settings: { sex: 'male',
      name: 'Week Coaching', theme, weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', onboardingComplete: true,
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    },
    customPrograms: [{
      id: 'week_coaching', name: 'Week Coaching', totalWeeks: 12,
      days: {
        mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
        tue: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
        wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
        thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
        fri: { title: 'Lower', lifts: ['Back Squat'], runs: 'Rest', desc: 'Back Squat (4x5)' },
        sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
        sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      },
      weeklyVolModifiers: Object.fromEntries(Array.from({ length: 12 }, (_, index) => [
        String(index + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' },
      ])),
    }],
    weeks: {
      '1': week({ fri: '2026-11-06' }, { fri: { 'Bench Press': [set(100, 4), set(100, 4), set(100, 4), set(100, 4)] } }),
      '2': week({ mon: '2026-11-09' }, { mon: { 'Bench Press': [set(100, 4), set(100, 4), set(100, 4), set(100, 4)] } }),
    },
    loadMetrics: { atl: 0, ctl: 0 },
    hybridScore: { history: [], xp: 0 },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
  };
}

// TI3: a complete four-week schedule with seven of twelve planned strength
// sessions logged. Every saved session completed its saved scope; one run and
// one unrelated one-off remain recorded work without satisfying the plan.
function blockReviewFixture(theme = 'light') {
  const program = {
    id: 'block_ti3', name: 'TI3 Block Test', totalWeeks: 8,
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press', 'Back Squat', 'Barbell Row'], runs: 'Rest', desc: 'Upper strength' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Lower', lifts: ['Leg Press'], runs: 'Rest', desc: 'Lower strength' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Standing OHP'], runs: 'Rest', desc: 'Upper strength' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [
      String(index + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' },
    ])),
  };
  const monDates = ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'];
  const wedDates = ['2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18'];
  const bench = [90, 94, 96, 98];
  const squat = [120, 121, 119, 120];
  const row = [60, 62, 64, 66];
  const ohp = [40, 42, 44, 46];
  const weeks = {};
  monDates.forEach((date, index) => {
    const n = String(index + 1);
    const lifts = {
      'Bench Press': [set(bench[index], 1, { tr: '1' })],
      'Back Squat': [set(squat[index], 1, { tr: '1' })],
      'Barbell Row': [set(row[index], 1, { tr: '1' })],
      'Standing OHP': [set(ohp[index], 1, { tr: '1' })],
    };
    const wedLogged = index !== 2;
    weeks[n] = {
      activationId: 'act_block', programId: 'block_ti3',
      dates: { mon: date, ...(wedLogged ? { wed: wedDates[index] } : {}) },
      lifts: { mon: lifts, ...(wedLogged ? { wed: { 'Leg Press': [set(100 + index, 5, { tr: '5' })] } } : {}) },
      sessionStatus: { mon: 'finished', ...(wedLogged ? { wed: 'finished' } : {}) },
      sessionSummary: {
        mon: { plannedSets: 4, completedSets: 4, finishedAt: `${date}T10:00:00Z` },
        ...(wedLogged ? { wed: { plannedSets: 1, completedSets: 1, finishedAt: `${wedDates[index]}T10:00:00Z` } } : {}),
      },
      runs: {}, runSessions: {}, gymStats: {}, liftMeta: {}, notes: {}, bodyWeight: {},
    };
  });
  weeks['1'].runSessions = { fri: [{ sessionId: 'block-run-fri', localDate: '2026-10-30', type: 'run', dist: '5', time: '25:00', source: 'gps' }] };
  weeks['block-oneoff'] = {
    activationId: 'act_block', programId: 'block_ti3',
    dates: { wed: '2026-11-11' },
    lifts: { wed: { 'Leg Press': [set(100, 5), set(100, 5), set(100, 5), set(100, 5)] } },
    sessionStatus: { wed: 'finished' }, sessionSummary: {},
    sessionId: 'block-oneoff', sessionKind: 'empty',
    runs: {}, runSessions: {}, gymStats: {}, liftMeta: {}, notes: {}, bodyWeight: {},
  };
  return {
    schemaVersion: 5, currentWeek: '5', weekStartedAt: '2026-11-23',
    activeProgramId: 'block_ti3', activeActivationId: 'act_block',
    activations: [{ id: 'act_block', programId: 'block_ti3', startWeek: 1, startedAt: '2026-10-26T09:00:00Z', status: 'active' }],
    settings: { sex: 'male',
      name: 'Block Athlete', theme, weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', onboardingComplete: true,
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    },
    customPrograms: [program],
    weeks,
    loadMetrics: { atl: 0, ctl: 0 }, hybridScore: { history: [], xp: 0 },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
  };
}

// A 50-character unbroken custom exercise name. Athlete data must wrap, never
// widen the page; the seasonal contexts assert that at 320 and 412.
const LONG_EXERCISE = 'CableCrossoverVariationWithExtremeGripAndRangeXYZQ';

// A calendar year of training for the seasonal Year in Review: one strength +
// run week in each month of 2026, a three-day January streak and two e1RM PRs
// (Bench Press and the long-named custom lift in June). January is the busiest
// month. Week keys use the real numeric programme slots plus `arch:*` keys for
// the imported/archived January days, not fixture-only names.
function yearReviewFixture({ weightUnit = 'kg', distanceUnit = 'km', theme = 'dark' } = {}) {
  const weeks = {};
  const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  months.forEach((month, i) => {
    const date = `2026-${month}-10`;
    const longSets = [set(i === 5 ? 20 : 10, 10), set(i === 5 ? 20 : 10, 10)];
    weeks[String(i + 1)] = {
      dates: { mon: date },
      lifts: { mon: {
        'Back Squat': [set(100, 5)],
        'Bench Press': [set(i === 5 ? 110 : 100, 5)],
        ...(i === 0 || i === 5 ? { [LONG_EXERCISE]: longSets } : {}),
      } },
      runs: { mon: { dist: '5.0', time: '25:00' } },
    };
  });
  // Two more consecutive January days: a three-day streak inside 2026. Archived
  // keys mirror an imported week, which is a real storage shape.
  weeks['arch:streak:1'] = { dates: { tue: '2026-01-11' }, lifts: { tue: { 'Back Squat': [set(100, 5), set(100, 5)] } } };
  weeks['arch:streak:2'] = { dates: { wed: '2026-01-12' }, lifts: { wed: { 'Back Squat': [set(100, 5), set(100, 5)] } } };
  return {
    schemaVersion: 5, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'current',
    settings: { sex: 'male',
      name: 'Year Athlete', theme, weightUnit, distanceUnit,
      weekStartDay: 'mon', onboardingComplete: true,
    },
    weeks,
  };
}

// The hub is a top-level destination; drive it the way the bottom nav does.
async function openHub(page) {
  await page.evaluate(() => {
    const cta = document.createElement('button');
    cta.setAttribute('data-action', 'open-analytics');
    cta.setAttribute('data-context', 'hub');
    cta.style.display = 'none';
    document.body.appendChild(cta);
    cta.click();
    cta.remove();
  });
}

async function clickCenteredProgressControl(page, control) {
  const position = await control.evaluate(async (row) => {
    // Finish the hub's entry motion before measuring. Locator.click() can
    // auto-scroll on an actionability retry, changing the origin we measured.
    const entryAnimations = row.closest('.analytics-section')?.getAnimations() || [];
    await Promise.all(entryAnimations.map((animation) => animation.finished));
    row.scrollIntoView({ block: 'center', behavior: 'instant' });
    const rect = row.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (!row.contains(document.elementFromPoint(x, y))) {
      throw new Error(`Progress control is not hittable at its center: ${row.textContent.trim()}`);
    }
    return { x, y, top: rect.top, scroll: window.scrollY };
  });
  await page.mouse.click(position.x, position.y);
  return position;
}

/**
 * The app page is a secure context, so Chromium exposes Web Share and the card
 * takes that path instead of downloading. Pin the fallback so the browser
 * contract can assert the real PNG download.
 */
async function disableWebShare(page) {
  await page.evaluate(() => {
    for (const name of ['share', 'canShare']) {
      try { Object.defineProperty(navigator, name, { value: undefined, configurable: true }); } catch (_) {}
    }
  });
}

// Wait for a navigator label with a short, explicit timeout so a stuck step
// fails the check instead of hanging the suite.
async function waitForNavLabel(page, expected) {
  return page.waitForFunction(
    (label) => document.getElementById('weekNavLabel')?.textContent?.trim() === label,
    expected,
    { timeout: 2000 },
  ).then(() => true).catch(() => false);
}

// Open Review → Stats on a pinned day. Off-season the Year section settles by
// hiding itself; in-season it settles by rendering content.
async function openYearReview(browser, { todayISO, width, theme = 'dark', weightUnit = 'kg', distanceUnit = 'km' }, failures) {
  const label = `year review ${width}px/${weightUnit}`;
  const context = await mainContext(browser, { viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: theme });
  await context.addInitScript(pinClock, Date.parse(`${todayISO}T09:00:00+11:00`));
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(yearReviewFixture({ weightUnit, distanceUnit, theme }))]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(message.text()) && !/net::ERR_/.test(message.text())) errors.push(message.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await disableWebShare(page);
  await openHub(page);
  await page.waitForSelector('#analytics-hub.active .pg-band');
  await page.click('.pg-reviews__seg[data-context="weekly-review"]', { timeout: 2000 }).catch(() => failures.push(`${label}: Review row did not open`));
  await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 }).catch(() => failures.push(`${label}: Review did not open`));
  await page.click('#analytics-weekly-review [data-an-tab="year"]', { timeout: 2000 }).catch(() => failures.push(`${label}: Year tab did not open`));
  await page.waitForFunction(() => {
    const el = document.getElementById('yearReviewContainer');
    return !!el && (el.hidden === true || el.children.length > 0);
  }, null, { timeout: 4000 }).catch(() => failures.push(`${label}: Year in Review never settled`));
  return { context, page, errors };
}

async function readYearReview(page) {
  return page.$eval('#analytics-weekly-review', (section, longName) => {
    const el = document.getElementById('yearReviewContainer');
    const heading = el?.querySelector('h2.section-header');
    return {
      exists: !!el,
      hidden: el?.hidden === true,
      display: el ? getComputedStyle(el).display : 'missing',
      height: el ? el.getBoundingClientRect().height : 0,
      headingText: heading?.textContent?.trim() || '',
      headingHeight: heading ? heading.getBoundingClientRect().height : 0,
      yearHeadings: [...section.querySelectorAll('h2.section-header')]
        .filter((node) => node.textContent.trim() === 'Year in Review')
        .map((node) => ({ display: getComputedStyle(node).display, height: node.getBoundingClientRect().height })),
      text: el?.textContent?.replace(/\s+/g, ' ').trim() || '',
      sectionText: section.textContent || '',
      statLabels: [...(el?.querySelectorAll('.wrev-stats .wrev-stat__k') || [])].map((node) => node.textContent.trim()),
      statValues: [...(el?.querySelectorAll('.wrev-stats .wrev-stat__v') || [])].map((node) => node.textContent.trim()),
      containerOverflow: !!el && el.scrollWidth > el.clientWidth + 1,
      documentOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      heatmap: (() => {
        const heat = document.getElementById('yearHeatmapContainer');
        if (!heat) return { exists: false };
        return {
          exists: true,
          hidden: heat.hidden === true || getComputedStyle(heat).display === 'none',
          height: heat.getBoundingClientRect().height,
          heading: heat.querySelector('h2.section-header')?.textContent?.trim() || '',
          months: heat.querySelectorAll('.pg-year__month').length,
          days: heat.querySelectorAll('[data-action="open-activities-day"]').length,
          shaded: heat.querySelectorAll('.pg-year__cell--l1, .pg-year__cell--l2, .pg-year__cell--l3, .pg-year__cell--l4').length,
          unmeasured: heat.querySelectorAll('.pg-year__cell--logged:not(.pg-year__cell--measured)').length,
          text: heat.textContent?.replace(/\s+/g, ' ').trim().slice(0, 160) || '',
          overflow: heat.scrollWidth > heat.clientWidth + 1,
        };
      })(),
      longNameVisible: !!el && el.textContent.includes(longName),
      weeklyReviewVisible: (() => {
        const weekly = document.getElementById('weeklyReviewContainer');
        return !!weekly && weekly.getBoundingClientRect().height > 0;
      })(),
    };
  }, LONG_EXERCISE);
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const failures = [];
try {
  for (const [width, theme] of [[320, 'dark'], [390, 'light'], [412, 'dark']]) {
    const context = await mainContext(browser, { viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: theme });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture(theme))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(message.text()) && !/net::ERR_/.test(message.text())) errors.push(message.text());
    });

    await page.goto(BASE, { waitUntil: 'networkidle' });
    await disableWebShare(page);
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band');

    const seen = await page.$eval('#analytics-hub', (section) => {
      const bands = [...section.querySelectorAll('.pg-band')];
      return {
        bands: bands.map((band) => band.getAttribute('data-band')),
        // Every measured band must carry a headline value and no empty chart
        // shell. Reviews is a Week | Month | Year row, not a measurement, so it
        // is the one band with no headline to show.
        values: bands
          // Reviews is a Week | Month | Year row, not a measurement: it has no
          // headline to show (Pulse, and every data band, do).
          .filter((band) => band.getAttribute('data-band') !== 'reviews')
          .map((band) => band.querySelector('.pg-band__value')?.textContent?.trim() || ''),
        rangeChips: section.querySelectorAll('[data-pg-range]').length,
        selectedRange: section.querySelector('[data-pg-range][aria-pressed="true"]')?.getAttribute('data-pg-range') || '',
        footerLinks: section.querySelectorAll('.hub-link--quiet, .hub-group, .an-method').length,
        hasMethod: !!section.querySelector('.hub-head details.pg-method'),
        headerHistory: !!section.querySelector('.hub-head [data-action="open-activities"]'),
        summaryCells: section.querySelectorAll('.pg-summary .pg-summary__cell').length,
        summaryVolume: section.querySelector('.pg-summary [data-context="strength-volume"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        overviewHero: !!section.querySelector('.pg2-hero'),
        overviewSummaryInside: !!section.querySelector('.pg2-hero .pg-summary'),
        overviewSummaryCount: section.querySelectorAll('.pg2-hero .pg-summary').length + section.querySelectorAll(':scope > .pg-summary').length,
        storyCharts: section.querySelectorAll('.pg2-chart__svg').length,
        storyMetrics: [...section.querySelectorAll('[data-pg-story-metric]')].map((node) => `${node.getAttribute('data-pg-story-metric')}:${node.getAttribute('aria-pressed')}`).join(','),
        recordCards: section.querySelectorAll('.pg2-record').length,
        mapMounted: !!section.querySelector('.pg2-map .session-map'),
        mapMuscles: section.querySelectorAll('.pg2-map .pg2-muscle').length,
        previousRunBars: section.querySelectorAll('[data-band="endurance"] .pg-stack__col--prev').length,
        muscleGhostNote: !!section.querySelector('[data-band="muscles"] .pg-stack__ghost-note'),
        detailHeads: [...section.querySelectorAll('.pg-band__head--detail')].map((node) => node.getAttribute('data-context')),
        reviews: [...section.querySelectorAll('[data-band="reviews"] .pg-reviews__seg')].map((node) => node.getAttribute('data-context')),
        // The Pulse band replaced the old week hero: same contract, same
        // assertions — the top of the page names the SELECTED week in real
        // dates and follows the navigator.
        hasWeekHero: !!section.querySelector('[data-band="pulse"]'),
        weekHeroText: section.querySelector('[data-band="pulse"]')?.textContent?.trim() || '',
        heroEyebrow: section.querySelector('[data-band="pulse"] .pg-band__sub')?.textContent?.trim() || '',
        weekScale: section.querySelector('.ph-weeks__scale')?.textContent?.trim() || '',
        // The week label must name the real Monday–Sunday range, not a program week.
        sub: section.querySelector('.hub-sub')?.textContent?.trim() || '',
        // Name the offender: a bare "horizontal overflow" costs a whole run to
        // diagnose, and the culprit is usually one wide element.
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        overflowBy: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        overflowers: (() => {
          const vw = document.documentElement.clientWidth;
          const out = [];
          for (const el of document.querySelectorAll('#view-analytics *')) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) continue;
            if (rect.right <= vw + 1) continue;
            out.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(' ').join('.')}|${Math.round(rect.left)}→${Math.round(rect.right)}`);
            if (out.length >= 5) break;
          }
          return out;
        })(),
        smallControls: [...section.querySelectorAll('button')].filter((button) => {
          const box = button.getBoundingClientRect(); return box.width > 0 && box.height > 0 && box.height < 43;
        }).length,
      };
    });
    console.log(`Progress hub ${width}px/${theme}:`, JSON.stringify(seen, null, 0));

    // The bands ARE Progress now. Once an athlete has logged anything, every
    // enabled and visible band renders — a band with nothing in this range says
    // so in place instead of vanishing, so a Customize switch can never look
    // broken. Only a fully empty profile falls back to Pulse + Reviews.
    if (seen.bands[0] !== 'pulse') failures.push(`${width}px: Progress does not open on Pulse (${seen.bands.join(',')})`);
    if (!seen.bands.includes('muscles')) failures.push(`${width}px: no Muscles band despite logged working sets`);
    if (seen.bands.length > 9) failures.push(`${width}px: more bands than the catalogue allows`);
    if (seen.values.some((value) => !value)) failures.push(`${width}px: a band rendered without a headline value`);
    if (seen.rangeChips !== 5) failures.push(`${width}px: expected five range chips 7D/30D/3M/1Y/All (got ${seen.rangeChips})`);
    if (seen.selectedRange !== '30d') failures.push(`${width}px: expected 30d selected (got ${seen.selectedRange})`);
    // One home per destination: the generic footer must not exist in any form.
    if (seen.footerLinks) failures.push(`${width}px: a footer/"More detail" destination survived (${seen.footerLinks})`);
    if (!seen.bands.includes('reviews')) failures.push(`${width}px: no Reviews row`);
    if (seen.reviews.join(',') !== 'weekly-review,monthly-report,year-review') {
      failures.push(`${width}px: Reviews is not Week | Month | Year (${seen.reviews.join(',')})`);
    }
    if (!seen.headerHistory) failures.push(`${width}px: History is not the Progress header icon`);
    // The period summary answers "what did this add up to?" and its Volume cell
    // is the one number that opens the screen owning tonnage.
    if (seen.summaryCells !== 4) failures.push(`${width}px: the period summary has ${seen.summaryCells} cells, not 4`);
    if (!seen.summaryVolume || !/Volume/.test(seen.summaryVolume)) failures.push(`${width}px: the summary Volume cell is missing (${seen.summaryVolume})`);
    // Progress 2.0 overview: one momentum hero owns the summary strip, the
    // interactive metric chips, the record book and the anatomical training map.
    if (!seen.overviewHero) failures.push(`${width}px: missing the Progress 2.0 momentum hero`);
    if (!seen.overviewSummaryInside || seen.overviewSummaryCount !== 1) failures.push(`${width}px: the period summary is not uniquely inside the hero (${seen.overviewSummaryCount})`);
    if (seen.storyCharts !== 1) failures.push(`${width}px: expected one momentum chart (${seen.storyCharts})`);
    if (seen.storyMetrics !== 'volume:true,sets:false,sessions:false') failures.push(`${width}px: overview metric chips wrong (${seen.storyMetrics})`);
    if (seen.recordCards < 1) failures.push(`${width}px: the record book rendered no record cards`);
    if (!seen.mapMounted || seen.mapMuscles < 1) failures.push(`${width}px: the training map is missing its body diagram or muscle rows`);
    // The equal-length previous period is a shape, not only a sentence.
    if (!seen.previousRunBars) failures.push(`${width}px: the Endurance band has no previous-period ghost`);
    if (!seen.muscleGhostNote) failures.push(`${width}px: the Muscles band has no previous-period reference line`);
    if (!seen.detailHeads.length) failures.push(`${width}px: no band has a Details control`);
    if (seen.detailHeads.includes('hybrid-score')) failures.push(`${width}px: Hybrid Score must not be a band detail`);
    // Readiness is the fourth headline metric and now has its Progress home.
    const readinessBand = await page.evaluate(() => {
      const bandEl = document.querySelector('#analytics-hub [data-band="readiness"]');
      return {
        value: bandEl?.querySelector('.pg-band__value')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        done: /Check-in logged today/.test(bandEl?.textContent || ''),
        detail: bandEl?.querySelector('.pg-band__head--detail')?.getAttribute('data-context') || '',
      };
    });
    if (!/\/100/.test(readinessBand.value)) failures.push(`${width}px: Readiness has no score headline (${readinessBand.value})`);
    if (!readinessBand.done) failures.push(`${width}px: Readiness does not confirm today's check-in`);
    if (readinessBand.detail !== 'recovery') failures.push(`${width}px: Readiness header opens "${readinessBand.detail}"`);
    // Measures is the record behind the Body band, and body data is optional —
    // so it needs a route that does not depend on a band rendering.
    // Measures is a Body detail, and the Customize sheet's Body row is the
    // route that does not depend on the range having body data.
    const measuresRoutes = await page.evaluate(() => ({
      band: !!document.querySelector('#analytics-hub [data-band="body"] [data-context="measures"]'),
    }));
    if (!measuresRoutes.band) failures.push(`${width}px: the Body band does not open Measures`);
    // PG9: the per-site strip and the photo library are the record's job. The
    // band links to Measures instead of duplicating them.
    const bodyMoved = await page.evaluate(() => {
      const band = document.querySelector('#analytics-hub [data-band="body"]');
      return {
        entityCells: band?.querySelectorAll('[data-entity]:not(.pg-band__action)').length || 0,
        photos: band?.querySelectorAll('.pg-photos-block').length || 0,
        measures: band?.querySelectorAll('[data-action="open-analytics"][data-context="measures"]').length || 0,
      };
    });
    if (bodyMoved.entityCells || bodyMoved.photos) {
      failures.push(`${width}px: the Body band still duplicates the site strip or photo library`);
    }
    if (!bodyMoved.measures) failures.push(`${width}px: the Body band does not open Measures`);
    // An entered body-fat reading is inspectable on its own trend.
    const bodyFatLink = await page.$('#analytics-hub [data-band="body"] [data-context="measures"][data-entity="bodyFat"]');
    if (!bodyFatLink) failures.push(`${width}px: the Body band does not open the body-fat trend`);
    await page.click('#analytics-hub [data-band="body"] [data-context="measures"]');
    const measuresOpened = await page.waitForSelector('#analytics-measures.active', { timeout: 4000 }).then(() => true).catch(() => false);
    if (!measuresOpened) failures.push(`${width}px: the Body band did not open Measures`);
    else {
      const owns = await page.evaluate(() => ({
        sites: document.querySelectorAll('#analytics-measures [data-ms-site]').length,
        addEntry: !!document.querySelector('#analytics-measures [data-action="open-ms-sheet"]'),
        entries: document.querySelectorAll('#analytics-measures .ms-entries, #analytics-measures .ms-screen__body').length,
      }));
      if (!owns.sites) failures.push(`${width}px: Measures does not own the site control`);
      if (!owns.addEntry || !owns.entries) failures.push(`${width}px: Measures is not the dated record`);
    }
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active', { timeout: 4000 }).catch(() => {});

    // The Muscles band can focus ONE muscle without leaving the hub. A native
    // select keeps 19 options usable; the chart and table answer for that muscle
    // while the rest of the band stays present.
    const muscleFocus = await page.evaluate(() => {
      const select = document.querySelector('#analytics-hub [data-band="muscles"] [data-pg-muscle]');
      return {
        present: Boolean(select),
        values: [...(select?.options || [])].map((option) => option.value),
        height: Math.round(select?.getBoundingClientRect().height || 0),
      };
    });
    if (!muscleFocus.present) failures.push(`${width}px: the Muscles band has no muscle focus`);
    if (muscleFocus.height < 44) failures.push(`${width}px: the muscle focus is ${muscleFocus.height}px`);
    const focusKey = muscleFocus.values.find((value) => value !== 'all');
    if (muscleFocus.present && focusKey) {
      await page.selectOption('#analytics-hub [data-band="muscles"] [data-pg-muscle]', focusKey);
      await page.waitForTimeout(300);
      const focused = await page.evaluate(() => {
        const band = document.querySelector('#analytics-hub [data-band="muscles"]');
        return {
          value: band?.querySelector('[data-pg-muscle]')?.value || '',
          meta: band?.querySelector('.pg-muscle-meta')?.textContent?.trim() || '',
          target: band?.querySelector('.pg-muscle-target')?.textContent?.replace(/\s+/g, ' ').trim() || '',
          action: !!band?.querySelector('.pg-muscle-action'),
          headline: band?.querySelector('.pg-band__value')?.textContent?.trim() || '',
        };
      });
      if (focused.value !== focusKey) failures.push(`${width}px: muscle focus did not stick (${focused.value} vs ${focusKey})`);
      if (!/Rank \d+ of \d+/.test(focused.meta)) failures.push(`${width}px: focused muscle has no rank context (${focused.meta})`);
      if (!/\d+ session/.test(focused.meta)) failures.push(`${width}px: focused muscle has no session frequency (${focused.meta})`);
      if (!/sets\/week/.test(focused.target) || !/typical/.test(focused.target)) failures.push(`${width}px: focused muscle has no weekly reference (${focused.target})`);
      if (!focused.action) failures.push(`${width}px: focused muscle has no action`);
      if (!focused.headline) failures.push(`${width}px: focused muscle has no headline`);
      await page.selectOption('#analytics-hub [data-band="muscles"] [data-pg-muscle]', 'all');
      await page.waitForTimeout(250);
      const reset = await page.$eval('#analytics-hub [data-band="muscles"] [data-pg-muscle]', (el) => el.value).catch(() => '');
      if (reset !== 'all') failures.push(`${width}px: muscle focus did not reset to All (${reset})`);
    }
    if (!seen.hasMethod) failures.push(`${width}px: missing the header "how this is calculated" control`);
    if (!seen.hasWeekHero) failures.push(`${width}px: missing the Pulse band`);
    if (!/session/i.test(seen.weekHeroText)) failures.push(`${width}px: Pulse does not name sessions`);
    if (!seen.sub) failures.push(`${width}px: hub has no subtitle`);
    if (/\d{4}-\d{2}-\d{2}/.test(seen.sub)) failures.push(`${width}px: hub subtitle leaks an ISO date (${seen.sub})`);
    // Pulse is the CURRENT calendar week; the range control is the only time
    // control on the hub, so there is no week navigator to compare against.
    if (seen.heroEyebrow !== PULSE_RANGE) {
      failures.push(`${width}px: Pulse does not name its real calendar-week range (${seen.heroEyebrow} vs ${PULSE_RANGE})`);
    }
    // The method opens from the header icon and explains the real range.
    await page.click('.hub-head details.pg-method > summary');
    const methodOpen = await page.$eval('.pg-method', (el) => el.open && !!el.querySelector('.pg-method__panel')?.getBoundingClientRect().height);
    if (!methodOpen) failures.push(`${width}px: the header method control did not open`);
    await page.click('.hub-head details.pg-method > summary');
    if (seen.overflow) failures.push(`${width}px: page-level horizontal overflow by ${seen.overflowBy}px — ${seen.overflowers.join(' ; ')}`);
    if (seen.smallControls) failures.push(`${width}px: ${seen.smallControls} controls below the 44px target`);

    // The hub has ONE time control: the range bar. A week navigator here would be
    // a second, contradictory answer to "which period am I looking at" — and it
    // only ever governed one band.
    const navVisible = await page.$eval('#analyticsWeekNav', (el) => getComputedStyle(el).display !== 'none')
      .catch(() => false);
    if (navVisible) failures.push(`${width}px: the hub still shows a week navigator beside the range bar`);

    // IM3 — Set effort is one row in the Main exercises band, opens the
    // inherited range, and Back returns to the band.
    const effortRow = page.locator('#analytics-hub [data-band="exercises"] .se-entry');
    if (await effortRow.count() !== 1) {
      failures.push(`${width}px: Main exercises has no Set effort row`);
    } else {
      const { scroll: effortScroll } = await clickCenteredProgressControl(page, effortRow);
      await page.waitForSelector('#analytics-set-effort.active', { timeout: 4000 }).catch(() => {
        failures.push(`${width}px: the Set effort row did not open its detail`);
      });
      const effort = await page.$eval('#analytics-set-effort', (el) => ({
        title: el.querySelector('.se-head h1')?.textContent?.trim() || '',
        hero: el.querySelector('.se-hero__value')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        label: el.querySelector('.se-hero__label')?.textContent?.trim() || '',
        share: el.querySelector('.se-hero__share')?.textContent?.trim() || '',
        missing: el.querySelector('.se-hero__missing')?.textContent?.trim() || '',
        rows: [...el.querySelectorAll('.se-row')].map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
        bars: el.querySelectorAll('.se-row__bar').length,
        trend: el.querySelectorAll('.se-trend__svg').length,
        table: el.querySelectorAll('.pg-data tbody tr').length,
        method: !!el.querySelector('.se-method'),
        chip: document.getElementById('analyticsRangeChip')?.textContent?.trim() || '',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      }));
      if (effort.title !== 'Set effort') failures.push(`${width}px: Set effort h1 is "${effort.title}"`);
      if (effort.hero !== '7 of 9') failures.push(`${width}px: coverage is "${effort.hero}", expected 7 of 9`);
      if (effort.label !== 'working sets rated') failures.push(`${width}px: coverage label is "${effort.label}"`);
      if (effort.share !== '71% at 3 or fewer reps left') failures.push(`${width}px: share is "${effort.share}"`);
      if (!/2 working sets without a rating/.test(effort.missing)) failures.push(`${width}px: missing-set label is "${effort.missing}"`);
      if (effort.rows.length !== 3 || effort.bars !== 3) failures.push(`${width}px: effort split has ${effort.rows.length} rows / ${effort.bars} bars`);
      if (!/0 to 1.*2.*28\.6%/s.test(effort.rows[0] || '')) failures.push(`${width}px: first effort row is "${effort.rows[0]}"`);
      if (!/Over 1 to 3.*3.*42\.8%/s.test(effort.rows[1] || '')) failures.push(`${width}px: second effort row is "${effort.rows[1]}"`);
      if (!/Over 3.*2.*28\.6%/s.test(effort.rows[2] || '')) failures.push(`${width}px: third effort row is "${effort.rows[2]}"`);
      if (effort.trend !== 1) failures.push(`${width}px: the eligible trend did not render`);
      if (effort.table < 2) failures.push(`${width}px: the trend text table is missing`);
      if (!effort.method) failures.push(`${width}px: the method disclosure is missing`);
      if (!/Progress · 30D/.test(effort.chip)) failures.push(`${width}px: Set effort did not inherit 30D (${effort.chip})`);
      if (effort.overflow) failures.push(`${width}px: Set effort overflows horizontally`);
      await page.click('#view-analytics .subview-back-btn');
      await page.waitForSelector('#analytics-hub.active', { timeout: 4000 }).catch(() => {
        failures.push(`${width}px: Back from Set effort did not return to Progress`);
      });
      await page.waitForTimeout(200);
      const effortReturnScroll = await page.evaluate(() => scrollY);
      if (Math.abs(effortReturnScroll - effortScroll) > 2) failures.push(`${width}px: Back from Set effort lost the viewport position (${effortScroll} → ${effortReturnScroll})`);
      const effortFocus = await page.evaluate(() => document.activeElement?.getAttribute('data-set-effort-origin') || '');
      if (effortFocus !== 'hub') failures.push(`${width}px: Back from Set effort did not restore focus (${effortFocus || 'none'})`);
      console.log(`  ${width}px Set effort coverage="${effort.hero}" share="${effort.share}" rows=${effort.rows.length} trend=${effort.trend}`);
    }

    // The momentum metric chips are interactive, persist the preference and
    // keep keyboard focus on the control after the hub re-renders.
    await page.click('#analytics-hub [data-pg-story-metric="sets"]');
    await page.waitForTimeout(250);
    const setsView = await page.evaluate(() => ({
      pressed: document.querySelector('#analytics-hub [data-pg-story-metric="sets"]')?.getAttribute('aria-pressed') || '',
      caption: document.querySelector('#analytics-hub .pg2-hero__figure span')?.textContent?.trim() || '',
      chartMeta: document.querySelector('#analytics-hub .pg2-chart__meta')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      focus: document.activeElement?.getAttribute('data-pg-story-metric') || '',
      stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.ui?.progress?.storyMetric || '',
      announced: document.getElementById('analyticsAnnouncer')?.textContent || '',
    }));
    if (setsView.pressed !== 'true' || setsView.caption !== 'working sets' || !/Working sets/.test(setsView.chartMeta)) {
      failures.push(`${width}px: overview Sets metric did not switch (${JSON.stringify(setsView)})`);
    }
    if (setsView.focus !== 'sets') failures.push(`${width}px: focus left the overview metric chip (${setsView.focus || 'none'})`);
    if (setsView.stored !== 'sets') failures.push(`${width}px: overview metric preference did not persist (${setsView.stored})`);
    if (!/working sets/i.test(setsView.announced)) failures.push(`${width}px: overview metric change was not announced (${setsView.announced})`);
    await page.click('#analytics-hub [data-pg-story-metric="volume"]');
    await page.waitForTimeout(200);

    // Changing the range must change what the bands report.
    const beforeRange = await page.$eval('#analytics-hub [data-band="endurance"]', (el) => el.textContent.trim())
      .catch(() => '');
    await page.click('[data-pg-range="1y"]', { timeout: 2000 });
    await page.waitForTimeout(350);
    const afterRange = await page.$eval('#analytics-hub [data-band="endurance"]', (el) => el.textContent.trim())
      .catch(() => '');
    if (beforeRange && afterRange && beforeRange === afterRange) {
      failures.push(`${width}px: changing the range did not change the Endurance band`);
    }
    const enduranceTrimmed = await page.evaluate(() => ({
      days: document.querySelectorAll('#analytics-hub [data-band="endurance"] .pg-days').length,
      table: document.querySelectorAll('#analytics-hub [data-band="endurance"] .pg-data').length,
    }));
    if (enduranceTrimmed.days || enduranceTrimmed.table) failures.push(`${width}px: the Endurance band still duplicates its detail evidence`);
    const selectedRange = await page.$eval('[data-pg-range][aria-pressed="true"]', (el) => el.getAttribute('data-pg-range'));
    if (selectedRange !== '1y') failures.push(`${width}px: the range control did not mark 1y as pressed (${selectedRange})`);
    // The render replaces the hub, so the keyboard user must be put back on the
    // chip they pressed, and the change must be announced.
    const rangeFocus = await page.evaluate(() => ({
      active: document.activeElement?.getAttribute('data-pg-range') || '',
      announced: document.getElementById('analyticsAnnouncer')?.textContent || '',
    }));
    if (rangeFocus.active !== '1y') failures.push(`${width}px: focus left the range chip after the render (${rangeFocus.active})`);
    if (!/1 year/i.test(rangeFocus.announced)) failures.push(`${width}px: the range change was not announced (${rangeFocus.announced})`);
    await page.click('[data-pg-range="30d"]', { timeout: 2000 });
    await page.waitForTimeout(250);

    // 7D: rolling daily buckets, weekday labels, persistence, and comparison
    // boundaries ending on today.
    await page.click('[data-pg-range="7d"]', { timeout: 2000 });
    await page.waitForTimeout(320);
    const sevenDay = await page.evaluate(() => ({
      selected: document.querySelector('#analytics-hub [data-pg-range][aria-pressed="true"]')?.getAttribute('data-pg-range') || '',
      stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.ui?.progress?.range?.id || '',
      rows: document.querySelectorAll('#analytics-hub .pg2-chart .chart-data tbody tr').length,
      xLabels: [...document.querySelectorAll('#analytics-hub .pg2-chart .ichart__x')].map((node) => node.textContent.trim()),
      eyebrow: document.querySelector('#analytics-hub .pg2-overview .pg2-eyebrow')?.textContent?.trim() || '',
      focus: document.activeElement?.getAttribute('data-pg-range') || '',
      announced: document.getElementById('analyticsAnnouncer')?.textContent || '',
    }));
    if (sevenDay.selected !== '7d' || sevenDay.stored !== '7d') failures.push(`${width}px: 7D range did not select/persist (${JSON.stringify(sevenDay)})`);
    if (sevenDay.rows !== 7) failures.push(`${width}px: 7D chart should have seven daily buckets (${sevenDay.rows})`);
    if (sevenDay.xLabels.length !== 7 || sevenDay.xLabels.some((label) => !/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(label))) {
      failures.push(`${width}px: 7D chart x-axis is not weekday labels (${sevenDay.xLabels.join(',')})`);
    }
    if (!/Last 7 days/.test(sevenDay.eyebrow)) failures.push(`${width}px: 7D eyebrow is "${sevenDay.eyebrow}"`);
    if (sevenDay.focus !== '7d') failures.push(`${width}px: focus left the 7D chip (${sevenDay.focus || 'none'})`);
    if (!/7 days/i.test(sevenDay.announced)) failures.push(`${width}px: 7D change was not announced (${sevenDay.announced})`);

    // Custom dates: invalid order is rejected inline and does not persist; a
    // valid inclusive local range applies and renders daily buckets for short spans.
    await page.click('#analytics-hub [data-pg-custom-toggle]');
    await page.waitForTimeout(150);
    const customOpen = await page.$eval('#analytics-hub .pg-custom', (el) => el.open);
    if (!customOpen) failures.push(`${width}px: the custom date control did not open`);
    await page.fill('#pgCustomStart', today);
    await page.fill('#pgCustomEnd', addDays(MON, -2));
    await page.click('#analytics-hub [data-pg-custom-apply]');
    await page.waitForTimeout(180);
    const invalidCustom = await page.evaluate(() => ({
      hidden: document.querySelector('#analytics-hub .pg-custom__error')?.hidden ?? true,
      text: document.querySelector('#analytics-hub .pg-custom__error')?.textContent?.trim() || '',
      stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.ui?.progress?.range?.id || '',
      open: document.querySelector('#analytics-hub .pg-custom')?.open ?? false,
    }));
    if (invalidCustom.hidden || !/Start date/.test(invalidCustom.text)) failures.push(`${width}px: reversed custom dates were not rejected inline (${JSON.stringify(invalidCustom)})`);
    if (invalidCustom.stored !== '7d') failures.push(`${width}px: an invalid custom range overwrote the stored range (${invalidCustom.stored})`);
    const customStart = addDays(MON, -4);
    const customEnd = addDays(MON, 1);
    await page.fill('#pgCustomStart', customStart);
    await page.fill('#pgCustomEnd', customEnd);
    await page.click('#analytics-hub [data-pg-custom-apply]');
    await page.waitForTimeout(320);
    const customView = await page.evaluate(() => ({
      pressedPresets: [...document.querySelectorAll('#analytics-hub [data-pg-range][aria-pressed="true"]')].length,
      stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.ui?.progress?.range || null,
      rows: document.querySelectorAll('#analytics-hub .pg2-chart .chart-data tbody tr').length,
      active: !!document.querySelector('#analytics-hub .pg-custom.is-active'),
      eyebrow: document.querySelector('#analytics-hub .pg2-overview .pg2-eyebrow')?.textContent?.trim() || '',
      focus: document.activeElement?.hasAttribute('data-pg-custom-toggle') || false,
    }));
    if (customView.pressedPresets !== 0) failures.push(`${width}px: a preset chip stayed selected in custom mode`);
    if (customView.stored?.id !== 'custom' || customView.stored?.startISO !== customStart || customView.stored?.endISO !== customEnd) {
      failures.push(`${width}px: custom range did not persist (${JSON.stringify(customView.stored)})`);
    }
    if (customView.rows !== 6) failures.push(`${width}px: six-day custom range should render six daily buckets (${customView.rows})`);
    if (!customView.active || !/Custom range/.test(customView.eyebrow)) failures.push(`${width}px: custom range is not flagged on the overview (${customView.eyebrow})`);
    if (!customView.focus) failures.push(`${width}px: focus did not return to the calendar control`);
    await page.click('[data-pg-range="30d"]', { timeout: 2000 });
    await page.waitForTimeout(280);

    // Interactive chart: keyboard and mouse scrubbing select points, tooltip
    // updates, and the full-screen chart opens and closes with Escape.
    const chartPlot = page.locator('#analytics-hub .pg2-chart .ichart__plot');
    await chartPlot.focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(120);
    const keyScrub = await page.evaluate(() => {
      const plot = document.querySelector('#analytics-hub .ichart__plot');
      const tip = document.querySelector('#analytics-hub .ichart__tip');
      const plotBox = plot?.getBoundingClientRect();
      const tipBox = tip?.getBoundingClientRect();
      return {
        index: plot?.getAttribute('data-selected-index') || '',
        tip: tip?.textContent?.replace(/\s+/g, ' ').trim() || '',
        tipInsidePlot: !!plot?.querySelector('.ichart__tip'),
        tipPosition: tip ? getComputedStyle(tip).position : '',
        tipBelowPlot: !!plotBox && !!tipBox && tipBox.top >= plotBox.bottom - 1,
        hintPointer: document.querySelector('#analytics-hub .ichart__hint-pointer')?.textContent?.trim() || '',
        hintKeys: document.querySelector('#analytics-hub .ichart__hint-keys')?.textContent?.trim() || '',
      };
    });
    if (keyScrub.index !== '3' || !keyScrub.tip) failures.push(`${width}px: chart keyboard selection failed (${JSON.stringify(keyScrub)})`);
    if (keyScrub.tipInsidePlot || keyScrub.tipPosition === 'absolute' || keyScrub.tipPosition === 'fixed') {
      failures.push(`${width}px: chart inspection readout overlays the plot (${JSON.stringify(keyScrub)})`);
    }
    if (!keyScrub.tipBelowPlot) failures.push(`${width}px: chart inspection readout is not below the plot (${JSON.stringify(keyScrub)})`);
    if (!keyScrub.hintPointer || !keyScrub.hintKeys) failures.push(`${width}px: chart pointer/keyboard hints are not separated (${JSON.stringify(keyScrub)})`);
    const plotBox = await chartPlot.boundingBox();
    if (plotBox) {
      // Drag across the top-left of the plot, clear of the full-screen expand
      // button in the top-right corner; no floating tooltip obstructs it.
      const dragY = plotBox.y + Math.min(24, plotBox.height * 0.12);
      await page.mouse.move(plotBox.x + plotBox.width * 0.45, dragY);
      await page.mouse.down();
      await page.mouse.move(plotBox.x + plotBox.width * 0.05, dragY, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(120);
      const dragIndex = await page.$eval('#analytics-hub .ichart__plot', (el) => el.getAttribute('data-selected-index'));
      if (dragIndex !== '0') failures.push(`${width}px: chart drag did not select the first point (${dragIndex})`);
    } else {
      failures.push(`${width}px: chart plot has no geometry to drag`);
    }
    await page.click('#analytics-hub .pg2-chart [data-ichart-expand]');
    await page.waitForTimeout(180);
    const expanded = await page.evaluate(() => ({
      open: !!document.querySelector('.ichart.is-expanded'),
      backdrop: !!document.querySelector('.ichart-backdrop'),
      role: document.querySelector('.ichart.is-expanded')?.getAttribute('role') || '',
      focus: document.activeElement?.hasAttribute('data-ichart-close') || false,
    }));
    if (!expanded.open || !expanded.backdrop || expanded.role !== 'dialog' || !expanded.focus) {
      failures.push(`${width}px: chart expand did not create a focused full-screen chart (${JSON.stringify(expanded)})`);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(160);
    const collapsed = await page.evaluate(() => ({
      open: !!document.querySelector('.ichart.is-expanded'),
      backdrop: !!document.querySelector('.ichart-backdrop'),
      focus: document.activeElement?.hasAttribute('data-ichart-expand') || false,
    }));
    if (collapsed.open || collapsed.backdrop || !collapsed.focus) failures.push(`${width}px: Escape did not close the expanded chart/restore focus (${JSON.stringify(collapsed)})`);

    // Record book hierarchy and the interactive anatomical training map.
    const visual = await page.evaluate(() => ({
      featured: document.querySelectorAll('#analytics-hub .pg2-record--featured').length,
      supporting: document.querySelectorAll('#analytics-hub .pg2-record--row').length,
      gain: document.querySelector('#analytics-hub .pg2-record--featured .pg2-record__gain')?.textContent?.trim() || '',
      kinds: [...document.querySelectorAll('#analytics-hub .pg2-record__kind')].map((node) => node.textContent.trim()),
      mapGroups: document.querySelectorAll('#analytics-hub .pg2-map [data-pg-anatomy-muscle]').length,
      mapOptions: document.querySelectorAll('#analytics-hub [data-pg-map-muscle] option').length,
      mapFilters: document.querySelectorAll('#analytics-hub [data-pg-muscle-filter]').length,
      mapHeight: Math.round(document.querySelector('#analytics-hub .pg2-map .anatomy-svg')?.getBoundingClientRect().height || 0),
      detail: document.querySelector('#analytics-hub .pg2-map__muscle')?.textContent?.trim() || '',
      contributors: document.querySelectorAll('#analytics-hub .pg2-contrib[data-action="open-analytics"][data-context="exercise"]').length,
      workouts: document.querySelectorAll('#analytics-hub .pg2-contrib[data-action="open-activity-detail"]').length,
      trend: document.querySelectorAll('#analytics-hub .pg2-trend__col').length,
    }));
    if (visual.featured !== 1) failures.push(`${width}px: record book has ${visual.featured} featured cards`);
    if (visual.supporting < 1) failures.push(`${width}px: record book has no supporting records`);
    if (!/^\+\d/.test(visual.gain)) failures.push(`${width}px: featured record has no improvement indicator (${visual.gain})`);
    if (new Set(visual.kinds).size !== visual.kinds.length) failures.push(`${width}px: record book repeats the same kind heading (${visual.kinds.join(' | ')})`);
    if (visual.mapGroups < 19 || visual.mapOptions !== 19 || visual.mapFilters !== 3) {
      failures.push(`${width}px: training map controls incomplete (${JSON.stringify(visual)})`);
    }
    if (visual.mapHeight < 180) failures.push(`${width}px: anatomical map is too small (${visual.mapHeight}px)`);
    if (!visual.detail || visual.contributors < 1 || visual.workouts < 1 || visual.trend !== 8) {
      failures.push(`${width}px: training map detail incomplete (${JSON.stringify(visual)})`);
    }
    // Tap the painted glute region itself — the group's bounding-box centre is
    // the spine gap between the mirrored halves and belongs to the base figure.
    await page.locator('#analytics-hub .pg2-map [data-pg-anatomy-muscle="glutes"] .an-region').first().click();
    await page.waitForTimeout(320);
    const mapTap = await page.evaluate(() => ({
      detail: document.querySelector('#analytics-hub .pg2-map__muscle')?.textContent?.trim() || '',
      select: document.querySelector('#analytics-hub [data-pg-map-muscle]')?.value || '',
      focus: document.activeElement?.hasAttribute('data-pg-map-muscle') || false,
      selected: [...document.querySelectorAll('#analytics-hub .pg2-map [data-pg-anatomy-muscle="glutes"]')].every((node) => node.classList.contains('is-selected')),
      announced: document.getElementById('analyticsAnnouncer')?.textContent || '',
    }));
    if (mapTap.detail !== 'Glutes' || mapTap.select !== 'glutes' || !mapTap.focus || !/Inspecting Glutes/i.test(mapTap.announced)) {
      failures.push(`${width}px: tapping a muscle region did not select it (${JSON.stringify(mapTap)})`);
    }
    if (!mapTap.selected) failures.push(`${width}px: selected muscle region was not marked selected`);
    await page.click('#analytics-hub [data-pg-muscle-filter="direct"]');
    await page.waitForTimeout(280);
    const filtered = await page.evaluate(() => ({
      selected: document.querySelector('#analytics-hub [data-pg-muscle-filter="direct"]')?.getAttribute('aria-pressed') || '',
      focus: document.activeElement?.getAttribute('data-pg-muscle-filter') || '',
      detail: document.querySelector('#analytics-hub .pg2-map__muscle')?.textContent?.trim() || '',
      announced: document.getElementById('analyticsAnnouncer')?.textContent || '',
      value: document.querySelector('#analytics-hub .pg2-map__total')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    }));
    if (filtered.selected !== 'true' || filtered.focus !== 'direct' || !/direct/i.test(filtered.announced)) {
      failures.push(`${width}px: direct muscle filter did not apply (${JSON.stringify(filtered)})`);
    }
    if (filtered.detail !== 'Glutes') failures.push(`${width}px: filtering changed the selected muscle (${filtered.detail})`);
    await page.selectOption('#analytics-hub [data-pg-map-muscle]', 'quads');
    await page.waitForTimeout(280);
    const mapSelect = await page.evaluate(() => ({
      detail: document.querySelector('#analytics-hub .pg2-map__muscle')?.textContent?.trim() || '',
      selected: document.querySelector('#analytics-hub [data-pg-map-muscle]')?.value || '',
      focus: document.activeElement?.hasAttribute('data-pg-map-muscle') || false,
    }));
    if (mapSelect.detail !== 'Quads' || mapSelect.selected !== 'quads' || !mapSelect.focus) {
      failures.push(`${width}px: accessible muscle select did not update/retain focus (${JSON.stringify(mapSelect)})`);
    }
    await page.click('#analytics-hub [data-pg-muscle-filter="all"]');
    await page.waitForTimeout(220);

    // The modality filter must change the surface: Strength collapses Endurance
    // to one 44px row that still states its headline, and the row expands back.
    const focusChips = await page.evaluate(() => ({
      strength: !!document.querySelector('#analytics-hub [data-pg-focus="strength"]'),
      endurance: !!document.querySelector('#analytics-hub [data-pg-focus="endurance"]'),
    }));
    if (focusChips.strength && focusChips.endurance) {
      await page.click('#analytics-hub [data-pg-focus="strength"]');
      await page.waitForTimeout(250);
      const collapsed = await page.evaluate(() => {
        const bandEl = document.querySelector('#analytics-hub [data-band="endurance"]');
        return {
          collapsed: bandEl?.classList.contains('pg-band--collapsed') || false,
          row: bandEl?.querySelector('.pg-collapsed')?.textContent?.replace(/\s+/g, ' ').trim() || '',
          chart: !!bandEl?.querySelector('.pg-stack'),
          active: document.activeElement?.getAttribute('data-pg-focus') || '',
          announced: document.getElementById('analyticsAnnouncer')?.textContent || '',
        };
      });
      if (!collapsed.collapsed) failures.push(`${width}px: Strength focus did not collapse Endurance`);
      if (collapsed.chart) failures.push(`${width}px: the collapsed band still renders its chart`);
      if (!/km run/.test(collapsed.row)) failures.push(`${width}px: the collapsed row lost its headline (${collapsed.row})`);
      if (collapsed.active !== 'strength') failures.push(`${width}px: focus left the focus chip (${collapsed.active})`);
      if (!/strength only/i.test(collapsed.announced)) failures.push(`${width}px: the focus change was not announced (${collapsed.announced})`);

      await page.click('#analytics-hub [data-band="endurance"] .pg-collapsed');
      await page.waitForTimeout(250);
      const expanded = await page.evaluate(() => ({
        collapsed: document.querySelector('#analytics-hub [data-band="endurance"]')?.classList.contains('pg-band--collapsed') || false,
        active: document.activeElement?.getAttribute('data-pg-focus') || '',
        announced: document.getElementById('analyticsAnnouncer')?.textContent || '',
      }));
      if (expanded.collapsed) failures.push(`${width}px: View did not expand the collapsed band`);
      if (expanded.active !== 'all') failures.push(`${width}px: expanding did not return focus to All (${expanded.active})`);
      if (!/all training/i.test(expanded.announced)) failures.push(`${width}px: expanding was not announced (${expanded.announced})`);
    }

    // PG9 scannability: the whole hub is ~3 screens at every phone width, and
    // no single band can grow into a wall. Heights are read from the real DOM.
    const scan = await page.evaluate(() => {
      const bands = [...document.querySelectorAll('#analytics-hub [data-band]')];
      const rows = bands.map((band) => ({ id: band.getAttribute('data-band'), h: Math.round(band.getBoundingClientRect().height) }));
      const total = rows.reduce((sum, row) => sum + row.h, 0);
      return { rows, total, viewports: total / window.innerHeight, tallest: rows.reduce((max, row) => row.h > max.h ? row : max, { id: '', h: 0 }) };
    });
    if (scan.viewports > 3.15) failures.push(`${width}px: the hub is ${scan.viewports.toFixed(2)} screens tall (${scan.total}px)`);
    if (scan.tallest.h > 470) failures.push(`${width}px: the ${scan.tallest.id} band is ${scan.tallest.h}px tall`);

    // Week in Review opens from the single Reviews row.
    const reviewLink = await page.$('.pg-reviews__seg[data-context="weekly-review"]');
    if (!reviewLink) {
      failures.push(`${width}px: Week in Review has no entry point`);
    } else {
      await reviewLink.click({ timeout: 2000 }).catch(() => {
        failures.push(`${width}px: Week in Review did not open`);
      });
      const reviewOpen = await page.waitForSelector('#analytics-weekly-review.active', { timeout: 3000 })
        .then(() => true).catch(() => false);
      if (!reviewOpen) failures.push(`${width}px: Week in Review did not open`);
      await page.click('#analytics-weekly-review [data-an-tab="week"]').catch(() => {});
      await page.waitForSelector('#wrevShareBtn', { timeout: 2000 }).catch(() => {});
      const weekShare = await page.locator('#wrevShareBtn').count();
      if (weekShare !== 1) failures.push(`${width}px: Week in Review has no share action`);
      else {
        const [download] = await Promise.all([
          page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
          page.click('#wrevShareBtn'),
        ]);
        if (!download || !/^openhybrid-week-\d{4}-\d{2}-\d{2}\.png$/.test(download.suggestedFilename())) {
          failures.push(`${width}px: the week card did not download (${download?.suggestedFilename?.() || 'none'})`);
        }
      }
      await page.evaluate(() => document.querySelector('.bottom-nav [data-target="analytics"]')?.click());
      await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 4000 }).catch(() => {});
    }

    // The whole header is the drilldown. Back restores the visible header
    // position and focus rather than aligning the top of the band to the viewport.
    const muscleHeader = page.locator('#analytics-hub [data-band="muscles"] .pg-band__head--detail');
    const bandBefore = await clickCenteredProgressControl(page, muscleHeader);
    await page.waitForSelector('#analytics-muscle-load.active', { timeout: 4000 }).catch(() => {
      failures.push(`${width}px: the Muscles header did not open its detail`);
    });
    const rangeChip = await page.$eval('#analyticsRangeChip', (el) => ({
      hidden: el.hidden, text: el.textContent.trim(),
    })).catch(() => ({ hidden: true, text: '' }));
    if (rangeChip.hidden || !/Progress · 30D/.test(rangeChip.text)) {
      failures.push(`${width}px: the band detail did not inherit/show the range (${rangeChip.text})`);
    }
    const detailBefore = await page.evaluate(() => ({
      title: document.querySelector('#analytics-muscle-load .ml-head h1')?.textContent?.trim() || '',
      rows: document.querySelectorAll('#analytics-muscle-load .ml-row').length,
      hero: document.querySelector('#analytics-muscle-load .ml-hero__value')?.textContent?.trim() || '',
      diagramOpen: document.querySelector('#analytics-muscle-load #muscleLoadBodyDetails')?.open ?? null,
      mapMounted: !!document.querySelector('#analytics-muscle-load #muscleLoadMap .session-map'),
    }));
    if (detailBefore.title !== 'Muscle load') failures.push(`${width}px: the Muscles detail h1 is "${detailBefore.title}"`);
    if (!detailBefore.rows || !detailBefore.hero) failures.push(`${width}px: the Muscles detail is missing ranked rows or its period total`);
    if (detailBefore.diagramOpen !== false || detailBefore.mapMounted) failures.push(`${width}px: the body diagram must start closed and lazy`);
    await page.click('#muscleLoadBodyDetails summary');
    await page.waitForTimeout(150);
    const detailMap = await page.evaluate(() => {
      const base = document.querySelector('#analytics-muscle-load #muscleLoadMap .bm-base');
      const style = base ? getComputedStyle(base) : null;
      return {
        map: !!document.querySelector('#analytics-muscle-load #muscleLoadMap .session-map'),
        baseFill: style?.fill || '',
        stroke: style?.stroke || '',
      };
    });
    if (!detailMap.map) failures.push(`${width}px: the Muscles detail does not carry the body map when opened`);
    if (theme === 'light') {
      // Studio's light heat-0 is #b4c2d0, independently pinned for silhouette contrast.
      if (!/180,\s*194,\s*208/.test(detailMap.baseFill)) failures.push(`${width}px/light: body-map base is not the light ramp (${detailMap.baseFill})`);
      if (!/51,\s*65,\s*85/.test(detailMap.stroke)) failures.push(`${width}px/light: body-map seam is not neutral (${detailMap.stroke})`);
    }
    await page.click('#view-analytics .subview-back-btn');
    await page.waitForSelector('#analytics-hub.active', { timeout: 4000 }).catch(() => {
      failures.push(`${width}px: Back from a band detail did not return to Progress`);
    });
    await page.waitForTimeout(200);
    const bandReturn = await muscleHeader.evaluate((row) => ({
      top: row.getBoundingClientRect().top,
      scroll: window.scrollY,
      focused: document.activeElement === row,
    }));
    if (Math.abs(bandReturn.top - bandBefore.top) > 2 || Math.abs(bandReturn.scroll - bandBefore.scroll) > 2 || !bandReturn.focused) {
      failures.push(`${width}px: Back lost the band header position or focus (${JSON.stringify({ top: bandBefore.top, scroll: bandBefore.scroll })} → ${JSON.stringify(bandReturn)})`);
    }

    // The exercise drilldown still carries a real chart, stat cards and evidence.
    await page.evaluate(() => document.querySelector('[data-action="open-analytics"][data-context="strength"]')?.click());
    await page.waitForSelector('#analytics-strength.active', { timeout: 4000 }).catch(() => {
      failures.push(`${width}px: the Strength screen could not be opened`);
    });
    await page.click('#analytics-strength [data-an-tab="stats"]');
    await page.waitForTimeout(250);
    const mixMoved = await page.evaluate(() => ({
      detail: !!document.querySelector('#analytics-strength-entity, #analytics-strength')?.querySelector('#strengthMixSection .pg-mix'),
      band: !!document.querySelector('#analytics-hub [data-band="exercises"] .pg-mix'),
    }));
    if (!mixMoved.detail) failures.push(`${width}px: the Strength detail does not carry the training mix`);
    if (mixMoved.band) failures.push(`${width}px: the exercises band still renders the training mix`);
    const strengthEffort = await page.evaluate(() => ({
      heading: document.querySelector('#strengthMixSection h2')?.textContent?.trim() || '',
      effortLabel: document.querySelector('#strengthMixSection .pg-mix__label--gap')?.textContent?.trim() || '',
      row: !!document.querySelector('#strengthMixSection .se-entry'),
    }));
    if (strengthEffort.heading !== 'Rep ranges') failures.push(`${width}px: Strength Stats heading is "${strengthEffort.heading}", expected Rep ranges`);
    if (strengthEffort.effortLabel) failures.push(`${width}px: Strength Stats still renders a second effort chart`);
    if (!strengthEffort.row) failures.push(`${width}px: Strength Stats has no Set effort row`);
    if (strengthEffort.row) {
      await page.click('#strengthMixSection .se-entry');
      await page.waitForSelector('#analytics-set-effort.active', { timeout: 4000 }).catch(() => {
        failures.push(`${width}px: the Stats Set effort row did not open`);
      });
      await page.click('#view-analytics .subview-back-btn');
      await page.waitForSelector('#analytics-strength.active', { timeout: 4000 }).catch(() => {
        failures.push(`${width}px: Back from Stats Set effort did not return`);
      });
      await page.waitForTimeout(150);
      const statsTab = await page.$eval('#analytics-strength [data-an-tab="stats"]', (el) => el.classList.contains('an-tab--active')).catch(() => false);
      if (!statsTab) failures.push(`${width}px: Back from Set effort did not restore the Stats tab`);
      const statsFocus = await page.evaluate(() => document.activeElement?.getAttribute('data-set-effort-origin') || '');
      if (statsFocus !== 'stats') failures.push(`${width}px: Back from Set effort did not restore Stats focus (${statsFocus || 'none'})`);
    }

    const exerciseLink = await page.$('#analytics-strength [data-action="open-analytics"][data-context="exercise"]');
    if (!exerciseLink) {
      failures.push(`${width}px: Strength has no exercise drilldown link`);
    } else {
      await exerciseLink.click();
      await page.waitForSelector('#analytics-strength-entity.active', { timeout: 4000 }).catch(() => {
        failures.push(`${width}px: exercise link did not open the exercise detail`);
      });
      const detail = await page.$eval('#analytics-strength-entity', (el) => ({
        hero: el.querySelector('.an-ex-hero__v')?.textContent?.trim() || '',
        stats: el.querySelectorAll('.an-ex-summary article').length,
        points: el.querySelectorAll('[data-exercise-point]').length,
        rows: el.querySelectorAll('.an-evidence-row').length,
        chartTitle: el.querySelector('.an-ex-chart-panel h3')?.textContent?.trim() || '',
        chartGradient: el.querySelector('.an-ex-chart__area')?.getAttribute('style') || '',
        chartJump: !!el.querySelector('.an-ex-chart__jump'),
        readoutAction: !!el.querySelector('.ichart__tip .ichart__action[data-action="open-activity-detail"]'),
        summaryClipped: [...el.querySelectorAll('.an-ex-summary strong')].filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent),
        directRecords: [...el.querySelectorAll('.an-volume-panel__head h3')].some((node) => /Direct set records/.test(node.textContent || '')),
        rawIsoDates: [...el.querySelectorAll('.an-evidence-row__date')].filter((node) => /\d{4}-\d{2}-\d{2}/.test(node.textContent || '')).length,
        // Name the offender: a bare "horizontal overflow" costs a whole run to
        // diagnose, and the culprit is usually one wide element.
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        overflowBy: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        overflowers: (() => {
          const vw = document.documentElement.clientWidth;
          const out = [];
          for (const el of document.querySelectorAll('#view-analytics *')) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) continue;
            if (rect.right <= vw + 1) continue;
            out.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(' ').join('.')}|${Math.round(rect.left)}→${Math.round(rect.right)}`);
            if (out.length >= 5) break;
          }
          return out;
        })(),
      }));
      if (!detail.hero) failures.push(`${width}px: exercise detail has no latest-set hero`);
      if (detail.stats < 4) failures.push(`${width}px: exercise detail is missing summary cards`);
      if (detail.points < 1) failures.push(`${width}px: exercise detail has no trend points`);
      if (detail.rows < 1) failures.push(`${width}px: exercise detail has no session evidence`);
      if (!detail.chartTitle) failures.push(`${width}px: exercise chart has no title`);
      if (!/url\(#anExGradient\)/.test(detail.chartGradient)) failures.push(`${width}px: exercise chart has no gradient area (${detail.chartGradient})`);
      if (detail.chartJump) failures.push(`${width}px: exercise chart still has the redundant latest-session jump link`);
      if (!detail.readoutAction) failures.push(`${width}px: exercise chart readout has no direct session action`);
      if (detail.summaryClipped.length) failures.push(`${width}px: exercise summary clips values (${detail.summaryClipped.join(', ')})`);
      if (!detail.directRecords) failures.push(`${width}px: exercise detail does not distinguish direct set records`);
      if (detail.rawIsoDates) failures.push(`${width}px: exercise evidence shows ${detail.rawIsoDates} raw ISO date(s)`);
      if (detail.overflow) failures.push(`${width}px: exercise detail overflows horizontally by ${detail.overflowBy}px (${detail.overflowers.join(', ')})`);
      await page.click('#analytics-strength-entity [data-exercise-range="all"]');
      await page.waitForTimeout(250);
      const allPressed = await page.$eval('#analytics-strength-entity [data-exercise-range="all"]', (el) => el.getAttribute('aria-pressed'));
      if (allPressed !== 'true') failures.push(`${width}px: exercise range did not switch to All time`);

      // T4.3: the chart metric can be switched without leaving the drilldown.
      const metrics = await page.evaluate(() => [...document.querySelectorAll('#analytics-strength-entity [data-exercise-metric]')]
        .map((button) => button.getAttribute('data-exercise-metric')));
      if (!metrics.includes('volume')) failures.push(`${width}px: the exercise chart has no metric switcher (${metrics.join(',')})`);
      if (metrics.includes('volume')) {
        await page.click('#analytics-strength-entity [data-exercise-metric="volume"]');
        await page.waitForTimeout(200);
        const switched = await page.$eval('#analytics-strength-entity [data-exercise-metric="volume"]', (el) => el.getAttribute('aria-pressed'));
        if (switched !== 'true') failures.push(`${width}px: the Volume metric did not activate`);
        const chartTitle = await page.$eval('#analytics-strength-entity .an-ex-chart-panel h3', (el) => el.textContent.trim()).catch(() => '');
        if (!/Session volume/.test(chartTitle)) failures.push(`${width}px: the chart title did not follow the metric (${chartTitle})`);
        await page.click('#analytics-strength-entity [data-exercise-metric="e1rm"]');
        await page.waitForTimeout(150);
      }
    }


    // PG4: the Week tab owns the weekly story + streak calendar; Month owns the
    // twelve-week log and the report. The three periods are the hub's own words.
    await openHub(page);
    // ST4: the Progress gear opens Settings at the SAME Units owner.
    const unitsGear = await page.$('#analytics-hub [data-action="open-settings"][data-page="once.units"]');
    if (!unitsGear) failures.push(`${width}px: Progress has no Units settings control`);
    else {
      await unitsGear.click();
      await page.waitForSelector('#settingsOverlay.active', { timeout: 4000 }).catch(() => {});
      const settingsState = await page.evaluate(() => ({
        active: document.getElementById('settingsOverlay')?.classList.contains('active') || false,
        hash: location.hash,
        text: document.getElementById('settingsPanel')?.textContent?.replace(/\s+/g, ' ') || '',
      }));
      if (!settingsState.active) failures.push(`${width}px: the Progress gear did not open Settings`);
      if (settingsState.hash !== '#/settings/units') failures.push(`${width}px: the Progress gear opened ${settingsState.hash}, not Units`);
      if (!/Units/.test(settingsState.text)) failures.push(`${width}px: the Units page did not render`);
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(250);
      await openHub(page);
      await page.waitForSelector('#analytics-hub.active', { timeout: 4000 }).catch(() => {});
    }
    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 }).catch(() => {
      failures.push(`${width}px: Review domain card did not open the Review screen`);
    });
    const weekTab = await page.evaluate(() => ({
      active: document.querySelector('#analytics-weekly-review [data-an-tab].an-tab--active')?.getAttribute('data-an-tab') || '',
      tabs: [...document.querySelectorAll('#analytics-weekly-review [data-an-tab]')].map((el) => el.getAttribute('data-an-tab')).join(','),
      story: !!document.querySelector('#weeklyReviewContainer .wrev-stats, #weeklyReviewContainer .card-dark'),
      calendarCells: document.querySelectorAll('#streakHeatmapContainer rect').length,
      streak: !!document.querySelector('#streakCurrent'),
    }));
    if (weekTab.tabs !== 'week,month,year') failures.push(`${width}px: Review periods are not Week|Month|Year (${weekTab.tabs})`);
    if (weekTab.active !== 'week') failures.push(`${width}px: the Reviews Week row did not open Week (${weekTab.active})`);
    if (!weekTab.story) failures.push(`${width}px: the Week tab has no weekly story`);
    if (!weekTab.streak) failures.push(`${width}px: the Week tab has no streak block`);
    if (weekTab.calendarCells < 2) failures.push(`${width}px: the Week tab training calendar is empty`);

    await page.click('#analytics-weekly-review [data-an-tab="month"]');
    await page.waitForSelector('#analyticsTimelineTableBody tr', { timeout: 4000 }).catch(() => {});
    // H5: the Month tab reviews the four COMPLETED weeks above the report.
    const blockReview = await page.evaluate(() => {
      const host = document.getElementById('blockReviewContainer');
      return {
        heading: host?.querySelector('h2')?.textContent?.trim() || '',
        present: !!host?.querySelector('.pg-block'),
        text: host?.textContent?.replace(/\s+/g, ' ').trim() || '',
      };
    });
    if (blockReview.heading !== 'Block Review') failures.push(`${width}px: the Month tab has no block review heading`);
    if (!blockReview.present) failures.push(`${width}px: the block review did not render`);
    if (!blockReview.text.includes(BLOCK_RANGE)) failures.push(`${width}px: the block review window is wrong (${blockReview.text.slice(0, 90)})`);
    if (!/3 strength workouts/.test(blockReview.text)) failures.push(`${width}px: the block review does not count the completed block (${blockReview.text.slice(0, 90)})`);
    if (/Avg plan adherence/i.test(await page.$eval('#monthlyReportContainer', (el) => el.textContent || ''))) {
      failures.push(`${width}px: the calendar report still claims an average plan adherence`);
    }
    const reviewStats = await page.$eval('#analytics-weekly-review', (section) => ({
      rows: section.querySelectorAll('#analyticsTimelineTableBody tr').length,
      firstRow: section.querySelector('#analyticsTimelineTableBody tr')?.textContent?.trim() || '',
      chartBars: section.querySelectorAll('.wrev-bars__bar').length,
      chartCaption: section.querySelector('.wrev-bars__caption')?.textContent?.trim() || '',
    }));
    if (reviewStats.rows !== 12) failures.push(`${width}px: Review log should have 12 calendar weeks (got ${reviewStats.rows})`);
    if (!/[A-Za-z]{3}/.test(reviewStats.firstRow)) failures.push(`${width}px: Review log does not label calendar weeks`);
    if (reviewStats.chartBars !== 12) failures.push(`${width}px: the 12-week sessions chart has ${reviewStats.chartBars} bars`);
    if (!/last 12 weeks/.test(reviewStats.chartCaption)) failures.push(`${width}px: the sessions chart does not name its window (${reviewStats.chartCaption})`);

    // The training report starts on the current calendar month and switches to
    // a trailing 12-month window; it states real dates and active-day count.
    const report = await page.$eval('#monthlyReportContainer', (el) => ({
      hasToggle: !!el.querySelector('[data-report-period="month"]') && !!el.querySelector('[data-report-period="year"]'),
      monthLabel: el.querySelector('[data-report-period="month"]')?.textContent?.trim() || '',
      range: el.querySelector('.an-detail-period')?.textContent?.trim() || '',
      stats: el.querySelectorAll('.wrev-stat').length,
    }));
    if (!report.hasToggle) failures.push(`${width}px: Training Report has no month/12-month toggle`);
    if (report.monthLabel !== 'This month') failures.push(`${width}px: Training Report month control reads "${report.monthLabel}"`);
    if (!/active day/.test(report.range)) failures.push(`${width}px: Training Report does not state its range/active days`);
    if (!/^1 [A-Z][a-z]{2} –/.test(report.range)) failures.push(`${width}px: Training Report does not start on the 1st (${report.range})`);
    if (report.stats < 4) failures.push(`${width}px: Training Report is missing its summary stats`);
    await page.click('#monthlyReportContainer [data-report-period="year"]');
    await page.waitForTimeout(250);
    const yearPressed = await page.$eval('#monthlyReportContainer [data-report-period="year"]', (el) => el.getAttribute('aria-pressed'));
    if (yearPressed !== 'true') failures.push(`${width}px: 12-month report did not activate`);
    await page.click('#monthlyReportContainer [data-report-period="month"]');
    await page.waitForTimeout(200);
    const [reportDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      page.click('#mrepShareBtn'),
    ]);
    if (!reportDownload || reportDownload.suggestedFilename() !== 'openhybrid-training-report.png') {
      failures.push(`${width}px: the Training Report card did not download (${reportDownload?.suggestedFilename?.() || 'none'})`);
    }

    if (errors.length) failures.push(`${width}px: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // The last selected range is remembered across a real reload (7D here; the
  // default remains 30D when no explicit preference exists).
  {
    const persisted = fixture('dark');
    persisted.settings.ui = { progress: { range: '7d' } };
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'dark' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(persisted)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg2-overview');
    const remembered = await page.evaluate(() => ({
      selected: document.querySelector('#analytics-hub [data-pg-range][aria-pressed="true"]')?.getAttribute('data-pg-range') || '',
      rows: document.querySelectorAll('#analytics-hub .pg2-chart .chart-data tbody tr').length,
      eyebrow: document.querySelector('#analytics-hub .pg2-overview .pg2-eyebrow')?.textContent?.trim() || '',
    }));
    if (remembered.selected !== '7d' || remembered.rows !== 7 || !/Last 7 days/.test(remembered.eyebrow)) {
      failures.push(`persisted range: 7D did not restore after reload (${JSON.stringify(remembered)})`);
    }
    if (errors.length) failures.push(`persisted range: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // Pinning an exercise from analytics shows its trend on Progress, and the
  // pinned card opens the same drilldown where it can be unpinned.
  {
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'light' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture('light'))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg2-record--featured');
    const liftName = await page.getAttribute('#analytics-hub .pg2-record--featured', 'data-entity-name');
    await page.click('#analytics-hub .pg2-record--featured');
    await page.waitForSelector('#analytics-strength-entity.active', { timeout: 5000 });
    await page.waitForSelector('#analytics-strength-entity [data-action="progress-pin-exercise"]');
    const pinBefore = await page.evaluate(() => ({
      pressed: document.querySelector('#analytics-strength-entity [data-action="progress-pin-exercise"]')?.getAttribute('aria-pressed') || '',
      label: document.querySelector('#analytics-strength-entity [data-action="progress-pin-exercise"]')?.textContent?.trim() || '',
      share: !!document.querySelector('#analytics-strength-entity [data-action="share-exercise-progress"]'),
    }));
    if (pinBefore.pressed !== 'false') failures.push(`pin flow: un-favourited lift starts pressed (${pinBefore.pressed})`);
    if (!pinBefore.share) failures.push('pin flow: exercise analytics has no Share chart control');
    await page.click('#analytics-strength-entity [data-action="progress-pin-exercise"]');
    await page.waitForTimeout(380);
    const pinned = await page.evaluate(() => ({
      pressed: document.querySelector('#analytics-strength-entity [data-action="progress-pin-exercise"]')?.getAttribute('aria-pressed') || '',
      label: document.querySelector('#analytics-strength-entity [data-action="progress-pin-exercise"]')?.textContent?.trim() || '',
      focus: document.activeElement?.getAttribute('data-action') || '',
      stored: Object.keys(JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.favouriteExercises || {}).length,
      announced: document.getElementById('analyticsAnnouncer')?.textContent || '',
    }));
    if (pinned.pressed !== 'true' || !/Pinned/.test(pinned.label) || pinned.stored !== 1) {
      failures.push(`pin flow: pin did not persist (${JSON.stringify(pinned)})`);
    }
    if (pinned.focus !== 'progress-pin-exercise') failures.push(`pin flow: focus left the pin control (${pinned.focus || 'none'})`);
    if (!/Pinned .*Progress/i.test(pinned.announced)) failures.push(`pin flow: pin change was not announced (${pinned.announced})`);
    await page.click('#view-analytics .subview-back-btn');
    await page.waitForSelector('#analytics-hub.active', { timeout: 5000 });
    await page.waitForTimeout(350);
    const hubPinned = await page.evaluate(() => ({
      cards: [...document.querySelectorAll('#analytics-hub .pg2-pin__name')].map((node) => node.textContent.trim()),
      meta: document.querySelector('#analytics-hub .pg2-pin__meta')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      value: document.querySelector('#analytics-hub .pg2-pin__value')?.textContent?.trim() || '',
    }));
    if (!hubPinned.cards.includes(liftName)) failures.push(`pin flow: Progress did not show pinned ${liftName} (${hubPinned.cards.join(',')})`);
    if (hubPinned.value && hubPinned.meta.startsWith(hubPinned.value)) failures.push(`pin flow: pinned card repeats the main value (${hubPinned.meta})`);
    await page.click('#analytics-hub .pg2-pin');
    await page.waitForSelector('#analytics-strength-entity.active', { timeout: 5000 });
    await page.click('#analytics-strength-entity [data-action="progress-pin-exercise"]');
    await page.waitForTimeout(380);
    const unpinned = await page.evaluate(() => ({
      pressed: document.querySelector('#analytics-strength-entity [data-action="progress-pin-exercise"]')?.getAttribute('aria-pressed') || '',
      stored: Object.keys(JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.favouriteExercises || {}).length,
    }));
    if (unpinned.pressed !== 'false' || unpinned.stored !== 0) failures.push(`pin flow: unpin did not clear the favourite (${JSON.stringify(unpinned)})`);
    if (errors.length) failures.push(`pin flow: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // Compare periods sheet: period/activation/custom controls, live repaint,
  // validation, accessible result sections and focus return.
  {
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'light' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture('light'))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg2-overview');
    const compareBtn = await page.$eval('#analytics-hub [data-action="open-progress-compare"]', (el) => ({
      height: Math.round(el.getBoundingClientRect().height),
      label: el.getAttribute('aria-label') || '',
    }));
    if (compareBtn.height < 44) failures.push(`compare sheet: trigger is ${compareBtn.height}px tall`);
    await page.click('#analytics-hub [data-action="open-progress-compare"]');
    await page.waitForSelector('#progressCompareSheet.active', { timeout: 5000 });
    await page.waitForTimeout(300);
    const compareOpened = await page.evaluate(() => ({
      title: document.querySelector('#progressCompareTitle')?.textContent?.trim() || '',
      selects: document.querySelectorAll('#progressCompareSheet [data-pc-select]').length,
      optionsA: [...document.querySelectorAll('#progressCompareSheet [data-pc-select="a"] option')].map((node) => node.value),
      periods: document.querySelectorAll('#progressCompareSheet .pc-period').length,
      metrics: document.querySelectorAll('#progressCompareSheet .pc-table tbody tr').length,
      sections: [...document.querySelectorAll('#progressCompareSheet .pc-section__head h3')].map((node) => node.textContent.trim()),
      focus: document.activeElement?.getAttribute('data-pc-select') || '',
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      text: document.querySelector('#pcResults')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    }));
    if (compareOpened.title !== 'Compare periods') failures.push(`compare sheet: title is "${compareOpened.title}"`);
    if (compareOpened.selects !== 2 || compareOpened.periods !== 2 || compareOpened.metrics < 10) {
      failures.push(`compare sheet: controls/results incomplete (${JSON.stringify(compareOpened)})`);
    }
    for (const heading of ['Comparable strength', 'Muscle distribution', 'Personal records']) {
      if (!compareOpened.sections.includes(heading)) failures.push(`compare sheet: missing ${heading}`);
    }
    if (compareOpened.focus !== 'a') failures.push(`compare sheet: focus did not start on Period A (${compareOpened.focus || 'none'})`);
    if (compareOpened.overflow) failures.push('compare sheet: 390px has horizontal overflow');
    if (!compareOpened.optionsA.includes('selected') || !compareOpened.optionsA.includes('previous')) {
      failures.push(`compare sheet: default period options missing (${compareOpened.optionsA.join(',')})`);
    }
    const labelsBefore = await page.$$eval('#progressCompareSheet .pc-period__copy strong', (nodes) => nodes.map((node) => node.textContent.trim()));
    const altB = compareOpened.optionsA.find((value) => !['selected', 'previous'].includes(value) && value !== 'custom') || 'previous';
    await page.selectOption('#progressCompareSheet [data-pc-select="b"]', altB);
    await page.waitForTimeout(300);
    const switched = await page.evaluate(() => ({
      labels: [...document.querySelectorAll('#progressCompareSheet .pc-period__copy strong')].map((node) => node.textContent.trim()),
      errorHidden: document.querySelector('#pcError')?.hidden ?? true,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }));
    if (switched.labels.length !== 2 || switched.labels[1] === labelsBefore[1]) {
      failures.push(`compare sheet: changing Period B did not repaint results (${switched.labels.join(' | ')})`);
    }
    if (!switched.errorHidden || switched.overflow) failures.push('compare sheet: switched comparison errored or overflowed');
    const activationOption = compareOpened.optionsA.find((value) => value.startsWith('activation:'));
    if (activationOption) {
      await page.selectOption('#progressCompareSheet [data-pc-select="b"]', activationOption);
      await page.waitForTimeout(300);
      const activation = await page.evaluate(() => ({
        errorHidden: document.querySelector('#pcError')?.hidden ?? true,
        text: document.querySelector('#pcResults')?.textContent || '',
      }));
      if (!activation.errorHidden || !/Program adherence/.test(activation.text)) {
        failures.push('compare sheet: activation comparison did not render adherence context');
      }
    }
    await page.selectOption('#progressCompareSheet [data-pc-select="a"]', 'custom');
    await page.waitForTimeout(140);
    const customShown = await page.$eval('#progressCompareSheet [data-pc-dates="a"]', (el) => !el.hidden);
    if (!customShown) failures.push('compare sheet: custom dates did not appear');
    await page.fill('#progressCompareSheet [data-pc-start="a"]', addDays(MON, 2));
    await page.fill('#progressCompareSheet [data-pc-end="a"]', addDays(MON, -4));
    await page.waitForTimeout(280);
    const invalidCompare = await page.evaluate(() => ({
      hidden: document.querySelector('#pcError')?.hidden ?? true,
      text: document.querySelector('#pcError')?.textContent?.trim() || '',
    }));
    if (invalidCompare.hidden || !/Start date/.test(invalidCompare.text)) {
      failures.push(`compare sheet: reversed custom dates were not rejected (${JSON.stringify(invalidCompare)})`);
    }
    await page.fill('#progressCompareSheet [data-pc-start="a"]', addDays(MON, -14));
    await page.fill('#progressCompareSheet [data-pc-end="a"]', addDays(MON, 2));
    await page.waitForTimeout(300);
    const validCompare = await page.evaluate(() => ({
      hidden: document.querySelector('#pcError')?.hidden ?? true,
      text: document.querySelector('#pcResults')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      periods: document.querySelectorAll('#progressCompareSheet .pc-period').length,
    }));
    if (!validCompare.hidden || validCompare.periods !== 2 || !/Training load/.test(validCompare.text)) {
      failures.push(`compare sheet: valid custom comparison did not render (${JSON.stringify({ hidden: validCompare.hidden, periods: validCompare.periods })})`);
    }
    await page.click('#progressCompareSheet [data-action="close-progress-compare"]');
    await page.waitForTimeout(300);
    const closedCompare = await page.evaluate(() => ({
      sheet: !!document.querySelector('#progressCompareSheet'),
      focus: document.activeElement?.getAttribute('data-action') || '',
    }));
    if (closedCompare.sheet) failures.push('compare sheet: close did not remove the sheet');
    if (closedCompare.focus !== 'open-progress-compare') failures.push(`compare sheet: close did not return focus (${closedCompare.focus || 'none'})`);
    if (errors.length) failures.push(`compare sheet: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // Readiness is a designated headline metric with a Progress home. The band's
  // header opens Recovery & load; with no current signals the one action is the
  // 30-second check-in, and with the module off the band does not exist.
  {
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'light' });
    const noWellness = fixture('light');
    delete noWellness.wellnessLog;
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(noWellness)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active [data-band="readiness"]');

    const empty = await page.evaluate(() => {
      const bandEl = document.querySelector('#analytics-hub [data-band="readiness"]');
      return {
        text: bandEl?.innerText || '',
        value: bandEl?.querySelector('.pg-band__value')?.textContent?.trim() || '',
        sub: bandEl?.querySelector('.pg-band__sub')?.textContent?.trim() || '',
        checkin: !!bandEl?.querySelector('[data-action="open-wellness-checkin"]'),
        detail: bandEl?.querySelector('.pg-band__head--detail')?.getAttribute('data-context') || '',
      };
    });
    // M1.4 contract: an early/no-history profile shows calm baseline-building
    // copy with no numeric score instead of the old "No signals" value.
    if (!/Building your baseline/i.test(empty.text)) failures.push(`readiness empty: building baseline copy missing (${empty.text.slice(0, 120)})`);
    if (!/Keep logging your workouts/i.test(empty.text)) failures.push('readiness empty: calm explanation missing');
    if (empty.value || /\d+\s*\/\s*100/.test(empty.text)) failures.push(`readiness empty: showed a numeric value instead of baseline copy (${empty.value})`);
    if (!empty.checkin) failures.push('readiness empty: no check-in action');
    if (empty.detail !== 'recovery') failures.push(`readiness empty: header opens "${empty.detail}"`);
    if (!/^Today · \d{1,2} [A-Z][a-z]{2}$/.test(empty.sub)) failures.push(`readiness empty: sub is not today's date (${empty.sub})`);

    await page.click('#analytics-hub [data-band="readiness"] [data-action="open-wellness-checkin"]');
    const formOpened = await page.waitForSelector('#wellnessFormSection', { timeout: 4000 }).then(() => true).catch(() => false);
    if (!formOpened) failures.push('readiness empty: the check-in action did not open the wellness form');
    const chip = await page.$eval('#analyticsRangeChip', (el) => (el.hidden ? '' : el.textContent.trim())).catch(() => '');
    if (chip !== 'Progress · Today') failures.push(`readiness detail: range chip claims "${chip}" for a today-scoped read`);
    await page.click('#view-analytics .subview-back-btn').catch(() => {});
    const backToBand = await page.waitForSelector('#analytics-hub.active', { timeout: 4000 }).then(() => true).catch(() => false);
    if (!backToBand) failures.push('readiness detail: Back did not return to Progress');
    if (errors.length) failures.push(`readiness: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // Recovery & Load is now a token-based screen: one readiness hero, no raw
  // inline colours, 44px controls, and a check-in whose selected rating is real
  // markup (aria-pressed) rather than an inline colour the save code parses.
  {
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'light' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture('light'))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.click('#analytics-hub [data-band="readiness"] .pg-band__head--detail');
    await page.waitForSelector('#analytics-recovery.active');

    const readScreen = () => page.evaluate(() => {
      const root = document.querySelector('#analytics-recovery');
      const inlineColour = [...root.querySelectorAll('[style]')]
        .filter((node) => /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(node.getAttribute('style') || '')).length;
      const small = [...root.querySelectorAll('button')].filter((button) => {
        const box = button.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.height < 43;
      }).length;
      return {
        summary: !!root.querySelector('#readinessDashboard .rc-summary__headline, #readinessDashboard .rc-summary__status'),
        status: root.querySelector('.rc-summary__status, .rc-score__status')?.textContent?.trim() || '',
        tabs: root.querySelectorAll('[data-an-tab]').length,
        inlineColour,
        small,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });

    const overview = await readScreen();
    if (!overview.summary) failures.push('recovery screen: no compact readiness summary');
    if (overview.tabs !== 0) failures.push('recovery screen: old internal tabs remain');
    if (overview.inlineColour) failures.push(`recovery screen: ${overview.inlineColour} elements carry raw inline colours`);
    if (overview.small) failures.push(`recovery screen: ${overview.small} controls below 44px`);
    if (overview.overflow) failures.push('recovery screen: the overview overflows horizontally');

    await page.waitForSelector('#wellnessFormSection .rec-wellness');
    // W1: a saved check-in opens compact. Edit is the explicit path to the form.
    await page.waitForSelector('#wellnessEditBtn', { timeout: 5000 });
    await page.click('#wellnessEditBtn');
    await page.waitForSelector('#wellnessSleepInput');
    const stats = await page.evaluate(() => {
      const root = document.querySelector('#analytics-recovery');
      const inlineColour = [...root.querySelectorAll('[style]')]
        .filter((node) => /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(node.getAttribute('style') || '')).length;
      return {
        mood: root.querySelectorAll('#wellnessMoodBtns [data-wellness="mood"]').length,
        soreness: root.querySelectorAll('#wellnessSorenessBtns [data-wellness="soreness"]').length,
        sleep: !!root.querySelector('#wellnessSleepInput'),
        pressed: root.querySelectorAll('#wellnessFormSection [data-wellness][aria-pressed="true"]').length,
        inlineColour,
      };
    });
    if (stats.mood !== 5 || stats.soreness !== 5) failures.push(`recovery check-in: expected 5 mood/soreness buttons (${stats.mood}/${stats.soreness})`);
    if (!stats.sleep) failures.push('recovery check-in: no sleep input');
    if (!stats.pressed) failures.push('recovery check-in: no rating reflects the saved check-in');
    if (stats.inlineColour) failures.push(`recovery screen: ${stats.inlineColour} elements carry raw inline colours on Stats`);

    // Selecting a rating is visible state, and Save persists that value.
    await page.click('#wellnessMoodBtns [data-wellness="mood"][data-val="5"]');
    const pressed = await page.$eval('#wellnessMoodBtns [data-wellness="mood"][data-val="5"]', (el) => el.getAttribute('aria-pressed'));
    if (pressed !== 'true') failures.push('recovery check-in: selecting a mood did not press it');
    await page.click('#wellnessSaveBtn');
    await page.waitForTimeout(400);
    const saved = await page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date());
      const entry = (state.wellnessLog || []).find((row) => row.date === todayKey);
      return { done: !!document.querySelector('#wellnessFormSection .rec-wellness--saved'), mood: entry?.mood };
    }, STORAGE_KEY);
    if (!saved.done) failures.push('recovery check-in: saving did not confirm');
    if (saved.mood !== 5) failures.push(`recovery check-in: saved mood is ${saved.mood}, expected 5`);

    await page.setViewportSize({ width: 320, height: 844 });
    const narrow = await readScreen();
    if (narrow.overflow) failures.push('recovery screen: horizontal overflow at 320px');
    if (narrow.small) failures.push(`recovery screen: ${narrow.small} controls below 44px at 320px`);
    if (narrow.inlineColour) failures.push('recovery screen: raw inline colours at 320px');
    if (errors.length) failures.push(`recovery screen: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // Module off: the Recovery & Load switch owns the band, and Customize says so.
  {
    const context = await mainContext(browser, { viewport: { width: 320, height: 844 }, timezoneId: TZ, colorScheme: 'dark' });
    const off = fixture('dark');
    off.settings.modules = { running: true, fasting: true, health: true, recovery: false };
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(off)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band');
    const bandPresent = await page.$('#analytics-hub [data-band="readiness"]');
    if (bandPresent) failures.push('readiness module off: the band still renders');
    await page.click('[data-action="open-customize"][data-surface="progress"]');
    await page.waitForSelector('#customizeSheet.active');
    const row = await page.evaluate(() => {
      const node = [...document.querySelectorAll('#customizeList .customize-row')]
        .find((entry) => entry.querySelector('.customize-row__label')?.textContent.trim() === 'Readiness');
      return {
        disabled: !!node?.querySelector('[data-customize-card="readiness"]')?.disabled,
        note: node?.querySelector('.customize-row__note')?.textContent.trim() || '',
      };
    });
    if (!row.disabled) failures.push('readiness module off: the Customize row is still interactive');
    if (!/module off/i.test(row.note)) failures.push(`readiness module off: row does not say "module off" (${row.note})`);
    if (errors.length) failures.push(`readiness module off: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // A hidden section leaves the Overview but keeps its Customize row, its
  // Open chevron and its toggle. A module-off row is disabled and says
  // "module off" — never "no data".
  {
    const theme = 'light';
    const width = 320;
    const hiddenFixture = fixture(theme);
    hiddenFixture.settings.ui = { progress: { hidden: ['muscles'] } };
    hiddenFixture.settings.modules = { running: true, fasting: false, health: true, recovery: true };
    const context = await mainContext(browser, { viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: theme });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(hiddenFixture)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band');

    const hidden = await page.evaluate(() => ({
      muscles: !!document.querySelector('#analytics-hub [data-band="muscles"]'),
      reviews: !!document.querySelector('#analytics-hub [data-band="reviews"]'),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }));
    if (hidden.muscles) failures.push('hidden section: Muscles still renders on the Overview');
    if (!hidden.reviews) failures.push('hidden section: hiding Muscles removed Reviews too');
    if (hidden.overflow) failures.push('hidden section: horizontal overflow at 320px');

    await page.click('[data-action="open-customize"][data-surface="progress"]');
    await page.waitForSelector('#customizeSheet.active');
    const sheet = await page.evaluate(() => {
      const row = (label) => [...document.querySelectorAll('#customizeList .customize-row')]
        .find((node) => node.querySelector('.customize-row__label')?.textContent.trim() === label);
      const muscles = row('Muscles');
      const fasting = row('Fasting');
      return {
        musclesToggle: muscles?.querySelector('[data-customize-card="muscles"]')?.checked,
        musclesOpen: muscles?.querySelector('[data-customize-open][data-context="muscle-load"]')?.getAttribute('data-context') || '',
        musclesNote: muscles?.querySelector('.customize-row__note')?.textContent.trim() || '',
        fastingDisabled: !!fasting?.querySelector('[data-customize-card="fasting"]')?.disabled,
        fastingNote: fasting?.querySelector('.customize-row__note')?.textContent.trim() || '',
        orderLefts: [...document.querySelectorAll('#customizeList .customize-row--progress:not(.customize-row--sub) .customize-order')]
          .map((node) => Math.round(node.getBoundingClientRect().left)),
      };
    });
    if (sheet.musclesToggle !== false) failures.push('hidden section: its toggle does not read off');
    if (sheet.musclesOpen !== 'muscle-load') failures.push('hidden section: no Open chevron to its detail');
    if (/no data/i.test(sheet.musclesNote)) failures.push(`hidden section: row says "no data" (${sheet.musclesNote})`);
    if (!sheet.fastingDisabled) failures.push('module off: the row is still interactive');
    if (!/module off/i.test(sheet.fastingNote)) failures.push(`module off: row does not say "module off" (${sheet.fastingNote})`);
    if (new Set(sheet.orderLefts).size !== 1) failures.push(`reorder column is not one fixed x (${sheet.orderLefts.join(',')})`);

    await page.click('#customizeList [data-customize-open][data-context="muscle-load"]');
    await page.waitForSelector('#analytics-muscle-load.active', { timeout: 4000 }).catch(() => {
      failures.push('hidden section: Open did not reach its detail');
    });
    await page.click('#view-analytics .subview-back-btn').catch(() => {});
    await page.waitForSelector('#analytics-hub.active', { timeout: 4000 }).catch(() => {});
    const stillHidden = await page.evaluate(() => !document.querySelector('#analytics-hub [data-band="muscles"]'));
    if (!stillHidden) failures.push('hidden section: opening it from the sheet reset the visibility choice');
    if (errors.length) failures.push(`hidden section: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // 200% text must wrap, not overflow, and the header controls must stay usable.
  {
    const context = await mainContext(browser, { viewport: { width: 320, height: 844 }, timezoneId: TZ, colorScheme: 'light' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture('light'))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band');
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(250);
    const zoom = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const actions = document.querySelector('.hub-head__actions')?.getBoundingClientRect();
      // Overflow is about a VISIBLE element crossing the viewport, not about
      // `documentElement.scrollWidth`: body clips horizontally by design, and a
      // chart may legitimately live in its own horizontal scroller. Counting the
      // raw scroll width flagged the muscle stack's scroller (and the off-screen,
      // inert Settings route) as a page overflow when nothing was cut off.
      const clipped = (el) => {
        let p = el.parentElement;
        while (p && p !== document.body) {
          const cs = getComputedStyle(p);
          if (/(auto|scroll|hidden|clip)/.test(cs.overflowX)) return true;
          p = p.parentElement;
        }
        return false;
      };
      const overflowers = [...document.querySelectorAll('#view-analytics *')].filter((el) => {
        const rect = el.getBoundingClientRect();
        return (rect.width || rect.height) && rect.right > vw + 1 && !clipped(el);
      }).slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${String(el.className || '').split(' ').join('.')}`);
      const docOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const bodyOverflow = document.body.scrollWidth - document.body.clientWidth;
      const wide = [...document.querySelectorAll('#view-analytics *')].flatMap((el) => {
        const rect = el.getBoundingClientRect();
        if (!rect.width && !rect.height) return [];
        if (el.closest('[inert], [aria-hidden="true"]')) return [];
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return [];
        if (rect.right <= vw + 1 && el.scrollWidth <= el.clientWidth + 1) return [];
        return [{
          tag: el.tagName.toLowerCase(),
          cls: String(el.className || '').slice(0, 80),
          id: el.id || '',
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          position: cs.position,
          overflowX: cs.overflowX,
          text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        }];
      }).slice(0, 20);
      return {
        overflow: overflowers.length > 0,
        actionsRight: actions ? Math.round(actions.right) : 0,
        vw,
        overflowers,
        docOverflow,
        bodyOverflow,
        wide,
      };
    });
    console.log('200% hub geometry', JSON.stringify({ vw: zoom.vw, docOverflow: zoom.docOverflow, bodyOverflow: zoom.bodyOverflow }));
    if (zoom.docOverflow > 0 || zoom.bodyOverflow > 0) {
      failures.push(`200% text: whole-document overflow ${zoom.docOverflow}/${zoom.bodyOverflow}px — ${zoom.wide.map((row) => `${row.cls || row.tag}|${row.right}`).join(' ; ')}`);
    }
    if (zoom.overflow) failures.push(`200% text: horizontal overflow — ${zoom.overflowers.join(' ; ')}`);
    if (zoom.actionsRight > zoom.vw + 1) failures.push(`200% text: header actions leave the viewport (${zoom.actionsRight}/${zoom.vw})`);
    // Linux's wider system font pushed Endurance out of the 320px viewport
    // while the same text happened to fit on macOS. Force the focus group to
    // a narrower available width as well, so this regression is deterministic
    // on either runner. Keep the real buttons and text size, not a mock.
    const focusFit = await page.evaluate(() => {
      const group = document.querySelector('#analytics-hub .pg-focus');
      if (!(group instanceof HTMLElement)) return null;
      group.style.maxWidth = '220px';
      const bounds = group.getBoundingClientRect();
      const buttons = [...group.querySelectorAll('button')];
      const rows = new Set(buttons.map((button) => Math.round(button.getBoundingClientRect().top)));
      return {
        count: buttons.length,
        wrapped: rows.size > 1,
        clipped: buttons.some((button) => {
          const rect = button.getBoundingClientRect();
          return rect.left < bounds.left - 1 || rect.right > bounds.right + 1
            || rect.height < 44 || button.scrollWidth > button.clientWidth + 1;
        }),
      };
    });
    if (!focusFit || focusFit.count !== 3 || !focusFit.wrapped || focusFit.clipped) {
      failures.push(`200% text: training focus must wrap without clipping — ${JSON.stringify(focusFit)}`);
    }
    // The period totals row is four cells at 100% text. At 200% each value and
    // label must stay inside its own cell: centring an over-wide value made
    // "2,050 kg" and "Sessions" paint over the neighbouring cells on both
    // macOS and Linux.
    const summaryFit = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('#analytics-hub .pg-summary__cell')];
      return {
        count: cells.length,
        overflowing: cells.flatMap((cell) => {
          const box = cell.getBoundingClientRect();
          return [...cell.querySelectorAll('b, span')].filter((el) => {
            const rect = el.getBoundingClientRect();
            return rect.left < box.left - 1 || rect.right > box.right + 1;
          }).map((el) => el.textContent.trim());
        }),
      };
    });
    if (summaryFit.count !== 4 || summaryFit.overflowing.length) {
      failures.push(`200% text: period totals must stay inside their cells — ${JSON.stringify(summaryFit)}`);
    }
    if (errors.length) failures.push(`200% text: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // V9a: the synthetic athlete's PR badges and long lift names reproduced a
  // whole-document overflow at 320/200%. The document, hub and exercise names
  // must all stay inside the viewport, and the exact Review table must be
  // keyboard-reachable.
  {
    const context = await mainContext(browser, { viewport: { width: 320, height: 900 }, timezoneId: TZ, colorScheme: 'light' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [
      SYNTHETIC_STORAGE_KEY,
      JSON.stringify(buildSyntheticAthleteState({ theme: 'light', palette: 'midnight' })),
    ]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.locator('button', { hasText: 'NOT YET' }).click({ timeout: 500 }).catch(() => {});
    await page.waitForTimeout(250);
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 15000 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    await page.waitForTimeout(400);

    const hubFit = await page.evaluate(() => {
      const hub = document.getElementById('analytics-hub');
      const vw = document.documentElement.clientWidth;
      return {
        docOverflow: document.documentElement.scrollWidth - vw,
        bodyOverflow: document.body.scrollWidth - vw,
        hubOverflow: hub.scrollWidth - hub.clientWidth,
        names: [...hub.querySelectorAll('.pg-ex__name')].map((el) => ({
          text: el.textContent.trim().slice(0, 40),
          width: el.clientWidth,
          scrollWidth: el.scrollWidth,
        })),
        prs: [...hub.querySelectorAll('.pg-ex__pr')].map((el) => {
          const rect = el.getBoundingClientRect();
          return { text: el.textContent.trim(), left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) };
        }),
        stacks: [...hub.querySelectorAll('.pg-stack')].map((el) => getComputedStyle(el).overflowX),
        vw,
      };
    });
    console.log('V9a synthetic 320/200 hub', JSON.stringify(hubFit));
    if (hubFit.docOverflow > 0 || hubFit.bodyOverflow > 0) {
      failures.push(`V9a 320/200: whole-document overflow ${hubFit.docOverflow}/${hubFit.bodyOverflow}px`);
    }
    if (hubFit.hubOverflow > 1) failures.push(`V9a 320/200: the hub overflows by ${hubFit.hubOverflow}px`);
    const clippedNames = hubFit.names.filter((name) => name.scrollWidth > name.width + 1);
    if (clippedNames.length) failures.push(`V9a 320/200: exercise names are clipped — ${JSON.stringify(clippedNames)}`);
    if (!hubFit.prs.length) failures.push('V9a 320/200: the PR badge did not render');
    if (hubFit.prs.some((pr) => pr.width === 0 || pr.right > hubFit.vw + 1)) {
      failures.push(`V9a 320/200: the PR badge leaves the viewport — ${JSON.stringify(hubFit.prs)}`);
    }
    if (hubFit.stacks.some((overflow) => overflow !== 'auto')) {
      failures.push(`V9a 320/200: a chart stack is not a scoped rail — ${hubFit.stacks.join(',')}`);
    }

    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.click('#analytics-weekly-review [data-an-tab="month"]');
    await page.waitForSelector('#blockReviewContainer .pg-block', { timeout: 4000 });
    await page.waitForTimeout(300);
    const reviewFit = await page.evaluate(() => {
      const review = document.getElementById('analytics-weekly-review');
      const bars = review?.querySelector('.wrev-bars');
      const table = review?.querySelector('.table-wrapper');
      const stats = review?.querySelector('.wrev-stats');
      return {
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        reviewOverflow: review ? review.scrollWidth - review.clientWidth : null,
        barsOverflowX: bars ? getComputedStyle(bars).overflowX : '',
        statsColumns: stats ? getComputedStyle(stats).gridTemplateColumns : '',
        tableTabIndex: table ? table.tabIndex : null,
        tableOverflowX: table ? getComputedStyle(table).overflowX : '',
      };
    });
    console.log('V9a synthetic 320/200 review', JSON.stringify(reviewFit));
    if (reviewFit.docOverflow > 0) failures.push(`V9a 320/200 review: whole-document overflow ${reviewFit.docOverflow}px`);
    if (reviewFit.reviewOverflow > 1) failures.push(`V9a 320/200 review: the review overflows by ${reviewFit.reviewOverflow}px`);
    if (reviewFit.barsOverflowX !== 'auto') failures.push('V9a 320/200 review: the 12-week chart is not a scoped rail');
    if (reviewFit.statsColumns.split(' ').length !== 1) failures.push(`V9a 320/200 review: the stats did not reflow to one column (${reviewFit.statsColumns})`);
    if (reviewFit.tableTabIndex !== 0 || reviewFit.tableOverflowX !== 'auto') {
      failures.push(`V9a 320/200 review: the exact table is not keyboard-scrollable (${reviewFit.tableTabIndex}/${reviewFit.tableOverflowX})`);
    }
    await page.keyboard.press('Tab');
    const tableFocus = await page.evaluate(() => {
      const el = document.querySelector('#analytics-weekly-review .table-wrapper');
      el.focus();
      const cs = getComputedStyle(el);
      return {
        focused: document.activeElement === el,
        focusVisible: el.matches(':focus-visible'),
        outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`,
      };
    });
    if (!tableFocus.focused || !tableFocus.focusVisible || !tableFocus.outline.startsWith('2px solid')) {
      failures.push(`V9a 320/200 review: the table focus ring is not visible (${JSON.stringify(tableFocus)})`);
    }
    if (errors.length) failures.push(`V9a synthetic: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // A brand-new profile must lead with one honest empty state, not four dashes.
  {
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'dark' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify({
      schemaVersion: 5, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'current',
      settings: { sex: 'male', name: 'New', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true },
      weeks: {},
    })]);
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band');
    const empty = await page.$eval('#analytics-hub', (section) => ({
      hasEmptyLead: !!section.querySelector('.ph-empty'),
      hasWeekHero: !!section.querySelector('.ph-week'),
      bands: section.querySelectorAll('.pg-band').length,
      // No fabricated comparison may survive an empty week.
      deltas: section.querySelectorAll('.pg-pulse__delta').length,
    }));
    console.log('Progress hub empty profile:', JSON.stringify(empty));
    if (!empty.hasEmptyLead) failures.push('empty profile: missing the single leading empty state');
    // On an empty profile the leading empty state is the answer, and no band
    // may invent data. Pulse's empty state plus the intro is two at most.
    if (empty.bands > 2) failures.push(`empty profile: expected an empty lead, got ${empty.bands} bands`);
    if (empty.deltas !== 0) failures.push('empty profile: rendered a comparison with nothing to compare');
    await context.close();
  }

  // The Year in Review is seasonal, so its real surface can only be exercised
  // with a pinned clock. The fixture spans 2026 with a strength + run week in
  // every month, a January streak, two PRs and a 50-character custom lift.
  {
    const { context, page, errors } = await openYearReview(browser, { todayISO: '2026-12-15', width: 390 }, failures);
    const seen = await readYearReview(page);
    console.log('Year in Review (390px/kg, pinned December):', JSON.stringify({ ...seen, text: seen.text.slice(0, 360) }));

    if (!seen.exists || seen.hidden || seen.display === 'none' || seen.height <= 0) {
      failures.push('year review 390kg: the section is not visible in December');
    }
    if (seen.headingText !== 'Year in Review' || seen.headingHeight <= 0) {
      failures.push(`year review 390kg: missing a visible Year in Review heading (${seen.headingText}/${seen.headingHeight})`);
    }
    if (!/Year in Review/.test(seen.sectionText)) failures.push('year review 390kg: missing the Year in Review heading');
    if (!/2026/.test(seen.text)) failures.push('year review 390kg: the hero does not name the year');
    if (!seen.text.includes('Jan 1 – Dec 15, 2026')) failures.push(`year review 390kg: missing the explicit partial-year range (${seen.text.slice(0, 140)})`);
    if (!/\b26 sessions\b/.test(seen.text)) failures.push('year review 390kg: the hero does not report the annual session count');
    if (!seen.statLabels.includes('Working sets')) failures.push('year review 390kg: missing the working-sets stat');
    if (seen.statValues[0] !== '14,650 kg') failures.push(`year review 390kg: Lifted should be 14,650 kg (got ${seen.statValues[0]})`);
    if (seen.statValues[1] !== '60 km') failures.push(`year review 390kg: Run should be 60 km (got ${seen.statValues[1]})`);
    if (seen.statValues[2] !== '32') failures.push(`year review 390kg: working sets should be 32 (got ${seen.statValues[2]})`);
    if (seen.statValues[3] !== '2') failures.push(`year review 390kg: e1RM PR count should be 2 (got ${seen.statValues[3]})`);
    if (!/Most trained/.test(seen.text) || !/January/.test(seen.text)) failures.push('year review 390kg: missing the best month');
    if (!/Longest training streak/.test(seen.text) || !/3 days/.test(seen.text) || !/14 active days/.test(seen.text)) {
      failures.push('year review 390kg: missing the in-year training streak or active-day count');
    }
    if (!/Top exercises/.test(seen.text) || !seen.longNameVisible) failures.push('year review 390kg: missing the top exercises/long-named lift');
    if (!/e1RM PRs/.test(seen.text) || !/Barbell Bench Press/.test(seen.text) || !/128 kg/.test(seen.text)) {
      failures.push('year review 390kg: missing the annual e1RM PR');
    }

    // G4: the year heatmap is always available and independent of the seasonal recap.
    const heat = seen.heatmap;
    if (!heat.exists || heat.hidden || heat.height <= 0) failures.push('year heatmap 390kg: the section is not visible');
    if (heat.heading !== 'Year at a glance') failures.push(`year heatmap 390kg: missing the heading (${heat.heading})`);
    if (heat.months !== 12) failures.push(`year heatmap 390kg: expected 12 months, got ${heat.months}`);
    if (heat.days < 300) failures.push(`year heatmap 390kg: only ${heat.days} tappable days`);
    if (!heat.shaded) failures.push('year heatmap 390kg: no day is shaded by time trained');
    if (!/trained/.test(heat.text)) failures.push(`year heatmap 390kg: no measured total (${heat.text})`);
    if (heat.overflow || seen.documentOverflow) failures.push('year heatmap 390kg: horizontal overflow');
    const yearShare = await page.locator('[data-action="share-year-review"]').count();
    if (yearShare !== 1) failures.push('year review 390kg: missing the share action');
    else {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
        page.click('[data-action="share-year-review"]'),
      ]);
      if (!download || download.suggestedFilename() !== 'openhybrid-year-review-2026.png') {
        failures.push(`year review 390kg: the share card did not download (${download?.suggestedFilename?.() || 'none'})`);
      }
    }
    // The Reports row must open the tab that actually contains the year, not
    // Review's Overview (which has no year section).
    await page.evaluate(() => document.querySelector('.bottom-nav [data-target="analytics"]')?.click());
    await page.waitForSelector('#analytics-hub.active', { timeout: 4000 });
    const yearRow = page.locator('.pg-reviews__seg[data-context="year-review"]');
    if (await yearRow.count() !== 1) {
      failures.push('year review 390kg: Reports has no Year in Review row');
    } else {
      await yearRow.click();
      await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
      const activeTab = await page.$eval('#analytics-weekly-review .an-tab--active', (el) => el.getAttribute('data-an-tab')).catch(() => '');
      const yearVisible = await page.$eval('#yearReviewContainer', (el) => !el.hidden && el.getBoundingClientRect().height > 0).catch(() => false);
      if (activeTab !== 'year') failures.push(`year review 390kg: Reports opened Review "${activeTab}" instead of Year`);
      if (!yearVisible) failures.push('year review 390kg: Reports opened a tab without the year section');
    }
    // A shaded day opens that date in History, not a second Progress calendar.
    const tapped = await page.evaluate(() => {
      const button = document.querySelector('#yearHeatmapContainer [data-action="open-activities-day"][data-date="2026-11-10"]');
      if (!button) return false;
      button.click();
      return true;
    });
    if (!tapped) failures.push('year heatmap 390kg: the 10 November cell is missing');
    else {
      const opened = await page.waitForFunction(
        () => document.getElementById('activitiesScreen')?.style.display === 'block',
        null, { timeout: 4000 },
      ).then(() => true).catch(() => false);
      const history = await page.evaluate(() => ({
        content: document.getElementById('activitiesContent')?.textContent?.replace(/\s+/g, ' ') || '',
      }));
      if (!opened) failures.push('year heatmap 390kg: tapping a day did not open History');
      else if (!/November 2026/.test(history.content) || !/Back Squat/.test(history.content)) {
        failures.push(`year heatmap 390kg: History is not filtered to the tapped day (${history.content.slice(0, 120)})`);
      }
    }
    if (seen.documentOverflow || seen.containerOverflow) failures.push('year review 390kg: horizontal overflow');
    if (errors.length) failures.push(`year review 390kg: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // The same recap in the athlete's other units: pounds are labelled, never
  // converted, and the run follows the distance setting.
  {
    const { context, page, errors } = await openYearReview(browser, {
      todayISO: '2026-12-15', width: 390, theme: 'light', weightUnit: 'lbs', distanceUnit: 'mi',
    }, failures);
    const seen = await readYearReview(page);
    console.log('Year in Review (390px/lbs, pinned December):', JSON.stringify({ ...seen, text: seen.text.slice(0, 220) }));

    if (!seen.exists || seen.hidden || seen.height <= 0) failures.push('year review 390lbs: the section is not visible');
    if (seen.statValues[0] !== '14,650 lb') failures.push(`year review 390lbs: Lifted should be 14,650 lb (got ${seen.statValues[0]})`);
    if (seen.statValues[1] !== '37.3 mi') failures.push(`year review 390lbs: Run should be 37.3 mi (got ${seen.statValues[1]})`);
    if (!/128 lbs/.test(seen.text)) failures.push('year review 390lbs: the PR does not use pounds');
    if (seen.documentOverflow || seen.containerOverflow) failures.push('year review 390lbs: horizontal overflow');
    if (errors.length) failures.push(`year review 390lbs: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // IM3 — the detail remains readable at 200% text in both themes.
  for (const [width, theme] of [[320, 'dark'], [390, 'light']]) {
    const context = await mainContext(browser, { viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: theme });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture(theme))]);
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'html{font-size:200%!important;}' });
    await openHub(page);
    await page.click('#analytics-hub [data-band="exercises"] .se-entry');
    await page.waitForSelector('#analytics-set-effort.active');
    const zoom = await page.$eval('#analytics-set-effort', (el) => {
      const vw = document.documentElement.clientWidth;
      const rows = [...el.querySelectorAll('.se-row')];
      return {
        overflow: document.documentElement.scrollWidth > vw + 1,
        hero: el.querySelector('.se-hero__value')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        rows: rows.length,
        rowValues: rows.map((row) => row.querySelector('.se-row__value')?.textContent?.trim() || ''),
        valuesVisible: rows.every((row) => (row.querySelector('.se-row__value')?.getBoundingClientRect().height || 0) > 0),
        valuesBelow: rows.every((row) => {
          const label = row.querySelector('.se-row__label')?.getBoundingClientRect();
          const value = row.querySelector('.se-row__value')?.getBoundingClientRect();
          return !!label && !!value && value.top > label.top + 4;
        }),
        controls: [...el.querySelectorAll('button, summary')].filter((node) => {
          const r = node.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 43;
        }).length,
      };
    });
    if (zoom.overflow) failures.push(`${width}px @200%: Set effort overflows horizontally`);
    if (zoom.hero !== '7 of 9') failures.push(`${width}px @200%: coverage is "${zoom.hero}"`);
    if (zoom.rows !== 3 || !zoom.valuesVisible) failures.push(`${width}px @200%: split values are not visible`);
    if (!zoom.valuesBelow) failures.push(`${width}px @200%: split values did not wrap beneath their labels`);
    if (zoom.controls) failures.push(`${width}px @200%: ${zoom.controls} Set effort controls are below 44px`);
    console.log(`  ${width}px @200% Set effort`, JSON.stringify(zoom));
    await context.close();
  }

  // IM3 — no ratings and one rating have specific copy, no bogus zero split.
  for (const [label, mutate, expected] of [
    ['no ratings', (state) => {
      for (const week of Object.values(state.weeks)) {
        for (const dayLifts of Object.values(week.lifts || {})) {
          for (const sets of Object.values(dayLifts || {})) {
            if (!Array.isArray(sets)) continue;
            for (const set of sets) { delete set.rir; delete set.failure; }
          }
        }
      }
      return state;
    }, { hero: '0 of 9', note: 'No set effort recorded', split: false }],
    ['one rating', (state) => {
      for (const week of Object.values(state.weeks)) {
        for (const dayLifts of Object.values(week.lifts || {})) {
          for (const sets of Object.values(dayLifts || {})) {
            if (!Array.isArray(sets)) continue;
            for (const set of sets) { delete set.rir; delete set.failure; }
          }
        }
      }
      state.weeks['2'].lifts.mon['Bench Press'][0].rir = 2;
      return state;
    }, { hero: '1 of 9', note: 'Record effort on at least 3 sets to see the split.', split: false }],
  ]) {
    const state = mutate(fixture('light'));
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'light' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(state)]);
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.click('#analytics-hub [data-band="exercises"] .se-entry');
    await page.waitForSelector('#analytics-set-effort.active');
    const read = await page.$eval('#analytics-set-effort', (el) => ({
      hero: el.querySelector('.se-hero__value')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      note: el.querySelector('.se-note')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      rows: el.querySelectorAll('.se-row').length,
      trend: el.querySelectorAll('.se-trend__svg').length,
      table: el.querySelectorAll('.pg-data tbody tr').length,
    }));
    if (read.hero !== expected.hero) failures.push(`Set effort ${label}: hero is "${read.hero}"`);
    if (!read.note.includes(expected.note)) failures.push(`Set effort ${label}: note is "${read.note}"`);
    if (expected.split === false && (read.rows || read.trend || read.table)) {
      failures.push(`Set effort ${label}: rendered a split/trend/table without enough ratings`);
    }
    console.log(`Set effort ${label}:`, JSON.stringify(read));
    await context.close();
  }

  // IM3 — a real calculation failure renders the shared error state, and the
  // retry re-renders the same inherited context without raw exception text.
  {
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'light' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture('light'))]);
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub [data-band="exercises"] .se-entry');
    await page.click('#analytics-hub [data-band="exercises"] .se-entry');
    await page.waitForSelector('#analytics-set-effort.active');
    await page.evaluate(async () => {
      const state = await import('./js/state.js');
      const analytics = await import('./js/analytics.js');
      window.__im3Weeks = state.appState.weeks;
      let reads = 0;
      state.appState.weeks = new Proxy({}, {
        ownKeys(target) {
          reads += 1;
          // Let the week navigator's first read succeed; fail the detail's collector.
          if (reads > 1) throw new Error('forced');
          return Reflect.ownKeys(target);
        },
      });
      analytics.renderAnalytics();
    });
    await page.waitForSelector('#analytics-set-effort .pg-state--error', { timeout: 4000 }).catch(() => {
      failures.push('Set effort forced error did not render the error state');
    });
    const failure = await page.evaluate(() => ({
      message: document.querySelector('#analytics-set-effort .pg-state__message')?.textContent?.trim() || '',
      retry: !!document.querySelector('#analytics-set-effort [data-action="retry-set-effort"]'),
      raw: document.body.textContent.includes('forced'),
    }));
    if (failure.message !== 'Couldn’t calculate set effort.') failures.push(`Set effort error copy is "${failure.message}"`);
    if (!failure.retry) failures.push('Set effort error has no Try again control');
    if (failure.raw) failures.push('Set effort exposed the raw exception text');
    await page.evaluate(async () => {
      const state = await import('./js/state.js');
      state.appState.weeks = window.__im3Weeks;
    });
    await page.click('#analytics-set-effort [data-action="retry-set-effort"]');
    await page.waitForSelector('#analytics-set-effort .se-hero__value', { timeout: 4000 }).catch(() => {
      failures.push('Set effort retry did not recover');
    });
    const recovered = await page.$eval('#analytics-set-effort .se-hero__value', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
    if (recovered !== '7 of 9') failures.push(`Set effort retry rendered "${recovered}"`);
    console.log('Set effort forced error/retry:', JSON.stringify({ failure, recovered }));
    await context.close();
  }

  // A long custom exercise name must wrap at both narrow widths (light theme).
  for (const width of [320, 412]) {
    const { context, page, errors } = await openYearReview(browser, {
      todayISO: '2026-12-15', width, theme: 'light',
    }, failures);
    const seen = await readYearReview(page);
    console.log(`Year in Review (${width}px/light, long name):`, JSON.stringify({
      visible: seen.exists && !seen.hidden && seen.height > 0,
      longNameVisible: seen.longNameVisible,
      containerOverflow: seen.containerOverflow,
      documentOverflow: seen.documentOverflow,
    }));

    if (!seen.exists || seen.hidden || seen.height <= 0) failures.push(`year review ${width}px: the section is not visible`);
    if (seen.headingText !== 'Year in Review') failures.push(`year review ${width}px: missing the heading`);
    if (!seen.longNameVisible) failures.push(`year review ${width}px: the long-named exercise is missing`);
    if (seen.containerOverflow) failures.push(`year review ${width}px: the container overflows horizontally`);
    if (seen.documentOverflow) failures.push(`year review ${width}px: the page overflows horizontally`);
    if (!seen.heatmap.exists || seen.heatmap.hidden) failures.push(`year heatmap ${width}px: the section is not visible`);
    if (seen.heatmap.overflow) failures.push(`year heatmap ${width}px: the heatmap overflows horizontally`);
    if (errors.length) failures.push(`year review ${width}px: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // Off-season (June 2027): the whole section is absent — container AND heading
  // — while the rest of Stats still renders.
  {
    const { context, page, errors } = await openYearReview(browser, { todayISO: '2027-06-15', width: 390 }, failures);
    const seen = await readYearReview(page);
    console.log('Year in Review (June, off-season):', JSON.stringify({
      exists: seen.exists,
      hidden: seen.hidden,
      display: seen.display,
      height: seen.height,
      yearHeadings: seen.yearHeadings,
      weeklyReviewVisible: seen.weeklyReviewVisible,
    }));

    if (!seen.exists) failures.push('year review off-season: the container is missing');
    if (!seen.heatmap.exists || seen.heatmap.hidden || seen.heatmap.days < 1) {
      failures.push('year heatmap off-season: the always-available year view did not render');
    }
    if (!seen.hidden || seen.display !== 'none' || seen.height !== 0) {
      failures.push(`year review off-season: the container is visible (${seen.display}/${seen.height})`);
    }
    if (seen.yearHeadings.length !== 0 || seen.headingHeight !== 0 || seen.text !== '') {
      failures.push('year review off-season: a Year in Review heading or copy survived');
    }
    // Off-season the Year tab still exists (Year at a glance); Week must still
    // carry its story when the athlete switches to it.
    const weekStillRenders = await page.evaluate(async () => {
      document.querySelector('#analytics-weekly-review [data-an-tab="week"]')?.click();
      await new Promise((resolve) => setTimeout(resolve, 150));
      return !!document.querySelector('#weeklyReviewContainer');
    });
    if (!weekStillRenders) failures.push('year review off-season: the Week tab no longer renders');
    if (errors.length) failures.push(`year review off-season: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // ST7 — the athlete's week start drives EVERY calendar surface, and changing
  // it repaints the visible one instead of waiting for an unrelated navigation
  // (S-F3). Program weeks are plan indices and must NOT move with it.
  // -------------------------------------------------------------------------
  {
    const context = await mainContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'dark' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture('dark'))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(message.text()) && !/net::ERR_/.test(message.text())) errors.push(message.text());
    });

    const readRail = () => page.$eval('#homeWeekDays', (host) => ({
      dates: [...host.querySelectorAll('[data-home-date]')].map((cell) => cell.getAttribute('data-home-date')),
      names: [...host.querySelectorAll('.home-week-day__name')].map((cell) => cell.textContent.trim()),
    }));
    const dayNum = (key) => Number(String(key).slice(8, 10));
    // The Sunday that opens the current week once the athlete chooses Sunday.
    // Derive it from TODAY, not from the Monday of the week: when this check
    // runs on a Sunday, Monday-of-week is six days ago and the Sunday start is
    // today (the old `MON - 1` arithmetic expected the previous week).
    const sunday = addDays(today, -new Date(`${today}T12:00:00Z`).getUTCDay());

    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]');
    const before = await readRail();
    if (before.names[0] !== 'Mon') failures.push(`week start: Home rail did not open on Monday (${before.names.join(',')})`);

    // Drive the REAL Settings control, not the state object.
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay [data-action="open-settings-category"]');
    await page.click('#settingsOverlay [data-action="open-settings-category"][data-context="training"]');
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.schedule"]');
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.schedule"]');
    await page.waitForSelector('#settingsPageHost [data-setting-segment="weekStartDay"][data-value="sun"]', { timeout: 4000 })
      .catch(() => failures.push('week start: the Settings control for "Week starts on" is missing'));
    await page.click('#settingsPageHost [data-setting-segment="weekStartDay"][data-value="sun"]');
    // Two levels back: leaf → Training → Settings root, then out to Home.
    await page.click('#settingsPageHost .s-back');
    await page.waitForFunction(() => document.querySelector('#settingsPageHost .s-page__title')?.textContent?.trim() === 'Training');
    await page.click('#settingsPageHost .s-back');
    await page.waitForSelector('#settingsPageHost .s-home');
    await page.click('#settingsOverlay [data-action="close-settings"]');

    // S-F3: no reload, no tab switch — the rail under the sheet must be the
    // Sunday week by the time Settings closes.
    await page.waitForFunction(
      () => document.querySelector('#homeWeekDays .home-week-day__name')?.textContent?.trim() === 'Sun',
      null,
      { timeout: 3000 },
    ).catch(() => failures.push('week start: Home did not repaint after the setting changed (S-F3)'));
    const after = await readRail();
    if (after.names[0] !== 'Sun') failures.push(`week start: Home rail still starts ${after.names[0]} after choosing Sunday`);
    if (after.dates[0] !== sunday) failures.push(`week start: Home rail starts ${after.dates[0]}, expected the Sunday ${sunday}`);
    if (after.dates.at(-1) !== addDays(sunday, 6)) failures.push(`week start: Home rail ends ${after.dates.at(-1)}, expected ${addDays(sunday, 6)}`);
    if (!after.dates.includes(today)) failures.push(`week start: today ${today} fell out of the visible week`);

    // Progress follows the same week: Pulse names the Sunday–Saturday range.
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active [data-band="pulse"]');
    const eyebrow = await page.$eval('[data-band="pulse"] .pg-band__sub', (el) => el.textContent.trim());
    const startsOnSunday = eyebrow.startsWith(`${dayNum(sunday)} `) || eyebrow.startsWith(`${dayNum(sunday)}–`);
    if (!startsOnSunday) failures.push(`week start: Pulse names "${eyebrow}" instead of the Sunday week (${sunday})`);

    // The PROGRAM week is a plan index: it must still be Monday-anchored.
    const anchor = await page.evaluate(async () => {
      const mod = await import('/js/dates.js');
      return mod.startOfProgramWeek('2026-11-22');
    });
    if (anchor !== '2026-11-16') failures.push(`week start: startOfProgramWeek moved with the preference (${anchor})`);

    console.log('Week start (390px):', JSON.stringify({ before: before.names, after: after.names, sunday, pulse: eyebrow }));
    if (errors.length) failures.push(`week start: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }
  // ---- TI2: one coaching action in the live Week review -------------------
  {
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 900 }, timezoneId: TZ, colorScheme: 'light',
    });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value),
      [STORAGE_KEY, JSON.stringify(coachingFixture('light'))]);
    await context.addInitScript(pinClock, Date.parse('2026-11-19T09:00:00+11:00'));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 4000 });
    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.waitForSelector('#wrevCoachingLink', { timeout: 4000 });
    const week = await page.evaluate(() => {
      const row = document.querySelector('.wrev-coaching');
      const link = document.getElementById('wrevCoachingLink');
      return {
        heading: row?.querySelector('h3')?.textContent?.trim() || '',
        action: row?.querySelector('.wrev-coaching__action')?.textContent?.trim() || '',
        evidence: row?.querySelector('.wrev-coaching__evidence')?.textContent?.trim() || '',
        link: link?.textContent?.trim() || '',
        linkAction: link?.getAttribute('data-action') || '',
        week: link?.getAttribute('data-week') || '',
        returnAttr: link?.getAttribute('data-coaching-return') || '',
        linkHeight: link?.getBoundingClientRect().height || 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    console.log('Week coaching (390px):', JSON.stringify(week));
    if (week.heading !== 'One thing to review') failures.push('week coaching: missing the One thing to review heading');
    if (week.action !== 'Start with your next planned workout.') failures.push(`week coaching: action is "${week.action}"`);
    if (week.evidence !== 'In the past 14 days, 2 of 4 scheduled strength sessions had no workout logged.') {
      failures.push(`week coaching: evidence is "${week.evidence}"`);
    }
    if (week.link !== 'View this week’s plan ›') failures.push(`week coaching: link is "${week.link}"`);
    if (week.linkAction !== 'open-program-detail' || week.week !== '3') failures.push('week coaching: route is not the exact plan week');
    if (week.returnAttr !== '1') failures.push('week coaching: route does not declare its return row');
    if (week.linkHeight < 44) failures.push(`week coaching: link target is ${week.linkHeight}px`);
    if (week.overflow) failures.push('week coaching: 390px has horizontal overflow');

    await page.click('#wrevCoachingLink');
    await page.waitForSelector('#programDetailScreen', { state: 'visible', timeout: 4000 });
    const detail = await page.evaluate(() => ({
      tab: document.querySelector('.view-container.active')?.id || '',
      text: document.getElementById('programDetailContent')?.textContent?.replace(/\s+/g, ' ') || '',
    }));
    if (detail.tab !== 'view-program' || !/Week 3 of 12/.test(detail.text)) {
      failures.push(`week coaching: the route did not open Week 3 (${detail.tab || 'no tab'})`);
    }
    await page.locator('.detail-back-btn').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.waitForTimeout(300);
    const back = await page.evaluate(() => ({
      tab: document.querySelector('.view-container.active')?.id || '',
      focus: document.activeElement?.id || '',
      row: !!document.querySelector('.wrev-coaching'),
    }));
    if (back.tab !== 'view-analytics' || back.focus !== 'wrevCoachingLink' || !back.row) {
      failures.push(`week coaching: Back lost the Review row or focus (${JSON.stringify(back)})`);
    }

    // A historical week is observational; returning to this week restores the
    // same row. The calendar offset is retained, not reset to the hub.
    await page.click('#weekNavPrev');
    await page.waitForTimeout(450);
    const historical = await page.evaluate(() => ({
      current: document.querySelector('#analytics-weekly-review.active') ? true : false,
      row: !!document.querySelector('.wrev-coaching'),
      text: document.getElementById('weeklyReviewContainer')?.textContent?.replace(/\s+/g, ' ') || '',
    }));
    if (!historical.current) failures.push('week coaching: previous week left the Review surface');
    if (historical.row) failures.push('week coaching: a historical week still shows coaching');
    if (/One thing to review/.test(historical.text)) failures.push('week coaching: historical text still claims coaching');
    await page.click('#weekNavToday');
    await page.waitForSelector('#wrevCoachingLink', { timeout: 4000 }).catch(() => {
      failures.push('week coaching: returning to this week did not restore the row');
    });
    if (errors.length) failures.push(`week coaching: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // Worst-case Week layout: 320px at 200% text, plus 412px default.
  for (const [width, scale] of [[320, 2], [412, 1]]) {
    const label = `week coaching ${width}px${scale === 2 ? ' 200%' : ''}`;
    const context = await createBrowserContext(browser, {
      viewport: { width, height: scale === 2 ? 1200 : 900 }, timezoneId: TZ, colorScheme: 'dark',
    });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value),
      [STORAGE_KEY, JSON.stringify(coachingFixture('dark'))]);
    await context.addInitScript(pinClock, Date.parse('2026-11-19T09:00:00+11:00'));
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 4000 });
    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.waitForSelector('#wrevCoachingLink', { timeout: 4000 });
    if (scale === 2) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(400);
    const fit = await page.evaluate(() => {
      const row = document.querySelector('.wrev-coaching');
      const link = document.getElementById('wrevCoachingLink');
      const clipped = row ? [...row.querySelectorAll('h3, p, button')]
        .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        .map((el) => el.className || el.tagName) : [];
      return {
        row: !!row,
        linkHeight: link?.getBoundingClientRect().height || 0,
        clipped,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    if (!fit.row) failures.push(`${label}: coaching row is missing`);
    if (fit.linkHeight < 44) failures.push(`${label}: link target is ${fit.linkHeight}px`);
    if (fit.clipped.length) failures.push(`${label}: clipped text (${fit.clipped.join(', ')})`);
    if (fit.overflow) failures.push(`${label}: horizontal overflow`);
    await context.close();
  }

  // ---- TI3: programme block review ----------------------------------------
  {
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 900 }, timezoneId: TZ, colorScheme: 'light',
    });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value),
      [STORAGE_KEY, JSON.stringify(blockReviewFixture('light'))]);
    await context.addInitScript(pinClock, Date.parse('2026-11-25T09:00:00+11:00'));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 4000 });
    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.click('#analytics-weekly-review [data-an-tab="month"]');
    await page.waitForSelector('#blockReviewContainer .pg-block', { timeout: 4000 });
    await page.waitForTimeout(350);
    const block = await page.evaluate(() => {
      const host = document.getElementById('blockReviewContainer');
      const text = host?.textContent?.replace(/\s+/g, ' ').trim() || '';
      return {
        title: host?.querySelector('.pg-block__title')?.textContent?.trim() || '',
        range: host?.querySelector('.pg-block__range')?.textContent?.trim() || '',
        plan: host?.querySelector('.pg-block__plan')?.textContent?.trim() || '',
        planned: host?.querySelector('#blockPlannedTitle')?.parentElement?.textContent?.replace(/\s+/g, ' ').trim() || '',
        sets: host?.querySelector('#blockSetsTitle')?.parentElement?.textContent?.replace(/\s+/g, ' ').trim() || '',
        comparisons: host?.querySelectorAll('.pg-block__compare').length || 0,
        showAll: !!host?.querySelector('#blockAllComparisonsDetails'),
        statusPill: host?.querySelectorAll('.pg-block__status').length || 0,
        adherence: /Avg plan adherence/i.test(text),
        planLink: host?.querySelector('#blockPlanLink')?.getAttribute('data-week') || '',
        planHeight: host?.querySelector('#blockPlanLink')?.getBoundingClientRect().height || 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    console.log('TI3 block review:', JSON.stringify({ ...block, planned: block.planned.slice(0, 180), sets: block.sets.slice(0, 180) }));
    if (block.title !== 'Block Review') failures.push(`TI3 block: title is "${block.title}"`);
    if (!block.range.includes('4 completed calendar weeks')) failures.push(`TI3 block: range is "${block.range}"`);
    if (!block.plan.includes('TI3 Block Test') || !block.plan.includes('Current activation')) failures.push(`TI3 block: plan line is "${block.plan}"`);
    if (!block.planned.includes('7 of 12') || !block.planned.includes('7 finished') || !block.planned.includes('5 with no strength logged')) {
      failures.push(`TI3 block: planned attendance is wrong (${block.planned})`);
    }
    if (!block.sets.includes('19 of 19') || !block.sets.includes('7 saved workouts')) failures.push(`TI3 block: set targets are wrong (${block.sets})`);
    if (!block.sets.includes('23 working sets across 8 strength workouts')) failures.push(`TI3 block: all-strength line is wrong (${block.sets})`);
    if (!block.sets.includes('Includes strength workouts outside this plan')) failures.push('TI3 block: outside-plan scope is not disclosed');
    if (block.comparisons !== 4 || !block.showAll) failures.push(`TI3 block: comparison expansion is wrong (${block.comparisons}/${block.showAll})`);
    if (block.statusPill !== 0) failures.push('TI3 block: the old status pill is still present');
    if (block.adherence) failures.push('TI3 block: the calendar report still shows average adherence');
    if (block.planLink !== '5' || block.planHeight < 44) failures.push(`TI3 block: plan link is wrong (${block.planLink}/${block.planHeight})`);
    if (block.overflow) failures.push('TI3 block: 390px has horizontal overflow');

    // Passive expansion and refresh write nothing.
    const before = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    await page.click('#blockScheduledDetails summary');
    await page.click('#blockCompareDetails-0 summary');
    await page.waitForTimeout(300);
    const after = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    if (before !== after) failures.push('TI3 block: expanding evidence wrote stored state');

    const rowTop = await page.locator('#blockSession-0').evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    await page.evaluate((top) => window.scrollTo(0, Math.max(0, top - 120)), rowTop);
    await page.waitForTimeout(100);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await page.click('#blockSession-0');
    await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 4000 });
    await page.locator('#activitiesBack').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.waitForTimeout(350);
    const back = await page.evaluate(() => ({
      tab: document.querySelector('.view-container.active')?.id || '',
      focus: document.activeElement?.id || '',
      details: !!document.querySelector('#blockScheduledDetails')?.open,
      scroll: window.scrollY,
      block: !!document.querySelector('#blockReviewContainer .pg-block'),
    }));
    if (back.tab !== 'view-analytics' || back.focus !== 'blockSession-0' || !back.details || !back.block) {
      failures.push(`TI3 block: Back from History lost Month/focus/details (${JSON.stringify(back)})`);
    }
    if (Math.abs(back.scroll - scrollBefore) > 12) failures.push(`TI3 block: Back lost Month scroll (${back.scroll} vs ${scrollBefore})`);

    await page.locator('#blockCompareDetails-0').evaluate((el) => { el.open = true; });
    await page.waitForTimeout(100);
    await page.click('#blockCompare-0-Earlier-0');
    await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 4000 });
    await page.locator('#activitiesBack').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(350);
    const compareBack = await page.evaluate(() => ({
      focus: document.activeElement?.id || '',
      details: !!document.querySelector('#blockCompareDetails-0')?.open,
    }));
    if (compareBack.focus !== 'blockCompare-0-Earlier-0' || !compareBack.details) {
      failures.push(`TI3 block: Back from comparison evidence lost the disclosure (${JSON.stringify(compareBack)})`);
    }

    await page.click('#blockPlanLink');
    await page.waitForSelector('#programDetailScreen', { state: 'visible', timeout: 4000 });
    const plan = await page.evaluate(() => ({
      tab: document.querySelector('.view-container.active')?.id || '',
      text: document.getElementById('programDetailContent')?.textContent?.replace(/\s+/g, ' ') || '',
    }));
    if (plan.tab !== 'view-program' || !/Week 5 of 8/.test(plan.text)) failures.push(`TI3 block: plan route did not open Week 5 (${plan.tab})`);
    await page.locator('.detail-back-btn').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.waitForTimeout(350);
    const planBack = await page.evaluate(() => ({
      focus: document.activeElement?.id || '',
      month: document.querySelector('#analytics-weekly-review [data-an-tab="month"]')?.getAttribute('aria-pressed') === 'true',
      block: !!document.querySelector('#blockReviewContainer .pg-block'),
    }));
    if (planBack.focus !== 'blockPlanLink' || !planBack.month || !planBack.block) {
      failures.push(`TI3 block: Back from plan lost Month/focus (${JSON.stringify(planBack)})`);
    }

    // Expansion is real, and the Week tab round-trip leaves one Month review.
    const afterPlan = await page.evaluate(() => ({
      month: document.querySelector('#analytics-weekly-review [data-an-tab="month"]')?.getAttribute('aria-pressed') === 'true',
      all: !!document.querySelector('#blockAllComparisonsDetails'),
      comparisons: document.querySelectorAll('.pg-block__compare').length,
      block: !!document.querySelector('#blockReviewContainer .pg-block'),
    }));
    console.log('TI3 after plan back:', JSON.stringify(afterPlan));
    if (!afterPlan.all) {
      failures.push(`TI3 block: Show all comparable lifts is missing after plan Back (${JSON.stringify(afterPlan)})`);
    } else {
      await page.click('#blockAllComparisonsDetails summary');
      const comparisonCount = await page.locator('.pg-block__compare').count();
      if (comparisonCount !== 4) failures.push(`TI3 block: Show all comparable lifts rendered ${comparisonCount} rows`);
      await page.locator('#blockCompareDetails-3').evaluate((el) => { el.open = true; });
      await page.waitForTimeout(100);
      await page.click('#blockCompare-3-Earlier-0');
      await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 4000 });
      await page.locator('#activitiesBack').focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(350);
      const nestedBack = await page.evaluate(() => ({
        focus: document.activeElement?.id || '',
        inner: !!document.querySelector('#blockCompareDetails-3')?.open,
        outer: !!document.querySelector('#blockAllComparisonsDetails')?.open,
      }));
      if (nestedBack.focus !== 'blockCompare-3-Earlier-0' || !nestedBack.inner || !nestedBack.outer) {
        failures.push(`TI3 block: nested comparison Back lost its disclosure (${JSON.stringify(nestedBack)})`);
      }
    }
    await page.click('#analytics-weekly-review [data-an-tab="week"]');
    await page.waitForTimeout(250);
    await page.click('#analytics-weekly-review [data-an-tab="month"]');
    await page.waitForTimeout(250);
    if (await page.locator('#blockReviewContainer .pg-block').count() !== 1) failures.push('TI3 block: Month round-trip duplicated the review');
    if (errors.length) failures.push(`TI3 block: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // 320px at 200% text, imperial units: the evidence table and links must wrap.
  {
    const seed = blockReviewFixture('dark');
    seed.settings.weightUnit = 'lbs';
    const context = await createBrowserContext(browser, {
      viewport: { width: 320, height: 1200 }, timezoneId: TZ, colorScheme: 'dark',
    });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(seed)]);
    await context.addInitScript(pinClock, Date.parse('2026-11-25T09:00:00+11:00'));
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 4000 });
    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.click('#analytics-weekly-review [data-an-tab="month"]');
    await page.waitForSelector('#blockReviewContainer .pg-block', { timeout: 4000 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.locator('#blockCompareDetails-0').evaluate((el) => { el.open = true; });
    await page.waitForTimeout(300);
    const fit = await page.evaluate(() => {
      const host = document.getElementById('blockReviewContainer');
      const summary = host?.querySelector('#blockScheduledDetails summary');
      const table = host?.querySelector('#blockCompareDetails-0 .pg-block__table');
      const link = host?.querySelector('#blockPlanLink');
      const count = host?.querySelector('.pg-block__count');
      // Scope the assertion to the Block Review, not unrelated page chrome:
      // at 200% another band can add a few pixels to the document without the
      // block itself overflowing. Name the offending block element if it does.
      const vw = document.documentElement.clientWidth;
      const hostRect = host?.getBoundingClientRect();
      const overflowers = [];
      for (const el of host?.querySelectorAll('*') || []) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        if (rect.right <= vw + 1 && rect.left >= -1) continue;
        overflowers.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(' ').join('.')}|${Math.round(rect.left)}→${Math.round(rect.right)}`);
        if (overflowers.length >= 5) break;
      }
      const blockOverflowBy = host
        ? Math.max(0, host.scrollWidth - host.clientWidth, Math.ceil((hostRect?.right || 0) - vw))
        : 0;
      const review = document.getElementById('analytics-weekly-review');
      const tableWrap = review?.querySelector('.table-wrapper');
      return {
        overflow: blockOverflowBy > 1,
        overflowBy: blockOverflowBy,
        overflowers,
        pageOverflowBy: document.documentElement.scrollWidth - vw,
        reviewOverflowBy: review ? review.scrollWidth - review.clientWidth : 0,
        summaryHeight: summary?.getBoundingClientRect().height || 0,
        linkHeight: link?.getBoundingClientRect().height || 0,
        tableOverflow: table ? table.scrollWidth > table.clientWidth + 1 : false,
        tableTabIndex: tableWrap ? tableWrap.tabIndex : null,
        tableOverflowX: tableWrap ? getComputedStyle(tableWrap).overflowX : '',
        countOverflow: count ? count.scrollWidth > count.clientWidth + 1 : false,
        lbs: /lbs estimated 1RM/.test(host?.textContent || ''),
      };
    });
    console.log('TI3 320/200 geometry', JSON.stringify({ pageOverflowBy: fit.pageOverflowBy, reviewOverflowBy: fit.reviewOverflowBy, blockOverflowBy: fit.overflowBy, overflowers: fit.overflowers }));
    if (fit.pageOverflowBy > 0) failures.push(`TI3 block 320/200%: whole-document overflow by ${fit.pageOverflowBy}px`);
    if (fit.reviewOverflowBy > 1) failures.push(`TI3 block 320/200%: the review overflows by ${fit.reviewOverflowBy}px`);
    if (fit.tableTabIndex !== 0 || fit.tableOverflowX !== 'auto') failures.push(`TI3 block 320/200%: the exact table is not keyboard-scrollable (${fit.tableTabIndex}/${fit.tableOverflowX})`);
    if (fit.overflow) failures.push(`TI3 block 320/200%: horizontal overflow by ${fit.overflowBy}px — ${fit.overflowers.join(' ; ')}`);
    if (fit.summaryHeight < 44 || fit.linkHeight < 44) failures.push(`TI3 block 320/200%: action targets are ${fit.summaryHeight}/${fit.linkHeight}`);
    if (fit.tableOverflow) failures.push('TI3 block 320/200%: evidence table overflows');
    if (fit.countOverflow) failures.push('TI3 block 320/200%: attendance count is clipped');
    if (!fit.lbs) failures.push('TI3 block 320/200%: imperial comparison copy missing');
    await context.close();
  }

  // The error path keeps the Monthly Report available and offers a local retry.
  {
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 900 }, timezoneId: TZ, colorScheme: 'light',
    });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value),
      [STORAGE_KEY, JSON.stringify(blockReviewFixture('light'))]);
    await context.addInitScript(pinClock, Date.parse('2026-11-25T09:00:00+11:00'));
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await openHub(page);
    await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 4000 });
    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page.click('#analytics-weekly-review [data-an-tab="month"]');
    await page.waitForSelector('#blockReviewContainer .pg-block', { timeout: 4000 });
    await page.evaluate(async () => {
      const mod = await import('/js/analytics/views/view-block-review.js');
      const bad = new Proxy({}, { get() { throw new Error('TI3 forced failure'); } });
      mod.renderBlockReview(bad);
    });
    await page.waitForTimeout(200);
    const errorState = await page.evaluate(() => ({
      text: document.getElementById('blockReviewContainer')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      retry: !!document.querySelector('#blockReviewContainer [data-block-retry]'),
      retryHeight: document.querySelector('#blockReviewContainer [data-block-retry]')?.getBoundingClientRect().height || 0,
      report: !!document.querySelector('#monthlyReportContainer .wrev-stats, #monthlyReportContainer article'),
    }));
    if (!/Couldn’t calculate Block Review/.test(errorState.text) || !errorState.retry || errorState.retryHeight < 44) {
      failures.push(`TI3 error: the failure state/retry is wrong (${JSON.stringify(errorState)})`);
    }
    if (!errorState.report) failures.push('TI3 error: the calendar report was blanked');
    await page.click('#blockReviewContainer [data-block-retry]');
    await page.waitForTimeout(200);
    const retryState = await page.evaluate(() => ({
      text: document.getElementById('blockReviewContainer')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      report: !!document.querySelector('#monthlyReportContainer .wrev-stats, #monthlyReportContainer article'),
    }));
    if (!/Couldn’t calculate Block Review/.test(retryState.text) || !retryState.report) {
      failures.push(`TI3 error: retry did not preserve the honest failure/report (${JSON.stringify(retryState)})`);
    }
    await context.close();
  }

} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  failures.forEach((failure) => console.error(`FAIL: ${failure}`)); process.exit(1);
}
console.log('Progress hub browser contract passed.');
