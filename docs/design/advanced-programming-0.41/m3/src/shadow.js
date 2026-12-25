// @ts-check
// =============================================================================
// M3 — PRODUCTION COMPATIBILITY ADAPTERS AND SHADOW COMPARISON
// (docs/design/advanced-programming-0.41/m3/src/shadow.js)
//
// Maps the canonical NextSessionRecommendation into the legacy diagnostic
// shapes consumed by 0.40.0 UI/engines and performs read-only shadow compares
// against the existing production functions. No production function is
// replaced or called from a write path; existing behaviour remains the active
// runtime until an explicitly approved integration milestone.
// =============================================================================
import {
  evaluateProgressionDecision, evaluateAdaptiveLift, suggestProgression,
} from '../../../../../js/engine.js';
import { evaluateAdaptiveProgression as evaluateAdaptiveEngine } from '../../../../../js/workout/adaptive-progression.js';
import { buildNextSessionRecommendation } from './recommendation.js';

const LEGACY_ACTION = Object.freeze({
  'increase-weight': 'load-up',
  'increase-reps': 'rep-up',
  'increase-duration': 'rep-up',
  'increase-distance': 'rep-up',
  'add-set': 'load-up',
  'reduce-weight': 'load-down',
  'reduce-volume': 'hold',
  'reduce-assistance': 'load-up',
  maintain: 'hold',
  deload: 'hold',
  resume: 'hold',
  'insufficient-evidence': 'hold',
  'manual-selection': 'hold',
});

const ADAPTIVE_ACTION = Object.freeze({
  'increase-weight': 'load-up',
  'increase-reps': 'rep-up',
  'increase-duration': 'rep-up',
  'increase-distance': 'rep-up',
  'add-set': 'load-up',
  'reduce-weight': 'load-down',
  'reduce-volume': 'hold',
  'reduce-assistance': 'load-up',
  maintain: 'hold',
  deload: 'hold',
  resume: 'hold',
  'insufficient-evidence': 'hold',
  'manual-selection': 'hold',
});

function anchorTarget(recommendation) {
  const targets = Array.isArray(recommendation?.targets) ? recommendation.targets : [];
  return targets.find((target) => target.isAnchor) || targets[0] || null;
}

function clampLegacyWeight(value) {
  if (value == null) return null;
  return Math.round(Number(value) * 100) / 100;
}

/**
 * Adapter shape equivalent to `evaluateProgressionDecision` diagnostics.
 * It never changes production state; consumers would be wired only in M4/M6.
 */
export function toLegacyDecisionShape(recommendation) {
  const target = anchorTarget(recommendation);
  const action = LEGACY_ACTION[recommendation?.action] || 'hold';
  const warnings = Array.isArray(recommendation?.warnings) ? recommendation.warnings : [];
  const notes = [];
  if (warnings.includes('different-environment-baseline')) notes.push('Different gym/environment baseline');
  if (warnings.some((w) => String(w).startsWith('equipment-'))) notes.push('Equipment limitation');
  return {
    action,
    status: recommendation?.status ?? 'held',
    weight: clampLegacyWeight(target?.loadKg),
    reps: target?.reps ?? null,
    assistKg: target?.assistKg ?? null,
    band: target?.band ?? null,
    durationSec: target?.durationSec ?? null,
    distanceM: target?.distanceM ?? null,
    reasonCode: recommendation?.rule || null,
    rationale: Array.isArray(recommendation?.explanation) ? recommendation.explanation.join(' ') : '',
    source: recommendation?.policy?.source ?? null,
    notes,
    recommendationId: recommendation?.recommendationId ?? null,
    targets: Array.isArray(recommendation?.targets) ? recommendation.targets : [],
  };
}

export function toAdaptiveShape(recommendation) {
  const target = anchorTarget(recommendation);
  return {
    action: ADAPTIVE_ACTION[recommendation?.action] || 'hold',
    outcome: recommendation?.status === 'held' ? 'held' : recommendation?.status === 'needs-input' ? 'needs-input' : 'resolved',
    displayedWeight: clampLegacyWeight(target?.loadKg),
    reps: target?.reps ?? null,
    durationSec: target?.durationSec ?? null,
    distanceM: target?.distanceM ?? null,
    reason: recommendation?.fallback || (Array.isArray(recommendation?.explanation) ? recommendation.explanation.join(' ') : ''),
    rule: recommendation?.rule ?? null,
    recommendationId: recommendation?.recommendationId ?? null,
  };
}

