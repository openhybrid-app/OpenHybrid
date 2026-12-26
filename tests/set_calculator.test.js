// =============================================================================
// WLC-01/02/10/11 — canonical set calculation, metadata, bodyweight and legacy
// compatibility. Every example from the approved BSS requirement is pinned.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSet, SET_CALC_VERSION,
} from '../js/workout/set-calculator.js';
import {
  catalogueLoadModel, exerciseLoadModelForState, previewSetCalculation, stampSetCalculation,
} from '../js/exercises/load-model.js';
import { setSummary, setVolume, isValidWorkingSet } from '../js/set-utils.js';
import { estimatedE1rmForSet } from '../js/strength/e1rm.js';
import { bestRecordFromHistory, bestRecordForSession, isRecord,
  previousComparableRecord, recordKindForSet } from '../js/strength/records.js';
import { EXERCISES } from '../js/exercises/catalog.js';
import { validateImport } from '../js/state/import-validate.js';
import { describeImport, mergeStates, weekHasContent } from '../js/state/import-merge.js';
import { migrateState, CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { buildSetRow } from '../js/templates.js';
import { collectE1rmPrEvents } from '../js/strength/pr-index.js';
import { defaultSetModeForExercise, effectiveSetMode, preferredSetMode } from '../js/workout/set-shape.js';
import { archiveForeignWeeks, weekHasLoggedData } from '../js/state/activation-identity.js';
import { reconcilePrescribedSets } from '../js/engine.js';

const complete = (set, name, state) => stampSetCalculation({
  ...set, c: true, loadModel: set.loadModel || {},
}, name, state);

test('BSS required example: 2 x 20 kg dumbbells, 10 reps/leg, 3 paired sets', () => {
  const set = complete({ w: '20', r: '10' }, 'Bulgarian Split Squat');
  assert.equal(set.calcVersion, SET_CALC_VERSION);
  const calc = calculateSet(set, 'Bulgarian Split Squat');
  assert.equal(calc.model.loadClass, 'external-load');
  assert.equal(calc.model.implementsMovedPerRep, 2);
  assert.equal(calc.model.weightEntry, 'per-implement');
  assert.equal(calc.model.repEntry, 'per-side');
  assert.equal(calc.externalLoadKgPerRep, 40);
  assert.equal(calc.totalReps, 20);
  assert.equal(calc.perSideReps, 10);
  assert.equal(calc.volumeKg, 800);
  assert.equal(calc.volumeKg * 3, 2400);
  assert.equal(calc.workingSets, 1);
  assert.equal(calc.completedSides, 2);
  assert.equal(calc.setsPerSide, 1);
  assert.equal(calc.bodyweightVolumeKg, 0);
  assert.ok(Math.abs(calc.e1rm.value - 40 * (1 + 10 / 30)) < 1e-9, `got ${calc.e1rm.value}`);
  assert.equal(setVolume(set), 800, 'setVolume reads the frozen v2 snapshot without needing the name');
  assert.equal(estimatedE1rmForSet('Bulgarian Split Squat', set), calc.e1rm.value);
  assert.equal(recordKindForSet(set, 'Bulgarian Split Squat'), 'e1rm');
});

test('legacy BSS rows keep their historical arithmetic and exact labels', () => {
  const legacy = { w: '20', r: '10', c: true, basis: 'per-side' };
  const calc = calculateSet(legacy, 'Bulgarian Split Squat');
  assert.equal(calc.legacy, true);
  assert.equal(calc.volumeKg, 200);
  assert.equal(setVolume(legacy), 200);
  assert.equal(estimatedE1rmForSet('Bulgarian Split Squat', legacy), 20 * (1 + 10 / 30));
  assert.equal(legacy.calcVersion, undefined, 'reading never stamps or rewrites a legacy row');
});

test('Goblet Squat is one implement, not a dumbbell pair', () => {
  const model = catalogueLoadModel('Goblet Squat');
  assert.equal(model.implementsMovedPerRep, 1);
  assert.equal(model.weightEntryDefault, 'combined');
  const set = complete({ w: '20', r: '10' }, 'Goblet Squat');
  assert.equal(calculateSet(set, 'Goblet Squat').volumeKg, 200);
  const legacyEach = { w: '20', r: '10', c: true, basis: 'each' };
  assert.equal(setVolume(legacyEach), 400, 'existing history is not silently reinterpreted');
});

test('Dumbbell Bench Press each and total conventions normalize to the same volume, e1RM and cohort', () => {
  const each = complete({ w: '20', r: '10', loadModel: { weightEntry: 'per-implement' } }, 'Dumbbell Bench Press');
  const total = complete({ w: '40', r: '10', loadModel: { weightEntry: 'combined' } }, 'Dumbbell Bench Press');
  const a = calculateSet(each, 'Dumbbell Bench Press');
  const b = calculateSet(total, 'Dumbbell Bench Press');
  assert.equal(a.volumeKg, 400);
  assert.equal(b.volumeKg, 400);
  assert.ok(Math.abs(a.e1rm.value - b.e1rm.value) < 1e-9);
  assert.equal(a.e1rm.value, 40 * (1 + 10 / 30));
  assert.equal(a.e1rm.comparabilityKey, b.e1rm.comparabilityKey);
  assert.equal(a.externalLoadKgPerRep, 40);
  assert.equal(b.externalLoadKgPerRep, 40);
});

test('One-Arm Dumbbell Row paired row counts both sides at one implement', () => {
  const set = complete({ w: '20', r: '10' }, 'One-Arm Dumbbell Row');
  const calc = calculateSet(set, 'One-Arm Dumbbell Row');
  assert.equal(calc.model.loadClass, 'external-load');
  assert.equal(calc.model.implementsMovedPerRep, 1);
  assert.equal(calc.externalLoadKgPerRep, 20);
  assert.equal(calc.model.repEntry, 'per-side');
  assert.equal(calc.totalReps, 20);
  assert.equal(calc.volumeKg, 400);
  assert.ok(Math.abs(calc.e1rm.value - 20 * (1 + 10 / 30)) < 1e-9);
});

test('Barbell Bulgarian Split Squat uses the bar total and per-leg reps', () => {
  const set = complete({ w: '60', r: '10' }, 'Barbell Bulgarian Split Squat');
  const calc = calculateSet(set, 'Barbell Bulgarian Split Squat');
  assert.equal(calc.externalLoadKgPerRep, 60);
  assert.equal(calc.totalReps, 20);
  assert.equal(calc.volumeKg, 1200);
  assert.ok(Math.abs(calc.e1rm.value - 60 * (1 + 10 / 30)) < 1e-9);
});

test('bodyweight-only Reverse Crunch needs no weight, contributes zero external tonnage and never e1RM', () => {
  const model = catalogueLoadModel('Reverse Crunch');
  assert.equal(model.loadClass, 'bodyweight-only');
  assert.equal(model.implementsMovedPerRep, 0);
  assert.equal(model.defaultShape, 'reps');
  const set = complete({ w: '', r: '12' }, 'Reverse Crunch');
  assert.equal(isValidWorkingSet(set), true);
  const calc = calculateSet(set, 'Reverse Crunch');
  assert.equal(calc.volumeKg, 0);
  assert.equal(calc.externalVolumeKg, 0);
  assert.equal(calc.bodyweightVolumeKg, 0);
  assert.equal(calc.workingSets, 1);
  assert.equal(calc.e1rm.value, 0);
  assert.equal(estimatedE1rmForSet('Reverse Crunch', set), 0);
  assert.equal(setVolume(set), 0);
});

test('timed bodyweight exercises default to duration from metadata', () => {
  for (const name of ['Plank', 'Side Plank', 'Hollow Body Hold', 'Dead Hang']) {
    assert.equal(catalogueLoadModel(name).defaultShape, 'time', name);
    assert.equal(defaultSetModeForExercise(name), 'time', name);
  }
  const plank = complete({ w: '', r: '', sec: '45', mode: 'time' }, 'Plank');
  const calc = calculateSet(plank, 'Plank');
  assert.equal(calc.shape, 'time');
  assert.equal(calc.volumeKg, 0);
  assert.equal(calc.e1rm.value, 0);
  assert.equal(isValidWorkingSet(plank), true);
});

test('Pull-Up/Chin-Up/Dip are bodyweight-capable with optional added/assisted modes and no body-mass tonnage', () => {
  for (const name of ['Pull-Up', 'Chin-Up', 'Dip']) {
    const model = catalogueLoadModel(name);
    assert.equal(model.supportsAssistance, true, name);
    assert.equal(model.bodyMassAssistance, true, name);
    assert.equal(model.implementsMovedPerRep, 0, name);
    const bw = complete({ w: '', r: '8', loadMode: 'bodyweight' }, name);
    assert.equal(calculateSet(bw, name).volumeKg, 0, `${name} bodyweight must not add body mass to tonnage`);
    assert.equal(calculateSet(bw, name).e1rm.value, 0, `${name} bodyweight e1RM suppressed`);
    const added = complete({ w: '10', r: '5', loadMode: 'weighted' }, name);
    const calc = calculateSet(added, name);
    assert.equal(calc.externalLoadKgPerRep, 10, `${name} counts only entered added resistance`);
    assert.equal(calc.volumeKg, 50);
    assert.equal(calc.e1rm.value, 0, `${name} added-load e1RM is conservatively suppressed`);
  }
});

test('previewSetCalculation applies user exercise prefs without writing state', () => {
  const state = { settings: { exercisePrefs: { 'id:bulgarian_split_squat': { loadModel: { weightEntry: 'combined' } } } } };
  const model = exerciseLoadModelForState('Bulgarian Split Squat', state);
  assert.equal(model.weightEntryDefault, 'combined');
  const calc = previewSetCalculation({ w: '40', r: '10' }, 'Bulgarian Split Squat', state);
  assert.equal(calc.externalLoadKgPerRep, 40);
  assert.equal(calc.volumeKg, 800);
  assert.equal(calc.model.weightEntry, 'combined');
});

test('independent L/R sides count only completed side work and suppress unequal paired e1RM', () => {
  const base = complete({ w: '20', r: '10', loadModel: { sideLogging: 'independent' } }, 'Bulgarian Split Squat');
  const partial = {
    ...base,
    calc: { ...base.calc, sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '10', c: true },
      right: { w: '20', r: '8', c: false },
    },
  };
  const p = calculateSet(partial, 'Bulgarian Split Squat');
  assert.equal(p.partial, true);
  assert.equal(p.completed, false);
  assert.equal(p.totalReps, 10);
  assert.equal(p.volumeKg, 400);
  assert.equal(p.e1rm.value, 0);
  assert.equal(p.completedSides, 1);

  const both = {
    ...partial,
    sides: {
      left: { w: '20', r: '10', c: true },
      right: { w: '20', r: '8', c: true },
    },
  };
  const b = calculateSet(both, 'Bulgarian Split Squat');
  assert.equal(b.completed, true);
  assert.equal(b.partial, false);
  assert.equal(b.totalReps, 18);
  assert.equal(b.volumeKg, 720);
  assert.equal(b.e1rm.value, 0, 'unequal sides suppress a paired e1RM rather than inventing one');
});

