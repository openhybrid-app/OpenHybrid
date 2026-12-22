// =============================================================================
// WORKOUT PHYSIOLOGY ENRICHMENT — authoritative strength + genuine recording
// physiology, interactive set markers, conservative analytics and recap/share.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildActivityDetailModel, renderActivityDetailHTML, buildActivityChartConfig, buildTimestampChartData } from '../js/activities/activity-detail.js';
import { buildActivityPhysiologyModel, buildRecapGarminSummary, collectStrengthPerformance } from '../js/activities/activity-physiology.js';
import { buildSessionRecap } from '../js/session-recap.js';
import { buildActivityShareModel } from '../js/activities/activity-share.js';
import { sanitizeImportedStateDetailed, repairImportedState } from '../js/state/import-validate.js';
import {
  buildLinkedStrengthFixture, buildRealisticHrSamples, LINKED_STRENGTH_START,
} from '../scripts/lib/connected-athlete-hr-fixture.mjs';

const START = Date.parse('2026-12-21T07:00:00+11:00');
const mkState = ({ timestamps = true } = {}) => {
  const sets = [
    { c: true, w: '100', r: '5', rir: 2, completedAt: timestamps ? START + 5 * 60_000 : undefined },
    { c: true, w: '100', r: '5', rir: 2, completedAt: timestamps ? START + 9 * 60_000 : undefined },
    { c: true, w: '90', r: '8', rir: 3, completedAt: timestamps ? START + 15 * 60_000 : undefined },
  ];
  return {
    settings: { weightUnit: 'kg', distanceUnit: 'km' },
    weeks: {
      '1': {
        activationId: 'act', programId: 'hybrid_engine', dates: { mon: '2026-12-21' }, sessionId: 's1',
        lifts: { mon: { 'Barbell Back Squat': sets, 'Bench Press': [{ c: true, w: '80', r: '8', rir: 2, completedAt: timestamps ? START + 25 * 60_000 : undefined }] } },
        liftOrder: { mon: ['Barbell Back Squat', 'Bench Press'] }, liftMeta: { mon: {} },
        gymStats: { mon: { time: '40:00', startTs: START, finishedAt: START + 40 * 60_000 } },
        notes: { mon: 'Good session' }, gymRpe: { mon: '8' }, sessionStatus: { mon: 'finished' },
        sessionSummary: { mon: { finishedAt: new Date(START + 40 * 60_000).toISOString() } },
        runs: {}, runSessions: {},
      },
    },
    activityTitles: {}, activityTypeOverrides: {},
    activityRecordings: {
      fit_abcdef12: {
        id: 'fit_abcdef12', source: 'fit', activityType: 'strength', localDate: '2026-12-21', startTs: START, endTs: START + 40 * 60_000,
        durationSec: 2400, avgHR: 124, maxHR: 168, activeCalories: 386, calories: 420,
        aerobicTrainingEffect: 2.4, anaerobicTrainingEffect: 1.7, device: { model: 'Forerunner 255 Music' },
        attachmentKind: 'supplementary', attachedWeekKey: '1', attachedDay: 'mon', linkedActivityId: 'strength:s1',
        provider: { provider: 'garmin', activityId: '9001', sourceDeleted: false },
      },
    },
  };
};
// Realistic effort-peak and recovery curve (not monotonically rising).
const samples = buildRealisticHrSamples({
  startTs: START, durationSec: 2400, cadenceSec: 60, markerElapsedSec: [300, 540, 900, 1500],
});
const activity = { id: 'strength:s1', kind: 'strength', week: '1', day: 'mon', localDate: '2026-12-21', title: 'Upper A', activityType: 'strength', exercises: ['Barbell Back Squat', 'Bench Press'], workingSets: 4, volume: 3840, durationSeconds: 2400 };