export function toSuggestProgressionShape(recommendation) {
  const legacy = toLegacyDecisionShape(recommendation);
  return {
    action: legacy.action,
    weight: legacy.weight,
    reps: legacy.reps,
    rationale: legacy.rationale,
    recommendationId: legacy.recommendationId,
  };
}

/** Compare a M3 recommendation with a legacy production result (read-only). */
export function shadowCompare(m3Result, legacyResult, label = '') {
  const differences = [];
  if (m3Result?.action !== legacyResult?.action) {
    differences.push({ field: 'action', m3: m3Result?.action, legacy: legacyResult?.action, kind: 'intentional-or-regression' });
  }
  if (clampLegacyWeight(m3Result?.weight) !== clampLegacyWeight(legacyResult?.weight)) {
    differences.push({ field: 'weight', m3: m3Result?.weight, legacy: legacyResult?.weight, kind: 'intentional-or-regression' });
  }
  if ((m3Result?.reps ?? null) !== (legacyResult?.reps ?? null)) {
    differences.push({ field: 'reps', m3: m3Result?.reps, legacy: legacyResult?.reps, kind: 'intentional-or-regression' });
  }
  return {
    label,
    identical: differences.length === 0,
    differences,
    m3: { action: m3Result?.action, weight: m3Result?.weight, reps: m3Result?.reps, rule: m3Result?.reasonCode ?? null },
    legacy: { action: legacyResult?.action, weight: legacyResult?.weight, reps: legacyResult?.reps },
  };
}

/** Shadow compare an M3 evaluation against the existing strict engine. */
export function shadowAgainstStrictEngine(m1Input, legacyArgs = {}, label = 'strict') {
  const recommendation = buildNextSessionRecommendation(m1Input);
  const compat = toLegacyDecisionShape(recommendation);
  const legacy = evaluateProgressionDecision(legacyArgs.state, legacyArgs.destination, legacyArgs.options || {});
  return {
    recommendation,
    compat,
    legacy,
    comparison: shadowCompare(compat, legacy, label),
  };
}

/** Shadow compare an M3 evaluation against existing suggestProgression. */
export function shadowAgainstSuggest(m1Input, legacyArgs = {}, label = 'suggest') {
  const recommendation = buildNextSessionRecommendation(m1Input);
  const compat = toSuggestProgressionShape(recommendation);
  const legacy = suggestProgression(legacyArgs.sets, legacyArgs.repTarget, legacyArgs.options || {});
  return {
    recommendation,
    compat,
    legacy,
    comparison: shadowCompare(compat, legacy, label),
  };
}

/** Shadow compare against the legacy adaptive path (load mode/cap/bodyweight). */
export function shadowAgainstAdaptive(m1Input, legacyArgs = {}, label = 'adaptive') {
  const recommendation = buildNextSessionRecommendation(m1Input);
  const compat = toAdaptiveShape(recommendation);
  const legacy = evaluateAdaptiveEngine(legacyArgs.input || {});
  return {
    recommendation,
    compat,
    legacy,
    comparison: shadowCompare(
      { action: compat.action === 'load-up' ? 'increase-weight' : compat.action === 'rep-up' ? 'increase-reps' : compat.action === 'load-down' ? 'reduce-weight' : 'maintain', weight: compat.displayedWeight, reps: compat.reps },
      {
        action: legacy.action === 'load-up' ? 'increase-weight' : legacy.action === 'rep-up' ? 'increase-reps' : legacy.action === 'load-down' ? 'reduce-weight' : legacy.action === 'hold' ? 'maintain' : legacy.action,
        weight: legacy.displayedWeight,
        reps: legacy.reps,
      },
      label,
    ),
  };
}

export { evaluateAdaptiveEngine, evaluateAdaptiveLift };
