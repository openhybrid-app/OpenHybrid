// @ts-check
// =============================================================================
// UNIFIED PROGRESSION SERVICE (js/progression/service.js)
//
// The single production read path over the accepted M1 evaluator / M3
// NextSessionRecommendation envelope. It reads persisted state without
// mutating it, builds deterministic destination/evidence/equipment/TM context
// and returns the canonical recommendation. Legacy presentation shapes are
// derived only at the boundary.
// =============================================================================
import { buildNextSessionRecommendation } from './recommendation.js';
import { buildStateRecommendationInputs } from './state-adapter.js';
import { formatLoadSummary, formatRepTarget } from '../set-plan/set-plan-expansion.js';
import { displayWeightString, normalizeWeightUnit } from '../metrics/weight-unit.js';
import { todayKey } from '../dates.js';
import { getWeekModifier, isDeloadModifier } from '../schema.js';
import { resolveExerciseSetupContext } from '../workout/exercise-setups.js';
import { recoverySignalForState } from '../workout/recovery-context.js';
import { resolveExercise } from '../exercises/catalog.js';
import { getExercisePrefs } from '../workout/exercise-prefs.js';
import { resolveExerciseProgressionStrategy } from '../workout/exercise-progression.js';
import { stableHash } from '../prescription/identity.js';
import { buildEquipmentContext, activeEquipmentProfileReadOnly, latestBodyweightKg } from './equipment-context.js';
import { baseExerciseKey as baseLiftName } from './equipment-context.js';
import { hasCanonicalPlan, findCanonicalBlockForLiftKey } from './canonical-plan.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));

const LEGACY_STYLE_PRESET = Object.freeze({
  double: 'double',
  linear: 'linear',
  'rep-first': 'rep',
  autoregulated: 'autoregulated',
});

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

/** Map an existing app style id to a canonical M1 policy descriptor. */
export function policyFromLegacyStyle(style, extra = {}) {
  const preset = LEGACY_STYLE_PRESET[String(style || '')] || null;
  if (!preset) return null;
  return { preset, ...extra };
}

/** Equipment context consumed by the resolver/rounder. Read-only. */
export function equipmentContextForState(state, exerciseName, options = {}) {
  return buildEquipmentContext(state, exerciseName, options);
}

export { latestBodyweightKg };


/** Deterministic preview session identity when no live session exists yet. */
export function previewSessionOccurrenceId(state, program, weekKey, dayKey, liftName) {
  return `ses_preview_${stableHash({
    activationId: state?.activeActivationId || null,
    programId: program?.id || state?.activeProgramId || null,
    weekKey: String(weekKey ?? state?.currentWeek ?? '1'),
    dayKey: String(dayKey || 'mon'),
    lift: baseLiftName(liftName),
  }).slice(0, 20)}`;
}

/** Find an active/finished canonical session occurrence for a week/day. */
export function sessionOccurrenceForDay(state, week, dayKey, options = {}) {
  if (options.sessionOccurrenceId) return options.sessionOccurrenceId;
  const sessions = isRecord(week?.sessions) ? week.sessions : {};
  const candidates = Object.values(sessions).filter((session) => isRecord(session)
    && session.dayKey === dayKey
    && session.status !== 'discarded');
  const active = candidates
    .filter((session) => session.status === 'in_progress')
    .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))[0];
  if (active?.sessionOccurrenceId) return active.sessionOccurrenceId;
  const finished = candidates
    .filter((session) => session.status === 'finished')
    .sort((a, b) => String(b.finishedAt || b.startedAt || '').localeCompare(String(a.finishedAt || a.startedAt || '')))[0];
  if (finished?.sessionOccurrenceId) return finished.sessionOccurrenceId;
  return null;
}

/** Overrides stored for one session occurrence (newest first, read-only). */
export function overridesForSession(state, week, sessionOccurrenceId) {
  if (!sessionOccurrenceId) return [];
  const map = isRecord(week?.sessionOverrides) ? week.sessionOverrides : {};
  const list = map[sessionOccurrenceId];
  if (!Array.isArray(list)) return [];
  return list.filter((entry) => isRecord(entry) && entry.sessionOccurrenceId === sessionOccurrenceId);
}

