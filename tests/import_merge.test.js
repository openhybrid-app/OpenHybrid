// ==========================================
// IMPORT MERGE TESTS (tests/import_merge.test.js)
//
// Section 0: an import can MERGE instead of replacing. The contract these tests
// pin, in the order the module documents it:
//   1. logged training is never lost to a merge
//   2. a date is an identity (an existing reading wins)
//   3. an id is an identity, newest timestamp wins, no timestamp means current
//   4. a default is not a choice
//   5. activations do not mix
// Plus idempotency: importing the same file twice adds nothing the second time.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildImportErrorLog,
  countStateRecords,
  describeImport,
  importPreviewLines,
  importResultLines,
  mergeStates,
  replacementReport,
  runSessionIdentity,
  withImportDrops,
  weekHasContent,
} from '../js/state/import-merge.js';

const done = (w, r = 5) => ({ c: true, w: String(w), r: String(r) });
const pending = (w, r = 5) => ({ c: false, w: String(w), r: String(r) });

function currentState(overrides = {}) {
  return {
    schemaVersion: 18,
    currentWeek: '2',
    activeProgramId: 'p_mine',
    activeActivationId: 'act_mine',
    settings: { name: 'Mine', weightUnit: 'kg', theme: 'dark', onboardingComplete: true },
    weeks: {
      '1': { activationId: 'act_mine', dates: { mon: '2026-11-02' }, lifts: { mon: { 'Back Squat': [done(120)] } } },
      '2': { activationId: 'act_mine', dates: { mon: '2026-11-09' }, lifts: { mon: { 'Bench Press': [pending(80)] } } },
    },
    bodyWeightLog: [{ date: '2026-11-01', weight: 81 }],
    customPrograms: [],
    routines: [],
    libraryFolders: [],
    ...overrides,
  };
}

function importedState(overrides = {}) {
  return {
    schemaVersion: 18,
    currentWeek: '1',
    activeProgramId: 'p_theirs',
    activeActivationId: 'act_theirs',
    settings: { name: 'Theirs', weightUnit: 'lbs', theme: 'light' },
    weeks: {
      '1': { activationId: 'act_theirs', dates: { mon: '2026-11-16' }, lifts: { mon: { 'Deadlift': [done(180)] } } },
      '9': { activationId: 'act_theirs', dates: { wed: '2026-12-02' }, lifts: { wed: { 'Overhead Press': [done(60)] } } },
    },
    bodyWeightLog: [
      { date: '2026-11-01', weight: 70 },
      { date: '2026-11-20', weight: 71 },
    ],
    customPrograms: [],
    routines: [],
    libraryFolders: [],
    ...overrides,
  };
}

// ── 1. a fresh device adopts the file ───────────────────────────────────────

test('a fresh device adopts the file’s data and its activation', () => {
  const current = {
    schemaVersion: 18, currentWeek: '1', activeProgramId: '', activeActivationId: null,
    settings: { name: '', weightUnit: 'kg' }, weeks: {},
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    customPrograms: [], routines: [], libraryFolders: [],
  };
  const { state, report } = mergeStates(current, importedState());
  assert.equal(state.activeActivationId, 'act_theirs', 'the file’s run identity is adopted');
  assert.equal(state.activeProgramId, 'p_theirs', 'an empty program id is filled');
  assert.equal(state.settings.name, 'Theirs', 'an empty setting is filled');
  assert.equal(state.weeks['1'].lifts.mon.Deadlift[0].w, '180', 'numeric weeks land in place');
  assert.equal(state.weeks['9'].dates.wed, '2026-12-02', 'a new numeric week is added');
  assert.ok(report.totals.added >= 3);
  assert.equal(state.currentWeek, '1');
});

// ── 2. a populated device keeps its own position ────────────────────────────

