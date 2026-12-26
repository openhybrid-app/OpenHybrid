// @ts-check
// =============================================================================
// CADENCE SEMANTICS (js/activities/cadence.js)
//
// Garmin/FIT records running cadence as stride cycles per minute (one stride
// cycle = two foot strikes), while Garmin Connect and training UIs present
// steps per minute. Cycling cadence is revolutions per minute, walking cadence
// is steps per minute, and some exporters already write running cadence as
// steps per minute.
//
// The source unit is therefore resolved ONCE for a whole recording from the
// original field/metadata/context, never by testing each sample against a
// numeric ceiling. Unknown or ambiguous semantics stay unconverted. Raw source
// values are retained alongside any converted values so reload, restore and
// re-import cannot normalise twice.
// =============================================================================
const RUNNING_TYPES = new Set(['running', 'trail_running', 'treadmill_running', 'indoor_running']);
const CYCLING_TYPES = new Set(['cycling', 'indoor_cycling', 'mountain_biking']);
const WALKING_TYPES = new Set(['walking', 'hiking']);
const LEGACY_RAW_FIT_SOURCES = new Set(['fit', 'fit-import', 'fit-history', 'garmin']);

/** @param {unknown} activityType */
export function cadenceKindForActivity(activityType) {
  const type = String(activityType || '').toLowerCase();
  if (RUNNING_TYPES.has(type)) return 'running';
  if (CYCLING_TYPES.has(type)) return 'cycling';
  if (WALKING_TYPES.has(type)) return 'walking';
  if (type === 'rowing') return 'rowing';
  if (type === 'swimming') return 'swimming';
  return 'other';
}

/** Display unit for cadence on an activity type. */
export function cadenceUnitForActivity(activityType) {
  const kind = cadenceKindForActivity(activityType);
  if (kind === 'cycling') return 'rpm';
  if (kind === 'running' || kind === 'walking') return 'spm';
  if (kind === 'rowing') return 'spm';
  return '';
}

function finiteCadence(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return number;
}