test('metadata-only derived defaults are conservative and do not double unreviewed dumbbell entries', () => {
  const model = catalogueLoadModel('Dumbbell Goblet Squat');
  assert.equal(model.loadClass, 'external-load');
  assert.equal(model.implementsMovedPerRep, 1);
  assert.equal(model.modelSource, 'reviewed-override');
  const generic = catalogueLoadModel('Dumbbell Concentration Curl');
  assert.equal(generic.implementsMovedPerRep, 1, 'an unreviewed metadata-only entry is never assumed to be a pair');
  const bw = catalogueLoadModel('Decline Bent Leg Reverse Crunch');
  assert.equal(bw.loadClass, 'bodyweight-only');
  assert.equal(bw.defaultShape, 'reps');
});


test('only explicit calculation semantics are frozen and catalogue or prefs changes cannot reinterpret them', () => {
  const name = 'Bulgarian Split Squat';
  const legacy = { w: '20', r: '10', c: true, isPR: true, prKind: 'e1rm', basis: 'per-side' };
  assert.equal(stampSetCalculation(legacy, name), legacy);
  const stored = complete({ w: '20', r: '10' }, name);
  const state = { settings: { exercisePrefs: { 'id:bulgarian_split_squat': {
    loadModel: { implementsMovedPerRep: 1, weightEntry: 'combined', repEntry: 'total' },
  } } } };
  assert.equal(previewSetCalculation(stored, name, state).volumeKg, 800);
  assert.equal(previewSetCalculation({ w: '20', r: '10' }, name, state).volumeKg, 200);
  assert.equal(legacy.isPR, true);
});

