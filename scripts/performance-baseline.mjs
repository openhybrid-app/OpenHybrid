// =============================================================================
// PERFORMANCE BASELINE
//
// Roadmap Phase 6 asks for baselines, budgets set FROM those baselines, and
// optimisation only of demonstrated bottlenecks. This measures; it asserts only
// the few things that are honest to assert.
//
// WHAT IS ASSERTED vs REPORTED — the distinction matters more than the numbers.
//
//   ASSERTED: structural facts that do not move with the machine.
//     • First contentful paint is not RENDER-BLOCKED. A budget of 3s against a
//       measured ~0.3s is not a speed target; it is a guard on a specific
//       defect (see below) whose signature was 12.6 SECONDS.
//     • The DOM stays bounded as history grows. Five years of training must not
//       render more nodes than one week does. This is pure structure.
//     • The app renders with every external host unreachable — the offline
//       start this PWA promises.
//     • Both the current installed launch and legacy index.html shortcut
//       boot with a real controlling worker, including offline and a host
//       that redirects /index.html to /.
//
//   REPORTED ONLY: wall-clock timings. This container is roughly 3× slower than
//   CI, and neither is a phone. Asserting milliseconds here would either be
//   flaky or so loose it caught nothing. The numbers are printed so a human can
//   compare runs on the SAME machine, which is the only comparison they support.
//
// THE DEFECT THIS WAS BUILT TO FIND (fixed in the same commit):
//   index.html loaded the Google Fonts stylesheet as a plain render-blocking
//   <link>, with a comment claiming display=swap kept first paint fast. It does
//   not — display=swap governs how the font FILE swaps in, while the stylesheet
//   itself blocks rendering until it loads or fails. On any start where
//   fonts.googleapis.com is unreachable, which is EVERY offline start of this
//   PWA, first contentful paint measured 12,656ms, of which that one request
//   was 12,530ms. Fully cached, and the app painted nothing for twelve seconds
//   waiting on a font it did not need. Now 280ms — and the webfont has since
//   been removed altogether, so the request can no longer exist.
//
//   That is the whole argument for measuring: the assumption was written down,
//   it was plausible, and it was wrong.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { resolveChromium, pinClock } from './browser-runtime.mjs';
import { stageWebRoot } from './stage-web-root.mjs';

const required = process.argv.includes('--required');
const runtime = await resolveChromium({ fullChromium: true, required: true });
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;
// Exercise the actual deployed allowlist, not files the dev server can see.
const ROOT = stageWebRoot(await mkdtemp(path.join(tmpdir(), 'openhybrid-perf-')));

