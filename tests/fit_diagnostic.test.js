// =============================================================================
// REAL-FILE FIT DIAGNOSTIC (local-only privacy-safe coverage command)
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  requiredFitFixtures, corruptFitBuffer, FitBuilder, SPORT, SUB_SPORT, ms,
} from '../scripts/lib/fit-fixture.mjs';
import { diagnoseFitBytes, formatFitDiagnostic } from '../scripts/lib/fit-diagnostic.mjs';
import { importFitBytes } from '../js/fit/fit-engine.js';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'scripts/diagnose-fit.mjs');
const fx = requiredFitFixtures();

const PRIVACY_CASES = [
  ['f45', '44025501', 'F45 Hollywood'],
  ['running', '44025506', 'Morning run'],
  ['cycling', '44025508', 'Hill ride'],
  ['strengthSets', '44025505', 'Upper strength'],
  ['developerFields', '44025517', 'Developer field workout'],
];

test('diagnostic reports privacy-safe coverage for real FIT fixtures without identifiers, coordinates or titles', async () => {
  for (const [key, serial, title] of PRIVACY_CASES) {
    const fixture = fx[key];
    const report = await diagnoseFitBytes(fixture.buffer);
    assert.equal(report.ok, true, `${key} diagnostic succeeds`);
    assert.equal(report.file.bytes, fixture.buffer.byteLength);
    assert.equal(report.sport.activityType, fixture.expected.activityType || report.sport.activityType);
    assert.ok(Array.isArray(report.messages.supported) && report.messages.supported.some((message) => message.name === 'records'));
    assert.ok(Array.isArray(report.messages.unsupported));
    assert.equal(typeof report.metrics, 'object');
    assert.ok(report.charts.fields.length > 0, `${key} has chart coverage`);
    assert.equal(report.render.modelBuilt, true);
    assert.equal(report.render.recordingInfoRendered, true);
    assert.ok(Array.isArray(report.losses));
    const json = JSON.stringify(report);
    assert.equal(json.includes(serial), false, `${key} serial must never be printed`);
    assert.equal(json.includes(fixture.name), false, `${key} file name must never be printed`);
    assert.equal(json.includes(title), false, `${key} title must never be printed`);
    assert.equal(json.includes('serial_number'), false);
    assert.equal(json.includes('position_lat'), false, 'raw coordinate field names/values are not emitted');
    const built = await importFitBytes(fixture.buffer);
    for (const sample of (built.stream.samples || []).slice(0, 3)) {
      if (sample.lat != null) assert.equal(json.includes(String(sample.lat)), false, 'latitude value must never be printed');
      if (sample.lng != null) assert.equal(json.includes(String(sample.lng)), false, 'longitude value must never be printed');
    }
    const text = formatFitDiagnostic(report);
    assert.equal(text.includes(serial), false);
    assert.equal(text.includes(title), false);
    assert.equal(text.includes(fixture.name), false);
  }
});