test('strength performance and recording physiology stay separate and authoritative', () => {
  const state = mkState();
  state.weeks['1'].attachedRecordingId = 'fit_abcdef12';
  const performance = collectStrengthPerformance(state, '1', 'mon');
  assert.equal(performance.workingSets, 4);
  assert.equal(performance.volume, 500 + 500 + 720 + 640);
  assert.equal(performance.avgRir, 2.3);
  assert.equal(performance.setMarkers.length, 4);
  const model = buildActivityDetailModel(state, activity, state.activityRecordings.fit_abcdef12, { samples });
  assert.equal(model.physiology.strength.workingSets, 4);
  assert.equal(model.physiology.recordingSummary.provider, 'garmin');
  assert.equal(model.physiology.recordingSummary.sourceLabel, 'Garmin recording linked');
  assert.equal(model.physiology.recordingSummary.avgHR, 124);
  assert.equal(model.physiology.recordingSummary.calories, 386, 'uses active calories with an honest label');
  assert.equal(model.physiology.recordingSummary.caloriesLabel, 'Active calories');
  assert.equal(model.physiology.setMarkers.length, 4);
  assert.equal(model.physiology.setMarkers[0].exercise, 'Barbell Back Squat');
  assert.ok(model.physiology.hrNearSets.length >= 1);
  assert.equal(typeof model.physiology.betweenSetGaps.medianSec, 'number');
  assert.ok(model.physiology.betweenSetGaps.medianSec < 3600, 'completion gaps are seconds, never raw milliseconds');
  assert.ok(model.physiology.sessionDensity > 0);
  assert.match(model.physiology.timeline.note, /not measured set intervals/i);
  assert.equal(model.physiology.timeline.sampleIntervalSummary.medianSec, 60);
  assert.equal(model.physiology.hrProximityToleranceSec, 90);

  const config = buildActivityChartConfig(model, 'hr');
  assert.ok(config.markers.some((marker) => marker.kind === 'set'));
  assert.ok(config.markers.filter((marker) => marker.kind === 'set').length >= 4);
  assert.ok(config.markers.some((marker) => marker.selectable && /RIR/.test(marker.detailLines.join(' '))));
  const data = buildTimestampChartData(model, 'hr');
  assert.ok(data.points.some((point) => /Barbell Back Squat · Set 1/.test(point.contextText || '')));
  const values = samples.map((sample) => sample.hr);
  assert.ok(Math.max(...values) - Math.min(...values) > 35, 'fixture has real effort peaks/recovery');
  assert.ok(values.some((value, index) => index > 0 && value < values[index - 1] - 4), 'curve recovers between efforts');
  const html = renderActivityDetailHTML(model, { chartField: 'hr' });
  assert.match(html, /Strength performance/);
  assert.match(html, /Garmin recording linked/);
  assert.match(html, /Avg HR/);
  assert.match(html, /Heart rate near logged sets/);
  assert.match(html, /Logged set timestamps \(4\)/);
  assert.match(html, /never used as a proxy for muscle growth/);
  assert.doesNotMatch(html, /Peak HR/);
  assert.doesNotMatch(html, /<script/i);
});

test('completed-set completion gaps convert milliseconds to exact seconds (06:05/06:09/06:14/06:23/06:27 → 240/300/540/240, median 270)', () => {
  const fixture = buildLinkedStrengthFixture();
  const model = buildActivityDetailModel(fixture.state, fixture.activity, fixture.recording, fixture.stream);
  const gaps = model.physiology.betweenSetGaps;
  assert.deepEqual(gaps.intervalsSec, [240, 300, 540, 240]);
  assert.equal(gaps.minSec, 240);
  assert.equal(gaps.medianSec, 270);
  assert.equal(gaps.maxSec, 540);
  assert.equal(gaps.count, 4);
  const html = renderActivityDetailHTML(model, { chartField: 'hr' });
  assert.match(html, /Set-completion gap · median/);
  assert.match(html, /4:30/);
  assert.doesNotMatch(html, /75:00:00/);
  assert.doesNotMatch(html, /Between logged sets · median/);
  assert.match(html, /Not a measured rest period/);
});

