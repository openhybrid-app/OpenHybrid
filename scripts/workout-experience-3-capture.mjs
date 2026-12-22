// =============================================================================
// WORKOUT EXPERIENCE 3.0 — real rendered capture evidence.
// Uses the deterministic synthetic athlete fixture only.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/workout-experience-3');
const runtime = await resolveChromium();
if (!runtime) throw new Error('Chromium unavailable');
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
await mkdir(OUT, { recursive: true });

function fixture(theme, { finished = false } = {}) {
  const state = buildSyntheticAthleteState({ theme });
  const day = 'mon';
  const lifts = state.weeks['5'].lifts[day];
  const names = Object.keys(lifts);
  const first = names[0];
  const sets = [
    { w: '82.5', r: '5', c: true, tr: '5', rir: 2, rpe: 8, completedAt: SYNTHETIC_CLOCK_MS - 600000 },
    { w: '82.5', r: '5', c: true, tr: '5', rir: 1, rpe: 9, completedAt: SYNTHETIC_CLOCK_MS - 420000 },
    { w: '82.5', r: '5', c: true, tr: '5', rir: 1, rpe: 9, completedAt: SYNTHETIC_CLOCK_MS - 240000 },
    { w: '82.5', r: '', c: false, tr: '5' },
  ];
  state.weeks['5'].lifts[day][first] = sets;
  state.weeks['5'].notes = { ...(state.weeks['5'].notes || {}), [day]: 'Bench felt fast; keep rest honest before the top set.' };
  state.weeks['5'].gymStats = { ...(state.weeks['5'].gymStats || {}), [day]: { time: '32:18' } };
  state.weeks['5'].dates = { ...(state.weeks['5'].dates || {}), [day]: SYNTHETIC_TODAY };
  if (finished) state.weeks['5'].sessionStatus = { ...(state.weeks['5'].sessionStatus || {}), [day]: 'finished' };
  if (finished) {
    state.weeks['5'].sessionSummary = {
      ...(state.weeks['5'].sessionSummary || {}),
      [day]: { plannedSets: 4, completedSets: 3, skippedSets: 1, actualCompletedSets: 3, adherencePct: 75, finishedAt: new Date(SYNTHETIC_CLOCK_MS).toISOString() },
    };
  }
  state.settings.ui = { ...(state.settings.ui || {}), workout: { ...(state.settings.ui?.workout || {}), setRowHintDismissed: true } };
  return state;
}

async function open(browser, { theme, width, height = 844, zoom = false, finished = false, inset = false, paused = false }) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
  const state = fixture(theme, { finished });
  await context.addInitScript(({ key, value, timer }) => {
    localStorage.setItem(key, value);
    if (timer) {
      localStorage.setItem('hybrid_workoutStartTime', String(timer.start));
      localStorage.setItem('hybrid_workoutSessionKey', timer.sessionKey);
      if (timer.pause) localStorage.setItem('hybrid_workoutPause_v1', timer.pause);
    }
  }, {
    key: SYNTHETIC_STORAGE_KEY,
    value: JSON.stringify(state),
    timer: finished ? null : {
      start: SYNTHETIC_CLOCK_MS - (paused ? 2040 : 1938) * 1000,
      sessionKey: 'program:act_synthetic_hybrid:5:mon',
      pause: paused ? JSON.stringify({ v: 1, sessionKey: 'program:act_synthetic_hybrid:5:mon', paused: true, pausedAt: SYNTHETIC_CLOCK_MS - 102_000, pausedMs: 0 }) : null,
    },
  });
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  if (inset) {
    await context.addInitScript(() => {
      const apply = () => {
        if (!document.documentElement) return;
        document.documentElement.style.setProperty('--app-safe-top', '48px');
        document.documentElement.style.setProperty('--app-safe-bottom', '24px');
      };
      apply();
      document.addEventListener('DOMContentLoaded', apply, { once: true });
    });
  }
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(500);
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  return { context, page };
}

