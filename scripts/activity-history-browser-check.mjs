// Real-browser regression for the v0.21 activity history milestone:
// FIT preview classification/matches, attach-to-existing without double count,
// rename/reset, premium detail charts/scrub/data table/fullscreen, share sheet
// privacy + real PNG bytes, detach and undoable standalone delete.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { requiredFitFixtures } from './lib/fit-fixture.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import { buildCompactLinkedWorkoutFixture } from './lib/connected-athlete-hr-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(0);
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '') || 'index.html';
    const bytes = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(bytes);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const CLOCK = Date.UTC(2026, 11, 19, 10, 0, 0);
const STORAGE_KEY = 'hybrid_engine_v2_state';
const fixtures = requiredFitFixtures();

const rest = { title: 'Rest', desc: '', runs: 'Rest', lifts: [] };
const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { ...rest }]));
days.tue = { title: 'Lower A', desc: '', runs: 'Rest', lifts: ['Back Squat'] };
const program = {
  id: 'activity_program', name: 'Activity Test', totalWeeks: 4, days,
  weeklyVolModifiers: Object.fromEntries(['1', '2', '3', '4'].map((week) => [week, { sets: 3, reps: 5 }])),
};
const seededState = {
  schemaVersion: 21,
  currentWeek: '1',
  activeProgramId: program.id,
  activeActivationId: 'act_activity',
  customPrograms: [program],
  customExercises: [],
  activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  settings: {
    sex: 'male', name: 'Athlete', onboardingComplete: true, theme: 'dark',
    weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
  },
  bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], routines: [], libraryFolders: [],
  weeks: {
    'arch:test:strength': {
      activationId: 'act_activity', programId: program.id, sessionId: 'str_lower_a',
      sessionTitle: 'Lower A', source: 'manual',
      dates: { tue: '2026-12-15' },
      lifts: { tue: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
      liftOrder: { tue: ['Back Squat'] }, liftMeta: { tue: {} },
      sessionStatus: { tue: 'finished' },
      gymStats: { tue: { time: '45:00', avgHR: '120' } },
      runs: {}, runSessions: {}, notes: { tue: 'Good session' }, gymRpe: { tue: '' },
    },
  },
};

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

