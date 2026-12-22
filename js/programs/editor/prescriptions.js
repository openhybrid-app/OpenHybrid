// @ts-check
// =============================================================================
// PLAN PRESCRIPTIONS (js/programs/editor/prescriptions.js)
// -----------------------------------------------------------------------------
// Roadmap §22 / PL5. The editor's per-exercise target layer.
//
// `program.prescriptions[day][lift]` already exists: imported plans and routines
// write it, `liftTarget` reads it FIRST, the weight-unit converter converts it,
// and the cockpit honours its rest. What never happened was the athlete being
// able to write it — the builder could only set ONE sets/reps pair for the whole
// week, so "bench 4×6, rows 3×12" was impossible.
//
// Rules:
//   • Keys are the lift NAME (the app's contract everywhere), so every mutation
//     that renames/removes a lift must move/remove its target. These helpers own
//     that, and `prunePrescriptions` is the safety net for imported/legacy data.
//   • An absent field means "use the week's target"; a present one wins.
//   • Values are clamped, never stored as garbage. A deload is DERIVED (see
//     `deloadSets`) so it applies to prescribed lifts without writing anything.
//
// Pure: no DOM, no storage.
// =============================================================================

import { normalizeEffortTarget, formatEffortTarget } from '../../workout/adaptive-progression.js';
import { isUnsafeRecordKey } from '../../util.js';
import { isProgressionStyle } from '../progression-style.js';
import { dayBlueprintForWeek } from '../week-overrides.js';

export const MIN_SETS = 1;
export const MAX_SETS = 12;
export const MAX_REST_SEC = 900;
export const MAX_WEIGHT = 500;

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/** Clamp a set count; a non-number falls back (never NaN). */
export function clampSets(value, fallback = 3) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return Math.max(MIN_SETS, Math.min(MAX_SETS, fallback));
  return Math.max(MIN_SETS, Math.min(MAX_SETS, n));
}

/**
 * Reps are a short free-text target ("8", "6-8", "8–10", "12+"). Keep it plain
 * text — the week modifier has always accepted a range, and the logger shows it
 * verbatim.
 */
export function normalizeReps(value) {
  const text = String(value == null ? '' : value).trim().slice(0, 24);
  return text;
}

/** Rest seconds: 0 means "no timer", anything unusable becomes absent. */
export function clampRest(value) {
  if (value == null || value === '') return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(MAX_REST_SEC, n);
}

/** Starting load; 0/blank means "no starting load". */
export function clampWeight(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(MAX_WEIGHT, Math.round(n * 100) / 100);
}

/** The stored plan-wide target for one lift, or null. */
export function targetFor(program, dayKey, liftName) {
  const entry = program?.prescriptions?.[dayKey]?.[liftName];
  return isRecord(entry) ? entry : null;
}

/** The stored week-only override for one lift, or null. */
export function weekTargetFor(program, weekKey, dayKey, liftName) {
  if (weekKey == null) return null;
  const entry = program?.weekOverrides?.[String(weekKey)]?.prescriptions?.[dayKey]?.[liftName];
  return isRecord(entry) ? entry : null;
}

/** The effective target: a week override wins over the plan-wide sidecar. */
export function effectiveTargetFor(program, dayKey, liftName, weekKey) {
  return weekTargetFor(program, weekKey, dayKey, liftName) || targetFor(program, dayKey, liftName);
}

/** True when any week carries an explicit override. */
export function hasWeekOverrides(program) {
  return !!(program?.weekOverrides && Object.values(program.weekOverrides).some((week) =>
    isRecord(week) && isRecord(week.prescriptions) && Object.values(week.prescriptions).some((day) => isRecord(day) && Object.keys(day).length)));
}

function ensureWeekOverrides(program) {
  if (!isRecord(program.weekOverrides)) program.weekOverrides = {};
  return program.weekOverrides;
}

function ensureWeekTargetBucket(program, weekKey, dayKey) {
  const overrides = ensureWeekOverrides(program);
  const wk = String(weekKey);
  if (!isRecord(overrides[wk])) overrides[wk] = {};
  if (!isRecord(overrides[wk].prescriptions)) overrides[wk].prescriptions = {};
  if (!isRecord(overrides[wk].prescriptions[dayKey])) overrides[wk].prescriptions[dayKey] = {};
  return overrides[wk].prescriptions[dayKey];
}

/**
 * Optional prescribed effort range: canonical RIR bounds stored on the
 * prescription, with RPE equivalents derived by the shared helper. Blank input
 * clears the target. Invalid or reversed ranges are ignored rather than saved.
 * @param {any} patch
 * @param {any} current
 */
