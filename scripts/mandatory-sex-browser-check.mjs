// =============================================================================
// MANDATORY SEX SELECTION — real-browser acceptance contract
//
// Proves:
//   • a new profile must explicitly choose Male/Female in onboarding; no Skip,
//     no default, no dismissal (Escape/Back/Android Back/direct route/reload);
//   • existing valid profiles are not prompted; Profile can change between
//     Male/Female but cannot clear the choice;
//   • existing profiles with missing/null/legacy/invalid values get the
//     non-dismissible Studio prompt on launch, through reload, browser Back,
//     Android Back, direct navigation and offline launch;
//   • importing a legacy backup remains compatible, resolves Sex before the
//     app is usable, and a valid local choice survives Merge;
//   • Light and Studio dark, 320/390/412 and 200% text stay usable with 44px
//     targets and no horizontal overflow.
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

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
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
const STORAGE_KEY = 'hybrid_engine_v2_state';

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

function baseState({ sex = 'male', theme = 'dark', name = 'Sex Athlete', extraSettings = {}, includeSex = true } = {}) {
  const settings = {
    name, theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
    weekStartDay: 'mon', fitnessGoal: 'hybrid', fitnessLevel: 'intermediate',
    equipmentTier: 'gym', onboardingComplete: true, ...extraSettings,
  };
  if (includeSex) settings.sex = sex;
  return {
    schemaVersion: 19, unitBasis: 'kg', currentWeek: '1', activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_sex', weekStartedAt: null, settings,
    activations: [{ id: 'act_sex', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: '2026-11-02' }],
    weeks: {
      '1': {
        activationId: 'act_sex', programId: 'hybrid_engine', dates: { mon: '2026-11-16' },
        lifts: { mon: { 'Bench Press': [{ c: true, w: '80', r: '5' }] } },
        liftOrder: { mon: ['Bench Press'] }, liftMeta: { mon: {} }, gymStats: { mon: { time: '45:00' } },
        gymRpe: { mon: '7' }, notes: { mon: 'original note' }, runs: {}, runSessions: {}, bodyWeight: {},
      },
    },
    bodyWeightLog: [{ date: '2026-11-16', weight: 80 }], bodyMeasurements: [{ date: '2026-11-16', waist: 84 }],
    wellnessLog: [{ date: '2026-11-16', energy: 4 }], progressPhotos: [],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [], weekSchedule: {},
    prGoals: {}, programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
  };
}

async function newSeededPage(seed, { width = 390, height = 844, theme = 'dark', hash = '', offlineReady = false } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme, timezoneId: 'Australia/Sydney', reducedMotion: 'reduce',
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, Date.parse('2026-11-16T09:00:00+11:00'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${base}/${hash}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.__onAndroidBack === 'function');
  if (offlineReady) {
    await page.evaluate(() => navigator.serviceWorker?.ready);
    let controlled = await page.evaluate(() => !!navigator.serviceWorker?.controller);
    if (!controlled) {
      await page.reload({ waitUntil: 'networkidle' });
      controlled = await page.evaluate(() => !!navigator.serviceWorker?.controller);
    }
    if (!controlled) await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });
  }
  return { context, page, errors };
}

const readStored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);

