// @ts-check
// =============================================================================
// ADAPTIVE PROGRESSION — unified resistance-training recommendation evaluator.
//
// Builds on the existing owners rather than replacing them:
//   • readSetEffort() validates recorded RIR/RPE/failure facts (invalid values
//     and contradictory pairs are neutral, unrated is never zero RIR);
//   • set facts decide reps, duration or distance and the loading model;
//   • metric weight-unit owners convert canonical kg ↔ display units;
//   • TI1 remains the strict evidence gate for authored barbell work, and
//     specialised J&T/Shed models keep their own progression routes.
//
// This module provides the broader, explainable, read-only policy for
// non-barbell/custom work: weighted dumbbell/cable/machine/added-resistance,
// bodyweight, assisted (reduce assistance), banded, fixed/range reps, holds and
// carries. Output is advisory only: it never mutates state, completes sets or
// edits a plan. Missing, invalid or conflicting ratings are neutral evidence,
// never failure and never zero RIR.
// =============================================================================
import { isCompletedSet, isWarmupSet, setModeOf } from '../set-utils.js';
import { isFailedSet } from './effort.js';
import { displayWeightString, fromCanonicalWeight, toCanonicalWeight } from '../metrics/weight-unit.js';
import { canonicalExerciseId, resolveExercise } from '../exercises/catalog.js';
import { daysBetween, localDayKey } from '../dates.js';
import { validCalculationSnapshot } from './set-conventions.js';
import { readSetupId } from './setup-id.js';

export const ADAPTIVE_STRATEGIES = Object.freeze(['double', 'linear', 'rep-first', 'autoregulated']);
export const TRAINING_GOALS = Object.freeze(['strength', 'hypertrophy', 'endurance']);
// Inactivity is a graduated heuristic, not a proven threshold: normal work
// resumes within two weeks (including athletes who alternate setups weekly),
// 15–41 days becomes a conservative ease-back hold, and a longer break asks
// the athlete to choose a starting load. Treating the old 21→22-day switch as
// a cliff made adjacent days give unrelated advice.
export const PROGRESSION_RETURN = Object.freeze({
  EASE_START_DAYS: 15,
  RESTART_AFTER_DAYS: 41,
});

/**
 * @param {unknown} ageDays
 * @returns {'normal'|'ease-back'|'restart'}
 */
export function progressionReturnStage(ageDays) {
  const age = Number(ageDays);
  if (!Number.isFinite(age) || age < PROGRESSION_RETURN.EASE_START_DAYS) return 'normal';
  if (age <= PROGRESSION_RETURN.RESTART_AFTER_DAYS) return 'ease-back';
  return 'restart';
}
// Equipment-step proportionality guidance. ACSM's 2009 progression position
// stand recommends a 2–10% load increase once a rep target is achieved, with
// lower-end increments for small-muscle moves and higher-end increments for
// large compounds (NASM similarly describes roughly 2–5% upper/small and
// 5–10% lower/large). Those are guidance bands, not physics: an owned ladder
// can only offer the next rung it has. We therefore treat the LOW end as the
// normal single-session recommendation for isolation/small-muscle work and the
// HIGH end for compounds, and only allow a step in the bounded band above that
// reference when this session shows surplus capacity (extra reps beyond the
// target or easier-than-prescribed effort). Beyond the twice-reference safety
// bound no single session auto-recommends the jump — the athlete gets a
// transparent hold/consolidation explanation instead.
export const EQUIPMENT_STEP_POLICY = Object.freeze({
  referencePct: Object.freeze({ compound: 10, isolation: 5 }),
  maxPct: Object.freeze({ compound: 20, isolation: 10 }),
});

/** Resolve the exercise class used for equipment-step guidance. Unknown/custom
 * exercises take the conservative isolation/small-muscle band. @param {string} exerciseName */
export function equipmentExerciseClass(exerciseName) {
  const exercise = resolveExercise(String(exerciseName || ''));
  return exercise?.compound === true ? 'compound' : 'isolation';
}

/**
 * Evaluate one owned-ladder rung relative to the current display load.
 * `strongEvidence` means the session showed capacity beyond merely meeting the
 * target (extra reps above the target or effort rated easier than prescribed).
 * @param {{ currentDisplay?: number, nextDisplay?: number, exerciseName?: string, strongEvidence?: boolean }} [input]
 */
export function assessEquipmentLoadStep(input = {}) {
  const currentDisplay = round2(num(input.currentDisplay));
  const nextDisplay = round2(num(input.nextDisplay));
  if (!(currentDisplay > 0) || !(nextDisplay > currentDisplay)) return null;
  const exerciseClass = equipmentExerciseClass(input.exerciseName || '');
  const referencePct = EQUIPMENT_STEP_POLICY.referencePct[exerciseClass];
  const maxPct = EQUIPMENT_STEP_POLICY.maxPct[exerciseClass];
  const relativeRaw = ((nextDisplay - currentDisplay) / currentDisplay) * 100;
  const relativePct = Math.round(relativeRaw * 10) / 10;
  const aboveReference = relativeRaw > referencePct + 1e-9;
  const aboveMax = relativeRaw > maxPct + 1e-9;
  const strongEvidence = input.strongEvidence === true;
  const allowed = !aboveMax && (!aboveReference || strongEvidence);
  return {
    allowed,
    currentDisplay,
    nextDisplay,
    deltaDisplay: round2(nextDisplay - currentDisplay),
    relativePct,
    exerciseClass,
    referencePct,
    maxPct,
    aboveReference,
    aboveMax,
    strongEvidence,
  };
}

/**
 * Plain-language alternative when an owned ladder's next rung is too large for
 * this exercise/session. Holding/consolidating is advisory; the athlete can
 * still choose a heavier load manually or add a smaller owned step.
 * @param {any} assessment
 * @param {{ unit?: string, shape?: string, targetLow?: number, targetHigh?: number }} [context]
 */
export function equipmentStepHoldReason(assessment, context = {}) {
  if (!assessment) return '';
  const unit = context.unit === 'lbs' ? 'lbs' : 'kg';
  const shape = context.shape === 'time' || context.shape === 'distance' ? context.shape : 'reps';
  const low = num(context.targetLow);
  const high = num(context.targetHigh);
  const rangeText = shape === 'time'
    ? `${formatNumber(high ?? low ?? 0)} sec`
    : shape === 'distance'
      ? `${formatNumber(high ?? low ?? 0)} m`
      : (low != null && high != null && low < high
        ? `${formatNumber(low)}–${formatNumber(high)} reps`
        : `${formatNumber(high ?? low ?? 0)} ${(high ?? low) === 1 ? 'rep' : 'reps'}`);
  const current = formatNumber(assessment.currentDisplay);
  const next = formatNumber(assessment.nextDisplay);
  const delta = formatNumber(assessment.deltaDisplay);
  const classLabel = assessment.exerciseClass === 'compound' ? 'compound lift' : 'isolation exercise';
  const bandText = assessment.aboveMax
    ? `too large a single-session jump for this ${classLabel}`
    : `above the usual ${formatNumber(assessment.referencePct)}% guide for this ${classLabel}`;
  return `Next ${next} ${unit} is +${delta} ${unit} (${formatNumber(assessment.relativePct)}%) above ${current} ${unit} — ${bandText}. Keep ${current} ${unit} and repeat ${rangeText}, or add a smaller step if you have one.`;
}
// Internal recommendation outcomes (not tap intents).
const OUTCOME = Object.freeze({
  REDUCE_ASSISTANCE: 'reduce-assistance',
  REDUCE_LOAD: 'reduce-load',
  REVIEW_VOLUME: 'review-volume',
  CONSIDER_RECOVERY: 'consider-recovery',
  PLANNED_DELOAD: 'planned-deload',
  EQUIPMENT_STEP: 'equipment-step',
});
const WORK_LOAD_MODES = Object.freeze(['weighted', 'bodyweight', 'assisted', 'banded']);
const BASIS_VALUES = Object.freeze(['total', 'each', 'per-side']);
const CALC_CONVENTION_FIELDS = Object.freeze([
  'loadClass', 'laterality', 'sideStructure', 'implementsMovedPerRep', 'weightEntry',
  'repEntry', 'sideUnit', 'e1rmPolicy', 'sideLogging', 'side',
]);
const EFFORT_MIN_RIR = 0;
const EFFORT_MAX_RIR = 4;
const EFFORT_MIN_RPE = 6;
const EFFORT_MAX_RPE = 10;
export const RECOVERY_COACHING_NOTE = 'Readiness, sleep and training load are separate signals. This is coaching guidance, not a medical diagnosis.';
const RECOVERY_NOTE = RECOVERY_COACHING_NOTE;
const MISS_MIN_SPAN_DAYS = 14;
const MISS_MAX_SPAN_DAYS = 56;
const BAND_TIERS = Object.freeze({ L: 0, M: 1, H: 2 });
const BAND_ORDER = Object.freeze(['L', 'M', 'H']);
const BAND_LABELS = Object.freeze({ L: 'light', M: 'medium', H: 'heavy' });
const UNCOMPARABLE = 'uncomparable';

