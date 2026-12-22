// ==========================================
// SAMPLE BACKUP TEST (tests/import_sample_fixture.test.js)
//
// `tests/fixtures/openhybrid-sample-backup.json` is the file an athlete is asked
// to test with on a real device. It must stay a valid, CURRENT-schema backup that
// the real pipeline accepts — otherwise the device check is testing the fixture,
// not the import.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseImport } from '../js/state/route-portability.js';
import { validateImport } from '../js/state/import-validate.js';
import { CURRENT_SCHEMA_VERSION, migrateState } from '../js/state/migrations.js';
import { describeImport, mergeStates } from '../js/state/import-merge.js';

const FILE = resolve('tests/fixtures/openhybrid-sample-backup.json');

function load() {
  const text = readFileSync(FILE, 'utf8');
  return { text, parsed: JSON.parse(text) };
}

test('the sample backup is valid JSON with the current schema', () => {
  const { parsed } = load();
  assert.equal(parsed.format, 'openhybrid-export');
  assert.equal(parsed.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(parsed.state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.ok(parsed.state.weeks['1'].lifts.mon['Back Squat'].length > 0);
});

test('the sample backup passes the real validation and migration path', () => {
  const { text, parsed } = load();
  const result = parseImport(parsed);
  assert.ok(result);
  const checked = validateImport(result.state, {
    currentSchemaVersion: CURRENT_SCHEMA_VERSION,
    rawText: text,
  });
  assert.ok(checked.ok, checked.ok ? '' : `validation failed: ${checked.reason}`);
  const migrated = migrateState(checked.state);
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(checked.dropped.length, 0, 'nothing in the sample is repaired or dropped');
});

test('the sample backup describes a useful preview and merges into an empty device', () => {
  const { parsed } = load();
  const shape = describeImport(parsed.state, { schemaVersion: parsed.schemaVersion });
  assert.equal(shape.loggedDays, 5);
  assert.equal(shape.runs, 1);
  assert.equal(shape.sets, 14, 'the fixture pins its own set count');
  assert.equal(shape.routines, 1);
  assert.equal(shape.programs, 1);

  const empty = {
    schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1', activeProgramId: '', activeActivationId: null,
    settings: {}, weeks: {}, bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    progressPhotos: [], customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
    weekSchedule: {}, prGoals: {}, programLibrary: {}, fastingSession: {},
  };
  const { state, report } = mergeStates(empty, migrateState(parsed.state));
  assert.equal(report.totals.failed, 0);
  assert.equal(state.activeActivationId, 'act_sample');
  assert.equal(state.routines[0].id, 'rtn_sample');
  assert.equal(state.weeks['2'].runSessions.mon[0].sessionId, 'sample-run-1');
});

test('the fixture stays small enough to be an easy device test', () => {
  const { text } = load();
  assert.ok(text.length < 20 * 1024, 'the sample is a few KB, not a synthetic stress file');
});
