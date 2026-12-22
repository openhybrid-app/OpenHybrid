// @ts-check
// =============================================================================
// MUSCLES MODEL (js/analytics/muscles.js)
//
// "Is the volume where I need it?" — credited sets per muscle over the selected
// window, bucketed by week/month/year, with distribution and the change against
// the equal-length previous window.
//
// One credit definition, owned elsewhere: `muscleCreditsForExercise` returns
// 1 for a primary mover, 0.5 for a synergist and 0.25 for an assisting muscle.
// A muscle's "sets" count IS the sum of those credits, so a compound set can be
// one set for the chest and half a set for the triceps — which is exactly how
// the volume guide and the body map already count.
//
// Warm-ups never contribute (they are preparation, not training evidence), and
// holds/carries count as sets with zero tonnage — the set-shape rules live in
// set-utils and are not re-implemented here.
// =============================================================================
import { addDaysISO, daysBetween, formatDayMonthShort } from '../dates.js';
import { MUSCLE_LABELS, VOLUME_LANDMARKS, classifyVolume } from './calculations/volume-landmarks.js';
import { MUSCLE_GROUPS, muscleCreditsForExercise, resolveExercise } from '../exercises/catalog.js';
import { buildSessionMuscles } from '../home/session-muscles.js';
import { allocatePercentages } from './percent.js';
import { isValidWorkingSet, setVolume } from '../set-utils.js';
import { indexSlotsByDate, weekStartOf } from './weekly-aggregate.js';
import { inRange } from './ranges.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MAX_BUCKETS = 104;
const round1 = (value) => Math.round(value * 10) / 10;

/** Anatomical muscle → its six-group browsing id, for colour. */
const GROUP_OF = Object.freeze(Object.fromEntries(
  Object.entries(MUSCLE_GROUPS).flatMap(([groupId, group]) => group.muscles.map((muscle) => [muscle, groupId])),
));

/** @param {string} dateISO @param {'week'|'month'|'year'} grouping */
function bucketKeyOf(dateISO, grouping) {
  if (grouping === 'year') return dateISO.slice(0, 4);
  if (grouping === 'month') return dateISO.slice(0, 7);
  return /** @type {string} */ (weekStartOf(dateISO));
}

/** @param {string} key @param {'week'|'month'|'year'} grouping */
function bucketLabelOf(key, grouping) {
  if (grouping === 'year') return key;
  if (grouping === 'month') {
    const [year, month] = key.split('-');
    return `${MONTHS[Number(month) - 1] || month} ${year.slice(2)}`;
  }
  return formatDayMonthShort(key);
}

/** Every bucket start between two dates, oldest → newest. */
function bucketKeysIn(startISO, endISO, grouping) {
  const keys = [];
  if (grouping === 'week') {
    let cursor = /** @type {string} */ (weekStartOf(startISO));
    while (cursor && cursor <= endISO) {
      keys.push(cursor);
      cursor = /** @type {string} */ (addDaysISO(cursor, 7));
    }
    // Keep the NEWEST buckets when the window exceeds the cap: dropping the
    // recent weeks while the headline counted them was the bug.
    return keys.length > MAX_BUCKETS ? keys.slice(-MAX_BUCKETS) : keys;
  }
  if (grouping === 'month') {
    let [year, month] = startISO.split('-').map(Number);
    while (true) {
      const key = `${year}-${String(month).padStart(2, '0')}`;
      if (`${key}-01` > endISO) break;
      keys.push(key);
      month += 1;
      if (month > 12) { month = 1; year += 1; }
      if (keys.length > MAX_BUCKETS * 2) break; // hard stop on absurd spans
    }
    return keys.length > MAX_BUCKETS ? keys.slice(-MAX_BUCKETS) : keys;
  }
  for (let year = Number(startISO.slice(0, 4)); year <= Number(endISO.slice(0, 4)); year++) {
    keys.push(String(year));
  }
  return keys;
}

