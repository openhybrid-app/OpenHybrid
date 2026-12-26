// @ts-check
// =============================================================================
// SET PLAN BUILDER SHEET (js/workout/set-plan-builder-ui.js)
//
// Studio 3.0-native authoring sheet over the accepted canonical v2 plan and M2
// immutable authoring operations. The sheet edits a local plan draft only;
// Cancel discards it with zero writes, Save returns the validated draft to the
// caller (the target sheet commits to the program on its own Save).
// =============================================================================
import { escapeHtml } from '../util.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';
import {
  SET_PLAN_TEMPLATES, applySetPlanOperation, prepareSetPlanForSave,
} from '../set-plan/set-plan-authoring.js';
import {
  formatSetTargetSummary, formatLoadSummary, CLASS_LABELS, formatRepTarget,
} from '../set-plan/set-plan-expansion.js';
import {
  findCanonicalBlockForLiftKey, validatePlanEdit,
} from '../progression/canonical-plan.js';
import { normalizeRepTarget, normalizeLoadTarget } from '../prescription/model.js';
import { effortFormValues, effortFromForm } from '../set-plan/set-plan-fields.js';

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

const CLASS_OPTIONS = Object.freeze([
  ['working', 'Working'], ['warmup', 'Warm-up'], ['top', 'Top set'], ['backoff', 'Back-off'],
  ['drop', 'Drop chain'], ['restPause', 'Rest-pause'], ['myoRep', 'Myo-reps'], ['cluster', 'Cluster'],
  ['amrap', 'AMRAP'], ['failure', 'Failure'],
]);
const SHAPE_OPTIONS = Object.freeze([['reps', 'Reps'], ['time', 'Time'], ['distance', 'Distance']]);
const LOAD_OPTIONS = Object.freeze([
  ['absolute', 'Absolute load'], ['unspecified', 'Not set'], ['trainingMaxPercent', '% of training max'],
  ['bodyweight', 'Bodyweight'], ['addedLoad', 'Added load'], ['assisted', 'Assisted'],
  ['banded', 'Banded'], ['percentOfSet', '% of another set'], ['relativeToSet', 'Relative to another set'],
  ['previous', 'Previous load'],
]);

/** Human summary of one canonical plan set. */
export function describePlanSet(set) {
  const target = formatSetTargetSummary({
    shape: set.shape,
    repsTarget: set.reps,
    durationSec: set.durationSec,
    distanceM: set.distanceM,
  });
  const load = formatLoadSummary(set.load || null);
  const rest = set.restSec != null ? `${set.restSec}s rest` : 'Rest inherits';
  const effort = set.effort ? `RIR ${set.effort.rirMin}–${set.effort.rirMax}` : '';
  const tempo = set.tempo ? `Tempo ${set.tempo}` : '';
  return {
    classLabel: CLASS_LABELS[set.class] || set.class,
    target,
    load,
    meta: [rest, effort, tempo].filter(Boolean).join(' · '),
  };
}

/** Count/summary for the target sheet's quiet “Set plan” row. */
export function planSummaryForLift(plan, dayKey, liftKey) {
  const block = findCanonicalBlockForLiftKey(plan, dayKey, liftKey);
  if (!block) return null;
  const sets = Array.isArray(block.sets) ? block.sets : [];
  const working = sets.filter((set) => set.class !== 'warmup');
  const first = working[0] || sets[0] || null;
  const structured = working.find((set) => Array.isArray(set.segments) && set.segments.length);
  const advanced = working.some((set) => set.class !== 'working') || !!structured;
  const label = advanced
    ? `${CLASS_LABELS[first?.class] || 'Working'}${working.length > 1 ? ` + ${working.length - 1} more` : ''}${structured ? ` · ${structured.segments.length} segment${structured.segments.length === 1 ? '' : 's'}` : ''}`
    : `Straight sets · ${working.length} set${working.length === 1 ? '' : 's'}`;
  return {
    ok: true,
    label,
    setCount: working.length,
    allSetCount: sets.length,
    structured: advanced,
    blockId: block.blockId,
    block,
  };
}

