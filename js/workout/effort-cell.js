// @ts-check
// =============================================================================
// EFFORT CELL DOM — keep one inline effort button in step with stored state.
//
// The initial markup comes from js/templates.js using effortCellModel(). After
// the inline picker or the rest-dock rating saves, this updates the exact row
// without re-rendering the whole cockpit (which would steal focus/scroll).
// Pure DOM; the caller supplies the stored set and the current effort mode.
// =============================================================================
import { effortCellModel } from './effort.js';

/** @param {string} liftName */
function cardFor(liftName) {
  if (typeof document === 'undefined') return null;
  const escaped = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(liftName) : liftName;
  return document.querySelector(`.cockpit-exercise[data-liftname="${escaped}"]`);
}

/**
 * Update one row's inline effort button + data-rir mirror.
 * @param {Element|null} row
 * @param {any} set
 * @param {'off'|'rir'|'rpe'|string} mode
 * @param {number} setIndex
 */
export function updateEffortCell(row, set, mode, setIndex) {
  if (!row) return false;
  const button = /** @type {HTMLButtonElement|null} */ (row.querySelector('.set-effort-btn'));
  if (!button) return false;
  const model = effortCellModel(set, mode, setIndex);
  button.textContent = model.text;
  button.className = `set-effort-btn ${model.toneClass}`;
  button.setAttribute('aria-label', model.ariaLabel);
  button.setAttribute('title', model.title);
  row.setAttribute('data-rir', model.rirAttr);
  return true;
}

/**
 * Find and update the visible row for a lift/set. No-op when the card is not
 * rendered or the effort column is off.
 * @param {string} liftName
 * @param {number} setIndex
 * @param {any} set
 * @param {'off'|'rir'|'rpe'|string} mode
 */
export function syncEffortCellInDom(liftName, setIndex, set, mode) {
  if (mode === 'off' || !set) return false;
  const card = cardFor(liftName);
  const row = card?.querySelector?.(`.cockpit-set-row[data-set-index="${Number(setIndex)}"]`);
  return updateEffortCell(row || null, set, mode, setIndex);
}
