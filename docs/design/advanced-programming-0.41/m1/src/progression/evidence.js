// @ts-check
// =============================================================================
// EVIDENCE COMPARABILITY (docs/design/advanced-programming-0.41/m1/src/progression/evidence.js)
//
// Date-strict comparable evidence for the M1 evaluator: scope, slot, exercise,
// setup, environment, target signature/convention, finished/complete state and
// explicit adapted/reduced/deload/substitution context. Invalid/incomplete
// latest occurrences hard-block; explicit non-evidence contexts are skipped so
// an older clean occurrence may still be used.
// =============================================================================
import { daysBetween } from '../../../../../../js/dates.js';
import { isValidId } from '../prescription/identity.js';

const ANCHOR_CLASSES = new Set(['working', 'top', 'amrap', 'failure']);
const STRUCTURE_CLASSES = new Set(['drop', 'restPause', 'myoRep', 'cluster']);
const WEEKDAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

function isRecord(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function round2(v) {
  return Math.round(Number(v) * 100) / 100;
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function normSignature(value) {
  if (value == null || value === '') return 'legacy';
  return String(value);
}
function setField(set, ...keys) {
  for (const key of keys) if (set?.[key] != null) return set[key];
  return null;
}

function isWarmupSet(set) {
  return set?.class === 'warmup' || set?.isWarmup === true || String(set?.type || '').toUpperCase() === 'W';
}

function truthyCompleted(value) {
  return value === true || value === 'true' || value === 1 || value === '1' || value === 'on' || value === 'c';
}

function explicitIncompleteFlag(set) {
  if (Object.prototype.hasOwnProperty.call(set, 'completed')) {
    return set.completed !== undefined && set.completed !== null && !truthyCompleted(set.completed);
  }
  if (Object.prototype.hasOwnProperty.call(set, 'c')) {
    return set.c !== undefined && set.c !== null && !truthyCompleted(set.c);
  }
  return false;
}

function resolveEvidenceAnchorScope(destination) {
  if (Array.isArray(destination?.anchorSetIds)) {
    return {
      explicit: true,
      anchorIds: new Set(destination.anchorSetIds),
      anchorClasses: new Set(Array.isArray(destination.anchorClasses) ? destination.anchorClasses : []),
      destinationBlocks: new Set(Array.isArray(destination.destinationBlockIds) ? destination.destinationBlockIds : []),
    };
  }
  if (Array.isArray(destination?.sets)) {
    const anchors = destination.sets.filter((set) => {
      if (!isRecord(set) || isWarmupSet(set)) return false;
      const cls = String(set.class || 'working');
      if (STRUCTURE_CLASSES.has(cls)) return false;
      if (set.progressionEligible === false) return false;
      if (cls === 'backoff') return set.progressionEligible === true;
      return ANCHOR_CLASSES.has(cls);
    });
    return {
      explicit: true,
      anchorIds: new Set(anchors.map((set) => set.setId)),
      anchorClasses: new Set(anchors.map((set) => String(set.class || 'working'))),
      destinationBlocks: new Set(destination.sets.map((set) => set.blockId)),
    };
  }
  return null;
}

function hasRelevantIncompleteSet(row, destination) {
  const sets = Array.isArray(row.sets) ? row.sets : [];
  const scope = resolveEvidenceAnchorScope(destination);
  const rowHasCanonicalIdentity = sets.some((set) => isRecord(set)
    && ((typeof set.setId === 'string' && set.setId !== '')
      || (typeof set.blockId === 'string' && set.blockId !== '')
      || (typeof set.performedSetId === 'string' && set.performedSetId !== '')));
  for (const set of sets) {
    if (!isRecord(set) || isWarmupSet(set)) continue;
    const blockId = typeof set.blockId === 'string' && set.blockId ? set.blockId : null;
    const setId = typeof set.setId === 'string' && set.setId ? set.setId : null;
    if (scope?.explicit) {
      if (setId != null) {
        if (scope.anchorIds.has(setId) && explicitIncompleteFlag(set)) return true;
        continue;
      }
      if (rowHasCanonicalIdentity) {
        // Mixed canonical + identity-less rows are rejected by the strict
        // matcher as missing/unmatched evidence rather than as occurrence-wide
        // incompleteness, unless the row explicitly belongs to a foreign block.
        continue;
      }
      if (blockId != null && scope.destinationBlocks.size > 0 && !scope.destinationBlocks.has(blockId)) continue;
      if (set.exerciseId != null && destination.exerciseId != null
        && String(set.exerciseId) !== String(destination.exerciseId)) continue;
      const cls = String(set.class || (String(set.type || '').toUpperCase() === 'D' ? 'drop' : 'working'));
      if (STRUCTURE_CLASSES.has(cls)) continue;
      if (scope.anchorClasses.size > 0 && !scope.anchorClasses.has(cls)) continue;
      if (explicitIncompleteFlag(set)) return true;
      continue;
    }
    if (blockId != null && set.exerciseId != null && destination.exerciseId != null
      && String(set.exerciseId) !== String(destination.exerciseId)) continue;
    const cls = String(set.class || 'working');
    if (STRUCTURE_CLASSES.has(cls) || cls === 'backoff') continue;
    if (ANCHOR_CLASSES.has(cls) && explicitIncompleteFlag(set)) return true;
  }
  return false;
}

/** @param {unknown} ageDays */
export function returnStageForDays(ageDays) {
  const age = Number(ageDays);
  if (!Number.isFinite(age) || age < 0) return 'normal';
  if (age < 15) return 'normal';
  if (age <= 41) return 'ease-back';
  return 'restart';
}

export function resolveReturnStage({ destinationDate, lastCleanTrainingDate }) {
  if (!validDate(destinationDate) || !validDate(lastCleanTrainingDate)) return { stage: 'normal', days: null };
  const days = daysBetween(lastCleanTrainingDate, destinationDate);
  if (days == null || days < 0) return { stage: 'normal', days: null };
  return { stage: returnStageForDays(days), days };
}

/**
 * Determine whether one occurrence row is comparable with a destination.
 * Returns reasons rather than silently dropping malformed/unrelated rows.
 * @param {any} row
 * @param {any} destination
 * @param {{ allowLegacySetup?:boolean, allowLegacyEnvironment?:boolean, allowLegacyTarget?:boolean }} [options]
 */
export function classifyOccurrence(row, destination, options = {}) {
  const identityReasons = [];
  const nonEvidenceReasons = [];
  const blockingReasons = [];
  const warnings = [];
  if (!isRecord(row)) return { comparable: false, blocking: false, identityReasons: ['invalid-row'], nonEvidenceReasons, blockingReasons, warnings };
  if (destination.sessionOccurrenceId && row.sessionOccurrenceId && row.sessionOccurrenceId === destination.sessionOccurrenceId) {
    identityReasons.push('same-session');
  }
  if (typeof row.sessionOccurrenceId !== 'string' || !row.sessionOccurrenceId) {
    identityReasons.push('missing-session-identity');
  } else if (!isValidId(row.sessionOccurrenceId, 'ses')) {
    identityReasons.push('invalid-session-identity');
  }
  if (!validDate(row.sessionDate) || !validDate(destination.destinationDate)) {
    identityReasons.push('invalid-date');
    return { comparable: false, blocking: false, identityReasons, nonEvidenceReasons, blockingReasons, warnings };
  }
  if (row.sessionDate >= destination.destinationDate) identityReasons.push('not-prior-date');
  if (destination.activationId && row.activationId !== destination.activationId) identityReasons.push('activation-mismatch');
  if (destination.programId && row.programId !== destination.programId) identityReasons.push('program-mismatch');
  if (destination.exerciseId && row.exerciseId !== destination.exerciseId) identityReasons.push('exercise-mismatch');
  if (destination.daySlot && row.daySlot && destination.daySlot !== row.daySlot) identityReasons.push('slot-mismatch');
  if (destination.daySlot && row.daySlot && !WEEKDAYS.has(row.daySlot)) identityReasons.push('invalid-slot');
  const destinationBlocks = Array.isArray(destination.destinationBlockIds)
    ? destination.destinationBlockIds.filter((id) => typeof id === 'string' && id) : [];
  if (destinationBlocks.length && Array.isArray(row.sets) && row.sets.length
    && row.sets.every((set) => isRecord(set) && typeof set.blockId === 'string' && set.blockId)) {
    const rowBlocks = [...new Set(row.sets.map((set) => set.blockId))];
    if (rowBlocks.every((id) => !destinationBlocks.includes(id))) {
      identityReasons.push('block-mismatch');
    }
  }

  // Environment/setup exact buckets with explicit legacy opt-in only.
  const dEnv = destination.equipmentProfileId ?? null;
  const rEnv = row.equipmentProfileId ?? null;
  if (dEnv !== rEnv) {
    if (dEnv == null || rEnv == null) {
      if (options.allowLegacyEnvironment === true) warnings.push('legacy-environment');
      else identityReasons.push('environment-mismatch');
    } else identityReasons.push('environment-mismatch');
  }
  const dSetup = destination.setupId ?? null;
  const rSetup = row.setupId ?? null;
  if (dSetup !== rSetup) {
    if (dSetup == null || rSetup == null) {
      if (options.allowLegacySetup === true) warnings.push('legacy-setup');
      else identityReasons.push('setup-mismatch');
    } else identityReasons.push('setup-mismatch');
  }
  const dTarget = normSignature(destination.targetSignature);
  const rTarget = normSignature(row.targetSignature);
  if (dTarget !== rTarget) {
    if (options.allowLegacyTarget === true && (row.targetSignature == null || row.targetSignature === '')) warnings.push('legacy-target');
    else identityReasons.push('target-mismatch');
  }
  const dConv = normSignature(destination.conventionKey);
  const rConv = normSignature(row.conventionKey);
  if (dConv !== rConv) identityReasons.push('convention-mismatch');
  for (const key of ['loadMode', 'loadClass', 'basis', 'calcCohort']) {
    if (destination[key] != null && row[key] != null && destination[key] !== row[key]) {
      identityReasons.push('convention-mismatch');
      break;
    }
  }

  // Explicit non-evidence contexts are skipped (never anchors) so older clean
  // evidence remains usable.
  if (['skipped', 'missed', 'planned', 'cancelled'].includes(String(row.status || ''))) {
    nonEvidenceReasons.push('not-performed-session');
  }
  if (row.adapted === true) nonEvidenceReasons.push('adapted-session');
  if (row.reducedTraining === true || row.sessionContext?.reducedTraining === true) nonEvidenceReasons.push('reduced-session');
  if (row.deload === true || row.sessionContext?.deload === true) nonEvidenceReasons.push('deload-session');
  if (row.substituted === true || row.origin === 'swap') nonEvidenceReasons.push('substituted');
  if (row.techniqueOnly === true) nonEvidenceReasons.push('technique-only');
  if (row.sessionState === 'adapted' || row.sessionState === 'return-adjusted' || row.sessionState === 'reduced') {
    if (!nonEvidenceReasons.length) nonEvidenceReasons.push('non-evidence-session');
  }

  // Status/completeness is evaluated only after identity/context checks.
  if (identityReasons.length === 0 && nonEvidenceReasons.length === 0) {
    if (row.status !== 'finished') blockingReasons.push('unfinished');
    if (row.complete !== true) blockingReasons.push('incomplete');
    if (Array.isArray(row.sets) && hasRelevantIncompleteSet(row, destination)) blockingReasons.push('incomplete');
    if (Array.isArray(row.sets) && row.sets.length === 0 && blockingReasons.length === 0) blockingReasons.push('incomplete');
    if (blockingReasons.length > 1) blockingReasons.splice(1, blockingReasons.length - 1, ...new Set(blockingReasons.slice(1)));
  }
  const comparable = identityReasons.length === 0 && nonEvidenceReasons.length === 0 && blockingReasons.length === 0;
  return {
    comparable,
    blocking: blockingReasons.length > 0 && identityReasons.length === 0 && nonEvidenceReasons.length === 0,
    identityReasons, nonEvidenceReasons, blockingReasons, warnings,
  };
}

function sortRowsNewestFirst(rows) {
  return [...rows].sort((a, b) => {
    const ad = validDate(a?.sessionDate) ? a.sessionDate : '';
    const bd = validDate(b?.sessionDate) ? b.sessionDate : '';
    if (ad !== bd) return bd.localeCompare(ad);
    const at = Date.parse(String(a?.sessionStartedAt ?? a?.startedAt ?? ''));
    const bt = Date.parse(String(b?.sessionStartedAt ?? b?.startedAt ?? ''));
    if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt) return bt - at;
    return String(b?.sessionOccurrenceId || '').localeCompare(String(a?.sessionOccurrenceId || ''));
  });
}

/**
 * Build comparable evidence for a destination. Latest incomplete occurrence
 * blocks; explicit non-evidence/mismatched rows are reported and skipped.
 * @param {any[]} history
 * @param {any} destination
 * @param {any} [options]
 */
export function buildComparableEvidence(history, destination, options = {}) {
  const rows = Array.isArray(history) ? history : [];
  const excluded = [];
  const warnings = [];
  let blocked = null;
  const comparable = [];
  const sorted = sortRowsNewestFirst(rows);
  const occurrenceCounts = new Map();
  for (const row of sorted) {
    if (isRecord(row) && typeof row.sessionOccurrenceId === 'string' && row.sessionOccurrenceId) {
      occurrenceCounts.set(row.sessionOccurrenceId, (occurrenceCounts.get(row.sessionOccurrenceId) || 0) + 1);
    }
  }
  for (const row of sorted) {
    const classification = classifyOccurrence(row, destination, options);
    const occurrenceId = row?.sessionOccurrenceId;
    const duplicateOccurrence = typeof occurrenceId === 'string' && occurrenceId
      && (occurrenceCounts.get(occurrenceId) || 0) > 1;
    if (duplicateOccurrence) {
      excluded.push({
        sessionOccurrenceId: occurrenceId,
        sessionDate: row?.sessionDate ?? null,
        reasons: [...new Set([
          'duplicate-session-identity',
          ...classification.identityReasons,
          ...classification.nonEvidenceReasons,
          ...classification.blockingReasons,
        ])],
      });
      continue;
    }
    if (classification.comparable) {
      comparable.push(row);
      for (const warning of classification.warnings) if (!warnings.includes(warning)) warnings.push(warning);
      continue;
    }
    if (classification.blocking) {
      if (comparable.length === 0 && blocked == null) {
        blocked = { row, reasons: classification.blockingReasons };
        break;
      }
      excluded.push({
        sessionOccurrenceId: row?.sessionOccurrenceId ?? null,
        sessionDate: row?.sessionDate ?? null,
        reasons: [...new Set(['older-incomplete-session', ...classification.blockingReasons])],
        blockingReasons: [...classification.blockingReasons],
        supersededBy: comparable[0]?.sessionOccurrenceId ?? null,
      });
      continue;
    }
    if (classification.identityReasons.length || classification.nonEvidenceReasons.length || classification.blockingReasons.length) {
      excluded.push({
        sessionOccurrenceId: row?.sessionOccurrenceId ?? null,
        sessionDate: row?.sessionDate ?? null,
        reasons: [...classification.identityReasons, ...classification.nonEvidenceReasons, ...classification.blockingReasons],
      });
    }
  }
  const latest = comparable[0] || null;
  let confidence = 'none';
  if (blocked) confidence = 'low';
  else if (latest) {
    if (warnings.length) confidence = 'moderate';
    else if (Array.isArray(latest.sets) && latest.sets.length <= 1) confidence = 'low';
    else confidence = 'high';
  }
  const lastCleanTrainingDate = options.lastCleanTrainingDate && validDate(options.lastCleanTrainingDate)
    ? options.lastCleanTrainingDate
    : (latest?.sessionDate || null);
  return {
    comparable,
    latest,
    excluded,
    blocked: blocked ? {
      sessionOccurrenceId: blocked.row?.sessionOccurrenceId ?? null,
      sessionDate: blocked.row?.sessionDate ?? null,
      reasons: blocked.reasons,
    } : null,
    warnings,
    confidence,
    lastCleanTrainingDate,
  };
}

function isAnchorSet(set, anchorFilter) {
  if (!isRecord(set) || set.completed === false) return false;
  if (anchorFilter) return anchorFilter(set);
  const cls = String(set.class || 'working');
  return !STRUCTURE_CLASSES.has(cls) && cls !== 'warmup' && cls !== 'backoff' && ANCHOR_CLASSES.has(cls);
}

/**
 * Detect the approved repeated-stall pattern over the three newest comparable
 * occurrences: same load/target, all miss the ceiling, span 14–56 days, no
 * >1% e1RM (or metric) improvement.
 */
/** @param {any[]} comparable @param {any} [options] */
export function detectRepeatedStall(comparable, options = {}) {
  const rows = Array.isArray(comparable) ? comparable.slice(0, 3) : [];
  if (rows.length < 3) return { stalled: false, reason: 'insufficient-sessions' };
  const shape = options.shape || 'reps';
  const threshold = Number(options.threshold);
  if (!('threshold' in options) || !Number.isFinite(threshold)) return { stalled: false, reason: 'missing-threshold' };
  const anchorSets = [];
  for (const row of rows) {
    let sets;
    if (typeof options.matchSets === 'function') {
      sets = options.matchSets(row);
      if (!Array.isArray(sets)) return { stalled: false, reason: 'invalid-anchor-evidence' };
    } else {
      sets = (Array.isArray(row?.sets) ? row.sets : []).filter((set) => isAnchorSet(set, options.anchorFilter));
    }
    if (!sets.length) return { stalled: false, reason: 'missing-anchor-sets' };
    anchorSets.push(sets);
  }
  const metricValues = [];
  let commonLoad = null;
  for (let i = 0; i < 3; i += 1) {
    const sets = anchorSets[i];
    if (shape === 'reps') {
      const reps = sets.map((set) => Number(set.reps ?? set.r));
      if (reps.some((n) => !Number.isFinite(n))) return { stalled: false, reason: 'invalid-reps' };
      if (reps.every((n) => n >= threshold)) return { stalled: false, reason: 'not-all-misses' };
      const loads = sets.map((set) => Number(set.loadKg ?? set.w ?? 0));
      if (loads.some((n) => !(n > 0))) return { stalled: false, reason: 'missing-load' };
      const first = round2(loads[0]);
      if (loads.some((n) => Math.abs(round2(n) - first) > 1e-6)) return { stalled: false, reason: 'mixed-loads' };
      if (commonLoad == null) commonLoad = first;
      else if (Math.abs(commonLoad - first) > 1e-6) return { stalled: false, reason: 'load-changed' };
      const e1rms = sets.map((set, idx) => loads[idx] * (1 + Number(set.reps ?? set.r) / 30));
      metricValues.push(Math.max(...e1rms));
    } else if (shape === 'time') {
      const values = sets.map((set) => Number(set.durationSec ?? set.sec));
      if (values.some((n) => !Number.isFinite(n) || n <= 0)) return { stalled: false, reason: 'invalid-duration' };
      if (values.every((n) => n >= threshold)) return { stalled: false, reason: 'not-all-misses' };
      metricValues.push(Math.max(...values));
    } else if (shape === 'distance') {
      const values = sets.map((set) => Number(set.distanceM ?? set.dist));
      if (values.some((n) => !Number.isFinite(n) || n <= 0)) return { stalled: false, reason: 'invalid-distance' };
      if (values.every((n) => n >= threshold)) return { stalled: false, reason: 'not-all-misses' };
      metricValues.push(Math.max(...values));
    } else return { stalled: false, reason: 'unsupported-shape' };
  }
  const latestDate = rows[0]?.sessionDate;
  const oldestDate = rows[2]?.sessionDate;
  const spanDays = daysBetween(oldestDate, latestDate);
  if (spanDays == null || spanDays < 14 || spanDays > 56) return { stalled: false, reason: 'span-out-of-range' };
  const latestMetric = metricValues[0];
  const priorBest = Math.max(metricValues[1], metricValues[2]);
  if (shape === 'reps') {
    if (latestMetric > priorBest * 1.01 + 1e-9) return { stalled: false, reason: 'e1rm-progressed' };
  } else if (latestMetric > priorBest + 1e-9) {
    return { stalled: false, reason: 'metric-progressed' };
  }
  return {
    stalled: true,
    reason: 'repeated-stall',
    sessions: 3,
    spanDays,
    dates: rows.map((row) => row.sessionDate),
    sessionOccurrenceIds: rows.map((row) => row.sessionOccurrenceId || null),
    loadKg: commonLoad,
    latestMetric: round2(latestMetric),
    priorBestMetric: round2(priorBest),
  };
}

export { ANCHOR_CLASSES, STRUCTURE_CLASSES, validDate, setField };