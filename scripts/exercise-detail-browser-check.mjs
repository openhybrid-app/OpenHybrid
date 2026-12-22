// =============================================================================
// EXERCISE LIBRARY DETAIL (roadmap §25 / EX2)
//
// Drives the real library row into the pushed detail face and asserts:
//   • best + last performed come from the athlete's stored history;
//   • the row opens the detail, Back returns to the same filtered list and focus;
//   • "Open in Progress" lands on the existing exercise drilldown;
//   • an empty history is honest (no invented zero, no dead Progress link);
//   • a rescued pre-catalogue best has no fake last-performed date;
//   • an unreviewed catalogue entry keeps its honesty and offers no guide;
//   • the reviewed guide opens over the detail and closes without losing it;
//   • 320px, 200% text and light mode stay inside the viewport, 44px controls.
// =============================================================================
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
  activeActivationId: 'act_ex2',
  onboardingComplete: true,
  unitBasis: 'kg',
  settings: { sex: 'male',
    name: 'Detail', weightUnit: 'kg', distanceUnit: 'km', theme: 'dark', palette: 'midnight',
    equipmentProfiles: [{ id: 'eq_ex2', name: 'Home', equipment: ['barbell', 'dumbbells'], bandWeights: {}, plateSetup: {} }],
    activeEquipmentProfileId: 'eq_ex2',
    modules: { running: true, fasting: true, health: true, recovery: true },
    hybridTraining: true,
    notificationsEnabled: false,
    ui: {},
  },
  weeks: {
    1: {
      activationId: 'act_ex2',
      dates: { mon: '2026-11-21', wed: '2026-11-28' },
      lifts: {
        mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] },
        wed: {
          'Back Squat': [{ w: '105', r: '5', c: true }, { w: '100', r: '5', c: true }],
          'Home Sled Pull': [{ w: '40', r: '10', c: true }],
        },
      },
      liftOrder: { mon: ['Back Squat'], wed: ['Back Squat', 'Home Sled Pull'] },
      liftMeta: { mon: {}, wed: {} },
      gymStats: {}, gymRpe: {}, notes: {},
      runSessions: {}, runs: {}, bodyWeight: {},
    },
  },
  // A rescued pre-catalogue maximum with no stored sets: the detail may state
  // the best, but it must not invent a last-performed date or a Progress route.
  exerciseStats: {
    back_squat: { allTimeMax: 140, currentEstimatedMax: 0, derived: true },
    conventional_deadlift: { allTimeMax: 0, currentEstimatedMax: 0, derived: true, legacyMax: 180 },
  },
  customPrograms: [], routines: [], libraryFolders: [], customExercises: ['Home Sled Pull'], progressPhotos: [],
};

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 } });
await context.addInitScript(pinClock, Date.parse('2026-11-29T09:00:00+11:00'));
await context.addInitScript((state) => {
  // Seed once. A reload (the light-mode pass) must keep the edited copy rather
  // than having the fixture rewrite its dark theme under it.
  if (!window.localStorage.getItem('hybrid_engine_v2_state')) {
    window.localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(state));
  }
}, STATE);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

const shot = async (name, { fullPage = true } = {}) => {
  const dir = process.env.EX2_SCREENSHOTS;
  if (!dir) return;
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage });
};

async function openDetailFromLibrary(name) {
  await page.fill('#exLibSearch', name);
  await page.waitForTimeout(220);
  const row = page.locator(`#exLibList [data-action="open-exercise-detail"][data-exname="${name}"]`);
  await row.waitFor({ state: 'visible', timeout: 5000 });
  await row.click();
  await page.waitForSelector('#trainExerciseScreen:not([hidden])', { timeout: 5000 });
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-action') === 'back-to-exercise-library');
}

async function backToLibrary() {
  await page.click('#trainExerciseScreen [data-action="back-to-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');
}

