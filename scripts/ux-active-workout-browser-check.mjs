// =============================================================================
// UX1 — ACTIVE STRENGTH WORKOUT BROWSER CHECK
//
// Drives the REAL cockpit against the deterministic synthetic athlete
// (scripts/lib/synthetic-athlete.mjs) and asserts the experience contract:
//   • exercise identity + reviewed written technique without the retired photos;
//   • one compact, exercise-wide load decision with an explicit precedence
//     (engine suggestion → plan starting load → previous-only fallback);
//   • one explicit "Use" action that fills eligible blank rows, persists the
//     draft immediately (kg AND lb) and never completes a set or starts rest;
//   • fast logging: tick, next-set cue, completed feedback, rest timer;
//   • exactly one open exercise after jump/add/options/tick;
//   • a withdrawn completed set withdraws every count, PR and comparison;
//   • named exercise navigation and real session progress;
//   • resume, offline reload and a hybrid (lift + run) day;
//   • 320/390/412, light/dark, 200% text, 44px controls and keyboard flow.
//
// It never touches a real athlete's storage: the fixture is authored in the
// repository and seeded into a fresh isolated browser context.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState,
  SYNTHETIC_CLOCK_MS,
  SYNTHETIC_STORAGE_KEY,
  SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';
import { stampCompletedSet } from '../js/exercises/load-model.js';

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
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const shotDir = process.env.UX1_SCREENSHOTS;

async function screenshot(page, name, { fullPage = false } = {}) {
  if (!shotDir) return;
  await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage });
}

async function newPage(browser, { width = 390, height = 844, theme = 'dark', zoom = false, weightUnit = 'kg', stateTransform = null, safeBottom = 0, next = false } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height },
    deviceScaleFactor: 2,
    timezoneId: SYNTHETIC_TIMEZONE,
    colorScheme: theme,
    // The default helper models an established Classic profile; explicit
    // New-shell checks opt out of that Classic-default shim.
    preserveDashboardPreference: next,
  });
  if (safeBottom > 0) {
    await context.addInitScript((px) => {
      const apply = () => document.documentElement?.style?.setProperty('--app-safe-bottom', `${px}px`);
      if (!apply()) document.addEventListener('DOMContentLoaded', apply, { once: true });
    }, safeBottom);
  }
  const state = buildSyntheticAthleteState({ theme, weightUnit });
  if (next) {
    state.settings.ui = {
      ...(state.settings.ui || {}),
      dashboard: {
        ...(state.settings.ui?.dashboard || {}),
        experience: 'next',
        introduction: 'accepted',
        presentation: {
          ...(state.settings.ui?.dashboard?.presentation || {}),
          nav: 'five',
          todayStyle: 'performance',
          artwork: false,
        },
      },
    };
  }
  // Stamp prior completed sets into the current calculation cohort so live
  // PR badges/announcements have a comparable baseline (the remediation
  // contract: live evaluation must match the persisted stamped set).
  for (const week of Object.values(state.weeks || {})) {
    for (const dayLifts of Object.values(week?.lifts || {})) {
      if (!dayLifts || typeof dayLifts !== 'object') continue;
      for (const [liftName, sets] of Object.entries(dayLifts)) {
        if (!Array.isArray(sets)) continue;
        dayLifts[liftName] = sets.map((set) => stampCompletedSet(set, liftName, state));
      }
    }
  }
  if (typeof stateTransform === 'function') stateTransform(state);
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text())) {
      errors.push(message.text());
    }
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  return { context, page, errors };
}

async function enterCockpit(page) {
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding .tl-today');
  // V7 makes a ready strength Start one tap into the running cockpit. These
  // checks need the unstarted preview with its day selector, so use the
  // existing Choose another workout picker.
  const secondary = page.locator('#trainLanding .tl-today__secondary');
  if (await secondary.count()) {
    await secondary.first().click();
    await page.waitForSelector('#programWorkoutPicker.active');
    const mon = page.locator('#programWorkoutPicker [data-action="select-program-workout"][data-day="mon"]');
    if (await mon.count()) await mon.first().click();
    else await page.locator('#programWorkoutPicker [data-action="select-program-workout"]').first().click();
  } else {
    await page.locator('#trainLanding .tl-today__primary').first().click();
  }
  await page.waitForSelector('#trainCockpit:not([hidden])');
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
}

async function startOrResume(page) {
  const activeHead = page.locator('#cockpitActiveHead');
  if (await activeHead.isVisible()) return;
  const start = page.locator('#startWorkoutBtn');
  if (await start.isVisible()) await start.click();
  else await page.evaluate(() => document.querySelector('#startWorkoutBtn')?.click());
  await page.waitForSelector('#cockpitActiveHead:not([hidden])');
  await page.waitForTimeout(250);
}

const activeCard = (page) => page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();

async function openTechnique(page) {
  const technique = activeCard(page).locator('.cockpit-technique-link').first();
  const before = await page.evaluate(() => document.activeElement?.className || '');
  await technique.click();
  await page.waitForSelector('#exerciseDetailModal.active');
  await page.waitForTimeout(250);
  const guideText = (await page.locator('#exerciseDetailBody').textContent()) || '';
  const mediaCount = await page.locator('#exerciseDetailBody img, #exerciseDetailBody video').count();
  const close = page.locator('#exerciseDetailModal [data-action="close-exercise-detail"]');
  const closeSize = await close.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  });
  await close.click();
  await page.waitForFunction(() => !document.getElementById('exerciseDetailModal')?.classList.contains('active'));
  const after = await page.evaluate(() => document.activeElement?.className || '');
  return { guideText, closeSize, before, after, mediaCount };
}

async function runVisualPass(browser, { width, theme, zoom = false }) {
  const tag = `${width}px ${theme}${zoom ? ' 200%' : ''}`;
  const { context, page, errors } = await newPage(browser, { width, theme, zoom });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = activeCard(page);
    await card.waitFor({ state: 'visible' });

    const seen = await card.evaluate((element) => {
      const focus = element.querySelector('.cockpit-focus');
      const use = element.querySelector('.cockpit-focus__use');
      const technique = element.querySelector('.cockpit-technique-link');
      const rows = [...element.querySelectorAll('.cockpit-set-row')];
      const rect = (node) => node ? node.getBoundingClientRect() : null;
      const useRect = rect(use);
      return {
        name: element.querySelector('.cockpit-ex-name')?.textContent?.trim() || '',
        position: element.querySelector('.cockpit-ex-position')?.textContent?.trim() || '',
        target: element.querySelector('.cockpit-ex-target')?.textContent?.trim() || '',
        railCount: document.querySelectorAll('#cockpitExerciseRail .cockpit-exercise-rail__item').length,
        nextAria: element.querySelector('.cockpit-set-row.is-next')?.getAttribute('aria-current') || '',
        strayNextAria: [...element.querySelectorAll('.cockpit-set-row:not(.is-next)')]
          .filter((row) => row.hasAttribute('aria-current')).length,
        focusText: focus?.textContent || '',
        focusKind: focus?.getAttribute('data-focus-kind') || '',
        legacyMedia: element.querySelectorAll('.exercise-media-thumb, .cockpit-focus__media, .cockpit-focus--guide').length,
        techniqueLabel: technique?.getAttribute('aria-label') || '',
        techniqueHeight: Math.round(technique?.getBoundingClientRect().height || 0),
        useSize: useRect ? { w: Math.round(useRect.width), h: Math.round(useRect.height) } : null,
        focusHeight: Math.round(focus?.getBoundingClientRect().height || 0),
        kicker: focus?.querySelector('.cockpit-focus__kicker')?.textContent?.trim() || '',
        count: element.querySelector('.cockpit-ex-progress-count')?.textContent?.trim() || '',
        sessionSets: document.getElementById('cockpitActiveSets')?.textContent?.trim() || '',
        railLabel: document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item')?.getAttribute('aria-label') || '',
        railText: document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        nextRows: element.querySelectorAll('.cockpit-set-row.is-next').length,
        prevText: element.querySelector('.previous-session')?.textContent || '',
        expandedCards: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').length,
        firstSetTop: Math.round(rows[0]?.getBoundingClientRect().top || 0),
      };
    });

    check(/Barbell Bench Press/.test(seen.name), `${tag}: current exercise name is not prominent ("${seen.name}")`);
    check(seen.position === `Exercise 1 of ${seen.railCount}`,
      `${tag}: exercise position is "${seen.position}", expected Exercise 1 of ${seen.railCount}`);
    check(seen.nextAria === 'true' && seen.strayNextAria === 0,
      `${tag}: next-set row needs aria-current=true only on the next row (${seen.nextAria}/${seen.strayNextAria})`);
    check(/4 × 5/.test(seen.target), `${tag}: target is missing ("${seen.target}")`);
    check(seen.focusKind === 'suggestion', `${tag}: the engine suggestion is not the focus block (${seen.focusKind})`);
    check(seen.kicker === 'Suggested next set', `${tag}: the load decision is mislabelled ("${seen.kicker}")`);
    check(/82\.5 kg × 5/.test(seen.focusText), `${tag}: focus block does not show the engine's 82.5 kg × 5 (${seen.focusText})`);
    check(/You reached 5 reps on all 4 sets at 80 kg/.test(seen.focusText), `${tag}: the suggestion does not name its recorded evidence (${seen.focusText})`);
    check(seen.useSize && seen.useSize.h >= 44 && seen.useSize.w >= 44,
      `${tag}: Use suggestion is ${seen.useSize?.w}×${seen.useSize?.h}, below 44px`);
    check(seen.count === '0/4', `${tag}: card completion count should start at 0/4, got ${seen.count}`);
    check(seen.sessionSets === '0/10', `${tag}: session sets should start at 0/10, got ${seen.sessionSets}`);
    check(/0 of 4 working sets done/.test(seen.railLabel) && /0\/4/.test(seen.railText),
      `${tag}: rail progress is wrong (${seen.railLabel} / ${seen.railText})`);
    check(seen.nextRows === 1, `${tag}: exactly one next-set cue expected, got ${seen.nextRows}`);
    check(seen.expandedCards === 1, `${tag}: expected one open exercise, got ${seen.expandedCards}`);
    // The load block stays one compact surface. At 320 the action wraps below
    // the copy, which is a deliberate narrow-screen layout rather than a second
    // panel; the 390 contract keeps the tighter budget.
    if (!zoom) {
      const focusBudget = width < 360 ? 140 : 105;
      check(seen.focusHeight <= focusBudget,
        `${tag}: the load block is ${seen.focusHeight}px tall, over its ${focusBudget}px budget`);
    }
    if (width === 390 && !zoom) {
      check(seen.firstSetTop <= 523,
        `${tag}: the first set starts at ${seen.firstSetTop}px, below the before-UX1 522.5px baseline`);
    }

    check(/Last performed/i.test(seen.prevText) && /80kg × 5/.test(seen.prevText),
      `${tag}: the previous-session disclosure lost its evidence`);
    check(seen.legacyMedia === 0, `${tag}: the old exercise photos must not appear in the logger`);
    check(/written technique/i.test(seen.techniqueLabel) && seen.techniqueHeight >= 44, `${tag}: reviewed written technique must remain reachable at 44px`);

    const guide = await openTechnique(page);
    check(/How to perform it/.test(guide.guideText) && /Safety/.test(guide.guideText), `${tag}: written technique did not open the reviewed instructions`);
    check(guide.mediaCount === 0, `${tag}: the technique sheet still renders retired media`);
    check(guide.closeSize && guide.closeSize.height >= 44, `${tag}: technique close is below 44px`);
    check(/cockpit-technique-link/.test(guide.after), `${tag}: closing the guide did not return focus to its written technique control`);
    await page.evaluate(() => window.scrollTo(0, 0));

    const layout = await page.evaluate(() => {
      const root = document.documentElement;
      const sticky = document.querySelector('.cockpit-active-sticky');
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const cardTop = card?.getBoundingClientRect().top || 0;
      const stickyBottom = sticky?.getBoundingClientRect().bottom || 0;
      const small = [...document.querySelectorAll('#trainCockpit button, #cockpitTimerBar button')]
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden'
            && (rect.width < 44 || rect.height < 44);
        })
        .map((el) => `${(el.textContent || '').trim().slice(0, 24)}:${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`);
      return {
        pageOverflow: root.scrollWidth - root.clientWidth,
        cardClipped: cardTop < stickyBottom - 1,
        cardTop: Math.round(cardTop),
        stickyBottom: Math.round(stickyBottom),
        small,
        visibleRows: (() => {
          const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect();
          const navTop = nav ? nav.top : window.innerHeight;
          return [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row')]
            .filter((row) => {
              const rect = row.getBoundingClientRect();
              return rect.top >= 0 && rect.bottom <= navTop + 1;
            }).length;
        })(),
      };
    });
    check(layout.pageOverflow <= 1, `${tag}: the cockpit overflows horizontally by ${layout.pageOverflow}px`);
    check(!layout.cardClipped, `${tag}: the active card starts under the sticky band (${layout.cardTop} < ${layout.stickyBottom})`);
    check(layout.small.length === 0, `${tag}: controls below 44px: ${layout.small.join(', ')}`);
    if (width === 390 && !zoom) {
      check(layout.visibleRows >= 2,
        `${tag}: only ${layout.visibleRows} complete working-set rows fit above the nav`);
    }
    check(errors.length === 0, `${tag}: browser errors: ${errors.join(' | ')}`);

    await screenshot(page, `ux1-after-${width}-${theme}${zoom ? '-200' : ''}`);
    console.log(`  ${tag} · ${seen.focusText.split('\n').filter(Boolean).slice(0, 2).join(' · ')}`);
  } finally {
    await context.close();
  }
}

