// @ts-check
// =============================================================================
// WEEK SCHEDULE (js/schedule/week.js)
//
// HM2 "move a day" + Plans 3.0 calendar scheduling, pure model only. Program
// days are templates (mon..sun) and a program week's `dates` are stamped when a
// set is logged. `state.weekSchedule` maps a calendar week (Monday key) to the
// dates its program days actually happen on:
//
//   state.weekSchedule = {
//     '2026-11-23': { thu: '2026-11-28' }   // weekStart → program day → date
//   }
//
// Additive scheduling metadata (schema v23; older states need none of it):
//   state.weekScheduleMeta[weekStart][day] = {
//     activationId, programId, status:'moved'|'postponed'|'skipped',
//     originalDate, fromDate, movedAt
//   }
//   state.weekScheduleExtras[weekStart] = [{ id, sourceDay, sourceWeekStart,
//     date, activationId, programId, title, createdAt }]
//
// A move only reassigns the PLAN: logged work keeps its stamped date. Moves are
// stamped with activation/program identity and ignored after an activation
// switch/restart, so a stale override can never leak into a new run. Legacy
// unstamped moves remain valid. Skip removes the day from "scheduled today"
// without deleting data; postpone moves to the next free date (possibly next
// week); copy adds an extra planned session on a date (multiple sessions/day).
// =============================================================================
import { addDaysISO, localDayKey, startOfProgramWeek } from '../dates.js';
import {
  activeActivation, isBeforeActivationPlanStart,
} from '../programs/plan-dates.js';
import { classifyPlannedSession } from '../workout/planned-session.js';
import { secureRandomSuffix } from '../util/secure-id.js';
import { buildCopySnapshot } from '../programs/copy-session.js';

/** Monday-indexed program slots, matching week.weeks/lifts keys. */
export const SCHEDULE_DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

/** @param {any} program @param {string} day */
export function hasPlan(program, day) {
  const plan = program?.days?.[day];
  if (!plan) return false;
  // ONE classifier with the cockpit (workout/planned-session.js). A local regex
  // treated "No structured run" as training and "Recovery run" as rest.
  return !classifyPlannedSession(plan).isRest;
}

/** @param {any} state */
function ensureSchedule(state) {
  if (!state || typeof state !== 'object') return null;
  if (!state.weekSchedule || typeof state.weekSchedule !== 'object' || Array.isArray(state.weekSchedule)) {
    state.weekSchedule = {};
  }
  return state.weekSchedule;
}

function ensureMeta(state) {
  if (!state || typeof state !== 'object') return null;
  if (!state.weekScheduleMeta || typeof state.weekScheduleMeta !== 'object' || Array.isArray(state.weekScheduleMeta)) {
    state.weekScheduleMeta = {};
  }
  return state.weekScheduleMeta;
}

