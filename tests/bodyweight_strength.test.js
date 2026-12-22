// =============================================================================
// TI5 — bodyweight trend beside dated strength evidence
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBodyweightModel, weightRate } from '../js/metrics/bodyweight.js';
import { buildBodyweightStrengthContext, isSmallBodyweightChange } from '../js/analytics/bodyweight-strength.js';
import { comparableWeightedSet } from '../js/strength/e1rm.js';
import { bodyweightStrengthHTML } from '../js/analytics/views/view-bodyweight.js';
import { validateImport } from '../js/state/import-validate.js';

const NOW = Date.parse('2026-11-19T12:00:00');
const PROGRAM = {
  id: 'prog_ti5', name: 'TI5 Build', totalWeeks: 8,
  days: {
    mon: { title: 'Upper', lifts: ['Bench Press'], desc: 'Bench Press (3x5)' },
    tue: { title: 'Rest', lifts: [], desc: '' },
    wed: { title: 'Lower', lifts: ['Back Squat'], desc: 'Back Squat (3x5)' },
    thu: { title: 'Rest', lifts: [], desc: '' },
    fri: { title: 'Rest', lifts: [], desc: '' },
    sat: { title: 'Rest', lifts: [], desc: '' },
    sun: { title: 'Rest', lifts: [], desc: '' },
  },
  weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [String(i + 1), { sets: 3, reps: 5, intensityLabel: 'Working Sets' }])),
};

const weighIns = [
  ['2026-10-30', 82.00], ['2026-11-01', 81.88], ['2026-11-03', 81.76],
  ['2026-11-05', 81.64], ['2026-11-07', 81.52], ['2026-11-09', 81.40],
  ['2026-11-11', 81.28], ['2026-11-13', 81.16], ['2026-11-15', 81.04],
  ['2026-11-17', 80.92], ['2026-11-19', 80.80],
].map(([date, weight]) => ({ date, weight }));

function sets(weight, { reps = 5, tr = 5, complete = true } = {}) {
  return [0, 1, 2].map(() => ({ w: String(weight), r: String(reps), tr, c: complete }));
}

function week({ key, day, date, lift, weight, activationId = 'act', programId = 'prog_ti5', status = 'finished', summary = true, oneOff = null, equipmentProfileId = null }) {
  const value = {
    activationId: oneOff ? null : activationId,
    programId: oneOff ? null : programId,
    dates: { [day]: date },
    lifts: { [day]: { [lift]: sets(weight) } },
    sessionStatus: status ? { [day]: status } : {},
    sessionSummary: summary ? { [day]: { plannedSets: 3, completedSets: 3, finishedAt: `${date}T09:00:00Z` } } : {},
    runs: {}, runSessions: {}, notes: {}, gymStats: {}, liftMeta: {}, bodyWeight: {},
  };
  if (oneOff) Object.assign(value, oneOff);
  if (equipmentProfileId) value.equipmentProfileId = equipmentProfileId;
  return [key, value];
}

function stateWith(weeks, { activeProgramId = 'prog_ti5', activeActivationId = 'act', log = weighIns, program = PROGRAM } = {}) {
  return {
    activeProgramId,
    activeActivationId,
    customPrograms: [program],
    activations: [{ id: 'act', programId: 'prog_ti5', startWeek: 1, startedAt: '2026-10-01T09:00:00Z', status: 'active' }],
    settings: { weightUnit: 'kg', weekStartDay: 'mon', activeEquipmentProfileId: null },
    bodyWeightLog: log,
    weeks: Object.fromEntries(weeks),
  };
}

function baseWeeks() {
  return [
    week({ key: '1', day: 'mon', date: '2026-11-02', lift: 'Bench Press', weight: 100 }),
    week({ key: '2', day: 'mon', date: '2026-11-09', lift: 'Bench Press', weight: 100 }),
    week({ key: '3', day: 'mon', date: '2026-11-16', lift: 'Bench Press', weight: 100 }),
    week({ key: '4', day: 'wed', date: '2026-11-04', lift: 'Back Squat', weight: 140 }),
    week({ key: '5', day: 'wed', date: '2026-11-11', lift: 'Back Squat', weight: 145 }),
    week({ key: '6', day: 'wed', date: '2026-11-18', lift: 'Back Squat', weight: 145 }),
  ];
}

