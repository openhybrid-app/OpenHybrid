// Measured performance baselines for the v1 readiness review.
// Real Chromium on the staged allowlisted web root, local HTTP server, fictional
// datasets up to 10 years and 500 FIT activities/streams. No invented numbers:
// every value is measured in this run and the condition/machine is recorded.
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir, totalmem, cpus, platform, release, arch } from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from '../../../../scripts/browser-runtime.mjs';
import { stageWebRoot } from '../../../../scripts/stage-web-root.mjs';
import { baseState, STORAGE_KEY, TIMEZONE, BASE_CLOCK_MS } from './review-fixtures.mjs';
import {
  buildLargeState, stripSeedRecipe, fitTemplate, PERF_CLOCK_MS, PERF_TODAY,
} from './performance-fixtures.mjs';
import { requiredFitFixtures } from '../../../../scripts/lib/fit-fixture.mjs';
import { importFitBytes } from '../../../../js/fit/fit-engine.js';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '../../../..');
const EVIDENCE = path.join(ROOT, 'docs/design/v1-readiness/evidence/performance.json');
await mkdir(path.dirname(EVIDENCE), { recursive: true });

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const stageDir = await mkdtemp(path.join(tmpdir(), 'openhybrid-v1-perf-'));
const WEB_ROOT = stageWebRoot(stageDir);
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
    const file = path.resolve(WEB_ROOT, rel);
    if (!file.startsWith(`${WEB_ROOT}${path.sep}`) && file !== path.join(WEB_ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}/`;

function cpuBrand() {
  try {
    if (platform() === 'darwin') return execFileSync('sysctl', ['-n', 'machdep.cpu.brand_string'], { encoding: 'utf8' }).trim();
    return cpus()[0]?.model || 'unknown';
  } catch { return cpus()[0]?.model || 'unknown'; }
}

const runtime = await resolveChromium();
if (!runtime) { console.error('performance audit: Chromium unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--enable-precise-memory-info'] });

const report = {
  reviewedAt: new Date().toISOString(),
  baseline: 'merged main d58d3463 (0.21.0)',
  conditions: {
    machine: {
      platform: platform(), release: release(), arch: arch(),
      cpu: cpuBrand(), logicalCpus: cpus().length,
      totalMemoryBytes: totalmem(),
    },
    node: process.version,
    chromium: await browser.version(),
    playwrightHeadless: true,
    origin: 'local Node HTTP server on 127.0.0.1 serving scripts/stage-web-root.mjs allowlist',
    externalNetwork: 'blocked by browser-check route guard (createBrowserContext)',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    timezone: TIMEZONE,
    pinnedClock: new Date(BASE_CLOCK_MS).toISOString(),
    reducedMotion: 'reduce',
    coldLoadMethod: 'fresh isolated browser context per trial; localStorage seeded on same-origin /__seed page before navigating to the app; time from navigation start until Home Today card and app API are ready',
    backupMethod: 'Settings → Data & backup export download; restore via Settings → Data & backup merge into a fresh 4-week recipient state',
    note: 'Wall-clock timings are machine-specific; compare only on the same machine and conditions. Medians of three trials are reported where applicable.',
  },
  datasets: {},
  medians: {},
  backups: {},
  fitParse: {},
  observations: [],
  failures: [],
};
const check = (ok, name, detail = '') => {
  report.failures.push({ ok: !!ok, name, detail: String(detail) });
};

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

function median(values) {
  const sorted = [...values].filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 100) / 100;
}

async function seedContext(context, { stateJson, seedRecipe = null }) {
  const page = await context.newPage();
  await page.goto(`${ORIGIN}__seed`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const seedStart = performance.now();
  const seedResult = await page.evaluate(async ({ key, json, recipe }) => {
    localStorage.setItem(key, json);
    let streamsWritten = 0;
    if (recipe && recipe.items?.length) {
      const db = await import('/js/db.js');
      const base = recipe.baseStream;
      const streams = recipe.items.map((item) => {
        const clone = structuredClone(base);
        clone.id = item.id;
        clone.recordingId = item.id;
        const delta = item.startTs - item.baseStartTs;
        clone.samples = (clone.samples || []).map((sample) => ({ ...sample, timestamp: sample.timestamp + delta }));
        if (clone.routeCoordinates?.length) clone.routeCoordinates = clone.routeCoordinates.map((point) => [...point]);
        return clone;
      });
      const result = await db.putActivityStreams(streams);
      streamsWritten = result?.written || 0;
      if (!result?.ok) throw new Error('stream seeding failed');
    }
    return { stateChars: localStorage.getItem(key)?.length || 0, streamsWritten };
  }, { key: STORAGE_KEY, json: stateJson, recipe: seedRecipe });
  return { page, seedMs: Math.round(performance.now() - seedStart), ...seedResult };
}

async function measureCold(context, page, { clockMs, withAllRange = false } = {}) {
  await context.addInitScript(pinClock, clockMs);
  const t0 = performance.now();
  await page.goto(ORIGIN, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function'
    && !!document.getElementById('homeTodayCard')
    && !!document.querySelector('#view-home.active'), null, { timeout: 60000 });
  const bootMs = Math.round(performance.now() - t0);
  await page.waitForTimeout(150);
  const afterBoot = await page.evaluate((key) => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = Object.fromEntries(performance.getEntriesByType('paint').map((entry) => [entry.name, Math.round(entry.startTime)]));
    const memory = performance.memory ? {
      usedJSHeapMB: Math.round((performance.memory.usedJSHeapSize / 1048576) * 10) / 10,
      totalJSHeapMB: Math.round((performance.memory.totalJSHeapSize / 1048576) * 10) / 10,
      limitMB: Math.round((performance.memory.jsHeapSizeLimit / 1048576) * 10) / 10,
    } : null;
    const stored = localStorage.getItem(key) || '';
    return {
      navigation: nav ? {
        domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
        loadEventMs: Math.round(nav.loadEventEnd),
        transferSize: nav.transferSize,
      } : null,
      firstPaintMs: paints['first-paint'] ?? null,
      firstContentfulPaintMs: paints['first-contentful-paint'] ?? null,
      domNodes: document.getElementsByTagName('*').length,
      storedStateChars: stored.length,
      storedStateBytesApprox: stored.length * 2,
      memory,
      homeText: document.getElementById('homeTodayCard')?.innerText?.replace(/\s+/g, ' ').slice(0, 90) || '',
    };
  }, STORAGE_KEY);
  await dismissCelebrations(page);
  await page.waitForTimeout(120);

  // Progress hub.
  const progressStart = performance.now();
  await page.locator('.bottom-nav .nav-item[data-target="analytics"]').first().click();
  await page.waitForSelector('#analytics-hub.active .pg2-overview, #analytics-hub.active .pg-band', { timeout: 30000 });
  const progressOpenMs = Math.round(performance.now() - progressStart);
  const progress = await page.evaluate(() => ({
    domNodes: document.getElementsByTagName('*').length,
    bands: document.querySelectorAll('#analytics-hub [data-band]').length,
    textLength: document.getElementById('analytics-hub')?.innerText?.length || 0,
  }));
  let progressAllRangeMs = null;
  if (withAllRange) {
    const start = performance.now();
    const all = page.locator('#analytics-hub [data-pg-range="all"]').first();
    if (await all.count()) {
      await all.click();
      await page.waitForFunction(() => document.querySelector('#analytics-hub [data-pg-range][aria-pressed="true"]')?.getAttribute('data-pg-range') === 'all', null, { timeout: 30000 });
      progressAllRangeMs = Math.round(performance.now() - start);
      await page.waitForTimeout(150);
    }
  }
  await page.locator('.bottom-nav .nav-item[data-target="home"]').first().click();
  await page.waitForSelector('#view-home.active', { timeout: 15000 });
  await dismissCelebrations(page);
  await page.waitForTimeout(100);
  // History list.
  const historyStart = performance.now();
  await page.locator('#homeQuickActions [data-action="open-activities"]').first().click();
  await page.waitForSelector('#activitiesScreen', { state: 'visible', timeout: 30000 });
  await page.waitForSelector('.activity-history-row', { timeout: 30000 });
  const historyOpenMs = Math.round(performance.now() - historyStart);
  const history = await page.evaluate(() => ({
    rows: document.querySelectorAll('.activity-history-row').length,
    domNodes: document.getElementsByTagName('*').length,
    scrollHeight: document.getElementById('view-analytics')?.scrollHeight || document.documentElement.scrollHeight,
    countText: document.querySelector('#activitiesContent')?.innerText?.match(/\d[\d,]* activit/)?.[0] || '',
  }));
  // Detail open for the first row.
  const detailStart = performance.now();
  await page.locator('.activity-history-row').first().click();
  await page.waitForSelector('.recap-title', { timeout: 30000 });
  const detailOpenMs = Math.round(performance.now() - detailStart);
  const detail = await page.evaluate(() => ({
    title: document.querySelector('.recap-title')?.textContent?.trim() || '',
    domNodes: document.getElementsByTagName('*').length,
    textLength: document.getElementById('activitiesContent')?.innerText?.length || 0,
  }));
  return {
    bootMs, ...afterBoot, progressOpenMs, progressAllRangeMs, progress,
    historyOpenMs, history, detailOpenMs, detail,
  };
}

async function measureBackup(context, { seedRecipe = null, stateJson = null } = {}) {
  let seed = null;
  if (stateJson) {
    seed = await seedContext(context, { stateJson, seedRecipe });
  }
  const page = seed?.page || await context.newPage();
  await context.addInitScript(pinClock, PERF_CLOCK_MS);
  if (!stateJson) {
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && document.getElementById('homeTodayCard'), null, { timeout: 60000 });
  } else {
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && document.getElementById('homeTodayCard'), null, { timeout: 60000 });
  }
  await dismissCelebrations(page);
  await page.goto(`${ORIGIN}#/settings/data`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-action="import-data"]', { timeout: 20000 });
  await page.waitForTimeout(200);
  await page.evaluate(() => { window.showSaveFilePicker = undefined; });
  const exportStart = performance.now();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    page.locator('.s-row[data-action="export-data"]').click(),
  ]);
  const filePath = await download.path();
  const bytes = await readFile(filePath);
  const exportMs = Math.round(performance.now() - exportStart);
  let envelope = null;
  try {
    const parsed = JSON.parse(bytes.toString('utf8'));
    envelope = {
      format: parsed.format, version: parsed.version, schemaVersion: parsed.schemaVersion,
      streams: Array.isArray(parsed.activityStreams) ? parsed.activityStreams.length : 0,
      streamSamples: Array.isArray(parsed.activityStreams)
        ? parsed.activityStreams.reduce((sum, stream) => sum + (stream.samples?.length || 0), 0) : 0,
      weeks: Object.keys(parsed.state?.weeks || {}).length,
    };
  } catch (error) {
    envelope = { parseError: error instanceof Error ? error.message : String(error) };
  }
  return { exportMs, bytes: bytes.length, envelope, buffer: bytes };
}

