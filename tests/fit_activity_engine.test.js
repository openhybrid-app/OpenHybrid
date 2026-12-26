// =============================================================================
// COMPREHENSIVE FIT ENGINE — real synthetic binary fixtures (v0.21)
// Covers the 25 required import scenarios from raw FIT bytes through canonical
// classification, metrics, time-series streams, deterministic identity and
// privacy. Fixtures are fabricated via scripts/lib/fit-fixture.mjs.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  requiredFitFixtures, corruptFitBuffer, truncatedFitBuffer, veryLargeFitBuffer, makeCustomFitFixture,
} from '../scripts/lib/fit-fixture.mjs';
import { importFitBytes, validateFitBytes, FIT_LIMITS, buildDisplaySeries } from '../js/fit/fit-engine.js';
import { classifyFitActivity, normalizeActivityType, activityTypeDefinition, activityTypeOptions } from '../js/activities/classification.js';

const fx = requiredFitFixtures();
const load = (key, meta = {}) => importFitBytes(fx[key].buffer, { fileName: fx[key].name, ...meta });
const localDateOf = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('01 F45/functional HIIT binary imports with zones, TE, laps, samples and title', async () => {
  const result = await load('f45');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.activityType, 'hiit');
  assert.equal(r.title, 'F45 Hollywood');
  assert.equal(r.durationSec, 1740);
  assert.equal(r.elapsedSec, 1800);
  assert.equal(r.avgHR, 146);
  assert.equal(r.maxHR, 177);
  assert.equal(r.aerobicTrainingEffect, 4.1);
  assert.equal(r.anaerobicTrainingEffect, 3.2);
  assert.equal(r.lapCount, 5);
  assert.equal(r.workoutStepCount, 4);
  assert.deepEqual(r.hrZones.zones.map((z) => z.seconds), [180, 300, 420, 540, 300]);
  assert.equal(r.hrZones.source, 'fit-session');
  assert.equal(r.localDate, '2026-12-15');
  assert.equal(r.timeZoneOffsetMinutes, 600);
  assert.equal(result.stream.samples.length, 356, 'three missing-record timestamps kept as a real gap');
  assert.equal(r.streamSummary.sampleCount, 356);
  assert.equal(r.streamSummary.hrSampleCount, 343, 'two HR-sensor dropout windows are absent, not zero');
  assert.equal(result.stream.samples.filter((sample) => sample.hr == null).length, 13, 'two HR-sensor dropout windows stay absent, never fabricated as zero');
  assert.equal(result.stream.workouts[0].name, 'F45 Hollywood');
  assert.equal(result.stream.workoutSteps[0].name, 'Warm-up');
  assert.equal(result.stream.laps.length, 5);
  // Realistic interval-based HR: repeated work peaks and recovery troughs
  // (never an ascending staircase) with measured range matching the session.
  const hrValues = result.stream.samples.map((sample) => sample.hr).filter((value) => value != null);
  assert.equal(Math.min(...hrValues), 92);
  assert.equal(Math.max(...hrValues), 177);
  const observedAvg = Math.round(hrValues.reduce((sum, value) => sum + value, 0) / hrValues.length);
  assert.ok(observedAvg >= 144 && observedAvg <= 148, `sample average ${observedAvg} is realistic`);
  const peaks = [];
  const valleys = [];
  for (let i = 1; i < result.stream.samples.length - 1; i += 1) {
    const prev = result.stream.samples[i - 1]?.hr;
    const value = result.stream.samples[i]?.hr;
    const next = result.stream.samples[i + 1]?.hr;
    if (prev == null || value == null || next == null) continue;
    if (value > prev && value >= next && value > 160) peaks.push(value);
    if (value < prev && value <= next && value < 140) valleys.push(value);
  }
  assert.ok(peaks.length >= 5, `expected repeated interval peaks, got ${peaks.join(',')}`);
  assert.ok(valleys.length >= 5, `expected repeated recoveries, got ${valleys.join(',')}`);
  assert.ok(Math.max(...peaks) - Math.min(...valleys) >= 35, 'work/recovery spread is meaningful');
  // The ascending-staircase artifact would have >90% increasing steps.
  let increasing = 0;
  for (let i = 1; i < hrValues.length; i += 1) if (hrValues[i] > hrValues[i - 1]) increasing += 1;
  assert.ok(increasing / hrValues.length < 0.65, 'HR series is not an artificial ascending staircase');
});

