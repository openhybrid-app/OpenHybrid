// =============================================================================
// M1 DATA-SAFETY BENCHMARK / EVIDENCE
//
// Real Chromium measurements for the M1 readiness findings. Writes
// docs/design/m1-data-safety/evidence.json (never invented numbers; every value
// is measured in this run and machine/browser conditions are recorded).
//
// Scenarios:
//   1. Storage before/after split for 10y strength, 10y/500-FIT and 15y/750-FIT
//      (Node deterministic fixture sizes + real Chromium migration/boot).
//   2. Full 10y/500-FIT UI export -> fresh install -> Replace -> reload ->
//      semantic compare (state/settings/titles/routes/streams/laps/HR/GPS) ->
//      re-export, comparing stream digests and archive manifests.
//   3. Oversized (>60 MB) legacy v4 JSON restored through the Settings picker
//      using the bounded streaming importer (no whole-file refusal).
// =============================================================================
import { createServer } from 'node:http';
import { readFile, writeFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { tmpdir, totalmem, cpus, platform, release, arch } from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { stageWebRoot } from './stage-web-root.mjs';
import {
  buildLargeState, stripSeedRecipe, PERF_CLOCK_MS,
} from '../docs/design/v1-readiness/tools/performance-fixtures.mjs';
import { buildSyntheticAthleteState } from './lib/synthetic-athlete.mjs';
import { openBackupArchive } from '../js/portability/backup-archive.js';
import { buildCompactSnapshot, splitStateSlices } from '../js/state/split-storage.js';
import { sanitizeActivityStreamRecord } from '../js/state/activity-stream-portability.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EVIDENCE = path.join(ROOT, 'docs/design/m1-data-safety/evidence.json');
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TIMEZONE = 'Australia/Sydney';
const OVERSIZED_MIN_BYTES = 60 * 1024 * 1024;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/plain', '.ico': 'image/x-icon',
};

const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const scratch = await mkdtemp(path.join(tmpdir(), 'openhybrid-m1-bench-'));
const webRoot = stageWebRoot(path.join(scratch, 'web'));

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/__seed') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><html><head><title>seed</title></head><body></body></html>');
      return;
    }
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(webRoot, rel);
    if (!file.startsWith(`${webRoot}${path.sep}`) && file !== path.join(webRoot, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

function cpuBrand() {
  try {
    if (platform() === 'darwin') return execFileSync('sysctl', ['-n', 'machdep.cpu.brand_string'], { encoding: 'utf8' }).trim();
    return cpus()[0]?.model || 'unknown';
  } catch { return cpus()[0]?.model || 'unknown'; }
}

const failures = [];
const ok = (condition, label, detail = '') => {
  if (condition) console.log(`  ok · ${label}${detail ? ` (${detail})` : ''}`);
  else {
    failures.push(label);
    console.error(`FAIL: ${label}${detail ? ` (${detail})` : ''}`);
  }
  return !!condition;
};

function median(values) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 100) / 100;
}

function sha256Hex(text) {
  return createHash('sha256').update(text).digest('hex');
}

function truncate(value, max = 240) {
  return String(value || '').replace(/\s+/g, ' ').slice(0, max);
}

// Same deterministic summary function as the browser-side copy below.
function summarizeStream(stream) {
  const samples = Array.isArray(stream?.samples) ? stream.samples : [];
  let hash = 2166136261;
  const mix = (value) => {
    hash ^= (Number(value) || 0) | 0;
    hash = Math.imul(hash, 16777619);
  };
  let hrSum = 0;
  let elapsedSum = 0;
  for (const sample of samples) {
    const ts = Number(sample?.timestamp) || 0;
    mix(Math.floor(ts / 1000000));
    mix(ts % 1000000);
    mix(sample?.elapsedSec);
    mix(sample?.hr);
    mix(Math.round((Number(sample?.lat) || 0) * 1000000));
    mix(Math.round((Number(sample?.lng) || 0) * 1000000));
    mix(Math.round((Number(sample?.altitudeM) || 0) * 100));
    hrSum += Number(sample?.hr) || 0;
    elapsedSum += Number(sample?.elapsedSec) || 0;
  }
  const laps = Array.isArray(stream?.laps) ? stream.laps : [];
  const lapSig = laps.map((lap) => [
    lap?.index ?? null, lap?.durationSec ?? null, lap?.avgHR ?? null, lap?.maxHR ?? null,
    lap?.distanceM ?? null, lap?.calories ?? null,
  ]);
  const round6 = (value) => (value == null ? null : Math.round(Number(value) * 1000000) / 1000000);
  const routePoint = (point) => (Array.isArray(point) && point.length >= 2 ? [round6(point[0]), round6(point[1])] : null);
  const route = Array.isArray(stream?.routeCoordinates) ? stream.routeCoordinates : [];
  const first = samples[0] || null;
  const last = samples[samples.length - 1] || null;
  return {
    id: stream?.id ?? null,
    version: stream?.version ?? null,
    sampleCount: samples.length,
    sampleHash: hash >>> 0,
    hrSum,
    elapsedSum,
    lapCount: laps.length,
    lapSig,
    routeCount: route.length,
    routeFirst: routePoint(route[0]),
    routeLast: routePoint(route[route.length - 1]),
    firstSample: first ? {
      timestamp: first.timestamp, elapsedSec: first.elapsedSec ?? null, hr: first.hr ?? null,
      lat: round6(first.lat), lng: round6(first.lng), altitudeM: round6(first.altitudeM),
    } : null,
    lastSample: last ? {
      timestamp: last.timestamp, elapsedSec: last.elapsedSec ?? null, hr: last.hr ?? null,
      lat: round6(last.lat), lng: round6(last.lng), altitudeM: round6(last.altitudeM),
    } : null,
    metaLocalDate: stream?.meta?.localDate ?? null,
  };
}

function streamDigestFromSummaries(summaries) {
  const sorted = [...summaries].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return sha256Hex(JSON.stringify(sorted));
}

function shiftedRecipeStream(baseStream, item) {
  const clone = structuredClone(baseStream);
  clone.id = item.id;
  clone.recordingId = item.id;
  const delta = item.startTs - item.baseStartTs;
  clone.samples = (clone.samples || []).map((sample) => ({ ...sample, timestamp: sample.timestamp + delta }));
  if (clone.routeCoordinates?.length) clone.routeCoordinates = clone.routeCoordinates.map((point) => [...point]);
  return clone;
}

function fixtureStats(state, compact, slices) {
  const stateJson = JSON.stringify(state);
  const weeks = state.weeks || {};
  const weekKeys = Object.keys(weeks);
  const archivedWeeks = weekKeys.filter((key) => key.startsWith('arch:'));
  const compactJson = JSON.stringify(compact);
  const archivedJson = JSON.stringify(slices.archivedWeeks);
  const recordingsJson = JSON.stringify(slices.recordings);
  return {
    stateChars: stateJson.length,
    weeks: weekKeys.length,
    archivedWeeks: archivedWeeks.length,
    recordings: Object.keys(state.activityRecordings || {}).length,
    compactLocalStorageChars: compactJson.length,
    compactReductionPct: Math.round((1 - compactJson.length / stateJson.length) * 10000) / 100,
    sliceArchivedWeeksJsonChars: archivedJson.length,
    sliceRecordingsJsonChars: recordingsJson.length,
    sliceTotalJsonChars: archivedJson.length + recordingsJson.length,
  };
}

