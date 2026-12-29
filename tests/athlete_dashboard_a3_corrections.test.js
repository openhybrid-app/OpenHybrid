// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase A.3 — review correction regressions (R1/R2)
// -----------------------------------------------------------------------------
// Preview-only models over synthetic fixtures and canonical 0.41.2 owners.
// Covers canonical strength accounting end-to-end through the Analytics read
// model, previous-period chart series across all nine areas/ranges, and Load
// historical snapshots. No production code or persistence is changed.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE,
} from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import {
  buildAnalyticsModel, ANALYTICS_AREAS,
} from '../prototype/athlete-dashboard-0.42-a2/analytics-model.js';
import {
  accountStrengthSet, accountStrengthSets,
} from '../js/workout/volume-accounting.js';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';
import { fromCanonicalWeight } from '../js/metrics/weight-unit.js';
import { recomputeLoadMetrics } from '../js/brain/load_models.js';
import { removeExerciseSetup } from '../js/workout/exercise-setups.js';
import { setCompletedReps } from '../js/set-utils.js';

const TZ = PREVIEW_TIMEZONE;

function emptyState(weightUnit = 'kg') {
  return {
    schemaVersion: 24,
    settings: { sex: 'male', weightUnit, distanceUnit: 'km', exercisePrefs: {}, modules: {} },
    weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    manualActivities: [], bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    healthConnect: {}, garmin: {}, customPrograms: [], activeProgramId: null,
    loadMetrics: { atl: 0, ctl: 0 }, bodyWeightGoal: null, bodyWeightGoalDate: null,
    prGoals: {}, strengthGoals: [],
  };
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
function dayKeyFor(dateISO) {
  return WEEKDAYS[new Date(`${dateISO}T12:00:00Z`).getUTCDay()];
}

function addWeek(state, dateISO, lifts, { rpe = '8', minutes = 60, title = 'Test session' } = {}) {
  const day = dayKeyFor(dateISO);
  const key = `a3test:${dateISO}:${Object.keys(state.weeks).length}`;
  state.weeks[key] = {
    sessionId: key, activationId: 'test', programId: 'test', weekStart: dateISO,
    sessionTitle: title, dates: { [day]: dateISO },
    lifts: { [day]: lifts }, liftOrder: { [day]: Object.keys(lifts) },
    gymRpe: { [day]: rpe }, gymStats: { [day]: { time: `${minutes}:00` } },
    sessionStatus: { [day]: 'finished' }, runs: {}, runSessions: {}, liftMeta: {}, notes: {},
  };
  return key;
}

const RANGE = { id: 'custom', startISO: '2026-12-14', endISO: '2026-12-20' };
const MODEL_OPTS = { todayISO: '2026-12-20', tz: TZ, range: RANGE, area: 'strength' };
const modelFor = (state, range = RANGE, area = 'strength', extra = {}) => buildAnalyticsModel(state, {
  todayISO: '2026-12-20', tz: TZ, range, area, ...extra,
});

function goldenFixture({ ordinaryDrop = false } = {}) {
  const state = emptyState();
  const complete = (name, fields = {}) => stampCompletedSet({ c: true, ...fields }, name, state);
  const benchWarm = complete('Barbell Bench Press', { w: '60', r: '8', type: 'W' });
  const bench1 = complete('Barbell Bench Press', { w: '100', r: '5' });
  const bench2 = complete('Barbell Bench Press', { w: '100', r: '4' });
  const db = complete('Dumbbell Bench Press', { w: '20', r: '10' });
  const squat = complete('Barbell Back Squat', { w: '112.5', r: '5' });
  let lunge;
  if (ordinaryDrop) {
    lunge = [
      complete('Dumbbell One Arm Lunge', { w: '20', r: '10' }),
      complete('Dumbbell One Arm Lunge', { w: '15', r: '8' }),
    ];
  } else {
    const convention = catalogueLoadModel('Dumbbell One Arm Lunge');
    lunge = [stampCompletedSet({
      class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
      loadModel: convention, loadConvention: convention, c: true,
      segments: [{ kind: 'drop', w: '20', r: '10', c: true }, { kind: 'drop', w: '15', r: '8', c: true }],
    }, 'Dumbbell One Arm Lunge', state)];
  }
  addWeek(state, '2026-12-17', {
    'Barbell Bench Press': [benchWarm, bench1, bench2],
    'Dumbbell Bench Press': [db],
    'Dumbbell One Arm Lunge': lunge,
    'Barbell Back Squat': [squat],
  }, { title: 'Golden strength session' });
  return { state, sets: { benchWarm, bench1, bench2, db, squat, lunge } };
}

// ── R1: canonical strength accounting end-to-end ─────────────────────────────
test('A3 R1 Strength golden end-to-end: 400 kg dumbbell, 640 kg structured drop, 2,502.5 kg / 60 reps / 5 sets', () => {
  const { state } = goldenFixture();
  const before = JSON.stringify(state);
  const root = modelFor(state);
  const area = root.selectedArea;
  assert.equal(JSON.stringify(state), before, 'Analytics reads never mutate state');
  assert.deepEqual(area.exerciseOptions.map((entry) => entry.name).sort(), [
    'Barbell Back Squat', 'Barbell Bench Press', 'Dumbbell Bench Press', 'Dumbbell One Arm Lunge',
  ]);

  const perLift = {};
  for (const option of area.exerciseOptions) {
    const lift = modelFor(state, RANGE, 'strength', { exercise: option.name }).selectedArea;
    perLift[option.name] = lift.provenance;
    assert.equal(lift.empty, false, `${option.name} is eligible`);
  }
  assert.deepEqual(
    [perLift['Barbell Bench Press'].volumeKg, perLift['Barbell Bench Press'].workingSets, perLift['Barbell Bench Press'].reps],
    [900, 2, 9], 'warm-up 60×8 excluded; 100×5 + 100×4 = 900 kg / 2 sets / 9 reps',
  );
  assert.deepEqual(
    [perLift['Dumbbell Bench Press'].volumeKg, perLift['Dumbbell Bench Press'].workingSets, perLift['Dumbbell Bench Press'].reps],
    [400, 1, 10], '20 kg × 10 per side = 400 kg',
  );
  assert.deepEqual(
    [perLift['Dumbbell One Arm Lunge'].volumeKg, perLift['Dumbbell One Arm Lunge'].workingSets, perLift['Dumbbell One Arm Lunge'].reps],
    [640, 1, 36], 'structured drop segments without parent weight/reps = 640 kg / 36 reps / 1 working-set equivalent',
  );
  assert.deepEqual(
    [perLift['Barbell Back Squat'].volumeKg, perLift['Barbell Back Squat'].workingSets, perLift['Barbell Back Squat'].reps],
    [562.5, 1, 5], '112.5 × 5 stays 562.5 kg (not rounded to 563 kg)',
  );
  const total = Object.values(perLift).reduce((sum, row) => ({
    volumeKg: sum.volumeKg + row.volumeKg, workingSets: sum.workingSets + row.workingSets, reps: sum.reps + row.reps,
  }), { volumeKg: 0, workingSets: 0, reps: 0 });
  assert.deepEqual(total, { volumeKg: 2502.5, workingSets: 5, reps: 60 });

  // Selected Strength surface + volume chart + drilldown rows use the same accounting.
  const lunge = modelFor(state, RANGE, 'strength', { exercise: 'Dumbbell One Arm Lunge' }).selectedArea;
  assert.match(lunge.metrics.find((row) => row.label === 'Volume')?.value || '', /^640 kg$/);
  assert.match(lunge.metrics.find((row) => row.label === 'Volume')?.note || '', /1 working sets · 36 reps/);
  assert.equal(lunge.charts[1].id, 'strength-volume');
  const volumeSum = lunge.charts[1].points.reduce((sum, point) => sum + (Number(point.value) || 0), 0);
  assert.equal(volumeSum, 640, 'volume buckets sum to canonical working volume');
  const lungePoint = lunge.charts[0].points.find((point) => point.value != null);
  assert.ok(lungePoint);
  assert.match(lungePoint.display || '', /26\.7 kg est\. 1RM/);
  assert.match(lungePoint.display2 || '', /640 kg working volume/);
  assert.match(lungePoint.detail.lines.join(' '), /640 kg working volume · 1 working sets · 36 reps/);
  assert.equal(lungePoint.detail.rows.length, 1);
  assert.match(lungePoint.detail.rows[0].label, /0 reps\/leg|Working set/i);

  // Overview dashboard total uses full-precision canonical accounting (not 2,503 kg).
  const overview = modelFor(state, RANGE, 'overview').selectedArea;
  const external = overview.metrics.find((row) => row.label === 'External volume');
  assert.equal(external?.value, '2,502.5 kg');
  assert.match(external?.note || '', /5 working sets/);
  assert.match(overview.summary, /2,502\.5 kg lifted/);

  // Muscle map views exercise volume from the canonical weekly owner.
  const chest = lunge.muscleMap.rows.find((row) => row.id === 'chest');
  const dbChest = chest?.exercises.find((entry) => entry.name === 'Dumbbell Bench Press');
  assert.equal(dbChest?.workingSets, 1);
  assert.equal(dbChest?.volumeKg, 400);
  const glutes = lunge.muscleMap.rows.find((row) => row.id === 'glutes');
  const lungeGlutes = glutes?.exercises.find((entry) => entry.name === 'Dumbbell One Arm Lunge');
  assert.equal(lungeGlutes?.workingSets, 1);
  assert.equal(lungeGlutes?.volumeKg, 640);
});

test('A3 R1 ordinary ungrouped drop rows reconcile to the same 2,502.5 kg / 60 reps golden with 6 working sets', () => {
  const { state, sets } = goldenFixture({ ordinaryDrop: true });
  const allStored = [sets.benchWarm, sets.bench1, sets.bench2, sets.db, sets.squat, ...sets.lunge];
  const owner = accountStrengthSets(allStored);
  assert.equal(owner.workingVolumeKg, 2502.5);
  assert.equal(owner.workingSets, 6);
  const ownerReps = allStored.filter((set) => accountStrengthSet(set).working).reduce((sum, set) => sum + setCompletedReps(set), 0);
  assert.equal(ownerReps, 60);

  const root = modelFor(state).selectedArea;
  const lunge = modelFor(state, RANGE, 'strength', { exercise: 'Dumbbell One Arm Lunge' }).selectedArea;
  assert.equal(lunge.provenance.volumeKg, 640);
  assert.equal(lunge.provenance.workingSets, 2, 'two ordinary rows are two working sets');
  assert.equal(lunge.provenance.reps, 36);
  let totalVolume = 0; let totalSets = 0; let totalReps = 0;
  for (const option of root.exerciseOptions) {
    const lift = modelFor(state, RANGE, 'strength', { exercise: option.name }).selectedArea;
    totalVolume += lift.provenance.volumeKg;
    totalSets += lift.provenance.workingSets;
    totalReps += lift.provenance.reps;
  }
  assert.equal(totalVolume, 2502.5);
  assert.equal(totalSets, 6);
  assert.equal(totalReps, 60);
  const overview = modelFor(state, RANGE, 'overview').selectedArea;
  assert.equal(overview.metrics.find((row) => row.label === 'External volume')?.value, '2,502.5 kg');
  assert.equal(overview.metrics.find((row) => row.label === 'External volume')?.note, '6 working sets · working-set volume only');
});

test('A3 R1 partial independent-side work never inflates volume, sets, reps or muscle credits', () => {
  const full = (state) => stampCompletedSet({ c: true, w: '20', r: '8' }, 'Bulgarian Split Squat', state);
  const partial = (state) => stampCompletedSet({
    c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '8', c: true }, right: { w: '20', r: '4', c: false } },
  }, 'Bulgarian Split Squat', state);

  const fullOnlyState = emptyState();
  addWeek(fullOnlyState, '2026-12-17', { 'Bulgarian Split Squat': [full(fullOnlyState)] });
  const mixedState = emptyState();
  addWeek(mixedState, '2026-12-17', { 'Bulgarian Split Squat': [full(mixedState), partial(mixedState)] });
  const partialOnlyState = emptyState();
  addWeek(partialOnlyState, '2026-12-17', { 'Bulgarian Split Squat': [partial(partialOnlyState)] });

  const partialAccount = accountStrengthSet(partial(partialOnlyState));
  assert.equal(partialAccount.workingSet, 0);
  assert.equal(partialAccount.workingVolumeKg, 0);
  assert.ok(partialAccount.partialVolumeKg > 0, 'partial-side work is preserved by accounting separately');

  const fullArea = modelFor(fullOnlyState, RANGE, 'strength', { exercise: 'Bulgarian Split Squat' }).selectedArea;
  const mixedArea = modelFor(mixedState, RANGE, 'strength', { exercise: 'Bulgarian Split Squat' }).selectedArea;
  assert.equal(fullArea.provenance.volumeKg, 640);
  assert.equal(fullArea.provenance.workingSets, 1);
  assert.equal(fullArea.provenance.reps, 16);
  assert.equal(mixedArea.provenance.volumeKg, fullArea.provenance.volumeKg, 'partial row does not change working volume');
  assert.equal(mixedArea.provenance.workingSets, fullArea.provenance.workingSets);
  assert.equal(mixedArea.provenance.reps, fullArea.provenance.reps);
  assert.deepEqual(
    mixedArea.muscleMap.rows.map((row) => [row.id, row.total, row.direct, row.indirect]),
    fullArea.muscleMap.rows.map((row) => [row.id, row.total, row.direct, row.indirect]),
    'partial-side work earns no muscle credits',
  );

  const partialOnlyRoot = modelFor(partialOnlyState);
  assert.equal(partialOnlyRoot.selectedArea.empty, true);
  assert.equal(partialOnlyRoot.selectedArea.headline, 'No eligible working sets');
  const partialOverview = modelFor(partialOnlyState, RANGE, 'overview').selectedArea;
  assert.equal(partialOverview.metrics.find((row) => row.label === 'External volume')?.value, '0 kg');
  assert.match(partialOverview.metrics.find((row) => row.label === 'External volume')?.note || '', /0 working sets/);
});

