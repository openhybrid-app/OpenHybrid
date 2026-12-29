// =============================================================================
// OpenHybrid 0.42 Phase B.1 — dashboard cache/performance benchmark
// -----------------------------------------------------------------------------
// Runs the same synthetic datasets and interactions against the current tree or
// an older checkout (pass --out=<path>). Uses only built-in Node APIs.
//
//   node scripts/athlete-dashboard-042-b1-performance.mjs --out=report.json
// =============================================================================
import { performance } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import v8 from 'node:v8';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((a) => a.startsWith('--out='));
const OUT = outArg ? outArg.slice('--out='.length) : path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b/performance-b1.json');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const fixtures = await load('prototype/athlete-dashboard-0.42-a2/fixtures.js');
const athlete = await load('js/dashboard/athlete-model.js');
let cacheKeys = null;
try { cacheKeys = await load('js/dashboard/cache-keys.js'); } catch { cacheKeys = null; }
let adapter = null;
try { adapter = await load('js/dashboard/state.js'); } catch { adapter = null; }
const { buildA2State, buildLongHistoryState, PREVIEW_TODAY, PREVIEW_TIMEZONE: TZ } = fixtures;
const { buildAthleteDashboard, clearDashboardCache, dashboardCacheStats } = athlete;
const mark = cacheKeys?.markDashboardStateChanged || (() => 0);
const TODAY = PREVIEW_TODAY;
const clone = (v) => JSON.parse(JSON.stringify(v));
const median = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

function time(fn, iterations = 1) {
  const times = [];
  let result;
  for (let i = 0; i < iterations; i += 1) {
    const t = performance.now();
    result = fn();
    times.push(performance.now() - t);
  }
  return { ms: iterations === 1 ? times[0] : median(times), times, result };
}
function hashBig(value) { return JSON.stringify(value).length; }

function addLargeStrength(state, weeks = 260) {
  let date = '2020-01-06';
  const day = 'mon';
  const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  for (let i = 0; i < weeks; i += 1) {
    const key = `arch:perf:${i}`;
    state.weeks[key] = {
      sessionId: key, activationId: 'perf_arch', programId: 'perf_arch', weekStart: date, dates: { [day]: date },
      lifts: { [day]: { 'Barbell Bench Press': [
        { c: true, w: String(90 + (i % 20) * 0.5), r: '5' }, { c: true, w: String(95 + (i % 10) * 0.5), r: '5' },
        { c: true, w: String(100 + (i % 8) * 0.5), r: '4' }, { c: true, w: String(100 + (i % 8) * 0.5), r: '4' },
      ] } },
      liftOrder: { [day]: ['Barbell Bench Press'] }, liftMeta: {}, notes: {}, gymRpe: { [day]: '8' }, gymStats: { [day]: { time: '45:00' } }, sessionStatus: { [day]: 'finished' }, sessionSummary: {}, runs: {}, runSessions: {},
    };
    date = addDays(date, 7);
  }
  return state;
}
function addRecordings(state, count = 24, withGps = false) {
  state.activityRecordings = state.activityRecordings && typeof state.activityRecordings === 'object' ? state.activityRecordings : {};
  for (let i = 0; i < count; i += 1) {
    const id = `fit_perf_${i}`;
    const rec = {
      id, source: 'fit', originalTitle: `Synthetic recording ${i}`, title: `Synthetic recording ${i}`,
      activityType: i % 2 ? 'running' : 'enduro', detectedActivityType: i % 2 ? 'running' : 'enduro',
      startTs: Date.parse('2026-10-01T08:00:00+11:00') + i * 3600000, localDate: '2026-10-01',
      durationSec: 3600, elapsedSec: 3600, distanceM: i % 2 ? 10000 : 30000,
      avgHR: 145, maxHR: 176, calories: 600, trainingLoad: 80,
      streamSummary: { sampleCount: 1200, fields: ['hr', 'gps'] },
    };
    if (withGps) {
      rec.stream = { gps: Array.from({ length: 20000 }, (_, j) => [ -33 - j * 1e-5, 151 + j * 1e-5 ]), hr: Array.from({ length: 20000 }, (_, j) => 120 + (j % 40)) };
      rec.routePoints = Array.from({ length: 20000 }, (_, j) => ({ lat: -33 - j * 1e-5, lng: 151 + j * 1e-5 }));
    }
    state.activityRecordings[id] = rec;
  }
  return state;
}

const datasets = {
  new_user: () => { const s = buildA2State('noplan'); s._hadStoredState = false; return s; },
  days_90: () => buildLongHistoryState(90),
  year_1: () => buildLongHistoryState(365),
  years_3: () => buildLongHistoryState(1095),
  years_5: () => buildLongHistoryState(1825),
  years_10: () => buildLongHistoryState(3650),
  large_strength: () => addLargeStrength(buildLongHistoryState(1825), 260),
  garmin_fit_recordings: () => addRecordings(buildLongHistoryState(365), 24, false),
  large_gps_tracks: () => addRecordings(buildLongHistoryState(365), 12, true),
  repeated_edits_navigation: () => buildLongHistoryState(365),
};

const viewBase = { todayISO: TODAY, tz: TZ };
function build(state, options) {
  if (adapter && typeof adapter.buildProductionDashboard === 'function') {
    return adapter.buildProductionDashboard(state, { ...viewBase, ...options });
  }
  return buildAthleteDashboard(state, { ...viewBase, analyticsRange: options.range || '30d', area: options.area || 'overview', exercise: options.exercise || '', metric: options.metric || '' });
}
function buildToday(state, options = {}) {
  if (adapter && typeof adapter.buildProductionToday === 'function') return adapter.buildProductionToday(state, { ...viewBase, ...options });
  return build(state, options);
}
function buildAnalytics(state, options = {}) {
  if (adapter && typeof adapter.buildProductionAnalytics === 'function') return adapter.buildProductionAnalytics(state, { ...viewBase, ...options });
  return build(state, options);
}