test('linked-strength History hierarchy is authoritative-first, concise and set-level HR is trustworthy', () => {
  const fixture = buildLinkedStrengthFixture();
  const model = buildActivityDetailModel(fixture.state, fixture.activity, fixture.recording, fixture.stream);
  const html = renderActivityDetailHTML(model, { chartField: 'hr' });
  const order = [
    'Strength performance',
    'Physiology summary',
    'data-activity-chart',
    'Completed exercises',
    'Muscle exposure',
    'Session physiology details',
    'Recording information',
  ];
  let previous = -1;
  for (const label of order) {
    const index = html.indexOf(label);
    assert.ok(index > previous, `${label} should follow the previous hierarchy section (got ${index} after ${previous})`);
    previous = index;
  }
  assert.ok(html.indexOf('Completed exercises') < html.indexOf('Recording information'));
  // No contradictory sensor-only copy or permanent developer explanations.
  assert.doesNotMatch(html, /Recorded sets/);
  assert.doesNotMatch(html, /0 active sets/i);
  assert.doesNotMatch(html, /One combined History entry/);
  assert.doesNotMatch(html, /recording contributes heart rate only/i);
  assert.doesNotMatch(html, /Garmin category codes are never turned/);
  assert.doesNotMatch(html, /Peak HR/);
  // Authoritative performance tiles.
  assert.match(html, /Exercises/);
  assert.match(html, /Working sets/);
  assert.match(html, /3,000 kg/);
  assert.match(html, /Avg RIR/);
  // Completed exercise breakdown includes set-level nearby HR and completion times.
  assert.match(html, /Completed exercises/);
  assert.match(html, /Barbell Back Squat/);
  assert.match(html, /Bench Press/);
  assert.match(html, /<table class="actd-set-table">/);
  assert.match(html, /<td data-label="Weight">100 kg<\/td>/);
  assert.match(html, /<td data-label="Reps">5<\/td>/);
  assert.match(html, /<td data-label="RIR">2<\/td>/);
  assert.match(html, /<span aria-hidden="true"><\/span> BPM|♥<\/span> BPM/);
  assert.match(html, /Completed 06:05/);
  assert.match(html, /Set details &amp; measurements/);
  assert.match(html, /not a set average or peak/);
  assert.match(html, /Felt strong; controlled tempo\./, 'workout notes remain visible');
  // Every logged working set has a per-set row (warm-ups excluded here).
  const breakdownRows = model.physiology.strength.exerciseBreakdown.flatMap((group) => group.sets);
  assert.equal(breakdownRows.length, 5);
  assert.ok(breakdownRows.every((row) => row.nearbyHR && Number.isFinite(row.nearbyHR.bpm)));
  // Selectable chart markers expose exercise, set, load, RIR, completion time and nearby HR.
  const config = buildActivityChartConfig(model, 'hr');
  const setMarkers = config.markers.filter((marker) => marker.kind === 'set');
  assert.equal(setMarkers.length, 5);
  assert.equal(setMarkers[0].markerTitle, 'Barbell Back Squat · Set 1');
  const markerText = [setMarkers[0].markerTitle, ...setMarkers[0].detailLines].join(' | ');
  assert.match(markerText, /Barbell Back Squat/);
  assert.match(markerText, /Set 1/);
  assert.match(markerText, /100 kg × 5 reps/);
  assert.match(markerText, /RIR: 2/);
  assert.match(markerText, /Completed 06:05/);
  assert.match(markerText, /Nearby HR: \d+ bpm/);
  assert.ok(Number.isInteger(setMarkers[0].pointIndex));
  assert.match(html, /class="ichart__marker-chip"/);
  assert.match(html, /data-ichart-marker="/);
});

test('historical workouts without captured set timestamps never invent boundaries or intervals', () => {
  const state = mkState({ timestamps: false });
  const model = buildActivityDetailModel(state, activity, state.activityRecordings.fit_abcdef12, { samples });
  assert.equal(model.physiology.setMarkers.length, 0);
  assert.equal(model.physiology.timeline.missingSetTimestamps, true);
  assert.equal(model.physiology.timeline.setMarkerCount, 0);
  assert.equal(model.physiology.hrNearSets.length, 0);
  assert.equal(model.physiology.betweenSetGaps, null);
  assert.ok(model.physiology.strength.exerciseBreakdown.every((group) => group.sets.every((row) => row.nearbyHR === null)));
  const html = renderActivityDetailHTML(model, { chartField: 'hr' });
  assert.match(html, /Set timing was not captured/);
  assert.doesNotMatch(html, /Logged set timestamps/);
  assert.doesNotMatch(html, /Nearby HR/);
  const config = buildActivityChartConfig(model, 'hr');
  assert.equal(config.markers.some((marker) => marker.kind === 'set'), false);
});

test('irregular sampling, missing timestamps, duplicate/out-of-order entries and invalid values are handled honestly', () => {
  const state = mkState();
  state.weeks['1'].lifts.mon = {
    'Barbell Back Squat': [
      { c: true, w: '100', r: '5', rir: 2, completedAt: START + 23_000 }, // out of array order
      { c: true, w: '100', r: '5', rir: 2, completedAt: 'not-a-timestamp' }, // invalid
      { c: true, w: '90', r: '8', rir: 3, completedAt: START + 150_000 }, // missing nearby sample
      { c: true, w: '90', r: '8', rir: 3, completedAt: -5 }, // invalid negative
    ],
  };
  state.weeks['1'].liftOrder.mon = ['Barbell Back Squat'];
  const irregular = [
    // out of order + duplicate timestamp + invalid HR + missing timestamp derived from elapsedSec
    { timestamp: START + 78_000, elapsedSec: 78, hr: 131 },
    { timestamp: START + 5_000, elapsedSec: 5, hr: 118 },
    { timestamp: 'bad', elapsedSec: 100, hr: 126 }, // missing timestamp -> derived from elapsedSec (startTs known)
    { timestamp: START + 23_000, elapsedSec: 23, hr: 142 },
    { timestamp: START + 20_000, elapsedSec: 20, hr: 0 }, // invalid HR dropped
    { timestamp: START + 20_000, elapsedSec: 20, hr: 999 }, // invalid HR dropped
    { timestamp: START + 20_000, elapsedSec: 20, hr: 137 }, // first valid duplicate timestamp kept
    { timestamp: START + 20_000, elapsedSec: 20, hr: 190 }, // duplicate timestamp ignored
    { timestamp: START, elapsedSec: 0, hr: 104 },
    { timestamp: START + 23_000, elapsedSec: 23, hr: NaN }, // invalid HR dropped
    null,
    { timestamp: START + 10_000, elapsedSec: 10, hr: 'not-a-number' },
  ];
  const model = buildActivityDetailModel(state, activity, state.activityRecordings.fit_abcdef12, { samples: irregular });
  const intervals = model.physiology.timeline.sampleIntervalSummary;
  assert.deepEqual(intervals, { count: 5, minSec: 3, medianSec: 15, maxSec: 55 });
  assert.equal(model.physiology.timeline.hrSampleCount, 6);
  assert.equal(model.physiology.setMarkers.length, 2, 'invalid completedAt values are excluded');
  const first = model.physiology.strength.exerciseBreakdown[0].sets[0];
  assert.equal(first.nearbyHR.bpm, 142);
  assert.equal(first.nearbyHR.offsetSec, 0);
  const missing = model.physiology.strength.exerciseBreakdown[0].sets[1];
  assert.equal(missing.nearbyHR, null, 'sample 127 s away is outside the cadence-aware proximity window');
  assert.deepEqual(model.physiology.betweenSetGaps.intervalsSec, [127]);
  assert.equal(model.physiology.betweenSetGaps.medianSec, 127);
});

test('cadence-aware ±tolerance prevents misleading HR attribution across a sparse gap or pause', () => {
  const cadence5 = Array.from({ length: 13 }, (_, i) => ({ timestamp: START + (i < 4 ? i * 5_000 : (60 + (i - 4) * 5) * 1000), elapsedSec: i < 4 ? i * 5 : 60 + (i - 4) * 5, hr: 120 + i }));
  const state = mkState();
  state.weeks['1'].lifts.mon = { 'Barbell Back Squat': [{ c: true, w: '100', r: '5', rir: 2, completedAt: START + 35_000 }] };
  state.weeks['1'].liftOrder.mon = ['Barbell Back Squat'];
  const near5 = buildActivityDetailModel(state, activity, state.activityRecordings.fit_abcdef12, { samples: cadence5 });
  assert.equal(near5.physiology.hrProximityToleranceSec, 15);
  assert.equal(near5.physiology.setMarkers[0].nearbyHR, null, 'no sample within ±15 s despite the 90 s legacy window');
  assert.match(near5.physiology.hrNearSetsNote, /±15 s/);

  const paused = [
    { timestamp: START, elapsedSec: 0, hr: 108 },
    { timestamp: START + 15_000, elapsedSec: 15, hr: 122 },
    { timestamp: START + 30_000, elapsedSec: 30, hr: 136 },
    { timestamp: START + 300_000, elapsedSec: 90, timerSec: 90, hr: 154 },
    { timestamp: START + 315_000, elapsedSec: 105, timerSec: 105, hr: 141 },
    { timestamp: START + 330_000, elapsedSec: 120, timerSec: 120, hr: 129 },
  ];
  state.weeks['1'].lifts.mon = {
    'Barbell Back Squat': [
      { c: true, w: '100', r: '5', rir: 2, completedAt: START + 300_000 },
      { c: true, w: '100', r: '5', rir: 2, completedAt: START + 150_000 },
    ],
  };
  const nearPaused = buildActivityDetailModel(state, activity, state.activityRecordings.fit_abcdef12, { samples: paused });
  const intervalSummary = nearPaused.physiology.timeline.sampleIntervalSummary;
  assert.equal(intervalSummary.minSec, 15);
  assert.equal(intervalSummary.maxSec, 270, 'wall-clock pause gap is preserved in sampling cadence');
  assert.equal(intervalSummary.medianSec, 15);
  assert.equal(nearPaused.physiology.hrProximityToleranceSec, 23);
  assert.equal(nearPaused.physiology.setMarkers.find((marker) => marker.timestamp === START + 300_000).nearbyHR.bpm, 154);
  assert.equal(nearPaused.physiology.setMarkers.find((marker) => marker.timestamp === START + 150_000).nearbyHR, null, 'paused gap does not borrow a distant reading');
  assert.equal(nearPaused.physiology.betweenSetGaps.intervalsSec[0], 150);
  assert.match(nearPaused.physiology.betweenSetGapsNote, /Not a measured rest period/);
});

test('dense 40-set supersets with long names, overlapping markers and missing readings remain complete and bounded', () => {
  const state = mkState();
  const longA = 'Single-Arm Landmine Contra-Lateral Split Squat with Rear-Foot Elevation';
  const longB = 'Dumbbell Incline Neutral-Grip Press with Controlled Eccentric';
  const setsA = [];
  const setsB = [];
  for (let i = 0; i < 20; i += 1) {
    const elapsed = 120 + i * 60;
    setsA.push({ c: true, w: String(20 + i * 0.5), r: String(6 + (i % 4)), rir: i % 3, completedAt: START + elapsed * 1000 });
    setsB.push({ c: true, w: String(24 + i * 0.5), r: '8', rir: 2, completedAt: START + (elapsed + 1) * 1000 });
  }
  state.weeks['1'].lifts.mon = { [longA]: setsA, [longB]: setsB };
  state.weeks['1'].liftOrder.mon = [longA, longB];
  state.weeks['1'].gymStats.mon = { time: '45:00', startTs: START, finishedAt: START + 45 * 60_000 };
  const denseSamples = Array.from({ length: 91 }, (_, i) => ({
    timestamp: START + i * 30_000,
    elapsedSec: i * 30,
    hr: i >= 28 && i <= 34 ? null : 104 + Math.round(36 * Math.abs(Math.sin(i / 5))),
  })).filter((sample) => sample.hr != null);
  const model = buildActivityDetailModel(state, activity, state.activityRecordings.fit_abcdef12, { samples: denseSamples });
  const allRows = model.physiology.strength.exerciseBreakdown.flatMap((group) => group.sets);
  assert.equal(allRows.length, 40);
  assert.equal(model.physiology.setMarkers.length, 40);
  assert.ok(allRows.some((row) => row.nearbyHR === null), 'missing sensor window leaves honest no-sample cells');
  assert.ok(allRows.some((row) => row.nearbyHR && Number.isFinite(row.nearbyHR.bpm)));
  const config = buildActivityChartConfig(model, 'hr');
  const chartMarkers = config.markers.filter((marker) => marker.kind === 'set');
  assert.equal(chartMarkers.length, 40);
  assert.ok(chartMarkers.some((marker) => marker.pointIndex == null));
  const html = renderActivityDetailHTML(model, { chartField: 'hr' });
  assert.equal((html.match(/data-ichart-marker="/g) || []).length, 40);
  assert.match(html, /Single-Arm Landmine Contra-Lateral Split Squat/);
  assert.doesNotMatch(html, /no sample ±/, 'no-sample wording is limited to progressive disclosure');
  assert.match(html, /Set details &amp; measurements/);
  assert.match(html, /class="ichart__marker-chip"/);
  assert.doesNotMatch(html, /<script/i);
});

test('recap and Garmin share measurements are enriched only when genuinely linked and selective', () => {
  const state = mkState();
  state.weeks['1'].attachedRecordingId = 'fit_abcdef12';
  const summary = buildRecapGarminSummary(state, '1', 'mon', { kind: 'strength' });
  assert.equal(summary.linked, true);
  assert.equal(summary.provider, 'garmin');
  assert.equal(summary.workingSets, undefined, 'strength summary lives under .strength');
  assert.equal(summary.strength.workingSets, 4);
  assert.equal(summary.strength.avgRir, 2.3);
  assert.equal(summary.calories, 386);
  const recap = buildSessionRecap(state, '1', 'mon');
  assert.equal(recap.garmin.linked, true);
  const linkedShare = buildActivityShareModel(state, activity, state.activityRecordings.fit_abcdef12, { samples });
  assert.deepEqual(linkedShare.garminMetrics, [], 'extra Garmin measurements are off by default');
  const optedIn = buildActivityShareModel(state, activity, state.activityRecordings.fit_abcdef12, { samples }, { includeGarmin: true });
  assert.ok(optedIn.garminMetrics.some((metric) => metric.label === 'Max HR'));
  assert.ok(optedIn.metrics.some((metric) => metric.label === 'Aerobic TE'));
  assert.ok(optedIn.garminMetrics.some((metric) => metric.label === 'Active calories'));
  assert.ok(optedIn.garminMetrics.some((metric) => metric.label === 'Working sets'));
  assert.ok(optedIn.garminMetrics.some((metric) => metric.label === 'Avg RIR') === false, 'RIR is not a Garmin measurement');
  assert.equal(linkedShare.privacy.routeIncluded, false);
  assert.equal(JSON.stringify(linkedShare).includes('Good session'), false);
});

test('completed-set timestamps round-trip through import validation and reject invalid values', () => {
  const valid = mkState();
  const validOut = repairImportedState(sanitizeImportedStateDetailed(valid).state).state;
  assert.equal(validOut.weeks['1'].lifts.mon['Barbell Back Squat'][0].completedAt, START + 5 * 60_000);
  const dirty = mkState({ timestamps: false });
  dirty.weeks['1'].lifts.mon['Barbell Back Squat'][0].completedAt = 'not-a-timestamp';
  dirty.weeks['1'].lifts.mon['Bench Press'][0].completedAt = -5;
  const repaired = repairImportedState(sanitizeImportedStateDetailed(dirty).state);
  assert.equal('completedAt' in repaired.state.weeks['1'].lifts.mon['Barbell Back Squat'][0], false);
  assert.equal('completedAt' in repaired.state.weeks['1'].lifts.mon['Bench Press'][0], false);
  assert.ok(repaired.dropped.some((entry) => entry.kind === 'set' && /completed-set timestamp/.test(entry.reason)));
  assert.equal(JSON.stringify(repaired.state.weeks).includes('not-a-timestamp'), false);
});