function ensureExtras(state) {
  if (!state || typeof state !== 'object') return null;
  if (!state.weekScheduleExtras || typeof state.weekScheduleExtras !== 'object' || Array.isArray(state.weekScheduleExtras)) {
    state.weekScheduleExtras = {};
  }
  return state.weekScheduleExtras;
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Is this stored metadata stamp valid for the current activation/program? */
export function scheduleStampMatches(state, meta) {
  if (!isObject(meta)) return true; // legacy entry without stamp
  if (meta.activationId && state?.activeActivationId && meta.activationId !== state.activeActivationId) return false;
  if (meta.programId && state?.activeProgramId && meta.programId !== state.activeProgramId) return false;
  return true;
}

function rawMove(state, weekStartISO, day) {
  const week = state?.weekSchedule?.[weekStartISO];
  if (!isObject(week)) return null;
  const value = week[day];
  if (typeof value === 'string') return localDayKey(value);
  if (isObject(value) && typeof value.date === 'string') return localDayKey(value.date);
  return null;
}

function entryMeta(state, weekStartISO, day) {
  const meta = state?.weekScheduleMeta?.[weekStartISO]?.[day];
  return isObject(meta) ? meta : null;
}

/** The active override metadata for one day, ignoring stale stamps. */
export function scheduleEntryMeta(state, weekStartISO, day) {
  const meta = entryMeta(state, weekStartISO, day);
  if (!meta || !scheduleStampMatches(state, meta)) return null;
  return meta;
}

function currentStamp(state, program) {
  return {
    activationId: state?.activeActivationId || null,
    programId: state?.activeProgramId || program?.id || null,
  };
}

/** True when this day's planned workout was skipped for its calendar week. */
export function isDaySkipped(state, day, weekStartISO) {
  const meta = scheduleEntryMeta(state, weekStartISO, day);
  return meta?.status === 'skipped';
}

/**
 * The active override map for one calendar week (Monday key). Stale activation
 * stamps and skipped days are excluded so every reader sees effective moves.
 * @param {any} state
 * @param {string} weekStartISO
 * @returns {Record<string, string>}
 */
export function weekMoves(state, weekStartISO) {
  const map = state?.weekSchedule?.[weekStartISO];
  if (!isObject(map)) return {};
  /** @type {Record<string, string>} */
  const out = {};
  for (const day of SCHEDULE_DAYS) {
    const date = rawMove(state, weekStartISO, day);
    if (!date) continue;
    const storedMeta = entryMeta(state, weekStartISO, day);
    if (storedMeta && !scheduleStampMatches(state, storedMeta)) continue;
    const meta = scheduleEntryMeta(state, weekStartISO, day);
    if (meta?.status === 'skipped') continue;
    out[day] = date;
  }
  return out;
}

/**
 * Default calendar date for a program slot in a week.
 * @param {string} weekStartISO
 * @param {string} day
 */
export function defaultDateFor(weekStartISO, day) {
  const index = SCHEDULE_DAYS.indexOf(day);
  return index < 0 ? null : addDaysISO(weekStartISO, index);
}

/**
 * The date a day is scheduled for: an explicit move wins, else its weekday.
 * @param {any} state
 * @param {string} weekStartISO
 * @param {string} day
 */
export function scheduledDateFor(state, weekStartISO, day) {
  const moved = weekMoves(state, weekStartISO)[day];
  return moved || defaultDateFor(weekStartISO, day);
}

/** @param {string} dateISO */
function weekdayFor(dateISO) {
  const key = localDayKey(dateISO);
  if (!key) return null;
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); // 0=Sun
  return SCHEDULE_DAYS[(dow + 6) % 7];
}

/**
 * True when this day's plan was moved to another date (its weekday is now rest).
 * @param {any} state
 * @param {string} day
 * @param {string} weekStartISO
 */
export function isMovedAway(state, day, weekStartISO) {
  const moved = weekMoves(state, weekStartISO)[day];
  return !!moved && moved !== defaultDateFor(weekStartISO, day);
}

/**
 * Full scheduling entry for one program day in one calendar week.
 * Status is planned | moved | postponed | skipped; stale stamps are ignored.
 * @param {any} state
 * @param {any} program
 * @param {string} weekStartISO
 * @param {string} day
 */
export function scheduleEntryForDay(state, program, weekStartISO, day) {
  const originalDate = defaultDateFor(weekStartISO, day);
  const rawDate = rawMove(state, weekStartISO, day);
  const meta = scheduleEntryMeta(state, weekStartISO, day);
  const stale = !!entryMeta(state, weekStartISO, day) && !meta;
  const planned = hasPlan(program, day);
  if (meta?.status === 'skipped') {
    return {
      day, weekStart: weekStartISO, originalDate, scheduledDate: rawDate || originalDate,
      status: 'skipped', moved: !!rawDate && rawDate !== originalDate, stale: false, meta, planned,
    };
  }
  const scheduledDate = rawDate || originalDate;
  const status = !meta ? (scheduledDate !== originalDate ? 'moved' : 'planned')
    : meta.status === 'postponed' ? 'postponed'
      : scheduledDate !== originalDate ? 'moved' : 'planned';
  return {
    day, weekStart: weekStartISO, originalDate, scheduledDate,
    status, moved: scheduledDate !== originalDate, stale, meta, planned,
  };
}

