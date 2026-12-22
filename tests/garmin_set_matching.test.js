// =============================================================================
// LINKED GARMIN STRENGTH — AUTHORITATIVE SET PRESENTATION AND DURATION MATCHING
//
// Pins bounded owner correction: real OpenHybrid exercise names group compact
// tabular sets; authoritative reps/weights/set types/RIR stay visible; genuine
// Garmin active-set durations attach only through reliable evidence; raw
// numeric Garmin categories never reach the user interface; ambiguous, missed
// and additional Garmin sets stay unassigned; rest intervals stay separate.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLinkedStrengthSetsFixture } from '../scripts/lib/connected-athlete-hr-fixture.mjs';
import { buildActivityDetailModel, renderActivityDetailHTML, buildActivityChartConfig } from '../js/activities/activity-detail.js';

const START = Date.parse('2026-12-21T07:00:00Z');

function activeAt(completionTs, { duration, offsetMs = 5000, repetitions, weightKg, category = '4294836239' }) {
  return {
    startTs: completionTs - offsetMs - duration * 1000,
    elapsedSec: null,
    durationSec: duration,
    repetitions,
    weightKg,
    setType: 'active',
    category,
    categorySubtype: null,
    exerciseName: null,
  };
}

function restAt(startTs, durationSec, category = '524286') {
  return {
    startTs,
    durationSec,
    repetitions: 0,
    weightKg: 0,
    setType: 'rest',
    category,
    categorySubtype: null,
    exerciseName: null,
  };
}

function buildCase({ lifts, liftOrder = Object.keys(lifts), recordedSets = [], samples = [], durationSec = 3600, notes = '' }) {
  const recordingId = 'fit_abcdef12';
  const state = {
    schemaVersion: 22,
    currentWeek: '1',
    activeProgramId: 'test_program',
    activeActivationId: 'act_test',
    settings: { sex: 'male', name: 'Synthetic Athlete', onboardingComplete: true, theme: 'dark', weightUnit: 'kg', distanceUnit: 'km' },
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
    activityTitles: {}, activityTypeOverrides: {},
    activityRecordings: {
      [recordingId]: {
        id: recordingId, version: 1, source: 'fit', originalTitle: 'Strength', title: 'Strength',
        activityType: 'strength', detectedActivityType: 'strength', activityTypeSource: 'fit',
        localDate: '2026-12-21', startTs: START, timeZoneOffsetMinutes: 0,
        endTs: START + durationSec * 1000, durationSec, elapsedSec: durationSec,
        avgHR: 132, maxHR: 164, activeCalories: 310, calories: 350,
        aerobicTrainingEffect: 2.5, anaerobicTrainingEffect: 1.6,
        device: { model: 'Forerunner 255 Music' },
        streamSummary: { sampleCount: samples.length, fields: ['hr'] },
        provenance: {}, warnings: [], notes: '',
        attachmentKind: 'supplementary', attachedWeekKey: '1', attachedDay: 'mon', linkedActivityId: 'strength:1:mon',
        provider: { provider: 'garmin', activityId: '7777', sourceDeleted: false },
      },
    },
    weeks: {
      '1': {
        activationId: 'act_test', programId: 'test_program', sessionId: 's1', sessionTitle: 'Strength A',
        dates: { mon: '2026-12-21' },
        lifts: { mon: lifts }, liftOrder: { mon: liftOrder }, liftMeta: { mon: {} },
        gymStats: { mon: { time: '60:00', startTs: START, finishedAt: START + durationSec * 1000 } },
        notes: { mon: notes }, gymRpe: { mon: '8' }, sessionStatus: { mon: 'finished' },
        sessionSummary: { mon: { finishedAt: new Date(START + durationSec * 1000).toISOString() } },
        attachedRecordingId: recordingId,
        runs: {}, runSessions: {},
      },
    },
  };
  const activity = {
    id: 'strength:1:mon', kind: 'strength', week: '1', day: 'mon', localDate: '2026-12-21',
    title: 'Strength A', activityType: 'strength', exercises: liftOrder,
    workingSets: Object.values(lifts).reduce((sum, sets) => sum + sets.filter((set) => set.c && set.type !== 'W' && set.r).length, 0),
    volume: 0, durationSeconds: durationSec, recordingId,
  };
  const recording = state.activityRecordings[recordingId];
  const stream = { samples, sets: recordedSets };
  return { state, activity, recording, stream };
}

