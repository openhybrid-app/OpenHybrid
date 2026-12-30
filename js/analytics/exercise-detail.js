// @ts-check
// =============================================================================
// EXERCISE DETAIL — pure model behind the exercise drilldown.
//
// One same-exercise history, resolved by the catalogue's explicit aliases, with
// the session's own shape preserved: a rep set reports its best e1RM, a hold its
// longest time, a carry its longest distance. PRs compare against every earlier
// session (not only the visible range), while the visible series is range-bound.
// =============================================================================
import { plural } from '../util.js';
import { exercisePerformanceHistory } from '../workout/exercise-history.js';
import { estimatedE1rmForSet } from '../strength/e1rm.js';
import {
  bestRecordForSession, isRecord, mergeRecordBests, previousComparableRecord, recordCandidates,
} from '../strength/records.js';
import { addDaysISO, localDayKey } from './weekly-aggregate.js';
import { daysBetween } from '../dates.js';
import { buildSetRecords } from '../strength/set-records.js';
import { normalizeWeighIns } from '../metrics/bodyweight.js';
import { resolveExercise } from '../exercises/catalog.js';
import {
  SET_MODE, formatDistance, formatDuration, isRepSet, setModeOf, setVolume,
} from '../set-utils.js';
import { displayWeightString, fromCanonicalWeight } from '../metrics/weight-unit.js';
import { setCalculationCohort } from '../workout/set-calculator.js';
import { canonicalRecordView } from '../workout/canonical-set-view.js';
import { comparePeriodValues } from './period-comparison.js';
import { validateCustomRange } from './ranges.js';
import { activeSetupContext, setupContextFor } from './comparability.js';

// New Progress vocabulary is 7D / 30D / 3M / 1Y / All. The old 4w/12w/6m ids
// stay accepted so saved drilldowns, tests and deep links keep resolving.
const RANGE_DAYS = {
  '7d': 7, '30d': 30, '3m': 90, '1y': 365,
  '4w': 28, '12w': 84, '6m': 183,
  all: null,
};
const KNOWN_RANGES = Object.keys(RANGE_DAYS);
const fmtd = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function shapeOfSets(sets) {
  return (sets || []).every((set) => !isRepSet(set)) ? setModeOf((sets || [])[0]) : SET_MODE.REPS;
}

function topForShape(shape, sets, exerciseName, unit) {
  let top = null;
  let e1rm = 0;
  for (const original of sets || []) {
    const set = canonicalRecordView(original);
    // ST6: this is a VIEW model, so the top set is assembled in display units.
    // The PR baseline and record detection stay canonical (separate path).
    // Display rounding is part of that boundary: a raw division rendered
    // "220.46226218487757lbs × 5" for a 100 kg set.
    const weight = Number(displayWeightString(parseFloat(set?.w) || 0, unit)) || 0;
    const reps = parseInt(set?.r, 10) || 0;
    const sec = Number(set?.sec) || 0;
    const dist = Number(set?.dist) || 0;
    const estimate = fromCanonicalWeight(estimatedE1rmForSet(exerciseName, original), unit) || 0;
    if (estimate > e1rm) e1rm = estimate;
    const candidate = shape === SET_MODE.TIME
      ? { value: sec, weight, reps, sec, dist, set }
      : shape === SET_MODE.DISTANCE
        ? { value: dist, weight, reps, sec, dist, set }
        : { value: estimate || weight || reps, weight, reps, sec, dist, set };
    if (!candidate.value) continue;
    if (!top || candidate.value > top.value
      || (candidate.value === top.value && candidate.weight > top.weight)) {
      top = candidate;
    }
  }
  if (!top) return null;
  const text = shape === SET_MODE.TIME
    ? `${top.weight > 0 ? `${top.weight}${unit} × ` : ''}${formatDuration(top.sec)}`
    : shape === SET_MODE.DISTANCE
      ? `${top.weight > 0 ? `${top.weight}${unit} × ` : ''}${formatDistance(top.dist)}m`
      : top.weight > 0 ? `${top.weight}${unit} × ${top.reps}` : `${top.reps} ${plural(top.reps, 'rep')}`;
  return { ...top, e1rm, text };
}

/**
 * Resolve the model's visible window. Standard presets are trailing inclusive
 * calendar days ending today; a custom window uses its inclusive local dates.
 * @param {any} rawRange
 * @param {string} today
 * @param {{ startISO?: string, endISO?: string, rangeSpec?: any }} opts
 */
