// @ts-check
// ==========================================
// EXERCISE ORDERING — js/workout-order.js
// Pure function. No DOM, no side effects. Unit-tested.
//
// Render order must NOT come from `for…in` over the lifts object: JavaScript
// enumerates integer-like keys first in ascending numeric order, so any
// legacy/imported day that keys lifts by index (or mixes index + name keys)
// renders out of the prescribed sequence, and a manual drag reorder of such a
// day silently reverts. An explicit `liftOrder[day]` array is the source of
// truth instead.
// ==========================================
import { canonicalExerciseId, normaliseExerciseName } from './exercises/catalog.js';
import { isUnsafeRecordKey } from './util.js';
import { isCompletedSet, isWarmupSet, setModeOf, SET_MODE } from './set-utils.js';
import { defaultSetModeForExercise } from './workout/set-shape.js';

/**
 * Resolve the display order of a day's exercises.
 *
 * Priority:
 *   1. A saved `liftOrder` (set by program seeding or a manual drag reorder),
 *      reconciled against the live keys — removed lifts drop out, brand-new
 *      lifts are appended in key order.
 *   2. No saved order (legacy data): derive a stable, blueprint-aligned order so
 *      integer-keyed lifts land in their program position rather than floating
 *      to the top of the object.
 *
 * @param {any} weekData      the week object (`appState.weeks[wk]`)
 * @param {string} day        day key, e.g. 'mon'
 * @param {{ lifts?: any[] }} [blueprint]  the program day blueprint
 * @returns {string[]} ordered exercise keys
 */
export function orderedLiftNames(weekData, day, blueprint) {
  const lifts = (weekData && weekData.lifts && weekData.lifts[day]) || {};
  const keys  = Object.keys(lifts).filter(k => Array.isArray(lifts[k]));
  const saved = (weekData && weekData.liftOrder && Array.isArray(weekData.liftOrder[day]))
    ? weekData.liftOrder[day]
    : null;

  if (saved) {
    const seen = new Set();
    const ordered = [];
    saved.forEach(n => { if (Array.isArray(lifts[n]) && !seen.has(n)) { ordered.push(n); seen.add(n); } });
    keys.forEach(n => { if (!seen.has(n)) { ordered.push(n); seen.add(n); } });
    return ordered;
  }

  const bp = Array.isArray(blueprint && blueprint.lifts) ? blueprint.lifts : [];
  const rank = (name) => {
    if (!isNaN(Number(name)) && bp[parseInt(name, 10)] !== undefined) return parseInt(name, 10);
    const i = bp.indexOf(name);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return keys
    .map((name, i) => ({ name, r: rank(name), i }))
    .sort((a, b) => (a.r - b.r) || (a.i - b.i))
    .map(o => o.name);
}

/**
 * Resolve the exercises that belong to the ACTIVE workout projection.
 *
 * Old builds could append logged exercises from another program/week beneath a
 * new prescription. Those records must remain stored for history, but they must
 * not render in, complete, or inflate today's workout. Program exercises,
 * explicit additions/swaps and positional legacy substitutions are included;
 * unowned trailing records are quarantined from the live logger.
 */
export function activeSessionLiftNames(weekData, day, blueprint, { oneOff = false } = {}) {
  const ordered = orderedLiftNames(weekData, day, blueprint);
  if (oneOff) return ordered;
  const lifts = weekData?.lifts?.[day] || {};
  const blueprintNames = Array.isArray(blueprint?.lifts)
    ? blueprint.lifts.filter((name) => typeof name === 'string' && name.trim())
    : [];
  const blueprintSet = new Set(blueprintNames);
  const allowed = new Set(blueprintNames.filter((name) => Array.isArray(lifts[name])));
  const saved = Array.isArray(weekData?.liftOrder?.[day]) ? weekData.liftOrder[day] : [];
  const meta = weekData?.liftMeta?.[day] || {};

  // A pre-origin substitution occupies the blueprint exercise's exact order
  // position while that original key is absent. Trailing foreign history does
  // not, which is the important distinction for the reported corruption.
  for (let i = 0; i < blueprintNames.length && i < saved.length; i++) {
    const candidate = saved[i];
    if (!blueprintSet.has(candidate) && Array.isArray(lifts[candidate]) &&
        !Array.isArray(lifts[blueprintNames[i]])) {
      allowed.add(candidate);
    }
  }

  // Older substitutions may predate liftOrder/meta. A one-for-one replacement
  // is still safe to infer only while an authored blueprint slot is missing;
  // foreign trailing rows are excluded when every blueprint key is present.
  const missingBlueprint = blueprintNames.filter((name) => !Array.isArray(lifts[name]));
  const unownedCandidates = ordered.filter((name) => !blueprintSet.has(name) && !allowed.has(name));
  if (missingBlueprint.length && unownedCandidates.length <= missingBlueprint.length) {
    unownedCandidates.forEach((name) => allowed.add(name));
  }

  for (const name of ordered) {
    const origin = meta[name]?.origin;
    if (origin === 'added' || origin === 'swap' || origin === 'alternative' || meta[name]?.groupId) {
      allowed.add(name);
    }
  }
  return ordered.filter((name) => allowed.has(name));
}

/**
 * The neighbouring day key in a fixed day list — for swipe-between-days.
 * @param {string[]} days ordered day keys (e.g. the cockpit day pills)
 * @param {string} current
 * @param {number} dir  +1 = next, -1 = previous
 * @returns {string|null} the neighbour, or null at the ends / on bad input
 */
export function neighborDay(days, current, dir) {
  if (!Array.isArray(days) || !days.length) return null;
  const i = days.indexOf(current);
  if (i < 0) return null;
  const j = i + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= days.length) return null;
  return days[j];
}

