// =============================================================================
// PROGRESS FINAL TARGETED CORRECTNESS PASS
//
// Regressions for the independent source review findings:
//   • Record book all-time rows/PR counts isolated by calculation convention
//   • Historical records retain setup + convention for navigation (including
//     archived setups) without mutating the active equipment preference
//   • Programme activation comparisons have no silent 370-day adherence cap,
//     use one activation-membership rule for slots/adherence/PRs, and preserve
//     legacy-week / overlapping-activation semantics
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecordIndex, collectE1rmPrEvents,
} from '../js/strength/pr-index.js';
import { recordsHTML } from '../js/analytics/records-sheet.js';
import {
  buildExerciseDetailModel,
} from '../js/analytics/exercise-detail.js';
import {
  renderExerciseDetail, setExerciseRange,
} from '../js/analytics/views/view-strength-entity.js';
import {
  buildProgressOverview,
} from '../js/analytics/progress-overview.js';
import {
  overviewHTML,
} from '../js/analytics/views/view-progress-overview.js';
import {
  buildPeriodComparison, listComparePeriods,
} from '../js/analytics/period-compare.js';
import { compareResultsHTML } from '../js/analytics/compare-sheet.js';
import { resolveRange, previousRange } from '../js/analytics/ranges.js';
import { indexSlotsByDate } from '../js/analytics/weekly-aggregate.js';
import {
  setupContextFor, setupIdFromBucketKey,
} from '../js/analytics/comparability.js';
import {
  removeExerciseSetup, setActiveExerciseSetup,
} from '../js/workout/exercise-setups.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';
import { exercisePerformanceHistory } from '../js/workout/exercise-history.js';
import { JSDOM } from 'jsdom';

