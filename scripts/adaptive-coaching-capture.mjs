// Adaptive Strength Coaching — rendered evidence captures (synthetic athlete).
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/adaptive-strength-coaching');
const runtime = await resolveChromium();
if (!runtime) throw new Error('Chromium unavailable');
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const body = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse('2026-11-30T09:00:00+11:00');
const program = {
  id: 'asc_demo', name: 'Adaptive Strength', totalWeeks: 4, progressionStyle: 'autoregulated',
  dossier: { creator: 'You', focus: 'Strength + accessories', philosophy: '' },
  days: {
    mon: { title: 'Upper Body', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press', 'Reverse Crunch'] },
    tue: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    wed: { title: 'Lower Body', desc: '', runs: 'Rest', lifts: ['Back Squat'] },
    thu: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    fri: { title: 'Upper Body', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press'] },
    sat: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sun: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
  },
  prescriptions: {
    mon: {
      'Dumbbell Bench Press': { sets: 3, reps: '8', targetRirMin: 1, targetRirMax: 2 },
      'Reverse Crunch': { sets: 3, reps: '12' },
    },
  },
  weeklyVolModifiers: {
    '1': { sets: 3, reps: '8', intensityLabel: 'Working Sets' },
    '2': { sets: 3, reps: '8', intensityLabel: 'Working Sets' },
    '3': { sets: 3, reps: '8', intensityLabel: 'Working Sets' },
    '4': { sets: 2, reps: '8', intensityLabel: 'Deload week' },
  },
};
const set = (w, r, extra = {}) => ({ w: String(w), r: String(r), c: true, tr: String(r), ...extra });
function fixture(theme) {
  return {
    schemaVersion: 20, currentWeek: '2', activeProgramId: 'asc_demo', activeActivationId: 'act_asc',
    weekStartedAt: new Date(CLOCK).toISOString(),
    activations: [{ id: 'act_asc', programId: 'asc_demo', startWeek: 1, status: 'active', startedAt: '2026-11-23T09:00:00+11:00' }],
    settings: {
      sex: 'male', name: 'Alex', theme, onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', fitnessGoal: 'strength', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      progressionGoal: 'strength', progressionStrategy: 'double', progressionIncrement: 2.5,
      equipmentProfiles: [{ id: 'eqp_default', name: 'Gym', equipment: { dumbbells: true, barbell: true }, dumbbells: { kg: [10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30], lb: [] }, plateSetup: {} }],
      activeEquipmentProfileId: 'eqp_default',
    },
    customPrograms: [program],
    weeks: {
      '1': {
        activationId: 'act_asc', programId: 'asc_demo', dates: { mon: '2026-11-23' }, sessionStatus: { mon: 'finished' },
        lifts: {
          mon: {
            'Dumbbell Bench Press': [set(20, 8, { rir: 2, rpe: 8 }), set(20, 8, { rir: 2, rpe: 8 }), set(20, 8, { rir: 2, rpe: 8 })],
            'Reverse Crunch': [
              { w: '', r: '12', c: true, tr: '12', loadMode: 'bodyweight', bw: true },
              { w: '', r: '12', c: true, tr: '12', loadMode: 'bodyweight', bw: true },
              { w: '', r: '12', c: true, tr: '12', loadMode: 'bodyweight', bw: true },
            ],
          },
        },
        liftOrder: { mon: ['Dumbbell Bench Press', 'Reverse Crunch'] }, liftMeta: { mon: {} }, runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
      },
      '2': {
        activationId: 'act_asc', programId: 'asc_demo', dates: { mon: '2026-11-30' }, sessionStatus: {},
        lifts: {
          mon: {
            'Dumbbell Bench Press': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }, { w: '', r: '', c: false }],
            'Reverse Crunch': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }, { w: '', r: '', c: false }],
          },
        },
        liftOrder: { mon: ['Dumbbell Bench Press', 'Reverse Crunch'] }, liftMeta: { mon: {} }, runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
      },
    },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], routines: [], weekSchedule: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0 }, loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
await mkdir(OUT, { recursive: true });
async function open({ width, height = 1000, theme, scale = 1 }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: 'Australia/Sydney', colorScheme: theme,
  });
  await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
    [STORAGE_KEY, JSON.stringify(fixture(theme))]);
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
  await page.waitForTimeout(400);
  return { context, page, errors };
}
async function openHome({ width = 390, height = 1000, theme = 'light', scale = 1, state = null } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: 'Australia/Sydney', colorScheme: theme,
  });
  await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
    [STORAGE_KEY, JSON.stringify(state || fixture(theme))]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 }).catch(() => {});
  if (scale !== 1) await page.addStyleTag({ content: `html { font-size: ${scale * 100}% !important; }` });
  await page.waitForTimeout(300);
  return { context, page, errors };
}

