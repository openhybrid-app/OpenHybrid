// @ts-check
// =============================================================================
// LIGHTWEIGHT MANUAL ACTIVITY SHEET (js/activities/manual-activity-sheet.js)
//
// Create/edit non-strength activities without forcing strength set logging or
// GPS recording. Reused from History, Plans calendar and the manual detail.
// =============================================================================
import { escapeHtml } from '../util.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import {
  MANUAL_ACTIVITY_TYPES, normalizeManualActivity, upsertManualActivity, findManualActivity,
  formatManualDuration,
} from './manual-activities.js';
import {
  activityTypeLabel, activityTypeDefinition, ACTIVITY_SUBTYPES, ACTIVITY_SUBTYPE_LABELS,
} from './classification.js';
import { buildActivityContributionModel } from './accounting.js';
import { renderActivityContributionHTML } from './contribution-view.js';
import { localDayKey } from '../dates.js';

const esc = escapeHtml;

function kilometresFromInput(value, unit) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return unit === 'mi' ? n / 0.621371 : n;
}

function durationInput(seconds) {
  if (!(Number(seconds) > 0)) return '';
  return String(Math.round((Number(seconds) / 60) * 100) / 100);
}

/**
 * Open the create/edit sheet. Returns a Promise resolving to the saved
 * activity or null when dismissed.
 * @param {{
 *   state:any,
 *   saveState?:(suppress?:boolean)=>any,
 *   existing?:any,
 *   prefill?:{ activityType?:string, activitySubtype?:string, localDate?:string, startTime?:string, durationMin?:number, distanceKm?:number, label?:string, notes?:string, plannedRef?:string, intensity?:string, rpe?:number },
 *   onSaved?:()=>void,
 *   onClose?:()=>void,
 * }} options
 */