test('A3 R1 timed, distance, bodyweight, assisted and banded work use canonical eligibility without invented tonnage', () => {
  const cases = [
    { name: 'Plank', fields: { c: true, w: '', r: '', sec: 45, mode: 'time', loadMode: 'bodyweight', bw: true }, kind: 'time', value: 45, reps: 0, label: 'Longest hold', display: '45 s' },
    { name: "Farmer's Walk", fields: { c: true, dist: '40', mode: 'distance', loadMode: 'bodyweight' }, kind: 'distance', value: 40, reps: 0, label: 'Longest carry / distance', display: '40 m' },
    { name: 'Pull-Up', fields: { c: true, w: '', r: '6', mode: 'reps', loadMode: 'assisted', assistKg: '20' }, kind: 'reps', value: 6, reps: 6, label: 'Top set reps', display: '6 reps' },
    { name: 'Pull-Up', fields: { c: true, w: '', r: '10', mode: 'reps', loadMode: 'banded', band: 'M' }, kind: 'reps', value: 10, reps: 10, label: 'Top set reps', display: '10 reps' },
    { name: 'Push-Up', fields: { c: true, w: '', r: '12', mode: 'reps', loadMode: 'bodyweight', bw: true }, kind: 'reps', value: 12, reps: 12, label: 'Top set reps', display: '12 reps' },
  ];
  for (const entry of cases) {
    const state = emptyState();
    const set = stampCompletedSet(entry.fields, entry.name, state);
    addWeek(state, '2026-12-17', { [entry.name]: [set] });
    const area = modelFor(state, RANGE, 'strength', { exercise: entry.name }).selectedArea;
    assert.equal(area.primaryKind, entry.kind, `${entry.name} primary kind`);
    assert.equal(area.provenance.primaryValue, entry.value, `${entry.name} primary value`);
    assert.equal(area.provenance.workingSets, 1, `${entry.name} counts one working set`);
    assert.equal(area.provenance.reps, entry.reps, `${entry.name} reps`);
    assert.equal(area.provenance.volumeKg, 0, `${entry.name} never invents kg tonnage`);
    const metric = area.metrics.find((row) => row.label === entry.label);
    assert.equal(metric?.value, entry.display, `${entry.name} visible metric`);
    const point = area.charts[0].points.find((row) => row.value != null);
    assert.ok(point, `${entry.name} chart point`);
    assert.equal(point.value, entry.value);
    assert.equal(point.display, entry.display);
    assert.equal(area.charts[1].points.filter((row) => row.value != null).every((row) => row.value === 0), true, `${entry.name} volume remains 0 kg, not fabricated`);
    const overview = modelFor(state, RANGE, 'overview').selectedArea;
    assert.equal(overview.metrics.find((row) => row.label === 'External volume')?.value, '0 kg');
    assert.match(overview.metrics.find((row) => row.label === 'External volume')?.note || '', /1 working sets/);
  }
});

