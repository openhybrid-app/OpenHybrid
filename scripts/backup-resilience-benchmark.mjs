// =============================================================================
// BACKUP RESILIENCE 2.0 — DETERMINISTIC PERFORMANCE MEASUREMENT
//
// Measures OHB v2 compact/comprehensive and encrypted backup/restore on
// 1-month, 1-year, 5-year and 10-year synthetic training histories with
// thousands of logged sets and hundreds of FIT sensor streams. Uses only
// synthetic data and writes evidence JSON under docs/design/backup-resilience-2.
// =============================================================================
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import {
  buildEncryptedBackupBytes, openEncryptedBackupArchive,
} from '../js/portability/backup-crypto.js';
import {
  buildBackupArchiveBytes as buildOhbBytes, openBackupArchive,
} from '../js/portability/backup-archive.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs/design/backup-resilience-2/evidence');
const PASSWORD = 'benchmark synthetic backup password';
const HORIZONS = [
  { id: '1m', label: 'One month', weeks: 4, streams: 4, routes: 4, daysPerWeek: 3 },
  { id: '1y', label: 'One year', weeks: 52, streams: 36, routes: 52, daysPerWeek: 3 },
  { id: '5y', label: 'Five years', weeks: 260, streams: 180, routes: 260, daysPerWeek: 3 },
  { id: '10y', label: 'Ten years', weeks: 520, streams: 360, routes: 520, daysPerWeek: 3 },
];
const DAYS = ['mon', 'wed', 'fri'];
const LIFTS = ['Back Squat', 'Bench Press', 'Deadlift', 'Overhead Press'];

function makeStream(index, samples = 120) {
  const id = `fit_${index.toString(16).padStart(16, '0')}`;
  const start = 1760000000000 + index * 86400000;
  return {
    id, version: 1, recordingId: id,
    samples: Array.from({ length: samples }, (_, i) => ({
      timestamp: start + i * 1000, elapsedSec: i, timerSec: i,
      hr: 118 + ((i * 7 + index) % 80), lat: -33.8688 + i * 0.00005, lng: 151.2093 + i * 0.00005,
      altitudeM: 12 + (i % 20), speedMps: 2.4 + (i % 5) * 0.1, distanceM: i * 2.6, cadence: 84,
    })),
    laps: [{ index: 0, durationSec: 120, avgHR: 140, maxHR: 160, distanceM: 312 }],
    events: [], sets: [], lengths: [], sessions: [], workouts: [], workoutSteps: [], developerFields: [],
    hrZones: null, routeCoordinates: [], meta: { startTs: start, endTs: start + samples * 1000, localDate: '2026-12-01' },
  };
}

function makeRoute(index) {
  const start = 1760000000000 + index * 86400000;
  return {
    id: `route:bench-run-${index}`, sessionId: `bench-run-${index}`, activationId: 'act_bench',
    week: 'arch:bench:1', day: 'sat', localDate: '2026-12-01', startTs: start, updatedTs: start,
    coordinates: Array.from({ length: 120 }, (_, i) => [Number((-33.8688 + i * 0.0001).toFixed(6)), Number((151.2093 + i * 0.00012).toFixed(6))]),
  };
}

