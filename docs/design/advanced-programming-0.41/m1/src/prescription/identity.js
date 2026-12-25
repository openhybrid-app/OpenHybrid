// @ts-check
// =============================================================================
// PRESCRIPTION IDENTITY (docs/design/advanced-programming-0.41/m1/src/prescription/identity.js)
//
// Stable, globally unique identities and deterministic occurrence keys for the
// dormant M1 prescription/progression contracts. Pure: no DOM, no storage, no
// mutation. Callers may inject a suffix/timestamp for deterministic fixtures.
// =============================================================================
import { secureRandomSuffix } from '../../../../../../js/util/secure-id.js';

export const ID_PREFIXES = Object.freeze({
  activation: 'act',
  program: 'prg',
  customExercise: 'cx',
  block: 'pxb',
  set: 'pxs',
  segment: 'pxg',
  occurrence: 'occ',
  session: 'ses',
  performedSet: 'pfs',
  performedSegment: 'pms',
  trainingMax: 'tm',
  override: 'ovr',
  recommendation: 'rec',
});

/** @type {Set<string>} */
const TIME_SUFFIX_PREFIXES = new Set([
  ID_PREFIXES.activation, ID_PREFIXES.program, ID_PREFIXES.customExercise,
  ID_PREFIXES.block, ID_PREFIXES.set, ID_PREFIXES.segment, ID_PREFIXES.session,
  ID_PREFIXES.performedSet, ID_PREFIXES.performedSegment, ID_PREFIXES.trainingMax,
  ID_PREFIXES.override,
]);
const ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

/** @param {unknown} value */
function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function base36Time(value) {
  const n = Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : Date.now();
  return n.toString(36);
}

/**
 * Create a collision-resistant id using the repository crypto-backed suffix.
 * @param {string} prefix
 * @param {{ suffix?: string, timestamp?: number }} [options]
 */
export function newId(prefix, options = {}) {
  if (typeof prefix !== 'string' || !/^[a-z][a-z0-9]*$/.test(prefix)) {
    throw new Error('identity: invalid prefix');
  }
  const rawSuffix = options.suffix != null ? String(options.suffix) : secureRandomSuffix(8);
  const suffix = rawSuffix.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || secureRandomSuffix(8);
  if (TIME_SUFFIX_PREFIXES.has(prefix)) {
    return `${prefix}_${base36Time(options.timestamp)}_${suffix}`;
  }
  return `${prefix}_${suffix}`;
}

/** @param {unknown} value @param {string} [prefix] */
export function isValidId(value, prefix) {
  if (typeof value !== 'string' || !ID_RE.test(value) || value.length > 80) return false;
  if (!prefix) return true;
  const expected = /** @type {Record<string, string>} */ (ID_PREFIXES)[prefix] || prefix;
  if (!value.startsWith(`${expected}_`)) return false;
  return value.length > expected.length + 1;
}

export const newActivationId = (/** @type {any} */ options = {}) => newId('act', options);
export const newProgramId = (/** @type {any} */ options = {}) => newId('prg', options);
export const newCustomExerciseId = (/** @type {any} */ options = {}) => newId('cx', options);
export const newBlockId = (/** @type {any} */ options = {}) => newId('pxb', options);
export const newSetId = (/** @type {any} */ options = {}) => newId('pxs', options);
export const newSegmentId = (/** @type {any} */ options = {}) => newId('pxg', options);
export const newSessionOccurrenceId = (/** @type {any} */ options = {}) => newId('ses', options);
export const newPerformedSetId = (/** @type {any} */ options = {}) => newId('pfs', options);
export const newPerformedSegmentId = (/** @type {any} */ options = {}) => newId('pms', options);
export const newTrainingMaxId = (/** @type {any} */ options = {}) => newId('tm', options);
export const newOverrideId = (/** @type {any} */ options = {}) => newId('ovr', options);