test('A3 R1 warm-ups are excluded and warm-up-only lifts are not eligible', () => {
  const state = emptyState();
  const warm = stampCompletedSet({ c: true, w: '60', r: '8', type: 'W' }, 'Barbell Bench Press', state);
  const work = stampCompletedSet({ c: true, w: '100', r: '5' }, 'Barbell Bench Press', state);
  const onlyWarm = stampCompletedSet({ c: true, w: '40', r: '10', type: 'W' }, 'Barbell Row', state);
  addWeek(state, '2026-12-17', { 'Barbell Bench Press': [warm, work], 'Barbell Row': [onlyWarm] });
  const root = modelFor(state).selectedArea;
  assert.deepEqual(root.exerciseOptions.map((entry) => entry.name), ['Barbell Bench Press']);
  assert.equal(root.selectedExercise, 'Barbell Bench Press');
  assert.equal(root.provenance.volumeKg, 500);
  assert.equal(root.provenance.workingSets, 1);
  assert.equal(root.provenance.reps, 5);
  const overview = modelFor(state, RANGE, 'overview').selectedArea;
  assert.equal(overview.metrics.find((row) => row.label === 'External volume')?.value, '500 kg');
});

test('A3 R1 equipment setup and convention buckets stay isolated; archived setup selects honestly', () => {
  const HOME = { id: 'exs_home', name: 'Home dumbbells' };
  const GYM = { id: 'exs_gym', name: 'Commercial gym' };
  const state = emptyState();
  state.settings.exercisePrefs = {
    'id:dumbbell_bench_press': { setups: [{ ...HOME }, { ...GYM }], activeSetupId: HOME.id },
  };
  const homeSet = (w, r) => stampCompletedSet({ c: true, w: String(w), r: String(r), setupId: HOME.id }, 'Dumbbell Bench Press', state);
  const gymSet = (w, r) => stampCompletedSet({ c: true, w: String(w), r: String(r), setupId: GYM.id }, 'Dumbbell Bench Press', state);
  addWeek(state, '2026-12-10', { 'Dumbbell Bench Press': [homeSet(20, 8)] });
  addWeek(state, '2026-12-12', { 'Dumbbell Bench Press': [gymSet(30, 8)] });
  addWeek(state, '2026-12-14', { 'Dumbbell Bench Press': [homeSet(25, 8), gymSet(20, 8)] });
  const range = { id: 'custom', startISO: '2026-12-10', endISO: '2026-12-16' };
  const area = modelFor(state, range, 'strength', { exercise: 'Dumbbell Bench Press' }).selectedArea;
  assert.equal(area.provenance.volumeKg, 320, 'only the active HOME setup session is eligible');
  assert.equal(area.provenance.workingSets, 1);
  assert.equal(area.provenance.reps, 8);
  assert.equal(area.metrics.find((row) => row.label === 'Exercise setup')?.value, 'Home dumbbells');
  assert.match(area.metrics.find((row) => row.label === 'Exercise setup')?.note || '', /within this setup/);
  const nonNull = area.charts[0].points.filter((point) => point.value != null);
  assert.equal(nonNull.length, 1);
  assert.equal(nonNull[0].startISO, '2026-12-10');

  removeExerciseSetup(state, 'Dumbbell Bench Press', HOME.id);
  const archivedArea = modelFor(state, range, 'strength', { exercise: 'Dumbbell Bench Press' }).selectedArea;
  assert.equal(archivedArea.empty, false, 'archiving HOME promotes the remaining active setup bucket');
  assert.equal(archivedArea.metrics.find((row) => row.label === 'Exercise setup')?.value, 'Commercial gym');
  assert.equal(archivedArea.provenance.volumeKg, 480, 'only the GYM bucket remains; archived HOME and mixed rows stay isolated');
  assert.equal(archivedArea.provenance.workingSets, 1);
  assert.deepEqual(archivedArea.charts[0].points.filter((point) => point.value != null).map((point) => point.startISO), ['2026-12-12']);

  // Mixed calculation conventions: the active latest convention (legacy) is used
  // alone; the stamped current-convention row is not merged into it.
  const convention = emptyState();
  const stamped = stampCompletedSet({ c: true, w: '100', r: '5' }, 'Barbell Bench Press', convention);
  const legacy = { c: true, w: '90', r: '5' };
  addWeek(convention, '2026-12-10', { 'Barbell Bench Press': [stamped] });
  addWeek(convention, '2026-12-17', { 'Barbell Bench Press': [legacy] });
  const legacyArea = modelFor(convention, { id: 'custom', startISO: '2026-12-07', endISO: '2026-12-20' }, 'strength', { exercise: 'Barbell Bench Press' }).selectedArea;
  assert.equal(legacyArea.provenance.workingSets, 1);
  assert.equal(legacyArea.provenance.volumeKg, 450, '90 × 5 legacy row; 100 × 5 stamped row excluded');
  assert.equal(legacyArea.provenance.reps, 5);
  assert.match(legacyArea.metrics.find((row) => row.label === 'Exercise setup')?.note || '', /legacy convention/);
  assert.deepEqual(legacyArea.charts[0].points.filter((point) => point.value != null).map((point) => point.startISO), ['2026-12-17']);
});

