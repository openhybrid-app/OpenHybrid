// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase B.1.2 — R16 strict strength-goal validation
// -----------------------------------------------------------------------------
// Independent regressions for primitive-type validation in the canonical
// `normalizeStrengthGoals` owner and every persistence boundary: general JSON
// replace/merge, portable transfer, archive/rollback snapshots, Android mirror
// + bridge recovery, split storage, quota rollback and normal boot. Malformed
// rows must fail closed with accurate reasons and never replace/alter local
// state; legitimate numeric strings, optional missing semantics and legacy
// `prGoals` stay compatible. Expected values below are independent literals.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_ID, normalizeStrengthGoals, normalizeStrengthGoalsField,
  applyAdditiveContract, androidMirrorRoundTrip, restoreAndroidMirror,
  validateAdditiveStateFields, createRollbackSnapshot, restoreRollbackSnapshot,
} from '../js/dashboard/persistence-contract.js';
import {
  exportDashboardTransfer, importDashboardTransfer, applyDashboardTransfer,
  rollbackDashboardTransfer, commitDashboardTransfer,
} from '../js/dashboard/layout-transfer.js';
import { sanitizeImportedStateDetailed, validateImport } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { restoreStateMirror } from '../js/state/mirror.js';
import {
  splitStateSlices, buildCompactSnapshot, materializeStateFromSlices,
} from '../js/state/split-storage.js';
import { buildBackupArchiveBytes, openBackupArchive } from '../js/portability/backup-archive.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const validGoal = (id, weightKg, reps = 5, exercise = 'Barbell Bench Press') => ({
  id, exercise, type: 'actual', weightKg, reps,
});

function richState(extra = {}) {
  return {
    schemaVersion: 24,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_r16',
    weekStartedAt: '2026-12-21',
    activations: [{ id: 'act_r16', programId: 'hybrid_engine', status: 'active' }],
    weeks: {
      '1': {
        sessionId: 'week-r16-keep', activationId: 'act_r16', dates: { mon: '2026-12-21' },
        lifts: { mon: { 'Barbell Bench Press': [{ c: true, w: '120', r: '5' }] } },
        sessionStatus: { mon: 'in_progress' },
        sessionSnapshots: {}, sessionOverrides: {}, sessionContexts: {},
        notes: { mon: 'draft note r16' }, gymRpe: { mon: '8' }, gymStats: { mon: { time: '40:00' } },
      },
    },
    customPrograms: [{ id: 'prog-r16-keep', name: 'R16 Keep Program', totalWeeks: 4, days: { mon: { lifts: ['Barbell Bench Press'] } } }],
    routines: [{ id: 'routine-r16', name: 'R16 Routine' }],
    libraryFolders: [{ id: 'folder-r16', name: 'R16 Folder' }],
    customExercises: [{ id: 'custom-r16', name: 'R16 Custom Lift' }],
    bodyWeightLog: [{ date: '2026-12-20', weight: 80 }],
    bodyMeasurements: [{ date: '2026-12-20', waist: 84 }],
    wellnessLog: [{ date: '2026-12-20', sleepHours: 7.5 }],
    progressPhotos: [{ id: 'photo-r16-meta', date: '2026-12-20' }],
    activityTitles: { 'rec-r16': { title: 'R16 Keep Recording' } },
    activityTypeOverrides: { 'rec-r16': 'strength' },
    manualActivities: [{ id: 'manual-r16-keep', localDate: '2026-12-20', durationSec: 1200, rpe: 3 }],
    activityRecordings: { fit_r16aaaaaaaaaaaa: { id: 'fit_r16aaaaaaaaaaaa', title: 'R16 Keep Recording', startTs: 1766200000000, localDate: '2026-12-20', durationSec: 1200 } },
    plannedActivityLinks: { '2026-12-20': { kind: 'recording', id: 'fit_r16aaaaaaaaaaaa' } },
    trainingMaxes: [{ lift: 'Barbell Bench Press', kg: 140 }],
    programLibrary: { 'prog-r16-lib': { id: 'prog-r16-lib', name: 'R16 Library' } },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    settings: {
      sex: 'male', onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km', theme: 'dark', name: 'R16 Athlete',
      map: { mode: 'interactive', tileConsent: true, overlay: 'standard', tileTemplate: '' },
      unrelated: { keep: 'yes-r16' },
      ui: {
        home: { hidden: ['recentPRs'], order: [] },
        dashboard: {
          experience: 'next', introduction: 'accepted',
          presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
          performance: { indicators: [{ id: 'ind-r16-load', kind: 'load', hidden: false }] },
        },
      },
    },
    prGoals: { 'Barbell Bench Press': 140, 'Odd Legacy': 'preserve-me-r16' },
    strengthGoals: [
      { id: 'goal-r16-bench-120x5', exercise: 'Barbell Bench Press', label: 'Bench 120×5', type: 'actual', weightKg: 120, unit: 'kg', reps: 5 },
      { id: 'goal-r16-est-150', exercise: 'Barbell Back Squat', label: 'Squat estimate', type: 'estimated_1rm', weightKg: 150, unit: 'kg' },
    ],
    ...extra,
  };
}

