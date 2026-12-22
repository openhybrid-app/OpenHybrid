// =============================================================================
// FIRST-CLASS WORKOUT NAMING (v0.21)
// Per-workout custom titles live in state.activityTitles keyed by stable activity
// ids; underlying program/import/type owners never change. Covers validation,
// reset/cancel semantics, model ids, Home/Today/Week/recap/search, sanitization
// and backup merge.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ACTIVITY_TITLE_LENGTH, validateActivityTitle, normalizeActivityTitleText,
  sanitizeActivityTitles, setActivityTitle, resetActivityTitle, getCustomActivityTitle,
  strengthActivityKey, runActivityKey, activityRecordKey, strengthTitleFor,
  dayCustomActivityTitle, activeWorkoutTitleKey,
} from '../js/activities/titles.js';
import { buildActivityHistory, searchActivityHistory } from '../js/activities/model.js';
import { buildSessionRecap } from '../js/session-recap.js';
import { buildTodayCardModel } from '../js/home/today-card.js';
import { buildDayRecap } from '../js/home/week-view.js';
import { collectRunningHistory } from '../js/analytics/running-detail.js';
import { validateImport } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';

function fixture() {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: { weightUnit: 'kg', distanceUnit: 'km' },
    activeActivationId: 'act_1',
    activeProgramId: 'prog',
    currentWeek: '1',
    activityTitles: {},
    activityTypeOverrides: {},
    activityRecordings: {},
    weeks: {
      '1': {
        activationId: 'act_1', programId: 'prog',
        dates: { mon: '2026-07-13' },
        lifts: { mon: { Squat: [{ c: true, w: '100', r: '5' }] } },
        liftOrder: { mon: ['Squat'] },
        liftMeta: { mon: {} },
        notes: { mon: 'good' },
        gymRpe: { mon: '8' },
        gymStats: { mon: { time: '45:00', avgHR: '120' } },
        sessionTitle: 'Imported Push Day',
        runs: { mon: { sessionId: 'run_b', dist: '3', time: '15:00', type: 'run' } },
        runSessions: { mon: [
          { sessionId: 'run_a', source: 'gps', localDate: '2026-07-13', startTs: 100, dist: '5', time: '25:00', type: 'run', name: 'Lunch Run', splits: [] },
          { sessionId: 'run_b', source: 'manual', localDate: '2026-07-13', startTs: 200, dist: '3', time: '15:00', type: 'walk', name: 'Walk home', splits: [] },
        ] },
      },
    },
  };
}

test('title validation normalizes Unicode/whitespace, counts emoji as characters and rejects empty/overlong', () => {
  assert.equal(normalizeActivityTitleText('  F45\u0000  Hollywood \n'), 'F45 Hollywood');
  assert.equal(normalizeActivityTitleText('e\u0301tude'), 'étude');
  const emoji = validateActivityTitle('🏋️‍♀️ Leg day 💪');
  assert.equal(emoji.ok, true);
  assert.equal(emoji.title, '🏋️‍♀️ Leg day 💪');
  assert.deepEqual(validateActivityTitle('   '), { ok: false, error: 'Enter a workout name.' });
  const tooLong = validateActivityTitle('a'.repeat(MAX_ACTIVITY_TITLE_LENGTH + 1));
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.error, /80 characters/);
  assert.equal(validateActivityTitle('a'.repeat(MAX_ACTIVITY_TITLE_LENGTH)).ok, true);
  // Angle brackets are legitimate text, not rejected; rendering escapes them.
  assert.equal(validateActivityTitle('Squat <5s pause>').ok, true);
});

test('setting a custom title keeps the programme and imported session titles untouched', () => {
  const state = fixture();
  const strength = buildActivityHistory(state).find((row) => row.kind === 'strength');
  assert.equal(strength.id, strengthActivityKey('1', 'mon', null));
  assert.equal(strength.title, 'Imported Push Day');
  assert.equal(strength.baseTitle, 'Imported Push Day');
  assert.equal(setActivityTitle(state, strength.id, 'Heavy Lower A').ok, true);
  const updated = buildActivityHistory(state).find((row) => row.kind === 'strength');
  assert.equal(updated.title, 'Heavy Lower A');
  assert.equal(updated.baseTitle, 'Imported Push Day');
  assert.equal(updated.customTitle, 'Heavy Lower A');
  assert.equal(updated.titleSource, 'custom');
  assert.equal(state.weeks['1'].sessionTitle, 'Imported Push Day', 'imported week title never mutates');
  assert.equal(state.weeks['1'].lifts.mon.Squat[0].w, '100');
  // Reset restores the original title without touching the workout.
  resetActivityTitle(state, strength.id);
  assert.equal(buildActivityHistory(state).find((row) => row.kind === 'strength').title, 'Imported Push Day');
});

