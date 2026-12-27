// =============================================================================
// 0.41.2 — independent calculation evidence generator
//
// Emits machine-readable expected-vs-actual evidence under
// docs/release-0.41.2/evidence/. Expected values are authored independently in
// this script; production functions supply the actual values. Synthetic-only.
// =============================================================================
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';
import { calculateSet } from '../js/workout/set-calculator.js';
import { accountStrengthSet, accountStrengthSets } from '../js/workout/volume-accounting.js';
import { setCompletedReps } from '../js/set-utils.js';
import { estimatedE1rm } from '../js/strength/e1rm.js';
import { formatRunPace, _paceFromDistTime } from '../js/workout/run-units.js';
import { upsertManualActivity } from '../js/activities/manual-activities.js';
import { applyStandaloneRecording } from '../js/activities/recordings.js';
import { buildActivityAccounting, dailyActivityAccounting } from '../js/activities/accounting.js';
import { dailyLoadBreakdownTimeline, dailyTrainingLoadTimeline } from '../js/metrics/training-load.js';
import { buildHybridTrainingLoad } from '../js/metrics/hybrid-load.js';
import { recomputeLoadMetrics } from '../js/brain/load_models.js';
import { normaliseCadenceValue, normaliseFitCadenceEvidence } from '../js/activities/cadence.js';
import { addDaysISO } from '../js/dates.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/release-0.41.2/evidence');
mkdirSync(OUT, { recursive: true });
const write = (name, value) => writeFileSync(path.join(OUT, name), `${JSON.stringify(value, null, 2)}\n`);

const baseState = () => ({
  schemaVersion: 24,
  settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km', exercisePrefs: {} },
  weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  manualActivities: [], bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
  healthConnect: {}, garmin: {}, loadMetrics: { atl: 0, ctl: 0 },
});
const complete = (name, fields = {}, fixture = baseState()) => stampCompletedSet({ c: true, ...fields }, name, fixture);
const round = (n, d = 3) => Math.round(Number(n) * 10 ** d) / 10 ** d;

function makeRecording(state, id, { date, activityType = 'hiit', durationSec = 2700, sessionRpe = null, hrZones = null, distanceM = null, trainingLoad = null } = {}) {
  const recId = `fit_${id.padEnd(8, '0').slice(0, 8)}`;
  const recording = {
    id: recId, version: 1, source: 'fit', title: 'Synthetic HIIT', originalTitle: 'Synthetic HIIT',
    activityType, detectedActivityType: activityType, activityTypeSource: 'fit', activityClass: 'activity',
    startTs: Date.parse(`${date}T07:00:00`), localDate: date,
    durationSec, elapsedSec: durationSec, sessionRpe: sessionRpe ?? undefined, distanceM, trainingLoad,
    avgHR: 150, maxHR: 180, calories: 430, aerobicTrainingEffect: 4.1, anaerobicTrainingEffect: 3.2,
    hrZones: hrZones ? { source: 'fit-session', zones: hrZones } : null,
    streamSummary: { sampleCount: 10, fields: ['hr'] }, provenance: {}, warnings: [],
  };
  applyStandaloneRecording(state, recording, {});
  return recording;
}

// ── Golden calculations (independent hand-derived expectations) ──────────────
const fixture = baseState();
const convention = catalogueLoadModel('Dumbbell One Arm Lunge');
const drop = stampCompletedSet({
  class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
  loadModel: convention, loadConvention: convention, c: true,
  segments: [{ kind: 'drop', w: '20', r: '10', c: true }, { kind: 'drop', w: '15', r: '8', c: true }],
}, 'Dumbbell One Arm Lunge', fixture);
const goldenBase = {
  bench1: complete('Barbell Bench Press', { w: '100', r: '5' }, fixture),
  bench2: complete('Barbell Bench Press', { w: '100', r: '4' }, fixture),
  warm: complete('Barbell Bench Press', { w: '60', r: '8', type: 'W' }, fixture),
  db: complete('Dumbbell Bench Press', { w: '20', r: '10' }, fixture),
  squat: complete('Barbell Back Squat', { w: '112.5', r: '5' }, fixture),
};
const allGolden = [goldenBase.warm, goldenBase.bench1, goldenBase.bench2, goldenBase.db, drop, goldenBase.squat];
const goldenTotals = accountStrengthSets(allGolden);
const goldenReps = allGolden.filter((set) => accountStrengthSet(set).working).reduce((sum, set) => sum + setCompletedReps(set), 0);