test('the 21-day context shares the fitted rate and pairs two dated strength rows', () => {
  const state = stateWith(baseWeeks());
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  assert.equal(context.enough, true);
  assert.equal(context.rate, model.rate, 'the view reuses the one fitted rate');
  assert.equal(context.start, '2026-10-30');
  assert.equal(context.end, '2026-11-19');
  assert.equal(context.mid, '2026-11-09');
  assert.equal(context.rows.length, 2);
  const bench = context.rows.find((row) => row.exercise === 'Barbell Bench Press');
  const squat = context.rows.find((row) => row.exercise === 'Back Squat');
  assert.equal(bench.total, 3);
  assert.equal(bench.direction, 'similar');
  assert.equal(bench.halfNote, 'One workout in the later half');
  assert.equal(squat.direction, 'higher');
  assert.equal(squat.earlierCount, 1);
  assert.equal(squat.laterCount, 2);
  assert.equal(squat.halfNote, 'One workout in the earlier half');
});

test('the section moves the rate, labels the window and links exact history', () => {
  const state = stateWith(baseWeeks());
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  const html = bodyweightStrengthHTML(context, model, { unit: 'kg' });
  assert.match(html, /Bodyweight and strength/);
  assert.match(html, /30 Oct to 19 Nov · same 21 days/);
  assert.match(html, /Bodyweight trend/);
  assert.match(html, /−0\.4 kg\/week \(estimated\)/);
  assert.match(html, /11 weigh-ins · fitted trend/);
  assert.match(html, /These trends describe the same period\. They can’t tell you what caused the change\./);
  assert.match(html, /Show comparison data/);
  assert.match(html, /data-action="open-activity-detail"/);
  assert.match(html, /data-coaching-return="1"/);
  assert.match(html, /One workout in the later half/);
});

test('imperial display converts the rate and estimates once', () => {
  const state = stateWith(baseWeeks(), { log: weighIns });
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  const html = bodyweightStrengthHTML(context, model, { unit: 'lb' });
  assert.match(html, /lb\/week \(estimated\)/);
  assert.match(html, /estimated 1RM/);
  assert.doesNotMatch(html, /kg\/week/);
});

test('small direction has an inclusive 0.25% boundary', () => {
  assert.equal(isSmallBodyweightChange({ pct: 0.249 }), true);
  assert.equal(isSmallBodyweightChange({ pct: -0.249 }), true);
  assert.equal(isSmallBodyweightChange({ pct: 0.25 }), false);
  assert.equal(isSmallBodyweightChange({ pct: -0.25 }), false);
});

test('insufficient weight evidence hides the joint comparison', () => {
  const sparse = weighIns.slice(0, 3);
  const state = stateWith(baseWeeks(), { log: sparse });
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  assert.equal(model.rate.enough, false);
  assert.equal(context.enough, false);
  assert.equal(bodyweightStrengthHTML(context, model), '');
});

test('sparse or incompatible strength keeps the rate and says so', () => {
  const state = stateWith(baseWeeks().slice(0, 2));
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  assert.equal(context.rows.length, 0);
  const html = bodyweightStrengthHTML(context, model);
  assert.match(html, /There aren’t enough comparable lifts in these 21 days\./);
  assert.match(html, /Bodyweight trend/);
});

test('activation, plan and explicit-finish mismatches are excluded', () => {
  const changed = baseWeeks();
  changed[0][1].activationId = 'other';
  changed[1][1].programId = 'other_plan';
  changed[2][1].sessionStatus = {};
  changed[2][1].sessionSummary = {};
  const state = stateWith(changed);
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  assert.equal(context.rows.some((row) => row.exercise === 'Barbell Bench Press'), false);
});

test('an incompatible or unverifiable equipment profile is not joined', () => {
  const weeks = baseWeeks();
  for (const [key, value] of weeks) {
    if (['1', '2', '3'].includes(key)) value.equipmentProfileId = 'gym';
  }
  weeks[0][1].equipmentProfileId = 'home';
  const state = stateWith(weeks);
  state.settings.activeEquipmentProfileId = null;
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  assert.equal(context.rows.some((row) => row.exercise === 'Barbell Bench Press'), false);
});

test('one-off occurrences need the same routine source and explicit finish', () => {
  const oneOff = (key, date, routineId, status = 'finished', summary = true) => week({
    key, day: 'mon', date, lift: 'Bench Press', weight: 90,
    oneOff: { sessionId: `str_${key}`, sessionKind: 'copy', sourceRoutineId: routineId },
    status, summary,
  });
  const weeks = [
    oneOff('o1', '2026-11-02', 'routine_a'),
    oneOff('o2', '2026-11-09', 'routine_a'),
    oneOff('o3', '2026-11-16', 'routine_a'),
    oneOff('o4', '2026-11-05', 'routine_b'),
  ];
  const state = stateWith(weeks);
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  assert.equal(context.rows.length, 1);
  assert.equal(context.rows[0].total, 3, 'only the shared routine source forms one cohort');
  assert.equal(context.rows[0].dates.every((entry) => entry.date.startsWith('2026-11')), true);
  assert.equal(context.rows[0].dates.some((entry) => entry.date === '2026-11-05'), false);
});

