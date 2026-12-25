// @ts-check
// =============================================================================
// STRICT ANCHOR/PERFORMED EVIDENCE MATCHING
// (docs/design/advanced-programming-0.41/m1/src/progression/anchor-matching.js)
//
// One-to-one evidence matching for progression anchors. Structured evidence
// matches exact canonical set/block identities only; positional fallback is
// reserved for genuine legacy rows with no canonical identities and a validated
// compatible straight-set structure. Invalid/conflicting/ambiguous evidence
// fails closed with deterministic, actionable details.
// =============================================================================
import { isValidId } from '../prescription/identity.js';

const STRUCTURE_CLASSES = new Set(['drop', 'restPause', 'myoRep', 'cluster']);

function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function truthyCompleted(value) {
  return value === true || value === 'true' || value === 1 || value === '1' || value === 'on' || value === 'c';
}

function isWarmupSet(set) {
  return set?.class === 'warmup' || set?.isWarmup === true || String(set?.type || '').toUpperCase() === 'W';
}

function presentIdentity(value) {
  return value !== undefined && value !== null && value !== '';
}

/** @param {string} reason @param {Record<string, any>} [detail] @returns {{ ok: false, reason: string, [key: string]: any }} */
function fail(reason, detail = {}) {
  return /** @type {any} */ ({ ok: false, reason, ...detail });
}

/**
 * Match performed sets in one occurrence to prescribed anchor sets one-to-one.
 * @param {any} row
 * @param {any[]} anchors
 * @param {any[]} destinationSets
 * @param {'reps'|'time'|'distance'} [shape]
 * @returns {{ ok: true, sets: any[] } | { ok: false, reason: string, [key: string]: any }}
 */
