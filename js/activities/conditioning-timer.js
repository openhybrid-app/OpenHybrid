// @ts-check
// =============================================================================
// TIMED CONDITIONING RECORDER (js/activities/conditioning-timer.js)
//
// Lightweight, GPS-free timed HIIT / F45 / conditioning session recorder:
// start, pause, resume, finish with elapsed and active time, activity type,
// class focus, RPE and notes. Finishing saves ONE ordinary manual activity via
// the existing validated state path. Device-local recovery survives reload;
// finishing uses a stable id. No schema migration, permission or network call.
// =============================================================================
import { escapeHtml } from '../util.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { upsertManualActivity, formatManualDuration } from './manual-activities.js';
import {
  ACTIVITY_SUBTYPES, ACTIVITY_SUBTYPE_LABELS, activityTypeLabel, activityTypeDefinition,
  normalizeActivityType,
} from './classification.js';
import { localDayKey } from '../dates.js';
import { secureRandomSuffix } from '../util/secure-id.js';
import { confirmModal } from '../ui/confirm-modal.js';
import { readConditioningDraft, writeConditioningDraft, conditioningTiming } from './conditioning-draft.js';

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
  // A second invocation cannot open a competing sheet in the same tab.
  if (document.querySelector('.conditioning-timer-overlay')) return Promise.resolve(null);
  const prefill = options?.prefill || {};
  let storage;
  try { storage = window.localStorage; } catch { storage = null; }
  const recovered = readConditioningDraft(storage);
  let draft = recovered.draft;
  let raw = recovered.raw;
  // A crash after committing History but before journal cleanup must not
  // create another activity. Clear only the exact finished journal.
  if (draft && state.manualActivities?.some(entry => entry.id === draft.id)) {
    const cleared = writeConditioningDraft(storage, raw, null);
    if (cleared.ok) { raw = null; draft = null; }
  }
  const pendingFinish = draft?.finishingAt && Date.now() - draft.finishingAt < 60000;
  const initialType = CONDITIONING_TIMER_TYPES.includes(normalizeActivityType(prefill.activityType))
    ? normalizeActivityType(prefill.activityType)
    : 'functional';

  return new Promise((resolve) => {
    let closed = false;
    let saving = false;
    let startedAt = draft?.startedAt ?? null;
    let accumulatedMs = draft?.accumulatedMs ?? 0;
    let runningSince = draft?.runningSince ?? null;
    let tick = null;
    let startedLocalDate = draft?.localDate || prefill.localDate || null;
    let startTime = draft?.startTime || null;
    let sessionId = draft?.id || null;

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
        <p class="cmodal__msg">Start, pause, resume and finish your session. No GPS or sensors are required. Finishing saves one activity to History and load. Close and return to Conditioning to resume a saved timer.</p>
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
            <button type="button" class="studio-btn" id="conditioningCancel">Close</button>
            <button type="button" class="studio-btn" id="conditioningDiscard" hidden>Discard session</button>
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

    const fieldIds = ['conditioningType', 'conditioningSubtype', 'conditioningRpe', 'conditioningLabel', 'conditioningNotes'];
    const fields = () => Object.fromEntries(fieldIds.map(id => [id, /** @type {HTMLInputElement} */ (overlay.querySelector('#' + id)).value]));
    for (const id of fieldIds) {
      const input = /** @type {HTMLInputElement} */ (overlay.querySelector('#' + id));
      if (typeof draft?.fields?.[id] === 'string') input.value = draft.fields[id];
    }
    const discardBtn = /** @type {HTMLButtonElement} */ (overlay.querySelector('#conditioningDiscard'));
    const showError = (message) => { errorEl.hidden = false; errorEl.textContent = message; };
    const persist = (next) => {
      const result = writeConditioningDraft(storage, raw, next == null ? null : { ...next, revision: secureRandomSuffix(12) });
      if (!result.ok) {
        showError('Could not save the timer on this device. Check storage or reopen Conditioning if another tab changed it.');
        return false;
      }
      raw = result.raw;
      draft = next;
      errorEl.hidden = true;
      return true;
    };
    const currentDraft = () => ({
      version: 1, id: sessionId, startedAt, accumulatedMs, runningSince,
      localDate: startedLocalDate, startTime, fields: fields(),
    });
    const readTiming = () => conditioningTiming({ startedAt, accumulatedMs, runningSince });
    const paintTimer = () => {
      if (closed || saving) return;
      const { activeMs, elapsedMs } = readTiming();
      activeEl.textContent = formatTimerClock(activeMs);
      elapsedEl.textContent = formatTimerClock(elapsedMs);
      startPauseBtn.textContent = runningSince != null ? 'Pause' : (startedAt != null ? 'Resume' : 'Start');
      finishBtn.disabled = !recovered.ok || !!pendingFinish || startedAt == null || activeMs < 1000;
      discardBtn.hidden = startedAt == null;
    };
    const stopTicker = () => {
      if (tick != null) { clearInterval(tick); tick = null; }
    };
    const close = (result = null) => {
      if (closed || (saving && result == null)) return;
      closed = true;
      stopTicker();
      closeManagedModal(overlay);
      overlay.remove();
      try { options.onClose?.(); } catch (_) { /* optional */ }
      resolve(result);
    };

    openManagedModal(overlay, {
      onRequestClose: () => { if (!saving && (pendingFinish || startedAt == null || persist(currentDraft()))) close(null); },
    });
    const requestClose = () => { if (!saving && (pendingFinish || startedAt == null || persist(currentDraft()))) close(null); };
    overlay.addEventListener('click', (event) => { if (event.target === overlay) requestClose(); });
    overlay.querySelector('#conditioningCancel')?.addEventListener('click', requestClose);
    discardBtn.addEventListener('click', async () => {
      if (saving || !await confirmModal({
        title: 'Discard conditioning session?', message: 'The active timer and its notes will be removed without saving an activity.',
        confirmLabel: 'Discard session', danger: true,
      })) return;
      if (persist(null)) close(null);
    });
    for (const id of fieldIds) {
      overlay.querySelector('#' + id)?.addEventListener('input', () => {
        if (startedAt != null && !saving && !pendingFinish) persist(currentDraft());
      });
    }

    startPauseBtn.addEventListener('click', () => {
      if (saving || pendingFinish || !recovered.ok) return;
      const before = currentDraft();
      const now = Date.now();
      if (runningSince == null) {
        if (startedAt == null) {
          startedAt = now;
          startedLocalDate = prefill.localDate || localDayKey(new Date(now));
          startTime = clockFromDate(new Date(now));
          sessionId = 'manual_cond_' + now.toString(36) + secureRandomSuffix(12);
        }
        runningSince = now;
      } else {
        accumulatedMs = readTiming().activeMs;
        runningSince = null;
      }
      if (!persist(currentDraft())) {
        ({ startedAt, accumulatedMs, runningSince, localDate: startedLocalDate, startTime, id: sessionId } = before);
        return;
      }
      statusEl.textContent = runningSince != null ? 'Recording active time…' : 'Paused — Resume when ready.';
      if (tick == null) tick = setInterval(paintTimer, 250);
      paintTimer();
    });

    finishBtn.addEventListener('click', async () => {
      if (saving || pendingFinish || startedAt == null) return;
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
      // Freeze the clock and persist the finish candidate before changing state.
      const beforeFinish = currentDraft();
      accumulatedMs = activeMs;
      runningSince = null;
      if (!persist({ ...currentDraft(), finishingAt: Date.now() })) {
        ({ accumulatedMs, runningSince } = beforeFinish);
        paintTimer(); return;
      }
      stopTicker();
      const localDate = startedLocalDate;
      if (state.manualActivities?.some(entry => entry.id === sessionId)) {
        persist(null); close(null); return;
      }
      const previous = JSON.stringify(Array.isArray(state.manualActivities) ? state.manualActivities : []);
      const result = upsertManualActivity(state, {
        activityType: typeEl.value,
        activitySubtype: subtypeEl.value || null,
        localDate,
        startTime,
        durationSec: Math.max(1, Math.round(activeMs / 1000)),
        rpe: rpeRaw === '' ? null : Number(rpeRaw),
        label: labelEl.value.trim(),
        notes: notesEl.value,
      }, null);
      if (!result.ok) {
        persist(currentDraft());
        if (tick == null) tick = setInterval(paintTimer, 250);
        if (errorEl) { errorEl.hidden = false; errorEl.textContent = result.error || 'Could not save this session.'; }
        return;
      }
      // The timer id is persisted before the state write. A retry after a
      // crash observes the same id instead of appending a second activity.
      const stored = state.manualActivities.find(entry => entry.id === result.activity.id);
      stored.id = sessionId;
      result.activity.id = sessionId;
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
          saving = false;
          persist(currentDraft());
          if (tick == null) tick = setInterval(paintTimer, 250);
          showError('Couldn’t save on this device. Your timer is available for retry.');
          startPauseBtn.disabled = false;
          finishBtn.disabled = false;
          return;
        }
      } catch (_) {
        state.manualActivities = JSON.parse(previous);
        saving = false;
        persist(currentDraft());
        if (tick == null) tick = setInterval(paintTimer, 250);
        showError('Couldn’t save on this device. Your timer is available for retry.');
        startPauseBtn.disabled = false;
        finishBtn.disabled = false;
        return;
      }
      persist(null);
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
    if (pendingFinish) {
      showError('A finish may still be saving. Close and reopen after a minute to recover safely.');
      startPauseBtn.disabled = true;
      discardBtn.disabled = true;
    }
    if (!recovered.ok || (draft && state.manualActivities?.some(entry => entry.id === draft.id))) {
      showError('The saved timer could not be read or cleared. No new session can be started until storage is available.');
      startPauseBtn.disabled = true;
    }
    if (startedAt != null) {
      statusEl.textContent = runningSince != null ? 'Recovered — recording active time…' : 'Recovered — paused.';
      tick = setInterval(paintTimer, 250);
    }
    paintTimer();
  });
}