/** Session context (optional reduced-training marker/deload/adapted). */
export function contextForSession(week, sessionOccurrenceId) {
  if (!sessionOccurrenceId) return null;
  const map = isRecord(week?.sessionContexts) ? week.sessionContexts : {};
  const item = map[sessionOccurrenceId];
  return isRecord(item) ? item : null;
}

/**
 * Latest clean training date before destination (excludes its own day/date
 * and clearly marked adapted/reduced occurrences).
 */
export function latestCleanTrainingDate(state, { destinationDate, excludeWeekKey = null, excludeDay = null } = /** @type {any} */ ({})) {
  const weeks = isRecord(state?.weeks) ? state.weeks : {};
  let latest = null;
  for (const [weekKey, week] of Object.entries(weeks)) {
    if (!isRecord(week) || !isRecord(week.lifts)) continue;
    if (excludeWeekKey != null && String(weekKey) === String(excludeWeekKey)) continue;
    const dates = isRecord(week.dates) ? week.dates : {};
    for (const [day, lifts] of Object.entries(week.lifts)) {
      const date = dates[day];
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (destinationDate && date >= destinationDate) continue;
      if (!isRecord(lifts)) continue;
      const hasWork = Object.values(lifts).some((sets) => Array.isArray(sets)
        && sets.some((set) => set && (set.c === true || set.c === 'true' || set.c === 1)));
      if (!hasWork) continue;
      if (week.returnAdjustments?.[day] || week.sessionAdaptations?.[day]) continue;
      const contexts = isRecord(week.sessionContexts) ? week.sessionContexts : {};
      const daySessions = isRecord(week.sessions) ? Object.values(week.sessions).filter((s) => isRecord(s) && s.dayKey === day) : [];
      if (daySessions.some((session) => contexts[session.sessionOccurrenceId]?.reducedTraining === true)) continue;
      if (!latest || date > latest) latest = date;
    }
  }
  return latest;
}

function calibrationContext(state, program, baseName, options = {}) {
  const prefs = getExercisePrefs(state, baseName);
  const setupCtx = resolveExerciseSetupContext(state, baseName, options.setupId);
  const styleRes = resolveExerciseProgressionStrategy(state, baseName, {
    programStyle: program?.progressionStyle,
    globalStyle: state?.settings?.progressionStrategy,
  });
  const exerciseStyle = prefs?.progressionStyle;
  const globalPreset = LEGACY_STYLE_PRESET[String(state?.settings?.progressionStrategy || '')];
  const exercisePreset = LEGACY_STYLE_PRESET[String(exerciseStyle || '')];
  const weekKey = String(options.weekKey ?? state?.currentWeek ?? '1');
  const modifier = program ? getWeekModifier(program, weekKey) : {};
  const deloadFromWeek = isDeloadModifier(modifier);
  const sessionCtx = contextForSession(options.week, options.sessionOccurrenceId);
  const deload = options.deload === true || deloadFromWeek || sessionCtx?.deload === true;
  const recoverySignal = options.recoverySignal !== undefined
    ? options.recoverySignal
    : recoverySignalForState(state, { program, todayISO: options.sessionDate });
  const effortTarget = prefs?.effortTarget
    ? { rirMin: Number(prefs.effortTarget.rirMin), rirMax: Number(prefs.effortTarget.rirMax) }
    : null;
  return {
    setupCtx,
    prefs,
    styleRes,
    context: {
      programId: program?.id || state?.activeProgramId || null,
      activationId: options.week?.activationId || state?.activeActivationId || null,
      equipmentProfileId: activeEquipmentProfileReadOnly(state)?.id || null,
      setupId: setupCtx.id ?? null,
      isDeload: deload,
      ...(deload ? { deload: { active: true } } : {}),
      ...(program?.prescriptionPlan?.deloadRule || program?.deloadRule || state?.settings?.deloadDefaults
        ? { deloadRule: program?.prescriptionPlan?.deloadRule || program?.deloadRule || state?.settings?.deloadDefaults }
        : {}),
      lastCleanTrainingDate: latestCleanTrainingDate(state, {
        destinationDate: options.sessionDate,
        excludeWeekKey: options.weekKey,
        excludeDay: options.dayKey,
      }),
      recoverySignal: recoverySignal || null,
      trainingGoal: state?.settings?.progressionGoal || 'strength',
      globalProgression: globalPreset ? { preset: globalPreset } : undefined,
      exercisePreference: exercisePreset ? { preset: exercisePreset } : undefined,
      ...(effortTarget ? { exerciseEffortTarget: effortTarget } : {}),
      ...(sessionCtx?.reducedTraining ? { reducedTraining: true } : {}),
      ...(sessionCtx?.adapted ? { adapted: true } : {}),
    },
  };
}

