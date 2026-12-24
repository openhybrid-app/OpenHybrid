// =============================================================================
// SET ROW BROWSER CHECK — roadmap Phase 2A
//
// Two set-row contract requirements, driven through the real cockpit:
//
//   "previous values visible"     — last time's numbers stay on screen WHILE
//                                   typing, not only until the first keystroke
//                                   clears the placeholder.
//   "invalid input explained inline" — the complaint lands on the offending
//                                   row, not in a toast that appears elsewhere
//                                   and is gone before you look up.
//   "the record badge is readable" — a real PR row's badge sits left of the ✓
//                                   and above the centred number at 320/390/412.
//
// The load-bearing assertion is the negative weight. setVolume is
// parseFloat(w) * parseInt(r), so a stored -50 SUBTRACTS from tonnage, weekly
// volume, muscle credits and every landmark built on them. This check exists to
// prove the tick is refused and nothing reaches state.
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
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
const BASE = `http://127.0.0.1:${port}`;

const TZ = 'Australia/Sydney';

// A prior session of the same Thursday lifts, dated in the past so it is
// unambiguously "last time". Archived on purpose: history must survive a
// program switch, and the previous-values line is a reader of stamped dates.
function fixture(theme) {
  const done = (w, r) => ({ w: String(w), r: String(r), c: true });
  // M3 freezes the canonical convention snapshot on every newly completed set
  // (calcVersion 2). Seed the archived prior session in that same v2 cohort so a
  // genuine same-convention record is still evaluated (legacy/v2 never compare).
  const frozenDone = (w, r) => ({
    ...done(w, r),
    calcVersion: 2,
    calc: {
      loadClass: 'external-load', laterality: 'bilateral', sideStructure: 'paired',
      implementsMovedPerRep: 1, weightEntry: 'combined', repEntry: 'standard',
      sideUnit: null, defaultShape: 'reps', optionalAddedResistance: false,
      supportsAssistance: false, bodyMassAssistance: false, e1rmPolicy: 'external',
      version: 2, loadMode: 'weighted', sideLogging: 'paired',
    },
  });
  return {
    schemaVersion: 5, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'current',
    settings: { sex: 'male', name: 'Row', theme, weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true, showPlateHints: true },
    weeks: {
      'arch:old:1': {
        activationId: 'old', programId: 'hybrid_engine',
        dates: { thu: '2026-07-16' },
        lifts: {
          thu: {
            'Incline Barbell Press': [frozenDone(60, 8), frozenDone(62.5, 8), frozenDone(65, 6), frozenDone(65, 6)],
            'Seated DB Shoulder Press': [done(22.5, 10), done(22.5, 10), done(22.5, 9)],
          },
        },
        runs: {}, notes: {}, gymRpe: {}, gymStats: {},
      },
    },
  };
}

/** Type into the open card's first working row and tick it. */
const attemptLog = (page, weight, reps) => page.evaluate(([w, r]) => {
  const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
  const row = card?.querySelector('.cockpit-set-row');
  const wIn = row?.querySelector('.input-weight-node');
  const rIn = row?.querySelector('.input-reps-node');
  if (wIn) { wIn.value = w; wIn.dispatchEvent(new Event('input', { bubbles: true })); }
  if (rIn) { rIn.value = r; rIn.dispatchEvent(new Event('input', { bubbles: true })); }
  row?.querySelector('.gym-check')?.click();
}, [weight, reps]);

/** Reload after seeding storage and wait for the app shell to hydrate before navigating. */
async function reloadHome(page) {
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
}

const readRow = (page) => page.evaluate(() => {
  const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
  const row = card?.querySelector('.cockpit-set-row');
  const msg = row?.querySelector('.set-row-msg');
  return {
    ticked: !!row?.querySelector('.gym-check')?.checked,
    complete: !!row?.classList.contains('is-complete'),
    message: msg && !msg.hidden ? msg.textContent.trim() : '',
    warning: !!msg?.classList.contains('is-warning'),
  };
});

/** What actually reached state — the only thing analytics will ever read. */
const storedFirstSet = (page, lift) => page.evaluate((name) => {
  const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
  const sets = state.weeks?.['1']?.lifts?.thu?.[name];
  return Array.isArray(sets) ? sets[0] : null;
}, lift);

/** Rest is an EXERCISE preference now: it lives on the lift, not the set. */
const storedRestOverride = (page, lift) => page.evaluate((name) => {
  const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
  return state.settings?.restOverrides?.[name] ?? null;
}, lift);

/** One stored set by index, for the plate calculator's write/no-write checks. */const storedSetAt = (page, lift, index) => page.evaluate(([name, idx]) => {
  const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
  return state.weeks?.['1']?.lifts?.thu?.[name]?.[idx] || null;
}, [lift, index]);


/** Header captions + the row they legend: collision, clipping and scale. */
const headerLayout = (page) => page.evaluate(() => {
  const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
  const head = card?.querySelector('.set-rows-head');
  const row = card?.querySelector('.cockpit-set-row');
  if (!head || !row) return null;
  const rowBox = row.getBoundingClientRect();
  const labels = [...head.querySelectorAll('.srh-lbl')].map((node) => {
    const r = node.getBoundingClientRect();
    return {
      text: (node.textContent || '').trim(),
      left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      scrollWidth: node.scrollWidth, clientWidth: node.clientWidth,
      fontSize: parseFloat(getComputedStyle(node).fontSize) || 0,
    };
  });
  const prev = row.querySelector('.set-prev-col');
  const weight = row.querySelector('.input-weight-node');
  const value = row.querySelector('.input-set-value-node');
  const gear = card.querySelector('.btn-ex-config');
  const ss = card.querySelector('.btn-ss-link');
  const deleteAction = row.querySelector('.set-row-delete-action');
  const cardBox = card.getBoundingClientRect();
  const box = (node) => {
    const r = node?.getBoundingClientRect();
    return r ? { left: r.left, right: r.right } : null;
  };
  return {
    labels,
    rowLeft: rowBox.left, rowRight: rowBox.right, rowHeight: rowBox.height,
    areas: getComputedStyle(row).gridTemplateAreas,
    rowOverflow: row.scrollWidth - row.clientWidth,
    // The Delete action is hidden, not removed: at 200% text its label still
    // contributes to the row's scrollable overflow, so assert the action fits
    // its own box even on font metrics that round the row overflow to zero.
    deleteOverflow: deleteAction ? deleteAction.scrollWidth - deleteAction.clientWidth : 0,
    cardLeft: cardBox.left, cardRight: cardBox.right,
    gear: box(gear), ss: box(ss),
    prevClipped: !!prev && prev.scrollWidth > prev.clientWidth + 1,
    prevText: (prev?.textContent || '').replace(/[↑↓=]/g, '').trim(),
    weightWidth: weight?.clientWidth || 0,
    weightClipped: !!weight && weight.scrollWidth > weight.clientWidth + 1,
    valueClipped: !!value && value.scrollWidth > value.clientWidth + 1,
    inputFont: weight ? parseFloat(getComputedStyle(weight).fontSize) || 0 : 0,
  };
});

/** Every caption inside the row, none clipped, and no two sharing a cell. */
function checkHeaderLayout(tag, layout, { expectCaptionPx = null, minimumWeight = 0 } = {}) {
  if (!layout) { fail(`${tag}: the set header/row is missing`); return false; }
  if (layout.rowOverflow > 0) fail(`${tag}: the set row overflows by ${layout.rowOverflow}px`);
  if (layout.deleteOverflow > 0) fail(`${tag}: the hidden Delete action clips its label by ${layout.deleteOverflow}px`);
  if (layout.prevClipped) fail(`${tag}: the PREVIOUS value clips ("${layout.prevText}")`);
  if (layout.weightClipped) fail(`${tag}: the weight input clips its value`);
  if (layout.valueClipped) fail(`${tag}: the value input clips its value`);
  if (layout.weightWidth < minimumWeight) {
    fail(`${tag}: the weight field is only ${layout.weightWidth}px wide`);
  }
  for (const [name, control] of [['settings', layout.gear], ['superset', layout.ss]]) {
    if (!control) continue;
    if (control.left < layout.cardLeft - 1 || control.right > layout.cardRight + 1) {
      fail(`${tag}: the ${name} control is clipped by the card (${control.left}–${control.right} vs ${layout.cardLeft}–${layout.cardRight})`);
    }
  }
  for (const label of layout.labels) {
    if (label.scrollWidth > label.clientWidth + 1) {
      fail(`${tag}: header "${label.text}" clips (${label.scrollWidth} > ${label.clientWidth})`);
    }
    if (label.left < layout.rowLeft - 1 || label.right > layout.rowRight + 1) {
      fail(`${tag}: header "${label.text}" escapes the row`);
    }
    if (expectCaptionPx != null && Math.abs(label.fontSize - expectCaptionPx) > 0.5) {
      fail(`${tag}: header "${label.text}" is ${label.fontSize}px, expected ${expectCaptionPx}px`);
    }
  }
  for (let i = 0; i < layout.labels.length; i++) {
    for (let j = i + 1; j < layout.labels.length; j++) {
      const a = layout.labels[i];
      const b = layout.labels[j];
      const vOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const hOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      if (vOverlap > 0.5 && hOverlap > 0.5) {
        fail(`${tag}: header "${a.text}" and "${b.text}" overlap by ${hOverlap.toFixed(1)}px`);
      }
    }
  }
  return true;
}

/** The set sheet's load controls and irrelevant-section visibility. */
const readSetSheet = (page) => page.evaluate(() => {
  const sheet = document.getElementById('setSheet');
  const visible = (node) => {
    if (!node || node.hidden) return false;
    const style = getComputedStyle(node);
    return style.display !== 'none' && style.visibility !== 'hidden';
  };
  const loadButtons = [...document.querySelectorAll('#setSheetLoad button[data-mode]')];
  return {
    open: !!sheet?.classList.contains('active'),
    labels: loadButtons.filter(visible).map((button) => (button.textContent || '').trim()),
    activeLoad: loadButtons.find((button) => button.classList.contains('is-active'))?.getAttribute('data-mode') || '',
    loadWrapVisible: visible(document.getElementById('setSheetLoadWrap')),
    assistVisible: visible(document.getElementById('setSheetAssistWrap')),
    bandVisible: visible(document.getElementById('setSheetBandWrap')),
    bandLabel: (document.getElementById('setSheetBandLabel')?.textContent || '').trim(),
    platesVisible: visible(document.querySelector('#setSheet [data-action="set-sheet-plates"]')),
    overflow: sheet ? Math.max(0, sheet.scrollWidth - sheet.clientWidth) : 0,
  };
});