/**
 * @param {any} state
 * @param {{
 *   range: any,
 *   previous?: { startISO: string, endISO: string }|null,
 *   grouping?: 'week'|'month'|'year',
 *   unit?: string,
 * }} options
 */
export function buildMuscleModel(state, options = /** @type {any} */ ({})) {
  const range = options.range;
  if (!range) throw new Error('buildMuscleModel: range is required');
  const grouping = options.grouping === 'month' || options.grouping === 'year' ? options.grouping : 'week';

  const byDate = state?.weeks ? collectDatedLifts(state) : new Map();

  /** @type {Record<string, number>} muscle → credited sets */
  const totals = {};
  /** @type {Record<string, number>} muscle → direct (primary) credits */
  const directTotals = {};
  /** @type {Record<string, number>} muscle → assisting credits */
  const assistingTotals = {};
  /** @type {Record<string, Map<string, { id: string, name: string, directSets: number, assistingSets: number, sets: number, dates: Set<string> }>>} */
  const exerciseContrib = {};
  /** @type {Record<string, number>} muscle → credited tonnage */
  const volume = {};
  /** @type {Record<string, number>} */
  const lastTrained = {};
  /** @type {Record<string, Record<string, number>>} bucket → muscle → sets */
  const bucketsByMuscle = {};
  /** @type {Record<string, number>} muscle → sessions (training dates) */
  const sessions = {};
  /** @type {Record<string, Record<string, number>>} bucket → muscle → sessions */
  const bucketSessions = {};
  /** @type {Record<string, any[]>} muscle → merged sets, for the body map only */
  const liftsForMap = {};
  let totalSets = 0;
  let totalWorkingSets = 0;
  let mappedWorkingSets = 0;
  let unmappedWorkingSets = 0;
  // The earliest kept date, so an unbounded range can chart its whole history.
  // Falling back to `range.endISO` here charted ONE bucket while the headline
  // counted every session ever.
  /** @type {string|null} */
  let earliestISO = null;

  for (const [dateISO, dayLifts] of byDate) {
    if (!inRange(dateISO, range)) continue;
    if (!earliestISO || dateISO < earliestISO) earliestISO = dateISO;
    const key = bucketKeyOf(dateISO, grouping);
    const bucket = bucketsByMuscle[key] || (bucketsByMuscle[key] = {});
    const bucketSession = bucketSessions[key] || (bucketSessions[key] = {});
    const musclesToday = new Set();

    for (const [liftName, sets] of Object.entries(dayLifts)) {
      if (!Array.isArray(sets)) continue;
      const credits = muscleCreditsForExercise(liftName);
      const working = sets.filter(isValidWorkingSet);
      if (!working.length) continue;
      totalWorkingSets += working.length;
      const mapped = !!credits && Object.values(credits).some((credit) => Number(credit) > 0);
      if (!mapped) {
        unmappedWorkingSets += working.length;
        continue;
      }
      mappedWorkingSets += working.length;
      (liftsForMap[liftName] ||= []).push(...working);
      const canonical = resolveExercise(liftName);
      const exerciseId = canonical?.id || `custom:${liftName}`;
      const exerciseName = canonical?.name || liftName;

      for (const set of working) {
        const tonnage = setVolume(set);
        for (const [muscle, rawCredit] of Object.entries(credits)) {
          const credit = Number(rawCredit);
          if (!(credit > 0)) continue;
          totals[muscle] = (totals[muscle] || 0) + credit;
          if (credit >= 1) directTotals[muscle] = (directTotals[muscle] || 0) + credit;
          else assistingTotals[muscle] = (assistingTotals[muscle] || 0) + credit;
          volume[muscle] = (volume[muscle] || 0) + tonnage * credit;
          bucket[muscle] = (bucket[muscle] || 0) + credit;
          musclesToday.add(muscle);
          if (!lastTrained[muscle] || dateISO > lastTrained[muscle]) lastTrained[muscle] = dateISO;
          let byExercise = exerciseContrib[muscle];
          if (!byExercise) byExercise = exerciseContrib[muscle] = new Map();
          let entry = byExercise.get(exerciseId);
          if (!entry) {
            entry = { id: exerciseId, name: exerciseName, directSets: 0, assistingSets: 0, sets: 0, dates: new Set() };
            byExercise.set(exerciseId, entry);
          }
          if (credit >= 1) entry.directSets += credit;
          else entry.assistingSets += credit;
          entry.sets += credit;
          entry.dates.add(dateISO);
        }
        // The denominator is the sum of ALL credits, so per-muscle shares add
        // up to 100 exactly. A compound set contributes 1 to the prime mover
        // and 0.5 to a synergist — "credited sets", not a raw set count.
        totalSets += Object.values(credits)
          .reduce((sum, credit) => sum + (Number(credit) > 0 ? Number(credit) : 0), 0);
      }
    }
    // A session is a training DATE: one compound day trains chest and triceps
    // once each, not once per lift or per set. Warm-up-only days never get here.
    for (const muscle of musclesToday) {
      sessions[muscle] = (sessions[muscle] || 0) + 1;
      bucketSession[muscle] = (bucketSession[muscle] || 0) + 1;
    }
  }

  const previousShares = options.previous ? sharesFor(state, options.previous) : null;
  const previousSessions = options.previous ? sessionsFor(state, options.previous) : null;
  const previousTotals = options.previous ? totalsFor(state, options.previous) : null;
  const workoutsByMuscle = state?.weeks ? workoutContributions(state, range) : {};

  // Historical weekly trend: the eight calendar weeks ending with the selected
  // period's week, including zero weeks so gaps stay visible.
  const anchorWeek = /** @type {string} */ (weekStartOf(range.endISO));
  const weekStarts = anchorWeek
    ? Array.from({ length: 8 }, (_, index) => /** @type {string} */ (addDaysISO(anchorWeek, -(7 - index) * 7)))
    : [];
  /** @type {Record<string, Record<string, { sets: number, directSets: number, assistingSets: number }>>} */
  const weeklyAcc = {};
  if (weekStarts.length) {
    const firstWeek = weekStarts[0];
    for (const [dateISO, dayLifts] of byDate) {
      if (dateISO < firstWeek || dateISO > range.endISO) continue;
      const weekISO = weekStartOf(dateISO);
      if (!weekISO || !weekStarts.includes(weekISO)) continue;
      for (const [liftName, sets] of Object.entries(dayLifts)) {
        if (!Array.isArray(sets)) continue;
        const credits = muscleCreditsForExercise(liftName);
        if (!credits) continue;
        const working = sets.filter(isValidWorkingSet);
        if (!working.length) continue;
        for (const set of working) {
          for (const [muscle, rawCredit] of Object.entries(credits)) {
            const credit = Number(rawCredit);
            if (!(credit > 0)) continue;
            const weeksForMuscle = weeklyAcc[muscle] || (weeklyAcc[muscle] = {});
            const entry = weeksForMuscle[weekISO] || (weeksForMuscle[weekISO] = { sets: 0, directSets: 0, assistingSets: 0 });
            entry.sets += credit;
            if (credit >= 1) entry.directSets += credit;
            else entry.assistingSets += credit;
          }
        }
      }
    }
  }
  const weeklyFor = (key) => weekStarts.map((weekISO) => {
    const entry = weeklyAcc[key]?.[weekISO];
    return {
      weekISO,
      label: formatDayMonthShort(weekISO),
      sets: round1(entry?.sets || 0),
      directSets: round1(entry?.directSets || 0),
      assistingSets: round1(entry?.assistingSets || 0),
    };
  });

  // Rounding each share independently summed to 99.9 for three equal muscles.
  // Largest-remainder keeps the column honest: the parts add up to the whole.
  const shareOf = allocatePercentages(totals, totalSets);

  const weeksInWindow = weeksInRange(range, earliestISO);
  const muscles = Object.entries(totals)
    .map(([key, sets]) => {
      const sharePct = shareOf[key] || 0;
      // A muscle with training this window and none last window has a REAL
      // delta (+share), not an unknown one. `null` is reserved for "the
      // previous window had no training at all", where a comparison would be
      // invented rather than measured.
      const previousSharePct = previousShares ? (previousShares[key] ?? 0) : null;
      const deltaPct = previousSharePct == null ? null : round1(sharePct - previousSharePct);
      const previousSets = previousTotals ? round1(previousTotals[key] ?? 0) : null;
      const deltaSets = previousSets == null ? null : round1(sets - previousSets);
      const deltaSetsPct = previousSets != null && previousSets > 0
        ? round1(((sets - previousSets) / previousSets) * 100)
        : null;
      const exercises = [...(exerciseContrib[key]?.values() || [])]
        .map((entry) => ({
          id: entry.id,
          name: entry.name,
          directSets: round1(entry.directSets),
          assistingSets: round1(entry.assistingSets),
          sets: round1(entry.sets),
          sessions: entry.dates.size,
        }))
        .sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name));
      return {
        key,
        label: MUSCLE_LABELS[key] || key,
        group: GROUP_OF[key] || 'core',
        sets: round1(sets),
        directSets: round1(directTotals[key] || 0),
        assistingSets: round1(assistingTotals[key] || 0),
        volumeKg: Math.round(volume[key] || 0),
        sharePct,
        previousSharePct,
        deltaPct,
        previousSets,
        deltaSets,
        deltaSetsPct,
        status: deltaPct == null ? 'none' : deltaPct >= 10 ? 'up' : deltaPct <= -10 ? 'down' : 'steady',
        lastTrainedISO: lastTrained[key] || null,
        weeklyAverage: weeksInWindow > 0 ? round1(sets / weeksInWindow) : 0,
        landmarks: VOLUME_LANDMARKS[key] || null,
        volumeZone: VOLUME_LANDMARKS[key] ? classifyVolume(weeksInWindow > 0 ? sets / weeksInWindow : 0, VOLUME_LANDMARKS[key]) : null,
        sessions: sessions[key] || 0,
        previousSessions: previousSessions ? (previousSessions[key] ?? 0) : null,
        sessionsDelta: previousSessions ? (sessions[key] || 0) - (previousSessions[key] ?? 0) : null,
        weekly: weeklyFor(key),
        exercises: exercises.slice(0, 8),
        workouts: (workoutsByMuscle[key] || []).slice(0, 8),
      };
    })
    .sort((a, b) => b.sets - a.sets || a.label.localeCompare(b.label));

  // The headline is the sum of the ROWS, not an independently rounded total:
  // they disagreed by a tenth whenever a muscle rounded down.
  const displayedTotal = round1(muscles.reduce((sum, muscle) => sum + muscle.sets, 0));

  const startISO = range.startISO || earliestISO;
  const keys = startISO ? bucketKeysIn(startISO, range.endISO, grouping) : [];
  const buckets = keys.map((key) => ({
    key,
    label: bucketLabelOf(key, grouping),
    setsByMuscle: bucketsByMuscle[key] || {},
    sessionsByMuscle: bucketSessions[key] || {},
  }));

  // The previous equal-length window's TOTAL credited sets per bucket, aligned
  // from the end. The view draws it as a dashed reference line, never as a
  // second stack (a ghost of 19 muscles would be unreadable and invented).
  let previousBuckets = [];
  if (options.previous && buckets.length) {
    /** @type {Record<string, number>} */
    const previousTotals = {};
    for (const [dateISO, dayLifts] of byDate) {
      if (!inRange(dateISO, options.previous)) continue;
      const key = bucketKeyOf(dateISO, grouping);
      for (const [liftName, sets] of Object.entries(dayLifts)) {
        const credits = muscleCreditsForExercise(liftName);
        if (!credits) continue;
        const perSet = Object.values(credits)
          .reduce((sum, credit) => sum + (Number(credit) > 0 ? Number(credit) : 0), 0);
        if (!(perSet > 0)) continue;
        const working = sets.filter(isValidWorkingSet);
        previousTotals[key] = (previousTotals[key] || 0) + working.length * perSet;
      }
    }
    const previousKeys = bucketKeysIn(options.previous.startISO, options.previous.endISO, grouping);
    const previousSeries = previousKeys.map((key) => previousTotals[key] || 0);
    previousBuckets = buckets.map((_, index) => round1(
      previousSeries[previousSeries.length - buckets.length + index] || 0,
    ));
  }

  const map = buildSessionMuscles(liftsForMap);

  return {
    range,
    grouping,
    buckets,
    previousBuckets,
    muscles,
    totalSets: displayedTotal,
    totalWorkingSets,
    mappedWorkingSets,
    unmappedWorkingSets,
    totalVolumeKg: Math.round(Object.values(volume).reduce((sum, value) => sum + value, 0)),
    regions: map.regions,
    top: map.top,
    // The ready-made object the shared heat map expects, so the view does not
    // have to reconstruct its shape.
    bodyMap: map,
    // A window with no working sets has nothing to say; the band does not render.
    hasData: muscles.length > 0,
  };
}