async function runInteractionPass(browser) {
  const { context, page, errors } = await newPage(browser, { width: 390, theme: 'dark' });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = activeCard(page);

    // Accept the suggestion: fills blank rows, never completes them.
    await card.locator('.cockpit-focus__use').click();
    await page.waitForTimeout(120);
    const accepted = await card.evaluate((element) => ({
      weights: [...element.querySelectorAll('.cockpit-set-row:not(.type-warmup) .input-weight-node')].map((input) => input.value),
      reps: [...element.querySelectorAll('.cockpit-set-row:not(.type-warmup) .input-reps-node')].map((input) => input.value),
      completed: [...element.querySelectorAll('.cockpit-set-row .gym-check')].map((input) => input.checked),
      status: element.querySelector('.cockpit-focus__status')?.textContent || '',
      focused: document.activeElement?.className || '',
    }));
    check(accepted.weights.slice(0, 4).every((value) => value === '82.5'),
      `suggestion did not fill blank weights: ${accepted.weights.join(',')}`);
    check(accepted.reps.slice(0, 4).every((value) => value === '5'),
      `suggestion did not fill blank reps: ${accepted.reps.join(',')}`);
    check(accepted.completed.every((value) => value === false), 'Use suggestion must not complete any set');
    check(/Filled 4 sets at 82\.5kg/.test(accepted.status), `suggestion status is not honest: "${accepted.status}"`);
    check(/input-weight-node/.test(accepted.focused), 'Use suggestion should focus the first weight field');

    // Tick S1 and prove the fast-logging feedback path.
    await card.locator('.cockpit-set-row').nth(0).locator('.gym-check').click();
    await page.waitForTimeout(300);
    const logged = await page.evaluate(() => {
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const rows = [...card.querySelectorAll('.cockpit-set-row')];
      const timer = document.getElementById('cockpitTimerBar');
      return {
        firstComplete: rows[0]?.classList.contains('is-complete'),
        secondNext: rows[1]?.classList.contains('is-next'),
        progressText: card.querySelector('.cockpit-ex-progress-count')?.textContent,
        sessionSets: document.getElementById('cockpitActiveSets')?.textContent,
        rail: document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item')?.getAttribute('aria-label'),
        railText: document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        timerActive: !!timer?.classList.contains('active'),
        timerClock: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        focusedRow: document.activeElement?.closest?.('.cockpit-set-row')?.getAttribute('data-set-index') || '',
        doneFocused: !!document.activeElement?.matches?.('.gym-check:checked'),
      };
    });
    check(logged.firstComplete, 'ticking S1 did not mark the row complete');
    check(logged.secondNext, 'S2 was not marked as the next set');
    check(logged.progressText === '1/4', `card completion count did not update (${logged.progressText})`);
    check(logged.sessionSets === '1/10', `session set count did not update (${logged.sessionSets})`);
    check(/1 of 4 working sets done/.test(logged.rail) && /1\/4/.test(logged.railText),
      `rail did not update (${logged.rail} / ${logged.railText})`);
    check(logged.timerActive, 'ticking a set did not start the rest timer');
    check(/\d+:\d\d/.test(logged.timerClock), `rest timer has no clock: "${logged.timerClock}"`);
    check(logged.focusedRow === '0' && logged.doneFocused,
      `tick should retain focus on Done, focused row ${logged.focusedRow}`);

    // Keyboard: weight → value → next weight, all inside the real cockpit.
    await card.locator('.cockpit-set-row').nth(1).locator('.input-weight-node').focus();
    await page.keyboard.press('Enter');
    const afterFirstEnter = await page.evaluate(() => document.activeElement?.className || '');
    await page.keyboard.press('Enter');
    const afterSecondEnter = await page.evaluate(() => ({
      className: document.activeElement?.className || '',
      row: document.activeElement?.closest?.('.cockpit-set-row')?.getAttribute('data-set-index') || '',
    }));
    check(/input-set-value-node/.test(afterFirstEnter), `Enter did not move weight → value (${afterFirstEnter})`);
    check(/input-weight-node/.test(afterSecondEnter.className) && afterSecondEnter.row === '2',
      `Enter did not move value → next weight (${afterSecondEnter.className} row ${afterSecondEnter.row})`);

    // Named exercise navigation.
    await page.locator('#cockpitExerciseRail .cockpit-exercise-rail__item[data-liftname="Barbell Row"]').click();
    await page.waitForTimeout(300);
    const navigated = await page.evaluate(() => {
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const rail = document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item[aria-current="step"]');
      const sticky = document.querySelector('.cockpit-active-sticky');
      return {
        name: card?.querySelector('.cockpit-ex-name')?.textContent?.trim() || '',
        position: card?.querySelector('.cockpit-ex-position')?.textContent?.trim() || '',
        railName: rail?.getAttribute('data-liftname') || '',
        railText: rail?.textContent || '',
        cardTop: card?.getBoundingClientRect().top || 0,
        stickyBottom: sticky?.getBoundingClientRect().bottom || 0,
      };
    });
    check(/Barbell Row/.test(navigated.name), `rail navigation opened "${navigated.name}"`);
    check(/^Exercise 2 of /.test(navigated.position),
      `rail navigation did not update exercise position (${navigated.position})`);
    check(navigated.railName === 'Barbell Row', `rail active state is "${navigated.railName}"`);
    check(/Row/.test(navigated.railText), 'rail still shows only numbers, not a recognisable exercise name');
    check(navigated.cardTop >= navigated.stickyBottom - 1,
      `jumped card starts under the sticky band (${Math.round(navigated.cardTop)} < ${Math.round(navigated.stickyBottom)})`);

    // Advanced controls are still reachable without being the default path.
    await page.locator('.cockpit-exercise:not(.collapsed) [data-action="open-exercise-options"]').click();
    await page.waitForSelector('.exercise-config-overlay');
    const optionsVisible = await page.evaluate(() => {
      const overlay = document.querySelector('.exercise-config-overlay');
      return !!overlay && /Set shape/.test(overlay.textContent || '') && /Load default/.test(overlay.textContent || '');
    });
    check(optionsVisible, 'advanced exercise options no longer open from the card');
    await page.click('.exercise-config-overlay [data-cm="cancel"]');
    await page.waitForTimeout(250);
    const afterOptions = await page.evaluate(() => ({
      expanded: [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')]
        .map((card) => card.getAttribute('data-liftname')),
      rail: document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item[aria-current="step"]')?.getAttribute('data-liftname') || '',
    }));
    check(afterOptions.expanded.length === 1 && afterOptions.expanded[0] === 'Barbell Row',
      `options: expected only Barbell Row open (${afterOptions.expanded.join(', ')})`);
    check(afterOptions.rail === 'Barbell Row', `options: rail selection moved to "${afterOptions.rail}"`);

    check(errors.length === 0, `interaction pass browser errors: ${errors.join(' | ')}`);
    await screenshot(page, 'ux1-after-interaction-390-dark');
  } finally {
    await context.close();
  }
}