test('realistic 12-working-set linked workout preserves grouped sets, matched durations and rest intervals', () => {
  const f = buildLinkedStrengthSetsFixture();
  const liftsBefore = JSON.stringify(f.state.weeks['5'].lifts);
  const model = buildActivityDetailModel(f.state, f.activity, f.recording, f.stream);
  assert.equal(model.physiology.strength.workingSets, 12);
  assert.equal(model.physiology.strength.warmupSets, 1);
  const match = model.physiology.recordedSetMatch;
  assert.equal(match.activeSetCount, 13);
  assert.equal(match.restIntervalCount, 12);
  assert.equal(match.timestampMatched, 13);
  assert.equal(match.sequenceMatched, 0);
  assert.equal(match.matchedCount, 13);
  assert.deepEqual(match.unassignedActiveSets, []);
  assert.equal(match.restIntervals.length, 12);
  assert.deepEqual(match.restIntervals.map((entry) => entry.durationSec), f.expected.restDurations);
  assert.ok(match.restIntervals.every((entry) => entry.durationSec > 60), 'realistic rest intervals are retained');

  const groups = model.physiology.strength.exerciseBreakdown;
  assert.deepEqual(groups.map((group) => group.exercise), ['Barbell Back Squat', 'Barbell Bench Press', 'Barbell Row']);
  for (const group of groups) {
    assert.deepEqual(group.sets.map((row) => row.recordedDurationSec), f.expected.durations[group.exercise]);
  }
  assert.equal(groups[0].sets[0].kind, 'warmup');
  assert.equal(groups[0].sets[0].typeLabel, 'Warm-up');
  assert.equal(groups[0].sets[1].typeLabel, 'Working');
  assert.deepEqual(
    groups.map((group) => group.sets.reduce((sum, row) => sum + (row.recordedDurationSec || 0), 0)),
    [185, 131, 162],
  );
  // Garmin durations are kept separate from the elapsed time between logged
  // OpenHybrid set completions (which also includes each set itself).
  assert.deepEqual(model.physiology.betweenSetGaps.intervalsSec.slice(0, 3), [180, 180, 180]);
  assert.notDeepEqual(groups[0].sets[1].recordedDurationSec, model.physiology.betweenSetGaps.intervalsSec[0]);
  assert.equal(JSON.stringify(f.state.weeks['5'].lifts), liftsBefore, 'matching never overwrites authoritative strength data');

  const html = renderActivityDetailHTML(model, { chartField: 'hr' });
  assert.equal((html.match(/data-label="Set"/g) || []).length, 13);
  assert.match(html, /<h4>Barbell Back Squat<\/h4>/);
  assert.match(html, /<h4>Barbell Bench Press<\/h4>/);
  assert.match(html, /<h4>Barbell Row<\/h4>/);
  assert.match(html, /<td data-label="Weight">100 kg<\/td>/);
  assert.match(html, /<td data-label="RIR">2<\/td>/);
  assert.match(html, /<tr class="is-warmup">/);
  assert.match(html, /<td data-label="Weight">60 kg<\/td>/);
  assert.match(html, /<td data-label="RIR">—<\/td>/);
  assert.match(html, /<th scope="col">Time<\/th>/);
  assert.match(html, /Garmin duration 0:40/);
  assert.match(html, /Completed 06:06/);
  assert.match(html, /Garmin recording data · 12 rest intervals/);
  assert.match(html, /Garmin rest intervals/);
  assert.match(html, /nearest set completion within ±\d+ s sampling tolerance/);
  assert.match(html, /not a set average or peak/);
  assert.doesNotMatch(html, /4294836239|524286|Category/i, 'raw numeric Garmin categories never enter the user interface');
  assert.doesNotMatch(html, />\s*Active\s*</, 'no redundant Active labels');
  assert.doesNotMatch(html, /Recorded sets/);
  assert.equal(buildActivityChartConfig(model, 'hr').markers.filter((marker) => marker.kind === 'set').length, 12);
});