function prepareRoundtripExpectations(state, seedRecipe) {
  const weekKeys = Object.keys(state.weeks || {});
  const archStrengthKey = weekKeys.find((key) => key.startsWith('arch:perf'));
  const firstItem = seedRecipe.items[0];
  const lastItem = seedRecipe.items[seedRecipe.items.length - 1];
  const firstId = firstItem.id;
  const lastId = lastItem.id;

  // Distinguish live migrated content from the fixture's homogeneous records.
  state.weeks[archStrengthKey].notes.mon = 'Archived baseline note';
  state.weeks[archStrengthKey].lifts.mon['Back Squat'][0].w = '137.5';
  state.activityTitles = {
    ...(state.activityTitles || {}),
    [`run:${firstId}`]: { title: 'Dawn Run — Edited', updatedAt: 1797000000000 },
  };
  state.activityRecordings[lastId].title = 'Evening Run — Renamed';

  const templateStream = seedRecipe.baseStream;
  const sample = templateStream.samples[0];
  const fitWeekKey = `arch:fit:${firstId}`;
  return {
    settingsName: state.settings.name,
    theme: state.settings.theme,
    currentWeek: state.currentWeek,
    activeProgramId: state.activeProgramId,
    weeksTotal: weekKeys.length,
    archivedWeeks: weekKeys.filter((key) => key.startsWith('arch:')).length,
    recordings: Object.keys(state.activityRecordings || {}).length,
    customPrograms: state.customPrograms?.length || 0,
    bodyWeightLog: state.bodyWeightLog?.length || 0,
    archSample: {
      key: archStrengthKey,
      note: state.weeks[archStrengthKey].notes.mon,
      liftWeight: state.weeks[archStrengthKey].lifts.mon['Back Squat'][0].w,
    },
    fitSample: {
      key: fitWeekKey,
      recordingId: firstId,
      sessionTitle: state.weeks[fitWeekKey]?.sessionTitle ?? null,
    },
    recordingsSample: {
      firstId,
      firstTitle: state.activityRecordings[firstId].title,
      lastId,
      lastTitle: state.activityRecordings[lastId].title,
      activityTitle: state.activityTitles[`run:${firstId}`].title,
    },
    stream: {
      count: seedRecipe.items.length,
      totalSamples: seedRecipe.items.length * templateStream.samples.length,
      firstId,
      lastId,
      firstSampleTimestamp: sample.timestamp + (firstItem.startTs - firstItem.baseStartTs),
      firstSampleHr: sample.hr,
      firstLaps: templateStream.laps?.length || 0,
      firstRoutePoints: templateStream.routeCoordinates?.length || 0,
    },
  };
}

function expectedSourceStreamDigest(seedRecipe) {
  const items = [...seedRecipe.items].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const summaries = [];
  for (const item of items) {
    const shifted = shiftedRecipeStream(seedRecipe.baseStream, item);
    const issues = [];
    const sanitized = sanitizeActivityStreamRecord(shifted, issues);
    if (!sanitized) throw new Error(`fixture stream ${item.id} failed sanitizer`);
    summaries.push(summarizeStream(sanitized));
  }
  return streamDigestFromSummaries(summaries);
}

async function waitForApp(page, timeout = 60000) {
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.getElementById('homeTodayCard'), null, { timeout });
}

async function waitForSplitMarker(page, timeout = 30000) {
  await page.waitForFunction((key) => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      return parsed.storageSplitVersion === 1 && typeof parsed.storageSliceToken === 'string';
    } catch { return false; }
  }, STORAGE_KEY, { timeout });
}

async function dismissCelebrations(page) {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const clicked = await page.evaluate(() => {
      const overlay = document.querySelector('.celebration-overlay');
      if (overlay) { overlay.click(); return true; }
      return false;
    });
    await page.waitForTimeout(clicked ? 70 : 35);
    if (!clicked) {
      const present = await page.evaluate(() => !!document.querySelector('.celebration-overlay'));
      if (!present) break;
    }
  }
}

async function readStorageReport(page, expectations) {
  return page.evaluate(async ({ key, expected }) => {
    const raw = localStorage.getItem(key) || '';
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch { /* ignore */ }
    const split = await import('/js/state/split-storage.js');
    const loaded = parsed ? await split.readSplitSnapshotState(parsed) : null;
    const token = loaded?.token || parsed?.storageSliceToken || null;
    const slices = loaded?.slices || null;
    const state = loaded?.state || null;
    let archivedJsonChars = 0;
    let recordingsJsonChars = 0;
    if (slices) {
      archivedJsonChars = JSON.stringify(slices.archivedWeeks || {}).length;
      recordingsJsonChars = JSON.stringify(slices.recordings || {}).length;
    }
    const weekKeys = Object.keys(state?.weeks || {});
    const recs = state?.activityRecordings || {};
    const archWeekKey = expected?.archSample?.key || weekKeys.find((k) => k.startsWith('arch:perf')) || null;
    const fitWeekKey = expected?.fitSample?.key || null;
    const fitWeek = fitWeekKey ? state?.weeks?.[fitWeekKey] : null;
    const fitRun = fitWeek ? Object.values(fitWeek.runSessions || {}).flat()[0] || null : null;
    const firstId = expected?.recordingsSample?.firstId || null;
    const lastId = expected?.recordingsSample?.lastId || null;
    return {
      rawChars: raw.length,
      marker: parsed?.storageSplitVersion ?? null,
      token,
      loadedOk: !!loaded?.ok,
      counts: parsed?.storageSliceCounts || null,
      archivedWeeks: weekKeys.filter((k) => k.startsWith('arch:')).length,
      weeksTotal: weekKeys.length,
      recordings: Object.keys(recs).length,
      sliceArchivedWeeksJsonChars: archivedJsonChars,
      sliceRecordingsJsonChars: recordingsJsonChars,
      sliceTotalJsonChars: archivedJsonChars + recordingsJsonChars,
      rootHasArchivedWeeks: Object.keys(parsed?.weeks || {}).some((k) => k.startsWith('arch:')),
      rootHasRecordings: Object.keys(parsed?.activityRecordings || {}).length > 0,
      summary: state ? {
        settingsName: state.settings?.name ?? null,
        theme: state.settings?.theme ?? null,
        currentWeek: state.currentWeek ?? null,
        activeProgramId: state.activeProgramId ?? null,
        schemaVersion: state.schemaVersion ?? null,
        customPrograms: state.customPrograms?.length || 0,
        bodyWeightLog: state.bodyWeightLog?.length || 0,
        weeksTotal: weekKeys.length,
        archivedWeeks: weekKeys.filter((k) => k.startsWith('arch:')).length,
        recordings: Object.keys(recs).length,
        archNote: archWeekKey ? (state.weeks?.[archWeekKey]?.notes?.mon ?? null) : null,
        archLiftWeight: archWeekKey ? (state.weeks?.[archWeekKey]?.lifts?.mon?.['Back Squat']?.[0]?.w ?? null) : null,
        fitSessionTitle: fitWeek?.sessionTitle ?? null,
        fitRecordingId: fitRun?.recordingId ?? null,
        recordingFirstTitle: firstId ? (recs[firstId]?.title ?? null) : null,
        recordingLastTitle: lastId ? (recs[lastId]?.title ?? null) : null,
        activityTitle: firstId ? (state.activityTitles?.[`run:${firstId}`]?.title ?? null) : null,
      } : null,
      hydrated: !!state,
    };
  }, { key: STORAGE_KEY, expected: expectations });
}

