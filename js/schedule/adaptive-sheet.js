// =============================================================================
// ADAPTIVE SCHEDULE SHEET (js/schedule/adaptive-sheet.js)
//
// Contextual editor for schedule preferences and missed/unfinished sessions.
// Every change is previewed with reasons and applied only on confirmation;
// Undo is offered through the shared undo bar. Logged history is never changed.
// =============================================================================
import { appState, saveStateToLocalStorage, showToast, getProgramById } from '../state.js';
import { escapeHtml } from '../util.js';
import { localDayKey } from '../dates.js';
import {
  SCHEDULE_DAYS, SCHEDULE_TYPES, SCHEDULE_TYPE_LABELS, applySchedulePlan, buildMissedOptions,
  buildAdaptiveWeekPlan, findMissedSessions, normalizeSchedulePreferences, previewSchedulePlan,
  readSchedulePreferences, schedulingSummary, suggestMissedPlan, writeSchedulePreferences,
  restoreAdaptiveScheduleSnapshot,
} from './adaptive.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';
import { showUndo } from '../ui/undo-bar.js';

const DAY_LABELS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

function refreshViews() {
  try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch { /* ignore */ }
  try { document.dispatchEvent(new Event('app:storage-loaded')); } catch { /* ignore */ }
}

function statusLabel(slot) {
  if (slot.skipped) return 'Skipped';
  if (slot.status === 'finished') return 'Finished';
  if (slot.status === 'in_progress') return 'Unfinished';
  if (slot.status === 'missed') return 'Missed';
  return 'Planned';
}

function changesHTML(changes, { editable = false } = {}) {
  if (!changes?.length) return '<p class="feat-note">No date changes.</p>';
  return `<ul class="feat-list">${changes.map((change, index) => {
    const when = change.to
      ? `${escapeHtml(change.from || '—')} → ${editable && change.kind === 'move'
        ? `<input type="date" class="feat-input feat-input--inline" data-sched-change-date="${index}" value="${escapeHtml(change.to)}" aria-label="New date for ${escapeHtml(change.title || change.day)}">`
        : escapeHtml(change.to)}`
      : `${escapeHtml(change.from || '')} · skipped`;
    return `<li class="feat-list__row"><span><strong>${escapeHtml(change.title || change.day || '')}</strong> · ${when}</span><small>${escapeHtml(change.reason || '')}</small></li>`;
  }).join('')}</ul>`;
}

/**
 * @param {{ onResumeDay?: (day: string) => any, initialSessionKey?: string|null }} [options]
 */