test('diagnostic coverage explains sport, messages, samples, charts, zones/TE, pauses and parity for F45', async () => {
  const report = await diagnoseFitBytes(fx.f45.buffer);
  assert.equal(report.ok, true);
  assert.equal(report.sport.recordedSport, 'training');
  assert.equal(report.sport.recordedSubSport, 70);
  assert.equal(report.sport.activityType, 'hiit');
  assert.equal(report.metrics.duration, true);
  assert.equal(report.metrics.calories, true);
  assert.deepEqual(report.metrics.heartRate, { avg: true, max: true, min: true });
  assert.deepEqual(report.metrics.trainingEffect, { aerobic: true, anaerobic: true });
  assert.equal(report.metrics.laps, 5);
  assert.equal(report.metrics.workoutSteps, 4);
  assert.equal(report.samples.parsedRecords, 356);
  assert.equal(report.samples.persistedSamples, 356);
  assert.equal(report.samples.persistedHrSamples, 343);
  assert.equal(report.samples.parsedChannelRecords.hr, 343);
  assert.equal(report.samples.persistedChannels.includes('hr'), true);
  assert.equal(report.charts.fields.find((row) => row.field === 'hr').points, 343);
  assert.equal(report.charts.fields.find((row) => row.field === 'hr').gaps, 3);
  assert.equal(report.charts.renderedChart, true);
  assert.equal(report.hrZonesAndTe.zonesPresent, true);
  assert.equal(report.hrZonesAndTe.zoneCount, 5);
  assert.equal(report.hrZonesAndTe.zoneSource, 'fit-session');
  assert.equal(report.hrZonesAndTe.aerobicTrainingEffect, true);
  assert.equal(report.hrZonesAndTe.anaerobicTrainingEffect, true);
  assert.equal(report.pausesAndIntervals.workoutSteps, 4);
  assert.equal(report.pausesAndIntervals.laps, 5);
  assert.equal(report.render.primaryMetrics, 4);
  assert.equal(report.render.hrChart, true);
  assert.equal(report.render.hrZonesRendered, true);
  assert.equal(report.render.trainingEffectRendered, true);
  assert.equal(report.render.lapsRendered, true);
  assert.equal(report.render.recordingInfoRendered, true);
  assert.deepEqual(report.losses, [], 'no supported data is lost between parse, persist and render');
  const text = formatFitDiagnostic(report);
  assert.match(text, /OPENHYBRID FIT DIAGNOSTIC \(local only/);
  assert.match(text, /Supported messages:/);
  assert.match(text, /Unsupported\/uninterpreted messages:/);
  assert.match(text, /Charts: hr 343\/343 \(3 gaps\)/);
  assert.match(text, /Data lost between parse → persist → render: none detected/);
});

test('diagnostic detects unsupported messages and reports corrupt files without leaking input details', async () => {
  const start = ms('2026-12-01T06:00:00Z');
  const b = new FitBuilder();
  b.fileId({ type: 4, manufacturer: 1, product: 3121, serialNumber: 770011, timeCreated: start - 60000, productName: 'private-title-770011' });
  b.deviceInfo({ deviceIndex: 0, deviceType: 1, manufacturer: 1, serialNumber: 770011, product: 3121, softwareVersion: 1, productName: 'private-title-770011' });
  b.sport({ sport: SPORT.training, subSport: SUB_SPORT.hiit });
  b.record({ timestamp: start + 1000, hr: 120 });
  b.add(55, [{ num: 253, type: 'date_time', size: 4 }], { 253: start + 1000 });
  b.session({ startTime: start, sport: SPORT.training, subSport: SUB_SPORT.hiit, totalElapsedTime: 60, totalTimerTime: 60, timestamp: start + 60000 });
  const report = await diagnoseFitBytes(b.build());
  assert.equal(report.ok, true);
  assert.ok(report.messages.unsupported.some((message) => message.name === 'monitors'), 'monitoring message is reported as unsupported');
  const json = JSON.stringify(report);
  assert.equal(json.includes('770011'), false);
  assert.equal(json.includes('private-title'), false);

  const corrupt = await diagnoseFitBytes(corruptFitBuffer());
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.stage, 'parse');
  const corruptJson = JSON.stringify(corrupt);
  assert.equal(corruptJson.includes('corruptFitBuffer'), false);
  assert.equal(corruptJson.includes('file.fit'), false);
});

test('local CLI accepts a real FIT file path, is privacy-safe and never prints the path/name/serial/title', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'oh-fit-diag-'));
  try {
    const filePath = path.join(dir, 'private-44025501-F45 Hollywood.fit');
    await writeFile(filePath, Buffer.from(fx.f45.buffer));
    const { stdout } = await execFileAsync(process.execPath, [CLI, filePath, '--json'], { cwd: ROOT });
    assert.equal(stdout.includes(dir), false, 'temp directory path is not printed');
    assert.equal(stdout.includes('private-44025501'), false, 'file name is not printed');
    assert.equal(stdout.includes('44025501'), false, 'serial is not printed');
    assert.equal(stdout.includes('F45 Hollywood'), false, 'title is not printed');
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.sport.activityType, 'hiit');
    assert.equal(parsed.charts.renderedChart, true);
    const textRun = await execFileAsync(process.execPath, [CLI, filePath], { cwd: ROOT });
    assert.equal(textRun.stdout.includes('44025501'), false);
    assert.equal(textRun.stdout.includes('F45 Hollywood'), false);
    assert.match(textRun.stdout, /Data lost between parse → persist → render: none detected/);

    const corruptPath = path.join(dir, 'private-44025501-corrupt.fit');
    await writeFile(corruptPath, Buffer.from(corruptFitBuffer()));
    let failure = null;
    try {
      await execFileAsync(process.execPath, [CLI, corruptPath, '--json'], { cwd: ROOT });
    } catch (error) {
      failure = error;
    }
    assert.ok(failure, 'corrupt file exits non-zero');
    assert.equal(failure.stdout.includes(corruptPath), false);
    assert.equal(failure.stdout.includes('44025501'), false);
    assert.equal(failure.stdout.includes('private-44025501'), false);
    assert.equal(JSON.parse(failure.stdout).ok, false);

    let missing = null;
    try {
      await execFileAsync(process.execPath, [CLI, path.join(dir, 'does-not-exist-44025501.fit')], { cwd: ROOT });
    } catch (error) {
      missing = error;
    }
    assert.ok(missing, 'missing file exits non-zero');
    assert.equal(missing.stderr.includes('does-not-exist'), false);
    assert.equal(missing.stderr.includes(dir), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