// A second, deliberately different release of the same app. Same file list, one
// changed module and one changed cache name, so a real installed client can be
// driven through an update: interrupted, retried and completed.
const ROOT_NEXT = stageWebRoot(await mkdtemp(path.join(tmpdir(), 'openhybrid-perf-next-')));
const NEXT_CACHE = 'openhybrid-upgrade-fixture-b';
const NEXT_MARKER = 'PWA-UPGRADE-RELEASE-B';
{
  const datesPath = path.join(ROOT_NEXT, 'js', 'dates.js');
  await writeFile(datesPath, `${await readFile(datesPath, 'utf8')}\n// ${NEXT_MARKER}\n`);
  const swPath = path.join(ROOT_NEXT, 'sw.js');
  const nextSw = (await readFile(swPath, 'utf8')).replace(/const CACHE_NAME = '[^']+';/, `const CACHE_NAME = '${NEXT_CACHE}';`);
  await writeFile(swPath, nextSw);
}
let activeRoot = ROOT;
let blockedPath = null;
let blockedSwRequests = 0;
let blockedAssetRequests = 0;
let swScriptServed = 0;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.md': 'text/plain', '.txt': 'text/plain',
};
let canonicalRedirect = true;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    // Match the actual Cloudflare static-asset canonical redirect. Without
    // this, the old manifest launch passed on a file-based dev server but
    // failed in an installed production PWA once its worker controlled it.
    if (canonicalRedirect && url.pathname === '/index.html') {
      res.writeHead(308, { Location: `/${url.search}` });
      res.end();
      return;
    }
    if (blockedPath && url.pathname === blockedPath) {
      if (blockedPath === '/sw.js') blockedSwRequests += 1;
      else blockedAssetRequests += 1;
      res.writeHead(503, { 'retry-after': '1', 'cache-control': 'no-store' });
      res.end('temporarily unavailable');
      return;
    }
    const rel = decodeURIComponent(url.pathname).replace(/^\//, '') || 'index.html';
    if (url.pathname === '/sw.js') swScriptServed += 1;
    const file = path.resolve(activeRoot, rel);
    if (!file.startsWith(`${activeRoot}${path.sep}`) && file !== path.join(activeRoot, 'index.html')) throw new Error('unsafe path');
    const contents = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(contents);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;

const TZ = 'Australia/Sydney';
const TODAY = '2026-08-03';
const CLOCK = Date.parse(`${TODAY}T09:00:00+10:00`);
const STORAGE_KEY = 'hybrid_engine_v2_state';

// ---- Budgets, set from the measured baseline -------------------------------
const FCP_BUDGET_MS = 3000;      // measured ~280ms; the defect signature was 12,656ms
const DOM_GROWTH_BUDGET = 1.35;  // heavy/light active-view node ratio; measured ~1.03

const LIFTS = ['Barbell Bench Press', 'Back Squat', 'Deadlift', 'Barbell Row', 'Overhead Press'];
const DAYS = ['mon', 'tue', 'thu', 'fri'];
const addDays = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** 260 weeks × 4 days × 5 lifts × 4 sets ≈ 20,800 logged sets. */
function fiveYearsOfWeeks() {
  const weeks = {};
  const start = addDays(TODAY, -7 * 259);
  for (let w = 0; w < 260; w++) {
    const weekStart = addDays(start, w * 7);
    // The LAST four weeks are the live run; everything older is archived. Built
    // the other way round, week '1' was dated five years ago, Home offered no
    // session today, and "open workout" read as a 60s hang that was entirely the
    // fixture's doing.
    const fromEnd = 259 - w;
    const key = fromEnd < 4 ? String(4 - fromEnd) : `arch:act_${Math.floor(w / 12)}:${(w % 12) + 1}`;
    const lifts = {}, dates = {}, gymStats = {}, sessionStatus = {};
    DAYS.forEach((d, di) => {
      dates[d] = addDays(weekStart, di);
      lifts[d] = {};
      // Today must be UNFINISHED or Home's action is "Review workout" and the
      // cockpit never opens — the same fixture trap in a second costume.
      const liveToday = fromEnd === 0 && d === 'mon';
      if (!liveToday) {
        gymStats[d] = { time: '01:05', calories: 480, avgHR: 128, peakHR: 165 };
        sessionStatus[d] = 'finished';
      }
      for (const l of LIFTS) {
        lifts[d][l] = [0, 1, 2, 3].map((i) => ({ w: String(60 + (w % 40) + i * 2), r: '5', c: !liveToday }));
      }
    });
    weeks[key] = {
      activationId: `act_${Math.floor(w / 12)}`, dates, lifts, gymStats, sessionStatus,
      liftOrder: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, liftMeta: {}, sessionSummary: {},
    };
  }
  return weeks;
}

const fixture = (weeks, currentWeek) => ({
  schemaVersion: 5, currentWeek, activeProgramId: 'hybrid_engine', activeActivationId: 'act_0',
  settings: { sex: 'male',
    name: 'Perf', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
    onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    ui: { dashboard: { experience: 'classic' } },
  },
  activations: [{ id: 'act_0', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: new Date(CLOCK).toISOString() }],
  weeks,
  programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  loadMetrics: { atl: 0, ctl: 0 }, wellnessLog: [], bodyWeightLog: [],
  healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  hybridScore: { history: [], xp: 0, lastRecordedDate: null },
});

const LIGHT = fixture({
  '1': {
    activationId: 'act_0', dates: { mon: TODAY }, gymStats: { mon: { time: '01:02' } },
    lifts: { mon: { 'Barbell Bench Press': [{ w: '100', r: '5', c: true }] } },
    sessionStatus: {}, liftOrder: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, liftMeta: {},
  },
}, '1');
const HEAVY = fixture(fiveYearsOfWeeks(), '4');

const failures = [];
const fail = (m) => { failures.push(m); console.error(`FAIL: ${m}`); };

// Repeated offline launches are the reliable gate for the module-graph defect:
// Chromium 159 previously aborted one cached ES-module response in roughly one
// in 15–20 offline launches on a single process (more often under load), which
// left the static shell unhydrated. Both markers must appear: the booted app
// API and a JS-rendered Home control. Thirty launches make a regression
// reproducible in one run; each launch is a fresh document served by the
// installed worker, with storage retained per the original guard.
const LEGACY_OFFLINE_LAUNCH_REPEATS = 30;

async function waitForHydration(page, timeout = 30000) {
  await page.waitForFunction(
    () => typeof window._hybridGetProgram === 'function'
      && !!document.querySelector('#homePrimaryCta'), null, { timeout },
  );
}

async function waitForSettledRegistration(page, timeout = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const state = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return { installing: !!registration?.installing, waiting: !!registration?.waiting };
    }).catch(() => ({ installing: true, waiting: true }));
    if (!state.installing && !state.waiting) return;
    await page.waitForTimeout(250);
  }
  throw new Error('the service-worker registration never settled');
}