test('02 functional no-distance recording is functional, never promoted to a run', async () => {
  const result = await load('functionalNoDistance');
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'functional');
  assert.equal(result.recording.distanceM, null);
  assert.equal(result.recording.avgPaceSecPerKm, null);
  assert.ok(result.recording.warnings.some((w) => /No personal heart-rate zone/i.test(w)));
  assert.equal(result.stream.samples.length, 88, 'one short missing-record window');
  assert.equal(result.recording.streamSummary.hrSampleCount, 83, 'HR dropout window stays missing');
  assert.equal(result.recording.avgHR, 130);
  assert.equal(result.recording.maxHR, 154);
  const hr = result.stream.samples.map((sample) => sample.hr).filter((value) => value != null);
  const localPeaks = hr.filter((value, index) => index > 0 && index < hr.length - 1 && value > hr[index - 1] && value >= hr[index + 1] && value > 140);
  const localValleys = hr.filter((value, index) => index > 0 && index < hr.length - 1 && value < hr[index - 1] && value <= hr[index + 1] && value < 125);
  assert.ok(localPeaks.length >= 3, `functional circuit has repeated peaks (${localPeaks.join(',')})`);
  assert.ok(localValleys.length >= 3, `functional circuit has repeated recoveries (${localValleys.join(',')})`);
});

test('03 HIIT intervals keep lap repetitions and classify as HIIT', async () => {
  const result = await load('hiitIntervals');
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'hiit');
  assert.equal(result.recording.lapCount, 16);
  assert.equal(result.stream.laps.length, 16);
  assert.equal(result.stream.laps[0].repetitionNum, 1);
  assert.equal(result.stream.laps[1].repetitionNum, 1);
  assert.equal(result.stream.laps[2].repetitionNum, 2);
  assert.equal(result.recording.anaerobicTrainingEffect, 3.9);
});

test('04 strength FIT without set evidence stays strength, never invented lifts', async () => {
  const result = await load('strengthNoEvidence');
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'strength');
  assert.equal(result.recording.recordedSetCount, 0);
  assert.deepEqual(result.stream.sets, []);
  assert.equal(result.recording.durationSec, 1200);
  assert.equal(result.recording.elapsedSec, 1500);
});

test('05 recorded FIT set messages decode reps, kg weight, duration, rest and categories', async () => {
  const result = await load('strengthSets');
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'strength');
  assert.equal(result.recording.recordedSetCount, 3);
  const sets = result.stream.sets;
  assert.equal(sets.length, 3);
  assert.equal(sets[0].repetitions, 5);
  assert.equal(sets[0].weightKg, 80);
  assert.equal(sets[0].durationSec, 35);
  assert.equal(sets[0].setType, 'active');
  assert.equal(sets[0].category, 'bench_press');
  assert.equal(sets[1].setType, 'rest');
  assert.equal(sets[1].repetitions, 0);
  assert.equal(sets[2].repetitions, 8);
  assert.equal(sets[2].weightKg, 32.5);
  assert.equal(sets[2].category, 'curl');
  assert.equal(sets.every((set) => set.exerciseName === null), true, 'no exercise name is guessed from a category');
});

