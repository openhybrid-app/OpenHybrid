// @ts-check
// =============================================================================
// PROGRESSION POLICY + DELOAD SHEET (js/progression/policy-ui.js)
//
// One Studio 3.0 managed sheet over the canonical M1 policy/deload contracts.
// Shows relevant controls per method behind progressive disclosure, a live
// worked example evaluated by the same engine, and explicit scope/inheritance.
// Cancel writes nothing; Save returns normalized values to the caller.
// =============================================================================
import { escapeHtml } from '../util.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';
import {
  POLICY_METHODS, normalizeProgressionPolicy, resolvePolicy, normalizeDeloadRule,
  effectiveDeloadRule, policySummary, DEFAULT_DELOAD_RULE,
} from './policy.js';
import { buildNextSessionRecommendation } from './recommendation.js';
import { formatLoadSummary } from '../set-plan/set-plan-expansion.js';
import { recommendationExplanationText } from './service.js';

const COMMON_METHODS = Object.freeze([
  'manual', 'linear', 'rep', 'double', 'triple', 'autoregulated', 'percentage', 'top-set-backoff',
]);
const MORE_METHODS = Object.freeze(['training-max', 'volume-accumulation', 'time', 'distance', 'bodyweight', 'weighted-calisthenics', 'assisted']);
export const POLICY_LABELS = Object.freeze({
  manual: 'Manual', linear: 'Linear', rep: 'Rep progression', double: 'Double progression',
  triple: 'Triple progression', autoregulated: 'Autoregulated (RIR/RPE)', percentage: 'Percentage',
  'training-max': 'Training max', 'top-set-backoff': 'Top set + back-offs',
  'volume-accumulation': 'Volume accumulation', time: 'Time', distance: 'Distance',
  bodyweight: 'Bodyweight', 'weighted-calisthenics': 'Weighted calisthenics', assisted: 'Assisted',
});
export const POLICY_BLURBS = Object.freeze({
  manual: 'No automatic changes.',
  linear: 'Add load when every set hits target.',
  rep: 'Add reps before load.',
  double: 'Build reps in a range, then add load.',
  triple: 'Reps, then sets, then load.',
  autoregulated: 'Recorded effort can hold or advance.',
  percentage: 'Loads resolve from a percentage target.',
  'training-max': 'Loads resolve from a dated training max.',
  'top-set-backoff': 'Progress the top set; back-offs recalculate from it.',
  'volume-accumulation': 'Add sets over time before adding load.',
  time: 'Add hold time when every set reaches target.',
  distance: 'Add distance when every set reaches target.',
  bodyweight: 'Add reps; no external load is fabricated.',
  'weighted-calisthenics': 'Add load on a weighted bodyweight movement.',
  assisted: 'Reduce assistance before reps increase.',
});

function defaultPolicy(preset = 'double') {
  return normalizeProgressionPolicy({ preset }) || normalizeProgressionPolicy('double');
}

function pickPolicy(raw, fallbackPreset) {
  const normalized = normalizeProgressionPolicy(raw);
  return normalized || defaultPolicy(fallbackPreset);
}

/**
 * Evaluate a live synthetic example with the one evaluator. 4×5 at 105 kg all
 * hit on the prior session; the policy decides the next target.
 */
