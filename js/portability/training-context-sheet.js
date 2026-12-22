// @ts-check
// =============================================================================
// TRAINING CONTEXT SHEET (js/portability/training-context-sheet.js)
//
// Settings → Data & backup → Training context & AI brief. A managed modal that
// lets the athlete choose a date range, compact/detailed output and inclusion
// groups, then download JSON or a deterministic Markdown brief, copy the brief,
// copy a programme-request prompt, or copy/download the returned-plan schema
// and example. Everything is local and offline; no network or AI call is made.
// =============================================================================
import { openManagedModal, closeManagedModal } from '../ui/modal-stack.js';
import { saveTextExport, exportResultMessage } from './export-service.js';
import { copyTextToClipboard } from '../ui/clipboard.js';
import { showToast } from '../toast.js';
import { addDaysISO, todayKey } from '../dates.js';
import {
  CONTEXT_INCLUDE_GROUPS, CONTEXT_MAX_RANGE_DAYS, CONTEXT_RANGE_PRESETS,
  buildTrainingContext, buildTrainingContextMarkdown, trainingContextFilename,
} from './training-context.js';
import {
  PLAN_RESPONSE_JSON_SCHEMA, buildPlanResponseExample, buildProgrammeRequestPrompt, planExchangeFilename,
} from './programme-exchange.js';

let _activeOverlay = null;

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function isoDaysBefore(todayISO, days) {
  return addDaysISO(todayISO, -days);
}

/**
 * Open the training context options sheet.
 * @param {{ state: any, program?: any, todayISO?: string }} context
 */
