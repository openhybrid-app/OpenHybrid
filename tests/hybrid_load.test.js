// =============================================================================
// UNIFIED HYBRID TRAINING LOAD TESTS (Milestone E)
// Distinct dimensions, F45/conditioning, motocross/motorised separation, walk
// exclusion, perception coverage, high-intensity zones vs unavailable, muscle
// exposure from strength only, and descriptive tolerance context.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHybridTrainingLoad } from '../js/metrics/hybrid-load.js';
import { applyStandaloneRecording } from '../js/activities/recordings.js';
import { addDaysISO } from '../js/dates.js';
import { renderHybridLoadCompactHTML, renderHybridLoadFullHTML } from '../js/analytics/hybrid-load-view.js';

const TODAY = '2026-12-20';
const day = (offset) => addDaysISO(TODAY, offset);
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
function dayKey(date) { return DAY_KEYS[new Date(`${date}T12:00:00Z`).getUTCDay()]; }

function baseState() {
  return {
    schemaVersion: 22, settings: { sex: 'male', weightUnit: 'kg' },
    weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  };
}

function addStrength(state, date, { sets = [{ c: true, w: '100', r: '5', rir: 1 }], rpe = '8', time = '60:00', key } = {}) {
  const dayId = dayKey(date);
  const weekKey = key || `arch:test:${date}`;
  state.weeks[weekKey] = {
    sessionId: weekKey,
    dates: { [dayId]: date },
    lifts: { [dayId]: { 'Back Squat': structuredClone(sets) } },
    gymRpe: { [dayId]: rpe },
    gymStats: { [dayId]: { time } },
    sessionStatus: { [dayId]: 'finished' },
    runs: {}, runSessions: {},
  };
  return state.weeks[weekKey];
}

function addRun(state, date, { type = 'run', time = '30:00', dist = '6', rpe = '7', key, sessionId } = {}) {
  const dayId = dayKey(date);
  const weekKey = key || `arch:runs:${date}`;
  const session = { sessionId: sessionId || `${type}_${date}_${state.weeks[weekKey]?.runSessions?.[dayId]?.length || 0}`, type, dist, time, rpe, localDate: date, startTs: Date.parse(`${date}T07:00:00Z`) };
  if (state.weeks[weekKey]) {
    state.weeks[weekKey].dates[dayId] = date;
    state.weeks[weekKey].runSessions[dayId] = [...(state.weeks[weekKey].runSessions[dayId] || []), session];
    return state.weeks[weekKey];
  }
  state.weeks[weekKey] = {
    sessionId: weekKey,
    dates: { [dayId]: date }, lifts: { [dayId]: {} }, gymStats: { [dayId]: {} },
    runs: {}, runSessions: { [dayId]: [session] },
  };
  return state.weeks[weekKey];
}

function addExternal(state, id, { date = TODAY, type = 'hiit', durationSec = 2700, avgHR = 148, maxHR = 178, zones, te = 3.2, anaerobicTe = 2.1, trainingLoad = 95, title = 'External session' } = {}) {
  const recording = {
    id: `fit_${id.padEnd(8, '0').slice(0, 8)}`, version: 1, source: 'fit',
    title, originalTitle: title, activityType: type, detectedActivityType: type, activityTypeSource: 'fit',
    activityClass: 'activity', startTs: Date.parse(`${date}T07:00:00Z`), localDate: date,
    durationSec, elapsedSec: durationSec, avgHR, maxHR, calories: 480,
    aerobicTrainingEffect: te, anaerobicTrainingEffect: anaerobicTe, trainingLoad,
    hrZones: zones ? { source: 'fit-session', totalSeconds: zones.reduce((sum, z) => sum + z.seconds, 0), zones } : null,
    streamSummary: { sampleCount: 100, fields: ['hr'] }, device: { model: 'Forerunner 255 Music' },
    provenance: {}, warnings: [], notes: '',
  };
  applyStandaloneRecording(state, recording, {});
  return recording;
}

