// @ts-check
// ==========================================
// ENGINE: DIAGNOSTICS, 1RM, PARSER
// ==========================================
import { CONFIG } from './constants.js';
import { formatPaceClock } from './workout/run-units.js';
import { devWarn } from './debug.js';
import { isCompletedSet, isWarmupSet, setModeOf } from './set-utils.js';
import { hasPerformedIndependentSide, setCalculationCohort } from './workout/set-calculator.js';
import { canonicalExerciseId, exerciseStatForName, resolveExercise } from './exercises/catalog.js';
import { getActiveDumbbells, getActiveMachineStack, getActivePlateSetup, getActiveEquipmentProfile } from './equipment-profiles.js';
import {
  EXERCISE_HISTORY_SCOPE,
  exercisePerformanceHistory,
  latestExercisePerformance,
} from './workout/exercise-history.js';
import { estimatedE1rm, estimatedE1rmForSet, isE1rmExercise } from './strength/e1rm.js';
import {
  addDaysISO, daysBetween, formatDayMonthShort, localDayKey, startOfProgramWeek,
} from './dates.js';
import { getWeekModifier, getPrescriptionTarget, isDeloadModifier } from './schema.js';
import { dayBlueprintForWeek } from './programs/week-overrides.js';
import { resolveProgramPhase } from './programs/phase.js';
import { weekMoves } from './schedule/week.js';
import { isJtShedProgram, jtLiftTarget, jtStoredRolesFor } from './programs/jt-shed-model.js';
import { isShedPplulProgram, shedPplulLiftTarget } from './programs/shed-pplul-model.js';
import { getCatalogEntry } from './programs/catalog.js';
import {
  DEFAULT_PROGRESSION_STYLE, isProgressionStyle, normalizeProgressionStyle, resolveProgressionStrategy,
} from './programs/progression-style.js';
import { effortForSet, isFailedSet } from './workout/effort.js';
import {
  assessEquipmentLoadStep, equipmentStepHoldReason,
  evaluateAdaptiveProgression, evaluateEffortTarget, formatEffortTarget, nextEquipmentStep,
  normalizeEffortTarget, normalizeTrainingGoal, progressionReturnStage, readSetEffort,
  RECOVERY_COACHING_NOTE, resolveTargetShape,
} from './workout/adaptive-progression.js';
import {
  resolveExerciseEffortTarget, resolveExerciseProgressionStrategy,
} from './workout/exercise-progression.js';
import {
  resolveExerciseSetupContext, setupIncrementKg, setupLadderForUnit,
} from './workout/exercise-setups.js';
import { readSetupId, uniformSetupIdForSets } from './workout/setup-id.js';
import { effectiveBandWeights, resolvedLoadMode } from './workout/load-mode.js';
import { normalizeBasis } from './workout/load-basis.js';
import { validLoadModelFields } from './workout/set-conventions.js';
import { heaviestBuildableWithin } from './workout/plates.js';
import { SET_ENTRY_LIMITS } from './workout/set-entry.js';
import { resolveEffectivePrescription } from './prescription/resolve.js';
import { findCanonicalBlocks, hasCanonicalPlan } from './progression/canonical-plan.js';
import { buildEquipmentContext } from './progression/equipment-context.js';
import {
  displayWeightString, fromCanonicalWeight, toCanonicalWeight,
} from './metrics/weight-unit.js';

// Re-exported for backwards-compatible import sites (and the engine test suite).
export { isCompletedSet };

let _getState;
let _getDays;

export function initEngine(getStateFn, getDaysFn) {
  _getState = getStateFn;
  _getDays = getDaysFn;
}

// ==========================================
// PRIMITIVE EXPORTS (D1–D6)
// ==========================================

export function epley1RM(weight, reps) {
  return estimatedE1rm(weight, reps);
}

export function parseDurationToMinutes(timeStr) {
  if (!timeStr) return 0;
  const parts = String(timeStr).split(':').map(Number);
  if (parts.some(isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / 60;
  if (parts.length === 2) return parts[0] + parts[1] / 60;
  return parseFloat(timeStr) || 0;
}

export function paceSecondsPerKm(distKm, timeStr) {
  const d = parseFloat(distKm) || 0;
  if (!d || !timeStr) return 0;
  const mins = parseDurationToMinutes(timeStr);
  if (!mins) return 0;
  return (mins * 60) / d;
}

export function formatPace(secsPerKm) {
  if (!secsPerKm || secsPerKm === 0) return '--';
  return `${formatPaceClock(secsPerKm)}/km`;
}

// ==========================================
// FIND LAST PERFORMANCE
// Backwards-compatible adapter over the canonical dated exercise-history query.
// Explicit catalogue aliases resolve to one canonical exercise identity;
// unknown custom exercises remain exact-name matches.
// ==========================================

/**
 * @param {any} state
 * @param {string} name
 * @param {{ excludeWeek?: string|number, excludeDay?:string, days?: string[], scope?:'all'|'activation'|'program' }} [opts]
 */
export function findLastPerformance(state, name, { excludeWeek, excludeDay, days = [], scope = 'all' } = {}) {
  return latestExercisePerformance(state, name, {
    scope,
    days,
    exclude: excludeWeek == null ? undefined : { weekKey: excludeWeek, day: excludeDay },
  });
}

// ==========================================
// GRADE-ADJUSTED PACE (D10)
// Returns per-point GAP (s/km). Index 0 is always 0.
// Uphill → GAP < actual pace; downhill → GAP > actual pace.
// ==========================================

export function computeGAP(distKm, elapsedSec, altitude) {
  if (!distKm || distKm.length < 1 || !altitude || altitude.length < 1) return [];
  if (distKm.length === 1) return [0];
  const result = [0];
  for (let i = 1; i < distKm.length; i++) {
    const dDist = distKm[i] - distKm[i - 1];
    const dTime = elapsedSec[i] - elapsedSec[i - 1];
    const dElev = altitude[i] - altitude[i - 1];
    if (dDist <= 0 || dTime <= 0) { result.push(0); continue; }
    const grade  = dElev / (dDist * 1000);
    const factor = Math.exp(grade * 3.5);
    result.push((dTime / dDist) / factor);
  }
  return result;
}

// ==========================================
// TEXT DESCRIPTION PARSER ENGINE
// ==========================================
export function parseTargetFromDescription(descString, liftName) {
  /** @type {{sets:number, reps:number|string, matched:boolean}} */
  let result = { sets: 3, reps: 10, matched: false };
  // Production catalogue lifts are bare strings. Some callers can still hand
  // us richer/custom values; fail closed to the week modifier without noisy
  // parser errors or stringifying an object into a fake exercise name.
  if (typeof liftName !== 'string' || !liftName.trim()) return result;

  try {
    const escapedLift = liftName.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- liftName is regex-escaped on the previous line; the dynamic part cannot introduce regex syntax.
    const regex = new RegExp(escapedLift + '\\s*\\((\\d+)\\s*[xX×]\\s*([^\\)]+)\\)', 'i');
    const descriptionMatch = descString ? descString.match(regex) : null;
    // A sizeable legacy part of the catalogue carries the prescription inside
    // the bare-string lift itself ("Push-Ups 4×max", "Curl 3×10-12") while the
    // day description is generic. That string is still the program's authored
    // source, so read its trailing sets×reps spec before falling back to the
    // week-wide modifier.
    const liftMatch = liftName.match(/^(.+?)\s+(\d+)\s*[xX×]\s*(.+)$/i);
    const match = descriptionMatch || liftMatch;

    if (match) {
      result.matched = true;
      // Description capture groups are [sets,reps]; lift-name groups are
      // [baseName,sets,reps].
      const setsRaw = descriptionMatch ? match[1] : match[2];
      const repsRaw = descriptionMatch ? match[2] : match[3];
      result.sets = parseInt(setsRaw, 10) || 3;
      result.reps = normalizeRepPrescription(repsRaw);
    }
  } catch (e) {
    console.error("Failed to parse exercise specs:", e);
  }
  return result;
}

function normalizeRepPrescription(value) {
  const raw = String(value || '').trim();
  if (!raw) return 10;
  if (/^\d+$/.test(raw)) return parseInt(raw, 10);
  if (/^max(?:\s+reps?)?$/i.test(raw)) return 'max reps';
  // Canonical display dash while preserving meaningful text such as "each
  // side", seconds, metres and 5/3/1+ instead of coercing it to a fake number.
  return raw.replace(/(\d)\s*[-–—]\s*(\d)/g, '$1–$2');
}

/** Numeric top-of-range used only by progression/quality maths. */
export function repGoalFromTarget(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  const raw = String(value || '').trim();
  if (/^\d+$/.test(raw)) return parseInt(raw, 10);
  const range = raw.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  if (range) return parseInt(range[2], 10);
  const each = raw.match(/^(\d+)\s+each\b/i);
  return each ? parseInt(each[1], 10) : null;
}

// ==========================================
// TI1 — SHARED PROGRESSION EVIDENCE
//
// One scoped evaluation of a recorded barbell prescription. Train, the saved
// receipt and the Home stall check all come through here; the equipment ladder
// and the final copy stay in this owner. Pure functions take an explicit state
// so the receipt can freeze its evidence at the workout it is describing.
// ==========================================

const PROGRESSION_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const PROGRESSION_MISS_MIN_SPAN = 14;
const PROGRESSION_MISS_MAX_SPAN = 56;
const PROGRESSION_MISS_SESSIONS = 3;

export const PROGRESSION_REASON = Object.freeze({
  LOAD_INCREASE: 'load-increase',
  REP_INCREASE: 'rep-increase',
  LINEAR_HOLD: 'linear-hold',
  HARD_EFFORT: 'hard-effort',
  EASING_BACK: 'easing-back',
  RECOVERY_HOLD: 'recovery-hold',
  REPEATED_MISS: 'repeated-miss',
  NO_INCREMENT: 'no-increment',
  PARTIAL: 'partial',
  RETURNING: 'returning',
  UNSUPPORTED: 'unsupported',
  ERROR: 'error',
});

/** @param {unknown} value */
function hasOwn(value, key) {
  return !!value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, key);
}

/** @param {any} state @param {string} exerciseName @param {string|null|undefined} setupId */
function setupContextFor(state, exerciseName, setupId) {
  return resolveExerciseSetupContext(state, exerciseName, setupId === undefined ? undefined : setupId);
}

/** @param {any} state @param {string} exerciseName @param {string|null|undefined} setupId */
function setupIncrementFor(state, exerciseName, setupId) {
  const context = setupContextFor(state, exerciseName, setupId);
  return {
    context,
    incrementKg: setupIncrementKg(context.setup) || progressionNumber(state?.settings?.progressionIncrement) || (CONFIG.weightIncrement || 2.5),
  };
}

function progressionNumber(value) {
  if (value == null || Array.isArray(value) || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  try {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function progressionInteger(value) {
  const n = progressionNumber(value);
  return n != null && Number.isInteger(n) ? n : null;
}

/**
 * The one numeric reading of a prescribed rep target. Fixed integers and
 * strictly increasing ranges only; prose, AMRAP, per-side and holds return null.
 * @param {unknown} value
 * @returns {{low:number, high:number}|null}
 */
export function progressionRepRange(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? { low: value, high: value } : null;
  }
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const fixed = Number(raw);
    return fixed > 0 ? { low: fixed, high: fixed } : null;
  }
  const range = raw.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  if (!range) return null;
  const low = Number(range[1]);
  const high = Number(range[2]);
  return low > 0 && high > low ? { low, high } : null;
}

function progressionOrigin(week, day, exerciseName) {
  return week?.liftMeta?.[day]?.[exerciseName]?.origin || null;
}

/** The raw stored rows + lifecycle for one history occurrence. */
function progressionRawOccurrence(state, row) {
  if (!row || !row.date) return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
  if (Array.isArray(row.storedExerciseNames) && row.storedExerciseNames.length !== 1) {
    return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
  }
  const week = state?.weeks?.[row.weekKey];
  const name = row.storedExerciseNames?.[0];
  if (!week || !name) return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
  const sets = week.lifts?.[row.day]?.[name];
  if (!Array.isArray(sets)) return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
  return {
    ok: true,
    week,
    name,
    sets,
    meta: week.liftMeta?.[row.day]?.[name] || null,
    status: week.sessionStatus?.[row.day] || null,
  };
}

/**
 * One set's explicit effort, with the IM3 validation but a stricter failure
 * conflict rule. A failure flag that contradicts an explicit RIR above 1 is not
 * a standalone failure; the set contributes neither a rating nor a hold.
 */
export function progressionEffortReading(set) {
  const source = set && typeof set === 'object' && !Array.isArray(set) ? set : {};
  const failed = isFailedSet(source);
  const hasDirect = Object.prototype.hasOwnProperty.call(source, 'rir')
    && source.rir != null && source.rir !== '' && !Array.isArray(source.rir)
    && typeof source.rir !== 'boolean';
  const direct = progressionNumber(source.rir);
  if (hasDirect) {
    if (direct == null || direct < 0 || direct > 10) {
      return { rated: false, rir: null, failure: false };
    }
    const rpe = progressionNumber(source.rpe);
    if (rpe != null && rpe >= 0 && rpe <= 10) {
      const fromRpe = Math.round((10 - rpe) * 100) / 100;
      if (Math.abs(direct - fromRpe) > 0.5) {
        return { rated: false, rir: null, failure: false };
      }
    }
    if (failed && direct > 1) return { rated: false, rir: null, failure: false };
    return { rated: true, rir: direct, failure: failed };
  }
  const rpe = progressionNumber(source.rpe);
  if (rpe == null) return { rated: false, rir: null, failure: failed };
  if (rpe < 0 || rpe > 10) return { rated: false, rir: null, failure: false };
  const rir = Math.round((10 - rpe) * 100) / 100;
  if (failed && rir > 1) return { rated: false, rir: null, failure: false };
  return { rated: true, rir, failure: failed };
}

/**
 * The shared hard-effort rule. A valid failure flag, or at least two valid
 * ratings with at least half of working rows rated and at least two (and half of
 * rated sets) at RIR <= 1. Missing effort never blocks a clean prescription.
 */
function progressionEffortSignal(sets) {
  let rated = 0;
  let lowRir = 0;
  let failure = false;
  for (const set of sets) {
    const reading = progressionEffortReading(set);
    if (reading.failure) failure = true;
    if (reading.rated) {
      rated += 1;
      if (reading.rir <= 1) lowRir += 1;
    }
  }
  const working = sets.length;
  const ratedHalf = rated >= Math.ceil(working / 2);
  const lowHalf = lowRir >= 2 && lowRir >= Math.ceil(rated / 2);
  const hard = failure || (rated >= 2 && ratedHalf && lowHalf);
  return {
    hard,
    failure,
    rated,
    lowRir,
    working,
    reason: failure ? 'a set marked as failure' : `${lowRir} sets with 1 or fewer reps left`,
  };
}

/**
 * Read one occurrence against the destination. Every required row must be
 * present, completed, uniformly loaded/weighted, carry the same numeric `tr`
 * matching the destination ceiling, and share one stored exercise entry.
 * Returns a suppressed result instead of skipping a recent mismatch.
 */
function progressionOccurrence(state, row, destination) {
  const raw = progressionRawOccurrence(state, row);
  if (!raw.ok) return { ok: false, reason: raw.reason };
  if (raw.status !== 'finished') return { ok: false, reason: PROGRESSION_REASON.PARTIAL };
  if (progressionOrigin(raw.week, row.day, raw.name)) {
    return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
  }
  const workingRows = raw.sets.filter((set) => !isWarmupSet(set));
  if (!workingRows.length) return { ok: false, reason: PROGRESSION_REASON.PARTIAL };
  const hasPlannedStamp = raw.meta?.plannedSets != null;
  const stampedPlanned = progressionInteger(raw.meta?.plannedSets);
  if (hasPlannedStamp && stampedPlanned == null) {
    return { ok: false, reason: PROGRESSION_REASON.PARTIAL };
  }
  const planned = stampedPlanned == null ? workingRows.length : stampedPlanned;
  if (planned !== destination.sets || workingRows.length !== destination.sets) {
    return { ok: false, reason: PROGRESSION_REASON.PARTIAL };
  }
  const destinationSetup = destination.setupId == null ? null : String(destination.setupId);
  let weight = null;
  let basis = null;
  let convention = null;
  const reps = [];
  for (const set of workingRows) {
    if (!isCompletedSet(set)) return { ok: false, reason: PROGRESSION_REASON.PARTIAL };
    const setSetup = readSetupId(set?.setupId);
    if (!setSetup.ok || setSetup.id !== destinationSetup) {
      return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    }
    if (set?.role) return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    if (set?.mode != null && String(set.mode) !== 'reps') {
      return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    }
    if (set?.loadMode != null
      && !['weighted', 'bodyweight', 'assisted', 'banded'].includes(String(set.loadMode))) {
      return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    }
    if (set?.basis != null && !['each', 'per-side', 'total'].includes(String(set.basis))) {
      return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    }
    if (setModeOf(set) !== 'reps') return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    if (resolvedLoadMode(set, destination.exerciseName) !== 'weighted') {
      return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    }
    const w = progressionNumber(set?.w);
    const r = progressionInteger(set?.r);
    const tr = progressionNumber(set?.tr);
    if (w == null || w <= 0 || r == null || r <= 0) {
      return { ok: false, reason: PROGRESSION_REASON.PARTIAL };
    }
    if (tr == null || tr !== destination.high) {
      return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    }
    const rowBasis = normalizeBasis(set?.basis);
    const rowConvention = `${rowBasis}|${setCalculationCohort(set)}`;
    if (weight == null) {
      weight = w;
      basis = rowBasis;
      convention = rowConvention;
    } else if (weight !== w || basis !== rowBasis || convention !== rowConvention) {
      return { ok: false, reason: PROGRESSION_REASON.UNSUPPORTED };
    }
    reps.push(r);
  }
  return {
    ok: true,
    row,
    raw,
    weight,
    basis,
    convention,
    reps,
    minimum: Math.min(...reps),
    count: reps.length,
    effort: progressionEffortSignal(workingRows),
  };
}

function progressionDateGroups(rows) {
  const groups = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.date === row.date) last.rows.push(row);
    else groups.push({ date: row.date, rows: [row] });
  }
  return groups;
}

