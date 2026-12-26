// @ts-check
// =============================================================================
// PLAN CALENDAR MODEL (js/programs/plan-calendar.js)
//
// Pure mobile-first week model for the Plans calendar surface. Composes existing
// owners: plan-dates for week anchors, schedule/week for moves/skips/postpones/
// copies, completion-policy for completion, programs/schedule + hybrid-plan for
// session summaries. Never writes state and never invents sessions.
// =============================================================================
import { addDaysISO, localDayKey, startOfProgramWeek } from '../dates.js';
import { activeActivation, programWeekDates, programWeekStartISO, activationStartDate, activationPlanStartDate } from './plan-dates.js';
import {
  scheduleEntryForDay, scheduledDayForDate, scheduleExtrasForDate, movableDay,
  hasPlan, scheduleExtrasForWeek,
} from '../schedule/week.js';
import { evaluateSessionCompletion } from '../workout/completion-policy.js';
import { buildWeekSchedule } from './schedule.js';
import { dayBlueprintForWeek } from './week-overrides.js';
import { copyCompletion, copyHasStrength, copyHasConditioning } from './copy-session.js';
import { manualActivities, plannedActivityLinks, plannedSessionKey } from '../activities/manual-activities.js';
import { classifyPlannedSession } from '../workout/planned-session.js';
import { liftTarget } from '../engine.js';
import { plannedActivityText, normalizeDayActivity } from './hybrid-plan.js';

export const CALENDAR_DAY_LABELS = Object.freeze({
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday',
  fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
});
export const CALENDAR_DAY_SHORT = Object.freeze({
  mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun',
});

const DAY_OFFSET = Object.freeze({ mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 });

function weekNumberForStart(state, program, weekStartISO, activation) {
  const start = localDayKey(weekStartISO);
  if (!start) return null;
  const startWeek = activation
    ? Math.max(1, parseInt(String(activation.startWeek || 1), 10) || 1)
    : Math.max(1, parseInt(String(state?.currentWeek || 1), 10) || 1);
  const startWeekStart = programWeekStartISO(state, startWeek, activation);
  if (!startWeekStart) return null;
  const diffDays = Math.round((Date.parse(`${start}T12:00:00Z`) - Date.parse(`${startWeekStart}T12:00:00Z`)) / 86400000);
  if (!Number.isFinite(diffDays) || diffDays % 7 !== 0) return null;
  return startWeek + diffDays / 7;
}

function sessionSummaryFromBlueprint(program, blueprint, weekNumber) {
  const plan = classifyPlannedSession(blueprint);
  const type = !plan.hasGym && !plan.hasRun ? 'rest'
    : plan.hasGym && plan.hasRun ? 'hybrid'
      : plan.hasGym ? 'strength' : 'conditioning';
  const activity = normalizeDayActivity(blueprint?.activity);
  const lifts = Array.isArray(blueprint?.lifts) ? blueprint.lifts : [];
  let sets = 0;
  const modifier = program?.weeklyVolModifiers?.[String(weekNumber)] || {};
  for (const name of lifts) {
    try {
      const target = liftTarget(blueprint?.desc, name, modifier, { program, week: String(weekNumber), dayKey: '' });
      sets += Math.max(0, Number(target?.sets) || 0);
    } catch (_) { /* fall through to activity text */ }
  }
  return {
    title: String(blueprint?.title || '').trim() || (type === 'rest' ? 'Rest' : 'Training'),
    type,
    hasStrength: !!plan.hasGym,
    hasConditioning: !!plan.hasRun,
    activityText: plannedActivityText(blueprint),
    activity,
    summary: type === 'rest' ? 'Rest day'
      : (lifts.length ? `${lifts.length} exercise${lifts.length === 1 ? '' : 's'} · ${sets} working ${sets === 1 ? 'set' : 'sets'}` : plannedActivityText(blueprint) || 'Training'),
  };
}

