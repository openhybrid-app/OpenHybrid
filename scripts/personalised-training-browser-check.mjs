// =============================================================================
// Personalised Training Intelligence — real-browser contract check.
//
// Covers the new exercise-settings progression controls (effective style,
// source, inherit/reset, preferred effort), optional setup profiles (add,
// rename, select, remove, setup-specific step/ladder), setup stamping and
// no-transfer switching, cancel integrity, and 390/320/200% layouts.
// Screenshots are written only when PERSONALISED_SCREENSHOTS is set.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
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
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse('2026-11-30T09:00:00+11:00');
const SHOT_DIR = process.env.PERSONALISED_SCREENSHOTS
  ? path.resolve(ROOT, process.env.PERSONALISED_SCREENSHOTS)
  : null;
if (SHOT_DIR) await mkdir(SHOT_DIR, { recursive: true });

const program = {
  id: 'pti_demo', name: 'Personalised Strength', totalWeeks: 4,
  dossier: { creator: 'You', focus: 'Strength', philosophy: '' },
  days: {
    mon: { title: 'Upper Body', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press'] },
    tue: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    wed: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    thu: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    fri: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sat: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sun: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
  },
  prescriptions: { mon: { 'Dumbbell Bench Press': { sets: 2, reps: '8–12' } } },
  weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((week) => [
    String(week), { sets: 2, reps: '8–12', intensityLabel: 'Working Sets' },
  ])),
};
const priorSet = (rir) => ({ w: '20', r: '8', c: true, tr: '12', rir, rpe: 10 - rir });
function fixture(theme) {
  return {
    schemaVersion: 20, currentWeek: '2', activeProgramId: 'pti_demo', activeActivationId: 'act_pti',
    weekStartedAt: new Date(CLOCK).toISOString(),
    activations: [{ id: 'act_pti', programId: 'pti_demo', startWeek: 1, status: 'active', startedAt: '2026-11-23T09:00:00+11:00' }],
    settings: {
      sex: 'male', name: 'Alex', theme, onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', fitnessGoal: 'strength', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      progressionGoal: 'strength', progressionStrategy: 'double', progressionIncrement: 2.5,
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Gym', equipment: { dumbbells: true, barbell: true },
        dumbbells: { kg: [10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30], lb: [] },
        bandWeights: { L: 10, M: 20, H: 30 }, plateSetup: {},
      }],
      activeEquipmentProfileId: 'eqp_default',
    },
    customPrograms: [program],
    weeks: {
      '1': {
        activationId: 'act_pti', programId: 'pti_demo', dates: { mon: '2026-11-23' }, sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Dumbbell Bench Press': [priorSet(3), priorSet(3)] } },
        liftOrder: { mon: ['Dumbbell Bench Press'] }, liftMeta: { mon: {} },
        runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
      },
      '2': {
        activationId: 'act_pti', programId: 'pti_demo', dates: { mon: '2026-11-30' }, sessionStatus: {},
        lifts: { mon: { 'Dumbbell Bench Press': [
          { w: '', r: '', c: false }, { w: '', r: '', c: false },
        ] } },
        liftOrder: { mon: ['Dumbbell Bench Press'] }, liftMeta: { mon: {} },
        runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
      },
    },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], routines: [], weekSchedule: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0 }, loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  };
}

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openCockpit({ width = 390, height = 1000, theme = 'light', scale = 1, stateTransform = null } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: 'Australia/Sydney', colorScheme: theme,
  });
  const seed = fixture(theme);
  if (typeof stateTransform === 'function') stateTransform(seed);
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 }).catch(() => {});
  await enterCockpit(page, { day: 'mon' });
  const start = page.locator('#startWorkoutBtn');
  if (await start.isVisible().catch(() => false)) await start.click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 8000 }).catch(() => {});
  if (scale !== 1) await page.addStyleTag({ content: `html { font-size: ${scale * 100}% !important; }` });
  await page.waitForTimeout(350);
  return { context, page, errors };
}