/** Which planned day owns a calendar date, after moves (scanning all weeks). */
export function scheduledDayForDate(state, program, dateISO) {
  const date = localDayKey(dateISO);
  if (!date) return null;
  // A programme cannot own, schedule or mark missed calendar days before the
  // active activation actually began. Explicitly backdated programmes set an
  // earlier startDate and are unaffected.
  if (isBeforeActivationPlanStart(state, date)) return null;
  for (const weekStart of Object.keys(state?.weekSchedule || {})) {
    if (!localDayKey(weekStart)) continue;
    const moves = weekMoves(state, weekStart);
    for (const day of SCHEDULE_DAYS) {
      if (moves[day] === date && hasPlan(program, day)) {
        const meta = scheduleEntryMeta(state, weekStart, day);
        // Preserve the historical {day,date,moved} contract; postponed is
        // still a moved plan for consumers that only need ownership.
        return meta?.status === 'postponed'
          ? { day, date, moved: true, postponed: true }
          : { day, date, moved: true };
      }
    }
  }
  const weekStart = startOfProgramWeek(date);
  if (!weekStart) return null;
  const weekday = weekdayFor(date);
  if (!weekday || !hasPlan(program, weekday)) return null;
  if (isDaySkipped(state, weekday, weekStart)) return null;
  const movedAway = weekMoves(state, weekStart)[weekday]
    && weekMoves(state, weekStart)[weekday] !== defaultDateFor(weekStart, weekday);
  if (movedAway) return null;
  return { day: weekday, date, moved: false };
}

/**
 * A planned day is movable only before any work is recorded against it.
 * @param {any} state
 * @param {any} program
 * @param {string} day
 * @param {string} weekStartISO
 */
export function movableDay(state, program, day, weekStartISO) {
  if (!hasPlan(program, day)) return { ok: false, reason: 'No workout planned' };
  if (isDaySkipped(state, day, weekStartISO)) return { ok: false, reason: 'This workout is skipped' };
  const date = scheduledDateFor(state, weekStartISO, day);
  let week = weekOwningDate(state, date);
  if (!week) {
    const currentAnchor = state?.weekStartedAt ? startOfProgramWeek(state.weekStartedAt) : null;
    // Only the current program week (or legacy anchor-less state) shares the
    // live numeric week slot; a future week's unstarted slot is always movable
    // even when the same weekday was finished in the current week.
    const isCurrentProgramWeek = !currentAnchor || weekStartISO === currentAnchor;
    if (isCurrentProgramWeek) week = state?.weeks?.[String(state?.currentWeek)];
  }
  const status = week?.sessionStatus?.[day];
  if (status === 'in_progress' || status === 'finished') return { ok: false, reason: 'This workout has already started' };
  const sets = week?.lifts?.[day];
  if (sets && typeof sets === 'object') {
    const logged = Object.values(sets).some((arr) => Array.isArray(arr) && arr.some((set) => set?.c));
    if (logged) return { ok: false, reason: 'This workout has already been logged' };
  }
  return { ok: true, date };
}

function weekOwningDate(state, dateISO) {
  if (!dateISO) return null;
  for (const key of Object.keys(state?.weeks || {})) {
    const week = state.weeks[key];
    const dates = week?.dates;
    if (!dates || typeof dates !== 'object') continue;
    for (const day of SCHEDULE_DAYS) {
      if (localDayKey(dates[day]) === dateISO) return week;
    }
  }
  return null;
}

function normalizedToday(value) {
  return localDayKey(value || new Date());
}

function isDateOccupied(state, program, date, currentDate, isDateLogged) {
  if (date === currentDate) return 'This workout';
  if (isDateLogged(date)) return 'Already has a session';
  if (scheduledDayForDate(state, program, date)) return 'Already has a session';
  return null;
}

/**
 * Every date in the week, with why it can or cannot take the workout.
 * Default preserves the current-week-only contract; `{ allowFuture: true }`
 * lets the Plans calendar schedule future weeks within their own week.
 * @param {any} state
 * @param {any} program
 * @param {string} day
 * @param {{ today?: string, isDateLogged?: (date: string) => boolean, weekStart?: string|null, allowFuture?: boolean }} [options]
 */
export function moveOptions(state, program, day, {
  today = localDayKey(new Date()), isDateLogged = () => false,
  weekStart: requestedWeekStart = null, allowFuture = false,
} = {}) {
  const todayKey = normalizedToday(today);
  const currentWeekStart = todayKey ? startOfProgramWeek(todayKey) : null;
  const weekStart = requestedWeekStart ? startOfProgramWeek(localDayKey(requestedWeekStart)) : currentWeekStart;
  if (!weekStart || !currentWeekStart) return [];
  if (!allowFuture && weekStart !== currentWeekStart) return [];
  if (allowFuture && weekStart < currentWeekStart) return [];
  const current = scheduledDateFor(state, weekStart, day);
  return SCHEDULE_DAYS.map((slot) => {
    const date = defaultDateFor(weekStart, slot);
    if (!date) return null;
    let disabled = null;
    if (date === current) disabled = 'This workout';
    else if (todayKey && date < todayKey) disabled = 'In the past';
    else if (isDateLogged(date)) disabled = 'Already has a session';
    else if (scheduledDayForDate(state, program, date)) disabled = 'Already has a session';
    return { day: slot, date, weekday: slot, disabled };
  }).filter(Boolean);
}