function resolveWindow(rawRange, today, opts = {}) {
  if (rawRange && typeof rawRange === 'object') {
    if (rawRange.id === 'custom') {
      const custom = validateCustomRange(rawRange.startISO ?? opts.startISO, rawRange.endISO ?? opts.endISO);
      if (custom.ok) return { id: 'custom', startISO: custom.startISO, endISO: custom.endISO, days: custom.days };
    } else if (KNOWN_RANGES.includes(String(rawRange.id))) {
      rawRange = rawRange.id;
    }
  }
  if (rawRange === 'custom' || opts.rangeSpec?.id === 'custom') {
    const source = opts.rangeSpec?.id === 'custom' ? opts.rangeSpec : opts;
    const custom = validateCustomRange(source.startISO, source.endISO);
    if (custom.ok) return { id: 'custom', startISO: custom.startISO, endISO: custom.endISO, days: custom.days };
    return resolveWindow('12w', today, {});
  }
  const id = KNOWN_RANGES.includes(String(rawRange)) ? String(rawRange) : '12w';
  if (id === 'all') return { id, startISO: null, endISO: today, days: null };
  const days = /** @type {number} */ (RANGE_DAYS[/** @type {keyof typeof RANGE_DAYS} */ (id)]);
  return { id, startISO: addDaysISO(today, -(days - 1)), endISO: today, days };
}

function displayRecordWeight(weight, unit) {
  const display = Number(displayWeightString(weight, unit));
  if (Number.isFinite(display)) return display;
  return fromCanonicalWeight(weight, unit) || 0;
}

function convertSetRecordWeights(records, unit) {
  if (!records || typeof records !== 'object') return records;
  const convert = (row) => (row && typeof row === 'object'
    ? { ...row, weight: displayRecordWeight(row.weight, unit) }
    : row);
  return {
    ...records,
    repTargets: Array.isArray(records.repTargets) ? records.repTargets.map(convert) : records.repTargets,
    bestRepsInSet: convert(records.bestRepsInSet),
    bestRepsInSession: records.bestRepsInSession,
    bestTimeSec: convert(records.bestTimeSec),
    bestDistanceM: convert(records.bestDistanceM),
  };
}

/**
 * Build the exercise-detail model.
 *
 * @param {any} state
 * @param {string} exerciseName
 * @param {{
 *   range?: string|{id:string,startISO?:string,endISO?:string},
 *   rangeSpec?: any,
 *   startISO?: string,
 *   endISO?: string,
 *   metric?: string,
 *   now?: Date,
 *   setupId?: string|null,
 *   cohort?: string,
 *   conventionLabel?: string,
 * }} [opts]
 */