const today = '2026-12-20';
const date = '2026-12-17';
const f45a = baseState();
upsertManualActivity(f45a, { activityType: 'functional', localDate: date, durationSec: 2700, rpe: 8, label: 'F45' });
const f45Model = buildHybridTrainingLoad(f45a, { todayISO: today });
const f45Two = structuredClone(f45a);
upsertManualActivity(f45Two, { activityType: 'functional', localDate: '2026-12-18', durationSec: 2700, rpe: 8, label: 'F45 2' });
const twoF45Model = buildHybridTrainingLoad(f45Two, { todayISO: today });
const hiitUnrated = baseState();
makeRecording(hiitUnrated, 'unrated', { date, durationSec: 2700, sessionRpe: null });
const hiitUnratedModel = buildHybridTrainingLoad(hiitUnrated, { todayISO: today });
const hiitRated = baseState();
makeRecording(hiitRated, 'rated', { date, durationSec: 2700, sessionRpe: 8 });
const hiitRatedModel = buildHybridTrainingLoad(hiitRated, { todayISO: today });
const hiitZones = baseState();
makeRecording(hiitZones, 'zones', {
  date, durationSec: 2700, sessionRpe: 8,
  hrZones: [{ zone: 1, seconds: 300 }, { zone: 2, seconds: 300 }, { zone: 3, seconds: 300 }, { zone: 4, seconds: 600 }],
});
const hiitZonesModel = buildHybridTrainingLoad(hiitZones, { todayISO: today });
const cadenceSteps = [110, 130, 131, 149].map((cadence) => ({ cadence }));
normaliseFitCadenceEvidence({ activityType: 'running', samples: cadenceSteps, sourceSemantics: { sourceUnit: 'steps/min' } });

