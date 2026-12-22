// @ts-check
// =============================================================================
// PROGRAMME PROGRESS — duration elapsed vs adherence vs session completion
//
// Three different questions must never collapse into one ambiguous "% complete":
//   • Duration elapsed — how much of the programme block's weeks has finished.
//     Week 1 of 8 is 0% (0 of 8 weeks finished); the final week is 7 of 8 until
//     completion is recorded; a completed programme is 8 of 8.
//   • Programme adherence — of the planned sessions that were actually due since
//     this activation began, how many have their required work logged? Uses the
//     same modality-aware requiredLogged rule as Home/Plans/Pulse and excludes
//     days before a mid-week activation, future days, paused time and weeks
//     before a "Keep Week N" activation start.
//   • Individual session completion — owned by the active-plan banner's
//     thisWeek model (finished sessions this week).
//
// Pure model: no DOM, no writes, no new calculation owner. Reads the existing
// schedule classifier and session-completion policy.
// =============================================================================
import { addDaysISO, localDayKey, startOfProgramWeek } from '../dates.js';
import { classifyPlannedSession, evaluateSessionCompletion } from '../workout/completion-policy.js';

const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_OFFSET = Object.freeze({ mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 });

function positiveInt(value, fallback) {
  const n = parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
}

function validDate(value, tz = undefined) {
  if (value == null || value === '') return null;
  const key = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : localDayKey(value, tz);
  return key && /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

function findActivation(state) {
  const records = Array.isArray(state?.activations) ? state.activations : [];
  const id = state?.activeActivationId;
  return records.find((record) => record && record.id === id) || null;
}

function findCompletion(state, programId) {
  const list = Array.isArray(state?.programLibrary?.completions) ? state.programLibrary.completions : [];
  return list.find((entry) => entry && entry.programId === programId) || null;
}

function weekStartFallback(state, rawCurrent, now, tz) {
  const week = state?.weeks?.[String(rawCurrent)];
  const stored = validDate(week?.weekStart, tz);
  if (stored) return stored;
  const started = validDate(state?.weekStartedAt, tz);
  if (started) return startOfProgramWeek(started, tz) || started;
  return startOfProgramWeek(now, tz) || validDate(now, tz) || '';
}

function weekStartFor(state, weekNumber, rawCurrent, fallbackStart, tz) {
  const stored = validDate(state?.weeks?.[String(weekNumber)]?.weekStart, tz);
  if (stored) return stored;
  if (!fallbackStart) return '';
  return addDaysISO(fallbackStart, (weekNumber - rawCurrent) * 7) || '';
}

/**
 * @param {{
 *   state:any,
 *   program?:any,
 *   catalog?:any,
 *   now?:Date|string|number,
 *   tz?:string,
 *   activation?:any,
 *   completion?:any,
 * }} [options]
 */
export function buildProgramProgress({
  state, program = null, catalog = null, now = new Date(), tz = undefined,
  activation = undefined, completion = undefined,
} = /** @type {any} */ ({})) {
  const totalWeeks = Math.max(1, positiveInt(
    catalog?.durationWeeks ?? program?.durationWeeks ?? program?.totalWeeks,
    12,
  ));
  const rawCurrent = positiveInt(state?.currentWeek, 1);
  const todayISO = validDate(now, tz) || validDate(new Date(), tz) || '';
  const programId = program?.id || state?.activeProgramId || null;

  const activationRecord = activation === undefined ? findActivation(state) : activation;
  const completionRecord = completion === undefined ? findCompletion(state, programId) : completion;
  const completed = !!completionRecord;
  const paused = !completed && activationRecord?.status === 'paused';
  const startWeekRaw = activationRecord
    ? positiveInt(activationRecord.startWeek, 1)
    : rawCurrent;
  const startWeek = Math.max(1, Math.min(totalWeeks, startWeekRaw));
  const pausedWeek = positiveInt(activationRecord?.lastWeek ?? activationRecord?.startWeek, rawCurrent);
  const currentWeek = paused
    ? Math.max(1, Math.min(totalWeeks, pausedWeek))
    : Math.max(1, Math.min(totalWeeks, rawCurrent));
  const durationComplete = completed || rawCurrent > totalWeeks;
  const weeksFinished = durationComplete ? totalWeeks : Math.max(0, Math.min(totalWeeks, currentWeek - 1));
  const durationPct = Math.round((weeksFinished / totalWeeks) * 100);
  const durationLabel = durationComplete ? 'Completed' : `Week ${currentWeek} of ${totalWeeks}`;
  const durationCaption = `${weeksFinished} of ${totalWeeks} weeks finished`;
  const durationPctLabel = durationComplete
    ? `100% completed · ${durationCaption}`
    : `${durationPct}% elapsed · ${durationCaption}`;
  const durationAria = durationComplete
    ? `Programme duration: completed, ${durationCaption}`
    : `Programme duration: ${durationPct}% elapsed, ${durationCaption}`;

  // Adherence spans the activation's own run only. "Keep Week N" starts at that
  // week; paused runs stop at the paused week; completed runs stop at the week
  // they were completed. Planned sessions on days before a mid-week activation
  // or after the cutoff day are not counted as due.
  const completedWeek = completed
    ? Math.max(1, Math.min(totalWeeks, positiveInt(
      completionRecord?.weeksCompleted ?? rawCurrent,
      rawCurrent,
    )))
    : null;
  const targetWeek = completed
    ? Math.max(1, Math.min(totalWeeks, completedWeek || totalWeeks))
    : currentWeek;
  const adherenceStart = Math.min(startWeek, targetWeek);
  const cutoffDate = completed
    ? validDate(completionRecord?.completedAt, tz) || todayISO
    : paused
      ? validDate(activationRecord?.pausedAt, tz) || todayISO
      : todayISO;
  const activationStartDate = validDate(activationRecord?.startDate, tz) || validDate(activationRecord?.startedAt, tz);
  const currentWeekStart = weekStartFallback(state, rawCurrent, now, tz);
  const pendingToday = !completed && !paused && cutoffDate === todayISO;
  const pendingDayIndex = pendingToday && cutoffDate
    ? (() => {
      const [y, m, d] = cutoffDate.split('-').map(Number);
      if (!y || !m || !d) return -1;
      return (new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() + 6) % 7;
    })()
    : -1;
  const pendingWeekStart = pendingToday ? weekStartFallback(state, currentWeek, now, tz) : '';

  let planned = 0;
  let logged = 0;
  let finished = 0;
  for (let weekNumber = adherenceStart; weekNumber <= targetWeek; weekNumber += 1) {
    const weekKey = String(weekNumber);
    const weekStart = weekNumber === currentWeek && pendingToday && pendingWeekStart
      ? pendingWeekStart
      : weekStartFor(state, weekNumber, rawCurrent, currentWeekStart, tz);
    for (const day of WEEK_DAYS) {
      const blueprint = program?.days?.[day];
      if (!blueprint) continue;
      const kind = classifyPlannedSession(blueprint);
      if (kind.isRest) continue;
      const plannedDate = weekStart ? addDaysISO(weekStart, DAY_OFFSET[day]) : '';
      // A mid-week activation does not retroactively penalise earlier days.
      if (weekNumber === adherenceStart && activationStartDate && plannedDate && plannedDate < activationStartDate) continue;
      if (weekNumber === targetWeek) {
        if (cutoffDate && plannedDate && plannedDate > cutoffDate) continue;
        if (plannedDate && plannedDate === cutoffDate) {
          const completion = evaluateSessionCompletion(state, program, weekKey, day);
          const pending = pendingToday
            && (weekNumber === currentWeek || (pendingDayIndex >= 0 && DAY_OFFSET[day] === pendingDayIndex));
          if (pending && !completion.anyLogged) continue;
        }
      }
      const completion = evaluateSessionCompletion(state, program, weekKey, day);
      planned += 1;
      if (completion.requiredLogged) logged += 1;
      if (completion.finished) finished += 1;
    }
  }

  const adherencePct = planned > 0 ? Math.round((logged / planned) * 100) : null;
  const adherenceLabel = planned > 0
    ? `${adherencePct}% · ${logged} of ${planned} session${planned === 1 ? '' : 's'} logged`
    : 'No sessions due yet';
  const adherenceAria = planned > 0
    ? `Programme adherence: ${adherencePct}%, ${logged} of ${planned} planned sessions logged`
    : 'Programme adherence: no sessions due yet';
  /** @type {'active' | 'paused' | 'completed'} */
  const status = durationComplete ? 'completed' : paused ? 'paused' : 'active';

  return {
    programId,
    status,
    duration: {
      current: currentWeek,
      total: totalWeeks,
      weeksFinished,
      pct: durationPct,
      label: durationLabel,
      caption: durationCaption,
      pctLabel: durationPctLabel,
      ariaLabel: durationAria,
      completed: durationComplete,
      paused,
      startWeek,
    },
    adherence: {
      available: planned > 0,
      pct: adherencePct,
      logged,
      planned,
      finished,
      label: adherenceLabel,
      ariaLabel: adherenceAria,
    },
  };
}
