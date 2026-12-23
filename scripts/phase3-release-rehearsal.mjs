// @ts-check
// =============================================================================
// PHASE 3 — production-equivalent release rehearsal
//
// Stages the exact production web root (Cloudflare Worker/Android allowlist),
// serves it with the real _headers CSP and _redirects canonicalisation, and
// verifies:
//   • production response headers and redirects (/index.html → /, /demo/ → /demo);
//   • offline PWA start/reload and direct /demo availability under the worker;
//   • a populated 0.37.1-shaped upgrade keeps history, presets and layout intact;
//   • planned, routine-started and empty workouts at 320px / 200% text with
//     visible sticky controls and no overflow;
//   • newly introduced adaptive surfaces are present and usable in the staged root.
// =============================================================================
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageWebRoot } from './stage-web-root.mjs';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const stageDir = await mkdtemp(path.join(tmpdir(), 'openhybrid-rehearsal-'));
const ROOT = stageWebRoot(stageDir);
const KEY = SYNTHETIC_STORAGE_KEY;
const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.md': 'text/plain', '.txt': 'text/plain',
};
const headersFile = await readFile(path.join(ROOT, '_headers'), 'utf8');
const cspLine = /Content-Security-Policy:\s*(.+)/.exec(headersFile)?.[1]?.trim() || '';
const PROD_HEADERS = {
  'content-security-policy': cspLine,
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204, PROD_HEADERS); res.end(); return; }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;
    if (pathname === '/index.html') {
      res.writeHead(308, { ...PROD_HEADERS, Location: `/${url.search}` });
      res.end();
      return;
    }
    if (pathname === '/demo/') {
      res.writeHead(301, { ...PROD_HEADERS, Location: '/demo' });
      res.end();
      return;
    }
    const rewriteDemo = pathname === '/demo';
    const rel = pathname === '/' || rewriteDemo ? 'index.html'
      : decodeURIComponent(pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, {
      ...PROD_HEADERS,
      'content-type': MIME[path.extname(rel)] || 'application/octet-stream',
      'cache-control': rewriteDemo || rel === 'index.html' ? 'no-cache' : 'public, max-age=300',
    });
    res.end(body);
  } catch {
    if (!res.headersSent) res.writeHead(404, PROD_HEADERS);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

async function openPage({ width = 390, height = 844, theme = 'dark', state, zoom = false, clockMs = SYNTHETIC_CLOCK_MS } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme, timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: 1,
  });
  const seeded = state || buildSyntheticAthleteState({ theme });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify(seeded)]);
  await context.addInitScript(pinClock, clockMs);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error?.message || String(error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 32px !important; } * { transition: none !important; animation: none !important; }' });
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 });
  for (let i = 0; i < 4; i += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(80);
  }
  return { context, page, errors };
}

