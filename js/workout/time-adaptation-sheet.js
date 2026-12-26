// =============================================================================
// FIT-TO-TIME SHEET (js/workout/time-adaptation-sheet.js)
//
// "Adjust workout / I have N minutes": optional duration presets and custom
// entry, live before/after estimate, priorities/pins, supersets, preview and
// explicit Apply / Edit alternatives / Cancel. Completed sets are never touched.
// =============================================================================
import { appState, saveStateToLocalStorage, showToast, selectedDay, getProgramById, activeTab } from '../state.js';
import { escapeHtml } from '../util.js';
import {
  applyTimeAdaptation, buildTimeAdaptation, hasTimeAdaptation, MIN_AVAILABLE_MINUTES,
  MAX_AVAILABLE_MINUTES, normalizeAvailableMinutes, restoreOriginalRemaining,
  restoreTimeAdaptationSnapshot, TIME_PRESET_MINUTES,
} from './time-adaptation.js';
import { activeWorkoutDay, activeWorkoutWeekKey } from './one-off-session.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';
import { showUndo } from '../ui/undo-bar.js';
import { scheduledDayForDate } from '../schedule/week.js';
import { localDayKey } from '../dates.js';

function refreshViews() {
  try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch { /* ignore */ }
  try { document.dispatchEvent(new Event('app:storage-loaded')); } catch { /* ignore */ }
}