function setMoveMeta(state, program, weekStart, day, patch) {
  const meta = ensureMeta(state);
  if (!meta) return;
  if (!isObject(meta[weekStart])) meta[weekStart] = {};
  const stamp = currentStamp(state, program);
  meta[weekStart][day] = {
    ...(isObject(meta[weekStart][day]) ? meta[weekStart][day] : {}),
    activationId: stamp.activationId,
    programId: stamp.programId,
    movedAt: new Date().toISOString(),
    ...patch,
  };
}

function clearWeekIfEmpty(state, weekStart) {
  if (isObject(state.weekSchedule?.[weekStart]) && !Object.keys(state.weekSchedule[weekStart]).length) {
    delete state.weekSchedule[weekStart];
  }
  if (isObject(state.weekScheduleMeta?.[weekStart]) && !Object.keys(state.weekScheduleMeta[weekStart]).length) {
    delete state.weekScheduleMeta[weekStart];
  }
  if (isObject(state.weekScheduleExtras?.[weekStart]) && !state.weekScheduleExtras[weekStart].length) {
    delete state.weekScheduleExtras[weekStart];
  }
}

/**
 * Move a planned day onto a free date in its calendar week. Returns the previous
 * override (null when none) so the caller can undo. Defaults to current-week
 * only; Plans calendar passes `allowFuture: true` for future weeks.
 */
export function applyMove(state, program, day, targetDate, options = {}) {
  const target = localDayKey(targetDate);
  const today = normalizedToday(options.today);
  const weekStart = today ? startOfProgramWeek(today) : null;
  const requestedWeekStart = options.weekStart ? startOfProgramWeek(localDayKey(options.weekStart)) : null;
  const sourceWeekStart = requestedWeekStart || weekStart;
  const allowFuture = options.allowFuture === true;
  if (!requestedWeekStart && !allowFuture && requestedWeekStart !== weekStart && requestedWeekStart) {
    return { ok: false, reason: 'Only this week can be moved' };
  }
  if (!allowFuture && requestedWeekStart && requestedWeekStart !== weekStart) {
    return { ok: false, reason: 'Only this week can be moved' };
  }
  if (allowFuture && requestedWeekStart && requestedWeekStart < weekStart) {
    return { ok: false, reason: 'Past weeks cannot be rescheduled' };
  }
  if (!target || !weekStart || !sourceWeekStart || !SCHEDULE_DAYS.includes(day)) return { ok: false, reason: 'Invalid move' };
  const targetWeek = startOfProgramWeek(target);
  const requiredWeek = allowFuture ? (requestedWeekStart || weekStart) : weekStart;
  if (targetWeek !== requiredWeek) {
    return { ok: false, reason: allowFuture ? 'Choose a date in this week' : 'Choose a date this week' };
  }
  const movable = movableDay(state, program, day, sourceWeekStart);
  if (!movable.ok) return { ok: false, reason: movable.reason };
  if (target < today) return { ok: false, reason: 'Choose today or later' };
  if (target === movable.date) return { ok: false, reason: 'Already on that day' };
  const option = moveOptions(state, program, day, {
    today, isDateLogged: options.isDateLogged, weekStart: sourceWeekStart, allowFuture,
  }).find((entry) => entry.date === target);
  if (!option || option.disabled) return { ok: false, reason: option?.disabled || 'That date is not free' };
  const schedule = ensureSchedule(state);
  if (!schedule) return { ok: false, reason: 'Could not save the move' };
  const previousMeta = scheduleEntryMeta(state, sourceWeekStart, day);
  if (!schedule[sourceWeekStart] || typeof schedule[sourceWeekStart] !== 'object') schedule[sourceWeekStart] = {};
  const previous = schedule[sourceWeekStart][day] || null;
  schedule[sourceWeekStart][day] = target;
  setMoveMeta(state, program, sourceWeekStart, day, {
    status: options.postpone ? 'postponed' : 'moved',
    originalDate: previousMeta?.originalDate || defaultDateFor(sourceWeekStart, day),
    fromDate: movable.date,
  });
  return {
    ok: true, previous, previousMeta, weekStart: sourceWeekStart, date: target,
    status: options.postpone ? 'postponed' : 'moved',
  };
}