function overrideCandidate(overrides, destination, sessionOccurrenceId, date, nowISO) {
  if (!Array.isArray(overrides) || !overrides.length) return null;
  const destinationSetIds = new Set((destination.sets || []).map((set) => set.setId));
  const applicable = overrides.filter((override) => {
    if (!isRecord(override)) return false;
    if (override.sessionOccurrenceId !== sessionOccurrenceId) return false;
    if (override.setId && !destinationSetIds.has(override.setId)) return false;
    if (override.blockId && override.blockId !== destination.blockId) return false;
    if (override.expiresAt && date && String(override.expiresAt).slice(0, 10) <= date) return false;
    return true;
  });
  return applicable[applicable.length - 1] || null;
}

/**
 * Evaluate all canonical destination blocks for one lift/day using the unified
 * engine. Returns canonical recommendations plus boundary-shaped legacy info.
 *
 * @param {any} state
 * @param {any} program
 * @param {{
 *   weekKey?: string|number, dayKey?: string, liftName?: string, blockId?: string|null,
 *   sessionOccurrenceId?: string|null, sessionDate?: string, override?: any,
 *   unit?: 'kg'|'lbs', recoverySignal?: 'watch'|'high'|null, setupId?: string|null|undefined,
 *   equipment?: any, context?: any, idFactory?: Function, nowISO?: string, exerciseId?: string
 * }} [options]
 */
export function recommendationForLift(state, program, options = {}) {
  const weekKey = String(options.weekKey ?? state?.currentWeek ?? '1');
  const dayKey = String(options.dayKey || 'mon');
  const week = state?.weeks?.[weekKey];
  const rawLiftName = String(options.liftName || '');
  const liftName = baseLiftName(rawLiftName);
  let blockId = options.blockId || null;
  if (!blockId && hasCanonicalPlan(program) && /\s+·\s+Block\s+\d+$/i.test(rawLiftName)) {
    blockId = findCanonicalBlockForLiftKey(program.prescriptionPlan, dayKey, rawLiftName)?.blockId || null;
  }
  const sessionDate = options.sessionDate || week?.dates?.[dayKey] || todayKey();
  const sessionOccurrenceId = options.sessionOccurrenceId
    || sessionOccurrenceForDay(state, week, dayKey)
    || previewSessionOccurrenceId(state, program, weekKey, dayKey, liftName);
  const baseName = liftName || 'Exercise';
  const calibration = calibrationContext(state, program, baseName, {
    ...options, week, weekKey, dayKey, sessionDate, sessionOccurrenceId,
  });
  let equipment = options.equipment;
  if (!equipment) {
    equipment = equipmentContextForState(state, baseName, {
      setup: calibration.setupCtx.setup,
      setupId: calibration.setupCtx.id,
      unit: options.unit || state?.settings?.weightUnit || 'kg',
    });
  }
  const overrides = options.override !== undefined
    ? (options.override ? [options.override] : [])
    : overridesForSession(state, week, sessionOccurrenceId);
  const request = {
    program,
    liftName: baseName,
    weekKey,
    dayKey,
    sessionDate,
    sessionOccurrenceId,
    trainingMaxes: Array.isArray(state?.trainingMaxes) ? state.trainingMaxes : [],
    equipment,
    unit: options.unit || state?.settings?.weightUnit || 'kg',
    context: { ...calibration.context, ...(isRecord(options.context) ? options.context : {}) },
    idFactory: options.idFactory,
  };
  // Pass explicit override into evaluator context per block below.
  let built;
  try {
    built = buildStateRecommendationInputs(state, {
      ...request,
      exerciseId: options.exerciseId,
      context: request.context,
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error), recommendations: [], recommendation: null, legacy: null };
  }
  if (!built.ok) {
    return { ok: false, error: built.errors?.[0]?.message || 'recommendation-input-failed', errors: built.errors || [], recommendations: [], recommendation: null, legacy: null };
  }
  const matching = built.inputs.filter((entry) => {
    const dest = entry.destination;
    if (blockId) return dest.blockId === blockId;
    if (!baseName) return true;
    const destName = String(dest.exerciseName || '').trim().toLowerCase();
    const wanted = baseName.trim().toLowerCase();
    if (destName === wanted) return true;
    return resolveExercise(baseName)?.id === dest.exerciseId;
  });
  const targets = matching.length ? matching : built.inputs;
  if (!targets.length) {
    return { ok: false, error: 'no-matching-destination', recommendations: [], recommendation: null, legacy: null, context: calibration.context, equipment };
  }
  const recommendations = targets.map((entry) => {
    const override = overrideCandidate(overrides, entry.destination, sessionOccurrenceId, sessionDate, options.nowISO);
    const input = {
      ...entry,
      ...(override ? { context: { ...entry.context, override } } : {}),
    };
    return buildNextSessionRecommendation(input);
  });
  const recommendation = recommendations[0];
  const canonical = {
    ok: true,
    sessionOccurrenceId,
    sessionDate,
    recommendations,
    recommendation,
    legacy: legacyDiagnosticFromRecommendation(recommendation, {
      unit: options.unit || state?.settings?.weightUnit || 'kg',
      liftName: baseName,
      weekKey,
      dayKey,
    }),
    context: calibration.context,
    equipment,
    overrides,
  };
  return canonical;
}

