// =============================================================================
// QUICK WORKOUT BUILDER SHEET (js/workout/quick-builder-sheet.js)
//
// Optional local builder for unplanned sessions. Preview/edit/regenerate in
// memory only; Start creates one one-off session, Save stores one routine.
// Never creates duplicate workouts on preview/regenerate; no network or AI.
// =============================================================================
import { appState, saveStateToLocalStorage, showToast, getProgramById } from '../state.js';
import { escapeHtml } from '../util.js';
import {
  QUICK_FOCUSES, QUICK_INTENSITIES, QUICK_PREFERRED_TYPES, buildQuickWorkoutDraft,
  regenerateQuickDraft, replaceQuickDraftExercise, updateQuickDraftExercise,
  startQuickDraftSession, saveQuickDraftAsRoutine, QUICK_MIN_MINUTES, QUICK_MAX_MINUTES,
} from './quick-builder.js';
import { buildSubstitutionRecommendations } from './substitution-engine.js';
import { markSessionInProgress, SESSION_STATUS } from './session-status.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';
import { showUndo } from '../ui/undo-bar.js';

function refreshViews() {
  try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch { /* ignore */ }
  try { document.dispatchEvent(new Event('app:storage-loaded')); } catch { /* ignore */ }
}

function formatRest(seconds) {
  const n = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

/**
 * @param {{ onStarted?: () => any }} [options]
 */
export function openQuickBuilderSheet(options = {}) {
  const state = appState;
  if (!state) return false;
  const program = getProgramById(state.activeProgramId);
  let inputs = {
    availableMinutes: 30,
    focus: 'full-body',
    intensity: 'moderate',
    preferredType: 'any',
    exclusions: '',
    variant: 0,
    lockedLifts: [],
  };
  let draft = buildQuickWorkoutDraft({ state, program, ...inputs });
  let feedback = '';

  const renderBody = () => {
    const focusOptions = QUICK_FOCUSES.map((entry) => `<option value="${entry.id}"${inputs.focus === entry.id ? ' selected' : ''}>${escapeHtml(entry.label)}</option>`).join('');
    const intensityOptions = QUICK_INTENSITIES.map((entry) => `<option value="${entry}"${inputs.intensity === entry ? ' selected' : ''}>${escapeHtml(entry.charAt(0).toUpperCase() + entry.slice(1))}</option>`).join('');
    const typeOptions = QUICK_PREFERRED_TYPES.map((entry) => `<option value="${entry.id}"${inputs.preferredType === entry.id ? ' selected' : ''}>${escapeHtml(entry.label)}</option>`).join('');
    const exercises = draft.exercises.map((exercise, index) => {
      const recs = buildSubstitutionRecommendations({ state, sourceName: exercise.name, limit: 3, program })
        .filter((rec) => !draft.exercises.some((entry) => entry.name === rec.name));
      return `<li class="feat-builder-row" data-qb-row="${index}">
        <div class="feat-builder-row__head">
          <label class="feat-check"><input type="checkbox" data-qb-lock="${index}" ${exercise.locked ? 'checked' : ''} aria-label="Pin ${escapeHtml(exercise.name)}"><span><strong>${escapeHtml(exercise.name)}</strong></span></label>
          <span class="feat-tag">${exercise.compound ? 'Compound' : 'Accessory'}</span>
        </div>
        <p class="feat-note">${escapeHtml(exercise.reason || '')}</p>
        <div class="feat-inline-row feat-inline-row--compact">
          <label class="feat-field"><span>Sets</span><input class="feat-input" type="number" min="1" max="8" inputmode="numeric" data-qb-field="sets" data-qb-index="${index}" value="${exercise.sets}" aria-label="Sets for ${escapeHtml(exercise.name)}"></label>
          <label class="feat-field"><span>Reps</span><input class="feat-input" type="text" maxlength="12" data-qb-field="reps" data-qb-index="${index}" value="${escapeHtml(exercise.reps)}" aria-label="Reps for ${escapeHtml(exercise.name)}"></label>
          <label class="feat-field"><span>Rest s</span><input class="feat-input" type="number" min="0" max="600" step="5" inputmode="numeric" data-qb-field="restSec" data-qb-index="${index}" value="${exercise.restSec}" aria-label="Rest seconds for ${escapeHtml(exercise.name)}"></label>
        </div>
        ${recs.length ? `<div class="feat-chip-row feat-chip-row--small" role="group" aria-label="Replace ${escapeHtml(exercise.name)}">
          ${recs.map((rec) => `<button type="button" class="feat-chip feat-chip--tiny" data-sheet-action="replace" data-index="${index}" data-name="${escapeHtml(rec.name)}" title="${escapeHtml(rec.differences.join(' · '))}">↔ ${escapeHtml(rec.name)}</button>`).join('')}
        </div>` : ''}
      </li>`;
    }).join('');
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      <div class="feat-section">
        <div class="feat-section__head"><h3>Build today's session</h3><span class="feat-pill">Offline · local</span></div>
        <div class="feat-inline-row">
          <label class="feat-field"><span>Available minutes (${QUICK_MIN_MINUTES}–${QUICK_MAX_MINUTES})</span><input id="qbMinutes" class="feat-input" type="number" min="${QUICK_MIN_MINUTES}" max="${QUICK_MAX_MINUTES}" inputmode="numeric" value="${inputs.availableMinutes}" aria-label="Available minutes"></label>
          <label class="feat-field"><span>Focus</span><select id="qbFocus" class="feat-input" aria-label="Training focus">${focusOptions}</select></label>
        </div>
        <div class="feat-inline-row">
          <label class="feat-field"><span>Intensity</span><select id="qbIntensity" class="feat-input" aria-label="Intensity preference">${intensityOptions}</select></label>
          <label class="feat-field"><span>Preferred type</span><select id="qbType" class="feat-input" aria-label="Preferred exercise type">${typeOptions}</select></label>
        </div>
        <label class="feat-field"><span>Exclusions (comma separated names or muscles)</span><input id="qbExclusions" class="feat-input" type="text" maxlength="160" value="${escapeHtml(inputs.exclusions || '')}" placeholder="e.g. burpees, overhead, jump" aria-label="Exclusions"></label>
        <p class="feat-note">Uses your active equipment profile. Recent training, upcoming programme sessions and favourites are considered; editing never logs a workout.</p>
        <div class="feat-actions-row">
          <button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="generate">Generate preview</button>
          <button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="regenerate">Regenerate</button>
        </div>
      </div>
      <div class="feat-section">
        <div class="feat-section__head"><h3>${escapeHtml(draft.title || 'Preview')}</h3><span class="feat-pill">~${draft.estimatedMinutes} min · ${draft.exercises.length} exercise${draft.exercises.length === 1 ? '' : 's'}</span></div>
        ${draft.exercises.length
          ? `<ul class="feat-builder-list">${exercises}</ul>`
          : `<div class="feat-warning" role="note"><p>${escapeHtml(draft.warnings[0] || 'No exercises match those filters.')}</p></div>`}
        ${draft.warnings.length && draft.exercises.length ? `<div class="feat-warning" role="note">${draft.warnings.map((w) => `<p>${escapeHtml(w)}</p>`).join('')}</div>` : ''}
        ${draft.considerations.length ? `<ul class="feat-bullets">${draft.considerations.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}
        <p class="feat-note">This is a draft preview. Nothing is saved or added to history until you start or save it.</p>
      </div>`;
  };

  const readInputs = () => {
    const root = api.root;
    const minutes = Math.max(QUICK_MIN_MINUTES, Math.min(QUICK_MAX_MINUTES, Math.round(Number(root.querySelector('#qbMinutes')?.value) || inputs.availableMinutes)));
    inputs = {
      ...inputs,
      availableMinutes: minutes,
      focus: /** @type {any} */ (root.querySelector('#qbFocus'))?.value || inputs.focus,
      intensity: /** @type {any} */ (root.querySelector('#qbIntensity'))?.value || inputs.intensity,
      preferredType: /** @type {any} */ (root.querySelector('#qbType'))?.value || inputs.preferredType,
      exclusions: /** @type {any} */ (root.querySelector('#qbExclusions'))?.value || '',
      lockedLifts: draft.exercises.filter((exercise) => exercise.locked).map((exercise) => exercise.name),
    };
    return inputs;
  };
  const generate = (regenerate = false) => {
    readInputs();
    draft = regenerate
      ? regenerateQuickDraft(draft, { state, program, ...inputs })
      : buildQuickWorkoutDraft({ state, program, ...inputs });
    feedback = regenerate ? 'Regenerated a new deterministic draft. Nothing was logged.' : 'Preview updated. Nothing was logged.';
    api.setBody(renderBody());
  };

  const api = openFeatureSheet({
    key: 'quick-builder',
    title: 'Build a workout',
    eyebrow: 'Quick builder',
    intro: 'Create an unplanned session from your available time, equipment and focus — fully offline.',
    bodyHTML: renderBody(),
    footerHTML: '<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="close">Close</button><button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="save-routine">Save as routine</button><button type="button" class="feat-btn feat-btn--primary" data-sheet-action="start" disabled>Start workout</button>',
    onChange(target) {
      const field = target.getAttribute?.('data-qb-field');
      if (field) {
        const index = Number(target.getAttribute('data-qb-index'));
        const value = target.type === 'number' ? Number(target.value) : target.value;
        draft = updateQuickDraftExercise(draft, index, { [field]: value });
        api.setBody(renderBody());
      } else if (target.matches?.('[data-qb-lock]')) {
        const index = Number(target.getAttribute('data-qb-lock'));
        draft = updateQuickDraftExercise(draft, index, { locked: target.checked });
        inputs.lockedLifts = draft.exercises.filter((exercise) => exercise.locked).map((exercise) => exercise.name);
        api.setBody(renderBody());
      }
    },
    onAction(sheetAction, control) {
      if (sheetAction === 'close') { closeFeatureSheet('quick-builder'); return; }
      if (sheetAction === 'generate') { generate(false); return; }
      if (sheetAction === 'regenerate') { generate(true); return; }
      if (sheetAction === 'replace') {
        const index = Number(control.getAttribute('data-index'));
        const name = control.getAttribute('data-name') || '';
        const result = replaceQuickDraftExercise(state, draft, index, name);
        if (!result.ok) { feedback = result.reason === 'duplicate' ? 'That exercise is already in the draft.' : result.reason === 'unavailable' ? 'Not available in your current equipment profile.' : 'Could not replace that exercise.'; api.setBody(renderBody()); return; }
        draft = result.draft;
        feedback = `Replaced with ${name}. Enter its own starting weight when you log it.`;
        api.setBody(renderBody());
        return;
      }
      if (sheetAction === 'start') {
        if (!draft.exercises.length) { feedback = 'Add at least one exercise first.'; api.setBody(renderBody()); return; }
        const weekNow = state.weeks?.[String(state.currentWeek || '1')];
        const activeOpen = !!state.activeStrengthSessionKey
          || Object.values(weekNow?.sessionStatus || {}).some((status) => status === SESSION_STATUS.IN_PROGRESS);
        if (activeOpen) {
          feedback = 'Finish or discard your open workout before starting another. Your current session has not been changed.';
          api.setBody(renderBody());
          return;
        }
        const started = startQuickDraftSession(state, draft);
        if (!started.ok) { feedback = started.reason || 'Could not start this draft.'; api.setBody(renderBody()); return; }
        markSessionInProgress(started.week, started.day);
        saveStateToLocalStorage(true).then((ok) => {
          if (ok === false) {
            // Remove the unsaved one-off row so no phantom session lingers.
            delete state.weeks[started.key];
            if (state.activeStrengthSessionKey === started.key) delete state.activeStrengthSessionKey;
            feedback = 'Could not save the new workout. Nothing was changed.';
            api.setBody(renderBody());
            return;
          }
          refreshViews();
          closeFeatureSheet('quick-builder');
          showToast(`Started ${draft.title}`);
          if (typeof options.onStarted === 'function') options.onStarted(started);
          else {
            try { document.dispatchEvent(new CustomEvent('app:quick-workout-started', { detail: { day: started.day } })); } catch { /* ignore */ }
          }
        });
        return;
      }
      if (sheetAction === 'save-routine') {
        if (!draft.exercises.length) { feedback = 'Add at least one exercise first.'; api.setBody(renderBody()); return; }
        const saved = saveQuickDraftAsRoutine(state, draft, { name: draft.title });
        if (!saved.ok) { feedback = saved.reason || 'Could not save this routine.'; api.setBody(renderBody()); return; }
        saveStateToLocalStorage(true).then((ok) => {
          if (ok === false) {
            state.routines = state.routines.filter((routine) => routine.id !== saved.id);
            feedback = 'Could not save the routine. Nothing was changed.';
            api.setBody(renderBody());
            return;
          }
          refreshViews();
          feedback = `Saved “${saved.routine.name}” to Routines.`;
          api.setBody(renderBody());
          showToast('Saved as routine');
          showUndo('Routine saved', () => {
            state.routines = state.routines.filter((routine) => routine.id !== saved.id);
            saveStateToLocalStorage(true);
            refreshViews();
          });
        });
      }
    },
  });
  // Enable Start only when the draft has exercises; refresh after open.
  if (api) {
    const syncStart = () => {
      const startBtn = api.root.querySelector('[data-sheet-action="start"]');
      if (startBtn) startBtn.disabled = !draft.exercises.length;
    };
    const originalSetBody = api.setBody;
    api.setBody = (html) => { originalSetBody(html); syncStart(); };
    syncStart();
  }
  return !!api;
}
