// @ts-check
// =============================================================================
// PUBLIC DEMO MODE — real-browser isolation and interaction acceptance
//
// Proves the `/demo` experience:
//   • boots into a populated fictional athlete without onboarding;
//   • never reads/writes the real profile's localStorage or IndexedDB, including
//     while another tab has the real profile open;
//   • supports real editing, logging and finishing a workout, reload continuity,
//     multiple isolated demo tabs, Reset demo, Exit demo and Get started;
//   • blocks live GPS, connected services, backups/imports/reset, native bridges
//     and external network calls;
//   • works offline from the service-worker shell.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { buildSyntheticAthleteState } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    if (pathname === '/demo' || pathname === '/demo/') {
      const body = await readFile(path.join(ROOT, 'index.html'));
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(body);
      return;
    }
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse('2026-12-23T09:00:00+11:00'); // Wednesday, sample week 13

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

async function snapshotReal(page) {
  return page.evaluate(async (key) => {
    const local = {};
    for (const k of Object.keys(localStorage)) local[k] = localStorage.getItem(k);
    const marker = await new Promise((resolve) => {
      const req = indexedDB.open('HybridTrainingDB', 5);
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction('routes', 'readonly');
          const get = tx.objectStore('routes').get('route:real_marker');
          get.onsuccess = () => { const value = get.result || null; db.close(); resolve(value); };
          get.onerror = () => { db.close(); resolve(null); };
        } catch { db.close(); resolve(null); }
      };
    });
    return { local, marker, rawState: localStorage.getItem(key) };
  }, STORAGE_KEY);
}

async function openDemo(page, url = `${base}/demo`) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 25000 });
  await page.waitForSelector('#demoModeChip', { state: 'visible', timeout: 10000 });
}

