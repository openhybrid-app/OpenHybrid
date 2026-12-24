// @ts-check
// =============================================================================
// EXERCISE LIBRARY VIEW (js/exercises/view-library.js)
// — Roadmap §25 / EX1 + Exercise Library 2.0
//
// The standalone browse screen: a pushed face of Train, not a modal inside a
// workout. It answers "what can I do and how do I train it?" with search,
// multi-filters, equipment availability, favourites, recents, an interactive
// anatomical browser and direct navigation into filtered results.
//
// `paintLibrary` is the one full paint (opening the screen). Search, filters,
// Show more and anatomy selection use `updateLibrary`, which replaces only the
// live regions — replacing the whole screen on every keystroke destroyed the
// input's focus and caret.
// =============================================================================
import { icon } from '../ui/icons.js';
import { escapeHtml } from '../util.js';
import {
  equipmentLabel, filterExercises, MUSCLE_GROUPS,
} from './catalog.js';
import {
  ANATOMY_BROWSER_REGIONS, anatomyLabel, countExercisesByGroup, countExercisesByMuscle,
} from './anatomy-model.js';
import { anatomyFigureHTML } from './anatomy-visual.js';
import { favouriteStarHTML } from './favourites.js';
import { buildLibraryModel, LIBRARY_CATALOGUE_OPTIONS, LIBRARY_FILTERS, LIBRARY_SCOPES, LIBRARY_SORT_OPTIONS } from './library-model.js';
import { bestE1rmLabel } from './pr-label.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';

/**
 * @typedef {Object} LibraryFilters
 * @property {string} query
 * @property {string} category
 * @property {string} equipment
 * @property {string} muscleGroup
 * @property {string} movement
 * @property {string} type
 * @property {string} muscle
 * @property {boolean} availableOnly
 * @property {boolean} favouritesOnly
 * @property {string} sort
 * @property {string} scope
 * @property {string} catalogue
 * @property {number} page
 */

/** @returns {LibraryFilters} */
export function emptyLibraryFilters() {
  return {
    query: '', category: '', equipment: '', muscleGroup: '', movement: '', type: '',
    muscle: '', availableOnly: false, favouritesOnly: false, sort: '', scope: '', catalogue: '', page: 1,
  };
}

/** @param {Partial<LibraryFilters>|null|undefined} filters @returns {LibraryFilters} */
function normaliseFilters(filters) {
  return { ...emptyLibraryFilters(), ...(filters || {}) };
}

function optionsHTML(entries, selected) {
  return entries.map(([id, label]) =>
    `<option value="${escapeHtml(id)}"${id === selected ? ' selected' : ''}>${escapeHtml(String(label))}</option>`).join('');
}

function bestLabel(state, name) {
  const text = bestE1rmLabel(state, name);
  return text ? `<span class="el-pr">${escapeHtml(text)}</span>` : '';
}

/**
 * One row. The name is the row's action (open the detail); the star is a
 * sibling, so a tap cannot land on two things.
 */
function rowHTML(state, item) {
  const name = item.name || item;
  const meta = item.custom
    ? 'Custom exercise'
    : `${equipmentLabel(item.equipment?.[0] || '') || '—'} · ${(item.movement || '').replaceAll('_', ' ')}`;
  return `<div class="el-exercise-row">
    <button type="button" class="el-chip tactile-scale" data-action="open-exercise-detail" data-exname="${escapeHtml(name)}">
      <span class="el-chip-copy"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(meta)}</small></span>${bestLabel(state, name)}
    </button>
    ${favouriteStarHTML(state, name, { action: 'ex-lib-favourite' })}
  </div>`;
}

function customSectionHTML(state, model) {
  if (!model.custom.length) return '';
  const label = model.scope === 'custom'
    ? ''
    : `<div class="el-cat-label">Your exercises · ${model.customTotal}</div>`;
  return label + model.custom.map((name) => rowHTML(state, { name, custom: true })).join('');
}