export function openScheduleSheet(options = {}) {
  const state = appState;
  if (!state) return false;
  const program = getProgramById(state.activeProgramId);
  const today = localDayKey(new Date());
  let prefsDraft = readSchedulePreferences(state);
  let pendingCommitments = prefsDraft.fixedCommitments.map((entry) => ({ ...entry }));
  let selectedKey = options.initialSessionKey || null;
  let selectedTarget = null;
  let selectedOptionId = null;
  let feedback = '';

  const buildModel = () => {
    const missed = findMissedSessions({ state, program, today });
    const sessionList = [
      ...missed.unfinished.map((session) => ({ ...session, kind: 'unfinished', key: `u:${session.weekKey}:${session.day}` })),
      ...missed.sessions.map((session) => ({ ...session, kind: 'missed', key: `m:${session.weekKey}:${session.day}` })),
    ];
    if (!selectedKey || !sessionList.some((session) => session.key === selectedKey)) {
      selectedKey = sessionList[0]?.key || null;
      selectedOptionId = null;
      selectedTarget = null;
    }
    const selectedSession = sessionList.find((session) => session.key === selectedKey) || null;
    const optionsList = selectedSession ? buildMissedOptions({ state, program, session: selectedSession, today }) : [];
    if (optionsList.length && (!selectedOptionId || !optionsList.some((entry) => entry.id === selectedOptionId && entry.available))) {
      const suggestion = suggestMissedPlan({ state, program, session: selectedSession, today });
      selectedOptionId = suggestion?.optionId || optionsList.find((entry) => entry.available)?.id || null;
      selectedTarget = null;
    }
    const selectedOption = optionsList.find((entry) => entry.id === selectedOptionId) || null;
    let adjustments = [];
    if (selectedOption) {
      if (selectedOption.id === 'move-date') {
        if (!selectedTarget || !selectedOption.targets?.some((entry) => entry.date === selectedTarget)) {
          selectedTarget = selectedOption.targets?.[0]?.date || null;
        }
        if (selectedTarget) {
          adjustments = [{
            day: selectedSession.day, weekKey: selectedSession.weekKey, weekStart: selectedSession.weekStart,
            action: 'move', date: selectedTarget, from: selectedSession.date,
            reason: 'Moved to a chosen free training day',
          }];
        }
      } else {
        adjustments = (selectedOption.adjustments || []).map((entry) => ({ ...entry }));
      }
    }
    const preview = adjustments.length
      ? previewSchedulePlan({ state, program, adjustments, today })
      : selectedOption?.preview || null;
    const plan = buildAdaptiveWeekPlan({ state, program, today, prefs: prefsDraft });
    return { missed, sessionList, selectedSession, optionsList, selectedOption, adjustments, preview, plan };
  };

  const renderBody = () => {
    const { sessionList, selectedSession, optionsList, selectedOption, preview, plan } = buildModel();
    const prefsHTML = `
      <details class="feat-details"${sessionList.length === 0 ? ' open' : ''}>
        <summary><span>Schedule preferences</span><small>${escapeHtml(schedulingSummary(state))}</small></summary>
        <div class="feat-section">
          <label class="feat-field"><span>Schedule type</span>
            <select id="schedType" class="feat-input" aria-label="Schedule type">
              ${SCHEDULE_TYPES.map((type) => `<option value="${type}"${prefsDraft.scheduleType === type ? ' selected' : ''}>${escapeHtml(SCHEDULE_TYPE_LABELS[type])}</option>`).join('')}
            </select>
          </label>
          <p class="feat-note">Fixed runs and commitments always stay anchored; rotating/flexible placement guides suggestions and never moves history.</p>
          <p class="feat-label">Preferred training days</p>
          <div class="feat-day-grid" role="group" aria-label="Preferred training days">
            ${SCHEDULE_DAYS.map((day) => `<label class="feat-check"><input type="checkbox" data-sched-pref="preferredDays" value="${day}"${prefsDraft.preferredDays.includes(day) ? ' checked' : ''}><span>${DAY_LABELS[day]}</span></label>`).join('')}
          </div>
          <p class="feat-label">Unavailable days</p>
          <div class="feat-day-grid" role="group" aria-label="Unavailable days">
            ${SCHEDULE_DAYS.map((day) => `<label class="feat-check"><input type="checkbox" data-sched-pref="unavailableDays" value="${day}"${prefsDraft.unavailableDays.includes(day) ? ' checked' : ''}><span>${DAY_LABELS[day]}</span></label>`).join('')}
          </div>
          <p class="feat-label">Optional recovery days</p>
          <div class="feat-day-grid" role="group" aria-label="Optional recovery days">
            ${SCHEDULE_DAYS.map((day) => `<label class="feat-check"><input type="checkbox" data-sched-pref="recoveryDays" value="${day}"${prefsDraft.recoveryDays.includes(day) ? ' checked' : ''}><span>${DAY_LABELS[day]}</span></label>`).join('')}
          </div>
          <div class="feat-commitments">
            <p class="feat-label">Fixed commitments</p>
            ${pendingCommitments.length
              ? `<ul class="feat-list">${pendingCommitments.map((entry) => `<li class="feat-list__row"><span><strong>${escapeHtml(DAY_LABELS[entry.day] || entry.day)}</strong> · ${escapeHtml(entry.label)}</span><button type="button" class="feat-btn feat-btn--ghost feat-btn--small" data-sheet-action="remove-commitment" data-id="${escapeHtml(entry.id)}">Remove</button></li>`).join('')}</ul>`
              : '<p class="feat-note">No fixed commitments yet. Programmed runs are treated as fixed automatically.</p>'}
            <div class="feat-inline-row">
              <select id="schedCommitDay" class="feat-input" aria-label="Commitment day">${SCHEDULE_DAYS.map((day) => `<option value="${day}">${DAY_LABELS[day]}</option>`).join('')}</select>
              <input id="schedCommitLabel" class="feat-input" type="text" maxlength="60" placeholder="e.g. Weekend race / work shift" aria-label="Fixed commitment label">
              <button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="add-commitment">Add</button>
            </div>
          </div>
          <button type="button" class="feat-btn feat-btn--primary" data-sheet-action="save-prefs">Save schedule preferences</button>
        </div>
      </details>`;

    const weekHTML = `
      <div class="feat-section">
        <div class="feat-section__head"><h3>This week</h3><span class="feat-pill">Week ${plan.weekNumber}</span></div>
        ${plan.slots.length ? `<ul class="feat-schedule-list">${plan.slots.map((slot) => `
          <li class="feat-schedule-row feat-schedule-row--${escapeHtml(slot.status)}">
            <span class="feat-schedule-row__day">${escapeHtml(DAY_LABELS[slot.day] || slot.day)}</span>
            <span class="feat-schedule-row__main"><strong>${escapeHtml(slot.title)}</strong><small>${escapeHtml(slot.date || '')}${slot.fixed ? ' · Fixed' : ' · Flexible'}${slot.unavailable ? ' · Unavailable' : ''}${slot.recovery ? ' · Recovery' : ''}</small></span>
            <span class="feat-pill feat-pill--${escapeHtml(slot.status)}">${statusLabel(slot)}</span>
          </li>`).join('')}</ul>` : '<p class="feat-note">No sessions are defined for this programme week.</p>'}
        ${plan.conflicts.length ? `<div class="feat-warning" role="note">${plan.conflicts.map((conflict) => `<p>${escapeHtml(conflict.message)}</p>`).join('')}</div>` : ''}
      </div>`;

    const missedHTML = sessionList.length
      ? `<div class="feat-section">
          <div class="feat-section__head"><h3>Needs attention</h3><span class="feat-pill">${sessionList.length}</span></div>
          <div class="feat-chip-row" role="group" aria-label="Missed sessions">
            ${sessionList.map((session) => `<button type="button" class="feat-choice${session.key === selectedKey ? ' is-active' : ''}" data-sheet-action="select-session" data-key="${escapeHtml(session.key)}" aria-pressed="${session.key === selectedKey}">
              <strong>${escapeHtml(session.title)}</strong><small>${escapeHtml(DAY_LABELS[session.day] || session.day)} ${escapeHtml(session.date || '')}${session.kind === 'unfinished' ? ' · unfinished' : ` · ${session.daysMissed}d missed`}</small>
            </button>`).join('')}
          </div>
          ${selectedSession ? `<div class="feat-option-list" role="group" aria-label="Options for ${escapeHtml(selectedSession.title)}">
            ${optionsList.map((option) => `<button type="button" class="feat-option${option.id === selectedOptionId ? ' is-active' : ''}" data-sheet-action="select-option" data-option="${escapeHtml(option.id)}" ${option.available ? '' : 'disabled'} aria-pressed="${option.id === selectedOptionId}">
              <strong>${escapeHtml(option.label)}</strong>
              <small>${escapeHtml(option.available ? (option.preview?.summary || '') : (option.disabledReason || 'Unavailable'))}</small>
            </button>`).join('')}
          </div>` : ''}
          ${selectedSession && selectedOption?.id === 'move-date' && selectedOption.available ? `<div class="feat-subsection">
            <p class="feat-label">Choose a free date</p>
            <div class="feat-chip-row">${(selectedOption.targets || []).map((target) => `<button type="button" class="feat-chip${target.date === selectedTarget ? ' is-active' : ''}" data-sheet-action="choose-target" data-date="${escapeHtml(target.date)}" aria-pressed="${target.date === selectedTarget}">
              ${escapeHtml(target.date)}${target.onRecovery ? ' · recovery' : ''}${target.fixedCommitment ? ` · ${escapeHtml(target.fixedCommitment)}` : ''}
            </button>`).join('')}</div>
          </div>` : ''}
          ${selectedSession && selectedOption?.id === 'resume' ? `<div class="feat-actions-row">
            <button type="button" class="feat-btn feat-btn--primary" data-sheet-action="resume-session" data-day="${escapeHtml(selectedSession.day)}">Continue workout</button>
          </div>` : ''}
          ${selectedSession && selectedOption && selectedOption.id !== 'resume' ? `
            <div class="feat-preview" role="status">
              <h4>Preview</h4>
              <p>${escapeHtml(preview?.summary || '')}</p>
              ${preview?.changes?.length ? changesHTML(preview.changes, { editable: true }) : ''}
              ${preview?.notes?.length ? `<ul class="feat-bullets">${preview.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>` : ''}
              ${preview?.warnings?.length ? `<div class="feat-warning" role="note">${preview.warnings.map((warning) => `<p>${escapeHtml(warning)}</p>`).join('')}</div>` : ''}
              ${preview?.preservesHistory ? '<p class="feat-note">Logged sets, completed sessions, active programme identity, progression and deload state are untouched.</p>' : ''}
            </div>
            <div class="feat-actions-row">
              <button type="button" class="feat-btn feat-btn--primary" data-sheet-action="apply-plan" data-option="${escapeHtml(selectedOption.id)}" ${selectedOption.id === 'continue' || preview?.impossible ? 'disabled' : ''}>${selectedOption.id === 'continue' ? 'Keep schedule' : 'Apply change'}</button>
            </div>` : ''}
        </div>`
      : `<div class="feat-section"><p class="feat-note">No missed or unfinished sessions in your current week. Fixed runs and commitments stay anchored.</p></div>`;

    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      ${missedHTML}
      ${weekHTML}
      ${prefsHTML}
      <p class="feat-note">Nothing is rescheduled automatically. Missed sessions never advance progression.</p>`;
  };

  let api = null;
  const readPrefsFromForm = () => {
    const current = readSchedulePreferences(state);
    const scheduleType = /** @type {HTMLSelectElement|null} */ (api?.root.querySelector('#schedType'))?.value || current.scheduleType;
    const readDays = (field) => [...(api?.root.querySelectorAll(`[data-sched-pref="${field}"]:checked`) || [])]
      .map((input) => input.getAttribute('value') || '');
    return normalizeSchedulePreferences({
      ...current,
      scheduleType,
      preferredDays: readDays('preferredDays'),
      unavailableDays: readDays('unavailableDays'),
      recoveryDays: readDays('recoveryDays'),
      fixedCommitments: pendingCommitments,
    });
  };
  const rerender = () => { if (api) api.setBody(renderBody()); };

  api = openFeatureSheet({
    key: 'schedule',
    title: 'Schedule & missed sessions',
    eyebrow: 'Adaptive scheduling',
    intro: 'Plan around real life. Preview every change before it applies; history is never rewritten.',
    bodyHTML: renderBody(),
    footerHTML: '<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="close">Close</button>',
    onAction(sheetAction, control) {
      if (sheetAction === 'close') { closeFeatureSheet('schedule'); return; }
      if (sheetAction === 'remove-commitment') {
        prefsDraft = readPrefsFromForm();
        pendingCommitments = pendingCommitments.filter((entry) => entry.id !== control.getAttribute('data-id'));
        prefsDraft = { ...prefsDraft, fixedCommitments: pendingCommitments };
        feedback = '';
        rerender();
        return;
      }
      if (sheetAction === 'add-commitment') {
        prefsDraft = readPrefsFromForm();
        const day = /** @type {HTMLSelectElement|null} */ (api.root.querySelector('#schedCommitDay'))?.value || 'sat';
        const label = (/** @type {HTMLInputElement|null} */ (api.root.querySelector('#schedCommitLabel')))?.value || '';
        if (!label.trim()) { feedback = 'Add a short label for the fixed commitment.'; rerender(); return; }
        if (pendingCommitments.length >= 12) { feedback = 'Up to 12 fixed commitments are supported.'; rerender(); return; }
        pendingCommitments.push({ id: `cm_${day}_${Date.now().toString(36)}`, day, label: label.trim().slice(0, 60) });
        prefsDraft = { ...prefsDraft, fixedCommitments: pendingCommitments };
        feedback = '';
        rerender();
        return;
      }
      if (sheetAction === 'save-prefs') {
        const next = readPrefsFromForm();
        const previousPrefs = JSON.parse(JSON.stringify(state.settings?.schedulePreferences || {}));
        writeSchedulePreferences(state, next);
        saveStateToLocalStorage(true).then((ok) => {
          if (ok === false) {
            if (state.settings) state.settings.schedulePreferences = previousPrefs;
            showToast('Could not save schedule preferences', true);
            return;
          }
          feedback = 'Schedule preferences saved. Sessions stay suggestions until you apply a change.';
          prefsDraft = next;
          refreshViews();
          rerender();
        });
        return;
      }
      if (sheetAction === 'select-session') {
        const nextKey = control.getAttribute('data-key') || selectedKey;
        if (nextKey !== selectedKey) { selectedKey = nextKey; selectedOptionId = null; selectedTarget = null; }
        feedback = '';
        rerender();
        return;
      }
      if (sheetAction === 'select-option') {
        selectedOptionId = control.getAttribute('data-option') || selectedOptionId;
        selectedTarget = null;
        feedback = '';
        rerender();
        return;
      }
      if (sheetAction === 'choose-target') {
        selectedTarget = control.getAttribute('data-date') || selectedTarget;
        feedback = '';
        rerender();
        return;
      }
      if (sheetAction === 'resume-session') {
        const day = control.getAttribute('data-day');
        closeFeatureSheet('schedule');
        if (day && typeof options.onResumeDay === 'function') options.onResumeDay(day);
        else if (day) {
          try { document.dispatchEvent(new CustomEvent('app:resume-workout-day', { detail: { day } })); } catch { /* ignore */ }
        }
        return;
      }
      if (sheetAction === 'apply-plan') {
        const model = buildModel();
        if (!model.selectedSession || !model.selectedOption) return;
        const finalAdjustments = model.adjustments.map((entry) => ({ ...entry }));
        api.root.querySelectorAll('[data-sched-change-date]').forEach((input) => {
          const index = Number(input.getAttribute('data-sched-change-date'));
          const value = /** @type {HTMLInputElement} */ (input).value;
          if (!Number.isFinite(index) || !value) return;
          const change = model.preview?.changes?.[index];
          if (!change) return;
          const target = finalAdjustments.find((entry) => entry.day === change.day
            && (entry.weekKey == null || String(entry.weekKey) === String(change.weekNumber))
            && String(entry.action) === 'move');
          if (target) target.date = value;
        });
        if (model.selectedOption.id === 'continue') return;
        const result = applySchedulePlan(state, program, { adjustments: finalAdjustments, today });
        if (!result.ok) {
          if (result.snapshot) restoreAdaptiveScheduleSnapshot(state, result.snapshot);
          feedback = result.reason || 'That schedule change could not be applied.';
          rerender();
          return;
        }
        saveStateToLocalStorage(true).then((ok) => {
          if (ok === false) {
            restoreAdaptiveScheduleSnapshot(state, result.snapshot);
            showToast('Could not save the schedule change', true);
            feedback = 'That schedule change could not be saved. Nothing was changed.';
            rerender();
            return;
          }
          refreshViews();
          closeFeatureSheet('schedule');
          showToast(result.preview.summary);
          showUndo('Schedule changed', () => {
            restoreAdaptiveScheduleSnapshot(state, result.snapshot);
            saveStateToLocalStorage(true);
            refreshViews();
          });
        });
      }
    },
  });
  return !!api;
}