/**
 * Straight-set inheritance: given an exercise's sets and the index of the one
 * being logged, return the {w, r} of the nearest *earlier completed* set of the
 * same kind (warm-up vs working), or null. So a lifter doing 3×8 at one weight —
 * and a brand-new user with no coach target or history at all — can tick/one-tap
 * later sets to carry the first set's numbers forward instead of re-typing.
 *
 * Warm-ups and working sets don't cross-inherit (different loads). This is a fill
 * convenience only: callers set the input value, never the prescribed target, so
 * an inherited set is never mistaken for plan adherence.
 *
 * @param {{type?:string, w?:string|number, r?:string|number, mode?:string, value?:string|number, done?:boolean}[]} sets
 * @param {number} idx
 * @returns {{ w: string, r?: string, mode?: string, value?: string } | null}
 */
export function pickInheritedSet(sets, idx) {
  if (!Array.isArray(sets) || idx <= 0) return null;
  const isWarmup = (s) => (s?.type || '') === 'W';
  const target = sets[idx];
  if (!target) return null;
  for (let j = idx - 1; j >= 0; j--) {
    const prev = sets[j];
    if (!prev) continue;
    if (isWarmup(prev) !== isWarmup(target)) continue;
    if (prev.done && prev.w != null && prev.w !== '') {
      if (prev.mode === 'time' && prev.value != null && prev.value !== '') {
        return { w: String(prev.w), mode: 'time', value: String(prev.value) };
      }
      if (prev.mode === 'distance' && prev.value != null && prev.value !== '') {
        return { w: String(prev.w), mode: 'distance', value: String(prev.value) };
      }
      if (prev.r != null && prev.r !== '') return { w: String(prev.w), r: String(prev.r) };
    }
  }
  return null;
}

/** Catalogue aliases and unknown display names share one identity. */
export function sameExerciseIdentity(a, b) {
  const aId = canonicalExerciseId(a);
  const bId = canonicalExerciseId(b);
  if (aId && bId) return aId === bId;
  return normaliseExerciseName(a) === normaliseExerciseName(b);
}

/**
 * Validate a substitution/alternative against the exact stored day without
 * mutating it. The picker calls this before registering a custom exercise, so a
 * refused pick cannot leave a library entry behind; the mutation functions call
 * the same boundary themselves and cannot be bypassed.
 *
 * @param {any} weekData
 * @param {string} day
 * @param {string} sourceName
 * @param {string} newName
 * @param {{ mode?: 'swap'|'alternative' }} [options]
 * @returns {{ ok: boolean, mode: 'swap'|'alternative', reason?: 'missing'|'noop'|'duplicate'|'logged-work', duplicateKey?: string, loggedSets?: number }}
 */
