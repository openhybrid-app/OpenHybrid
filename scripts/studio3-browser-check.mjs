// =============================================================================
// STUDIO 3.0 — real-Chromium production check
//
// Verifies the production Studio 3.0 runtime: derived appearance tokens for
// default/light/dark/AMOLED/custom colours, Settings → Appearance &
// Personalisation pages (custom colour, Home customisation, icons, seasons),
// persistence through the validated settings store, Home metric/layout
// preferences, reduced motion, 320px/200% reflow and accessible control names.
// Uses synthetic fixture data only; no network/native/device claims.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const failures = [];
const passes = [];
const ok = (condition, label) => { if (condition) { passes.push(label); } else { failures.push(label); console.error(`FAIL: ${label}`); } };
const parseColor = (value) => {
  const m = String(value || '').trim().match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = String(value || '').trim().replace('#', '');
  return /^[0-9a-f]{6}$/i.test(h) ? [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)] : null;
};
const lum = ([r, g, b]) => { const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };

try {
  // ── 1. Main synthetic session (dark OS): runtime, Home preference wiring ──
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const seed = buildSyntheticAthleteState({ theme: 'dark' });
  await context.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* ignore */ } }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage(); page.setDefaultTimeout(12000);
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__studio3Ready === true || !!document.querySelector('.home-header'), null, { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => document.documentElement.dataset.studio3 === 'on', null, { timeout: 12000 });
  await page.waitForTimeout(120);
  const runtimeInfo = await page.evaluate(() => ({ s3: document.documentElement.dataset.studio3, mode: document.documentElement.dataset.appearanceMode, theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), action: getComputedStyle(document.documentElement).getPropertyValue('--action-fill').trim(), readiness: document.documentElement.dataset.s3Readiness, api: !!window.OpenHybridStudio3 }));
  ok(runtimeInfo.s3 === 'on' && runtimeInfo.theme === 'dark' && ['dark', 'system'].includes(runtimeInfo.mode) && runtimeInfo.bg && runtimeInfo.action, `dark/synthetic preference resolves Studio 3 dark tokens (${JSON.stringify(runtimeInfo)})`);
  ok(runtimeInfo.readiness === 'auto' && runtimeInfo.api, 'Studio 3 runtime exposes readiness mode and API');

  // Home metric preference filters actual Home performance metrics.
  await page.evaluate(async () => {
    const { updateStudio3Prefs } = await import('/js/studio3/runtime.js');
    updateStudio3Prefs((p) => ({ ...p, home: { ...p.home, metrics: ['volume', 'sessions'] } }));
  });
  await page.waitForTimeout(300);
  const homeMetrics = await page.locator('.home-metric').evaluateAll((els) => els.map((el) => el.className));
  ok(homeMetrics.length === 2 && homeMetrics.every((c) => /home-metric--(volume|sessions)/.test(c)), `Home metric preference filters rendered metrics (${homeMetrics.join(', ')})`);

  // ── 2. Appearance page: modes, 12 accents, custom colour, validation, reset ──
  await page.goto(BASE + '/#/settings/appearance', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance"]', { timeout: 15000 });
  ok((await page.locator('#settingsPageHost .s-page__title').innerText()).includes('Appearance & Personalisation'), 'Settings Appearance & Personalisation page renders');
  ok(await page.locator('[data-s3-accent]').count() === 12 && await page.locator('[data-s3-custom-open]').count() >= 1, '12 named accents and Custom control rendered');
  ok(!(await page.locator('#settingsPageHost').innerText()).includes('derived action'), 'colour-engine diagnostic text is not shown in standard UI');
  for (const mode of ['light', 'dark', 'black', 'system']) {
    await page.click(`[data-s3-mode="${mode}"]`); await page.waitForTimeout(80);
    const modeInfo = await page.evaluate(() => ({ raw: document.documentElement.dataset.appearanceMode, theme: document.documentElement.dataset.theme, stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.appearance.mode }));
    ok(modeInfo.raw === mode && modeInfo.stored === mode && ['light', 'dark'].includes(modeInfo.theme), `appearance mode ${mode} applies and persists`);
  }
  await page.click('[data-s3-mode="light"]'); await page.waitForTimeout(120);
  const lightTeal = await page.evaluate(() => { const cs = getComputedStyle(document.documentElement); return { fill: cs.getPropertyValue('--action-fill').trim(), ink: cs.getPropertyValue('--action-ink').trim() }; });
  ok(lightTeal.ink.toLowerCase() === '#ffffff' && contrast(parseColor(lightTeal.fill), parseColor(lightTeal.ink)) >= 4.5 && contrast(parseColor(lightTeal.fill), parseColor('#f2f7f5')) >= 3, `named light Teal uses darker action with accessible white ink (${JSON.stringify(lightTeal)})`);
  await page.click('[data-s3-accent="crimson"]'); await page.waitForTimeout(100);
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.appearance.accent)) === 'crimson', 'named accent persists');
  await page.click('[data-s3-custom-open]'); await page.waitForSelector('[data-s3-hex]');
  await page.fill('[data-s3-hex]', '#12zzzz'); await page.waitForTimeout(60);
  ok(await page.locator('[data-s3-custom-apply]').isDisabled() && await page.locator('#s3HexError').isVisible(), 'invalid custom HEX is blocked with inline error');
  await page.fill('[data-s3-hex]', '#12ABEF'); await page.waitForTimeout(60);
  ok(!(await page.locator('[data-s3-custom-apply]').isDisabled()), 'valid custom HEX enables Apply');
  await page.click('[data-s3-custom-apply]'); await page.waitForTimeout(160);
  const custom = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.appearance; return { accent: s.accent, hex: s.customHex, recent: s.recent, fill: getComputedStyle(document.documentElement).getPropertyValue('--action-fill').trim(), ink: getComputedStyle(document.documentElement).getPropertyValue('--action-ink').trim() }; });
  ok(custom.accent === 'custom' && custom.hex === '#12abef' && custom.recent[0] === '#12abef' && contrast(parseColor(custom.fill), parseColor(custom.ink)) >= 4.5, `custom colour applies, persists and derives accessible action (${JSON.stringify(custom)})`);
  // Cancel must not change stored colour.
  await page.click('[data-s3-custom-open]'); await page.waitForSelector('[data-s3-hex]');
  await page.fill('[data-s3-hex]', '#ff00aa'); await page.click('[data-s3-custom-cancel]'); await page.waitForTimeout(120);
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.appearance.customHex)) === '#12abef', 'cancelling custom colour leaves stored colour unchanged');
  await page.click('[data-s3-appearance-reset]'); await page.waitForTimeout(140);
  const resetPrefs = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.appearance);
  ok(resetPrefs.accent === 'teal' && resetPrefs.mode === 'system' && resetPrefs.surfaceStyle === 'neutral' && resetPrefs.customHex === '', 'Reset appearance defaults restores Teal/Follow system/neutral/no custom');
  ok(errs.length === 0, `appearance interactions have no page errors (${errs.slice(0, 3).join('; ')})`);

  // Persistence across reload.
  await page.click('[data-s3-mode="dark"]'); await page.click('[data-s3-accent="violet"]'); await page.waitForTimeout(120);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance"]', { timeout: 15000 });
  await page.waitForFunction(() => document.documentElement.dataset.studio3 === 'on', null, { timeout: 10000 });
  const persisted = await page.evaluate(() => ({ mode: document.documentElement.dataset.appearanceMode, accent: document.documentElement.dataset.s3Accent || null, stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.appearance }));
  ok(persisted.stored.mode === 'dark' && persisted.stored.accent === 'violet' && persisted.mode === 'dark', `appearance persists across reload (${JSON.stringify(persisted.stored)})`);

  // ── 3. Home customisation page and persistence/wiring ──
  await page.click('[data-action="open-settings-page"][data-context="appearance.home"]');
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]');
  ok(await page.locator('.s3-protected').isVisible(), 'Customise Home shows protected Today/active-session notice');
  await page.click('[data-s3-readiness="expanded"]'); await page.waitForTimeout(80);
  ok((await page.evaluate(() => document.documentElement.dataset.s3Readiness)) === 'expanded', 'readiness expanded mode applies to page root');
  // Adjust metrics through the UI and verify the minimum-one guard.
  await page.click('[data-s3-metric="volume"]'); await page.waitForTimeout(60);
  await page.click('[data-s3-metric="sessions"]'); await page.waitForTimeout(60);
  const metricStatus = await page.locator('[data-s3-home-status]').innerText();
  ok(metricStatus.includes('Keep at least'), 'metric minimum-one guard explains why the last metric stays');
  await page.click('[data-s3-metric="duration"]'); await page.waitForTimeout(60);
  await page.click('[data-s3-metric="sessions"]'); await page.waitForTimeout(60);
  ok(await page.locator('[data-s3-move="week"][data-s3-dir="down"]').isDisabled(), 'weekly calendar reorder is disabled because it stays below Today');
  await page.click('[data-s3-move="coaching"][data-s3-dir="down"]'); await page.waitForTimeout(100);
  await page.locator('[data-s3-home-show="coaching"]').uncheck(); await page.waitForTimeout(100);
  const homePrefs = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.home);
  ok(homePrefs.readinessMode === 'expanded' && homePrefs.metrics.length >= 1 && homePrefs.metrics.length <= 4 && homePrefs.sections.indexOf('recovery') < homePrefs.sections.indexOf('coaching') && homePrefs.hidden.includes('coaching'), `home customisation persists order/hidden/metrics (${JSON.stringify(homePrefs)})`);
  // Home reflects hidden coaching and selected metrics
  await page.locator('[data-action="close-settings"]:visible').first().click(); await page.waitForTimeout(700);
  const homeApplied = await page.evaluate(() => ({
    insightHidden: !document.querySelector('[data-home-card="insight"]') || document.querySelector('[data-home-card="insight"]')?.hidden,
    metrics: [...document.querySelectorAll('.home-metric')].map((el) => el.className),
    weekHidden: !!document.getElementById('homeWeekStrip')?.hidden,
    readiness: document.documentElement.dataset.s3Readiness,
  }));
  ok(homeApplied.insightHidden && homeApplied.weekHidden === false, `Home hides optional coaching module from customisation (${JSON.stringify(homeApplied)})`);
  ok(homeApplied.readiness === 'expanded', 'Home reflects readiness display preference');
  ok(homeApplied.metrics.length >= 1 && homeApplied.metrics.length <= 4, 'Home shows selected performance metrics');

  // ── 4. Icons page: nine icons, confirm/cancel, reset, device-local pref ──
  await page.goto(BASE + '/#/settings/appearance/icons', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.icons"]', { timeout: 15000 });
  ok(await page.locator('.s3-icon-choice').count() === 9, 'nine icon choices rendered');
  ok(await page.locator('[data-s3-mask]').count() === 4 && await page.locator('.s3-mono__frame svg').count() === 1, 'launcher shape and themed icon previews render');
  await page.click('[data-s3-icon="midnight"]'); await page.waitForTimeout(80);
  ok(await page.locator('.cmodal').isVisible(), 'icon change asks for confirmation');
  if (await page.locator('.cmodal').count()) await page.locator('.cmodal button').first().click();
  await page.waitForTimeout(400);
  ok((await page.locator('.s3-icon-choice.is-selected').getAttribute('data-s3-icon')) === 'original', 'cancel keeps current app icon');
  await page.click('[data-s3-icon="midnight"]'); await page.waitForTimeout(80);
  await page.locator('.cmodal button').last().click(); await page.waitForTimeout(450);
  ok((await page.locator('.s3-icon-choice.is-selected').getAttribute('data-s3-icon')) === 'midnight' && (await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.appIcon)) === 'midnight', 'confirm selects and persists device-local app icon');
  await page.click('[data-s3-mask="circle"]'); await page.waitForTimeout(60);
  ok(await page.locator('.s3-icon-mask--circle').count() >= 1, 'shape preview switches');
  await page.click('[data-s3-icon-reset]'); await page.waitForTimeout(80);
  await page.locator('.cmodal button').last().click(); await page.waitForTimeout(450);
  ok((await page.locator('.s3-icon-choice.is-selected').getAttribute('data-s3-icon')) === 'original', 'Restore Original resets icon preference');

  // ── 5. Seasonal themes: off default, on/preview/restore, workout suppression, layer ──
  await page.goto(BASE + '/#/settings/appearance/seasons', { waitUntil: 'load' });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.seasons"]', { timeout: 15000 });
  ok(await page.locator('.s3-season-card').count() === 5, 'five seasonal themes rendered');
  ok((await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3; return !s || s.season.mode === 'off'; })) && !(await page.evaluate(() => !!document.getElementById('studio3SeasonLayer'))), 'seasons are off by default with no decoration layer');
  ok(await page.locator('[data-s3-season-toggle="birthdayEnabled"]').count() === 0 || await page.evaluate(() => !!JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.birthDate), 'birthday opt-in is only offered when a stored birthday exists');
  await page.click('[data-s3-season-mode="on"]'); await page.waitForTimeout(160);
  ok((await page.evaluate(() => !!document.getElementById('studio3SeasonLayer') && document.documentElement.dataset.s3Season === 'christmas')), 'Always on applies seasonal layer and accent');
  await page.click('[data-s3-season-preview]'); await page.waitForTimeout(80);
  await page.click('[data-s3-season-preview]'); await page.waitForTimeout(80);
  await page.click('[data-s3-season-restore]'); await page.waitForTimeout(150);
  ok((await page.evaluate(() => !document.getElementById('studio3SeasonLayer') && document.documentElement.dataset.s3Season === '')), 'Restore normal appearance removes seasonal layer');
  // Persistent season on: should hide during active workout by default.
  await page.click('[data-s3-season-mode="on"]'); await page.waitForTimeout(120);
  await page.evaluate(async () => { const { studio3Snapshot } = await import('/js/studio3/runtime.js'); return studio3Snapshot(); });
  await page.evaluate(() => { document.getElementById('view-home').classList.remove('active'); document.getElementById('view-workout').classList.add('active'); const cockpit = document.getElementById('trainCockpit'); if (cockpit) { cockpit.hidden = false; cockpit.classList.add('cockpit-session-active'); } });
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => !document.getElementById('studio3SeasonLayer')), 'seasonal decor stays hidden on the active workout by default');
  await page.click('[data-s3-season-restore]').catch(() => {});
  ok(errs.length === 0, `full Studio 3 browser interaction has no page errors (${errs.slice(0, 4).join('; ')})`);
  await context.close();

  // ── 6. Legacy Look controls sync to Studio 3, and active input autosaves ──
  const legacyContext = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const legacySeed = buildSyntheticAthleteState({ theme: 'dark' });
  await legacyContext.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* ignore */ } }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(legacySeed)]);
  await legacyContext.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const legacyPage = await legacyContext.newPage(); legacyPage.setDefaultTimeout(15000);
  const legacyErrors = []; legacyPage.on('pageerror', (e) => legacyErrors.push(e.message));
  await legacyPage.goto(BASE + '/index.html', { waitUntil: 'load' });
  await legacyPage.waitForFunction(() => document.documentElement.dataset.studio3 === 'on');
  await legacyPage.evaluate(async () => {
    const settings = await import('/js/settings.js');
    settings.setTheme('light');
    settings.setPalette('forest');
  });
  await legacyPage.waitForTimeout(150);
  const legacySynced = await legacyPage.evaluate(async () => {
    const tokens = await import('/js/theme/tokens.studio3.js');
    const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
    const expected = tokens.deriveStudio3Palette('#2e9e67', 'light', { accentId: 'forest', surfaceStyle: 'neutral' }).tokens['--bg'];
    return {
      prefs: state.settings.studio3.appearance,
      legacy: { theme: state.settings.theme, palette: state.settings.palette },
      expectedBg: expected,
      bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
      mode: document.documentElement.dataset.appearanceMode,
    };
  });
  ok(legacySynced.prefs.mode === 'light' && legacySynced.prefs.accent === 'forest' && legacySynced.mode === 'light'
    && legacySynced.legacy.theme === 'light' && legacySynced.legacy.palette === 'forest'
    && legacySynced.bg === legacySynced.expectedBg,
    `legacy Look controls stay synchronised with canonical Studio 3 tokens (${JSON.stringify(legacySynced)})`);

  await legacyPage.click('.nav-item[data-target="workout"]');
  await legacyPage.waitForSelector('#trainLanding .tl-today');
  const secondary = legacyPage.locator('#trainLanding .tl-today__secondary');
  if (await secondary.count()) {
    await secondary.first().click();
    await legacyPage.waitForSelector('#programWorkoutPicker.active');
    const mon = legacyPage.locator('#programWorkoutPicker [data-action="select-program-workout"][data-day="mon"]');
    if (await mon.count()) await mon.first().click();
    else await legacyPage.locator('#programWorkoutPicker [data-action="select-program-workout"]').first().click();
  } else {
    await legacyPage.locator('#trainLanding .tl-today__primary').first().click();
  }
  await legacyPage.waitForSelector('#trainCockpit:not([hidden])');
  if (!(await legacyPage.locator('#cockpitActiveHead').isVisible())) {
    const start = legacyPage.locator('#startWorkoutBtn');
    if (await start.isVisible()) await start.click();
    else await legacyPage.evaluate(() => document.querySelector('#startWorkoutBtn')?.click());
  }
  await legacyPage.waitForSelector('#cockpitActiveHead:not([hidden])');
  const weightInput = legacyPage.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed) .input-weight-node').first();
  await weightInput.fill('61.25');
  await legacyPage.waitForFunction(() => {
    try {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
      return JSON.stringify(state.weeks || {}).includes('61.25');
    } catch { return false; }
  }, null, { timeout: 8000 }).catch(() => {});
  const autosaved = await legacyPage.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
    return JSON.stringify(state.weeks || {}).includes('61.25');
  });
  ok(autosaved, 'typing a set weight autosaves the workout draft without blur or a set tick');
  await weightInput.fill('61.5');
  await legacyPage.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await legacyPage.waitForFunction(() => {
    try {
      const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
      return JSON.stringify(state.weeks || {}).includes('61.5');
    } catch { return false; }
  }, null, { timeout: 5000 }).catch(() => {});
  const flushed = await legacyPage.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
    return JSON.stringify(state.weeks || {}).includes('61.5');
  });
  ok(flushed, 'pagehide flushes the pending autosave immediately');
  const storage = await legacyPage.evaluate(() => { const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state')); return !!(s.settings?.studio3 && s.weeks); });
  ok(storage && legacyErrors.length === 0, `legacy sync and autosave have no page errors (${legacyErrors.slice(0, 3).join('; ')})`);
  await legacyContext.close();

  // ── 7. New-install default (system) + light OS + 320/200% reflow ──
  const freshContext = await createBrowserContext(browser, { viewport: { width: 320, height: 568 }, colorScheme: 'light', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const fresh = buildSyntheticAthleteState({ theme: 'light' });
  delete fresh.settings.studio3; delete fresh.settings.theme; delete fresh.settings.palette;
  await freshContext.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* ignore */ } }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(fresh)]);
  await freshContext.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const p2 = await freshContext.newPage(); p2.setDefaultTimeout(12000);
  const errs2 = []; p2.on('pageerror', (e) => errs2.push(e.message));
  await p2.goto(BASE + '/#/settings/appearance', { waitUntil: 'load' });
  await p2.waitForSelector('#settingsPageHost [data-s3-page="appearance"]', { timeout: 15000 });
  await p2.waitForFunction(() => document.documentElement.dataset.studio3 === 'on');
  const freshInfo = await p2.evaluate(() => ({ mode: document.documentElement.dataset.appearanceMode, theme: document.documentElement.dataset.theme, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  ok(freshInfo.mode === 'system' && freshInfo.theme === 'light', `new install defaults to Follow system and resolves light (${JSON.stringify(freshInfo)})`);
  for (const route of ['appearance', 'appearance/home', 'appearance/icons', 'appearance/seasons']) {
    await p2.goto(BASE + `/#/settings/${route}`, { waitUntil: 'load' });
    await p2.waitForSelector('#settingsPageHost .s-page', { timeout: 15000 });
    await p2.evaluate(() => { document.documentElement.style.fontSize = '32px'; }); await p2.waitForTimeout(100);
    const layout = await p2.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, scrollOverflow: document.querySelector('#settingsPageHost .s-page__body')?.scrollWidth - document.querySelector('#settingsPageHost .s-page__body')?.clientWidth, title: document.querySelector('#settingsPageHost .s-page__title')?.textContent }));
    ok(layout.overflow <= 1 && layout.title, `320px 200% ${route}: no page overflow and title present (${JSON.stringify(layout)})`);
    const unnamed = await p2.evaluate(() => {
      const host = document.getElementById('settingsPageHost'); const bad = [];
      host.querySelectorAll('button, input, select, textarea, a[href]').forEach((el) => {
        const r = el.getBoundingClientRect(); if (!r.width && !r.height) return;
        const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').replace(/\s+/g, ' ').trim()
          || el.closest('label')?.textContent?.trim() || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()) || '';
        if (!name) bad.push(el.tagName.toLowerCase() + '.' + String(el.className || '').slice(0, 24));
      });
      return bad;
    });
    ok(unnamed.length === 0, `320px 200% ${route}: all visible controls have accessible names (${unnamed.slice(0, 3).join(', ')})`);
  }
  ok(errs2.length === 0, `new-install/320/200% screens have no page errors (${errs2.slice(0, 3).join('; ')})`);
  await freshContext.close();
} catch (error) {
  failures.push(`Studio 3 browser check aborted: ${error instanceof Error ? error.message : String(error)}`);
}

await browser.close();
await new Promise((resolve) => server.close(resolve));
console.log(`\nStudio 3.0 browser check: ${passes.length} passed, ${failures.length} failed.`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