/** The plate calculator sheet as rendered — text and chips, not state. */
const readPlateSheet = (page) => page.evaluate(() => {
  const q = (id) => document.getElementById(id);
  const shown = (id) => {
    const node = q(id);
    return node && !node.hidden ? (node.textContent || '').trim() : '';
  };
  const chips = (id) => [...document.querySelectorAll(`#${id} [data-plate]`)]
    .map((node) => ({ plate: Number(node.dataset.plate), count: Number(node.dataset.count) }));
  const sheet = q('plateSheet');
  return {
    open: !!sheet?.classList.contains('active'),
    sub: (q('plateSheetSub')?.textContent || '').trim(),
    target: String(q('plateTarget')?.value || ''),
    headline: shown('plateSheetHeadline'),
    shortfall: shown('plateSheetShortfall'),
    belowBar: shown('plateSheetBelowBar'),
    limited: shown('plateSheetLimited'),
    bar: shown('plateSheetBar'),
    plates: shown('plateSheetPlates'),
    perSide: chips('plateSheetPerSide'),
    pairs: chips('plateSheetPairs'),
    useDisabled: !!q('plateUseWeight')?.disabled,
    reason: (q('plateUseReason')?.textContent || '').trim(),
    overflow: sheet ? sheet.scrollWidth - sheet.clientWidth : 0,
  };
});

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const failures = [];
const fail = (m) => failures.push(m);
try {
  for (const [width, theme] of [[320, 'dark'], [390, 'light'], [412, 'dark']]) {
    const tag = `${width}px/${theme}`;
    const context = await createBrowserContext(browser, { viewport: { width, height: 900 }, timezoneId: TZ, colorScheme: theme });
    await context.addInitScript(([k, v]) => {
      // Seed once per context. On a reload the app's own saved state must win;
      // re-seeding the fixture here would erase what the check is proving.
      if (!localStorage.getItem('__set_row_seeded')) {
        localStorage.setItem(k, v);
        localStorage.setItem('__set_row_seeded', '1');
      }
    }, ['hybrid_engine_v2_state', JSON.stringify(fixture(theme))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(m.text()) && !/net::ERR_/.test(m.text())) errors.push(m.text());
    });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await enterCockpit(page);

    // ---- previous values are a COLUMN, and stay visible while typing -------
    const prev = await page.evaluate(() => {
      const card = document.querySelector('.cockpit-exercise:not(.collapsed)');
      return [...(card?.querySelectorAll('.cockpit-set-row .set-prev-col') || [])]
        .map((n) => ({ text: n.textContent.replace(/[↑↓=]/g, '').trim(), empty: n.classList.contains('is-empty') }));
    });
    console.log(`${tag} previous-values:`, JSON.stringify(prev));
    if (!prev.length) fail(`${tag}: no PREVIOUS column despite a dated prior session`);
    if (prev[0]?.empty) fail(`${tag}: the first row has no previous value despite a dated prior session`);
    if (prev[0] && !/^60×8$/.test(prev[0].text)) fail(`${tag}: first row shows "${prev[0].text}", expected last time's 60×8`);
    if (prev.some((p) => /undefined|NaN|--/.test(p.text))) fail(`${tag}: PREVIOUS rendered a placeholder: ${prev.map((p) => p.text).join(' , ')}`);



    // ---- a negative weight is refused, and never reaches state --------------
    await attemptLog(page, '-50', '5');
    await page.waitForTimeout(250);
    let row = await readRow(page);
    console.log(`${tag} negative-weight:`, JSON.stringify(row));
    if (row.ticked || row.complete) fail(`${tag}: a -50 weight was accepted as a completed set`);
    if (!row.message) fail(`${tag}: negative weight refused with no inline message on the row`);
    if (row.message && !/negative/i.test(row.message)) fail(`${tag}: unhelpful message for a negative weight: "${row.message}"`);
    let stored = await storedFirstSet(page, 'Incline Barbell Press');
    if (stored?.c) fail(`${tag}: a refused set was still stored complete: ${JSON.stringify(stored)}`);

    // The line must stay put while typing — that is the whole point of it.
    const prevStillThere = await page.evaluate(() => {
      const cell = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row .set-prev-col');
      return !!cell && !cell.classList.contains('is-empty') && !!cell.textContent.trim();
    });
    if (!prevStillThere) fail(`${tag}: the PREVIOUS column disappeared once the field had a value`);

    // ---- zero reps is refused ----------------------------------------------
    await attemptLog(page, '60', '0');
    await page.waitForTimeout(250);
    row = await readRow(page);
    console.log(`${tag} zero-reps:`, JSON.stringify(row));
    if (row.ticked) fail(`${tag}: a 0-rep set was accepted as completed`);
    if (!row.message) fail(`${tag}: zero reps refused with no inline message`);

    // ---- editing clears the complaint --------------------------------------
    await page.evaluate(() => {
      const input = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row .input-reps-node');
      if (input) { input.value = '8'; input.dispatchEvent(new Event('input', { bubbles: true })); }
    });
    await page.waitForTimeout(200);
    if ((await readRow(page)).message) fail(`${tag}: the error persisted after the athlete corrected the field`);

    // ---- a valid set logs cleanly ------------------------------------------
    await attemptLog(page, '62.5', '8');
    await page.waitForTimeout(400);
    row = await readRow(page);
    console.log(`${tag} valid:`, JSON.stringify(row));
    if (!row.ticked || !row.complete) fail(`${tag}: a valid 62.5 × 8 set was not accepted`);
    if (row.message) fail(`${tag}: a valid set was complained about: "${row.message}"`);
    stored = await storedFirstSet(page, 'Incline Barbell Press');
    if (!stored?.c || String(stored.w) !== '62.5' || String(stored.r) !== '8') {
      fail(`${tag}: stored set does not match what was logged: ${JSON.stringify(stored)}`);
    }
    const plateLine = await page.evaluate(() =>
      document.querySelector('.cockpit-exercise:not(.collapsed) .set-plate-line:not([hidden])')?.textContent?.trim() || '');
    console.log(`${tag} plate-line:`, JSON.stringify(plateLine));
    if (!/\/ side/.test(plateLine)) fail(`${tag}: per-set plate line is missing (got "${plateLine}")`);

    // ---- the PR badge sits LEFT of the tick and clears the value ----------
    // The archived session already contains 62.5×8, so the valid set above is a
    // tie, not a record. Correct the completed row upward (one `change`, the
    // same blur path an athlete uses) so a real PR badge renders, then measure
    // the actual boxes rather than trusting the declaration: `right: 4px` put it
    // on top of the ✓, and a longer "Carry PR" label could reach the number.
    await page.evaluate(() => {
      const input = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row .input-weight-node');
      if (!input) return;
      input.value = '70';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(250);
    const prStored = await page.evaluate(async () => {
      const state = await import('./js/state.js');
      return state.appState.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press']?.[0] || null;
    });
    if (Number(prStored?.w) !== 70 || prStored?.isPR !== true) {
      fail(`${tag}: correcting a completed row to 70×8 did not earn and persist the PR (${JSON.stringify(prStored)})`);
    }
    const prLayout = await page.evaluate(() => {
      const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row.is-pr');
      if (!row) return null;
      const rect = (node) => (node ? node.getBoundingClientRect() : null);
      const badge = row.querySelector('.pr-badge');
      const tick = row.querySelector('.gym-check-wrap');
      const value = row.querySelector('.input-reps-node');
      const weight = row.querySelector('.input-weight-node');
      const b = rect(badge);
      const t = rect(tick);
      const v = rect(value);
      const style = value ? getComputedStyle(value) : null;
      const inlinePadding = style
        ? (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
        : 0;
      return {
        label: badge?.textContent || '',
        badge: b && { left: b.left, right: b.right, bottom: b.bottom },
        tick: t && { left: t.left },
        value: v && { top: v.top, bottom: v.bottom },
        valueText: value?.value || '',
        valuePadding: inlinePadding,
        // A number input's clientWidth includes padding. This is the actual box
        // the digits can use; the old 12px-per-side padding left it at zero.
        valueContentWidth: value ? value.clientWidth - inlinePadding : 0,
        valueClipped: value ? value.scrollWidth > value.clientWidth : true,
        weightText: weight?.value || '',
        weightClipped: weight ? weight.scrollWidth > weight.clientWidth : true,
        rowOverflow: row.scrollWidth - row.clientWidth,
      };
    });
    console.log(`${tag} pr-layout:`, JSON.stringify(prLayout));
    if (!prLayout) {
      fail(`${tag}: a set that beat the prior session rendered no PR badge`);
    } else {
      if (prLayout.label !== 'PR') fail(`${tag}: e1RM badge reads "${prLayout.label}"`);
      if (!prLayout.badge || !prLayout.tick || prLayout.badge.right > prLayout.tick.left) {
        fail(`${tag}: PR badge overlaps the ✓ (badge right ${prLayout.badge?.right}, tick left ${prLayout.tick?.left})`);
      }
      if (prLayout.valueText !== '8') fail(`${tag}: PR row lost its value (${prLayout.valueText})`);
      if (prLayout.valueClipped) fail(`${tag}: the value input clips its number`);
      if (prLayout.valueContentWidth < 24) {
        fail(`${tag}: the value field has no usable content box (${prLayout.valueContentWidth}px after ${prLayout.valuePadding}px padding)`);
      }
      if (prLayout.weightClipped) fail(`${tag}: the weight input clips its load (${prLayout.weightText})`);
      if (prLayout.rowOverflow > 0) fail(`${tag}: the PR row overflows horizontally by ${prLayout.rowOverflow}px`);
      if (prLayout.badge && prLayout.value
        && prLayout.badge.bottom > (prLayout.value.top + prLayout.value.bottom) / 2) {
        fail(`${tag}: the PR badge reaches the middle of the value field`);
      }
    }
    const prFeedback = await page.evaluate(() => ({
      toastShown: !!document.getElementById('sysToast')?.classList.contains('show'),
      toast: document.getElementById('sysToast')?.textContent?.trim() || '',
      announcer: document.getElementById('workoutLiveAnnouncer')?.textContent?.trim() || '',
    }));
    if (prFeedback.toastShown && /PR|personal record/i.test(prFeedback.toast)) {
      fail(`${tag}: correcting a completed row raised a PR toast over the logging surface ("${prFeedback.toast}")`);
    }
    if (/New personal record/i.test(prFeedback.announcer)) {
      fail(`${tag}: an edit re-announced a record instead of reserving the announcement for the tick`);
    }

    // ---- plate calculator sheet: real profile, real shortfall --------------
    // Row 2 is deliberately used here: row 1 is the blank row the exercise
    // config block below reads, so this flow must not fill it. Runs in light
    // theme too: the shortfall/warning ink is measured there, not assumed.
    if ((width === 412 && theme === 'dark') || (width === 320 && theme === 'dark')
      || (width === 390 && theme === 'light')) {
      const plateRow = '.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="2"]';
      await page.fill(`${plateRow} .input-weight-node`, '62.5');
      await page.waitForTimeout(200);
      await page.click(`${plateRow} .set-num-lbl`);
      await page.waitForSelector('#setSheet.active');
      // The click above blurred the row, so this is the committed value the
      // calculator must leave alone if the target is unbuildable.
      const storedBeforePlate = await storedSetAt(page, 'Incline Barbell Press', 2);
      if (String(storedBeforePlate?.w ?? '') !== '62.5') {
        fail(`${tag}: the row weight did not commit before opening the plate sheet (${JSON.stringify(storedBeforePlate)})`);
      }
      await page.click('#setSheet [data-action="set-sheet-plates"]');
      await page.waitForSelector('#plateSheet.active');

      const activeSetup = await page.evaluate(async () => {
        const state = await import('./js/state.js');
        const profiles = await import('./js/equipment-profiles.js');
        const setup = profiles.getActivePlateSetup(state.appState, 'kg');
        return { bar: setup.bar, plates: setup.plates };
      });

      let plateView = await readPlateSheet(page);
      console.log(`${tag} plate-sheet:`, JSON.stringify(plateView));
      if (!plateView.open) fail(`${tag}: the plate calculator did not open from the set sheet`);
      if (!/Incline Barbell Press · Set 3 · /.test(plateView.sub)) {
        fail(`${tag}: plate sheet subtitle lost the lift/set context ("${plateView.sub}")`);
      }
      if (plateView.target !== '62.5') {
        fail(`${tag}: plate target was not prefilled from the row (got "${plateView.target}")`);
      }
      if (!/^20 \+ 1\.25$/.test(plateView.headline)) {
        fail(`${tag}: 62.5 kg should read 20 + 1.25 (got "${plateView.headline}")`);
      }
      if (!plateView.perSide.some((c) => c.plate === 20) || !plateView.perSide.some((c) => c.plate === 1.25)) {
        fail(`${tag}: 62.5 kg per-side chips are wrong (${JSON.stringify(plateView.perSide)})`);
      }
      const shownPlates = [...plateView.perSide, ...plateView.pairs].map((c) => c.plate);
      const outside = shownPlates.filter((p) => !activeSetup.plates.includes(p));
      if (outside.length) {
        fail(`${tag}: the plate sheet showed plates outside the active profile: ${outside.join(', ')}`);
      }
      // Split the kit line rather than grabbing every number: an owned-pairs
      // suffix ("20 ×0") would otherwise be read as a plate denomination.
      const kitPlates = plateView.plates
        .replace(/^Plates:\s*/, '')
        .split(' · ')
        .map((part) => Number.parseFloat(part))
        .filter((n) => Number.isFinite(n));
      if (!activeSetup.plates.every((p) => kitPlates.includes(p)) || kitPlates.some((p) => !activeSetup.plates.includes(p))) {
        fail(`${tag}: read-only plate list does not match the active profile (${plateView.plates})`);
      }
      if (!plateView.bar.includes(String(activeSetup.bar))) {
        fail(`${tag}: read-only bar line does not name the active bar (${plateView.bar})`);
      }

      await page.fill('#plateTarget', '100');
      await page.waitForTimeout(150);
      plateView = await readPlateSheet(page);
      if (!/^25 \+ 15$/.test(plateView.headline)) {
        fail(`${tag}: 100 kg should read 25 + 15 (got "${plateView.headline}")`);
      }
      if (plateView.useDisabled) {
        fail(`${tag}: a blank weighted barbell row should allow Use this weight (${plateView.reason})`);
      }

      // A total the sheet itself declares unbuildable must not be writable.
      await page.fill('#plateTarget', '101');
      await page.waitForTimeout(400);
      plateView = await readPlateSheet(page);
      if (!/1 kg short/.test(plateView.shortfall)) {
        fail(`${tag}: 101 kg should state a 1 kg total shortfall (got "${plateView.shortfall}")`);
      }
      if (!/Closest you can build: 100 kg/.test(plateView.shortfall)) {
        fail(`${tag}: 101 kg should name 100 kg as the closest buildable total (got "${plateView.shortfall}")`);
      }
      if (!/1 kg short/.test(plateView.headline)) {
        fail(`${tag}: the 101 kg headline hid the shortfall (got "${plateView.headline}")`);
      }
      if (!plateView.useDisabled || !/1 kg short — closest 100 kg/.test(plateView.reason)) {
        fail(`${tag}: 101 kg left Use this weight enabled or unexplained (${JSON.stringify({ disabled: plateView.useDisabled, reason: plateView.reason })})`);
      }
      const storedAt101 = await storedSetAt(page, 'Incline Barbell Press', 2);
      if (String(storedAt101?.w ?? '') !== String(storedBeforePlate?.w ?? '')
        || String(storedAt101?.w ?? '') === '101') {
        fail(`${tag}: an unbuildable 101 kg target changed the stored weight (${JSON.stringify({ before: storedBeforePlate, after: storedAt101 })})`);
      }

      if (width === 390 && theme === 'light') {
        const warning = await page.evaluate(() => {
          const node = document.getElementById('plateSheetShortfall');
          if (!node || node.hidden) return null;
          const parse = (value) => {
            const match = String(value || '').match(/rgba?\(([^)]+)\)/);
            if (!match) return null;
            const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
            if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
            return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] == null ? 1 : parts[3] };
          };
          const channel = (v) => {
            const n = v / 255;
            return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
          };
          const luminance = (color) => 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
          const foreground = parse(getComputedStyle(node).color) || { r: 0, g: 0, b: 0, a: 1 };
          let background = { r: 255, g: 255, b: 255, a: 1 };
          let cursor = node.parentElement;
          while (cursor) {
            const candidate = parse(getComputedStyle(cursor).backgroundColor);
            if (candidate && candidate.a >= 0.95) { background = candidate; break; }
            cursor = cursor.parentElement;
          }
          const fg = luminance(foreground);
          const bg = luminance(background);
          const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
          return {
            ratio: Number(ratio.toFixed(2)),
            color: getComputedStyle(node).color,
            background: `rgb(${background.r}, ${background.g}, ${background.b})`,
            isWarn: node.classList.contains('is-warn'),
          };
        });
        console.log(`${tag} plate-warning-contrast:`, JSON.stringify(warning));
        if (!warning?.isWarn) fail(`${tag}: the shortfall note is not marked as a warning to measure`);
        if (!warning || warning.ratio < 4.5) {
          fail(`${tag}: light-theme shortfall contrast is ${warning?.ratio}:1 (${warning?.color} on ${warning?.background})`);
        }
      }

      await page.fill('#plateTarget', '15');
      await page.waitForTimeout(150);
      plateView = await readPlateSheet(page);
      if (!/under the bar/.test(plateView.headline) || !/5 kg below the 20 kg bar/.test(plateView.belowBar)) {
        fail(`${tag}: 15 kg should read as below the bar (${JSON.stringify({ headline: plateView.headline, belowBar: plateView.belowBar })})`);
      }
      if (!plateView.useDisabled || !plateView.reason) {
        fail(`${tag}: a below-bar target left Use this weight enabled with no reason (${plateView.reason})`);
      }
      if (width === 320 && plateView.overflow > 1) {
        fail(`${tag}: the plate sheet overflows horizontally by ${plateView.overflow}px`);
      }

      // Escape closes only the calculator — the set sheet is the parent layer.
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      const backToSet = await page.evaluate(() => ({
        plate: !!document.getElementById('plateSheet')?.classList.contains('active'),
        set: !!document.getElementById('setSheet')?.classList.contains('active'),
      }));
      if (backToSet.plate || !backToSet.set) {
        fail(`${tag}: Escape did not return to the set sheet (${JSON.stringify(backToSet)})`);
      }

      // Use this weight writes through the row input and persists.
      await page.click('#setSheet [data-action="set-sheet-plates"]');
      await page.waitForSelector('#plateSheet.active');
      await page.fill('#plateTarget', '100');
      await page.waitForTimeout(150);
      await page.click('#plateUseWeight');
      await page.waitForTimeout(700);
      const applied = await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return {
          row: String(document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="2"] .input-weight-node')?.value || ''),
          stored: state.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press']?.[2] || null,
          plateOpen: !!document.getElementById('plateSheet')?.classList.contains('active'),
          setOpen: !!document.getElementById('setSheet')?.classList.contains('active'),
        };
      });
      console.log(`${tag} plate-apply:`, JSON.stringify(applied));
      if (applied.row !== '100') fail(`${tag}: Use this weight did not write the row (got "${applied.row}")`);
      if (String(applied.stored?.w) !== '100') {
        fail(`${tag}: Use this weight did not persist (${JSON.stringify(applied.stored)})`);
      }
      if (applied.stored?.c) fail(`${tag}: Use this weight completed the set`);
      if (applied.plateOpen || applied.setOpen) fail(`${tag}: Use this weight did not close both sheets`);

      // Browsing a target without applying never rewrites the stored weight.
      await page.click(`${plateRow} .set-num-lbl`);
      await page.waitForSelector('#setSheet.active');
      await page.click('#setSheet [data-action="set-sheet-plates"]');
      await page.waitForSelector('#plateSheet.active');
      await page.fill('#plateTarget', '80');
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(350);
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(500);
      const untouched = await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return {
          stored: String(state.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press']?.[2]?.w ?? ''),
          row: String(document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="2"] .input-weight-node')?.value || ''),
        };
      });
      if (untouched.stored !== '100' || untouched.row !== '100') {
        fail(`${tag}: a target-only open/close rewrote the row weight (${JSON.stringify(untouched)})`);
      }
    }

    // ---- WLC-05: inline effort cell + compact picker + set-options summary --
    // 412/dark is the standard cockpit; 320/dark is the narrowest width, where
    // the six-cell row must fit or stack without horizontal overflow.
    if ((width === 412 || width === 320) && theme === 'dark') {
      const effortRow = '.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"]';
      const rowEffort = await page.evaluate((selector) => {
        const row = document.querySelector(selector);
        const button = row?.querySelector('.set-effort-btn');
        const rect = button?.getBoundingClientRect();
        return {
          exists: !!button,
          text: button?.textContent?.trim() || '',
          aria: button?.getAttribute('aria-label') || '',
          width: Math.round(rect?.width || 0),
          height: Math.round(rect?.height || 0),
          header: [...document.querySelectorAll('.cockpit-exercise:not(.collapsed) .set-rows-head .srh-lbl')]
            .map((label) => label.textContent.trim()),
          rowOverflow: row ? row.scrollWidth - row.clientWidth : 0,
        };
      }, effortRow);
      console.log(`${tag} inline-effort:`, JSON.stringify(rowEffort));
      if (!rowEffort.exists) fail(`${tag}: the inline effort cell is missing when effort tracking defaults to RIR`);
      if (rowEffort.header.join('|') !== 'Set|Prev|Weight|Reps|RIR|Done') {
        fail(`${tag}: RIR header is wrong (${rowEffort.header.join('|')})`);
      }
      if (rowEffort.aria !== 'Set 1 effort: not rated. Rate effort' || rowEffort.text !== '—') {
        fail(`${tag}: unrated effort cell is wrong (${rowEffort.text} / ${rowEffort.aria})`);
      }
      if (rowEffort.width < 44 || rowEffort.height < 44) fail(`${tag}: inline effort target is below 44px`);
      if (rowEffort.rowOverflow > 0) fail(`${tag}: effort row overflows by ${rowEffort.rowOverflow}px`);

      await page.click(`${effortRow} .set-effort-btn`);
      await page.waitForSelector('#effortPicker.active');
      await page.waitForTimeout(320);
      const picker = await page.evaluate(() => {
        const root = document.getElementById('effortPicker');
        const group = document.getElementById('effortPickerScale');
        const buttons = [...group.querySelectorAll('button')];
        const rects = buttons.map((b) => b.getBoundingClientRect());
        return {
          title: document.getElementById('effortPickerTitle')?.textContent?.trim() || '',
          sub: document.getElementById('effortPickerSub')?.textContent?.trim() || '',
          labels: buttons.map((b) => b.textContent.trim()).join('|'),
          count: buttons.length,
          columns: getComputedStyle(group).gridTemplateColumns.split(/\s+/).filter(Boolean).length,
          rows: [...new Set(rects.map((r) => Math.round(r.top)))].length,
          groupOverflow: group.scrollWidth - group.clientWidth,
          sheetOverflow: root.scrollWidth - root.clientWidth,
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          minWidth: Math.round(Math.min(...rects.map((r) => r.width))),
          minHeight: Math.round(Math.min(...rects.map((r) => r.height))),
          aria: group.querySelector('[data-rir="1.5"]')?.getAttribute('aria-label') || '',
          failure: document.getElementById('effortPickerFailure')?.getAttribute('aria-pressed') || '',
          clearDisabled: !!document.getElementById('effortPickerClear')?.disabled,
        };
      });
      console.log(`${tag} effort-picker:`, JSON.stringify(picker));
      if (picker.title !== 'Reps left in set 1') fail(`${tag}: picker title is "${picker.title}"`);
      if (!/^Incline Barbell Press · /.test(picker.sub)) fail(`${tag}: picker lost lift context ("${picker.sub}")`);
      if (picker.count !== 9 || picker.labels !== '0|½|1|1½|2|2½|3|3½|4+') {
        fail(`${tag}: effort scale labels are wrong (${picker.labels})`);
      }
      if (picker.columns !== 5 || picker.rows !== 2) fail(`${tag}: effort scale geometry is wrong`);
      if (picker.groupOverflow > 1 || picker.sheetOverflow > 1 || picker.pageOverflow > 1) {
        fail(`${tag}: effort picker overflows (${JSON.stringify(picker)})`);
      }
      if (picker.minHeight < 44 || picker.minWidth < 44) fail(`${tag}: effort option is below 44px`);
      if (picker.aria !== '1.5 reps in reserve') fail(`${tag}: 1½ option is named "${picker.aria}"`);
      if (picker.failure !== 'false' || !picker.clearDisabled) fail(`${tag}: initial Failure/Clear state is wrong`);

      // Picker closes, returns focus to the inline cell, and updates it in place.
      await page.click('#effortPickerScale [data-rir="1.5"]');
      await page.waitForTimeout(300);
      const rated = await page.evaluate((selector) => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const set = state.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press']?.[0] || null;
        const row = document.querySelector(selector);
        const cell = row?.querySelector('.set-effort-btn');
        return {
          active: document.getElementById('effortPicker')?.classList.contains('active'),
          cell: cell?.textContent?.trim() || '',
          aria: cell?.getAttribute('aria-label') || '',
          tone: cell?.className || '',
          rowRir: row?.getAttribute('data-rir') || '',
          focusedClass: document.activeElement?.className || '',
          rir: set?.rir,
          rpe: set?.rpe,
        };
      }, effortRow);
      console.log(`${tag} effort-rated:`, JSON.stringify(rated));
      if (rated.active) fail(`${tag}: choosing effort left the picker open`);
      if (rated.cell !== '1½' || rated.aria !== 'Set 1 effort: 1.5 reps in reserve. Edit effort') {
        fail(`${tag}: inline cell did not update (${rated.cell} / ${rated.aria})`);
      }
      if (!/effort-tone-neutral/.test(rated.tone) || rated.rowRir !== '1.5') {
        fail(`${tag}: inline cell tone/mirror is wrong (${rated.tone} / ${rated.rowRir})`);
      }
      if (!/set-effort-btn/.test(rated.focusedClass)) fail(`${tag}: focus did not return to the effort cell (${rated.focusedClass})`);
      if (rated.rir !== 1.5 || rated.rpe !== 8.5) {
        fail(`${tag}: 1½ stored ${JSON.stringify({ rir: rated.rir, rpe: rated.rpe })}`);
      }

      // Set options keeps a secondary summary + Edit effort row over the same picker.
      await page.click(`${effortRow} .set-num-lbl`);
      await page.waitForSelector('#setSheet.active');
      await page.waitForTimeout(350);
      const summary = await page.evaluate(() => ({
        text: document.getElementById('setSheetEffortSummary')?.textContent?.trim() || '',
        edit: document.getElementById('setSheetEditEffort')?.textContent?.trim() || '',
        editVisible: (document.getElementById('setSheetEditEffort')?.getBoundingClientRect().height || 0) >= 44,
        fullGridGone: !document.getElementById('setSheetRir'),
      }));
      console.log(`${tag} set-options-effort:`, JSON.stringify(summary));
      if (summary.text !== 'RIR 1.5' || summary.edit !== 'Edit effort' || !summary.editVisible || !summary.fullGridGone) {
        fail(`${tag}: set options effort summary is wrong (${JSON.stringify(summary)})`);
      }
      await page.click('#setSheetEditEffort');
      await page.waitForSelector('#effortPicker.active');
      await page.waitForTimeout(320);
      const selected = await page.evaluate(() => [...document.querySelectorAll('#effortPickerScale [aria-pressed="true"]')]
        .map((b) => b.getAttribute('data-rir')));
      if (selected.length !== 1 || selected[0] !== '1.5') {
        fail(`${tag}: picker did not select stored RIR 1.5 (${JSON.stringify(selected)})`);
      }
      // Choosing the active value is idempotent in the picker (clear is its own action).
      await page.click('#effortPickerScale [data-rir="1.5"]');
      await page.waitForTimeout(280);
      const afterSame = await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const set = state.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press']?.[0] || null;
        return { rir: set?.rir, summary: document.getElementById('setSheetEffortSummary')?.textContent?.trim() || '', focused: document.activeElement?.id || '' };
      });
      console.log(`${tag} effort-same-value:`, JSON.stringify(afterSame));
      if (afterSame.rir !== 1.5 || afterSame.summary !== 'RIR 1.5') fail(`${tag}: re-picking the active value cleared it (${JSON.stringify(afterSame)})`);
      if (afterSame.focused !== 'setSheetEditEffort') fail(`${tag}: focus did not return to Edit effort (${afterSame.focused})`);

      await page.click('#setSheetEditEffort');
      await page.waitForSelector('#effortPicker.active');
      await page.waitForTimeout(250);
      const clearEnabled = await page.evaluate(() => !document.getElementById('effortPickerClear')?.disabled);
      if (!clearEnabled) fail(`${tag}: Clear was disabled for a rated set`);
      await page.click('#effortPickerClear');
      await page.waitForTimeout(280);
      const cleared = await page.evaluate((selector) => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const set = state.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press']?.[0] || null;
        const cell = document.querySelector(selector)?.querySelector('.set-effort-btn');
        return {
          rir: set?.rir,
          rpe: set?.rpe,
          cell: cell?.textContent?.trim() || '',
          summary: document.getElementById('setSheetEffortSummary')?.textContent?.trim() || '',
        };
      }, effortRow);
      console.log(`${tag} effort-cleared:`, JSON.stringify(cleared));
      if (cleared.rir != null || cleared.rpe != null || cleared.cell !== '—' || cleared.summary !== 'Not rated') {
        fail(`${tag}: clearing effort did not leave an unrated set (${JSON.stringify(cleared)})`);
      }

      // A legacy/imported set may carry only `rpe`. The picker must show the
      // equivalent half-step RIR active, not no selection and not 0.
      if (width === 320) {
        await page.evaluate(() => {
          const key = 'hybrid_engine_v2_state';
          const state = JSON.parse(localStorage.getItem(key) || '{}');
          const set = state.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press']?.[0];
          if (set) {
            delete set.rir;
            set.rpe = 8;
          }
          localStorage.setItem(key, JSON.stringify(state));
        });
        await reloadHome(page);
        await enterCockpit(page);
        await page.click(`${effortRow} .set-num-lbl`);
        await page.waitForSelector('#setSheet.active');
        await page.waitForTimeout(350);
        const legacySummary = await page.evaluate(() => document.getElementById('setSheetEffortSummary')?.textContent?.trim() || '');
        if (legacySummary !== 'RIR 2') fail(`${tag}: legacy RPE-only set summary is "${legacySummary}"`);
        await page.click('#setSheetEditEffort');
        await page.waitForSelector('#effortPicker.active');
        await page.waitForTimeout(280);
        const legacy = await page.evaluate(() => ({
          active: [...document.querySelectorAll('#effortPickerScale [data-rir].is-active')]
            .map((b) => b.getAttribute('data-rir')),
          pressed: [...document.querySelectorAll('#effortPickerScale button[aria-pressed="true"]')]
            .map((b) => b.getAttribute('data-rir')),
        }));
        console.log(`${tag} legacy-rpe-active:`, JSON.stringify(legacy));
        if (legacy.active.length !== 1 || legacy.active[0] !== '2') {
          fail(`${tag}: a legacy RPE-only set did not show RIR 2 active (${JSON.stringify(legacy.active)})`);
        }
        if (legacy.pressed.length !== 1 || legacy.pressed[0] !== '2') {
          fail(`${tag}: aria-pressed did not name RIR 2 for a legacy RPE-only set (${JSON.stringify(legacy.pressed)})`);
        }
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(250);
    }

    if (width === 412 && theme === 'dark') {
      await page.click('.cockpit-exercise:not(.collapsed) .btn-ex-config');
      await page.waitForSelector('.exercise-config');
      await page.click('.exercise-config [data-rest="off"]');
      await page.click('.exercise-config [data-warmup="off"]');
      await page.click('.exercise-config [data-load-mode="banded"]');
      await page.fill('#exerciseConfigNote', 'Belt on');
      await page.click('.exercise-config [data-cm="ok"]');
      await page.waitForTimeout(350);
      const cfg = await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const prefs = Object.values(s.settings?.exercisePrefs || {});
        return {
          note: prefs.map((p) => p.note).find(Boolean) || '',
          warmup: prefs.map((p) => p.warmup).find(Boolean) || '',
          rest: s.settings?.restOverrides?.['Incline Barbell Press'],
          loadMode: Object.values(s.settings?.exercisePrefs || {}).map((p) => p.loadMode).find(Boolean) || '',
          cardNote: document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-ex-note')?.textContent?.trim() || '',
          blankLoad: document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"]')?.getAttribute('data-load-label') || '',
          blankWeight: document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .input-weight-node')?.value || '',
        };
      });
      if (cfg.note !== 'Belt on') fail(`${tag}: exercise note did not persist (${JSON.stringify(cfg)})`);
      if (cfg.warmup !== 'off') fail(`${tag}: exercise warm-up mode did not persist (${JSON.stringify(cfg)})`);
      if (cfg.rest !== 0) fail(`${tag}: exercise no-timer rest did not persist (${JSON.stringify(cfg)})`);
      if (cfg.loadMode !== 'banded') fail(`${tag}: exercise load default did not persist (${JSON.stringify(cfg)})`);
      if (cfg.blankLoad !== 'M') fail(`${tag}: a blank row ignored the Band load default (${JSON.stringify(cfg)})`);
      if (String(cfg.blankWeight) !== '20') fail(`${tag}: a Band row did not show the band load (${JSON.stringify(cfg)})`);
      if (!/Belt on/.test(cfg.cardNote)) fail(`${tag}: exercise note did not render on the card`);
    }

    const comparison = await page.evaluate(() => {
      const cmp = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row .set-cmp');
      return cmp ? { text: cmp.textContent, cls: cmp.className } : null;
    });
    if (!comparison || !/set-cmp--up/.test(comparison.cls)) {
      fail(`${tag}: a completed set did not show its comparison against last time (${JSON.stringify(comparison)})`);
    }

    // ---- exercise rest and per-set note (one viewport is enough) ------------
    // The rest choice is remembered on the EXERCISE (every set and the next
    // session use it); the note stays per set.
    if (width === 412 && theme === 'dark') {
      await page.click('.cockpit-exercise:not(.collapsed) .cockpit-set-row .set-num-lbl');
      await page.waitForSelector('#setSheet.active');
      await page.click('#setSheet [data-action="set-sheet-custom-rest"]');
      await page.waitForSelector('.cmodal__input');
      await page.fill('.cmodal__input', '75');
      await page.click('.cmodal__btn--ok');
      await page.waitForTimeout(350);
      const restLabel = await page.locator('.cockpit-exercise:not(.collapsed) .cockpit-set-row').first().getAttribute('data-rest-label');
      if (!/1:15/.test(restLabel || '')) fail(`${tag}: exercise rest did not render 1:15 (got "${restLabel}")`);

      await page.click('#setSheet [data-action="set-sheet-note"]');
      await page.waitForSelector('.cmodal__input');
      await page.fill('.cmodal__input', 'Belt on, paused');
      await page.click('.cmodal__btn--ok');
      await page.waitForTimeout(350);
      const note = await page.locator('.cockpit-exercise:not(.collapsed) .cockpit-set-row .set-note').first().textContent();
      if (!/Belt on, paused/.test(note || '')) fail(`${tag}: per-set note did not render (got "${note}")`);
      const noteState = await page.locator('#setSheetNoteState').textContent();
      if (!/✓/.test(noteState || '')) fail(`${tag}: the sheet did not mark the stored note (got "${noteState}")`);
      const storedMeta = await storedFirstSet(page, 'Incline Barbell Press');
      const restOverride = await storedRestOverride(page, 'Incline Barbell Press');
      if (Number(restOverride) !== 75) {
        fail(`${tag}: exercise rest did not persist on the lift (got ${JSON.stringify(restOverride)})`);
      }
      if (storedMeta?.restSec != null) {
        fail(`${tag}: the row still pins its own restSec (${storedMeta.restSec}); rest belongs to the exercise`);
      }
      if (storedMeta?.note !== 'Belt on, paused') {
        fail(`${tag}: per-set note did not persist: ${JSON.stringify({ note: storedMeta?.note })}`);
      }
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(250);
    }

    // ---- timed hold and carry shapes (one viewport is enough) --------------
    if (width === 412 && theme === 'dark') {
      const row2 = '.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"]';
      const shape = async (mode) => {
        await page.click(`${row2} .set-num-lbl`);
        await page.waitForSelector('#setSheet.active');
        await page.click(`#setSheet [data-action="set-sheet-mode"][data-mode="${mode}"]`);
        await page.waitForTimeout(350);
        await page.click('#setSheet .sheet-close-btn');
        await page.waitForTimeout(250);
      };

      await shape('time');
      if (!(await page.locator(`${row2} .input-time-node`).count())) fail(`${tag}: choosing Time did not render a time field`);
      await page.fill(`${row2} .input-weight-node`, '40');
      await page.fill(`${row2} .input-time-node`, '1:30');
      await page.click(`${row2} .gym-check`);
      await page.waitForTimeout(400);
      const hold = await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return (s.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press'] || [])[1] || null;
      });
      if (hold?.mode !== 'time' || Number(hold?.sec) !== 90 || hold?.r) {
        fail(`${tag}: timed hold did not persist as sec=90 (${JSON.stringify(hold)})`);
      }

      // Un-tick the hold before reshaping the same row: the checkbox toggles,
      // so leaving it checked would turn the next click into a removal.
      await page.click(`${row2} .gym-check`);
      await page.waitForTimeout(200);
      await shape('distance');
      if (!(await page.locator(`${row2} .input-dist-node`).count())) fail(`${tag}: choosing Distance did not render a distance field`);
      await page.fill(`${row2} .input-weight-node`, '40');
      await page.fill(`${row2} .input-dist-node`, '20');
      await page.click(`${row2} .gym-check`);
      await page.waitForTimeout(400);
      const carry = await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return (s.weeks?.['1']?.lifts?.thu?.['Incline Barbell Press'] || [])[1] || null;
      });
      console.log(`${tag} set-shapes:`, JSON.stringify({ hold: hold && { mode: hold.mode, sec: hold.sec }, carry: carry && { mode: carry.mode, dist: carry.dist } }));
      if (carry?.mode !== 'distance' || Number(carry?.dist) !== 20) {
        fail(`${tag}: carry did not persist as dist=20 (${JSON.stringify(carry)})`);
      }
    }

    // ---- private reference link: real anchor, safe URL only, persists ------
    // The link is free text the athlete stores per exercise. It must render as
    // a real anchor (never markup), keep a 44px target and refuse every
    // non-http(s) scheme without overwriting the good link already stored.
    // Runs in BOTH themes: the light card is where cyan text used to fail.
    if ((width === 390 && theme === 'light') || (width === 412 && theme === 'dark')) {
      const openConfig = async () => {
        await page.click('.cockpit-exercise:not(.collapsed) .btn-ex-config');
        await page.waitForSelector('.exercise-config');
      };
      await openConfig();
      await page.fill('#exerciseConfigLink', 'https://www.youtube.com/watch?v=abc123');
      if (await page.locator('#exerciseConfigLinkError').isVisible()) {
        fail(`${tag}: a valid reference link showed an inline error`);
      }
      await page.click('.exercise-config [data-cm="ok"]');
      await page.waitForTimeout(350);
      const anchor = await page.evaluate(() => {
        const a = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-ex-link');
        if (!a) return null;
        const rect = a.getBoundingClientRect();
        const parse = (value) => {
          const match = String(value || '').match(/rgba?\(([^)]+)\)/);
          if (!match) return null;
          const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
          if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
          return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] == null ? 1 : parts[3] };
        };
        const channel = (v) => {
          const n = v / 255;
          return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
        };
        const luminance = (color) => 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
        const foreground = parse(getComputedStyle(a).color) || { r: 0, g: 0, b: 0 };
        let background = { r: 255, g: 255, b: 255, a: 1 };
        let node = a.parentElement;
        while (node) {
          const candidate = parse(getComputedStyle(node).backgroundColor);
          if (candidate && candidate.a >= 0.95) { background = candidate; break; }
          node = node.parentElement;
        }
        const fgLum = luminance(foreground);
        const bgLum = luminance(background);
        const ratio = (Math.max(fgLum, bgLum) + 0.05) / (Math.min(fgLum, bgLum) + 0.05);
        return {
          isAnchor: a.tagName === 'A',
          href: a.getAttribute('href'),
          target: a.getAttribute('target'),
          rel: a.getAttribute('rel'),
          label: a.textContent.trim(),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          color: getComputedStyle(a).color,
          background: `rgb(${background.r}, ${background.g}, ${background.b})`,
          contrast: Number(ratio.toFixed(2)),
          theme: document.documentElement.getAttribute('data-theme') || '',
        };
      });
      console.log(`${tag} reference-link:`, JSON.stringify(anchor));
      if (!anchor?.isAnchor) fail(`${tag}: a saved reference link did not render as an anchor on the card`);
      if (anchor?.href !== 'https://www.youtube.com/watch?v=abc123') {
        fail(`${tag}: reference link href is not the saved URL (${anchor?.href})`);
      }
      if (anchor?.target !== '_blank' || !/noopener/.test(anchor?.rel || '') || !/noreferrer/.test(anchor?.rel || '')) {
        fail(`${tag}: reference link is missing target/rel protection (${anchor?.target} / ${anchor?.rel})`);
      }
      if (!/Watch on YouTube/.test(anchor?.label || '')) {
        fail(`${tag}: reference link label did not name YouTube (${anchor?.label})`);
      }
      if ((anchor?.height || 0) < 44) {
        fail(`${tag}: reference link is ${anchor?.width}×${anchor?.height}, below the 44px touch target`);
      }
      if (anchor?.theme !== theme) {
        fail(`${tag}: reference link rendered in the wrong theme (${anchor?.theme || 'unset'})`);
      }
      if ((anchor?.contrast || 0) < 4.5) {
        fail(`${tag}: reference link contrast is ${anchor?.contrast}:1 (${anchor?.color} on ${anchor?.background})`);
      }

      await openConfig();
      await page.fill('#exerciseConfigLink', 'javascript:alert(1)');
      if (!(await page.locator('#exerciseConfigLinkError').isVisible())) {
        fail(`${tag}: javascript: produced no inline error`);
      }
      await page.click('.exercise-config [data-cm="ok"]');
      await page.waitForTimeout(300);
      if (!(await page.locator('.exercise-config').count())) {
        fail(`${tag}: an unsafe reference link closed the sheet as if it had saved`);
      }
      const afterReject = await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return Object.values(s.settings?.exercisePrefs || {}).map((p) => p.link).find(Boolean) || '';
      });
      if (afterReject !== 'https://www.youtube.com/watch?v=abc123') {
        fail(`${tag}: an unsafe link overwrote the stored link (${afterReject})`);
      }
      await page.click('.exercise-config [data-cm="cancel"]');
      await page.waitForTimeout(250);

      await reloadHome(page);
      await enterCockpit(page);
      const persisted = await page.evaluate(() => {
        const a = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-ex-link');
        const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return {
          link: a ? { href: a.getAttribute('href'), rel: a.getAttribute('rel') } : null,
          prefs: s.settings?.exercisePrefs || null,
        };
      });
      if (persisted?.link?.href !== 'https://www.youtube.com/watch?v=abc123' || !/noopener/.test(persisted?.link?.rel || '')) {
        fail(`${tag}: reference link did not survive reload (${JSON.stringify(persisted)})`);
      }

      // Blank is a deliberate clear and must save without blocking.
      await openConfig();
      await page.fill('#exerciseConfigLink', '');
      await page.click('.exercise-config [data-cm="ok"]');
      await page.waitForTimeout(350);
      const cleared = await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return {
          anchor: !!document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-ex-link'),
          links: Object.values(s.settings?.exercisePrefs || {}).map((p) => p.link).filter(Boolean),
          sheetOpen: !!document.querySelector('.exercise-config'),
        };
      });
      if (cleared.sheetOpen || cleared.anchor || cleared.links.length) {
        fail(`${tag}: a blank reference link did not clear cleanly (${JSON.stringify(cleared)})`);
      }
    }

    // ---- a completed set corrected to 0 reps unticks itself -----------------
    {
      const corrected = await page.evaluate(() => {
        const input = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row.is-complete .input-reps-node');
        if (!input) return false;
        input.value = '0';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      });
      if (corrected) {
        await page.waitForTimeout(300);
        const afterInvalid = await page.evaluate(async () => {
          const row = document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row');
          const state = await import('./js/state.js');
          const byDay = state.appState.weeks?.['1']?.lifts || {};
          const anyTicked = Object.values(byDay).some((byLift) => Object.values(byLift)
            .some((sets) => Array.isArray(sets) && sets.some((set) => set?.c && String(set?.r) === '0')));
          return { ticked: row?.classList.contains('is-complete') || false, anyTicked };
        });
        console.log(`${tag} completed-edit:`, JSON.stringify(afterInvalid));
        if (afterInvalid.ticked || afterInvalid.anyTicked) {
          fail(`${tag}: a completed set edited to 0 reps stayed ticked`);
        }
      }
    }

    // ---- header captions + previous value ----------------------------------
    const header = await headerLayout(page);
    checkHeaderLayout(`${tag}/header`, header, { minimumWeight: width === 320 ? 100 : 40 });
    if (header) {
      // The 320 row is the stacked shape; 390/412 keep the single-line table.
      const stacked = !!header.areas && header.areas !== 'none';
      if (width === 320 && !stacked) {
        fail(`${tag}: the narrow row did not stack (areas: ${header.areas})`);
      }
      if (width !== 320 && stacked) {
        fail(`${tag}: the ${width}px row stacked at default text (areas: ${header.areas})`);
      }
    }

    // ---- layout -------------------------------------------------------------
    if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) {
      fail(`${tag}: page-level horizontal overflow`);
    }
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.cockpit-set-row')]
      .filter((r) => r.scrollWidth > r.clientWidth + 1).length);
    if (clipped) fail(`${tag}: ${clipped} set rows overflow their own width`);

    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- P4: typing a total answers "what goes on each side?" with hints OFF --
  // The persistent "Plate hints" setting stays the opt-in for every row. The
  // typed answer is the default, because the athlete asked the question by
  // typing. One line, so the two modes can never print it twice.
  for (const width of [320, 390]) {
    const tag = `${width}px/typed-plates`;
    const context = await createBrowserContext(browser, {
      viewport: { width, height: 900 }, timezoneId: TZ, colorScheme: 'dark',
    });
    const fixtureState = fixture('dark');
    fixtureState.settings.showPlateHints = false;
    await context.addInitScript(([k, v]) => localStorage.setItem(k, v),
      ['hybrid_engine_v2_state', JSON.stringify(fixtureState)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await enterCockpit(page);

    const firstRow = '.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"]';
    const readLine = (index = 0) => page.evaluate((setIndex) => {
      const line = document.querySelector(`.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="${setIndex}"] .set-plate-line`);
      if (!line) return null;
      const row = line.closest('.cockpit-set-row');
      const style = getComputedStyle(line);
      const box = line.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      return {
        hidden: line.hidden,
        text: (line.textContent || '').trim(),
        scrollWidth: line.scrollWidth,
        clientWidth: line.clientWidth,
        fontSize: parseFloat(style.fontSize) || 0,
        whiteSpace: style.whiteSpace,
        overflowWrap: style.overflowWrap || style.wordWrap,
        left: box.left,
        right: box.right,
        rowLeft: rowBox.left,
        rowRight: rowBox.right,
        rowOverflow: row.scrollWidth - row.clientWidth,
      };
    }, index);

    // An untouched row with the setting off prints nothing.
    const idle = await readLine();
    if (!idle?.hidden) fail(`${tag}: the plate line decorated an untouched row with hints off`);

    // Invalid numbers are refused by the tick and must not become the next
    // set's grey suggestion either.
    await page.fill(`${firstRow} .input-weight-node`, '-50');
    await page.fill(`${firstRow} .input-reps-node`, '0');
    const invalidGhost = await page.evaluate(() => ({
      weight: document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .input-weight-node')?.placeholder || '',
      reps: document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .input-reps-node')?.placeholder || '',
    }));
    if (invalidGhost.weight === '-50' || invalidGhost.reps === '0') {
      fail(`${tag}: invalid input leaked into the next set suggestion (${JSON.stringify(invalidGhost)})`);
    }
    await page.fill(`${firstRow} .input-weight-node`, '');
    await page.fill(`${firstRow} .input-reps-node`, '');

    // Typing a total answers with its own build, at the field.
    await page.fill(`${firstRow} .input-weight-node`, '100');
    await page.waitForTimeout(150);
    const typed = await readLine();
    console.log(`${tag} typed:`, JSON.stringify(typed));
    if (!typed || typed.hidden) fail(`${tag}: a typed 100kg total showed no per-side build`);
    if (typed?.text !== '25 + 15 / side') fail(`${tag}: typed 100kg read "${typed?.text}"`);
    if (typed && typed.scrollWidth > typed.clientWidth + 1) {
      fail(`${tag}: the plate line clips horizontally (${typed.scrollWidth} > ${typed.clientWidth})`);
    }
    if (typed && typed.fontSize < 12) fail(`${tag}: the plate line is ${typed.fontSize}px, below the 12px floor`);
    if (typed && typed.whiteSpace === 'nowrap') fail(`${tag}: the plate line cannot wrap`);
    if (typed && typed.rowOverflow > 0) fail(`${tag}: the plate line makes its row overflow by ${typed.rowOverflow}px`);
    if (typed && (typed.left < typed.rowLeft - 1 || typed.right > typed.rowRight + 1)) {
      fail(`${tag}: the plate line escapes its row (${typed.left}–${typed.right} vs ${typed.rowLeft}–${typed.rowRight})`);
    }

    // Moving within the same row (weight → reps) keeps the answer; the set is
    // not ticked yet, so it is still the set being entered.
    await page.fill(`${firstRow} .input-reps-node`, '5');
    const afterReps = await readLine();
    if (!afterReps || afterReps.hidden || !/25 \+ 15/.test(afterReps.text)) {
      fail(`${tag}: moving to reps hid the per-side build for the set being entered`);
    }

    // The NEXT row's ghost (the load just entered) answers on focus, before it
    // is typed. No setting, no tick — a focused field is a question.
    await page.click(`.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .input-weight-node`);
    await page.waitForTimeout(150);
    const ghost = await readLine(1);
    console.log(`${tag} ghost:`, JSON.stringify(ghost));
    const ghostWeight = await page.evaluate(() =>
      document.querySelector('.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="1"] .input-weight-node')?.placeholder || '');
    if (Number(ghostWeight) > 0 && (!ghost || ghost.hidden || !/\/ side/.test(ghost.text))) {
      fail(`${tag}: focusing a ghost target (${ghostWeight}) did not answer with its build`);
    }

    // Ticking is history: with the persistent setting off, the line clears.
    await page.click(`${firstRow} .gym-check`);
    await page.waitForTimeout(350);
    const ticked = await readLine();
    if (!ticked?.hidden) fail(`${tag}: a ticked set kept its plate line with hints off`);

    // A non-barbell lift never borrows bar math (the DB press is on the day).
    const dbLine = await page.evaluate(() => {
      const card = document.querySelector('.cockpit-exercise[data-liftname="Seated DB Shoulder Press"]');
      if (!card) return null;
      const lines = [...card.querySelectorAll('.set-plate-line')];
      return { count: lines.length, shown: lines.filter((line) => !line.hidden).length };
    });
    if (!dbLine || dbLine.count === 0) {
      fail(`${tag}: the dumbbell row is missing, so the barbell-only rule was not exercised`);
    } else if (dbLine.shown > 0) {
      fail(`${tag}: a dumbbell lift showed a barbell plate build`);
    }

    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- 200% text: the data scales, the captions stay legible ---------------
  // The five-column header collided and the PREVIOUS value clipped at 200%.
  // The stacked shape must give every field room while the caption stays at
  // the 12px floor, and the values themselves must still scale.
  for (const width of [320, 390, 768]) {
    const tag = `${width}px/200%-text`;
    const context = await createBrowserContext(browser, {
      viewport: { width, height: 900 }, timezoneId: TZ, colorScheme: 'dark',
    });
    await context.addInitScript(([k, v]) => localStorage.setItem(k, v),
      ['hybrid_engine_v2_state', JSON.stringify(fixture('dark'))]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await enterCockpit(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(250);
    const firstRow = '.cockpit-exercise:not(.collapsed) .cockpit-set-row[data-set-index="0"]';
    await page.fill(`${firstRow} .input-weight-node`, '137.5');
    await page.fill(`${firstRow} .input-reps-node`, '8');
    await page.waitForTimeout(200);
    const layout = await headerLayout(page);
    console.log(`${tag}:`, JSON.stringify(layout));
    if (layout && layout.inputFont < 24) {
      fail(`${tag}: the value text did not scale (${layout.inputFont}px)`);
    }
    if (layout && (!layout.areas || layout.areas === 'none')) {
      fail(`${tag}: the row did not stack at 200% text (areas: ${layout.areas})`);
    }
    checkHeaderLayout(`${tag}/header`, layout, { expectCaptionPx: 12, minimumWeight: 100 });
    if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) {
      fail(`${tag}: page-level horizontal overflow`);
    }
    if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- WLC-04: unilateral / backoff hints must not break row alignment ----
  const unilateralFixture = (theme) => {
    const state = buildSyntheticAthleteState({ theme });
    const program = state.customPrograms[0];
    const lift = 'Bulgarian Split Squat';
    program.days.mon.lifts = [lift, ...program.days.mon.lifts.filter((name) => name !== lift)];
    program.prescriptions.mon[lift] = { sets: 3, reps: 10, restSec: 90 };
    state.weeks['5'].lifts.mon = {
      [lift]: [
        { w: '20', r: '10', c: false, basis: 'per-side' },
        { w: '20', r: '', c: false, basis: 'per-side' },
        { w: '', r: '', c: false, basis: 'per-side' },
      ],
      ...state.weeks['5'].lifts.mon,
    };
    state.weeks['5'].liftOrder.mon = [lift, ...(state.weeks['5'].liftOrder.mon || [])];
    return state;
  };
  for (const config of [
    { width: 320, theme: 'dark' },
    { width: 390, theme: 'dark' },
    { width: 390, theme: 'light' },
    { width: 412, theme: 'dark' },
    { width: 768, theme: 'dark' },
    { width: 390, theme: 'dark', zoom: true },
    { width: 320, theme: 'dark', zoom: true },
  ]) {
    const { width, theme, zoom = false } = config;
    const tag = `wlc-alignment/${width}px/${theme}${zoom ? '/200%' : ''}`;
    const context = await createBrowserContext(browser, {
      viewport: { width, height: 1000 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
    });
    const state = unilateralFixture(theme);
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await enterCockpit(page, { day: 'mon' });
      const start = page.locator('#startWorkoutBtn');
      if (await start.isVisible()) await start.click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const card = page.locator('.cockpit-exercise[data-liftname="Bulgarian Split Squat"]');
      if (!(await card.evaluate((node) => !node.classList.contains('collapsed')))) {
        await card.locator('.cockpit-header-clickzone').click();
        await page.waitForTimeout(200);
      }
      await page.waitForTimeout(150);
      const geometry = await card.locator('.cockpit-set-row').first().evaluate((row) => {
        const rect = (node) => {
          const r = node?.getBoundingClientRect();
          return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height } : null;
        };
        const weight = row.querySelector('.input-weight-node');
        const reps = row.querySelector('.input-reps-node');
        const check = row.querySelector('.gym-check');
        const number = row.querySelector('.set-num-lbl');
        const prev = row.querySelector('.set-prev-col');
        const detail = row.querySelector('.set-row-detail');
        const hint = row.querySelector('[data-per-side]');
        const header = row.closest('.cockpit-exercise')?.querySelector('.set-rows-head');
        const areas = header ? getComputedStyle(header).gridTemplateAreas : '';
        const style = { weight: rect(weight), reps: rect(reps), check: rect(check), number: rect(number), prev: rect(prev), detail: rect(detail), hint: rect(hint) };
        const center = (box) => (box ? box.top + box.height / 2 : null);
        return {
          stacked: !!areas && areas !== 'none',
          ...style,
          weightHeight: weight?.getBoundingClientRect().height || 0,
          repsHeight: reps?.getBoundingClientRect().height || 0,
          numberHeight: number?.getBoundingClientRect().height || 0,
          prevHeight: prev?.getBoundingClientRect().height || 0,
          checkHeight: check?.getBoundingClientRect().height || 0,
          weightCenter: center(style.weight),
          repsCenter: center(style.reps),
          checkCenter: center(style.check),
          numberCenter: center(style.number),
          prevCenter: center(style.prev),
          hintInsideEntry: !!hint?.closest('.set-entry'),
          hintAboveInputs: !!hint && hint.getBoundingClientRect().top < Math.max(style.weight.bottom, style.reps.bottom) - 0.5,
          rowOverflow: row.scrollWidth - row.clientWidth,
          deleteOverflow: (() => {
            const action = row.querySelector('.set-row-delete-action');
            return action ? action.scrollWidth - action.clientWidth : 0;
          })(),
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      console.log(`${tag}:`, JSON.stringify(geometry));
      if (!geometry.weight || !geometry.reps || !geometry.check) fail(`${tag}: missing unilateral controls`);
      if (Math.abs(geometry.weight.top - geometry.reps.top) > 0.75) {
        fail(`${tag}: weight and reps inputs are misaligned (${geometry.weight.top.toFixed(1)} vs ${geometry.reps.top.toFixed(1)})`);
      }
      if (Math.abs(geometry.weight.height - geometry.reps.height) > 0.75) fail(`${tag}: input heights differ`);
      if (Math.abs(geometry.numberCenter - geometry.prevCenter) > 1) fail(`${tag}: set number and previous cell centers differ`);
      if (!geometry.stacked && Math.abs(geometry.weightCenter - geometry.checkCenter) > 1.5) {
        fail(`${tag}: checkbox is not centred with the input line (${geometry.weightCenter.toFixed(1)} vs ${geometry.checkCenter.toFixed(1)})`);
      }
      if (Math.min(geometry.weightHeight, geometry.repsHeight, geometry.numberHeight, geometry.prevHeight, geometry.checkHeight) < 44) {
        fail(`${tag}: a row control is below the 44px target`);
      }
      if (geometry.hintInsideEntry) fail(`${tag}: the unilateral hint is still inside an input cell`);
      if (geometry.hintAboveInputs) fail(`${tag}: the unilateral hint overlaps the input line`);
      if (!geometry.detail) fail(`${tag}: missing row detail line`);
      if (geometry.rowOverflow > 0) fail(`${tag}: unilateral row overflows by ${geometry.rowOverflow}px`);
      if (geometry.deleteOverflow > 0) fail(`${tag}: unilateral Delete action clips its label by ${geometry.deleteOverflow}px`);
      if (geometry.pageOverflow > 1) fail(`${tag}: page overflow ${geometry.pageOverflow}px`);
      if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  // ---- WLC-10: unweighted bodyweight rows omit Weight, validate reps/time,
  // survive reload and keep added-resistance/assisted controls ---------------
  const wlcBodyweightFixture = (theme) => {
    const state = buildSyntheticAthleteState({ theme });
    const program = state.customPrograms[0];
    const names = ['Reverse Crunch', 'Plank', 'Pull-Up', 'Dip', 'Push-Up', 'Band Assisted Dip'];
    program.days.mon.lifts = [...names, ...program.days.mon.lifts.filter((name) => !names.includes(name))];
    program.prescriptions.mon['Reverse Crunch'] = { sets: 1, reps: 12, restSec: 0 };
    program.prescriptions.mon.Plank = { sets: 1, reps: '', restSec: 0 };
    program.prescriptions.mon['Pull-Up'] = { sets: 1, reps: 5, restSec: 0 };
    program.prescriptions.mon.Dip = { sets: 2, reps: 6, restSec: 0 };
    program.prescriptions.mon['Push-Up'] = { sets: 1, reps: 10, restSec: 0 };
    program.prescriptions.mon['Band Assisted Dip'] = { sets: 1, reps: 8, restSec: 0 };
    state.weeks['5'].lifts.mon = {
      'Reverse Crunch': [{ w: '', r: '', c: false }],
      Plank: [{ w: '', r: '', c: false, mode: 'time', sec: '' }],
      'Pull-Up': [{ w: '', r: '', c: false }],
      Dip: [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
      'Push-Up': [{ w: '', r: '', c: false }],
      'Band Assisted Dip': [{ w: '', r: '', c: false }],
      ...state.weeks['5'].lifts.mon,
    };
    state.weeks['5'].liftOrder.mon = [...names, ...(state.weeks['5'].liftOrder.mon || [])];
    return state;
  };
  for (const config of [
    { width: 320, theme: 'dark', zoom: true, full: true },
    { width: 320, theme: 'light', zoom: true, full: false },
    { width: 390, theme: 'dark', zoom: true, full: false },
    { width: 390, theme: 'light', zoom: false, full: true },
  ]) {
    const { width, theme, zoom, full = false } = config;
    const tag = `wlc10/${width}px/${theme}${zoom ? '/200%' : ''}`;
    const context = await createBrowserContext(browser, {
      viewport: { width, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
    });
    const state = wlcBodyweightFixture(theme);
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await enterCockpit(page, { day: 'mon' });
      const start = page.locator('#startWorkoutBtn');
      if (await start.isVisible()) await start.click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])');
      if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(150);
      const openCard = async (name) => {
        const card = page.locator(`.cockpit-exercise[data-liftname="${name}"]`);
        if (!(await card.count())) return card;
        if (await card.evaluate((node) => node.classList.contains('collapsed'))) {
          await card.locator('.cockpit-header-clickzone').click();
          await page.waitForTimeout(180);
        }
        return card;
      };
      const pageOverflowAtStart = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (pageOverflowAtStart > 1) fail(`${tag}: page overflow ${pageOverflowAtStart}px`);
      const checkCardLayout = async (card, name) => {
        const info = await card.evaluate((node) => {
          const head = node.querySelector('.set-rows-head');
          const labels = [...(head?.querySelectorAll('.srh-lbl') || [])].map((label) => label.textContent.trim());
          const rows = [...node.querySelectorAll('.cockpit-set-row')];
          const controls = [...node.querySelectorAll('.input-set-value-node, .set-effort-btn, .gym-check, .set-num-lbl')]
            .map((control) => ({ w: control.getBoundingClientRect().width, h: control.getBoundingClientRect().height }));
          return {
            labels,
            weightInputs: node.querySelectorAll('.input-weight-node').length,
            noWeightRows: node.querySelectorAll('.set-row--no-weight').length,
            rows: rows.length,
            rowOverflow: rows.reduce((max, row) => Math.max(max, row.scrollWidth - row.clientWidth), 0),
            labelOverflow: [...(head?.querySelectorAll('.srh-lbl') || [])].some((label) => label.scrollWidth > label.clientWidth + 1),
            controls,
          };
        });
        console.log(`${tag} ${name} layout:`, JSON.stringify(info));
        const assistedRow = name === 'Band Assisted Dip';
        if (info.weightInputs !== 0 || (!assistedRow && info.noWeightRows !== info.rows)) {
          fail(`${tag}: ${name} did not omit the Weight field for unweighted rows (${JSON.stringify(info)})`);
        }
        if (assistedRow && info.labels.join('|') !== 'Set|Prev|Assist|Reps|RIR|Done') {
          fail(`${tag}: ${name} header did not show Assist (${info.labels.join('|')})`);
        }
        if (!assistedRow && info.labels.some((label) => /weight/i.test(label))) {
          fail(`${tag}: ${name} header still shows Weight (${info.labels.join('|')})`);
        }
        if (info.rowOverflow > 0) fail(`${tag}: ${name} row overflows by ${info.rowOverflow}px`);
        if (info.labelOverflow) fail(`${tag}: ${name} header caption clips`);
        if (info.controls.some((control) => control.w < 43.5 || control.h < 43.5)) {
          fail(`${tag}: ${name} has a control below 44px`);
        }
      };

      // Two large-text/dark and light combinations carry the complete logging,
      // reload and History flow. The other two widths/themes still boot the real
      // cockpit and measure every card's field plan and target geometry; this
      // keeps the expanded matrix bounded well inside the per-check timeout.
      if (!full) {
        for (const name of ['Reverse Crunch', 'Plank', 'Pull-Up', 'Dip', 'Push-Up', 'Band Assisted Dip']) {
          const card = await openCard(name);
          if (!(await card.count())) { fail(`${tag}: ${name} card missing`); continue; }
          await checkCardLayout(card, name);
        }
        if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
        continue;
      }

      // Reverse Crunch accepts reps alone, survives an interrupted draft reload,
      // then completes as a zero-tonnage bodyweight row.
      const crunch = await openCard('Reverse Crunch');
      if (!(await crunch.count())) fail(`${tag}: Reverse Crunch card missing`);
      await checkCardLayout(crunch, 'Reverse Crunch');
      await crunch.locator('.set-num-lbl').first().click();
      await page.waitForSelector('#setSheet.active');
      const crunchSheet = await readSetSheet(page);
      console.log(`${tag} crunch sheet:`, JSON.stringify(crunchSheet));
      if (crunchSheet.labels.join('|') !== 'Weighted|Bodyweight|Band' || crunchSheet.activeLoad !== 'bodyweight'
        || crunchSheet.assistVisible || crunchSheet.bandVisible || crunchSheet.platesVisible) {
        fail(`${tag}: Reverse Crunch load controls are not metadata-filtered (${JSON.stringify(crunchSheet)})`);
      }
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(250);
      await crunch.locator('.cockpit-set-row').first().locator('.input-reps-node').fill('12');
      await crunch.locator('.cockpit-set-row').first().locator('.input-reps-node').blur();
      await page.waitForTimeout(300);
      await reloadHome(page);
      await enterCockpit(page, { day: 'mon' });
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
      if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(200);
      const crunchDraft = await openCard('Reverse Crunch');
      const draftInfo = await crunchDraft.evaluate((node) => {
        const row = node.querySelector('.cockpit-set-row');
        return {
          value: row?.querySelector('.input-reps-node')?.value || '',
          checked: !!row?.querySelector('.gym-check')?.checked,
          weightInputs: node.querySelectorAll('.input-weight-node').length,
          noWeight: row?.classList.contains('set-row--no-weight') || false,
        };
      });
      if (draftInfo.value !== '12' || draftInfo.checked || draftInfo.weightInputs !== 0 || !draftInfo.noWeight) {
        fail(`${tag}: bodyweight draft did not survive reload cleanly (${JSON.stringify(draftInfo)})`);
      }
      await crunchDraft.locator('.cockpit-set-row').first().locator('.gym-check').click();
      await page.waitForTimeout(350);

      // Plank accepts duration alone and persists as timed bodyweight work.
      const plank = await openCard('Plank');
      if (!(await plank.count())) fail(`${tag}: Plank card missing`);
      await checkCardLayout(plank, 'Plank');
      await plank.locator('.set-num-lbl').first().click();
      await page.waitForSelector('#setSheet.active');
      const plankSheet = await readSetSheet(page);
      console.log(`${tag} plank sheet:`, JSON.stringify(plankSheet));
      if (plankSheet.loadWrapVisible || plankSheet.assistVisible || plankSheet.bandVisible
        || plankSheet.platesVisible) {
        fail(`${tag}: Plank set options exposed irrelevant load/plate controls (${JSON.stringify(plankSheet)})`);
      }
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(250);
      await plank.locator('.cockpit-set-row').first().locator('.input-time-node').fill('0:45');
      await plank.locator('.cockpit-set-row').first().locator('.gym-check').click();
      await page.waitForTimeout(350);

      // Added resistance remains reachable through Set options and owns Weight.
      const pullUp = await openCard('Pull-Up');
      if (!(await pullUp.count())) fail(`${tag}: Pull-Up card missing`);
      await checkCardLayout(pullUp, 'Pull-Up');
      await pullUp.locator('.set-num-lbl').first().click();
      await page.waitForSelector('#setSheet.active');
      const pullSheet = await readSetSheet(page);
      console.log(`${tag} pull-up sheet:`, JSON.stringify(pullSheet));
      if (pullSheet.labels.join('|') !== 'Weighted|Bodyweight|Assisted|Band'
        || pullSheet.activeLoad !== 'bodyweight' || pullSheet.bandLabel !== 'Band assistance'
        || pullSheet.platesVisible) {
        fail(`${tag}: Pull-Up load controls changed (${JSON.stringify(pullSheet)})`);
      }
      await page.click('#setSheetLoad [data-mode="weighted"]');
      await page.waitForTimeout(250);
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(250);
      const addedRow = pullUp.locator('.cockpit-set-row').first();
      if (!(await addedRow.locator('.input-weight-node').count())) {
        fail(`${tag}: added-resistance mode did not show the Weight field`);
      }
      await addedRow.locator('.input-weight-node').fill('10');
      await addedRow.locator('.input-reps-node').fill('5');
      await addedRow.locator('.gym-check').click();
      await page.waitForTimeout(350);

      // Machine/generic Assisted: no Weight input; measurable assistance lives
      // in the set options sheet and the row shows a read-only Assist cell.
      const dip = await openCard('Dip');
      if (!(await dip.count())) fail(`${tag}: Dip card missing`);
      await checkCardLayout(dip, 'Dip');
      await dip.locator('.set-num-lbl').first().click();
      await page.waitForSelector('#setSheet.active');
      const dipBefore = await readSetSheet(page);
      if (dipBefore.labels.join('|') !== 'Weighted|Bodyweight|Assisted|Band'
        || dipBefore.activeLoad !== 'bodyweight' || dipBefore.platesVisible) {
        fail(`${tag}: Dip load controls are wrong before assistance (${JSON.stringify(dipBefore)})`);
      }
      await page.click('#setSheetLoad [data-mode="assisted"]');
      await page.waitForTimeout(250);
      const dipSheet = await readSetSheet(page);
      console.log(`${tag} dip assisted sheet:`, JSON.stringify(dipSheet));
      if (!dipSheet.assistVisible || !dipSheet.bandVisible || dipSheet.bandLabel !== 'Band assistance'
        || dipSheet.platesVisible) {
        fail(`${tag}: Assisted load mode did not expose measurable assistance cleanly (${JSON.stringify(dipSheet)})`);
      }
      const sheetOverflow = await page.evaluate(() => ({
        sheet: document.getElementById('setSheet')?.scrollWidth - document.getElementById('setSheet')?.clientWidth || 0,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      if (sheetOverflow.sheet > 1 || sheetOverflow.page > 1) {
        fail(`${tag}: assisted set sheet overflows at this width/text (${JSON.stringify(sheetOverflow)})`);
      }
      await page.fill('#setSheetAssistValue', '15');
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(350);
      const assistedRow = dip.locator('.cockpit-set-row').first();
      const assistedInfo = await dip.evaluate((node) => ({
        head: [...node.querySelectorAll('.set-rows-head .srh-lbl')].map((label) => label.textContent.trim()).join('|'),
        weightInputs: node.querySelectorAll('.input-weight-node').length,
        readonlyText: node.querySelector('.set-load-readonly')?.textContent?.trim() || '',
        loadMode: node.querySelector('.cockpit-set-row')?.getAttribute('data-load-mode') || '',
      }));
      console.log(`${tag} assisted row:`, JSON.stringify(assistedInfo));
      if (assistedInfo.head !== 'Set|Prev|Assist|Reps|RIR|Done' || assistedInfo.weightInputs !== 0
        || assistedInfo.readonlyText !== 'Assist 15kg' || assistedInfo.loadMode !== 'assisted') {
        fail(`${tag}: assisted Dip row is wrong (${JSON.stringify(assistedInfo)})`);
      }
      await assistedRow.locator('.input-reps-node').fill('6');
      await assistedRow.locator('.gym-check').click();
      await page.waitForTimeout(350);

      // Push-Up: a band RESISTS (no Assisted control, no assist amount); the
      // Weight field becomes the editable band load and volume stays zero.
      const pushUp = await openCard('Push-Up');
      if (!(await pushUp.count())) fail(`${tag}: Push-Up card missing`);
      await checkCardLayout(pushUp, 'Push-Up');
      await pushUp.locator('.set-num-lbl').first().click();
      await page.waitForSelector('#setSheet.active');
      const pushSheet = await readSetSheet(page);
      console.log(`${tag} push-up sheet:`, JSON.stringify(pushSheet));
      if (pushSheet.labels.join('|') !== 'Weighted|Bodyweight|Band'
        || pushSheet.activeLoad !== 'bodyweight' || pushSheet.assistVisible || pushSheet.bandVisible
        || pushSheet.platesVisible) {
        fail(`${tag}: Push-Up load controls are not metadata-filtered (${JSON.stringify(pushSheet)})`);
      }
      await page.click('#setSheetLoad [data-mode="banded"]');
      await page.waitForTimeout(250);
      const pushBandSheet = await readSetSheet(page);
      console.log(`${tag} push-up band sheet:`, JSON.stringify(pushBandSheet));
      if (!pushBandSheet.bandVisible || pushBandSheet.bandLabel !== 'Band resistance'
        || pushBandSheet.assistVisible || pushBandSheet.activeLoad !== 'banded'
        || pushBandSheet.platesVisible || pushBandSheet.overflow > 1) {
        fail(`${tag}: band on Push-Up was misclassified as assistance (${JSON.stringify(pushBandSheet)})`);
      }
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(300);
      const pushRow = pushUp.locator('.cockpit-set-row').first();
      const pushRowInfo = await pushUp.evaluate((node) => {
        const row = node.querySelector('.cockpit-set-row');
        return {
          head: [...node.querySelectorAll('.set-rows-head .srh-lbl')].map((label) => label.textContent.trim()).join('|'),
          weightInputs: node.querySelectorAll('.input-weight-node').length,
          weightValue: row?.querySelector('.input-weight-node')?.value || '',
          weightLabel: row?.querySelector('.input-weight-node')?.getAttribute('aria-label') || '',
          readonlyText: row?.querySelector('.set-load-readonly')?.textContent?.trim() || '',
          loadMode: row?.getAttribute('data-load-mode') || '',
          band: row?.getAttribute('data-band') || '',
        };
      });
      console.log(`${tag} push-up band row:`, JSON.stringify(pushRowInfo));
      if (pushRowInfo.head !== 'Set|Prev|Band|Reps|RIR|Done' || pushRowInfo.weightInputs !== 1
        || pushRowInfo.weightValue !== '20' || pushRowInfo.weightLabel !== 'Band load for set 1'
        || pushRowInfo.readonlyText !== '' || pushRowInfo.loadMode !== 'banded' || pushRowInfo.band !== 'M') {
        fail(`${tag}: band-resisted Push-Up row is wrong (${JSON.stringify(pushRowInfo)})`);
      }
      await pushRow.locator('.input-reps-node').fill('10');
      await pushRow.locator('.gym-check').click();
      await page.waitForTimeout(350);

      // Band-assisted catalogue entry: choose a band tier in set options; the
      // assistance amount is measured from the configured band, never volume.
      const bandDip = await openCard('Band Assisted Dip');
      if (!(await bandDip.count())) fail(`${tag}: Band Assisted Dip card missing`);
      await bandDip.locator('.set-num-lbl').first().click();
      await page.waitForSelector('#setSheet.active');
      const bandDipSheet = await readSetSheet(page);
      console.log(`${tag} band-assisted sheet:`, JSON.stringify(bandDipSheet));
      if (!bandDipSheet.bandVisible || !bandDipSheet.assistVisible
        || bandDipSheet.bandLabel !== 'Band assistance'
        || bandDipSheet.labels.join('|') !== 'Bodyweight|Assisted|Band'
        || bandDipSheet.activeLoad !== 'assisted' || bandDipSheet.platesVisible) {
        fail(`${tag}: band-assisted load controls are wrong (${JSON.stringify(bandDipSheet)})`);
      }
      await page.click('#setSheetBand [data-band="M"]');
      await page.waitForTimeout(250);
      if ((await page.inputValue('#setSheetAssistValue')).trim() !== '20') {
        fail(`${tag}: selecting Medium band did not record the configured 20kg assistance`);
      }
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(350);
      const bandRow = bandDip.locator('.cockpit-set-row').first();
      const bandRowInfo = await bandDip.evaluate((node) => ({
        head: [...node.querySelectorAll('.set-rows-head .srh-lbl')].map((label) => label.textContent.trim()).join('|'),
        weightInputs: node.querySelectorAll('.input-weight-node').length,
        readonlyText: node.querySelector('.set-load-readonly')?.textContent?.trim() || '',
        band: node.querySelector('.cockpit-set-row')?.getAttribute('data-band') || '',
      }));
      console.log(`${tag} band-assisted row:`, JSON.stringify(bandRowInfo));
      if (bandRowInfo.head !== 'Set|Prev|Assist|Reps|RIR|Done' || bandRowInfo.weightInputs !== 0
        || bandRowInfo.readonlyText !== 'Assist 20kg' || bandRowInfo.band !== 'M') {
        fail(`${tag}: band-assisted Dip row is wrong (${JSON.stringify(bandRowInfo)})`);
      }
      await bandRow.locator('.input-reps-node').fill('8');
      await bandRow.locator('.gym-check').click();
      await page.waitForTimeout(350);

      const stored = await page.evaluate(async () => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const { setVolume, setSummary, isValidWorkingSet } = await import('./js/set-utils.js');
        const day = state.weeks?.['5']?.lifts?.mon || {};
        const out = {};
        for (const name of ['Reverse Crunch', 'Plank', 'Pull-Up', 'Dip', 'Push-Up', 'Band Assisted Dip']) {
          const set = day[name]?.[0] || null;
          out[name] = set ? {
            set, volume: setVolume(set), summary: setSummary(set), valid: isValidWorkingSet(set),
          } : null;
        }
        return out;
      });
      console.log(`${tag} stored:`, JSON.stringify(stored));
      const rc = stored['Reverse Crunch'];
      if (!rc?.set?.c || !rc.valid || rc.volume !== 0 || rc.set.calcVersion !== 2
        || rc.set.calc?.loadMode !== 'bodyweight' || rc.set.calc?.loadClass !== 'bodyweight-only'
        || rc.set.w !== '' || rc.set.r !== '12' || rc.summary !== '12 reps') {
        fail(`${tag}: Reverse Crunch completion is wrong (${JSON.stringify(rc)})`);
      }
      const pl = stored.Plank;
      if (!pl?.set?.c || !pl.valid || pl.volume !== 0 || pl.set.calcVersion !== 2
        || pl.set.calc?.loadMode !== 'bodyweight' || pl.set.calc?.loadClass !== 'bodyweight-only'
        || Number(pl.set.sec) !== 45 || pl.set.mode !== 'time') {
        fail(`${tag}: Plank completion is wrong (${JSON.stringify(pl)})`);
      }
      const pu = stored['Pull-Up'];
      if (!pu?.set?.c || !pu.valid || pu.volume !== 50 || pu.set.calcVersion !== 2
        || pu.set.calc?.loadMode !== 'weighted' || pu.set.calc?.loadClass !== 'weighted-bodyweight'
        || String(pu.set.w) !== '10' || pu.summary !== '10kg × 5') {
        fail(`${tag}: added-resistance Pull-Up completion is wrong (${JSON.stringify(pu)})`);
      }
      const dipStored = stored.Dip;
      if (!dipStored?.set?.c || !dipStored.valid || dipStored.volume !== 0 || dipStored.set.calcVersion !== 2
        || dipStored.set.calc?.loadMode !== 'assisted' || dipStored.set.calc?.loadClass !== 'weighted-bodyweight'
        || String(dipStored.set.w) !== '' || String(dipStored.set.assistKg) !== '15'
        || dipStored.set.band !== undefined || dipStored.set.r !== '6' || dipStored.summary !== 'Assist 15kg × 6') {
        fail(`${tag}: assisted Dip completion is wrong (${JSON.stringify(dipStored)})`);
      }
      const pushStored = stored['Push-Up'];
      if (!pushStored?.set?.c || !pushStored.valid || pushStored.volume !== 0
        || pushStored.set.calcVersion !== 2 || pushStored.set.calc?.loadMode !== 'banded'
        || pushStored.set.calc?.loadClass !== 'bodyweight-only' || pushStored.set.loadMode !== 'banded'
        || pushStored.set.band !== 'M' || String(pushStored.set.w) !== '20'
        || pushStored.set.assistKg !== undefined || pushStored.set.r !== '10'
        || pushStored.summary !== '20kg band × 10') {
        fail(`${tag}: band-resisted Push-Up completion is wrong (${JSON.stringify(pushStored)})`);
      }
      const bandDipStored = stored['Band Assisted Dip'];
      if (!bandDipStored?.set?.c || !bandDipStored.valid || bandDipStored.volume !== 0
        || bandDipStored.set.calcVersion !== 2 || bandDipStored.set.calc?.loadMode !== 'assisted'
        || bandDipStored.set.calc?.loadClass !== 'assisted-bodyweight' || bandDipStored.set.band !== 'M'
        || String(bandDipStored.set.w) !== '' || String(bandDipStored.set.assistKg) !== '20'
        || bandDipStored.set.r !== '8' || bandDipStored.summary !== 'Assist 20kg × 8') {
        fail(`${tag}: band-assisted Dip completion is wrong (${JSON.stringify(bandDipStored)})`);
      }

      // Completed bodyweight/assisted rows survive reload without reviving Weight.
      await reloadHome(page);
      await enterCockpit(page, { day: 'mon' });
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
      if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(200);
      const reloaded = await page.evaluate(async () => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const day = state.weeks?.['5']?.lifts?.mon || {};
        const { setVolume } = await import('./js/set-utils.js');
        const card = (name) => document.querySelector(`.cockpit-exercise[data-liftname="${name}"]`);
        return {
          crunch: { checked: !!card('Reverse Crunch')?.querySelector('.gym-check')?.checked, weightInput: !!card('Reverse Crunch')?.querySelector('.input-weight-node'), volume: setVolume(day['Reverse Crunch']?.[0]) },
          plank: { checked: !!card('Plank')?.querySelector('.gym-check')?.checked, weightInput: !!card('Plank')?.querySelector('.input-weight-node'), volume: setVolume(day.Plank?.[0]) },
          pullUp: { checked: !!card('Pull-Up')?.querySelector('.gym-check')?.checked, weightValue: card('Pull-Up')?.querySelector('.input-weight-node')?.value || '' },
          dip: { checked: !!card('Dip')?.querySelector('.gym-check')?.checked, weightInput: !!card('Dip')?.querySelector('.input-weight-node'), assist: card('Dip')?.querySelector('.set-load-readonly')?.textContent?.trim() || '', volume: setVolume(day.Dip?.[0]) },
          pushUp: { checked: !!card('Push-Up')?.querySelector('.gym-check')?.checked, weightInput: !!card('Push-Up')?.querySelector('.input-weight-node'), weightValue: card('Push-Up')?.querySelector('.input-weight-node')?.value || '', readonly: card('Push-Up')?.querySelector('.set-load-readonly')?.textContent?.trim() || '', loadMode: card('Push-Up')?.querySelector('.cockpit-set-row')?.getAttribute('data-load-mode') || '', band: card('Push-Up')?.querySelector('.cockpit-set-row')?.getAttribute('data-band') || '' },
          bandDip: { checked: !!card('Band Assisted Dip')?.querySelector('.gym-check')?.checked, weightInput: !!card('Band Assisted Dip')?.querySelector('.input-weight-node'), assist: card('Band Assisted Dip')?.querySelector('.set-load-readonly')?.textContent?.trim() || '', volume: setVolume(day['Band Assisted Dip']?.[0]) },
        };
      });
      console.log(`${tag} reloaded:`, JSON.stringify(reloaded));
      if (!reloaded.crunch.checked || reloaded.crunch.weightInput || reloaded.crunch.volume !== 0) {
        fail(`${tag}: Reverse Crunch did not survive reload cleanly (${JSON.stringify(reloaded.crunch)})`);
      }
      if (!reloaded.plank.checked || reloaded.plank.weightInput || reloaded.plank.volume !== 0) {
        fail(`${tag}: Plank did not survive reload cleanly (${JSON.stringify(reloaded.plank)})`);
      }
      if (!reloaded.pullUp.checked || String(reloaded.pullUp.weightValue) !== '10') {
        fail(`${tag}: added-resistance Pull-Up did not survive reload cleanly (${JSON.stringify(reloaded.pullUp)})`);
      }
      if (!reloaded.dip.checked || reloaded.dip.weightInput || reloaded.dip.assist !== 'Assist 15kg' || reloaded.dip.volume !== 0) {
        fail(`${tag}: assisted Dip did not survive reload cleanly (${JSON.stringify(reloaded.dip)})`);
      }
      if (!reloaded.pushUp.checked || !reloaded.pushUp.weightInput || reloaded.pushUp.weightValue !== '20'
        || reloaded.pushUp.readonly !== '' || reloaded.pushUp.loadMode !== 'banded' || reloaded.pushUp.band !== 'M') {
        fail(`${tag}: band-resisted Push-Up did not survive reload cleanly (${JSON.stringify(reloaded.pushUp)})`);
      }
      if (!reloaded.bandDip.checked || reloaded.bandDip.weightInput || reloaded.bandDip.assist !== 'Assist 20kg' || reloaded.bandDip.volume !== 0) {
        fail(`${tag}: band-assisted Dip did not survive reload cleanly (${JSON.stringify(reloaded.bandDip)})`);
      }

      // History list + detail show the completed bodyweight work with no 0 kg.
      await page.click('.nav-item[data-target="home"]');
      await page.waitForFunction(() => typeof window._hybridGetProgram === 'function'
        && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
      await page.locator('#view-home [data-action="open-activities"]').click();
      await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 5000 });
      const historyRow = page.locator('#activitiesScreen .activity-history-row--strength[data-week="5"][data-day="mon"]');
      await historyRow.waitFor({ timeout: 5000 });
      const historyListText = await historyRow.innerText();
      if (/(^|[^\d.])0\s*kg/i.test(historyListText)) fail(`${tag}: History list shows 0 kg (${historyListText})`);
      await historyRow.click();
      await page.waitForFunction(() => /Reverse Crunch/.test(document.getElementById('activitiesContent')?.textContent || ''));
      const historySummary = await page.locator('#activitiesContent').innerText();
      if (!/Reverse Crunch/.test(historySummary) || !/12 reps/.test(historySummary)
        || !/Plank/.test(historySummary) || !/10 kg × 5/.test(historySummary)
        || !/Push-Up/.test(historySummary) || !/20 kg band × 10/.test(historySummary)) {
        fail(`${tag}: History summary is missing completed work (${historySummary})`);
      }
      if (/(^|[^\d.])0\s*kg|80 kg × 12/.test(historySummary)) fail(`${tag}: History summary shows fake load (${historySummary})`);
      await page.click('#activitiesContent [data-recap-tab="breakdown"]');
      await page.waitForFunction(() => /timed holds/.test(document.getElementById('activitiesContent')?.textContent || ''));
      const historyBreakdown = await page.locator('#activitiesContent').innerText();
      if (!/Reverse Crunch/.test(historyBreakdown) || !/12 reps/.test(historyBreakdown)
        || !/Plank/.test(historyBreakdown) || !/45/.test(historyBreakdown)
        || !/Assist 15kg × 6/.test(historyBreakdown) || !/Assist 20kg × 8/.test(historyBreakdown)
        || !/Push-Up/.test(historyBreakdown) || !/20kg band × 10/.test(historyBreakdown)) {
        fail(`${tag}: History breakdown is missing completed work (${historyBreakdown})`);
      }
      if (/(^|[^\d.])0\s*kg|80 kg × 12/.test(historyBreakdown)) fail(`${tag}: History breakdown shows fake load (${historyBreakdown})`);

      // Unit conversion: completed assistance, band resistance and the
      // measurable assistance input all display in lbs without drifting storage.
      if (width === 390 && theme === 'light') {
        await page.evaluate(() => {
          const key = 'hybrid_engine_v2_state';
          const state = JSON.parse(localStorage.getItem(key) || '{}');
          state.settings = { ...(state.settings || {}), weightUnit: 'lbs' };
          localStorage.setItem(key, JSON.stringify(state));
        });
        await reloadHome(page);
        await enterCockpit(page, { day: 'mon' });
        await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
        const dipLbs = await openCard('Dip');
        const assistLbs = (await dipLbs.locator('.cockpit-set-row').first().locator('.set-load-readonly').innerText()).trim();
        if (assistLbs !== 'Assist 33.1lbs') {
          fail(`${tag}: assisted row did not display lbs assistance (got "${assistLbs}")`);
        }
        const pushLbs = await openCard('Push-Up');
        const bandWeightLbs = await pushLbs.locator('.cockpit-set-row').first().locator('.input-weight-node').inputValue();
        if (bandWeightLbs !== '44.1') {
          fail(`${tag}: band-resisted row did not convert its load to lbs (got "${bandWeightLbs}")`);
        }
        const dipLbsAgain = await openCard('Dip');
        await dipLbsAgain.locator('.set-num-lbl').nth(1).click();
        await page.waitForSelector('#setSheet.active');
        await page.click('#setSheetLoad [data-mode="assisted"]');
        await page.waitForTimeout(250);
        const assistUnit = (await page.locator('#setSheetAssistUnit').innerText()).trim();
        const assistAria = await page.getAttribute('#setSheetAssistValue', 'aria-label');
        if (assistUnit !== 'lbs' || !/Assistance in lbs for set 2/.test(assistAria || '')) {
          fail(`${tag}: assistance input did not label lbs (${assistUnit} / ${assistAria})`);
        }
        await page.fill('#setSheetAssistValue', '33');
        await page.click('#setSheet .sheet-close-btn');
        await page.waitForTimeout(350);
        const secondDip = await dipLbsAgain.evaluate((node) => {
          const row = node.querySelectorAll('.cockpit-set-row')[1];
          return {
            readonly: row?.querySelector('.set-load-readonly')?.textContent?.trim() || '',
            loadMode: row?.getAttribute('data-load-mode') || '',
          };
        });
        if (secondDip.loadMode !== 'assisted' || secondDip.readonly !== 'Assist 33lbs') {
          fail(`${tag}: lbs assistance input did not round-trip (${JSON.stringify(secondDip)})`);
        }
      }
      if (errors.length) fail(`${tag}: browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  failures.forEach((f) => console.error(`FAIL: ${f}`)); process.exit(1);
}
console.log('Set row entry contract passed.');
