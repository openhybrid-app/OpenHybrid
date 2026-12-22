// @ts-check
// =============================================================================
// PLAN BROWSE (js/programs/browse-model.js)
//
// The pure model behind Plans → Browse. It replaced a chip wall that could not
// be reached: the old Discover surface rendered 16 category chips + 5 level
// chips only while a filter was ALREADY active, and the only elements that set
// one lived in dead code — so 58 programmes were reachable by A–Z scroll or a
// free-text query, and a saved plan could not be found by name at all.
//
// Rules:
//   • ONE facet vocabulary, in training language (no schema keys).
//   • Filtering is honest: a facet that cannot be judged (no kit on file, a
//     personal plan with no level) does not silently exclude an entry.
//   • Search covers the catalogue AND the athlete's own plans and routines.
//
// No DOM, no state writes.
// =============================================================================
import { PROGRAM_CATALOG, CATEGORIES } from './catalog.js';
import { equipmentFit } from './compare.js';
import { athleteProfile, programFit } from './recommendation-fit.js';
import { searchPrograms } from './search.js';

/** Programmes tagged as a single workout rather than a block. */
const isWod = (program) => (program?.tags || []).includes('hyrox-wod');

/** The facet vocabulary. `categories` are catalogue category keys. */
export const BROWSE_GOALS = Object.freeze([
  { id: 'strength', label: 'Strength', categories: ['strength', 'powerlifting'] },
  { id: 'muscle', label: 'Muscle', categories: ['hypertrophy', 'bodybuilding'] },
  { id: 'hybrid', label: 'Hybrid', categories: ['hybrid', 'functional', 'general_fitness', 'tactical'] },
  { id: 'running', label: 'Running', categories: ['running', 'endurance', 'triathlon'] },
  { id: 'fat_loss', label: 'Fat loss', categories: ['body_composition'] },
  { id: 'hyrox', label: 'Hyrox', categories: ['hyrox'] },
  { id: 'mobility', label: 'Mobility', categories: ['mobility'] },
]);

export const BROWSE_LEVELS = Object.freeze([
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'elite', label: 'Elite' },
]);

export const BROWSE_DAYS = Object.freeze([
  { id: '2', label: '2 days', matches: (n) => n === 2 },
  { id: '3', label: '3 days', matches: (n) => n === 3 },
  { id: '4', label: '4 days', matches: (n) => n === 4 },
  { id: '5', label: '5 days', matches: (n) => n === 5 },
  { id: '6', label: '6+ days', matches: (n) => n >= 6 },
]);

export const BROWSE_LENGTHS = Object.freeze([
  { id: 'short', label: 'Up to 6 weeks', matches: (n) => n > 0 && n <= 6 },
  { id: 'medium', label: '7–12 weeks', matches: (n) => n >= 7 && n <= 12 },
  { id: 'long', label: '13+ weeks', matches: (n) => n >= 13 },
]);

export const BROWSE_SORTS = Object.freeze([
  { id: 'recommended', label: 'Recommended' },
  { id: 'shortest', label: 'Shortest first' },
  { id: 'longest', label: 'Longest first' },
  { id: 'az', label: 'A–Z' },
  { id: 'short-session', label: 'Shortest session' },
]);

export const BROWSE_SPLITS = Object.freeze([
  { id: 'full_body', label: 'Full body' },
  { id: 'upper_lower', label: 'Upper / Lower' },
  { id: 'ppl', label: 'Push Pull Legs' },
  { id: 'hybrid', label: 'Hybrid' },
]);

export const BROWSE_EMPHASES = Object.freeze([
  { id: 'strength', label: 'Strength' },
  { id: 'hypertrophy', label: 'Hypertrophy' },
  { id: 'conditioning', label: 'Conditioning' },
  { id: 'endurance', label: 'Endurance' },
]);

export const BROWSE_DURATIONS = Object.freeze([
  { id: 'short', label: 'Up to 45 min', matches: (n) => n > 0 && n <= 45 },
  { id: 'standard', label: '46–60 min', matches: (n) => n > 45 && n <= 60 },
  { id: 'long', label: '60+ min', matches: (n) => n > 60 },
]);

