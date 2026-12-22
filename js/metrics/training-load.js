// @ts-check
// =============================================================================
// TRAINING LOAD — canonical sRPE calculation and explicit time scopes.
//
// Program-week series power plan/block charts. Calendar-dated history powers
// rolling ATL/CTL. Both scopes share the same day formula so they cannot drift:
// strength RPE × minutes + the sum of every run session's RPE × minutes.
// =============================================================================
import { addDaysISO, daysBetween, localDayKey, todayKey } from '../dates.js';
import { indexSlotsByDate } from '../analytics/weekly-aggregate.js';
import { runLoadForDay, runSessionsForDay, parseDurationSeconds } from '../state/run-sessions.js';
import { parseStrengthDurationMinutes } from '../strength/duration.js';
import { isValidWorkingSet } from '../set-utils.js';
import { effortForSet } from '../workout/effort.js';
import { manualActivities } from '../activities/manual-activities.js';

export const TRAINING_DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

// Session RPE with a set-level fallback. Importers preserve per-set RPE/RIR but
// have no session-level number, so requiring `gymRpe` made years of imported
// training contribute ZERO load and left ATL/CTL/ACWR flat. A mean of the set
// RPEs (RIR 2 → RPE 8, the same mapping the recap uses) is measured data, not a
// fabricated default. With no RPE anywhere the day stays 0 on purpose.
function sessionRpe(week, day) {
  const explicit = parseFloat(week?.gymRpe?.[day]) || 0;
  if (explicit > 0) return explicit;
  const lifts = week?.lifts?.[day] || {};
  let total = 0;
  let count = 0;
  for (const sets of Object.values(lifts)) {
    if (!Array.isArray(sets)) continue;
    for (const set of sets) {
      if (!isValidWorkingSet(set)) continue;
      // effortForSet reads `rir` first, falls back to `rpe`, and treats an
      // unrated failed set as RPE 10 — the athlete did go to failure, so a
      // zero here would make the hardest sets contribute no load at all.
      const { rpe } = effortForSet(set);
      if (rpe != null && rpe > 0 && rpe <= 10) { total += rpe; count++; }
    }
  }
  return count ? Math.round((total / count) * 10) / 10 : 0;
}

/** Session RPE for a strength day (session-level first, set-level fallback). */
export function strengthSessionRpe(week, day) {
  return sessionRpe(week, day);
}

export function dayTrainingLoad(week, day) {
  const gymRpe = sessionRpe(week, day);
  const gymMins = parseStrengthDurationMinutes(week?.gymStats?.[day]?.time);
  const strength = gymRpe > 0 && gymMins > 0 ? gymRpe * gymMins : 0;
  const endurance = runLoadForDay(week, day);
  return { strength, endurance, total: strength + endurance };
}

/**
 * Wall-clock training minutes for one day, split by modality.
 *
 * sRPE needs an RPE AND a duration; RPE is optional when logging, so a lifter
 * who never rates effort has real sessions with ZERO sRPE. This is the honest
 * fallback currency for the hybrid balance split: the minutes the athlete
 * actually trained, never an invented effort.
 */
export function dayTrainingMinutes(week, day) {
  const strength = parseStrengthDurationMinutes(week?.gymStats?.[day]?.time);
  const endurance = runSessionsForDay(week, day)
    .reduce((total, run) => total + parseDurationSeconds(run?.time), 0) / 60;
  return { strength, endurance, total: strength + endurance };
}

/** sRPE split for numeric program-week slots only. */
export function programWeekLoadBreakdown(state, days, maxWeek) {
  const strength = [], endurance = [], total = [];
  for (let weekNum = 1; weekNum <= maxWeek; weekNum++) {
    const week = state?.weeks?.[String(weekNum)];
    let strengthLoad = 0, enduranceLoad = 0;
    if (week) {
      for (const day of days) {
        const load = dayTrainingLoad(week, day);
        strengthLoad += load.strength;
        enduranceLoad += load.endurance;
      }
    }
    strength.push(strengthLoad);
    endurance.push(enduranceLoad);
    total.push(strengthLoad + enduranceLoad);
  }
  return { strength, endurance, total };
}

/** Seven daily sRPE values for one numeric program week. */
export function programWeekDailyLoads(state, days, weekNum) {
  const week = state?.weeks?.[String(weekNum)];
  return days.map((day) => week ? dayTrainingLoad(week, day).total : 0);
}