/** @param {unknown} value @returns {number|null} */
function num(value) {
  if (value == null || Array.isArray(value) || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value === 'symbol' || typeof value === 'function') return null;
  try {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** @param {unknown} value */
function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

/** @param {any} value */
function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value */
function formatNumber(value) {
  const n = round2(value);
  return String(Object.is(n, -0) ? 0 : n);
}

/** @param {unknown} value */
function pick(value, fallback) {
  const text = String(value ?? '').trim().toLowerCase();
  return value != null && String(value).trim() !== '' ? text : fallback;
}

/**
 * Normalize the strategy id. Unknown values keep the product's conservative
 * Double default; callers that need precedence use resolveProgressionStrategy
 * in js/programs/progression-style.js before calling the evaluator.
 * @param {unknown} value
 */
export function normalizeAdaptiveStrategy(value) {
  const id = pick(value, 'double');
  return ADAPTIVE_STRATEGIES.includes(id) ? id : 'double';
}

/** @param {unknown} value */
export function normalizeTrainingGoal(value) {
  const id = pick(value, 'strength');
  if (id === 'build_muscle' || id === 'hypertrophy' || id === 'bulk') return 'hypertrophy';
  if (id === 'endurance' || id === 'running') return 'endurance';
  return 'strength';
}

/** @param {unknown} value */
export function trainingGoalLabel(value) {
  return { strength: 'Strength', hypertrophy: 'Hypertrophy', endurance: 'Endurance' }[normalizeTrainingGoal(value)];
}

/**
 * Read an optional prescribed effort target from a plan prescription.
 * Canonical RIR fields or RPE-only fields are accepted; both normalize to an
 * inclusive RIR range (RIR = 10 − RPE). Invalid, reversed or contradictory
 * inputs return null so imported data can never manufacture a target.
 *
 * @param {any} source
 * @returns {{ rirMin:number, rirMax:number, rpeMin:number, rpeMax:number } | null}
 */
export function normalizeEffortTarget(source) {
  if (!isRecord(source)) return null;
  /** @param {any} value */
  const blank = (value) => value == null || (typeof value === 'string' && value.trim() === '');
  /** @param {string} key */
  const own = (key) => Object.prototype.hasOwnProperty.call(source, key);
  /** @param {string} key @returns {any} */
  const raw = (key) => source[key];

  /** @param {string} minKey @param {string} maxKey */
  const readPair = (minKey, maxKey) => {
    const minPresent = own(minKey) && !blank(raw(minKey));
    const maxPresent = own(maxKey) && !blank(raw(maxKey));
    if (!minPresent && !maxPresent) return null;
    const minValue = num(raw(minPresent ? minKey : maxKey));
    const maxValue = num(raw(maxPresent ? maxKey : minKey));
    if (minValue == null || maxValue == null) return { invalid: true };
    return { min: minValue, max: maxValue };
  };
  /** @param {any} pair @param {number} minBound @param {number} maxBound */
  const validPair = (pair, minBound, maxBound) => (
    pair && pair.invalid !== true && typeof pair.min === 'number' && typeof pair.max === 'number'
    && pair.min >= minBound && pair.min <= maxBound
    && pair.max >= minBound && pair.max <= maxBound && pair.min <= pair.max
  );

  const hasCanonicalRir = own('rirMin') || own('rirMax');
  const hasTargetRir = own('targetRirMin') || own('targetRirMax');
  const hasTargetRpe = own('targetRpeMin') || own('targetRpeMax');
  if (!hasCanonicalRir && !hasTargetRir && !hasTargetRpe) return null;

  let rirPair = null;
  if (hasCanonicalRir) {
    const canonical = readPair('rirMin', 'rirMax');
    if (canonical && 'invalid' in canonical) return null;
    if (canonical) {
      if (!validPair(canonical, EFFORT_MIN_RIR, EFFORT_MAX_RIR)) return null;
      rirPair = canonical;
    }
  }
  if (hasTargetRir) {
    const target = readPair('targetRirMin', 'targetRirMax');
    if (target && 'invalid' in target) return null;
    if (target) {
      if (!validPair(target, EFFORT_MIN_RIR, EFFORT_MAX_RIR)) return null;
      if (rirPair && (Math.abs(rirPair.min - target.min) > 0.01 || Math.abs(rirPair.max - target.max) > 0.01)) return null;
      rirPair = target;
    }
  }

  let rpePair = null;
  if (hasTargetRpe) {
    const target = readPair('targetRpeMin', 'targetRpeMax');
    if (target && 'invalid' in target) return null;
    if (target) {
      if (!validPair(target, EFFORT_MIN_RPE, EFFORT_MAX_RPE)) return null;
      rpePair = target;
    }
  }

  let rirMin;
  let rirMax;
  if (rirPair) {
    rirMin = rirPair.min;
    rirMax = rirPair.max;
    if (rpePair) {
      const fromRpeMin = 10 - rpePair.max;
      const fromRpeMax = 10 - rpePair.min;
      if (Math.abs(rirMin - fromRpeMin) > 0.01 || Math.abs(rirMax - fromRpeMax) > 0.01) return null;
    }
  } else if (rpePair) {
    rirMin = 10 - rpePair.max;
    rirMax = 10 - rpePair.min;
  } else {
    return null;
  }
  rirMin = round2(rirMin);
  rirMax = round2(rirMax);
  if (rirMin < EFFORT_MIN_RIR || rirMax > EFFORT_MAX_RIR || rirMin > rirMax) return null;
  return {
    rirMin,
    rirMax,
    rpeMin: round2(10 - rirMax),
    rpeMax: round2(10 - rirMin),
  };
}

/**
 * Human-facing target range. Preserves RIR/RPE equivalence explicitly.
 * @param {any} source
 */
export function formatEffortTarget(source) {
  const target = normalizeEffortTarget(source);
  if (!target) return '';
  const fmt = (value) => String(round2(value));
  const rir = target.rirMin === target.rirMax
    ? `${fmt(target.rirMin)} RIR`
    : `${fmt(target.rirMin)}–${fmt(target.rirMax)} RIR`;
  const rpe = target.rpeMin === target.rpeMax
    ? `${fmt(target.rpeMin)} RPE`
    : `${fmt(target.rpeMin)}–${fmt(target.rpeMax)} RPE`;
  return `${rir} · ${rpe}`;
}

/**
 * Parse the numeric rep target. Fixed integers and increasing ranges only;
 * free text ("max reps", "each side") is intentionally unsupported here and
 * returns null rather than inventing a number.
 * @param {unknown} value
 * @returns {{ low:number, high:number } | null}
 */
export function parseRepTargetRange(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? { low: value, high: value } : null;
  }
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return n > 0 ? { low: n, high: n } : null;
  }
  const range = raw.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  if (!range) return null;
  const low = Number(range[1]);
  const high = Number(range[2]);
  return low > 0 && high > low ? { low, high } : null;
}

/** @param {any} target */
function parseDurationTarget(target) {
  const direct = num(target?.sec);
  if (direct != null && direct > 0) return direct;
  const text = String(target?.reps ?? '').trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text) > 0 ? Number(text) : null;
  const match = text.match(/^(\d+(?::\d{1,2}){1,2}|\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds)?$/i);
  if (!match) return null;
  const parts = match[1].split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return parts[0];
}

/** @param {any} target */
function parseDistanceTarget(target) {
  const direct = num(target?.dist);
  if (direct != null && direct > 0) return direct;
  const text = String(target?.reps ?? '').trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text) > 0 ? Number(text) : null;
  const metres = text.match(/^(\d+(?:\.\d+)?)\s*m(?:etres?|eters?)?$/i);
  return metres && Number(metres[1]) > 0 ? Number(metres[1]) : null;
}

/**
 * Resolve the exercise shape from the plan target/sets without guessing from
 * the exercise name (catalogue metadata already fed the field plan).
 */
export function resolveTargetShape(target = {}, sets = []) {
  const mode = String(target?.mode || '').toLowerCase();
  if (mode === 'time' || mode === 'distance' || mode === 'reps') return mode;
  if (num(target?.sec) > 0) return 'time';
  if (num(target?.dist) > 0) return 'distance';
  const shapes = new Set((Array.isArray(sets) ? sets : [])
    .filter((set) => set && typeof set === 'object' && !isWarmupSet(set))
    .map((set) => setModeOf(set)));
  if (shapes.size === 1) {
    const only = [...shapes][0];
    if (only === 'time' || only === 'distance') return only;
  }
  return 'reps';
}

/**
 * Resolve a row's load mode with explicit set facts first. Callers may pass
 * engine-resolved per-set modes; this fallback only reads flags already stored.
 */
export function resolveAdaptiveLoadMode(sets = [], fallback = null) {
  for (const set of Array.isArray(sets) ? sets : []) {
    if (!set || typeof set !== 'object') continue;
    const resolved = detectSetLoadMode(set, fallback);
    if (resolved.mode) return resolved.mode;
  }
  return String(fallback || 'weighted');
}

/** @param {any} set @param {unknown} fallback @returns {{ mode?:string, error?:boolean }} */
function detectSetLoadMode(set, fallback) {
  const calcMode = set?.calcVersion === 2 && isRecord(set?.calc)
    && WORK_LOAD_MODES.includes(String(set.calc.loadMode))
    ? String(set.calc.loadMode) : null;
  const rawExplicit = set?.loadMode;
  let explicit = null;
  if (rawExplicit != null && rawExplicit !== '') {
    if (!WORK_LOAD_MODES.includes(String(rawExplicit))) return { error: true };
    explicit = String(rawExplicit);
  }
  if (set?.calcVersion === 2 && isRecord(set?.calc) && !calcMode) return { error: true };
  if (calcMode && explicit && calcMode !== explicit) return { error: true };
  if (calcMode || explicit) return { mode: calcMode || explicit };
  if (set?.bw === true || set?.bw === 'true') return { mode: 'bodyweight' };
  if (set?.assistKg != null && set.assistKg !== '') {
    return { mode: fallback === 'assisted' || fallback === 'banded' ? String(fallback) : 'assisted' };
  }
  if (set?.band) {
    if (fallback && WORK_LOAD_MODES.includes(String(fallback))) return { mode: String(fallback) };
    return { mode: 'banded' };
  }
  if (fallback != null && fallback !== '') {
    return WORK_LOAD_MODES.includes(String(fallback)) ? { mode: String(fallback) } : { error: true };
  }
  return { mode: 'weighted' };
}

/**
 * Strict read of one recorded set's effort. The UI scale is RIR 0–4 (4 means
 * 4+) / RPE 6–10. Invalid values, contradictory RIR/RPE pairs and a failure
 * flag that contradicts an explicit RIR above 1 are neutral: they contribute
 * neither a rating nor a failure. An unrated failure is a real failure flag but
 * never becomes a rated zero-RIR reading.
 *
 * @param {any} set
 * @returns {{ rated:boolean, rir:number|null, rpe:number|null, failure:boolean, invalid:boolean, conflict:boolean }}
 */