test('06 running FIT carries GPS, pace, ascent/descent, altitude range, power, cadence, temp and running mechanics', async () => {
  const result = await load('running');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.activityType, 'running');
  assert.equal(r.activityClass, 'run');
  assert.equal(r.distanceM, 6000);
  assert.equal(r.durationSec, 1800);
  assert.equal(r.movingSec, 1790);
  assert.equal(r.avgPaceSecPerKm, 300);
  assert.equal(r.avgSpeedMps, 3.333);
  assert.equal(r.maxSpeedMps, 3.8);
  assert.equal(r.avgHR, 145);
  assert.equal(r.maxHR, 162);
  assert.equal(r.aerobicTrainingEffect, 3.4);
  assert.equal(r.anaerobicTrainingEffect, 0.8);
  assert.equal(r.avgCadence, 168, '84 strides/min becomes 168 steps/min');
  assert.equal(r.cadenceUnit, 'spm');
  assert.equal(r.cadenceNormalization.applied, true);
  assert.equal(r.cadenceNormalization.sourceUnit, 'strides/min');
  assert.ok(result.stream.samples.every((sample) => sample.cadence === 168 && sample.sourceCadence === 84), 'stride-rate recording converts once and retains raw source');
  assert.ok(result.stream.laps.every((lap) => lap.avgCadence === 168 && lap.avgCadenceRaw === 84), 'lap cadence and raw values stay consistent');
  assert.equal(r.avgPowerW, 245);
  assert.equal(r.maxPowerW, 310);
  assert.equal(r.totalAscentM, 24);
  assert.equal(r.totalDescentM, 18);
  assert.equal(r.minAltitudeM, 28);
  assert.equal(r.maxAltitudeM, 46);
  assert.equal(r.avgTemperatureC, 18);
  assert.equal(r.maxTemperatureC, 20);
  assert.equal(r.avgVerticalOscillationMm, 82);
  assert.equal(r.avgStanceTimePercent, 38.4);
  assert.equal(r.avgStanceTimeMs, 250);
  assert.equal(r.avgStepLengthMm, 1190);
  assert.equal(result.stream.routeCoordinates.length, 361);
  assert.equal(r.routePointCount, 361);
  assert.ok(r.routeBounds.minLat <= r.routeBounds.maxLat);
  assert.equal(result.stream.samples[0].lat < 0, true);
  assert.equal(r.streamSummary.hasGps, true);
  assert.equal(r.streamSummary.hasPower, true);
});

test('07 walking FIT is walking (not a run) even with distance and source title says Run', async () => {
  const result = await load('walking');
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'walking');
  assert.equal(result.recording.activityClass, 'run');
  assert.equal(result.recording.title, 'Evening Recovery Run', 'the source title is preserved, classification is from sport');
  assert.equal(activityTypeDefinition(result.recording.activityType).runType, 'walk');
  assert.equal(result.recording.distanceM, 1600);
  assert.equal(result.recording.avgCadence, 112);
});

test('08 cycling FIT with power is cycling, never converted to a run by distance', async () => {
  const result = await load('cycling');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.activityType, 'cycling');
  assert.equal(r.activityClass, 'activity');
  assert.equal(r.distanceM, 29520);
  assert.equal(r.durationSec, 3600);
  assert.equal(r.avgPowerW, 210);
  assert.equal(r.maxPowerW, 360);
  assert.equal(r.normalizedPowerW, 224);
  assert.equal(r.avgCadence, 88);
  assert.equal(r.totalAscentM, 350);
  assert.equal(r.totalDescentM, 310);
  assert.equal(r.minAltitudeM, 20);
  assert.equal(r.maxAltitudeM, 140);
  assert.equal(r.lapCount, 2);
  assert.equal(result.stream.laps[0].distanceM, 14760);
});

test('09 motocross recording is motorised with power/distance evidence preserved', async () => {
  const result = await load('motocross');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.activityType, 'motocross');
  assert.equal(activityTypeDefinition(r.activityType).motorized, true);
  assert.equal(r.title, 'Saturday Motocross');
  assert.equal(r.distanceM, 10500);
  assert.equal(r.avgHR, 154);
  assert.equal(r.lapCount, 3);
  assert.equal(r.avgTemperatureC, 28);
});

test('10 enduro recording is classified enduro, distinct from motocross', async () => {
  const result = await load('enduro');
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'enduro');
  assert.equal(result.recording.title, 'Dungog Enduro');
  assert.equal(activityTypeDefinition('enduro').motorized, true);
});