/**
 * Resolve a same-date group. An exact activity identity wins when the caller is
 * describing that saved workout; otherwise a single row, or one unambiguous
 * persisted start timestamp, is required. An ambiguous day is excluded.
 */
function progressionPickRow(group, exactActivity) {
  if (!group) return { row: null, ambiguous: false, exact: false };
  if (exactActivity) {
    const exact = group.rows.find((row) => row.weekKey === exactActivity.weekKey && row.day === exactActivity.day);
    if (exact) return { row: exact, ambiguous: group.rows.length > 1, exact: true };
  }
  if (group.rows.length === 1) return { row: group.rows[0], ambiguous: false, exact: false };
  const timestamps = group.rows.map((row) => progressionNumber(row.sessionTimestamp));
  if (timestamps.every((value) => value != null)) {
    const newest = Math.max(...timestamps);
    const top = group.rows.filter((row, index) => timestamps[index] === newest);
    if (top.length === 1) return { row: top[0], ambiguous: false, exact: false };
  }
  return { row: null, ambiguous: true, exact: false };
}

function progressionEvidence(row, occurrence, extra = {}) {
  if (!row) return null;
  return {
    activityId: row.activityId || null,
    date: row.date || null,
    weekKey: row.weekKey,
    day: row.day,
    weight: occurrence?.weight ?? null,
    reps: occurrence?.reps ? [...occurrence.reps] : [],
    threshold: occurrence?.raw ? progressionInteger(row.workingSets?.[0]?.tr) : null,
    count: occurrence?.count ?? 0,
    minimum: occurrence?.minimum ?? null,
    ...extra,
  };
}

function progressionWithDisplay(decision, unit) {
  if (decision.weight == null) return decision;
  return {
    ...decision,
    displayedWeightText: Number(displayWeightString(decision.weight, unit)),
  };
}

/**
 * The repeated-miss rule. The three latest DATE groups must each be an explicit
 * complete occurrence at the same ceiling, within 14–56 days, and the latest
 * estimated 1RM must not exceed the best of the first two by more than 1%.
 * @returns {null|{row:any, occurrence:any}}
 */
function progressionRepeatedMiss(state, rows, destination, exactActivity) {
  const groups = progressionDateGroups(rows);
  if (groups.length < PROGRESSION_MISS_SESSIONS) return null;
  const picked = [];
  for (let i = 0; i < PROGRESSION_MISS_SESSIONS; i++) {
    const pick = progressionPickRow(groups[i], i === 0 ? exactActivity : null);
    if (!pick.row || pick.ambiguous) return null;
    const occurrence = progressionOccurrence(state, pick.row, destination);
    if (!occurrence.ok) return null;
    if (occurrence.minimum >= destination.high) return null;
    if (!(progressionNumber(pick.row.e1rm) > 0)) return null;
    picked.push({ row: pick.row, occurrence });
  }
  if (picked.some((entry) => entry.occurrence.weight !== picked[0].occurrence.weight
    || entry.occurrence.basis !== picked[0].occurrence.basis
    || entry.occurrence.convention !== picked[0].occurrence.convention)) return null;
  const span = daysBetween(picked[2].row.date, picked[0].row.date);
  if (span == null || span < PROGRESSION_MISS_MIN_SPAN || span > PROGRESSION_MISS_MAX_SPAN) return null;
  const previousBest = Math.max(
    progressionNumber(picked[1].row.e1rm) || 0,
    progressionNumber(picked[2].row.e1rm) || 0,
  );
  const latest = progressionNumber(picked[0].row.e1rm) || 0;
  if (latest > previousBest * 1.01) return null;
  return picked[0];
}

function progressionReasonFor(decision, unit) {
  const show = (kg) => displayWeightString(kg, unit);
  const date = decision.evidence?.date ? formatDayMonthShort(decision.evidence.date) : '';
  switch (decision.reasonCode) {
    case PROGRESSION_REASON.LOAD_INCREASE:
      return `You reached ${decision.evidence.threshold} reps on all ${decision.evidence.count} sets at ${show(decision.evidence.weight)} ${unit} on ${date}.`;
    case PROGRESSION_REASON.REP_INCREASE:
      return `Your lowest set was ${decision.evidence.minimum} reps at this weight. Aim for ${decision.reps} next time.`;
    case PROGRESSION_REASON.LINEAR_HOLD:
      return `Keep the weight and aim for ${decision.evidence.threshold} reps on each set.`;
    case PROGRESSION_REASON.HARD_EFFORT:
      return `Your last session included ${decision.evidence.effortReason}. Keep the weight and repeat the target.`;
    case PROGRESSION_REASON.REPEATED_MISS:
      return `You missed ${decision.evidence.threshold} reps in ${PROGRESSION_MISS_SESSIONS} comparable sessions. Review those sets before adding weight.`;
    case PROGRESSION_REASON.EASING_BACK:
      return `Easing back after ${decision.evidence.days} days — keep ${show(decision.weight)} ${unit} and rebuild from ${decision.reps} ${decision.reps === 1 ? 'rep' : 'reps'} before adding weight.`;
    case PROGRESSION_REASON.RECOVERY_HOLD:
      return `${decision.evidence.recoveryPrefix || 'Recovery signals are elevated'}. Keep ${show(decision.weight)} ${unit} and repeat ${decision.reps} ${decision.reps === 1 ? 'rep' : 'reps'} before adding weight. ${RECOVERY_COACHING_NOTE}`;
    case PROGRESSION_REASON.NO_INCREMENT:
      return `Your equipment has no available increase within ${decision.evidence.step} ${unit}. Keep the weight.`;
    case PROGRESSION_REASON.PARTIAL:
      return 'The last workout has no complete matching prescription. Use the plan or choose your load.';
    case PROGRESSION_REASON.RETURNING:
      return `Your last comparable workout was ${decision.evidence.days} days ago. Choose your starting load today.`;
    case PROGRESSION_REASON.ERROR:
      return 'Suggestion unavailable. Your workout is ready to log.';
    default:
      return 'Previous results are available for reference.';
  }
}

/**
 * Evaluate one destination against the recorded occurrences supplied by the
 * caller (already activation/program/day scoped and ordered newest first).
 *
 * @param {any} state
 * @param {any} destination
 * @param {{occurrences?:any[], exactActivity?:{weekKey:string,day:string}|null}} [options]
 * @returns {any}
 */
export function evaluateProgressionDecision(state, destination, options = {}) {
  const unit = destination?.unit === 'lbs' ? 'lbs' : 'kg';
  const preResolved = destination?.styleResolved === true && isProgressionStyle(destination?.style);
  const styleResolution = preResolved
    ? { style: destination.style, source: destination.styleSource || 'program' }
    : resolveExerciseProgressionStrategy(state, destination?.exerciseName || '', {
      override: destination?.styleOverride,
      programStyle: destination?.style,
    });
  const style = styleResolution.style;
  const goal = normalizeTrainingGoal(destination?.goal ?? state?.settings?.progressionGoal);
  const effortInput = destination?.effortTarget !== undefined
    ? destination.effortTarget
    : (destination?.targetEffort !== undefined ? destination.targetEffort : destination);
  const explicitEffort = normalizeEffortTarget(effortInput);
  const prescribedEffort = explicitEffort
    || resolveExerciseEffortTarget(state, destination?.exerciseName || '', null).target;
  const effortSource = explicitEffort ? 'plan' : (prescribedEffort ? 'exercise' : null);
  const recoverySignal = destination?.recoverySignal === 'high' || destination?.recoverySignal === 'watch'
    ? destination.recoverySignal : null;
  const increment = progressionNumber(destination?.increment) > 0
    ? Number(destination.increment)
    : (CONFIG.weightIncrement || 2.5);
  const rows = Array.isArray(options.occurrences) ? options.occurrences : [];
  const base = {
    action: 'baseline',
    weight: null,
    reps: null,
    reason: '',
    reasonCode: PROGRESSION_REASON.UNSUPPORTED,
    evidence: null,
    isStalled: false,
    style,
    styleSource: styleResolution.source,
    destination,
  };
  if (!destination || !(destination.high > 0) || !(destination.low > 0) || !(destination.sets > 0)) {
    return { ...base, reason: progressionReasonFor(base, unit) };
  }
  const destinationDate = localDayKey(destination.date);
  if (!destinationDate) return { ...base, reason: progressionReasonFor(base, unit) };

  const latestGroup = progressionDateGroups(rows)[0] || null;
  const latestPick = progressionPickRow(latestGroup, options.exactActivity || null);
  if (!latestPick.row) {
    if (latestPick.ambiguous) {
      return { ...base, reasonCode: PROGRESSION_REASON.UNSUPPORTED, reason: progressionReasonFor(base, unit) };
    }
    return { ...base, reason: '' };
  }
  const latestRow = latestPick.row;
  const age = daysBetween(latestRow.date, destinationDate);
  if (age == null || age <= 0) {
    return { ...base, reason: progressionReasonFor(base, unit) };
  }
  const returnStage = progressionReturnStage(age);
  if (returnStage === 'restart') {
    const returning = {
      ...base,
      reasonCode: PROGRESSION_REASON.RETURNING,
      evidence: { date: latestRow.date, days: age, returnStage, activityId: latestRow.activityId || null },
    };
    return progressionWithDisplay({ ...returning, reason: progressionReasonFor(returning, unit) }, unit);
  }
  if (latestPick.ambiguous && !latestPick.exact) {
    return { ...base, reasonCode: PROGRESSION_REASON.UNSUPPORTED, reason: progressionReasonFor(base, unit) };
  }
  const occurrence = progressionOccurrence(state, latestRow, destination);
  if (!occurrence.ok) {
    const incomplete = {
      ...base,
      reasonCode: occurrence.reason === PROGRESSION_REASON.UNSUPPORTED
        ? PROGRESSION_REASON.UNSUPPORTED : PROGRESSION_REASON.PARTIAL,
      evidence: { date: latestRow.date, activityId: latestRow.activityId || null },
    };
    return progressionWithDisplay({ ...incomplete, reason: progressionReasonFor(incomplete, unit) }, unit);
  }

  const W = occurrence.weight;
  const high = destination.high;
  const low = destination.low;
  const m = occurrence.minimum;
  const evidence = /** @type {any} */ (progressionEvidence(latestRow, occurrence, {
    threshold: high,
    count: occurrence.count,
    minimum: m,
    effort: occurrence.effort,
    effortTarget: prescribedEffort,
    targetEffort: prescribedEffort ? { ...prescribedEffort } : null,
  }));
  const workingRows = occurrence.raw.sets.filter((set) => !isWarmupSet(set));
  const targetEffortEval = evaluateEffortTarget(workingRows, prescribedEffort);
  const hasPrescribedEffort = !!prescribedEffort;
  const effortHard = hasPrescribedEffort
    ? (targetEffortEval.failures > 0 || targetEffortEval.status === 'harder' || targetEffortEval.status === 'mixed')
    : occurrence.effort.hard;
  const effortEasier = targetEffortEval.status === 'easier';
  evidence.effortTargetStatus = targetEffortEval.status;
  evidence.effortSource = effortSource;

  if (returnStage === 'ease-back') {
    const easeReps = low < high ? low : high;
    const decision = {
      ...base,
      action: 'hold',
      weight: W,
      reps: easeReps,
      reasonCode: PROGRESSION_REASON.EASING_BACK,
      evidence: {
        ...progressionEvidence(latestRow, occurrence, { threshold: high }),
        days: age,
        returnStage,
        effortSource,
      },
    };
    return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
  }

  if (recoverySignal === 'high') {
    const holdReps = m < high ? m : high;
    const decision = {
      ...base,
      action: 'hold',
      weight: W,
      reps: holdReps,
      reasonCode: PROGRESSION_REASON.RECOVERY_HOLD,
      evidence: {
        ...progressionEvidence(latestRow, occurrence, { threshold: high }),
        recoveryPrefix: 'Recovery signals are elevated',
        effortSource,
      },
    };
    return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
  }

  const repeated = progressionRepeatedMiss(state, rows, destination, options.exactActivity || null);
  if (repeated) {
    const decision = {
      ...base,
      action: 'hold',
      weight: W,
      reps: high,
      reasonCode: PROGRESSION_REASON.REPEATED_MISS,
      isStalled: true,
      evidence: {
        ...progressionEvidence(repeated.row, repeated.occurrence, { threshold: high }),
        sessions: PROGRESSION_MISS_SESSIONS,
      },
    };
    return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
  }

  if (effortHard) {
    const holdReps = m >= high ? high : m;
    const targetLabel = prescribedEffort
      ? formatEffortTarget({ targetRirMin: prescribedEffort.rirMin, targetRirMax: prescribedEffort.rirMax })
      : '';
    const effortReason = targetEffortEval.failures > 0
      ? 'a set marked as failure'
      : hasPrescribedEffort
        ? `effort harder than the prescribed ${targetLabel}`
        : occurrence.effort.reason;
    const decision = {
      ...base,
      action: 'hold',
      weight: W,
      reps: holdReps,
      reasonCode: PROGRESSION_REASON.HARD_EFFORT,
      evidence: {
        ...evidence,
        effortReason,
        rated: targetEffortEval.ratedCount,
        lowRir: targetEffortEval.lowRir,
      },
    };
    return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
  }

  const goalBonus = goal === 'endurance' ? 2 : goal === 'hypertrophy' ? 1 : 0;
  let styleDecision;
  try {
    if (style === 'autoregulated') {
      const validEffort = ['in-range', 'easier', 'harder', 'mixed'].includes(targetEffortEval.status);
      const threshold = validEffort ? high : high + goalBonus;
      if (effortEasier && m >= low) {
        styleDecision = { action: 'load-up' };
      } else if (m >= threshold) {
        styleDecision = { action: 'load-up' };
      } else {
        styleDecision = { action: 'rep-up', reps: Math.min(threshold, m + 1) };
      }
    } else {
      styleDecision = suggestProgression(workingRows, high, {
        increment,
        weightGoal: 'maintain',
        stalled: false,
        fatigued: false,
        hardRpe: Infinity,
        style,
        rangeLow: low,
        unit,
        show: (kg) => displayWeightString(kg, unit),
      });
      if (style !== 'linear' && style !== 'rep-first' && goalBonus > 0 && low === high
        && styleDecision.action === 'load-up' && m < high + goalBonus) {
        styleDecision = { action: 'rep-up', reps: Math.min(high + goalBonus, m + 1) };
      }
    }
  } catch {
    const error = { ...base, reasonCode: PROGRESSION_REASON.ERROR };
    return progressionWithDisplay({ ...error, reason: progressionReasonFor(error, unit) }, unit);
  }

  if (recoverySignal === 'watch' && styleDecision.action === 'load-up') {
    const decision = {
      ...base,
      action: 'hold',
      weight: W,
      reps: high,
      reasonCode: PROGRESSION_REASON.RECOVERY_HOLD,
      evidence: { ...evidence, recoveryPrefix: 'Fatigue is building' },
    };
    return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
  }

  if (styleDecision.action === 'load-up') {
    const displayCurrent = fromCanonicalWeight(W, unit) || 0;
    const displayCeiling = fromCanonicalWeight(W + increment, unit) || 0;
    const setup = getActivePlateSetup(state, unit);
    const candidateDisplay = heaviestBuildableWithin(displayCurrent, displayCeiling, setup);
    const candidate = candidateDisplay == null ? null : toCanonicalWeight(candidateDisplay, unit);
    const represented = candidate != null
      && Number.isFinite(candidate)
      && candidate > W
      && candidate <= W + increment + 1e-9
      && displayWeightString(candidate, unit) !== displayWeightString(W, unit);
    if (!represented) {
      const decision = {
        ...base,
        action: 'hold',
        weight: W,
        reps: high,
        reasonCode: PROGRESSION_REASON.NO_INCREMENT,
        evidence: { ...evidence, step: displayWeightString(increment, unit) },
      };
      return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
    }
    const reps = style === 'linear' ? high : low;
    if (!(reps >= 1 && reps <= SET_ENTRY_LIMITS.maxReps)) {
      const decision = { ...base, reasonCode: PROGRESSION_REASON.UNSUPPORTED, evidence };
      return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
    }
    const decision = {
      ...base,
      action: 'load-up',
      weight: candidate,
      reps,
      reasonCode: PROGRESSION_REASON.LOAD_INCREASE,
      evidence,
    };
    return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
  }

  if (styleDecision.action === 'rep-up') {
    let reps;
    const repCeiling = style === 'rep-first'
      ? (low < high ? high : high + 2)
      : (style === 'linear' ? high : high + (low < high ? 0 : goalBonus));
    if (m >= high) {
      reps = Math.min(repCeiling, m + 1);
    } else if (destination.low === destination.high) {
      reps = Math.min(high, m + 1);
    } else {
      reps = Math.min(high, Math.max(low, m + 1));
    }
    if (!Number.isInteger(reps) || reps < 1 || reps > SET_ENTRY_LIMITS.maxReps) {
      const decision = { ...base, reasonCode: PROGRESSION_REASON.UNSUPPORTED, evidence };
      return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
    }
    const decision = {
      ...base,
      action: 'rep-up',
      weight: W,
      reps,
      reasonCode: PROGRESSION_REASON.REP_INCREASE,
      evidence,
    };
    return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
  }

  if (styleDecision.action === 'hold') {
    const decision = {
      ...base,
      action: 'hold',
      weight: W,
      reps: high,
      reasonCode: PROGRESSION_REASON.LINEAR_HOLD,
      evidence,
    };
    return progressionWithDisplay({ ...decision, reason: progressionReasonFor(decision, unit) }, unit);
  }

  return { ...base, evidence, reason: '' };
}