async function enterWorkout(page) {
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding .tl-today');
  const secondary = page.locator('#trainLanding .tl-today__secondary');
  if (await secondary.count()) {
    await secondary.first().click();
    await page.waitForSelector('#programWorkoutPicker.active');
    const choice = page.locator('#programWorkoutPicker [data-action="select-program-workout"][data-day="mon"]');
    if (await choice.count()) await choice.first().click();
    else await page.locator('#programWorkoutPicker [data-action="select-program-workout"]').first().click();
  }
  await page.waitForSelector('#trainCockpit:not([hidden])');
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
  await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(450);
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  for (const theme of ['dark', 'light']) {
    const { context, page } = await open(browser, { theme, width: 390, inset: true });
    await enterWorkout(page);
    await page.screenshot({ path: path.join(OUT, `active-workout-safe-area-390-${theme}.png`) });
    await page.evaluate(() => window.scrollTo(0, 260));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `active-workout-scrolled-390-${theme}.png`) });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
    await page.waitForSelector('#summaryModal.active');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(OUT, `finish-review-summary-390-${theme}.png`) });
    await page.locator('#summaryPreview [data-recap-tab="breakdown"]').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `finish-review-breakdown-390-${theme}.png`) });
    await context.close();
    const pausedCtx = await open(browser, { theme, width: 390, inset: true, paused: true });
    await enterWorkout(pausedCtx.page);
    await pausedCtx.page.screenshot({ path: path.join(OUT, `paused-workout-390-${theme}.png`) });
    await pausedCtx.context.close();
  }
  // 320px dark at 200% text.
  {
    const { context, page } = await open(browser, { theme: 'dark', width: 320, zoom: true });
    await enterWorkout(page);
    await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
    await page.waitForSelector('#summaryModal.active');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(OUT, 'finish-review-320-dark-200.png') });
    const overflow = await page.evaluate(() => {
      const scroll = document.querySelector('#summaryReviewScroll');
      const box = scroll?.getBoundingClientRect();
      const offenders = [...(scroll?.querySelectorAll('*') || [])]
        .filter((el) => { const r = el.getBoundingClientRect(); return box && r.width > 0 && r.right > box.right + 1; })
        .slice(0, 12)
        .map((el) => ({ tag: el.tagName, cls: typeof el.className === 'string' ? el.className : '', right: Math.round(el.getBoundingClientRect().right), boxRight: Math.round(box.right), text: (el.textContent || '').trim().slice(0, 30) }));
      return {
        modal: document.querySelector('.finish-review')?.scrollWidth > document.querySelector('.finish-review')?.clientWidth + 1,
        scroll: scroll?.scrollWidth > scroll?.clientWidth + 1,
        page: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        finishHeight: document.querySelector('#summarySaveAction')?.getBoundingClientRect().height || 0,
        offenders,
      };
    });
    console.log('320/200% finish:', JSON.stringify(overflow));
    await context.close();
  }
  // 320px dark, 200% text paused state.
  {
    const { context, page } = await open(browser, { theme: 'dark', width: 320, zoom: true, paused: true });
    await enterWorkout(page);
    await page.screenshot({ path: path.join(OUT, 'paused-workout-320-dark-200.png') });
    const pausedOverflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      panel: document.getElementById('workoutPausedPanel')?.scrollWidth > document.getElementById('workoutPausedPanel')?.clientWidth + 1,
      resumeHeight: document.getElementById('workoutResumeBtn')?.getBoundingClientRect().height || 0,
      paused: document.getElementById('workoutPausedDuration')?.textContent,
      active: document.getElementById('workoutPausedActive')?.textContent,
    }));
    await context.close();
  }
  // Completed review from Home opens canonical History detail.
  {
    const { context, page } = await open(browser, { theme: 'light', width: 390, finished: true });
    await page.locator('#homePrimaryCta').click();
    await page.waitForSelector('#activitiesScreen', { state: 'visible' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, 'completed-review-history-detail-390-light.png') });
    await context.close();
  }
  // Notifications settings page with active-workout preferences.
  {
    const { context, page } = await open(browser, { theme: 'dark', width: 390 });
    await page.evaluate(() => {
      location.hash = '#/settings/reminders';
    });
    await page.waitForSelector('#settingsOverlay.active', { timeout: 5000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'settings-active-workout-notification-390-dark.png') });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log('Workout Experience 3.0 captures written to', OUT);
