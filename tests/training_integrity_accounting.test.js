// @ts-check
// =============================================================================
// 0.41.2 — Training integrity regression & golden accounting tests
//
// Independent expected results are derived by hand (not by calling the
// production model under test). Covers confirmed 0.41.1 defects A1/A2/A3,
// canonical unified accounting, duplicate reconciliation and the mixed week.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildActivityAccounting, buildCanonicalActivitySessions, dailyActivityAccounting,
  explainActivityContributionsForDate, buildActivityContributionModel,
  normalizeActivitySubtype, findPotentialManualDuplicates,
} from '../js/activities/accounting.js';
import {
  upsertManualActivity, sanitizeManualActivities,
} from '../js/activities/manual-activities.js';
import {
  applyStandaloneRecording, setRecordingUserFields, sanitizeActivityRecordings,
} from '../js/activities/recordings.js';
import { buildActivityHistory } from '../js/activities/model.js';
import { dailyLoadBreakdownTimeline, dailyTrainingLoadTimeline, buildLoadBaselineEvidence } from '../js/metrics/training-load.js';
import { buildHybridTrainingLoad } from '../js/metrics/hybrid-load.js';
import { buildHybridBalance } from '../js/analytics/hybrid-balance.js';
import { buildBalanceModel } from '../js/analytics/balance.js';
import { resolveRange, previousRange } from '../js/analytics/ranges.js';
import { recomputeLoadMetrics } from '../js/brain/load_models.js';
import { buildReadinessSnapshot } from '../js/analytics/readiness.js';
import { normaliseCadenceValue, normaliseFitCadenceEvidence } from '../js/activities/cadence.js';
import { buildActivityDetailModel, renderActivityDetailHTML } from '../js/activities/activity-detail.js';
import { renderActivityContributionHTML } from '../js/activities/contribution-view.js';
import { formatTimerClock } from '../js/activities/conditioning-timer.js';
import { loadMetricsSignature } from '../js/state.js';
import { weeklyDistanceSeries, weeklyPaceSeries } from '../js/metrics/metrics-running.js';
import { addDaysISO } from '../js/dates.js';

const WAY = '2026-12-20'; // Sunday; week starts Monday 2026-12-14
const MON = '2026-12-14';
const dayDates = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
  .map((day, index) => [day, addDaysISO(MON, index)]));

const baseState = () => ({
  schemaVersion: 24,
  settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km', exercisePrefs: {} },
  weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  manualActivities: [], bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
  healthConnect: {}, garmin: {}, loadMetrics: { atl: 0, ctl: 0 },
});

function addStrength(state, date, dayKey, { minutes = 60, rpe = '8', sets = [{ c: true, w: '100', r: '5' }] } = {}) {
  const key = `arch:test:${date}:${dayKey}`;
  state.weeks[key] = {
    sessionId: key, activationId: 'test', programId: 'test',
    dates: { [dayKey]: date },
    lifts: { [dayKey]: { 'Barbell Bench Press': sets } },
    gymRpe: { [dayKey]: rpe },
    gymStats: { [dayKey]: { time: `${minutes}:00` } },
    sessionStatus: { [dayKey]: 'finished' },
    runs: {}, runSessions: {},
  };
  return key;
}

function addRun(state, date, dayKey, { time = '35:00', rpe = '5', dist = '6', type = 'run', activityType = null } = {}) {
  const key = `arch:runs:${date}:${dayKey}`;
  state.weeks[key] = {
    sessionId: key, activationId: 'test', programId: 'test',
    dates: { [dayKey]: date },
    lifts: { [dayKey]: {} }, gymStats: { [dayKey]: {} },
    runs: {}, runSessions: {
      [dayKey]: [{
        sessionId: `run_${date}`, type, dist, time, rpe,
        ...(activityType ? { activityType } : {}),
        localDate: date, startTs: Date.parse(`${date}T07:00:00Z`),
      }],
    },
  };
  return key;
}

function makeRecording(state, id, { date, activityType = 'hiit', durationSec = 2700, sessionRpe = null, title = 'F45 Hollywood', distanceM = null, hrZones = null, trainingLoad = null, startHour = 7, notes = '' } = {}) {
  const recId = `fit_${id.padEnd(8, '0').slice(0, 8)}`;
  const recording = {
    id: recId, version: 1, source: 'fit', title, originalTitle: title,
    activityType, detectedActivityType: activityType, activityTypeSource: 'fit', activityClass: 'activity',
    startTs: Date.parse(`${date}T${String(startHour).padStart(2, '0')}:00:00`), localDate: date,
    durationSec, elapsedSec: durationSec, distanceM, trainingLoad, notes,
    avgHR: 150, maxHR: 180, calories: 430,
    aerobicTrainingEffect: 4.1, anaerobicTrainingEffect: 3.2,
    hrZones: hrZones ? { source: 'fit-session', zones: hrZones } : null,
    streamSummary: { sampleCount: 10, fields: ['hr'] }, device: { model: 'Forerunner' },
    provenance: {}, warnings: [],
    ...(sessionRpe != null ? { sessionRpe } : {}),
  };
  applyStandaloneRecording(state, recording, {});
  return recording;
}

