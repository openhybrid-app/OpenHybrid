// @ts-check
// =============================================================================
// M2 AUTHORING FORM FIELD CONVERSION
// (docs/design/advanced-programming-0.41/m2/src/set-plan-fields.js)
//
// Pure conversion between canonical v2 prescription fields and the isolated
// harness form values. Preserves every valid load/rep config (percentage,
// relative, absolute, inherited, prior, bodyweight, assisted, banded), keeps
// legacy reps text, and normalizes RIR/RPE effort entry to the canonical
// `{ rirMin, rirMax }` pair. No DOM, storage or production imports.
// =============================================================================
import {
  normalizeLoadTarget, normalizeRepTarget, normalizeEffortTarget,
  MAX_NAME, MAX_NOTE, MAX_SET_NOTE,
} from '../../m1/src/prescription/model.js';
import { formatEffortTarget } from '../../m1/src/progression/effort.js';
import { normalizeProgressionPolicy, normalizeDeloadRule, POLICY_METHODS } from '../../m1/src/progression/policy.js';
import { isValidId } from '../../m1/src/prescription/identity.js';

export const EFFORT_AUTHORING_MODES = Object.freeze(['rir', 'rpe']);
export const LOAD_TARGET_KINDS = Object.freeze([
  'absolute', 'trainingMaxPercent', 'oneRmPercent', 'percentOfSet', 'relativeToSet',
  'bodyweight', 'addedLoad', 'assisted', 'banded', 'previous', 'unspecified',
]);
export const SEGMENT_LOAD_KINDS = Object.freeze(['inherited', ...LOAD_TARGET_KINDS.filter((kind) => kind !== 'unspecified')]);
export const REP_TARGET_KINDS = Object.freeze(['fixed', 'range', 'amrap', 'legacy']);
export const GROUP_KINDS = Object.freeze(['superset', 'triSet', 'giantSet', 'circuit']);
export const POLICY_PRESETS = POLICY_METHODS;

const isBlank = (value) => value == null || String(value).trim() === '';
const num = (value) => (isBlank(value) ? NaN : Number(value));
const text = (value) => (value == null ? '' : String(value));
const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));

/** Convert a canonical RIR/RPE pair into form fields for either entry mode. */
export function effortFormValues(effort, mode = 'rir') {
  const normalized = normalizeEffortTarget(effort);
  const safeMode = EFFORT_AUTHORING_MODES.includes(mode) ? mode : 'rir';
  if (!normalized) return { effortMode: safeMode, effortMin: '', effortMax: '' };
  return safeMode === 'rpe'
    ? { effortMode: 'rpe', effortMin: String(normalized.rpeMin), effortMax: String(normalized.rpeMax) }
    : { effortMode: 'rir', effortMin: String(normalized.rirMin), effortMax: String(normalized.rirMax) };
}

/**
 * Parse one explicit RIR or RPE range entry into canonical `{ rirMin, rirMax }`.
 * RIR and RPE convert by RPE = 10 − RIR with the range endpoints swapped:
 * RIR 1–2 ↔ RPE 8–9.
 */