test('11 multisport FIT keeps all three sessions and classifies multisport', async () => {
  const result = await load('multisport');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.activityType, 'multisport');
  assert.equal(r.sessionCount, 3);
  assert.equal(r.sessions.length, 3);
  assert.deepEqual(r.sessions.map((s) => s.sport), ['swimming', 'cycling', 'running']);
  assert.equal(r.elapsedSec, 3900);
  assert.equal(result.stream.sessions.length, 3);
});

test('12 missing HR samples are tracked honestly without fabricating values', async () => {
  const result = await load('missingHr');
  assert.equal(result.ok, true);
  const samples = result.stream.samples;
  assert.equal(samples.length, 200);
  const missing = samples.filter((sample) => sample.hr == null);
  assert.equal(missing.length, 40);
  assert.equal(result.recording.streamSummary.hrSampleCount, 160);
  assert.equal(result.recording.avgHR, 142, 'session summary HR is kept from FIT');
  assert.equal(result.recording.streamSummary.hasHr, true);
});

test('13 smart/irregular recording keeps raw timestamps, detects gaps/irregularity and trail classification', async () => {
  const result = await load('smartRecording');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.activityType, 'trail_running');
  assert.equal(result.stream.samples.length, 14);
  assert.equal(r.streamSummary.smartRecordingSuspected, true);
  assert.equal(r.streamSummary.firstTimestamp, result.stream.samples[0].timestamp);
  assert.equal(result.stream.samples[0].timestamp, fx.smartRecording.start + 1000);
  const deltas = result.stream.samples.slice(1).map((s, i) => (s.timestamp - result.stream.samples[i].timestamp) / 1000);
  assert.ok(deltas.some((delta) => delta > 20));
  assert.equal(result.stream.samples[0].altitudeM, 210);
});

test('14 paused run preserves elapsed vs timer time, moving time, pause interval and events', async () => {
  const result = await load('paused');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.durationSec, 900);
  assert.equal(r.elapsedSec, 1200);
  assert.equal(r.movingSec, 870);
  assert.equal(r.pausedSec, 300);
  assert.equal(result.stream.pauses.length, 1);
  assert.equal(result.stream.pauses[0].durationSec, 300);
  assert.ok(r.warnings.some((warning) => /Paused time: 300 s/.test(warning)));
  assert.ok(result.stream.events.some((event) => event.eventType === 'stop_all'));
  assert.ok(result.stream.samples.some((sample) => sample.timerSec != null && sample.elapsedSec != null && sample.timerSec < sample.elapsedSec));
});

test('15 cross-midnight run keeps one local start date using explicit recording timezone or device-local day', async () => {
  const explicitWest = await load('crossMidnight', { timeZoneOffsetMinutes: -600 });
  assert.equal(explicitWest.recording.localDate, '2026-12-05');
  const explicitEast = await load('crossMidnight', { timeZoneOffsetMinutes: 600 });
  assert.equal(explicitEast.recording.localDate, '2026-12-06');
  const deviceLocal = await load('crossMidnight');
  assert.equal(deviceLocal.recording.localDate, localDateOf(fx.crossMidnight.start));
  assert.equal(deviceLocal.recording.durationSec, 1200);
  assert.equal(deviceLocal.recording.startTs, fx.crossMidnight.start);
});

test('16 DST-boundary walk uses the supplied timezone offset for its calendar date and stays walking', async () => {
  const result = await load('dstBoundary', { timeZoneOffsetMinutes: 660 });
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'walking');
  assert.equal(result.recording.localDate, '2026-10-05');
  assert.equal(result.recording.timeZoneOffsetMinutes, 660);
  assert.equal(result.recording.durationSec, 1800);
  assert.equal(result.recording.distanceM, 2520);
});

test('17 missing FIT session summary derives defensible summary values from records and warns', async () => {
  const result = await load('missingSession');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.durationSec, 600);
  assert.equal(r.elapsedSec, 600);
  assert.equal(r.distanceM, 1860);
  assert.equal(r.avgHR, 145);
  assert.equal(r.maxHR, 145);
  assert.equal(r.provenance.durationSec, 'fit-records');
  assert.equal(r.provenance.distanceM, 'fit-records');
  assert.ok(r.warnings.some((warning) => /No FIT session summary/.test(warning)));
  assert.equal(r.sessionCount, 1);
});