/**
 * @param {any} state
 * @param {string} day
 * @param {string} weekStartISO
 * @param {string|null} previous
 */
export function undoMove(state, day, weekStartISO, previous) {
  const schedule = ensureSchedule(state);
  if (!schedule || !schedule[weekStartISO]) return false;
  if (previous) schedule[weekStartISO][day] = previous;
  else delete schedule[weekStartISO][day];
  const meta = state?.weekScheduleMeta?.[weekStartISO];
  if (isObject(meta)) {
    if (previous) {
      if (isObject(meta[day])) {
        meta[day].status = 'moved';
        delete meta[day].fromDate;
      }
    } else {
      delete meta[day];
    }
  }
  clearWeekIfEmpty(state, weekStartISO);
  return true;
}

/** Restore a full scheduling snapshot (used by Undo for skip/postpone). */
export function restoreScheduleEntry(state, day, weekStartISO, snapshot) {
  if (!state || !day || !weekStartISO) return false;
  const schedule = ensureSchedule(state);
  const meta = ensureMeta(state);
  if (!schedule || !meta) return false;
  const hadDate = isObject(snapshot?.dateMap) && typeof snapshot.dateMap[day] === 'string';
  if (isObject(snapshot?.dateMap)) {
    if (hadDate) {
      if (!isObject(schedule[weekStartISO])) schedule[weekStartISO] = {};
      schedule[weekStartISO][day] = snapshot.dateMap[day];
    } else if (isObject(schedule[weekStartISO])) {
      delete schedule[weekStartISO][day];
    }
  }
  const hadMeta = isObject(snapshot?.metaMap) && isObject(snapshot.metaMap[day]);
  if (isObject(snapshot?.metaMap)) {
    if (hadMeta) {
      if (!isObject(meta[weekStartISO])) meta[weekStartISO] = {};
      meta[weekStartISO][day] = JSON.parse(JSON.stringify(snapshot.metaMap[day]));
    } else if (isObject(meta[weekStartISO])) {
      delete meta[weekStartISO][day];
    }
  }
  clearWeekIfEmpty(state, weekStartISO);
  return true;
}

/** Capture the exact stored override/meta for one day (for Undo). */
export function captureScheduleEntry(state, day, weekStartISO) {
  return {
    weekStart: weekStartISO,
    day,
    dateMap: isObject(state?.weekSchedule?.[weekStartISO])
      ? { ...state.weekSchedule[weekStartISO] } : {},
    metaMap: isObject(state?.weekScheduleMeta?.[weekStartISO])
      ? JSON.parse(JSON.stringify(state.weekScheduleMeta[weekStartISO])) : {},
  };
}

/**
 * Skip a planned day for this calendar week. No training data is changed; the
 * day simply stops being due. Undo via the returned snapshot.
 */
export function skipDay(state, program, day, options = {}) {
  const today = normalizedToday(options.today);
  const weekStart = today ? startOfProgramWeek(today) : null;
  if (!weekStart || !SCHEDULE_DAYS.includes(day)) return { ok: false, reason: 'Invalid day' };
  const movable = movableDay(state, program, day, weekStart);
  if (!movable.ok) return { ok: false, reason: movable.reason };
  const snapshot = captureScheduleEntry(state, day, weekStart);
  const schedule = ensureSchedule(state);
  if (!schedule) return { ok: false, reason: 'Could not save the skip' };
  setMoveMeta(state, program, weekStart, day, {
    status: 'skipped',
    originalDate: scheduleEntryMeta(state, weekStart, day)?.originalDate || defaultDateFor(weekStart, day),
    fromDate: movable.date,
  });
  return { ok: true, weekStart, day, snapshot };
}

/** Undo a skip by restoring the pre-skip snapshot. */
export function unskipDay(state, day, weekStartISO, snapshot) {
  return restoreScheduleEntry(state, day, weekStartISO, snapshot);
}