test('missed and additional Garmin sets use timestamp/load evidence rather than array position', () => {
  const completions = [1, 3, 5, 7].map((minute) => START + minute * 60_000);
  const f = buildCase({
    lifts: {
      'Back Squat': [
        { c: true, w: '100', r: '5', rir: 2, completedAt: completions[0] },
        { c: true, w: '110', r: '5', rir: 2, completedAt: completions[1] },
        { c: true, w: '120', r: '5', rir: 2, completedAt: completions[2] },
        { c: true, w: '130', r: '5', rir: 2, completedAt: completions[3] },
      ],
    },
    recordedSets: [
      // Deliberately out of chronological order in the stored stream.
      activeAt(completions[2], { duration: 35, repetitions: 5, weightKg: 120 }),
      activeAt(completions[0], { duration: 30, repetitions: 5, weightKg: 100 }),
      activeAt(completions[3], { duration: 40, repetitions: 5, weightKg: 130 }),
      // Additional watch-recorded set with no matching logged set.
      activeAt(completions[3] + 120_000, { duration: 45, repetitions: 5, weightKg: 140 }),
    ],
  });
  const model = buildActivityDetailModel(f.state, f.activity, f.recording, f.stream);
  const match = model.physiology.recordedSetMatch;
  assert.equal(match.timestampMatched, 3);
  assert.deepEqual(model.physiology.strength.exerciseBreakdown[0].sets.map((row) => row.recordedDurationSec), [30, null, 35, 40]);
  assert.equal(match.unassignedActiveSets.length, 1);
  assert.deepEqual(
    [match.unassignedActiveSets[0].durationSec, match.unassignedActiveSets[0].repetitions, match.unassignedActiveSets[0].weightKg],
    [45, 5, 140],
  );
  const html = renderActivityDetailHTML(model);
  assert.equal((html.match(/No confident set association/g) || []).length, 1, 'only the missed set omits a watch duration');
  assert.match(html, /Unassigned Garmin sets/);
  assert.match(html, /1 unassigned set/);
  assert.match(html, /0:45/);
  assert.doesNotMatch(html, /4294836239|524286|Category/i);
});

test('warm-ups, drop sets, AMRAP sets and rest intervals are distinguished correctly', () => {
  const times = [1, 3, 5].map((minute) => START + minute * 60_000);
  const recordedSets = [
    activeAt(times[0], { duration: 20, repetitions: 10, weightKg: 20 }),
    restAt(times[0], 60),
    activeAt(times[1], { duration: 30, repetitions: 8, weightKg: 24 }),
    restAt(times[1], 75),
    activeAt(times[2], { duration: 35, repetitions: 12, weightKg: 24 }),
  ];
  const f = buildCase({
    lifts: {
      'Goblet Squat': [
        { c: true, w: '20', r: '10', type: 'W', completedAt: times[0] },
        { c: true, w: '24', r: '8', type: 'D', rir: 1, completedAt: times[1] },
        { c: true, w: '24', r: '12', type: 'F', rir: 0, completedAt: times[2] },
      ],
    },
    recordedSets,
  });
  const model = buildActivityDetailModel(f.state, f.activity, f.recording, f.stream);
  const rows = model.physiology.strength.exerciseBreakdown[0].sets;
  assert.deepEqual(rows.map((row) => row.typeLabel), ['Warm-up', 'Drop', 'AMRAP']);
  assert.deepEqual(rows.map((row) => row.recordedDurationSec), [20, 30, 35]);
  const match = model.physiology.recordedSetMatch;
  assert.equal(match.activeSetCount, 3);
  assert.equal(match.restIntervalCount, 2);
  assert.deepEqual(match.restIntervals.map((entry) => entry.durationSec), [60, 75]);
  assert.equal(match.unassignedActiveSets.length, 0, 'rest messages never consume logged-set matches');
  const html = renderActivityDetailHTML(model);
  assert.match(html, /aria-label="Warm-up set"/);
  assert.match(html, /<td data-label="Weight">20 kg<\/td>/);
  assert.match(html, /<td data-label="RIR">—<\/td>/);
  assert.match(html, /aria-label="Drop set"/);
  assert.match(html, /<td data-label="Weight">24 kg<\/td>/);
  assert.match(html, /<td data-label="RIR">1<\/td>/);
  assert.match(html, /aria-label="AMRAP set"/);
  assert.match(html, /<td data-label="RIR">0<\/td>/);
  assert.match(html, /Garmin rest intervals/);
  assert.match(html, /Rest 1/);
  assert.match(html, /Rest 2/);
  assert.match(html, /0:20/);
  assert.match(html, /1:00/);
  assert.match(html, /1:15/);
  assert.doesNotMatch(html, />\s*Active\s*</);
});

