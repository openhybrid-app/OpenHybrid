// =============================================================================
// ACTIVE WORKOUT RELIABILITY — real Chromium regression check
//
// Covers the corrective active-session reliability pass on the real cockpit:
//   • debounced typing persists ONLY after the debounce or an immediate
//     visibilitychange/pagehide flush, without completing a set or starting rest;
//   • navigating away while a save is pending never writes across sessions or
//     leaves a partial draft behind;
//   • a pending debounce captured for one selected day cannot write into a
//     different day/session after the context changes;
//   • discard/reset and finish cancel a pending debounce (no stale draft
//     resurrection after the transaction);
//   • rapid double finish produces one finished summary/event, not two;
//   • untick/retick keeps one set entry and one completion;
//   • an in-flight manual tick survives a replaced/re-rendered checkbox and
//     excludes a second simultaneous completion (identity guard, not WeakSet);
//   • a rapid double one-tap quick log completes the set exactly once.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const failures = [];
const passes = [];
const ok = (condition, label) => { if (condition) passes.push(label); else { failures.push(label); console.error(`FAIL: ${label}`); } };

const dismissCelebrations = async (page) => {
  for (let i = 0; i < 4; i += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) return;
    await overlay.click({ force: true }).catch(() => {});
    await page.waitForTimeout(120);
  }
};

async function openPage() {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  await context.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* ignore */ } }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  await dismissCelebrations(page);
  return { context, page, errors };
}

async function enterCockpit(page) {
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding .tl-today');
  const secondary = page.locator('#trainLanding .tl-today__secondary');
  if (await secondary.count()) {
    await secondary.first().click();
    await page.waitForSelector('#programWorkoutPicker.active');
    await page.locator('#programWorkoutPicker [data-action="select-program-workout"][data-day="mon"]').first().click();
  } else {
    await page.locator('#trainLanding .tl-today__primary').first().click();
  }
  await page.waitForSelector('#trainCockpit:not([hidden])');
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
}

async function startWorkout(page) {
  const activeHead = page.locator('#cockpitActiveHead');
  if (!(await activeHead.isVisible())) {
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    else await page.evaluate(() => document.querySelector('#startWorkoutBtn')?.click());
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.waitForTimeout(250);
  }
}

async function openWorkout(browserRef) {
  const opened = await openPage();
  await enterCockpit(opened.page);
  await startWorkout(opened.page);
  return opened;
}

const activeCardSelector = '#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)';
const firstWorkingRow = (page) => page.locator(`${activeCardSelector} .cockpit-set-row:not(.type-warmup)`).first();

async function activeContext(page) {
  return page.evaluate(async () => {
    const app = await import('/js/state.js');
    const oneOff = await import('/js/workout/one-off-session.js');
    const state = app.appState;
    const week = oneOff.activeWorkoutWeekKey(state);
    const day = oneOff.activeWorkoutDayForWeek(state, week, app.selectedDay);
    const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')
      || document.querySelector('#cockpitExercisesContainer .cockpit-exercise');
    const row = card?.querySelector('.cockpit-set-row:not(.type-warmup)') || card?.querySelector('.cockpit-set-row');
    return {
      week, day,
      liftName: card?.getAttribute('data-liftname') || '',
      setIndex: Number(row?.getAttribute('data-set-index') ?? 0),
    };
  });
}

async function storedSlot(page, ctx) {
  return page.evaluate(({ week, day, liftName, setIndex }) => {
    const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    return state.weeks?.[week]?.lifts?.[day]?.[liftName]?.[setIndex] || null;
  }, ctx);
}

async function storedDayJson(page, ctx) {
  return page.evaluate(({ week, day }) => {
    const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    return JSON.stringify(state.weeks?.[week]?.lifts?.[day] || {});
  }, ctx);
}

const cardByLift = (page, liftName) => page.locator(`#cockpitExercisesContainer .cockpit-exercise[data-liftname="${liftName.replace(/"/g, '\\"')}"]`);
const rowByIndex = (card, index) => card.locator(`.cockpit-set-row[data-set-index="${index}"]`);

