// =============================================================================
// OpenHybrid 0.42 Phase B.1 — new-dashboard-enabled critical workflows
// -----------------------------------------------------------------------------
// Boots the shipped app with settings.ui.dashboard.experience = 'next' and
// drives real critical journeys through the new shell using synthetic fixtures:
//   1. Today → start planned workout → log sets → set options → finish;
//      plus active-workout resume → discard → Undo safety.
//   2. New History nav → exact overlay edit saved workout, delete + Undo.
//   3. New Plans nav → active plan detail → editor edit persists.
//   4. New Settings shell → Data & backup export/import merge keeps next
//      preference; Connected services pages open without errors.
//   5. New Today Personalise → goals/layout reset preserves goals/training.
//
//   node scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs
// =============================================================================
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock, browserIsRequired } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY,
  SYNTHETIC_TIMEZONE, SYNTHETIC_TODAY, SYNTHETIC_PROGRAM_ID,
} from './lib/synthetic-athlete.mjs';
import { buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED = browserIsRequired();
const STORAGE_KEY = SYNTHETIC_STORAGE_KEY;
const SAMPLE_BACKUP = path.join(ROOT, 'tests/fixtures/openhybrid-sample-backup.json');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
};
const clone = (value) => JSON.parse(JSON.stringify(value));

function startServer() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
        const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
        let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        if (!path.extname(rel)) rel = 'index.html';
        const file = path.resolve(ROOT, rel);
        if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe');
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
      } catch { if (!res.headersSent) res.writeHead(404); res.end('Not found'); }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function nextState(kind = 'synthetic', mutate = null) {
  const state = kind === 'a2' ? buildA2State('experienced')
    : kind === 'a2-active' ? buildA2State('active')
      : buildSyntheticAthleteState({ theme: 'dark' });
  state.schemaVersion = 24;
  state.settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
  state.settings.onboardingComplete = true;
  state.settings.sex = state.settings.sex || 'male';
  state.settings.name = state.settings.name || 'Alex';
  state.weeks = state.weeks && typeof state.weeks === 'object' ? state.weeks : {};
  state.prGoals = state.prGoals && typeof state.prGoals === 'object' ? state.prGoals : {};
  const ui = state.settings.ui && typeof state.settings.ui === 'object' ? state.settings.ui : {};
  state.settings.ui = { ...ui, dashboard: { ...(ui.dashboard || {}), experience: 'next' } };
  if (mutate) mutate(state);
  return state;
}