export function effortTargetForPatch(patch, current = {}) {
  const keys = ['targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax'];
  const touches = keys.some((key) => Object.prototype.hasOwnProperty.call(patch || {}, key));
  if (!touches) return normalizeEffortTarget(current);
  return normalizeEffortTarget(patch);
}

/** Human-readable optional effort target for a stored prescription. */
export function effortTargetText(target) {
  return formatEffortTarget(target);
}

const OPTIONAL_NUMERIC = {
  sec: [1, 86400],
  dist: [1, 100000],
  assistKg: [0, 10000],
};

/** Normalize optional additive prescription fields, dropping invalid/blank. */
const EXTRA_TARGET_KEYS = ['tempo', 'notes', 'alternatives', 'mode', 'sec', 'dist', 'loadMode', 'bw', 'band', 'assistKg', 'basis', 'groupId', 'progressionStyle'];

function normalizeExtras(patch, base, next) {
  /** @type {Record<string, any>} */
  const copy = {};
  for (const key of EXTRA_TARGET_KEYS) {
    if (base && Object.prototype.hasOwnProperty.call(base, key)) copy[key] = base[key];
  }
  Object.assign(copy, next);
  const has = (key) => Object.prototype.hasOwnProperty.call(patch, key);
  // Text fields.
  if (has('tempo')) {
    const raw = String(patch.tempo == null ? '' : patch.tempo).trim();
    if (!raw) delete copy.tempo;
    else if (/^\d-\d-\d$/.test(raw)) copy.tempo = raw;
    else delete copy.tempo;
  }
  if (has('notes')) {
    const raw = String(patch.notes == null ? '' : patch.notes).trim().slice(0, 240);
    if (raw) copy.notes = raw; else delete copy.notes;
  }
  if (has('alternatives')) {
    const list = Array.isArray(patch.alternatives)
      ? patch.alternatives
      : String(patch.alternatives == null ? '' : patch.alternatives).split(/[,;\n]+/);
    const clean = [];
    for (const item of list) {
      const name = String(item == null ? '' : item).trim().slice(0, 80);
      if (name && !clean.includes(name) && !isUnsafeRecordKey(name)) clean.push(name);
      if (clean.length >= 6) break;
    }
    if (clean.length) copy.alternatives = clean; else delete copy.alternatives;
  }
  // Set shape / load convention fields supported by liftTarget below.
  if (has('mode')) {
    const mode = String(patch.mode || '').trim();
    if (mode === 'time' || mode === 'distance') copy.mode = mode;
    else delete copy.mode;
  }
  for (const [key, [lo, hi]] of Object.entries(OPTIONAL_NUMERIC)) {
    if (!has(key)) continue;
    const value = patch[key];
    if (value == null || value === '') { delete copy[key]; continue; }
    const n = Math.round(Number(value) * 100) / 100;
    if (Number.isFinite(n) && n >= lo && n <= hi) copy[key] = n;
    else delete copy[key];
  }
  if (has('loadMode')) {
    const mode = String(patch.loadMode || '').trim();
    if (['weighted', 'bodyweight', 'assisted', 'banded'].includes(mode)) copy.loadMode = mode;
    else delete copy.loadMode;
  }
  if (has('bw')) {
    if (patch.bw === true || patch.bw === 'true') copy.bw = true;
    else delete copy.bw;
  }
  if (has('band')) {
    const band = String(patch.band || '').trim();
    if (['L', 'M', 'H'].includes(band)) copy.band = band;
    else delete copy.band;
  }
  if (has('basis')) {
    const basis = String(patch.basis || '').trim();
    if (['each', 'total', 'per-side'].includes(basis)) copy.basis = basis;
    else delete copy.basis;
  }
  if (has('groupId')) {
    const group = String(patch.groupId || '').trim();
    if (/^[A-Za-z0-9_-]{1,40}$/.test(group)) copy.groupId = group;
    else delete copy.groupId;
  }
  if (has('progressionStyle')) {
    const style = String(patch.progressionStyle || '').trim();
    if (isProgressionStyle(style)) copy.progressionStyle = style;
    else delete copy.progressionStyle;
  }
  for (const key of Object.keys(next)) delete next[key];
  for (const [key, value] of Object.entries(copy)) next[key] = value;
}

/**
 * Write/merge one lift's target. Only `sets` and `reps` are required; optional
 * rest/load/effort metadata and additive v2 fields (tempo, notes, alternatives,
 * mode, time/distance, load convention, circuit group) are stored when valid.
 * Passing `{ week }` writes a week-only override instead of the plan-wide target.
 *
 * @param {any} program
 * @param {string} dayKey
 * @param {string} liftName
 * @param {any} patch
 * @param {{ week?: string|number|null }} [options]
 */