test('a populated device keeps its program position, run identity and choices', () => {
  const current = currentState();
  const { state } = mergeStates(current, importedState());
  assert.equal(state.currentWeek, '2', 'the active program week never moves');
  assert.equal(state.activeProgramId, 'p_mine');
  assert.equal(state.activeActivationId, 'act_mine');
  assert.equal(state.settings.name, 'Mine', 'a chosen value is not overwritten');
  assert.equal(state.settings.weightUnit, 'kg', 'kg is a real value, not a default');
  assert.equal(state.settings.theme, 'dark');
});

test('an empty setting is filled from the file', () => {
  const current = currentState({ settings: { name: '', weightUnit: 'kg' } });
  const { state } = mergeStates(current, importedState());
  assert.equal(state.settings.name, 'Theirs');
});

// ── 3. dates are identities ────────────────────────────────────────────────

test('a weigh-in for an existing date is never overwritten; a new date is added', () => {
  const { state, report } = mergeStates(currentState(), importedState());
  const byDate = new Map(state.bodyWeightLog.map((entry) => [entry.date, entry.weight]));
  assert.equal(byDate.get('2026-11-01'), 81, 'the device’s own reading wins');
  assert.equal(byDate.get('2026-11-20'), 71, 'a missing date is added');
  assert.equal(report.collections.bodyWeight.added, 1);
  assert.equal(report.collections.bodyWeight.skipped, 1);
  assert.deepEqual(state.bodyWeightLog.map((e) => e.date), ['2026-11-01', '2026-11-20'], 'sorted by date');
});

test('measurements, wellness and photo metadata follow the same rule', () => {
  const current = currentState({
    bodyMeasurements: [{ date: '2026-11-01', waist: 80 }],
    wellnessLog: [{ date: '2026-11-01', sleep: 7 }],
    progressPhotos: [{ id: 'photo:2026-11-01', date: '2026-11-01', note: 'mine' }],
  });
  const imported = importedState({
    bodyMeasurements: [{ date: '2026-11-01', waist: 99 }, { date: '2026-11-20', waist: 78 }],
    wellnessLog: [{ date: '2026-11-20', sleep: 8 }],
    progressPhotos: [{ id: 'photo:2026-11-20', date: '2026-11-20', note: 'theirs' }],
  });
  const { state } = mergeStates(current, imported);
  assert.equal(state.bodyMeasurements.find((e) => e.date === '2026-11-01').waist, 80);
  assert.equal(state.bodyMeasurements.find((e) => e.date === '2026-11-20').waist, 78);
  assert.equal(state.wellnessLog[0].sleep, 7);
  assert.deepEqual(state.progressPhotos.map((p) => p.date), ['2026-11-01', '2026-11-20']);
});

// ── 4. logged sets ─────────────────────────────────────────────────────────

test('a lift with no completed sets is replaced by one that has them', () => {
  const current = currentState();
  const imported = importedState({
    weeks: {
      '2': { activationId: 'act_mine', dates: { mon: '2026-11-09' }, lifts: { mon: { 'Bench Press': [done(85)] } } },
    },
    activeActivationId: 'act_mine',
  });
  const { state } = mergeStates(current, imported);
  const bench = state.weeks['2'].lifts.mon['Bench Press'];
  assert.equal(bench[0].c, true);
  assert.equal(bench[0].w, '85');
});

test('a lift that already holds completed sets is never replaced', () => {
  const current = currentState();
  const imported = importedState({
    weeks: {
      '1': { activationId: 'act_mine', dates: { mon: '2026-11-02' }, lifts: { mon: { 'Back Squat': [done(200), done(200)] } } },
    },
    activeActivationId: 'act_mine',
  });
  const { state } = mergeStates(current, imported);
  const squat = state.weeks['1'].lifts.mon['Back Squat'];
  assert.equal(squat.length, 1);
  assert.equal(squat[0].w, '120');
});