export function readSetEffort(set) {
  const source = isRecord(set) ? set : {};
  const failedFlag = isFailedSet(source);
  /** @param {string} key */
  const hasValue = (key) => Object.prototype.hasOwnProperty.call(source, key)
    && source[key] != null
    && !(typeof source[key] === 'string' && source[key].trim() === '');
  const hasRir = hasValue('rir');
  const hasRpe = hasValue('rpe');
  let invalid = false;
  let rirDirect = null;
  let rpeDirect = null;
  if (hasRir) {
    const n = num(source.rir);
    if (n == null || n < 0 || n > 4) invalid = true;
    else rirDirect = n;
  }
  if (hasRpe) {
    const n = num(source.rpe);
    if (n == null || n < 6 || n > 10) invalid = true;
    else rpeDirect = n;
  }
  if (invalid) {
    return { rated: false, rir: null, rpe: null, failure: failedFlag, invalid: true, conflict: false };
  }
  if (rirDirect != null && rpeDirect != null) {
    const expectedRpe = round2(10 - rirDirect);
    if (Math.abs(rpeDirect - expectedRpe) > 0.5) {
      return { rated: false, rir: null, rpe: null, failure: false, invalid: false, conflict: true };
    }
  }
  if (rirDirect == null && rpeDirect == null) {
    return { rated: false, rir: null, rpe: null, failure: failedFlag, invalid: false, conflict: false };
  }
  const rir = round2(rirDirect != null ? rirDirect : 10 - /** @type {number} */ (rpeDirect));
  const rpe = round2(10 - rir);
  if (failedFlag && rir > 1) {
    return { rated: false, rir: null, rpe: null, failure: false, invalid: false, conflict: true };
  }
  return { rated: true, rir, rpe, failure: failedFlag, invalid: false, conflict: false };
}

/**
 * Read recorded effort against an optional prescribed range.
 * Missing, invalid and contradictory ratings are neutral. Status harder/mixed
 * requires either a valid failure flag or enough valid ratings to cover at
 * least half of the working sets.
 *
 * @param {any[]} sets
 * @param {any} [targetEffort]
 */
export function evaluateEffortTarget(sets = [], targetEffort = null) {
  const working = (Array.isArray(sets) ? sets : []).filter((set) => set && typeof set === 'object' && !isWarmupSet(set));
  const ratings = [];
  let failures = 0;
  let invalidCount = 0;
  let conflictCount = 0;
  for (const set of working) {
    const reading = readSetEffort(set);
    if (reading.invalid) invalidCount += 1;
    if (reading.conflict) conflictCount += 1;
    if (reading.failure) failures += 1;
    if (reading.rated && reading.rir != null) ratings.push(reading.rir);
  }
  const ratedCount = ratings.length;
  const lowRir = ratings.filter((rir) => rir <= 1).length;
  const avgRir = ratedCount ? round2(ratings.reduce((a, b) => a + b, 0) / ratedCount) : null;
  const minRir = ratedCount ? Math.min(...ratings) : null;
  const maxRir = ratedCount ? Math.max(...ratings) : null;
  const target = normalizeEffortTarget(targetEffort);
  const ratedHalf = ratedCount >= Math.ceil(Math.max(1, working.length) / 2);
  // One rating in a two-set session is "half" arithmetically but not enough to
  // make a load-up/hold decision. Require at least two valid ratings (or one
  // when there is only one working set) AND half coverage; a failure flag is
  // still direct evidence on its own.
  const ratedEnough = ratedCount >= Math.min(2, Math.max(1, working.length)) && ratedHalf;
  let status = 'unrated';
  if (failures > 0) status = 'harder';
  else if (ratedCount > 0) {
    if (target) {
      if (!ratedEnough) {
        status = 'neutral';
      } else {
        const harder = ratings.some((rir) => rir < target.rirMin - 0.25);
        const easier = ratings.some((rir) => rir > target.rirMax + 0.25);
        status = harder && easier ? 'mixed' : harder ? 'harder' : easier ? 'easier' : 'in-range';
      }
    } else {
      const hardEnough = lowRir >= 2 && lowRir >= Math.ceil(ratedCount / 2);
      if (ratedEnough && hardEnough) status = 'harder';
      else if (ratedEnough && avgRir != null && avgRir >= 3) status = 'easier';
      else status = 'neutral';
    }
  }
  return {
    ratedCount,
    workingCount: working.length,
    lowRir,
    avgRir,
    minRir,
    maxRir,
    failures,
    invalidCount,
    conflictCount,
    target,
    status,
    ratedHalf,
    ratedEnough,
    partial: ratedCount > 0 && !ratedEnough,
  };
}

function effortSummary(effort, targetEffort) {
  if (effort.status === 'unrated') return 'Effort was not rated, so this uses completed work only.';
  const target = targetEffort ? formatEffortTarget({
    targetRirMin: targetEffort.rirMin, targetRirMax: targetEffort.rirMax,
  }) : '';
  if (effort.partial && effort.failures === 0) {
    return `Only ${effort.ratedCount} of ${effort.workingCount} sets were rated, so this uses completed work only.`;
  }
  if (effort.failures > 0) return 'A set was marked as failure.';
  if (target && effort.status === 'harder') {
    return `Prescribed ${target}, but recorded effort was harder (${effort.avgRir} RIR average).`;
  }
  if (target && effort.status === 'easier') {
    return `Prescribed ${target}, and recorded effort was easier (${effort.avgRir} RIR average).`;
  }
  if (target && effort.status === 'in-range') return `Recorded effort stayed within the prescribed ${target}.`;
  if (target && effort.status === 'mixed') return `Recorded effort crossed the prescribed ${target}.`;
  if (effort.status === 'harder') return `${effort.lowRir} rated sets were at 1 RIR or fewer.`;
  if (effort.status === 'easier') return `Recorded effort averaged ${effort.avgRir} RIR.`;
  return 'Recorded effort was moderate.';
}

/** @param {any} ladder @returns {number[]} */
function normalizeLadder(ladder) {
  if (!Array.isArray(ladder)) return [];
  return [...new Set(ladder.map(Number).filter((n) => Number.isFinite(n) && n > 0))]
    .sort((a, b) => a - b);
}

/**
 * Next equipment-feasible load above the current display weight.
 *
 * An owned ladder defines the weights that actually exist at this setup, so
 * its next rung is authoritative even when a global 2.5 kg default is smaller
 * than the rack's real spacing (for example 5 kg dumbbells). Without a ladder,
 * one configured step is added. This replaces the old rule that blocked a
 * configured ladder whenever its rung gap exceeded the global default and
 * left athletes "holding" forever on normal equipment.
 * @param {number} currentDisplay
 * @param {number} stepDisplay
 * @param {unknown} ladder
 * @returns {number|null}
 */
export function nextEquipmentStep(currentDisplay, stepDisplay, ladder) {
  const current = round2(currentDisplay);
  const step = round2(stepDisplay);
  if (!(current > 0)) return null;
  const rungs = normalizeLadder(ladder);
  if (rungs.length) {
    return rungs.find((value) => value > current + 1e-6) ?? null;
  }
  if (!(step > 0)) return null;
  const candidate = round2(current + step);
  return candidate > current ? candidate : null;
}

/**
 * Nearest available lighter load. With an owned ladder the recommendation must
 * be an owned rung; otherwise one configured step down is used.
 * @param {number} currentDisplay
 * @param {number} stepDisplay
 * @param {unknown} ladder
 * @returns {number|null}
 */
export function previousEquipmentStep(currentDisplay, stepDisplay, ladder) {
  const current = round2(currentDisplay);
  if (!(current > 0)) return null;
  const rungs = normalizeLadder(ladder);
  if (rungs.length) {
    for (let i = rungs.length - 1; i >= 0; i -= 1) {
      if (rungs[i] < current - 1e-6) return rungs[i];
    }
    return null;
  }
  const step = round2(stepDisplay);
  if (!(step > 0)) return null;
  const candidate = round2(current - step);
  return candidate > 0 && candidate < current ? candidate : null;
}

