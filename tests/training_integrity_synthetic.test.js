// @ts-check
// =============================================================================
// 0.41.2 — Deterministic synthetic athlete histories (Part H)
//
// 365-day beginner/mixed and multi-year advanced simulations built from
// independently known session inputs. Verifies canonical accounting totals,
// deloads, holidays, illness, missing RPE, invariants, idempotency, immutability
// and performance bounds without any real athlete data.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDaysISO } from '../js/dates.js';
import {
  buildActivityAccounting, buildCanonicalActivitySessions, dailyActivityAccounting,
} from '../js/activities/accounting.js';
import { upsertManualActivity } from '../js/activities/manual-activities.js';
import { dailyLoadBreakdownTimeline, dailyTrainingLoadTimeline, buildLoadBaselineEvidence } from '../js/metrics/training-load.js';
import { buildHybridTrainingLoad } from '../js/metrics/hybrid-load.js';
import { recomputeLoadMetrics } from '../js/brain/load_models.js';
import { buildBodyweightModel } from '../js/metrics/bodyweight.js';

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const dayKeyFor = (date) => DAY_KEYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
const round = (value) => Math.round(value * 1000) / 1000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function baseState() {
  return {
    schemaVersion: 24,
    settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km', exercisePrefs: {} },
    weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    manualActivities: [], bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    healthConnect: {}, garmin: {}, loadMetrics: { atl: 0, ctl: 0 },
  };
}

function emptyExpected() {
  return { strengthMin: 0, strengthLoad: 0, runningMin: 0, runningLoad: 0, walkMin: 0, walkLoad: 0, conditioningMin: 0, conditioningLoad: 0, motorisedMin: 0, motorisedLoad: 0, sessions: 0, unratedSessions: 0 };
}

/**
 * Generate a deterministic 365-day or multi-year simulation. Every session's
 * contribution is recorded independently in expectedByDate as it is written.
 */
