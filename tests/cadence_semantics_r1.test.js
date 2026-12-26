// =============================================================================
// R1 — CADENCE SOURCE SEMANTICS, IDEMPOTENCE AND LEGACY/ANALYTICS CONSISTENCY
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { requiredFitFixtures } from '../scripts/lib/fit-fixture.mjs';
import { importFitBytes, buildFitRecording } from '../js/fit/fit-engine.js';
import {
  cadenceSemanticsFor, displayCadenceValue, needsLegacyCadenceNormalisation,
  normaliseCadenceValue, normaliseFitCadenceEvidence, storedRunCadence,
} from '../js/activities/cadence.js';
import { extractSessionStats } from '../js/garmin.js';
import { buildFitCandidate } from '../js/portability/import-fit.js';
import { sanitizeActivityStreamRecord } from '../js/state/activity-stream-portability.js';
import { sanitizeActivityRecordings, applyStandaloneRecording } from '../js/activities/recordings.js';
import { buildActivityHistory } from '../js/activities/model.js';
import { buildActivityDetailModel, buildActivityChartConfig, renderActivityDetailHTML } from '../js/activities/activity-detail.js';
import { mergeRecordingMetadata } from '../js/activities/recording-reconcile.js';
import { weeklyCadenceSeries } from '../js/metrics/metrics-running.js';

const fx = requiredFitFixtures();

test('R1 independent reproduction: already-normalised low running cadence is never threshold-doubled', () => {
  for (const sourceSemantics of [undefined, { sourceUnit: 'steps/min' }, { sourceUnit: 'unknown' }]) {
    const samples = [110, 130, 131, 149].map((cadence) => ({ cadence }));
    const sessions = [{ avgCadence: 130, maxCadence: 149 }];
    const laps = [{ avgCadence: 130 }];
    const aggregate = { avgCadence: 130, maxCadence: 149 };
    const result = normaliseFitCadenceEvidence({ activityType: 'running', samples, sessions, laps, aggregate, sourceSemantics });
    assert.equal(result.applied, false);
    assert.equal(result.factor, 1);
    assert.notEqual(result.sourceUnit, 'strides/min');
    assert.deepEqual(samples.map((sample) => sample.cadence), [110, 130, 131, 149]);
    assert.equal(aggregate.avgCadence, 130);
    assert.equal(aggregate.maxCadence, 149);
    assert.equal(sessions[0].avgCadence, 130);
    assert.equal(laps[0].avgCadence, 130);
    assert.ok(samples.every((sample) => sample.sourceCadence === undefined));
  }
  assert.equal(normaliseCadenceValue(110, 'running').value, 110);
  assert.equal(normaliseCadenceValue(130, 'running', { sourceUnit: 'steps/min' }).value, 130);
});

test('R1 mixed walking/running and low-cadence already-normalised sessions stay unchanged', () => {
  const samples = [{ cadence: 95 }, { cadence: 110 }, { cadence: 130 }, { cadence: 149 }, { cadence: 131 }];
  const aggregate = { avgCadence: 120, maxCadence: 149 };
  normaliseFitCadenceEvidence({ activityType: 'running', samples, aggregate, sourceSemantics: { sourceUnit: 'steps/min' } });
  assert.deepEqual(samples.map((sample) => sample.cadence), [95, 110, 130, 149, 131]);
  assert.equal(aggregate.avgCadence, 120);
  const walk = [{ cadence: 112 }, { cadence: 95 }];
  const walkAgg = { avgCadence: 105, maxCadence: 112 };
  const walkResult = normaliseFitCadenceEvidence({ activityType: 'walking', samples: walk, aggregate: walkAgg, sourceSemantics: { sourceUnit: 'steps/min' } });
  assert.equal(walkResult.applied, false);
  assert.equal(walkResult.kind, 'walking');
  assert.deepEqual(walk.map((sample) => sample.cadence), [112, 95]);
  assert.equal(walkAgg.avgCadence, 105);
  assert.equal(normaliseCadenceValue(112, 'walking', { sourceUnit: 'steps/min' }).value, 112);
  const cycling = normaliseFitCadenceEvidence({ activityType: 'cycling', samples: [{ cadence: 90 }], aggregate: { avgCadence: 90 } });
  assert.equal(cycling.applied, false);
  assert.equal(cycling.kind, 'cycling');
});

