// @ts-check
// =============================================================================
// TRAINING MAX MANAGER SHEET (js/progression/training-max-ui.js)
//
// Studio 3.0 sheet over immutable dated training-max records. Records are
// append-only: editing appends a superseding record with the same exact scope.
// Cancel writes nothing. Percentages without a matching TM stay needs-input.
// =============================================================================
import { escapeHtml } from '../util.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';
import { displayWeightString, toCanonicalWeight } from '../metrics/weight-unit.js';
import { localDayKey } from '../dates.js';
import {
  listTrainingMaxes, addTrainingMax, supersedeTrainingMax, trainingMaxUsage,
  activeTrainingMax, TRAINING_MAX_BOUNDS, isValidLocalDate,
} from './training-max-store.js';
import { activeEquipmentProfileReadOnly } from './equipment-context.js';
import { canonicalExerciseId, resolveExercise } from '../exercises/catalog.js';

const SOURCE_LABELS = Object.freeze({
  manual: 'Manual', tested: 'Tested', estimated: 'Estimated',
  programIncrement: 'Program increment', import: 'Imported',
});
const SOURCES = Object.keys(SOURCE_LABELS);

function exerciseIdForName(name) {
  const text = String(name || '').trim();
  if (!text) return 'custom_exercise';
  return canonicalExerciseId(text) || `cx_${text.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 60)}`;
}

function displayNameForId(exerciseId, fallbackName = '') {
  if (fallbackName && exerciseIdForName(fallbackName) === exerciseId) return fallbackName;
  const found = resolveExercise(exerciseId);
  if (found?.name) return found.name;
  if (String(exerciseId).startsWith('cx_')) return String(exerciseId).slice(3).replace(/_/g, ' ');
  return String(exerciseId || 'Exercise').replace(/_/g, ' ');
}

function setupOptions(state, exerciseName) {
  if (!state || !exerciseName) return [];
  const settings = state.settings || {};
  const prefsKey = Object.keys(settings.exercisePrefs || {}).find((key) => key.toLowerCase() === exerciseName.toLowerCase());
  const prefs = prefsKey ? settings.exercisePrefs[prefsKey] : null;
  const setups = Array.isArray(prefs?.setups) ? prefs.setups.filter((setup) => setup && setup.archived !== true) : [];
  return setups.map((setup) => ({ id: setup.id, name: setup.name || setup.id }));
}

/**
 * Open the training-max manager. `options.state` is the live state object;
 * `options.onSaved` persists after an explicit add/edit.
 * @param {{
 *   state: any, exerciseId?: string|null, exerciseName?: string|null,
 *   programId?: string|null, onSaved?: (record:any)=>void, onClose?: ()=>void,
 * }} options
 */
