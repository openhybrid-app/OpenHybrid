// @ts-check
// =============================================================================
// RECORDING METADATA SHEET (js/activities/recording-metadata-sheet.js)
//
// Add or edit athlete-entered session RPE, class focus (F45 subtype) and notes
// on an existing imported/recording activity. Updates the existing recording in
// place — never creates a duplicate activity or recording.
// =============================================================================
import { escapeHtml } from '../util.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import {
  ACTIVITY_SUBTYPES, ACTIVITY_SUBTYPE_LABELS, activityTypeLabel,
} from './classification.js';
import { setRecordingUserFields } from './recordings.js';

const esc = escapeHtml;

/**
 * @param {{ state:any, saveState?:(suppress?:boolean)=>any, recording:any, onSaved?:()=>void, onClose?:()=>void }} options
 */
export function openRecordingMetadataSheet(options) {
  const state = options?.state;
  const recording = options?.recording;
  if (!state || !recording?.id) return Promise.resolve(null);
  const existing = state.activityRecordings?.[recording.id] || recording;
  const previousSnapshot = JSON.stringify(existing);
  const initialRpe = existing.sessionRpe ?? existing.rpe ?? '';
  const initialSubtype = existing.activitySubtype || '';
  const initialNotes = existing.notes || '';
  const label = activityTypeLabel(existing.activityType || 'other');

  return new Promise((resolve) => {
    let closed = false;
    let saving = false;
    const overlay = document.createElement('div');
    overlay.className = 'cmodal-overlay manual-activity-overlay recording-metadata-overlay active';
    overlay.setAttribute('data-modal-root', '');
    overlay.setAttribute('data-modal-open-class', 'active');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Edit activity details');
    overlay.innerHTML = `
      <div class="cmodal manual-activity-sheet recording-metadata-sheet">
        <div class="cmodal__title">Edit activity details</div>
        <p class="cmodal__msg">Updates this ${esc(label.toLowerCase())} recording in place. Sensor data, route and stream stay attached to the same activity — no duplicate is created.</p>
        <form id="recordingMetadataForm" novalidate>
          <label class="manual-activity-field"><span>Session RPE (1–10) <small>optional</small></span>
            <input id="recordingMetaRpe" type="number" min="1" max="10" step="0.5" inputmode="decimal" value="${esc(initialRpe)}" placeholder="Leave blank if not rated">
          </label>
          <p class="manual-activity-hint">Missing RPE means effort is unknown. It is never treated as zero or replaced with a default.</p>
          <label class="manual-activity-field"><span>Class focus <small>optional · F45 / conditioning</small></span>
            <select id="recordingMetaSubtype" aria-label="Class focus">
              <option value="">Not set</option>
              ${ACTIVITY_SUBTYPES.map((id) => `<option value="${esc(id)}"${id === initialSubtype ? ' selected' : ''}>${esc(ACTIVITY_SUBTYPE_LABELS[id] || id)}</option>`).join('')}
            </select>
          </label>
          <label class="manual-activity-field"><span>Notes <small>optional</small></span>
            <textarea id="recordingMetaNotes" rows="4" maxlength="2000" placeholder="Class focus, how it felt, equipment…">${esc(initialNotes)}</textarea>
          </label>
          <p id="recordingMetaError" class="manual-activity-error" role="alert" hidden></p>
          <div class="manual-activity-actions">
            <button type="button" class="studio-btn" id="recordingMetaCancel">Cancel</button>
            <button type="submit" class="studio-btn studio-btn--primary" id="recordingMetaSave">Save details</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(overlay);

    const close = (result = null) => {
      if (closed) return;
      closed = true;
      closeManagedModal(overlay);
      overlay.remove();
      try { options.onClose?.(); } catch (_) { /* optional */ }
      resolve(result);
    };
    openManagedModal(overlay, { onRequestClose: () => close(null) });
    overlay.addEventListener('click', (event) => { if (event.target === overlay) close(null); });
    overlay.querySelector('#recordingMetaCancel')?.addEventListener('click', () => close(null));

    const errorEl = /** @type {HTMLElement|null} */ (overlay.querySelector('#recordingMetaError'));
    const showError = (message) => {
      if (!errorEl) return;
      errorEl.hidden = !message;
      errorEl.textContent = message || '';
    };
    const form = /** @type {HTMLFormElement} */ (overlay.querySelector('#recordingMetadataForm'));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (saving) return;
      const rpeEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#recordingMetaRpe'));
      const subtypeEl = /** @type {HTMLSelectElement} */ (overlay.querySelector('#recordingMetaSubtype'));
      const notesEl = /** @type {HTMLTextAreaElement} */ (overlay.querySelector('#recordingMetaNotes'));
      const rpeRaw = rpeEl.value.trim();
      if (rpeRaw !== '' && (!Number.isFinite(Number(rpeRaw)) || Number(rpeRaw) < 1 || Number(rpeRaw) > 10)) {
        showError('Session RPE must be between 1 and 10, or blank if not rated.');
        rpeEl.focus();
        return;
      }
      const result = setRecordingUserFields(state, recording.id, {
        sessionRpe: rpeRaw === '' ? null : Number(rpeRaw),
        activitySubtype: subtypeEl.value || null,
        notes: notesEl.value,
      });
      if (!result.ok) {
        showError(result.reason === 'invalid-rpe'
          ? 'Session RPE must be between 1 and 10.'
          : result.reason === 'invalid-subtype'
            ? 'Choose a valid class focus.'
            : 'That recording could not be found.');
        return;
      }
      saving = true;
      const saveBtn = /** @type {HTMLButtonElement|null} */ (overlay.querySelector('#recordingMetaSave'));
      if (saveBtn) saveBtn.disabled = true;
      try {
        const saved = options.saveState ? await Promise.resolve(options.saveState(true)) : true;
        if (saved === false) {
          if (state.activityRecordings?.[recording.id]) {
            state.activityRecordings[recording.id] = JSON.parse(previousSnapshot);
          }
          showError('Couldn’t save on this device. Your details were not changed.');
          if (saveBtn) saveBtn.disabled = false;
          saving = false;
          return;
        }
      } catch (_) {
        if (state.activityRecordings?.[recording.id]) {
          state.activityRecordings[recording.id] = JSON.parse(previousSnapshot);
        }
        showError('Couldn’t save on this device. Your details were not changed.');
        if (saveBtn) saveBtn.disabled = false;
        saving = false;
        return;
      }
      try { options.onSaved?.(); } catch (_) { /* optional */ }
      close(result.recording);
    });
  });
}