test('at most two lifts are shown, sorted by supporting dates then canonical id', () => {
  const program = {
    ...PROGRAM,
    days: { ...PROGRAM.days, fri: { title: 'Pull', lifts: ['Deadlift'], desc: 'Deadlift (3x5)' } },
  };
  const weeks = [
    ...baseWeeks(),
    week({ key: '7', day: 'fri', date: '2026-10-30', lift: 'Deadlift', weight: 180 }),
    week({ key: '8', day: 'fri', date: '2026-11-06', lift: 'Deadlift', weight: 180 }),
    week({ key: '9', day: 'fri', date: '2026-11-13', lift: 'Deadlift', weight: 180 }),
  ];
  const state = stateWith(weeks, { program });
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program });
  assert.equal(context.rows.length, 2);
  assert.equal(context.rows.some((row) => row.exercise === 'Deadlift'), false);
  assert.deepEqual(context.rows.map((row) => row.exercise), ['Back Squat', 'Barbell Bench Press']);
});

test('inferred legacy finishes do not supply strength context', () => {
  const weeks = baseWeeks().map(([key, value]) => {
    value.sessionStatus = {};
    value.sessionSummary = {};
    value.gymStats = { mon: { time: '45:00' }, wed: { time: '45:00' } };
    return [key, value];
  });
  const state = stateWith(weeks);
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  assert.equal(context.rows.length, 0);
});


test('the shared comparable set contract rejects malformed, timed and high-rep sets', () => {
  assert.ok(comparableWeightedSet('Bench Press', { w: '100', r: '5', tr: 5, c: true }));
  assert.ok(comparableWeightedSet('Bench Press', { w: 100, r: 5, tr: 5, c: true }));
  assert.equal(comparableWeightedSet('Bench Press', { w: '100kg', r: '5', tr: 5, c: true }), null);
  assert.equal(comparableWeightedSet('Bench Press', { w: '100', r: '5.5', tr: 5, c: true }), null);
  assert.equal(comparableWeightedSet('Bench Press', { w: '100', r: '5', tr: 5.5, c: true }), null);
  assert.equal(comparableWeightedSet('Bench Press', { w: '100', r: '5', tr: 0, c: true }), null);
  assert.equal(comparableWeightedSet('Bench Press', { w: '100', r: '13', tr: 13, c: true }), null);
  assert.equal(comparableWeightedSet('Bench Press', { w: '100', r: '5', tr: 5, c: true, role: 'repmax' }), null);
  assert.equal(comparableWeightedSet('Bench Press', { mode: 'time', sec: '30', c: true }), null);
  assert.equal(comparableWeightedSet('Bench Press', { w: '100', r: '5', tr: 5, c: true, bw: true }), null);
});

test('a high-rep set does not erase otherwise valid occurrence evidence', () => {
  const weeks = baseWeeks();
  weeks[0][1].lifts.mon['Bench Press'].push({ w: '60', r: '15', tr: 15, c: true });
  const state = stateWith(weeks);
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  assert.equal(context.rows.some((row) => row.exercise === 'Barbell Bench Press'), true);
});

test('the latest unambiguous same-day occurrence wins, not the highest estimate', () => {
  const weeks = baseWeeks();
  weeks[1][1].gymStats = { mon: { startedAt: 1000 } };
  const duplicate = week({ key: 'dup', day: 'mon', date: '2026-11-09', lift: 'Bench Press', weight: 90 });
  duplicate[1].gymStats = { mon: { startedAt: 2000 } };
  weeks.push(duplicate);
  const state = stateWith(weeks);
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  const bench = context.rows.find((row) => row.exercise === 'Barbell Bench Press');
  const chosen = bench.dates.find((entry) => entry.date === '2026-11-09');
  assert.ok(chosen.e1rm < 110, `the later low estimate wins (${chosen.e1rm})`);
});