test('missing days inside an existing week are filled without touching the rest', () => {
  const current = currentState();
  const imported = importedState({
    weeks: {
      '1': {
        activationId: 'act_mine',
        dates: { tue: '2026-11-03' },
        lifts: { tue: { 'Front Squat': [done(90)] } },
        notes: { mon: 'Their note', tue: 'Tuesday note' },
      },
    },
    activeActivationId: 'act_mine',
  });
  const { state } = mergeStates(current, imported);
  const week = state.weeks['1'];
  assert.equal(week.dates.mon, '2026-11-02', 'the existing date is kept');
  assert.equal(week.dates.tue, '2026-11-03', 'a new day date is added');
  assert.equal(week.lifts.tue['Front Squat'][0].w, '90');
  assert.equal(week.notes.mon, 'Their note', 'an empty note is filled');
  assert.equal(week.notes.tue, 'Tuesday note');
});

// ── 5. run sessions ────────────────────────────────────────────────────────

test('run sessions union by identity and a duplicate is skipped', () => {
  const shared = { sessionId: 'run-1', dist: '5', time: '25:00', startTs: 1700000000000 };
  const current = currentState({
    weeks: { '1': { dates: { mon: '2026-11-02' }, runSessions: { mon: [shared] } } },
  });
  const imported = importedState({
    activeActivationId: 'act_mine',
    weeks: {
      '1': {
        runSessions: {
          mon: [
            { sessionId: 'run-1', dist: '5', time: '25:00', startTs: 1700000000000 },
            { sessionId: 'run-2', dist: '10', time: '50:00', startTs: 1700100000000 },
          ],
        },
      },
    },
  });
  const { state, report } = mergeStates(current, imported);
  const sessions = state.weeks['1'].runSessions.mon;
  assert.equal(sessions.length, 2);
  assert.deepEqual(sessions.map((s) => s.sessionId), ['run-1', 'run-2']);
  assert.equal(report.collections.runSessions.added, 1);
  assert.equal(report.collections.runSessions.skipped, 1);
});

test('a session identity prefers the activity start timestamp', () => {
  assert.equal(runSessionIdentity({ startTs: 1700000000000, sessionId: 'x' }), 'ts:1700000000000');
  assert.equal(runSessionIdentity({ sessionId: 'x' }), 'id:x');
  assert.equal(runSessionIdentity({ dist: '5', time: '25:00', type: 'run' }), 'sig:|5|25:00|run');
  assert.equal(runSessionIdentity(null), '');
});

// ── 6. activations do not mix ──────────────────────────────────────────────

test('a numeric week from another program run is filed as archived history', () => {
  const current = currentState();
  const imported = importedState();
  const { state, report } = mergeStates(current, imported);
  const mine = state.weeks['1'];
  assert.equal(mine.dates.mon, '2026-11-02', 'the current run’s week is untouched');
  assert.equal(mine.lifts.mon['Back Squat'][0].w, '120');
  const archived = state.weeks['arch:merge:act_theirs:1'];
  assert.ok(archived, 'the foreign week is preserved under an arch key');
  assert.equal(archived.dates.mon, '2026-11-16');
  assert.equal(state.weeks['arch:merge:act_theirs:9'].dates.wed, '2026-12-02');
  assert.ok(report.notes.some((entry) => entry.reason.includes('different program run')));
});

test('a foreign numeric week is archived even when the active slot is empty', () => {
  // An empty slot is not permission to adopt another run’s week: the active run
  // would then show work it never prescribed. That is the leak archiving exists
  // to prevent, and a fresh device (no activation at all) is the only case that
  // adopts, which the first test covers.
  const current = currentState({ weeks: {} });
  const imported = importedState();
  const { state, report } = mergeStates(current, imported);
  assert.equal(state.weeks['1'], undefined);
  assert.equal(state.weeks['arch:merge:act_theirs:1'].activationId, 'act_theirs');
  assert.ok(report.notes.some((entry) => entry.id === '1'));
  assert.equal(report.totals.failed, 0, 'archiving is a note, not a failure');
});