// ── A1: manual activity double counting and attribution ─────────────────────
test('A1 manual HIIT 45 min RPE 8 counts once: 360 load, 45 conditioning minutes, 0 running', () => {
  const state = baseState();
  const saved = upsertManualActivity(state, {
    activityType: 'functional', activitySubtype: 'hybrid', localDate: dayDates.tue,
    durationSec: 45 * 60, rpe: 8, label: 'F45 Hollywood',
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.activity.activitySubtype, 'hybrid');

  const timeline = dailyLoadBreakdownTimeline(state, { throughDate: WAY });
  const day = timeline.find((row) => row.date === dayDates.tue);
  assert.equal(day.total, 360, 'canonical daily sRPE total');
  assert.equal(day.endurance, 360, 'conditioning contributes once to non-strength load');
  assert.equal(day.walkMin, 0);

  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 1);
  assert.equal(model.summary.resistanceLoad7, 0);
  assert.equal(model.summary.cardiovascularRatedLoad7, 360, 'never 720');
  assert.equal(model.summary.totalCanonicalLoad7, 360, 'never 720');
  assert.equal(model.dimensions.internalEffort.perceivedLoad7, 360, 'never 720');
  assert.equal(model.summary.conditioningMinutes7, 45);
  assert.equal(model.summary.conditioningSessions7, 1);
  assert.equal(model.summary.runningMinutes7, 0, 'conditioning is never attributed to running');
  assert.equal(model.summary.nonWalkEnduranceMinutes7, 0);
  assert.equal(model.summary.walkingMinutes7, 0);
  assert.equal(model.summary.motorisedMinutes7, 0);
  assert.equal(model.summary.totalRecordedMinutes7, 45);
  assert.equal(model.summary.ratedSessions7, 1);
  assert.equal(model.summary.hardSessions7, 1);
  assert.equal(model.summary.effortCoveragePct, 100);
  assert.equal(model.dimensions.cardiovascular.runMinutes7, 0);
  assert.equal(model.dimensions.cardiovascular.conditioningMinutes7, 45);
  assert.equal(model.series.daily7.find((row) => row.date === dayDates.tue).cardioLoad, 360);
});

test('A1 equivalent manual conditioning types (functional, HIIT, cycling, motocross) never double count or become running', () => {
  for (const [type, expected] of [
    ['functional', { cond: 45, run: 0, endur: 0, motor: 0 }],
    ['hiit', { cond: 45, run: 0, endur: 0, motor: 0 }],
    ['cycling', { cond: 0, run: 0, endur: 45, motor: 0 }],
    ['motocross', { cond: 0, run: 0, endur: 0, motor: 45 }],
  ]) {
    const state = baseState();
    upsertManualActivity(state, {
      activityType: type, localDate: dayDates.tue, durationSec: 45 * 60, rpe: 8,
      distanceM: type === 'motocross' ? 30000 : type === 'cycling' ? 20000 : 0,
    });
    const model = buildHybridTrainingLoad(state, { todayISO: WAY });
    assert.equal(model.summary.sessions7, 1, `${type}: one session`);
    assert.equal(model.summary.totalCanonicalLoad7, 360, `${type}: sRPE counted once`);
    assert.equal(model.summary.cardiovascularRatedLoad7, type === 'motocross' ? 0 : 360, `${type}: cardio excludes motorised`);
    assert.equal(model.dimensions.internalEffort.perceivedLoad7, type === 'cycling' ? 360 : (type === 'motocross' ? 360 : 360), `${type}: perceived load once`);
    assert.equal(model.summary.conditioningMinutes7, expected.cond, `${type}: conditioning minutes`);
    assert.equal(model.summary.runningMinutes7, expected.run, `${type}: running minutes`);
    assert.equal(model.summary.externalEnduranceMinutes7, expected.endur, `${type}: external endurance minutes`);
    assert.equal(model.summary.motorisedMinutes7, expected.motor, `${type}: motorised minutes`);
    assert.equal(model.dimensions.cardiovascular.runMinutes7, 0, `${type}: never running`);
  }
});

// ── A2: imported activity inconsistency ─────────────────────────────────────
test('A2 imported HIIT with RPE 8 contributes 360 once to timeline, ATL/CTL and hybrid load', () => {
  const state = baseState();
  makeRecording(state, 'hiit8', { date: dayDates.tue, activityType: 'hiit', durationSec: 2700, sessionRpe: 8 });

  const timeline = dailyLoadBreakdownTimeline(state, { throughDate: WAY });
  const day = timeline.find((row) => row.date === dayDates.tue);
  assert.equal(day.total, 360, 'underlying training-load timeline now includes imported HIIT');
  assert.equal(day.endurance, 360);
  assert.equal(dailyTrainingLoadTimeline(state, { throughDate: WAY }).find((row) => row.date === dayDates.tue).load, 360);

  const metrics = recomputeLoadMetrics(state, { throughDate: WAY });
  assert.ok(metrics.atl > 0, 'acute load includes imported conditioning');
  assert.ok(metrics.ctl > 0, 'chronic load includes imported conditioning');
  const mondayOnly = recomputeLoadMetrics({ ...state, weeks: { ...state.weeks }, activityRecordings: {} }, { throughDate: WAY });
  // Removing the imported week by removing its recording leaves no activity.
  const withoutRecording = baseState();
  const emptyMetrics = recomputeLoadMetrics(withoutRecording, { throughDate: WAY });
  assert.equal(emptyMetrics.atl, 0);
  assert.ok(metrics.atl > emptyMetrics.atl);
  assert.equal(metrics.atl, Number(metrics.atl));
  void mondayOnly;

  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 1);
  assert.equal(model.summary.cardiovascularRatedLoad7, 360);
  assert.equal(model.summary.totalCanonicalLoad7, 360);
  assert.equal(model.summary.conditioningMinutes7, 45);
  assert.equal(model.summary.conditioningSessions7, 1);
  assert.equal(model.summary.runningMinutes7, 0);
  assert.equal(model.summary.providerTrainingLoad7, 0, 'no provider load invented');

  const baseline = buildLoadBaselineEvidence(state, { throughDate: WAY });
  assert.equal(baseline.loadedDays, 1, 'imported conditioned session contributes baseline evidence');
});

