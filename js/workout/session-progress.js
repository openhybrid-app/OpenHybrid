// @ts-check
// =============================================================================
// SESSION SET PROGRESS — one working-vs-warm-up counting contract.
//
// The active cockpit stats, exercise cards, rail, session outline, Finish
// review, receipt and History must never disagree about what a ticked row
// means. Warm-ups stay legitimate logged work but are never counted as working
// sets (or prescribed work). Every surface reads these counters instead of
// re-deriving its own "done" rule.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { isCompletedSet, isWarmupSet, isValidWorkingSet } from '../set-utils.js';

/**
 * @param {any[]|null|undefined} sets
 * @returns {{ workingDone:number, workingTotal:number, workingRemaining:number, warmupsDone:number, warmupTotal:number }}
 */
export function setProgressCounts(sets) {
  const list = Array.isArray(sets) ? sets : [];
  let workingDone = 0;
  let workingTotal = 0;
  let warmupsDone = 0;
  let warmupTotal = 0;
  for (const set of list) {
    if (!set || typeof set !== 'object') continue;
    if (isWarmupSet(set)) {
      warmupTotal += 1;
      if (isCompletedSet(set)) warmupsDone += 1;
      continue;
    }
    workingTotal += 1;
    if (isValidWorkingSet(set)) workingDone += 1;
  }
  return {
    workingDone,
    workingTotal,
    workingRemaining: Math.max(0, workingTotal - workingDone),
    warmupsDone,
    warmupTotal,
  };
}

/**
 * Aggregate several stored exercise arrays (all active session lifts or a
 * named subset).
 * @param {Record<string, any[]>|null|undefined} lifts
 * @param {string[]|null} [names]
 */
export function aggregateSetProgress(lifts, names = null) {
  const keys = Array.isArray(names) ? names : Object.keys(lifts || {});
  let workingDone = 0;
  let workingTotal = 0;
  let warmupsDone = 0;
  let warmupTotal = 0;
  for (const name of keys) {
    const counts = setProgressCounts(lifts?.[name]);
    workingDone += counts.workingDone;
    workingTotal += counts.workingTotal;
    warmupsDone += counts.warmupsDone;
    warmupTotal += counts.warmupTotal;
  }
  return {
    workingDone,
    workingTotal,
    workingRemaining: Math.max(0, workingTotal - workingDone),
    warmupsDone,
    warmupTotal,
  };
}

/** Short human label for completed warm-ups, or '' when none are completed. */
export function warmupProgressLabel(warmupsDone) {
  const count = Math.max(0, Math.floor(Number(warmupsDone) || 0));
  if (!count) return '';
  return `${count} warm-up${count === 1 ? '' : 's'} completed`;
}

/** Compact modifier used in a counter label, e.g. "1 warm-up". */
export function warmupCountLabel(warmupsDone) {
  const count = Math.max(0, Math.floor(Number(warmupsDone) || 0));
  if (!count) return '';
  return `${count} warm-up${count === 1 ? '' : 's'}`;
}