/** Anchor target for a canonical recommendation (or first non-warm-up). */
export function primaryRecommendationTarget(recommendation) {
  const targets = Array.isArray(recommendation?.targets) ? recommendation.targets : [];
  return targets.find((target) => target?.isAnchor)
    || targets.find((target) => target && target.class !== 'warmup')
    || targets[0]
    || null;
}

/** Target primary display summary, using display units at the boundary. */
export function recommendationTargetText(recommendation, options = {}) {
  const unit = normalizeWeightUnit(options.unit || 'kg');
  const target = options.target || primaryRecommendationTarget(recommendation);
  if (!target) return '';
  const parts = [];
  if (target.shape === 'time') {
    if (target.durationSec != null) parts.push(`${target.durationSec} s`);
  } else if (target.shape === 'distance') {
    if (target.distanceM != null) parts.push(`${target.distanceM} m`);
  } else if (target.reps != null) {
    parts.push(`${target.reps} reps`);
  }
  if (target.loadKg != null) {
    parts.push(`${displayWeightString(target.loadKg, unit)} ${unit}`);
  } else if (target.assistKg != null) {
    parts.push(`assist ${displayWeightString(target.assistKg, unit)} ${unit}`);
  } else if (target.band) {
    parts.push(`band ${target.band}`);
  } else if (target.loadMode === 'bodyweight') {
    parts.push('bodyweight');
  }
  return parts.join(' · ') || 'No target yet';
}

/** Short action label for explanation/preview hero copy. */
export function recommendationActionLabel(recommendation) {
  const action = String(recommendation?.action || '');
  const labels = {
    'increase-weight': 'Increase load',
    'increase-reps': 'Build reps',
    'increase-duration': 'Add time',
    'increase-distance': 'Add distance',
    'add-set': 'Add a set',
    'reduce-weight': 'Reduce load one step',
    'reduce-volume': 'Reduce volume one set',
    'reduce-assistance': 'Reduce assistance',
    maintain: 'Keep current target',
    deload: 'Deload preview',
    resume: 'Resume after a break',
    'insufficient-evidence': 'Baseline — no change yet',
    'manual-selection': 'Using your override',
  };
  return labels[action] || 'Target';
}