test('A3 R1 unit conversion keeps canonical kg accounting and converts Strength analytics to lbs', () => {
  const kgState = emptyState('kg');
  addWeek(kgState, '2026-12-17', { 'Dumbbell Bench Press': [stampCompletedSet({ c: true, w: '20', r: '10' }, 'Dumbbell Bench Press', kgState)] });
  const lbsState = emptyState('lbs');
  addWeek(lbsState, '2026-12-17', { 'Dumbbell Bench Press': [stampCompletedSet({ c: true, w: '20', r: '10' }, 'Dumbbell Bench Press', lbsState)] });
  const before = JSON.stringify(lbsState);
  const kg = modelFor(kgState, RANGE, 'strength', { exercise: 'Dumbbell Bench Press' }).selectedArea;
  const lbs = modelFor(lbsState, RANGE, 'strength', { exercise: 'Dumbbell Bench Press' }).selectedArea;
  assert.equal(JSON.stringify(lbsState), before);
  assert.equal(kg.provenance.volumeKg, 400);
  assert.ok(Math.abs(lbs.provenance.volumeKg - fromCanonicalWeight(400, 'lbs')) < 0.01, 'lbs volume matches canonical kg → lbs conversion at 2-decimal precision');
  assert.match(lbs.metrics.find((row) => row.label === 'Volume')?.value || '', /^881\.\d lbs$/);
  assert.match(lbs.summary, /881\.\d lbs volume across 1 working sets · 10 reps/);
  assert.match(lbs.headline, /117\.6 lbs est\. 1RM/);
  assert.match(lbs.metrics.find((row) => row.label === 'Latest top set')?.value || '', /44\.1\s*lbs × 10/);
  assert.equal(lbs.provenance.workingSets, 1);
  assert.equal(lbs.provenance.reps, 10);
  const lbsVolumePoint = lbs.charts[1].points.find((point) => point.value != null);
  assert.match(lbsVolumePoint?.display || '', /^881\.\d lbs$/);
  assert.equal(lbs.charts[1].unitLabel, 'lbs');
  // Overview displays canonical kg totals from the same accounting owner.
  const overviewLbs = modelFor(lbsState, RANGE, 'overview').selectedArea;
  assert.equal(overviewLbs.metrics.find((row) => row.label === 'External volume')?.value, '400 kg');
});

