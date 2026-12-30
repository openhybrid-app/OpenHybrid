// @ts-check
// =============================================================================
// RECOMMENDATION EXPLANATION + OVERRIDE UI (js/progression/recommendation-ui.js)
//
// One explanation sheet consumed by Train preview, cockpit, Home insight,
// session receipt and exercise history. It reads only the canonical
// NextSessionRecommendation and writes overrides through the session runtime
// (session-scoped, expiring on finish/discard/restart, never touching history,
// policy or training max).
// =============================================================================
import { escapeHtml } from '../util.js';
import { addDaysISO } from '../dates.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';
import { showToast, saveStateToLocalStorage } from '../state.js';
import {
  recommendationForLift, recommendationActionLabel, recommendationTargetText,
  recommendationExplanationRows, primaryRecommendationTarget, overridesForSession,
  recommendationWarningLabel,
} from './service.js';
import { displayWeightString, normalizeWeightUnit, toCanonicalWeight } from '../metrics/weight-unit.js';
import {
  beginCanonicalSession, saveSessionOverride, clearSessionOverride, findSessionForDay,
} from '../workout/session-runtime.js';
import { openPolicySheet, POLICY_LABELS } from './policy-ui.js';
import {
  planWithUpdatedPolicy, commitCanonicalPlan, applyTargetPatchToCanonicalPlan,
  hasCanonicalPlan, editableCanonicalPlan, findCanonicalBlockForLiftKey,
} from './canonical-plan.js';
import { normalizeProgressionPolicy } from './policy.js';
import { canonicalRecordView } from '../workout/canonical-set-view.js';

const CONFIDENCE_LABELS = Object.freeze({
  none: 'No comparable evidence yet',
  low: 'Low confidence',
  moderate: 'Moderate confidence',
  high: 'Based on complete recent comparable sessions',
});

const LEGACY_STYLE_FROM_PRESET = Object.freeze({
  double: 'double', linear: 'linear', rep: 'rep-first', 'rep-first': 'rep-first',
  autoregulated: 'autoregulated',
});

