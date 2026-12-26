// =============================================================================
// FINISH REVIEW BROWSER CHECK — roadmap Phase 2B
//
// Drives the real cockpit and asserts the finishing contract:
//   - the sheet reads as a REVIEW, not a form: one dominant Finish, effort and
//     notes disclosed on request, and already-entered values never hidden
//     behind a closed disclosure (that reads as "not recorded");
//   - notes share the cockpit's store rather than being a second place to type;
//   - adherence changes the explanation, never the availability of Finish;
//   - the destructive action names the EXACT workout and is separated from the
//     two safe ones;
//   - a discard is reversible, and Undo restores the logged work;
//   - a finished workout does not dead-end.
//
// Two of these were found only by driving it: the day-name in the discard copy
// (the old text said "today's log" whatever day was selected) and the fact that
// restoring re-materialises the program's blank prescription around the
// restored sets.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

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
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TZ = 'Australia/Sydney';

// The cockpit opens on the day the app thinks it is, so the fixture must live
// there — and the day is therefore PINNED rather than read from the clock. This
// used to derive the day from the wall clock, which made the check unrunnable at
// the weekend: `hybrid_engine` prescribes no lifts on Saturday or Sunday, so it
// threw "no prescribed lift for sat" and went red on `main` for a commit it had
// passed hours earlier in the same UTC day.
const today = '2026-08-03';       // a Monday in Australia/Sydney
const prior = '2026-07-27';       // the Monday before it
const DAY = 'mon';
const CLOCK = Date.parse(`${today}T09:00:00+10:00`);
const set = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });

/** The first lift the active program actually prescribes on that day. */
const { PROGRAMS } = await import('../js/constants.js');
const LIFT = PROGRAMS?.hybrid_engine?.days?.[DAY]?.lifts?.[0];

function fixture({ notes = '', beatsPrevious = true } = {}) {
  const load = beatsPrevious ? 105 : 90;
  return {
    schemaVersion: 5, currentWeek: '2', activeProgramId: 'hybrid_engine', activeActivationId: 'a1',
    settings: { sex: 'male', name: 'Review', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true },
    weeks: {
      '1': { activationId: 'a1', dates: { [DAY]: prior }, lifts: { [DAY]: { [LIFT]: [set(100, 5)] } } },
      '2': {
        activationId: 'a1', dates: { [DAY]: today },
        lifts: { [DAY]: { [LIFT]: [set(load, 5), set(load, 5), set(load, 5), set(load, 5)] } },
        ...(notes ? { notes: { [DAY]: notes } } : {}),
      },
    },
  };
}

async function openCockpitAndFinish(page) {
  await page.evaluate(() => document.querySelector('.bottom-nav .nav-item[data-target="workout"]')?.click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('[data-action]')]
      .find((el) => /open-cockpit|start-workout|resume/.test(el.getAttribute('data-action') || ''));
    if (button) /** @type {any} */ (button).click();
  });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const cta = document.createElement('button');
    cta.setAttribute('data-action', 'open-finish-modal');
    cta.style.display = 'none';
    document.body.appendChild(cta); cta.click(); cta.remove();
  });
  await page.waitForTimeout(500);
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const failures = [];
let savedStateForNext = null;

async function session(state, width = 390, theme = 'dark') {
  const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: theme });
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(m.text()) && !/net::ERR_/.test(m.text())) errors.push(m.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
  return { context, page, errors };
}