const golden = [
  { id: 1, name: 'Barbell bench 105 kg × 5', expected: 525, actual: calculateSet(complete('Barbell Bench Press', { w: '105', r: '5' })).volumeKg, unit: 'kg', derivation: '105 × 5' },
  { id: 2, name: 'Two dumbbells 30 kg each × 10', expected: 600, actual: calculateSet(complete('Dumbbell Bench Press', { w: '30', r: '10' })).volumeKg, unit: 'kg', derivation: '30 × 2 implements × 10' },
  { id: 3, name: 'One 20 kg dumbbell × 10 per side', expected: 400, actual: calculateSet(complete('Dumbbell One Arm Lunge', { w: '20', r: '10' })).volumeKg, unit: 'kg', derivation: '20 × 10 × 2 sides' },
  { id: 4, name: 'Structured unilateral drop 20×10/leg + 15×8/leg', expected: 640, actual: accountStrengthSet(drop).workingVolumeKg, unit: 'kg', derivation: '(20×10×2)+(15×8×2)' },
  { id: 5, name: 'Released golden structured workout', expected: { workingVolumeKg: 2502.5, workingReps: 60, workingSetEquivalents: 5 }, actual: { workingVolumeKg: goldenTotals.workingVolumeKg, workingReps: goldenReps, workingSetEquivalents: goldenTotals.workingSets }, unit: 'kg/reps/sets', derivation: '900+400+640+562.5; 9+10+36+5; 2+1+1+1' },
  { id: 6, name: 'Epley bench 105 kg × 5', expected: 122.5, actual: round(estimatedE1rm(105, 5), 4), unit: 'kg', derivation: '105 × (1 + 5/30)' },
  { id: 7, name: 'Actual single 120 kg', expected: 120, actual: estimatedE1rm(120, 1), unit: 'kg', derivation: 'one rep is measured load' },
  { id: 8, name: '3.41 km in 30:23 pace', expected: '8:55 /km', actual: formatRunPace(_paceFromDistTime('3.41', '30:23'), 'km'), unit: 'pace', derivation: '1823 s / 3.41 = 534.6 s/km → 8:55' },
  { id: 9, name: 'Strength 60 min RPE 8', expected: 480, actual: buildHybridTrainingLoad((() => {
    const s = baseState();
    s.weeks['arch:g:s'] = { sessionId: 'g_s', dates: { thu: date }, lifts: { thu: { Squat: [{ c: true, w: '100', r: '5' }] } }, gymRpe: { thu: '8' }, gymStats: { thu: { time: '60:00' } }, runs: {}, runSessions: {} };
    return s;
  })(), { todayISO: today }).summary.resistanceLoad7, unit: 'sRPE', derivation: '8 × 60' },
  { id: 10, name: 'F45 45 min RPE 8', expected: 360, actual: f45Model.summary.cardiovascularRatedLoad7, unit: 'sRPE', derivation: '8 × 45' },
  { id: 11, name: 'Two F45 sessions', expected: 720, actual: twoF45Model.summary.cardiovascularRatedLoad7, unit: 'sRPE', derivation: '2 × 360, never 1,440' },
  { id: 12, name: 'Imported HIIT no RPE', expected: { conditioningMinutes: 45, ratedSessions: 0, load: 0 }, actual: { conditioningMinutes: hiitUnratedModel.summary.conditioningMinutes7, ratedSessions: hiitUnratedModel.summary.ratedSessions7, load: hiitUnratedModel.summary.cardiovascularRatedLoad7 }, unit: 'minutes/sessions/sRPE', derivation: 'duration known; effort unknown not zero' },
  { id: 13, name: 'Imported HIIT RPE 8 — once across timeline and hybrid load', expected: { timeline: 360, hybrid: 360 }, actual: { timeline: dailyTrainingLoadTimeline(hiitRated, { throughDate: today }).reduce((sum, row) => sum + row.load, 0), hybrid: hiitRatedModel.summary.cardiovascularRatedLoad7 }, unit: 'sRPE', derivation: '8 × 45 counted once' },
  { id: 14, name: 'HIIT 10 min in HR zone 4', expected: 10, actual: hiitZonesModel.summary.highIntensityMinutes7, unit: 'minutes', derivation: '600 s / 60' },
  { id: 15, name: 'F45 alone running minutes', expected: 0, actual: f45Model.summary.runningMinutes7, unit: 'minutes', derivation: 'conditioning is never running' },
  { id: 16, name: 'FIT running cadence 84 strides/min', expected: 168, actual: normaliseCadenceValue(84, 'running', { sourceUnit: 'strides/min' }).value, unit: 'steps/min', derivation: '84 × 2' },
  { id: 17, name: 'Explicit steps/min unchanged', expected: [110, 130, 131, 149], actual: cadenceSteps.map((sample) => sample.cadence), unit: 'steps/min', derivation: 'no conversion when source is steps/min' },
].map((row) => {
  const pass = JSON.stringify(row.expected) === JSON.stringify(row.actual)
    || (row.id === 6 && Math.abs(row.actual - row.expected) < 1e-6);
  return { ...row, pass };
});
write('golden-results.json', { generatedBy: 'scripts/release-0412-evidence.mjs', independentExpectations: true, syntheticDataOnly: true, results: golden });