test('R1 raw FIT stride-rate evidence converts once, including fractional/zero/missing/invalid values', () => {
  const ts = Date.parse('2026-12-12T06:15:00Z');
  const parsed = {
    sessions: [{ sport: 1, sub_sport: 2, start_time: new Date(ts), timestamp: new Date(ts + 10_000), total_timer_time: 10, total_elapsed_time: 10, total_distance: 30, avg_cadence: 84.5, max_cadence: 86 }],
    records: [
      { timestamp: new Date(ts), cadence: 84, fractional_cadence: 0.5, distance: 0 },
      { timestamp: new Date(ts + 5_000), cadence: 86, fractional_cadence: 0, distance: 15 },
      { timestamp: new Date(ts + 10_000), cadence: 0, distance: 30 },
    ],
    laps: [{ start_time: new Date(ts), timestamp: new Date(ts + 10_000), total_timer_time: 10, total_distance: 30, avg_cadence: 84.5, max_cadence: 86 }],
    events: [], file_ids: [{ serial_number: 1, time_created: new Date(ts) }],
  };
  const built = buildFitRecording(parsed, { fileName: 'fractional-cadence.fit' });
  assert.equal(built.ok, true);
  assert.equal(built.recording.avgCadence, 169);
  assert.equal(built.recording.maxCadence, 172);
  assert.equal(built.recording.cadenceNormalization.applied, true);
  assert.equal(built.recording.cadenceNormalization.sourceUnit, 'strides/min');
  assert.deepEqual(built.stream.samples.map((sample) => [sample.cadence, sample.sourceCadence]), [[169, 84.5], [172, 86], [0, 0]]);
  assert.equal(built.stream.laps[0].avgCadence, 169);
  assert.equal(built.stream.laps[0].avgCadenceRaw, 84.5);
  assert.equal(built.stream.laps[0].maxCadenceRaw, 86);

  const samples = [
    { cadence: 0 }, { cadence: null }, { cadence: 84.5 }, { cadence: -5 }, { cadence: 'oops' }, {}, { cadence: Infinity },
  ];
  const sessions = [{ avgCadence: 84.5, maxCadence: 0 }];
  const aggregate = { avgCadence: 0, maxCadence: null };
  const result = normaliseFitCadenceEvidence({
    activityType: 'running', samples, sessions, aggregate, sourceSemantics: { sourceUnit: 'strides/min' },
  });
  assert.equal(result.applied, true);
  assert.equal(samples[0].cadence, 0);
  assert.equal(samples[0].sourceCadence, 0);
  assert.equal(samples[1].cadence, null);
  assert.equal(samples[1].sourceCadence, undefined);
  assert.equal(samples[2].cadence, 169);
  assert.equal(samples[2].sourceCadence, 84.5);
  assert.equal(samples[3].cadence, -5, 'invalid negative source is left untouched, never doubled');
  assert.equal(samples[4].cadence, 'oops');
  assert.equal(samples[5].cadence, undefined);
  assert.equal(samples[6].cadence, Infinity);
  assert.equal(sessions[0].avgCadence, 169);
  assert.equal(sessions[0].avgCadenceRaw, 84.5);
  assert.equal(sessions[0].maxCadence, 0);
  assert.equal(aggregate.avgCadence, 0);
  assert.equal(aggregate.maxCadence, null);
  assert.equal(normaliseCadenceValue(-5, 'running', { sourceUnit: 'strides/min' }).value, null);
  assert.equal(normaliseCadenceValue(0, 'running', { sourceUnit: 'strides/min' }).value, 0);
});

test('R1 repeated processing is idempotent and raw source values remain auditable', () => {
  const samples = [{ cadence: 84 }, { cadence: 84.5 }, { cadence: 0 }];
  const sessions = [{ avgCadence: 84, maxCadence: 86 }];
  const laps = [{ avgCadence: 84, maxCadence: 86 }];
  const aggregate = { avgCadence: 84, maxCadence: 86 };
  const input = { activityType: 'running', samples, sessions, laps, aggregate, sourceSemantics: { sourceUnit: 'strides/min' } };
  normaliseFitCadenceEvidence(input);
  normaliseFitCadenceEvidence(input);
  normaliseFitCadenceEvidence(input);
  assert.deepEqual(samples.map((sample) => sample.cadence), [168, 169, 0]);
  assert.deepEqual(samples.map((sample) => sample.sourceCadence), [84, 84.5, 0]);
  assert.equal(sessions[0].avgCadence, 168);
  assert.equal(sessions[0].avgCadenceRaw, 84);
  assert.equal(laps[0].maxCadence, 172);
  assert.equal(aggregate.avgCadence, 168);
  assert.equal(aggregate.maxCadence, 172);
});