export function validateExerciseSubstitution(weekData, day, sourceName, newName, options = {}) {
  const mode = options.mode === 'alternative' ? 'alternative' : 'swap';
  if (!sourceName || !newName || isUnsafeRecordKey(sourceName) || isUnsafeRecordKey(newName)) {
    return { ok: false, mode, reason: 'missing' };
  }
  if (sameExerciseIdentity(sourceName, newName)) return { ok: false, mode, reason: 'noop' };

  const dayLifts = weekData && weekData.lifts && weekData.lifts[day];
  if (!dayLifts || !Array.isArray(dayLifts[sourceName])) return { ok: false, mode, reason: 'missing' };
  const duplicateKey = Object.keys(dayLifts).find((name) =>
    name !== sourceName && sameExerciseIdentity(name, newName));
  if (duplicateKey) return { ok: false, mode, reason: 'duplicate', duplicateKey };

  const loggedSets = dayLifts[sourceName].filter(isCompletedSet).length;
  if (mode === 'swap' && loggedSets > 0) {
    return { ok: false, mode, reason: 'logged-work', loggedSets };
  }
  return { ok: true, mode, loggedSets };
}

/** The shape a stored row will render as, including a blank facade row. */
function rowModeForSwap(set, fallback) {
  if (!set || typeof set !== 'object') return fallback;
  const hasExplicitShape = set.mode === SET_MODE.REPS || set.mode === SET_MODE.TIME || set.mode === SET_MODE.DISTANCE
    || String(set.sec ?? '').trim() !== ''
    || String(set.dist ?? '').trim() !== ''
    || String(set.r ?? '').trim() !== '';
  return hasExplicitShape ? setModeOf(set) : fallback;
}

/** A blank replacement row that keeps only the warm-up structure. */
function blankSwapRow(set) {
  return set?.type === 'W'
    ? { w: '', r: '', c: false, type: 'W' }
    : { w: '', r: '', c: false };
}

/**
 * Swap one UNSTARTED exercise for another within a day, in place. Pure data
 * operation (mutates weekData, returns a result) so the cockpit's
 * executeSwapExercise is a thin wrapper and this is unit-testable.
 *
 * This is a substitution of scaffolding, not a relabel of work. A completed set
 * blocks the swap (`reason:'logged-work'`): the athlete adds an alternative
 * instead, and the performed exercise keeps its exact identity. For an
 * unstarted exercise the set count and position survive, but a different
 * exercise never inherits the old load, equipment context, role stamps or an
 * incompatible value shape. The explicit load is chosen again in the new card.
 *
 * @param {any} weekData
 * @param {string} day
 * @param {string} oldName
 * @param {string} newName
 * @param {{ lifts?: any[] }} [blueprint]
 * @param {{ oldMode?: string, newMode?: string }} [options]
 * @returns {{ ok: boolean, reason?: 'noop'|'missing'|'duplicate'|'logged-work', loggedSets?: number, setCount?: number, resetCount?: number }}
 */
