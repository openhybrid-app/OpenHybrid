// @ts-check
// =============================================================================
// EXERCISE SELECTION — the add-exercise library and the in-session swap.
//
// Split out of js/workout.js (2,670 lines, 44 exports). This is the roadmap's
// "exercise selection" seam: choosing what goes into today's session, as
// distinct from rendering it, logging it or finishing it.
//
// HOW IT REACHES THE APP
// State, the selected day and saving come from ./context.js, not from
// workout.js — importing workout.js here would create a cycle, since workout.js
// imports this module. `rerenderWorkout()` is the same story for redrawing the
// cockpit: workout.js registers its own renderWorkout with the context and this
// module asks for a redraw without owning how one happens.
//
// WHAT STAYED BEHIND
// `renderExerciseLibraryList` is exported because workout.js's `change` router
// re-renders the list when a filter select changes. That router is the next thing
// worth moving; until then this export is the seam between them, and naming it
// (rather than reaching back into a private) is what keeps the direction clear.
// =============================================================================
import { getProgramById, saveNewCustomExerciseToLibrary, showToast } from '../state.js';
import { escapeHtml, isUnsafeRecordKey, plural } from '../util.js';
import { isCompletedSet, isWarmupSet } from '../set-utils.js';
import { preferredSetMode } from './set-shape.js';
import {
  browseExercises, countExercises, equipmentLabel, EXERCISE_CATEGORY_LABELS,
  resolveExercise, sanitizeExerciseName,
} from '../exercises/catalog.js';
import { bestE1rmLabel } from '../exercises/pr-label.js';
import { activeWorkoutDay, activeWorkoutWeekKey, oneOffBlueprint } from './one-off-session.js';
import { applyExerciseAlternative, applyExerciseSwap, validateExerciseSubstitution, orderedLiftNames, sameExerciseIdentity } from '../workout-order.js';
import { getAlternativeSuggestions } from './substitutions.js';
import { buildSubstitutionRecommendations, preferredSubstitutionFor, savePreferredSubstitution, excludeSubstitution, recordAcceptedSubstitution } from './substitution-engine.js';
import { readAvailableEquipment } from '../equipment-profiles.js';
import {
  getState as _getState,
  getSelectedDay as _getSelectedDay,
  saveState as _saveState,
  rerenderWorkout,
  focusExerciseCard,
} from './context.js';
import { closeManagedModal, openManagedModal, replaceManagedModal } from '../ui/modal-stack.js';
import { MAX_FAVOURITES, favouriteStarHTML, isFavourite, setFavourite, sortFavouritesFirst } from '../exercises/favourites.js';
import { recentlyPerformedExercises } from '../exercises/library-model.js';

/**
 * How many rows the picker shows at once. The catalogue holds thousands of
 * entries, so a single render of all matches would be a multi-megabyte DOM; the
 * list pages instead of silently stopping at a cap.
 */
const LIBRARY_PAGE_SIZE = 40;
let _libraryPage = LIBRARY_PAGE_SIZE;

/** Multi-select staging (add mode only; swap/replacement stays single-select). */
let _pickerMultiMode = false;
/** @type {Array<{ uid:number, name:string }>} */
let _pickerSelection = [];
let _pickerSelectionUid = 0;
const MAX_PICKER_SELECTIONS = 24;

function _sessionLiftIdentity(name) {
  const appState = _getState();
  if (!appState || !name) return null;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const lifts = appState.weeks?.[wk]?.lifts?.[selectedDay] || {};
  return Object.keys(lifts).some((key) => Array.isArray(lifts[key]) && sameExerciseIdentity(key, name)) ? name : null;
}

function _pickerSelectedCount(name) {
  return _pickerSelection.filter((entry) => entry.name === name).length;
}

function _pickerSelectionMarkup(name) {
  if (!_pickerMultiMode) return '';
  const count = _pickerSelectedCount(name);
  return `<span class="el-pick-mark${count > 0 ? ' is-selected' : ''}" aria-hidden="true">${count > 0 ? `✓${count > 1 ? ` ×${count}` : ''}` : '+'}</span>`;
}

function renderPickerSelectionTray() {
  const tray = document.getElementById('elSelectionTray');
  const list = tray?.querySelector('[data-el-selection-list]');
  const countEl = tray?.querySelector('[data-el-selection-count]');
  const addBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById('elAddSelectedBtn'));
  const toggle = /** @type {HTMLButtonElement|null} */ (document.getElementById('elMultiToggle'));
  if (toggle) {
    toggle.hidden = _libraryMode === 'swap';
    toggle.setAttribute('aria-pressed', _pickerMultiMode ? 'true' : 'false');
    toggle.classList.toggle('is-active', _pickerMultiMode);
    toggle.textContent = _pickerMultiMode ? 'Done selecting' : 'Select multiple';
  }
  if (!tray || !list) return;
  const visible = _libraryMode === 'add' && _pickerMultiMode;
  tray.hidden = !visible;
  if (!visible) return;
  if (countEl) countEl.textContent = String(_pickerSelection.length);
  if (addBtn) {
    addBtn.disabled = _pickerSelection.length === 0;
    addBtn.textContent = _pickerSelection.length === 1
      ? 'Add 1 exercise'
      : `Add ${_pickerSelection.length} exercises`;
  }
  list.innerHTML = _pickerSelection.map((entry, index) => `<li class="el-selection-row" data-el-selection-uid="${entry.uid}">
    <span class="el-selection-order">${index + 1}</span>
    <strong class="el-selection-name">${escapeHtml(entry.name)}</strong>
    <span class="el-selection-actions">
      <button type="button" data-action="el-move-selected" data-dir="up" data-el-uid="${entry.uid}" aria-label="Move ${escapeHtml(entry.name)} earlier"${index === 0 ? ' disabled' : ''}>↑</button>
      <button type="button" data-action="el-move-selected" data-dir="down" data-el-uid="${entry.uid}" aria-label="Move ${escapeHtml(entry.name)} later"${index === _pickerSelection.length - 1 ? ' disabled' : ''}>↓</button>
      <button type="button" data-action="el-remove-selected" data-el-uid="${entry.uid}" aria-label="Remove ${escapeHtml(entry.name)} from selection">✕</button>
    </span>
  </li>`).join('');
}