// ── R2: genuine previous-period chart series ─────────────────────────────────
const SERIES_RANGES = ['12w', '4w', '30d', 'custom'];

test('A3 R2 all nine Analytics areas expose aligned previous-period series with exact dates and gaps', () => {
  const state = buildA2State('experienced');
  const params = { todayISO: PREVIEW_TODAY, tz: TZ };
  const dayOffset = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  for (const area of ANALYTICS_AREAS) {
    for (const range of SERIES_RANGES) {
      const resolved = buildAnalyticsModel(state, { ...params, range, area: area.id });
      const active = resolved.selectedArea;
      const charts = active.charts || [];
      assert.ok(charts.length >= 1, `${area.id}/${range} has a chart`);
      for (const chart of charts) {
        assert.ok(chart.points.length > 0, `${area.id}/${range}/${chart.id} points`);
        assert.ok(chart.previous, `${area.id}/${range}/${chart.id} previous series`);
        assert.equal(chart.previous.startISO, resolved.previous.startISO, `${area.id}/${range}/${chart.id} previous start`);
        assert.equal(chart.previous.endISO, resolved.previous.endISO, `${area.id}/${range}/${chart.id} previous end`);
        assert.equal(chart.previous.points.length, chart.points.length, `${area.id}/${range}/${chart.id} aligned bucket count`);
        for (let index = 0; index < chart.points.length; index += 1) {
          const current = chart.points[index];
          const previous = chart.previous.points[index];
          assert.ok(previous, `${area.id}/${range}/${chart.id} point ${index} previous exists`);
          const currentStartOffset = dayOffset(resolved.range.startISO, current.startISO);
          const previousStartOffset = dayOffset(resolved.previous.startISO, previous.startISO);
          assert.equal(previousStartOffset, currentStartOffset, `${area.id}/${range}/${chart.id} bucket ${index} start aligned`);
          const currentSpan = dayOffset(current.startISO, current.endISO);
          const previousSpan = dayOffset(previous.startISO, previous.endISO);
          assert.equal(previousSpan, currentSpan, `${area.id}/${range}/${chart.id} bucket ${index} span aligned`);
          assert.ok(previous.startISO >= resolved.previous.startISO);
          assert.ok(previous.endISO <= resolved.previous.endISO);
        }
      }
    }
    const allTime = buildAnalyticsModel(state, { ...params, range: 'all', area: area.id }).selectedArea;
    for (const chart of allTime.charts || []) {
      assert.equal(chart.previous, null, `${area.id}/all has no fictitious previous period`);
    }
  }
});

