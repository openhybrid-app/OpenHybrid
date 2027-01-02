// =============================================================================
// 0.43.0 M1 — personalisation, backgrounds, presets, density and icons (real Chromium)
//
// Exercises the production app against isolated synthetic data only:
//   • appearance density + reset, backgrounds row;
//   • local IndexedDB background binary storage, metadata stripping, bounds,
//     draft/cancel with no writes, adjust/save, delete, missing-resource
//     recovery + replace, opt-in pack export/import and 320px/200% reflow;
//   • dashboard presets (apply/undo/save/apply background/duplicate/rename/
//     delete/undo), card size, greeting and quick actions in New + Classic Home;
//   • seasonal automatic launcher icon (opt-in, preview on web, verified native
//     switch/restore with a simulated Android bridge on a December date).
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
const server = createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const failures = [];
const passes = [];
const ok = (condition, label) => { if (condition) passes.push(label); else { failures.push(label); console.error(`FAIL: ${label}`); } };

const nextSeed = (extra = {}) => {
  const seed = buildSyntheticAthleteState({ theme: 'dark' });
  const baseUi = seed.settings.ui || {};
  seed.settings.ui = {
    ...baseUi,
    home: {
      hidden: [], order: ['weekStrip', 'insight', 'recovery', 'strengthWeek', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'],
      ...(baseUi.home || {}),
    },
    progress: baseUi.progress || { hidden: [], order: [] },
    dashboard: {
      ...(baseUi.dashboard || {}),
      experience: 'next',
      presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
      cards: { order: ['brief', 'readiness', 'weekStrip', 'indicators', 'upcoming', 'context'], hidden: [] },
    },
  };
  Object.assign(seed.settings, extra.settings || {});
  return seed;
};

const boot = async (seed, options = {}) => {
  const context = await createBrowserContext(browser, {
    viewport: options.viewport || { width: 390, height: 844 },
    colorScheme: options.colorScheme || 'dark',
    timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });
  await context.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* ignore */ } }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, options.clockMs || SYNTHETIC_CLOCK_MS);
  if (options.initScript) await context.addInitScript(options.initScript.fn, options.initScript.arg);
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#view-home.active', { timeout: 20000 });
  await page.waitForFunction(() => document.documentElement.dataset.studio3 === 'on', null, { timeout: 10000 });
  await page.waitForTimeout(250);
  return { context, page, errors };
};

const storedSettings = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings || {});
const clickConfirm = async (page, labelMatch = null) => {
  await page.waitForSelector('.cmodal', { state: 'visible' });
  if (labelMatch) {
    const btn = page.locator('.cmodal button').filter({ hasText: labelMatch }).last();
    if (await btn.count()) await btn.click();
    else await page.locator('.cmodal button').last().click();
  } else {
    await page.locator('.cmodal button').last().click();
  }
  await page.waitForTimeout(220);
};
const addExifMarker = (jpeg, marker = 'GPS_SECRET_TEST') => {
  const payload = Buffer.concat([Buffer.from([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]), Buffer.from(marker, 'latin1')]);
  const len = payload.length + 2;
  const seg = Buffer.concat([Buffer.from([0xff, 0xe1, (len >> 8) & 0xff, len & 0xff]), payload]);
  return Buffer.concat([jpeg.subarray(0, 2), seg, jpeg.subarray(2)]);
};

