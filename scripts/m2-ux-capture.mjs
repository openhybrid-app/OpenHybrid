// =============================================================================
// M2 UX CAPTURE — target sheet 200%, active-header scroll, partial receipt,
// paginated History. Synthetic fixtures only; writes inspected PNGs +
// geometry.json under docs/screenshots/m2-ux-fixes/.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';
import { enterCockpit } from './cockpit-entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/m2-ux-fixes');
const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '') || 'index.html';
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const captures = [];

async function contextWith(seed, { width = 390, height = 844, theme = 'dark', zoom = false } = {}) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard'));
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  return { context, page, errors };
}

async function shot(page, name, meta = {}) {
  await page.waitForTimeout(180);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: path.join(OUT, name) });
  captures.push({ file: name, overflow, ...meta });
}

try {
  // 1. Target sheet at 200% narrow and default 390 light.
  const editorSeed = {
    schemaVersion: 5, currentWeek: '1', activeProgramId: 'prog_capture', activeActivationId: 'act_capture',
    settings: { sex: 'male', name: 'Capture Athlete', theme: 'dark', onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon' },
    weeks: {},
    customPrograms: [{
      id: 'prog_capture', name: 'Capture Strength', totalWeeks: 4,
      days: {
        mon: { title: 'Upper', desc: '', runs: 'Rest', lifts: ['Bench Press'] },
        tue: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] }, wed: { title: 'Lower', desc: '', runs: 'Rest', lifts: ['Back Squat'] },
        thu: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] }, fri: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
        sat: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] }, sun: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
      },
      weeklyVolModifiers: Object.fromEntries(['1', '2', '3', '4'].map((week) => [week, { sets: 3, reps: '8-10', intensityLabel: 'Build' }])),
    }],
  };
  for (const mode of [
    { name: 'target-sheet-320-dark-200.png', width: 320, height: 900, theme: 'dark', zoom: true },
    { name: 'target-sheet-390-light.png', width: 390, height: 844, theme: 'light', zoom: false },
  ]) {
    const seed = structuredClone(editorSeed);
    seed.settings.theme = mode.theme;
    const { context, page, errors } = await contextWith(seed, mode);
    await page.click('.nav-item[data-target="program"]');
    await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('prog_capture'));
    await page.waitForTimeout(250);
    await page.click('#builderViewContainer [data-action="b-select-day"][data-day="mon"]');
    await page.waitForSelector('#builderViewContainer .program-editor__day-card', { timeout: 5000 });
    await page.waitForSelector('[data-action="b-lift-target"]', { timeout: 5000 });
    await page.click('[data-action="b-lift-target"]');
    await page.waitForSelector('#builderTargetSheet.active');
    await page.waitForTimeout(380);
    const geometry = await page.evaluate(() => {
      const rect = (selector) => {
        const r = document.querySelector(selector)?.getBoundingClientRect();
        return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) } : null;
      };
      const sheet = rect('.program-editor__target-sheet');
      const close = rect('[data-action="b-close-target"]');
      const actions = rect('.program-editor__target-actions');
      const labels = [...document.querySelectorAll('.program-editor__target-grid label')].map((el) => el.getBoundingClientRect());
      const grid = getComputedStyle(document.querySelector('.program-editor__target-grid')).gridTemplateColumns;
      return {
        sheet, close, actions, grid,
        title: rect('#builderTargetTitle'),
        stacked: labels.every((r, i) => i === 0 || r.top >= labels[i - 1].bottom - 1),
        viewportH: innerHeight,
        errors: [],
      };
    });
    await shot(page, mode.name, { surface: 'target-sheet', ...geometry, pageErrors: errors });
    await context.close();
  }

  // 2. Active workout scrolled/rest state across themes and 320 200%.
  for (const mode of [
    { name: 'active-header-scroll-390-dark.png', width: 390, height: 844, theme: 'dark', zoom: false },
    { name: 'active-header-scroll-390-light.png', width: 390, height: 844, theme: 'light', zoom: false },
    { name: 'active-header-scroll-320-dark-200.png', width: 320, height: 900, theme: 'dark', zoom: true },
  ]) {
    const seed = buildSyntheticAthleteState({ theme: mode.theme });
    const { context, page, errors } = await contextWith(seed, mode);
    await enterCockpit(page, { day: 'mon' });
    if (await page.locator('#startWorkoutBtn').isVisible()) await page.click('#startWorkoutBtn');
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.waitForTimeout(250);
    const use = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-focus__use').first();
    if (await use.count()) await use.click();
    await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row .gym-check').first().click();
    await page.waitForTimeout(650);
    const geometry = await page.evaluate(() => {
      const rect = (el) => {
        const r = (typeof el === 'string' ? document.querySelector(el) : el)?.getBoundingClientRect();
        return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) } : null;
      };
      const sticky = document.querySelector('.cockpit-session-active .cockpit-active-sticky');
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const header = card?.querySelector('.cockpit-header');
      const nextRow = card?.querySelector('.cockpit-set-row.is-next');
      const stickyRect = rect(sticky);
      const cardRect = rect(card);
      const headerRect = rect(header);
      const style = sticky ? getComputedStyle(sticky) : null;
      return {
        sticky: stickyRect, card: cardRect, header: headerRect, nextRow: rect(nextRow), dock: rect('#cockpitTimerBar'),
        stickyBackground: style?.backgroundColor || '',
        stickyBackdrop: style?.backdropFilter || style?.webkitBackdropFilter || '',
        stickyBorderBottom: parseFloat(style?.borderBottomWidth || '0') || 0,
        cardHeaderPartial: !!(cardRect && headerRect && stickyRect && cardRect.top < stickyRect.bottom - 1 && headerRect.bottom > stickyRect.bottom + 1),
        dynamicOffset: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cockpit-sticky-offset')) || 0,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    await shot(page, mode.name, { surface: 'active-header', ...geometry, pageErrors: errors });
    await context.close();
  }

  // 3. Partial-session receipt comparison (1 of 10 sets against a full prior).
  const partialSeed = {
    schemaVersion: 21, currentWeek: '1', activeProgramId: 'prog_partial', activeActivationId: 'act_partial',
    settings: { sex: 'male', name: 'Partial Athlete', theme: 'dark', onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon' },
    customPrograms: [],
    weeks: {
      prev: {
        programId: 'prog_partial', dates: { mon: '2026-07-01' },
        lifts: { mon: { 'Bench Press': Array.from({ length: 10 }, () => ({ w: '100', r: '5', c: true })) } },
        sessionStatus: { mon: 'finished' }, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {},
      },
      '1': {
        programId: 'prog_partial', dates: { mon: '2026-07-08' },
        lifts: { mon: { 'Bench Press': [{ w: '80', r: '5', c: true }] } },
        sessionStatus: { mon: 'finished' }, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {},
      },
    },
  };
  for (const mode of [
    { name: 'receipt-partial-390-dark.png', width: 390, height: 844, theme: 'dark', zoom: false },
    { name: 'receipt-partial-390-light.png', width: 390, height: 844, theme: 'light', zoom: false },
    { name: 'receipt-partial-320-dark-200.png', width: 320, height: 900, theme: 'dark', zoom: true },
  ]) {
    const seed = structuredClone(partialSeed);
    seed.settings.theme = mode.theme;
    const { context, page, errors } = await contextWith(seed, mode);
    await page.evaluate(async () => {
      const mod = await import('./js/session-recap.js');
      mod.openSessionRecap('1', 'mon', null, { finished: true });
    });
    await page.waitForSelector('#sessionRecapScreen .studio-recap-compare');
    if (mode.zoom) {
      await page.evaluate(() => {
        document.querySelector('#sessionRecapScreen .studio-recap-compare')
          ?.scrollIntoView({ block: 'center', inline: 'nearest' });
      });
      await page.waitForTimeout(120);
    }
    const geometry = await page.evaluate(() => {
      const box = document.querySelector('#sessionRecapScreen .studio-recap-compare');
      const text = box?.innerText?.replace(/\s+/g, ' ').trim() || '';
      const rect = box?.getBoundingClientRect();
      return {
        comparisonText: text,
        hasPercent: /%/.test(text),
        partialBasis: /Partial session · 1 of 10 sets logged/.test(text),
        boxRight: Math.round(rect?.right || 0),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    await shot(page, mode.name, { surface: 'partial-receipt', ...geometry, pageErrors: errors });
    await context.close();
  }

  await writeFile(path.join(OUT, 'geometry.json'), `${JSON.stringify({ capturedAt: new Date().toISOString(), captures }, null, 2)}\n`);
  console.log(`Captured ${captures.length} M2 screenshots → ${path.relative(ROOT, OUT)}`);
} finally {
  await browser.close();
  server.close();
}