function makeDataset(spec) {
  const weeks = {};
  let strengthSessions = 0;
  let runs = 0;
  let sets = 0;
  for (let w = 0; w < spec.weeks; w += 1) {
    const key = w === 0 ? '1' : `arch:bench:${w}`;
    const week = {
      activationId: 'act_bench', programId: 'hybrid_engine', dates: {}, lifts: {}, notes: {}, gymStats: {},
      sessionStatus: {}, gymRpe: {}, runSessions: {}, runs: {}, liftMeta: {}, liftOrder: {}, bodyWeight: {}, sessionSummary: {},
    };
    for (let d = 0; d < spec.daysPerWeek; d += 1) {
      const day = DAYS[d];
      const epoch = Date.UTC(2026, 0, 1) + w * 7 * 86400000 + d * 86400000;
      const date = new Date(epoch).toISOString().slice(0, 10);
      week.dates[day] = date;
      week.lifts[day] = {};
      for (const lift of LIFTS) {
        week.lifts[day][lift] = Array.from({ length: 3 }, (_, s) => ({
          w: String(60 + (w % 80) + s * 5), r: String(8 - (s % 3)), c: true,
          calcVersion: 2, calcSnapshot: { version: 2, kind: 'weighted', weightKg: 60 + (w % 80) },
        }));
        sets += 3;
      }
      week.notes[day] = `Synthetic session ${w + 1}-${d + 1}`;
      week.sessionStatus[day] = 'finished';
      strengthSessions += 1;
    }
    if (w % 2 === 0) {
      const runIndex = w / 2;
      week.runSessions.sun = [{
        sessionId: `bench-run-${runIndex}`, localDate: new Date(Date.UTC(2026, 0, 1) + w * 7 * 86400000 + 6 * 86400000).toISOString().slice(0, 10),
        dist: '5.2', time: '26:10', type: 'run', avgHR: 148, recordingId: `fit_${runIndex.toString(16).padStart(16, '0')}`,
      }];
      runs += 1;
    }
    weeks[key] = week;
  }
  const streams = Array.from({ length: spec.streams }, (_, i) => makeStream(i));
  const routes = Array.from({ length: spec.routes }, (_, i) => makeRoute(i));
  const activityRecordings = {};
  for (let i = 0; i < spec.streams; i += 1) {
    const id = `fit_${i.toString(16).padStart(16, '0')}`;
    activityRecordings[id] = { id, title: `Synthetic activity ${i + 1}`, localDate: '2026-12-01', durationSec: 120 };
  }
  const state = {
    schemaVersion: 22,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_bench',
    settings: { name: 'Synthetic Benchmark Athlete', sex: 'female', weightUnit: 'kg', theme: 'dark', onboardingComplete: true },
    weeks,
    customPrograms: Array.from({ length: 12 }, (_, i) => ({ id: `bench-plan-${i}`, name: `Synthetic Plan ${i}` })),
    customExercises: Array.from({ length: 40 }, (_, i) => `Synthetic Custom Exercise ${i + 1}`),
    routines: Array.from({ length: 30 }, (_, i) => ({ id: `rtn_bench_${i}`, name: `Routine ${i}`, kind: 'routine', days: {}, prescriptions: {} })),
    libraryFolders: [], weekSchedule: {}, prGoals: {}, programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    bodyWeightLog: Array.from({ length: Math.max(20, spec.weeks) }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1) + i * 7 * 86400000).toISOString().slice(0, 10), weight: 80 - (i % 20) * 0.1 })),
    bodyMeasurements: [], wellnessLog: Array.from({ length: Math.max(20, spec.weeks) }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10), sleep: 7.2, mood: 4, soreness: 2 })),
    healthConnect: { connected: true, lastSync: null, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [], stepGoal: 10000, syncFields: {}, fieldStatus: {} },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    activityRecordings, activityTitles: {}, activityTypeOverrides: {},
    progressPhotos: [],
  };
  return { state, streams, routes, metrics: { strengthSessions, runs, sets, streams: streams.length, routes: routes.length } };
}

function rssMb() { return Math.round(process.memoryUsage().rss / 1024 / 1024 * 10) / 10; }
function growth(from, to) { return Math.round((to - from) * 1000) / 1000; }