test('A2 imported HIIT with no RPE keeps 45 conditioning minutes and effort unknown (no fabricated zero effort or RPE)', () => {
  const state = baseState();
  makeRecording(state, 'hiit0', { date: dayDates.tue, activityType: 'hiit', durationSec: 2700, sessionRpe: null });
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.conditioningMinutes7, 45);
  assert.equal(model.summary.conditioningSessions7, 1);
  assert.equal(model.summary.runningMinutes7, 0);
  assert.equal(model.summary.cardiovascularRatedLoad7, 0);
  assert.equal(model.summary.totalCanonicalLoad7, 0);
  assert.equal(model.summary.ratedSessions7, 0);
  assert.equal(model.summary.effortCoveragePct, 0);
  assert.equal(model.dimensions.internalEffort.unratedExternalMinutes7, 45);
  const day = dailyLoadBreakdownTimeline(state, { throughDate: WAY }).find((row) => row.date === dayDates.tue);
  assert.equal(day.total, 0, 'unrated session is not guessed into load');
  assert.equal(day.enduranceMin, 45, 'measured duration remains visible');
  const session = buildCanonicalActivitySessions(state).sessions[0];
  assert.equal(session.rpe, null, 'RPE is missing, not zero');
  assert.equal(session.rpeSource, null);
  assert.equal(session.eligibility.sRpeLoad, false);
  assert.equal(session.eligibility.conditioning, true);
});

test('A2 two F45 sessions total 720, never 1440, across manual/imported sources', () => {
  const state = baseState();
  upsertManualActivity(state, { activityType: 'functional', localDate: dayDates.tue, durationSec: 2700, rpe: 8 });
  makeRecording(state, 'f45b', { date: dayDates.thu, activityType: 'functional', durationSec: 2700, sessionRpe: 8 });
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 2);
  assert.equal(model.summary.cardiovascularRatedLoad7, 720);
  assert.equal(model.summary.totalCanonicalLoad7, 720);
  assert.equal(model.summary.conditioningMinutes7, 90);
  assert.equal(model.summary.conditioningSessions7, 2);
  assert.equal(model.summary.runningMinutes7, 0);
  const total = dailyTrainingLoadTimeline(state, { throughDate: WAY }).reduce((sum, row) => sum + row.load, 0);
  assert.equal(total, 720);
});

// ── A3: attribution & motorised ─────────────────────────────────────────────
test('A3 F45/cycling/functional alone produce zero running distance and minutes', () => {
  const state = baseState();
  upsertManualActivity(state, { activityType: 'functional', localDate: dayDates.tue, durationSec: 2700, rpe: 8 });
  upsertManualActivity(state, { activityType: 'cycling', localDate: dayDates.wed, durationSec: 3600, rpe: 6, distanceM: 25000 });
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.runningMinutes7, 0);
  assert.equal(model.dimensions.cardiovascular.runMinutes7, 0);
  assert.equal(model.summary.nonWalkEnduranceMinutes7, 0);
  assert.equal(model.summary.externalEnduranceMinutes7, 60);
  assert.equal(weeklyDistanceSeries({ currentWeek: '1', weeks: { ...state.weeks } }, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], 1)[0], 0);
  assert.equal(weeklyPaceSeries({ currentWeek: '1', weeks: state.weeks }, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], 1)[0], 0);
});

test('A3 motocross preserves physiological evidence and recorded distance but never inflates human distance/pace/running', () => {
  const state = baseState();
  makeRecording(state, 'moto1', {
    date: dayDates.sat, activityType: 'motocross', durationSec: 5400, distanceM: 48000,
    sessionRpe: 7, title: 'Enduro practice',
    hrZones: [
      { zone: 1, seconds: 600 }, { zone: 2, seconds: 600 }, { zone: 3, seconds: 600 },
      { zone: 4, seconds: 900 }, { zone: 5, seconds: 300 },
    ],
    trainingLoad: 88,
  });
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 1);
  assert.equal(model.summary.motorisedMinutes7, 90);
  assert.equal(model.summary.motorisedSessions7, 1);
  assert.equal(model.summary.motorisedLoad7, 630, '7 × 90 min sRPE retained as physiological contribution');
  assert.equal(model.summary.runningMinutes7, 0);
  assert.equal(model.summary.cardiovascularRatedLoad7, 0, 'motorised sport is not human-powered cardio');
  assert.equal(model.summary.highIntensityMinutes7, 20, 'Z4 15 min + Z5 5 min from recorded zones');
  assert.equal(model.summary.providerTrainingLoad7, 88, 'provider load kept in its own units');
  assert.equal(model.dimensions.externalSport.minutes7, 90);
  assert.equal(model.dimensions.externalSport.recent[0].title, 'Enduro practice');
  const session = buildCanonicalActivitySessions(state).sessions[0];
  assert.equal(session.category, 'motorised');
  assert.equal(session.distanceM, null, 'motorised distance is not human-powered distance');
  assert.equal(session.recordedDistanceM, 48000, 'recorded motorised distance preserved as evidence');
  assert.equal(session.eligibility.humanDistance, false);
  assert.equal(weeklyDistanceSeries({ currentWeek: '1', weeks: state.weeks }, ['sat'], 1)[0], 0);
  // Human-powered running and cycling analytics stay zero.
  assert.equal(buildHybridBalance(state, { today: WAY, weeks: 1 }).hasData, false);
});