try {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Australia/Sydney',
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(seededState)]);
  await context.addInitScript(pinClock, CLOCK);
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data) => { window.__sharedFiles = data.files; window.__sharedText = data.text; window.__sharedTitle = data.title; return Promise.resolve(); },
    });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
  await page.locator('#view-home [data-action="open-activities"]').click();
  await page.waitForSelector('#activitiesScreen', { state: 'visible' });
  await page.waitForSelector('.activity-history-row');
  check((await page.locator('.activity-history-row').count()) === 1, 'seeded strength activity is listed');

  // Upload the F45 FIT file through the cockpit watch tile; preview offers attach.
  await page.locator('#fitUpload').setInputFiles({
    name: fixtures.f45.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.f45.buffer),
  });
  await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
  check((await page.locator('.fit-imp-item').count()) === 1, 'preview lists the uploaded FIT file');
  check((await page.locator('.fit-imp-dialog').innerText()).includes('F45 Hollywood'), 'FIT preview shows the source workout name');
  const firstSelect = page.locator('.fit-imp-item').first().locator('[data-import-mode]');
  const firstOptions = await firstSelect.locator('option').allTextContents();
  check(firstOptions.some((label) => label.includes('Attach to') && label.includes('Lower A')), `preview offers attach to same-date workout (${firstOptions.join(' | ')})`);
  await firstSelect.selectOption('attach:0');
  check((await page.locator('.fit-imp-item').first().locator('[data-import-hint]').innerText()).includes('Match confidence'), 'match confidence hint is shown for attachments');
  await page.locator('.fit-imp-item').first().locator('[data-import-title]').fill('F45 Hollywood 🏋️');
  check((await page.locator('.fit-imp-item').first().locator('[data-import-type]').inputValue()) === 'hiit', 'F45 classifies as HIIT in preview');
  await page.locator('[data-import-submit]').click();
  await page.waitForSelector('.fit-imp-dialog', { state: 'detached', timeout: 5000 });
  await page.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((node) => (node.textContent || '').includes('F45 Hollywood')), null, { timeout: 5000 });
  const rowsAfterAttach = await page.locator('.activity-history-row').count();
  check(rowsAfterAttach === 1, `attached F45 did not add a second row (rows=${rowsAfterAttach})`);
  check((await page.locator('.activity-history-row').first().innerText()).includes('1 set'), 'attached workout keeps its logged sets');

  // Import the running FIT file as a new standalone activity.
  await page.locator('#fitUpload').setInputFiles({
    name: fixtures.running.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.running.buffer),
  });
  await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
  check((await page.locator('.fit-imp-item [data-import-type]').inputValue()) === 'running', 'running FIT classifies as running');
  await page.locator('[data-import-submit]').click();
  await page.waitForSelector('.fit-imp-dialog', { state: 'detached', timeout: 5000 });
  await page.waitForFunction(() => {
    const titles = [...document.querySelectorAll('.activity-history-title')].map((node) => node.textContent || '');
    return titles.some((text) => text.includes('F45 Hollywood')) && titles.some((text) => text.includes('Morning run'));
  }, null, { timeout: 5000 });
  const rowsAfter = await page.locator('.activity-history-row').count();
  check(rowsAfter === 2, `two History rows after attach + standalone import (rows=${rowsAfter})`);

  // Re-importing the same running FIT offers skip/update with default skip.
  await page.locator('#fitUpload').setInputFiles({
    name: fixtures.running.name, mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.running.buffer),
  });
  await page.waitForSelector('.fit-imp-dialog .fit-imp-item');
  const duplicatePreviewText = await page.locator('.fit-imp-dialog').innerText();
  const duplicateModeSelect = page.locator('.fit-imp-item [data-import-mode]').first();
  check(await duplicateModeSelect.inputValue() === 'skip', 'duplicate FIT re-import defaults to skip');
  check(!/Replace saved sensor data/.test(duplicatePreviewText) && /Already imported/i.test(duplicatePreviewText), 'identical duplicate preview hides destructive Replace and says already imported');
  const duplicateOptions = await duplicateModeSelect.locator('option').evaluateAll((options) => options.map((option) => option.value));
  check(JSON.stringify(duplicateOptions) === JSON.stringify(['skip', 'update']), `identical duplicate options cover skip/update (${duplicateOptions.join(',')})`);
  await page.locator('[data-import-cancel]').click();
  await page.waitForSelector('.fit-imp-dialog', { state: 'detached' });
  check((await page.locator('.activity-history-row').count()) === 2, 'cancelling duplicate preview imports nothing');

  const openActionMenu = async () => {
    await page.locator('.actd-head-more[data-action="toggle-activity-menu"]').click();
    await page.waitForSelector('#activityActionMenu:not([hidden])');
  };
  const clickMenuAction = async (action) => {
    await openActionMenu();
    await page.locator(`#activityActionMenu [data-action="${action}"]`).click();
  };

  // Open the attached strength detail — premium editorial sensor detail with logged workout.
  await page.locator('.activity-history-row', { hasText: 'F45 Hollywood' }).click();
  await page.waitForSelector('.actd-shell');
  await page.waitForSelector('.actd-chart .ichart');
  const detailText = await page.locator('#activitiesContent').innerText();
  check(detailText.includes('F45 Hollywood'), 'detail shows the renamed imported activity title');
  check(/Heart-rate zones/i.test(detailText), 'detail renders heart-rate zones');
  check(/Training effect/i.test(detailText) && /Aerobic TE/i.test(detailText) && /Anaerobic TE/i.test(detailText), 'detail shows visual training-effect scales');
  check(/OpenHybrid workout/i.test(detailText) && /Back Squat/i.test(detailText), 'attached logging context stays visible');
  check(/Heart rate over time/i.test(detailText), 'interactive HR chart title is rendered');
  check(!/Real recorded timestamps|timestamp-accurate/i.test(detailText), 'redundant timestamp labels are removed');
  check((await page.locator('.actd-head-share[data-action="share-activity"]').count()) === 1, 'Share is in the content header');
  check((await page.locator('#activitiesHeaderActions').innerText()).trim() === '', 'recording detail keeps the sticky nav bar compact');
  check((await page.locator('.actd-meta-type').innerText()).includes('Strength training'), 'header classification is visible');
  check((await page.locator('.actd-meta-device').innerText()).includes('Forerunner 255 Music'), 'header device is visible');
  const primaryLabels = await page.locator('.actd-primary-label').allTextContents();
  check(JSON.stringify(primaryLabels.map((label) => label.trim().toUpperCase())) === JSON.stringify(['DURATION', 'CALORIES', 'AVG HR', 'MAX HR']), `F45 primary 2×2 metrics are prioritised (${primaryLabels.join(',')})`);
  check((await page.locator('.actd-primary-cell').count()) === 4, 'primary metrics render as four editorial cells');
  check((await page.locator('.actd-chart-tab').count()) === 0, 'single HR chart field hides the redundant metric selector');
  check((await page.locator('.actd-te-scale').count()) === 2, 'aerobic/anaerobic TE visual scales are rendered');
  check((await page.locator('.actd-shell .ichart__dot').count()) === 0, 'dense HR chart has no persistent per-point markers');
  check((await page.locator('.actd-shell .ichart__active').count()) === 1, 'interactive chart keeps one focused inspection marker');
  check((await page.locator('.actd-shell .ichart').first().getAttribute('data-chart-metric')) === 'hr', 'HR chart carries the HR metric-specific colour class');
  const f45InitialChart = await page.evaluate(() => {
    const plot = document.querySelector('.actd-shell .ichart__plot');
    if (!plot) return { visible: 0, ratio: 0, height: 0, top: 0 };
    const rect = plot.getBoundingClientRect();
    const visible = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
    return { visible: Math.round(visible), ratio: visible / Math.max(1, rect.height), height: Math.round(rect.height), top: Math.round(rect.top) };
  });
  check(f45InitialChart.visible >= Math.round(f45InitialChart.height * 0.7), `large HR chart is substantially visible in the 390px initial viewport (${f45InitialChart.visible}/${f45InitialChart.height}px)`);
  check((await page.locator('.ichart__ref').count()) >= 1, 'average HR reference line is drawn');
  check((await page.locator('.actd-shell .ichart__expand').count()) >= 1, 'chart exposes fullscreen control');
  check((await page.locator('.actd-shell .chart-data').count()) >= 1, 'chart exposes accessible data table');
  // Chart keyboard scrub changes selection and readout, then fullscreen + close.
  const plot = page.locator('.actd-shell .ichart__plot').first();
  await plot.focus();
  const beforeIndex = await plot.getAttribute('data-selected-index');
  await page.keyboard.press('Home');
  const afterIndex = await plot.getAttribute('data-selected-index');
  check(beforeIndex !== afterIndex, 'keyboard scrubbing changes the selected chart point');
  const tipBefore = await page.locator('.actd-shell .ichart__tip').first().innerText();
  await page.keyboard.press('ArrowRight');
  const tipAfter = await page.locator('.actd-shell .ichart__tip').first().innerText();
  check(tipBefore !== tipAfter && /elapsed/i.test(tipAfter), 'scrub readout shows a timestamped value');
  await page.locator('.actd-shell .ichart__expand').first().click();
  await page.waitForSelector('.ichart.is-expanded');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.ichart.is-expanded'));
  await page.locator('.actd-shell .chart-data summary').first().click();
  check((await page.locator('.actd-shell .chart-data tbody tr').count()) > 3, 'data table lists chart points');

  // Contextual overflow menu keeps Repeat/Rename/Edit/Change type/Detach discoverable.
  await openActionMenu();
  const menuActions = await page.locator('#activityActionMenu button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-action')));
  for (const action of ['copy-past-workout', 'rename-activity', 'edit-activity', 'change-activity-type', 'save-as-routine', 'detach-recording', 'delete-activity']) {
    check(menuActions.includes(action), `contextual overflow menu includes ${action}`);
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('activityActionMenu')?.hidden === true);

  // Rename validation / save / reset / save again from the contextual menu.
  await clickMenuAction('rename-activity');
  await page.waitForSelector('.activity-rename-dialog');
  const renameInput = page.locator('[data-rename-input]');
  await renameInput.fill('F45 Hollywood AM');
  await page.locator('[data-rename-save]').click();
  await page.waitForSelector('.activity-rename-dialog', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.recap-title')?.textContent === 'F45 Hollywood AM');
  check((await page.locator('.recap-title').textContent()) === 'F45 Hollywood AM', 'renamed title shows in History detail');
  await clickMenuAction('rename-activity');
  await page.waitForSelector('.activity-rename-dialog');
  await page.locator('[data-rename-reset]').click();
  await page.waitForSelector('.activity-rename-dialog', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.recap-title')?.textContent !== 'F45 Hollywood AM');
  const resetTitle = await page.locator('.recap-title').textContent();
  check(resetTitle.length > 0 && resetTitle !== 'F45 Hollywood AM', `reset restores the original/derived title (${resetTitle})`);
  await clickMenuAction('rename-activity');
  await page.waitForSelector('.activity-rename-dialog');
  await page.locator('[data-rename-input]').fill('Lunch F45 🏋️');
  await page.locator('[data-rename-save]').click();
  await page.waitForSelector('.activity-rename-dialog', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.recap-title')?.textContent === 'Lunch F45 🏋️');

  // Share sheet: privacy defaults + real PNG export bytes.
  await page.locator('.actd-head-share[data-action="share-activity"]').click();
  await page.waitForSelector('.actd-share-dialog');
  check((await page.locator('[data-share-option="includeRoute"]').isChecked()) === false, 'route shape is off by default');
  check((await page.locator('[data-share-option="includeNotes"]').isChecked()) === false, 'notes are off by default');
  check((await page.locator('.actd-share-privacy').innerText()).includes('Never included'), 'share sheet explains what is never included');
  const canvasInfo = await page.evaluate(() => {
    const canvas = document.querySelector('.actd-share-canvas');
    return { width: canvas?.width, height: canvas?.height, label: canvas?.getAttribute('aria-label') || '' };
  });
  check(canvasInfo.width === 1080 && canvasInfo.height >= 960, `share canvas is export resolution (${canvasInfo.width}x${canvasInfo.height})`);
  check(!/44025501/.test(canvasInfo.label) && !/Good session/.test(canvasInfo.label), 'share preview label contains no serial or private note');
  await page.locator('[data-share-action="share"]').click();
  await page.waitForFunction(() => Array.isArray(window.__sharedFiles) && window.__sharedFiles.length === 1, null, { timeout: 8000 });
  const pngInfo = await page.evaluate(async () => {
    const file = window.__sharedFiles[0];
    const bytes = new Uint8Array(await file.arrayBuffer());
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    return {
      type: file.type, size: bytes.length,
      signature: signature.every((byte, index) => bytes[index] === byte),
      width: (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19],
      height: (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23],
      caption: window.__sharedText || '',
    };
  });
  check(pngInfo.type === 'image/png' && pngInfo.signature && pngInfo.size > 10_000, 'share produced a real PNG file');
  check(pngInfo.width === 1080 && pngInfo.height >= 960 && pngInfo.height === canvasInfo.height, `shared PNG dimensions match the canvas (${pngInfo.width}x${pngInfo.height})`);
  check(!/Good session|44025501|F45 Hollywood.*\.fit/.test(pngInfo.caption), 'shared caption has no private notes/serial/file name');
  await page.locator('.actd-share-close').click();
  await page.waitForSelector('.actd-share-dialog', { state: 'detached' });

  // Detach sensor from the existing strength workout; workout keeps sets. Stream removed.
  await clickMenuAction('detach-recording');
  await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
  await page.locator('.cmodal-overlay [data-cm="ok"]').first().click();
  await page.waitForFunction(() => !document.querySelector('.actd-shell') && document.querySelector('.recap-title')?.textContent.includes('Lunch F45'));
  const afterDetachText = await page.locator('#activitiesContent').innerText();
  check(/Back Squat|1 set|500 kg/i.test(afterDetachText), 'detaching sensor keeps the logged strength workout');
  const streamCountAfterDetach = await page.evaluate(async () => {
    const { getAllActivityStreams } = await import('./js/db.js');
    return (await getAllActivityStreams()).length;
  });
  check(streamCountAfterDetach === 1, `detach removes the attached stream (streams=${streamCountAfterDetach})`);

  // Back to list, open imported running detail, test chart tabs + classification editor + delete/undo.
  await page.locator('#activitiesBack').click();
  await page.waitForSelector('.activity-history-row');
  await page.locator('.activity-history-row', { hasText: 'Morning run' }).click();
  await page.waitForSelector('.actd-shell .ichart');
  const runningPrimary = await page.locator('.actd-primary-label').allTextContents();
  check(JSON.stringify(runningPrimary.map((label) => label.trim().toUpperCase())) === JSON.stringify(['DURATION', 'DISTANCE', 'AVG PACE', 'AVG HR']), `running primary metrics prioritise distance/pace/HR (${runningPrimary.join(',')})`);
  const tabs = await page.locator('.actd-chart-tab').allTextContents();
  check(tabs.includes('HR') && tabs.includes('Pace') && tabs.includes('Elevation'), `running charts expose adaptive fields (${tabs.join(',')})`);
  await page.locator('.actd-chart-tab', { hasText: 'Pace' }).click();
  await page.waitForFunction(() => document.querySelector('.actd-chart .ichart__title')?.textContent.startsWith('Pace'));
  check((await page.locator('.actd-chart .ichart__title').innerText()).startsWith('Pace'), 'chart tab switches field');
  check((await page.locator('.actd-chart .ichart').first().getAttribute('data-chart-metric')) === 'pace', 'chart metric colour class follows the selected field');
  await openActionMenu();
  check((await page.locator('#activityActionMenu [data-action="detach-recording"]').count()) === 0, 'standalone recording does not offer detach');
  check((await page.locator('#activityActionMenu [data-action="change-activity-type"]').count()) === 1, 'standalone detail menu exposes Change activity type');
  await page.locator('#activityActionMenu [data-action="change-activity-type"]').click();
  await page.waitForSelector('.activity-rename-dialog');
  await page.locator('[data-activity-type-select]').selectOption('cycling');
  await page.locator('[data-type-save]').click();
  await page.waitForSelector('.activity-rename-dialog', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.actd-meta-type')?.textContent?.includes('Cycling'));
  const afterCycle = await page.evaluate(async () => {
    const parsed = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    let s = parsed;
    if (parsed?.storageSplitVersion === 1 && parsed?.storageSliceToken) {
      const { readSplitSnapshotState } = await import('/js/state/split-storage.js');
      const loaded = await readSplitSnapshotState(parsed);
      if (loaded?.ok) s = loaded.state;
    }
    const rec = Object.values(s.activityRecordings || {})[0] || {};
    const runs = Object.values(s.weeks || {}).reduce((total, week) => total + Object.values(week.runSessions || {}).reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0), 0);
    return { type: rec.activityType, source: rec.activityTypeSource, runs, recordings: Object.keys(s.activityRecordings || {}).length, title: document.querySelector('.recap-title')?.textContent || '' };
  });
  check(afterCycle.type === 'cycling' && afterCycle.source === 'user' && afterCycle.runs === 0 && afterCycle.recordings === 1 && afterCycle.title === 'Morning run', `editor classification reconciliation moved the run cleanly (${JSON.stringify(afterCycle)})`);
  await clickMenuAction('change-activity-type');
  await page.waitForSelector('.activity-rename-dialog');
  await page.locator('[data-activity-type-select]').selectOption('running');
  await page.locator('[data-type-save]').click();
  await page.waitForSelector('.activity-rename-dialog', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.actd-meta-type')?.textContent?.includes('Running'));
  const afterRun = await page.evaluate(async () => {
    const parsed = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    let s = parsed;
    if (parsed?.storageSplitVersion === 1 && parsed?.storageSliceToken) {
      const { readSplitSnapshotState } = await import('/js/state/split-storage.js');
      const loaded = await readSplitSnapshotState(parsed);
      if (loaded?.ok) s = loaded.state;
    }
    const runs = Object.values(s.weeks || {}).reduce((total, week) => total + Object.values(week.runSessions || {}).reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0), 0);
    const rec = Object.values(s.activityRecordings || {})[0] || {};
    return { type: rec.activityType, source: rec.activityTypeSource, runs, title: document.querySelector('.recap-title')?.textContent || '' };
  });
  check(afterRun.type === 'running' && afterRun.source === 'user' && afterRun.runs === 1 && afterRun.title === 'Morning run', `changing back to running restores the single run-session projection (${JSON.stringify(afterRun)})`);

  // Responsive / 200% text / light theme check on the detail and share sheet.
  for (const width of [320, 412]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(60);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `detail has no horizontal overflow at ${width}px 200% text (overflow=${overflow})`);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; document.documentElement.setAttribute('data-theme', 'light'); });
  await page.setViewportSize({ width: 390, height: 844 });
  if (process.env.OPENHYBRID_SCREENSHOT_DIR) {
    await page.locator('#activitiesContent').screenshot({ path: path.join(process.env.OPENHYBRID_SCREENSHOT_DIR, 'activity-detail-light-390.png') }).catch(() => {});
  }

  // Delete standalone imported run with Undo restoring it.
  await page.locator('[data-action="toggle-activity-menu"]').click();
  await page.locator('#activityActionMenu [data-action="delete-activity"]').click();
  await page.waitForSelector('.cmodal-overlay [data-cm="ok"]');
  await page.locator('.cmodal-overlay [data-cm="ok"]').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.activity-history-row').length === 1 && document.querySelectorAll('.activity-history-row .activity-history-title').length === 1);
  await page.locator('#activityUndoBar [data-action="undo-activity-delete"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.activity-history-title')].some((node) => node.textContent.includes('Morning run')));
  check((await page.locator('.activity-history-row').count()) === 2, 'Undo restores the deleted imported activity');
  const streamsAfterUndo = await page.evaluate(async () => {
    const { getAllActivityStreams } = await import('./js/db.js');
    return (await getAllActivityStreams()).length;
  });
  check(streamsAfterUndo === 1, 'Undo keeps the running stream intact');

  // Calendar view shows activity dots / day sheet contains both sessions.
  await page.locator('[data-action="set-history-view"][data-view="calendar"]').click();
  await page.waitForSelector('.history-calendar');
  check((await page.locator('.history-calendar-grid').innerText()).length > 20, 'calendar renders month grid');
  await page.locator('[data-action="set-history-view"][data-view="list"]').click();
  check(errors.length === 0, `no page errors: ${errors.join(' | ')}`);
  await context.close();

  // Linked 12-working-set Garmin strength detail: authoritative grouped sets,
  // matched watch durations, separate rest intervals and zero raw categories.
  {
    const linkedFixture = buildCompactLinkedWorkoutFixture();
    const lctx = await createBrowserContext(browser, {
      viewport: { width: 412, height: 915 }, timezoneId: 'Australia/Sydney', colorScheme: 'dark',
    });
    await lctx.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(linkedFixture.state)]);
    await lctx.addInitScript(pinClock, linkedFixture.startTs);
    const lpage = await lctx.newPage();
    const lerrs = [];
    lpage.on('pageerror', (error) => lerrs.push(error.message));
    await lpage.goto(BASE, { waitUntil: 'networkidle' });
    await lpage.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
    const seeded = await lpage.evaluate(async ({ id, samples, sets }) => {
      const db = await import('./js/db.js');
      return db.saveActivityStream({ id, recordingId: id, samples, sets });
    }, { id: linkedFixture.recording.id, samples: linkedFixture.stream.samples, sets: linkedFixture.stream.sets });
    check(seeded === true, 'linked fixture sensor stream seeded for the detail view');
    const historyLink = lpage.locator('#view-home [data-action="open-activities"]:visible').first();
    if (await historyLink.count()) await historyLink.click();
    else await lpage.evaluate(() => {
      const button = document.createElement('button');
      button.setAttribute('data-action', 'open-activities');
      button.style.display = 'none';
      document.body.appendChild(button); button.click(); button.remove();
    });
    await lpage.waitForSelector('.activity-history-row');
    await lpage.locator('.activity-history-row', { hasText: 'Strength B' }).first().click();
    await lpage.waitForSelector('.actd-shell .ichart');
    await lpage.waitForTimeout(250);
    const linkedView = await lpage.evaluate(() => {
      const content = document.getElementById('activitiesContent');
      const text = content.textContent || '';
      const html = content.innerHTML;
      const rows = [...content.querySelectorAll('.actd-set-table tbody tr')];
      const rowText = rows.map((row) => row.textContent || '').join(' ');
      return {
        tableCount: content.querySelectorAll('.actd-set-table').length,
        rowCount: rows.length,
        workingCount: rows.filter((row) => !row.classList.contains('is-warmup')).length,
        groups: [...content.querySelectorAll('.actd-exercise__head h4')].map((node) => (node.textContent || '').trim()),
        garminDurations: [...content.querySelectorAll('.actd-set-table td[data-label="Time"]')].map((node) => (node.textContent || '').trim()),
        bpmCells: [...content.querySelectorAll('.actd-set-table td[data-label="♥ BPM"]')].map((node) => (node.textContent || '').trim()),
        missingMatchNotes: (text.match(/No confident set association/g) || []).length,
        rawCategory: /4294836239|524286/.test(text) || /4294836239|524286/.test(html),
        categoryHeading: /\bCategory\b/.test(text) || />\s*Category\s*</.test(html),
        activeLabel: />\s*Active\s*</.test(html),
        repeatedLabels: /Nearby HR|Garmin|watch set|Working ·|Completed \d/i.test(rowText),
        hasLoad: text.includes('90 kg') && text.includes('BW') && text.includes('22.5 kg each'),
        hasFractionalRir: text.includes('1.5'),
        hasZeroRir: [...content.querySelectorAll('.actd-set-table td[data-label="RIR"]')].some((cell) => (cell.textContent || '').trim() === '0'),
        hasGapNote: /not a measured rest period/i.test(text),
        hasBpmNote: /nearest set completion within ±\d+ s sampling tolerance/.test(text),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    check(linkedView.tableCount === 3, `one compact table per exercise (got ${linkedView.tableCount})`);
    check(linkedView.rowCount === 11, `linked strength workout shows 10 working sets + 1 warm-up row (got ${linkedView.rowCount})`);
    check(linkedView.workingCount === 10, `linked strength workout counts 10 working rows (got ${linkedView.workingCount})`);
    check(JSON.stringify(linkedView.groups) === JSON.stringify(['Barbell Bench Press', 'Pull-Ups', 'Dumbbell Incline Bench Press']),
      `authoritative grouped exercise names (${linkedView.groups.join(' | ')})`);
    check(linkedView.garminDurations.length === 11 && linkedView.garminDurations.every((value) => /^\d+:\d{2}$/.test(value)),
      `every matched set shows a watch duration in the Time column (${linkedView.garminDurations.join(',')})`);
    check(linkedView.garminDurations.includes('0:36') && linkedView.garminDurations.includes('0:43'),
      'genuine Garmin active-set durations are preserved');
    check(linkedView.bpmCells.length === 11 && linkedView.bpmCells[0] === '—' && linkedView.bpmCells.slice(1).every((value) => /^\d+$/.test(value)),
      `warm-up HR is honestly absent and later sets carry BPM (${linkedView.bpmCells.join(',')})`);
    check(linkedView.missingMatchNotes === 0, 'no false unmatched row in the fully matched linked-strength fixture');
    check(!linkedView.rawCategory && !linkedView.categoryHeading, 'raw Garmin numeric category values and Category heading are absent');
    check(!linkedView.activeLabel && !linkedView.repeatedLabels, 'no redundant or repeated default labels');
    check(linkedView.hasLoad && linkedView.hasFractionalRir && linkedView.hasZeroRir,
      'authoritative weights, bodyweight/per-hand conventions and RIR values remain visible');
    check(linkedView.hasBpmNote && linkedView.hasGapNote, 'BPM sampling and set-completion gaps are explained separately');
    check(linkedView.overflow <= 1, `linked detail has no horizontal overflow at 412px (${linkedView.overflow}px)`);
    const restSummary = lpage.locator('.actd-set-info > summary');
    check((await restSummary.count()) === 1, 'Garmin recording data fold exists separately from logged sets');
    await restSummary.click();
    await lpage.waitForTimeout(150);
    check((await lpage.locator('.actd-rest-intervals .actd-rest-list li').count()) === linkedFixture.expected.restIntervalCount,
      `${linkedFixture.expected.restIntervalCount} Garmin rest intervals are listed separately and are not assigned as sets`);
    await lpage.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await lpage.setViewportSize({ width: 360, height: 844 });
    await lpage.waitForTimeout(200);
    const zoom = await lpage.evaluate(() => ({
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      alternativeLayout: getComputedStyle(document.querySelector('.actd-set-table')).display === 'block',
    }));
    check(zoom.overflow <= 1, `linked detail has no horizontal overflow at 360px/200% (${zoom.overflow}px)`);
    check(zoom.alternativeLayout, '200% text uses the readable grid alternative rather than clipping columns');
    check(lerrs.length === 0, `no linked-strength detail page errors: ${lerrs.join(' | ')}`);
    await lctx.close();
  }

  // Active cockpit / Workout settings / Finish review title propagation.
  {
    const monday = '2026-08-03';
    const { PROGRAMS } = await import('../js/constants.js');
    const lift = PROGRAMS?.hybrid_engine?.days?.mon?.lifts?.[0];
    if (lift) {
      const cockpitState = {
        schemaVersion: 5, currentWeek: '2', activeProgramId: 'hybrid_engine', activeActivationId: 'a1',
        settings: { sex: 'male', name: 'Review', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true },
        weeks: {
          '1': { activationId: 'a1', dates: { mon: '2026-07-27' }, lifts: { mon: { [lift]: [{ c: true, w: '100', r: '5' }] } } },
          '2': { activationId: 'a1', dates: { mon: monday }, lifts: { mon: { [lift]: [{ c: true, w: '105', r: '5' }] } } },
        },
      };
      const cctx = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney' });
      await cctx.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(cockpitState)]);
      await cctx.addInitScript(pinClock, Date.parse(`${monday}T09:00:00+10:00`));
      const cpage = await cctx.newPage();
      const cerrs = [];
      cpage.on('pageerror', (e) => cerrs.push(e.message));
      await cpage.goto(BASE, { waitUntil: 'networkidle' });
      await cpage.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
      await cpage.waitForSelector('#homeTodayCard #homePrimaryCta');
      await enterCockpit(cpage, { day: 'mon' });
      const baseTitle = await cpage.locator('#cockpitWorkoutTitle').textContent();
      check(typeof baseTitle === 'string' && baseTitle.length > 0 && baseTitle !== "Today's Session", `cockpit shows the planned workout title (${baseTitle})`);
      await cpage.locator('[data-action="open-workout-settings"]:visible').first().click();
      await cpage.waitForSelector('#workoutSettingsSheet.active');
      check((await cpage.locator('#workoutSettingsActivityTitle').textContent()) === baseTitle, 'Workout settings shows the current workout name');
      await cpage.locator('#workoutSettingsSheet [data-action="rename-active-workout"]').click();
      await cpage.waitForSelector('.activity-rename-dialog');
      await cpage.locator('[data-rename-input]').fill('Monday Garage Strength');
      await cpage.locator('[data-rename-save]').click();
      await cpage.waitForSelector('.activity-rename-dialog', { state: 'detached' });
      check((await cpage.locator('#workoutSettingsActivityTitle').textContent()) === 'Monday Garage Strength', 'Workout settings updates the renamed title');
      await cpage.waitForFunction(() => document.getElementById('cockpitWorkoutTitle')?.textContent === 'Monday Garage Strength');
      check((await cpage.locator('#cockpitWorkoutTitle').textContent()) === 'Monday Garage Strength', 'cockpit header propagates the renamed title');
      await cpage.keyboard.press('Escape');
      await cpage.waitForFunction(() => !document.getElementById('workoutSettingsSheet')?.classList.contains('active'));
      await cpage.evaluate(() => {
        const cta = document.createElement('button');
        cta.setAttribute('data-action', 'open-finish-modal');
        cta.style.display = 'none';
        document.body.appendChild(cta); cta.click(); cta.remove();
      });
      await cpage.waitForSelector('#summaryModal.active');
      check((await cpage.locator('#summaryWorkoutName').textContent()) === 'Monday Garage Strength', 'Finish review names the renamed workout');
      const savedTitle = await cpage.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).activityTitles);
      check(Object.values(savedTitle || {}).some((entry) => entry.title === 'Monday Garage Strength'), 'renamed active workout persists in activityTitles');
      check(cerrs.length === 0, `no cockpit rename page errors: ${cerrs.join(' | ')}`);
      await cctx.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(`FAIL activity-history-browser-check (${failures.length})`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('PASS activity-history-browser-check');
