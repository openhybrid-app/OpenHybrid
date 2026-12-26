// @ts-check
// =============================================================================
// REP-RANGE AND INTENSITY MIX (A4)
//
// "What kind of work am I actually doing?" — the share of completed working
// sets by rep range and by recorded effort (RIR, or RPE converted by the shared
// effort owner). Holds and carries have no reps, so they are excluded from the
// rep mix but still count for effort when rated.
//
// This is descriptive: the goal line states the observed mix against what that
// goal emphasises, and never prescribes a rep scheme.
// =============================================================================
import { isValidWorkingSet } from '../set-utils.js';
import { canonicalRecordView } from '../workout/canonical-set-view.js';
import { effortForSet, isFailedSet } from '../workout/effort.js';
import { addDaysISO } from '../dates.js';
import { inRange } from './ranges.js';
import { indexSlotsByDate, weekStartOf } from './weekly-aggregate.js';
import { allocatePercentages } from './percent.js';

export const REP_BANDS = Object.freeze([
  { key: 'max', label: '1–3', min: 1, max: 3 },
  { key: 'strength', label: '4–6', min: 4, max: 6 },
  { key: 'hypertrophy', label: '7–12', min: 7, max: 12 },
  { key: 'endurance', label: '13+', min: 13, max: Infinity },
]);

export const EFFORT_BANDS = Object.freeze([
  { key: 'max', label: 'RIR 0–1', test: (rir) => rir <= 1 },
  { key: 'hard', label: 'RIR 2–3', test: (rir) => rir > 1 && rir <= 3 },
  { key: 'moderate', label: 'RIR 4+', test: (rir) => rir > 3 },
]);

/** @param {number} reps */
function repBandKey(reps) {
  return REP_BANDS.find((band) => reps >= band.min && reps <= band.max)?.key || 'endurance';
}

/** @param {string} goal @param {Record<string, number>} repShare */
function goalFit(goal, repShare) {
  const low = (repShare.max || 0) + (repShare.strength || 0);
  const mid = repShare.hypertrophy || 0;
  if (goal === 'strength') {
    return low >= 50
      ? { tone: 'ok', text: `Most working sets (${low}%) sit in the 1–6 strength range.` }
      : { tone: 'note', text: `Most sets are above 6 reps — the 1–6 strength range is ${low}%.` };
  }
  if (goal === 'hybrid') {
    return low + mid >= 80
      ? { tone: 'ok', text: `${low}% of sets are 1–6 and ${mid}% are 7–12 — strength and hypertrophy lead the mix.` }
      : { tone: 'note', text: `${repShare.endurance || 0}% of sets are 13+ reps; the 1–12 working ranges hold ${low + mid}%.` };
  }
  return {
    tone: 'note',
    text: `Lifting mix: ${low}% at 1–6 and ${mid}% at 7–12 reps. Endurance work is measured in the Endurance band.`,
  };
}

/**
 * @param {any} state
 * @param {{ range: any, goal?: string }} options
 */
/**
 * The one eligible-set walk. Holds/carries pass `isValidWorkingSet`; warm-ups
 * and uncompleted rows never reach either consumer.
 * @param {any} state
 * @param {any} range
 * @param {(set: any, dateISO: string) => void} visit
 */
function forEachWorkingSet(state, range, visit) {
  if (!range) throw new Error('analytics effort: range is required');
  const index = indexSlotsByDate(state);
  for (const [dateISO, slots] of index.allByDate) {
    if (!inRange(dateISO, range)) continue;
    for (const slot of slots) {
      for (const sets of Object.values(slot.lifts || {})) {
        if (!Array.isArray(sets)) continue;
        for (const set of sets) {
          if (isValidWorkingSet(set)) visit(set, dateISO);
        }
      }
    }
  }
}

export function buildIntensityMix(state, { range, goal = 'hybrid' } = /** @type {any} */ ({})) {
  if (!range) throw new Error('buildIntensityMix: range is required');

  /** @type {Record<string, number>} */
  const repCounts = Object.fromEntries(REP_BANDS.map((band) => [band.key, 0]));
  /** @type {Record<string, number>} */
  const effortCounts = Object.fromEntries(EFFORT_BANDS.map((band) => [band.key, 0]));
  let totalRepSets = 0;
  let ratedSets = 0;
  let unratedSets = 0;

  forEachWorkingSet(state, range, (set) => {
    const reps = parseInt(canonicalRecordView(set)?.r, 10) || 0;
    if (reps > 0) {
      repCounts[repBandKey(reps)] += 1;
      totalRepSets += 1;
    }
    const effort = effortForSet(set);
    if (effort.rated) {
      const band = EFFORT_BANDS.find((entry) => entry.test(effort.rir));
      if (band) { effortCounts[band.key] += 1; ratedSets += 1; }
    } else {
      unratedSets += 1;
    }
  });

  const repShare = allocatePercentages(repCounts, totalRepSets);
  const effortShare = allocatePercentages(effortCounts, ratedSets);
  const repBands = REP_BANDS.map((band) => ({
    key: band.key, label: band.label, count: repCounts[band.key], sharePct: repShare[band.key] || 0,
  }));
  const effortBands = EFFORT_BANDS.map((band) => ({
    key: band.key, label: band.label, count: effortCounts[band.key], sharePct: effortShare[band.key] || 0,
  }));

  return {
    range,
    goal,
    totalRepSets,
    ratedSets,
    unratedSets,
    repBands,
    effortBands,
    // Small samples are shown as counts elsewhere; the mix needs a handful of
    // sets before percentages mean anything.
    hasRepMix: totalRepSets >= 5,
    hasEffortMix: ratedSets >= 3,
    goalFit: totalRepSets >= 5 ? goalFit(goal, repShare) : null,
  };
}