function inputValue(root, selector, fallback = '') {
  const el = root.querySelector(selector);
  return el && 'value' in el ? String(el.value ?? fallback) : fallback;
}

function loadForm(kind, rawValue, band, refSetId) {
  const kindValue = String(kind || 'unspecified');
  if (kindValue === 'absolute' || kindValue === 'addedLoad') {
    const valueKg = Number(rawValue);
    if (!Number.isFinite(valueKg)) return null;
    return normalizeLoadTarget({ kind: kindValue, kg: valueKg });
  }
  if (kindValue === 'trainingMaxPercent' || kindValue === 'percentOfSet') {
    const percent = Number(rawValue);
    if (!Number.isFinite(percent)) return null;
    return normalizeLoadTarget(kindValue === 'percentOfSet'
      ? { kind: kindValue, percent, refSetId: refSetId || '' }
      : { kind: kindValue, percent });
  }
  if (kindValue === 'relativeToSet') {
    const value = Number(rawValue);
    if (!Number.isFinite(value)) return null;
    return normalizeLoadTarget({ kind: kindValue, refSetId: refSetId || '', offsetKg: value });
  }
  if (kindValue === 'assisted') {
    if (band && ['L', 'M', 'H'].includes(band) && (rawValue == null || String(rawValue).trim() === '')) {
      return normalizeLoadTarget({ kind: 'assisted', band });
    }
    const assistKg = Number(rawValue);
    if (!Number.isFinite(assistKg)) return null;
    return normalizeLoadTarget({ kind: 'assisted', assistKg });
  }
  if (kindValue === 'banded') {
    return normalizeLoadTarget({ kind: 'banded', band: ['L', 'M', 'H'].includes(String(band || '')) ? band : 'M' });
  }
  if (kindValue === 'bodyweight') return { kind: 'bodyweight' };
  if (kindValue === 'previous') return { kind: 'previous', fallback: 'unspecified' };
  return { kind: 'unspecified' };
}

function loadDisplayValue(load) {
  if (!isRecord(load)) return '';
  if (load.kind === 'absolute' || load.kind === 'addedLoad') return String(load.kg ?? '');
  if (load.kind === 'trainingMaxPercent' || load.kind === 'percentOfSet') return String(load.percent ?? '');
  if (load.kind === 'relativeToSet') return String(load.offsetKg ?? '');
  if (load.kind === 'assisted' && load.assistKg != null) return String(load.assistKg);
  return '';
}

function repsText(reps) {
  if (!isRecord(reps)) return '';
  if (reps.kind === 'fixed') return String(reps.reps);
  if (reps.kind === 'range') return `${reps.min}-${reps.max}`;
  if (reps.kind === 'amrap') return `${reps.min}+`;
  if (reps.kind === 'legacy') return String(reps.text || '');
  return '';
}

/**
 * Open the Set plan builder for one day/exercise.
 * @param {{
 *   plan: any, dayKey: string, liftKey: string, exerciseId?: string, exerciseName?: string,
 *   onSave: (plan:any, info:any) => void, onCancel?: () => void,
 * }} options
 */
