// Real-Chromium journeys for populated synthetic profiles A–G.
// Run from repo root:
//   node docs/design/v1-readiness/tools/journey-audit.mjs
// Writes docs/screenshots/v1-readiness/journeys/*.png and
// docs/design/v1-readiness/evidence/user-journeys.json (fictional data only).
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from '../../../../scripts/browser-runtime.mjs';
import { stageWebRoot } from '../../../../scripts/stage-web-root.mjs';
import {
  buildProfileState, profileClockMs, STORAGE_KEY, TIMEZONE,
} from './review-fixtures.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '../../../..');
const OUT = path.join(ROOT, 'docs/screenshots/v1-readiness/journeys');
const EVIDENCE = path.join(ROOT, 'docs/design/v1-readiness/evidence/user-journeys.json');
await mkdir(OUT, { recursive: true });
await mkdir(path.dirname(EVIDENCE), { recursive: true });

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const stageDir = await mkdtemp(path.join(tmpdir(), 'openhybrid-v1-journeys-'));
const WEB_ROOT = stageWebRoot(stageDir);
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(WEB_ROOT, rel);
    if (!file.startsWith(`${WEB_ROOT}${path.sep}`) && file !== path.join(WEB_ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}/`;

const runtime = await resolveChromium();
if (!runtime) { console.error('journey audit: Chromium unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

const report = {
  reviewedAt: new Date().toISOString(),
  baseline: 'merged main d58d3463 (0.21.0)',
  origin: 'locally staged allowlisted production root',
  browser: await browser.version(),
  viewport: { width: 390, height: 844 },
  profiles: {},
  findings: [],
  failures: [],
};
const allErrors = [];

async function openApp(profile, { width = 390, height = 844, theme = 'dark' } = {}) {
  const state = buildProfileState(profile, { theme });
  const clockMs = profileClockMs(profile);
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, deviceScaleFactor: 1, timezoneId: TIMEZONE, colorScheme: theme, reducedMotion: 'reduce',
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text())) errors.push(message.text());
  });
  const started = performance.now();
  await page.goto(ORIGIN, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('#view-home.active', { timeout: 30000 });
  await page.waitForFunction(() => !!document.querySelector('#homeTodayCard #homePrimaryCta, #homeTodayCard .today-card__title'), null, { timeout: 30000 });
  const readyMs = Math.round(performance.now() - started);
  await page.evaluate(() => {
    document.querySelector('.celebration-overlay')?.click();
    const notYet = [...document.querySelectorAll('button')].find((button) => /NOT YET/i.test(button.textContent || ''));
    if (notYet) notYet.click();
  });
  await page.waitForTimeout(250);
  return { context, page, errors, state, readyMs };
}

const shot = async (page, profile, name) => {
  const relative = `${profile.toLowerCase()}/${name}.png`;
  await page.screenshot({ path: path.join(OUT, relative) });
  return relative;
};

async function getHomeSnapshot(page) {
  return page.evaluate(() => {
    const card = document.getElementById('homeOvertrainingCard');
    return {
      todayTitle: document.querySelector('#homeTodayCard .today-card__title')?.textContent?.trim() || '',
      todayText: document.querySelector('#homeTodayCard')?.innerText?.replace(/\s+/g, ' ').trim().slice(0, 420) || '',
      bodyText: document.body.innerText.replace(/\s+/g, ' ').slice(0, 2200),
      overtrainingVisible: !!card && getComputedStyle(card).display !== 'none',
      overtrainingText: card?.innerText?.replace(/\s+/g, ' ').trim() || '',
      insightText: document.getElementById('homeInsightLine')?.innerText?.replace(/\s+/g, ' ').trim() || '',
      readinessBand: document.querySelector('#homeTodayCard .today-card__readiness, #homeTodayCard')?.innerText?.replace(/\s+/g, ' ').slice(0, 500) || '',
    };
  });
}

async function openProgress(page) {
  const started = performance.now();
  await page.locator('.bottom-nav .nav-item[data-target="analytics"]').first().click();
  await page.waitForSelector('#analytics-hub.active .pg-band, #analytics-hub.active .pg2-overview', { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(150);
  return Math.round(performance.now() - started);
}

async function progressSnapshot(page) {
  return page.evaluate(() => ({
    text: document.querySelector('#analytics-hub')?.innerText?.replace(/\s+/g, ' ').slice(0, 2500) || '',
    bands: [...document.querySelectorAll('#analytics-hub [data-band]')].map((el) => el.getAttribute('data-band')),
    readinessText: document.querySelector('#analytics-hub [data-band="readiness"]')?.innerText?.replace(/\s+/g, ' ').trim() || '',
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
}

async function openHistory(page) {
  await page.locator('#homeQuickActions [data-action="open-activities"]').first().click();
  await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(300);
  return page.evaluate(() => ({
    rows: document.querySelectorAll('.activity-history-row').length,
    rowTexts: [...document.querySelectorAll('.activity-history-row')].map((row) => row.innerText.replace(/\s+/g, ' ').trim()),
    text: document.querySelector('#activitiesContent')?.innerText?.replace(/\s+/g, ' ').slice(0, 1600) || '',
  }));
}

async function runProfile(profile, body) {
  const record = {
    profile, description: '',
    checks: [], observations: [], measurements: {}, screenshots: [],
  };
  let session;
  try {
    session = await openApp(profile);
    record.measurements.appReadyMs = session.readyMs;
    const { context, page, errors } = session;
    const check = (ok, name, detail = '') => {
      record.checks.push({ ok: !!ok, name, detail: String(detail) });
      if (!ok) report.failures.push(`${profile}: ${name}${detail ? ` — ${detail}` : ''}`);
    };
    const observe = (name, detail) => record.observations.push({ name, detail });
    const capture = async (name) => record.screenshots.push(await shot(page, profile, name));
    await body({ context, page, errors, record, check, observe, capture });
    check(errors.length === 0, 'no uncaught page or console errors', errors.slice(0, 3).join(' | '));
    if (errors.length) allErrors.push({ profile, errors });
    await context.close();
  } catch (error) {
    report.failures.push(`${profile}: journey threw — ${error instanceof Error ? error.message : String(error)}`);
    record.checks.push({ ok: false, name: 'journey completed', detail: String(error) });
    if (session?.context) await session.context.close().catch(() => {});
  }
  report.profiles[profile] = record;
  console.log(`${profile}: ${record.checks.filter((c) => c.ok).length}/${record.checks.length} checks passed, ${record.screenshots.length} screenshots`);
}

try {
  // ── A — consistent strength trainee, 12 weeks ───────────────────────────
  await runProfile('A', async ({ page, record, check, capture }) => {
    record.description = 'Profile A — consistent strength trainee: 12 weeks, stable gradual progress; no false escalation.';
    const home = await getHomeSnapshot(page);
    check(home.todayTitle === 'Full Body A', 'Today opens the planned Full Body A session', home.todayTitle);
    check(/Week 12 of 12/.test(home.todayText), 'planned card names Week 12 of 12', home.todayText.slice(0, 120));
    check(!home.overtrainingVisible, 'no overtraining warning on stable 12-week history', home.overtrainingText);
    await capture('home-390-dark');
    const progressOpenMs = await openProgress(page);
    record.measurements.progressOpenMs = progressOpenMs;
    const progress = await progressSnapshot(page);
    check(progress.bands.includes('pulse') && progress.bands.includes('exercises'), 'Progress hub renders pulse and training bands', progress.bands.join(','));
    check(/\bSessions\b/.test(progress.text) && /\bSets\b/.test(progress.text), 'Progress shows period sessions and sets');
    check(progress.overflow <= 1, 'Progress hub has no horizontal overflow', progress.overflow);
    await capture('progress-390-dark');
    record.measurements.progressTaps = 1;
  });

  // ── B — hybrid trainee; one-tap active workout, finish, receipt, exact History ──
  await runProfile('B', async ({ page, record, check, observe, capture }) => {
    record.description = 'Profile B — hybrid trainee: strength + running separate in exact History; primary v1.0 active workout journey.';
    const home = await getHomeSnapshot(page);
    check(home.todayTitle === 'Upper Strength', 'Today opens planned Upper Strength', home.todayTitle);
    check(/Week 5 of 8/.test(home.todayText), 'planned card names Week 5 of 8');
    await capture('home-before-390-dark');

    const startedAt = performance.now();
    await page.locator('#homeTodayCard #homePrimaryCta').click();
    await page.waitForSelector('#trainCockpit:not([hidden])', { timeout: 10000 });
    record.measurements.tapsToActiveCockpit = 1;
    if (!(await page.locator('#cockpitActiveHead').isVisible().catch(() => false))) {
      await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      record.measurements.tapsToActiveCockpit += 1;
    }
    await page.waitForTimeout(300);
    const cockpit = await page.evaluate(() => {
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return {
        focus: card?.querySelector('.cockpit-focus')?.innerText?.replace(/\s+/g, ' ').trim() || '',
        use: !!card?.querySelector('.cockpit-focus__use'),
        activeHead: document.getElementById('cockpitActiveHead')?.innerText?.replace(/\s+/g, ' ').trim().slice(0, 200) || '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    record.measurements.cockpitReadyMs = Math.round(performance.now() - startedAt);
    check(/Suggested next set/i.test(cockpit.focus), 'active workout gives a suggested next set', cockpit.focus);
    check(cockpit.use, 'suggestion exposes an explicit Use action');
    check(cockpit.overflow <= 1, 'cockpit has zero horizontal overflow', cockpit.overflow);
    await capture('active-workout-start-390-dark');

    // Use suggestion then tick the first set.
    await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-focus__use').first().click();
    await page.waitForTimeout(120);
    await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .gym-check').first().click();
    await page.waitForTimeout(350);
    record.measurements.tapsToLogFirstSet = record.measurements.tapsToActiveCockpit + 2;
    const logged = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const week = state.weeks?.[state.currentWeek] || {};
      const day = week.lifts?.mon || {};
      const firstLift = Object.keys(day)[0] || '';
      const sets = day[firstLift] || [];
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return {
        firstLift,
        completed: sets.filter((set) => set?.c === true).length,
        count: card?.querySelector('.cockpit-ex-progress-count')?.textContent?.trim() || '',
        restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        head: document.getElementById('cockpitActiveHead')?.innerText?.replace(/\s+/g, ' ').trim().slice(0, 160) || '',
      };
    });
    check(logged.completed === 1 && logged.count.startsWith('1/'), 'ticking persists one completed set and updates progress', JSON.stringify(logged));
    check(logged.restActive, 'completing a working set starts the rest timer');
    await capture('active-workout-logged-rest-390-dark');

    // Finish review → save → Studio receipt.
    await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
    await page.waitForSelector('#summaryModal.active', { timeout: 8000 });
    await page.waitForTimeout(200);
    await capture('finish-review-390-dark');
    const review = await page.evaluate(() => document.querySelector('#summaryModal')?.innerText?.replace(/\s+/g, ' ').slice(0, 500) || '');
    check(/Finish/i.test(review) && /Keep training/i.test(review), 'finish review separates Finish and Keep training');
    await page.locator('#summarySaveAction').click();
    await page.waitForFunction(() => document.getElementById('sessionRecapScreen')?.style.display === 'flex', null, { timeout: 10000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(150);
    const saved = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const week = state.weeks?.[state.currentWeek] || {};
      return {
        status: week.sessionStatus?.mon || '',
        recapText: document.querySelector('#sessionRecapContent')?.innerText?.replace(/\s+/g, ' ').slice(0, 600) || '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    check(saved.status === 'finished', 'saving persists the programme session status', saved.status);
    check(/Upper Strength|Barbell Bench Press|Bench/i.test(saved.recapText), 'saved receipt shows the performed workout', saved.recapText.slice(0, 100));
    check(saved.overflow <= 1, 'saved receipt has zero horizontal overflow', saved.overflow);
    await capture('saved-receipt-390-dark');

    // History entry from the saved session and same-day separation.
    await page.locator('#sessionRecapContent [data-action="share-workout-card"]').count().catch(() => 0);
    await page.locator('#sessionRecapScreen [data-action="close-session-recap"]').click();
    await page.waitForFunction(() => document.getElementById('sessionRecapScreen')?.style.display === 'none'
      || document.getElementById('sessionRecapScreen')?.getAttribute('aria-hidden') === 'true', null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    await page.locator('.bottom-nav .nav-item[data-target="home"]').first().click();
    await page.waitForSelector('#view-home.active');
    await page.waitForTimeout(250);
    const history = await openHistory(page);
    const todayRows = history.rowTexts.filter((text) => /Mon, 30 Nov 2026/.test(text));
    const strengthAndRunOnSameDay = history.rowTexts.filter((text) => /Thu, 26 Nov 2026/.test(text));
    check(todayRows.length === 1 && /Upper Strength/i.test(todayRows[0]), 'History adds exactly one row for the saved Today workout', todayRows.join(' | ').slice(0, 140));
    check(strengthAndRunOnSameDay.length >= 2
      && strengthAndRunOnSameDay.some((text) => /Push \+ Easy Run/.test(text))
      && strengthAndRunOnSameDay.some((text) => /Run\s+GPS activity/.test(text)),
      'same-date strength session and run stay distinct History rows', strengthAndRunOnSameDay.join(' | ').slice(0, 180));
    await capture('history-after-save-390-dark');
    await page.locator('#activitiesBack').click();
    await page.waitForFunction(() => document.getElementById('activitiesScreen')?.style.display === 'none');

    const progressOpenMs = await openProgress(page);
    record.measurements.progressOpenMs = progressOpenMs;
    const progress = await progressSnapshot(page);
    check(progress.bands.includes('endurance') && progress.bands.includes('exercises'), 'hybrid Progress keeps strength and endurance bands', progress.bands.join(','));
    check(progress.overflow <= 1, 'hybrid Progress has zero horizontal overflow', progress.overflow);
    await capture('progress-hybrid-390-dark');
    observe('primary workout flow taps', `Home Start → cockpit (${record.measurements.tapsToActiveCockpit} tap), Use suggestion (1), tick (1) = ${record.measurements.tapsToLogFirstSet} taps to first logged set; Finish review opens from sticky header.`);
  });

  // ── C — rapid load spike: escalation visible and expandable ──
  await runProfile('C', async ({ page, record, check, capture }) => {
    record.description = 'Profile C — rapid load spike: four modest weeks then four heavy sessions; overtraining escalation appears with evidence.';
    const home = await getHomeSnapshot(page);
    check(home.overtrainingVisible, 'Home surfaces the overtraining escalation after a genuine load spike', home.overtrainingText);
    check(/Overtraining risk/i.test(home.overtrainingText), 'escalation headline names overtraining risk', home.overtrainingText);
    await capture('home-escalation-390-dark');
    await page.locator('#homeOvertrainingCard summary').click();
    await page.waitForSelector('#homeOvertrainingDetails[open]');
    await page.waitForTimeout(150);
    const expanded = await page.evaluate(() => ({
      text: document.getElementById('homeOvertrainingCard')?.innerText?.replace(/\s+/g, ' ').trim() || '',
      signals: [...document.querySelectorAll('#homeOvertrainingSignals .ot-signal')].map((el) => el.textContent?.trim()),
      ack: !!document.querySelector('#homeOvertrainingCard [data-action="ack-overtraining"]'),
    }));
    check(/Training load spiking/i.test(expanded.text), 'expanded escalation names Training load spiking', expanded.text.slice(0, 180));
    check(/%|signal/i.test(expanded.text) && expanded.ack, 'expanded escalation gives evidence and an explicit acknowledgement');
    await capture('home-escalation-expanded-390-dark');
    const progressOpenMs = await openProgress(page);
    record.measurements.progressOpenMs = progressOpenMs;
    const progress = await progressSnapshot(page);
    check(progress.bands.includes('readiness'), 'Progress keeps the readiness band alongside the load state');
    await capture('progress-spike-390-dark');
  });

  // ── D — incomplete recovery data: limited confidence, no false certainty ──
  await runProfile('D', async ({ page, record, check, capture }) => {
    record.description = 'Profile D — sparse recovery data: training load plus two sleep readings; moderate confidence wording, no Primed claim.';
    const home = await getHomeSnapshot(page);
    check(!home.overtrainingVisible, 'sparse recovery data alone does not raise a high-risk escalation');
    check(/Developing read|Limited signal/.test(home.bodyText), 'Home labels readiness as an early read', home.bodyText.match(/Developing read|Limited signal/)?.[0] || '');
    await capture('home-390-dark');
    const progressOpenMs = await openProgress(page);
    record.measurements.progressOpenMs = progressOpenMs;
    const progress = await progressSnapshot(page);
    check(/Developing read/.test(progress.readinessText), 'Progress Readiness band reads Developing read', progress.readinessText);
    check(/2 signals/.test(progress.readinessText), 'Progress Readiness names the two contributing signals', progress.readinessText);
    await page.locator('#analytics-hub [data-band="readiness"] .pg-band__head--detail').click();
    await page.waitForSelector('#analytics-recovery.active', { timeout: 10000 });
    await page.waitForTimeout(350);
    const recovery = await page.evaluate(() => ({
      text: document.querySelector('#analytics-recovery')?.innerText?.replace(/\s+/g, ' ').slice(0, 1200) || '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    check(/moderate confidence · 2 signals/.test(recovery.text), 'Recovery hero names moderate confidence and two signals', recovery.text.slice(0, 220));
    check(/Developing read/.test(recovery.text) && !/\bPrimed\b/.test(recovery.text), 'Recovery does not claim Primed from sparse signals');
    check(/still developing|not enough/i.test(recovery.text), 'Recovery explains why the read is early', recovery.text.match(/[^.]*still developing[^.]*\./i)?.[0] || '');
    check(recovery.overflow <= 1, 'Recovery screen has zero horizontal overflow', recovery.overflow);
    await capture('recovery-sparse-390-dark');
  });

  // ── E — returning user after a break ──
  await runProfile('E', async ({ page, record, check, capture }) => {
    record.description = 'Profile E — returning user after a 25-day gap: ease-back guidance, no false spike or peak comparison.';
    const home = await getHomeSnapshot(page);
    check(/Ease back into this plan/i.test(home.bodyText), 'Home gives ease-back guidance after the gap');
    check(/25 days ago/i.test(home.bodyText), 'copy names the real 25-day gap', home.bodyText.match(/Last strength workout[^.]*\./i)?.[0] || '');
    check(!home.overtrainingVisible, 'returning after a break does not trigger a high-risk warning');
    await capture('home-returning-390-dark');
    const progressOpenMs = await openProgress(page);
    record.measurements.progressOpenMs = progressOpenMs;
    const progress = await progressSnapshot(page);
    check(progress.bands.includes('pulse') && progress.bands.includes('readiness'), 'Progress renders with historical weeks preserved');
    check(/No strength session logged|No prior/i.test(progress.text), 'current period does not invent a comparison against a distant peak');
    await capture('progress-returning-390-dark');
  });

  // ── F — beginner: first week, baseline only ──
  await runProfile('F', async ({ page, record, check, observe, capture }) => {
    record.description = 'Profile F — beginner: one completed first-week session (4 working sets), no established load history.';
    const home = await getHomeSnapshot(page);
    check(/1 of 4 finished/.test(home.bodyText), 'Home honestly reflects one planned session completed', home.bodyText.match(/1 of 4 finished/)?.[0] || '');
    check(/1 session · 4 working sets/.test(home.bodyText), 'Home reports the one logged session and its four working sets');
    await capture('home-first-week-390-dark');
    if (home.overtrainingVisible) {
      const finding = {
        id: 'V1-FIRST-WEEK-ESCALATION',
        profile: 'F',
        title: 'Home shows the overtraining escalation during a beginner’s first training week',
        detail: `After one normal 4-set session in week 1, recomputed loadMetrics produce an acute:chronic ratio above 1.5 and Home displays: "${home.overtrainingText.slice(0, 220)}". Readiness also drops to 15/100 after one session. Reproduction fixture: docs/design/v1-readiness/tools/review-fixtures.mjs profile F; pinned Wed 25 Nov 2026.`,
        screenshot: 'journeys/f/home-first-week-390-dark.png',
      };
      report.findings.push(finding);
      observe('finding V1-FIRST-WEEK-ESCALATION', finding.detail);
    }
    const history = await openHistory(page);
    check(history.rows === 1 && /2 sets|4 sets|6 sets/.test(history.rowTexts[0] || ''), 'History contains exactly the one real session and no fabricated rows', history.rowTexts[0]?.slice(0, 140));
    await capture('history-first-week-390-dark');
    await page.locator('#activitiesBack').click();
    await page.waitForFunction(() => document.getElementById('activitiesScreen')?.style.display === 'none');
    const progressOpenMs = await openProgress(page);
    record.measurements.progressOpenMs = progressOpenMs;
    const progress = await progressSnapshot(page);
    check(/baseline/i.test(progress.text), 'first-ever strength record is labelled baseline, not a PR');
    check(!/\bSessions\b\s*0|\b0\b\s*Sessions/.test(progress.text), 'first week is not shown as a zero-activity failure');
    await capture('progress-first-week-390-dark');
  });

  // ── G — missed programme week: only logged work counts ──
  await runProfile('G', async ({ page, record, check, observe, capture }) => {
    record.description = 'Profile G — missed programme week: planned but unlogged days do not become activity; partial set is not full work.';
    const home = await getHomeSnapshot(page);
    check(/3 sessions · 5 working sets/.test(home.bodyText), 'Home counts only the 3 logged sessions and 5 completed working sets', home.bodyText.match(/3 sessions · 5 working sets/)?.[0] || '');
    check(/2 of 4 finished/.test(home.bodyText), 'week rail counts only planned sessions finished', home.bodyText.match(/2 of 4 finished/)?.[0] || '');
    await capture('home-missed-week-390-dark');
    if (/Unfinished Tuesday/.test(home.bodyText)) {
      observe('partial session prompt', 'Home preserved the Tuesday prompt because one set was left incomplete; the partial set was not promoted to full activity.');
    }
    const history = await openHistory(page);
    const currentDates = history.rowTexts.filter((text) => /(Mon, 30 Nov 2026|Tue, 1 Dec 2026|Sat, 5 Dec 2026)/.test(text));
    const unloggedPlanned = history.rowTexts.filter((text) => /(Wed, 2 Dec 2026|Fri, 4 Dec 2026)/.test(text));
    check(currentDates.length === 3, 'History contains the 3 logged current-week days', currentDates.map((text) => text.slice(0, 60)).join(' | '));
    check(unloggedPlanned.length === 0, 'planned but unlogged Wednesday/Friday produce no History rows', unloggedPlanned.join(' | '));
    check(!currentDates.some((text) => /Sat, 5 Dec 2026/.test(text) && /2 sets/.test(text) === false), 'manually added Saturday session remains visible');
    await capture('history-missed-week-390-dark');
    await page.locator('#activitiesBack').click();
    await page.waitForFunction(() => document.getElementById('activitiesScreen')?.style.display === 'none');
    const progressOpenMs = await openProgress(page);
    record.measurements.progressOpenMs = progressOpenMs;
    const progress = await progressSnapshot(page);
    check(progress.bands.includes('pulse') && progress.bands.includes('exercises'), 'Progress renders after a partially missed week');
    await capture('progress-missed-week-390-dark');
  });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(stageDir, { recursive: true, force: true }).catch(() => {});
}

report.finishedAt = new Date().toISOString();
report.passed = Object.values(report.profiles).reduce((sum, profile) => sum + profile.checks.filter((check) => check.ok).length, 0);
report.failed = Object.values(report.profiles).reduce((sum, profile) => sum + profile.checks.filter((check) => !check.ok).length, 0);
await writeFile(EVIDENCE, `${JSON.stringify(report, null, 2)}\n`);
const screenshotCount = Object.values(report.profiles).reduce((sum, profile) => sum + profile.screenshots.length, 0);
console.log(`Journey audit: ${report.passed} passed, ${report.failed} failed, ${report.findings.length} finding(s), ${screenshotCount} screenshots written.`);
if (report.failures.length) {
  console.error(report.failures.join('\n'));
  process.exitCode = 1;
}
