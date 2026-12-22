#!/usr/bin/env node
// Exercise Library 2.0 visual evidence capture. Serves a chosen repository
// root (so the same script can capture the pre-change baseline and the
// candidate) and writes deterministic synthetic-data screenshots.
//
// Usage: node scripts/exercise-library-capture.mjs --root <dir> --out <dir>
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? path.resolve(process.argv[index + 1]) : fallback;
}
const ROOT = argValue('--root', SCRIPT_ROOT);
const OUT = argValue('--out', path.join(SCRIPT_ROOT, 'docs/screenshots/exercise-library-2/after'));
await mkdir(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.ico': 'image/x-icon',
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
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) {
  console.error('Chromium unavailable; cannot capture.');
  server.close();
  process.exit(required ? 1 : 0);
}
const { chromium, executablePath } = runtime;

function fixtureState(theme) {
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const weeks = {};
  const add = (index, date, lift, sets) => {
    const key = `arch:seed:${index}`;
    const day = days[index % 7];
    if (!weeks[key]) weeks[key] = { dates: {}, lifts: {}, liftOrder: {}, liftMeta: {}, gymStats: {}, gymRpe: {}, notes: {} };
    weeks[key].dates[day] = date;
    weeks[key].lifts[day] = { [lift]: sets };
    weeks[key].liftOrder[day] = [lift];
    weeks[key].liftMeta[day] = {};
  };
  const reps = (w, r, extra = {}) => ({ w: String(w), r: String(r), c: true, ...extra });
  add(0, '2026-10-20', 'Back Squat', [reps(80, 5, { rir: 2 }), reps(80, 5, { rir: 2 })]);
  add(1, '2026-10-27', 'Back Squat', [reps(85, 5, { rir: 2 }), reps(82.5, 5, { rir: 1.5 })]);
  add(2, '2026-11-03', 'Back Squat', [reps(90, 5, { rir: 2 }), reps(85, 5, { rir: 1 })]);
  add(3, '2026-11-10', 'Back Squat', [reps(95, 3, { rir: 1.5 }), reps(90, 5, { rir: 1 })]);
  add(4, '2026-11-17', 'Back Squat', [reps(100, 5, { rir: 1.5 }), reps(95, 5, { rir: 1 })]);
  add(5, '2026-11-24', 'Back Squat', [reps(105, 5, { rir: 1 }), reps(97.5, 5, { rir: 1 })]);
  add(6, '2026-10-21', 'Bench Press', [reps(70, 8, { rir: 2 }), reps(70, 8, { rir: 2 })]);
  add(7, '2026-11-04', 'Bench Press', [reps(75, 6, { rir: 2 }), reps(72.5, 8, { rir: 1 })]);
  add(8, '2026-11-25', 'Bench Press', [reps(80, 5, { rir: 1 }), reps(75, 8, { rir: 1 })]);
  add(9, '2026-11-26', 'Home Sled Drag', [reps(40, 10, { rir: 2 }), reps(40, 10, { rir: 1 })]);
  return {
    schemaVersion: 21,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_capture',
    onboardingComplete: true,
    unitBasis: 'kg',
    settings: {
      sex: 'male', name: 'Library', weightUnit: 'kg', distanceUnit: 'km',
      theme, palette: 'midnight', onboardingComplete: true,
      equipmentProfiles: [{
        id: 'eq_home', name: 'Home gym',
        equipment: {
          barbell: true, rack: true, bench: true, dumbbells: true, ezBar: true,
          bands: true, pullupBar: true, abWheel: true, plates: true,
          cables: false, machine: false, smith: false, suspension: false,
          kettlebells: false, sled: true, sandbag: false, erg: false, treadmill: false,
        },
        bandWeights: {}, plateSetup: {},
      }],
      activeEquipmentProfileId: 'eq_home',
      favouriteExercises: { barbell_bench_press: true, pull_up: true, back_squat: true },
      modules: { running: true, fasting: true, health: true, recovery: true },
      effortTrackingMode: 'rir',
      exercisePrefs: {
        'id:barbell_bench_press': {
          note: 'Shoulder blades set, feet planted. Keep the bar over the wrists.',
          progressionStyle: 'double',
          targetRirMin: 1, targetRirMax: 2,
        },
        'name:home sled drag': {
          custom: {
            aliases: ['Garden Drag'], equipment: ['sled'],
            muscles: { quads: 0.5, glutes: 0.5, core: 0.25 },
            movement: 'lunge', loadType: 'external-load', recordingType: 'reps',
            unilateral: false, notes: 'Drive through the front leg and keep the torso upright.',
            setupNotes: 'Use the flat 20 m lane.', previousNames: [], archived: false,
          },
        },
      },
      ui: {},
    },
    weeks: {
      1: {
        activationId: 'act_capture',
        dates: { mon: '2026-11-30' },
        lifts: { mon: {} }, liftOrder: { mon: [] }, liftMeta: { mon: {} },
        gymStats: {}, gymRpe: {}, notes: {}, runSessions: {}, runs: {}, bodyWeight: {},
      },
      ...weeks,
    },
    exerciseStats: {},
    customPrograms: [], routines: [], libraryFolders: [],
    customExercises: ['Home Sled Drag'], progressPhotos: [],
  };
}