/** Resolve progression style with prescription > workout > plan > exercise > global precedence. */
function strategyForExercise(state, program, weekKey, dayKey, exerciseName, explicitOverride = null) {
  const blueprint = program && dayKey ? dayBlueprintForWeek(program, weekKey, dayKey) : null;
  const target = program && dayKey && weekKey != null
    ? getPrescriptionTarget(program, weekKey, dayKey, exerciseName) : null;
  return resolveExerciseProgressionStrategy(state, exerciseName, {
    override: explicitOverride || target?.progressionStyle || undefined,
    workoutStyle: blueprint?.progressionStyle,
    programStyle: program?.progressionStyle,
  });
}

/**
 * Resolve the next matching planned slot after a saved workout. Only the same
 * weekday slot, the same activation/program and the plan's own horizon qualify.
 * The returned date honours the moved-day schedule and any stored next-week
 * stamp, without creating a week or writing state.
 *
 * @param {any} state
 * @param {{weekKey:string|number, day:string, exerciseName:string, date:string, program:any, programId?:string, activationId?:string, unit?:string, increment?:number, goal?:string, setupId?:string|null, progressionStyle?:string}} input
 * @returns {any|null}
 */
export function resolveNextProgressionSlot(state, input) {
  let weekNumber = progressionInteger(input?.weekKey);
  let activationId = input?.activationId || null;
  if (weekNumber == null) {
    const archived = String(input?.weekKey || '').match(/^arch:(.+):(\d+)(?:#\d+)?$/);
    if (archived) {
      activationId = archived[1];
      weekNumber = Number(archived[2]);
    }
  }
  const day = String(input?.day || '');
  const exerciseName = String(input?.exerciseName || '');
  const date = localDayKey(input?.date);
  const program = input?.program;
  if (weekNumber == null || weekNumber < 1 || !PROGRESSION_DAYS.includes(day) || !exerciseName || !date || !program) return null;
  const duration = progressionInteger(program.totalWeeks ?? program.durationWeeks);
  if (duration == null || duration < 1 || weekNumber + 1 > duration) return null;
  if (resolveProgramPhase(program, weekNumber, state).isDeload) return null;
  const nextWeekKey = String(weekNumber + 1);
  const programId = input.programId || null;
  const blueprint = dayBlueprintForWeek(program, nextWeekKey, day);
  if (!Array.isArray(blueprint?.lifts) || !blueprint.lifts.includes(exerciseName)) return null;
  const modifier = getWeekModifier(program, nextWeekKey);
  if (resolveProgramPhase(program, nextWeekKey, state).isDeload) return null;
  const target = liftTarget(blueprint.desc, exerciseName, modifier, {
    program, week: nextWeekKey, dayKey: day,
  });
  const range = progressionRepRange(target?.reps);
  const sets = progressionInteger(target?.sets);
  if (!range || sets == null || sets < 1) return null;

  // A stored next week in the same run is the strongest evidence of the actual
  // scheduled day. Archived runs keep their own namespaced keys.
  const storedKeys = Object.keys(state?.weeks || {}).filter((key) => {
    if (key === nextWeekKey && state.weeks[key]?.activationId === activationId) return true;
    if (!activationId) return false;
    return key.startsWith(`arch:${activationId}:${nextWeekKey}`);
  });
  const stored = storedKeys.length ? state.weeks[storedKeys[0]] : null;
  const weekStart = startOfProgramWeek(date);
  const nextWeekStart = weekStart ? addDaysISO(weekStart, 7) : null;
  const moved = nextWeekStart ? localDayKey(weekMoves(state, nextWeekStart)[day]) : null;
  let scheduled = moved || localDayKey(stored?.dates?.[day]);
  if (!scheduled && nextWeekStart) {
    const dayIndex = PROGRESSION_DAYS.indexOf(day);
    scheduled = dayIndex >= 0 ? addDaysISO(nextWeekStart, dayIndex) : null;
  }
  if (!scheduled || scheduled <= date) return null;
  const setupTuning = setupIncrementFor(state, exerciseName, hasOwn(input, 'setupId') ? input.setupId : undefined);
  const strategyResolution = strategyForExercise(state, program, nextWeekKey, day, exerciseName, input?.progressionStyle);
  const resolvedIncrement = input?.increment != null && progressionNumber(input.increment) > 0
    ? Number(input.increment) : setupTuning.incrementKg;
  return {
    weekKey: nextWeekKey,
    day,
    exerciseName,
    date: scheduled,
    sets,
    low: range.low,
    high: range.high,
    style: strategyResolution.style,
    styleSource: strategyResolution.source,
    styleResolved: true,
    effortTarget: normalizeEffortTarget(target),
    goal: normalizeTrainingGoal(input?.goal ?? state?.settings?.progressionGoal),
    unit: input?.unit,
    increment: resolvedIncrement,
    setupId: setupTuning.context.id,
    programId: programId || stored?.programId || null,
    activationId: activationId || stored?.activationId || null,
  };
}


// ==========================================
// TI1 DIAGNOSTIC ADAPTER
//
// Only catalogue-confirmed barbell work inside a resolved program day takes
// the strict route. Everything else keeps its previous behaviour: J&T/Shed and
// other authored models, dumbbells, machines, bodyweight and one-off sessions.
// A barbell prescription that cannot be evaluated is suppressed with honest
// copy rather than falling back to a generic historical recommendation.
// ==========================================
function computeTi1Diagnostic(appState, currentWeekString, dayKey, liftName, opts) {
  // The strict path is entered only by a caller that has resolved the program
  // and destination (the cockpit). Home/stall analytics keep their existing
  // bounded stall reading and legacy callers are unchanged.
  if (!opts?.program) return null;
  const program = opts.program;
  const exercise = resolveExercise(liftName);
  if (!exercise?.equipment?.includes('barbell')) return null;
  if (isJtShedProgram(program) || isShedPplulProgram(program)) return null;
  const blueprint = dayBlueprintForWeek(program, currentWeekString, dayKey);
  if (!blueprint || !Array.isArray(blueprint.lifts)) return null;

  const currentWeek = appState.weeks?.[String(currentWeekString)];
  const activationId = currentWeek?.activationId || appState.activeActivationId;
  if (!activationId) return null;
  const currentUnit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const modifier = getWeekModifier(program, currentWeekString);
  const target = opts.target || liftTarget(blueprint.desc, liftName, modifier, {
    program, week: currentWeekString, dayKey,
  });
  const range = progressionRepRange(target?.reps);
  const sets = progressionInteger(target?.sets);
  const destinationDate = localDayKey(opts.date)
    || localDayKey(currentWeek?.dates?.[dayKey])
    || localDayKey(new Date());
  const programId = currentWeek?.programId || appState.activeProgramId || null;

  /** @type {any} */
  const base = {
    suggestedWeight: '', suggestedReps: '', isStalled: false, isFatigueOverload: false,
    message: '', progression: null, focusNote: '', reasonInFocus: true, ti1Decision: null,
  };

  const setupTuning = setupIncrementFor(appState, liftName, hasOwn(opts, 'setupId') ? opts.setupId : undefined);
  const scoped = exercisePerformanceHistory(appState, liftName, {
    scope: EXERCISE_HISTORY_SCOPE.ACTIVATION,
    activationId,
    days: [dayKey],
    setupId: setupTuning.context.id,
    exclude: { weekKey: currentWeekString, day: dayKey },
  });
  const scopedRows = scoped.filter((row) => row.programId === programId);
  const latestContext = scopedRows[0];
  if (latestContext) {
    base.suggestedWeight = latestContext.weight
      ? Number(displayWeightString(latestContext.weight, currentUnit)) : '';
    base.suggestedReps = latestContext.reps || '';
  }

  const authored = blueprint.lifts.includes(liftName);
  const origin = progressionOrigin(currentWeek, dayKey, liftName);
  const roleRows = Array.isArray(currentWeek?.lifts?.[dayKey]?.[liftName])
    && currentWeek.lifts[dayKey][liftName].some((set) => set?.role);
  const barbellUnavailable = getActiveEquipmentProfile(appState)?.equipment?.barbell === false;
  if (resolveProgramPhase(program, currentWeekString, appState).isDeload) {
    return { ...base, focusNote: 'Planned deload week — follow the lighter prescription; no progression increase is suggested.' };
  }
  if (!authored || !range || sets == null || sets < 1
    || origin || roleRows || barbellUnavailable) {
    return { ...base, focusNote: 'Previous results are available for reference.' };
  }

  const destination = {
    weekKey: currentWeekString,
    day: dayKey,
    exerciseName: liftName,
    sets,
    low: range.low,
    high: range.high,
    date: destinationDate,
    style: program.progressionStyle,
    styleOverride: opts.progressionStyle,
    effortTarget: normalizeEffortTarget(target),
    goal: normalizeTrainingGoal(opts.goal ?? appState.settings?.progressionGoal),
    unit: currentUnit,
    increment: setupTuning.incrementKg,
    setupId: setupTuning.context.id,
    recoverySignal: opts.recoverySignal || null,
    programId,
    activationId,
  };
  const occurrences = destinationDate
    ? scopedRows.filter((row) => row.date && row.date < destinationDate)
    : [];
  let decision;
  try {
    decision = evaluateProgressionDecision(appState, destination, { occurrences });
  } catch {
    return { ...base, focusNote: 'Suggestion unavailable. Your workout is ready to log.' };
  }
  const actionable = ['load-up', 'rep-up', 'hold'].includes(decision.action) && decision.weight != null;
  if (actionable) {
    const display = Number(displayWeightString(decision.weight, currentUnit));
    base.progression = {
      action: decision.action,
      weight: display,
      reps: decision.reps,
      rationale: decision.reason,
      reason: decision.reason,
      reasonCode: decision.reasonCode,
      strategy: decision.style || null,
      strategySource: decision.styleSource || null,
      evidence: decision.evidence,
    };
    base.suggestedWeight = display;
    base.suggestedReps = decision.reps;
  } else {
    base.focusNote = decision.reason || '';
  }
  if (decision.isStalled) {
    base.isStalled = true;
    base.message = decision.reason;
  }
  base.ti1Decision = decision;
  return base;
}

/**
 * Resolve the next matching adaptive slot after a saved workout. Mirrors the
 * TI1 slot horizon/move/deload rules without requiring a numeric rep range, so
 * timed, distance and assisted exercises can project a next-session suggestion.
 * Returns null at the plan horizon, or when the current or next week is a
 * planned deload (no automatic progression out of/across a deload).
 */
export function resolveNextAdaptiveSlot(state, input) {
  let weekNumber = progressionInteger(input?.weekKey);
  let activationId = input?.activationId || null;
  if (weekNumber == null) {
    const archived = String(input?.weekKey || '').match(/^arch:(.+):(\d+)(?:#\d+)?$/);
    if (archived) {
      activationId = archived[1];
      weekNumber = Number(archived[2]);
    }
  }
  const day = String(input?.day || '');
  const exerciseName = String(input?.exerciseName || '');
  const date = localDayKey(input?.date);
  const program = input?.program;
  if (weekNumber == null || weekNumber < 1 || !PROGRESSION_DAYS.includes(day) || !exerciseName || !date || !program) return null;
  const duration = progressionInteger(program.totalWeeks ?? program.durationWeeks);
  if (duration == null || duration < 1 || weekNumber + 1 > duration) return null;
  if (resolveProgramPhase(program, weekNumber, state).isDeload) return null;
  const nextWeekKey = String(weekNumber + 1);
  const nextModifier = getWeekModifier(program, nextWeekKey);
  if (resolveProgramPhase(program, nextWeekKey, state).isDeload) return null;
  const programId = input?.programId || null;
  const blueprint = dayBlueprintForWeek(program, nextWeekKey, day);
  if (!Array.isArray(blueprint?.lifts) || !blueprint.lifts.includes(exerciseName)) return null;
  const target = liftTarget(blueprint.desc, exerciseName, nextModifier, {
    program, week: nextWeekKey, dayKey: day,
  });
  const storedKeys = Object.keys(state?.weeks || {}).filter((key) => {
    if (key === nextWeekKey && state.weeks[key]?.activationId === activationId) return true;
    if (!activationId) return false;
    return key.startsWith(`arch:${activationId}:${nextWeekKey}`);
  });
  const stored = storedKeys.length ? state.weeks[storedKeys[0]] : null;
  const weekStart = startOfProgramWeek(date);
  const nextWeekStart = weekStart ? addDaysISO(weekStart, 7) : null;
  const moved = nextWeekStart ? localDayKey(weekMoves(state, nextWeekStart)[day]) : null;
  let scheduled = moved || localDayKey(stored?.dates?.[day]);
  if (!scheduled && nextWeekStart) {
    const dayIndex = PROGRESSION_DAYS.indexOf(day);
    scheduled = dayIndex >= 0 ? addDaysISO(nextWeekStart, dayIndex) : null;
  }
  if (!scheduled || scheduled <= date) return null;
  const setupTuning = setupIncrementFor(state, exerciseName, hasOwn(input, 'setupId') ? input.setupId : undefined);
  const strategyResolution = strategyForExercise(state, program, nextWeekKey, day, exerciseName, input?.progressionStyle);
  const resolvedIncrement = input?.increment != null && progressionNumber(input.increment) > 0
    ? Number(input.increment) : setupTuning.incrementKg;
  return {
    weekKey: nextWeekKey,
    day,
    exerciseName,
    date: scheduled,
    target,
    style: strategyResolution.style,
    styleSource: strategyResolution.source,
    styleResolved: true,
    unit: input?.unit,
    increment: resolvedIncrement,
    setupId: setupTuning.context.id,
    programId: programId || stored?.programId || null,
    activationId: activationId || stored?.activationId || null,
  };
}

/** @returns {any} */
function adaptiveEmptyDiagnostic() {
  return {
    suggestedWeight: '', suggestedReps: '', isStalled: false, isFatigueOverload: false,
    message: '', progression: null, focusNote: '', reasonInFocus: true, ti1Decision: null,
    adaptiveDecision: null,
  };
}

/** Historical plan target for one stored occurrence, or null when the plan did not author it. */
function adaptivePlanTargetForRow(program, row, liftName) {
  if (!program || !row || row.weekKey == null || !row.day) return null;
  const archived = String(row.weekKey).match(/^arch:.+:(\d+)(?:#\d+)?$/);
  const weekNumber = progressionInteger(row.weekKey) ?? (archived ? Number(archived[1]) : null);
  if (weekNumber == null || weekNumber < 1) return null;
  const blueprint = dayBlueprintForWeek(program, weekNumber, row.day);
  if (!blueprint || !Array.isArray(blueprint.lifts) || !blueprint.lifts.includes(liftName)) return null;
  const modifiers = program.weeklyVolModifiers;
  const hasWeekModifier = !!modifiers && typeof modifiers === 'object'
    && Object.prototype.hasOwnProperty.call(modifiers, String(weekNumber));
  const hasPrescription = !!getPrescriptionTarget(program, weekNumber, row.day, liftName);
  if (!hasWeekModifier && !hasPrescription) return null;
  return liftTarget(blueprint.desc, liftName, getWeekModifier(program, weekNumber), {
    program, week: weekNumber, dayKey: row.day,
  });
}

/** One stored history row in the shape the adaptive evaluator compares. */
function adaptiveOccurrenceForRow(state, program, row, liftName) {
  const storedNames = Array.isArray(row?.storedExerciseNames) ? row.storedExerciseNames : undefined;
  const storedName = storedNames && storedNames.length === 1 ? storedNames[0] : (row?.exerciseName || liftName);
  const week = state?.weeks?.[row?.weekKey];
  const meta = week?.liftMeta?.[row?.day]?.[storedName];
  const sets = Array.isArray(row?.workingSets) ? row.workingSets : [];
  const historicalTarget = adaptivePlanTargetForRow(program, row, liftName);
  return {
    date: row?.date,
    status: week?.sessionStatus?.[row?.day] ?? null,
    sets,
    loadModes: sets.map((set) => resolvedLoadMode(set, liftName, state)),
    ...(meta?.plannedSets != null ? { plannedSets: meta.plannedSets } : {}),
    ...(meta?.origin ? { origin: meta.origin } : {}),
    ...(storedNames ? { storedExerciseNames: storedNames } : {}),
    ...(historicalTarget ? { target: historicalTarget } : {}),
    exerciseName: liftName,
  };
}

/**
 * Adaptive progression for one authored non-barbell/custom lift under an
 * explicit state snapshot. Authored J&T/Shed models and strict TI1 barbell work
 * keep their existing owners; this returns null for them so their callers can
 * route unchanged. Read-only: it never mutates state or the program.
 *
 * @param {any} appState
 * @param {any} [input]
 * @returns {any}
 */
export function evaluateAdaptiveLift(appState, input = {}) {
  const program = input?.program;
  const liftName = String(input?.liftName || '');
  const dayKey = String(input?.day || '');
  const weekKey = String(input?.weekKey ?? '');
  const base = adaptiveEmptyDiagnostic();
  if (!appState || !program || !liftName || !PROGRESSION_DAYS.includes(dayKey) || !weekKey) return null;
  if (isJtShedProgram(program) || isShedPplulProgram(program)) return null;
  const exercise = resolveExercise(liftName);
  if (exercise?.equipment?.includes('barbell')) return null;
  const weekNumeric = /^\d+$/.test(weekKey) ? Number(weekKey) : (Number((weekKey.match(/^arch:.+:(\d+)(?:#\d+)?$/) || [])[1]) || 1);
  const blueprint = dayBlueprintForWeek(program, weekNumeric, dayKey);
  if (!blueprint || !Array.isArray(blueprint.lifts)) return null;
  const currentWeek = appState.weeks?.[weekKey];
  const activationId = input.activationId || currentWeek?.activationId || appState.activeActivationId;
  if (!activationId) return null;
  const programId = input.programId || currentWeek?.programId || appState.activeProgramId || null;
  const unit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const weekMatch = weekKey.match(/^arch:.+:(\d+)(?:#\d+)?$/);
  const weekNumber = progressionInteger(weekKey) ?? (weekMatch ? Number(weekMatch[1]) : null);
  const modifier = getWeekModifier(program, weekNumber ?? weekKey);
  if (!blueprint.lifts.includes(liftName)) {
    return { ...base, focusNote: 'This exercise is not part of the saved program prescription, so no automatic progression is suggested.' };
  }
  const origin = progressionOrigin(currentWeek, dayKey, liftName);
  const roleRows = Array.isArray(currentWeek?.lifts?.[dayKey]?.[liftName])
    && currentWeek.lifts[dayKey][liftName].some((set) => set?.role);
  if (origin || roleRows) {
    return { ...base, focusNote: 'Previous results are available for reference.' };
  }
  if (resolveProgramPhase(program, weekNumber ?? weekKey, appState).isDeload) {
    return { ...base, focusNote: 'Planned deload week — follow the lighter prescription; no progression increase is suggested.' };
  }
  const target = input.target || liftTarget(blueprint.desc, liftName, modifier, {
    program, week: weekNumber ?? weekKey, dayKey,
  });
  const setupTuning = setupIncrementFor(appState, liftName, hasOwn(input, 'setupId') ? input.setupId : undefined);
  const setupContextId = setupTuning.context.id;
  const destinationDate = localDayKey(input.date)
    || localDayKey(currentWeek?.dates?.[dayKey])
    || localDayKey(new Date());
  let rows;
  if (Array.isArray(input.occurrences)) {
    rows = input.occurrences.filter((row) => row && typeof row === 'object');
  } else {
    rows = exercisePerformanceHistory(appState, liftName, {
      scope: EXERCISE_HISTORY_SCOPE.ACTIVATION,
      activationId,
      days: [dayKey],
      setupId: setupContextId,
      exclude: { weekKey, day: dayKey },
      beforeDate: destinationDate || undefined,
    });
  }
  rows = rows
    .filter((row) => row?.date && destinationDate && row.date < destinationDate
      && (!programId || row.programId === programId)
      && (!activationId || row.activationId === activationId)
      && Array.isArray(row.workingSets)
      && uniformSetupIdForSets(row.workingSets).ok
      && uniformSetupIdForSets(row.workingSets).setupId === setupContextId)
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date))
      || (progressionNumber(b.sessionTimestamp) || 0) - (progressionNumber(a.sessionTimestamp) || 0)
      || `${b.weekKey}:${b.day}`.localeCompare(`${a.weekKey}:${a.day}`));
  const latest = rows[0];
  if (!latest || !Array.isArray(latest.workingSets) || !latest.workingSets.length) return base;
  base.suggestedWeight = latest.weight > 0 ? Number(displayWeightString(latest.weight, unit)) : '';
  base.suggestedReps = latest.reps || '';
  const age = daysBetween(latest.date, destinationDate);
  if (age == null || age <= 0) return base;
  const latestWeek = appState.weeks?.[latest.weekKey];
  const storedNames = Array.isArray(latest.storedExerciseNames) ? latest.storedExerciseNames : undefined;
  const storedName = storedNames && storedNames.length === 1 ? storedNames[0] : (latest.exerciseName || liftName);
  const latestMeta = latestWeek?.liftMeta?.[latest.day]?.[storedName];
  const latestTarget = adaptivePlanTargetForRow(program, latest, liftName);
  const currentMeta = {
    status: latestWeek?.sessionStatus?.[latest.day] ?? null,
    ...(latestMeta?.plannedSets != null ? { plannedSets: latestMeta.plannedSets } : {}),
    ...(latestMeta?.origin ? { origin: latestMeta.origin } : {}),
    ...(storedNames ? { storedExerciseNames: storedNames } : {}),
    ...(latestTarget ? { target: latestTarget } : {}),
    exerciseName: liftName,
  };
  const workingSets = latest.workingSets;
  const currentLoadModes = workingSets.map((set) => resolvedLoadMode(set, liftName, appState));
  const previous = rows.slice(1, 4).map((row) => adaptiveOccurrenceForRow(appState, program, row, liftName));
  const strategyResolution = strategyForExercise(appState, program, weekNumber ?? weekKey, dayKey, liftName, input.progressionStyle);
  const strategy = strategyResolution.style;
  const goal = normalizeTrainingGoal(input.goal ?? appState.settings?.progressionGoal);
  const ladderUnit = unit === 'lbs' ? 'lb' : 'kg';
  const setupLadder = setupLadderForUnit(setupTuning.context.setup, ladderUnit);
  const ladder = setupLadder || (exercise?.equipment?.includes('dumbbells')
    ? getActiveDumbbells(appState, ladderUnit)
    : getActiveMachineStack(appState, exercise?.id || canonicalExerciseId(liftName) || '', ladderUnit));
  const planEffortTarget = normalizeEffortTarget(target);
  const effortChoice = resolveExerciseEffortTarget(appState, liftName, target);
  const evaluationTarget = effortChoice.target
    ? {
      ...target,
      targetRirMin: effortChoice.target.rirMin,
      targetRirMax: effortChoice.target.rirMax,
    }
    : target;
  const shape = resolveTargetShape(evaluationTarget, workingSets);
  let decision;
  try {
    decision = /** @type {any} */ (evaluateAdaptiveProgression({
      exerciseName: liftName,
      target: evaluationTarget,
      sets: workingSets,
      loadModes: currentLoadModes,
      previous,
      strategy,
      goal,
      unit,
      incrementKg: setupTuning.incrementKg,
      ladder,
      bandWeights: effectiveBandWeights(appState),
      shape,
      setupId: setupContextId,
      planEffortTarget,
      plannedDeload: resolveProgramPhase(program, weekNumber ?? weekKey, appState).isDeload,
      currentDate: latest.date,
      destinationDate,
      currentMeta,
      date: destinationDate,
      recoverySignal: input.recoverySignal || null,
    }));
  } catch {
    return { ...base, focusNote: 'Suggestion unavailable. Your workout is ready to log.' };
  }
  if (!decision) return base;
  decision.strategySource = strategyResolution.source;
  if (decision.evidence) {
    decision.evidence = {
      ...decision.evidence,
      activityId: latest.activityId || null,
      threshold: decision.evidence.targetHigh ?? decision.evidence.threshold ?? null,
      sessions: decision.evidence.previousMisses ?? decision.evidence.sessions ?? null,
      effortSource: effortChoice.source,
      strategySource: strategyResolution.source,
    };
  }
  base.adaptiveDecision = decision;
  if (['baseline', 'insufficient-evidence'].includes(decision.action)) {
    base.focusNote = decision.reason || '';
    return base;
  }
  const actionable = ['load-up', 'rep-up', 'hold', 'reduce-load', 'reduce-assistance'].includes(decision.action);
  if (actionable) {
    const displayedWeight = decision.displayedWeight != null
      ? Number(decision.displayedWeight)
      : (decision.weight != null ? Number(displayWeightString(decision.weight, unit)) : '');
    base.progression = {
      action: decision.action,
      weight: displayedWeight,
      reps: decision.reps == null ? '' : decision.reps,
      rationale: decision.rationale || decision.reason || '',
      reason: decision.reason || decision.rationale || '',
      reasonCode: decision.outcome,
      summary: decision.summary || '',
      valueLabel: decision.valueLabel || decision.summary || '',
      durationSec: decision.durationSec ?? null,
      distanceM: decision.distanceM ?? null,
      assistKg: decision.assistKg ?? null,
      band: decision.band ?? null,
      confidence: decision.confidence,
      strategy: decision.strategy,
      strategySource: decision.strategySource || strategyResolution.source,
      goal: decision.goal,
      mode: decision.mode,
      loadMode: decision.loadMode,
      evidence: decision.evidence,
    };
    base.suggestedWeight = displayedWeight;
    base.suggestedReps = decision.reps == null ? '' : decision.reps;
  } else {
    base.focusNote = decision.rationale || decision.reason || '';
    base.message = decision.rationale || decision.reason || '';
  }
  if (decision.outcome === 'review-volume' || decision.outcome === 'reduce-load' || decision.isStalled) {
    base.isStalled = true;
    base.message = decision.rationale || decision.reason || '';
  }
  return base;
}

/**
 * Adaptive progression for non-barbell / custom exercises under a resolved
 * program. Authored J&T/Shed models and strict TI1 barbell work keep their
 * existing owners. The result is advisory and never mutates state.
 */
function computeAdaptiveDiagnostic(appState, currentWeekString, dayKey, liftName, opts) {
  if (!opts?.program) return null;
  return evaluateAdaptiveLift(appState, {
    program: opts.program,
    weekKey: currentWeekString,
    day: dayKey,
    liftName,
    target: opts.target,
    date: opts.date,
    progressionStyle: opts.progressionStyle,
    goal: opts.goal,
    setupId: opts.setupId,
    recoverySignal: opts.recoverySignal,
    occurrences: opts.occurrences,
  });
}

/**
 * Validate the latest legacy/unprogrammed occurrence before it can drive a
 * next-load suggestion. Mixed loading modes/shapes, invalid or non-uniform
 * loads, missing/finished state, role/substitution rows and inconsistent
 * prescription stamps suppress the automatic increase instead of guessing.
 */
function legacyAutoEvidence(state, row, liftName, repTarget) {
  if (!row?.date) return null;
  if (Array.isArray(row.storedExerciseNames) && row.storedExerciseNames.length !== 1) return null;
  const week = state?.weeks?.[row.weekKey];
  const statusMap = week?.sessionStatus;
  if (statusMap && typeof statusMap === 'object'
    && (Object.prototype.hasOwnProperty.call(statusMap, row.day) || Object.keys(statusMap).length > 0)
    && statusMap[row.day] !== 'finished') return null;
  const storedName = row.storedExerciseNames?.[0] || row.exerciseName || liftName;
  const meta = week?.liftMeta?.[row.day]?.[storedName];
  if (meta?.origin) return null;
  const rawSets = Array.isArray(row.workingSets) ? row.workingSets : [];
  if (!rawSets.length) return null;
  if (meta?.plannedSets != null) {
    const planned = progressionInteger(meta.plannedSets);
    if (planned == null || planned !== rawSets.length) return null;
  }
  let weight = null;
  let basis = null;
  let convention = null;
  let anyTr = false;
  let allTr = true;
  let count = 0;
  for (const set of rawSets) {
    if (!set || typeof set !== 'object' || isWarmupSet(set)) continue;
    if (!isCompletedSet(set) || set.role) return null;
    if (setModeOf(set) !== 'reps') return null;
    if (resolvedLoadMode(set, liftName, state) !== 'weighted') return null;
    const w = progressionNumber(set?.w);
    const r = progressionInteger(set?.r);
    if (w == null || w <= 0 || r == null || r <= 0) return null;
    const trRaw = set?.tr;
    if (trRaw != null && trRaw !== '') {
      const tr = progressionInteger(trRaw);
      if (tr == null || tr <= 0 || (repTarget > 0 && tr !== repTarget)) return null;
      anyTr = true;
    } else {
      allTr = false;
    }
    const rowBasis = normalizeBasis(set?.basis);
    const rowConvention = `${rowBasis}|${setCalculationCohort(set)}`;
    if (weight == null) {
      weight = w;
      basis = rowBasis;
      convention = rowConvention;
    } else if (Math.abs(weight - w) > 1e-9 || basis !== rowBasis || convention !== rowConvention) {
      return null;
    }
    count += 1;
  }
  if (!count || (anyTr && !allTr)) return null;
  return { weight, basis, convention, count };
}

/**
 * Legacy analytics progress-check evidence. Compares the three latest
 * occurrences only when they are genuinely comparable: same weighted rep
 * prescription, same uniform load, same load basis and frozen set convention,
 * finished sessions where status is recorded, and complete valid working sets.
 * Progress in reps at the same load (for example 8 → 9 → 10 inside an 8–12
 * range) is improvement, not a plateau.
 */
function legacyComparableTrend(state, history, repTarget, liftName) {
  if (!Array.isArray(history) || history.length < 3 || !(repTarget > 0)) return null;
  const picked = [];
  for (const row of history.slice(0, 3)) {
    if (!row || !row.date || !(progressionNumber(row.e1rm) > 0)) return null;
    if (Array.isArray(row.storedExerciseNames) && row.storedExerciseNames.length !== 1) return null;
    const week = state?.weeks?.[row.weekKey];
    const statusMap = week?.sessionStatus;
    if (statusMap && typeof statusMap === 'object'
      && (Object.prototype.hasOwnProperty.call(statusMap, row.day) || Object.keys(statusMap).length > 0)
      && statusMap[row.day] !== 'finished') return null;
    const rawSets = Array.isArray(row.workingSets) ? row.workingSets : [];
    if (!rawSets.length) return null;
    let weight = null;
    let basis = null;
    let convention = null;
    const reps = [];
    let anyTr = false;
    let allTr = true;
    for (const set of rawSets) {
      if (!set || typeof set !== 'object' || isWarmupSet(set)) continue;
      if (!isCompletedSet(set) || set.role) return null;
      if (setModeOf(set) !== 'reps') return null;
      if (resolvedLoadMode(set, liftName, state) !== 'weighted') return null;
      const w = progressionNumber(set?.w);
      const r = progressionInteger(set?.r);
      if (w == null || w <= 0 || r == null || r <= 0) return null;
      const trRaw = set?.tr;
      if (trRaw != null && trRaw !== '') {
        const tr = progressionInteger(trRaw);
        if (tr == null || tr <= 0 || tr !== repTarget) return null;
        anyTr = true;
      } else {
        allTr = false;
      }
      const rowBasis = normalizeBasis(set?.basis);
      const rowConvention = `${rowBasis}|${setCalculationCohort(set)}`;
      if (weight == null) {
        weight = w;
        basis = rowBasis;
        convention = rowConvention;
      } else if (Math.abs(weight - w) > 1e-9 || basis !== rowBasis || convention !== rowConvention) {
        return null;
      }
      reps.push(r);
    }
    if (!reps.length) return null;
    if (anyTr && !allTr) return null;
    picked.push({
      row,
      weight: /** @type {number} */ (weight),
      basis,
      convention,
      minimum: Math.min(...reps),
      e1rm: progressionNumber(row.e1rm) || 0,
    });
  }
  const latest = picked[0];
  if (picked.some((entry) => Math.abs(entry.weight - latest.weight) > 1e-9
    || entry.basis !== latest.basis || entry.convention !== latest.convention)) return null;
  if (latest.minimum >= repTarget) return null;
  const span = daysBetween(picked[2].row.date, latest.row.date);
  if (span == null || span < PROGRESSION_MISS_MIN_SPAN || span > PROGRESSION_MISS_MAX_SPAN) return null;
  const previousBestE1rm = Math.max(picked[1].e1rm, picked[2].e1rm);
  if (latest.e1rm > previousBestE1rm * 1.01) return null;
  const previousBestMinimum = Math.max(picked[1].minimum, picked[2].minimum);
  if (latest.minimum > previousBestMinimum) return null;
  return { span, latestMinimum: latest.minimum, weight: latest.weight };
}

/**
 * @param {string|number} currentWeekString
 * @param {string} dayKey
 * @param {string} liftName
 * @param {number} [repTarget]
 * @param {any} [opts]
 */
export function computeDiagnosticForLift(currentWeekString, dayKey, liftName, repTarget = 0, opts = {}) {
  /** @type {{ suggestedWeight: string|number, suggestedReps: string|number, isStalled: boolean, isFatigueOverload: boolean, message: string, progression: null | { action: string, weight: number|'', reps: number|'', rationale: string }, focusNote?: string, reasonInFocus?: boolean, ti1Decision?: any }} */
  let result = { suggestedWeight: '', suggestedReps: '', isStalled: false, isFatigueOverload: false, message: '', progression: null };
  
  if (!_getState || !_getDays) {
    devWarn('computeDiagnosticForLift called before initEngine() — returning empty diagnostic.');
    return result;
  }
  
  const appState = _getState();
  if (!appState?.weeks) return result;

  const ti1 = computeTi1Diagnostic(appState, currentWeekString, dayKey, liftName, opts);
  if (ti1) return ti1;
  const adaptive = computeAdaptiveDiagnostic(appState, currentWeekString, dayKey, liftName, opts);
  if (adaptive) return adaptive;


  // Progression is active-program state, not global exercise history. A program
  // switch/restart mints a new activation and archives the old numeric weeks;
  // only performances stamped with the current activation may influence the
  // next-load suggestion. Restricting to the same workout day also prevents a
  // heavy/low-rep occurrence of a lift from becoming the target for another
  // day with a different prescription. If the activation identity is missing,
  // fail closed: history remains visible through exerciseLoggerHistory(), but
  // it is not safe to present any of it as a current progression requirement.
  const currentWeek = appState.weeks[String(currentWeekString)];
  const activeActivationId = currentWeek?.activationId || appState.activeActivationId;
  if (!activeActivationId) return result;
  const setupTuning = setupIncrementFor(appState, liftName, hasOwn(opts, 'setupId') ? opts.setupId : undefined);

  const scopedHistory = exercisePerformanceHistory(appState, liftName, {
    scope: EXERCISE_HISTORY_SCOPE.ACTIVATION,
    activationId: activeActivationId,
    days: [dayKey],
    setupId: setupTuning.context.id,
    exclude: { weekKey: currentWeekString, day: dayKey },
  });
  // `tr` is the persisted rep prescription captured with the performed set.
  // Requiring the same target prevents an in-place program edit or a later
  // phase with a different prescription from inheriting an obsolete rule.
  // Legacy rows without a trustworthy prescription remain global history but
  // cannot generate an active requirement.
  const history = repTarget > 0
    ? scopedHistory.filter((performance) => {
        const targetStamps = performance.workingSets
          .map((set) => Number(set?.tr))
          .filter((value) => Number.isFinite(value) && value > 0);
        return targetStamps.length > 0
          && targetStamps.every((value) => value === repTarget);
      })
    : scopedHistory;

  if (history.length === 0) return result;

  const lastSession = history[0];
  result.suggestedWeight = lastSession.weight
    ? Number(displayWeightString(lastSession.weight, appState.settings?.weightUnit))
    : '';
  result.suggestedReps = lastSession.reps || '';

  // A repeated load is not automatically a plateau: compare only genuinely
  // comparable sessions (same load, prescription and loading convention), and
  // never call rising reps inside a range a plateau.
  const progressTrend = legacyComparableTrend(appState, history, repTarget, liftName);

  const lastSessionSets = lastSession.workingSets;
  const autoEvidence = legacyAutoEvidence(appState, lastSession, liftName, repTarget);
  let totalRpeSum = 0, rpeCount = 0;
  const pastWkData = appState.weeks[lastSession.weekKey];

  if (pastWkData) {
    // Primary: completed working-set RPE for THIS exercise in the exact prior
    // performance. Unrelated lifts and a same-day run must never change this
    // exercise's next-load recommendation.
    const sourceDay = lastSession.day;
    lastSessionSets.forEach((set) => {
      // Strict effort reading: RIR-only imports, RPE-only imports and a valid
      // unrated failure count; invalid/conflicting ratings are neutral.
      const reading = readSetEffort(set);
      if (reading.rated && reading.rir != null && reading.rir >= 0 && reading.rir <= 4) {
        totalRpeSum += 10 - reading.rir; rpeCount++;
      } else if (reading.failure) {
        totalRpeSum += 10; rpeCount++;
      }
    });

    // Fallback: strength-session RPE only. A run's effort is a separate signal
    // used by readiness/load analytics, not proof that this lift was too heavy.
    if (rpeCount === 0) {
      const gymRpe = parseFloat(pastWkData.gymRpe?.[sourceDay]) || 0;
      if (gymRpe > 0) { totalRpeSum += gymRpe; rpeCount++; }
    }
  }
  
  const priorSessionAvgRpe = rpeCount > 0 ? totalRpeSum / rpeCount : 0;
  const loadedSets = lastSessionSets.filter((set) => !isWarmupSet(set) && (parseFloat(set?.w) || 0) > 0 && (parseInt(set?.r, 10) || 0) > 0);
  const topLoad = loadedSets.length ? Math.max(...loadedSets.map((set) => parseFloat(set.w))) : 0;
  if (progressTrend) {
    result.isStalled = true;
    result.message = `${liftName} has not meaningfully improved across 3 comparable sessions over ${progressTrend.span} days at the same load and prescription, and the latest top-load sets missed the current rep target. Hold the load and review recovery.`;
  }
  if (priorSessionAvgRpe >= (CONFIG.fatigueRpeThreshold || 8.5)) {
    result.isFatigueOverload = true;
    // A documented stall keeps message precedence, so callers that surface a
    // single line (home stall alerts) are unchanged in the single-flag cases.
    if (!result.message) {
      result.message = `${liftName}'s previous work averaged RPE ${priorSessionAvgRpe.toFixed(1)}. Hold the load today and adjust if warm-ups feel off.`;
    }
  }

  // Auto-progression: turn the last session into a concrete next target
  // (the ghost the cockpit shows, and what one-tap quick-log commits).
  const increment = setupTuning.incrementKg;
  const canRecommendLoad = repTarget > 0 && isE1rmExercise(liftName, lastSessionSets?.[0]);
  const unit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const showWeight = (kg) => displayWeightString(kg, unit);
  const strategyResolution = strategyForExercise(appState, opts.program, opts.weekKey ?? opts.week ?? appState.currentWeek ?? '', opts.dayKey ?? opts.day, liftName, opts.progressionStyle);
  /** @type {any} */
  let prog = suggestProgression(canRecommendLoad && autoEvidence ? (lastSessionSets || []) : [], repTarget, {
    increment,
    weightGoal: appState.settings?.weightGoal,
    stalled: result.isStalled,
    fatigued: result.isFatigueOverload,
    hardRpe: CONFIG.fatigueRpeThreshold || 8.5,
    style: strategyResolution.style,
    effortStatus: opts.effortStatus,
    unit,
    show: showWeight,
  });
  if (prog.action !== 'baseline') {
    // Snap the suggested load to equipment the active setup/profile owns. An
    // owned ladder is authoritative; with no ladder the configured step is
    // used. A load-up never drops below the current weight.
    const ladderUnit = unit === 'lbs' ? 'lb' : 'kg';
    const exercise = resolveExercise(liftName);
    const equipment = exercise?.equipment || [];
    const setupLadder = setupLadderForUnit(setupTuning.context.setup, ladderUnit);
    const ladder = setupLadder || (equipment.includes('dumbbells')
      ? getActiveDumbbells(appState, ladderUnit)
      : getActiveMachineStack(appState, exercise?.id || canonicalExerciseId(liftName) || '', ladderUnit));
    if (ladder.length && prog.action === 'load-up' && Number.isFinite(Number(topLoad)) && topLoad > 0) {
      const currentDisplay = Number(fromCanonicalWeight(topLoad, unit)) || 0;
      const stepDisplay = Math.max(0.25, Math.round((Number(fromCanonicalWeight(increment, unit)) || 0) * 100) / 100);
      const nextDisplay = nextEquipmentStep(currentDisplay, stepDisplay, ladder);
      const equipmentName = equipment.includes('dumbbells') ? 'dumbbell' : 'stack';
      if (nextDisplay == null) {
        prog = {
          action: 'hold',
          weight: topLoad,
          reps: prog.reps || repTarget || '',
          rationale: `No available ${ladderUnit} ${equipmentName} step above ${displayWeightString(topLoad, unit)} ${unit}. Keep the load and repeat ${repTarget || prog.reps || ''} reps.`,
        };
      } else {
        const workingLegacySets = (lastSessionSets || []).filter((set) => !isWarmupSet(set));
        const effortEasier = evaluateEffortTarget(workingLegacySets, null).status === 'easier';
        const repSurplus = repTarget > 0 && workingLegacySets.length > 0
          && workingLegacySets.every((set) => (parseInt(set?.r, 10) || 0) > repTarget);
        const stepAssessment = assessEquipmentLoadStep({
          currentDisplay,
          nextDisplay,
          exerciseName: liftName,
          strongEvidence: effortEasier || repSurplus,
        });
        if (stepAssessment && !stepAssessment.allowed) {
          prog = {
            action: 'hold',
            weight: topLoad,
            reps: repTarget || prog.reps || '',
            rationale: equipmentStepHoldReason(stepAssessment, {
              unit, shape: 'reps', targetLow: repTarget, targetHigh: repTarget,
            }),
            equipmentStep: stepAssessment,
          };
        } else {
          const nextKg = toCanonicalWeight(nextDisplay, unit) || prog.weight;
          const baseRationale = String(prog.rationale || '')
            .replace(/add load to [^.]+\\.?/i, '')
            .trim();
          prog = {
            ...prog,
            weight: nextKg,
            rationale: `${baseRationale ? `${baseRationale} ` : ''}Nearest available ${ladderUnit} ${equipmentName} weight: ${displayWeightString(nextKg, unit)} ${unit}.`,
            ...(stepAssessment ? { equipmentStep: stepAssessment } : {}),
          };
        }
      }
    }
    // The cockpit is a DISPLAY surface: `progression.weight` is what it puts in
    // the weight field, so it leaves this API in the athlete's unit.
    const displayProg = {
      ...prog,
      weight: Number(showWeight(prog.weight)),
      strategy: strategyResolution.style,
      strategySource: strategyResolution.source,
    };
    result.progression = displayProg;
    result.suggestedWeight = displayProg.weight;
    result.suggestedReps = displayProg.reps;
  }

  return result;
}

// ==========================================
// AUTO-PROGRESSION (double progression + RPE autoregulation)
// Rule-based, evidence-grounded — not generative. Turns the last session for a
// lift into the next concrete target:
//   • any top-load set misses target → chase one more rep at the same load
//   • every top-load set hits target → add one load increment when effort allows
//   • effort maximal / session RPE high → hold load and consolidate
//   • flat three-session trend        → hold and review instead of auto-deloading
//   • cutting (energy deficit)    → preserve strength: hold load, progress reps
// Program-level styles on top of those rules:
//   • linear    — a miss holds the load; a clean session adds load
//   • rep-first — hold load until every top set reaches target + 2, then add load
// Pure (no state access) so it drives the cockpit ghost, the coach label and the
// quick-log target from one source, and is trivially unit-testable.
// ==========================================

/**
 * @param {any[]} lastWorkingSets  completed working sets (warm-ups excluded) from
 *   the most recent session for this lift; each has at least `w` and `r`.
 * @param {number} repTarget       prescribed top-of-range rep goal for the lift.
 * @param {{ increment?: number, weightGoal?: 'cut'|'maintain'|'bulk',
 *           stalled?: boolean, fatigued?: boolean, hardRpe?: number,
 *           style?: 'double'|'linear'|'rep-first'|'autoregulated'|string,
 *           effortStatus?: string, rangeLow?: number,
 *           unit?: 'kg'|'lbs', show?: (kg: number) => string }} [opts]
 *   `increment` and `weight` are CANONICAL KILOGRAMS; `unit` makes step rounding
 *   land on that unit's increments and `show` formats the copy for the athlete.
 *   `rangeLow` marks an explicit rep range: Rep-first then caps at its top
 *   instead of chasing reps beyond the prescription.
 * @returns {{ action: 'baseline'|'load-up'|'hold'|'rep-up',
 *             weight: number|'', reps: number|'', rationale: string }}
 */
export function suggestProgression(lastWorkingSets, repTarget, opts = {}) {
  const increment = opts.increment > 0 ? opts.increment : (CONFIG.weightIncrement || 2.5);
  // `weight` stays canonical kilograms (the model's contract); `show` is the
  // display formatter for the copy the athlete reads, and `unit` makes the step
  // rounding land on that unit's increments.
  const show = typeof opts.show === 'function' ? opts.show : (value) => String(value);
  const unit = opts.unit === 'lbs' ? 'lbs' : 'kg';
  const hardRpe   = opts.hardRpe > 0 ? opts.hardRpe : 9;
  const goal      = opts.weightGoal || 'maintain';
  /** @type {{ action: any, weight: number|'', reps: number|'', rationale: string }} */
  const baseline  = { action: 'baseline', weight: '', reps: '', rationale: '' };

  const sets = (Array.isArray(lastWorkingSets) ? lastWorkingSets : []).filter(s => {
    if (isWarmupSet(s)) return false;
    return (parseFloat(s?.w) > 0) && (parseInt(s?.r, 10) > 0);
  });
  if (sets.length === 0) return baseline;

  // Reference = every completed set at the session's heaviest working weight.
  // Judging one cherry-picked best set used to recommend more load even when
  // another set at the same weight missed the prescription.
  const W = Math.max(...sets.map((set) => parseFloat(set.w)));
  const referenceSets = sets.filter((set) => parseFloat(set.w) === W);
  const R = Math.min(...referenceSets.map((set) => parseInt(set.r, 10)));
  const target = repTarget > 0 ? repTarget : R;
  const explicitRange = repTarget > 0 && opts.rangeLow > 0 && opts.rangeLow < repTarget;

  // Valid effort readings only: RIR/RPE imports count, invalid or conflicting
  // values are neutral, and a failure flag is never treated as a numeric 0 RIR.
  let rirSum = 0;
  let rirCount = 0;
  let failureReading = false;
  for (const set of sets) {
    const reading = readSetEffort(set);
    if (reading.failure) failureReading = true;
    if (reading.rated && reading.rir != null) { rirSum += reading.rir; rirCount += 1; }
  }
  const avgRpe = rirCount ? 10 - (rirSum / rirCount) : null;
  const effortCoverage = evaluateEffortTarget(sets, null);
  const enoughRatings = effortCoverage.ratedEnough;

  const displayIncrement = Math.round((fromCanonicalWeight(increment, unit) || 0) * 100) / 100;
  const round = (v) => {
    // Round in the DISPLAY unit so a lb athlete's jumps stay on 5 lb, then store
    // the canonical kilogram value.
    const asDisplay = fromCanonicalWeight(v, unit) || 0;
    const step = displayIncrement > 0 ? displayIncrement : (unit === 'lbs' ? 5 : 2.5);
    return toCanonicalWeight(Math.round(asDisplay / step) * step, unit) || v;
  };

  // A flat trend is a review signal, not enough evidence for a precise 10%
  // deload. Hold the last successful load; the user/program still owns deloads.
  if (opts.stalled) {
    return { action: 'hold', weight: W, reps: target,
      rationale: `Flat estimated-strength trend — hold ${show(W)} and review recovery.` };
  }

  const hitTarget  = referenceSets.every((set) => parseInt(set.r, 10) >= target);
  const hardEffort = failureReading || (enoughRatings && avgRpe != null && avgRpe >= hardRpe);
  const autoHard = opts.effortStatus === 'harder' || opts.effortStatus === 'mixed' || hardEffort;
  const rpeNote    = avgRpe != null ? ` @ RPE ${+avgRpe.toFixed(1)}` : '';
  // A zero target is the "no numeric prescription" case; keep the historical
  // double-progression behaviour rather than inventing a rep ceiling.
  const style = repTarget > 0 ? normalizeProgressionStyle(opts.style) : DEFAULT_PROGRESSION_STYLE;

  // Shared hold for maximal effort, accumulated fatigue, or a cut.
  const holdForEffort = () => {
    const why = goal === 'cut'
      ? `Cutting — hold ${show(W)} and keep the reps.`
      : `Completed ${R}${rpeNote} — hold ${show(W)} to consolidate.`;
    return { action: /** @type {const} */ ('hold'), weight: W, reps: target, rationale: why };
  };

  if (style === 'linear') {
    // Fixed reps: a missed top set holds the same load until it is completed.
    if (!hitTarget) {
      return { action: 'hold', weight: W, reps: target,
        rationale: `Linear — hold ${show(W)} until every top set hits ${target}.` };
    }
    if (hardEffort || opts.fatigued || goal === 'cut') return holdForEffort();
    const next = round(W + increment);
    return { action: 'load-up', weight: next, reps: target,
      rationale: `Linear — all top sets hit ${target}${rpeNote} — add load to ${show(next)}.` };
  }

  if (style === 'rep-first') {
    // Rep target not met yet → keep the load, chase one more rep.
    if (!hitTarget) {
      const nextReps = Math.min(target, R + 1);
      return { action: 'rep-up', weight: W, reps: nextReps,
        rationale: `Chase ${nextReps} reps at ${show(W)} before adding load.` };
    }
    if (hardEffort || opts.fatigued || goal === 'cut') return holdForEffort();
    // Build two reps past a fixed target before adding weight. An explicit
    // range is never exceeded: reach its top, then add load.
    const buildTo = explicitRange ? target : target + 2;
    if (R < buildTo) {
      const nextReps = Math.min(buildTo, R + 1);
      return { action: 'rep-up', weight: W, reps: nextReps,
        rationale: `Rep-first — build to ${buildTo} reps at ${show(W)} before adding load.` };
    }
    const next = round(W + increment);
    return { action: 'load-up', weight: next, reps: target,
      rationale: `Rep-first — reached ${buildTo} reps at ${show(W)}${rpeNote} — add load to ${show(next)}.` };
  }

  if (style === 'autoregulated') {
    if (autoHard && !hitTarget) {
      return { action: 'hold', weight: W, reps: target,
        rationale: `Autoregulated — effort was harder than the target; hold ${show(W)} and consolidate.` };
    }
    if (!hitTarget) {
      const nextReps = Math.min(target, R + 1);
      return { action: 'rep-up', weight: W, reps: nextReps,
        rationale: `Chase ${nextReps} reps at ${show(W)} before adding load.` };
    }
    if (autoHard || opts.fatigued || goal === 'cut') return holdForEffort();
    const next = round(W + increment);
    return { action: 'load-up', weight: next, reps: target,
      rationale: `Autoregulated — all top sets hit ${target}${rpeNote} — add load to ${show(next)}.` };
  }

  // Double progression (default): chase the rep target, then add load.
  if (!hitTarget) {
    const nextReps = Math.min(target, R + 1);
    return { action: 'rep-up', weight: W, reps: nextReps,
      rationale: `Chase ${nextReps} reps at ${show(W)} before adding load.` };
  }
  if (hardEffort || opts.fatigued || goal === 'cut') return holdForEffort();

  const next = round(W + increment);
  return { action: 'load-up', weight: next, reps: target,
    rationale: `All top-load sets hit ${target}${rpeNote} — add load to ${show(next)}.` };
}

// ==========================================
// SET/REP PRESCRIPTION
// Owns the per-lift prescription decision: inline-spec vs weekly modifier,
// taper override, and stall/fatigue set reduction. Returns the sets array.
// ==========================================
// A personal copy inherits its source's progression model.
//
// Read-time only, and deliberately so: it rewrites NO stored data, so there is
// no migration, sync or export surface, and it repairs existing copies the next
// time they render rather than needing the athlete to re-fork. An edited copy
// keeps its edits — a lift the athlete swapped in is simply not authored by the
// model, so the resolver returns null for it and the normal fallback applies,
// exactly as for any unauthored exercise.
//
// Keyed by object identity so the patched copy is made once per program object
// rather than once per lift per render.
const _inheritedModel = new WeakMap();

function withInheritedProgressionModel(program) {
  if (!program || typeof program !== 'object') return program;
  if (program.progressionModel || !program.sourceProgramId) return program;
  if (_inheritedModel.has(program)) return _inheritedModel.get(program);

  const source = getCatalogEntry(program.sourceProgramId);
  const patched = source?.progressionModel
    ? { ...program, progressionModel: source.progressionModel }
    : program;
  _inheritedModel.set(program, patched);
  return patched;
}

// The prescribed set/rep target for a lift: the inline spec in the day
// description when present (e.g. "Back Squat (4×5)"), otherwise the week's
// volume modifier. Used for BOTH what we materialise and what the cockpit label
// shows, so the two can never disagree.
/**
 * @param {any} desc
 * @param {any} liftName
 * A CUSTOMIZATION IS A FROZEN COPY, and that is why this needs the helper above.
 * `duplicateCustomProgram` deep-clones the catalog entry into `customPrograms`,
 * so a fork made before its source gained a `progressionModel` has no hook and
 * every lift on every day collapses to the one shared week modifier — a Shed
 * PPLUL fork showed "4 × 8" for the whole program, deadlift included, when the
 * spec calls for distinct per-lift prescriptions. The fork lives in the
 * athlete's own state, so no app update reaches it.
 *
 * @param {any} [weekModifier]
 * @param {{ program?:any, week?:(number|string), dayKey?:string, opts?:any }} [ctx]
 *   When the active program carries the tiered J&T progression model, the
 *   per-exercise/per-week prescription is resolved from that model instead of
 *   the single shared week modifier — so different tiers on the same day no
 *   longer all collapse to the week modifier's sets×reps (the "everything is
 *   4 × 10" bug). Non-J&T programs are entirely unaffected.
 */
/** @returns {any} */

// ── Canonical v2 prescription materialisation/read (0.41) ───────────────────
const CANONICAL_CLASS_NAMES = Object.freeze({
  working: 'Working', warmup: 'Warm-up', top: 'Top set', backoff: 'Back-off',
  drop: 'Drop chain', restPause: 'Rest-pause', myoRep: 'Myo-reps', cluster: 'Cluster',
  amrap: 'AMRAP', failure: 'Failure',
});

export function canonicalRepText(reps) {
  if (!reps || typeof reps !== 'object') return '';
  if (reps.kind === 'fixed') return String(reps.reps);
  if (reps.kind === 'range') return reps.min === reps.max ? String(reps.min) : `${reps.min}-${reps.max}`;
  if (reps.kind === 'amrap') return `${reps.min}+`;
  if (reps.kind === 'legacy') return String(reps.text || '');
  return '';
}

export function canonicalRepGoalNumber(reps) {
  if (!reps || typeof reps !== 'object') return null;
  if (reps.kind === 'fixed') return Number(reps.reps);
  if (reps.kind === 'range') return Number(reps.max);
  if (reps.kind === 'amrap') return Number(reps.min);
  return null;
}

function canonicalBlockForLift(program, week, dayKey, liftName) {
  if (!hasCanonicalPlan(program) || !dayKey) return null;
  const matches = findCanonicalBlocks(program.prescriptionPlan, dayKey, { liftName });
  if (!matches.length) return null;
  // `lifts[day]` rows use the base name for the first block and a
  // "· Block N" suffix for later repeated blocks. A plain base key owns block 1.
  return matches[0];
}

function canonicalResolveForLift(program, weekModifier, liftName, ctx, block) {
  if (!block || !ctx?.dayKey) return null;
  const state = ctx.state || null;
  const baseName = String(block.exerciseName || liftName || '').replace(/\s+·\s+Block\s+\d+$/i, '').trim();
  const setupCtx = state
    ? resolveExerciseSetupContext(state, baseName, ctx.setupId)
    : { id: ctx.setupId ?? null, setup: null };
  const equipment = ctx.equipment || (state ? buildEquipmentContext(state, baseName, {
    setup: setupCtx.setup,
    setupId: setupCtx.id,
    unit: state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
  }) : undefined);
  const sessionDate = ctx.sessionDate || ctx.date || localDayKey(new Date());
  const weekKey = String(ctx.week ?? ctx.weekKey ?? '1');
  const resolution = resolveEffectivePrescription({
    program,
    weekKey,
    dayKey: ctx.dayKey,
    sessionDate,
    unit: state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
    trainingMaxes: ctx.trainingMaxes || state?.trainingMaxes || [],
    equipment,
    context: {
      ...(ctx.context && typeof ctx.context === 'object' ? ctx.context : {}),
      programId: program?.id || ctx.programId || null,
      activationId: ctx.activationId || null,
      setupId: setupCtx.id ?? null,
      equipmentProfileId: state?.settings?.activeEquipmentProfileId || null,
      isDeload: isDeloadModifier(weekModifier),
      ...(isDeloadModifier(weekModifier) ? { deload: { active: true } } : {}),
      trainingGoal: state?.settings?.progressionGoal || 'strength',
    },
  });
  if (!resolution.ok) return { resolution: null, block: null, setupCtx, equipment };
  const resolvedBlock = resolution.blocks.find((candidate) => candidate.blockId === block.blockId) || null;
  return { resolution, block: resolvedBlock, setupCtx, equipment };
}

function canonicalSetAnchor(sets) {
  const nonWarm = sets.filter((set) => set.class !== 'warmup');
  return nonWarm.find((set) => set.class === 'top')
    || nonWarm.find((set) => set.class === 'working')
    || nonWarm.find((set) => set.class === 'amrap' || set.class === 'failure')
    || nonWarm[0]
    || sets[0]
    || null;
}

function canonicalTargetFromResolved(resolvedBlock) {
  if (!resolvedBlock) return null;
  const sets = Array.isArray(resolvedBlock.sets) ? resolvedBlock.sets : [];
  if (!sets.length) return null;
  const nonWarm = sets.filter((set) => set.class !== 'warmup');
  const anchor = canonicalSetAnchor(sets);
  if (!anchor) return null;
  const res = anchor.resolved || {};
  const requested = anchor.requested || {};
  const repsTarget = requested.reps || res.repsTarget || null;
  const reps = canonicalRepText(repsTarget);
  const shape = anchor.shape || 'reps';
  const loadModeRaw = res.loadMode || 'weighted';
  const legacyLoadMode = loadModeRaw === 'bodyweight' ? 'bodyweight'
    : loadModeRaw === 'assisted' ? 'assisted'
      : loadModeRaw === 'banded' ? 'banded' : 'weighted';
  /** @type {any} */
  const target = {
    sets: nonWarm.length || sets.length,
    reps: shape === 'reps' ? reps : '',
    ...(shape === 'time' ? { mode: 'time', sec: res.durationSec ?? requested.durationSec ?? null } : {}),
    ...(shape === 'distance' ? { mode: 'distance', dist: res.distanceM ?? requested.distanceM ?? null } : {}),
    ...(loadModeRaw === 'weighted' || loadModeRaw === 'addedLoad'
      ? { weight: anchor.appliedLoadKg ?? res.loadKg ?? res.externalLoadKg ?? null }
      : {}),
    ...(loadModeRaw === 'bodyweight' ? { loadMode: 'bodyweight', bw: true } : {}),
    ...(loadModeRaw === 'assisted' ? {
      loadMode: 'assisted',
      ...(res.assistKg != null ? { assistKg: res.assistKg } : {}),
      ...(res.band ? { band: res.band } : {}),
    } : {}),
    ...(loadModeRaw === 'banded' ? {
      loadMode: 'banded',
      ...(res.band ? { band: res.band } : {}),
    } : {}),
    ...(Number(res.restSec) > 0 ? { restSec: Number(res.restSec) } : {}),
    ...(requested.tempo ? { tempo: requested.tempo } : {}),
    ...(res.effort ? { targetRirMin: res.effort.rirMin, targetRirMax: res.effort.rirMax } : {}),
    ...(resolvedBlock.notes ? { notes: resolvedBlock.notes } : {}),
    ...(Array.isArray(resolvedBlock.alternatives) && resolvedBlock.alternatives.length ? { alternatives: [...resolvedBlock.alternatives] } : {}),
    ...(resolvedBlock.groupId ? { groupId: resolvedBlock.groupId } : {}),
    canonicalBlockId: resolvedBlock.blockId,
    canonicalSetId: anchor.setId,
    canonicalLoadMode: loadModeRaw,
    targetLoadKg: anchor.appliedLoadKg ?? res.appliedLoadKg ?? res.loadKg ?? null,
    targetStatus: res.status || 'resolved',
    targetLoad: anchor.requested?.load || null,
    targetReps: repsTarget || null,
    targetSegments: Array.isArray(requested.segments) ? JSON.parse(JSON.stringify(requested.segments)) : [],
  };
  if (resolvedBlock.policy?.policy?.preset) target.progressionPolicy = resolvedBlock.policy.policy.preset;
  return target;
}

function canonicalMaterializeRows(resolvedBlock, target) {
  if (!resolvedBlock) return [];
  const sets = Array.isArray(resolvedBlock.sets) ? resolvedBlock.sets : [];
  return sets.map((set, index) => {
    const res = set.resolved || {};
    const requested = set.requested || {};
    const shape = set.shape || 'reps';
    const loadModeRaw = res.loadMode || 'weighted';
    const legacyLoadMode = loadModeRaw === 'addedLoad' ? 'weighted'
      : loadModeRaw === 'bodyweight' ? 'bodyweight'
        : loadModeRaw === 'assisted' ? 'assisted'
          : loadModeRaw === 'banded' ? 'banded' : 'weighted';
    const repsTarget = requested.reps || res.repsTarget || null;
    const goal = canonicalRepGoalNumber(repsTarget);
    const row = {
      w: '', r: '', c: false,
      setId: set.setId,
      blockId: resolvedBlock.blockId,
      exerciseId: resolvedBlock.exerciseId,
      exerciseName: resolvedBlock.exerciseName,
      class: set.class,
      ...(set.class === 'warmup' ? { type: 'W' } : set.class === 'drop' ? { type: 'D' } : (set.class === 'amrap' || set.class === 'failure') ? { type: 'F' } : {}),
      progressionRole: set.progressionRole,
      ...(set.progressionEligible !== undefined ? { progressionEligible: set.progressionEligible } : {}),
      ...(shape === 'time' ? { mode: 'time', targetSec: res.durationSec ?? requested.durationSec ?? null } : {}),
      ...(shape === 'distance' ? { mode: 'distance', targetDist: res.distanceM ?? requested.distanceM ?? null } : {}),
      ...(shape === 'reps' && goal != null ? { tr: goal } : {}),
      ...(legacyLoadMode !== 'weighted' ? { loadMode: legacyLoadMode } : {}),
      ...(loadModeRaw === 'bodyweight' ? { bw: true } : {}),
      ...(legacyLoadMode === 'assisted' ? {
        ...(res.assistKg != null ? { assistKg: res.assistKg } : {}),
        ...(res.band ? { band: res.band } : {}),
      } : {}),
      ...(legacyLoadMode === 'banded' && res.band ? { band: res.band } : {}),
      targetLoadMode: loadModeRaw,
      targetLoadKg: res.appliedLoadKg ?? res.loadKg ?? res.externalLoadKg ?? null,
      targetRequestedLoadKg: set.requestedLoadKg ?? null,
      targetLoad: set.requested?.load ? JSON.parse(JSON.stringify(set.requested.load)) : null,
      targetStatus: res.status || 'resolved',
      ...(res.rounding ? { targetRounding: JSON.parse(JSON.stringify(res.rounding)) } : {}),
      ...(set.trainingMaxId ? { trainingMaxId: set.trainingMaxId } : {}),
      ...(set.referenceSetId ? { referenceSetId: set.referenceSetId } : {}),
      ...(repsTarget ? { targetReps: JSON.parse(JSON.stringify(repsTarget)) } : {}),
      ...(Number(res.restSec) > 0 ? { targetRestSec: Number(res.restSec) } : {}),
      ...(res.tempo ? { targetTempo: res.tempo } : {}),
      ...(res.effort ? { targetRirMin: res.effort.rirMin, targetRirMax: res.effort.rirMax } : {}),
      ...(requested.tempo ? { targetTempo: requested.tempo } : {}),
      ...(set.note ? { targetNote: set.note } : {}),
      ...(Array.isArray(set.segments) && set.segments.length ? { targetSegments: JSON.parse(JSON.stringify(set.segments)) } : {}),
      ...(set.structureOptions ? { targetStructureOptions: JSON.parse(JSON.stringify(set.structureOptions)) } : {}),
      ...(set.policy?.policy?.preset ? { targetPolicy: set.policy.policy.preset } : {}),
      ...(resolvedBlock.policy?.policy?.preset ? { policy: { preset: resolvedBlock.policy.policy.preset, source: resolvedBlock.policy.source || 'program', sourceLabel: resolvedBlock.policy.sourceLabel || 'Program policy' } } : {}),
    };
    return row;
  });
}

/** Preserve a logged row while refreshing its planned metadata after a plan edit. */
function mergeCanonicalRowMetadata(existing, planned) {
  const hasWork = existing && (
    isCompletedSet(existing)
    || String(existing.w ?? '').trim() !== ''
    || String(existing.r ?? '').trim() !== ''
    || (existing.sec != null && String(existing.sec).trim() !== '')
    || (existing.dist != null && String(existing.dist).trim() !== '')
    || existing.sides
    || existing.segments
  );
  if (!hasWork) return planned;
  return {
    ...existing,
    setId: existing.setId || planned.setId,
    blockId: existing.blockId || planned.blockId,
    class: existing.class || planned.class,
    progressionRole: existing.progressionRole || planned.progressionRole,
    exerciseId: existing.exerciseId || planned.exerciseId,
    exerciseName: existing.exerciseName || planned.exerciseName,
    ...(existing.targetLoadKg == null && planned.targetLoadKg != null ? { targetLoadKg: planned.targetLoadKg } : {}),
    ...(existing.targetReps == null && planned.targetReps != null ? { targetReps: planned.targetReps } : {}),
    ...(existing.targetRestSec == null && planned.targetRestSec != null ? { targetRestSec: planned.targetRestSec } : {}),
    ...(existing.targetTempo == null && planned.targetTempo != null ? { targetTempo: planned.targetTempo } : {}),
    ...(existing.targetRirMin == null && planned.targetRirMin != null ? { targetRirMin: planned.targetRirMin, targetRirMax: planned.targetRirMax } : {}),
  };
}

/**
 * Reconcile a canonical plan's materialised rows into an existing day array:
 * untouched scaffolding is rebuilt from the plan; user-entered/completed rows
 * are never removed or overwritten.
 */
export function reconcileCanonicalRows(existing, prescribed) {
  if (!Array.isArray(existing) || !existing.length) return Array.isArray(prescribed) ? prescribed.map((row) => JSON.parse(JSON.stringify(row))) : [];
  const planned = Array.isArray(prescribed) ? prescribed : [];
  const hasTouched = existing.some((row) => row && (
    isCompletedSet(row) || String(row.w ?? '').trim() !== '' || String(row.r ?? '').trim() !== ''
    || (row.sec != null && String(row.sec).trim() !== '') || (row.dist != null && String(row.dist).trim() !== '')
    || row.sides || row.segments
  ));
  if (!hasTouched) return planned.map((row) => JSON.parse(JSON.stringify(row)));
  return existing.map((row, index) => {
    const next = planned[index] ? mergeCanonicalRowMetadata(row, planned[index]) : row;
    return next;
  });
}

export function liftTarget(desc, liftName, weekModifier = {}, ctx) {
  const program = withInheritedProgressionModel(ctx?.program);
  if (hasCanonicalPlan(program) && ctx?.dayKey) {
    const canonicalBlock = canonicalBlockForLift(program, ctx?.week, ctx.dayKey, liftName);
    if (canonicalBlock) {
      const resolved = canonicalResolveForLift(program, weekModifier, liftName, ctx, canonicalBlock);
      const canonicalTarget = canonicalTargetFromResolved(resolved?.block);
      if (canonicalTarget) return canonicalTarget;
    }
  }
  // A deload is an instruction for the WEEK. It is applied once, at read time,
  // to prescriptions and inline specs that carry their own set count. The week
  // modifier's own `sets` is ALREADY the planned week volume (a deload authored
  // as 2 sets is the final 2, not 1; markWeekDeload halves it once when stored),
  // so it is never halved a second time. J&T/Shed models own their periodisation.
  const deload = isDeloadModifier(weekModifier);
  const halveForDeload = (sets) => (deload ? Math.max(2, Math.round(Number(sets) / 2)) : Number(sets));
  // Imported plans (e.g. openGym) preserve per-exercise prescriptions without
  // changing the bare-string day.lifts contract used across the app. A
  // week-specific override takes precedence over the plan-wide sidecar.
  const prescribed = getPrescriptionTarget(program, ctx?.week, ctx?.dayKey, liftName);
  if (prescribed && Number(prescribed.sets) > 0) {
    // Derived, never stored (roadmap §22.2).
    const sets = Number(prescribed.sets);
    const effort = normalizeEffortTarget(prescribed);
    /** @type {Record<string, any>} */
    const target = {
      sets: halveForDeload(sets),
      reps: prescribed.reps == null ? '' : String(prescribed.reps),
      weight: Number.isFinite(Number(prescribed.weight)) && Number(prescribed.weight) > 0 ? Number(prescribed.weight) : null,
      restSec: Number.isFinite(Number(prescribed.restSec)) && Number(prescribed.restSec) > 0 ? Number(prescribed.restSec) : null,
      ...(effort ? { targetRirMin: effort.rirMin, targetRirMax: effort.rirMax } : {}),
    };
    // Additive v2 structured prescription fields. Bounded/validated by
    // program-json on import; re-check here so stored custom plans cannot feed
    // malformed values into blank rows or context export.
    if (prescribed.mode === 'time' || prescribed.mode === 'distance') target.mode = prescribed.mode;
    if (prescribed.loadMode && ['weighted', 'bodyweight', 'assisted', 'banded'].includes(prescribed.loadMode)) {
      target.loadMode = prescribed.loadMode;
    }
    for (const [key, lo, hi] of /** @type {Array<[string, number, number]>} */ ([
      ['sec', 1, 86400], ['dist', 1, 100000], ['assistKg', 0, 10000],
    ])) {
      const value = Number(prescribed[key]);
      if (Number.isFinite(value) && value >= lo && value <= hi) target[key] = value;
    }
    if (typeof prescribed.bw === 'boolean') target.bw = prescribed.bw;
    if (['L', 'M', 'H'].includes(prescribed.band)) target.band = prescribed.band;
    if (['each', 'total', 'per-side'].includes(prescribed.basis)) target.basis = prescribed.basis;
    if (prescribed.loadModel && typeof prescribed.loadModel === 'object') {
      const clean = validLoadModelFields(prescribed.loadModel);
      if (Object.keys(clean).length) target.loadModel = clean;
    }
    if (typeof prescribed.groupId === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(prescribed.groupId)) target.groupId = prescribed.groupId;
    // Additive coaching/prescription metadata (bounded by import validation).
    if (typeof prescribed.tempo === 'string' && /^\d-\d-\d$/.test(prescribed.tempo)) target.tempo = prescribed.tempo;
    if (typeof prescribed.notes === 'string' && prescribed.notes.trim()) target.notes = prescribed.notes.trim().slice(0, 240);
    if (Array.isArray(prescribed.alternatives)) {
      const alternatives = prescribed.alternatives.filter((name) => typeof name === 'string' && name.trim()).slice(0, 6);
      if (alternatives.length) target.alternatives = alternatives;
    }
    return target;
  }
  if (isJtShedProgram(program)) {
    const jt = jtLiftTarget(program, ctx.week, ctx.dayKey, liftName, ctx.opts || {});
    if (jt) return { sets: jt.sets, reps: jt.reps };
  }
  // Shed PPLUL gives individual lifts stable performance-based set/rep ranges,
  // which one shared week modifier cannot express. Gated on the program's own
  // progressionModel, so every other program is unaffected, and null-returning
  // for unauthored lifts so an exercise added mid-session falls through.
  if (isShedPplulProgram(program)) {
    const pp = shedPplulLiftTarget(program, ctx.week, ctx.dayKey, liftName);
    if (pp) return { sets: pp.sets, reps: pp.reps };
  }
  const parsed = parseTargetFromDescription(desc, liftName);
  if (parsed.matched) return { sets: halveForDeload(parsed.sets), reps: parsed.reps };
  // The week modifier is the planned final volume; only prescribed/inline
  // targets are transformed by the deload rule above.
  return { sets: Number(weekModifier.sets) || 4, reps: weekModifier.reps || 5 };
}

export function prescribeSetsForLift(wk, dayKey, liftName, desc, weekModifier, ctx) {
  const canonicalProgram = withInheritedProgressionModel(ctx?.program);
  if (hasCanonicalPlan(canonicalProgram) && dayKey) {
    const canonicalBlock = canonicalBlockForLift(canonicalProgram, wk, dayKey, liftName);
    if (canonicalBlock) {
      const resolved = canonicalResolveForLift(canonicalProgram, weekModifier, liftName, { ...(ctx || {}), week: wk, dayKey }, canonicalBlock);
      const resolvedBlock = resolved?.block || null;
      if (resolvedBlock) {
        const target = canonicalTargetFromResolved(resolvedBlock);
        const rows = canonicalMaterializeRows(resolvedBlock, target);
        return rows;
      }
    }
  }
  // Materialise exactly the program's prescribed number of sets. Weight and reps
  // are left blank so the cockpit can show the latest dated performance as an editable
  // light-grey ghost; the set/rep target lives on the card label. The diagnostic
  // engine advises (stall/fatigue notes) but never silently removes sets.
  const target = liftTarget(desc, liftName, weekModifier, ctx);
  const setsCount = target.sets;
  const roleStamps = jtRoleStampsForCtx(ctx, liftName);
  const sets = [];
  for (let i = 0; i < setsCount; i++) {
    sets.push(_blankPrescribedSet(roleStamps && roleStamps[i], target));
  }
  return sets;
}

/**
 * The per-set role/prescription stamps for a J&T context (null for every other
 * program, so their scaffolding is byte-identical plain `{w,r,c}`).
 * @returns {Array<any>|null}
 */
export function jtRoleStampsForCtx(ctx, liftName) {
  if (!isJtShedProgram(ctx?.program)) return null;
  const stamps = jtStoredRolesFor(ctx.program, ctx.week, ctx.dayKey, liftName, ctx.opts || {});
  return Array.isArray(stamps) && stamps.length ? stamps : null;
}

/** A blank prescribed set row, optionally carrying a J&T role stamp (metadata,
 *  not user input — the draft/warmup predicates ignore these fields) and any
 *  structured v2 set-shape/load-convention identity from the prescription. */
function _blankPrescribedSet(stamp, target = null) {
  const set = { w: '', r: '', c: false };
  if (stamp && stamp.role) {
    set.role = stamp.role;
    if (stamp.roleReps != null) set.roleReps = stamp.roleReps;
    if (stamp.boPct != null) set.boPct = stamp.boPct;
    if (stamp.boSrc != null) set.boSrc = stamp.boSrc;
  }
  if (target) {
    if (target.mode === 'time' || target.mode === 'distance') set.mode = target.mode;
    if (target.loadMode) set.loadMode = target.loadMode;
    if (target.bw === true) set.bw = true;
    if (target.band) set.band = target.band;
    if (target.assistKg != null) set.assistKg = String(target.assistKg);
    if (target.basis) set.basis = target.basis;
    if (target.loadModel && typeof target.loadModel === 'object' && Object.keys(target.loadModel).length) {
      set.loadModel = { ...target.loadModel };
    }
  }
  return set;
}

/**
 * Reconcile an already-materialised set array after prescription parsing gets
 * more accurate. Untouched scaffolding may be resized exactly; any user-edited
 * or completed row is never removed, and missing prescribed rows are appended.
 */
export function reconcilePrescribedSets(existing, desiredCount, roleStamps = null) {
  const count = Math.max(0, Math.floor(Number(desiredCount) || 0));
  // A blank scaffold row for the i-th prescribed set, carrying its J&T role stamp
  // when one is available so a re-materialised or padded row keeps its role.
  const blankAt = (i) => _blankPrescribedSet(Array.isArray(roleStamps) ? roleStamps[i] : null);
  if (!Array.isArray(existing)) return Array.from({ length: count }, (_, i) => blankAt(i));

  const hasUserData = existing.some((set) => set && (
    isCompletedSet(set) || hasPerformedIndependentSide(set)
    || (set.sides && typeof set.sides === 'object' && !Array.isArray(set.sides) && Object.keys(set.sides).length > 0)
    || set.sideLogging === 'independent'
    || (set.loadModel && typeof set.loadModel === 'object' && set.loadModel.sideLogging === 'independent')
    || String(set.w ?? '').trim() || String(set.r ?? '').trim() ||
    set.type || set.rpe != null || set.rir != null || set.bw || set.band || set.loadMode ||
    (set.assistKg != null && String(set.assistKg).trim() !== '') || set.tempo ||
    set.failure === true || set.basis === 'each' || set.basis === 'total' ||
    set.restSec != null || String(set.note || '').trim() !== ''
  ));
  // A fresh (untouched) scaffold may be rebuilt exactly — re-stamp roles by index.
  // No warm-ups can exist here (a warm-up sets `type`, which trips hasUserData),
  // so index == prescription order and the stamp lands on the right row.
  if (!hasUserData) return Array.from({ length: count }, (_, i) => blankAt(i));
  if (existing.length >= count) return existing;
  // Pad missing prescribed rows at the end. Their prescription index is the count
  // of non-warm-up rows already present, so a padded back-off/plus row still gets
  // the correct stamp even when the athlete has inserted a warm-up.
  let working = existing.filter((s) => !(s && s.type === 'W')).length;
  const padded = Array.from({ length: count - existing.length }, () => blankAt(working++));
  return [...existing, ...padded];
}

// ==========================================
// ESTIMATED 1RM CALCULATOR
// ==========================================
export function computeEstimated1RMs() {
  const result = { currentSq: 0, currentBp: 0, currentDl: 0, globalMaxSq: 0, globalMaxBp: 0, globalMaxDl: 0 };
  
  if (!_getState) {
    devWarn('computeEstimated1RMs called before initEngine() — returning zeroed 1RMs.');
    return result;
  }
  
  const appState = _getState();
  
  if (!appState || !appState.weeks) return result;
  
  const wk = appState.currentWeek || "1";
  
  for (let wKey in appState.weeks) {
    const weekObj = appState.weeks[wKey];
    if (!weekObj || !weekObj.lifts) continue;
    
    for (let dKey in weekObj.lifts) {
      const dayLifts = weekObj.lifts[dKey];
      if (!dayLifts) continue;
      
      for (let lKey in dayLifts) {
        const setsArr = dayLifts[lKey];
        if (!Array.isArray(setsArr)) continue;

        const exerciseId = canonicalExerciseId(lKey);

        setsArr.forEach(s => {
          if (isCompletedSet(s) && !isWarmupSet(s)) {
            const e1rm = estimatedE1rmForSet(lKey, s);

            if (wKey === wk) {
              if (exerciseId === 'back_squat' && e1rm > result.currentSq) result.currentSq = e1rm;
              if (exerciseId === 'barbell_bench_press' && e1rm > result.currentBp) result.currentBp = e1rm;
              if (exerciseId === 'conventional_deadlift' && e1rm > result.currentDl) result.currentDl = e1rm;
            }
            if (exerciseId === 'back_squat' && e1rm > result.globalMaxSq) result.globalMaxSq = e1rm;
            if (exerciseId === 'barbell_bench_press' && e1rm > result.globalMaxBp) result.globalMaxBp = e1rm;
            if (exerciseId === 'conventional_deadlift' && e1rm > result.globalMaxDl) result.globalMaxDl = e1rm;
          }
        });
      }
    }
  }
  return result;
}

// ==========================================
// PER-EXERCISE PR (ESTIMATED 1RM) AGGREGATION
//
// `allTimeMax` is DERIVED from the logged sets on every call, not accumulated.
//
// It used to only ever RAISE, which was described as deliberate ("a PR is not
// lost if the set that produced it is later deleted") but made the field
// permanently wrong the first time anyone mistyped a load. Logging 500 instead
// of 50 and immediately correcting it left the baseline pinned at 583 kg
// forever — and because this field is persisted to localStorage AND synced as
// part of the state blob, the bad number followed the athlete to every device.
// The cockpit's PR gate reads it, so no genuine PR for that lift could ever fire
// again. Deleting the workout did not help either.
//
// LEGACY FLOOR. Rebuilding from stored sets would discard a pre-existing max
// whose source sets are not in `state.weeks` at all — real history for anyone
// whose early sessions predate reliable set storage. Any such unbacked value is
// snapshotted ONCE into `legacyMax` and preserved. It is kept separate so it can
// never be mistaken for a derived figure, and unlike the old behaviour it is
// never raised by subsequent logging.
// ==========================================
export function computeExercisePRs(state, stats = {}) {
  /** @type {Record<string, {allTimeMax:number, currentEstimatedMax:number}>} */
  const derived = {};

  for (let wKey in state.weeks) {
    const weekObj = state.weeks[wKey];
    if (!weekObj || !weekObj.lifts) continue;

    for (let dKey in weekObj.lifts) {
      const dayLifts = weekObj.lifts[dKey];
      if (!dayLifts) continue;

      for (let lift in dayLifts) {
        const statKey = canonicalExerciseId(lift) || lift;
        const setsArr = dayLifts[lift];
        if (!Array.isArray(setsArr)) continue;

        let maxEstimated1RM = 0;
        setsArr.forEach(set => {
          if (isCompletedSet(set) && set.w && set.r && !isWarmupSet(set)) {
            const e1RM = estimatedE1rmForSet(lift, set);
            if (e1RM > maxEstimated1RM) maxEstimated1RM = e1RM;
          }
        });
        if (maxEstimated1RM <= 0) continue;

        if (!derived[statKey]) derived[statKey] = { allTimeMax: 0, currentEstimatedMax: 0 };
        if (maxEstimated1RM > derived[statKey].allTimeMax) {
          derived[statKey].allTimeMax = maxEstimated1RM;
        }
        if (wKey === state.currentWeek && maxEstimated1RM > derived[statKey].currentEstimatedMax) {
          derived[statKey].currentEstimatedMax = maxEstimated1RM;
        }
      }
    }
  }

  // Rewrite in place: the caller passes `state.exerciseStats` and relies on the
  // same object identity, and a stale key left behind would keep answering PR
  // lookups for an exercise whose every set has been deleted.
  //
  // `derived: true` marks a stat this function has already rebuilt. The legacy
  // rescue MUST be gated on it. Inferring legacy from "the old value exceeds the
  // new one" cannot distinguish genuine pre-migration history from a value this
  // code derived moments ago whose set has since been deleted or corrected —
  // which would launder every mistyped load straight back into a permanent
  // floor and reinstate the exact defect being fixed here.
  for (const key of Object.keys(stats)) {
    const previous = Number(stats[key]?.allTimeMax) || 0;
    const nowDerived = derived[key]?.allTimeMax || 0;
    const legacy = stats[key]?.derived === true
      ? Number(stats[key]?.legacyMax) || 0            // already migrated — frozen
      : Math.max(0, previous > nowDerived ? previous : 0); // one-time rescue

    if (!derived[key] && legacy <= 0) { delete stats[key]; continue; }
    stats[key] = {
      allTimeMax: nowDerived,
      currentEstimatedMax: derived[key]?.currentEstimatedMax || 0,
      derived: true,
      ...(legacy > 0 ? { legacyMax: legacy } : {}),
    };
  }
  for (const [key, value] of Object.entries(derived)) {
    if (!stats[key]) stats[key] = { ...value, derived: true };
  }
  return stats;
}

// ==========================================
// METRICS RE-EXPORTS (backwards-compatible)
// ==========================================
export {
  weeklyTonnageSeries, weeklyE1rmByLift, allLiftsStats,
  big3Progression, big3Maxes, weeklyVolumeByMuscle,
} from './metrics/metrics-strength.js';

export {
  weeklyDistanceSeries, weeklyElevationSeries, weeklyPaceSeries,
  weeklyHrSeries, weeklyHrZonesSeries, weeklyCadenceSeries, weeklyTrainingEffectSeries,
} from './metrics/metrics-running.js';