/**
 * Percentages that sum to exactly 100 (largest remainder), one decimal.
 * @param {Record<string, number>} values @param {number} total
 */
/** Every dated day's lifts, deduplicated by the shared slot index. */
function collectDatedLifts(state) {
  /** @type {Map<string, Record<string, any[]>>} */
  const byDate = new Map();
  const index = indexSlotsByDate(state);
  for (const [date, slots] of index.allByDate) {
    /** @type {Record<string, any[]>} */
    const merged = {};
    for (const slot of slots) {
      for (const [lift, sets] of Object.entries(slot.lifts || {})) {
        if (!Array.isArray(sets)) continue;
        (merged[lift] ||= []).push(...sets);
      }
    }
    if (Object.keys(merged).length) byDate.set(date, merged);
  }
  return byDate;
}

/** Muscle → credited set totals for a comparison window (null when empty). */
function totalsFor(state, window) {
  const byDate = collectDatedLifts(state);
  /** @type {Record<string, number>} */
  const sets = {};
  let total = 0;
  for (const [dateISO, dayLifts] of byDate) {
    if (!inRange(dateISO, window)) continue;
    for (const [liftName, daySets] of Object.entries(dayLifts)) {
      const credits = muscleCreditsForExercise(liftName);
      if (!credits) continue;
      for (const set of daySets.filter(isValidWorkingSet)) {
        void set;
        for (const [muscle, rawCredit] of Object.entries(credits)) {
          const credit = Number(rawCredit);
          if (!(credit > 0)) continue;
          sets[muscle] = (sets[muscle] || 0) + credit;
        }
        total += Object.values(credits)
          .reduce((sum, credit) => sum + (Number(credit) > 0 ? Number(credit) : 0), 0);
      }
    }
  }
  return total > 0 ? sets : null;
}

