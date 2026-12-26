// @ts-check
// =============================================================================
// ADAPTIVE SCHEDULING (js/schedule/adaptive.js)
//
// Extends the existing week scheduler with athlete availability and realistic
// missed-session options. Pure/read-only preview model; mutations go through
// `applySchedulePlan` and are fully undoable through its snapshot.
//
// WHAT IT NEVER DOES
//   • Never silently reschedules a workout — every change is a previewed plan.
//   • Never touches logged sets, completed sessions, activation identity,
//     progression/deload state or archived history.
//   • Never advances progression because a session was missed.
//   • Fixed activities (programmed runs, user commitments) are anchors: a
//     missed lifting session can move around them but never displaces them.
//
// STORAGE (additive; no schema migration)
//   settings.schedulePreferences = {
//     scheduleType: 'fixed'|'flexible'|'rotating'|'hybrid',
//     preferredDays: string[], unavailableDays: string[], recoveryDays: string[],
//     rotatingOffset: number,
//     fixedCommitments: [{ id, label, day }]
//   }
//   Timetable writes reuse the existing `state.weekSchedule` /
//   `state.weekScheduleMeta` owners in js/schedule/week.js.
// =============================================================================
import {
  addDaysISO, daysBetween, localDayKey, startOfProgramWeek, todayKey,
} from '../dates.js';
import {
  SCHEDULE_DAYS, defaultDateFor, hasPlan, movableDay,
  scheduledDateFor, scheduleStampMatches, weekMoves,
} from './week.js';
import { classifyPlannedSession } from '../workout/planned-session.js';
import { evaluateSessionCompletion } from '../workout/completion-policy.js';
import { programWeekStartISO, activationPlanStartDate, isBeforeActivationPlanStart } from '../programs/plan-dates.js';
import { dayBlueprintForWeek } from '../programs/week-overrides.js';

export const SCHEDULE_TYPES = Object.freeze(['fixed', 'flexible', 'rotating', 'hybrid']);
export const SCHEDULE_TYPE_LABELS = Object.freeze({
  fixed: 'Fixed weekly',
  flexible: 'Flexible',
  rotating: 'Rotating',
  hybrid: 'Hybrid (fixed runs + flexible lifts)',
});
export const MISSED_OPTION_LABELS = Object.freeze({
  'complete-today': 'Complete today',
  'move-date': 'Move to another day',
  'shift-remaining': 'Shift remaining sessions',
  skip: 'Skip this occurrence',
  continue: 'Keep the existing schedule',
  resume: 'Continue unfinished workout',
});
export { SCHEDULE_DAYS };
export const MAX_FIXED_COMMITMENTS = 12;
export const MAX_COMMITMENT_LABEL = 60;

const DAY_LABELS = Object.freeze({
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday',
  fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
});
const TODAY_LOOKAHEAD_DAYS = 13;

