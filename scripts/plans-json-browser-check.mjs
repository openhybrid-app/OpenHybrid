// =============================================================================
// PLANS / JSON IMPORT BROWSER CHECK
// Proves the simplified two-tab Plans page and importing a portable plan file
// into My Plans without overwriting a shared/catalog program.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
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
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const planFile = {
  format: 'openhybrid-plan',
  version: 1,
  exportedAt: '2026-11-20T00:00:00.000Z',
  plan: {
    name: 'Imported Test Block',
    totalWeeks: 4,
    days: {
      mon: { title: 'Push', badge: 'Push', lifts: ['Bench Press'], runs: 'Rest', desc: '' },
      wed: { title: 'Pull', badge: 'Pull', lifts: ['Barbell Row'], runs: 'Rest', desc: '' },
    },
    weeklyVolModifiers: { 1: { sets: 4, reps: 6, intensityLabel: 'Build' } },
  },
};
const planPath = path.join(os.tmpdir(), `openhybrid-plan-${process.pid}.json`);
await writeFile(planPath, JSON.stringify(planFile, null, 2));

const openGymFile = {
  opengym_plan: 1,
  exported: '2026-11-20',
  name: 'Upper / Lower',
  unit: 'kg',
  week: { 1: ['upper'], 2: ['lower'] },
  routines: [
    { id: 'upper', name: 'Upper A', ex: [{ id: '0289', sets: 3, reps: 12, weight: 30, restSec: 90 }] },
    { id: 'lower', name: 'Lower A', ex: [{ id: '0043', sets: 3, reps: 6, weight: 112.5, restSec: 240 }] },
  ],
  customEx: [],
};
const openGymPath = path.join(os.tmpdir(), `opengym-plan-${process.pid}.json`);
await writeFile(openGymPath, JSON.stringify(openGymFile, null, 2));

const adjustedPlanFile = {
  format: 'openhybrid-plan',
  version: 1,
  exportedAt: '2026-11-20T00:00:00.000Z',
  plan: {
    name: 'Adjusted Plan',
    totalWeeks: 200,
    extra: 'ignored field',
    progressionStyle: 'mystery',
    days: {
      mon: { title: 'Push', lifts: ['Bench Press', '__proto__', ''], runs: 'Rest' },
      tue: { title: 5, lifts: [] },
    },
    prescriptions: {
      mon: {
        'Bench Press': { sets: 99, reps: '  12 ', restSec: 5000, weight: 9999, targetRirMin: 9, targetRirMax: 1 },
        'Ghost Lift': { sets: 3, reps: '10' },
      },
    },
    weeklyVolModifiers: { 1: { sets: 4, reps: 6, intensityLabel: 5, deload: 'yes' }, 120: { sets: 3 }, bad: { sets: 3 } },
  },
};
const adjustedPlanPath = path.join(os.tmpdir(), `openhybrid-adjusted-plan-${process.pid}.json`);
await writeFile(adjustedPlanPath, JSON.stringify(adjustedPlanFile, null, 2));

