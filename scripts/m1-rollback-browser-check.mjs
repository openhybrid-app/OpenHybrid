// =============================================================================
// M1.3 ROLLBACK BROWSER CHECK
//
// Injects real localStorage quota and IndexedDB slice failures into the live
// UI and proves the committed state, visible DOM/counters, rest timer, PR
// evidence, drafts and activity streams stay consistent without a reload.
// Covers: set complete, effort rating, exercise add, workout start, equipment
// profile, History delete/rename/edit, FIT import/attach/detach, archived-week
// slice failure, and retry after freeing space.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { requiredFitFixtures } from './lib/fit-fixture.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY,
  SYNTHETIC_CLOCK_MS, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';
import { settingsCategoryForPage } from '../js/settings/categories.js';
import { enterCockpit } from './cockpit-entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const STORAGE_KEY = SYNTHETIC_STORAGE_KEY;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label, detail = '') => {
  if (condition) console.log(`  ok · ${label}${detail ? ` (${detail})` : ''}`);
  else { failures.push(label); console.error(`FAIL: ${label}${detail ? ` (${detail})` : ''}`); }
};

async function installFailureHooks(context) {
  await context.addInitScript(() => {
    const origSetItem = Storage.prototype.setItem;
    window.__m1OrigSetItem = origSetItem;
    window.__m1FailWrites = false;
    Storage.prototype.setItem = function setItem(key, value) {
      if (window.__m1FailWrites && key === 'hybrid_engine_v2_state') {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      return origSetItem.call(this, key, value);
    };
    const origPut = IDBObjectStore.prototype.put;
    window.__m1OrigIdbPut = origPut;
    window.__m1FailSliceWrites = false;
    IDBObjectStore.prototype.put = function put(value, key) {
      if (window.__m1FailSliceWrites && (this.name === 'archivedWeeks' || this.name === 'recordings')) {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      const request = origPut.call(this, value, key);
      if (window.__m1AbortSliceTxOnce && (this.name === 'archivedWeeks' || this.name === 'recordings')) {
        window.__m1AbortSliceTxOnce = false;
        try { this.transaction.abort(); } catch { /* abort after put */ }
      }
      return request;
    };
  });
}

async function setFail(page, on) {
  await page.evaluate((value) => { window.__m1FailWrites = value; }, on);
}
async function setSliceFail(page, on) {
  await page.evaluate((value) => { window.__m1FailSliceWrites = value; }, on);
}

async function readStored(page, key = STORAGE_KEY) {
  return page.evaluate(async (storageKey) => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed?.storageSplitVersion === 1 && parsed?.storageSliceToken) {
      const { readSplitSnapshotState } = await import('/js/state/split-storage.js');
      const loaded = await readSplitSnapshotState(parsed);
      if (loaded?.ok) return loaded.state;
    }
    return parsed;
  }, key);
}

async function waitToastContains(page, text, timeout = 8000) {
  try { await page.waitForFunction((needle) => (document.getElementById('sysToast')?.textContent || '').includes(needle), text, { timeout }); }
  catch (error) {
    console.error('DEBUG toast wait failed:', await page.evaluate(() => ({ toast: document.getElementById('sysToast')?.textContent, fail: window.__m1FailWrites, html: document.getElementById('sysToast')?.outerHTML })));
    throw error;
  }
}

async function newSyntheticPage({ mutate = null } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 900 }, timezoneId: SYNTHETIC_TIMEZONE,
  });
  await installFailureHooks(context);
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  // Add one archived week so slice failure injection can edit a nested note.
  const archived = structuredClone(state.weeks['4']);
  archived.notes = { ...(archived.notes || {}), mon: 'Archive note original' };
  state.weeks['arch:synth:archive'] = archived;
  if (mutate) mutate(state);
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard'));
  return { context, page, errors, state };
}

const scratch = [];

