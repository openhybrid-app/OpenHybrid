// =============================================================================
// TRAINING INTEGRITY BROWSER CHECK (0.41.2)
//
// Real-Chromium verification of the canonical activity accounting corrections
// and F45/HIIT workflow:
//   • manual F45 45 min RPE 8 appears once and explains 360 sRPE with 0 running
//   • imported HIIT shows high-intensity minutes, RPE, notes and contribution
//   • editing RPE / notes / class focus updates the existing recording in place
//   • Train quick-start timed conditioning recorder starts, pauses/resumes,
//     saves one manual activity and never duplicates or requires GPS
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_ISO, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';
import { upsertManualActivity } from '../js/activities/manual-activities.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

function seededState() {
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  const today = '2026-11-30';
  const f45 = upsertManualActivity(state, {
    activityType: 'functional', activitySubtype: 'hybrid', localDate: today,
    startTime: '18:00', durationSec: 45 * 60, rpe: 8, label: 'F45 Integrity',
    notes: 'Synthetic class',
  });
  if (!f45.ok) throw new Error('could not seed F45');
  upsertManualActivity(state, {
    activityType: 'walking', localDate: '2026-11-29', durationSec: 30 * 60, label: 'Recovery Walk',
  });
  const recordingId = 'fit_abcdef12';
  const recording = {
    id: recordingId, version: 1, source: 'fit', title: 'Garmin HIIT', originalTitle: 'Garmin HIIT',
    activityType: 'hiit', detectedActivityType: 'hiit', activityTypeSource: 'fit', activityClass: 'activity',
    startTs: Date.parse('2026-11-28T07:00:00+11:00'), localDate: '2026-11-28',
    durationSec: 2700, elapsedSec: 2700, sessionRpe: 8, notes: 'Coach note',
    avgHR: 150, maxHR: 180, calories: 430,
    aerobicTrainingEffect: 4.1, anaerobicTrainingEffect: 3.2, trainingLoad: 95,
    hrZones: { source: 'fit-session', zones: [
      { zone: 1, seconds: 300 }, { zone: 2, seconds: 300 }, { zone: 3, seconds: 300 },
      { zone: 4, seconds: 600 }, { zone: 5, seconds: 300 },
    ] },
    streamSummary: { sampleCount: 10, fields: ['hr'] }, device: { model: 'Forerunner' },
    provenance: {}, warnings: [],
    linkedActivityId: 'activity:fit_abcdef12', standaloneActivityId: 'activity:fit_abcdef12',
    attachedWeekKey: 'arch:fit:fit_abcdef12', attachedDay: 'sat', attachmentKind: 'standalone',
    supplementary: false, legacyEnriched: false,
  };
  state.weeks['arch:fit:fit_abcdef12'] = {
    activationId: 'imported', programId: 'imported', sessionId: recordingId, sessionTitle: 'Garmin HIIT',
    source: 'fit-import', recordingId, activityType: 'hiit', activityClass: 'activity',
    dates: { sat: '2026-11-28' }, lifts: { sat: {} }, liftOrder: { sat: [] }, liftMeta: { sat: {} },
    notes: { sat: '' }, gymRpe: { sat: '' }, gymStats: { sat: {} }, sessionStatus: { sat: 'finished' },
    sessionSummary: {}, runs: {}, runSessions: {},
  };
  if (!state.activityRecordings || typeof state.activityRecordings !== 'object') state.activityRecordings = {};
  state.activityRecordings[recordingId] = recording;
  return state;
}