export function effortFromForm(values = {}, prefix = 'effort') {
  const modeKey = prefix === 'effort' ? 'effortMode' : `${prefix}Mode`;
  const minKey = prefix === 'effort' ? 'effortMin' : `${prefix}Min`;
  const maxKey = prefix === 'effort' ? 'effortMax' : `${prefix}Max`;
  const mode = values[modeKey] === 'rpe' ? 'rpe' : 'rir';
  const minRaw = values[minKey];
  const maxRaw = values[maxKey];
  if (isBlank(minRaw) && isBlank(maxRaw)) return { ok: true, target: null, issues: [] };
  if (isBlank(minRaw) || isBlank(maxRaw)) {
    return {
      ok: false, target: null,
      issues: [{ code: 'invalid-effort-target', field: prefix, message: `Enter both ${mode.toUpperCase()} range values, or leave both blank.` }],
    };
  }
  const candidate = mode === 'rpe'
    ? { rpeMin: num(minRaw), rpeMax: num(maxRaw) }
    : { rirMin: num(minRaw), rirMax: num(maxRaw) };
  const normalized = normalizeEffortTarget(candidate);
  if (!normalized) {
    return {
      ok: false, target: null,
      issues: [{
        code: 'invalid-effort-target', field: prefix,
        message: mode === 'rpe'
          ? 'Enter a valid RPE range (6–10, half steps, min no higher than max) or switch to RIR.'
          : 'Enter a valid RIR range (0–4, half steps, min no higher than max) or switch to RPE.',
      }],
    };
  }
  return {
    ok: true,
    target: { rirMin: normalized.rirMin, rirMax: normalized.rirMax },
    issues: [],
  };
}

/** Toggle entry convention while keeping the intended canonical effort. */
export function switchEffortInputMode(values = {}, nextMode = 'rir', prefix = 'effort') {
  const modeKey = prefix === 'effort' ? 'effortMode' : `${prefix}Mode`;
  const minKey = prefix === 'effort' ? 'effortMin' : `${prefix}Min`;
  const maxKey = prefix === 'effort' ? 'effortMax' : `${prefix}Max`;
  const mode = EFFORT_AUTHORING_MODES.includes(nextMode) ? nextMode : 'rir';
  const parsed = effortFromForm(values, prefix);
  if (parsed.ok) {
    const next = effortFormValues(parsed.target, mode);
    return { ...values, [modeKey]: next.effortMode, [minKey]: next.effortMin, [maxKey]: next.effortMax };
  }
  // Keep the user's in-progress text rather than silently replacing it; the
  // next Apply/validate still reports the invalid range alongside the new mode.
  return { ...values, [modeKey]: mode };
}

export function formatEffortForDisplay(effort) {
  return formatEffortTarget(effort) || '';
}

/** Convert a canonical load target (or null inherited segment load) to fields. */
export function loadFormValues(load, { allowInherited = false } = {}) {
  const base = {
    loadKind: allowInherited ? 'inherited' : 'unspecified',
    loadKg: '', loadPercent: '', loadRefSetId: '', loadAssistKg: '', loadBand: '',
    loadResistanceKg: '', loadTrainingMaxId: '', loadRelativeMode: 'kg', loadRelativeValue: '',
    loadFallback: 'unspecified',
  };
  if (!load || typeof load !== 'object') return base;
  const kind = String(load.kind || 'unspecified');
  if (kind === 'unspecified') return { ...base, loadKind: allowInherited ? 'inherited' : 'unspecified' };
  if (kind === 'absolute') return { ...base, loadKind: kind, loadKg: text(load.kg) };
  if (kind === 'addedLoad') return { ...base, loadKind: kind, loadKg: text(load.kg) };
  if (kind === 'trainingMaxPercent') {
    return { ...base, loadKind: kind, loadPercent: text(load.percent), loadTrainingMaxId: text(load.trainingMaxId) };
  }
  if (kind === 'oneRmPercent') return { ...base, loadKind: kind, loadPercent: text(load.percent) };
  if (kind === 'percentOfSet') {
    return { ...base, loadKind: kind, loadPercent: text(load.percent), loadRefSetId: text(load.refSetId) };
  }
  if (kind === 'relativeToSet') {
    const byKg = load.offsetKg != null;
    return {
      ...base, loadKind: kind, loadRefSetId: text(load.refSetId),
      loadRelativeMode: byKg ? 'kg' : 'percent',
      loadRelativeValue: text(byKg ? load.offsetKg : load.offsetPercent),
    };
  }
  if (kind === 'assisted') {
    return {
      ...base, loadKind: kind,
      loadAssistKg: load.assistKg != null ? text(load.assistKg) : '',
      loadBand: text(load.band),
    };
  }
  if (kind === 'banded') {
    return {
      ...base, loadKind: kind,
      loadBand: text(load.band),
      loadResistanceKg: load.resistanceKg != null ? text(load.resistanceKg) : '',
    };
  }
  if (kind === 'previous') {
    return { ...base, loadKind: kind, loadFallback: load.fallback === 'bodyweight' ? 'bodyweight' : 'unspecified' };
  }
  if (LOAD_TARGET_KINDS.includes(kind)) return { ...base, loadKind: kind };
  return base;
}