test('ambiguous timestamps and mixed prescription evidence drop the occurrence', () => {
  const ambiguousWeeks = baseWeeks();
  const ambiguousDup = week({ key: 'dup', day: 'mon', date: '2026-11-09', lift: 'Bench Press', weight: 90 });
  ambiguousWeeks.push(ambiguousDup);
  const ambiguousState = stateWith(ambiguousWeeks);
  const ambiguousModel = buildBodyweightModel(ambiguousState, { now: NOW });
  const ambiguous = buildBodyweightStrengthContext(ambiguousState, { rate: ambiguousModel.rate, program: PROGRAM });
  assert.equal(ambiguous.rows.some((row) => row.exercise === 'Barbell Bench Press'), false);

  const mixedWeeks = baseWeeks();
  mixedWeeks[0][1].lifts.mon['Bench Press'][1] = { w: '100', r: '8', tr: 8, c: true };
  const mixedState = stateWith(mixedWeeks);
  const mixedModel = buildBodyweightModel(mixedState, { now: NOW });
  const mixed = buildBodyweightStrengthContext(mixedState, { rate: mixedModel.rate, program: PROGRAM });
  assert.equal(mixed.rows.some((row) => row.exercise === 'Barbell Bench Press'), false);
});

test('null activation identities and malformed finish snapshots cannot supply programme evidence', () => {
  const nullActivation = stateWith(baseWeeks(), { activeActivationId: null });
  const nullModel = buildBodyweightModel(nullActivation, { now: NOW });
  assert.equal(buildBodyweightStrengthContext(nullActivation, { rate: nullModel.rate, program: PROGRAM }).rows.length, 0);

  const malformed = baseWeeks();
  for (const [, value] of malformed) {
    value.sessionStatus = {};
    value.sessionSummary = { ...value.sessionSummary, ...Object.fromEntries(Object.keys(value.sessionSummary).map((day) => [day, { finishedAt: value.sessionSummary[day].finishedAt, plannedSets: 0, completedSets: 3 }])) };
  }
  const malformedState = stateWith(malformed);
  const malformedModel = buildBodyweightModel(malformedState, { now: NOW });
  assert.equal(buildBodyweightStrengthContext(malformedState, { rate: malformedModel.rate, program: PROGRAM }).rows.length, 0);
});

test('ambiguous activity sources are shown as unavailable, not linked', () => {
  const oneOff = (key, date) => week({
    key, day: 'mon', date, lift: 'Bench Press', weight: 90,
    oneOff: { sessionId: key === 'o2' ? 'str_same' : 'str_unique', sessionKind: 'copy', sourceRoutineId: 'routine_a' },
  });
  const weeks = [oneOff('o1', '2026-11-02'), oneOff('o2', '2026-11-09'), oneOff('o3', '2026-11-16')];
  // Force two weeks onto the same session ID: the source is ambiguous.
  weeks[0][1].sessionId = 'str_same';
  const state = stateWith(weeks);
  const model = buildBodyweightModel(state, { now: NOW });
  const context = buildBodyweightStrengthContext(state, { rate: model.rate, program: PROGRAM });
  const dates = context.rows[0]?.dates || [];
  assert.equal(dates.some((entry) => entry.sourceAvailable === false), true);
  const html = bodyweightStrengthHTML(context, model);
  assert.match(html, /Source workout unavailable/);
});

test('logged evidence loads preserve metric precision and use the imperial formatter', () => {
  const state = stateWith(baseWeeks());
  const model = buildBodyweightModel(state, { now: NOW });
  const context = {
    enough: true,
    rows: [{
      exercise: 'Barbell Bench Press', first: 100, last: 100, direction: 'similar', halfNote: '',
      earlier: [{ date: '2026-11-02', weight: 100.25, reps: 5, activityId: 'strength:1:mon', sourceAvailable: true }],
      later: [{ date: '2026-11-16', weight: 100.25, reps: 5, activityId: 'strength:3:mon', sourceAvailable: true }],
    }],
  };
  const html = bodyweightStrengthHTML(context, model, { unit: 'kg' });
  assert.match(html, /100\.25 kg × 5/);
  assert.match(bodyweightStrengthHTML(context, model, { unit: 'lb' }), /221 lb × 5/);
});

function benchComparison(state) {
  const { rate } = buildBodyweightModel(state, { now: NOW });
  return buildBodyweightStrengthContext(state, { rate, program: PROGRAM }).rows
    .find((row) => row.exercise === 'Barbell Bench Press');
}

