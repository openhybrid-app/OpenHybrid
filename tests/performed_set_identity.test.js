// ==========================================
// PERFORMED-SET IDENTITY (tests/performed_set_identity.test.js)
// C1 — a substitution or an alternative must not recast work. The original
// exercise key, date, load, reps, effort and completion survive a JSON
// export/import round trip, and History still finds them under that identity.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wrapExport, parseImport } from '../js/state/route-portability.js';
import { mergeStates } from '../js/state/import-merge.js';
import { exercisePerformanceHistory } from '../js/workout/exercise-history.js';
import { finishSession } from '../js/workout/session-status.js';

function performedState() {
  return {
    schemaVersion: 5,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act1',
    settings: { weightUnit: 'kg' },
    exerciseStats: {},
    weeks: {
      '1': {
        activationId: 'act1',
        programId: 'hybrid_engine',
        dates: { thu: '2026-11-19' },
        lifts: { thu: {
          'Back Squat': [
            { w: '100', r: '5', c: true, rir: 2 },
            { w: '100', r: '5', c: true },
          ],
          'Cable Chest Fly': [{ w: '', r: '', c: false }],
        } },
        liftOrder: { thu: ['Back Squat', 'Cable Chest Fly'] },
        liftMeta: { thu: {
          'Back Squat': { origin: 'swap', replaces: 'Squat' },
          'Cable Chest Fly': { origin: 'alternative', alternativeFor: 'Back Squat' },
        } },
        runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
      },
    },
  };
}

test('export/import preserves performed sets and the alternative as separate identities', () => {
  const source = performedState();
  const payload = wrapExport(source, []);
  const parsed = parseImport(JSON.parse(JSON.stringify(payload)));
  assert.ok(parsed, 'the backup envelope is recognised');

  assert.deepEqual(parsed.state.weeks['1'].lifts.thu['Back Squat'],
    source.weeks['1'].lifts.thu['Back Squat'],
    'the performed barbell sets survive the round trip byte-for-byte');
  assert.deepEqual(parsed.state.weeks['1'].lifts.thu['Cable Chest Fly'],
    [{ w: '', r: '', c: false }],
    'the alternative stays unstarted and separate');
  assert.equal(parsed.state.weeks['1'].liftMeta.thu['Back Squat'].replaces, 'Squat');

  const merged = mergeStates({ weeks: {}, exerciseStats: {}, settings: {} }, parsed.state);
  const history = exercisePerformanceHistory(merged.state, 'Back Squat');
  assert.equal(history.length, 1, 'History finds exactly one performed session');
  assert.deepEqual(history[0].workingSets, [
    { w: '100', r: '5', c: true, rir: 2 },
    { w: '100', r: '5', c: true },
  ]);
  assert.equal(exercisePerformanceHistory(merged.state, 'Cable Chest Fly').length, 0,
    'the unstarted alternative is not presented as performed history');
});

test('finishing the session does not rewrite performed or alternative sets', () => {
  const source = performedState();
  const week = source.weeks['1'];
  const before = JSON.stringify(week.lifts.thu);
  const result = finishSession(week, 'thu', {
    anyLogged: true,
    planned: { sets: 4 },
    actual: { sets: 2 },
    modified: true,
  });
  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(week.lifts.thu), before,
    'the finish lifecycle record does not touch the performed or alternative rows');
  assert.equal(week.sessionStatus.thu, 'finished');
  assert.equal(week.sessionSummary.thu.completedSets, 2);
});

test('a later programme edit cannot recast the imported performed record', () => {
  const source = performedState();
  const parsed = parseImport(JSON.parse(JSON.stringify(wrapExport(source, []))));
  const merged = mergeStates({ weeks: {}, exerciseStats: {}, settings: {} }, parsed.state);
  const before = JSON.stringify(merged.state.weeks['1'].lifts.thu['Back Squat']);

  // A future plan change is a plan concern. The historical week is not the
  // programme's scaffold and has no code path that renames its stored keys.
  merged.state.customPrograms = [{
    id: 'hybrid_engine', name: 'Edited plan', totalWeeks: 9,
    days: { thu: { title: 'Edited', runs: 'Rest', lifts: ['Front Squat'] } },
  }];
  assert.equal(JSON.stringify(merged.state.weeks['1'].lifts.thu['Back Squat']), before,
    'the performed exercise, load, reps and effort remain exact');
  assert.equal(exercisePerformanceHistory(merged.state, 'Back Squat')[0].workingSets[0].rir, 2,
    'effort attribution remains with the performed set');
});
