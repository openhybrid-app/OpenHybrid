// @ts-check
// =============================================================================
// 0.41.2 — Independent golden calculation suite (Part H)
// Every expected value below is derived independently by hand. Production
// functions are the subject under test, never the source of the expectation.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';
import { calculateSet } from '../js/workout/set-calculator.js';
import { accountStrengthSet, accountStrengthSets } from '../js/workout/volume-accounting.js';
import { setCompletedReps } from '../js/set-utils.js';
import { estimatedE1rm } from '../js/strength/e1rm.js';
import { formatRunPace, _paceFromDistTime } from '../js/workout/run-units.js';
import { upsertManualActivity } from '../js/activities/manual-activities.js';
import { applyStandaloneRecording } from '../js/activities/recordings.js';
import { buildHybridTrainingLoad } from '../js/metrics/hybrid-load.js';
import { dailyTrainingLoadTimeline } from '../js/metrics/training-load.js';
import { normaliseCadenceValue, normaliseFitCadenceEvidence } from '../js/activities/cadence.js';

const state = () => ({
  settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km', exercisePrefs: {} },
  weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  manualActivities: [], schemaVersion: 24,
  bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
});
const complete = (name, fields = {}, fixture = state()) => stampCompletedSet({ c: true, ...fields }, name, fixture);
const volumeOf = (name, fields = {}) => calculateSet(complete(name, fields)).volumeKg;

function recordingFor(fixture, id, { date, activityType = 'hiit', durationSec = 2700, sessionRpe = null, hrZones = null } = {}) {
  const recording = {
    id: `fit_${id.padEnd(8, '0').slice(0, 8)}`, version: 1, source: 'fit',
    title: 'HIIT', originalTitle: 'HIIT', activityType, detectedActivityType: activityType,
    activityTypeSource: 'fit', activityClass: 'activity',
    startTs: Date.parse(`${date}T07:00:00`), localDate: date,
    durationSec, elapsedSec: durationSec, sessionRpe: sessionRpe ?? undefined,
    hrZones: hrZones ? { source: 'fit-session', zones: hrZones } : null,
    streamSummary: { sampleCount: 10, fields: ['hr'] }, provenance: {}, warnings: [],
  };
  applyStandaloneRecording(fixture, recording, {});
  return recording;
}

test('golden 1–2: barbell bench 105 kg × 5 = 525 kg and two 30 kg dumbbells × 10 = 600 kg', () => {
  assert.equal(volumeOf('Barbell Bench Press', { w: '105', r: '5' }), 105 * 5);
  assert.equal(volumeOf('Dumbbell Bench Press', { w: '30', r: '10' }), 30 * 2 * 10);
});

test('golden 3–4: one 20 kg dumbbell × 10 per side = 400 kg; structured unilateral drop = 640 kg', () => {
  assert.equal(volumeOf('Dumbbell One Arm Lunge', { w: '20', r: '10' }), 20 * 10 * 2);
  const convention = catalogueLoadModel('Dumbbell One Arm Lunge');
  const drop = stampCompletedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
    loadModel: convention, loadConvention: convention, c: true,
    segments: [
      { kind: 'drop', w: '20', r: '10', c: true },
      { kind: 'drop', w: '15', r: '8', c: true },
    ],
  }, 'Dumbbell One Arm Lunge', state());
  const calculated = accountStrengthSet(drop);
  assert.equal(calculated.workingVolumeKg, 20 * 10 * 2 + 15 * 8 * 2);
  assert.equal(calculated.workingVolumeKg, 640);
  assert.equal(calculated.workingSet, 1, 'structured parent counts once as a working-set equivalent');
  assert.equal(setCompletedReps(drop), 10 * 2 + 8 * 2);
});