const MANIFEST = [];
const METRICS = [];
let page = null;
const shot = async (name, { fullPage = false, locator = null, scrollTop = false } = {}) => {
  const target = locator ? page.locator(locator) : page;
  if (scrollTop) await page.evaluate(() => window.scrollTo(0, 0));
  if (fullPage && !locator) {
    await page.evaluate(() => {
      for (const node of document.querySelectorAll('[data-modal-root]:not(.active), .modal-overlay:not(.active)')) {
        if (node.dataset.captureDisplay != null) continue;
        node.dataset.captureDisplay = node.style.display;
        node.style.display = 'none';
      }
    });
  }
  await target.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: locator ? undefined : fullPage });
  if (fullPage && !locator) {
    await page.evaluate(() => {
      for (const node of document.querySelectorAll('[data-modal-root][data-capture-display]')) {
        node.style.display = node.dataset.captureDisplay || '';
        delete node.dataset.captureDisplay;
      }
    });
  }
  MANIFEST.push({ name: `${name}.png`, fullPage: locator ? false : fullPage, locator: locator || null });
};
const wait = (ms = 180) => page.waitForTimeout(ms);

async function openLibrary() {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#view-home.active', { timeout: 15000 });
  await wait(220);
  await page.locator('.bottom-nav [data-target="workout"]').first().click();
  await page.waitForSelector('#trainLanding');
  await page.click('#trainLanding [data-action="open-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');
  await wait(240);
}

async function openDetail(name) {
  await page.fill('#exLibSearch', name);
  await wait(220);
  const row = page.locator(`#exLibList [data-action="open-exercise-detail"][data-exname="${name}"]`);
  await row.waitFor({ state: 'visible', timeout: 6000 });
  await row.click();
  await page.waitForSelector('#trainExerciseScreen:not([hidden])', { timeout: 6000 });
  await wait(240);
}

async function backLibrary() {
  if (await page.locator('#trainExerciseScreen:not([hidden])').count() === 0) return;
  await page.click('#trainExerciseScreen [data-action="back-to-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');
  await wait(160);
}