try {
  // With the clock pinned this can only fail if the program itself changes, and
  // then it is a real signal rather than a calendar accident.
  if (!LIFT) throw new Error(`no prescribed lift for ${DAY} — fixture cannot drive the cockpit`);

  // ── The sheet reads as a review ───────────────────────────────────────────
  for (const [width, theme] of [[320, 'dark'], [390, 'light'], [412, 'dark']]) {
    const { context, page, errors } = await session(fixture({ notes: 'from the cockpit' }), width, theme);
    await openCockpitAndFinish(page);
    const seen = await page.evaluate(() => {
      const details = document.getElementById('summaryEffortDetails');
      const buttons = [...document.querySelectorAll('#summaryModal .btn-action-block')];
      const style = (el) => el ? {
        bg: getComputedStyle(el).backgroundColor,
        color: getComputedStyle(el).color,
        border: getComputedStyle(el).borderTopColor,
        width: Math.round(el.getBoundingClientRect().width),
        height: Math.round(el.getBoundingClientRect().height),
      } : null;
      const header = document.querySelector('#summaryModal .finish-review__bar')?.getBoundingClientRect();
      const scroll = document.getElementById('summaryReviewScroll');
      const scrollRect = scroll?.getBoundingClientRect();
      const first = scroll?.firstElementChild?.getBoundingClientRect();
      return {
        effortOpen: details ? details.open : null,
        notes: document.getElementById('summaryNotes')?.value || '',
        highlightsShown: !document.getElementById('summaryHighlights')?.hidden,
        primary: buttons[0]?.textContent?.trim(),
        primaryIsFilled: (buttons[0]?.className || '').includes('btn-blue'),
        buttonStyles: buttons.map((b) => style(b)),
        discardSeparated: !!document.querySelector('.summary-danger #summaryDiscardAction'),
        smallControls: buttons.filter((b) => b.getBoundingClientRect().height < 43).length,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        volume: document.getElementById('summaryVolume')?.textContent?.trim() || '',
        sets: document.getElementById('summarySets')?.textContent?.trim() || '',
        exercises: document.getElementById('summaryExercises')?.textContent?.trim() || '',
        copyInBody: !!document.getElementById('summaryReviewScroll')?.contains(document.getElementById('summaryModalCopy')),
        headerScrollClear: !!(header && scrollRect && first && scrollRect.top >= header.bottom - 1 && first.top >= header.bottom - 1),
        headline: document.getElementById('summaryModalTitle')?.textContent?.trim() || '',
        eyebrow: document.querySelector('#summaryModal .finish-review__eyebrow')?.textContent?.trim() || '',
      };
    });
    console.log(`finish sheet ${width}px/${theme}:`, JSON.stringify(seen));
    if (seen.effortOpen !== true) failures.push(`${width}px: existing notes must not hide behind a closed disclosure`);
    if (seen.notes !== 'from the cockpit') failures.push(`${width}px: notes must come from the cockpit's own store, got "${seen.notes}"`);
    if (!seen.highlightsShown) failures.push(`${width}px: a session that beat its previous best must show notable progress`);
    if (seen.primary !== 'Finish Workout' || !seen.primaryIsFilled) failures.push(`${width}px: Finish must be the one dominant action`);
    if (!seen.discardSeparated) failures.push(`${width}px: the destructive action must be separated from the safe ones`);
    const [primaryStyle, resumeStyle, discardStyle] = seen.buttonStyles || [];
    if (primaryStyle && resumeStyle && resumeStyle.bg === primaryStyle.bg) failures.push(`${width}px: Resume still shares the filled primary background (${resumeStyle.bg})`);
    if (primaryStyle && discardStyle && discardStyle.bg === primaryStyle.bg) failures.push(`${width}px: Discard still shares the filled primary background (${discardStyle.bg})`);
    if (discardStyle && primaryStyle && discardStyle.color === primaryStyle.color) failures.push(`${width}px: Discard lacks its destructive colour distinction`);
    if (seen.volume !== '2,100 kg' || seen.sets !== '4' || seen.exercises !== '1') failures.push(`${width}px: finish totals are wrong (${seen.volume}/${seen.sets}/${seen.exercises})`);
    if (!seen.copyInBody) failures.push(`${width}px: explanatory copy should sit in the scroll body, not the tiny header eyebrow`);
    if (!seen.headerScrollClear) failures.push(`${width}px: scroll content is clipped under the header`);
    if (!seen.headline || !seen.eyebrow) failures.push(`${width}px: heading hierarchy missing`);
    if (seen.smallControls) failures.push(`${width}px: ${seen.smallControls} sheet buttons below the 44px target`);
    if (seen.overflow) failures.push(`${width}px: horizontal overflow in the finish sheet`);
    if (errors.length) failures.push(`${width}px: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Effort stays optional when nothing was entered ────────────────────────
  {
    const { context, page } = await session(fixture({ beatsPrevious: false }));
    await openCockpitAndFinish(page);
    const seen = await page.evaluate(() => ({
      effortOpen: document.getElementById('summaryEffortDetails')?.open,
      highlightsShown: !document.getElementById('summaryHighlights')?.hidden,
    }));
    console.log('no effort, no PR:', JSON.stringify(seen));
    if (seen.effortOpen !== false) failures.push('effort must stay collapsed when nothing was entered');
    if (seen.highlightsShown) failures.push('a session that beat nothing must show no notable progress');
    await context.close();
  }

  // ── Discard names the exact workout, and is reversible ────────────────────
  {
    const { context, page, errors } = await session(fixture({ notes: 'keep me' }));
    await openCockpitAndFinish(page);
    await page.evaluate(() => /** @type {any} */ (document.querySelector('[data-action="discard-finish-workout"]'))?.click());
    await page.waitForTimeout(400);
    const confirm = await page.evaluate(() => ({
      title: document.getElementById('resetModalTitle')?.textContent || '',
      copy: document.getElementById('resetModalCopy')?.textContent || '',
      action: document.getElementById('resetModalAction')?.textContent || '',
    }));
    console.log('discard confirm:', JSON.stringify(confirm));
    const dayName = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }[DAY];
    if (!confirm.title.includes(dayName)) failures.push(`discard title must name the day, got "${confirm.title}"`);
    if (/today's log/i.test(confirm.title + confirm.copy)) failures.push('discard copy must not say "today\'s log" — it is wrong on any other day');
    if (!/^Discard workout$/.test(confirm.action.trim())) failures.push(`destructive action must be "Discard workout", got "${confirm.action}"`);

    await page.evaluate(() => /** @type {any} */ (document.getElementById('resetModalAction'))?.click());
    await page.waitForTimeout(600);
    const discarded = await page.evaluate((key) => {
      const week = JSON.parse(localStorage.getItem(key)).weeks['2'];
      const day = Object.keys(week.lifts || {})[0];
      const rows = Object.values(week.lifts?.[day] || {}).flat();
      return {
        undoVisible: !document.getElementById('activityUndoBar')?.hidden,
        message: document.getElementById('activityUndoMessage')?.textContent || '',
        completed: rows.filter((r) => r && r.c).length,
        notes: week.notes?.[day] ?? '',
      };
    }, STORAGE_KEY);
    console.log('after discard:', JSON.stringify(discarded));
    if (!discarded.undoVisible) failures.push('discarding must offer an Undo — the confirmation promises one');
    if (!/discarded/i.test(discarded.message)) failures.push(`undo bar must name what happened, got "${discarded.message}"`);
    if (discarded.completed !== 0) failures.push('discard must clear the logged sets');
    if (discarded.notes !== '') failures.push('discard must clear the notes');

    await page.evaluate(() => /** @type {any} */ (document.querySelector('[data-action="undo-activity-delete"]'))?.click());
    await page.waitForTimeout(700);
    const restored = await page.evaluate((key) => {
      const week = JSON.parse(localStorage.getItem(key)).weeks['2'];
      const day = Object.keys(week.lifts || {})[0];
      const rows = Object.values(week.lifts?.[day] || {}).flat();
      return {
        completed: rows.filter((r) => r && r.c).length,
        loads: rows.filter((r) => r && r.c).map((r) => r.w),
        notes: week.notes?.[day] ?? '',
        barHidden: document.getElementById('activityUndoBar')?.hidden,
      };
    }, STORAGE_KEY);
    console.log('after undo:', JSON.stringify(restored));
    if (restored.completed !== 4) failures.push(`Undo must restore all four logged sets, got ${restored.completed}`);
    if (!restored.loads.every((l) => l === '105')) failures.push(`Undo must restore the exact loads, got ${JSON.stringify(restored.loads)}`);
    if (restored.notes !== 'keep me') failures.push(`Undo must restore the notes, got "${restored.notes}"`);
    if (!restored.barHidden) failures.push('the undo bar must dismiss after use');
    if (errors.length) failures.push(`discard flow browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Finish actually saves the workout and opens a Studio receipt ───────────
  for (const [width, theme] of [[320, 'dark'], [390, 'light'], [412, 'dark']]) {
    const state = fixture({ notes: 'keep this session note' });
    state.settings.theme = theme;
    state.weeks['1'].programId = 'hybrid_engine';
    state.weeks['2'].programId = 'hybrid_engine';
    state.weeks['2'].lifts[DAY][LIFT].forEach(s => { s.tr = 5; });
    state.weeks['2'].sessionStatus = { [DAY]: 'in_progress' };
    const { context, page, errors } = await session(state, width, theme);
    await page.locator('.bottom-nav .nav-item[data-target="workout"]').click();
    await page.locator(`#trainLanding .tl-today__primary[data-day="${DAY}"]`).click();
    await page.locator('#trainCockpit:not([hidden])').waitFor({ state: 'visible' });
    if (!(await page.locator('#cockpitActiveHead').isVisible())) await page.locator('#startWorkoutBtn').click();
    const flagsBefore = await page.evaluate(([key, day, lift]) => {
      const sets = JSON.parse(localStorage.getItem(key)).weeks['2'].lifts?.[day]?.[lift] || [];
      return sets.map((row) => ({ c: !!row.c, isPR: !!row.isPR, prKind: row.prKind || '' }));
    }, [STORAGE_KEY, DAY, LIFT]);
    await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
    await page.locator('#summaryModal.active').waitFor({ state: 'visible' });
    await page.locator('#summarySaveAction').click();
    await page.locator('#sessionRecapScreen').waitFor({ state: 'visible' });
    const flagsAfter = await page.evaluate(([key, day, lift]) => {
      const sets = JSON.parse(localStorage.getItem(key)).weeks['2'].lifts?.[day]?.[lift] || [];
      return sets.map((row) => ({ c: !!row.c, isPR: !!row.isPR, prKind: row.prKind || '' }));
    }, [STORAGE_KEY, DAY, LIFT]);
    if (JSON.stringify(flagsAfter) !== JSON.stringify(flagsBefore)) {
      failures.push(`${width}px: saving changed the completed-set record flags (${JSON.stringify(flagsBefore)} -> ${JSON.stringify(flagsAfter)})`);
    }
    const links = await page.evaluate(() => {
      const next = document.querySelector('.recap-next');
      const scroll = document.getElementById('sessionRecapScroll');
      const done = document.querySelector('.recap-done')?.getBoundingClientRect();
      return {
        exists: !!next,
        actions: [...(next?.querySelectorAll('[data-action]') || [])].map((b) => b.getAttribute('data-action')),
        small: [...document.querySelectorAll('.recap-footer button')].filter(b => b.getBoundingClientRect().height < 43).length,
        saved: document.querySelector('.studio-recap-eyebrow')?.textContent,
        title: document.querySelector('.studio-recap-head h2')?.textContent,
        hero: document.querySelector('.studio-recap-hero')?.textContent,
        record: document.querySelector('.studio-recap-records')?.textContent,
        lifts: document.querySelector('.studio-recap-lifts')?.textContent,
        mapFold: document.querySelector('.recap-map-fold')?.open === false,
        nextPlan: document.querySelector('.studio-recap-next')?.textContent,
        doneVisible: done && done.top >= 0 && done.bottom <= innerHeight && done.height >= 44,
        overflow: scroll.scrollWidth > scroll.clientWidth + 1,
      };
    });
    console.log(`Studio finish ${width}px/${theme}:`, JSON.stringify(links));
    if (!links.exists || !links.doneVisible || links.small || links.overflow) failures.push(`${width}px: recap must keep all three routes fully reachable without overflow`);
    if (links.saved !== 'Workout saved' || !links.title || !links.hero?.includes('2,100 kg')) failures.push(`${width}px: recap must name the saved workout and its exact volume`);
    if (!links.record?.includes(LIFT) || !links.record?.includes('Previous')) failures.push(`${width}px: earned record must show actual lift and previous result`);
    if (!links.lifts?.includes('105kg × 5') || !links.lifts?.includes('100kg × 5') || !links.lifts?.includes('Next time') || !links.mapFold || !links.nextPlan) failures.push(`${width}px: completed work, previous set, next target, folded muscle map and next planned session required`);
    if (!links.lifts?.includes('You reached 5 reps on all 4 sets at 105 kg')) failures.push(`${width}px: the receipt's next target does not explain its recorded evidence`);
    for (const action of ['recap-open-history', 'recap-open-progress']) {
      if (!links.actions.includes(action)) failures.push(`recap is missing the ${action} route`);
    }
    await page.locator('#sessionRecapContent [data-recap-tab="breakdown"]').click();
    if (!(await page.locator('#sessionRecapContent .rc-set__wr').allTextContents()).some(v => v.includes('105kg × 5'))) failures.push(`${width}px: breakdown must retain exact logged sets`);
    await page.locator('#sessionRecapContent [data-recap-tab="summary"]').click();
    if (process.env.OPENHYBRID_RECAP_SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.OPENHYBRID_RECAP_SCREENSHOT_DIR, `recap-${width}-${theme}.png`) });
    if (width === 320) {
      const zoom = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const access = await page.evaluate(() => {
        const scroll = document.getElementById('sessionRecapScroll');
        const done = document.querySelector('.recap-done').getBoundingClientRect();
        const footer = document.querySelector('.recap-footer');
        const tabs = document.querySelector('.recap-tabbar');
        const overflowing = [scroll, footer, tabs].filter(element => element.scrollWidth > element.clientWidth + 1).map(element => ({ root: element.id || element.className, client: element.clientWidth, scroll: element.scrollWidth, offenders: [...element.querySelectorAll('*')].filter(node => node.getBoundingClientRect().right > element.getBoundingClientRect().right + 1).slice(0, 6).map(node => String(node.className)) }));
        return { overflow: overflowing.length > 0, overflowing, doneVisible: done.top >= 0 && done.bottom <= innerHeight, contentHeight: scroll.clientHeight };
      });
      console.log('Studio finish 320px/200%:', JSON.stringify(access));
      if (access.overflow || !access.doneVisible || access.contentHeight < 100) failures.push('320px/200%: the enlarged receipt and footer must fit and scroll');
      await zoom.evaluate(node => node.remove());
    }
    await page.locator('[data-action="recap-open-history"]').click();
    await page.locator('#activitiesScreen .recap-title').waitFor({ state: 'visible' });
    if (!(await page.locator('#activitiesScreen .recap-title').textContent())?.includes(links.title)) failures.push(`${width}px: History must open this exact record`);
    if (width === 390 && theme === 'light') {
      savedStateForNext = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    }
    if (errors.length) failures.push(`${width}px: finish flow browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Finish storage failure preserves the draft and shows recovery ─────────
  {
    const state = fixture({ notes: 'keep this draft' });
    state.settings.theme = 'light';
    state.weeks['1'].programId = 'hybrid_engine';
    state.weeks['2'].programId = 'hybrid_engine';
    state.weeks['2'].sessionStatus = { [DAY]: 'in_progress' };
    const { context, page, errors } = await session(state, 390, 'light');
    try {
      await page.locator('.bottom-nav .nav-item[data-target="workout"]').click();
      await page.locator(`#trainLanding .tl-today__primary[data-day="${DAY}"]`).click();
      await page.locator('#trainCockpit:not([hidden])').waitFor({ state: 'visible' });
      if (!(await page.locator('#cockpitActiveHead').isVisible())) await page.locator('#startWorkoutBtn').click();
      const storedBefore = await page.evaluate(([key, day]) => {
        const saved = JSON.parse(localStorage.getItem(key) || '{}');
        const week = saved.weeks?.['2'] || {};
        return {
          status: week.sessionStatus?.[day] || null,
          summary: week.sessionSummary?.[day] || null,
          notes: week.notes?.[day] || '',
          lifts: JSON.stringify(week.lifts?.[day] || {}),
        };
      }, [STORAGE_KEY, DAY]);

      await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
      await page.locator('#summaryModal.active').waitFor({ state: 'visible' });
      await page.fill('#summaryNotes', 'draft note from finish');
      await page.fill('#summaryDuration', '42:00');
      await page.evaluate((key) => {
        window.__finishOriginalSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function setItem(name, value) {
          if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
          return window.__finishOriginalSetItem.call(this, name, value);
        };
      }, STORAGE_KEY);
      await page.locator('#summarySaveAction').click();
      await page.waitForSelector('#summarySaveStatus:not([hidden])', { timeout: 5000 });
      const failed = await page.evaluate(([key, day]) => {
        const saved = JSON.parse(localStorage.getItem(key) || '{}');
        const week = saved.weeks?.['2'] || {};
        const status = document.getElementById('summarySaveStatus');
        const action = document.getElementById('summarySaveAction');
        const recovery = document.getElementById('summarySaveRecovery');
        const recap = document.getElementById('sessionRecapScreen');
        return {
          modalActive: document.getElementById('summaryModal')?.classList.contains('active'),
          modalAriaHidden: document.getElementById('summaryModal')?.getAttribute('aria-hidden'),
          statusText: status?.textContent?.trim() || '',
          statusVisible: !!status && !status.hidden,
          recoveryVisible: !!recovery && !recovery.hidden,
          saveDisabled: !!action?.disabled,
          saveLabel: action?.textContent?.trim() || '',
          recapVisible: !!recap && getComputedStyle(recap).display !== 'none' && recap.getBoundingClientRect().height > 0,
          activeTab: document.querySelector('.view-container.active')?.id || '',
          storedStatus: week.sessionStatus?.[day] || null,
          storedSummary: week.sessionSummary?.[day] || null,
          storedNotes: week.notes?.[day] || '',
          storedLifts: JSON.stringify(week.lifts?.[day] || {}),
          guard: window._hybridGetWorkoutLifecycle?.() || null,
        };
      }, [STORAGE_KEY, DAY]);
      console.log('finish storage failure:', JSON.stringify(failed));
      if (!failed.modalActive || failed.modalAriaHidden === 'true') failures.push('failed finish must keep the review dialog open');
      if (!failed.statusVisible || !/Couldn’t save this workout/.test(failed.statusText)) failures.push(`failed finish recovery copy is missing (${failed.statusText})`);
      if (!failed.recoveryVisible) failures.push('failed finish must offer the backup recovery action');
      if (failed.saveDisabled || failed.saveLabel !== 'Finish Workout') failures.push(`failed finish did not restore retry action (${failed.saveDisabled}/${failed.saveLabel})`);
      if (failed.recapVisible) failures.push('failed finish opened a receipt for an unsaved workout');
      if (failed.activeTab !== 'view-workout') failures.push(`failed finish left the workout (${failed.activeTab})`);
      if (failed.storedStatus !== storedBefore.status || failed.storedSummary !== null || failed.storedNotes !== storedBefore.notes || failed.storedLifts !== storedBefore.lifts) {
        failures.push('failed finish changed persisted training data instead of preserving the prior draft');
      }
      if (failed.guard?.blocked !== true) failures.push('failed finish did not keep the restart guard blocked');
      if (errors.some((error) => !/Failed to save state locally/.test(error))) {
        failures.push(`finish storage failure browser errors: ${errors.filter((error) => !/Failed to save state locally/.test(error)).join(' | ')}`);
      }

      await page.evaluate(() => {
        if (window.__finishOriginalSetItem) Storage.prototype.setItem = window.__finishOriginalSetItem;
      });
      await page.locator('#summarySaveAction').click();
      await page.locator('#sessionRecapScreen').waitFor({ state: 'visible' });
      const recovered = await page.evaluate(([key, day]) => {
        const saved = JSON.parse(localStorage.getItem(key) || '{}');
        const week = saved.weeks?.['2'] || {};
        return {
          status: week.sessionStatus?.[day] || null,
          notes: week.notes?.[day] || '',
          duration: week.gymStats?.[day]?.time || '',
          modalActive: document.getElementById('summaryModal')?.classList.contains('active') || false,
        };
      }, [STORAGE_KEY, DAY]);
      console.log('finish retry after failure:', JSON.stringify(recovered));
      if (recovered.status !== 'finished') failures.push(`retry after failure did not finish the session (${recovered.status})`);
      if (recovered.notes !== 'draft note from finish') failures.push(`retry after failure lost the finish note (${recovered.notes})`);
      if (recovered.duration !== '42:00') failures.push(`retry after failure lost the finish duration (${recovered.duration})`);
      if (recovered.modalActive) failures.push('retry after failure left the finish modal open');
    } finally {
      await context.close();
    }
  }

  // AC1 — advance to the next matching slot and compare the real cockpit with
  // the receipt just rendered. Equivalent evidence must produce one decision.
  if (savedStateForNext) {
    const state = JSON.parse(savedStateForNext);
    state.currentWeek = '3';
    state.weekStartedAt = '2026-08-10';
    state.settings.theme = 'light';
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'light',
    });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, Date.parse('2026-08-10T09:00:00+10:00'));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
      await page.locator('.bottom-nav .nav-item[data-target="workout"]').click();
      await page.locator('#trainLanding .tl-today__primary[data-day="mon"]').click();
      await page.locator('#trainCockpit:not([hidden])').waitFor({ state: 'visible' });
      if (!(await page.locator('#cockpitActiveHead').isVisible())) await page.locator('#startWorkoutBtn').click();
      const focus = await page.evaluate(() => {
        const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
        const el = card?.querySelector('.cockpit-focus');
        return {
          kind: el?.getAttribute('data-focus-kind') || '',
          text: el?.textContent?.replace(/\s+/g, ' ').trim() || '',
        };
      });
      console.log('Next-slot Train focus:', JSON.stringify(focus));
      if (focus.kind !== 'suggestion') failures.push(`AC1: next-slot Train is ${focus.kind}, not a suggestion`);
      if (!/107\.5 kg × 5/.test(focus.text)) failures.push(`AC1: next-slot Train lacks 107.5 kg × 5 (${focus.text})`);
      if (!/You reached 5 reps on all 4 sets at 105 kg/.test(focus.text)) failures.push('AC1: next-slot Train does not repeat the receipt evidence');
      if (errors.length) failures.push(`AC1: next-slot browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  failures.forEach((f) => console.error(`FAIL: ${f}`));
  process.exit(1);
}
console.log('Finish review contract passed.');