export function openManualActivitySheet(options) {
  const state = options?.state;
  if (!state) return Promise.resolve(null);
  const existing = options.existing || null;
  const prefill = options.prefill || {};
  const unit = state.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const initialType = existing?.activityType || prefill.activityType || 'cycling';
  const initialDate = existing?.localDate || prefill.localDate || localDayKey(new Date()) || '';
  const initialStart = existing?.startTime || prefill.startTime || '';
  const initialSubtype = existing?.activitySubtype || prefill.activitySubtype || '';
  const initialDuration = existing ? durationInput(existing.durationSec) : (prefill.durationMin != null ? String(prefill.durationMin) : '');
  const initialDistance = existing?.distanceM != null
    ? String(Math.round((existing.distanceM / 1000) * (unit === 'mi' ? 0.621371 : 1) * 100) / 100)
    : (prefill.distanceKm != null ? String(prefill.distanceKm) : '');
  const initialRpe = existing?.rpe != null ? String(existing.rpe) : (prefill.rpe != null ? String(prefill.rpe) : '');
  const initialIntensity = existing?.intensity || prefill.intensity || '';
  const initialLabel = existing?.label || prefill.label || '';
  const initialNotes = existing?.notes || prefill.notes || '';
  const plannedRef = existing?.plannedRef || prefill.plannedRef || '';
  const title = existing ? 'Edit activity' : 'Log activity';

  return new Promise((resolve) => {
    let closed = false;
    let saving = false;
    const overlay = document.createElement('div');
    overlay.className = 'cmodal-overlay manual-activity-overlay active';
    overlay.setAttribute('data-modal-root', '');
    overlay.setAttribute('data-modal-open-class', 'active');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);
    overlay.innerHTML = `
      <div class="cmodal manual-activity-sheet">
        <div class="cmodal__title">${title}</div>
        <p class="cmodal__msg">A lightweight record for non-strength training. It appears in History, contributes one activity to load/analytics, and never changes strength history.</p>
        <form id="manualActivityForm" novalidate>
          <label class="manual-activity-field"><span>Activity type</span>
            <select id="manualActivityType" aria-label="Activity type">
              ${MANUAL_ACTIVITY_TYPES.map((id) => `<option value="${esc(id)}"${id === initialType ? ' selected' : ''}>${esc(activityTypeLabel(id))}</option>`).join('')}
            </select>
          </label>
          <div class="manual-activity-row">
            <label class="manual-activity-field"><span>Date</span><input id="manualActivityDate" type="date" value="${esc(initialDate)}"></label>
            <label class="manual-activity-field"><span>Start time <small>optional</small></span><input id="manualActivityStart" type="time" value="${esc(initialStart)}"></label>
          </div>
          <div class="manual-activity-row">
            <label class="manual-activity-field"><span>Duration (min)</span><input id="manualActivityDuration" type="number" min="0.1" max="1440" step="0.1" inputmode="decimal" value="${esc(initialDuration)}" placeholder="e.g. 45"></label>
            <label class="manual-activity-field"><span>Distance (${unit}) <small>optional</small></span><input id="manualActivityDistance" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(initialDistance)}" placeholder="Optional"></label>
          </div>
          <div class="manual-activity-row">
            <label class="manual-activity-field"><span>Session RPE (1–10) <small>optional</small></span><input id="manualActivityRpe" type="number" min="1" max="10" step="0.5" inputmode="decimal" value="${esc(initialRpe)}" placeholder="e.g. 7"></label>
            <label class="manual-activity-field"><span>Intensity <small>optional</small></span>
              <select id="manualActivityIntensity">
                <option value="">Not set</option>
                ${[['easy', 'Easy'], ['moderate', 'Moderate'], ['tempo', 'Tempo'], ['threshold', 'Threshold'], ['hard', 'Hard'], ['max', 'Max effort']].map(([v, l]) => `<option value="${v}"${v === initialIntensity ? ' selected' : ''}>${l}</option>`).join('')}
              </select>
            </label>
          </div>
          <label class="manual-activity-field"><span>Class focus <small>optional · F45 / conditioning</small></span>
            <select id="manualActivitySubtype" aria-label="Class focus">
              <option value="">Not set</option>
              ${ACTIVITY_SUBTYPES.map((id) => `<option value="${esc(id)}"${id === initialSubtype ? ' selected' : ''}>${esc(ACTIVITY_SUBTYPE_LABELS[id] || id)}</option>`).join('')}
            </select>
          </label>
          <label class="manual-activity-field"><span>Activity name <small>optional</small></span><input id="manualActivityLabel" type="text" maxlength="80" value="${esc(initialLabel)}" placeholder="${esc(activityTypeLabel(initialType))}"></label>
          <label class="manual-activity-field"><span>Notes <small>optional</small></span><textarea id="manualActivityNotes" rows="3" maxlength="1000" placeholder="Terrain, class focus, how it felt…">${esc(initialNotes)}</textarea></label>
          <p id="manualActivityError" class="manual-activity-error" role="alert" hidden></p>
          <div class="manual-activity-actions">
            <button type="button" class="studio-btn" id="manualActivityCancel">Cancel</button>
            <button type="submit" class="studio-btn studio-btn--primary" id="manualActivitySave">Save activity</button>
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
    overlay.querySelector('#manualActivityCancel')?.addEventListener('click', () => close(null));

    const errorEl = /** @type {HTMLElement|null} */ (overlay.querySelector('#manualActivityError'));
    const showError = (message) => {
      if (!errorEl) return;
      errorEl.hidden = !message;
      errorEl.textContent = message || '';
    };
    const form = /** @type {HTMLFormElement} */ (overlay.querySelector('#manualActivityForm'));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (saving) return;
      const typeEl = /** @type {HTMLSelectElement} */ (overlay.querySelector('#manualActivityType'));
      const dateEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#manualActivityDate'));
      const startEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#manualActivityStart'));
      const durationEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#manualActivityDuration'));
      const distanceEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#manualActivityDistance'));
      const rpeEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#manualActivityRpe'));
      const intensityEl = /** @type {HTMLSelectElement} */ (overlay.querySelector('#manualActivityIntensity'));
      const subtypeEl = /** @type {HTMLSelectElement} */ (overlay.querySelector('#manualActivitySubtype'));
      const labelEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#manualActivityLabel'));
      const notesEl = /** @type {HTMLTextAreaElement} */ (overlay.querySelector('#manualActivityNotes'));
      const durationMin = Number(durationEl.value);
      if (!Number.isFinite(durationMin) || durationMin <= 0) { showError('Enter a duration in minutes.'); durationEl.focus(); return; }
      const payload = {
        activityType: typeEl.value,
        localDate: dateEl.value,
        startTime: startEl.value,
        durationSec: Math.round(durationMin * 60),
        distanceM: kilometresFromInput(distanceEl.value, unit) != null
          ? Math.round(kilometresFromInput(distanceEl.value, unit) * 100000) / 100 : null,
        rpe: rpeEl.value === '' ? null : Number(rpeEl.value),
        intensity: intensityEl.value || null,
        activitySubtype: subtypeEl?.value || null,
        label: labelEl.value.trim(),
        notes: notesEl.value,
        plannedRef,
      };
      const previous = JSON.stringify(Array.isArray(state.manualActivities) ? state.manualActivities : []);
      const result = upsertManualActivity(state, payload, existing?.id || null);
      if (!result.ok) { showError(result.error || 'Could not save activity.'); return; }
      saving = true;
      const saveBtn = /** @type {HTMLButtonElement|null} */ (overlay.querySelector('#manualActivitySave'));
      if (saveBtn) saveBtn.disabled = true;
      try {
        const saved = options.saveState ? await Promise.resolve(options.saveState(true)) : true;
        if (saved === false) {
          state.manualActivities = JSON.parse(previous);
          showError('Couldn’t save on this device. Your activity was not recorded.');
          if (saveBtn) saveBtn.disabled = false;
          saving = false;
          return;
        }
      } catch (_) {
        state.manualActivities = JSON.parse(previous);
        showError('Couldn’t save on this device. Your activity was not recorded.');
        if (saveBtn) saveBtn.disabled = false;
        saving = false;
        return;
      }
      try { options.onSaved?.(); } catch (_) { /* optional */ }
      close(result.activity);
    });
    // Keep type/name placeholder helpful without rewriting user text.
    const typeEl = /** @type {HTMLSelectElement|null} */ (overlay.querySelector('#manualActivityType'));
    const labelEl = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#manualActivityLabel'));
    typeEl?.addEventListener('change', () => {
      if (labelEl && !labelEl.value.trim()) labelEl.setAttribute('placeholder', activityTypeLabel(/** @type {HTMLSelectElement} */ (typeEl).value));
    });
  });
}

/** Render a consistent manual activity detail body (no recording required). */
export function renderManualActivityDetailHTML(state, row, links = null) {
  const activity = row?.manualActivity || findManualActivity(state, row?.manualId) || {};
  const type = row.activityType || activity.activityType || 'other';
  const def = activityTypeDefinition(type);
  const unit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const distance = activity.distanceM > 0
    ? (unit === 'mi' ? `${(activity.distanceM / 1000 * 0.621371).toFixed(2)} mi` : `${(activity.distanceM / 1000).toFixed(2)} km`)
    : '';
  const load = activity.rpe != null && activity.durationSec > 0
    ? `${Math.round(((Number(activity.rpe) * Number(activity.durationSec)) / 60) * 10) / 10} sRPE` : '';
  const subtypeLabel = row?.activitySubtypeLabel || '';
  const tiles = [
    ['Duration', formatManualDuration(activity.durationSec)],
    ['Distance', def.motorized && distance ? `${distance} recorded` : distance],
    ['Session RPE', activity.rpe != null ? String(activity.rpe) : ''],
    ['Training load', load],
    ['Intensity', activity.intensity ? activity.intensity.charAt(0).toUpperCase() + activity.intensity.slice(1) : ''],
    ['Class focus', subtypeLabel],
    ['Start', activity.startTime || ''],
  ].filter(([, value]) => value);
  const linked = links?.plannedSessionKey || row?.plannedRef
    ? 'Linked to a planned session'
    : '';
  let contribution = null;
  try { contribution = buildActivityContributionModel(state, row); } catch { contribution = null; }
  return `<div class="manual-activity-detail">
    <div class="manual-activity-detail__type">${esc(activityTypeLabel(type))}${def.conditioning ? ' · conditioning' : ''}${def.motorized ? ' · motorised' : ''}${subtypeLabel ? ` · ${esc(subtypeLabel)}` : ''}</div>
    ${tiles.length ? `<dl class="manual-activity-detail__tiles">${tiles.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : ''}
    ${linked ? `<p class="manual-activity-detail__link">${esc(linked)}</p>` : ''}
    ${activity.notes ? `<section class="manual-activity-detail__notes"><h3>Notes</h3><p>${esc(activity.notes)}</p></section>` : ''}
    ${renderActivityContributionHTML(contribution)}
  </div>`;
}