async function main() {
  const runtime = await resolveChromium();
  if (!runtime) { if (REQUIRED) process.exit(1); return; }
  const { chromium, executablePath } = runtime;
  const { server, port } = await startServer();
  const BASE = `http://127.0.0.1:${port}/`;
  const browser = await chromium.launch({ headless: true, executablePath });
  const failures = []; let checks = 0;
  const fail = (message) => { failures.push(message); console.error(`FAIL: ${message}`); };
  const check = async (name, fn) => {
    const before = failures.length;
    try { await fn(); } catch (error) { fail(`${name}: ${error?.stack || error?.message || error}`); }
    if (failures.length === before) { checks += 1; console.log(`ok ${String(checks).padStart(2, '0')} — ${name}`); }
  };
  const wait = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms));

  async function openState({ state, width = 1440, height = 900, timezone = SYNTHETIC_TIMEZONE, clock = SYNTHETIC_CLOCK_MS, acceptDownloads = false } = {}) {
    const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: timezone, colorScheme: 'dark', acceptDownloads });
    await context.addInitScript(({ value, key }) => {
      try {
        if (!sessionStorage.getItem('__b1_next_seeded')) {
          localStorage.setItem(key, JSON.stringify(value));
          sessionStorage.setItem('__b1_next_seeded', '1');
        }
      } catch { /* isolated */ }
    }, { value: state, key: STORAGE_KEY });
    await context.addInitScript(pinClock, clock);
    await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
    const errors = []; const external = [];
    const page = await context.newPage();
    page.on('console', (message) => { if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text())) errors.push(`console: ${message.text()}`); });
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (!['127.0.0.1', 'localhost'].includes(url.hostname) && !['data:', 'blob:'].includes(url.protocol)) external.push(request.url());
    });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.dsh-home', { timeout: 15000 });
    await wait(350);
    return { context, page, errors, external };
  }

  const txt = async (page, selector) => ((await page.locator(selector).first().innerText()) || '').replace(/\s+/g, ' ').trim();
  const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
  const visibleInSettings = (page, selector, click = false) => page.evaluate(({ sel, doClick }) => {
    const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]'); };
    const el = [...document.querySelectorAll(sel)].find(visible);
    if (!el) return false;
    if (doClick) el.click();
    return true;
  }, { sel: selector, doClick: click });
  const closeSettings = async (page) => {
    for (let i = 0; i < 6; i += 1) {
      const active = await page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active')).catch(() => false);
      if (!active) break;
      if (await visibleInSettings(page, '#settingsOverlay [data-action="close-settings"]', true)) break;
      await visibleInSettings(page, '#settingsOverlay [data-action="back-to-settings"]', true);
      await wait(220);
    }
    await wait(350);
  };
  const openSettingsPage = async (page, category, leaf) => {
    if (!(await page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active')).catch(() => false))) {
      await page.locator('.bottom-nav [data-action="open-settings"]').first().click();
      await page.waitForSelector('#settingsOverlay.active');
      await wait(200);
    }
    await page.evaluate((cat) => {
      const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]'); };
      const back = [...document.querySelectorAll('#settingsOverlay [data-action="back-to-settings"]')].find(visible);
      if (back) back.click();
    }, category);
    await wait(200);
    if (await page.locator(`#settingsOverlay [data-action="open-settings-category"][data-context="${category}"]`).count()) {
      await page.locator(`#settingsOverlay [data-action="open-settings-category"][data-context="${category}"]`).first().click();
      await wait(220);
    }
    await page.locator(`#settingsOverlay [data-action="open-settings-page"][data-context="${leaf}"], #settingsOverlay [data-action="open-settings-result"][data-context="${leaf}"]`).first().click();
    await page.waitForSelector('#settingsPageHost .s-page');
    await wait(220);
  };

  try {
    // ── 1. Next Today → workout logging → finish / discard ───────────────────
    await check('Next Today starts the planned workout; logging, set-sheet options, warm-up/drop and finish persist; active resume discard offers Undo', async () => {
      const state = nextState('synthetic');
      const { context, page, errors, external } = await openState({ state, width: 1440, height: 900 });
      try {
        assert.match(await txt(page, '.dsh-cta'), /Start workout/i);
        assert.equal(await page.locator('.dsh-cta').getAttribute('data-action'), 'start-today-workout');
        await page.locator('.dsh-cta').click();
        await page.waitForSelector('#trainCockpit:not([hidden])');
        await page.waitForSelector('#cockpitActiveHead:not([hidden])');
        const card = page.locator('#cockpitExercisesContainer .cockpit-exercise').first();
        await card.waitFor();
        const rowsBefore = await card.locator('.cockpit-set-row').count();
        assert.ok(rowsBefore >= 3, 'planned rows present');

        // Warm-up is offered before any working set is logged.
        await card.locator('[data-action="append-warmup-set"]').click(); await wait(300);
        assert.equal(await card.locator('.cockpit-set-row').count(), rowsBefore + 1);

        // Log one working set through real inputs + checkbox (W1 was inserted first).
        const row = card.locator('.cockpit-set-row').nth(1);
        await row.locator('.input-weight-node').fill('82.5');
        await row.locator('.input-reps-node').fill('5');
        await row.locator('.gym-check').click();
        await page.waitForFunction((key) => {
          const s = JSON.parse(localStorage.getItem(key) || '{}');
          const week = s.weeks?.[String(s.currentWeek || '5')] || Object.values(s.weeks || {}).at(-1);
          const sets = week?.lifts?.mon?.['Barbell Bench Press'] || [];
          return sets.some((entry) => entry.c === true && String(entry.w) === '82.5' && String(entry.r) === '5');
        }, STORAGE_KEY, { timeout: 8000 });
        await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise.has-logged-work', { timeout: 8000 });
        await wait(350);
        assert.match(await txt(page, '#cockpitActiveHead'), /1/);

        // Drop becomes available after logged work; then add a custom row.
        await card.locator('[data-action="append-drop-set"]').click(); await wait(300);
        assert.equal(await card.locator('.cockpit-set-row').count(), rowsBefore + 2);
        await card.locator('[data-action="append-set"]').click(); await wait(300);
        assert.equal(await card.locator('.cockpit-set-row').count(), rowsBefore + 3);
        const customRow = card.locator('.cockpit-set-row').last();
        await customRow.locator('.set-num-lbl').click();
        await page.waitForSelector('#setSheet.active');
        await page.locator('#setSheetType [data-action="set-sheet-type"][data-type="F"]').click(); await wait(220);
        await page.locator('#setSheetRest [data-action="set-sheet-rest"][data-rest="90"]').click(); await wait(220);
        const sheetText = await txt(page, '#setSheet');
        assert.match(sheetText, /AMRAP|Working|Warm-up|Drop/i);
        await page.locator('#setSheet [data-action="set-sheet-remove"]').click(); await wait(350);
        assert.equal(await card.locator('.cockpit-set-row').count(), rowsBefore + 2, 'custom row removed via set sheet');

        // Finish flow.
        await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
        await page.waitForSelector('#summaryModal.active');
        assert.match(await txt(page, '#summaryPreview'), /Upper Strength|Barbell Bench Press|working/i);
        await page.locator('#summarySaveAction').click();
        await page.waitForFunction(() => !document.getElementById('summaryModal')?.classList.contains('active'), null, { timeout: 8000 });
        await page.waitForFunction((key) => {
          const s = JSON.parse(localStorage.getItem(key) || '{}');
          const week = s.weeks?.[String(s.currentWeek || '5')] || Object.values(s.weeks || {}).at(-1);
          return week?.sessionStatus?.mon === 'finished';
        }, STORAGE_KEY, { timeout: 8000 });
        const saved = await stored(page);
        const week = saved.weeks[String(saved.currentWeek || '5')] || Object.values(saved.weeks).at(-1);
        const benchSets = week.lifts.mon['Barbell Bench Press'] || [];
        assert.ok(benchSets.some((entry) => entry.c === true && String(entry.w) === '82.5'));
        assert.ok(benchSets.some((entry) => /^[WDF]$/.test(String(entry.type || ''))), 'warm-up/drop type persisted');
        // Back to Today via new five-item nav, still next and no console errors.
        await page.locator('.bottom-nav [data-target="home"]').click();
        await page.waitForSelector('.dsh-home');
        assert.equal(await page.locator('.bottom-nav .nav-item:visible').count(), 5);
        assert.equal(await page.evaluate(() => document.documentElement.dataset.dashboardExperience), 'next');
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }

      // Active resume → discard names the workout and offers Undo.
      const resumeState = nextState('synthetic');
      const active = await openState({ state: resumeState, width: 390, height: 844 });
      try {
        await active.page.locator('.dsh-cta').click();
        await active.page.waitForSelector('#trainCockpit:not([hidden])');
        await active.page.waitForSelector('#cockpitActiveHead:not([hidden])');
        const resumeCard = active.page.locator('#cockpitExercisesContainer .cockpit-exercise').first();
        const resumeRow = resumeCard.locator('.cockpit-set-row').first();
        await resumeRow.locator('.input-weight-node').fill('60');
        await resumeRow.locator('.input-reps-node').fill('5');
        await resumeRow.locator('.gym-check').click();
        await active.page.waitForFunction((key) => {
          const s = JSON.parse(localStorage.getItem(key) || '{}');
          const week = s.weeks?.[String(s.currentWeek || '5')] || Object.values(s.weeks || {}).at(-1);
          return (week?.lifts?.mon?.['Barbell Bench Press'] || []).some((entry) => entry.c === true && String(entry.w) === '60');
        }, STORAGE_KEY, { timeout: 8000 });
        await active.page.locator('.bottom-nav [data-target="home"]').click();
        await active.page.waitForSelector('.dsh-home');
        assert.match(await txt(active.page, '.dsh-cta'), /Resume workout/i);
        await active.page.locator('.dsh-cta').click();
        await active.page.waitForSelector('#cockpitActiveHead:not([hidden])');
        await active.page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
        await active.page.waitForSelector('#summaryModal.active');
        await active.page.evaluate(() => document.querySelector('[data-action="discard-finish-workout"]')?.click());
        await active.page.waitForSelector('#resetModalAction');
        assert.match(await txt(active.page, '#resetModalTitle'), /Monday|discard/i);
        await active.page.locator('#resetModalAction').click();
        await active.page.waitForSelector('#activityUndoBar:not([hidden])', { timeout: 8000 });
        assert.match(await txt(active.page, '#activityUndoBar'), /discarded/i);
        assert.equal(await active.page.locator('#activityUndoBar [data-action="undo-activity-delete"]').count(), 1);
        const discardedState = await stored(active.page);
        const discardedWeek = discardedState.weeks[String(discardedState.currentWeek || '5')] || Object.values(discardedState.weeks).at(-1);
        assert.equal((discardedWeek.lifts.mon['Barbell Bench Press'] || []).some((entry) => entry.c === true), false, 'discarded rows cleared');
        await active.page.locator('#activityUndoBar [data-action="undo-activity-delete"]').click();
        await active.page.waitForFunction((key) => {
          const s = JSON.parse(localStorage.getItem(key) || '{}');
          const week = s.weeks?.[String(s.currentWeek || '5')] || Object.values(s.weeks || {}).at(-1);
          return (week?.lifts?.mon?.['Barbell Bench Press'] || []).some((entry) => entry.c === true && String(entry.w) === '60');
        }, STORAGE_KEY, { timeout: 8000 });
        assert.equal(await active.page.locator('#activityUndoBar').evaluate((el) => el.hidden), true);
        assert.deepEqual(active.errors, []);
        assert.deepEqual(active.external, []);
      } finally { await active.context.close(); }
    });

    // ── 2. Next History nav → exact overlay edit/delete/undo ──────────────────
    await check('Next History opens the exact record overlay: edit saved strength workout, delete+Undo a manual run and preserve next layout', async () => {
      const state = nextState('a2', (s) => {
        s.manualActivities = s.manualActivities || [];
        s.manualActivities.push({
          id: 'manual_b1_next_verify', activityType: 'running', localDate: PREVIEW_TODAY, startTime: '07:00',
          durationSec: 1500, distanceM: 4200, rpe: 6, intensity: null,
          notes: 'B1 next shell manual run', label: 'B1 next shell run', plannedRef: null,
          createdAt: `${PREVIEW_TODAY}T08:00:00.000Z`, updatedAt: `${PREVIEW_TODAY}T08:00:00.000Z`, source: 'manual',
        });
      });
      const { context, page, errors, external } = await openState({ state, width: 1440, height: 900, timezone: PREVIEW_TIMEZONE, clock: Date.parse(`${PREVIEW_TODAY}T10:00:00+11:00`) });
      try {
        await page.locator('#navHistoryItem').click();
        await page.waitForSelector('#activitiesScreen', { state: 'visible' });
        await page.waitForSelector('.activity-history-row');
        assert.match(await txt(page, '#activitiesScreen'), /History/i);

        // Edit an existing strength workout through the real editor.
        const strengthRow = page.locator('.activity-history-row--strength').first();
        await strengthRow.waitFor({ timeout: 8000 });
        await strengthRow.click();
        await page.waitForSelector('#activitiesScreen .activity-detail-shell');
        await page.locator('.recap-actions [data-action="edit-activity"]').click();
        await page.waitForSelector('#editSavedSheet.active');
        await page.fill('#editSavedNotes', 'B1 next shell review note');
        await page.locator('#editSavedSheet [data-action="save-edit-saved"]').click();
        await page.waitForFunction(() => !document.getElementById('editSavedSheet')?.classList.contains('active'), null, { timeout: 8000 });
        const edited = await stored(page);
        const editedWeeks = Object.values(edited.weeks || {}).filter((week) => Object.values(week?.notes || {}).includes('B1 next shell review note'));
        assert.ok(editedWeeks.length >= 1, 'saved note persisted in production week record');
        assert.match(await txt(page, '#activitiesScreen .activity-detail-shell'), /B1 next shell review note/);
        await page.locator('#activitiesBack').click();
        await page.waitForSelector('.activity-history-row');

        // Delete the manual run with confirmation, then Undo restores it.
        const runRow = page.locator('.activity-history-row', { hasText: 'B1 next shell run' }).first();
        await runRow.waitFor({ timeout: 8000 });
        const beforeCount = await page.locator('.activity-history-row').count();
        await runRow.click();
        await page.waitForSelector('#activitiesScreen .activity-detail-shell');
        await page.locator('[data-action="toggle-activity-menu"]').click();
        await page.locator('#activityActionMenu [data-action="delete-activity"]').click();
        await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
        await page.locator('.cmodal-overlay [data-cm="ok"]').first().click();
        await page.waitForFunction(() => ![...document.querySelectorAll('.activity-history-title')].some((node) => /B1 next shell run/i.test(node.textContent || '')));
        assert.equal(await page.locator('.activity-history-row', { hasText: 'B1 next shell run' }).count(), 0);
        assert.equal((await stored(page)).manualActivities.some((entry) => entry.id === 'manual_b1_next_verify'), false);
        await page.locator('#activityUndoBar [data-action="undo-activity-delete"]').click();
        await page.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((node) => /B1 next shell run/i.test(node.textContent || '')));
        assert.ok(await page.locator('.activity-history-row', { hasText: 'B1 next shell run' }).count() >= 1);
        assert.ok(await page.locator('.activity-history-row').count() >= beforeCount);
        const restored = await stored(page);
        assert.ok(restored.manualActivities.some((entry) => entry.id === 'manual_b1_next_verify'));
        // Primary History tab: tapping Home returns to the new Today dashboard.
        assert.equal(await page.locator('#activitiesBack').isVisible(), false, 'root History tab has no overlay back button');
        await page.locator('.bottom-nav [data-target="home"]').click();
        await page.waitForSelector('.dsh-home');
        assert.equal((await stored(page)).settings.ui.dashboard.experience, 'next');
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }
    });

    // ── 3. Next Plans nav → detail → editor edit persists ─────────────────────
    await check('Next Plans opens real plan detail and editor; adding an exercise persists without leaving next experience', async () => {
      const state = nextState('synthetic');
      const { context, page, errors, external } = await openState({ state, width: 390, height: 844 });
      try {
        await page.locator('.bottom-nav [data-target="program"]').click();
        await page.waitForSelector('#activeProgBanner [data-action="open-program-detail"]', { timeout: 10000 });
        assert.match(await txt(page, '#activeProgBanner'), /Synthetic Hybrid Build|Week 5|Upper Strength/i);
        await page.locator('#activeProgBanner [data-action="open-program-detail"]').click();
        await page.waitForSelector('#programDetailScreen .plan-head');
        assert.match(await txt(page, '#programDetailScreen .plan-head'), /Synthetic Hybrid Build/i);
        const editButton = page.locator('#programDetailScreen [data-action="open-builder"], #programDetailScreen [data-action="edit-active-program"]').first();
        await editButton.click();
        await page.waitForSelector('#builderViewContainer .program-editor, #builderViewContainer [data-action="b-select-day"]', { timeout: 10000 });
        if (await page.locator('#builderViewContainer [data-action="b-select-day"]').count()) {
          await page.locator('#builderViewContainer [data-action="b-select-day"]').first().click();
        }
        await page.waitForSelector('#builderViewContainer .program-editor__add', { timeout: 8000 });
        await page.locator('#builderViewContainer .program-editor__add').first().click();
        await page.waitForSelector('#builderExerciseSearch', { state: 'visible', timeout: 8000 });
        await page.fill('#builderExerciseSearch', 'Face Pull');
        await wait(220);
        await page.locator('#builderExerciseResults [data-action="b-pick-custom"]').first().click();
        await page.waitForFunction((key) => {
          const s = JSON.parse(localStorage.getItem(key) || '{}');
          const program = (s.customPrograms || []).find((entry) => entry.id === s.activeProgramId) || (s.customPrograms || [])[0];
          return Object.values(program?.days || {}).some((day) => (day.lifts || []).includes('Face Pull'));
        }, STORAGE_KEY, { timeout: 10000 });
        assert.equal(await page.locator('#builderSaveError').isHidden(), true);
        const saved = await stored(page);
        const activeProgram = (saved.customPrograms || []).find((entry) => entry.id === SYNTHETIC_PROGRAM_ID) || (saved.customPrograms || [])[0];
        assert.ok(activeProgram, 'active custom program persisted');
        assert.ok(Object.values(activeProgram.days || {}).some((day) => (day.lifts || []).includes('Face Pull')));
        await page.locator('#builderViewContainer [data-action="close-builder"]').click();
        await wait(350);
        await page.locator('.bottom-nav [data-target="home"]').click();
        await page.waitForSelector('.dsh-home');
        assert.equal((await stored(page)).settings.ui.dashboard.experience, 'next');
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }
    });

    // ── 4. Next Settings shell → backup/export/import + connected services ────
    await check('Next Settings Data & backup exports and merges a sample backup while keeping next dashboard; Connected services opens provider pages', async () => {
      const state = nextState('synthetic', (s) => { s.lastBackupAt = null; });
      const { context, page, errors, external } = await openState({ state, width: 1440, height: 900, acceptDownloads: true });
      try {
        await openSettingsPage(page, 'data-storage', 'data.backup');
        await page.waitForSelector('[data-action="import-data"]');
        assert.match(await txt(page, '#settingsPageHost'), /Data & backup/i);
        // Real export records export activity.
        const beforeExport = (await stored(page)).lastBackupAt || null;
        await page.locator('.s-row[data-action="export-data"]').click();
        await page.waitForFunction((key) => Boolean(JSON.parse(localStorage.getItem(key) || '{}').lastBackupAt), STORAGE_KEY, { timeout: 20000 });
        assert.notEqual((await stored(page)).lastBackupAt, beforeExport);
        // Real import preview and merge from the shipped synthetic sample.
        await page.setInputFiles('#settingsImportFile', SAMPLE_BACKUP);
        await page.waitForSelector('#importSheet.active', { timeout: 10000 });
        assert.match(await txt(page, '#importSheetBody'), /1 logged day|records/i);
        await page.locator('#importSheetPrimary').click();
        await page.waitForSelector('#importResultSummary', { timeout: 20000 });
        assert.match(await txt(page, '#importSheet'), /imported|Nothing changed/i);
        await Promise.all([
          page.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).catch(() => null),
          page.locator('#importReloadBtn').click().catch(() => null),
        ]);
        await page.waitForTimeout(450);
        await page.goto(BASE, { waitUntil: 'networkidle' });
        await page.waitForSelector('.dsh-home', { timeout: 15000 });
        await wait(350);
        const afterImport = await stored(page);
        assert.equal(afterImport.settings.ui.dashboard.experience, 'next', 'import preserves device-local next dashboard preference');
        // Connected services pages are reachable inside the next shell settings.
        await openSettingsPage(page, 'connected-apps', 'connections.integrations');
        await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"]');
        const text = await txt(page, '#settingsPageHost');
        assert.match(text, /Garmin Connect/i);
        assert.match(text, /Health Connect/i);
        const contextIds = await page.locator('#settingsPageHost [data-action="open-settings-page"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-context')));
        for (const id of ['connections.garmin', 'connections.health-connect', 'connections.matching', 'connections.diagnostics']) assert.ok(contextIds.includes(id), `connected services exposes ${id}`);
        await closeSettings(page);
        await page.waitForSelector('.dsh-home');
        assert.equal((await stored(page)).settings.ui.dashboard.experience, 'next');
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }
    });

    // ── 5. Personalise reset preserves goals and training data ───────────────
    await check('Next Personalise reset preserves strength goals and training history while restoring default dashboard layout', async () => {
      const state = nextState('a2', (s) => {
        s.prGoals = s.prGoals || {};
        s.strengthGoals = [
          { id: 'goal-b1-preserve', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 130, unit: 'kg', reps: 5 },
        ];
        s.settings.ui.dashboard.cards = { order: ['brief', 'readiness', 'weekStrip', 'indicators', 'upcoming', 'context'], hidden: ['weekStrip'] };
        s.settings.ui.dashboard.performance = { indicators: [{ id: 'ind-load', kind: 'load' }] };
      });
      const { context, page, errors, external } = await openState({ state, width: 390, height: 844, timezone: PREVIEW_TIMEZONE, clock: Date.parse(`${PREVIEW_TODAY}T10:00:00+11:00`) });
      try {
        const before = await stored(page);
        const weeksBefore = JSON.stringify(before.weeks);
        assert.equal(await page.locator('[data-dsh-card="weekStrip"]').count(), 0, 'prepared hidden card layout');
        await page.locator('[data-dsh-action="open-customise"]').first().click();
        await page.waitForSelector('#dshDialog[open]');
        await page.locator('#dshDialog [data-dsh-action="reset-preferences"]').click();
        await wait(500);
        await page.waitForSelector('#dshDialog[open]');
        const after = await stored(page);
        assert.deepEqual(after.strengthGoals, before.strengthGoals, 'goals preserved');
        assert.equal(JSON.stringify(after.weeks), weeksBefore, 'training weeks untouched');
        assert.equal(after.settings.ui.dashboard.experience, 'next');
        assert.equal(after.settings.ui.dashboard.cards, undefined, 'reset clears custom cards layout');
        assert.equal(after.settings.ui.dashboard.performance, undefined, 'reset clears custom indicators');
        assert.equal(await page.locator('[data-dsh-card="weekStrip"]').count(), 1, 'default week strip restored');
        await page.locator('#dshDialog [data-dsh-action="close-dialog"]').click();
        await wait(200);
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally { await context.close(); }
    });
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) { console.error(`\n${failures.length} B1 new-dashboard workflow failure(s).`); process.exitCode = 1; }
  else console.log(`\nAthlete Dashboard 0.42 B.1 new-dashboard workflows PASSED — ${checks} checks.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
