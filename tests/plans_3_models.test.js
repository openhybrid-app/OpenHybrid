// @ts-check
// Plans 3.0 pure contracts: calendar scheduling, active overview, analytics,
// week-specific prescriptions/precedence, deload integrity, hybrid day data,
// program JSON round-trip and plan revision/start-date/state safety.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: (k) => { delete mem[k]; },
  };
}

import { addDaysISO } from '../js/dates.js';
import {
  applyMove, moveOptions, scheduledDayForDate, scheduledDateFor, scheduleEntryForDay,
  skipDay, unskipDay, postponeDay, copyDayToDate, removeExtraSession,
  scheduleExtrasForDate, weekMoves, pruneStaleScheduleEntries,
} from '../js/schedule/week.js';
import { buildPlanCalendarWeek } from '../js/programs/plan-calendar.js';
import { buildPlanAnalytics } from '../js/programs/plan-analytics.js';
import { buildPlansHomeOverview, describeActiveEditImpact } from '../js/programs/plans-overview.js';
import { setLiftTarget, clearLiftTarget, targetFor, weekTargetFor, effectiveTargetFor, duplicateWeekSetup } from '../js/programs/editor/prescriptions.js';
import { explainLiftPrescription } from '../js/programs/prescription-source.js';
import { liftTarget } from '../js/engine.js';
import { markWeekDeload, isDeloadWeek, setWeekField, previewCopyForward, applyCopyForward } from '../js/programs/progression.js';
import { resolveProgramPhase } from '../js/programs/phase.js';
import { normalizeDayActivity, formatDayActivity } from '../js/programs/hybrid-plan.js';
import { inspectPlanFile, buildPlanFile } from '../js/programs/program-json.js';
import { normalizeDayActivity as normalizeActivity } from '../js/programs/hybrid-plan.js';
import { validateImport } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { CURRENT_SCHEMA_VERSION, migrateState } from '../js/state/migrations.js';
import { wrapExport } from '../js/state/route-portability.js';
import { setAppState, appState, captureProgramRevision, listProgramRevisions, restoreProgramRevision, reconcileActiveProgramEdits, setActiveProgramStartDate, getProgramById } from '../js/state.js';
import { activationStartDate, programWeekStartISO, programWeekDates } from '../js/programs/plan-dates.js';