/** @param {any} value @returns {number|null} */
function parsePositiveWeight(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** @param {unknown} a @param {unknown} b */
function sameExerciseIdentity(a, b) {
  if (!a || !b) return true;
  const left = String(a).trim();
  const right = String(b).trim();
  if (!left || !right) return true;
  const idA = canonicalExerciseId(left);
  const idB = canonicalExerciseId(right);
  if (idA && idB) return idA === idB;
  return left.toLowerCase() === right.toLowerCase();
}

/** @param {any} set */
function readBandField(set) {
  if (!set || set.band == null || set.band === '') return { band: null };
  if (typeof set.band !== 'string') return { error: true };
  const band = set.band.trim();
  if (!band) return { band: null };
  if (!BAND_ORDER.includes(band)) return { error: true };
  return { band };
}

/** @param {any} set @param {'reps'|'time'|'distance'} shape */
function metricValue(set, shape) {
  if (shape === 'time') {
    const sec = num(set?.sec);
    return sec != null && sec > 0 ? sec : null;
  }
  if (shape === 'distance') {
    const dist = num(set?.dist);
    return dist != null && dist > 0 ? dist : null;
  }
  const reps = num(set?.r);
  return reps != null && Number.isInteger(reps) && reps > 0 ? reps : null;
}

/**
 * Validate one completed working set individually. Returns a structured error
 * kind ('incomplete' or 'uncomparable') instead of silently dropping bad rows.
 */
function validateWorkingSet(set, index, { shape, mode, targetHigh, setupId = null }) {
  if (!isRecord(set)) return { ok: false, kind: 'uncomparable', reason: 'A working set row is malformed, so no automatic change is suggested.' };
  if (!isCompletedSet(set)) {
    return { ok: false, kind: 'incomplete', reason: 'A prescribed working set is not complete, so no automatic change is suggested until the workout is finished.' };
  }
  if (set.role) return { ok: false, kind: 'uncomparable', reason: 'Role-specific sets are not compared as a uniform working set.' };
  const setupReading = readSetupId(set.setupId);
  if (!setupReading.ok) {
    return { ok: false, kind: 'uncomparable', reason: 'A working set has an invalid setup identity, so no automatic change is suggested.' };
  }
  if (setupReading.id !== (setupId ?? null)) {
    return { ok: false, kind: 'uncomparable', reason: 'A working set belongs to a different setup, so no automatic change is suggested.' };
  }
  if (setModeOf(set) !== shape) {
    return { ok: false, kind: 'uncomparable', reason: 'Working sets mix rep, timed and distance shapes, so no automatic change is suggested.' };
  }
  const calc = set.calcVersion === 2 && isRecord(set.calc) ? set.calc : null;
  if (set.calcVersion === 2 && isRecord(set.calc) && !validCalculationSnapshot(set.calc)) {
    return { ok: false, kind: 'uncomparable', reason: 'A frozen set loading convention is malformed, so no automatic change is suggested.' };
  }
  if (calc?.loadMode && String(calc.loadMode) !== mode) {
    return { ok: false, kind: 'uncomparable', reason: 'A frozen set loading convention does not match its loading mode.' };
  }
  let basis = 'total';
  if (set.basis != null && set.basis !== '') {
    if (!BASIS_VALUES.includes(String(set.basis))) {
      return { ok: false, kind: 'uncomparable', reason: 'A working set has an invalid load basis.' };
    }
    basis = String(set.basis);
  }
  let tr = null;
  if (shape === 'reps' && set.tr != null && set.tr !== '') {
    const n = num(set.tr);
    if (n == null || !Number.isInteger(n) || n <= 0) {
      return { ok: false, kind: 'uncomparable', reason: 'A stored rep target is invalid, so no automatic change is suggested.' };
    }
    if (targetHigh != null && n !== targetHigh) {
      return { ok: false, kind: 'uncomparable', reason: 'Stored rep targets do not match the current prescription, so no automatic change is suggested.' };
    }
    tr = n;
  }
  const independent = calc?.sideLogging === 'independent' || !!(set.sides && (set.sides.left || set.sides.right));
  let value = null;
  let weight = null;
  let assistKg = null;
  let band = null;
  let bandWeight = null;

  if (independent) {
    const left = set.sides?.left;
    const right = set.sides?.right;
    if (!isRecord(left) || !isRecord(right) || !isCompletedSet(left) || !isCompletedSet(right)) {
      return { ok: false, kind: 'incomplete', reason: 'Independent left and right sides are not both complete, so no automatic change is suggested.' };
    }
    const leftValue = metricValue(left, shape);
    const rightValue = metricValue(right, shape);
    if (leftValue == null || rightValue == null) {
      return { ok: false, kind: 'incomplete', reason: 'A completed side has no usable value, so no automatic change is suggested.' };
    }
    if (Math.abs(leftValue - rightValue) > 1e-9) {
      return { ok: false, kind: 'uncomparable', reason: 'Left and right sides logged different values, so no single progression target is suggested.' };
    }
    value = leftValue;
    if (mode === 'weighted') {
      const leftWeight = parsePositiveWeight(left.w);
      const rightWeight = parsePositiveWeight(right.w);
      if (leftWeight == null || rightWeight == null) {
        return { ok: false, kind: 'uncomparable', reason: 'A weighted working set has no valid load, so no automatic change is suggested.' };
      }
      if (Math.abs(leftWeight - rightWeight) > 1e-9) {
        return { ok: false, kind: 'uncomparable', reason: 'Left and right sides used different loads, so no single next load is suggested.' };
      }
      weight = leftWeight;
    }
  } else {
    value = metricValue(set, shape);
    if (value == null) {
      return { ok: false, kind: 'incomplete', reason: shape === 'reps'
        ? 'A completed working set has no usable repetition count, so no automatic change is suggested.'
        : shape === 'time'
          ? 'A completed timed set has no usable duration, so no automatic change is suggested.'
          : 'A completed distance set has no usable distance, so no automatic change is suggested.' };
    }
  }

  if (mode === 'weighted' && weight == null) {
    weight = parsePositiveWeight(set.w);
    if (weight == null) {
      return { ok: false, kind: 'uncomparable', reason: 'A weighted working set has no valid load, so no automatic change is suggested.' };
    }
  } else if (mode === 'assisted') {
    if (set.assistKg != null && set.assistKg !== '') {
      const assist = num(set.assistKg);
      if (assist == null || assist < 0 || assist > 10000) {
        return { ok: false, kind: 'uncomparable', reason: 'An assisted working set has an invalid assistance amount.' };
      }
      assistKg = round2(assist);
    }
    const bandRead = readBandField(set);
    if (bandRead.error) return { ok: false, kind: 'uncomparable', reason: 'An assisted working set has an invalid band tier.' };
    band = bandRead.band;
  } else if (mode === 'banded') {
    const bandRead = readBandField(set);
    if (bandRead.error) return { ok: false, kind: 'uncomparable', reason: 'A banded working set has an invalid band tier.' };
    band = bandRead.band;
    if (set.w != null && set.w !== '') {
      const w = num(set.w);
      if (w == null || w < 0) {
        return { ok: false, kind: 'uncomparable', reason: 'A banded working set has an invalid band load.' };
      }
      bandWeight = round2(w);
    }
  }

  let loadSignature;
  if (mode === 'weighted') loadSignature = `weighted:${round2(weight)}`;
  else if (mode === 'assisted') loadSignature = `assisted:${assistKg == null ? '' : round2(assistKg)}:${band || ''}`;
  else if (mode === 'banded') loadSignature = `banded:${band || ''}:${bandWeight == null ? '' : round2(bandWeight)}`;
  else loadSignature = 'bodyweight';

  const calcBits = calc ? CALC_CONVENTION_FIELDS.map((field) => `${field}:${calc[field] ?? ''}`).join('|') : '';
  const convention = `basis:${basis}|${calcBits ? `calc:${calcBits}` : 'legacy'}`;
  const repUnit = calc?.repEntry === 'per-side'
    ? ` per ${calc.sideUnit || 'side'}`
    : (basis === 'per-side' ? ' per side' : '');
  return {
    ok: true, index, value, weight, assistKg, band, bandWeight,
    loadSignature, convention, basis, tr, repUnit,
  };
}

/** @param {any} a @param {any} b */
function effortTargetsEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return Math.abs(a.rirMin - b.rirMin) <= 0.01 && Math.abs(a.rirMax - b.rirMax) <= 0.01;
}

/**
 * Whether a stored prescription target matches the current destination.
 * Missing metadata is neutral; present sets/shape/range/effort target must
 * agree so periods with different prescriptions are not compared as one
 * historical series.
 * @param {any} occTarget
 * @param {any} context
 * @param {any[]} sets
 */
function prescriptionMatches(occTarget, context, sets) {
  if (!occTarget || !isRecord(occTarget)) return true;
  const occShape = resolveTargetShape(occTarget, sets);
  if (occShape !== context.shape) return false;
  if (context.shape === 'reps') {
    const range = parseRepTargetRange(occTarget.reps);
    if (!range || range.low !== context.targetLow || range.high !== context.targetHigh) return false;
  } else if (context.shape === 'time') {
    if (parseDurationTarget(occTarget) !== context.targetHigh) return false;
  } else if (parseDistanceTarget(occTarget) !== context.targetHigh) {
    return false;
  }
  if (occTarget.sets != null) {
    const occSets = num(occTarget.sets);
    if (occSets == null || !Number.isInteger(occSets) || occSets !== context.targetSets) return false;
  }
  const comparableTargetEffort = Object.prototype.hasOwnProperty.call(context, 'historyEffortTarget')
    ? context.historyEffortTarget : context.targetEffort;
  if (!effortTargetsEqual(normalizeEffortTarget(occTarget), comparableTargetEffort)) return false;
  return true;
}

/** @param {any} occurrence @param {any} context */
function validatePreviousOccurrence(occurrence, context) {
  if (!isRecord(occurrence)) return { comparable: false };
  if (Object.prototype.hasOwnProperty.call(occurrence, 'status') && occurrence.status !== 'finished') return { comparable: false };
  if (Object.prototype.hasOwnProperty.call(occurrence, 'sessionStatus') && occurrence.sessionStatus !== 'finished') return { comparable: false };
  if (Object.prototype.hasOwnProperty.call(occurrence, 'finished') && occurrence.finished !== true) return { comparable: false };
  if (occurrence.origin) return { comparable: false };
  if (occurrence.plannedSets != null) {
    const planned = num(occurrence.plannedSets);
    if (planned == null || !Number.isInteger(planned) || planned !== context.targetSets) return { comparable: false };
  }
  if (Array.isArray(occurrence.storedExerciseNames)) {
    if (occurrence.storedExerciseNames.length !== 1) return { comparable: false };
    if (context.exerciseName && !sameExerciseIdentity(occurrence.storedExerciseNames[0], context.exerciseName)) return { comparable: false };
  }
  if (occurrence.exerciseName && context.exerciseName
    && !sameExerciseIdentity(occurrence.exerciseName, context.exerciseName)) return { comparable: false };

  const rawSets = Array.isArray(occurrence.sets)
    ? occurrence.sets
    : (Array.isArray(occurrence.workingSets) ? occurrence.workingSets : null);
  if (!rawSets) return { comparable: false };
  const entries = [];
  rawSets.forEach((set, index) => {
    if (set && typeof set === 'object' && isWarmupSet(set)) return;
    entries.push({ set, index });
  });
  if (!entries.length || entries.length !== context.targetSets) return { comparable: false };

  if (!prescriptionMatches(occurrence.target, context, entries.map((entry) => entry.set))) return { comparable: false };

  const validated = [];
  for (const { set, index } of entries) {
    const declaredMode = Array.isArray(occurrence.loadModes) && occurrence.loadModes[index] != null
      ? occurrence.loadModes[index]
      : context.loadMode;
    if (!WORK_LOAD_MODES.includes(String(declaredMode))) return { comparable: false };
    if (String(declaredMode) !== context.loadMode) return { comparable: false };
    const explicit = detectSetLoadMode(set, declaredMode);
    if (explicit.error || explicit.mode !== context.loadMode) return { comparable: false };
    const checked = validateWorkingSet(set, index, {
      shape: context.shape,
      mode: context.loadMode,
      targetHigh: context.targetHigh,
      setupId: context.setupId,
    });
    if (!checked.ok) return { comparable: false };
    if (checked.loadSignature !== context.loadSignature) return { comparable: false };
    if (checked.convention !== context.convention) return { comparable: false };
    validated.push(checked);
  }
  const trValues = validated.map((entry) => entry.tr);
  const hasTr = trValues.some((entry) => entry != null);
  if (hasTr && trValues.some((entry) => entry == null)) return { comparable: false };
  const values = validated.map((entry) => entry.value);
  return {
    comparable: true,
    date: localDayKey(occurrence.date) || String(occurrence.date || ''),
    values,
    minimum: Math.min(...values),
    maximum: Math.max(...values),
    hit: values.every((value) => value >= context.targetHigh),
  };
}