const state = {
  schemaVersion: 12, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_plan',
  weekStartedAt: '2026-11-16',
  activations: [{ id: 'act_plan', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: '2026-10-26' }],
  settings: { sex: 'male',
    name: 'Browser', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true,
    fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true },
    bandWeights: { L: 10, M: 20, H: 30 }, equipmentProfiles: [],
  },
  customPrograms: [], weeks: { '1': { activationId: 'act_plan', programId: 'hybrid_engine', dates: {}, lifts: {}, runs: {}, sessionStatus: {}, sessionSummary: {}, runSessions: {}, liftOrder: {}, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {} } },
  bodyWeightLog: [], wellnessLog: [], healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  hybridScore: { history: [], xp: 0, lastRecordedDate: null }, loadMetrics: { atl: 0, ctl: 0 },
};

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => { if (condition) console.log(`  ok · ${label}`); else { failures.push(label); console.error(`FAIL: ${label}`); } };
try {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney', acceptDownloads: true });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, Date.parse('2026-11-20T09:00:00+11:00'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekStrip');
  await page.click('.nav-item[data-target="program"]');
  await page.waitForSelector('#programLibraryScreen');

  const tabs = await page.locator('#progLibraryTabs').count();
  ok(tabs === 0, 'the old two-tab bar is gone');
  ok(await page.locator('#plansTabs [data-tab="my"]').isVisible() && await page.locator('#plansTabs [data-tab="discover"]').isVisible()
    && await page.locator('#plansTabs [data-tab="routines"]').isVisible(), 'Plans Studio exposes My plans, Discover and Routines tabs');
  ok(await page.locator('#plansHome').isVisible(), 'Plans opens on the Studio home surface');
  const homeText = await page.locator('#progLibraryContent').innerText();
  ok(/your plans/i.test(homeText), 'the home names Your plans');
  ok(/no saved or personal plans yet/i.test(homeText), 'an empty library says so');
  ok(await page.locator('#plansHome [data-action="open-browse"]').first().isVisible(), 'Browse is reachable from the home');

  const beforePreview = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  await page.setInputFiles('#planImportFile', planPath);
  await page.waitForSelector('.cmodal-overlay');
  const previewText = await page.locator('.cmodal').innerText();
  ok(/Imported Test Block · 4 weeks · 2 training days/.test(previewText), 'plan import opens a preview naming the plan summary');
  ok(/No normalization changes are needed\./.test(previewText), 'clean plan preview says no normalization changes are needed');
  ok(/Nothing is saved until you confirm\./.test(previewText), 'preview states nothing is saved until confirm');
  const beforeConfirm = await page.evaluate((key) => ({
    raw: localStorage.getItem(key),
    count: (JSON.parse(localStorage.getItem(key) || '{}').customPrograms || []).filter((p) => p.name === 'Imported Test Block').length,
  }), STORAGE_KEY);
  ok(beforeConfirm.raw === beforePreview && beforeConfirm.count === 0, 'plan import writes nothing before confirmation');
  ok((await page.locator('.cmodal__btn--ok').innerText()).trim() === 'Import plan', 'clean plan confirm names the action');
  await page.click('.cmodal__btn--ok');
  await page.waitForFunction(() => document.querySelector('#progLibraryContent')?.textContent?.includes('Imported Test Block'));
  ok(/your plans/i.test(await page.locator('#progLibraryContent').innerText()), 'import lands in Your plans');
  ok(await page.locator('#progLibraryContent .plan-row').count() > 0, 'the imported plan is a manageable row');
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
  const imported = saved.customPrograms?.find((program) => program.name === 'Imported Test Block');
  ok(!!imported, 'the imported plan is persisted as a custom program');
  ok(imported?.days?.mon?.lifts?.[0] === 'Bench Press', 'the imported plan kept its training days');

  await page.click('#progLibraryContent .plan-row__open[data-program-id]');
  await page.waitForFunction(() => document.getElementById('programDetailScreen')?.style.display !== 'none');
  await page.click('[data-action="open-program-menu"]');
  await page.waitForSelector('.action-menu');
  ok(/Export plan \(.json\)/.test(await page.locator('.action-menu').innerText()), 'program detail offers the portable JSON export');
  await page.keyboard.press('Escape');

  // PL6: a plan day can be saved as a routine without logging it first.
  const dayKey = await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key) || '{}');
    const program = (state.customPrograms || []).find((p) => p.name === 'Imported Test Block');
    return Object.keys(program?.days || {}).find((d) => (program.days[d].lifts || []).length) || null;
  }, STORAGE_KEY);
  if (dayKey) {
    await page.click(`#programDetailScreen [data-action="toggle-plan-day"][data-day="${dayKey}"]`);
    await page.click(`#programDetailContent [data-action="save-day-as-routine"][data-day="${dayKey}"]`);
    await page.waitForTimeout(300);
    const routines = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').routines || [], STORAGE_KEY);
    ok(routines.length === 1, 'a plan day saves as a routine');
    ok(!!routines[0]?.prescriptions?.[dayKey], 'the saved routine keeps the day\'s targets');
  } else {
    ok(false, 'the imported plan has no training day to save');
  }

  await page.click('#activitiesBack').catch(() => {});
  await page.setInputFiles('#planImportFile', openGymPath);
  await page.waitForFunction(() => document.querySelector('#progLibraryContent')?.textContent?.includes('Upper / Lower'));
  const withOpenGym = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
  const importedOpenGym = withOpenGym.customPrograms?.find((program) => program.name === 'Upper / Lower');
  ok(!!importedOpenGym, 'an openGym plan imports as a custom program');
  ok(importedOpenGym?.days?.mon?.lifts?.[0] === 'Dumbbell Bench Press', 'the openGym id resolves to a real exercise');
  ok(importedOpenGym?.prescriptions?.mon?.['Dumbbell Bench Press']?.sets === 3, 'the per-exercise prescription is kept');

  // V1-PROGRAM-JSON-SILENT: adjustment report preview, cancel zero-writes,
  // duplicate warning with explicit choice and failed-save rollback.
  const storedBeforeAdjusted = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  await page.setInputFiles('#planImportFile', adjustedPlanPath);
  await page.waitForSelector('.cmodal-overlay');
  const adjustedText = await page.locator('.cmodal').innerText();
  ok(/Adjusted Plan · 104 weeks · 1 training day/.test(adjustedText),
    'adjusted preview names the plan after normalization summary');
  ok(/normalization adjustments will be applied:/.test(adjustedText),
    'adjusted preview reports the count of normalization adjustments');
  ok(/totalWeeks: 200 → 104 — clamped to the maximum of 104 weeks/.test(adjustedText),
    'adjustment report shows original → used and reason for totalWeeks');
  ok(/prescriptions\.mon\.Bench Press\.sets: 99 → 20 — sets rounded\/clamped to 1–20/.test(adjustedText),
    'adjustment report shows original → used and reason for a prescription');
  ok(/prescriptions\.mon\.Bench Press\.restSec: 5000 → 900/.test(adjustedText),
    'adjustment report shows rest clamp');
  ok(/prescriptions\.mon\.Bench Press\.weight: 9999 → 500/.test(adjustedText),
    'adjustment report shows weight clamp');
  ok(/prescriptions\.mon\.Ghost Lift: .* → \(none\) — exercise is not on this day; target omitted/.test(adjustedText),
    'adjustment report names a dropped orphan prescription');
  ok(/plan\.extra: "ignored field" → \(none\) — unsupported field ignored/.test(adjustedText),
    'adjustment report names an unsupported field instead of silently discarding it');
  ok(/progressionStyle: "mystery" → \(none\) — unsupported progression style; omitted/.test(adjustedText),
    'adjustment report names an unsupported progression style');
  ok(/Nothing is saved until you confirm\./.test(adjustedText), 'adjusted preview repeats the no-writes-until-confirm rule');
  await page.click('.cmodal__btn--cancel');
  await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'));
  const afterCancel = await page.evaluate((key) => ({
    raw: localStorage.getItem(key),
    count: (JSON.parse(localStorage.getItem(key) || '{}').customPrograms || []).filter((p) => p.name === 'Adjusted Plan').length,
  }), STORAGE_KEY);
  ok(afterCancel.raw === storedBeforeAdjusted && afterCancel.count === 0,
    'cancelling the adjusted plan preview writes nothing');

  await page.setInputFiles('#planImportFile', adjustedPlanPath);
  await page.waitForSelector('.cmodal-overlay');
  await page.click('.cmodal__btn--ok');
  await page.waitForFunction(() => document.querySelector('#progLibraryContent')?.textContent?.includes('Adjusted Plan'));
  const adjustedStored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
  const adjustedProgram = adjustedStored.customPrograms?.find((p) => p.name === 'Adjusted Plan');
  ok(!!adjustedProgram && adjustedProgram.totalWeeks === 104, 'confirmed adjusted plan persists its clamped week count');
  ok(adjustedProgram?.days?.mon?.lifts?.length === 1 && adjustedProgram.days.mon.lifts[0] === 'Bench Press',
    'confirmed adjusted plan drops invalid/unsafe exercise names');
  ok(adjustedProgram?.prescriptions?.mon?.['Bench Press']?.sets === 20
    && adjustedProgram.prescriptions.mon['Bench Press'].reps === '12'
    && adjustedProgram.prescriptions.mon['Bench Press'].restSec === 900
    && adjustedProgram.prescriptions.mon['Bench Press'].weight === 500
    && adjustedProgram.prescriptions.mon['Bench Press'].targetRirMin === undefined,
  'confirmed adjusted plan stores the reported normalized prescriptions');
  ok(adjustedProgram?.prescriptions?.mon?.['Ghost Lift'] === undefined && adjustedProgram?.extra === undefined
    && adjustedProgram?.progressionStyle === undefined,
  'confirmed adjusted plan omits dropped orphan targets and unsupported fields');
  ok(adjustedProgram?.weeklyVolModifiers?.['1']?.intensityLabel === ''
    && adjustedProgram.weeklyVolModifiers['1'].deload === true,
  'confirmed adjusted plan applies reported weekly modifier normalizations');

  await page.setInputFiles('#planImportFile', adjustedPlanPath);
  await page.waitForSelector('.cmodal-overlay');
  const duplicateText = await page.locator('.cmodal').innerText();
  const duplicateLabel = (await page.locator('.cmodal__btn--ok').innerText()).trim();
  ok(/Duplicate warning: "Adjusted Plan" already matches this plan content/.test(duplicateText),
    'duplicate import warns that the same normalized plan content already exists');
  ok(/Choose Import another copy to add a second copy, or Cancel/.test(duplicateText),
    'duplicate warning offers an explicit import-another-copy or cancel choice');
  ok(duplicateLabel === 'Import another copy', `duplicate confirm label is explicit (${duplicateLabel})`);
  await page.click('.cmodal__btn--cancel');
  await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'));
  const afterDuplicateCancel = await page.evaluate((key) => (JSON.parse(localStorage.getItem(key) || '{}').customPrograms || [])
    .filter((p) => p.name === 'Adjusted Plan').length, STORAGE_KEY);
  ok(afterDuplicateCancel === 1, 'cancelling the duplicate warning keeps one existing copy');

  // Failed local save: confirm rolls back memory and leaves storage untouched.
  await page.setInputFiles('#planImportFile', adjustedPlanPath);
  await page.waitForSelector('.cmodal-overlay');
  const beforeFail = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  await page.evaluate(() => {
    window.__m2PlanSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function throwQuota() { throw new Error('quota'); };
  });
  await page.click('.cmodal__btn--ok');
  await page.waitForFunction(() => /could not be saved/i.test(document.getElementById('sysToast')?.innerText || ''), null, { timeout: 5000 });
  await page.evaluate(() => { Storage.prototype.setItem = window.__m2PlanSetItem; delete window.__m2PlanSetItem; });
  const afterFail = await page.evaluate(async (key) => {
    const state = await import('./js/state.js');
    return {
      raw: localStorage.getItem(key),
      storedCount: (JSON.parse(localStorage.getItem(key) || '{}').customPrograms || []).filter((p) => p.name === 'Adjusted Plan').length,
      liveCount: (state.appState.customPrograms || []).filter((p) => p.name === 'Adjusted Plan').length,
    };
  }, STORAGE_KEY);
  ok(afterFail.raw === beforeFail && afterFail.storedCount === 1,
    'failed plan save leaves saved plans untouched');
  ok(afterFail.liveCount === 1, 'failed plan save rolls back the in-memory custom program list');
  await page.evaluate((key) => {
    // Re-sync in-memory state from the untouched saved copy for later assertions.
    return JSON.parse(localStorage.getItem(key) || '{}').customPrograms?.length || 0;
  }, STORAGE_KEY);
  ok(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  await context.close();
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
if (failures.length) {
  console.error(`\nplans-json-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nplans-json-browser-check: PASS — simplified Plans and JSON import.');