function stallFixture(theme) {
  const base = fixture(theme);
  const liftSets = (r) => [set(20, r, { tr: '12' }), set(20, r, { tr: '12' })];
  const bwSets = (r) => [
    { w: '', r: String(r), c: true, tr: String(r), loadMode: 'bodyweight', bw: true },
    { w: '', r: String(r), c: true, tr: String(r), loadMode: 'bodyweight', bw: true },
  ];
  const stallProgram = {
    ...program,
    id: 'asc_stall_demo', name: 'Adaptive Strength',
    prescriptions: {
      mon: {
        'Dumbbell Bench Press': { sets: 2, reps: '8–12' },
        'Reverse Crunch': { sets: 2, reps: '12' },
        'Push-Up': { sets: 2, reps: '12' },
      },
    },
    days: {
      ...program.days,
      mon: { title: 'Upper Body', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press', 'Reverse Crunch', 'Push-Up'] },
    },
    weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4, 5].map((week) => [String(week), { sets: 2, reps: '8–12', intensityLabel: 'Working Sets' }])),
  };
  const sessionLifts = (r) => ({
    'Dumbbell Bench Press': liftSets(r),
    'Reverse Crunch': bwSets(12),
    'Push-Up': bwSets(12),
  });
  return {
    ...base,
    currentWeek: '4', activeProgramId: stallProgram.id,
    weekStartedAt: new Date(CLOCK).toISOString(),
    customPrograms: [stallProgram],
    weeks: {
      '1': {
        activationId: 'act_asc', programId: stallProgram.id, dates: { mon: '2026-11-09' }, sessionStatus: { mon: 'finished' },
        lifts: { mon: sessionLifts(8) }, liftOrder: { mon: ['Dumbbell Bench Press', 'Reverse Crunch', 'Push-Up'] }, liftMeta: { mon: {} },
        runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {}, bodyWeight: {},
      },
      '2': {
        activationId: 'act_asc', programId: stallProgram.id, dates: { mon: '2026-11-16' }, sessionStatus: { mon: 'finished' },
        lifts: { mon: sessionLifts(8) }, liftOrder: { mon: ['Dumbbell Bench Press', 'Reverse Crunch', 'Push-Up'] }, liftMeta: { mon: {} },
        runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {}, bodyWeight: {},
      },
      '3': {
        activationId: 'act_asc', programId: stallProgram.id, dates: { mon: '2026-11-23' }, sessionStatus: { mon: 'finished' },
        lifts: { mon: sessionLifts(8) }, liftOrder: { mon: ['Dumbbell Bench Press', 'Reverse Crunch', 'Push-Up'] }, liftMeta: { mon: {} },
        runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {}, bodyWeight: {},
      },
      '4': {
        activationId: 'act_asc', programId: stallProgram.id, dates: { mon: '2026-11-30' }, sessionStatus: {},
        lifts: { mon: {
          'Dumbbell Bench Press': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
          'Reverse Crunch': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
          'Push-Up': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
        } },
        liftOrder: { mon: ['Dumbbell Bench Press', 'Reverse Crunch', 'Push-Up'] }, liftMeta: { mon: {} },
        runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {}, bodyWeight: {},
      },
    },
  };
}