// Real-world acceptance fixture: Mon Upper A, Tue Lower A, Wed conditioning/F45,
// Thu Upper B, Fri Lower B, Sat/Sun motocross/enduro + rest recovery.
const TODAY = '2026-11-30'; // Monday
const WEEK1 = '2026-11-30';
const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { title: 'Rest', badge: 'Rest', color: '', desc: '', runs: 'Rest', lifts: [] }]));
days.mon = { title: 'Upper A', badge: 'Strength', color: '', desc: '', runs: 'Rest', lifts: ['Bench Press', 'Pull-Up', 'Incline Dumbbell Press', 'Barbell Row', 'Lateral Raise'] };
days.tue = { title: 'Lower A', badge: 'Strength', color: '', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Dumbbell Bulgarian Split Squat', 'Standing Calf Raise', 'Hanging Leg Raise'] };
days.wed = { title: 'Conditioning · F45', badge: 'Conditioning', color: '', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'conditioning', label: 'F45 circuit', durationMin: 45, intensity: 'hard', effortRpeMin: 7, effortRpeMax: 8 } };
days.thu = { title: 'Upper B', badge: 'Hypertrophy', color: '', desc: '', runs: 'Rest', lifts: ['Pull-Up', 'Seated Cable Row', 'Overhead Press', 'Incline Dumbbell Press', 'Hammer Curl', 'Triceps Pushdown'] };
days.fri = { title: 'Lower B', badge: 'Strength', color: '', desc: '', runs: 'Rest', lifts: ['Romanian Deadlift', 'Leg Curl', 'Hip Thrust', 'Standing Calf Raise'] };
days.sat = { title: 'Motocross / enduro', badge: 'Ride', color: '', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'motocross', label: 'Enduro ride', durationMin: 150, intensity: 'moderate', effortRpeMin: 5, effortRpeMax: 7 } };
days.sun = { title: 'Recovery', badge: 'Recovery', color: '', desc: '', runs: 'Rest', lifts: [], activity: { modality: 'recovery', label: 'Walk + mobility', durationMin: 30, intensity: 'easy' } };
const PROGRAM = {
  id: 'prog_hybrid_3',
  name: 'Hybrid Strength + Moto',
  totalWeeks: 4,
  days,
  progressionStyle: 'double',
  prescriptions: {
    mon: {
      'Bench Press': { sets: 4, reps: '5', restSec: 150, targetRirMin: 1, targetRirMax: 2 },
      'Pull-Up': { sets: 3, reps: '6-8', restSec: 90 },
    },
    tue: { 'Back Squat': { sets: 4, reps: '6', restSec: 180 } },
    thu: { 'Pull-Up': { sets: 4, reps: '8-10', restSec: 90 } },
    fri: { 'Romanian Deadlift': { sets: 3, reps: '8-10', restSec: 150 } },
  },
  weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((w) => [String(w), {
    sets: 3, reps: '8-10', intensityLabel: w === 4 ? 'Deload week' : (w < 3 ? 'Build' : 'Intensify'),
    ...(w === 4 ? { deload: true } : {}),
  }])),
};
const cloneProgram = () => JSON.parse(JSON.stringify(PROGRAM));
function makeState(overrides = {}) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    currentWeek: '1',
    activeProgramId: PROGRAM.id,
    activeActivationId: 'act_1',
    weekStartedAt: WEEK1,
    activations: [{ id: 'act_1', programId: PROGRAM.id, startWeek: 1, status: 'active', startedAt: `${WEEK1}T08:00:00+11:00`, startDate: WEEK1 }],
    customPrograms: [JSON.parse(JSON.stringify(PROGRAM))],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [] },
    settings: { weekStartDay: 'mon', progressionStrategy: 'linear', weightUnit: 'kg' },
    weeks: {
      '1': {
        activationId: 'act_1', programId: PROGRAM.id, weekStart: WEEK1,
        dates: { mon: TODAY, tue: '2026-12-01' },
        lifts: {
          mon: { 'Bench Press': [{ w: '80', r: '5', c: true }, { w: '80', r: '5', c: true }] },
          tue: { 'Back Squat': [{ w: '100', r: '6', c: true }] },
        },
        liftOrder: { mon: ['Bench Press'], tue: ['Back Squat'] },
        liftMeta: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: { mon: { time: '55:00' } }, bodyWeight: {},
        sessionStatus: { mon: 'finished', tue: 'in_progress' },
      },
    },
    weekSchedule: {}, weekScheduleMeta: {}, weekScheduleExtras: {}, planRevisions: {},
    ...overrides,
  };
}

test('schedule moves are stamped per activation and stale overrides are ignored', () => {
  const s = makeState();
  const prog = cloneProgram();
  const first = applyMove(s, prog, 'thu', '2026-12-06', { today: TODAY });
  assert.equal(first.ok, true, first.reason);
  assert.equal(scheduledDateFor(s, WEEK1, 'thu'), '2026-12-06');
  assert.equal(s.weekScheduleMeta[WEEK1].thu.activationId, 'act_1');
  assert.equal(s.weekScheduleMeta[WEEK1].thu.programId, PROGRAM.id);
  // A new activation (restart/switch) ignores the old move.
  s.activeActivationId = 'act_2';
  assert.equal(weekMoves(s, WEEK1).thu, undefined);
  assert.equal(scheduledDateFor(s, WEEK1, 'thu'), '2026-12-03');
  assert.equal(scheduledDayForDate(s, prog, '2026-12-06'), null);
  const pruned = pruneStaleScheduleEntries(s);
  assert.equal(pruned.removed, 1);
  assert.equal(s.weekSchedule[WEEK1], undefined);
});