function simulate({ startDate, days, seed, strengthPerWeek, runPerWeek, conditioningPerWeek, motoPerMonth, deloadEvery, holidayRange, illnessRange }) {
  const rand = mulberry32(seed);
  const state = baseState();
  const expected = new Map();
  const dates = Array.from({ length: days }, (_, i) => addDaysISO(startDate, i));
  const endDate = dates[dates.length - 1];
  const holidayStart = dates[holidayRange?.[0] ?? -1];
  const holidayEnd = dates[holidayRange?.[1] ?? -1];
  const illnessStart = dates[illnessRange?.[0] ?? -1];
  const illnessEnd = dates[illnessRange?.[1] ?? -1];
  const inHoliday = (date) => holidayStart && holidayEnd && date >= holidayStart && date <= holidayEnd;
  const inIllness = (date) => illnessStart && illnessEnd && date >= illnessStart && date <= illnessEnd;
  const expectedFor = (date) => {
    if (!expected.has(date)) expected.set(date, emptyExpected());
    return expected.get(date);
  };
  const recordLoad = (date, fields) => {
    const day = expectedFor(date);
    for (const [key, value] of Object.entries(fields)) day[key] = round((day[key] || 0) + value);
  };

  let strengthIndex = 0;
  let runIndex = 0;
  for (let dayIndex = 0; dayIndex < days; dayIndex += 1) {
    const date = dates[dayIndex];
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 Sun .. 6 Sat
    const weekIndex = Math.floor(dayIndex / 7);
    const deload = deloadEvery > 0 && weekIndex % deloadEvery === deloadEvery - 1;
    const phaseLoad = 1 + Math.min(0.35, weekIndex * 0.004);
    if (inHoliday(date) || inIllness(date)) continue;

    // Strength days: fixed weekday pattern, never on Sunday (rest day).
    const strengthDays = new Set(Array.from({ length: strengthPerWeek }, (_, i) => [1, 3, 5, 2, 4, 6][i]));
    if (strengthDays.has(weekday) && !(inIllness(date))) {
      const day = dayKeyFor(date);
      const weight = round((80 * phaseLoad) + strengthIndex * 0.5);
      const minutes = Math.max(25, Math.round((deload ? 35 : 55 + (strengthIndex % 3) * 5)));
      const rpeMode = strengthIndex % 7; // 0-2 explicit, 3-4 set RPE, 5-6 unrated
      const explicitRpe = rpeMode <= 2 ? 7 + (strengthIndex % 2) : null;
      const setRpe = rpeMode >= 3 && rpeMode <= 4 ? 7.5 : null;
      const effectiveRpe = explicitRpe ?? setRpe ?? null;
      const key = `arch:sim:str:${date}`;
      const set = { c: true, w: String(weight), r: '5', ...(setRpe != null ? { rpe: setRpe } : {}) };
      state.weeks[key] = {
        sessionId: key, activationId: 'sim', programId: 'sim',
        dates: { [day]: date },
        lifts: { [day]: { 'Barbell Back Squat': [set] } },
        gymRpe: { [day]: explicitRpe != null ? String(explicitRpe) : '' },
        gymStats: { [day]: { time: `${minutes}:00` } },
        sessionStatus: { [day]: 'finished' },
        runs: {}, runSessions: {},
      };
      const load = effectiveRpe != null ? effectiveRpe * minutes : 0;
      recordLoad(date, { strengthMin: minutes, strengthLoad: load, sessions: 1, unratedSessions: effectiveRpe == null ? 1 : 0 });
      strengthIndex += 1;
    }

    // Running days: fixed weekdays Tue/Thu/Sat depending on count.
    const runDayList = runPerWeek >= 3 ? [2, 4, 6] : runPerWeek === 2 ? [2, 6] : runPerWeek === 1 ? [4] : [];
    if (runDayList.includes(weekday)) {
      const day = dayKeyFor(date);
      const minutes = Math.max(15, Math.round((deload ? 22 : 32 + (runIndex % 4) * 3)));
      const rpeMode = runIndex % 6;
      const rpe = rpeMode === 4 ? null : 5 + (runIndex % 3);
      const km = round((minutes / 6) * (0.95 + rand() * 0.12));
      const key = `arch:sim:run:${date}`;
      state.weeks[key] = {
        sessionId: key, activationId: 'sim', programId: 'sim',
        dates: { [day]: date }, lifts: { [day]: {} }, gymStats: { [day]: {} }, runs: {},
        runSessions: { [day]: [{
          sessionId: `run_${date}`, type: 'run', activityType: 'running',
          dist: String(km), time: `${minutes}:00`, rpe: rpe != null ? String(rpe) : '',
          localDate: date, source: runIndex % 3 === 0 ? 'fit' : 'manual',
          startTs: Date.parse(`${date}T06:30:00`),
        }] },
      };
      const load = rpe != null ? rpe * minutes : 0;
      recordLoad(date, { runningMin: minutes, runningLoad: load, sessions: 1, unratedSessions: rpe == null ? 1 : 0 });
      runIndex += 1;
    }

    // Recovery walks: Wednesday (never a running day), unrated by design.
    if (weekday === 3) {
      const minutes = 30;
      const saved = upsertManualActivity(state, {
        activityType: 'walking', localDate: date, durationSec: minutes * 60, label: 'Recovery walk',
      });
      assert.equal(saved.ok, true);
      recordLoad(date, { walkMin: minutes, sessions: 1 });
    }

    // Conditioning / F45: Monday or Friday depending on weekly count.
    const condDayList = conditioningPerWeek >= 2 ? [1, 5] : conditioningPerWeek === 1 ? [5] : [];
    if (condDayList.includes(weekday)) {
      const minutes = deload ? 30 : 45;
      const rated = strengthIndex % 4 !== 0; // some unrated conditioning
      const rpe = rated ? 8 : null;
      const saved = upsertManualActivity(state, {
        activityType: 'functional', activitySubtype: 'hybrid', localDate: date,
        durationSec: minutes * 60, rpe, label: 'F45', startTime: '18:00',
      });
      assert.equal(saved.ok, true);
      recordLoad(date, {
        conditioningMin: minutes, conditioningLoad: rpe != null ? rpe * minutes : 0,
        sessions: 1, unratedSessions: rpe == null ? 1 : 0,
      });
    }

    // Motocross / enduro: occasional Saturday, unrated or moderate RPE.
    if (motoPerMonth > 0 && weekday === 6 && dayIndex % 30 === 13) {
      const minutes = deload ? 45 : 90;
      const rpe = dayIndex % 60 === 13 ? 7 : null;
      const saved = upsertManualActivity(state, {
        activityType: 'motocross', localDate: date, durationSec: minutes * 60,
        rpe, distanceM: 42000, label: 'Motocross practice',
      });
      assert.equal(saved.ok, true);
      recordLoad(date, {
        motorisedMin: minutes, motorisedLoad: rpe != null ? rpe * minutes : 0,
        sessions: 1, unratedSessions: rpe == null ? 1 : 0,
      });
    }
  }

  // Weekly bodyweight entries with deliberate missing weeks and noise (never
  // treated as fat/muscle change).
  const weightStart = 82;
  for (let i = 0; i < Math.floor(days / 7); i += 1) {
    if (i % 9 === 4) continue; // missing week
    const date = addDaysISO(startDate, i * 7 + 1);
    const trend = weightStart - Math.min(4, i * 0.025);
    const noise = (rand() - 0.5) * 0.9;
    state.bodyWeightLog.push({ date, weight: round(trend + noise) });
  }

  return { state, expected, dates, startDate, endDate, holidayStart, holidayEnd };
}