function _refreshPickerList() {
  const modal = document.getElementById('addExerciseModal');
  const list = document.getElementById('elList');
  const active = /** @type {HTMLElement|null} */ (document.activeElement);
  const snapshot = active && modal?.contains(active)
    ? {
      action: active.getAttribute('data-action') || '',
      exname: active.getAttribute('data-exname') || '',
      uid: active.getAttribute('data-el-uid') || '',
      dir: active.getAttribute('data-dir') || '',
      index: Array.from(active.closest('.el-selection-row')?.parentElement?.children || []).indexOf(active.closest('.el-selection-row')),
    }
    : null;
  const scrollTop = list?.scrollTop || 0;
  renderExerciseLibraryList(/** @type {HTMLInputElement|null} */ (document.getElementById('elSearchInput'))?.value || '');
  if (list) list.scrollTop = scrollTop;
  if (!snapshot) return;
  const candidates = /** @type {HTMLElement[]} */ (Array.from(modal?.querySelectorAll('[data-action]') || []));
  /** @type {HTMLElement|null} */
  let restored = null;
  if (snapshot.action === 'el-pick' || snapshot.action === 'el-info') {
    restored = candidates.find((el) => el.getAttribute('data-action') === snapshot.action && el.getAttribute('data-exname') === snapshot.exname);
  } else if (snapshot.action === 'el-move-selected' || snapshot.action === 'el-remove-selected') {
    restored = candidates.find((el) => el.getAttribute('data-action') === snapshot.action
      && el.getAttribute('data-el-uid') === snapshot.uid
      && (!snapshot.dir || el.getAttribute('data-dir') === snapshot.dir));
    if (!restored && snapshot.action === 'el-remove-selected') {
      const rows = /** @type {HTMLElement[]} */ (Array.from(modal?.querySelectorAll('.el-selection-row') || []));
      const row = rows[Math.min(snapshot.index, rows.length - 1)] || null;
      restored = row?.querySelector('[data-action="el-remove-selected"]')
        || row?.querySelector('[data-action="el-move-selected"]')
        || document.getElementById('elAddSelectedBtn')
        || document.getElementById('elMultiToggle');
    }
  }
  restored?.focus?.({ preventScroll: true });
}

export function togglePickerMultiSelect() {
  if (_libraryMode === 'swap') return false;
  _pickerMultiMode = !_pickerMultiMode;
  renderPickerSelectionTray();
  _refreshPickerList();
  return _pickerMultiMode;
}

/** Stage one exercise once for multi-select add (never duplicate a chosen or logged lift). */
export function selectExerciseForMulti(name) {
  if (_libraryMode !== 'add' || !name || isUnsafeRecordKey(name)) return false;
  if (_pickerSelectedCount(name) > 0) {
    showToast(`${name} is already selected`, true);
    return false;
  }
  if (_sessionLiftIdentity(name)) {
    showToast(`${name} is already in today's session`, true);
    return false;
  }
  if (_pickerSelection.length >= MAX_PICKER_SELECTIONS) {
    showToast(`Select up to ${MAX_PICKER_SELECTIONS} exercises at a time`, true);
    return false;
  }
  _pickerSelection.push({ uid: ++_pickerSelectionUid, name });
  renderPickerSelectionTray();
  _refreshPickerList();
  return true;
}

export function removePickerSelection(uid) {
  const id = Number(uid);
  const before = _pickerSelection.length;
  _pickerSelection = _pickerSelection.filter((entry) => entry.uid !== id);
  if (_pickerSelection.length === before) return false;
  renderPickerSelectionTray();
  _refreshPickerList();
  return true;
}

export function movePickerSelection(uid, direction) {
  const id = Number(uid);
  const index = _pickerSelection.findIndex((entry) => entry.uid === id);
  if (index < 0) return false;
  const delta = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
  const target = index + delta;
  if (!delta || target < 0 || target >= _pickerSelection.length) return false;
  const [entry] = _pickerSelection.splice(index, 1);
  _pickerSelection.splice(target, 0, entry);
  renderPickerSelectionTray();
  _refreshPickerList();
  return true;
}

export function clearPickerSelection() {
  if (!_pickerSelection.length) return false;
  _pickerSelection = [];
  renderPickerSelectionTray();
  _refreshPickerList();
  return true;
}


function _exChip(item, appState) {
  const prText = bestE1rmLabel(appState, item.name);
  const prStr = prText ? `<span class="el-pr">${escapeHtml(prText)}</span>` : '';
  const meta = `${item.movement.replaceAll('_', ' ')} · ${item.equipment.map(equipmentLabel).join(', ')}`;
  const multiAttrs = _pickerMultiMode ? ` aria-pressed="${_pickerSelectedCount(item.name) > 0}"` : '';
  return `<div class="el-exercise-row">
    <button class="el-chip tactile-scale${_pickerMultiMode && _pickerSelectedCount(item.name) > 0 ? ' is-selected' : ''}" data-action="el-pick" data-exname="${escapeHtml(item.name)}"${multiAttrs}>
      <span class="el-chip-copy"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(meta)}</small></span>${prStr}${_pickerSelectionMarkup(item.name)}
    </button>
    ${favouriteStarHTML(appState, item.name)}
    <button class="el-info-btn" data-action="el-info" data-exname="${escapeHtml(item.name)}" aria-label="View details for ${escapeHtml(item.name)}">i</button>
  </div>`;
}

function _customExChip(name, appState) {
  const prText = bestE1rmLabel(appState, name);
  const prStr = prText ? `<span class="el-pr">${escapeHtml(prText)}</span>` : '';
  return `<div class="el-exercise-row el-exercise-row--custom"><button class="el-chip tactile-scale${_pickerMultiMode && _pickerSelectedCount(name) > 0 ? ' is-selected' : ''}" data-action="el-pick" data-exname="${escapeHtml(name)}"${_pickerMultiMode ? ` aria-pressed="${_pickerSelectedCount(name) > 0}"` : ''}><span class="el-chip-copy"><strong>${escapeHtml(name)}</strong><small>Custom exercise</small></span>${prStr}${_pickerSelectionMarkup(name)}</button>${favouriteStarHTML(appState, name)}</div>`;
}