export function setLiftTarget(program, dayKey, liftName, patch, options = {}) {
  if (!program || !dayKey || typeof liftName !== 'string' || !liftName.trim()) return null;
  const weekKey = options?.week != null ? String(options.week) : null;
  const current = (weekKey ? weekTargetFor(program, weekKey, dayKey, liftName) : null)
    || targetFor(program, dayKey, liftName) || {};
  const next = {
    sets: clampSets(patch.sets != null ? patch.sets : current.sets, 3),
    reps: normalizeReps(patch.reps != null ? patch.reps : current.reps) || '8',
  };
  const rest = patch.restSec !== undefined ? clampRest(patch.restSec) : clampRest(current.restSec);
  const weight = patch.weight !== undefined ? clampWeight(patch.weight) : clampWeight(current.weight);
  if (rest != null) next.restSec = rest;
  if (weight != null) next.weight = weight;
  const effortKeys = ['targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax'];
  const touchedEffort = effortKeys.some((key) => Object.prototype.hasOwnProperty.call(patch || {}, key));
  const allBlankEffort = touchedEffort && effortKeys.every((key) => (
    !Object.prototype.hasOwnProperty.call(patch, key)
    || patch[key] == null || String(patch[key]).trim() === ''
  ));
  if (touchedEffort && allBlankEffort) {
    // Explicit blank clears the optional range.
  } else {
    const effort = touchedEffort ? effortTargetForPatch(patch, current) : normalizeEffortTarget(current);
    const effective = effort || (touchedEffort ? normalizeEffortTarget(current) : null);
    if (effective) {
      next.targetRirMin = effective.rirMin;
      next.targetRirMax = effective.rirMax;
    }
  }
  normalizeExtras(patch || {}, current, next);
  if (weekKey) {
    ensureWeekTargetBucket(program, weekKey, dayKey)[liftName] = next;
  } else {
    if (!isRecord(program.prescriptions)) program.prescriptions = {};
    if (!isRecord(program.prescriptions[dayKey])) program.prescriptions[dayKey] = {};
    program.prescriptions[dayKey][liftName] = next;
  }
  prunePrescriptions(program);
  return weekKey
    ? (program.weekOverrides?.[weekKey]?.prescriptions?.[dayKey]?.[liftName] || null)
    : (program.prescriptions?.[dayKey]?.[liftName] || null);
}

/** Remove one lift's target (the week's target takes over again). */
export function clearLiftTarget(program, dayKey, liftName, options = {}) {
  const weekKey = options?.week != null ? String(options.week) : null;
  if (weekKey) {
    const day = program?.weekOverrides?.[weekKey]?.prescriptions?.[dayKey];
    if (!isRecord(day) || !(liftName in day)) return false;
    delete day[liftName];
    prunePrescriptions(program);
    return true;
  }
  // Clearing the plan-wide target also clears any stale week overrides for it,
  // so "Use week default" can never leave a hidden week-only target behind.
  clearWeekTargetsForLift(program, dayKey, liftName);
  const day = program?.prescriptions?.[dayKey];
  if (!isRecord(day) || !(liftName in day)) return false;
  delete day[liftName];
  prunePrescriptions(program);
  return true;
}

function clearWeekTargetsForLift(program, dayKey, liftName) {
  const overrides = program?.weekOverrides;
  if (!isRecord(overrides)) return;
  for (const week of Object.values(overrides)) {
    if (!isRecord(week) || !isRecord(week.prescriptions)) continue;
    const day = week.prescriptions[dayKey];
    if (isRecord(day)) delete day[liftName];
  }
}

/**
 * Move a target when a lift is renamed/replaced. If the destination already has
 * a target, that one wins (the athlete may have edited it deliberately) and the
 * source is simply dropped. Week overrides move with the lift too.
 */
export function renameLiftTarget(program, dayKey, oldName, newName) {
  if (!program || !dayKey || !oldName || !newName || oldName === newName) return false;
  let moved = false;
  const renameIn = (byLift) => {
    if (!isRecord(byLift) || !(oldName in byLift)) return;
    if (!(newName in byLift)) byLift[newName] = byLift[oldName];
    delete byLift[oldName];
    moved = true;
  };
  renameIn(program.prescriptions?.[dayKey]);
  if (isRecord(program.weekOverrides)) {
    for (const week of Object.values(program.weekOverrides)) {
      if (isRecord(week?.prescriptions?.[dayKey])) renameIn(week.prescriptions[dayKey]);
    }
  }
  if (!moved) return false;
  prunePrescriptions(program);
  return true;
}

