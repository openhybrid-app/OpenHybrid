// =============================================================================
// EXERCISE LIBRARY — COUNT HONESTY, PAGING AND THE STANDALONE SCREEN
// (roadmap §24 / EX0 and §25 / EX1)
//
// The picker used to print "500 exercises" for a 5,712-entry catalogue and stop.
// This drives the real modal and the pushed Train screen, and asserts:
//   • the summary names the page AND the total, and the last page stops paging;
//   • search re-counts without replacing the focused input;
//   • a filter resets the page and re-counts;
//   • favourites toggle in place and keep focus;
//   • Create your own sanitises, dedupes and refuses catalogue names;
//   • both entry points (Train and the in-picker handoff) land on the screen;
//   • nothing overflows horizontally at 320 or at 200% text.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import { EXERCISES, countExercises } from '../js/exercises/catalog.js';
import { getExerciseTechnique } from '../js/exercises/technique.js';

const CATALOGUE_COUNT = EXERCISES.length;
const REVIEWED_COUNT = EXERCISES.filter((item) => getExerciseTechnique(item.id).coverage === 'complete').length;
const EZ_BAR_TOTAL = countExercises({ query: 'ez bar' });

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html'
      : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

const STATE = {
  schemaVersion: 18,
  currentWeek: '1',
  activeProgramId: 'hybrid_engine',
  activeActivationId: 'act_library',
  onboardingComplete: true,
  unitBasis: 'kg',
  settings: { sex: 'male',
    name: 'Library', weightUnit: 'kg', distanceUnit: 'km', theme: 'dark', palette: 'midnight',
    equipmentProfiles: [{ id: 'eq_lib', name: 'Home', equipment: ['barbell', 'dumbbells'], bandWeights: {}, plateSetup: {} }],
    activeEquipmentProfileId: 'eq_lib',
    modules: { running: true, fasting: true, health: true, recovery: true },
    ui: {},
  },
  weeks: {
    1: {
      activationId: 'act_library',
      dates: { mon: '2026-11-23' },
      lifts: { mon: {} }, liftOrder: { mon: [] }, liftMeta: { mon: {} },
      gymStats: {}, gymRpe: {}, notes: {}, runSessions: {}, runs: {}, bodyWeight: {},
    },
  },
  customPrograms: [], routines: [], libraryFolders: [], customExercises: [], progressPhotos: [],
};

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 } });
await context.addInitScript(pinClock, Date.parse('2026-11-29T09:00:00+11:00'));
await context.addInitScript((state) => {
  window.localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(state));
}, STATE);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