export const BROWSE_FEATURES = Object.freeze([
  { id: 'home', label: 'Home gym', test: (program, facts) => program?.equipmentTier === 'home'
    || (Array.isArray(program?.equipment) && program.equipment.length > 0 && program.equipment.every((item) => ['dumbbells', 'kettlebell', 'bands', 'pull-up-bar', 'bodyweight', 'none'].includes(item)))
    || /\bhome\b|bodyweight|kettlebell|calisthenics|no-equipment/i.test(`${program?.name || ''} ${(program?.tags || []).join(' ')}`) },
  { id: 'time_efficient', label: 'Time-efficient', test: (program, facts) => (facts.sessionMinutes != null && facts.sessionMinutes <= 45)
    || /time-efficient|short|express|30-minute|quick/i.test(`${program?.name || ''} ${(program?.tags || []).join(' ')}`) },
  { id: 'push_pull', label: 'Push / Pull', test: (program, facts) => facts.split === 'ppl' || /push.?pull/i.test(program?.name || '') },
  { id: 'conditioning', label: 'Strength + conditioning', test: (program, facts) => facts.emphasis === 'conditioning' || facts.hasConditioning },
]);

export const DISCOVER_COLLECTIONS = Object.freeze([
  { id: 'strength', label: 'Strength', blurb: 'Build maximal or relative strength', test: (p, f) => ['strength', 'powerlifting'].includes(f.category) || /strength|powerlift|1rm|5x5|5×5/i.test(`${p.name} ${(p.tags || []).join(' ')}`) },
  { id: 'hypertrophy', label: 'Hypertrophy', blurb: 'Muscle and physique blocks', test: (p, f) => ['hypertrophy', 'bodybuilding'].includes(f.category) || /hypertroph|bodybuild|muscle|ppl|push pull legs/i.test(`${p.name} ${(p.tags || []).join(' ')}`) },
  { id: 'beginner', label: 'Beginner', blurb: 'Clear starting points', test: (p, f) => f.level === 'beginner' },
  { id: 'intermediate', label: 'Intermediate', blurb: 'For a consistent training base', test: (p, f) => f.level === 'intermediate' },
  { id: 'advanced', label: 'Advanced', blurb: 'High-demand experienced blocks', test: (p, f) => f.level === 'advanced' || f.level === 'elite' },
  { id: 'full_body', label: 'Full body', blurb: 'Whole-body sessions', test: (p, f) => f.split === 'full_body' },
  { id: 'upper_lower', label: 'Upper / Lower', blurb: 'Balanced four-day or alternating splits', test: (p, f) => f.split === 'upper_lower' },
  { id: 'ppl', label: 'Push Pull Legs', blurb: 'Push, pull and leg days', test: (p, f) => f.split === 'ppl' },
  { id: 'hybrid', label: 'Hybrid', blurb: 'Strength and endurance together', test: (p, f) => f.category === 'hybrid' || f.category === 'hyrox' || f.hasConditioning },
  { id: 'home', label: 'Home gym', blurb: 'Limited kit or no-equipment options', test: (p, f) => f.homeFriendly },
  { id: 'time_efficient', label: 'Time-efficient', blurb: 'Short sessions or compressed blocks', test: (p, f) => f.timeEfficient },
]);

const GOAL_BY_ID = new Map(BROWSE_GOALS.map((goal) => [goal.id, goal]));
const LEVEL_LABEL = new Map(BROWSE_LEVELS.map((level) => [level.id, level.label]));

/** Does the athlete have enough kit on file to judge "only what I have"? */
export function hasEquipmentProfile(settings) {
  const equipment = settings?.equipment;
  return !!equipment && typeof equipment === 'object'
    && Object.values(equipment).some((owned) => owned === true);
}

/**
 * Default filters for a fresh Browse screen.
 *
 * Equipment defaults to ALL, not "only what I have": silently hiding a dozen
 * plans on first entry is the same class of bug as a filter that cannot be
 * cleared — the athlete cannot tell what they are not being shown. The facet is
 * one tap away in the sheet, and the result summary states it when applied.
 * @param {any} state
 */
export function defaultBrowseFilters(state) {
  return {
    goal: 'all',
    level: 'all',
    days: 'all',
    equipment: 'all',
    length: 'all',
    split: 'all',
    emphasis: 'all',
    duration: 'all',
    feature: 'all',
    kind: 'all',
    collection: 'all',
    query: '',
  };
}

/**
 * The facts a browse row renders and the facets filter on. Personal plans have
 * no catalogue metadata, so their day count comes from the template itself.
 * @param {any} program
 */