async function expectGateBlocked(page, label) {
  const gate = page.locator('#sexGate');
  await gate.waitFor({ state: 'visible', timeout: 10000 });
  ok(await page.locator('#sexGate [data-action="sex-gate-choice"]').count() === 2, `${label}: prompt has exactly two choices`);
  ok(await page.locator('#sexGate [data-action="sex-gate-choice"][data-sex="male"]').getAttribute('aria-pressed') === 'false',
    `${label}: Male is not preselected`);
  ok(await page.locator('#sexGate [data-action="sex-gate-choice"][data-sex="female"]').getAttribute('aria-pressed') === 'false',
    `${label}: Female is not preselected`);
  ok(await page.locator('#sexGateContinue').isDisabled(), `${label}: Continue starts disabled`);
  const text = await gate.innerText();
  ok(!/other|prefer not|skip|not now|dismiss|maybe later/i.test(text), `${label}: no legacy option or bypass action in prompt`);
  ok(text.includes('Select your sex to ensure physiological and fitness calculations use the appropriate parameters.'),
    `${label}: prompt carries the required explanatory copy`);
  const closedSemantics = await page.evaluate(() => ({
    gateActive: document.getElementById('sexGate')?.classList.contains('active'),
    backgroundInert: document.getElementById('app-root')?.hasAttribute('inert')
      || document.querySelector('.bottom-nav')?.hasAttribute('inert'),
    iconFocusedOrInside: document.getElementById('sexGate')?.contains(document.activeElement),
  }));
  ok(closedSemantics.gateActive, `${label}: Sex prompt is open`);
  ok(closedSemantics.backgroundInert, `${label}: app background is inert behind the prompt`);
  ok(closedSemantics.iconFocusedOrInside, `${label}: focus moved inside the prompt`);

  await page.keyboard.press('Escape');
  ok(await gate.evaluate((el) => el.classList.contains('active')), `${label}: Escape cannot dismiss the prompt`);
  const android = await page.evaluate(() => window.__onAndroidBack());
  ok(android === 'handled', `${label}: Android Back is handled by the blocking prompt`);
  ok(await gate.evaluate((el) => el.classList.contains('active')), `${label}: Android Back cannot dismiss the prompt`);
  await page.evaluate(() => history.back());
  await page.waitForTimeout(150);
  ok(await gate.evaluate((el) => el.classList.contains('active')), `${label}: browser Back cannot dismiss the prompt`);
}

async function chooseAndContinue(page, sex = 'male') {
  await page.click(`#sexGate [data-action="sex-gate-choice"][data-sex="${sex}"]`);
  ok(!(await page.locator('#sexGateContinue').isDisabled()), `choosing ${sex} enables Continue`);
  await page.click('#sexGateContinue');
  await page.waitForFunction(() => !document.getElementById('sexGate')?.classList.contains('active'));
}

