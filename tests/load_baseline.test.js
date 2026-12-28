// M1.4 — first-week workload/readiness baseline evidence gate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLoadBaselineEvidence, BUILDING_BASELINE_MESSAGE, LOAD_BASELINE_RULES,
  dailyTrainingLoadTimeline, loadBaselineEvidenceFromDates,
} from '../js/metrics/training-load.js';
import { buildReadinessSnapshot } from '../js/analytics/readiness.js';
import { buildReadinessBandModel } from '../js/analytics/readiness-band.js';
import { renderReadiness } from '../js/analytics/views/view-readiness.js';
import { assessOvertrainingRisk } from '../js/brain/risk.js';
import { generateRecommendation } from '../js/brain/recommendations.js';
import { recoverySignalForState } from '../js/workout/recovery-context.js';
import { buildMorningBriefing } from '../js/brain/morning-briefing.js';
import { answerCoachQuestion } from '../js/brain/coach-qa.js';
import { dayVerdict } from '../js/brain/day-verdict.js';
import { computeDashboardModel, pickTopInsight } from '../js/home/dashboard-model.js';
import { readinessRowHTML, buildTodayCardModel } from '../js/home/today-card.js';
import { computeLoadAnalytics } from '../js/analytics/calculations/load-calcs.js';
import { addDaysISO } from '../js/dates.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TODAY = '2026-12-19';

// computeDashboardModel resolves readiness against the real calendar day.
// Pin that clock so these fixed-date fixtures stay deterministic when a test
// run crosses midnight (the sleep-confidence assertions otherwise drift).
const RealDate = Date;
// Parse as local noon so the pinned calendar day is TODAY in every CI timezone
// (a +11:00 offset lands on the previous UTC day and breaks local-date lookups).
const FIXED_NOW = RealDate.parse(`${TODAY}T12:00:00`);
class FixtureDate extends RealDate {
  constructor(...args) { super(...(args.length ? args : [FIXED_NOW])); }
  static now() { return FIXED_NOW; }
}
globalThis.Date = FixtureDate;

function loadedWeek(date, rpe = '8', minutes = '45:00') {
  return {
    dates: { mon: date },
    lifts: { mon: { Squat: [{ c: true, w: '100', r: '5' }] } },
    gymRpe: { mon: rpe },
    gymStats: { mon: { time: minutes } },
    runs: {},
  };
}

function withLoadedDates(dates, extra = {}) {
  const weeks = {};
  dates.forEach((date, i) => { weeks[`load_${i}`] = loadedWeek(date); });
  const { weeks: extraWeeks, ...rest } = extra;
  return { ...rest, weeks: { ...weeks, ...(extraWeeks || {}) } };
}

function establishedState(today = TODAY, overrides = {}) {
  const dates = Array.from({ length: 8 }, (_, i) => addDaysISO(today, -28 + Math.round((28 * i) / 7)));
  return withLoadedDates(dates, {
    currentWeek: '1', settings: {}, loadMetrics: { atl: 60, ctl: 70 },
    healthConnect: {}, wellnessLog: [], ...overrides,
  });
}

