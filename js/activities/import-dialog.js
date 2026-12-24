// @ts-check
// =============================================================================
// FIT IMPORT PREVIEW DIALOG — one local, explicit import flow for Settings and
// cockpit watch uploads. Shows classification, duplicates and possible matches
// before anything is written; never auto-attaches; sensor streams stay local.
// =============================================================================
import { icon } from '../ui/icons.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { parseFitFiles, previewFitItems, buildFitImportPlan, commitFitImportActions, summarizeFitImportResult } from '../portability/import-fit.js';
import { activityTypeLabel, activityTypeDefinition } from './classification.js';
import { formatActivityDuration } from './recordings.js';

let _stylesInjected = false;
function ensureStyles() {
  if (_stylesInjected || typeof document === 'undefined') return;
  _stylesInjected = true;
  if (document.getElementById('fitImportStyles')) return;
  const style = document.createElement('style');
  style.id = 'fitImportStyles';
  style.textContent = `
  .fit-imp-overlay {
    position: fixed; inset: 0; z-index: 4400; display: flex; align-items: center; justify-content: center;
    padding: 16px; background: var(--overlay-scrim);
    -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
    opacity: 0; transition: opacity .18s ease;
  }
  .fit-imp-overlay.is-open { opacity: 1; }
  .fit-imp-dialog {
    width: min(100%, 640px); max-height: min(90vh, 860px); display: flex; flex-direction: column;
    border-radius: 20px; background: var(--surface-1); color: var(--text);
    border: 1px solid var(--border-strong);
    box-shadow: var(--elevation-3));
    transform: translateY(8px) scale(.985); transition: transform .18s ease;
  }
  .fit-imp-overlay.is-open .fit-imp-dialog { transform: none; }
  .fit-imp-head { padding: 20px 20px 12px; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .fit-imp-kicker { margin: 0 0 4px; font-size: .65rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--accent-text); }
  .fit-imp-title { margin: 0; font-size: 1.2rem; font-weight: 820; letter-spacing: -.025em; }
  .fit-imp-sub { margin: 6px 0 0; color: var(--text-2); font-size: .78rem; line-height: 1.45; }
  .fit-imp-close { min-width: 44px; min-height: 44px; border: 0; border-radius: 12px; background: transparent; color: var(--text-2); font: inherit; font-size: 1.1rem; cursor: pointer; }
  .fit-imp-close:hover { background: var(--surface-2); color: var(--text); }
  .fit-imp-body { overflow-y: auto; padding: 4px 20px 4px; display: grid; gap: 12px; overscroll-behavior: contain; }
  .fit-imp-item { border: 1px solid var(--divider); border-radius: 16px; padding: 14px; background: var(--surface-2); display: grid; gap: 10px; }
  .fit-imp-item--error { border-color: var(--danger-border); }
  .fit-imp-item-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .fit-imp-file { margin: 0; font-size: .86rem; font-weight: 780; overflow-wrap: anywhere; }
  .fit-imp-badge { flex: 0 0 auto; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--border-strong); font-size: .62rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--text-2); }
  .fit-imp-badge--warn { color: var(--warning-text); border-color: color-mix(in srgb, var(--warning) 45%, transparent); }
  .fit-imp-badge--type { color: var(--accent-text); }
  .fit-imp-metrics { margin: 0; display: flex; flex-wrap: wrap; gap: 6px 10px; color: var(--text-2); font-size: .76rem; font-variant-numeric: tabular-nums; }
  .fit-imp-metrics strong { color: var(--text); font-weight: 750; }
  .fit-imp-error { margin: 0; color: var(--danger-text); font-size: .78rem; font-weight: 650; line-height: 1.4; }
  .fit-imp-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .fit-imp-field { display: grid; gap: 5px; min-width: 0; }
  .fit-imp-field--wide { grid-column: 1 / -1; }
  .fit-imp-label { font-size: .63rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--text-2); }
  .fit-imp-input, .fit-imp-select {
    width: 100%; min-height: 44px; box-sizing: border-box; padding: 9px 11px; border-radius: 11px;
    border: 1px solid var(--border-strong); background: var(--surface-1);
    color: var(--text); font: inherit; font-size: .84rem; font-weight: 650; text-align: left;
  }
  .fit-imp-input:focus, .fit-imp-select:focus { outline: 2px solid var(--focus-ring); outline-offset: 1px; border-color: var(--accent); }
  .fit-imp-hint { margin: 0; color: var(--text-3); font-size: .7rem; line-height: 1.45; overflow-wrap: anywhere; }
  .fit-imp-compare-hint { color: var(--warning-text); }
  .fit-imp-warn-list { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; color: var(--warning-text); font-size: .69rem; line-height: 1.4; }
  .fit-imp-foot { padding: 12px 20px 18px; display: flex; gap: 10px; align-items: center; justify-content: flex-end; border-top: 1px solid var(--divider); }
  .fit-imp-privacy { margin: 0 auto 0 0; color: var(--text-3); font-size: .67rem; line-height: 1.35; max-width: 260px; }
  .fit-imp-btn { min-height: 48px; padding: 0 18px; border-radius: 12px; font: inherit; font-weight: 760; cursor: pointer; }
  .fit-imp-btn--ghost { background: var(--surface-2); color: var(--text); border: 1px solid var(--border-strong); }
  .fit-imp-btn--primary { background: var(--action-fill); color: var(--action-ink); border: 1px solid transparent; }
  .fit-imp-btn[disabled] { opacity: .5; cursor: default; }
  .fit-imp-busy { margin: 0; padding: 28px 20px; text-align: center; color: var(--text-2); font-size: .84rem; }
  @media (max-width: 420px) {
    .fit-imp-overlay { padding: 8px; align-items: flex-end; }
    .fit-imp-dialog { max-height: 92vh; border-radius: 18px 18px 14px 14px; }
    .fit-imp-head, .fit-imp-body, .fit-imp-foot { padding-left: 14px; padding-right: 14px; }
    .fit-imp-grid { grid-template-columns: 1fr; }
    .fit-imp-foot { flex-wrap: wrap; }
    .fit-imp-privacy { flex-basis: 100%; max-width: none; }
  }
  @media (prefers-reduced-motion: reduce) { .fit-imp-overlay, .fit-imp-dialog { transition: none !important; transform: none !important; } }
  `;
  document.head.appendChild(style);
}

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function formatDistance(meters) {
  if (meters == null || !Number.isFinite(Number(meters))) return '';
  const km = Number(meters) / 1000;
  return `${km >= 100 || km === 0 ? km.toFixed(1) : km.toFixed(2)} km`;
}