test('versioned warm-ups, unperformed work, odd total reps and bands have conservative calculations', () => {
  const name = 'Bulgarian Split Squat';
  const model = { repEntry: 'total' };
  const odd = complete({ w: '20', r: '9', loadModel: model }, name);
  assert.equal(calculateSet(odd).externalVolumeKg, 360);
  assert.equal(calculateSet(odd).perSideReps, null);
  assert.equal(calculateSet(odd).e1rm.value, 0);
  assert.equal(recordKindForSet(odd, name), null);

  const warmup = complete({ w: '20', r: '10', type: 'W' }, name);
  assert.equal(calculateSet(warmup).workingSets, 0);
  assert.equal(calculateSet(warmup).externalVolumeKg, 0);
  assert.equal(calculateSet({ ...warmup, type: '', c: false }).volumeKg, 0);
  const band = complete({ w: '20', r: '10', loadMode: 'banded' }, 'Band Row');
  assert.equal(calculateSet(band).volumeKg, 0);
  assert.equal(calculateSet(band).bandVolumeKg, 200);
  assert.equal(calculateSet(band).e1rm.eligible, false);

  const unilateralSingle = complete({ w: '20', r: '10' }, 'Dumbbell Concentration Curl');
  assert.equal(calculateSet(unilateralSingle).volumeKg, 400, 'one dumbbell per side × 20 × 10 × 2 sides');
  assert.equal(calculateSet(unilateralSingle).e1rm.eligible, false, 'rule-derived entries keep conservative e1RM policy');
});