async function waitForOldCacheRetired(page, oldCache, timeout = 15000) {
  const started = Date.now();
  let names = [];
  while (Date.now() - started < timeout) {
    names = await page.evaluate(() => caches.keys()).catch(() => names);
    if (!names.includes(oldCache)) return names;
    await page.waitForTimeout(250);
  }
  return names;
}

// A real installed client re-checks for a new worker on every launch. The
// harness goes offline, comes back and asks once; on a loaded CI runner that
// single check can be lost (for example while the network emulation is still
// settling), which made the upgrade assertion fail for no product reason. Retry
// the check on the same bounded budget a user relaunching would get, and report
// the observed state if it never arrives.
//
// The budget is a RETRY WINDOW, raised from 60 s (one wait) to 90 s (repeated
// triggers), not a longer per-attempt timeout: every assertion below still has
// to pass, so a release that genuinely cannot update still fails. The confirmed
// failure point was the single update request producing no activation; whether
// that request was rejected or an install stalled is not provable from the old
// log, which discarded the rejection. The observed state is reported on failure.
async function waitForUpgradedClient(page, timeout = 90000) {
  const started = Date.now();
  let last = null;
  let nextAttempt = 0;
  while (Date.now() - started < timeout) {
    const elapsed = Date.now() - started;
    if (elapsed >= nextAttempt) {
      nextAttempt = elapsed + 6000;
      const pending = await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return Boolean(registration && (registration.installing || registration.waiting));
      }).catch(() => true);
      if (!pending) {
        await page.evaluate(() => navigator.serviceWorker.getRegistration()
          .then((registration) => registration && registration.update()))
          .catch(() => {});
      }
    }
    try {
      const state = await page.evaluate(async (name) => {
        const names = await caches.keys();
        if (!names.includes(name)) return { pending: true, caches: names };
        const registration = await navigator.serviceWorker.getRegistration();
        return {
          pending: false,
          waiting: !!registration?.waiting,
          installing: !!registration?.installing,
          controlled: !!navigator.serviceWorker.controller,
          caches: names,
          hydrated: typeof window._hybridGetProgram === 'function'
            && !!document.querySelector('#homePrimaryCta'),
        };
      }, NEXT_CACHE);
      // While the new worker is installing or waiting, do NOT fetch through the
      // old controller. The 300 ms module poll keeps the old worker busy and can
      // starve the skipWaiting activation on a loaded runner; the new cache was
      // complete and the new worker waiting, yet the old controller still served
      // the old module until the wait expired. Fetch the module only once the
      // registration has no pending worker, then still require the new marker.
      if (state.pending) {
        last = state;
      } else if (state.waiting || state.installing) {
        last = { ...state, newModule: false };
      } else {
        const module = await page.evaluate(async () => (await fetch('./js/dates.js')).text());
        state.newModule = module.includes('PWA-UPGRADE-RELEASE-B');
        last = state;
        if (state.hydrated && state.newModule) return state;
      }
    } catch { /* the controllerchange reload is in flight */ }
    await page.waitForTimeout(300);
  }
  const observed = last
    ? `caches=${(last.caches || []).join(',') || 'unknown'} newModule=${last.newModule} hydrated=${last.hydrated} controlled=${last.controlled} waiting=${last.waiting ?? 'unknown'} installing=${last.installing ?? 'unknown'}`
    : 'no state observed';
  throw new Error(`the installed client never reached the new release (${observed}, sw.js served ${swScriptServed}×)`);
}