export function programFacts(program) {
  const days = program?.days && typeof program.days === 'object' ? program.days : {};
  let trained = 0;
  let liftDays = 0;
  let runDays = 0;
  for (const day of Object.values(days)) {
    const lifts = Array.isArray(day?.lifts) ? day.lifts.filter((n) => typeof n === 'string' && n.trim()) : [];
    const run = typeof day?.runs === 'string' && day.runs.trim() && !/^rest$/i.test(day.runs.trim());
    if (lifts.length || run) trained++;
    if (lifts.length) liftDays++;
    if (run) runDays++;
  }
  const tags = Array.isArray(program?.tags) ? program.tags.map((tag) => String(tag).toLowerCase()) : [];
  const haystack = `${String(program?.name || '')} ${String(program?.subcategory || '')} ${tags.join(' ')}`.toLowerCase();
  const category = String(program?.category || 'custom');
  const split = /push.?pull|ppl/.test(haystack) ? 'ppl'
    : /upper.?lower|upper lower|phul|phat/.test(haystack) ? 'upper_lower'
      : /full.?body|full body|fullbody/.test(haystack) || (liftDays >= 3 && liftDays <= 4 && runDays === 0 && /beginner|fundamentals|general fitness/.test(haystack)) ? 'full_body'
        : ['hybrid', 'hyrox', 'functional', 'tactical'].includes(category) || (liftDays > 0 && runDays > 0) ? 'hybrid'
          : 'other';
  const splitLabel = split === 'ppl' ? 'Push Pull Legs' : split === 'upper_lower' ? 'Upper / Lower' : split === 'full_body' ? 'Full body' : split === 'hybrid' ? 'Hybrid' : '';
  const emphasis = ['strength', 'powerlifting'].includes(category) ? 'strength'
    : ['hypertrophy', 'bodybuilding'].includes(category) ? 'hypertrophy'
      : ['running', 'endurance', 'triathlon'].includes(category) ? 'endurance'
        : (category === 'hyrox' || Number(program?.metrics?.conditioningEmphasis) >= 45 || (liftDays > 0 && runDays > 0)) ? 'conditioning'
          : '';
  const sd = program?.sessionDurationMinutes;
  const sessionMin = sd && typeof sd === 'object' && Number(sd.min) > 0 ? Number(sd.min) : null;
  const sessionMax = sd && typeof sd === 'object' && Number(sd.max) > 0 ? Number(sd.max) : null;
  const sessionMinutes = sessionMin || sessionMax ? Math.round(((sessionMin || sessionMax) + (sessionMax || sessionMin)) / 2) : null;
  const equipment = Array.isArray(program?.equipment) ? program.equipment : [];
  const facts = {
    id: String(program?.id || ''),
    name: String(program?.name || 'Plan'),
    weeks: Number(program?.durationWeeks || program?.totalWeeks) || 0,
    daysPerWeek: Number(program?.sessionsPerWeek) || trained,
    level: typeof program?.difficulty === 'string' ? program.difficulty : null,
    category,
    categoryLabel: CATEGORIES[program?.category]?.label || (program?.category ? String(program.category) : 'Your plan'),
    wod: isWod(program),
    equipment,
    tags,
    split,
    splitLabel,
    liftDays,
    runDays,
    hasConditioning: runDays > 0 || category === 'hyrox' || category === 'hybrid' || /conditioning|cardio|hybrid/i.test(haystack),
    emphasis,
    sessionMin,
    sessionMax,
    sessionMinutes,
    goals: Array.isArray(program?.goals) ? program.goals : [],
  };
  facts.homeFriendly = (program?.equipmentTier === 'home')
    || (equipment.length > 0 && equipment.every((item) => ['dumbbells', 'kettlebell', 'bands', 'pull-up-bar', 'running-shoes'].includes(item)))
    || /\bhome\b|bodyweight|kettlebell|calisthenics|no-equipment/i.test(haystack);
  facts.timeEfficient = (sessionMinutes != null && sessionMinutes <= 45) || /time-efficient|short|express|quick/i.test(haystack);
  return facts;
}

/** How many facets are narrowing the list (query is shown separately). */
export function activeFilterCount(filters, state) {
  const defaults = defaultBrowseFilters(state);
  let count = 0;
  for (const key of ['goal', 'level', 'days', 'equipment', 'length', 'split', 'emphasis', 'duration', 'feature', 'kind', 'collection']) {
    if (filters?.[key] && filters[key] !== defaults[key]) count++;
  }
  return count;
}

/**
 * The active facets as removable chips: one per applied facet, in the same
 * order the summary reads. The UI renders these as selection chips so clearing
 * one facet never requires reopening the Filters sheet.
 */