test('golden 5: released golden structured workout = 2,502.5 kg, 60 working reps, 5 working-set equivalents', () => {
  const fixture = state();
  const base = {
    bench1: complete('Barbell Bench Press', { w: '100', r: '5' }, fixture),
    bench2: complete('Barbell Bench Press', { w: '100', r: '4' }, fixture),
    warm: complete('Barbell Bench Press', { w: '60', r: '8', type: 'W' }, fixture),
    db: complete('Dumbbell Bench Press', { w: '20', r: '10' }, fixture),
    squat: complete('Barbell Back Squat', { w: '112.5', r: '5' }, fixture),
  };
  const convention = catalogueLoadModel('og_3339');
  const lungeDrop = stampCompletedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
    loadModel: convention, loadConvention: convention, c: true,
    segments: [
      { kind: 'drop', w: '20', r: '10', c: true },
      { kind: 'drop', w: '15', r: '8', c: true },
    ],
  }, 'Dumbbell One Arm Lunge', fixture);
  const all = [base.warm, base.bench1, base.bench2, base.db, lungeDrop, base.squat];
  const totals = accountStrengthSets(all);
  // Hand derivation:
  // Bench 100×5 + 100×4 = 900 kg (2 sets, 9 reps); warm-up excluded.
  // DB bench 20×2×10 = 400 kg (1 set, 10 reps).
  // One-arm lunge drop (20×10×2)+(15×8×2) = 640 kg (1 working-set equivalent, 36 reps).
  // Squat 112.5×5 = 562.5 kg (1 set, 5 reps).
  assert.equal(totals.workingVolumeKg, 900 + 400 + 640 + 562.5);
  assert.equal(totals.workingVolumeKg, 2502.5);
  const workingReps = all
    .filter((set) => accountStrengthSet(set).working)
    .reduce((sum, set) => sum + setCompletedReps(set), 0);
  assert.equal(workingReps, 9 + 10 + 36 + 5);
  assert.equal(workingReps, 60);
  assert.equal(totals.workingSets, 2 + 1 + 1 + 1);
  assert.equal(totals.workingSets, 5);
  assert.equal(totals.warmupVolumeKg, 60 * 8);
  assert.equal(totals.warmupSets, 1);
});

test('golden 6–7: Epley bench 105 kg × 5 = 122.5 kg; actual single 120 kg = 120 kg', () => {
  assert.ok(Math.abs(estimatedE1rm(105, 5) - 105 * (1 + 5 / 30)) < 1e-9);
  assert.equal(Math.round(estimatedE1rm(105, 5) * 10) / 10, 122.5);
  assert.equal(estimatedE1rm(120, 1), 120, 'a single is the measured load, not +3.3%');
  const benchSingle = calculateSet(complete('Barbell Bench Press', { w: '120', r: '1' }));
  assert.equal(benchSingle.e1rm.value, 120);
  const benchFive = calculateSet(complete('Barbell Bench Press', { w: '105', r: '5' }));
  assert.equal(Math.round(benchFive.e1rm.value * 10) / 10, 122.5);
});

test('golden 8: 3.41 km in 30:23 ≈ 8:55/km', () => {
  const seconds = 30 * 60 + 23;
  const expectedSecondsPerKm = seconds / 3.41; // 534.60 s/km → 8:55 (rounded)
  assert.equal(Math.round(expectedSecondsPerKm), 535);
  const paceString = _paceFromDistTime('3.41', '30:23');
  assert.equal(paceString, '8:55');
  assert.equal(formatRunPace(paceString, 'km'), '8:55 /km');
});