function assertSimulationMatchesExpected(sim) {
  const { state, expected, endDate } = sim;
  // Immutability: accounting/analytics never mutate stored state.
  const snapshot = JSON.stringify(state);
  const timeline = dailyLoadBreakdownTimeline(state, { throughDate: endDate });
  const timelineAgain = dailyLoadBreakdownTimeline(state, { throughDate: endDate });
  assert.deepEqual(timelineAgain, timeline, 'timeline read is idempotent');
  assert.equal(JSON.stringify(state), snapshot, 'reads never mutate state');

  // Every date row matches independently recorded expected values exactly.
  const byDate = new Map(timeline.map((row) => [row.date, row]));
  let expectedTotalLoad = 0;
  let expectedTotalStrengthMin = 0;
  let expectedTotalRunningMin = 0;
  let expectedTotalWalkMin = 0;
  let expectedTotalConditioningMin = 0;
  let expectedTotalMotorisedMin = 0;
  let expectedTotalSessions = 0;
  for (const [date, exp] of expected) {
    const row = byDate.get(date);
    assert.ok(row, `missing timeline row for ${date}`);
    assert.equal(round(row.total), round(exp.strengthLoad + exp.runningLoad + exp.conditioningLoad + exp.motorisedLoad), `total load ${date}`);
    assert.equal(round(row.strength), round(exp.strengthLoad), `strength load ${date}`);
    assert.equal(round(row.strengthMin), round(exp.strengthMin), `strength minutes ${date}`);
    assert.equal(round(row.walkMin), round(exp.walkMin), `walk minutes ${date}`);
    assert.equal(round(row.walkLoad), round(exp.walkLoad), `walk load ${date}`);
    expectedTotalLoad += exp.strengthLoad + exp.runningLoad + exp.conditioningLoad + exp.motorisedLoad;
    expectedTotalStrengthMin += exp.strengthMin;
    expectedTotalRunningMin += exp.runningMin;
    expectedTotalWalkMin += exp.walkMin;
    expectedTotalConditioningMin += exp.conditioningMin;
    expectedTotalMotorisedMin += exp.motorisedMin;
    expectedTotalSessions += exp.sessions;
  }
  assert.equal(round(timeline.reduce((sum, row) => sum + row.total, 0)), round(expectedTotalLoad), 'total timeline load matches known inputs');
  const earliest = [...expected.keys()].sort()[0];
  assert.equal(timeline.length, sim.dates.filter((date) => date >= earliest).length, 'one contiguous row per calendar day from first session');
  assert.ok(timeline.every((row) => row.date <= endDate));

  // Category accounting agrees with independent expected sums.
  const accounting = dailyActivityAccounting(state, { throughDate: endDate });
  const sumCat = (category, key) => round(accounting.reduce((sum, row) => sum + (row.categories[category]?.[key] || 0), 0));
  assert.equal(sumCat('strength', 'min'), round(expectedTotalStrengthMin));
  assert.equal(sumCat('running', 'min'), round(expectedTotalRunningMin));
  assert.equal(sumCat('walking', 'min'), round(expectedTotalWalkMin));
  assert.equal(sumCat('conditioning', 'min'), round(expectedTotalConditioningMin));
  assert.equal(sumCat('motorised', 'min'), round(expectedTotalMotorisedMin));
  assert.equal(accounting.reduce((sum, row) => sum + row.sessions, 0), expectedTotalSessions, 'no duplicated or dropped sessions');
  assert.equal(sumCat('walking', 'load'), 0, 'walks never fabricate effort');

  // Rolling last-7-days reconciliation against independent expected window.
  const windowStart = addDaysISO(endDate, -6);
  let exp7 = { strengthLoad: 0, runningLoad: 0, conditioningLoad: 0, motorisedLoad: 0, strengthMin: 0, runningMin: 0, walkMin: 0, conditioningMin: 0, motorisedMin: 0, sessions: 0, unrated: 0 };
  let windowDates = 0;
  assert.equal(sim.dates.filter((date) => date >= windowStart && date <= endDate).length, 7);
  for (const [date, exp] of expected) {
    if (date < windowStart || date > endDate) continue;
    windowDates += 1;
    for (const key of ['strengthLoad', 'runningLoad', 'conditioningLoad', 'motorisedLoad', 'strengthMin', 'runningMin', 'walkMin', 'conditioningMin', 'motorisedMin', 'sessions', 'unratedSessions']) {
      if (key === 'unratedSessions') exp7.unrated += exp[key] || 0;
      else exp7[key] += exp[key] || 0;
    }
  }
  assert.ok(windowDates <= 7);
  const model = buildHybridTrainingLoad(state, { todayISO: endDate });
  assert.equal(round(model.summary.totalCanonicalLoad7), round(exp7.strengthLoad + exp7.runningLoad + exp7.conditioningLoad + exp7.motorisedLoad));
  assert.equal(round(model.summary.resistanceLoad7), round(exp7.strengthLoad));
  assert.equal(round(model.summary.cardiovascularRatedLoad7), round(exp7.runningLoad + exp7.conditioningLoad));
  assert.equal(round(model.summary.strengthMinutes7), round(exp7.strengthMin));
  assert.equal(round(model.summary.runningMinutes7), round(exp7.runningMin));
  assert.equal(round(model.summary.walkingMinutes7), round(exp7.walkMin));
  assert.equal(round(model.summary.conditioningMinutes7), round(exp7.conditioningMin));
  assert.equal(round(model.summary.motorisedMinutes7), round(exp7.motorisedMin));
  assert.equal(model.summary.sessions7, exp7.sessions);
  assert.equal(model.duplicates.filter((entry) => entry.reconciled === true && entry.ambiguous === false).length, 0, 'independent synthetic sessions require no reconciliation');
  const modelAgain = buildHybridTrainingLoad(state, { todayISO: endDate });
  assert.deepEqual(modelAgain, model, 'hybrid load read is idempotent');

  // EWMA metrics finite and equal an independent day-by-day recurrence.
  const metrics = recomputeLoadMetrics(state, { throughDate: endDate });
  let atl = 0;
  let ctl = 0;
  for (const row of dailyTrainingLoadTimeline(state, { throughDate: endDate })) {
    atl = row.load * (2 / 8) + atl * (1 - 2 / 8);
    ctl = row.load * (2 / 29) + ctl * (1 - 2 / 29);
  }
  assert.ok(Number.isFinite(metrics.atl) && Number.isFinite(metrics.ctl));
  assert.ok(Math.abs(metrics.atl - atl) < 1e-9);
  assert.ok(Math.abs(metrics.ctl - ctl) < 1e-9);

  // Baseline evidence counts dated loaded days only; rest/illness days are not load.
  const baseline = buildLoadBaselineEvidence(state, { throughDate: endDate });
  assert.ok(['established', 'early-weeks', 'sparse-history', 'returning', 'first-session', 'no-history'].includes(baseline.status));
  assert.ok(baseline.loadedDays > 0);
  assert.ok(baseline.loadedDays <= timeline.filter((row) => row.total > 0).length);

  // Adding a later session cannot rewrite historical rows (historical immutability).
  const laterDate = addDaysISO(endDate, 1);
  const clone = JSON.parse(JSON.stringify(state));
  const saved = upsertManualActivity(clone, { activityType: 'hiit', localDate: laterDate, durationSec: 1800, rpe: 8, label: 'Later HIIT' });
  assert.equal(saved.ok, true);
  const extended = dailyLoadBreakdownTimeline(clone, { throughDate: laterDate });
  assert.deepEqual(extended.slice(0, timeline.length), timeline, 'existing history rows are unchanged after a later session');
  assert.equal(extended[extended.length - 1].total, 8 * 30);
  assert.equal(extended.length, timeline.length + 1);

  // Bodyweight model keeps missing weeks missing and separates trend from noise.
  const bw = buildBodyweightModel(state, { now: Date.parse(`${endDate}T12:00:00`), rangeDays: 90 });
  assert.ok(bw.points.length > 0);
  assert.ok(bw.latest && bw.latest.date <= endDate);
  assert.ok(bw.weekly.every((week) => week.n >= 1 && Number.isFinite(week.avg)));
  if (bw.rate.enough) {
    assert.ok(Number.isFinite(bw.rate.perWeek));
    assert.ok(Math.abs(bw.rate.perWeek) < 1, 'synthetic scale noise stays small, not labelled as fat/muscle change');
  }
  return { model, metrics, timeline };
}

