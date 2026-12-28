// @ts-check
// =============================================================================
// TRAINING LOAD — canonical sRPE calculation and explicit time scopes.
//
// Program-week series power plan/block charts. Calendar-dated history powers
// rolling ATL/CTL and every dated consumer, and is now a projection of the ONE
// canonical activity accounting path (`js/activities/accounting.js`), so
// strength, runs, manual activities and imported standalone recordings cannot be
// counted on one surface and omitted or double-counted on another.
// =============================================================================
import { addDaysISO, daysBetween, localDayKey, todayKey } from '../dates.js';
import { indexSlotsByDate } from '../analytics/weekly-aggregate.js';
import { runLoadForDay, runSessionsForDay, parseDurationSeconds } from '../state/run-sessions.js';
import { parseStrengthDurationMinutes } from '../strength/duration.js';
import { buildCanonicalActivitySessions, dailyActivityAccounting } from '../activities/accounting.js';
import { strengthSessionRpe } from './session-rpe.js';

export const TRAINING_DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

/** Session RPE for a strength day (session-level first, set-level fallback). */
export { strengthSessionRpe };

export function dayTrainingLoad(week, day) {
  const gymRpe = strengthSessionRpe(week, day);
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
 * including archived activations, independent one-off workouts, manual
 * activities and standalone imported recordings. Duplicate legacy slots use
 * the same canonical identity/dedup rules as calendar analytics. Undated slots
 * are preserved in state but intentionally excluded.
 *
 * This is the ONE dated load reader. `dailyTrainingLoadTimeline` (rolling
 * ATL/CTL), the hybrid balance split and the hybrid load model all derive from
 * the same canonical accounting path.
 *
 * @param {any} state
 * @param {{throughDate?:string|Date, tz?:string, index?:any}} [options]
 * @returns {Array<{date:string, strength:number, endurance:number, total:number,
 *   strengthMin:number, enduranceMin:number, walkLoad:number, walkMin:number,
 *   unratedStrengthMin:number, unratedEnduranceMin:number}>}
 *   `endurance`/`enduranceMin` include every non-strength physical session
 *   (including walks, conditioning, motorised and imported activity);
 *   `walkLoad`/`walkMin` say how much of that was walking, and the
 *   modality-aware consumer reads the canonical category breakdown instead.
 */
export function dailyLoadBreakdownTimeline(state, options = {}) {
  const rows = dailyActivityAccounting(state, options);
  return rows.map((row) => ({
    date: row.date,
    strength: row.strength,
    endurance: row.endurance,
    total: row.total,
    strengthMin: row.strengthMin,
    enduranceMin: row.enduranceMin,
    walkLoad: row.walkLoad,
    walkMin: row.walkMin,
    unratedStrengthMin: row.unratedStrengthMin,
    unratedEnduranceMin: row.unratedEnduranceMin,
  }));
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
  // The baseline needs the distinct dates of positive canonical load, not
  // thousands of zero-filled days or category buckets. Reuse the same
  // reconciled physical-session calculation without materialising a timeline.
  const sessions = today ? buildCanonicalActivitySessions(state, options).sessions : [];
  return loadBaselineEvidenceFromDates(sessions.filter(session => session.load > 0).map(session => session.localDate), today);
}

/** Project the shared evidence rules from canonical positive-load dates.
 * @param {string[]} dates @param {string|null} today
 */
export function loadBaselineEvidenceFromDates(dates, today) {
  const loaded = today ? [...new Set(dates.filter(date => date && date <= today))].sort() : [];
  const loadedDays = loaded.length;
  const firstLoadedDate = loadedDays ? loaded[0] : null;
  const lastLoadedDate = loadedDays ? loaded[loadedDays - 1] : null;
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

// Keep the helper available for compatibility with callers/tests.
export { addDaysISO, indexSlotsByDate };