test('every run/walk keeps its own title; renaming one never renames siblings or the strength workout', () => {
  const state = fixture();
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 3);
  const runA = rows.find((row) => row.sessionId === 'run_a');
  const runB = rows.find((row) => row.sessionId === 'run_b');
  assert.equal(runA.id, 'run:run_a');
  assert.equal(runB.id, 'run:run_b');
  assert.equal(runA.title, 'Lunch Run');
  assert.equal(runB.title, 'Walk home');
  setActivityTitle(state, runA.id, 'Intervals at the track');
  const after = buildActivityHistory(state);
  assert.equal(after.find((row) => row.sessionId === 'run_a').title, 'Intervals at the track');
  assert.equal(after.find((row) => row.sessionId === 'run_b').title, 'Walk home');
  assert.equal(after.find((row) => row.kind === 'strength').title, 'Imported Push Day');
  assert.equal(state.weeks['1'].runSessions.mon[0].name, 'Lunch Run');
  assert.equal(state.weeks['1'].runSessions.mon[0].dist, '5');
});

test('search, recap, running analytics, week recap and Today card all show the custom title', () => {
  const state = fixture();
  const strengthId = strengthActivityKey('1', 'mon', null);
  const runId = runActivityKey('1', 'mon', 'run_a', 0);
  setActivityTitle(state, strengthId, 'Saturday Partner Session');
  setActivityTitle(state, runId, 'Sunrise Tempo 8k');
  assert.equal(searchActivityHistory(buildActivityHistory(state), 'partner').length, 1);
  assert.equal(searchActivityHistory(buildActivityHistory(state), 'sunrise')[0].id, runId);
  assert.equal(strengthTitleFor(state, '1', 'mon', 'Fallback'), 'Saturday Partner Session');
  assert.equal(dayCustomActivityTitle(state, '1', 'mon'), 'Saturday Partner Session');
  const runRecap = buildSessionRecap(state, '1', 'mon', 'run_a', 'run');
  assert.equal(runRecap.title, 'Sunrise Tempo 8k');
  const weekRecap = buildDayRecap(state, '2026-07-13');
  assert.equal(weekRecap.title, 'Saturday Partner Session');
  const running = collectRunningHistory(state);
  assert.equal(running.records.find((r) => r.sessionId === 'run_a').title, 'Sunrise Tempo 8k');
  assert.equal(running.records.find((r) => r.sessionId === 'run_b').title, 'Walk home');
});

test('scheduled and active cockpit titles resolve custom names before a workout is logged', () => {
  const state = fixture();
  const key = activeWorkoutTitleKey(state, '1', 'wed');
  assert.equal(key, 'strength:1:wed');
  setActivityTitle(state, key, 'Pull Day — Garage');
  assert.equal(dayCustomActivityTitle(state, '1', 'wed'), 'Pull Day — Garage');
  const MONDAY = new Date('2026-08-03T09:00:00+10:00');
  const PROGRAM = {
    name: 'Test Plan', totalWeeks: 4, weeklyVolModifiers: { '1': { sets: 2, reps: 5 } },
    days: { mon: { title: 'Push Strength', lifts: ['Bench Press'], runs: 'Rest', desc: '' } },
  };
  const testState = {
    currentWeek: '1', activeProgramId: 'test', activityTitles: {},
    weeks: { '1': { dates: {}, sessionStatus: {}, lifts: {}, runs: {}, runSessions: {}, gymStats: {} } },
  };
  testState.activityTitles[strengthActivityKey('1', 'mon', null)] = { title: 'Lunchtime Push', updatedAt: 1 };
  const card = buildTodayCardModel({
    state: testState, program: PROGRAM, model: { ready: { hasData: true, score: 78 }, rec: {} },
    now: MONDAY, tz: 'Australia/Sydney',
  });
  assert.equal(card.state, 'ready');
  assert.equal(card.title, 'Lunchtime Push');
});

