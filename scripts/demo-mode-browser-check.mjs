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
import { settingsCategoryForPage } from '../js/settings/categories.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
let swOverride = null;
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    if (pathname === '/sw.js' && swOverride) {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(swOverride);
      return;
    }
    if (pathname === '/demo' || pathname === '/demo/') {
      const body = await readFile(path.join(ROOT, 'index.html'));
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(body);
      return;
    }
    // Mirror Cloudflare Workers Assets canonicalisation so the offline demo
    // check exercises the production `/index.html` → `/` 307 cached redirect.
    if (pathname === '/index.html') {
      res.writeHead(307, { location: '/' });
      res.end();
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

/** Read the visible Home greeting from either the New dashboard or Classic. */
async function greetingText(page) {
  const next = page.locator('.dsh-home h1');
  if (await next.count()) return next.first().innerText();
  return page.locator('#homeGreeting').innerText();
}

/** Open Settings from whichever Home surface is active. */
async function openDemoSettings(page) {
  if (await page.locator('#settingsOverlay.active').count()) return;
  const nextGear = page.locator('.dsh-home [data-action="open-settings"]:visible');
  if (await nextGear.count()) await nextGear.first().click();
  else await page.locator('#homeSettingsBtn').click();
  await page.waitForSelector('#settingsOverlay.active', { timeout: 10000 });
}

async function editDemoName(page, name) {
  await openDemoSettings(page);
  const profileCard = page.locator('#settingsOverlay [data-action="open-settings-profile"]').first();
  if (await profileCard.count()) await profileCard.click();
  await page.waitForSelector('#settingsNameInput', { timeout: 10000 });
  await page.fill('#settingsNameInput', name);
  await page.locator('#settingsNameInput').blur();
  await page.waitForTimeout(350);
}

async function backToSettingsHome(page) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) return;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]:visible').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(160);
  }
  await page.waitForSelector('#settingsPageHost .s-home', { timeout: 5000 });
}
async function openSettingsLeaf(page, id) {
  await openDemoSettings(page);
  await backToSettingsHome(page);
  const category = settingsCategoryForPage(id);
  if (!category) throw new Error(`No settings category for ${id}`);
  const direct = category.leaves.length === 1 && category.leaves[0] !== 'profile';
  if (!direct) {
    await page.locator(`#settingsPageHost [data-action="open-settings-category"][data-context="${category.id}"]`).click();
  }
  await page.waitForSelector(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`, { timeout: 5000 });
  await page.locator(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`).click();
  await page.waitForSelector('#settingsPageHost .s-page', { timeout: 5000 });
}
async function closeDemoSettings(page) {
  await backToSettingsHome(page);
  await page.locator('#settingsOverlay [data-action="close-settings"]:visible').first().click();
  await page.waitForFunction(() => !document.getElementById('settingsOverlay')?.classList.contains('active'), null, { timeout: 5000 });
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
  ok(/Maya/.test(await greetingText(demoPage)), 'demo home greets the fictional athlete');
  ok(/Start workout/.test(await demoPage.locator('#view-home').innerText()), 'demo home presents today’s planned workout');
  ok(/Recovery|Readiness/i.test(await demoPage.locator('#view-home').innerText()), 'demo home includes recovery/readiness context');
  ok(await demoPage.evaluate(() => localStorage.getItem('openhybrid:real-marker')) === null, 'demo cannot read the real localStorage marker');
  const namedIsolation = await demoPage.evaluate(() => ({
    prop: localStorage['openhybrid:real-marker'],
    inKeys: Object.keys(localStorage).includes('openhybrid:real-marker'),
    hasReal: 'openhybrid:real-marker' in localStorage,
    keys: Object.keys(localStorage),
  }));
  ok(namedIsolation.prop === undefined && !namedIsolation.inKeys && !namedIsolation.hasReal,
    'named localStorage access and enumeration cannot expose real keys');
  ok(namedIsolation.keys.includes('hybrid_engine_v2_state'),
    'demo sees its own logical localStorage keys');
  await demoPage.evaluate(() => { localStorage.realProbe = 'demo-only-value'; });
  ok(await demoPage.evaluate(() => localStorage.getItem('realProbe')) === 'demo-only-value',
    'demo structured storage property writes stay in the demo namespace');
  ok(!('realProbe' in before.local), 'real profile has no demo property key before demo');
  const idbNames = await demoPage.evaluate(async () => (await indexedDB.databases()).map((db) => db.name));
  ok(idbNames.length > 0 && idbNames.every((name) => name.startsWith('ohdemo:')),
    'demo only enumerates namespaced IndexedDB databases');
  const rawIdbMarker = await demoPage.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('HybridTrainingDB', 5);
    req.onerror = () => resolve('error');
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('routes', 'readonly');
        const get = tx.objectStore('routes').get('route:real_marker');
        get.onsuccess = () => { const value = get.result; db.close(); resolve(value?.id || null); };
        get.onerror = () => { db.close(); resolve(null); };
      } catch { db.close(); resolve(null); }
    };
  }));
  ok(rawIdbMarker === null, 'raw unscoped IndexedDB open in demo cannot read the real route database');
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
  ok(!('realProbe' in afterBoot.local), 'demo structured property write never appears in real storage');

  // ── 3. Editing preferences, logging and finishing a demo workout ─────────
  await editDemoName(demoPage, 'Riley Demo');
  let demo = await demoState(demoPage);
  ok(demo?.settings?.name === 'Riley Demo', 'demo profile name edits persist in the isolated demo namespace');
  await openDemo(demoPage);
  ok(/Riley/.test(await greetingText(demoPage)), 'reopening the demo preserves the demo edit');
  ok(await demoPage.locator('#demoModeChip').isVisible(), 'Demo mode indicator returns after reload');

  // Personalisation preference changes stay in the demo namespace and survive
  // refresh; the real profile remains byte-for-byte untouched.
  await openSettingsLeaf(demoPage, 'once.modules');
  await demoPage.locator('#settingsPageHost [data-action="apply-experience-preset"][data-preset="running"]').click();
  await demoPage.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings?.experiencePreset === 'running', null, { timeout: 5000 });
  await openSettingsLeaf(demoPage, 'training.workout');
  await demoPage.locator('#settingsPageHost [data-setting-segment="workoutPresentation"][data-value="focus"]').click();
  await demoPage.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings?.workoutPresentation === 'focus', null, { timeout: 5000 });
  await closeDemoSettings(demoPage);
  const afterDemoPrefs = await snapshotReal(realPage);
  ok(afterDemoPrefs.rawState === before.rawState && JSON.stringify(afterDemoPrefs.marker) === JSON.stringify(before.marker),
    'demo preference changes never touch real storage or IndexedDB');
  await openDemo(demoPage);
  demo = await demoState(demoPage);
  ok(demo?.settings?.experiencePreset === 'running' && demo?.settings?.workoutPresentation === 'focus'
    && demo?.settings?.name === 'Riley Demo' && demo?.settings?.modules?.health === true
    && (demo?.healthConnect?.hrv?.length || 0) > 0,
    'demo experience preset and workout view survive refresh while health stays configured and intact');
  ok(await demoPage.evaluate(() => document.documentElement.dataset.moduleFasting === 'off'
    && document.documentElement.dataset.workoutMode === 'focus'),
    'demo preferences apply their module and workout presentation hooks');

  await demoPage.locator('#view-home [data-action="start-today-workout"]:visible').first().click();
  await demoPage.waitForSelector('#view-workout.active', { timeout: 15000 });
  await demoPage.waitForFunction(() => {
    const sticky = document.querySelector('.cockpit-session-active .cockpit-active-sticky')?.getBoundingClientRect();
    const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')?.getBoundingClientRect();
    return !!(sticky && card && card.top >= sticky.bottom - 1);
  }, null, { timeout: 8000 }).catch(() => {});
  const cockpitClearance = await demoPage.evaluate(() => {
    const sticky = document.querySelector('.cockpit-session-active .cockpit-active-sticky')?.getBoundingClientRect();
    const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')?.getBoundingClientRect();
    return sticky && card ? { stickyBottom: sticky.bottom, cardTop: card.top } : null;
  });
  ok(cockpitClearance && cockpitClearance.cardTop >= cockpitClearance.stickyBottom - 1,
    'started demo workout scrolls the first exercise clear of the sticky band');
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
  ok(/Maya/.test(await greetingText(demoPage)), 'Reset demo restores the original sample athlete');
  demo = await demoState(demoPage);
  ok(!demo?.weeks?.[demo.currentWeek]?.lifts?.wed?.Plank?.[0]?.c, 'Reset demo clears demo workout edits');
  ok(demo?.settings?.experiencePreset === 'hybrid' && demo?.settings?.workoutPresentation === 'standard'
    && demo?.settings?.name === 'Maya Chen' && demo?.settings?.modules?.fasting === false,
    'Reset demo restores the seeded experience preset and workout view');

  // Escape closes the managed sheet, clears its backdrop and restores focus.
  await demoPage.locator('#demoModeChip').click();
  await demoPage.waitForSelector('#demoModeSheet.active', { timeout: 10000 });
  await demoPage.keyboard.press('Escape');
  await demoPage.waitForFunction(() => !document.getElementById('demoModeSheet')?.classList.contains('active'), null, { timeout: 5000 });
  const escaped = await demoPage.evaluate(() => ({
    backdrop: document.getElementById('demoModeBackdrop')?.classList.contains('active'),
    focus: document.activeElement?.id,
  }));
  ok(escaped.backdrop === false && escaped.focus === 'demoModeChip',
    'Escape closes demo controls, hides the backdrop and restores focus to the chip');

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
  await demoPage.waitForSelector('#demoModeChip', { state: 'visible', timeout: 25000 });
  await demoPage.waitForFunction(() => /Maya/.test((document.querySelector('.dsh-home h1, #homeGreeting')?.textContent) || ''), null, { timeout: 20000 });
  ok(await demoPage.locator('#demoModeChip').isVisible(), 'demo boots offline from the service-worker shell');
  await context.setOffline(false);

  // A service-worker update while a demo tab is open keeps the demo namespace
  // isolated and the real profile untouched.
  const swSource = await readFile(path.join(ROOT, 'sw.js'), 'utf8');
  swOverride = swSource.replace(/const CACHE_NAME = '[^']+';/, "const CACHE_NAME = 'openhybrid-demo-update-check';") + '\n// demo SW update verification\n';
  const updateReload = demoPage.waitForEvent('load', { timeout: 30000 }).catch(() => null);
  await demoPage.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update?.();
  });
  await demoPage.waitForFunction(async () => (await caches.keys()).some((name) => name === 'openhybrid-demo-update-check'), null, { timeout: 30000 }).catch(() => {});
  await updateReload;
  await openDemo(demoPage);
  ok(await demoPage.evaluate(async () => (await caches.keys()).some((name) => name === 'openhybrid-demo-update-check')),
    'service-worker update installs the new cache for the demo shell');
  demo = await demoState(demoPage);
  ok(/Maya/.test(await greetingText(demoPage)) && demo?.settings?.experiencePreset === 'hybrid',
    'service-worker update preserves the demo namespace and seeded preferences');
  const afterSwUpdate = await snapshotReal(realPage);
  ok(afterSwUpdate.rawState === before.rawState && JSON.stringify(afterSwUpdate.marker) === JSON.stringify(before.marker),
    'service-worker update leaves real storage and IndexedDB byte-for-byte unchanged');
  swOverride = null;

  // ── 6. Separate demo tab gets its own fresh namespace ────────────────────
  const demoTab2 = await context.newPage();
  await openDemo(demoTab2);
  ok(/Maya/.test(await greetingText(demoTab2)), 'a new demo tab starts from a fresh sample dataset');

  // ── 7. Exit demo returns the existing user to their real profile ─────────
  const demoNamespacesBeforeExit = await realPage.evaluate(() =>
    [...new Set(Object.keys(localStorage).map((key) => /^ohdemo:(d_[a-z0-9]{8,32}):/.exec(key)?.[1]).filter(Boolean))]);
  await demoPage.locator('#demoModeChip').click();
  await demoPage.waitForSelector('#demoModeSheet.active', { timeout: 10000 });
  await Promise.all([
    demoPage.waitForURL(`${base}/`, { timeout: 15000 }),
    demoPage.locator('[data-demo-action="exit"]').click(),
  ]);
  await demoPage.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
  ok(/Real/.test(await greetingText(demoPage)), 'Exit demo returns to the existing real profile');
  const demoNamespacesAfterExit = await realPage.evaluate(() =>
    [...new Set(Object.keys(localStorage).map((key) => /^ohdemo:(d_[a-z0-9]{8,32}):/.exec(key)?.[1]).filter(Boolean))]);
  ok(demoNamespacesBeforeExit.length >= 2 && demoNamespacesAfterExit.length === demoNamespacesBeforeExit.length - 1,
    'Exit demo clears only the exited tab demo namespace (other demo tab retained)');
  const afterExit = await snapshotReal(realPage);
  ok(afterExit.rawState === before.rawState, 'real localStorage state is unchanged after demo edits, reload, reset and exit');
  ok(JSON.stringify(afterExit.marker) === JSON.stringify(before.marker), 'real IndexedDB is unchanged after demo edits, reload, reset and exit');
  ok(afterExit.local['openhybrid:real-marker'] === 'keep-real-data', 'real marker remains after Exit demo');
  await demoPage.locator('#demoModeChip').count().then((count) => ok(count === 0, 'Demo mode indicator disappears outside demo mode'));

  // Browser Back/Forward: Back re-enters an isolated demo; Forward returns to
  // the untouched real profile (also exercises bfcache restore safety).
  await demoPage.goBack({ waitUntil: 'load' });
  await demoPage.waitForSelector('#demoModeChip', { state: 'visible', timeout: 20000 });
  await demoPage.waitForFunction(() => /Maya/.test((document.querySelector('.dsh-home h1, #homeGreeting')?.textContent) || ''), null, { timeout: 20000 });
  ok(/Maya/.test(await greetingText(demoPage)), 'Back re-enters a fresh isolated demo');
  await demoPage.goForward({ waitUntil: 'load' });
  await demoPage.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
  // Forward can restore the view shell before the real profile greeting has
  // re-rendered; wait for the hydrated greeting rather than sampling mid-boot.
  await demoPage.waitForFunction(() => {
    const next = document.querySelector('.dsh-home h1');
    const greeting = next ? next.textContent : document.getElementById('homeGreeting')?.textContent;
    return /Real/.test(greeting || '');
  }, null, { timeout: 20000 });
  ok(/Real/.test(await greetingText(demoPage)), 'Forward returns to the real profile');
  ok(await demoPage.locator('#demoModeChip').count() === 0, 'Demo indicator does not appear after Forward to real app');
  const afterForward = await snapshotReal(realPage);
  ok(afterForward.rawState === before.rawState && JSON.stringify(afterForward.marker) === JSON.stringify(before.marker),
    'real storage and IndexedDB remain byte-for-byte unchanged after Back/Forward');

  // Orphan demo namespaces from closed tabs are reclaimed after 24h without
  // touching fresh demo tabs or real data.
  await realPage.evaluate(() => {
    const old = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const fresh = new Date(Date.now() - 60 * 1000).toISOString();
    localStorage.setItem('ohdemo:d_orphan00000001:hybrid_engine_v2_state', 'stale');
    localStorage.setItem('ohdemo:d_orphan00000001:__last_seen', old);
    localStorage.setItem('ohdemo:d_orphan00000002:hybrid_engine_v2_state', 'fresh');
    localStorage.setItem('ohdemo:d_orphan00000002:__last_seen', fresh);
  });
  const demoTab3 = await context.newPage();
  await openDemo(demoTab3);
  const orphanCheck = await realPage.evaluate(() => ({
    stale: localStorage.getItem('ohdemo:d_orphan00000001:hybrid_engine_v2_state'),
    fresh: localStorage.getItem('ohdemo:d_orphan00000002:hybrid_engine_v2_state'),
    real: localStorage.getItem('openhybrid:real-marker'),
  }));
  ok(orphanCheck.stale === null && orphanCheck.fresh === 'fresh' && orphanCheck.real === 'keep-real-data',
    'stale orphan demo namespace is reclaimed; fresh demo and real data are preserved');
  await realPage.evaluate(() => {
    localStorage.removeItem('ohdemo:d_orphan00000002:hybrid_engine_v2_state');
    localStorage.removeItem('ohdemo:d_orphan00000002:__last_seen');
  });
  await demoTab3.close();
  await demoTab2.close();
  await realPage.close();
  await demoPage.close();
  await context.close();

  // ── 8. Fail-closed demo initialisation (storage isolation unavailable) ───
  const failContext = await createBrowserContext(browser, { viewport: { width: 390, height: 844 } });
  await failContext.addInitScript(pinClock, CLOCK);
  await failContext.addInitScript(() => {
    if (location.pathname === '/demo') {
      try { Object.defineProperty(window, 'Storage', { configurable: true, value: undefined }); } catch { /* ignore */ }
    }
  });
  const failPage = await failContext.newPage();
  await failPage.goto(`${base}/`, { waitUntil: 'load' });
  const failSeed = buildSyntheticAthleteState({ theme: 'dark' });
  failSeed.settings.name = 'Real Protected';
  failSeed.settings.onboardingComplete = true;
  failSeed.settings.sex = 'female';
  failSeed.schemaVersion = 23;
  await failPage.evaluate(({ key, state }) => {
    localStorage.clear();
    localStorage.setItem(key, JSON.stringify(state));
    localStorage.setItem('openhybrid:fail-marker', 'protected');
  }, { key: STORAGE_KEY, state: failSeed });
  await failPage.goto(`${base}/demo`, { waitUntil: 'load' });
  await failPage.waitForSelector('.demo-unavailable', { timeout: 15000 });
  ok(/couldn't start the sample demo safely/i.test(await failPage.locator('.demo-unavailable').innerText()),
    'unavailable isolation fails closed with an explanatory notice');
  const failState = await failPage.evaluate(() => ({
    marker: localStorage.getItem('openhybrid:fail-marker'),
    real: localStorage.getItem('hybrid_engine_v2_state'),
    demoKeys: Object.keys(localStorage).filter((key) => key.startsWith('ohdemo:')),
  }));
  ok(failState.marker === 'protected' && failState.real && failState.demoKeys.length === 0,
    'failed demo initialisation leaves real storage untouched and writes no demo state');
  await failContext.close();

  // ── 8b. 320px visual contract: reserved strip, no overlap or overflow ─────
  const narrowContext = await createBrowserContext(browser, {
    viewport: { width: 320, height: 700 }, colorScheme: 'dark', timezoneId: 'Australia/Sydney', reducedMotion: 'reduce',
  });
  await narrowContext.addInitScript(pinClock, CLOCK);
  const narrow = await narrowContext.newPage();
  await openDemo(narrow);
  const narrowLayout = await narrow.evaluate(() => {
    const chip = document.getElementById('demoModeChip');
    const cr = chip.getBoundingClientRect();
    const overlaps = [];
    for (const el of document.querySelectorAll('button, a, h1, h2, input, select, textarea, [data-icon]')) {
      if (el === chip || chip.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0' || el.closest('[inert]')) continue;
      if (r.top > 130 || r.bottom < 0) continue;
      if (cr.left < r.right - 1 && cr.right > r.left + 1 && cr.top < r.bottom - 1 && cr.bottom > r.top + 1) {
        overlaps.push(`${el.tagName}#${el.id}.${String(el.className || '').slice(0, 30)}`);
      }
    }
    return { overflow: document.documentElement.scrollWidth > innerWidth + 1, overlaps };
  });
  ok(!narrowLayout.overflow && narrowLayout.overlaps.length === 0,
    '320px demo layout reserves the demo strip with no overlap or horizontal overflow');
  await narrowContext.close();

  // ── 9. Fresh visitor direct URL + Get started reaches normal onboarding ──
  const freshContext = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: 'Australia/Sydney', reducedMotion: 'reduce',
  });
  await freshContext.addInitScript(pinClock, CLOCK);
  const fresh = await freshContext.newPage();
  await openDemo(fresh);
  ok(/Maya/.test(await greetingText(fresh)), 'fresh visitor direct /demo enters the populated demo');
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