test('supersets, per-hand load conventions and inconsistent Garmin rep detection match by reliable evidence', () => {
  const times = [1, 2, 3, 4].map((minute) => START + minute * 60_000);
  const f = buildCase({
    liftOrder: ['Dumbbell Bench Press', 'Cable Row'],
    lifts: {
      'Dumbbell Bench Press': [
        { c: true, w: '12.5', r: '8', rir: 2, basis: 'each', completedAt: times[0] },
        { c: true, w: '12.5', r: '8', rir: 2, basis: 'each', completedAt: times[2] },
      ],
      'Cable Row': [
        { c: true, w: '45', r: '10', rir: 2, completedAt: times[1] },
        { c: true, w: '45', r: '10', rir: 2, completedAt: times[3] },
      ],
    },
    recordedSets: [
      // Garmin records both dumbbells (25 kg) while OpenHybrid stores one
      // implement per hand (12.5 kg); the user-facing load stays 12.5 kg.
      activeAt(times[0], { duration: 30, repetitions: 8, weightKg: 25 }),
      activeAt(times[1], { duration: 32, repetitions: 10, weightKg: 45 }),
      // Garmin rep detection is wrong here (2 vs logged 8), but the close
      // timestamp and compatible load still identify the set; logged reps win.
      activeAt(times[2], { duration: 34, repetitions: 2, weightKg: 25 }),
      activeAt(times[3], { duration: 36, repetitions: 10, weightKg: 45 }),
    ],
  });
  const model = buildActivityDetailModel(f.state, f.activity, f.recording, f.stream);
  const groups = model.physiology.strength.exerciseBreakdown;
  assert.deepEqual(groups.map((group) => [group.exercise, group.sets.map((row) => row.recordedDurationSec)]), [
    ['Dumbbell Bench Press', [30, 34]],
    ['Cable Row', [32, 36]],
  ]);
  assert.equal(model.physiology.recordedSetMatch.unassignedActiveSets.length, 0);
  assert.equal(model.physiology.strength.exerciseBreakdown[0].sets[0].recordedDurationEvidence.loadConventionDifference, true);
  assert.equal(model.physiology.strength.exerciseBreakdown[0].sets[1].recordedDurationEvidence.repsMismatch, true);
  const html = renderActivityDetailHTML(model);
  assert.equal((html.match(/<td data-label="Weight">12\.5 kg each<\/td>/g) || []).length, 2);
  assert.match(html, /<td data-label="Weight">45 kg<\/td>/);
  assert.match(html, /Dumbbell Bench Press · 1/);
  assert.doesNotMatch(html, /25 kg/);
  assert.doesNotMatch(html, /2 reps/);
});