try {
  // ── 1. Set completion failure rolls back the tick, rest timer and PR evidence
  {
    const { context, page, errors } = await newSyntheticPage();
    await enterCockpit(page, { day: 'mon' });
    if (await page.locator('#startWorkoutBtn').isVisible()) await page.click('#startWorkoutBtn');
    await page.waitForSelector('#cockpitActiveHead:not([hidden])');
    const lift = 'Barbell Bench Press';
    const row = `.cockpit-exercise[data-liftname="${lift}"] .cockpit-set-row[data-set-index="0"]`;
    await page.fill(`${row} .input-weight-node`, '140');
    await page.fill(`${row} .input-reps-node`, '5');
    await page.locator(`${row} .input-reps-node`).dispatchEvent('change');
    await page.waitForTimeout(120);
    await setFail(page, true);
    await page.click(`${row} .gym-check`);
    await waitToastContains(page, 'Device storage is full');
    await page.waitForTimeout(250);
    const failed = await page.evaluate(async ({ selector, lift, key }) => {
      const stateMod = await import('/js/state.js');
      const set = stateMod.appState.weeks?.['5']?.lifts?.mon?.[lift]?.[0] || {};
      const rowEl = document.querySelector(selector);
      return {
        stored: JSON.parse(localStorage.getItem(key) || '{}').weeks?.['5']?.lifts?.mon?.[lift]?.[0] || {},
        liveC: set.c === true,
        liveRir: set.rir ?? null,
        checked: !!rowEl?.querySelector('.gym-check')?.checked,
        completeClass: !!rowEl?.classList.contains('is-complete'),
        prBadge: !!rowEl?.querySelector('.pr-badge'),
        isPrClass: !!rowEl?.classList.contains('is-pr'),
        announcer: document.getElementById('workoutLiveAnnouncer')?.textContent || '',
        restActive: !!document.getElementById('cockpitTimerBar')?.classList.contains('active'),
        toast: document.getElementById('sysToast')?.textContent || '',
        toastError: document.getElementById('sysToast')?.style?.background || '',
      };
    }, { selector: row, lift, key: STORAGE_KEY });
    ok(!failed.liveC && !failed.stored.c, 'failed set completion is rolled back in live and stored state');
    ok(failed.checked === false && failed.completeClass === false, 'failed set tick is visibly unchecked after rollback');
    ok(failed.prBadge === false && failed.isPrClass === false, 'failed set leaves no PR badge');
    ok(!/New personal record/i.test(failed.announcer), 'failed set clears the PR live announcement');
    ok(failed.restActive === false, 'failed set does not leave a rest timer running');
    ok(/Device storage is full/.test(failed.toast), 'failed write keeps the actionable storage error toast');
    ok(!/Saved on this device|Added:|✓/.test(failed.toast), 'failed write does not show a success toast');
    ok(/var\(--accent-red\)|rgb\(/.test(failed.toastError), 'storage failure toast uses the error tone');

    await setFail(page, false);
    await page.click(`${row} .gym-check`);
    await page.waitForFunction(async ({ lift }) => {
      const stateMod = await import('/js/state.js');
      return stateMod.appState.weeks?.['5']?.lifts?.mon?.[lift]?.[0]?.c === true;
    }, { lift }, { timeout: 8000 });
    const retried = await readStored(page);
    ok(retried.weeks?.['5']?.lifts?.mon?.[lift]?.[0]?.c === true, 'retrying the set after freeing space succeeds');
    ok(errors.length === 0, `no page errors during set rollback (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 2. Effort rating failure keeps the picker open with inline error ──────
  {
    const { context, page, errors } = await newSyntheticPage();
    await enterCockpit(page, { day: 'mon' });
    const lift = 'Barbell Bench Press';
    const row = `.cockpit-exercise[data-liftname="${lift}"] .cockpit-set-row[data-set-index="0"]`;
    await page.click(`${row} .set-effort-btn`);
    await page.waitForSelector('#effortPicker.active');
    await setFail(page, true);
    await page.click('#effortPickerScale [data-rir="1.5"]');
    await page.waitForFunction(() => /Couldn’t save effort|Device storage is full/.test(document.getElementById('sysToast')?.textContent || '') || /Couldn’t save effort/.test(document.getElementById('effortPickerError')?.textContent || ''), null, { timeout: 8000 });
    await page.waitForTimeout(250);
    const failed = await page.evaluate(async ({ lift, key }) => {
      const stateMod = await import('/js/state.js');
      const set = stateMod.appState.weeks?.['5']?.lifts?.mon?.[lift]?.[0] || {};
      return {
        pickerOpen: !!document.getElementById('effortPicker')?.classList.contains('active'),
        error: document.getElementById('effortPickerError')?.textContent || '',
        toast: document.getElementById('sysToast')?.textContent || '',
        liveRir: set.rir ?? null,
        storedRir: (JSON.parse(localStorage.getItem(key) || '{}').weeks?.['5']?.lifts?.mon?.[lift]?.[0] || {}).rir ?? null,
      };
    }, { lift, key: STORAGE_KEY });
    ok(failed.liveRir == null && failed.storedRir == null, 'failed effort rating does not persist a rating');
    ok(failed.pickerOpen, 'failed effort rating keeps the picker open for retry');
    ok(/Couldn’t save effort/.test(failed.error), 'effort picker shows its inline recovery error', failed.error.trim());
    await setFail(page, false);
    await page.click('#effortPickerScale [data-rir="1.5"]');
    await page.waitForFunction(() => !document.getElementById('effortPicker')?.classList.contains('active'), null, { timeout: 8000 });
    ok((await readStored(page)).weeks?.['5']?.lifts?.mon?.[lift]?.[0]?.rir === 1.5, 'retrying effort saves the requested rating');
    ok(errors.length === 0, `no page errors during effort rollback (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 3. Exercise add failure removes the new DOM card and state entry ─────
  {
    const { context, page, errors } = await newSyntheticPage();
    await enterCockpit(page, { day: 'mon' });
    await page.click('#view-workout [data-action="open-add-exercise"]');
    await page.waitForSelector('#addExerciseModal.active');
    await page.fill('#elSearchInput', 'Goblet Squat');
    await page.waitForTimeout(180);
    const pick = page.locator('#elList [data-action="el-pick"][data-exname="Goblet Squat"]').first();
    ok(await pick.count() === 1, 'exercise picker finds Goblet Squat');
    await setFail(page, true);
    await pick.click();
    await waitToastContains(page, 'Device storage is full');
    await page.waitForTimeout(260);
    const failed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      return {
        live: !!stateMod.appState.weeks?.['5']?.lifts?.mon?.['Goblet Squat'],
        card: !!document.querySelector('.cockpit-exercise[data-liftname="Goblet Squat"]'),
        order: stateMod.appState.weeks?.['5']?.liftOrder?.mon?.includes('Goblet Squat') || false,
        toast: document.getElementById('sysToast')?.textContent || '',
      };
    });
    ok(!failed.live && !failed.card && !failed.order, 'failed exercise add leaves no state, order or cockpit card');
    ok(/Device storage is full/.test(failed.toast) && !/Added:/.test(failed.toast), 'failed exercise add shows storage error, not Added');
    await setFail(page, false);
    await page.click('#view-workout [data-action="open-add-exercise"]');
    await page.waitForSelector('#addExerciseModal.active');
    await page.fill('#elSearchInput', 'Goblet Squat');
    await page.waitForTimeout(180);
    await page.locator('#elList [data-action="el-pick"][data-exname="Goblet Squat"]').first().click();
    await page.waitForTimeout(350);
    ok(!!(await readStored(page)).weeks?.['5']?.lifts?.mon?.['Goblet Squat'], 'retrying exercise add persists it');
    ok(errors.length === 0, `no page errors during exercise add rollback (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 4. Workout start failure leaves no timer or in-progress session ──────
  {
    const { context, page, errors } = await newSyntheticPage();
    await setFail(page, true);
    await page.evaluate(async () => {
      const app = await import('/js/app.js');
      await app.startHomeWorkout('mon');
    });
    await waitToastContains(page, 'Device storage is full');
    await page.waitForTimeout(250);
    const failed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      return {
        status: stateMod.appState.weeks?.['5']?.sessionStatus?.mon || null,
        timerStart: localStorage.getItem('hybrid_workoutStartTime'),
        timerKey: localStorage.getItem('hybrid_workoutSessionKey'),
        storedStatus: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').weeks?.['5']?.sessionStatus?.mon || null,
        toast: document.getElementById('sysToast')?.textContent || '',
      };
    });
    ok(failed.status == null && failed.storedStatus == null, 'failed workout start leaves no in-progress session');
    ok(failed.timerStart == null && failed.timerKey == null, 'failed workout start does not start the session timer');
    ok(/Device storage is full/.test(failed.toast), 'failed workout start reports actionable storage error');
    await setFail(page, false);
    await page.evaluate(async () => {
      const app = await import('/js/app.js');
      await app.startHomeWorkout('mon');
    });
    await page.waitForFunction(() => localStorage.getItem('hybrid_workoutStartTime') != null, null, { timeout: 8000 });
    ok((await readStored(page)).weeks?.['5']?.sessionStatus?.mon === 'in_progress', 'retrying workout start persists in-progress and starts the timer');
    ok(errors.length === 0, `no page errors during workout start rollback (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 5. Equipment profile toggle failure reverts checkbox and state ────────
  {
    const { context, page, errors } = await newSyntheticPage();
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay.active');
    const category = settingsCategoryForPage('once.equipment');
    await page.click(`#settingsPageHost [data-action="open-settings-category"][data-context="${category.id}"]`);
    await page.waitForSelector(`#settingsPageHost [data-action="open-settings-page"][data-context="once.equipment"]`);
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="once.equipment"]');
    await page.waitForSelector('#settingsPageHost .s-page');
    const before = await page.locator('[data-equipment="kettlebells"]').isChecked();
    await setFail(page, true);
    await page.locator('[data-equipment="kettlebells"]').evaluate((el) => el.click());
    await waitToastContains(page, 'Device storage is full');
    await page.waitForTimeout(260);
    const failed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const active = stateMod.appState.settings.equipmentProfiles.find((p) => p.id === stateMod.appState.settings.activeEquipmentProfileId);
      return {
        checked: !!document.querySelector('[data-equipment="kettlebells"]')?.checked,
        live: !!active?.equipment?.kettlebells,
        stored: !!JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings?.equipment?.kettlebells,
        toast: document.getElementById('sysToast')?.textContent || '',
      };
    });
    ok(failed.checked === before && failed.live === before && failed.stored === before,
      'failed equipment toggle reverts the checkbox and state', `before=${before}`);
    ok(/Device storage is full/.test(failed.toast) && !/Equipment updated|Saved on this device/i.test(failed.toast),
      'failed equipment toggle does not show a success toast');
    ok(errors.length === 0, `no page errors during equipment rollback (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 6. Archived-week slice failure rolls back live state and slice row ────
  {
    const { context, page, errors } = await newSyntheticPage();
    const failed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      window.__m1FailSliceWrites = true;
      stateMod.appState.weeks['arch:synth:archive'].notes.mon = 'Edited note unsaved';
      split.markArchivedWeekDirty('arch:synth:archive');
      const result = await stateMod.saveStateToLocalStorage(true);
      window.__m1FailSliceWrites = false;
      const slices = await split.readTokenSlices(JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).storageSliceToken);
      return {
        result,
        liveNote: stateMod.appState.weeks['arch:synth:archive']?.notes?.mon || null,
        sliceNote: slices.archivedWeeks?.['arch:synth:archive']?.notes?.mon || null,
        toast: document.getElementById('sysToast')?.textContent || '',
      };
    });
    ok(failed.result === false, 'slice write failure reports save failure');
    ok(failed.liveNote === 'Archive note original', 'slice failure restores the archived week in live state');
    ok(failed.sliceNote === 'Archive note original', 'slice failure leaves the previously committed slice row intact');
    ok(/Device storage is full/.test(failed.toast), 'slice failure shows the storage error toast');

    const retried = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      stateMod.appState.weeks['arch:synth:archive'].notes.mon = 'Edited note persisted';
      split.markArchivedWeekDirty('arch:synth:archive');
      const result = await stateMod.saveStateToLocalStorage(true);
      const slices = await split.readTokenSlices(JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).storageSliceToken);
      return { result, sliceNote: slices.archivedWeeks?.['arch:synth:archive']?.notes?.mon || null };
    });
    ok(retried.result === true && retried.sliceNote === 'Edited note persisted', 'retrying archived edit persists the slice row');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function');
    const reloaded = await readStored(page);
    ok(reloaded.weeks?.['arch:synth:archive']?.notes?.mon === 'Edited note persisted', 'reload shows the retried archived edit');
    ok(errors.length === 0, `no page errors during slice rollback (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 6b. Failed localStorage root commit after slice write rolls slices back ─
  {
    const { context, page, errors } = await newSyntheticPage();
    const failed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      const beforeRoot = localStorage.getItem('hybrid_engine_v2_state');
      window.__m1FailWrites = true;
      try {
        stateMod.appState.weeks['arch:synth:archive'].notes.mon = 'Slice wrote but root failed';
        split.markArchivedWeekDirty('arch:synth:archive');
        const result = await stateMod.saveStateToLocalStorage(true);
        const parsedRoot = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
        const slices = await split.readTokenSlices(parsedRoot.storageSliceToken);
        return {
          result,
          rootUnchanged: localStorage.getItem('hybrid_engine_v2_state') === beforeRoot,
          liveNote: stateMod.appState.weeks?.['arch:synth:archive']?.notes?.mon || null,
          sliceNote: slices.archivedWeeks?.['arch:synth:archive']?.notes?.mon || null,
          toast: document.getElementById('sysToast')?.textContent || '',
        };
      } finally {
        window.__m1FailWrites = false;
      }
    });
    ok(failed.result === false, 'failed compact root after slice write reports save failure');
    ok(failed.rootUnchanged, 'failed compact root leaves the committed compact snapshot intact');
    ok(failed.sliceNote === 'Archive note original', 'failed compact root rolls the slice row back to committed content', String(failed.sliceNote));
    ok(failed.liveNote === 'Archive note original', 'failed compact root restores live archived state', String(failed.liveNote));
    ok(/Device storage is full/.test(failed.toast), 'failed compact root shows the storage error toast');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function');
    const reloaded = await readStored(page);
    ok(reloaded.weeks?.['arch:synth:archive']?.notes?.mon === 'Archive note original',
      'reload after failed compact root shows the original archived history');
    const retried = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      stateMod.appState.weeks['arch:synth:archive'].notes.mon = 'Root retry committed';
      split.markArchivedWeekDirty('arch:synth:archive');
      const result = await stateMod.saveStateToLocalStorage(true);
      const parsedRoot = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const slices = await split.readTokenSlices(parsedRoot.storageSliceToken);
      return { result, sliceNote: slices.archivedWeeks?.['arch:synth:archive']?.notes?.mon || null };
    });
    ok(retried.result === true && retried.sliceNote === 'Root retry committed', 'retrying after freeing space commits slices and root together');
    ok(errors.length === 0, `no page errors during root-after-slice rollback (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 6c. Aborted IndexedDB slice transaction rolls back live state cleanly ──
  {
    const { context, page, errors } = await newSyntheticPage();
    const failed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const split = await import('/js/state/split-storage.js');
      window.__m1AbortSliceTxOnce = true;
      stateMod.appState.weeks['arch:synth:archive'].notes.mon = 'Aborted transaction edit';
      split.markArchivedWeekDirty('arch:synth:archive');
      const result = await stateMod.saveStateToLocalStorage(true);
      const root = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
      const slices = await split.readTokenSlices(root.storageSliceToken);
      return {
        result,
        liveNote: stateMod.appState.weeks?.['arch:synth:archive']?.notes?.mon || null,
        sliceNote: slices.archivedWeeks?.['arch:synth:archive']?.notes?.mon || null,
        toast: document.getElementById('sysToast')?.textContent || '',
      };
    });
    ok(failed.result === false, 'aborted slice transaction reports save failure');
    ok(failed.liveNote === 'Archive note original' && failed.sliceNote === 'Archive note original',
      'aborted slice transaction leaves live state and committed slice row unchanged');
    ok(/Device storage is full/.test(failed.toast), 'aborted slice transaction shows actionable storage error');
    ok(errors.length === 0, `no page errors during aborted slice transaction (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 7. History delete, rename and saved-workout edit failures ─────────────
  {
    const { context, page, errors } = await newSyntheticPage();
    await page.click('#view-home [data-action="open-activities"]');
    await page.waitForSelector('#activitiesScreen .activity-history-row');
    const initialRows = await page.locator('.activity-history-row').count();
    ok(initialRows > 0, 'History lists synthetic activities', `rows=${initialRows}`);
    // Rename failure.
    await page.locator('.activity-history-row--strength').first().click();
    await page.waitForSelector('.activity-detail-shell');
    await page.click('.activity-detail-shell [data-action="rename-activity"]');
    await page.waitForSelector('.activity-rename-dialog');
    await page.fill('[data-rename-input]', 'Renamed but unsaved');
    await setFail(page, true);
    await page.click('[data-rename-save]');
    await waitToastContains(page, 'Device storage is full');
    await page.waitForSelector('.activity-rename-dialog', { state: 'detached' });
    await page.waitForTimeout(260);
    const renameFailed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const titles = Object.values(stateMod.appState.activityTitles || {}).map((v) => v?.title || '');
      return {
        title: document.querySelector('.studio-recap-head h2, .recap-title')?.textContent || document.querySelector('#activitiesContent')?.innerText?.slice(0, 80) || '',
        titles,
        toast: document.getElementById('sysToast')?.textContent || '',
      };
    });
    ok(!renameFailed.titles.includes('Renamed but unsaved'), 'failed rename persists no custom title');
    ok(!renameFailed.title.includes('Renamed but unsaved'), 'failed rename repaints the original History title');
    ok(/Device storage is full/.test(renameFailed.toast), 'failed rename keeps the storage error toast');

    // Saved-workout edit failure keeps the explicit draft open for retry.
    await page.click('#activitiesBack');
    await page.waitForSelector('#activitiesScreen .activity-history-row');
    await page.locator('.activity-history-row--strength').first().click();
    await page.waitForSelector('.activity-detail-shell');
    await page.click('.recap-actions [data-action="edit-activity"]');
    await page.waitForSelector('#editSavedSheet.active');
    const beforeNotes = await page.locator('#editSavedNotes').inputValue();
    await page.fill('#editSavedNotes', 'Draft kept after failure');
    await page.click('#editSavedSheet [data-action="save-edit-saved"]');
    await waitToastContains(page, 'Device storage is full');
    await page.waitForTimeout(260);
    const editFailed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const week = Object.values(stateMod.appState.weeks || {}).find((w) => w?.sessionId === 'str_edit' || w?.lifts?.mon?.['Bench Press']);
      return {
        sheetOpen: !!document.getElementById('editSavedSheet')?.classList.contains('active'),
        input: document.getElementById('editSavedNotes')?.value || '',
        liveNotes: week?.notes?.mon || Object.values(week?.notes || {})[0] || '',
      };
    });
    ok(editFailed.sheetOpen, 'failed saved-workout edit keeps the draft sheet open');
    ok(editFailed.input === 'Draft kept after failure', 'failed saved-workout edit preserves the typed draft');
    ok(editFailed.liveNotes !== 'Draft kept after failure', 'failed saved-workout edit does not persist the draft');
    await setFail(page, false);
    await page.click('#editSavedSheet [data-action="save-edit-saved"]');
    await page.waitForFunction(() => !document.getElementById('editSavedSheet')?.classList.contains('active'), null, { timeout: 8000 });
    await page.waitForTimeout(180);
    const editedStored = await readStored(page);
    const hasEdited = Object.values(editedStored.weeks || {}).some((week) => Object.values(week?.notes || {}).includes('Draft kept after failure'));
    ok(hasEdited, 'retrying the saved-workout edit persists the notes');
    void beforeNotes;

    // Delete failure keeps the activity, row and detail intact.
    await page.click('#activitiesBack');
    await page.waitForTimeout(250);
    const beforeDel = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const count = (s) => Object.values(s.weeks || {}).reduce((n, w) => n + Object.values(w?.sessionStatus || {}).filter(v => v === 'finished' || v === 'in_progress').length, 0);
      return { rows: document.querySelectorAll('.activity-history-row').length, days: count(stateMod.appState), first: document.querySelector('.activity-history-row--strength')?.innerText?.slice(0,80) };
    });
    await page.locator('.activity-history-row--strength').first().click();
    await page.waitForSelector('.activity-detail-shell');
    await page.evaluate(() => document.querySelector('#activitiesScreen [data-action="delete-activity"]')?.click());
    await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
    await setFail(page, true);
    await page.click('.cmodal-overlay [data-cm="ok"]');
    await waitToastContains(page, 'Device storage is full');
    await page.waitForTimeout(300);
    const deleteFailed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      return {
        rows: document.querySelectorAll('.activity-history-row').length,
        detail: !!document.querySelector('.activity-detail-shell'),
        selected: !!document.querySelector('.activity-detail-shell .recap-title'),
        screenVisible: getComputedStyle(document.getElementById('activitiesScreen')).display,
        detailTitle: document.querySelector('.studio-recap-head h2, .recap-title')?.textContent || '',
        undoBar: !!document.querySelector('#activityUndoBar.show'),
        archiveWeeks: Object.keys(stateMod.appState.weeks || {}).length,
        days: Object.values(stateMod.appState.weeks || {}).reduce((n, w) => n + Object.values(w?.sessionStatus || {}).filter(v => v === 'finished' || v === 'in_progress').length, 0),
        toast: document.getElementById('sysToast')?.textContent || '',
      };
    });
    ok(deleteFailed.detail, 'failed activity delete keeps the open detail');
    ok(deleteFailed.detailTitle.length > 0 || /Push \+ Easy Run|Upper Strength|Lower Strength/.test(await page.locator('#activitiesContent').innerText()),
      'failed activity delete keeps the activity content visible');
    ok(!deleteFailed.undoBar, 'failed activity delete offers no undo bar for an undone deletion');
    ok(/Device storage is full/.test(deleteFailed.toast), 'failed activity delete keeps the storage error toast');
    await page.click('#activitiesBack');
    await page.waitForTimeout(250);
    ok(await page.locator('.activity-history-row').count() === initialRows, 'failed activity delete keeps every History row');
    ok(errors.length === 0, `no page errors during History rollbacks (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 8. FIT import/attach/detach failures preserve streams and linked state ─
  {
    const fixtures = requiredFitFixtures();
    const rest = { title: 'Rest', desc: '', runs: 'Rest', lifts: [] };
    const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { ...rest }]));
    days.tue = { title: 'Lower A', desc: '', runs: 'Rest', lifts: ['Back Squat'] };
    const program = {
      id: 'activity_program', name: 'Activity Test', totalWeeks: 4, days,
      weeklyVolModifiers: Object.fromEntries(['1', '2', '3', '4'].map((week) => [week, { sets: 3, reps: 5 }])),
    };
    const seeded = {
      schemaVersion: 21, currentWeek: '1', activeProgramId: program.id, activeActivationId: 'act_activity',
      customPrograms: [program], customExercises: [], activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
      settings: { sex: 'male', name: 'Athlete', onboardingComplete: true, theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon' },
      bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], routines: [], libraryFolders: [],
      weeks: {
        'arch:test:strength': {
          activationId: 'act_activity', programId: program.id, sessionId: 'str_lower_a', sessionTitle: 'Lower A', source: 'manual',
          dates: { tue: '2026-12-15' }, lifts: { tue: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
          liftOrder: { tue: ['Back Squat'] }, liftMeta: { tue: {} }, sessionStatus: { tue: 'finished' },
          gymStats: { tue: { time: '45:00', avgHR: '120' } }, runs: {}, runSessions: {}, notes: { tue: 'Good session' }, gymRpe: { tue: '' },
        },
      },
    };
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 900 }, timezoneId: 'Australia/Sydney' });
    await installFailureHooks(context);
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(seeded)]);
    await context.addInitScript(pinClock, Date.UTC(2026, 11, 19, 10, 0, 0));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard'));
    await page.locator('#view-home [data-action="open-activities"]').click();
    await page.waitForSelector('#activitiesScreen .activity-history-row');

    // Attach failure: no recording/week mutation and no stream left behind.
    await page.locator('#fitUpload').setInputFiles({
      name: fixtures.f45.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.f45.buffer),
    });
    await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
    const modeSelect = page.locator('.fit-imp-item').first().locator('[data-import-mode]');
    const options = await modeSelect.locator('option').allTextContents();
    ok(options.some((label) => label.includes('Attach to')), 'FIT preview offers attach for same-date workout', options.join(' | '));
    await modeSelect.selectOption({ index: 1 });
    await setFail(page, true);
    await page.locator('[data-import-submit]').click();
    await page.waitForFunction(() => /could not save|could not be saved|Nothing was imported/i.test(document.getElementById('sysToast')?.textContent || '') || /could not save/i.test(document.body.innerText), null, { timeout: 12000 });
    await page.waitForTimeout(280);
    const attachFailed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const db = await import('/js/db.js');
      return {
        recordings: Object.keys(stateMod.appState.activityRecordings || {}).length,
        streamKeys: (await db.getAllActivityStreamKeys()).length,
        recorded: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').activityRecordings,
        actionMenu: !!document.querySelector('.fit-imp-dialog'),
      };
    });
    ok(attachFailed.recordings === 0 && attachFailed.streamKeys === 0, 'failed FIT attach writes no recording or stream');
    ok(!attachFailed.recorded || Object.keys(attachFailed.recorded || {}).length === 0, 'failed FIT attach keeps stored compact state clean');
    // Close the dialog whether it stayed open or closed.
    await page.evaluate(() => document.querySelector('[data-import-cancel]')?.click());
    await page.waitForSelector('.fit-imp-dialog', { state: 'detached' }).catch(() => {});
    await setFail(page, false);

    // Successful attach then failed detach keeps both recording link and stream.
    await page.locator('#fitUpload').setInputFiles({
      name: fixtures.f45.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.f45.buffer),
    });
    await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
    const modeSelect2 = page.locator('.fit-imp-item').first().locator('[data-import-mode]');
    const options2 = await modeSelect2.locator('option').allTextContents();
    const attachValue = options2.find((label) => label.includes('Attach to'));
    ok(Boolean(attachValue), 'second preview still offers attach');
    if (attachValue) {
      const value = await modeSelect2.locator('option', { hasText: 'Attach to' }).first().getAttribute('value');
      await modeSelect2.selectOption(value);
      await page.locator('[data-import-submit]').click();
      await page.waitForSelector('.fit-imp-dialog', { state: 'detached', timeout: 12000 });
    }
    await page.waitForFunction(async () => {
      const stateMod = await import('/js/state.js');
      return Object.keys(stateMod.appState.activityRecordings || {}).length > 0;
    }, null, { timeout: 12000 });
    await page.waitForSelector('#activitiesScreen .activity-history-row');
    await page.locator('#activitiesScreen .activity-history-row').first().click();
    await page.waitForSelector('.activity-detail-shell');
    await page.click('.actd-head-more[data-action="toggle-activity-menu"]');
    await page.waitForSelector('#activityActionMenu:not([hidden])');
    ok(await page.locator('#activityActionMenu [data-action="detach-recording"]').count() === 1, 'attached FIT recording exposes Detach');
    await page.click('#activityActionMenu [data-action="detach-recording"]');
    await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
    await setFail(page, true);
    await page.click('.cmodal-overlay [data-cm="ok"]');
    await waitToastContains(page, 'Device storage is full');
    await page.waitForTimeout(300);
    const detachFailed = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const db = await import('/js/db.js');
      const recs = Object.values(stateMod.appState.activityRecordings || {});
      return {
        recordings: recs.length,
        attachedWeek: recs[0]?.attachedWeekKey || '',
        streamKeys: (await db.getAllActivityStreamKeys()).length,
        toast: document.getElementById('sysToast')?.textContent || '',
        detailText: document.getElementById('activitiesContent')?.innerText || '',
      };
    });
    ok(detachFailed.recordings === 1 && detachFailed.streamKeys === 1, 'failed detach keeps the recording and its sensor stream');
    ok(detachFailed.attachedWeek.startsWith('arch:'), 'failed detach keeps the recording attachment link');
    ok(/Device storage is full/.test(detachFailed.toast), 'failed detach reports actionable storage error');

    await setFail(page, false);
    await page.click('.actd-head-more[data-action="toggle-activity-menu"]');
    await page.waitForSelector('#activityActionMenu:not([hidden])');
    await page.click('#activityActionMenu [data-action="detach-recording"]');
    await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
    await page.click('.cmodal-overlay [data-cm="ok"]');
    await waitToastContains(page, 'Sensor recording detached', 10000);
    await page.waitForTimeout(220);
    const detachOk = await page.evaluate(async () => {
      const stateMod = await import('/js/state.js');
      const db = await import('/js/db.js');
      const rec = Object.values(stateMod.appState.activityRecordings || {})[0] || {};
      return { streamKeys: (await db.getAllActivityStreamKeys()).length, attachmentKind: rec.attachmentKind, attachedWeek: rec.attachedWeekKey || '' };
    });
    ok(detachOk.streamKeys === 0 && !detachOk.attachedWeek, 'successful detach removes the stream and archive attachment', JSON.stringify(detachOk));
    ok(errors.length === 0, `no page errors during FIT attach/detach rollbacks (${errors.join('; ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(`\nm1-rollback-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nm1-rollback-browser-check: PASS — quota/slice rollback, DOM/timer/PR reconciliation, drafts and streams.');