function candidateLoadFromValues(values, allowInherited) {
  const kind = values?.loadKind === 'inherited' && allowInherited ? 'inherited' : String(values?.loadKind || 'unspecified');
  if (kind === 'inherited') return { inherited: true, candidate: null };
  if (kind === 'unspecified') return { candidate: { kind: 'unspecified' } };
  if (kind === 'absolute') return { candidate: { kind, kg: num(values.loadKg) } };
  if (kind === 'addedLoad') return { candidate: { kind, kg: num(values.loadKg) } };
  if (kind === 'trainingMaxPercent') {
    return {
      candidate: {
        kind, percent: num(values.loadPercent),
        ...(!isBlank(values.loadTrainingMaxId) ? { trainingMaxId: String(values.loadTrainingMaxId).trim() } : {}),
      },
    };
  }
  if (kind === 'oneRmPercent') return { candidate: { kind, percent: num(values.loadPercent) } };
  if (kind === 'percentOfSet') {
    return { candidate: { kind, refSetId: String(values.loadRefSetId || '').trim(), percent: num(values.loadPercent) } };
  }
  if (kind === 'relativeToSet') {
    const mode = values.loadRelativeMode === 'percent' ? 'percent' : 'kg';
    return {
      candidate: {
        kind, refSetId: String(values.loadRefSetId || '').trim(),
        ...(mode === 'percent'
          ? { offsetPercent: num(values.loadRelativeValue) }
          : { offsetKg: num(values.loadRelativeValue) }),
      },
    };
  }
  if (kind === 'bodyweight') return { candidate: { kind } };
  if (kind === 'assisted') {
    if (!isBlank(values.loadAssistKg)) return { candidate: { kind, assistKg: num(values.loadAssistKg) } };
    if (!isBlank(values.loadBand)) return { candidate: { kind, band: String(values.loadBand).trim() } };
    return { candidate: { kind } };
  }
  if (kind === 'banded') {
    return {
      candidate: {
        kind,
        ...(!isBlank(values.loadBand) ? { band: String(values.loadBand).trim() } : {}),
        ...(!isBlank(values.loadResistanceKg) ? { resistanceKg: num(values.loadResistanceKg) } : {}),
      },
    };
  }
  if (kind === 'previous') {
    return { candidate: { kind, fallback: values.loadFallback === 'bodyweight' ? 'bodyweight' : 'unspecified' } };
  }
  return { candidate: { kind } };
}

/** Convert form fields to a validated canonical load target. */
export function loadTargetFromForm(values = {}, options = {}) {
  const allowInherited = options.allowInherited === true;
  const kind = values?.loadKind === 'inherited' && allowInherited ? 'inherited' : String(values?.loadKind || 'unspecified');
  if (kind === 'assisted' && !isBlank(values.loadAssistKg) && !isBlank(values.loadBand)) {
    return {
      ok: false, load: null,
      issues: [{
        code: 'invalid-load-target', field: 'load',
        message: 'Use either assist kg or a band for an assisted set, not both.',
      }],
    };
  }
  const resolved = candidateLoadFromValues(values, allowInherited);
  if (resolved.inherited) {
    const existing = options.existingLoad;
    const load = existing && typeof existing === 'object' && existing.kind === 'unspecified' ? { kind: 'unspecified' } : null;
    return { ok: true, load, issues: [] };
  }
  const normalized = normalizeLoadTarget(resolved.candidate);
  if (!normalized) {
    return {
      ok: false, load: null,
      issues: [{
        code: allowInherited ? 'invalid-segment-load' : 'invalid-load-target',
        field: 'load',
        message: allowInherited
          ? 'Choose a valid segment load target, or Inherit from parent.'
          : 'Enter a valid load target for the selected type.',
      }],
    };
  }
  return { ok: true, load: normalized, issues: [] };
}