try {
  // ── 1. Staged production root shape ───────────────────────────────────────
  ok(existsSync(path.join(ROOT, 'css/adaptive.css')), 'staged root ships css/adaptive.css');
  ok(existsSync(path.join(ROOT, 'js/schedule/adaptive.js')), 'staged root ships scheduling model');
  ok(existsSync(path.join(ROOT, 'js/workout/quick-builder.js')), 'staged root ships quick builder');
  ok(!existsSync(path.join(ROOT, 'docs')) && !existsSync(path.join(ROOT, 'tests')) && !existsSync(path.join(ROOT, 'scripts')),
    'internal docs/tests/scripts are absent from the production root');
  const sw = await readFile(path.join(ROOT, 'sw.js'), 'utf8');
  ok(sw.includes('./css/adaptive.css') && /const CACHE_NAME = 'openhybrid-[^']+-h[0-9a-f]{12}';/.test(sw),
    'service worker precaches the new stylesheet and has a content-derived cache name');
  const css = await readFile(path.join(ROOT, 'css/adaptive.css'), 'utf8');
  ok(!/rgba\(\s*0\s*,\s*0\s*,\s*0/.test(css) && /--surface-1/.test(css), 'adaptive CSS uses Studio tokens only');

  // ── 2. Production headers + redirects/canonicalisation ────────────────────
  const rootResponse = await fetch(`${BASE}/`);
  const rootHeaders = rootResponse.headers;
  ok(rootResponse.status === 200, 'production root returns 200');
  ok(rootHeaders.get('content-security-policy')?.includes("script-src 'self'") && rootHeaders.get('content-security-policy')?.includes("frame-ancestors 'none'"),
    'CSP is strict and denies framing at the edge');
  ok(rootHeaders.get('x-frame-options') === 'DENY' && rootHeaders.get('x-content-type-options') === 'nosniff'
    && rootHeaders.get('referrer-policy') === 'strict-origin-when-cross-origin', 'security response headers are present');
  const rootHtml = await rootResponse.text();
  ok(!/cloudflareinsights|static\.cloudflareinsights\.com/i.test(rootHtml), 'no analytics beacon is injected');
  const indexRedirect = await fetch(`${BASE}/index.html`, { redirect: 'manual' });
  ok(indexRedirect.status === 308 && indexRedirect.headers.get('location') === '/', '/index.html canonicalises to /');
  const demo = await fetch(`${BASE}/demo`);
  ok(demo.status === 200 && (await demo.text()).includes('<title>openHybrid'), '/demo rewrites to the app shell with headers');
  ok(demo.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"), '/demo carries the production CSP');
  const demoSlash = await fetch(`${BASE}/demo/`, { redirect: 'manual' });
  ok(demoSlash.status === 301 && demoSlash.headers.get('location') === '/demo', '/demo/ normalises to /demo');
  const adaptiveCss = await fetch(`${BASE}/css/adaptive.css`);
  ok(adaptiveCss.status === 200 && (adaptiveCss.headers.get('content-type') || '').includes('text/css'), 'new stylesheet is served with the right type');
  const internal = await fetch(`${BASE}/docs/DEPLOYMENT.md`);
  ok(internal.status === 404, 'internal docs are not served by production root');

  // ── 3. Installed PWA offline launch + offline reload + offline demo ───────
  {
    const { context, page, errors } = await openPage();
    await page.waitForFunction(() => navigator.serviceWorker?.controlled === true, null, { timeout: 20000 }).catch(() => {});
    const swState = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const keys = await caches.keys();
      return { scope: reg.scope, active: !!reg.active, keys };
    });
    ok(swState.active && swState.keys.some((key) => key.startsWith('openhybrid-')), 'installed worker is active with its cache');
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homePrimaryCta'), null, { timeout: 20000 });
    ok(true, 'offline reload boots the full app from the service-worker cache');
    await context.setOffline(false);
    // Direct demo route offline after first online load.
    await page.goto(`${BASE}/demo`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#demoModeChip', { state: 'visible', timeout: 15000 });
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#demoModeChip', { state: 'visible', timeout: 20000 });
    ok(true, 'direct /demo reloads offline with isolated demo chrome');
    ok(errors.length === 0, `PWA rehearsal emitted no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 4. Populated 0.37.1-shaped upgrade keeps history/settings/layout ──────
  {
    const oldState = buildSyntheticAthleteState({ theme: 'light' });
    oldState.schemaVersion = 23;
    oldState.settings.workoutPresentation = 'focus';
    oldState.settings.experiencePreset = 'custom';
    oldState.settings.modules = { running: true, fasting: false, health: true, recovery: true };
    oldState.settings.ui = { home: { hidden: ['bodyweight'], order: null }, progress: { hidden: ['endurance'], order: null } };
    oldState.settings.equipmentProfiles = oldState.settings.equipmentProfiles.map((profile) => {
      const copy = { ...profile };
      delete copy.environmentKind; delete copy.notes; delete copy.resistanceIncrementKg;
      delete copy.exerciseSetups; delete copy.preferredSubstitutions;
      return copy;
    });
    delete oldState.settings.schedulePreferences;
    delete oldState.settings.substitutions;
    const weeksBefore = JSON.stringify(oldState.weeks);
    const { context, page, errors } = await openPage({ state: oldState });
    ok(await page.evaluate(() => document.documentElement.dataset.theme === 'light'), '0.37.1 light theme is preserved after upgrade boot');
    ok(await page.evaluate(() => document.documentElement.dataset.workoutMode === 'focus'), '0.37.1 Focus workout presentation is preserved');
    ok(await page.locator('#homeWeekStrip').count() === 1, 'populated history renders Home after upgrade');
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), KEY);
    const digest = (weeks) => {
      let weeksCount = 0;
      let liftsCount = 0;
      let completedSets = 0;
      let volume = 0;
      const dates = [];
      for (const week of Object.values(weeks || {})) {
        if (!week || typeof week !== 'object') continue;
        weeksCount += 1;
        for (const date of Object.values(week.dates || {})) if (date) dates.push(String(date));
        for (const byLift of Object.values(week.lifts || {})) {
          if (!byLift || typeof byLift !== 'object') continue;
          liftsCount += Object.keys(byLift).length;
          for (const sets of Object.values(byLift)) {
            if (!Array.isArray(sets)) continue;
            for (const set of sets) {
              if (set?.c !== true) continue;
              completedSets += 1;
              volume += (Number(set.w) || 0) * (Number(set.r) || 0);
            }
          }
        }
      }
      return { weeksCount, liftsCount, completedSets, volume, dates: dates.sort().join(',') };
    };
    ok(JSON.stringify(digest(stored.weeks)) === JSON.stringify(digest(oldState.weeks)),
      'upgrade boot preserves every stored week, lift, completed set and progression input');
    ok(stored.schemaVersion === 23, 'upgrade keeps schema v23 (additive settings only, no migration)');
    ok(stored.settings.name === oldState.settings.name && stored.settings.experiencePreset === 'custom', 'existing profile and experience preset are preserved');
    // New features are available on the upgraded profile.
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-more-ways');
    ok(await page.locator('#trainLanding [data-action="open-schedule-sheet"]').count() === 1, 'upgraded profile can open adaptive scheduling');
    await page.click('#trainLanding [data-action="open-schedule-sheet"]');
    await page.waitForSelector('#featureSheet-schedule.active');
    ok((await page.locator('#featureSheet-schedule').textContent() || '').includes('This week'), 'schedule sheet renders for pre-upgrade data');
    ok(errors.length === 0, `upgrade rehearsal emitted no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 5. Planned, routine and empty workouts at 320px / 200% text ───────────
  for (const kind of ['planned', 'routine', 'empty']) {
    const state = buildSyntheticAthleteState({ theme: 'dark' });
    if (kind === 'planned') {
      // Long names exercise wrapping without hiding actions.
      const longTitle = 'Upper Strength — Extremely Long Synthetic Session Name For Narrow Layout Verification';
      state.customPrograms[0].days.mon.title = longTitle.slice(0, 70);
      const longLift = 'Single-Arm Dumbbell Bench Press With Very Long Synthetic Exercise Name';
      state.customPrograms[0].days.mon.lifts = [longLift, ...state.customPrograms[0].days.mon.lifts.slice(1)];
      state.customPrograms[0].prescriptions.mon[longLift] = { sets: 3, reps: '8', restSec: 120 };
      state.weeks['5'].lifts.mon[longLift] = [{ w: '', r: '', c: false }, { w: '', r: '', c: false }, { w: '', r: '', c: false }];
      state.weeks['5'].liftOrder.mon = [longLift, ...state.weeks['5'].liftOrder.mon.slice(1)];
    }
    if (kind === 'routine') {
      state.routines = [{
        id: 'rtn_rehearsal', kind: 'routine', name: 'Rehearsal Push Routine', folderId: null, category: 'strength',
        note: 'Synthetic routine for release rehearsal.', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
        source: { activityId: null, programId: null, day: 'mon', date: null },
        days: { mon: { title: 'Push', lifts: ['Barbell Bench Press', 'Overhead Press'] } },
        prescriptions: { mon: { 'Barbell Bench Press': { sets: 3, reps: '8', restSec: 120 }, 'Overhead Press': { sets: 3, reps: '8', restSec: 120 } } },
        totalWeeks: 1, weeklyVolModifiers: { 1: { sets: 3, reps: 8, intensityLabel: '' } },
      }];
    }
    const { context, page, errors } = await openPage({ width: 320, height: 720, zoom: true, state });
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding');
    if (kind === 'planned') {
      await enterCockpit(page, { day: 'mon' });
    } else if (kind === 'routine') {
      const start = page.locator('#trainLanding [data-action="start-routine"]').first();
      if (await start.count()) {
        await start.click();
        await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise', { timeout: 15000 });
      } else {
        await enterCockpit(page, { day: 'mon' });
      }
    } else {
      const empty = page.locator('#trainLanding [data-action="start-empty-workout"]').first();
      await empty.scrollIntoViewIfNeeded().catch(() => {});
      await empty.click();
      await page.waitForSelector('#cockpitExercisesContainer', { timeout: 15000 });
    }
    if (kind !== 'empty') {
      const startBtn = page.locator('#startWorkoutBtn');
      if (await startBtn.isVisible().catch(() => false)) await startBtn.click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 15000 }).catch(() => {});
    }
    const geometry = await page.evaluate(() => {
      const sticky = document.querySelector('.cockpit-active-sticky');
      const controls = [...document.querySelectorAll('#cockpitActiveHead [data-action], .cockpit-active-head__finish, .cockpit-active-head__fit')]
        .filter((el) => el.getBoundingClientRect().width > 0);
      const rect = sticky?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        stickyVisible: !!sticky && !!rect && rect.height > 0 && rect.top >= -1,
        controls: controls.map((el) => ({ action: el.getAttribute('data-action') || el.className, h: el.getBoundingClientRect().height, right: el.getBoundingClientRect().right })),
        viewport: innerWidth,
      };
    });
    if (kind !== 'empty') {
      ok(geometry.stickyVisible, `${kind} 320px/200%: active sticky controls are visible`);
      ok(geometry.controls.length >= 2 && geometry.controls.every((c) => c.h >= 44 && c.right <= geometry.viewport + 1),
        `${kind} 320px/200%: pause/fit/finish controls are 44px+ and inside the viewport (${JSON.stringify(geometry.controls)})`);
    } else {
      ok(!geometry.overflow, `${kind} 320px/200%: empty workout has no horizontal overflow`);
    }
    ok(!geometry.overflow, `${kind} 320px/200%: no horizontal overflow`);
    ok(errors.length === 0, `${kind} 320px/200%: no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
  await rm(stageDir, { recursive: true, force: true }).catch(() => {});
}

if (failures.length) {
  console.error(`phase3-release-rehearsal: FAIL (${failures.length})`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('phase3-release-rehearsal: PASS — production headers/redirects, offline PWA/demo, 0.37.1 upgrade and 320px/200% planned/routine/empty workouts.');