export function renderExerciseLibraryList(query = '') {
  const container = document.getElementById('elList');
  if (!container) return;
  const appState = _getState();
  const q = String(query || '').trim();
  const category = /** @type {HTMLSelectElement|null} */ (document.getElementById('elCategoryFilter'))?.value || '';
  const equipment = /** @type {HTMLSelectElement|null} */ (document.getElementById('elEquipmentFilter'))?.value || '';
  const muscleGroup = /** @type {HTMLSelectElement|null} */ (document.getElementById('elMuscleFilter'))?.value || '';
  // The list pages; the total is the catalogue's answer, not the page size.
  const total = countExercises({ query: q, category, equipment, muscleGroup });
  const matches = browseExercises({ query: q, category, equipment, muscleGroup }, Math.min(_libraryPage, total));
  // Custom exercises carry no catalogue muscle data, so a muscle filter cannot
  // honestly include them — same reasoning as the existing category/equipment
  // filters. They stay first-class whenever no such filter is applied.
  const activeCustomExercises = (appState.customExercises || []).filter((name) =>
    !appState?.settings?.exercisePrefs?.[`name:${String(name || '').trim().toLowerCase()}`]?.custom?.archived);
  const customMatches = !category && !equipment && !muscleGroup
    ? activeCustomExercises.filter((name) => !q || name.toLowerCase().includes(q.toLowerCase()))
    : [];
  let html = '';

  if (!matches.length && !customMatches.length) {
    html = '<div class="el-empty">No matches. Try another search or clear a filter.</div>';
  } else if (q || category || equipment || muscleGroup) {
    // A filtered list is one flat result set: favourites lead it, and the rest
    // keep the catalogue's order. Nothing is duplicated.
    html = sortFavouritesFirst(matches, appState).map((item) => _exChip(item, appState)).join('');
    if (customMatches.length) {
      html += '<div class="el-cat-label">Custom</div>';
      html += sortFavouritesFirst(
        [...customMatches].sort().map((name) => ({ name })),
        appState,
      ).map(({ name }) => _customExChip(name, appState)).join('');
    }
  } else {
    // The unfiltered library leads with ONE Favourites section (catalogue and
    // custom together), then the usual categories without those rows, so a
    // starred lift is never rendered twice.
    const favouriteMatches = matches.filter((item) => isFavourite(appState, item.name));
    const otherMatches = matches.filter((item) => !isFavourite(appState, item.name));
    const favouriteCustom = [...activeCustomExercises].sort().filter((name) => isFavourite(appState, name));
    const otherCustom = [...activeCustomExercises].sort().filter((name) => !isFavourite(appState, name));
    // Recent is a shortcut, not a duplicate lobby: never surface a lift that is
    // already in today's session (including under a legacy alias) or one that
    // the Favourites section immediately repeats.
    const recentNames = recentlyPerformedExercises(appState, 8)
      .filter((name) => !_sessionLiftIdentity(name) && !isFavourite(appState, name))
      .slice(0, 6);
    const recentSet = new Set(recentNames);
    if (recentNames.length) {
      html += '<div class="el-cat-label">Recent</div>';
      html += recentNames.map((name) => {
        const match = matches.find((item) => item.name === name);
        return match ? _exChip(match, appState) : _customExChip(name, appState);
      }).join('');
    }
    if (favouriteMatches.length || favouriteCustom.length) {
      html += '<div class="el-cat-label">Favourites</div>';
      html += favouriteMatches.map((item) => _exChip(item, appState)).join('');
      html += favouriteCustom.map((name) => _customExChip(name, appState)).join('');
    }
    for (const categoryKey of Object.keys(EXERCISE_CATEGORY_LABELS)) {
      const items = otherMatches.filter((item) => item.category === categoryKey && !recentSet.has(item.name));
      if (!items.length) continue;
      html += `<div class="el-cat-label">${EXERCISE_CATEGORY_LABELS[categoryKey]}</div>`;
      html += items.map((item) => _exChip(item, appState)).join('');
    }
    if (otherCustom.length) {
      html += `<div class="el-cat-label">Custom</div>`;
      html += otherCustom.map((name) => _customExChip(name, appState)).join('');
    }
  }
  // A capped list says so in place, with the way forward — never a silent stop.
  if (total > matches.length) {
    html += `<button class="el-show-more" data-action="el-show-more">Show more of ${total}</button>`;
  }
  container.innerHTML = html;
  renderPickerSelectionTray();
  const summary = document.getElementById('elResultSummary');
  if (summary) {
    const shown = matches.length + customMatches.length;
    const all = total + customMatches.length;
    // Never present a page as if it were the catalogue: name both numbers.
    summary.textContent = shown < all
      ? `${shown} of ${all} exercise${all === 1 ? '' : 's'}${equipment ? ` · ${equipmentLabel(equipment)}` : ''}`
      : `${all} exercise${all === 1 ? '' : 's'}${equipment ? ` · ${equipmentLabel(equipment)}` : ''}`;
  }
}

/** One more page. Paging is the only honest answer to a 5,712-entry catalogue. */
export function showMoreExercises() {
  _libraryPage += LIBRARY_PAGE_SIZE;
  renderExerciseLibraryList(/** @type {HTMLInputElement|null} */ (document.getElementById('elSearchInput'))?.value || '');
}

export function handleExerciseSearch(query) {
  _libraryPage = LIBRARY_PAGE_SIZE;
  renderExerciseLibraryList(query);
}

/** Toggle the star and repaint the list in place, preserving the live search. */
export function toggleExerciseFavourite(name) {
  const appState = _getState();
  if (!appState || !name) return false;
  const wasFavourite = isFavourite(appState, name);
  const nowFavourite = setFavourite(appState, name);
  if (!wasFavourite && !nowFavourite) {
    showToast(`Favourites are full (${MAX_FAVOURITES}) — remove one first`, true);
    return false;
  }
  _saveState();
  // The library uses the same state owner but paints its own star in place;
  // only repaint the modal's list when that modal is actually open.
  const modal = document.getElementById('addExerciseModal');
  if (modal?.classList.contains('active')) {
    renderExerciseLibraryList(/** @type {HTMLInputElement|null} */ (document.getElementById('elSearchInput'))?.value || '');
  }
  return true;
}