const state = seededState();
const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'dark',
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem('hybridTrainingIntegritySeeded')) {
      localStorage.setItem(key, value);
      localStorage.setItem('hybridTrainingIntegritySeeded', '1');
    }
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, Date.parse(SYNTHETIC_CLOCK_ISO));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard #homePrimaryCta'), null, { timeout: 15000 });

  const searchHistory = async (query) => {
    await page.locator('#historySearchInput').fill(query);
    await page.waitForTimeout(180);
  };
  const backToList = async () => {
    if (await page.locator('#activitiesContent .activity-detail-shell').count()) {
      await page.locator('#activitiesBack').click();
      await page.waitForSelector('#historySearchInput');
    }
  };
  const closeHistory = async () => {
    for (let i = 0; i < 5; i += 1) {
      const open = await page.evaluate(() => document.getElementById('activitiesScreen')?.style.display !== 'none');
      if (!open) return;
      await page.locator('#activitiesBack').click();
      await page.waitForTimeout(180);
    }
  };

  // History: manual F45 detail transparency.
  await page.locator('#view-home [data-action="open-activities"]').click();
  await page.waitForSelector('#activitiesScreen', { state: 'visible' });
  await page.waitForSelector('#historySearchInput');
  await searchHistory('F45 Integrity');
  const f45Row = page.locator('.activity-history-row', { hasText: 'F45 Integrity' });
  ok((await f45Row.count()) === 1, 'manual F45 appears once in History');
  await f45Row.click();
  await page.waitForSelector('.manual-activity-shell [data-activity-contribution]');
  const manualText = await page.locator('#activitiesContent').textContent();
  ok(/How was this calculated\?/.test(manualText), 'manual F45 detail offers calculation explanation');
  ok(/360 load points/.test(manualText) && !/720/.test(manualText), 'manual F45 explains 360 sRPE once, never 720');
  ok(/45 min/.test(manualText) && /Conditioning \(F45 \/ HIIT \/ functional\)/.test(manualText), 'manual F45 shows 45 conditioning minutes without turning them into running');
  ok(!/^\s*Running\s*$/m.test(manualText.split('How was this calculated?')[1] || ''), 'conditioning contribution does not list a running row');
  await backToList();
  await searchHistory('Recovery Walk');
  ok((await page.locator('.activity-history-row', { hasText: 'Recovery Walk' }).count()) === 1, 'unrated walk remains a separate History activity');

  // Imported HIIT detail: high intensity, RPE, notes, contribution and in-place edit.
  await searchHistory('Garmin HIIT');
  const hiitRow = page.locator('.activity-history-row', { hasText: 'Garmin HIIT' });
  ok((await hiitRow.count()) === 1, 'imported HIIT appears once in History');
  await hiitRow.click();
  await page.waitForSelector('.actd-shell [data-activity-contribution]');
  const hiitText = await page.locator('#activitiesContent').textContent();
  ok(/High-intensity \(Z4–5\)/.test(hiitText) && /15 min/.test(hiitText), 'imported HIIT detail shows 15 min in HR zones 4–5');
  ok(/Session RPE/.test(hiitText) && /Coach note/.test(hiitText), 'imported HIIT detail shows session RPE and notes');
  ok(/360 load points/.test(hiitText) && !/720/.test(hiitText), 'imported HIIT contributes 360 sRPE once');
  ok(/Conditioning \(F45 \/ HIIT \/ functional\)/.test(hiitText), 'imported HIIT is classified as conditioning not running');
  ok(/device-recorded zones/.test(hiitText) && /device estimate/.test(hiitText), 'detail separates measured/recorded evidence from device estimates');

  await page.locator('.actd-head-more[data-action="toggle-activity-menu"]').click();
  await page.waitForSelector('#activityActionMenu:not([hidden])');
  ok((await page.locator('#activityActionMenu [data-action="edit-recording-details"]').count()) === 1, 'recording menu offers Edit RPE, notes & focus');
  await page.locator('#activityActionMenu [data-action="edit-recording-details"]').click();
  await page.waitForSelector('.recording-metadata-overlay');
  ok((await page.locator('#recordingMetaRpe').inputValue()) === '8', 'metadata sheet preloads existing session RPE');
  ok((await page.locator('#recordingMetaNotes').inputValue()) === 'Coach note', 'metadata sheet preloads existing notes');
  await page.locator('#recordingMetaRpe').fill('9');
  await page.locator('#recordingMetaSubtype').selectOption('resistance');
  await page.locator('#recordingMetaNotes').fill('Edited F45 class note');
  await page.locator('#recordingMetaSave').click();
  await page.waitForSelector('.recording-metadata-overlay', { state: 'detached' });
  await page.waitForFunction(() => /Edited F45 class note/.test(document.getElementById('activitiesContent')?.innerText || ''), null, { timeout: 10000 });
  const editedText = await page.locator('#activitiesContent').textContent();
  ok(/Session RPE\s*9/.test(editedText) && /Respiratory|Resistance focus|resistance focus/i.test(editedText) || /Resistance focus/.test(editedText), 'edited RPE, focus and notes refresh in the existing detail');
  ok(/405 load points/.test(editedText), 'edited RPE 9 recalculates 45 min load to 405 once');
  await backToList();
  await searchHistory('Garmin HIIT');
  ok((await page.locator('.activity-history-row', { hasText: 'Garmin HIIT' }).count()) === 1, 'editing metadata created no duplicate History row');
  await closeHistory();

  // Train quick-start timer: start, pause, resume, advance clock, finish and save.
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding');
  const timerTrigger = page.locator('#trainLanding [data-action="open-conditioning-timer"]');
  ok((await timerTrigger.count()) === 1, 'Train landing exposes timed conditioning quick start');
  await timerTrigger.click();
  await page.waitForSelector('.conditioning-timer-overlay');
  await page.locator('#conditioningType').selectOption('functional');
  await page.locator('#conditioningRpe').fill('8');
  await page.locator('#conditioningLabel').fill('Quick F45');
  await page.locator('#conditioningStartPause').click();
  ok(/Pause/.test(await page.locator('#conditioningStartPause').innerText()), 'timer starts and offers Pause');
  await page.evaluate(() => { window.__integrityOffset = 0; const baseNow = Date.now; Date.now = () => baseNow() + window.__integrityOffset; });
  await page.evaluate(() => { window.__integrityOffset = 60_000; });
  await page.locator('#conditioningStartPause').click();
  ok(/Resume/.test(await page.locator('#conditioningStartPause').innerText()), 'timer pauses and offers Resume');
  // Dismissal retains the paused timer. Reload exercises real persisted
  // journal recovery, including the user-entered fields.
  await page.keyboard.press('Escape');
  await page.waitForSelector('.conditioning-timer-overlay', { state: 'detached' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function');
  await page.locator('.nav-item[data-target="workout"]').click();
  await page.waitForSelector('#trainLanding');
  await timerTrigger.click();
  await page.waitForSelector('.conditioning-timer-overlay');
  ok(await page.locator('#conditioningRpe').inputValue() === '8' && await page.locator('#conditioningLabel').inputValue() === 'Quick F45', 'paused timer and fields recover after reload');
  await page.evaluate(() => { window.__integrityOffset = 60_000; const baseNow = Date.now; Date.now = () => baseNow() + window.__integrityOffset; });
  ok(/Resume/.test(await page.locator('#conditioningStartPause').innerText()), 'paused timer stays paused across reload');
  // 60 s elapsed while active, then 60 s paused (60k → 120k), then 60 s more
  // active (120k → 180k) = 120 s active of 180 s elapsed.
  await page.evaluate(() => { window.__integrityOffset = 120_000; });
  await page.locator('#conditioningStartPause').click();
  await page.evaluate(() => { window.__integrityOffset = 180_000; });
  await page.locator('#conditioningFinish').click();
  await page.waitForSelector('.conditioning-timer-overlay', { state: 'detached', timeout: 10000 });
  ok(!errors.length, `no page errors (${errors.slice(0, 2).join(' | ')})`);

  // Verify the saved manual activity appeared in History and has active time
  // equal to elapsed minus pauses (180s elapsed - 60s paused = 120s active).
  await page.locator('.nav-item[data-target="home"]').click();
  await page.waitForSelector('#view-home');
  await page.locator('#view-home [data-action="open-activities"]').click();
  await page.waitForSelector('#historySearchInput');
  await searchHistory('Quick F45');
  const quickRow = page.locator('.activity-history-row', { hasText: 'Quick F45' });
  ok((await quickRow.count()) === 1, 'timed conditioning finish saves one manual activity in History');
  const rowText = await quickRow.innerText();
  ok(/2:00|120|2 min/.test(rowText) && /RPE 8/.test(rowText), `saved timer row shows active time excluding pause and RPE (${rowText.replace(/\s+/g, ' ').trim()})`);

  // Modal controls meet 44px target and narrow width has no horizontal overflow.
  await closeHistory();
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding');
  await page.locator('#trainLanding [data-action="open-conditioning-timer"]').click();
  await page.waitForSelector('.conditioning-timer-overlay');
  const metrics = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.conditioning-timer-overlay button')]
      .filter((button) => button.getClientRects().length)
      .map((button) => Math.round(button.getBoundingClientRect().height));
    return {
      minButton: buttons.length ? Math.min(...buttons) : 0,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  ok(metrics.minButton >= 44, `conditioning timer controls are at least 44px (${metrics.minButton}px)`);
  ok(!metrics.overflow, 'conditioning timer at 390px has no horizontal page overflow');
  await page.locator('#conditioningCancel').click();
  await page.waitForSelector('.conditioning-timer-overlay', { state: 'detached' });
} catch (error) {
  failures.push(`check crashed: ${error instanceof Error ? error.message : String(error)}`);
  console.error(error);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`\n${failures.length} training-integrity browser check failure(s):`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log('training-integrity-browser-check passed');