/**
 * Canonical JSON for stable hashing (object keys sorted; arrays keep order).
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  const record = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalStringify(record[key])}`).join(',')}}`;
}

/** Deterministic 64-bit FNV-1a hex digest for identity keys (not a security hash). */
export function stableHash(value) {
  const text = typeof value === 'string' ? value : canonicalStringify(value);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Stable identity of a planned program slot within one activation. A moved
 * workout keeps this id and changes its actual sessionDate; a repeated slot
 * increments repeatIndex.
 * @param {{ activationId: string, programId: string, weekNumber: number, dayKey: string, repeatIndex?: number }} input
 */
export function scheduledOccurrenceId(input) {
  if (!isRecord(input) || !input.activationId || !input.programId || !input.dayKey) {
    throw new Error('identity: scheduled occurrence requires activationId, programId and dayKey');
  }
  const week = Number(input.weekNumber);
  if (!Number.isInteger(week) || week < 1) throw new Error('identity: weekNumber must be a positive integer');
  const repeat = input.repeatIndex == null ? 0 : Number(input.repeatIndex);
  if (!Number.isInteger(repeat) || repeat < 0) throw new Error('identity: repeatIndex must be >= 0');
  return `occ_${stableHash({ activationId: input.activationId, programId: input.programId, weekNumber: week, dayKey: input.dayKey, repeatIndex: repeat }).slice(0, 16)}`;
}

/** Stable, override-independent recommendation identity for one evaluation scope. */
export function recommendationIdFor(scope) {
  return `rec_${stableHash(scope).slice(0, 16)}`;
}

/**
 * Mint a new id, retrying deterministic suffix variants on collision (max 8).
 * @param {string} prefix
 * @param {Iterable<string>|Set<string>} existingIds
 * @param {{ suffix?: string, timestamp?: number, idFactory?: Function }} [options]
 */
export function newUniqueId(prefix, existingIds = [], options = {}) {
  const existing = existingIds instanceof Set ? existingIds : new Set(existingIds || []);
  const timestamp = options.timestamp == null ? Date.now() : options.timestamp;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const seeded = options.suffix != null
      ? `${String(options.suffix).replace(/[^A-Za-z0-9]/g, '').slice(0, 14)}${attempt ? `x${attempt}` : ''}`
      : undefined;
    const candidate = options.idFactory
      ? options.idFactory(prefix, { attempt, timestamp, suffix: seeded })
      : newId(prefix, { suffix: seeded, timestamp });
    if (!existing.has(candidate) && isValidId(candidate, prefix)) return candidate;
  }
  throw new Error(`identity: could not allocate unique ${prefix} id after 8 attempts`);
}

/**
 * Repair one id (missing/malformed/duplicate) with a fresh unique id, or keep
 * it unchanged when valid/unused. Returns provenance for the import report.
 * @param {unknown} candidate
 * @param {string} prefix
 * @param {Iterable<string>|Set<string>} usedIds
 * @param {{ idFactory?: Function, suffix?: string, timestamp?: number, repair?: boolean }} [options]
 */
export function repairId(candidate, prefix, usedIds, options = {}) {
  const used = usedIds instanceof Set ? usedIds : new Set(usedIds || []);
  const valid = isValidId(candidate, prefix);
  if (valid && !used.has(/** @type {string} */ (candidate))) {
    return { id: /** @type {string} */ (candidate), repaired: false, reason: null };
  }
  const reason = !valid ? 'invalid-id' : 'duplicate-id';
  if (options.repair === false) {
    return { id: valid ? candidate : null, repaired: false, reason, error: true };
  }
  const id = newUniqueId(prefix, used, options);
  return { id, repaired: true, reason, previous: candidate ?? null };
}

/**
 * Copy a prescription plan with new block/set/segment ids. Internal set
 * references are remapped to the copied sets; no caller objects are mutated.
 * @param {any} plan
 * @param {{ idFactory?: Function, timestamp?: number, suffixPrefix?: string }} [options]
 */