export function buildExerciseDetailModel(state, exerciseName, opts = {}) {
  const today = localDayKey(opts.now || new Date());
  const window = resolveWindow(opts.rangeSpec ?? opts.range, today, opts);
  const range = window.id;
  const startISO = window.startISO;
  const endISO = window.endISO;
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  // Compare only one exact equipment setup bucket and calculation convention.
  // Ordinary navigation uses the active setup and latest convention; historical
  // record navigation may pin any stored/archived setup bucket and convention
  // (including legacy/no setup) without reading or mutating the active choice.
  // Mixed or malformed setup sessions fail closed in the canonical history
  // query, and legacy rows vs frozen calculation snapshots are never merged
  // into one improvement claim: every trend, PR, set record and comparison
  // below comes from one genuinely comparable bucket.
  const hasSetupSelection = opts.setupId !== undefined;
  const hasCohortSelection = opts.cohort !== undefined && opts.cohort !== null && String(opts.cohort) !== '';
  const historicalRecord = hasSetupSelection || hasCohortSelection;
  const activeContext = activeSetupContext(state, exerciseName);
  const setupContext = hasSetupSelection
    ? setupContextFor(state, exerciseName, opts.setupId)
    : activeContext;
  const rawHistory = exercisePerformanceHistory(state, exerciseName, { setupId: setupContext.setupId });
  const sessionCohort = (row) => {
    const cohorts = new Set(
      (Array.isArray(row?.workingSets) ? row.workingSets : []).map((set) => setCalculationCohort(set)),
    );
    return cohorts.size === 1 ? [...cohorts][0] : null;
  };
  const newestComparable = rawHistory.find((row) => sessionCohort(row) != null);
  const latestCohort = newestComparable ? sessionCohort(newestComparable) : null;
  const selectedCohort = hasCohortSelection ? String(opts.cohort) : latestCohort;
  const history = (selectedCohort == null
    ? []
    : rawHistory.filter((row) => sessionCohort(row) === selectedCohort))
    .slice()
    .reverse(); // oldest → newest for PR baselines

  // A record's context only needs the special notice when it differs from what
  // ordinary navigation would show (another setup bucket, archived setup or a
  // different calculation convention). The exact bucket is still always used.
  let recordContextDiffers = false;
  if (historicalRecord) {
    const activeRaw = setupContext.setupId === activeContext.setupId
      ? rawHistory
      : exercisePerformanceHistory(state, exerciseName, { setupId: activeContext.setupId });
    const activeNewest = activeRaw.find((row) => sessionCohort(row) != null);
    const activeLatestCohort = activeNewest ? sessionCohort(activeNewest) : null;
    recordContextDiffers = setupContext.setupId !== activeContext.setupId
      || (selectedCohort != null && selectedCohort !== activeLatestCohort);
  }
  const cohortLabel = selectedCohort
    ? (opts.conventionLabel || (selectedCohort === 'legacy' ? 'legacy convention' : 'current convention'))
    : '';

  // "Heaviest set at N reps" is a different question from a PR, so it has its
  // own module (§7) rather than a second rule living here.
  const setRecords = buildSetRecords(
    history.map((row) => ({ date: row.date, activityId: row.activityId, workingSets: row.workingSets || [] })),
    exerciseName,
  );

  // The PR baseline walks the SAME history oldest → newest through the shared
  // records model, so hold/carry/rep sessions are compared by their own shape
  // and an e1RM uses the shared epsilon. Assigning the old per-shape maxima here
  // was a second rule that disagreed with the cockpit.
  const priorRecords = { e1rm: null, hold: null, carry: null, reps: [] };
  const all = [];
  for (const row of history) {
    const sets = Array.isArray(row.workingSets) ? row.workingSets : [];
    if (!sets.length) continue;
    const shape = shapeOfSets(sets);
    const top = topForShape(shape, sets, exerciseName, unit);
    if (!top) continue;
    const views = sets.map((set) => canonicalRecordView(set));
    const volume = sets.reduce((sum, set) => sum + setVolume(set), 0);
    const reps = views.reduce((sum, set) => sum + (parseInt(set?.r, 10) || 0), 0);
    const seconds = views.reduce((sum, set) => sum + (Number(set?.sec) || 0), 0);
    const metres = views.reduce((sum, set) => sum + (Number(set?.dist) || 0), 0);
    const sessionRecords = bestRecordForSession(exerciseName, sets);
    const isPr = recordCandidates(sessionRecords)
      .some((candidate) => isRecord(candidate.kind, candidate, previousComparableRecord(priorRecords, candidate)));
    mergeRecordBests(priorRecords, sessionRecords);
    all.push({
      date: row.date,
      dateLabel: fmtd(row.date),
      activityId: row.activityId,
      shape,
      sets: sets.length,
      reps,
      volume: Math.round(fromCanonicalWeight(volume, unit) || 0),
      holdSeconds: Math.round(seconds),
      distanceM: Math.round(metres),
      top,
      // The heaviest working set, independent of which set was "top" by e1RM:
      // a 100 × 8 can be the best e1RM while 105 × 3 is the heaviest load.
      maxWeight: Math.max(
        0,
        ...views.map((set) => fromCanonicalWeight(parseFloat(set?.w) || 0, unit) || 0),
      ),
      e1rm: Math.round(top.e1rm * 10) / 10,
      isPr,
    });
  }

  const latestShape = all.length ? all[all.length - 1].shape : SET_MODE.REPS;
  const visibleAsc = all.filter((row) => row.date <= endISO && (!startISO || row.date >= startISO));
  const visible = visibleAsc.slice().reverse(); // newest first for the evidence list

  // Previous equivalent calendar window, same length, ending before this one.
  let previousRange = null;
  let previousRows = [];
  if (startISO && window.days) {
    const prevEnd = addDaysISO(startISO, -1);
    const prevStart = addDaysISO(prevEnd, -(window.days - 1));
    if (prevStart && prevEnd) {
      previousRange = { startISO: prevStart, endISO: prevEnd, days: window.days };
      previousRows = all.filter((row) => row.date >= prevStart && row.date <= prevEnd);
    }
  }

  const best = all
    .filter((row) => row.shape === latestShape)
    .reduce((winner, row) => (!winner || row.top.value > winner.top.value ? row : winner), null);
  const latest = visible[0] || null;
  const previous = visible[1] || null;
  const outsideRange = !visible.length && all.length
    ? { latest: all[all.length - 1], best }
    : null;

  const totals = visible.reduce((sum, row) => ({
    sessions: sum.sessions + 1,
    sets: sum.sets + row.sets,
    reps: sum.reps + row.reps,
    volume: sum.volume + row.volume,
    holdSeconds: sum.holdSeconds + row.holdSeconds,
    distanceM: sum.distanceM + row.distanceM,
  }), { sessions: 0, sets: 0, reps: 0, volume: 0, holdSeconds: 0, distanceM: 0 });

  let change = null;
  if (latest && previous) {
    const useE1rm = latestShape === SET_MODE.REPS && (latest.e1rm > 0 || previous.e1rm > 0);
    const delta = latestShape === SET_MODE.TIME
      ? latest.top.sec - previous.top.sec
      : latestShape === SET_MODE.DISTANCE
        ? latest.top.dist - previous.top.dist
        : useE1rm ? latest.e1rm - previous.e1rm : latest.top.reps - previous.top.reps;
    if (delta !== 0) {
      const direction = delta > 0 ? 'up' : 'down';
      const text = latestShape === SET_MODE.TIME
        ? `${delta > 0 ? '+' : ''}${Math.round(delta)}s hold`
        : latestShape === SET_MODE.DISTANCE
          ? `${delta > 0 ? '+' : ''}${Math.round(delta)}m carry`
          : useE1rm ? `${delta > 0 ? '+' : ''}${Math.round(delta * 10) / 10} ${unit} e1RM`
            : `${delta > 0 ? '+' : ''}${Math.round(delta)} ${plural(Math.round(delta), 'rep')}`;
      change = { direction, delta, text };
    } else {
      change = { direction: 'same', delta: 0, text: 'matched last session' };
    }
  }

  // The chart can plot one of several per-session fields the model already
  // holds (T4.3). Switching metric selects a different field; it never
  // re-derives a number or changes the evidence list.
  const available = latestShape === SET_MODE.TIME
    ? ['time', 'weight']
    : latestShape === SET_MODE.DISTANCE
      ? ['distance', 'weight']
      : ['e1rm', 'weight', 'volume', 'reps'];
  const defaultKind = latestShape === SET_MODE.TIME ? 'time'
    : latestShape === SET_MODE.DISTANCE ? 'distance'
      : visible.some((row) => row.e1rm > 0) ? 'e1rm'
        : visible.some((row) => row.top.weight > 0) ? 'weight' : 'reps';
  const chartKind = available.includes(String(opts.metric)) ? String(opts.metric) : defaultKind;
  const valueForChart = (row) => chartKind === 'time' ? row.top.sec
    : chartKind === 'distance' ? row.top.dist
      : chartKind === 'weight' ? row.maxWeight
        : chartKind === 'volume' ? row.volume
          : chartKind === 'reps' ? row.reps
            : row.e1rm;
  const series = visibleAsc
    .map((row) => ({
      date: row.date,
      dateLabel: row.dateLabel,
      activityId: row.activityId,
      value: valueForChart(row),
      isPr: row.isPr,
      topText: row.top.text,
      sets: row.sets,
      e1rm: row.e1rm,
    }))
    .filter((point) => Number(point.value) > 0);

  // Previous-period comparison for the selected chart metric: best value in
  // this range vs the best in the immediately preceding equal-length window.
  // Never fabricated for an unbounded/custom range with no prior window.
  const sameShapePrevious = previousRows.filter((row) => row.shape === latestShape);
  const previousValues = sameShapePrevious.map(valueForChart).filter((value) => value > 0);
  const currentValues = visibleAsc.map(valueForChart).filter((value) => value > 0);
  const previousBest = previousValues.length ? Math.max(...previousValues) : null;
  const currentBest = currentValues.length ? Math.max(...currentValues) : null;
  const previousComparison = previousRange && previousBest != null && currentBest != null
    ? comparePeriodValues({ currentValue: currentBest, previousValue: previousBest, isCurrentWeek: false })
    : null;

  // A3: rate of change for the e1RM trend. First→latest over the selected span,
  // reported per week; never fabricated for a single point or for holds/carries.
  let rate = null;
  if (chartKind === 'e1rm' && series.length >= 2) {
    const firstPoint = series[0];
    const lastPoint = series[series.length - 1];
    const days = daysBetween(firstPoint.date, lastPoint.date);
    const weeks = days != null ? days / 7 : null;
    if (weeks != null && weeks >= 0.5 && lastPoint.value > 0 && firstPoint.value > 0) {
      const perWeek = (lastPoint.value - firstPoint.value) / weeks;
      const rounded = Math.round(perWeek * 10) / 10;
      rate = {
        perWeek: rounded,
        weeks: Math.max(1, Math.round(weeks)),
        direction: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'same',
        text: rounded === 0 ? 'steady' : `${rounded > 0 ? '+' : ''}${rounded} ${unit}/week`,
      };
    }
  }

  // A8: relative strength for the big three, only from a RECENT dated weigh-in.
  // The e1RM is an estimate, and the ratio inherits that; an old or undated
  // bodyweight would make the number a false claim.
  const BIG3 = new Set(['back_squat', 'barbell_bench_press', 'conventional_deadlift']);
  let relative = null;
  if (BIG3.has(resolveExercise(exerciseName)?.id) && latest?.e1rm > 0) {
    const weighIns = normalizeWeighIns(state?.bodyWeightLog);
    const weighIn = weighIns[weighIns.length - 1];
    const age = weighIn ? daysBetween(weighIn.date, today) : null;
    if (weighIn && age != null && age >= 0 && age <= 30) {
      // The ratio is unitless: both sides are display values.
      const bodyDisplay = fromCanonicalWeight(weighIn.weight, unit) || 0;
      relative = {
        ratio: bodyDisplay > 0 ? Math.round((latest.e1rm / bodyDisplay) * 100) / 100 : null,
        weight: bodyDisplay,
        date: weighIn.date,
      };
    }
  }

  const bestText = best
    ? latestShape === SET_MODE.TIME ? `${best.top.weight > 0 ? `${best.top.weight}${unit} · ` : ''}${formatDuration(best.top.sec)}`
      : latestShape === SET_MODE.DISTANCE ? `${best.top.weight > 0 ? `${best.top.weight}${unit} · ` : ''}${formatDistance(best.top.dist)}m`
      : best.top.text
    : '—';

  const rangeBest = visibleAsc
    .filter((row) => row.shape === latestShape)
    .reduce((winner, row) => (!winner || valueForChart(row) > valueForChart(winner) ? row : winner), null);
  const prSessions = visibleAsc.filter((row) => row.isPr);

  return {
    name: exerciseName,
    shape: latestShape,
    unit,
    range,
    rangeWindow: window,
    setupContext: {
      setupId: setupContext.setupId,
      label: setupContext.label,
      displayLabel: setupContext.displayLabel,
      configured: setupContext.configured,
      archived: setupContext.archived === true,
      historical: historicalRecord,
    },
    cohort: selectedCohort || null,
    cohortLabel,
    historicalRecord,
    recordContextDiffers,
    hasData: visible.length > 0,
    sessions: visible,
    series,
    best,
    bestText,
    rangeBest,
    rangeBestValue: rangeBest ? valueForChart(rangeBest) : null,
    latest,
    previous,
    change,
    rate,
    relative,
    totals,
    // Set records come from the canonical records model; the drilldown prints
    // their loads in the athlete's unit. Round through the same display
    // formatter as top sets so pounds never leak a long floating-point tail.
    setRecords: convertSetRecordWeights(setRecords, unit),
    chart: {
      kind: chartKind,
      unit: chartKind === 'time' ? 'seconds'
        : chartKind === 'distance' ? 'metres'
          : chartKind === 'reps' ? 'reps'
            : unit,
      available,
    },
    previousRange,
    previousBest,
    comparison: previousComparison,
    outsideRange,
    prCount: prSessions.length,
    prSessions,
    previousRows: previousRows.length,
  };
}