// V8 — the exposed restart/flush guard reflects the real active workout and
// flushes the visible draft through the existing save owner.
async function runLifecycleGuardPass(browser) {
  const { context, page, errors } = await newPage(browser, { width: 390, theme: 'dark' });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const active = await page.evaluate(() => window._hybridGetWorkoutLifecycle?.() || null);
    check(active && active.blocked === true,
      `V8 lifecycle: active workout is not blocked from restart (${JSON.stringify(active)})`);
    check(active.sessionKey && active.message, 'V8 lifecycle: active guard lacks session identity/message');

    const row = activeCard(page).locator('.cockpit-set-row').first();
    await row.locator('.input-weight-node').fill('61');
    await page.evaluate(() => /** @type {HTMLElement|null} */ (document.activeElement)?.blur());
    await page.waitForTimeout(200);
    const flushing = await page.evaluate(() => window._hybridGetWorkoutLifecycle?.() || null);
    check(flushing?.blocked === true && flushing.reasons?.includes('workout-draft'),
      `V8 lifecycle: draft did not block restart (${JSON.stringify(flushing)})`);

    const flushed = await page.evaluate(() => window._hybridFlushWorkoutForRestart?.() || null);
    check(flushed?.ok === true, `V8 lifecycle: flush failed (${JSON.stringify(flushed)})`);
    check(flushed?.blocked === true && flushed?.hasDraft === true,
      'V8 lifecycle: flush must not pretend an active workout is already restart-safe');
    const storedDraft = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const week = state.weeks?.['5'] || state.weeks?.[String(state.currentWeek)] || {};
      const rows = Object.values(week.lifts?.mon || {}).flat();
      return rows.some((set) => String(set?.w ?? '') === '61');
    });
    check(storedDraft, 'V8 lifecycle: flush did not persist the visible draft');
    check(errors.length === 0, `V8 lifecycle browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

async function runResumeAndOfflinePass(browser) {
  const { context, page, errors } = await newPage(browser, { width: 390, theme: 'dark' });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = activeCard(page);
    await card.locator('.cockpit-focus__use').click();
    await card.locator('.cockpit-set-row').nth(0).locator('.gym-check').click();
    await page.waitForTimeout(300);

    // Resume: a reload must return to the same live session and logged set.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    // The home view becomes active before renderHome finishes under load;
    // wait for the hydrated week strip so the Train nav opens the landing.
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await enterCockpit(page);
    await startOrResume(page);
    const resumed = await page.evaluate(() => {
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return {
        active: !!document.getElementById('cockpitActiveHead') && !document.getElementById('cockpitActiveHead').hidden,
        checked: !!card?.querySelector('.cockpit-set-row .gym-check')?.checked,
        count: card?.querySelector('.cockpit-ex-progress-count')?.textContent?.trim() || '',
        weights: [...(card?.querySelectorAll('.cockpit-set-row .input-weight-node') || [])].map((input) => input.value),
        focus: card?.querySelector('.cockpit-focus')?.getAttribute('data-focus-kind') || '',
      };
    });
    check(resumed.active, 'resume: the active-session head did not come back');
    check(resumed.checked, 'resume: the completed set was lost');
    check(resumed.count === '1/4', `resume: card completion count reset (${resumed.count})`);
    check(resumed.weights.every((value) => value === '82.5'),
      `resume: the accepted suggestion was lost (${resumed.weights.join(',')})`);
    check(resumed.focus === 'suggestion', 'resume: the suggestion block disappeared');

    // Offline: wait for the worker to own the app, then reload with no network.
    await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) throw new Error('no service worker');
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(() => reject(new Error('service worker not ready')), 20000)),
      ]);
    });
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForSelector('#view-home.active', { timeout: 20000 });
    await enterCockpit(page);
    await startOrResume(page);
    const offline = await page.evaluate(() => {
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return {
        name: card?.querySelector('.cockpit-ex-name')?.textContent?.trim() || '',
        focus: card?.querySelector('.cockpit-focus')?.getAttribute('data-focus-kind') || '',
        technique: !!card?.querySelector('.cockpit-technique-link'),
        legacyMedia: !!card?.querySelector('.exercise-media-thumb, .cockpit-focus__media'),
      };
    });
    check(/Barbell Bench Press/.test(offline.name), `offline: the cockpit did not restore ("${offline.name}")`);
    check(offline.focus === 'suggestion', 'offline: the suggestion block disappeared');
    check(offline.technique && !offline.legacyMedia, 'offline: written technique should remain available without legacy media');
    const guide = await openTechnique(page);
    check(/How to perform it/.test(guide.guideText) && guide.mediaCount === 0, 'offline: reviewed written technique must open without media');
    await page.evaluate(() => window.scrollTo(0, 0));
    await screenshot(page, 'ux1-after-offline-390-dark');
    await context.setOffline(false);
    check(errors.length === 0, `resume/offline browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

// F1 (corrective): accepting the suggestion is a DRAFT write. It must survive an
// immediate reload in BOTH units, without completing a set or starting a rest.
async function runPersistencePass(browser, weightUnit, { range = false } = {}) {
  const tag = `persistence ${weightUnit}${range ? ' rep range' : ''}`;
  const { context, page, errors } = await newPage(browser, {
    width: 390, theme: 'dark', weightUnit,
    stateTransform: range ? (state) => {
      // No current-activation progression: this plan offers an actual starting
      // load but a rep range, not a fabricated exact rep count.
      for (const week of ['1', '2', '3', '4']) {
        const source = state.weeks[week];
        state.weeks[`arch:old:${week}`] = { ...source, activationId: 'act_archived_history' };
        delete state.weeks[week];
      }
      const target = state.customPrograms.find((row) => row.id === state.activeProgramId).prescriptions.mon['Barbell Bench Press'];
      target.weight = 60;
      target.reps = '8–12';
    } : null,
  });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = activeCard(page);

    const offered = await card.evaluate((element) => {
      const focus = element.querySelector('.cockpit-focus');
      const use = focus?.querySelector('.cockpit-focus__use');
      return {
        kind: focus?.getAttribute('data-focus-kind') || '',
        useLabel: use?.textContent?.trim() || '',
        weight: use?.getAttribute('data-suggest-weight') || '',
        reps: use?.getAttribute('data-suggest-reps') || '',
      };
    });
    check(offered.kind === (range ? 'target' : 'suggestion'), `${tag}: unexpected load decision (${offered.kind})`);
    if (range) check(offered.reps === '', `${tag}: rep range was converted to a made-up exact count`);
    check(offered.useLabel === `Use ${offered.weight} ${weightUnit}`,
      `${tag}: Use action names ${offered.useLabel || 'nothing'}, expected ${offered.weight}${weightUnit}`);

    await card.locator('.cockpit-focus__use').click();

    const accepted = await page.evaluate((unit) => {
      const element = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
      const stored = state.weeks['5']?.lifts?.mon?.['Barbell Bench Press'] || [];
      return {
        weights: [...element.querySelectorAll('.input-weight-node')].map((input) => input.value),
        reps: [...element.querySelectorAll('.input-reps-node')].map((input) => input.value),
        completed: [...element.querySelectorAll('.cockpit-set-row .gym-check')].map((input) => input.checked),
        storedWeights: stored.map((row) => Number(row.w)),
        storedReps: stored.map((row) => String(row.r ?? '')),
        status: element.querySelector('.cockpit-focus__status')?.textContent || '',
        timerActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        restSnapshot: localStorage.getItem('hybrid_restTimer_v1') || '',
        unit,
      };
    }, weightUnit);

    check(accepted.weights.slice(0, 4).every((value) => value === offered.weight),
      `${tag}: Use did not fill the displayed ${offered.weight} (${accepted.weights.join(',')})`);
    check(accepted.reps.slice(0, 4).every((value) => value === offered.reps),
      `${tag}: Use did not fill the displayed ${offered.reps} reps (${accepted.reps.join(',')})`);
    check(accepted.completed.every((value) => value === false), `${tag}: Use completed a set`);
    check(accepted.storedWeights.slice(0, 4).every((value) => Number.isFinite(value) && value > 0),
      `${tag}: accepted draft was not persisted to state (${accepted.storedWeights.join(',')})`);
    if (range) check(accepted.storedWeights.slice(0, 4).every((value) => Math.abs(value - 60) <= 0.03),
      `${tag}: accepted plan load is not represented in canonical kg (${accepted.storedWeights.join(',')})`);
    check(accepted.storedReps.slice(0, 4).every((value) => value === offered.reps),
      `${tag}: accepted reps were not persisted to state`);
    check(accepted.status.includes(`Filled 4 sets at ${offered.weight}${weightUnit}`),
      `${tag}: status is not honest: "${accepted.status}"`);
    check(!accepted.timerActive && !accepted.restSnapshot, `${tag}: Use started a rest timer`);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await enterCockpit(page);
    await startOrResume(page);
    const resumed = await page.evaluate((unit) => {
      const element = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return {
        weights: [...element.querySelectorAll('.input-weight-node')].map((input) => input.value),
        reps: [...element.querySelectorAll('.input-reps-node')].map((input) => input.value),
        completed: [...element.querySelectorAll('.cockpit-set-row .gym-check')].map((input) => input.checked),
        count: element.querySelector('.cockpit-ex-progress-count')?.textContent?.trim() || '',
        pr: element.querySelectorAll('.cockpit-set-row.is-pr, .set-pr-badge, .set-cmp').length,
        timerActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        unit,
      };
    }, weightUnit);
    check(resumed.weights.slice(0, 4).every((value) => value === offered.weight),
      `${tag}: reload lost the accepted display load (${resumed.weights.join(',')})`);
    check(resumed.reps.slice(0, 4).every((value) => value === offered.reps),
      `${tag}: reload lost the accepted reps (${resumed.reps.join(',')})`);
    check(resumed.completed.every((value) => value === false), `${tag}: reload invented completions`);
    check(resumed.count === '0/4', `${tag}: reload changed the completion count (${resumed.count})`);
    check(resumed.pr === 0, `${tag}: reload invented a PR claim`);
    check(!resumed.timerActive, `${tag}: reload resumed a rest that never started`);
    await screenshot(page, `ux1-after-persistence-${weightUnit}${range ? '-range' : ''}`);
    check(errors.length === 0, `${tag}: browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

// F2 (corrective): exactly one exercise may be open, no matter how the athlete
// moves through jump / append / options / tick. F6: the row ghost is the
// next-set truth; the load block stays exercise-wide.
async function runFocusTruthPass(browser) {
  const { context, page, errors } = await newPage(browser, { width: 390, theme: 'dark' });
  try {
    await enterCockpit(page);
    await startOrResume(page);

    const heading = page.locator('.cockpit-exercise[data-liftname="Barbell Row"] [data-action="toggle-accordion"]');
    // The exercise heading is another entry to the same selection state.
    for (const action of ['open heading', 'tap open heading']) {
      await heading.click();
      const selection = await page.evaluate(() => ({
        open: [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')].map((card) => card.getAttribute('data-liftname')),
        rail: [...document.querySelectorAll('#cockpitExerciseRail [aria-current="step"]')].map((item) => item.getAttribute('data-liftname')),
      }));
      check(selection.open.length === 1 && selection.open[0] === 'Barbell Row', `${action}: open cards ${selection.open.join(', ')}`);
      check(selection.rail.length === 1 && selection.rail[0] === 'Barbell Row', `${action}: rail selection ${selection.rail.join(', ')}`);
    }

    // F2 — jump, then append a set. Both must leave the jumped card open alone.
    await page.locator('#cockpitExerciseRail .cockpit-exercise-rail__item[data-liftname="Barbell Row"]').click();
    await page.waitForTimeout(250);
    await page.locator('.cockpit-exercise:not(.collapsed) [data-action="append-set"]').click();
    await page.waitForTimeout(300);
    const opened = await page.evaluate(() => {
      const expanded = [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')];
      return {
        names: expanded.map((card) => card.getAttribute('data-liftname')),
        rail: document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item[aria-current="step"]')?.getAttribute('data-liftname') || '',
        rowCount: expanded[0]?.querySelectorAll('.cockpit-set-row').length || 0,
      };
    });
    check(opened.names.length === 1, `append: ${opened.names.length} exercises are open (${opened.names.join(', ')})`);
    check(opened.names[0] === 'Barbell Row', `append: the wrong exercise is open (${opened.names[0]})`);
    check(opened.rail === 'Barbell Row', `append: rail selection is "${opened.rail}"`);
    check(opened.rowCount === 4, `append: the new row did not survive the re-render (${opened.rowCount} rows)`);

    // F2 — a tick must not open the next exercise while this one is still the
    // athlete's focus.
    const rowCard = activeCard(page);
    await rowCard.locator('.cockpit-set-row').nth(0).locator('.input-weight-node').fill('80');
    await rowCard.locator('.cockpit-set-row').nth(0).locator('.input-reps-node').fill('8');
    await rowCard.locator('.cockpit-set-row').nth(0).locator('.gym-check').click();
    await page.waitForTimeout(300);
    const afterTick = await page.evaluate(() => ({
      expanded: [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')]
        .map((card) => card.getAttribute('data-liftname')),
      rail: document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item[aria-current="step"]')?.getAttribute('data-liftname') || '',
    }));
    check(afterTick.expanded.length === 1 && afterTick.expanded[0] === 'Barbell Row',
      `tick: expected only Barbell Row open (${afterTick.expanded.join(', ')})`);
    check(afterTick.rail === 'Barbell Row', `tick: rail selection moved to "${afterTick.rail}"`);

    // F6 — the row ghost is the next-set truth; the block stays exercise-wide.
    await page.locator('#cockpitExerciseRail .cockpit-exercise-rail__item[data-liftname="Barbell Bench Press"]').click();
    await page.waitForTimeout(250);
    const bench = activeCard(page);
    const first = bench.locator('.cockpit-set-row').nth(0);
    const sessionBefore = await page.evaluate(() => document.getElementById('cockpitActiveSets')?.textContent?.trim() || '');
    await first.locator('.input-weight-node').fill('60');
    await first.locator('.input-reps-node').fill('8');
    await first.locator('.gym-check').click();
    await page.waitForTimeout(300);
    const ghost = await page.evaluate(() => {
      const element = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const rows = [...element.querySelectorAll('.cockpit-set-row')];
      const next = rows[1];
      const focus = element.querySelector('.cockpit-focus');
      return {
        weight: next?.querySelector('.input-weight-node')?.placeholder || '',
        reps: next?.querySelector('.input-reps-node')?.placeholder || '',
        focusText: focus?.textContent || '',
        focusKind: focus?.getAttribute('data-focus-kind') || '',
      };
    });
    check(ghost.weight === '60' && ghost.reps === '8',
      `next-set ghost does not follow S1 (${ghost.weight}×${ghost.reps})`);
    check(/Suggested next set/.test(ghost.focusText), 'the load decision label disappeared');
    check(ghost.focusKind === 'suggestion', `the load decision disappeared (${ghost.focusKind})`);
    await screenshot(page, 'ux1-after-next-set-ghost');
    check(errors.length === 0, `focus truth browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

// F3 (corrective): correcting a completed set to an invalid value withdraws
// every completion surface with it: check, count, session total, rail, next
// cue, comparison, PR claim and the stored flag.
async function runWithdrawnSetPass(browser) {
  const { context, page, errors } = await newPage(browser, { width: 390, theme: 'dark' });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = activeCard(page);
    const first = card.locator('.cockpit-set-row').nth(0);
    const sessionBefore = await page.evaluate(() => document.getElementById('cockpitActiveSets')?.textContent?.trim() || '');
    await first.locator('.input-weight-node').fill('60');
    await first.locator('.input-reps-node').fill('8');
    await first.locator('.gym-check').click();
    await page.waitForTimeout(300);

    await page.evaluate(() => {
      const row = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row');
      const reps = row.querySelector('.input-reps-node');
      reps.value = '0';
      reps.dispatchEvent(new Event('input', { bubbles: true }));
      reps.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(350);
    const withdrawn = await page.evaluate(() => {
      const element = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const row = element.querySelector('.cockpit-set-row');
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
      const stored = state.weeks['5']?.lifts?.mon?.['Barbell Bench Press']?.[0];
      return {
        complete: row.classList.contains('is-complete'),
        next: row.classList.contains('is-next'),
        tick: !!row.querySelector('.gym-check')?.checked,
        count: element.querySelector('.cockpit-ex-progress-count')?.textContent?.trim() || '',
        session: document.getElementById('cockpitActiveSets')?.textContent?.trim() || '',
        rail: document.querySelector('#cockpitExerciseRail .cockpit-exercise-rail__item')?.getAttribute('aria-label') || '',
        cmp: !!row.querySelector('.set-cmp'),
        pr: row.classList.contains('is-pr'),
        nextWeight: element.querySelectorAll('.cockpit-set-row')[1]?.querySelector('.input-weight-node')?.placeholder || '',
        nextReps: element.querySelectorAll('.cockpit-set-row')[1]?.querySelector('.input-reps-node')?.placeholder || '',
        storedComplete: !!stored?.c,
        storedReps: String(stored?.r ?? ''),
      };
    });
    check(!withdrawn.complete && !withdrawn.tick, 'invalidated set still looks complete');
    check(withdrawn.next, 'the invalidated set was not restored as the next action');
    check(withdrawn.count === '0/4', `card count kept the withdrawn set (${withdrawn.count})`);
    check(withdrawn.session === sessionBefore, `session count kept the withdrawn set (${withdrawn.session}, expected ${sessionBefore})`);
    check(/0 of 4 working sets done/.test(withdrawn.rail), `rail kept the withdrawn set (${withdrawn.rail})`);
    check(!withdrawn.cmp && !withdrawn.pr, 'the withdrawn set kept its comparison/PR claim');
    check(withdrawn.nextWeight === '60' && withdrawn.nextReps === '5',
      `the withdrawn set left a stale next-set ghost (${withdrawn.nextWeight}×${withdrawn.nextReps})`);
    check(!withdrawn.storedComplete && withdrawn.storedReps === '0', 'storage kept the withdrawn completion');
    await screenshot(page, 'ux1-after-invalidated-set');
    check(errors.length === 0, `withdrawn set browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

// F4 (corrective): the exercise-wide load is written only into eligible blank
// rows. A warm-up, drop set and AMRAP row keep their own targets, while a
// cleared ordinary row is still eligible.
async function runSuggestionEligibilityPass(browser) {
  const { context, page, errors } = await newPage(browser, { width: 390, theme: 'dark' });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = activeCard(page);

    await card.locator('[data-action="append-warmup-set"]').click();
    await page.waitForTimeout(250);
    const rows = card.locator('.cockpit-set-row');
    check(await rows.count() === 5, `eligibility: warm-up did not add one row (${await rows.count()})`);

    await rows.nth(1).locator('.input-weight-node').fill('60');
    await rows.nth(1).locator('.input-reps-node').fill('8');
    // The drop affordance appears once real work is logged; tick, add the drop,
    // then withdraw the tick so the source row is an ordinary blank again.
    await rows.nth(1).locator('.gym-check').click();
    await page.waitForTimeout(250);
    await card.locator('[data-action="append-drop-set"]').click();
    await page.waitForTimeout(300);
    check(await rows.count() === 6, `eligibility: drop did not add one row (${await rows.count()})`);

    await rows.nth(1).locator('.gym-check').click();
    await rows.nth(1).locator('.input-weight-node').fill('');
    await rows.nth(1).locator('.input-reps-node').fill('');

    await rows.nth(2).locator('.set-num-lbl').click();
    await page.waitForSelector('#setSheet.active');
    await page.click('#setSheetType [data-action="set-sheet-type"][data-type="F"]');
    await page.click('#setSheet [data-action="close-set-sheet"]');
    await page.waitForTimeout(250);

    const ghosts = await page.evaluate(() => {
      const element = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return [...element.querySelectorAll('.cockpit-set-row')].map((row) => ({
        type: row.getAttribute('data-set-type') || '',
        weight: row.querySelector('.input-weight-node')?.getAttribute('placeholder') || '',
        reps: row.querySelector('.input-reps-node')?.getAttribute('placeholder') || '',
      }));
    });
    check(ghosts[0]?.type === 'W' && !/82\.5/.test(ghosts[0]?.weight || ''),
      `eligibility: the suggestion ghost leaked into the warm-up (${ghosts[0]?.weight})`);
    check(ghosts[2]?.type === 'F' && !/82\.5/.test(ghosts[2]?.weight || ''),
      `eligibility: the suggestion ghost leaked into AMRAP (${ghosts[2]?.weight})`);

    await card.locator('.cockpit-focus__use').click();
    await page.waitForTimeout(300);
    const filled = await page.evaluate(() => {
      const element = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      return {
        rows: [...element.querySelectorAll('.cockpit-set-row')].map((row) => ({
          type: row.getAttribute('data-set-type') || '',
          weight: row.querySelector('.input-weight-node')?.value ?? '',
          reps: row.querySelector('.input-reps-node')?.value ?? '',
          complete: !!row.querySelector('.gym-check')?.checked,
        })),
        status: element.querySelector('.cockpit-focus__status')?.textContent || '',
      };
    });
    const byIndex = filled.rows;
    check(byIndex[0]?.type === 'W' && byIndex[0]?.weight === '' && byIndex[0]?.reps === '',
      `eligibility: warm-up was filled (${byIndex[0]?.weight}×${byIndex[0]?.reps})`);
    check(byIndex[2]?.type === 'F' && byIndex[2]?.weight === '' && byIndex[2]?.reps === '',
      `eligibility: AMRAP was filled (${byIndex[2]?.weight}×${byIndex[2]?.reps})`);
    check(byIndex[5]?.type === 'D' && byIndex[5]?.weight === '47.5' && byIndex[5]?.reps === '8',
      `eligibility: drop was rewritten (${byIndex[5]?.weight}×${byIndex[5]?.reps})`);
    for (const index of [1, 3, 4]) {
      check(byIndex[index]?.weight === '82.5' && byIndex[index]?.reps === '5',
        `eligibility: ordinary row ${index} was not filled (${byIndex[index]?.weight}×${byIndex[index]?.reps})`);
    }
    check(filled.rows.every((row) => row.complete === false), 'eligibility: Use completed a set');
    check(/Filled 3 sets at 82\.5kg/.test(filled.status),
      `eligibility: status is not honest: "${filled.status}"`);
    await screenshot(page, 'ux1-after-suggestion-eligibility');
    check(errors.length === 0, `suggestion eligibility browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

// F5 (corrective): a current-plan starting load outranks history, while the
// archived previous performance stays visible in its own disclosure.
async function runPlanPrecedencePass(browser) {
  const { context, page, errors } = await newPage(browser, {
    width: 390,
    theme: 'dark',
    stateTransform: (state) => {
      // Archive the four completed weeks under another activation. Progression
      // is activation-scoped, so the engine has no current suggestion, but the
      // date-stamped workouts remain visible as history.
      for (const week of ['1', '2', '3', '4']) {
        const source = state.weeks[week];
        if (!source) continue;
        state.weeks[`arch:old:${week}`] = { ...source, activationId: 'act_archived_history' };
        delete state.weeks[week];
      }
      const program = state.customPrograms.find((row) => row.id === state.activeProgramId);
      if (program?.prescriptions?.mon?.['Barbell Bench Press']) {
        program.prescriptions.mon['Barbell Bench Press'].weight = 60;
      }
    },
  });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const seen = await page.evaluate(() => {
      const element = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const focus = element.querySelector('.cockpit-focus');
      return {
        kind: focus?.getAttribute('data-focus-kind') || '',
        kicker: focus?.querySelector('.cockpit-focus__kicker')?.textContent?.trim() || '',
        value: focus?.querySelector('.cockpit-focus__value')?.textContent?.trim() || '',
        use: focus?.querySelector('.cockpit-focus__use')?.textContent?.trim() || '',
        history: element.querySelector('.previous-session')?.textContent || '',
      };
    });
    check(seen.kind === 'target', `plan target: focus is "${seen.kind}", not the plan target`);
    check(seen.kicker === 'Plan target', `plan target: mislabelled "${seen.kicker}"`);
    check(/^60 kg × 5/.test(seen.value), `plan target: shows "${seen.value}"`);
    check(seen.use === 'Use 60 kg', `plan target: Use action is "${seen.use}"`);
    check(/Last performed/i.test(seen.history) && /80kg × 5/.test(seen.history),
      'plan target: the historical performance disappeared from the disclosure');
    check(errors.length === 0, `plan precedence browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

// Bulk logging can report a completion and start rest ONLY for sets that the
// same manual-entry validator actually accepts. Exercise-wide actions are
// available even for a first-time lift with no numeric load.
async function runBulkLogTruthPass(browser) {
  const { context, page, errors } = await newPage(browser, {
    width: 390, theme: 'dark',
    stateTransform: (state) => {
      for (const week of ['1', '2', '3', '4']) delete state.weeks[week];
      state.exerciseStats = {};
    },
  });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = activeCard(page);
    const bulk = card.locator('[data-action="log-all-target"]');
    const snap = () => card.evaluate((element) => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
      const stored = state.weeks['5']?.lifts?.mon?.['Barbell Bench Press'] || [];
      return {
        checked: [...element.querySelectorAll('.gym-check')].map((row) => row.checked),
        stored: stored.map((row) => !!row.c),
        count: element.querySelector('.cockpit-ex-progress-count')?.textContent?.trim() || '',
        toast: document.getElementById('sysToast')?.textContent || '',
        rest: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
      };
    });

    await bulk.click();
    const empty = await snap();
    check(empty.checked.length === 4 && empty.checked.every((done) => !done) && empty.stored.every((done) => !done),
      'bulk: a first-time exercise with no load logged a set');
    check(empty.count === '0/4' && !empty.rest && /No sets logged/.test(empty.toast),
      `bulk: false success for an empty exercise (${empty.count}, rest=${empty.rest}, ${empty.toast})`);

    const rows = card.locator('.cockpit-set-row');
    for (let index = 0; index < 4; index++) {
      await rows.nth(index).locator('.input-weight-node').fill('60');
      await rows.nth(index).locator('.input-reps-node').fill(index === 1 ? '0' : '5');
    }
    await bulk.click();
    const mixed = await snap();
    const expected = [true, false, true, true];
    check(JSON.stringify(mixed.checked) === JSON.stringify(expected) && JSON.stringify(mixed.stored) === JSON.stringify(expected),
      `bulk: the mixed batch committed invalid or missed valid sets (${mixed.checked}, ${mixed.stored})`);
    check(mixed.count === '3/4' && mixed.rest && /Logged 3 sets · 1 set needs valid values/.test(mixed.toast),
      `bulk: mixed batch count/rest/feedback disagree (${mixed.count}, rest=${mixed.rest}, ${mixed.toast})`);

    await rows.nth(1).locator('.input-reps-node').fill('5');
    await bulk.click();
    const finished = await snap();
    check(finished.checked.every(Boolean) && finished.stored.every(Boolean) && finished.count === '4/4',
      'bulk: the repaired final set was not completed');
    check(/Logged 1 set ✓/.test(finished.toast), `bulk: final count is not honest (${finished.toast})`);
    check(errors.length === 0, `bulk: browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

async function runHybridPass(browser) {  const { context, page, errors } = await newPage(browser, { width: 390, theme: 'light' });
  try {
    await enterCockpit(page);
    await page.click('#cockpitDaySelectorBar .day-pill[data-day="thu"]');
    await page.waitForTimeout(300);
    const hybrid = await page.evaluate(() => {
      const run = document.getElementById('cockpitRunPanel');
      const names = [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-ex-name')].map((el) => el.textContent.trim());
      return {
        title: document.getElementById('cockpitWorkoutTitle')?.textContent?.trim() || '',
        runVisible: !!run && !run.hidden && !run.classList.contains('run-collapsed'),
        runText: run?.textContent || '',
        names,
      };
    });
    check(/Push/i.test(hybrid.title), `hybrid: wrong workout title "${hybrid.title}"`);
    check(hybrid.runVisible, 'hybrid: the planned run panel is not visible');
    check(/Easy run|6 km|Run/i.test(hybrid.runText), 'hybrid: the run card does not name the planned run');
    check(hybrid.names.some((name) => /Incline/.test(name)), `hybrid: push lifts missing (${hybrid.names.join(', ')})`);
    await startOrResume(page);
    check(await page.locator('#cockpitActiveHead').isVisible(), 'hybrid: the session did not start');
    await screenshot(page, 'ux1-after-hybrid-390-light');
    check(errors.length === 0, `hybrid browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

async function runRestLayoutPass(browser, { width, theme, zoom = false, safeBottom = 0 }) {
  const tag = `UX4 ${width}px ${theme}${zoom ? ' 200%' : ''}${safeBottom ? ` inset ${safeBottom}` : ''}`;
  const { context, page, errors } = await newPage(browser, { width, theme, zoom, safeBottom });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = activeCard(page);
    const use = card.locator('.cockpit-focus__use');
    if (await use.count()) await use.click();
    const rows = card.locator('.cockpit-set-row');
    await rows.nth(0).locator('.gym-check').click();
    await page.waitForTimeout(220);
    await rows.nth(1).locator('.gym-check').click();
    await page.waitForTimeout(500);

    const read = () => page.evaluate(() => {
      const bar = document.getElementById('cockpitTimerBar');
      const nav = document.querySelector('.bottom-nav');
      const sticky = document.querySelector('.cockpit-session-active .cockpit-active-sticky');
      const view = document.getElementById('view-workout');
      const nextRow = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row.is-next')
        || document.activeElement?.closest?.('.cockpit-set-row');
      const rect = (node) => {
        const r = node?.getBoundingClientRect?.();
        return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height } : null;
      };
      const barRect = rect(bar);
      const navRect = rect(nav);
      const controls = [...(bar?.querySelectorAll('button') || [])]
        .map((button) => {
          const r = button.getBoundingClientRect();
          return { label: button.getAttribute('aria-label') || button.textContent.trim(), width: r.width, height: r.height };
        })
        .filter((control) => control.width > 0 && control.height > 0);
      const actionButtons = [...(bar?.querySelectorAll('.rest-pill__actions button') || [])];
      const gaps = [];
      for (let index = 1; index < actionButtons.length; index += 1) {
        gaps.push(actionButtons[index].getBoundingClientRect().left - actionButtons[index - 1].getBoundingClientRect().right);
      }
      const style = bar ? getComputedStyle(bar) : null;
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const header = card?.querySelector('.cockpit-header');
      const stickyRect = rect(sticky);
      const cardRect = rect(card);
      const headerRect = rect(header);
      const stickyStyle = sticky ? getComputedStyle(sticky) : null;
      return {
        active: !!bar?.classList.contains('active'),
        status: document.getElementById('restTimerStatus')?.textContent?.trim() || '',
        clock: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        bar: barRect,
        nav: navRect,
        navInset: navRect ? Math.round(innerHeight - navRect.bottom) : null,
        stickyBottom: stickyRect?.bottom || 0,
        stickyHeight: stickyRect?.height || 0,
        stickyBackground: stickyStyle?.backgroundColor || '',
        stickyBackdrop: stickyStyle?.backdropFilter || stickyStyle?.webkitBackdropFilter || '',
        stickyBorderBottom: parseFloat(stickyStyle?.borderBottomWidth || '0') || 0,
        stickyOffset: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cockpit-sticky-offset')) || 0,
        card: cardRect,
        header: headerRect,
        cardHeaderPartial: !!(cardRect && headerRect && stickyRect
          && cardRect.top < stickyRect.bottom - 1 && headerRect.bottom > stickyRect.bottom + 1),
        nextRow: rect(nextRow),
        gap: barRect && navRect ? navRect.top - barRect.bottom : null,
        controls,
        gaps,
        background: style?.backgroundColor || '',
        backdrop: style?.backdropFilter || style?.webkitBackdropFilter || '',
        viewOpen: !!view?.classList.contains('rest-dock-open'),
        viewPaddingBottom: view ? parseFloat(getComputedStyle(view).paddingBottom) : 0,
        focusedRow: document.activeElement?.closest?.('.cockpit-set-row')?.getAttribute('data-set-index') ?? '',
        focusedClass: document.activeElement?.className || '',
        toastShown: !!document.getElementById('sysToast')?.classList.contains('show'),
        announcer: document.getElementById('workoutLiveAnnouncer')?.textContent?.trim() || '',
        prBadges: document.querySelectorAll('#cockpitExercisesContainer .cockpit-set-row.is-pr .pr-badge').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    const layout = await read();
    check(layout.active, `${tag}: ticking a set did not open the rest dock`);
    check(/^rgb\(\d/.test(layout.stickyBackground) && layout.stickyBackdrop === 'none'
      && layout.stickyBorderBottom >= 1,
    `${tag}: sticky active-session band is not opaque bordered chrome (${layout.stickyBackground}, backdrop ${layout.stickyBackdrop}, border ${layout.stickyBorderBottom})`);
    check(Math.abs(layout.stickyOffset - layout.stickyHeight) <= 2,
      `${tag}: dynamic sticky scroll offset ${layout.stickyOffset}px disagrees with measured ${layout.stickyHeight}px`);
    check(!layout.cardHeaderPartial,
      `${tag}: scrolled card heading is clipped by the sticky band (${JSON.stringify({ card: layout.card, header: layout.header, stickyBottom: layout.stickyBottom })})`);
    check(layout.status === 'Rest', `${tag}: running rest status is "${layout.status}"`);
    check(/^\d+:\d\d$/.test(layout.clock), `${tag}: running rest clock is "${layout.clock}"`);
    check(layout.gap != null && Math.abs(layout.gap - 8) <= 1,
      `${tag}: dock-to-nav gap is ${layout.gap}px, expected 8px`);
    check(layout.bar && Math.abs(layout.bar.left - 16) <= 1 && Math.abs(layout.bar.right - (width - 16)) <= 1 && layout.bar.width <= 568,
      `${tag}: dock gutter is not the 16px content gutter (${layout.bar?.left}–${layout.bar?.right})`);
    check(/^rgb\(\d/.test(layout.background), `${tag}: dock background is not opaque (${layout.background})`);
    check(layout.backdrop === 'none', `${tag}: dock still uses backdrop blur (${layout.backdrop})`);
    if (safeBottom) check(layout.navInset === safeBottom, `${tag}: nav inset is ${layout.navInset}px, expected ${safeBottom}px`);
    check(layout.controls.length === 5, `${tag}: expected five visible dock controls (including Rate set), got ${layout.controls.length}`);
    check(layout.controls.some((control) => /^Rate set \d+$/.test(control.label)),
      `${tag}: the dock lost its quiet rating action (${layout.controls.map((control) => control.label).join(', ')})`);
    for (const control of layout.controls) {
      check(control.width >= 44 && control.height >= 44,
        `${tag}: ${control.label} is ${Math.round(control.width)}×${Math.round(control.height)}px, below 44px`);
    }
    check(layout.gaps.length === 2 && layout.gaps.every((gap) => Math.abs(gap - 4) <= 1),
      `${tag}: dock action gaps are ${layout.gaps.map((gap) => Math.round(gap)).join(',')}px, expected 4px`);
    check(layout.nextRow && layout.nextRow.bottom <= layout.bar.top - 7,
      `${tag}: next row bottom ${Math.round(layout.nextRow?.bottom || 0)} does not clear the dock top ${Math.round(layout.bar?.top || 0)}`);
    check(layout.nextRow && layout.nextRow.top >= layout.stickyBottom - 1,
      `${tag}: next row top ${Math.round(layout.nextRow?.top || 0)} sits under the sticky header ${Math.round(layout.stickyBottom)}`);
    check(layout.focusedRow === '1' && /gym-check/.test(layout.focusedClass),
      `${tag}: focus is not on the completed Done control (row ${layout.focusedRow}, ${layout.focusedClass})`);
    check(layout.viewOpen, `${tag}: the workout scroller did not reserve the dock`);
    check(layout.viewPaddingBottom >= layout.bar.height + 8,
      `${tag}: reserved padding ${layout.viewPaddingBottom}px is below the ${layout.bar.height + 8}px dock clearance`);
    check(layout.prBadges >= 2, `${tag}: completed rows lost their record badges (${layout.prBadges})`);
    check(!layout.toastShown, `${tag}: a transient PR toast still covers the logging surface`);
    check(/New personal record for Barbell Bench Press/.test(layout.announcer),
      `${tag}: the live PR announcement is missing ("${layout.announcer}")`);
    check(layout.overflow <= 1, `${tag}: the dock causes ${layout.overflow}px horizontal overflow`);

    await page.click('#restPauseBtn');
    await page.waitForTimeout(180);
    const paused = await read();
    check(paused.status === 'Paused', `${tag}: paused status is "${paused.status}"`);
    check(/rest-pill__pause/.test(paused.focusedClass), `${tag}: pause did not retain focus on its control`);
    await page.click('#restPauseBtn');
    await page.waitForTimeout(180);
    check((await read()).status === 'Rest', `${tag}: resume did not restore the Rest status`);

    await rows.nth(2).locator('.gym-check').click();
    await page.waitForTimeout(260);
    await rows.nth(3).locator('.gym-check').click();
    await page.waitForTimeout(450);
    const finalSet = await page.evaluate(() => ({
      row: document.activeElement?.closest?.('.cockpit-set-row')?.getAttribute('data-set-index') ?? '',
      cls: document.activeElement?.className || '',
      bottom: Math.round(document.activeElement?.closest?.('.cockpit-set-row')?.getBoundingClientRect?.().bottom || 0),
      dockTop: Math.round(document.getElementById('cockpitTimerBar')?.getBoundingClientRect?.().top || 0),
    }));
    check(finalSet.row === '3' && /gym-check/.test(finalSet.cls),
      `${tag}: the final set did not keep focus (row ${finalSet.row}, ${finalSet.cls})`);
    check(finalSet.bottom <= finalSet.dockTop - 7,
      `${tag}: the final set bottom ${finalSet.bottom} does not clear the dock ${finalSet.dockTop}`);

    await page.click('[data-action="dismiss-rest"]');
    await page.waitForTimeout(300);
    const skipped = await page.evaluate(() => {
      const bar = document.getElementById('cockpitTimerBar');
      const view = document.getElementById('view-workout');
      return {
        active: !!bar?.classList.contains('active'),
        viewOpen: !!view?.classList.contains('rest-dock-open'),
        status: document.getElementById('restTimerStatus')?.textContent?.trim() || '',
        row: document.activeElement?.closest?.('.cockpit-set-row')?.getAttribute('data-set-index') ?? '',
        cls: document.activeElement?.className || '',
      };
    });
    check(!skipped.active && !skipped.viewOpen, `${tag}: Skip left the dock or its clearance behind`);
    check(skipped.status === 'Rest', `${tag}: hidden dock status is "${skipped.status}"`);
    check(skipped.row === '3' && /gym-check/.test(skipped.cls),
      `${tag}: Skip focus did not return to the last completed tick (row ${skipped.row}, ${skipped.cls})`);

    await screenshot(page, `ux4-rest-after-${width}-${theme}${zoom ? '-200' : ''}${safeBottom ? '-inset' : ''}`);
    check(errors.length === 0, `${tag}: browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

// TI1 — the cockpit consumes the same recorded evidence as the receipt:
// incomplete work suppresses the increase; a graduated 28-day return eases
// back to a hold instead of adding load; a hard-effort completed prescription
// maintains the target; the disclosure explains it.
async function runTi1EvidencePass(browser) {
  const readFocus = (page) => page.evaluate(() => {
    const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
    const focus = card?.querySelector('.cockpit-focus');
    const details = card?.querySelector('.previous-session');
    return {
      kind: focus?.getAttribute('data-focus-kind') || '',
      text: focus?.textContent || '',
      use: focus?.querySelector('.cockpit-focus__use')?.textContent?.trim() || '',
      useVisible: !!(focus?.querySelector('.cockpit-focus__use')?.getBoundingClientRect().height),
      disclosure: details?.textContent || '',
    };
  });

  {
    // Pre-start: the athlete can read the target but cannot write it yet.
    const { context, page, errors } = await newPage(browser, { width: 390, theme: 'light' });
    try {
      await enterCockpit(page);
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
      const seen = await readFocus(page);
      check(/82\.5 kg × 5/.test(seen.text), `TI1 pre-start: the suggestion is not readable (${seen.text})`);
      check(seen.useVisible === false, 'TI1 pre-start: the write control is visible before Start');
      check(errors.length === 0, `TI1 pre-start browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  {
    const { context, page, errors } = await newPage(browser, {
      width: 390, theme: 'light',
      stateTransform: (state) => {
        const week = state.weeks['4'];
        week.lifts.mon['Barbell Bench Press'] = week.lifts.mon['Barbell Bench Press'].slice(0, 2);
      },
    });
    try {
      await enterCockpit(page);
      await startOrResume(page);
      const seen = await readFocus(page);
      check(seen.kind !== 'suggestion', `TI1 partial: still offered a suggestion (${seen.kind})`);
      check(/no complete matching prescription/.test(seen.text),
        `TI1 partial: the suppression reason is missing (${seen.text})`);
      check(!/Use 82\.5/.test(seen.use), 'TI1 partial: the increase action survived incomplete evidence');
      check(errors.length === 0, `TI1 partial browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  {
    const { context, page, errors } = await newPage(browser, {
      width: 390, theme: 'light',
      stateTransform: (state) => {
        for (const key of ['1', '2', '3']) delete state.weeks[key].lifts.mon?.['Barbell Bench Press'];
        state.weeks['4'].dates.mon = '2026-11-02';
      },
    });
    try {
      await enterCockpit(page);
      await startOrResume(page);
      const seen = await readFocus(page);
      check(seen.kind === 'suggestion', `TI1 return: the 28-day ease-back hold lost its target (${seen.kind})`);
      check(seen.text.includes('Easing back after 28 days') && /keep 80 kg and rebuild from 5 reps before adding weight/.test(seen.text),
        `TI1 return: the 28-day ease-back copy is missing (${seen.text})`);
      check(!/82\.5 kg/.test(seen.text + seen.use), 'TI1 return: ease-back must not add load');
      check(/Use 80 kg/.test(seen.use), `TI1 return: the ease-back hold should keep the prior load (${seen.use})`);
      check(errors.length === 0, `TI1 return browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  {
    const { context, page, errors } = await newPage(browser, {
      width: 390, theme: 'light',
      stateTransform: (state) => {
        const sets = state.weeks['4'].lifts.mon['Barbell Bench Press'];
        sets[sets.length - 1].failure = true;
      },
    });
    try {
      await enterCockpit(page);
      await startOrResume(page);
      const seen = await readFocus(page);
      check(seen.kind === 'suggestion', `TI1 hard effort: the maintain target disappeared (${seen.kind})`);
      check(/80 kg × 5/.test(seen.text), `TI1 hard effort: should hold 80 kg × 5 (${seen.text})`);
      check(/a set marked as failure/.test(seen.text),
        `TI1 hard effort: the failure evidence is missing (${seen.text})`);
      check(/Use 80 kg/.test(seen.use), `TI1 hard effort: the maintain action is missing (${seen.use})`);
      await page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .previous-session > summary').click();
      await page.waitForTimeout(150);
      const disclosed = await readFocus(page);
      check(/Why this target\?/.test(disclosed.disclosure),
        'TI1 hard effort: the disclosure does not explain the target');
      check(/Source:/.test(disclosed.disclosure),
        'TI1 hard effort: the disclosure does not name the source date and set sequence');
      check(errors.length === 0, `TI1 hard effort browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }
}

// 0.40.1 — Android ongoing-workout / rest-complete notification return.
// Native MainActivity dispatches `hybrid:open-workout`; the web layer must
// preserve the exact running cockpit (DOM, scroll, open exercise, unfinished
// input, rest/elapsed clocks, navigation entries) instead of rebuilding it and
// resetting window scroll to 0.
async function runNotificationReturnPass(browser) {
  const { context, page, errors } = await newPage(browser, {
    width: 390, height: 420, theme: 'dark',
    stateTransform: (state) => {
      // Long synthetic workout: extra added exercises make middle/bottom scroll
      // positions meaningful (owner reproduction used a 750px scroll offset).
      const week = state.weeks['5'];
      week.liftMeta = week.liftMeta || { mon: {} };
      week.liftMeta.mon = week.liftMeta.mon || {};
      for (const name of ['Incline Dumbbell Press', 'Lateral Raise', 'Cable Triceps Pushdown']) {
        week.lifts.mon[name] = Array.from({ length: 5 }, () => ({ r: '' }));
        if (!week.liftOrder.mon.includes(name)) week.liftOrder.mon.push(name);
        week.liftMeta.mon[name] = { origin: 'added' };
      }
    },
  });
  try {
    await enterCockpit(page);
    await startOrResume(page);
    const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
    const firstRow = card.locator('.cockpit-set-row').first();
    await firstRow.locator('.input-weight-node').fill('60');
    await firstRow.locator('.input-set-value-node').fill('5');
    await firstRow.locator('.gym-check').click();
    await page.waitForSelector('#cockpitTimerBar.active');
    // Let any card/rest smooth-scroll animation settle before measuring.
    await page.waitForTimeout(700);
    // Leave one unfinished row with typed values in the still-open exercise.
    const unfinished = card.locator('.cockpit-set-row').nth(1);
    await unfinished.locator('.input-weight-node').fill('62.5');
    await unfinished.locator('.input-set-value-node').fill('6');
    await page.waitForTimeout(350);

    const readGeometry = () => page.evaluate(() => {
      const root = document.documentElement;
      const expanded = [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')]
        .map((el) => el.getAttribute('data-liftname'));
      const inputs = [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row')]
        .map((row) => ({
          w: row.querySelector('.input-weight-node')?.value ?? '',
          v: row.querySelector('.input-set-value-node')?.value ?? '',
        }));
      return {
        scrollY: Math.round(window.scrollY),
        maxScroll: Math.max(0, Math.round((document.scrollingElement?.scrollHeight || root.scrollHeight) - window.innerHeight)),
        expanded,
        inputs,
        restStatus: document.getElementById('restTimerStatus')?.textContent?.trim() || '',
        restClock: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
        elapsed: document.getElementById('cockpitActiveElapsed')?.textContent?.trim()
          || document.getElementById('workoutDurationClock')?.textContent?.trim() || '',
        volume: document.getElementById('cockpitActiveVolume')?.textContent?.trim() || '',
        sets: document.getElementById('cockpitActiveSets')?.textContent?.trim() || '',
        cockpitActive: !!document.querySelector('#trainCockpit') &&
          !document.getElementById('view-workout')?.classList.contains('is-hidden')
          && !document.querySelector('#trainCockpit [hidden]'),
        historyLength: history.length,
        checked: [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-set-row .gym-check')]
          .map((input) => input.checked),
      };
    });

    const first = await readGeometry();
    await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row')];
      window.__notificationProbe = {
        container: document.getElementById('cockpitExercisesContainer'),
        card: document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)'),
        input: rows[1]?.querySelector('.input-weight-node'),
      };
      window.__notificationPreserved = 0;
      document.addEventListener('hybrid:workout-return-preserved', () => { window.__notificationPreserved += 1; }, { once: true });
    });

    for (const target of ['middle', 'bottom']) {
      const y = await page.evaluate((position) => {
        const max = Math.max(0, document.scrollingElement.scrollHeight - window.innerHeight);
        const next = position === 'bottom' ? Math.max(0, document.scrollingElement.scrollHeight) : Math.min(max, Math.max(750, Math.floor(max / 2)));
        window.scrollTo(0, next);
        return Math.round(window.scrollY);
      }, target);
      await page.waitForTimeout(80);
      const before = await readGeometry();
      const atBottom = target === 'bottom' ? await page.evaluate(() => {
        const y = window.scrollY;
        window.scrollTo(0, y + 100);
        const stayed = Math.abs(window.scrollY - y) <= 1;
        window.scrollTo(0, y);
        return stayed;
      }) : null;
      await page.evaluate(() => window.dispatchEvent(new Event('hybrid:open-workout')));
      await page.waitForTimeout(80);
      const after = await readGeometry();
      const probe = await page.evaluate(() => ({
        sameContainer: window.__notificationProbe.container === document.getElementById('cockpitExercisesContainer'),
        sameCardConnected: !!window.__notificationProbe.card?.isConnected,
        sameInputConnected: !!window.__notificationProbe.input?.isConnected,
        sameInputValue: window.__notificationProbe.input?.value || '',
        preservedEvents: window.__notificationPreserved,
        stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}'),
      }));
      check(before.scrollY >= 300, `notification ${target}: fixture did not scroll enough (${before.scrollY}px, max ${before.maxScroll})`);
      if (target === 'bottom') check(atBottom === true, `notification bottom: scroll did not reach the bottom (${before.scrollY} vs ${before.maxScroll}, requested ${y})`);
      if (target === 'middle') check(y >= 700, `notification middle: scroll ${y} was not near the 750px reproduction offset`);
      check(after.scrollY === before.scrollY, `notification ${target}: scroll moved ${before.scrollY} → ${after.scrollY}`);
      check(JSON.stringify(after.expanded) === JSON.stringify(before.expanded), `notification ${target}: expanded exercise changed`);
      check(JSON.stringify(after.inputs) === JSON.stringify(before.inputs), `notification ${target}: unfinished inputs changed (${JSON.stringify(before.inputs)} -> ${JSON.stringify(after.inputs)})`);
      check(after.restStatus === before.restStatus && after.restClock === before.restClock, `notification ${target}: rest countdown was reset (${before.restStatus}/${before.restClock} -> ${after.restStatus}/${after.restClock})`);
      check(after.sets === before.sets && after.volume === before.volume, `notification ${target}: workout totals changed (${before.sets}/${before.volume} -> ${after.sets}/${after.volume})`);
      check(after.checked.join(',') === before.checked.join(','), `notification ${target}: completed-set state changed`);
      check(after.historyLength === before.historyLength, `notification ${target}: navigation history gained an entry (${before.historyLength} -> ${after.historyLength})`);
      check(probe.sameContainer, `notification ${target}: cockpit container DOM was reconstructed`);
      check(probe.sameCardConnected, `notification ${target}: expanded exercise card DOM was reconstructed`);
      check(probe.sameInputConnected, `notification ${target}: unfinished input DOM was replaced`);
      check(probe.sameInputValue === '62.5', `notification ${target}: unfinished input value was replaced (${probe.sameInputValue})`);
      check(probe.preservedEvents >= 1, `notification ${target}: notification return did not take the preserved path`);
    }

    // Repeated taps remain no-ops and never duplicate activity/sets.
    const beforeRepeats = await readGeometry();
    const workoutDataSnapshot = () => page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const weeks = {};
      for (const [weekKey, week] of Object.entries(state.weeks || {})) {
        weeks[weekKey] = {};
        for (const [day, lifts] of Object.entries(week?.lifts || {})) {
          weeks[weekKey][day] = Object.fromEntries(Object.entries(lifts || {}).map(([name, sets]) => [
            name, Array.isArray(sets) ? sets.map((row) => `${row.w ?? ''}|${row.r ?? ''}|${row.c === true ? 1 : 0}`) : sets,
          ]));
        }
      }
      return JSON.stringify({ weeks, activeStrengthSessionKey: state.activeStrengthSessionKey || null, currentWeek: state.currentWeek });
    });
    // Let the pending 400ms draft autosave from the unfinished input flush first.
    await page.waitForTimeout(650);
    const storedBefore = await workoutDataSnapshot();
    for (let i = 0; i < 3; i += 1) {
      await page.evaluate(() => window.dispatchEvent(new Event('hybrid:open-workout')));
      await page.waitForTimeout(35);
    }
    const afterRepeats = await readGeometry();
    const storedAfter = await workoutDataSnapshot();
    check(afterRepeats.scrollY === beforeRepeats.scrollY, 'repeated notification taps reset scroll');
    check(afterRepeats.historyLength === beforeRepeats.historyLength, 'repeated notification taps added navigation entries');
    check(storedAfter === storedBefore, 'repeated notification taps rewrote workout data');

    // From another surface, the notification opens the one active workout
    // without resurrecting an old session or duplicating history entries.
    await page.click('.bottom-nav .nav-item[data-target="home"]');
    await page.waitForTimeout(200);
    const homeHistory = await page.evaluate(() => history.length);
    await page.evaluate(() => window.dispatchEvent(new Event('hybrid:open-workout')));
    await page.waitForTimeout(250);
    const returned = await readGeometry();
    check(returned.expanded.length >= 1, 'notification from Home did not open the active workout cockpit');
    check(returned.sets === beforeRepeats.sets && returned.volume === beforeRepeats.volume, 'notification from Home changed active totals');
    check(returned.checked.join(',') === beforeRepeats.checked.join(','), 'notification from Home reset or duplicated completed sets');
    const repeatHomeHistory = await page.evaluate(() => history.length);
    await page.evaluate(() => window.dispatchEvent(new Event('hybrid:open-workout')));
    await page.waitForTimeout(100);
    check(await page.evaluate(() => history.length) === repeatHomeHistory, 'notification return from Home pushed duplicate history entries');
    check(repeatHomeHistory >= homeHistory, 'notification return did not navigate');

    // Cold/no-timer state: a stale notification must never open a non-running
    // cockpit or resurrect a discarded/completed session.
    await page.evaluate(() => {
      localStorage.removeItem('hybrid_workoutStartTime');
      localStorage.removeItem('hybrid_workoutSessionKey');
    });
    const stale = await newPage(browser, { width: 390, theme: 'dark' });
    try {
      await stale.page.evaluate(() => window.dispatchEvent(new Event('hybrid:open-workout')));
      await stale.page.waitForTimeout(180);
      const staleCockpit = await stale.page.evaluate(() => {
        const view = document.getElementById('view-workout');
        const cockpit = document.getElementById('trainCockpit');
        return {
          activeHead: !!document.getElementById('cockpitActiveHead')?.offsetParent,
          cockpitFace: !!cockpit && !cockpit.hidden && !!view?.classList.contains('active'),
          startVisible: !!document.getElementById('startWorkoutBtn')?.offsetParent,
        };
      });
      check(!staleCockpit.activeHead && !staleCockpit.cockpitFace,
        `stale notification opened a cockpit without an active timer (${JSON.stringify(staleCockpit)})`);
      check(stale.errors.length === 0, `stale notification browser errors: ${stale.errors.join(' | ')}`);
    } finally {
      await stale.context.close();
    }
    check(errors.length === 0, `notification return browser errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

// 0.42.1 — Notification return across every Android entry surface and workout
// type, plus stale-callback and reload safety. Native `MainActivity` sends
// foreground reconciliation then `hybrid:open-workout`; the web layer must
// restore the one active session without losing inputs, active exercise, rest
// or scroll, and must close Settings / History before revealing the cockpit.
async function runNotificationMatrixPass(browser) {
  const readState = (page) => page.evaluate(() => {
    const expanded = [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')]
      .map((el) => el.getAttribute('data-liftname'));
    const inputs = [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row')]
      .map((row) => ({
        w: row.querySelector('.input-weight-node')?.value ?? '',
        v: row.querySelector('.input-set-value-node')?.value ?? '',
      }));
    const view = document.getElementById('view-workout');
    const cockpit = document.getElementById('trainCockpit');
    return {
      activeView: document.querySelector('.view-container.active')?.id || '',
      cockpitVisible: !!cockpit && !cockpit.hidden && !!view?.classList.contains('active'),
      activeHead: !!document.getElementById('cockpitActiveHead') && !document.getElementById('cockpitActiveHead').hidden,
      historyOpen: !!document.getElementById('activitiesScreen')
        && getComputedStyle(document.getElementById('activitiesScreen')).display !== 'none',
      historyPrimary: document.documentElement.dataset.dashboardHistory === 'open',
      settingsRoute: document.documentElement.classList.contains('settings-route'),
      navInert: !!document.querySelector('.bottom-nav')?.hasAttribute('inert'),
      rootInert: !!document.getElementById('app-root')?.hasAttribute('inert'),
      scrollY: Math.round(window.scrollY),
      expanded,
      inputs,
      restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
      restStatus: document.getElementById('restTimerStatus')?.textContent?.trim() || '',
      restClock: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
      volume: document.getElementById('cockpitActiveVolume')?.textContent?.trim() || '',
      sets: document.getElementById('cockpitActiveSets')?.textContent?.trim() || '',
      checked: [...document.querySelectorAll('#cockpitExercisesContainer .cockpit-set-row .gym-check')]
        .map((input) => input.checked),
      historyLength: history.length,
      title: document.getElementById('cockpitWorkoutTitle')?.textContent?.trim() || '',
      sessionKey: localStorage.getItem('hybrid_workoutSessionKey'),
      timerStart: localStorage.getItem('hybrid_workoutStartTime'),
      selectedDay: document.querySelector('#cockpitDaySelectorBar .day-pill.active')?.getAttribute('data-day') || '',
    };
  });

  const dispatchNativeReturn = (page) => page.evaluate(() => {
    // Same order as MainActivity's WorkoutReturnGate drain.
    window.dispatchEvent(new Event('app:foreground'));
    window.dispatchEvent(new Event('hybrid:open-workout'));
  });

  const addExtraExercises = (state) => {
    const week = state.weeks['5'];
    week.liftMeta = week.liftMeta || { mon: {} };
    week.liftMeta.mon = week.liftMeta.mon || {};
    for (const name of ['Incline Dumbbell Press', 'Lateral Raise', 'Cable Triceps Pushdown']) {
      week.lifts.mon[name] = Array.from({ length: 5 }, () => ({ r: '' }));
      if (!week.liftOrder.mon.includes(name)) week.liftOrder.mon.push(name);
      week.liftMeta.mon[name] = { origin: 'added' };
    }
  };

  const openProgrammedActive = async (page, { logSet = true, scrollTo = 620 } = {}) => {
    await enterCockpit(page);
    await startOrResume(page);
    if (logSet) {
      const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
      const firstRow = card.locator('.cockpit-set-row').first();
      await firstRow.locator('.input-weight-node').fill('60');
      await firstRow.locator('.input-set-value-node').fill('5');
      await firstRow.locator('.gym-check').click();
      await page.waitForSelector('#cockpitTimerBar.active');
      await page.waitForTimeout(700);
      const unfinished = card.locator('.cockpit-set-row').nth(1);
      await unfinished.locator('.input-weight-node').fill('62.5');
      await unfinished.locator('.input-set-value-node').fill('6');
      await page.waitForTimeout(350);
    }
    if (scrollTo > 0) {
      await page.evaluate((y) => window.scrollTo(0, y), scrollTo);
      await page.waitForTimeout(100);
    }
  };

  const runScenario = async (label, {
    next = false, stateTransform = null, setup, open, expectRest = true,
    expectScroll = true, checkAway = null, afterReturn = null,
  }) => {
    const { context, page, errors } = await newPage(browser, {
      width: 390, height: 620, theme: 'dark', next,
      stateTransform: (state) => {
        addExtraExercises(state);
        stateTransform?.(state);
      },
    });
    try {
      await setup(page);
      const base = await readState(page);
      await open(page);
      await page.waitForTimeout(250);
      const away = await readState(page);
      if (checkAway) checkAway(base, away);
      await dispatchNativeReturn(page);
      await page.waitForTimeout(400);
      const back = await readState(page);
      check(back.cockpitVisible, `${label}: cockpit is not visible after notification return (${JSON.stringify(back)})`);
      check(back.activeHead, `${label}: active-session head is missing after return`);
      check(!back.historyOpen && !back.historyPrimary, `${label}: History stayed open over the cockpit`);
      check(!back.settingsRoute, `${label}: Settings stayed open over the cockpit`);
      check(!back.navInert && !back.rootInert, `${label}: an inert overlay remained after return`);
      check(back.title === base.title, `${label}: active workout title changed (${base.title} -> ${back.title})`);
      check(back.sessionKey === base.sessionKey && back.sessionKey, `${label}: active session identity changed (${base.sessionKey} -> ${back.sessionKey})`);
      check(JSON.stringify(back.expanded) === JSON.stringify(base.expanded),
        `${label}: expanded exercise changed (${base.expanded} -> ${back.expanded})`);
      check(JSON.stringify(back.inputs) === JSON.stringify(base.inputs),
        `${label}: unfinished inputs changed (${JSON.stringify(base.inputs)} -> ${JSON.stringify(back.inputs)})`);
      check(back.sets === base.sets && back.volume === base.volume,
        `${label}: live totals changed (${base.sets}/${base.volume} -> ${back.sets}/${back.volume})`);
      check(JSON.stringify(back.checked) === JSON.stringify(base.checked), `${label}: completed-set state changed`);
      if (expectRest) {
        check(base.restActive && back.restActive && back.restStatus === base.restStatus,
          `${label}: rest timer was not preserved (${base.restActive}/${base.restStatus} -> ${back.restActive}/${back.restStatus})`);
      }
      if (expectScroll) {
        check(base.scrollY > 0 && back.scrollY === base.scrollY,
          `${label}: cockpit scroll was not preserved (${base.scrollY} -> ${back.scrollY})`);
      }
      check(errors.length === 0, `${label}: browser errors (${errors.join(' | ')})`);
      if (afterReturn) await afterReturn({ page, base, back, errors });
    } finally {
      await context.close();
    }
  };

  // Programmed workout returns from each alternate surface (New shell covers
  // the primary History destination; Classic covers the History overlay).
  for (const [label, next, open] of [
    ['notification New Analytics', true, async (page) => {
      await page.locator('.bottom-nav [data-target="analytics"]').click();
      await page.waitForTimeout(250);
    }],
    ['notification New Plans', true, async (page) => {
      await page.locator('.bottom-nav [data-target="program"]').click();
      await page.waitForTimeout(250);
    }],
    ['notification New Settings', true, async (page) => {
      await page.locator('.bottom-nav [data-target="home"]').click();
      await page.waitForTimeout(200);
      await page.locator('.dsh-header [data-action="open-settings"]').first().click();
      await page.waitForSelector('#settingsOverlay.active');
      await page.waitForTimeout(200);
    }],
    ['notification New History', true, async (page) => {
      await page.locator('#navHistoryItem').click();
      await page.waitForTimeout(250);
    }],
    ['notification Classic History overlay', false, async (page) => {
      await page.locator('.bottom-nav [data-target="home"]').click();
      await page.waitForTimeout(200);
      await page.locator('#homeHistoryBtn, [data-action="open-activities"]').first().click();
      await page.waitForTimeout(250);
    }],
  ]) {
    await runScenario(label, {
      next,
      setup: (page) => openProgrammedActive(page),
      open,
      checkAway: (base, away) => {
        check(away.cockpitVisible === false, `${label}: ${label.includes('History') ? 'History' : 'target surface'} did not replace the cockpit`);
        if (label.includes('History')) check(away.historyOpen === true, `${label}: History did not open before the notification tap`);
        if (label.includes('Settings')) check(away.settingsRoute === true, `${label}: Settings did not open before the notification tap`);
      },
    });
  }

  // Dated preview of another day's scheduled session away from the real timer.
  await runScenario('notification dated preview', {
    next: true,
    setup: (page) => openProgrammedActive(page, { logSet: false, scrollTo: 420 }),
    open: async (page) => {
      await page.locator('.bottom-nav [data-target="workout"]').click();
      await page.waitForSelector('#trainLanding .tl-today');
      await page.waitForTimeout(200);
      await page.locator('#trainWeekDays .home-week-day[data-home-date="2026-12-01"]').click();
      await page.waitForTimeout(200);
      const openScheduled = page.locator('#trainWeekDetail [data-action="select-program-workout"][data-date="2026-12-01"]');
      check(await openScheduled.count() === 1, 'notification dated preview: scheduled session control missing');
      await openScheduled.first().click();
      await page.waitForTimeout(350);
    },
    expectRest: false,
    checkAway: (base, away) => {
      check(away.title === 'Lower Strength' && away.title !== base.title,
        `notification dated preview: preview did not show the other day (${away.title} vs ${base.title})`);
      check(away.cockpitVisible, 'notification dated preview: dated preview cockpit did not open');
    },
  });

  // Routine-started one-off session.
  await runScenario('notification routine-started', {
    next: true,
    stateTransform: (state) => {
      state.routines = [{
        id: 'rtn_notify_audit', name: 'Notify Audit Routine', kind: 'routine', note: 'Audit note',
        days: { mon: { title: 'Notify Audit Routine', lifts: ['Barbell Bench Press', 'Barbell Row', 'Back Squat'] } },
        prescriptions: { mon: {
          'Barbell Bench Press': { sets: 4, reps: 5, weight: 60 },
          'Barbell Row': { sets: 4, reps: 8, weight: 50 },
          'Back Squat': { sets: 4, reps: 5, weight: 80 },
        } },
        createdAt: '2026-11-29T10:00:00.000Z', updatedAt: '2026-11-29T10:00:00.000Z',
      }];
    },
    setup: async (page) => {
      await page.locator('.bottom-nav [data-target="program"]').click();
      await page.waitForTimeout(300);
      await page.locator('#plansTabs [data-action="plans-tab"][data-tab="routines"]').click();
      await page.waitForSelector('#progLibraryContent .routine-card [data-action="start-routine"]');
      await page.locator('#progLibraryContent .routine-card [data-action="start-routine"]').first().click();
      await page.waitForSelector('#trainCockpit:not([hidden])');
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
      const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
      await card.locator('.gym-check').first().click();
      await page.waitForTimeout(500);
      await card.locator('.cockpit-set-row').nth(1).locator('.input-weight-node').fill('61');
      await page.waitForTimeout(300);
      await page.evaluate(() => window.scrollTo(0, 420));
      await page.waitForTimeout(100);
    },
    open: async (page) => {
      await page.locator('.bottom-nav [data-target="analytics"]').click();
      await page.waitForTimeout(250);
    },
    afterReturn: ({ base }) => {
      check(String(base.sessionKey || '').startsWith('session:'),
        `notification routine-started: expected a one-off session key, got ${base.sessionKey}`);
      check(base.title === 'Notify Audit Routine', `notification routine-started: routine title changed (${base.title})`);
    },
  });

  // Ad hoc empty workout with an added exercise and an added second set.
  await runScenario('notification ad hoc workout', {
    next: true,
    setup: async (page) => {
      await page.locator('.dsh-quick-actions [data-action="start-empty-workout"]').click();
      await page.waitForSelector('#trainCockpit:not([hidden])');
      await page.waitForSelector('#cockpitExercisesContainer [data-empty-workout]');
      await page.locator('[data-empty-workout] [data-action="open-add-exercise"]').click();
      await page.waitForSelector('#addExerciseModal.active');
      await page.locator('#elSearchInput').fill('Barbell Bench Press');
      await page.waitForTimeout(180);
      await page.locator('#elList [data-action="el-pick"][data-exname="Barbell Bench Press"]').first().click();
      await page.waitForFunction(() => !document.getElementById('addExerciseModal')?.classList.contains('active'));
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
      await page.locator('#cockpitExercisesContainer .cockpit-exercise [data-action="append-set"]').first().click();
      await page.waitForFunction(() => document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .cockpit-set-row').length >= 2);
      await startOrResume(page);
      const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
      await card.locator('.cockpit-set-row').first().locator('.input-weight-node').fill('40');
      await card.locator('.cockpit-set-row').first().locator('.input-set-value-node').fill('10');
      await card.locator('.gym-check').first().click();
      await page.waitForSelector('#cockpitTimerBar.active');
      await page.waitForTimeout(600);
      await card.locator('.cockpit-set-row').nth(1).locator('.input-weight-node').fill('42.5');
      await card.locator('.cockpit-set-row').nth(1).locator('.input-set-value-node').fill('11');
      await page.waitForTimeout(350);
      await page.evaluate(() => window.scrollTo(0, 200));
      await page.waitForTimeout(100);
    },
    open: async (page) => {
      await page.locator('.bottom-nav [data-target="analytics"]').click();
      await page.waitForTimeout(250);
    },
    afterReturn: ({ base }) => {
      check(String(base.sessionKey || '').startsWith('session:'),
        `notification ad hoc: expected a one-off session key, got ${base.sessionKey}`);
    },
  });

  // WebView reload / cold start rehydrates the active timer before the tap.
  {
    const { context, page, errors } = await newPage(browser, {
      width: 390, height: 620, theme: 'dark',
      stateTransform: addExtraExercises,
    });
    try {
      await openProgrammedActive(page);
      const before = await readState(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
      await page.waitForTimeout(150);
      await dispatchNativeReturn(page);
      await page.waitForTimeout(450);
      const after = await readState(page);
      check(after.cockpitVisible && after.activeHead, 'notification reload: active cockpit was not restored after reload');
      check(after.sessionKey === before.sessionKey && after.title === before.title,
        `notification reload: wrong session restored (${before.sessionKey}/${before.title} -> ${after.sessionKey}/${after.title})`);
      check(after.sets === before.sets && JSON.stringify(after.checked) === JSON.stringify(before.checked),
        `notification reload: completed work was not restored (${before.sets}/${JSON.stringify(before.checked)} -> ${after.sets}/${JSON.stringify(after.checked)})`);
      check(after.restActive && after.restStatus === before.restStatus,
        `notification reload: rest timer was not restored (${after.restActive}/${after.restStatus})`);
      check(errors.length === 0, `notification reload: browser errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // A cold-start native return can arrive after listeners register but before
  // storage/timer restoration settles; it must be queued, not classified stale.
  {
    const { context, page, errors } = await newPage(browser, {
      width: 390, height: 620, theme: 'dark',
      stateTransform: addExtraExercises,
    });
    try {
      await openProgrammedActive(page);
      await page.waitForTimeout(450);
      const before = await readState(page);
      await page.addInitScript(() => {
        window.addEventListener('DOMContentLoaded', () => {
          setTimeout(() => {
            window.dispatchEvent(new Event('app:foreground'));
            window.dispatchEvent(new Event('hybrid:open-workout'));
          }, 0);
        });
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#trainCockpit:not([hidden])', { timeout: 15000 });
      await page.waitForFunction(() => {
        const head = document.getElementById('cockpitActiveHead');
        const view = document.getElementById('view-workout');
        return !!head && !head.hidden && !!view?.classList.contains('active');
      }, null, { timeout: 12000 });
      await page.waitForTimeout(450);
      const after = await readState(page);
      check(after.cockpitVisible && after.activeHead,
        'notification cold-start: early native return did not open the active cockpit');
      check(after.sessionKey === before.sessionKey && after.title === before.title,
        `notification cold-start: wrong session opened (${before.sessionKey}/${before.title} -> ${after.sessionKey}/${after.title})`);
      check(after.sets === before.sets && after.volume === before.volume
        && JSON.stringify(after.checked) === JSON.stringify(before.checked),
        `notification cold-start: completed work was not restored (${before.sets}/${before.volume} -> ${after.sets}/${after.volume})`);
      check(after.restActive && after.restStatus === before.restStatus,
        `notification cold-start: rest timer was not restored (${after.restActive}/${after.restStatus})`);
      check(errors.length === 0, `notification cold-start: browser errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // Finish and discard cancel the timer; stale taps never reopen the cockpit.
  for (const mode of ['finish', 'discard']) {
    const { context, page, errors } = await newPage(browser, {
      width: 390, height: 620, theme: 'dark',
      stateTransform: addExtraExercises,
    });
    try {
      await openProgrammedActive(page);
      await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
      await page.waitForSelector('#summaryModal.active');
      if (mode === 'finish') {
        await page.locator('#summarySaveAction').click();
        await page.waitForTimeout(400);
        const recapDone = page.locator('[data-action="close-session-recap"]');
        if (await recapDone.isVisible().catch(() => false)) {
          await recapDone.click();
          await page.waitForTimeout(250);
        }
      } else {
        await page.locator('[data-action="discard-finish-workout"]').click();
        await page.waitForSelector('#confirmResetModal.active');
        await page.locator('#resetModalAction').click();
      }
      await page.waitForTimeout(800);
      const cleared = await page.evaluate(() => ({
        start: localStorage.getItem('hybrid_workoutStartTime'),
        session: localStorage.getItem('hybrid_workoutSessionKey'),
      }));
      check(cleared.start === null && cleared.session === null,
        `notification ${mode} stale: timer ownership persisted (${JSON.stringify(cleared)})`);
      await dispatchNativeReturn(page);
      await page.waitForTimeout(350);
      const after = await readState(page);
      check(!after.cockpitVisible && !after.activeHead,
        `notification ${mode} stale: stale tap reopened a cockpit (${after.title})`);
      check(after.activeView === 'view-workout',
        `notification ${mode} stale: tap did not land on Train (${after.activeView})`);
      check(errors.length === 0, `notification ${mode} stale: browser errors (${errors.join(' | ')})`);
      if (mode === 'finish') {
        // A newer ad-hoc session must remain the sole destination; the stale
        // callback may return to it but can never resurrect the finished one.
        await page.locator('.bottom-nav [data-target="workout"]').click();
        await page.waitForSelector('#trainLanding .tl-today');
        await page.waitForTimeout(200);
        await page.locator('#trainLanding [data-action="start-empty-workout"]').first().click();
        await page.waitForSelector('#trainCockpit:not([hidden])');
        await page.waitForSelector('#cockpitExercisesContainer [data-empty-workout]');
        await page.locator('[data-empty-workout] [data-action="open-add-exercise"]').click();
        await page.waitForSelector('#addExerciseModal.active');
        await page.locator('#elSearchInput').fill('Barbell Row');
        await page.waitForTimeout(180);
        await page.locator('#elList [data-action="el-pick"][data-exname="Barbell Row"]').first().click();
        await page.waitForFunction(() => !document.getElementById('addExerciseModal')?.classList.contains('active'));
        await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
        await startOrResume(page);
        const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
        await card.locator('.cockpit-set-row').first().locator('.input-weight-node').fill('50');
        await card.locator('.cockpit-set-row').first().locator('.input-set-value-node').fill('8');
        await card.locator('.gym-check').first().click();
        await page.waitForTimeout(450);
        const newerBefore = await readState(page);
        await dispatchNativeReturn(page);
        await page.waitForTimeout(350);
        const newerAfter = await readState(page);
        const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}'));
        check(newerBefore.sessionKey && newerBefore.sessionKey.startsWith('session:'),
          `notification newer-session: new ad-hoc session was not active (${newerBefore.sessionKey})`);
        check(newerAfter.cockpitVisible && newerAfter.title === newerBefore.title
          && newerAfter.sessionKey === newerBefore.sessionKey
          && newerAfter.sets === newerBefore.sets
          && JSON.stringify(newerAfter.checked) === JSON.stringify(newerBefore.checked),
          `notification newer-session: stale callback changed the newer session (${JSON.stringify(newerBefore)} -> ${JSON.stringify(newerAfter)})`);
        check(stored.weeks?.['5']?.sessionStatus?.mon === 'finished',
          `notification newer-session: completed workout status did not stay finished (${stored.weeks?.['5']?.sessionStatus?.mon})`);
        check(errors.length === 0, `notification newer-session: browser errors (${errors.join(' | ')})`);
      }
    } finally {
      await context.close();
    }
  }
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  if (process.env.UX1_NOTIFY_ONLY !== '1') {
    for (const [width, theme] of [[320, 'dark'], [390, 'dark'], [412, 'dark'], [390, 'light']]) {
      await runVisualPass(browser, { width, theme });
    }
    await runVisualPass(browser, { width: 320, theme: 'dark', zoom: true });
    await runRestLayoutPass(browser, { width: 320, theme: 'dark' });
    await runRestLayoutPass(browser, { width: 320, theme: 'light', zoom: true });
    await runRestLayoutPass(browser, { width: 390, theme: 'light' });
    await runRestLayoutPass(browser, { width: 390, theme: 'dark', zoom: true });
    await runRestLayoutPass(browser, { width: 390, theme: 'dark', safeBottom: 48 });
    await runRestLayoutPass(browser, { width: 412, theme: 'light' });
    await runRestLayoutPass(browser, { width: 412, theme: 'dark' });
    await runInteractionPass(browser);
    await runPersistencePass(browser, 'kg');
    await runPersistencePass(browser, 'lbs');
    await runPersistencePass(browser, 'kg', { range: true });
    await runPersistencePass(browser, 'lbs', { range: true });
    await runFocusTruthPass(browser);
    await runWithdrawnSetPass(browser);
    await runSuggestionEligibilityPass(browser);
    await runTi1EvidencePass(browser);
    await runPlanPrecedencePass(browser);
    await runBulkLogTruthPass(browser);
    await runLifecycleGuardPass(browser);
    await runResumeAndOfflinePass(browser);
    await runHybridPass(browser);
  }
  await runNotificationReturnPass(browser);
  await runNotificationMatrixPass(browser);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error('\nUX1 active-workout browser check failed:');
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log('UX1 active-workout browser check passed.');
