// @ts-check
// =============================================================================
// EXERCISE LIBRARY MODEL (js/exercises/library-model.js) — Roadmap §25 / EX1
// + Exercise Library 2.0
//
// PURE. The browse screen's numbers: what matches, how much is shown, whether
// there is more, and what to offer when nothing matches.
//
// The count is never re-derived. `filterExercises` is the one catalogue filter,
// so the figure under the search field and the rows below it cannot disagree —
// the defect this screen exists to fix.
// =============================================================================
import {
  EQUIPMENT_LABELS, EXERCISES, EXERCISE_CATEGORY_LABELS, EXERCISE_TYPE_LABELS,
  MOVEMENT_PATTERNS, MOVEMENT_PATTERN_LABELS, MUSCLE_GROUPS,
  filterExercises, normaliseExerciseName, resolveExercise,
} from './catalog.js';
import {
  readAvailableEquipment, EQUIPMENT_KEYS, EQUIPMENT_LABELS as PROFILE_EQUIPMENT_LABELS,
} from '../equipment-profiles.js';
import { isValidWorkingSet } from '../set-utils.js';
import { anatomyLabel } from './anatomy-model.js';
import { customExerciseAliases } from './custom-exercises.js';
import { getExerciseTechnique } from './technique.js';
import { bundledProgramCount } from './program-frequency.js';

/** Rows per page. The catalogue is 5,718 entries; all of it in one DOM is not. */
export const LIBRARY_PAGE_SIZE = 40;

/** Catalogue focus options for the filter sheet. Default prioritises guides/common. */
export const LIBRARY_CATALOGUE_OPTIONS = Object.freeze([
  ['', 'Guides & common first'],
  ['extended', 'Extended catalogue only'],
]);

/** Identity set with a complete structured form guide (cached; pure). */
const GUIDED_IDS = new Set(EXERCISES
  .filter((item) => getExerciseTechnique(item.id).coverage === 'complete')
  .map((item) => item.id));

/** Options for the filter selects, from the same vocabulary the rows use. */
export const LIBRARY_FILTERS = Object.freeze({
  muscleGroups: Object.freeze(Object.entries(MUSCLE_GROUPS).map(([id, group]) => [id, group.label])),
  categories: Object.freeze(Object.entries(EXERCISE_CATEGORY_LABELS)),
  equipment: Object.freeze(Object.entries(EQUIPMENT_LABELS)),
  movements: Object.freeze(MOVEMENT_PATTERNS.map((id) => [id, MOVEMENT_PATTERN_LABELS[id] || id])),
  types: Object.freeze(Object.entries(EXERCISE_TYPE_LABELS)),
});

export const LIBRARY_SORT_OPTIONS = Object.freeze([
  ['', 'Catalogue order'],
  ['name', 'Name A–Z'],
  ['recent', 'Recently performed'],
  ['favourites', 'Favourites first'],
]);

/** Top-level discovery scopes shown as tabs above the list. */
export const LIBRARY_SCOPES = Object.freeze([
  ['', 'All'],
  ['favourites', 'Favourites'],
  ['recent', 'Recent'],
  ['custom', 'My exercises'],
]);

