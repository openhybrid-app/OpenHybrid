// =============================================================================
// OpenHybrid 0.42 Phase B.1.1 — R11 New-shell navigation & return verification
// -----------------------------------------------------------------------------
// Exercises the 37 baseline Critical capabilities whose actions live in preserved
// classic-owner surfaces through the New dashboard: direct New-shell routes
// (Train/GPS/Fasting/Workout sheets, Plans/Routines, Settings/Profile/Measures/
// Equipment/Appearance/Units/Schedule/Data), plus the reversible New→Classic→New
// switch for surfaces that stay in the classic owner. Every path returns to the
// New dashboard with local state preserved and zero external requests.
// =============================================================================
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock, browserIsRequired } from './browser-runtime.mjs';
import { buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { enterCockpit } from './cockpit-entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STORAGE_KEY = 'hybrid_engine_v2_state';
const REQUIRED = browserIsRequired();
const CLOCK = Date.parse(`${PREVIEW_TODAY}T10:00:00+11:00`);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };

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

function fixture() {
  const state = buildA2State('experienced');
  state.schemaVersion = 24;
  state.settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
  state.settings.onboardingComplete = true;
  state.settings.sex = state.settings.sex || 'male';
  state.settings.name = state.settings.name || 'Alex';
  state.settings.modules = { running: true, fasting: true, health: true, recovery: true };
  state.settings.ui = {
    ...(state.settings.ui || {}),
    dashboard: {
      experience: 'next', introduction: 'accepted',
      presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
    },
  };
  state.weeks = state.weeks && typeof state.weeks === 'object' ? state.weeks : {};
  state.prGoals = state.prGoals && typeof state.prGoals === 'object' ? state.prGoals : {};
  state.strengthGoals = state.strengthGoals || [];
  state.bodyWeightLog = Array.isArray(state.bodyWeightLog) && state.bodyWeightLog.length ? state.bodyWeightLog : [
    { date: '2026-12-01', weight: 82 }, { date: '2026-12-08', weight: 81.5 }, { date: '2026-12-15', weight: 81 },
  ];
  state.bodyMeasurements = Array.isArray(state.bodyMeasurements) && state.bodyMeasurements.length ? state.bodyMeasurements : [
    { date: '2026-12-01', waist: 82, bodyFat: 18 }, { date: '2026-12-15', waist: 81, bodyFat: 17.5 },
  ];
  state.routines = [{
    id: 'rtn_nav', name: 'Nav Push Day', kind: 'routine', note: 'Nav note', folderId: 'fld_nav',
    days: { mon: { title: 'Nav Push Day', lifts: ['Barbell Bench Press'] } },
    prescriptions: { mon: { 'Barbell Bench Press': { sets: 3, reps: 5 } } },
    createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z',
  }];
  state.libraryFolders = [{ id: 'fld_nav', name: 'Nav Folder', sortOrder: 0 }];
  const startMs = CLOCK - 4 * 60 * 60 * 1000;
  const prevStartMs = CLOCK - 28 * 60 * 60 * 1000;
  state.fastingSession = {
    active: true, startTime: new Date(startMs).toISOString(), goal: 16,
    history: [
      { startTime: new Date(prevStartMs).toISOString(), endTime: new Date(prevStartMs + 16 * 3600 * 1000).toISOString(), durationHours: 16, goalHours: 16 },
    ],
  };
  state.settings.equipmentProfiles = [{
    id: 'eq_nav', name: 'Nav Gym', environmentKind: 'gym', notes: '',
    resistanceIncrementKg: 2.5,
    equipment: {
      barbell: true, rack: true, dumbbells: true, bench: true, cables: true, pullupBar: true,
      bands: false, kettlebells: false, ezBar: false, treadmill: false, machine: true, smith: false,
      suspension: false, abWheel: false, sled: false, sandbag: false, erg: false,
    },
    bandWeights: { L: 10, M: 20, H: 30 },
    plateSetup: {
      kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5], counts: {} },
      lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} },
    },
    dumbbells: { kg: [5, 10, 15, 20], lb: [10, 20, 30, 40] },
    machineStacks: { 'Leg Press': { unit: 'kg', weights: [20, 40, 60] } },
  }];
  state.settings.activeEquipmentProfileId = 'eq_nav';
  state.settings.experiencePreset = 'custom';
  state.settings.experienceCustom = { modules: { running: true, fasting: true, recovery: true }, hybridTraining: true, home: { hidden: [], order: [] }, progress: { hidden: [], order: [] } };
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

  const context = await createBrowserContext(browser, { viewport: { width: 1440, height: 900 }, timezoneId: TZ, colorScheme: 'dark', preserveDashboardPreference: true });
  const seed = fixture();
  await context.addInitScript(({ key, value }) => {
    try {
      if (!sessionStorage.getItem('__b1_nav_seeded')) {
        localStorage.setItem(key, JSON.stringify(value));
        sessionStorage.setItem('__b1_nav_seeded', '1');
      }
    } catch { /* isolated */ }
  }, { key: STORAGE_KEY, value: seed });
  await context.addInitScript(pinClock, CLOCK);
  const errors = []; const external = [];
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(msg.text())) errors.push(`console: ${msg.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('request', (request) => { const url = new URL(request.url()); if (!['127.0.0.1', 'localhost'].includes(url.hostname) && !['data:', 'blob:'].includes(url.protocol)) external.push(request.url()); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.dsh-home', { timeout: 15000 });
  await wait(350);
  const txt = async (selector) => ((await page.locator(selector).first().innerText()) || '').replace(/\s+/g, ' ').trim();
  const stored = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
  const visible = async (selector) => page.locator(selector).first().isVisible().catch(() => false);
  const clickHome = async () => {
    const home = page.locator('.bottom-nav [data-target="home"]').first();
    if (await home.isVisible().catch(() => false)) await home.click();
    await page.waitForSelector('.dsh-home', { timeout: 10000 });
    await wait(220);
  };
  const openSettingsRoot = async () => {
    if (!(await page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active')).catch(() => false))) {
      await page.locator('.bottom-nav [data-action="open-settings"]').first().click();
      await page.waitForSelector('#settingsOverlay.active');
      await wait(180);
    }
    for (let i = 0; i < 5; i += 1) {
      const pageVisible = await page.locator('#settingsPageHost .s-page, #settingsProfilePanel.active').count().catch(() => 0);
      if (!pageVisible) break;
      const moved = await page.evaluate(() => {
        const visibleEl = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]'); };
        const back = [...document.querySelectorAll('#settingsOverlay [data-action="back-to-settings"]')].find(visibleEl);
        if (!back) return false;
        back.click();
        return true;
      });
      if (!moved) break;
      await wait(200);
    }
  };
  const openSettingsLeaf = async (categoryId, leafId) => {
    await openSettingsRoot();
    const category = page.locator(`#settingsOverlay [data-action="open-settings-category"][data-context="${categoryId}"]`).first();
    if (await category.count()) { await category.click(); await wait(220); }
    const leaf = page.locator(`#settingsOverlay [data-action="open-settings-page"][data-context="${leafId}"], #settingsOverlay [data-action="open-settings-result"][data-context="${leafId}"]`).first();
    await leaf.click();
    await page.waitForSelector(leafId === 'profile' ? '#settingsProfilePanel.active' : '#settingsPageHost .s-page', { timeout: 10000 });
    await wait(240);
  };
  const closeSettings = async () => {
    for (let i = 0; i < 6; i += 1) {
      const active = await page.locator('#settingsOverlay').evaluate((el) => el.classList.contains('active')).catch(() => false);
      if (!active) break;
      const result = await page.evaluate(() => {
        const visibleEl = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]'); };
        const close = [...document.querySelectorAll('#settingsOverlay [data-action="close-settings"]')].find(visibleEl);
        if (close) { close.click(); return 'closed'; }
        const back = [...document.querySelectorAll('#settingsOverlay [data-action="back-to-settings"]')].find(visibleEl);
        if (back) { back.click(); return 'back'; }
        return '';
      });
      if (result === 'closed') break;
      await wait(220);
    }
    await wait(200);
  };

  try {
    await check('New shell primary navigation + History/Analytics/Plans returns restore New dashboard without mutating state', async () => {
      const labels = await page.locator('.bottom-nav .nav-item:visible').evaluateAll((items) => items.map((el) => (el.getAttribute('aria-label') || el.textContent || '').trim()));
      for (const label of ['Home', 'Train', 'History', 'Analytics', 'Plans']) assert.ok(labels.includes(label), `nav exposes ${label}: ${labels.join(',')}`);
      const before = await stored();
      // History primary destination opens and Escape/Back returns.
      await page.locator('#navHistoryItem').click();
      await page.waitForSelector('#activitiesScreen:visible', { timeout: 10000 });
      await page.keyboard.press('Escape');
      await page.waitForSelector('#activitiesScreen', { state: 'hidden', timeout: 10000 });
      await clickHome();
      // Analytics primary destination opens New Analytics and Home returns.
      await page.locator('.bottom-nav [data-target="analytics"]').click();
      await page.waitForSelector('.dsh-analytics', { timeout: 10000 });
      await clickHome();
      // Plans tab opens classic Plans library including the Routines owner; Back/Home returns to New.
      await page.locator('.bottom-nav [data-target="program"]').click();
      await page.waitForSelector('#programLibraryScreen', { timeout: 10000 });
      await page.waitForSelector('#activeProgBanner, #plansHome', { timeout: 10000 });
      const routinesTab = page.locator('#plansTabs [data-action="plans-tab"][data-tab="routines"]');
      await routinesTab.click();
      await page.waitForSelector('#progLibraryContent .routine-card', { timeout: 10000 });
      await page.locator('#progLibraryContent .routine-card [data-action="open-routine-menu"]').first().click();
      await page.waitForSelector('.action-menu [data-action="delete-routine"]', { timeout: 5000 });
      assert.equal(await page.locator('.action-menu [data-action="edit-routine-note"]').count(), 1, 'routine note edit reachable from New Plans');
      await page.keyboard.press('Escape');
      await wait(160);
      const folderMenu = page.locator('#progLibraryContent [data-action="open-routine-folder-menu"]').first();
      await folderMenu.click();
      await page.waitForSelector('.action-menu [data-action="delete-routine-folder"]', { timeout: 5000 });
      await page.keyboard.press('Escape');
      await wait(120);
      await clickHome();
      const after = await stored();
      assert.deepEqual(after.weeks, before.weeks, 'navigation/return leaves training unchanged');
      assert.equal(after.settings.ui.dashboard.experience, 'next');
      assert.equal(after.routines.length, 1, 'routine preview actions did not delete anything');
      assert.equal(after.libraryFolders.length, 1, 'folder preview actions did not delete anything');
    });

    await check('New Train paths reach GPS/quick-run, fasting start/end/history, workout settings and fit-to-time, then return to New Home', async () => {
      await page.locator('.bottom-nav [data-target="workout"]').click();
      await page.waitForSelector('#trainLanding', { timeout: 10000 });
      // Quick run / GPS owner route.
      for (const action of ['qs-run', 'qs-walk', 'qs-fast']) assert.equal(await page.locator(`#trainLanding [data-action="${action}"]`).count(), 1, `Train exposes ${action}`);
      await page.locator('#trainLanding [data-action="qs-run"]').click();
      await page.waitForSelector('#activityScreen', { state: 'visible', timeout: 10000 });
      assert.equal(await page.locator('#activityScreen [data-action="cancel-quick-activity"]').count(), 1, 'quick run exposes cancel');
      assert.equal(await page.locator('#activityScreen #qsLiveMap, #activityScreen #qsNotice').count() >= 1, true, 'GPS owner surface or permission notice present');
      await page.locator('#activityScreen [data-action="cancel-quick-activity"]').click();
      await page.waitForFunction(() => document.getElementById('activityScreen')?.style.display === 'none', null, { timeout: 10000 });
      // Fasting owner route with active fast + history.
      await page.locator('.bottom-nav [data-target="workout"]').click();
      await page.waitForSelector('#trainLanding', { timeout: 10000 });
      await page.locator('#trainLanding [data-action="qs-fast"]').click();
      await page.waitForSelector('#fastingSheet.active', { timeout: 10000 });
      for (const action of ['fast-edit-start-time', 'fast-edit-end-time', 'fast-edit-history']) assert.equal(await page.locator(`#fastingSheet [data-action="${action}"]`).count() >= 1, true, `fasting sheet exposes ${action}`);
      await page.locator('#fastingSheet [data-action="fast-edit-start-time"]').click();
      await page.waitForSelector('#fastingEditStartPanel', { state: 'visible' });
      await page.locator('#fastingSheet [data-action="fast-cancel-edit-start"]').click();
      await page.locator('#fastingSheet [data-action="fast-edit-end-time"]').click();
      await page.waitForSelector('#fastingEditEndPanel', { state: 'visible' });
      await page.locator('#fastingSheet [data-action="fast-cancel-edit-end"]').click();
      await page.locator('#fastingSheet [data-action="fast-edit-history"]').first().click();
      await page.waitForSelector('#fhrEditPanel', { timeout: 5000 });
      await page.locator('#fhrEditPanel [data-action="fast-cancel-history-edit"]').click();
      await page.locator('#fastingSheet [data-action="close-fasting-detail"]').click();
      await page.waitForFunction(() => !document.getElementById('fastingSheet')?.classList.contains('active'));
      // Workout settings + fit-to-time reachable from the New shell cockpit.
      await enterCockpit(page);
      await page.waitForSelector('#trainCockpit:not([hidden])', { timeout: 10000 });
      await page.locator('#view-workout [data-action="open-workout-settings"]:visible').first().click();
      await page.waitForSelector('#workoutSettingsSheet.active', { timeout: 5000 });
      await page.locator('#workoutSettingsSheet [data-action="close-workout-settings"]').click();
      await page.waitForFunction(() => !document.getElementById('workoutSettingsSheet')?.classList.contains('active'));
      await page.locator('#view-workout [data-action="open-fit-time-sheet"]:visible').first().click();
      await page.waitForSelector('#featureSheet-fit-time.active', { timeout: 5000 });
      await page.locator('#featureSheet-fit-time .feat-sheet__close').click();
      await page.waitForSelector('#featureSheet-fit-time', { state: 'detached', timeout: 5000 });
      await clickHome();
      assert.equal(await page.locator('.dsh-home').count(), 1);
      assert.equal((await stored()).settings.ui.dashboard.experience, 'next');
    });

    await check('New Settings reaches Profile/avatar/body/measures, Equipment, units/week/theme, Data/reminders and preset restore', async () => {
      const before = await stored();
      // Profile category + profile panel.
      await openSettingsRoot();
      const athlete = page.locator('#settingsOverlay [data-action="open-settings-category"][data-context="athlete"]').first();
      if (await athlete.count()) { await athlete.click(); await wait(200); }
      await page.locator('#settingsOverlay [data-action="open-settings-profile"]').first().click();
      await page.waitForSelector('#settingsProfilePanel.active', { timeout: 10000 });
      assert.equal(await page.locator('#settingsProfilePanel [data-action="pick-avatar"]').count(), 1, 'profile avatar picker reachable via New Settings');
      // Weight history / body measures route into the New Analytics Body area from New Settings.
      await page.locator('#settingsProfilePanel [data-action="open-analytics"][data-context="bodyweight"]').first().click();
      await page.waitForSelector('#analytics-bodyweight.active', { timeout: 10000 });
      assert.equal(await page.locator('#analytics-bodyweight.active').isVisible(), true, 'full bodyweight history/edit owner opens in the New shell');
      assert.equal(await page.locator('.bottom-nav [data-target="analytics"]').getAttribute('aria-label'), 'Analytics', 'New Analytics remains the shell surface');
      assert.equal(await page.locator('.bottom-nav').isVisible(), true, 'bottom navigation persists in detailed analytics');
      await clickHome();

      await openSettingsRoot();
      const athlete2 = page.locator('#settingsOverlay [data-action="open-settings-category"][data-context="athlete"]').first();
      if (await athlete2.count()) { await athlete2.click(); await wait(200); }
      await page.locator('#settingsOverlay [data-action="open-settings-profile"]').first().click();
      await page.waitForSelector('#settingsProfilePanel.active', { timeout: 10000 });
      await page.locator('#settingsProfilePanel [data-action="open-analytics"][data-context="measures"]').first().click();
      await page.waitForSelector('#analytics-measures.active', { timeout: 10000 });
      assert.equal(await page.locator('#analytics-measures.active').isVisible(), true, 'measures and progress photos owner opens in the New shell');
      await clickHome();

      // Equipment page controls.
      await openSettingsLeaf('training', 'once.equipment');
      for (const action of ['equipment-profile-add', 'equipment-profile-delete', 'equipment-plates-reset', 'remove-machine-stack']) {
        assert.equal(await page.locator(`#settingsPageHost [data-action="${action}"]`).count() >= 1, true, `equipment page exposes ${action}`);
      }
      // Units + theme + week start controls reachable through New Settings.
      await openSettingsLeaf('personalisation', 'once.units');
      assert.equal(await page.locator('#settingsPageHost [data-setting-segment="weightUnit"][data-value="lbs"]').count(), 1, 'weight unit control reachable');
      await page.locator('#settingsPageHost [data-setting-segment="weightUnit"][data-value="lbs"]').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.weightUnit === 'lbs');
      await page.locator('#settingsPageHost [data-setting-segment="weightUnit"][data-value="kg"]').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.weightUnit === 'kg');

      await openSettingsLeaf('training', 'training.schedule');
      assert.equal(await page.locator('#settingsPageHost [data-setting-segment="weekStartDay"][data-value="sun"]').count(), 1, 'week-start control reachable');
      await page.locator('#settingsPageHost [data-setting-segment="weekStartDay"][data-value="sun"]').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.weekStartDay === 'sun');
      await page.locator('#settingsPageHost [data-setting-segment="weekStartDay"][data-value="mon"]').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.weekStartDay === 'mon');

      await openSettingsLeaf('personalisation', 'appearance');
      assert.equal(await page.locator('#settingsPageHost [data-s3-mode="light"]').count(), 1, 'theme mode control reachable');
      await page.locator('#settingsPageHost [data-s3-mode="light"]').click();
      await wait(240);
      await page.locator('#settingsPageHost [data-s3-mode="dark"]').click();
      await wait(240);
      assert.equal(await page.locator('#settingsPageHost [data-s3-dashboard]').count(), 2, 'reversible dashboard experience control reachable');

      // Reset-page action reachable with confirmation modal (cancel preserves data).
      await openSettingsLeaf('training', 'training.workout');
      const resetPage = page.locator('#settingsPageHost [data-action="reset-settings-page"]');
      assert.equal(await resetPage.count(), 1, 'reset page action reachable');
      await resetPage.click();
      await page.waitForSelector('.cmodal-overlay [data-cm="cancel"]', { timeout: 5000 });
      assert.match(await txt('.cmodal-overlay'), /Reset this page/i);
      await page.locator('.cmodal-overlay [data-cm="cancel"]').click();
      await wait(260);

      // Data reset action reachable with confirmation modal (cancel preserves data).
      await openSettingsLeaf('data-storage', 'data.backup');
      const resetAll = page.locator('#settingsPageHost [data-action="reset-all-data"]');
      assert.equal(await resetAll.count(), 1, 'reset all data action reachable');
      await resetAll.click();
      await page.waitForSelector('.cmodal-overlay [data-cm="cancel"]', { timeout: 5000 });
      assert.match(await txt('.cmodal-overlay'), /Reset all training data/i);
      await page.locator('.cmodal-overlay [data-cm="cancel"]').click();
      await wait(260);

      // Reminders notification controls reachable.
      await openSettingsLeaf('notifications', 'training.reminders');
      assert.equal(await page.locator('#settingsPageHost [data-setting-key="notificationsEnabled"]').count() >= 1, true, 'notification controls reachable');

      // Experience preset apply + restore previous custom layout.
      await openSettingsLeaf('training', 'once.modules');
      assert.equal(await page.locator('#settingsPageHost [data-action="apply-experience-preset"]').count() >= 3, true, 'experience presets reachable');
      await page.locator('#settingsPageHost [data-action="apply-experience-preset"][data-preset="strength"]').click();
      await page.waitForSelector('#settingsPageHost [data-action="restore-experience-layout"]', { timeout: 10000 });
      await page.locator('#settingsPageHost [data-action="restore-experience-layout"]').click();
      await wait(360);
      await closeSettings();
      await clickHome();
      const after = await stored();
      assert.equal(after.settings.ui.dashboard.experience, 'next');
      assert.equal(after.weeks['1'] ? JSON.stringify(after.weeks['1']) : '', before.weeks['1'] ? JSON.stringify(before.weeks['1']) : '', 'settings navigation never mutates training history');
      assert.equal(after.routines.length, 1);
    });

    await check('Reversible New→Classic→New switch exposes classic owner surfaces and returns to the New dashboard', async () => {
      await page.locator('.bottom-nav [data-target="home"]').click();
      await page.waitForSelector('.dsh-home');
      // Switch to Classic from New personalisation.
      await page.locator('[data-dsh-action="open-customise"]').first().click();
      await page.waitForSelector('#dshDialog[open]');
      await page.locator('#dshDialog [data-dsh-action="experience"][data-value="classic"]').click();
      await wait(420);
      await page.waitForSelector('#homeGreeting', { timeout: 10000 });
      const classic = await stored();
      assert.equal(classic.settings.ui.dashboard.experience, 'classic');
      // Classic owner surfaces are reachable: open Progress and verify bodyweight/measures owner controls.
      await page.locator('.bottom-nav [data-target="analytics"]').click();
      await page.waitForSelector('#analytics-hub.active, #analytics-hub', { timeout: 10000 });
      assert.equal(await page.locator('.bottom-nav').isVisible(), true);
      const bwLink = page.locator('#view-analytics [data-action="open-analytics"][data-context="bodyweight"]:visible').first();
      if (await bwLink.count()) {
        await bwLink.click();
        await page.waitForSelector('#analytics-bodyweight.active', { timeout: 10000 });
        assert.equal(await page.locator('#analytics-bodyweight .bw-week-row[data-action="edit-bw-row"]').count() >= 1, true, 'classic bodyweight edit row reachable');
        await page.locator('#analytics-bodyweight [data-action="open-bw-sheet"]').first().click();
        await page.waitForSelector('#bwSheet.active', { timeout: 5000 });
        assert.equal(await page.locator('#bwSheet [data-action="delete-bw-row"]').count() >= 1, true, 'classic bodyweight delete control reachable');
        await page.locator('#bwSheet .sheet-close-btn').click();
        await page.waitForFunction(() => !document.getElementById('bwSheet')?.classList.contains('active'));
        assert.equal(await page.locator('#bwGoalWeight').count(), 1, 'classic bodyweight goal editor reachable');
        assert.equal(await page.locator('[data-action="save-bw-goal"]').count(), 1, 'classic bodyweight goal save reachable');
        const back = page.locator('#view-analytics .subview-back-btn:visible').first();
        if (await back.count()) { await back.click(); await wait(260); }
        const measuresLink = page.locator('#view-analytics [data-action="open-analytics"][data-context="measures"]:visible').first();
        if (await measuresLink.count()) {
          await measuresLink.click();
          await page.waitForSelector('#analytics-measures.active', { timeout: 10000 });
          assert.equal(await page.locator('#analytics-measures [data-action="open-ms-sheet"]').count() >= 1, true, 'classic measures add/edit sheet reachable');
          const seeAll = page.locator('#analytics-measures .ms-screen__seeall').first();
          if (await seeAll.count()) { await seeAll.click(); await wait(200); }
          assert.equal(await page.locator('#analytics-measures').isVisible(), true, 'classic measures/photo owner visible');
        }
      }
      // Switch back to New through Settings Appearance.
      await page.locator('.bottom-nav [data-action="open-settings"]').first().click();
      await page.waitForSelector('#settingsOverlay.active');
      await openSettingsLeaf('personalisation', 'appearance');
      await page.locator('#settingsPageHost [data-s3-dashboard="next"]').click();
      await wait(360);
      await closeSettings();
      await page.locator('.bottom-nav [data-target="home"]').click();
      await page.waitForSelector('.dsh-home', { timeout: 10000 });
      assert.equal((await stored()).settings.ui.dashboard.experience, 'next');
      // Classic Home customise sheet is reachable while in Classic, then New is restored (reset-customize path).
      await page.locator('[data-dsh-action="open-customise"]').first().click();
      await page.waitForSelector('#dshDialog[open]');
      await page.locator('#dshDialog [data-dsh-action="experience"][data-value="classic"]').click();
      await wait(380);
      await page.waitForSelector('#homeGreeting');
      await page.locator('[data-action="open-customize"][data-surface="home"]').first().click();
      await page.waitForSelector('#customizeSheet.active, #customizeSheet', { timeout: 5000 });
      assert.equal(await page.locator('#customizeSheet [data-action="reset-customize"]').count(), 1, 'classic reset-customize reachable through reversible switch');
      await page.locator('#customizeSheet [data-action="close-customize"]').first().click();
      await wait(180);
      await page.locator('.bottom-nav [data-action="open-settings"]').first().click();
      await page.waitForSelector('#settingsOverlay.active');
      await openSettingsLeaf('personalisation', 'appearance');
      await page.locator('#settingsPageHost [data-s3-dashboard="next"]').click();
      await wait(340);
      await closeSettings();
      await page.locator('.bottom-nav [data-target="home"]').click();
      await page.waitForSelector('.dsh-home', { timeout: 10000 });
      assert.equal((await stored()).settings.ui.dashboard.experience, 'next');
    });

    assert.deepEqual(errors, [], `no console/page errors: ${errors.join('; ')}`);
    assert.deepEqual(external, [], `no external requests: ${external.join(', ')}`);
  } finally {
    await context.close();
  }
  await browser.close();
  server.close();
  if (failures.length) { console.error(`\n${failures.length} B1 new-navigation failure(s).`); process.exitCode = 1; }
  else console.log(`\nAthlete Dashboard 0.42 B.1 new-navigation check PASSED — ${checks} checks.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