async function demoState(page) {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

async function editDemoName(page, name) {
  await page.locator('#homeSettingsBtn').click();
  await page.waitForSelector('#settingsOverlay.active', { timeout: 10000 });
  const profileCard = page.locator('#settingsOverlay [data-action="open-settings-profile"]').first();
  if (await profileCard.count()) await profileCard.click();
  await page.waitForSelector('#settingsNameInput', { timeout: 10000 });
  await page.fill('#settingsNameInput', name);
  await page.locator('#settingsNameInput').blur();
  await page.waitForTimeout(350);
}

try {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: 'Australia/Sydney', reducedMotion: 'reduce',
  });
  await context.addInitScript(pinClock, CLOCK);

  // ── 1. Real populated profile with genuine local state and IndexedDB ─────
  const realPage = await context.newPage();
  const realErrors = [];
  realPage.on('pageerror', (error) => realErrors.push(error.message));
  await realPage.goto(`${base}/`, { waitUntil: 'load' });
  const realSeed = buildSyntheticAthleteState({ theme: 'dark' });
  realSeed.settings.name = 'Real Athlete';
  realSeed.settings.onboardingComplete = true;
  realSeed.settings.sex = 'male';
  realSeed.schemaVersion = 23;
  realSeed.weeks['5'].notes = { mon: 'Real profile private note' };
  realSeed.bodyWeightLog.push({ date: '2026-12-01', weight: 88.8 });
  await realPage.evaluate(async ({ key, state }) => {
    localStorage.clear();
    localStorage.setItem(key, JSON.stringify(state));
    localStorage.setItem('openhybrid:real-marker', 'keep-real-data');
    await new Promise((resolve) => {
      const req = indexedDB.open('HybridTrainingDB', 5);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('runMaps')) db.createObjectStore('runMaps');
        if (!db.objectStoreNames.contains('routes')) {
          const store = db.createObjectStore('routes', { keyPath: 'id' });
          store.createIndex('by_slot', 'slotKey', { unique: false });
        }
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
        if (!db.objectStoreNames.contains('activityStreams')) db.createObjectStore('activityStreams', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('backupStaging')) db.createObjectStore('backupStaging', { keyPath: 'id' });
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('routes', 'readwrite');
        tx.objectStore('routes').put({
          id: 'route:real_marker', sessionId: 'real_marker', activationId: 'act_real',
          week: '5', day: 'mon', localDate: '2026-11-30', slotKey: 'act_real|5|mon',
          updatedTs: 1796000000000, coordinates: [[-37.8, 144.9], [-37.81, 144.91]], quality: null,
        });
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onerror = () => { db.close(); resolve(false); };
      };
    });
  }, { key: STORAGE_KEY, state: realSeed });
  await realPage.reload({ waitUntil: 'load' });
  await realPage.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
  await realPage.waitForTimeout(300);
  const before = await snapshotReal(realPage);
  const stateBefore = JSON.parse(before.rawState);
  ok(stateBefore.settings.name === 'Real Athlete', 'real profile boots with its own name');
  ok(before.marker?.id === 'route:real_marker', 'real profile IndexedDB route is seeded');
  ok(realErrors.length === 0, 'real profile boots without page errors');

  // ── 2. Existing user opens the shareable demo URL in a second tab ────────
  const demoPage = await context.newPage();
  const demoErrors = [];
  const externalRequests = [];
  demoPage.on('pageerror', (error) => demoErrors.push(error.message));
  demoPage.on('request', (request) => {
    const u = request.url();
    if (!u.startsWith(base) && /^https?:/.test(u)) externalRequests.push(u);
  });
  await openDemo(demoPage);
  ok(demoPage.url().endsWith('/demo'), 'direct /demo URL stays on the clean shareable path');
  ok(await demoPage.locator('#demoModeChip').isVisible(), 'persistent Demo mode indicator is visible');
  ok(await demoPage.locator('#onboardingOverlay.active').count() === 0, 'demo bypasses onboarding');
  ok(/Maya/.test(await demoPage.locator('#homeGreeting').innerText()), 'demo home greets the fictional athlete');
  ok(/Start workout/.test(await demoPage.locator('#view-home').innerText()), 'demo home presents today’s planned workout');
  ok(/Recovery/.test(await demoPage.locator('#view-home').innerText()), 'demo home includes recovery/readiness context');
  ok(await demoPage.evaluate(() => localStorage.getItem('openhybrid:real-marker')) === null, 'demo cannot read the real localStorage marker');
  const bridgeState = await demoPage.evaluate(() => [
    'HybridStateMirrorBridge', 'HybridGarminBridge', 'HybridHealthBridge', 'HybridGpsBridge',
    'HybridNotifyBridge', 'HybridAutoBackupBridge', 'HybridRemoteBackupBridge', 'HybridFileExportBridge',
  ].map((name) => typeof (/** @type {any} */ (window))[name]));
  ok(bridgeState.every((type) => type === 'undefined'), 'native integration bridges are unavailable in demo mode');
  const geo = await demoPage.evaluate(() => new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(() => resolve('granted'), (error) => resolve(`error:${error.code}`));
  }));
  ok(geo === 'error:1', 'demo geolocation is denied without prompting');
  const blockedFetch = await demoPage.evaluate(() => fetch('https://example.com/collect', { method: 'POST' }).then(() => 'sent', (error) => error.message));
  ok(/disabled in demo mode/i.test(blockedFetch), 'demo blocks external network writes');
  ok(externalRequests.length === 0, 'demo boot made no external network requests');
  ok(demoErrors.length === 0, 'demo boots without page errors');

  // Real tab data is byte-for-byte unchanged after demo boot.
  const afterBoot = await snapshotReal(realPage);
  ok(afterBoot.rawState === before.rawState, 'real localStorage state is unchanged after demo boot');
  ok(JSON.stringify(afterBoot.marker) === JSON.stringify(before.marker), 'real IndexedDB route is unchanged after demo boot');
  ok(afterBoot.local['openhybrid:real-marker'] === 'keep-real-data', 'real marker key is unchanged after demo boot');

  // ── 3. Editing preferences, logging and finishing a demo workout ─────────
  await editDemoName(demoPage, 'Riley Demo');
  let demo = await demoState(demoPage);
  ok(demo?.settings?.name === 'Riley Demo', 'demo profile name edits persist in the isolated demo namespace');
  await openDemo(demoPage);
  ok(/Riley/.test(await demoPage.locator('#homeGreeting').innerText()), 'reopening the demo preserves the demo edit');
  ok(await demoPage.locator('#demoModeChip').isVisible(), 'Demo mode indicator returns after reload');

  await demoPage.locator('#view-home [data-action="start-today-workout"]:visible').first().click();
  await demoPage.waitForSelector('#view-workout.active', { timeout: 15000 });
  const firstSetInput = demoPage.locator('.input-set-value-node').first();
  await firstSetInput.fill('0:45');
  await demoPage.locator('.gym-check').first().click();
  await demoPage.waitForTimeout(400);
  await demoPage.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
  await demoPage.waitForSelector('#summaryModal.active', { timeout: 10000 });
  await demoPage.locator('#summarySaveAction').click();
  await demoPage.waitForFunction(() => {
    const summary = document.getElementById('summaryModal');
    return !summary || !summary.classList.contains('active');
  }, null, { timeout: 15000 });
  await demoPage.waitForTimeout(600);
  demo = await demoState(demoPage);
  const currentWeek = demo?.weeks?.[demo.currentWeek];
  const wedPlank = currentWeek?.lifts?.wed?.Plank || [];
  ok(wedPlank[0]?.c === true && Number(wedPlank[0]?.sec) === 45, 'demo workout set saves to the isolated demo state');
  ok(currentWeek?.sessionStatus?.wed === 'finished', 'finishing the demo workout records it as finished');

  // Reset demo restores the original sample and leaves real state intact.
  await demoPage.locator('#demoModeChip').click();
  await demoPage.waitForSelector('#demoModeSheet.active', { timeout: 10000 });
  await demoPage.locator('[data-demo-action="reset"]').click();
  await demoPage.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 25000 });
  await demoPage.waitForSelector('#demoModeChip', { state: 'visible', timeout: 10000 });
  ok(/Maya/.test(await demoPage.locator('#homeGreeting').innerText()), 'Reset demo restores the original sample athlete');
  demo = await demoState(demoPage);
  ok(!demo?.weeks?.[demo.currentWeek]?.lifts?.wed?.Plank?.[0]?.c, 'Reset demo clears demo workout edits');

  // ── 4. Disabled real-service / backup controls fail safely ───────────────
  let downloaded = 0;
  demoPage.on('download', () => { downloaded += 1; });
  const blockedToast = await demoPage.evaluate(async () => {
    const button = document.createElement('button');
    button.setAttribute('data-action', 'export-data');
    button.textContent = 'probe';
    document.body.appendChild(button);
    button.click();
    button.remove();
    await new Promise((resolve) => setTimeout(resolve, 60));
    return document.getElementById('sysToast')?.textContent || '';
  });
  ok(/Demo mode is temporary/i.test(blockedToast) && downloaded === 0, 'demo blocks backup exports with an actionable message');

  // ── 5. Offline demo shell ────────────────────────────────────────────────
  await demoPage.evaluate(() => navigator.serviceWorker?.ready);
  await demoPage.reload({ waitUntil: 'load' });
  await demoPage.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
  await demoPage.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });
  await context.setOffline(true);
  await demoPage.reload({ waitUntil: 'load' });
  await demoPage.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
  ok(await demoPage.locator('#demoModeChip').isVisible(), 'demo boots offline from the service-worker shell');
  await context.setOffline(false);

  // ── 6. Separate demo tab gets its own fresh namespace ────────────────────
  const demoTab2 = await context.newPage();
  await openDemo(demoTab2);
  ok(/Maya/.test(await demoTab2.locator('#homeGreeting').innerText()), 'a new demo tab starts from a fresh sample dataset');

  // ── 7. Exit demo returns the existing user to their real profile ─────────
  await demoPage.locator('#demoModeChip').click();
  await demoPage.waitForSelector('#demoModeSheet.active', { timeout: 10000 });
  await Promise.all([
    demoPage.waitForURL(`${base}/`, { timeout: 15000 }),
    demoPage.locator('[data-demo-action="exit"]').click(),
  ]);
  await demoPage.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
  ok(/Real/.test(await demoPage.locator('#homeGreeting').innerText()), 'Exit demo returns to the existing real profile');
  const afterExit = await snapshotReal(realPage);
  ok(afterExit.rawState === before.rawState, 'real localStorage state is unchanged after demo edits, reload, reset and exit');
  ok(JSON.stringify(afterExit.marker) === JSON.stringify(before.marker), 'real IndexedDB is unchanged after demo edits, reload, reset and exit');
  ok(afterExit.local['openhybrid:real-marker'] === 'keep-real-data', 'real marker remains after Exit demo');
  await demoPage.locator('#demoModeChip').count().then((count) => ok(count === 0, 'Demo mode indicator disappears outside demo mode'));
  await demoTab2.close();
  await realPage.close();
  await demoPage.close();
  await context.close();

  // ── 8. Fresh visitor direct URL + Get started reaches normal onboarding ──
  const freshContext = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: 'Australia/Sydney', reducedMotion: 'reduce',
  });
  await freshContext.addInitScript(pinClock, CLOCK);
  const fresh = await freshContext.newPage();
  await openDemo(fresh);
  ok(/Maya/.test(await fresh.locator('#homeGreeting').innerText()), 'fresh visitor direct /demo enters the populated demo');
  await fresh.locator('#demoModeChip').click();
  await fresh.waitForSelector('#demoModeSheet.active', { timeout: 10000 });
  await Promise.all([
    fresh.waitForURL(`${base}/`, { timeout: 15000 }),
    fresh.locator('[data-demo-action="start"]').click(),
  ]);
  await fresh.waitForSelector('#onboardingOverlay.active', { timeout: 20000 });
  ok(await fresh.locator('[data-action="ob-start-new"]').isVisible(), 'Get started exits demo to the normal welcome experience');
  ok(await fresh.evaluate((key) => localStorage.getItem(key) === null, STORAGE_KEY), 'fresh visitor does not receive demo data in real storage');
  await freshContext.close();
} finally {
  await browser.close().catch(() => {});
  server.close();
}

if (failures.length) {
  console.error(`\ndemo-mode-browser-check: ${failures.length} FAILURE(S):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\ndemo-mode-browser-check: PASS — isolated, populated, interactive, offline-capable public demo.');