test('R1 FIT import, backup sanitize/restore and legacy recording display agree without double normalisation', async () => {
  const result = await importFitBytes(fx.running.buffer, { fileName: fx.running.name });
  assert.equal(result.ok, true);
  const recording = result.recording;
  assert.equal(recording.avgCadence, 168);
  assert.equal(recording.cadenceNormalization.sourceUnit, 'strides/min');
  assert.equal(recording.cadenceNormalization.factor, 2);
  assert.ok(result.stream.samples.every((sample) => sample.cadence === 168 && sample.sourceCadence === 84));
  assert.ok(result.stream.laps.every((lap) => lap.avgCadence === 168 && lap.avgCadenceRaw === 84));

  // Backup/restore sanitizers preserve the source marker and raw source values.
  const cleanRecording = sanitizeActivityRecordings({ [recording.id]: recording })[recording.id];
  assert.equal(cleanRecording.avgCadence, 168);
  assert.equal(cleanRecording.cadenceNormalization.sourceUnit, 'strides/min');
  assert.equal(needsLegacyCadenceNormalisation(cleanRecording, 'running'), false);
  const cleanStream = sanitizeActivityStreamRecord(result.stream);
  assert.equal(cleanStream.samples[0].cadence, 168);
  assert.equal(cleanStream.samples[0].sourceCadence, 84);
  assert.equal(cleanStream.laps[0].avgCadence, 168);
  assert.equal(cleanStream.laps[0].avgCadenceRaw, 84);
  assert.equal(displayCadenceValue(cleanRecording.avgCadence, 'running', { legacyNormalise: false }), 168);

  // Merging a new normalised FIT into an existing legacy raw recording keeps
  // the raw cadence + legacy compatibility coupled (never raw + new marker).
  const legacyExisting = { id: 'fit_legacy0001', avgCadence: 84, source: 'fit', streamSummary: { hasCadence: true } };
  const incomingNormalised = { id: 'fit_legacy0001', avgCadence: 168, cadenceUnit: 'spm', cadenceNormalization: recording.cadenceNormalization };
  const mergedMeta = mergeRecordingMetadata(incomingNormalised, legacyExisting, { mode: 'merge' }).merged;
  assert.equal(mergedMeta.avgCadence, 84);
  assert.equal(mergedMeta.cadenceNormalization ?? null, null);
  assert.equal(needsLegacyCadenceNormalisation(mergedMeta, 'running'), true);
  assert.equal(displayCadenceValue(mergedMeta.avgCadence, 'running', { legacyNormalise: true }), 168);

  // Legacy 0.41.0 raw FIT recording (no marker) converts uniformly for display,
  // chart and laps; a new low-cadence steps/min recording stays low.
  const state = {
    settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km' },
    weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  };
  const legacyRecording = {
    id: 'legacy_fit_raw', version: 1, source: 'fit', activityType: 'running', activityClass: 'run',
    title: 'Legacy raw stride run', originalTitle: 'Legacy raw stride run',
    startTs: Date.parse('2026-12-12T06:15:00Z'), localDate: '2026-12-12', durationSec: 10,
    avgCadence: 84, maxCadence: 86, lapCount: 1, sessionCount: 1, streamSummary: { hasCadence: true },
  };
  const legacyStream = {
    id: legacyRecording.id, recordingId: legacyRecording.id,
    samples: [
      { timestamp: legacyRecording.startTs, elapsedSec: 0, cadence: 84 },
      { timestamp: legacyRecording.startTs + 5000, elapsedSec: 5, cadence: 86 },
      { timestamp: legacyRecording.startTs + 10000, elapsedSec: 10, cadence: 0 },
    ],
    laps: [{ index: 0, durationSec: 10, elapsedSec: 10, endElapsedSec: 10, avgCadence: 84, maxCadence: 86 }],
    sessions: [], sets: [], events: [],
  };
  const appliedLegacy = applyStandaloneRecording(state, legacyRecording, { stream: legacyStream });
  const activity = buildActivityHistory(state).find((row) => row.id === appliedLegacy.activityId);
  const legacyModel = buildActivityDetailModel(state, activity, state.activityRecordings[legacyRecording.id], legacyStream);
  assert.equal(legacyModel.tiles.find((tile) => tile.label === 'Avg cadence').value, '168 spm');
  const legacyChart = buildActivityChartConfig(legacyModel, 'cadence');
  assert.equal(legacyChart.values[0], 168);
  assert.equal(legacyChart.referenceLines[0].value, 168);
  assert.equal(legacyModel.laps[0].avgCadence, 84);
  assert.match(renderActivityDetailHTML(legacyModel), /168 spm/);
  const legacyRun = state.weeks[appliedLegacy.weekKey].runSessions[appliedLegacy.day][0];
  assert.equal(storedRunCadence(legacyRun), 168);
  assert.equal(weeklyCadenceSeries({ currentWeek: '1', weeks: { '1': { runSessions: { mon: [legacyRun] } } } }, ['mon'], 1)[0], 168);

  const stepsRecording = {
    id: 'fit_steps_low', version: 1, source: 'fit', activityType: 'running', activityClass: 'run',
    title: 'Low steps run', originalTitle: 'Low steps run',
    startTs: Date.parse('2026-12-13T06:15:00Z'), localDate: '2026-12-13', durationSec: 10,
    avgCadence: 110, maxCadence: 120, cadenceUnit: 'spm', lapCount: 1, sessionCount: 1,
    cadenceNormalization: { applied: false, kind: 'running', sourceUnit: 'steps/min', displayUnit: 'spm', factor: 1 },
    streamSummary: { hasCadence: true },
  };
  const stepsStream = {
    id: stepsRecording.id, recordingId: stepsRecording.id,
    samples: [
      { timestamp: stepsRecording.startTs, elapsedSec: 0, cadence: 110 },
      { timestamp: stepsRecording.startTs + 10000, elapsedSec: 10, cadence: 120 },
    ],
    laps: [{ index: 0, durationSec: 10, elapsedSec: 10, endElapsedSec: 10, avgCadence: 110, maxCadence: 120 }],
    sessions: [], sets: [], events: [],
  };
  const appliedSteps = applyStandaloneRecording(state, stepsRecording, { stream: stepsStream });
  const stepsActivity = buildActivityHistory(state).find((row) => row.id === appliedSteps.activityId);
  const stepsModel = buildActivityDetailModel(state, stepsActivity, state.activityRecordings[stepsRecording.id], stepsStream);
  assert.equal(stepsModel.tiles.find((tile) => tile.label === 'Avg cadence').value, '110 spm');
  const stepsChart = buildActivityChartConfig(stepsModel, 'cadence');
  assert.deepEqual(stepsChart.values, [110, 120]);
  assert.equal(stepsChart.referenceLines[0].value, 110);
  const stepsRun = state.weeks[appliedSteps.weekKey].runSessions[appliedSteps.day][0];
  assert.equal(storedRunCadence(stepsRun), 110);
  assert.equal(weeklyCadenceSeries({ currentWeek: '1', weeks: { '1': { runSessions: { mon: [stepsRun] } } } }, ['mon'], 1)[0], 110);
});