export function policyWorkedExample(policyInput, exerciseName = 'Bench Press') {
  const policy = normalizeProgressionPolicy(policyInput) || defaultPolicy();
  const loadMode = policy.preset === 'bodyweight' ? 'bodyweight'
    : policy.preset === 'assisted' ? 'assisted' : 'weighted';
  const shape = policy.preset === 'time' ? 'time' : policy.preset === 'distance' ? 'distance' : 'reps';
  const sets = [0, 1, 2, 3].map((index) => {
    const setId = `pxs_policy_${index + 1}`;
    return {
      setId,
      blockId: 'pxb_policy_preview',
      exerciseId: 'barbell_bench_press',
      class: 'working',
      shape,
      loadMode,
      loadKg: loadMode === 'weighted' ? 105 : null,
      assistKg: loadMode === 'assisted' ? 20 : null,
      band: null,
      repsTarget: shape === 'reps' ? { kind: 'fixed', reps: 5 } : null,
      durationSec: shape === 'time' ? 45 : null,
      distanceM: shape === 'distance' ? 40 : null,
      restSec: 120,
      tempo: null,
      effort: { rirMin: 1, rirMax: 2 },
      effortTarget: null,
      progressionEligible: true,
      progressionRole: 'anchor',
      segments: [],
    };
  });
  const priorSets = sets.map((set, index) => ({
    setId: set.setId,
    blockId: set.blockId,
    performedSetId: `pfs_policy_${index + 1}`,
    class: 'working',
    shape,
    loadMode,
    loadKg: set.loadKg,
    assistKg: set.assistKg,
    band: null,
    reps: shape === 'reps' ? 5 : null,
    durationSec: shape === 'time' ? 45 : null,
    distanceM: shape === 'distance' ? 40 : null,
    completed: true,
    effort: { rir: 1.5 },
    setupId: null,
    equipmentProfileId: null,
    targetSignature: 'policy-preview',
  }));
  const recommendation = buildNextSessionRecommendation({
    sessionOccurrenceId: 'ses_policy_preview',
    destinationDate: '2026-02-08',
    destination: {
      blockId: 'pxb_policy_preview',
      exerciseId: 'barbell_bench_press',
      exerciseName,
      setupId: null,
      equipmentProfileId: null,
      targetSignature: 'policy-preview',
      daySlot: 'mon',
      activationId: 'act_policy_preview',
      programId: 'prog_policy_preview',
      policy,
      sets,
    },
    history: [{
      sessionOccurrenceId: 'ses_policy_prior',
      sessionDate: '2026-02-01',
      activationId: 'act_policy_preview',
      programId: 'prog_policy_preview',
      exerciseId: 'barbell_bench_press',
      setupId: null,
      equipmentProfileId: null,
      targetSignature: 'policy-preview',
      daySlot: 'mon',
      status: 'finished',
      complete: true,
      sets: priorSets,
    }],
    context: { activationId: 'act_policy_preview', programId: 'prog_policy_preview', trainingGoal: 'strength' },
    equipment: { unit: 'kg', stepKg: 2.5, stepGuard: 'absolute', exerciseClass: 'compound', plateSetup: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} } },
  });
  const target = (recommendation.targets || []).find((item) => item.isAnchor) || recommendation.targets?.[0];
  const actionLabels = {
    'increase-weight': 'Add load', 'increase-reps': 'Build reps', 'increase-duration': 'Add time',
    'increase-distance': 'Add distance', 'add-set': 'Add a set', 'reduce-weight': 'Reduce load',
    'reduce-volume': 'Reduce volume', 'reduce-assistance': 'Reduce assistance', maintain: 'Hold target',
    deload: 'Deload preview', resume: 'Resume', 'insufficient-evidence': 'Baseline', 'manual-selection': 'Manual',
  };
  const parts = [];
  if (target?.reps != null) parts.push(`${target.reps} reps`);
  if (target?.durationSec != null) parts.push(`${target.durationSec} s`);
  if (target?.distanceM != null) parts.push(`${target.distanceM} m`);
  if (target?.loadKg != null) parts.push(`${formatLoadSummary({ kind: 'absolute', kg: target.loadKg })}`);
  if (target?.assistKg != null) parts.push(`assist ${target.assistKg} kg`);
  return {
    action: recommendation.action,
    actionLabel: actionLabels[recommendation.action] || recommendation.action,
    targetText: parts.join(' · ') || 'No change',
    policySummary: policySummary(policy),
    rule: recommendation.rule,
    explanation: recommendation.explanation || [],
  };
}

function methodOptionsHTML(selectedId) {
  const button = (id) => `<button type="button" class="feat-choice${selectedId === id ? ' is-active' : ''}" data-sheet-action="policy-method" data-method="${escapeHtml(id)}" aria-pressed="${selectedId === id}">
    <strong>${escapeHtml(POLICY_LABELS[id] || id)}</strong><small>${escapeHtml(POLICY_BLURBS[id] || '')}</small>
  </button>`;
  const more = MORE_METHODS.includes(selectedId);
  return `
    <div class="feat-choice-grid" role="group" aria-label="Progression method">${COMMON_METHODS.map(button).join('')}</div>
    <details class="policy-more"${more ? ' open' : ''}><summary>More methods</summary>
      <div class="feat-choice-grid">${MORE_METHODS.map(button).join('')}</div>
    </details>`;
}

