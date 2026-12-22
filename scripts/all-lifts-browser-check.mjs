// =============================================================================
// PG5 — all-lifts index (real browser)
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
const dates = ['2026-11-04', '2026-11-11', '2026-11-18'];
// Back Squat is the authored Wednesday 4×5 prescription and carries three
// comparable missed sessions (4, 4, 3 reps at 100 kg, ceiling 5) so the
// Progress check reflects a real TI1 repeated-miss stall rather than an
// isolated miss after two successful sessions.
const lifts = [['Back Squat', 100, 4, 4], ['Bench Press', 80, 5, 1], ['Barbell Row', 60, 8, 1]];
const weeks = {};
dates.forEach((date, idx) => {
  weeks[String(idx + 1)] = {
    activationId: 'act', programId: 'hybrid_engine', dates: { wed: date },
    sessionStatus: { wed: 'finished' }, liftMeta: { wed: {} },
    lifts: { wed: Object.fromEntries(lifts.map(([name, w, r, count]) => [name, Array.from({ length: count }, (_, setIndex) => ({
      w: String(w),
      r: String(idx === 2 && name === 'Back Squat' && setIndex === count - 1 ? 3 : r),
      c: true,
      tr: name === 'Back Squat' ? '5' : String(r),
    }))])) },
    gymStats: {}, runSessions: {},
  };
});
const state = {
  schemaVersion: 17, currentWeek: '5', activeProgramId: 'hybrid_engine', activeActivationId: 'act', weekStartedAt: '2026-11-23',
  settings: { sex: 'male', name: 'Alex', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentProfiles: [], restPeriods: {} },
  weeks: { ...weeks, '5': { activationId: 'act', programId: 'hybrid_engine', dates: { wed: '2026-11-25' }, lifts: {}, sessionStatus: {}, liftMeta: {}, gymStats: {}, runSessions: {} } },
  bodyWeightLog: [{ date: '2026-11-23', weight: 78 }], bodyMeasurements: [],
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
  const stalls = await page.evaluate(() => ({
    shown: !!document.querySelector('#band-exercises .pg-stalls'),
    text: document.querySelector('#band-exercises .pg-stalls')?.textContent?.replace(/\s+/g, ' ').trim() || '',
  }));
  check(stalls.shown && /Back Squat/.test(stalls.text), `the band lists the stalled lift (${stalls.text.slice(0, 80)})`);
  // PG9: the rep-range mix moved to the Strength detail; the band keeps the rows.
  const mix = await page.evaluate(() => !!document.querySelector('#band-exercises .pg-mix'));
  check(!mix, 'the exercises band leaves the training mix to its detail');

  // A9: the window chosen in Progress carries into the lift drilldown.
  await page.click('[data-pg-range="1y"]');
  await page.waitForTimeout(300);

  await page.evaluate(() => document.querySelector('[data-action="open-all-lifts"]')?.click());
  await page.waitForTimeout(400);
  const opened = await page.evaluate(() => ({
    open: !!document.querySelector('.all-lifts-sheet.active'),
    count: document.getElementById('allLiftsCount')?.textContent || '',
    rows: document.querySelectorAll('.all-lifts__row').length,
    focus: document.activeElement?.id,
  }));
  check(opened.open, 'the all-lifts sheet opens');
  check(opened.rows === 3, `every lift is listed (${opened.rows})`);
  check(/3 lifts/.test(opened.count), `the count names the range (${opened.count})`);
  check(opened.focus === 'allLiftsSearch', 'search is focused on open');

  await page.fill('#allLiftsSearch', 'squat');
  await page.waitForTimeout(250);
  const filtered = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('.all-lifts__row .all-lifts__name')].map((el) => el.textContent),
    count: document.getElementById('allLiftsCount')?.textContent || '',
  }));
  check(filtered.rows.length === 1 && /Back Squat/.test(filtered.rows[0]), 'search narrows to the lift');
  check(/1 of 3/.test(filtered.count), `the filtered count is honest (${filtered.count})`);

  await page.evaluate(() => document.querySelector('.all-lifts__hit')?.click());
  await page.waitForTimeout(600);
  const detail = await page.evaluate(() => ({
    sheet: !!document.querySelector('.all-lifts-sheet'),
    active: document.querySelector('.analytics-section.active')?.id || '',
  }));
  check(!detail.sheet, 'the sheet closes when a lift opens');
  check(detail.active === 'analytics-strength-entity', `the exercise drilldown opens (${detail.active})`);

  const inherited = await page.evaluate(() => document.querySelector('[data-exercise-range].is-active')?.getAttribute('data-exercise-range') || '');
  check(inherited === '1y', `the drilldown inherits the Progress 1Y range (got ${inherited || 'nothing'})`);

  // A3: the drilldown offers 4 weeks through all time and states a weekly trend.
  const ranges = await page.evaluate(() => [...document.querySelectorAll('[data-exercise-range]')].map((el) => el.getAttribute('data-exercise-range')));
  check(ranges.join(',') === '7d,30d,3m,1y,all', `the trend has every range 7D/30D/3M/1Y/All (${ranges.join(',')})`);
  await page.click('[data-exercise-range="1y"]');
  await page.waitForTimeout(300);
  const trend = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.ex-read__list li')]
      .find((item) => item.querySelector('span')?.textContent?.trim() === 'Trend');
    return {
      active: document.querySelector('[data-exercise-range].is-active')?.getAttribute('data-exercise-range'),
      rate: row?.querySelector('strong')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    };
  });
  check(trend.active === '1y', 'the 1-year range selects');
  check(/week/.test(trend.rate), `the weekly rate is stated (${trend.rate})`);
  const relative = await page.evaluate(() => document.querySelector('.an-ex-relative')?.textContent?.replace(/\s+/g, ' ').trim() || '');
  check(/× bodyweight/.test(relative) && /est\./.test(relative), `relative strength is labelled as an estimate (${relative})`);
  check(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  await context.close();

  // ── TI4: evidence-based lighter-week preview, one write and exact Undo ──
  {
    const setsFor = (weight) => [0, 1, 2, 3].map((index) => ({
      w: String(weight), r: '5', tr: 5, c: true,
      ...(index < 2 ? { rir: 1 } : index === 2 ? { rir: 3 } : {}),
    }));
    const session = (day, date, lift, weight) => ({
      activationId: 'act', programId: 'custom_stall',
      dates: { [day]: date },
      lifts: { [day]: { [lift]: setsFor(weight) } },
      sessionStatus: { [day]: 'finished' },
      sessionSummary: { [day]: { plannedSets: 4, completedSets: 4, finishedAt: `${date}T10:00:00Z` } },
      gymStats: {}, runSessions: {},
    });
    const modifiers = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [String(i + 1), { sets: 4, reps: 5, intensityLabel: `Week ${i + 1}` }]));
    const custom = {
      id: 'custom_stall', name: 'Lighter Week Test', totalWeeks: 8,
      days: {
        mon: { title: 'Rest', lifts: [] }, tue: { title: 'Rest', lifts: [] },
        wed: { title: 'Squat', lifts: ['Back Squat', 'Barbell Row'], desc: 'Back Squat (4x5)' },
        thu: { title: 'Rest', lifts: [] }, fri: { title: 'Rest', lifts: [] },
        sat: { title: 'Bench', lifts: ['Bench Press'], desc: 'Bench Press (4x5)' },
        sun: { title: 'Rest', lifts: [] },
      },
      weeklyVolModifiers: modifiers,
    };
    const deloadState = {
      schemaVersion: 17, currentWeek: '5', activeProgramId: 'custom_stall', activeActivationId: 'act',
      weekStartedAt: '2026-11-23',
      activations: [{ id: 'act', programId: 'custom_stall', startWeek: 1, startedAt: '2026-10-26T09:00:00Z', status: 'active' }],
      settings: { sex: 'male', ...state.settings, name: 'Lighter Week Athlete' },
      customPrograms: [custom],
      weeks: {
        '1': session('wed', '2026-10-28', 'Back Squat', 140),
        '2': session('wed', '2026-11-04', 'Back Squat', 140),
        '3': session('wed', '2026-11-11', 'Back Squat', 130),
        '4': session('wed', '2026-11-18', 'Back Squat', 131),
      },
      bodyWeightLog: [], bodyMeasurements: [],
      programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
      healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
      hybridScore: { history: [], xp: 0 }, loadMetrics: { atl: 0, ctl: 0 },
    };
    // Bench lives on Saturday: add the four completed occurrences without
    // changing the custom plan's two-day structure.
    deloadState.weeks['1'].dates.sat = '2026-10-31';
    deloadState.weeks['1'].lifts.sat = { 'Bench Press': setsFor(100) };
    deloadState.weeks['1'].sessionStatus.sat = 'finished';
    deloadState.weeks['1'].sessionSummary.sat = { plannedSets: 4, completedSets: 4, finishedAt: '2026-10-31T10:00:00Z' };
    deloadState.weeks['2'].dates.sat = '2026-11-07';
    deloadState.weeks['2'].lifts.sat = { 'Bench Press': setsFor(100) };
    deloadState.weeks['2'].sessionStatus.sat = 'finished';
    deloadState.weeks['2'].sessionSummary.sat = { plannedSets: 4, completedSets: 4, finishedAt: '2026-11-07T10:00:00Z' };
    deloadState.weeks['3'].dates.sat = '2026-11-14';
    deloadState.weeks['3'].lifts.sat = { 'Bench Press': setsFor(94) };
    deloadState.weeks['3'].sessionStatus.sat = 'finished';
    deloadState.weeks['3'].sessionSummary.sat = { plannedSets: 4, completedSets: 4, finishedAt: '2026-11-14T10:00:00Z' };
    deloadState.weeks['4'].dates.sat = '2026-11-21';
    deloadState.weeks['4'].lifts.sat = { 'Bench Press': setsFor(95) };
    deloadState.weeks['4'].sessionStatus.sat = 'finished';
    deloadState.weeks['4'].sessionSummary.sat = { plannedSets: 4, completedSets: 4, finishedAt: '2026-11-21T10:00:00Z' };
    const dctx = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, colorScheme: 'dark' });
    await dctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, ['hybrid_engine_v2_state', JSON.stringify(deloadState)]);
    await dctx.addInitScript(pinClock, Date.parse('2026-11-25T09:00:00+11:00'));
    const page2 = await dctx.newPage();
    const derrors = [];
    page2.on('pageerror', (error) => derrors.push(error.message));
    await page2.goto(base, { waitUntil: 'networkidle' });
    await page2.waitForTimeout(500);
    await page2.locator('button', { hasText: 'NOT YET' }).click({ timeout: 500 }).catch(() => {});
    await page2.evaluate(() => document.querySelector('.bottom-nav [data-target="analytics"]')?.click());
    await page2.waitForTimeout(700);
    await page2.evaluate(() => document.querySelector('.pg-reviews__seg[data-context="weekly-review"]')?.click());
    await page2.waitForSelector('#analytics-weekly-review.active', { timeout: 4000 });
    await page2.click('#analytics-weekly-review [data-an-tab="month"]');
    await page2.waitForSelector('#blockReviewContainer .pg-block', { timeout: 4000 }).catch(() => {});
    const review = await page2.evaluate(() => ({
      action: document.querySelector('#blockReviewContainer [data-action="open-lighter-week"]')?.getAttribute('data-week') || '',
      text: document.querySelector('#blockReviewContainer .pg-block')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    }));
    check(review.action === '6', `the lighter-week action targets the next week (${review.action || 'none'})`);
    check(/2 lifts had lower estimates/.test(review.text), 'the block review states the evidence count');
    check(/Review a lighter week/.test(review.text), 'the block review offers the preview');

    const storedBefore = await page2.evaluate(() => localStorage.getItem('hybrid_engine_v2_state'));
    await page2.click('#blockReviewContainer [data-action="open-lighter-week"]');
    await page2.waitForSelector('#lighterWeekSheet.active', { timeout: 4000 });
    const sheet = await page2.evaluate(() => ({
      text: document.getElementById('lighterWeekBody')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      apply: document.getElementById('lighterWeekApply')?.textContent || '',
      active: document.getElementById('lighterWeekSheet')?.classList.contains('active'),
    }));
    check(sheet.active, 'the preview opens as a managed sheet');
    check(/Recent workouts/.test(sheet.text) && /Proposed working sets/.test(sheet.text), 'the sheet shows evidence and proposed sets');
    check(/Back Squat · 4 → 2 sets/.test(sheet.text) && /Bench Press · 4 → 2 sets/.test(sheet.text), 'the sheet shows exact effective sets');
    check(/Reps, load targets and runs stay as planned/.test(sheet.text), 'the sheet states what does not change');
    check(/within 1 rep of failure/.test(sheet.text), 'the evidence states its rated-set effort');
    check(await page2.locator('#lighterWeekBody [data-action="open-activity-detail"]').count() === 2, 'each evidence row links its latest workout');
    check(/Apply to week 6/.test(sheet.apply), `the apply action names the week (${sheet.apply})`);
    const storedDuring = await page2.evaluate(() => localStorage.getItem('hybrid_engine_v2_state'));
    check(storedDuring === storedBefore, 'opening the preview writes nothing');

    // Escape is a real close: it writes nothing and returns focus to the row
    // that opened the sheet.
    await page2.keyboard.press('Escape');
    await page2.waitForTimeout(300);
    const escaped = await page2.evaluate(() => ({
      active: document.getElementById('lighterWeekSheet')?.classList.contains('active'),
      focus: document.activeElement?.getAttribute?.('data-action') || '',
      stored: localStorage.getItem('hybrid_engine_v2_state'),
    }));
    check(escaped.active !== true, 'Escape closes the preview');
    check(escaped.focus === 'open-lighter-week', `Escape returns focus to the invoking row (${escaped.focus})`);
    check(escaped.stored === storedBefore, 'Escape writes nothing');
    await page2.click('#blockReviewContainer [data-action="open-lighter-week"]');
    await page2.waitForSelector('#lighterWeekSheet.active', { timeout: 4000 });

    // A target modifier edited while the sheet is open invalidates the preview:
    // it refreshes, explains why and requires a new tap instead of writing.
    await page2.evaluate(async () => {
      const state = await import('/js/state.js');
      state.appState.customPrograms[0].weeklyVolModifiers['6'].sets = 5;
    });
    await page2.click('#lighterWeekApply');
    await page2.waitForTimeout(300);
    const stale = await page2.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const program = (stored.customPrograms || []).find((entry) => entry.id === 'custom_stall');
      return {
        status: document.getElementById('lighterWeekStatus')?.textContent || '',
        label: program?.weeklyVolModifiers?.['6']?.intensityLabel,
        body: document.getElementById('lighterWeekBody')?.textContent?.replace(/\s+/g, ' ') || '',
        active: document.getElementById('lighterWeekSheet')?.classList.contains('active'),
        applyDisabled: document.getElementById('lighterWeekApply')?.disabled,
      };
    });
    check(/This week changed\. Review the updated plan before applying\./.test(stale.status), `a stale preview explains the change (${stale.status})`);
    check(stale.label === 'Week 6', 'a stale preview writes nothing');
    check(/Barbell Row · 5 → 3 sets/.test(stale.body), 'a stale preview refreshes the effective counts');
    check(stale.active && stale.applyDisabled === false, 'a stale preview stays open for a new tap');
    await page2.evaluate(async () => {
      const state = await import('/js/state.js');
      state.appState.customPrograms[0].weeklyVolModifiers['6'].sets = 4;
    });
    await page2.click('#lighterWeekSheet .bottom-sheet-actions [data-action="close-lighter-week"]');
    await page2.waitForTimeout(200);
    await page2.click('#blockReviewContainer [data-action="open-lighter-week"]');
    await page2.waitForSelector('#lighterWeekSheet.active', { timeout: 4000 });
    check(/4 → 2 sets/.test(await page2.evaluate(() => document.getElementById('lighterWeekBody')?.textContent || '')), 'reopening rebuilds the preview from the restored plan');

    // If the target week is touched while the sheet is open, Apply becomes a
    // terminal Close and nothing is written.
    await page2.evaluate(async () => {
      const state = await import('/js/state.js');
      state.appState.weeks['6'] = { lifts: { mon: { 'Back Squat': [{ w: '80', r: '5', c: true }] } } };
    });
    await page2.click('#lighterWeekApply');
    await page2.waitForTimeout(250);
    const unavailable = await page2.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return {
        text: document.getElementById('lighterWeekBody')?.textContent || '',
        action: document.getElementById('lighterWeekApply')?.getAttribute('data-action') || '',
        label: document.getElementById('lighterWeekApply')?.textContent || '',
        stored: stored.weeks?.['6']?.lifts?.mon?.['Back Squat']?.[0]?.w || '',
      };
    });
    check(/This week is no longer available to change\./.test(unavailable.text), 'a touched target week becomes unavailable');
    check(unavailable.action === 'close-lighter-week' && unavailable.label === 'Close', 'the unavailable state offers Close');
    check(unavailable.stored === '', 'the unavailable state writes no target rows');
    await page2.evaluate(async () => {
      const state = await import('/js/state.js');
      delete state.appState.weeks['6'];
    });
    await page2.click('#lighterWeekApply');
    await page2.waitForTimeout(200);
    await page2.click('#blockReviewContainer [data-action="open-lighter-week"]');
    await page2.waitForSelector('#lighterWeekSheet.active', { timeout: 4000 });

    // 320px at 200% text: the header and actions stay reachable and only the
    // body is a scroll container.
    await page2.setViewportSize({ width: 320, height: 760 });
    await page2.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page2.waitForTimeout(300);
    const layout = await page2.evaluate(() => {
      const sheet = document.getElementById('lighterWeekSheet');
      const header = sheet?.querySelector('.bottom-sheet-header');
      const body = document.getElementById('lighterWeekBody');
      const actions = sheet?.querySelector('.bottom-sheet-actions');
      const apply = document.getElementById('lighterWeekApply');
      const close = sheet?.querySelector('.sheet-close-btn');
      const styles = (el) => el ? getComputedStyle(el) : null;
      return {
        headerTop: Math.round(header?.getBoundingClientRect().top || -1),
        actionsBottom: Math.round(actions?.getBoundingClientRect().bottom || -1),
        viewport: innerHeight,
        sheetOverflow: styles(sheet)?.overflowY || '',
        bodyOverflow: styles(body)?.overflowY || '',
        sheetWidthOverflow: (sheet?.scrollWidth || 0) > (sheet?.clientWidth || 0) + 1,
        bodyWidthOverflow: (body?.scrollWidth || 0) > (body?.clientWidth || 0) + 1,
        documentOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        applyHeight: Math.round(apply?.getBoundingClientRect().height || 0),
        closeHeight: Math.round(close?.getBoundingClientRect().height || 0),
      };
    });
    check(layout.headerTop >= 0 && layout.actionsBottom <= layout.viewport + 1, `320/200% keeps the sheet header and actions on screen (${layout.headerTop}/${layout.actionsBottom}/${layout.viewport})`);
    check(layout.sheetOverflow === 'hidden' && layout.bodyOverflow === 'auto', '320/200% makes only the sheet body scroll');
    check(!layout.sheetWidthOverflow && !layout.bodyWidthOverflow && !layout.documentOverflow, '320/200% has no horizontal overflow');
    check(layout.applyHeight >= 48 && layout.closeHeight >= 44, `320/200% keeps 48px Apply and 44px Close (${layout.applyHeight}/${layout.closeHeight})`);
    await page2.setViewportSize({ width: 390, height: 900 });
    await page2.evaluate(() => {
      for (const style of document.querySelectorAll('style')) {
        if (style.textContent?.includes('font-size: 200%')) style.remove();
      }
    });
    await page2.waitForTimeout(200);

    // A failed save rolls the in-memory modifier back and leaves the stored
    // document untouched. The same inline status is the only report.
    await page2.evaluate(() => {
      window.__ti4SetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function patched(key, value) {
        if (key === 'hybrid_engine_v2_state') throw new Error('quota');
        return window.__ti4SetItem.call(this, key, value);
      };
    });
    await page2.click('#lighterWeekApply');
    await page2.waitForTimeout(300);
    const saveFailed = await page2.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const program = (stored.customPrograms || []).find((entry) => entry.id === 'custom_stall');
      return {
        status: document.getElementById('lighterWeekStatus')?.textContent || '',
        label: program?.weeklyVolModifiers?.['6']?.intensityLabel,
        active: document.getElementById('lighterWeekSheet')?.classList.contains('active'),
        applyDisabled: document.getElementById('lighterWeekApply')?.disabled,
      };
    });
    await page2.evaluate(() => { Storage.prototype.setItem = window.__ti4SetItem; delete window.__ti4SetItem; });
    check(/Couldn’t save the lighter week\. Your plan is unchanged\./.test(saveFailed.status), `a failed save reports inline (${saveFailed.status})`);
    check(saveFailed.label === 'Week 6', `a failed save leaves the stored week unchanged (${saveFailed.label})`);
    check(saveFailed.active && saveFailed.applyDisabled === false, 'a failed save keeps the preview and re-enables Apply');

    const weekSnapshot = await page2.evaluate(() => localStorage.getItem('hybrid_engine_v2_state'));
    await page2.click('#lighterWeekApply');
    await page2.waitForTimeout(500);
    const applied = await page2.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const program = (stored.customPrograms || []).find((entry) => entry.id === 'custom_stall');
      return {
        sets: program?.weeklyVolModifiers?.['6']?.sets,
        label: program?.weeklyVolModifiers?.['6']?.intensityLabel,
        undoShown: !!document.querySelector('#activityUndoBar.show'),
        message: document.getElementById('activityUndoMessage')?.textContent || '',
        after: document.querySelector('#blockReviewContainer .pg-block')?.textContent?.replace(/\s+/g, ' ') || '',
      };
    });
    check(applied.sets === 2 && applied.label === 'Deload week', `week 6 halves its planned sets and gains the label (${applied.sets}/${applied.label})`);
    check(applied.undoShown && /Lighter week saved for week 6/.test(applied.message), `the undo bar names the change (${applied.message})`);
    check(/already a deload/.test(applied.after), 'the review reflects the applied lighter week');
    check(await page2.evaluate(() => document.getElementById('lighterWeekSheet')?.classList.contains('active') !== true), 'Apply closes the preview');
    const noLoggedChange = await page2.evaluate((before) => {
      const prior = JSON.parse(before || '{}');
      const now = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return JSON.stringify(prior.weeks || {}) === JSON.stringify(now.weeks || {});
    }, weekSnapshot);
    check(noLoggedChange, 'the applied week changes no logged row');

    await page2.click('#activityUndoBar [data-action="undo-activity-delete"]');
    await page2.waitForTimeout(500);
    const restored = await page2.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const program = (stored.customPrograms || []).find((entry) => entry.id === 'custom_stall');
      return {
        sets: program?.weeklyVolModifiers?.['6']?.sets,
        label: program?.weeklyVolModifiers?.['6']?.intensityLabel,
        action: !!document.querySelector('#blockReviewContainer [data-action="open-lighter-week"]'),
      };
    });
    check(restored.sets === 4 && restored.label === 'Week 6', `Undo restores the week exactly (${restored.sets}/${restored.label})`);
    check(restored.action, 'the lighter-week action returns after Undo');

    // Apply again, then make the Undo save fail. The applied change must stay
    // in memory and on disk, and the athlete gets the honest failure message.
    await page2.click('#blockReviewContainer [data-action="open-lighter-week"]');
    await page2.waitForSelector('#lighterWeekSheet.active', { timeout: 4000 });
    await page2.click('#lighterWeekApply');
    await page2.waitForTimeout(400);
    await page2.evaluate(() => {
      window.__ti4SetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function patched(key, value) {
        if (key === 'hybrid_engine_v2_state') throw new Error('quota');
        return window.__ti4SetItem.call(this, key, value);
      };
    });
    await page2.click('#activityUndoBar [data-action="undo-activity-delete"]');
    await page2.waitForTimeout(400);
    const undoFailed = await page2.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const program = (stored.customPrograms || []).find((entry) => entry.id === 'custom_stall');
      return {
        label: program?.weeklyVolModifiers?.['6']?.intensityLabel,
        toast: document.getElementById('sysToast')?.textContent || '',
        review: document.querySelector('#blockReviewContainer .pg-block')?.textContent?.replace(/\s+/g, ' ') || '',
      };
    });
    await page2.evaluate(() => { Storage.prototype.setItem = window.__ti4SetItem; delete window.__ti4SetItem; });
    check(undoFailed.label === 'Deload week', `a failed Undo keeps the saved label (${undoFailed.label})`);
    check(/Couldn’t undo the lighter week\. Your saved plan is unchanged\./.test(undoFailed.toast), `a failed Undo reports honestly (${undoFailed.toast})`);
    check(/already a deload/.test(undoFailed.review), 'a failed Undo restores the applied in-memory state');
    await page2.reload({ waitUntil: 'networkidle' });
    await page2.waitForTimeout(500);
    const afterReload = await page2.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const program = (stored.customPrograms || []).find((entry) => entry.id === 'custom_stall');
      return { label: program?.weeklyVolModifiers?.['6']?.intensityLabel, sets: program?.weeklyVolModifiers?.['6']?.sets };
    });
    check(afterReload.label === 'Deload week' && afterReload.sets === 2, `the applied label and lighter sets survive reload (${afterReload.sets}/${afterReload.label})`);
    check(await page2.evaluate(() => !/Avg plan adherence/i.test(document.getElementById('monthlyReportContainer')?.textContent || '')), 'the calendar report has no average-adherence claim');
    check(derrors.length === 0, `block review: no page errors (${derrors.join('; ') || 'none'})`);
    await dctx.close();
  }

} finally {
  await browser.close(); server.close();
}
if (failures.length) {
  console.error('all-lifts-browser-check: FAIL');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('all-lifts-browser-check: PASS — searchable index, honest counts, drilldown and the lighter-week preview/transaction.');