/**
 * Boundary adapter to the existing diagnostic shape. Uses the same canonical
 * recommendation; no independent calculation.
 */

/** Human-readable label for an evaluation warning code shown in UI copy. */
export function recommendationWarningLabel(warning) {
  const raw = String(warning || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (lower.startsWith('anchor-evidence:legacy-anchor-count-mismatch')) return 'Earlier anchor evidence does not match the required set structure';
  if (lower.startsWith('anchor-evidence:legacy-structure-mismatch')) return 'Earlier evidence structure is not comparable with this prescription';
  if (lower.startsWith('anchor-evidence:')) return `Earlier evidence is not comparable (${raw.slice('anchor-evidence:'.length).replace(/[-_:]/g, ' ')})`;
  if (lower === 'uncomparable-loads') return 'Earlier loads use a different loading convention';
  if (lower.startsWith('needs-training-max')) return 'A matching training max is needed for this percentage target';
  if (lower.startsWith('repeated-stall:reduce-volume')) return 'Repeated missed targets: keep load steady and consider one fewer working set';
  if (lower.startsWith('repeated-stall:reduce-weight')) return 'Repeated missed targets: reduce load one equipment step';
  if (lower.startsWith('repeated-stall')) return 'Repeated missed targets across comparable sessions';
  if (lower.startsWith('manual-target-not-equipment-verified')) return 'Manual target is not verified by your owned equipment';
  if (lower.startsWith('load-not-equipment-verified')) return 'Resolved load is not available in your current equipment setup';
  if (lower.startsWith('equipment-')) return `Equipment guard: ${lower.slice('equipment-'.length).replace(/[-_:]/g, ' ')}`;
  if (lower.startsWith('hard-effort')) return 'Recent effort was near failure; hold this target';
  if (lower.startsWith('incomplete-latest')) return 'The latest session was incomplete; no automatic increase';
  return raw.replace(/[-_:]/g, ' ');
}

function readableExplanationLine(line) {
  const text = String(line || '');
  const notes = /Notes:\s*(.+)$/i.exec(text);
  if (!notes) return text;
  const labels = notes[1].replace(/\.$/, '').split(';').map((part) => recommendationWarningLabel(part.trim())).filter(Boolean);
  return `${text.slice(0, notes.index).trimEnd()} Notes: ${[...new Set(labels)].join('; ')}.`.trim();
}

/**
 * Join a recommendation's explanation lines with user-facing warning labels.
 * All UI surfaces use this (or recommendationExplanationRows) so raw warning
 * codes never leak into athlete-facing copy.
 */
export function recommendationExplanationText(recommendation) {
  const lines = Array.isArray(recommendation?.explanation) ? recommendation.explanation : [];
  return lines.map(readableExplanationLine).join(' ').trim() || String(recommendation?.fallback || '');
}
export function legacyDiagnosticFromRecommendation(recommendation, options = {}) {
  const unit = normalizeWeightUnit(options.unit || stateUnitUnknown(options));
  const target = primaryRecommendationTarget(recommendation);
  const action = LEGACY_ACTION[recommendation?.action] || 'hold';
  const warnings = Array.isArray(recommendation?.warnings) ? recommendation.warnings : [];
  const explanation = recommendationExplanationText(recommendation);
  const displayKg = target?.loadKg != null ? Number(displayWeightString(target.loadKg, unit)) : null;
  const displayAssist = target?.assistKg != null ? Number(displayWeightString(target.assistKg, unit)) : null;
  // A baseline / needs-input result is not a suggested next load: presenting it
  // as one would hide real previous history behind a fabricated "Suggested
  // next set". Keep the explanation in `message`; leave no progression offer.
  const hasSuggestion = recommendation?.action !== 'insufficient-evidence'
    && recommendation?.status !== 'needs-input' && recommendation?.status !== 'unavailable';
  const progression = hasSuggestion ? {
    action,
    weight: displayKg != null ? displayKg : (displayAssist != null ? displayAssist : ''),
    reps: target?.reps ?? target?.durationSec ?? target?.distanceM ?? '',
    rationale: explanation || recommendation?.fallback || '',
    summary: recommendationTargetText(recommendation, { unit, target }),
    loadMode: target?.loadMode || null,
    target: target ? clone(target) : null,
    policy: recommendation?.policy || null,
    recommendationId: recommendation?.recommendationId || null,
    rule: recommendation?.rule || null,
    status: recommendation?.status || 'held',
    confidence: recommendation?.confidence || 'none',
    override: recommendation?.override ? clone(recommendation.override) : null,
    original: recommendation?.original ? clone(recommendation.original) : null,
    adjustments: clone(recommendation?.adjustments || []),
    warnings: [...warnings],
    ...(target?.assistKg != null ? { assistKg: displayAssist } : {}),
    ...(target?.band ? { band: target.band } : {}),
    ...(target?.durationSec != null ? { durationSec: target.durationSec } : {}),
    ...(target?.distanceM != null ? { distanceM: target.distanceM } : {}),
    ...(target?.shape ? { mode: target.shape === 'time' ? 'time' : target.shape === 'distance' ? 'distance' : 'reps' } : {}),
  } : null;
  return {
    suggestedWeight: progression && displayKg != null ? displayKg : (progression && displayAssist != null ? displayAssist : ''),
    suggestedReps: progression ? (target?.reps ?? '') : '',
    isStalled: warnings.some((warning) => /stall/i.test(String(warning)))
      || (recommendation?.rule || '').includes('stall')
      || (recommendation?.adjustments || []).some((item) => item?.type === 'repeated-stall' && item.observed),
    isFatigueOverload: (recommendation?.adjustments || []).some((item) => item?.type === 'hard-effort' && item.observed),
    message: recommendation?.status === 'needs-input' || recommendation?.status === 'unavailable'
      ? (recommendation.fallback || explanation || '')
      : (recommendation?.action === 'maintain' ? (recommendation.fallback || '') : ''),
    progression,
    recommendation,
  };
}

function stateUnitUnknown(options) {
  return options?.unit || 'kg';
}

/**
 * Human-readable explanation rows for the explanation sheet. Derived only from
 * the canonical recommendation fields.
 */
export function recommendationExplanationRows(recommendation, options = {}) {
  if (!isRecord(recommendation)) return [];
  const unit = normalizeWeightUnit(options.unit || 'kg');
  const rows = [];
  const why = Array.isArray(recommendation.explanation) ? recommendation.explanation.filter(Boolean) : [];
  for (const line of why) rows.push({ section: 'why', text: readableExplanationLine(line) });
  for (const item of Array.isArray(recommendation.adjustments) ? recommendation.adjustments : []) {
    if (!item || !isRecord(item)) continue;
    const label = String(item.type || 'adjustment').replace(/-/g, ' ');
    const applied = item.applied === true;
    rows.push({
      section: 'adjustments',
      type: item.type || null,
      applied,
      text: item.message ? String(item.message)
        : applied ? `Applied: ${label}${item.reason ? ` (${item.reason})` : ''}`
          : `Observed: ${label}${item.deferredBy ? ` — deferred by ${String(item.deferredBy).replace(/-/g, ' ')}` : ''}`,
    });
  }
  if (recommendation.policy) {
    rows.push({
      section: 'policy',
      text: `${recommendation.policy.sourceLabel || 'Policy'}: ${recommendation.policy.summary || recommendation.policy.preset || ''}`,
    });
  }
  const target = primaryRecommendationTarget(recommendation);
  if (target) {
    const lines = [];
    if (target.shape === 'reps' && target.reps != null) lines.push(`${target.reps} reps`);
    if (target.durationSec != null) lines.push(`${target.durationSec} s`);
    if (target.distanceM != null) lines.push(`${target.distanceM} m`);
    if (target.loadKg != null) lines.push(`${displayWeightString(target.loadKg, unit)} ${unit}`);
    const rounding = target.rounding;
    if (rounding && rounding.requestedKg != null && rounding.appliedKg != null
      && Math.abs(Number(rounding.requestedKg) - Number(rounding.appliedKg)) > 1e-9) {
      lines.push(`requested ${displayWeightString(rounding.requestedKg, unit)} ${unit} → applied ${displayWeightString(rounding.appliedKg, unit)} ${unit} (${rounding.rule || 'rounding'})`);
    }
    if (lines.length) rows.push({ section: 'equipment', text: lines.join(' · ') });
  }
  return rows;
}

/** Update a canonical plan's policy/deload/TM references in-memory (no writes). */
export function previewPolicyChange(state, program, patch = {}) {
  if (!program) return { ok: false, error: 'missing-program' };
  const nextProgram = clone(program);
  if (patch.progression !== undefined) {
    if (patch.progression == null) delete nextProgram.progressionStyle;
    else {
      const legacyStyle = { double: 'double', linear: 'linear', rep: 'rep-first', 'rep-first': 'rep-first', autoregulated: 'autoregulated' }[patch.progression.preset]
        || nextProgram.progressionStyle;
      if (legacyStyle) nextProgram.progressionStyle = legacyStyle;
    }
    const plan = nextProgram.prescriptionPlan;
    if (isRecord(plan) && plan.version === 2) {
      if (patch.progression == null) delete plan.progression;
      else plan.progression = clone(patch.progression);
    }
  }
  if (patch.deloadRule !== undefined) {
    const plan = nextProgram.prescriptionPlan;
    if (isRecord(plan) && plan.version === 2) {
      if (patch.deloadRule == null) delete plan.deloadRule;
      else plan.deloadRule = clone(patch.deloadRule);
    } else if (patch.deloadRule != null) {
      nextProgram.deloadRule = clone(patch.deloadRule);
    }
  }
  return { ok: true, program: nextProgram };
}

export { LEGACY_ACTION, formatLoadSummary, formatRepTarget };

/**
 * Summarise the unified repeated-stall evidence for a target/lift. Returns null
 * when the recommendation did not detect a repeated stall (including when a
 * higher-priority guard won). Keeps Home and Progress wording on one owner.
 */
export function recommendationStallSummary(recommendation, target, liftName, options = {}) {
  const stall = recommendation?.evidence?.stall;
  if (!stall || stall.stalled !== true) return null;
  const warnings = Array.isArray(recommendation?.warnings) ? recommendation.warnings : [];
  const chosenAction = String(recommendation?.action || '');
  const applied = (recommendation?.adjustments || []).some((item) => item?.type === 'repeated-stall'
    && (item.applied === true || item.observed === true && chosenAction === 'reduce-volume'));
  if (!warnings.some((warning) => String(warning).startsWith('repeated-stall')) && !applied) return null;
  const shape = target?.mode === 'time' || (target?.sec != null && Number(target.sec) > 0) ? 'time'
    : target?.mode === 'distance' || (target?.dist != null && Number(target.dist) > 0) ? 'distance' : 'reps';
  const numbersFromTarget = String(target?.reps ?? '').match(/\d+(?:\.\d+)?/g) || [];
  let threshold = null;
  const reportedTarget = String((recommendation?.explanation || []).join(' ')).match(/Target: ([\d.]+) (reps|s|m)/);
  if (shape === 'time') threshold = Number(target?.sec) || (reportedTarget ? Number(reportedTarget[1]) : null) || Number(numbersFromTarget[0]);
  else if (shape === 'distance') threshold = Number(target?.dist) || (reportedTarget ? Number(reportedTarget[1]) : null) || Number(numbersFromTarget[0]);
  else threshold = Number(numbersFromTarget[numbersFromTarget.length - 1]) || (reportedTarget ? Number(reportedTarget[1]) : null);
  if (!Number.isFinite(threshold)) threshold = null;
  const unit = shape === 'time' ? 'sec' : shape === 'distance' ? 'm' : 'reps';
  const sessions = Number(stall.sessions) || 3;
  const where = options.surface === 'home' ? 'workouts' : 'sessions';
  const message = threshold != null
    ? `${liftName} missed ${Math.round(threshold * 100) / 100} ${unit} in ${sessions} comparable ${where}.`
    : `${liftName} stalled across ${sessions} comparable ${where}.`;
  return { stall, message, threshold, unit, sessions, shape };
}
