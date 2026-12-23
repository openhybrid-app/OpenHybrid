// =============================================================================
// RETURN AFTER A BREAK SHEET (js/workout/return-sheet.js)
//
// Optional, declinable adjustments after an extended gap. Evidence is shown in
// plain language; no medical claims or automatic programme rewrites.
// =============================================================================
import { appState, saveStateToLocalStorage, showToast, getProgramById } from '../state.js';
import { escapeHtml } from '../util.js';
import {
  analyzeReturnToTraining, applyReturnChoice, undoReturnChoice, RETURN_FEEDBACK,
  RETURN_CHOICES,
} from './return-to-training.js';
import { openFeatureSheet, closeFeatureSheet } from '../ui/feature-sheet.js';
import { showUndo } from '../ui/undo-bar.js';

function refreshViews() {
  try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch { /* ignore */ }
  try { document.dispatchEvent(new Event('app:storage-loaded')); } catch { /* ignore */ }
}

export function openReturnSheet() {
  const state = appState;
  if (!state) return false;
  const program = getProgramById(state.activeProgramId);
  let feedbackChoice = 'skip';
  let feedbackMessage = '';
  let manualWeightPct = 10;
  let manualSetsReduction = 1;

  const renderBody = () => {
    const analysis = analyzeReturnToTraining(state, { program, feedback: feedbackChoice });
    const evidence = analysis.evidence || [];
    const choices = RETURN_CHOICES.map((choice) => {
      const detail = analysis.choices.find((entry) => entry.id === choice.id)?.description || '';
      return `<button type="button" class="feat-option" data-sheet-action="choose" data-choice="${escapeHtml(choice.id)}">
        <strong>${escapeHtml(choice.label)}</strong><small>${escapeHtml(detail)}</small>
      </button>`;
    }).join('');
    const exercises = analysis.exercises?.length
      ? `<div class="feat-subsection"><p class="feat-label">Exercise-specific context</p><ul class="feat-list">${analysis.exercises.map((entry) => `<li class="feat-list__row"><span><strong>${escapeHtml(entry.name)}</strong> · ${escapeHtml(entry.note)}</span></li>`).join('')}</ul></div>`
      : '';
    return `
      ${feedbackMessage ? `<div class="feat-banner" role="status">${escapeHtml(feedbackMessage)}</div>` : ''}
      ${analysis.sufficient ? `
        <div class="feat-preview" role="status">
          <h4>Why this is suggested</h4>
          <p><strong>${escapeHtml(analysis.message)}</strong></p>
          ${evidence.length ? `<ul class="feat-bullets">${evidence.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}
          <p class="feat-note">${escapeHtml(analysis.programmePosition?.label || '')}${analysis.alreadyDeload ? ' · already a planned deload' : ''}</p>
          <p class="feat-note">This reads only dated history stored on this device. If you trained elsewhere or logged in another app, choose “Resume unchanged”. Nothing is changed until you apply a choice.</p>
        </div>
        ${exercises}
        <div class="feat-section">
          <div class="feat-section__head"><h3>How do you feel today?</h3><span class="feat-pill">Optional</span></div>
          <div class="feat-chip-row" role="group" aria-label="Today's feedback">
            ${RETURN_FEEDBACK.map((entry) => `<button type="button" class="feat-chip${feedbackChoice === entry.id ? ' is-active' : ''}" data-sheet-action="feedback" data-feedback="${entry.id}" aria-pressed="${feedbackChoice === entry.id}">${escapeHtml(entry.label)}</button>`).join('')}
          </div>
          <p class="feat-note">Recommended suggestion: ${analysis.recommended.weightPct > 0 ? `${analysis.recommended.weightPct}% lighter suggested loads` : 'no weight reduction'}${analysis.recommended.setsReduction > 0 ? `, ${analysis.recommended.setsReduction} fewer working set${analysis.recommended.setsReduction === 1 ? '' : 's'}` : ''}. This is a training heuristic, not medical advice.</p>
        </div>
        <div class="feat-section">
          <div class="feat-section__head"><h3>Choose a return option</h3></div>
          <div class="feat-option-list">${choices}</div>
        </div>
        <div class="feat-section">
          <details class="feat-details">
            <summary><span>Manual adjustment</span><small>Choose exact amounts</small></summary>
            <div class="feat-inline-row">
              <label class="feat-field"><span>Weight reduction (%)</span><input id="retWeightPct" class="feat-input" type="number" min="0" max="30" step="1" inputmode="numeric" value="${manualWeightPct}" aria-label="Weight reduction percent"></label>
              <label class="feat-field"><span>Sets reduction</span><input id="retSetsReduction" class="feat-input" type="number" min="0" max="4" step="1" inputmode="numeric" value="${manualSetsReduction}" aria-label="Sets reduction"></label>
            </div>
            <button type="button" class="feat-btn feat-btn--secondary" data-sheet-action="manual">Apply manual adjustment</button>
          </details>
        </div>
      ` : `
        <div class="feat-section">
          <p>${escapeHtml(analysis.message)}</p>
          ${analysis.lastImportedDate ? `<p class="feat-note">Most recent imported record: ${escapeHtml(analysis.lastImportedDate)}. Imported files keep their own dates and are never assumed to prove inactivity.</p>` : ''}
          ${evidence.length ? `<ul class="feat-bullets">${evidence.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}
        </div>`}`;
  };

  const api = openFeatureSheet({
    key: 'return-break',
    title: 'Returning after a break?',
    eyebrow: 'Return after a break',
    intro: 'Optional adjustments you can accept or decline. Your programme and progression stay untouched unless you apply one.',
    bodyHTML: renderBody(),
    footerHTML: '<button type="button" class="feat-btn feat-btn--ghost" data-sheet-action="close">Not now</button>',
    onChange(target) {
      if (target.id === 'retWeightPct') manualWeightPct = Math.max(0, Math.min(30, Number(target.value) || 0));
      if (target.id === 'retSetsReduction') manualSetsReduction = Math.max(0, Math.min(4, Number(target.value) || 0));
    },
    onAction(sheetAction, control) {
      if (sheetAction === 'close') { closeFeatureSheet('return-break'); return; }
      if (sheetAction === 'feedback') {
        feedbackChoice = control.getAttribute('data-feedback') || 'skip';
        api.setBody(renderBody());
        return;
      }
      const analysis = analyzeReturnToTraining(state, { program, feedback: feedbackChoice });
      if (!analysis.sufficient) return;
      const applyChoice = (choiceId) => {
        const result = applyReturnChoice(state, analysis, choiceId, {
          program,
          manualWeightPct, manualSetsReduction,
        });
        if (!result.ok) {
          feedbackMessage = result.reason || 'That option is not available right now.';
          api.setBody(renderBody());
          return;
        }
        saveStateToLocalStorage(true).then((ok) => {
          if (ok === false) {
            undoReturnChoice(state, result.snapshot);
            feedbackMessage = 'Could not save that choice. Nothing was changed.';
            api.setBody(renderBody());
            return;
          }
          refreshViews();
          closeFeatureSheet('return-break');
          showToast(result.message);
          if (result.snapshot) {
            showUndo('Return preference saved', () => {
              undoReturnChoice(state, result.snapshot);
              saveStateToLocalStorage(true);
              refreshViews();
            });
          }
        });
      };
      if (sheetAction === 'choose') {
        const choice = control.getAttribute('data-choice') || '';
        if (choice === 'resume') { applyChoice('resume'); return; }
        if (choice) applyChoice(choice);
        return;
      }
      if (sheetAction === 'manual') {
        applyChoice('manual');
      }
    },
  });
  return !!api;
}