export function openTrainingContextSheet(context) {
  if (!context?.state) return;
  if (_activeOverlay) {
    closeManagedModal(_activeOverlay);
    _activeOverlay.remove();
    _activeOverlay = null;
  }
  const today = todayKey();
  const contextToday = context.todayISO || today;
  const overlay = document.createElement('div');
  overlay.className = 'cmodal-overlay training-context-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Training context and AI brief');
  overlay.innerHTML = `
    <div class="cmodal training-context-sheet">
      <div class="cmodal__title">Training context &amp; AI brief</div>
      <p class="cmodal__msg">Offline export for an external coach or AI. No name, routes, photos, health records or account data is included. Nothing is sent anywhere from this app.</p>
      <div class="training-context-grid">
        <label class="training-context-field"><span>Output detail</span>
          <select id="trainingContextDetail" class="training-context-select" aria-label="Output detail">
            <option value="compact">Compact</option>
            <option value="detailed">Detailed</option>
          </select>
        </label>
        <label class="training-context-field"><span>Date range</span>
          <select id="trainingContextRange" class="training-context-select" aria-label="Date range">
            ${CONTEXT_RANGE_PRESETS.map((preset) => `<option value="${esc(preset.id)}"${preset.id === '8w' ? ' selected' : ''}>${esc(preset.label)}</option>`).join('')}
          </select>
        </label>
        <p class="training-context-hint">Compact gives totals and working sets; Detailed adds conventions, sides and estimates.</p>
      </div>
      <div id="trainingContextCustomRange" class="training-context-custom" hidden>
        <label class="training-context-field"><span>From</span>
          <input id="trainingContextFrom" class="training-context-select" type="date" value="${esc(isoDaysBefore(contextToday, 55))}" max="${esc(contextToday)}" aria-label="Custom range start">
        </label>
        <label class="training-context-field"><span>To</span>
          <input id="trainingContextTo" class="training-context-select" type="date" value="${esc(contextToday)}" max="${esc(contextToday)}" aria-label="Custom range end">
        </label>
        <p class="training-context-hint">Up to ${CONTEXT_MAX_RANGE_DAYS} days, inclusive.</p>
      </div>
      <p id="trainingContextRangeError" class="training-context-error" role="alert" hidden></p>
      <fieldset class="training-context-fieldset">
        <legend>Include</legend>
        <div class="training-context-checks">
          ${CONTEXT_INCLUDE_GROUPS.map((group) => `<label class="training-context-check"><input type="checkbox" data-tc-include="${esc(group.id)}" ${group.id === 'notes' ? '' : 'checked'}> <span>${esc(group.label)}</span></label>`).join('')}
        </div>
      </fieldset>
      <label class="training-context-field"><span>Brief format</span>
        <select id="trainingContextFormat" class="training-context-select" aria-label="Brief format">
          <option value="json">JSON (.json)</option>
          <option value="markdown">Markdown brief (.md)</option>
        </select>
      </label>
      <p id="trainingContextStatus" class="training-context-status" role="status" aria-live="polite">Choose options, then download or copy.</p>
      <div class="training-context-actions">
        <button type="button" class="cmodal__btn cmodal__btn--ok" data-tc-action="export-context">Download context</button>
        <button type="button" class="cmodal__btn" data-tc-action="copy-brief">Copy brief</button>
        <button type="button" class="cmodal__btn" data-tc-action="copy-prompt">Copy AI programme prompt</button>
      </div>
      <details class="training-context-details">
        <summary>Returned programme JSON Schema &amp; example</summary>
        <p class="training-context-hint">For returned <code>openhybrid-plan</code> v2 content. Paste the JSON into Plans → + → Paste plan JSON; it is previewed, saved to My Plans only after confirmation, and never activated automatically.</p>
        <div class="training-context-actions">
          <button type="button" class="cmodal__btn" data-tc-action="copy-schema">Copy plan schema</button>
          <button type="button" class="cmodal__btn" data-tc-action="export-schema">Download plan schema</button>
          <button type="button" class="cmodal__btn" data-tc-action="copy-example">Copy example plan</button>
          <button type="button" class="cmodal__btn" data-tc-action="export-example">Download example plan</button>
        </div>
      </details>
      <div class="cmodal__row">
        <button type="button" class="cmodal__btn cmodal__btn--cancel" data-cm="cancel">Close</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  _activeOverlay = overlay;

  const close = () => {
    if (_activeOverlay === overlay) _activeOverlay = null;
    closeManagedModal(overlay);
    overlay.remove();
  };

  const status = /** @type {HTMLElement|null} */ (overlay.querySelector('#trainingContextStatus'));
  const rangeError = /** @type {HTMLElement|null} */ (overlay.querySelector('#trainingContextRangeError'));
  const customRange = /** @type {HTMLElement|null} */ (overlay.querySelector('#trainingContextCustomRange'));
  const rangeSelect = /** @type {HTMLSelectElement|null} */ (overlay.querySelector('#trainingContextRange'));

  const setStatus = (message, isError = false) => {
    if (!status) return;
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  };

  const readOptions = () => {
    /** @type {'compact'|'detailed'} */
    const detail = /** @type {HTMLSelectElement|null} */ (overlay.querySelector('#trainingContextDetail'))?.value === 'detailed'
      ? 'detailed' : 'compact';
    /** @type {Record<string, boolean>} */
    const include = {};
    overlay.querySelectorAll('[data-tc-include]').forEach((node) => {
      const input = /** @type {HTMLInputElement} */ (node);
      const id = input.getAttribute('data-tc-include');
      if (id) include[id] = input.checked === true;
    });
    const preset = CONTEXT_RANGE_PRESETS.find((item) => item.id === rangeSelect?.value) || CONTEXT_RANGE_PRESETS[1];
    const options = { detail, include, todayISO: contextToday };
    if (preset.id === 'custom') {
      const fromISO = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#trainingContextFrom'))?.value || '';
      const toISO = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#trainingContextTo'))?.value || '';
      if (rangeError) {
        rangeError.hidden = true;
        rangeError.textContent = '';
      }
      try {
        const probe = buildTrainingContext(context.state, {
          ...options,
          fromISO, toISO,
          program: context.program,
        });
        if (probe.format !== 'openhybrid-training-context') throw new Error('invalid');
      } catch (error) {
        const message = error instanceof Error && /limited/.test(error.message)
          ? `Choose a range of at most ${CONTEXT_MAX_RANGE_DAYS} days.`
          : 'Choose a valid start date on or before the end date.';
        if (rangeError) {
          rangeError.textContent = message;
          rangeError.hidden = false;
        }
        return null;
      }
      options.fromISO = fromISO;
      options.toISO = toISO;
    } else {
      options.weeks = /** @type {number} */ (preset.weeks);
      if (rangeError) {
        rangeError.hidden = true;
        rangeError.textContent = '';
      }
    }
    return options;
  };

  const buildContext = () => {
    const options = readOptions();
    if (!options) return null;
    try {
      return {
        context: buildTrainingContext(context.state, { ...options, program: context.program }),
        format: /** @type {'markdown'|'json'} */ (/** @type {HTMLSelectElement|null} */ (overlay.querySelector('#trainingContextFormat'))?.value === 'markdown'
          ? 'markdown' : 'json'),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'That range could not be used.';
      setStatus(message, true);
      return null;
    }
  };

  const copy = async (text, label) => {
    const ok = await copyTextToClipboard(text);
    setStatus(ok ? `${label} copied.` : 'Could not copy to the clipboard. Download the file instead.', !ok);
  };

  const exportFile = async ({ filename, content, mime, label }) => {
    const result = await saveTextExport({ filename, content, mime });
    const message = exportResultMessage(result, label);
    setStatus(message.message, message.error);
    showToast(message.message, message.error);
  };

  overlay.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('[data-cm="cancel"]')) {
      close();
      return;
    }
    const trigger = target.closest('[data-tc-action]');
    if (!trigger) return;
    const action = trigger.getAttribute('data-tc-action');
    if (action === 'export-context') {
      const built = buildContext();
      if (!built) return;
      const content = built.format === 'markdown'
        ? buildTrainingContextMarkdown(built.context)
        : JSON.stringify(built.context, null, 2);
      void exportFile({
        filename: trainingContextFilename(contextToday, { format: built.format }),
        content,
        mime: built.format === 'markdown' ? 'text/markdown' : 'application/json',
        label: 'Training context',
      });
      return;
    }
    if (action === 'copy-brief') {
      const built = buildContext();
      if (!built) return;
      const content = built.format === 'markdown'
        ? buildTrainingContextMarkdown(built.context)
        : JSON.stringify(built.context, null, 2);
      void copy(content, built.format === 'markdown' ? 'Markdown brief' : 'JSON context');
      return;
    }
    if (action === 'copy-prompt') {
      const built = buildContext();
      if (!built) return;
      void copy(
        buildProgrammeRequestPrompt(built.context, { format: built.format }),
        'AI programme prompt',
      );
      return;
    }
    if (action === 'copy-schema') {
      void copy(JSON.stringify(PLAN_RESPONSE_JSON_SCHEMA, null, 2), 'Plan schema');
      return;
    }
    if (action === 'export-schema') {
      void exportFile({
        filename: planExchangeFilename(contextToday, 'schema'),
        content: JSON.stringify(PLAN_RESPONSE_JSON_SCHEMA, null, 2),
        mime: 'application/json',
        label: 'Plan schema',
      });
      return;
    }
    if (action === 'copy-example') {
      void copy(JSON.stringify(buildPlanResponseExample(), null, 2), 'Example plan');
      return;
    }
    if (action === 'export-example') {
      void exportFile({
        filename: planExchangeFilename(contextToday, 'example'),
        content: JSON.stringify(buildPlanResponseExample(), null, 2),
        mime: 'application/json',
        label: 'Example plan',
      });
    }
  });
  overlay.addEventListener('change', (event) => {
    const target = /** @type {HTMLInputElement|HTMLSelectElement|null} */ (event.target);
    if (target?.id === 'trainingContextRange') {
      if (customRange) customRange.hidden = target.value !== 'custom';
      if (rangeError) rangeError.hidden = true;
    }
  });
  overlay.addEventListener('keydown', (event) => {
    if (/** @type {KeyboardEvent} */ (event).key === 'Escape') close();
  });

  openManagedModal(overlay, {
    initialFocus: '#trainingContextDetail',
    onRequestClose: close,
  });
}