/** Restore a skipped day without a saved snapshot (reload-safe). */
export function clearSkip(state, day, weekStartISO) {
  const meta = scheduleEntryMeta(state, weekStartISO, day);
  if (!meta || meta.status !== 'skipped') return false;
  const metaMap = state.weekScheduleMeta?.[weekStartISO];
  const original = defaultDateFor(weekStartISO, day);
  const dateMap = state.weekSchedule?.[weekStartISO];
  const wasMoved = isObject(dateMap) && !!dateMap[day] && dateMap[day] !== original;
  if (isObject(metaMap)) {
    if (wasMoved) metaMap[day].status = 'moved';
    else delete metaMap[day];
  }
  if (isObject(dateMap) && !wasMoved) delete dateMap[day];
  clearWeekIfEmpty(state, weekStartISO);
  return true;
}

/** Find a free scheduling date after `fromDate` (up to 21 days), same/next week. */
export function nextFreeDate(state, program, day, options = {}) {
  const today = normalizedToday(options.today);
  const sourceWeekStart = options.weekStart
    ? startOfProgramWeek(localDayKey(options.weekStart))
    : (today ? startOfProgramWeek(today) : null);
  if (!sourceWeekStart) return null;
  const isDateLogged = options.isDateLogged || (() => false);
  const start = scheduledDateFor(state, sourceWeekStart, day) || defaultDateFor(sourceWeekStart, day);
  for (let offset = 1; offset <= 21; offset += 1) {
    const date = addDaysISO(start, offset);
    if (!date || date < today) continue;
    if (isDateLogged(date)) continue;
    if (scheduledDayForDate(state, program, date)) continue;
    // A skipped source day is not considered free; any moved/extra target is.
    if (state?.weekScheduleExtras?.[startOfProgramWeek(date)]?.some((extra) =>
      extra?.date === date && scheduleStampMatches(state, extra))) continue;
    return date;
  }
  return null;
}

/**
 * Postpone a planned day to the next free date (possibly in the next calendar
 * week). Stored under the source week with a postponed stamp so the old date is
 * rest and the target date owns the plan.
 */
export function postponeDay(state, program, day, options = {}) {
  const today = normalizedToday(options.today);
  const weekStart = today ? startOfProgramWeek(today) : null;
  const requestedWeekStart = options.weekStart ? startOfProgramWeek(localDayKey(options.weekStart)) : weekStart;
  if (!weekStart || !requestedWeekStart || !SCHEDULE_DAYS.includes(day)) return { ok: false, reason: 'Invalid day' };
  if (requestedWeekStart < weekStart) return { ok: false, reason: 'Past weeks cannot be postponed' };
  const movable = movableDay(state, program, day, requestedWeekStart);
  if (!movable.ok) return { ok: false, reason: movable.reason };
  const target = nextFreeDate(state, program, day, {
    today, isDateLogged: options.isDateLogged, weekStart: requestedWeekStart,
  });
  if (!target) return { ok: false, reason: 'No free day in the next 3 weeks' };
  const snapshot = captureScheduleEntry(state, day, requestedWeekStart);
  const schedule = ensureSchedule(state);
  if (!schedule) return { ok: false, reason: 'Could not save the postponement' };
  const previous = schedule[requestedWeekStart]?.[day] || null;
  if (!isObject(schedule[requestedWeekStart])) schedule[requestedWeekStart] = {};
  schedule[requestedWeekStart][day] = target;
  setMoveMeta(state, program, requestedWeekStart, day, {
    status: 'postponed',
    originalDate: scheduleEntryMeta(state, requestedWeekStart, day)?.originalDate || defaultDateFor(requestedWeekStart, day),
    fromDate: movable.date,
  });
  return { ok: true, weekStart: requestedWeekStart, day, date: target, previous, snapshot };
}

/** Extra planned sessions copied onto a date (multiple sessions per day). */
export function scheduleExtrasForDate(state, program, dateISO) {
  const date = localDayKey(dateISO);
  if (!date) return [];
  const weekStart = startOfProgramWeek(date);
  const list = state?.weekScheduleExtras?.[weekStart];
  if (!Array.isArray(list)) return [];
  return list.filter((extra) => isObject(extra) && extra.date === date
    && scheduleStampMatches(state, extra)
    && (!extra.programId || !program?.id || extra.programId === program.id));
}

export function scheduleExtrasForWeek(state, program, weekStartISO) {
  const list = state?.weekScheduleExtras?.[weekStartISO];
  if (!Array.isArray(list)) return [];
  return list.filter((extra) => isObject(extra)
    && scheduleStampMatches(state, extra)
    && (!extra.programId || !program?.id || extra.programId === program.id));
}