test('distinct dimensions stay separate: strength, run walk, F45 conditioning and motocross', () => {
  const state = baseState();
  addStrength(state, TODAY, { rpe: '8', time: '60:00' }); // 480 sRPE, 60 min
  addRun(state, TODAY, { type: 'run', time: '30:00', rpe: '7', dist: '6' }); // 210 load, 30 min
  addRun(state, TODAY, { type: 'walk', time: '20:00', rpe: '', dist: '1.8' }); // same day, walk separate
  addExternal(state, 'f45', {
    type: 'hiit', durationSec: 2700, title: 'F45 Hollywood',
    zones: [1, 2, 3, 4, 5].map((zone) => ({ zone, label: `Z${zone}`, seconds: zone === 4 ? 600 : zone === 5 ? 300 : 450, pct: 10 })),
  });
  addExternal(state, 'moto', {
    type: 'motocross', durationSec: 1800, title: 'Motocross practice', trainingLoad: 60, te: 2.4, anaerobicTe: 3.0,
    zones: [{ zone: 4, label: 'Z4', seconds: 420, pct: 100 }],
  });
  const model = buildHybridTrainingLoad(state, { todayISO: TODAY });
  assert.equal(model.hasData, true);
  assert.equal(model.summary.sessions7, 5, 'strength + run + walk + F45 + motocross are five distinct sessions');
  assert.equal(model.dimensions.resistance.load7, 480);
  assert.equal(model.dimensions.resistance.sessions7, 1);
  assert.equal(model.summary.strengthMinutes7, 60);
  // Run/walk separation: non-walk run minutes 30, walk 20, cardio non-walk rated load 210.
  assert.equal(model.summary.nonWalkEnduranceMinutes7, 30);
  assert.equal(model.summary.walkingMinutes7, 20);
  assert.equal(model.dimensions.cardiovascular.ratedLoad7, 210);
  // F45 contributes meaningful conditioning duration/session, not fake RPE load.
  assert.equal(model.summary.conditioningMinutes7, 45);
  assert.equal(model.summary.conditioningSessions7, 1);
  // High-intensity exposure comes from actual HR zones: 900s F45 Z4-5 + 420s motocross Z4 = 22 min.
  assert.equal(model.summary.highIntensityAvailable, true);
  assert.equal(model.summary.highIntensityMinutes7, 22);
  assert.equal(model.summary.zoneCoverage.zoneSessions7, 2);
  // Motocross stays in external sport and never inflates running/conditioning.
  assert.equal(model.summary.motorisedMinutes7, 30);
  assert.equal(model.summary.motorisedSessions7, 1);
  assert.equal(model.dimensions.externalSport.recent.length, 1);
  assert.equal(model.dimensions.externalSport.recent[0].title, 'Motocross practice');
  assert.match(model.dimensions.externalSport.note, /never inflates running\/cycling/i);
  // Provider load stays separate in its own units.
  assert.equal(model.summary.providerTrainingLoad7, 155);
  assert.equal(model.summary.providerTrainingLoadSessions7, 2);
  // Walk is never part of conditioning load; explicit unrated state preserved.
  assert.match(model.walking.note, /never treated as equivalent|not treated/i);
  // Muscle exposure comes from strength sets only, not HR.
  assert.ok(model.dimensions.resistance.muscleExposure.muscles.some((m) => /Squat|Quad|Glute/i.test(m.label)));
  assert.equal(model.dimensions.resistance.muscleExposure.totalCredits > 0, true);
  assert.match(renderHybridLoadFullHTML(model), /Motocross/);
  assert.match(renderHybridLoadCompactHTML(model), /Training load dimensions/);
});

