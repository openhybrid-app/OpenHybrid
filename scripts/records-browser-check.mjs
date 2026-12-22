// =============================================================================
// PG6 — Records: all-time table + dated PR feed (real browser)
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const body = await readFile(path.resolve(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const rows = [
  ['2026-11-04', 'Back Squat', 100, 5], ['2026-11-11', 'Back Squat', 105, 5],
  ['2026-11-06', 'Bench Press', 80, 5], ['2026-11-13', 'Bench Press', 85, 5],
  ['2026-11-07', 'Barbell Row', 60, 8], ['2026-11-14', 'Barbell Row', 65, 8],
];
const weeks = {};
rows.forEach(([date, lift, w, r], i) => {
  weeks[String(i + 1)] = {
    activationId: 'act', programId: 'hybrid_engine', dates: { wed: date },
    lifts: { wed: { [lift]: [{ w: String(w), r: String(r), c: true }] } }, gymStats: {}, runSessions: {},
  };
});
const state = {
  schemaVersion: 17, currentWeek: '7', activeProgramId: 'hybrid_engine', activeActivationId: 'act', weekStartedAt: '2026-11-23',
  settings: { sex: 'male', name: 'Alex', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentProfiles: [], restPeriods: {} },
  weeks: { ...weeks, '7': { activationId: 'act', programId: 'hybrid_engine', dates: {}, lifts: {}, gymStats: {}, runSessions: {} } },
  bodyWeightLog: [], bodyMeasurements: [],
  programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  hybridScore: { history: [], xp: 0 }, loadMetrics: { atl: 0, ctl: 0 },
};
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const runtime = await resolveChromium();
if (!runtime) process.exit(0);
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, colorScheme: 'dark' });
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), ['hybrid_engine_v2_state', JSON.stringify(state)]);
  await context.addInitScript(pinClock, Date.parse('2026-11-25T09:00:00+11:00'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.locator('button', { hasText: 'NOT YET' }).click({ timeout: 500 }).catch(() => {});
  await page.evaluate(() => document.querySelector('.bottom-nav [data-target="analytics"]')?.click());
  await page.waitForTimeout(700);
  await page.evaluate(() => document.querySelector('[data-action="open-records"]')?.click());
  await page.waitForTimeout(400);
  const opened = await page.evaluate(() => ({
    open: !!document.querySelector('.records-sheet.active'),
    rows: document.querySelectorAll('.records-table__row').length,
    feed: document.querySelectorAll('.records-feed__row').length,
    hero: document.querySelectorAll('.records-hero__stat').length,
    estimated: [...document.querySelectorAll('.records__section-label')].every((node) => /estimated/i.test(node.textContent || '')),
    directCopy: /Direct achievement records/.test(document.querySelector('.records-method')?.textContent || ''),
    featured: document.querySelectorAll('.records-featured').length,
    featuredGain: document.querySelector('.records-featured__meta')?.textContent?.trim() || '',
    methodOpen: document.querySelector('.records-method')?.open ?? null,
    focus: document.activeElement?.id,
  }));
  check(opened.open, 'the records sheet opens');
  check(opened.rows === 3, `one all-time row per lift (${opened.rows})`);
  check(opened.feed === 3, `the PR feed has one event per record date (${opened.feed})`);
  check(opened.hero === 3, `record book hero metrics are missing (${opened.hero})`);
  check(opened.estimated, 'record sections do not label estimated 1RM');
  check(opened.directCopy, 'record book does not distinguish direct achievement records');
  check(opened.featured === 1, 'the latest achievement is not featured');
  check(/\+.*kg/.test(opened.featuredGain), `the featured record lacks an improvement indicator (${opened.featuredGain})`);
  check(opened.methodOpen === false, 'the estimation method should start collapsed below the data');
  check(opened.focus === 'recordsSearch', 'search is focused on open');
  await page.click('.records-method > summary');
  check(await page.$eval('.records-method', (el) => el.open), 'the estimation method disclosure did not open');

  await page.fill('#recordsSearch', 'bench');
  await page.waitForTimeout(250);
  const filtered = await page.evaluate(() => ({
    table: [...document.querySelectorAll('.records-table__name')].map((el) => el.textContent),
    feed: [...document.querySelectorAll('.records-feed__lift')].map((el) => el.textContent),
  }));
  check(filtered.table.length === 1 && /Bench Press/.test(filtered.table[0]), 'search narrows the table');
  check(filtered.feed.length === 1 && /Bench Press/.test(filtered.feed[0]), 'search narrows the feed');

  await page.evaluate(() => document.querySelector('.records-table__row')?.click());
  await page.waitForTimeout(600);
  const detail = await page.evaluate(() => ({
    sheet: !!document.querySelector('.records-sheet'),
    active: document.querySelector('.analytics-section.active')?.id || '',
  }));
  check(!detail.sheet, 'the sheet closes when a lift opens');
  check(detail.active === 'analytics-strength-entity', `the drilldown opens (${detail.active})`);
  check(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  await context.close();

  // Historical setup navigation: an archived Commercial gym record and the
  // active Home dumbbells record must open their own evidence without changing
  // the athlete's active equipment preference.
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, colorScheme: 'dark' });
    const prefsKey = 'id:dumbbell_bench_press';
    const gymState = {
      schemaVersion: 17, currentWeek: '7', activeProgramId: 'hybrid_engine', activeActivationId: 'act', weekStartedAt: '2026-11-23',
      settings: {
        sex: 'male', name: 'Alex', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
        weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate',
        equipmentProfiles: [], restPeriods: {},
        exercisePrefs: {
          [prefsKey]: {
            setups: [
              { id: 'exs_home', name: 'Home dumbbells' },
              { id: 'exs_gym', name: 'Commercial gym', archived: true },
            ],
            activeSetupId: 'exs_home',
          },
        },
      },
      weeks: {
        '1': { activationId: 'act', programId: 'hybrid_engine', dates: { wed: '2026-11-04' }, lifts: { wed: { 'Dumbbell Bench Press': [{ c: true, w: '20', r: '8', setupId: 'exs_home' }] } }, gymStats: {}, runSessions: {} },
        '2': { activationId: 'act', programId: 'hybrid_engine', dates: { wed: '2025-11-06' }, lifts: { wed: { 'Dumbbell Bench Press': [{ c: true, w: '30', r: '8', setupId: 'exs_gym' }] } }, gymStats: {}, runSessions: {} },
        '3': { activationId: 'act', programId: 'hybrid_engine', dates: { wed: '2026-11-11' }, lifts: { wed: { 'Dumbbell Bench Press': [{ c: true, w: '22.5', r: '8', setupId: 'exs_home' }] } }, gymStats: {}, runSessions: {} },
        '4': { activationId: 'act', programId: 'hybrid_engine', dates: { wed: '2025-11-13' }, lifts: { wed: { 'Dumbbell Bench Press': [{ c: true, w: '35', r: '8', setupId: 'exs_gym' }] } }, gymStats: {}, runSessions: {} },
        '7': { activationId: 'act', programId: 'hybrid_engine', dates: {}, lifts: {}, gymStats: {}, runSessions: {} },
      },
      bodyWeightLog: [], bodyMeasurements: [],
      programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
      healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
      hybridScore: { history: [], xp: 0 }, loadMetrics: { atl: 0, ctl: 0 },
    };
    await context.addInitScript(([k, v]) => localStorage.setItem(k, v), ['hybrid_engine_v2_state', JSON.stringify(gymState)]);
    await context.addInitScript(pinClock, Date.parse('2026-11-25T09:00:00+11:00'));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await page.locator('button', { hasText: 'NOT YET' }).click({ timeout: 500 }).catch(() => {});
    await page.evaluate(() => document.querySelector('.bottom-nav [data-target="analytics"]')?.click());
    await page.waitForSelector('#analytics-hub.active', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);

    // Record book table + PR feed carry exact setup/cohort navigation payloads.
    await page.evaluate(() => document.querySelector('#analytics-hub [data-action="open-records"]')?.click());
    await page.waitForSelector('.records-sheet.active', { timeout: 5000 });
    await page.waitForTimeout(250);
    const sheet = await page.evaluate((key) => {
      const rows = [...document.querySelectorAll('.records-table__row')].map((node) => ({
        name: node.querySelector('.records-table__name')?.textContent?.trim() || '',
        setupKey: node.getAttribute('data-record-setup-key') || '',
        cohort: node.getAttribute('data-record-cohort') || '',
      }));
      const feed = [...document.querySelectorAll('.records-feed__hit')].map((node) => ({
        lift: node.querySelector('.records-feed__lift')?.textContent?.trim() || '',
        setupKey: node.getAttribute('data-record-setup-key') || '',
        cohort: node.getAttribute('data-record-cohort') || '',
      }));
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return {
        rows,
        feed,
        featuredSetup: document.querySelector('.records-featured')?.getAttribute('data-record-setup-key') || '',
        featuredCohort: document.querySelector('.records-featured')?.getAttribute('data-record-cohort') || '',
        activeSetupId: stored?.settings?.exercisePrefs?.[key]?.activeSetupId || '',
        archived: stored?.settings?.exercisePrefs?.[key]?.setups?.find((setup) => setup.id === 'exs_gym')?.archived === true,
      };
    }, prefsKey);
    check(sheet.rows.length === 2, `record book should split Home and Commercial gym rows (${JSON.stringify(sheet.rows)})`);
    check(sheet.rows.some((row) => row.setupKey === 'setup:exs_home' && /Home dumbbells/.test(row.name) && row.cohort === 'legacy'),
      `Home row lost its setup context (${JSON.stringify(sheet.rows)})`);
    check(sheet.rows.some((row) => row.setupKey === 'setup:exs_gym' && /Commercial gym/.test(row.name) && row.cohort === 'legacy'),
      `Commercial gym row lost its setup context (${JSON.stringify(sheet.rows)})`);
    check(sheet.feed.length === 2 && sheet.feed.every((row) => row.cohort === 'legacy')
      && sheet.feed.some((row) => row.setupKey === 'setup:exs_home')
      && sheet.feed.some((row) => row.setupKey === 'setup:exs_gym'),
    `PR feed did not retain both setup buckets (${JSON.stringify(sheet.feed)})`);
    check(sheet.featuredSetup === 'setup:exs_home' && sheet.featuredCohort === 'legacy',
      `featured achievement lost its historical Home context (${sheet.featuredSetup}/${sheet.featuredCohort})`);

    // Open the active Home record from the table: shows Home evidence only.
    await page.click('.records-table__row[data-record-setup-key="setup:exs_home"]');
    await page.waitForSelector('#analytics-strength-entity.active', { timeout: 5000 });
    await page.waitForTimeout(350);
    const homeDetail = await page.evaluate((key) => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return {
        context: document.querySelector('#analytics-strength-entity .ex-setup-context')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        hero: document.querySelector('#analytics-strength-entity .an-ex-hero__v')?.textContent?.trim() || '',
        sessions: [...document.querySelectorAll('#analytics-strength-entity .ex-history .an-evidence-row__title')].map((node) => node.textContent?.replace(/\s+/g, ' ').trim() || ''),
        activeSetupId: stored?.settings?.exercisePrefs?.[key]?.activeSetupId || '',
        archived: stored?.settings?.exercisePrefs?.[key]?.setups?.find((setup) => setup.id === 'exs_gym')?.archived === true,
      };
    }, prefsKey);
    check(/Home dumbbells/.test(homeDetail.context) && !/Commercial gym/.test(homeDetail.context),
      `Home record context substituted another setup (${homeDetail.context})`);
    check(homeDetail.hero === '22.5kg × 8', `Home record hero shows wrong evidence (${homeDetail.hero})`);
    check(homeDetail.sessions.length === 2 && homeDetail.sessions.every((title) => /^(22\.5|20)kg × 8/.test(title)),
      `Home record evidence leaked gym sessions (${JSON.stringify(homeDetail.sessions)})`);
    check(homeDetail.activeSetupId === 'exs_home' && homeDetail.archived,
      `Opening Home record mutated equipment preferences (${homeDetail.activeSetupId}/${homeDetail.archived})`);

    // Back to Progress; the in-range featured card opens the Home record.
    await page.click('#view-analytics .subview-back-btn');
    await page.waitForSelector('#analytics-hub.active', { timeout: 5000 });
    await page.waitForTimeout(350);
    const hubCard = await page.evaluate(() => ({
      setupKey: document.querySelector('#analytics-hub .pg2-record--featured')?.getAttribute('data-record-setup-key') || '',
      cohort: document.querySelector('#analytics-hub .pg2-record--featured')?.getAttribute('data-record-cohort') || '',
      date: document.querySelector('#analytics-hub .pg2-record--featured')?.getAttribute('data-record-date') || '',
    }));
    check(hubCard.setupKey === 'setup:exs_home' && hubCard.cohort === 'legacy' && hubCard.date === '2026-11-11',
      `Progress record card lost historical context (${JSON.stringify(hubCard)})`);
    await page.click('#analytics-hub .pg2-record--featured');
    await page.waitForSelector('#analytics-strength-entity.active', { timeout: 5000 });
    await page.waitForTimeout(350);
    const cardHome = await page.evaluate(() => ({
      context: document.querySelector('#analytics-strength-entity .ex-setup-context')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      hero: document.querySelector('#analytics-strength-entity .an-ex-hero__v')?.textContent?.trim() || '',
    }));
    check(/Home dumbbells/.test(cardHome.context) && !/Commercial gym/.test(cardHome.context),
      `Progress record card substituted another setup (${cardHome.context})`);
    check(cardHome.hero === '22.5kg × 8', `Progress record card opened wrong Home evidence (${cardHome.hero})`);

    // Old archived Commercial gym record from the table: outside the 30D range,
    // so it opens the full bucket with its own historical context.
    await page.click('#view-analytics .subview-back-btn');
    await page.waitForSelector('#analytics-hub.active', { timeout: 5000 });
    await page.waitForTimeout(250);
    await page.evaluate(() => document.querySelector('#analytics-hub [data-action="open-records"]')?.click());
    await page.waitForSelector('.records-sheet.active', { timeout: 5000 });
    await page.click('.records-table__row[data-record-setup-key="setup:exs_gym"]');
    await page.waitForSelector('#analytics-strength-entity.active', { timeout: 5000 });
    await page.waitForTimeout(350);
    const gymDetail = await page.evaluate((key) => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return {
        context: document.querySelector('#analytics-strength-entity .ex-setup-context')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        hero: document.querySelector('#analytics-strength-entity .an-ex-hero__v')?.textContent?.trim() || '',
        sessions: [...document.querySelectorAll('#analytics-strength-entity .ex-history .an-evidence-row__title')].map((node) => node.textContent?.replace(/\s+/g, ' ').trim() || ''),
        range: document.querySelector('#analytics-strength-entity .ex-range [aria-pressed="true"]')?.textContent?.trim() || '',
        activeSetupId: stored?.settings?.exercisePrefs?.[key]?.activeSetupId || '',
        archived: stored?.settings?.exercisePrefs?.[key]?.setups?.find((setup) => setup.id === 'exs_gym')?.archived === true,
      };
    }, prefsKey);
    check(/Record context · Commercial gym \(archived\) · legacy convention/.test(gymDetail.context),
      `Archived Commercial gym record context was not shown (${gymDetail.context})`);
    check(/Your active setup was not changed/.test(gymDetail.context),
      'Historical record did not state that active setup is untouched');
    check(gymDetail.hero === '35kg × 8', `Commercial gym record hero shows wrong evidence (${gymDetail.hero})`);
    check(gymDetail.sessions.length === 2 && gymDetail.sessions.every((title) => /^(35|30)kg × 8/.test(title)),
      `Commercial gym record evidence leaked Home sessions (${JSON.stringify(gymDetail.sessions)})`);
    check(gymDetail.range === 'All', `Out-of-range archived record did not expose its full evidence (${gymDetail.range})`);
    check(gymDetail.activeSetupId === 'exs_home' && gymDetail.archived,
      `Opening archived Commercial gym record mutated active preferences (${gymDetail.activeSetupId}/${gymDetail.archived})`);

    // PR feed link for the archived gym record also keeps its context.
    await page.click('#view-analytics .subview-back-btn');
    await page.waitForSelector('#analytics-hub.active', { timeout: 5000 });
    await page.evaluate(() => document.querySelector('#analytics-hub [data-action="open-records"]')?.click());
    await page.waitForSelector('.records-sheet.active', { timeout: 5000 });
    await page.click('.records-feed__hit[data-record-setup-key="setup:exs_gym"]');
    await page.waitForSelector('#analytics-strength-entity.active', { timeout: 5000 });
    await page.waitForTimeout(300);
    const feedGym = await page.evaluate(() => ({
      context: document.querySelector('#analytics-strength-entity .ex-setup-context')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      hero: document.querySelector('#analytics-strength-entity .an-ex-hero__v')?.textContent?.trim() || '',
    }));
    check(/Record context · Commercial gym \(archived\)/.test(feedGym.context)
      && /Your active setup was not changed/.test(feedGym.context),
    `PR feed navigation lost archived gym context (${feedGym.context})`);
    check(feedGym.hero === '35kg × 8', `PR feed navigation opened wrong Commercial gym evidence (${feedGym.hero})`);
    await page.setViewportSize({ width: 320, height: 900 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; window.scrollTo(0, 0); });
    await page.waitForTimeout(300);
    const narrow = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      context: document.querySelector('#analytics-strength-entity .ex-setup-context')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      hero: document.querySelector('#analytics-strength-entity .an-ex-hero__v')?.textContent?.trim() || '',
    }));
    check(narrow.overflow <= 1, `historical record context overflows at 320/200% (${narrow.overflow}px)`);
    check(/Commercial gym \(archived\)/.test(narrow.context) && narrow.hero === '35kg × 8',
      `historical record context clipped or lost at 320/200% (${JSON.stringify(narrow)})`);
    check(errors.length === 0, `setup navigation created page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close(); server.close();
}
if (failures.length) {
  console.error('records-browser-check: FAIL');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('records-browser-check: PASS — all-time table, dated PR feed, search and drilldown.');