test('baseline evidence thresholds classify no-history, first-session, early, sparse, returning and established', () => {
  assert.deepEqual(LOAD_BASELINE_RULES, { minObservedDays: 28, minLoadedDays: 8, returnGapDays: 21 });

  const none = buildLoadBaselineEvidence({ weeks: {} }, { throughDate: TODAY });
  assert.equal(none.status, 'no-history');
  assert.equal(none.sufficient, false);
  assert.equal(none.loadedDays, 0);
  assert.equal(none.message, BUILDING_BASELINE_MESSAGE);

  const first = buildLoadBaselineEvidence(withLoadedDates([addDaysISO(TODAY, -2)]), { throughDate: TODAY });
  assert.equal(first.status, 'first-session');
  assert.equal(first.loadedDays, 1);
  assert.equal(first.sufficient, false);

  const earlyDates = Array.from({ length: 5 }, (_, i) => addDaysISO(TODAY, -12 + i * 2));
  const early = buildLoadBaselineEvidence(withLoadedDates(earlyDates), { throughDate: TODAY });
  assert.equal(early.status, 'early-weeks');
  assert.ok(early.observedDays < 28);
  assert.equal(early.sufficient, false);

  const sparseDates = [addDaysISO(TODAY, -30), addDaysISO(TODAY, -20), addDaysISO(TODAY, -10), addDaysISO(TODAY, -1)];
  const sparse = buildLoadBaselineEvidence(withLoadedDates(sparseDates), { throughDate: TODAY });
  assert.equal(sparse.status, 'sparse-history');
  assert.ok(sparse.observedDays >= 28 && sparse.loadedDays < 8);
  assert.equal(sparse.sufficient, false);

  const returningDates = [addDaysISO(TODAY, -32), addDaysISO(TODAY, -30), addDaysISO(TODAY, -25)];
  const returning = buildLoadBaselineEvidence(withLoadedDates(returningDates), { throughDate: TODAY });
  assert.equal(returning.status, 'returning');
  assert.ok(returning.gapDays >= 21);
  assert.equal(returning.sufficient, false);

  const ok = buildLoadBaselineEvidence(establishedState(), { throughDate: TODAY });
  assert.equal(ok.status, 'established');
  assert.equal(ok.sufficient, true);
  assert.equal(ok.loadedDays, 8);
  assert.equal(ok.loadedDays >= LOAD_BASELINE_RULES.minLoadedDays, true);
  assert.equal(ok.observedDays >= LOAD_BASELINE_RULES.minObservedDays, true);
});

test('missing RPE or duration cannot establish positive load evidence', () => {
  const dates = Array.from({ length: 10 }, (_, i) => addDaysISO('2026-12-10', -i));
  const unrated = dates.map((date, i) => ({
    dates: { mon: date },
    lifts: { mon: { Squat: [{ c: true, w: '100', r: '5' }] } },
    gymRpe: { mon: '' },
    gymStats: { mon: { time: '45:00' } },
    runs: {},
  }));
  const state = { weeks: Object.fromEntries(unrated.map((w, i) => [`u_${i}`, w])) };
  const evidence = buildLoadBaselineEvidence(state, { throughDate: dates[0] });
  assert.equal(evidence.status, 'no-history');
  assert.equal(evidence.loadedDays, 0);
  assert.deepEqual(dailyTrainingLoadTimeline(state, { throughDate: dates[0] }).filter((r) => r.load > 0), []);
});

test('archived/imported history and programme switches count by their real dates, not program id', () => {
  const dates = Array.from({ length: 8 }, (_, i) => addDaysISO(TODAY, -28 + Math.round((28 * i) / 7)));
  const weeks = {};
  dates.forEach((date, i) => {
    weeks[i % 2 ? `arch:old_program:${i}` : `arch:import:${i}`] = {
      ...loadedWeek(date), ...(i % 2 ? { activationId: `act_${i}`, programId: 'other_program' } : { activationId: 'imported', programId: 'imported' }),
    };
  });
  const evidence = buildLoadBaselineEvidence({ weeks }, { throughDate: TODAY });
  assert.equal(evidence.status, 'established');
  assert.equal(evidence.sufficient, true);
});

test('sparse baseline projection is identical to canonical daily timeline across historical cutoffs', () => {
  const state = establishedState();
  state.manualActivities = [
    { id: 'manual_1', activityType: 'hiit', localDate: TODAY, durationSec: 2700, rpe: 8 },
    { id: 'manual_2', activityType: 'cycling', localDate: TODAY, durationSec: 3600, rpe: 5 },
    { id: 'manual_3', activityType: 'walking', localDate: addDaysISO(TODAY, -1), durationSec: 1800 },
    { id: 'manual_future', activityType: 'hiit', localDate: addDaysISO(TODAY, 1), durationSec: 2700, rpe: 8 },
  ];
  for (let offset = 31; offset >= 0; offset--) {
    const date = addDaysISO(TODAY, -offset);
    const days = dailyTrainingLoadTimeline(state, { throughDate: date })
      .filter(row => row.load > 0).map(row => row.date);
    assert.deepEqual(buildLoadBaselineEvidence(state, { throughDate: date }), loadBaselineEvidenceFromDates(days, date));
  }
});