/**
 * Exact workouts that contributed to each muscle in the selected window, with
 * the durable activity id the History detail route already uses.
 * @param {any} state @param {any} range
 */
function workoutContributions(state, range) {
  const index = indexSlotsByDate(state);
  /** @type {Record<string, Array<{ id: string, date: string, dateLabel: string, title: string, workingSets: number, sets: number }>>} */
  const out = {};
  const seen = new Set();
  for (const [dateISO, slots] of index.allByDate) {
    if (!inRange(dateISO, range)) continue;
    for (const slot of slots) {
      const activityId = slot.sessionId
        ? `strength:${slot.sessionId}`
        : `strength:${encodeURIComponent(slot.weekKey)}:${slot.day}`;
      if (seen.has(activityId)) continue;
      let workingSets = 0;
      /** @type {Record<string, number>} */
      const creditsByMuscle = {};
      for (const [liftName, sets] of Object.entries(slot.lifts || {})) {
        if (!Array.isArray(sets)) continue;
        const credits = muscleCreditsForExercise(liftName);
        if (!credits) continue;
        const working = sets.filter(isValidWorkingSet);
        if (!working.length) continue;
        workingSets += working.length;
        for (const [muscle, rawCredit] of Object.entries(credits)) {
          const credit = Number(rawCredit);
          if (!(credit > 0)) continue;
          creditsByMuscle[muscle] = (creditsByMuscle[muscle] || 0) + credit * working.length;
        }
      }
      if (!workingSets) continue;
      seen.add(activityId);
      const title = slot.customTitle || slot.sessionTitle || state?.weeks?.[slot.weekKey]?.sessionTitle || 'Strength Workout';
      for (const [muscle, credits] of Object.entries(creditsByMuscle)) {
        (out[muscle] ||= []).push({
          id: activityId,
          date: dateISO,
          dateLabel: formatDayMonthShort(dateISO),
          title,
          workingSets,
          sets: round1(credits),
        });
      }
    }
  }
  for (const list of Object.values(out)) {
    list.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  }
  return out;
}