export function repTargetToForm(reps) {
  const base = { repsKind: 'fixed', reps: '', repsMin: '', repsMax: '', repsCap: '', repsText: '' };
  if (!reps || typeof reps !== 'object') return base;
  if (reps.kind === 'fixed') return { ...base, repsKind: 'fixed', reps: text(reps.reps) };
  if (reps.kind === 'range') return { ...base, repsKind: 'range', repsMin: text(reps.min), repsMax: text(reps.max) };
  if (reps.kind === 'amrap') {
    return { ...base, repsKind: 'amrap', repsMin: text(reps.min), repsCap: reps.cap != null ? text(reps.cap) : '' };
  }
  if (reps.kind === 'legacy') return { ...base, repsKind: 'legacy', repsText: text(reps.text) };
  return base;
}

export function repTargetFromForm(values = {}) {
  const kind = String(values.repsKind || 'fixed');
  let candidate;
  if (kind === 'fixed') candidate = { kind, reps: num(values.reps) };
  else if (kind === 'range') candidate = { kind, min: num(values.repsMin), max: num(values.repsMax) };
  else if (kind === 'amrap') {
    candidate = {
      kind, min: num(values.repsMin),
      ...(!isBlank(values.repsCap) ? { cap: num(values.repsCap) } : { cap: null }),
    };
  } else if (kind === 'legacy') candidate = { kind, text: String(values.repsText || '') };
  else candidate = { kind };
  const normalized = normalizeRepTarget(candidate);
  if (!normalized) return { ok: false, target: null, issues: [{ code: 'missing-reps', field: 'reps', message: 'Enter a valid rep target.' }] };
  return { ok: true, target: normalized, issues: [] };
}

export function structureOptionForm(set) {
  const opts = set?.structureOptions && typeof set.structureOptions === 'object' ? set.structureOptions : {};
  return {
    structureDropMode: typeof opts.dropMode === 'string' ? opts.dropMode : '',
    structureRestPauseSeconds: opts.restPauseSeconds != null ? String(opts.restPauseSeconds) : '',
    structureMyoMiniSetTarget: opts.myoMiniSetTarget != null ? String(opts.myoMiniSetTarget) : '',
    structureClusterRestSec: opts.clusterRestSec != null ? String(opts.clusterRestSec) : '',
    structureClusterRepsPerSegment: Array.isArray(opts.clusterRepsPerSegment) ? opts.clusterRepsPerSegment.join(', ') : '',
  };
}

const STRUCTURE_FIELDS = [
  'structureDropMode', 'structureRestPauseSeconds', 'structureMyoMiniSetTarget',
  'structureClusterRestSec', 'structureClusterRepsPerSegment',
];

function policyJsonFrom(policy) {
  return policy && typeof policy === 'object' ? JSON.stringify(policy, null, 2) : '';
}

function policyFromJsonField(raw, field, label) {
  if (isBlank(raw)) return { ok: true, value: null, issues: [] };
  let parsed;
  try {
    parsed = JSON.parse(String(raw));
  } catch {
    return { ok: false, value: null, issues: [{ code: 'invalid-policy', field, message: `${label} must be valid JSON.` }] };
  }
  const normalized = normalizeProgressionPolicy(parsed);
  if (!normalized) {
    return { ok: false, value: null, issues: [{ code: 'invalid-policy', field, message: `Choose a valid ${label.toLowerCase()} (preset and field ranges).` }] };
  }
  return { ok: true, value: normalized, issues: [] };
}