// ── 7. programs / routines / folders ───────────────────────────────────────

test('programs merge by id; the newer updatedAt wins and a tie keeps the device’s copy', () => {
  const current = currentState({
    customPrograms: [
      { id: 'p1', name: 'Mine v1', days: {}, updatedAt: 10 },
      { id: 'p2', name: 'Mine only', days: {} },
    ],
  });
  const imported = importedState({
    customPrograms: [
      { id: 'p1', name: 'Theirs v2', days: {}, updatedAt: 20 },
      { id: 'p2', name: 'Theirs tie', days: {} },
      { id: 'p3', name: 'New', days: {} },
    ],
  });
  const { state } = mergeStates(current, imported);
  const byId = new Map(state.customPrograms.map((p) => [p.id, p.name]));
  assert.equal(byId.get('p1'), 'Theirs v2', 'a newer copy wins');
  assert.equal(byId.get('p2'), 'Mine only', 'no timestamp means the device wins');
  assert.equal(byId.get('p3'), 'New');
});

test('an invalid imported routine is dropped, not merged, and is reported', () => {
  const current = currentState();
  const imported = importedState({
    routines: [
      { id: 'rtn_ok', name: 'Good', kind: 'routine', days: { mon: { lifts: ['Squat'] } }, prescriptions: { mon: { Squat: { sets: 3 } } } },
      { id: 'rtn_bad', name: 'Bad', days: 'nope' },
    ],
  });
  const { state, report } = mergeStates(current, imported);
  assert.deepEqual(state.routines.map((r) => r.id), ['rtn_ok']);
  assert.ok(report.dropped.some((entry) => entry.kind === 'routine' && entry.id === 'rtn_bad'));
  assert.equal(report.totals.failed, 1);
});

// ── 8. idempotency ─────────────────────────────────────────────────────────

test('merging the same file twice adds nothing the second time', () => {
  const current = currentState();
  const imported = importedState();
  const first = mergeStates(current, imported);
  const second = mergeStates(first.state, imported);
  assert.ok(first.report.totals.added > 0);
  assert.equal(second.report.totals.added, 0, 'no duplicate weeks, runs, dates or records');
  assert.equal(second.report.totals.updated, 0);
  assert.equal(second.report.totals.failed, 0);
});

test('custom exercise names are merged as names, sanitised and deduped', () => {
  const current = currentState({ customExercises: ['Home Sled Drag'] });
  const imported = importedState({
    customExercises: [
      'Home Sled Drag',
      '<img src=x onerror=alert(1)>',
      'Bench Press',
      'Cable Thing',
    ],
  });
  const first = mergeStates(current, imported);
  assert.deepEqual(first.state.customExercises, [
    'Home Sled Drag',
    'img src=x onerror=alert(1)',
    'Cable Thing',
  ]);
  assert.equal(first.report.collections.exercises.added, 2);
  assert.equal(first.report.collections.exercises.skipped, 2);
  assert.equal(first.report.totals.failed, 0, 'a name is not an unreadable record');
  const second = mergeStates(first.state, imported);
  assert.deepEqual(second.state.customExercises, first.state.customExercises);
  assert.equal(second.report.collections.exercises.added, 0, 're-import is idempotent');
});

test('a non-text custom exercise is reported, not stringified into state', () => {
  const { state, report } = mergeStates(
    currentState({ customExercises: [] }),
    importedState({ customExercises: [42, 'Cable Thing'] }),
  );
  assert.deepEqual(state.customExercises, ['Cable Thing']);
  assert.ok(report.dropped.some((entry) => entry.kind === 'exercise' && entry.reason === 'name is not text'));
});

test('the archived foreign week is stable across repeated imports', () => {
  const current = currentState();
  const imported = importedState();
  const first = mergeStates(current, imported);
  const second = mergeStates(first.state, imported);
  const archKeys = Object.keys(second.state.weeks).filter((key) => key.startsWith('arch:merge:')).sort();
  assert.deepEqual(archKeys, ['arch:merge:act_theirs:1', 'arch:merge:act_theirs:9']);
  assert.equal(second.report.totals.added, 0);
});