function suggestionsHTML(state, model) {
  if (!model.suggestions.length) return '';
  const query = model.filters.query.trim();
  return `<div class="el-cat-label">No exact match${query ? ` for “${escapeHtml(query)}”` : ''}. These come close:</div>`
    + model.suggestions.map((item) => rowHTML(state, item)).join('');
}

function emptyHTML(model) {
  if (model.all || model.suggestions.length) return '';
  if (model.scope === 'recent' && !model.filters.query.trim()) {
    return `<div class="el-empty" data-lib-empty="recent">No recently performed exercises yet. Log a workout and it will appear here.
      <button type="button" class="lib-empty-clear" data-action="ex-lib-scope" data-scope="">Browse all exercises</button></div>`;
  }
  if (model.scope === 'custom' && !model.filters.query.trim()) {
    return '<div class="el-empty" data-lib-empty="custom">No custom exercises yet. Add one below and it stays on this device.</div>';
  }
  if (model.scope === 'favourites' && !model.filters.query.trim()) {
    return `<div class="el-empty" data-lib-empty="favourites">No favourites yet. Star an exercise to keep it here.
      <button type="button" class="lib-empty-clear" data-action="ex-lib-scope" data-scope="">Browse all exercises</button></div>`;
  }
  if (!model.filtered) return '<div class="el-empty">No exercises in the library yet.</div>';
  const bits = [];
  if (model.filters.muscle) bits.push(`region ${anatomyLabel(model.filters.muscle)}`);
  if (model.filters.muscleGroup) bits.push(`${MUSCLE_GROUPS[model.filters.muscleGroup]?.label || model.filters.muscleGroup} muscle group`);
  if (model.filters.equipment) bits.push(equipmentLabel(model.filters.equipment));
  if (model.filters.availableOnly) bits.push('available equipment');
  return `<div class="el-empty">No matches${bits.length ? ` for ${escapeHtml(bits.join(' + '))}` : ''}. Try a broader search or clear a filter.</div>
    ${model.hasActiveFilters ? '<button type="button" class="lib-empty-clear" data-action="ex-lib-clear-filters">Clear all filters</button>' : ''}`;
}

function listHTML(state, model) {
  if (model.scope === 'recent' && !model.filtered) {
    // Recent tab: custom rows participate in the same recency list.
    return customSectionHTML(state, model)
      + model.items.map((item) => rowHTML(state, item)).join('')
      + emptyHTML(model);
  }
  return customSectionHTML(state, model)
    + model.items.map((item) => rowHTML(state, item)).join('')
    + emptyHTML(model)
    + suggestionsHTML(state, model);
}

/** Top-level discovery tabs: All / Favourites / Recent / My exercises. */
function scopeTabsHTML(model) {
  const scope = model.scope || '';
  return `<nav class="lib-tabs" aria-label="Exercise library view">${LIBRARY_SCOPES.map(([id, label]) =>
    `<button type="button" class="lib-tab${scope === id ? ' is-active' : ''}" data-action="ex-lib-scope"
      data-scope="${escapeHtml(id)}" aria-pressed="${scope === id}">${escapeHtml(label)}</button>`).join('')}</nav>`;
}

/** Active filter chips + clear. The container stays mounted for live updates. */
function activeFiltersHTML(model) {
  const chips = model.activeFilters.filter((chip) => chip.key !== 'query' && chip.key !== 'favouritesOnly');
  if (!chips.length) return '<div class="lib-active-filters" id="exLibActiveFilters"></div>';
  return `<div class="lib-active-filters" id="exLibActiveFilters">
    <div class="lib-active-filters__chips">${chips.map((chip) =>
      `<button type="button" class="lib-filter-chip" data-action="ex-lib-remove-filter" data-filter="${escapeHtml(chip.key)}"
        aria-label="Remove filter: ${escapeHtml(chip.label)}">${escapeHtml(chip.label)} ${icon('close', { size: 12 })}</button>`).join('')}</div>
    <button type="button" class="lib-clear-filters" data-action="ex-lib-clear-filters">Clear</button>
  </div>`;
}