export function filterChips(filters, state) {
  const chips = [];
  const add = (facet, value, label) => {
    if (label) chips.push({ facet, value, label });
  };
  const goal = GOAL_BY_ID.get(filters?.goal);
  if (goal) add('goal', filters.goal, goal.label);
  if (filters?.level && filters.level !== 'all') add('level', filters.level, LEVEL_LABEL.get(filters.level) || filters.level);
  if (filters?.days && filters.days !== 'all') add('days', filters.days, BROWSE_DAYS.find((d) => d.id === filters.days)?.label || `${filters.days} days`);
  if (filters?.length && filters.length !== 'all') add('length', filters.length, BROWSE_LENGTHS.find((l) => l.id === filters.length)?.label || filters.length);
  if (filters?.equipment === 'mine') add('equipment', 'mine', 'My equipment');
  if (filters?.split && filters.split !== 'all') add('split', filters.split, BROWSE_SPLITS.find((item) => item.id === filters.split)?.label || filters.split);
  if (filters?.emphasis && filters.emphasis !== 'all') add('emphasis', filters.emphasis, BROWSE_EMPHASES.find((item) => item.id === filters.emphasis)?.label || filters.emphasis);
  if (filters?.duration && filters.duration !== 'all') add('duration', filters.duration, BROWSE_DURATIONS.find((item) => item.id === filters.duration)?.label || filters.duration);
  if (filters?.feature && filters.feature !== 'all') add('feature', filters.feature, BROWSE_FEATURES.find((item) => item.id === filters.feature)?.label || filters.feature);
  if (filters?.kind === 'program') add('kind', 'program', 'Plans only');
  if (filters?.kind === 'wod') add('kind', 'wod', 'Single workouts');
  if (filters?.collection && filters.collection !== 'all') add('collection', filters.collection, DISCOVER_COLLECTIONS.find((item) => item.id === filters.collection)?.label || filters.collection);
  return chips;
}

/** Labels of the active facets, for the summary line above the results. */
export function filterSummary(filters, state) {
  return [...new Set(filterChips(filters, state).map((chip) => chip.label))];
}

/**
 * Does one programme pass every active facet?
 * @param {any} state
 * @param {any} program
 * @param {ReturnType<typeof defaultBrowseFilters>} filters
 */
export function matchesFilters(state, program, filters) {
  const facts = programFacts(program);
  const f = filters || defaultBrowseFilters(state);

  if (f.kind === 'program' && facts.wod) return false;
  if (f.kind === 'wod' && !facts.wod) return false;

  if (f.goal && f.goal !== 'all') {
    const goal = GOAL_BY_ID.get(f.goal);
    if (!goal) return false;
    if (!goal.categories.includes(facts.category)) return false;
  }

  // A personal plan carries no difficulty; it cannot be judged against a level,
  // so it is excluded only when a level is explicitly requested.
  if (f.level && f.level !== 'all' && facts.level !== f.level) return false;

  // A WOD has no weekly cadence; a "4 days" request is about programmes.
  if (f.days && f.days !== 'all') {
    if (facts.wod) return false;
    const dayFacet = BROWSE_DAYS.find((d) => d.id === f.days);
    if (!dayFacet || !dayFacet.matches(facts.daysPerWeek)) return false;
  }

  if (f.length && f.length !== 'all') {
    // A single workout has no block length; "up to 6 weeks" is about plans.
    if (facts.wod) return false;
    const lengthFacet = BROWSE_LENGTHS.find((l) => l.id === f.length);
    if (!lengthFacet || !lengthFacet.matches(facts.weeks)) return false;
  }

  if (f.equipment === 'mine') {
    // Judge only against kit the athlete actually recorded. With no checklist on
    // file, `equipmentFit` returns everything as unknown — do not exclude.
    const owned = state?.settings?.equipment || {};
    const fit = equipmentFit(facts.equipment, owned);
    if (fit.missing.length > 0) return false;
  }
  if (f.split && f.split !== 'all' && facts.split !== f.split) return false;
  if (f.emphasis && f.emphasis !== 'all' && facts.emphasis !== f.emphasis) return false;
  if (f.duration && f.duration !== 'all') {
    const facet = BROWSE_DURATIONS.find((item) => item.id === f.duration);
    if (!facet || facts.sessionMinutes == null || !facet.matches(facts.sessionMinutes)) return false;
  }
  if (f.feature && f.feature !== 'all') {
    const feature = BROWSE_FEATURES.find((item) => item.id === f.feature);
    if (!feature || !feature.test(program, facts)) return false;
  }
  if (f.collection && f.collection !== 'all') {
    const collection = DISCOVER_COLLECTIONS.find((item) => item.id === f.collection);
    if (!collection || !collection.test(program, facts)) return false;
  }
  return true;
}

