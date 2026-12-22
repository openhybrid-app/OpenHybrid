// Real-browser regression for the History screen: imported titles/provenance,
// search, Calendar | List, same-day sessions and the no-route state.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(0);
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '') || 'index.html';
    const bytes = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;

async function openHistoryFromHome(page) {
  // The static Home quick actions can paint before async state hydration and
  // bootstrap have finished. Wait for the real rendered decision and boot
  // marker, then perform exactly one real tap instead of racing startup.
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function'
    && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
  await page.locator('#view-home [data-action="open-activities"]').click();
  await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 5000 });
}

const rest = { title: 'Rest', desc: '', runs: 'Rest', lifts: [] };
const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { ...rest }]));
days.mon = { title: 'Lower A', desc: 'Back Squat', runs: 'Rest', lifts: ['Back Squat'] };
days.tue = { title: 'Tempo Run', desc: '', runs: '5 km', lifts: [] };
const program = {
  id: 'history_program', name: 'History Test', totalWeeks: 4, days,
  weeklyVolModifiers: Object.fromEntries(['1', '2', '3', '4'].map((week) => [week, { sets: 3, reps: 5 }])),
};

const state = {
  schemaVersion: 12,
  currentWeek: '1',
  activeProgramId: program.id,
  activeActivationId: 'act_history',
  customPrograms: [program],
  customExercises: [],
  settings: { sex: 'male',
    name: 'Athlete', onboardingComplete: true, theme: 'dark',
    weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
  },
  bodyWeightLog: [],
  weeks: {
    '1': {
      activationId: 'act_history', programId: program.id,
      dates: {}, lifts: { mon: { 'Back Squat': [{ w: '', r: '', c: false }] } },
      liftOrder: { mon: ['Back Squat'] }, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {}, sessionStatus: {},
    },
    'arch:import:lower': {
      activationId: 'imported', programId: 'imported', sessionId: 'og_lower',
      sessionTitle: 'Imported Lower', source: 'csv-import',
      dates: { mon: '2026-11-16' },
      lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }, { w: '100', r: '5', c: true }] } },
      sessionStatus: { mon: 'finished' }, gymStats: { mon: { time: '45:00' } },
      runs: {}, runSessions: {}, notes: { mon: 'Good session' }, gymRpe: { mon: '' },
    },
    'arch:import:treadmill': {
      activationId: 'imported', programId: 'imported', sessionId: 'og_treadmill',
      sessionTitle: 'Treadmill threshold session on the river loop with a strong headwind', source: 'csv-import',
      dates: { tue: '2026-11-17' },
      lifts: { tue: {} },
      runSessions: { tue: [{ sessionId: 'run_treadmill', source: 'csv-import', localDate: '2026-11-17', dist: '5', time: '25:00' }] },
      runs: {}, notes: { tue: 'Windy' }, gymRpe: { tue: '' }, gymStats: { tue: {} },
    },
    'arch:import:same-day': {
      activationId: 'imported', programId: 'imported', sessionId: 'og_same',
      sessionTitle: 'Push A', source: 'csv-import',
      dates: { wed: '2026-11-04' },
      lifts: { wed: { 'Bench Press': [{ w: '80', r: '8', c: true }] } },
      sessionStatus: { wed: 'finished' }, gymStats: { wed: { time: '50:00' } },
      runSessions: { wed: [{ sessionId: 'run_same', source: 'gps', localDate: '2026-11-04', dist: '6', time: '30:00', pace: '5:00' }] },
      runs: {}, notes: { wed: '' }, gymRpe: { wed: '' },
    },
  },
};

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