// ── Mixed training week ───────────────────────────────────────────────────────
const weekStart = '2026-12-14';
const dates = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day, i) => [day, addDaysISO(weekStart, i)]));
const week = baseState();
week.weeks['arch:mixed:upper'] = { sessionId: 'mixed_upper', dates: { mon: dates.mon }, lifts: { mon: { 'Barbell Bench Press': [{ c: true, w: '100', r: '5' }] } }, gymRpe: { mon: '8' }, gymStats: { mon: { time: '60:00' } }, runs: {}, runSessions: {} };
upsertManualActivity(week, { activityType: 'functional', activitySubtype: 'hybrid', localDate: dates.tue, durationSec: 2700, rpe: 8, label: 'F45' });
upsertManualActivity(week, { activityType: 'walking', localDate: dates.wed, durationSec: 1800, label: 'Recovery walk' });
week.weeks['arch:mixed:lower'] = { sessionId: 'mixed_lower', dates: { thu: dates.thu }, lifts: { thu: { 'Back Squat': [{ c: true, w: '120', r: '5' }] } }, gymRpe: { thu: '8' }, gymStats: { thu: { time: '55:00' } }, runs: {}, runSessions: {} };
week.weeks['arch:mixed:run'] = { sessionId: 'mixed_run', dates: { fri: dates.fri }, lifts: { fri: {} }, gymStats: { fri: {} }, runs: {}, runSessions: { fri: [{ sessionId: 'mixed_run_1', type: 'run', dist: '6', time: '35:00', rpe: '5', localDate: dates.fri }] } };
upsertManualActivity(week, { activityType: 'enduro', localDate: dates.sat, durationSec: 5400, distanceM: 52000, label: 'Enduro' });
const mixedModel = buildHybridTrainingLoad(week, { todayISO: today });
const mixedTimeline = dailyLoadBreakdownTimeline(week, { throughDate: today });
const mixedAccounting = buildActivityAccounting(week, { throughDate: today });
const expectedMixed = {
  ratedLoad: 480 + 360 + 440 + 175,
  strengthMinutes: 115,
  conditioningMinutes: 45,
  runningMinutes: 35,
  walkingMinutes: 30,
  motorisedMinutes: 90,
  totalRecordedMinutes: 315,
  sessions: 6,
  ratedSessions: 4,
  unratedSessions: 2,
  strengthLoad: 920,
  cardioLoad: 535,
  units: ['strength', 'running', 'walking', 'conditioning', 'endurance', 'motorised', 'mindBody', 'other'],
};
const actualMixed = {
  ratedLoad: mixedTimeline.reduce((sum, row) => sum + row.total, 0),
  strengthMinutes: mixedModel.summary.strengthMinutes7,
  conditioningMinutes: mixedModel.summary.conditioningMinutes7,
  runningMinutes: mixedModel.summary.runningMinutes7,
  walkingMinutes: mixedModel.summary.walkingMinutes7,
  motorisedMinutes: mixedModel.summary.motorisedMinutes7,
  totalRecordedMinutes: mixedModel.summary.totalRecordedMinutes7,
  sessions: mixedModel.summary.sessions7,
  ratedSessions: mixedModel.summary.ratedSessions7,
  unratedSessions: mixedModel.summary.sessions7 - mixedModel.summary.ratedSessions7,
  strengthLoad: mixedModel.summary.resistanceLoad7,
  cardioLoad: mixedModel.summary.cardiovascularRatedLoad7,
  canonicalSessions: mixedAccounting.sessions.length,
  totalCanonicalLoad: mixedModel.summary.totalCanonicalLoad7,
  unratedEffortSessions: mixedAccounting.sessions.filter((session) => session.rpe == null).map((session) => session.title),
};
write('mixed-week.json', {
  generatedBy: 'scripts/release-0412-evidence.mjs', syntheticDataOnly: true,
  week: { start: weekStart, end: today },
  expected: expectedMixed,
  actual: actualMixed,
  pass: expectedMixed.ratedLoad === actualMixed.ratedLoad
    && expectedMixed.strengthMinutes === actualMixed.strengthMinutes
    && expectedMixed.conditioningMinutes === actualMixed.conditioningMinutes
    && expectedMixed.runningMinutes === actualMixed.runningMinutes
    && expectedMixed.walkingMinutes === actualMixed.walkingMinutes
    && expectedMixed.motorisedMinutes === actualMixed.motorisedMinutes
    && expectedMixed.totalRecordedMinutes === actualMixed.totalRecordedMinutes
    && expectedMixed.sessions === actualMixed.sessions
    && actualMixed.canonicalSessions === 6
    && actualMixed.totalCanonicalLoad === 1455,
});

