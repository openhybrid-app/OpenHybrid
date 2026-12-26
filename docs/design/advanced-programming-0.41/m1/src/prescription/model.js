// @ts-check
// =============================================================================
// CANONICAL PRESCRIPTION MODEL (docs/design/advanced-programming-0.41/m1/src/prescription/model.js)
//
// Pure, dormant M1 model for ExerciseBlock / PrescriptionSet / SetSegment,
// load / repetition / effort targets, policies and deload rules. Normalization
// repairs ids with an explicit report when enabled; strict validation fails
// closed. No persistence, DOM or mutation of caller data.
// =============================================================================
import { newUniqueId, repairId, isValidId } from './identity.js';
import {
  normalizeProgressionPolicy, normalizeDeloadRule,
} from '../progression/policy.js';
import { normalizeEffortTarget } from '../progression/effort.js';

export { normalizeEffortTarget };
export const DAY_KEYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export const SET_SHAPES = Object.freeze(['reps', 'time', 'distance']);
export const SET_CLASSES = Object.freeze([
  'working', 'warmup', 'top', 'backoff', 'drop', 'restPause', 'myoRep', 'cluster', 'amrap', 'failure',
]);
export const STRUCTURE_CLASSES = Object.freeze(['drop', 'restPause', 'myoRep', 'cluster']);
export const PROGRESSION_ROLES = Object.freeze(['anchor', 'support', 'volumeOnly', 'notEligible']);
export const MAX_BLOCKS_PER_DAY = 30;
export const MAX_SETS_PER_BLOCK = 20;
export const MAX_SEGMENTS_PER_SET = 12;
export const MAX_SETS_PER_DAY = 200;
export const MAX_REP_TARGET = 100;
export const MAX_REST_SEC = 900;
export const MAX_TEMPO = /^\d-\d-\d$/;
export const MAX_NOTE = 240;
export const MAX_SET_NOTE = 140;
export const MAX_NAME = 80;

function isRecord(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function round2(v) {
  return Math.round(Number(v) * 100) / 100;
}
function finite(value) {
  if (value == null || value === '' || Array.isArray(value) || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function integer(value) {
  const n = finite(value);
  return n != null && Number.isInteger(n) ? n : null;
}

/** Sanitize bounded display text (removes controls/HTML-like tags). */
export function sanitizeText(value, max = MAX_NOTE) {
  const source = String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ');
  let text = '';
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '<') {
      const end = source.indexOf('>', index + 1);
      if (end === -1) break;
      index = end;
      continue;
    }
    if (char === '>') continue;
    text += char;
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}
function safeToken(value, max = 120) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > max) return null;
  if (/[\u0000-\u001f\u007f<>]/.test(text)) return null;
  return text;
}

export function defaultProgressionRole(cls) {
  if (cls === 'warmup') return 'notEligible';
  if (cls === 'backoff' || STRUCTURE_CLASSES.includes(cls)) return 'support';
  return 'anchor';
}

/**
 * Normalize a load target. Returns null for malformed/out-of-bounds values.
 * @param {unknown} raw
 */