test('365-day beginner/mixed athlete: deloads, holiday, illness, missing RPE, walks, F45 and motocross reconcile exactly', () => {
  const sim = simulate({
    startDate: '2026-01-01', days: 365, seed: 20261228,
    strengthPerWeek: 2, runPerWeek: 2, conditioningPerWeek: 1, motoPerMonth: 1,
    deloadEvery: 6, holidayRange: [165, 178], illnessRange: [245, 249],
  });
  assert.equal(sim.dates.length, 365);
  // Holiday and illness days have no sessions and no load.
  const fullTimeline = dailyLoadBreakdownTimeline(sim.state, { throughDate: sim.endDate });
  for (const date of [sim.holidayStart, sim.holidayEnd, sim.dates[245]]) {
    const row = fullTimeline.find((entry) => entry.date === date);
    assert.equal(row?.total ?? 0, 0, `no load on holiday/illness day ${date}`);
  }
  const snapshot = JSON.stringify(sim.state);
  const result = assertSimulationMatchesExpected(sim);
  assert.equal(JSON.stringify(sim.state), snapshot);
  // Missing RPE sessions stayed visible as minutes, not guessed load.
  assert.ok(sim.state.manualActivities.some((activity) => activity.rpe == null));
  assert.ok(result.timeline.some((row) => row.unratedStrengthMin > 0 || row.unratedEnduranceMin > 0));
});

