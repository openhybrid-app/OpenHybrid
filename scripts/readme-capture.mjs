// =============================================================================
// README GALLERY CAPTURE
//
// Renders the public README screenshots from the real app with one coherent,
// entirely synthetic athlete. No personal training data, routes, photos or
// health readings are used. The GPS run is injected through the same native
// bridge contract the Android app uses; the map tiles are the app's normal
// optional OpenStreetMap surface.
//
//   node scripts/readme-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import { buildUxFixture, TODAY, WEEK_START } from './lib/ux-redesign-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/screenshots/readme');
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/plain', '.woff2': 'font/woff2',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse(`${TODAY}T09:00:00+11:00`);
const WIDTH = 390;
const HEIGHT = 844;
const DPR = 2;

const manifest = [];
const issues = [];

// ── Synthetic athlete ───────────────────────────────────────────────────────

function timeSeconds(text) {
  const parts = String(text || '0:00').split(':').map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return 0;
  return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
}

function secondsLabel(seconds) {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Coherent kilometre splits that add up to the recorded time. */
function buildSplits(distanceKm, timeText) {
  const total = timeSeconds(timeText);
  const km = Number(distanceKm);
  if (!(total > 0) || !(km >= 1)) return null;
  const count = Math.ceil(km);
  const weights = Array.from({ length: count }, (_, index) => 1 + 0.022 * Math.sin(index * 1.7) + (index === count - 1 ? -0.015 : 0));
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  let remaining = total;
  return weights.map((weight, index) => {
    const last = index === count - 1;
    const seconds = last ? remaining : Math.round((total * weight) / weightSum);
    remaining -= seconds;
    const distance = last ? Math.round((km - (count - 1)) * 1000) / 1000 : 1;
    return {
      lap: index + 1,
      dist: distance,
      time: seconds,
      avgHR: String(146 + (index % 5) * 3),
    };
  }).filter((split) => split.dist > 0 && split.time > 0);
}

function addDays(dateISO, amount) {
  const date = new Date(`${dateISO}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function buildHealthConnect() {
  const hrv = [];
  const restingHR = [];
  const sleep = [];
  const steps = [];
  for (let offset = 34; offset >= 0; offset -= 1) {
    const date = addDays(TODAY, -offset);
    const wave = Math.sin(offset * 0.55);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    hrv.push({ date, rmssd: Math.round(62 + wave * 4 + (offset === 0 ? 2 : 0)) });
    restingHR.push({ date, bpm: Math.round(52 + (offset === 0 ? 0 : wave > 0.4 ? 1 : 0)) });
    sleep.push({
      date,
      hours: Number((offset === 0 ? 7.8 : 7.65 + Math.sin(offset * 0.4) * 0.22).toFixed(2)),
      stages: { deepMin: 88, lightMin: 242, remMin: 108, awakeMin: 14 },
    });
    steps.push({ date, value: 7200 + weekday * 420 + Math.round((wave + 1) * 600), count: 7200 + weekday * 420 + Math.round((wave + 1) * 600) });
  }
  return {
    connected: true,
    lastSync: Date.parse(`${TODAY}T08:05:00+11:00`),
    stepGoal: 10000,
    hrv,
    restingHR,
    sleep,
    steps,
    vo2max: [{ date: TODAY, value: 52.4 }],
    syncFields: { steps: true, restingHR: true, hrv: true, sleep: true },
    fieldStatus: {
      steps: { selected: true, permission: 'granted', error: false, days: 35, lastDate: TODAY, updatedAt: 1 },
      restingHR: { selected: true, permission: 'granted', error: false, days: 35, lastDate: TODAY, updatedAt: 1 },
      hrv: { selected: true, permission: 'granted', error: false, days: 35, lastDate: TODAY, updatedAt: 1 },
      sleep: { selected: true, permission: 'granted', error: false, days: 35, lastDate: TODAY, updatedAt: 1 },
    },
    background: { syncedAt: `${TODAY}T08:00:00Z`, grantedFields: ['steps', 'restingHR', 'hrv', 'sleep'], fieldCount: 4 },
  };
}

function shiftDateString(value, days) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  const date = value.slice(0, 10);
  const rest = value.slice(10);
  return `${addDays(date, days)}${rest}`;
}

function buildReadmeFixture({ theme = 'dark' } = {}) {
  const state = buildUxFixture('normal', { theme, reducedMotion: 'reduce' });
  state.settings.name = 'Alex';
  state.settings.modules = { running: true, fasting: false, health: true, recovery: true };
  state.settings.healthSourcePriority = 'health-connect';
  state.settings.notificationsEnabled = true;
  state.settings.thresholdPaceSeconds = 285;
  state.settings.targetWeight = 79;
  state.settings.rateGoal = { dir: 'lose', by: 'w', lo: 0.2, hi: 0.5 };
  state.garmin = { configured: false, connected: false, daily: {}, activities: {}, fieldStatus: {} };
  state.healthConnect = buildHealthConnect();

  // Extend the four-week block backwards by four coherent weeks so 30-day and
  // previous-period comparisons use real comparative history instead of zero.
  for (const [key, week] of Object.entries({ ...state.weeks })) {
    if (!/^arch:(strength|runs):\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const kind = key.startsWith('arch:strength:') ? 'strength' : 'runs';
    const date = key.slice(key.lastIndexOf(':') + 1);
    const cloned = JSON.parse(JSON.stringify(week));
    const shiftedDate = addDays(date, -28);
    const nextKey = `arch:${kind}:${shiftedDate}`;
    if (state.weeks[nextKey]) continue;
    cloned.dates = Object.fromEntries(Object.entries(cloned.dates || {}).map(([dayKey, value]) => [dayKey, shiftDateString(value, -28)]));
    cloned.sessionId = nextKey;
    for (const sessions of Object.values(cloned.runSessions || {})) {
      if (!Array.isArray(sessions)) continue;
      for (const session of sessions) {
        if (session.localDate) session.localDate = shiftDateString(session.localDate, -28);
        if (session.sessionId) session.sessionId = session.sessionId.replace(date, shiftedDate);
        if (session.startTs) session.startTs -= 28 * 86400000;
      }
    }
    state.weeks[nextKey] = cloned;
  }

  // Add a weekly long run to each archived run week (no splits yet).
  const longRuns = [
    [12.0, '61:30'], [10.0, '52:00'], [12.5, '63:15'], [11.0, '56:30'],
    [12.0, '60:45'], [10.0, '51:15'], [13.0, '65:40'], [11.0, '55:50'],
  ];
  let longIndex = 0;
  for (const key of Object.keys(state.weeks).filter((entry) => /^arch:runs:\d{4}-\d{2}-\d{2}$/.test(entry)).sort()) {
    const week = state.weeks[key];
    const monday = key.slice(key.lastIndexOf(':') + 1);
    const saturday = addDays(monday, 5);
    if (!week.dates) week.dates = {};
    if (week.runSessions?.sat?.length) continue;
    const [dist, time] = longRuns[longIndex % longRuns.length];
    longIndex += 1;
    week.dates.sat = saturday;
    week.runSessions = week.runSessions || {};
    week.runSessions.sat = [{
      sessionId: `run_long_${saturday}`,
      source: 'gps',
      type: 'run',
      localDate: saturday,
      startTs: Date.parse(`${saturday}T07:00:00+11:00`),
      dist: String(dist),
      time,
      rpe: '6',
      avgHR: '148',
      maxHR: '166',
    }];
  }

  // A personal plan and reusable routine for the Plans library.
  const restDay = { title: 'Recovery', badge: 'Rest', color: '#64748b', desc: 'Walk, mobility and recovery.', runs: 'Rest', lifts: [] };
  state.customPrograms = [{
    id: 'cp_winter_strength', name: 'Winter Strength Block', totalWeeks: 6, durationWeeks: 6,
    source: 'custom', archived: false,
    dossier: { creator: 'You', focus: 'Strength + aerobic base', philosophy: 'Three lifting days and one easy aerobic session each week.' },
    days: {
      mon: { title: 'Lower Strength', badge: 'Lower', color: '#8b5cf6', desc: 'Squat and hinge.', runs: 'Rest', lifts: ['Back Squat', 'Romanian Deadlift', 'Calf Raises'] },
      tue: restDay,
      wed: { title: 'Upper Strength', badge: 'Upper', color: '#3b82f6', desc: 'Press and pull.', runs: 'Rest', lifts: ['Bench Press', 'Barbell Row', 'Overhead Press'] },
      thu: { title: 'Aerobic Base', badge: 'Run', color: '#14b8a6', desc: 'Easy conversational run.', runs: 'Zone 2 · 45 min', lifts: [] },
      fri: { title: 'Full Body Accessories', badge: 'Full body', color: '#f97316', desc: 'Hinge, single-leg and core work.', runs: 'Rest', lifts: ['Conventional Deadlift', 'Bulgarian Split Squat', 'Face Pull'] },
      sat: restDay, sun: restDay,
    },
    prescriptions: {
      mon: { 'Back Squat': { sets: 4, reps: '5', restSec: 180 }, 'Romanian Deadlift': { sets: 3, reps: '8-10', restSec: 120 }, 'Calf Raises': { sets: 3, reps: '12-15', restSec: 75 } },
      wed: { 'Bench Press': { sets: 4, reps: '6', restSec: 180 }, 'Barbell Row': { sets: 4, reps: '8', restSec: 120 }, 'Overhead Press': { sets: 3, reps: '6-8', restSec: 120 } },
      fri: { 'Conventional Deadlift': { sets: 3, reps: '5', restSec: 180 }, 'Bulgarian Split Squat': { sets: 3, reps: '8-10', restSec: 90 }, 'Face Pull': { sets: 3, reps: '12-15', restSec: 60 } },
    },
  }];
  state.routines = [{
    id: 'rtn_upper_push', name: 'Upper Push', kind: 'routine',
    days: { mon: { title: 'Upper Push', lifts: ['Bench Press', 'Incline Dumbbell Press', 'Lateral Raise'] } },
    prescriptions: {
      mon: {
        'Bench Press': { sets: 4, reps: '6-8', restSec: 180 },
        'Incline Dumbbell Press': { sets: 3, reps: '8-10', restSec: 90 },
        'Lateral Raise': { sets: 3, reps: '12-15', restSec: 60 },
      },
    },
  }];

  // Its own coherent body-weight and tape-measure history.
  state.bodyWeightLog = [
    { date: '2026-10-26', weight: 83.4 },
    { date: '2026-11-02', weight: 83.1 },
    { date: '2026-11-09', weight: 82.8 },
    { date: '2026-11-16', weight: 82.6 },
    { date: '2026-11-23', weight: 82.2 },
    { date: '2026-11-30', weight: 81.9 },
    { date: '2026-12-07', weight: 81.6 },
    { date: '2026-12-14', weight: 81.3 },
  ];
  state.bodyMeasurements = [
    { date: '2026-11-02', waist: 86.0, chest: 104.0, arm_l: 36.0, arm_r: 36.2 },
    { date: '2026-12-14', waist: 84.4, chest: 104.5, arm_l: 36.3, arm_r: 36.4 },
  ];

  // Let the prior Strength B sessions match the top of the prescribed rep range
  // so today's session has an evidence-backed progression suggestion to show.
  for (const week of Object.values(state.weeks)) {
    if (!String(week.sessionId || '').startsWith('arch:strength:')) continue;
    if (week.dates?.wed && week.lifts?.wed?.Deadlift) {
      for (const set of week.lifts.wed.Deadlift) {
        if (set && set.c) { set.r = '6'; set.tr = '6'; }
      }
    }
  }

  // Give every synthetic run recorded kilometre splits for best efforts and
  // pace charts; walks stay walks without splits.
  for (const week of Object.values(state.weeks)) {
    for (const sessions of Object.values(week.runSessions || {})) {
      if (!Array.isArray(sessions)) continue;
      for (const session of sessions) {
        if (session.type === 'walk') continue;
        if (!Array.isArray(session.splits) || !session.splits.length) {
          session.splits = buildSplits(session.dist, session.time);
        }
      }
    }
  }

  // Neutral, synthetic titles and generic device labels in the imported sample
  // activities (no real gym brand, device serial or owner hardware).
  for (const recording of Object.values(state.activityRecordings || {})) {
    if (recording.originalTitle === 'F45 Hollywood') recording.originalTitle = 'Functional Circuit';
    if (recording.title === 'F45 Hollywood') recording.title = 'Functional Circuit';
    if (recording.device && recording.device.model) recording.device = { ...recording.device, model: 'Garmin watch' };
  }
  return state;
}

// ── Native GPS route fixture (fictional park loop) ──────────────────────────

function haversineMeters(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371008.8;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function buildGpsRun({ startMs, durationSec = 1230, pointIntervalSec = 5, speedMps = 3.15 } = {}) {
  // A smooth fictional loop (not any real athlete's route), resampled at an
  // even running speed so distance, pace and GPS-quality checks are coherent.
  const center = [51.5074, -0.1657];
  const dense = [];
  const denseCount = 1200;
  for (let i = 0; i <= denseCount; i += 1) {
    const t = (i / denseCount) * Math.PI * 2;
    // A closed figure-eight centred on its start/end, so the live map (which
    // follows the latest fix) still shows the whole synthetic route.
    const lat = center[0] + 0.0030 * Math.sin(t);
    const lng = center[1] + 0.0060 * Math.sin(2 * t + 0.35) - 0.0006 * Math.sin(t);
    dense.push([lat, lng]);
  }
  const cumulative = [0];
  for (let i = 1; i < dense.length; i += 1) cumulative.push(cumulative[i - 1] + haversineMeters(dense[i - 1], dense[i]));
  const rawLength = cumulative[cumulative.length - 1];
  const targetMeters = durationSec * speedMps;
  const scale = targetMeters / rawLength;
  const count = Math.floor(durationSec / pointIntervalSec);
  const points = [];
  let cursor = 0;
  for (let i = 0; i <= count; i += 1) {
    const target = targetMeters * (i / count);
    while (cursor < dense.length - 2 && cumulative[cursor + 1] < target) cursor += 1;
    const seg = cumulative[cursor + 1] - cumulative[cursor] || 1;
    const frac = Math.min(1, Math.max(0, (target - cumulative[cursor]) / seg));
    const a = dense[cursor];
    const b = dense[cursor + 1];
    const lat = center[0] + ((a[0] + (b[0] - a[0]) * frac) - center[0]) * scale;
    const lng = center[1] + ((a[1] + (b[1] - a[1]) * frac) - center[1]) * scale;
    points.push([Number(lat.toFixed(7)), Number(lng.toFixed(7)), 6 + (i % 3), startMs + i * pointIntervalSec * 1000]);
  }
  return { points, durationSec };
}

function installNativeGpsMock(context, route) {
  return context.addInitScript(({ points }) => {
    let active = false;
    let revealed = 0;
    const startTs = points[0]?.[3] || 0;
    const win = window;
    win.__gpsMockTotal = points.length;
    win.__gpsMockFeed = (count) => {
      revealed = Math.max(0, Math.min(points.length, Number(count) || 0));
      document.dispatchEvent(new Event('visibilitychange'));
    };
    win.HybridGpsBridge = {
      hasLocationPermission() { return true; },
      requestLocationPermission(id) { win.__gpsCB = win.__gpsCB || {}; win.__gpsCB[id]?.('true'); },
      startRun() { active = true; revealed = 0; return true; },
      pauseRun() { return true; },
      resumeRun() { return true; },
      stopRun() { return true; },
      completeRun() { active = false; return true; },
      discardRun() { active = false; revealed = 0; return true; },
      getPointsSince(fromSeq) {
        if (!active) {
          return JSON.stringify({ seq: 0, status: 'IDLE', elapsedMs: 0, durable: false, restored: false, points: [] });
        }
        const start = Math.max(0, Number(fromSeq) || 0);
        const end = Math.max(start, revealed);
        const slice = points.slice(start, end);
        const elapsedMs = revealed > 0 ? Math.max(0, points[revealed - 1][3] - startTs) : 0;
        return JSON.stringify({
          seq: end,
          status: 'TRACKING',
          elapsedMs,
          durable: true,
          restored: false,
          points: slice,
        });
      },
    };
  }, route);
}

function installHealthBridgeMock(context) {
  return context.addInitScript(() => {
    const win = window;
    win.HybridHealthBridge = {
      getAvailabilityStatus() { return 'AVAILABLE'; },
      getLastBackgroundSync(id) {
        (win.__hcCB = win.__hcCB || {})[id]?.(JSON.stringify({
          ok: true, syncedAt: new Date().toISOString(),
          grantedFields: ['steps', 'restingHR', 'hrv', 'sleep'], fieldCount: 4,
        }));
      },
      requestPermissions(_fields, id) {
        (win.__hcCB = win.__hcCB || {})[id]?.(JSON.stringify({ granted: ['steps', 'restingHR', 'hrv', 'sleep'], denied: [] }));
      },
      readHealthDataByDay(_s, _e, _f, id) {
        (win.__hcCB = win.__hcCB || {})[id]?.(JSON.stringify({ granted: [], days: [], errors: [] }));
      },
    };
  });
}

// ── Browser helpers ─────────────────────────────────────────────────────────

/** Pin the fixture date while letting real time advance for CSS/Leaflet fades. */
function pinAdvancingClock(epochMs) {
  const RealDate = Date;
  const start = performance.now();
  const now = () => epochMs + Math.round(performance.now() - start);
  class AdvancingDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now()])); }
    static now() { return now(); }
  }
  // @ts-ignore — deliberate capture clock
  globalThis.Date = AdvancingDate;
}

const browser = await chromium.launch({ headless: true, executablePath });

async function openContext({ state, theme = 'dark', allowTiles = false, nativeRoute = null, healthBridge = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: DPR,
    timezoneId: 'Australia/Sydney',
    colorScheme: theme,
    reducedMotion: 'reduce',
  });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
    const tiles = allowTiles && /(^|\.)tile\.openstreetmap\.org$/i.test(url.hostname);
    if (tiles) {
      try {
        const response = await fetch(url.toString(), { headers: { 'user-agent': 'openHybrid-readme-capture/1.0' } });
        const body = Buffer.from(await response.arrayBuffer());
        await route.fulfill({
          status: response.status,
          contentType: response.headers.get('content-type') || 'image/png',
          body,
        });
      } catch {
        await route.abort('failed');
      }
      return;
    }
    if (local || !/^https?:$/.test(url.protocol)) { await route.continue(); return; }
    await route.abort('blockedbyclient');
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinAdvancingClock, CLOCK);
  if (nativeRoute) await installNativeGpsMock(context, nativeRoute);
  if (healthBridge) await installHealthBridgeMock(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.message || error)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (/frame-ancestors.*ignored.*meta/i.test(text) || /net::ERR_/.test(text)) return;
    errors.push(text);
  });
  return { context, page, errors };
}

async function gotoApp(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#view-home.active', { timeout: 30000 });
  await page.waitForTimeout(450);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1200 }).catch(() => {});
    await page.waitForTimeout(250);
  }
  await page.evaluate(() => document.querySelectorAll('.celebration-canvas').forEach((el) => el.remove()));
  await page.evaluate(() => {
    for (const id of ['onboardingOverlay', 'sexGate']) {
      const el = document.getElementById(id);
      if (el?.classList.contains('active')) el.classList.remove('active');
    }
    document.getElementById('app-root')?.removeAttribute('inert');
  });
  await page.waitForTimeout(200);
}

async function hiddenAction(page, action, attrs = {}) {
  await page.evaluate(([act, data]) => {
    const button = document.createElement('button');
    button.setAttribute('data-action', act);
    for (const [key, value] of Object.entries(data)) button.setAttribute(key, value);
    button.style.display = 'none';
    document.body.appendChild(button);
    button.click();
    button.remove();
  }, [action, attrs]);
}

async function shot(page, id, label, { theme = 'dark', errors = [], notes = '' } = {}) {
  await page.waitForTimeout(220);
  const metrics = await page.evaluate(() => ({
    overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    title: document.title,
  }));
  await page.screenshot({ path: path.join(OUT, `${id}.png`), type: 'png' });
  manifest.push({
    id, label, file: `${id}.png`, theme, notes,
    width: WIDTH, height: HEIGHT, deviceScaleFactor: DPR,
    overflow: metrics.overflow, errors: [...errors],
  });
  if (metrics.overflow > 1) issues.push(`${id}: horizontal overflow ${metrics.overflow}px`);
  if (errors.length) issues.push(`${id}: browser errors: ${errors.join(' | ')}`);
  console.log(`captured ${id}.png${metrics.overflow > 1 ? ` OVERFLOW ${metrics.overflow}` : ''}`);
}

async function waitToastGone(page) {
  await page.waitForFunction(() => {
    const toast = document.getElementById('sysToast');
    return !toast || !toast.classList.contains('show');
  }, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
}

async function waitForTiles(page, rootSelector, timeout = 9000) {
  await page.waitForFunction((root) => document.querySelectorAll(`${root} .leaflet-tile-loaded`).length >= 2, rootSelector, { timeout }).catch(() => {});
  await page.waitForTimeout(450);
}

// ── Capture runs ────────────────────────────────────────────────────────────

try {
  // 1. Home — Light and Studio dark.
  for (const theme of ['light', 'dark']) {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme }), theme });
    try {
      await gotoApp(page);
      await page.waitForSelector('#homeTodayCard .today-card', { timeout: 15000 });
      await page.waitForTimeout(350);
      await shot(page, theme === 'light' ? 'home-light' : 'home-dark', 'Home — today first with recovery and weekly performance', { theme, errors });
    } finally { await context.close(); }
  }

  // 2. Active strength workout + rest dock.
  for (const [theme, id, rest] of [['dark', 'workout-dark', false], ['light', 'workout-rest-light', true]]) {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme }), theme });
    try {
      await gotoApp(page);
      await enterCockpit(page, { day: 'wed' });
      if (await page.locator('#startWorkoutBtn').isVisible().catch(() => false)) await page.locator('#startWorkoutBtn').click();
      await page.waitForSelector('#cockpitActiveHead:not([hidden])', { timeout: 10000 });
      await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)', { timeout: 10000 });
      await page.waitForTimeout(300);
      const card = page.locator('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)').first();
      const use = card.locator('.cockpit-focus__use');
      if (await use.count()) await use.click();
      await page.waitForTimeout(250);
      await waitToastGone(page);
      if (rest) {
        const checkpoint = card.locator('.cockpit-set-row .gym-check').first();
        if (await checkpoint.count()) {
          await checkpoint.click();
          await page.waitForSelector('#cockpitTimerBar.active', { timeout: 5000 }).catch(() => {});
          await page.waitForTimeout(500);
          await waitToastGone(page);
          await page.evaluate(() => window.scrollTo(0, 0));
        }
      }
      await shot(page, id, rest ? 'Active strength workout — rest dock keeps the next set clear' : 'Active strength workout — suggested next set and set-by-set logging', { theme, errors });
    } finally { await context.close(); }
  }

  // 3. Native GPS live run + saved recap (map, splits, pace chart).
  {
    const route = buildGpsRun({ startMs: CLOCK, durationSec: 1230, pointIntervalSec: 5, speedMps: 3.15 });
    const { context, page, errors } = await openContext({
      state: buildReadmeFixture({ theme: 'dark' }), theme: 'dark', allowTiles: true, nativeRoute: route,
    });
    try {
      await gotoApp(page);
      await hiddenAction(page, 'open-quick-start');
      await page.waitForSelector('#quickStartSheet.active');
      await page.click('#quickStartSheet [data-action="qs-run"]');
      await page.waitForSelector('#activityScreen', { state: 'visible', timeout: 10000 });
      // First fix transitions the tracker to live and builds the Leaflet map.
      await page.evaluate(() => window.__gpsMockFeed?.(1));
      await page.waitForSelector('#qsLivePanel', { state: 'visible', timeout: 10000 });
      await page.waitForSelector('#qsLiveMap .leaflet-container', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(600);
      // Then replay the rest of the synthetic loop point-by-point with each
      // point's own elapsed clock so splits and pace are computed honestly.
      await page.evaluate(() => {
        const total = window.__gpsMockTotal || 247;
        for (let count = 2; count <= total; count += 1) window.__gpsMockFeed?.(count);
      });
      await waitForTiles(page, '#qsLiveMap');
      await page.waitForTimeout(650);
      await shot(page, 'run-live-dark', 'Native GPS run — live map, distance, time, pace, pause and finish', { theme: 'dark', errors, notes: 'Android background foreground-service GPS; synthetic park loop.' });

      await page.click('#activityScreen [data-action="gps-stop"]');
      await page.waitForSelector('#sessionRecapScreen', { state: 'visible', timeout: 15000 });
      await page.waitForSelector('#recapMapContainer', { timeout: 10000 }).catch(() => {});
      await waitForTiles(page, '#recapMapContainer');
      await waitToastGone(page);
      await page.waitForTimeout(900);
      await shot(page, 'run-recap-dark', 'Completed GPS run — saved route map and pace chart', { theme: 'dark', errors });

      // Breakdown holds the recorded splits table.
      await page.click('#sessionRecapContent [data-recap-tab="breakdown"]');
      await page.waitForTimeout(450);
      await page.evaluate(() => {
        const el = document.querySelector('#sessionRecapContent .recap-section-title:last-of-type');
        const scroller = document.getElementById('sessionRecapContent');
        if (el && scroller) scroller.scrollTop = Math.max(0, el.offsetTop - 24);
      }).catch(() => {});
      await page.waitForTimeout(300);
      await shot(page, 'run-splits-dark', 'Completed GPS run — recorded splits and run detail', { theme: 'dark', errors });
    } finally { await context.close(); }
  }

  // 4. Running analytics — best efforts, race estimates and trend evidence.
  {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme: 'light' }), theme: 'light' });
    try {
      await gotoApp(page);
      await page.click('.bottom-nav [data-target="analytics"]');
      await page.waitForSelector('#analytics-hub.active', { timeout: 15000 });
      await hiddenAction(page, 'open-analytics', { 'data-context': 'running', 'data-parent-context': 'hub' });
      await page.waitForSelector('#analytics-running.active', { timeout: 15000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, 'running-analytics-light', 'Running analytics — fitness trend, volume and best efforts', { theme: 'light', errors });
      const best = page.locator('#analytics-running .run-best');
      if (await best.count()) {
        await best.scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        await shot(page, 'running-best-efforts-light', 'Running analytics — best efforts and labelled race-time estimates', { theme: 'light', errors });
      }
    } finally { await context.close(); }
  }

  // 5. History + detailed strength activity.
  {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme: 'light' }), theme: 'light' });
    try {
      await gotoApp(page);
      const visible = page.locator('[data-action="open-activities"]:visible').first();
      if (await visible.count()) await visible.click();
      else await hiddenAction(page, 'open-activities');
      await page.waitForSelector('.activity-history-row', { timeout: 15000 });
      await page.waitForTimeout(400);
      await shot(page, 'history-light', 'Activity History — exact strength, run and imported records', { theme: 'light', errors });
    } finally { await context.close(); }
  }
  {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme: 'dark' }), theme: 'dark' });
    try {
      await gotoApp(page);
      await hiddenAction(page, 'open-activities');
      await page.waitForSelector('.activity-history-row', { timeout: 15000 });
      await page.waitForTimeout(300);
      const row = page.locator('.activity-history-row', { hasText: 'Strength A' }).first();
      if (await row.count()) await row.click();
      else await page.locator('.activity-history-row').first().click();
      await page.waitForSelector('.activity-detail-shell', { timeout: 15000 });
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        const screen = document.getElementById('activitiesScreen');
        if (screen) screen.scrollTop = 0;
        window.scrollTo(0, 0);
      });
      await shot(page, 'activity-strength-dark', 'Strength activity detail — completed work, records and muscle focus', { theme: 'dark', errors });
    } finally { await context.close(); }
  }

  // 6. Progress hub, exercise analytics, muscle heatmap, recovery and load.
  {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme: 'dark' }), theme: 'dark' });
    try {
      await gotoApp(page);
      await page.click('.bottom-nav [data-target="analytics"]');
      await page.waitForSelector('#analytics-hub.active', { timeout: 15000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, 'progress-dark', 'Progress — training momentum, records and muscle map', { theme: 'dark', errors });

      // Muscle heatmap detail.
      const muscleHead = page.locator('#analytics-hub [data-band="muscles"] .pg-band__head--detail').first();
      if (await muscleHead.count()) {
        await muscleHead.scrollIntoViewIfNeeded();
        await muscleHead.click();
      } else {
        await hiddenAction(page, 'open-analytics', { 'data-context': 'muscle-load', 'data-parent-context': 'hub' });
      }
      await page.waitForSelector('#analytics-muscle-load.active', { timeout: 10000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, 'muscle-load-dark', 'Muscle load — weekly volume by muscle group', { theme: 'dark', errors });
      const bodyFold = page.locator('#muscleLoadBodyDetails');
      if (await bodyFold.count()) {
        const open = await bodyFold.evaluate((el) => el.open);
        if (!open) await bodyFold.locator('summary').first().click();
        await bodyFold.scrollIntoViewIfNeeded();
        await page.waitForTimeout(250);
      }
      await shot(page, 'muscle-heatmap-dark', 'Muscle load — anatomical heatmap', { theme: 'dark', errors });

      // Recovery overview.
      await hiddenAction(page, 'open-analytics', { 'data-context': 'recovery', 'data-parent-context': 'hub' });
      await page.waitForSelector('#analytics-recovery.active', { timeout: 10000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, 'recovery-dark', 'Recovery — readiness trend against personal baselines', { theme: 'dark', errors });

      // Unified hybrid training load detail.
      const loadLink = page.locator('#hybridLoadOverview [data-context="training-load"]').first();
      if (await loadLink.count()) {
        await loadLink.scrollIntoViewIfNeeded();
        await loadLink.click();
      } else {
        await hiddenAction(page, 'open-analytics', { 'data-context': 'training-load', 'data-parent-context': 'recovery' });
      }
      await page.waitForSelector('#analytics-training-load.active', { timeout: 10000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, 'training-load-dark', 'Training load — separate resistance, conditioning and external-sport dimensions', { theme: 'dark', errors });
    } finally { await context.close(); }
  }

  // Exercise analytics from the Progress hub.
  {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme: 'light' }), theme: 'light' });
    try {
      await gotoApp(page);
      await page.click('.bottom-nav [data-target="analytics"]');
      await page.waitForSelector('#analytics-hub.active', { timeout: 15000 });
      await page.waitForTimeout(400);
      const entry = page.locator('#analytics-hub [data-band="exercises"] .pg-ex__hit').first();
      if (await entry.count()) {
        await entry.scrollIntoViewIfNeeded();
        await entry.click();
      } else {
        await hiddenAction(page, 'open-analytics', { 'data-context': 'exercise', 'data-entity': 'barbell_bench_press', 'data-entity-name': 'Bench Press', 'data-parent-context': 'hub' });
      }
      await page.waitForSelector('#analytics-strength-entity.active', { timeout: 10000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, 'exercise-analytics-light', 'Exercise analytics — estimated 1RM, trend and comparable setup history', { theme: 'light', errors });
    } finally { await context.close(); }
  }

  // 7. Plans and exercise library.
  for (const [theme, id, label] of [
    ['light', 'plans-light', 'Plans — active programme, explained recommendations and browse'],
    ['dark', 'plans-dark', 'Plans — programme studio in Studio dark'],
  ]) {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme }), theme });
    try {
      await gotoApp(page);
      await page.click('.bottom-nav [data-target="program"]');
      await page.waitForSelector('#plansHome', { timeout: 15000 });
      await page.waitForTimeout(500);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, id, label, { theme, errors });
    } finally { await context.close(); }
  }
  for (const [theme, animation] of [['light', false], ['dark', false]]) {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme }), theme });
    try {
      await gotoApp(page);
      await page.click('.bottom-nav [data-target="workout"]');
      await page.waitForSelector('#trainLanding', { timeout: 15000 });
      await page.click('#trainLanding [data-action="open-exercise-library"]');
      await page.waitForSelector('#trainLibraryScreen:not([hidden])', { timeout: 10000 });
      await page.waitForTimeout(350);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, theme === 'light' ? 'library-light' : 'library-dark', 'Exercise library — 5,718 entries with reviewed guides and anatomy', { theme, errors });

      if (theme === 'dark') {
        // Exercise overview + anatomy.
        await page.fill('#exLibSearch', 'Back Squat');
        await page.waitForTimeout(250);
        const row = page.locator('#exLibList [data-action="open-exercise-detail"][data-exname="Back Squat"]').first();
        if (await row.count()) await row.click();
        else await page.locator('#exLibList [data-action="open-exercise-detail"]').first().click();
        await page.waitForSelector('#trainExerciseScreen:not([hidden])', { timeout: 10000 });
        await page.waitForTimeout(400);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, 'exercise-detail-dark', 'Exercise overview — anatomy, best/last history and technique actions', { theme: 'dark', errors });

        await page.click('[data-action="ex-lib-detail-tab"][data-tab="technique"]');
        await page.waitForTimeout(350);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, 'exercise-technique-dark', 'Exercise technique — reviewed setup, execution, cues and safety', { theme: 'dark', errors });
      }
    } finally { await context.close(); }
  }

  // 8. Share Studio.
  {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme: 'dark' }), theme: 'dark' });
    try {
      await gotoApp(page);
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('app:open-recap', { detail: { week: '5', day: 'mon' } })));
      await page.waitForFunction(() => document.getElementById('sessionRecapScreen')?.style.display === 'flex', null, { timeout: 15000 });
      await page.waitForTimeout(450);
      const share = page.locator('#sessionRecapContent [data-action="share-workout-card"]').first();
      if (await share.count()) await share.click();
      await page.waitForSelector('#shareStudio.active', { timeout: 10000 });
      await page.waitForFunction(() => !document.querySelector('[data-studio-action="download"]')?.disabled, null, { timeout: 15000 });
      const strength = page.locator('[data-studio-template="strength"]');
      if (await strength.count()) {
        await strength.click();
        await page.waitForTimeout(350);
        await page.waitForFunction(() => !document.querySelector('[data-studio-action="download"]')?.disabled, null, { timeout: 15000 });
      }
      await page.waitForTimeout(500);
      await shot(page, 'share-studio-dark', 'Share Studio — ready-to-export workout cards with privacy-safe defaults', { theme: 'dark', errors });
    } finally { await context.close(); }
  }

  // 9. Backup, connected services and body composition supporting captures.
  {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme: 'light' }), theme: 'light' });
    try {
      await page.goto(`${BASE}/#/settings/data`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-action="open-encrypted-export-sheet"]', { timeout: 15000 });
      await page.waitForFunction(() => {
        const el = document.getElementById('settingsBackupHealthLabel');
        return el && !/Checking/i.test(el.textContent || '');
      }, null, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(450);
      await shot(page, 'backup-light', 'Data & backup — encrypted exports, WebDAV and restore preview', { theme: 'light', errors });
    } finally { await context.close(); }
  }
  {
    const { context, page, errors } = await openContext({
      state: buildReadmeFixture({ theme: 'dark' }), theme: 'dark', healthBridge: true,
    });
    try {
      await page.goto(`${BASE}/#/settings/integrations`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#settingsOverlay.active #settingsPageHost .s-page', { timeout: 15000 });
      await page.waitForTimeout(550);
      await shot(page, 'connected-services-dark', 'Connected services — Health Connect readings and FIT activity import (Android)', { theme: 'dark', errors });
    } finally { await context.close(); }
  }
  {
    const { context, page, errors } = await openContext({ state: buildReadmeFixture({ theme: 'dark' }), theme: 'dark' });
    try {
      await gotoApp(page);
      await page.click('.bottom-nav [data-target="analytics"]');
      await page.waitForSelector('#analytics-hub.active', { timeout: 15000 });
      await page.waitForTimeout(400);
      const bodyLink = page.locator('#analytics-hub [data-band="body"] [data-context="bodyweight"]').first();
      if (await bodyLink.count()) {
        await bodyLink.scrollIntoViewIfNeeded();
        await bodyLink.click();
      } else {
        await hiddenAction(page, 'open-analytics', { 'data-context': 'bodyweight', 'data-parent-context': 'hub' });
      }
      await page.waitForSelector('#analytics-bodyweight.active', { timeout: 10000 });
      await page.waitForTimeout(400);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, 'bodyweight-dark', 'Body weight — dated trend against goal and strength context', { theme: 'dark', errors });
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

const manifestLines = [
  '# openHybrid README screenshot gallery',
  '',
  `Fresh captures of the running application (${TODAY}, pinned deterministic clock) at ${WIDTH}×${HEIGHT} CSS px, ${DPR}× DPR.`,
  'Every capture uses one coherent, entirely fictional athlete and synthetic data —',
  'no real training records, health readings, GPS routes or photos. The live run',
  'uses the Android native GPS bridge contract with a fictional park loop on the',
  'app’s normal OpenStreetMap tile surface.',
  '',
  '| File | Screen | Theme | Notes |',
  '| --- | --- | --- | --- |',
  ...manifest.map((entry) => `| [${entry.file}](${entry.file}) | ${entry.label} | ${entry.theme} | ${entry.notes || ''} |`),
  '',
  '## Checks',
  '',
  ...(issues.length
    ? issues.map((entry) => `- ${entry}`)
    : ['- Every capture: 0 horizontal overflow, 0 uncaught browser errors.']),
  '',
];
await writeFile(path.join(OUT, 'README.md'), `${manifestLines.join('\n')}\n`);
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify({ date: TODAY, width: WIDTH, height: HEIGHT, deviceScaleFactor: DPR, fixture: 'scripts/readme-capture.mjs', captures: manifest, issues }, null, 2)}\n`);
console.log(`Captures: ${manifest.length}; issues: ${issues.length}`);
if (issues.length) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
}