/** Convert per-set detail form values into an `update-set` patch, preserving types. */
export function setPatchFromForm(values = {}, existingSet = null) {
  const issues = [];
  const patch = { class: values.class, shape: values.shape };
  const loadResult = loadTargetFromForm(values, { allowInherited: false, existingLoad: existingSet?.load });
  if (!loadResult.ok) issues.push(...loadResult.issues);
  else patch.load = loadResult.load;

  if (values.shape === 'reps') {
    const repsResult = repTargetFromForm(values);
    if (!repsResult.ok) issues.push(...repsResult.issues);
    else patch.reps = repsResult.target;
    if (existingSet?.shape !== 'reps') { patch.durationSec = null; patch.distanceM = null; }
  } else if (values.shape === 'time') {
    patch.reps = null; patch.distanceM = null;
    patch.durationSec = num(values.durationSec);
  } else if (values.shape === 'distance') {
    patch.reps = null; patch.durationSec = null;
    patch.distanceM = num(values.distanceM);
  }
  patch.restSec = isBlank(values.restSec) ? null : num(values.restSec);
  patch.tempo = isBlank(values.tempo) ? null : String(values.tempo).trim();
  const effortResult = effortFromForm(values);
  if (!effortResult.ok) issues.push(...effortResult.issues);
  else patch.effort = effortResult.target;
  patch.progressionRole = isBlank(values.progressionRole) ? null : values.progressionRole;
  patch.progressionEligible = isBlank(values.progressionEligible) ? null : values.progressionEligible === 'true';
  patch.note = isBlank(values.note) ? null : String(values.note);
  if ('progressionJson' in values) {
    const policy = policyFromJsonField(values.progressionJson, 'progression', 'Set progression policy');
    if (!policy.ok) issues.push(...policy.issues);
    else patch.progression = policy.value;
  } else if (existingSet?.progression != null) {
    patch.progression = clone(existingSet.progression);
  }
  const structuredClass = ['drop', 'restPause', 'myoRep', 'cluster'].includes(String(values.class));
  if (structuredClass) {
    if (STRUCTURE_FIELDS.some((key) => key in values)) {
      const options = {};
      if (!isBlank(values.structureDropMode)) options.dropMode = String(values.structureDropMode);
      if (!isBlank(values.structureRestPauseSeconds)) options.restPauseSeconds = num(values.structureRestPauseSeconds);
      if (!isBlank(values.structureMyoMiniSetTarget)) options.myoMiniSetTarget = num(values.structureMyoMiniSetTarget);
      if (!isBlank(values.structureClusterRestSec)) options.clusterRestSec = num(values.structureClusterRestSec);
      if (!isBlank(values.structureClusterRepsPerSegment)) {
        options.clusterRepsPerSegment = String(values.structureClusterRepsPerSegment)
          .split(/[,;\s]+/).filter(Boolean).map(num);
      }
      patch.structureOptions = Object.keys(options).length ? options : null;
    } else if (existingSet?.structureOptions != null) {
      patch.structureOptions = clone(existingSet.structureOptions);
    }
  } else if (existingSet?.structureOptions != null) {
    patch.structureOptions = null;
  }
  if (issues.length) return { ok: false, patch: null, issues };
  return { ok: true, patch, issues: [] };
}

/** Convert complete set values for the detail form, including effort mode. */
export function setFormValuesFor(set, options = {}) {
  const effortMode = options.effortMode === 'rpe' ? 'rpe' : 'rir';
  const load = loadFormValues(set?.load, { allowInherited: false });
  const reps = repTargetToForm(set?.reps);
  const effort = effortFormValues(set?.effort, effortMode);
  return {
    class: set?.class || 'working',
    shape: set?.shape || 'reps',
    ...load,
    ...reps,
    ...effort,
    ...structureOptionForm(set),
    progressionJson: policyJsonFrom(set?.progression),
    durationSec: set?.durationSec != null ? String(set.durationSec) : '',
    distanceM: set?.distanceM != null ? String(set.distanceM) : '',
    restSec: set?.restSec != null ? String(set.restSec) : '',
    tempo: set?.tempo || '',
    progressionRole: set?.progressionRole || '',
    progressionEligible: set?.progressionEligible === true ? 'true' : set?.progressionEligible === false ? 'false' : '',
    note: set?.note || '',
  };
}