test('multi-year advanced athlete simulation: 730 days reconcile, idempotent and bounded', () => {
  const start = Date.now();
  const sim = simulate({
    startDate: '2025-01-01', days: 730, seed: 424242,
    strengthPerWeek: 3, runPerWeek: 3, conditioningPerWeek: 2, motoPerMonth: 2,
    deloadEvery: 5, holidayRange: [420, 440], illnessRange: [610, 616],
  });
  assert.equal(sim.dates.length, 730);
  const result = assertSimulationMatchesExpected(sim);
  const elapsed = Date.now() - start;
  assert.ok(elapsed < 12000, `multi-year simulation should stay bounded (${elapsed} ms)`);
  assert.ok(result.metrics.ctl > 0 && result.metrics.atl > 0);
  const maxDayLoad = Math.max(...result.timeline.map((row) => row.total));
  assert.ok(maxDayLoad > 0 && Number.isFinite(maxDayLoad));
});

test('holiday gap is visible as return context and zero training, not fabricated load', () => {
  const sim = simulate({
    startDate: '2026-01-01', days: 180, seed: 7,
    strengthPerWeek: 2, runPerWeek: 1, conditioningPerWeek: 0, motoPerMonth: 0,
    deloadEvery: 0, holidayRange: [120, 155], illnessRange: null,
  });
  // During the holiday no sessions exist.
  for (let i = 120; i <= 155; i += 1) {
    const date = addDaysISO(sim.startDate, i);
    const accounting = buildActivityAccounting(sim.state, { throughDate: date });
    assert.equal(accounting.sessions.filter((session) => session.localDate === date).length, 0);
    assert.equal(accounting.daily.find((row) => row.date === date)?.total ?? 0, 0);
  }
  const model = buildHybridTrainingLoad(sim.state, { todayISO: addDaysISO(sim.startDate, 155) });
  assert.equal(model.summary.sessions7, 0, 'a full holiday week is genuinely zero sessions, not missing data');
  const baseline = buildLoadBaselineEvidence(sim.state, { throughDate: addDaysISO(sim.startDate, 155) });
  assert.equal(baseline.status, 'returning', 'a 21+ day gap flags returning context');
});
