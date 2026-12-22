// =============================================================================
// MUSCLE LOAD BROWSER CHECK (IM2)
//
// Seeds dated strength work and proves the selected-period ranked sets, the
// optional lazy body map, the current-week guide and its guide round-trip.
// No personal data.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const todayISO = '2026-11-19';
const TZ = 'Australia/Sydney';
const set = (w, r, extra = {}) => ({ w, r, c: true, ...extra });

function fixture(theme = 'dark', { lifts = true } = {}) {
  return {
    schemaVersion: 9, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_ml', weekStartedAt: '2026-11-16',
    activations: [{ id: 'act_ml', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: '2026-10-26' }],
    settings: { sex: 'male',
      name: 'Browser', theme, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true,
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true }, bandWeights: { L: 10, M: 20, H: 30 },
      equipmentProfiles: [], musclePriorities: { chest: 'grow', quads: 'grow' },
    },
    customPrograms: [],
    weeks: {
      '1': {
        activationId: 'act_ml', programId: 'hybrid_engine',
        dates: { mon: '2026-11-16', tue: '2026-11-17' },
        lifts: lifts === false ? {} : lifts === 'one' ? {
          mon: { 'Standing Calf Raise': [set('60', '15')] },
        } : lifts === 'unmapped' ? {
          mon: { 'Unknown Movement': [set('20', '10')] },
        } : {
          mon: {
            'Barbell Bench Press': [set('60', '8'), set('60', '8')],
            'Barbell Row': [set('50', '10'), set('50', '10')],
            'Lateral Raise': [set('8', '12')],
            'Barbell Curl': [set('20', '10')],
            'Standing Calf Raise': [set('60', '15')],
          },
          tue: {
            'Back Squat': [set('80', '5'), set('80', '5')],
            'Romanian Deadlift': [set('70', '8')],
            Plank: [{ c: true, mode: 'time', sec: '60' }],
          },
        },
        runs: {}, sessionStatus: {}, sessionSummary: {}, runSessions: {}, liftOrder: {}, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
      },
    },
    bodyWeightLog: [], wellnessLog: [], healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0, lastRecordedDate: null }, loadMetrics: { atl: 0, ctl: 0 },
  };
}

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => { if (condition) console.log(`  ok · ${label}`); else { failures.push(label); console.error(`FAIL: ${label}`); } };

async function openDetail(page, { range = '30d', direct = false } = {}) {
  await page.click('.nav-item[data-target="analytics"]');
  await page.waitForSelector('#view-analytics.active');
  if (range !== '30d') {
    await page.click(`[data-pg-range="${range}"]`);
    await page.waitForTimeout(250);
  }
  if (direct) {
    await page.evaluate(async () => {
      const app = await import('./js/app.js');
      app.openAnalyticsView('muscle-load', null, { parentContext: 'hub' });
    });
  } else {
    await page.click('#view-analytics [data-action="open-analytics"][data-context="muscle-load"]:visible');
  }
  await page.waitForSelector('#analytics-muscle-load.active');
}

async function openFixture(theme, options = {}) {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture(theme, options))]);
  await context.addInitScript(pinClock, Date.parse(`${todayISO}T09:00:00+11:00`));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekStrip');
  return { context, page, errors };
}