const TODAY = '2026-11-29';
const HOME = { id: 'exs_home', name: 'Home dumbbells' };
const GYM = { id: 'exs_gym', name: 'Commercial gym' };
const DONE = (w, r = 8, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
const week = (date, lifts = {}, extra = {}) => ({ dates: { mon: date }, lifts: { mon: lifts }, ...extra });

function setupState(weeks, options = {}) {
  const setups = options.setups || [HOME, GYM];
  return {
    settings: {
      weightUnit: 'kg',
      distanceUnit: 'km',
      ...(options.prefs === false ? {} : {
        exercisePrefs: {
          'id:dumbbell_bench_press': {
            setups: setups.map((entry) => ({ ...entry })),
            activeSetupId: options.activeSetupId === undefined ? HOME.id : options.activeSetupId,
          },
        },
      }),
      ...(options.settings || {}),
    },
    weeks: Object.fromEntries(weeks.map((entry, index) => [String(index + 1), entry])),
  };
}

function modernSet(state, exerciseName, w, r = 10, extra = {}) {
  const stamped = stampCompletedSet(DONE(w, r, extra), exerciseName, state);
  assert.ok(stamped.calc, 'fixture stamps a valid v2 calculation snapshot');
  return stamped;
}

test('record book isolates all-time rows and PR counts by calculation convention', () => {
  const state = setupState([], { prefs: false });
  state.weeks['1'] = week('2026-11-04', { 'Dumbbell Bench Press': [DONE(55, 10)] }); // legacy e1RM 73.3
  state.weeks['2'] = week('2026-11-06', { 'Dumbbell Bench Press': [modernSet(state, 'Dumbbell Bench Press', 21)] }); // v2 42×10 e1RM 56
  state.weeks['3'] = week('2026-11-11', { 'Dumbbell Bench Press': [modernSet(state, 'Dumbbell Bench Press', 21.5)] }); // v2 e1RM 57.3 PR
  state.weeks['4'] = week('2026-11-12', { 'Dumbbell Bench Press': [DONE(60, 10)] }); // legacy e1RM 80 PR

  const model = buildRecordIndex(state);
  assert.equal(model.rows.length, 2, 'one row per lift + setup + convention, never one merged all-time best');
  const legacyRow = model.rows.find((row) => row.cohort === 'legacy');
  const currentRow = model.rows.find((row) => row.cohort !== 'legacy');
  assert.ok(legacyRow && currentRow, 'both convention rows survive');
  assert.equal(legacyRow.bestE1rm, 80, 'legacy best is its own max, not the v2 max');
  assert.equal(legacyRow.bestDate, '2026-11-12');
  assert.equal(legacyRow.prCount, 1);
  assert.equal(legacyRow.setupLabel, undefined, 'legacy/no-setup rows keep their historical shape');
  assert.equal(currentRow.bestE1rm, 57.3, 'current row is not suppressed or inflated by the heavier legacy set');
  assert.equal(currentRow.bestDate, '2026-11-11');
  assert.equal(currentRow.prCount, 1);
  assert.equal(legacyRow.conventionLabel, 'legacy convention');
  assert.equal(currentRow.conventionLabel, 'current convention');

  const events = model.allEvents;
  assert.equal(events.length, 2, 'each convention earns only its own PR events');
  const legacyEvent = events.find((event) => event.cohort === 'legacy');
  const currentEvent = events.find((event) => event.cohort !== 'legacy');
  assert.equal(legacyEvent.date, '2026-11-12');
  assert.ok(Math.abs(legacyEvent.previousBest - 73.3) < 0.2, 'legacy baseline comes from legacy history');
  assert.equal(legacyEvent.conventionLabel, 'legacy convention');
  assert.equal(currentEvent.date, '2026-11-11');
  assert.ok(Math.abs(currentEvent.previousBest - 56) < 0.1, 'v2 baseline comes from v2 history');
  assert.equal(currentEvent.conventionLabel, 'current convention');
  assert.ok(legacyRow.bestE1rm > currentRow.bestE1rm, 'incompatible conventions no longer compete for one best');

  const html = recordsHTML(model, 'kg');
  assert.match(html, /Dumbbell Bench Press · legacy convention/);
  assert.match(html, /Dumbbell Bench Press · current convention/);
  assert.equal((html.match(/records-table__row/g) || []).length, 2);
  assert.equal((html.match(/records-feed__row/g) || []).length, 2);
  assert.match(html, /data-record-cohort="legacy"/);
  assert.match(html, new RegExp(`data-record-cohort="${currentRow.cohort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));

  // Underlying evidence agrees with the displayed convention row.
  const now = new Date(`${TODAY}T12:00:00`);
  const legacyDetail = buildExerciseDetailModel(state, 'Dumbbell Bench Press', {
    range: 'all', now, setupId: null, cohort: 'legacy',
  });
  assert.ok(legacyDetail.sessions.some((row) => row.date === legacyRow.bestDate && row.e1rm === Math.round(legacyRow.bestE1rm * 10) / 10));
  assert.equal(legacyDetail.sessions.some((row) => row.date === '2026-11-06'), false);
  const currentDetail = buildExerciseDetailModel(state, 'Dumbbell Bench Press', {
    range: 'all', now, setupId: null, cohort: currentRow.cohort,
  });
  assert.ok(currentDetail.sessions.some((row) => row.date === currentRow.bestDate && row.e1rm === Math.round(currentRow.bestE1rm * 10) / 10));
  assert.equal(currentDetail.sessions.some((row) => row.date === '2026-11-04'), false);
});

test('single legacy convention keeps its historical record-book presentation and event shape', () => {
  const state = setupState([
    week('2026-11-04', { 'Back Squat': [DONE(100, 5)] }),
    week('2026-11-11', { 'Back Squat': [DONE(105, 5)] }),
  ], { prefs: false });
  const model = buildRecordIndex(state);
  assert.equal(model.rows.length, 1);
  assert.equal(model.rows[0].conventionLabel, undefined, 'no noisy convention suffix when only one convention exists');
  assert.equal(model.rows[0].cohort, 'legacy');
  assert.equal(model.feed.length, 1);
  assert.equal(model.feed[0].conventionLabel, undefined);
  const html = recordsHTML(model, 'kg');
  assert.doesNotMatch(html, /legacy convention<\/span>|current convention<\/span>/);
  assert.doesNotMatch(html, /Back Squat · (legacy|current) convention/);
  // Direct collector default keeps its pre-existing exact legacy event shape.
  const events = collectE1rmPrEvents(indexSlotsByDate(state).allByDate);
  assert.equal(events.length, 1);
  assert.deepEqual(Object.keys(events[0]).sort(), ['date', 'e1rm', 'lift', 'previousBest']);
});

test('record navigation payloads retain historical setup and convention across every record surface', () => {
  // Two setup buckets, both with PR events, and both conventions on Home.
  const state = setupState([
    week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-06', { 'Dumbbell Bench Press': [DONE(30, 8, { setupId: GYM.id })] }),
    week('2026-11-11', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-13', { 'Dumbbell Bench Press': [DONE(35, 8, { setupId: GYM.id })] }),
  ]);
  state.weeks['5'] = week('2026-11-18', { 'Dumbbell Bench Press': [modernSet(state, 'Dumbbell Bench Press', 27, 8, { setupId: HOME.id })] });
  state.weeks['6'] = week('2026-11-20', { 'Dumbbell Bench Press': [modernSet(state, 'Dumbbell Bench Press', 28, 8, { setupId: HOME.id })] });
  const index = buildRecordIndex(state);
  const homeCurrentRow = index.rows.find((row) => row.setupId === HOME.id && row.cohort !== 'legacy');
  assert.ok(homeCurrentRow, 'convention collision row exists for Home after legacy + v2 sessions');
  assert.equal(homeCurrentRow.conventionLabel, 'current convention');
  const html = recordsHTML(index, 'kg');
  // Featured/feed event attributes + table rows all carry exact setup key/cohort/date.
  for (const event of index.feed.slice(0, 2)) {
    assert.match(html, new RegExp(`data-record-setup-key="${event.setupId ? `setup:${event.setupId}` : 'legacy'}"`));
    assert.match(html, new RegExp(`data-record-cohort="${event.cohort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
    assert.match(html, new RegExp(`data-record-date="${event.date}"`));
  }
  assert.match(html, /data-record-setup-key="setup:exs_home"/);
  assert.match(html, /data-record-convention-label="current convention"/);

  // Progress record card + fallback best row navigation payloads.
  const range = resolveRange('30d', TODAY);
  const story = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  const overview = overviewHTML(story, { unit: 'kg' });
  assert.match(overview, /data-record-setup-key="setup:exs_home"/);
  assert.match(overview, /data-record-setup-key="setup:exs_gym"/);
  assert.match(overview, /data-record-cohort="/);
  assert.match(overview, /data-record-date="/);
  assert.match(overview, /data-record-convention-label="current convention"/);
  const baselineRange = resolveRange('7d', '2026-11-08'); // only baseline sessions, no PR events
  const fallbackStory = buildProgressOverview(state, { range: baselineRange, previous: previousRange(baselineRange), todayISO: '2026-11-08' });
  assert.equal(fallbackStory.records.isFallback, true);
  const fallbackHTML = overviewHTML(fallbackStory, { unit: 'kg' });
  assert.match(fallbackHTML, /data-record-setup-key="setup:exs_home"/);
  assert.match(fallbackHTML, /data-record-cohort="/);

  // Compare-period PR action retains the event's setup and convention.
  const comparison = buildPeriodComparison(state, {
    todayISO: TODAY,
    a: { id: 'a', kind: 'range', startISO: '2026-11-01', endISO: '2026-11-15' },
    b: { id: 'b', kind: 'range', startISO: '2026-11-16', endISO: '2026-11-29' },
  });
  const compareHTML = compareResultsHTML(comparison, 'kg');
  assert.match(compareHTML, /class="pc-pr"/);
  assert.match(compareHTML, /data-record-setup-key="setup:exs_home"/);
  assert.match(compareHTML, /data-record-setup-key="setup:exs_gym"/);
  assert.match(compareHTML, /data-record-cohort="/);
  assert.match(compareHTML, /data-record-date="/);
});

test('historical exercise detail resolves archived setup and exact convention without mutating active preferences', () => {
  const state = setupState([
    week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-11', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-18', { 'Dumbbell Bench Press': [DONE(30, 8, { setupId: GYM.id })] }),
    week('2026-11-20', { 'Dumbbell Bench Press': [DONE(35, 8, { setupId: GYM.id })] }),
  ], { setups: [HOME, GYM] });
  removeExerciseSetup(state, 'Dumbbell Bench Press', GYM.id);
  assert.equal(state.settings.exercisePrefs['id:dumbbell_bench_press'].activeSetupId, HOME.id);
  const snapshot = JSON.stringify(state);
  const now = new Date(`${TODAY}T12:00:00`);
  const index = buildRecordIndex(state);
  const gymRow = index.rows.find((row) => row.setupId === GYM.id);
  assert.ok(gymRow && gymRow.setupLabel === 'Commercial gym');
  assert.equal(setupIdFromBucketKey('legacy'), null);
  assert.equal(setupIdFromBucketKey(`setup:${GYM.id}`), GYM.id);

  // Ordinary navigation stays on the active setup + latest convention.
  const ordinary = buildExerciseDetailModel(state, 'Dumbbell Bench Press', { range: 'all', now });
  assert.equal(ordinary.setupContext.setupId, HOME.id);
  assert.deepEqual(ordinary.sessions.map((row) => row.date).sort(), ['2026-11-04', '2026-11-11']);

  // Historical navigation pins the archived gym bucket + convention.
  const gym = buildExerciseDetailModel(state, 'Dumbbell Bench Press', {
    range: 'all', now, setupId: gymRow.setupId, cohort: gymRow.cohort,
  });
  assert.equal(gym.setupContext.setupId, GYM.id);
  assert.equal(gym.setupContext.label, 'Commercial gym');
  assert.equal(gym.setupContext.archived, true);
  assert.equal(gym.setupContext.historical, true);
  assert.equal(gym.historicalRecord, true);
  assert.equal(gym.recordContextDiffers, true);
  assert.ok(gym.sessions.length === 2 && gym.sessions.every((row) => /3[05]kg × 8/.test(row.top.text)));
  assert.equal(gym.sessions.some((row) => row.date === '2026-11-04'), false, 'home session is not silently substituted');
  assert.equal(JSON.stringify(state), snapshot, 'opening a historical record never mutates active setup preferences');
  assert.equal(setActiveExerciseSetup(state, 'Dumbbell Bench Press', GYM.id), false, 'archived setup stays archived');

  // Explicit no-setup/legacy bucket is also addressable while Home is active.
  const legacy = buildExerciseDetailModel(state, 'Dumbbell Bench Press', {
    range: 'all', now, setupId: null, cohort: 'current convention', // concrete cohort string
  });
  assert.equal(legacy.setupContext.displayLabel, 'No setup');
  assert.equal(legacy.recordContextDiffers, true);
  assert.equal(legacy.sessions.length, 0, 'unmatched requested convention does not borrow another cohort');

  // Rendered historical context names the archived setup + convention and the
  // no-mutation guarantee; ordinary rendering keeps the active setup line.
  const dom = new JSDOM('<!doctype html><body><div id="strengthEntityDetail"></div></body>');
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  globalThis.document = dom.window.document;
  globalThis.window = dom.window;
  try {
    setExerciseRange('all');
    renderExerciseDetail(state, {
      id: 'dumbbell_bench_press', name: 'Dumbbell Bench Press',
      setupId: gymRow.setupId, cohort: gymRow.cohort,
      conventionLabel: gymRow.conventionLabel || '', historicalRecord: true,
    });
    const historicalHtml = dom.window.document.getElementById('strengthEntityDetail').innerHTML;
    assert.match(historicalHtml, /Record context · Commercial gym \(archived\)/);
    assert.match(historicalHtml, /Your active setup was not changed/);
    assert.match(historicalHtml, /35kg × 8/);
    assert.doesNotMatch(historicalHtml, /Record context · Home dumbbells/);
    renderExerciseDetail(state, { id: 'dumbbell_bench_press', name: 'Dumbbell Bench Press' });
    const ordinaryHtml = dom.window.document.getElementById('strengthEntityDetail').innerHTML;
    assert.match(ordinaryHtml, /Setup · Home dumbbells/);
    assert.doesNotMatch(ordinaryHtml, /Record context/);
    assert.match(ordinaryHtml, /22\.5kg × 8/);
    assert.equal(JSON.stringify(state), snapshot, 'rendering either path leaves active setup state untouched');
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});

test('activation adherence projects the full run beyond 370 days without silent truncation', () => {
  const program = {
    id: 'long_plan', name: 'Year Plus Plan', totalWeeks: 60,
    days: {
      mon: { title: 'Strength', lifts: ['Bench Press'], desc: 'Bench Press 3x5' },
      tue: { title: 'Rest', lifts: [], desc: '' },
      wed: { title: 'Rest', lifts: [], desc: '' },
      thu: { title: 'Rest', lifts: [], desc: '' },
      fri: { title: 'Rest', lifts: [], desc: '' },
      sat: { title: 'Rest', lifts: [], desc: '' },
      sun: { title: 'Rest', lifts: [], desc: '' },
    },
  };
  const weeks = {};
  const start = Date.UTC(2025, 0, 6, 12); // Monday
  for (let i = 0; i < 60; i += 1) {
    const date = new Date(start + i * 7 * 86400000).toISOString().slice(0, 10);
    weeks[String(i + 1)] = {
      activationId: 'act_long', programId: 'long_plan',
      dates: { mon: date },
      lifts: { mon: { 'Bench Press': [DONE(80, 5)] } },
    };
  }
  const state = {
    settings: { weightUnit: 'kg' },
    activeProgramId: 'long_plan',
    activeActivationId: 'act_long',
    activations: [{ id: 'act_long', programId: 'long_plan', startWeek: 1, startedAt: '2025-01-06T00:00:00Z' }],
    customPrograms: [program],
    weeks,
  };
  const periods = listComparePeriods(state, { todayISO: '2026-03-01' });
  const activation = periods.find((entry) => entry.kind === 'activation');
  assert.ok(activation);
  assert.equal(activation.startISO, '2025-01-06');
  assert.equal(activation.endISO, '2026-02-23');
  const model = buildPeriodComparison(state, {
    todayISO: '2026-03-01',
    a: activation,
    b: { id: 'b', kind: 'range', startISO: '2026-02-16', endISO: '2026-02-22' },
  });
  assert.equal(model.a.adherence.planned, 60, 'all 60 weekly strength days count (the old 370-day cap stopped at 53)');
  assert.equal(model.a.adherence.logged, 60);
  assert.equal(model.a.adherence.pct, 100);
  assert.match(model.a.adherence.basis, /Current schedule projected/);
  assert.match(model.notes[3], /all activation dates/);
});

test('activation membership is consistent for overlapping activations, legacy weeks, adherence and PR counts', () => {
  const program = {
    id: 'overlap_plan', name: 'Overlap Plan', totalWeeks: 4,
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], desc: 'Bench Press 3x5' },
      tue: { title: 'Rest', lifts: [], desc: '' },
      wed: { title: 'Rest', lifts: [], desc: '' },
      thu: { title: 'Lower', lifts: ['Back Squat'], desc: 'Back Squat 3x5' },
      fri: { title: 'Rest', lifts: [], desc: '' },
      sat: { title: 'Rest', lifts: [], desc: '' },
      sun: { title: 'Rest', lifts: [], desc: '' },
    },
  };
  const state = {
    settings: { weightUnit: 'kg' },
    activeProgramId: 'overlap_plan',
    activeActivationId: 'act_legacy',
    activations: [
      { id: 'act_legacy', programId: 'overlap_plan', startWeek: 1, startedAt: '2026-11-02T00:00:00Z' },
      { id: 'act_other', programId: 'overlap_plan', startWeek: 1, startedAt: '2026-11-02T00:00:00Z' },
    ],
    customPrograms: [program],
    weeks: {
      // Legacy weeks carry no activationId: they belong to the active legacy run.
      '1': { programId: 'overlap_plan', dates: { mon: '2026-11-02' }, lifts: { mon: { 'Bench Press': [DONE(80, 5)] } } },
      '2': { programId: 'overlap_plan', dates: { mon: '2026-11-09' }, lifts: { mon: { 'Bench Press': [DONE(85, 5)] } } },
      // A stamped empty scaffold keeps the other activation's window starting
      // 2 Nov without manufacturing a logged strength session for it.
      '3': { activationId: 'act_other', programId: 'overlap_plan', dates: { mon: '2026-11-02' }, lifts: {} },
      '4': { activationId: 'act_other', programId: 'overlap_plan', dates: { thu: '2026-11-05' }, lifts: { thu: { 'Back Squat': [DONE(100, 5)] } } },
      '5': { activationId: 'act_other', programId: 'overlap_plan', dates: { mon: '2026-11-09' }, lifts: { mon: { 'Back Squat': [DONE(105, 5)] } } },
    },
  };
  const periods = listComparePeriods(state, { todayISO: '2026-11-15' });
  const legacyActivation = periods.find((entry) => entry.id === 'activation:act_legacy');
  const otherActivation = periods.find((entry) => entry.id === 'activation:act_other');
  assert.ok(legacyActivation, 'legacy weeks belong to the active activation entry');
  assert.ok(otherActivation, 'overlapping stamped activation is separately selectable');
  assert.equal(legacyActivation.startISO, '2026-11-02');
  assert.equal(otherActivation.startISO, '2026-11-02');

  const model = buildPeriodComparison(state, {
    todayISO: '2026-11-15', a: legacyActivation, b: otherActivation,
  });
  // Membership: each activation sees only its own slots even on shared dates.
  assert.equal(model.a.totals.strengthSessions, 2, 'legacy weeks count for the active legacy activation');
  assert.equal(model.b.totals.strengthSessions, 2, 'other activation counts only its own two sessions');
  assert.equal(model.a.totals.workingSets, 2);
  assert.equal(model.b.totals.workingSets, 2);
  assert.equal(model.a.exercises.some((entry) => entry.name === 'Barbell Bench Press'), true);
  assert.equal(model.a.exercises.some((entry) => entry.name === 'Back Squat'), false);
  assert.equal(model.b.exercises.some((entry) => entry.name === 'Back Squat'), true);
  assert.equal(model.b.exercises.some((entry) => entry.name === 'Barbell Bench Press'), false);

  // PRs: each event is attributed to the exact session's activation membership.
  const index = buildRecordIndex(state);
  const benchEvent = index.allEvents.find((event) => event.lift === 'Barbell Bench Press');
  const squatEvent = index.allEvents.find((event) => event.lift === 'Back Squat');
  assert.equal(benchEvent?.activationId, 'act_legacy');
  assert.equal(squatEvent?.activationId, 'act_other');
  assert.equal(model.a.prCount, 1);
  assert.equal(model.a.prs[0].lift, 'Barbell Bench Press');
  assert.equal(model.b.prCount, 1);
  assert.equal(model.b.prs[0].lift, 'Back Squat');

  // Adherence uses the same membership: legacy week slot on 2 Nov must not be
  // credited to the other activation. Program = Mon + Thu = 3 planned days in
  // 2–9 Nov; legacy logged Mon 2 + Mon 9 (2/3), other logged Thu 5 + Mon 9 (2/3).
  assert.equal(model.a.adherence.planned, 3);
  assert.equal(model.a.adherence.logged, 2);
  assert.equal(model.a.adherence.pct, 67);
  assert.equal(model.b.adherence.planned, 3);
  assert.equal(model.b.adherence.logged, 2);
  assert.equal(model.b.adherence.pct, 67);
  assert.match(compareResultsHTML(model, 'kg'), /67% · 2 of 3 planned days/);
});

test('legacy weeks without any stored activation identity still compare consistently', () => {
  const program = {
    id: 'legacy_plan', name: 'Legacy Plan', totalWeeks: 2,
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], desc: 'Bench Press 3x5' },
      tue: { title: 'Rest', lifts: [], desc: '' },
      wed: { title: 'Rest', lifts: [], desc: '' },
      thu: { title: 'Rest', lifts: [], desc: '' },
      fri: { title: 'Rest', lifts: [], desc: '' },
      sat: { title: 'Rest', lifts: [], desc: '' },
      sun: { title: 'Rest', lifts: [], desc: '' },
    },
  };
  const state = {
    settings: { weightUnit: 'kg' },
    activeProgramId: 'legacy_plan',
    customPrograms: [program],
    weeks: {
      '1': { programId: 'legacy_plan', dates: { mon: '2026-11-02' }, lifts: { mon: { 'Bench Press': [DONE(80, 5)] } } },
      '2': { programId: 'legacy_plan', dates: { mon: '2026-11-09' }, lifts: { mon: { 'Bench Press': [DONE(85, 5)] } } },
    },
  };
  const periods = listComparePeriods(state, { todayISO: '2026-11-15' });
  const activation = periods.find((entry) => entry.kind === 'activation');
  assert.equal(activation.id, 'activation:current', 'unstamped legacy state keeps the historical current bucket id');
  const model = buildPeriodComparison(state, {
    todayISO: '2026-11-15', a: activation, b: { id: 'b', kind: 'range', startISO: '2026-11-10', endISO: '2026-11-15' },
  });
  assert.equal(model.a.totals.strengthSessions, 2);
  assert.equal(model.a.adherence.planned, 2);
  assert.equal(model.a.adherence.logged, 2);
  assert.equal(model.a.prCount, 1);
  assert.equal(model.a.prs[0].activationId, 'current');
});