export function clonePlanWithNewIds(plan, options = {}) {
  if (!isRecord(plan) || !isRecord(plan.days)) throw new Error('identity: plan with days required');
  const usedBlocks = new Set();
  const usedSets = new Set();
  const usedSegments = new Set();
  let counter = 0;
  const next = (prefix, used) => {
    counter += 1;
    const suffix = options.suffixPrefix ? `${options.suffixPrefix}${counter}` : undefined;
    return newUniqueId(prefix, used, { idFactory: options.idFactory, timestamp: options.timestamp, suffix });
  };
  const out = JSON.parse(JSON.stringify(plan));
  for (const day of Object.keys(out.days)) {
    const blocks = Array.isArray(out.days[day]) ? out.days[day] : [];
    for (const block of blocks) {
      const oldBlockId = block.blockId;
      const newBlockIdValue = next('pxb', usedBlocks);
      usedBlocks.add(newBlockIdValue);
      block.copiedFrom = block.copiedFrom || (oldBlockId ? { kind: 'copy', sourceId: oldBlockId } : null);
      block.blockId = newBlockIdValue;
      const setIdMap = new Map();
      const sets = Array.isArray(block.sets) ? block.sets : [];
      for (const set of sets) {
        if (set?.setId) setIdMap.set(set.setId, next('pxs', usedSets));
      }
      for (const set of sets) {
        const oldSetId = set.setId;
        set.setId = setIdMap.get(oldSetId) || next('pxs', usedSets);
        usedSets.add(set.setId);
        if (isRecord(set.load) && set.load.refSetId) {
          const mapped = setIdMap.get(set.load.refSetId);
          if (mapped) set.load = { ...set.load, refSetId: mapped };
        }
        if (Array.isArray(set.segments)) {
          for (const segment of set.segments) {
            segment.segmentId = next('pxg', usedSegments);
            usedSegments.add(segment.segmentId);
            if (isRecord(segment.load) && segment.load.refSetId) {
              const mapped = setIdMap.get(segment.load.refSetId);
              if (mapped) segment.load = { ...segment.load, refSetId: mapped };
            }
          }
        }
      }
    }
  }
  return out;
}

/**
 * Is a session-scoped override active for this destination/occurrence state?
 * @param {any} override
 * @param {{ sessionOccurrenceId?: string|null, destinationDate?: string|null, nowISO?: string|null, sessionEnded?: boolean }} context
 */
export function overrideState(override, context = {}) {
  if (!isRecord(override)) return { active: false, reason: 'missing' };
  if (context.sessionEnded === true) return { active: false, reason: 'session-ended' };
  if (override.scope !== 'session') return { active: false, reason: 'invalid-scope' };
  if (!isValidId(override.overrideId, 'ovr')) return { active: false, reason: 'invalid-id' };
  const boundOccurrence = override.sessionOccurrenceId;
  const destinationOccurrence = context.sessionOccurrenceId;
  if (typeof boundOccurrence !== 'string' || !boundOccurrence
    || typeof destinationOccurrence !== 'string' || !destinationOccurrence) {
    return { active: false, reason: 'missing-session-binding' };
  }
  if (!isValidId(boundOccurrence, 'ses') || !isValidId(destinationOccurrence, 'ses')) {
    return { active: false, reason: 'invalid-session-binding' };
  }
  if (boundOccurrence !== destinationOccurrence) {
    return { active: false, reason: 'session-mismatch' };
  }
  if (override.expired === true) return { active: false, reason: 'expired' };
  if (override.expiresAt != null) {
    const expires = Date.parse(String(override.expiresAt));
    if (!Number.isFinite(expires)) return { active: false, reason: 'invalid-expiry' };
    const date = context.destinationDate ? Date.parse(`${String(context.destinationDate)}T23:59:59.999Z`) : null;
    if (date != null && expires <= date) return { active: false, reason: 'expired' };
    if (context.nowISO) {
      const now = Date.parse(context.nowISO);
      if (Number.isFinite(now) && expires <= now) return { active: false, reason: 'expired' };
    }
  }
  if (!isValidId(override.overrideId, 'ovr')) return { active: false, reason: 'invalid-id' };
  return { active: true, reason: null };
}