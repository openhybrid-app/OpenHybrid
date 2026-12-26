// @ts-check
// =============================================================================
// CANONICAL PLAN PRODUCTION FACADE (js/progression/canonical-plan.js)
//
// Reads and deliberately converts/edits a program's single canonical v2
// prescription plan (`program.prescriptionPlan`). Legacy programs stay legacy
// until a user edit requires the structured plan; conversion is transactional
// on a clone and only committed by the caller after validation.
// =============================================================================
import {
  normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan,
  normalizeLegacyProgram, DAY_KEYS, MAX_SETS_PER_BLOCK, sanitizeText,
} from '../prescription/index.js';
import { applySetPlanOperation, createTemplateBlock, prepareSetPlanForSave, validateSetPlanDraft, SET_PLAN_TEMPLATES } from '../set-plan/set-plan-authoring.js';
import { isValidId, newUniqueId } from '../prescription/identity.js';
import { normalizeProgressionPolicy, normalizeDeloadRule, DEFAULT_POLICY_PRESET } from './policy.js';
import { deriveLegacyProgramMirror } from '../prescription/legacy.js';
import { parseLegacyRepTarget, normalizeRepTarget } from '../prescription/model.js';
import { normalizeEffortTarget } from '../progression/effort.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));

/** True when the program stores the canonical v2 prescription plan. */
export function hasCanonicalPlan(program) {
  return isRecord(program?.prescriptionPlan) && program.prescriptionPlan.version === 2;
}

/** True when a canonical plan passed strict validation. */
export function canonicalPlanIsValid(program) {
  if (!hasCanonicalPlan(program)) return false;
  return validateProgramPrescriptionPlan(program.prescriptionPlan).ok;
}

/**
 * Convert a legacy program into a canonical v2 plan *on a copy* for the given
 * week/day scope. Never mutates the input; conversion runs through the M1
 * read adapter so legacy target/deload/inline-description parity is preserved.
 * @param {any} program
 * @param {{ weekKey?: string|number, dayKey?: string|null, idFactory?: Function }} [options]
 */
export function buildCanonicalPlanFromLegacy(program, options = {}) {
  const weekKey = String(options.weekKey ?? '1');
  const adapted = normalizeLegacyProgram(program, { weekKey, dayKey: options.dayKey ?? null, idFactory: options.idFactory });
  if (!adapted.ok) return { ok: false, plan: null, error: adapted.errors?.[0]?.code || 'legacy-conversion-failed', adjustments: adapted.adjustments, errors: adapted.errors };
  // The adapter converts only the requested day (or all days when dayKey is
  // null). Editing one day still needs all other days represented; merge any
  // missing days from the program's legacy mirror when only one day converted.
  const out = clone(adapted.plan);
  for (const day of DAY_KEYS) {
    if (!Array.isArray(out.days[day])) out.days[day] = [];
  }
  // Policy/deload fields from the program (normalized, never invented).
  const planPolicy = normalizeProgressionPolicy(program?.prescriptionPlan?.progression ?? program?.progression);
  if (planPolicy) out.progression = planPolicy;
  if (program?.prescriptionPlan?.deloadRule) {
    const rule = normalizeDeloadRule(program.prescriptionPlan.deloadRule);
    if (rule) out.deloadRule = rule;
  } else if (program?.deloadRule) {
    const rule = normalizeDeloadRule(program.deloadRule);
    if (rule) out.deloadRule = rule;
  }
  const normalized = normalizeProgramPrescriptionPlan(out, { idFactory: options.idFactory });
  if (!normalized.ok) return { ok: false, plan: null, error: normalized.errors?.[0]?.code || 'plan-normalization-failed', adjustments: normalized.adjustments, errors: normalized.errors };
  return { ok: true, plan: normalized.plan, adjustments: normalized.adjustments, errors: [], weekKey };
}

/**
 * Prepare an edit of a program's canonical plan. If the program is legacy it is
 * converted into an independent plan object; the program itself is untouched.
 * @param {any} program
 * @param {{ weekKey?: string|number, dayKey?: string|null, idFactory?: Function }} [options]
 */