/**
 * Interactive anatomical browsing: original licence-cleared front/back figures
 * with tappable regions, a native keyboard/AT selector and real exercise counts.
 */
function anatomyHTML(state, filters, model) {
  const baseFilters = {
    query: filters.query || '',
    category: filters.category || '',
    equipment: filters.equipment || '',
    muscleGroup: filters.muscleGroup || '',
    movement: filters.movement || '',
    type: filters.type || '',
    availableEquipment: filters.availableOnly ? model.availableEquipment : null,
  };
  const baseExercises = filterExercises(baseFilters);
  const muscleCounts = countExercisesByMuscle(baseExercises);
  const groupCounts = countExercisesByGroup(baseExercises);
  const selected = filters.muscle || '';
  const selectedCount = selected ? muscleCounts[selected] : null;
  const labels = Object.fromEntries(Object.keys(muscleCounts).map((key) => [key, anatomyLabel(key)]));
  const valueText = Object.fromEntries(Object.keys(muscleCounts).map((key) => {
    const row = muscleCounts[key];
    return [key, row.primary > 0 ? `${row.primary} primary · ${row.secondary + row.supporting} assisting` : `${row.total} exercises`];
  }));
  const figure = (view, title) => `<figure class="lib-anatomy__figure">
      <figcaption>${title}</figcaption>
      ${anatomyFigureHTML({
        view, mode: 'browse', selected: selected || null, primary: selected ? [selected] : [], secondary: [],
        labels, valueText, interactive: true,
        ariaLabel: `${title} anatomical map. Tap a muscle region to filter exercises`,
      })}
    </figure>`;
  const regionOptions = ANATOMY_BROWSER_REGIONS.map(({ key }) => {
    const count = muscleCounts[key]?.primary || 0;
    return `<option value="${escapeHtml(key)}"${key === selected ? ' selected' : ''}>${escapeHtml(anatomyLabel(key))} (${count})</option>`;
  }).join('');
  const groupButtons = Object.entries(MUSCLE_GROUPS).map(([id, group]) => {
    const count = groupCounts[id]?.primary || 0;
    const active = filters.muscleGroup === id;
    return `<button type="button" class="lib-muscle-group${active ? ' is-active' : ''}" data-lib-group="${escapeHtml(id)}"
      aria-pressed="${active}">${escapeHtml(group.label)} <span>${count}</span></button>`;
  }).join('');
  return `<details class="lib-anatomy" id="exLibAnatomy"${selected ? ' open' : ''}>
    <summary class="lib-anatomy__summary">
      <span class="lib-anatomy__summary-copy">
        <strong id="exLibAnatomyTitle">Browse by muscle</strong>
        <small>${selected ? `${escapeHtml(anatomyLabel(selected))} selected · open to change region` : 'Tap front or back anatomy to filter exercises'}</small>
      </span>
      <span class="lib-anatomy__chevron" aria-hidden="true">▾</span>
    </summary>
    <div class="lib-anatomy__body">
      <div class="lib-anatomy__head">
        <p class="lib-anatomy__hint">Tap the body or choose a region. Counts update with your other filters.</p>
        ${selected
          ? `<button type="button" class="lib-anatomy__clear" data-action="ex-lib-muscle-clear" aria-label="Clear selected muscle region">${escapeHtml(anatomyLabel(selected))} ${icon('close', { size: 12 })}</button>`
          : ''}
      </div>
      <div class="lib-anatomy__views">
        ${figure('front', 'Front')}
        ${figure('back', 'Back')}
      </div>
      <div class="lib-muscle-groups" role="group" aria-label="Muscle groups">${groupButtons}</div>
      <label class="lib-anatomy__select">
        <span>Muscle region</span>
        <select id="exLibRegion" aria-label="Filter by muscle region">
          <option value="">All regions</option>${regionOptions}
        </select>
      </label>
      ${selectedCount
        ? `<p class="lib-anatomy__selected" role="status"><strong>${escapeHtml(anatomyLabel(selected))}</strong>
            · ${selectedCount.primary} primary exercise${selectedCount.primary === 1 ? '' : 's'}
            · ${selectedCount.secondary + selectedCount.supporting} assisting</p>`
        : `<p class="lib-anatomy__note">Muscle credits are qualitative catalogue estimates, not activation percentages.</p>`}
    </div>
  </details>`;
}