test('ambiguous, conflicting or position-only associations omit the uncertain duration and stay unassigned', () => {
  const timestamp = START + 60_000;
  // Two near-identical Garmin candidates for one logged set -> ambiguous.
  const ambiguous = buildCase({
    lifts: { Squat: [{ c: true, w: '100', r: '5', rir: 2, completedAt: timestamp }] },
    recordedSets: [
      activeAt(timestamp - 5_000, { duration: 30, repetitions: 5, weightKg: 100 }),
      activeAt(timestamp - 10_000, { duration: 31, repetitions: 5, weightKg: 100 }),
    ],
  });
  const ambiguousModel = buildActivityDetailModel(ambiguous.state, ambiguous.activity, ambiguous.recording, ambiguous.stream);
  assert.equal(ambiguousModel.physiology.strength.exerciseBreakdown[0].sets[0].recordedDurationSec, null);
  assert.equal(ambiguousModel.physiology.recordedSetMatch.matchedCount, 0);
  assert.equal(ambiguousModel.physiology.recordedSetMatch.unassignedActiveSets.length, 2);
  const ambiguousHtml = renderActivityDetailHTML(ambiguousModel);
  assert.doesNotMatch(ambiguousHtml, /<th scope="col">Time<\/th>/, 'no uncertain duration column is invented');
  assert.doesNotMatch(ambiguousHtml, /<td data-label="Time">[^—<]*\d/, 'no uncertain watch duration is shown');
  assert.match(ambiguousHtml, /2 unassigned sets/);
  assert.match(ambiguousHtml, /Unassigned Garmin sets/);

  // Incompatible load evidence rejects even a close timestamp.
  const conflict = buildCase({
    lifts: { Squat: [{ c: true, w: '100', r: '5', rir: 2, completedAt: timestamp }] },
    recordedSets: [activeAt(timestamp - 5_000, { duration: 30, repetitions: 5, weightKg: 70 })],
  });
  const conflictModel = buildActivityDetailModel(conflict.state, conflict.activity, conflict.recording, conflict.stream);
  assert.equal(conflictModel.physiology.strength.exerciseBreakdown[0].sets[0].recordedDurationSec, null);
  assert.equal(conflictModel.physiology.recordedSetMatch.unassignedActiveSets.length, 1);

  // No timestamps on either side: equal count + compatible reps/load in
  // chronological order is reliable; a swapped/conflicting order is not
  // blindly paired by array position.
  const noTimestamps = {
    lifts: { Squat: [{ c: true, w: '100', r: '5' }, { c: true, w: '120', r: '5' }] },
    recordedSets: [
      { durationSec: 30, repetitions: 5, weightKg: 100, setType: 'active', category: '4294836239' },
      { durationSec: 35, repetitions: 5, weightKg: 120, setType: 'active', category: '4294836239' },
    ],
  };
  const sequenceOk = buildCase(noTimestamps);
  const sequenceModel = buildActivityDetailModel(sequenceOk.state, sequenceOk.activity, sequenceOk.recording, sequenceOk.stream);
  assert.equal(sequenceModel.physiology.recordedSetMatch.sequenceMatched, 2);
  assert.deepEqual(sequenceModel.physiology.strength.exerciseBreakdown[0].sets.map((row) => row.recordedDurationSec), [30, 35]);
  assert.equal(sequenceModel.physiology.strength.exerciseBreakdown[0].sets[0].recordedDurationEvidence.method, 'sequence');

  const swapped = buildCase({
    lifts: noTimestamps.lifts,
    recordedSets: [
      { durationSec: 35, repetitions: 5, weightKg: 120, setType: 'active', category: '4294836239' },
      { durationSec: 30, repetitions: 5, weightKg: 100, setType: 'active', category: '4294836239' },
    ],
  });
  const swappedModel = buildActivityDetailModel(swapped.state, swapped.activity, swapped.recording, swapped.stream);
  assert.equal(swappedModel.physiology.recordedSetMatch.matchedCount, 0);
  assert.equal(swappedModel.physiology.strength.exerciseBreakdown[0].sets[0].recordedDurationSec, null);
  assert.equal(swappedModel.physiology.recordedSetMatch.unassignedActiveSets.length, 2);
  const swappedHtml = renderActivityDetailHTML(swappedModel);
  assert.doesNotMatch(swappedHtml, /<th scope="col">Time<\/th>/, 'no uncertain duration column is invented');
  assert.doesNotMatch(swappedHtml, /<td data-label="Time">[^—<]*\d/, 'no uncertain watch duration is shown');
  assert.match(swappedHtml, /2 unassigned sets/);
  assert.match(swappedHtml, /Unassigned Garmin sets/);
});