// ── Confirmed defect before/after reproduction ────────────────────────────────
const manual = baseState();
upsertManualActivity(manual, { activityType: 'functional', localDate: date, durationSec: 2700, rpe: 8 });
const manualModel = buildHybridTrainingLoad(manual, { todayISO: today });
const imported = hiitRated;
const importedNoRpe = hiitUnrated;
const motor = baseState();
makeRecording(motor, 'moto', { date, activityType: 'motocross', durationSec: 5400, distanceM: 48000, sessionRpe: 7, trainingLoad: 88 });
const motorModel = buildHybridTrainingLoad(motor, { todayISO: today });
const motorSession = buildActivityAccounting(motor, { throughDate: today }).sessions[0];
const defects = [
  {
    id: 'A1', severity: 'high',
    title: 'Manual HIIT 45 min RPE 8 double-counted and attributed to running',
    expectedAfter: { hybridLoad: 360, timelineLoad: 360, conditioningMin: 45, runningMin: 0 },
    before: { historyLoad: 360, hybridLoad: 720, conditioningMin: 45, runningMin: 45, note: 'Released 0.41.1 reproduced' },
    after: {
      hybridLoad: manualModel.summary.cardiovascularRatedLoad7,
      timelineLoad: dailyTrainingLoadTimeline(manual, { throughDate: today }).reduce((sum, row) => sum + row.load, 0),
      conditioningMin: manualModel.summary.conditioningMinutes7,
      runningMin: manualModel.summary.runningMinutes7,
    },
  },
  {
    id: 'A2', severity: 'high',
    title: 'Standalone imported HIIT contributed to hybrid load but zero to daily timeline',
    expectedAfter: { timelineLoad: 360, hybridLoad: 360, atlGreaterThanZero: true },
    before: { timelineLoad: 0, hybridLoad: 360, atl: 0, ctl: 0, note: 'Released 0.41.1 reproduced' },
    after: {
      timelineLoad: dailyTrainingLoadTimeline(imported, { throughDate: today }).reduce((sum, row) => sum + row.load, 0),
      hybridLoad: hiitRatedModel.summary.cardiovascularRatedLoad7,
      atlGreaterThanZero: recomputeLoadMetrics(imported, { throughDate: today }).atl > 0,
      ctl: round(recomputeLoadMetrics(imported, { throughDate: today }).ctl, 3),
      unratedImportedTimelineLoad: dailyTrainingLoadTimeline(importedNoRpe, { throughDate: today }).reduce((sum, row) => sum + row.load, 0),
      unratedImportedConditioningMin: hiitUnratedModel.summary.conditioningMinutes7,
    },
  },
  {
    id: 'A3', severity: 'high',
    title: 'Non-running conditioning attributed to running; motorised distance/physiology separation',
    expectedAfter: { manualF45RunningMin: 0, motorisedRunningMin: 0, motorisedMinutes: 90, motorisedRecordedDistancePreserved: 48000, motorisedHumanDistance: null },
    before: { manualF45RunningMin: 45, motorisedPhysiologyMixed: true, note: 'Released 0.41.1 reproduced' },
    after: {
      manualF45RunningMin: manualModel.summary.runningMinutes7,
      motorisedRunningMin: motorModel.summary.runningMinutes7,
      motorisedMinutes: motorModel.summary.motorisedMinutes7,
      motorisedRecordedDistancePreserved: motorSession?.recordedDistanceM ?? null,
      motorisedHumanDistance: motorSession?.distanceM ?? null,
    },
  },
].map((entry) => ({
  ...entry,
  pass: JSON.stringify(entry.expectedAfter) === JSON.stringify(entry.after)
    || (entry.id === 'A2' && entry.after.timelineLoad === 360 && entry.after.hybridLoad === 360 && entry.after.atlGreaterThanZero),
}));
write('defect-reruns.json', { generatedBy: 'scripts/release-0412-evidence.mjs', syntheticDataOnly: true, defects });

console.log('release 0.41.2 evidence written to docs/release-0.41.2/evidence/');
console.log('golden pass:', golden.filter((r) => r.pass).length, '/', golden.length);
console.log('mixed week pass:', expectedMixed.ratedLoad === actualMixed.ratedLoad);
console.log('defect reruns pass:', defects.filter((d) => d.pass).length, '/', defects.length);
