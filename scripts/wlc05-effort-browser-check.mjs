// =============================================================================
// WLC-05 — inline RIR/RPE logging, compact picker and Workout logging settings.
//
// Real Chromium: the inline cell opens the one compact picker, choosing/clearing
// updates the same stored `rir`/`rpe` fields as Set options and the rest dock,
// Failure stays a separate flag, Off/RIR/RPE + warm-up + complete-on-rating
// settings render/behave correctly, auto-completion uses the existing tick/rest
// owner once, and the six-cell row stays usable at phone widths and 200% text.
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
const BASE = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const LIFT = 'Barbell Bench Press';

const failures = [];
const fail = (message) => failures.push(message);
const check = (condition, message) => {
  if (!condition) fail(message);
};

async function boot(context, page, { day = 'mon' } = {}) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 }).catch(() => {});
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(300);
  await enterCockpit(page, { day });
  const start = page.locator('#startWorkoutBtn');
  if (await start.isVisible()) await start.click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])');
  await page.waitForTimeout(250);
}

async function makeContext(browser, { width, theme, zoom = false, settings = {}, mutate = null }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height: 1000 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
  });
  const state = buildSyntheticAthleteState({ theme });
  Object.assign(state.settings, settings);
  if (mutate) mutate(state);
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error'
      && !/frame-ancestors.*ignored.*meta/i.test(message.text())
      && !/net::ERR_/.test(message.text())
      && !/Blocked call to navigator\.vibrate/i.test(message.text())) errors.push(message.text());
  });
  await boot(context, page);
  if (zoom) {
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(180);
  }
  return { context, page, errors };
}

const rowSelector = (index) => `.cockpit-exercise[data-liftname="${LIFT}"] .cockpit-set-row[data-set-index="${index}"]`;
const cardSelector = `.cockpit-exercise[data-liftname="${LIFT}"]`;

async function storedSet(page, index = 0, lift = LIFT) {
  return page.evaluate(([name, idx]) => {
    const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    return state.weeks?.['5']?.lifts?.mon?.[name]?.[idx] || null;
  }, [lift, index]);
}

async function fillRow(page, index, weight, reps) {
  await page.evaluate(([selector, w, r]) => {
    const row = document.querySelector(selector);
    const wInput = row?.querySelector('.input-weight-node');
    const rInput = row?.querySelector('.input-reps-node');
    if (wInput) {
      wInput.value = w;
      wInput.dispatchEvent(new Event('input', { bubbles: true }));
      wInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (rInput) {
      rInput.value = r;
      rInput.dispatchEvent(new Event('input', { bubbles: true }));
      rInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, [rowSelector(index), String(weight), String(reps)]);
  await page.waitForTimeout(120);
}

async function setSheetNumber(page, index) {
  await page.click(`${rowSelector(index)} .set-num-lbl`);
  await page.waitForSelector('#setSheet.active');
  await page.waitForTimeout(320);
}

async function closeSetSheet(page) {
  await page.click('#setSheet .sheet-close-btn');
  await page.waitForTimeout(240);
}

async function openEffortFromCell(page, index) {
  await page.click(`${rowSelector(index)} .set-effort-btn`);
  await page.waitForSelector('#effortPicker.active');
  await page.waitForTimeout(260);
}

async function openSettingsWorkoutPage(page) {
  await page.click('.nav-item[data-target="home"]');
  await page.waitForTimeout(350);
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active', { timeout: 4000 });
  await page.waitForTimeout(200);
  await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="training"]');
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]', { timeout: 4000 });
  await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]');
  await page.waitForSelector('#settingsPageHost .s-page', { timeout: 4000 });
  await page.waitForTimeout(300);
}

async function closeSettingsToCockpit(page) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) break;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(180);
  }
  const close = page.locator('#settingsOverlay [data-action="close-settings"]').first();
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await page.waitForTimeout(280);
  }
  await enterCockpit(page, { day: 'mon' });
  await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 5000 });
  await page.waitForTimeout(300);
}