try {
  await page.goto(BASE);
  await page.waitForSelector('#view-home.active', { timeout: 15000 });
  await page.locator('.bottom-nav [data-action="switch-tab"][data-target="workout"]').click();
  await page.waitForSelector('#trainLanding');
  await page.click('#trainLanding [data-action="open-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');

  // ── A real lift with stored history ───────────────────────────────────────
  await openDetailFromLibrary('Back Squat');
  const detailText = (await page.locator('#trainExerciseScreen').textContent()) || '';
  check(/Back Squat/.test(detailText), 'the detail should name the exercise');
  const bestText = (await page.locator('[data-exercise-best]').textContent()) || '';
  check(/105kg × 5/.test(bestText), `best should be the 105kg × 5 set, got "${bestText}"`);
  check(/Best working set/.test(bestText), 'a rep lift should label the card "Best working set"');
  const lastText = (await page.locator('[data-exercise-last]').textContent()) || '';
  check(/105kg × 5/.test(lastText) && /2 sets/.test(lastText),
    `last performed should name the set and its 2 sets, got "${lastText}"`);
  check(await page.locator('#trainExerciseScreen [data-action="el-info"]').count() === 1,
    'a reviewed lift should offer its form guide');
  check(/Muscles trained/.test(detailText) && /Alternatives/.test(detailText),
    'overview carries anatomy and explainable alternatives');
  await shot('ex2-detail-dark-390');

  // ── Detail 2.0 progressive disclosure: Performance & Technique tabs ─────
  await page.click('#trainExerciseScreen [data-action="ex-lib-detail-tab"][data-tab="performance"]');
  await page.waitForTimeout(220);
  check(await page.locator('[data-ex-panel="performance"]').isVisible(), 'Performance tab opens');
  check(await page.locator('[data-ex-panel="overview"]').isHidden(), 'overview hides on Performance tab');
  const perfText = (await page.locator('[data-ex-panel="performance"]').textContent()) || '';
  check(/Best weight/.test(perfText) && /105kg/.test(perfText) && /Recent working sets/.test(perfText),
    'Performance tab shows all-time stats, chart summary and recent sets');
  await page.click('#trainExerciseScreen [data-action="ex-lib-range"][data-range="3m"]');
  await page.waitForTimeout(220);
  check(await page.getAttribute('#trainExerciseScreen [data-action="ex-lib-range"][data-range="3m"]', 'aria-pressed') === 'true',
    'range control updates the selected performance range');
  await page.click('#trainExerciseScreen [data-action="ex-lib-detail-tab"][data-tab="technique"]');
  await page.waitForTimeout(220);
  const techText = (await page.locator('[data-ex-panel="technique"]').textContent()) || '';
  check(/Setup & starting position/.test(techText) && /Key coaching cues/.test(techText) && /Common mistakes/.test(techText),
    'Technique tab shows structured setup, cues and mistakes');
  await page.click('#trainExerciseScreen [data-action="ex-lib-detail-tab"][data-tab="overview"]');
  await page.waitForTimeout(220);

  // ── Open in Progress → the existing drilldown ────────────────────────────
  await page.click('#trainExerciseScreen [data-action="open-analytics"][data-context="exercise"]');
  await page.waitForSelector('#view-analytics.active');
  await page.waitForSelector('#analytics-strength-entity.active');
  const drilldown = (await page.locator('#analytics-strength-entity').textContent()) || '';
  check(/Back Squat/.test(drilldown), 'the Progress drilldown should name the same exercise');
  check(/Best working set|105/.test(drilldown), 'the Progress drilldown should show the exercise history');
  const back = page.locator('#view-analytics .subview-back-btn');
  check(/Back to Exercise/.test((await back.textContent()) || ''), 'the drilldown Back should name the exercise origin');
  await back.click();
  await page.waitForSelector('#trainExerciseScreen:not([hidden])');
  await page.waitForFunction(() => document.activeElement?.matches('#trainExerciseScreen [data-action="open-analytics"]'));

  // ── Back from the detail keeps the filtered list and focus ───────────────
  await page.locator('.bottom-nav [data-action="switch-tab"][data-target="workout"]').click();
  await page.waitForSelector('#trainLanding');
  await page.click('#trainLanding [data-action="open-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');
  await openDetailFromLibrary('Back Squat');
  await backToLibrary();
  check(await page.inputValue('#exLibSearch') === 'Back Squat',
    'Back to Exercises should keep the list the athlete left');
  check(await page.evaluate(() => document.activeElement?.getAttribute('data-action')) === 'open-exercise-detail',
    'Back should return focus to the row that was opened');

  // ── Empty history is honest ──────────────────────────────────────────────
  await openDetailFromLibrary('Sled Push');
  const empty = (await page.locator('#trainExerciseScreen').textContent()) || '';
  check(/No completed sets yet/.test(empty), 'a lift with no history should say so');
  check(await page.locator('#trainExerciseScreen [data-exercise-empty]').count() === 1,
    'the empty state should be its own element');
  check(await page.locator('#trainExerciseScreen [data-action="open-analytics"]').count() === 0,
    'an empty lift should not offer a dead Progress link');
  check(!/0\s?kg/.test(empty), 'an empty lift must not invent a zero-kilogram best');
  check(await page.locator('#trainExerciseScreen [data-action="el-info"]').count() === 1,
    'a reviewed lift keeps its guide even with no history');
  await shot('ex2-detail-empty-390');
  await backToLibrary();

  // ── An unreviewed catalogue entry keeps its honesty ──────────────────────
  await openDetailFromLibrary('Band Alternate Biceps Curl');
  const unreviewed = (await page.locator('#trainExerciseScreen').textContent()) || '';
  check(/Form guide not reviewed yet/.test(unreviewed), 'an unreviewed entry must say its guide is missing');
  check(await page.locator('#trainExerciseScreen [data-action="el-info"]').count() === 0,
    'an unreviewed entry must not offer a guide that does not exist');
  await backToLibrary();

  // ── A rescued pre-catalogue best has no fake last-performed date ─────────
  await openDetailFromLibrary('Conventional Deadlift');
  const legacy = (await page.locator('#trainExerciseScreen').textContent()) || '';
  check(/Best estimated 1RM/.test(legacy), 'a rescued best should be labelled as an estimate');
  check(/180kg/.test(legacy), 'a rescued best should show its real value');
  check(/individual sets not stored/.test(legacy), 'a rescued best should explain why there is no set history');
  check(/Not in your logged history/.test(legacy), 'a rescued best must not invent a last-performed date');
  check(await page.locator('#trainExerciseScreen [data-action="open-analytics"]').count() === 0,
    'a rescued best with no stored sets has nothing for the drilldown to show');
  await shot('ex2-detail-legacy-390');
  await backToLibrary();

  // ── The reviewed guide opens over the detail and returns to it ───────────
  await openDetailFromLibrary('Back Squat');
  await page.click('#trainExerciseScreen [data-action="el-info"]');
  await page.waitForSelector('#exerciseDetailModal.active');
  const guide = (await page.locator('#exerciseDetailBody').textContent()) || '';
  check(/How to perform it/.test(guide) && /Safety/.test(guide), 'the form guide should keep its authored sections');
  await page.click('#exerciseDetailModal [data-action="close-exercise-detail"]');
  await page.waitForFunction(() => !document.getElementById('exerciseDetailModal')?.classList.contains('active'));
  check(await page.locator('#trainExerciseScreen').isVisible(), 'closing the guide should return to the detail, not the list');
  await backToLibrary();

  // ── Custom exercise metadata: edit, rename (history preserved) & archive ─
  await openDetailFromLibrary('Home Sled Pull');
  const customBefore = (await page.locator('#trainExerciseScreen').textContent()) || '';
  check(/CUSTOM EXERCISE/.test(customBefore) && /40kg × 10/.test(customBefore),
    'custom detail shows its own label and history');
  await page.click('#trainExerciseScreen [data-action="ex-lib-detail-tab"][data-tab="technique"]');
  await page.waitForTimeout(220);
  await page.fill('#exCustomName', 'Home Sled Pull Pro');
  await page.fill('#exCustomAliases', 'Garden Pull, Sled Pull Home');
  await page.selectOption('#exCustomEquipment', ['sled']);
  await page.selectOption('#exCustomPrimaryMuscles', ['lats', 'quads']);
  await page.selectOption('#exCustomMovement', 'horizontal_pull');
  await page.selectOption('#exCustomLoadType', 'external-load');
  await page.selectOption('#exCustomRecording', 'reps');
  await page.fill('#exCustomSetupNotes', 'Use the 20 m lane.');
  await page.fill('#exCustomNotes', 'Keep the chest tall.');
  await page.click('#trainExerciseScreen [data-action="ex-lib-custom-save"]');
  await page.waitForFunction(() => /Home Sled Pull Pro/.test(document.getElementById('trainExerciseTitle')?.textContent || ''), null, { timeout: 5000 });
  const customAfter = (await page.locator('#trainExerciseScreen').textContent()) || '';
  check(/Home Sled Pull Pro/.test(customAfter), 'renaming a custom exercise updates its detail');
  check(/40kg × 10/.test(customAfter), 'renamed custom exercise keeps its historical performance');
  check(/Use the 20 m lane\./.test(customAfter) && /Keep the chest tall\./.test(customAfter),
    'custom setup and notes persist in the editor');
  await page.click('#trainExerciseScreen [data-action="ex-lib-custom-archive"]');
  await page.waitForSelector('#trainExerciseScreen [data-action="ex-lib-custom-restore"]', { timeout: 5000 });
  const archivedState = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    return raw?.settings?.exercisePrefs?.['name:home sled pull pro']?.custom?.archived === true;
  });
  check(archivedState, 'archive persists without removing the exercise history');
  await page.click('#trainExerciseScreen [data-action="ex-lib-custom-restore"]');
  await page.waitForSelector('#trainExerciseScreen [data-action="ex-lib-custom-archive"]', { timeout: 5000 });
  check(!(await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    return raw?.settings?.exercisePrefs?.['name:home sled pull pro']?.custom?.archived === true;
  })), 'restoring clears the archived flag');
  await page.click('#trainExerciseScreen [data-action="ex-lib-detail-tab"][data-tab="overview"]');
  await page.waitForTimeout(180);
  await backToLibrary();
  check(/Home Sled Pull Pro/.test((await page.locator('#exLibList').textContent()) || ''),
    'renamed custom exercise remains searchable in the library');

  // ── 320px, 200% text and light mode ──────────────────────────────────────
  // Light mode needs a real boot: applyThemeTokens writes the semantic tokens
  // inline, so flipping data-theme alone leaves the dark values in place.
  await page.evaluate(() => {
    const key = 'hybrid_engine_v2_state';
    const state = JSON.parse(window.localStorage.getItem(key) || '{}');
    state.settings = { ...(state.settings || {}), theme: 'light' };
    window.localStorage.setItem(key, JSON.stringify(state));
  });
  await page.reload();
  await page.waitForSelector('#view-home.active', { timeout: 15000 });
  await page.locator('.bottom-nav [data-action="switch-tab"][data-target="workout"]').click();
  await page.waitForSelector('#trainLanding');
  await page.click('#trainLanding [data-action="open-exercise-library"]');
  await page.waitForSelector('#trainLibraryScreen:not([hidden])');
  await openDetailFromLibrary('Back Squat');
  await page.waitForTimeout(120);
  check(await page.evaluate(() => document.documentElement.dataset.theme) === 'light',
    'the light pass should boot in light mode');
  await shot('ex2-detail-light-390');
  await page.setViewportSize({ width: 320, height: 720 });
  await page.waitForTimeout(160);
  const narrow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(narrow <= 1, `the detail overflows horizontally by ${narrow}px at 320`);
  await shot('ex2-detail-light-320', { fullPage: false });

  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(160);
  const zoom = await page.evaluate(() => {
    const root = document.documentElement;
    const overflows = [...document.querySelectorAll('#trainExerciseScreen *')]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 3)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
    return { page: root.scrollWidth - root.clientWidth, overflows };
  });
  check(zoom.page <= 1, `200% text: the detail overflows horizontally by ${zoom.page}px`);
  check(zoom.overflows.length === 0, `200% text: controls leave the viewport (${zoom.overflows.join(', ')})`);
  const smallTargets = await page.evaluate(() => [...document.querySelectorAll('#trainExerciseScreen button')]
    .filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && (rect.height < 44 || rect.width < 44);
    })
    .map((el) => `${el.textContent.trim().slice(0, 30)}:${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`));
  check(smallTargets.length === 0, `controls under 44px: ${smallTargets.join(', ')}`);
  await shot('ex2-detail-light-320-200', { fullPage: false });
  await page.evaluate(() => { document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight; });
  await page.waitForTimeout(120);
  const navClearance = await page.evaluate(() => {
    const actions = [...document.querySelectorAll('#trainExerciseScreen .exercise-detail-cta')];
    const last = actions[actions.length - 1] || document.querySelector('#trainExerciseScreen .exercise-detail-note');
    const nav = document.querySelector('.bottom-nav');
    return last && nav ? Math.round(nav.getBoundingClientRect().top - last.getBoundingClientRect().bottom) : null;
  });
  check(navClearance === null || navClearance >= 0,
    `200% text: the last action sits ${-navClearance}px under the bottom nav`);
  const navClip = await page.evaluate(() => [...document.querySelectorAll('.bottom-nav .nav-item > span:last-child')]
    .map((label) => Math.round(label.getBoundingClientRect().bottom) - window.innerHeight)
    .filter((overflow) => overflow > 1));
  check(navClip.length === 0, `200% text: bottom-nav labels clip the viewport (${navClip.join(', ')}px)`);
  await shot('ex2-detail-light-320-200-bottom', { fullPage: false });

  if (errors.length) failures.push(`page errors: ${errors.slice(0, 2).join(' | ')}`);
} finally {
  await context.close();
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error('exercise detail check FAILED:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('exercise detail check OK — best, last performed, Progress, honest empty/legacy states, 320px, 200% and light');