export function matchPerformedAnchors(row, anchors, destinationSets, shape = 'reps') {
  if (!Array.isArray(anchors) || anchors.length === 0) {
    return fail('missing-anchor-definition');
  }
  if (!Array.isArray(destinationSets) || destinationSets.length === 0) {
    return fail('missing-anchor-definition');
  }
  const anchorById = new Map();
  const anchorBlockIds = new Set();
  for (const anchor of anchors) {
    if (!isRecord(anchor) || !isValidId(anchor.setId, 'pxs')) {
      return fail('invalid-anchor-identity');
    }
    if (!isValidId(anchor.blockId, 'pxb')) {
      return fail('invalid-anchor-identity', { setId: anchor.setId });
    }
    if (anchorById.has(anchor.setId)) {
      return fail('ambiguous-anchor-identity', { setId: anchor.setId });
    }
    anchorById.set(anchor.setId, anchor);
    anchorBlockIds.add(anchor.blockId);
  }

  const destinationById = new Map();
  const destinationBlockIds = new Set();
  for (const destinationSet of destinationSets) {
    if (!isRecord(destinationSet)) return fail('invalid-destination-identity');
    if (!isValidId(destinationSet.setId, 'pxs')) {
      return fail('invalid-anchor-identity', { setId: destinationSet.setId ?? null });
    }
    if (destinationById.has(destinationSet.setId)) {
      return fail('ambiguous-anchor-identity', { setId: destinationSet.setId });
    }
    if (!isValidId(destinationSet.blockId, 'pxb')) {
      return fail('invalid-anchor-identity', { setId: destinationSet.setId, blockId: destinationSet.blockId ?? null });
    }
    destinationById.set(destinationSet.setId, destinationSet);
    destinationBlockIds.add(destinationSet.blockId);
  }

  if (!Array.isArray(row?.sets) || row.sets.length === 0) {
    return fail('missing-evidence-sets');
  }

  const entries = [];
  const seenIds = new Set();
  const seenPerformedIds = new Set();
  let hasAnyCanonicalIdentity = false;
  for (const rawSet of row.sets) {
    if (!isRecord(rawSet)) return fail('invalid-evidence-set');
    const hasSetId = presentIdentity(rawSet.setId);
    const hasBlockId = presentIdentity(rawSet.blockId);
    const hasPerformedSetId = presentIdentity(rawSet.performedSetId);
    let setId = null;
    let blockId = null;
    if (hasSetId) {
      if (typeof rawSet.setId !== 'string' || !isValidId(rawSet.setId, 'pxs')) {
        return fail('invalid-evidence-identity', { setId: rawSet.setId ?? null });
      }
      setId = rawSet.setId;
    }
    if (hasBlockId) {
      if (typeof rawSet.blockId !== 'string' || !isValidId(rawSet.blockId, 'pxb')) {
        return fail('invalid-evidence-identity', { blockId: rawSet.blockId ?? null });
      }
      blockId = rawSet.blockId;
    }
    if (hasPerformedSetId) {
      if (typeof rawSet.performedSetId !== 'string' || !isValidId(rawSet.performedSetId, 'performedSet')) {
        return fail('invalid-evidence-identity', { performedSetId: rawSet.performedSetId ?? null });
      }
      if (seenPerformedIds.has(rawSet.performedSetId)) {
        return fail('duplicate-evidence-set', { performedSetId: rawSet.performedSetId });
      }
      seenPerformedIds.add(rawSet.performedSetId);
    }
    if (hasSetId || hasBlockId || hasPerformedSetId) hasAnyCanonicalIdentity = true;
    if (setId != null) {
      if (seenIds.has(setId)) return fail('duplicate-evidence-set', { setId });
      seenIds.add(setId);
      if (anchorById.has(setId) && isWarmupSet(rawSet)) {
        return fail('warmup-anchor-conflict', { setId });
      }
      if (destinationById.has(setId) && blockId != null
        && blockId !== destinationById.get(setId).blockId) {
        return fail('block-mismatch', { setId, blockId, expectedBlockId: destinationById.get(setId).blockId });
      }
    }
    entries.push({ set: rawSet, setId, blockId, warmup: isWarmupSet(rawSet) });
  }

  if (hasAnyCanonicalIdentity) {
    const mapped = new Map();
    const extras = [];
    for (const entry of entries) {
      if (entry.warmup) continue;
      if (entry.setId == null) {
        return fail('missing-evidence-identity');
      }
      const destinationSet = destinationById.get(entry.setId);
      if (!destinationSet) {
        if (entry.blockId != null && !destinationBlockIds.has(entry.blockId)) {
          // Canonical block identity explicitly belongs to another block in the
          // same session; it is out of scope for this destination and cannot
          // contaminate this block's anchors.
          continue;
        }
        extras.push(entry.setId);
        continue;
      }
      if (entry.blockId != null && entry.blockId !== destinationSet.blockId) {
        return fail('block-mismatch', { setId: entry.setId, blockId: entry.blockId, expectedBlockId: destinationSet.blockId });
      }
      if (entry.set.exerciseId != null && destinationSet.exerciseId != null
        && String(entry.set.exerciseId) !== String(destinationSet.exerciseId)) {
        return fail('exercise-mismatch', { setId: entry.setId, exerciseId: entry.set.exerciseId });
      }
      if (isWarmupSet(destinationSet) !== entry.warmup) {
        return fail('class-mismatch', { setId: entry.setId });
      }
      const anchor = anchorById.get(entry.setId);
      if (!anchor) continue;
      if (!truthyCompleted(entry.set.completed ?? entry.set.c)) {
        return fail('incomplete-anchor-set', { setId: entry.setId });
      }
      mapped.set(entry.setId, entry.set);
    }
    if (extras.length) {
      return fail('unmatched-evidence-set', { extraSetIds: [...new Set(extras)].sort() });
    }
    const matched = [];
    const missing = [];
    for (const anchor of anchors) {
      const set = mapped.get(anchor.setId);
      if (!set) missing.push(anchor.setId);
      else matched.push(set);
    }
    if (missing.length) {
      return fail('missing-anchor-set', { missingSetIds: missing });
    }
    return { ok: true, sets: matched };
  }

  // Genuine legacy positional fallback: no canonical identities anywhere in the
  // performed row, a single destination block, matching counts and compatible
  // straight-set structure.
  if (anchorBlockIds.size !== 1) {
    return fail('ambiguous-legacy-blocks', { blockIds: [...anchorBlockIds].sort() });
  }
  const performed = entries.filter((entry) => !entry.warmup);
  if (performed.length !== anchors.length) {
    return fail('legacy-anchor-count-mismatch', { expectedCount: anchors.length, actualCount: performed.length });
  }
  const matched = [];
  for (let index = 0; index < anchors.length; index += 1) {
    const anchor = anchors[index];
    const entry = performed[index];
    const set = entry.set;
    if (set.shape != null && String(set.shape) !== String(anchor.shape || shape)) {
      return fail('legacy-structure-mismatch', { setId: anchor.setId, reason: 'shape-mismatch' });
    }
    if (String(anchor.class || 'working') !== 'working') {
      return fail('legacy-structure-mismatch', { setId: anchor.setId, reason: 'anchor-class-mismatch' });
    }
    if (set.class != null && String(set.class) !== String(anchor.class || 'working')) {
      return fail('legacy-structure-mismatch', { setId: anchor.setId, reason: 'class-mismatch' });
    }
    if (set.loadMode != null && String(set.loadMode) !== String(anchor.loadMode || 'weighted')) {
      return fail('legacy-structure-mismatch', { setId: anchor.setId, reason: 'load-mode-mismatch' });
    }
    if (STRUCTURE_CLASSES.has(String(anchor.class))) {
      return fail('legacy-structure-mismatch', { setId: anchor.setId, reason: 'structured-anchor' });
    }
    if (!truthyCompleted(set.completed ?? set.c)) {
      return fail('incomplete-anchor-set', { setId: anchor.setId });
    }
    matched.push(set);
  }
  return { ok: true, sets: matched };
}