function _nextExerciseKey(lifts, name) {
  if (!Object.prototype.hasOwnProperty.call(lifts, name)) return name;
  let block = 2;
  while (Object.prototype.hasOwnProperty.call(lifts, `${name} · Block ${block}`)) block += 1;
  return `${name} · Block ${block}`;
}

/** Insert one exercise block into the live day without saving. */
function _insertExerciseBlock(appState, weekKey, selectedDay, name) {
  const weekData = appState.weeks[weekKey];
  if (!weekData.lifts[selectedDay]) weekData.lifts[selectedDay] = {};
  const lifts = weekData.lifts[selectedDay];
  // Materialise the currently shown order before appending so a new exercise
  // lands at the bottom even when liftOrder was empty for a seeded day.
  const existingOrder = orderedLiftNames(weekData, selectedDay);
  if (!weekData.liftOrder) weekData.liftOrder = {};
  weekData.liftOrder[selectedDay] = existingOrder.filter((entry) => Array.isArray(lifts[entry]));
  const key = _nextExerciseKey(lifts, name);
  lifts[key] = [{ w: '', r: '10', c: false }];
  if (!weekData.liftMeta) weekData.liftMeta = {};
  if (!weekData.liftMeta[selectedDay]) weekData.liftMeta[selectedDay] = {};
  weekData.liftMeta[selectedDay][key] = {
    ...(weekData.liftMeta[selectedDay][key] || {}),
    origin: 'added',
  };
  if (!weekData.liftOrder[selectedDay].includes(key)) weekData.liftOrder[selectedDay].push(key);
  return key;
}

export function addExerciseToDayFromLibrary(name) {
  if (!name) return;
  if (isUnsafeRecordKey(name)) {
    showToast('That exercise name can’t be used', true);
    return;
  }
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  // An exercise already in today's session is not an addition. The old path
  // re-stamped `origin:'added'` and toasted "Added: X" while changing nothing —
  // the screen said one thing and state did another.
  const existing = appState.weeks?.[wk]?.lifts?.[selectedDay]?.[name];
  if (Array.isArray(existing) || _sessionLiftIdentity(name)) {
    closeAddExerciseModal();
    showToast(`${name} is already in today's session`, true);
    return;
  }
  _insertExerciseBlock(appState, wk, selectedDay, name);
  _saveState(true);
  closeAddExerciseModal();
  rerenderWorkout();
  // The new card is appended at the bottom of the day. Expanding and scrolling
  // it (the accordion's own rule) shows the lift that was added and puts its
  // first set in reach without another tap.
  focusExerciseCard(name);
  showToast(`Added: ${name}`);
}

/** Add the staged multi-select exercises in selection order in one save. */
export async function confirmAddSelectedExercises() {
  if (_libraryMode !== 'add' || !_pickerSelection.length) return false;
  if (_pickerSelection.some((entry) => isUnsafeRecordKey(entry.name))) {
    showToast('One of the selected exercise names can’t be used', true);
    return false;
  }
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  if (!appState.weeks[wk]) return false;
  const weekData = appState.weeks[wk];
  if (!weekData.lifts) weekData.lifts = {};
  if (!weekData.liftOrder) weekData.liftOrder = {};
  if (!weekData.liftMeta) weekData.liftMeta = {};
  const snapshot = {
    lifts: JSON.parse(JSON.stringify(weekData.lifts[selectedDay] || {})),
    order: JSON.parse(JSON.stringify(weekData.liftOrder[selectedDay] || [])),
    meta: JSON.parse(JSON.stringify(weekData.liftMeta[selectedDay] || {})),
  };
  const added = _pickerSelection.map((entry) => _insertExerciseBlock(appState, wk, selectedDay, entry.name));
  let saved = false;
  try { saved = (await Promise.resolve(_saveState(true))) !== false; } catch { saved = false; }
  if (!saved) {
    weekData.lifts[selectedDay] = snapshot.lifts;
    weekData.liftOrder[selectedDay] = snapshot.order;
    weekData.liftMeta[selectedDay] = snapshot.meta;
    rerenderWorkout();
    showToast('Could not save the selected exercises. Nothing was changed.', true);
    return false;
  }
  _pickerSelection = [];
  _pickerMultiMode = false;
  closeAddExerciseModal();
  rerenderWorkout();
  if (added[0]) focusExerciseCard(added[0]);
  showToast(`Added ${added.length} exercise${added.length === 1 ? '' : 's'}`);
  return true;
}

// ── Exercise swap / alternative (B3, C1) ─────────────────────────────────────
// Before any completed set, the sheet substitutes the unstarted scaffold while
// keeping its position and set count. After a completed set, the same sheet
// becomes **Add Alternative**: the performed exercise keeps its exact identity
// and sets, and the alternative is fresh work for the remaining plan.
/**
 * The picker is bound to the exact workout it opened from. A week/day/session
 * change, a replaced source row or any non-completion edit stops the pick
 * rather than applying the same exercise name to a different workout.
 * @type {{ weekKey: string, day: string, sourceLift: string, sessionId: string|null,
 *   activationId: string|null, programId: string|null, mode: 'swap'|'alternative',
 *   fingerprint: string } | null}
 */
let _swapContext = null;

/**
 * @typedef {{ ok: boolean, reason?: string, context?: any,
 *   mode?: 'swap'|'alternative', loggedWork?: boolean,
 *   duplicateKey?: string, loggedSets?: number }} SwapValidation
 */

// The library modal does double duty: it is the add picker and the swap
// picker. One list means one owner for search, filters, favourites and the
// 500-row cap — the alternative was a second, smaller library inside the swap
// sheet, which is how the old empty state could promise a "full list below"
// that did not exist (L-F6).
/** @type {'add'|'swap'} */
let _libraryMode = 'add';

function _sourceSets(appState, wk, day, liftName) {
  const sets = appState?.weeks?.[wk]?.lifts?.[day]?.[liftName];
  return Array.isArray(sets) ? sets : [];
}

