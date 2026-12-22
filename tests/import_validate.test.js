// ==========================================
// SAFE IMPORT CONTRACT TESTS (tests/import_validate.test.js)
// R17: a malformed / oversized / future-schema / hostile import is refused in
// memory and NEVER replaces live state; a hostile avatar is stripped; imported
// text is not interpreted as markup; and success counts are accurate.
// Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateImport,
  isSafeImageDataUrl,
  isValidRoutine,
  sanitizeImportedState,
  importCounts,
  importReasonMessage,
  MAX_IMPORT_BYTES,
} from '../js/state/import-validate.js';
import { MAX_ROUTINE_NOTE } from '../js/routines/store.js';

const okState = () => ({
  currentWeek: '1',
  weeks: {
    '1': { lifts: { mon: { Squat: [{ c: true, w: '100', r: '5' }] } }, runSessions: { tue: [{ dist: '5' }] } },
    '2': { lifts: { wed: {} }, notes: { wed: 'Mobility work' } },
  },
  customPrograms: [
    { id: 'p1', name: 'First', totalWeeks: 4, days: {} },
    { id: 'p2', name: 'Second', totalWeeks: 8, days: {} },
  ],
  bodyWeightLog: [{ date: '2026-11-20', weight: 80 }],
});

// ── deep validation: invalid inputs are refused, never accepted ─────────────

test('rejects non-object / array / primitive', () => {
  assert.equal(validateImport(null).ok, false);
  assert.equal(validateImport([]).ok, false);
  assert.equal(validateImport('nope').ok, false);
  assert.equal(validateImport(42).ok, false);
});

test('refuses only what cannot be a backup; repairs a malformed week', () => {
  // A backup must have a program position and a weeks map.
  assert.equal(validateImport({ weeks: { '1': {} } }).reason, 'no-current-week');
  assert.equal(validateImport({ currentWeek: '1' }).reason, 'no-weeks');
  assert.equal(validateImport({ currentWeek: '1', weeks: [] }).reason, 'no-weeks');
  // An empty state is what a freshly set-up device exports: valid, with the
  // Replace confirmation as the only way it can overwrite anything.
  const empty = validateImport({ currentWeek: '1', weeks: {} });
  assert.equal(empty.ok, true);
  assert.equal(empty.counts.weeks, 0);
  // A week that cannot be read is dropped and REPORTED, not refused whole.
  const garbage = validateImport({ currentWeek: '1', weeks: { '1': 'garbage' } });
  assert.equal(garbage.ok, true);
  assert.equal(garbage.counts.weeks, 0);
  assert.ok(garbage.dropped.some((entry) => entry.kind === 'week' && entry.id === '1'));
});