function sessionSummary(program, weekNumber, day) {
  const weekRows = buildWeekSchedule(program, weekNumber);
  const row = weekRows.find((item) => item.dayKey === day);
  const blueprint = dayBlueprintForWeek(program, weekNumber, day) || {};
  const plan = classifyPlannedSession(blueprint);
  const type = !plan.hasGym && !plan.hasRun ? 'rest'
    : plan.hasGym && plan.hasRun ? 'hybrid'
      : plan.hasGym ? 'strength' : 'conditioning';
  const activity = normalizeDayActivity(blueprint.activity);
  return {
    title: String(blueprint.title || '').trim() || (type === 'rest' ? 'Rest' : 'Training'),
    type,
    hasStrength: !!plan.hasGym,
    hasConditioning: !!plan.hasRun,
    activityText: plannedActivityText(blueprint),
    activity,
    summary: row?.summary || (type === 'rest' ? 'Rest day' : plannedActivityText(blueprint) || 'Training'),
  };
}

function classifySessionStatus({ entry, completion, date, today }) {
  if (entry.status === 'skipped') return 'skipped';
  if (completion?.finished) return 'completed';
  if (completion?.anyLogged) return 'in_progress';
  if (date && today && date < today) return 'missed';
  if (entry.status === 'postponed') return 'postponed';
  if (entry.moved) return 'moved';
  if (date === today) return 'today';
  return 'planned';
}

/**
 * One program week as seven dated day cells with every planned session.
 * @param {{ state:any, program:any, weekNumber?:number, today?:string, now?:Date }} input
 */