function _loggedSetCount(appState, wk, day, liftName) {
  return _sourceSets(appState, wk, day, liftName).filter(isCompletedSet).length;
}

function _contextFor(appState, weekKey, day, sourceLift, mode) {
  const week = appState?.weeks?.[weekKey];
  return {
    weekKey: String(weekKey),
    day,
    sourceLift,
    sessionId: week?.sessionId || null,
    activationId: week?.activationId || null,
    programId: week?.programId || appState?.activeProgramId || null,
    mode,
    fingerprint: JSON.stringify(week?.lifts?.[day]?.[sourceLift] ?? null),
  };
}

/**
 * Revalidate the bound workout before any confirmation. Returns the original
 * context, the effective mode (a set completed while the sheet was open becomes
 * an alternative) and a stale reason when the athlete is no longer acting on
 * the same session.
 */
/** @returns {SwapValidation} */
function _validateSwapContext(appState) {
  const context = _swapContext;
  if (!context) return { ok: false, reason: 'stale' };
  if (String(activeWorkoutWeekKey(appState)) !== context.weekKey
    || activeWorkoutDay(appState, _getSelectedDay()) !== context.day) {
    return { ok: false, reason: 'stale' };
  }
  const week = appState?.weeks?.[context.weekKey];
  if (!week) return { ok: false, reason: 'stale' };
  if ((week.sessionId || null) !== context.sessionId
    || (week.activationId || null) !== context.activationId
    || (week.programId || appState.activeProgramId || null) !== context.programId) {
    return { ok: false, reason: 'stale' };
  }
  const sets = week.lifts?.[context.day]?.[context.sourceLift];
  if (!Array.isArray(sets)) return { ok: false, reason: 'stale' };
  if (JSON.stringify(sets) !== context.fingerprint) {
    const logged = sets.filter(isCompletedSet).length;
    if (logged > 0 && context.mode === 'swap') return { ok: true, context, loggedWork: true };
    return { ok: false, reason: 'stale' };
  }
  return { ok: true, context, loggedWork: false };
}

/** @returns {SwapValidation} */
function _validateSwapRequest(newName, appState = _getState()) {
  const validated = _validateSwapContext(appState);
  if (!validated.ok) return validated;
  const context = validated.context;
  const mode = context.mode === 'alternative' || validated.loggedWork ? 'alternative' : 'swap';
  const request = validateExerciseSubstitution(
    appState.weeks?.[context.weekKey], context.day, context.sourceLift, newName, { mode },
  );
  return { ...request, context, mode, loggedWork: validated.loggedWork };
}

function _stopStaleSwap() {
  closeSwapModal();
  closeAddExerciseModal();
  showToast('This workout changed. Reopen the exercise actions to try again.', true);
}

function _snapshotCustomExercises(appState) {
  return {
    existed: Array.isArray(appState?.customExercises),
    value: Array.isArray(appState?.customExercises) ? [...appState.customExercises] : null,
  };
}

function _restoreCustomExercises(appState, snapshot) {
  if (!appState || !snapshot) return;
  if (snapshot.existed) appState.customExercises = [...snapshot.value];
  else delete appState.customExercises;
}

/**
 * Register a typed custom name in memory, without its own write. The caller
 * commits the library entry and the workout change in one save and restores
 * this snapshot if that save fails or the pick is refused.
 */
function _registerCustomExercise(name, appState) {
  const known = resolveExercise(name);
  if (known) return { name: known.name, snapshot: null };
  const snapshot = _snapshotCustomExercises(appState);
  const plan = saveNewCustomExerciseToLibrary(name, { persist: false });
  if (plan.ok || plan.reason === 'duplicate' || plan.reason === 'catalogue') {
    return { name: plan.name || known?.name || name, snapshot: plan.ok ? snapshot : null };
  }
  showToast(plan.reason === 'empty' ? 'Type an exercise name first' : 'That exercise name can’t be used', true);
  return { name: null, snapshot: null };
}

function _setSwapCopy(modal, liftName, mode, counts) {
  const title = modal.querySelector('.el-title');
  const subtitle = document.getElementById('swapSubtitle');
  const customInput = /** @type {HTMLInputElement|null} */ (document.getElementById('swapCustomInput'));
  const customBtn = modal.querySelector('[data-action="swap-confirm-custom"]');
  if (mode === 'alternative') {
    if (title) title.textContent = 'Add Alternative';
    modal.setAttribute('aria-label', 'Add Alternative');
    if (subtitle) {
      subtitle.textContent = `"${liftName}" keeps its ${counts.logged} `
        + `${plural(counts.logged, 'performed set')}. Add another exercise for the remaining work.`;
    }
    if (customInput) {
      customInput.placeholder = 'Or type any exercise to add…';
      customInput.setAttribute('aria-label', 'Exercise to add as an alternative');
    }
    if (customBtn) customBtn.textContent = 'Add';
    return;
  }
  if (title) title.textContent = 'Swap Exercise';
  modal.setAttribute('aria-label', 'Swap Exercise');
  if (subtitle) {
    const planned = counts.planned || counts.total;
    subtitle.textContent = `Swapping "${liftName}" · ${planned} ${plural(planned, 'planned set')}. `
      + 'The replacement’s own target applies; choose its load fresh and performed sets never move.';
  }
  if (customInput) {
    customInput.placeholder = 'Or type any exercise to swap in…';
    customInput.setAttribute('aria-label', 'Exercise to swap in');
  }
  if (customBtn) customBtn.textContent = 'Swap';
}

function _snapshotDay(weekData, day) {
  const clone = (value) => JSON.parse(JSON.stringify(value ?? null));
  return {
    lifts: clone(weekData?.lifts?.[day] || {}),
    liftOrder: clone(weekData?.liftOrder?.[day] || []),
    liftMeta: clone(weekData?.liftMeta?.[day] || {}),
  };
}

function _restoreDay(weekData, day, snapshot) {
  if (!weekData || !snapshot) return;
  if (!weekData.lifts) weekData.lifts = {};
  if (!weekData.liftOrder) weekData.liftOrder = {};
  if (!weekData.liftMeta) weekData.liftMeta = {};
  weekData.lifts[day] = snapshot.lifts;
  weekData.liftOrder[day] = snapshot.liftOrder;
  weekData.liftMeta[day] = snapshot.liftMeta;
}