const report = {
  generatedBy: 'scripts/athlete-dashboard-042-b1-performance.mjs',
  date: new Date().toISOString(),
  node: process.version,
  managedRevisionPath: !!(cacheKeys && adapter && typeof adapter.buildProductionAnalytics === 'function'),
  datasets: {},
};

for (const [name, factory] of Object.entries(datasets)) {
  clearDashboardCache();
  const state = factory();
  mark(state);
  const sizeBytes = JSON.stringify(state).length;
  const weeks = Object.keys(state.weeks || {}).length;
  const recordings = Object.keys(state.activityRecordings || {}).length;
  clearDashboardCache();
  mark(state);
  const initial = time(() => buildToday(state, { range: '30d', area: 'overview' }));
  // Cached repeat (same state, same options — as on chart point inspection).
  const repeat = time(() => buildToday(state, { range: '30d', area: 'overview' }), 5);
  // Analytics area switch after warming overview.
  clearDashboardCache(); mark(state);
  time(() => buildAnalytics(state, { range: '30d', area: 'overview' }));
  const areaSwitch = time(() => buildAnalytics(state, { range: '30d', area: 'strength', exercise: 'Barbell Bench Press' }));
  const areaHit = time(() => buildAnalytics(state, { range: '30d', area: 'strength', exercise: 'Barbell Bench Press' }), 5);
  const rangeSwitch = time(() => buildAnalytics(state, { range: '12w', area: 'strength', exercise: 'Barbell Bench Press' }));
  const chartPoint = time(() => buildAnalytics(state, { range: '12w', area: 'strength', exercise: 'Barbell Bench Press' }), 5);
  const exerciseSwitch = time(() => buildAnalytics(state, { range: '12w', area: 'strength', exercise: 'Barbell Back Squat' }));
  // Return to Today after analytics work.
  const todayReturn = time(() => buildToday(state, { range: '12w', area: 'overview' }));
  // Mutations: mark forced after direct edit (live app hooks do this synchronously).
  const goalBefore = clone(state.strengthGoals || []);
  state.strengthGoals = [...(state.strengthGoals || []), { id: 'perf-goal', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 150, reps: 5 }];
  mark(state);
  const goalEdit = time(() => buildAnalytics(state, { range: '12w', area: 'strength', exercise: 'Barbell Bench Press' }));
  state.strengthGoals = goalBefore;
  const activity = Array.isArray(state.manualActivities) ? state.manualActivities[0] : null;
  const oldRpe = activity?.rpe;
  if (activity) { activity.rpe = 7; mark(state); }
  const reclassify = time(() => buildAnalytics(state, { range: '30d', area: 'overview' }));
  if (activity) activity.rpe = oldRpe;
  const recordingBefore = clone(state.activityRecordings || {});
  addRecordings(state, 1, false);
  mark(state);
  const recordingImport = time(() => buildToday(state, { range: '30d', area: 'overview' }));
  state.activityRecordings = recordingBefore;
  mark(state);
  // Restore snapshot: clone + mark as a separately adopted state.
  const restored = clone(state); mark(restored);
  clearDashboardCache();
  const restore = time(() => buildAnalytics(restored, { range: '30d', area: 'overview' }));
  // Cache memory retention: build many option combinations on one state.
  clearDashboardCache(); mark(state);
  const heapBefore = v8.getHeapStatistics().used_heap_size;
  for (const range of ['7d', '30d', '3m', '1y', '4w', '8w', '12w', '26w']) {
    for (const area of ['overview', 'strength', 'load', 'running']) buildAnalytics(state, { range, area, exercise: 'Barbell Bench Press' });
  }
  const heapAfter = v8.getHeapStatistics().used_heap_size;
  const stats = typeof dashboardCacheStats === 'function' ? dashboardCacheStats() : null;
  report.datasets[name] = {
    stateBytes: sizeBytes, weeks, recordings,
    timingsMs: {
      initialLoad: Number(initial.ms.toFixed(2)),
      cachedRepeat: Number(repeat.ms.toFixed(2)),
      areaSwitch: Number(areaSwitch.ms.toFixed(2)),
      areaCacheHit: Number(areaHit.ms.toFixed(2)),
      rangeSwitch: Number(rangeSwitch.ms.toFixed(2)),
      chartPointInspection: Number(chartPoint.ms.toFixed(2)),
      exerciseSwitch: Number(exerciseSwitch.ms.toFixed(2)),
      todayReturn: Number(todayReturn.ms.toFixed(2)),
      goalEdit: Number(goalEdit.ms.toFixed(2)),
      activityReclassification: Number(reclassify.ms.toFixed(2)),
      recordingImport: Number(recordingImport.ms.toFixed(2)),
      backupRestore: Number(restore.ms.toFixed(2)),
    },
    cacheMemory: { heapDeltaBytes: heapAfter - heapBefore, stats },
    detail: { initialSample: initial.times, repeatSamples: repeat.times },
  };
  console.log(`${name}: bytes=${sizeBytes} weeks=${weeks} rec=${recordings} initial=${initial.ms.toFixed(1)}ms cached=${repeat.ms.toFixed(2)}ms area=${areaSwitch.ms.toFixed(1)}ms range=${rangeSwitch.ms.toFixed(1)}ms`);
}
writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`Wrote ${OUT}`);
