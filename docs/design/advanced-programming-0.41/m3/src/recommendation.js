// @ts-check
// =============================================================================
// M3 — NEXT SESSION RECOMMENDATION CONTRACT
// (docs/design/advanced-programming-0.41/m3/src/recommendation.js)
//
// Thin canonical adapter over the accepted M1 seven-stage evaluator. It does
// not introduce a second calculation engine: every action/target/rounding/
// evidence decision comes from `evaluateProgression`. This module adds the
// stable `NextSessionRecommendation` envelope, validation, structured
// explanation sections and deterministic serialization/summary helpers.
// Pure and dormant: no state, storage, DOM, clock or production import.
// =============================================================================
import {
  evaluateProgression,
} from '../../m1/src/progression/evaluate.js';
import { resolvePolicy, policySummary } from '../../m1/src/progression/policy.js';
import { canonicalStringify } from '../../m1/src/prescription/identity.js';

export const NEXT_SESSION_RECOMMENDATION_SCHEMA = 'NextSessionRecommendation';
export const NEXT_SESSION_RECOMMENDATION_VERSION = 1;

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const ACTIONS = new Set([
  'increase-weight', 'increase-reps', 'increase-duration', 'increase-distance',
  'add-set', 'reduce-weight', 'reduce-volume', 'reduce-assistance', 'maintain',
  'deload', 'resume', 'insufficient-evidence', 'manual-selection',
]);
const STATUSES = new Set(['actionable', 'held', 'needs-input', 'unavailable']);
const CONFIDENCES = new Set(['none', 'low', 'moderate', 'high']);

function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Resolve policy exactly as the evaluator does (for previews/UI-owned policy selection). */
export function resolveRecommendationPolicy(destination = {}) {
  return resolvePolicy({
    explicit: destination.policy ?? destination.explicitPolicy,
    set: destination.setPolicy,
    block: destination.blockPolicy,
    program: destination.programPolicy ?? destination.program?.progression,
    exercise: destination.exercisePreference ?? destination.exercisePolicy,
    global: destination.globalPolicy,
  });
}

function targetSummary(target) {
  if (!isRecord(target)) return '';
  const parts = [];
  if (target.loadKg != null) parts.push(`${target.loadKg} kg`);
  else if (target.assistKg != null) parts.push(`assist ${target.assistKg} kg`);
  if (target.band) parts.push(`band ${target.band}`);
  if (target.reps != null) parts.push(`${target.reps} reps`);
  if (target.durationSec != null) parts.push(`${target.durationSec} s`);
  if (target.distanceM != null) parts.push(`${target.distanceM} m`);
  return parts.join(' × ') || 'No target';
}

/** Build structured explanation data only from the deterministic evaluation fields. */
export function buildStructuredExplanation(recommendation) {
  if (!isRecord(recommendation)) return null;
  const targets = Array.isArray(recommendation.targets) ? recommendation.targets : [];
  return {
    result: {
      action: recommendation.action,
      status: recommendation.status,
      rule: recommendation.rule ?? null,
      confidence: recommendation.confidence ?? 'none',
    },
    policy: recommendation.policy ? clone(recommendation.policy) : null,
    lastTime: recommendation.evidence?.latest ? {
      sessionOccurrenceId: recommendation.evidence.latest.sessionOccurrenceId ?? null,
      sessionDate: recommendation.evidence.latest.sessionDate ?? null,
      setCount: Array.isArray(recommendation.evidence.latest.sets) ? recommendation.evidence.latest.sets.length : 0,
    } : null,
    target: targets.map((item) => ({
      blockId: item.blockId,
      setId: item.setId,
      role: item.role,
      isAnchor: item.isAnchor === true,
      summary: targetSummary(item),
      loadKg: item.loadKg ?? null,
      requestedLoadKg: item.requestedLoadKg ?? null,
      assistKg: item.assistKg ?? null,
      band: item.band ?? null,
      reps: item.reps ?? null,
      durationSec: item.durationSec ?? null,
      distanceM: item.distanceM ?? null,
      equipmentVerified: item.equipmentVerified !== false,
      rounding: item.rounding ? clone(item.rounding) : null,
      source: item.source ?? null,
    })),
    evidence: recommendation.evidence ? clone(recommendation.evidence) : null,
    adjustments: Array.isArray(recommendation.adjustments) ? clone(recommendation.adjustments) : [],
    warnings: Array.isArray(recommendation.warnings) ? [...recommendation.warnings] : [],
    fallback: recommendation.fallback ?? null,
    override: recommendation.override ? clone(recommendation.override) : null,
    lines: Array.isArray(recommendation.explanation) ? [...recommendation.explanation] : [],
  };
}