/** Body of the mobile filter bottom sheet. */
export function filterSheetBodyHTML(state, filters) {
  const f = normaliseFilters(filters);
  const model = buildLibraryModel(state, f);
  return `<div class="lib-filter-sheet__groups">
    <label class="lib-toggle lib-filter-sheet__toggle">
      <input type="checkbox" id="exLibAvailable" ${f.availableOnly ? 'checked' : ''}>
      <span class="lib-toggle__box" aria-hidden="true"></span>
      <span>Available with my kit</span>
    </label>
    <p class="lib-filter-note">Uses <strong>${escapeHtml(model.availableProfileName)}</strong>${model.availableEquipmentLabels.length ? ` · ${escapeHtml(model.availableEquipmentLabels.slice(0, 4).join(', '))}${model.availableEquipmentLabels.length > 4 ? '…' : ''}` : ''}</p>
    <label><span>Muscle group</span><select id="exLibMuscle" aria-label="Filter by muscle">
      <option value="">All muscles</option>${optionsHTML(LIBRARY_FILTERS.muscleGroups, f.muscleGroup)}
    </select></label>
    <label><span>Equipment</span><select id="exLibEquipment" aria-label="Filter by equipment">
      <option value="">All equipment</option>${optionsHTML(LIBRARY_FILTERS.equipment, f.equipment)}
    </select></label>
    <label><span>Category</span><select id="exLibCategory" aria-label="Filter by category">
      <option value="">All categories</option>${optionsHTML(LIBRARY_FILTERS.categories, f.category)}
    </select></label>
    <label><span>Movement pattern</span><select id="exLibMovement" aria-label="Filter by movement pattern">
      <option value="">All movement patterns</option>${optionsHTML(LIBRARY_FILTERS.movements, f.movement)}
    </select></label>
    <label><span>Exercise type</span><select id="exLibType" aria-label="Filter by exercise type">
      <option value="">All types</option>${optionsHTML(LIBRARY_FILTERS.types, f.type)}
    </select></label>
    <label><span>Catalogue</span><select id="exLibCatalogue" aria-label="Catalogue focus">
      ${optionsHTML(LIBRARY_CATALOGUE_OPTIONS, f.catalogue)}
    </select></label>
    <label><span>Sort by</span><select id="exLibSort" aria-label="Sort exercises">
      ${optionsHTML(LIBRARY_SORT_OPTIONS, f.sort)}
    </select></label>
  </div>`;
}

/** Create/reuse the library filter bottom sheet (same managed-modal contract as plan filters). */
function ensureLibraryFilterSheet() {
  let root = document.getElementById('libraryFilterSheet');
  if (root) return root;
  root = document.createElement('div');
  root.id = 'libraryFilterSheet';
  root.className = 'modal-overlay lib-filter-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'libraryFilterSheetTitle');
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-close-action', 'ex-lib-close-filters');
  root.setAttribute('inert', '');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `<div class="modal-content lib-filter-panel">
    <div class="lib-filter-sheet__head">
      <div>
        <h2 id="libraryFilterSheetTitle">Filters</h2>
        <p id="libraryFilterSheetSummary" class="lib-filter-sheet__summary"></p>
      </div>
      <button type="button" class="settings-close-btn" data-action="ex-lib-close-filters" aria-label="Close filters">${icon('close', { size: 18 })}</button>
    </div>
    <div id="libraryFilterBody" class="lib-filter-sheet__body"></div>
    <div class="lib-filter-sheet__foot">
      <button type="button" class="lib-clear-filters" data-action="ex-lib-clear-filters">Clear all</button>
      <button type="button" class="exercise-detail-cta lib-filter-show" data-action="ex-lib-close-filters" id="libraryFilterShow">
        <span id="libraryFilterShowCount">Show exercises</span>
      </button>
    </div>
  </div>`;
  document.body.appendChild(root);
  return root;
}