const restSnapshot = (page) => page.evaluate(() => {
  const raw = localStorage.getItem('hybrid_restTimer_v1');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
});

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  // =========================================================================
  // 1) 390 Light — complete functional flow through the real Settings UI.
  // =========================================================================
  {
    const tag = 'wlc05/390px/light';
    const { context, page, errors } = await makeContext(browser, { width: 390, theme: 'light' });
    try {
      // Default RIR column + inline unrated cells.
      const initial = await page.evaluate((selector) => {
        const card = document.querySelector(selector);
        return {
          head: [...card.querySelectorAll('.set-rows-head .srh-lbl')].map((n) => n.textContent.trim()),
          cells: [...card.querySelectorAll('.cockpit-set-row')].map((row) => {
            const btn = row.querySelector('.set-effort-btn');
            return { text: btn?.textContent?.trim() || '', aria: btn?.getAttribute('aria-label') || '', w: Math.round(btn?.getBoundingClientRect().width || 0), h: Math.round(btn?.getBoundingClientRect().height || 0) };
          }),
        };
      }, cardSelector);
      console.log(`${tag} initial`, JSON.stringify(initial));
      check(initial.head.join('|') === 'Set|Prev|Weight|Reps|RIR|Done', `${tag}: default header is ${initial.head.join('|')}`);
      check(initial.cells.length === 4 && initial.cells.every((cell) => cell.text === '—' && /not rated\. Rate effort$/.test(cell.aria)), `${tag}: default effort cells are not unrated`);
      check(initial.cells.every((cell) => cell.w >= 44 && cell.h >= 44), `${tag}: inline effort target below 44px`);

      // Escape dismisses with no write and restores focus to the cell.
      await openEffortFromCell(page, 0);
      const picker = await page.evaluate(() => {
        const root = document.getElementById('effortPicker');
        const group = document.getElementById('effortPickerScale');
        return {
          title: document.getElementById('effortPickerTitle')?.textContent?.trim(),
          sub: document.getElementById('effortPickerSub')?.textContent?.trim(),
          labels: [...group.querySelectorAll('button')].map((b) => b.textContent.trim()).join('|'),
          aria: group.querySelector('[data-rir="1.5"]')?.getAttribute('aria-label') || '',
          isModal: root?.getAttribute('aria-modal') || '',
          focused: document.activeElement?.className || '',
        };
      });
      console.log(`${tag} picker`, JSON.stringify(picker));
      check(picker.title === 'Reps left in set 1', `${tag}: picker title is ${picker.title}`);
      check(/^Barbell Bench Press · /.test(picker.sub || ''), `${tag}: picker context is ${picker.sub}`);
      check(picker.labels === '0|½|1|1½|2|2½|3|3½|4+', `${tag}: RIR labels are ${picker.labels}`);
      check(picker.aria === '1.5 reps in reserve', `${tag}: 1.5 aria is ${picker.aria}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(280);
      const cancelled = await page.evaluate((selector) => ({
        pickerActive: !!document.getElementById('effortPicker')?.classList.contains('active'),
        focusedClass: document.activeElement?.className || '',
        row: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0] || null,
      }), rowSelector(0));
      console.log(`${tag} cancelled`, JSON.stringify(cancelled.row));
      check(!cancelled.pickerActive, `${tag}: Escape left the picker open`);
      check(/set-effort-btn/.test(cancelled.focusedClass), `${tag}: Escape did not restore cell focus (${cancelled.focusedClass})`);
      check(cancelled.row.rir == null && cancelled.row.rpe == null, `${tag}: Escape/cancel wrote an effort`);

      // Pick 1½, then pick 0 (danger) and clear.
      await openEffortFromCell(page, 0);
      await page.click('#effortPickerScale [data-rir="1.5"]');
      await page.waitForTimeout(280);
      let rated = await page.evaluate((selector) => {
        const row = document.querySelector(selector);
        const cell = row?.querySelector('.set-effort-btn');
        return {
          stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0] || null,
          cell: cell?.textContent?.trim(), aria: cell?.getAttribute('aria-label'), cls: cell?.className,
          focused: document.activeElement === cell,
          open: !!document.getElementById('effortPicker')?.classList.contains('active'),
        };
      }, rowSelector(0));
      console.log(`${tag} rated`, JSON.stringify({ cell: rated.cell, aria: rated.aria, rir: rated.stored.rir, rpe: rated.stored.rpe }));
      check(!rated.open, `${tag}: picker stayed open after choosing 1½`);
      check(rated.stored.rir === 1.5 && rated.stored.rpe === 8.5, `${tag}: 1½ stored ${JSON.stringify({ rir: rated.stored.rir, rpe: rated.stored.rpe })}`);
      check(rated.cell === '1½' && rated.aria === 'Set 1 effort: 1.5 reps in reserve. Edit effort', `${tag}: inline cell shows ${rated.cell} / ${rated.aria}`);
      check(/effort-tone-neutral/.test(rated.cls || ''), `${tag}: 1½ tone is ${rated.cls}`);
      check(rated.focused, `${tag}: focus did not return to the inline effort cell`);

      await openEffortFromCell(page, 0);
      await page.click('#effortPickerScale [data-rir="0"]');
      await page.waitForTimeout(260);
      rated = await page.evaluate((selector) => {
        const cell = document.querySelector(selector)?.querySelector('.set-effort-btn');
        return { cell: cell?.textContent?.trim(), cls: cell?.className, stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0] };
      }, rowSelector(0));
      check(rated.cell === '0' && /effort-tone-danger/.test(rated.cls || ''), `${tag}: RIR 0 cell/tone is wrong (${rated.cell} / ${rated.cls})`);
      check(rated.stored.rir === 0 && rated.stored.rpe === 10, `${tag}: RIR 0 stored as ${JSON.stringify({ rir: rated.stored.rir, rpe: rated.stored.rpe })}`);

      await openEffortFromCell(page, 0);
      const clearState = await page.evaluate(() => ({
        enabled: !document.getElementById('effortPickerClear')?.disabled,
        pressed: [...document.querySelectorAll('#effortPickerScale [aria-pressed="true"]')].map((b) => b.getAttribute('data-rir')),
      }));
      check(clearState.enabled && clearState.pressed.length === 1 && clearState.pressed[0] === '0', `${tag}: clear/selected state wrong (${JSON.stringify(clearState)})`);
      await page.click('#effortPickerClear');
      await page.waitForTimeout(280);
      rated = await page.evaluate((selector) => {
        const cell = document.querySelector(selector)?.querySelector('.set-effort-btn');
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0];
        return { cell: cell?.textContent?.trim(), cls: cell?.className, rir: stored?.rir, rpe: stored?.rpe };
      }, rowSelector(0));
      check(rated.cell === '—' && rated.rir == null && rated.rpe == null, `${tag}: Clear did not return to unrated (${JSON.stringify(rated)})`);
      check(/effort-tone-unrated/.test(rated.cls || ''), `${tag}: cleared cell tone is ${rated.cls}`);

      // Failure is a separate flag and does not invent a rating.
      await openEffortFromCell(page, 0);
      await page.click('#effortPickerFailure');
      await page.waitForTimeout(220);
      const failure = await page.evaluate((selector) => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0];
        return {
          open: !!document.getElementById('effortPicker')?.classList.contains('active'),
          pressed: document.getElementById('effortPickerFailure')?.getAttribute('aria-pressed'),
          stored: { rir: stored?.rir, rpe: stored?.rpe, failure: stored?.failure },
          rowAttr: document.querySelector(selector)?.getAttribute('data-failure'),
          clearDisabled: !!document.getElementById('effortPickerClear')?.disabled,
        };
      }, rowSelector(0));
      console.log(`${tag} failure`, JSON.stringify(failure));
      check(failure.open && failure.pressed === 'true', `${tag}: Failure did not stay/reflect pressed in the picker`);
      check(failure.stored.failure === true && failure.stored.rir == null && failure.stored.rpe == null, `${tag}: Failure invented an effort`);
      check(failure.rowAttr === '1' && failure.clearDisabled, `${tag}: Failure row/clear state is wrong`);
      await page.click('#effortPickerFailure');
      await page.waitForTimeout(200);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);

      // Set options secondary Effort summary + Edit effort over the same picker.
      await setSheetNumber(page, 0);
      const summary = await page.evaluate(() => ({
        text: document.getElementById('setSheetEffortSummary')?.textContent?.trim(),
        edit: document.getElementById('setSheetEditEffort')?.textContent?.trim(),
        editVisible: (document.getElementById('setSheetEditEffort')?.getBoundingClientRect().height || 0) >= 43.5,
        oldGrid: !!document.getElementById('setSheetRir'),
      }));
      check(summary.text === 'Not rated' && summary.edit === 'Edit effort' && summary.editVisible && !summary.oldGrid, `${tag}: set-options summary wrong (${JSON.stringify(summary)})`);
      await page.click('#setSheetEditEffort');
      await page.waitForSelector('#effortPicker.active');
      await page.waitForTimeout(260);
      await page.click('#effortPickerScale [data-rir="2"]');
      await page.waitForTimeout(260);
      const summaryAfter = await page.evaluate((selector) => ({
        summary: document.getElementById('setSheetEffortSummary')?.textContent?.trim(),
        focusedId: document.activeElement?.id || '',
        sheetOpen: !!document.getElementById('setSheet')?.classList.contains('active'),
        cell: document.querySelector(selector)?.querySelector('.set-effort-btn')?.textContent?.trim(),
      }), rowSelector(0));
      check(summaryAfter.summary === 'RIR 2' && summaryAfter.focusedId === 'setSheetEditEffort' && summaryAfter.sheetOpen && summaryAfter.cell === '2',
        `${tag}: set-options picker return/update wrong (${JSON.stringify(summaryAfter)})`);
      await page.click('#setSheetEditEffort');
      await page.waitForSelector('#effortPicker.active');
      await page.waitForTimeout(220);
      await page.click('#effortPickerClear');
      await page.waitForTimeout(220);
      check((await page.evaluate(() => document.getElementById('setSheetEffortSummary')?.textContent?.trim())) === 'Not rated', `${tag}: set-options summary did not clear`);
      await closeSetSheet(page);

      // A blank/incomplete set still refuses to complete when rated (values preserved).
      await fillRow(page, 2, '', '');
      await openEffortFromCell(page, 2);
      await page.click('#effortPickerScale [data-rir="2"]');
      await page.waitForTimeout(320);
      const invalidAuto = await page.evaluate((selector) => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[2];
        const row = document.querySelector(selector);
        return {
          rir: stored?.rir, rpe: stored?.rpe, c: stored?.c,
          checked: !!row?.querySelector('.gym-check')?.checked,
          message: row?.querySelector('.set-row-msg')?.textContent?.trim() || '',
          restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        };
      }, rowSelector(2));
      console.log(`${tag} invalid-auto`, JSON.stringify(invalidAuto));
      check(invalidAuto.rir === 2 && invalidAuto.rpe === 8, `${tag}: the rating itself must still save`);
      check(invalidAuto.c !== true && !invalidAuto.checked, `${tag}: rating completed a set with missing required inputs`);
      check(!!invalidAuto.message, `${tag}: failed auto-completion did not explain the missing input`);
      check(!invalidAuto.restActive, `${tag}: invalid auto-completion started a rest`);

      // Rating a valid incomplete working set now completes it and starts rest by default.
      await fillRow(page, 2, 70, 5);
      await openEffortFromCell(page, 2);
      await page.click('#effortPickerScale [data-rir="2"]');
      await page.waitForTimeout(420);
      const autoDefault = await page.evaluate((selector) => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[2];
        const row = document.querySelector(selector);
        return {
          rir: stored?.rir, rpe: stored?.rpe, c: stored?.c,
          checked: !!row?.querySelector('.gym-check')?.checked,
          complete: !!row?.classList.contains('is-complete'),
          restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        };
      }, rowSelector(2));
      console.log(`${tag} auto-complete-default`, JSON.stringify(autoDefault));
      check(autoDefault.rir === 2 && autoDefault.rpe === 8, `${tag}: default auto-complete rating did not save`);
      check(autoDefault.c === true && autoDefault.checked && autoDefault.complete, `${tag}: default rating did not complete the valid set`);
      check(autoDefault.restActive, `${tag}: default auto-complete did not start rest`);
      await page.click('#cockpitTimerBar [data-action="dismiss-rest"]');
      await page.waitForTimeout(300);

      // Warm-up rows hide the effort cell while Rate warm-up sets is Off.
      await setSheetNumber(page, 0);
      await page.click('#setSheet [data-action="set-sheet-type"][data-type="W"]');
      await page.waitForTimeout(320);
      await closeSetSheet(page);
      const warmOff = await page.evaluate((selector) => {
        const row = document.querySelector(selector);
        return {
          warmup: row?.classList.contains('type-warmup'),
          cells: row?.querySelectorAll('.set-effort-btn').length || 0,
          placeholder: !!row?.querySelector('.set-entry--effort-empty'),
          headerEffort: !!document.querySelector('.cockpit-exercise[data-liftname="Barbell Bench Press"] .srh-lbl--effort'),
        };
      }, rowSelector(0));
      console.log(`${tag} warmup-off`, JSON.stringify(warmOff));
      check(warmOff.warmup && warmOff.cells === 0 && warmOff.placeholder && warmOff.headerEffort, `${tag}: warm-up Off hid/shifted the wrong thing (${JSON.stringify(warmOff)})`);

      // Real Settings → Training → Workout UI: Workout logging group + RPE + toggles.
      await openSettingsWorkoutPage(page);
      const settingsUi = await page.evaluate(() => ({
        groups: [...document.querySelectorAll('#settingsPageHost .s-group__label')].map((n) => n.textContent.trim()),
        labels: ['effortTrackingMode', 'rateWarmupEffort']
          .map((key) => document.querySelector(`#settingsPageHost [data-setting-key="${key}"] .s-row__label`)?.textContent?.trim() || ''),
        chips: [...document.querySelectorAll('#settingsPageHost [data-setting-key="effortTrackingMode"] .s-segmented__chip')].map((b) => b.textContent.trim()),
        selected: document.querySelector('#settingsPageHost [data-setting-key="effortTrackingMode"] .s-segmented__chip.is-selected')?.textContent?.trim(),
        warmChecked: !!document.querySelector('#settingsPageHost [data-setting-key="rateWarmupEffort"] input[type="checkbox"]')?.checked,
        legacyToggle: !!document.querySelector('#settingsPageHost [data-setting-key="completeSetOnEffort"]'),
      }));
      console.log(`${tag} settings-ui`, JSON.stringify(settingsUi));
      check(settingsUi.groups[0] === 'Workout logging', `${tag}: Workout logging is not the first group (${settingsUi.groups.join('|')})`);
      check(settingsUi.labels.join('|') === 'Effort tracking|Rate warm-up sets', `${tag}: settings labels are ${settingsUi.labels.join('|')}`);
      check(settingsUi.chips.join('|') === 'Off|RIR|RPE' && settingsUi.selected === 'RIR', `${tag}: effort segment is wrong (${settingsUi.chips.join('|')} / ${settingsUi.selected})`);
      check(!settingsUi.warmChecked, `${tag}: rate warm-up did not default Off`);
      check(!settingsUi.legacyToggle, `${tag}: the redundant complete-on-rating toggle is still shown`);

      await page.click('#settingsPageHost [data-setting-key="effortTrackingMode"] [data-setting-segment="effortTrackingMode"][data-value="rpe"]');
      await page.waitForTimeout(300);
      await page.locator('#settingsPageHost [data-setting-key="rateWarmupEffort"] input[type="checkbox"]').evaluate((el) => el.click());
      await page.waitForTimeout(350);
      const persistedSettings = await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings || {};
        return { mode: s.effortTrackingMode, warm: s.rateWarmupEffort };
      });
      check(persistedSettings.mode === 'rpe' && persistedSettings.warm === true,
        `${tag}: settings did not persist (${JSON.stringify(persistedSettings)})`);

      await closeSettingsToCockpit(page);

      // RPE mode header/cell + warm-up cell returns when Rate warm-up sets is On.
      const rpeMode = await page.evaluate((selector) => {
        const card = document.querySelector('.cockpit-exercise[data-liftname="Barbell Bench Press"]');
        const warmRow = document.querySelector(selector);
        return {
          head: [...card.querySelectorAll('.set-rows-head .srh-lbl')].map((n) => n.textContent.trim()),
          warmCell: warmRow?.querySelector('.set-effort-btn')?.getAttribute('aria-label') || '',
          warmPlaceholder: !!warmRow?.querySelector('.set-entry--effort-empty'),
        };
      }, rowSelector(0));
      console.log(`${tag} rpe-mode`, JSON.stringify(rpeMode));
      check(rpeMode.head.join('|') === 'Set|Prev|Weight|Reps|RPE|Done', `${tag}: RPE header is wrong (${rpeMode.head.join('|')})`);
      check(/Set 1 effort: not rated\. Rate effort/.test(rpeMode.warmCell) && !rpeMode.warmPlaceholder, `${tag}: warm-up cell did not appear with Rate warm-up On`);

      // RPE picker: labels 10…6, 4+ maps to 6 / RPE 6 or less, warm-up rating never auto-completes.
      await openEffortFromCell(page, 0);
      const rpePicker = await page.evaluate(() => {
        const group = document.getElementById('effortPickerScale');
        return {
          title: document.getElementById('effortPickerTitle')?.textContent?.trim(),
          labels: [...group.querySelectorAll('button')].map((b) => b.textContent.trim()).join('|'),
          aria8: group.querySelector('[data-rir="2"]')?.getAttribute('aria-label') || '',
          aria6: group.querySelector('[data-rir="4"]')?.getAttribute('aria-label') || '',
          groupAria: group.getAttribute('aria-label') || '',
        };
      });
      console.log(`${tag} rpe-picker`, JSON.stringify(rpePicker));
      check(rpePicker.title === 'Effort for set 1', `${tag}: RPE picker title is ${rpePicker.title}`);
      check(rpePicker.labels === '10|9½|9|8½|8|7½|7|6½|6', `${tag}: RPE labels are ${rpePicker.labels}`);
      check(rpePicker.aria8 === 'RPE 8 — 2 reps in reserve', `${tag}: RPE 8 aria is ${rpePicker.aria8}`);
      check(/RPE 6 or less.*4 or more reps in reserve/i.test(rpePicker.aria6), `${tag}: RPE 6 aria is ${rpePicker.aria6}`);
      check(/RPE 10 to 6/.test(rpePicker.groupAria), `${tag}: RPE group aria is ${rpePicker.groupAria}`);
      await page.click('#effortPickerScale [data-rir="2"]');
      await page.waitForTimeout(320);
      const warmRated = await page.evaluate((selector) => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0];
        const row = document.querySelector(selector);
        return {
          rir: stored?.rir, rpe: stored?.rpe, c: stored?.c,
          checked: !!row?.querySelector('.gym-check')?.checked,
          cell: row?.querySelector('.set-effort-btn')?.textContent?.trim(),
          restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        };
      }, rowSelector(0));
      console.log(`${tag} warmup-rating`, JSON.stringify(warmRated));
      check(warmRated.rir === 2 && warmRated.rpe === 8 && warmRated.cell === '8', `${tag}: RPE rating did not save/show 8 (${JSON.stringify(warmRated)})`);
      check(warmRated.c !== true && !warmRated.checked, `${tag}: auto-complete completed a warm-up set`);
      check(!warmRated.restActive, `${tag}: warm-up rating started a rest`);

      // Auto-complete valid working set exactly once + existing rest owner.
      await fillRow(page, 1, 80, 5);
      await openEffortFromCell(page, 1);
      await page.click('#effortPickerScale [data-rir="2"]');
      await page.waitForTimeout(500);
      const auto = await page.evaluate((selector) => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[1];
        const row = document.querySelector(selector);
        const cell = row?.querySelector('.set-effort-btn');
        return {
          rir: stored?.rir, rpe: stored?.rpe, c: stored?.c, r: stored?.r, w: stored?.w,
          checked: !!row?.querySelector('.gym-check')?.checked,
          complete: !!row?.classList.contains('is-complete'),
          restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
          restDone: !!document.getElementById('cockpitTimerBar')?.classList.contains('rest-done'),
          dockHidden: !!document.getElementById('restRatingRow')?.hidden,
          dockValue: document.getElementById('restRatingValue')?.textContent?.trim(),
          dockButton: document.getElementById('restRateBtn')?.textContent?.trim(),
          cell: cell?.textContent?.trim(),
          focusedCell: document.activeElement === cell,
        };
      }, rowSelector(1));
      console.log(`${tag} auto-complete-on`, JSON.stringify(auto));
      check(auto.c === true && auto.checked && auto.complete, `${tag}: rating did not complete the valid set`);
      check(auto.rir === 2 && auto.rpe === 8 && auto.cell === '8', `${tag}: auto-completed rating is wrong (${JSON.stringify(auto)})`);
      check(auto.focusedCell, `${tag}: focus did not return to the effort cell after auto-complete`);
      check(auto.restActive && !auto.restDone, `${tag}: auto-complete did not start the rest timer once`);
      check(!auto.dockHidden && auto.dockValue === 'RPE 8' && auto.dockButton === 'Edit', `${tag}: rest dock rating did not show RPE 8 (${auto.dockValue}/${auto.dockButton})`);
      const rest1 = await restSnapshot(page);
      check(!!rest1?.endsAt, `${tag}: auto-complete did not persist a rest snapshot`);

      // Editing the completed set's rating changes only effort — never restarts rest or completes again.
      await page.waitForTimeout(1300);
      await openEffortFromCell(page, 1);
      const selected = await page.evaluate(() => [...document.querySelectorAll('#effortPickerScale [aria-pressed="true"]')].map((b) => b.getAttribute('data-rir')));
      check(selected.length === 1 && selected[0] === '2', `${tag}: picker did not show stored RIR 2 selected (${JSON.stringify(selected)})`);
      await page.click('#effortPickerScale [data-rir="1"]');
      await page.waitForTimeout(350);
      const edited = await page.evaluate((selector) => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[1];
        const row = document.querySelector(selector);
        return {
          rir: stored?.rir, rpe: stored?.rpe, c: stored?.c,
          checked: !!row?.querySelector('.gym-check')?.checked,
          dockValue: document.getElementById('restRatingValue')?.textContent?.trim(),
        };
      }, rowSelector(1));
      const rest2 = await restSnapshot(page);
      console.log(`${tag} edited-completed`, JSON.stringify({ stored: edited, endsAtSame: rest1?.endsAt === rest2?.endsAt, idSame: rest1?.id === rest2?.id }));
      check(edited.rir === 1 && edited.rpe === 9 && edited.c === true && edited.checked, `${tag}: editing completed effort corrupted completion/storage`);
      check(edited.dockValue === 'RPE 9', `${tag}: rest dock rating did not update to RPE 9 (${edited.dockValue})`);
      check(rest1?.endsAt === rest2?.endsAt && rest1?.id === rest2?.id, `${tag}: editing a completed rating restarted/replaced the rest timer`);

      // Rest dock RPE panel shares the same scale and state.
      await page.click('#restRateBtn');
      await page.waitForSelector('#restRatingPanel:not([hidden])');
      await page.waitForTimeout(220);
      const dockRpe = await page.evaluate(() => ({
        title: document.getElementById('restRatingTitle')?.textContent?.trim(),
        labels: [...document.querySelectorAll('#restRatingScale [data-rir]')].map((b) => b.textContent.trim()).join('|'),
        selected: [...document.querySelectorAll('#restRatingScale [aria-pressed="true"]')].map((b) => b.getAttribute('data-rir')),
        focused: document.activeElement?.getAttribute?.('data-rir') || '',
      }));
      console.log(`${tag} rest-dock-rpe`, JSON.stringify(dockRpe));
      check(dockRpe.title === 'Effort for set 2', `${tag}: rest dock RPE title is ${dockRpe.title}`);
      check(dockRpe.labels === '10|9½|9|8½|8|7½|7|6½|6', `${tag}: rest dock RPE labels are ${dockRpe.labels}`);
      check(dockRpe.selected.length === 1 && dockRpe.selected[0] === '1', `${tag}: rest dock did not select RIR 1 (${JSON.stringify(dockRpe.selected)})`);
      await page.click('#restRatingScale [data-rir="2"]');
      await page.waitForTimeout(300);
      const dockSaved = await page.evaluate(() => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[1];
        return {
          rir: stored?.rir, rpe: stored?.rpe,
          panelHidden: !!document.getElementById('restRatingPanel')?.hidden,
          value: document.getElementById('restRatingValue')?.textContent?.trim(),
          focusedId: document.activeElement?.id || '',
        };
      });
      const rest3 = await restSnapshot(page);
      check(dockSaved.rir === 2 && dockSaved.rpe === 8 && dockSaved.panelHidden && dockSaved.value === 'RPE 8' && dockSaved.focusedId === 'restRateBtn',
        `${tag}: rest dock RPE save is wrong (${JSON.stringify(dockSaved)})`);
      check(rest3?.endsAt === rest1?.endsAt && rest3?.id === rest1?.id, `${tag}: rest dock rating restarted the timer`);

      // Clearing a completed set's rating leaves completion, rest and every
      // other set untouched; re-rating it again also never restarts rest.
      {
        const beforeClear = await page.evaluate(() => {
          const sets = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press'] || [];
          return [JSON.stringify(sets[0] || null), JSON.stringify(sets[2] || null), JSON.stringify(sets[3] || null)];
        });
        await openEffortFromCell(page, 1);
        await page.click('#effortPickerClear');
        await page.waitForTimeout(350);
        const cleared = await page.evaluate((selector) => {
          const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[1];
          const row = document.querySelector(selector);
          const sets = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press'] || [];
          return {
            rir: stored?.rir, rpe: stored?.rpe, c: stored?.c,
            checked: !!row?.querySelector('.gym-check')?.checked,
            complete: !!row?.classList.contains('is-complete'),
            cell: row?.querySelector('.set-effort-btn')?.textContent?.trim() || '',
            pickerOpen: !!document.getElementById('effortPicker')?.classList.contains('active'),
            restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
            others: [JSON.stringify(sets[0] || null), JSON.stringify(sets[2] || null), JSON.stringify(sets[3] || null)],
          };
        }, rowSelector(1));
        const restCleared = await restSnapshot(page);
        console.log(`${tag} cleared-completed`, JSON.stringify({ ...cleared, others: undefined, sameRest: restCleared?.endsAt === rest1?.endsAt && restCleared?.id === rest1?.id }));
        check(cleared.c === true && cleared.checked && cleared.complete, `${tag}: clearing effort changed completion`);
        check(cleared.rir == null && cleared.rpe == null && cleared.cell === '—' && !cleared.pickerOpen,
          `${tag}: clear did not leave the completed row unrated (${JSON.stringify(cleared)})`);
        check(restCleared?.endsAt === rest1?.endsAt && restCleared?.id === rest1?.id, `${tag}: clearing effort restarted the rest timer`);
        check(JSON.stringify(cleared.others) === JSON.stringify(beforeClear), `${tag}: clearing effort altered another set`);
        await openEffortFromCell(page, 1);
        await page.click('#effortPickerScale [data-rir="2"]');
        await page.waitForTimeout(350);
        const rerated = await page.evaluate((selector) => {
          const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[1];
          const row = document.querySelector(selector);
          return {
            rir: stored?.rir, rpe: stored?.rpe, c: stored?.c,
            checked: !!row?.querySelector('.gym-check')?.checked,
            cell: row?.querySelector('.set-effort-btn')?.textContent?.trim() || '',
          };
        }, rowSelector(1));
        const restRerated = await restSnapshot(page);
        check(rerated.rir === 2 && rerated.rpe === 8 && rerated.c === true && rerated.checked && rerated.cell === '8',
          `${tag}: re-rating a completed set corrupted state (${JSON.stringify(rerated)})`);
        check(restRerated?.endsAt === rest1?.endsAt && restRerated?.id === rest1?.id, `${tag}: re-rating a completed set restarted rest`);
      }

      // Invalid/blank row: rating saves, inline error appears, no completion, no rest change.
      await openEffortFromCell(page, 3);
      await page.click('#effortPickerScale [data-rir="1"]');
      await page.waitForTimeout(350);
      const invalid = await page.evaluate((selector) => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[3];
        const row = document.querySelector(selector);
        const msg = row?.querySelector('.set-row-msg');
        return {
          rir: stored?.rir, rpe: stored?.rpe, c: stored?.c,
          checked: !!row?.querySelector('.gym-check')?.checked,
          message: msg && !msg.hidden ? msg.textContent.trim() : '',
          focusedCell: document.activeElement === row?.querySelector('.set-effort-btn'),
        };
      }, rowSelector(3));
      const rest4 = await restSnapshot(page);
      console.log(`${tag} invalid-auto`, JSON.stringify(invalid));
      check(invalid.rir === 1 && invalid.rpe === 9 && invalid.c !== true && !invalid.checked, `${tag}: invalid auto-complete changed completion (${JSON.stringify(invalid)})`);
      check(/Enter the weight\./.test(invalid.message), `${tag}: invalid auto-complete did not show the inline entry error (${invalid.message})`);
      check(invalid.focusedCell, `${tag}: focus did not return to the effort cell after invalid auto-complete`);
      check(rest4?.endsAt === rest1?.endsAt && rest4?.id === rest1?.id, `${tag}: invalid auto-complete changed the rest timer`);

      // Reload: settings and inline RPE state survive.
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      await enterCockpit(page, { day: 'mon' });
      await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 5000 });
      await page.waitForTimeout(350);
      const reloaded = await page.evaluate((selector) => {
        const card = document.querySelector('.cockpit-exercise[data-liftname="Barbell Bench Press"]');
        const row = document.querySelector(selector);
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[1];
        return {
          head: [...(card?.querySelectorAll('.set-rows-head .srh-lbl') || [])].map((n) => n.textContent.trim()).join('|'),
          cell: row?.querySelector('.set-effort-btn')?.textContent?.trim() || '',
          aria: row?.querySelector('.set-effort-btn')?.getAttribute('aria-label') || '',
          stored: { rir: stored?.rir, rpe: stored?.rpe, c: stored?.c },
          errors: [],
        };
      }, rowSelector(1));
      console.log(`${tag} reloaded`, JSON.stringify(reloaded));
      check(reloaded.head === 'Set|Prev|Weight|Reps|RPE|Done', `${tag}: RPE header did not survive reload (${reloaded.head})`);
      check(reloaded.cell === '8' && reloaded.aria === 'Set 2 effort: RPE 8 — 2 reps in reserve. Edit effort', `${tag}: RPE cell did not survive reload (${reloaded.cell}/${reloaded.aria})`);
      check(reloaded.stored.rir === 2 && reloaded.stored.rpe === 8 && reloaded.stored.c === true, `${tag}: stored rating/completion did not survive reload (${JSON.stringify(reloaded.stored)})`);
      check(errors.length === 0, `${tag}: browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  // =========================================================================
  // 1b) 390 Light — a failed local save keeps the picker open with an inline
  //     error, rolls back state and never completes/starts rest. Retry saves
  //     and completes exactly once.
  // =========================================================================
  {
    const tag = 'wlc05/390px/light/storage-failure';
    const { context, page, errors } = await makeContext(browser, {
      width: 390, theme: 'light',
      settings: { effortTrackingMode: 'rir', rateWarmupEffort: false, completeSetOnEffort: true },
    });
    try {
      await fillRow(page, 1, 80, 5);
      await page.evaluate((key) => {
        const write = Storage.prototype.setItem;
        window.__restoreWlc05Write = () => { Storage.prototype.setItem = write; };
        Storage.prototype.setItem = function (item, value) {
          if (item === key) throw new DOMException('WLC05 failure', 'QuotaExceededError');
          return write.call(this, item, value);
        };
      }, STORAGE_KEY);
      await openEffortFromCell(page, 1);
      await page.click('#effortPickerScale [data-rir="2"]');
      await page.waitForTimeout(420);
      const failed = await page.evaluate((selector) => {
        const root = document.getElementById('effortPicker');
        const error = document.getElementById('effortPickerError');
        const row = document.querySelector(selector);
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[1];
        return {
          pickerOpen: !!root?.classList.contains('active'),
          error: error && !error.hidden ? error.textContent.trim() : '',
          stored: { rir: stored?.rir, rpe: stored?.rpe, c: stored?.c },
          cell: row?.querySelector('.set-effort-btn')?.textContent?.trim() || '',
          checked: !!row?.querySelector('.gym-check')?.checked,
          restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
          restRaw: localStorage.getItem('hybrid_restTimer_v1'),
        };
      }, rowSelector(1));
      console.log(`${tag} failed-save`, JSON.stringify(failed));
      check(failed.pickerOpen, `${tag}: failed save dismissed the picker`);
      check(/Couldn.t save effort/.test(failed.error), `${tag}: failed save did not show an inline error (${failed.error})`);
      check(failed.stored.rir == null && failed.stored.rpe == null && failed.stored.c !== true,
        `${tag}: failed save mutated stored state (${JSON.stringify(failed.stored)})`);
      check(failed.cell === '—' && !failed.checked, `${tag}: failed save changed the inline cell or completed the set`);
      check(!failed.restActive && !failed.restRaw, `${tag}: failed save started rest`);

      await page.evaluate(() => window.__restoreWlc05Write());
      if (!(await page.evaluate(() => document.getElementById('effortPicker')?.classList.contains('active')))) {
        await openEffortFromCell(page, 1);
      }
      await page.click('#effortPickerScale [data-rir="2"]');
      await page.waitForTimeout(520);
      const retried = await page.evaluate((selector) => {
        const stored = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[1];
        const row = document.querySelector(selector);
        return {
          rir: stored?.rir, rpe: stored?.rpe, c: stored?.c,
          checked: !!row?.querySelector('.gym-check')?.checked,
          restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
          pickerOpen: !!document.getElementById('effortPicker')?.classList.contains('active'),
          cell: row?.querySelector('.set-effort-btn')?.textContent?.trim() || '',
        };
      }, rowSelector(1));
      console.log(`${tag} retried`, JSON.stringify(retried));
      check(retried.rir === 2 && retried.rpe === 8 && retried.c === true && retried.checked,
        `${tag}: retry did not save + complete once (${JSON.stringify(retried)})`);
      check(!retried.pickerOpen && retried.cell === '2', `${tag}: retry did not close/update the cell`);
      check(retried.restActive, `${tag}: retry completion did not start rest`);
      const unexpected = errors.filter((error) => !/Failed to save state locally|QuotaExceeded/i.test(error));
      check(unexpected.length === 0, `${tag}: browser errors: ${unexpected.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  // =========================================================================
  // 1c) Combined WLC-10 + WLC-05: inline effort on bodyweight, timed,
  //     assisted, band-resisted and mixed-mode cards in RIR (kg) and RPE
  //     (lbs), with the combined set-options sheet.
  // =========================================================================
  for (const cfg of [
    { mode: 'rir', unit: 'kg', tag: 'wlc05/combined/390px/light/rir-kg' },
    { mode: 'rpe', unit: 'lbs', tag: 'wlc05/combined/390px/light/rpe-lbs' },
  ]) {
    const { context, page, errors } = await makeContext(browser, {
      width: 390, theme: 'light',
      settings: {
        effortTrackingMode: cfg.mode, rateWarmupEffort: false, completeSetOnEffort: false,
        weightUnit: cfg.unit,
      },
      mutate: (state) => {
        state.settings.ui = {
          ...(state.settings.ui || {}),
          workout: { ...(state.settings.ui?.workout || {}), setRowHintDismissed: true },
        };
        const program = state.customPrograms[0];
        const names = ['Reverse Crunch', 'Plank', 'Pull-Up', 'Push-Up', 'Band Assisted Dip'];
        program.days.mon.lifts = [...names, ...program.days.mon.lifts.filter((name) => !names.includes(name))];
        for (const name of names) {
          program.prescriptions.mon[name] = { sets: name === 'Pull-Up' ? 3 : 1, reps: name === 'Plank' ? '' : '10', restSec: 0 };
        }
        state.weeks['5'].lifts.mon = {
          'Reverse Crunch': [{ w: '', r: '12', c: false, loadMode: 'bodyweight', bw: true }],
          Plank: [{ w: '', r: '', c: false, mode: 'time', sec: 45, loadMode: 'bodyweight', bw: true }],
          'Pull-Up': [
            { w: '', r: '8', c: false, loadMode: 'bodyweight', bw: true },
            { w: '', r: '6', c: false, loadMode: 'assisted', band: 'M', assistKg: '20' },
            { w: '10', r: '5', c: false, loadMode: 'weighted' },
          ],
          'Push-Up': [{ w: '20', r: '10', c: false, loadMode: 'banded', band: 'M' }],
          'Band Assisted Dip': [{ w: '', r: '8', c: false, loadMode: 'assisted', band: 'M', assistKg: '20' }],
          ...state.weeks['5'].lifts.mon,
        };
        state.weeks['5'].liftOrder.mon = [...names, ...(state.weeks['5'].liftOrder.mon || [])];
      },
    });
    const tag = cfg.tag;
    const rirLabel = cfg.mode === 'rpe' ? 'RPE' : 'RIR';
    const assist20 = cfg.unit === 'lbs' ? 'Assist 44.1lbs' : 'Assist 20kg';
    const band20 = cfg.unit === 'lbs' ? '44.1' : '20';
    try {
      const openLift = async (name) => {
        const card = page.locator(`.cockpit-exercise[data-liftname="${name}"]`);
        if (await card.evaluate((node) => node.classList.contains('collapsed'))) {
          await card.locator('.cockpit-header-clickzone').click();
          await page.waitForTimeout(170);
        }
        return card;
      };
      const readSet = (name, idx = 0) => page.evaluate(([lift, index]) => {
        const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        return state.weeks?.['5']?.lifts?.mon?.[lift]?.[index] || null;
      }, [name, idx]);
      const openCell = async (name, index = 0) => {
        await page.click(`.cockpit-exercise[data-liftname="${name}"] .cockpit-set-row[data-set-index="${index}"] .set-effort-btn`);
        await page.waitForSelector('#effortPicker.active');
        await page.waitForTimeout(230);
      };

      // Bodyweight reps, timed hold, mixed Pull-Up, band-resisted Push-Up and
      // assisted Dip headers/geometry all keep the inline effort cell.
      const expected = {
        'Reverse Crunch': `Set|Prev|Reps|${rirLabel}|Done`,
        Plank: `Set|Prev|Time|${rirLabel}|Done`,
        'Pull-Up': `Set|Prev|Load|Reps|${rirLabel}|Done`,
        'Push-Up': `Set|Prev|Band|Reps|${rirLabel}|Done`,
        'Band Assisted Dip': `Set|Prev|Assist|Reps|${rirLabel}|Done`,
      };
      for (const [name, expectedHead] of Object.entries(expected)) {
        const card = await openLift(name);
        if (!(await card.count())) { fail(`${tag}: ${name} card missing`); continue; }
        const layout = await card.evaluate((node) => {
          const headLabels = [...(node.querySelectorAll('.set-rows-head .srh-lbl') || [])].map((n) => n.textContent.trim());
          const rows = [...node.querySelectorAll('.cockpit-set-row')].map((row) => {
            const effort = row.querySelector('.set-effort-btn')?.getBoundingClientRect();
            const load = row.querySelector('.set-entry--weight')?.getBoundingClientRect();
            return {
              effort: effort ? { left: effort.left, width: effort.width, height: effort.height } : null,
              load: load ? { left: load.left, width: load.width } : null,
              height: row.getBoundingClientRect().height,
              weightInput: !!row.querySelector('.input-weight-node'),
              readonly: row.querySelector('.set-load-readonly')?.textContent?.trim() || '',
              overflow: row.scrollWidth - row.clientWidth,
            };
          });
          const header = [...(node.querySelectorAll('.set-rows-head .srh-lbl') || [])].map((label) => ({
            text: label.textContent.trim(),
            clipped: label.scrollWidth > label.clientWidth + 1,
          }));
          return {
            head: headLabels.join('|'),
            rows,
            header,
            rowOverflow: rows.reduce((max, row) => Math.max(max, row.overflow), 0),
            pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        console.log(`${tag} ${name}`, JSON.stringify({ ...layout, header: undefined }));
        check(layout.head === expectedHead, `${tag}: ${name} header is ${layout.head} (expected ${expectedHead})`);
        check(layout.header.every((label) => !label.clipped), `${tag}: ${name} header caption clips`);
        check(layout.rowOverflow <= 0 && layout.pageOverflow <= 1, `${tag}: ${name} overflows (${layout.rowOverflow}/${layout.pageOverflow})`);
        // 43.5px tolerance matches the other 44px target checks: Chromium can
        // report a nominal 44px cell fractionally lower (for example
        // 43.99997px) after layout/transform rounding.
        check(layout.rows.length > 0 && layout.rows.every((row) => row.effort && row.effort.width >= 43.5 && row.effort.height >= 43.5),
          `${tag}: ${name} effort cell is missing or below 44px (${JSON.stringify(layout.rows)})`);
        if (name === 'Pull-Up') {
          check(layout.rows.length === 3 && !layout.rows[0].weightInput && layout.rows[0].readonly === 'Bodyweight'
            && layout.rows[1].readonly === assist20 && !layout.rows[1].weightInput
            && layout.rows[2].weightInput && layout.rows[2].readonly === '',
            `${tag}: mixed Pull-Up rows are misclassified (${JSON.stringify(layout.rows)})`);
          const heights = layout.rows.map((row) => row.height);
          check(Math.max(...heights) - Math.min(...heights) <= 2,
            `${tag}: mixed Pull-Up rows have mismatched heights (${heights.join(', ')})`);
          const effortLeft = layout.rows.map((row) => row.effort.left);
          check(Math.max(...effortLeft) - Math.min(...effortLeft) <= 1,
            `${tag}: mixed Pull-Up effort cells are not aligned (${effortLeft.join(', ')})`);
          const loadLeft = layout.rows.map((row) => row.load.left);
          const loadWidth = layout.rows.map((row) => row.load.width);
          check(Math.max(...loadLeft) - Math.min(...loadLeft) <= 1 && Math.max(...loadWidth) - Math.min(...loadWidth) <= 1,
            `${tag}: mixed Pull-Up load cells are not aligned (${loadLeft.join(', ')} / ${loadWidth.join(', ')})`);
        }
        if (name === 'Push-Up') {
          check(layout.rows[0].weightInput && layout.rows[0].readonly === '', `${tag}: band-resisted Push-Up lost its band load field`);
        }
        if (name === 'Band Assisted Dip') {
          check(!layout.rows[0].weightInput && layout.rows[0].readonly === assist20,
            `${tag}: band-assisted Dip lost its Assist cell`);
        }
        if (name === 'Reverse Crunch' || name === 'Plank') {
          check(!layout.rows[0].weightInput && layout.rows[0].readonly === '',
            `${tag}: ${name} should have no Weight/readonly load cell`);
        }
      }

      // Reverse Crunch: rating bodyweight reps only touches effort.
      await openLift('Reverse Crunch');
      await openCell('Reverse Crunch', 0);
      const pickTitle = await page.evaluate(() => document.getElementById('effortPickerTitle')?.textContent?.trim());
      check(pickTitle === (cfg.mode === 'rpe' ? 'Effort for set 1' : 'Reps left in set 1'),
        `${tag}: bodyweight picker title is ${pickTitle}`);
      const pickerPolish = await page.evaluate(() => {
        const failure = document.getElementById('effortPickerFailure')?.getBoundingClientRect();
        const clear = document.getElementById('effortPickerClear')?.getBoundingClientRect();
        return {
          note: !!document.querySelector('#effortPicker .effort-picker-note'),
          clearText: document.getElementById('effortPickerClear')?.textContent?.trim() || '',
          clearAria: document.getElementById('effortPickerClear')?.getAttribute('aria-label') || '',
          sameRow: !!failure && !!clear && Math.abs(failure.top - clear.top) <= 1,
          failureWidth: Math.round(failure?.width || 0),
          clearWidth: Math.round(clear?.width || 0),
        };
      });
      check(!pickerPolish.note, `${tag}: picker still carries the redundant instructional note`);
      check(pickerPolish.clearText === 'Clear rating' && /leave unrated/.test(pickerPolish.clearAria)
        && pickerPolish.sameRow && pickerPolish.failureWidth >= 80 && pickerPolish.clearWidth >= 80,
      `${tag}: picker actions are not the compact side-by-side row (${JSON.stringify(pickerPolish)})`);
      // Combined set-options summary on an incomplete bodyweight row (before
      // rating auto-completes it, which freezes the completed-set snapshot).
      await page.keyboard.press('Escape');
      await page.waitForTimeout(180);
      await page.click('.cockpit-exercise[data-liftname="Reverse Crunch"] .set-num-lbl');
      await page.waitForSelector('#setSheet.active');
      await page.waitForTimeout(260);
      const rcSheet = await page.evaluate(() => ({
        loadLabels: [...document.querySelectorAll('#setSheetLoad button[data-mode]')].filter((b) => !b.hidden).map((b) => b.textContent.trim()).join('|'),
        summary: document.getElementById('setSheetEffortSummary')?.textContent?.trim() || '',
        editVisible: (document.getElementById('setSheetEditEffort')?.getBoundingClientRect().height || 0) >= 43.5,
        failureVisible: (document.querySelector('#setSheet [data-failure-toggle]')?.getBoundingClientRect().height || 0) >= 43.5,
        plates: !!document.querySelector('#setSheet [data-action="set-sheet-plates"]:not([hidden])'),
        overflow: document.getElementById('setSheet').scrollWidth - document.getElementById('setSheet').clientWidth,
      }));
      check(rcSheet.loadLabels === 'Weighted|Bodyweight|Band' && rcSheet.summary === 'Not rated'
        && rcSheet.editVisible && rcSheet.failureVisible && !rcSheet.plates && rcSheet.overflow <= 1,
      `${tag}: combined bodyweight set sheet is wrong (${JSON.stringify(rcSheet)})`);
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(220);

      await openCell('Reverse Crunch', 0);
      await page.click('#effortPickerScale [data-rir="2"]');
      await page.waitForTimeout(320);
      let rc = await readSet('Reverse Crunch');
      let rcCell = await page.locator('.cockpit-exercise[data-liftname="Reverse Crunch"] .set-effort-btn').innerText();
      check(rc.rir === 2 && rc.rpe === 8 && rc.c === true && rcCell.trim() === (cfg.mode === 'rpe' ? '8' : '2'),
        `${tag}: Reverse Crunch effort save is wrong (${JSON.stringify({ rir: rc.rir, rpe: rc.rpe, c: rc.c, cell: rcCell })})`);

      // Plank: timed row effort preserves mode/time and completes a valid hold.
      await openLift('Plank');
      await openCell('Plank', 0);
      await page.click('#effortPickerScale [data-rir="4"]');
      await page.waitForTimeout(320);
      const plank = await readSet('Plank');
      const plankCell = await page.locator('.cockpit-exercise[data-liftname="Plank"] .set-effort-btn').innerText();
      check(plank.rir === 4 && plank.rpe === 6 && plank.mode === 'time' && Number(plank.sec) === 45 && plank.c === true
        && plankCell.trim() === (cfg.mode === 'rpe' ? '6' : '4+'),
      `${tag}: timed Plank effort is wrong (${JSON.stringify({ rir: plank.rir, rpe: plank.rpe, mode: plank.mode, sec: plank.sec, cell: plankCell })})`);

      // Mixed Pull-Up: editing the middle assisted row changes only that set
      // and preserves bodyweight/weighted neighbours and the Assist display.
      const beforeMixed = await page.evaluate(() => {
        const sets = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Pull-Up'] || [];
        return [JSON.stringify(sets[0] || null), JSON.stringify(sets[2] || null)];
      });
      await openLift('Pull-Up');
      // Combined assisted set sheet is verified before rating freezes the
      // completed-set snapshot.
      await page.click('.cockpit-exercise[data-liftname="Pull-Up"] .cockpit-set-row[data-set-index="1"] .set-num-lbl');
      await page.waitForSelector('#setSheet.active');
      await page.waitForTimeout(260);
      const assistSheet = await page.evaluate((unit) => ({
        assistVisible: (() => { const w = document.getElementById('setSheetAssistWrap'); return !!w && !w.hidden; })(),
        assistUnit: document.getElementById('setSheetAssistUnit')?.textContent?.trim() || '',
        assistValue: document.getElementById('setSheetAssistValue')?.value || '',
        bandLabel: document.getElementById('setSheetBandLabel')?.textContent?.trim() || '',
        summary: document.getElementById('setSheetEffortSummary')?.textContent?.trim() || '',
        editVisible: (document.getElementById('setSheetEditEffort')?.getBoundingClientRect().height || 0) >= 43.5,
        plates: !!document.querySelector('#setSheet [data-action="set-sheet-plates"]:not([hidden])'),
        overflow: document.getElementById('setSheet').scrollWidth - document.getElementById('setSheet').clientWidth,
      }), cfg.unit);
      check(assistSheet.assistVisible && assistSheet.assistUnit === cfg.unit
        && assistSheet.assistValue === (cfg.unit === 'lbs' ? '44.1' : '20')
        && assistSheet.bandLabel === 'Band assistance'
        && assistSheet.summary === 'Not rated'
        && assistSheet.editVisible && !assistSheet.plates && assistSheet.overflow <= 1,
      `${tag}: combined assisted set sheet is wrong (${JSON.stringify(assistSheet)})`);
      await page.click('#setSheet .sheet-close-btn');
      await page.waitForTimeout(220);
      await openCell('Pull-Up', 1);
      await page.click('#effortPickerScale [data-rir="1.5"]');
      await page.waitForTimeout(320);
      const mixed = await page.evaluate(() => {
        const sets = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Pull-Up'] || [];
        const card = document.querySelector('.cockpit-exercise[data-liftname="Pull-Up"]');
        const row = card?.querySelector('.cockpit-set-row[data-set-index="1"]');
        return {
          rows: [JSON.stringify(sets[0] || null), JSON.stringify(sets[2] || null)],
          middle: { rir: sets[1]?.rir, rpe: sets[1]?.rpe, c: sets[1]?.c },
          assist: row?.querySelector('.set-load-readonly')?.textContent?.trim() || '',
          cell: row?.querySelector('.set-effort-btn')?.textContent?.trim() || '',
          weightInputs: card?.querySelectorAll('.input-weight-node').length || 0,
        };
      });
      check(JSON.stringify(mixed.rows) === JSON.stringify(beforeMixed),
        `${tag}: rating the assisted Pull-Up altered another set`);
      check(mixed.middle.rir === 1.5 && mixed.middle.rpe === 8.5 && mixed.middle.c === true,
        `${tag}: assisted Pull-Up effort save is wrong (${JSON.stringify(mixed.middle)})`);
      check(mixed.assist === assist20 && mixed.weightInputs === 1
        && mixed.cell === (cfg.mode === 'rpe' ? '8½' : '1½'),
      `${tag}: mixed Pull-Up display changed after rating (${JSON.stringify(mixed)})`);

      // Band-resisted Push-Up and band-assisted Dip keep their own load
      // identity while accepting the same inline effort mutation.
      await openLift('Push-Up');
      await openCell('Push-Up', 0);
      await page.click('#effortPickerScale [data-rir="2.5"]');
      await page.waitForTimeout(300);
      const push = await readSet('Push-Up');
      const pushRow = await page.evaluate(() => {
        const row = document.querySelector('.cockpit-exercise[data-liftname="Push-Up"] .cockpit-set-row');
        return {
          cell: row?.querySelector('.set-effort-btn')?.textContent?.trim() || '',
          weight: row?.querySelector('.input-weight-node')?.value || '',
          readonly: row?.querySelector('.set-load-readonly')?.textContent?.trim() || '',
          band: row?.getAttribute('data-band') || '',
        };
      });
      check(push.rir === 2.5 && push.rpe === 7.5 && push.loadMode === 'banded' && push.band === 'M' && push.assistKg === undefined
        && !pushRow.readonly && pushRow.weight === band20 && pushRow.band === 'M'
        && pushRow.cell === (cfg.mode === 'rpe' ? '7½' : '2½'),
      `${tag}: band-resisted Push-Up effort is wrong (${JSON.stringify({ stored: push, row: pushRow })})`);

      await openLift('Band Assisted Dip');
      await openCell('Band Assisted Dip', 0);
      await page.click('#effortPickerScale [data-rir="0"]');
      await page.waitForTimeout(300);
      const bandDip = await readSet('Band Assisted Dip');
      const bandDipRow = await page.evaluate(() => {
        const row = document.querySelector('.cockpit-exercise[data-liftname="Band Assisted Dip"] .cockpit-set-row');
        return {
          cell: row?.querySelector('.set-effort-btn')?.textContent?.trim() || '',
          readonly: row?.querySelector('.set-load-readonly')?.textContent?.trim() || '',
        };
      });
      check(bandDip.rir === 0 && bandDip.rpe === 10 && bandDip.assistKg === '20' && bandDip.c === true
        && bandDipRow.readonly === assist20 && bandDipRow.cell === (cfg.mode === 'rpe' ? '10' : '0'),
      `${tag}: band-assisted Dip effort is wrong (${JSON.stringify({ stored: bandDip, row: bandDipRow })})`);
      check(errors.length === 0, `${tag}: browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  // =========================================================================
  // 2) 320 Studio dark at 200% text — RPE + warm-up column geometry & picker.
  // =========================================================================
  {
    const tag = 'wlc05/320px/dark/200%';
    const { context, page, errors } = await makeContext(browser, {
      width: 320, theme: 'dark', zoom: true,
      settings: { effortTrackingMode: 'rpe', rateWarmupEffort: true, completeSetOnEffort: false },
    });
    try {
      const layout = await page.evaluate((selector) => {
        const card = document.querySelector('.cockpit-exercise[data-liftname="Barbell Bench Press"]');
        const head = card?.querySelector('.set-rows-head');
        const rows = [...(card?.querySelectorAll('.cockpit-set-row') || [])];
        const labels = [...(head?.querySelectorAll('.srh-lbl') || [])].map((label) => {
          const r = label.getBoundingClientRect();
          return { text: label.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, scrollWidth: label.scrollWidth, clientWidth: label.clientWidth };
        });
        const first = rows[0];
        return {
          head: labels.map((l) => l.text).join('|'),
          labels,
          areas: first ? getComputedStyle(first).gridTemplateAreas : '',
          rowOverflow: rows.map((row) => row.scrollWidth - row.clientWidth),
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          controls: [...(first?.querySelectorAll('.set-effort-btn, .input-weight-node, .input-set-value-node, .gym-check, .set-num-lbl') || [])]
            .map((control) => { const r = control.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }),
          headerOverlap: labels.some((a, i) => labels.slice(i + 1).some((b) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5
            && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5)),
        };
      }, rowSelector(0));
      console.log(`${tag} layout`, JSON.stringify(layout));
      check(layout.head === 'Set|Prev|Weight|Reps|RPE|Done', `${tag}: header is ${layout.head}`);
      check(/effort/.test(layout.areas || ''), `${tag}: row did not stack effort into the 200% grid (${layout.areas})`);
      check(layout.labels.every((label) => label.scrollWidth <= label.clientWidth + 1), `${tag}: a header caption clips`);
      check(!layout.headerOverlap, `${tag}: header captions overlap`);
      check(layout.rowOverflow.every((value) => value <= 0) && layout.pageOverflow <= 1, `${tag}: horizontal overflow (${layout.rowOverflow} / ${layout.pageOverflow})`);
      check(layout.controls.every((control) => control.w >= 43.5 && control.h >= 43.5), `${tag}: a row control is below 44px (${JSON.stringify(layout.controls)})`);

      await openEffortFromCell(page, 0);
      const picker = await page.evaluate(() => {
        const root = document.getElementById('effortPicker');
        const group = document.getElementById('effortPickerScale');
        const buttons = [...group.querySelectorAll('button')];
        const rects = buttons.map((b) => b.getBoundingClientRect());
        return {
          title: document.getElementById('effortPickerTitle')?.textContent?.trim(),
          labels: buttons.map((b) => b.textContent.trim()).join('|'),
          rows: [...new Set(rects.map((r) => Math.round(r.top)))].length,
          sheetOverflow: root.scrollWidth - root.clientWidth,
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          minWidth: Math.round(Math.min(...rects.map((r) => r.width))),
          minHeight: Math.round(Math.min(...rects.map((r) => r.height))),
        };
      });
      console.log(`${tag} picker`, JSON.stringify(picker));
      check(picker.title === 'Effort for set 1' && picker.labels === '10|9½|9|8½|8|7½|7|6½|6', `${tag}: RPE picker title/labels wrong (${picker.title}/${picker.labels})`);
      check(picker.sheetOverflow <= 1 && picker.pageOverflow <= 1, `${tag}: picker overflows at 200%`);
      check(picker.minWidth >= 43.5 && picker.minHeight >= 43.5, `${tag}: picker target below 44px`);
      check(picker.rows >= 2, `${tag}: picker scale did not wrap`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(220);
      await setSheetNumber(page, 0);
      const sheet = await page.evaluate(() => {
        const root = document.getElementById('setSheet');
        const edit = document.getElementById('setSheetEditEffort');
        const rect = edit?.getBoundingClientRect();
        return {
          summary: document.getElementById('setSheetEffortSummary')?.textContent?.trim(),
          editVisible: !!rect && rect.width > 0 && rect.height >= 43.5,
          overflow: root.scrollWidth - root.clientWidth,
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      console.log(`${tag} set-sheet`, JSON.stringify(sheet));
      check(sheet.summary === 'Not rated' && sheet.editVisible, `${tag}: set-options summary/button not visible at 200% (${JSON.stringify(sheet)})`);
      check(sheet.overflow <= 1 && sheet.pageOverflow <= 1, `${tag}: set sheet overflows at 200%`);
      await closeSetSheet(page);
      check(errors.length === 0, `${tag}: browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  // =========================================================================
  // 3) 412 Studio dark — Effort tracking Off hides the column, keeps stored
  //    rating for Set options/History, and hides the rest-dock rating action.
  // =========================================================================
  {
    const tag = 'wlc05/412px/dark/off';
    const { context, page, errors } = await makeContext(browser, {
      width: 412, theme: 'dark',
      settings: { effortTrackingMode: 'off', rateWarmupEffort: false, completeSetOnEffort: false },
      mutate: (state) => {
        const sets = state.weeks?.['5']?.lifts?.mon?.[LIFT];
        if (Array.isArray(sets) && sets[0]) {
          sets[0].rir = 2;
          sets[0].rpe = 8;
        }
      },
    });
    try {
      const offView = await page.evaluate((selector) => {
        const card = document.querySelector('.cockpit-exercise[data-liftname="Barbell Bench Press"]');
        const row = document.querySelector(selector);
        return {
          head: [...(card?.querySelectorAll('.set-rows-head .srh-lbl') || [])].map((n) => n.textContent.trim()).join('|'),
          cells: card?.querySelectorAll('.set-effort-btn').length || 0,
          hasEffortClass: card?.querySelectorAll('.set-row--has-effort').length || 0,
          rowOverflow: row ? row.scrollWidth - row.clientWidth : 0,
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0] || null,
        };
      }, rowSelector(0));
      console.log(`${tag} view`, JSON.stringify({ head: offView.head, cells: offView.cells, hasEffortClass: offView.hasEffortClass, stored: { rir: offView.stored.rir, rpe: offView.stored.rpe } }));
      check(offView.head === 'Set|Prev|Weight|Reps|Done', `${tag}: Off header is wrong (${offView.head})`);
      check(offView.cells === 0 && offView.hasEffortClass === 0, `${tag}: Off still rendered effort cells`);
      check(offView.rowOverflow <= 0 && offView.pageOverflow <= 1, `${tag}: Off row/page overflows`);
      check(offView.stored.rir === 2 && offView.stored.rpe === 8, `${tag}: switching Off deleted stored history`);

      // Stored rating remains visible/clearable in Set options; Off hides Edit only when unrated.
      await setSheetNumber(page, 0);
      const summary = await page.evaluate(() => ({
        text: document.getElementById('setSheetEffortSummary')?.textContent?.trim(),
        editHidden: document.getElementById('setSheetEditEffort')?.hasAttribute('hidden'),
        editVisible: (document.getElementById('setSheetEditEffort')?.getBoundingClientRect().height || 0) >= 43.5,
      }));
      console.log(`${tag} set-sheet-off`, JSON.stringify(summary));
      check(summary.text === 'RIR 2' && !summary.editHidden && summary.editVisible, `${tag}: Off set-options stored rating/Edit state is wrong (${JSON.stringify(summary)})`);
      await page.click('#setSheetEditEffort');
      await page.waitForSelector('#effortPicker.active');
      await page.waitForTimeout(240);
      const selected = await page.evaluate(() => [...document.querySelectorAll('#effortPickerScale [aria-pressed="true"]')].map((b) => b.getAttribute('data-rir')));
      check(selected.length === 1 && selected[0] === '2', `${tag}: Off set-options edit did not preselect stored RIR 2 (${JSON.stringify(selected)})`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(220);
      check((await page.evaluate(() => document.activeElement?.id || '')) === 'setSheetEditEffort', `${tag}: closing the Off picker did not restore Edit effort focus`);
      await closeSetSheet(page);

      // Start a rest by ticking a row: Off hides the dock rating action.
      await fillRow(page, 1, 80, 5);
      await page.evaluate((selector) => {
        document.querySelector(selector)?.querySelector('.gym-check')?.click();
      }, rowSelector(1));
      await page.waitForTimeout(500);
      const rest = await page.evaluate(() => ({
        active: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        rowHidden: !!document.getElementById('restRatingRow')?.hidden,
        rateBtnHidden: !!document.getElementById('restRateBtn')?.closest('[hidden]'),
        stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.lifts?.mon?.['Barbell Bench Press']?.[0]?.rir,
      }));
      console.log(`${tag} rest-off`, JSON.stringify(rest));
      check(rest.active, `${tag}: ticking did not start rest`);
      check(rest.rowHidden && rest.rateBtnHidden, `${tag}: Off left the rest-dock rating action visible`);
      check(rest.stored === 2, `${tag}: Off rest/tick touched the stored rating`);
      check(errors.length === 0, `${tag}: browser errors: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  failures.forEach((message) => console.error(`FAIL: ${message}`));
  process.exit(1);
}
console.log('wlc05-effort-browser-check: PASS — inline RIR/RPE, picker, settings, auto-complete and Off/RPE geometry.');
