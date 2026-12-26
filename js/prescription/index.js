// @ts-check
// Canonical prescription public facade (production imports go through here).
export {
  DAY_KEYS, SET_SHAPES, SET_CLASSES, STRUCTURE_CLASSES, PROGRESSION_ROLES,
  MAX_BLOCKS_PER_DAY, MAX_SETS_PER_BLOCK, MAX_SEGMENTS_PER_SET, MAX_SETS_PER_DAY,
  MAX_REP_TARGET, MAX_REST_SEC, MAX_TEMPO, MAX_NOTE, MAX_SET_NOTE, MAX_NAME,
  normalizeLoadTarget, normalizeRepTarget, parseLegacyRepTarget,
  normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan, createEmptyPlan,
  sanitizeText, defaultProgressionRole, normalizeEffortTarget,
} from './model.js';
export { normalizeLegacyProgram, deriveLegacyProgramMirror } from './legacy.js';
export { resolveEffectivePrescription } from './resolve.js';
export {
  createPrescriptionSnapshot, validateSnapshot, getSessionSnapshot, deepFreeze, isDeepFrozen,
} from './snapshot.js';
export {
  newId, isValidId, newUniqueId, repairId, clonePlanWithNewIds,
  newBlockId, newSetId, newSegmentId, newSessionOccurrenceId, newPerformedSetId,
  newPerformedSegmentId, newTrainingMaxId, newOverrideId, newActivationId, newProgramId,
  scheduledOccurrenceId, recommendationIdFor, overrideState, canonicalStringify, stableHash,
} from './identity.js';