test('repairs wrong-typed top-level collections and reports each one', () => {
  const r = validateImport({ ...okState(), customPrograms: 'x', bodyWeightLog: {}, settings: [] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.customPrograms, []);
  assert.deepEqual(r.state.bodyWeightLog, []);
  assert.deepEqual(r.state.settings, {});
  assert.ok(r.dropped.some((entry) => entry.kind === 'program' && !entry.id));
  assert.ok(r.dropped.some((entry) => entry.kind === 'bodyWeight'));
  assert.ok(r.dropped.some((entry) => entry.kind === 'settings'));
});

test('repairs custom exercise names and reports unreadable entries', () => {
  const r = validateImport({
    ...okState(),
    customExercises: [' Sled  Drag ', '<img src=x onerror=alert(1)>', 'sled drag', 42],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.customExercises, ['Sled Drag', 'img src=x onerror=alert(1)']);
  assert.deepEqual(r.dropped.filter((entry) => entry.kind === 'exercise').map((entry) => entry.reason), ['name is not text']);

  const wrong = validateImport({ ...okState(), customExercises: 'x' });
  assert.equal(wrong.ok, true);
  assert.deepEqual(wrong.state.customExercises, []);
  assert.ok(wrong.dropped.some((entry) => entry.kind === 'exercise' && !entry.id));
});

test('repairs malformed nested weeks and custom programs record by record', () => {
  // A day whose value is not a lift map loses that day only.
  const day = validateImport({ ...okState(), weeks: { '1': { lifts: { mon: [] } } } });
  assert.equal(day.ok, true);
  assert.deepEqual(day.state.weeks['1'].lifts, {});
  assert.ok(day.dropped.some((entry) => entry.id === '1.lifts.mon'));

  // A lift whose sets are not a list loses that lift only.
  const lift = validateImport({ ...okState(), weeks: { '1': { lifts: { mon: { Squat: '80x5', Bench: [{ c: true, w: '80', r: '5' }] } } } } });
  assert.equal(lift.ok, true);
  assert.deepEqual(Object.keys(lift.state.weeks['1'].lifts.mon), ['Bench']);
  assert.ok(lift.dropped.some((entry) => entry.id === '1.mon.Squat'));

  // A set that is not an object is dropped; its siblings survive.
  const set = validateImport({ ...okState(), weeks: { '1': { lifts: { mon: { Squat: ['80x5', { c: true, w: '80', r: '5' }] } } } } });
  assert.equal(set.ok, true);
  assert.equal(set.state.weeks['1'].lifts.mon.Squat.length, 1);

  // A program with no days, or with non-string lifts, is dropped and reported.
  const programs = validateImport({
    ...okState(),
    customPrograms: [
      { id: 'kept', name: 'Kept', days: { mon: { lifts: ['Bench Press'] } } },
      { id: 'broken', name: 'No days' },
      { id: 'bad-lifts', name: 'Bad lifts', days: { mon: { lifts: [3] } } },
    ],
  });
  assert.equal(programs.ok, true);
  assert.deepEqual(programs.state.customPrograms.map((p) => p.id), ['kept']);
  assert.deepEqual(programs.dropped.filter((entry) => entry.kind === 'program').map((entry) => entry.id), ['broken', 'bad-lifts']);
});


test('rejects a future schema version', () => {
  const r = validateImport({ ...okState(), schemaVersion: 99 }, { currentSchemaVersion: 5 });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'future-schema');
});

test('rejects an oversized payload', () => {
  const r = validateImport(okState(), { rawText: 'x'.repeat(MAX_IMPORT_BYTES + 1024) });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'too-large');
});

test('a 30 MB backup is within the limit; the refusal names the real size', () => {
  const thirtyMb = 'x'.repeat(30 * 1024 * 1024);
  assert.ok(Buffer.byteLength(thirtyMb) < MAX_IMPORT_BYTES);
  assert.match(importReasonMessage('too-large', { bytes: 62 * 1024 * 1024 }), /62 MB/);
  assert.match(importReasonMessage('too-large', { bytes: 62 * 1024 * 1024 }), /60 MB/);
});