test('all catalogue entries have an acknowledged metadata source and unreviewed external entries need confirmation', () => {
  assert.equal(EXERCISES.length, 5718);
  for (const entry of EXERCISES) {
    const model = catalogueLoadModel(entry.id);
    assert.ok(model.modelSource);
    if (model.modelSource === 'generated-default' && model.loadClass === 'external-load') {
      assert.equal(model.requiresConfirmation, true, entry.id);
      assert.equal(model.e1rmPolicy, 'suppress', entry.id);
    }
  }
});

test('the record baseline compares normalized loads only within the same convention cohort', () => {
  const name = 'Dumbbell Bench Press';
  const legacy = { w: '55', r: '10', c: true, basis: 'total', isPR: true, prKind: 'e1rm' };
  const each = complete({ w: '20', r: '10', loadModel: { weightEntry: 'per-implement' } }, name);
  const total = complete({ w: '40', r: '10', loadModel: { weightEntry: 'combined' } }, name);
  const stronger = complete({ w: '42', r: '10', loadModel: { weightEntry: 'combined' } }, name);
  const history = [{ workingSets: [legacy, each] }];
  const best = bestRecordFromHistory(name, history);
  const tied = bestRecordForSession(name, [total]).e1rm;
  const higher = bestRecordForSession(name, [stronger]).e1rm;
  assert.equal(isRecord('e1rm', tied, previousComparableRecord(best, tied)), false);
  assert.equal(isRecord('e1rm', higher, previousComparableRecord(best, higher)), true);
  assert.equal(isRecord('e1rm', higher, bestRecordFromHistory(name, [{ workingSets: [legacy] }]).e1rm), false);
  assert.equal(legacy.isPR, true);
  const slots = (set) => [{ lifts: { [name]: [set] } }];
  const events = collectE1rmPrEvents(new Map([
    ['2026-12-12', slots(legacy)], ['2026-12-13', slots(each)],
    ['2026-12-14', slots(total)], ['2026-12-15', slots(stronger)],
  ]));
  assert.deepEqual(events, [{ date: '2026-12-15', lift: name, e1rm: 56, previousBest: 53.3 }]);
});