function sortPrograms(programs, sort, state) {
  const list = programs.slice();
  if (sort === 'shortest') {
    return list.sort((a, b) => programFacts(a).weeks - programFacts(b).weeks
      || programFacts(a).name.localeCompare(programFacts(b).name));
  }
  if (sort === 'longest') {
    return list.sort((a, b) => programFacts(b).weeks - programFacts(a).weeks
      || programFacts(a).name.localeCompare(programFacts(b).name));
  }
  if (sort === 'az') {
    return list.sort((a, b) => programFacts(a).name.localeCompare(programFacts(b).name));
  }
  if (sort === 'short-session') {
    return list.sort((a, b) => {
      const am = programFacts(a).sessionMinutes;
      const bm = programFacts(b).sessionMinutes;
      if (am == null && bm == null) return programFacts(a).name.localeCompare(programFacts(b).name);
      if (am == null) return 1;
      if (bm == null) return -1;
      return am - bm || programFacts(a).name.localeCompare(programFacts(b).name);
    });
  }
  // Recommended: the same fit model the recommendation row uses, with
  // popularity only as a tie-breaker. Eligibility is not required to appear in
  // Browse (everything must be reachable), it only orders.
  const profile = athleteProfile(state);
  const scored = list.map((program) => {
    const fit = programFit(program, profile);
    return { program, eligible: fit.eligible, score: fit.score, popularity: Number(program?.popularity) || 0 };
  });
  scored.sort((a, b) => Number(b.eligible) - Number(a.eligible)
    || b.score - a.score
    || b.popularity - a.popularity
    || programFacts(a.program).name.localeCompare(programFacts(b.program).name));
  return scored.map((entry) => entry.program);
}

/**
 * The Browse result set: the athlete's own plans and the catalogue, each
 * filtered and sorted. `total` is what the result heading states.
 *
 * @param {any} state
 * @param {ReturnType<typeof defaultBrowseFilters>} [filters]
 * @param {{ sort?: string, catalog?: any[] }} [options]
 */
export function browsePlans(state, filters, options = {}) {
  const f = filters || defaultBrowseFilters(state);
  const sort = BROWSE_SORTS.some((s) => s.id === options.sort) ? options.sort : 'recommended';
  const catalog = Array.isArray(options.catalog) ? options.catalog : PROGRAM_CATALOG;
  // Archived plans are hidden from Browse too; they remain resolvable for history.
  const mine = (state?.customPrograms || []).filter((p) => p?.id && !p.archived);
  const query = String(f.query || '').trim();

  // Search narrows both groups through the one search engine, so a query behaves
  // the same wherever it is typed. It scores; the facets then filter.
  const matchingIds = query.length >= 2
    ? new Set(searchPrograms(query, [...catalog, ...mine]).map((p) => p.id))
    : null;

  const keep = (program) => (!matchingIds || matchingIds.has(program.id)) && matchesFilters(state, program, f);

  const myPlans = sortPrograms(mine.filter(keep), sort, state);
  const library = sortPrograms(catalog.filter(keep), sort, state);

  return {
    mine: myPlans,
    library,
    total: myPlans.length + library.length,
    libraryTotal: catalog.length,
    sort,
    query,
  };
}

/**
 * Search across everything the athlete could open: their plans, routines and the
 * catalogue. Used by Browse's search field; the catalogue-only engine could not
 * find a saved or personal plan at all.
 *
 * @param {any} state
 * @param {string} query
 */
export function searchPlans(state, query) {
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) return { mine: [], library: [], routines: [] };
  const custom = (state?.customPrograms || []).filter((p) => p?.id && !p.archived);
  const routines = Array.isArray(state?.routines) ? state.routines : [];
  const libraryMatches = searchPrograms(q, PROGRAM_CATALOG);
  const mineMatches = custom.filter((program) => {
    const haystack = [
      program.name, program.dossier?.focus, program.dossier?.philosophy, program.description, program.tagline,
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q) || libraryMatches.some((p) => p.id === program.id);
  });
  const routineMatches = routines.filter((routine) => {
    const haystack = [routine?.name, routine?.category, routine?.note].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q);
  });
  return { mine: mineMatches, library: libraryMatches, routines: routineMatches };
}

/**
 * What the empty state should say. Naming the facet that emptied the list is the
 * difference between "no plans" and "clear the 4-day filter".
 */
export function emptyStateFor(filters, state) {
  const labels = filterSummary(filters, state);
  return {
    title: 'No plans match',
    message: labels.length
      ? `Nothing matches ${labels.join(' · ')}. Relax one of these.`
      : 'Nothing matches that search.',
    clearable: activeFilterCount(filters, state) > 0,
  };
}