// ── 9. preferences and hostile input ───────────────────────────────────────

test('preference maps fill gaps and refuse prototype keys', () => {
  const current = currentState({ prGoals: { 'Bench Press': 100 } });
  const imported = importedState({
    prGoals: JSON.parse('{"Bench Press": 140, "Squat": 180, "__proto__": {"polluted": true}}'),
  });
  const { state } = mergeStates(current, imported);
  assert.equal(state.prGoals['Bench Press'], 100, 'an existing target is kept');
  assert.equal(state.prGoals.Squat, 180, 'a missing target is added');
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.getPrototypeOf(state.prGoals), Object.prototype);
});

test('Health Connect is never claimed by a file', () => {
  const current = currentState({ healthConnect: { connected: false, stepGoal: 8000 } });
  const imported = importedState({ healthConnect: { connected: true, stepGoal: 20000 } });
  const { state } = mergeStates(current, imported);
  assert.equal(state.healthConnect.connected, false);
  assert.equal(state.healthConnect.stepGoal, 8000);
});

test('home preview density fills the gap but never overwrites an explicit choice', () => {
  // No local choice: a valid imported density is adopted.
  const unset = currentState({ settings: { name: 'Mine', weightUnit: 'kg', theme: 'dark', ui: { home: { hidden: [] } } } });
  const filled = mergeStates(unset, importedState({ settings: { name: 'Theirs', weightUnit: 'lbs', ui: { home: { previewDensity: 'compact', hidden: [] } } } }));
  assert.equal(filled.state.settings.ui.home.previewDensity, 'compact');

  // An explicit local Standard wins over an imported Compact.
  const explicit = currentState({ settings: { name: 'Mine', weightUnit: 'kg', theme: 'dark', ui: { home: { previewDensity: 'standard', hidden: [] } } } });
  const kept = mergeStates(explicit, importedState({ settings: { name: 'Theirs', weightUnit: 'lbs', ui: { home: { previewDensity: 'compact', hidden: [] } } } }));
  assert.equal(kept.state.settings.ui.home.previewDensity, 'standard');

  // A legacy/invalid imported value cannot overwrite a valid local choice.
  const localCompact = currentState({ settings: { name: 'Mine', weightUnit: 'kg', theme: 'dark', ui: { home: { previewDensity: 'compact', hidden: [] } } } });
  const bogus = mergeStates(localCompact, importedState({ settings: { name: 'Theirs', weightUnit: 'lbs', ui: { home: { previewDensity: 'xl', hidden: [] } } } }));
  assert.equal(bogus.state.settings.ui.home.previewDensity, 'compact');

  // No local choice and no valid imported choice leaves the field absent (Standard).
  const neither = mergeStates(unset, importedState({ settings: { name: 'Theirs', weightUnit: 'lbs', ui: { home: { hidden: [] } } } }));
  assert.equal('previewDensity' in neither.state.settings.ui.home, false);
});

// ── 10. week content predicate ─────────────────────────────────────────────

test('a week whose only content is metadata still counts as history', () => {
  assert.equal(weekHasContent({ notes: { mon: 'Felt strong' } }), true);
  assert.equal(weekHasContent({ gymRpe: { mon: 8 } }), true);
  assert.equal(weekHasContent({ bodyWeight: { mon: 80 } }), true);
  assert.equal(weekHasContent({ sessionStatus: { mon: 'finished' } }), true);
  assert.equal(weekHasContent({ lifts: { mon: { Squat: [pending(100)] } } }), false);
  assert.equal(weekHasContent({}), false);
});

// ── 11. describe / preview / result / log ──────────────────────────────────

