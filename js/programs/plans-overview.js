// @ts-check
// =============================================================================
// PLANS HOME OVERVIEW (js/programs/plans-overview.js)
//
// Plans 3.0 active-plan overview: current week/block, phase, duration, start
// date, weekly progress, upcoming/next sessions, completed/missed/skipped
// sessions and quick access intents. Composes canonical owners (program-progress,
// plan-calendar, plan-dates, phase, studio-model) and never duplicates Home/Train
// logging decisions or invents session data.
// =============================================================================
import { localDayKey } from '../dates.js';
import { activeActivation, activationStartDate, programWeekStartISO } from './plan-dates.js';
import { buildProgramProgress } from './program-progress.js';
import { buildPlanCalendarWeek } from './plan-calendar.js';
import { resolveProgramPhase } from './phase.js';
import { programNextMilestone, categoryLabel } from './studio-model.js';

function upcomingFromWeek(cal, today, limit = 3) {
  if (!cal) return [];
  const out = [];
  for (const cell of cal.days) {
    if (cell.date < today) continue;
    for (const session of cell.sessions) {
      if (session.copied) continue;
      if (session.status === 'completed' || session.status === 'skipped') continue;
      out.push({
        date: cell.date,
        day: cell.day,
        dayLabel: cell.label,
        title: session.title,
        type: session.type,
        status: session.status,
        moved: session.moved,
        postponed: session.postponed,
        isToday: cell.date === today,
        weekNumber: session.weekNumber,
      });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/**
 * @param {{ state:any, program:any, catalog?:any, now?:Date|string, tz?:string }} input
 */
export function buildPlansHomeOverview({ state, program, catalog = null, now = new Date(), tz = undefined } = /** @type {any} */ ({})) {
  if (!state || !program) return null;
  const today = localDayKey(now, tz) || localDayKey(new Date()) || '';
  const totalWeeks = Math.max(1, parseInt(String(catalog?.durationWeeks ?? program.totalWeeks ?? program.durationWeeks ?? 1), 10) || 1);
  const currentWeek = Math.min(totalWeeks, Math.max(1, parseInt(String(state.currentWeek || 1), 10) || 1));
  const activation = activeActivation(state);
  const progress = buildProgramProgress({ state, program, catalog, now, tz });
  const phaseFor = (week) => resolveProgramPhase(program, week, state);
  const phase = phaseFor(currentWeek);
  const nextMilestone = programNextMilestone({ ...program, totalWeeks }, currentWeek);
  const startDate = activationStartDate(state, activation);
  const weekStart = programWeekStartISO(state, currentWeek, activation);
  const weekEnd = weekStart ? programWeekStartISO(state, currentWeek, activation) : null;
  const totalEnd = programWeekStartISO(state, totalWeeks, activation);
  const cal = buildPlanCalendarWeek({ state, program, weekNumber: currentWeek, today });
  const nextCal = currentWeek < totalWeeks
    ? buildPlanCalendarWeek({ state, program, weekNumber: currentWeek + 1, today })
    : null;
  const upcoming = [...upcomingFromWeek(cal, today), ...upcomingFromWeek(nextCal, today)].slice(0, 3);
  const sessions = cal ? cal.days.flatMap((cell) => cell.sessions).filter((session) => !session.copied) : [];
  const thisWeek = {
    planned: sessions.filter((s) => s.status !== 'skipped').length,
    finished: sessions.filter((s) => s.status === 'completed').length,
    logged: sessions.filter((s) => s.completion?.requiredLogged).length,
    missed: sessions.filter((s) => s.status === 'missed').length,
    skipped: sessions.filter((s) => s.status === 'skipped').length,
    moved: sessions.filter((s) => s.moved).length,
    inProgress: sessions.filter((s) => s.status === 'in_progress').length,
    upcoming: upcoming.length,
    weekNumber: currentWeek,
    weekStart,
    weekLabel: weekStart ? `Week ${currentWeek} of ${totalWeeks}` : `Week ${currentWeek}`,
  };
  // Completed/missed across the activation's elapsed program weeks (bounded).
  let completedBlock = 0;
  let missedBlock = 0;
  let skippedBlock = 0;
  for (let week = 1; week <= currentWeek; week += 1) {
    const weekCal = week === currentWeek ? cal : buildPlanCalendarWeek({ state, program, weekNumber: week, today });
    if (!weekCal) continue;
    for (const cell of weekCal.days) {
      for (const session of cell.sessions) {
        if (session.copied) continue;
        if (session.status === 'completed') completedBlock += 1;
        else if (session.status === 'missed') missedBlock += 1;
        else if (session.status === 'skipped') skippedBlock += 1;
      }
    }
  }
  return {
    programId: program.id || state.activeProgramId,
    name: catalog?.name || program.name || 'Active programme',
    focus: String(catalog?.subcategory || String(program?.dossier?.focus || '').trim() || categoryLabel(program) || 'Training').replace(/[-_]/g, ' '),
    phase: { label: phase.label, kind: phase.kind, isDeload: phase.isDeload },
    nextMilestone,
    totalWeeks,
    currentWeek,
    startDate,
    endDate: totalEnd ? programWeekStartISO(state, totalWeeks, activation) : null,
    blockEnd: null,
    duration: progress.duration,
    adherence: progress.adherence,
    progressStatus: progress.status,
    thisWeek,
    block: { completed: completedBlock, missed: missedBlock, skipped: skippedBlock },
    upcoming,
    actions: {
      calendar: { action: 'open-plans-calendar', label: 'Training calendar' },
      edit: { action: 'open-builder', label: 'Edit plan' },
      detail: { action: 'open-program-detail', label: 'View programme' },
    },
    calendar: cal,
    // Explicit flags for honest copy.
    hasActive: true,
    startDateEditable: true,
  };
}

/** Plain-language edit impact for an active plan (C8). */
export function describeActiveEditImpact(state, program, { today = localDayKey(new Date()) } = {}) {
  if (!state || !program) return { updated: 0, pastDays: 0, loggedDays: 0, summary: '' };
  const currentWeek = Math.max(1, parseInt(String(state.currentWeek || 1), 10) || 1);
  let loggedDays = 0;
  let currentWeekDays = 0;
  let futureDays = 0;
  const week = state.weeks?.[String(currentWeek)];
  if (week) {
    for (const day of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) {
      const sets = week.lifts?.[day];
      const hasLogged = Object.values(sets || {}).some((list) => Array.isArray(list) && list.some((set) =>
        set && (set.c === true || set.c === 'true' || set.c === 'on' || set.c === 1)));
      const status = week.sessionStatus?.[day];
      if (hasLogged || status === 'in_progress' || status === 'finished') loggedDays += 1;
      else currentWeekDays += 1;
    }
  }
  const totalWeeks = Math.max(1, parseInt(String(program.totalWeeks || program.durationWeeks || 1), 10) || 1);
  futureDays += Math.max(0, totalWeeks - currentWeek) * 7;
  return {
    loggedDays,
    currentWeekDays,
    futureDays,
    today,
    summary: 'Changes apply only to today and future unstarted workouts. Logged and past planned days stay as they were; completed training is never rewritten.',
  };
}