test('the v19 migration preserves legacy fields and PR identity, then JSON replacement and merge preserve v2 snapshots', () => {
  const name = 'Bulgarian Split Squat';
  const legacy = { w: '20', r: '10', c: true, basis: 'per-side', isPR: true, prKind: 'e1rm', rir: 0 };
  const state = {
    schemaVersion: 19, unitBasis: 'kg', currentWeek: '1', activeActivationId: 'current',
    settings: { sex: 'female', exercisePrefs: { 'id:bulgarian_split_squat': {
      loadModel: { weightEntry: 'combined', implementsMovedPerRep: 2 },
    } } },
    weeks: { '1': { dates: { mon: '2026-12-14' }, lifts: { mon: { [name]: [legacy] } } } },
  };
  const original = structuredClone(state);
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.deepEqual(state, {
    ...original, schemaVersion: CURRENT_SCHEMA_VERSION,
    activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    manualActivities: [], plannedActivityLinks: {},
    weekScheduleMeta: {}, weekScheduleExtras: {}, planRevisions: {},
    trainingMaxes: [],
    garmin: {
      configured: false, connected: false, lastSync: null, lastAttemptAt: null, lastError: null,
      keyExpiresAt: null, syncHealth: true, syncActivities: true, historyFrom: null,
      daily: {}, activities: {}, fieldStatus: {},
      lastAutoAttemptAt: null, lastAutoSuccessAt: null, nextAutoSyncAt: null,
      consecutiveFailures: 0, lastAutoTrigger: null, pendingRecordings: [],
    },
  });
  migrateState(state);
  assert.deepEqual(state.weeks, original.weeks);

  const modern = complete({ w: '40', r: '10', rir: 1.5 }, name, state);
  state.weeks['1'].lifts.mon[name].push(modern);
  const rawText = JSON.stringify(state);
  const checked = validateImport(JSON.parse(rawText), { currentSchemaVersion: CURRENT_SCHEMA_VERSION, rawText });
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.state.weeks['1'].lifts.mon[name], [legacy, modern]);
  const merged = mergeStates({ ...state, weeks: {} }, checked.state).state;
  const matched = Object.values(merged.weeks).find((week) => week.lifts?.mon?.[name]);
  assert.deepEqual(matched.lifts.mon[name], [legacy, modern]);
  assert.equal(calculateSet(matched.lifts.mon[name][1]).volumeKg, 800);
});


test('import reports malformed calculation fields and preserves the real set and valid side data', () => {
  const name = 'Bulgarian Split Squat';
  const modern = complete({ w: '20', r: '10', loadModel: { sideLogging: 'independent' } }, name);
  const damaged = {
    ...modern, calc: { ...modern.calc, implementsMovedPerRep: 'two' }, isPR: true,
    sides: { left: { c: true, w: '20', r: '10', bad: 'ignored' }, right: 'invalid' },
  };
  const state = {
    schemaVersion: 20, currentWeek: '1', settings: { sex: 'female' },
    weeks: { '1': { lifts: { mon: { [name]: [damaged] } } } },
  };
  const checked = validateImport(state, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true);
  assert.ok(checked.dropped.some((item) => item.reason.includes('calculation snapshot')));
  assert.ok(checked.dropped.some((item) => item.reason.includes('right side')));
  assert.deepEqual(checked.state.weeks['1'].lifts.mon[name][0], {
    w: '20', r: '10', c: true, isPR: true, loadModel: { sideLogging: 'independent' },
    sides: { left: { c: true, w: '20', r: '10' } },
  });
  assert.equal(damaged.calc.implementsMovedPerRep, 'two', 'repair did not mutate imported state');
  assert.equal(validateImport({ ...state, schemaVersion: CURRENT_SCHEMA_VERSION + 1 }, { currentSchemaVersion: CURRENT_SCHEMA_VERSION }).ok, false);
});


test('a restored shape preference applies to new rows and preserves performed legacy reps', () => {
  const name = 'Reverse Crunch';
  const state = { settings: { exercisePrefs: { 'id:og_0872': { loadModel: { defaultShape: 'time' } } } } };
  assert.equal(preferredSetMode(state, name), 'time');
  assert.equal(effectiveSetMode({ c: true, r: '10' }, name, state), 'reps');
  assert.equal(effectiveSetMode({ c: false, r: '' }, name, state), 'time');
});


test('a restored per-leg snapshot is labelled by what it records in the active row and recap summary', () => {
  const name = 'Bulgarian Split Squat';
  const set = complete({ w: '20', r: '10' }, name);
  const html = buildSetRow(set, 0, name);
  assert.match(html, /kg each · Reps\/leg/);
  assert.match(html, /aria-label="Reps\/leg for set 1"/);
  assert.doesNotMatch(html, /5 per side/);
  assert.equal(setSummary(set), '20kg each × 10/leg');
  assert.match(buildSetRow({ w: '20', r: '10', c: true }, 0, name), /5 per side/);
});