/** Segment editor values (typed load + shape-aware target + note). */
export function segmentFormValuesFor(segment = {}, parentShape = 'reps') {
  const load = loadFormValues(segment?.load, { allowInherited: true });
  return {
    kind: segment?.kind || 'drop',
    ...load,
    ...repTargetToForm(segment?.reps),
    durationSec: segment?.durationSec != null ? String(segment.durationSec) : '',
    distanceM: segment?.distanceM != null ? String(segment.distanceM) : '',
    restBeforeSec: segment?.restBeforeSec != null ? String(segment.restBeforeSec) : '',
    note: segment?.note || '',
    parentShape,
  };
}

/** Convert segment editor values into an `update-segment` patch without losing typed loads. */
export function segmentPatchFromForm(values = {}, existingSegment = null, parentShape = values.parentShape || 'reps') {
  const issues = [];
  const patch = { kind: values.kind };
  const loadResult = loadTargetFromForm(values, {
    allowInherited: true,
    existingLoad: existingSegment?.load,
  });
  if (!loadResult.ok) issues.push(...loadResult.issues);
  else patch.load = loadResult.load;
  if (parentShape === 'reps') {
    const repsResult = repTargetFromForm(values);
    if (!repsResult.ok) issues.push(...repsResult.issues);
    else patch.reps = repsResult.target;
  } else if (parentShape === 'time') {
    patch.durationSec = num(values.durationSec);
  } else if (parentShape === 'distance') {
    patch.distanceM = num(values.distanceM);
  }
  patch.restBeforeSec = isBlank(values.restBeforeSec) ? null : num(values.restBeforeSec);
  patch.note = isBlank(values.note) ? null : String(values.note);
  if (issues.length) return { ok: false, patch: null, issues };
  return { ok: true, patch, issues: [] };
}

/** Complete block metadata editor values, preserving every model-authored block field. */
export function blockFormValuesFor(block = {}) {
  const effort = effortFormValues(block.effortTarget, 'rir');
  return {
    exerciseName: block.exerciseName || '',
    exerciseId: block.exerciseId || '',
    notes: block.notes || '',
    alternatives: Array.isArray(block.alternatives) ? block.alternatives.join(', ') : '',
    restSec: block.restSec != null ? String(block.restSec) : '',
    tempo: block.tempo || '',
    groupId: block.groupId || '',
    groupKind: block.groupKind || '',
    trainingMaxId: block.trainingMaxId || '',
    deloadRuleJson: block.deloadRule ? JSON.stringify(block.deloadRule, null, 2) : '',
    progressionJson: policyJsonFrom(block.progression),
    blockEffortMode: effort.effortMode,
    blockEffortMin: effort.effortMin,
    blockEffortMax: effort.effortMax,
  };
}