function _refuseSwap(res, newName) {
  if (res?.reason === 'duplicate') {
    showToast(`${newName} is already in today's session`, true);
  } else if (res?.reason === 'noop') {
    showToast('That is already this exercise', true);
  } else if (res?.reason === 'missing') {
    showToast('That exercise name can’t be used', true);
  } else {
    closeSwapModal();
  }
}

/**
 * Persist a swap/alternative, or restore the exact day snapshot when the local
 * write fails. The athlete never sees a change that did not reach storage.
 */
async function _commitDayChange({ appState, weekKey, selectedDay, snapshot, customSnapshot, newName, message, sourceName = null }) {
  const substitutionsSnapshot = JSON.parse(JSON.stringify(appState.settings?.substitutions || {}));
  if (sourceName && newName) recordAcceptedSubstitution(appState, sourceName, newName);
  const saved = await _saveState(true);
  if (!saved) {
    if (appState.settings) appState.settings.substitutions = substitutionsSnapshot;
    _restoreDay(appState.weeks?.[weekKey], selectedDay, snapshot);
    _restoreCustomExercises(appState, customSnapshot);
    rerenderWorkout();
    closeSwapModal();
    closeAddExerciseModal();
    showToast('Could not save the exercise change. Nothing was changed.', true);
    return false;
  }
  closeSwapModal();
  closeAddExerciseModal();
  rerenderWorkout();
  focusExerciseCard(newName);
  showToast(message);
  return true;
}

async function _addAlternative({ context, newName, appState, blueprint, snapshot, customSnapshot }) {
  const weekData = appState.weeks?.[context.weekKey];
  const res = applyExerciseAlternative(weekData, context.day, context.sourceLift, newName, blueprint);
  if (!res.ok) {
    _restoreDay(weekData, context.day, snapshot);
    _restoreCustomExercises(appState, customSnapshot);
    _refuseSwap(res, newName);
    return false;
  }
  return _commitDayChange({
    appState, weekKey: context.weekKey, selectedDay: context.day, snapshot, customSnapshot, newName,
    sourceName: context.sourceLift,
    message: `Added alternative: ${newName}`,
  });
}

export function openSwapModal(liftName) {
  if (!liftName) return;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const sets = _sourceSets(appState, wk, selectedDay, liftName);
  if (!Array.isArray(appState?.weeks?.[wk]?.lifts?.[selectedDay]?.[liftName])) {
    showToast('That exercise is no longer in this workout.', true);
    return;
  }
  const logged = sets.filter(isCompletedSet).length;
  const mode = logged > 0 ? 'alternative' : 'swap';
  _swapContext = _contextFor(appState, wk, selectedDay, liftName, mode);
  const modal = document.getElementById('swapExerciseModal');
  if (!modal) return;
  const planned = sets.filter((set) => !isWarmupSet(set)).length;
  _setSwapCopy(modal, liftName, mode, { logged, planned, total: sets.length });
  _renderSwapList(liftName);
  modal.classList.add('active');
  openManagedModal(modal);
}

export function closeSwapModal() {
  _swapContext = null;
  const modal = document.getElementById('swapExerciseModal');
  if (!modal) return;
  modal.classList.remove('active');
  closeManagedModal(modal);
}

function _renderSwapList(liftName) {
  const list = document.getElementById('swapList');
  if (!list) return;
  const appState = _getState();
  const equipment = readAvailableEquipment(appState);
  const favourites = Object.keys(appState?.settings?.favouriteExercises || {});
  const context = _swapContext;
  const program = context ? getProgramById(appState.activeProgramId) : null;
  const todayLifts = context ? Object.keys(appState?.weeks?.[context.weekKey]?.lifts?.[context.day] || {}) : [];
  const subs = buildSubstitutionRecommendations({
    state: appState,
    sourceName: liftName,
    available: equipment,
    favourites,
    program,
    todayLifts,
    exclude: context ? { weekKey: context.weekKey, day: context.day, beforeDate: appState?.weeks?.[context.weekKey]?.dates?.[context.day] } : null,
    limit: 8,
  });
  const preferred = preferredSubstitutionFor(appState, liftName);

  // The browse control is appended in BOTH branches: a direct match is the
  // fast path, but the athlete can always search the whole library, including
  // for a custom exercise (which has no movement pattern and therefore no
  // direct matches at all).
  const browse = `
    <button type="button" class="el-browse-all tactile-scale" data-action="swap-browse-all" data-liftname="${escapeHtml(liftName)}">
      <span class="el-browse-all__title">Browse all exercises</span>
      <span class="el-browse-all__sub">Search the full library</span>
    </button>`;

  if (subs.length === 0) {
    list.innerHTML = `<div class="el-empty">No similar exercise for this movement. Browse the full library, or type a name below.</div>${browse}`;
    return;
  }
  list.innerHTML = subs.map((s) => `
    <div class="el-swap-card${s.preferred ? ' is-preferred' : ''}">
      <button class="el-chip tactile-scale el-swap-option" data-action="swap-pick" data-exname="${escapeHtml(s.name)}">
        <span class="el-chip-copy">
          <strong>${escapeHtml(s.name)}</strong>
          <small>${escapeHtml((s.reasons || []).slice(0, 3).join(' · '))}</small>
          <small class="el-swap-guidance">${escapeHtml(s.loadGuidance?.message || '')}</small>
        </span>
        <span class="el-pr">${s.preferred ? 'Preferred' : s.tier === 'close' ? 'Close match' : 'Broader'}</span>
      </button>
      <div class="el-swap-card__actions">
        ${s.preferred ? '' : `<button type="button" class="el-swap-pref" data-action="swap-save-preferred" data-liftname="${escapeHtml(liftName)}" data-exname="${escapeHtml(s.name)}" aria-label="Save ${escapeHtml(s.name)} as preferred alternative for ${escapeHtml(liftName)}">Save preferred</button>`}
        <button type="button" class="el-swap-exclude" data-action="swap-exclude" data-liftname="${escapeHtml(liftName)}" data-exname="${escapeHtml(s.name)}" aria-label="Hide ${escapeHtml(s.name)} from suggestions for ${escapeHtml(liftName)}">Exclude</button>
      </div>
      <p class="el-swap-diff">${escapeHtml((s.differences || []).slice(0, 2).join(' · '))}</p>
    </div>
  `).join('') + browse;
  if (preferred) {
    const note = document.createElement('p');
    note.className = 'el-swap-preferred-note';
    note.textContent = `Saved preferred alternative: ${preferred.name}`;
    list.prepend(note);
  }
}