export function editableCanonicalPlan(program, options = {}) {
  if (hasCanonicalPlan(program)) {
    const check = validateProgramPrescriptionPlan(program.prescriptionPlan);
    if (!check.ok) return { ok: false, plan: null, error: check.errors?.[0]?.code || 'invalid-plan', adjustments: [], errors: check.errors };
    return { ok: true, plan: clone(program.prescriptionPlan), converted: false, adjustments: [], errors: [], weekKey: String(options.weekKey ?? '1') };
  }
  const built = buildCanonicalPlanFromLegacy(program, options);
  if (!built.ok) return { ok: false, plan: null, error: built.error, adjustments: built.adjustments || [], errors: built.errors || [] };
  return { ok: true, plan: built.plan, converted: true, adjustments: built.adjustments || [], errors: [], weekKey: built.weekKey };
}

/**
 * Commit a validated canonical plan onto the program. This is the ONLY writer
 * of program.prescriptionPlan. Keeps schedule day names in sync for legacy
 * schedule/calendar readers and removes the redundant legacy prescription
 * sidecar so there is one writable prescription authority.
 * @param {any} program
 * @param {any} plan
 * @param {{ conversionReport?: any }} [options]
 */
export function commitCanonicalPlan(program, plan, options = {}) {
  if (!program || !isRecord(program)) return { ok: false, error: 'invalid-program' };
  const prepared = prepareSetPlanForSave(plan);
  if (!prepared.ok) return { ok: false, error: prepared.issues?.[0]?.code || 'invalid-plan', issues: prepared.issues, plan: null };
  const next = clone(prepared.plan);
  // Keep phase/deload week cadence owned by the existing week modifier map.
  program.prescriptionPlan = next;
  delete program.prescriptions;
  if (Array.isArray(program.weekOverrides)) program.weekOverrides = [];
  else if (isRecord(program.weekOverrides)) delete program.weekOverrides;
  syncLegacyDayNames(program, next);
  if (options.conversionReport) program.prescriptionPlanConversion = clone(options.conversionReport);
  return { ok: true, plan: next, issueCount: 0 };
}

/**
 * Remove redundant legacy prescription mirrors while keeping day schedule
 * names current. Legacy weeklyVolModifiers remain phase/deload metadata.
 */
export function syncLegacyDayNames(program, plan) {
  if (!program || !plan || !isRecord(program.days)) return;
  for (const day of DAY_KEYS) {
    const blocks = Array.isArray(plan.days?.[day]) ? plan.days[day] : [];
    const dayObj = isRecord(program.days[day]) ? program.days[day] : (program.days[day] = { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] });
    const names = [];
    for (const block of blocks) {
      const name = String(block.exerciseName || '').trim();
      if (!name) continue;
      const count = names.filter((item) => item === name).length;
      names.push(count === 0 ? name : `${name} · Block ${count + 1}`);
    }
    dayObj.lifts = names;
  }
}

/**
 * Find canonical blocks for one exercise key (by blockId, exercise name, or
 * repeated display key like "Bench Press · Block 2").
 * @param {any} plan
 * @param {string} dayKey
 * @param {{ blockId?: string|null, liftName?: string, blockIndex?: number|null }} selector
 */
export function findCanonicalBlocks(plan, dayKey, selector = {}) {
  const blocks = Array.isArray(plan?.days?.[dayKey]) ? plan.days[dayKey] : [];
  if (selector.blockId) return blocks.filter((block) => block.blockId === selector.blockId);
  const raw = String(selector.liftName || '');
  if (!raw) return [];
  const match = raw.match(/^(.*?)\s+·\s+Block\s+(\d+)$/i);
  const baseName = match ? match[1].trim() : raw.trim();
  const blockNumber = match ? Number(match[2]) : null;
  const matching = [];
  for (const block of blocks) {
    const displayName = String(block.exerciseName || '').trim();
    if (displayName !== baseName && displayName !== raw.trim()) continue;
    matching.push(block);
  }
  if (match && Number.isInteger(blockNumber) && blockNumber >= 2) return matching.slice(blockNumber - 1, blockNumber);
  return matching;
}