// ── B: canonical accounting, duplicates and reconciliation ───────────────────
test('B canonical accounting includes every supported source exactly once and keeps supplementary recordings attached', () => {
  const state = baseState();
  addStrength(state, dayDates.mon, 'mon', { minutes: 60, rpe: '8' });
  addRun(state, dayDates.fri, 'fri', { time: '35:00', rpe: '5', dist: '6' });
  upsertManualActivity(state, { activityType: 'hiit', localDate: dayDates.tue, durationSec: 2700, rpe: 8 });
  makeRecording(state, 'cycle1', { date: dayDates.wed, activityType: 'cycling', durationSec: 1800, sessionRpe: 6, distanceM: 15000 });
  // Attach a supplementary sensor recording to the strength workout: it must
  // enrich the same session, not add a second one.
  const supplementary = {
    id: 'fit_attach01', version: 1, source: 'fit', title: 'Garmin Strength', originalTitle: 'Garmin Strength',
    activityType: 'strength', detectedActivityType: 'strength', activityTypeSource: 'fit', activityClass: 'strength',
    startTs: Date.parse(`${dayDates.mon}T06:50:00Z`), localDate: dayDates.mon, durationSec: 3600,
    avgHR: 122, maxHR: 158, aerobicTrainingEffect: 2.6, anaerobicTrainingEffect: 1.4,
    hrZones: { zones: [{ zone: 4, seconds: 600 }] }, streamSummary: { sampleCount: 50, fields: ['hr'] },
    provenance: {}, warnings: [], notes: '',
  };
  state.activityRecordings[supplementary.id] = {
    ...supplementary, linkedActivityId: null, standaloneActivityId: null,
    attachedWeekKey: `arch:test:${dayDates.mon}:mon`, attachedDay: 'mon',
    attachmentKind: 'supplementary', supplementary: true,
  };
  state.weeks[`arch:test:${dayDates.mon}:mon`].attachedRecordingId = supplementary.id;

  const accounting = buildActivityAccounting(state, { throughDate: WAY });
  assert.equal(accounting.sessions.length, 4, 'strength (with attached sensor) + HIIT + cycling + run');
  assert.equal(accounting.duplicates.filter((entry) => entry.ambiguous).length, 0);
  const strength = accounting.sessions.find((session) => session.category === 'strength');
  assert.equal(strength.recordingId, supplementary.id);
  assert.equal(strength.physiology.highIntensityMin, 10, 'supplementary sensor enrich physiology');
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 4);
  assert.equal(model.summary.resistanceLoad7, 480);
  assert.equal(model.summary.cardiovascularRatedLoad7, 360 + 180 + 175, 'HIIT 360 + cycling 180 + run 175');
  assert.equal(model.summary.totalCanonicalLoad7, 480 + 360 + 180 + 175);
  assert.equal(model.summary.zoneCoverage.zoneSessions7, 1);
});

test('B explicit manual-recording link reconciles to one canonical session and preserves manual RPE/subtype fallback', () => {
  const state = baseState();
  const recording = makeRecording(state, 'link1', { date: dayDates.tue, activityType: 'cycling', durationSec: 1800, sessionRpe: null, title: 'Ride' });
  const manual = upsertManualActivity(state, {
    activityType: 'cycling', activitySubtype: 'other', localDate: dayDates.tue,
    durationSec: 1800, rpe: 7, label: 'Ride', notes: 'Linked manually',
  }).activity;
  const stored = state.manualActivities.find((entry) => entry.id === manual.id);
  stored.linkedRecordingId = recording.id;
  // History hides the linked manual row and keeps the recording row.
  assert.equal(buildActivityHistory(state).filter((row) => row.recordingId === recording.id).length, 1);
  const accounting = buildActivityAccounting(state, { throughDate: WAY });
  assert.equal(accounting.sessions.length, 1, 'counted once');
  assert.equal(accounting.sessions[0].load, 7 * 30, 'manual RPE fallback applied once to the recording session');
  assert.ok(accounting.duplicates.some((entry) => entry.kind === 'linked-manual-recording' && entry.reconciled === true));
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 1);
  assert.equal(model.summary.cardiovascularRatedLoad7, 210);
  assert.equal(model.summary.externalEnduranceMinutes7, 30);
});

test('B ambiguous same-day manual + imported activity is flagged for review, never auto-merged; explicit link reconciles', () => {
  const state = baseState();
  const recording = makeRecording(state, 'ambig1', { date: dayDates.tue, activityType: 'hiit', durationSec: 2700, sessionRpe: null, title: 'Garmin HIIT' });
  const manual = upsertManualActivity(state, {
    activityType: 'functional', localDate: dayDates.tue, durationSec: 2700, rpe: 8, label: 'F45',
    startTime: '07:01',
  }).activity;
  const accounting = buildActivityAccounting(state, { throughDate: WAY });
  assert.equal(accounting.sessions.length, 2, 'ambiguous records stay separate until the athlete reviews them');
  const ambiguous = accounting.duplicates.filter((entry) => entry.ambiguous === true);
  assert.equal(ambiguous.length, 1);
  assert.equal(ambiguous[0].reconciled, false);
  assert.equal(ambiguous[0].action, 'review');
  assert.equal(ambiguous[0].manualSessionId, `manual:${manual.id}`);
  assert.equal(ambiguous[0].importedSessionId, `activity:${recording.id}`);
  // Contribution view names the duplicate risk for the athlete.
  const contribution = buildActivityContributionModel(state, `manual:${manual.id}`);
  assert.equal(contribution.needsDuplicateReview, true);
  assert.match(renderActivityContributionHTML(contribution), /Possible duplicate/);
  // Explicitly linking reconciles to one physical session.
  state.manualActivities[0].linkedRecordingId = recording.id;
  const reconciled = buildActivityAccounting(state, { throughDate: WAY });
  assert.equal(reconciled.sessions.length, 1);
  assert.equal(reconciled.duplicates.filter((entry) => entry.ambiguous).length, 0);
});