/**
 * Save/remove preferred alternatives and exclusions from the swap sheet.
 * Returns true when handled so app.js can route without a second owner.
 */
export function handleSubstitutionPreferenceAction(action, target) {
  const appState = _getState();
  if (!appState || !target) return false;
  const source = target.getAttribute('data-liftname') || _swapContext?.sourceLift || '';
  const candidate = target.getAttribute('data-exname') || '';
  if (!source) return false;
  if (action === 'swap-save-preferred') {
    if (!savePreferredSubstitution(appState, source, candidate, 'saved')) return false;
    _saveState(true);
    showToast(`Saved ${candidate} as preferred for ${source}`);
    _renderSwapList(source);
    return true;
  }
  if (action === 'swap-exclude') {
    if (!excludeSubstitution(appState, source, candidate)) return false;
    _saveState(true);
    showToast(`${candidate} hidden from suggestions for ${source}`);
    _renderSwapList(source);
    return true;
  }
  return false;
}



/**
 * Pick a substitute or alternative. A no-op and a duplicate are refused OUT
 * LOUD: silently closing the sheet looked like a successful change that had
 * simply not happened.
 *
 * The completed-set check is repeated at execution time, not trusted from the
 * sheet's opening state. If a set was ticked while the sheet was open, the
 * mutation boundary refuses to relabel it and this falls back to adding an
 * alternative.
 */
export async function executeSwapExercise(newName, options = {}) {
  const appState = _getState();
  const customSnapshot = options.customSnapshot || null;
  const validation = _validateSwapRequest(newName, appState);
  if (!validation.ok) {
    _restoreCustomExercises(appState, customSnapshot);
    if (validation.reason === 'stale') _stopStaleSwap();
    else _refuseSwap(validation, newName);
    return false;
  }

  const context = validation.context;
  if (!context) {
    _restoreCustomExercises(appState, customSnapshot);
    _stopStaleSwap();
    return false;
  }
  const weekData = appState.weeks?.[context.weekKey];
  const blueprint = oneOffBlueprint(appState,
    getProgramById(appState.activeProgramId)?.days?.[context.day] || {});
  const snapshot = _snapshotDay(weekData, context.day);

  if (validation.mode === 'alternative') {
    return _addAlternative({ context, newName, appState, blueprint, snapshot, customSnapshot });
  }

  const res = applyExerciseSwap(weekData, context.day, context.sourceLift, newName, blueprint, {
    oldMode: preferredSetMode(appState, context.sourceLift),
    newMode: preferredSetMode(appState, newName),
  });
  if (!res.ok) {
    if (res.reason === 'logged-work') {
      return _addAlternative({ context, newName, appState, blueprint, snapshot, customSnapshot });
    }
    _restoreCustomExercises(appState, customSnapshot);
    _refuseSwap(res, newName);
    return false;
  }
  return _commitDayChange({
    appState, weekKey: context.weekKey, selectedDay: context.day, snapshot, customSnapshot, newName,
    sourceName: context.sourceLift,
    message: `Swapped to ${newName}`,
  });
}

/** Resolve a typed name to the catalogue's own spelling when it is known. */
/**
 * A typed name becomes the catalogue's own spelling when it is known. An
 * unknown name is a CUSTOM exercise, so it is sanitised before it can enter
 * state — the name is display text, and removing HTML metacharacters here means
 * no later renderer can turn it into markup (see `sanitizeExerciseName`).
 */
function typedExerciseName(raw) {
  const typed = String(raw || '').trim();
  if (!typed) return null;
  const known = resolveExercise(typed);
  if (known) return known.name;
  return sanitizeExerciseName(typed) || null;
}

/**
 * Validate a typed name first, then register a new custom exercise in memory
 * and let the single swap/alternative save commit both. A refused pick or a
 * failed write restores the customExercises snapshot with the day snapshot.
 */
function _runTypedSwap(rawName, { closeLibrary = false } = {}) {
  const name = typedExerciseName(rawName);
  if (!name) {
    showToast(_swapContext?.mode === 'alternative' ? 'Type an exercise name to add' : 'Type an exercise name to swap in');
    return false;
  }
  const appState = _getState();
  const validation = _validateSwapRequest(name, appState);
  if (!validation.ok) {
    if (validation.reason === 'stale') _stopStaleSwap();
    else _refuseSwap(validation, name);
    return false;
  }
  const registration = _registerCustomExercise(name, appState);
  if (!registration.name) return false;

  const finalValidation = _validateSwapRequest(registration.name, appState);
  if (!finalValidation.ok) {
    _restoreCustomExercises(appState, registration.snapshot);
    if (finalValidation.reason === 'stale') _stopStaleSwap();
    else _refuseSwap(finalValidation, registration.name);
    return false;
  }
  if (closeLibrary) closeAddExerciseModal();
  executeSwapExercise(registration.name, { customSnapshot: registration.snapshot });
  return true;
}

export function confirmCustomSwap() {
  const input = /** @type {HTMLInputElement|null} */ (document.getElementById('swapCustomInput'));
  if (_runTypedSwap(input?.value) && input) input.value = '';
}

/**
 * Reset the shared library modal for a mode without opening it, so a hand-off
 * from another dialog can open it with a single history marker.
 * @param {'add'|'swap'} mode
 * @param {string} [liftName]
 */