export function openTrainingMaxManager(options) {
  if (typeof document === 'undefined' || !options?.state) return null;
  const state = options.state;
  const unit = state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const unitLabel = unit === 'lbs' ? 'lb' : 'kg';
  const activeProfile = activeEquipmentProfileReadOnly(state);
  let feedback = '';
  let mode = 'list';
  let editTarget = null;
  let draft = {
    exerciseName: options.exerciseName || '',
    valueDisplay: '',
    effectiveDate: localDayKey(new Date()),
    source: 'manual',
    note: '',
    setupId: '',
    environmentProfileId: activeProfile?.id || '',
    programScope: false,
  };

  function records() {
    return listTrainingMaxes(state).slice().sort((a, b) =>
      String(b.effectiveDate).localeCompare(String(a.effectiveDate))
      || String(b.createdAt).localeCompare(String(a.createdAt))
      || String(b.trainingMaxId).localeCompare(String(a.trainingMaxId)));
  }

  function usageFor(exerciseId) {
    const map = trainingMaxUsage(state);
    return map.get(exerciseId) || [];
  }

  function renderList() {
    const all = records();
    const usage = trainingMaxUsage(state);
    const groups = new Map();
    for (const record of all) {
      if (!groups.has(record.exerciseId)) groups.set(record.exerciseId, []);
      groups.get(record.exerciseId).push(record);
    }
    if (!all.length) {
      return `
        ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
        <div class="feat-section">
          <p class="set-plan-copy">No training maxes yet. A training max is a dated working reference — not a tested 1RM or an automatic progression.</p>
          <p class="feat-note">Add one when a percentage prescription needs it. A missing TM stays unresolved instead of guessing a load.</p>
          <button type="button" class="feat-btn feat-btn--primary" data-sheet-action="tm-add">Add training max</button>
        </div>`;
    }
    const rows = [...groups.entries()].map(([exerciseId, list]) => {
      const latest = list[0];
      const exerciseName = displayNameForId(exerciseId, options.exerciseName && exerciseIdForName(options.exerciseName) === exerciseId ? options.exerciseName : '');
      const deps = usage.get(exerciseId) || [];
      const current = displayWeightString(latest.valueKg, unit);
      const history = list.slice(1).map((record) => `<li><span>${escapeHtml(displayWeightString(record.valueKg, unit))} ${unitLabel}</span> · effective ${escapeHtml(record.effectiveDate)} · ${escapeHtml(SOURCE_LABELS[record.source] || record.source)}${record.note ? ` · ${escapeHtml(record.note)}` : ''}${record.supersedes ? ' · supersedes earlier' : ''}</li>`).join('');
      return `<article class="tm-row" data-tm-exercise="${escapeHtml(exerciseId)}">
        <div class="tm-row__head">
          <div>
            <strong>${escapeHtml(exerciseName)}</strong>
            <small>${escapeHtml(current)} ${unitLabel} · effective ${escapeHtml(latest.effectiveDate)} · ${escapeHtml(SOURCE_LABELS[latest.source] || latest.source)}${latest.setupId ? ` · setup ${escapeHtml(latest.setupId)}` : ''}${latest.equipmentProfileId ? ` · ${escapeHtml(latest.equipmentProfileId === activeProfile?.id ? activeProfile?.name || 'this gym' : 'specific gym')}` : ''}</small>
          </div>
          <button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="tm-edit" data-exercise-id="${escapeHtml(exerciseId)}">Edit</button>
        </div>
        ${deps.length ? `<p class="tm-usage">Used by ${escapeHtml(deps.slice(0, 3).map((dep) => `${dep.programName} · ${dep.exerciseName} (${dep.day})`).join('; '))}${deps.length > 3 ? ` +${deps.length - 3} more` : ''}. Existing frozen sessions keep their captured target.</p>` : '<p class="tm-usage">Not referenced by a percentage prescription yet.</p>'}
        ${history ? `<details class="tm-history"><summary>History · ${list.length} record${list.length === 1 ? '' : 's'}</summary><ul>${history}</ul></details>` : ''}
      </article>`;
    }).join('');
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      <p class="set-plan-copy">${all.length} of ${TRAINING_MAX_BOUNDS.maxRecords} records stored on this device. Editing creates a new dated record; history is never rewritten.</p>
      <button type="button" class="feat-btn feat-btn--primary" data-sheet-action="tm-add">Add training max</button>
      <div class="tm-list">${rows}</div>
      <p class="feat-note">Training maxes are personal data: backups include them, shared plan/routine JSON never does. Changing a TM does not rewrite completed sessions or frozen snapshots.</p>`;
  }

  function renderForm() {
    const exerciseOptions = [...new Set([
      options.exerciseName, draft.exerciseName,
      ...records().map((record) => record.exerciseId),
    ].filter(Boolean))];
    const setups = setupOptions(state, draft.exerciseName);
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      <div class="feat-section">
        <h3>${editTarget ? 'Update training max' : 'Add training max'}</h3>
        <div class="policy-grid">
          <label><span>Exercise</span><input type="text" maxlength="80" data-tm-field="exerciseName" value="${escapeHtml(draft.exerciseName)}" placeholder="Exercise name" ${editTarget ? 'readonly' : 'list="tmExerciseOptions"'}></label>
          ${editTarget ? '' : `<datalist id="tmExerciseOptions">${exerciseOptions.map((name) => `<option value="${escapeHtml(name)}"></option>`).join('')}</datalist>`}
          <label><span>Value (${unitLabel})</span><input type="number" min="0.25" max="${unit === 'lbs' ? 3307 : 1500}" step="0.5" inputmode="decimal" data-tm-field="value" value="${escapeHtml(draft.valueDisplay)}" placeholder="e.g. ${unit === 'lbs' ? '265' : '120'}"></label>
          <label><span>Effective date</span><input type="date" data-tm-field="effectiveDate" value="${escapeHtml(draft.effectiveDate)}"></label>
          <label><span>Source</span><select data-tm-field="source">${SOURCES.map((source) => `<option value="${source}"${draft.source === source ? ' selected' : ''}>${escapeHtml(SOURCE_LABELS[source])}</option>`).join('')}</select></label>
          <label><span>Setup</span><select data-tm-field="setupId"><option value="">Any / no setup</option>${setups.map((setup) => `<option value="${escapeHtml(setup.id)}"${draft.setupId === setup.id ? ' selected' : ''}>${escapeHtml(setup.name)}</option>`).join('')}</select></label>
          <label><span>Environment</span><select data-tm-field="environmentProfileId"><option value="">Any environment</option>${activeProfile ? `<option value="${escapeHtml(activeProfile.id)}"${draft.environmentProfileId === activeProfile.id ? ' selected' : ''}>${escapeHtml(activeProfile.name || 'This gym')} (current)</option>` : ''}</select></label>
        </div>
        <label class="feat-check feat-check--row"><input type="checkbox" data-tm-field="programScope" ${draft.programScope ? 'checked' : ''}><span><strong>This program only</strong><small>Leave off to apply across plans. Program-scoped records win when active.</small></span></label>
        <label class="set-plan-detail__note"><span>Note <small>Optional</small></span><input type="text" maxlength="140" data-tm-field="note" value="${escapeHtml(draft.note)}" placeholder="e.g. off a 5-rep set"></label>
        ${editTarget ? `<p class="feat-note">Saving appends a new record effective ${escapeHtml(draft.effectiveDate)} and supersedes ${escapeHtml(editTarget.trainingMaxId)}. Older sessions keep their frozen target.</p>` : ''}
      </div>`;
  }

  function renderBody() {
    return mode === 'form' ? renderForm() : renderList();
  }

  function readForm(root) {
    const val = (field) => String(root.querySelector(`[data-tm-field="${field}"]`)?.value ?? '').trim();
    const exerciseName = editTarget
      ? (editTarget.exerciseId || '').replace(/_/g, ' ')
      : val('exerciseName');
    if (!exerciseName) throw new Error('Choose an exercise first.');
    const display = Number(val('value').replace(',', '.'));
    if (!Number.isFinite(display) || display <= 0) throw new Error(`Enter a positive training max in ${unitLabel}.`);
    const kg = unit === 'lbs' ? toCanonicalWeight(display, 'lbs') : display;
    if (!Number.isFinite(kg) || kg <= 0 || kg > 1500) throw new Error('Training max is outside the supported range (up to 1500 kg / 3307 lb).');
    const effectiveDate = val('effectiveDate');
    if (!isValidLocalDate(effectiveDate)) throw new Error('Choose a valid effective date.');
    const source = SOURCES.includes(val('source')) ? val('source') : 'manual';
    const note = val('note').slice(0, 140);
    const setupId = editTarget ? editTarget.setupId : (val('setupId') || null);
    const environmentProfileId = editTarget ? editTarget.equipmentProfileId : (val('environmentProfileId') || null);
    const programId = editTarget ? editTarget.programId : (root.querySelector('[data-tm-field="programScope"]')?.checked ? (options.programId || state.activeProgramId || null) : null);
    return {
      exerciseName,
      exerciseId: editTarget ? editTarget.exerciseId : (options.exerciseId && exerciseName.toLowerCase() === String(options.exerciseName || '').toLowerCase() ? options.exerciseId : exerciseIdForName(exerciseName)),
      valueKg: Math.round(kg * 100) / 100,
      effectiveDate,
      source,
      note,
      setupId,
      equipmentProfileId: environmentProfileId,
      programId,
    };
  }

  let api = openFeatureSheet({
    key: 'training-max-manager',
    title: 'Training maxes',
    eyebrow: 'Training max',
    onClose: () => options.onClose?.(),
    intro: 'Dated working references for percentage loads. Never guessed from e1RM or history.',
    bodyHTML: renderBody(),
    footerHTML: '',
    onAction(sheetAction, control) {
      if (sheetAction === 'close') { closeFeatureSheet('training-max-manager'); return; }
      if (sheetAction === 'tm-add') {
        mode = 'form'; editTarget = null; feedback = '';
        draft = {
          exerciseName: options.exerciseName || '', valueDisplay: '', effectiveDate: localDayKey(new Date()),
          source: 'manual', note: '', setupId: '', environmentProfileId: activeProfile?.id || '', programScope: false,
        };
        api.setTitle('Add training max', 'Create a dated record for one exercise scope.');
        api.setFooter(`<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="tm-cancel">Cancel</button><button type="button" class="feat-btn feat-btn--primary" data-sheet-action="tm-save">Save training max</button>`);
        api.setBody(renderBody());
        return;
      }
      if (sheetAction === 'tm-edit') {
        const exerciseId = control.getAttribute('data-exercise-id') || '';
        const latest = records().find((record) => record.exerciseId === exerciseId);
        if (!latest) return;
        editTarget = { ...latest, exerciseId };
        draft = {
          exerciseName: displayNameForId(exerciseId),
          valueDisplay: String(displayWeightString(latest.valueKg, unit) ?? ''),
          effectiveDate: localDayKey(new Date()) >= latest.effectiveDate ? localDayKey(new Date()) : latest.effectiveDate,
          source: latest.source, note: latest.note || '', setupId: latest.setupId || '',
          environmentProfileId: latest.equipmentProfileId || '', programScope: latest.programId != null,
        };
        mode = 'form'; feedback = '';
        api.setTitle('Update training max', 'Append a superseding record. History and frozen sessions stay intact.');
        api.setFooter(`<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="tm-cancel">Cancel</button><button type="button" class="feat-btn feat-btn--primary" data-sheet-action="tm-save">Save new record</button>`);
        api.setBody(renderBody());
        return;
      }
      if (sheetAction === 'tm-cancel') {
        mode = 'list'; editTarget = null; feedback = '';
        api.setTitle('Training maxes', 'Dated working references for percentage loads. Never guessed from e1RM or history.');
        api.setFooter('');
        api.setBody(renderBody());
        return;
      }
      if (sheetAction === 'tm-save') {
        try {
          const form = readForm(api.root);
          const result = editTarget
            ? supersedeTrainingMax(state, editTarget.trainingMaxId, {
              valueKg: form.valueKg,
              effectiveDate: form.effectiveDate,
              source: form.source,
              note: form.note || undefined,
              createdAt: new Date().toISOString(),
            })
            : addTrainingMax(state, {
              exerciseId: form.exerciseId,
              setupId: form.setupId,
              equipmentProfileId: form.equipmentProfileId,
              programId: form.programId,
              valueKg: form.valueKg,
              effectiveDate: form.effectiveDate,
              source: form.source,
              note: form.note || undefined,
              createdAt: new Date().toISOString(),
            });
          if (!result.ok) {
            feedback = result.reason === 'missing-superseded-record' ? 'The earlier record no longer exists. Reopen the manager.'
              : result.reason === 'superseded-scope-mismatch' ? 'The new record must keep the same exercise, setup and environment scope.'
                : result.reason === 'training-max-limit' || result.reason === 'exercise-training-max-limit' ? 'Training max record limit reached.'
                  : 'Could not save that training max record.';
            api.setBody(renderBody());
            return;
          }
          options.onSaved?.(result.record);
          mode = 'list'; editTarget = null; feedback = `Saved ${displayWeightString(result.record.valueKg, unit)} ${unitLabel} effective ${result.record.effectiveDate}.`;
          api.setTitle('Training maxes', 'Dated working references for percentage loads. Never guessed from e1RM or history.');
          api.setFooter('');
          api.setBody(renderBody());
        } catch (error) {
          feedback = error instanceof Error ? error.message : 'Could not save that training max.';
          api.setBody(renderBody());
        }
      }
    },
    onChange(target) {
      const field = target.getAttribute?.('data-tm-field');
      if (field === 'exerciseName') {
        draft.exerciseName = target.value;
        draft.setupId = '';
        // Re-render set-up options only when the exercise changes.
        if (mode === 'form') api.setBody(renderBody());
      }
    },
  });
  return api;
}

export { activeTrainingMax };