test('B legitimate two manual sessions or two imported sessions on one day are preserved, not flagged', () => {
  const state = baseState();
  upsertManualActivity(state, { activityType: 'functional', localDate: dayDates.tue, durationSec: 2700, rpe: 8, startTime: '06:00' });
  upsertManualActivity(state, { activityType: 'functional', localDate: dayDates.tue, durationSec: 2700, rpe: 8, startTime: '18:00' });
  makeRecording(state, 'twoA', { date: dayDates.thu, activityType: 'hiit', durationSec: 2700, sessionRpe: 8, startHour: 6 });
  makeRecording(state, 'twoB', { date: dayDates.thu, activityType: 'hiit', durationSec: 2700, sessionRpe: 8, startHour: 18 });
  const accounting = buildActivityAccounting(state, { throughDate: WAY });
  assert.equal(accounting.sessions.length, 4);
  assert.equal(accounting.duplicates.filter((entry) => entry.ambiguous).length, 0);
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 4);
  assert.equal(model.summary.cardiovascularRatedLoad7, 1440, 'four distinct rated sessions');
});

test('B/imported metadata edit adds session RPE and notes in place without duplicate recording', () => {
  const state = baseState();
  const recording = makeRecording(state, 'meta1', { date: dayDates.tue, activityType: 'hiit', durationSec: 2700, sessionRpe: null });
  const beforeCount = Object.keys(state.activityRecordings).length;
  assert.equal(buildHybridTrainingLoad(state, { todayISO: WAY }).summary.totalCanonicalLoad7, 0);
  const result = setRecordingUserFields(state, recording.id, { sessionRpe: 8, notes: 'F45 hybrid class', activitySubtype: 'hybrid' });
  assert.equal(result.ok, true);
  assert.equal(Object.keys(state.activityRecordings).length, beforeCount, 'no duplicate recording created');
  assert.equal(state.activityRecordings[recording.id].sessionRpe, 8);
  assert.equal(state.activityRecordings[recording.id].notes, 'F45 hybrid class');
  assert.equal(state.activityRecordings[recording.id].activitySubtype, 'hybrid');
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 1);
  assert.equal(model.summary.cardiovascularRatedLoad7, 360);
  assert.equal(model.summary.conditioningMinutes7, 45);
  // Clearing RPE returns to effort unknown, not zero.
  assert.equal(setRecordingUserFields(state, recording.id, { sessionRpe: null }).ok, true);
  assert.equal(state.activityRecordings[recording.id].sessionRpe, undefined);
  assert.equal(buildHybridTrainingLoad(state, { todayISO: WAY }).summary.ratedSessions7, 0);
  // Invalid values are refused without mutating the recording.
  const refused = setRecordingUserFields(state, recording.id, { sessionRpe: 12 });
  assert.equal(refused.ok, false);
  assert.equal(state.activityRecordings[recording.id].sessionRpe, undefined);
});

test('B import preview warns on a potential manual duplicate and sanitizers preserve new user metadata', () => {
  const state = baseState();
  upsertManualActivity(state, {
    activityType: 'functional', activitySubtype: 'hybrid', localDate: dayDates.tue,
    startTime: '07:01', durationSec: 2700, rpe: 8, label: 'F45 manual',
  });
  const recording = {
    id: 'fit_abcdef01', version: 1, source: 'fit', title: 'Garmin HIIT', originalTitle: 'Garmin HIIT',
    activityType: 'hiit', startTs: Date.parse(`${dayDates.tue}T07:00:00`), localDate: dayDates.tue,
    durationSec: 2700, elapsedSec: 2700, sessionRpe: 7, activitySubtype: 'resistance', notes: 'Keep me',
  };
  const matches = findPotentialManualDuplicates(state, recording);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].confidence, 'high');
  assert.equal(matches[0].title, 'F45 manual');
  const cleanRecordings = sanitizeActivityRecordings({ [recording.id]: recording });
  assert.equal(cleanRecordings[recording.id].sessionRpe, 7);
  assert.equal(cleanRecordings[recording.id].activitySubtype, 'resistance');
  assert.equal(cleanRecordings[recording.id].notes, 'Keep me');
});

test('B loadMetrics memo signature sees manual and imported activity changes', () => {
  const state = baseState();
  state.currentWeek = '1';
  state.weekStartedAt = '2026-12-14T00:00:00.000Z';
  const before = loadMetricsSignature(state);
  upsertManualActivity(state, { activityType: 'hiit', localDate: dayDates.tue, durationSec: 2700, rpe: 8 });
  const afterManual = loadMetricsSignature(state);
  assert.notEqual(afterManual, before);
  makeRecording(state, 'sigmem', { date: dayDates.thu, activityType: 'hiit', durationSec: 2700, sessionRpe: 8 });
  const afterImported = loadMetricsSignature(state);
  assert.notEqual(afterImported, afterManual);
  state.activityRecordings.fit_sigmem00.sessionRpe = 5;
  const afterEdit = loadMetricsSignature(state);
  assert.notEqual(afterEdit, afterImported);
});

// ── H: mixed training week golden ───────────────────────────────────────────
function mixedWeekState() {
  const state = baseState();
  addStrength(state, dayDates.mon, 'mon', { minutes: 60, rpe: '8' }); // 480
  upsertManualActivity(state, {
    activityType: 'functional', activitySubtype: 'hybrid', localDate: dayDates.tue,
    durationSec: 45 * 60, rpe: 8, label: 'F45',
  }); // 360
  upsertManualActivity(state, {
    activityType: 'walking', localDate: dayDates.wed, durationSec: 30 * 60, label: 'Recovery walk',
  }); // unrated 30 min
  addStrength(state, dayDates.thu, 'thu', { minutes: 55, rpe: '8' }); // 440
  addRun(state, dayDates.fri, 'fri', { time: '35:00', rpe: '5', dist: '6' }); // 175
  upsertManualActivity(state, {
    activityType: 'enduro', localDate: dayDates.sat, durationSec: 90 * 60, distanceM: 52000, label: 'Enduro',
  }); // unrated 90 min motorised
  return state;
}