/** Legacy display key for a repeated block occurrence within its day. */
export function liftKeyForBlock(plan, dayKey, block) {
  const blocks = Array.isArray(plan?.days?.[dayKey]) ? plan.days[dayKey] : [];
  const name = String(block?.exerciseName || '').trim();
  const same = blocks.filter((candidate) => String(candidate?.exerciseName || '').trim() === name);
  const index = same.findIndex((candidate) => candidate.blockId === block.blockId);
  return index > 0 ? `${name} · Block ${index + 1}` : name;
}

/**
 * Ensure a chosen exercise has a canonical block on the requested day; returns
 * the block id (existing when present). Legacy conversion happens on a copy
 * passed in by the caller (the plan already editable).
 */
export function ensureExerciseBlock(plan, dayKey, { exerciseId, exerciseName, templateId = 'straight', parameters = {}, idFactory }) {
  const blocks = Array.isArray(plan.days?.[dayKey]) ? plan.days[dayKey] : (plan.days[dayKey] = []);
  const found = blocks.find((block) => block.exerciseId === exerciseId || block.exerciseName === exerciseName);
  if (found) return { ok: true, blockId: found.blockId, created: false, plan };
  const used = new Set();
  for (const day of DAY_KEYS) for (const block of plan.days?.[day] || []) {
    if (block.blockId) used.add(block.blockId);
    for (const set of block.sets || []) {
      if (set.setId) used.add(set.setId);
      for (const segment of set.segments || []) if (segment.segmentId) used.add(segment.segmentId);
    }
  }
  const built = createTemplateBlock({
    templateId, exerciseId, exerciseName, parameters,
    usedIds: used, idFactory, timestamp: 0,
  });
  if (!built.ok) return { ok: false, error: built.errors?.[0]?.message || 'Could not create set plan', errors: built.errors, plan };
  blocks.push(built.block);
  return { ok: true, blockId: built.blockId, created: true, plan };
}

/**
 * Apply one authoring operation to a plan clone. Returns a structured result;
 * never mutates the input plan.
 */
export function applyPlanEdit(plan, operation, options = {}) {
  const result = applySetPlanOperation(plan, operation, options);
  if (!result.ok) return { ok: false, plan: plan, issues: result.issues || [], issueCount: result.issueCount || (result.issues || []).length };
  const prepared = prepareSetPlanForSave(result.plan);
  if (!prepared.ok) return { ok: false, plan: plan, issues: prepared.issues || [], issueCount: prepared.issues?.length || 1 };
  return { ...result, ok: true, plan: prepared.plan };
}

/**
 * Validate a plan edit without saving (used by the builder Save/Cancel flow).
 */
export function validatePlanEdit(plan) {
  const draft = validateSetPlanDraft(plan);
  const strict = validateProgramPrescriptionPlan(plan);
  return {
    ok: draft.ok && strict.ok,
    issues: draft.issues,
    errors: strict.errors,
  };
}

/** Update plan-level progression policy / deload rule (clone-safe). */
export function planWithPolicy(plan, patch = {}) {
  const next = clone(plan);
  if (Object.prototype.hasOwnProperty.call(patch, 'progression')) {
    if (patch.progression == null) delete next.progression;
    else {
      const policy = normalizeProgressionPolicy(patch.progression);
      if (!policy) return { ok: false, error: 'invalid-progression-policy', plan: plan };
      next.progression = policy;
    }
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'deloadRule')) {
    if (patch.deloadRule == null) delete next.deloadRule;
    else {
      const rule = normalizeDeloadRule(patch.deloadRule);
      if (!rule) return { ok: false, error: 'invalid-deload-rule', plan: plan };
      next.deloadRule = rule;
    }
  }
  return { ok: true, plan: next };
}

