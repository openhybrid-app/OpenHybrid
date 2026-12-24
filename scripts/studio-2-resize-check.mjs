// @ts-check
// =============================================================================
// STUDIO 2.0 — focused resize / rotation / continuity check
//
// Drives real Chromium against the fictional synthetic athlete:
//   • active workout typed weight survives 1280 → 390 → 844×390 (rotation) →
//     768 → 1920 → 1280 with one cockpit, same exercise count and no overflow;
//   • History desktop master-detail selects another record in place, survives
//     narrowing to 390 (master hidden, detail remains) and restores at 1280;
//   • Library detail survives 1280 → 390 → 1440 with master pane appearing
//     only at desktop widths and the same exercise detail open;
//   • Settings Training page survives 1280 → 390 → 1440 with the category rail
//     visible only at tablet/desktop and the same page active;
//   • desktop sidebar collapse is ephemeral: aria-expanded updates, no storage
//     write, no duplicate app tree;
//   • an open sheet remains open across viewport changes.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/design/studio-2.0/evidence');
await mkdir(OUT, { recursive: true });
const runtime = await resolveChromium();
if (!runtime) { console.error('Chromium unavailable'); process.exit(process.argv.includes('--required') ? 1 : 0); }
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const failures = [];
const lines = [];
const log = (line) => { lines.push(line); console.log(line); };
const check = (condition, label) => { if (condition) log(`  ok · ${label}`); else { failures.push(label); log(`  FAIL · ${label}`); } };

async function boot(width = 1280, height = 900) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: 'dark', timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
    [SYNTHETIC_STORAGE_KEY, JSON.stringify(buildSyntheticAthleteState({ theme: 'dark' }))]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  for (let i = 0; i < 5; i += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(60);
  }
  return { context, page, errors };
}

const viewState = (page) => page.evaluate(() => ({
  width: window.innerWidth,
  overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
  nav: (() => { const n = document.querySelector('nav.bottom-nav')?.getBoundingClientRect(); return n ? { x: Math.round(n.x), y: Math.round(n.y), w: Math.round(n.width), h: Math.round(n.height) } : null; })(),
  views: document.querySelectorAll('section.view-container').length,
  activeViews: [...document.querySelectorAll('section.view-container.active')].filter((el) => el.getClientRects().length).length,
  cockpits: document.querySelectorAll('#trainCockpit').length,
  collapsed: document.documentElement.classList.contains('studio-nav-collapsed'),
}));