test('unrated work stays visible as minutes, not guessed load; high-intensity reads unavailable without zones', () => {
  const state = baseState();
  addStrength(state, TODAY, { rpe: '', time: '45:00', sets: [{ c: true, w: '100', r: '5' }] });
  addExternal(state, 'f45u', { type: 'functional', durationSec: 2400, zones: undefined, te: null, anaerobicTe: null, trainingLoad: null, title: 'F45 unrated' });
  const model = buildHybridTrainingLoad(state, { todayISO: TODAY });
  assert.equal(model.summary.resistanceLoad7, 0);
  assert.equal(model.summary.strengthMinutes7, 45);
  assert.equal(model.summary.effortCoveragePct, 0);
  assert.equal(model.summary.highIntensityAvailable, false);
  assert.equal(model.summary.highIntensityMinutes7, null, 'missing zone data is not zero');
  assert.equal(model.summary.conditioningMinutes7, 40);
  assert.equal(model.summary.conditioningSessions7, 1);
  assert.match(renderHybridLoadFullHTML(model), /Unavailable/);
  assert.match(renderHybridLoadCompactHTML(model), /No HR-zone data/);
  // No provider load was invented.
  assert.equal(model.summary.providerTrainingLoad7, 0);
});

test('attached strength recording enriches physiology without adding a second session or touching sets', () => {
  const state = baseState();
  const week = addStrength(state, TODAY, { rpe: '8', time: '60:00' });
  const recording = {
    id: 'fit_strength01', version: 1, source: 'fit', title: 'Garmin Strength', originalTitle: 'Garmin Strength',
    activityType: 'strength', detectedActivityType: 'strength', activityTypeSource: 'fit', activityClass: 'strength',
    startTs: Date.parse(`${TODAY}T06:50:00Z`), localDate: TODAY, durationSec: 3600, avgHR: 122, maxHR: 158,
    aerobicTrainingEffect: 2.6, anaerobicTrainingEffect: 1.4,
    hrZones: { zones: [{ zone: 4, label: 'Z4', seconds: 600, pct: 100 }] },
    streamSummary: { sampleCount: 50, fields: ['hr'] }, provenance: {}, warnings: [], notes: '',
  };
  // Attach as supplementary recording to the OpenHybrid strength week.
  state.activityRecordings[recording.id] = {
    ...recording, linkedActivityId: null, standaloneActivityId: null,
    attachedWeekKey: 'arch:test:' + TODAY, attachedDay: dayKey(TODAY), attachmentKind: 'supplementary', supplementary: true,
  };
  week.attachedRecordingId = recording.id;
  const model = buildHybridTrainingLoad(state, { todayISO: TODAY });
  assert.equal(model.summary.sessions7, 1, 'attached recording does not add another session');
  assert.equal(model.summary.conditioningMinutes7, 0);
  assert.equal(model.summary.highIntensityMinutes7, 10, 'zones from the attached recording enrich high-intensity exposure');
  assert.equal(model.summary.zoneCoverage.zoneSessions7, 1);
  assert.equal(model.summary.resistanceLoad7, 480);
});

test('tolerance compares the recent 7 days with the athlete’s previous 4-week weekly average without alarmism', () => {
  const state = baseState();
  // Prior four weeks: same 480 load once per week.
  for (let index = 0; index < 4; index += 1) {
    addStrength(state, day(-8 - 7 * index), { rpe: '8', time: '60:00' });
  }
  addStrength(state, TODAY, { rpe: '8', time: '60:00' });
  const model = buildHybridTrainingLoad(state, { todayISO: TODAY });
  const tolerance = model.dimensions.density.tolerance.resistance;
  assert.equal(tolerance.status, 'near');
  assert.equal(tolerance.ratio, 1);
  assert.match(tolerance.text, /Context, not a prediction/);
  assert.equal(model.dimensions.externalSport.minutes7, 0);
  assert.equal(model.dimensions.highIntensity.hardRpeSessions7, 1);
  // Without prior history, tolerance is building — not a deficit.
  const fresh = buildHybridTrainingLoad(addStrength(baseState(), TODAY), { todayISO: TODAY });
  assert.equal(fresh.dimensions.density.tolerance.resistance.status, 'building');
  assert.match(fresh.dimensions.density.tolerance.resistance.text, /Building a usual baseline/);
});