async function measureRestore(backupBuffer, { name }) {
  const context = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    timezoneId: TIMEZONE, colorScheme: 'dark', acceptDownloads: true, reducedMotion: 'reduce',
  });
  try {
    const recipient = baseState({ theme: 'dark' });
    recipient.settings.name = `${name} Recipient`;
    const { page } = await seedContext(context, { stateJson: JSON.stringify(recipient) });
    await context.addInitScript(pinClock, PERF_CLOCK_MS);
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && document.getElementById('homeTodayCard'), null, { timeout: 60000 });
    await dismissCelebrations(page);
    await page.goto(`${ORIGIN}#/settings/data`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-action="import-data"]', { timeout: 20000 });
    await page.waitForTimeout(200);
    const restoreDir = await mkdtemp(path.join(tmpdir(), 'openhybrid-v1-restore-'));
    const backupPath = path.join(restoreDir, 'perf-backup.json');
    await writeFile(backupPath, backupBuffer);
    try {
      const previewStart = performance.now();
      await page.setInputFiles('#settingsImportFile', backupPath);
      let opened = false;
      let refusal = '';
      for (let attempt = 0; attempt < 900; attempt += 1) {
        const state = await page.evaluate(() => ({
          sheet: !!document.querySelector('#importSheet.active'),
          toast: document.getElementById('sysToast')?.innerText?.trim() || '',
        }));
        if (state.sheet) { opened = true; break; }
        if (state.toast && /limit|MB|newer|could not|not an openHybrid|reserved/i.test(state.toast)) { refusal = state.toast; break; }
        await page.waitForTimeout(100);
      }
      const previewMs = Math.round(performance.now() - previewStart);
      if (!opened) {
        return {
          accepted: false, previewMs, restoreMs: null, streams: null,
          outcome: refusal || 'No preview appeared before timeout', error: refusal || 'preview-timeout',
        };
      }
      const start = performance.now();
      await page.locator('#importSheetPrimary').click();
      await page.waitForSelector('#importResultSummary', { timeout: 180000 });
      const restoreMs = Math.round(performance.now() - start);
      const outcome = await page.evaluate(() => document.getElementById('importSheet')?.innerText?.replace(/\s+/g, ' ').slice(0, 220) || '');
      const streams = await page.evaluate(async () => {
        const db = await import('/js/db.js');
        return (await db.getAllActivityStreams()).length;
      });
      return { accepted: true, previewMs, restoreMs, outcome, streams };
    } finally {
      await rm(restoreDir, { recursive: true, force: true }).catch(() => {});
    }
  } finally {
    await context.close();
  }
}

