// @ts-check
// =============================================================================
// INDEPENDENT SIDES — pure helpers for optional L/R rows (WLC-03).
//
// Completed sets freeze their convention snapshot. For a paired unilateral
// exercise, an athlete may deliberately record left and right separately:
//   set.sides = { left: { w, r, sec, dist, c, rir, rpe, failure }, right: ... }
// The canonical calculator (set-calculator.js) owns all arithmetic; this module
// only decides applicability, seeds inputs and normalises side values.
// =============================================================================
import { isCompletedSet } from './set-facts.js';

const SIDE_KEYS = Object.freeze(['left', 'right']);
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/** Paired unilateral/alternating exercises may opt into independent L/R. */
export function canUseIndependentSides(model) {
  if (!model) return false;
  return model.laterality !== 'bilateral' && model.sideStructure !== 'single-side';
}

/** Completed rows with a frozen snapshot read that snapshot, not today's prefs. */
export function isIndependentSet(set, model = null) {
  if (!set) return false;
  if (set.calc?.sideLogging === 'independent') return true;
  if (set.sides && isRecord(set.sides) && (set.sides.left || set.sides.right)) return true;
  if (set.loadModel?.sideLogging === 'independent') return true;
  return set.c === true ? false : model?.sideLogging === 'independent';
}

/** True when any side carries recorded value or completion evidence. */
export function hasSideEvidence(set) {
  if (!isRecord(set?.sides)) return false;
  return SIDE_KEYS.some((key) => {
    const side = set.sides[key];
    if (!isRecord(side)) return false;
    return isCompletedSet(side)
      || String(side.w ?? '').trim() !== ''
      || String(side.r ?? '').trim() !== ''
      || Number(side.sec) > 0
      || Number(side.dist) > 0
      || side.rir != null || side.rpe != null || side.failure === true;
  });
}

/** Build a clean side row copy without inventing values. */
export function cloneSide(side) {
  if (!isRecord(side)) return null;
  const out = {};
  for (const key of ['w', 'r', 'sec', 'dist']) {
    if (Object.prototype.hasOwnProperty.call(side, key)) out[key] = side[key];
  }
  if (isCompletedSet(side)) out.c = true;
  if (side.rir != null) out.rir = side.rir;
  if (side.rpe != null) out.rpe = side.rpe;
  if (side.failure === true) out.failure = true;
  return out;
}

/** Seed both sides from a paired row's shared fields without completing them. */
export function seedSidesForIndependent(set) {
  const existing = isRecord(set?.sides) ? set.sides : {};
  const base = {};
  for (const key of ['w', 'r', 'sec', 'dist']) {
    if (String(set?.[key] ?? '').trim() !== '') base[key] = set[key];
  }
  const bothCompleted = isCompletedSet(set);
  const seed = (key) => {
    const prior = cloneSide(existing[key]);
    if (prior) return prior;
    return { ...base, ...(bothCompleted ? { c: true } : {}) };
  };
  return { left: seed('left'), right: seed('right') };
}

/** A side row is completed only through its own c flag. */
export function completedSideCount(set) {
  return SIDE_KEYS.reduce((count, key) => count + (isCompletedSet(set?.sides?.[key]) ? 1 : 0), 0);
}

/** Both sides finished means the paired row is complete. */
export function bothSidesCompleted(set) {
  return SIDE_KEYS.every((key) => isCompletedSet(set?.sides?.[key]));
}

/** Any completed side makes a row worth persisting as performed evidence. */
export function anySideCompleted(set) {
  return completedSideCount(set) > 0;
}

/** Summarise sides for compact debug/context payloads. */
export function describeSides(set) {
  if (!isRecord(set?.sides)) return null;
  return SIDE_KEYS.map((key) => {
    const side = set.sides[key];
    return side ? { side: key, ...cloneSide(side), performed: isCompletedSet(side) } : null;
  }).filter(Boolean);
}