/** Validate block metadata form fields into an `update-block` patch. */
export function blockPatchFromForm(values = {}) {
  const issues = [];
  const patch = {};
  const name = String(values.exerciseName ?? '').trim();
  if (!name) issues.push({ code: 'invalid-exercise-name', field: 'exerciseName', message: 'Exercise name is required.' });
  else if (name.length > MAX_NAME) issues.push({ code: 'invalid-exercise-name', field: 'exerciseName', message: `Exercise name must be ${MAX_NAME} characters or fewer.` });
  else patch.exerciseName = name;
  const exerciseId = String(values.exerciseId ?? '').trim();
  if (!exerciseId || !/^[A-Za-z0-9_.-]{1,120}$/.test(exerciseId)) {
    issues.push({ code: 'invalid-exercise-id', field: 'exerciseId', message: 'Exercise ID is required and must be a simple token.' });
  } else patch.exerciseId = exerciseId;
  const notes = String(values.notes ?? '');
  if (notes.length > MAX_NOTE) issues.push({ code: 'invalid-notes', field: 'notes', message: `Notes must be ${MAX_NOTE} characters or fewer.` });
  patch.notes = isBlank(notes) ? null : notes;

  const alternatives = String(values.alternatives ?? '')
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (alternatives.length > 6) issues.push({ code: 'invalid-alternatives', field: 'alternatives', message: 'Add at most 6 alternatives.' });
  for (const item of alternatives) {
    if (item.length > MAX_NAME) issues.push({ code: 'invalid-alternatives', field: 'alternatives', message: `Each alternative must be ${MAX_NAME} characters or fewer.` });
  }
  patch.alternatives = alternatives.length ? alternatives : null;

  if (isBlank(values.restSec)) patch.restSec = null;
  else {
    const rest = Number(values.restSec);
    if (!Number.isInteger(rest) || rest < 0 || rest > 900) {
      issues.push({ code: 'invalid-rest', field: 'restSec', message: 'Rest must be a whole number between 0 and 900 seconds.' });
    } else patch.restSec = rest;
  }
  if (isBlank(values.tempo)) patch.tempo = null;
  else if (!/^\d-\d-\d$/.test(String(values.tempo).trim())) {
    issues.push({ code: 'invalid-tempo', field: 'tempo', message: 'Tempo must look like 2-1-2.' });
  } else patch.tempo = String(values.tempo).trim();

  if (isBlank(values.groupId)) patch.groupId = null;
  else {
    const groupId = String(values.groupId).trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(groupId)) {
      issues.push({ code: 'invalid-group-id', field: 'groupId', message: 'Group ID must be 1–40 letters, digits, underscores or hyphens.' });
    } else patch.groupId = groupId;
  }
  if (isBlank(values.groupKind)) patch.groupKind = null;
  else if (!GROUP_KINDS.includes(String(values.groupKind))) {
    issues.push({ code: 'invalid-group-kind', field: 'groupKind', message: 'Choose a valid group kind.' });
  } else patch.groupKind = String(values.groupKind);

  if (isBlank(values.trainingMaxId)) patch.trainingMaxId = null;
  else {
    const tmId = String(values.trainingMaxId).trim();
    if (!isValidId(tmId, 'tm')) issues.push({ code: 'invalid-training-max-id', field: 'trainingMaxId', message: 'Training max ID must look like tm_…' });
    else patch.trainingMaxId = tmId;
  }

  if ('deloadRuleJson' in values) {
    if (isBlank(values.deloadRuleJson)) patch.deloadRule = null;
    else {
      let parsed;
      try { parsed = JSON.parse(String(values.deloadRuleJson)); }
      catch { parsed = null; }
      const normalized = parsed == null ? null : normalizeDeloadRule(parsed);
      if (!normalized) issues.push({ code: 'invalid-deload-rule', field: 'deloadRule', message: 'Deload rule JSON is invalid for the block deload rule.' });
      else patch.deloadRule = normalized;
    }
  }

  if ('progressionJson' in values) {
    const policy = policyFromJsonField(values.progressionJson, 'progression', 'Block progression policy');
    if (!policy.ok) issues.push(...policy.issues);
    else patch.progression = policy.value;
  }

  if (['blockEffortMode', 'blockEffortMin', 'blockEffortMax'].some((key) => key in values)) {
    const effort = effortFromForm(values, 'blockEffort');
    if (!effort.ok) issues.push(...effort.issues);
    else patch.effortTarget = effort.target;
  }

  if (issues.length) return { ok: false, patch: null, issues };
  return { ok: true, patch, issues: [] };
}