test('calendar allows future-week moves, skip, postpone and copy extras', () => {
  const s = makeState();
  const prog = cloneProgram();
  // Future week move within that week.
  const futureWeek = '2026-12-07';
  const opts = moveOptions(s, prog, 'mon', { today: TODAY, weekStart: futureWeek, allowFuture: true });
  assert.equal(opts.find((o) => o.date === '2026-12-08').disabled, 'Already has a session');
  assert.equal(opts.find((o) => o.date === '2026-12-13').disabled, null);
  const moved = applyMove(s, prog, 'mon', '2026-12-13', { today: TODAY, weekStart: futureWeek, allowFuture: true });
  assert.equal(moved.ok, true, moved.reason);
  assert.equal(scheduledDateFor(s, futureWeek, 'mon'), '2026-12-13');

  // Skip current-week Thursday; it stops being due and can be restored.
  const skipped = skipDay(s, prog, 'thu', { today: TODAY });
  assert.equal(skipped.ok, true, skipped.reason);
  assert.equal(scheduledDayForDate(s, prog, '2026-12-03'), null);
  assert.equal(scheduleEntryForDay(s, prog, WEEK1, 'thu').status, 'skipped');
  assert.equal(unskipDay(s, 'thu', WEEK1, skipped.snapshot), true);
  assert.deepEqual(scheduledDayForDate(s, prog, '2026-12-03'), { day: 'thu', date: '2026-12-03', moved: false });

  // Postpone finds the next free date (Saturday is motocross, Sunday recovery,
  // next Monday is occupied -> next free Tuesday in week 2).
  const postponed = postponeDay(s, prog, 'thu', { today: TODAY, isDateLogged: () => false });
  assert.equal(postponed.ok, true, postponed.reason);
  assert.ok(postponed.date > '2026-12-03');
  const owner = scheduledDayForDate(s, prog, postponed.date);
  assert.equal(owner?.day, 'thu');
  assert.equal(owner?.postponed, true);

  // Copy a session onto another date as an extra planned session.
  const copied = copyDayToDate(s, prog, 'mon', '2026-12-06', { today: TODAY, weekStart: WEEK1 });
  assert.equal(copied.ok, true, copied.reason);
  assert.equal(scheduleExtrasForDate(s, prog, '2026-12-06').length, 1);
  assert.equal(copyDayToDate(s, prog, 'mon', '2026-12-06', { today: TODAY }).ok, false);
  const cal = buildPlanCalendarWeek({ state: s, program: prog, weekNumber: 1, today: TODAY });
  const sunday = cal.days.find((day) => day.date === '2026-12-06');
  assert.equal(sunday.sessions.some((session) => session.copied), true);
  assert.equal(removeExtraSession(s, WEEK1, copied.id), true);
  assert.equal(scheduleExtrasForDate(s, prog, '2026-12-06').length, 0);
});

test('calendar shows completed, missed, skipped, moved and rest states with local dates', () => {
  const s = makeState();
  const prog = cloneProgram();
  skipDay(s, prog, 'fri', { today: TODAY });
  const movedThursday = applyMove(s, prog, 'thu', '2026-12-06', { today: TODAY });
  assert.equal(movedThursday.ok, true, movedThursday.reason);
  const cal = buildPlanCalendarWeek({ state: s, program: prog, weekNumber: 1, today: '2026-12-04' });
  assert.equal(cal.days.length, 7);
  assert.equal(cal.days[0].sessions[0].status, 'completed');
  assert.equal(cal.days[1].sessions[0].status, 'in_progress');
  assert.equal(cal.days[2].sessions[0].status, 'missed'); // Wednesday conditioning missed
  assert.equal(cal.days[3].sessions.length, 0); // Thursday moved away
  assert.equal(cal.days[4].sessions[0].status, 'skipped');
  assert.equal(cal.days[5].sessions[0].status, 'planned'); // Saturday motocross planned
  assert.equal(cal.days[5].sessions[0].activity.modality, 'motocross');
  assert.equal(cal.days[6].sessions[0].status, 'moved'); // moved Thu lands Sunday
  assert.equal(cal.days[6].sessions.length, 1);
  // Sunday's recovery activity is optional rest, not a required session.
  assert.equal(cal.days[6].rest, false);
});