try {
  // Build datasets once.
  const small = baseState({ theme: 'dark' });
  small.schemaVersion = 21;
  const fiveYear = await buildLargeState({ years: 5, fitCount: 0 });
  const tenYear = await buildLargeState({ years: 10, fitCount: 0 });
  const tenYearFit = await buildLargeState({ years: 10, fitCount: 500 });
  const recipe = tenYearFit.__fitStreamSeed;
  const datasetSpecs = [
    { id: 'small-4w', state: small, seedRecipe: null, clockMs: BASE_CLOCK_MS, backup: true },
    { id: '5y-strength', state: fiveYear, seedRecipe: null, clockMs: PERF_CLOCK_MS, backup: true },
    { id: '10y-strength', state: tenYear, seedRecipe: null, clockMs: PERF_CLOCK_MS, backup: true },
    { id: '10y-500fit', state: tenYearFit, seedRecipe: recipe, clockMs: PERF_CLOCK_MS, backup: true },
  ];

  for (const spec of datasetSpecs) {
    const stripped = stripSeedRecipe(spec.state);
    const stateJson = JSON.stringify(stripped);
    const meta = {
      years: spec.id === 'small-4w' ? 0.08 : spec.id.startsWith('5y') ? 5 : 10,
      fitActivities: spec.id === '10y-500fit' ? 500 : 0,
      weeks: Object.keys(stripped.weeks || {}).length,
      strengthSets: Object.values(stripped.weeks || {}).reduce((sum, week) => {
        let total = 0;
        for (const day of Object.keys(week.lifts || {})) {
          for (const sets of Object.values(week.lifts[day] || {})) if (Array.isArray(sets)) total += sets.filter((set) => set?.c === true).length;
        }
        return sum + total;
      }, 0),
      bodyWeightLog: stripped.bodyWeightLog?.length || 0,
      stateChars: stateJson.length,
      stateMB: Math.round((Buffer.byteLength(stateJson) / 1048576) * 100) / 100,
      streamSamples: spec.id === '10y-500fit'
        ? (recipe?.items?.length || 0) * (recipe?.baseStream?.samples?.length || 0) : 0,
    };
    report.datasets[spec.id] = meta;
    console.log(`Dataset ${spec.id}: ${meta.stateMB} MB state, ${meta.weeks} weeks, ${meta.strengthSets} sets, ${meta.fitActivities} FIT`);

    const trials = [];
    for (let trial = 1; trial <= 3; trial += 1) {
      const context = await createBrowserContext(browser, {
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
        timezoneId: TIMEZONE, colorScheme: 'dark', reducedMotion: 'reduce',
      });
      try {
        const seed = await seedContext(context, { stateJson, seedRecipe: spec.seedRecipe });
        const result = await measureCold(context, seed.page, { clockMs: spec.clockMs, withAllRange: trial === 1 });
        trials.push({
          trial,
          seedMs: seed.seedMs,
          streamsWritten: seed.streamsWritten,
          ...result,
        });
        console.log(`  trial ${trial}: boot ${result.bootMs}ms, progress ${result.progressOpenMs}ms, history ${result.historyOpenMs}ms (${result.history.rows} rows), detail ${result.detailOpenMs}ms`);
      } catch (error) {
        report.failures.push({ ok: false, name: `${spec.id} trial ${trial}`, detail: error instanceof Error ? error.message : String(error) });
      } finally {
        await context.close();
      }
    }
    report.datasets[spec.id].trials = trials;
    const successful = trials.filter((trial) => trial.bootMs);
    report.medians[spec.id] = {
      bootMs: median(successful.map((trial) => trial.bootMs)),
      progressOpenMs: median(successful.map((trial) => trial.progressOpenMs)),
      historyOpenMs: median(successful.map((trial) => trial.historyOpenMs)),
      detailOpenMs: median(successful.map((trial) => trial.detailOpenMs)),
      progressAllRangeMs: successful.find((trial) => trial.progressAllRangeMs != null)?.progressAllRangeMs ?? null,
      fcpMs: median(successful.map((trial) => trial.firstContentfulPaintMs)),
      domNodesHome: median(successful.map((trial) => trial.domNodes)),
      domNodesHistory: median(successful.map((trial) => trial.history.domNodes)),
      historyRows: successful[0]?.history.rows ?? 0,
      progressBands: successful[0]?.progress.bands ?? 0,
      storedStateChars: successful[0]?.storedStateChars ?? null,
      memoryMB: successful[0]?.memory?.usedJSHeapMB ?? null,
    };

    // Backup export + restore (once per dataset).
    if (spec.backup) {
      const context = await createBrowserContext(browser, {
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
        timezoneId: TIMEZONE, colorScheme: 'dark', acceptDownloads: true, reducedMotion: 'reduce',
      });
      try {
        const exported = await measureBackup(context, { stateJson, seedRecipe: spec.seedRecipe });
        const restore = await measureRestore(exported.buffer, { name: spec.id });
        report.backups[spec.id] = {
          exportMs: exported.exportMs,
          backupBytes: exported.bytes,
          backupMB: Math.round((exported.bytes / 1048576) * 100) / 100,
          envelope: exported.envelope,
          restoreAccepted: restore.accepted,
          previewMs: restore.previewMs,
          restoreMs: restore.restoreMs,
          restoredStreams: restore.streams,
          outcome: restore.outcome,
          error: restore.error || null,
        };
        if (!restore.accepted) {
          report.observations.push({
            name: `${spec.id}: own backup refused on restore`,
            detail: `Export produced a ${report.backups[spec.id].backupMB} MB complete backup (${exported.envelope.streams} streams, ${exported.envelope.streamSamples} samples). Importing it through Settings → Data & backup showed no preview; toast/refusal: "${restore.outcome}" (${restore.error || 'no preview'}).`,
          });
        }
        console.log(`  backup: export ${exported.exportMs}ms (${report.backups[spec.id].backupMB} MB), restore accepted=${restore.accepted}${restore.restoreMs != null ? ` ${restore.restoreMs}ms` : ''}, streams ${restore.streams}`);
      } catch (error) {
        report.failures.push({ ok: false, name: `${spec.id} backup/restore`, detail: error instanceof Error ? error.message : String(error) });
      } finally {
        await context.close();
      }
    }
  }

  // FIT parser microbenchmark in the same Node runtime (binary fixtures, synthetic).
  {
    const fx = requiredFitFixtures();
    const runs = [];
    const t0 = performance.now();
    for (let index = 0; index < 40; index += 1) {
      const fxKey = index % 2 === 0 ? 'running' : 'f45';
      const start = performance.now();
      const result = await importFitBytes(fx[fxKey].buffer, { fileName: fx[fxKey].name, nowMs: Date.parse('2026-12-19T10:00:00+11:00') });
      runs.push(performance.now() - start);
      if (!result.ok) throw new Error(`fixture ${fxKey} failed`);
    }
    const totalMs = performance.now() - t0;
    report.fitParse = {
      files: runs.length,
      fixtures: 'alternating running and f45 synthetic FIT binaries',
      totalMs: Math.round(totalMs),
      averageMs: Math.round((totalMs / runs.length) * 10) / 10,
      minMs: Math.round(Math.min(...runs) * 10) / 10,
      maxMs: Math.round(Math.max(...runs) * 10) / 10,
      note: 'Parse + engine build only (no IndexedDB write/render); Node runtime, warm process.',
    };
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(stageDir, { recursive: true, force: true }).catch(() => {});
}

report.finishedAt = new Date().toISOString();
await writeFile(EVIDENCE, `${JSON.stringify(report, null, 2)}\n`);
console.log('Performance medians:');
for (const [id, values] of Object.entries(report.medians)) console.log(id, JSON.stringify(values));
console.log('Backups:', JSON.stringify(report.backups, null, 2));
console.log('FIT parse:', report.fitParse);
console.log(`Performance audit complete; ${report.failures.length} failures.`);
if (report.failures.length) {
  console.error(JSON.stringify(report.failures, null, 2));
  process.exitCode = 1;
}
