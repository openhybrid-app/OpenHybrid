// =============================================================================
// TRAINING ENVIRONMENT SHEET (js/equipment/environment-sheet.js)
//
// Quick gym/equipment profile switching before or during a workout, plus
// machine identity, bench/seat settings, notes and per-exercise increments.
// Temporary switches are recorded and restored at finish; persistent switches
// change the active profile. Completed sets keep their own equipment stamp.
// =============================================================================
import { appState, saveStateToLocalStorage, showToast, selectedDay } from '../state.js';
import { getProgramById } from '../state.js';
import { escapeHtml } from '../util.js';
import {
  ENVIRONMENT_KINDS, ENVIRONMENT_KIND_LABELS, EQUIPMENT_KEYS, EQUIPMENT_LABELS,
  ensureEquipmentProfiles, getActiveEquipmentProfile, getActiveExerciseEnvironment,
  getEquipmentProfileById, switchEquipmentProfile, addEquipmentProfile,
  setActiveEnvironmentDetails, setActiveExerciseEnvironment, setActivePreferredSubstitution,
  getActivePreferredSubstitution, normalizeWeightList,
} from '../equipment-profiles.js';
import {
  sessionEquipmentProfileId, sessionEquipmentIsTemporary,
  switchSessionEquipmentProfile, endSessionEquipmentTemporary,
} from './environments.js';
import { activeWorkoutWeekKey, activeWorkoutDay } from '../workout/one-off-session.js';
import { orderedLiftNames } from '../workout-order.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';

function refreshViews() {
  try { document.dispatchEvent(new CustomEvent('app:equipment-changed')); } catch { /* ignore */ }
  try { document.dispatchEvent(new Event('app:storage-loaded')); } catch { /* ignore */ }
}

function contextForState(state) {
  const weekKey = activeWorkoutWeekKey(state);
  const day = activeWorkoutDay(state, selectedDay || 'mon');
  return { weekKey, day };
}

function exerciseChoices(state, program) {
  const { weekKey, day } = contextForState(state);
  const week = state.weeks?.[weekKey];
  const names = new Set();
  for (const name of orderedLiftNames(week, day, program?.days?.[day])) {
    if (name) names.add(name);
  }
  for (const name of program?.days?.[day]?.lifts || []) {
    if (typeof name === 'string' && name.trim()) names.add(name.trim());
  }
  for (const dayKey of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) {
    for (const name of program?.days?.[dayKey]?.lifts || []) {
      if (typeof name === 'string' && name.trim()) names.add(name.trim());
    }
  }
  return [...names].slice(0, 80);
}

/**
 * @param {{ onChanged?: () => void }} [options]
 */