const storedState = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
const cardFocus = (page) => page.evaluate(() => {
  const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
  return {
    value: card?.querySelector('.cockpit-focus__value')?.textContent?.trim() || '',
    why: card?.querySelector('.cockpit-focus__why')?.textContent?.trim() || '',
    setup: card?.querySelector('[data-exercise-setup]')?.textContent?.trim() || '',
  };
});
const openSettings = async (page) => {
  await page.click('.cockpit-exercise:not(.collapsed) .btn-ex-config');
  await page.waitForSelector('.exercise-config');
  await page.waitForTimeout(120);
};
const saveSettings = async (page) => {
  await page.click('.exercise-config [data-cm="ok"]');
  await page.waitForFunction(() => !document.querySelector('.exercise-config-overlay'), { timeout: 4000 });
  await page.waitForTimeout(250);
};

try {
  const { context, page, errors } = await openCockpit({ width: 390, theme: 'light' });

  // Baseline global Double progression: 20×8 at the range floor chases 9 reps.
  const initial = await cardFocus(page);
  check(/20 kg × 9/.test(initial.value), `expected default Double suggestion at 20 kg × 9, got "${initial.value}"`);
  check(initial.setup === '', 'no setup label should appear for an ordinary athlete');

  await openSettings(page);
  await page.click('#exerciseConfigEffortDetails summary').catch(() => {});
  const labels = await page.evaluate(() => [...document.querySelectorAll('.exercise-config [data-progression-style]')]
    .map((button) => button.textContent.trim()));
  check(labels.join('|') === 'Inherit default|Double|Linear|Rep-first|Autoregulated',
    `unexpected progression choices: ${labels.join('|')}`);
  const initialEffective = await page.evaluate(() => document.querySelector('.exercise-config [data-progression-effective]')?.textContent?.trim() || '');
  check(initialEffective === 'Effective · App default · Double', `unexpected initial effective style: "${initialEffective}"`);
  await page.click('.exercise-config [data-progression-style="linear"]');
  const chosen = await page.evaluate(() => ({
    effective: document.querySelector('.exercise-config [data-progression-effective]')?.textContent?.trim() || '',
    resetHidden: document.querySelector('.exercise-config [data-reset-progression]')?.hidden,
  }));
  check(chosen.effective === 'Effective · This exercise · Linear', `exercise choice did not become effective: "${chosen.effective}"`);
  check(chosen.resetHidden === false, 'Reset to inherit should appear for an explicit choice');
  await page.click('.exercise-config [data-reset-progression]');
  const reset = await page.evaluate(() => ({
    effective: document.querySelector('.exercise-config [data-progression-effective]')?.textContent?.trim() || '',
    resetHidden: document.querySelector('.exercise-config [data-reset-progression]')?.hidden,
    inheritActive: document.querySelector('.exercise-config [data-progression-style="inherit"]')?.classList.contains('is-active'),
  }));
  check(reset.effective === 'Effective · App default · Double' && reset.resetHidden === true && reset.inheritActive,
    `reset did not restore inherited app default (${JSON.stringify(reset)})`);

  // Choose Autoregulated + preferred 1–2 RIR. The prior 20×8 at 3 RIR is now
  // clearly easier than the preferred range, so the logger loads to 22.5 kg.
  await page.click('.exercise-config [data-progression-style="autoregulated"]');
  const effortDetails = page.locator('#exerciseConfigEffortDetails');
  if (!(await effortDetails.evaluate((el) => el.open))) await page.click('#exerciseConfigEffortDetails summary');
  await page.fill('#exerciseConfigEffortMin', '1');
  await page.fill('#exerciseConfigEffortMax', '2');
  const effortCopy = await page.evaluate(() => ({
    summary: document.querySelector('.exercise-config [data-effort-summary]')?.textContent?.trim() || '',
    effective: document.querySelector('.exercise-config [data-effort-effective]')?.textContent?.trim() || '',
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));
  check(effortCopy.summary.includes('1–2 RIR'), `effort summary did not show 1–2 RIR (${JSON.stringify(effortCopy)})`);
  check(/Using this exercise's preferred range: 1–2 RIR/.test(effortCopy.effective), `effort source copy missing (${effortCopy.effective})`);
  check(!effortCopy.overflow, 'exercise settings overflowed horizontally at 390 Light');
  if (SHOT_DIR) {
    await page.locator('.exercise-config').evaluate((el) => { el.scrollTop = 0; });
    await page.screenshot({ path: path.join(SHOT_DIR, 'exercise-progression-390-light.png') });
  }
  await saveSettings(page);

  const afterPrefs = await storedState(page);
  const pref = afterPrefs.settings.exercisePrefs['id:dumbbell_bench_press'];
  check(pref?.progressionStyle === 'autoregulated', `progression style did not persist: ${JSON.stringify(pref)}`);
  check(pref?.targetRirMin === 1 && pref?.targetRirMax === 2, `preferred effort did not persist: ${JSON.stringify(pref)}`);
  const tuned = await cardFocus(page);
  check(/22\.5 kg × 8/.test(tuned.value), `exercise preference did not reach the logger: "${tuned.value}"`);
  check(/easier than the prescribed 1–2 RIR/.test(tuned.why), `logger rationale did not explain preferred effort: "${tuned.why}"`);

  // Optional setup profile creation with a setup-specific increment and ladder.
  await openSettings(page);
  await page.click('#exerciseConfigSetupDetails summary');
  await page.click('.exercise-config [data-setup-add]');
  await page.waitForSelector('#exerciseConfigSetupName');
  await page.fill('#exerciseConfigSetupName', 'Home dumbbells');
  await page.fill('#exerciseConfigSetupIncrement', '5');
  await page.fill('#exerciseConfigSetupLadder', '15, 20, 25');
  if (SHOT_DIR) {
    await page.locator('#exerciseConfigSetupDetails').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(SHOT_DIR, 'exercise-setups-390-light.png') });
  }
  await saveSettings(page);
  const afterSetup = await storedState(page);
  const prefsSetup = afterSetup.settings.exercisePrefs['id:dumbbell_bench_press'];
  const home = prefsSetup.setups?.[0];
  check(/^exs_[a-z0-9]+_[a-z0-9]+$/.test(home?.id || ''), `setup id is not collision-resistant: ${home?.id}`);
  check(prefsSetup.activeSetupId === home?.id, `first setup was not selected: ${JSON.stringify(prefsSetup)}`);
  check(home?.name === 'Home dumbbells' && home?.incrementKg === 5, `setup name/increment wrong: ${JSON.stringify(home)}`);
  check(JSON.stringify(home?.ladder?.kg) === JSON.stringify([15, 20, 25]), `setup ladder wrong: ${JSON.stringify(home?.ladder)}`);
  const setupCard = await cardFocus(page);
  check(setupCard.setup === 'Setup · Home dumbbells', `card did not show the active setup: "${setupCard.setup}"`);
  check(!/22\.5 kg × 8/.test(setupCard.value),
    `switching to a fresh setup transferred the old-load recommendation: "${setupCard.value}"`);

  // Complete one working set under Home; the stamp is frozen on the set.
  await page.fill('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .input-weight-node', '20');
  await page.fill('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .input-reps-node', '8');
  await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .gym-check');
  await page.waitForTimeout(450);
  const stamped = await storedState(page);
  check(stamped.weeks['2'].lifts.mon['Dumbbell Bench Press'][0].setupId === home.id,
    `completed set was not stamped with the active setup: ${JSON.stringify(stamped.weeks['2'].lifts.mon['Dumbbell Bench Press'][0])}`);

  // Add a commercial setup, switch to it, log another row, and verify history
  // for the earlier row is untouched and isolates the two setups.
  await openSettings(page);
  await page.click('#exerciseConfigSetupDetails summary').catch(() => {});
  const setupDetailsOpen = await page.locator('#exerciseConfigSetupDetails').evaluate((el) => el.open);
  if (!setupDetailsOpen) await page.click('#exerciseConfigSetupDetails summary');
  await page.click('.exercise-config [data-setup-add]');
  await page.waitForSelector('#exerciseConfigSetupName');
  await page.fill('#exerciseConfigSetupName', 'Commercial gym');
  await saveSettings(page);
  const afterSecond = await storedState(page);
  const secondPrefs = afterSecond.settings.exercisePrefs['id:dumbbell_bench_press'];
  const commercial = secondPrefs.setups.find((entry) => entry.id !== home.id);
  check(secondPrefs.setups.length === 2 && commercial && secondPrefs.activeSetupId === commercial.id,
    `second setup did not become active: ${JSON.stringify(secondPrefs)}`);
  const commercialCard = await cardFocus(page);
  check(commercialCard.setup === 'Setup · Commercial gym', `card did not update to commercial setup: "${commercialCard.setup}"`);
  await page.fill('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .input-weight-node', '20');
  await page.fill('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .input-reps-node', '8');
  await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .gym-check');
  await page.waitForTimeout(450);
  const twoStamped = await storedState(page);
  const rows = twoStamped.weeks['2'].lifts.mon['Dumbbell Bench Press'];
  check(rows[0].setupId === home.id && rows[1].setupId === commercial.id, `per-set setup stamps wrong: ${JSON.stringify(rows.map((row) => row.setupId))}`);
  if (SHOT_DIR) {
    await page.locator('.cockpit-exercise:not(.collapsed)').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(SHOT_DIR, 'logger-setup-context-390-light.png') });
  }

  // Returning to Home recovers its context; both recorded rows stay untouched.
  await openSettings(page);
  if (!(await page.locator('#exerciseConfigSetupDetails').evaluate((el) => el.open))) {
    await page.click('#exerciseConfigSetupDetails summary');
  }
  await page.click(`.exercise-config [data-setup-select="${home.id}"]`);
  await saveSettings(page);
  const returned = await cardFocus(page);
  check(returned.setup === 'Setup · Home dumbbells', `returning to Home did not recover its context: "${returned.setup}"`);
  const returnedState = await storedState(page);
  check(returnedState.settings.exercisePrefs['id:dumbbell_bench_press'].activeSetupId === home.id, 'active setup did not persist');

  // Rename then remove the inactive commercial setup: archived definition keeps
  // historical stamps resolvable while disappearing from new-set selection.
  await openSettings(page);
  if (!(await page.locator('#exerciseConfigSetupDetails').evaluate((el) => el.open))) {
    await page.click('#exerciseConfigSetupDetails summary');
  }
  await page.click(`.exercise-config [data-setup-select="${commercial.id}"]`);
  await page.fill('#exerciseConfigSetupName', 'Commercial rack');
  await page.click('.exercise-config [data-setup-remove]');
  await saveSettings(page);
  const removed = await storedState(page);
  const removedPrefs = removed.settings.exercisePrefs['id:dumbbell_bench_press'];
  const archived = removedPrefs.setups.find((entry) => entry.id === commercial.id);
  check(archived?.name === 'Commercial rack' && archived?.archived === true, `rename/remove did not archive the setup: ${JSON.stringify(removedPrefs)}`);
  check(removedPrefs.activeSetupId === home.id, `removing the selected setup did not restore the remaining active setup: ${JSON.stringify(removedPrefs)}`);
  check(removed.weeks['2'].lifts.mon['Dumbbell Bench Press'][1].setupId === commercial.id, 'history stamp changed after setup removal');

  // Restore the removed setup: it recovers the exact id, becomes selectable and
  // active again, and the historical stamp keeps its meaning.
  await openSettings(page);
  if (!(await page.locator('#exerciseConfigSetupDetails').evaluate((el) => el.open))) {
    await page.click('#exerciseConfigSetupDetails summary');
  }
  await page.click('#exerciseConfigArchivedSetups summary');
  await page.waitForSelector(`[data-setup-restore="${commercial.id}"]`);
  if (SHOT_DIR) {
    await page.locator('#exerciseConfigSetupDetails').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(SHOT_DIR, 'exercise-setup-restore-390-light.png') });
  }
  await page.click(`[data-setup-restore="${commercial.id}"]`);
  await saveSettings(page);
  const restored = await storedState(page);
  const restoredPrefs = restored.settings.exercisePrefs['id:dumbbell_bench_press'];
  check(restoredPrefs.setups.some((entry) => entry.id === commercial.id && entry.archived !== true && entry.name === 'Commercial rack'),
    `restore did not revive the archived setup: ${JSON.stringify(restoredPrefs)}`);
  check(restoredPrefs.activeSetupId === commercial.id, 'restored setup did not become active');
  check(restored.weeks['2'].lifts.mon['Dumbbell Bench Press'][1].setupId === commercial.id, 'history stamp changed after setup restoration');
  const restoredCard = await cardFocus(page);
  check(restoredCard.setup === 'Setup · Commercial rack', `restored setup did not recover its context: "${restoredCard.setup}"`);

  // Withdrawing a completed set withdraws its setup stamp; re-completing it
  // records the then-active setup rather than keeping the old stamp.
  await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .gym-check');
  await page.waitForTimeout(400);
  const withdrawn = await storedState(page);
  check(withdrawn.weeks['2'].lifts.mon['Dumbbell Bench Press'][1].c === false
    && !('setupId' in withdrawn.weeks['2'].lifts.mon['Dumbbell Bench Press'][1]),
  `unticking did not withdraw the setup stamp: ${JSON.stringify(withdrawn.weeks['2'].lifts.mon['Dumbbell Bench Press'][1])}`);
  await openSettings(page);
  if (!(await page.locator('#exerciseConfigSetupDetails').evaluate((el) => el.open))) {
    await page.click('#exerciseConfigSetupDetails summary');
  }
  await page.click(`.exercise-config [data-setup-select="${home.id}"]`);
  await saveSettings(page);
  await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .gym-check');
  await page.waitForTimeout(450);
  const reStamped = await storedState(page);
  check(reStamped.weeks['2'].lifts.mon['Dumbbell Bench Press'][1].c === true
    && reStamped.weeks['2'].lifts.mon['Dumbbell Bench Press'][1].setupId === home.id,
  `re-completing a row kept the old setup stamp: ${JSON.stringify(reStamped.weeks['2'].lifts.mon['Dumbbell Bench Press'][1])}`);

  // Reset progression + clear preferred effort; Cancel remains lossless.
  await openSettings(page);
  await page.click('#exerciseConfigEffortDetails summary').catch(() => {});
  const openEffort = await page.locator('#exerciseConfigEffortDetails').evaluate((el) => el.open);
  if (!openEffort) await page.click('#exerciseConfigEffortDetails summary');
  await page.click('.exercise-config [data-effort-clear]');
  await page.click('.exercise-config [data-reset-progression]');
  await saveSettings(page);
  const cleared = await storedState(page);
  const clearedPref = cleared.settings.exercisePrefs['id:dumbbell_bench_press'];
  check(!('progressionStyle' in clearedPref) && !('targetRirMin' in clearedPref) && !('targetRirMax' in clearedPref),
    `reset/clear did not remove preference overrides: ${JSON.stringify(clearedPref)}`);

  await openSettings(page);
  await page.click('.exercise-config [data-progression-style="rep-first"]');
  await page.click('.exercise-config [data-cm="cancel"]');
  await page.waitForFunction(() => !document.querySelector('.exercise-config-overlay'), { timeout: 4000 });
  await page.waitForTimeout(200);
  const cancelled = await storedState(page);
  check(!('progressionStyle' in cancelled.settings.exercisePrefs['id:dumbbell_bench_press']),
    'Cancel persisted an unsaved progression change');

  if (SHOT_DIR) {
    await page.locator('.cockpit-exercise:not(.collapsed) .cockpit-focus').scrollIntoViewIfNeeded().catch(() => {});
  }
  check(errors.length === 0, `page errors during the main flow: ${errors.join(' | ')}`);
  await context.close();

  // Mobile widths and large text: 412 Light default, 390 and 320 Studio dark 200%.
  for (const cfg of [
    { width: 412, height: 1100, theme: 'light', scale: 1, file: 'exercise-settings-412-light.png' },
    { width: 390, height: 1100, theme: 'dark', scale: 2, file: 'exercise-settings-390-dark-200.png' },
    { width: 320, height: 1100, theme: 'dark', scale: 2, file: 'exercise-settings-320-dark-200.png' },
  ]) {
    const { context: ctx, page: p, errors: pageErrors } = await openCockpit(cfg);
    await p.click('.cockpit-exercise:not(.collapsed) .btn-ex-config');
    await p.waitForSelector('.exercise-config');
    await p.click('#exerciseConfigEffortDetails summary');
    await p.click('#exerciseConfigSetupDetails summary').catch(() => {});
    await p.waitForTimeout(200);
    const layout = await p.evaluate(() => {
      const overlay = document.querySelector('.exercise-config');
      const rect = overlay?.getBoundingClientRect();
      const controls = [...document.querySelectorAll('.exercise-config .exercise-config__choice, .exercise-config .exercise-config__reset, .exercise-config input, .exercise-config summary')]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      const short = controls.filter((el) => el.getBoundingClientRect().height < 43.5);
      const offenders = overlay && rect
        ? [...overlay.querySelectorAll('*')]
          .map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ el, r }) => r.width > 0 && (r.right > rect.right + 1 || r.left < rect.left - 1 || el.scrollWidth > el.clientWidth + 1))
          .slice(0, 6)
          .map(({ el, r }) => `${el.tagName}.${String(el.className || '').split(' ')[0]}:${Math.round(r.left)}-${Math.round(r.right)}/${Math.round(el.scrollWidth)}>${Math.round(el.clientWidth)}`)
        : [];
      return {
        docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        overlayOverflow: overlay ? overlay.scrollWidth > overlay.clientWidth + 1 : true,
        inViewport: rect ? rect.left >= -1 && rect.right <= window.innerWidth + 1 : false,
        controls: controls.length,
        shortCount: short.length,
        shortLabels: short.slice(0, 5).map((el) => `${el.tagName}:${(el.textContent || el.id || '').trim().slice(0, 24)}`),
        offenders,
      };
    });
    check(!layout.docOverflow && !layout.overlayOverflow && layout.inViewport,
      `${cfg.width}px ${cfg.scale * 100}%: exercise settings overflowed (${JSON.stringify(layout)})`);
    check(layout.controls >= 14 && layout.shortCount === 0,
      `${cfg.width}px ${cfg.scale * 100}%: ${layout.shortCount} controls under 44px (${layout.shortLabels.join(', ')})`);
    if (SHOT_DIR) {
      await p.locator('#exerciseConfigSetupDetails').evaluate((el) => el.scrollIntoView({ block: 'start' })).catch(() => {});
      await p.waitForTimeout(150);
      await p.screenshot({ path: path.join(SHOT_DIR, cfg.file) });
    }
    check(pageErrors.length === 0, `${cfg.width}px page errors: ${pageErrors.join(' | ')}`);
    await ctx.close();
  }

  // Owned-ladder disproportion: 20→25 kg (+5 kg, 25%) is held with a plain
  // explanation in the logger focus instead of being suggested as a jump.
  {
    const { context: ctx, page: p, errors: pageErrors } = await openCockpit({
      width: 390, height: 1000, theme: 'light',
      stateTransform: (state) => {
        const home = { id: 'exs_home', name: 'Home dumbbells', incrementKg: 5, ladder: { kg: [15, 20, 25], lb: [] } };
        state.settings.exercisePrefs = {
          'id:dumbbell_bench_press': { setups: [home], activeSetupId: home.id },
        };
        state.weeks['1'].lifts.mon['Dumbbell Bench Press'] = [8, 8].map(() => ({
          w: '20', r: '12', c: true, tr: '12', rir: 3, rpe: 7, setupId: home.id,
        }));
        state.weeks['2'].lifts.mon['Dumbbell Bench Press'] = [
          { w: '', r: '', c: false }, { w: '', r: '', c: false },
        ];
      },
    });
    const limited = await cardFocus(p);
    check(limited.setup === 'Setup · Home dumbbells', `equipment-limit card lost setup context: "${limited.setup}"`);
    check(/20 kg × 12/.test(limited.value), `equipment-limit hold did not keep the current load: "${limited.value}"`);
    check(/\+5 kg \(25%\) above 20 kg/.test(limited.why) && /too large a single-session jump for this compound lift/.test(limited.why),
      `equipment-limit rationale missing: "${limited.why}"`);
    check(!/25 kg ×/.test(limited.value), `equipment-limit card still recommended the 25 kg jump: "${limited.value}"`);
    const layout = await p.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      focusHeight: Math.round(document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-focus')?.getBoundingClientRect().height || 0),
    }));
    check(!layout.overflow, 'equipment-limit logger overflowed at 390 Light');
    check(layout.focusHeight > 0 && layout.focusHeight < 260, `equipment-limit focus block is unexpectedly tall (${layout.focusHeight}px)`);
    if (SHOT_DIR) {
      await p.locator('.cockpit-exercise:not(.collapsed) .cockpit-focus').scrollIntoViewIfNeeded().catch(() => {});
      await p.waitForTimeout(150);
      await p.screenshot({ path: path.join(SHOT_DIR, 'logger-equipment-limit-390-light.png') });
    }
    check(pageErrors.length === 0, `equipment-limit page errors: ${pageErrors.join(' | ')}`);
    await ctx.close();
  }

  // Settings → Training → Progression exposes the recovery-aware progression
  // opt-out, default On, and persists the explicit Off choice.
  {
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 1000 }, timezoneId: 'Australia/Sydney', colorScheme: 'light',
    });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [STORAGE_KEY, JSON.stringify(fixture('light'))]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    const settingsErrors = [];
    page.on('pageerror', (error) => settingsErrors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay.active', { timeout: 5000 });
    await page.waitForTimeout(200);
    await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="training"]');
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.progression"]', { timeout: 4000 });
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.progression"]');
    await page.waitForSelector('#settingsPageHost .s-row[data-setting-key="recoveryAwareProgression"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    const readRecoveryRow = () => page.evaluate(() => {
      const row = document.querySelector('#settingsPageHost .s-row[data-setting-key="recoveryAwareProgression"]');
      const input = row?.querySelector('input[type="checkbox"]');
      return {
        present: !!row,
        text: row?.textContent?.replace(/\s+/g, ' ').trim() || '',
        checked: !!input?.checked,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        rowWidth: Math.round(row?.getBoundingClientRect().width || 0),
        rowTop: Math.round(row?.getBoundingClientRect().top || 0),
      };
    });
    const initial = await readRecoveryRow();
    check(initial.present && /Recovery-aware progression/.test(initial.text) && initial.checked,
      `recovery progression setting missing or off by default (${JSON.stringify(initial)})`);
    check(/Home readiness and risk warnings still appear when Off/.test(initial.text),
      `recovery setting footer copy missing (${initial.text})`);
    check(!initial.overflow && initial.rowWidth > 250, `recovery setting row overflowed (${JSON.stringify(initial)})`);
    await page.locator('#settingsPageHost .s-row[data-setting-key="recoveryAwareProgression"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(150);
    if (SHOT_DIR) {
      await page.screenshot({ path: path.join(SHOT_DIR, 'settings-recovery-progression-390-light.png') });
    }
    await page.locator('#settingsPageHost input[data-setting-key="recoveryAwareProgression"]').evaluate((el) => el.click());
    await page.waitForTimeout(200);
    const storedOff = await storedState(page);
    const offRow = await readRecoveryRow();
    check(storedOff.settings?.recoveryAwareProgression === false && offRow.checked === false,
      `recovery progression Off did not persist (${JSON.stringify({ stored: storedOff.settings?.recoveryAwareProgression, row: offRow })} )`);
    await page.locator('#settingsPageHost input[data-setting-key="recoveryAwareProgression"]').evaluate((el) => el.click());
    await page.waitForTimeout(200);
    const restoredOn = await storedState(page);
    check(restoredOn.settings?.recoveryAwareProgression === true, 'recovery progression toggle did not restore On');
    check(settingsErrors.length === 0, `recovery setting page errors: ${settingsErrors.join(' | ')}`);
    await context.close();
  }

  // Program Editor: an explicit plan-wide style shows its scope and can be
  // reset to the inherited app/exercise default without rewriting anything else.
  {
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 1000 }, timezoneId: 'Australia/Sydney', colorScheme: 'light',
    });
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [STORAGE_KEY, JSON.stringify(fixture('light'))]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    const builderErrors = [];
    page.on('pageerror', (error) => builderErrors.push(error.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.click('.nav-item[data-target="program"]');
    await page.waitForTimeout(200);
    await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('pti_demo'));
    await page.waitForSelector('[data-action="b-section"][data-section="progression"]', { timeout: 8000 });
    await page.click('[data-action="b-section"][data-section="progression"]');
    await page.waitForSelector('#builderSection-progression', { timeout: 8000 });
    await page.waitForTimeout(200);

    const readBuilder = () => page.evaluate(() => ({
      note: document.querySelector('#builderSection-progression .program-editor__coach-style p')?.textContent?.trim() || '',
      reset: !!document.querySelector('[data-action="b-prog-style-reset"]'),
      resetHeight: Math.round(document.querySelector('[data-action="b-prog-style-reset"]')?.getBoundingClientRect().height || 0),
      active: document.querySelector('#builderSection-progression [data-action="b-prog-style"].is-active')?.dataset.style || '',
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }));
    const builderProgram = () => page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      const program = (state.customPrograms || []).find((entry) => entry.id === 'pti_demo') || {};
      return { hasStyle: Object.prototype.hasOwnProperty.call(program, 'progressionStyle'), style: program.progressionStyle || null };
    }, STORAGE_KEY);

    const before = await readBuilder();
    check(!before.reset && before.active === 'double' && /No plan-wide style is set/.test(before.note),
      `initial Program Editor progression state wrong (${JSON.stringify(before)})`);
    await page.click('#builderSection-progression [data-action="b-prog-style"][data-style="linear"]');
    await page.waitForTimeout(200);
    const linear = await readBuilder();
    const linearStored = await builderProgram();
    check(linear.reset && linear.active === 'linear' && /plan-wide style applies ahead of individual exercise preferences/i.test(linear.note),
      `explicit style did not show scope/reset (${JSON.stringify(linear)})`);
    check(linearStored.hasStyle && linearStored.style === 'linear', `explicit style did not persist: ${JSON.stringify(linearStored)}`);
    check(linear.resetHeight >= 44, `Program Editor style reset is only ${linear.resetHeight}px tall`);
    check(!linear.overflow, 'Program Editor progression overflowed at 390 Light');
    if (SHOT_DIR) {
      await page.locator('#builderSection-progression .program-editor__coach-style').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SHOT_DIR, 'program-progression-reset-390-light.png') });
    }
    await page.click('#builderSection-progression [data-action="b-prog-style-reset"]');
    await page.waitForTimeout(200);
    const reset = await readBuilder();
    const resetStored = await builderProgram();
    check(!resetStored.hasStyle, `reset did not remove the explicit plan style: ${JSON.stringify(resetStored)}`);
    check(!reset.reset && reset.active === 'double' && /No plan-wide style is set/.test(reset.note),
      `reset did not restore inherited default (${JSON.stringify(reset)})`);
    check(builderErrors.length === 0, `Program Editor page errors: ${builderErrors.join(' | ')}`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error('\nFAIL — personalised training browser contract:\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
console.log('PASS — per-exercise progression/setup settings, inheritance, persistence, setup switching and narrow/large-text layouts.');