test('analytics reports planned vs completed, sets, muscles, modality and misses from canonical owners', () => {
  const s = makeState();
  const prog = cloneProgram();
  const model = buildPlanAnalytics({ state: s, program: prog, now: '2026-12-04', weekNumber: 1 });
  assert.equal(model.available, true);
  const w1 = model.weeks[0];
  assert.equal(w1.planned, 6); // six training days (3 strength + 2 conditioning + Fri lower)
  assert.equal(w1.finished, 1);
  assert.equal(w1.missed, 2); // Wednesday + Thursday past with no logged activity
  assert.equal(w1.logged, 2); // finished Mon + part-logged Tue
  assert.equal(w1.actualSets, 3);
  assert.ok(w1.plannedSets > 0);
  assert.equal(w1.actualStrengthSessions, 2);
  assert.ok(w1.actualMinutes >= 55);
  assert.equal(model.modality.plannedStrengthSessions, 16);
  assert.equal(model.modality.plannedConditioningSessions, 8);
  assert.ok(model.muscles.rows.some((row) => row.id === 'chest' && row.planned > 0));
  assert.ok(model.muscles.rows.some((row) => row.id === 'chest' && row.actual > 0));
  assert.equal(model.progress.duration.label, 'Week 1 of 4');
  assert.match(model.estimates.label, /estimate/i);
});

test('plans overview exposes phase, dates, weekly progress, upcoming sessions and edit impact', () => {
  const s = makeState();
  const prog = cloneProgram();
  const overview = buildPlansHomeOverview({ state: s, program: prog, now: '2026-12-04' });
  assert.equal(overview.name, 'Hybrid Strength + Moto');
  assert.equal(overview.currentWeek, 1);
  assert.equal(overview.phase.label, 'Build');
  assert.equal(overview.startDate, WEEK1);
  assert.equal(overview.thisWeek.finished, 1);
  assert.equal(overview.thisWeek.missed, 2);
  assert.ok(overview.upcoming.length > 0);
  assert.equal(overview.actions.calendar.action, 'open-plans-calendar');
  const impact = describeActiveEditImpact(s, prog);
  assert.match(impact.summary, /never rewritten|Logged and past/i);
  assert.ok(impact.loggedDays >= 1);
});