function payloadWithGoals(goals, extra = {}) {
  return JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, strengthGoals: goals, legacyPrGoals: {}, ...extra });
}

function assertRichPreserved(actual, expected, label) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected), `${label}: full state byte-identical`);
  assert.deepEqual(actual.strengthGoals, expected.strengthGoals, `${label}: strengthGoals preserved`);
  assert.deepEqual(actual.prGoals, expected.prGoals, `${label}: legacy prGoals preserved verbatim`);
  assert.deepEqual(actual.weeks, expected.weeks, `${label}: training history/draft preserved`);
  assert.deepEqual(actual.customPrograms, expected.customPrograms, `${label}: programmes preserved`);
  assert.deepEqual(actual.routines, expected.routines, `${label}: routines preserved`);
  assert.deepEqual(actual.activityRecordings, expected.activityRecordings, `${label}: recordings preserved`);
  assert.deepEqual(actual.settings.unrelated, expected.settings.unrelated, `${label}: unrelated settings preserved`);
  assert.equal(actual.settings.map.tileConsent, true, `${label}: map consent preserved`);
  assert.deepEqual(actual.settings.ui.dashboard, expected.settings.ui.dashboard, `${label}: dashboard prefs preserved`);
}

class FakeStorage {
  constructor(initial = {}) { this.map = new Map(Object.entries(initial)); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
}

function installBridge(mirror) {
  const w = {
    HybridStateMirrorBridge: {
      read(callbackId) { queueMicrotask(() => w.__openhybridStateMirrorCB[callbackId](JSON.stringify(mirror))); },
      write(json, callbackId) { queueMicrotask(() => w.__openhybridStateMirrorCB[callbackId](JSON.stringify({ status: 'saved', bytes: json.length }))); },
      clear(callbackId) { queueMicrotask(() => w.__openhybridStateMirrorCB[callbackId](JSON.stringify({ status: 'cleared' }))); },
      status(callbackId) { queueMicrotask(() => w.__openhybridStateMirrorCB[callbackId](JSON.stringify({ status: 'ok' }))); },
    },
  };
  globalThis.window = w;
  return w;
}

test('R16 normalizeStrengthGoals validates primitive types before conversion and preserves valid numeric/missing formats', () => {
  // Valid controls: numbers, documented numeric strings, lbs conversion,
  // optional missing label/reps/unit and null-weightKg fallback to weight.
  const valid = normalizeStrengthGoals([
    { id: 'goal-str-kg', exercise: 'bench press', label: '  Bench  120×5\n', type: 'actual', weightKg: '120.5', reps: '5', unit: ' KG ' },
    { id: 'goal-lbs-str', exercise: 'Dumbbell Bench Press', type: 'estimated_1rm', weight: '230', unit: 'pounds' },
    { id: 'goal-num', exercise: 'Barbell Back Squat', label: 'Squat', type: 'actual', weight: 140, reps: 3, unit: 'lbs' },
    { id: 'goal-missing-optional', exercise: 'Overhead Press', type: 'estimated_1rm', weightKg: null, weight: 60, reps: '' },
    { id: 'goal-est-null-reps', exercise: 'Barbell Row', type: 'estimated_1rm', weightKg: 80, reps: null },
  ]);
  assert.deepEqual(valid.quarantined, []);
  assert.deepEqual(valid.goals, [
    { id: 'goal-str-kg', exercise: 'Barbell Bench Press', label: 'Bench 120×5', type: 'actual', weightKg: 120.5, unit: 'kg', reps: 5 },
    { id: 'goal-lbs-str', exercise: 'Dumbbell Bench Press', label: 'Dumbbell Bench Press', type: 'estimated_1rm', weightKg: 104.33, unit: 'kg' },
    { id: 'goal-num', exercise: 'Barbell Back Squat', label: 'Squat', type: 'actual', weightKg: 63.5, unit: 'kg', reps: 3 },
    { id: 'goal-missing-optional', exercise: 'Barbell Overhead Press', label: 'Barbell Overhead Press', type: 'estimated_1rm', weightKg: 60, unit: 'kg' },
    { id: 'goal-est-null-reps', exercise: 'Barbell Row', label: 'Barbell Row', type: 'estimated_1rm', weightKg: 80, unit: 'kg' },
  ]);

  // Independent malformed primitive cases: every field name must be type
  // checked before Number()/String()/cleanText can coerce it.
  const actualBase = { id: 'goal-base', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 100, reps: 5, unit: 'kg', label: 'Base' };
  const cases = [];
  for (const bad of [true, false, [120], [], { value: 120 }, '', '   ', '120kg', '0x78', 'Infinity', 'NaN', 0, -1, 2000.01]) {
    cases.push([`weightKg=${JSON.stringify(bad)}`, { ...actualBase, weightKg: bad }, 'invalid-weight']);
  }
  for (const bad of [true, false, [120], { value: 120 }, '', '   ', '120kg', 0, -1]) {
    cases.push([`weight=${JSON.stringify(bad)}`, { id: 'goal-w', exercise: 'Barbell Bench Press', type: 'actual', weight: bad, reps: 5 }, 'invalid-weight']);
  }
  for (const bad of [true, false, [5], { value: 5 }, '', '   ', '5x', '5.5', 2.5, 0, -1, 10001]) {
    cases.push([`reps=${JSON.stringify(bad)}`, { ...actualBase, reps: bad }, 'invalid-reps']);
  }
  for (const bad of [true, false, [1], { id: 'x' }, null, '', 'bad id']) {
    cases.push([`id=${JSON.stringify(bad)}`, { ...actualBase, id: bad }, 'invalid-id']);
  }
  for (const bad of [true, false, 123, ['Barbell Bench Press'], { name: 'Bench' }, null, '']) {
    cases.push([`exercise=${JSON.stringify(bad)}`, { ...actualBase, exercise: bad }, bad === '' ? 'missing-exercise' : 'invalid-exercise']);
  }
  for (const bad of [true, false, 123, ['actual'], { type: 'actual' }, null, 'future_kind']) {
    cases.push([`type=${JSON.stringify(bad)}`, { ...actualBase, type: bad }, 'invalid-type']);
  }
  for (const bad of [true, false, 123, ['label'], { text: 'label' }]) {
    cases.push([`label=${JSON.stringify(bad)}`, { ...actualBase, label: bad }, 'invalid-label']);
  }
  for (const bad of [true, false, 1, ['kg'], { unit: 'kg' }, '', 'stone']) {
    cases.push([`unit=${JSON.stringify(bad)}`, { ...actualBase, unit: bad }, 'invalid-unit']);
  }
  const input = cases.map(([, row]) => row);
  const inputBefore = JSON.stringify(input);
  const expectedReasons = cases.map(([, , reason]) => reason);
  for (const [index, [label, , reason]] of cases.entries()) {
    const single = normalizeStrengthGoals([input[index]]);
    assert.deepEqual(single.goals, [], `${label}: rejected`);
    assert.equal(single.quarantined.length, 1, `${label}: one quarantine reason`);
    assert.equal(single.quarantined[0].reason, reason, `${label}: accurate reason`);
  }
  const mixed = normalizeStrengthGoals(input);
  assert.deepEqual(mixed.goals, [], 'every malformed primitive row rejected');
  assert.deepEqual(mixed.quarantined.map((entry) => entry.reason), expectedReasons, 'reasons deterministic in input order');
  assert.equal(JSON.stringify(input), inputBefore, 'malformed input never mutated');

  // Top-level shape semantics stay intact; missing field remains distinct.
  assert.equal(normalizeStrengthGoals(null).quarantined[0].reason, 'goals-null');
  assert.equal(normalizeStrengthGoals(undefined).quarantined[0].reason, 'goals-missing');
  assert.equal(normalizeStrengthGoals('not-array').quarantined[0].reason, 'goals-not-array');
  assert.deepEqual(normalizeStrengthGoals([]), { goals: [], quarantined: [] });
});

test('R16 portable dashboard transfer rejects malformed primitives on restore, preserves local/rich state and reports merge rejects deterministically', () => {
  const local = richState();
  const localJson = JSON.stringify(local);
  const malformedRows = [
    { label: 'weightKg:true reps:true', goal: { id: 'goal-true', exercise: 'Barbell Bench Press', type: 'actual', weightKg: true, reps: true }, reason: 'invalid-weight' },
    { label: 'weightKg:[120] reps:[5]', goal: { id: 'goal-arrays', exercise: 'Barbell Bench Press', type: 'actual', weightKg: [120], reps: [5] }, reason: 'invalid-weight' },
    { label: 'weightKg object reps object', goal: { id: 'goal-objs', exercise: 'Barbell Bench Press', type: 'actual', weightKg: { value: 120 }, reps: { value: 5 } }, reason: 'invalid-weight' },
    { label: 'weight false', goal: { id: 'goal-weight-bool', exercise: 'Barbell Bench Press', type: 'actual', weight: false, reps: 5 }, reason: 'invalid-weight' },
    { label: 'reps boolean', goal: { id: 'goal-reps-bool', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: true }, reason: 'invalid-reps' },
    { label: 'reps array', goal: { id: 'goal-reps-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: [5] }, reason: 'invalid-reps' },
    { label: 'id boolean', goal: { id: true, exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }, reason: 'invalid-id' },
    { label: 'exercise array', goal: { id: 'goal-ex-array', exercise: ['Barbell Bench Press'], type: 'actual', weightKg: 120, reps: 5 }, reason: 'invalid-exercise' },
    { label: 'type object', goal: { id: 'goal-type-obj', exercise: 'Barbell Bench Press', type: { kind: 'actual' }, weightKg: 120, reps: 5 }, reason: 'invalid-type' },
    { label: 'label boolean', goal: { id: 'goal-label-bool', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5, label: true }, reason: 'invalid-label' },
    { label: 'unit array', goal: { id: 'goal-unit-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5, unit: ['kg'] }, reason: 'invalid-unit' },
  ];
  for (const { label, goal, reason } of malformedRows) {
    const raw = payloadWithGoals([goal]);
    const restore = importDashboardTransfer(raw, local, { mode: 'restore', confirmClearGoals: true });
    assert.equal(restore.ok, false, `${label}: restore rejected`);
    assert.equal(restore.error, 'invalid-goal-data', `${label}: restore error`);
    assert.equal(restore.reason, reason, `${label}: restore top-level reason`);
    assert.equal(restore.goals.rejected, 1, `${label}: restore rejected count`);
    assert.equal(restore.goals.replaced, 0, `${label}: nothing replaced`);
    assert.equal(restore.quarantined.goals.some((entry) => entry.reason === reason), true, `${label}: quarantine reason`);
    assert.equal(restore.conflicts.some((entry) => entry.reason === reason), true, `${label}: conflict reason`);
    assert.deepEqual(restore.state, local, `${label}: restore state untouched`);
    assertRichPreserved(restore.state, local, `${label} restore`);
    assert.equal(JSON.stringify(local), localJson, `${label}: local never mutated`);

    const merge = importDashboardTransfer(raw, local, { mode: 'merge' });
    assert.equal(merge.ok, true, `${label}: merge succeeds with valid local`);
    assert.equal(merge.goals.added, 0, `${label}: nothing added`);
    assert.equal(merge.goals.preserved, local.strengthGoals.length, `${label}: local goals preserved`);
    assert.equal(merge.goals.rejected, 1, `${label}: merge rejected count`);
    assert.equal(merge.quarantined.goals.some((entry) => entry.reason === reason), true, `${label}: merge quarantine reason`);
    assert.equal(merge.conflicts.some((entry) => entry.reason === reason), true, `${label}: merge conflict reason`);
    assert.deepEqual(merge.state.strengthGoals, local.strengthGoals, `${label}: merge goals untouched`);
    assert.deepEqual(merge.state.weeks, local.weeks, `${label}: merge history untouched`);
    assert.deepEqual(merge.state.prGoals, local.prGoals, `${label}: merge prGoals untouched`);
    assert.deepEqual(merge.state.settings.ui.dashboard, local.settings.ui.dashboard, `${label}: merge dashboard prefs untouched`);
    assert.deepEqual(merge.state.activityRecordings, local.activityRecordings, `${label}: merge recordings untouched`);
    assert.deepEqual(merge.state.customPrograms, local.customPrograms, `${label}: merge programmes untouched`);
    assert.equal(JSON.stringify(local), localJson, `${label}: local merge input never mutated`);
  }

  // Mixed malformed + valid numeric-string control: restore rejects the whole
  // replacement; merge keeps local and adds only the canonical valid control.
  const mixed = payloadWithGoals([
    { id: 'goal-valid-130x5', exercise: 'bench press', type: 'actual', weightKg: '130', reps: '5', unit: 'kg', label: '  Bench 130×5 ' },
    { id: 'goal-bad-true', exercise: 'Barbell Bench Press', type: 'actual', weightKg: true, reps: true },
    { id: 'goal-bad-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: [120], reps: [5] },
  ]);
  const mixedRestore = importDashboardTransfer(mixed, local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(mixedRestore.ok, false);
  assert.equal(mixedRestore.error, 'invalid-goal-data');
  assert.equal(mixedRestore.goals.rejected, 2);
  assertRichPreserved(mixedRestore.state, local, 'mixed restore');
  const mixedMerge = importDashboardTransfer(mixed, local, { mode: 'merge' });
  assert.equal(mixedMerge.ok, true);
  assert.deepEqual(mixedMerge.state.strengthGoals.map((entry) => entry.id), ['goal-r16-bench-120x5', 'goal-r16-est-150', 'goal-valid-130x5']);
  assert.deepEqual(mixedMerge.state.strengthGoals[2], {
    id: 'goal-valid-130x5', exercise: 'Barbell Bench Press', label: 'Bench 130×5', type: 'actual', weightKg: 130, unit: 'kg', reps: 5,
  });
  assert.equal(mixedMerge.goals.added, 1);
  assert.equal(mixedMerge.goals.rejected, 2);
  assert.deepEqual(mixedMerge.quarantined.goals.map((entry) => entry.reason), ['invalid-weight', 'invalid-weight']);
  assert.equal(mixedMerge.state.prGoals['Odd Legacy'], 'preserve-me-r16');
  assert.equal(JSON.stringify(local), localJson, 'mixed merge local untouched');

  // Valid control restore replaces goals only and preserves unrelated rich data.
  const validRestore = importDashboardTransfer(payloadWithGoals([
    { id: 'goal-valid-squat', exercise: 'Barbell Back Squat', type: 'actual', weightKg: '150.5', reps: '3', unit: 'kg' },
    { id: 'goal-valid-est', exercise: 'Overhead Press', type: 'estimated_1rm', weight: 80, unit: 'lbs' },
  ]), local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(validRestore.ok, true);
  assert.deepEqual(validRestore.state.strengthGoals, [
    { id: 'goal-valid-squat', exercise: 'Barbell Back Squat', label: 'Barbell Back Squat', type: 'actual', weightKg: 150.5, unit: 'kg', reps: 3 },
    { id: 'goal-valid-est', exercise: 'Barbell Overhead Press', label: 'Barbell Overhead Press', type: 'estimated_1rm', weightKg: 36.29, unit: 'kg' },
  ]);
  assert.equal(validRestore.state.weeks['1'].sessionId, 'week-r16-keep');
  assert.equal(validRestore.state.prGoals['Odd Legacy'], 'preserve-me-r16');
  assert.equal(validRestore.state.settings.map.tileConsent, true);
  assert.equal(validRestore.state.activityRecordings.fit_r16aaaaaaaaaaaa.title, 'R16 Keep Recording');
  assert.deepEqual(validRestore.state.settings.ui.dashboard, local.settings.ui.dashboard);

  // Existing explicit-empty confirmation contract is unchanged.
  const blockedEmpty = importDashboardTransfer(payloadWithGoals([]), local, { mode: 'restore' });
  assert.equal(blockedEmpty.ok, false);
  assert.equal(blockedEmpty.error, 'clear-goals-confirmation-required');
  assertRichPreserved(blockedEmpty.state, local, 'explicit empty cancel');
  const confirmedEmpty = importDashboardTransfer(payloadWithGoals([]), local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(confirmedEmpty.ok, true);
  assert.deepEqual(confirmedEmpty.state.strengthGoals, []);
  assert.deepEqual(confirmedEmpty.state.weeks, local.weeks);
  assert.deepEqual(confirmedEmpty.state.prGoals, local.prGoals);
  assert.deepEqual(confirmedEmpty.state.customPrograms, local.customPrograms);
});

test('R16 general JSON sanitizer/validateImport/mergeStates reject coerced goals and report accurate entries while preserving full local state', () => {
  const local = richState();
  const localJson = JSON.stringify(local);

  const malformedCases = [
    { row: { id: 'g-true', exercise: 'Barbell Bench Press', type: 'actual', weightKg: true, reps: true }, reason: 'invalid-weight' },
    { row: { id: 'g-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: [120], reps: [5] }, reason: 'invalid-weight' },
    { row: { id: 'g-weight-bool', exercise: 'Barbell Bench Press', type: 'actual', weight: true, reps: 5 }, reason: 'invalid-weight' },
    { row: { id: 'g-reps-bool', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: true }, reason: 'invalid-reps' },
    { row: { id: 'g-reps-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: [5] }, reason: 'invalid-reps' },
    { row: { id: [1], exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }, reason: 'invalid-id' },
    { row: { id: 'g-ex-bool', exercise: true, type: 'actual', weightKg: 120, reps: 5 }, reason: 'invalid-exercise' },
    { row: { id: 'g-type-bool', exercise: 'Barbell Bench Press', type: true, weightKg: 120, reps: 5 }, reason: 'invalid-type' },
    { row: { id: 'g-label-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5, label: ['Bench'] }, reason: 'invalid-label' },
    { row: { id: 'g-unit-obj', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5, unit: { name: 'kg' } }, reason: 'invalid-unit' },
  ];
  for (const { row, reason } of malformedCases) {
    const incoming = richState({ strengthGoals: [row] });
    const before = JSON.stringify(incoming);
    const sanitized = sanitizeImportedStateDetailed(incoming);
    assert.deepEqual(sanitized.state.strengthGoals, [], `sanitizer drops ${reason}`);
    assert.deepEqual(sanitized.dropped.filter((entry) => entry.kind === 'strength-goal').map((entry) => entry.reason), [`invalid strength goal: ${reason}`]);
    assert.equal(JSON.stringify(incoming), before, 'sanitizer never mutates input');
    const validated = validateImport(incoming, { currentSchemaVersion: 24 });
    assert.equal(validated.ok, true);
    assert.deepEqual(validated.state.strengthGoals, []);
    assert.equal(validated.dropped.some((entry) => entry.kind === 'strength-goal' && entry.reason.includes(reason)), true);
    assert.equal(validated.dropped.filter((entry) => entry.kind === 'strength-goal').length, 1);
    const merged = mergeStates(local, incoming);
    assert.deepEqual(merged.state.strengthGoals, local.strengthGoals, `merge preserves local for ${reason}`);
    assert.equal(merged.report.dropped.some((entry) => entry.kind === 'strength-goal' && entry.reason.includes(reason)), true);
    assert.equal(merged.report.collections.strengthGoals.skipped >= 1, true);
    assert.deepEqual(merged.state.prGoals, local.prGoals);
    assert.deepEqual(merged.state.weeks, local.weeks);
    assert.equal(merged.state.settings.map.tileConsent, true);
    assert.equal(merged.state.settings.unrelated.keep, 'yes-r16');
    assert.equal(JSON.stringify(local), localJson, 'local untouched');
  }

  // Valid numeric-string control alongside malformed rows: sanitizer keeps the
  // valid canonical row and reports each rejected row deterministically.
  const mixed = richState({
    strengthGoals: [
      { id: 'valid-130', exercise: 'bench press', type: 'actual', weightKg: '130', reps: '5', unit: 'kg', label: 'Bench 130' },
      { id: 'bad-true', exercise: 'Barbell Bench Press', type: 'actual', weightKg: true, reps: true },
      { id: 'bad-array', exercise: 'Barbell Bench Press', type: 'actual', weightKg: [120], reps: [5] },
    ],
  });
  const mixedBefore = JSON.stringify(mixed);
  const sanitizedMixed = sanitizeImportedStateDetailed(mixed);
  assert.deepEqual(sanitizedMixed.state.strengthGoals, [
    { id: 'valid-130', exercise: 'Barbell Bench Press', label: 'Bench 130', type: 'actual', weightKg: 130, unit: 'kg', reps: 5 },
  ]);
  assert.deepEqual(sanitizedMixed.dropped.filter((entry) => entry.kind === 'strength-goal').map((entry) => entry.reason), [
    'invalid strength goal: invalid-weight', 'invalid strength goal: invalid-weight',
  ]);
  const mergedMixed = mergeStates(local, mixed);
  assert.deepEqual(mergedMixed.state.strengthGoals.map((entry) => entry.id), ['goal-r16-bench-120x5', 'goal-r16-est-150', 'valid-130']);
  assert.equal(mergedMixed.state.strengthGoals[2].weightKg, 130);
  assert.equal(mergedMixed.report.dropped.filter((entry) => entry.kind === 'strength-goal').length, 2);
  assert.equal(mergedMixed.report.collections.strengthGoals.added, 1);
  assert.equal(mergedMixed.report.collections.strengthGoals.skipped, 2);
  assert.equal(JSON.stringify(mixed), mixedBefore, 'mixed input never mutated');

  // applyAdditiveContract (normal boot/load normalisation) keeps valid siblings,
  // reports quarantines and leaves legacy prGoals/history untouched.
  const bootState = richState({
    strengthGoals: [
      { id: 'boot-valid', exercise: 'Barbell Bench Press', type: 'actual', weightKg: '120', reps: '5' },
      { id: 'boot-bad', exercise: 'Barbell Bench Press', type: 'actual', weightKg: [120], reps: [5] },
    ],
  });
  const bootBefore = JSON.stringify(bootState);
  const applied = applyAdditiveContract(bootState);
  assert.equal(applied.ok, true);
  assert.equal(applied.schemaVersion, 24);
  assert.deepEqual(applied.state.strengthGoals, [
    { id: 'boot-valid', exercise: 'Barbell Bench Press', label: 'Barbell Bench Press', type: 'actual', weightKg: 120, unit: 'kg', reps: 5 },
  ]);
  assert.deepEqual(applied.quarantined.goals.map((entry) => entry.reason), ['invalid-weight']);
  assert.deepEqual(applied.state.prGoals, bootState.prGoals);
  assert.deepEqual(applied.state.weeks, bootState.weeks);
  assert.equal(JSON.stringify(bootState), bootBefore, 'boot state input never mutated');
  assert.equal(validateAdditiveStateFields(bootState).ok, false);
  assert.equal(validateAdditiveStateFields(applied.state).ok, true);
  assert.deepEqual(applyAdditiveContract(applied.state).state, applied.state, 'normalised state idempotent');
  const missing = richState();
  delete missing.strengthGoals;
  assert.equal(normalizeStrengthGoalsField(missing).present, false);
});

test('R16 archive, snapshot, Android mirror/bridge, split storage and quota/rollback boundaries fail closed for malformed primitive goals', async () => {
  const local = richState();
  const localJson = JSON.stringify(local);
  const badRow = { id: 'mirror-bad', exercise: 'Barbell Bench Press', type: 'actual', weightKg: true, reps: [5] };

  // Rollback snapshot fails closed and returns no state.
  const badSnapshot = restoreRollbackSnapshot(createRollbackSnapshot(richState({ strengthGoals: [badRow] })));
  assert.equal(badSnapshot.ok, false);
  assert.equal(badSnapshot.error, 'invalid-additive-snapshot');
  assert.equal(badSnapshot.reason, 'invalid-weight');
  assert.equal(badSnapshot.state, null);

  // Archive read + validateImport keeps explicit drop evidence; merge preserves local.
  const archiveBytes = await buildBackupArchiveBytes(richState({ strengthGoals: [badRow] }), {
    archiveVersion: 2, backupKind: 'comprehensive', appVersion: '0.42.0', routes: [], streams: [],
  });
  const archive = await openBackupArchive(new Blob([archiveBytes.bytes]));
  const archiveRaw = await archive.readState();
  const checkedArchive = validateImport(archiveRaw, { currentSchemaVersion: 24 });
  assert.equal(checkedArchive.ok, true);
  assert.deepEqual(checkedArchive.state.strengthGoals, []);
  assert.equal(checkedArchive.dropped.some((entry) => entry.kind === 'strength-goal' && entry.reason.includes('invalid-weight')), true);
  const archiveMerge = mergeStates(local, checkedArchive.state);
  assert.deepEqual(archiveMerge.state.strengthGoals, local.strengthGoals);
  assert.equal(JSON.stringify(local), localJson);

  // Android mirror contract and actual recovery bridge reject malformed rows.
  const badMirrorState = richState({ strengthGoals: [badRow] });
  const mirrorFallback = clone(local);
  const fallbackJson = JSON.stringify(mirrorFallback);
  const restoredBad = restoreAndroidMirror(JSON.stringify(badMirrorState), mirrorFallback);
  assert.equal(restoredBad.ok, false);
  assert.equal(restoredBad.error, 'malformed-additive-mirror');
  assert.equal(restoredBad.reason, 'invalid-weight');
  assert.equal(restoredBad.state, mirrorFallback);
  assert.equal(JSON.stringify(mirrorFallback), fallbackJson);
  const roundTripBad = androidMirrorRoundTrip(badMirrorState);
  assert.equal(roundTripBad.ok, false);
  assert.equal(roundTripBad.error, 'malformed-additive-state');
  assert.equal(roundTripBad.quarantined.goals[0].reason, 'invalid-weight');

  installBridge({ status: 'ok', json: JSON.stringify(badMirrorState), savedAt: '2026-12-30T00:00:00Z' });
  const storage = new FakeStorage({ state: JSON.stringify(local), state_at: '2026-12-29T00:00:00Z' });
  const beforeBridge = storage.getItem('state');
  const rejectedBridge = await restoreStateMirror({ storage, stateKey: 'state', savedAtKey: 'state_at' });
  assert.equal(rejectedBridge.restored, false);
  assert.equal(rejectedBridge.reason, 'mirror-invalid');
  assert.equal(rejectedBridge.error, 'malformed-additive-state');
  assert.equal(rejectedBridge.detail, 'invalid-weight');
  assert.equal(storage.getItem('state'), beforeBridge, 'valid local storage untouched by malformed mirror');
  const emptyStorage = new FakeStorage();
  const noLocal = await restoreStateMirror({ storage: emptyStorage, stateKey: 'state', savedAtKey: 'state_at' });
  assert.equal(noLocal.restored, false);
  assert.equal(noLocal.reason, 'mirror-invalid');
  assert.equal(noLocal.detail, 'invalid-weight');
  assert.equal(emptyStorage.getItem('state'), null);
  delete globalThis.window;

  // Split storage round-trips validated goals without destructive normalisation.
  const slices = splitStateSlices(local);
  const compact = buildCompactSnapshot(local, { token: 'r16-token' });
  const materialized = materializeStateFromSlices(compact, slices);
  assert.equal(materialized.schemaVersion, 24);
  assert.deepEqual(materialized.strengthGoals, local.strengthGoals);
  assert.deepEqual(materialized.prGoals, local.prGoals);
  assert.deepEqual(materialized.weeks, local.weeks);
  assert.equal(materialized.settings.map.tileConsent, true);
  assert.deepEqual(materialized.settings.ui.dashboard, local.settings.ui.dashboard);

  // A split snapshot carrying a malformed row is detected and normalised only
  // through the validated owner: valid siblings/history/prGoals survive and the
  // malformed row is quarantined without destructive rewriting.
  const splitWithBad = richState({ strengthGoals: [...local.strengthGoals, badRow] });
  const materializedBad = materializeStateFromSlices(
    buildCompactSnapshot(splitWithBad, { token: 'r16-bad-token' }),
    splitStateSlices(splitWithBad),
  );
  assert.equal(validateAdditiveStateFields(materializedBad).ok, false);
  const normalizedBad = applyAdditiveContract(materializedBad);
  assert.equal(normalizedBad.ok, true);
  assert.deepEqual(normalizedBad.state.strengthGoals, local.strengthGoals);
  assert.deepEqual(normalizedBad.quarantined.goals.map((entry) => entry.reason), ['invalid-weight']);
  assert.deepEqual(normalizedBad.state.prGoals, local.prGoals);
  assert.deepEqual(normalizedBad.state.weeks, local.weeks);
  assert.equal(normalizedBad.state.settings.map.tileConsent, true);

  // Rejected transfer + failed/quota save never mutate live or persisted state.
  const rejected = importDashboardTransfer(payloadWithGoals([badRow]), local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(rejected.ok, false);
  const liveRejected = clone(local);
  const liveRejectedBefore = JSON.stringify(liveRejected);
  const rejectedCommit = await commitDashboardTransfer(liveRejected, rejected, { save: () => true });
  assert.equal(rejectedCommit.ok, false);
  assert.equal(JSON.stringify(liveRejected), liveRejectedBefore);
  const good = importDashboardTransfer(exportDashboardTransfer(richState({
    strengthGoals: [{ id: 'goal-restored-135', exercise: 'Barbell Bench Press', type: 'actual', weightKg: '135', reps: '5' }],
    prGoals: { 'Barbell Bench Press': 155, 'Remote R16': 95 },
  }), { includeLayout: true }), local, { mode: 'restore', restoreLayout: true });
  assert.equal(good.ok, true);
  const live = clone(local);
  live.customPrograms = [{ id: 'prog-r16-live-keep' }];
  live.settings.unrelated = { keep: 'live-r16' };
  const liveBefore = JSON.stringify(live);
  const quota = await commitDashboardTransfer(live, good, { save: () => { throw new Error('QuotaExceededError'); } });
  assert.equal(quota.ok, false);
  assert.equal(quota.error, 'save-failed');
  assert.equal(quota.rollbackPerformed, true);
  assert.equal(JSON.stringify(live), liveBefore, 'quota rollback restores full live state exactly');
  const previous = applyDashboardTransfer(live, good);
  rollbackDashboardTransfer(live, previous);
  assert.equal(JSON.stringify(live), liveBefore, 'direct apply/rollback exact');
});