try {
  for (const cfg of [
    { width: 390, height: 1000, theme: 'light', scale: 1, file: 'logger-suggestion-390-light.png' },
    { width: 390, height: 1100, theme: 'dark', scale: 2, file: 'logger-suggestion-390-dark-200.png' },
  ]) {
    const { context, page, errors } = await open(cfg);
    const data = await page.evaluate(() => {
      const card = document.querySelector('.cockpit-exercise[data-liftname="Dumbbell Bench Press"]');
      const focus = card?.querySelector('.cockpit-focus');
      return {
        kicker: focus?.querySelector('.cockpit-focus__kicker')?.textContent?.trim() || '',
        value: focus?.querySelector('.cockpit-focus__value')?.textContent?.trim() || '',
        why: focus?.querySelector('.cockpit-focus__why')?.textContent?.trim() || '',
        card: !!card, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log(cfg.file, JSON.stringify(data), errors.length ? errors : '');
    await page.screenshot({ path: path.join(OUT, cfg.file) });
    await context.close();
  }
  // Bodyweight recommendation + expanded previous-session evidence: no fake kg
  // load and a truthful performed-source line. The single-focus cockpit opens
  // one exercise card at a time, so switch focus to Reverse Crunch first.
  {
    const { context, page, errors } = await open({ width: 390, height: 1300, theme: 'light' });
    await page.evaluate(() => {
      const card = [...document.querySelectorAll('.cockpit-exercise')]
        .find((node) => node.getAttribute('data-liftname') === 'Reverse Crunch');
      card?.querySelector('[data-action="toggle-accordion"]')?.click();
    });
    await page.waitForTimeout(250);
    const bodyweight = await page.evaluate(() => {
      const card = [...document.querySelectorAll('.cockpit-exercise')]
        .find((node) => node.getAttribute('data-liftname') === 'Reverse Crunch');
      if (!card) return { card: false };
      const details = card.querySelector('details.previous-session');
      if (details) details.open = true;
      card.scrollIntoView({ block: 'start' });
      const focus = card.querySelector('.cockpit-focus');
      return {
        card: true,
        value: focus?.querySelector('.cockpit-focus__value')?.textContent?.trim() || '',
        why: focus?.querySelector('.cockpit-focus__why')?.textContent?.trim() || '',
        actionButton: !!focus?.querySelector('.cockpit-focus__use'),
        source: card.querySelector('.previous-session__why')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log('logger-bodyweight', JSON.stringify(bodyweight), errors.length ? errors : '');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'logger-bodyweight-390-light.png') });
    const applied = await page.evaluate(async () => {
      document.querySelector('.cockpit-exercise[data-liftname="Reverse Crunch"] .cockpit-focus__use')?.click();
      await new Promise((resolve) => setTimeout(resolve, 150));
      const card = document.querySelector('.cockpit-exercise[data-liftname="Reverse Crunch"]');
      return {
        values: [...(card?.querySelectorAll('.input-reps-node') || [])].map((input) => input.value),
        completed: [...(card?.querySelectorAll('.gym-check') || [])].some((input) => input.checked),
        status: card?.querySelector('.cockpit-focus__status')?.textContent?.trim() || '',
      };
    });
    console.log('logger-bodyweight-apply', JSON.stringify(applied), errors.length ? errors : '');
    await context.close();
  }
  // Home coaching line from the shared repeated-miss decision. Keep this plan
  // Monday-only so the prior-14-day missed-session rule does not own the slot.
  {
    const homeState = stallFixture('light');
    const homeProgram = homeState.customPrograms[0];
    homeProgram.days = {
      ...homeProgram.days,
      wed: { ...homeProgram.days.wed, title: 'Rest', lifts: [] },
      fri: { ...homeProgram.days.fri, title: 'Rest', lifts: [] },
    };
    const { context, page, errors } = await openHome({ width: 390, height: 1000, theme: 'light', state: homeState });
    await page.waitForTimeout(300);
    const home = await page.evaluate(() => {
      const card = document.getElementById('homeInsightCard');
      if (card) card.scrollIntoView({ block: 'center' });
      return {
        hidden: card?.hidden ?? true,
        text: document.getElementById('homeInsightText')?.textContent?.trim() || '',
        evidence: document.getElementById('homeInsightEvidence')?.textContent?.trim() || '',
        action: document.getElementById('homeInsightAction')?.textContent?.trim() || '',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log('home-coaching', JSON.stringify(home), errors.length ? errors : '');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'home-coaching-390-light.png') });
    await context.close();
  }
  // Programme builder: target sheet showing optional RIR range + programme style.
  {
    const { context, page } = await open({ width: 390, height: 1000, theme: 'light' });
    await page.click('.nav-item[data-target="program"]');
    await page.waitForTimeout(250);
    await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('asc_demo'));
    await page.waitForSelector('#builderViewContainer [data-action="b-select-day"][data-day="mon"]', { timeout: 8000 });
    await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
    await page.waitForTimeout(250);
    await page.click('#builderViewContainer .program-editor__target');
    await page.waitForSelector('#builderTargetSheet.active');
    await page.waitForTimeout(300);
    const target = await page.evaluate(() => ({
      min: document.getElementById('bTargetRirMin')?.value,
      max: document.getElementById('bTargetRirMax')?.value,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }));
    console.log('target-sheet', JSON.stringify(target));
    await page.screenshot({ path: path.join(OUT, 'builder-target-sheet-390-light.png') });
    await context.close();
  }
  // Programme builder progression strategy controls + app-default note.
  {
    const { context, page } = await openHome({ width: 390, height: 1100, theme: 'light' });
    await page.click('.nav-item[data-target="program"]');
    await page.waitForTimeout(250);
    await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('asc_demo'));
    await page.waitForSelector('[data-action="b-section"][data-section="progression"]', { timeout: 8000 });
    await page.click('[data-action="b-section"][data-section="progression"]');
    await page.waitForSelector('#builderSection-progression', { timeout: 8000 });
    await page.waitForTimeout(300);
    await page.locator('#builderSection-progression').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(200);
    const styles = await page.evaluate(() => ({
      buttons: [...document.querySelectorAll('#builderSection-progression [data-action="b-prog-style"]')].map((b) => ({
        label: b.querySelector('strong')?.textContent?.trim() || '', active: b.getAttribute('aria-checked') === 'true',
      })),
      note: document.querySelector('#builderSection-progression .program-editor__coach-style p')?.textContent?.trim() || '',
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }));
    console.log('builder-progression', JSON.stringify(styles));
    await page.screenshot({ path: path.join(OUT, 'builder-progression-390-light.png') });
    await context.close();
  }
  // Settings → Training → Workout: progression strategy + focus controls.
  for (const [width, file] of [[390, 'settings-progression-390-light.png'], [320, 'settings-progression-320-light.png']]) {
    const { context, page } = await openHome({ width, height: 1000, theme: 'light' });
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay.active', { timeout: 5000 });
    await page.waitForTimeout(200);
    await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="training"]');
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.progression"]', { timeout: 4000 });
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.progression"]');
    await page.waitForSelector('#settingsPageHost [data-setting-key="progressionStrategy"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    await page.locator('#settingsPageHost [data-setting-key="progressionStrategy"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(200);
    const settingsData = await page.evaluate(() => {
      const strategy = document.querySelector('#settingsPageHost [data-setting-key="progressionStrategy"]');
      const goal = document.querySelector('#settingsPageHost [data-setting-key="progressionGoal"]');
      const chipTops = (row) => [...(row?.querySelectorAll('.s-segmented__chip') || [])]
        .map((chip) => Math.round(chip.getBoundingClientRect().top));
      const sTops = chipTops(strategy);
      const gTops = chipTops(goal);
      return {
        strategy: strategy?.querySelector('.s-row__value')?.textContent?.trim() || strategy?.textContent?.replace(/\s+/g, ' ').trim() || '',
        goal: goal?.querySelector('.s-row__value')?.textContent?.trim() || goal?.textContent?.replace(/\s+/g, ' ').trim() || '',
        strategyRows: new Set(sTops).size,
        goalRows: new Set(gTops).size,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log('settings-progression', width, JSON.stringify(settingsData));
    await page.screenshot({ path: path.join(OUT, file) });
    await context.close();
  }
  // Programme builder schedule row: stored RIR target appears beside the
  // sets×reps target. Also probe 320px dark at 200% text for overflow.
  {
    const { context, page } = await openHome({ width: 320, height: 1100, theme: 'dark', scale: 2 });
    await page.click('.nav-item[data-target="program"]');
    await page.waitForTimeout(250);
    await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('asc_demo'));
    await page.waitForSelector('#builderViewContainer [data-action="b-select-day"][data-day="mon"]', { timeout: 8000 });
    await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
    await page.waitForTimeout(300);
    const targetRow = await page.evaluate(() => {
      const row = document.querySelector('.program-editor__exercise-row');
      const target = row?.querySelector('.program-editor__target');
      return {
        text: target?.textContent?.replace(/\s+/g, ' ').trim() || '',
        aria: target?.getAttribute('aria-label') || '',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        clipped: target ? target.scrollWidth > target.clientWidth + 1 : true,
      };
    });
    console.log('builder-target-row-320-dark-200', JSON.stringify(targetRow));
    await context.close();
  }
  // Saved recap: adaptive next-session line from the same engine decision.
  {
    const { context, page, errors } = await openHome({ width: 390, height: 1000, theme: 'light' });
    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('app:open-recap', { detail: { week: '1', day: 'mon' } }));
    });
    await page.waitForTimeout(600);
    const recapData = await page.evaluate(() => {
      const screen = document.getElementById('sessionRecapScreen');
      const nextEl = screen?.querySelector('.studio-recap-lift__next, .recap-lift__next');
      return {
        open: !!screen && getComputedStyle(screen).display !== 'none',
        hasNext: !!nextEl,
        next: nextEl?.textContent?.replace(/\s+/g, ' ').trim() || '',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log('recap-next', JSON.stringify(recapData), errors.length ? errors : '');
    await page.screenshot({ path: path.join(OUT, 'recap-next-390-light.png') });
    await context.close();
  }
  // Progress → Exercises band: adaptive repeated-miss progress check.
  {
    const { context, page, errors } = await openHome({ width: 390, height: 1000, theme: 'light', state: stallFixture('light') });
    await page.click('.nav-item[data-target="analytics"]');
    await page.waitForSelector('#analytics-hub.active .pg-band', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);
    const stallData = await page.evaluate(() => {
      const card = document.querySelector('.pg-stalls');
      if (card) card.scrollIntoView({ block: 'center' });
      return {
        active: document.querySelector('.view-container.active')?.id || '',
        bands: [...document.querySelectorAll('#analytics-hub .pg-band')].map((b) => b.getAttribute('data-band')),
        count: document.querySelectorAll('.pg-stall').length,
        text: card?.textContent?.replace(/\s+/g, ' ').trim() || '',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log('progress-stall', JSON.stringify(stallData), errors.length ? errors : '');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'progress-stall-390-light.png') });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log('adaptive coaching captures written to', OUT);