function roundCadence(value, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Canonical unit token from a source unit/field description. */
export function normalizeCadenceUnit(value) {
  const text = String(value ?? '').trim().toLowerCase().replace(/[_\s]+/g, '-');
  if (!text) return 'unknown';
  if (/stride|cycle/.test(text)) return 'strides/min';
  if (/step|\bspm\b/.test(text)) return 'steps/min';
  if (/\brpm\b|revol/.test(text)) return 'rpm';
  return 'unknown';
}

/**
 * Resolve the recording-level conversion plan from explicit source semantics.
 * Only running stride-rate evidence converts; steps/min and unknown stay as-is.
 * @param {unknown} activityType
 * @param {unknown} [sourceSemantics]
 */
export function cadenceSemanticsFor(activityType, sourceSemantics) {
  const kind = cadenceKindForActivity(activityType);
  const displayUnit = cadenceUnitForActivity(activityType);
  const rawUnit = typeof sourceSemantics === 'string'
    ? sourceSemantics
    : (sourceSemantics && typeof sourceSemantics === 'object'
      ? (/** @type {any} */ (sourceSemantics).sourceUnit ?? /** @type {any} */ (sourceSemantics).unit)
      : null);
  const sourceUnit = normalizeCadenceUnit(rawUnit);
  if (kind === 'running') {
    if (sourceUnit === 'strides/min') {
      return { kind, displayUnit, sourceUnit: 'strides/min', factor: 2, converted: true };
    }
    if (sourceUnit === 'steps/min') {
      return { kind, displayUnit, sourceUnit: 'steps/min', factor: 1, converted: false };
    }
    return { kind, displayUnit, sourceUnit: 'unknown', factor: 1, converted: false };
  }
  if (kind === 'cycling') return { kind, displayUnit, sourceUnit: 'rpm', factor: 1, converted: false };
  if (kind === 'walking') return { kind, displayUnit, sourceUnit: 'steps/min', factor: 1, converted: false };
  if (kind === 'rowing') return { kind, displayUnit, sourceUnit: 'steps/min', factor: 1, converted: false };
  return { kind, displayUnit, sourceUnit: 'unknown', factor: 1, converted: false };
}

/**
 * Normalise one stored cadence reading only when explicit source semantics
 * establish stride-rate units. Without semantics the value is preserved.
 * @param {unknown} value
 * @param {unknown} activityType
 * @param {unknown} [sourceSemantics]
 * @returns {{ value:number|null, normalised:boolean, sourceValue:number|null, unit:string }}
 */
export function normaliseCadenceValue(value, activityType, sourceSemantics) {
  const semantics = cadenceSemanticsFor(activityType, sourceSemantics);
  const raw = finiteCadence(value);
  if (raw == null) {
    return { value: null, normalised: false, sourceValue: null, unit: semantics.displayUnit };
  }
  return {
    value: semantics.factor === 2 ? roundCadence(raw * 2, 1) : raw,
    normalised: semantics.factor === 2,
    sourceValue: raw,
    unit: semantics.displayUnit,
  };
}

/**
 * True when a legacy saved recording/stream predates explicit cadence
 * normalisation markers and came from a raw FIT/Garmin source whose running
 * cadence field is known to be stride-rate. New imports carry
 * `cadenceNormalization.sourceUnit` (or `applied`), so they never match here.
 * @param {any} recording
 * @param {unknown} activityType
 */
export function needsLegacyCadenceNormalisation(recording, activityType) {
  if (cadenceKindForActivity(activityType) !== 'running') return false;
  const marker = recording?.cadenceNormalization;
  if (marker && typeof marker === 'object') return false;
  if (normalizeCadenceUnit(recording?.cadenceUnit) === 'steps/min') return false;
  const source = String(recording?.source || '').toLowerCase();
  return LEGACY_RAW_FIT_SOURCES.has(source);
}

/**
 * Read a cadence value for display. Legacy raw FIT/Garmin recordings convert
 * uniformly from the established legacy stride-rate source; everything else is
 * taken at face value.
 * @param {unknown} value
 * @param {unknown} activityType
 * @param {{ legacyNormalise?: boolean }} [options]
 */
export function displayCadenceValue(value, activityType, options = {}) {
  const raw = finiteCadence(value);
  if (raw == null) return null;
  if (!options.legacyNormalise) return raw;
  const semantics = cadenceSemanticsFor(activityType, { sourceUnit: 'strides/min' });
  return semantics.factor === 2 ? roundCadence(raw * 2, 1) : raw;
}

/**
 * Normalise one stored day/week run session's cadence for display/analysis.
 * Explicit normalisation markers and explicit steps/min evidence pass through
 * untouched; only legacy raw FIT/Garmin running projections without a marker
 * convert from their original stride-rate field.
 * @param {any} run
 * @returns {number|null}
 */
export function storedRunCadence(run) {
  if (!run || typeof run !== 'object') return null;
  if (run.avgCadence == null && run.cadence == null) return null;
  const raw = finiteCadence(run.avgCadence ?? run.cadence);
  if (raw == null) return null;
  if (run.type === 'walk') return raw;
  const marker = run.cadenceNormalization;
  if (marker && typeof marker === 'object') return raw;
  if (normalizeCadenceUnit(run.cadenceUnit) === 'steps/min') return raw;
  const source = String(run.source || '').toLowerCase();
  if (!LEGACY_RAW_FIT_SOURCES.has(source)) return raw;
  return normaliseCadenceValue(raw, 'running', { sourceUnit: 'strides/min' }).value;
}

/**
 * Normalise one recording's samples, sessions, laps and aggregate cadence in
 * place from a single recording-level source semantics decision.
 *
 * `sourceSemantics` must describe the original source field/unit (for example
 * `{ sourceUnit: 'strides/min', origin: 'fit-profile-running-cadence' }`).
 * With no semantics, values are preserved (conservative default). Repeated
 * calls are idempotent because raw values are retained on `sourceCadence` /
 * `*Raw` and reused when present.
 */
export function normaliseFitCadenceEvidence({
  activityType = null, samples = [], sessions = [], laps = [], aggregate = null,
  sourceSemantics = null, sourceUnit = null,
} = {}) {
  const semantics = cadenceSemanticsFor(activityType, sourceSemantics || (sourceUnit ? { sourceUnit } : null));
  const { kind, displayUnit } = semantics;
  if (kind !== 'running' || semantics.factor !== 2) {
    return {
      applied: false,
      kind,
      sourceUnit: semantics.sourceUnit,
      displayUnit,
      factor: 1,
    };
  }
  for (const sample of Array.isArray(samples) ? samples : []) {
    if (!sample || typeof sample !== 'object') continue;
    const priorRaw = sample.sourceCadence != null ? finiteCadence(sample.sourceCadence) : null;
    const raw = priorRaw != null ? priorRaw : finiteCadence(sample.cadence);
    if (raw == null) continue;
    sample.sourceCadence = roundCadence(raw, 3);
    sample.cadence = roundCadence(raw * 2, 1);
  }
  const normaliseSummary = (entry) => {
    if (!entry || typeof entry !== 'object') return;
    for (const key of ['avgCadence', 'maxCadence']) {
      const rawKey = `${key}Raw`;
      const priorRaw = entry[rawKey] != null ? finiteCadence(entry[rawKey]) : null;
      const raw = priorRaw != null ? priorRaw : finiteCadence(entry[key]);
      if (raw == null) continue;
      entry[rawKey] = roundCadence(raw, 3);
      entry[key] = roundCadence(raw * 2, 1);
    }
  };
  for (const session of Array.isArray(sessions) ? sessions : []) normaliseSummary(session);
  for (const lap of Array.isArray(laps) ? laps : []) normaliseSummary(lap);
  normaliseSummary(aggregate);
  return {
    applied: true,
    kind,
    sourceUnit: 'strides/min',
    displayUnit,
    factor: 2,
  };
}
