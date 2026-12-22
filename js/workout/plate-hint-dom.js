// @ts-check
// =============================================================================
// PLATE HINT DOM (js/workout/plate-hint-dom.js)
//
// The per-side hint is athlete-configured text. It must never be interpolated
// into an HTML string, even escaped, because that keeps a DOM-text → innerHTML
// path alive for static analysis. buildSetRow renders an empty
// `.set-plate-line[data-set-plate]` host; this helper fills it with textContent.
// The exercise focus block deliberately does not own a second copy of the line,
// so the question has one answer per card.
//
// TWO jobs share one line:
//   • typing a target total answers "what goes on each end?" at the field
//     (P4) — transient, and the default because it is what the athlete asked
//     for by typing;
//   • `settings.showPlateHints` keeps that same line visible on every set
//     (including ghost targets), which is the opt-in the setting names.
// One node, one owner: the line is never duplicated, and the persistent mode
// is a superset of the typed mode.
// =============================================================================

import { plateHint } from './plates.js';

/** @param {any} row */
function weightParts(row) {
  const input = row?.querySelector?.('.input-weight-node');
  const entered = parseFloat(String(input?.value ?? '').trim());
  const ghost = parseFloat(String(input?.getAttribute?.('placeholder') ?? '').trim());
  return {
    entered: Number.isFinite(entered) && entered > 0 ? entered : 0,
    ghost: Number.isFinite(ghost) && ghost > 0 ? ghost : 0,
  };
}

/**
 * Should this row's plate line be visible?
 *
 * The line answers a question the athlete is asking RIGHT NOW, so an entered
 * weight belongs to its set until the set is ticked — moving to the reps field
 * must not hide the loading plan they just worked out. A ghost target is only a
 * suggestion, so it shows on focus (or when the persistent setting is on)
 * rather than for every untouched row. A completed set is history: the opt-in
 * setting is the only reason to keep its line on screen.
 *
 * Pure and DOM-free so the matrix is testable.
 *
 * @param {{ settingOn?: boolean, focused?: boolean, complete?: boolean,
 *           weighted?: boolean, enteredWeight?: number, ghostWeight?: number }} [state]
 * @returns {boolean}
 */
export function plateLineVisible(state = {}) {
  // Bar math describes a bar. A bodyweight, assisted or banded set on a
  // barbell-named lift is a different load and must not borrow it.
  if (state.weighted === false) return false;
  const entered = Number(state.enteredWeight) > 0;
  const ghost = Number(state.ghostWeight) > 0;
  if (!entered && !ghost) return false;
  if (state.settingOn === true) return true;
  if (state.focused === true) return true;
  return entered && state.complete !== true;
}

/**
 * The line's text: the per-side build, plus the load change since the previous
 * row. Pure, so imperial units, a capped rack, a shortfall and a large total
 * are testable without a DOM.
 *
 * @param {{ weight: number, previousWeight?: number, unit?: 'kg'|'lbs', setup?: any }} input
 * @returns {string} empty when the weight cannot be plated (below the bar)
 */
export function plateLineText(input) {
  const weight = Number(input?.weight);
  if (!Number.isFinite(weight) || weight <= 0) return '';
  const unit = input?.unit || 'kg';
  const hint = plateHint(weight, unit, input?.setup || null);
  if (!hint) return '';
  const previous = Number(input?.previousWeight);
  if (!Number.isFinite(previous) || previous <= 0) return hint;
  const delta = Math.round((weight - previous) * 100) / 100;
  if (delta === 0) return hint;
  return `${hint} · ${delta > 0 ? '+' : ''}${delta}${unit}`;
}

/**
 * Fill one row's per-side plate line and the load change since the previous
 * row. Pure DOM text (never innerHTML). The weight is the entered value or the
 * visible ghost target, so the line is useful before the set is ticked.
 *
 * @param {any} row .cockpit-set-row
 * @param {{ unit?: 'kg'|'lbs', setup?: any, settingOn?: boolean,
 *           focused?: boolean }} [options]
 * @returns {boolean} true when a line was shown
 */
export function refreshSetPlateLine(row, options = {}) {
  const host = row?.querySelector?.('[data-set-plate]');
  if (!host) return false;
  const parts = weightParts(row);
  const weight = parts.entered || parts.ghost;
  const loadMode = row?.getAttribute?.('data-load-mode');
  const visible = plateLineVisible({
    settingOn: options.settingOn === true,
    focused: options.focused === true,
    complete: row?.classList?.contains?.('is-complete') === true,
    weighted: loadMode == null || loadMode === 'weighted',
    enteredWeight: parts.entered,
    ghostWeight: parts.ghost,
  });
  if (!visible) {
    host.textContent = '';
    host.hidden = true;
    return false;
  }
  const list = row.closest?.('.set-rows-list') || row.parentElement;
  const rows = list
    ? [...list.querySelectorAll('.cockpit-set-row')]
    : [];
  const index = rows.indexOf(row);
  const previousParts = index > 0 ? weightParts(rows[index - 1]) : { entered: 0, ghost: 0 };
  const text = plateLineText({
    weight,
    previousWeight: previousParts.entered || previousParts.ghost,
    unit: options.unit || 'kg',
    setup: options.setup || null,
  });
  if (!text) {
    host.textContent = '';
    host.hidden = true;
    return false;
  }
  host.textContent = text;
  host.hidden = false;
  return true;
}

/**
 * Refresh every set row in one exercise card. Called after render, on a weight
 * edit, and on focus changes. `focusedRow` is passed explicitly rather than
 * read from document.activeElement: the audit drives `input` events without a
 * real focus, and the typed value must still answer there.
 *
 * @param {any} root
 * @param {{ unit?: 'kg'|'lbs', setup?: any, settingOn?: boolean,
 *           focusedRow?: any }} [options]
 */
export function refreshCardSetPlateLines(root, options = {}) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let shown = 0;
  root.querySelectorAll('.cockpit-set-row').forEach((row) => {
    const focused = options.focusedRow === row;
    if (refreshSetPlateLine(row, { ...options, focused })) shown++;
  });
  return shown;
}