/** Non-authoritative legacy export/reader mirror for diagnostics/exports. */
export function canonicalPlanLegacyMirror(plan) {
  return deriveLegacyProgramMirror(plan);
}

/** Canonical v2 summary for program lists/headers. */
export function canonicalPlanSummary(plan) {
  if (!isRecord(plan) || plan.version !== 2 || !isRecord(plan.days)) return null;
  let blocks = 0;
  let sets = 0;
  let structures = 0;
  const exercises = new Set();
  for (const day of DAY_KEYS) {
    for (const block of plan.days[day] || []) {
      blocks += 1;
      if (block.exerciseId) exercises.add(block.exerciseId);
      for (const set of block.sets || []) {
        sets += 1;
        if (Array.isArray(set.segments) && set.segments.length) structures += 1;
      }
    }
  }
  return { blocks, sets, structuredSets: structures, exercises: exercises.size };
}

const STYLE_TO_PRESET = Object.freeze({
  double: 'double', linear: 'linear', 'rep-first': 'rep', rep: 'rep',
  autoregulated: 'autoregulated', manual: 'manual', triple: 'triple', percentage: 'percentage',
  'training-max': 'training-max', 'top-set-backoff': 'top-set-backoff',
  'volume-accumulation': 'volume-accumulation', time: 'time', distance: 'distance',
  bodyweight: 'bodyweight', 'weighted-calisthenics': 'weighted-calisthenics', assisted: 'assisted',
});

/** Resolve the exact block keyed by a day/lift display key (base or · Block N). */
export function findCanonicalBlockForLiftKey(plan, dayKey, liftKey) {
  const blocks = Array.isArray(plan?.days?.[dayKey]) ? plan.days[dayKey] : [];
  const raw = String(liftKey || '');
  const match = raw.match(/^(.*?)\s+·\s+Block\s+(\d+)$/i);
  const base = (match ? match[1] : raw).trim();
  const occurrence = match ? Math.max(1, Number(match[2])) : 1;
  const matching = blocks.filter((block) => String(block?.exerciseName || '').trim() === base);
  return matching[occurrence - 1] || null;
}

function collectPlanIds(plan) {
  const used = new Set();
  for (const day of DAY_KEYS) for (const block of plan?.days?.[day] || []) {
    if (block?.blockId) used.add(block.blockId);
    for (const set of block?.sets || []) {
      if (set?.setId) used.add(set.setId);
      for (const segment of set?.segments || []) if (segment?.segmentId) used.add(segment.segmentId);
    }
  }
  return used;
}

function loadTargetFromTargetPatch(patch = {}, existing = null) {
  if (patch.loadTarget && typeof patch.loadTarget === 'object') return clone(patch.loadTarget);
  if (patch.percent != null && patch.percent !== '') {
    const percent = Number(patch.percent);
    if (Number.isFinite(percent) && percent > 0 && percent <= 150) {
      return { kind: 'trainingMaxPercent', percent: Math.round(percent * 100) / 100, ...(patch.trainingMaxId ? { trainingMaxId: patch.trainingMaxId } : {}) };
    }
  }
  const mode = String(patch.loadMode || '');
  if (mode === 'bodyweight' || patch.bw === true) return { kind: 'bodyweight' };
  if (mode === 'assisted') {
    if (patch.assistKg != null && patch.assistKg !== '' && Number.isFinite(Number(patch.assistKg))) {
      return { kind: 'assisted', assistKg: Math.max(0, Math.round(Number(patch.assistKg) * 100) / 100) };
    }
    if (['L', 'M', 'H'].includes(String(patch.band || ''))) return { kind: 'assisted', band: String(patch.band) };
    return existing || { kind: 'assisted', assistKg: 0 };
  }
  if (mode === 'banded') {
    const band = ['L', 'M', 'H'].includes(String(patch.band || '')) ? String(patch.band) : (existing?.band || 'M');
    return { kind: 'banded', band };
  }
  const weight = patch.weight === '' || patch.weight == null ? null : Number(patch.weight);
  if (Number.isFinite(weight) && weight > 0) {
    return { kind: existing?.kind === 'addedLoad' && mode !== 'bodyweight' ? 'addedLoad' : 'absolute', kg: Math.round(weight * 100) / 100 };
  }
  if (existing?.kind === 'trainingMaxPercent' && patch.percent !== undefined && (patch.percent == null || patch.percent === '')) {
    return { kind: 'unspecified' };
  }
  return { kind: 'unspecified' };
}