/** Human label for an excluded evidence row; never expose internal IDs. */
export function excludedRowLabel(item) {
  const date = String(item?.sessionDate || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : 'Undated session';
}

function lastTimeSummary(recommendation, unit) {
  const latest = recommendation?.evidence?.latest;
  if (!latest) return '';
  const sets = Array.isArray(latest.sets) ? latest.sets : [];
  const parts = sets.slice(0, 6).map((set) => {
    const bits = [];
    if (set.loadKg != null) bits.push(`${displayWeightString(set.loadKg, unit)} ${unit}`);
    else if (set.assistKg != null) bits.push(`assist ${displayWeightString(set.assistKg, unit)} ${unit}`);
    else if (set.band) bits.push(`band ${set.band}`);
    if (set.reps != null) bits.push(`× ${set.reps}`);
    if (set.durationSec != null) bits.push(`${set.durationSec}s`);
    if (set.distanceM != null) bits.push(`${set.distanceM}m`);
    return bits.join(' ');
  }).filter(Boolean);
  return `${latest.sessionDate || 'Previous session'} · ${parts.join(' · ') || 'recorded sets'}`;
}

function targetLine(target, unit) {
  if (!target) return 'No target yet';
  const parts = [];
  if (target.reps != null) parts.push(`${target.reps} reps`);
  if (target.durationSec != null) parts.push(`${target.durationSec} s`);
  if (target.distanceM != null) parts.push(`${target.distanceM} m`);
  if (target.loadKg != null) parts.push(`${displayWeightString(target.loadKg, unit)} ${unit}`);
  if (target.assistKg != null) parts.push(`assist ${displayWeightString(target.assistKg, unit)} ${unit}`);
  if (target.band) parts.push(`band ${target.band}`);
  if (!parts.length && target.loadMode === 'bodyweight') parts.push('bodyweight');
  return parts.join(' × ') || 'No target yet';
}

function originalSummary(recommendation) {
  const original = recommendation?.original;
  if (!original) return '';
  return `${recommendationActionLabel({ action: original.action })} · ${(original.targets || []).map((t) => targetLine(t, 'kg')).filter(Boolean).slice(0, 2).join(', ')}`;
}

function targetToInputValues(target, unit) {
  return {
    weight: target?.loadKg != null ? String(displayWeightString(target.loadKg, unit)) : '',
    assist: target?.assistKg != null ? String(displayWeightString(target.assistKg, unit)) : '',
    reps: target?.reps != null ? String(target.reps) : '',
    duration: target?.durationSec != null ? String(target.durationSec) : '',
    distance: target?.distanceM != null ? String(target.distanceM) : '',
    band: target?.band || '',
  };
}

/**
 * Open the "Next target" explanation sheet for one lift/day.
 * @param {{
 *   state: any, program: any, weekKey: string, dayKey: string, liftKey: string, blockId?: string|null,
 *   unit?: string, trigger?: Element|null, onUseTarget?: (result:any)=>void,
 *   onChanged?: (result:any)=>void, onViewHistory?: ()=>void, persist?: ()=>Promise<any>|any,
 *   onEditRule?: (result:any)=>void,
 * }} options
 */
export function openRecommendationExplanation(options) {
  if (typeof document === 'undefined' || !options?.state || !options?.program) return null;
  const state = options.state;
  const unit = normalizeWeightUnit(options.unit || state.settings?.weightUnit || 'kg');
  const unitLabel = unit === 'lbs' ? 'lb' : 'kg';
  let result = recommendationForLift(state, options.program, {
    weekKey: options.weekKey,
    dayKey: options.dayKey,
    liftName: options.liftKey,
    blockId: options.blockId || undefined,
    unit,
  });
  let mode = 'explain';
  let feedback = '';
  let overrideDraft = null;

  function syncSessionForOverride() {
    const week = state.weeks?.[options.weekKey];
    let session = findSessionForDay(week, options.dayKey);
    if (!session || session.status !== 'in_progress') {
      session = beginCanonicalSession(state, {
        weekKey: options.weekKey, dayKey: options.dayKey, program: options.program,
        sessionDate: week?.dates?.[options.dayKey],
      });
    }
    return session;
  }

  async function persist() {
    try {
      if (typeof options.persist === 'function') await options.persist();
      else await saveStateToLocalStorage(true);
    } catch (error) { console.warn('Recommendation sheet save failed:', error); }
  }

  function explainBody() {
    const rec = result.recommendation;
    if (!rec) return `<p class="feat-note">${escapeHtml(result.error || 'No recommendation available.')}</p>`;
    const target = primaryRecommendationTarget(rec);
    const rows = recommendationExplanationRows(rec, { unit });
    const evidence = rec.evidence || {};
    const whyRows = rows.filter((row) => row.section === 'why');
    const adjustmentRows = rows.filter((row) => row.section === 'adjustments');
    const equipmentRows = rows.filter((row) => row.section === 'equipment');
    const policyRow = rows.find((row) => row.section === 'policy');
    const warnings = Array.isArray(rec.warnings) ? rec.warnings : [];
    const excluded = Array.isArray(evidence.excluded) ? evidence.excluded : [];
    const overridden = rec.action === 'manual-selection' && rec.override;
    const actionable = rec.status === 'actionable';
    const held = rec.status === 'held';
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      <div class="why-hero">
        <p class="feat-sheet__eyebrow">${escapeHtml(recommendationActionLabel(rec))}</p>
        <h3>${escapeHtml(targetLine(target, unit))}</h3>
        <p class="why-hero__meta">${escapeHtml(rec.policy?.summary || 'Double progression')} · ${escapeHtml(CONFIDENCE_LABELS[rec.confidence] || rec.confidence || '')}</p>
        ${overridden ? `<p class="why-hero__override">Using your override · Suggestion was ${escapeHtml(originalSummary(rec) || 'the automatic target')}</p>` : ''}
        ${rec.status === 'needs-input' || rec.status === 'unavailable' ? `<p class="why-hero__held">${escapeHtml(rec.fallback || 'No automatic target yet — resolve the missing information or choose your own target.')}</p>` : ''}
        ${held && rec.fallback ? `<p class="why-hero__held">${escapeHtml(rec.fallback)}</p>` : ''}
      </div>
      <section class="why-section" aria-label="Last time">
        <h4>Last time</h4>
        ${evidence.latest ? `<p><strong>${escapeHtml(lastTimeSummary(rec, unit))}</strong></p>` : '<p class="feat-note">No comparable prior session yet. Today sets your baseline.</p>'}
        ${excluded.length ? `<details class="why-details"><summary>${excluded.length} row${excluded.length === 1 ? '' : 's'} not used</summary><ul>${excluded.slice(0, 6).map((item) => `<li>${escapeHtml(excludedRowLabel(item))}: ${escapeHtml((item.reasons || item.reason || '').toString().replace(/,/g, ', '))}</li>`).join('')}</ul></details>` : ''}
      </section>
      <section class="why-section" aria-label="Why this target">
        <h4>Why</h4>
        ${policyRow ? `<p class="why-rule"><strong>${escapeHtml(policyRow.text)}</strong></p>` : ''}
        ${whyRows.length ? `<ul class="feat-bullets">${whyRows.map((row) => `<li>${escapeHtml(row.text)}</li>`).join('')}</ul>` : '<p class="feat-note">No automatic change is suggested yet.</p>'}
        ${warnings.length ? `<div class="why-warnings"><strong>Notes</strong><ul>${warnings.slice(0, 8).map((warning) => `<li>${escapeHtml(recommendationWarningLabel(warning))}</li>`).join('')}</ul></div>` : ''}
      </section>
      <section class="why-section" aria-label="Equipment and rounding">
        <h4>Equipment</h4>
        ${equipmentRows.length ? equipmentRows.map((row) => `<p>${escapeHtml(row.text)}</p>`).join('') : '<p class="feat-note">No external load rounding applies.</p>'}
        ${target?.equipmentVerified === false || rec.equipmentVerified === false ? '<p class="why-warn">Manual target — not equipment-verified. You can still log your choice.</p>' : ''}
      </section>
      ${adjustmentRows.length ? `<section class="why-section" aria-label="Adjustments"><h4>Adjustments</h4><ul class="feat-bullets">${adjustmentRows.map((row) => `<li class="${row.applied ? 'is-applied' : ''}">${escapeHtml(row.text)}</li>`).join('')}</ul></section>` : ''}
      <p class="feat-note">Suggestions never change your history or tick sets automatically.</p>`;
  }

  function overrideBody() {
    const rec = result.recommendation;
    const target = primaryRecommendationTarget(rec);
    const current = overrideDraft || targetToInputValues(target, unit);
    const shape = target?.shape || 'reps';
    const loadMode = target?.loadMode || 'weighted';
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      <p class="set-plan-copy">Choose your own target for this session only. The automatic suggestion, its reasons and all warnings stay visible.</p>
      <div class="policy-grid">
        ${shape === 'reps' ? `<label><span>Reps</span><input type="number" min="1" max="100" step="1" inputmode="numeric" data-override-field="reps" value="${escapeHtml(current.reps)}"></label>` : ''}
        ${shape === 'time' ? `<label><span>Hold (sec)</span><input type="number" min="1" max="86400" step="1" inputmode="numeric" data-override-field="duration" value="${escapeHtml(current.duration)}"></label>` : ''}
        ${shape === 'distance' ? `<label><span>Distance (m)</span><input type="number" min="1" max="100000" step="1" inputmode="numeric" data-override-field="distance" value="${escapeHtml(current.distance)}"></label>` : ''}
        ${loadMode === 'weighted' || loadMode === 'addedLoad' ? `<label><span>Load (${unitLabel})</span><input type="number" min="0" max="${unit === 'lbs' ? 3307 : 1500}" step="0.5" inputmode="decimal" data-override-field="weight" value="${escapeHtml(current.weight)}"></label>` : ''}
        ${loadMode === 'assisted' ? `<label><span>Assistance (${unitLabel})</span><input type="number" min="0" max="1100" step="0.5" inputmode="decimal" data-override-field="assist" value="${escapeHtml(current.assist)}"></label><label><span>Band</span><select data-override-field="band"><option value="">None</option>${['L', 'M', 'H'].map((band) => `<option value="${band}"${current.band === band ? ' selected' : ''}>${band}</option>`).join('')}</select></label>` : ''}
        ${loadMode === 'banded' ? `<label><span>Band</span><select data-override-field="band"><option value="">None</option>${['L', 'M', 'H'].map((band) => `<option value="${band}"${current.band === band ? ' selected' : ''}>${band}</option>`).join('')}</select></label>` : ''}
      </div>
      <label class="set-plan-detail__note"><span>Reason <small>Optional</small></span><input type="text" maxlength="240" data-override-field="reason" value="${escapeHtml(overrideDraft?.reason || '')}" placeholder="e.g. felt strong today"></label>
      <div class="why-override-preview">
        <small>Your override</small>
        <strong>${escapeHtml(currentPreview(current, shape, loadMode))}</strong>
        <span>Suggestion: ${escapeHtml(recommendationTargetText(rec, { unit }))}</span>
      </div>
      <p class="feat-note">Scope: this session only. The override clears on finish/discard/restart and never changes your program, training max or history. Use “Edit progression rule” in the previous view for future sessions.</p>`;
  }

  function currentPreview(values, shape, loadMode) {
    const parts = [];
    if (shape === 'reps' && values.reps) parts.push(`${values.reps} reps`);
    if (shape === 'time' && values.duration) parts.push(`${values.duration}s`);
    if (shape === 'distance' && values.distance) parts.push(`${values.distance}m`);
    if ((loadMode === 'weighted' || loadMode === 'addedLoad') && values.weight) parts.push(`${values.weight} ${unitLabel}`);
    if (loadMode === 'assisted') {
      if (values.assist) parts.push(`assist ${values.assist} ${unitLabel}`);
      if (values.band) parts.push(`band ${values.band}`);
    }
    if (loadMode === 'banded' && values.band) parts.push(`band ${values.band}`);
    return parts.join(' × ') || 'No change yet';
  }

  function readOverride(root) {
    const rec = result.recommendation;
    const target = primaryRecommendationTarget(rec);
    const shape = target?.shape || 'reps';
    const loadMode = target?.loadMode || 'weighted';
    const value = (field) => String(root.querySelector(`[data-override-field="${field}"]`)?.value ?? '').trim();
    const targetPatch = {};
    if (shape === 'reps') {
      const reps = Number(value('reps'));
      if (!Number.isInteger(reps) || reps < 1 || reps > 100) throw new Error('Reps must be a whole number between 1 and 100.');
      targetPatch.reps = reps;
    } else if (shape === 'time') {
      const sec = Number(value('duration'));
      if (!Number.isFinite(sec) || sec <= 0 || sec > 86400) throw new Error('Hold must be between 1 and 86400 seconds.');
      targetPatch.durationSec = Math.round(sec);
    } else {
      const dist = Number(value('distance'));
      if (!Number.isFinite(dist) || dist <= 0 || dist > 100000) throw new Error('Distance must be between 1 and 100000 metres.');
      targetPatch.distanceM = Math.round(dist * 100) / 100;
    }
    if (loadMode === 'weighted' || loadMode === 'addedLoad') {
      const display = Number(value('weight'));
      if (!Number.isFinite(display) || display < 0) throw new Error(`Enter a ${unitLabel} load of 0 or more.`);
      const kg = unit === 'lbs' ? toCanonicalWeight(display, 'lbs') : display;
      targetPatch.weightKg = Math.round(kg * 100) / 100;
    } else if (loadMode === 'assisted') {
      const assist = value('assist');
      if (assist !== '') {
        const display = Number(assist);
        if (!Number.isFinite(display) || display < 0) throw new Error('Assistance must be 0 or more.');
        const kg = unit === 'lbs' ? toCanonicalWeight(display, 'lbs') : display;
        targetPatch.assistKg = Math.round(kg * 100) / 100;
      }
      const band = value('band');
      if (['L', 'M', 'H'].includes(band)) targetPatch.band = band;
      if (targetPatch.assistKg == null && !targetPatch.band) throw new Error('Enter assistance or choose a band.');
    } else if (loadMode === 'banded') {
      const band = value('band');
      if (!['L', 'M', 'H'].includes(band)) throw new Error('Choose a band.');
      targetPatch.band = band;
    }
    return {
      target: targetPatch,
      reason: value('reason').slice(0, 240),
      explicitTarget: target,
      shape,
      loadMode,
    };
  }

  function footerForMode() {
    if (mode === 'override') {
      return `<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="why-back">Back</button><button type="button" class="feat-btn feat-btn--primary" data-sheet-action="override-save">Save override</button>`;
    }
    const rec = result.recommendation;
    const actionable = rec?.status === 'actionable';
    const overridden = rec?.action === 'manual-selection' && rec?.override;
    return `${overridden ? '<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="override-clear">Clear override</button>' : ''}
      <button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="why-close">Close</button>
      ${options.onEditRule ? '<button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="why-rule">Edit rule</button>' : ''}
      ${actionable && options.onUseTarget && !overridden ? '<button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="why-use">Use suggestion</button>' : ''}
      <button type="button" class="feat-btn feat-btn--primary" data-sheet-action="why-adjust">Adjust for this session</button>`;
  }

  function paint() {
    api.setBody(mode === 'override' ? overrideBody() : explainBody());
    api.setFooter(footerForMode());
    api.setTitle(mode === 'override' ? `Adjust target · ${options.liftKey}` : `Next target · ${options.liftKey}`,
      mode === 'override' ? 'This session only. Your suggestion and warnings stay preserved.' : 'Answer first, evidence one tap away. No medical claims.');
  }

  function reevaluate() {
    result = recommendationForLift(state, options.program, {
      weekKey: options.weekKey, dayKey: options.dayKey, liftName: options.liftKey,
      blockId: options.blockId || undefined, unit,
    });
  }

  let api = openFeatureSheet({
    key: 'next-target-why',
    title: `Next target · ${options.liftKey}`,
    eyebrow: 'Next target',
    intro: 'Answer first, evidence one tap away.',
    bodyHTML: explainBody(),
    footerHTML: footerForMode(),
    onAction(sheetAction, control) {
      if (sheetAction === 'why-close') {
        closeFeatureSheet('next-target-why');
        return;
      }
      if (sheetAction === 'why-back') {
        mode = 'explain'; overrideDraft = null; feedback = '';
        paint();
        return;
      }
      if (sheetAction === 'why-adjust') {
        const target = primaryRecommendationTarget(result.recommendation);
        overrideDraft = {
          ...targetToInputValues(target, unit),
          reason: result.recommendation?.override?.reason || '',
        };
        mode = 'override'; feedback = '';
        paint();
        return;
      }
      if (sheetAction === 'why-use') {
        const rec = result.recommendation;
        closeFeatureSheet('next-target-why');
        options.onUseTarget?.(result);
        return;
      }
      if (sheetAction === 'why-rule') {
        closeFeatureSheet('next-target-why');
        if (options.onEditRule) { options.onEditRule(result); return; }
        openRuleEditorForResult(result);
        return;
      }
      if (sheetAction === 'override-clear') {
        const session = findSessionForDay(state.weeks?.[options.weekKey], options.dayKey);
        if (!session) return;
        clearSessionOverride(state, options.weekKey, session.sessionOccurrenceId);
        void persist().then(() => {
          reevaluate();
          feedback = 'Override cleared — using the automatic suggestion.';
          options.onChanged?.(result);
          paint();
          showToast('Session override cleared');
        });
        return;
      }
      if (sheetAction === 'override-save') {
        try {
          const form = readOverride(api.root);
          const session = syncSessionForOverride();
          if (!session) throw new Error('Could not open a session for this override.');
          const rec = result.recommendation;
          const original = {
            action: rec.action,
            targetSummary: recommendationTargetText(rec, { unit }),
            policySource: rec.policy?.source || 'default',
            recommendationId: rec.recommendationId,
            warnings: Array.isArray(rec.warnings) ? rec.warnings : [],
          };
          const saved = saveSessionOverride(state, options.weekKey, options.dayKey, {
            sessionOccurrenceId: session.sessionOccurrenceId,
            recommendationId: rec.recommendationId,
            blockId: form.explicitTarget?.blockId || null,
            setId: form.explicitTarget?.setId || null,
            target: form.target,
            reason: form.reason,
            original,
            equipmentVerified: false,
          });
          if (!saved.ok) {
            feedback = saved.error === 'session-occurrence-mismatch'
              ? 'That session was restarted. Reopen this sheet and choose again.'
              : 'Could not save that override.';
            paint();
            return;
          }
          // Re-evaluate through the same engine to record honest feasibility.
          reevaluate();
          const latestRec = result.recommendation;
          if (latestRec?.override && saved.override) {
            saved.override.equipmentVerified = latestRec.override.equipmentVerified === true;
            saved.override.original = latestRec.original ? JSON.parse(JSON.stringify(latestRec.original)) : saved.override.original;
          }
          void persist().then(() => {
            reevaluate();
            mode = 'explain';
            feedback = latestRec?.override?.equipmentVerified === false
              ? 'Override saved for this session — manual target, not equipment-verified.'
              : 'Override saved for this session.';
            options.onChanged?.(result);
            paint();
            showToast('Override saved for this session only');
          });
        } catch (error) {
          feedback = error instanceof Error ? error.message : 'Could not read that override.';
          paint();
        }
      }
    },
    onChange(target) {
      if (mode !== 'override') return;
      const field = target.getAttribute?.('data-override-field');
      if (!field) return;
      if (!overrideDraft) overrideDraft = targetToInputValues(primaryRecommendationTarget(result.recommendation), unit);
      overrideDraft[field] = target.value;
      const rec = result.recommendation;
      const previewEl = api.root.querySelector('.why-override-preview strong');
      const targetItem = primaryRecommendationTarget(rec);
      if (previewEl) previewEl.textContent = currentPreview(overrideDraft, targetItem?.shape || 'reps', targetItem?.loadMode || 'weighted');
    },
  });
  paint();
  return api;
}

/** Edit a program/block rule directly from the explanation sheet fallback. */
export function openRuleEditorForResult(result) {
  const { state, program } = result || {};
  if (!state || !program) return null;
  const target = primaryRecommendationTarget(result.recommendation);
  const blockId = target?.blockId || result.recommendation?.targets?.[0]?.blockId || null;
  const baseName = String(target?.exerciseId || '').replace(/_/g, ' ');
  const canEditProgram = Array.isArray(state.customPrograms) && state.customPrograms.some((entry) => entry?.id === program.id);
  if (!canEditProgram) {
    showToast('Open Plans to edit a built-in plan', true);
    return null;
  }
  const currentPlan = hasCanonicalPlan(program) ? program.prescriptionPlan : null;
  const existingBlock = currentPlan && blockId
    ? Object.values(currentPlan.days).flat().find((block) => block?.blockId === blockId)
    : null;
  const policy = existingBlock?.progression || currentPlan?.progression || normalizeProgressionPolicy(program.progressionStyle || 'double');
  openPolicySheet({
    scopeLabel: existingBlock ? `Exercise block · ${existingBlock.exerciseName}` : 'Program default',
    policy,
    inheritedLabel: existingBlock ? 'Inherits program rule when cleared' : 'Applies to every exercise without its own rule',
    allowInherit: !!existingBlock,
    onSave({ policy: nextPolicy, deloadRule }) {
      if (currentPlan) {
        const updated = planWithUpdatedPolicy(currentPlan, { deloadRule: deloadRule ?? undefined });
        if (!updated.ok) { showToast('Could not update that rule', true); return; }
        if (existingBlock && nextPolicy) {
          const nextPlan = JSON.parse(JSON.stringify(updated.plan));
          const found = Object.values(nextPlan.days).flat().find((block) => block?.blockId === existingBlock.blockId);
          if (found) found.progression = nextPolicy;
          const commit = commitCanonicalPlan(program, nextPlan);
          if (!commit.ok) { showToast('Could not update that rule', true); return; }
        } else if (existingBlock && nextPolicy == null) {
          const nextPlan = JSON.parse(JSON.stringify(updated.plan));
          const found = Object.values(nextPlan.days).flat().find((block) => block?.blockId === existingBlock.blockId);
          if (found) delete found.progression;
          commitCanonicalPlan(program, nextPlan);
        } else {
          const commit = commitCanonicalPlan(program, updated.plan);
          if (!commit.ok) { showToast('Could not update that rule', true); return; }
        }
      } else {
        if (nextPolicy?.preset) program.progressionStyle = LEGACY_STYLE_FROM_PRESET[nextPolicy.preset] || program.progressionStyle || 'double';
        if (deloadRule) program.deloadRule = deloadRule;
      }
      void saveStateToLocalStorage(true);
      showToast('Progression rule saved');
      document.dispatchEvent(new CustomEvent('app:training-changed'));
      document.dispatchEvent(new CustomEvent('app:program-changed'));
    },
  });
  return true;
}

/** Build a compact explanation button's accessible label. */
export function whyButtonLabel(recommendation, unit = 'kg') {
  return `Why this target: ${recommendationActionLabel(recommendation)} ${recommendationTargetText(recommendation, { unit })}`;
}

export { POLICY_LABELS, overridesForSession };

/** Build the dated progression timeline for one exercise (read-only). */
export function buildExerciseProgressionHistory(state, program, exerciseName) {
  const baseName = String(exerciseName || '').replace(/\s+·\s+Block\s+\d+$/i, '').trim();
  if (!state?.weeks || !program || !baseName) return [];
  const rows = [];
  const displayUnit = state.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
  for (const [weekKey, week] of Object.entries(state.weeks)) {
    if (!week || typeof week !== 'object' || !week.lifts || typeof week.lifts !== 'object') continue;
    for (const [day, lifts] of Object.entries(week.lifts)) {
      if (!lifts || typeof lifts !== 'object') continue;
      for (const [liftKey, sets] of Object.entries(lifts)) {
        if (!Array.isArray(sets)) continue;
        const base = liftKey.replace(/\s+·\s+Block\s+\d+$/i, '').trim();
        if (base !== baseName) continue;
        const completed = sets.filter((set) => set && (set.c === true || set.c === 'true' || set.c === 'on' || set.c === 1));
        if (!completed.length) continue;
        const date = week.dates?.[day] || null;
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        const performed = completed.slice(0, 8).map((originalSet) => {
          const set = canonicalRecordView(originalSet);
          const mode = set.mode === 'time' || set.mode === 'distance' ? set.mode : 'reps';
          const load = set.w != null && String(set.w).trim() !== '' ? `${displayWeightString(set.w, state.settings?.weightUnit || 'kg')} ${displayUnit}` : '';
          const value = mode === 'time' ? `${set.sec || 0}s` : mode === 'distance' ? `${set.dist || 0}m` : `${set.r ?? ''}`;
          return [load, value].filter(Boolean).join('×');
        }).join(', ');
        const contexts = Object.entries(week.sessionContexts || {})
          .filter(([id, ctx]) => ctx && (ctx.dayKey === day || week.sessions?.[id]?.dayKey === day))
          .map(([, ctx]) => ctx);
        const adapted = !!week.sessionAdaptations?.[day] || contexts.some((ctx) => ctx.adapted === true);
        const reduced = contexts.some((ctx) => ctx.reducedTraining === true);
        const deload = !!week.sessionDeloads?.[day] || contexts.some((ctx) => ctx.deload === true) || week.weeklyVolModifiers?.[weekKey]?.deload === true;
        const outcome = (() => {
          try {
            const nextDate = addDaysISO(date, 1);
            const rec = recommendationForLift(state, program, {
              weekKey, dayKey: day, liftName: liftKey,
              sessionDate: nextDate, sessionOccurrenceId: `ses_timeline_${weekKey}_${day}_${liftKey.replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'x'}`,
              unit: state.settings?.weightUnit || 'kg',
            });
            if (!rec.ok || !rec.recommendation) return { label: 'No comparison', tone: 'neutral' };
            const r = rec.recommendation;
            if (adapted) return { label: 'Adapted — no change suggested', tone: 'neutral' };
            if (reduced) return { label: 'Reduced — not used as evidence', tone: 'neutral' };
            if (r.status === 'needs-input' && /baseline/i.test(String(r.fallback || r.rule || ''))) return { label: 'Baseline', tone: 'neutral' };
            if (r.status === 'needs-input') return { label: 'Needs input', tone: 'neutral' };
            if (r.action === 'manual-selection') return { label: 'Manual override', tone: 'accent' };
            if (r.status === 'held') return { label: `Held — ${recommendationActionLabel(r)}`, tone: 'neutral' };
            return { label: `Next target · ${recommendationTargetText(r, { unit: state.settings?.weightUnit || 'kg' })}`, tone: 'positive' };
          } catch { return { label: 'No comparison', tone: 'neutral' }; }
        })();
        rows.push({
          weekKey, day, liftKey, date,
          badges: [
            ...(deload ? ['Deload'] : []),
            ...(adapted ? ['Adapted'] : []),
            ...(reduced ? ['Reduced'] : []),
            ...(week.activationId && week.activationId !== state.activeActivationId ? ['Previous block'] : []),
          ],
          performed,
          effort: completed.map((set) => set.failure === true ? 'Failure' : set.rir != null ? `RIR ${set.rir}` : set.rpe != null ? `RPE ${set.rpe}` : '').filter(Boolean).join(' · '),
          outcome,
        });
      }
    }
  }
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/** Open the progression history timeline sheet for one exercise. */
export function openProgressionHistorySheet(options) {
  if (typeof document === 'undefined') return null;
  const state = options?.state;
  const program = options?.program;
  const exerciseName = options?.exerciseName || 'Exercise';
  let filter = 'all';
  const allRows = buildExerciseProgressionHistory(state, program, exerciseName);
  const renderBody = () => {
    const rows = allRows.filter((row) => filter === 'all'
      || (filter === 'clean' && !row.badges.includes('Adapted') && !row.badges.includes('Reduced') && !row.badges.includes('Deload'))
      || (filter === 'held' && /Held|Baseline|Needs input|No comparison/.test(row.outcome.label))
      || (filter === 'adapted' && row.badges.some((b) => ['Adapted', 'Reduced', 'Deload'].includes(b))));
    return `
      <p class="set-plan-copy">Factual timeline from your saved sessions. Later sessions never rewrite an earlier explanation.</p>
      <div class="set-plan-templates" role="group" aria-label="Timeline filter">
        ${[['all', 'All'], ['clean', 'Clean'], ['held', 'Held / baseline'], ['adapted', 'Adapted / deload']].map(([id, label]) => `<button type="button" class="feat-chip${filter === id ? ' is-active' : ''}" data-sheet-action="history-filter" data-filter="${id}" aria-pressed="${filter === id}">${label}</button>`).join('')}
      </div>
      ${rows.length ? rows.map((row) => `
        <article class="prog-history-row">
          <div class="prog-history-row__head"><strong>${escapeHtml(row.date)}</strong><span>${row.badges.map((badge) => `<span class="set-plan-badge">${escapeHtml(badge)}</span>`).join('')}</span></div>
          <p><small>Performed</small> ${escapeHtml(row.performed || 'Recorded sets')}${row.effort ? ` · ${escapeHtml(row.effort)}` : ''}</p>
          <p class="prog-history-outcome prog-history-outcome--${escapeHtml(row.outcome.tone)}">${escapeHtml(row.outcome.label)}</p>
        </article>`).join('') : '<p class="feat-note">No comparable sessions yet. Complete a finished set to start your progression history.</p>'}
      <p class="feat-note">Warm-ups, support structure rows and adapted sessions are excluded from progression evidence. Rule changes only affect future targets.</p>`;
  };
  const api = openFeatureSheet({
    key: 'progression-history',
    title: `Progression history · ${exerciseName}`,
    eyebrow: 'Progression history',
    intro: 'What you performed, and what the rule suggested next at that time.',
    bodyHTML: renderBody(),
    footerHTML: '<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="history-close">Close</button>',
    onAction(sheetAction, control) {
      if (sheetAction === 'history-close') { closeFeatureSheet('progression-history'); return; }
      if (sheetAction === 'history-filter') {
        filter = control.getAttribute('data-filter') || 'all';
        api.setBody(renderBody());
      }
    },
  });
  return api;
}