test('a completed independent side survives merge conflicts without being counted as a full set', () => {
  const name = 'Bulgarian Split Squat';
  const stamped = complete({ w: '20', r: '10', loadModel: { sideLogging: 'independent' } }, name);
  const partial = { ...stamped, c: false, sides: {
    left: { w: '20', r: '10', c: true, rir: 2 },
    right: { w: '20', r: '10', c: false },
  } };
  const draft = { w: '20', r: '10', c: false };
  const fullyCompleted = { ...partial, c: true, sides: { ...partial.sides, right: { ...partial.sides.right, c: true } } };
  const stateFor = (row, activation = 'current') => ({
    schemaVersion: 20, currentWeek: '1', activeActivationId: activation,
    settings: { sex: 'female' },
    weeks: { '1': { activationId: activation, dates: { mon: '2026-12-14' }, lifts: { mon: { [name]: [row] } } } },
  });
  const local = stateFor(partial);
  assert.equal(weekHasContent(local.weeks['1']), true, 'performed side is real history');
  assert.equal(describeImport(local).sets, 0, 'not a complete paired set');
  assert.equal(describeImport(local).loggedDays, 1);
  const imported = validateImport(JSON.parse(JSON.stringify(local)), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.state.weeks['1'].lifts.mon[name], [partial], 'validated backup round-trips the performed side');

  const damaged = stateFor({ ...partial, calc: { ...partial.calc, implementsMovedPerRep: 'invalid' } });
  const repaired = validateImport(damaged, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(repaired.ok, true);
  const repairedRows = repaired.state.weeks['1'].lifts.mon[name];
  assert.equal(repairedRows[0].calc, undefined);
  assert.deepEqual(repairedRows[0].sides, partial.sides);
  const preserved = mergeStates(repaired.state, stateFor(fullyCompleted)).state;
  assert.deepEqual(preserved.weeks['1'].lifts.mon[name], repairedRows, 'repair must not make performed side data replaceable');

  let merged = mergeStates(local, stateFor(fullyCompleted)).state;
  assert.deepEqual(merged.weeks['1'].lifts.mon[name], [partial], 'cannot replace performed local side');
  merged = mergeStates(stateFor(draft), local).state;
  assert.deepEqual(merged.weeks['1'].lifts.mon[name], [partial], 'imported performed side fills a draft');
  merged = mergeStates(stateFor(fullyCompleted), stateFor(partial, 'other-run')).state;
  assert.deepEqual(merged.weeks['1'].lifts.mon[name], [fullyCompleted]);
  assert.deepEqual(merged.weeks['arch:merge:other-run:1'].lifts.mon[name], [partial], 'foreign performed side remains in its own activation');
  assert.equal(calculateSet(merged.weeks['arch:merge:other-run:1'].lifts.mon[name][0]).externalVolumeKg, 400);
  merged = mergeStates(stateFor(draft), stateFor(partial, 'other-run')).state;
  assert.deepEqual(merged.weeks['1'].lifts.mon[name], [draft], 'foreign work never becomes the active draft');
  assert.deepEqual(merged.weeks['arch:merge:other-run:1'].lifts.mon[name], [partial]);
});


test('archiving and prescription reconciliation retain an independent side without parent weight or reps', () => {
  const name = 'Bulgarian Split Squat';
  const stamped = complete({ w: '', r: '', loadModel: { sideLogging: 'independent' } }, name);
  const row = { ...stamped, c: false, sides: { left: { w: '20', r: '10', c: true } } };
  const rows = [row];
  const week = { activationId: 'old', lifts: { mon: { [name]: rows } } };
  assert.equal(weekHasLoggedData(week), true);
  assert.deepEqual(reconcilePrescribedSets(rows, 0), rows);
  const state = { activeActivationId: 'new', activeProgramId: 'plan', weeks: { 1: week } };
  const result = archiveForeignWeeks(state);
  assert.equal(result.archived.length, 1);
  assert.deepEqual(state.weeks[result.archived[0]].lifts.mon[name], rows);
});