/** Open the filter bottom sheet with the current filter state. */
export function openLibraryFilterSheet(state, filters) {
  if (typeof document === 'undefined') return;
  const root = ensureLibraryFilterSheet();
  paintLibraryFilterSheet(state, filters);
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '[data-action="ex-lib-close-filters"]' });
}

/** Close the filter sheet and return modal focus to its trigger. */
export function closeLibraryFilterSheet() {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('libraryFilterSheet');
  if (!root) return;
  root.classList.remove('active');
  closeManagedModal(root);
}

/** Update only the sheet's live count/summary without replacing controls. */
export function updateLibraryFilterSheetLive(state, filters) {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('libraryFilterSheet');
  if (!root) return;
  const f = normaliseFilters(filters);
  const model = buildLibraryModel(state, f);
  const count = root.querySelector('#libraryFilterShowCount');
  if (count) count.textContent = `Show ${model.all} exercise${model.all === 1 ? '' : 's'}`;
  const summary = root.querySelector('#libraryFilterSheetSummary');
  if (summary) {
    summary.textContent = model.activeFilterCount
      ? `${model.activeFilterCount} filter${model.activeFilterCount === 1 ? '' : 's'} active`
      : 'Narrow the catalogue by kit, muscle or movement.';
  }
}

/** Paint/refresh the sheet body and live "Show N exercises" label. */
export function paintLibraryFilterSheet(state, filters) {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('libraryFilterSheet');
  if (!root) return;
  const f = normaliseFilters(filters);
  const body = root.querySelector('#libraryFilterBody');
  if (body) body.innerHTML = filterSheetBodyHTML(state, f);
  updateLibraryFilterSheetLive(state, f);
}

/**
 * @param {any} state
 * @param {Partial<LibraryFilters>} [filters]
 */
export function libraryScreenHTML(state, filters) {
  const f = normaliseFilters(filters);
  const model = buildLibraryModel(state, f);

  return `<div class="library-screen">
    <header class="library-head">
      <button type="button" class="subview-back-btn" data-action="back-to-train-landing" aria-label="Back to Train">
        <span class="subview-back-arrow" aria-hidden="true">←</span><span class="subview-back-label">Back to Train</span>
      </button>
      <h1 class="library-title">Exercises</h1>
      <p class="library-sub">${model.libraryCount.toLocaleString('en-AU')} in the library · ${model.reviewedCount} with a form guide</p>
    </header>
    <div class="el-search-wrap">
      <input type="search" id="exLibSearch" class="el-search" value="${escapeHtml(f.query)}"
        aria-label="Search exercises" placeholder="Search exercises…" autocomplete="off"
        enterkeyhint="search" autocapitalize="none" spellcheck="false">
    </div>
    ${scopeTabsHTML(model)}
    <div class="lib-filterbar">
      <button type="button" class="lib-filter-btn" data-action="ex-lib-open-filters" aria-label="Open filters">
        <span class="lib-filter-btn__label">Filters</span>
        <span class="lib-filter-count" id="exLibFilterCount"${model.activeFilterCount ? '' : ' hidden'}>${model.activeFilterCount}</span>
      </button>
      <span class="lib-filterbar__hint">${model.activeFilterCount ? `${model.activeFilterCount} active` : String(f.query || '').trim() ? 'Search results' : f.catalogue === 'extended' ? 'Extended catalogue' : model.scope === 'favourites' ? 'Starred exercises' : model.scope === 'recent' ? 'Recently performed' : model.scope === 'custom' ? 'Your own exercises' : `${model.reviewedCount} guided first`}</span>
    </div>
    ${activeFiltersHTML(model)}
    ${model.scope === 'custom' ? '' : anatomyHTML(state, f, model)}
    <p id="exLibCount" class="el-result-summary" role="status" aria-live="polite">${escapeHtml(model.countLabel)}</p>
    <div class="el-list" id="exLibList">${listHTML(state, model)}</div>
    <div id="exLibMore">${moreHTML(model)}</div>
    <div class="el-custom-row">
      <input type="text" id="exLibNewName" class="el-custom-input" aria-label="New exercise name"
        placeholder="New exercise…" autocomplete="off" enterkeyhint="done" maxlength="80">
      <button type="button" class="el-custom-add-btn" data-action="ex-lib-create" aria-label="Create custom exercise">Create</button>
    </div>
  </div>`;
}