test('A3 R2 previous series values equal the independently modelled previous window for every area', () => {
  const state = buildA2State('experienced');
  const params = { todayISO: PREVIEW_TODAY, tz: TZ };
  for (const area of ANALYTICS_AREAS) {
    for (const range of ['12w', '30d', '4w']) {
      const currentWindow = buildAnalyticsModel(state, { ...params, range, area: area.id });
      const active = currentWindow.selectedArea;
      const chart = active.chart || active.charts[0];
      assert.ok(chart?.previous, `${area.id}/${range} previous`);
      const previousRange = { id: 'custom', startISO: currentWindow.previous.startISO, endISO: currentWindow.previous.endISO };
      const previousWindow = buildAnalyticsModel(state, {
        ...params, range: previousRange, area: area.id,
        exercise: active.selectedExercise, recoveryMetric: active.selectedMetric,
      });
      const previousChart = previousWindow.selectedArea.chart || previousWindow.selectedArea.charts[0];
      assert.deepEqual(
        chart.previous.points.map((point) => point.value),
        previousChart.points.map((point) => point.value),
        `${area.id}/${range} previous series equals modelling the previous window directly`,
      );
      assert.deepEqual(
        chart.previous.points.map((point) => point.value2 ?? null),
        previousChart.points.map((point) => point.value2 ?? null),
        `${area.id}/${range} previous secondary series aligned`,
      );
    }
  }
});