const METRICS = () => {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const paint = performance.getEntriesByName('first-contentful-paint')[0] || {};
  return {
    fcp: Math.round(paint.startTime || 0),
    dcl: Math.round(nav.domContentLoadedEventEnd || 0),
    domNodes: document.getElementsByTagName('*').length,
    viewNodes: document.querySelector('.view-container.active')?.getElementsByTagName('*').length || 0,
    heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
  };
};

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const results = {};
try {
  /**
   * @param {string} label
   * @param {object} state
   * @param {{ offline?: boolean }} [opts] offline blocks EVERY external host,
   *   which is what an installed PWA actually starts into.
   */
  async function measure(label, state, opts = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'dark' });
    if (opts.offline) await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(state)]);
    await ctx.addInitScript(pinClock, CLOCK);
    const page = await ctx.newPage();

    const t0 = Date.now();
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-container.active', { timeout: 60000 });
    await page.waitForFunction(() => document.querySelectorAll('#view-home *').length > 50, null, { timeout: 60000 });
    const startMs = Date.now() - t0;
    const m = await page.evaluate(METRICS);

    const step = async (sel, ready) => {
      const s = Date.now();
      await page.click(sel);
      await page.waitForFunction(ready, null, { timeout: 60000 }).catch(() => {});
      return Date.now() - s;
    };
    const train = await step('.nav-item[data-target="workout"]', () => (document.querySelector('#view-workout.active')?.querySelectorAll('*').length || 0) > 30);
    const progress = await step('.nav-item[data-target="analytics"]', () => (document.querySelector('#view-analytics.active')?.querySelectorAll('*').length || 0) > 30);
    const plans = await step('.nav-item[data-target="program"]', () => (document.querySelector('#view-program.active')?.querySelectorAll('*').length || 0) > 30);

    await page.click('.nav-item[data-target="home"]');
    await page.waitForTimeout(300);
    const cs = Date.now();
    await page.click('#homePrimaryCta');
    const cockpitOpened = await page.waitForSelector('#view-workout .cockpit-ex-name', { timeout: 30000 }).then(() => true).catch(() => false);
    const cockpit = Date.now() - cs;
    if (!cockpitOpened) fail(`${label}: the cockpit never opened, so its cost is unmeasured`);
    const cockpitNodes = (await page.evaluate(METRICS)).viewNodes;

    let filter = null;
    await page.evaluate(() => /** @type {any} */ (document.querySelector('[data-action="open-add-exercise"]'))?.click());
    if (await page.waitForSelector('#addExerciseModal.active', { timeout: 8000 }).then(() => true).catch(() => false)) {
      await page.waitForTimeout(250);
      const fs = Date.now();
      await page.fill('#elSearchInput', 'press');
      await page.waitForFunction(() => document.querySelectorAll('#addExerciseModal [data-action="el-pick"]').length > 0, null, { timeout: 8000 }).catch(() => {});
      filter = Date.now() - fs;
      await page.keyboard.press('Escape');
    } else {
      fail(`${label}: the exercise picker never opened, so filtering 155 exercises is unmeasured`);
    }

    if (opts.offline) {
      // A real offline reload must be served by the installed Worker, rather
      // than succeeding because the local fixture server still answers.
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 30000 });
      await ctx.setOffline(true);
    }
    const warmStart = Date.now();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-container.active', { timeout: 60000 });
    const warm = Date.now() - warmStart;

    await ctx.close();
    const row = { ...m, startMs, warm, train, progress, plans, cockpit, cockpitNodes, filter };
    results[label] = row;
    console.log(`\n  ${label}`);
    console.log(`    first paint ${String(row.fcp).padStart(5)}ms   DOMContentLoaded ${row.dcl}ms`);
    console.log(`    start  cold ${String(row.startMs).padStart(5)}ms   warm ${row.warm}ms`);
    console.log(`    nav    train ${row.train}ms · progress ${row.progress}ms · plans ${row.plans}ms`);
    console.log(`    open workout ${String(row.cockpit).padStart(5)}ms   filter 155 exercises ${row.filter}ms`);
    console.log(`    dom ${row.domNodes} nodes · active view ${row.viewNodes} · cockpit ${row.cockpitNodes} · heap ${row.heapMB}MB`);
    return row;
  }

  console.log('Measuring. Wall-clock is REPORTED for same-machine comparison; only the');
  console.log('structural facts below are asserted. See the header for why.');

  const light = await measure('new athlete (1 week)', LIGHT);
  const heavy = await measure('5 years of history', HEAVY);
  const offline = await measure('5 years, fully offline', HEAVY, { offline: true });

  // Installed apps formerly started at /index.html. A cache entry fetched
  // through Cloudflare's redirect has Response.redirected === true and cannot
  // be returned directly by a service worker to a navigation request with
  // redirect mode 'manual'. Root-only offline reloads missed that failure.
  //
  // The legacy offline launch is repeated because it used to hydrate the cached
  // shell and abort the module graph (net::ERR_ABORTED) in a third of runs.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'dark' });
    try {
      await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [STORAGE_KEY, JSON.stringify(LIGHT)]);
      await ctx.addInitScript(pinClock, CLOCK);
      // Capture what actually happened to the module graph if a repeated legacy
      // offline launch ever fails to hydrate, instead of timing out blind.
      await ctx.addInitScript(() => {
        const DIAG_KEY = '__legacyLaunchDiag';
        let diag;
        try { diag = JSON.parse(sessionStorage.getItem(DIAG_KEY) || '{"loads":0,"events":[]}'); }
        catch { diag = { loads: 0, events: [] }; }
        diag.loads = (Number(diag.loads) || 0) + 1;
        const record = (kind, extra = {}) => {
          diag.events.push({ kind, t: Math.round(performance.now()), url: location.pathname, ...extra });
          if (diag.events.length > 80) diag.events.splice(0, diag.events.length - 80);
          try { sessionStorage.setItem(DIAG_KEY, JSON.stringify(diag)); } catch { /* ignore */ }
          window.__legacyLaunchDiag = diag;
        };
        window.__legacyLaunchDiag = diag;
        record('document-start', { controlled: !!navigator.serviceWorker?.controller });
        window.__legacyBootErrors = [];
        window.addEventListener('pagehide', () => record('pagehide', { controlled: !!navigator.serviceWorker?.controller }));
        navigator.serviceWorker?.addEventListener('controllerchange', () => record('controllerchange', { controlled: !!navigator.serviceWorker.controller }));
        window.addEventListener('error', (event) => {
          const target = event.target;
          if (target && target.tagName === 'SCRIPT') {
            const src = String(target.src || '').replace(location.origin, '');
            window.__legacyBootErrors.push({ kind: 'script-error', src });
            record('script-error', { src });
          } else {
            const message = String(event.message || '').slice(0, 200);
            window.__legacyBootErrors.push({ kind: 'window-error', message });
            record('window-error', { message });
          }
        }, true);
        window.addEventListener('unhandledrejection', (event) => {
          const message = String(event.reason?.message || event.reason || '').slice(0, 200);
          window.__legacyBootErrors.push({ kind: 'unhandledrejection', message });
          record('unhandledrejection', { message });
        });
      });
      const page = await ctx.newPage();
      const bootEvents = [];
      const navEvents = [];
      page.on('pageerror', (error) => bootEvents.push({ kind: 'pageerror', message: String(error?.message || error).slice(0, 200) }));
      page.on('console', (message) => {
        if (message.type() === 'error' || /service worker|reload|skipWaiting/i.test(message.text())) {
          bootEvents.push({ kind: `console.${message.type()}`, text: message.text().slice(0, 240) });
        }
      });
      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame()) navEvents.push({ kind: 'framenavigated', url: frame.url().replace(BASE, '') });
      });
      page.on('request', (request) => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
          navEvents.push({ kind: 'nav-request', url: request.url().replace(BASE, '') });
        }
      });
      page.on('requestfailed', (request) => {
        if (request.url().includes('/js/')) {
          bootEvents.push({ kind: 'requestfailed', url: request.url().replace(BASE, ''), failure: request.failure()?.errorText || '' });
        }
      });
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
      await waitForHydration(page);
      const launch = await page.evaluate(async () => {
        const manifest = await fetch('./manifest.json').then((response) => response.json());
        return { start: new URL(manifest.start_url, location.href).href, legacyRedirected: (await caches.match('./index.html'))?.redirected };
      });
      if (launch.start !== `${BASE}/`) fail(`installed manifest launches ${launch.start} instead of the root`);
      if (!launch.legacyRedirected) fail('the installed-launch fixture did not reproduce the host redirect in Cache Storage');
      const before = await page.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k)).weeks), STORAGE_KEY);

      const steps = [
        [false, launch.start, 'manifest launch (online)'],
        [false, `${BASE}/index.html`, 'legacy launch (online)'],
        [true, launch.start, 'manifest launch (offline)'],
      ];
      for (const [isOffline, entry, label] of steps) {
        await ctx.setOffline(isOffline);
        try {
          const response = await page.goto(entry, { waitUntil: 'domcontentloaded' });
          await waitForHydration(page);
          const after = await page.evaluate(k => ({ controlled: !!navigator.serviceWorker.controller, weeks: JSON.stringify(JSON.parse(localStorage.getItem(k)).weeks) }), STORAGE_KEY);
          if (response?.status() !== 200 || page.url() !== `${BASE}/` || !after.controlled || after.weeks !== before) fail(`${label}: app shell, worker or local data changed`);
          else console.log(`  ok · ${label} boots at the canonical root and retains training`);
        } catch (error) { fail(`${label}: ${error.message}`); }
      }

      await ctx.setOffline(true);
      for (let attempt = 1; attempt <= LEGACY_OFFLINE_LAUNCH_REPEATS; attempt++) {
        const label = `legacy launch (offline) ${attempt}/${LEGACY_OFFLINE_LAUNCH_REPEATS}`;
        bootEvents.length = 0;
        navEvents.length = 0;
        await page.evaluate(() => { window.__legacyBootErrors = []; }).catch(() => {});
        try {
          const response = await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
          await waitForHydration(page);
          const after = await page.evaluate(k => ({ controlled: !!navigator.serviceWorker.controller, weeks: JSON.stringify(JSON.parse(localStorage.getItem(k)).weeks) }), STORAGE_KEY);
          if (response?.status() !== 200 || page.url() !== `${BASE}/` || !after.controlled || after.weeks !== before) fail(`${label}: app shell, worker or local data changed`);
          else console.log(`  ok · ${label} hydrates with both markers`);
        } catch (error) {
          const observed = await page.evaluate(() => ({
            readyState: document.readyState,
            api: typeof window._hybridGetProgram,
            cta: !!document.querySelector('#homePrimaryCta'),
            controlled: !!navigator.serviceWorker.controller,
            url: location.href.replace(location.origin, ''),
            bootErrors: window.__legacyBootErrors || [],
            appScripts: [...document.scripts].map((script) => script.src.replace(location.origin, '')).filter(Boolean),
            launchDiag: (() => {
              try {
                const diag = JSON.parse(sessionStorage.getItem('__legacyLaunchDiag') || '{}');
                return { loads: diag.loads, events: (diag.events || []).slice(-14) };
              } catch { return null; }
            })(),
          })).catch((evalError) => ({ evalError: String(evalError?.message || evalError) }));
          fail(`${label}: ${error.message} observed=${JSON.stringify({ ...observed, navEvents: navEvents.slice(-8), events: bootEvents.slice(-8) })}`);
          break;
        }
      }
      // Ask Chromium for the installed identity only AFTER the repeated offline
      // launches. Attaching Page.getAppId to this page beforehand makes
      // Chromium 159 cancel a cached ES-module fetch on a later legacy launch
      // (net::ERR_ABORTED after the worker returned the cached response), even
      // though the identity assertion itself is unrelated to navigation.
      const cdp = await ctx.newCDPSession(page);
      const { appId } = await cdp.send('Page.getAppId');
      if (appId !== `${BASE}/index.html`) fail(`installed identity changed (${appId})`);
    } finally { await ctx.close(); }
  }

  // Do not force index.html to a directory on a host that actually serves
  // the file directly (e.g. a local or bundled asset server).
  {
    canonicalRedirect = false;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: TZ });
    try {
      await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [STORAGE_KEY, JSON.stringify(LIGHT)]);
      await ctx.addInitScript(pinClock, CLOCK);
      const page = await ctx.newPage();
      await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
      const redirected = await page.evaluate(async () => (await caches.match('./index.html'))?.redirected);
      await ctx.setOffline(true);
      const response = await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window._hybridGetProgram === 'function');
      if (redirected !== false || response?.status() !== 200 || page.url() !== `${BASE}/index.html`) fail('direct index.html hosting must retain its path and offline launch');
      else console.log('  ok · direct index.html host keeps its own path offline');
    } finally { await ctx.close(); }
  }

  // ---- Installed-client update lifecycle -----------------------------------
  // A release is atomic: the shell and every module come from one versioned
  // cache. A published release whose worker cannot be fetched must not leak its
  // modules into the installed one, an interrupted install must keep the working
  // cache, and the completed upgrade must preserve the athlete's training.
  {
    canonicalRedirect = true;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: TZ, colorScheme: 'dark' });
    try {
      await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [STORAGE_KEY, JSON.stringify(LIGHT)]);
      await ctx.addInitScript(pinClock, CLOCK);
      const page = await ctx.newPage();
      activeRoot = ROOT;
      blockedPath = null;
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
      await waitForHydration(page);
      const installedCaches = await page.evaluate(() => caches.keys());
      const oldCache = installedCaches.find((name) => name.startsWith('openhybrid-v')) || installedCaches[0];
      const seededWeeks = await page.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k)).weeks), STORAGE_KEY);

      // Release B is published, but its worker cannot be fetched yet. A plain
      // reload does not re-check the worker (the browser throttles update
      // checks), so ask the registration explicitly and prove it was attempted.
      activeRoot = ROOT_NEXT;
      blockedPath = '/sw.js';
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((registration) => registration?.update?.())).catch(() => {});
      await waitForSettledRegistration(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForHydration(page);
      const blocked = await page.evaluate(async (k) => ({
        controlled: !!navigator.serviceWorker.controller,
        module: await (await fetch('./js/dates.js')).text(),
        caches: await caches.keys(),
        weeks: JSON.stringify(JSON.parse(localStorage.getItem(k)).weeks),
      }), STORAGE_KEY);
      if (blocked.module.includes(NEXT_MARKER)) fail('a blocked update served a module from the new release beside the cached shell (mixed-version graph)');
      else console.log('  ok · a blocked update keeps the installed release self-consistent');
      if (!blocked.controlled || !blocked.caches.includes(oldCache)) fail('blocked update: the installed worker or its cache was lost');
      if (blocked.weeks !== seededWeeks) fail('blocked update: stored training changed');
      if (!blockedSwRequests) fail('blocked update: the update was never attempted, so consistency was not exercised');

      // An interrupted install: one required asset is unavailable.
      blockedPath = '/css/tokens.css';
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((registration) => registration?.update?.()));
      await waitForSettledRegistration(page);
      const installedAssetSurvives = await page.evaluate(async (name) => {
        const cache = await caches.open(name);
        return Boolean(await cache.match('./index.html')) && Boolean(await cache.match('./js/dates.js'));
      }, oldCache).catch(() => false);
      if (!installedAssetSurvives) fail('an interrupted install damaged the working cache');
      else console.log('  ok · an interrupted install keeps the working cache complete');
      if (!blockedAssetRequests) fail('interrupted install: the failing asset was never requested, so the install was not exercised');
      // A partial NEXT_CACHE is the proven failure state: the next update sees
      // the cache and stops retrying, leaving the old module in place. The
      // worker must remove a failed new cache before another launch.
      const partialNextCache = await page.evaluate((name) => caches.has(name), NEXT_CACHE).catch(() => true);
      if (partialNextCache) fail('an interrupted install left a partial new cache; the next update can never complete');
      else console.log('  ok · an interrupted install removes its partial new cache');

      await ctx.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForHydration(page);
      await ctx.setOffline(false);
      console.log('  ok · the installed app stays usable offline while an update is outstanding');

      // The same client completes the update.
      blockedPath = null;
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((registration) => registration?.update?.()));
      const upgraded = await waitForUpgradedClient(page);
      const finalCaches = await waitForOldCacheRetired(page, oldCache);
      const upgradedWeeks = await page.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k)).weeks), STORAGE_KEY);
      if (!upgraded.controlled) fail('upgrade: the page is not controlled by a worker');
      if (!upgraded.newModule) fail('upgrade: the new release did not serve its own module');
      if (!finalCaches.includes(NEXT_CACHE)) fail('upgrade: the new versioned cache is missing');
      if (finalCaches.includes(oldCache)) fail(`upgrade: the previous cache was not retired (${finalCaches.join(', ')})`);
      if (upgradedWeeks !== seededWeeks) fail('upgrade: stored training changed');
      if (upgraded.controlled && upgraded.newModule && finalCaches.includes(NEXT_CACHE) && !finalCaches.includes(oldCache) && upgradedWeeks === seededWeeks) {
        console.log('  ok · installed client upgrades with consistent modules and intact training');
      }
    } finally {
      activeRoot = ROOT;
      blockedPath = null;
      await ctx.close();
    }
  }

  console.log('\n  ── asserted ──');

  // 1. First paint is not render-blocked.
  //
  //    Both runs are asserted, but they catch different things and it is worth
  //    knowing which is which. `route.abort()` fails a request IMMEDIATELY, so
  //    the "offline" run models a browser that knows it is offline — a blocking
  //    stylesheet there fails fast and barely delays paint (measured 180ms with
  //    the defect present). The case that actually hurts is a host that accepts
  //    the connection and never answers, which is what a sandboxed or firewalled
  //    network does, and that is reproduced by the ONLINE run here: 12,648ms
  //    with the defect restored, 152ms without. If this ever needs debugging,
  //    the online row is the informative one.
  for (const [label, row] of [['online', heavy], ['offline', offline]]) {
    if (row.fcp > FCP_BUDGET_MS) {
      fail(`first contentful paint ${row.fcp}ms (${label}) exceeds the ${FCP_BUDGET_MS}ms budget — `
        + 'something is render-blocking. Check for a stylesheet or script added to <head> '
        + 'that loads from a host the app cannot reach.');
    } else {
      console.log(`  ok · first paint not render-blocked (${label}: ${row.fcp}ms, budget ${FCP_BUDGET_MS}ms)`);
    }
  }

  // 2. The DOM stays bounded as history grows. Five years must not render more
  //    than one week does — the app pages/aggregates rather than dumping rows.
  const ratio = heavy.viewNodes / Math.max(1, light.viewNodes);
  if (ratio > DOM_GROWTH_BUDGET) {
    fail(`the active view renders ${ratio.toFixed(2)}× more nodes with 5 years of history than with one week `
      + `(${light.viewNodes} → ${heavy.viewNodes}, budget ${DOM_GROWTH_BUDGET}×). Something is rendering per-record.`);
  } else {
    console.log(`  ok · DOM bounded as history grows (${light.viewNodes} → ${heavy.viewNodes} nodes, ${ratio.toFixed(2)}×)`);
  }

  // 3. Offline start actually works. This PWA claims it; nothing was checking.
  if (offline.viewNodes < 50) fail('the app did not render with every external host blocked — offline start is broken');
  else console.log(`  ok · renders fully offline (${offline.viewNodes} nodes in the active view)`);
} finally {
  await browser.close();
  server.close();
  await rm(ROOT, { recursive: true, force: true });
  await rm(ROOT_NEXT, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\nPerformance baseline failed (${failures.length}).`);
  process.exit(1);
}
console.log('\nPerformance baseline passed.');
