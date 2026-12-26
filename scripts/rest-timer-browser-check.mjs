// =============================================================================
// REST TIMER + ROW ACTION PROMINENCE — roadmap Phase 2A
//
//   "Keep rest timing attached to the active exercise/set, with obvious
//    pause/skip/adjust controls."
//   "Completion is the strongest row action."
//   "Make add, swap, reorder, superset, warm-up and plate-math actions
//    contextual instead of equally prominent."
//
// The pause assertions matter most. The bar rendered a decorative "⏸ REST"
// label with no pause behind it — a control that looks real and does nothing
// teaches you to distrust the whole bar. This drives the real timer: pause it,
// prove the clock stops, resume it, prove it moves again.
//
// It also pins the thing pause could most easily break: a hold leaking into the
// next set, so that set's rest never counts down at all.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState,
  SYNTHETIC_CLOCK_MS,
  SYNTHETIC_STORAGE_KEY,
  SYNTHETIC_TIMEZONE,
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
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
const BASE = `http://127.0.0.1:${port}`;
const TZ = 'Australia/Sydney';

const fixture = (theme, settingsOverride = {}) => ({
  schemaVersion: 5, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'current',
  settings: { sex: 'male', name: 'Rest', theme, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true, ...settingsOverride },
  weeks: {},
});

/** Log the open card's set at `index`, which is what starts a rest period. */
const logSet = (page, index) => page.evaluate((i) => {
  const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
  const row = card?.querySelectorAll('.cockpit-set-row')[i];
  const w = row?.querySelector('.input-weight-node');
  const r = row?.querySelector('.input-reps-node');
  if (w) { w.value = '60'; w.dispatchEvent(new Event('input', { bubbles: true })); }
  if (r) { r.value = '8'; r.dispatchEvent(new Event('input', { bubbles: true })); }
  row?.querySelector('.gym-check')?.click();
}, index);

const clockSeconds = (clock) => {
  const [minutes, seconds] = String(clock || '').split(':').map((part) => parseInt(part, 10) || 0);
  return (minutes * 60) + seconds;
};

const readTimer = (page) => page.evaluate(() => {
  const bar = document.getElementById('cockpitTimerBar');
  const btn = document.getElementById('restPauseBtn');
  const nav = document.querySelector('.bottom-nav');
  const view = document.getElementById('view-workout');
  const barRect = bar?.getBoundingClientRect();
  const navRect = nav?.getBoundingClientRect();
  return {
    active: !!bar?.classList.contains('active'),
    paused: !!bar?.classList.contains('rest-paused'),
    done: !!bar?.classList.contains('rest-done'),
    clock: document.getElementById('cockpitTimerClock')?.textContent?.trim() || '',
    status: document.getElementById('restTimerStatus')?.textContent?.trim() || '',
    label: btn?.textContent?.trim() || '',
    pauseIcon: btn?.querySelector('svg.ic')?.innerHTML || '',
    action: btn?.getAttribute('data-action') || '',
    ariaLabel: btn?.getAttribute('aria-label') || '',
    pressed: btn?.getAttribute('aria-pressed') || '',
    next: document.getElementById('restTimerNext')?.textContent?.trim() || '',
    nextHidden: !!document.getElementById('restTimerNext')?.hidden,
    skipVisible: (() => {
      const skip = bar?.querySelector('.rest-skip-btn');
      return !!skip && skip.getBoundingClientRect().height > 0;
    })(),
    fillWidth: Math.round(document.getElementById('restProgressFill')?.getBoundingClientRect().width || 0),
    fillStyle: document.getElementById('restProgressFill')?.style.width || '',
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    // The pill is GLOBAL: it floats above the bottom nav so it survives the
    // active card collapsing (which is exactly when the athlete waits for it).
    insideCard: !!bar?.closest('.cockpit-exercise'),
    inWorkoutView: !!bar?.closest('#view-workout'),
    btnHeight: btn ? Math.round(btn.getBoundingClientRect().height) : 0,
    gapToNav: barRect && navRect ? Math.round(navRect.top - barRect.bottom) : null,
    viewOpen: !!view?.classList.contains('rest-dock-open'),
    reserved: view ? parseFloat(getComputedStyle(view).paddingBottom) : 0,
  };
});


/** The shared Undo bar and its relation to the rest dock. */
const readUndo = (page) => page.evaluate(() => {
  const undo = document.getElementById('activityUndoBar');
  const button = undo?.querySelector('[data-action="undo-activity-delete"]');
  const bar = document.getElementById('cockpitTimerBar');
  const rect = (node) => {
    const r = node?.getBoundingClientRect();
    return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) } : null;
  };
  return {
    visible: !!undo && !undo.hidden && undo.classList.contains('show'),
    message: undo?.querySelector('#activityUndoMessage')?.textContent?.trim() || '',
    buttonText: button?.textContent?.trim() || '',
    buttonHeight: button ? Math.round(button.getBoundingClientRect().height) : 0,
    undo: rect(undo),
    bar: rect(bar),
    restActive: !!bar?.classList.contains('active'),
    restPaused: !!bar?.classList.contains('rest-paused'),
    restDone: !!bar?.classList.contains('rest-done'),
    gap: undo && bar ? Math.round(bar.getBoundingClientRect().top - undo.getBoundingClientRect().bottom) : null,
  };
});

/** The toast and the rest bar as rectangles, plus the overlap verdict. */
const readToast = (page) => page.evaluate(() => {
  const toast = document.getElementById('sysToast');
  const bar = document.getElementById('cockpitTimerBar');
  if (!toast || !bar) return { missing: true };
  const tr = toast.getBoundingClientRect();
  const br = bar.getBoundingClientRect();
  const opacity = parseFloat(getComputedStyle(toast).opacity) || 0;
  return {
    text: (toast.textContent || '').trim(),
    visible: opacity > 0.5 && tr.height > 0,
    toast: { top: Math.round(tr.top), bottom: Math.round(tr.bottom), left: Math.round(tr.left), right: Math.round(tr.right) },
    bar: { top: Math.round(br.top), bottom: Math.round(br.bottom) },
    viewport: { w: window.innerWidth, h: window.innerHeight },
    overlap: tr.bottom > br.top + 1 && tr.top < br.bottom - 1,
  };
});

/** Drive the real showToast(), not a copy of its positioning rule. */
const showProbeToast = (page, message) => page.evaluate(async (msg) => {
  const { showToast } = await import('/js/toast.js');
  showToast(msg);
}, message);

const hideToast = (page) => page.evaluate(() => {
  document.getElementById('sysToast')?.classList.remove('show');
});

/**
 * Assert the toast is visible and entirely above the running rest bar, inside
 * the viewport. Called in the normal rest, at 200% text, and in a group rest.
 */