test('A3 R2 missing history stays honest gaps, not fabricated zero previous lines', () => {
  const params = { todayISO: PREVIEW_TODAY, tz: TZ };
  for (const scenario of ['empty', 'partial']) {
    const state = buildA2State(scenario);
    for (const area of ANALYTICS_AREAS) {
      const active = buildAnalyticsModel(state, { ...params, range: '12w', area: area.id }).selectedArea;
      for (const chart of active.charts || []) {
        assert.ok(chart.previous, `${scenario}/${area.id}/${chart.id} previous meta`);
        assert.equal(chart.previous.hasData, false, `${scenario}/${area.id}/${chart.id} previous hasData false`);
        assert.equal(chart.previous.points.every((point) => point.value == null), true, `${scenario}/${area.id}/${chart.id} previous values are gaps`);
      }
    }
  }
  // A partial custom period ending mid-week is labelled and still has an equal-length previous window.
  const partialPeriod = buildAnalyticsModel(buildA2State('experienced'), { ...params, range: { id: 'custom', startISO: '2026-12-21', endISO: '2026-12-24' }, area: 'overview' });
  assert.equal(partialPeriod.partial, true);
  assert.match(partialPeriod.periodNote, /partial/i);
  assert.equal(partialPeriod.previous.startISO, '2026-12-17');
  assert.equal(partialPeriod.previous.endISO, '2026-12-20');
  assert.equal(partialPeriod.selectedArea.chart.previous.points.length, 4);
  assert.equal(partialPeriod.selectedArea.chart.points.length, 4);
});