test('restored finish snapshots need real timestamps and positive whole set counts', () => {
  const state = stateWith(baseWeeks().slice(0, 3));
  for (const stored of Object.values(state.weeks)) stored.sessionStatus = {};
  assert.equal(benchComparison(state)?.total, 3, 'valid saved snapshots qualify with no status');
  for (const bad of [
    { finishedAt: '5' }, { finishedAt: '2026-11-31T09:00:00Z' },
    { finishedAt: '2026-11-02T24:00:00Z' }, { finishedAt: '2026-11-21T09:00:00Z' },
    { plannedSets: true }, { completedSets: true }, { completedSets: [3] },
    { completedSets: '3 sets' }, { completedSets: 1.25 }, { completedSets: 0 },
    { completedSets: -1 }, { completedSets: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    const invalid = structuredClone(state);
    Object.assign(invalid.weeks['1'].sessionSummary.mon, bad);
    assert.equal(benchComparison(invalid), undefined, JSON.stringify(bad));
  }
  state.weeks['1'].sessionStatus.mon = 'in_progress';
  assert.equal(benchComparison(state), undefined, 'the live status overrides a valid snapshot');
});

test('equipment compatibility follows recorded source workouts across settings changes', () => {
  const state = stateWith(baseWeeks().slice(0, 3));
  for (const stored of Object.values(state.weeks)) stored.equipmentProfileId = 'gym';
  state.settings.activeEquipmentProfileId = 'home';
  assert.equal(benchComparison(state)?.total, 3);
  delete state.settings.activeEquipmentProfileId;
  assert.equal(benchComparison(state)?.total, 3);
  state.weeks['1'].equipmentProfileId = 'home';
  assert.equal(benchComparison(state), undefined);
  delete state.weeks['1'].equipmentProfileId;
  assert.equal(benchComparison(state), undefined, 'an unknown profile cannot be attributed to Gym');
  for (const stored of Object.values(state.weeks)) delete stored.equipmentProfileId;
  assert.equal(benchComparison(state)?.total, 3, 'all-legacy canonical barbell evidence is still comparable');
});

function routineBenchWeeks() {
  return ['2026-11-02', '2026-11-09', '2026-11-16'].map((date, index) => week({
    key: String(index + 1), day: 'mon', date, lift: 'Bench Press', weight: 90,
    oneOff: { sessionId: `str_${index}`, sessionKind: 'copy', sourceRoutineId: 'routine_a' },
  }));
}

test('unstamped routine workouts compare by recorded reps in a distinct cohort', () => {
  const state = stateWith(routineBenchWeeks());
  state.weeks['1'].lifts.mon['Bench Press'] = sets(90, { tr: null });
  state.weeks['2'].lifts.mon['Bench Press'] = sets(90, { reps: 3 });
  state.weeks['3'].lifts.mon['Bench Press'] = sets(90, { reps: 3 });
  assert.equal(benchComparison(state), undefined);
  for (const stored of Object.values(state.weeks)) stored.lifts.mon['Bench Press'] = sets(90, { tr: null });
  assert.equal(benchComparison(state)?.total, 3, 'three matching unstamped workouts qualify');
  state.weeks['3'].lifts.mon['Bench Press'] = sets(90, { reps: 3, tr: null });
  assert.equal(benchComparison(state), undefined);
});

test('same-day ordering applies across exercise cohorts and rejects malformed timestamps', () => {
  const state = stateWith(routineBenchWeeks());
  state.weeks['1'].startedAt = '2026-11-02T09:00:00+11:00';
  const later = structuredClone(state.weeks['1']);
  later.sessionId = 'str_later';
  later.sourceRoutineId = 'routine_b';
  later.startedAt = '2026-11-02T16:00:00+11:00';
  state.weeks.later = later;
  assert.equal(benchComparison(state), undefined, 'the latest workout from another routine consumes that date');
  later.startedAt = '2026-11-02T08:00:00+11:00';
  assert.equal(benchComparison(state)?.dates[0].activityId, 'strength:str_0');
  for (const invalid of [true, [123], '5/2', '2026-11-31T08:00:00Z']) {
    later.startedAt = invalid;
    assert.equal(benchComparison(state), undefined, 'ambiguous timestamp excludes the date');
  }
});

test('two real strength days sharing an ID within one restored week have no evidence link', () => {
  const raw = stateWith(routineBenchWeeks());
  raw.currentWeek = '1';
  const first = raw.weeks['1'];
  first.dates.wed = '2026-11-18';
  first.lifts.wed = { Deadlift: sets(150) };
  first.sessionStatus.wed = 'finished';
  const restored = validateImport(raw);
  assert.equal(restored.ok, true);
  const { state } = restored;
  const bench = benchComparison(state);
  assert.equal(bench.dates[0].activityId, 'strength:str_0');
  assert.equal(bench.dates[0].sourceAvailable, false);
  const body = buildBodyweightModel(state, { now: NOW });
  const html = bodyweightStrengthHTML({ rows: [bench] }, body);
  assert.match(html, /2\/11 · 90 kg × 5 · Source workout unavailable/);
  assert.doesNotMatch(html, /data-activity-id="strength:str_0"/);
});