async function readDbSummary(page, expected) {
  return page.evaluate(async ({ expected }) => {
    const db = await import('/js/db.js');
    const routes = await db.getAllRouteRecords();
    const streams = await db.getAllActivityStreams();
    const summarize = (stream) => {
      const samples = Array.isArray(stream?.samples) ? stream.samples : [];
      let hash = 2166136261;
      const mix = (value) => {
        hash ^= (Number(value) || 0) | 0;
        hash = Math.imul(hash, 16777619);
      };
      let hrSum = 0;
      let elapsedSum = 0;
      for (const sample of samples) {
        const ts = Number(sample?.timestamp) || 0;
        mix(Math.floor(ts / 1000000));
        mix(ts % 1000000);
        mix(sample?.elapsedSec);
        mix(sample?.hr);
        mix(Math.round((Number(sample?.lat) || 0) * 1000000));
        mix(Math.round((Number(sample?.lng) || 0) * 1000000));
        mix(Math.round((Number(sample?.altitudeM) || 0) * 100));
        hrSum += Number(sample?.hr) || 0;
        elapsedSum += Number(sample?.elapsedSec) || 0;
      }
      const laps = Array.isArray(stream?.laps) ? stream.laps : [];
      const lapSig = laps.map((lap) => [
        lap?.index ?? null, lap?.durationSec ?? null, lap?.avgHR ?? null, lap?.maxHR ?? null,
        lap?.distanceM ?? null, lap?.calories ?? null,
      ]);
      const round6 = (value) => (value == null ? null : Math.round(Number(value) * 1000000) / 1000000);
      const routePoint = (point) => (Array.isArray(point) && point.length >= 2 ? [round6(point[0]), round6(point[1])] : null);
      const route = Array.isArray(stream?.routeCoordinates) ? stream.routeCoordinates : [];
      const first = samples[0] || null;
      const last = samples[samples.length - 1] || null;
      return {
        id: stream?.id ?? null,
        version: stream?.version ?? null,
        sampleCount: samples.length,
        sampleHash: hash >>> 0,
        hrSum,
        elapsedSum,
        lapCount: laps.length,
        lapSig,
        routeCount: route.length,
        routeFirst: routePoint(route[0]),
        routeLast: routePoint(route[route.length - 1]),
        firstSample: first ? {
          timestamp: first.timestamp, elapsedSec: first.elapsedSec ?? null, hr: first.hr ?? null,
          lat: round6(first.lat), lng: round6(first.lng), altitudeM: round6(first.altitudeM),
        } : null,
        lastSample: last ? {
          timestamp: last.timestamp, elapsedSec: last.elapsedSec ?? null, hr: last.hr ?? null,
          lat: round6(last.lat), lng: round6(last.lng), altitudeM: round6(last.altitudeM),
        } : null,
        metaLocalDate: stream?.meta?.localDate ?? null,
      };
    };
    const summaries = streams.map(summarize);
    const sorted = [...summaries].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const bytes = new TextEncoder().encode(JSON.stringify(sorted));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const digestHex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const byId = new Map(summaries.map((s) => [s.id, s]));
    let stagingCount = 0;
    const stagingDb = await new Promise((resolve) => {
      const req = indexedDB.open('HybridTrainingDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    if (stagingDb) {
      if (stagingDb.objectStoreNames.contains('backupStaging')) {
        stagingCount = await new Promise((resolve) => {
          const tx = stagingDb.transaction('backupStaging', 'readonly');
          const req = tx.objectStore('backupStaging').count();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(-1);
        });
      } else stagingCount = -1;
      stagingDb.close();
    }
    const routeSummary = routes.map((r) => ({
      id: r.id, sessionId: r.sessionId ?? null, localDate: r.localDate ?? null,
      coordinates: r.coordinates || null,
    }));
    return {
      routeCount: routes.length,
      routes: routeSummary,
      streamCount: streams.length,
      totalSamples: summaries.reduce((sum, s) => sum + s.sampleCount, 0),
      totalLaps: summaries.reduce((sum, s) => sum + s.lapCount, 0),
      streamDigest: digestHex,
      firstStream: expected?.stream?.firstId ? byId.get(expected.stream.firstId) || null : null,
      lastStream: expected?.stream?.lastId ? byId.get(expected.stream.lastId) || null : null,
      stagingCount,
    };
  }, { expected });
}

async function migrateStorageScenario({ id, state, stateJson, seedRecipe, route, expectations, browserResult, captureReport = false }) {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    timezoneId: TIMEZONE, colorScheme: 'dark', acceptDownloads: true, reducedMotion: 'reduce',
  });
  try {
    await context.addInitScript(pinClock, PERF_CLOCK_MS);
    await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
    const seedStart = performance.now();
    const page = await context.newPage();
    await page.goto(`${base}__seed`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const seed = await page.evaluate(async ({ key, json, recipe, routeRecord }) => {
      let stateChars = 0;
      let legacyQuotaError = null;
      try {
        localStorage.setItem(key, json);
        stateChars = localStorage.getItem(key)?.length || 0;
      } catch (error) {
        legacyQuotaError = error?.name || error?.message || 'quota';
      }
      let streamsWritten = 0;
      if (recipe?.items?.length) {
        const db = await import('/js/db.js');
        const streams = recipe.items.map((item) => {
          const clone = structuredClone(recipe.baseStream);
          clone.id = item.id;
          clone.recordingId = item.id;
          const delta = item.startTs - item.baseStartTs;
          clone.samples = (clone.samples || []).map((sample) => ({ ...sample, timestamp: sample.timestamp + delta }));
          if (clone.routeCoordinates?.length) clone.routeCoordinates = clone.routeCoordinates.map((point) => [...point]);
          return clone;
        });
        const written = await db.putActivityStreams(streams);
        if (!written?.ok) throw new Error('stream seeding failed');
        streamsWritten = written.written || 0;
      }
      let routesWritten = 0;
      if (routeRecord) {
        const db = await import('/js/db.js');
        routesWritten = Number(await db.putRouteRecords([routeRecord])) || 0;
        if (routesWritten < 1) throw new Error('route seeding failed');
      }
      return { stateChars, legacyQuotaError, streamsWritten, routesWritten };
    }, { key: STORAGE_KEY, json: stateJson, recipe: seedRecipe, routeRecord: route });
    const seedMs = Math.round(performance.now() - seedStart);
    const bootStart = performance.now();
    await page.goto(`${base}#/settings/data`, { waitUntil: 'load', timeout: 60000 });
    await waitForApp(page);
    await dismissCelebrations(page);
    await page.waitForSelector('.s-row[data-action="export-data"]', { timeout: 30000 });
    await waitForSplitMarker(page, 60000);
    const bootMs = Math.round(performance.now() - bootStart);
    const stored = await readStorageReport(page, expectations);
    const reloadStart = performance.now();
    await page.reload({ waitUntil: 'load', timeout: 60000 });
    await waitForApp(page);
    await page.waitForSelector('.s-row[data-action="export-data"]', { timeout: 30000 });
    const reloadMs = Math.round(performance.now() - reloadStart);
    const reloaded = await readStorageReport(page, expectations);
    const db = captureReport ? await readDbSummary(page, expectations) : null;
    return {
      context, page, report: {
        id, seedMs, bootMs, reloadMs, seed, stored, reloaded, db,
        beforeStateChars: seed.stateChars,
        afterLocalStorageChars: stored.rawChars,
        sliceArchivedWeeksJsonChars: stored.sliceArchivedWeeksJsonChars,
        sliceRecordingsJsonChars: stored.sliceRecordingsJsonChars,
        sliceTotalJsonChars: stored.sliceTotalJsonChars,
      },
    };
  } catch (error) {
    await context.close().catch(() => {});
    throw error;
  }
}

async function openArchiveSummary(bytes) {
  const archive = await openBackupArchive(new Blob([bytes]));
  const manifest = archive.manifest;
  let streamCount = 0;
  let totalSamples = 0;
  let totalLaps = 0;
  const summaries = [];
  for await (const batch of archive.streamBatches()) {
    for (const stream of batch) {
      streamCount += 1;
      const summary = summarizeStream(stream);
      totalSamples += summary.sampleCount;
      totalLaps += summary.lapCount;
      summaries.push(summary);
    }
  }
  const digest = streamDigestFromSummaries(summaries);
  const state = await archive.readState();
  const routes = await archive.readRoutes();
  const byId = new Map(summaries.map((s) => [s.id, s]));
  return {
    manifest, state, routes,
    streamCount, totalSamples, totalLaps, streamDigest: digest,
    summariesById: byId,
  };
}

function stateExpectationSummary(storedSummary, expectations) {
  const s = storedSummary || {};
  return {
    settingsName: s.settingsName,
    theme: s.theme,
    currentWeek: s.currentWeek,
    activeProgramId: s.activeProgramId,
    weeksTotal: s.weeksTotal,
    archivedWeeks: s.archivedWeeks,
    recordings: s.recordings,
    customPrograms: s.customPrograms,
    bodyWeightLog: s.bodyWeightLog,
    archNote: s.archNote,
    archLiftWeight: s.archLiftWeight,
    fitSessionTitle: s.fitSessionTitle,
    fitRecordingId: s.fitRecordingId,
    recordingFirstTitle: s.recordingFirstTitle,
    recordingLastTitle: s.recordingLastTitle,
    activityTitle: s.activityTitle,
  };
}

async function exportArchiveFromPage(page, targetPath) {
  await page.goto(`${base}#/settings/data`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.s-row[data-action="export-data"]', { timeout: 30000 });
  await page.waitForTimeout(200);
  await page.evaluate(() => { window.showSaveFilePicker = undefined; });
  const start = performance.now();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 180000 }),
    page.locator('.s-row[data-action="export-data"]').click(),
  ]);
  await download.saveAs(targetPath);
  const ms = Math.round(performance.now() - start);
  const bytes = await readFile(targetPath);
  return { ms, bytes, path: targetPath };
}

