// @ts-check
// =============================================================================
// TIMED CONDITIONING RECORDER (js/activities/conditioning-timer.js)
//
// Lightweight, GPS-free timed HIIT / F45 / conditioning session recorder:
// start, pause, resume, finish with elapsed and active time, activity type,
// class focus, RPE and notes. Finishing saves ONE ordinary manual activity via
// the existing validated state path; cancel/discard writes nothing. No new
// persisted store, schema field, permission or network call.
// =============================================================================
import { escapeHtml } from '../util.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { upsertManualActivity, formatManualDuration } from './manual-activities.js';
import {
  ACTIVITY_SUBTYPES, ACTIVITY_SUBTYPE_LABELS, activityTypeLabel, activityTypeDefinition,
  normalizeActivityType,
} from './classification.js';
import { localDayKey } from '../dates.js';

const esc = escapeHtml;

export const CONDITIONING_TIMER_TYPES = Object.freeze([
  'functional', 'hiit', 'circuit', 'cross_training', 'cardio', 'elliptical',
  'indoor_cycling', 'rowing', 'mobility', 'yoga',
]);

export function formatTimerClock(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function clockFromDate(date) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Open the integrated timed conditioning recorder.
 * @param {{
 *   state:any,
 *   saveState?:(suppress?:boolean)=>any,
 *   prefill?:{ activityType?:string, activitySubtype?:string, localDate?:string },
 *   onSaved?:(activity:any)=>void,
 *   onClose?:()=>void,
 * }} options
 */
export function openConditioningTimerSheet(options) {
  const state = options?.state;
  if (!state) return Promise.resolve(null);
  const prefill = options?.prefill || {};
  const initialType = CONDITIONING_TIMER_TYPES.includes(normalizeActivityType(prefill.activityType))
    ? normalizeActivityType(prefill.activityType)
    : 'functional';

  return new Promise((resolve) => {
    let closed = false;
    let saving = false;
    let startedAt = null;
    let accumulatedMs = 0;
    let runningSince = null;
    let tick = null;
    const startedLocalDate = prefill.localDate || null;

    const overlay = document.createElement('div');
    overlay.className = 'cmodal-overlay manual-activity-overlay conditioning-timer-overlay active';
    overlay.setAttribute('data-modal-root', '');
    overlay.setAttribute('data-modal-open-class', 'active');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Timed conditioning session');
    overlay.innerHTML = `
      <div class="cmodal manual-activity-sheet conditioning-timer-sheet">
        <div class="cmodal__title">Timed conditioning</div>
        <p class="cmodal__msg">Start, pause, resume and finish your session. No GPS or sensors are required. Finishing saves one activity to History and load; cancelling discards it.</p>
        <form id="conditioningTimerForm" novalidate>
          <label class="manual-activity-field"><span>Activity type</span>
            <select id="conditioningType" aria-label="Activity type">
              ${CONDITIONING_TIMER_TYPES.map((id) => `<option value="${esc(id)}"${id === initialType ? ' selected' : ''}>${esc(activityTypeLabel(id))}</option>`).join('')}
            </select>
          </label>
          <label class="manual-activity-field"><span>Class focus <small>optional · F45 / conditioning</small></span>
            <select id="conditioningSubtype" aria-label="Class focus">
              <option value="">Not set</option>
              ${ACTIVITY_SUBTYPES.map((id) => `<option value="${esc(id)}"${id === (prefill.activitySubtype || '') ? ' selected' : ''}>${esc(ACTIVITY_SUBTYPE_LABELS[id] || id)}</option>`).join('')}
            </select>
          </label>
          <div class="conditioning-timer-display" role="timer" aria-live="off" aria-label="Session timer">
            <div><span>Active time</span><strong id="conditioningActiveClock">00:00</strong></div>
            <div><span>Elapsed</span><strong id="conditioningElapsedClock">00:00</strong></div>
          </div>
          <p class="manual-activity-hint" id="conditioningTimerStatus">Ready to start. Pauses are excluded from active training time.</p>
          <div class="conditioning-timer-controls">
            <button type="button" class="studio-btn studio-btn--primary" id="conditioningStartPause">Start</button>
            <button type="button" class="studio-btn" id="conditioningFinish" disabled>Finish &amp; save</button>
          </div>
          <div class="manual-activity-row">
            <label class="manual-activity-field"><span>Session RPE (1–10) <small>optional</small></span><input id="conditioningRpe" type="number" min="1" max="10" step="0.5" inputmode="decimal" placeholder="e.g. 8"></label>
            <label class="manual-activity-field"><span>Session name <small>optional</small></span><input id="conditioningLabel" type="text" maxlength="80" placeholder="e.g. F45 Hollywood"></label>
          </div>
          <label class="manual-activity-field"><span>Notes <small>optional</small></span><textarea id="conditioningNotes" rows="3" maxlength="1000" placeholder="Class focus or how it felt…"></textarea></label>
          <p id="conditioningError" class="manual-activity-error" role="alert" hidden></p>
          <div class="manual-activity-actions">
            <button type="button" class="studio-btn" id="conditioningCancel">Cancel</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(overlay);

    const activeEl = /** @type {HTMLElement} */ (overlay.querySelector('#conditioningActiveClock'));
    const elapsedEl = /** @type {HTMLElement} */ (overlay.querySelector('#conditioningElapsedClock'));
    const statusEl = /** @type {HTMLElement} */ (overlay.querySelector('#conditioningTimerStatus'));
    const startPauseBtn = /** @type {HTMLButtonElement} */ (overlay.querySelector('#conditioningStartPause'));
    const finishBtn = /** @type {HTMLButtonElement} */ (overlay.querySelector('#conditioningFinish'));
    const errorEl = /** @type {HTMLElement} */ (overlay.querySelector('#conditioningError'));

    const readTiming = () => {
      const now = Date.now();
      const runningMs = runningSince != null ? Math.max(0, now - runningSince) : 0;
      const activeMs = accumulatedMs + runningMs;
      const elapsedMs = startedAt != null ? Math.max(0, now - startedAt) : 0;
      return { now, activeMs, elapsedMs };
    };
    const paintTimer = () => {
      if (closed) return;
      const { activeMs, elapsedMs } = readTiming();
      activeEl.textContent = formatTimerClock(activeMs);
      elapsedEl.textContent = formatTimerClock(elapsedMs);
      startPauseBtn.textContent = runningSince != null ? 'Pause' : (startedAt != null ? 'Resume' : 'Start');
      finishBtn.disabled = startedAt == null || activeMs < 1000;
    };
    const stopTicker = () => {
      if (tick != null) { clearInterval(tick); tick = null; }
    };
    const close = (result = null) => {
      if (closed) return;
      closed = true;
      stopTicker();
      closeManagedModal(overlay);
      overlay.remove();
      try { options.onClose?.(); } catch (_) { /* optional */ }
      resolve(result);
    };

    openManagedModal(overlay, {
      onRequestClose: () => close(null),
    });
    overlay.addEventListener('click', (event) => { if (event.target === overlay) close(null); });
    overlay.querySelector('#conditioningCancel')?.addEventListener('click', () => close(null));

    startPauseBtn.addEventListener('click', () => {
      const now = Date.now();
      if (runningSince == null) {
        if (startedAt == null) startedAt = now;
        runningSince = now;
        statusEl.textContent = 'Recording active time…';
        if (tick == null) tick = setInterval(paintTimer, 250);
      } else {
        accumulatedMs += Math.max(0, now - runningSince);
        runningSince = null;
        statusEl.textContent = startedAt != null ? 'Paused — Resume when ready.' : 'Ready to start. Pauses are excluded from active training time.';
        stopTicker();
      }
      paintTimer();
    });

    finishBtn.addEventListener('click', async () => {
      if (saving || startedAt == null) return;
      const { activeMs, elapsedMs } = readTiming();
      if (activeMs < 1000) {
        if (errorEl) { errorEl.hidden = false; errorEl.textContent = 'Record at least one second of active time before finishing.'; }
        return;
      }
      const typeEl = /** @type {HTMLSelectElement} */ (overlay.querySelector('#conditioningType'));
      const subtypeEl = /** @type {HTMLSelectElement} */ (overlay.querySelector('#conditioningSubtype'));
      const rpeEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#conditioningRpe'));
      const labelEl = /** @type {HTMLInputElement} */ (overlay.querySelector('#conditioningLabel'));
      const notesEl = /** @type {HTMLTextAreaElement} */ (overlay.querySelector('#conditioningNotes'));
      const rpeRaw = rpeEl.value.trim();
      if (rpeRaw !== '' && (!Number.isFinite(Number(rpeRaw)) || Number(rpeRaw) < 1 || Number(rpeRaw) > 10)) {
        if (errorEl) { errorEl.hidden = false; errorEl.textContent = 'Session RPE must be between 1 and 10, or blank if not rated.'; }
        rpeEl.focus();
        return;
      }
      if (errorEl) { errorEl.hidden = true; errorEl.textContent = ''; }
      const startDate = new Date(startedAt);
      const localDate = startedLocalDate || localDayKey(startDate);
      const previous = JSON.stringify(Array.isArray(state.manualActivities) ? state.manualActivities : []);
      const result = upsertManualActivity(state, {
        activityType: typeEl.value,
        activitySubtype: subtypeEl.value || null,
        localDate,
        startTime: clockFromDate(startDate),
        durationSec: Math.max(1, Math.round(activeMs / 1000)),
        rpe: rpeRaw === '' ? null : Number(rpeRaw),
        label: labelEl.value.trim(),
        notes: notesEl.value,
      }, null);
      if (!result.ok) {
        if (errorEl) { errorEl.hidden = false; errorEl.textContent = result.error || 'Could not save this session.'; }
        return;
      }
      saving = true;
      startPauseBtn.disabled = true;
      finishBtn.disabled = true;
      if (elapsedMs > activeMs + 1000) {
        // Preserve the measured wall-clock context in the note without inventing fields.
        const totalGapMin = Math.round((elapsedMs - activeMs) / 60000);
        if (totalGapMin > 0) {
          const existing = state.manualActivities.find((entry) => entry?.id === result.activity?.id);
          if (existing) {
            existing.notes = [existing.notes, `Paused ${totalGapMin} min (active time ${formatManualDuration(Math.round(activeMs / 1000))} of ${formatManualDuration(Math.round(elapsedMs / 1000))} elapsed).`].filter(Boolean).join('\n');
          }
        }
      }
      try {
        const saved = options.saveState ? await Promise.resolve(options.saveState(true)) : true;
        if (saved === false) {
          state.manualActivities = JSON.parse(previous);
          if (errorEl) { errorEl.hidden = false; errorEl.textContent = 'Couldn’t save on this device. Your session was not recorded.'; }
          saving = false;
          startPauseBtn.disabled = false;
          finishBtn.disabled = false;
          return;
        }
      } catch (_) {
        state.manualActivities = JSON.parse(previous);
        if (errorEl) { errorEl.hidden = false; errorEl.textContent = 'Couldn’t save on this device. Your session was not recorded.'; }
        saving = false;
        startPauseBtn.disabled = false;
        finishBtn.disabled = false;
        return;
      }
      try { options.onSaved?.(result.activity); } catch (_) { /* optional */ }
      close(result.activity);
    });

    const typeEl = /** @type {HTMLSelectElement|null} */ (overlay.querySelector('#conditioningType'));
    const subtypeField = /** @type {HTMLElement|null} */ (overlay.querySelector('#conditioningSubtype')?.closest('.manual-activity-field') || null);
    const syncSubtypeVisibility = () => {
      if (!subtypeField || !typeEl) return;
      const def = activityTypeDefinition(typeEl.value);
      // Show the optional focus for conditioning-family sessions where it is meaningful.
      subtypeField.hidden = !(def.conditioning || def.group === 'mind-body');
    };
    typeEl?.addEventListener('change', syncSubtypeVisibility);
    syncSubtypeVisibility();
    paintTimer();
  });
}