export function openEnvironmentSheet(options = {}) {
  const state = appState;
  if (!state) return false;
  ensureEquipmentProfiles(state);
  const program = getProgramById(state.activeProgramId);
  const { weekKey, day } = contextForState(state);
  const choices = exerciseChoices(state, program);
  let selectedExercise = choices[0] || '';
  let feedback = '';

  const readForm = () => {
    const root = api?.root;
    if (!root) return null;
    const name = /** @type {HTMLInputElement|null} */ (root.querySelector('#envProfileName'))?.value || '';
    const kind = /** @type {HTMLSelectElement|null} */ (root.querySelector('#envKind'))?.value || 'custom';
    const notes = /** @type {HTMLTextAreaElement|null} */ (root.querySelector('#envNotes'))?.value || '';
    const increment = /** @type {HTMLInputElement|null} */ (root.querySelector('#envIncrement'))?.value || '';
    const machineName = /** @type {HTMLInputElement|null} */ (root.querySelector('#envMachineName'))?.value || '';
    const bench = /** @type {HTMLInputElement|null} */ (root.querySelector('#envBench'))?.value || '';
    const seat = /** @type {HTMLInputElement|null} */ (root.querySelector('#envSeat'))?.value || '';
    const setupNotes = /** @type {HTMLTextAreaElement|null} */ (root.querySelector('#envSetupNotes'))?.value || '';
    const exIncrement = /** @type {HTMLInputElement|null} */ (root.querySelector('#envExerciseIncrement'))?.value || '';
    const preferred = /** @type {HTMLInputElement|null} */ (root.querySelector('#envPreferredAlt'))?.value || '';
    const newName = /** @type {HTMLInputElement|null} */ (root.querySelector('#envNewName'))?.value || '';
    const newKind = /** @type {HTMLSelectElement|null} */ (root.querySelector('#envNewKind'))?.value || 'custom';
    return { name, kind, notes, increment, machineName, bench, seat, setupNotes, exIncrement, preferred, newName, newKind };
  };

  const renderBody = () => {
    const profiles = ensureEquipmentProfiles(state);
    const active = getActiveEquipmentProfile(state);
    const sessionId = sessionEquipmentProfileId(state, weekKey, day);
    const sessionProfile = sessionId ? getEquipmentProfileById(state, sessionId) : active;
    const temporary = sessionEquipmentIsTemporary(state, weekKey, day);
    const exercise = selectedExercise;
    const setup = exercise ? getActiveExerciseEnvironment(state, exercise) : { machineName: '', setupNotes: '', benchSetting: '', seatSetting: '', incrementKg: null };
    const preferred = exercise ? getActivePreferredSubstitution(state, exercise) : '';
    const unit = state.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
    const fallbackIncrement = active.resistanceIncrementKg ?? state.settings?.progressionIncrement ?? 2.5;
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      <div class="feat-section">
        <div class="feat-section__head"><h3>Where are you training?</h3><span class="feat-pill">${escapeHtml(sessionProfile?.name || '')}</span></div>
        <p class="feat-note">Session uses <strong>${escapeHtml(sessionProfile?.name || '')}</strong>${temporary ? ' (temporary for this workout)' : ''}. Completed sets keep the setup they were logged with.</p>
        <div class="feat-profile-list" role="group" aria-label="Training environments">
          ${profiles.map((profile) => {
            const isActive = profile.id === active.id;
            const isSession = profile.id === sessionId;
            return `<div class="feat-profile-card${isActive ? ' is-active' : ''}">
              <div class="feat-profile-card__copy">
                <strong>${escapeHtml(profile.name)} ${isSession ? '<span class="feat-tag">This workout</span>' : ''}</strong>
                <small>${escapeHtml(ENVIRONMENT_KIND_LABELS[profile.environmentKind] || 'Custom location')} · ${Object.values(profile.equipment || {}).filter(Boolean).length} kit types · step ${escapeHtml(String(profile.resistanceIncrementKg ?? 'default'))}</small>
              </div>
              <div class="feat-profile-card__actions">
                <button type="button" class="feat-btn feat-btn--secondary feat-btn--small" data-sheet-action="use-temporary" data-profile-id="${escapeHtml(profile.id)}">This session</button>
                <button type="button" class="feat-btn feat-btn--ghost feat-btn--small" data-sheet-action="use-persistent" data-profile-id="${escapeHtml(profile.id)}">Make default</button>
              </div>
            </div>`;
          }).join('')}
        </div>
        <details class="feat-details">
          <summary><span>Add another environment</span></summary>
          <div class="feat-inline-row">
            <input id="envNewName" class="feat-input" type="text" maxlength="32" placeholder="e.g. Hotel gym" aria-label="New environment name">
            <select id="envNewKind" class="feat-input" aria-label="New environment type">${ENVIRONMENT_KINDS.map((kind) => `<option value="${kind}">${escapeHtml(ENVIRONMENT_KIND_LABELS[kind])}</option>`).join('')}</select>
            <button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="add-profile">Add copy</button>
          </div>
        </details>
        ${temporary ? `<div class="feat-actions-row"><button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="restore-temporary">Restore my default gym</button></div>` : ''}
      </div>
      <div class="feat-section">
        <div class="feat-section__head"><h3>Active environment details</h3><span class="feat-pill">${escapeHtml(active.name)}</span></div>
        <label class="feat-field"><span>Profile name</span><input id="envProfileName" class="feat-input" type="text" maxlength="32" value="${escapeHtml(active.name)}" aria-label="Profile name"></label>
        <label class="feat-field"><span>Environment type</span>
          <select id="envKind" class="feat-input" aria-label="Environment type">${ENVIRONMENT_KINDS.map((kind) => `<option value="${kind}"${active.environmentKind === kind ? ' selected' : ''}>${escapeHtml(ENVIRONMENT_KIND_LABELS[kind])}</option>`).join('')}</select>
        </label>
        <label class="feat-field"><span>Minimum weight step (${escapeHtml(unit)})</span><input id="envIncrement" class="feat-input" type="number" step="0.25" min="0.25" max="20" inputmode="decimal" value="${escapeHtml(String(active.resistanceIncrementKg ?? state.settings?.progressionIncrement ?? 2.5))}" aria-label="Minimum weight increment in ${escapeHtml(unit)}"></label>
        <label class="feat-field"><span>Setup notes</span><textarea id="envNotes" class="feat-input" rows="2" maxlength="240" aria-label="Environment setup notes">${escapeHtml(active.notes || '')}</textarea></label>
        <button type="button" class="feat-btn feat-btn--primary" data-sheet-action="save-environment">Save environment details</button>
      </div>
      <div class="feat-section">
        <div class="feat-section__head"><h3>Machine &amp; exercise setup</h3><span class="feat-pill">Per environment</span></div>
        <label class="feat-field"><span>Exercise</span>
          <select id="envExercise" class="feat-input" aria-label="Exercise to configure">
            ${choices.map((name) => `<option value="${escapeHtml(name)}"${name === selectedExercise ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('')}
          </select>
        </label>
        <label class="feat-field"><span>Machine identity / name</span><input id="envMachineName" class="feat-input" type="text" maxlength="120" value="${escapeHtml(setup.machineName || '')}" placeholder="e.g. Cable tower B, Hammer chest press" aria-label="Machine identity"></label>
        <div class="feat-inline-row">
          <label class="feat-field feat-field--half"><span>Bench setting</span><input id="envBench" class="feat-input" type="text" maxlength="60" value="${escapeHtml(setup.benchSetting || '')}" placeholder="e.g. 30° / hole 4" aria-label="Bench setting"></label>
          <label class="feat-field feat-field--half"><span>Seat setting</span><input id="envSeat" class="feat-input" type="text" maxlength="60" value="${escapeHtml(setup.seatSetting || '')}" placeholder="e.g. Seat 3" aria-label="Seat setting"></label>
        </div>
        <label class="feat-field"><span>Machine setup notes</span><textarea id="envSetupNotes" class="feat-input" rows="2" maxlength="240" aria-label="Machine setup notes">${escapeHtml(setup.setupNotes || '')}</textarea></label>
        <label class="feat-field"><span>Exercise weight step override (${escapeHtml(unit)})</span><input id="envExerciseIncrement" class="feat-input" type="number" step="0.25" min="0.25" max="20" inputmode="decimal" value="${escapeHtml(setup.incrementKg != null ? String(setup.incrementKg) : '')}" placeholder="Uses environment step ${escapeHtml(String(fallbackIncrement))}" aria-label="Exercise weight increment override"></label>
        <label class="feat-field"><span>Preferred alternative for this exercise</span><input id="envPreferredAlt" class="feat-input" type="text" maxlength="80" value="${escapeHtml(preferred || '')}" placeholder="e.g. Dumbbell Bench Press" aria-label="Preferred alternative"></label>
        <button type="button" class="feat-btn feat-btn--primary" data-sheet-action="save-exercise-setup">Save exercise setup</button>
      </div>
      <p class="feat-note">Weights from different machines/gyms are kept in separate history contexts. No location tracking is used.</p>`;
  };

  const api = openFeatureSheet({
    key: 'environment',
    title: 'Gym & equipment',
    eyebrow: 'Training environment',
    intro: 'Switch gyms quickly, keep machine setup notes and separate progression contexts.',
    bodyHTML: renderBody(),
    footerHTML: '<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="close">Close</button>',
    onChange(target) {
      if (target.id === 'envExercise') {
        selectedExercise = target.value || selectedExercise;
        api.setBody(renderBody());
      }
    },
    onAction(sheetAction, control) {
      if (sheetAction === 'close') { closeFeatureSheet('environment'); return; }
      if (sheetAction === 'use-temporary') {
        const profileId = control.getAttribute('data-profile-id') || '';
        const result = switchSessionEquipmentProfile(state, profileId, { weekKey, day, temporary: true });
        if (!result.ok) { feedback = result.reason || 'Could not switch environment.'; api.setBody(renderBody()); return; }
        saveStateToLocalStorage(true).then((ok) => {
          if (ok === false) { feedback = 'Could not save the gym switch.'; api.setBody(renderBody()); return; }
          feedback = `Using ${getEquipmentProfileById(state, profileId)?.name || 'environment'} for this workout only.`;
          refreshViews();
          api.setBody(renderBody());
          options.onChanged?.();
        });
        return;
      }
      if (sheetAction === 'use-persistent') {
        const profileId = control.getAttribute('data-profile-id') || '';
        const result = switchSessionEquipmentProfile(state, profileId, { weekKey, day, temporary: false });
        if (!result.ok) { feedback = result.reason || 'Could not switch environment.'; api.setBody(renderBody()); return; }
        saveStateToLocalStorage(true).then((ok) => {
          if (ok === false) { feedback = 'Could not save the gym switch.'; api.setBody(renderBody()); return; }
          feedback = `Default environment is now ${getEquipmentProfileById(state, profileId)?.name || 'environment'}.`;
          refreshViews();
          api.setBody(renderBody());
          options.onChanged?.();
        });
        return;
      }
      if (sheetAction === 'restore-temporary') {
        endSessionEquipmentTemporary(state, weekKey, day);
        saveStateToLocalStorage(true);
        feedback = 'Restored your default environment.';
        refreshViews();
        api.setBody(renderBody());
        options.onChanged?.();
        return;
      }
      if (sheetAction === 'add-profile') {
        const form = readForm();
        if (!form?.newName.trim()) { feedback = 'Give the new environment a name.'; api.setBody(renderBody()); return; }
        const profile = addEquipmentProfile(state, form.newName.trim());
        setActiveEnvironmentDetails(state, { environmentKind: form.newKind });
        saveStateToLocalStorage(true);
        feedback = `Added ${profile.name} and made it the active environment.`;
        refreshViews();
        api.setBody(renderBody());
        options.onChanged?.();
        return;
      }
      if (sheetAction === 'save-environment') {
        const form = readForm();
        const patch = {
          environmentKind: form.kind,
          notes: form.notes,
          resistanceIncrementKg: form.increment === '' ? null : Number(form.increment),
        };
        setActiveEnvironmentDetails(state, patch);
        saveStateToLocalStorage(true);
        feedback = 'Environment details saved on this profile.';
        refreshViews();
        api.setBody(renderBody());
        return;
      }
      if (sheetAction === 'save-exercise-setup') {
        const form = readForm();
        if (!selectedExercise) return;
        setActiveExerciseEnvironment(state, selectedExercise, {
          machineName: form.machineName,
          benchSetting: form.bench,
          seatSetting: form.seat,
          setupNotes: form.setupNotes,
          incrementKg: form.exIncrement === '' ? null : Number(form.exIncrement),
        });
        setActivePreferredSubstitution(state, selectedExercise, form.preferred);
        saveStateToLocalStorage(true);
        feedback = `Saved setup notes for ${selectedExercise}.`;
        refreshViews();
        api.setBody(renderBody());
        return;
      }
    },
  });
  return !!api;
}