function repTargetFromPatch(patch = {}, existing = null) {
  if (patch.targetReps && typeof patch.targetReps === 'object') {
    const normalized = normalizeRepTarget(patch.targetReps);
    if (normalized) return normalized;
  }
  if (patch.reps !== undefined) {
    const text = String(patch.reps ?? '').trim();
    if (!text) return existing;
    const parsed = parseLegacyRepTarget(text);
    return parsed || existing || { kind: 'fixed', reps: 5 };
  }
  return existing || { kind: 'fixed', reps: 8 };
}

function shapeFieldsFor(shape, patch, existing = {}) {
  if (shape === 'time') {
    const sec = Number(patch.sec ?? patch.durationSec ?? existing.durationSec ?? 30);
    return { reps: null, durationSec: Number.isFinite(sec) && sec > 0 ? Math.min(86400, Math.round(sec)) : 30, distanceM: null };
  }
  if (shape === 'distance') {
    const dist = Number(patch.dist ?? patch.distanceM ?? existing.distanceM ?? 20);
    return { reps: null, durationSec: null, distanceM: Number.isFinite(dist) && dist > 0 ? Math.min(100000, Math.round(dist * 100) / 100) : 20 };
  }
  return { reps: repTargetFromPatch(patch, existing.reps || null), durationSec: null, distanceM: null };
}

function cloneSetForAddedRow(source, used) {
  const copy = clone(source) || { class: 'working', shape: 'reps', load: { kind: 'unspecified' }, reps: { kind: 'fixed', reps: 8 } };
  copy.setId = newUniqueId('pxs', used, { timestamp: 0, suffix: `ui${used.size}` });
  used.add(copy.setId);
  if (Array.isArray(copy.segments)) {
    copy.segments = copy.segments.map((segment, index) => {
      const segmentId = newUniqueId('pxg', used, { timestamp: 0, suffix: `ui${used.size}${index}` });
      used.add(segmentId);
      return { ...segment, segmentId, order: index };
    });
  }
  return copy;
}

/**
 * Apply the target sheet's fields to one canonical exercise block (immutable
 * result). Handles simple straight sets as well as keeping existing structured
 * roles/segments valid when the athlete edits reps/load/rest/effort metadata.
 */