export function buildPlanCalendarWeek({ state, program, weekNumber, today }) {
  if (!state || !program) return null;
  const activation = activeActivation(state);
  const planStartDate = activationPlanStartDate(state, activation);
  const totalWeeks = Math.max(1, parseInt(String(program.totalWeeks || program.durationWeeks || 1), 10) || 1);
  const currentWeek = Math.max(1, parseInt(String(state.currentWeek || 1), 10) || 1);
  const week = Math.min(totalWeeks, Math.max(1, Math.round(Number(weekNumber) || currentWeek)));
  const todayISO = localDayKey(today || new Date()) || '';
  const dates = programWeekDates(state, week, activation);
  if (!dates.some((item) => item.date)) return null;
  const weekStart = dates[0].date || programWeekStartISO(state, week, activation);
  const weekEnd = dates[6].date || addDaysISO(weekStart, 6);
  const weekKey = String(week);
  const weekData = state.weeks?.[weekKey] || {};
  /** @type {any[]} */
  /** @type {any[]} */
  const cells = dates.map(({ day, date }) => ({
    day, label: CALENDAR_DAY_LABELS[day], short: CALENDAR_DAY_SHORT[day], date,
    isToday: !!todayISO && date === todayISO,
    isPast: !!todayISO && date < todayISO,
    sessions: [],
    rest: true,
  }));
  const byDate = new Map(cells.map((cell) => [cell.date, cell]));

  // 1. This program week's own day slots (using this week's layout overrides).
  for (const { day, date } of dates) {
    // Planned days before the activation's real start date are not due and
    // must never appear as missed on a newly activated profile.
    if (planStartDate && date && date < planStartDate) continue;
    const blueprint = dayBlueprintForWeek(program, week, day);
    if (classifyPlannedSession(blueprint).isRest) continue;
    const entry = scheduleEntryForDay(state, program, weekStart, day);
    const completion = entry.status === 'skipped'
      ? null
      : evaluateSessionCompletion(state, program, weekKey, day);
    const summary = sessionSummary(program, week, day);
    const cell = byDate.get(entry.scheduledDate) || byDate.get(date);
    const status = classifySessionStatus({ entry, completion, date: entry.scheduledDate || date, today: todayISO });
    if (!cell) continue;
    const movable = movableDay(state, program, day, weekStart).ok;
    const futureEditable = !!todayISO && date >= todayISO;
    const currentCalendarWeekStart = todayISO ? startOfProgramWeek(todayISO) : null;
    const editableWeek = !currentCalendarWeekStart || weekStart >= currentCalendarWeekStart;
    cell.rest = false;
    const plannedKey = plannedSessionKey({ activationId: state.activeActivationId || '', week, day });
    const linked = plannedActivityLinks(state)[plannedKey] || null;
    const hasManualLink = manualActivities(state).some((activity) => activity?.plannedRef === plannedKey);
    cell.sessions.push({
      id: `plan:${week}:${day}:${entry.scheduledDate}`,
      plannedKey,
      linkedActivity: linked || (hasManualLink ? { kind: 'manual' } : null),
      day, dayKey: day, date: entry.scheduledDate,
      originalDate: entry.originalDate,
      weekNumber: week, weekKey, sourceWeekStart: weekStart,
      title: summary.title, type: summary.type, summary: summary.summary,
      activityText: summary.activityText, activity: summary.activity,
      hasStrength: summary.hasStrength, hasConditioning: summary.hasConditioning,
      status, scheduleStatus: entry.status, moved: entry.moved,
      postponed: entry.status === 'postponed', skipped: entry.status === 'skipped',
      copied: false, extraId: null,
      completion: completion ? {
        anyLogged: completion.anyLogged, requiredLogged: completion.requiredLogged,
        finished: completion.finished, progressLabel: completion.progressLabel,
        plannedSets: completion.planned.sets, actualSets: completion.actual.sets,
      } : null,
      canMove: movable && editableWeek && futureEditable && entry.status !== 'skipped',
      canSkip: movable && editableWeek && futureEditable && entry.status !== 'skipped',
      canPostpone: movable && editableWeek && futureEditable && entry.status !== 'skipped',
      canCopy: true,
      canLogActivity: !!summary.hasConditioning && date <= todayISO && status !== 'skipped' && status !== 'completed',
      canMatchActivity: date <= todayISO && status !== 'skipped',
      canStart: status !== 'skipped' && status !== 'completed' && date === todayISO,
    });
  }

  // 2. Postponed/moved sessions from another calendar week landing in this range.
  for (const sourceWeekStart of Object.keys(state.weekSchedule || {})) {
    if (sourceWeekStart === weekStart) continue;
    const moves = state.weekSchedule?.[sourceWeekStart];
    if (!moves || typeof moves !== 'object') continue;
    for (const day of Object.keys(DAY_OFFSET)) {
      const raw = moves[day];
      const movedDate = typeof raw === 'string' ? localDayKey(raw) : (raw && typeof raw === 'object' ? localDayKey(raw.date) : null);
      if (!movedDate || movedDate < weekStart || movedDate > weekEnd) continue;
      const sourceWeekNumber = weekNumberForStart(state, program, sourceWeekStart, activation);
      if (!sourceWeekNumber || sourceWeekNumber === week || sourceWeekNumber < 1 || sourceWeekNumber > totalWeeks) continue;
      if (classifyPlannedSession(dayBlueprintForWeek(program, sourceWeekNumber, day)).isRest) continue;
      const entry = scheduleEntryForDay(state, program, sourceWeekStart, day);
      if (entry.scheduledDate !== movedDate) continue;
      if (planStartDate && movedDate < planStartDate) continue;
      const cell = byDate.get(movedDate);
      if (!cell) continue;
      const completion = entry.status === 'skipped' ? null
        : evaluateSessionCompletion(state, program, String(sourceWeekNumber), day);
      const summary = sessionSummary(program, sourceWeekNumber, day);
      const status = classifySessionStatus({ entry, completion, date: movedDate, today: todayISO });
      const movable = movableDay(state, program, day, sourceWeekStart).ok;
      cell.rest = false;
      const movedPlannedKey = plannedSessionKey({ activationId: state.activeActivationId || '', week: sourceWeekNumber, day });
      const movedLinked = plannedActivityLinks(state)[movedPlannedKey] || null;
      const movedManual = manualActivities(state).some((activity) => activity?.plannedRef === movedPlannedKey);
      cell.sessions.push({
        id: `plan:${sourceWeekNumber}:${day}:${movedDate}`,
        plannedKey: movedPlannedKey,
        linkedActivity: movedLinked || (movedManual ? { kind: 'manual' } : null),
        day, dayKey: day, date: movedDate, originalDate: entry.originalDate,
        weekNumber: sourceWeekNumber, weekKey: String(sourceWeekNumber), sourceWeekStart,
        title: summary.title, type: summary.type, summary: summary.summary,
        activityText: summary.activityText, activity: summary.activity,
        hasStrength: summary.hasStrength, hasConditioning: summary.hasConditioning,
        status, scheduleStatus: entry.status, moved: true,
        postponed: entry.status === 'postponed', skipped: entry.status === 'skipped',
        copied: false, extraId: null,
        completion: completion ? {
          anyLogged: completion.anyLogged, requiredLogged: completion.requiredLogged,
          finished: completion.finished, progressLabel: completion.progressLabel,
          plannedSets: completion.planned.sets, actualSets: completion.actual.sets,
        } : null,
        canMove: movable && movedDate >= todayISO,
        canSkip: movable && movedDate >= todayISO,
        canPostpone: movable && movedDate >= todayISO,
        canCopy: true,
        canLogActivity: !!summary.hasConditioning && movedDate <= todayISO && status !== 'skipped' && status !== 'completed',
        canMatchActivity: movedDate <= todayISO && status !== 'skipped',
        canStart: status !== 'skipped' && status !== 'completed' && movedDate === todayISO,
      });
    }
  }

  // 3. Copied extra planned sessions on dates in this week. A copy snapshots
  // its own blueprint/targets and can be started, edited, completed, reviewed in
  // History and counted in adherence/analytics as an independent instance.
  for (const cell of cells) {
    for (const extra of scheduleExtrasForDate(state, program, cell.date)) {
      const snapDay = extra.snapshot?.day || null;
      const sourceWeekNumber = Number.isInteger(Number(extra.sourceWeekNumber)) && Number(extra.sourceWeekNumber) > 0
        ? Number(extra.sourceWeekNumber)
        : (weekNumberForStart(state, program, extra.sourceWeekStart || weekStart, activation) || week);
      const summary = snapDay
        ? sessionSummaryFromBlueprint(program, snapDay, sourceWeekNumber)
        : sessionSummary(program, sourceWeekNumber, extra.sourceDay);
      const plannedKey = plannedSessionKey({ extraId: extra.id });
      const completion = copyCompletion(state, extra, extra.sourceDay, cell.date, todayISO);
      const linked = plannedActivityLinks(state)[plannedKey] || null;
      const hasManual = manualActivities(state).some((activity) => activity?.plannedRef === plannedKey);
      const copyStatus = completion.status === 'completed' ? 'completed'
        : completion.status === 'in_progress' ? 'in_progress'
          : cell.date < todayISO ? 'missed'
            : cell.date === todayISO ? 'today' : 'planned';
      cell.rest = false;
      cell.sessions.push({
        id: `extra:${extra.id}`,
        plannedKey,
        linkedActivity: linked || (hasManual ? { kind: 'manual' } : null),
        day: extra.sourceDay, dayKey: extra.sourceDay, date: extra.date,
        originalDate: extra.date,
        weekNumber: sourceWeekNumber, weekKey: String(sourceWeekNumber),
        sourceWeekStart: extra.sourceWeekStart || weekStart,
        title: `Copy · ${extra.title || summary.title}`,
        type: summary.type, summary: `Copied session · ${summary.summary}`,
        activityText: summary.activityText, activity: summary.activity,
        hasStrength: summary.hasStrength, hasConditioning: summary.hasConditioning,
        status: copyStatus,
        scheduleStatus: 'copied', moved: false, postponed: false, skipped: false,
        copied: true, extraId: extra.id,
        copyHasStrength: copyHasStrength(extra),
        copyHasConditioning: copyHasConditioning(extra),
        copyStarted: !!extra.sessionId,
        completion: {
          anyLogged: completion.anyLogged, requiredLogged: completion.anyLogged || completion.finished,
          finished: completion.finished, progressLabel: completion.finished ? 'Completed'
            : completion.anyLogged ? `${completion.completedSets} of ${completion.plannedSets} ${completion.plannedSets === 1 ? 'set' : 'sets'} logged`
              : (copyHasStrength(extra) ? 'Copied session · not started' : 'Copied activity'),
          plannedSets: completion.plannedSets, actualSets: completion.completedSets,
        },
        canMove: false, canSkip: false, canPostpone: false, canCopy: false,
        canEditCopy: copyStatus !== 'completed' && copyStatus !== 'in_progress',
        canStart: copyStatus !== 'completed' && copyStatus !== 'in_progress' && cell.date === todayISO,
        canResumeCopy: copyStatus === 'in_progress' && cell.date === todayISO,
        canLogActivity: summary.hasConditioning && cell.date <= todayISO && copyStatus !== 'completed' && copyStatus !== 'in_progress',
        canMatchActivity: cell.date <= todayISO && copyStatus !== 'completed',
        countsForAdherence: true,
      });
    }
  }

  for (const cell of cells) {
    cell.sessions.sort((a, b) => Number(b.hasStrength) - Number(a.hasStrength) || a.title.localeCompare(b.title));
    const primary = cell.sessions.find((session) => !session.copied);
    cell.rest = cell.sessions.length === 0;
    const counts = { planned: 0, completed: 0, missed: 0, skipped: 0, moved: 0, postponed: 0, inProgress: 0 };
    for (const session of cell.sessions) {
      if (session.status === 'completed') counts.completed += 1;
      else if (session.status === 'skipped') counts.skipped += 1;
      else if (session.status === 'missed') counts.missed += 1;
      else if (session.status === 'in_progress') counts.inProgress += 1;
      else counts.planned += 1;
      if (session.moved) counts.moved += 1;
      if (session.postponed) counts.postponed += 1;
    }
    cell.status = cell.rest ? 'rest'
      : counts.completed && !counts.planned && !counts.missed && !counts.inProgress ? 'completed'
        : counts.missed ? 'missed'
          : counts.skipped && !primary && !cell.sessions.some((s) => s.status !== 'skipped') ? 'skipped'
            : primary?.status || 'planned';
    cell.primary = primary || null;
    cell.counts = counts;
    cell.multipleSessions = cell.sessions.length > 1;
  }

  const moves = Object.entries(state.weekSchedule?.[weekStart] || {}).length
    ? Object.keys(state.weekSchedule[weekStart]).length : 0;
  return {
    weekNumber: week,
    weekKey,
    weekStart,
    weekEnd,
    totalWeeks,
    currentWeek,
    isCurrent: week === currentWeek,
    today: todayISO,
    activationId: state.activeActivationId || null,
    activationStartDate: activationStartDate(state, activation),
    phaseLabel: String(program.weeklyVolModifiers?.[String(week)]?.intensityLabel || '').trim() || 'Training',
    isDeload: !!(program.weeklyVolModifiers?.[String(week)]?.deload
      || /deload/i.test(String(program.weeklyVolModifiers?.[String(week)]?.intensityLabel || ''))),
    days: cells,
    extras: scheduleExtrasForWeek(state, program, weekStart),
    movedCount: moves,
    summary: {
      sessions: cells.reduce((sum, cell) => sum + cell.sessions.length, 0),
      completed: cells.reduce((sum, cell) => sum + cell.counts.completed, 0),
      missed: cells.reduce((sum, cell) => sum + cell.counts.missed, 0),
      skipped: cells.reduce((sum, cell) => sum + cell.counts.skipped, 0),
      planned: cells.reduce((sum, cell) => sum + cell.counts.planned, 0),
      moved: cells.reduce((sum, cell) => sum + cell.counts.moved, 0),
    },
  };
}