/**
 * Paint the pushed screen. `filters` is owned by the caller (app.js) so the
 * query survives a re-render and Back does not have to remember it.
 * @param {HTMLElement|null} container
 * @param {any} state
 * @param {LibraryFilters} filters
 */
export function paintLibrary(container, state, filters) {
  if (!container) return;
  container.innerHTML = libraryScreenHTML(state, filters);
}

/**
 * Repaint the mutable parts without touching the search field, scope tabs or
 * Create input. Keeps caret, keyboard and athlete's place.
 * @param {HTMLElement|null} container
 * @param {any} state
 * @param {Partial<LibraryFilters>} filters
 * @param {{ focusSelector?: string, focusName?: string }} [options]
 */
export function updateLibrary(container, state, filters, options = {}) {
  if (!container) return;
  const f = normaliseFilters(filters);
  const model = buildLibraryModel(state, f);

  const count = container.querySelector('#exLibCount');
  if (count) count.textContent = model.countLabel;

  const list = container.querySelector('#exLibList');
  if (list) list.innerHTML = listHTML(state, model);

  const more = container.querySelector('#exLibMore');
  if (more) more.innerHTML = moreHTML(model);

  const active = container.querySelector('#exLibActiveFilters');
  if (active) active.outerHTML = activeFiltersHTML(model);

  const anatomy = container.querySelector('#exLibAnatomy');
  if (anatomy) anatomy.outerHTML = anatomyHTML(state, f, model);

  const filterCount = container.querySelector('#exLibFilterCount');
  if (filterCount instanceof HTMLElement) {
    filterCount.textContent = String(model.activeFilterCount);
    filterCount.hidden = model.activeFilterCount === 0;
  }
  const scope = container.querySelector('.lib-tabs');
  if (scope) scope.outerHTML = scopeTabsHTML(model);

  // Keep the filter sheet's live count/summary in sync without replacing its
  // focused select controls.
  updateLibraryFilterSheetLive(state, f);

  const region = container.querySelector('#exLibRegion');
  if (region instanceof HTMLSelectElement) region.value = f.muscle;

  if (options.focusName) {
    const wanted = options.focusName;
    const row = [...container.querySelectorAll('[data-action="open-exercise-detail"][data-exname]')]
      .find((node) => node.getAttribute('data-exname') === wanted);
    if (row instanceof HTMLElement) row.focus();
  } else if (options.focusSelector) {
    const target = container.querySelector(options.focusSelector);
    if (target instanceof HTMLElement) target.focus();
    else {
      const search = container.querySelector('#exLibSearch');
      if (search instanceof HTMLElement) search.focus();
    }
  }
}

/** The paging control. It names the real number of rows this tap adds. */
function moreHTML(model) {
  if (!model.hasMore) return '';
  const more = Math.max(1, Number(model.nextPageSize) || model.pageSize);
  return `<button type="button" class="el-show-more" data-action="ex-lib-more"
    aria-label="Show ${more} more exercise${more === 1 ? '' : 's'} (${model.shown} of ${model.all} shown)">
    Show ${more} more
  </button>`;
}