/** @param {number|string|undefined} value @param {number} fallback */
function positiveInt(value, fallback) {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** @param {any} state @param {string} name */
function isCustomArchived(state, name) {
  const prefs = state?.settings?.exercisePrefs;
  const key = `name:${String(name || '').trim().toLowerCase()}`;
  return prefs?.[key]?.custom?.archived === true;
}

/**
 * The athlete's own exercises, alphabetically, without blanks, catalogue
 * aliases, archived entries or case-insensitive duplicates. Imported/legacy
 * states can carry any of those; the library must not render the same lift twice.
 * @param {any} state
 */
export function customExerciseNames(state) {
  const seen = new Set();
  const names = [];
  for (const raw of Array.isArray(state?.customExercises) ? state.customExercises : []) {
    const name = String(raw || '').trim();
    if (!name) continue;
    if (resolveExercise(name)) continue; // already a catalogue row
    if (isCustomArchived(state, name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names.sort((a, b) => a.localeCompare(b));
}

/**
 * Recently added custom exercises in reverse insertion order. Existing
 * `customExercises` order is preserved; catalogue additions are not tracked as
 * user data.
 * @param {any} state
 * @param {number} limit
 */
export function recentlyAddedExercises(state, limit = 4) {
  const seen = new Set();
  const out = [];
  const list = Array.isArray(state?.customExercises) ? state.customExercises : [];
  for (let index = list.length - 1; index >= 0 && out.length < limit; index -= 1) {
    const name = String(list[index] || '').trim();
    if (!name || resolveExercise(name) || isCustomArchived(state, name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/**
 * Recently performed exercise names, newest dated completed session first.
 * Uses the same canonical alias resolution and completed-set predicate as the
 * logger, without inventing a date for undated legacy stats.
 * @param {any} state
 * @param {number} limit
 */
export function recentlyPerformedExercises(state, limit = 6) {
  /** @type {Map<string, { name:string, date:string }>} */
  const latest = new Map();
  for (const week of Object.values(state?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    for (const [day, lifts] of Object.entries(week.lifts || {})) {
      const date = String(week.dates?.[day] || '');
      if (!date) continue;
      for (const [storedName, sets] of Object.entries(lifts || {})) {
        if (!Array.isArray(sets)) continue;
        if (!sets.some(isValidWorkingSet)) continue;
        const item = resolveExercise(storedName);
        const name = item?.name || String(storedName || '').trim();
        if (!name || isCustomArchived(state, name)) continue;
        const key = item?.id || `custom:${name.toLowerCase()}`;
        const row = latest.get(key) || { name, date };
        if (date > row.date) row.date = date;
        latest.set(key, row);
      }
    }
  }
  return [...latest.values()]
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
    .slice(0, Math.max(0, Math.floor(limit)))
    .map((row) => row.name);
}

/**
 * Names that share a meaningful word with a query that found nothing. This is a
 * near-miss list, not a second search: it only runs when the exact search is
 * empty, so a typo never buries the real results.
 * @param {string} query
 * @param {number} limit
 */
export function similarExercises(query, limit = 6) {
  const tokens = normaliseExerciseName(query).split(' ').filter((token) => token.length >= 3);
  if (!tokens.length) return [];
  // A typo too many is the common no-match, so retry with the last letter of
  // each word dropped ("benchh" → "bench") before giving up on the athlete.
  const stems = tokens.map((token) => token.slice(0, -1)).filter((stem) => stem.length >= 3);
  /** @type {Array<{ item: any, score: number }>} */
  const matches = [];
  for (const item of EXERCISES) {
    const haystacks = [item.name, ...(item.aliases || [])].map(normaliseExerciseName);
    // COVERAGE, not any-word: a multi-word typo must not suggest every exercise
    // that happens to share "barbell". Matching more of the typed words wins.
    const tokenHits = tokens.filter((token) => haystacks.some((haystack) => haystack.includes(token))).length;
    const stemHits = stems.filter((stem) => haystacks.some((haystack) => haystack.includes(stem))).length;
    if (!tokenHits && !stemHits) continue;
    const startsWithTyped = haystacks.some((haystack) =>
      tokens.some((token) => haystack.startsWith(token)) || stems.some((stem) => haystack.startsWith(stem)));
    const score = tokenHits * 10 + stemHits * 3 + (startsWithTyped ? 2 : 0);
    matches.push({ item, score });
  }
  // Relevance first, then a stable alphabetical tiebreak so the same typo
  // always offers the same six rows.
  matches.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return matches.slice(0, Math.max(0, Math.floor(limit))).map((match) => match.item);
}

/** @param {any} state */
function favouriteMap(state) {
  const map = state?.settings?.favouriteExercises;
  return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
}

/**
 * Describe the active filters for chips and the clear control.
 * @param {Record<string, any>} filters
 */
export function activeFilterChips(filters) {
  const chips = [];
  const query = String(filters.query || '').trim();
  if (query) chips.push({ key: 'query', label: `Search: ${query}` });
  if (filters.muscleGroup) {
    const label = MUSCLE_GROUPS[filters.muscleGroup]?.label || filters.muscleGroup;
    chips.push({ key: 'muscleGroup', label: `Muscle: ${label}` });
  }
  if (filters.muscle) chips.push({ key: 'muscle', label: `Region: ${anatomyLabel(filters.muscle)}` });
  if (filters.category) chips.push({ key: 'category', label: `Category: ${EXERCISE_CATEGORY_LABELS[filters.category] || filters.category}` });
  if (filters.movement) chips.push({ key: 'movement', label: `Pattern: ${MOVEMENT_PATTERN_LABELS[filters.movement] || filters.movement}` });
  if (filters.type) chips.push({ key: 'type', label: `Type: ${EXERCISE_TYPE_LABELS[filters.type] || filters.type}` });
  if (filters.equipment) chips.push({ key: 'equipment', label: `Equipment: ${EQUIPMENT_LABELS[filters.equipment] || filters.equipment}` });
  if (filters.availableOnly) chips.push({ key: 'availableOnly', label: 'Available with my kit' });
  if (filters.favouritesOnly) chips.push({ key: 'favouritesOnly', label: 'Favourites' });
  if (filters.sort) {
    const label = LIBRARY_SORT_OPTIONS.find(([id]) => id === filters.sort)?.[1] || filters.sort;
    chips.push({ key: 'sort', label: `Sort: ${label}` });
  }
  if (filters.catalogue === 'extended') {
    chips.push({ key: 'catalogue', label: 'Catalogue: Extended only' });
  }
  return chips;
}

/**
 * @param {any} state
 * @param {{
 *   query?:string, category?:string, equipment?:string, muscleGroup?:string,
 *   movement?:string, type?:string, muscle?:string,
 *   availableOnly?:boolean, favouritesOnly?:boolean, sort?:string,
 *   scope?:string, catalogue?:string, page?:number, pageSize?:number
 * }} [options]
 */
export function buildLibraryModel(state, options = {}) {
  const query = String(options.query || '');
  const category = String(options.category || '');
  const equipment = String(options.equipment || '');
  const muscleGroup = String(options.muscleGroup || '');
  const movement = String(options.movement || '');
  const type = String(options.type || '');
  const muscle = String(options.muscle || '');
  const availableOnly = options.availableOnly === true;
  const scope = ['favourites', 'recent', 'custom'].includes(options.scope)
    ? String(options.scope)
    : (options.favouritesOnly === true ? 'favourites' : '');
  const favouritesOnly = options.favouritesOnly === true || scope === 'favourites';
  const sort = String(options.sort || '');
  const catalogueFocus = options.catalogue === 'extended' ? 'extended' : '';
  const pageSize = positiveInt(options.pageSize, LIBRARY_PAGE_SIZE);
  const page = positiveInt(options.page, 1);

  const activeProfile = readAvailableEquipment(state);
  const filters = {
    query, category, equipment, muscleGroup, movement, type, muscle,
    availableOnly, favouritesOnly, sort, scope, catalogue: catalogueFocus,
  };
  const catalogueFilters = {
    query, category, equipment, muscleGroup, movement, type, muscle,
    availableEquipment: availableOnly ? activeProfile : null,
  };
  const favourites = favouriteMap(state);
  const favouriteNames = new Set(Object.keys(favourites).filter((key) => favourites[key]));
  const isFavouriteItem = (item) => favouriteNames.has(item.id) || favouriteNames.has(item.name);
  let catalogue = filterExercises(catalogueFilters);
  if (catalogueFocus === 'extended') catalogue = catalogue.filter((item) => !GUIDED_IDS.has(item.id));
  if (favouritesOnly) catalogue = catalogue.filter(isFavouriteItem);
  const total = catalogue.length;

  const hasQuery = Boolean(query.trim());
  const hasFacet = Boolean(category || equipment || muscleGroup || movement || type || muscle || availableOnly || catalogueFocus);
  const filtered = Boolean(hasQuery || hasFacet || favouritesOnly || scope);
  // Custom exercises carry no catalogue muscle/equipment data, so a FACET
  // filter cannot honestly include them (the picker makes the same call). A
  // text query is different: it must find the athlete's own exercises too, or
  // "Create your own" adds a lift the library cannot search for.
  const allCustom = customExerciseNames(state);
  // Custom names are display text, not catalogue-normalised labels: keep their
  // parentheses (so "Sled Drag (custom)" is findable by "custom") but ignore the
  // straight/typographic apostrophe difference.
  const customSearchKey = (value) => String(value || '').toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
  const queryKey = hasQuery ? customSearchKey(query) : '';
  const favouriteCustom = (name) => {
    const key = resolveExercise(name)?.id || name;
    return favouriteNames.has(key) || favouriteNames.has(name);
  };
  const matchesCustomQuery = (name) => !queryKey
    || customSearchKey(name).includes(queryKey)
    || customExerciseAliases(state, name).some((alias) => customSearchKey(alias).includes(queryKey));
  const recentOrder = recentlyPerformedExercises(state, 400);
  const recentNameKeys = new Set(recentOrder.map((name) => customSearchKey(name)));
  const recentRank = new Map(recentOrder.map((name, index) => [resolveExercise(name)?.id || resolveExercise(name)?.name || name, index]));
  const recentRankForName = (name) => {
    const item = resolveExercise(name);
    if (item) return recentRank.has(item.id) ? recentRank.get(item.id) : 1e9;
    const key = customSearchKey(name);
    const index = recentOrder.findIndex((recent) => customSearchKey(recent) === key);
    return index >= 0 ? index : 1e9;
  };
  let custom;
  if (scope === 'favourites') {
    custom = hasFacet || hasQuery ? [] : allCustom.filter(favouriteCustom);
  } else if (scope === 'recent') {
    if (hasFacet) {
      custom = [];
      catalogue = [];
    } else {
      catalogue = catalogue.filter((item) => recentRank.has(item.id));
      custom = allCustom.filter((name) => recentNameKeys.has(customSearchKey(name)) && matchesCustomQuery(name));
      const recentCustom = custom.slice().sort((a, b) => recentRankForName(a) - recentRankForName(b) || a.localeCompare(b));
      custom = recentCustom;
      catalogue = [...catalogue].sort((a, b) =>
        recentRankForName(a.name) - recentRankForName(b.name) || a.name.localeCompare(b.name));
    }
  } else if (scope === 'custom') {
    catalogue = [];
    custom = hasFacet ? [] : allCustom.filter(matchesCustomQuery);
    // My exercises leads with recently added custom lifts, then alphabetical.
    const addedOrder = recentlyAddedExercises(state, 500).map(customSearchKey);
    custom = [...custom].sort((a, b) => {
      const ai = addedOrder.indexOf(customSearchKey(a));
      const bi = addedOrder.indexOf(customSearchKey(b));
      return (ai < 0 ? 1e9 : ai) - (bi < 0 ? 1e9 : bi) || a.localeCompare(b);
    });
  } else if (!hasQuery) {
    custom = hasFacet ? [] : allCustom;
  } else {
    custom = hasFacet || !queryKey ? [] : allCustom.filter(matchesCustomQuery);
  }
  const all = catalogue.length + custom.length;

  // Default discovery prioritises the athlete's own lifts, then exercises used by
  // bundled programmes (most frequent first), then every complete form guide,
  // then the extended imported catalogue alphabetically. Search and explicit
  // sorts keep their own ordering, and every identity remains reachable.
  if (!sort && !hasQuery && scope !== 'recent' && scope !== 'custom' && catalogueFocus !== 'extended') {
    const priority = (item) => {
      const owned = recentRank.has(item.id) || isFavouriteItem(item) ? 1 : 0;
      const programmed = bundledProgramCount(item.id) > 0 ? 1 : 0;
      const guided = GUIDED_IDS.has(item.id) ? 1 : 0;
      return { owned, programmed, guided, frequency: bundledProgramCount(item.id) };
    };
    const keys = new Map(catalogue.map((item) => [item.id, priority(item)]));
    catalogue = [...catalogue].sort((a, b) => {
      const ka = keys.get(a.id);
      const kb = keys.get(b.id);
      return (kb.owned - ka.owned)
        || (kb.programmed - ka.programmed)
        || (kb.frequency - ka.frequency)
        || (kb.guided - ka.guided)
        || a.name.localeCompare(b.name);
    });
  }

  if (sort === 'name') {
    catalogue = [...catalogue].sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === 'recent' && scope !== 'recent') {
    catalogue = [...catalogue].sort((a, b) =>
      recentRankForName(a.name) - recentRankForName(b.name)
      || a.name.localeCompare(b.name));
  } else if (sort === 'favourites') {
    catalogue = [...catalogue].sort((a, b) =>
      Number(isFavouriteItem(b)) - Number(isFavouriteItem(a))
      || a.name.localeCompare(b.name));
  }

  // The page size is a ROW budget, not a catalogue-only budget. Custom rows
  // lead the unfiltered list (the athlete's own lifts are the ones they look
  // for), and the catalogue fills the rest of the same 40-row page. Appending
  // custom rows after 40 catalogue rows made a newly created exercise land
  // below the fold and made page one 41 rows tall.
  const visibleCustom = custom.slice(0, page * pageSize);
  const catalogueLimit = Math.max(0, page * pageSize - visibleCustom.length);
  const items = catalogue.slice(0, catalogueLimit);
  const shown = items.length + visibleCustom.length;
  const hasMore = shown < all;

  const chipFilters = activeFilterChips(filters);
  const filterCount = chipFilters.filter((chip) => chip.key !== 'query' && chip.key !== 'favouritesOnly').length;
  const availableProfile = state?.settings?.equipmentProfiles?.find(
    (profile) => profile?.id === state?.settings?.activeEquipmentProfileId,
  );
  const availableLabels = EQUIPMENT_KEYS
    .filter((key) => activeProfile[key])
    .map((key) => PROFILE_EQUIPMENT_LABELS[key] || key);

  return {
    filters,
    scope,
    page,
    pageSize,
    total: catalogue.length,
    shown,
    all,
    items,
    custom: visibleCustom,
    customTotal: custom.length,
    hasMore,
    nextPageSize: Math.min(pageSize, Math.max(0, all - shown)),
    filtered,
    countLabel: shown < all
      ? `${shown} of ${all} exercise${all === 1 ? '' : 's'}`
      : `${all} exercise${all === 1 ? '' : 's'}`,
    libraryCount: EXERCISES.length,
    reviewedCount: GUIDED_IDS.size,
    suggestions: all === 0 && query.trim() && !scope ? similarExercises(query) : [],
    activeFilters: chipFilters,
    hasActiveFilters: chipFilters.length > 0,
    activeFilterCount: filterCount,
    recentlyPerformed: filtered ? [] : recentlyPerformedExercises(state, 6),
    recentlyAdded: filtered ? [] : recentlyAddedExercises(state, 4),
    availableEquipment: activeProfile,
    availableProfileName: availableProfile?.name || 'My gym',
    availableEquipmentLabels: availableLabels,
    favouriteCount: favouriteNames.size,
    muscleSelected: muscle || null,
  };
}