try {
  // ── A. Debounced autosave + immediate visibilitychange flush ──────────────
  {
    const { context, page, errors } = await openWorkout(browser);
    const ctx = await activeContext(page);
    const row = firstWorkingRow(page);
    await row.locator('.input-weight-node').fill('73.5');
    await page.waitForTimeout(120);
    let slot = await storedSlot(page, ctx);
    ok(!String(slot?.w ?? '').includes('73.5'), 'debounce: typing is not written before the debounce elapses');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(120);
    slot = await storedSlot(page, ctx);
    ok(String(slot?.w ?? '') === '73.5' && slot?.c !== true,
      `visibilitychange flush persists the draft immediately without completing the set (${JSON.stringify(slot)})`);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    ok(!(await page.evaluate(() => !!document.querySelector('.rest-timer.is-active, #cockpitTimerBar.is-rest, [data-rest-active="true"]'))),
      'autosave flush does not start a rest timer');
    ok(errors.length === 0, `debounce/visibility scenario has no page errors (${errors.slice(0, 3).join('; ')})`);
    await context.close();
  }

  // ── B. pagehide flush ──────────────────────────────────────────────────────
  {
    const { context, page, errors } = await openWorkout(browser);
    const ctx = await activeContext(page);
    await firstWorkingRow(page).locator('.input-weight-node').fill('74.25');
    await page.waitForTimeout(120);
    let slot = await storedSlot(page, ctx);
    ok(!String(slot?.w ?? '').includes('74.25'), 'pagehide: value is still pending before pagehide');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.waitForTimeout(120);
    slot = await storedSlot(page, ctx);
    ok(String(slot?.w ?? '') === '74.25' && slot?.c !== true, `pagehide flush persists the draft (${JSON.stringify(slot)})`);
    ok(errors.length === 0, `pagehide scenario has no page errors (${errors.slice(0, 3).join('; ')})`);
    await context.close();
  }

  // ── C. Navigation during pending save, reload resume ──────────────────────
  {
    const { context, page, errors } = await openWorkout(browser);
    const ctx = await activeContext(page);
    const beforeTue = await page.evaluate(({ week }) => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return JSON.stringify(state.weeks?.[week]?.lifts?.tue || {});
    }, ctx);
    const row = firstWorkingRow(page);
    await row.locator('.input-weight-node').fill('75.5');
    await row.locator('.input-reps-node').fill('8');
    await page.click('.nav-item[data-target="analytics"]');
    await page.waitForTimeout(1100);
    let slot = await storedSlot(page, ctx);
    ok(String(slot?.w ?? '') === '75.5' && String(slot?.r ?? '') === '8' && slot?.c !== true,
      `navigation during pending save keeps the typed draft in the right session (${JSON.stringify(slot)})`);
    const afterTue = await page.evaluate(({ week }) => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return JSON.stringify(state.weeks?.[week]?.lifts?.tue || {});
    }, ctx);
    ok(afterTue === beforeTue, 'navigation pending save does not touch another day');
    await page.goto(BASE + '/index.html', { waitUntil: 'load' });
    await page.waitForSelector('#view-home.active .today-card', { timeout: 20000 });
    await dismissCelebrations(page);
    await enterCockpit(page);
    await startWorkout(page);
    const card = cardByLift(page, ctx.liftName);
    const resumed = await rowByIndex(card, ctx.setIndex).evaluate((el) => ({
      w: el.querySelector('.input-weight-node')?.value || '',
      r: el.querySelector('.input-reps-node')?.value || '',
      checked: !!el.querySelector('.gym-check')?.checked,
    }));
    ok(resumed.w === '75.5' && resumed.r === '8' && !resumed.checked,
      `reload resumes the saved draft without completion (${JSON.stringify(resumed)})`);
    const storedAfter = await storedSlot(page, ctx);
    ok(String(storedAfter?.w ?? '') === '75.5' && String(storedAfter?.r ?? '') === '8' && storedAfter?.c !== true,
      'reload leaves one saved incomplete draft, not a duplicate completion');
    ok(errors.length === 0, `navigation scenario has no page errors (${errors.slice(0, 3).join('; ')})`);
    await context.close();
  }

  // ── C2. Pending debounce cannot cross into a changed session context ─────
  {
    const { context, page, errors } = await openWorkout(browser);
    const ctx = await activeContext(page);
    await firstWorkingRow(page).locator('.input-weight-node').fill('77.25');
    await page.evaluate(async () => {
      const app = await import('/js/state.js');
      app.setSelectedDay('tue');
    });
    await page.waitForTimeout(1000);
    const dayJson = await storedDayJson(page, ctx);
    ok(!dayJson.includes('77.25'), 'pending debounce captured for Monday does not write after selected day changes');
    const tueJson = await page.evaluate(({ week }) => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return JSON.stringify(state.weeks?.[week]?.lifts?.tue || {});
    }, ctx);
    ok(!tueJson.includes('77.25'), 'stale pending debounce never contaminates the newly selected day');
    ok(errors.length === 0, `session-context scenario has no page errors (${errors.slice(0, 3).join('; ')})`);
    await context.close();
  }

  // ── D. Discard/reset cancels a pending debounce (no resurrection) ────────
  {
    const { context, page, errors } = await openWorkout(browser);
    const ctx = await activeContext(page);
    await firstWorkingRow(page).locator('.input-weight-node').fill('88.5');
    await page.waitForTimeout(80);
    await page.evaluate(async () => {
      // Execute the real reset owner directly while the typed debounce is
      // still pending (the modal is inert until opened).
      const mod = await import('/js/workout.js');
      mod.executeResetActiveDayMetrics();
    });
    await page.waitForTimeout(1050);
    const after = await page.evaluate(({ week, day, liftName, setIndex }) => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const slot = state.weeks?.[week]?.lifts?.[day]?.[liftName]?.[setIndex] || null;
      return { dayJson: JSON.stringify(state.weeks?.[week]?.lifts?.[day] || {}), slot };
    }, ctx);
    ok(!after.dayJson.includes('88.5'),
      `discard during pending debounce leaves no stale draft after the timer window (${after.dayJson.slice(0, 160)})`);
    ok(after.slot?.c !== true, 'discard leaves the set incomplete');
    ok(errors.length === 0, `discard scenario has no page errors (${errors.slice(0, 3).join('; ')})`);
    await context.close();
  }

  // ── E. Finish cancels pending debounce + double finish is exactly-once ───
  {
    const { context, page, errors } = await openWorkout(browser);
    const ctx = await activeContext(page);
    const row = firstWorkingRow(page);
    await row.locator('.input-weight-node').fill('60');
    await row.locator('.input-reps-node').fill('5');
    await row.locator('.gym-check').click();
    await page.waitForTimeout(250);
    let slot = await storedSlot(page, ctx);
    ok(slot?.c === true && String(slot?.w ?? '') === '60', `finish setup: first set logged (${JSON.stringify(slot)})`);
    // Open the real finish sheet, then type into the next row so its debounce is
    // still pending when the finish transaction starts; double-invoke the finish
    // owner synchronously to prove the in-flight guard permits exactly one save.
    const finishRace = await page.evaluate(async () => {
      const mod = await import('/js/workout.js');
      mod.openFinishSessionModal();
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')
        || document.querySelector('#cockpitExercisesContainer .cockpit-exercise');
      const rows = [...card.querySelectorAll('.cockpit-set-row:not(.type-warmup)')];
      const input = rows[1]?.querySelector('.input-weight-node');
      if (input) {
        input.value = '66.6';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      window.__finishedEvents = 0;
      document.addEventListener('session:finished', () => { window.__finishedEvents += 1; });
      const first = mod.closeFinishSessionModal();
      const second = mod.closeFinishSessionModal();
      const results = await Promise.all([first, second]);
      return { results, typed: !!input };
    });
    ok(finishRace.typed, 'finish race found the second working row');
    ok(finishRace.results[0] === true && finishRace.results[1] === false,
      `double finish allows exactly one finish transaction (${JSON.stringify(finishRace.results)})`);
    await page.waitForFunction(() => !document.getElementById('summaryModal')?.classList.contains('active'), null, { timeout: 10000 });
    await page.waitForTimeout(1050);
    const finished = await page.evaluate(({ week, day }) => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return {
        status: state.weeks?.[week]?.sessionStatus?.[day] || '',
        summary: state.weeks?.[week]?.sessionSummary?.[day] || null,
        dayJson: JSON.stringify(state.weeks?.[week]?.lifts?.[day] || {}),
        events: Number(window.__finishedEvents || 0),
      };
    }, ctx);
    ok(finished.status === 'finished', `finish records the session as finished once (${finished.status})`);
    ok(finished.summary && typeof finished.summary === 'object', `finish records one session summary (${JSON.stringify(finished.summary)})`);
    ok(finished.events === 1, `double finish dispatches session:finished exactly once (${finished.events})`);
    ok(!finished.dayJson.includes('66.6'),
      'a pending debounce cancelled by finish never writes into the finished session later');
    ok(errors.length === 0, `finish scenario has no page errors (${errors.slice(0, 3).join('; ')})`);
    await context.close();
  }

  // ── F. Untick / re-complete keeps one set entry and one completion ───────
  {
    const { context, page, errors } = await openWorkout(browser);
    const ctx = await activeContext(page);
    const row = firstWorkingRow(page);
    const originalLength = await page.evaluate(({ week, day, liftName }) => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return (state.weeks?.[week]?.lifts?.[day]?.[liftName] || []).length;
    }, ctx);
    await row.locator('.input-weight-node').fill('70');
    await row.locator('.input-reps-node').fill('5');
    const checkbox = row.locator('.gym-check');
    await checkbox.check({ force: true });
    await page.waitForTimeout(220);
    let slot = await storedSlot(page, ctx);
    ok(slot?.c === true, 're-complete setup: set logged');
    await checkbox.uncheck({ force: true });
    await page.waitForTimeout(220);
    slot = await storedSlot(page, ctx);
    ok(slot?.c !== true, 'unticking withdraws completion');
    await checkbox.check({ force: true });
    await page.waitForTimeout(220);
    slot = await storedSlot(page, ctx);
    const lengthAfter = await page.evaluate(({ week, day, liftName }) => {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      return (state.weeks?.[week]?.lifts?.[day]?.[liftName] || []).length;
    }, ctx);
    ok(slot?.c === true && lengthAfter === originalLength,
      `re-completion keeps one entry at the original set count (${originalLength} -> ${lengthAfter})`);
    ok(errors.length === 0, `untick/re-complete scenario has no page errors (${errors.slice(0, 3).join('; ')})`);
    await context.close();
  }

  // ── G. Re-rendered checkbox in-flight completion guard + one-tap race ───
  {
    const { context, page, errors } = await openWorkout(browser);
    const ctx = await activeContext(page);
    const row = firstWorkingRow(page);
    await row.locator('.input-weight-node').fill('65');
    await row.locator('.input-reps-node').fill('5');
    await page.waitForTimeout(100);
    const race = await page.evaluate(async () => {
      const mod = await import('/js/workout.js');
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')
        || document.querySelector('#cockpitExercisesContainer .cockpit-exercise');
      const target = card.querySelector('.cockpit-set-row:not(.type-warmup)');
      const firstBox = target.querySelector('.gym-check');
      firstBox.checked = true;
      const first = mod.toggleGymCheckLoggingState(firstBox);
      // Re-render replaces the checkbox while the first save is in flight; the
      // identity-based guard must still gate the same logical set row.
      const clone = firstBox.cloneNode(true);
      clone.checked = true;
      firstBox.replaceWith(clone);
      const second = mod.toggleGymCheckLoggingState(clone);
      return { first: await first, second: await second };
    });
    ok(race.first !== false && race.second === false,
      `in-flight completion is gated by row identity across a replaced checkbox (${JSON.stringify(race)})`);
    await page.waitForTimeout(300);
    let slot = await storedSlot(page, ctx);
    ok(slot?.c === true && String(slot?.w ?? '') === '65', `re-rendered checkbox race leaves one completed set (${JSON.stringify(slot)})`);

    // Rapid double one-tap on a second incomplete working row.
    const quick = await page.evaluate(async () => {
      const mod = await import('/js/workout.js');
      const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')
        || document.querySelector('#cockpitExercisesContainer .cockpit-exercise');
      const liftName = card.getAttribute('data-liftname');
      const row = [...card.querySelectorAll('.cockpit-set-row:not(.type-warmup)')].find((el) => !el.querySelector('.gym-check')?.checked);
      if (!row) return { skipped: true };
      const sIdx = Number(row.getAttribute('data-set-index'));
      const rowIndex = [...card.querySelectorAll('.cockpit-set-row')].indexOf(row);
      const weight = row.querySelector('.input-weight-node');
      const reps = row.querySelector('.input-reps-node');
      if (weight) weight.value = '62.5';
      if (reps) reps.value = '6';
      const first = mod.executeOneTapQuickLog(row, liftName, sIdx);
      const second = mod.executeOneTapQuickLog(row, liftName, sIdx);
      return { skipped: false, first, second, rowIndex, liftName };
    });
    ok(!quick.skipped, 'one-tap race found a second incomplete working row');
    if (!quick.skipped) {
      ok(quick.first === true && quick.second === false,
        `rapid double one-tap logs only the first tap (${JSON.stringify(quick)})`);
      const quickSlot = await page.evaluate(({ week, day, liftName, rowIndex }) => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return state.weeks?.[week]?.lifts?.[day]?.[liftName]?.[rowIndex] || null;
      }, { ...ctx, liftName: quick.liftName, rowIndex: quick.rowIndex });
      ok(quickSlot?.c === true && String(quickSlot?.w ?? '') === '62.5' && String(quickSlot?.r ?? '') === '6',
        `one-tap race leaves one completed set with its values (${JSON.stringify(quickSlot)})`);
    }
    ok(errors.length === 0, `in-flight/one-tap scenario has no page errors (${errors.slice(0, 3).join('; ')})`);
    await context.close();
  }
} catch (error) {
  failures.push(`Active reliability browser check aborted: ${error instanceof Error ? error.message : String(error)}`);
}
await browser.close();
await new Promise((resolve) => server.close(resolve));
console.log(`\nActive workout reliability browser check: ${passes.length} passed, ${failures.length} failed.`);
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