try {
  // ── 1. New-user onboarding: explicit required Sex, no bypass ─────────────
  {
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney', reducedMotion: 'reduce',
    });
    await context.addInitScript(pinClock, Date.parse('2026-11-16T09:00:00+11:00'));
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('#onboardingOverlay.active');
    await page.click('[data-action="ob-start-new"]');
    ok(await page.locator('#obNewProfileSetup').isVisible(), 'new profile setup opens from welcome');
    const stepText = await page.locator('#ob-step-1').innerText();
    ok(!/prefer not|other/i.test(stepText), 'onboarding Sex offers no Other / Prefer not to say option');
    ok(await page.locator('[data-action="ob-sex"][data-sex="male"]').getAttribute('aria-pressed') === 'false'
      && await page.locator('[data-action="ob-sex"][data-sex="female"]').getAttribute('aria-pressed') === 'false',
      'onboarding Sex has no default selection');
    // Name only must not advance; Sex error is announced/focused.
    await page.fill('#obName', 'New Athlete');
    await page.click('#ob-step-1 [data-action="ob-next"]');
    ok(await page.locator('#ob-step-1').evaluate((el) => el.classList.contains('ob-step-active')),
      'new-profile setup cannot continue without choosing Sex');
    ok(await page.locator('#obSexError').isVisible(), 'missing Sex shows a clear validation message');
    ok(await page.locator('[data-action="ob-sex"]').first().evaluate((el) => document.activeElement === el),
      'missing Sex moves focus to the choice');
    await page.keyboard.press('Escape');
    ok(await page.locator('#onboardingOverlay').evaluate((el) => el.classList.contains('active')),
      'required onboarding cannot be dismissed by Escape');
    const android = await page.evaluate(() => window.__onAndroidBack());
    ok(android === 'handled' && await page.locator('#onboardingOverlay').evaluate((el) => el.classList.contains('active')),
      'Android Back cannot dismiss required onboarding');
    await page.click('[data-action="ob-sex"][data-sex="female"]');
    ok(await page.locator('[data-action="ob-sex"][data-sex="female"]').getAttribute('aria-pressed') === 'true',
      'choosing Female marks the option selected');
    ok(await page.locator('#obSexError').isHidden(), 'choosing Sex clears the validation message');
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-2.ob-step-active');
    // ONB-BACK-GAPS: every step exposes a visible Back path that preserves
    // earlier answers and moves focus to the step heading.
    const back = async (from, to, expectedHeading) => {
      await page.click(`#ob-step-${from} [data-action="ob-back"]`);
      await page.waitForSelector(`#ob-step-${to}.ob-step-active`);
      const state = await page.evaluate((headingText) => {
        const activeStep = document.querySelector('.ob-step.ob-step-active');
        const focused = document.activeElement;
        return {
          id: activeStep?.id,
          heading: focused?.textContent?.replace(/\s+/g, ' ').trim() || '',
          focusedHeading: document.activeElement?.classList?.contains('ob-heading') === true,
        };
      }, expectedHeading);
      const compact = (text) => String(text || '').replace(/\s+/g, '');
      ok(state.id === `ob-step-${to}` && state.focusedHeading && compact(state.heading).includes(compact(expectedHeading)),
        `onboarding step ${from} Back returns to step ${to} and focuses its heading (${state.heading})`);
    };
    await back(2, 1, 'First, your profile');
    ok(await page.locator('#obName').inputValue() === 'New Athlete'
      && await page.locator('[data-action="ob-sex"][data-sex="female"]').getAttribute('aria-pressed') === 'true',
      'onboarding step 2 Back preserves name and Sex');
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-2.ob-step-active');
    await page.click('#ob-step-2 [data-action="ob-next"]');
    ok(await page.locator('#ob-step-2').evaluate((el) => el.classList.contains('ob-step-active')),
      'training focus requires at least one explicit choice');
    ok(await page.locator('#obFocusError').isVisible(), 'missing focus explains what to choose');
    ok(await page.locator('[data-action="ob-interest"]').first().evaluate((el) => document.activeElement === el),
      'missing focus moves focus to the interest choices');
    await page.click('[data-action="ob-interest"][data-interest="strength"]');
    ok(await page.locator('[data-action="ob-interest"][data-interest="strength"]').getAttribute('aria-pressed') === 'true',
      'choosing Strength shows its selected state');
    ok(/Strength first/.test(await page.locator('#obFocusSummary').innerText()),
      'single-domain interest maps to Strength first');
    await back(2, 1, 'First, your profile');
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-2.ob-step-active');
    ok(await page.locator('[data-action="ob-interest"][data-interest="strength"]').getAttribute('aria-pressed') === 'true',
      'training focus survives step Back and return');
    await page.click('#ob-step-2 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-3.ob-step-active');
    await page.click('[data-action="ob-level"][data-level="beginner"]');
    await page.click('[data-action="ob-frequency"][data-freq="low"]');
    await page.click('[data-action="ob-session"][data-minutes="60"]');
    await page.click('[data-action="ob-equipment"][data-tier="home"]');
    await page.click('[data-action="ob-body-goal"][data-body-goal="cut"]');
    await page.click('[data-action="ob-recovery"][data-recovery="fresh"]');
    await back(3, 2, 'What are you training for?');
    ok(await page.locator('[data-action="ob-interest"][data-interest="strength"]').getAttribute('aria-pressed') === 'true',
      'onboarding step 3 Back preserves the chosen focus');
    await page.click('#ob-step-2 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-3.ob-step-active');
    ok(await page.locator('[data-action="ob-level"][data-level="beginner"]').evaluate((el) => el.classList.contains('active'))
      && await page.locator('[data-action="ob-equipment"][data-tier="home"]').evaluate((el) => el.classList.contains('active')),
      'onboarding step 2/3 Back and return preserve training inputs');
    await page.click('#ob-step-3 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-4.ob-step-active');
    await page.waitForSelector('#obProgramList .ob-prog-card');
    await back(4, 3, 'Shape your starting plan');
    ok(await page.locator('[data-action="ob-level"][data-level="beginner"]').evaluate((el) => el.classList.contains('active')),
      'onboarding step 4 Back preserves experience level');
    await page.click('#ob-step-3 [data-action="ob-next"]');
    await page.waitForSelector('#obProgramList .ob-prog-card');
    const disclosures = await page.locator('#obProgramList .ob-prog-difficulty').allTextContents();
    ok(disclosures.length === 0 || disclosures.every((text) => /Beginner|Intermediate|Advanced|Open level/.test(text)),
      'recommendation difficulty is disclosed when a label is shown');
    const pickedProgram = await page.locator('#obProgramList .ob-prog-card').first().getAttribute('data-program');
    await page.locator('#obProgramList .ob-prog-card').first().click();
    await page.waitForSelector('#ob-step-5.ob-step-active');
    await page.fill('#obBodyWeight', '75');
    await page.click('#ob-step-5 [data-action="ob-unit"][data-unit="lb"]');
    await page.click('#ob-step-5 [data-action="ob-dist-unit"][data-unit="mi"]');
    await back(5, 4, 'Pick your starting plan');
    ok(await page.locator(`#obProgramList .ob-prog-card[data-program="${pickedProgram}"]`).evaluate((el) => el.classList.contains('active')),
      'onboarding step 5 Back preserves the chosen programme');
    await page.locator(`#obProgramList .ob-prog-card[data-program="${pickedProgram}"]`).click();
    await page.waitForSelector('#ob-step-5.ob-step-active');
    ok(await page.locator('#obBodyWeight').inputValue() === '75'
      && await page.locator('#ob-step-5 [data-action="ob-unit"][data-unit="lb"]').evaluate((el) => el.classList.contains('active'))
      && await page.locator('#ob-step-5 [data-action="ob-dist-unit"][data-unit="mi"]').evaluate((el) => el.classList.contains('active')),
      'onboarding step 5 Back and return preserve units and body weight');
    await page.click('#ob-step-5 [data-action="ob-finish"]');
    await page.waitForFunction(() => !document.getElementById('onboardingOverlay')?.classList.contains('active'));
    const saved = await readStored(page);
    ok(saved.settings?.sex === 'female', `onboarding persists canonical Sex: ${saved.settings?.sex}`);
    ok(saved.settings?.onboardingComplete === true, 'onboarding marks the profile complete');
    ok(saved.settings?.fitnessGoal === 'strength', `single interest maps to fitnessGoal strength: ${saved.settings?.fitnessGoal}`);
    ok(saved.settings?.fitnessLevel === 'beginner' && saved.settings?.equipmentTier === 'home',
      'training profile persists level and equipment tier');
    ok(saved.settings?.equipment?.barbell === false && saved.settings?.equipment?.dumbbells === true,
      'home equipment map persists canonically');
    ok(saved.settings?.weeklyFrequency === 'low' && saved.settings?.sessionMinutes === 60,
      'weekly frequency and session length persist');
    ok(saved.settings?.weightGoal === 'cut' && saved.settings?.weightUnit === 'lbs' && saved.settings?.distanceUnit === 'mi',
      'body goal and display units persist');
    ok(saved.activeProgramId === pickedProgram, `picked programme is active: ${saved.activeProgramId}`);
    ok((saved.bodyWeightLog || []).some((entry) => entry.date === '2026-11-16' && Math.abs(Number(entry.weight) - 34.0194) < 0.01),
      'body weight persists as canonical kilograms');
    ok(await page.evaluate(() => localStorage.getItem('openhybrid_onboarding_draft_v1') === null),
      'finished onboarding clears the local setup draft');
    ok(!(await page.locator('#sexGate').evaluate((el) => el.classList.contains('active'))),
      'completed onboarding does not also show the existing-profile prompt');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'));
    const reloaded = await readStored(page);
    ok(reloaded.settings?.sex === 'female', 'Sex persists across reload');
    ok(!(await page.locator('#sexGate').evaluate((el) => el.classList.contains('active'))),
      'valid profile is not prompted again after reload');
    ok(!(await page.locator('#onboardingOverlay').evaluate((el) => el.classList.contains('active'))),
      'onboarding does not replay after reload');
    await context.close();
  }

  // ── 2. Fresh user with a direct Settings URL cannot bypass onboarding ───
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(`${base}/#/settings/profile`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#onboardingOverlay.active');
    ok(!(await page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active'))),
      'direct Settings URL does not open the app behind fresh onboarding');
    await page.click('[data-action="ob-start-new"]');
    ok(await page.locator('#obSexChoices').isVisible(), 'direct route still requires the onboarding Sex step');
    await context.close();
  }

  // ── 2b. Onboarding Sex step reflows and scrolls at 320px / 200% text ─────
  {
    const context = await createBrowserContext(browser, { viewport: { width: 320, height: 720 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('#onboardingOverlay.active');
    await page.click('[data-action="ob-start-new"]');
    await page.fill('#obName', 'Reflow Athlete');
    await page.addStyleTag({ content: 'html{font-size:32px!important;}' });
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#obSexError:not([hidden])');
    await page.evaluate(() => { document.getElementById('ob-step-1')?.scrollTo(0, 0); });
    const layout = await page.evaluate(() => {
      const step = document.getElementById('ob-step-1');
      const controls = [...step.querySelectorAll('.ob-toggle-btn, .ob-cta')]
        .filter((el) => el.getClientRects().length > 0);
      const undersized = controls.map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.textContent.trim(), width: r.width, height: r.height };
      }).filter((item) => item.width < 43.5 || item.height < 43.5);
      const card = step.querySelector('.ob-card').getBoundingClientRect();
      return {
        overflowX: document.documentElement.scrollWidth > innerWidth + 1,
        scrollable: step.scrollHeight > step.clientHeight,
        topReachable: card.top >= -1,
        undersized,
      };
    });
    ok(!layout.overflowX, '320px/200% onboarding: no horizontal overflow');
    ok(layout.scrollable && layout.topReachable, '320px/200% onboarding: tall step is scrollable with the heading reachable');
    ok(layout.undersized.length === 0, `320px/200% onboarding: controls meet 44px (${JSON.stringify(layout.undersized)})`);
    await page.evaluate(() => { const step = document.getElementById('ob-step-1'); step.scrollTo(0, step.scrollHeight); });
    await page.click('#ob-step-1 [data-action="ob-sex"][data-sex="male"]');
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-2.ob-step-active');
    ok(true, '320px/200% onboarding: explicit Sex choice lets setup continue');
    const back320 = await page.locator('#ob-step-2 [data-action="ob-back"]').evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { visible: cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0 && rect.height > 0, height: Math.round(rect.height) };
    });
    ok(back320.visible && back320.height >= 44,
      `320px/200% onboarding: goal-step Back stays visible and 44px+ (${JSON.stringify(back320)})`);
    await context.close();
  }

  // ── 3. Existing valid profiles: no prompt; Profile can change but not clear
  for (const sex of ['male', 'female']) {
    const { context, page, errors } = await newSeededPage(baseState({ sex }));
    await page.waitForSelector('#view-home.active', { timeout: 10000 });
    ok(!(await page.locator('#sexGate').evaluate((el) => el.classList.contains('active'))),
      `existing valid ${sex} profile is not prompted`);
    await page.goto(`${base}/#/settings/profile`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#settingsProfilePanel.active', { timeout: 10000 });
    const profile = await page.locator('#settingsProfilePanel').innerText();
    ok(/Sex/i.test(profile), 'Profile shows the Sex field');
    ok(!/other|prefer not/i.test(profile), 'Profile shows no legacy Sex options');
    const selected = await page.locator('#settingsProfilePanel [data-setting-segment="sex"][aria-pressed="true"]').innerText();
    ok(selected.trim() === (sex === 'male' ? 'Male' : 'Female'), `Profile reflects stored ${sex} choice`);
    const other = sex === 'male' ? 'female' : 'male';
    await page.click(`#settingsProfilePanel [data-setting-segment="sex"][data-value="${other}"]`);
    await page.waitForFunction((expected) => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings?.sex === expected,
      other, { timeout: 5000 });
    const changed = await readStored(page);
    ok(changed.settings?.sex === other, `Profile changes ${sex} → ${other}`);
    // Selecting the same value again cannot clear it; there is no clear control.
    await page.click(`#settingsProfilePanel [data-setting-segment="sex"][data-value="${other}"]`);
    ok((await readStored(page)).settings?.sex === other, 'Profile cannot clear Sex');
    ok(await page.locator('#settingsProfilePanel [data-setting-key="sex"] button').count() === 2,
      'Profile Sex row exposes only Male and Female controls');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active');
    ok(!(await page.locator('#sexGate').evaluate((el) => el.classList.contains('active'))),
      'changed valid Sex persists without prompting');
    ok((await readStored(page)).settings?.sex === other, 'changed Sex persisted across reload');
    ok(errors.length === 0, `valid profile check had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 4. Unresolved existing profiles: missing/null/legacy/invalid ──────────
  const unresolvedCases = [
    ['missing', { includeSex: false }],
    ['null', { sex: null }],
    ['other', { sex: 'other' }],
    ['prefer_not_to_say', { sex: 'prefer_not_to_say' }],
    ['invalid', { sex: 'unspecified' }],
  ];
  for (const [label, opts] of unresolvedCases) {
    const seed = label === 'missing'
      ? (() => { const s = baseState(opts); delete s.settings.sex; return s; })()
      : baseState(opts);
    const { context, page, errors } = await newSeededPage(seed, { width: 390, height: 844, theme: label === 'null' ? 'light' : 'dark' });
    await expectGateBlocked(page, `unresolved ${label}`);
    const beforeChoice = await readStored(page);
    ok(beforeChoice.settings?.sex == null, `unresolved ${label}: migration/prompt never auto-assigns Sex`);
    await page.reload({ waitUntil: 'networkidle' });
    await expectGateBlocked(page, `unresolved ${label} after reload`);
    // Direct Settings navigation while unresolved still shows the mandatory gate.
    await page.goto(`${base}/#/settings/profile`, { waitUntil: 'networkidle' });
    await expectGateBlocked(page, `unresolved ${label} direct route`);
    const before = await readStored(page);
    ok(before.settings?.name === 'Sex Athlete'
      && before.weeks?.['1']?.lifts?.mon?.['Bench Press']?.[0]?.w === '80'
      && before.bodyWeightLog?.[0]?.weight === 80
      && before.bodyMeasurements?.[0]?.waist === 84
      && before.wellnessLog?.[0]?.energy === 4,
      `unresolved ${label}: existing history, metrics and profile data are preserved`);
    await chooseAndContinue(page, label === 'other' ? 'female' : 'male');
    await page.waitForSelector('#view-home.active', { timeout: 10000 });
    const after = await readStored(page);
    ok(after.settings?.sex === (label === 'other' ? 'female' : 'male'),
      `unresolved ${label}: explicit choice persists canonically`);
    ok(after.weeks?.['1']?.lifts?.mon?.['Bench Press']?.[0]?.w === '80'
      && after.settings?.name === 'Sex Athlete'
      && after.bodyWeightLog?.[0]?.weight === 80,
      `unresolved ${label}: choice preserves all existing data`);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active', { timeout: 10000 });
    ok(!(await page.locator('#sexGate').evaluate((el) => el.classList.contains('active'))),
      `unresolved ${label}: resolved profile is not prompted after restart`);
    ok(errors.length === 0, `unresolved ${label}: no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 4b. Upgraded profile due a week-advance prompt: the mandatory Sex gate
  // must stay on top and interactive while the other dialog waits beneath it.
  {
    const seed = baseState({ sex: 'other', extraSettings: { autoAdvanceWeek: true } });
    seed.weekStartedAt = '2026-11-02';
    const { context, page, errors } = await newSeededPage(seed, { width: 390, height: 844 });
    await expectGateBlocked(page, 'upgrade with due week advance');
    const layered = await page.evaluate(() => {
      const gate = document.getElementById('sexGate');
      const week = document.getElementById('weekAdvanceModal');
      const male = gate?.querySelector('[data-sex="male"]');
      const rect = male?.getBoundingClientRect();
      const hit = rect ? document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) : null;
      return {
        weekActive: !!week?.classList.contains('active'),
        weekInert: !!week?.hasAttribute('inert'),
        gateInert: !!gate?.hasAttribute('inert'),
        gateAriaHidden: gate?.getAttribute('aria-hidden'),
        hitInsideGate: !!hit && !!gate?.contains(hit),
      };
    });
    ok(layered.weekActive, 'upgrade week-advance conflict: the due week prompt is queued');
    ok(layered.weekInert, 'upgrade week-advance conflict: the queued prompt is inert beneath the Sex gate');
    ok(!layered.gateInert && layered.gateAriaHidden === 'false',
      'upgrade week-advance conflict: the mandatory Sex gate is not made inert by the queued prompt');
    ok(layered.hitInsideGate, 'upgrade week-advance conflict: taps reach the visible Sex choices');
    await chooseAndContinue(page, 'female');
    await page.waitForSelector('#view-home.active', { timeout: 10000 });
    const after = await page.evaluate(() => {
      const week = document.getElementById('weekAdvanceModal');
      return {
        active: !!week?.classList.contains('active'),
        inert: !!week?.hasAttribute('inert'),
      };
    });
    ok(!after.inert, 'upgrade week-advance conflict: the queued prompt becomes interactive after Sex is resolved');
    if (after.active) {
      await page.click('#weekAdvanceModal [data-action="cancel-week-advance"]');
      await page.waitForFunction(() => !document.getElementById('weekAdvanceModal')?.classList.contains('active'));
    }
    const saved = await readStored(page);
    ok(saved.settings?.sex === 'female', 'upgrade week-advance conflict: explicit Sex choice persists');
    ok(saved.weeks?.['1']?.lifts?.mon?.['Bench Press']?.[0]?.w === '80',
      'upgrade week-advance conflict: existing history is preserved');
    ok(errors.length === 0, `upgrade week-advance conflict: no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 5. Widths 320/390/412 and 200% text, Light and Studio dark ────────────
  for (const [width, theme, text200] of [
    [320, 'dark', false], [390, 'dark', false], [412, 'light', false], [320, 'light', true], [390, 'dark', true],
  ]) {
    const { context, page } = await newSeededPage(baseState({ sex: 'other', theme }), { width, theme });
    await page.waitForSelector('#sexGate.active', { timeout: 10000 });
    if (text200) await page.addStyleTag({ content: 'html{font-size:32px!important;}' });
    await page.waitForTimeout(80);
    const layout = await page.evaluate(() => {
      const root = document.getElementById('sexGate');
      const card = root.querySelector('.sex-gate__card');
      const controls = [...root.querySelectorAll('button')];
      const undersized = controls.map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.textContent.trim(), width: r.width, height: r.height };
      }).filter((item) => item.width < 43.5 || item.height < 43.5);
      const cardRect = card.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        undersized,
        cardInside: cardRect.left >= -1 && cardRect.right <= innerWidth + 1,
        theme: document.documentElement.dataset.theme,
        gateDisplay: getComputedStyle(root).display,
        background: getComputedStyle(root).backgroundColor,
        show: root.classList.contains('active'),
      };
    });
    ok(layout.show && layout.gateDisplay === 'flex', `${width}px/${theme}/${text200 ? '200%' : '100%'}: prompt is visible`);
    ok(!layout.overflow, `${width}px/${theme}/${text200 ? '200%' : '100%'}: no horizontal overflow`);
    ok(layout.cardInside, `${width}px/${theme}/${text200 ? '200%' : '100%'}: prompt stays inside the viewport`);
    ok(layout.undersized.length === 0, `${width}px/${theme}/${text200 ? '200%' : '100%'}: all controls meet 44px (${JSON.stringify(layout.undersized)})`);
    ok(layout.theme === theme, `${width}px/${theme}: theme is applied`);
    await context.close();
  }

  // ── 6. Import compatibility: Merge keeps local Sex; Replace legacy prompts ─
  const legacyBackup = {
    schemaVersion: 18, currentWeek: '1', activeProgramId: 'hybrid_engine',
    settings: { name: 'Imported Legacy', sex: 'prefer_not_to_say', onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km' },
    weeks: { '1': { lifts: { mon: { 'Back Squat': [{ c: true, w: '100', r: '5' }] } }, notes: { mon: 'imported note' } } },
    bodyWeightLog: [{ date: '2026-11-17', weight: 78 }], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [], weekSchedule: {}, prGoals: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
  };
  const uploadBackup = async (page, backup, mode) => {
    await page.goto(`${base}/#/settings/data`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#settingsImportFile', { state: 'attached' });
    await page.setInputFiles('#settingsImportFile', {
      name: 'legacy-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector('#importSheet.active', { timeout: 10000 });
    if (mode === 'replace') {
      await page.click('#importSheet [data-imp-mode="replace"]');
      await page.fill('#importConfirmInput', 'REPLACE');
    } else {
      await page.click('#importSheet [data-imp-mode="merge"]');
    }
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 15000 });
    await page.click('#importReloadBtn');
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => typeof window.__onAndroidBack === 'function');
  };

  {
    const { context, page } = await newSeededPage(baseState({ sex: 'male' }));
    await page.waitForSelector('#view-home.active');
    await uploadBackup(page, legacyBackup, 'merge');
    await page.waitForSelector('#view-home.active', { timeout: 10000 });
    const merged = await readStored(page);
    ok(merged.settings?.sex === 'male', 'Merge keeps the local valid Sex');
    ok(merged.weeks?.['1']?.lifts?.mon?.['Back Squat']?.[0]?.w === '100',
      'legacy backup remains importable and its history is merged');
    ok(!(await page.locator('#sexGate').evaluate((el) => el.classList.contains('active'))),
      'Merge with a valid local profile does not prompt');
    await context.close();
  }
  {
    const { context, page } = await newSeededPage(baseState({ sex: 'male' }));
    await page.waitForSelector('#view-home.active');
    await uploadBackup(page, legacyBackup, 'replace');
    await page.waitForSelector('#sexGate.active', { timeout: 10000 });
    await expectGateBlocked(page, 'legacy Replace import');
    const imported = await readStored(page);
    ok(imported.settings?.name === 'Imported Legacy' && imported.settings?.sex == null,
      'Replace with a legacy backup lands unresolved until Sex is chosen');
    ok(imported.weeks?.['1']?.notes?.mon === 'imported note' && imported.bodyWeightLog?.[0]?.weight === 78,
      'Replace preserves imported history and metrics while Sex is unresolved');
    await chooseAndContinue(page, 'female');
    await page.waitForSelector('#view-home.active');
    ok((await readStored(page)).settings?.sex === 'female', 'legacy backup resolves to explicit Female choice');
    await context.close();
  }

  // ── 7. Installed PWA offline launch still prompts for an unresolved profile ─
  {
    const { context, page } = await newSeededPage(baseState({ sex: 'other' }), { offlineReady: true });
    await page.waitForSelector('#sexGate.active', { timeout: 10000 });
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForSelector('#sexGate.active', { timeout: 15000 });
    ok(await page.locator('#sexGate').isVisible(), 'offline launch keeps the mandatory Sex prompt');
    await chooseAndContinue(page, 'male');
    ok((await readStored(page)).settings?.sex === 'male', 'offline Sex choice persists');
    await context.close();
  }
} catch (error) {
  failures.push(error?.stack || error?.message || String(error));
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error('mandatory-sex-browser-check: FAIL\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('mandatory-sex-browser-check: PASS — onboarding, existing/legacy profiles, blocking navigation/restart, Profile editing, import compatibility, responsive/themes and offline.');