/**
 * Drop targets that no longer correspond to a lift on their day, and empty day
 * objects. Safe to call after any structural edit and on import.
 * @param {any} program
 */
export function prunePrescriptions(program) {
  const prescriptions = program?.prescriptions;
  const days = program?.days && typeof program.days === 'object' ? program.days : {};
  const liftsFor = (dayKey, weekKey = null) => new Set(
    (Array.isArray((weekKey ? dayBlueprintForWeek(program, weekKey, dayKey) : days?.[dayKey])?.lifts)
      ? (weekKey ? dayBlueprintForWeek(program, weekKey, dayKey).lifts : days[dayKey].lifts) : [])
      .filter((name) => typeof name === 'string' && name.trim()),
  );
  let removed = 0;
  const pruneMap = (map, label, weekKey = null) => {
    if (!isRecord(map)) {
      if (label === 'base' && program && prescriptions !== undefined) delete program.prescriptions;
      return;
    }
    for (const [dayKey, byLift] of Object.entries(map)) {
      if (!isRecord(byLift)) { delete map[dayKey]; continue; }
      const lifts = liftsFor(dayKey, weekKey);
      for (const liftName of Object.keys(byLift)) {
        if (!lifts.has(liftName)) { delete byLift[liftName]; removed++; }
      }
      if (!Object.keys(byLift).length) delete map[dayKey];
    }
    if (label === 'base' && Object.keys(map).length === 0) delete program.prescriptions;
  };
  pruneMap(prescriptions, 'base');
  if (isRecord(program?.weekOverrides)) {
    for (const [weekKey, week] of Object.entries(program.weekOverrides)) {
      if (!isRecord(week)) { delete program.weekOverrides[weekKey]; continue; }
      pruneMap(week.prescriptions, 'week', weekKey);
      if (!isRecord(week.prescriptions) || !Object.keys(week.prescriptions).length) {
        delete week.prescriptions;
        // Keep non-prescription week metadata if any exists.
        if (!Object.keys(week).length) delete program.weekOverrides[weekKey];
      }
    }
    if (!Object.keys(program.weekOverrides).length) delete program.weekOverrides;
  }
  return removed;
}

/**
 * Copy one week's modifier and week-specific prescription overrides into
 * another week. Used by "Duplicate week" in the builder.
 * @param {any} program
 * @param {string|number} sourceWeek
 * @param {string|number} targetWeek
 */
export function duplicateWeekSetup(program, sourceWeek, targetWeek) {
  if (!program) return false;
  const src = String(sourceWeek);
  const dst = String(targetWeek);
  if (!/^[1-9]\d*$/.test(src) || !/^[1-9]\d*$/.test(dst) || src === dst) return false;
  const srcMod = program.weeklyVolModifiers?.[src];
  if (srcMod) program.weeklyVolModifiers[dst] = JSON.parse(JSON.stringify(srcMod));
  else delete program.weeklyVolModifiers?.[dst];
  const srcOverrides = program.weekOverrides?.[src]?.prescriptions;
  if (isRecord(program.weekOverrides)) {
    if (isRecord(srcOverrides)) {
      if (!isRecord(program.weekOverrides[dst])) program.weekOverrides[dst] = {};
      program.weekOverrides[dst].prescriptions = JSON.parse(JSON.stringify(srcOverrides));
    } else if (isRecord(program.weekOverrides[dst])) {
      delete program.weekOverrides[dst].prescriptions;
      if (!Object.keys(program.weekOverrides[dst]).length) delete program.weekOverrides[dst];
    }
    if (!Object.keys(program.weekOverrides).length) delete program.weekOverrides;
  }
  return true;
}

/**
 * A deload halves working sets (floor 2). Derived, never stored: a deload is an
 * instruction for the week, not a new prescription, and it must reach lifts that
 * have their own target.
 */
export function deloadSets(sets) {
  return Math.max(2, Math.round(clampSets(sets, 3) / 2));
}

/** The set count a prescribed lift actually trains in a given week. */
export function effectiveSets(program, dayKey, liftName, weekModifier) {
  const target = targetFor(program, dayKey, liftName);
  if (!target || !(Number(target.sets) > 0)) return null;
  const deload = /deload/i.test(weekModifier?.intensityLabel || '');
  return deload ? deloadSets(target.sets) : clampSets(target.sets);
}