export function applyTargetPatchToCanonicalPlan(plan, options = {}) {
  const dayKey = String(options.dayKey || '');
  const liftKey = String(options.liftKey || '');
  const patch = isRecord(options.patch) ? options.patch : {};
  if (!DAY_KEYS.includes(dayKey) || !liftKey) return { ok: false, error: 'invalid-scope', plan };
  const next = clone(plan);
  if (!Array.isArray(next.days?.[dayKey])) next.days = { ...(next.days || {}), [dayKey]: [] };
  let block = findCanonicalBlockForLiftKey(next, dayKey, liftKey);
  let created = false;
  if (!block) {
    const name = liftKey.replace(/\s+·\s+Block\s+\d+$/i, '').trim().slice(0, 80);
    block = {
      blockId: newUniqueId('pxb', collectPlanIds(next), { timestamp: 0, suffix: `ui${collectPlanIds(next).size}` }),
      exerciseId: options.exerciseId || `custom:${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      exerciseName: name,
      sets: [],
      copiedFrom: { kind: 'new', sourceId: null },
    };
    next.days[dayKey].push(block);
    created = true;
  }
  const used = collectPlanIds(next);
  const existingType = String(patch.mode || 'reps');
  const shape = existingType === 'time' ? 'time' : existingType === 'distance' ? 'distance' : 'reps';
  const sets = Array.isArray(block.sets) ? block.sets : [];
  if (!sets.length) {
    return { ok: false, error: 'empty-block', plan };
  }
  const desiredWork = Number.isFinite(Number(patch.sets)) && Number(patch.sets) > 0
    ? Math.max(1, Math.min(MAX_SETS_PER_BLOCK, Math.round(Number(patch.sets))))
    : null;
  // Remove surplus non-warm-up sets from the end when reducing the count.
  let nonWarm = sets.filter((set) => set.class !== 'warmup');
  if (desiredWork != null && nonWarm.length > desiredWork) {
    let toRemove = nonWarm.length - desiredWork;
    for (let i = block.sets.length - 1; i >= 0 && toRemove > 0; i -= 1) {
      if (block.sets[i].class === 'warmup') continue;
      block.sets.splice(i, 1);
      toRemove -= 1;
    }
  }
  nonWarm = block.sets.filter((set) => set.class !== 'warmup');
  if (desiredWork != null && nonWarm.length < desiredWork) {
    const templateSource = nonWarm[nonWarm.length - 1] || block.sets[block.sets.length - 1];
    let add = desiredWork - nonWarm.length;
    while (add > 0 && block.sets.length < MAX_SETS_PER_BLOCK) {
      block.sets.push(cloneSetForAddedRow(templateSource || {
        class: 'working', shape: 'reps', load: { kind: 'unspecified' }, reps: { kind: 'fixed', reps: 8 },
      }, used));
      add -= 1;
    }
  }
  // Update fields on all working (non-warmup) sets. Warm-ups keep their own
  // ramp loads unless the athlete changes the shape.
  const existingLoad = nonWarm[0]?.load || null;
  const loadTarget = patch.loadTarget !== undefined || patch.percent !== undefined || patch.weight !== undefined
    || patch.loadMode !== undefined || patch.bw !== undefined || patch.band !== undefined || patch.assistKg !== undefined
    ? loadTargetFromTargetPatch(patch, existingLoad)
    : null;
  const effortTouched = ['targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax'].some((key) => Object.prototype.hasOwnProperty.call(patch, key));
  const effortTarget = effortTouched ? normalizeEffortTarget(patch) : null;
  const tempoTouched = Object.prototype.hasOwnProperty.call(patch, 'tempo');
  const tempo = tempoTouched ? String(patch.tempo || '').trim() : null;
  const restTouched = Object.prototype.hasOwnProperty.call(patch, 'restSec');
  const restSec = restTouched ? (patch.restSec == null || patch.restSec === '' ? null : Math.max(0, Math.min(900, Math.round(Number(patch.restSec))))) : null;
  for (const set of block.sets) {
    if (set.class === 'warmup') {
      if (patch.mode !== undefined) {
        const sf = shapeFieldsFor(shape, patch, set);
        if (shape !== 'reps') { set.reps = null; set.durationSec = sf.durationSec; set.distanceM = sf.distanceM; }
        else { set.reps = sf.reps; set.durationSec = null; set.distanceM = null; }
        set.shape = shape;
      }
      continue;
    }
    set.shape = shape;
    const sf = shapeFieldsFor(shape, patch, set);
    set.reps = sf.reps;
    set.durationSec = sf.durationSec;
    set.distanceM = sf.distanceM;
    if (loadTarget) set.load = clone(loadTarget);
    if (effortTouched) set.effort = effortTarget ? { rirMin: effortTarget.rirMin, rirMax: effortTarget.rirMax } : null;
    if (restTouched) set.restSec = restSec;
    if (tempoTouched) set.tempo = tempo && /^\d-\d-\d$/.test(tempo) ? tempo : null;
    if (patch.effortTarget !== undefined) {
      const effort = patch.effortTarget == null ? null : normalizeEffortTarget(patch.effortTarget);
      set.effort = effort ? { rirMin: effort.rirMin, rirMax: effort.rirMax } : null;
    }
    if (Array.isArray(set.segments) && set.segments.length) {
      // Keep segment shapes coherent with the parent when shape changes.
      for (const segment of set.segments) {
        if (shape === 'reps') {
          segment.reps = segment.reps || clone(set.reps);
          segment.durationSec = null;
          segment.distanceM = null;
        } else if (shape === 'time') {
          segment.reps = null;
          segment.durationSec = segment.durationSec ?? Number(set.durationSec ?? 30);
          segment.distanceM = null;
        } else {
          segment.reps = null;
          segment.durationSec = null;
          segment.distanceM = segment.distanceM ?? Number(set.distanceM ?? 20);
        }
      }
    }
  }
  if (patch.notes !== undefined) block.notes = sanitizeText(patch.notes, 240) || null;
  if (patch.alternatives !== undefined) {
    const list = Array.isArray(patch.alternatives)
      ? patch.alternatives
      : String(patch.alternatives || '').split(/[,;\n]+/);
    const clean = [];
    for (const item of list) {
      const name = sanitizeText(item, 80);
      if (name && !clean.includes(name)) clean.push(name);
      if (clean.length >= 6) break;
    }
    block.alternatives = clean.length ? clean : null;
  }
  if (patch.groupId !== undefined) {
    const group = String(patch.groupId || '').trim();
    block.groupId = /^[A-Za-z0-9_-]{1,40}$/.test(group) ? group : null;
  }
  if (patch.progressionStyle !== undefined) {
    if (patch.progressionStyle == null || patch.progressionStyle === '') block.progression = null;
    else {
      const policy = normalizeProgressionPolicy(patch.progressionStyle);
      if (!policy) return { ok: false, error: 'invalid-progression-policy', plan };
      block.progression = policy;
    }
  }
  if (patch.deloadRule !== undefined) {
    if (patch.deloadRule == null) block.deloadRule = null;
    else {
      const rule = normalizeDeloadRule(patch.deloadRule);
      if (!rule) return { ok: false, error: 'invalid-deload-rule', plan };
      block.deloadRule = rule;
    }
  }
  if (patch.trainingMaxId !== undefined) block.trainingMaxId = patch.trainingMaxId || null;
  block.sets.forEach((set, index) => { set.order = index; });
  const prepared = prepareSetPlanForSave(next);
  if (!prepared.ok) return { ok: false, error: prepared.issues?.[0]?.code || 'invalid-plan', issues: prepared.issues, plan };
  return { ok: true, plan: prepared.plan, blockId: block.blockId, created };
}

/** Update the plan-level progression/deload policy (immutable). */
export function planWithUpdatedPolicy(plan, patch = {}) {
  const next = clone(plan);
  if (Object.prototype.hasOwnProperty.call(patch, 'progressionStyle')) {
    if (patch.progressionStyle == null || patch.progressionStyle === '') delete next.progression;
    else {
      const policy = normalizeProgressionPolicy(patch.progressionStyle);
      if (!policy) return { ok: false, error: 'invalid-progression-policy', plan };
      next.progression = policy;
    }
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'policy') && patch.policy !== undefined) {
    if (patch.policy == null) delete next.progression;
    else {
      const policy = normalizeProgressionPolicy(patch.policy);
      if (!policy) return { ok: false, error: 'invalid-progression-policy', plan };
      next.progression = policy;
    }
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'deloadRule')) {
    if (patch.deloadRule == null) delete next.deloadRule;
    else {
      const rule = normalizeDeloadRule(patch.deloadRule);
      if (!rule) return { ok: false, error: 'invalid-deload-rule', plan };
      next.deloadRule = rule;
    }
  }
  return { ok: true, plan: next };
}

export { STYLE_TO_PRESET };

export {
  DAY_KEYS, MAX_SETS_PER_BLOCK, sanitizeText, SET_PLAN_TEMPLATES,
  normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan,
  DEFAULT_POLICY_PRESET, isValidId,
};