function prepareLibraryModal(mode, liftName) {
  const modal = document.getElementById('addExerciseModal');
  if (!modal) return null;
  _libraryMode = mode;
  if (mode === 'add') {
    _pickerMultiMode = false;
    _pickerSelection = [];
  } else {
    _pickerMultiMode = false;
    _pickerSelection = [];
  }
  const searchInput = /** @type {HTMLInputElement|null} */ (document.getElementById('elSearchInput'));
  const customInput = /** @type {HTMLInputElement|null} */ (document.getElementById('customExerciseTextInput'));
  const categoryFilter = /** @type {HTMLSelectElement|null} */ (document.getElementById('elCategoryFilter'));
  const equipmentFilter = /** @type {HTMLSelectElement|null} */ (document.getElementById('elEquipmentFilter'));
  const muscleFilter = /** @type {HTMLSelectElement|null} */ (document.getElementById('elMuscleFilter'));
  if (searchInput) searchInput.value = '';
  if (customInput) customInput.value = '';
  if (categoryFilter) categoryFilter.value = '';
  if (equipmentFilter) equipmentFilter.value = '';
  if (muscleFilter) muscleFilter.value = '';
  renderExerciseLibraryList('');

  // The same five groups, relabelled for what the pick will do. Search results
  // overwrite the result summary, so the intent is carried on the title (which
  // results never touch) and in the accessible name.
  const title = modal.querySelector('.el-title');
  if (title) title.textContent = mode === 'swap' ? 'Swap Exercise' : 'Add Exercise';
  modal.setAttribute('aria-label', mode === 'swap' ? `Swap ${liftName || ''}`.trim() : 'Add Exercise');
  // The typed-name row means the same thing in both modes; only the nouns
  // change, so the control never promises to ADD while the pick would swap.
  if (customInput) {
    customInput.placeholder = mode === 'swap' ? 'Or type any exercise to swap in…' : 'Or type a custom exercise name…';
    customInput.setAttribute('aria-label', mode === 'swap' ? 'Exercise to swap in' : 'Custom exercise name');
  }
  const customBtn = document.getElementById('elCustomAddBtn');
  if (customBtn) customBtn.textContent = mode === 'swap' ? 'Swap' : 'Add';
  renderPickerSelectionTray();
  return modal;
}

/** Open the shared exercise library in one mode. */
function openLibraryModal(mode) {
  const modal = prepareLibraryModal(mode);
  if (!modal) return;
  modal.classList.add('active');
  openManagedModal(modal);
  setTimeout(() => /** @type {HTMLInputElement|null} */ (document.getElementById('elSearchInput'))?.focus(), 80);
}

/** From the swap sheet: browse the same library the add flow uses. */
export function openSwapLibrary(liftName) {
  const name = _swapContext?.sourceLift || liftName;
  if (!name) return;
  if (_swapContext && liftName && liftName !== _swapContext.sourceLift) {
    _stopStaleSwap();
    return;
  }
  const swapRoot = document.getElementById('swapExerciseModal');
  const modal = prepareLibraryModal('swap', name);
  if (!modal) return;
  if (_swapContext?.mode === 'alternative') {
    const title = modal.querySelector('.el-title');
    if (title) title.textContent = 'Add Alternative';
    modal.setAttribute('aria-label', `Add alternative to ${name}`);
    const customInput = /** @type {HTMLInputElement|null} */ (document.getElementById('customExerciseTextInput'));
    if (customInput) {
      customInput.placeholder = 'Or type any exercise to add…';
      customInput.setAttribute('aria-label', 'Exercise to add as an alternative');
    }
    const customBtn = document.getElementById('elCustomAddBtn');
    if (customBtn) customBtn.textContent = 'Add';
  }
  // ONE history marker for the pair. Closing the swap sheet and immediately
  // opening the library as two separate managed modals raced history.back()
  // against pushState() and popped past the app entry (about:blank) — the same
  // defect the photo viewer fixed with this helper.
  swapRoot?.classList.remove('active');
  replaceManagedModal(swapRoot, modal);
  setTimeout(() => /** @type {HTMLInputElement|null} */ (document.getElementById('elSearchInput'))?.focus(), 80);
}

export function openAddExerciseModal() {
  openLibraryModal('add');
}

export function closeAddExerciseModal() {
  _libraryMode = 'add';
  _pickerMultiMode = false;
  _pickerSelection = [];
  const modal = document.getElementById('addExerciseModal');
  if (!modal) return;
  modal.classList.remove('active');
  closeManagedModal(modal);
  renderPickerSelectionTray();
  const title = modal.querySelector('.el-title');
  if (title) title.textContent = 'Add Exercise';
  modal.setAttribute('aria-label', 'Add Exercise');
  const customInput = /** @type {HTMLInputElement|null} */ (document.getElementById('customExerciseTextInput'));
  if (customInput) {
    customInput.placeholder = 'Or type a custom exercise name…';
    customInput.setAttribute('aria-label', 'Custom exercise name');
  }
  const customBtn = document.getElementById('elCustomAddBtn');
  if (customBtn) customBtn.textContent = 'Add';
}

/**
 * One pick handler for both modes: the library row only knows the name it
 * carries, and this is the only place that decides what picking it means.
 */
export function pickExerciseFromLibrary(name) {
  if (!name) return;
  if (_libraryMode === 'swap') {
    // Read the mode before closing: closing resets it.
    closeAddExerciseModal();
    executeSwapExercise(name);
    return;
  }
  if (_pickerMultiMode) {
    selectExerciseForMulti(name);
    return;
  }
  addExerciseToDayFromLibrary(name);
}

export function confirmAddExercise() {
  const customInput = /** @type {HTMLInputElement|null} */ (document.getElementById('customExerciseTextInput'));
  const typed = customInput?.value;
  if (!typed || !String(typed).trim()) {
    showToast(_libraryMode === 'swap'
      ? (_swapContext?.mode === 'alternative' ? 'Type an exercise name to add' : 'Type an exercise name to swap in')
      : 'Type a custom exercise name first');
    return;
  }
  const name = typedExerciseName(typed);
  if (_libraryMode === 'swap') {
    if (_runTypedSwap(name, { closeLibrary: true }) && customInput) customInput.value = '';
    return;
  }
  // A typed catalogue name must not become a duplicate custom exercise.
  if (!resolveExercise(name)) saveNewCustomExerciseToLibrary(name);
  addExerciseToDayFromLibrary(name);
  if (customInput) customInput.value = '';
}