test('H mixed training week golden: 1455 sRPE, 315 total minutes by modality, no duplicates or fabricated effort', () => {
  const state = mixedWeekState();
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.sessions7, 6, 'Mon-Fri sessions + Sat enduro; Sunday rest has no session');
  assert.equal(model.summary.activeDays7, 6);
  assert.equal(model.summary.resistanceLoad7, 480 + 440);
  assert.equal(model.summary.cardiovascularRatedLoad7, 360 + 175);
  assert.equal(model.summary.totalCanonicalLoad7, 1455);
  assert.equal(model.dimensions.internalEffort.perceivedLoad7, 1455);
  assert.equal(model.summary.strengthMinutes7, 115);
  assert.equal(model.summary.conditioningMinutes7, 45);
  assert.equal(model.summary.runningMinutes7, 35);
  assert.equal(model.summary.walkingMinutes7, 30);
  assert.equal(model.summary.motorisedMinutes7, 90);
  assert.equal(model.summary.totalRecordedMinutes7, 315);
  assert.equal(model.summary.ratedSessions7, 4);
  assert.equal(model.summary.hardSessions7, 3, 'RPE 8 upper, F45, lower; run RPE 5 not hard');
  assert.equal(model.summary.effortCoveragePct, Math.round((195 / (195 + 90)) * 100));
  assert.equal(model.dimensions.internalEffort.unratedExternalMinutes7, 90, 'only enduro is an unrated non-walk external session');
  assert.equal(model.dimensions.cardiovascular.runMinutes7, 35);
  assert.equal(model.dimensions.cardiovascular.conditioningMinutes7, 45);
  assert.equal(model.dimensions.externalSport.minutes7, 90);
  assert.equal(model.walking.minutes7, 30);
  assert.equal(model.walking.load7, 0, 'no RPE invented for recovery walk');
  assert.equal(model.duplicates.filter((entry) => entry.ambiguous).length, 0);
  const weekLoad = dailyTrainingLoadTimeline(state, { throughDate: WAY }).reduce((sum, row) => sum + row.load, 0);
  assert.equal(weekLoad, 1455, 'daily timeline sum equals the four rated sessions exactly once');
  const accounting = buildActivityAccounting(state, { throughDate: WAY });
  assert.equal(accounting.sessions.length, 6);
  assert.equal(accounting.sessions.filter((session) => session.rpe == null).length, 2, 'walk + enduro remain unrated');
  assert.equal(accounting.sessions.find((s) => s.title === 'Enduro').eligibility.humanDistance, false);
  const explanation = explainActivityContributionsForDate(state, dayDates.tue);
  assert.equal(explanation.included.length, 1);
  assert.equal(explanation.included[0].load, 360);
});

// ── C/F/G: F45/HIIT details and transparency ────────────────────────────────
test('C imported HIIT detail carries high-intensity minutes, edit metadata, contribution breakdown and honest limitations', () => {
  const state = baseState();
  const recording = makeRecording(state, 'detail1', {
    date: dayDates.tue, activityType: 'hiit', durationSec: 2700, sessionRpe: 8, title: 'Garmin HIIT',
    notes: 'Coach note',
    hrZones: [
      { zone: 1, seconds: 300 }, { zone: 2, seconds: 300 }, { zone: 3, seconds: 300 },
      { zone: 4, seconds: 600 }, { zone: 5, seconds: 300 },
    ],
    trainingLoad: 95,
  });
  const rows = buildActivityHistory(state);
  const activity = rows.find((row) => row.recordingId === recording.id);
  const detail = buildActivityDetailModel(state, activity, state.activityRecordings[recording.id], null);
  assert.ok(detail.tiles.some((tile) => tile.label === 'High-intensity (Z4–5)' && tile.value === '15 min'));
  assert.ok(detail.tiles.some((tile) => tile.label === 'Session RPE' && tile.value === '8'));
  assert.ok(detail.tiles.some((tile) => tile.label === 'Training load' && tile.value === '95'));
  assert.equal(detail.notes, 'Coach note');
  assert.equal(detail.contribution.included, true);
  assert.equal(detail.contribution.metrics.conditioningMinutes, 45);
  assert.equal(detail.contribution.metrics.sRpeLoad, 360);
  assert.equal(detail.contribution.metrics.runningMinutes, 0);
  assert.equal(detail.contribution.metrics.highIntensityMinutes, 15);
  const html = renderActivityDetailHTML(detail);
  assert.match(html, /How was this calculated\?/);
  assert.match(html, /Conditioning \(F45 \/ HIIT \/ functional\)/);
  assert.match(html, /Not calculated — session RPE not recorded|360 load points/);
  assert.match(html, /Motorised|device estimates/);
  assert.match(html, /Coach note/);
  // Missing RPE is rendered as effort unknown, never zero load.
  setRecordingUserFields(state, recording.id, { sessionRpe: null });
  const unknown = buildActivityDetailModel(state, activity, state.activityRecordings[recording.id], null);
  assert.equal(unknown.contribution.metrics.sRpeLoad, 0);
  assert.equal(unknown.contribution.metrics.rpeKnown, false);
  assert.match(renderActivityContributionHTML(unknown.contribution), /Not calculated — session RPE not recorded/);
  assert.doesNotMatch(renderActivityContributionHTML(unknown.contribution), /0 load points/);
});

test('C optional F45 subtype normalizes and sanitizes safely without fabricating strength volume', () => {
  assert.equal(normalizeActivitySubtype('Hybrid'), 'hybrid');
  assert.equal(normalizeActivitySubtype('unknown'), null);
  const state = baseState();
  const saved = upsertManualActivity(state, {
    activityType: 'functional', activitySubtype: 'resistance', localDate: dayDates.tue,
    durationSec: 2700, rpe: 8, label: 'F45 Resistance',
  });
  assert.equal(saved.activity.activitySubtype, 'resistance');
  const model = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(model.summary.resistanceLoad7, 0, 'an F45 resistance class never invents strength sets or volume');
  assert.equal(model.dimensions.resistance.muscleExposure.totalCredits, 0);
  assert.equal(model.summary.conditioningMinutes7, 45);
  const clean = sanitizeManualActivities([{ ...saved.activity, activitySubtype: 'resistance' }]);
  assert.equal(clean.length, 1);
  assert.equal(clean[0].activitySubtype, 'resistance');
});