test('18 developer fields keep named metadata and scaled sample values without guessing unknown keys', async () => {
  const result = await load('developerFields');
  assert.equal(result.ok, true);
  const r = result.recording;
  assert.equal(r.activityType, 'hiit');
  assert.deepEqual(result.stream.developerFields.map((field) => field.fieldName), ['synthetic_load', 'synthetic_flag']);
  assert.equal(result.stream.developerFields[0].scale, 10);
  assert.equal(r.streamSummary.developerFieldCount, 2);
  assert.deepEqual(result.stream.samples.map((sample) => sample.developer), [
    { synthetic_load: 123.4, synthetic_flag: 1 },
    { synthetic_load: 125, synthetic_flag: 0 },
  ]);
  assert.equal(JSON.stringify(result.recording).includes('synthetic_load'), false, 'developer field values stay in the stream only');
});

test('19 unknown/generic sport stays other and can be corrected by the athlete via import meta', async () => {
  const result = await load('unknownSport');
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'other');
  assert.equal(result.recording.detectedActivityType, 'other');
  assert.equal(result.recording.recordedSport, 'generic');
  const corrected = await load('unknownSport', { activityType: 'rowing' });
  assert.equal(corrected.recording.activityType, 'rowing');
  assert.equal(corrected.recording.activityTypeSource, 'user');
  assert.equal(corrected.recording.detectedActivityType, 'other');
  assert.equal(corrected.recording.id, result.recording.id, 'classification override never changes identity');
});

test('20 no personal HR zones supplied: no zones are invented and a warning is recorded', async () => {
  const result = await load('noHrZones');
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'hiit');
  assert.equal(result.recording.hrZones, null);
  assert.equal(result.stream.hrZones, null);
  assert.ok(result.recording.warnings.some((warning) => /No personal heart-rate zone/.test(warning)));
  assert.equal(result.recording.avgHR, 141);
  assert.equal(result.recording.maxHR, 166);
});

test('21 corrupt/truncated binary is rejected before parsing with a clear reason', async () => {
  const corrupt = await importFitBytes(corruptFitBuffer());
  assert.equal(corrupt.ok, false);
  assert.match(corrupt.reason, /truncated|corrupt|invalid|not a FIT/i);
  const truncated = await importFitBytes(truncatedFitBuffer());
  assert.equal(truncated.ok, false);
  assert.match(truncated.reason, /truncated/i);
  assert.equal(validateFitBytes(new Uint8Array([])).ok, false);
  assert.equal(validateFitBytes(new Uint8Array([14, 0, 0, 0, 0, 0, 0, 0, 46, 70, 73, 84])).ok, false);
});

test('22 very large 3-hour 1 Hz FIT imports fully with bounded stream fields and display downsampling', async () => {
  const large = veryLargeFitBuffer();
  const result = await importFitBytes(large.buffer, { fileName: 'very-large-endurance.fit' });
  assert.equal(result.ok, true);
  assert.equal(result.recording.activityType, 'cycling');
  assert.equal(result.recording.durationSec, 10800);
  assert.equal(result.recording.distanceM, 81000);
  assert.equal(result.stream.samples.length, 10800);
  assert.equal(result.recording.streamSummary.sampleCount, 10800);
  assert.equal(result.recording.streamSummary.sampleLimitReached, false);
  assert.ok(result.stream.samples.length <= FIT_LIMITS.maxSamples);
  const series = buildDisplaySeries(result.stream.samples, 'hr', 240);
  assert.ok(series.length > 20 && series.length <= 240);
  assert.equal(series[0].x <= series[series.length - 1].x, true);
  const json = JSON.stringify(result.stream);
  assert.ok(json.length < 12 * 1024 * 1024, 'stream remains plausible in size');
});