const assertToastClear = async (page, tag, label) => {
  await page.waitForTimeout(400);
  const t = await readToast(page);
  console.log(`${tag} toast/${label}:`, JSON.stringify(t));
  if (t.missing) { fail(`${tag}: toast/rest elements are missing (${label})`); return; }
  if (!t.visible) fail(`${tag}: the probe toast did not show (${label})`);
  if (t.overlap) fail(`${tag}: the toast overlaps the rest bar (${label}; toast ${t.toast.top}-${t.toast.bottom}, bar ${t.bar.top}-${t.bar.bottom})`);
  if (t.toast.bottom > t.bar.top - 2) fail(`${tag}: the toast does not clear the rest bar by 2px (${label}; ${t.toast.bottom} vs ${t.bar.top})`);
  if (t.toast.left < 0 || t.toast.right > t.viewport.w || t.toast.top < 0 || t.toast.bottom > t.viewport.h) {
    fail(`${tag}: the toast escapes the viewport (${label}; ${JSON.stringify(t.toast)} in ${t.viewport.w}x${t.viewport.h})`);
  }
  await hideToast(page);
};

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const failures = [];
const fail = (m) => failures.push(m);
try {
  for (const [width, theme] of [[320, 'dark'], [390, 'light'], [412, 'dark']]) {
    const tag = `${width}px/${theme}`;
    const context = await createBrowserContext(browser, { viewport: { width, height: 900 }, timezoneId: TZ, colorScheme: theme });
    // This fixture seeds on every navigation; the timer's own reload contract
    // is separate from the workout fixture. The next-set assertion below reads
    // the row the reloaded DOM actually marks, so it cannot accept a stale one.
    await context.addInitScript(([k, v]) => localStorage.setItem(k, v), ['hybrid_engine_v2_state', JSON.stringify(fixture(theme))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(m.text()) && !/net::ERR_/.test(m.text())) errors.push(m.text());
    });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await enterCockpit(page);

    // ---- the tick is the ONLY completion action ---------------------------
    // The row used to carry a second, louder completion button ("Log S1").
    // That is gone: the set number now opens the set sheet, and the check is
    // the single way to finish a set. A quiet number must still be a real 44px
    // target, because it is the only route to set type/load/rest/note.
    const weight = await page.evaluate(() => {
      const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row');
      const number = row?.querySelector('.set-num-lbl');
      const check = row?.querySelector('.gym-check');
      const px = (v) => parseFloat(String(v).replace('px', '')) || 0;
      const ns = number && getComputedStyle(number);
      const cs = check && getComputedStyle(check);
      return {
        numberAction: number?.getAttribute('data-action') || '',
        numberBorder: ns ? px(ns.borderTopWidth) : 0,
        checkBorder: cs ? px(cs.borderTopWidth) : 0,
        numberFilled: ns ? !/^rgba\(0, 0, 0, 0\)$|transparent/.test(ns.backgroundColor) : false,
        numberH: number ? Math.round(number.getBoundingClientRect().height) : 0,
        numberW: number ? Math.round(number.getBoundingClientRect().width) : 0,
        quickLogButtons: row ? row.querySelectorAll('[data-action="quick-log"]').length : -1,
      };
    });
    console.log(`${tag} prominence:`, JSON.stringify(weight));
    if (weight.numberAction !== 'open-set-sheet') {
      fail(`${tag}: the set number should open the set sheet, found data-action="${weight.numberAction}"`);
    }
    if (weight.quickLogButtons !== 0) {
      fail(`${tag}: a second completion button is back (${weight.quickLogButtons} quick-log controls)`);
    }
    if (weight.numberFilled) fail(`${tag}: the set number is filled — it outshouts the completion tick`);
    if (weight.checkBorder <= weight.numberBorder) {
      fail(`${tag}: the completion tick (${weight.checkBorder}px border) is not drawn more strongly than the set number (${weight.numberBorder}px)`);
    }
    if (weight.numberH < 44 || weight.numberW < 44) {
      fail(`${tag}: the set number fell to ${weight.numberW}×${weight.numberH}px, below the 44px target`);
    }

    // ---- + Warmup is contextual --------------------------------------------
    // Visibility, not presence: the control is hidden by CSS, so it stays in
    // the DOM. Counting nodes would pass whether or not it was ever hidden.
    const warmupVisible = () => page.evaluate(() => {
      const btn = document.querySelector('.cockpit-exercise:not(.collapsed) [data-action="append-warmup-set"]');
      return !!btn && btn.getBoundingClientRect().height > 0;
    });
    const dropVisible = () => page.evaluate(() => {
      const btn = document.querySelector('.cockpit-exercise:not(.collapsed) [data-action="append-drop-set"]');
      return !!btn && btn.getBoundingClientRect().height > 0;
    });
    if (!await warmupVisible()) fail(`${tag}: + Warmup hidden before any work is logged, when it is exactly what you want`);
    if (await dropVisible()) fail(`${tag}: + Drop offered before any working set exists`);

    // ---- logging a set starts a rest, attached to the exercise -------------
    await logSet(page, 0);
    await page.waitForTimeout(600);
    let t = await readTimer(page);
    console.log(`${tag} rest-start:`, JSON.stringify(t));
    if (!t.active) {
      // Report the console errors BEFORE bailing — a dead render shows up here
      // as a dozen confusing assertion failures unless its cause comes with it.
      fail(`${tag}: no rest timer started after logging a set`);
      if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
      await context.close();
      continue;
    }
    // The pill must NOT be nested in the exercise card: reparenting it there
    // made it vanish the moment that card collapsed, which is precisely when
    // the athlete is waiting for the next set.
    if (t.insideCard) fail(`${tag}: the rest pill is still nested inside an exercise card`);
    if (!t.inWorkoutView) fail(`${tag}: the rest pill left the workout view`);
    if (!/M8 5v14M16 5v14/.test(t.pauseIcon)) fail(`${tag}: unexpected rest pause icon "${t.pauseIcon}"`);
    if (!/pause/i.test(t.ariaLabel)) fail(`${tag}: the rest control does not name its action ("${t.ariaLabel}")`);
    if (t.btnHeight < 44) fail(`${tag}: the pause control is ${t.btnHeight}px, below the 44px target`);
    if (t.status !== 'Rest') fail(`${tag}: running status is "${t.status}", expected Rest`);
    if (t.gapToNav !== 8) fail(`${tag}: dock sits ${t.gapToNav}px above the nav, expected 8px`);
    if (!t.viewOpen) fail(`${tag}: the workout scroller did not reserve the rest dock`);
    if (t.reserved < 77) fail(`${tag}: reserved dock clearance is ${t.reserved}px, too small for the dock`);
    if (t.docOverflow !== 0) fail(`${tag}: the running rest bar overflows the page by ${t.docOverflow}px`);

    // ---- the dock names the row the cockpit already marks next -------------
    const nextSet = await page.evaluate(() => {
      const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
      const row = card?.querySelector('.cockpit-set-row.is-next');
      return {
        exercise: card?.querySelector('.cockpit-ex-name')?.textContent?.trim() || '',
        label: row?.querySelector('.set-num-lbl')?.textContent?.trim() || '',
        weight: row?.querySelector('.input-weight-node')?.value?.trim() || '',
        reps: row?.querySelector('.input-reps-node')?.value?.trim() || '',
      };
    });
    console.log(`${tag} next-context:`, JSON.stringify(nextSet));
    if (t.nextHidden) fail(`${tag}: the next-set line is hidden during a rest`);
    if (!/^Next: /.test(t.next)) fail(`${tag}: the rest bar does not name the next set (${t.next})`);
    if (!t.next.includes(nextSet.exercise)) fail(`${tag}: next-set line omits the exercise (${t.next})`);
    if (!t.next.includes(nextSet.label)) fail(`${tag}: next-set line omits the set label (${t.next})`);
    if (nextSet.weight && !t.next.includes(nextSet.weight)) fail(`${tag}: next-set line omits the existing weight (${t.next})`);
    if (nextSet.reps && !t.next.includes(nextSet.reps)) fail(`${tag}: next-set line omits the existing reps (${t.next})`);

    // Editing the next row must refresh the dock, not leave a stale target.
    await page.evaluate(() => {
      const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row.is-next');
      const weight = row?.querySelector('.input-weight-node');
      const reps = row?.querySelector('.input-reps-node');
      if (weight) { weight.value = '62.5'; weight.dispatchEvent(new Event('change', { bubbles: true })); }
      if (reps) { reps.value = '6'; reps.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    await page.waitForTimeout(250);
    const editedContext = await readTimer(page);
    console.log(`${tag} next-context edited:`, editedContext.next);
    if (!editedContext.next.includes('62.5 kg') || !editedContext.next.includes('× 6')) {
      fail(`${tag}: editing the next row did not refresh the rest context (${editedContext.next})`);
    }

    // The row's load meaning must survive the hand-off. These attributes are
    // what the real row renders; no second prescription is calculated here.
    await page.evaluate(() => {
      const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row.is-next');
      row?.setAttribute('data-load-basis', 'each');
      row?.querySelector('.input-weight-node')?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(100);
    const basisContext = await readTimer(page);
    if (!basisContext.next.includes('each')) fail(`${tag}: the rest context dropped the per-hand load basis (${basisContext.next})`);
    await page.evaluate(() => {
      const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row.is-next');
      row?.setAttribute('data-load-mode', 'bodyweight');
      row?.removeAttribute('data-load-basis');
      row?.querySelector('.input-weight-node')?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(100);
    const bodyweightContext = await readTimer(page);
    if (!bodyweightContext.next.includes('bodyweight') || bodyweightContext.next.includes('62.5 kg')) {
      fail(`${tag}: bodyweight context presented effective mass as an external load (${bodyweightContext.next})`);
    }
    await page.evaluate(() => {
      const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row.is-next');
      row?.setAttribute('data-load-mode', 'weighted');
      row?.querySelector('.input-weight-node')?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(100);
    const restoredContext = await readTimer(page);
    if (!restoredContext.next.includes('62.5 kg × 6')) {
      fail(`${tag}: restoring the weighted row did not restore its context (${restoredContext.next})`);
    }

    if (await warmupVisible()) fail(`${tag}: + Warmup still offered at equal prominence after a working set was logged`);
    if (!await dropVisible()) fail(`${tag}: + Drop missing after a working set was logged`);

    // ---- a first-ever set must not toast over the rest ---------------------
    // It is not a record. The row's tick and (absence of a) badge are the
    // feedback; a "Baseline set" toast used to cover the countdown.
    const baselineToast = await page.evaluate(() => ({
      text: (document.getElementById('sysToast')?.textContent || '').trim(),
      show: !!document.getElementById('sysToast')?.classList.contains('show'),
    }));
    if (/Baseline set/i.test(baselineToast.text)) {
      fail(`${tag}: a first-ever set still announces a baseline toast (${baselineToast.text})`);
    }

    // ---- every toast clears the running rest bar ---------------------------
    await showProbeToast(page, 'Rest timer overlap probe');
    await assertToastClear(page, tag, 'rest');

    // 200% text wraps the pill and can make it taller; the offset is measured,
    // so the toast must still clear it.
    const zoomStyle = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(250);
    const zoomed = await readTimer(page);
    console.log(`${tag} 200%:`, JSON.stringify({ next: zoomed.next, overflow: zoomed.docOverflow, reserved: zoomed.reserved }));
    if (zoomed.docOverflow !== 0) fail(`${tag}: 200% rest bar overflow is ${zoomed.docOverflow}px`);
    if (zoomed.nextHidden || !/^Next: /.test(zoomed.next)) fail(`${tag}: 200% rest bar lost the next-set context`);
    await showProbeToast(page, 'A long rest-timer overlap probe at two hundred percent text');
    await assertToastClear(page, tag, '200%');
    await zoomStyle.evaluate((el) => el.remove());
    await page.waitForTimeout(200);

    // ---- a reload resumes the same rest ------------------------------------
    // The bar is pure wall-clock state. Losing it on reload meant the athlete
    // had to guess the remaining time, which is the opposite of a rest timer.
    const beforeReload = t.clock;
    // Spend real time resting before the reload, so the assertion can tell
    // "resumed from an absolute end time" apart from "restarted the clock".
    await page.waitForTimeout(1500);
    // Measure the reload, don't guess it. A fixed 6 s allowance failed on a
    // loaded CI runner where reload + cockpit entry took just over that; the
    // honest bound is "the clock lost about as long as the reload really took".
    const reloadStartedAt = Date.now();
    await page.reload({ waitUntil: 'load' });
    await enterCockpit(page);
    await page.waitForSelector('#cockpitTimerBar.active');
    const reloadSeconds = Math.round((Date.now() - reloadStartedAt) / 1000);
    const restored = await readTimer(page);
    // The persisted snapshot is the contract: while a rest is running it holds
    // an ABSOLUTE `endsAt`. Comparing against a wall-clock allowance from the
    // pre-reload reading let a loaded runner fail by one display second (the
    // interval rounds to whole seconds at both ends). Judge the restored clock
    // against the end time the app actually stored instead, with a two-second
    // allowance for the 250 ms tick and the one-second display granularity.
    const restoredAt = Date.now();
    const snapshot = await page.evaluate((key) => {
      try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
    }, 'hybrid_restTimer_v1');
    console.log(`${tag} reload:`, JSON.stringify({ beforeReload, after: restored.clock, paused: restored.paused, reloadSeconds, next: restored.next, endsIn: snapshot?.endsAt ? Math.round((snapshot.endsAt - restoredAt) / 1000) : null }));
    if (!restored.active) fail(`${tag}: reloading lost the running rest timer`);
    if (restored.paused) fail(`${tag}: the restored rest came back paused`);
    const restoredNextSet = await page.evaluate(() => {
      const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
      const row = card?.querySelector('.cockpit-set-row.is-next');
      return {
        exercise: card?.querySelector('.cockpit-ex-name')?.textContent?.trim() || '',
        label: row?.querySelector('.set-num-lbl')?.textContent?.trim() || '',
      };
    });
    if (restored.nextHidden || !restored.next.includes(restoredNextSet.exercise)
      || !restored.next.includes(restoredNextSet.label)) {
      fail(`${tag}: the restored rest lost its next-set context (${restored.next})`);
    }
    const clockSeconds = (clock) => {
      const [m, sec] = String(clock).split(':').map((n) => parseInt(n, 10) || 0);
      return (m * 60) + sec;
    };
    if (clockSeconds(restored.clock) >= clockSeconds(beforeReload)) {
      fail(`${tag}: the restored rest ignored time spent reloading (${beforeReload} -> ${restored.clock})`);
    }
    if (!snapshot || !Number.isFinite(snapshot.endsAt) || snapshot.endsAt <= 0) {
      fail(`${tag}: the storage snapshot the reload restored from is not an absolute end time (${JSON.stringify(snapshot)})`);
    } else {
      const expected = Math.max(0, Math.round((snapshot.endsAt - restoredAt) / 1000));
      if (Math.abs(clockSeconds(restored.clock) - expected) > 2) {
        fail(`${tag}: the restored rest disagrees with the stored end time (${restored.clock} vs ~${expected}s remaining)`);
      }
    }
    await page.waitForTimeout(1500);
    if ((await readTimer(page)).clock === restored.clock) {
      fail(`${tag}: the restored rest never resumed counting`);
    }

    // ---- pause actually holds the clock ------------------------------------
    await page.click('#restPauseBtn');
    await page.waitForTimeout(150);
    t = await readTimer(page);
    if (!t.paused) fail(`${tag}: pressing pause did not put the bar in a paused state`);
    if (t.pressed !== 'true') fail(`${tag}: paused but aria-pressed is "${t.pressed}"`);
    if (!/resume/i.test(t.ariaLabel)) fail(`${tag}: paused but the control still says "${t.ariaLabel}"`);
    if (t.status !== 'Paused') fail(`${tag}: paused status is "${t.status}"`);
    if (t.nextHidden || !/^Next: /.test(t.next)) fail(`${tag}: pausing lost the next-set context`);

    const held = t.clock;
    await page.waitForTimeout(1800);
    const stillHeld = (await readTimer(page)).clock;
    console.log(`${tag} pause: ${held} -> ${stillHeld} after 1.8s`);
    if (stillHeld !== held) fail(`${tag}: the clock kept running while paused (${held} -> ${stillHeld})`);

    // A paused adjustment changes the held remaining but must not start the
    // clock or silently resume the rest.
    await page.click('[data-action="rest-adjust"][data-delta="15"]');
    await page.waitForTimeout(120);
    const adjustedPaused = await readTimer(page);
    await page.waitForTimeout(1300);
    const stillPaused = await readTimer(page);
    console.log(`${tag} paused-adjust:`, JSON.stringify({ before: stillHeld, adjusted: adjustedPaused.clock, later: stillPaused.clock, paused: stillPaused.paused }));
    if (!adjustedPaused.paused || !stillPaused.paused) fail(`${tag}: +15 while paused resumed the rest`);
    if (!/resume/i.test(stillPaused.ariaLabel)) fail(`${tag}: paused adjustment left the control as "${stillPaused.ariaLabel}"`);
    if (stillPaused.clock !== adjustedPaused.clock) {
      fail(`${tag}: paused adjustment kept counting (${adjustedPaused.clock} -> ${stillPaused.clock})`);
    }

    // ---- resume moves it again ---------------------------------------------
    await page.click('#restPauseBtn');
    await page.waitForTimeout(1600);
    t = await readTimer(page);
    console.log(`${tag} resume:`, JSON.stringify({ clock: t.clock, paused: t.paused }));
    if (t.paused) fail(`${tag}: still paused after pressing resume`);
    if (t.clock === stillHeld) fail(`${tag}: the clock did not resume counting (stuck at ${t.clock})`);
    if (t.status !== 'Rest') fail(`${tag}: resumed status is "${t.status}"`);

    // ---- a hold must not leak into the next set ----------------------------
    await page.click('#restPauseBtn');           // hold it again
    await page.waitForTimeout(150);
    await logSet(page, 1);                        // next set starts a new rest
    await page.waitForTimeout(300);
    t = await readTimer(page);
    const afterNew = t.clock;
    await page.waitForTimeout(1600);
    const movedOn = (await readTimer(page)).clock;
    console.log(`${tag} next-set:`, JSON.stringify({ paused: t.paused, afterNew, movedOn, next: t.next }));
    if (t.paused) fail(`${tag}: the next set's rest started already paused`);
    if (movedOn === afterNew) fail(`${tag}: the next set's rest never counted down (stuck at ${afterNew})`);
    if (t.next === editedContext.next) fail(`${tag}: the next-set context did not move after ticking the set (${t.next})`);
    if (!/^Next: |^Final set/.test(t.next)) fail(`${tag}: the next-set context lost its owner after a tick (${t.next})`);

    // ---- expiry shows 0:00 / Rest complete, and the completion action clears it
    // Drive the live countdown to zero through its own controls rather than
    // waiting three minutes. The state machine must keep the dock visible with
    // a completed label, then remove both the dock and its reserved space.
    await page.evaluate(() => {
      for (let index = 0; index < 20; index += 1) {
        document.querySelector('[data-action="rest-adjust"][data-delta="-15"]')?.click();
      }
    });
    await page.waitForTimeout(500);
    t = await readTimer(page);
    console.log(`${tag} expiry:`, JSON.stringify({
      clock: t.clock, status: t.status, done: t.done, active: t.active,
      action: t.action, ariaLabel: t.ariaLabel, fillStyle: t.fillStyle,
      fillWidth: t.fillWidth, skipVisible: t.skipVisible, next: t.next,
    }));
    if (!t.active) fail(`${tag}: the dock disappeared at expiry instead of showing completion`);
    if (!t.done) fail(`${tag}: the dock did not enter its completed state`);
    if (t.clock !== '0:00') fail(`${tag}: expiry clock is "${t.clock}", expected 0:00`);
    if (t.status !== 'Rest complete') fail(`${tag}: expiry status is "${t.status}"`);
    if (t.action !== 'dismiss-rest') fail(`${tag}: the completed control still performs "${t.action}", not dismiss`);
    if (!/dismiss/i.test(t.ariaLabel)) fail(`${tag}: the completed control is labelled "${t.ariaLabel}"`);
    if (t.label !== '✓') fail(`${tag}: the completed control shows "${t.label}", not a done glyph`);
    if (t.skipVisible) fail(`${tag}: the completed dock still offers Skip as a second dismiss action`);
    if (t.fillStyle !== '0%' || t.fillWidth > 1) {
      fail(`${tag}: the completed progress fill agrees with ${t.clock} but reads ${t.fillStyle} / ${t.fillWidth}px`);
    }
    const completedSnapshot = await page.evaluate((key) => localStorage.getItem(key), 'hybrid_restTimer_v1');
    if (completedSnapshot) fail(`${tag}: a completed rest left a stale persisted end time`);

    // Completed -> +15 must revive the real countdown, not just the controls.
    await page.click('[data-action="rest-adjust"][data-delta="15"]');
    await page.waitForTimeout(120);
    const revivedStart = await readTimer(page);
    await page.waitForTimeout(1300);
    const revivedLater = await readTimer(page);
    console.log(`${tag} revived:`, JSON.stringify({
      start: revivedStart.clock, later: revivedLater.clock, done: revivedLater.done,
      action: revivedLater.action, skipVisible: revivedLater.skipVisible, fill: revivedLater.fillStyle,
    }));
    if (revivedStart.done || revivedLater.done) fail(`${tag}: +15 left the rest in its completed state`);
    if (revivedLater.action !== 'rest-pause' || !revivedLater.skipVisible) {
      fail(`${tag}: +15 did not restore the running controls (${revivedLater.action}, skip=${revivedLater.skipVisible})`);
    }
    if (clockSeconds(revivedLater.clock) >= clockSeconds(revivedStart.clock)) {
      fail(`${tag}: +15 restored appearance but not the countdown (${revivedStart.clock} -> ${revivedLater.clock})`);
    }
    const revivedSnapshot = await page.evaluate((key) => {
      try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
    }, 'hybrid_restTimer_v1');
    if (!revivedSnapshot || !Number.isFinite(revivedSnapshot.endsAt) || revivedSnapshot.endsAt <= Date.now()) {
      fail(`${tag}: a revived rest did not persist a future absolute end time`);
    }

    // Reducing the revived timer to zero is the manual completion path: it must
    // produce the same truthful controls and clear the persisted/native end.
    await page.evaluate(() => {
      for (let index = 0; index < 20; index += 1) {
        document.querySelector('[data-action="rest-adjust"][data-delta="-15"]')?.click();
      }
    });
    await page.waitForTimeout(400);
    const doneAgain = await readTimer(page);
    console.log(`${tag} adjusted-to-zero:`, JSON.stringify({
      clock: doneAgain.clock, done: doneAgain.done, action: doneAgain.action,
      fill: doneAgain.fillStyle, skipVisible: doneAgain.skipVisible,
    }));
    if (!doneAgain.done || doneAgain.clock !== '0:00') fail(`${tag}: reducing to zero did not produce completion`);
    if (doneAgain.action !== 'dismiss-rest') fail(`${tag}: adjusted completion still performs "${doneAgain.action}"`);
    if (doneAgain.fillStyle !== '0%' || doneAgain.fillWidth > 1) fail(`${tag}: adjusted completion fill is ${doneAgain.fillStyle}`);
    if (doneAgain.skipVisible) fail(`${tag}: adjusted completion kept a second Skip dismiss action`);
    const adjustedSnapshot = await page.evaluate((key) => localStorage.getItem(key), 'hybrid_restTimer_v1');
    if (adjustedSnapshot) fail(`${tag}: reducing to zero left a stale persisted end time`);

    await page.click('#restPauseBtn');
    await page.waitForTimeout(250);
    t = await readTimer(page);
    if (t.active) fail(`${tag}: the completed Done action did not dismiss the rest`);
    if (t.paused) fail(`${tag}: dismissed but still flagged paused`);
    if (t.status !== 'Rest') fail(`${tag}: hidden dock status is "${t.status}"`);
    if (!t.nextHidden) fail(`${tag}: dismissed rest kept its next-set line visible`);
    if (t.viewOpen) fail(`${tag}: Done left the workout dock clearance behind`);

    // ---- + Drop seeds a lighter drop row -----------------------------------
    // The shortcut belongs to the set it follows: it must not appear before
    // work, and it must copy the shape/reps while discounting only a free
    // weight. A 20% drop is a starting point, never a hidden prescription.
    const loggedCard = page.locator('.cockpit-exercise.has-logged-work').first();
    if (await loggedCard.evaluate((card) => card.classList.contains('collapsed'))) {
      await loggedCard.locator('.cockpit-header-clickzone').click();
    }
    const dropBtn = loggedCard.locator('[data-action="append-drop-set"]');
    const dropBtnHeight = await dropBtn.evaluate((btn) => Math.round(btn.getBoundingClientRect().height));
    if (dropBtnHeight < 44) fail(`${tag}: + Drop is ${dropBtnHeight}px, below the 44px target`);
    await dropBtn.click();
    await loggedCard.locator('.cockpit-set-row.type-dropset').waitFor();
    const drop = await loggedCard.evaluate((card) => {
      const row = card.querySelector('.cockpit-set-row.type-dropset');
      const weight = row?.querySelector('.input-weight-node');
      return {
        weight: parseFloat(weight?.value || '0'),
        pill: row?.getAttribute('data-set-type') || '',
        label: row?.querySelector('.set-num-lbl')?.textContent?.trim() || '',
      };
    });
    console.log(`${tag} drop:`, JSON.stringify(drop));
    if (!(drop.weight > 0)) fail(`${tag}: the seeded drop row has no weight`);
    if (!(drop.weight < 60)) fail(`${tag}: the seeded drop row (${drop.weight}) is not lighter than the source set`);
    if (drop.pill !== 'D' || drop.label !== 'D') fail(`${tag}: the seeded row is not marked as a drop set (${JSON.stringify(drop)})`);

    // ---- a drop row never starts a rest / advances a round -----------------
    // Global rule (not just circuits): a drop is part of the set just done.
    const dropRow = loggedCard.locator('.cockpit-set-row.type-dropset');
    await dropRow.locator('.gym-check').click();
    await page.waitForTimeout(350);
    let dropState = await readTimer(page);
    if (dropState.active) fail(`${tag}: ticking a drop row started a rest`);
    if (dropState.viewOpen) fail(`${tag}: a suppressed drop rest reserved dock clearance`);

    // Untick so the circuit round test can use the same row from a clean state.
    await dropRow.locator('.gym-check').click();
    await page.waitForTimeout(200);

    const pair = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.cockpit-exercise')];
      const first = cards.find((card) => card.classList.contains('has-logged-work'));
      const second = cards.find((card) => card !== first && card.getAttribute('data-liftname'));
      return {
        first: first?.getAttribute('data-liftname') || '',
        second: second?.getAttribute('data-liftname') || '',
      };
    });
    if (!pair.first || !pair.second) {
      fail(`${tag}: could not find two exercises to form a circuit`);
    } else {
      await page.evaluate((name) => {
        const card = [...document.querySelectorAll('.cockpit-exercise')]
          .find((candidate) => candidate.getAttribute('data-liftname') === name);
        card?.querySelector('[data-action="show-ss-panel"]')?.click();
      }, pair.first);
      await page.waitForSelector('.ss-link-panel');
      const joined = await page.evaluate((partner) => {
        const button = [...document.querySelectorAll('.ss-link-panel [data-action="link-superset"]')]
          .find((candidate) => candidate.getAttribute('data-partner') === partner);
        if (!button) return false;
        button.click();
        return true;
      }, pair.second);
      if (!joined) fail(`${tag}: the circuit panel did not offer the partner`);
      await page.waitForSelector('.superset-group');
      await page.waitForTimeout(250);

      const progressBefore = await page.evaluate(() => document.querySelector('.superset-group-progress')?.textContent?.trim() || '');
      await page.evaluate((name) => {
        const card = [...document.querySelectorAll('.cockpit-exercise')]
          .find((candidate) => candidate.getAttribute('data-liftname') === name);
        card?.querySelector('.cockpit-set-row.type-dropset .gym-check')?.click();
      }, pair.first);
      await page.waitForTimeout(400);
      const circuitDrop = await page.evaluate(() => ({
        active: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        complete: !!document.querySelector('.superset-group')?.classList.contains('is-complete'),
        progress: document.querySelector('.superset-group-progress')?.textContent?.trim() || '',
      }));
      console.log(`${tag} drop-in-circuit:`, JSON.stringify({ progressBefore, ...circuitDrop }));
      if (circuitDrop.active) fail(`${tag}: ticking a drop row in a circuit started a rest`);
      if (circuitDrop.complete) fail(`${tag}: a drop row marked the circuit complete`);
      if (circuitDrop.progress !== progressBefore) {
        fail(`${tag}: a drop row advanced the circuit round (${progressBefore} -> ${circuitDrop.progress})`);
      }
    }

    // ---- a GROUP rest must clear the toast too -----------------------------
    if (pair.first && pair.second) {
      await page.evaluate((name) => {
        const card = [...document.querySelectorAll('.cockpit-exercise')]
          .find((candidate) => candidate.getAttribute('data-liftname') === name);
        const row = card?.querySelector('.cockpit-set-row');
        if (!row) return;
        const w = row.querySelector('.input-weight-node');
        const r = row.querySelector('.input-reps-node');
        if (w) { w.value = '40'; w.dispatchEvent(new Event('input', { bubbles: true })); }
        if (r) { r.value = '8'; r.dispatchEvent(new Event('input', { bubbles: true })); }
        row.querySelector('.gym-check')?.click();
      }, pair.second);
      await page.waitForTimeout(700);
      const groupTimer = await readTimer(page);
      console.log(`${tag} group-rest:`, JSON.stringify(groupTimer));
      if (!groupTimer.active) fail(`${tag}: ticking the circuit's second member did not start the group rest`);
      else {
        if (groupTimer.nextHidden || !/^Next: /i.test(groupTimer.next)) {
          fail(`${tag}: the group rest lost the next-set context (${groupTimer.next})`);
        }
        await showProbeToast(page, 'Group rest overlap probe');
        await assertToastClear(page, tag, 'group rest');
        await page.click('[data-action="dismiss-rest"]');
        await page.waitForTimeout(200);
      }
    }

    if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) {
      fail(`${tag}: page-level horizontal overflow`);
    }
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- final-set rest suppression and its explicit preference off ----------
  {
    const tickEveryRemainingRow = async (page) => {
      await page.evaluate(() => {
        document.querySelectorAll('.cockpit-set-row').forEach((row) => {
          if (row.querySelector('.gym-check')?.checked) return;
          const weight = row.querySelector('.input-weight-node');
          const reps = row.querySelector('.input-reps-node');
          if (weight) { weight.value = '60'; weight.dispatchEvent(new Event('input', { bubbles: true })); }
          if (reps) { reps.value = '8'; reps.dispatchEvent(new Event('input', { bubbles: true })); }
          row.querySelector('.gym-check')?.click();
        });
      });
      await page.waitForTimeout(800);
      return readTimer(page);
    };
    {
      const tag = 'final-set-suppressed/390px/light';
      const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: TZ, colorScheme: 'light' });
      await context.addInitScript(([k, v]) => localStorage.setItem(k, v), ['hybrid_engine_v2_state', JSON.stringify(fixture('light'))]);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await enterCockpit(page);
      const finalTimer = await tickEveryRemainingRow(page);
      console.log(`${tag}:`, JSON.stringify({ active: finalTimer.active, done: finalTimer.done, next: finalTimer.next }));
      if (finalTimer.active) fail(`${tag}: the last remaining set still started an unnecessary rest`);
      if (finalTimer.docOverflow !== 0) fail(`${tag}: page overflow ${finalTimer.docOverflow}px`);
      if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
      await context.close();
    }
    {
      // Explicit opt-out keeps the previous final-set context and timer.
      const tag = 'final-set-opt-out/390px/light';
      const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: TZ, colorScheme: 'light' });
      await context.addInitScript(([k, v]) => localStorage.setItem(k, v), ['hybrid_engine_v2_state', JSON.stringify(fixture('light', { suppressFinalSetRest: false }))]);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await enterCockpit(page);
      const finalTimer = await tickEveryRemainingRow(page);
      console.log(`${tag}:`, JSON.stringify({ active: finalTimer.active, done: finalTimer.done, next: finalTimer.next }));
      if (!finalTimer.active) fail(`${tag}: opting out of suppression did not start the final rest`);
      if (finalTimer.next !== 'Final set — finish when ready') {
        fail(`${tag}: the final rest shows a stale next target (${finalTimer.next})`);
      }
      if (finalTimer.docOverflow !== 0) fail(`${tag}: the final rest bar overflows the page by ${finalTimer.docOverflow}px`);
      if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
      await context.close();
    }
  }

  // ---- a rest belongs to its workout, not to the next day ----------------
  {
    const tag = 'workout-switch/390px/light';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
    const state = buildSyntheticAthleteState({ theme: 'light' });
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(600);
    await enterCockpit(page, { day: 'mon' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .gym-check');
    await page.waitForTimeout(600);
    const started = await readTimer(page);
    if (!started.active) fail(`${tag}: the test rest did not start`);

    for (const target of ['home', 'analytics', 'workout']) {
      await page.click(`.nav-item[data-target="${target}"]`);
      await page.waitForTimeout(400);
      const tabTimer = await readTimer(page);
      if (!tabTimer.active) fail(`${tag}: switching to ${target} dismissed the rest`);
    }

    const waitForNavigation = () => page.waitForFunction(async () => {
      const { navigationIsTraversing } = await import('/js/navigation/history.js');
      return !navigationIsTraversing();
    });
    const openPicker = async () => {
      await waitForNavigation();
      await page.locator('#trainLanding .tl-today__secondary').click();
      const picker = page.locator('#programWorkoutPicker.active[aria-modal="true"]');
      await picker.waitFor();
      // The picker slides in and focuses its first choice. Wait for that
      // transition before Playwright scrolls a day into view and taps it.
      await picker.evaluate(async (sheet) => {
        await Promise.allSettled(sheet.getAnimations().map((animation) => animation.finished));
      });
      await waitForNavigation();
    };
    await openPicker();
    await page.click('#programWorkoutPicker [data-action="close-program-workout-picker"]');
    await page.waitForTimeout(350);
    if (!(await readTimer(page)).active) fail(`${tag}: cancelling the workout picker dismissed the rest`);

    await openPicker();
    await page.click('#programWorkoutPicker [data-action="select-program-workout"][data-day="mon"]');
    await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 15000 });
    await page.waitForTimeout(350);
    if (!(await readTimer(page)).active) fail(`${tag}: re-opening the same workout dismissed the rest`);

    await page.click('[data-action="back-to-train-landing"]');
    await page.waitForTimeout(350);
    await openPicker();
    const tuesday = page.locator('#programWorkoutPicker [data-action="select-program-workout"][data-day="tue"]');
    await tuesday.click();
    await page.waitForFunction(() =>
      document.getElementById('cockpitWorkoutTitle')?.textContent?.trim() === 'Lower Strength'
      && !document.getElementById('trainCockpit')?.hidden,
    );
    await waitForNavigation();
    const switched = await readTimer(page);
    const switchedState = await page.evaluate(() => ({
      title: document.getElementById('cockpitWorkoutTitle')?.textContent?.trim() || '',
      persisted: localStorage.getItem('hybrid_restTimer_v1'),
      monday: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0]?.c === true,
    }));
    console.log(`${tag}:`, JSON.stringify({ active: switched.active, next: switched.next, title: switchedState.title, persisted: switchedState.persisted, monday: switchedState.monday }));
    if (switched.active) fail(`${tag}: switching to Tuesday kept Monday's rest timer`);
    if (!switched.nextHidden) fail(`${tag}: switching to Tuesday kept a stale next-set line`);
    if (switchedState.persisted) fail(`${tag}: switching to Tuesday left the rest snapshot persisted`);
    if (switchedState.title !== 'Lower Strength') fail(`${tag}: the switch did not open Lower Strength (${switchedState.title})`);
    if (!switchedState.monday) fail(`${tag}: switching workouts lost Monday's completed set`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- direct day change and same-weekday/new-week cleanup ---------------
  {
    const tag = 'day-week-switch/390px/light';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
    const state = buildSyntheticAthleteState({ theme: 'light' });
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(600);
    await enterCockpit(page, { day: 'mon' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .gym-check');
    await page.waitForTimeout(600);

    // A direct day change bypasses the picker and must use the same identity
    // check. The selector is hidden under an active programme, so invoke the
    // real delegated set-day action directly.
    await page.evaluate(() => document.querySelector('[data-action="set-day"][data-day="tue"]')?.click());
    await page.waitForTimeout(450);
    if ((await readTimer(page)).active) fail(`${tag}: a direct day change kept the previous rest`);
    await page.evaluate(() => document.querySelector('[data-action="set-day"][data-day="mon"]')?.click());
    await page.waitForTimeout(450);
    await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .gym-check');
    await page.waitForTimeout(600);
    if (!(await readTimer(page)).active) fail(`${tag}: the second Monday rest did not start`);

    // Confirm the week advance: same weekday, new session identity.
    await page.evaluate(() => {
      const modal = document.getElementById('weekAdvanceModal');
      modal?.setAttribute('data-pending-week', '6');
      document.querySelector('[data-action="confirm-week-advance"]')?.click();
    });
    await page.waitForTimeout(800);
    const advanced = await readTimer(page);
    const after = await page.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const sets = stored.weeks?.['5']?.lifts?.mon?.['Barbell Bench Press'] || [];
      return {
        week: stored.currentWeek,
        persisted: localStorage.getItem('hybrid_restTimer_v1'),
        nextHidden: document.getElementById('restTimerNext')?.hidden,
        completed: sets.filter((set) => set.c).length,
      };
    });
    console.log(`${tag}:`, JSON.stringify({ active: advanced.active, week: after.week, persisted: after.persisted, completed: after.completed }));
    if (advanced.active) fail(`${tag}: a confirmed week advance kept the previous rest`);
    if (!after.nextHidden) fail(`${tag}: a confirmed week advance kept a stale next-set line`);
    if (after.persisted) fail(`${tag}: a confirmed week advance left the rest snapshot persisted`);
    if (after.week !== '6') fail(`${tag}: the confirmed advance did not move to week 6 (${after.week})`);
    if (after.completed !== 2) fail(`${tag}: the week advance lost the two completed Monday sets (${after.completed})`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- restored rest ownership and ambiguous legacy context --------------
  {
    const tag = 'restored-keyed/390px/light';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
    const state = buildSyntheticAthleteState({ theme: 'light' });
    const rest = {
      v: 1, id: 'rest-restored-thu', lift: 'Barbell Bench Press', working: true,
      duration: 180, total: 180, paused: false,
      sessionKey: 'program:act_synthetic_hybrid:5:thu',
      remaining: 120, endsAt: SYNTHETIC_CLOCK_MS + 120_000, savedAt: SYNTHETIC_CLOCK_MS,
    };
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(([k, v]) => localStorage.setItem(k, v), ['hybrid_restTimer_v1', JSON.stringify(rest)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(500);
    const restored = await readTimer(page);
    if (!restored.active) fail(`${tag}: the keyed rest did not restore`);
    if (!restored.nextHidden || restored.next) fail(`${tag}: restored rest showed next context before reconciliation (${restored.next})`);
    await enterCockpit(page, { day: 'mon' });
    await page.waitForTimeout(500);
    const mismatched = await readTimer(page);
    const persisted = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
    if (mismatched.active) fail(`${tag}: selecting a different workout kept the restored rest`);
    if (persisted) fail(`${tag}: selecting a different workout kept the restored snapshot`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  {
    const tag = 'restored-legacy/390px/light';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
    const state = buildSyntheticAthleteState({ theme: 'light' });
    const rest = {
      v: 1, id: 'rest-legacy', lift: 'Barbell Bench Press', working: true,
      duration: 180, total: 180, paused: false,
      remaining: 120, endsAt: SYNTHETIC_CLOCK_MS + 120_000, savedAt: SYNTHETIC_CLOCK_MS,
    };
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(([k, v]) => localStorage.setItem(k, v), ['hybrid_restTimer_v1', JSON.stringify(rest)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(500);
    const restored = await readTimer(page);
    if (!restored.active) fail(`${tag}: the legacy rest did not restore`);
    if (!restored.nextHidden || restored.next) fail(`${tag}: legacy rest invented next context (${restored.next})`);
    await enterCockpit(page, { day: 'mon' });
    await page.waitForTimeout(500);
    const sameSession = await readTimer(page);
    if (!sameSession.active) fail(`${tag}: selecting the same boot workout dismissed the legacy rest`);
    if (!sameSession.nextHidden) fail(`${tag}: legacy rest showed ambiguous next context (${sameSession.next})`);
    await page.evaluate(() => document.querySelector('[data-action="set-day"][data-day="tue"]')?.click());
    await page.waitForTimeout(450);
    const switched = await readTimer(page);
    const persisted = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
    if (switched.active) fail(`${tag}: a different explicit workout kept the legacy rest`);
    if (persisted) fail(`${tag}: a different explicit workout kept the legacy snapshot`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- direct day paths: Quick Activity and Today Summary -----------------
  {
    const tag = 'quick-activity-day/390px/light';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
    const state = buildSyntheticAthleteState({ theme: 'light' });
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(600);
    // Start a rest on Tuesday, then enter Quick Activity for today (Monday).
    await enterCockpit(page, { day: 'tue' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .gym-check');
    await page.waitForTimeout(600);
    if (!(await readTimer(page)).active) fail(`${tag}: the Tuesday rest did not start`);
    // The header entry is hidden while the active header is shown; invoke the
    // same delegated action rather than skipping the path.
    await page.evaluate(() => document.querySelector('[data-action="open-quick-start"]')?.click());
    await page.waitForSelector('#quickStartSheet.active');
    await page.click('#quickStartSheet [data-action="qs-run"]');
    await page.waitForTimeout(700);
    const after = await readTimer(page);
    const persisted = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
    console.log(`${tag}:`, JSON.stringify({ active: after.active, persisted }));
    if (after.active) fail(`${tag}: Quick Activity for another day kept the strength rest`);
    if (persisted) fail(`${tag}: Quick Activity left the strength rest snapshot persisted`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  {
    const tag = 'today-summary-day/390px/light';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
    const state = buildSyntheticAthleteState({ theme: 'light' });
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(600);
    await enterCockpit(page, { day: 'tue' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .gym-check');
    await page.waitForTimeout(600);
    await page.click('.nav-item[data-target="home"]');
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const button = document.createElement('button');
      button.setAttribute('data-action', 'open-today-summary');
      button.setAttribute('data-day', 'mon');
      button.style.display = 'none';
      document.body.appendChild(button);
      button.click();
      button.remove();
    });
    await page.waitForTimeout(600);
    const after = await readTimer(page);
    const persisted = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
    console.log(`${tag}:`, JSON.stringify({ active: after.active, persisted }));
    if (after.active) fail(`${tag}: Today Summary for another day kept the strength rest`);
    if (persisted) fail(`${tag}: Today Summary left the strength rest snapshot persisted`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- set-removal Undo clears every rest state --------------------------
  {
    const tag = 'set-undo/390px/light';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
    const state = buildSyntheticAthleteState({ theme: 'light' });
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(600);
    await enterCockpit(page, { day: 'mon' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"] .gym-check');
    await page.waitForTimeout(600);

    const rowCount = () => page.evaluate(() => document.querySelectorAll('.cockpit-exercise:not(.collapsed) .cockpit-set-row').length);
    const openSetSheet = async (index) => {
      await page.click(`.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="${index}"] .set-num-lbl`);
      await page.waitForSelector('#setSheet.active');
      await page.waitForTimeout(350);
    };
    const removeAndCheck = async (label, expected) => {
      const before = await rowCount();
      await openSetSheet(1);
      await page.click('#setSheet [data-action="set-sheet-remove"]');
      await page.waitForTimeout(400);
      const undo = await readUndo(page);
      console.log(`${tag} ${label}:`, JSON.stringify({ visible: undo.visible, gap: undo.gap, paused: undo.restPaused, done: undo.restDone, button: undo.buttonHeight }));
      if (!undo.visible) fail(`${tag} ${label}: the shared Undo bar did not show`);
      if (undo.message !== 'Set removed') fail(`${tag} ${label}: Undo message is "${undo.message}"`);
      if (undo.buttonText.toLowerCase() !== 'undo') fail(`${tag} ${label}: Undo button is "${undo.buttonText}"`);
      if (undo.buttonHeight < 44) fail(`${tag} ${label}: Undo target is ${undo.buttonHeight}px`);
      if (undo.gap == null || undo.gap < 8) fail(`${tag} ${label}: Undo overlaps the rest dock (gap ${undo.gap}px)`);
      if (expected === 'paused' && !undo.restPaused) fail(`${tag} ${label}: the paused rest was not preserved`);
      if (expected === 'done' && !undo.restDone) fail(`${tag} ${label}: the completed rest was not preserved`);
      if (expected === 'active' && (!undo.restActive || undo.restPaused || undo.restDone)) fail(`${tag} ${label}: the active rest changed state`);

      // A one-time measurement must not survive a taller dock or a shorter
      // viewport. Grow the next-set line, then resize while Undo is visible.
      if (expected === 'active') {
        const initialHeight = undo.bar?.height || 0;
        await page.evaluate(async () => {
          const { setRestNextSetContext } = await import('/js/timers.js');
          setRestNextSetContext('Next: Barbell Bench Press · S4 · 82.5 kg × 5 · an intentionally long context line');
        });
        await page.waitForTimeout(450);
        const grown = await readUndo(page);
        if ((grown.bar?.height || 0) <= initialHeight) {
          fail(`${tag} ${label}: the test dock did not grow (${initialHeight} -> ${grown.bar?.height})`);
        }
        if (grown.gap == null || grown.gap < 8) fail(`${tag} ${label}: Undo did not follow a taller dock (gap ${grown.gap}px)`);
        await page.setViewportSize({ width: 320, height: 700 });
        await page.waitForTimeout(450);
        const resized = await readUndo(page);
        console.log(`${tag} ${label} resized:`, JSON.stringify({ gap: resized.gap, undo: resized.undo, bar: resized.bar }));
        if (resized.gap == null || resized.gap < 8) fail(`${tag} ${label}: Undo did not follow a viewport resize (gap ${resized.gap}px)`);
        await page.setViewportSize({ width: 390, height: 900 });
        await page.waitForTimeout(450);
      }

      await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
      await page.waitForTimeout(450);
      const after = await rowCount();
      if (after !== before) fail(`${tag} ${label}: Undo did not restore the set (${before} -> ${after})`);
      const restored = await readTimer(page);
      if (expected === 'paused' && !restored.paused) fail(`${tag} ${label}: Undo resumed the paused rest`);
      if (expected === 'done' && !restored.done) fail(`${tag} ${label}: Undo cleared the completed rest`);
      if (expected === 'active' && !restored.active) fail(`${tag} ${label}: Undo dismissed the active rest`);
    };

    await removeAndCheck('active', 'active');

    await page.click('#restPauseBtn');
    await page.waitForTimeout(200);
    await removeAndCheck('paused', 'paused');

    await page.click('#restPauseBtn');
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      for (let index = 0; index < 20; index += 1) {
        document.querySelector('[data-action="rest-adjust"][data-delta="-15"]')?.click();
      }
    });
    await page.waitForTimeout(450);
    await removeAndCheck('completed', 'done');

    await page.click('#restPauseBtn');
    await page.waitForTimeout(250);
    const dismissed = await readTimer(page);
    if (dismissed.active) fail(`${tag}: the completed rest did not dismiss`);
    if (!dismissed.nextHidden) fail(`${tag}: the dismissed rest kept its next-set line`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- WLC-06/07: swipe reveal Delete, hint, exact Undo, persistence fail ----
  {
    const tag = 'wlc-swipe/390px/dark';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'dark' });
    const state = buildSyntheticAthleteState({ theme: 'dark' });
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error'
        && !/frame-ancestors|net::ERR_|Blocked call to navigator\.vibrate|Failed to save state locally: QuotaExceededError/.test(m.text())) {
        errors.push(m.text());
      }
    });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(300);
    await enterCockpit(page, { day: 'mon' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    const card = page.locator('.cockpit-exercise:not(.collapsed)');
    const rowCount = () => card.locator('.cockpit-set-row').count();
    const rowAt = (i) => card.locator('.set-row-shell').nth(i);

    // Hint is visible, explains both interactions and dismisses permanently.
    const hintCount = await page.locator('[data-set-rows-hint]').count();
    if (hintCount !== 1) fail(`${tag}: first-use hint count ${hintCount}`);
    const hintText = await page.locator('[data-set-rows-hint]').textContent();
    if (!/Swipe left/.test(hintText || '') || !/set number/.test(hintText || '')) fail(`${tag}: hint copy missing (${hintText})`);
    const gotIt = page.locator('[data-action="dismiss-set-rows-hint"]');
    const gotItBox = await gotIt.boundingBox();
    if (!gotItBox || gotItBox.height < 44 || gotItBox.width < 44) fail(`${tag}: Got it target below 44px`);
    await gotIt.click();
    await page.waitForTimeout(350);
    if (await page.locator('[data-set-rows-hint]').count()) fail(`${tag}: hint did not dismiss`);
    const dismissed = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').settings?.ui?.workout?.setRowHintDismissed, SYNTHETIC_STORAGE_KEY);
    if (dismissed !== true) fail(`${tag}: hint dismissal did not persist`);

    // Set number is a real 44px option control with a chevron affordance; the
    // tick remains visually distinct/stronger.
    const numberInfo = await card.locator('.set-num-lbl').first().evaluate((el) => {
      const r = el.getBoundingClientRect();
      const tick = el.closest('.cockpit-set-row')?.querySelector('.gym-check')?.getBoundingClientRect();
      return {
        width: r.width, height: r.height,
        chevron: !!el.querySelector('.set-num-chevron'),
        border: parseFloat(getComputedStyle(el).borderTopWidth) || 0,
        tickHeight: tick?.height || 0,
      };
    });
    console.log(`${tag} set-number:`, JSON.stringify(numberInfo));
    if (numberInfo.width < 44 || numberInfo.height < 44) fail(`${tag}: set number target below 44px`);
    if (!numberInfo.chevron) fail(`${tag}: set number has no chevron affordance`);
    if (numberInfo.border <= 0 || numberInfo.tickHeight < 44) fail(`${tag}: set-number/tick visual contract broken`);

    const swipe = async (index) => {
      const shell = rowAt(index);
      const box = await shell.boundingBox();
      if (!box) { fail(`${tag}: swipe row missing`); return; }
      await page.mouse.move(box.x + box.width - 16, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 150, box.y + box.height / 2, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(350);
    };

    // Left swipe reveals Delete; full-distance drag never deletes.
    const before = await rowCount();
    await swipe(1);
    let revealed = await rowAt(1).evaluate((shell) => ({
      open: shell.classList.contains('is-revealed'),
      actionHidden: shell.querySelector('.set-row-delete-action')?.getAttribute('aria-hidden'),
      tabIndex: shell.querySelector('.set-row-delete-action')?.tabIndex,
      actionHeight: shell.querySelector('.set-row-delete-action')?.getBoundingClientRect().height || 0,
      allOpen: document.querySelectorAll('.set-row-shell.is-revealed').length,
    }));
    console.log(`${tag} revealed:`, JSON.stringify(revealed));
    if (!revealed?.open) fail(`${tag}: swipe left did not reveal Delete`);
    if (revealed?.allOpen !== 1) fail(`${tag}: more than one row is revealed`);
    if (revealed?.actionHidden != null || revealed?.tabIndex !== 0) fail(`${tag}: revealed Delete is not accessible`);
    if (await rowCount() !== before) fail(`${tag}: full swipe deleted a row without a tap`);

    // The action overlays the trailing edge; the set number and entered work
    // stay visible instead of being clipped off the left of the card.
    const revealLayout = await rowAt(1).evaluate((shell) => {
      const box = (node) => {
        const r = node?.getBoundingClientRect();
        return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } : null;
      };
      return {
        shell: box(shell),
        row: box(shell.querySelector('.cockpit-set-row')),
        action: box(shell.querySelector('.set-row-delete-action')),
        number: box(shell.querySelector('.set-num-lbl')),
        value: box(shell.querySelector('.input-set-value-node')),
      };
    });
    if (!revealLayout.shell || !revealLayout.row || !revealLayout.action || !revealLayout.number) {
      fail(`${tag}: reveal layout is incomplete`);
    } else {
      if (revealLayout.action.top < revealLayout.row.top - 1 || revealLayout.action.bottom > revealLayout.row.bottom + 1) {
        fail(`${tag}: Delete escapes the row's vertical bounds`);
      }
      if (Math.abs(revealLayout.action.right - revealLayout.shell.right) > 1) fail(`${tag}: Delete is not flush with the row edge`);
      if (revealLayout.action.width < 44) fail(`${tag}: Delete action is narrower than 44px`);
      if (revealLayout.number.left < revealLayout.shell.left - 1) fail(`${tag}: reveal clips the set number off the card`);
      if (revealLayout.value && revealLayout.value.right > revealLayout.action.left + 1) {
        fail(`${tag}: reveal covers the entered value`);
      }
    }

    // The revealed control replaces Done, not the content below it. Check
    // both normal and 200% stacked geometry without creating another context.
    const assertDetailsClear = async (label) => {
      const layout = await rowAt(1).evaluate((shell) => {
        const action = shell.querySelector('.set-row-delete-action');
        const plate = shell.querySelector('.set-plate-line:not([hidden])');
        const box = action?.getBoundingClientRect();
        const details = [...shell.querySelectorAll('.set-plate-line:not([hidden]), .set-row-detail, .set-note, .set-row-msg:not([hidden])')];
        return {
          plateVisible: !!plate?.textContent?.trim(),
          width: box?.width || 0, height: box?.height || 0,
          overlap: !!box && details.some((detail) => {
            const r = detail.getBoundingClientRect();
            return box.left < r.right && box.right > r.left && box.top < r.bottom && box.bottom > r.top;
          }),
        };
      });
      if (!layout.plateVisible) fail(`${tag}/${label}: fixture must show the plate hint`);
      if (layout.width < 44 || layout.height < 44 || layout.overlap) {
        fail(`${tag}/${label}: Delete covers supporting row content or is undersized (${JSON.stringify(layout)})`);
      }
    };
    await assertDetailsClear('390');
    const swipeZoom = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.setViewportSize({ width: 320, height: 900 });
    await assertDetailsClear('320/200%');
    await swipeZoom.evaluate((el) => el.remove());
    await page.setViewportSize({ width: 390, height: 900 });

    // Swiping another row keeps only one open.
    await swipe(0);
    if (await page.locator('.set-row-shell.is-revealed').count() !== 1) fail(`${tag}: second row did not leave exactly one open`);
    if (await rowAt(1).evaluate((s) => s.classList.contains('is-revealed'))) fail(`${tag}: first row stayed open after second swipe`);

    // Tap elsewhere closes.
    await page.click('.cockpit-exercise:not(.collapsed) .set-rows-head');
    await page.waitForTimeout(250);
    if (await page.locator('.set-row-shell.is-revealed').count()) fail(`${tag}: tapping elsewhere did not dismiss`);

    await swipe(1);
    await rowAt(1).locator('.set-row-delete-action').focus();
    const back = await page.evaluate(() => window.__onAndroidBack());
    if (back !== 'handled'
      || await page.locator('.set-row-shell.is-revealed').count()
      || !await rowAt(1).locator('.set-num-lbl').evaluate((button) => button === document.activeElement)) {
      fail(`${tag}: Android Back did not dismiss the revealed action and return focus`);
    }

    // Explicit Delete removes, Undo restores the exact original set.
    await swipe(1);
    await rowAt(1).locator('.set-row-delete-action').click();
    await page.waitForTimeout(550);
    const afterDelete = await rowCount();
    if (afterDelete !== before - 1) fail(`${tag}: Delete tap did not remove one row (${before} -> ${afterDelete})`);
    const undoState = await page.evaluate(() => {
      const bar = document.getElementById('activityUndoBar');
      const btn = bar?.querySelector('[data-action="undo-activity-delete"]');
      return { visible: !!bar && !bar.hidden && bar.classList.contains('show'), message: document.getElementById('activityUndoMessage')?.textContent?.trim() || '', button: btn?.textContent?.trim() || '', h: btn?.getBoundingClientRect().height || 0 };
    });
    if (!undoState.visible || undoState.message !== 'Set removed' || undoState.button.toLowerCase() !== 'undo' || undoState.h < 44) {
      fail(`${tag}: Undo bar incomplete (${JSON.stringify(undoState)})`);
    }
    const editedWeight = card.locator('.input-weight-node').first();
    await editedWeight.fill('87');
    await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
    await page.waitForTimeout(550);
    if (await card.locator('.input-weight-node').first().inputValue() !== '87') {
      fail(`${tag}: Undo overwrote a later edit to a different set`);
    }
    if (await rowCount() !== before) fail(`${tag}: Undo did not restore the exact row count`);
    if (!/Set restored/.test(await page.locator('#sysToast').textContent().catch(() => ''))) fail(`${tag}: Undo did not confirm restore`);

    // Local persistence failure keeps the original row and reports failure.
    await page.evaluate((key) => {
      window.__wlcOrigSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function setItem(name, value) {
        if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return window.__wlcOrigSetItem.call(this, name, value);
      };
    }, SYNTHETIC_STORAGE_KEY);
    await swipe(1);
    await rowAt(1).locator('.set-row-delete-action').click();
    await page.waitForTimeout(650);
    const afterFail = await rowCount();
    const failToast = await page.locator('#sysToast').textContent().catch(() => '');
    if (afterFail !== before) fail(`${tag}: failed save lost the original set (${before} -> ${afterFail})`);
    if (!/Couldn.t remove this set/.test(failToast || '')) fail(`${tag}: failed save did not report failure ("${failToast}")`);
    if (await page.locator('#activityUndoBar.show').count()) fail(`${tag}: failed save offered false Undo`);
    await page.evaluate(() => { if (window.__wlcOrigSetItem) Storage.prototype.setItem = window.__wlcOrigSetItem; delete window.__wlcOrigSetItem; });

    // Successful delete persists across reload.
    await swipe(1);
    await rowAt(1).locator('.set-row-delete-action').click();
    await page.waitForTimeout(550);
    if (await rowCount() !== before - 1) fail(`${tag}: delete before reload failed`);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await enterCockpit(page, { day: 'mon' });
    const reloadedRows = await page.locator('.cockpit-exercise:not(.collapsed) .cockpit-set-row').count();
    if (reloadedRows !== before - 1) fail(`${tag}: deletion did not persist across reload (${before - 1} -> ${reloadedRows})`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }
  // ---- A5 pause/resume: frozen clocks, blocked logging, persistence, finish
  {
    const tag = 'pause/390px/light';
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'light' });
    const state = buildSyntheticAthleteState({ theme: 'light' });
    state.settings.ui = { ...(state.settings.ui || {}), workout: { ...(state.settings.ui?.workout || {}), setRowHintDismissed: true } };
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    // Advancing pinned clock: deterministic calendar day while Date.now() moves
    // forward with real time so active/paused/rest durations can be asserted.
    await context.addInitScript((epochMs) => {
      const RealDate = Date;
      const KEY = '__pauseCheckClock';
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { saved = null; }
      const realStart = Number(saved?.realStart) || RealDate.now();
      const epoch = Number(saved?.epoch) || epochMs;
      if (!saved) { try { localStorage.setItem(KEY, JSON.stringify({ realStart, epoch })); } catch (_) {} }
      class AdvancingDate extends RealDate {
        constructor(...args) { super(...(args.length ? args : [epoch + (RealDate.now() - realStart)])); }
        static now() { return epoch + (RealDate.now() - realStart); }
      }
      globalThis.Date = AdvancingDate;
    }, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(500);
    await enterCockpit(page, { day: 'mon' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.waitForTimeout(350);

    // Partially entered values must survive pause/resume untouched.
    const firstRow = page.locator('.cockpit-exercise:not(.collapsed) .cockpit-set-row').first();
    const weightInput = firstRow.locator('.input-weight-node');
    const repsInput = firstRow.locator('.input-set-value-node');
    if (await weightInput.count()) await weightInput.fill('72.5');
    if (await repsInput.count()) await repsInput.fill('6');

    // Pause: distinct paused state, visible details, inert logging, frozen clock.
    await page.click('#workoutPauseBtn');
    await page.waitForTimeout(300);
    const paused = await page.evaluate(() => ({
      cls: document.getElementById('view-workout')?.classList.contains('workout-paused'),
      panel: !document.getElementById('workoutPausedPanel')?.hidden,
      title: document.getElementById('workoutPausedTitle')?.textContent?.trim() || '',
      progress: document.getElementById('workoutPausedProgress')?.textContent?.trim() || '',
      active: document.getElementById('workoutPausedActive')?.textContent?.trim() || '',
      duration: document.getElementById('workoutPausedDuration')?.textContent?.trim() || '',
      inert: document.getElementById('cockpitExercisesContainer')?.inert === true,
      pauseLabel: document.getElementById('workoutPauseBtn')?.getAttribute('aria-label') || '',
      resumeText: document.getElementById('workoutResumeBtn')?.textContent?.trim() || '',
      resumeH: document.getElementById('workoutResumeBtn')?.getBoundingClientRect().height || 0,
      clock: document.getElementById('workoutDurationClock')?.textContent?.trim() || '',
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      pausedKey: !!localStorage.getItem('hybrid_workoutPause_v1'),
    }));
    console.log(`${tag} paused:`, JSON.stringify(paused));
    if (!paused.cls || !paused.panel) fail(`${tag}: paused state/panel not shown`);
    if (!paused.title) fail(`${tag}: paused panel does not name the workout`);
    if (!/\d+\/\d+/.test(paused.progress)) fail(`${tag}: paused progress missing (${paused.progress})`);
    if (paused.resumeText !== 'Resume Workout' || paused.resumeH < 44) fail(`${tag}: Resume Workout action wrong (${paused.resumeText}/${paused.resumeH})`);
    if (!paused.inert) fail(`${tag}: logging controls were not made inert while paused`);
    if (!/resume/i.test(paused.pauseLabel)) fail(`${tag}: header pause button did not switch to resume (${paused.pauseLabel})`);
    if (paused.overflow) fail(`${tag}: paused state caused horizontal overflow`);
    if (!paused.pausedKey) fail(`${tag}: paused state was not persisted`);

    // Active time frozen; paused duration grows.
    const activeA = paused.active;
    const clockA = paused.clock;
    await page.waitForTimeout(2200);
    const pausedLater = await page.evaluate(() => ({
      active: document.getElementById('workoutPausedActive')?.textContent?.trim() || '',
      duration: document.getElementById('workoutPausedDuration')?.textContent?.trim() || '',
      clock: document.getElementById('workoutDurationClock')?.textContent?.trim() || '',
    }));
    if (pausedLater.active !== activeA || pausedLater.clock !== clockA) fail(`${tag}: active clock moved while paused (${activeA} -> ${pausedLater.active})`);
    if (pausedLater.duration === paused.duration) fail(`${tag}: paused duration did not advance`);

    // Programmatic/propagated completion attempt is refused while paused.
    const refused = await page.evaluate(() => {
      const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row');
      const cb = row?.querySelector('.gym-check');
      if (!cb) return { missing: true };
      cb.checked = true;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
      return {
        checked: cb.checked,
        message: row.querySelector('.set-row-msg')?.textContent?.trim() || '',
        complete: row.classList.contains('is-complete'),
      };
    });
    await page.waitForTimeout(200);
    console.log(`${tag} refused:`, JSON.stringify(refused));
    if (refused.missing || refused.checked || refused.complete || !/resume/i.test(refused.message || '')) {
      fail(`${tag}: paused state allowed a set completion or lacked explanation (${JSON.stringify(refused)})`);
    }

    // Resume restores inputs, closes paused state, and the clock runs again.
    await page.click('#workoutResumeBtn');
    await page.waitForTimeout(350);
    const resumed = await page.evaluate(() => ({
      cls: document.getElementById('view-workout')?.classList.contains('workout-paused'),
      panelHidden: document.getElementById('workoutPausedPanel')?.hidden,
      inert: document.getElementById('cockpitExercisesContainer')?.inert === true,
      pauseLabel: document.getElementById('workoutPauseBtn')?.getAttribute('aria-label') || '',
      weight: document.querySelector('.cockpit-exercise:not(.collapsed) .input-weight-node')?.value || '',
      reps: document.querySelector('.cockpit-exercise:not(.collapsed) .input-set-value-node')?.value || '',
    }));
    console.log(`${tag} resumed:`, JSON.stringify(resumed));
    if (resumed.cls || !resumed.panelHidden || resumed.inert) fail(`${tag}: resume did not restore the active logger`);
    if (!/pause/i.test(resumed.pauseLabel)) fail(`${tag}: header control did not return to Pause`);
    if (resumed.weight !== '72.5' || resumed.reps !== '6') fail(`${tag}: partial inputs were lost (${resumed.weight}/${resumed.reps})`);

    // Log the set, start rest, pause: rest countdown freezes and the native
    // rest alarm snapshot is suspended; resume makes it continue.
    await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row .gym-check');
    await page.waitForTimeout(700);
    if (!await page.locator('#cockpitTimerBar.active').count()) fail(`${tag}: logging did not start rest before pause test`);
    await page.click('#workoutPauseBtn');
    await page.waitForTimeout(300);
    const restBefore = await page.locator('#cockpitTimerClock').innerText();
    const restPausedSnap = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_restTimer_v1') || 'null'));
    await page.waitForTimeout(1400);
    const restFrozen = await page.locator('#cockpitTimerClock').innerText();
    if (restBefore !== restFrozen) fail(`${tag}: rest countdown moved while workout paused (${restBefore} -> ${restFrozen})`);
    if (!restPausedSnap?.paused || restPausedSnap?.pausedByWorkout !== true) fail(`${tag}: paused rest snapshot wrong (${JSON.stringify(restPausedSnap)})`);
    await page.click('#workoutResumeBtn');
    await page.waitForTimeout(1400);
    const restAfter = await page.locator('#cockpitTimerClock').innerText();
    if (restAfter === restFrozen) fail(`${tag}: rest countdown did not resume after Resume Workout`);

    // Pause again, reload: paused state restores and never auto-resumes.
    await page.click('#workoutPauseBtn');
    await page.waitForTimeout(300);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(400);
    await enterCockpit(page, { day: 'mon' });
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.waitForTimeout(350);
    const restored = await page.evaluate(() => ({
      cls: document.getElementById('view-workout')?.classList.contains('workout-paused'),
      panel: !document.getElementById('workoutPausedPanel')?.hidden,
      label: document.getElementById('workoutPauseBtn')?.getAttribute('aria-label') || '',
    }));
    console.log(`${tag} restored:`, JSON.stringify(restored));
    if (!restored.cls || !restored.panel || !/resume/i.test(restored.label)) fail(`${tag}: paused state did not survive reload without auto-resume`);

    // Finish while paused stays available and stores active/paused metadata.
    await page.click('#cockpitActiveHead [data-action="open-finish-modal"]');
    await page.waitForSelector('#summaryModal.active');
    await page.waitForTimeout(350);
    const finishWhilePaused = await page.evaluate(() => ({
      progress: document.getElementById('summaryCompletionProgress')?.textContent?.trim() || '',
      resume: document.querySelector('.finish-review__actions [data-action="cancel-finish-modal"]')?.textContent?.trim() || '',
    }));
    if (!/Paused/i.test(finishWhilePaused.progress)) fail(`${tag}: finish review did not disclose paused time (${finishWhilePaused.progress})`);
    await page.click('#summarySaveAction');
    await page.waitForSelector('#sessionRecapScreen', { state: 'visible', timeout: 9000 });
    const stored = await page.evaluate(([key, day]) => {
      const s = JSON.parse(localStorage.getItem(key) || '{}');
      const stats = s.weeks?.['5']?.gymStats?.[day] || {};
      return {
        status: s.weeks?.['5']?.sessionStatus?.[day] || '',
        time: stats.time || '',
        startedAt: stats.startedAt || 0,
        finishedAt: stats.finishedAt || 0,
        pausedMs: stats.pausedMs || 0,
        activeDurationSec: stats.activeDurationSec,
        elapsedSec: stats.elapsedSec,
        pausedKey: !!localStorage.getItem('hybrid_workoutPause_v1'),
        pausedClass: document.getElementById('view-workout')?.classList.contains('workout-paused'),
      };
    }, [SYNTHETIC_STORAGE_KEY, 'mon']);
    console.log(`${tag} finish-while-paused:`, JSON.stringify(stored));
    if (stored.status !== 'finished') fail(`${tag}: Finish while paused did not save the workout`);
    if (!stored.startedAt || !stored.finishedAt || !(stored.pausedMs >= 1000)) fail(`${tag}: pause/duration metadata missing (${JSON.stringify(stored)})`);
    if (!(stored.activeDurationSec >= 0) || !(stored.elapsedSec >= stored.activeDurationSec)) fail(`${tag}: active/elapsed duration breakdown inconsistent`);
    if (stored.pausedKey || stored.pausedClass) fail(`${tag}: finish left paused state behind`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  failures.forEach((f) => console.error(`FAIL: ${f}`)); process.exit(1);
}
console.log('Rest timer + row action contract passed.');
