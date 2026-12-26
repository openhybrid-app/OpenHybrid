// @ts-check
// =============================================================================
// PLAN DATES (js/programs/plan-dates.js)
//
// One owner for a program run's calendar anchor. Program weeks are Monday-based
// index weeks; the activation's start date (or its legacy startedAt) anchors
// week N to real local dates. Editing the start date moves the plan calendar
// without rewriting logged training dates.
// =============================================================================
import { addDaysISO, localDayKey, startOfProgramWeek } from '../dates.js';

const DAY_INDEX = Object.freeze({ mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 });
export const PLAN_DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

export function activeActivation(state) {
  const id = state?.activeActivationId;
  return Array.isArray(state?.activations)
    ? state.activations.find((record) => record?.id === id) || null
    : null;
}

/** Local YYYY-MM-DD start date for the active (or supplied) activation. */
export function activationStartDate(state, activation = activeActivation(state)) {
  return localDayKey(activation?.startDate)
    || localDayKey(activation?.startedAt)
    || localDayKey(state?.weekStartedAt)
    || null;
}

/**
 * Calendar date before which the active plan was not yet running. Legacy
 * adopted activations have no reliable real start (their migration startedAt
 * is not historical evidence), so only explicit startDate or a real activation
 * startedAt limits due/missed sessions. An explicit startDate (including an
 * intentionally backdated programme) always wins.
 */
export function activationPlanStartDate(state, activation = activeActivation(state)) {
  if (!activation || typeof activation !== 'object') return null;
  const explicit = localDayKey(activation.startDate);
  if (explicit) return explicit;
  if (activation.legacy === true) return null;
  return localDayKey(activation.startedAt) || null;
}

/** True when a calendar date falls before the active plan began. */
export function isBeforeActivationPlanStart(state, dateISO, activation = activeActivation(state)) {
  const start = activationPlanStartDate(state, activation);
  const date = localDayKey(dateISO);
  return !!(start && date && date < start);
}

/**
 * Monday date for one program week (1-based). Uses the activation's startDate
 * and startWeek when available, then state.weekStartedAt + currentWeek, and
 * finally the current calendar week so a brand-new plan still renders.
 */
export function programWeekStartISO(state, weekNumber, activation = activeActivation(state)) {
  const week = Math.max(1, Math.round(Number(weekNumber) || 1));
  const startDate = activationStartDate(state, activation);
  const startWeek = activation
    ? Math.max(1, parseInt(String(activation.startWeek || 1), 10) || 1)
    : Math.max(1, parseInt(String(state?.currentWeek || 1), 10) || 1);
  if (startDate) {
    const anchor = startOfProgramWeek(startDate);
    if (anchor) return addDaysISO(anchor, (week - startWeek) * 7);
  }
  const current = Math.max(1, parseInt(String(state?.currentWeek || 1), 10) || 1);
  const currentAnchor = startOfProgramWeek(state?.weekStartedAt)
    || startOfProgramWeek(localDayKey(new Date()));
  return currentAnchor ? addDaysISO(currentAnchor, (week - current) * 7) : null;
}

/** Seven dated cells for one program week. */
export function programWeekDates(state, weekNumber, activation = activeActivation(state)) {
  const start = programWeekStartISO(state, weekNumber, activation);
  return PLAN_DAYS.map((day, index) => ({
    day,
    date: start ? addDaysISO(start, index) : null,
  }));
}

/** True when a local date falls inside a program week (Monday-Sunday). */
export function dateInProgramWeek(startISO, dateISO) {
  const start = localDayKey(startISO);
  const date = localDayKey(dateISO);
  if (!start || !date) return false;
  return date >= start && date <= addDaysISO(start, 6);
}

/**
 * Edit the active activation's calendar start date. Keeps the current program
 * week counter aligned to the new anchor by moving weekStartedAt; logged set
 * dates are never changed.
 */
export function setProgramStartDate(state, dateISO, nowISO = new Date().toISOString()) {
  const date = localDayKey(dateISO);
  if (!state || !date) return { ok: false, reason: 'Choose a valid date' };
  const activation = activeActivation(state);
  const current = Math.max(1, parseInt(String(state.currentWeek || 1), 10) || 1);
  const startWeek = activation ? Math.max(1, parseInt(String(activation.startWeek || 1), 10) || 1) : 1;
  const anchor = startOfProgramWeek(date);
  if (!anchor) return { ok: false, reason: 'Choose a valid date' };
  if (activation) {
    activation.startDate = date;
    activation.startDateUpdatedAt = nowISO;
  }
  state.weekStartedAt = addDaysISO(anchor, (current - startWeek) * 7);
  return { ok: true, date, weekStartedAt: state.weekStartedAt };
}
