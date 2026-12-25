// =============================================================================
// STUDIO 3.0 — Home customisation regression check (real Chromium)
//
// Covers the corrective Home pass: readiness protected above Today, pinned
// weekly calendar, unified canonical settings.ui.home storage shared by
// Customise Home and Settings → Customise Home, hide/show every grouped
// section individually, arbitrary reordering, restore/reset, legacy migration,
// reload and backup sanitisation/restoration — always asserting rendered DOM
// order and visibility as well as stored preferences.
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
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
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
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const failures = [];
const passes = [];
const ok = (condition, label) => { if (condition) passes.push(label); else { failures.push(label); console.error(`FAIL: ${label}`); } };
const DEFAULT_ORDER = ['weekStrip', 'insight', 'recovery', 'strengthWeek', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'];
const seedState = () => {
  const seed = buildSyntheticAthleteState({ theme: 'dark' });
  seed.settings.ui = {
    home: { order: ['recovery', 'strengthWeek', 'weekStrip', 'insight', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'], hidden: ['bodyweight'] },
    progress: { hidden: ['fasting'], order: [] },
  };
  seed.settings.studio3 = { home: { sections: ['recent', 'week', 'coaching'], hidden: ['recovery'] } };
  return seed;
};
const dismissCelebrations = async (page) => {
  for (let i = 0; i < 4; i += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) return;
    await overlay.click({ force: true }).catch(() => {});
    await page.waitForTimeout(120);
  }
};
const boot = async (seed) => {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await context.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* ignore */ } }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#view-home.active .today-card', { timeout: 20000 });
  await dismissCelebrations(page);
  await page.evaluate(() => { location.hash = '#/settings/appearance/home'; });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]', { timeout: 20000 });
  await page.waitForTimeout(250);
  return { context, page, errors };
};
const readHomeDom = () => {
  const today = document.getElementById('homeTodayCard');
  const week = document.getElementById('homeWeekStrip');
  const modules = document.getElementById('homeModules');
  const readiness = document.getElementById('homeReadiness');
  const cards = [...document.querySelectorAll('#homeModules .home-module')].map((el) => ({
    id: el.getAttribute('data-home-card'),
    hidden: el.hidden || getComputedStyle(el).display === 'none',
  }));
  return {
    readinessBeforeToday: !!(readiness && today && (readiness.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING)),
    weekAfterToday: !!(today && week && (today.compareDocumentPosition(week) & Node.DOCUMENT_POSITION_FOLLOWING)),
    weekBeforeModules: !!(week && modules && (week.compareDocumentPosition(modules) & Node.DOCUMENT_POSITION_FOLLOWING)),
    weekVisible: !!week && !week.hidden && getComputedStyle(week).display !== 'none',
    readinessVisible: !!readiness && !readiness.hidden && getComputedStyle(readiness).display !== 'none',
    cards,
    cardIds: cards.filter((c) => !c.hidden).map((c) => c.id),
  };
};
const toggleGroup = async (page, id, checked) => {
  const selector = `[data-s3-home-show="${id}"]`;
  await page.locator(selector).evaluate((el, next) => {
    if (el.checked === next) return;
    el.checked = next;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, checked);
  await page.waitForTimeout(140);
};
const groupStored = async (page) => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings;
  return { ui: s.ui.home, progress: s.ui.progress, studio3: s.studio3?.home || null };
});
try {
  // A. Legacy prefs migrate with week pinned in the rendered DOM and hidden preserved.
  const seed = seedState();
  const { context, page, errors } = await boot(seed);
  let dom = await page.evaluate(readHomeDom);
  let stored = await groupStored(page);
  ok(dom.readinessBeforeToday && dom.weekAfterToday && dom.weekBeforeModules && dom.weekVisible,
    `legacy Home renders readiness → Today → pinned week → modules (${JSON.stringify({ r: dom.readinessBeforeToday, w: dom.weekAfterToday, m: dom.weekBeforeModules, v: dom.weekVisible })})`);
  ok(dom.cardIds[0] === 'recovery' && dom.cardIds[1] === 'strengthWeek' && dom.cardIds[2] === 'insight',
    `legacy order relative to others is preserved (${dom.cardIds.join(',')})`);
  ok(dom.cardIds.includes('bodyweight') === false, 'legacy hidden module stays hidden after normalisation');
  ok(dom.cards.find((c) => c.id === 'insight')?.hidden === false, 'legacy order is rendered, not just stored');
  const snapshot = await page.evaluate(() => window.OpenHybridStudio3?.snapshot?.());
  ok(snapshot?.prefs?.home && !('sections' in snapshot.prefs.home) && !('hidden' in snapshot.prefs.home), `runtime normalises Studio 3 preference payload without duplicate section state (${JSON.stringify(snapshot?.prefs?.home)})`);

  // B. Hide and restore EVERY grouped section individually, asserting real DOM.
  const checks = {
    week: { selector: '#homeWeekStrip', visible: 'weekVisible', text: 'weekly calendar' },
    coaching: { selector: '#homeModules [data-home-card="insight"]', text: 'coaching note' },
    recovery: { selector: '#homeModules [data-home-card="recovery"]', text: 'optional Recovery details' },
    performance: { selector: '#homeModules [data-home-card="strengthWeek"]', text: 'performance metrics' },
    recent: { selector: '#homeModules [data-home-card="recentActivity"]', text: 'recent activity' },
  };
  for (const [group, spec] of Object.entries(checks)) {
    await toggleGroup(page, group, false);
    const hiddenDom = await page.evaluate(({ selector, kind }) => {
      const week = document.getElementById('homeWeekStrip');
      const readiness = document.getElementById('homeReadiness');
      if (kind === 'week') return { gone: week.hidden || getComputedStyle(week).display === 'none', readinessVisible: !readiness.hidden };
      return { gone: !document.querySelector(selector) || document.querySelector(selector).hidden, readinessVisible: !readiness.hidden && getComputedStyle(readiness).display !== 'none' };
    }, { selector: spec.selector, kind: group });
    ok(hiddenDom.gone, `hiding ${spec.text} removes it from the rendered Home`);
    if (group === 'recovery') ok(hiddenDom.readinessVisible, 'hiding optional Recovery details keeps protected readiness visible');
    await toggleGroup(page, group, true);
    const shownDom = await page.evaluate(({ selector, kind }) => {
      if (kind === 'week') { const w = document.getElementById('homeWeekStrip'); return !!w && !w.hidden; }
      const el = document.querySelector(selector); return !!el && !el.hidden && getComputedStyle(el).display !== 'none';
    }, { selector: spec.selector, kind: group });
    ok(shownDom, `restoring ${spec.text} brings it back to Home`);
  }

  // C. Arbitrary reordering updates DOM order and canonical storage.
  // Legacy order normalises to groups [week, recovery, performance, coaching, recent].
  // Moving coaching up swaps it with performance, then recovery down swaps it
  // below coaching: [week, coaching, recovery, performance, recent].
  await page.click('[data-s3-move="coaching"][data-s3-dir="up"]'); await page.waitForTimeout(120);
  await page.click('[data-s3-move="recovery"][data-s3-dir="down"]'); await page.waitForTimeout(120);
  dom = await page.evaluate(readHomeDom);
  stored = await groupStored(page);
  ok(stored.ui.order.indexOf('insight') < stored.ui.order.indexOf('recovery') && stored.ui.order.indexOf('recovery') < stored.ui.order.indexOf('strengthWeek')
    && stored.ui.order.indexOf('strengthWeek') < stored.ui.order.indexOf('recentActivity'),
    `grouped reorder persists canonical order (${stored.ui.order.join(',')})`);
  ok(dom.cardIds[0] === 'insight' && dom.cardIds[1] === 'recovery' && dom.cardIds[2] === 'strengthWeek',
    `rendered DOM order matches grouped reorder (${dom.cardIds.join(',')})`);
  ok(dom.weekAfterToday && dom.weekBeforeModules, 'week remains pinned above reordered modules');
  const validUi = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.ui);

  // D. Pinned controls and pinned enforcement at rendering.
  ok(await page.locator('[data-s3-move="week"][data-s3-dir="up"]').isDisabled()
    && await page.locator('[data-s3-move="week"][data-s3-dir="down"]').isDisabled(),
    'week move controls are disabled in both directions');
  ok(await page.locator('[data-s3-move="coaching"][data-s3-dir="up"]').isDisabled(),
    'the first optional section cannot move up into the pinned week position');
  // Even a malformed stored order is rendered with week pinned beneath Today.
  await page.evaluate(async () => {
    const { settingsStore } = await import('/js/settings/store.js');
    const state = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
    const current = state.settings.ui.home;
    const bad = { ...current, order: ['recovery', 'strengthWeek', 'weekStrip', 'insight', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'] };
    settingsStore().set('ui', { ...state.settings.ui, home: bad }, { save: true, source: 'test-malformed' });
  });
  await page.waitForTimeout(200);
  dom = await page.evaluate(readHomeDom);
  ok(dom.weekAfterToday && dom.weekBeforeModules && dom.weekVisible, 'malformed order still renders week directly beneath Today');
  // Hiding and restoring week retains its pinned slot.
  await toggleGroup(page, 'week', false);
  dom = await page.evaluate(readHomeDom);
  ok(!dom.weekVisible && dom.weekAfterToday, 'hiding week hides the calendar without moving it');
  await toggleGroup(page, 'week', true);
  dom = await page.evaluate(readHomeDom);
  ok(dom.weekVisible && dom.weekAfterToday && dom.weekBeforeModules, 'restoring week keeps it directly beneath Today');
  // Restore the deliberate custom layout after the malformed-order probe.
  await page.evaluate(async (ui) => {
    const { settingsStore } = await import('/js/settings/store.js');
    settingsStore().set('ui', ui, { save: true, source: 'test-restore-layout' });
  }, validUi);
  await page.waitForTimeout(180);

  // E. Reload preserves the customised rendered layout.
  await page.click('[data-s3-readiness="expanded"]'); await page.waitForTimeout(80);
  await page.click('[data-s3-metric="conditioning"]'); await page.waitForTimeout(100);
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#view-home.active .today-card');
  await dismissCelebrations(page);
  await page.waitForTimeout(200);
  dom = await page.evaluate(readHomeDom);
  stored = await groupStored(page);
  ok(dom.cardIds[0] === 'insight' && dom.cardIds[1] === 'recovery' && dom.cardIds[2] === 'strengthWeek' && dom.weekAfterToday, `reload preserves customised order and week pin (${dom.cardIds.slice(0, 3).join(',')})`);
  ok(stored.studio3.readinessMode === 'expanded' && !stored.studio3.metrics.includes('conditioning'), 'reload preserves readiness and metric preferences');
  await page.evaluate(() => { location.hash = '#/settings/appearance/home'; });
  await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]', { timeout: 20000 });
  await page.waitForTimeout(200);

  // F. Reset restores documented defaults and all sections visible.
  await page.click('[data-s3-home-reset]'); await page.waitForTimeout(220);
  dom = await page.evaluate(readHomeDom);
  stored = await groupStored(page);
  ok(JSON.stringify(stored.ui.order) === JSON.stringify(DEFAULT_ORDER) && stored.ui.hidden.length === 0,
    `Reset restores documented default order and visibility (${JSON.stringify(stored.ui)})`);
  ok(stored.studio3.readinessMode === 'auto' && JSON.stringify(stored.studio3.metrics) === JSON.stringify(['volume', 'duration', 'sessions', 'conditioning']),
    `Reset restores readiness auto and default metrics (${JSON.stringify(stored.studio3)})`);
  ok(dom.cardIds[0] === 'insight' && dom.cardIds[1] === 'recovery' && dom.cardIds.includes('strengthWeek') && dom.weekAfterToday,
    `Reset renders documented Home order with week directly below Today (${dom.cardIds.join(',')})`);
  ok(stored.progress && stored.progress.hidden.includes('fasting'), 'Reset preserves Progress layout preferences');
  ok(errors.length === 0, `legacy/migration/customisation flows have no page errors (${errors.slice(0, 3).join('; ')})`);
  await context.close();

  // G. Backup/import sanitisation normalises pinned week and restores custom layout.
  const restoredSeed = seedState();
  const { context: restoreContext, page: restorePage, errors: restoreErrors } = await boot(restoredSeed);
  const sanitized = await restorePage.evaluate(async () => {
    const { sanitizeImportedStateDetailed } = await import('/js/state/import-validate.js');
    const raw = JSON.parse(localStorage.getItem('hybrid_engine_v2_state'));
    raw.settings.ui = { home: { order: ['recentPRs', 'recovery', 'weekStrip', 'insight'], hidden: ['recentActivity', 'bodyweight'] }, progress: { hidden: ['fasting'], order: [] } };
    raw.settings.studio3 = { appearance: { mode: 'dark' }, home: { sections: ['recent'], hidden: ['week'] }, season: { mode: 'off' } };
    const result = sanitizeImportedStateDetailed(raw);
    return { ui: result.state.settings.ui, s3: result.state.settings.studio3, state: result.state };
  });
  ok(sanitized.ui.home.order[0] === 'weekStrip' && sanitized.ui.home.order.includes('recovery') && sanitized.ui.home.order.includes('recentPRs'),
    `backup sanitisation pins week and keeps valid custom order (${sanitized.ui.home.order.join(',')})`);
  ok(sanitized.ui.home.hidden.includes('recentActivity') && sanitized.ui.home.hidden.includes('bodyweight'),
    'backup sanitisation preserves valid hidden choices');
  ok(!('sections' in sanitized.s3.home) && !('hidden' in sanitized.s3.home), 'backup sanitisation removes duplicate Studio 3 section state');
  await restoreContext.close();
  // Boot a fresh device from the sanitized backup payload and verify rendered DOM.
  const { context: restoredContext, page: restoredPage, errors: restoredErrors } = await boot(sanitized.state);
  const restoredDom = await restoredPage.evaluate(readHomeDom);
  ok(restoredDom.weekAfterToday && restoredDom.weekBeforeModules && restoredDom.cardIds.includes('recovery') && restoredDom.cardIds.includes('recentPRs'),
    `restored backup renders custom layout with week pinned (${restoredDom.cardIds.join(',')})`);
  ok(!restoredDom.cardIds.includes('recentActivity') && !restoredDom.cardIds.includes('bodyweight'),
    'restored backup keeps hidden cards hidden in the rendered DOM');
  ok(restoredErrors.length === 0, `backup restore context has no page errors (${restoredErrors.slice(0, 3).join('; ')})`);
  await restoredContext.close();
} catch (error) {
  failures.push(`Studio 3 Home browser check aborted: ${error instanceof Error ? error.message : String(error)}`);
}
await browser.close();
await new Promise((resolve) => server.close(resolve));
console.log(`\nStudio 3.0 Home customisation browser check: ${passes.length} passed, ${failures.length} failed.`);
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