test('first-week readiness excludes load and is calm building baseline, never 15/100', () => {
  const firstWeek = withLoadedDates([addDaysISO(TODAY, -2)], {
    settings: {}, currentWeek: '1', loadMetrics: { atl: 37.4, ctl: 15.9 },
    healthConnect: {}, wellnessLog: [],
  });
  const snapshot = buildReadinessSnapshot(firstWeek, { todayISO: TODAY });
  assert.equal(snapshot.ready.baselineBuilding, true);
  assert.equal(snapshot.ready.hasData, false);
  assert.equal(snapshot.ready.score, null);
  assert.equal(snapshot.ready.status, 'Building your baseline');
  assert.equal(snapshot.ready.recommendation, BUILDING_BASELINE_MESSAGE);
  assert.equal(snapshot.ready.available.includes('load'), false);
  assert.equal(snapshot.ready.tone, 'none');
  assert.equal(snapshot.hasLoad, false);
  assert.equal(snapshot.baseline.status, 'first-session');

  const band = buildReadinessBandModel(firstWeek, { todayISO: TODAY });
  assert.equal(band.baselineBuilding, true);
  const html = renderReadiness(band);
  assert.match(html, /Building your baseline/);
  assert.match(html, new RegExp(BUILDING_BASELINE_MESSAGE));
  assert.doesNotMatch(html, /\/100/);

  // A learner with only one signal (sleep) still gets a non-load read, not load.
  const withSleep = {
    ...firstWeek,
    healthConnect: { sleep: [{ date: TODAY, totalHours: 7.5 }] },
  };
  const sleepSnap = buildReadinessSnapshot(withSleep, { todayISO: TODAY });
  assert.ok(sleepSnap.ready.available.includes('sleep'));
  assert.equal(sleepSnap.ready.available.includes('load'), false);
  assert.equal(sleepSnap.ready.components.load, undefined);
});

test('established readiness keeps the existing load component and score', () => {
  const state = establishedState(TODAY, {
    wellnessLog: [{ date: TODAY, sleep: 7.5, mood: 2, soreness: 4 }],
    healthConnect: { sleep: [{ date: TODAY, totalHours: 7 }] },
  });
  const snapshot = buildReadinessSnapshot(state, { todayISO: TODAY });
  assert.equal(snapshot.ready.baselineBuilding, false);
  assert.equal(snapshot.ready.baselineSufficient, true);
  assert.ok(snapshot.ready.available.includes('load'));
  assert.equal(snapshot.ready.components.load, 100);
  assert.equal(typeof snapshot.ready.score, 'number');
  assert.ok(snapshot.ready.score > 50);
});