try {
  // ── 1. Appearance density + backgrounds row ───────────────────────────────
  const { context, page, errors } = await boot(nextSeed());
  await page.goto(BASE + '/#/settings/appearance', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance"]', { timeout: 15000 });
  ok(await page.locator('[data-s3-density]').count() === 2, 'density control renders Comfortable and Compact');
  const comfortablePadding = await page.locator('.s3-card').first().evaluate((el) => getComputedStyle(el).paddingTop);
  await page.click('[data-s3-density="compact"]'); await page.waitForTimeout(140);
  ok((await page.evaluate(() => document.documentElement.dataset.density)) === 'compact' && (await storedSettings(page)).studio3.appearance.density === 'compact', 'compact density applies to root and persists');
  const compactPadding = await page.locator('.s3-card').first().evaluate((el) => getComputedStyle(el).paddingTop);
  ok(parseFloat(compactPadding) < parseFloat(comfortablePadding), `compact density tightens card spacing (${comfortablePadding} → ${compactPadding})`);
  ok(await page.locator('[data-action="open-settings-page"][data-context="appearance.backgrounds"]').count() === 1, 'Appearance links to Backgrounds');
  await page.click('[data-s3-appearance-reset]'); await page.waitForTimeout(160);
  ok((await storedSettings(page)).studio3.appearance.density === 'comfortable' && (await page.evaluate(() => document.documentElement.dataset.density)) === 'comfortable', 'Reset appearance restores density default');

  // ── 2. Backgrounds: draft/cancel, save, metadata strip, bounds, limits ─────
  await page.click('[data-action="open-settings-page"][data-context="appearance.backgrounds"]');
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('[data-bg-loading]'), null, { timeout: 10000 });
  ok((await page.locator('#settingsPageHost').innerText()).includes('No personal background'), 'empty background library explains local-only behaviour');

  const jpegBase64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 2400; canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 2400, 1200);
    g.addColorStop(0, '#0c4a6e'); g.addColorStop(0.5, '#115e59'); g.addColorStop(1, '#334155');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 2400, 1200);
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(1900, 340, 180, 0, Math.PI * 2); ctx.fill();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  });
  const jpegBuf = addExifMarker(Buffer.from(jpegBase64, 'base64'));
  const jpegFile = { name: 'Studio ridge.jpg', mimeType: 'image/jpeg', buffer: jpegBuf };
  const idbCount = () => page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('HybridAppearanceDB', 1);
    req.onerror = () => resolve(-1);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('backgrounds')) { db.close(); resolve(0); return; }
      const tx = db.transaction('backgrounds', 'readonly');
      const keys = tx.objectStore('backgrounds').getAllKeys();
      keys.onsuccess = () => { const n = keys.result.length; db.close(); resolve(n); };
      keys.onerror = () => { db.close(); resolve(-1); };
    };
  }));

  await page.setInputFiles('#s3BgFileInput', jpegFile);
  await page.waitForSelector('[data-bg-editor]', { timeout: 10000 });
  ok(await page.locator('.s3-bg-preview__image').count() === 1, 'new background opens a draft with live preview');
  await page.click('[data-bg-cancel]'); await page.waitForTimeout(180);
  ok((await storedSettings(page)).studio3?.backgrounds?.items?.length !== 1 && (await idbCount()) === 0, 'Cancel draft writes no metadata or binary');

  await page.setInputFiles('#s3BgFileInput', jpegFile);
  await page.waitForSelector('[data-bg-editor]');
  await page.fill('[data-bg-draft="name"]', 'Studio ridge');
  await page.locator('[data-bg-draft="dim"]').fill('70');
  await page.locator('[data-bg-draft="blur"]').fill('6');
  await page.locator('[data-bg-draft="focusX"]').fill('25');
  await page.locator('[data-bg-draft="focusY"]').fill('60');
  await page.locator('[data-bg-draft="zoom"]').fill('140');
  await page.selectOption('[data-bg-draft="scope"]', 'dashboard');
  await page.waitForTimeout(100);
  ok((await page.locator('[data-bg-value="dim"]').innerText()) === '70%' && (await page.locator('.s3-bg-preview').evaluate((el) => getComputedStyle(el).getPropertyValue('--bg-preview-blur').trim())) === '6px' && (await page.locator('.s3-bg-preview').evaluate((el) => getComputedStyle(el).getPropertyValue('--bg-preview-zoom').trim())) === '1.4', 'draft controls update the live preview before saving');
  await page.click('[data-bg-save]');
  await page.waitForSelector('[data-bg-item]', { timeout: 10000 });
  const afterSave = await storedSettings(page);
  const bg = afterSave.studio3.backgrounds;
  const item = bg.items[0];
  ok(bg.items.length === 1 && item.name === 'Studio ridge' && item.width <= 1920 && item.width > 1000 && item.bytes <= 2.5 * 1024 * 1024, `saved background metadata bounded (${JSON.stringify(item)})`);
  ok(bg.activeId === item.id && bg.dim === 70 && bg.blur === 6 && bg.focusX === 25 && bg.focusY === 60 && bg.zoom === 140 && bg.scope === 'dashboard', 'saved background appearance settings persist');
  const localRaw = await page.evaluate(() => localStorage.getItem('hybrid_engine_v2_state') || '');
  ok(!localRaw.includes('GPS_SECRET_TEST') && !localRaw.includes('data:image') && !localRaw.includes(jpegBase64.slice(0, 40)), 'localStorage holds bounded metadata only (no binary or metadata marker)');
  const blobInfo = await page.evaluate((id) => new Promise((resolve) => {
    const req = indexedDB.open('HybridAppearanceDB', 1);
    req.onsuccess = () => {
      const db = req.result; const tx = db.transaction('backgrounds', 'readonly');
      const get = tx.objectStore('backgrounds').get(id);
      get.onsuccess = async () => {
        const rec = get.result;
        if (!rec?.blob) { db.close(); resolve(null); return; }
        const bytes = new Uint8Array(await rec.blob.arrayBuffer());
        const marker = Array.from(bytes).map((b) => String.fromCharCode(b)).join('').includes('GPS_SECRET_TEST');
        db.close();
        resolve({ size: bytes.length, type: rec.type, jpeg: bytes[0] === 0xff && bytes[1] === 0xd8, marker });
      };
      get.onerror = () => { db.close(); resolve(null); };
    };
    req.onerror = () => resolve(null);
  }), item.id);
  ok(blobInfo && blobInfo.jpeg && blobInfo.type === 'image/jpeg' && blobInfo.size <= 2.5 * 1024 * 1024 && !blobInfo.marker, `IndexedDB stores re-encoded JPEG with EXIF marker stripped (${JSON.stringify(blobInfo)})`);
  ok((await page.evaluate(() => document.documentElement.dataset.s3Background)) === 'on', 'active background loads into runtime layer');
  ok(await page.locator('#s3BackgroundLayer .s3-bg-layer__image').count() === 1, 'background layer exists in DOM');

  // Adjust draft cancel leaves stored values untouched; save updates them.
  await page.click(`[data-bg-edit="${item.id}"]`); await page.waitForSelector('[data-bg-editor]');
  await page.locator('[data-bg-draft="dim"]').fill('10');
  await page.click('[data-bg-cancel]'); await page.waitForTimeout(140);
  ok((await storedSettings(page)).studio3.backgrounds.dim === 70, 'cancelling Adjust writes nothing');
  await page.click(`[data-bg-edit="${item.id}"]`); await page.waitForSelector('[data-bg-editor]');
  await page.locator('[data-bg-draft="blur"]').fill('4');
  await page.locator('[data-bg-draft="focusX"]').fill('80');
  await page.click('[data-bg-save]'); await page.waitForTimeout(300);
  ok((await storedSettings(page)).studio3.backgrounds.dim === 70 && (await storedSettings(page)).studio3.backgrounds.blur === 4 && (await storedSettings(page)).studio3.backgrounds.focusX === 80, 'saving Adjust updates blur/focus without changing other values');

  // Up to 3 images, fourth rejected.
  const makePng = (page, color) => page.evaluate(async (hex) => {
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 400;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = hex; ctx.fillRect(0, 0, 640, 400);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(40, 40, 120, 80);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }, color);
  for (const [name, color] of [['Second.png', '#7c3aed'], ['Third.png', '#b45309']]) {
    const bytes = Buffer.from(await makePng(page, color), 'base64');
    await page.setInputFiles('#s3BgFileInput', { name, mimeType: 'image/png', buffer: bytes });
    await page.waitForSelector('[data-bg-editor]');
    await page.click('[data-bg-save]');
    await page.waitForFunction((count) => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.backgrounds.items.length === count, name === 'Second.png' ? 2 : 3, { timeout: 10000 });
    await page.waitForTimeout(180);
  }
  ok((await storedSettings(page)).studio3.backgrounds.items.length === 3 && (await idbCount()) === 3, 'three backgrounds saved in metadata and IndexedDB');
  ok(await page.locator('[data-bg-add]').getAttribute('aria-disabled') === 'true', 'Add image is disabled at the three-image limit');
  const fourth = Buffer.from(await makePng(page, '#2563eb'), 'base64');
  await page.setInputFiles('#s3BgFileInput', { name: 'Fourth.png', mimeType: 'image/png', buffer: fourth });
  await page.waitForSelector('[data-bg-error]', { timeout: 10000 });
  ok((await page.locator('[data-bg-error]').innerText()).includes('up to 3') && (await storedSettings(page)).studio3.backgrounds.items.length === 3, 'fourth image is rejected with a clear limit message');
  const items = (await storedSettings(page)).studio3.backgrounds.items;
  const firstId = item.id;
  const secondId = items.find((entry) => entry.id !== firstId).id;

  // Use / stop using active background.
  await page.click(`[data-bg-use="${secondId}"]`); await page.waitForTimeout(300);
  ok((await storedSettings(page)).studio3.backgrounds.activeId === secondId, 'Use switches the active background');
  await page.click('[data-bg-clear]'); await page.waitForTimeout(300);
  ok((await storedSettings(page)).studio3.backgrounds.activeId === '' && (await page.evaluate(() => document.documentElement.dataset.s3Background)) === 'off', 'Stop using restores theme-only background');
  await page.click(`[data-bg-use="${firstId}"]`); await page.waitForTimeout(300);

  // Delete third item (confirm) removes metadata and binary.
  const thirdId = items.find((entry) => entry.id !== firstId && entry.id !== secondId).id;
  await page.click(`[data-bg-delete="${thirdId}"]`);
  await clickConfirm(page, 'Delete background');
  await page.waitForFunction((id) => !JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.backgrounds.items.some((e) => e.id === id), thirdId, { timeout: 10000 });
  await page.waitForTimeout(160);
  ok((await storedSettings(page)).studio3.backgrounds.items.length === 2 && (await idbCount()) === 2, 'Delete removes metadata and binary');

  // Pack export while both images exist.
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-bg-pack-export]')]);
  const downloadPath = await download.path();
  const packText = readFileSync(downloadPath, 'utf8');
  const packJson = JSON.parse(packText);
  ok(packJson.format === 'openhybrid-appearance-pack' && packJson.items.length === 2 && packJson.prefs.activeId === firstId, 'background pack export is explicit opt-in and includes both images');

  // Missing-resource recovery: remove active blob directly, reload, recover via Replace.
  const deleted = await page.evaluate((id) => new Promise((resolve) => {
    const req = indexedDB.open('HybridAppearanceDB', 1);
    req.onsuccess = () => { const db = req.result; const tx = db.transaction('backgrounds', 'readwrite'); tx.objectStore('backgrounds').delete(id); tx.oncomplete = () => { db.close(); resolve(true); }; tx.onerror = () => { db.close(); resolve(false); }; };
    req.onerror = () => resolve(false);
  }), firstId);
  ok(deleted && (await idbCount()) === 1, 'test setup: active binary removed directly from IndexedDB');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]', { timeout: 15000 });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('[data-bg-loading]'), null, { timeout: 10000 });
  await page.waitForFunction(() => document.documentElement.dataset.s3Background === 'missing', null, { timeout: 8000 }).catch(() => {});
  ok(await page.locator('.s3-bg-missing').count() === 1 && (await page.evaluate(() => document.documentElement.dataset.s3Background)) === 'missing', `missing binary surfaces recovery state and never crashes runtime (${JSON.stringify(await page.evaluate(() => ({ status: document.documentElement.dataset.s3Background, missing: document.querySelectorAll('.s3-bg-missing').length, present: document.querySelectorAll('[data-bg-item]').length })))})`);
  ok((await storedSettings(page)).studio3.backgrounds.items.length === 2, 'missing binary keeps metadata for recovery');
  // Missing banner on the New dashboard.
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#view-home.active', { timeout: 20000 });
  await page.waitForTimeout(350);
  ok((await page.locator('#view-home').innerText()).includes('Personal background image is missing on this device'), 'New dashboard shows quiet missing-background recovery banner');
  await page.click('[data-dsh-action="open-backgrounds"]');
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('[data-bg-loading]'), null, { timeout: 10000 });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-bg-replace="${firstId}"]`)]);
  await chooser.setFiles(jpegFile);
  await page.waitForSelector('[data-bg-editor]');
  await page.click('[data-bg-save]');
  await page.waitForFunction(() => !document.querySelector('.s3-bg-missing'), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  ok((await storedSettings(page)).studio3.backgrounds.items.length === 2 && (await idbCount()) === 2 && (await page.evaluate(() => document.documentElement.dataset.s3Background)) === 'on', 'Replace recovers missing binary under the same metadata id');
  ok((await storedSettings(page)).studio3.backgrounds.dim === 70 && (await storedSettings(page)).studio3.backgrounds.scope === 'dashboard', 'replace keeps the original appearance settings');

  // Export again after recovery, delete all, invalid import rejected, valid pack restored.
  const exportedPack = packJson;
  for (const target of [firstId, secondId]) {
    await page.click(`[data-bg-delete="${target}"]`);
    await clickConfirm(page, 'Delete background');
    await page.waitForTimeout(180);
  }
  ok((await storedSettings(page)).studio3.backgrounds.items.length === 0 && (await idbCount()) === 0, 'deleting all backgrounds clears metadata and binary');
  await page.setInputFiles('#s3BgPackInput', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"wrong"}') });
  await page.waitForSelector('[data-bg-error]', { timeout: 10000 });
  ok((await page.locator('[data-bg-error]').innerText()).includes('not an openHybrid background pack'), 'invalid background pack is rejected without writes');
  await page.setInputFiles('#s3BgPackInput', { name: 'pack.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exportedPack)) });
  await clickConfirm(page, 'Import backgrounds');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.backgrounds.items.length === 2, null, { timeout: 10000 });
  await page.waitForTimeout(320);
  const restoredBg = (await storedSettings(page)).studio3.backgrounds;
  ok(restoredBg.items.length === 2 && restoredBg.activeId === firstId && restoredBg.dim === 70 && restoredBg.scope === 'dashboard' && (await idbCount()) === 2, 'valid background pack restores images and settings atomically');
  ok((await page.evaluate(() => document.documentElement.dataset.s3Background)) === 'on', 'restored background applies immediately');

  // 320px / 200% text reflow for the Backgrounds page.
  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
  await page.waitForTimeout(200);
  const bgNarrow = await page.evaluate(() => ({
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    hostOverflow: document.getElementById('settingsPageHost').scrollWidth - document.getElementById('settingsPageHost').clientWidth,
    controls: [...document.querySelectorAll('#settingsPageHost button, #settingsPageHost [data-bg-add], #settingsPageHost input:not([type="hidden"])')].filter((el) => el.getBoundingClientRect().width > 0).every((el) => {
      const name = (el.getAttribute('aria-label') || el.textContent || '').trim() || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim());
      return !!name;
    }),
  }));
  ok(bgNarrow.docOverflow <= 1 && bgNarrow.hostOverflow <= 1 && bgNarrow.controls, `Backgrounds page reflows at 320px/200% with named controls (${JSON.stringify(bgNarrow)})`);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.setViewportSize({ width: 390, height: 844 });

  // ── 3. Background visible on New Home in dark + light + 320px ──────────────
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#view-home.active .dsh-home', { timeout: 20000 });
  await page.waitForFunction(() => document.documentElement.dataset.s3Background === 'on', null, { timeout: 10000 });
  const homeBg = await page.evaluate(() => ({
    visible: getComputedStyle(document.getElementById('s3BackgroundLayer')).display,
    image: getComputedStyle(document.querySelector('#s3BackgroundLayer .s3-bg-layer__image')).backgroundImage,
    scrim: getComputedStyle(document.documentElement).getPropertyValue('--s3-bg-scrim').trim(),
    focus: document.documentElement.dataset.s3BgScope,
  }));
  ok(homeBg.visible === 'block' && homeBg.image.includes('blob:') && homeBg.scrim.includes('0.67') && homeBg.focus === 'dashboard', `personal background layer renders on New Home with scrim (${JSON.stringify(homeBg)})`);
  await page.evaluate(async () => {
    const { updateStudio3Prefs } = await import('/js/studio3/runtime.js');
    updateStudio3Prefs((p) => ({ ...p, appearance: { ...p.appearance, mode: 'light', density: 'compact' } }));
  });
  await page.waitForTimeout(350);
  const lightBg = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    density: document.documentElement.dataset.density,
    scrim: getComputedStyle(document.documentElement).getPropertyValue('--s3-bg-scrim').trim(),
    visible: getComputedStyle(document.getElementById('s3BackgroundLayer')).display,
  }));
  ok(lightBg.theme === 'light' && lightBg.density === 'compact' && lightBg.scrim.includes('242, 247, 245') && lightBg.visible === 'block', `background keeps theme-aware scrim in Light + Compact (${JSON.stringify(lightBg)})`);
  await page.evaluate(async () => {
    const { updateStudio3Prefs } = await import('/js/studio3/runtime.js');
    updateStudio3Prefs((p) => ({ ...p, appearance: { ...p.appearance, mode: 'dark', density: 'comfortable' } }));
  });

  // ── 4. Dashboard presets, card size, greeting, quick actions, undo ─────────
  await page.goto(BASE + '/#/settings/appearance/home', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]', { timeout: 15000 });
  ok(await page.locator('.s3-preset[data-s3-preset]').count() >= 7 && await page.locator('[data-s3-preset="minimal"]').count() === 1, 'seven curated dashboard presets render');
  ok(await page.locator('.s3-preset--builtin, .s3-preset').first().isVisible(), 'preset list visible');
  const beforeMinimal = await storedSettings(page);
  await page.click('[data-s3-preset-apply="minimal"]'); await page.waitForTimeout(350);
  const minimalStored = await storedSettings(page);
  ok(minimalStored.ui.home.activePresetId === 'minimal' && minimalStored.ui.home.cardSize === 'compact' && minimalStored.ui.home.showGreeting === false && minimalStored.ui.home.hidden.includes('insight'), 'Minimal preset updates canonical Home layout');
  ok(JSON.stringify(minimalStored.ui.home.quickActions.hidden) === JSON.stringify(['checkIn', 'logActivity', 'logPast']) && minimalStored.studio3.home.metrics.length === 1 && minimalStored.studio3.home.readinessMode === 'compact', 'Minimal preset applies quick actions and Studio home display');
  ok(minimalStored.studio3.backgrounds.activeId === restoredBg.activeId, 'built-in preset leaves the personal background selected');
  ok(minimalStored.ui.dashboard.experience === 'next' && beforeMinimal.ui.dashboard.experience === 'next', 'presets never change dashboard experience/data');
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#view-home.active .dsh-home', { timeout: 20000 });
  await page.waitForTimeout(300);
  const homeMinimal = await page.evaluate(() => ({
    size: document.querySelector('.dsh-home')?.dataset.cardSize,
    greeting: document.querySelector('.dsh-header h1')?.textContent,
    quick: [...document.querySelectorAll('.dsh-quick-actions .dsh-quick-chip')].map((el) => el.textContent.trim()),
    insights: document.querySelectorAll('#homeModules [data-home-card="insight"]').length,
  }));
  ok(homeMinimal.size === 'compact' && homeMinimal.greeting === 'Today' && homeMinimal.quick.length === 2 && homeMinimal.quick.join(',') === 'Empty workout,Log weigh-in', `New Home reflects Minimal preset (${JSON.stringify(homeMinimal)})`);

  await page.goto(BASE + '/#/settings/appearance/home', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]', { timeout: 15000 });
  ok(!(await page.locator('[data-s3-home-undo]').isDisabled()), 'Undo becomes available after preset apply');
  await page.click('[data-s3-home-undo]'); await page.waitForTimeout(350);
  const afterUndo = await storedSettings(page);
  ok(afterUndo.ui.home.activePresetId === undefined && afterUndo.studio3.backgrounds.activeId === restoredBg.activeId && afterUndo.ui.home.hidden.includes('bodyweight') === beforeMinimal.ui.home.hidden.includes('bodyweight'), 'Undo restores the previous layout and background');
  ok(afterUndo.studio3.home.metrics.length === 4 && afterUndo.ui.home.showGreeting !== false, 'Undo restores Studio home display and greeting');

  // Direct controls: card size, classic density, greeting, quick action order/visibility/guard/reset.
  await page.click('[data-s3-card-size="spacious"]'); await page.waitForTimeout(240);
  ok((await storedSettings(page)).ui.home.cardSize === 'spacious', 'Card size control writes canonical ui.home.cardSize');
  await page.click('[data-s3-preview-density="compact"]'); await page.waitForTimeout(240);
  ok((await storedSettings(page)).ui.home.previewDensity === 'compact', 'Classic Home card density writes canonical previewDensity');
  await page.locator('[data-s3-show-greeting]').uncheck(); await page.waitForTimeout(260);
  ok((await storedSettings(page)).ui.home.showGreeting === false, 'Greeting toggle can disable the greeting');
  const quickOrderBefore = (await storedSettings(page)).ui.home.quickActions?.order || ['weighIn', 'checkIn', 'emptyWorkout', 'logActivity', 'logPast'];
  await page.click('[data-s3-quick-move="logPast"][data-s3-dir="up"]'); await page.waitForTimeout(240);
  const quickOrderAfter = (await storedSettings(page)).ui.home.quickActions?.order;
  ok(quickOrderAfter && quickOrderAfter.indexOf('logPast') < quickOrderBefore.indexOf('logPast'), 'Quick action reorder updates ui.home.quickActions.order');
  await page.locator('[data-s3-quick-show="checkIn"]').uncheck(); await page.waitForTimeout(260);
  ok((await storedSettings(page)).ui.home.quickActions.hidden.includes('checkIn'), 'Quick action visibility toggle persists');
  for (const id of ['checkIn', 'emptyWorkout', 'logActivity', 'logPast']) {
    const input = page.locator(`[data-s3-quick-show="${id}"]`);
    if (await input.isChecked()) { await input.uncheck(); await page.waitForTimeout(180); }
  }
  await page.locator('[data-s3-quick-show="weighIn"]').click(); await page.waitForTimeout(180);
  ok(await page.locator('[data-s3-quick-show="weighIn"]').isChecked() && (await page.locator('[data-s3-quick-status]').innerText()).includes('Keep at least one quick action'), 'last visible quick action cannot be hidden');
  await page.click('[data-s3-quick-reset]'); await page.waitForTimeout(260);
  ok((await storedSettings(page)).ui.home.quickActions === undefined, 'Reset quick actions returns to all defaults');

  // Named preset with current background, duplicate, rename, delete, undo.
  await page.fill('[data-s3-preset-name]', 'Ridge focus');
  await page.click('[data-s3-preset-save]'); await page.waitForTimeout(380);
  const savedSet = await storedSettings(page);
  const savedCustom = savedSet.ui.home.presets.items.find((entry) => entry.name === 'Ridge focus');
  ok(savedCustom && savedSet.ui.home.activePresetId === savedCustom.id && savedCustom.layout.backgroundId === restoredBg.activeId && savedCustom.layout.cardSize === 'spacious' && savedCustom.layout.showGreeting === false, 'named preset saves layout, Studio display and optional background reference');
  ok(!JSON.stringify(savedSet).includes('base64') && !JSON.stringify(savedSet).includes('GPS_SECRET_TEST'), 'saved preset contains no binary or metadata marker');
  await page.click(`[data-s3-preset-duplicate="${savedCustom.id}"]`); await page.waitForTimeout(320);
  const dupSet = await storedSettings(page);
  const dup = dupSet.ui.home.presets.items.find((entry) => entry.name === 'Ridge focus copy');
  ok(!!dup && dup.layout.backgroundId === restoredBg.activeId, 'Duplicate creates a named copy with the same layout/background reference');
  await page.click(`[data-s3-preset-rename="${dup.id}"]`); await page.waitForTimeout(160);
  await page.fill('[data-s3-preset-rename-input]', 'Travel week');
  await page.click(`[data-s3-preset-rename-save="${dup.id}"]`); await page.waitForTimeout(300);
  ok((await storedSettings(page)).ui.home.presets.items.some((entry) => entry.name === 'Travel week'), 'Rename updates the saved preset name');
  await page.click(`[data-s3-preset-delete="${dup.id}"]`);
  await clickConfirm(page, 'Delete preset');
  ok(!(await storedSettings(page)).ui.home.presets.items.some((entry) => entry.name === 'Travel week'), 'Delete removes the saved preset');
  await page.click('[data-s3-home-undo]'); await page.waitForTimeout(340);
  ok((await storedSettings(page)).ui.home.presets.items.some((entry) => entry.name === 'Travel week'), 'Undo restores a deleted preset');

  // Per-preset background: save a plain preset while background is cleared, then switch between them.
  await page.goto(BASE + '/#/settings/appearance/backgrounds', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('[data-bg-loading]'), null, { timeout: 10000 });
  await page.click('[data-bg-clear]'); await page.waitForTimeout(320);
  await page.goto(BASE + '/#/settings/appearance/home', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]', { timeout: 15000 });
  await page.fill('[data-s3-preset-name]', 'Plain layout');
  await page.click('[data-s3-preset-save]'); await page.waitForTimeout(360);
  const sets = await storedSettings(page);
  const plain = sets.ui.home.presets.items.find((entry) => entry.name === 'Plain layout');
  ok(plain && plain.layout.backgroundId === '', 'preset saved with no background records an empty background reference');
  await page.click(`[data-s3-preset-apply="${savedCustom.id}"]`); await page.waitForTimeout(360);
  ok((await storedSettings(page)).studio3.backgrounds.activeId === restoredBg.activeId, 'Applying saved preset restores its personal background');
  await page.click(`[data-s3-preset-apply="${plain.id}"]`); await page.waitForTimeout(360);
  ok((await storedSettings(page)).studio3.backgrounds.activeId === '', 'Applying plain preset restores theme background');
  await page.click(`[data-s3-preset-apply="${savedCustom.id}"]`); await page.waitForTimeout(360);
  ok((await storedSettings(page)).ui.home.activePresetId === savedCustom.id, 'Saved presets remain after reload and can be applied');

  // Persist across reload.
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]', { timeout: 20000 });
  ok(await page.locator('.s3-preset').filter({ hasText: 'Ridge focus' }).count() === 1 && await page.locator('.s3-preset').filter({ hasText: 'Travel week' }).count() === 1, 'saved presets and undo-restored preset survive reload');

  // Reset Home defaults + undo preserves presets.
  await page.click('[data-s3-home-reset]'); await page.waitForTimeout(380);
  const resetSet = await storedSettings(page);
  ok(resetSet.ui.home.order[0] === 'weekStrip' && resetSet.ui.home.hidden.length === 0 && resetSet.ui.home.cardSize === undefined && resetSet.studio3.home.metrics.length === 4 && resetSet.studio3.home.readinessMode === 'auto', 'Reset Home restores defaults and Studio display');
  ok(resetSet.ui.home.presets.items.length >= 2 && resetSet.ui.home.undo, 'Reset preserves saved presets and records Undo');
  ok(resetSet.studio3.backgrounds.activeId === restoredBg.activeId, 'Reset Home layout does not delete a personal background');
  await page.click('[data-s3-home-undo]'); await page.waitForTimeout(340);
  ok((await storedSettings(page)).ui.home.activePresetId === savedCustom.id, 'Undo after Reset restores the previous preset layout');

  // Classic Home render still works with new prefs.
  await page.evaluate(async () => {
    const { setDashboardExperience } = await import('/js/ui/customize.js');
    const { settingsStore } = await import('/js/settings/store.js');
    const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
    setDashboardExperience(s.settings, 'classic');
    settingsStore().set('ui', s.settings.ui, { save: true, source: 'm1-test-classic' });
  });
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#view-home.active .today-card', { timeout: 20000 });
  await page.waitForTimeout(300);
  ok(await page.locator('#homeGreeting').count() === 1 && (await page.evaluate(() => document.getElementById('homeGreeting').hidden)) === true, 'Classic Home honours the optional greeting toggle');
  await page.evaluate(async () => {
    const { setDashboardExperience } = await import('/js/ui/customize.js');
    const { settingsStore } = await import('/js/settings/store.js');
    const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
    setDashboardExperience(s.settings, 'next');
    settingsStore().set('ui', s.settings.ui, { save: true, source: 'm1-test-next' });
  });

  // ── 5. Icons page: 12 icons, seasonal auto off by default, preview-only ────
  await page.goto(BASE + '/#/settings/appearance/icons', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.icons"]', { timeout: 15000 });
  ok(await page.locator('.s3-icon-choice').count() === 12, '12 launcher icons render');
  ok((await storedSettings(page)).studio3.season?.iconAuto !== true && await page.locator('[data-s3-icon-auto]').isChecked() === false, 'seasonal automatic icon is off by default');
  await page.locator('[data-s3-icon-auto]').check(); await page.waitForTimeout(280);
  ok((await storedSettings(page)).studio3.season.iconAuto === true && /preview only/i.test(await page.locator('#sysToast').innerText()), 'web seasonal auto toggle is preview-only');
  await page.locator('[data-s3-icon-auto]').uncheck(); await page.waitForTimeout(260);
  ok((await storedSettings(page)).studio3.season.iconAuto === false, 'seasonal auto can be turned off again');
  ok(errors.length === 0, `main M1 personalisation flow has no page errors (${errors.slice(0, 3).join('; ')})`);
  await context.close();

  // ── 6. Simulated native bridge: seasonal automatic icon switch/restore ─────
  const decClock = Date.parse('2026-12-15T09:00:00+11:00');
  const mockInit = {
    fn: () => {
      const mock = { selected: 'original', supported: true, calls: [] };
      /** @type {any} */ (window).__launcherMock = mock;
      /** @type {any} */ (window).HybridLauncherIconBridge = {
        supported() { return mock.supported === true; },
        getSelected() { return mock.selected; },
        setIcon(id) { mock.calls.push(id); mock.selected = id; return true; },
      };
    },
  };
  const nativeSeed = nextSeed();
  const { context: nativeContext, page: nativePage, errors: nativeErrors } = await boot(nativeSeed, { clockMs: decClock, initScript: mockInit });
  await nativePage.goto(BASE + '/#/settings/appearance/icons', { waitUntil: 'load' });
  await nativePage.waitForSelector('#settingsPageHost [data-s3-page="appearance.icons"]', { timeout: 15000 });
  await nativePage.locator('[data-s3-icon-auto]').check(); await nativePage.waitForTimeout(320);
  let nativeState = await nativePage.evaluate(() => ({ selected: window.__launcherMock.selected, calls: window.__launcherMock.calls, stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3 }));
  ok(nativeState.selected === 'christmas' && nativeState.stored.season.iconAuto === true && nativeState.stored.appIcon === 'original', `native seasonal auto switches to Christmas icon and keeps base preference (${JSON.stringify(nativeState)})`);
  // Manual base icon while auto is on persists base and re-applies the seasonal icon.
  await nativePage.click('[data-s3-icon="studio"]'); await nativePage.waitForTimeout(100);
  await clickConfirm(nativePage);
  await nativePage.waitForTimeout(420);
  nativeState = await nativePage.evaluate(() => ({ selected: window.__launcherMock.selected, calls: window.__launcherMock.calls, stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3 }));
  ok(nativeState.stored.appIcon === 'studio' && nativeState.stored.season.iconAuto === true && nativeState.selected === 'christmas', 'seasonal auto keeps base icon while seasonal icon stays active');
  // Turning auto off restores the chosen base icon.
  await nativePage.locator('[data-s3-icon-auto]').uncheck(); await nativePage.waitForTimeout(380);
  nativeState = await nativePage.evaluate(() => ({ selected: window.__launcherMock.selected, stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3 }));
  ok(nativeState.selected === 'studio' && nativeState.stored.season.iconAuto === false && nativeState.stored.appIcon === 'studio', 'disabling seasonal auto restores the base launcher icon');
  ok(nativeErrors.length === 0, `native seasonal icon flow has no page errors (${nativeErrors.slice(0, 3).join('; ')})`);
  await nativeContext.close();
} catch (error) {
  failures.push(`M1 personalisation browser check aborted: ${error instanceof Error ? error.message : String(error)}`);
}

await browser.close();
await new Promise((resolve) => server.close(resolve));
console.log(`\nM1 personalisation browser check: ${passes.length} passed, ${failures.length} failed.`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