test('accepts a well-formed snapshot, reports accurate counts and drops nothing', () => {
  const r = validateImport(okState(), { currentSchemaVersion: 5 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.counts, { weeks: 2, programs: 2, routines: 0, folders: 0, bodyWeights: 1, runs: 1, loggedDays: 3 });
  assert.deepEqual(r.dropped, [], 'a clean file must not look repaired');
});

test('import counts ignore empty seeded days and include legacy runs without double-counting projections', () => {
  assert.deepEqual(importCounts({
    weeks: {
      '1': {
        lifts: { mon: { Squat: [{ w: '', r: '', c: false }] }, tue: {} },
        runs: { wed: { dist: '5', time: '25:00' } },
        runSessions: { wed: [{ sessionId: 'run_1', dist: '5', time: '25:00' }] },
      },
    },
  }), { weeks: 1, programs: 0, routines: 0, folders: 0, bodyWeights: 0, runs: 1, loggedDays: 1 });
});

// ── routine validation: a malformed routine is repaired, a valid one survives ─

function validRoutine(id = 'rtn_valid') {
  return {
    kind: 'routine',
    id,
    name: 'Push day',
    folderId: null,
    sortOrder: 0,
    createdAt: '2026-11-16T10:00:00.000Z',
    updatedAt: '2026-11-16T10:00:00.000Z',
    source: { activityId: 'strength:str_1', programId: 'hybrid_engine', day: 'mon', date: '2026-11-16' },
    days: { mon: { title: 'Push day', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Bench Press'] } },
    prescriptions: { mon: { 'Bench Press': { sets: 3, reps: 8, weight: 100, restSec: 180 } } },
    totalWeeks: 1,
    weeklyVolModifiers: { 1: { sets: 3, reps: 10, intensityLabel: '' } },
  };
}

test('repairs a non-array routine collection instead of refusing the file', () => {
  const routines = validateImport({ ...okState(), routines: 'x' });
  assert.equal(routines.ok, true);
  assert.deepEqual(routines.state.routines, []);
  assert.ok(routines.dropped.some((entry) => entry.kind === 'routine' && !entry.id));

  const folders = validateImport({ ...okState(), libraryFolders: {} });
  assert.equal(folders.ok, true);
  assert.deepEqual(folders.state.libraryFolders, []);
  assert.ok(folders.dropped.some((entry) => entry.kind === 'folder' && !entry.id));
});

test('malformed routines and folders are dropped; valid ones survive', () => {
  const valid = validRoutine();
  const malformed = [
    { ...validRoutine('rtn_huge'), prescriptions: { mon: { 'Bench Press': { sets: 1e9 } } } },
    { ...validRoutine('rtn_lifts'), days: { mon: { lifts: 'Bench Press' } } },
    { ...validRoutine('rtn_name'), name: 42 },
    { ...validRoutine('rtn_band'), prescriptions: { mon: { 'Bench Press': { sets: 3, band: 'XXL' } } } },
    // A routine must be startable: every listed lift needs a real prescription.
    { ...validRoutine('rtn_no_rx'), prescriptions: {} },
    { ...validRoutine('rtn_no_lifts'), days: { mon: { lifts: [] } }, prescriptions: {} },
    {
      ...validRoutine('rtn_missing_rx'),
      days: { mon: { lifts: ['Bench Press', 'Back Squat'] } },
      prescriptions: { mon: { 'Bench Press': { sets: 3, reps: 8 } } },
    },
  ];
  const folder = { id: 'fld_travel', name: 'Travel', sortOrder: 0, createdAt: '2026-11-16T10:00:00.000Z', updatedAt: '2026-11-16T10:00:00.000Z' };
  const r = validateImport({
    ...okState(),
    routines: [...malformed, valid],
    libraryFolders: [folder, { id: 'fld_bad', name: 2 }],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.routines, [valid]);
  assert.deepEqual(r.state.libraryFolders, [folder]);
  assert.equal(r.counts.routines, 1);
  assert.equal(r.counts.folders, 1);
  assert.equal(r.dropped.length, malformed.length + 1, 'every repaired record is reported, not silently dropped');
  assert.ok(r.dropped.some((entry) => entry.kind === 'routine' && entry.id === 'rtn_huge'));
  assert.ok(r.dropped.some((entry) => entry.kind === 'folder' && entry.id === 'fld_bad'));
});

test('a routine note is optional text; an overlong or non-string note is repaired without dropping the routine', () => {
  // isValidRoutine accepts absent/string (and must not decide the note's fate:
  // sanitizeImportedState repairs it afterward).
  assert.equal(isValidRoutine(validRoutine()), true);
  assert.equal(isValidRoutine({ ...validRoutine(), note: 'Cue' }), true);
  assert.equal(isValidRoutine({ ...validRoutine(), note: 42 }), true);

  const withNote = { ...validRoutine('rtn_note'), note: '  Cue  ' };
  const overlong = { ...validRoutine('rtn_long'), note: 'a'.repeat(MAX_ROUTINE_NOTE + 150) };
  const nonString = { ...validRoutine('rtn_bad'), note: 42 };
  const blank = { ...validRoutine('rtn_blank'), note: '   ' };
  const r = validateImport({ ...okState(), routines: [withNote, overlong, nonString, blank] });
  assert.equal(r.ok, true);
  assert.equal(r.state.routines.length, 4, 'a malformed note must never drop the routine');
  const byId = Object.fromEntries(r.state.routines.map((routine) => [routine.id, routine]));
  assert.equal(byId.rtn_note.note, 'Cue');
  assert.equal(byId.rtn_long.note.length, MAX_ROUTINE_NOTE);
  assert.equal('note' in byId.rtn_bad, false, 'a non-string note is removed');
  assert.equal('note' in byId.rtn_blank, false, 'a blank note is removed');
  assert.equal(overlong.note.length, MAX_ROUTINE_NOTE + 150, 'the imported object is not mutated');
});

// ── avatar sanitization: hostile markup never survives an import ─────────────

test('isSafeImageDataUrl allows only base64 image data URLs', () => {
  assert.equal(isSafeImageDataUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isSafeImageDataUrl('x" onerror="alert(1)'), false);              // attribute breakout
  assert.equal(isSafeImageDataUrl('data:text/html;base64,PHNjcmlwdD4='), false); // not an image
  assert.equal(isSafeImageDataUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageDataUrl('https://evil.example/x.png'), false);         // remote
  assert.equal(isSafeImageDataUrl('data:image/png;base64,<img src=x onerror=1>'), false);
});

test('sanitizeImportedState strips a hostile avatar but keeps the rest', () => {
  const dirty = { ...okState(), settings: { name: 'Alex', avatarDataUrl: '"><img src=x onerror=alert(1)>' } };
  const clean = sanitizeImportedState(dirty);
  assert.equal('avatarDataUrl' in clean.settings, false);   // dropped
  assert.equal(clean.settings.name, 'Alex');                // preserved
  assert.deepEqual(dirty.settings.avatarDataUrl, '"><img src=x onerror=alert(1)>'); // input not mutated
});

test('validateImport returns state with the hostile avatar already removed', () => {
  const r = validateImport({ ...okState(), settings: { name: 'A', avatarDataUrl: 'x" onerror="x' } }, { currentSchemaVersion: 5 });
  assert.equal(r.ok, true);
  assert.equal('avatarDataUrl' in r.state.settings, false);
});

test('a legitimate base64 avatar survives import', () => {
  const url = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=';
  const r = validateImport({ ...okState(), settings: { avatarDataUrl: url } }, { currentSchemaVersion: 5 });
  assert.equal(r.state.settings.avatarDataUrl, url);
});

test('importReasonMessage never blames the user data', () => {
  assert.match(importReasonMessage('future-schema'), /newer app version/);
  assert.match(importReasonMessage('too-large', { bytes: 70 * 1024 * 1024 }), /70 MB/);
  assert.match(importReasonMessage('no-weeks'), /not an openHybrid backup/);
  assert.match(importReasonMessage('reserved-key'), /reserved field names/);
  assert.match(importReasonMessage('something-else'), /not replaced/);
});

test('import counts stay the compact summary the validator returns', () => {
  const counts = importCounts(okState());
  assert.equal(counts.loggedDays, 3);
  assert.equal(counts.runs, 1);
  assert.equal(counts.programs, 2);
  assert.equal(counts.bodyWeights, 1);
});

test('a week schedule is reduced to known days and ISO dates', () => {
  const clean = sanitizeImportedState({
    ...okState(),
    weekSchedule: {
      '2026-11-23': { thu: '2026-11-29', x: '2026-11-29', fri: 'tomorrow' },
      'not-a-week': { thu: '2026-11-29' },
      bad: 42,
    },
  });
  assert.deepEqual(clean.weekSchedule, { '2026-11-23': { thu: '2026-11-29' } });
});