test('title sanitization drops invalid/hostile entries and import validation preserves valid names', () => {
  const raw = Object.create(null);
  raw[strengthActivityKey('1', 'mon', null)] = { title: '  Valid 🏋️  ', updatedAt: 123 };
  raw['__proto__'] = { title: 'bad', updatedAt: 1 };
  raw.empty = { title: '   ', updatedAt: 1 };
  raw.long = { title: 'x'.repeat(200), updatedAt: 1 };
  const dropped = [];
  const clean = sanitizeActivityTitles(raw, { dropped });
  assert.equal(Object.keys(clean).length, 1);
  assert.equal(clean['strength:1:mon'].title, 'Valid 🏋️');
  assert.ok(dropped.length >= 2);
  const state = {
    schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1',
    settings: { sex: 'female' }, weeks: { '1': { lifts: {} } },
    activityTitles: { 'strength:1:mon': { title: 'Renamed', updatedAt: 5 }, bad: { title: '' } },
  };
  const checked = validateImport(state, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true);
  assert.equal(checked.state.activityTitles['strength:1:mon'].title, 'Renamed');
  assert.equal(checked.state.activityTitles.bad, undefined);
  assert.ok(checked.dropped.some((entry) => entry.kind === 'activity title'));
});

test('backup merge keeps the local custom title and fills missing imported names', () => {
  const local = fixture();
  const imported = fixture();
  local.activityTitles = { [strengthActivityKey('1', 'mon', null)]: { title: 'Local Name', updatedAt: 10 } };
  imported.activityTitles = {
    [strengthActivityKey('1', 'mon', null)]: { title: 'Imported Name', updatedAt: 20 },
    [runActivityKey('1', 'mon', 'run_a', 0)]: { title: 'Imported Run Name', updatedAt: 20 },
  };
  const { state } = mergeStates(local, imported);
  assert.equal(state.activityTitles[strengthActivityKey('1', 'mon', null)].title, 'Local Name');
  assert.equal(state.activityTitles[runActivityKey('1', 'mon', 'run_a', 0)].title, 'Imported Run Name');
  const rows = buildActivityHistory(state);
  assert.equal(rows.find((row) => row.kind === 'strength').title, 'Local Name');
  assert.equal(rows.find((row) => row.sessionId === 'run_a').title, 'Imported Run Name');
});

test('activity keys remain stable for unknown session ids and encode archived week keys', () => {
  assert.equal(strengthActivityKey('arch:old:2', 'tue', null), 'strength:arch%3Aold%3A2:tue');
  assert.equal(runActivityKey('arch:fit:fit_abcd', 'mon', null, 0), 'run:arch%3Afit%3Afit_abcd:mon:0');
  assert.equal(activityRecordKey('fit_deadbeefdeadbeef'), 'activity:fit_deadbeefdeadbeef');
  const state = fixture();
  state.weeks['arch:fit:fit_deadbeefdeadbeef'] = {
    recordingId: 'fit_deadbeefdeadbeef', localDate: '2026-01-02',
    dates: { fri: '2026-01-02' }, runs: {}, runSessions: {}, lifts: {}, gymStats: {},
    sessionTitle: 'Imported Ride',
  };
  state.activityRecordings = { fit_deadbeefdeadbeef: {
    id: 'fit_deadbeefdeadbeef', activityType: 'cycling', activityClass: 'activity',
    localDate: '2026-01-02', startTs: 1767312000000, attachedWeekKey: 'arch:fit:fit_deadbeefdeadbeef', attachedDay: 'fri', attachmentKind: 'standalone',
  } };
  setActivityTitle(state, 'activity:fit_deadbeefdeadbeef', 'Commute ride');
  const row = buildActivityHistory(state).find((entry) => entry.recordingId === 'fit_deadbeefdeadbeef');
  assert.equal(row.id, 'activity:fit_deadbeefdeadbeef');
  assert.equal(row.title, 'Commute ride');
  assert.equal(getCustomActivityTitle(state, strengthActivityKey('1', 'mon', 'str_1')), '');
});