/** Rolling prior-program-week baseline over up to `window` loaded weeks. */
export function programWeekLoadBalance(state, days, currentWeek, maxWeek, window = 4) {
  const weekNum = parseInt(currentWeek, 10) || 1;
  if (maxWeek < 2 || weekNum < 2) return { hasData: false, acwr: 0, acute: 0, chronic: 0 };
  const costs = programWeekLoadBreakdown(state, days, maxWeek).total;
  const index = weekNum - 1;
  if (index >= costs.length) return { hasData: false, acwr: 0, acute: 0, chronic: 0 };
  const acute = costs[index];
  const prior = costs.slice(Math.max(0, index - window), index).filter((load) => load > 0);
  const chronic = prior.length ? prior.reduce((sum, load) => sum + load, 0) / prior.length : 0;
  if (acute === 0 && chronic === 0) return { hasData: false, acwr: 0, acute, chronic };
  const acwr = chronic > 0 ? Math.round((acute / chronic) * 100) / 100 : 0;
  return { hasData: true, acwr, acute, chronic };
}

/**
 * Calendar-contiguous daily sRPE split across every dated stored session,
 * including archived activations and independent one-off workouts. Duplicate
 * legacy slots use the same canonical identity/dedup rules as calendar
 * analytics. Undated slots are preserved in state but intentionally excluded.
 *
 * This is the ONE dated load reader. `dailyTrainingLoadTimeline` (rolling
 * ATL/CTL) and the hybrid balance split both derive from it, so a strength or
 * endurance minute can never be counted differently by two surfaces.
 *
 * @param {any} state
 * @param {{throughDate?:string|Date, tz?:string, index?:any}} [options]
 * @returns {Array<{date:string, strength:number, endurance:number, total:number,
 *   strengthMin:number, enduranceMin:number, walkLoad:number, walkMin:number,
 *   unratedStrengthMin:number, unratedEnduranceMin:number}>}
 *   `endurance`/`enduranceMin` include walks; `walkLoad`/`walkMin` say how much
 *   of that was walking, so a consumer can exclude it (the hybrid balance split
 *   does — an unrated dog walk must not outvote a hard session). The unrated
 *   fields mark timed non-walk sessions without usable RPE, even when another
 *   session on the same day has load.
 */