// =============================================================================
// IM3 — recorded effort detail
//
// The A4 mix answers "what kind of work?"; this answers "how close to failure,
// and how much of the record can answer that?". It deliberately does NOT reuse
// effortForSet() for provenance: an imported RIR above the logger's 0–4 scale is
// valid historic data, a boolean is not a rating, and an explicit out-of-domain
// direct rating must not fall back to an RPE that could contradict it.
// =============================================================================

/** @param {any} value @returns {number|null} */
function strictNumeric(value) {
  if (value == null || Array.isArray(value) || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  try {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}

/** A direct RIR field is present unless it is null/blank/boolean/array. */
function hasDirectRir(set) {
  if (!set || typeof set !== 'object') return false;
  if (!Object.prototype.hasOwnProperty.call(set, 'rir')) return false;
  const value = set.rir;
  return value != null && value !== '' && !Array.isArray(value) && typeof value !== 'boolean';
}

/**
 * One set's effort for analytics, with provenance.
 * @param {any} set
 * @returns {{ rated: boolean, rir: number|null, source: 'recorded'|'estimated'|null, capped: boolean, failure: boolean, invalidDirect: boolean }}
 */
function effortReading(set) {
  const source = set && typeof set === 'object' && !Array.isArray(set) ? set : {};
  const failure = isFailedSet(source);
  const direct = strictNumeric(source.rir);
  if (hasDirectRir(source)) {
    // A non-finite numeric direct rating is out of domain, not missing.
    if (typeof source.rir === 'number' && !Number.isFinite(source.rir)) {
      return { rated: false, rir: null, source: null, capped: false, failure, invalidDirect: true };
    }
    if (direct != null) {
      if (direct < 0 || direct > 10) {
        return { rated: false, rir: null, source: null, capped: false, failure, invalidDirect: true };
      }
      return { rated: true, rir: direct, source: 'recorded', capped: direct === 4, failure, invalidDirect: false };
    }
    // Malformed/boolean/blank direct field: treat as missing, not as a rating.
  }
  const rpe = strictNumeric(source.rpe);
  if (rpe != null) {
    if (rpe < 0 || rpe > 10) {
      return { rated: false, rir: null, source: null, capped: false, failure, invalidDirect: false };
    }
    return {
      rated: true,
      rir: Math.round((10 - rpe) * 100) / 100,
      source: 'estimated',
      capped: false,
      failure,
      invalidDirect: false,
    };
  }
  return { rated: false, rir: null, source: null, capped: false, failure, invalidDirect: false };
}

/** @param {string} dateISO */
function monthStartOf(dateISO) { return `${dateISO.slice(0, 7)}-01`; }

/** @param {string} startISO @param {number} count */
function addMonthsISO(startISO, count) {
  const year = Number(startISO.slice(0, 4));
  const month = Number(startISO.slice(5, 7)) - 1 + count;
  const date = new Date(Date.UTC(year, month, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/** @param {string} dateISO */
function yearStartOf(dateISO) { return `${dateISO.slice(0, 4)}-01-01`; }

/** @param {string} dateISO */
function yearEndOf(dateISO) { return `${dateISO.slice(0, 4)}-12-31`; }

/** @param {any} range @param {Array<{dateISO:string}>} records */
function trendGranularity(range, records) {
  if (range.id === '30d' || range.id === '3m') return 'week';
  if (range.id === '1y') return 'month';
  const dates = records.map((record) => record.dateISO).sort();
  const start = range.startISO || dates[0];
  const end = range.endISO || dates[dates.length - 1];
  if (!start || !end) return 'month';
  const months = (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12
    + (Number(end.slice(5, 7)) - Number(start.slice(5, 7))) + 1;
  return months > 24 ? 'year' : 'month';
}

/**
 * Calendar buckets clipped to the inherited range. Empty buckets remain in the
 * list so the trend can cut a line at a gap instead of joining across it.
 * @param {any} range
 * @param {Array<{dateISO:string, rated:boolean, atMost3:boolean}>} records
 */
function buildEffortBuckets(range, records) {
  const dates = records.map((record) => record.dateISO).sort();
  const startISO = range.startISO || dates[0] || null;
  if (!startISO) return { granularity: null, buckets: [] };
  const granularity = trendGranularity(range, records);
  const buckets = [];
  const push = (key, naturalStart, naturalEnd, clippedStart, clippedEnd) => {
    buckets.push({
      key,
      startISO: clippedStart,
      endISO: clippedEnd,
      partial: clippedStart !== naturalStart || clippedEnd !== naturalEnd,
      logged: 0,
      rated: 0,
      atMost3: 0,
      share: null,
      eligible: false,
    });
  };

  if (granularity === 'week') {
    let cursor = weekStartOf(startISO);
    while (cursor <= range.endISO) {
      const weekEnd = addDaysISO(cursor, 6);
      const clippedStart = range.startISO && cursor < range.startISO ? range.startISO : cursor;
      const clippedEnd = weekEnd > range.endISO ? range.endISO : weekEnd;
      push(cursor, cursor, weekEnd, clippedStart, clippedEnd);
      cursor = addDaysISO(cursor, 7);
    }
  } else if (granularity === 'month') {
    let cursor = monthStartOf(startISO);
    while (cursor <= range.endISO) {
      const next = addMonthsISO(cursor, 1);
      const monthEnd = addDaysISO(next, -1);
      const clippedStart = range.startISO && cursor < range.startISO ? range.startISO : cursor;
      const clippedEnd = monthEnd > range.endISO ? range.endISO : monthEnd;
      push(cursor.slice(0, 7), cursor, monthEnd, clippedStart, clippedEnd);
      cursor = next;
    }
  } else {
    let cursor = yearStartOf(startISO);
    while (cursor <= range.endISO) {
      const yearEnd = yearEndOf(cursor);
      const clippedStart = range.startISO && cursor < range.startISO ? range.startISO : cursor;
      const clippedEnd = yearEnd > range.endISO ? range.endISO : yearEnd;
      push(cursor.slice(0, 4), cursor, yearEnd, clippedStart, clippedEnd);
      cursor = `${Number(cursor.slice(0, 4)) + 1}-01-01`;
    }
  }

  const keyOf = (dateISO) => (granularity === 'week'
    ? weekStartOf(dateISO)
    : granularity === 'month' ? dateISO.slice(0, 7) : dateISO.slice(0, 4));
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  for (const record of records) {
    const bucket = byKey.get(keyOf(record.dateISO));
    if (!bucket) continue;
    bucket.logged += 1;
    if (record.rated) {
      bucket.rated += 1;
      if (record.atMost3) bucket.atMost3 += 1;
    }
  }
  for (const bucket of buckets) {
    bucket.share = bucket.rated > 0 ? Math.round((100 * bucket.atMost3) / bucket.rated) : null;
    bucket.eligible = bucket.rated >= 3;
  }
  return {
    granularity,
    buckets,
    hasBucketData: buckets.some((bucket) => bucket.logged > 0),
    hasTrend: buckets.filter((bucket) => bucket.eligible).length >= 2,
  };
}

/**
 * Coverage, inclusive RIR split, source provenance and the calendar trend for
 * the inherited Progress range.
 * @param {any} state
 * @param {{ range: any }} options
 */
export function buildSetEffort(state, { range } = /** @type {any} */ ({})) {
  if (!range) throw new Error('buildSetEffort: range is required');
  const counts = { zeroToOne: 0, overOneToThree: 0, overThree: 0 };
  const records = [];
  let totalSets = 0;
  let ratedSets = 0;
  let failureOnly = 0;
  let recordedCount = 0;
  let estimatedCount = 0;
  let cappedCount = 0;
  let rirSum = 0;

  forEachWorkingSet(state, range, (set, dateISO) => {
    totalSets += 1;
    const reading = effortReading(set);
    if (reading.rated) {
      ratedSets += 1;
      rirSum += reading.rir;
      if (reading.source === 'recorded') recordedCount += 1;
      else estimatedCount += 1;
      if (reading.capped) cappedCount += 1;
      if (reading.rir <= 1) counts.zeroToOne += 1;
      else if (reading.rir <= 3) counts.overOneToThree += 1;
      else counts.overThree += 1;
    } else if (reading.failure) {
      failureOnly += 1;
    }
    records.push({
      dateISO,
      rated: reading.rated,
      atMost3: reading.rated && reading.rir <= 3,
    });
  });

  const shares = allocatePercentages(counts, ratedSets);
  const atMost3 = counts.zeroToOne + counts.overOneToThree;
  const shareAtMost3 = ratedSets > 0 ? Math.round((100 * atMost3) / ratedSets) : null;
  const meanRaw = ratedSets > 0 ? rirSum / ratedSets : null;
  const meanRir = meanRaw == null
    ? null
    : cappedCount > 0 ? Math.floor((meanRaw + 1e-9) * 10) / 10 : Math.round(meanRaw * 10) / 10;
  const trend = buildEffortBuckets(range, records);

  return {
    range,
    totalSets,
    ratedSets,
    unratedSets: totalSets - ratedSets,
    failureOnly,
    recordedCount,
    estimatedCount,
    cappedCount,
    counts,
    shares,
    atMost3,
    shareAtMost3,
    meanRir,
    meanIsLowerBound: cappedCount > 0,
    hasSets: totalSets > 0,
    hasRatings: ratedSets > 0,
    hasSplit: ratedSets >= 3,
    trend,
  };
}