try {
  // 1. Active workout typed input + resize/rotation.
  {
    log('\n[1] Active workout input continuity across resize/rotation');
    const { context, page, errors } = await boot(1280, 900);
    try {
      await enterCockpit(page, { day: 'mon' });
      await page.waitForTimeout(300);
      await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#view-workout.cockpit-session-active', { timeout: 10000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(400);
      const inputSel = '#cockpitExercisesContainer .cockpit-set-row input.input-weight-node';
      const first = page.locator(inputSel).first();
      await first.waitFor({ state: 'visible', timeout: 5000 });
      await first.fill('88.5');
      const before = await page.evaluate((sel) => ({
        value: /** @type {HTMLInputElement|null} */ (document.querySelector(sel))?.value || '',
        exercises: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise').length,
        rail: document.querySelectorAll('.cockpit-exercise-rail__item').length,
        header: document.querySelector('#cockpitActiveTitle')?.textContent?.trim() || '',
      }), inputSel);
      check(before.value === '88.5' && before.exercises === 3 && before.rail === 3, `typed value/exercise count prepared (${before.value}, ${before.exercises}, ${before.rail})`);
      for (const [width, height, label] of [[390, 844, 'phone portrait'], [844, 390, 'phone landscape rotation'], [768, 1024, 'tablet portrait'], [1920, 1080, 'desktop wide'], [1280, 900, 'laptop return']]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(450);
        const state = await viewState(page);
        const now = await page.evaluate((sel) => ({
          value: /** @type {HTMLInputElement|null} */ (document.querySelector(sel))?.value || '',
          exercises: document.querySelectorAll('#cockpitExercisesContainer .cockpit-exercise').length,
          rail: document.querySelectorAll('.cockpit-exercise-rail__item').length,
          active: !!document.querySelector('#view-workout.cockpit-session-active'),
          header: document.querySelector('#cockpitActiveTitle')?.textContent?.trim() || '',
        }), inputSel);
        check(state.overflow === 0 && state.activeViews === 1 && state.cockpits === 1, `${label} ${width}×${height}: one active view/cockpit, no overflow (overflow=${state.overflow})`);
        check(now.value === '88.5' && now.exercises === before.exercises && now.rail === before.rail && now.header === before.header && now.active,
          `${label} ${width}×${height}: typed weight, exercise count, rail and session preserved (${now.value})`);
      }
      check(errors.length === 0, `no page errors during active workout resize (${errors.length})`);
    } finally { await context.close(); }
  }

  // 2. History master-detail in-place selection + narrow/restore.
  {
    log('\n[2] History master-detail selection + resize');
    const { context, page, errors } = await boot(1280, 900);
    try {
      await page.evaluate(() => [...document.querySelectorAll('[data-action="open-activities"]')].find((el) => /** @type {HTMLElement} */ (el).getClientRects().length)?.click());
      await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 10000 });
      await page.locator('#activitiesContent .activity-history-row').first().click();
      await page.waitForSelector('#activitiesScreen[data-view="detail"]', { timeout: 10000 });
      await page.waitForTimeout(500);
      const masterRows = page.locator('#activitiesMaster .activity-history-row');
      const firstTitle = await page.locator('#activitiesContent .recap-title').first().textContent();
      await masterRows.nth(1).click();
      await page.waitForTimeout(350);
      const secondTitle = await page.locator('#activitiesContent .recap-title').first().textContent();
      check(firstTitle !== secondTitle, `master selection swapped record in place (${firstTitle} → ${secondTitle})`);
      check((await masterRows.count()) >= 3, `master list remains populated (${await masterRows.count()} rows)`);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(450);
      const phone = await page.evaluate(() => ({
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        masterVisible: !!document.querySelector('#activitiesMaster')?.getClientRects().length,
        title: document.querySelector('#activitiesContent .recap-title')?.textContent?.trim(),
        view: document.getElementById('activitiesScreen')?.getAttribute('data-view'),
      }));
      check(phone.overflow === 0 && !phone.masterVisible && phone.view === 'detail' && phone.title === secondTitle, '390px: master hidden, same record detail remains, no overflow');
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.waitForTimeout(450);
      const desktop = await page.evaluate(() => ({
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        masterVisible: !!document.querySelector('#activitiesMaster')?.getClientRects().length,
        current: document.querySelectorAll('#activitiesMaster .activity-history-row.is-current').length,
        title: document.querySelector('#activitiesContent .recap-title')?.textContent?.trim(),
      }));
      check(desktop.overflow === 0 && desktop.masterVisible && desktop.current === 1 && desktop.title === secondTitle, '1280px restore: master visible, selected row highlighted, same record');
      check(errors.length === 0, `no page errors during History resize (${errors.length})`);
    } finally { await context.close(); }
  }

  // 3. Library detail master-detail across widths.
  {
    log('\n[3] Exercise Library master-detail across resize');
    const { context, page, errors } = await boot(1280, 900);
    try {
      await page.locator('.nav-item[data-target="workout"]').click();
      await page.waitForSelector('#trainLanding .tl-today', { timeout: 15000 });
      await page.locator('#trainLanding [data-action="open-exercise-library"]').first().click();
      await page.waitForSelector('#trainLibraryScreen:not([hidden])', { timeout: 12000 });
      await page.locator('#trainLibraryScreen [data-action="open-exercise-detail"]').first().click();
      await page.waitForSelector('#trainExerciseScreen:not([hidden])', { timeout: 12000 });
      await page.waitForTimeout(600);
      const detailName = await page.locator('#trainExerciseScreen [data-exercise-detail-name], #trainExerciseTitle').first().getAttribute('data-exercise-detail-name').catch(() => null)
        || await page.locator('#trainExerciseTitle').first().textContent().catch(() => '');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(450);
      const phone = await page.evaluate(() => ({
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        masterVisible: !document.getElementById('trainLibraryScreen')?.hidden && !!document.querySelector('#trainLibraryScreen')?.getClientRects().length,
        detailVisible: !document.getElementById('trainExerciseScreen')?.hidden,
        screens: document.querySelectorAll('#trainLibraryScreen').length + document.querySelectorAll('#trainExerciseScreen').length,
      }));
      check(phone.overflow === 0 && !phone.masterVisible && phone.detailVisible && phone.screens === 2, '390px: master hidden, detail remains, no duplicate faces, no overflow');
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(450);
      const desktop = await page.evaluate(() => ({
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        masterVisible: !document.getElementById('trainLibraryScreen')?.hidden && !!document.querySelector('#trainLibraryScreen')?.getClientRects().length,
        detailVisible: !document.getElementById('trainExerciseScreen')?.hidden,
        title: document.getElementById('trainExerciseTitle')?.textContent?.trim() || '',
      }));
      check(desktop.overflow === 0 && desktop.masterVisible && desktop.detailVisible && desktop.title.length > 0, `1440px restore: master + detail visible (${desktop.title})`);
      check(detailName === null || desktop.title === detailName.trim(), 'same exercise detail survives resize');
      check(errors.length === 0, `no page errors during Library resize (${errors.length})`);
    } finally { await context.close(); }
  }

  // 4. Settings category rail + page continuity + open sheet + collapse.
  {
    log('\n[4] Settings rail, open sheet and sidebar collapse continuity');
    const { context, page, errors } = await boot(1280, 900);
    try {
      await page.evaluate(() => document.getElementById('homeSettingsBtn')?.click());
      await page.waitForSelector('#settingsOverlay.active', { timeout: 12000 });
      await page.locator('#settingsDesktopRail [data-settings-rail="training"]').click();
      await page.waitForTimeout(500);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(450);
      const phone = await page.evaluate(() => ({
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        railVisible: !!document.querySelector('#settingsDesktopRail .s-rail__item')?.getClientRects().length,
        overlayActive: !!document.getElementById('settingsOverlay')?.classList.contains('active'),
        heading: [...document.querySelectorAll('#settingsPanel h1, #settingsPanel .s-page__title')].filter((el) => el.getClientRects().length).map((el) => el.textContent?.trim() || '').join(' | '),
      }));
      check(phone.overflow === 0 && !phone.railVisible && phone.overlayActive && /Training/.test(phone.heading), `390px: category rail hidden, Training page remains (${phone.heading})`);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(450);
      const desktop = await page.evaluate(() => ({
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        railVisible: !!document.querySelector('#settingsDesktopRail .s-rail__item')?.getClientRects().length,
        activeRail: document.querySelector('#settingsDesktopRail .s-rail__item.is-active')?.getAttribute('data-settings-rail') || '',
        heading: [...document.querySelectorAll('#settingsPanel h1, #settingsPanel .s-page__title')].filter((el) => el.getClientRects().length).map((el) => el.textContent?.trim() || '').join(' | '),
      }));
      check(desktop.overflow === 0 && desktop.railVisible && desktop.activeRail === 'training' && /Training/.test(desktop.heading), '1440px restore: rail visible, Training active, same page');
      for (let i = 0; i < 3; i += 1) {
        if (!(await page.evaluate(() => document.getElementById('settingsOverlay')?.classList.contains('active')))) break;
        const back = page.locator('#settingsOverlay [data-action="back-to-settings"]:visible, #settingsOverlay [data-action="close-settings"]:visible').first();
        if (await back.count()) await back.click({ timeout: 2000 }).catch(() => {});
        else await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }
      check(!(await page.evaluate(() => document.getElementById('settingsOverlay')?.classList.contains('active'))), 'Settings overlay closed before sidebar checks');
      // Sidebar collapse: ephemeral and aria-synchronised.
      const storageBefore = await page.evaluate(() => JSON.stringify(localStorage));
      const toggle = page.locator('#studioNavToggle');
      await toggle.click();
      await page.waitForTimeout(250);
      const collapsed = await page.evaluate(() => ({
        flag: document.documentElement.classList.contains('studio-nav-collapsed'),
        expanded: document.getElementById('studioNavToggle')?.getAttribute('aria-expanded'),
        label: document.getElementById('studioNavToggle')?.getAttribute('aria-label'),
        navWidth: Math.round(document.querySelector('nav.bottom-nav')?.getBoundingClientRect().width || 0),
        storage: JSON.stringify(localStorage),
        brandDisplay: getComputedStyle(document.querySelector('.nav-brand')).display,
      }));
      check(collapsed.flag && collapsed.expanded === 'false' && /Expand/.test(collapsed.label || '') && collapsed.navWidth === 84, `sidebar collapse works (${collapsed.navWidth}px, aria-expanded=${collapsed.expanded})`);
      check(collapsed.storage === storageBefore, 'sidebar collapse writes nothing to localStorage');
      await toggle.click();
      await page.waitForTimeout(250);
      const expanded = await page.evaluate(() => ({
        flag: document.documentElement.classList.contains('studio-nav-collapsed'),
        expanded: document.getElementById('studioNavToggle')?.getAttribute('aria-expanded'),
        navWidth: Math.round(document.querySelector('nav.bottom-nav')?.getBoundingClientRect().width || 0),
      }));
      check(!expanded.flag && expanded.expanded === 'true' && expanded.navWidth === 232, 'sidebar expands back to 232px');
      // Open customize sheet, resize, confirm it stays open and page has no overflow.
      await page.locator('.nav-item[data-target="home"]').click();
      await page.waitForSelector('#view-home.active', { timeout: 10000 });
      await page.locator('#view-home [data-action="open-customize"]').first().click();
      await page.waitForSelector('#customizeSheet.active', { timeout: 8000 });
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.waitForTimeout(400);
      const sheet = await page.evaluate(() => ({
        active: !!document.getElementById('customizeSheet')?.classList.contains('active'),
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        sheets: document.querySelectorAll('.bottom-sheet.active').length,
      }));
      check(sheet.active && sheet.overflow === 0 && sheet.sheets === 1, 'open sheet remains open and single across resize with no overflow');
      check(errors.length === 0, `no page errors during Settings/sheet/collapse checks (${errors.length})`);
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
  server.close();
}

const summary = `\nStudio 2.0 resize/rotation continuity: ${failures.length ? 'FAIL' : 'PASS'} — ${failures.length} failure(s)\n`;
lines.push(summary.trim());
await writeFile(path.join(OUT, 'resize-continuity.txt'), lines.join('\n') + '\n');
console.log(summary.trim());
if (failures.length) {
  console.error(failures.map((f) => ` - ${f}`).join('\n'));
  process.exit(1);
}