test('describeImport counts real work, exercises and the date range', () => {
  const shape = describeImport(importedState(), { schemaVersion: 17, appVersion: '1.0.0', exportedAt: '2026-11-30T09:00:00.000Z' });
  assert.equal(shape.weeks, 2);
  assert.equal(shape.loggedDays, 2);
  assert.equal(shape.sets, 2);
  assert.equal(shape.exercises, 2);
  assert.equal(shape.bodyWeights, 2);
  assert.deepEqual(shape.dateRange, { from: '2026-11-01', to: '2026-12-02' });
  assert.equal(shape.schemaVersion, 17);
  assert.equal(shape.appVersion, '1.0.0');
});

test('describeImport ignores warm-up-only and empty days', () => {
  const shape = describeImport({
    weeks: {
      '1': { dates: { mon: '2026-11-02', tue: '2026-11-03' }, lifts: { mon: { Squat: [{ c: true, type: 'W', w: '60', r: '5' }] }, tue: { Bench: [{ c: false, w: '80', r: '5' }] } } },
    },
  });
  assert.equal(shape.sets, 0, 'warm-ups and uncompleted rows are not counted sets');
  assert.equal(shape.loggedDays, 0);
});

test('preview lines name the file, the work and the versions', () => {
  const shape = describeImport(importedState(), { schemaVersion: 18, appVersion: '1.0.1', exportedAt: '2026-11-30T09:00:00.000Z' });
  const lines = importPreviewLines(shape, { fileName: 'backup.json', fileSize: 2048 });
  assert.match(lines[0], /backup\.json/);
  assert.match(lines[0], /2 KB/);
  assert.match(lines[1], /2 logged days/);
  assert.match(lines[1], /2 sets/);
  assert.match(lines[2], /2026-11-01 → 2026-12-02/);
  assert.match(lines.join(' '), /schema v18/);
});

test('result lines never claim success when the file changed nothing', () => {
  const lines = importResultLines({ totals: { added: 0, updated: 0, skipped: 12, failed: 0 } });
  assert.match(lines.join(' '), /Nothing changed/);
});

test('result lines describe repaired records as well as unreadable records', () => {
  const lines = importResultLines({ totals: { added: 1, updated: 0, skipped: 0, failed: 2 } });
  assert.match(lines.join(' '), /2 records could not be read or needed repair/);
});

test('the error log is empty when nothing was dropped and complete when it was', () => {
  assert.equal(buildImportErrorLog({ dropped: [] }), '');
  const log = buildImportErrorLog({
    dropped: [{ kind: 'routine', id: 'rtn_bad', reason: 'invalid routine shape' }],
  }, { fileName: 'x.json', at: '2026-11-30T00:00:00.000Z' });
  assert.match(log, /^# openHybrid import log/);
  assert.match(log, /"routine","rtn_bad","invalid routine shape"/);
  assert.match(log, /# file: x\.json/);
});

test('route repair summaries contribute their full count and count in the error log', () => {
  const base = replacementReport({ currentWeek: '1', weeks: {} });
  const report = withImportDrops(base, [
    { kind: 'route', id: '', reason: 'Additional GPS route issues omitted from this log', count: 4 },
  ]);
  assert.equal(report.totals.failed, 4);
  const log = buildImportErrorLog(report);
  assert.match(log, /# records not applied or repaired: 4/);
  assert.match(log, /Additional GPS route issues omitted from this log \(4 records\)/);
});

test('replacementReport counts every record the file adopts', () => {
  const report = replacementReport(importedState());
  assert.equal(report.totals.failed, 0);
  assert.equal(report.totals.added, 4, 'two weeks with content plus two weigh-ins');
  const counts = countStateRecords(importedState());
  assert.equal(counts.weeks, 2);
  assert.equal(counts.bodyWeight, 2);
});

test('a merged state is a new object; the current state is not mutated', () => {
  const current = currentState();
  const snapshot = JSON.stringify(current);
  mergeStates(current, importedState());
  assert.equal(JSON.stringify(current), snapshot);
});