test('golden 9–13: sRPE strength/F45 sessions, two F45 = 720, imported HIIT unrated/rated exactly once', () => {
  const today = '2026-12-20';
  const date = '2026-12-17';

  // 9. Strength 60 min RPE 8 = 480.
  const strength = state();
  strength.weeks['arch:g:s'] = {
    sessionId: 'g_s', dates: { thu: date }, lifts: { thu: { Squat: [{ c: true, w: '100', r: '5' }] } },
    gymRpe: { thu: '8' }, gymStats: { thu: { time: '60:00' } }, runs: {}, runSessions: {},
  };
  assert.equal(buildHybridTrainingLoad(strength, { todayISO: today }).summary.resistanceLoad7, 60 * 8);
  assert.equal(buildHybridTrainingLoad(strength, { todayISO: today }).summary.resistanceLoad7, 480);

  // 10. F45 45 min RPE 8 = 360.
  const f45 = state();
  upsertManualActivity(f45, { activityType: 'functional', localDate: date, durationSec: 45 * 60, rpe: 8, label: 'F45' });
  let model = buildHybridTrainingLoad(f45, { todayISO: today });
  assert.equal(model.summary.cardiovascularRatedLoad7, 45 * 8);
  assert.equal(model.summary.cardiovascularRatedLoad7, 360);
  assert.equal(model.summary.totalCanonicalLoad7, 360);

  // 11. Two F45 sessions = 720, never 1,440.
  upsertManualActivity(f45, { activityType: 'functional', localDate: '2026-12-18', durationSec: 45 * 60, rpe: 8, label: 'F45 2' });
  model = buildHybridTrainingLoad(f45, { todayISO: today });
  assert.equal(model.summary.sessions7, 2);
  assert.equal(model.summary.cardiovascularRatedLoad7, 2 * 360);
  assert.equal(model.summary.totalCanonicalLoad7, 720);
  assert.notEqual(model.summary.totalCanonicalLoad7, 1440);
  assert.equal(dailyTrainingLoadTimeline(f45, { throughDate: today }).reduce((sum, row) => sum + row.load, 0), 720);

  // 12. Imported HIIT with no RPE: 45 conditioning minutes, effort unknown.
  const unrated = state();
  recordingFor(unrated, 'unrated', { date, durationSec: 45 * 60, sessionRpe: null });
  model = buildHybridTrainingLoad(unrated, { todayISO: today });
  assert.equal(model.summary.conditioningMinutes7, 45);
  assert.equal(model.summary.ratedSessions7, 0);
  assert.equal(model.summary.cardiovascularRatedLoad7, 0);
  assert.equal(model.summary.effortCoveragePct, 0);

  // 13. Imported HIIT with RPE 8 = 360 exactly once across timeline and hybrid load.
  const rated = state();
  recordingFor(rated, 'rated', { date, durationSec: 45 * 60, sessionRpe: 8 });
  model = buildHybridTrainingLoad(rated, { todayISO: today });
  assert.equal(model.summary.cardiovascularRatedLoad7, 360);
  assert.equal(model.summary.totalCanonicalLoad7, 360);
  assert.equal(dailyTrainingLoadTimeline(rated, { throughDate: today }).reduce((sum, row) => sum + row.load, 0), 360);
});

test('golden 14–17: HR zone 4 high-intensity, F45 zero running, FIT 84 strides/min → 168 spm, steps/min unchanged', () => {
  const today = '2026-12-20';
  const date = '2026-12-17';

  // 14. HIIT with 10 minutes in zone 4 → 10 high-intensity minutes where zone policy applies.
  const hiit = state();
  recordingFor(hiit, 'zones', {
    date, durationSec: 45 * 60, sessionRpe: 8,
    hrZones: [{ zone: 1, seconds: 300 }, { zone: 2, seconds: 300 }, { zone: 3, seconds: 300 }, { zone: 4, seconds: 600 }],
  });
  const model = buildHybridTrainingLoad(hiit, { todayISO: today });
  assert.equal(model.summary.highIntensityAvailable, true);
  assert.equal(model.summary.highIntensityMinutes7, 10);

  // 15. F45 alone produces zero running distance and minutes.
  const f45 = state();
  upsertManualActivity(f45, { activityType: 'functional', localDate: date, durationSec: 45 * 60, rpe: 8, distanceM: 0 });
  const alone = buildHybridTrainingLoad(f45, { todayISO: today });
  assert.equal(alone.summary.runningMinutes7, 0);
  assert.equal(alone.dimensions.cardiovascular.runMinutes7, 0);
  assert.equal(alone.dimensions.cardiovascular.conditioningMinutes7, 45);

  // 16. Running FIT cadence 84 strides/min = 168 steps/min.
  assert.equal(normaliseCadenceValue(84, 'running', { sourceUnit: 'strides/min' }).value, 168);

  // 17. Explicit steps/min [110,130,131,149] remain unchanged.
  const samples = [110, 130, 131, 149].map((cadence) => ({ cadence }));
  const result = normaliseFitCadenceEvidence({ activityType: 'running', samples, sourceSemantics: { sourceUnit: 'steps/min' } });
  assert.equal(result.applied, false);
  assert.deepEqual(samples.map((sample) => sample.cadence), [110, 130, 131, 149]);
  for (const value of [110, 130, 131, 149]) {
    assert.equal(normaliseCadenceValue(value, 'running', { sourceUnit: 'steps/min' }).value, value);
  }
});