export function dailyLoadBreakdownTimeline(state, options = {}) {
  const throughDate = localDayKey(options.throughDate || todayKey(options.tz), options.tz);
  if (!throughDate) return [];
  const index = options.index || indexSlotsByDate(state, { tz: options.tz });
  const byDate = new Map();
  const manualByDate = new Map();
  for (const activity of manualActivities(state)) {
    const date = localDayKey(activity?.localDate, options.tz);
    if (!date || date > throughDate || !(Number(activity?.durationSec) > 0)) continue;
    const list = manualByDate.get(date) || [];
    list.push(activity);
    manualByDate.set(date, list);
  }

  for (const [date, slots] of index.allByDate.entries()) {
    if (date > throughDate) continue;
    const entry = byDate.get(date) || {
      strength: 0, endurance: 0, strengthMin: 0, enduranceMin: 0, walkLoad: 0, walkMin: 0,
      unratedStrengthMin: 0, unratedEnduranceMin: 0,
    };
    for (const slot of slots) {
      const week = state?.weeks?.[slot.weekKey];
      const load = dayTrainingLoad(week, slot.day);
      const minutes = dayTrainingMinutes(week, slot.day);
      entry.strength += load.strength;
      entry.endurance += load.endurance;
      entry.strengthMin += minutes.strength;
      entry.enduranceMin += minutes.endurance;
      if (minutes.strength > 0 && load.strength <= 0) entry.unratedStrengthMin += minutes.strength;
      // Walking is measured separately: it is real time on feet, but it must
      // never be presented as running or silently folded into a training split.
      for (const run of runSessionsForDay(week, slot.day)) {
        const runMinutes = parseDurationSeconds(run?.time) / 60;
        if (!(runMinutes > 0)) continue;
        if (run?.type === 'walk') {
          entry.walkMin += runMinutes;
          entry.walkLoad += (parseFloat(run?.rpe) || 0) * runMinutes;
        } else if (!(parseFloat(run?.rpe) > 0)) {
          entry.unratedEnduranceMin += runMinutes;
        }
      }
    }
    byDate.set(date, entry);
  }
  for (const [date, list] of manualByDate.entries()) {
    const entry = byDate.get(date) || {
      strength: 0, endurance: 0, strengthMin: 0, enduranceMin: 0, walkLoad: 0, walkMin: 0,
      unratedStrengthMin: 0, unratedEnduranceMin: 0,
    };
    for (const activity of list) {
      const minutes = Number(activity.durationSec) / 60;
      if (!(minutes > 0)) continue;
      const rpe = Number(activity.rpe);
      const load = Number.isFinite(rpe) && rpe > 0 ? rpe * minutes : 0;
      entry.endurance += load;
      entry.enduranceMin += minutes;
      if (activity.activityType === 'walking') { entry.walkMin += minutes; entry.walkLoad += load; }
      else if (!(load > 0)) entry.unratedEnduranceMin += minutes;
    }
    byDate.set(date, entry);
  }

  const dates = [...byDate.keys()].sort();
  if (!dates.length) return [];
  const rows = [];
  for (let date = dates[0]; date && date <= throughDate; date = addDaysISO(date, 1)) {
    const entry = byDate.get(date) || {
      strength: 0, endurance: 0, strengthMin: 0, enduranceMin: 0, walkLoad: 0, walkMin: 0,
      unratedStrengthMin: 0, unratedEnduranceMin: 0,
    };
    rows.push({
      date,
      strength: entry.strength,
      endurance: entry.endurance,
      total: entry.strength + entry.endurance,
      strengthMin: entry.strengthMin,
      enduranceMin: entry.enduranceMin,
      walkLoad: entry.walkLoad,
      walkMin: entry.walkMin,
      unratedStrengthMin: entry.unratedStrengthMin,
      unratedEnduranceMin: entry.unratedEnduranceMin,
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// LOAD BASELINE EVIDENCE — an evidence gate, not a diagnosis.
//
// ACWR / ATL-CTL ratios only mean something after an athlete has a dated
// training history. These thresholds gate *interpretation*: no-history needs
// any load evidence; a first session has at most one loaded day; 28 observed
// days and 8 loaded days give enough signal for the load component / risk
// signals; a 21-day break marks a returning athlete. Imported/archived history
// counts by its real date (via dailyLoadBreakdownTimeline), never by program
// id; unrated or duration-less sessions contribute no load evidence.
// ---------------------------------------------------------------------------
export const LOAD_BASELINE_RULES = Object.freeze({
  minObservedDays: 28,
  minLoadedDays: 8,
  returnGapDays: 21,
});

export const BUILDING_BASELINE_MESSAGE = 'Keep logging your workouts so we can learn your usual training load.';

/**
 * Derive the dated load-baseline status for readiness/risk/coach consumers.
 * @param {any} state
 * @param {{ throughDate?: string|Date, todayISO?: string|Date, tz?: string, index?: any }} [options]
 */
export function buildLoadBaselineEvidence(state, options = {}) {
  const today = localDayKey(options.throughDate || options.todayISO || todayKey(options.tz), options.tz);
  const rows = today ? dailyLoadBreakdownTimeline(state, options) : [];
  const loaded = rows.filter((row) => (Number(row.total) || 0) > 0);
  const loadedDays = loaded.length;
  const firstLoadedDate = loadedDays ? loaded[0].date : null;
  const lastLoadedDate = loadedDays ? loaded[loadedDays - 1].date : null;
  const observedDays = firstLoadedDate && today
    ? Math.max(0, daysBetween(firstLoadedDate, today) ?? 0) + 1
    : 0;
  const gapDays = lastLoadedDate && today
    ? Math.max(0, daysBetween(lastLoadedDate, today) ?? 0)
    : null;

  let status = 'no-history';
  if (loadedDays > 0) {
    if (loadedDays <= 1) status = 'first-session';
    else if (gapDays != null && gapDays >= LOAD_BASELINE_RULES.returnGapDays) status = 'returning';
    else if (observedDays < LOAD_BASELINE_RULES.minObservedDays) status = 'early-weeks';
    else if (loadedDays < LOAD_BASELINE_RULES.minLoadedDays) status = 'sparse-history';
    else status = 'established';
  }
  const sufficient = status === 'established';
  return {
    status,
    sufficient,
    baselineBuilding: !sufficient,
    loadedDays,
    observedDays,
    firstLoadedDate,
    lastLoadedDate,
    gapDays,
    today,
    label: sufficient ? 'Baseline established' : 'Building your baseline',
    message: sufficient
      ? 'Your recent load has enough dated history to compare against your usual training.'
      : BUILDING_BASELINE_MESSAGE,
    rules: LOAD_BASELINE_RULES,
  };
}

/**
 * Calendar-contiguous daily total sRPE (rolling ATL/CTL input).
 *
 * @param {any} state
 * @param {{throughDate?:string|Date, tz?:string, index?:any}} [options]
 * @returns {Array<{date:string, load:number}>}
 */
export function dailyTrainingLoadTimeline(state, options = {}) {
  return dailyLoadBreakdownTimeline(state, options)
    .map((row) => ({ date: row.date, load: row.total }));
}