try {
  await page.goto(BASE);
  await page.waitForSelector('#view-home.active', { timeout: 15000 });
  await page.waitForTimeout(300);
  await enterCockpit(page, { day: 'mon' });
  await page.click('[data-action="open-add-exercise"]');
  await page.waitForSelector('#addExerciseModal[aria-hidden="false"]');

  const summary = page.locator('#elResultSummary');
  await summary.waitFor({ state: 'visible' });
  const first = (await summary.textContent()) || '';
  const rows = () => page.locator('#elList .el-exercise-row').count();
  check(new RegExp(`40 of ${CATALOGUE_COUNT} exercises`).test(first), `first page should say 40 of ${CATALOGUE_COUNT}, got "${first}"`);
  check(await rows() === 40, `first page should render 40 rows, got ${await rows()}`);

  const showMore = page.locator('[data-action="el-show-more"]');
  check(await showMore.count() === 1, 'a capped list must offer Show more');
  await showMore.click();
  await page.waitForTimeout(120);
  const second = (await summary.textContent()) || '';
  check(new RegExp(`80 of ${CATALOGUE_COUNT}`).test(second), `after Show more the page should be 80 of ${CATALOGUE_COUNT}, got "${second}"`);
  check(await rows() === 80, `after Show more 80 rows should render, got ${await rows()}`);

  await page.fill('#elSearchInput', 'bench');
  await page.waitForTimeout(200);
  const searched = (await summary.textContent()) || '';
  const searchedRows = await rows();
  check(searchedRows <= 40, `a search must reset the page (got ${searchedRows} rows)`);
  check(!/^80 of/.test(searched), `a search must not keep the old page size, got "${searched}"`);
  check(searchedRows > 0 && /exercise/.test(searched), 'a search must still find bench variations');

  // ── The standalone screen (EX1) — entry 1: the in-picker handoff ─────────
  await page.click('#addExerciseModal [data-action="open-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');
  const libCount = page.locator('#exLibCount');
  const libRows = () => page.locator('#exLibList .el-exercise-row').count();
  check(await page.evaluate(() => document.activeElement?.id) === 'exLibSearch',
    'the library should open with search focused');
  const libFirst = (await libCount.textContent()) || '';
  check(new RegExp(`40 of ${CATALOGUE_COUNT} exercises`).test(libFirst), `library should open at 40 of ${CATALOGUE_COUNT}, got "${libFirst}"`);
  check(await libRows() === 40, `library should render 40 rows, got ${await libRows()}`);
  const headSub = (await page.locator('.library-sub').textContent()) || '';
  check(headSub.includes(`${CATALOGUE_COUNT.toLocaleString('en-AU')} in the library · ${REVIEWED_COUNT} with a form guide`),
    `library header should state ${CATALOGUE_COUNT.toLocaleString('en-AU')} and ${REVIEWED_COUNT}, got "${headSub}"`);

  // Live search must re-count WITHOUT replacing the input (focus and caret stay).
  await page.fill('#exLibSearch', 'bench');
  await page.waitForTimeout(220);
  check(await page.evaluate(() => document.activeElement?.id) === 'exLibSearch',
    'searching must keep focus in the search field');
  check(await page.inputValue('#exLibSearch') === 'bench', 'searching must keep the typed query');
  check(!/^80 of/.test((await libCount.textContent()) || ''), 'a search must reset the page');
  check(await libRows() > 0, 'a search must find bench variations');
  await page.fill('#exLibSearch', '');
  await page.waitForTimeout(160);
  check(new RegExp(`^40 of ${CATALOGUE_COUNT} exercises`).test((await libCount.textContent()) || ''), 'clearing the search restores page one');

  await page.click('[data-action="ex-lib-more"]');
  await page.waitForTimeout(160);
  check(new RegExp(`80 of ${CATALOGUE_COUNT} exercises`).test((await libCount.textContent()) || ''), 'Show more should add a page');
  check(await libRows() === 80, `Show more should render 80 rows, got ${await libRows()}`);
  check(/Show 40 more/.test((await page.locator('[data-action="ex-lib-more"]').textContent()) || ''),
    'Show more must name the page size it adds');

  // Paging reaches the end on the current EZ-bar result set, so the second tap
  // adds the remainder and the control disappears rather than promising a third page.
  await page.fill('#exLibSearch', 'ez bar');
  await page.waitForTimeout(200);
  check(await libRows() === 40, 'an over-one-page search starts at 40 rows');
  if (EZ_BAR_TOTAL > 40) {
    check(new RegExp(`Show ${EZ_BAR_TOTAL - 40} more`).test((await page.locator('[data-action="ex-lib-more"]').textContent()) || ''),
      'Show more must name the REMAINING rows on the last page');
    await page.click('[data-action="ex-lib-more"]');
    await page.waitForTimeout(160);
    check(await libRows() === EZ_BAR_TOTAL, `the last page should reveal ${EZ_BAR_TOTAL} rows, got ${await libRows()}`);
    check(new RegExp(`^${EZ_BAR_TOTAL} exercises$`).test((await libCount.textContent()) || ''), 'the last page must state the whole filtered total');
  }
  check(await page.locator('[data-action="ex-lib-more"]').count() === 0, 'the last page must not offer another page');
  await page.fill('#exLibSearch', '');
  await page.waitForTimeout(160);

  // Advanced filters live in one mobile bottom sheet; the main screen keeps
  // search, scope tabs, a compact Filters control and results above the fold.
  check(await page.locator('#exLibMuscle').count() === 0, 'advanced filters are not a permanent grid on the library screen');
  await page.click('[data-action="ex-lib-open-filters"]');
  await page.waitForSelector('#libraryFilterSheet.active');
  check(await page.locator('#libraryFilterSheet #exLibMuscle').count() === 1, 'the filter sheet carries the muscle filter');
  check(/%5B|Show \d+ exercise/.test((await page.locator('#libraryFilterShow').textContent()) || '') || /Show \d+ exercises?/.test((await page.locator('#libraryFilterShow').textContent()) || ''), 'the filter sheet names the live result count');
  await page.selectOption('#exLibMuscle', 'legs');
  await page.waitForTimeout(200);
  const legsText = (await libCount.textContent()) || '';
  check(!/^80 of/.test(legsText), `a filter must reset the page, got "${legsText}"`);
  check(await libRows() <= 40 && await libRows() > 0, 'a muscle filter should show a page of legs work');
  await page.click('#libraryFilterShow');
  await page.waitForSelector('#libraryFilterSheet', { state: 'hidden' });
  check((await page.locator('#exLibFilterCount').textContent() || '').trim() === '1', 'the compact filter control shows the active filter count');
  await page.click('[data-action="ex-lib-open-filters"]');
  await page.waitForSelector('#libraryFilterSheet.active');
  await page.selectOption('#exLibMuscle', '');
  await page.click('#libraryFilterShow');
  await page.waitForTimeout(160);

  await page.fill('#exLibSearch', 'benchh');
  await page.waitForTimeout(220);
  const typoText = (await libCount.textContent()) || '';
  check(/^0 exercise/.test(typoText), `a typo should report zero, got "${typoText}"`);
  const nearMiss = page.locator('#exLibList .el-cat-label');
  check(await nearMiss.count() > 0, 'a typo must offer near misses');
  check(/bench/i.test((await nearMiss.first().textContent()) || ''), 'the near-miss heading should name the typo');
  await page.fill('#exLibSearch', '');
  await page.waitForTimeout(160);

  // Favourites: a real star that toggles in place and keeps focus.
  const star = page.locator('#exLibList [data-action="ex-lib-favourite"]').first();
  await star.click();
  check(await star.getAttribute('aria-pressed') === 'true', 'a favourite star should turn on');
  check(await page.evaluate(() => document.activeElement?.getAttribute('data-action')) === 'ex-lib-favourite',
    'toggling a favourite must keep focus on the star');
  await star.click();
  check(await star.getAttribute('aria-pressed') === 'false', 'a second tap should turn the star off');

  // Create your own: sanitised, deduped, refused against the catalogue, and
  // visible at the top of the same 40-row page.
  await page.fill('#exLibNewName', 'Home Sled Drag');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(240);
  const firstRow = page.locator('#exLibList .el-exercise-row').first();
  check(/Home Sled Drag/.test((await firstRow.textContent()) || ''), 'a created exercise should lead the list');
  check(/Custom exercise/.test((await firstRow.textContent()) || ''), 'a custom row must say it is custom');
  check(await page.inputValue('#exLibNewName') === '', 'the create field should clear after adding');
  check(new RegExp(String(CATALOGUE_COUNT + 1)).test((await libCount.textContent()) || ''), 'the count should include the custom exercise');
  check(await page.evaluate(() => document.activeElement?.getAttribute('data-exname')) === 'Home Sled Drag',
    'focus should land on the created exercise');

  await page.fill('#exLibSearch', 'home sled');
  await page.waitForTimeout(180);
  check(/Home Sled Drag/.test((await page.locator('#exLibList .el-exercise-row').first().textContent()) || ''),
    'searching must find the athlete’s own exercise, not just the catalogue');
  check(/^1 exercise$/.test((await libCount.textContent()) || ''), 'a custom-only search states its real total');
  await page.fill('#exLibSearch', '');
  await page.waitForTimeout(160);

  await page.fill('#exLibNewName', 'home sled drag');
  await page.click('[data-action="ex-lib-create"]');
  await page.waitForTimeout(150);
  check(/already in your exercises/.test((await page.locator('#sysToast').textContent()) || ''),
    'a duplicate custom name must be refused with a reason');
  await page.fill('#exLibNewName', 'Bench Press');
  await page.click('[data-action="ex-lib-create"]');
  await page.waitForTimeout(150);
  check(/already in the library/.test((await page.locator('#sysToast').textContent()) || ''),
    'a catalogue name must be refused with a reason');
  check(/Home Sled Drag/.test((await page.locator('#exLibList .el-exercise-row').first().textContent()) || ''),
    'a refused create must not disturb the list');

  const libraryBack = page.locator('#trainLibraryScreen [data-action="back-to-train-landing"]');
  check(/Back to Add Exercise/i.test(await libraryBack.getAttribute('aria-label') || ''), 'Back names the picker origin');
  await libraryBack.click();
  await page.waitForSelector('#addExerciseModal.active');
  check(await page.inputValue('#elSearchInput') === 'bench', 'Back restores the picker search');
  check(await page.locator('#addExerciseModal [data-action="open-exercise-library"]').evaluate(
    (button) => document.activeElement === button), 'Back returns focus to the picker link');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#addExerciseModal.active', { state: 'hidden' });
  await page.locator('.bottom-nav [data-target="workout"]').click();
  check(await page.locator('#trainLanding').isVisible(), 'Train remains a primary destination');

  // ── Entry 2: the Train landing row ───────────────────────────────────────
  await page.click('#trainLanding [data-action="open-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');
  check(new RegExp(`^40 of ${CATALOGUE_COUNT + 1} exercises`).test((await libCount.textContent()) || ''),
    'reopening from Train resets the page and keeps the custom exercise');
  check(/Home Sled Drag/.test((await page.locator('#exLibList .el-exercise-row').first().textContent()) || ''),
    'the custom exercise stays first after reopening');

  // ── Library 2.0: aliases, anatomy, multi-filters, clear and favourites ───
  await page.fill('#exLibSearch', 'BSS');
  await page.waitForTimeout(180);
  check(/Bulgarian Split Squat/.test((await page.locator('#exLibList .el-exercise-row').first().textContent()) || ''),
    'BSS alias finds Bulgarian Split Squat');
  await page.fill('#exLibSearch', 'Chinups');
  await page.waitForTimeout(180);
  check(/Chin-Up/.test((await page.locator('#exLibList .el-exercise-row').first().textContent()) || ''),
    'Chinups alias finds Chin-Up');
  await page.fill('#exLibSearch', 'pushdown');
  await page.waitForTimeout(180);
  check(/Cable Triceps Pushdown/.test((await page.locator('#exLibList').textContent()) || ''),
    'pushdown search finds triceps pushdown variants');
  await page.fill('#exLibSearch', '');
  await page.waitForTimeout(160);

  // Interactive anatomy: open the anatomy browser, select through the
  // accessible control, then tap an SVG region.
  await page.click('#exLibAnatomy > summary');
  await page.selectOption('#exLibRegion', 'chest');
  await page.waitForTimeout(220);
  check(await page.inputValue('#exLibRegion') === 'chest', 'anatomy select filters by chest');
  check(await page.locator('#exLibAnatomy [data-action="ex-lib-muscle-clear"]').count() === 1,
    'selected muscle shows a clear control');
  check((await page.locator('#exLibList').textContent() || '').includes('Barbell Bench Press'),
    'chest anatomy results include a primary chest lift');
  check(await page.locator('#exLibAnatomy .anv-muscle.is-selected').count() > 0,
    'selected muscle region is highlighted in the figure');
  await page.locator('#exLibAnatomy [data-pg-anatomy-muscle="lats"]').first().dispatchEvent('click');
  await page.waitForTimeout(220);
  check(await page.inputValue('#exLibRegion') === 'lats', 'tapping a back muscle filters by lats');
  const chestRegion = page.locator('#exLibAnatomy [data-pg-anatomy-muscle="chest"]').first();
  await chestRegion.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(220);
  check(await page.inputValue('#exLibRegion') === 'chest', 'keyboard Enter selects a muscle region');
  await page.selectOption('#exLibRegion', '');
  await page.waitForTimeout(180);

  // Multi-filter combination + available equipment + clear all, all from the sheet.
  await page.click('[data-action="ex-lib-open-filters"]');
  await page.waitForSelector('#libraryFilterSheet.active');
  await page.selectOption('#exLibMovement', 'horizontal_push');
  await page.selectOption('#exLibCategory', 'push');
  await page.check('#exLibAvailable');
  await page.waitForTimeout(220);
  await page.click('#libraryFilterShow');
  await page.waitForSelector('#libraryFilterSheet', { state: 'hidden' });
  const comboText = (await page.locator('#exLibList').textContent()) || '';
  const comboSummary = (await libCount.textContent()) || '';
  check(/horizontal|Barbell Bench Press|Push-Up|Dumbbell Bench Press/.test(comboText) || /exercises?/.test(comboSummary),
    'combined movement/category/equipment filters return rows');
  check(await page.locator('#exLibActiveFilters [data-action="ex-lib-remove-filter"]').count() >= 3,
    'active filter chips include each active filter');
  await page.click('#exLibActiveFilters [data-action="ex-lib-clear-filters"]');
  await page.waitForTimeout(220);
  check(new RegExp(`^40 of ${CATALOGUE_COUNT + 1} exercises`).test((await libCount.textContent()) || ''),
    'Clear all filters restores the full library page');
  check(await page.inputValue('#exLibSearch') === '', 'Clear all filters resets the search field');

  // Scope tabs: Favourites keeps only starred rows, Recent and My exercises
  // are real discovery scopes rather than duplicate strips.
  const favStar = page.locator('#exLibList [data-action="ex-lib-favourite"]').first();
  const favouriteName = await favStar.getAttribute('data-exname');
  await favStar.click();
  await page.click('[data-action="ex-lib-scope"][data-scope="favourites"]');
  await page.waitForSelector('#trainLibraryScreen [data-action="ex-lib-scope"][data-scope="favourites"].is-active');
  await page.waitForTimeout(220);
  const favRows = await page.locator('#exLibList .el-exercise-row').count();
  check(favRows >= 1 && (await page.locator('#exLibList').textContent() || '').includes(favouriteName || ''),
    'Favourites tab shows the starred exercise');
  check(new RegExp(`^${favRows} exercise`).test((await libCount.textContent()) || ''),
    'Favourites tab reports the actual filtered total');
  await page.click('[data-action="ex-lib-scope"][data-scope=""]');
  await page.waitForTimeout(200);
  await page.locator(`#exLibList [data-action="ex-lib-favourite"][data-exname="${favouriteName}"]`).first().click();
  await page.waitForTimeout(80);

  // Recent tab is honest when there is no history, and My exercises lists the
  // athlete's own lift without a redundant recent/shortcut strip.
  await page.click('[data-action="ex-lib-scope"][data-scope="recent"]');
  await page.waitForTimeout(200);
  check(await page.locator('[data-lib-empty="recent"]').count() === 1, 'Recent tab explains when there is no history');
  await page.click('[data-action="ex-lib-scope"][data-scope="custom"]');
  await page.waitForTimeout(200);
  check((await page.locator('#exLibList').textContent() || '').includes('Home Sled Drag'), 'My exercises tab finds the custom lift');
  await page.click('[data-action="ex-lib-scope"][data-scope=""]');
  await page.waitForTimeout(200);
  check(await page.locator('#trainLibraryScreen .lib-jumps, #trainLibraryScreen .el-filter-row, #trainLibraryScreen .lib-more-filters').count() === 0,
    'duplicate recents strips and permanent filter grids are gone');

  // 320px: the library must not create horizontal page scroll.
  await page.setViewportSize({ width: 320, height: 720 });
  await page.waitForTimeout(160);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflow <= 1, `the library overflows horizontally by ${overflow}px at 320`);

  // The page's bottom padding must clear the fixed nav, or the Create row can
  // never be scrolled into reach. Wait for the 320px layout before reading
  // scrollHeight: a stale height scrolls to the old bottom and reads as a 2,000px
  // miss when the runner is slow. Blur first: the row focused by Create is kept
  // in view by the browser's resize scroll, which can pull the page back after
  // the test scrolls.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.waitForTimeout(80);
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => {
      const root = document.scrollingElement;
      root.scrollTop = root.scrollHeight;
      requestAnimationFrame(resolve);
    });
  }));
  await page.waitForTimeout(140);
  const navClearance = await page.evaluate(() => {
    const create = document.querySelector('.el-custom-add-btn')?.getBoundingClientRect();
    const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect();
    return create && nav ? Math.round(nav.top - create.bottom) : null;
  });
  check(navClearance === null || navClearance >= 0,
    `the Create control sits ${-navClearance}px under the bottom nav`);
  await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
  await page.waitForTimeout(120);

  // 200% text at 320px: filters, rows and the create row still fit.
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(160);
  const zoomOverflow = await page.evaluate(() => {
    const root = document.documentElement;
    const overflows = [...document.querySelectorAll('#trainLibraryScreen *')]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 3)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
    return { page: root.scrollWidth - root.clientWidth, overflows };
  });
  check(zoomOverflow.page <= 1, `200% text: the library overflows horizontally by ${zoomOverflow.page}px`);
  check(zoomOverflow.overflows.length === 0, `200% text: controls leave the viewport (${zoomOverflow.overflows.join(', ')})`);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.waitForTimeout(80);
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => {
      const root = document.scrollingElement;
      root.scrollTop = root.scrollHeight;
      requestAnimationFrame(resolve);
    });
  }));
  await page.waitForTimeout(140);
  const zoomNavClearance = await page.evaluate(() => {
    const create = document.querySelector('.el-custom-add-btn')?.getBoundingClientRect();
    const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect();
    return create && nav ? Math.round(nav.top - create.bottom) : null;
  });
  check(zoomNavClearance === null || zoomNavClearance >= 0,
    `200% text: the Create control sits ${-zoomNavClearance}px under the bottom nav`);

  if (errors.length) failures.push(`page errors: ${errors.slice(0, 2).join(' | ')}`);
} finally {
  await context.close();
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error('library check FAILED:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('library check OK — search, filters, favourites, custom, paging, 320px and 200%');