async function measureVisibleRows(label) {
  const measured = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#exLibList .el-exercise-row')];
    const navTop = document.querySelector('.bottom-nav')?.getBoundingClientRect().top ?? window.innerHeight;
    const visibleBottom = Math.min(window.innerHeight, navTop);
    const fully = rows.filter((row) => {
      const rect = row.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= visibleBottom;
    }).length;
    const atLeastHalf = rows.filter((row) => {
      const rect = row.getBoundingClientRect();
      const overlap = Math.min(rect.bottom, visibleBottom) - Math.max(rect.top, 0);
      return overlap >= Math.min(rect.height / 2, 20);
    }).length;
    return { visibleRows: fully, partiallyVisibleRows: atLeastHalf };
  });
  METRICS.push({ label, viewport: page.viewportSize(), ...measured });
  return measured;
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  for (const theme of ['dark', 'light']) {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 } });
    await context.addInitScript(pinClock, Date.parse('2026-12-02T09:00:00+11:00'));
    await context.addInitScript((state) => {
      window.localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(state));
    }, fixtureState(theme));
    page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    await openLibrary();

    // Default discovery: heading → search → scope tabs → compact filters →
    // Browse by muscle → results, across mobile widths and desktop.
    for (const width of [360, 390, 412, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await wait(160);
      await page.evaluate(() => window.scrollTo(0, 0));
      const measured = await measureVisibleRows(`library-${theme}-${width}`);
      if (width === 390) {
        await shot(`library-${theme}-390`);
        await shot(`library-${theme}-390-full`, { fullPage: true });
      } else {
        await shot(`library-${theme}-${width}`);
      }
      if (width === 390) {
        console.log(`  library ${theme} 390: ${measured.visibleRows} rows fully visible before scrolling`);
      }
    }
    // mobile profile CSS viewport and DPR.
    const pixelContext = await createBrowserContext(browser, {
      viewport: { width: 412, height: 915 },
      deviceScaleFactor: 3.5,
      isMobile: true,
      hasTouch: true,
    });
    await pixelContext.addInitScript(pinClock, Date.parse('2026-12-02T09:00:00+11:00'));
    await pixelContext.addInitScript((state) => {
      window.localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(state));
    }, fixtureState(theme));
    const mainPage = page;
    const pixelPage = await pixelContext.newPage();
    pixelPage.on('pageerror', (error) => pageErrors.push(String(error)));
    page = pixelPage;
    await openLibrary();
    await measureVisibleRows(`library-${theme}-tall-phone`);
    await shot(`library-${theme}-tall-phone`);
    page = mainPage;
    await pixelContext.close();

    await page.setViewportSize({ width: 1280, height: 900 });
    await wait(180);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(`library-${theme}-1280`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await wait(200);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(`library-${theme}-390-200pct`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    await page.locator('.bottom-nav [data-target="workout"]').first().click();
    await page.waitForSelector('#trainLanding');
    await page.click('#trainLanding [data-action="open-exercise-library"]');
    await page.waitForSelector('#trainLibraryScreen:not([hidden])');
    await wait(220);

    // Search state.
    await page.fill('#exLibSearch', 'bench');
    await wait(220);
    await shot(`library-search-${theme}-390`);
    await page.fill('#exLibSearch', '');
    await wait(180);

    // Scope tabs: Favourites, Recent and My exercises.
    await page.click('[data-action="ex-lib-scope"][data-scope="favourites"]');
    await wait(220);
    await shot(`library-favourites-${theme}-390`);
    await page.click('[data-action="ex-lib-scope"][data-scope="recent"]');
    await wait(220);
    await shot(`library-recent-${theme}-390`);
    await page.click('[data-action="ex-lib-scope"][data-scope="custom"]');
    await wait(220);
    await shot(`library-custom-${theme}-390`);
    await page.click('[data-action="ex-lib-scope"][data-scope=""]');
    await wait(200);

    // Filter bottom sheet (clean then active).
    await page.click('[data-action="ex-lib-open-filters"]');
    await page.waitForSelector('#libraryFilterSheet.active');
    await wait(180);
    await shot(`library-filter-sheet-${theme}-390`);
    await page.selectOption('#exLibMovement', 'horizontal_push');
    await page.check('#exLibAvailable');
    await wait(180);
    await shot(`library-filter-sheet-active-${theme}-390`);
    await page.click('#libraryFilterShow');
    await page.waitForSelector('#libraryFilterSheet', { state: 'hidden' });
    await wait(180);
    await shot(`library-filtered-${theme}-390`);
    const clear = page.locator('#exLibActiveFilters [data-action="ex-lib-clear-filters"]');
    if (await clear.count()) { await clear.click(); await wait(200); }

    // Interactive anatomy browser: all 19 regions, both themes.
    const regions = [
      'chest', 'upper_chest', 'front_delts', 'side_delts', 'rear_delts', 'biceps',
      'triceps', 'forearms', 'lats', 'upper_back', 'traps', 'erectors', 'core',
      'glutes', 'quads', 'hamstrings', 'calves', 'adductors', 'brachialis',
    ];
    if (await page.locator('#exLibAnatomy > summary').count()) await page.click('#exLibAnatomy > summary');
    for (const region of regions) {
      if (await page.locator('#exLibAnatomy:not([open]) > summary').count()) await page.click('#exLibAnatomy > summary');
      await page.selectOption('#exLibRegion', region);
      await wait(160);
      await page.locator('#exLibAnatomy').screenshot({ path: path.join(OUT, `library-anatomy-${region}-${theme}-390.png`) });
      MANIFEST.push({ name: `library-anatomy-${region}-${theme}-390.png`, locator: '#exLibAnatomy' });
    }
    await page.selectOption('#exLibRegion', '');
    await wait(140);

    // Detail matrix: overview, alternatives, performance, technique, 200% text.
    for (const width of [360, 390, 412, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await wait(120);
      await openDetail('Back Squat');
      if (width === 390) {
        await shot(`detail-overview-${theme}-390`);
        await shot(`detail-overview-${theme}-390-full`, { fullPage: true });
      } else {
        await shot(`detail-overview-${theme}-${width}`);
      }
      await backLibrary();
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await wait(140);
    await openDetail('Back Squat');
    await shot(`detail-overview-${theme}-1280`);
    await page.setViewportSize({ width: 390, height: 844 });
    await wait(140);

    // Alternatives: top 3 with View all alternatives expanded.
    if (await page.locator('.ex-alt-more > summary').count()) {
      await page.click('.ex-alt-more > summary');
      await wait(180);
    }
    await page.locator('.ex-alternatives').scrollIntoViewIfNeeded();
    await wait(160);
    await shot(`detail-alternatives-${theme}-390`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await wait(120);
    await shot(`detail-overview-alternatives-${theme}-390-full`, { fullPage: true });
    if (await page.locator('.ex-alt-more[open] > summary').count()) {
      await page.locator('.ex-alt-more > summary').scrollIntoViewIfNeeded();
      await page.click('.ex-alt-more > summary');
      await wait(120);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await wait(120);

    await page.click('[data-action="ex-lib-detail-tab"][data-tab="performance"]');
    await wait(240);
    await shot(`detail-performance-${theme}-390`);
    await shot(`detail-performance-${theme}-390-full`, { fullPage: true });
    await page.click('[data-action="ex-lib-detail-tab"][data-tab="technique"]');
    await wait(240);
    await shot(`detail-technique-${theme}-390`);
    await page.click('[data-action="ex-lib-detail-tab"][data-tab="overview"]');
    await wait(180);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await wait(200);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(`detail-overview-${theme}-390-200pct`);
    await backLibrary();

    // Refresh page to clear injected 200% style before the remaining states.
    await openLibrary();

    // Custom exercise detail.
    await backLibrary();
    await openDetail('Home Sled Drag');
    await shot(`detail-custom-${theme}-390`);
    await page.click('[data-action="ex-lib-detail-tab"][data-tab="technique"]');
    await wait(200);
    await shot(`detail-custom-technique-${theme}-390`);
    await backLibrary();

    // Metadata-only catalogue detail (no reviewed guide).
    await openDetail('Band Alternate Biceps Curl');
    await shot(`detail-metadata-only-${theme}-390`);
    await page.click('[data-action="ex-lib-detail-tab"][data-tab="technique"]');
    await wait(200);
    await shot(`detail-metadata-only-technique-${theme}-390`);
    await backLibrary();

    // Empty history reviewed lift (fixture has no logged Sled Push sets).
    await openDetail('Sled Push');
    await shot(`detail-empty-${theme}-390`);

    if (pageErrors.length) console.error(`page errors (${theme}):`, pageErrors.slice(0, 3));
    await context.close();
  }
  await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify({ root: ROOT, generatedAt: new Date().toISOString(), files: MANIFEST, metrics: METRICS }, null, 2)}\n`);
  console.log(`Captured ${MANIFEST.length} screenshots to ${OUT}`);
} finally {
  await browser.close();
  server.close();
}
