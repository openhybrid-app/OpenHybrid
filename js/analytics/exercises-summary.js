// @ts-check
// =============================================================================
// MAIN EXERCISES MODEL (js/analytics/exercises-summary.js)
//
// "What am I actually doing?" — the exercises the athlete trained most in the
// selected window, with their best estimated 1RM, the change across the window
// and whether that best is an all-time PR.
//
// e1RM is never re-derived: `estimatedE1rmForSet` owns the formula, and aliases
// resolve through `resolveExercise` so two stored names for one lift are one row.
// The PR flag compares the window's best against the ALL-TIME best for the same
// exercise, which is why the scan covers every date and only then filters.
// =============================================================================
import { estimatedE1rmForSet } from '../strength/e1rm.js';
import { setCalculationCohort } from '../workout/set-calculator.js';
import { inRange } from './ranges.js';
import { indexSlotsByDate, weekStartOf } from './weekly-aggregate.js';
import { activeSetupContext, slotComparableExerciseGroups } from './comparability.js';

const MIN_ROWS = 3;

/**
 * @param {any} state
 * @param {{
 *   range: any,
 *   unit?: string,
 * }} options
 */
export function buildExerciseSummaryModel(state, options = /** @type {any} */ ({})) {
  const range = options.range;
  if (!range) throw new Error('buildExerciseSummaryModel: range is required');
  const unit = options.unit === 'lbs' ? 'lbs' : 'kg';

  const index = indexSlotsByDate(state);
  /** @type {Map<string, any>} */
  const stats = new Map();
  /** @type {Map<string, { setupId: string|null, displayLabel: string }>} */
  const activeSetups = new Map();
  const activeFor = (id, name) => {
    let active = activeSetups.get(id);
    if (!active) {
      const context = activeSetupContext(state, name);
      active = { setupId: context.setupId, displayLabel: context.displayLabel };
      activeSetups.set(id, active);
    }
    return active;
  };
  /** @returns {string|null} one uniform calculation convention, else null */
  const sessionCohort = (sets) => {
    const cohorts = new Set(sets.map((set) => setCalculationCohort(set)));
    return cohorts.size === 1 ? [...cohorts][0] : null;
  };
  const orderedDates = [...index.allByDate.keys()].sort();

  // The most recent comparable session fixes the calculation convention this
  // row reports. Legacy sets and frozen v2 snapshots (for example assisted vs
  // weighted, or per-side changes) are never merged into one improvement claim.
  /** @type {Map<string, string>} */
  const latestCohort = new Map();
  for (const dateISO of orderedDates) {
    const slots = index.allByDate.get(dateISO) || [];
    for (const slot of slots) {
      for (const group of slotComparableExerciseGroups(slot)) {
        const active = activeFor(group.identity, group.name);
        if (!group.setup.ok || group.setup.setupId !== active.setupId) continue;
        const cohort = sessionCohort(group.workingSets);
        if (cohort != null) latestCohort.set(group.identity, cohort);
      }
    }
  }

  // CHRONOLOGICAL, not insertion order: the PR flag asks whether a session beat
  // everything BEFORE it, which is meaningless unless dates are sorted. Only
  // the exercise's active equipment setup bucket and latest calculation
  // convention enter these comparisons; mixed/malformed setup sessions fail
  // closed and legacy unstamped history is never merged with stamped setups.
  for (const dateISO of orderedDates) {
    const slots = index.allByDate.get(dateISO) || [];
    for (const slot of slots) {
      for (const group of slotComparableExerciseGroups(slot)) {
        const id = group.identity;
        const name = group.name;
        const active = activeFor(id, name);
        if (!group.setup.ok || group.setup.setupId !== active.setupId) continue;
        const working = group.workingSets;
        if (!working.length) continue;
        const cohort = sessionCohort(working);
        if (cohort == null || latestCohort.get(id) !== cohort) continue;

        let entry = stats.get(id);
        if (!entry) {
          entry = {
            liftId: id,
            lift: name,
            setupLabel: active.displayLabel || '',
            allTimeBest: 0,
            runningBest: 0,
            hadRecordInWindow: false,
            sessionDates: new Set(),
            sets: 0,
            best: 0,
            first: 0,
            firstDate: null,
            latest: 0,
            lastDate: null,
            series: new Map(),
          };
          stats.set(id, entry);
        }

        let sessionBest = 0;
        for (const set of working) {
          const estimate = estimatedE1rmForSet(name, set);
          if (estimate > sessionBest) sessionBest = estimate;
        }
        // A PR is "a session that beats every earlier comparable session", so it
        // needs a NON-EMPTY prior best to beat:
        //   · the first session ever is not a record (nothing came before it),
        //   · a session that merely ties the best is not a record.
        // `runningBest` is the high-water mark so far, in date order.
        const beatsPrior = entry.runningBest > 0 && sessionBest > entry.runningBest + 0.01;
        if (sessionBest > entry.runningBest) entry.runningBest = sessionBest;
        if (sessionBest > entry.allTimeBest) entry.allTimeBest = sessionBest;

        // Everything below is window-scoped; the all-time best above is not.
        if (!inRange(dateISO, range)) continue;
        // A record set OUTSIDE the window must not badge the window, so the flag
        // is only raised by a session that is actually inside it.
        if (beatsPrior) entry.hadRecordInWindow = true;
        entry.sessionDates.add(dateISO);
        entry.sets += working.length;
        if (sessionBest > entry.best) entry.best = sessionBest;
        if (!entry.firstDate || dateISO < entry.firstDate) {
          entry.firstDate = dateISO;
          entry.first = sessionBest;
        }
        if (!entry.lastDate || dateISO > entry.lastDate) {
          entry.lastDate = dateISO;
          entry.latest = sessionBest;
        }
        const week = weekStartOf(dateISO);
        if (week) entry.series.set(week, Math.max(entry.series.get(week) || 0, sessionBest));
      }
    }
  }

  const rows = [...stats.values()]
    .filter((entry) => entry.sessionDates.size > 0)
    .map((entry) => {
      // A single session is not a comparison. `first` and `best` are the same
      // session there, which produced a "+0% / matched earlier sessions" claim
      // about history that does not exist.
      const deltaPct = entry.sessionDates.size >= 2 && entry.first > 0
        ? Math.round(((entry.best - entry.first) / entry.first) * 1000) / 10
        : null;
      const series = [...entry.series.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([weekISO, e1rm]) => ({ weekISO, e1rm: Math.round(e1rm * 10) / 10 }));
      return {
        lift: entry.lift,
        liftId: entry.liftId,
        setupLabel: entry.setupLabel || '',
        sessions: entry.sessionDates.size,
        sets: entry.sets,
        bestE1rm: Math.round(entry.best * 10) / 10,
        // Canonical all-time best, so a sparkline can be anchored to a stable
        // reference instead of its own min/max (which exaggerates small changes).
        allTimeBest: Math.round(entry.allTimeBest * 10) / 10,
        latestE1rm: Math.round(entry.latest * 10) / 10,
        deltaPct,
        lastPerformedISO: entry.lastDate,
        // A PR only when some session in the window BEAT everything before it.
        prFlag: entry.hadRecordInWindow && entry.best > 0,
        // PG5's flat flag: three or more sessions and no e1RM improvement across
        // the selected window. It is deliberately a WINDOW fact (the band's
        // range), not the engine's per-program PROGRESS CHECK stall.
        flat: entry.sessionDates.size >= 3 && deltaPct != null && deltaPct <= 0,
        series,
      };
    })
    .sort((a, b) => b.sessions - a.sessions || b.sets - a.sets || a.lift.localeCompare(b.lift));

  return {
    range,
    unit,
    rows,
    // Three exercises with at least one repeated session is the threshold where
    // this answers a question. Below it, the band would be a list of one-offs.
    hasData: rows.length >= MIN_ROWS && rows.some((row) => row.sessions >= 2),
  };
}