export function openTimeAdaptationSheet() {
  const state = appState;
  if (!state) return false;
  const program = getProgramById(state.activeProgramId);
  const weekKey = activeWorkoutWeekKey(state);
  const todayISO = localDayKey(new Date());
  // Before a workout is open, target today's scheduled session (or the
  // selected day when viewing a specific day in the cockpit).
  const scheduledDay = scheduledDayForDate(state, program, todayISO)?.day;
  const cockpitActive = activeTab === 'workout' && document.getElementById('view-workout')?.classList.contains('active');
  const day = activeWorkoutDay(state, cockpitActive ? (selectedDay || 'mon') : (scheduledDay || selectedDay || 'mon'));
  const weekData = state.weeks?.[weekKey];
  if (!weekData?.lifts?.[day]) {
    showToast('Open a workout to adjust it', true);
    return false;
  }
  let minutes = 30;
  let pinned = [];
  let includeSupersets = false;
  let feedback = '';

  const compute = () => buildTimeAdaptation({
    state, program, weekKey, day, availableMinutes: minutes, pinned, includeSupersets,
  });

  const renderBody = () => {
    const adaptation = compute();
    const before = adaptation.before;
    const after = adaptation.after || before;
    const optionButtons = TIME_PRESET_MINUTES.map((value) => `<button type="button" class="feat-chip${minutes === value ? ' is-active' : ''}" data-sheet-action="set-minutes" data-minutes="${value}" aria-pressed="${minutes === value}">${value} min</button>`).join('');
    const exerciseList = (before?.exercises || []).map((exercise) => `
      <label class="feat-check feat-check--row">
        <input type="checkbox" data-fit-pin value="${escapeHtml(exercise.name)}"${pinned.includes(exercise.name) ? ' checked' : ''}>
        <span><strong>${escapeHtml(exercise.name)}</strong><small>${exercise.remainingSets} set${exercise.remainingSets === 1 ? '' : 's'} left · ~${exercise.estimatedRemainingMinutes} min · ${exercise.pinned ? 'pinned' : exercise.compound ? 'compound' : 'accessory'}${exercise.completedSets ? ` · ${exercise.completedSets} completed` : ''}</small></span>
      </label>`).join('');
    const changes = adaptation.feasible && !adaptation.unnecessary ? adaptation.changes || [] : [];
    const changeRows = changes.map((change) => {
      if (change.type === 'remove-exercise') return `<li class="feat-list__row"><span><strong>Remove ${escapeHtml(change.liftName)}</strong> · ${escapeHtml(change.reason)}</span></li>`;
      if (change.type === 'reduce-sets') return `<li class="feat-list__row"><span><strong>${escapeHtml(change.liftName)}</strong> · sets ${change.from} → ${change.to} <small>${escapeHtml(change.reason)}</small></span></li>`;
      if (change.type === 'superset') return `<li class="feat-list__row"><span><strong>Superset ${escapeHtml(change.members.join(' + '))}</strong> · saves ~${change.savingMinutes} min <small>${escapeHtml(change.reason)}</small></span></li>`;
      if (change.type === 'reorder') return `<li class="feat-list__row"><span><strong>Order</strong> · priority first <small>${escapeHtml(change.reason)}</small></span></li>`;
      return '';
    }).filter(Boolean).join('');
    const retained = adaptation.feasible && !adaptation.unnecessary ? adaptation.retained || [] : before?.exercises.filter((e) => e.remainingSets > 0).map((e) => e.name) || [];
    const removed = adaptation.removed || [];
    const setsReduced = adaptation.setsReduced || [];
    const adaptationRecord = hasTimeAdaptation(state, weekKey, day);
    return `
      ${feedback ? `<div class="feat-banner" role="status">${escapeHtml(feedback)}</div>` : ''}
      ${adaptationRecord ? `<div class="feat-section feat-section--quiet"><p class="feat-note">This workout is already adjusted. You can restore the original remaining workout without losing completed sets.</p><button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="restore-original">Restore original remaining workout</button></div>` : ''}
      <div class="feat-section">
        <div class="feat-section__head"><h3>Available time</h3><span class="feat-pill">${escapeHtml(before?.title || 'Workout')}</span></div>
        <div class="feat-chip-row" role="group" aria-label="Available minutes">${optionButtons}</div>
        <div class="feat-inline-row">
          <label class="feat-field"><span>Custom minutes (${MIN_AVAILABLE_MINUTES}–${MAX_AVAILABLE_MINUTES})</span><input id="fitCustomMinutes" class="feat-input" type="number" min="${MIN_AVAILABLE_MINUTES}" max="${MAX_AVAILABLE_MINUTES}" step="1" inputmode="numeric" value="${escapeHtml(String(minutes))}" aria-label="Custom minutes"></label>
          <button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="set-custom-minutes">Set</button>
        </div>
        <label class="feat-check feat-check--row"><input type="checkbox" id="fitSupersets" ${includeSupersets ? 'checked' : ''}><span><strong>Offer compatible supersets</strong><small>Pair accessories with different primary muscles; rest stays safe.</small></span></label>
      </div>
      <div class="feat-section">
        <div class="feat-section__head"><h3>Pin exercises to keep</h3><span class="feat-pill">${pinned.length ? `${pinned.length} pinned` : 'Optional'}</span></div>
        <div class="feat-check-list">${exerciseList || '<p class="feat-note">No exercises in this session.</p>'}</div>
      </div>
      <div class="feat-preview" role="status">
        <h4>Before &amp; after</h4>
        ${before ? `<div class="feat-compare">
          <div><span>Remaining before</span><strong>~${before.remainingMinutes} min</strong><small>${before.remainingRange.min}–${before.remainingRange.max} min · ${before.remainingSets} ${before.remainingSets === 1 ? 'set' : 'sets'} left${before.completedSets ? ` · ${before.completedSets} ${before.completedSets === 1 ? 'set' : 'sets'} done kept` : ''}</small></div>
          <div><span>After adjustment</span><strong>${adaptation.feasible ? `~${after.remainingMinutes} min` : 'Not changed'}</strong><small>${adaptation.feasible ? `${after.remainingRange.min}–${after.remainingRange.max} min · available ${minutes} min` : 'Choose more time or unpin work'}</small></div>
        </div>` : ''}
        ${adaptation.unnecessary && adaptation.message ? `<p class="feat-note">${escapeHtml(adaptation.message)}</p>` : ''}
        ${!adaptation.feasible && adaptation.message ? `<div class="feat-warning" role="alert"><p>${escapeHtml(adaptation.message)}</p></div>` : ''}
        ${adaptation.feasible && !adaptation.unnecessary ? `
          ${adaptation.message ? `<p><strong>${escapeHtml(adaptation.message)}</strong></p>` : ''}
          ${changeRows ? `<ul class="feat-list">${changeRows}</ul>` : '<p class="feat-note">No changes needed.</p>'}
          <p class="feat-note">Retained: ${escapeHtml(retained.join(', ') || '—')}${removed.length ? ` · Removed: ${escapeHtml(removed.join(', '))}` : ''}${setsReduced.length ? ` · Sets reduced: ${setsReduced.length}` : ''}</p>
          ${adaptation.intentImpact ? `<p class="feat-impact feat-impact--${escapeHtml(adaptation.intentImpact.level)}">${escapeHtml(adaptation.intentImpact.summary)}</p>` : ''}
          ${(adaptation.explanation || []).length ? `<ul class="feat-bullets">${adaptation.explanation.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}
          <p class="feat-note">Completed sets, warm-ups, prescribed rest and loads are never changed; intensity is never increased to compensate.</p>
        ` : ''}
        <p class="feat-note">${escapeHtml(before?.estimateNote || 'Estimate only; actual pace varies.')}</p>
      </div>`;
  };

  const api = openFeatureSheet({
    key: 'fit-time',
    title: 'Adjust workout to time',
    eyebrow: 'Fit to time',
    intro: 'Keep the priority work and finish in the time you have. Preview everything before applying.',
    bodyHTML: renderBody(),
    footerHTML: `<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="close">Cancel</button><button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="edit-more">Edit</button><button type="button" class="feat-btn feat-btn--primary" data-sheet-action="apply">Apply</button>`,
    onChange(target) {
      if (target.matches?.('[data-fit-pin]')) {
        const name = target.getAttribute('value') || '';
        if (name) pinned = target.checked ? [...new Set([...pinned, name])] : pinned.filter((entry) => entry !== name);
        api.setBody(renderBody());
      } else if (target.id === 'fitSupersets') {
        includeSupersets = target.checked;
        api.setBody(renderBody());
      }
    },
    onAction(sheetAction, control) {
      if (sheetAction === 'close') { closeFeatureSheet('fit-time'); return; }
      if (sheetAction === 'set-minutes') {
        minutes = Number(control.getAttribute('data-minutes')) || minutes;
        feedback = '';
        api.setBody(renderBody());
        return;
      }
      if (sheetAction === 'set-custom-minutes') {
        const raw = /** @type {HTMLInputElement|null} */ (api.root.querySelector('#fitCustomMinutes'))?.value;
        const value = normalizeAvailableMinutes(raw);
        if (value == null) { feedback = `Enter between ${MIN_AVAILABLE_MINUTES} and ${MAX_AVAILABLE_MINUTES} minutes.`; api.setBody(renderBody()); return; }
        minutes = value;
        feedback = '';
        api.setBody(renderBody());
        return;
      }
      if (sheetAction === 'edit-more' || sheetAction === 'restore-original') {
        if (sheetAction === 'restore-original') {
          const restored = restoreOriginalRemaining(state, weekKey, day);
          if (!restored.ok) { feedback = restored.reason || 'Nothing to restore.'; api.setBody(renderBody()); return; }
          saveStateToLocalStorage(true).then((ok) => {
            if (ok === false) { showToast('Could not restore the original workout', true); return; }
            refreshViews();
            closeFeatureSheet('fit-time');
            showToast(restored.message);
          });
          return;
        }
        feedback = 'Adjust time or pins above, then Apply when ready.';
        api.setBody(renderBody());
        return;
      }
      if (sheetAction === 'apply') {
        const adaptation = compute();
        if (adaptation.unnecessary) {
          feedback = adaptation.message || 'No changes are needed.';
          api.setBody(renderBody());
          return;
        }
        if (!adaptation.ok || !adaptation.feasible) {
          feedback = adaptation.reason || adaptation.message || 'This time window is not realistic for the session.';
          api.setBody(renderBody());
          return;
        }
        const result = applyTimeAdaptation(state, program, weekKey, day, adaptation);
        if (!result.ok) {
          feedback = result.reason || 'Could not adjust this workout.';
          api.setBody(renderBody());
          return;
        }
        saveStateToLocalStorage(true).then((ok) => {
          if (ok === false) {
            restoreTimeAdaptationSnapshot(state, weekKey, day, result.snapshot);
            showToast('Could not save the adjusted workout', true);
            feedback = 'Nothing was changed — the device could not save.';
            api.setBody(renderBody());
            return;
          }
          refreshViews();
          closeFeatureSheet('fit-time');
          showToast(result.message);
          showUndo('Workout adjusted to available time', () => {
            restoreTimeAdaptationSnapshot(state, weekKey, day, result.snapshot);
            saveStateToLocalStorage(true);
            refreshViews();
          });
        });
      }
    },
  });

  return !!api;
}