/**
 * Copy a planned day's session to a date as an extra planned session.
 * Does not overwrite the source or existing sessions.
 */
export function copyDayToDate(state, program, day, targetDate, options = {}) {
  const target = localDayKey(targetDate);
  const today = normalizedToday(options.today);
  if (!target || !SCHEDULE_DAYS.includes(day) || !hasPlan(program, day)) return { ok: false, reason: 'No workout planned' };
  if (target < today) return { ok: false, reason: 'Choose today or later' };
  const targetWeek = startOfProgramWeek(target);
  if (!targetWeek) return { ok: false, reason: 'Invalid date' };
  const sourceWeekStart = options.weekStart ? startOfProgramWeek(localDayKey(options.weekStart)) : targetWeek;
  const sourceWeekNumber = Math.max(1, Math.round(Number(options.weekNumber) || 1));
  const snapshot = buildCopySnapshot(program, sourceWeekNumber, day);
  const extras = ensureExtras(state);
  if (!extras) return { ok: false, reason: 'Could not save the copied session' };
  if (!Array.isArray(extras[targetWeek])) extras[targetWeek] = [];
  if (extras[targetWeek].some((extra) => extra?.sourceDay === day && extra?.date === target
    && scheduleStampMatches(state, extra))) {
    return { ok: false, reason: 'Already copied to that date' };
  }
  const id = `copy_${Date.now().toString(36)}_${secureRandomSuffix(6)}`;
  const stamp = currentStamp(state, program);
  const extra = {
    id, sourceDay: day, sourceWeekStart, sourceWeekNumber, date: target,
    title: snapshot.day?.title || 'Workout',
    snapshot,
    activationId: stamp.activationId, programId: stamp.programId,
    createdAt: new Date().toISOString(),
  };
  extras[targetWeek].push(extra);
  return { ok: true, id, weekStart: targetWeek, extra };
}

/** Replace an existing copied session's independent snapshot (used by Edit copy). */
export function updateExtraSession(state, weekStartISO, id, patch = {}) {
  const list = state?.weekScheduleExtras?.[weekStartISO];
  if (!Array.isArray(list)) return null;
  const extra = list.find((entry) => entry?.id === id);
  if (!extra) return null;
  if (typeof patch.title === 'string' && patch.title.trim()) extra.title = patch.title.trim().slice(0, 90);
  if (patch.snapshot && typeof patch.snapshot === 'object') extra.snapshot = JSON.parse(JSON.stringify(patch.snapshot));
  return extra;
}

export function removeExtraSession(state, weekStartISO, id) {
  const list = state?.weekScheduleExtras?.[weekStartISO];
  if (!Array.isArray(list)) return false;
  const next = list.filter((extra) => extra?.id !== id);
  if (next.length === list.length) return false;
  if (next.length) state.weekScheduleExtras[weekStartISO] = next;
  else delete state.weekScheduleExtras[weekStartISO];
  return true;
}

/** Remove all stale move/meta/extras belonging to another activation/program. */
export function pruneStaleScheduleEntries(state) {
  if (!isObject(state)) return { removed: 0 };
  let removed = 0;
  if (isObject(state.weekScheduleMeta)) {
    for (const [weekStart, days] of Object.entries(state.weekScheduleMeta)) {
      if (!isObject(days)) { delete state.weekScheduleMeta[weekStart]; continue; }
      for (const [day, meta] of Object.entries(days)) {
        if (!scheduleStampMatches(state, meta)) {
          delete days[day];
          if (isObject(state.weekSchedule?.[weekStart])) delete state.weekSchedule[weekStart][day];
          removed += 1;
        }
      }
      if (!Object.keys(days).length) delete state.weekScheduleMeta[weekStart];
      if (isObject(state.weekSchedule?.[weekStart]) && !Object.keys(state.weekSchedule[weekStart]).length) {
        delete state.weekSchedule[weekStart];
      }
    }
  }
  if (isObject(state.weekScheduleExtras)) {
    for (const [weekStart, list] of Object.entries(state.weekScheduleExtras)) {
      if (!Array.isArray(list)) { delete state.weekScheduleExtras[weekStart]; continue; }
      const kept = list.filter((extra) => scheduleStampMatches(state, extra));
      removed += list.length - kept.length;
      if (kept.length) state.weekScheduleExtras[weekStart] = kept;
      else delete state.weekScheduleExtras[weekStart];
    }
  }
  return { removed };
}
