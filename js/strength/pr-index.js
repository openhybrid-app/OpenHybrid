// @ts-check
// =============================================================================
// E1RM PR INDEX (js/strength/pr-index.js)
//
// ONE all-time, date-strict reader for estimated-1RM PR events, shared by the
// annual recap, Records table/feed and Progress comparisons. A PR is a DATE
// that beats every earlier date for the same canonical lift within the same
// comparable evidence bucket:
//   • exact equipment setup bucket (legacy unstamped sets stay separate from
//     stamped setups; mixed/malformed sessions fail closed),
//   • calculation convention cohort (legacy vs normalized frozen snapshots),
//     and
//   • activation attribution for arrival on a specific historical run (the
//     all-time baseline itself remains setup + convention scoped).
// The first-ever date is a baseline, a tie is not a record (`isE1rmPr` owns the
// epsilon), and two sessions on one date contribute one event per bucket.
// =============================================================================
import { E1RM_PR_EPSILON, estimatedE1rmForSet, isE1rmPr } from './e1rm.js';
import { setCalculationCohort } from '../workout/set-calculator.js';
import { indexSlotsByDate } from '../analytics/weekly-aggregate.js';
import { slotActivationId } from '../state/activation-identity.js';
import {
  conventionLabelFor, setupBucketKey, setupLabelFor, slotComparableExerciseGroups,
} from '../analytics/comparability.js';

const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;
const legacyFirst = (a, b) => (a === 'legacy' ? -1 : b === 'legacy' ? 1 : String(a).localeCompare(String(b)));

/**
 * @param {Map<string, any[]>} allByDate deduplicated slot index
 * @param {{
 *   year?: number|string|null,
 *   setupLabel?: ((lift:string, setupId:string|null)=>string)|null,
 *   includeCohort?: boolean,
 *   activationOf?: ((slot:any)=>string|undefined)|null,
 * }} [options]
 * @returns {Array<{ lift: string, e1rm: number, date: string, previousBest: number, setupId?: string, setupLabel?: string, cohort?: string, conventionLabel?: string, activationId?: string }>}
 *   Date-ascending events (unsorted for display; callers choose a presentation
 *   order). `year` filters which events are RETURNED, not the running baseline:
 *   a 2025 best still sets the bar for 2026's first record. Events are isolated
 *   per canonical lift + setup bucket + calculation convention; the legacy
 *   default omits the new `cohort`/`activationId` metadata to preserve its
 *   historical object shape.
 */
export function collectE1rmPrEvents(allByDate, {
  year = null, setupLabel = null, includeCohort = false, activationOf = null,
} = {}) {
  /** @type {Map<string, Map<string, Map<string, Map<string, { best: number, slot: any }>>>>} */
  const bestByLift = new Map();

  for (const [date, slots] of allByDate || []) {
    for (const slot of slots || []) {
      for (const group of slotComparableExerciseGroups(slot)) {
        // Mixed or malformed setups are not comparable evidence for any bucket.
        if (!group.setup.ok) continue;
        const identity = group.name;
        const setupKey = setupBucketKey(group.setup.setupId);
        const liftMap = bestByLift.get(identity) || new Map();
        const bySetup = liftMap.get(setupKey) || new Map();
        let dateMap = bySetup.get(date);
        if (!dateMap) {
          dateMap = new Map();
          bySetup.set(date, dateMap);
        }
        for (const set of group.workingSets) {
          const estimate = estimatedE1rmForSet(identity, set);
          if (!(estimate > 0)) continue;
          const cohort = setCalculationCohort(set);
          const previous = dateMap.get(cohort);
          if (!previous || estimate > previous.best) {
            dateMap.set(cohort, { best: estimate, slot });
          }
        }
        if (dateMap.size) {
          liftMap.set(setupKey, bySetup);
          bestByLift.set(identity, liftMap);
        }
      }
    }
  }

  const prefix = year == null ? null : `${year}-`;
  const events = [];
  for (const [lift, bySetup] of bestByLift) {
    // Stable order: legacy first, then setup ids and convention buckets. This
    // keeps event order deterministic when one lift has multiple setup lines.
    const setupKeys = [...bySetup.keys()].sort((a, b) => (a === 'legacy' ? -1 : b === 'legacy' ? 1 : a.localeCompare(b)));
    for (const setupKey of setupKeys) {
      const byDate = bySetup.get(setupKey);
      const setupId = setupKey === 'legacy' ? null : setupKey.slice('setup:'.length);
      const orderedDates = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
      /** @type {string[]} */
      const cohortKeys = [...new Set(orderedDates.flatMap(([, dateMap]) => [...dateMap.keys()]))].sort(legacyFirst);
      for (const cohort of cohortKeys) {
        let priorBest = 0;
        for (const [date, dateMap] of orderedDates) {
          const entry = dateMap.get(cohort);
          if (!entry) continue;
          const isPr = isE1rmPr(entry.best, priorBest) && (prefix == null || date.startsWith(prefix));
          if (isPr) {
            const event = {
              lift, date,
              e1rm: round1(entry.best),
              previousBest: round1(priorBest),
            };
            if (includeCohort) event.cohort = cohort;
            if (setupId != null) {
              event.setupId = setupId;
              const label = typeof setupLabel === 'function' ? setupLabel(lift, setupId) : '';
              if (label) event.setupLabel = label;
            }
            if (typeof activationOf === 'function') {
              const activationId = activationOf(entry.slot);
              if (typeof activationId === 'string' && activationId) event.activationId = activationId;
            }
            events.push(event);
          }
          if (entry.best > priorBest) priorBest = entry.best;
        }
      }
    }
  }
  return events;
}