test('prescription precedence, week override, extra fields and explanation share one engine', () => {
  const prog = {
    id: 'p', name: 'P', totalWeeks: 4,
    days: { mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest' } },
    progressionStyle: 'double',
    prescriptions: { mon: { 'Bench Press': { sets: 4, reps: '5', restSec: 120, targetRirMin: 1, targetRirMax: 2 } } },
    weeklyVolModifiers: { '1': { sets: 3, reps: '8-10', intensityLabel: 'Build' }, '4': { sets: 2, reps: '8', intensityLabel: 'Deload week', deload: true } },
  };
  setLiftTarget(prog, 'mon', 'Bench Press', {
    sets: 5, reps: '4', tempo: '3-1-2', notes: 'Pause on chest', alternatives: 'Dumbbell Bench Press, Incline Press',
    mode: 'time', sec: 45, loadMode: 'bodyweight', bw: true, groupId: 'A',
  }, { week: 3 });
  assert.ok(weekTargetFor(prog, 3, 'mon', 'Bench Press'));
  assert.equal(effectiveTargetFor(prog, 'mon', 'Bench Press', 3).sets, 5);
  const week3 = liftTarget('', 'Bench Press', prog.weeklyVolModifiers['3'] || { sets: 3, reps: '8' }, { program: prog, week: 3, dayKey: 'mon' });
  assert.equal(week3.sets, 5);
  assert.equal(week3.mode, 'time');
  assert.equal(week3.sec, 45);
  assert.equal(week3.tempo, '3-1-2');
  assert.equal(week3.notes, 'Pause on chest');
  assert.deepEqual(week3.alternatives, ['Dumbbell Bench Press', 'Incline Press']);
  assert.equal(week3.groupId, 'A');
  const explained = explainLiftPrescription({ settings: { progressionStrategy: 'linear' } }, prog, 'mon', 'Bench Press', 3);
  assert.equal(explained.source, 'week-override');
  assert.equal(explained.inherited, false);
  assert.equal(explained.progressionSource, 'programme style');
  assert.match(explained.summary, /Week 3 override/);
  // Deload applies once to the plan-wide target in week 4 (4 -> 2); week 3's
  // override stays week-scoped and does not leak into another week.
  const deload = liftTarget('', 'Bench Press', prog.weeklyVolModifiers['4'], { program: prog, week: 4, dayKey: 'mon' });
  assert.equal(deload.sets, 2);
  // Week 4 falls back to the plan-wide target (4 -> 2 deload), not the week 3 override.
  assert.equal(liftTarget('', 'Bench Press', prog.weeklyVolModifiers['4'], { program: prog, week: 4, dayKey: 'mon' }).reps, '5');
  // Clearing the base target also clears hidden week overrides.
  clearLiftTarget(prog, 'mon', 'Bench Press');
  assert.equal(targetFor(prog, 'mon', 'Bench Press'), null);
  assert.equal(weekTargetFor(prog, 3, 'mon', 'Bench Press'), null);
});

test('deload flag and label agree, week sets are never double-halved, and duplication copies week overrides', () => {
  const prog = {
    id: 'd', name: 'D', totalWeeks: 4,
    days: { mon: { title: 'Upper', lifts: ['Bench Press', 'Row'], runs: 'Rest' } },
    weeklyVolModifiers: { '1': { sets: 8, reps: 5, intensityLabel: 'Build' }, '2': { sets: 8, reps: 5, intensityLabel: 'Build' } },
  };
  markWeekDeload(prog, 2);
  assert.equal(prog.weeklyVolModifiers['2'].sets, 4);
  assert.equal(prog.weeklyVolModifiers['2'].deload, true);
  assert.equal(liftTarget('', 'Row', prog.weeklyVolModifiers['2']).sets, 4, 'stored deload sets applied once');
  const flaggedOnly = { sets: 2, reps: 5, intensityLabel: 'Recovery', deload: true };
  assert.equal(isDeloadWeek(flaggedOnly), true);
  assert.equal(resolveProgramPhase({ weeklyVolModifiers: { '2': flaggedOnly } }, 2).isDeload, true);
  setWeekField(prog, '2', 'intensityLabel', 'Build');
  assert.equal(isDeloadWeek(prog.weeklyVolModifiers['2']), false, 'editing label away clears deload flag');
  setLiftTarget(prog, 'mon', 'Bench Press', { sets: 6, reps: '4', notes: 'Week 2 only' }, { week: 2 });
  duplicateWeekSetup(prog, 2, 3);
  assert.deepEqual(prog.weekOverrides['3'].prescriptions.mon['Bench Press'], prog.weekOverrides['2'].prescriptions.mon['Bench Press']);
  assert.equal(prog.weeklyVolModifiers['3'].sets, prog.weeklyVolModifiers['2'].sets);
  // Copy forward respects deload flag.
  prog.weeklyVolModifiers['4'] = { sets: 3, reps: 8, intensityLabel: 'Other' };
  applyCopyForward(prog, 1);
  assert.equal(previewCopyForward(prog, 1).changedWeeks.length, 0);
});

test('structured hybrid day activity normalizes and round-trips plan JSON with v2 additions', () => {
  const normalized = normalizeDayActivity({ modality: 'hiit', durationMin: 999, distanceKm: 5, intensity: 'hard', effortRpeMin: 9, effortRpeMax: 4, intervals: { reps: 8, workSec: 60, restSec: 30 } });
  assert.equal(normalized.durationMin, 600);
  assert.equal(normalized.effortRpeMin, 4);
  assert.equal(normalized.effortRpeMax, 9);
  assert.match(formatDayActivity({ activity: normalized }), /HIIT \/ circuit · 600 min · 5 km · hard · RPE 4–9/);
  const plan = {
    name: 'Hybrid 3.0', totalWeeks: 4,
    days: { mon: { title: 'Upper A', lifts: ['Bench Press'], runs: 'Rest' }, wed: { title: 'F45', lifts: [], runs: 'Rest', activity: { modality: 'conditioning', label: 'F45', durationMin: 45, intensity: 'hard', effortRpeMin: 7, effortRpeMax: 8 } } },
    prescriptions: { mon: { 'Bench Press': { sets: 4, reps: '5', tempo: '3-1-2', notes: 'Pause', alternatives: ['Dumbbell Bench Press'] } } },
    weekOverrides: { 3: { prescriptions: { mon: { 'Bench Press': { sets: 5, reps: '4' } } } } },
    weeklyVolModifiers: { 4: { sets: 2, reps: 8, intensityLabel: 'Deload week', deload: true } },
  };
  const result = inspectPlanFile(JSON.stringify(buildPlanFile(plan)));
  assert.equal(result.adjustmentCount, 0, JSON.stringify(result.adjustments));
  assert.equal(result.plan.days.wed.activity.modality, 'conditioning');
  assert.equal(result.plan.prescriptions.mon['Bench Press'].tempo, '3-1-2');
  assert.deepEqual(result.plan.prescriptions.mon['Bench Press'].alternatives, ['Dumbbell Bench Press']);
  assert.equal(result.plan.weekOverrides['3'].prescriptions.mon['Bench Press'].sets, 5);
  assert.equal(result.plan.weeklyVolModifiers['4'].deload, true);
  const dirty = inspectPlanFile(JSON.stringify({ plan: { ...plan, days: { ...plan.days, wed: { title: 'F45', lifts: [], runs: 'Rest', activity: { modality: 'teleport', durationMin: 45 } } }, prescriptions: { mon: { 'Bench Press': { sets: 4, reps: '5', tempo: 'fast', alternatives: 'x' } } } } }));
  assert.ok(dirty.adjustments.some((entry) => /activity/.test(entry.path)));
  assert.ok(dirty.adjustments.some((entry) => /tempo/.test(entry.path)));
  assert.equal(dirty.plan.days.wed.activity, undefined);
});

test('backup validation/merge preserves additive scheduling/versioning maps and plans round-trip', () => {
  setAppState(makeState());
  const s = appState;
  const prog = getProgramById(PROGRAM.id);
  skipDay(s, prog, 'thu', { today: TODAY });
  copyDayToDate(s, prog, 'mon', '2026-12-06', { today: TODAY });
  captureProgramRevision(PROGRAM.id, prog, { reason: 'Pre-edit' });
  const exported = JSON.parse(JSON.stringify(s));
  const validated = validateImport(JSON.parse(JSON.stringify(exported)), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(validated.ok, true, validated.ok ? '' : validated.reason);
  assert.ok(validated.state.weekScheduleMeta[WEEK1].thu);
  assert.equal(validated.state.weekScheduleExtras[WEEK1].length, 1);
  assert.equal(validated.state.planRevisions[PROGRAM.id].length, 1);
  const migrated = migrateState(validated.state);
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  const empty = { schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1', activeProgramId: '', activeActivationId: null, settings: {}, weeks: {}, customPrograms: [], programLibrary: {}, weekSchedule: {}, weekScheduleMeta: {}, weekScheduleExtras: {}, planRevisions: {} };
  const merged = mergeStates(empty, migrated);
  assert.equal(merged.state.weekScheduleMeta[WEEK1].thu.status, 'skipped');
  assert.equal(merged.state.weekScheduleExtras[WEEK1].length, 1);
  assert.equal(merged.state.planRevisions[PROGRAM.id].length, 1);
  // Double import is idempotent for the added maps.
  const again = mergeStates(merged.state, migrated);
  assert.equal(again.state.weekScheduleExtras[WEEK1].length, 1);
  assert.equal(again.state.planRevisions[PROGRAM.id].length, 1);
  // Export envelope round-trip.
  const wrapped = wrapExport(merged.state, []);
  assert.equal(wrapped.state.weekScheduleMeta[WEEK1].thu.status, 'skipped');
});

test('plan revisions restore plan content without touching logged training; start date edits only move the anchor', () => {
  const fixture = makeState();
  const original = JSON.parse(JSON.stringify(fixture.customPrograms[0]));
  setAppState(fixture);
  const program = getProgramById(PROGRAM.id);
  const rev = captureProgramRevision(PROGRAM.id, program, { reason: 'Before adding a lift' });
  assert.ok(rev);
  assert.equal(captureProgramRevision(PROGRAM.id, program, { reason: 'duplicate' }), null, 'identical snapshot is not duplicated');
  program.days.mon.lifts.push('Face Pull');
  assert.equal(listProgramRevisions(PROGRAM.id).length, 1);
  const beforeLogged = JSON.stringify(appState.weeks['1'].lifts);
  const restored = restoreProgramRevision(PROGRAM.id, rev.id);
  assert.equal(restored.ok, true);
  assert.deepEqual(getProgramById(PROGRAM.id).days.mon.lifts, original.days.mon.lifts);
  assert.equal(JSON.stringify(appState.weeks['1'].lifts), beforeLogged, 'logged sets are untouched');
  assert.equal(listProgramRevisions(PROGRAM.id).length, 2, 'restore captures the replaced definition for Undo');

  setAppState(makeState());
  const moved = setActiveProgramStartDate('2026-12-07');
  assert.equal(moved.ok, true);
  assert.equal(activationStartDate(appState), '2026-12-07');
  assert.equal(programWeekStartISO(appState, 1), '2026-12-07');
  assert.equal(programWeekDates(appState, 2)[0].date, '2026-12-14');
  assert.equal(appState.weeks['1'].lifts.mon['Bench Press'][0].w, '80', 'logged history dates stay intact');
});

test('reconcileActiveProgramEdits preserves past unstarted days but updates future untouched days', () => {
  const fixture = makeState({ currentWeek: '2', weeks: {
    '1': { activationId: 'act_1', programId: PROGRAM.id, weekStart: '2026-11-23', dates: {}, lifts: {}, liftOrder: {}, sessionStatus: {}, liftMeta: {} },
    '2': { activationId: 'act_1', programId: PROGRAM.id, weekStart: '2026-11-30', dates: {}, lifts: { mon: { 'Bench Press': [{ w: '', r: '', c: false }] } }, liftOrder: { mon: ['Bench Press'] }, sessionStatus: {}, liftMeta: {} },
    // Far-future week (well beyond the pinned working date in any run year).
    '60': { activationId: 'act_1', programId: PROGRAM.id, weekStart: '2027-01-18', dates: {}, lifts: { mon: { 'Bench Press': [{ w: '', r: '', c: false }] } }, liftOrder: { mon: ['Bench Press'] }, sessionStatus: {}, liftMeta: {} },
  } });
  setAppState(fixture);
  const program = getProgramById(PROGRAM.id);
  program.days.thu.lifts.push('Face Pull');
  const result = reconcileActiveProgramEdits(PROGRAM.id);
  assert.ok(result.preservedHistoryDays >= 7, 'week 1 past scaffolding preserved');
  assert.deepEqual(Object.keys(appState.weeks['1'].lifts), [], 'past week scaffolding was not silently rewritten');
  assert.ok(appState.weeks['60'].liftOrder.thu?.includes('Face Pull') || Object.keys(appState.weeks['60'].lifts.thu || {}).includes('Face Pull'),
    'future untouched week picks up the edit');
});