function entryAction(entry) {
  return String(entry && typeof entry === 'object' ? entry.action || '' : '');
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanDays(value) {
  const list = Array.isArray(value) ? value : [];
  const out = [];
  for (const raw of list) {
    const day = String(raw || '').trim().toLowerCase();
    if (!SCHEDULE_DAYS.includes(day) || out.includes(day)) continue;
    out.push(day);
  }
  return out;
}

/** @param {unknown} raw */
export function normalizeSchedulePreferences(raw) {
  const source = isObject(raw) ? /** @type {any} */ (raw) : {};
  const scheduleType = SCHEDULE_TYPES.includes(source.scheduleType) ? source.scheduleType : 'fixed';
  const fixedCommitments = [];
  const seen = new Set();
  for (const entry of Array.isArray(source.fixedCommitments) ? source.fixedCommitments : []) {
    if (fixedCommitments.length >= MAX_FIXED_COMMITMENTS) break;
    if (!isObject(entry)) continue;
    const day = String(entry.day || '').trim().toLowerCase();
    const label = String(entry.label || '').trim().slice(0, MAX_COMMITMENT_LABEL);
    if (!SCHEDULE_DAYS.includes(day) || !label) continue;
    const id = String(entry.id || '').trim().slice(0, 40) || `cm_${day}_${fixedCommitments.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    fixedCommitments.push({ id, label, day });
  }
  const offset = Number.parseInt(String(source.rotatingOffset ?? 0), 10);
  return {
    scheduleType,
    preferredDays: cleanDays(source.preferredDays),
    unavailableDays: cleanDays(source.unavailableDays),
    recoveryDays: cleanDays(source.recoveryDays),
    rotatingOffset: Number.isFinite(offset) ? ((offset % 7) + 7) % 7 : 0,
    fixedCommitments,
  };
}

/** Read persisted preferences without mutating state. @param {any} state */
export function readSchedulePreferences(state) {
  return normalizeSchedulePreferences(state?.settings?.schedulePreferences);
}

/** Persist normalized preferences on the one settings owner. @param {any} state @param {unknown} prefs */
export function writeSchedulePreferences(state, prefs) {
  if (!state) return null;
  if (!state.settings || typeof state.settings !== 'object') state.settings = {};
  state.settings.schedulePreferences = normalizeSchedulePreferences(prefs);
  return state.settings.schedulePreferences;
}

/**
 * Validate preferences and return plain-language conflicts. Never throws.
 * @param {any} prefsInput
 */
export function validateSchedulePreferences(prefsInput) {
  const prefs = normalizeSchedulePreferences(prefsInput);
  const errors = [];
  const warnings = [];
  if (prefs.scheduleType === 'rotating' && prefs.preferredDays.length < 2) {
    warnings.push('Rotating schedules work best with at least two preferred training days.');
  }
  const unavailable = new Set(prefs.unavailableDays);
  const usablePreferred = prefs.preferredDays.filter((day) => !unavailable.has(day));
  if (prefs.preferredDays.length && !usablePreferred.length) {
    errors.push('Every preferred training day is marked unavailable.');
  }
  for (const commitment of prefs.fixedCommitments) {
    if (unavailable.has(commitment.day)) {
      errors.push(`${commitment.label} is on ${DAY_LABELS[commitment.day]}, which is marked unavailable.`);
    }
  }
  const allDays = new Set([...prefs.preferredDays, ...prefs.unavailableDays]);
  if (allDays.size === 7 && prefs.unavailableDays.length > 0 && usablePreferred.length === 0) {
    errors.push('No training day is available with these preferences.');
  }
  return { ok: errors.length === 0, errors, warnings, prefs };
}

function dayName(day) {
  return DAY_LABELS[day] || String(day || '');
}

function commitmentForDay(prefs, day) {
  return prefs.fixedCommitments.find((entry) => entry.day === day) || null;
}

/**
 * Weekday-rotation assignment for a rotating/hybrid plan. Given the planned
 * slots of a program week, map each flexible slot onto an available preferred
 * day, rotating by week number + offset. Fixed slots keep their authored day.
 * @param {{ state:any, program:any, weekNumber:number, prefs?:any }} input
 */
export function rotatedSlotDates({ state, program, weekNumber, prefs: prefsInput }) {
  const prefs = prefsInput ? normalizeSchedulePreferences(prefsInput) : readSchedulePreferences(state);
  const weekStart = programWeekStartISO(state, weekNumber) || startOfProgramWeek(localDayKey(new Date()));
  if (!weekStart || !program) return { weekStart, assignments: {} };
  const unavailable = new Set(prefs.unavailableDays);
  const recovery = new Set(prefs.recoveryDays);
  const preferred = prefs.preferredDays.length
    ? prefs.preferredDays.filter((day) => !unavailable.has(day))
    : SCHEDULE_DAYS.filter((day) => !unavailable.has(day) && !recovery.has(day));
  const pool = preferred.length ? preferred : SCHEDULE_DAYS.filter((day) => !unavailable.has(day));
  /** @type {Record<string, { date:string, fixed:boolean, reason:string }>} */
  const assignments = {};
  const used = new Set();
  const slots = SCHEDULE_DAYS.filter((day) => hasPlan(program, day)).map((day) => {
    const blueprint = dayBlueprintForWeek(program, weekNumber, day) || program?.days?.[day] || {};
    const kind = classifyPlannedSession(blueprint);
    const commitment = commitmentForDay(prefs, day);
    const fixed = kind.hasRun || !!commitment;
    return { day, fixed, title: blueprint?.title || dayName(day) };
  });
  // Fixed activities keep their authored weekday/date.
  for (const slot of slots.filter((entry) => entry.fixed)) {
    const date = defaultDateFor(weekStart, slot.day);
    if (!date) continue;
    assignments[slot.day] = {
      date,
      fixed: true,
      reason: slot.fixed && slot.title
        ? `${slot.title} is a fixed activity and stays on ${dayName(slot.day)}`
        : `Fixed activity on ${dayName(slot.day)}`,
    };
    used.add(slot.day);
  }
  const flexible = slots.filter((entry) => !entry.fixed);
  if (!flexible.length) return { weekStart, assignments };
  if (prefs.scheduleType === 'fixed' || prefs.scheduleType === 'flexible') {
    for (const slot of flexible) {
      const date = defaultDateFor(weekStart, slot.day);
      if (date) assignments[slot.day] = { date, fixed: false, reason: 'Fixed weekly schedule' };
    }
    return { weekStart, assignments };
  }
  // Rotating/hybrid: stable rotation of flexible slots across the free pool.
  const freePool = pool.filter((day) => !used.has(day));
  const rotation = freePool.length ? freePool : SCHEDULE_DAYS.filter((day) => !used.has(day));
  if (!rotation.length) {
    for (const slot of flexible) {
      const date = defaultDateFor(weekStart, slot.day);
      if (date) assignments[slot.day] = { date, fixed: false, reason: 'No alternate training day available; kept on authored day' };
    }
    return { weekStart, assignments };
  }
  const shift = (Math.max(1, weekNumber) - 1 + prefs.rotatingOffset) % rotation.length;
  flexible.forEach((slot, index) => {
    const targetDay = rotation[(index + shift) % rotation.length];
    const date = defaultDateFor(weekStart, targetDay);
    if (!date) return;
    assignments[slot.day] = {
      date,
      fixed: false,
      reason: targetDay === slot.day
        ? 'Rotating schedule (this week)'
        : `Rotating schedule moves this session from ${dayName(slot.day)} to ${dayName(targetDay)}`,
    };
  });
  return { weekStart, assignments };
}

/**
 * Effective planned date for a program day in a week, taking explicit moves
 * (weekSchedule) first, then rotating preferences, then authored weekday.
 * @param {any} state @param {any} program @param {number} weekNumber @param {string} day
 * @param {any} [prefsInput]
 */
export function effectiveDateForSlot(state, program, weekNumber, day, prefsInput = null) {
  if (!program || !SCHEDULE_DAYS.includes(day) || !hasPlan(program, day)) return null;
  const prefs = prefsInput ? normalizeSchedulePreferences(prefsInput) : readSchedulePreferences(state);
  const weekStart = programWeekStartISO(state, weekNumber)
    || startOfProgramWeek(localDayKey(new Date()));
  if (!weekStart) return null;
  const rotation = rotatedSlotDates({ state, program, weekNumber, prefs });
  const rotatedDate = rotation.assignments[day]?.date || defaultDateFor(weekStart, day);
  // Explicit persisted move owns the date when not stale/skipped.
  const meta = state?.weekScheduleMeta?.[weekStart]?.[day];
  const stampOk = !meta || scheduleStampMatches(state, meta);
  const rawMoved = weekMoves(state, weekStart)[day] || scheduledDateFor(state, weekStart, day);
  if (stampOk && rawMoved && rawMoved !== defaultDateFor(weekStart, day)) return rawMoved;
  return rotatedDate;
}

function dateOfSlot(state, program, weekNumber, day, prefs) {
  const weekStart = programWeekStartISO(state, weekNumber) || startOfProgramWeek(localDayKey(new Date()));
  const explicit = weekStart ? scheduledDateFor(state, weekStart, day) : null;
  // Explicit overrides win over rotation when present.
  if (weekStart && weekMoves(state, weekStart)[day]) return explicit;
  return effectiveDateForSlot(state, program, weekNumber, day, prefs);
}

function skippedFor(state, weekStart, day) {
  const meta = state?.weekScheduleMeta?.[weekStart]?.[day];
  return !!meta && scheduleStampMatches(state, meta) && meta.status === 'skipped';
}

function isoWeekday(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  return SCHEDULE_DAYS[(new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() + 6) % 7];
}

/**
 * Build the working week model: ordered planned sessions with actual dates,
 * statusx and why a day is fixed/flexible. Used by UI and missed logic.
 * @param {{ state:any, program:any, weekNumber?:number, today?:string, prefs?:any }} input
 */
export function buildAdaptiveWeekPlan({ state, program, weekNumber = null, today = null, prefs: prefsInput = null }) {
  const prefs = prefsInput ? normalizeSchedulePreferences(prefsInput) : readSchedulePreferences(state);
  const currentWeek = Math.max(1, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1);
  const week = weekNumber == null ? currentWeek : Math.max(1, Number.parseInt(String(weekNumber), 10) || 1);
  const todayISO = localDayKey(today || new Date()) || todayKey();
  const weekStart = programWeekStartISO(state, week) || startOfProgramWeek(todayISO);
  const weekKey = String(week);
  const unavailable = new Set(prefs.unavailableDays);
  const recovery = new Set(prefs.recoveryDays);
  const slots = [];
  if (!program) return { weekNumber: week, weekStart, today: todayISO, slots, conflicts: [] };
  const weekData = state?.weeks?.[weekKey] || null;
  for (const day of SCHEDULE_DAYS) {
    const blueprint = dayBlueprintForWeek(program, week, day) || program?.days?.[day];
    if (!blueprint || !hasPlan(program, day)) continue;
    const kind = classifyPlannedSession(blueprint);
    const commitment = commitmentForDay(prefs, day);
    const fixed = kind.hasRun || !!commitment;
    const date = dateOfSlot(state, program, week, day, prefs);
    const skipped = weekStart ? skippedFor(state, weekStart, day) : false;
    const beforeActivation = !!date && isBeforeActivationPlanStart(state, date);
    let completion = null;
    try {
      completion = evaluateSessionCompletion(state, program, weekKey, day);
    } catch { completion = null; }
    const logged = !!completion?.anyLogged;
    const finished = !!completion?.finished;
    const movedHere = !!date && !!weekData && weekData.dates?.[day] && localDayKey(weekData.dates[day]) === date;
    const stateLabel = skipped ? 'skipped'
      : finished ? 'finished'
        : logged ? 'in_progress'
          : (date && date < todayISO && !beforeActivation ? 'missed' : 'planned');
    const reasons = [];
    if (kind.hasRun) reasons.push('Fixed run / endurance activity');
    if (commitment) reasons.push(`Fixed commitment: ${commitment.label}`);
    if (unavailable.has(day) && !fixed) reasons.push('Marked unavailable');
    if (recovery.has(day) && !fixed) reasons.push('Optional recovery day');
    if (prefs.scheduleType === 'rotating' && !fixed) reasons.push('Rotating schedule');
    if (prefs.scheduleType === 'hybrid' && !fixed) reasons.push('Flexible lifting day around fixed activities');
    if (prefs.scheduleType === 'fixed') reasons.push('Fixed weekly schedule');
    slots.push({
      day, weekKey, weekNumber: week, weekStart,
      title: blueprint?.title || dayName(day),
      date,
      fixed,
      fixedReason: fixed
        ? (commitment ? `Fixed commitment: ${commitment.label}` : 'Fixed run / endurance activity')
        : '',
      kind,
      skipped,
      beforeActivation,
      logged,
      finished,
      completion,
      moved: !!weekStart && weekMoves(state, weekStart)[day] === date
        && date !== defaultDateFor(weekStart, day),
      movedHere,
      status: stateLabel,
      unavailable: unavailable.has(day) && !fixed,
      recovery: recovery.has(day) && !fixed,
      reasons,
      preferred: prefs.preferredDays.length === 0 || prefs.preferredDays.includes(isoWeekday(date || '') || day),
    });
  }
  // Schedule pressure: more planned sessions than available days, or sessions
  // placed on unavailable/recovery days without being fixed.
  const conflicts = [];
  if (prefs.preferredDays.length && slots.some((slot) => !slot.fixed && !prefs.preferredDays.includes(isoWeekday(slot.date || '')) && !slot.unavailable)) {
    const outside = slots.filter((slot) => !slot.fixed && !prefs.preferredDays.includes(isoWeekday(slot.date || '')));
    if (outside.length) {
      conflicts.push({
        code: 'outside-preferred-days',
        message: `${outside.length} session${outside.length === 1 ? '' : 's'} fall${outside.length === 1 ? 's' : ''} outside your preferred training days.`,
      });
    }
  }
  const unavailableSlots = slots.filter((slot) => slot.unavailable);
  if (unavailableSlots.length) {
    conflicts.push({
      code: 'unavailable-day',
      message: `${unavailableSlots.map((slot) => dayName(slot.day)).join(', ')} ${unavailableSlots.length === 1 ? 'is' : 'are'} marked unavailable but still hold a planned session.`,
    });
  }
  const availableCount = SCHEDULE_DAYS.filter((day) => !unavailable.has(day)).length;
  const flexibleCount = slots.filter((slot) => !slot.fixed).length;
  if (flexibleCount > availableCount) {
    conflicts.push({
      code: 'squeezed',
      message: `${flexibleCount} flexible sessions need to fit into ${availableCount} available day${availableCount === 1 ? '' : 's'}.`,
    });
  }
  return { weekNumber: week, weekStart, today: todayISO, slots, conflicts, preferences: prefs };
}

/**
 * All active-program sessions due today or earlier that were not logged, plus
 * unfinished sessions from an earlier date. Read-only; no session is moved.
 * @param {{ state:any, program:any, today?:string, lookbackDays?:number }} input
 */
export function findMissedSessions({ state, program, today = null, lookbackDays = 21 }) {
  if (!state || !program) return { today: localDayKey(today || new Date()), sessions: [], unfinished: [] };
  const todayISO = localDayKey(today || new Date()) || todayKey();
  const currentWeek = Math.max(1, Number.parseInt(String(state.currentWeek || '1'), 10) || 1);
  const totalWeeks = Math.max(1, Number.parseInt(String(program.totalWeeks || program.durationWeeks || 12), 10) || 12);
  const minWeek = Math.max(1, currentWeek - Math.ceil(Math.max(0, Number(lookbackDays) || 0) / 7));
  const maxWeek = Math.min(totalWeeks + 1, currentWeek + 1);
  const prefs = readSchedulePreferences(state);
  const sessions = [];
  const unfinished = [];
  const seenDates = new Set();
  for (let week = minWeek; week <= maxWeek; week += 1) {
    const weekPlan = buildAdaptiveWeekPlan({ state, program, weekNumber: week, today: todayISO, prefs });
    for (const slot of weekPlan.slots) {
      if (!slot.date || slot.skipped || slot.finished) continue;
      if (slot.beforeActivation || isBeforeActivationPlanStart(state, slot.date)) continue;
      if (slot.logged) {
        if (slot.date < todayISO && !slot.completion?.finished) {
          unfinished.push({ ...slot, carried: true, daysOverdue: Math.max(1, daysBetween(slot.date, todayISO) || 1) });
        }
        continue;
      }
      if (slot.date >= todayISO) continue;
      // De-duplicate a date already counted from another week's slot.
      if (seenDates.has(`${slot.weekKey}:${slot.day}`)) continue;
      seenDates.add(`${slot.weekKey}:${slot.day}`);
      sessions.push({
        ...slot,
        missed: true,
        daysMissed: Math.max(1, daysBetween(slot.date, todayISO) || 1),
      });
    }
  }
  sessions.sort((a, b) => a.date.localeCompare(b.date) || SCHEDULE_DAYS.indexOf(a.day) - SCHEDULE_DAYS.indexOf(b.day));
  unfinished.sort((a, b) => a.date.localeCompare(b.date));
  return { today: todayISO, sessions, unfinished, prefs };
}

function occupiedDates(state, program, todayISO) {
  const occupied = new Set();
  const currentWeek = Math.max(1, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1);
  const totalWeeks = Math.max(1, Number.parseInt(String(program?.totalWeeks || program?.durationWeeks || 12), 10) || 12);
  const prefs = readSchedulePreferences(state);
  for (let week = currentWeek; week <= Math.min(totalWeeks, currentWeek + 2); week += 1) {
    const plan = buildAdaptiveWeekPlan({ state, program, weekNumber: week, today: todayISO, prefs });
    for (const slot of plan.slots) {
      if (!slot.date || slot.skipped) continue;
      occupied.add(`${slot.weekKey}:${slot.day}`);
      if (!slot.fixed) {
        // A date is free only if no other active planned/logged session is on it.
        occupied.add(`date:${slot.date}`);
      }
    }
  }
  return occupied;
}

function isDateFree(state, program, date, { todayISO, movingDays = new Set(), ignoreFixedDate = false } = /** @type {any} */ ({})) {
  if (!date || date < todayISO) return false;
  const currentWeek = Math.max(1, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1);
  const totalWeeks = Math.max(1, Number.parseInt(String(program?.totalWeeks || program?.durationWeeks || 12), 10) || 12);
  const prefs = readSchedulePreferences(state);
  for (let week = currentWeek; week <= Math.min(totalWeeks, currentWeek + 2); week += 1) {
    const plan = buildAdaptiveWeekPlan({ state, program, weekNumber: week, today: todayISO, prefs });
    for (const slot of plan.slots) {
      if (!slot.date || slot.skipped) continue;
      if (movingDays.has(`${slot.weekKey}:${slot.day}`)) continue;
      if (slot.date === date) {
        if (ignoreFixedDate && slot.fixed && slot.kind?.hasRun) continue;
        return false;
      }
    }
  }
  // Logged activity on that date also occupies it.
  for (const week of Object.values(state?.weeks || {})) {
    if (!week || typeof week !== 'object' || week.sessionId) continue;
    for (const day of SCHEDULE_DAYS) {
      if (localDayKey(week?.dates?.[day]) === date) {
        try {
          if (evaluateSessionCompletion(state, program, Object.keys(state.weeks).find((key) => state.weeks[key] === week), day).anyLogged) return false;
        } catch { /* ignore malformed */ }
      }
    }
  }
  return true;
}

function slotKey(slot) {
  return `${slot.weekKey}:${slot.day}`;
}

/**
 * Build deterministic options for a missed/unfinished session. Each option has
 * a previewable `adjustments` list. Nothing is applied here.
 * @param {{ state:any, program:any, session:any, today?:string }} input
 */
export function buildMissedOptions({ state, program, session, today = null }) {
  if (!session || !program) return [];
  const todayISO = localDayKey(today || new Date()) || todayKey();
  const prefs = readSchedulePreferences(state);
  const unavailable = new Set(prefs.unavailableDays);
  const recovery = new Set(prefs.recoveryDays);
  const options = [];

  if (session.logged && !session.finished) {
    options.push({
      id: 'resume',
      label: MISSED_OPTION_LABELS.resume,
      available: true,
      preview: {
        summary: 'Continue the same workout record on the day it started. Logged sets are kept; no duplicate session is created.',
        changes: [],
        preservesHistory: true,
        note: `Started ${session.date} · ${session.progressLabel || 'work in progress'}`,
      },
      adjustments: [],
    });
    options.push({
      id: 'continue',
      label: MISSED_OPTION_LABELS.continue,
      available: true,
      preview: {
        summary: 'Keep the existing schedule and finish the unfinished workout when you are ready.',
        changes: [],
        preservesHistory: true,
      },
      adjustments: [],
    });
    return options;
  }

  const isFixed = session.fixed === true;
  if (isFixed) {
    return [{
      id: 'continue',
      label: MISSED_OPTION_LABELS.continue,
      available: true,
      preview: {
        summary: `${session.title} is a fixed activity (${session.fixedReason || 'run / commitment'}). Fixed activities are not silently moved onto another day.`,
        changes: [],
        preservesHistory: true,
        note: 'Reschedule it yourself only if the event date actually changed.',
      },
      adjustments: [],
    }];
  }

  const currentKey = slotKey(session);
  // Today option: today must be free (or already this session).
  const todayFree = session.date === todayISO
    || isDateFree(state, program, todayISO, { todayISO, movingDays: new Set([currentKey]) });
  const todayOnRecovery = recovery.has(isoWeekday(todayISO) || '');
  options.push({
    id: 'complete-today',
    label: MISSED_OPTION_LABELS['complete-today'],
    available: !!todayFree,
    disabledReason: todayFree ? '' : 'Today already has a scheduled or logged session.',
    adjustments: todayFree && session.date !== todayISO ? [{
      day: session.day, weekKey: session.weekKey, weekStart: session.weekStart,
      action: 'move', date: todayISO, from: session.date,
      reason: todayOnRecovery
        ? 'Complete today (today is an optional recovery day)'
        : 'Complete today instead of missing it',
      fixed: false,
    }] : [],
    preview: todayFree
      ? {
        summary: session.date === todayISO
          ? 'This session is already on today.'
          : `Move ${session.title} from ${session.date} to today (${todayISO}).${todayOnRecovery ? ' Today is marked as an optional recovery day.' : ''}`,
        changes: session.date === todayISO ? [] : [{
          day: session.day, from: session.date, to: todayISO,
          reason: 'Complete today',
        }],
        preservesHistory: true,
        impossible: false,
      }
      : {
        summary: 'Today already has another session. Choose another day or shift the remaining sessions.',
        changes: [], preservesHistory: true, impossible: true,
      },
  });

  // Individual move dates: next 14 days free, avoiding unavailable/recovery and fixed days.
  const candidates = [];
  const searchStart = todayISO;
  for (let offset = 0; offset <= TODAY_LOOKAHEAD_DAYS; offset += 1) {
    const date = addDaysISO(searchStart, offset);
    if (!date || date === session.date) continue;
    if (!isDateFree(state, program, date, { todayISO, movingDays: new Set([currentKey]) })) continue;
    const weekday = isoWeekday(date) || '';
    if (unavailable.has(weekday)) continue;
    const fixedComp = commitmentForDay(prefs, weekday);
    const onRecovery = recovery.has(weekday);
    const preferred = prefs.preferredDays.length === 0 || prefs.preferredDays.includes(weekday);
    candidates.push({
      date, weekday, onRecovery, preferred,
      fixedCommitment: fixedComp?.label || '',
    });
  }
  // Rank preferred, non-recovery dates first; keep chronological within tiers.
  candidates.sort((a, b) =>
    Number(a.onRecovery) - Number(b.onRecovery)
    || Number(!a.preferred) - Number(!b.preferred)
    || a.date.localeCompare(b.date));
  const moveTargets = candidates.slice(0, 5);
  options.push({
    id: 'move-date',
    label: MISSED_OPTION_LABELS['move-date'],
    available: moveTargets.length > 0,
    disabledReason: moveTargets.length ? '' : 'No free training day is available in the next two weeks.',
    targets: moveTargets,
    adjustments: [],
    preview: {
      summary: moveTargets.length
        ? `Choose a free day for ${session.title}.`
        : 'No free day is available in the next two weeks without displacing another session.',
      changes: [], preservesHistory: true, impossible: !moveTargets.length,
    },
  });

  // Shift remaining flexible sessions forward in sequence around fixed anchors.
  const shift = buildShiftRemaining({ state, program, session, todayISO, prefs });
  options.push({
    id: 'shift-remaining',
    label: MISSED_OPTION_LABELS['shift-remaining'],
    available: shift.ok,
    disabledReason: shift.reason || '',
    adjustments: shift.adjustments,
    preview: {
      summary: shift.summary,
      changes: shift.changes,
      preservesHistory: true,
      impossible: !shift.ok,
      notes: shift.notes,
    },
  });

  // Skip this occurrence without deleting anything or advancing progression.
  options.push({
    id: 'skip',
    label: MISSED_OPTION_LABELS.skip,
    available: true,
    adjustments: [{
      day: session.day, weekKey: session.weekKey, weekStart: session.weekStart,
      action: 'skip', date: session.date, from: session.date,
      reason: 'Mark this occurrence skipped for this program week; no sets, records or progression change.',
      fixed: false,
    }],
    preview: {
      summary: `Skip ${session.title} for this week only. Completed history stays untouched and progression will not advance for the missed session.`,
      changes: [{
        day: session.day, from: session.date, to: null, kind: 'skip',
        reason: 'Skip this occurrence',
      }],
      preservesHistory: true,
      progressionUnchanged: true,
    },
  });

  options.push({
    id: 'continue',
    label: MISSED_OPTION_LABELS.continue,
    available: true,
    adjustments: [],
    preview: {
      summary: 'Keep the existing schedule unchanged. The missed session is not moved or deleted.',
      changes: [], preservesHistory: true,
    },
  });
  return options;
}

/**
 * Shift this missed session and subsequent movable sessions forward into free
 * dates, preserving order and never displacing fixed activities or logged work.
 */
function buildShiftRemaining({ state, program, session, todayISO, prefs }) {
  const currentWeekNumber = Math.max(1, Number.parseInt(String(state?.currentWeek || session.weekKey || '1'), 10) || 1);
  const totalWeeks = Math.max(1, Number.parseInt(String(program?.totalWeeks || program?.durationWeeks || 12), 10) || 12);
  const maxWeek = Math.min(totalWeeks, currentWeekNumber + 2);
  const horizonEnd = addDaysISO(session.weekStart || session.date, 13);
  /** @type {any[]} */
  const allSlots = [];
  for (let week = currentWeekNumber; week <= maxWeek; week += 1) {
    const plan = buildAdaptiveWeekPlan({ state, program, weekNumber: week, today: todayISO, prefs });
    for (const slot of plan.slots) {
      if (!slot.date || slot.skipped) continue;
      if (slot.kind?.isRest) continue;
      allSlots.push({ ...slot, weekStart: plan.weekStart });
    }
  }
  // Shift the missed session and the remaining flexible sessions of ITS
  // program week, in sequence. Other weeks' sessions and all fixed activities
  // remain where they are; a spill may use a free date in the following week
  // but never displaces an existing session.
  const ordered = allSlots
    .filter((slot) => slot.weekKey === session.weekKey
      && !slot.logged && !slot.finished && !slot.fixed
      && (slot.day === session.day || SCHEDULE_DAYS.indexOf(slot.day) >= SCHEDULE_DAYS.indexOf(session.day)))
    .sort((a, b) => SCHEDULE_DAYS.indexOf(a.day) - SCHEDULE_DAYS.indexOf(b.day));
  if (!ordered.length) {
    return { ok: false, reason: 'There are no flexible remaining sessions to shift.', adjustments: [], changes: [], summary: '', notes: [] };
  }
  const unavailable = new Set(prefs.unavailableDays);
  const recovery = new Set(prefs.recoveryDays);
  const movingKeys = new Set(ordered.map(slotKey));
  const occupied = new Set();
  for (const slot of allSlots) {
    if (movingKeys.has(slotKey(slot))) continue;
    occupied.add(slot.date);
  }
  const loggedDates = new Set();
  for (const week of Object.values(state?.weeks || {})) {
    if (!week || typeof week !== 'object' || week.sessionId) continue;
    const weekKey = Object.keys(state.weeks).find((key) => state.weeks[key] === week);
    for (const day of SCHEDULE_DAYS) {
      const date = localDayKey(week?.dates?.[day]);
      if (!date) continue;
      try {
        const comp = evaluateSessionCompletion(state, program, weekKey, day);
        if (comp.anyLogged) loggedDates.add(date);
      } catch { /* ignore */ }
    }
  }
  /** @type {any[]} */
  const assignments = [];
  /** @type {any[]} */
  const changes = [];
  const notes = [];
  let lastAssigned = null;
  for (const slot of ordered) {
    let floor = slot.date < todayISO ? todayISO : slot.date;
    if (slot.weekKey === session.weekKey && slot.day === session.day) {
      floor = slot.date < todayISO ? todayISO : slot.date;
    }
    if (lastAssigned && lastAssigned >= floor) floor = addDaysISO(lastAssigned, 1);
    let assigned = null;
    let onRecovery = false;
    for (const allowRecovery of [false, true]) {
      let probe = floor;
      for (let attempts = 0; attempts < 30; attempts += 1) {
        if (!probe || (horizonEnd && probe > horizonEnd)) break;
        const weekday = isoWeekday(probe) || '';
        const blocked = occupied.has(probe) || loggedDates.has(probe)
          || unavailable.has(weekday)
          || (!allowRecovery && recovery.has(weekday));
        if (!blocked) { assigned = probe; onRecovery = recovery.has(weekday); break; }
        probe = addDaysISO(probe, 1);
      }
      if (assigned) break;
    }
    if (!assigned) {
      return {
        ok: false,
        reason: 'There is no room to shift the remaining sessions in the next two weeks without displacing a fixed activity or logged workout.',
        adjustments: [], changes: [], summary: '', notes: [],
      };
    }
    occupied.add(assigned);
    lastAssigned = assigned;
    const targetWeekStart = startOfProgramWeek(assigned);
    const crossedWeek = targetWeekStart && slot.weekStart && targetWeekStart !== slot.weekStart;
    if (crossedWeek) notes.push(`${slot.title} moves into the week of ${targetWeekStart}.`);
    if (onRecovery) notes.push(`${slot.title} falls on an optional recovery day because no earlier free day was available.`);
    if (assigned !== slot.date) {
      const weeksAhead = slot.weekStart ? Math.round((daysBetween(slot.weekStart, targetWeekStart) || 0) / 7) : 0;
      changes.push({
        day: slot.day, title: slot.title, from: slot.date, to: assigned,
        kind: 'shift', reason: `Shift forward ${weeksAhead > 0 ? `into the following week (${weeksAhead} week${weeksAhead === 1 ? '' : 's'})` : 'to the next free day'}`,
      });
      assignments.push({
        day: slot.day, weekKey: slot.weekKey, weekStart: slot.weekStart,
        action: 'move', date: assigned, from: slot.date,
        reason: slot.weekKey === session.weekKey && slot.day === session.day
          ? 'Missed session shifted forward'
          : 'Keeps session sequence after the missed workout',
        fixed: false,
      });
    }
  }
  if (!assignments.length) {
    return { ok: false, reason: 'No date changes are needed.', adjustments: [], changes: [], summary: '', notes: [] };
  }
  const lastDate = lastAssigned || session.date;
  const fixedInWindow = allSlots.filter((slot) => slot.fixed && slot.date >= session.date && slot.date <= lastDate);
  for (const fixed of fixedInWindow) {
    notes.push(`${fixed.title} stays fixed on ${fixed.date}${fixed.fixedReason ? ` (${fixed.fixedReason})` : ''}.`);
  }
  return {
    ok: true,
    adjustments: assignments,
    changes,
    notes,
    summary: `Shift ${assignments.length} remaining session${assignments.length === 1 ? '' : 's'} forward from ${session.date}, keeping fixed activities in place.`,
  };
}

/**
 * Build a preview for an arbitrary set of adjustments (individual edits).
 * @param {{ state:any, program:any, adjustments:any[], today?:string }} input
 */
export function previewSchedulePlan({ state, program, adjustments = [], today = null }) {
  const todayISO = localDayKey(today || new Date()) || todayKey();
  const weekStartLookup = new Map();
  const changes = [];
  const warnings = [];
  const notes = [];
  for (const adjustment of Array.isArray(adjustments) ? adjustments : []) {
    if (!adjustment || !SCHEDULE_DAYS.includes(adjustment.day)) continue;
    const weekNumber = Number.parseInt(String(adjustment.weekKey || state?.currentWeek || '1'), 10) || 1;
    const weekStart = adjustment.weekStart || programWeekStartISO(state, weekNumber) || startOfProgramWeek(todayISO);
    weekStartLookup.set(`${weekNumber}:${adjustment.day}`, weekStart);
    const blueprint = dayBlueprintForWeek(program, weekNumber, adjustment.day) || program?.days?.[adjustment.day];
    const title = blueprint?.title || dayName(adjustment.day);
    if (entryAction(adjustment) === 'skip') {
      changes.push({ day: adjustment.day, weekNumber, title, from: adjustment.from || null, to: null, kind: 'skip', reason: adjustment.reason || 'Skip this occurrence' });
    } else if (entryAction(adjustment) === 'move') {
      changes.push({ day: adjustment.day, weekNumber, title, from: adjustment.from || null, to: adjustment.date, kind: 'move', reason: adjustment.reason || 'Move session' });
    } else if (entryAction(adjustment) === 'unskip') {
      changes.push({ day: adjustment.day, weekNumber, title, from: null, to: adjustment.date || null, kind: 'restore', reason: adjustment.reason || 'Restore session' });
    }
  }
  // Validate fixed activities are never moved away by the plan.
  const prefs = readSchedulePreferences(state);
  const fixedDays = new Set();
  for (const slot of buildAdaptiveWeekPlan({ state, program, today: todayISO, weekNumber: Number(state?.currentWeek || 1), prefs }).slots) {
    if (slot.fixed) fixedDays.add(`${slot.weekKey}:${slot.day}`);
  }
  for (const adjustment of Array.isArray(adjustments) ? adjustments : []) {
    if (entryAction(adjustment) === 'move' && fixedDays.has(`${adjustment.weekKey || state?.currentWeek}:${adjustment.day}`)) {
      warnings.push(`${adjustment.day} is a fixed activity and cannot be moved.`);
    }
    if (entryAction(adjustment) === 'move' && adjustment.date && adjustment.date < todayISO) {
      warnings.push('A session cannot be moved into the past.');
    }
  }
  const moved = changes.filter((change) => change.kind === 'move' || change.kind === 'shift');
  const summary = changes.length === 0
    ? 'No changes. The existing schedule is kept.'
    : changes.length === 1
      ? `${changes[0].title}: ${changes[0].from ? `${changes[0].from} → ` : ''}${changes[0].to || 'skipped'} (${changes[0].reason}).`
      : `${changes.length} schedule changes: ${moved.length} moved, ${changes.filter((c) => c.kind === 'skip').length} skipped.`;
  return {
    ok: warnings.length === 0,
    today: todayISO,
    summary,
    changes,
    warnings,
    notes,
    preservesHistory: true,
    progressionUnchanged: true,
    historyNote: 'Logged sets, completed sessions and archived weeks are never changed by scheduling.',
    progressionNote: 'Program activation, progression and deload state are left unchanged; missed sessions never advance progression.',
  };
}

/** Capture the exact scheduling sidecar for Undo. */
export function captureAdaptiveScheduleSnapshot(state) {
  const clone = (value) => JSON.parse(JSON.stringify(value ?? {}));
  return {
    weekSchedule: clone(state?.weekSchedule),
    weekScheduleMeta: clone(state?.weekScheduleMeta),
    weekScheduleExtras: clone(state?.weekScheduleExtras),
  };
}

/** Restore a snapshot created by captureAdaptiveScheduleSnapshot. */
export function restoreAdaptiveScheduleSnapshot(state, snapshot) {
  if (!state || !snapshot || typeof snapshot !== 'object') return false;
  state.weekSchedule = JSON.parse(JSON.stringify(snapshot.weekSchedule || {}));
  state.weekScheduleMeta = JSON.parse(JSON.stringify(snapshot.weekScheduleMeta || {}));
  state.weekScheduleExtras = JSON.parse(JSON.stringify(snapshot.weekScheduleExtras || {}));
  return true;
}

function setEntryMeta(state, program, weekStart, day, patch) {
  if (!state.weekScheduleMeta || typeof state.weekScheduleMeta !== 'object') state.weekScheduleMeta = {};
  if (!isObject(state.weekScheduleMeta[weekStart])) state.weekScheduleMeta[weekStart] = {};
  const prior = isObject(state.weekScheduleMeta[weekStart][day]) ? state.weekScheduleMeta[weekStart][day] : {};
  state.weekScheduleMeta[weekStart][day] = {
    ...prior,
    activationId: state.activeActivationId || prior.activationId || null,
    programId: state.activeProgramId || program?.id || prior.programId || null,
    movedAt: new Date().toISOString(),
    ...patch,
  };
}

function clearWeekIfEmpty(state, weekStart) {
  if (isObject(state.weekSchedule?.[weekStart]) && !Object.keys(state.weekSchedule[weekStart]).length) delete state.weekSchedule[weekStart];
  if (isObject(state.weekScheduleMeta?.[weekStart]) && !Object.keys(state.weekScheduleMeta[weekStart]).length) delete state.weekScheduleMeta[weekStart];
}

/**
 * Apply a validated adjustment list. Mutates scheduling metadata only and
 * returns an undo snapshot. Caller saves state and must roll back on failure
 * (restoreAdaptiveScheduleSnapshot).
 *
 * @param {any} state
 * @param {any} program
 * @param {{ adjustments:any[], today?:string }} input
 */
export function applySchedulePlan(state, program, { adjustments = [], today = null } = /** @type {any} */ ({})) {
  const todayISO = localDayKey(today || new Date()) || todayKey();
  const preview = previewSchedulePlan({ state, program, adjustments, today: todayISO });
  if (!preview.ok) return { ok: false, reason: preview.warnings[0] || 'This change is not allowed.', preview };
  const snapshot = captureAdaptiveScheduleSnapshot(state);
  const currentWeek = Math.max(1, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1);
  const prefs = readSchedulePreferences(state);
  const fixedKeys = new Set();
  for (const weekNumber of new Set(adjustments.map((a) => a.weekKey || String(currentWeek)))) {
    for (const slot of buildAdaptiveWeekPlan({ state, program, weekNumber: Number(weekNumber), today: todayISO, prefs }).slots) {
      if (slot.fixed) fixedKeys.add(`${slot.weekKey}:${slot.day}`);
    }
  }
  const computed = [];
  for (const adjustment of adjustments) {
    if (!adjustment || !SCHEDULE_DAYS.includes(adjustment.day)) continue;
    const weekNumber = Number.parseInt(String(adjustment.weekKey || state?.currentWeek || '1'), 10) || 1;
    const weekStart = adjustment.weekStart || programWeekStartISO(state, weekNumber) || startOfProgramWeek(todayISO);
    if (!weekStart) return { ok: false, reason: 'This program has no reliable week anchor yet.', snapshot, preview };
    const key = `${weekNumber}:${adjustment.day}`;
    if (entryAction(adjustment) === 'move' && fixedKeys.has(key)) {
      restoreAdaptiveScheduleSnapshot(state, snapshot);
      return { ok: false, reason: 'Fixed activities cannot be moved.', snapshot, preview };
    }
    if (entryAction(adjustment) === 'move') {
      const target = localDayKey(adjustment.date);
      if (!target || target < todayISO) {
        restoreAdaptiveScheduleSnapshot(state, snapshot);
        return { ok: false, reason: 'Choose today or a later date.', snapshot, preview };
      }
      const movable = movableDay(state, program, adjustment.day, weekStart);
      if (!movable.ok) {
        restoreAdaptiveScheduleSnapshot(state, snapshot);
        return { ok: false, reason: movable.reason, snapshot, preview };
      }
    }
    computed.push({ ...adjustment, weekStart, weekNumber, target: adjustment.date ? localDayKey(adjustment.date) : null });
  }
  // Validate target dates are not owned by another active planned session after
  // the moves are applied (simulate occupancy excluding moved sources).
  const movingKeys = new Set(computed.filter((a) => entryAction(a) === 'move' || entryAction(a) === 'skip').map((a) => `${a.weekNumber}:${a.day}`));
  const finalDates = new Map();
  for (const adjustment of computed) {
    if (adjustment.action !== 'move') continue;
    const key = `${adjustment.weekNumber}:${adjustment.day}`;
    if (finalDates.has(adjustment.target) && finalDates.get(adjustment.target) !== key) {
      restoreAdaptiveScheduleSnapshot(state, snapshot);
      return { ok: false, reason: 'Two sessions cannot occupy the same date.', snapshot, preview };
    }
    finalDates.set(adjustment.target, key);
  }
  const totalWeeks = Math.max(1, Number.parseInt(String(program?.totalWeeks || program?.durationWeeks || 12), 10) || 12);
  for (const [target, sourceKey] of finalDates) {
    for (let week = currentWeek; week <= totalWeeks; week += 1) {
      const plan = buildAdaptiveWeekPlan({ state, program, weekNumber: week, today: todayISO, prefs });
      for (const slot of plan.slots) {
        if (!slot.date || slot.skipped) continue;
        if (slotKey(slot) === sourceKey || movingKeys.has(slotKey(slot))) continue;
        if (slot.date === target) {
          restoreAdaptiveScheduleSnapshot(state, snapshot);
          return { ok: false, reason: `${slot.title} already owns ${target}. Choose another day.`, snapshot, preview };
        }
      }
    }
  }
  try {
    if (!state.weekSchedule || typeof state.weekSchedule !== 'object') state.weekSchedule = {};
    // Apply skips first so moved-away dates are free, then moves.
    for (const adjustment of computed) {
      const sourceDate = adjustment.from || null;
      if (entryAction(adjustment) === 'skip') {
        setEntryMeta(state, program, adjustment.weekStart, adjustment.day, {
          status: 'skipped',
          originalDate: defaultDateFor(adjustment.weekStart, adjustment.day),
          fromDate: sourceDate,
        });
      } else if (entryAction(adjustment) === 'move') {
        if (!isObject(state.weekSchedule[adjustment.weekStart])) state.weekSchedule[adjustment.weekStart] = {};
        state.weekSchedule[adjustment.weekStart][adjustment.day] = adjustment.target;
        setEntryMeta(state, program, adjustment.weekStart, adjustment.day, {
          status: adjustment.postpone ? 'postponed' : 'moved',
          originalDate: defaultDateFor(adjustment.weekStart, adjustment.day),
          fromDate: sourceDate,
        });
      } else if (entryAction(adjustment) === 'unskip') {
        const meta = state.weekScheduleMeta?.[adjustment.weekStart]?.[adjustment.day];
        if (isObject(meta) && meta.status === 'skipped') {
          if (isObject(state.weekSchedule?.[adjustment.weekStart]) && typeof state.weekSchedule[adjustment.weekStart][adjustment.day] === 'string'
            && state.weekSchedule[adjustment.weekStart][adjustment.day] !== defaultDateFor(adjustment.weekStart, adjustment.day)) {
            meta.status = 'moved';
          } else {
            delete state.weekScheduleMeta[adjustment.weekStart][adjustment.day];
            if (isObject(state.weekSchedule?.[adjustment.weekStart])) delete state.weekSchedule[adjustment.weekStart][adjustment.day];
            clearWeekIfEmpty(state, adjustment.weekStart);
          }
        }
      }
    }
  } catch (error) {
    restoreAdaptiveScheduleSnapshot(state, snapshot);
    return { ok: false, reason: error instanceof Error ? error.message : 'Could not update the schedule.', snapshot, preview };
  }
  return {
    ok: true,
    snapshot,
    preview,
    applied: computed.length,
    undo() { return restoreAdaptiveScheduleSnapshot(state, snapshot); },
  };
}

/** Restore a single skipped occurrence (unskip) without touching history. */
export function restoreSkippedOccurrence(state, program, day, weekNumber = null) {
  const week = weekNumber == null
    ? Math.max(1, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1)
    : Math.max(1, Number.parseInt(String(weekNumber), 10) || 1);
  const weekStart = programWeekStartISO(state, week) || startOfProgramWeek(localDayKey(new Date()));
  return applySchedulePlan(state, program, {
    adjustments: [{ day, weekKey: String(week), weekStart, action: 'unskip', reason: 'Restore this session' }],
  });
}

/**
 * Construct a compact, reason-labelled suggestion for the next missed session.
 * Deterministic and side-effect free; the caller shows it in a preview.
 */
export function suggestMissedPlan({ state, program, session, today = null }) {
  if (!session) return null;
  const options = buildMissedOptions({ state, program, session, today });
  const ranked = ['complete-today', 'shift-remaining', 'move-date', 'skip', 'continue', 'resume'];
  for (const id of ranked) {
    const option = /** @type {any} */ (options.find((entry) => entry.id === id && entry.available));
    if (!option) continue;
    if (option.id === 'move-date') {
      const target = option.targets?.[0];
      if (target) {
        return {
          optionId: id,
          rankReason: target.onRecovery ? 'Next free day (recovery day)' : 'Next free training day',
          adjustments: [{
            day: session.day, weekKey: session.weekKey, weekStart: session.weekStart,
            action: 'move', date: target.date, from: session.date,
            reason: `Move to ${target.date}${target.fixedCommitment ? ` (around ${target.fixedCommitment})` : ''}`,
          }],
          preview: {
            summary: `Move ${session.title} from ${session.date} to ${target.date}.`,
            changes: [{ day: session.day, title: session.title, from: session.date, to: target.date, kind: 'move', reason: 'Next available training day' }],
            preservesHistory: true,
          },
        };
      }
    }
    return { optionId: option.id, adjustments: option.adjustments || [], preview: option.preview };
  }
  return null;
}

/** Read API for UI: capture whether the athlete has a scheduling preference. */
export function schedulingSummary(state) {
  const prefs = readSchedulePreferences(state);
  const parts = [SCHEDULE_TYPE_LABELS[prefs.scheduleType] || 'Fixed weekly'];
  if (prefs.preferredDays.length) parts.push(`${prefs.preferredDays.length} preferred day${prefs.preferredDays.length === 1 ? '' : 's'}`);
  if (prefs.unavailableDays.length) parts.push(`${prefs.unavailableDays.length} unavailable`);
  if (prefs.recoveryDays.length) parts.push(`${prefs.recoveryDays.length} recovery`);
  if (prefs.fixedCommitments.length) parts.push(`${prefs.fixedCommitments.length} fixed commitment${prefs.fixedCommitments.length === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
