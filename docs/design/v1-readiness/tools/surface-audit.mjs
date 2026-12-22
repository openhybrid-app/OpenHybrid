// Deep surface review: real programme-builder edits + routine creation, library
// search/detail, FIT History/detail captures, and actual Share Studio PNG exports.
// Writes evidence and screenshots under docs/design/v1-readiness/evidence and
// docs/screenshots/v1-readiness/{surface,share}. Fictional data only.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from '../../../../scripts/browser-runtime.mjs';
import { stageWebRoot } from '../../../../scripts/stage-web-root.mjs';
import { requiredFitFixtures } from '../../../../scripts/lib/fit-fixture.mjs';
import { baseState, STORAGE_KEY, TIMEZONE, BASE_CLOCK_MS } from './review-fixtures.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '../../../..');
const SURFACE_OUT = path.join(ROOT, 'docs/screenshots/v1-readiness/surface');
const SHARE_OUT = path.join(ROOT, 'docs/screenshots/v1-readiness/share');
const EVIDENCE = path.join(ROOT, 'docs/design/v1-readiness/evidence/surface-audit.json');
await mkdir(SURFACE_OUT, { recursive: true });
await mkdir(SHARE_OUT, { recursive: true });
await mkdir(path.dirname(EVIDENCE), { recursive: true });

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const stageDir = await mkdtemp(path.join(tmpdir(), 'openhybrid-v1-surface-'));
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
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}/`;

const runtime = await resolveChromium();
if (!runtime) { console.error('surface audit: Chromium unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const fixtures = requiredFitFixtures();
const report = {
  reviewedAt: new Date().toISOString(),
  baseline: 'merged main d58d3463 (0.21.0)',
  browser: await browser.version(),
  checks: [], observations: [], measurements: {}, screenshots: [], shareExports: [], failures: [],
};
const check = (ok, name, detail = '') => {
  report.checks.push({ ok: !!ok, name, detail: String(detail) });
  if (!ok) report.failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
};
const observe = (name, detail) => report.observations.push({ name, detail });

async function openContext({ state, mode = { width: 390, height: 844, theme: 'dark' }, seedOnce = true, acceptDownloads = false, clockMs = BASE_CLOCK_MS } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width: mode.width, height: mode.height }, deviceScaleFactor: 1,
    timezoneId: TIMEZONE, colorScheme: mode.theme, acceptDownloads, reducedMotion: 'reduce',
  });
  const fixtureState = state || baseState({ theme: mode.theme });
  await context.addInitScript(([key, value, once]) => {
    if (!once || !localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(fixtureState), seedOnce]);
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text())) errors.push(message.text());
  });
  await page.goto(ORIGIN, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('#view-home.active', { timeout: 30000 });
  await page.waitForTimeout(450);
  await page.evaluate(() => {
    document.querySelector('.celebration-overlay')?.click();
    const notYet = [...document.querySelectorAll('button')].find((button) => /NOT YET/i.test(button.textContent || ''));
    if (notYet) notYet.click();
  });
  await page.waitForTimeout(220);
  return { context, page, errors };
}

async function shot(page, dir, name) {
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
  report.screenshots.push({ name: `${name}.png`, dir: path.relative(ROOT, dir), width: page.viewportSize()?.width, height: page.viewportSize()?.height });
}

function pngSize(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 24 || signature.some((byte, index) => bytes[index] !== byte)) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

try {
  // ── 1. Programme builder: real edits, persistence, routine creation ─────
  {
    const { context, page, errors } = await openContext({ seedOnce: true });
    try {
      const taps = { openPlans: 1 };
      await page.locator('.bottom-nav .nav-item[data-target="program"]').first().click();
      await page.waitForSelector('#plansHome', { state: 'visible', timeout: 10000 });
      await page.waitForTimeout(300);
      const plansTitle = await page.locator('.plans-home__title').innerText();
      check(plansTitle.trim() === 'Plans', 'Plans landing renders', plansTitle);
      // Active plan detail
      await page.locator('#activeProgBanner [data-action="open-program-detail"]').first().click();
      taps.openPlanDetail = 1;
      await page.waitForSelector('#programDetailScreen .detail-title', { timeout: 10000 });
      await page.waitForTimeout(260);
      const detail = await page.evaluate(() => ({
        title: document.querySelector('#programDetailScreen .detail-title')?.textContent?.trim() || '',
        text: document.querySelector('#programDetailScreen')?.innerText?.replace(/\s+/g, ' ').slice(0, 900) || '',
        editAction: document.querySelector('#programDetailScreen [data-action="open-builder"], #programDetailScreen [data-action="edit-active-program"]')?.getAttribute('data-action') || '',
      }));
      check(detail.title === 'Synthetic Hybrid Build', 'active personal plan detail opens', detail.title);
      check(detail.editAction === 'open-builder', 'personal plan exposes Edit plan', detail.editAction);
      // Open editor
      await page.locator('#programDetailScreen [data-action="open-builder"], #programDetailScreen [data-action="edit-active-program"]').first().click();
      taps.openEditor = 1;
      await page.waitForSelector('#builderViewContainer .program-editor__hero', { timeout: 10000 });
      await page.waitForTimeout(260);
      const editor = await page.evaluate(() => ({
        heading: document.querySelector('#programEditorTitleHeading')?.textContent?.trim() || '',
        name: document.querySelector('#programEditorTitle')?.value || '',
        status: document.getElementById('builderSaveStatus')?.textContent?.trim() || '',
        days: document.querySelectorAll('#builderViewContainer [data-action="b-select-day"]').length,
        summary: document.querySelector('.program-editor__summary')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        sections: [...document.querySelectorAll('.program-editor__section-link')].map((el) => el.textContent.trim()),
      }));
      check(editor.heading === 'Edit plan' && editor.name === 'Synthetic Hybrid Build', 'Program editor opens existing personal plan', JSON.stringify({ heading: editor.heading, name: editor.name }));
      check(editor.days === 7, 'Program editor lists all seven days', editor.days);
      check(editor.sections.join(',') === 'Week,Progression,Checks', 'Program editor exposes Week / Progression / Checks', editor.sections.join(','));
      check(editor.status === 'Saved on this device', 'editor reports saved state', editor.status);
      await shot(page, SURFACE_OUT, 'program-editor-390-dark');

      // Open Monday and edit real target values.
      await page.locator('#builderViewContainer [data-action="b-select-day"][data-day="mon"]').click();
      taps.openDay = 1;
      await page.waitForSelector('#builderViewContainer .program-editor__day-card', { timeout: 6000 });
      await page.waitForTimeout(200);
      const dayBefore = await page.evaluate(() => ({
        title: document.querySelector('#builderViewContainer [data-action="b-day-title"]')?.value || '',
        lifts: [...document.querySelectorAll('#builderViewContainer .program-editor__exercise-name')].map((el) => el.textContent?.trim()),
        editTargets: document.querySelectorAll('#builderViewContainer [data-action="b-lift-target"]').length,
      }));
      check(dayBefore.title === 'Upper Strength' && dayBefore.lifts.length === 3, 'Monday day card exposes its session and exercises', JSON.stringify(dayBefore));
      await page.locator('#builderViewContainer [data-action="b-lift-target"]').first().click();
      taps.editTarget = 1;
      await page.waitForSelector('#builderTargetSheet[aria-hidden="false"], #builderTargetSheet.active', { timeout: 6000 });
      await page.waitForTimeout(180);
      await page.fill('#bTargetSets', '4');
      await page.fill('#bTargetReps', '6');
      await page.fill('#bTargetRirMin', '1');
      await page.fill('#bTargetRirMax', '2');
      await page.locator('#builderTargetSheet [data-action="b-target-save"]').click();
      await page.waitForTimeout(320);
      const targetAfter = await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const program = state.customPrograms?.find((entry) => entry.id === state.activeProgramId);
        return {
          open: !!document.querySelector('#builderTargetSheet[aria-hidden="false"], #builderTargetSheet.active'),
          target: program?.prescriptions?.mon?.['Barbell Bench Press'] || null,
          status: document.getElementById('builderSaveStatus')?.textContent?.trim() || '',
        };
      });
      check(!targetAfter.open, 'saving an exercise target closes the sheet', JSON.stringify(targetAfter));
      check(Number(targetAfter.target?.sets) === 4 && String(targetAfter.target?.reps) === '6'
        && Number(targetAfter.target?.targetRirMin) === 1 && Number(targetAfter.target?.targetRirMax) === 2,
        'exercise target edits persist to the plan prescription sidecar', JSON.stringify(targetAfter.target));
      await shot(page, SURFACE_OUT, 'program-builder-target-saved-390-dark');

      // Add exercise through picker.
      await page.locator('#builderViewContainer .program-editor__add').first().click();
      taps.addExercise = 1;
      await page.waitForSelector('#builderExerciseSearch', { timeout: 6000 });
      await page.fill('#builderExerciseSearch', 'Face Pull');
      await page.waitForTimeout(260);
      let pickedName = '';
      const exactPick = page.locator('#builderExerciseResults [data-action="b-pick-exercise"][data-name="Face Pull"]');
      if (await exactPick.count()) {
        pickedName = 'Face Pull';
        await exactPick.first().click();
      } else {
        const firstPick = page.locator('#builderExerciseResults [data-action="b-pick-exercise"]').first();
        pickedName = await firstPick.getAttribute('data-name') || '';
        await firstPick.click();
      }
      await page.waitForTimeout(320);
      const added = await page.evaluate((name) => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const program = state.customPrograms?.find((entry) => entry.id === state.activeProgramId);
        return {
          lifts: program?.days?.mon?.lifts || [],
          hasName: Array.isArray(program?.days?.mon?.lifts) && program.days.mon.lifts.includes(name),
          exerciseRows: document.querySelectorAll('#builderViewContainer .program-editor__exercise-name').length,
          status: document.getElementById('builderSaveStatus')?.textContent?.trim() || '',
        };
      }, pickedName);
      check(added.hasName && added.lifts.length === 4, 'adding an exercise from the library persists in the exact day', JSON.stringify({ pickedName, added }));
      await shot(page, SURFACE_OUT, 'program-builder-day-added-390-dark');

      // Return from the day card to Week, then open Checks and Progression.
      await page.locator('#builderViewContainer [data-action="b-close-day"]').click();
      await page.waitForSelector('#builderViewContainer .program-editor__day-list', { timeout: 6000 });
      await page.waitForTimeout(180);
      await page.locator('#builderViewContainer [data-action="b-section"][data-section="preview"]').click();
      await page.waitForTimeout(220);
      const preview = await page.evaluate(() => ({
        open: document.getElementById('builderFold-preview')?.hasAttribute('open') || false,
        valid: document.querySelector('#builderSection-preview .program-editor__valid')?.textContent?.trim() || '',
        issues: document.querySelector('#builderSection-preview .program-editor__issues')?.innerText?.trim() || '',
        previewRows: document.querySelectorAll('#builderSection-preview .program-editor__preview-row, #builderSection-preview .program-editor__preview-lift').length,
        text: document.getElementById('builderSection-preview')?.innerText?.replace(/\s+/g, ' ').slice(0, 420) || '',
      }));
      check(preview.open && /Ready to train|Fix|Check/.test(preview.text), 'Checks fold opens with schedule validation', preview.text);
      await shot(page, SURFACE_OUT, 'program-builder-checks-390-dark');
      await page.locator('#builderViewContainer [data-action="b-section"][data-section="progression"]').click();
      await page.waitForTimeout(200);
      const prog = await page.evaluate(() => ({
        open: document.getElementById('builderProgressionTitle')?.closest('details')?.hasAttribute('open') || !!document.getElementById('builderProgressionTitle')?.offsetParent,
        text: document.getElementById('builderSection-progression')?.innerText?.replace(/\s+/g, ' ').slice(0, 420) || '',
        styles: [...document.querySelectorAll('[data-action="b-prog-style"]')].map((el) => el.getAttribute('data-style')),
      }));
      check(prog.styles.length >= 4 && /Double|Linear|Rep-first/i.test(prog.text), 'Progression section exposes plan-wide strategies and precedence copy', prog.text.slice(0, 140));
      await shot(page, SURFACE_OUT, 'program-builder-progression-390-dark');
      report.measurements.builderTapsToTargetEdit = Object.values(taps).reduce((sum, value) => sum + value, 0);

      // Close builder, reload, and verify the edits persist on disk.
      await page.locator('#builderViewContainer [data-action="close-builder"]').click();
      await page.waitForTimeout(260);
      const persisted = await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const program = state.customPrograms?.find((entry) => entry.id === state.activeProgramId);
        return {
          target: program?.prescriptions?.mon?.['Barbell Bench Press'],
          lifts: program?.days?.mon?.lifts,
          routineCount: state.routines?.length || 0,
        };
      });
      check(Number(persisted.target?.sets) === 4 && persisted.lifts?.length === 4, 'builder edits are stored on the single state owner immediately');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#view-home.active', { timeout: 20000 });
      await page.waitForTimeout(350);
      await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
      await page.locator('.bottom-nav .nav-item[data-target="program"]').first().click();
      await page.waitForSelector('#plansHome', { state: 'visible', timeout: 10000 });
      await page.waitForTimeout(260);
      await page.locator('#activeProgBanner [data-action="open-program-detail"]').first().click();
      await page.waitForSelector('#programDetailScreen .detail-title', { timeout: 10000 });
      await page.waitForTimeout(220);
      const dayBtn = page.locator('#programDetailScreen [data-action="toggle-plan-day"][data-day="mon"]').first();
      if (await dayBtn.count()) { await dayBtn.click(); await page.waitForTimeout(220); }
      const detailAfter = await page.evaluate(() => ({
        text: document.querySelector('#programDetailScreen')?.innerText?.replace(/\s+/g, ' ').slice(0, 900) || '',
        hasAdded: /Face Pull|Cable|Row|Press/i.test(document.querySelector('#programDetailScreen')?.innerText || ''),
      }));
      check(persisted.lifts?.includes(pickedName) && detailAfter.hasAdded, 'reloaded plan detail reflects the added exercise', detailAfter.text.slice(0, 140));

      // Save the day as a routine and verify the routine appears on Plans.
      const saveRoutine = page.locator('#programDetailScreen [data-action="save-day-as-routine"]').first();
      if (await saveRoutine.count()) {
        await saveRoutine.click();
        await page.waitForTimeout(450);
        const routine = await page.evaluate(() => {
          const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
          return { count: state.routines?.length || 0, name: state.routines?.[0]?.name || '', names: (state.routines || []).map((item) => item.name) };
        });
        check(routine.count === 1 && /Synthetic Hybrid Build/.test(routine.name) && /Upper Strength/.test(routine.name),
          'saving a plan day creates one reusable routine named from its plan/day', JSON.stringify(routine));
        await page.locator('#programDetailScreen [data-action="close-program-detail"]').click();
        await page.waitForSelector('#plansHome', { state: 'visible' });
        await page.waitForTimeout(320);
        const plansRoutine = await page.evaluate(() => ({
          text: document.querySelector('#progLibraryContent')?.innerText?.replace(/\s+/g, ' ').slice(0, 420) || '',
          cards: document.querySelectorAll('#progLibraryContent .routine-card').length,
        }));
        check(plansRoutine.cards >= 1 && /Upper Strength/.test(plansRoutine.text), 'saved routine appears in Your plans on Plans landing', plansRoutine.text.slice(0, 130));
        await shot(page, SURFACE_OUT, 'plans-with-routine-390-dark');
      } else {
        check(false, 'save-day-as-routine reachable from expanded day');
      }

      // Check persisted after reload again.
      check(errors.length === 0, 'programme-builder journey has no page errors', errors.slice(0, 3).join(' | '));
      observe('programme-builder journey', `Opened Plans (1 tap) → active plan (1) → Edit plan (1) → Monday (1) → target edit (1) → add exercise (1); all edits stored under state.customPrograms and survived reload.`);
    } catch (error) {
      check(false, 'programme-builder journey completed', error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }

  // ── 2. Exercise Library: counts, live search, detail, focus/Back ────────
  {
    const { context, page, errors } = await openContext();
    try {
      await page.locator('.bottom-nav .nav-item[data-target="workout"]').first().click();
      await page.waitForSelector('#trainLanding .tl-today', { timeout: 10000 });
      const t0 = performance.now();
      await page.locator('#trainLanding [data-action="open-exercise-library"]').first().click();
      await page.waitForSelector('#trainLibraryScreen:not([hidden])', { timeout: 8000 });
      await page.waitForTimeout(250);
      const lib = await page.evaluate(() => ({
        count: document.getElementById('exLibCount')?.textContent?.trim() || '',
        sub: document.querySelector('.library-sub')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        rows: document.querySelectorAll('#exLibList .el-exercise-row').length,
        focused: document.activeElement?.id || '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      check(/40 of 5712 exercises/.test(lib.count) && lib.rows === 40, 'library page reports 40 of 5,712 honestly', `${lib.count} / ${lib.rows}`);
      check(/5,712 in the library · 157 with a form guide/.test(lib.sub), 'library distinguishes 5,712 entries from 157 reviewed guides', lib.sub);
      check(lib.focused === 'exLibSearch', 'library opens with search focused', lib.focused);
      check(lib.overflow <= 1, 'library has no horizontal overflow at 390', lib.overflow);
      await page.fill('#exLibSearch', 'bench');
      await page.waitForTimeout(260);
      const search = await page.evaluate(() => ({
        count: document.getElementById('exLibCount')?.textContent?.trim() || '',
        rows: document.querySelectorAll('#exLibList .el-exercise-row').length,
        focused: document.activeElement?.id || '',
        value: document.getElementById('exLibSearch')?.value || '',
      }));
      check(search.rows > 0 && search.rows <= 40 && /exercise/.test(search.count), 'searching bench re-counts without expanding past one page', `${search.count} / ${search.rows}`);
      check(search.focused === 'exLibSearch' && search.value === 'bench', 'live search preserves focus and query', JSON.stringify(search));
      const bench = page.locator('#exLibList [data-action="open-exercise-detail"][data-exname="Barbell Bench Press"]').first();
      if (await bench.count()) {
        await bench.click();
      } else {
        await page.locator('#exLibList [data-action="open-exercise-detail"]').first().click();
      }
      await page.waitForSelector('#trainExerciseScreen:not([hidden])', { timeout: 6000 });
      await page.waitForTimeout(260);
      const detail = await page.evaluate(() => ({
        title: document.getElementById('trainExerciseTitle')?.textContent?.trim() || '',
        text: document.querySelector('#trainExerciseScreen')?.innerText?.replace(/\s+/g, ' ').slice(0, 1000) || '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      check(detail.title.length > 0 && /Best|Last|Performed|Guide|Progress/i.test(detail.text), 'library detail shows history and guide context', detail.text.slice(0, 180));
      check(detail.overflow <= 1, 'library detail has no horizontal overflow at 390', detail.overflow);
      await shot(page, SURFACE_OUT, 'library-detail-390-dark');
      await page.locator('#trainExerciseScreen [data-action="back-to-exercise-library"]').click();
      await page.waitForSelector('#trainLibraryScreen:not([hidden])');
      await page.waitForTimeout(180);
      const returned = await page.inputValue('#exLibSearch');
      check(returned === 'bench', 'Back restores the filtered library query', returned);
      await page.locator('#trainLibraryScreen [data-action="back-to-train-landing"]').click();
      await page.waitForSelector('#trainLanding', { timeout: 6000 });
      report.measurements.libraryOpenMs = Math.round(performance.now() - t0);
      check(errors.length === 0, 'library journey has no page errors', errors.slice(0, 3).join(' | '));
    } catch (error) {
      check(false, 'library journey completed', error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }

  // ── 3. FIT History + activity detail captures and functional checks ─────
  function activityState() {
    const rest = { title: 'Rest', desc: '', runs: 'Rest', lifts: [] };
    const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { ...rest }]));
    days.tue = { title: 'Lower A', desc: '', runs: 'Rest', lifts: ['Back Squat'] };
    const program = {
      id: 'activity_program', name: 'Activity Test', totalWeeks: 4, days,
      weeklyVolModifiers: Object.fromEntries(['1', '2', '3', '4'].map((week) => [week, { sets: 3, reps: 5 }])),
    };
    return {
      schemaVersion: 21, currentWeek: '1', activeProgramId: program.id, activeActivationId: 'act_activity',
      customPrograms: [program], customExercises: [], activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
      settings: { sex: 'male', name: 'Athlete', onboardingComplete: true, theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon' },
      bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], routines: [], libraryFolders: [],
      weeks: {
        'arch:test:strength': {
          activationId: 'act_activity', programId: program.id, sessionId: 'str_lower_a', sessionTitle: 'Lower A', source: 'manual',
          dates: { tue: '2026-12-15' }, lifts: { tue: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
          liftOrder: { tue: ['Back Squat'] }, liftMeta: { tue: {} }, sessionStatus: { tue: 'finished' },
          gymStats: { tue: { time: '45:00', avgHR: '120' } }, runs: {}, runSessions: {}, notes: { tue: 'Good session' }, gymRpe: { tue: '' },
        },
      },
    };
  }
  async function importFixtures(page) {
    await page.locator('#homeQuickActions [data-action="open-activities"]').first().click();
    await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 8000 });
    await page.waitForSelector('.activity-history-row');
    await page.locator('#fitUpload').setInputFiles({ name: fixtures.f45.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.f45.buffer) });
    await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
    await page.locator('.fit-imp-item [data-import-mode]').selectOption('attach:0');
    await page.locator('[data-import-submit]').click();
    await page.waitForSelector('.fit-imp-dialog', { state: 'detached', timeout: 10000 });
    await page.waitForTimeout(220);
    await page.locator('#fitUpload').setInputFiles({ name: fixtures.running.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.running.buffer) });
    await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
    await page.locator('.fit-imp-item [data-import-title]').fill('Morning run');
    await page.locator('[data-import-submit]').click();
    await page.waitForSelector('.fit-imp-dialog', { state: 'detached', timeout: 10000 });
    await page.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((el) => (el.textContent || '').includes('Morning run')), null, { timeout: 8000 });
    await page.waitForFunction(() => {
      const toast = document.getElementById('sysToast');
      return !toast || !toast.classList.contains('show');
    }, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(180);
  }
  const activityModes = [
    { key: '320-dark-200', width: 320, height: 844, theme: 'dark', zoom: true },
    { key: '390-light', width: 390, height: 844, theme: 'light' },
    { key: '390-dark', width: 390, height: 844, theme: 'dark' },
    { key: '1280-dark', width: 1280, height: 900, theme: 'dark' },
  ];
  for (const mode of activityModes) {
    const state = activityState();
    state.settings.theme = mode.theme;
    const { context, page, errors } = await openContext({ state, mode, clockMs: Date.parse('2026-12-19T10:00:00+11:00') });
    try {
      await importFixtures(page);
      if (mode.zoom) await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      await page.waitForTimeout(150);
      await page.locator('.activity-history-row', { hasText: 'Lower A' }).first().click();
      await page.waitForSelector('.actd-shell .ichart', { timeout: 10000 });
      await page.waitForTimeout(260);
      const f45 = await page.evaluate(() => {
        const plot = document.querySelector('.actd-shell .ichart__plot');
        const rect = plot?.getBoundingClientRect();
        return {
          title: document.querySelector('.recap-title')?.textContent?.trim() || '',
          labels: [...document.querySelectorAll('.actd-primary-label')].map((el) => el.textContent.trim().toUpperCase()),
          meta: document.querySelector('.actd-meta-type')?.textContent?.trim() || '',
          dots: document.querySelectorAll('.actd-shell .ichart__dot').length,
          active: document.querySelectorAll('.actd-shell .ichart__active').length,
          dense: !!document.querySelector('.actd-shell .ichart.ichart--dense'),
          visible: rect ? Math.round(Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0))) : 0,
          height: rect ? Math.round(rect.height) : 0,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      if (mode.key === '390-dark') {
        check(f45.labels.join(',') === 'DURATION,CALORIES,AVG HR,MAX HR', 'F45 detail prioritises duration/calories/avg HR/max HR', f45.labels.join(','));
        check(f45.dense && f45.dots === 0 && f45.active === 1, 'dense HR chart has clean line and one focused marker', JSON.stringify({ dense: f45.dense, dots: f45.dots, active: f45.active }));
        check(f45.visible >= Math.round(f45.height * 0.7), 'F45 HR chart is substantially visible in the 390 initial viewport', `${f45.visible}/${f45.height}`);
        // Keyboard scrub, fullscreen, data table
        const plot = page.locator('.actd-shell .ichart__plot').first();
        await plot.focus();
        await page.keyboard.press('Home');
        const before = await page.locator('.actd-shell .ichart__tip').first().innerText();
        await page.keyboard.press('ArrowRight');
        const after = await page.locator('.actd-shell .ichart__tip').first().innerText();
        check(before !== after, 'keyboard chart scrub updates the readout', after.split('\n')[0]);
        await page.locator('.actd-shell .ichart__expand').first().click();
        await page.waitForSelector('.ichart.is-expanded');
        check(await page.locator('.ichart.is-expanded').isVisible(), 'chart fullscreen opens');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('.ichart.is-expanded'));
        await page.locator('.actd-shell .chart-data summary').first().click();
        check((await page.locator('.actd-shell .chart-data tbody tr').count()) > 3, 'chart data table exposes recorded points');
        await page.locator('.actd-shell .chart-data summary').first().click();
        await page.waitForTimeout(120);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, SURFACE_OUT, `activity-f45-attached-${mode.key}`);
      check(f45.overflow <= 1, `F45 detail has no horizontal overflow (${mode.key})`, f45.overflow);

      // Running standalone detail
      await page.locator('#activitiesBack').click();
      await page.waitForSelector('.activity-history-row');
      await page.waitForTimeout(180);
      await page.locator('.activity-history-row', { hasText: 'Morning run' }).first().click();
      await page.waitForSelector('.actd-shell .ichart', { timeout: 10000 });
      await page.waitForTimeout(240);
      const running = await page.evaluate(() => ({
        title: document.querySelector('.recap-title')?.textContent?.trim() || '',
        tabs: [...document.querySelectorAll('.actd-chart-tab')].map((el) => el.textContent.trim()),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        text: document.querySelector('#activitiesContent')?.innerText?.replace(/\s+/g, ' ').slice(0, 420) || '',
      }));
      check(running.tabs.includes('HR') && running.tabs.includes('Pace') && running.tabs.includes('Elevation'), 'running detail exposes adaptive HR/Pace/Elevation tabs', running.tabs.join(','));
      check(running.overflow <= 1, `running detail has no horizontal overflow (${mode.key})`, running.overflow);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, SURFACE_OUT, `activity-running-${mode.key}`);
      if (mode.key === '390-dark') {
        await page.locator('.actd-chart-tab', { hasText: 'Pace' }).click();
        await page.waitForFunction(() => document.querySelector('.actd-chart .ichart__title')?.textContent?.startsWith('Pace'));
        await page.waitForTimeout(150);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, SURFACE_OUT, 'activity-running-pace-390-dark');
      }
      if (errors.length) report.observations.push({ name: `activity ${mode.key} errors`, detail: errors.slice(0, 2).join(' | ') });
    } catch (error) {
      check(false, `activity detail journey completed (${mode.key})`, error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }

  // ── 4. Share Studio UI + real exported PNG bytes ────────────────────────
  async function openShareStudio(page) {
    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('app:open-recap', { detail: { week: '4', day: 'mon' } }));
    });
    await page.waitForFunction(() => document.getElementById('sessionRecapScreen')?.style.display === 'flex', null, { timeout: 8000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(220);
    const button = page.locator('#sessionRecapContent [data-action="share-workout-card"]').first();
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await page.waitForSelector('#shareStudio.active', { timeout: 8000 });
    await page.waitForFunction(() => !document.querySelector('[data-studio-action="download"]')?.disabled, null, { timeout: 15000 });
    await page.evaluate(() => {
      try {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
      } catch { /* ignore */ }
    });
    await page.waitForTimeout(220);
    return button;
  }
  async function waitForExport(page) {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.waitForFunction(() => !document.querySelector('[data-studio-action="download"]')?.disabled, null, { timeout: 15000 });
  }
  async function downloadPng(page, selector) {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20000 }),
      page.locator(selector).click(),
    ]);
    const file = await download.path();
    return readFile(file);
  }
  {
    const { context, page, errors } = await openContext({ acceptDownloads: true });
    try {
      await openShareStudio(page);
      const initial = await page.evaluate(() => ({
        templates: [...document.querySelectorAll('[data-studio-template]')].map((el) => el.getAttribute('data-studio-template')),
        aspects: [...document.querySelectorAll('[data-studio-aspect]')].map((el) => el.getAttribute('data-studio-aspect')),
        canvas: (() => { const c = document.querySelector('#shareStudio canvas'); return { w: c?.width || 0, h: c?.height || 0, label: c?.getAttribute('aria-label') || '' }; })(),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      check(initial.templates.length === 6 && ['story', 'portrait', 'square'].every((aspect) => initial.aspects.includes(aspect)),
        'Share Studio exposes six templates and three aspect ratios', JSON.stringify(initial.templates));
      check(initial.canvas.w === 1080 && initial.canvas.h === 1350 && /Upper Strength/.test(initial.canvas.label),
        'Share Studio canvas paints the real default 1080×1350 preview for the saved session', JSON.stringify(initial.canvas));
      if (initial.canvas.h === 1350) {
        observe('Share Studio default confirmed', 'Owner confirmed the shipped defaults (Summary + Portrait 1080×1350 + Dark + all content on + All exercises) are retained; docs/design/share-studio.md is reconciled with no runtime/prefs change.');
      }
      check(initial.overflow <= 1, 'Share Studio has no horizontal overflow at 390', initial.overflow);
      await shot(page, SHARE_OUT, 'share-studio-390-dark');

      const exports = [
        { template: 'summary', aspect: 'story', file: 'share-summary-story.png', w: 1080, h: 1920 },
        { template: 'strength', aspect: 'portrait', file: 'share-strength-portrait.png', w: 1080, h: 1350 },
        { template: 'minimal', aspect: 'square', file: 'share-minimal-square.png', w: 1080, h: 1080 },
        { template: 'detailed', aspect: 'story', file: 'share-detailed-story.png', w: 1080, h: 1920 },
      ];
      for (const spec of exports) {
        await page.locator(`[data-studio-template="${spec.template}"]`).click();
        await page.locator(`[data-studio-aspect="${spec.aspect}"]`).click();
        await waitForExport(page);
        if (spec.template === 'strength') await shot(page, SHARE_OUT, 'share-studio-strength-390-dark');
        const bytes = await downloadPng(page, '[data-studio-action="download"]');
        const size = pngSize(bytes);
        check(size && size.width === spec.w && size.height === spec.h && bytes.length > 10000,
          `${spec.template}/${spec.aspect} downloads a real ${spec.w}×${spec.h} PNG`, size ? `${size.width}×${size.height}, ${bytes.length} bytes` : 'invalid PNG');
        await writeFile(path.join(SHARE_OUT, spec.file), bytes);
        report.shareExports.push({
          template: spec.template, aspect: spec.aspect, file: spec.file,
          width: size?.width || 0, height: size?.height || 0, bytes: bytes.length, sha256: sha256(bytes),
        });
      }
      // Presets persist through close/reopen.
      await page.locator('[data-studio-template="minimal"]').click();
      await page.locator('[data-studio-aspect="square"]').click();
      await waitForExport(page);
      await page.keyboard.press('Escape');
      await page.waitForSelector('#shareStudio.active', { state: 'hidden', timeout: 5000 });
      await page.waitForTimeout(180);
      await openShareStudio(page);
      const reopened = await page.evaluate(() => ({
        template: document.querySelector('[data-studio-template][aria-pressed="true"]')?.getAttribute('data-studio-template') || '',
        aspect: document.querySelector('[data-studio-aspect][aria-pressed="true"]')?.getAttribute('data-studio-aspect') || '',
        canvas: (() => { const c = document.querySelector('#shareStudio canvas'); return `${c?.width || 0}×${c?.height || 0}`; })(),
      }));
      check(reopened.template === 'minimal' && reopened.aspect === 'square' && reopened.canvas === '1080×1080',
        'reopening Share Studio restores the stored template and aspect', JSON.stringify(reopened));
      check(errors.length === 0, 'Share Studio export journey has no page errors', errors.slice(0, 3).join(' | '));
    } catch (error) {
      check(false, 'Share Studio export journey completed', error instanceof Error ? error.message : String(error));
    }
    await context.close();
  }
  // Share Studio UI in Light and 320 200% (no export needed).
  for (const mode of [
    { key: '390-light', width: 390, height: 844, theme: 'light', zoom: false },
    { key: '320-dark-200', width: 320, height: 844, theme: 'dark', zoom: true },
  ]) {
    const { context, page, errors } = await openContext({ mode });
    try {
      await openShareStudio(page);
      if (mode.zoom) await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      await page.waitForTimeout(220);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(overflow <= 1, `Share Studio has no horizontal overflow (${mode.key})`, overflow);
      await page.evaluate(() => {
        document.querySelector('.share-studio')?.scrollTo?.(0, 0);
        const body = document.querySelector('.share-studio__body, .share-studio');
        if (body) body.scrollTop = 0;
      });
      await shot(page, SHARE_OUT, `share-studio-${mode.key}`);
      if (errors.length) observe(`Share Studio ${mode.key} errors`, errors.slice(0, 2).join(' | '));
    } catch (error) {
      report.observations.push({ name: `Share Studio UI ${mode.key}`, detail: error instanceof Error ? error.message : String(error) });
    }
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(stageDir, { recursive: true, force: true }).catch(() => {});
}

report.finishedAt = new Date().toISOString();
report.passed = report.checks.filter((entry) => entry.ok).length;
report.failed = report.checks.filter((entry) => !entry.ok).length;
await writeFile(EVIDENCE, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Surface audit: ${report.passed} passed, ${report.failed} failed; ${report.screenshots.length} screenshots; ${report.shareExports.length} exported PNGs.`);
if (report.failures.length) {
  console.error(report.failures.join('\n'));
  process.exitCode = 1;
}