function deloadSummary(rule) {
  if (!rule) return 'Half sets · no load change';
  const volume = rule.volumeReduce === 'percent' ? `Volume −${rule.volumePercent}%`
    : rule.volumeReduce === 'halve' ? 'Half sets' : 'No volume change';
  const load = rule.loadReduce === 'percent' ? `load −${rule.loadPercent}%` : 'no load change';
  return `${volume} · ${load}`;
}

/**
 * Open the policy sheet for a program or block.
 * @param {{
 *   title?: string, scopeLabel: string, policy: any, inheritedLabel?: string,
 *   deloadRule?: any, allowDeloadRule?: boolean, inheritedDeloadLabel?: string,
 *   exerciseName?: string, allowInherit?: boolean,
 *   onSave: (result: { policy:any|null, deloadRule:any|null }) => void,
 *   onCancel?: () => void,
 * }} options
 */
export function openPolicySheet(options) {
  const initialPolicy = options.policy
    ? pickPolicy(options.policy, 'double')
    : defaultPolicy('double');
  let preset = initialPolicy.preset;
  let included = options.policy != null;
  let policyDraft = /** @type {any} */ (JSON.parse(JSON.stringify(initialPolicy)));
  let deloadDraft = options.allowDeloadRule
    ? (options.deloadRule ? normalizeDeloadRule(options.deloadRule) || { ...DEFAULT_DELOAD_RULE } : {
      ...DEFAULT_DELOAD_RULE,
      volumeReduce: 'halve', loadReduce: 'none',
    })
    : null;
  let deloadIncluded = options.allowDeloadRule ? options.deloadRule != null : false;
  let feedback = '';

  function setPreset(nextPreset) {
    const previous = policyDraft;
    const fresh = defaultPolicy(nextPreset);
    // Preserve compatible user controls across a method switch (effort target,
    // recovery guard) instead of silently wiping them.
    fresh.effortRule = { ...fresh.effortRule, ...(previous?.effortRule || {}) };
    fresh.guards = { ...fresh.guards, ...(previous?.guards || {}) };
    if (previous?.loadRule?.stepKg != null) fresh.loadRule.stepKg = previous.loadRule.stepKg;
    policyDraft = fresh;
    preset = nextPreset;
    included = true;
  }

  function readControls(root) {
    const value = (sel) => String(root.querySelector(sel)?.value ?? '').trim();
    const checked = (sel) => !!/** @type {HTMLInputElement|null} */ (root.querySelector(sel))?.checked;
    const next = JSON.parse(JSON.stringify(policyDraft));
    const stepRaw = value('[data-policy-field="stepKg"]');
    next.loadRule.stepKg = stepRaw === '' ? null : Number(stepRaw);
    if (next.loadRule.stepKg != null && (!Number.isFinite(next.loadRule.stepKg) || next.loadRule.stepKg < 0.25 || next.loadRule.stepKg > 20)) {
      throw new Error('Load step must be between 0.25 and 20 kg, or blank to inherit.');
    }
    const effortMin = value('[data-policy-field="effortMin"]');
    const effortMax = value('[data-policy-field="effortMax"]');
    if (effortMin === '' && effortMax === '') next.effortRule.target = null;
    else if (effortMin === '' || effortMax === '') throw new Error('Enter both RIR values or leave both blank.');
    else {
      const min = Number(effortMin); const max = Number(effortMax);
      if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max > 4 || min > max
        || Math.round(min * 2) !== min * 2 || Math.round(max * 2) !== max * 2) {
        throw new Error('Effort range must be RIR 0–4 in half steps, min no higher than max.');
      }
      next.effortRule.target = { rirMin: min, rirMax: max };
    }
    next.guards.respectRecoveryCaution = checked('[data-policy-field="respectRecovery"]');
    if (preset === 'triple' || preset === 'volume-accumulation') {
      const every = Number(value('[data-policy-field="everyN"]'));
      const maxSets = Number(value('[data-policy-field="maxSets"]'));
      const baseSets = Number(value('[data-policy-field="baseSets"]'));
      if (!Number.isInteger(every) || every < 1 || every > 20) throw new Error('Progress every 1–20 successes.');
      if (!Number.isInteger(maxSets) || maxSets < 1 || maxSets > 20) throw new Error('Max sets must be 1–20.');
      if (!Number.isInteger(baseSets) || baseSets < 1 || baseSets > maxSets) throw new Error('Reset sets must be between 1 and max sets.');
      next.volumeRule.mode = 'addSet';
      next.volumeRule.everyNSuccesses = every;
      next.volumeRule.maxSets = maxSets;
      next.volumeRule.baseSets = baseSets;
    }
    if (preset === 'autoregulated') {
      next.effortRule.advanceOnEasy = checked('[data-policy-field="advanceOnEasy"]');
    }
    return normalizeProgressionPolicy(next);
  }

  function readDeload(root) {
    if (!options.allowDeloadRule) return null;
    const includedNow = !!/** @type {HTMLInputElement|null} */ (root.querySelector('[data-deload-include]'))?.checked;
    deloadIncluded = includedNow;
    if (!includedNow) return null;
    const value = (sel) => String(root.querySelector(sel)?.value ?? '').trim();
    const volumeReduce = value('[data-deload-field="volumeReduce"]') || 'halve';
    const loadReduce = value('[data-deload-field="loadReduce"]') || 'none';
    const raw = {
      volumeReduce,
      ...(volumeReduce === 'percent' ? { volumePercent: Number(value('[data-deload-field="volumePercent"]')) } : {}),
      loadReduce,
      ...(loadReduce === 'percent' ? { loadPercent: Number(value('[data-deload-field="loadPercent"]')) } : {}),
      ...(value('[data-deload-field="effortCapRir"]') !== '' ? { effortCapRir: Number(value('[data-deload-field="effortCapRir"]')) } : {}),
      durationWeeks: Number(value('[data-deload-field="durationWeeks"]') || 1),
      ...(value('[data-deload-field="cadenceWeeks"]') !== '' ? { cadenceWeeks: Number(value('[data-deload-field="cadenceWeeks"]')) } : {}),
      autoApply: false,
    };
    const rule = normalizeDeloadRule(raw);
    if (!rule) throw new Error('Deload values are out of range. Check percentages, weeks and cadence.');
    return rule;
  }

  function renderBody() {
    const effort = policyDraft.effortRule?.target || null;
    const preview = policyWorkedExample(policyDraft, options.exerciseName || 'Bench Press');
    const showVolume = preset === 'triple' || preset === 'volume-accumulation';
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      <div class="policy-scope">
        <p class="feat-note"><strong>Applies to: ${escapeHtml(options.scopeLabel)}</strong>${options.inheritedLabel ? ` · ${escapeHtml(options.inheritedLabel)}` : ''}</p>
        <p class="set-plan-copy">Structure and progression method are independent: choosing a method never changes which sets you perform.</p>
        ${options.allowInherit ? `<label class="feat-check feat-check--row"><input type="checkbox" data-policy-inherit ${included ? '' : 'checked'}><span><strong>Inherit instead of overriding</strong><small>Use the next policy in the inheritance chain.</small></span></label>` : ''}
      </div>
      ${(!options.allowInherit || included) ? `
      <div class="feat-section">
        <div class="feat-section__head"><h3>Method</h3><span class="feat-pill">${escapeHtml(POLICY_LABELS[preset] || preset)}</span></div>
        ${methodOptionsHTML(preset)}
      </div>
      <div class="feat-section">
        <div class="feat-section__head"><h3>Rule controls</h3><span class="feat-pill">Only relevant fields</span></div>
        <div class="policy-grid">
          <label><span>Load step (kg) <small>Optional override</small></span><input type="number" min="0.25" max="20" step="0.25" inputmode="decimal" data-policy-field="stepKg" value="${escapeHtml(policyDraft.loadRule?.stepKg != null ? String(policyDraft.loadRule.stepKg) : '')}" placeholder="Inherit setup / app"></label>
          <label><span>Effort target RIR min</span><input type="number" min="0" max="4" step="0.5" inputmode="decimal" data-policy-field="effortMin" value="${escapeHtml(effort ? String(effort.rirMin) : '')}" placeholder="Optional"></label>
          <label><span>Effort target RIR max</span><input type="number" min="0" max="4" step="0.5" inputmode="decimal" data-policy-field="effortMax" value="${escapeHtml(effort ? String(effort.rirMax) : '')}" placeholder="Optional"></label>
          ${showVolume ? `
            <label><span>Add set every N successes</span><input type="number" min="1" max="20" step="1" inputmode="numeric" data-policy-field="everyN" value="${escapeHtml(String(policyDraft.volumeRule?.everyNSuccesses ?? 3))}"></label>
            <label><span>Max working sets</span><input type="number" min="1" max="20" step="1" inputmode="numeric" data-policy-field="maxSets" value="${escapeHtml(String(policyDraft.volumeRule?.maxSets ?? 5))}"></label>
            <label><span>Reset to sets</span><input type="number" min="1" max="20" step="1" inputmode="numeric" data-policy-field="baseSets" value="${escapeHtml(String(policyDraft.volumeRule?.baseSets ?? 3))}"></label>` : ''}
        </div>
        <label class="feat-check feat-check--row"><input type="checkbox" data-policy-field="respectRecovery" ${policyDraft.guards?.respectRecoveryCaution !== false ? 'checked' : ''}><span><strong>Respect recovery caution</strong><small>Hold an automatic increase when existing recovery signals suggest caution. Never reduces load.</small></span></label>
        ${preset === 'autoregulated' ? `<label class="feat-check feat-check--row"><input type="checkbox" data-policy-field="advanceOnEasy" ${policyDraft.effortRule?.advanceOnEasy !== false ? 'checked' : ''}><span><strong>Advance on clearly easier effort</strong><small>When valid recorded effort is easier than the target range.</small></span></label>` : ''}
      </div>
      <div class="policy-preview" role="status">
        <span class="feat-sheet__eyebrow">Live example</span>
        <h4>${escapeHtml(preview.actionLabel)} → ${escapeHtml(preview.targetText)}</h4>
        <p>${escapeHtml(preview.policySummary)} · 4×5 at 105 kg completed, then next session.</p>
        ${preview.explanation?.length ? `<p class="feat-note">${escapeHtml(recommendationExplanationText(preview))}</p>` : ''}
      </div>
      ${options.allowDeloadRule ? `
      <div class="feat-section policy-deload">
        <div class="feat-section__head"><h3>Deload rule</h3><span class="feat-pill">${escapeHtml(deloadSummary(deloadDraft))}</span></div>
        <p class="feat-note">Planned deloads never auto-apply. They reduce the shown target and preserve history.${options.inheritedDeloadLabel ? ` ${escapeHtml(options.inheritedDeloadLabel)}` : ''}</p>
        <label class="feat-check feat-check--row"><input type="checkbox" data-deload-include ${deloadIncluded ? 'checked' : ''}><span><strong>Set a plan deload rule</strong><small>Unchecked inherits the default half-sets rule.</small></span></label>
        ${deloadIncluded ? `
        <div class="policy-grid">
          <label><span>Volume reduction</span><select data-deload-field="volumeReduce"><option value="halve"${deloadDraft?.volumeReduce === 'halve' ? ' selected' : ''}>Halve sets</option><option value="percent"${deloadDraft?.volumeReduce === 'percent' ? ' selected' : ''}>Percent reduction</option><option value="none"${deloadDraft?.volumeReduce === 'none' ? ' selected' : ''}>None</option></select></label>
          ${deloadDraft?.volumeReduce === 'percent' ? `<label><span>Volume reduction (%)</span><input type="number" min="1" max="80" step="1" data-deload-field="volumePercent" value="${escapeHtml(String(deloadDraft.volumePercent ?? 25))}"></label>` : ''}
          <label><span>Load reduction</span><select data-deload-field="loadReduce"><option value="none"${deloadDraft?.loadReduce === 'none' ? ' selected' : ''}>No load change</option><option value="percent"${deloadDraft?.loadReduce === 'percent' ? ' selected' : ''}>Percent reduction</option></select></label>
          ${deloadDraft?.loadReduce === 'percent' ? `<label><span>Load reduction (%)</span><input type="number" min="1" max="50" step="1" data-deload-field="loadPercent" value="${escapeHtml(String(deloadDraft.loadPercent ?? 10))}"></label>` : ''}
          <label><span>Effort cap RIR <small>Optional</small></span><input type="number" min="0" max="4" step="0.5" data-deload-field="effortCapRir" value="${escapeHtml(deloadDraft?.effortCapRir != null ? String(deloadDraft.effortCapRir) : '')}" placeholder="None"></label>
          <label><span>Duration (weeks)</span><input type="number" min="1" max="4" step="1" data-deload-field="durationWeeks" value="${escapeHtml(String(deloadDraft?.durationWeeks ?? 1))}"></label>
          <label><span>Cadence (weeks) <small>Optional preview</small></span><input type="number" min="2" max="12" step="1" data-deload-field="cadenceWeeks" value="${escapeHtml(deloadDraft?.cadenceWeeks != null ? String(deloadDraft.cadenceWeeks) : '')}" placeholder="Off"></label>
        </div>` : ''}
      </div>` : ''}
      ` : `<p class="feat-note">This exercise or block currently inherits its progression rule from the next level. Uncheck inherit above to override it.</p>`}
      <p class="feat-note">Suggestions never change history, training maxes or completed sessions. You can override a target for one session separately.</p>`;
  }

  function refresh() {
    if (api) api.setBody(renderBody());
  }

  let api = openFeatureSheet({
    key: 'policy-sheet',
    title: options.title || 'Progression rules',
    eyebrow: 'Progression rules',
    intro: 'Choose how the next target is calculated. Every field previews before saving.',
    bodyHTML: renderBody(),
    footerHTML: `<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="cancel-policy">Cancel</button><button type="button" class="feat-btn feat-btn--primary" data-sheet-action="save-policy">Save rule</button>`,
    onAction(sheetAction, control) {
      if (sheetAction === 'cancel-policy') {
        closeFeatureSheet('policy-sheet');
        options.onCancel?.();
        return;
      }
      if (sheetAction === 'policy-method') {
        const next = control.getAttribute('data-method') || 'double';
        // Capture any current controls before switching presets.
        try {
          const read = readControls(api.root);
          if (read) policyDraft = read;
        } catch { /* keep last valid draft while switching */ }
        setPreset(next);
        refresh();
        return;
      }
      if (sheetAction === 'save-policy') {
        try {
          const inherit = !!/** @type {HTMLInputElement|null} */ (api.root.querySelector('[data-policy-inherit]'))?.checked;
          const nextPolicy = inherit ? null : readControls(api.root);
          const nextDeload = readDeload(api.root);
          closeFeatureSheet('policy-sheet');
          options.onSave({ policy: nextPolicy, deloadRule: nextDeload });
        } catch (error) {
          feedback = error instanceof Error ? error.message : 'Could not save that rule.';
          refresh();
        }
      }
    },
    onChange(target) {
      const input = /** @type {HTMLInputElement} */ (target);
      if (target.matches?.('[data-policy-inherit]') || target.matches?.('[data-deload-include]')) {
        if (target.matches?.('[data-policy-inherit]')) included = !input.checked;
        if (target.matches?.('[data-deload-include]')) deloadIncluded = input.checked;
        feedback = '';
        refresh();
      }
      if (target.matches?.('[data-deload-field]') && api?.root) {
        try {
          const rule = readDeload(api.root);
          if (rule) deloadDraft = rule;
        } catch { /* keep rendering draft */ }
      }
    },
  });
  return api;
}

export function openDeloadRuleSheet(options = /** @type {any} */ ({})) {
  return openPolicySheet({
    ...options,
    title: options.title || 'Deload rule',
    allowDeloadRule: true,
  });
}

export { normalizeDeloadRule, effectiveDeloadRule, resolvePolicy };
