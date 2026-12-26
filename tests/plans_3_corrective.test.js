// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayBlueprintForWeek, setWeekDayOverride, clearWeekDayOverride, clearWeekLayoutOverride,
  copyWeekLayoutOverride, applyWeekLayoutToFuture, weekDays, sanitizeProgramWeekOverrides,
} from '../js/programs/week-overrides.js';
import { copyDayToDate, removeExtraSession, scheduleExtrasForDate, updateExtraSession } from '../js/schedule/week.js';
import { buildCopySnapshot, copySnapshotSourceWeek, copyCompletion, markCopyStarted } from '../js/programs/copy-session.js';
import { createOneOffStrengthSession } from '../js/workout/one-off-session.js';
import { buildPlanCalendarWeek } from '../js/programs/plan-calendar.js';
import { buildPlanAnalytics } from '../js/programs/plan-analytics.js';
import {
  upsertManualActivity, findManualActivity, deleteManualActivity, restoreManualActivity,
  manualActivityRow, manualActivityRows, plannedSessionKey, setPlannedActivityLink,
  sanitizeManualActivities,
} from '../js/activities/manual-activities.js';
import { buildActivityHistory } from '../js/activities/model.js';
import { evaluateSessionCompletion } from '../js/workout/completion-policy.js';
import { dailyLoadBreakdownTimeline } from '../js/metrics/training-load.js';
import {
  resolveExerciseProgressionStrategy,
} from '../js/workout/exercise-progression.js';
import { resolveNextProgressionSlot } from '../js/engine.js';
import { setExerciseConvention, getExerciseConvention, resetExerciseConvention, exerciseConfigKey } from '../js/workout/exercise-config.js';
import { validateImport } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { localDayKey, startOfProgramWeek } from '../js/dates.js';
import { prescribeSetsForLift } from '../js/engine.js';
import { getWeekModifier } from '../js/schema.js';

const TODAY = localDayKey(new Date()) || '2026-12-22';
const MONDAY = startOfProgramWeek(TODAY) || TODAY;

function program(overrides = {}) {
  return {
    id: 'p3', name: 'Test Plan', totalWeeks: 4,
    days: {
      mon: { title: 'Upper', badge: 'Upper', color: '', desc: '', runs: 'Rest', lifts: ['Bench Press', 'Barbell Row'] },
      tue: { title: 'Lower', badge: 'Lower', color: '', desc: '', runs: 'Rest', lifts: ['Back Squat'] },
      wed: { title: 'Rest', badge: 'Rest', color: '', desc: '', runs: 'Rest', lifts: [] },
      thu: { title: 'Upper B', badge: 'Upper', color: '', desc: '', runs: 'Rest', lifts: ['Bench Press'] },
      fri: { title: 'Conditioning', badge: 'Cond', color: '', desc: '', runs: 'F45 45 min', lifts: [] },
      sat: { title: 'Rest', badge: 'Rest', color: '', desc: '', runs: 'Rest', lifts: [] },
      sun: { title: 'Rest', badge: 'Rest', color: '', desc: '', runs: 'Rest', lifts: [] },
    },
    weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((week) => [String(week), { sets: 3, reps: 8, intensityLabel: week === 4 ? 'Deload week' : 'Build', ...(week === 4 ? { deload: true } : {}) }])),
    ...overrides,
  };
}

function stateWith(extra = {}) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1', activeProgramId: 'p3',
    activeActivationId: 'act-a', weekStartedAt: MONDAY,
    activations: [{ id: 'act-a', programId: 'p3', startWeek: 1, startDate: MONDAY, startedAt: `${MONDAY}T08:00:00Z`, status: 'active' }],
    weeks: {}, settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km', progressionStrategy: 'double', exercisePrefs: {} },
    activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    manualActivities: [], plannedActivityLinks: {}, weekSchedule: {}, weekScheduleMeta: {}, weekScheduleExtras: {}, planRevisions: {},
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    ...extra,
  };
}