test('23 deterministic recording identity ignores presentation meta and survives repeated parsing', async () => {
  const first = await load('running');
  const second = await importFitBytes(fx.running.buffer, { fileName: 'renamed-copy.fit', title: 'Tempo run' });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.match(first.recording.id, /^fit_[0-9a-f]{16}$/);
  assert.equal(first.recording.id, second.recording.id);
  assert.equal(second.recording.title, 'Tempo run');
  assert.equal(second.recording.originalTitle, 'Tempo run');
  const declinedTitle = await load('running', { title: '   ' });
  assert.equal(declinedTitle.recording.title, 'Morning run');
});

test('24 duplicate-timestamp samples merge deterministically and unsupported overrides never mutate input bytes', async () => {
  const b = makeCustomFitFixture();
  b.fileId({ type: 4, manufacturer: 1, product: 1, serialNumber: 77, timeCreated: Date.UTC(2026, 11, 1, 0, 0, 0), productName: 'Dup' });
  b.sport({ sport: 1, subSport: 0, name: 'dup' });
  const ts = Date.UTC(2026, 11, 1, 6, 0, 0);
  b.record({ timestamp: ts + 1000, hr: 120, altitude: 100, speed: 3, distance: 0 });
  b.record({ timestamp: ts + 1000, hr: 121, cadence: 80, distance: 3 });
  b.record({ timestamp: ts + 2000, hr: 122, distance: 6 });
  b.session({ startTime: ts, sport: 1, subSport: 0, totalElapsedTime: 2, totalTimerTime: 2, totalDistance: 6, avgHR: 121, maxHR: 122, timestamp: ts + 2000 });
  const bytes = b.build();
  const before = bytes.slice();
  const result = await importFitBytes(bytes, { fileName: 'dup.fit' });
  assert.equal(result.ok, true);
  assert.equal(result.stream.samples.length, 2);
  assert.equal(result.recording.streamSummary.duplicateTimestampsMerged, 1);
  assert.ok(result.recording.warnings.some((warning) => /duplicate timestamp/i.test(warning)));
  assert.deepEqual(Array.from(bytes), Array.from(before));
  const badOverride = await importFitBytes(bytes, { activityType: 'not-a-real-sport' });
  assert.equal(badOverride.ok, true);
  assert.equal(badOverride.recording.activityType, 'running', 'unknown override falls back to detected sport');
});

test('25 privacy: serial numbers never enter recording/stream JSON, while device model and metadata stay bounded', async () => {
  const result = await load('f45');
  assert.equal(result.ok, true);
  const recordingJson = JSON.stringify(result.recording);
  const streamJson = JSON.stringify(result.stream);
  assert.equal(recordingJson.includes('44025501'), false);
  assert.equal(streamJson.includes('44025501'), false);
  assert.equal(recordingJson.includes('serial'), false);
  assert.equal(streamJson.includes('serial'), false);
  assert.equal(result.recording.device.model, 'Forerunner 255 Music');
  assert.equal(result.recording.fileName, 'f45-functional-hr.fit');
  assert.match(result.recording.fileHashPrefix, /^[0-9a-f]{16}$/);
  assert.equal(recordingJson.includes('SEQUENCE'), false, 'no raw parser dump is stored');
});

test('activity classification catalog keeps distance from overriding sport and exposes selectable options', () => {
  assert.equal(classifyFitActivity({ sport: 'cycling', hasDistance: true }).startsWith('cycling'), true);
  assert.equal(classifyFitActivity({ sport: 'motorcycling', subSport: 'motocross', hasDistance: true }), 'motocross');
  assert.equal(classifyFitActivity({ sport: 'swimming', hasDistance: true }), 'swimming');
  assert.equal(classifyFitActivity({ sport: 'training', subSport: 'strength_training', hasReps: true }), 'strength');
  assert.equal(classifyFitActivity({ sport: 'training', subSport: 'hiit', hasIntervals: true }), 'hiit');
  assert.equal(classifyFitActivity({ sport: 'unknown', subSport: 'unknown' }), 'other');
  assert.equal(normalizeActivityType('F45'), 'functional');
  assert.equal(activityTypeDefinition('functional').conditioning, true);
  assert.ok(activityTypeOptions().some((option) => option.value === 'hiit'));
  assert.ok(activityTypeOptions().length >= 24);
});