/**
 * Evaluate one destination and return the canonical NextSessionRecommendation
 * envelope. All numeric/guard logic is delegated to M1 evaluateProgression.
 * @param {any} input
 */
export function buildNextSessionRecommendation(input = {}) {
  const safeInput = isRecord(input) ? input : {};
  const evaluation = evaluateProgression(safeInput);
  const recommendation = {
    schema: NEXT_SESSION_RECOMMENDATION_SCHEMA,
    version: NEXT_SESSION_RECOMMENDATION_VERSION,
    ...evaluation,
  };
  // Preserve the exact M1 core fields; add structured explanation and summary.
  recommendation.explanationStructured = buildStructuredExplanation(recommendation);
  recommendation.targetSummaries = recommendation.targets.map((target) => targetSummary(target));
  return recommendation;
}

/** Validate the public recommendation envelope without recomputing or mutating it. */
export function validateNextSessionRecommendation(recommendation) {
  const errors = [];
  if (!isRecord(recommendation)) return { ok: false, errors: ['recommendation must be an object'] };
  if (recommendation.schema !== NEXT_SESSION_RECOMMENDATION_SCHEMA) errors.push('schema must be NextSessionRecommendation');
  if (recommendation.version !== NEXT_SESSION_RECOMMENDATION_VERSION) errors.push('version must be 1');
  if (typeof recommendation.recommendationId !== 'string' || !/^rec_[A-Za-z0-9]+$/.test(recommendation.recommendationId)) {
    errors.push('recommendationId must be a deterministic rec_ id');
  }
  if (typeof recommendation.sessionOccurrenceId !== 'string' || !recommendation.sessionOccurrenceId) errors.push('sessionOccurrenceId is required');
  if (typeof recommendation.destinationDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(recommendation.destinationDate)) {
    errors.push('destinationDate must be YYYY-MM-DD');
  }
  if (!ACTIONS.has(recommendation.action)) errors.push(`invalid action ${String(recommendation.action)}`);
  if (!STATUSES.has(recommendation.status)) errors.push(`invalid status ${String(recommendation.status)}`);
  if (!CONFIDENCES.has(recommendation.confidence)) errors.push(`invalid confidence ${String(recommendation.confidence)}`);
  if (!Array.isArray(recommendation.targets) || recommendation.targets.length === 0) errors.push('targets must be non-empty');
  if (!Array.isArray(recommendation.adjustments)) errors.push('adjustments must be an array');
  if (!Array.isArray(recommendation.warnings)) errors.push('warnings must be an array');
  if (!Array.isArray(recommendation.explanation)) errors.push('explanation must be an array');
  if (!isRecord(recommendation.policy) || !isRecord(recommendation.evidence)) errors.push('policy/evidence required');
  if (!isRecord(recommendation.explanationStructured)) errors.push('explanationStructured required');
  if (Array.isArray(recommendation.targets)) {
    for (const target of recommendation.targets) {
      if (!isRecord(target) || typeof target.setId !== 'string' || typeof target.blockId !== 'string') {
        errors.push('each target requires blockId and setId');
        break;
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Deterministic canonical JSON of the public recommendation (stable key order). */
export function serializeRecommendation(recommendation) {
  const validation = validateNextSessionRecommendation(recommendation);
  if (!validation.ok) throw new Error(`M3 recommendation invalid: ${validation.errors.join('; ')}`);
  return canonicalStringify(recommendation);
}

/** Policy source summary for approved explanatory surfaces (no recalculation). */
export function recommendationPolicySummary(recommendation) {
  if (!isRecord(recommendation?.policy)) return '';
  return policySummary(recommendation.policy, recommendation.policy.sourceLabel || null);
}

/** Build a session override on top of the same M1 evaluator, preserving original. */
export function buildOverriddenRecommendation(input = {}, override = null) {
  const context = isRecord(input.context) ? input.context : {};
  return buildNextSessionRecommendation({
    ...input,
    context: { ...context, override },
  });
}

export function recommendationTargetSummary(target) {
  return targetSummary(target);
}

export function recommendationIsActionable(recommendation) {
  return isRecord(recommendation) && recommendation.status === 'actionable';
}

export function recommendationIsHeld(recommendation) {
  return isRecord(recommendation) && recommendation.status === 'held';
}