test('C conditioning timer clock formats active/elapsed spans correctly', () => {
  assert.equal(formatTimerClock(0), '00:00');
  assert.equal(formatTimerClock(59_999), '00:59');
  assert.equal(formatTimerClock(45 * 60 * 1000), '45:00');
  assert.equal(formatTimerClock(60 * 60 * 1000 + 5000), '1:00:05');
});

// ── E/H: cadence golden ─────────────────────────────────────────────────────
test('H cadence golden: FIT running 84 strides/min becomes 168 steps/min once; steps/min untouched; cycling RPM untouched', () => {
  assert.equal(normaliseCadenceValue(84, 'running', { sourceUnit: 'strides/min' }).value, 168);
  assert.equal(normaliseCadenceValue(84, 'running', { sourceUnit: 'strides/min' }).sourceValue, 84);
  for (const cadence of [110, 130, 131, 149]) {
    assert.equal(normaliseCadenceValue(cadence, 'running', { sourceUnit: 'steps/min' }).value, cadence);
    assert.equal(normaliseCadenceValue(cadence, 'running').value, cadence, 'unknown semantics stay unconverted');
  }
  const cycling = normaliseFitCadenceEvidence({ activityType: 'cycling', samples: [{ cadence: 90 }], aggregate: { avgCadence: 90 } });
  assert.equal(cycling.applied, false);
  assert.equal(cycling.factor, 1);
  assert.equal(cycling.displayUnit, 'rpm');
});

// ── F: missing data, rest days, new athlete, timezone/DST ───────────────────
test('F missing data vs zero, rest days, future dates and DST-safe local date windows', () => {
  const state = baseState();
  // No training at all: honest no-history, not a fabricated score.
  const none = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(none.hasData, false);
  assert.equal(none.summary.sessions7, 0);
  assert.equal(none.summary.highIntensityMinutes7, null, 'missing zones are unavailable, not zero');
  assert.equal(none.summary.effortCoveragePct, null);
  assert.equal(buildLoadBaselineEvidence(state, { throughDate: WAY }).status, 'no-history');

  // A future-dated manual activity is excluded from windows up to WAY.
  upsertManualActivity(state, { activityType: 'hiit', localDate: '2026-12-25', durationSec: 1800, rpe: 8 });
  upsertManualActivity(state, { activityType: 'hiit', localDate: dayDates.tue, durationSec: 1800, rpe: 8 });
  const future = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(future.summary.sessions7, 1, 'future-dated activity not counted in current window');
  const rows = dailyLoadBreakdownTimeline(state, { throughDate: WAY });
  assert.equal(rows.some((row) => row.date === '2026-12-25'), false);
  // DST change in Australia/Sydney (2026-10-04 clocks move forward) must not
  // duplicate or drop local dates in a rolling window.
  const dst = baseState();
  upsertManualActivity(dst, { activityType: 'walking', localDate: '2026-10-04', durationSec: 1800 });
  const dstRows = dailyActivityAccounting(dst, { throughDate: '2026-10-05', tz: 'Australia/Sydney' });
  assert.deepEqual(dstRows.map((row) => row.date), ['2026-10-04', '2026-10-05']);
  assert.equal(dstRows[0].walkMin, 30);
});

test('F local date authority survives timezone travel and post-midnight start times', () => {
  const state = baseState();
  upsertManualActivity(state, {
    activityType: 'hiit', localDate: '2026-12-17', startTime: '00:30', durationSec: 2700, rpe: 8,
  });
  for (const tz of ['Australia/Sydney', 'America/Los_Angeles', 'UTC']) {
    const rows = dailyActivityAccounting(state, { throughDate: '2026-12-18', tz });
    assert.equal(rows[0].date, '2026-12-17', `${tz}: stored local activity date is authoritative`);
    assert.equal(rows.find((row) => row.date === '2026-12-17').total, 360);
  }
  // A recording whose UTC start crosses midnight still uses its stored localDate.
  const recState = baseState();
  const rec = {
    id: 'fit_tz000001', version: 1, source: 'fit', title: 'Late HIIT', originalTitle: 'Late HIIT',
    activityType: 'hiit', startTs: Date.parse('2026-12-17T14:30:00Z'), localDate: '2026-12-18',
    durationSec: 2700, elapsedSec: 2700, sessionRpe: 8,
  };
  applyStandaloneRecording(recState, rec, {});
  const session = buildCanonicalActivitySessions(recState).sessions[0];
  assert.equal(session.localDate, '2026-12-18');
});

// ── Balance / readiness integration after correction ────────────────────────
test('hybrid balance excludes motorised sport and inserts conditioning, imported/manual once', () => {
  const state = baseState();
  addStrength(state, dayDates.mon, 'mon', { minutes: 60, rpe: '8' }); // 480
  makeRecording(state, 'bal1', { date: dayDates.tue, activityType: 'functional', durationSec: 2700, sessionRpe: 8 }); // 360
  makeRecording(state, 'balmoto', { date: dayDates.sat, activityType: 'motocross', durationSec: 5400, sessionRpe: 10 }); // 900 motorised
  const balance = buildHybridBalance(state, { today: WAY, weeks: 1 });
  assert.equal(balance.strengthLoad, 480);
  assert.equal(balance.enduranceLoad, 360, 'conditioning counts on the non-strength side; motocross is not endurance');
  assert.equal(balance.totalLoad, 840);
  assert.equal(balance.strengthPct, 57);
  const range = resolveRange('30d', WAY);
  const model = buildBalanceModel(state, { range, previous: previousRange(resolveRange('30d', WAY)) });
  assert.equal(model.strengthValue, 480);
  assert.equal(model.enduranceValue, 360);
  const load = buildHybridTrainingLoad(state, { todayISO: WAY });
  assert.equal(load.summary.totalCanonicalLoad7, 480 + 360 + 900, 'canonical total still retains motorised physiological sRPE');
  const readiness = buildReadinessSnapshot({ ...state, loadMetrics: recomputeLoadMetrics(state, { throughDate: WAY }) }, { todayISO: WAY });
  assert.ok(readiness.atl > 0, 'readiness reads canonical ATL including imported conditioning');
});