test('R1 Garmin JSON field semantics are explicit; ambiguous generic cadence stays conservative', () => {
  const base = {
    start_time: new Date('2026-12-12T06:15:00Z'),
    total_distance: 5, total_timer_time: 1800,
  };
  const statsOf = (extra, isRun = true) => extractSessionStats({ sessions: [{ ...base, ...extra }] }, isRun).stats;
  const steps = statsOf({ averageRunCadence: 110 });
  assert.equal(steps.avgCadence, 110);
  assert.equal(steps.cadenceNormalization.sourceUnit, 'steps/min');
  assert.equal(steps.cadenceNormalization.applied, false);
  const strides = statsOf({ avg_running_cadence: 84 });
  assert.equal(strides.avgCadence, 168);
  assert.equal(strides.cadenceNormalization.sourceUnit, 'strides/min');
  assert.equal(strides.cadenceNormalization.applied, true);
  const explicitSteps = statsOf({ avg_running_cadence: 110, cadenceUnit: 'spm' });
  assert.equal(explicitSteps.avgCadence, 110);
  assert.equal(explicitSteps.cadenceNormalization.sourceUnit, 'steps/min');
  const ambiguous = statsOf({ avg_cadence: 110 });
  assert.equal(ambiguous.avgCadence, 110);
  assert.equal(ambiguous.cadenceNormalization.sourceUnit, 'unknown');
  const walk = statsOf({ sport: 'walking', avg_running_cadence: 112 });
  assert.equal(walk.avgCadence, 112);
  assert.equal(walk.cadenceNormalization.kind, 'walking');
  assert.equal(walk.cadenceNormalization.sourceUnit, 'steps/min');
  assert.equal(cadenceSemanticsFor('running', 'steps/min').factor, 1);
  assert.equal(cadenceSemanticsFor('running', 'strides/min').factor, 2);
  assert.equal(cadenceSemanticsFor('running', 'unknown').factor, 1);

  const candidate = buildFitCandidate({
    sessions: [{
      start_time: new Date('2026-12-12T06:15:00Z'), total_distance: 5, total_timer_time: 1800,
      avg_running_cadence: 84,
    }],
    records: [],
  });
  assert.equal(candidate?.run.avgCadence, 168);
  assert.equal(candidate?.run.cadenceNormalization.sourceUnit, 'strides/min');
  assert.equal(storedRunCadence({ ...candidate.run, type: 'run', source: 'fit' }), 168, 'legacy run projection marker prevents double conversion');
  const lowNormalised = buildFitCandidate({
    sessions: [{
      start_time: new Date('2026-12-13T06:15:00Z'), total_distance: 5, total_timer_time: 1800,
      averageRunCadence: 110,
    }],
    records: [],
  });
  assert.equal(lowNormalised?.run.avgCadence, 110);
  assert.equal(lowNormalised?.run.cadenceNormalization.sourceUnit, 'steps/min');
  assert.equal(storedRunCadence({ ...lowNormalised.run, type: 'run', source: 'fit' }), 110);
});
