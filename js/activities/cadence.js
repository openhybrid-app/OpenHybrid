// @ts-check
// =============================================================================
// CADENCE SEMANTICS (js/activities/cadence.js)
//
// Garmin/FIT records running cadence as cycles per minute (one stride cycle =
// two foot strikes), while Garmin Connect and training UIs present steps per
// minute. Cycling cadence is already revolutions per minute, walking cadence
// is already steps per minute, and some exporters already write running
// cadence as steps per minute. Normalisation is therefore source- and
// activity-aware, never a blanket ×2: only running values in the stride-rate
// range are doubled, and the original value is retained alongside it.
// =============================================================================
export const CADENCE_STRIDE_MAX = 130;

const RUNNING_TYPES = new Set(['running', 'trail_running', 'treadmill_running']);
const CYCLING_TYPES = new Set(['cycling', 'indoor_cycling', 'mountain_biking']);
const WALKING_TYPES = new Set(['walking', 'hiking']);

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

/**
 * Normalise one stored cadence reading for display/analysis when it came from
 * a raw FIT/running stride-rate field. Values already at/above the stride
 * ceiling are assumed already normalised and are never doubled.
 * @param {unknown} value
 * @param {unknown} activityType
 * @returns {{ value:number|null, normalised:boolean, sourceValue:number|null, unit:string }}
 */
export function normaliseCadenceValue(value, activityType) {
  const n = Number(value);
  if (value == null || value === '' || !Number.isFinite(n)) {
    return { value: null, normalised: false, sourceValue: null, unit: cadenceUnitForActivity(activityType) };
  }
  const kind = cadenceKindForActivity(activityType);
  const unit = cadenceUnitForActivity(activityType);
  if (kind === 'running' && n > 0 && n <= CADENCE_STRIDE_MAX) {
    return {
      value: Math.round(n * 2 * 10) / 10,
      normalised: true,
      sourceValue: n,
      unit,
    };
  }
  return { value: n, normalised: false, sourceValue: n, unit };
}

/**
 * True when a legacy saved recording/stream predates cadence normalisation
 * (no explicit marker) and still has raw stride-range running values.
 * @param {any} recording
 * @param {unknown} activityType
 */
export function needsLegacyCadenceNormalisation(recording, activityType) {
  if (cadenceKindForActivity(activityType) !== 'running') return false;
  if (recording?.cadenceNormalization?.applied === true) return false;
  const source = String(recording?.source || '').toLowerCase();
  // FIT/Garmin summaries are the known stride-rate sources; other/user data
  // remains untouched unless it came through the FIT ingest path.
  return !source || source === 'fit' || source === 'fit-import' || source === 'garmin' || source === 'fit-history';
}

/**
 * Read a cadence value for display, normalising legacy raw FIT stride values
 * when the recording has no explicit normalisation marker.
 * @param {unknown} value
 * @param {unknown} activityType
 * @param {{ legacyNormalise?: boolean }} [options]
 */
export function displayCadenceValue(value, activityType, options = {}) {
  if (!options.legacyNormalise) {
    const n = Number(value);
    return value == null || value === '' || !Number.isFinite(n) ? null : n;
  }
  return normaliseCadenceValue(value, activityType).value;
}

/**
 * Normalise one stored day/week run session's cadence for display/analysis.
 * Only running sessions from FIT/Garmin imports can hold raw stride rates;
 * walking stays steps/min, cycling RPM is never touched and explicit
 * normalisation markers/already-high values pass through unchanged.
 * @param {any} run
 * @returns {number|null}
 */
export function storedRunCadence(run) {
  if (!run || typeof run !== 'object') return null;
  const raw = Number(run.avgCadence ?? run.cadence);
  if (run.avgCadence == null && run.cadence == null) return null;
  if (!Number.isFinite(raw) || raw <= 0) return null;
  if (run.type === 'walk') return raw;
  if (run.cadenceNormalization?.applied === true) return raw;
  const source = String(run.source || '').toLowerCase();
  const imported = !source || source === 'fit' || source === 'fit-import'
    || source === 'fit-history' || source === 'garmin' || source === 'garmin-json';
  if (!imported) return raw;
  return normaliseCadenceValue(raw, 'running').value;
}

/** Normalise one FIT recording's samples, sessions, laps and aggregate cadence in place. */
export function normaliseFitCadenceEvidence({ activityType, samples, sessions, laps, aggregate }) {
  const kind = cadenceKindForActivity(activityType);
  const unit = cadenceUnitForActivity(activityType);
  let applied = false;
  if (kind !== 'running') {
    return { applied: false, unit, kind, sourceUnit: unit, displayUnit: unit };
  }
  for (const sample of Array.isArray(samples) ? samples : []) {
    if (!sample || sample.cadence == null) continue;
    const n = Number(sample.cadence);
    if (!(n > 0 && n <= CADENCE_STRIDE_MAX)) continue;
    if (sample.sourceCadence == null) sample.sourceCadence = n;
    sample.cadence = Math.round(n * 2 * 10) / 10;
    applied = true;
  }
  const normaliseSummary = (entry) => {
    if (!entry || typeof entry !== 'object') return;
    for (const key of ['avgCadence', 'maxCadence']) {
      const n = Number(entry[key]);
      if (!(n > 0 && n <= CADENCE_STRIDE_MAX)) continue;
      if (entry[`${key}Raw`] == null) entry[`${key}Raw`] = n;
      entry[key] = Math.round(n * 2 * 10) / 10;
      applied = true;
    }
  };
  for (const session of Array.isArray(sessions) ? sessions : []) normaliseSummary(session);
  for (const lap of Array.isArray(laps) ? laps : []) normaliseSummary(lap);
  normaliseSummary(aggregate);
  return {
    applied,
    kind,
    sourceUnit: applied ? 'strides/min' : unit,
    displayUnit: unit,
    factor: applied ? 2 : 1,
  };
}
