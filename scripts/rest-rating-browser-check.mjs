// C4 · Real-browser effort rating, elapsed rest and swipe Delete/Undo.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState,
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

const clockSeconds = (clock) => {
  const [minutes, seconds] = String(clock || '').split(':').map((part) => parseInt(part, 10) || 0);
  return (minutes * 60) + seconds;
};

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const failures = [];
const fail = (m) => failures.push(m);
try {
  // =========================================================================
  // C4 — RATE A SET DURING REST
  // =========================================================================
  const c4Boot = async ({ width = 390, height = 900, theme = 'light', zoom = false } = {}) => {
    const context = await createBrowserContext(browser, {
      viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
    });
    // Tap budget counter. An init script (re)installs it after every navigation
    // so a reload inside a scenario cannot silently drop the listener.
    await context.addInitScript(() => {
      window.__c4Clicks = 0;
      document.addEventListener('click', () => { window.__c4Clicks += 1; }, true);
    });
    const state = buildSyntheticAthleteState({ theme });
    await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(m.text()) && !/net::ERR_/.test(m.text())
        && !/Blocked call to navigator\.vibrate/i.test(m.text())) errors.push(m.text());
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
    await page.waitForTimeout(450);
    await enterCockpit(page, { day: 'mon' });
    const start = page.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(200);
    return { context, page, errors };
  };
  const c4LogSet = async (page, index) => {
    await page.evaluate((i) => {
      const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
      const row = card?.querySelectorAll('.cockpit-set-row')[i];
      const weight = row?.querySelector('.input-weight-node');
      const reps = row?.querySelector('.input-reps-node');
      if (weight) { weight.value = '82.5'; weight.dispatchEvent(new Event('input', { bubbles: true })); }
      if (reps) { reps.value = '5'; reps.dispatchEvent(new Event('input', { bubbles: true })); }
      row?.querySelector('.gym-check')?.click();
    }, index);
  };
  const c4Sets = (page) => page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    return stored.weeks?.['5']?.lifts?.mon?.['Barbell Bench Press'] || [];
  });
  const c4Dock = (page) => page.evaluate(() => {
    const bar = document.getElementById('cockpitTimerBar');
    const row = document.getElementById('restRatingRow');
    const btn = document.getElementById('restRateBtn');
    const value = document.getElementById('restRatingValue');
    const panel = document.getElementById('restRatingPanel');
    const clock = document.getElementById('cockpitTimerClock');
    const skip = bar?.querySelector('.rest-skip-btn');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) };
    };
    const clockRect = rect(clock);
    const hit = clockRect ? document.elementFromPoint((clockRect.left + clockRect.right) / 2, (clockRect.top + clockRect.bottom) / 2) : null;
    return {
      active: !!bar?.classList.contains('active'),
      paused: !!bar?.classList.contains('rest-paused'),
      done: !!bar?.classList.contains('rest-done'),
      status: document.getElementById('restTimerStatus')?.textContent?.trim() || '',
      clock: clock?.textContent?.trim() || '',
      clockRect,
      clockHit: !!hit && (hit === clock || !!clock?.contains?.(hit)),
      rowHidden: !!row?.hidden,
      value: value?.hidden ? '' : (value?.textContent?.trim() || ''),
      buttonText: btn?.textContent?.trim() || '',
      buttonLabel: btn?.getAttribute('aria-label') || '',
      expanded: btn?.getAttribute('aria-expanded') || '',
      panelHidden: !!panel?.hidden,
      panelTitle: document.getElementById('restRatingTitle')?.textContent?.trim() || '',
      panelSub: document.getElementById('restRatingSub')?.textContent?.trim() || '',
      error: document.getElementById('restRatingError')?.hidden ? '' : (document.getElementById('restRatingError')?.textContent?.trim() || ''),
      skip: rect(skip),
      focusedId: document.activeElement?.id || '',
      focusedTag: document.activeElement?.tagName || '',
      focusedClass: document.activeElement?.className || '',
      focusedRir: document.activeElement?.getAttribute?.('data-rir') || '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      barHeight: Math.round(bar?.getBoundingClientRect().height || 0),
      reserved: parseFloat(getComputedStyle(document.getElementById('view-workout')).paddingBottom),
    };
  });

  {
    // ---- lifecycle at 390 Light: rate, edit, cancel, pause + reload --------
    const tag = 'c4-lifecycle/390px/light';
    const { context, page, errors } = await c4Boot({ width: 390, theme: 'light' });
    await c4LogSet(page, 0);
    await page.waitForTimeout(350);
    await c4LogSet(page, 1);
    await page.waitForTimeout(450);
    const initial = await c4Dock(page);
    const stateBefore = await c4Sets(page);
    const restBefore = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
    console.log(`${tag} rest-start:`, JSON.stringify({ active: initial.active, rowHidden: initial.rowHidden, button: initial.buttonText, panelHidden: initial.panelHidden, clock: initial.clock }));
    if (!initial.active) fail(`${tag}: logging set 2 did not start a rest`);
    if (initial.panelHidden !== true) fail(`${tag}: the rating prompt opened automatically`);
    if (initial.rowHidden || initial.buttonText !== 'Rate set 2') fail(`${tag}: expected quiet "Rate set 2", found hidden=${initial.rowHidden} "${initial.buttonText}"`);
    if (initial.value) fail(`${tag}: an unrated set showed a recorded value (${initial.value})`);
    if (stateBefore[0].rir != null || stateBefore[0].rpe != null || stateBefore[1].rir != null || stateBefore[1].rpe != null) {
      fail(`${tag}: logging sets invented an effort rating`);
    }

    // Rating from the dock costs two taps (Rate set → value).
    await page.evaluate(() => { window.__c4Clicks = 0; });
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.waitForTimeout(120);
    const opened = await c4Dock(page);
    const clockSeconds = (value) => {
      const [m, s] = String(value || '').split(':').map((part) => parseInt(part, 10) || 0);
      return (m * 60) + s;
    };
    const openClock = clockSeconds(opened.clock);
    console.log(`${tag} panel:`, JSON.stringify({ title: opened.panelTitle, sub: opened.panelSub, clock: opened.clock, clockVisible: !!opened.clockRect && opened.clockRect.height > 0, clockHit: opened.clockHit, reset: false }));
    if (opened.panelHidden) fail(`${tag}: Rate set did not open the rating panel`);
    if (opened.panelTitle !== 'Reps left in set 2') fail(`${tag}: rating title is "${opened.panelTitle}"`);
    if (opened.panelSub !== 'Barbell Bench Press') {
      fail(`${tag}: rating sheet copy lost context (${opened.panelSub})`);
    }
    if (opened.clockRect?.height <= 0 || opened.clockRect.top < 0 || opened.clockRect.bottom > 900) {
      fail(`${tag}: the rest clock is not legible while rating (${JSON.stringify(opened.clockRect)})`);
    }
    if (!opened.clockHit) fail(`${tag}: the rest dock covers the running clock while rating`);
    // The clock keeps running, and opening the panel never rewrote the rest.
    await page.waitForTimeout(1300);
    const ticking = await c4Dock(page);
    if (clockSeconds(ticking.clock) > openClock || ticking.clock === opened.clock) {
      fail(`${tag}: the rest clock stopped while the rating panel was open (${opened.clock} -> ${ticking.clock})`);
    }
    if ((await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'))) !== restBefore) {
      fail(`${tag}: opening/observing the rating panel rewrote the running rest`);
    }
    await page.click('#restRatingScale [data-rir="2"]');
    await page.waitForTimeout(280);
    const ratingClicks = await page.evaluate(() => window.__c4Clicks);
    const saved = await c4Dock(page);
    const setsAfter = await c4Sets(page);
    const restAfter = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
    console.log(`${tag} saved:`, JSON.stringify({ button: saved.buttonText, value: saved.value, focus: saved.focusedId, tag: saved.focusedTag, rir: setsAfter[1]?.rir, rpe: setsAfter[1]?.rpe, clicks: ratingClicks, restPaused: saved.paused, restDone: saved.done }));
    if (ratingClicks !== 2) fail(`${tag}: rating during rest took ${ratingClicks} taps, expected 2 (Rate set + value)`);
    if (!saved.panelHidden) fail(`${tag}: saving the rating left the panel open`);
    if (saved.buttonText !== 'Edit' || !/^Edit rating for set 2/.test(saved.buttonLabel) || saved.value !== '2 reps left') {
      fail(`${tag}: rated dock did not show the value + Edit (${saved.value} / ${saved.buttonText} / ${saved.buttonLabel})`);
    }
    if (saved.focusedId !== 'restRateBtn' || saved.focusedTag === 'INPUT') {
      fail(`${tag}: Save did not return focus to the dock control without an input (${saved.focusedId} / ${saved.focusedTag})`);
    }
    if (setsAfter[1]?.rir !== 2 || setsAfter[1]?.rpe !== 8) fail(`${tag}: choosing 2 RIR stored ${JSON.stringify({ rir: setsAfter[1]?.rir, rpe: setsAfter[1]?.rpe })}`);
    if (setsAfter[1]?.c !== true) fail(`${tag}: rating changed completion`);
    for (const index of [0, 2, 3]) {
      if (setsAfter[index] && (setsAfter[index].rir != null || setsAfter[index].rpe != null)) {
        fail(`${tag}: rating set 2 filled/changed set ${index + 1} (${JSON.stringify(setsAfter[index])})`);
      }
    }
    if (restAfter !== restBefore) fail(`${tag}: saving a rating rewrote the running rest snapshot`);
    if (!saved.active || saved.done || saved.paused) fail(`${tag}: saving a rating changed/changed rest state (${JSON.stringify({ active: saved.active, done: saved.done, paused: saved.paused })})`);
    if (clockSeconds(saved.clock) > clockSeconds(ticking.clock) || clockSeconds(saved.clock) >= 180) {
      fail(`${tag}: saving a rating restarted the rest clock (${ticking.clock} -> ${saved.clock})`);
    }
    const nextRow = await page.evaluate(() => {
      const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
      const next = card?.querySelector('.cockpit-set-row.is-next');
      return {
        index: next?.getAttribute('data-set-index') || '',
        checked: [...card.querySelectorAll('.cockpit-set-row .gym-check')].map((box) => box.checked),
      };
    });
    if (nextRow.index !== '2' || nextRow.checked[0] !== true || nextRow.checked[1] !== true || nextRow.checked[2] !== false) {
      fail(`${tag}: rating disturbed completion/next input (${JSON.stringify(nextRow)})`);
    }

    // A rated set reopens the existing scale with its active value for Edit.
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    const editOpen = await page.evaluate(() => ({
      title: document.getElementById('restRatingTitle')?.textContent?.trim() || '',
      active: [...document.querySelectorAll('#restRatingScale [data-rir].is-active')].map((b) => b.getAttribute('data-rir')),
      pressed: [...document.querySelectorAll('#restRatingScale [aria-pressed="true"]')].map((b) => b.getAttribute('data-rir')),
      count: document.querySelectorAll('#restRatingScale button').length,
    }));
    if (editOpen.title !== 'Reps left in set 2' || editOpen.count !== 9
      || JSON.stringify(editOpen.active) !== JSON.stringify(['2']) || JSON.stringify(editOpen.pressed) !== JSON.stringify(['2'])) {
      fail(`${tag}: Edit did not reopen the scale on 2 (${JSON.stringify(editOpen)})`);
    }
    await page.click('#restRatingScale [data-rir="3.5"]');
    await page.waitForTimeout(240);
    const edited = await c4Sets(page);
    const editSaved = await c4Dock(page);
    if (edited[1]?.rir !== 3.5 || edited[1]?.rpe !== 6.5) fail(`${tag}: Edit did not replace the rating (${JSON.stringify({ rir: edited[1]?.rir, rpe: edited[1]?.rpe })})`);
    if (editSaved.value !== '3.5 reps left' || editSaved.buttonText !== 'Edit') fail(`${tag}: Edit did not refresh the recorded value (${editSaved.value})`);

    // Cancel leaves the stored rating and rest untouched, and returns focus.
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.click('#restRatingCancel');
    await page.waitForTimeout(180);
    const cancelled = await c4Dock(page);
    if (!cancelled.panelHidden) fail(`${tag}: Cancel did not close the rating panel`);
    if (cancelled.focusedId !== 'restRateBtn') fail(`${tag}: Cancel lost prior workout focus (${cancelled.focusedId})`);
    if ((await c4Sets(page))[1]?.rir !== 3.5) fail(`${tag}: Cancel changed the stored rating`);
    if (!cancelled.active) fail(`${tag}: Cancel ended the rest`);

    // Pausing, rating, and reloading keeps the exact paused rest and rating.
    await page.click('#restPauseBtn');
    await page.waitForTimeout(200);
    const pausedBefore = await c4Dock(page);
    const pausedSnapshot = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.click('#restRatingScale [data-rir="1"]');
    await page.waitForTimeout(220);
    const pausedAfter = await c4Dock(page);
    const pausedRestAfter = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
    if (!pausedAfter.paused || pausedAfter.clock !== pausedBefore.clock
      || ((await c4Sets(page))[1]?.rir !== 1) || pausedRestAfter !== pausedSnapshot) {
      fail(`${tag}: rating during paused rest changed the held rest (${pausedBefore.clock} -> ${pausedAfter.clock}, paused=${pausedAfter.paused})`);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
    await enterCockpit(page, { day: 'mon' });
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    await page.waitForTimeout(450);
    const reloaded = await c4Dock(page);
    const reloadedSets = await c4Sets(page);
    console.log(`${tag} reloaded:`, JSON.stringify({ active: reloaded.active, paused: reloaded.paused, clock: reloaded.clock, value: reloaded.value, button: reloaded.buttonText, rir: reloadedSets[1]?.rir, other: [reloadedSets[0]?.rir, reloadedSets[2]?.rir, reloadedSets[3]?.rir] }));
    if (!reloaded.active || !reloaded.paused) fail(`${tag}: reload lost the paused rest (${JSON.stringify({ active: reloaded.active, paused: reloaded.paused })})`);
    if (reloaded.clock !== pausedBefore.clock) fail(`${tag}: reload changed the paused rest time (${pausedBefore.clock} -> ${reloaded.clock})`);
    if (reloaded.rowHidden || reloaded.value !== '1 rep left' || reloaded.buttonText !== 'Edit') {
      fail(`${tag}: reload lost the recorded rating action (${reloaded.value} / ${reloaded.buttonText})`);
    }
    if (reloadedSets[1]?.rir !== 1 || reloadedSets[1]?.rpe !== 9) fail(`${tag}: reload lost the recorded 1 RIR on set 2 (${JSON.stringify(reloadedSets[1])})`);
    if ([0, 2, 3].some((index) => reloadedSets[index] && reloadedSets[index].rir != null)) {
      fail(`${tag}: reload spread the rating to another set`);
    }

    // Dismiss the paused rest; set options still work without a running rest.
    await page.click('#cockpitTimerBar .rest-skip-btn');
    await page.waitForTimeout(250);
    const afterDismiss = await c4Dock(page);
    if (afterDismiss.active || !afterDismiss.rowHidden) fail(`${tag}: Skip left the rest/rater behind`);
    await page.evaluate(() => { window.__c4Clicks = 0; });
    await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .set-num-lbl');
    await page.waitForSelector('#setSheet.active');
    await page.waitForTimeout(350);
    await page.click('#setSheetEditEffort');
    await page.waitForSelector('#effortPicker.active');
    await page.waitForTimeout(280);
    await page.click('#effortPickerScale [data-rir="2.5"]');
    await page.waitForTimeout(220);
    await page.click('#setSheet .sheet-close-btn');
    await page.waitForTimeout(250);
    const optionsClicks = await page.evaluate(() => window.__c4Clicks);
    const afterOptions = await c4Sets(page);
    const noRest = await c4Dock(page);
    console.log(`${tag} taps:`, JSON.stringify({ rest: ratingClicks, setOptions: optionsClicks }));
    if (optionsClicks !== 4) fail(`${tag}: set-options rating took ${optionsClicks} taps, expected 4 (set number, Edit effort, value, Close)`);
    if (ratingClicks >= optionsClicks) fail(`${tag}: rating during rest did not cost fewer taps than set options (${ratingClicks} vs ${optionsClicks})`);
    if (afterOptions[1]?.rir !== 2.5 || afterOptions[1]?.rpe !== 7.5) fail(`${tag}: set options stopped updating effort without a rest (${afterOptions[1]?.rir})`);
    if (noRest.active) fail(`${tag}: rating through set options started a rest`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  {
    // ---- 320 / 200%: clock, Tab, Back, Skip and saving in the expanded dock
    const tag = 'c4-320-200/320px/dark';
    const { context, page, errors } = await c4Boot({ width: 320, height: 900, theme: 'dark', zoom: true });
    await c4LogSet(page, 0);
    await page.waitForTimeout(350);
    await c4LogSet(page, 1);
    await page.waitForTimeout(500);
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.waitForTimeout(450);
    const opened = await c4Dock(page);
    const scale = await page.evaluate(() => {
      const group = document.getElementById('restRatingScale');
      const panel = document.getElementById('restRatingPanel');
      const buttons = [...document.querySelectorAll('#restRatingScale button, #restRatingCancel')];
      const rects = buttons.map((b) => b.getBoundingClientRect());
      return {
        configured: group.querySelectorAll('[data-rir]').length,
        minW: Math.round(Math.min(...rects.map((r) => r.width))),
        minH: Math.round(Math.min(...rects.map((r) => r.height))),
        overflow: group.scrollWidth - group.clientWidth,
        panelOverflow: panel.scrollWidth - panel.clientWidth,
        columns: getComputedStyle(group).gridTemplateColumns.split(/\s+/).filter(Boolean).length,
      };
    });
    console.log(`${tag} layout:`, JSON.stringify({ ...scale, clock: opened.clock, clockRect: opened.clockRect, clockHit: opened.clockHit, skip: opened.skip, barHeight: opened.barHeight, reserved: opened.reserved, overflow: opened.overflow }));
    if (opened.overflow !== 0) fail(`${tag}: 320/200 rating panel overflows the page by ${opened.overflow}px`);
    if (!opened.clockRect || opened.clockRect.height <= 0 || opened.clockRect.top < 0 || opened.clockRect.bottom > 900) fail(`${tag}: clock is not legible at 320/200% (${JSON.stringify(opened.clockRect)})`);
    if (!opened.clockHit) fail(`${tag}: rating panel covers the clock at 320/200%`);
    if (!opened.skip || opened.skip.width < 44 || opened.skip.height < 44 || opened.skip.top < 0 || opened.skip.bottom > 900) {
      fail(`${tag}: Skip is not available at 320/200% (${JSON.stringify(opened.skip)})`);
    }
    if (scale.configured !== 9 || scale.overflow > 1 || scale.panelOverflow > 1) fail(`${tag}: effort scale overflow at 320/200% (${JSON.stringify(scale)})`);
    if (scale.minW < 44 || scale.minH < 44) fail(`${tag}: an effort/cancel target is ${scale.minW}×${scale.minH}px at 320/200%`);
    if (opened.reserved < opened.barHeight + 8) fail(`${tag}: dock clearance ${opened.reserved}px is below bar height ${opened.barHeight}px + 8`);
    const beforeTick = clockSeconds(opened.clock);
    await page.waitForTimeout(1250);
    const afterTick = await c4Dock(page);
    if (clockSeconds(afterTick.clock) >= beforeTick) fail(`${tag}: clock did not keep running at 320/200% (${opened.clock} -> ${afterTick.clock})`);

    // Tab reaches the scale and the dock controls; Shift+Tab reaches Skip.
    const startFocus = await page.evaluate(() => document.activeElement?.id || '');
    if (startFocus !== 'restRatingPanel') fail(`${tag}: opening did not focus the rating dialog (${startFocus})`);
    await page.keyboard.press('Tab');
    const tab1 = await page.evaluate(() => document.activeElement?.getAttribute?.('data-rir') || '');
    if (tab1 !== '0') fail(`${tag}: Tab did not reach the first effort choice (${tab1})`);
    for (let i = 0; i < 8; i += 1) await page.keyboard.press('Tab');
    const tab9 = await page.evaluate(() => document.activeElement?.getAttribute?.('data-rir') || '');
    if (tab9 !== '4') fail(`${tag}: Tab did not reach the last effort choice (${tab9})`);
    await page.keyboard.press('Tab');
    const tabCancel = await page.evaluate(() => document.activeElement?.id || '');
    if (tabCancel !== 'restRatingCancel') fail(`${tag}: Tab did not reach Cancel (${tabCancel})`);
    await page.keyboard.press('Shift+Tab');
    const tabBack = await page.evaluate(() => document.activeElement?.getAttribute?.('data-rir') || '');
    if (tabBack !== '4') fail(`${tag}: Shift+Tab did not walk the scale (${tabBack})`);
    await page.evaluate(() => document.getElementById('restRatingPanel')?.focus());
    await page.keyboard.press('Shift+Tab');
    const prevFocus = await page.evaluate(() => ({ id: document.activeElement?.id || '', cls: document.activeElement?.className || '' }));
    if (prevFocus.id !== 'restRateBtn') fail(`${tag}: Shift+Tab from the panel did not reach Rate set (${prevFocus.id || prevFocus.cls})`);
    await page.keyboard.press('Shift+Tab');
    const skipFocus = await page.evaluate(() => document.activeElement?.className || '');
    if (!/rest-skip-btn/.test(skipFocus)) fail(`${tag}: keyboard cannot reach Skip at 320/200% (${skipFocus})`);

    // Save at 320/200%, then Escape closes Edit without changing rest/data.
    await page.click('#restRatingScale [data-rir="2"]');
    await page.waitForTimeout(240);
    const saved = await c4Dock(page);
    if (saved.value !== '2 reps left' || saved.buttonText !== 'Edit' || saved.focusedId !== 'restRateBtn') {
      fail(`${tag}: save at 320/200% did not show Edit/value and return focus (${JSON.stringify({ value: saved.value, button: saved.buttonText, focus: saved.focusedId })})`);
    }
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    const escaped = await c4Dock(page);
    if (!escaped.panelHidden || escaped.focusedId !== 'restRateBtn' || !escaped.active) {
      fail(`${tag}: Escape did not close the panel safely (${JSON.stringify({ hidden: escaped.panelHidden, focus: escaped.focusedId, active: escaped.active })})`);
    }
    if ((await c4Sets(page))[1]?.rir !== 2) fail(`${tag}: Escape changed the stored rating`);

    // Browser Back dismisses the panel, not the workout/rest.
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.evaluate(() => history.back());
    await page.waitForFunction(() => document.getElementById('restRatingPanel')?.hidden === true, null, { timeout: 3000 });
    await page.waitForTimeout(120);
    const backClosed = await c4Dock(page);
    if (!backClosed.active || backClosed.focusedId !== 'restRateBtn') {
      fail(`${tag}: Back did not close only the rating panel (${JSON.stringify({ active: backClosed.active, focus: backClosed.focusedId })})`);
    }
    if ((await c4Sets(page))[1]?.rir !== 2) fail(`${tag}: Back changed the stored rating`);

    // Android Back follows the same history entry.
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    const backResult = await page.evaluate(() => window.__onAndroidBack?.());
    await page.waitForFunction(() => document.getElementById('restRatingPanel')?.hidden === true, null, { timeout: 3000 });
    if (backResult !== 'handled') fail(`${tag}: native Back did not handle the rating panel (${backResult})`);
    if (!(await c4Dock(page)).active) fail(`${tag}: native Back dismissed the rest`);

    // Skip remains available while the panel is open and writes nothing.
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.click('#cockpitTimerBar .rest-skip-btn');
    await page.waitForTimeout(350);
    const skipped = await c4Dock(page);
    if (skipped.active || !skipped.panelHidden || !skipped.rowHidden) {
      fail(`${tag}: Skip while rating did not close the panel/rest (${JSON.stringify({ active: skipped.active, panelHidden: skipped.panelHidden, rowHidden: skipped.rowHidden })})`);
    }
    if ((await c4Sets(page))[1]?.rir !== 2) fail(`${tag}: Skip changed the stored rating`);
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  {
    // ---- edited, removed source rows and expired rest ----------------------
    const tag = 'c4-source-safety/390px/dark';
    {
      const { context, page, errors } = await c4Boot({ width: 390, theme: 'dark' });
      await c4LogSet(page, 0);
      await page.waitForTimeout(350);
      await c4LogSet(page, 1);
      await page.waitForTimeout(450);
      await page.click('#restRateBtn');
      await page.waitForSelector('#restRatingPanel:not([hidden])');
      // Edit the source row's reps through the real change path while open.
      await page.evaluate(() => {
        const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"]');
        const reps = row?.querySelector('.input-reps-node');
        if (reps) {
          reps.value = '6';
          reps.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      await page.waitForTimeout(300);
      const editedOpen = await c4Dock(page);
      if (editedOpen.panelHidden || !/changed/i.test(editedOpen.error)) {
        fail(`${tag} edited: an edited source row did not surface a safe message (${JSON.stringify({ hidden: editedOpen.panelHidden, error: editedOpen.error })})`);
      }
      await page.click('#restRatingScale [data-rir="2"]');
      await page.waitForTimeout(220);
      const editedSets = await c4Sets(page);
      if (editedSets.some((set) => set && (set.rir != null || set.rpe != null))) {
        fail(`${tag} edited: a stale source row received a rating (${JSON.stringify(editedSets.map((set) => set?.rir))})`);
      }
      if ((await c4Dock(page)).panelHidden) fail(`${tag} edited: failed save dismissed the panel without cancel`);
      await page.click('#restRatingCancel');
      await page.waitForTimeout(220);
      const editedClosed = await c4Dock(page);
      if (!editedClosed.panelHidden || !editedClosed.rowHidden) {
        fail(`${tag} edited: Cancel did not hide the stale rating action (${JSON.stringify({ panel: editedClosed.panelHidden, row: editedClosed.rowHidden })})`);
      }
      if (!editedClosed.active) fail(`${tag} edited: editing the source row ended the rest`);
      if (editedClosed.focusedTag === 'INPUT') fail(`${tag} edited: Cancel landed focus on an input`);
      if (errors.length) fail(`${tag} edited: browser errors: ${errors.join(' | ')}`);
      await context.close();
    }
    {
      const { context, page, errors } = await c4Boot({ width: 390, theme: 'dark' });
      await c4LogSet(page, 0);
      await page.waitForTimeout(350);
      await c4LogSet(page, 1);
      await page.waitForTimeout(450);
      await page.click('#restRateBtn');
      await page.click('#restRatingScale [data-rir="2"]');
      await page.waitForSelector('#restRatingPanel', { state: 'hidden' });
      const source = (await c4Sets(page))[1];
      if (source?.rir !== 2) fail(`${tag}: rating did not persist before swipe`);
      const restRaw = await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'));
      const card = page.locator('.cockpit-exercise:not(.collapsed)');
      const sourceRow = card.locator('.set-row-shell').nth(1);
      const deleteBySwipe = async () => {
        await sourceRow.scrollIntoViewIfNeeded();
        const box = await sourceRow.boundingBox();
        if (!box) throw new Error(`${tag}: source row is missing`);
        await page.mouse.move(box.x + box.width - 16, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width - 150, box.y + box.height / 2, { steps: 10 });
        await page.mouse.up();
        await sourceRow.locator('.set-row-delete-action').click();
      };

      await page.evaluate((key) => {
        const write = Storage.prototype.setItem;
        window.__restoreC4Write = () => { Storage.prototype.setItem = write; };
        Storage.prototype.setItem = function (item, value) {
          if (item === key) throw new DOMException('C4 swipe test', 'QuotaExceededError');
          return write.call(this, item, value);
        };
      }, SYNTHETIC_STORAGE_KEY);
      try {
        await deleteBySwipe();
        await page.waitForFunction(() => /Couldn.t remove this set/.test(document.querySelector('#sysToast')?.textContent || ''));
        const afterFailure = await c4Dock(page);
        console.log(`${tag} failed-swipe:`, JSON.stringify({ rowHidden: afterFailure.rowHidden, value: afterFailure.value, button: afterFailure.buttonText, active: afterFailure.active }));
        if (afterFailure.rowHidden || afterFailure.value !== '2 reps left') {
          fail(`${tag}: a failed swipe deleted the rating shortcut (${JSON.stringify({ hid: afterFailure.rowHidden, value: afterFailure.value, button: afterFailure.buttonText })})`);
        }
      } finally {
        await page.evaluate(() => window.__restoreC4Write());
      }
      await deleteBySwipe();
      await page.waitForFunction(() => document.getElementById('restRatingRow')?.hidden === true);
      const removed = await c4Dock(page);
      const setsRemoved = await c4Sets(page);
      console.log(`${tag} removed:`, JSON.stringify({ active: removed.active, rowHidden: removed.rowHidden, button: removed.buttonText, sets: setsRemoved.length }));
      if (!removed.active) fail(`${tag} removed: removing the source row ended the rest`);
      if (!removed.rowHidden) fail(`${tag} removed: the dock still offered a rating for a removed row (${removed.buttonText})`);
      if (setsRemoved.length !== 3) fail(`${tag} removed: source row was not removed (${setsRemoved.length} rows)`);
      if (setsRemoved.some((set) => set && (set.rir != null || set.rpe != null))) {
        fail(`${tag} removed: removing a source row wrote a rating elsewhere`);
      }
      const withoutSource = restRaw && JSON.stringify({ ...JSON.parse(restRaw), source: null });
      if ((await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'))) !== withoutSource) {
        fail(`${tag} removed: removing the source row changed more than the rest's rating source`);
      }
      await page.click('#activityUndoBar [data-action="undo-activity-delete"]');
      await card.locator('.set-row-shell').nth(3).waitFor();
      const restored = await c4Sets(page);
      if (JSON.stringify(restored[1]) !== JSON.stringify(source)
        || restored.some((set, index) => index !== 1 && set?.rir != null)) {
        fail(`${tag}: swipe Undo did not restore only the original rating`);
      }
      if (!(await c4Dock(page)).rowHidden) fail(`${tag}: Undo revived a retired rest rating source`);
      await sourceRow.locator('.set-num-lbl').click();
      await page.waitForSelector('#setSheet.active');
      await page.waitForFunction(() => document.getElementById('setSheetEffortSummary')?.textContent?.trim() === 'RIR 2');
      const unexpected = errors.filter((error) => !/Failed to save state locally: QuotaExceededError/.test(error));
      if (unexpected.length) fail(`${tag} removed: browser errors: ${unexpected.join(' | ')}`);
      await context.close();
    }
    {
      const { context, page, errors } = await c4Boot({ width: 390, theme: 'dark' });
      await c4LogSet(page, 0);
      await page.waitForTimeout(350);
      await c4LogSet(page, 1);
      await page.waitForTimeout(450);
      await page.click('#restRateBtn');
      await page.waitForSelector('#restRatingPanel:not([hidden])');
      // Let the rest expire through the real adjust controls while choosing.
      await page.evaluate(() => {
        for (let index = 0; index < 20; index += 1) {
          document.querySelector('[data-action="rest-adjust"][data-delta="-15"]')?.click();
        }
      });
      await page.waitForTimeout(500);
      const expiredOpen = await c4Dock(page);
      if (!expiredOpen.done || expiredOpen.status !== 'Rest complete' || expiredOpen.clock !== '0:00' || expiredOpen.panelHidden) {
        fail(`${tag} expired: rest expiry did not keep a safe open panel state (${JSON.stringify({ done: expiredOpen.done, status: expiredOpen.status, clock: expiredOpen.clock, panel: expiredOpen.panelHidden })})`);
      }
      await page.click('#restRatingScale [data-rir="2"]');
      await page.waitForTimeout(280);
      const expiredSaved = await c4Dock(page);
      const expiredSets = await c4Sets(page);
      console.log(`${tag} expired:`, JSON.stringify({ done: expiredSaved.done, active: expiredSaved.active, clock: expiredSaved.clock, value: expiredSaved.value, rir: expiredSets[1]?.rir, persisted: await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1')) }));
      if (expiredSets[1]?.rir !== 2 || expiredSets[1]?.rpe !== 8) fail(`${tag} expired: rating after expiry did not save to set 2 (${expiredSets[1]?.rir})`);
      if (expiredSets[0]?.rir != null) fail(`${tag} expired: rating leaked to set 1`);
      if (!expiredSaved.done || !expiredSaved.active || expiredSaved.clock !== '0:00') {
        fail(`${tag} expired: saving a rating restarted/revived the expired rest (${JSON.stringify({ done: expiredSaved.done, active: expiredSaved.active, clock: expiredSaved.clock })})`);
      }
      if (await page.evaluate(() => localStorage.getItem('hybrid_restTimer_v1'))) {
        fail(`${tag} expired: saving a rating persisted a rest after expiry`);
      }
      if (expiredSaved.buttonText !== 'Edit' || expiredSaved.focusedId !== 'restRateBtn') {
        fail(`${tag} expired: saved action/focus is wrong (${expiredSaved.buttonText} / ${expiredSaved.focusedId})`);
      }
      await page.click('#restPauseBtn');
      await page.waitForTimeout(250);
      if ((await c4Dock(page)).active) fail(`${tag} expired: the completed dock did not dismiss`);
      if (errors.length) fail(`${tag} expired: browser errors: ${errors.join(' | ')}`);
      await context.close();
    }
  }

  {
    // ---- offline rating is local and does not need the network -------------
    const tag = 'c4-offline/390px/light';
    const { context, page, errors } = await c4Boot({ width: 390, theme: 'light' });
    await context.setOffline(true);
    await c4LogSet(page, 0);
    await page.waitForTimeout(350);
    await c4LogSet(page, 1);
    await page.waitForTimeout(450);
    await page.click('#restRateBtn');
    await page.waitForSelector('#restRatingPanel:not([hidden])');
    await page.click('#restRatingScale [data-rir="2"]');
    await page.waitForTimeout(250);
    const offlineSets = await c4Sets(page);
    const offlineDock = await c4Dock(page);
    if (offlineSets[1]?.rir !== 2 || offlineSets[1]?.rpe !== 8
      || offlineDock.value !== '2 reps left' || offlineDock.buttonText !== 'Edit'
      || !offlineDock.active) {
      fail(`${tag}: offline rating did not save and keep the rest (${JSON.stringify({ rir: offlineSets[1]?.rir, value: offlineDock.value, active: offlineDock.active })})`);
    }
    await context.setOffline(false);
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
console.log('Rest rating, swipe Delete and Undo contract passed.');