test('risk suppresses ACWR/deep-fatigue before baseline; spike alone stays watch; corroborated C escalates high', () => {
  const early = withLoadedDates([addDaysISO(TODAY, -2)], {
    currentWeek: '1', weeks: {}, loadMetrics: { atl: 40, ctl: 10 }, healthConnect: {}, wellnessLog: [],
  });
  // Override weeks with only one session date.
  early.weeks = { '1': loadedWeek(addDaysISO(TODAY, -2)) };
  const earlyRisk = assessOvertrainingRisk({
    load: { hasData: true, acwr: 2.4, tsb: -30 },
    ready: { hasData: false, score: null, confidence: 'none' },
  }, early, DAYS, { todayISO: TODAY });
  assert.equal(earlyRisk.level, 'none');
  assert.deepEqual(earlyRisk.signals, []);
  assert.equal(earlyRisk.baselineBuilding, true);

  const base = {
    currentWeek: '2', settings: {}, loadMetrics: { atl: 160, ctl: 100 },
    healthConnect: { sleep: [] }, wellnessLog: [],
  };
  const stackedModel = {
    load: { hasData: true, acwr: 1.6, tsb: -30 },
    ready: { hasData: true, score: 70, confidence: 'high' },
    baseline: { sufficient: true, status: 'established' },
  };
  const alone = assessOvertrainingRisk({
    load: { hasData: true, acwr: 1.6, tsb: -5 },
    ready: { hasData: true, score: 70, confidence: 'high' },
    baseline: { sufficient: true, status: 'established' },
  }, establishedState(TODAY, base), DAYS, { todayISO: TODAY });
  assert.equal(alone.level, 'watch', 'ACWR spike alone is not a high escalation');

  const c = assessOvertrainingRisk(stackedModel, establishedState(TODAY, base), DAYS, { todayISO: TODAY });
  assert.equal(c.level, 'high');
  assert.ok(c.signals.some((s) => s.key === 'acwrSpike'));
  assert.ok(c.signals.some((s) => s.key === 'deepFatigue'));
  assert.match(c.advice, /deload/i);
  assert.doesNotMatch(c.advice, /diagnosis is confirmed|certain injury/i);
});