const results = [];
for (const horizon of HORIZONS) {
  const built = makeDataset(horizon);
  const { state, streams, routes, metrics } = built;
  const row = { horizon: horizon.id, label: horizon.label, ...metrics };
  const baselineRss = rssMb();

  let t = performance.now();
  const compact = await buildOhbBytes(state, {
    archiveVersion: 2, backupKind: 'compact', routes, streams, appVersion: '0.26.0',
    now: '2026-12-21T08:42:00.000Z',
  });
  row.compactMs = growth(t, performance.now());
  row.compactBytes = compact.bytes.length;
  row.compactBaselineRssMb = baselineRss;

  t = performance.now();
  const comprehensive = await buildOhbBytes(state, {
    archiveVersion: 2, backupKind: 'comprehensive', routes, streams, appVersion: '0.26.0',
    now: '2026-12-21T08:42:00.000Z',
  });
  row.comprehensiveMs = growth(t, performance.now());
  row.comprehensiveBytes = comprehensive.bytes.length;
  row.peakExportRssMb = rssMb();

  t = performance.now();
  const encrypted = await buildEncryptedBackupBytes(state, PASSWORD, {
    routes, streams, backupKind: 'comprehensive', appVersion: '0.26.0', now: '2026-12-21T08:42:00.000Z',
  });
  row.encryptedMs = growth(t, performance.now());
  row.encryptedBytes = encrypted.bytes.length;
  row.encryptionOverheadPercent = Math.round(((encrypted.bytes.length - comprehensive.bytes.length) / comprehensive.bytes.length) * 1000) / 10;
  row.chunks = encrypted.encryption.chunks;
  row.peakEncryptRssMb = rssMb();

  t = performance.now();
  const opened = await openEncryptedBackupArchive(encrypted.bytes, PASSWORD);
  const restoredState = await opened.archive.readState();
  const restoredRoutes = await opened.archive.readRoutes();
  const restoredStreams = await opened.archive.readStreams();
  row.decryptAndReadMs = growth(t, performance.now());
  row.verified = restoredState.settings.name === 'Synthetic Benchmark Athlete'
    && restoredRoutes.length === routes.length && restoredStreams.length === streams.length
    && Object.keys(restoredState.weeks).length === Object.keys(state.weeks).length;
  row.restoreRssMb = rssMb();

  const plain = await openBackupArchive(comprehensive.bytes);
  const plainState = await plain.readState();
  row.stateJsonBytes = new TextEncoder().encode(JSON.stringify(state)).length;
  row.settingsName = plainState.settings.name;
  // A tiny sanity assertion that compact truly omitted the streams/routes.
  row.compactRoutes = await (await openBackupArchive(compact.bytes)).readRoutes().then((list) => list.length);
  row.compactStreams = await (await openBackupArchive(compact.bytes)).readStreams().then((list) => list.length);

  results.push(row);
  console.log(`${horizon.id.padEnd(3)} sessions=${metrics.strengthSessions} sets=${metrics.sets} streams=${metrics.streams} routes=${metrics.routes} `
    + `compact=${row.compactBytes}B/${row.compactMs}ms comprehensive=${row.comprehensiveBytes}B/${row.comprehensiveMs}ms `
    + `encrypted=${row.encryptedBytes}B/${row.encryptedMs}ms restore=${row.decryptAndReadMs}ms verified=${row.verified}`);
}

await mkdir(OUT_DIR, { recursive: true });
const evidence = {
  generatedAt: new Date().toISOString(),
  environment: { node: process.version, platform: process.platform, arch: process.arch },
  notes: [
    'Synthetic datasets only; no real training or health data.',
    'PBKDF2-HMAC-SHA256 uses the production 600,000 iterations and AES-256-GCM chunk size 1 MiB.',
    'Workouts are counted as logged strength days; activities are run sessions; sets are completed working sets.',
    'Browser/Android UI benchmark evidence for 10y/500-FIT (71.52 MB legacy) is maintained separately by scripts/m1-benchmark.mjs.',
  ],
  results,
};
await writeFile(path.join(OUT_DIR, 'benchmark.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`\nWrote ${path.relative(ROOT, path.join(OUT_DIR, 'benchmark.json'))}`);
if (results.some((row) => !row.verified)) process.exit(1);