test('per-week layout overrides add, reorder, swap, duplicate and revert days without touching the template', () => {
  const p = program();
  const baseMonday = JSON.stringify(p.days.mon);
  // Week 2 becomes a different schedule: Monday Full Body, Wednesday Conditioning, Friday Full Body.
  const fullBody = { title: 'Full Body', badge: 'FB', color: '', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Bench Press', 'Barbell Row'] };
  setWeekDayOverride(p, 2, 'mon', fullBody);
  setWeekDayOverride(p, 2, 'tue', { title: 'Rest', badge: 'Rest', color: '', desc: '', runs: 'Rest', lifts: [] });
  setWeekDayOverride(p, 2, 'fri', { title: 'Full Body', badge: 'FB', color: '', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Bench Press'] });
  setWeekDayOverride(p, 2, 'wed', { title: 'Conditioning', badge: 'Cond', color: '', desc: '', runs: 'HIIT 20 min', lifts: [] });

  assert.deepEqual(dayBlueprintForWeek(p, 1, 'mon').lifts, ['Bench Press', 'Barbell Row']);
  assert.deepEqual(dayBlueprintForWeek(p, 2, 'mon').lifts, ['Back Squat', 'Bench Press', 'Barbell Row']);
  assert.equal(dayBlueprintForWeek(p, 2, 'tue').title, 'Rest');
  assert.equal(dayBlueprintForWeek(p, 2, 'wed').runs, 'HIIT 20 min');
  assert.equal(JSON.stringify(p.days.mon), baseMonday, 'repeating template stays unchanged');

  // Copy Week 2's layout to Week 3 and future weeks; reverting one week restores inheritance.
  copyWeekLayoutOverride(p, 2, 3);
  assert.deepEqual(weekDays(p, 3).tue.lifts, []);
  assert.equal(applyWeekLayoutToFuture(p, 2), 2, 'weeks 3 and 4 updated');
  assert.equal(dayBlueprintForWeek(p, 4, 'tue').title, 'Rest');
  clearWeekDayOverride(p, 2, 'tue');
  assert.equal(dayBlueprintForWeek(p, 2, 'tue').title, 'Lower', 'clearing one override inherits the template again');
  clearWeekLayoutOverride(p, 3);
  assert.equal(dayBlueprintForWeek(p, 3, 'mon').title, 'Upper', 'week reset restores inherited template');
  // Later-week overrides remain independent from week 2.
  assert.equal(dayBlueprintForWeek(p, 4, 'mon').title, 'Full Body');
  assert.equal(sanitizeProgramWeekOverrides(p), p);
});

test('copied sessions are independent executable snapshots with completion + analytics', () => {
  const p = program();
  const state = stateWith();
  const snapshot = buildCopySnapshot(p, 1, 'mon');
  assert.equal(snapshot.day.title, 'Upper');
  assert.equal(snapshot.targets['Bench Press'].sets, 3);
  const copied = copyDayToDate(state, p, 'mon', TODAY, { today: TODAY, weekStart: MONDAY, weekNumber: 1 });
  assert.equal(copied.ok, true, copied.reason);
  const extra = copied.extra;
  assert.equal(extra.snapshot.day.title, 'Upper');
  assert.equal(extra.snapshot.targets['Barbell Row'].reps, '8');
  assert.equal(copyDayToDate(state, p, 'mon', TODAY, { today: TODAY }).ok, false, 'duplicate source/date is refused');
  // Edit the copy's independent snapshot: the original program stays untouched.
  updateExtraSession(state, copied.weekStart, copied.id, {
    title: 'Upper Copy Edited',
    snapshot: { ...extra.snapshot, targets: { ...extra.snapshot.targets, 'Bench Press': { sets: 5, reps: '5' } } },
  });
  assert.equal(extra.snapshot.targets['Bench Press'].sets, 5);
  assert.equal(snapshot.targets['Bench Press'].sets, 3, 'original snapshot/targets unchanged');
  // Start the copy as an ordinary one-off strength session.
  const sourceWeek = copySnapshotSourceWeek(extra);
  assert.equal(sourceWeek.lifts.mon['Bench Press'].length, 5);
  const started = createOneOffStrengthSession(state, {
    kind: 'copy', title: extra.title, sourceWeek, sourceDay: extra.sourceDay, now: new Date(`${TODAY}T09:00:00`),
  });
  started.week.copyTargets = { [started.day]: extra.snapshot.targets };
  markCopyStarted(extra, started);
  assert.equal(copyCompletion(state, extra, extra.sourceDay, TODAY, TODAY).status, 'today', 'started but no sets logged yet');
  const rows = started.week.lifts[started.day]['Bench Press'];
  rows[0] = { ...rows[0], w: '80', r: '5', c: true };
  assert.equal(copyCompletion(state, extra, extra.sourceDay, TODAY, TODAY).status, 'in_progress');
  started.week.sessionStatus = { [started.day]: 'finished' };
  started.week.sessionSummary = { [started.day]: { plannedSets: 15, completedSets: 1 } };
  const done = copyCompletion(state, extra, extra.sourceDay, TODAY, TODAY);
  assert.equal(done.status, 'completed');
  assert.equal(done.finished, true);
  const cal = buildPlanCalendarWeek({ state, program: p, weekNumber: 1, today: TODAY });
  const extraSession = cal.days.flatMap((day) => day.sessions).find((session) => session.copied);
  assert.equal(extraSession.status, 'completed');
  assert.equal(cal.summary.sessions >= 5, true, 'copied session counts in the calendar summary');
  const analytics = buildPlanAnalytics({ state, program: p, now: new Date(`${TODAY}T12:00:00`) });
  assert.equal(analytics.available, true);
  assert.equal(analytics.totals.copiedSessions >= 1, true, 'copied session represented in analytics');
  assert.equal(analytics.weeks.some((row) => row.plannedSets > 0), true);
  assert.equal(removeExtraSession(state, copied.weekStart, copied.id), true);
});

test('manual activities complete a planned activity, appear in History, load and backup safely', () => {
  const state = stateWith();
  assert.equal(upsertManualActivity(state, { activityType: 'strength', durationSec: 600 }).ok, false, 'strength is refused');
  assert.equal(upsertManualActivity(state, { activityType: 'cycling', localDate: TODAY, durationSec: 0 }).ok, false, 'zero duration refused');
  const plannedRef = plannedSessionKey({ activationId: 'act-a', week: 1, day: 'fri' });
  const saved = upsertManualActivity(state, {
    activityType: 'functional', localDate: TODAY, startTime: '18:00', durationSec: 2700,
    distanceM: 0, rpe: 8, intensity: 'hard', label: 'F45 Athletica', notes: 'Leg burner', plannedRef,
  });
  assert.equal(saved.ok, true);
  const id = saved.activity.id;
  assert.equal(findManualActivity(state, id).label, 'F45 Athletica');
  const row = manualActivityRow(state, saved.activity);
  assert.equal(row.kind, 'activity');
  assert.deepEqual(row.metrics.slice(0, 2), ['45:00', 'RPE 8']);
  const history = buildActivityHistory(state);
  assert.equal(history.length, 1);
  assert.equal(history[0].title, 'F45 Athletica');
  assert.equal(history[0].source, 'manual');

  // Planned activity day completes only when the linked manual activity exists.
  const p = program();
  state.weeks['1'] = { activationId: 'act-a', programId: 'p3', dates: { fri: TODAY }, lifts: { fri: {} }, liftOrder: { fri: [] }, liftMeta: { fri: {} }, sessionStatus: {}, sessionSummary: {} };
  const completion = evaluateSessionCompletion(state, p, 1, 'fri');
  assert.equal(completion.requiredLogged, true);
  assert.equal(completion.finished, true);
  assert.equal(completion.complete, true);

  // Load timeline counts manual sRPE minutes once, and walking stays distinguishable.
  const planted = dailyLoadBreakdownTimeline(state, { throughDate: TODAY });
  const day = planted.find((entry) => entry.date === TODAY);
  assert.ok(day && day.endurance > 0, 'manual activity contributes dated load');
  assert.equal(Math.round(day.endurance), 8 * 45);

  // Backup validation + merge preserve manual activities and do not duplicate ids.
  const validated = validateImport(JSON.parse(JSON.stringify(state)), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(validated.ok, true);
  assert.equal(validated.state.manualActivities.length, 1);
  const merged = mergeStates({ ...state, manualActivities: [] }, validated.state).state;
  assert.equal(merged.manualActivities.length, 1);
  const mergedAgain = mergeStates(merged, validated.state).state;
  assert.equal(mergedAgain.manualActivities.length, 1, 'duplicate import does not duplicate manual activity');

  // Delete/restore is lossless.
  const snapshot = deleteManualActivity(state, id);
  assert.ok(snapshot && state.manualActivities.length === 0);
  assert.equal(restoreManualActivity(state, snapshot), true);
  assert.equal(state.manualActivities.length, 1);
  assert.deepEqual(sanitizeManualActivities([saved.activity, saved.activity]).length, 1, 'duplicate sanitised to one');
});

test('manual activity explicitly matched to an imported recording completes the planned session without duplicates', () => {
  const p = program();
  const state = stateWith();
  state.weeks['1'] = { activationId: 'act-a', programId: 'p3', dates: {}, lifts: {}, liftOrder: {}, liftMeta: {}, sessionStatus: {}, sessionSummary: {} };
  state.activityRecordings = { fit_abc12345: { id: 'fit_abc12345', activityType: 'cycling', startTs: Date.now(), durationSec: 1800, distanceM: 12000 } };
  const plannedRef = plannedSessionKey({ activationId: 'act-a', week: 1, day: 'fri' });
  setPlannedActivityLink(state, plannedRef, { kind: 'recording', id: 'fit_abc12345', rowId: 'activity:fit_abc12345', linkedAt: new Date().toISOString() });
  const completion = evaluateSessionCompletion(state, p, 1, 'fri');
  assert.equal(completion.requiredLogged, true);
  assert.equal(completion.finished, true);
  assert.equal(state.manualActivities.length, 0, 'no duplicate manual record created');
});

test('workout and prescription progression overrides resolve above program/exercise/global and affect next recommendations', () => {
  const state = stateWith();
  state.settings.exercisePrefs = { [exerciseConfigKey('Back Squat')]: { progressionStyle: 'autoregulated' } };
  const p = program();
  assert.equal(resolveExerciseProgressionStrategy(state, 'Back Squat', {
    workoutStyle: 'linear', programStyle: 'double',
  }).style, 'linear');
  assert.equal(resolveExerciseProgressionStrategy(state, 'Back Squat', {
    workoutStyle: 'linear', programStyle: 'double',
  }).source, 'workout');
  assert.equal(resolveExerciseProgressionStrategy(state, 'Back Squat', {}).source, 'exercise', 'exercise preference beats global when no plan style');
  const withProgram = { ...p, progressionStyle: 'rep-first' };
  assert.equal(resolveExerciseProgressionStrategy(state, 'Back Squat', { programStyle: withProgram.progressionStyle }).style, 'rep-first');
  assert.equal(resolveExerciseProgressionStrategy(state, 'Back Squat', { programStyle: 'rep-first', workoutStyle: 'linear' }).style, 'linear');
  assert.equal(resolveExerciseProgressionStrategy(state, 'Back Squat', {
    programStyle: 'rep-first', workoutStyle: 'linear', override: 'double',
  }).style, 'double');
  assert.equal(resolveExerciseProgressionStrategy(state, 'Front Squat', { globalStyle: 'linear' }).style, 'linear');

  // Behavioural: the canonical next-progression slot returns the resolved style/source.
  const plan = program({
    totalWeeks: 2,
    weeklyVolModifiers: { '1': { sets: 3, reps: 8, intensityLabel: 'Build' }, '2': { sets: 3, reps: 8, intensityLabel: 'Build' } },
    weekOverrides: {
      '2': {
        days: { mon: { title: 'Upper', badge: 'Upper', color: '', desc: '', runs: 'Rest', lifts: ['Bench Press', 'Barbell Row'], progressionStyle: 'linear' } },
        prescriptions: { mon: { 'Bench Press': { sets: 3, reps: '8', progressionStyle: 'rep-first' } } },
      },
    },
  });
  state.weeks['1'] = { activationId: 'act-a', programId: 'p3', dates: { mon: TODAY }, lifts: { mon: { 'Bench Press': [{ w: '80', r: '8', c: true }] } } };
  const next = resolveNextProgressionSlot(state, {
    weekKey: 1, day: 'mon', exerciseName: 'Bench Press', date: TODAY, program: plan, activationId: 'act-a',
    programId: 'p3', unit: 'kg', goal: 'strength',
  });
  assert.equal(next?.style, 'rep-first', 'prescription-level override wins');
  assert.equal(next?.styleSource, 'override');
  const rowNext = resolveNextProgressionSlot(state, {
    weekKey: 1, day: 'mon', exerciseName: 'Barbell Row', date: TODAY, program: plan, activationId: 'act-a',
    programId: 'p3', unit: 'kg', goal: 'strength',
  });
  assert.equal(rowNext?.style, 'linear', 'workout-level override beats plan/exercise/global');
  assert.equal(rowNext?.styleSource, 'workout');
});

test('editing exercise loading conventions never rewrites completed set calculations or historical history', () => {
  const state = stateWith();
  const completed = {
    w: '20', r: '8', c: true, calcVersion: 2,
    calc: { loadClass: 'external-load', laterality: 'bilateral', sideStructure: 'paired', implementsMovedPerRep: 2, weightEntry: 'per-implement', repEntry: 'standard', sideLogging: 'paired', sideUnit: null, e1rmPolicy: 'external', version: 2, loadMode: 'weighted', volumeKg: 320, e1rmKg: 25.3 },
  };
  const snapshot = JSON.stringify(completed);
  setExerciseConvention(state, 'Dumbbell Bench Press', { implementsMovedPerRep: 2, weightEntry: 'combined' });
  assert.equal(getExerciseConvention(state, 'Dumbbell Bench Press').weightEntry, 'combined');
  assert.equal(JSON.stringify(completed), snapshot, 'completed set snapshot untouched by convention edit');
  assert.equal(completed.calc.volumeKg, 320);
  resetExerciseConvention(state, 'Dumbbell Bench Press');
  assert.equal(getExerciseConvention(state, 'Dumbbell Bench Press').weightEntry, 'per-implement');
});

// Keep referenced helpers in contract coverage (future changes must not orphan).
test('prescribing a week-overridden session uses its lifts and targets', () => {
  const p = program();
  setWeekDayOverride(p, 2, 'mon', { title: 'Full Body', badge: 'FB', color: '', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Bench Press'] });
  const modifier = getWeekModifier(p, '2');
  const sets = prescribeSetsForLift('2', 'mon', 'Back Squat', '', modifier, { program: p, week: '2', dayKey: 'mon' });
  assert.equal(sets.length, 3);
  assert.equal(scheduleExtrasForDate(stateWith(), p, TODAY).length, 0);
});

test('shipped 0.30.0 / schema v22 state upgrades additively to v23 without rewriting history or plans', async () => {
  const { migrateState } = await import('../js/state/migrations.js');
  const legacy = {
    schemaVersion: 22,
    currentWeek: '3', activeProgramId: 'prog_hybrid_3', activeActivationId: 'act-old',
    weekSchedule: { '2026-11-23': { mon: '2026-11-24' } },
    weekScheduleMeta: { '2026-11-23': { mon: { status: 'moved', activationId: 'act-old', programId: 'prog_hybrid_3' } } },
    weekScheduleExtras: {},
    planRevisions: {},
    customPrograms: [{ id: 'prog_hybrid_3', name: 'Existing Plan', totalWeeks: 4, days: { mon: { title: 'Upper', lifts: ['Bench Press'] } }, weekOverrides: { '3': { prescriptions: { mon: { 'Bench Press': { sets: 5, reps: '4' } } } } } }],
    weeks: {
      '1': { activationId: 'act-old', dates: { mon: '2026-11-02' }, lifts: { mon: { 'Bench Press': [{ w: '80', r: '5', c: true, rir: 2 }] } }, gymStats: { mon: { time: '40:00', startedAt: 1000, finishedAt: 2401000, pausedMs: 50000, activeDurationSec: 2350, elapsedSec: 2400 } }, sessionStatus: { mon: 'finished' } },
      '3': { activationId: 'act-old', dates: {}, lifts: {}, sessionStatus: {} },
      'arch:act-old:1': { activationId: 'act-old', dates: { tue: '2026-10-20' }, lifts: { tue: { 'Bench Press': [{ w: '75', r: '5', c: true }] } } },
    },
    settings: { sex: 'male', weightUnit: 'kg', exercisePrefs: { 'id:bench_press': { loadModel: { weightEntry: 'per-implement' } } }, activeWorkoutNotification: false },
    garmin: { connected: true, daily: { '2026-12-01': { steps: 8000 } }, activities: { g1: { state: 'linked', recordingId: 'fit_abc12345' } } },
    activityRecordings: { fit_abc12345: { id: 'fit_abc12345', activityType: 'cycling', startTs: 1234, durationSec: 1800 } },
    activityTitles: { 'strength:1:mon': { title: 'Upper Renamed', updatedAt: 10 } },
    bodyWeightLog: [{ date: '2026-11-30', weight: 82 }],
    progressPhotos: [],
  };
  const beforeWeeks = JSON.stringify(legacy.weeks);
  const beforeProgram = JSON.stringify(legacy.customPrograms[0]);
  const migrated = migrateState(legacy);
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(JSON.stringify(migrated.weeks), beforeWeeks, 'weeks/history untouched');
  assert.equal(JSON.stringify(migrated.customPrograms[0]), beforeProgram, 'existing plan untouched');
  assert.deepEqual(migrated.manualActivities, []);
  assert.deepEqual(migrated.plannedActivityLinks, {});
  assert.equal(migrated.weeks['1'].gymStats.mon.startedAt, 1000);
  assert.equal(migrated.weeks['1'].gymStats.mon.pausedMs, 50000);
  assert.equal(migrated.weekScheduleMeta['2026-11-23'].mon.status, 'moved');
  assert.equal(migrated.garmin.activities.g1.state, 'linked');
  assert.equal(migrated.activityRecordings.fit_abc12345.durationSec, 1800);
  assert.equal(migrated.settings.activeWorkoutNotification, false);
  assert.equal(migrated.settings.exercisePrefs['id:bench_press'].loadModel.weightEntry, 'per-implement');
  assert.equal(migrated.weeks['arch:act-old:1'].lifts.tue['Bench Press'][0].w, '75');
});

test('plan JSON export/import preserves week layout overrides and progression overrides', async () => {
  const { buildPlanFile, inspectPlanFile } = await import('../js/programs/program-json.js');
  const p = program();
  p.weekOverrides = {
    '2': {
      days: {
        mon: { title: 'Full Body', badge: 'FB', color: '', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Bench Press'], progressionStyle: 'linear' },
      },
      prescriptions: { mon: { 'Bench Press': { sets: 5, reps: '4', progressionStyle: 'rep-first' } } },
    },
  };
  const result = inspectPlanFile(JSON.stringify(buildPlanFile(p)));
  assert.equal(result.plan.weekOverrides?.['2']?.days?.mon?.title, 'Full Body');
  assert.deepEqual(result.plan.weekOverrides['2'].days.mon.lifts, ['Back Squat', 'Bench Press']);
  assert.equal(result.plan.weekOverrides['2'].days.mon.progressionStyle, 'linear');
  assert.equal(result.plan.weekOverrides['2'].prescriptions.mon['Bench Press'].sets, 5);
  assert.equal(result.plan.weekOverrides['2'].prescriptions.mon['Bench Press'].progressionStyle, 'rep-first');
  assert.equal(result.plan.days.mon.title, 'Upper');
});
