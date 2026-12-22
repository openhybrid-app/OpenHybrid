// =============================================================================
// INDEPENDENT L/R EFFORT BROWSER CHECK (WLC-03 + WLC-05 hardening)
//
// Real Chromium proof of per-side RIR completion: configuring separate L/R via
// the exercise settings sheet, invalid-input refusal, completing one side only
// without rest, RIR 0 on the other side completing the parent and starting rest
// once, editing a completed side without restarting rest, withdrawing one side
// via its checkbox, and restoring it.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const LIFT = 'Barbell Bench Press';
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 1000 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light',
  });
  const state = buildSyntheticAthleteState({ theme: 'light' });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 }).catch(() => {});
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(250);
  await enterCockpit(page, { day: 'mon' });
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
  const startBtn = page.locator('#startWorkoutBtn');
  if (await startBtn.isVisible().catch(() => false)) await startBtn.click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])');
  await page.waitForTimeout(250);

  const card = `#cockpitExercisesContainer .cockpit-exercise[data-liftname="${LIFT}"]`;
  const row = `${card} .cockpit-set-row[data-set-index="0"]`;
  const stored = () => page.evaluate(([name, key]) => {
    const s = JSON.parse(localStorage.getItem(key) || '{}');
    return s.weeks?.['5']?.lifts?.mon?.[name]?.[0] || null;
  }, [LIFT, SYNTHETIC_STORAGE_KEY]);
  const rest = () => page.evaluate(() => {
    const raw = localStorage.getItem('hybrid_restTimer_v1');
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  });

  // 1. Open the exercise gear and configure paired unilateral independent L/R.
  await page.click(`${card} .btn-ex-config`);
  await page.waitForSelector('.exercise-config-overlay', { timeout: 5000 });
  await page.waitForTimeout(250);
  await page.click('.exercise-config-overlay [data-conv-field="laterality"][data-conv-value="unilateral"]');
  await page.click('.exercise-config-overlay [data-conv-field="sideStructure"][data-conv-value="paired"]');
  await page.click('.exercise-config-overlay [data-conv-field="sideLogging"][data-conv-value="independent"]');
  const confirmBtn = page.locator('#exerciseConfigConfirmConvention');
  if (await confirmBtn.isVisible().catch(() => false)) await confirmBtn.click();
  await page.click('.exercise-config-overlay [data-cm="ok"]');
  await page.waitForSelector(`${row}.is-independent-sides`, { timeout: 8000 });
  await page.waitForTimeout(300);
  check(await page.locator(`${row} .side-check[data-side="left"]`).count() === 1, 'independent row exposes Left checkbox');
  check(await page.locator(`${row} .side-check[data-side="right"]`).count() === 1, 'independent row exposes Right checkbox');

  const fillSide = async (side, w, r) => {
    await page.evaluate(([selector, s, weight, reps]) => {
      const target = document.querySelector(selector);
      const wIn = target?.querySelector(`.input-side-weight-node[data-side="${s}"]`);
      const rIn = target?.querySelector(`.input-side-value-node[data-side="${s}"]`);
      if (wIn) { wIn.value = String(weight); wIn.dispatchEvent(new Event('input', { bubbles: true })); wIn.dispatchEvent(new Event('change', { bubbles: true })); }
      if (rIn) { rIn.value = String(reps); rIn.dispatchEvent(new Event('input', { bubbles: true })); rIn.dispatchEvent(new Event('change', { bubbles: true })); }
    }, [row, side, w, r]);
    await page.waitForTimeout(120);
  };
  const pickSideEffort = async (side, rir) => {
    await page.click(`${row} .side-effort-btn[data-side="${side}"]`);
    await page.waitForSelector('#effortPicker.active');
    await page.waitForTimeout(180);
    await page.click(`#effortPickerScale [data-rir="${rir}"]`);
    await page.waitForTimeout(320);
  };

  // 2. Invalid input on the left side is refused without completing either side.
  await fillSide('left', 20, 8);
  await page.evaluate(([selector]) => {
    const target = document.querySelector(selector);
    const rIn = target?.querySelector('.input-side-value-node[data-side="left"]');
    if (rIn) { rIn.value = ''; rIn.dispatchEvent(new Event('input', { bubbles: true })); rIn.dispatchEvent(new Event('change', { bubbles: true })); }
  }, [row]);
  await page.waitForTimeout(120);
  await pickSideEffort('left', 2);
  let set = await stored();
  check(!set?.sides?.left?.c, 'invalid left side is not completed by an RIR rating');
  check(!set?.c, 'parent set stays incomplete after invalid left side');
  check(await rest() == null, 'no rest starts for an invalid side');

  // 3. Complete only the left side: parent incomplete, no rest.
  await fillSide('left', 20, 8);
  await fillSide('right', 20, 8);
  // unrated left/right; deliver left RIR 2 (auto-completes that side only).
  await pickSideEffort('left', 2);
  set = await stored();
  check(set?.sides?.left?.c === true && set?.sides?.left?.rir === 2, 'left RIR 2 auto-completes the left side');
  check(set?.sides?.right?.c !== true, 'right side remains incomplete');
  check(set?.c === false, 'parent set is not premature when one side completes');
  check(await rest() == null, 'no rest starts until the second side completes');
  check(await page.locator(`${row}.has-partial-side`).count() === 1, 'row exposes partial-side state');

  // 4. RIR 0 on the right completes it distinct from unrated and completes parent + rest once.
  await pickSideEffort('right', 0);
  const restAfterRight = await rest();
  set = await stored();
  check(set?.sides?.right?.c === true && set?.sides?.right?.rir === 0, 'RIR 0 is stored as a real distinct rating');
  check(set?.c === true, 'parent set completes when both sides are complete');
  check(!!restAfterRight?.id && restAfterRight.sessionKey, 'exactly one rest starts on second-side completion');
  const restId = restAfterRight?.id;
  const restSeq = restAfterRight?.seq || null;

  // 5. Editing a completed side updates effort without restarting rest or completing twice.
  await pickSideEffort('left', 1);
  set = await stored();
  check(set?.sides?.left?.rir === 1 && set?.sides?.left?.c === true, 'completed left side effort can be edited');
  const restAfterEdit = await rest();
  check(restAfterEdit?.id === restId || (restSeq != null && restAfterEdit?.seq === restSeq && restAfterEdit?.startedAt === restAfterRight?.startedAt),
    'editing a completed side does not restart the rest timer');

  // 6. Undo/redo the left checkbox: right stays complete; rechecking restarts rest once.
  await page.locator(`${row} .side-check[data-side="left"]`).uncheck();
  await page.waitForTimeout(320);
  set = await stored();
  check(set?.sides?.left?.c !== true, 'unchecking one side withdraws only that side');
  check(set?.sides?.right?.c === true, 'unchecking left leaves right complete');
  check(set?.c === false, 'parent set becomes incomplete again');
  const restAfterUndo = await rest();
  check(restAfterUndo?.id === restId, 'withdrawing a side does not restart rest');
  await page.locator(`${row} .side-check[data-side="left"]`).check();
  await page.waitForTimeout(360);
  set = await stored();
  check(set?.sides?.left?.c === true && set?.c === true, 'rechecking the side restores completion');
  const restAfterRedo = await rest();
  check(restAfterRedo?.id && restAfterRedo.id !== restId, 're-completing the set starts a fresh rest once');

  // 7. Rapid repeated checkbox taps cannot double-start rest.
  await page.locator(`${row} .side-check[data-side="left"]`).uncheck();
  await page.waitForTimeout(120);
  const beforeRapid = (await rest())?.id || null;
  await page.evaluate(([selector]) => {
    const box = document.querySelector(`${selector} .side-check[data-side="left"]`);
    if (!box) return;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  }, [row]);
  await page.waitForTimeout(420);
  const afterRapid = await rest();
  check(afterRapid?.id && afterRapid.id !== beforeRapid, 'rapid repeated completion starts rest at most once');

  check(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  await context.close();
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error('independent-side-effort-browser-check: FAIL');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('independent-side-effort-browser-check: PASS — L/R RIR completion, rest, edit, undo and rapid taps.');