async function writeOversizedLegacyFile(filePath, state, { streamCount = 320, samplesPerStream = 2350, streamIds = [] } = {}) {
  const out = createWriteStream(filePath);
  const write = async (chunk) => { if (!out.write(chunk)) await once(out, 'drain'); };
  const base = 1700000000000;
  try {
    await write('{"format":"openhybrid-export","version":4,"schemaVersion":21,');
    await write('"appVersion":"0.21.0","exportedAt":"2026-12-19T09:00:00.000Z",');
    await write(`"state":${JSON.stringify(state)},`);
    await write('"routes":{},"routeRecords":[],"routeCoverage":{"complete":true,"source":"records","count":0},');
    await write('"activityStreams":[');
    for (let streamIndex = 0; streamIndex < streamCount; streamIndex += 1) {
      const id = streamIds[streamIndex] || `fit_${(0x100000 + streamIndex).toString(16).padStart(16, '0')}`;
      const chunks = [];
      let buf = '';
      for (let i = 0; i < samplesPerStream; i += 1) {
        const sample = `{"timestamp":${base + i * 1000},"elapsedSec":${i},"hr":${120 + ((i + streamIndex) % 40)},"lat":${(-33.86 - (i % 1000) * 0.0001).toFixed(4)},"lng":${(151.2 + (i % 1000) * 0.0001).toFixed(4)},"altitudeM":12}`;
        buf += (i ? ',' : '') + sample;
        if (buf.length > 65536) { chunks.push(buf); buf = ''; }
      }
      if (buf) chunks.push(buf);
      if (streamIndex) await write(',');
      await write(`{"id":"${id}","version":1,"recordingId":"${id}","samples":[`);
      for (const chunk of chunks) await write(chunk);
      await write('],"laps":[],"routeCoordinates":[],"meta":{"localDate":"2024-01-01"}}');
    }
    await write(`],"activityStreamsCoverage":{"complete":true,"count":${streamCount}}}`);
  } finally {
    out.end();
    await once(out, 'close');
  }
  const meta = await stat(filePath);
  return { bytes: meta.size, streamCount, samplesPerStream, totalSamples: streamCount * samplesPerStream };
}

const report = {
  reviewedAt: new Date().toISOString(),
  baseline: 'merged main 24b8f8de (0.21.0 + readiness review)',
  conditions: {
    machine: {
      platform: platform(), release: release(), arch: arch(),
      cpu: cpuBrand(), logicalCpus: cpus().length, totalMemoryBytes: totalmem(),
    },
    node: process.version,
    chromium: null,
    playwrightHeadless: true,
    origin: 'local Node HTTP server on 127.0.0.1 serving scripts/stage-web-root.mjs allowlist',
    externalNetwork: 'blocked by browser-check route guard (createBrowserContext)',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    timezone: TIMEZONE,
    pinnedClock: new Date(PERF_CLOCK_MS).toISOString(),
    note: 'Wall-clock timings are machine-specific; every value is measured in this run.',
  },
  storage: {},
  roundtrip: null,
  oversizedLegacy: null,
  failures: [],
};