test('R1 restored linked F45 remains one session after note and focus edits', () => {
  const state = baseState();
  const rec = makeRecording(state, 'review01', { date: WAY, sessionRpe: 8 });
  const manual = upsertManualActivity(state, { activityType: 'hiit', localDate: WAY, durationSec: 2700, rpe: 8 }).activity;
  state.manualActivities = sanitizeManualActivities([{ ...manual, linkedRecordingId: rec.id }]);
  for (const update of [{ notes: 'Edited' }, { activitySubtype: 'hybrid' }, { label: 'F45' }, { durationSec: 2500 }]) {
    assert.equal(upsertManualActivity(state, update, manual.id).ok, true);
    assert.equal(state.manualActivities[0].linkedRecordingId, rec.id);
    const model = buildHybridTrainingLoad(state, { todayISO: WAY });
    assert.equal(model.summary.sessions7, 1);
    assert.equal(model.summary.conditioningMinutes7, 45);
    assert.equal(model.summary.totalCanonicalLoad7, 360);
    const metrics = recomputeLoadMetrics(state, { throughDate: WAY });
    assert.equal(metrics.atl, 90);
    assert.ok(Math.abs(metrics.ctl - 360 * 2 / 29) < 1e-9);
  }
  setRecordingUserFields(state, rec.id, { sessionRpe: null });
  upsertManualActivity(state, { rpe: 7 }, manual.id);
  assert.equal(buildHybridTrainingLoad(state, { todayISO: WAY }).summary.totalCanonicalLoad7, 315);
  // A restored manual whose recording is missing must also remain visible.
  delete state.activityRecordings[rec.id];
  assert.equal(buildActivityHistory(state).filter(row => row.manualId === manual.id).length, 1);
  assert.equal(buildHybridTrainingLoad(state, { todayISO: WAY }).summary.totalCanonicalLoad7, 291.7);
});

test('R2 week-level Garmin link enriches only its exact day, not another workout', () => {
  const state = baseState();
  state.weeks['1'] = {
    dates: { mon: dayDates.mon, thu: dayDates.thu },
    lifts: { mon: { Bench: [{ c: true, w: '105', r: '5' }] }, thu: { Squat: [{ c: true, w: '120', r: '5' }] } },
    gymStats: { mon: { time: '60:00' }, thu: { time: '55:00' } }, gymRpe: { mon: '8', thu: '8' },
    attachedRecordingId: 'fit_review02', runSessions: {}, runs: {},
  };
  state.activityRecordings.fit_review02 = {
    id: 'fit_review02', activityType: 'strength', localDate: dayDates.mon,
    attachedWeekKey: '1', attachedDay: 'mon', linkedActivityId: 'strength:1:mon',
    attachmentKind: 'supplementary', durationSec: 3600,
    hrZones: { zones: [{ zone: 4, seconds: 600 }] },
  };
  for (const snapshot of [state, JSON.parse(JSON.stringify(state))]) {
    const accounting = buildActivityAccounting(snapshot, { throughDate: WAY });
    assert.equal(accounting.sessions.length, 2);
    assert.equal(accounting.sessions.find(s => s.day === 'thu').recordingId, null);
    assert.equal(accounting.sessions.find(s => s.day === 'mon').recordingId, 'fit_review02');
    const m = buildHybridTrainingLoad(snapshot, { todayISO: WAY }).summary;
    assert.equal(m.resistanceLoad7, 920);
    assert.equal(m.strengthMinutes7, 115);
    assert.equal(m.highIntensityMinutes7, 10);
    assert.equal(buildActivityHistory(snapshot).find(s => s.day === 'thu').recordingId, null);
  }
  state.weeks['1'].sessionId = 'legacy_alias_session';
  // A legacy slot identity remains compatible for the exact attached day.
  const history = buildActivityHistory(state);
  assert.equal(history.find(s => s.day === 'mon').recordingId, 'fit_review02');
  assert.equal(history.find(s => s.day === 'thu').recordingId, null);
  delete state.weeks['1'].sessionId;
  state.activityRecordings.fit_review02.linkedActivityId = 'strength:1:thu';
  const conflict = buildActivityAccounting(state, { throughDate: WAY }).sessions;
  assert.equal(conflict.length, 2);
  assert.ok(conflict.every(s => s.recordingId == null));
});

test('R3 and R4 separate walking counts and preserve custom imported title', () => {
  const state = baseState();
  const rec = makeRecording(state, 'review03', { date: WAY, title: 'Original' });
  state.activityTitles['activity:' + rec.id] = { title: 'F45 Hybrid' };
  upsertManualActivity(state, { activityType: 'walking', localDate: WAY, durationSec: 1800 });
  const model = buildHybridTrainingLoad(state, { todayISO: WAY }).summary;
  assert.equal(model.runSessions7, 0);
  assert.equal(model.walkingSessions7, 1);
  assert.equal(model.runningMinutes7, 0);
  assert.equal(buildActivityAccounting(state, { throughDate: WAY }).sessions.find(s => s.recordingId === rec.id).title, 'F45 Hybrid');
});