/** Muscle → share percentage for a comparison window. */
function sharesFor(state, window) {
  const byDate = collectDatedLifts(state);
  /** @type {Record<string, number>} */
  const totals = {};
  let total = 0;
  for (const [dateISO, dayLifts] of byDate) {
    if (!inRange(dateISO, window)) continue;
    for (const [liftName, sets] of Object.entries(dayLifts)) {
      const credits = muscleCreditsForExercise(liftName);
      if (!credits) continue;
      for (const set of sets.filter(isValidWorkingSet)) {
        for (const [muscle, rawCredit] of Object.entries(credits)) {
          const credit = Number(rawCredit);
          if (!(credit > 0)) continue;
          totals[muscle] = (totals[muscle] || 0) + credit;
        }
        total += Object.values(credits)
          .reduce((sum, credit) => sum + (Number(credit) > 0 ? Number(credit) : 0), 0);
      }
    }
  }
  if (!(total > 0)) return null;
  /** @type {Record<string, number>} */
  const shares = {};
  for (const [muscle, value] of Object.entries(totals)) {
    shares[muscle] = round1((value / total) * 100);
  }
  return shares;
}

/** Muscle → training-date count for a comparison window. */
function sessionsFor(state, window) {
  const byDate = collectDatedLifts(state);
  /** @type {Record<string, number>} */
  const out = {};
  let any = false;
  for (const [dateISO, dayLifts] of byDate) {
    if (!inRange(dateISO, window)) continue;
    const muscles = new Set();
    for (const [liftName, sets] of Object.entries(dayLifts)) {
      const credits = muscleCreditsForExercise(liftName);
      if (!credits) continue;
      if (!sets.some(isValidWorkingSet)) continue;
      for (const [muscle, rawCredit] of Object.entries(credits)) {
        if (Number(rawCredit) > 0) muscles.add(muscle);
      }
    }
    if (!muscles.size) continue;
    any = true;
    for (const muscle of muscles) out[muscle] = (out[muscle] || 0) + 1;
  }
  return any ? out : null;
}

/**
 * How many weeks a window covers, for scaling a weekly reference.
 * @param {any} range
 */
export function weeksInRange(range, earliestISO = null) {
  const startISO = range?.startISO || earliestISO;
  const days = range?.days ?? (startISO ? (daysBetween(startISO, range.endISO) ?? 0) + 1 : 0);
  return Math.max(1, days / 7);
}