/**
 * Evaluate one exercise's next-session recommendation.
 *
 * @param {{
 *   exerciseName?: string,
 *   target?: any,
 *   sets?: any[],
 *   loadModes?: Array<string|null>,
 *   previous?: any[],
 *   strategy?: string,
 *   goal?: string,
 *   unit?: 'kg'|'lbs'|string,
 *   incrementKg?: number,
 *   loadMode?: string,
 *   shape?: string,
 *   ladder?: number[],
 *   bandWeights?: Record<string, number>|null,
 *   currentDate?: string,
 *   date?: string,
 *   destinationDate?: string,
 *   currentMeta?: any,
 *   plannedDeload?: boolean,
 *   setupId?: string|null,
 *   planEffortTarget?: any,
 *   recoverySignal?: 'high'|'watch'|null,
 * }} input
 */
export function evaluateAdaptiveProgression(input = {}) {
  const unit = input.unit === 'lbs' ? 'lbs' : 'kg';
  const target = isRecord(input.target) ? input.target : {};
  const allSets = Array.isArray(input.sets) ? input.sets : [];
  const rawWorking = [];
  allSets.forEach((set, index) => {
    if (set && typeof set === 'object' && isWarmupSet(set)) return;
    rawWorking.push({ set, index });
  });
  const workingSets = rawWorking.map((entry) => entry.set);
  const shapeInput = input.shape || resolveTargetShape(target, workingSets);
  const shape = shapeInput === 'time' || shapeInput === 'distance' || shapeInput === 'reps' ? shapeInput : 'reps';
  const strategy = normalizeAdaptiveStrategy(input.strategy);
  const goal = normalizeTrainingGoal(input.goal);
  const readInputSetup = readSetupId(input.setupId == null ? null : input.setupId);
  const contextSetupId = readInputSetup.ok ? readInputSetup.id : null;
  const incrementKg = num(input.incrementKg) != null && Number(input.incrementKg) > 0
    ? Number(input.incrementKg) : 2.5;
  const ladderUnitStep = Math.max(0.25, round2(fromCanonicalWeight(incrementKg, unit) || (unit === 'lbs' ? 5 : 2.5)));
  const targetEffort = normalizeEffortTarget(target);
  // History comparability must reflect the plan's prescribed effort (if any),
  // never an athlete's exercise-level preference applied only to today's
  // decision. Changing a preference must not invalidate existing history.
  const hasPlanEffortInput = Object.prototype.hasOwnProperty.call(input, 'planEffortTarget');
  const historyEffortTarget = hasPlanEffortInput
    ? normalizeEffortTarget(input.planEffortTarget)
    : targetEffort;
  const rawTargetSets = num(target.sets);
  const base = {
    ok: true,
    action: 'baseline',
    outcome: 'baseline',
    mode: shape,
    loadMode: input.loadMode ? String(input.loadMode) : 'weighted',
    strategy,
    goal,
    weight: null,
    inputWeight: null,
    reps: null,
    durationSec: null,
    distanceM: null,
    assistKg: null,
    band: null,
    displayedWeight: null,
    valueLabel: '',
    summary: '',
    reason: '',
    rationale: '',
    confidence: 'low',
    setupId: contextSetupId,
    evidence: {
      workingSets: workingSets.length,
      targetSets: rawTargetSets == null ? workingSets.length : rawTargetSets,
      targetEffort: targetEffort ? { ...targetEffort } : null,
      effort: null,
      setupId: contextSetupId,
      previousMisses: 0,
      returnStage: 'normal',
    },
  };

  const finish = (patch = {}) => {
    const merged = { ...base, ...patch };
    const evidence = { ...base.evidence, ...(patch.evidence || {}) };
    merged.evidence = evidence;
    return merged;
  };
  const reject = (action, reason, confidence = 'low') => {
    const uncomparable = action === UNCOMPARABLE;
    return finish({
      action,
      outcome: uncomparable ? 'maintain-load' : action,
      reason,
      rationale: reason,
      summary: uncomparable ? 'Keep the plan' : '',
      valueLabel: uncomparable ? 'Keep the plan' : '',
      confidence,
    });
  };

  if (!readInputSetup.ok) {
    return reject('uncomparable', 'The selected setup identity is invalid, so no automatic change is suggested.');
  }
  if (input.plannedDeload === true) {
    return finish({
      action: 'hold',
      outcome: OUTCOME.PLANNED_DELOAD,
      reason: 'Planned deload week — follow the lighter prescription; no progression increase is suggested.',
      rationale: 'Planned deload week — follow the lighter prescription; no progression increase is suggested.',
      summary: 'Planned deload',
      valueLabel: 'Planned deload',
      confidence: 'moderate',
    });
  }
  if (!rawWorking.length) {
    return finish({
      action: 'baseline',
      outcome: 'baseline',
      reason: 'No comparable completed sets yet — today sets your baseline.',
      rationale: 'No comparable completed sets yet — today sets your baseline.',
    });
  }
  if (target.sets != null && target.sets !== '') {
    if (rawTargetSets == null || !Number.isInteger(rawTargetSets) || rawTargetSets < 1) {
      return reject('insufficient-evidence', 'The prescribed set count is invalid, so no automatic change is suggested.');
    }
  }
  const targetSets = rawTargetSets == null ? rawWorking.length : rawTargetSets;
  base.evidence.targetSets = targetSets;

  let targetLow = 0;
  let targetHigh = 0;
  let targetValue = 0;
  if (shape === 'time') {
    targetValue = /** @type {number} */ (parseDurationTarget(target));
    if (!(targetValue > 0)) {
      return reject('insufficient-evidence', 'No numeric duration target is prescribed yet — keep today as a reference.');
    }
    targetLow = targetHigh = targetValue;
  } else if (shape === 'distance') {
    targetValue = /** @type {number} */ (parseDistanceTarget(target));
    if (!(targetValue > 0)) {
      return reject('insufficient-evidence', 'No numeric distance target is prescribed yet — keep today as a reference.');
    }
    targetLow = targetHigh = targetValue;
  } else {
    const range = parseRepTargetRange(target.reps);
    if (!range) {
      return reject('insufficient-evidence', 'No numeric rep target is prescribed yet — keep today as a reference.');
    }
    targetLow = range.low;
    targetHigh = range.high;
  }
  targetValue = targetHigh;

  const currentMeta = isRecord(input.currentMeta) ? input.currentMeta : {};
  const currentStatusPresent = Object.prototype.hasOwnProperty.call(currentMeta, 'status');
  if (currentStatusPresent && currentMeta.status !== 'finished') {
    return reject('insufficient-evidence', 'The last workout is not marked finished, so no automatic change is suggested.');
  }
  if (Object.prototype.hasOwnProperty.call(currentMeta, 'finished') && currentMeta.finished !== true) {
    return reject('insufficient-evidence', 'The last workout is not marked finished, so no automatic change is suggested.');
  }
  if (currentMeta.origin) {
    return reject('uncomparable', 'A substituted or role-specific exercise is not compared against the programme lift.');
  }
  if (currentMeta.plannedSets != null) {
    const planned = num(currentMeta.plannedSets);
    if (planned == null || !Number.isInteger(planned) || planned < 0) {
      return reject('insufficient-evidence', 'The recorded planned set count is invalid, so no automatic change is suggested.');
    }
    if (planned !== targetSets) {
      return reject('insufficient-evidence', `The saved workout planned ${planned} working ${planned === 1 ? 'set' : 'sets'} against a ${targetSets}-set prescription, so no automatic change is suggested.`);
    }
  }
  if (Array.isArray(currentMeta.storedExerciseNames)) {
    if (currentMeta.storedExerciseNames.length !== 1) {
      return reject('uncomparable', 'More than one stored exercise identity matches this day, so no automatic change is suggested.');
    }
    if (input.exerciseName && !sameExerciseIdentity(currentMeta.storedExerciseNames[0], input.exerciseName)) {
      return reject('uncomparable', 'The stored exercise identity does not match this programme exercise.');
    }
  }
  if (currentMeta.exerciseName && input.exerciseName && !sameExerciseIdentity(currentMeta.exerciseName, input.exerciseName)) {
    return reject('uncomparable', 'The stored exercise identity does not match this programme exercise.');
  }
  if (!prescriptionMatches(currentMeta.target, {
    shape, targetLow, targetHigh, targetSets, targetEffort, historyEffortTarget,
  }, workingSets)) {
    return reject('uncomparable', 'The last workout used a different prescription than the current programme target, so no automatic change is suggested.');
  }

  for (const { set } of rawWorking) {
    if (!isRecord(set) || !isCompletedSet(set)) {
      return reject('insufficient-evidence', 'A prescribed working set is not complete, so no automatic change is suggested until the workout is finished.');
    }
  }
  if (rawWorking.length < targetSets) {
    return reject('insufficient-evidence', `Only ${rawWorking.length} of ${targetSets} prescribed working sets are complete. No change is suggested until the prescription is finished.`);
  }
  if (rawWorking.length > targetSets) {
    return reject('uncomparable', `This session logged ${rawWorking.length} working sets against a ${targetSets}-set prescription, so no automatic change is suggested.`);
  }

  const resolvedModes = [];
  for (const { set, index } of rawWorking) {
    const supplied = Array.isArray(input.loadModes) ? input.loadModes[index] : null;
    if (supplied != null) {
      if (!WORK_LOAD_MODES.includes(String(supplied))) {
        return reject('uncomparable', 'A working set has an unsupported loading mode, so no automatic change is suggested.');
      }
      const explicit = detectSetLoadMode(set, supplied);
      if (explicit.error || (explicit.mode && explicit.mode !== String(supplied))) {
        return reject('uncomparable', 'A working set has conflicting loading modes, so no automatic change is suggested.');
      }
      resolvedModes.push(String(supplied));
    } else {
      const detected = detectSetLoadMode(set, input.loadMode ?? null);
      if (detected.error || !detected.mode) {
        return reject('uncomparable', 'A working set has an invalid loading mode, so no automatic change is suggested.');
      }
      // A legacy flag (bodyweight/assisted) must agree with a supplied fallback.
      if (input.loadMode != null && String(input.loadMode) !== '' && String(input.loadMode) !== detected.mode) {
        return reject('uncomparable', 'Working sets mix loading modes, so no automatic change is suggested.');
      }
      resolvedModes.push(detected.mode);
    }
  }
  const uniqueModes = [...new Set(resolvedModes)];
  if (uniqueModes.length !== 1) {
    return reject('uncomparable', 'These sets mix loading modes (weighted, bodyweight, assisted or banded), so no automatic change is suggested.');
  }
  const loadMode = uniqueModes[0];
  base.loadMode = loadMode;

  const validated = [];
  for (const { set, index } of rawWorking) {
    const checked = validateWorkingSet(set, index, {
      shape, mode: loadMode, targetHigh, setupId: contextSetupId,
    });
    if (!checked.ok) {
      return reject(checked.kind === 'incomplete' ? 'insufficient-evidence' : 'uncomparable', checked.reason);
    }
    validated.push(checked);
  }
  const loadSignatures = new Set(validated.map((entry) => entry.loadSignature));
  if (loadSignatures.size > 1) {
    if (loadMode === 'weighted') {
      return reject('uncomparable', 'Working sets used different loads, so no single next load is recommended from them.');
    }
    if (loadMode === 'assisted') {
      return reject('uncomparable', 'Working sets used different assistance settings, so no single next step is suggested.');
    }
    if (loadMode === 'banded') {
      return reject('uncomparable', 'Working sets used different band loads, so no single next step is suggested.');
    }
    return reject('uncomparable', 'Working sets were not comparable, so no automatic change is suggested.');
  }
  const conventions = new Set(validated.map((entry) => entry.convention));
  if (conventions.size > 1) {
    return reject('uncomparable', 'Working sets used different loading conventions (for example Each vs Total), so no automatic change is suggested.');
  }
  const trValues = validated.map((entry) => entry.tr);
  const hasTr = trValues.some((entry) => entry != null);
  if (shape === 'reps' && hasTr && trValues.some((entry) => entry == null)) {
    return reject('uncomparable', 'Stored rep targets are inconsistent across working sets, so no automatic change is suggested.');
  }

  const values = validated.map((entry) => entry.value);
  const actualMin = Math.min(...values);
  const actualMax = Math.max(...values);
  const hit = values.every((value) => value >= targetHigh);
  const missed = !hit;
  const topWeight = loadMode === 'weighted' ? validated[0].weight : null;
  const assistKg = loadMode === 'assisted' && validated[0].assistKg != null ? validated[0].assistKg : null;
  const band = loadMode === 'assisted' || loadMode === 'banded' ? validated[0].band : null;
  const repUnit = validated[0].repUnit || '';
  const loadSignature = validated[0].loadSignature;
  const conventionSignature = validated[0].convention;
  const effort = evaluateEffortTarget(workingSets, targetEffort);
  const effortText = effortSummary(effort, targetEffort);
  const evidence = {
    ...base.evidence,
    effort,
    loadMode,
    shape,
    convention: conventionSignature,
    actualMin,
    actualMax,
    targetLow,
    targetHigh,
    topWeight,
    assistKg,
    band,
    effortStatus: effort.status,
    previousMisses: 0,
    sessions: null,
  };

  const reasonFor = (text) => {
    if (effort.failures === 0 && !effort.partial && !targetEffort
      && ['unrated', 'neutral'].includes(effort.status)) return text;
    return `${text} ${effortText}`;
  };

  const currentDate = localDayKey(input.currentDate ?? input.date) || null;
  const historyContext = {
    exerciseName: input.exerciseName || '',
    shape,
    targetLow,
    targetHigh,
    targetSets,
    targetEffort,
    historyEffortTarget,
    setupId: contextSetupId,
    loadMode,
    loadSignature,
    convention: conventionSignature,
  };
  const previous = Array.isArray(input.previous) ? input.previous : [];
  const comparableMisses = [];
  for (const occurrence of previous.slice(0, 2)) {
    const checked = validatePreviousOccurrence(occurrence, historyContext);
    if (!checked.comparable) break;
    if (checked.hit) break;
    comparableMisses.push(checked);
    if (comparableMisses.length >= 2) break;
  }
  let repeatedStall = false;
  let stallSpanDays = null;
  let progressed = false;
  if (comparableMisses.length >= 2) {
    const newest = comparableMisses[0];
    const oldest = comparableMisses[1];
    const newestDate = localDayKey(newest.date) || null;
    const oldestDate = localDayKey(oldest.date) || null;
    const previousBestMinimum = Math.max(newest.minimum, oldest.minimum);
    if (currentDate && newestDate && oldestDate) {
      if (newestDate < currentDate && oldestDate < newestDate) {
        const span = daysBetween(oldestDate, currentDate);
        if (span != null && span >= MISS_MIN_SPAN_DAYS && span <= MISS_MAX_SPAN_DAYS) {
          stallSpanDays = span;
          progressed = actualMin > previousBestMinimum;
          repeatedStall = !progressed;
        }
      }
    } else {
      // Direct callers that do not provide a complete date triple still get
      // the progress guard; rising reps inside a range are never a plateau.
      progressed = actualMin > previousBestMinimum;
      repeatedStall = !progressed;
    }
  }
  const comparableSessionCount = 1 + comparableMisses.length;
  const repeatedSessionCount = repeatedStall ? 3 : comparableSessionCount;

  const displayCurrent = topWeight != null ? round2(fromCanonicalWeight(topWeight, unit) || 0) : 0;
  const stepDisplay = ladderUnitStep;
  // One display formatter for every weight surface, matching the rest of the
  // app (lbs shows one decimal; kg keeps practical plate precision).
  const formatWeight = (valueKg) => displayWeightString(valueKg, unit);
  const showWeight = (value) => `${formatWeight(value)} ${unit}`;
  const showCurrent = () => `${formatWeight(topWeight)} ${unit}`;
  const valueText = (patch = {}) => {
    if (shape === 'time') return `${formatNumber(patch.durationSec != null ? patch.durationSec : targetValue)} sec`;
    if (shape === 'distance') return `${formatNumber(patch.distanceM != null ? patch.distanceM : targetValue)} m`;
    const reps = patch.reps != null ? patch.reps : targetHigh;
    return `${reps} ${reps === 1 ? 'rep' : 'reps'}`;
  };
  const summaryFor = (patch) => {
    const action = patch.action;
    if (['uncomparable', 'insufficient-evidence', 'baseline'].includes(action)) return 'Keep the plan';
    if (action === OUTCOME.REVIEW_VOLUME || action === OUTCOME.CONSIDER_RECOVERY) return 'Keep the plan';
    if (action === 'hold' && patch.outcome === OUTCOME.PLANNED_DELOAD) return 'Planned deload';
    if (loadMode === 'weighted') {
      const weight = patch.weight != null ? patch.weight : topWeight;
      if (weight != null) {
        const display = formatWeight(weight);
        if (shape === 'time') return `${display} ${unit} × ${formatNumber(patch.durationSec != null ? patch.durationSec : targetValue)} sec`;
        if (shape === 'distance') return `${display} ${unit} × ${formatNumber(patch.distanceM != null ? patch.distanceM : targetValue)} m`;
        return `${display} ${unit}${patch.reps != null ? ` × ${patch.reps}` : ''}`;
      }
    }
    if (loadMode === 'assisted') {
      const reps = patch.reps != null ? patch.reps : targetHigh;
      const suffix = shape === 'reps' ? ` × ${reps}` : ` × ${shape === 'time' ? `${formatNumber(patch.durationSec != null ? patch.durationSec : targetValue)} sec` : `${formatNumber(patch.distanceM != null ? patch.distanceM : targetValue)} m`}`;
      if (patch.assistKg != null) {
        if (Number(patch.assistKg) <= 0) return `Unassisted${suffix}`;
        return `Assist ${formatWeight(patch.assistKg)} ${unit}${suffix}`;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'band')) {
        if (!patch.band) return `Unassisted${suffix}`;
        const tier = BAND_TIERS[String(patch.band)] != null ? String(patch.band) : null;
        return `Assist ${tier ? BAND_LABELS[tier] : String(patch.band)} band${suffix}`;
      }
      if (assistKg != null) {
        if (assistKg <= 0) return `Unassisted${suffix}`;
        return `Assist ${formatWeight(assistKg)} ${unit}${suffix}`;
      }
      if (band) {
        const tier = BAND_TIERS[String(band)] != null ? String(band) : null;
        return `Assist ${tier ? BAND_LABELS[tier] : String(band)} band${suffix}`;
      }
      return `Keep assist${suffix}`;
    }
    return valueText(patch);
  };
  const formatPatch = (patch) => {
    const summary = summaryFor(patch);
    const reason = patch.reason || '';
    const displayedWeight = patch.weight != null
      ? Number(displayWeightString(patch.weight, unit))
      : null;
    return finish({
      ...patch,
      displayedWeight,
      summary,
      valueLabel: summary,
      reason,
      rationale: reason,
      evidence: { ...evidence, ...(patch.evidence || {}) },
    });
  };

  const goalBonus = goal === 'endurance' ? 2 : goal === 'hypertrophy' ? 1 : 0;
  // Extra reps above the top of the prescription are only appropriate for a
  // fixed rep target (for example 3×8). An explicit range such as 8–12 is a
  // prescription boundary: reach 12, then add load, never chase 13–14.
  const extraRepsAllowed = !(shape === 'reps' && targetLow < targetHigh);
  let threshold = targetHigh;
  if (strategy === 'rep-first') threshold = targetHigh + (extraRepsAllowed ? Math.max(2, goalBonus) : 0);
  else if (strategy === 'double') threshold = targetHigh + (extraRepsAllowed ? goalBonus : 0);
  else if (strategy === 'autoregulated') {
    threshold = ['neutral', 'unrated'].includes(effort.status)
      ? targetHigh + (extraRepsAllowed ? goalBonus : 0) : targetHigh;
  }

  const hardEffort = effort.failures > 0 || effort.status === 'harder' || effort.status === 'mixed';
  const easierEffort = effort.status === 'easier';
  const recoveryHigh = input.recoverySignal === 'high';
  const recoveryWatch = input.recoverySignal === 'watch';
  const strongEquipmentEvidence = effort.status === 'easier'
    || (shape === 'reps' && actualMin > targetHigh);
  const perSideText = repUnit ? `${repUnit}` : '';

  const holdAtCurrent = (patch = {}) => {
    const basePatch = { action: 'hold', outcome: 'maintain-load' };
    if (shape === 'time') return formatPatch({ ...basePatch, durationSec: patch.durationSec != null ? patch.durationSec : targetValue, ...patch });
    if (shape === 'distance') return formatPatch({ ...basePatch, distanceM: patch.distanceM != null ? patch.distanceM : targetValue, ...patch });
    return formatPatch({
      ...basePatch,
      ...(loadMode === 'weighted' ? { weight: topWeight ?? undefined } : {}),
      reps: patch.reps != null ? patch.reps : targetHigh,
      ...patch,
    });
  };
  const loadUp = (prefix, opts = {}) => {
    if (recoveryHigh || recoveryWatch) {
      return holdAtCurrent({
        reason: `${recoveryHigh ? 'Recovery signals are elevated' : 'Fatigue is building'}. Repeat today's load before adding weight and review sleep and training load. ${RECOVERY_NOTE}`,
        confidence: 'moderate',
      });
    }
    const rungs = normalizeLadder(input.ladder);
    const nextDisplay = nextEquipmentStep(displayCurrent, stepDisplay, input.ladder);
    if (nextDisplay == null) {
      const why = rungs.length && !rungs.some((rung) => rung > displayCurrent + 1e-6)
        ? `No available equipment step above ${showCurrent()}. Keep the load and repeat ${targetHigh} reps.`
        : `No equipment step within ${formatNumber(stepDisplay)} ${unit} above ${showCurrent()}. Keep the load and repeat ${targetHigh} reps.`;
      return holdAtCurrent({
        reason: reasonFor(why),
        confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
      });
    }
    const stepAssessment = rungs.length
      ? assessEquipmentLoadStep({
        currentDisplay: displayCurrent,
        nextDisplay,
        exerciseName: input.exerciseName || '',
        strongEvidence: strongEquipmentEvidence,
      })
      : null;
    if (stepAssessment && !stepAssessment.allowed) {
      return holdAtCurrent({
        outcome: OUTCOME.EQUIPMENT_STEP,
        reason: equipmentStepHoldReason(stepAssessment, {
          unit, shape, targetLow, targetHigh,
        }),
        confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
        evidence: { equipmentStep: stepAssessment },
      });
    }
    const nextKg = toCanonicalWeight(nextDisplay, unit);
    if (nextKg == null || !(Number(nextKg) > 0)) {
      return holdAtCurrent({ reason: reasonFor(`No usable equipment step above ${showCurrent()}. Keep the load.`) });
    }
    const resetReps = opts.resetReps != null
      ? opts.resetReps
      : (strategy === 'linear' ? targetHigh : targetLow);
    if (!Number.isInteger(resetReps) || resetReps < 1 || resetReps > 100) {
      return reject('uncomparable', 'The next rep target is outside the supported set range, so no automatic change is suggested.');
    }
    // The autoregulated "easier than prescribed" prefixes already state the
    // effort evidence; appending effortSummary would repeat the same fact.
    const text = `${prefix} Add load to ${formatWeight(nextKg)} ${unit} and reset to ${resetReps} ${resetReps === 1 ? 'rep' : 'reps'}.`;
    return formatPatch({
      action: 'load-up',
      outcome: 'increase-load',
      weight: /** @type {number} */ (nextKg),
      reps: resetReps,
      reason: opts.skipEffort ? text : reasonFor(text),
      confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
      ...(stepAssessment ? { evidence: { equipmentStep: stepAssessment } } : {}),
    });
  };

  const destinationDate = localDayKey(input.destinationDate) || null;
  const returnAgeDays = currentDate && destinationDate ? daysBetween(currentDate, destinationDate) : null;
  const returnStage = returnAgeDays != null && returnAgeDays > 0
    ? progressionReturnStage(returnAgeDays) : 'normal';
  if (returnStage === 'restart') {
    const reason = `Your last comparable workout was ${returnAgeDays} days ago. Choose your starting load today.`;
    return finish({
      action: 'returning',
      outcome: 'returning',
      reason,
      rationale: reason,
      confidence: 'low',
      evidence: { ...evidence, returnStage, returnAgeDays },
    });
  }
  if (returnStage === 'ease-back') {
    const rebuildReps = targetLow < targetHigh ? targetLow : targetHigh;
    const reason = shape === 'time'
      ? `Easing back after ${returnAgeDays} days — keep ${formatNumber(targetValue)} sec and rebuild before adding duration.`
      : shape === 'distance'
        ? `Easing back after ${returnAgeDays} days — keep ${formatNumber(targetValue)} m and rebuild before adding distance.`
        : `Easing back after ${returnAgeDays} days — keep the load and rebuild from ${rebuildReps} ${rebuildReps === 1 ? 'rep' : 'reps'} before adding weight.`;
    const patch = {
      outcome: 'ease-back',
      reason,
      confidence: 'low',
      evidence: { ...evidence, returnStage, returnAgeDays },
    };
    if (shape === 'reps') patch.reps = rebuildReps;
    return holdAtCurrent(patch);
  }

  if (missed) {
    if (recoveryHigh) {
      return formatPatch({
        action: OUTCOME.CONSIDER_RECOVERY,
        outcome: OUTCOME.CONSIDER_RECOVERY,
        reason: `Target was missed while fatigue signals are already elevated. Consider a lighter or recovery-focused session and review sleep and training load before adding volume. ${RECOVERY_NOTE}`,
        confidence: 'moderate',
        evidence: { ...evidence, previousMisses: repeatedSessionCount, sessions: repeatedSessionCount, progressBlockedBy: progressed ? 'progress' : null },
      });
    }
    if (repeatedStall) {
      const baseEvidence = { ...evidence, previousMisses: 3, sessions: 3, spanDays: stallSpanDays };
      if (hardEffort || recoveryWatch) {
        if (loadMode === 'weighted') {
          const nextDisplay = previousEquipmentStep(displayCurrent, stepDisplay, input.ladder);
          if (nextDisplay != null) {
            const nextKg = toCanonicalWeight(nextDisplay, unit);
            if (nextKg != null && Number(nextKg) > 0) {
              return formatPatch({
                action: OUTCOME.REDUCE_LOAD,
                outcome: 'reduce-load',
                weight: /** @type {number} */ (nextKg),
                reps: targetHigh,
                reason: reasonFor(`Target was missed in 3 comparable sessions with hard effort or fatigue signals. Consider reducing load by one equipment-feasible step to ${formatWeight(nextKg)} ${unit} and rebuilding the prescription.`),
                confidence: 'moderate',
                evidence: baseEvidence,
              });
            }
          }
          return formatPatch({
            action: OUTCOME.REVIEW_VOLUME,
            outcome: 'review-volume',
            reason: reasonFor(`Target was missed in 3 comparable sessions with hard effort or fatigue signals, but no lighter equipment step is available. Keep today's load and review volume and recovery before changing the plan.`),
            confidence: 'moderate',
            evidence: baseEvidence,
          });
        }
        return formatPatch({
          action: OUTCOME.REVIEW_VOLUME,
          outcome: 'review-volume',
          reason: reasonFor(`Target was missed in 3 comparable sessions with hard effort or fatigue signals. Keep the current setup and review training volume and recovery before changing the plan.`),
          confidence: 'moderate',
          evidence: baseEvidence,
        });
      }
      return formatPatch({
        action: OUTCOME.REVIEW_VOLUME,
        outcome: 'review-volume',
        reason: reasonFor(`Target was missed in 3 comparable sessions at the same load with no rep progress. Keep the plan steady and review volume and recovery before changing it.`),
        confidence: 'moderate',
        evidence: baseEvidence,
      });
    }
    if (hardEffort) {
      const heldReps = shape === 'reps' ? Math.min(targetHigh, actualMin) : null;
      const hold = holdAtCurrent({
        ...(heldReps != null ? { reps: heldReps } : {}),
        reason: reasonFor(shape === 'reps'
          ? `Recorded effort was near failure. Keep ${loadMode === 'weighted' && topWeight != null ? showCurrent() : 'the current setup'} and consolidate before chasing more reps.`
          : `Recorded effort was near failure. Keep ${shape === 'time' ? `${formatNumber(targetValue)} sec` : `${formatNumber(targetValue)} m`} and consolidate before adding more.`),
        confidence: effort.ratedCount > 0 || effort.failures > 0 ? 'moderate' : 'low',
      });
      return hold;
    }
    if (strategy === 'autoregulated' && !hardEffort && easierEffort && !recoveryWatch
      && actualMin >= targetLow && loadMode === 'weighted') {
      const easierPrefix = targetEffort
        ? `Recorded effort was easier than the prescribed ${formatEffortTarget({ targetRirMin: targetEffort.rirMin, targetRirMax: targetEffort.rirMax })} and every set reached at least ${targetLow} reps${perSideText} at ${showCurrent()}.`
        : `Recorded effort averaged ${effort.avgRir} RIR and every set reached at least ${targetLow} reps${perSideText} at ${showCurrent()}.`;
      return loadUp(easierPrefix, { resetReps: targetLow, skipEffort: true });
    }
    if (strategy === 'linear') {
      return holdAtCurrent({
        reason: reasonFor(shape === 'time'
          ? `Linear progression: keep the target at ${formatNumber(targetValue)} sec until every set completes it.`
          : shape === 'distance'
            ? `Linear progression: keep the target at ${formatNumber(targetValue)} m until every set completes it.`
            : `Linear progression: keep the load and aim for ${targetHigh} reps on each set.`),
        confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
      });
    }
    if (shape === 'time') {
      return holdAtCurrent({
        reason: reasonFor(`Build towards ${formatNumber(targetValue)} sec before increasing duration.`),
        confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
      });
    }
    if (shape === 'distance') {
      return holdAtCurrent({
        reason: reasonFor(`Build towards ${formatNumber(targetValue)} m before increasing distance.`),
        confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
      });
    }
    const nextReps = Math.min(targetHigh, actualMin + 1);
    return formatPatch({
      action: 'rep-up',
      outcome: 'increase-reps',
      ...(loadMode === 'weighted' ? { weight: topWeight } : {}),
      reps: nextReps,
      reason: reasonFor(`Your lowest set was ${actualMin} reps${perSideText}. Aim for ${nextReps} reps next time.`),
      confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
    });
  }

  // The target was met (all working sets reached the top of the prescription).
  // Recovery caution suppresses increases on a met target too; it never
  // auto-reduces the plan or invents a recovery score.
  if (recoveryHigh || recoveryWatch) {
    return holdAtCurrent({
      reason: `${recoveryHigh ? 'Recovery signals are elevated' : 'Fatigue is building'}. Repeat today's load before adding weight and review sleep and training load. ${RECOVERY_NOTE}`,
      confidence: 'moderate',
    });
  }
  if (hardEffort) {
    if (shape === 'time') {
      return holdAtCurrent({
        reason: reasonFor(`Keep ${formatNumber(targetValue)} sec and consolidate before adding duration.`),
        confidence: 'moderate',
      });
    }
    if (shape === 'distance') {
      return holdAtCurrent({
        reason: reasonFor(`Keep ${formatNumber(targetValue)} m and consolidate before adding distance.`),
        confidence: 'moderate',
      });
    }
    return holdAtCurrent({
      reason: reasonFor(loadMode === 'weighted' && topWeight != null
        ? `Keep ${showCurrent()} and repeat ${targetHigh} reps.`
        : `Keep ${targetHigh} reps and repeat the target.`),
      confidence: 'moderate',
    });
  }

  if (shape === 'time') {
    const baseSeconds = Math.max(targetValue, actualMin);
    const step = Math.max(5, Math.round((baseSeconds * 0.05) / 5) * 5);
    const next = round2(baseSeconds + step);
    return formatPatch({
      action: 'rep-up',
      outcome: 'increase-duration',
      durationSec: next,
      reason: reasonFor(`Completed ${formatNumber(targetValue)} sec on every set. Build toward ${formatNumber(next)} sec next session.`),
      confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
    });
  }
  if (shape === 'distance') {
    const baseDistance = Math.max(targetValue, actualMin);
    const step = Math.max(1, Math.round(baseDistance * 0.05 * 10) / 10);
    const next = round2(baseDistance + step);
    return formatPatch({
      action: 'rep-up',
      outcome: 'increase-distance',
      distanceM: next,
      reason: reasonFor(`Completed ${formatNumber(targetValue)} m on every set. Build toward ${formatNumber(next)} m next session.`),
      confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
    });
  }

  if (loadMode === 'assisted') {
    if (assistKg != null) {
      if (assistKg <= 0) {
        const nextReps = Math.max(targetHigh, actualMin) + 1;
        return formatPatch({
          action: 'rep-up',
          outcome: 'increase-reps',
          reps: nextReps,
          reason: reasonFor(`No assistance is left at ${targetHigh} reps. Aim for ${nextReps} reps next session.`),
          confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
        });
      }
      let nextAssist = null;
      let bandStepNote = '';
      const tier = band && BAND_TIERS[String(band)] != null ? String(band) : null;
      if (tier && isRecord(input.bandWeights)) {
        const index = BAND_TIERS[tier];
        if (index > 0) {
          const lowerTier = BAND_ORDER[index - 1];
          const weight = num(input.bandWeights[lowerTier]);
          if (weight != null && weight >= 0 && weight < assistKg) {
            nextAssist = round2(weight);
            bandStepNote = `Reduce to the ${BAND_LABELS[lowerTier]} band (${formatWeight(weight)} ${unit} assistance)`;
          }
        } else {
          nextAssist = 0;
          bandStepNote = 'Remove the band';
        }
      }
      if (nextAssist == null) nextAssist = Math.max(0, round2(assistKg - incrementKg));
      if (nextAssist < assistKg) {
        const assistanceFrom = `All ${rawWorking.length} sets reached ${targetHigh} reps with ${formatWeight(assistKg)} ${unit} assistance.`;
        const nextStep = nextAssist <= 0
          ? 'Remove assistance and repeat the target unassisted.'
          : bandStepNote
            ? `${bandStepNote} and repeat ${targetHigh} reps.`
            : `Reduce assistance one step and repeat ${targetHigh} reps.`;
        return formatPatch({
          action: OUTCOME.REDUCE_ASSISTANCE,
          outcome: 'reduce-assistance',
          assistKg: nextAssist,
          reps: targetHigh,
          reason: reasonFor(`${assistanceFrom} ${nextStep}`),
          confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
        });
      }
    } else if (band) {
      const tier = BAND_TIERS[String(band)] != null ? String(band) : null;
      if (tier) {
        const index = BAND_TIERS[tier];
        if (index > 0) {
          const lowerTier = BAND_ORDER[index - 1];
          return formatPatch({
            action: OUTCOME.REDUCE_ASSISTANCE,
            outcome: 'reduce-assistance',
            band: lowerTier,
            assistKg: null,
            reps: targetHigh,
            reason: reasonFor(`All ${rawWorking.length} sets reached ${targetHigh} reps with ${BAND_LABELS[tier]} band assistance. Reduce to the ${BAND_LABELS[lowerTier]} band and repeat ${targetHigh} reps.`),
            confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
          });
        }
        return formatPatch({
          action: OUTCOME.REDUCE_ASSISTANCE,
          outcome: 'reduce-assistance',
          band: null,
          assistKg: null,
          reps: targetHigh,
          reason: reasonFor(`All ${rawWorking.length} sets reached ${targetHigh} reps with the lightest band. Remove the band and repeat ${targetHigh} reps unassisted.`),
          confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
        });
      }
    }
    return holdAtCurrent({
      reason: reasonFor(`Completed ${targetHigh} reps on every set. Keep assistance steady and repeat ${targetHigh} reps before reducing it.`),
      confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
    });
  }

  if (loadMode !== 'weighted') {
    const nextReps = Math.max(targetHigh, actualMin) + 1;
    return formatPatch({
      action: 'rep-up',
      outcome: 'increase-reps',
      reps: nextReps,
      reason: reasonFor(`Completed ${targetHigh} reps${perSideText} on every set${loadMode === 'banded' ? ' with the band' : ''}. Aim for ${nextReps} reps next session.`),
      confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
    });
  }

  // Weighted rep work. Autoregulated can step load early when ratings are
  // clearly easier than the prescribed range; Double/Rep-first build reps to
  // their threshold first; Linear advances straight to the next load.
  if (strategy === 'autoregulated' && easierEffort && actualMin >= targetLow) {
    const easierPrefix = targetEffort
      ? `Recorded effort was easier than the prescribed ${formatEffortTarget({ targetRirMin: targetEffort.rirMin, targetRirMax: targetEffort.rirMax })} and every set reached at least ${targetLow} reps${perSideText} at ${showCurrent()}.`
      : `Recorded effort averaged ${effort.avgRir} RIR and every set reached at least ${targetLow} reps${perSideText} at ${showCurrent()}.`;
    return loadUp(easierPrefix, { resetReps: targetLow, skipEffort: true });
  }
  if (actualMin < threshold) {
    const nextReps = Math.min(threshold, actualMin + 1);
    let why;
    if (strategy === 'rep-first') {
      why = `Rep-first — build to ${threshold} reps${perSideText} at ${showCurrent()} before adding load.`;
    } else if (goal === 'hypertrophy' || goal === 'endurance') {
      why = `${goal === 'endurance' ? 'Endurance' : 'Hypertrophy'} focus: build to ${threshold} reps${perSideText} at ${showCurrent()} before adding load.`;
    } else {
      why = `Build to ${threshold} reps${perSideText} at ${showCurrent()} before adding load.`;
    }
    return formatPatch({
      action: 'rep-up',
      outcome: 'increase-reps',
      weight: topWeight,
      reps: nextReps,
      reason: reasonFor(why),
      confidence: effort.ratedCount > 0 ? 'moderate' : 'low',
    });
  }

  const reachedThreshold = actualMin;
  let prefix;
  if (strategy === 'linear') {
    prefix = `Linear — all ${rawWorking.length} working sets hit ${targetHigh} reps${perSideText} at ${showCurrent()}.`;
  } else if (strategy === 'rep-first') {
    prefix = `Rep-first — reached ${threshold} reps${perSideText} on all ${rawWorking.length} sets at ${showCurrent()}.`;
  } else {
    prefix = `All ${rawWorking.length} sets reached ${reachedThreshold} reps${perSideText} at ${showCurrent()}.`;
  }
  return loadUp(prefix, { resetReps: strategy === 'linear' ? targetHigh : targetLow });
}