export function openSetPlanBuilder(options) {
  if (typeof document === 'undefined' || !options?.plan) return null;
  const dayKey = String(options.dayKey || 'mon');
  let liftKey = String(options.liftKey || '');
  let draft = clone(options.plan);
  let history = [];
  let openSetId = null;
  let feedback = '';
  let currentExerciseId = options.exerciseId || null;
  let currentExerciseName = options.exerciseName || liftKey.replace(/\s+·\s+Block\s+\d+$/i, '').trim();

  // Ensure a block exists in the draft for an exercise that was never advanced.
  if (!findCanonicalBlockForLiftKey(draft, dayKey, liftKey)) {
    const added = applySetPlanOperation(draft, {
      type: 'add-block', dayKey, templateId: 'straight',
      exerciseId: currentExerciseId || `custom:${currentExerciseName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      exerciseName: currentExerciseName || 'Exercise',
    });
    if (!added.ok) {
      feedback = added.issues?.[0]?.message || 'Could not create a set plan draft.';
    } else {
      draft = added.plan;
      history.push(clone(options.plan));
    }
  }

  const blockIdNow = () => findCanonicalBlockForLiftKey(draft, dayKey, liftKey)?.blockId || null;

  function applyOperation(operation) {
    const before = clone(draft);
    const result = applySetPlanOperation(draft, operation);
    if (!result.ok) {
      feedback = result.issues?.[0]?.message || 'That change is not valid.';
      return false;
    }
    history.push(before);
    if (history.length > 24) history.shift();
    draft = result.plan;
    feedback = '';
    return true;
  }

  function rowsHTML(block) {
    const sets = Array.isArray(block?.sets) ? block.sets : [];
    const refOptions = sets.map((set, index) => `<option value="${escapeHtml(set.setId)}">${escapeHtml(`${index + 1}. ${CLASS_LABELS[set.class] || set.class}`)}</option>`).join('');
    return sets.map((set, index) => {
      const info = describePlanSet(set);
      const open = openSetId === set.setId;
      const effort = effortFormValues(set.effort, 'rir');
      const loadKind = set.load?.kind || 'unspecified';
      const isStructured = ['drop', 'restPause', 'myoRep', 'cluster'].includes(String(set.class));
      const segments = Array.isArray(set.segments) ? set.segments : [];
      const segmentList = segments.map((segment, segIndex) => `
        <div class="set-plan-segment" data-segment-row="${escapeHtml(segment.segmentId)}">
          <span class="set-plan-segment__label">${escapeHtml(({ drop: 'Drop', miniSet: 'Mini-set', clusterPiece: 'Cluster piece' })[segment.kind] || segment.kind)} ${segIndex + 1}</span>
          <label><span>Reps</span><input type="text" inputmode="numeric" data-seg-field="reps" value="${escapeHtml(repsText(segment.reps))}" aria-label="Segment ${segIndex + 1} reps"></label>
          <label><span>Load kg <small>optional</small></span><input type="number" inputmode="decimal" min="0" step="0.5" data-seg-field="load" value="${escapeHtml(segment.load?.kg != null ? String(segment.load.kg) : '')}" placeholder="Inherit"></label>
          <label><span>Rest before</span><input type="number" inputmode="numeric" min="0" max="600" step="1" data-seg-field="rest" value="${escapeHtml(segment.restBeforeSec != null ? String(segment.restBeforeSec) : '')}"></label>
          <button type="button" class="set-plan-mini" data-sheet-action="update-segment" data-set-id="${escapeHtml(set.setId)}" data-segment-id="${escapeHtml(segment.segmentId)}">Save segment</button>
          <button type="button" class="set-plan-mini" data-sheet-action="remove-segment" data-set-id="${escapeHtml(set.setId)}" data-segment-id="${escapeHtml(segment.segmentId)}" aria-label="Remove segment ${segIndex + 1}">Remove</button>
        </div>`).join('');
      const loadValue = loadDisplayValue(set.load);
      const loadHelp = loadKind === 'trainingMaxPercent' ? 'Percent of active training max'
        : loadKind === 'percentOfSet' || loadKind === 'relativeToSet' ? 'Percent/kg relative to an earlier set'
          : loadKind === 'assisted' ? 'Assistance load, or use band below' : loadKind === 'banded' ? 'Band resistance' : '';
      const referenceSelector = (loadKind === 'percentOfSet' || loadKind === 'relativeToSet')
        ? `<label><span>Reference set</span><select data-set-field="loadRef"><option value="">Earlier set</option>${refOptions.replace(`value="${escapeHtml(set.load?.refSetId || '')}"`, `value="${escapeHtml(set.load?.refSetId || '')}" selected`)}</select></label>`
        : '';
      return `
        <article class="set-plan-row${open ? ' is-open' : ''}" data-set-id="${escapeHtml(set.setId)}" data-set-class="${escapeHtml(set.class)}">
          <div class="set-plan-row__head">
            <button type="button" class="set-plan-row__summary" data-sheet-action="toggle-set" data-set-id="${escapeHtml(set.setId)}" aria-expanded="${open}">
              <span class="set-plan-role">${escapeHtml(info.classLabel)}</span>
              <strong>${escapeHtml(info.target)}</strong>
              <small>${escapeHtml(info.load)}</small>
              <small>${escapeHtml(info.meta)}</small>
              ${set.progressionEligible === false ? '<span class="set-plan-badge">Support</span>' : ''}
            </button>
            <div class="set-plan-row__actions">
              <button type="button" data-sheet-action="move-set" data-set-id="${escapeHtml(set.setId)}" data-direction="up" aria-label="Move set ${index + 1} up" ${index === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" data-sheet-action="move-set" data-set-id="${escapeHtml(set.setId)}" data-direction="down" aria-label="Move set ${index + 1} down" ${index === sets.length - 1 ? 'disabled' : ''}>↓</button>
              <button type="button" data-sheet-action="duplicate-set" data-set-id="${escapeHtml(set.setId)}" aria-label="Duplicate set ${index + 1}">Duplicate</button>
              <button type="button" data-sheet-action="remove-set" data-set-id="${escapeHtml(set.setId)}" aria-label="Remove set ${index + 1}">Remove</button>
            </div>
          </div>
          ${open ? `
          <div class="set-plan-detail" data-set-detail data-set-id="${escapeHtml(set.setId)}">
            <div class="set-plan-detail__grid">
              <label><span>Role</span><select data-set-field="class">${CLASS_OPTIONS.map(([id, label]) => `<option value="${id}"${set.class === id ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
              <label><span>Shape</span><select data-set-field="shape">${SHAPE_OPTIONS.map(([id, label]) => `<option value="${id}"${set.shape === id ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
              ${set.shape === 'reps'
                ? `<label><span>Reps</span><input type="text" maxlength="24" inputmode="text" data-set-field="reps" value="${escapeHtml(repsText(set.reps))}" placeholder="8-12 or 5+"></label>`
                : set.shape === 'time'
                  ? `<label><span>Time (sec)</span><input type="number" min="1" max="86400" step="1" data-set-field="duration" value="${escapeHtml(String(set.durationSec ?? 30))}"></label>`
                  : `<label><span>Distance (m)</span><input type="number" min="1" max="100000" step="1" data-set-field="distance" value="${escapeHtml(String(set.distanceM ?? 20))}"></label>`}
              <label><span>Load</span><select data-set-field="loadKind">${LOAD_OPTIONS.map(([id, label]) => `<option value="${id}"${loadKind === id ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
              <label><span>Load value <small>${escapeHtml(loadHelp)}</small></span><input type="number" inputmode="decimal" step="0.5" data-set-field="loadValue" value="${escapeHtml(loadValue)}" placeholder="${loadKind === 'unspecified' || loadKind === 'bodyweight' ? 'Not set' : 'kg or %'}"></label>
              ${referenceSelector}
              <label><span>Band</span><select data-set-field="band"><option value="">None</option>${['L', 'M', 'H'].map((band) => `<option value="${band}"${set.load?.band === band || (set.class === 'assisted' && set.band === band) ? ' selected' : ''}>${({ L: 'Light', M: 'Medium', H: 'Heavy' })[band]}</option>`).join('')}</select></label>
              <label><span>Rest (sec)</span><input type="number" min="0" max="900" step="5" data-set-field="restSec" value="${escapeHtml(set.restSec != null ? String(set.restSec) : '')}" placeholder="Inherit"></label>
              <label><span>Tempo</span><input type="text" maxlength="5" data-set-field="tempo" value="${escapeHtml(set.tempo || '')}" placeholder="3-1-2"></label>
              <label><span>RIR min</span><input type="number" min="0" max="4" step="0.5" data-set-field="effortMin" value="${escapeHtml(effort.effortMin)}" placeholder="Optional"></label>
              <label><span>RIR max</span><input type="number" min="0" max="4" step="0.5" data-set-field="effortMax" value="${escapeHtml(effort.effortMax)}" placeholder="Optional"></label>
              <label><span>Eligibility</span><select data-set-field="eligibility"><option value="">Class default</option><option value="eligible"${set.progressionEligible === true ? ' selected' : ''}>Anchor</option><option value="support"${set.progressionEligible === false && set.progressionRole === 'support' ? ' selected' : ''}>Support only</option><option value="notEligible"${set.progressionEligible === false && set.progressionRole === 'notEligible' ? ' selected' : ''}>Not used</option></select></label>
            </div>
            <label class="set-plan-detail__note"><span>Set note</span><input type="text" maxlength="140" data-set-field="note" value="${escapeHtml(set.note || '')}" placeholder="Optional cue"></label>
            <div class="set-plan-detail__actions">
              <button type="button" class="set-plan-apply" data-sheet-action="update-set" data-set-id="${escapeHtml(set.setId)}">Apply set changes</button>
            </div>
            ${isStructured ? `
            <div class="set-plan-segments">
              <div class="set-plan-segments__head"><strong>Segments</strong><small>Counts as one working set-equivalent; each completed segment logs volume once.</small></div>
              ${segmentList || '<p class="set-plan-note">No segments yet.</p>'}
              <button type="button" class="set-plan-mini" data-sheet-action="add-segment" data-set-id="${escapeHtml(set.setId)}">+ Add segment</button>
            </div>` : ''}
          </div>` : ''}
        </article>`;
    }).join('');
  }

  function renderBody() {
    const block = findCanonicalBlockForLiftKey(draft, dayKey, liftKey);
    if (!block) return `<p class="set-plan-note">${escapeHtml(feedback || 'No set plan available.')}</p>`;
    const validation = validatePlanEdit(draft);
    const issues = validation.issues || [];
    const working = block.sets.filter((set) => set.class !== 'warmup').length;
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      <p class="set-plan-copy">Set structure is what you perform. Progression method is how the next target is chosen — they are independent. Choose a structure, then edit any set.</p>
      <div class="set-plan-templates" role="group" aria-label="Set plan templates">
        ${SET_PLAN_TEMPLATES.filter((template) => template.id !== 'warmup-straight').map((template) => `<button type="button" class="feat-chip${template.id === 'straight' && working && block.sets.every((set) => set.class === 'working' && !set.segments?.length) ? ' is-active' : ''}" data-sheet-action="template" data-template="${escapeHtml(template.id)}" title="${escapeHtml(template.summary)}">${escapeHtml(template.label)}</button>`).join('')}
      </div>
      <div class="set-plan-list">${rowsHTML(block)}</div>
      <div class="set-plan-add-row">
        <button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="add-set">+ Add set</button>
        <button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="undo" ${history.length ? '' : 'disabled'}>Undo edit</button>
      </div>
      ${issues.length ? `<div class="set-plan-issues" role="alert"><strong>${issues.length} issue${issues.length === 1 ? '' : 's'}</strong><ul>${issues.map((issue) => `<li>${escapeHtml(issue.message || 'Invalid set plan')}</li>`).join('')}</ul></div>` : ''}
      <p class="set-plan-note">Counts as one working set-equivalent for structured rows; segments log their own volume once. Back-off loads recalculate from the next top-set target after rounding.</p>`;
  }

  const footerHTML = `<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="cancel-set-plan">Cancel</button><button type="button" class="feat-btn feat-btn--primary" data-sheet-action="save-set-plan">Save set plan</button>`;
  let api = null;
  const repaint = () => {
    if (!api) return;
    api.setBody(renderBody());
  };

  function readSetPatch(root, setId) {
    const detail = root.querySelector(`[data-set-detail][data-set-id="${setId}"]`);
    if (!detail) return null;
    const value = (field) => {
      const el = detail.querySelector(`[data-set-field="${field}"]`);
      return el ? String(el.value ?? '') : '';
    };
    const cls = value('class') || 'working';
    const shape = value('shape') || 'reps';
    /** @type {any} */
    const patch = { class: cls, shape };
    if (shape === 'reps') {
      const text = value('reps').trim();
      /** @type {any} */
      let parsed = null;
      if (/^\d+$/.test(text)) parsed = { kind: 'fixed', reps: Number(text) };
      else if (/^\d+\s*[-–]\s*\d+$/.test(text)) {
        const [min, max] = text.split(/[-–]/).map(Number);
        parsed = normalizeRepTarget({ kind: 'range', min, max }) || null;
      } else if (/^\d+\+$/.test(text)) parsed = { kind: 'amrap', min: Number(text.slice(0, -1)), cap: null };
      else if (text) parsed = { kind: 'legacy', text };
      if (parsed) patch.reps = parsed;
      patch.durationSec = null;
      patch.distanceM = null;
    } else if (shape === 'time') {
      const sec = Number(value('duration'));
      patch.durationSec = Number.isFinite(sec) && sec > 0 ? Math.round(sec) : 30;
      patch.reps = null;
      patch.distanceM = null;
    } else {
      const dist = Number(value('distance'));
      patch.distanceM = Number.isFinite(dist) && dist > 0 ? dist : 20;
      patch.reps = null;
      patch.durationSec = null;
    }
    const loadKind = value('loadKind') || 'unspecified';
    const load = loadForm(loadKind, value('loadValue'), value('band'), value('loadRef'));
    if (!load) throw new Error('Enter a valid load value for the selected load type.');
    patch.load = load;
    const restRaw = value('restSec').trim();
    patch.restSec = restRaw === '' ? null : Number(restRaw);
    if (!Number.isFinite(patch.restSec) && patch.restSec !== null) throw new Error('Rest must be 0–900 seconds or blank.');
    const tempoRaw = value('tempo').trim();
    patch.tempo = tempoRaw === '' ? null : tempoRaw;
    const effort = effortFromForm({ effortMode: 'rir', effortMin: value('effortMin'), effortMax: value('effortMax') }, 'effort');
    if (!effort.ok) throw new Error(effort.issues?.[0]?.message || 'Enter a valid effort range.');
    patch.effort = effort.target;
    const eligibility = value('eligibility');
    if (eligibility === 'eligible') { patch.progressionEligible = true; patch.progressionRole = 'anchor'; }
    else if (eligibility === 'support') { patch.progressionEligible = false; patch.progressionRole = 'support'; }
    else if (eligibility === 'notEligible') { patch.progressionEligible = false; patch.progressionRole = 'notEligible'; }
    else { delete patch.progressionEligible; delete patch.progressionRole; }
    const note = value('note').trim();
    patch.note = note || null;
    return patch;
  }

  api = openFeatureSheet({
    key: 'set-plan-builder',
    title: `Set plan · ${currentExerciseName || 'Exercise'}`,
    eyebrow: 'Set plan',
    intro: 'Edit structure without touching history. Save returns this plan to the exercise target sheet.',
    bodyHTML: renderBody(),
    footerHTML,
    onAction(sheetAction, control) {
      const setId = control.getAttribute('data-set-id') || '';
      const segmentId = control.getAttribute('data-segment-id') || '';
      const blockId = blockIdNow();
      if (!blockId) return;
      if (sheetAction === 'cancel-set-plan') {
        closeFeatureSheet('set-plan-builder');
        options.onCancel?.();
        return;
      }
      if (sheetAction === 'undo') {
        if (!history.length) return;
        draft = history.pop();
        openSetId = null;
        repaint();
        return;
      }
      if (sheetAction === 'template') {
        const templateId = control.getAttribute('data-template') || 'straight';
        if (applyOperation({ type: 'replace-block-template', dayKey, blockId, templateId })) {
          openSetId = null;
          repaint();
        }
        return;
      }
      if (sheetAction === 'toggle-set') {
        openSetId = openSetId === setId ? null : setId;
        repaint();
        return;
      }
      if (sheetAction === 'add-set') {
        if (applyOperation({ type: 'add-set', dayKey, blockId, templateId: 'working' })) repaint();
        return;
      }
      if (sheetAction === 'duplicate-set') {
        if (applyOperation({ type: 'duplicate-set', dayKey, blockId, setId })) repaint();
        return;
      }
      if (sheetAction === 'remove-set') {
        const result = applySetPlanOperation(draft, { type: 'remove-set', dayKey, blockId, setId });
        if (result.ok && result.plan) {
          const before = clone(draft);
          draft = result.plan;
          history.push(before);
          if (openSetId === setId) openSetId = null;
          feedback = result.draftInvalid ? (result.issues?.[0]?.message || 'Add at least one set before saving.') : '';
          repaint();
        } else {
          feedback = result.issues?.[0]?.message || 'Could not remove that set.';
          repaint();
        }
        return;
      }
      if (sheetAction === 'move-set') {
        if (applyOperation({ type: 'move-set', dayKey, blockId, setId, direction: control.getAttribute('data-direction') || 'down' })) repaint();
        return;
      }
      if (sheetAction === 'update-set') {
        try {
          const patch = readSetPatch(api.root, setId);
          if (applyOperation({ type: 'update-set', dayKey, blockId, setId, patch })) repaint();
        } catch (error) {
          feedback = error instanceof Error ? error.message : 'Could not update that set.';
          repaint();
        }
        return;
      }
      if (sheetAction === 'add-segment') {
        if (applyOperation({ type: 'add-segment', dayKey, blockId, setId })) repaint();
        return;
      }
      if (sheetAction === 'remove-segment') {
        if (applyOperation({ type: 'remove-segment', dayKey, blockId, setId, segmentId })) repaint();
        return;
      }
      if (sheetAction === 'update-segment') {
        const row = api.root.querySelector(`[data-segment-row="${segmentId}"]`);
        if (!row) return;
        const segReps = String(row.querySelector('[data-seg-field="reps"]')?.value || '').trim();
        const segLoad = String(row.querySelector('[data-seg-field="load"]')?.value || '').trim();
        const segRest = String(row.querySelector('[data-seg-field="rest"]')?.value || '').trim();
        /** @type {any} */
        const patch = {};
        if (/^\d+$/.test(segReps)) patch.reps = { kind: 'fixed', reps: Number(segReps) };
        else if (/^\d+\+$/.test(segReps)) patch.reps = { kind: 'amrap', min: Number(segReps.slice(0, -1)), cap: null };
        else if (/^\d+\s*[-–]\s*\d+$/.test(segReps)) {
          const [min, max] = segReps.split(/[-–]/).map(Number);
          patch.reps = normalizeRepTarget({ kind: 'range', min, max }) || { kind: 'fixed', reps: 5 };
        }
        if (segLoad !== '') {
          const valueKg = Number(segLoad);
          if (!Number.isFinite(valueKg) || valueKg < 0) { feedback = 'Segment load must be a positive load value or blank to inherit.'; repaint(); return; }
          patch.load = { kind: 'absolute', kg: valueKg };
        } else patch.load = null;
        if (segRest !== '') {
          const rest = Number(segRest);
          if (!Number.isFinite(rest) || rest < 0 || rest > 600) { feedback = 'Segment rest must be 0–600 seconds.'; repaint(); return; }
          patch.restBeforeSec = Math.round(rest);
        } else patch.restBeforeSec = null;
        if (applyOperation({ type: 'update-segment', dayKey, blockId, setId, segmentId, patch })) repaint();
        return;
      }
      if (sheetAction === 'save-set-plan') {
        const validation = validatePlanEdit(draft);
        if (!validation.ok) {
          feedback = validation.issues?.[0]?.message || 'Fix the set plan before saving.';
          repaint();
          return;
        }
        const prepared = prepareSetPlanForSave(draft);
        if (!prepared.ok) {
          feedback = prepared.issues?.[0]?.message || 'Fix the set plan before saving.';
          repaint();
          return;
        }
        closeFeatureSheet('set-plan-builder');
        options.onSave(prepared.plan, { blockId, liftKey, exerciseId: currentExerciseId, exerciseName: currentExerciseName });
      }
    },
  });
  return api;
}