export function applyExerciseSwap(weekData, day, oldName, newName, blueprint, options = {}) {
  const validation = validateExerciseSubstitution(weekData, day, oldName, newName, { mode: 'swap' });
  if (!validation.ok) return validation;

  const dayLifts = weekData.lifts[day];
  const sourceSets = dayLifts[oldName];
  const oldMode = options.oldMode || defaultSetModeForExercise(oldName);
  const newMode = options.newMode || defaultSetModeForExercise(newName);

  let resetCount = 0;
  const nextSets = [];
  for (const set of sourceSets) {
    // The old exercise's auto-generated ramp ladder is load-specific. It is not
    // evidence and must not follow the new exercise as a set of blank warm-ups.
    if (set?.ramp === true) continue;
    const sourceMode = rowModeForSwap(set, oldMode);
    if (sourceMode !== newMode) {
      nextSets.push(blankSwapRow(set));
      resetCount += 1;
      continue;
    }
    const next = { ...set, w: '', c: false };
    // A different exercise never reuses the old load or its equipment context.
    delete next.tw;
    delete next.tr;
    delete next.loadMode;
    delete next.bw;
    delete next.band;
    delete next.basis;
    delete next.setupId;
    delete next.isPR;
    delete next.prKind;
    // Role stamps and special targets belong to the old exercise's plan. A new
    // exercise starts with regular rows (warm-up structure is kept) rather than
    // inheriting a drop/failure/AMRAP target or a draft effort rating.
    delete next.role;
    delete next.roleReps;
    delete next.boPct;
    delete next.boSrc;
    delete next.failure;
    delete next.rpe;
    delete next.rir;
    if (next.type && next.type !== 'W') delete next.type;
    if (newMode === SET_MODE.TIME) {
      delete next.r;
      delete next.dist;
    } else if (newMode === SET_MODE.DISTANCE) {
      delete next.r;
      delete next.sec;
    } else {
      delete next.sec;
      delete next.dist;
    }
    nextSets.push(next);
  }
  if (!nextSets.some((set) => !isWarmupSet(set))) nextSets.push({ w: '', r: '', c: false });

  // Derive the display order BEFORE re-keying. If the saved order is missing,
  // `orderedLiftNames` reads the current lift keys; doing it after the delete
  // put the new exercise at the end instead of the old one's position.
  if (!weekData.liftOrder) weekData.liftOrder = {};
  let order = weekData.liftOrder[day];
  if (!Array.isArray(order) || !order.includes(oldName)) {
    order = orderedLiftNames(weekData, day, blueprint);
  }

  dayLifts[newName] = nextSets;
  delete dayLifts[oldName];

  // Preserve position in the explicit display order.
  weekData.liftOrder[day] = order.map(n => (n === oldName ? newName : n));

  // Carry structural meta (superset grouping, the athlete's set count), but not
  // the old ramp stamp. `replaces` is the blueprint slot this swap owns, so a
  // reload's scaffolding pass cannot re-seed the exercise it replaced.
  const meta = weekData.liftMeta && weekData.liftMeta[day];
  if (!weekData.liftMeta) weekData.liftMeta = {};
  if (!weekData.liftMeta[day]) weekData.liftMeta[day] = {};
  const oldMeta = meta?.[oldName] || {};
  const { autoRamp, alternativeFor, ...carriedMeta } = oldMeta;
  const workingRows = nextSets.filter((set) => !isWarmupSet(set)).length;
  weekData.liftMeta[day][newName] = {
    ...carriedMeta,
    origin: 'swap',
    replaces: oldMeta.replaces || oldName,
    // The substitution owns its materialised row count, so a later scaffolding
    // pass cannot re-prescribe the replacement and discard the athlete's drafts.
    plannedSets: workingRows,
  };
  if (meta?.[oldName]) delete meta[oldName];

  return { ok: true, setCount: nextSets.length, resetCount };
}

/**
 * Add an alternative exercise for the remaining work. The source exercise is
 * NEVER touched: its completed sets stay under its own name, and any unlogged
 * rows remain available to tick or remove through the existing controls.
 *
 * The alternative is fresh work, not a renamed plan. It gets blank regular
 * working rows (one per remaining unlogged source row, at least one) and no
 * inherited target, role, load or equipment context.
 *
 * @param {any} weekData
 * @param {string} day
 * @param {string} sourceName
 * @param {string} newName
 * @param {{ lifts?: any[] }} [blueprint]
 * @returns {{ ok: boolean, reason?: 'noop'|'missing'|'duplicate'|'logged-work', duplicateKey?: string, addedSets?: number }}
 */
export function applyExerciseAlternative(weekData, day, sourceName, newName, blueprint) {
  const validation = validateExerciseSubstitution(weekData, day, sourceName, newName, { mode: 'alternative' });
  if (!validation.ok) {
    return { ok: false, reason: validation.reason, duplicateKey: validation.duplicateKey };
  }

  const dayLifts = weekData.lifts[day];
  const remainingSets = dayLifts[sourceName].filter((set) =>
    !isWarmupSet(set) && !isCompletedSet(set) && !set?.type).length;
  const addedSets = Math.max(1, remainingSets);
  dayLifts[newName] = Array.from({ length: addedSets }, () => ({ w: '', r: '', c: false }));

  if (!weekData.liftOrder) weekData.liftOrder = {};
  let order = weekData.liftOrder[day];
  if (!Array.isArray(order) || !order.includes(sourceName)) {
    order = orderedLiftNames(weekData, day, blueprint);
  }
  const sourceIndex = order.indexOf(sourceName);
  const nextOrder = [...order];
  nextOrder.splice(sourceIndex >= 0 ? sourceIndex + 1 : nextOrder.length, 0, newName);
  weekData.liftOrder[day] = nextOrder;

  if (!weekData.liftMeta) weekData.liftMeta = {};
  if (!weekData.liftMeta[day]) weekData.liftMeta[day] = {};
  // The alternative is not authored in the programme, so its materialised row
  // count is the plan for this session. `plannedSets` keeps the card label and
  // the rows from disagreeing (the same field the athlete's ✕ uses).
  weekData.liftMeta[day][newName] = {
    origin: 'alternative', alternativeFor: sourceName, plannedSets: addedSets,
  };

  return { ok: true, addedSets };
}