export function normalizeLoadTarget(raw) {
  if (!isRecord(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  const kind = String(r.kind || '');
  if (kind === 'unspecified') return { kind: 'unspecified' };
  if (kind === 'absolute') {
    const kg = finite(r.kg);
    if (kg == null || kg <= 0 || kg > 1500) return null;
    return { kind: 'absolute', kg: round2(kg) };
  }
  if (kind === 'trainingMaxPercent') {
    const percent = finite(r.percent);
    if (percent == null || percent < 1 || percent > 150) return null;
    const out = { kind: 'trainingMaxPercent', percent: round2(percent) };
    if (r.trainingMaxId != null) {
      if (!isValidId(r.trainingMaxId, 'tm')) return null;
      out.trainingMaxId = r.trainingMaxId;
    }
    return out;
  }
  if (kind === 'oneRmPercent') {
    const percent = finite(r.percent);
    if (percent == null || percent < 1 || percent > 150) return null;
    return { kind: 'oneRmPercent', percent: round2(percent) };
  }
  if (kind === 'percentOfSet') {
    const refSetId = safeToken(r.refSetId, 80);
    const percent = finite(r.percent);
    if (!refSetId || percent == null || percent < 1 || percent > 200) return null;
    return { kind: 'percentOfSet', refSetId, percent: round2(percent) };
  }
  if (kind === 'relativeToSet') {
    const refSetId = safeToken(r.refSetId, 80);
    if (!refSetId) return null;
    const hasKg = r.offsetKg != null;
    const hasPct = r.offsetPercent != null;
    if (hasKg === hasPct) return null;
    if (hasKg) {
      const offsetKg = finite(r.offsetKg);
      if (offsetKg == null || offsetKg === 0 || Math.abs(offsetKg) > 1000) return null;
      return { kind: 'relativeToSet', refSetId, offsetKg: round2(offsetKg) };
    }
    const offsetPercent = finite(r.offsetPercent);
    if (offsetPercent == null || offsetPercent === 0 || Math.abs(offsetPercent) > 100) return null;
    return { kind: 'relativeToSet', refSetId, offsetPercent: round2(offsetPercent) };
  }
  if (kind === 'bodyweight') return { kind: 'bodyweight' };
  if (kind === 'addedLoad') {
    const kg = finite(r.kg);
    if (kg == null || kg < 0 || kg > 500) return null;
    return { kind: 'addedLoad', kg: round2(kg) };
  }
  if (kind === 'assisted') {
    const hasAssist = r.assistKg != null;
    const hasBand = r.band != null;
    if (hasAssist === hasBand) return null;
    if (hasAssist) {
      const assistKg = finite(r.assistKg);
      if (assistKg == null || assistKg < 0 || assistKg > 500) return null;
      return { kind: 'assisted', assistKg: round2(assistKg) };
    }
    if (!['L', 'M', 'H'].includes(String(r.band))) return null;
    return { kind: 'assisted', band: String(r.band) };
  }
  if (kind === 'banded') {
    const out = { kind: 'banded' };
    if (r.band != null) {
      if (!['L', 'M', 'H'].includes(String(r.band))) return null;
      out.band = String(r.band);
    }
    if (r.resistanceKg != null) {
      const value = finite(r.resistanceKg);
      if (value == null || value < 0 || value > 500) return null;
      out.resistanceKg = round2(value);
    }
    if (!out.band && out.resistanceKg == null) return null;
    return out;
  }
  if (kind === 'previous') {
    const fallback = r.fallback == null ? 'unspecified' : String(r.fallback);
    if (!['unspecified', 'bodyweight'].includes(fallback)) return null;
    return { kind: 'previous', fallback };
  }
  return null;
}

/** @param {unknown} raw */
export function normalizeRepTarget(raw) {
  if (!isRecord(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  const kind = String(r.kind || '');
  if (kind === 'fixed') {
    const reps = integer(r.reps);
    if (reps == null || reps < 1 || reps > MAX_REP_TARGET) return null;
    return { kind: 'fixed', reps };
  }
  if (kind === 'range') {
    const min = integer(r.min);
    const max = integer(r.max);
    if (min == null || max == null || min < 1 || max > MAX_REP_TARGET || min > max) return null;
    if (min === max) return { kind: 'fixed', reps: min };
    return { kind: 'range', min, max };
  }
  if (kind === 'amrap') {
    const min = integer(r.min);
    if (min == null || min < 1 || min > MAX_REP_TARGET) return null;
    const out = { kind: 'amrap', min };
    if (r.cap != null) {
      const cap = integer(r.cap);
      if (cap == null || cap < min || cap > MAX_REP_TARGET) return null;
      out.cap = cap;
    } else out.cap = null;
    return out;
  }
  if (kind === 'legacy') {
    const text = sanitizeText(r.text, 24);
    if (!text) return null;
    return { kind: 'legacy', text };
  }
  return null;
}

/**
 * Parse legacy free-text reps into a canonical target. Unsupported prose goes
 * to `{kind:'legacy', text}` and never invents a number.
 * @param {unknown} value
 */
export function parseLegacyRepTarget(value) {
  if (value == null) return null;
  if (typeof value === 'number') return normalizeRepTarget({ kind: 'fixed', reps: value });
  const text = String(value).trim().replace(/\s+/g, ' ');
  if (!text) return null;
  if (/^\d+$/.test(text)) return normalizeRepTarget({ kind: 'fixed', reps: Number(text) });
  const range = text.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  if (range) return normalizeRepTarget({ kind: 'range', min: Number(range[1]), max: Number(range[2]) });
  const amrap = text.match(/^(\d+)\s*\+$/);
  if (amrap) return normalizeRepTarget({ kind: 'amrap', min: Number(amrap[1]), cap: null });
  return normalizeRepTarget({ kind: 'legacy', text: text.slice(0, 24) });
}

function normalizeStructureOptions(raw, cls, issues) {
  if (raw == null) return cls && STRUCTURE_CLASSES.includes(cls) ? null : null;
  if (!isRecord(raw)) {
    issues.push({ code: 'invalid-structure-options', message: 'structureOptions must be an object' });
    return null;
  }
  const out = {};
  const s = /** @type {Record<string, any>} */ (raw);
  if (s.dropMode != null) {
    if (!['percentOfParent', 'absolute', 'ladderStep'].includes(String(s.dropMode))) {
      issues.push({ code: 'invalid-drop-mode', message: 'invalid dropMode' });
    } else out.dropMode = String(s.dropMode);
  }
  for (const [key, max] of /** @type {Array<[string, number]>} */ ([['restPauseSeconds', 600], ['myoMiniSetTarget', 50], ['clusterRestSec', 600]])) {
    if (s[key] != null) {
      const n = integer(s[key]);
      const min = key === 'myoMiniSetTarget' ? 1 : 0;
      if (n == null || n < min || n > max) issues.push({ code: 'invalid-' + key, message: `${key} out of range` });
      else out[key] = n;
    }
  }
  if (s.clusterRepsPerSegment != null) {
    if (!Array.isArray(s.clusterRepsPerSegment) || s.clusterRepsPerSegment.length < 1 || s.clusterRepsPerSegment.length > MAX_SEGMENTS_PER_SET) {
      issues.push({ code: 'invalid-cluster-reps', message: 'clusterRepsPerSegment out of range' });
    } else {
      const list = s.clusterRepsPerSegment.map((value) => integer(value));
      if (list.some((n) => n == null || n < 1 || n > 50)) issues.push({ code: 'invalid-cluster-reps', message: 'cluster reps must be 1..50' });
      else out.clusterRepsPerSegment = list;
    }
  }
  return Object.keys(out).length ? out : null;
}

function normalizeSegment(raw, parent, order, options, seenIds, issues, adjustments) {
  if (!isRecord(raw)) {
    issues.push({ code: 'invalid-segment', message: 'segment must be an object' });
    return null;
  }
  const r = /** @type {Record<string, any>} */ (raw);
  const prefix = 'pxg';
  let segmentId = r.segmentId;
  if (!isValidId(segmentId, prefix) || options.usedSegments.has(segmentId)) {
    if (options.strict) {
      issues.push({ code: 'invalid-segment-id', message: 'segmentId missing/invalid/duplicate' });
      return null;
    }
    const repaired = repairId(segmentId, prefix, options.usedSegments, { idFactory: options.idFactory });
    segmentId = repaired.id;
    if (repaired.repaired) adjustments.push({ kind: 'id-repaired', entity: 'segment', reason: repaired.reason, from: repaired.previous, to: segmentId });
  }
  options.usedSegments.add(segmentId);
  const expectedKind = parent.class === 'drop' ? 'drop' : parent.class === 'cluster' ? 'clusterPiece' : 'miniSet';
  if (!['drop', 'miniSet', 'clusterPiece'].includes(String(r.kind)) || r.kind !== expectedKind) {
    issues.push({ code: 'invalid-segment-kind', message: `segment kind must be ${expectedKind}` });
    return null;
  }
  let load = null;
  if (r.load != null) {
    load = normalizeLoadTarget(r.load);
    if (!load) {
      issues.push({ code: 'invalid-segment-load', message: 'segment load invalid' });
      return null;
    }
    validateLoadRefs(load, seenIds, issues, 'segment');
    if (issues.length) return null;
  }
  const out = {
    segmentId, order,
    kind: String(r.kind),
    load,
    reps: null, durationSec: null, distanceM: null,
    restBeforeSec: null,
  };
  if (parent.shape === 'reps') {
    const reps = normalizeRepTarget(r.reps);
    if (!reps) {
      issues.push({ code: 'missing-segment-reps', message: 'segment reps target required' });
      return null;
    }
    out.reps = reps;
  } else if (parent.shape === 'time') {
    const sec = integer(r.durationSec);
    if (sec == null || sec < 1 || sec > 86400) {
      issues.push({ code: 'invalid-segment-duration', message: 'segment durationSec invalid' });
      return null;
    }
    out.durationSec = sec;
  } else if (parent.shape === 'distance') {
    const dist = finite(r.distanceM);
    if (dist == null || dist <= 0 || dist > 100000) {
      issues.push({ code: 'invalid-segment-distance', message: 'segment distanceM invalid' });
      return null;
    }
    out.distanceM = round2(dist);
  }
  if (r.restBeforeSec != null) {
    const sec = integer(r.restBeforeSec);
    if (sec == null || sec < 0 || sec > 600) issues.push({ code: 'invalid-segment-rest', message: 'segment rest out of range' });
    else out.restBeforeSec = sec;
  }
  if (r.note != null) out.note = sanitizeText(r.note, MAX_SET_NOTE) || null;
  return out;
}

function validateLoadRefs(load, seenIds, issues, label) {
  if (!load) return;
  if ((load.kind === 'percentOfSet' || load.kind === 'relativeToSet') && !seenIds.has(load.refSetId)) {
    issues.push({ code: 'invalid-load-reference', message: `${label} references a set that is not earlier in the same block` });
  }
}

function normalizeSet(raw, order, options, seenBlockSetIds, issues, adjustments) {
  if (!isRecord(raw)) {
    issues.push({ code: 'invalid-set', message: 'set must be an object' });
    return null;
  }
  const r = /** @type {Record<string, any>} */ (raw);
  let setId = r.setId;
  if (!isValidId(setId, 'pxs') || options.usedSets.has(setId)) {
    if (options.strict) {
      issues.push({ code: 'invalid-set-id', message: 'setId missing/invalid/duplicate' });
      return null;
    }
    const repaired = repairId(setId, 'pxs', options.usedSets, { idFactory: options.idFactory });
    setId = repaired.id;
    if (repaired.repaired) adjustments.push({ kind: 'id-repaired', entity: 'set', reason: repaired.reason, from: repaired.previous, to: setId });
  }
  options.usedSets.add(setId);
  const cls = String(r.class || 'working');
  if (!SET_CLASSES.includes(cls)) {
    issues.push({ code: 'invalid-set-class', message: 'unknown set class' });
    return null;
  }
  const shape = String(r.shape || 'reps');
  if (!SET_SHAPES.includes(shape)) {
    issues.push({ code: 'invalid-set-shape', message: 'unknown set shape' });
    return null;
  }
  const load = normalizeLoadTarget(r.load);
  if (!load) {
    issues.push({ code: 'invalid-load-target', message: 'load target invalid' });
    return null;
  }
  validateLoadRefs(load, seenBlockSetIds, issues, 'set');
  if (issues.length) return null;
  const out = {
    setId, order, class: cls, shape,
    load,
    reps: null, durationSec: null, distanceM: null,
    restSec: null, tempo: null, effort: null,
    progressionEligible: typeof r.progressionEligible === 'boolean' ? r.progressionEligible : null,
    progressionRole: PROGRESSION_ROLES.includes(String(r.progressionRole))
      ? String(r.progressionRole) : defaultProgressionRole(cls),
    segments: null, structureOptions: null, progression: null, note: null,
  };
  if (shape === 'reps') {
    const reps = normalizeRepTarget(r.reps);
    if (!reps) {
      issues.push({ code: 'missing-reps', message: 'reps target required for reps shape' });
      return null;
    }
    out.reps = reps;
  } else if (shape === 'time') {
    const sec = integer(r.durationSec);
    if (sec == null || sec < 1 || sec > 86400) {
      issues.push({ code: 'missing-duration', message: 'durationSec 1..86400 required for time shape' });
      return null;
    }
    out.durationSec = sec;
  } else {
    const dist = finite(r.distanceM);
    if (dist == null || dist <= 0 || dist > 100000) {
      issues.push({ code: 'missing-distance', message: 'distanceM >0 required for distance shape' });
      return null;
    }
    out.distanceM = round2(dist);
  }
  if (r.restSec != null) {
    const sec = integer(r.restSec);
    if (sec == null || sec < 0 || sec > MAX_REST_SEC) {
      issues.push({ code: 'invalid-rest', message: `restSec must be integer 0..${MAX_REST_SEC}` });
      return null;
    }
    out.restSec = sec;
  }
  if (r.tempo != null) {
    const tempo = String(r.tempo);
    if (!MAX_TEMPO.test(tempo)) {
      issues.push({ code: 'invalid-tempo', message: 'tempo must match d-d-d' });
      return null;
    }
    out.tempo = tempo;
  }
  if (r.effort != null) {
    const effort = normalizeEffortTarget(r.effort);
    if (!effort) {
      issues.push({ code: 'invalid-effort-target', message: 'effort target invalid' });
      return null;
    }
    out.effort = { rirMin: effort.rirMin, rirMax: effort.rirMax };
  }
  if (r.progression != null) {
    const policy = normalizeProgressionPolicy(r.progression);
    if (!policy) {
      issues.push({ code: 'invalid-policy', message: 'set progression policy invalid' });
      return null;
    }
    out.progression = policy;
  }
  if (r.note != null) out.note = sanitizeText(r.note, MAX_SET_NOTE) || null;
  if (r.structureOptions != null) {
    out.structureOptions = normalizeStructureOptions(r.structureOptions, cls, issues);
    if (issues.length) return null;
  }
  if (STRUCTURE_CLASSES.includes(cls)) {
    if (!Array.isArray(r.segments) || r.segments.length < 1 || r.segments.length > MAX_SEGMENTS_PER_SET) {
      issues.push({ code: 'missing-segments', message: 'structured class requires 1..12 segments' });
      return null;
    }
    const segSeen = new Set(seenBlockSetIds);
    segSeen.add(setId);
    const segments = [];
    for (let i = 0; i < r.segments.length; i += 1) {
      const segIssues = [];
      const segment = normalizeSegment(r.segments[i], out, i, options, segSeen, segIssues, adjustments);
      if (!segment || segIssues.length) {
        issues.push(...segIssues);
        return null;
      }
      segments.push(segment);
    }
    out.segments = segments;
  } else if (Array.isArray(r.segments) && r.segments.length) {
    issues.push({ code: 'unexpected-segments', message: 'non-structured class may not carry segments' });
    return null;
  }
  return out;
}

function normalizeBlock(raw, day, blockIndex, options, adjustments) {
  if (!isRecord(raw)) {
    if (options.strict) options.errors.push({ code: 'invalid-block', day, blockIndex, message: 'block must be an object' });
    else adjustments.push({ kind: 'block-dropped', day, blockIndex, reason: 'invalid-block' });
    return null;
  }
  const r = /** @type {Record<string, any>} */ (raw);
  const issues = [];
  if (!Array.isArray(r.sets) || r.sets.length < 1 || r.sets.length > MAX_SETS_PER_BLOCK) {
    const message = `block sets must contain 1..${MAX_SETS_PER_BLOCK} entries`;
    if (options.strict) options.errors.push({ code: 'invalid-sets-count', day, blockIndex, message });
    else adjustments.push({ kind: 'block-dropped', day, blockIndex, reason: 'invalid-sets-count' });
    return null;
  }
  let blockId = r.blockId;
  if (!isValidId(blockId, 'pxb') || options.usedBlocks.has(blockId)) {
    if (options.strict) {
      options.errors.push({ code: 'invalid-block-id', day, blockIndex, message: 'blockId missing/invalid/duplicate' });
      return null;
    }
    const repaired = repairId(blockId, 'pxb', options.usedBlocks, { idFactory: options.idFactory });
    blockId = repaired.id;
    if (repaired.repaired) adjustments.push({ kind: 'id-repaired', entity: 'block', reason: repaired.reason, from: repaired.previous, to: blockId });
  }
  options.usedBlocks.add(blockId);
  const exerciseId = safeToken(r.exerciseId, 120);
  if (!exerciseId) issues.push({ code: 'invalid-exercise-id', message: 'exerciseId required' });
  const exerciseName = sanitizeText(r.exerciseName, MAX_NAME);
  if (!exerciseName) issues.push({ code: 'invalid-exercise-name', message: 'exerciseName required' });
  const out = {
    blockId, exerciseId, exerciseName, sets: [],
    groupId: null, groupKind: null, notes: null, alternatives: null,
    progression: null, deloadRule: null, effortTarget: null,
    restSec: null, tempo: null, trainingMaxId: null,
    copiedFrom: isRecord(r.copiedFrom) ? { ...r.copiedFrom } : null,
  };
  if (r.groupId != null) {
    const groupId = String(r.groupId);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(groupId)) issues.push({ code: 'invalid-group-id', message: 'groupId invalid' });
    else out.groupId = groupId;
  }
  if (r.groupKind != null) {
    if (!['superset', 'triSet', 'giantSet', 'circuit'].includes(String(r.groupKind))) {
      issues.push({ code: 'invalid-group-kind', message: 'groupKind invalid' });
    } else out.groupKind = String(r.groupKind);
  }
  if (r.notes != null) out.notes = sanitizeText(r.notes, MAX_NOTE) || null;
  if (r.alternatives != null) {
    const list = Array.isArray(r.alternatives) ? r.alternatives : String(r.alternatives).split(/[,;\n]+/);
    const clean = [];
    for (const item of list) {
      const name = sanitizeText(item, MAX_NAME);
      if (name && !clean.includes(name)) clean.push(name);
      if (clean.length >= 6) break;
    }
    if (clean.length) out.alternatives = clean;
  }
  if (r.progression != null) {
    const policy = normalizeProgressionPolicy(r.progression);
    if (!policy) issues.push({ code: 'invalid-policy', message: 'block progression invalid' });
    else out.progression = policy;
  }
  if (r.deloadRule != null) {
    const rule = normalizeDeloadRule(r.deloadRule);
    if (!rule) issues.push({ code: 'invalid-deload-rule', message: 'block deloadRule invalid' });
    else out.deloadRule = rule;
  }
  if (r.effortTarget != null) {
    const effort = normalizeEffortTarget(r.effortTarget);
    if (!effort) issues.push({ code: 'invalid-effort-target', message: 'block effortTarget invalid' });
    else out.effortTarget = { rirMin: effort.rirMin, rirMax: effort.rirMax };
  }
  if (r.restSec != null) {
    const sec = integer(r.restSec);
    if (sec == null || sec < 0 || sec > MAX_REST_SEC) issues.push({ code: 'invalid-rest', message: 'block restSec invalid' });
    else out.restSec = sec;
  }
  if (r.tempo != null) {
    if (!MAX_TEMPO.test(String(r.tempo))) issues.push({ code: 'invalid-tempo', message: 'block tempo invalid' });
    else out.tempo = String(r.tempo);
  }
  if (r.trainingMaxId != null) {
    if (!isValidId(r.trainingMaxId, 'tm')) issues.push({ code: 'invalid-training-max-id', message: 'trainingMaxId invalid' });
    else out.trainingMaxId = r.trainingMaxId;
  }
  if (issues.length) {
    if (options.strict) {
      for (const issue of issues) options.errors.push({ ...issue, day, blockIndex });
      return null;
    }
    const fatal = issues.find((issue) => issue.code === 'invalid-exercise-id' || issue.code === 'invalid-exercise-name');
    if (fatal) {
      adjustments.push({ kind: 'block-dropped', day, blockIndex, reason: fatal.code });
      return null;
    }
    for (const issue of issues) adjustments.push({ kind: 'block-field-rejected', day, blockIndex, reason: issue.code, field: issue.message });
    // In repair mode only drop the whole block for identity/shape failures;
    // field-level optional errors fall back to null.
  }
  const seenBlockSetIds = new Set();
  const sets = [];
  for (let i = 0; i < r.sets.length; i += 1) {
    const setIssues = [];
    const set = normalizeSet(r.sets[i], i, options, seenBlockSetIds, setIssues, adjustments);
    if (!set || setIssues.length) {
      if (options.strict) {
        for (const issue of setIssues) options.errors.push({ ...issue, day, blockIndex, setId: r.sets[i]?.setId ?? null });
      } else {
        for (const issue of setIssues) adjustments.push({ kind: 'set-dropped', day, blockIndex, reason: issue.code, message: issue.message });
      }
      continue;
    }
    sets.push(set);
    seenBlockSetIds.add(set.setId);
  }
  if (!sets.length) {
    if (!options.strict) adjustments.push({ kind: 'block-dropped', day, blockIndex, reason: 'no-valid-sets' });
    return null;
  }
  out.sets = sets;
  return out;
}

function walkPlan(raw, options) {
  const adjustments = options.adjustments;
  if (!isRecord(raw)) return { value: null, fatal: 'plan must be an object' };
  const source = /** @type {Record<string, any>} */ (raw);
  if (source.version !== 2) return { value: null, fatal: 'plan.version must be 2' };
  if (!isRecord(source.days)) return { value: null, fatal: 'plan.days must be an object' };
  const value = { version: 2, days: {} };
  for (const key of Object.keys(source.days)) {
    if (!DAY_KEYS.includes(key)) {
      const issue = { code: 'unknown-day', message: `unknown day key ${key}` };
      if (options.strict) options.errors.push(issue);
      else adjustments.push({ kind: 'unknown-day-ignored', day: key });
    }
  }
  for (const day of DAY_KEYS) {
    const rawBlocks = source.days[day];
    if (rawBlocks == null) {
      value.days[day] = [];
      continue;
    }
    if (!Array.isArray(rawBlocks)) {
      const issue = { code: 'invalid-day', day, message: 'day must be an array of blocks' };
      if (options.strict) options.errors.push(issue);
      else adjustments.push({ kind: 'day-repaired-empty', day });
      value.days[day] = [];
      continue;
    }
    let blocks = rawBlocks;
    if (blocks.length > MAX_BLOCKS_PER_DAY) {
      const issue = { code: 'too-many-blocks', day, message: `max ${MAX_BLOCKS_PER_DAY} blocks/day` };
      if (options.strict) options.errors.push(issue);
      else adjustments.push({ kind: 'blocks-truncated', day, limit: MAX_BLOCKS_PER_DAY });
      blocks = blocks.slice(0, MAX_BLOCKS_PER_DAY);
    }
    const normalized = [];
    let totalSets = 0;
    for (let i = 0; i < blocks.length; i += 1) {
      const block = normalizeBlock(blocks[i], day, i, options, adjustments);
      if (!block) continue;
      if (totalSets + block.sets.length > MAX_SETS_PER_DAY) {
        const issue = { code: 'too-many-sets-per-day', day, message: `max ${MAX_SETS_PER_DAY} sets/day` };
        if (options.strict) options.errors.push(issue);
        else adjustments.push({ kind: 'sets-truncated', day, blockId: block.blockId });
        continue;
      }
      normalized.push(block);
      totalSets += block.sets.length;
    }
    value.days[day] = normalized;
  }
  const applyField = (key, normalize, code) => {
    if (source[key] == null) return;
    const normalized = normalize(source[key]);
    if (normalized == null) {
      const issue = { code, message: `${key} invalid` };
      if (options.strict) options.errors.push(issue);
      else adjustments.push({ kind: 'plan-field-rejected', field: key, reason: code });
    } else value[key] = normalized;
  };
  applyField('progression', normalizeProgressionPolicy, 'invalid-policy');
  applyField('deloadRule', normalizeDeloadRule, 'invalid-deload-rule');
  applyField('effortTarget', (v) => {
    const t = normalizeEffortTarget(v);
    return t ? { rirMin: t.rirMin, rirMax: t.rirMax } : null;
  }, 'invalid-effort-target');
  if (source.defaultRestSec != null) {
    const n = integer(source.defaultRestSec);
    if (n == null || n < 0 || n > MAX_REST_SEC) {
      const issue = { code: 'invalid-rest', message: 'defaultRestSec invalid' };
      if (options.strict) options.errors.push(issue);
      else adjustments.push({ kind: 'plan-field-rejected', field: 'defaultRestSec' });
    } else value.defaultRestSec = n;
  }
  if (source.tempo != null) {
    if (!MAX_TEMPO.test(String(source.tempo))) {
      const issue = { code: 'invalid-tempo', message: 'plan tempo invalid' };
      if (options.strict) options.errors.push(issue);
      else adjustments.push({ kind: 'plan-field-rejected', field: 'tempo' });
    } else value.tempo = String(source.tempo);
  }
  return { value, fatal: null };
}

/**
 * Normalize a v2 plan. ID/field repairs are reported in `adjustments`; fatal
 * shape/version errors return `{ok:false, plan:null, errors}`.
 * @param {unknown} raw
 * @param {{ idFactory?: Function, repair?: boolean }} [options]
 */
export function normalizeProgramPrescriptionPlan(raw, options = {}) {
  const errors = [];
  const adjustments = [];
  const internal = {
    strict: false,
    idFactory: options.idFactory,
    usedBlocks: new Set(), usedSets: new Set(), usedSegments: new Set(),
    errors, adjustments,
  };
  const result = walkPlan(raw, internal);
  if (result.fatal) {
    errors.push({ code: 'invalid-plan', message: result.fatal });
    return { ok: false, plan: null, errors, adjustments };
  }
  return { ok: true, plan: result.value, errors, adjustments };
}

/** Strict validation: duplicates/invalid ids, bounds and references fail closed. */
export function validateProgramPrescriptionPlan(raw) {
  const errors = [];
  const internal = {
    strict: true,
    idFactory: undefined,
    usedBlocks: new Set(), usedSets: new Set(), usedSegments: new Set(),
    errors, adjustments: [],
  };
  const result = walkPlan(raw, internal);
  if (result.fatal) errors.push({ code: 'invalid-plan', message: result.fatal });
  return { ok: errors.length === 0, errors };
}

/** Empty canonical plan helper. */
export function createEmptyPlan() {
  return { version: 2, days: Object.fromEntries(DAY_KEYS.map((day) => [day, []])) };
}