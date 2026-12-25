// @ts-check
// =============================================================================
// UNIFIED EFFORT (docs/design/advanced-programming-0.41/m1/src/progression/effort.js)
//
// The single reader/evaluator for recorded RIR/RPE/failure across the dormant
// M1 evaluator. Malformed, out-of-range, non-half-step or contradictory values
// are neutral; they never become 0 RIR or clamp to the scale. Raw stored values
// are never mutated. Existing production readers remain unchanged until M3/M6.
// =============================================================================

export const EFFORT_RIR_MIN = 0;
export const EFFORT_RIR_MAX = 4;
export const EFFORT_RPE_MIN = 6;
export const EFFORT_RPE_MAX = 10;
export const EFFORT_STEP = 0.5;
const EPS = 1e-9;

/** @param {unknown} value */
function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Strict numeric parse: rejects booleans, arrays, blank strings and symbols. */
function numeric(value) {
  if (value == null || Array.isArray(value) || typeof value === 'boolean' || typeof value === 'symbol') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** @param {unknown} value */
function isBlank(value) {
  return value == null || (typeof value === 'string' && value.trim() === '');
}

/** @param {unknown} value */
export function failureFlag(value) {
  const raw = isRecord(value) ? /** @type {any} */ (value).failure : value;
  return raw === true || raw === 'true' || raw === 1 || raw === '1' || raw === 'on';
}

function halfStepValue(value, min, max) {
  const n = numeric(value);
  if (n == null || n < min - EPS || n > max + EPS) return null;
  const steps = n / EFFORT_STEP;
  if (Math.abs(steps - Math.round(steps)) > 1e-7) return null;
  return Math.round(n * 2) / 2;
}

/** @param {unknown} value */
export function normalizeEffortRir(value) {
  return halfStepValue(value, EFFORT_RIR_MIN, EFFORT_RIR_MAX);
}

/** @param {unknown} value */
export function normalizeEffortRpe(value) {
  return halfStepValue(value, EFFORT_RPE_MIN, EFFORT_RPE_MAX);
}

function normalizePair(raw, minKeys, maxKeys, normalizer) {
  const ownKeys = (keys) => keys.filter((key) => Object.prototype.hasOwnProperty.call(raw, key) && !isBlank(raw[key]));
  const minKeysPresent = ownKeys(minKeys);
  const maxKeysPresent = ownKeys(maxKeys);
  if (!minKeysPresent.length && !maxKeysPresent.length) return { present: false, value: null, invalid: false };
  if (!minKeysPresent.length || !maxKeysPresent.length) return { present: true, value: null, invalid: true };
  const minValues = minKeysPresent.map((key) => normalizer(raw[key]));
  const maxValues = maxKeysPresent.map((key) => normalizer(raw[key]));
  if (minValues.some((value) => value == null) || maxValues.some((value) => value == null)) {
    return { present: true, value: null, invalid: true };
  }
  if (minValues.some((value) => Math.abs(value - minValues[0]) > EPS)
    || maxValues.some((value) => Math.abs(value - maxValues[0]) > EPS)) {
    return { present: true, value: null, invalid: true };
  }
  const min = minValues[0];
  const max = maxValues[0];
  if (min > max) return { present: true, value: null, invalid: true };
  return { present: true, value: { min, max }, invalid: false };
}

/**
 * Normalize an effort target from canonical RIR fields, target RIR fields or
 * RPE fields. Both RIR and RPE may be supplied only when equivalent.
 * @param {unknown} raw
 * @returns {{ rirMin:number, rirMax:number, rpeMin:number, rpeMax:number }|null}
 */
export function normalizeEffortTarget(raw) {
  if (!isRecord(raw)) return null;
  const source = /** @type {Record<string, any>} */ (raw);
  const rir = normalizePair(source, ['rirMin', 'targetRirMin'], ['rirMax', 'targetRirMax'], normalizeEffortRir);
  const rpe = normalizePair(source, ['rpeMin', 'targetRpeMin'], ['rpeMax', 'targetRpeMax'], normalizeEffortRpe);
  if (rir.invalid || rpe.invalid) return null;
  if (!rir.present && !rpe.present) return null;
  let rirMin;
  let rirMax;
  if (rir.present && rir.value) {
    rirMin = rir.value.min;
    rirMax = rir.value.max;
    if (rpe.present && rpe.value) {
      if (Math.abs(rirMin - (10 - rpe.value.max)) > EPS || Math.abs(rirMax - (10 - rpe.value.min)) > EPS) return null;
    }
  } else if (rpe.present && rpe.value) {
    rirMin = Math.round((10 - rpe.value.max) * 2) / 2;
    rirMax = Math.round((10 - rpe.value.min) * 2) / 2;
  } else {
    return null;
  }
  if (rirMin < EFFORT_RIR_MIN || rirMax > EFFORT_RIR_MAX || rirMin > rirMax) return null;
  return { rirMin, rirMax, rpeMin: 10 - rirMax, rpeMax: 10 - rirMin };
}

export function formatEffortTarget(raw) {
  const target = normalizeEffortTarget(raw);
  if (!target) return '';
  const n = (value) => String(Math.round(value * 100) / 100);
  const rir = target.rirMin === target.rirMax ? `${n(target.rirMin)} RIR` : `${n(target.rirMin)}–${n(target.rirMax)} RIR`;
  const rpe = target.rpeMin === target.rpeMax ? `${n(target.rpeMin)} RPE` : `${n(target.rpeMin)}–${n(target.rpeMax)} RPE`;
  return `${rir} · ${rpe}`;
}

/**
 * Read one stored set's effort. A failure flag is hard even without a numeric
 * rating (rated:false, failure:true); a valid RIR >1 contradicting failure is
 * neutral. Invalid/non-half-step ratings are neutral and never clamped.
 * @param {any} set
 */
export function normalizeEffortReading(set) {
  const source = isRecord(set) ? /** @type {Record<string, any>} */ (set) : {};
  const failedFlag = failureFlag(source);
  const hasRir = Object.prototype.hasOwnProperty.call(source, 'rir') && !isBlank(source.rir);
  const hasRpe = Object.prototype.hasOwnProperty.call(source, 'rpe') && !isBlank(source.rpe);
  let invalid = false;
  const invalidFields = [];
  let rirRaw = null;
  let rpeRaw = null;
  if (hasRir) {
    rirRaw = normalizeEffortRir(source.rir);
    if (rirRaw == null) {
      invalid = true;
      invalidFields.push('rir');
    }
  }
  if (hasRpe) {
    rpeRaw = normalizeEffortRpe(source.rpe);
    if (rpeRaw == null) {
      invalid = true;
      invalidFields.push('rpe');
    }
  }
  if (invalid) {
    return {
      rated: false, rir: null, rpe: null, failure: failedFlag,
      invalid: true, conflict: false, invalidFields, state: 'invalid',
    };
  }
  if (rirRaw != null && rpeRaw != null) {
    if (Math.abs(rpeRaw - (10 - rirRaw)) > EPS) {
      return {
        rated: false, rir: null, rpe: null, failure: false,
        invalid: false, conflict: true, invalidFields: ['rir', 'rpe'], state: 'conflict',
      };
    }
  }
  if (rirRaw == null && rpeRaw == null) {
    return {
      rated: false, rir: null, rpe: null, failure: failedFlag,
      invalid: false, conflict: false, invalidFields: [],
      state: failedFlag ? 'failure-only' : 'unrated',
    };
  }
  const rir = rirRaw != null ? rirRaw : Math.round((10 - /** @type {number} */ (rpeRaw)) * 2) / 2;
  const rpe = 10 - rir;
  if (failedFlag && rir > 1) {
    return {
      rated: false, rir: null, rpe: null, failure: false,
      invalid: false, conflict: true, invalidFields: ['failure', 'rir'], state: 'conflict',
    };
  }
  return {
    rated: true, rir, rpe, failure: failedFlag,
    invalid: false, conflict: false, invalidFields: [], state: failedFlag ? 'rated-failure' : 'rated',
  };
}

/**
 * Evaluate recorded effort for a set list against an optional target range.
 * Coverage rules match existing 0.40 behavior: at least two valid ratings (or
 * one when there is one working set) and at least half the working sets rated.
 * @param {any[]} sets
 * @param {unknown} targetEffort
 */
export function evaluateEffort(sets = [], targetEffort = null) {
  const working = (Array.isArray(sets) ? sets : []).filter((set) => {
    if (!isRecord(set)) return false;
    const type = String(set.type || '').toUpperCase();
    return type !== 'W' && set.class !== 'warmup' && set.isWarmup !== true;
  });
  const ratings = [];
  let failures = 0;
  let invalidCount = 0;
  let conflictCount = 0;
  for (const set of working) {
    const reading = normalizeEffortReading(set);
    if (reading.invalid) invalidCount += 1;
    if (reading.conflict) conflictCount += 1;
    if (reading.failure) failures += 1;
    if (reading.rated && reading.rir != null) ratings.push(reading.rir);
  }
  const ratedCount = ratings.length;
  const lowRir = ratings.filter((rir) => rir <= 1).length;
  const avgRir = ratedCount ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratedCount) * 100) / 100 : null;
  const minRir = ratedCount ? Math.min(...ratings) : null;
  const maxRir = ratedCount ? Math.max(...ratings) : null;
  const target = normalizeEffortTarget(targetEffort);
  const workingCount = working.length;
  const ratedHalf = ratedCount >= Math.ceil(Math.max(1, workingCount) / 2);
  const ratedEnough = ratedCount >= Math.min(2, Math.max(1, workingCount)) && ratedHalf;
  let status = 'unrated';
  let reason = 'no ratings recorded';
  if (failures > 0) {
    status = 'harder';
    reason = 'failure flag recorded';
  } else if (ratedCount > 0) {
    if (target) {
      if (!ratedEnough) {
        status = 'neutral';
        reason = 'insufficient valid rating coverage';
      } else {
        const harder = ratings.some((rir) => rir < target.rirMin - 0.25);
        const easier = ratings.some((rir) => rir > target.rirMax + 0.25);
        status = harder && easier ? 'mixed' : harder ? 'harder' : easier ? 'easier' : 'in-range';
        reason = status === 'harder' ? 'rated harder than target range'
          : status === 'easier' ? 'rated easier than target range'
            : status === 'mixed' ? 'mixed ratings around target range' : 'ratings within target range';
      }
    } else {
      const hardEnough = lowRir >= 2 && lowRir >= Math.ceil(ratedCount / 2);
      if (ratedEnough && hardEnough) {
        status = 'harder';
        reason = 'multiple hard ratings';
      } else if (ratedEnough && avgRir != null && avgRir >= 3) {
        status = 'easier';
        reason = 'ratings averaged RIR 3 or easier';
      } else {
        status = 'neutral';
        reason = 'ratings do not meet a hard/easy threshold';
      }
    }
  }
  return {
    status,
    reason,
    hard: failures > 0 || status === 'harder' || status === 'mixed',
    rated: ratedCount > 0,
    ratedCount,
    workingCount,
    lowRir,
    failures,
    invalidCount,
    conflictCount,
    avgRir,
    minRir,
    maxRir,
    ratedEnough,
    target,
  };
}