test('A3 R2 Load historical previous snapshots use the full-history owner and range changes never reset load', () => {
  const state = buildA2State('experienced');
  const params = { todayISO: PREVIEW_TODAY, tz: TZ };
  const ranges = ['7d', '30d', '3m', '1y', '4w', '8w', '12w', '26w', '52w', { id: 'custom', startISO: '2026-12-21', endISO: '2026-12-27' }];
  for (const range of ranges) {
    const model = buildAnalyticsModel(state, { ...params, range, area: 'load' });
    const area = model.selectedArea;
    assert.ok(area.chartVerification, `${typeof range === 'string' ? range : 'custom'} verification payload`);
    const previous = model.previous;
    const ownerPrevious = recomputeLoadMetrics(state, { throughDate: previous.endISO, tz: TZ });
    assert.ok(Math.abs(area.chartVerification.previousCanonicalEnd.atl - ownerPrevious.atl) < 0.011, `${typeof range === 'string' ? range : 'custom'} previous ATL from canonical owner`);
    assert.ok(Math.abs(area.chartVerification.previousCanonicalEnd.ctl - ownerPrevious.ctl) < 0.011, `${typeof range === 'string' ? range : 'custom'} previous CTL from canonical owner`);
    assert.ok(Math.abs(area.chartVerification.previousSeriesEnd.atl - area.chartVerification.previousCanonicalEnd.atl) <= 0.011, 'previous series ATL matches canonical previous snapshot');
    assert.ok(Math.abs(area.chartVerification.previousSeriesEnd.ctl - area.chartVerification.previousCanonicalEnd.ctl) <= 0.011, 'previous series CTL matches canonical previous snapshot');
    const overlay = area.charts.find((chart) => chart.id === 'load-overlay');
    const previousLast = overlay.previous.points.at(-1);
    assert.ok(previousLast && previousLast.value != null, 'previous overlay has a final snapshot');
    assert.ok(Math.abs(previousLast.value - ownerPrevious.atl) < 0.1, 'previous overlay final ATL equals full-history owner');
    assert.ok(Math.abs(previousLast.value2 - ownerPrevious.ctl) < 0.1, 'previous overlay final CTL equals full-history owner');
    assert.ok(Math.abs((previousLast.value2 - previousLast.value) - previousLast.value3) < 0.001, 'previous overlay TSB = CTL − ATL');
    const balance = area.charts.find((chart) => chart.id === 'load-form');
    const balancePrev = balance.previous.points.at(-1);
    assert.ok(Math.abs(balancePrev.value - (ownerPrevious.ctl - ownerPrevious.atl)) < 0.1, 'previous balance = CTL − ATL');
  }

  const twelve = buildAnalyticsModel(state, { ...params, range: '12w', area: 'load' }).selectedArea;
  const four = buildAnalyticsModel(state, { ...params, range: '4w', area: 'load' }).selectedArea;
  assert.deepEqual(twelve.chartVerification.canonicalEnd, four.chartVerification.canonicalEnd, 'same end date gives same ATL/CTL regardless of selected range');
  const twelveShared = twelve.charts[0].points.find((point) => point.startISO === '2026-11-30');
  const fourShared = four.charts[0].points.find((point) => point.startISO === '2026-11-30');
  assert.equal(twelveShared?.value, fourShared?.value, 'historical ATL point identical across ranges');
  assert.equal(twelveShared?.value2, fourShared?.value2, 'historical CTL point identical across ranges');
  assert.equal(twelveShared?.value3, fourShared?.value3, 'historical TSB point identical across ranges');

  // Previous bucket sampled from the same full-history timeline as a direct small window.
  const twelvePreviousLast = twelve.charts[0].previous.points.at(-1);
  const directWindow = buildAnalyticsModel(state, { ...params, range: { id: 'custom', startISO: '2026-09-28', endISO: '2026-10-04' }, area: 'load' }).selectedArea;
  const directEnd = directWindow.charts[0].points.at(-1);
  assert.ok(Math.abs(twelvePreviousLast.value - directEnd.value) < 0.000001, 'previous 12w bucket equals direct-window owner snapshot');
  assert.ok(Math.abs(twelvePreviousLast.value2 - directEnd.value2) < 0.000001);

  // Missing previous history is a gap, never a zero-load line.
  const partial = buildAnalyticsModel(buildA2State('partial'), { ...params, range: '12w', area: 'load' }).selectedArea;
  for (const chart of partial.charts) {
    assert.equal(chart.previous.hasData, false);
    assert.equal(chart.previous.points.every((point) => point.value == null && point.value2 == null && point.value3 == null), true);
  }
});