test('first-week Home/coach/recovery/briefing/verdict/notifications consume the same baseline evidence', () => {
  const firstWeek = withLoadedDates([addDaysISO(TODAY, -2)], {
    settings: { name: 'Synthetic', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon' },
    currentWeek: '1', activeProgramId: 'p', activeActivationId: 'a',
    loadMetrics: { atl: 37.4, ctl: 15.9 }, healthConnect: {}, wellnessLog: [],
  });
  const program = {
    id: 'p', name: 'Plan', totalWeeks: 4,
    days: { mon: { title: 'Full Body', lifts: ['Squat'], runs: 'Rest' } },
  };
  const model = computeDashboardModel(firstWeek, DAYS, program, 'mon');
  assert.equal(model.ready.baselineBuilding, true);
  assert.equal(model.load.hasData, false);
  assert.equal(model.load.status, 'Building');
  assert.equal(model.rec.severity, 'neutral');
  assert.doesNotMatch(`${model.rec.headline} ${model.rec.advice}`, /spiking|overreaching|deload/i);
  assert.ok(!/Load spiking/i.test(pickTopInsight(model)?.text || ''));

  const todayCard = buildTodayCardModel({
    state: { ...firstWeek, settings: { ...firstWeek.settings, onboardingComplete: true } },
    program, model, score: null, projection: null, selectedDay: 'mon', now: new Date(`${TODAY}T09:00:00+11:00`), todayISO: TODAY,
  });
  const row = readinessRowHTML(todayCard);
  assert.match(row, /Building your baseline/);
  assert.match(row, /Keep logging your workouts/);
  assert.doesNotMatch(row, /\/ 100|15/);

  const briefing = buildMorningBriefing({ state: firstWeek, model, score: null, program, selectedDay: 'mon', now: new Date(`${TODAY}T09:00:00+11:00`) });
  assert.match(briefing.readinessLine || '', /Building your baseline/);
  assert.match(briefing.coach.advice || '', /Building your baseline/i);
  assert.equal(dayVerdict(model, firstWeek, program, 'mon').readinessLabel, 'Building your baseline');
  assert.match(answerCoachQuestion('readiness', { model }).answer, /baseline/i);
  assert.match(answerCoachQuestion('am I overtraining?', { model, risk: null }).answer, /clean right now/i);
  assert.match(answerCoachQuestion('should I train today', { model, risk: { level: 'none' }, session: { isRest: false, label: 'Full Body' } }).answer, /baseline/i);

  assert.equal(recoverySignalForState(firstWeek, { todayISO: TODAY }), null);
  const loadAnalytics = computeLoadAnalytics(firstWeek, DAYS, 1);
  assert.equal(loadAnalytics.baseline.sufficient, false);
  assert.equal(loadAnalytics.loadStatus.status, 'Building your baseline');
  assert.equal(loadAnalytics.loadStatus.zone, 'unknown');

  const rec = generateRecommendation(firstWeek, DAYS, program, 'mon', { todayISO: TODAY });
  assert.equal(rec.severity, 'neutral');
  assert.equal(rec.status, 'Building');
  assert.match(rec.advice, /Keep logging your workouts/);
});

test('fixture-equivalent C/D/E/G profile behaviours stay honest', () => {
  const program = {
    id: 'p', name: 'Plan', totalWeeks: 8,
    days: Object.fromEntries(DAYS.map((d) => [d, { title: d, lifts: d === 'mon' ? ['Squat'] : [], runs: 'Rest' }])),
  };
  // C: 4 modest weeks then heavy sessions — baseline established, high escalation.
  const c = withLoadedDates(
    Array.from({ length: 8 }, (_, i) => addDaysISO(TODAY, -30 + Math.round((26 * i) / 7))),
    {
      currentWeek: '5', settings: { name: 'C' }, activeProgramId: 'p', activeActivationId: 'a',
      loadMetrics: { atl: 719, ctl: 411 }, healthConnect: {}, wellnessLog: [],
      weeks: {
        heavy: {
          dates: { mon: TODAY }, lifts: { mon: { Squat: [{ c: true, w: '150', r: '5' }] } },
          gymRpe: { mon: '10' }, gymStats: { mon: { time: '120:00' } }, runs: {},
        },
      },
    },
  );
  const cModel = computeDashboardModel(c, DAYS, program, 'mon');
  assert.equal(cModel.ready.baselineSufficient, true);
  const cRisk = assessOvertrainingRisk(cModel, c, DAYS, { todayISO: TODAY });
  assert.equal(cRisk.level, 'high');
  assert.ok(cRisk.signals.some((s) => s.key === 'acwrSpike'));

  // D: established baseline + sparse sleep stays moderate/developing (not Primed).
  const d = establishedState(TODAY, {
    currentWeek: '5', settings: { name: 'D' }, activeProgramId: 'p', activeActivationId: 'a',
    healthConnect: { connected: true, sleep: [{ date: TODAY, totalHours: 6.8 }, { date: addDaysISO(TODAY, -2), totalHours: 6.5 }], hrv: [], restingHR: [], steps: [] },
  });
  const dModel = computeDashboardModel(d, DAYS, program, 'mon');
  assert.equal(dModel.ready.baselineSufficient, true);
  assert.equal(dModel.ready.confidence, 'moderate');
  assert.match(dModel.ready.status, /Developing read/);

  // E: returning after a 21+ day gap — load interpretation is held back and no high risk.
  const e = withLoadedDates(
    [addDaysISO(TODAY, -30), addDaysISO(TODAY, -28), addDaysISO(TODAY, -26)],
    { currentWeek: '1', settings: { name: 'E' }, activeProgramId: 'p', activeActivationId: 'a', loadMetrics: { atl: 20, ctl: 60 }, healthConnect: {}, wellnessLog: [] },
  );
  const eBaseline = buildLoadBaselineEvidence(e, { throughDate: TODAY });
  assert.equal(eBaseline.status, 'returning');
  const eModel = computeDashboardModel(e, DAYS, program, 'mon');
  assert.equal(eModel.ready.baselineBuilding, true);
  assert.equal(assessOvertrainingRisk(eModel, e, DAYS, { todayISO: TODAY }).level, 'none');
});

test('baseline evidence does not fabricate a positive score or mutate state', () => {
  const state = withLoadedDates([addDaysISO(TODAY, -2)], {
    currentWeek: '1', settings: {}, loadMetrics: { atl: 0, ctl: 0 }, healthConnect: {}, wellnessLog: [],
  });
  const before = JSON.stringify(state);
  const snapshot = buildReadinessSnapshot(state, { todayISO: TODAY });
  assert.equal(snapshot.ready.score, null);
  assert.equal(snapshot.ready.components.load, undefined);
  assert.equal(JSON.stringify(state), before);
});