/**
 * The all-time table plus the dated feed. Both come from the same bucket scan,
 * so the feed can never contradict the table. Each row is one canonical lift +
 * exact setup bucket + calculation convention: incompatible conventions cannot
 * compete for an all-time best or share a PR count. Legacy unstamped rows keep
 * their historical fields; overlapping-convention labels appear only when a
 * lift+setup has more than one convention row so ordinary legacy data reads
 * exactly as before.
 * @param {any} state
 * @param {{ feedLimit?: number }} [options]
 */
export function buildRecordIndex(state, { feedLimit = 60 } = {}) {
  const allByDate = indexSlotsByDate(state).allByDate;
  const allEvents = collectE1rmPrEvents(allByDate, {
    setupLabel: (lift, setupId) => setupLabelFor(state, lift, setupId),
    includeCohort: true,
    activationOf: (slot) => slotActivationId(state, slot),
  });

  const rowKey = (lift, setupId, cohort) => JSON.stringify([String(lift), setupId ?? null, String(cohort)]);
  const baseKey = (lift, setupId) => JSON.stringify([String(lift), setupId ?? null]);
  /** @type {Map<string, any>} */
  const byKey = new Map();
  // Chronological scan makes equal-best dates deterministic (earliest wins).
  const orderedDates = [...allByDate.keys()].sort();
  for (const date of orderedDates) {
    for (const slot of allByDate.get(date) || []) {
      for (const group of slotComparableExerciseGroups(slot)) {
        if (!group.setup.ok) continue;
        const setupId = group.setup.setupId;
        /** @type {Map<string, number>} */
        const cohortBest = new Map();
        for (const set of group.workingSets) {
          const estimate = estimatedE1rmForSet(group.name, set);
          if (!(estimate > 0)) continue;
          const cohort = setCalculationCohort(set);
          if (estimate > (cohortBest.get(cohort) || 0)) cohortBest.set(cohort, estimate);
        }
        for (const [cohort, best] of cohortBest) {
          const key = rowKey(group.name, setupId, cohort);
          let row = byKey.get(key);
          if (!row) {
            row = {
              lift: group.name,
              ...(setupId != null
                ? { setupId, setupLabel: setupLabelFor(state, group.name, setupId) }
                : {}),
              cohort,
              bestE1rm: 0,
              bestDate: null,
              prCount: 0,
            };
            byKey.set(key, row);
          }
          if (best > row.bestE1rm) {
            row.bestE1rm = best;
            row.bestDate = date;
          }
        }
      }
    }
  }
  for (const event of allEvents) {
    const row = byKey.get(rowKey(event.lift, event.setupId ?? null, event.cohort ?? 'legacy'));
    if (row) row.prCount += 1;
  }

  // Disambiguate convention labels only when one lift + setup bucket actually
  // carries more than one compatible-evidence convention.
  /** @type {Map<string, Set<string>>} */
  const cohortsByBase = new Map();
  for (const row of byKey.values()) {
    const key = baseKey(row.lift, row.setupId ?? null);
    if (!cohortsByBase.has(key)) cohortsByBase.set(key, new Set());
    cohortsByBase.get(key).add(row.cohort);
  }
  for (const row of byKey.values()) {
    const cohorts = cohortsByBase.get(baseKey(row.lift, row.setupId ?? null));
    if (cohorts && cohorts.size > 1) row.conventionLabel = conventionLabelFor(row.cohort, cohorts);
  }
  for (const event of allEvents) {
    const cohorts = cohortsByBase.get(baseKey(event.lift, event.setupId ?? null));
    if (cohorts && cohorts.size > 1) {
      event.conventionLabel = conventionLabelFor(event.cohort ?? 'legacy', cohorts);
    }
  }

  const rows = [...byKey.values()]
    .map((row) => ({ ...row, bestE1rm: round1(row.bestE1rm) }))
    .sort((a, b) => b.bestE1rm - a.bestE1rm
      || a.lift.localeCompare(b.lift)
      || String(a.setupLabel || '').localeCompare(String(b.setupLabel || ''))
      || String(a.conventionLabel || '').localeCompare(String(b.conventionLabel || '')));
  const feed = [...allEvents]
    .sort((a, b) => b.date.localeCompare(a.date)
      || a.lift.localeCompare(b.lift)
      || String(a.setupId || '').localeCompare(String(b.setupId || ''))
      || (a.cohort === 'legacy' ? -1 : b.cohort === 'legacy' ? 1 : String(a.cohort || '').localeCompare(String(b.cohort || ''))));
  return {
    rows,
    // Complete dated event list for range/period consumers; `feed` is only a
    // presentation slice and must never be used to decide whether a historical
    // window contains PRs.
    allEvents: feed,
    feed: feed.slice(0, feedLimit),
    feedTotal: feed.length,
    hasData: rows.length > 0,
    epsilon: E1RM_PR_EPSILON,
  };
}