let browser = null;
try {
  browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--enable-precise-memory-info'] });
  report.conditions.chromium = await browser.version();

  // ── 1a. 10y strength storage before/after ────────────────────────────────
  console.log('\n[1] Storage before/after split');
  {
    const raw = await buildLargeState({ years: 10, fitCount: 0 });
    const state = stripSeedRecipe(raw);
    const token = 'tok_m1bench_10_0';
    const slices = splitStateSlices(state);
    const compact = buildCompactSnapshot(state, { token });
    const stats = fixtureStats(state, compact, slices);
    const stateJson = JSON.stringify(state);
    const expectations = { archSample: { key: Object.keys(state.weeks).find((k) => k.startsWith('arch:perf')) } };
    const migrated = await migrateStorageScenario({
      id: '10y-strength', state, stateJson, seedRecipe: null, route: null, expectations,
    });
    try {
      const stored = await readStorageReport(migrated.page, expectations);
      const fixtureArchKeys = Object.keys(state.weeks).filter((k) => k.startsWith('arch:')).length;
      ok(stored.marker === 1 && stored.loadedOk, '10y strength migrates to split token');
      ok(!stored.rootHasArchivedWeeks && !stored.rootHasRecordings,
        '10y strength compact localStorage excludes archived weeks and recordings');
      ok(stored.archivedWeeks === fixtureArchKeys && stored.recordings === Object.keys(state.activityRecordings || {}).length,
        '10y strength reload hydrates every archived week and recording',
        `weeks=${stored.archivedWeeks}/${fixtureArchKeys} recordings=${stored.recordings}`);
      ok(stored.rawChars < stats.stateChars * 0.05,
        '10y strength localStorage shrinks by more than 95%',
        `${stats.stateChars} -> ${stored.rawChars} chars`);
      report.storage['10y-strength'] = { fixture: stats, browser: migrated.report };
    } finally { await migrated.context.close().catch(() => {}); }
  }

  // ── 1b. 10y/500-FIT migration + full OHB roundtrip ───────────────────────
  console.log('\n[2] 10y/500-FIT migration and OHB roundtrip');
  const raw500 = await buildLargeState({ years: 10, fitCount: 500 });
  const seedRecipe = raw500.__fitStreamSeed;
  const state500 = stripSeedRecipe(raw500);
  const expectations = prepareRoundtripExpectations(state500, seedRecipe);
  const stateJson500 = JSON.stringify(state500);
  const token500 = 'tok_m1bench_10_500';
  const slices500 = splitStateSlices(state500);
  const compact500 = buildCompactSnapshot(state500, { token: token500 });
  const stats500 = fixtureStats(state500, compact500, slices500);
  const sourceDigest500 = expectedSourceStreamDigest(seedRecipe);
  const perfRoute = {
    id: 'route:perf_complete_0001',
    sessionId: 'perf_complete_0001',
    activationId: 'imported',
    programId: 'imported',
    week: '1',
    day: 'sun',
    localDate: '2024-06-16',
    startTs: 1718498400000,
    updatedTs: 1718499000000,
    coordinates: [[-33.86, 151.2], [-33.861, 151.201], [-33.862, 151.202]],
  };
  {
    const migration = await migrateStorageScenario({
      id: '10y-500fit', state: state500, stateJson: stateJson500, seedRecipe, route: perfRoute,
      expectations, captureReport: false,
    });
    let roundtripContext = migration.context;
    let page = migration.page;
    try {
      const stored = await readStorageReport(page, expectations);
      ok(migration.report.seed.streamsWritten === 500, '500 synthetic FIT streams seeded into IndexedDB',
        `streams=${migration.report.seed.streamsWritten}`);
      ok(stored.marker === 1 && stored.loadedOk, '10y/500-FIT migrates to split token');
      ok(stored.rawChars < 100000 && !stored.rootHasArchivedWeeks && !stored.rootHasRecordings,
        '10y/500-FIT compact localStorage is tiny and excludes slices',
        `${stats500.stateChars} -> ${stored.rawChars} chars`);
      ok(stored.archivedWeeks === expectations.archivedWeeks && stored.recordings === expectations.recordings,
        '10y/500-FIT split hydration keeps every archived week and recording',
        `weeks=${stored.archivedWeeks}/${expectations.archivedWeeks} recordings=${stored.recordings}/${expectations.recordings}`);
      const dbBefore = await readDbSummary(page, expectations);
      ok(dbBefore.streamDigest === sourceDigest500, 'seeded 500-FIT source streams match deterministic fixture digest');
      ok(dbBefore.streamCount === expectations.stream.count && dbBefore.totalSamples === expectations.stream.totalSamples,
        'seeded streams and samples match fixture totals', `${dbBefore.streamCount} streams / ${dbBefore.totalSamples} samples`);

      // Export archive from the migrated 10y/500-FIT install.
      const sourcePath = path.join(scratch, 'roundtrip-source.ohb');
      const exported = await exportArchiveFromPage(page, sourcePath);
      const archive1 = await openArchiveSummary(exported.bytes);
      ok(archive1.manifest.format === 'openhybrid-archive' && archive1.manifest.version === 2,
        'UI export writes OHB v2 archive');
      ok(archive1.manifest.coverage?.complete === true, 'exported archive manifest declares complete coverage');
      ok(archive1.streamCount === 500 && archive1.totalSamples === expectations.stream.totalSamples,
        'archive carries all 500 streams and samples', `${archive1.streamCount}/${archive1.totalSamples}`);
      ok(archive1.streamCount === archive1.manifest.counts.activityStreams
        && (archive1.manifest.counts.routes || 0) === 1,
      'archive manifest counts match sections and routes');
      ok(archive1.streamDigest === sourceDigest500, 'exported archive stream digest matches source fixture');
      const sourceSummary = stateExpectationSummary({
        settingsName: archive1.state.settings?.name,
        theme: archive1.state.settings?.theme,
        currentWeek: archive1.state.currentWeek,
        activeProgramId: archive1.state.activeProgramId,
        weeksTotal: Object.keys(archive1.state.weeks || {}).length,
        archivedWeeks: Object.keys(archive1.state.weeks || {}).filter((k) => k.startsWith('arch:')).length,
        recordings: Object.keys(archive1.state.activityRecordings || {}).length,
        customPrograms: archive1.state.customPrograms?.length || 0,
        bodyWeightLog: archive1.state.bodyWeightLog?.length || 0,
        archNote: archive1.state.weeks?.[expectations.archSample.key]?.notes?.mon,
        archLiftWeight: archive1.state.weeks?.[expectations.archSample.key]?.lifts?.mon?.['Back Squat']?.[0]?.w,
        fitSessionTitle: archive1.state.weeks?.[expectations.fitSample.key]?.sessionTitle,
        fitRecordingId: Object.values(archive1.state.weeks?.[expectations.fitSample.key]?.runSessions || {}).flat()[0]?.recordingId,
        recordingFirstTitle: archive1.state.activityRecordings?.[expectations.recordingsSample.firstId]?.title,
        recordingLastTitle: archive1.state.activityRecordings?.[expectations.recordingsSample.lastId]?.title,
        activityTitle: archive1.state.activityTitles?.[`run:${expectations.recordingsSample.firstId}`]?.title,
      }, expectations);
      const expectedStateSummary = {
        settingsName: expectations.settingsName,
        theme: expectations.theme,
        currentWeek: expectations.currentWeek,
        activeProgramId: expectations.activeProgramId,
        weeksTotal: expectations.weeksTotal,
        archivedWeeks: expectations.archivedWeeks,
        recordings: expectations.recordings,
        customPrograms: expectations.customPrograms,
        bodyWeightLog: expectations.bodyWeightLog,
        archNote: expectations.archSample.note,
        archLiftWeight: expectations.archSample.liftWeight,
        fitSessionTitle: expectations.fitSample.sessionTitle,
        fitRecordingId: expectations.fitSample.recordingId,
        recordingFirstTitle: expectations.recordingsSample.firstTitle,
        recordingLastTitle: expectations.recordingsSample.lastTitle,
        activityTitle: expectations.recordingsSample.activityTitle,
      };
      ok(JSON.stringify(sourceSummary) === JSON.stringify(expectedStateSummary),
        'exported archive state matches semantic fixture expectations',
        JSON.stringify(sourceSummary));
      const exportedRoute = archive1.routes[0];
      ok(archive1.routes.length === 1 && exportedRoute?.id === perfRoute.id
        && exportedRoute?.sessionId === perfRoute.sessionId
        && exportedRoute?.localDate === perfRoute.localDate
        && JSON.stringify(exportedRoute?.coordinates) === JSON.stringify(perfRoute.coordinates),
      'exported archive preserves the seeded GPS route record');
      const firstArchiveStream = archive1.summariesById.get(expectations.stream.firstId);
      ok(firstArchiveStream?.sampleCount === (seedRecipe.baseStream.samples?.length || 0)
        && firstArchiveStream?.firstSample?.timestamp === expectations.stream.firstSampleTimestamp
        && firstArchiveStream?.firstSample?.hr === expectations.stream.firstSampleHr
        && firstArchiveStream?.lapCount === expectations.stream.firstLaps,
      'exported archive preserves the first stream timestamp, HR and laps',
      `ts=${firstArchiveStream?.firstSample?.timestamp} hr=${firstArchiveStream?.firstSample?.hr} laps=${firstArchiveStream?.lapCount}`);

      // Fresh install restores the archive through the real Settings picker.
      const freshContext = await createBrowserContext(browser, {
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
        timezoneId: TIMEZONE, colorScheme: 'dark', acceptDownloads: true, reducedMotion: 'reduce',
      });
      let freshPage = null;
      try {
        await freshContext.addInitScript(pinClock, PERF_CLOCK_MS);
        await freshContext.addInitScript(() => { window.showSaveFilePicker = undefined; });
        const local = buildSyntheticAthleteState({ theme: 'dark' });
        local.settings.name = 'Fresh Install Athlete';
        freshPage = await freshContext.newPage();
        await freshPage.goto(`${base}__seed`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await freshPage.evaluate(({ key, json }) => localStorage.setItem(key, json), { key: STORAGE_KEY, json: JSON.stringify(local) });
        await freshPage.goto(`${base}#/settings/data`, { waitUntil: 'load', timeout: 60000 });
        await waitForApp(freshPage);
        await freshPage.waitForSelector('.s-row[data-action="import-data"]', { timeout: 30000 });
        await waitForSplitMarker(freshPage, 30000);
        const previewStart = performance.now();
        await freshPage.setInputFiles('#settingsImportFile', sourcePath);
        await freshPage.waitForSelector('#importSheet.active', { timeout: 120000 });
        const previewMs = Math.round(performance.now() - previewStart);
        const previewText = truncate(await freshPage.locator('#importSheet').innerText(), 600);
        ok(/Complete backup archive/i.test(previewText) && /sensor streams/i.test(previewText),
          'fresh install preview identifies a complete archive with sensor streams');
        await freshPage.click('[data-imp-mode="replace"]');
        await freshPage.fill('#importConfirmInput', 'REPLACE');
        const restoreStart = performance.now();
        await freshPage.click('#importSheetPrimary');
        await freshPage.waitForSelector('#importResultSummary', { timeout: 240000 });
        const restoreMs = Math.round(performance.now() - restoreStart);
        const outcomeText = truncate(await freshPage.locator('#importSheet').innerText(), 700);
        ok(/restored/i.test(outcomeText) && !/could not be restored|could not be saved|could not be updated|failed/i.test(outcomeText),
          'archive Replace reports clean restored outcome');
        ok(await freshPage.locator('#importSnapshotBtn').count() === 1,
          'archive restore offers the pre-import snapshot download');
        const reloadStart = performance.now();
        if (await freshPage.locator('#importReloadBtn').count()) {
          await freshPage.click('#importReloadBtn');
          await freshPage.waitForLoadState('load', { timeout: 120000 });
        } else {
          await freshPage.reload({ waitUntil: 'load', timeout: 120000 });
        }
        await waitForApp(freshPage, 120000);
        await freshPage.waitForSelector('.s-row[data-action="export-data"]', { timeout: 30000 });
        const reloadMs = Math.round(performance.now() - reloadStart);
        const restoredStored = await readStorageReport(freshPage, expectations);
        ok(restoredStored.marker === 1 && restoredStored.loadedOk && !restoredStored.rootHasArchivedWeeks,
          'restored state persists as compact split storage after reload');
        ok(restoredStored.rawChars < 100000,
          'restored 10y/500-FIT localStorage stays compact after reload',
          `${restoredStored.rawChars} chars`);
        ok(restoredStored.archivedWeeks === expectations.archivedWeeks
          && restoredStored.recordings === expectations.recordings,
        'restored split slices hold every archived week and recording',
        `weeks=${restoredStored.archivedWeeks}/${expectations.archivedWeeks} recordings=${restoredStored.recordings}/${expectations.recordings}`);
        const restoredSummary = stateExpectationSummary(restoredStored.summary, expectations);
        ok(JSON.stringify(restoredSummary) === JSON.stringify(expectedStateSummary),
          'restored state settings/titles/notes/lifts match source semantics',
          JSON.stringify(restoredSummary));
        const restoredDb = await readDbSummary(freshPage, expectations);
        ok(restoredDb.stagingCount === 0, 'successful archive restore clears staged streams');
        ok(restoredDb.routeCount === 1 && restoredDb.routes[0]?.id === perfRoute.id
          && restoredDb.routes[0]?.sessionId === perfRoute.sessionId
          && restoredDb.routes[0]?.localDate === perfRoute.localDate
          && JSON.stringify(restoredDb.routes[0]?.coordinates) === JSON.stringify(perfRoute.coordinates),
        'restored GPS route matches source coordinates and identity');
        ok(restoredDb.streamCount === 500 && restoredDb.totalSamples === expectations.stream.totalSamples
          && restoredDb.totalLaps === 500 * (seedRecipe.baseStream.laps?.length || 0),
        'restored sensor streams carry all samples and laps',
        `${restoredDb.streamCount} streams / ${restoredDb.totalSamples} samples / ${restoredDb.totalLaps} laps`);
        ok(restoredDb.streamDigest === sourceDigest500,
          'restored 500 streams semantic digest matches source fixture');
        ok(restoredDb.firstStream?.firstSample?.timestamp === expectations.stream.firstSampleTimestamp
          && restoredDb.firstStream?.firstSample?.hr === expectations.stream.firstSampleHr
          && restoredDb.firstStream?.routeCount === expectations.stream.firstRoutePoints
          && restoredDb.firstStream?.lapCount === expectations.stream.firstLaps,
        'restored first stream HR, timestamp, GPS points and laps match source',
        `ts=${restoredDb.firstStream?.firstSample?.timestamp} hr=${restoredDb.firstStream?.firstSample?.hr}`);

        // Re-export from the restored install and compare semantics.
        const reexportPath = path.join(scratch, 'roundtrip-reexport.ohb');
        const reexported = await exportArchiveFromPage(freshPage, reexportPath);
        const archive2 = await openArchiveSummary(reexported.bytes);
        ok(archive2.streamCount === archive1.streamCount && archive2.totalSamples === archive1.totalSamples
          && archive2.streamDigest === archive1.streamDigest,
        're-exported archive preserves all streams/samples/laps/digest');
        ok(JSON.stringify(archive2.routes) === JSON.stringify(archive1.routes),
          're-exported archive preserves the GPS route record');
        const reexportSummary = stateExpectationSummary({
          settingsName: archive2.state.settings?.name,
          theme: archive2.state.settings?.theme,
          currentWeek: archive2.state.currentWeek,
          activeProgramId: archive2.state.activeProgramId,
          weeksTotal: Object.keys(archive2.state.weeks || {}).length,
          archivedWeeks: Object.keys(archive2.state.weeks || {}).filter((k) => k.startsWith('arch:')).length,
          recordings: Object.keys(archive2.state.activityRecordings || {}).length,
          customPrograms: archive2.state.customPrograms?.length || 0,
          bodyWeightLog: archive2.state.bodyWeightLog?.length || 0,
          archNote: archive2.state.weeks?.[expectations.archSample.key]?.notes?.mon,
          archLiftWeight: archive2.state.weeks?.[expectations.archSample.key]?.lifts?.mon?.['Back Squat']?.[0]?.w,
          fitSessionTitle: archive2.state.weeks?.[expectations.fitSample.key]?.sessionTitle,
          fitRecordingId: Object.values(archive2.state.weeks?.[expectations.fitSample.key]?.runSessions || {}).flat()[0]?.recordingId,
          recordingFirstTitle: archive2.state.activityRecordings?.[expectations.recordingsSample.firstId]?.title,
          recordingLastTitle: archive2.state.activityRecordings?.[expectations.recordingsSample.lastId]?.title,
          activityTitle: archive2.state.activityTitles?.[`run:${expectations.recordingsSample.firstId}`]?.title,
        }, expectations);
        ok(JSON.stringify(reexportSummary) === JSON.stringify(expectedStateSummary),
          're-exported state settings/titles/notes/lifts match source semantics');

        report.roundtrip = {
          dataset: {
            years: 10, fitActivities: 500,
            weeks: expectations.weeksTotal, archivedWeeks: expectations.archivedWeeks,
            recordings: expectations.recordings,
            streams: expectations.stream.count, samples: expectations.stream.totalSamples,
            fixtureStateChars: stats500.stateChars,
            compactLocalStorageChars: stats500.compactLocalStorageChars,
            sliceArchivedWeeksJsonChars: stats500.sliceArchivedWeeksJsonChars,
            sliceRecordingsJsonChars: stats500.sliceRecordingsJsonChars,
          },
          timing: {
            sourceBootMs: migration.report.bootMs, sourceReloadMs: migration.report.reloadMs,
            exportMs: exported.ms, previewMs, restoreMs, reloadMs, reexportMs: reexported.ms,
          },
          sourceArchive: {
            bytes: exported.bytes.length,
            megabytes: Math.round((exported.bytes.length / 1048576) * 100) / 100,
            manifestCounts: archive1.manifest.counts,
            streamCount: archive1.streamCount,
            totalSamples: archive1.totalSamples,
            totalLaps: archive1.totalLaps,
            streamDigest: archive1.streamDigest,
            routeCount: archive1.routes.length,
          },
          reexportArchive: {
            bytes: reexported.bytes.length,
            megabytes: Math.round((reexported.bytes.length / 1048576) * 100) / 100,
            manifestCounts: archive2.manifest.counts,
            streamCount: archive2.streamCount,
            totalSamples: archive2.totalSamples,
            totalLaps: archive2.totalLaps,
            streamDigest: archive2.streamDigest,
            routeCount: archive2.routes.length,
          },
          restored: {
            localStorageChars: restoredStored.rawChars,
            archivedWeeks: restoredStored.archivedWeeks,
            recordings: restoredStored.recordings,
            sliceArchivedWeeksJsonChars: restoredStored.sliceArchivedWeeksJsonChars,
            sliceRecordingsJsonChars: restoredStored.sliceRecordingsJsonChars,
            streamCount: restoredDb.streamCount,
            totalSamples: restoredDb.totalSamples,
            totalLaps: restoredDb.totalLaps,
            streamDigest: restoredDb.streamDigest,
            routeCount: restoredDb.routeCount,
            stagingCount: restoredDb.stagingCount,
          },
          previewText,
          outcomeText,
        };
      } finally {
        await freshContext.close().catch(() => {});
      }
    } finally {
      await roundtripContext.close().catch(() => {});
      roundtripContext = null;
      page = null;
    }
    report.storage['10y-500fit'] = {
      fixture: stats500,
      browser: migration.report,
    };
  }

  // ── 1c. 15y/750-FIT larger stress storage ────────────────────────────────
  console.log('\n[3] 15y/750-FIT stress split storage');
  {
    const raw750 = await buildLargeState({ years: 15, fitCount: 750 });
    const state750 = stripSeedRecipe(raw750);
    const token750 = 'tok_m1bench_15_750';
    const slices750 = splitStateSlices(state750);
    const compact750 = buildCompactSnapshot(state750, { token: token750 });
    const stats750 = fixtureStats(state750, compact750, slices750);
    const archKey = Object.keys(state750.weeks).find((k) => k.startsWith('arch:perf'));
    const expectations750 = { archSample: { key: archKey } };
    // Attempt real legacy localStorage seeding first: if the fixture exceeds the
    // Chromium quota, that itself demonstrates the pre-split ceiling, and the
    // compact-snapshot + slice representation is booted as the post-migration form.
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
      timezoneId: TIMEZONE, colorScheme: 'dark', acceptDownloads: true, reducedMotion: 'reduce',
    });
    let legacyQuotaError = null;
    try {
      await context.addInitScript(pinClock, PERF_CLOCK_MS);
      const page = await context.newPage();
      await page.goto(`${base}__seed`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const seedResult = await page.evaluate(async ({ key, stateJson, compact, tokenValue, slicesPayload }) => {
        let legacyError = null;
        let legacyChars = 0;
        try {
          localStorage.setItem(key, stateJson);
          legacyChars = localStorage.getItem(key)?.length || 0;
        } catch (error) {
          legacyError = error?.name || error?.message || 'quota';
        }
        localStorage.clear();
        const split = await import('/js/state/split-storage.js');
        const written = await split.writeTokenSlices(tokenValue, slicesPayload);
        if (!written?.ok) throw new Error('compact slice seeding failed');
        localStorage.setItem(key, compact);
        return { legacyError, legacyChars, storedChars: localStorage.getItem(key)?.length || 0 };
      }, {
        key: STORAGE_KEY, stateJson: JSON.stringify(state750), compact: JSON.stringify(compact750),
        tokenValue: token750,
        slicesPayload: { archivedWeeks: slices750.archivedWeeks, recordings: slices750.recordings },
      });
      legacyQuotaError = seedResult.legacyError;
      const bootStart = performance.now();
      await page.goto(`${base}#/settings/data`, { waitUntil: 'load', timeout: 60000 });
      await waitForApp(page);
      await page.waitForSelector('.s-row[data-action="export-data"]', { timeout: 30000 });
      await waitForSplitMarker(page, 60000);
      const bootMs = Math.round(performance.now() - bootStart);
      const stored = await readStorageReport(page, expectations750);
      const reloadStart = performance.now();
      await page.reload({ waitUntil: 'load', timeout: 60000 });
      await waitForApp(page);
      const reloadMs = Math.round(performance.now() - reloadStart);
      const reloaded = await readStorageReport(page, expectations750);
      ok(stored.marker === 1 && stored.loadedOk && stored.rawChars < 100000
        && !stored.rootHasArchivedWeeks && !stored.rootHasRecordings,
      '15y/750-FIT stress state boots from compact snapshot with tiny localStorage',
      `${stats750.stateChars} full -> ${stored.rawChars} compact chars`);
      ok(stored.archivedWeeks === stats750.archivedWeeks,
        '15y/750-FIT hydrates all archived weeks from slices', `${stored.archivedWeeks}/${stats750.archivedWeeks}`);
      ok(stored.recordings === stats750.recordings && reloaded.recordings === stats750.recordings
        && reloaded.archivedWeeks === stats750.archivedWeeks,
      '15y/750-FIT reload parity keeps all archived weeks and recordings');
      report.storage['15y-750fit'] = {
        fixture: stats750,
        browser: {
          legacySeedQuotaError: legacyQuotaError,
          bootMs, reloadMs,
          beforeStateChars: stats750.stateChars,
          afterLocalStorageChars: stored.rawChars,
          sliceArchivedWeeksJsonChars: stored.sliceArchivedWeeksJsonChars,
          sliceRecordingsJsonChars: stored.sliceRecordingsJsonChars,
          sliceTotalJsonChars: stored.sliceTotalJsonChars,
          hydratedArchivedWeeks: stored.archivedWeeks,
          hydratedRecordings: stored.recordings,
          reloadParity: reloaded.archivedWeeks === stored.archivedWeeks
            && reloaded.recordings === stored.recordings,
        },
      };
    } finally {
      await context.close().catch(() => {});
    }
  }

  // ── 2. Oversized legacy v4 JSON UI import ────────────────────────────────
  console.log('\n[4] Oversized legacy v4 UI import');
  {
    const legacyState = buildSyntheticAthleteState({ theme: 'dark' });
    legacyState.settings.name = 'Legacy Oversized Athlete';
    const legacyStreamIds = Array.from({ length: 320 }, (_, index) => `fit_${(0x100000 + index).toString(16).padStart(16, '0')}`);
    legacyState.activityRecordings = Object.fromEntries(legacyStreamIds.map((id, index) => [id, {
      id,
      title: `Legacy Run ${index + 1}`,
      originalTitle: `Legacy Run ${index + 1}`,
      activityType: 'running',
      localDate: '2024-01-01',
      startTs: 1704088800000 + index * 60000,
      endTs: 1704090600000 + index * 60000,
      source: 'fit',
      attachmentKind: 'standalone',
    }]));
    legacyState.activityTitles = {};
    const legacyPath = path.join(scratch, 'legacy-oversized.json');
    const file = await writeOversizedLegacyFile(legacyPath, legacyState, { streamIds: legacyStreamIds });
    ok(file.bytes > OVERSIZED_MIN_BYTES,
      'generated legacy v4 file exceeds the old 60 MB refusal threshold',
      `${(file.bytes / 1048576).toFixed(2)} MB / ${file.totalSamples} samples`);
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
      timezoneId: TIMEZONE, colorScheme: 'dark', acceptDownloads: true, reducedMotion: 'reduce',
    });
    try {
      await context.addInitScript(pinClock, PERF_CLOCK_MS);
      const local = buildSyntheticAthleteState({ theme: 'dark' });
      local.settings.name = 'Oversized Recipient';
      const page = await context.newPage();
      await page.goto(`${base}__seed`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.evaluate(({ key, json }) => localStorage.setItem(key, json), { key: STORAGE_KEY, json: JSON.stringify(local) });
      await page.goto(`${base}#/settings/data`, { waitUntil: 'load', timeout: 60000 });
      await waitForApp(page);
      await page.waitForSelector('.s-row[data-action="import-data"]', { timeout: 30000 });
      await waitForSplitMarker(page, 30000);
      const previewStart = performance.now();
      await page.setInputFiles('#settingsImportFile', legacyPath);
      await page.waitForSelector('#importSheet.active', { timeout: 240000 });
      const previewMs = Math.round(performance.now() - previewStart);
      const previewText = truncate(await page.locator('#importSheet').innerText(), 700);
      ok(/Large legacy backup read in bounded sections/i.test(previewText),
        'oversized legacy preview explains the bounded streaming read');
      await page.click('[data-imp-mode="replace"]');
      await page.fill('#importConfirmInput', 'REPLACE');
      const restoreStart = performance.now();
      await page.click('#importSheetPrimary');
      await page.waitForSelector('#importResultSummary', { timeout: 300000 });
      const restoreMs = Math.round(performance.now() - restoreStart);
      const outcomeText = truncate(await page.locator('#importSheet').innerText(), 900);
      ok(/Import complete/i.test(outcomeText) && !/failed|could not be restored|could not be saved/i.test(outcomeText),
        'oversized legacy UI import completes without refusal');
      ok(/320 activity sensor streams restored/i.test(outcomeText),
        'oversized legacy import reports all staged streams restored');
      if (await page.locator('#importReloadBtn').count()) {
        await page.click('#importReloadBtn');
        await page.waitForLoadState('load', { timeout: 120000 });
      } else {
        await page.reload({ waitUntil: 'load', timeout: 120000 });
      }
      await waitForApp(page, 120000);
      await page.waitForSelector('.s-row[data-action="export-data"]', { timeout: 30000 });
      const stored = await readStorageReport(page, {});
      const db = await readDbSummary(page, {});
      ok(stored.summary?.settingsName === 'Legacy Oversized Athlete',
        'oversized legacy import restores the state after reload', stored.summary?.settingsName);
      ok(db.streamCount === file.streamCount && db.totalSamples === file.totalSamples,
        'oversized legacy import streams all samples into IndexedDB',
        `${db.streamCount}/${file.streamCount} streams · ${db.totalSamples}/${file.totalSamples} samples`);
      ok(db.stagingCount === 0, 'oversized legacy import clears staging after success');
      report.oversizedLegacy = {
        fileBytes: file.bytes,
        fileMB: Math.round((file.bytes / 1048576) * 100) / 100,
        oldRefusalThresholdMB: 60,
        streamCount: file.streamCount,
        samples: file.totalSamples,
        timing: { previewMs, restoreMs },
        previewText,
        outcomeText,
        restored: {
          settingsName: stored.summary?.settingsName,
          localStorageChars: stored.rawChars,
          streams: db.streamCount,
          samples: db.totalSamples,
          stagingCount: db.stagingCount,
        },
      };
    } finally {
      await context.close().catch(() => {});
    }
  }
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
  console.error(error);
} finally {
  report.failures = [...failures];
  report.finishedAt = new Date().toISOString();
  try {
    await writeFile(EVIDENCE, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`\nWrote ${path.relative(ROOT, EVIDENCE)}`);
  } catch (error) {
    console.error('Could not write evidence:', error);
  }
  if (browser) await browser.close().catch(() => {});
  server.close();
  await rm(scratch, { recursive: true, force: true }).catch(() => {});
}

if (failures.length) {
  console.error(`\nm1-benchmark: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nm1-benchmark: PASS');