function previewMetricsHTML(recording) {
  const parts = [];
  const date = recording.localDate ? new Date(`${recording.localDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  if (date) parts.push(`<span>${esc(date)}</span>`);
  const duration = formatActivityDuration(recording.durationSec ?? recording.elapsedSec);
  if (duration && duration !== '0:00') parts.push(`<span><strong>${esc(duration)}</strong>${recording.movingSec != null && recording.elapsedSec != null && recording.durationSec != null && recording.durationSec < recording.elapsedSec ? ` moving` : ''}</span>`);
  if (!activityTypeDefinition(recording.activityType).motorized && recording.distanceM != null) parts.push(`<span>${esc(formatDistance(recording.distanceM))}</span>`);
  if (recording.avgHR != null) parts.push(`<span><strong>${Math.round(recording.avgHR)}</strong> bpm avg</span>`);
  if (recording.calories != null) parts.push(`<span>${Math.round(recording.calories)} kcal</span>`);
  if (recording.recordedSetCount) parts.push(`<span>${recording.recordedSetCount} recorded set${recording.recordedSetCount === 1 ? '' : 's'}</span>`);
  if (recording.lapCount) parts.push(`<span>${recording.lapCount} lap${recording.lapCount === 1 ? '' : 's'}</span>`);
  const samples = recording.streamSummary?.sampleCount;
  if (samples) parts.push(`<span>${samples.toLocaleString()} samples</span>`);
  if (recording.device?.model || recording.device?.productName) parts.push(`<span>${esc(recording.device.model || recording.device.productName)}</span>`);
  return parts.join('');
}

function matchHintText(item, mode) {
  if (!mode) return '';
  if (mode.startsWith('update-match:') || mode.startsWith('replace-match:')) {
    const alternate = (item.alternateMatches || [])[Number(mode.split(':')[1])];
    if (!alternate) return '';
    const reasons = {
      same_start_time: 'same start time', nearby_start_time: 'nearby start time',
      matching_duration: 'matching duration', similar_duration: 'similar duration',
      same_activity_type: 'same activity type', compatible_activity_type: 'compatible activity type',
      same_device_model: 'same device model',
    };
    const reasonText = (alternate.reasons || []).map((reason) => reasons[reason] || reason).join(' · ');
    const verb = mode.startsWith('replace-match:')
      ? 'Replacing overwrites the saved sensor stream with this file (destructive) while keeping titles, notes, logs and links.'
      : 'Updating keeps richer saved fields/channels and adds data this file supplies; saved evidence is never erased.';
    return `Match confidence: ${alternate.confidence || 'low'}${reasonText ? ` — ${reasonText}` : ''}. ${verb}`;
  }
  if (!mode.startsWith('attach:') && !mode.startsWith('enrich:')) return '';
  const match = item.matches[Number(mode.split(':')[1])];
  if (!match) return '';
  const reasons = {
    same_date: 'same date', start_time: 'matching start time', nearby_start: 'nearby start time',
    overlapping_time: 'overlapping time', similar_duration: 'similar duration', activity_type: 'same activity type',
    matching_duration: 'matching duration', set_timestamps_overlap: 'logged set times fall inside the recording',
    timestamp_unavailable: 'start time unavailable', extended_recording: 'watch stopped late',
    duration_difference: 'duration differs', conditioning_overlay: 'conditioning enriches a strength workout',
    cross_midnight: 'times overlap across midnight', start_conflict: 'start times too far apart',
    date_conflict: 'dates differ', type_conflict: 'incompatible activity types',
  };
  const reasonText = (match.reasons || []).map((reason) => reasons[reason] || reason).join(' · ');
  return `Match confidence: ${match.confidence || 'low'}${reasonText ? ` — ${reasonText}` : ''}. This keeps one History row and never adds the recording twice.`;
}

function comparisonHintText(item) {
  if (item.duplicate) {
    const comparison = item.reconciliation;
    if (!comparison) return '';
    if (comparison.conflict) {
      return 'This file conflicts with the saved recording data. Updating keeps the existing saved values and only fills gaps; replacing is destructive and requires explicitly choosing Replace. Nothing changes until you import.';
    }
    if (comparison.relation === 'existing-richer') {
      return 'The saved recording has more data (for example richer sensor channels or metrics). Updating keeps the saved evidence and never downgrades it.';
    }
    if (comparison.relation === 'incoming-richer') {
      return 'This file adds data the saved recording lacked. Updating adds it without removing existing evidence.';
    }
    if (comparison.relation === 'mixed') {
      return 'This file adds some fields but lacks others already saved. Updating keeps every existing field/channel and only adds what is new.';
    }
    return '';
  }
  const alternates = item.alternateMatches || [];
  if (alternates.length) {
    return `Possible alternate export of ${alternates.length === 1 ? 'a saved recording' : `${alternates.length} saved recordings`} from the same workout window. Nothing is merged or duplicated automatically — choose skip, update, replace or import as new.`;
  }
  return '';
}

function itemHTML(item) {
  const top = `<div class="fit-imp-item-top">
    <p class="fit-imp-file">${esc(item.fileName)}</p>
    <span class="fit-imp-badge">${item.status === 'error' ? 'Unreadable' : esc(activityTypeLabel(item.recording.activityType))}</span>
  </div>`;
  if (item.status === 'error') {
    return `<section class="fit-imp-item fit-imp-item--error" data-import-item="${esc(item.key)}">
      ${top}<p class="fit-imp-error">${esc(item.error)}</p>
    </section>`;
  }
  const rec = item.recording;
  const conflict = item.duplicate && item.reconciliation?.conflict === true;
  const badges = item.duplicate
    ? `<span class="fit-imp-badge fit-imp-badge--warn">${conflict ? 'Conflict with saved data' : 'Already imported'}</span>`
    : '';
  const alternateBadge = !item.duplicate && item.alternateMatches?.length
    ? `<span class="fit-imp-badge fit-imp-badge--warn">Possible alternate export</span>` : '';
  const matchBadge = !item.duplicate && item.matches.length
    ? `<span class="fit-imp-badge fit-imp-badge--type">${item.matches.length} possible match${item.matches.length === 1 ? '' : 'es'}</span>` : '';
  const selectedMode = item.defaultMode;
  const modeOptions = item.options.map((option) => `<option value="${esc(option.value)}"${option.value === selectedMode ? ' selected' : ''}>${esc(option.label)}</option>`).join('');
  const typeOptions = item.types.map((option) => `<option value="${esc(option.value)}"${option.value === item.selectedType ? ' selected' : ''}>${esc(option.label)}</option>`).join('');
  const titleField = item.canEditTitle
    ? `<label class="fit-imp-field fit-imp-field--wide">
        <span class="fit-imp-label">Workout name (optional)</span>
        <input class="fit-imp-input" type="text" data-import-title maxlength="160" value="${esc(item.titleValue)}" placeholder="${esc(activityTypeLabel(item.selectedType))}">
      </label>` : '';
  const warnings = item.warnings.length
    ? `<ul class="fit-imp-warn-list">${item.warnings.slice(0, 4).map((warning) => `<li>${esc(warning)}</li>`).join('')}</ul>` : '';
  const comparisonHint = comparisonHintText(item);
  const hint = matchHintText(item, selectedMode);
  return `<section class="fit-imp-item" data-import-item="${esc(item.key)}">
    ${top}
    <div class="fit-imp-item-top">${badges}${alternateBadge}${matchBadge}</div>
    <p class="fit-imp-metrics">${previewMetricsHTML(rec)}</p>
    ${item.canEditTitle && item.titleValue ? `<p class="fit-imp-hint">Recorded name: ${esc(item.titleValue)}</p>` : ''}
    <div class="fit-imp-grid">
      <label class="fit-imp-field">
        <span class="fit-imp-label">Import as</span>
        <select class="fit-imp-select" data-import-mode aria-label="How to import ${esc(item.fileName)}">${modeOptions}</select>
      </label>
      <label class="fit-imp-field">
        <span class="fit-imp-label">Activity type</span>
        <select class="fit-imp-select" data-import-type aria-label="Activity type for ${esc(item.fileName)}">${typeOptions}</select>
      </label>
      ${titleField}
    </div>
    ${comparisonHint ? `<p class="fit-imp-hint fit-imp-compare-hint" data-import-compare-hint>${esc(comparisonHint)}</p>` : ''}
    <p class="fit-imp-hint" data-import-hint${hint ? '' : ' hidden'}>${esc(hint)}</p>
    ${warnings}
  </section>`;
}

/**
 * @param {HTMLElement|Element} overlay
 * @param {any[]} items
 * @returns {Record<string, { mode: string, activityType: string, title?: string }>}
 */
function collectChoices(overlay, items) {
  /** @type {Record<string, { mode: string, activityType: string, title?: string }>} */
  const choices = {};
  for (const item of items) {
    if (item.status === 'error') continue;
    const node = overlay.querySelector(`[data-import-item="${CSS.escape(item.key)}"]`);
    if (!node) continue;
    const mode = /** @type {HTMLSelectElement|null} */ (node.querySelector('[data-import-mode]'))?.value || item.defaultMode;
    const activityType = /** @type {HTMLSelectElement|null} */ (node.querySelector('[data-import-type]'))?.value || item.selectedType;
    const titleInput = /** @type {HTMLInputElement|null} */ (node.querySelector('[data-import-title]'));
    choices[item.key] = { mode, activityType, title: titleInput ? titleInput.value : undefined };
  }
  return choices;
}

function updateImportButton(overlay, items) {
  const button = /** @type {HTMLButtonElement|null} */ (overlay.querySelector('[data-import-submit]'));
  if (!button) return;
  const choices = collectChoices(overlay, items);
  let actionable = 0;
  for (const item of items) {
    if (item.status === 'error') continue;
    const mode = choices[item.key]?.mode || item.defaultMode;
    if (mode !== 'skip') actionable += 1;
  }
  button.textContent = actionable > 0 ? `Import ${actionable} file${actionable === 1 ? '' : 's'}` : 'Done';
  button.disabled = false;
}

/**
 * Parse, preview, and (after explicit confirmation) commit one or more FIT
 * files. Resolves to the commit result, or null when parsing/choosing cancelled.
 *
 * @param {FileList|File[]|Array<any>} fileList
 * @param {{
 *   getState?: () => any,
 *   saveState?: (suppressToast?: boolean) => Promise<boolean>|boolean,
 *   showToast?: (message: string, isError?: boolean) => void,
 *   openHistory?: boolean,
 *   context?: { cockpit?: string|null },
 *   deps?: any,
 *   onComplete?: (result: any) => void,
 * }} [options]
 */
export async function openFitImportFlow(fileList, options = {}) {
  const files = Array.from(fileList || []);
  /** @type {(message: string, isError?: boolean) => void} */
  const toast = options.showToast || ((_message, _isError) => {});
  if (!files.length) return null;
  const state = options.getState?.();
  if (!state) { toast('Training data is not ready yet.', true); return null; }
  if (typeof document === 'undefined') return null;
  ensureStyles();
  const parsed = await parseFitFiles(files);
  const items = previewFitItems(state, parsed);
  if (!items.some((item) => item.status === 'ready')) {
    const firstError = items.find((item) => item.status === 'error')?.error;
    toast(firstError || 'Those FIT files could not be read.', true);
    return null;
  }
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'fit-imp-overlay';
    const readyCount = items.filter((item) => item.status === 'ready').length;
    const errorCount = items.length - readyCount;
    overlay.innerHTML = `
      <div class="fit-imp-dialog" role="dialog" aria-modal="true" aria-labelledby="fitImportTitle" aria-describedby="fitImportSub">
        <div class="fit-imp-head">
          <div>
            <p class="fit-imp-kicker">${options.context?.cockpit ? 'Watch upload' : 'Import FIT files'}</p>
            <h2 class="fit-imp-title" id="fitImportTitle">Review ${readyCount} activit${readyCount === 1 ? 'y' : 'ies'}</h2>
            <p class="fit-imp-sub" id="fitImportSub">Nothing is saved until you import.${errorCount ? ` ${errorCount} file${errorCount === 1 ? '' : 's'} could not be read.` : ''}</p>
          </div>
          <button type="button" class="fit-imp-close" data-import-close aria-label="Cancel FIT import">${icon('close', { size: 18 })}</button>
        </div>
        <div class="fit-imp-body" data-import-body>${items.map(itemHTML).join('')}</div>
        <div class="fit-imp-foot">
          <p class="fit-imp-privacy">Stays on this device. Share cards never include serial numbers, GPS or private notes.</p>
          <button type="button" class="fit-imp-btn fit-imp-btn--ghost" data-import-cancel>Cancel</button>
          <button type="button" class="fit-imp-btn fit-imp-btn--primary" data-import-submit>Import</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    let done = false;
    let busy = false;
    const close = (value) => {
      if (done) return;
      done = true;
      closeManagedModal(overlay);
      overlay.classList.remove('is-open');
      setTimeout(() => { overlay.remove(); resolve(value); }, 180);
    };
    const submit = async () => {
      if (busy) return;
      const choices = collectChoices(overlay, items);
      const actions = buildFitImportPlan(items, choices);
      if (!actions.some((action) => action.kind !== 'skip' && action.kind !== 'error')) {
        close({ ok: true, results: actions.filter((a) => a.kind === 'skip').map((a) => ({ status: 'skipped', fileName: a.fileName })), counts: { imported: 0, updated: 0, attached: 0, enriched: 0, skipped: actions.filter((a) => a.kind === 'skip').length, failed: 0 }, totalChanged: 0, cancelled: true });
        return;
      }
      busy = true;
      const body = overlay.querySelector('[data-import-body]');
      const foot = overlay.querySelector('.fit-imp-foot');
      if (body) body.innerHTML = '<p class="fit-imp-busy" role="status" aria-live="polite">Saving activities and sensor data…</p>';
      if (foot) foot.innerHTML = '';
      const result = await commitFitImportActions(state, actions, {
        saveState: options.saveState,
        getStream: options.deps?.getStream,
        putStreams: options.deps?.putStreams,
        deleteStream: options.deps?.deleteStream,
        pruneStreams: options.deps?.pruneStreams,
      });
      if (result.ok && result.totalChanged > 0) {
        document.dispatchEvent(new CustomEvent('app:storage-loaded'));
      }
      const summary = summarizeFitImportResult(result);
      const failed = !result.ok || (result.counts?.failed > 0);
      toast(summary, failed);
      close(result);
      if (result.ok && result.totalChanged > 0) {
        if (options.openHistory) document.dispatchEvent(new CustomEvent('app:open-activities'));
        options.onComplete?.(result);
      }
    };
    overlay.addEventListener('click', (event) => {
      const target = /** @type {HTMLElement} */ (event.target);
      if (target === overlay) close(null);
      else if (target.closest('[data-import-close]') || target.closest('[data-import-cancel]')) close(null);
      else if (target.closest('[data-import-submit]')) void submit();
    });
    overlay.addEventListener('change', (event) => {
      const select = /** @type {HTMLSelectElement} */ (event.target);
      const itemNode = select?.closest?.('[data-import-item]');
      if (!itemNode) return;
      const key = itemNode.getAttribute('data-import-item');
      const item = items.find((entry) => entry.key === key);
      if (!item) return;
      if (select.matches('[data-import-mode]')) {
        const hint = /** @type {HTMLElement|null} */ (itemNode.querySelector('[data-import-hint]'));
        if (hint) {
          const text = matchHintText(item, select.value);
          hint.textContent = text;
          hint.hidden = !text;
        }
        updateImportButton(overlay, items);
      }
    });
    openManagedModal(overlay, {
      initialFocus: '[data-import-mode]',
      onRequestClose: () => close(null),
    });
    updateImportButton(overlay, items);
    requestAnimationFrame(() => {
      overlay.classList.add('is-open');
      try { /** @type {HTMLElement|null} */ (overlay.querySelector('[data-import-mode]'))?.focus(); } catch { /* ignore */ }
    });
  });
}

/** Test seam: modal markup for one preview item (keeps DOM/CSS diagnostics simple). */
export function fitImportItemHTML(item) {
  return itemHTML(item);
}