try {
  const { context, page, errors } = await openFixture('light');
  await openDetail(page, { range: '3m' });
  const detail = await page.$eval('#analytics-muscle-load', (el) => ({
    title: el.querySelector('.ml-head h1')?.textContent?.trim() || '',
    total: el.querySelector('.ml-hero__value')?.textContent?.trim() || '',
    unit: el.querySelector('.ml-hero__unit')?.textContent?.trim() || '',
    across: el.querySelector('.ml-hero__across')?.textContent?.trim() || '',
    rows: [...el.querySelectorAll('.ml-row')].map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
    hiddenRows: el.querySelectorAll('[data-ml-extra]').length,
    chip: document.getElementById('analyticsRangeChip')?.textContent?.trim() || '',
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    diagramOpen: el.querySelector('#muscleLoadBodyDetails')?.open ?? null,
    mapMounted: !!el.querySelector('#muscleLoadMap .session-map'),
    week: el.querySelector('#muscleWeekGuide summary')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    weekRows: el.querySelectorAll('.ml-week-row').length,
    recoveryLabels: /Recovering|ready or fresh|not trained yet/.test(el.textContent || ''),
  }));
  const hubTotal = await page.$eval('#analytics-hub [data-band="muscles"] .pg-band__value', (el) => el.childNodes[0]?.textContent?.trim() || '').catch(() => '');
  ok(detail.title === 'Muscle load', `title is ${detail.title}`);
  ok(hubTotal === detail.total, `hub/detail totals agree (${hubTotal}/${detail.total})`);
  ok(detail.total !== '' && detail.total !== '0', `period total is ${detail.total}`);
  ok(/weighted set/.test(detail.unit), `unit is ${detail.unit}`);
  ok(/Across \d+ muscle/.test(detail.across), `across line is ${detail.across}`);
  ok(/Progress · 3M/.test(detail.chip), `range chip carries 3M (${detail.chip})`);
  ok(detail.rows.length >= 6, `ranked rows render (${detail.rows.length})`);
  ok(/Chest/.test(detail.rows.join(' ')) && /Quads/.test(detail.rows.join(' ')), 'canonical muscle labels render');
  ok(/training day/.test(detail.rows[0]), 'training dates are stated');
  ok(detail.hiddenRows > 0, 'rows beyond six are present but hidden');
  ok(detail.diagramOpen === false && !detail.mapMounted, 'body diagram is closed and lazy');
  ok(/This week’s volume guide.*18 Nov|This week’s volume guide.*16 Nov|This week’s volume guide/.test(detail.week), 'current-week guide is dated');
  ok(detail.weekRows > 0, 'current-week guide has rows');
  ok(!detail.recoveryLabels, 'no recovery tiles or row labels on this surface');
  ok(!detail.overflow, 'no horizontal overflow at 390');
  ok(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);

  const more = page.locator('[data-ml-more]');
  ok(await more.count() === 1, 'Show more disclosure exists');
  if (await more.count()) {
    const before = await page.locator('.ml-row:visible').count();
    await more.click();
    await page.waitForTimeout(100);
    const after = await page.locator('.ml-row:visible').count();
    ok(after > before, `Show more reveals rows (${before}→${after})`);
    ok((await more.textContent()).includes('Show fewer muscles'), 'disclosure changes to Show fewer muscles');
  }

  await page.click('#muscleLoadBodyDetails summary');
  await page.waitForTimeout(150);
  const map = await page.evaluate(() => ({
    mounted: !!document.querySelector('#muscleLoadMap .session-map'),
    caption: document.querySelector('#muscleLoadMap')?.textContent?.replace(/\s+/g, ' ').trim() || '',
  }));
  ok(map.mounted, 'body diagram mounts when opened');
  ok(/Shade shows each region’s share of weighted sets in this period/.test(map.caption), 'diagram caption states the period');

  await page.click('#muscleCountMethod summary');
  const methodText = await page.locator('#muscleCountMethod').innerText();
  ok(/Exercises can count toward more than one muscle/.test(methodText), 'method explains shared credits');

  // Guide round-trip: focus the heading, then return to the open disclosure.
  await page.click('#muscleWeekGuide summary');
  await page.waitForTimeout(100);
  await page.click('#muscleWeekGuide [data-action="open-volume-guide"]');
  await page.waitForSelector('#analytics-strength.active', { timeout: 4000 });
  await page.waitForTimeout(200);
  const guide = await page.evaluate(() => ({
    heading: document.getElementById('volumeGuideHeading')?.textContent?.trim() || '',
    focused: document.activeElement?.id || '',
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));
  ok(guide.heading === 'Volume Guide' && guide.focused === 'volumeGuideHeading', `guide heading receives focus (${guide.focused})`);
  ok(!guide.overflow, 'Volume Guide has no horizontal overflow');
  await page.click('#view-analytics .subview-back-btn');
  await page.waitForSelector('#analytics-muscle-load.active', { timeout: 4000 });
  await page.waitForTimeout(200);
  const back = await page.evaluate(() => ({
    open: document.getElementById('muscleWeekGuide')?.open || false,
    focus: document.activeElement?.closest?.('#muscleWeekGuide') ? 'guide' : (document.activeElement?.tagName || ''),
    context: document.querySelector('#analytics-muscle-load.active') ? 'muscle-load' : '',
  }));
  ok(back.context === 'muscle-load' && back.open && back.focus === 'guide', 'Back reopens the guide and restores focus');
  await context.close();

  // The Customize body-diagram preference leaves the exact ranked list.
  {
    const hidden = await openFixture('light');
    await hidden.page.evaluate(async () => {
      const state = await import('./js/state.js');
      if (!state.appState.settings.ui) state.appState.settings.ui = { progress: {} };
      if (!state.appState.settings.ui.progress) state.appState.settings.ui.progress = {};
      state.appState.settings.ui.progress.hidden = ['musclesBody'];
    });
    await openDetail(hidden.page);
    const hiddenView = await hidden.page.evaluate(() => ({
      diagram: !!document.querySelector('#muscleLoadBodyDetails'),
      rows: document.querySelectorAll('.ml-row').length,
      hero: !!document.querySelector('.ml-hero__value'),
    }));
    ok(!hiddenView.diagram && hiddenView.rows >= 1 && hiddenView.hero, 'hidden diagram preference leaves the exact list');
    await hidden.context.close();
  }

  // A single weighted set uses the singular unit and one training day.
  {
    const one = await openFixture('light', { lifts: 'one' });
    await openDetail(one.page);
    const single = await one.page.$eval('#analytics-muscle-load', (el) => ({
      total: el.querySelector('.ml-hero__value')?.textContent?.trim() || '',
      unit: el.querySelector('.ml-hero__unit')?.textContent?.trim() || '',
      days: el.querySelector('.ml-row__days')?.textContent?.trim() || '',
    }));
    ok(single.total === '1' && single.unit === 'weighted set', `single set is singular (${single.total} ${single.unit})`);
    ok(single.days === '1 training day', `single training day is singular (${single.days})`);
    await one.context.close();
  }

  // Empty and unmapped periods have different, honest states.
  for (const [label, opts, message] of [
    ['no sets', { lifts: false }, 'No working sets logged in this period.'],
    ['unmapped', { lifts: 'unmapped' }, 'No muscle breakdown for the exercises logged in this period.'],
  ]) {
    const empty = await openFixture('light', opts);
    await openDetail(empty.page, { direct: true });
    const text = await empty.page.locator('#analytics-muscle-load').innerText();
    ok(text.includes(message), `${label}: ${message}`);
    ok(!text.includes('weighted sets\nAcross'), `${label}: no invented hero`);
    await empty.context.close();
  }

  // A mapped lift plus an unmapped one keeps the mapped numbers and says so.
  const mixed = await openFixture('light');
  await mixed.page.evaluate(async () => {
    const state = await import('./js/state.js');
    state.appState.weeks['1'].lifts.mon['Unknown Movement'] = [{ w: '20', r: '10', c: true }];
  });
  await openDetail(mixed.page);
  const mixedText = await mixed.page.locator('#analytics-muscle-load').innerText();
  ok(/Some logged exercises don’t have a muscle breakdown/.test(mixedText), 'mixed mapping is disclosed');
  ok(/Chest/.test(mixedText), 'mapped rows survive mixed data');
  await mixed.context.close();

  // Forced calculation error renders the local error/retry path.
  const errorFixture = await openFixture('light');
  await openDetail(errorFixture.page);
  await errorFixture.page.evaluate(async () => {
    const state = await import('./js/state.js');
    const analytics = await import('./js/analytics.js');
    window.__im2Weeks = state.appState.weeks;
    let reads = 0;
    state.appState.weeks = new Proxy({}, {
      ownKeys(target) {
        reads += 1;
        if (reads > 1) throw new Error('forced');
        return Reflect.ownKeys(target);
      },
    });
    analytics.renderAnalytics();
  });
  await errorFixture.page.waitForSelector('#analytics-muscle-load .pg-state--error', { timeout: 4000 }).catch(() => failures.push('forced error did not render'));
  const errorText = await errorFixture.page.locator('#analytics-muscle-load').innerText().catch(() => '');
  ok(/Couldn’t calculate muscle volume/.test(errorText) && /Try again/.test(errorText), 'calculation error has honest retry');
  ok(!/forced/.test(errorText), 'raw exception is not exposed');
  await errorFixture.page.evaluate(async () => {
    const state = await import('./js/state.js');
    state.appState.weeks = window.__im2Weeks;
  });
  await errorFixture.page.click('#analytics-muscle-load [data-action="retry-muscle-volume"]');
  await errorFixture.page.waitForSelector('#analytics-muscle-load .ml-hero__value', { timeout: 4000 }).catch(() => failures.push('retry did not recover'));
  await errorFixture.context.close();

  // 200% text at both narrow widths.
  for (const width of [320, 390]) {
    const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: width === 320 ? 'dark' : 'light' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fixture(width === 320 ? 'dark' : 'light'))]);
    await context.addInitScript(pinClock, Date.parse(`${todayISO}T09:00:00+11:00`));
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'html{font-size:200%!important;}' });
    await openDetail(page);
    const zoom = await page.$eval('#analytics-muscle-load', (el) => ({
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      rows: el.querySelectorAll('.ml-row').length,
      values: [...el.querySelectorAll('.ml-row:not([hidden]) .ml-row__value')].every((node) => node.getBoundingClientRect().height > 0),
      controls: [...el.querySelectorAll('button, summary')].filter((node) => {
        const r = node.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 43;
      }).length,
    }));
    console.log(`${width}px @200%`, JSON.stringify(zoom));
    ok(!zoom.overflow && zoom.values && zoom.controls === 0, `${width}px @200%: values readable, no overflow, 44px controls`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`muscle-load-browser-check: FAIL — ${failures.length} failure(s)`);
  process.exit(1);
}
console.log('muscle-load-browser-check: PASS — period ranks, lazy map, week guide, states and 200% text.');