try {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  await context.addInitScript((seed) => {
    localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(seed));
  }, state);
  // Capture the shared card instead of downloading it. The app must hand
  // navigator.share a real PNG File, not just a data URL.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data) => {
        window.__sharedFiles = data.files;
        window.__sharedText = data.text;
        window.__sharedTitle = data.title;
        return Promise.resolve();
      },
    });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'load' });
  await openHistoryFromHome(page);
  await page.waitForSelector('.activity-history-row');

  check((await page.locator('#activitiesTitle').textContent()) === 'History', 'screen is not titled History');
  const titles = await page.locator('.activity-history-title').allTextContents();
  check(titles.some((t) => t.includes('Imported Lower')), 'imported strength title is not resolved');
  check(titles.some((t) => t.includes('Treadmill')), 'imported run title is missing');
  check((await page.locator('.activity-source-badge').count()) >= 2, 'import provenance badges are missing');
  const lowerMetrics = await page.locator('.activity-history-row:has-text("Imported Lower") .activity-history-metrics').innerText();
  check(/2 sets/.test(lowerMetrics) && /45 min/.test(lowerMetrics), `list metrics are labelled (${lowerMetrics.replace(/\n/g, ' · ')})`);
  const back = page.locator('#activitiesBack');
  check((await back.textContent()).trim() === '‹', 'the back control is not a chevron');
  check((await back.getAttribute('aria-label')) === 'Close history', 'the back control has no accessible name');
  check(await back.evaluate((el) => el === document.activeElement
    && document.getElementById('app-root')?.hasAttribute('inert')), 'Home opens the History list with focus and an inert background');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#activitiesScreen', { state: 'hidden' });
  check(await page.locator('#view-home [data-action="open-activities"]').evaluate((el) => el === document.activeElement
    && !document.getElementById('app-root')?.hasAttribute('inert')), 'Escape returns to the Home History action');
  await openHistoryFromHome(page);

  await page.selectOption('#historySourceFilter', 'imported');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 3);
  check((await page.locator('.activity-source-badge').count()) >= 2, 'Imported filter hides its provenance badges');
  await page.selectOption('#historySourceFilter', 'app');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 1);
  check(!(await page.locator('.activity-source-badge').count()), 'Logged-in-app filter shows an import badge');
  await page.selectOption('#historySourceFilter', 'all');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 4);

  await page.fill('#historySearchInput', 'Treadmill');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 1);
  check((await page.locator('#activitiesContent .activity-history-row').count()) === 1, 'search did not narrow to the treadmill run');
  await page.fill('#historySearchInput', '');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length >= 3);

  await page.click('[data-action="set-history-view"][data-view="calendar"]');
  await page.waitForSelector('.history-calendar-grid');
  check((await page.locator('.cal-has-activity').count()) >= 3, 'calendar does not mark imported training days');
  await page.click('[data-action="history-calendar-day"][data-date="2026-11-04"]');
  await page.waitForSelector('#historyDaySheet.active');
  check((await page.locator('#historyDayBody .activity-history-row').count()) === 2, 'the day sheet did not show both same-day sessions');
  check(/November/.test(await page.locator('#historyDayTitle').textContent()), 'the day sheet does not name its date');
  await page.click('#historyDaySheet [data-action="close-history-day"]');
  await page.waitForFunction(() => !document.getElementById('historyDaySheet')?.classList.contains('active'));
  check(await page.locator('.history-calendar-grid').isVisible(), 'closing the day sheet left the calendar');

  await page.click('[data-action="history-calendar-day"][data-date="2026-11-04"]');
  await page.waitForSelector('#historyDaySheet.active');
  await page.click('#historyDaySheet [data-action="history-day-full"]');
  await page.waitForFunction(() => {
    const input = document.getElementById('historySearchInput');
    return input && document.querySelectorAll('#activitiesContent .activity-history-row').length === 2;
  });
  check((await page.locator('#activitiesContent .activity-history-row').count()) === 2, 'same-day sessions did not both survive the day filter');

  await page.click('[data-action="clear-activity-date"]');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length >= 3);
  await page.click('#activitiesContent .activity-history-row:has-text("Treadmill")');
  await page.waitForSelector('.recap-no-route');
  check((await page.locator('.recap-no-route').textContent()).includes('No GPS route'), 'missing-route copy is not shown');
  check((await page.locator('.activity-detail-source').textContent()).includes('Imported from CSV'), 'detail provenance is missing');

  // Share the session itself, not only a PR. The card is drawn from the same
  // recap the detail shows, so its caption must name this activity.
  const shareActivity = page.locator('.recap-actions [data-action="share-activity"]');
  await shareActivity.click();
  const shareStudio = page.locator('#shareStudio.active');
  await shareStudio.getByRole('button', { name: 'Share PNG', exact: true }).click();
  await page.waitForFunction(() => window.__sharedFiles && window.__sharedFiles.length > 0);
  const shared = await page.evaluate(() => ({
    name: window.__sharedFiles[0].name,
    type: window.__sharedFiles[0].type,
    size: window.__sharedFiles[0].size,
    caption: window.__sharedText,
    title: window.__sharedTitle,
  }));
  check(shared.name === 'openhybrid-workout.png', `shared card has the wrong filename (${shared.name})`);
  check(shared.type === 'image/png', `shared card is not a PNG (${shared.type})`);
  check(shared.size > 1000, 'the shared workout card is empty');
  check(/Treadmill/.test(shared.caption), 'the shared caption lost the session title');
  check(/#openHybrid/.test(shared.caption), 'the shared caption lost the wordmark');
  check(/Treadmill/.test(shared.title), 'the shared card lost its title');
  await page.keyboard.press('Escape');
  await shareStudio.waitFor({ state: 'hidden' });
  check(await shareActivity.evaluate(el => el === document.activeElement), 'Share Studio did not return focus to Share');

  // Repeat a stored strength workout: History closes, a blank one-off copy opens
  // in the cockpit, and the logged sets are not re-completed in the copy.
  await page.keyboard.press('Escape');
  check(await page.locator('#activitiesContent .activity-history-row:has-text("Treadmill")').evaluate((el) => el === document.activeElement
    && document.getElementById('app-root')?.hasAttribute('inert')), 'Escape in a list detail focuses its exact History row and keeps History open');
  await page.fill('#historySearchInput', 'Imported Lower');
  await page.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 1);
  await page.click('#activitiesContent .activity-history-row:has-text("Imported Lower")');
  await page.waitForSelector('.recap-actions');
  check(await page.locator('.activity-repeat').count() === 0, 'the old filled Repeat button is still present');
  check((await page.locator('.recap-actions [data-action="copy-past-workout"]').count()) === 1, 'Repeat is not in the quiet action row');
  check((await page.locator('.recap-actions [data-action="share-activity"]').count()) === 1, 'Share is not in the quiet action row');
  check((await page.locator('.recap-actions [data-action="edit-activity"]').count()) === 1, 'Edit is not in the quiet action row');
  const hierarchy = await page.evaluate(() => {
    const date = document.querySelector('.recap-date');
    const actions = document.querySelector('.recap-actions');
    const tabs = document.querySelector('.recap-tabbar');
    const lifts = document.querySelector('.recap-lift');
    const fold = document.querySelector('.recap-map-fold');
    return {
      dateBeforeActions: !!(date && actions && (date.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING)),
      actionsBeforeTabs: !!(actions && tabs && (actions.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING)),
      liftsBeforeMap: !!(lifts && fold && (lifts.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING)),
      mapClosed: !!fold && fold.open === false,
      mapSvgs: fold?.querySelectorAll('.session-map svg').length || 0,
      summaryHeight: Math.round(fold?.querySelector('summary')?.getBoundingClientRect().height || 0),
    };
  });
  check(hierarchy.dateBeforeActions, 'the action row is not below the date');
  check(hierarchy.actionsBeforeTabs, 'the action row is not above the tabs');
  check(hierarchy.liftsBeforeMap, 'LIFTS does not come before the muscle map');
  check(hierarchy.mapClosed, 'the History muscle map is not collapsed by default');
  check(hierarchy.mapSvgs === 2, `the folded map does not hold both views (${hierarchy.mapSvgs})`);
  check(hierarchy.summaryHeight >= 44, `the map disclosure is ${hierarchy.summaryHeight}px, under 44px`);
  await page.click('.recap-map-fold > summary');
  check(await page.locator('.recap-map-fold .session-map').isVisible(), 'opening the map does not reveal it');
  await page.click('.recap-actions [data-action="copy-past-workout"]');
  await page.waitForSelector('#trainCockpit:not([hidden])');
  const copied = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    const key = s.activeStrengthSessionKey;
    const week = key ? s.weeks?.[key] : null;
    const sets = week?.lifts?.[week?.sessionDay]?.['Back Squat'] || [];
    return {
      kind: week?.sessionKind || '',
      title: week?.sessionTitle || '',
      sets: sets.length,
      done: sets.filter((set) => set && set.c).length,
      historyOpen: document.getElementById('activitiesScreen')?.style.display !== 'none',
    };
  });
  check(copied.kind === 'copy', 'Repeat did not create a copied session');
  check(/Imported Lower/.test(copied.title), 'The copied session lost its source title');
  check(copied.sets === 2, 'The copied session lost its exercises/sets');
  check(copied.done === 0, 'The copied session started with completed sets');
  check(copied.historyOpen === false, 'History stayed open over the repeated workout');


  // ── G3: log a past session, and refuse to double-book by accident ────────
  {
    const g3 = await createBrowserContext(browser, { viewport: { width: 390, height: 844 } });
    await g3.addInitScript((seed) => localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(seed)), state);
    const p = await g3.newPage();
    const g3Errors = [];
    p.on('pageerror', (error) => g3Errors.push(error.message));
    await p.goto(BASE, { waitUntil: 'networkidle' });
    await openHistoryFromHome(p);
    await p.click('[data-action="log-past-session"]');
    await p.waitForSelector('.cmodal-overlay input[data-cm="input"]', { timeout: 3000 });
    await p.fill('.cmodal-overlay input[data-cm="input"]', '2026-11-10');
    await p.click('.cmodal-overlay [data-cm="ok"]');
    await p.waitForSelector('#view-workout.active .cockpit-ex-name', { timeout: 8000 }).catch(() => {});
    const past = await p.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const key = s.activeStrengthSessionKey;
      const week = s.weeks?.[key];
      return {
        key,
        date: week?.dates?.[week.sessionDay] || '',
        title: week?.sessionTitle || '',
        programId: week ? week.programId : 'missing',
        activeWeekDates: s.weeks?.['1']?.dates || {},
        historyOpen: document.getElementById('activitiesScreen')?.style.display !== 'none',
      };
    });
    check(past.key?.startsWith('session:'), `a past session creates a one-off week (${past.key})`);
    check(past.date === '2026-11-10', `the session keeps the chosen date (${past.date})`);
    check(past.title === 'Logged session', `the session is labelled honestly (${past.title})`);
    check(past.programId === null, 'the one-off is not a program session');
    check(Object.keys(past.activeWeekDates).length === 0, `the active program week is untouched (${JSON.stringify(past.activeWeekDates)})`);
    check(past.historyOpen === false, 'History closes when the session opens');
    check(g3Errors.length === 0, `past session: page errors (${g3Errors.join('; ') || 'none'})`);
    await g3.close();
  }
  {
    // An occupied day offers Keep both / Cancel, and Cancel changes nothing.
    const g3 = await createBrowserContext(browser, { viewport: { width: 390, height: 844 } });
    await g3.addInitScript((seed) => localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(seed)), state);
    const p = await g3.newPage();
    await p.goto(BASE, { waitUntil: 'networkidle' });
    await openHistoryFromHome(p);
    const before = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks || {}).filter((key) => key.startsWith('session:')).length);
    await p.click('[data-action="log-past-session"]');
    await p.waitForSelector('.cmodal-overlay input[data-cm="input"]', { timeout: 3000 });
    await p.fill('.cmodal-overlay input[data-cm="input"]', '2026-11-16');
    await p.click('.cmodal-overlay [data-cm="ok"]');
    const conflict = await p.waitForFunction(
      () => /already logged on/i.test(document.querySelector('.cmodal-overlay')?.textContent || ''),
      null,
      { timeout: 4000 },
    ).then(() => true).catch(() => false);
    check(conflict, 'an occupied day asks before adding a second session');
    if (conflict) {
      const text = await p.textContent('.cmodal-overlay');
      check(/already logged on/.test(text || '') && /Keep both/.test(text || ''), 'the collision copy names the day and the choice');
      await p.click('.cmodal-overlay [data-cm="cancel"]');
      await p.waitForTimeout(300);
      const after = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks || {}).filter((key) => key.startsWith('session:')).length);
      check(after === before, `Cancel creates no session (${before} -> ${after})`);
      check(await p.isVisible('#activitiesScreen'), 'Cancel leaves the athlete in History');
    }
    await g3.close();
  }

  // ── 320px: the chevron, title and ••• share one row; metrics separate ────
  {
    const small = await createBrowserContext(browser, { viewport: { width: 320, height: 844 } });
    await small.addInitScript((seed) => localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(seed)), state);
    const p = await small.newPage();
    const smallErrors = [];
    p.on('pageerror', (error) => smallErrors.push(error.message));
    await p.goto(BASE, { waitUntil: 'networkidle' });
    await openHistoryFromHome(p);
    await p.waitForSelector('.activity-history-row');
    const list = await p.evaluate(() => {
      const back = document.getElementById('activitiesBack')?.getBoundingClientRect();
      const title = document.getElementById('activitiesTitle')?.getBoundingClientRect();
      const toggle = document.querySelector('.history-view-toggle')?.getBoundingClientRect();
      const hero = document.querySelector('.activity-history-hero')?.getBoundingClientRect();
      return {
        back: { w: back?.width || 0, h: back?.height || 0, right: back?.right || 0 },
        titleLeft: title?.left || 0,
        titleRight: title?.right || 0,
        toggleRight: toggle?.right || 0,
        heroRight: hero?.right || 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    check(list.back.w === 44 && list.back.h === 44, `320 back control is ${list.back.w}×${list.back.h}`);
    check(list.back.right <= list.titleLeft + 1, '320 back control overlaps the title');
    check(list.toggleRight <= list.heroRight + 1, '320 view toggle escapes the hero card');
    check(!list.overflow, '320 History has horizontal page overflow');
    // The separator is a CSS ::before (the same spans stack vertically at 390,
    // where a leading dot would be noise), so read the rendered pseudo-element.
    const metrics = p.locator('.activity-history-row:has-text("Push A") .activity-history-metrics');
    const metricCount = await metrics.locator('span').count();
    const separators = await metrics.locator('span').evaluateAll((spans) => spans.slice(1)
      .map((span) => getComputedStyle(span, '::before').content));
    check(metricCount >= 2, '320 row lost its metrics');
    check(separators.every((content) => content.includes('·')), `320 metrics are not separated (${separators.join(' ')})`);

    await p.click('.activity-history-row:has-text("Push A")');
    await p.waitForSelector('.recap-actions');
    const detail = await p.evaluate(() => {
      const barTitle = document.getElementById('activitiesTitle')?.getBoundingClientRect();
      const menu = document.querySelector('#activitiesHeaderActions .activity-menu-btn')?.getBoundingClientRect();
      const contentTitle = document.querySelector('.recap-title')?.getBoundingClientRect();
      const actions = [...document.querySelectorAll('.recap-actions button')];
      const lifts = document.querySelector('.recap-lift');
      const fold = document.querySelector('.recap-map-fold');
      return {
        barTitleText: document.getElementById('activitiesTitle')?.textContent || '',
        barTitleRight: barTitle?.right || 0,
        barTitleHeight: barTitle?.height || 0,
        menuLeft: menu?.left || innerWidth,
        contentTitleText: document.querySelector('.recap-title')?.textContent || '',
        contentTitleRight: contentTitle?.right || 0,
        actionHeights: actions.map((button) => Math.round(button.getBoundingClientRect().height)),
        actionsRight: Math.max(0, ...actions.map((button) => button.getBoundingClientRect().right)),
        liftsBeforeMap: !!(lifts && fold && (lifts.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING)),
        mapClosed: !!fold && fold.open === false,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    check(detail.barTitleText === 'History', `320 bar is not the destination name (${detail.barTitleText})`);
    check(detail.barTitleRight <= detail.menuLeft + 1, '320 bar title runs under the menu');
    check(detail.barTitleHeight <= 24, `320 bar title grew to ${detail.barTitleHeight}px`);
    check(/Push A/.test(detail.contentTitleText), '320 detail lost the session title');
    check(detail.contentTitleRight <= 320, `320 session title escapes the viewport (${detail.contentTitleRight})`);
    check(detail.actionHeights.every((height) => height >= 44), `320 action row has a target under 44px (${detail.actionHeights.join(', ')})`);
    check(detail.actionsRight <= 320, `320 action row escapes the viewport (${detail.actionsRight})`);
    check(detail.liftsBeforeMap && detail.mapClosed, '320 LIFTS/map order is wrong');
    check(!detail.overflow, '320 History detail has horizontal page overflow');

    // A long imported name lives in the content, not in the sticky bar.
    await p.click('#activitiesBack');
    await p.waitForSelector('.activity-history-row');
    await p.click('.activity-history-row:has-text("Treadmill")');
    await p.waitForSelector('.recap-title');
    const longTitle = await p.evaluate(() => {
      const bar = document.getElementById('activitiesTitle')?.getBoundingClientRect();
      const content = document.querySelector('.recap-title')?.getBoundingClientRect();
      return {
        barHeight: bar?.height || 0,
        contentText: document.querySelector('.recap-title')?.textContent || '',
        contentRight: content?.right || 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    check(/Treadmill threshold/.test(longTitle.contentText), '320 long session title is missing from the content');
    check(longTitle.barHeight <= 24, `320 long title grew the sticky bar to ${longTitle.barHeight}px`);
    check(longTitle.contentRight <= 320 && !longTitle.overflow, '320 long session title overflows');
    check(smallErrors.length === 0, `320 page errors: ${smallErrors.join(' | ')}`);
    await small.close();
  }

  // ── 200% text: the hero wraps instead of clipping; the detail still fits ──
  {
    const zoom = await createBrowserContext(browser, { viewport: { width: 390, height: 844 } });
    await zoom.addInitScript((seed) => localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(seed)), state);
    const p = await zoom.newPage();
    const zoomErrors = [];
    p.on('pageerror', (error) => zoomErrors.push(error.message));
    await p.goto(BASE, { waitUntil: 'networkidle' });
    await openHistoryFromHome(p);
    await p.waitForSelector('.activity-history-row');
    await p.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await p.waitForTimeout(300);
    const hero = await p.evaluate(() => {
      const toggle = document.querySelector('.history-view-toggle')?.getBoundingClientRect();
      const hero = document.querySelector('.activity-history-hero')?.getBoundingClientRect();
      const search = document.getElementById('historySearchInput');
      const searchStyle = search ? getComputedStyle(search) : null;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (context && searchStyle) context.font = searchStyle.font;
      const placeholderWidth = context && search ? context.measureText(search.placeholder).width : Infinity;
      return {
        toggleRight: toggle?.right || 0,
        heroRight: hero?.right || 0,
        placeholder: search?.placeholder || '',
        placeholderWidth,
        searchWidth: search?.clientWidth || 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    check(hero.toggleRight <= hero.heroRight + 1, '200% view toggle escapes the hero card');
    check(hero.placeholder === 'Search history', '200% History uses the shortened search hint');
    check(hero.placeholderWidth < hero.searchWidth, `200% search hint does not fit (${hero.placeholderWidth.toFixed(1)}px in ${hero.searchWidth}px)`);
    check(!hero.overflow, '200% History has horizontal page overflow');
    await p.click('.activity-history-row:has-text("Push A")');
    await p.waitForSelector('.recap-actions');
    const detail = await p.evaluate(() => {
      const barTitle = document.getElementById('activitiesTitle')?.getBoundingClientRect();
      const menu = document.querySelector('#activitiesHeaderActions .activity-menu-btn')?.getBoundingClientRect();
      const contentTitle = document.querySelector('.recap-title')?.getBoundingClientRect();
      const actions = [...document.querySelectorAll('.recap-actions button')];
      return {
        barTitleRight: barTitle?.right || 0,
        barTitleHeight: barTitle?.height || 0,
        menuLeft: menu?.left || innerWidth,
        contentTitleRight: contentTitle?.right || 0,
        actionsRight: Math.max(0, ...actions.map((button) => button.getBoundingClientRect().right)),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    check(detail.barTitleRight <= detail.menuLeft + 1, '200% bar title runs under the menu');
    check(detail.barTitleHeight <= 44, `200% bar title grew to ${detail.barTitleHeight}px`);
    check(detail.contentTitleRight <= 390, `200% session title escapes the viewport (${detail.contentTitleRight})`);
    check(detail.actionsRight <= 390, `200% action row escapes the viewport (${detail.actionsRight})`);
    check(!detail.overflow, '200% History detail has horizontal page overflow');
    await p.click('#activitiesBack');
    await p.waitForSelector('.activity-history-row');
    await p.click('.activity-history-row:has-text("Treadmill")');
    await p.waitForSelector('.recap-title');
    const longTitle = await p.evaluate(() => {
      const bar = document.getElementById('activitiesTitle')?.getBoundingClientRect();
      const content = document.querySelector('.recap-title')?.getBoundingClientRect();
      return {
        barHeight: bar?.height || 0,
        contentRight: content?.right || 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    check(longTitle.barHeight <= 44, `200% long title grew the sticky bar to ${longTitle.barHeight}px`);
    check(longTitle.contentRight <= 390 && !longTitle.overflow, '200% long session title overflows');
    check(zoomErrors.length === 0, `200% page errors: ${zoomErrors.join(' | ')}`);
    await zoom.close();
  }

  // ── V1-HISTORY-DOM: large histories paginate instead of dumping every row ──
  {
    const largeState = JSON.parse(JSON.stringify(state));
    largeState.weeks = { '1': state.weeks['1'] };
    for (let index = 0; index < 150; index += 1) {
      const date = new Date(Date.UTC(2026, 9, 1) - index * 86400000).toISOString().slice(0, 10);
      const title = `Bulk Session ${String(index).padStart(3, '0')}`;
      largeState.weeks[`arch:import:bulk:${index}`] = {
        activationId: 'imported', programId: 'imported', sessionId: `bulk_${index}`,
        sessionTitle: title, source: 'csv-import',
        dates: { mon: date },
        lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
        sessionStatus: { mon: 'finished' }, gymStats: { mon: { time: '30:00' } },
        runs: {}, runSessions: {}, notes: {}, gymRpe: {},
      };
    }
    const large = await createBrowserContext(browser, { viewport: { width: 390, height: 844 } });
    await large.addInitScript((seed) => {
      if (!localStorage.getItem('hybrid_engine_v2_state')) {
        localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(seed));
      }
      const origSetItem = Storage.prototype.setItem;
      window.__histFailWrites = false;
      Storage.prototype.setItem = function setItem(key, value) {
        if (window.__histFailWrites && key === 'hybrid_engine_v2_state') {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        return origSetItem.call(this, key, value);
      };
    }, largeState);
    const p = await large.newPage();
    const largeErrors = [];
    p.on('pageerror', (error) => largeErrors.push(error.message));
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof window._hybridGetProgram === 'function'
      && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
    const openStart = Date.now();
    await p.locator('#view-home [data-action="open-activities"]').click();
    await p.waitForSelector('#activitiesScreen .activity-history-row', { timeout: 10000 });
    const openMs = Date.now() - openStart;
    const firstPage = await p.evaluate(() => {
      const rows = document.querySelectorAll('#activitiesContent .activity-history-row').length;
      const more = document.querySelector('[data-action="history-show-more"]');
      const hero = document.querySelector('.activity-history-hero p')?.textContent?.trim() || '';
      return {
        rows,
        domNodes: document.getElementsByTagName('*').length,
        total: Number((hero.match(/^([\d,]+)\s+activities?/) || [])[1]?.replace(/,/g, '') || 0),
        moreLabel: more?.textContent?.trim() || '',
        moreAria: more?.getAttribute('aria-label') || '',
        moreCount: document.querySelector('.activity-history-more__count')?.textContent?.trim() || '',
        firstTitle: document.querySelector('.activity-history-title')?.textContent?.trim() || '',
      };
    });
    check(firstPage.total === 150, `large History reports its full count (${firstPage.total})`);
    check(firstPage.rows === 60, `large History renders only one bounded page of rows (${firstPage.rows})`);
    check(firstPage.domNodes < 8000, `large History DOM stays bounded (${firstPage.domNodes} nodes)`);
    check(firstPage.moreCount === 'Showing 60 of 150 activities', `large History states its visible slice (${firstPage.moreCount})`);
    check(/Show 60 more/.test(firstPage.moreLabel) && /90 remaining/.test(firstPage.moreAria),
      `large History offers the next page with remaining-count label (${firstPage.moreLabel} / ${firstPage.moreAria})`);
    console.log(`  large History: ${firstPage.total} total, ${firstPage.rows} rows, ${firstPage.domNodes} nodes, open ${openMs}ms`);

    // Search operates over every activity, including rows beyond the first page.
    await p.fill('#historySearchInput', 'Bulk Session 149');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 1);
    check(((await p.locator('.activity-history-title').textContent()) || '').includes('Bulk Session 149'),
      'search reaches the oldest activity before any page is loaded');
    await p.fill('#historySearchInput', '');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 60);

    // Calendar still uses the full filtered history; switching back resets the page.
    await p.click('[data-action="set-history-view"][data-view="calendar"]');
    await p.waitForSelector('.history-calendar-grid');
    check((await p.locator('.history-calendar-head strong').textContent())?.trim().length > 0,
      'calendar renders the latest activity month from the full history');
    await p.click('[data-action="set-history-view"][data-view="list"]');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 60);

    // Every remaining row is reachable page by page; focus moves to the new batch.
    await p.click('[data-action="history-show-more"]');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 120);
    const secondPage = await p.evaluate(() => ({
      label: document.querySelector('[data-action="history-show-more"]')?.textContent?.trim() || '',
      count: document.querySelector('.activity-history-more__count')?.textContent?.trim() || '',
      focusedMore: document.activeElement?.getAttribute?.('data-action') === 'history-show-more',
      scrollTop: document.getElementById('activitiesScreen')?.scrollTop || 0,
    }));
    check(secondPage.label === 'Show 30 more' && /Showing 120 of 150/.test(secondPage.count),
      `second page reports the final batch (${secondPage.label} / ${secondPage.count})`);
    check(secondPage.focusedMore, 'loading more keeps focus on the Show more control');
    await p.click('[data-action="history-show-more"]');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 150);
    const allRows = await p.evaluate(() => ({
      rows: document.querySelectorAll('#activitiesContent .activity-history-row').length,
      more: !!document.querySelector('[data-action="history-show-more"]'),
      oldest: [...document.querySelectorAll('.activity-history-title')].some((node) => (node.textContent || '').includes('Bulk Session 149')),
      focusedRow: document.activeElement?.classList?.contains('activity-history-row') || false,
    }));
    check(allRows.rows === 150 && allRows.oldest, 'every large-history activity is reachable through Show more');
    check(!allRows.more, 'Show more disappears once every row is rendered');
    check(allRows.focusedRow, 'loading the final page moves focus to the first newly revealed row');

    // Type filter operates over all 150 records and resets the bounded page.
    await p.selectOption('#historyTypeFilter', 'strength');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 60);
    check(/15[0-9] activities?/.test(await p.locator('.activity-history-hero p').innerText()),
      'activity type filter retains the full matching count while paginating');
    await p.selectOption('#historyTypeFilter', 'all');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 60);

    // ── Combined M1/M2: historical edits beyond page one through split storage ─
    await p.fill('#historySearchInput', 'Bulk Session 149');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 1);
    await p.click('#activitiesContent .activity-history-row');
    await p.waitForSelector('.activity-detail-shell');
    await p.click('.recap-actions [data-action="edit-activity"]');
    await p.waitForSelector('#editSavedSheet.active');
    await p.fill('#editSavedNotes', 'Edited beyond the first page');
    await p.evaluate(() => { window.__histFailWrites = true; });
    await p.click('#editSavedSheet [data-action="save-edit-saved"]');
    await p.waitForFunction(() => /device storage is full/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 10000 });
    await p.waitForTimeout(300);
    const failedHistoricalEdit = await p.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      const root = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const loaded = await split.readSplitSnapshotState(root);
      const noteOf = (week) => week?.notes?.mon || Object.values(week?.notes || {})[0] || '';
      return {
        sheetOpen: !!document.getElementById('editSavedSheet')?.classList.contains('active'),
        input: /** @type {HTMLTextAreaElement|null} */ (document.getElementById('editSavedNotes'))?.value || '',
        liveNote: noteOf(stateMod.appState.weeks?.['arch:import:bulk:149']),
        sliceNote: loaded?.ok ? noteOf(loaded.state.weeks?.['arch:import:bulk:149']) : 'read-failed',
        splitCompact: root.storageSplitVersion === 1
          && !Object.keys(root.weeks || {}).some((key) => key.startsWith('arch:')),
        toast: document.getElementById('sysToast')?.innerText || '',
      };
    });
    await p.evaluate(() => { window.__histFailWrites = false; });
    check(failedHistoricalEdit.sheetOpen && failedHistoricalEdit.input === 'Edited beyond the first page',
      'failed historical edit keeps the explicit draft sheet open for retry');
    check(failedHistoricalEdit.liveNote !== 'Edited beyond the first page'
      && failedHistoricalEdit.sliceNote !== 'Edited beyond the first page',
    `failed historical edit rolls back live and archived slice work (${failedHistoricalEdit.liveNote} / ${failedHistoricalEdit.sliceNote})`);
    check(failedHistoricalEdit.splitCompact, 'historical edit keeps archived weeks extracted from the compact root');
    await p.click('#editSavedSheet [data-action="save-edit-saved"]');
    await p.waitForFunction(() => !document.getElementById('editSavedSheet')?.classList.contains('active'), null, { timeout: 10000 });
    await p.waitForTimeout(200);
    const savedHistoricalEdit = await p.evaluate(async () => {
      const split = await import('/js/state/split-storage.js');
      const root = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const loaded = await split.readSplitSnapshotState(root);
      const week = loaded?.ok ? loaded.state.weeks?.['arch:import:bulk:149'] : null;
      const noteOf = (w) => w?.notes?.mon || Object.values(w?.notes || {})[0] || '';
      return { ok: loaded?.ok, note: noteOf(week), splitCompact: root.storageSplitVersion === 1 };
    });
    check(savedHistoricalEdit.ok && savedHistoricalEdit.note === 'Edited beyond the first page',
      'retrying a historical edit persists into the split archived-week slice');

    // Rename an imported/archived activity beyond page one.
    await p.click('.activity-detail-shell [data-action="rename-activity"]');
    await p.waitForSelector('.activity-rename-dialog');
    await p.fill('[data-rename-input]', 'Renamed archived bulk');
    await p.click('[data-rename-save]');
    await p.waitForSelector('.activity-rename-dialog', { state: 'detached' });
    await p.waitForTimeout(200);
    const renamedStored = await p.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const titles = Object.values(stateMod.appState.activityTitles || {}).map((entry) => entry?.title || '');
      return { titles };
    });
    check(renamedStored.titles.includes('Renamed archived bulk'),
      'renaming an archived imported activity persists its custom title');

    // Reload, then search the renamed archived activity and navigate its calendar.
    await p.reload({ waitUntil: 'load' });
    await p.waitForFunction(() => typeof window._hybridGetProgram === 'function'
      && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
    await p.locator('#view-home [data-action="open-activities"]').click();
    await p.waitForSelector('#activitiesScreen .activity-history-row');
    check(await p.locator('#activitiesContent .activity-history-row').count() === 60,
      'reload keeps large History paginated from split archived slices');
    await p.fill('#historySearchInput', 'Renamed archived bulk');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 1);
    check(((await p.locator('.activity-history-title').textContent()) || '').includes('Renamed archived bulk'),
      'search finds the renamed archived activity after reload');
    await p.fill('#historySearchInput', '');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 60);
    await p.click('[data-action="set-history-view"][data-view="calendar"]');
    await p.waitForSelector('.history-calendar-grid');
    const calHeadBefore = (await p.locator('.history-calendar-head strong').textContent())?.trim() || '';
    await p.click('[data-action="history-calendar-prev"]');
    await p.waitForTimeout(200);
    const calState = await p.evaluate(() => ({
      head: document.querySelector('.history-calendar-head strong')?.textContent?.trim() || '',
      hasActivity: document.querySelectorAll('.history-calendar-grid .cal-has-activity').length,
    }));
    check(calHeadBefore.length > 0 && calState.head.length > 0 && calState.head !== calHeadBefore,
      `calendar navigates across archived-history months (${calHeadBefore} → ${calState.head})`);
    check(calState.hasActivity > 0, 'archived calendar month still marks historical training days');
    await p.click('[data-action="set-history-view"][data-view="list"]');
    await p.waitForFunction(() => document.querySelectorAll('#activitiesContent .activity-history-row').length === 60);

    // 200% text keeps the Show more control reachable without overflow.
    await p.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await p.waitForTimeout(250);
    const zoomed = await p.evaluate(() => {
      const more = document.querySelector('[data-action="history-show-more"]')?.getBoundingClientRect();
      return {
        buttonHeight: more?.height || 0,
        buttonRight: more?.right || 0,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    check(zoomed.buttonHeight >= 44, `200% Show more control is under 44px (${zoomed.buttonHeight})`);
    check(zoomed.buttonRight <= 390 + 1 && zoomed.overflow <= 1,
      `large History Show more overflows at 200% (right=${zoomed.buttonRight}, overflow=${zoomed.overflow})`);
    check(largeErrors.length === 0, `large History page errors: ${largeErrors.join(' | ')}`);
    await large.close();
  }

  check(errors.length === 0, `page errors: ${errors.join(' | ')}`);
  if (failures.length) {
    console.error('History browser check failed:');
    for (const failure of failures) console.error(` - ${failure}`);
    process.exitCode = 1;
  } else {
    console.log('History browser check passed.');
  }
} finally {
  await browser.close();
  server.close();
}