/** Compact list of week summaries for the calendar week navigator. */
export function buildPlanCalendarWeeks(state, program, { today } = /** @type {{ today?: string }} */ ({})) {
  if (!state || !program) return [];
  const totalWeeks = Math.max(1, parseInt(String(program.totalWeeks || program.durationWeeks || 1), 10) || 1);
  const rows = [];
  for (let week = 1; week <= totalWeeks; week += 1) {
    const start = programWeekStartISO(state, week);
    const model = buildPlanCalendarWeek({ state, program, weekNumber: week, today });
    if (!model) continue;
    rows.push({
      weekNumber: week,
      weekStart: model.weekStart,
      weekEnd: model.weekEnd,
      isCurrent: model.isCurrent,
      phaseLabel: model.phaseLabel,
      isDeload: model.isDeload,
      summary: model.summary,
    });
  }
  return rows;
}

/** Current calendar-week number for the active plan (for initial calendar view). */
export function defaultCalendarWeek(state, program) {
  const total = Math.max(1, parseInt(String(program?.totalWeeks || program?.durationWeeks || 1), 10) || 1);
  const current = Math.max(1, parseInt(String(state?.currentWeek || 1), 10) || 1);
  return Math.min(total, current);
}

/** First date cell with a startable session on today's program date. */
export function todayScheduledSession(state, program, todayISO) {
  if (!state || !program) return null;
  const scheduled = scheduledDayForDate(state, program, todayISO);
  if (!scheduled) return null;
  return { ...scheduled };
}
