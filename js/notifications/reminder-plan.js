// @ts-check
// =============================================================================
// TRAINING REMINDER PLAN — the one decision for "should a reminder fire today?"
//
// A reminder exists to prompt a PLANNED session that has not been logged. The
// answer therefore cannot be derived from the weekday alone: a program day can
// be moved to another date (`js/schedule/week.js`), a session can already be
// finished (programmed, one-off or imported), and a rest day must never be
// announced as training. `buildTodayCardModel` already owns every one of those
// states for Home, so the reminder reads the SAME model instead of keeping a
// second opinion (the old `_isProgramRestDay` only looked at the static
// weekday and ignored moves and logged work).
//
// Pure: no DOM, no timers, no notification calls. `upcomingTrainingDates` is
// also the single source for the Android per-date alarm schedule, so native
// delivery can never disagree with the in-app decision.
// =============================================================================
import { addDaysISO, localDayKey, startOfProgramWeek, todayProgramDay } from '../dates.js';
import { isMovedAway, scheduledDayForDate } from '../schedule/week.js';
import { buildTodayCardModel } from '../home/today-card.js';
import { indexSlotsByDate } from '../analytics/weekly-aggregate.js';

/** How many future planned dates the Android alarm schedule may hold. */
export const REMINDER_LOOKAHEAD_DAYS = 14;

/**
 * Resolve which program day owns a calendar date, after moves.
 *
 * @param {any} state
 * @param {any} program
 * @param {Date} [now]
 * @returns {{
 *   dateISO: string,
 *   weekday: string,
 *   weekStart: string|null,
 *   scheduledDay: string|null,
 *   moved: boolean,
 *   movedAway: boolean,
 * }}
 */
export function resolveReminderDay(state, program, now = new Date()) {
  const dateISO = localDayKey(now) || localDayKey(new Date());
  const weekday = todayProgramDay(now);
  const weekStart = dateISO ? startOfProgramWeek(dateISO) : null;
  const scheduled = scheduledDayForDate(state, program, dateISO);
  const movedAway = !scheduled && !!weekStart && isMovedAway(state, weekday, weekStart);
  return {
    dateISO,
    weekday,
    weekStart,
    scheduledDay: scheduled?.day || null,
    moved: !!scheduled?.moved,
    movedAway,
  };
}

/**
 * What today is, in reminder terms:
 *   train    — a planned session is due and not logged → the reminder fires;
 *   rest     — a planned rest day, or the plan moved away → silent;
 *   done     — a session was finished today → silent;
 *   active   — a session is in progress / unfinished → silent;
 *   no-plan  — no active program to remind about → silent.
 *
 * @param {any} state
 * @param {any} program
 * @param {Date} [now]
 * @returns {{
 *   kind: 'train'|'rest'|'done'|'active'|'no-plan',
 *   shouldPrompt: boolean,
 *   title: string,
 *   cardState: string,
 *   dateISO: string,
 *   weekday: string,
 *   weekStart: string|null,
 *   scheduledDay: string|null,
 *   moved: boolean,
 *   movedAway: boolean,
 * }}
 */
export function reminderDecision(state, program, now = new Date()) {
  const day = resolveReminderDay(state, program, now);
  if (!program) {
    return { ...day, kind: 'no-plan', shouldPrompt: false, title: '', cardState: 'no_plan' };
  }

  // The same model Home renders: moved days, one-offs, imported/archived work
  // and completion all resolve here. A failure is treated as silent, never as
  // "train" — a wrong nudge is worse than none.
  let card;
  try {
    card = buildTodayCardModel({
      state,
      program,
      now,
      todayDay: day.scheduledDay,
      noSession: day.movedAway,
    });
  } catch {
    return { ...day, kind: 'no-plan', shouldPrompt: false, title: '', cardState: 'no_plan' };
  }

  /** @type {'train'|'rest'|'done'|'active'|'no-plan'} */
  let kind;
  switch (card?.state) {
    case 'ready': kind = 'train'; break;
    case 'rest': kind = 'rest'; break;
    case 'completed': kind = 'done'; break;
    case 'in_progress':
    case 'unresolved': kind = 'active'; break;
    case 'no_plan': kind = 'no-plan'; break;
    default: kind = 'rest'; break;
  }

  return {
    ...day,
    kind,
    shouldPrompt: kind === 'train',
    title: String(card?.title || ''),
    cardState: String(card?.state || ''),
  };
}

/**
 * The upcoming dates a training reminder may fire on, today first.
 *
 * Today is included only when `reminderDecision` says it is a due session AND
 * the configured clock time has not already passed; a future date is included
 * when the program has a planned session that no logged work already owns.
 * Rest, moved-away and already-logged dates are omitted, which is what lets
 * Android schedule one alarm per planned date instead of a fixed daily alarm.
 *
 * @param {any} state
 * @param {any} program
 * @param {Date} [now]
 * @param {{ days?: number, hour?: number, minute?: number }} [options]
 * @returns {string[]}
 */
export function upcomingTrainingDates(state, program, now = new Date(), options = {}) {
  if (!program) return [];
  const days = Math.max(1, Math.min(REMINDER_LOOKAHEAD_DAYS, Number(options.days) || REMINDER_LOOKAHEAD_DAYS));
  const hour = Number.isFinite(Number(options.hour)) ? Number(options.hour) : 7;
  const minute = Number.isFinite(Number(options.minute)) ? Number(options.minute) : 30;
  const todayISO = localDayKey(now);
  if (!todayISO) return [];

  const trigger = new Date(now);
  trigger.setHours(hour, minute, 0, 0);
  const todayStillAhead = trigger > now;

  let loggedDates = new Set();
  try {
    loggedDates = new Set(indexSlotsByDate(state).allByDate.keys());
  } catch { /* a malformed state must not invent reminder dates */ }

  const decision = reminderDecision(state, program, now);
  const dates = [];

  for (let offset = 0; offset < days; offset++) {
    const dateISO = addDaysISO(todayISO, offset);
    if (!dateISO) break;
    if (loggedDates.has(dateISO)) continue;
    if (offset === 0) {
      if (todayStillAhead && decision.shouldPrompt) dates.push(dateISO);
      continue;
    }
    if (scheduledDayForDate(state, program, dateISO)) dates.push(dateISO);
  }

  return dates;
}
