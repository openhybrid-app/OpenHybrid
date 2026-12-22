// @ts-check
// =============================================================================
// SURFACE CUSTOMIZATION (js/ui/customize.js)
//
// Home and Progress have optional cards. Safety flags, the Today action, quick
// actions and navigation are pinned; these lists are the personal presentation
// layer on top of module visibility. Hiding a card never deletes data and never
// blocks a deep link.
//
// Progress cards are the eight bands of the analytics dashboard. Nothing on
// Progress is pinned any more: Pulse and Balance are the strongest cards, but a
// strength-only block makes the Balance split meaningless and a data-first user
// may not want the summary — both are legitimate preferences. The single rule
// that keeps the tab coherent is that at least one card stays visible.
//
// Ids are RENAMED from the pre-band catalogue. `PROGRESS_CARD_ALIASES` maps the
// old ids onto their successors so an existing user's saved choices survive the
// change instead of silently resetting.
// =============================================================================

import { PROGRESS_SECTIONS, PROGRESS_SECTION_CHILDREN } from '../analytics/progress-sections.js';
import { DEFAULT_RANGE_ID, isRangeId, validateCustomRange } from '../analytics/ranges.js';

export const HOME_CARDS = Object.freeze([
  // Default reading order: Today → Recovery → This week → weekly performance
  // and historical modules. Recovery sits directly under the workout decision.
  { id: 'recovery', label: 'Recovery & wellness', note: 'Readiness, limiting signal and check-in' },
  { id: 'weekStrip', label: 'Weekly overview', note: 'Seven-day calendar with interactive daily detail' },
  { id: 'strengthWeek', label: 'Weekly performance', note: 'Strength volume, training time, sessions and conditioning' },
  { id: 'insight', label: 'Training intelligence', note: 'One evidence-backed coaching action' },
  { id: 'recentActivity', label: 'Recent activity', note: 'Latest logged or imported sessions' },
  { id: 'recentPRs', label: 'Recent personal records', note: 'Latest genuine strength records' },
  { id: 'muscleMap', label: 'Muscle map', note: 'Muscles worked in your last strength session' },
  { id: 'enduranceWeek', label: 'Endurance this week', note: 'Distance and pace (Running module)' },
  { id: 'hybridBalance', label: 'Training balance', note: 'This week’s strength vs endurance split' },
  { id: 'bodyweight', label: 'Bodyweight', note: 'Latest weigh-in and 30-day trend' },
  { id: 'volumeGuide', label: 'Muscle volume', note: 'Focus-muscle coverage for the week' },
]);

/** The pre-0.29 default order. Existing profiles carrying only this order are
 * upgraded to the new default; any deliberately customised order is kept. */
const LEGACY_HOME_ORDER = Object.freeze([
  'weekStrip', 'strengthWeek', 'insight', 'recentActivity', 'recentPRs', 'recovery',
  'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide',
]);

export const PROGRESS_CARDS = Object.freeze(PROGRESS_SECTIONS.map((section) => ({
  id: section.id,
  label: section.label,
  note: section.subtitle,
  module: section.module,
  routeId: section.routeId,
  defaultVisible: section.defaultVisible,
})));

/**
 * Detail inside a band. These are switches too, but they are not bands: they do
 * not enter the render order and they cannot be the last visible card.
 *
 * @type {ReadonlyArray<{ id: string, label: string, note: string, parent: string, routeId: string|null }>}
 */
export const PROGRESS_SUB_CARDS = Object.freeze(PROGRESS_SECTION_CHILDREN.map((child) => ({
  id: child.id,
  label: child.label,
  note: child.subtitle,
  parent: /** @type {string} */ (child.parent),
  routeId: child.routeId,
})));

/**
 * Old card id → the band(s) that inherited their content. An empty array means
 * the card became a footer leaf: the preference is consumed and dropped, which
 * is correct because there is nothing left to hide.
 *
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const PROGRESS_CARD_ALIASES = Object.freeze({
  strength: ['muscles', 'exercises'],
  muscleLoad: ['muscles'],
  running: ['endurance'],
  bodyweight: ['body'],
  reports: ['reviews'],
  // The pre-band Recovery card is the Readiness band now. An athlete who hid it
  // keeps that intent instead of silently getting a new card.
  recovery: ['readiness'],
  // `projections` stayed a footer leaf that was later retired with the footer.
  projections: [],
});

/**
 * Order ids are one-to-one, so the Reports band is renamed rather than expanded
 * into two rows: an existing athlete keeps the exact place they put it.
 * @type {Readonly<Record<string, string>>}
 */
export const PROGRESS_ORDER_ALIASES = Object.freeze({ reports: 'reviews' });

/** Progress must keep at least one BAND so the destination never renders bare. */
export const MIN_VISIBLE_PROGRESS_CARDS = 1;

/** The overview hero's default metric. Stored only when the athlete changes it. */
export const PROGRESS_STORY_METRICS = Object.freeze(['volume', 'sets', 'sessions']);

/** @param {unknown} value @returns {value is 'volume'|'sets'|'sessions'} */
export function isProgressStoryMetric(value) {
  return value === 'volume' || value === 'sets' || value === 'sessions';
}

/** @param {unknown} value @returns {'volume'|'sets'|'sessions'} */
export function normalizeProgressStoryMetric(value) {
  return isProgressStoryMetric(value) ? value : 'volume';
}

/** @param {any} settings @returns {'volume'|'sets'|'sessions'} */
export function progressStoryMetric(settings) {
  return normalizeProgressStoryMetric(settings?.ui?.progress?.storyMetric);
}

/** Persist the athlete's preferred overview metric (additive optional pref). */
export function setProgressStoryMetric(settings, value) {
  if (!settings || !isProgressStoryMetric(value)) return settings?.ui;
  const ui = normalizeUi(settings.ui);
  ui.progress.storyMetric = value;
  settings.ui = ui;
  return settings.ui;
}

/**
 * Progress range preference: the last selected standard range or custom
 * inclusive dates. `30d` remains the initial default when nothing explicit was
 * stored, so legacy profiles behave exactly as before.
 * @param {unknown} value
 * @returns {{ id: '7d'|'30d'|'3m'|'1y'|'all' } | { id: 'custom', startISO: string, endISO: string } | null}
 */
export function normalizeProgressRangeSelection(value) {
  if (typeof value === 'string') return isRangeId(value) ? { id: /** @type {any} */ (value) } : null;
  if (!value || typeof value !== 'object') return null;
  const raw = /** @type {any} */ (value);
  if (isRangeId(raw.id)) return { id: raw.id };
  if (raw.id === 'custom') {
    const custom = validateCustomRange(raw.startISO, raw.endISO);
    if (custom.ok) return { id: 'custom', startISO: custom.startISO, endISO: custom.endISO };
  }
  return null;
}

/** @param {any} settings */
export function progressRangeSelection(settings) {
  return normalizeProgressRangeSelection(settings?.ui?.progress?.range) || { id: DEFAULT_RANGE_ID };
}

/** Persist the athlete's last selected range (additive optional pref). */
export function setProgressRangeSelection(settings, selection) {
  const normalized = normalizeProgressRangeSelection(selection);
  if (!settings || !normalized) return settings?.ui;
  const ui = normalizeUi(settings.ui);
  ui.progress.range = normalized;
  settings.ui = ui;
  return settings.ui;
}

const CARDS = Object.freeze({ home: HOME_CARDS, progress: PROGRESS_CARDS });

/** Every id a preference may name, including band detail. */
function idsFor(surface) {
  const ids = (CARDS[surface] || []).map((card) => card.id);
  return new Set(surface === 'progress' ? [...ids, ...PROGRESS_SUB_CARDS.map((card) => card.id)] : ids);
}

/** The band ids only, in catalogue order — what `order` and the minimum rule use. */
function bandIds() {
  return PROGRESS_CARDS.map((card) => card.id);
}

/** Detail cards belonging to one band. @param {string} bandId */
export function subCardsFor(bandId) {
  return PROGRESS_SUB_CARDS.filter((card) => card.parent === bandId);
}

/** @param {'home'|'progress'} surface */
export function cardsFor(surface) {
  return CARDS[surface] || [];
}

/** @param {any} values */
function dedupe(values) {
  return [...new Set(values)];
}

/** @param {unknown} value @returns {value is 'standard'|'compact'} */
export function isHomePreviewDensity(value) {
  return value === 'standard' || value === 'compact';
}

/** @param {any} settings */
export function homePreviewDensity(settings) {
  return settings?.ui?.home?.previewDensity === 'compact' ? 'compact' : 'standard';
}

/** Drop only an invalid explicit choice when reading a saved or imported record. */
export function normalizeHomePreviewPreference(ui) {
  const home = ui?.home;
  if (!home || !Object.hasOwn(home, 'previewDensity') || isHomePreviewDensity(home.previewDensity)) return ui;
  const { previewDensity, ...siblings } = home;
  return { ...ui, home: siblings };
}

/** @param {any} settings @param {unknown} value */
export function setHomePreviewDensity(settings, value) {
  if (!settings || !isHomePreviewDensity(value)) return settings?.ui;
  const ui = settings.ui;
  settings.ui = { ...ui, home: { ...ui?.home, previewDensity: value } };
  return settings.ui;
}

/** Coerce persisted UI settings into the current card catalogue. */
export function normalizeUi(value) {
  const input = value && typeof value === 'object' ? value : {};

  const out = { home: /** @type {any} */ ({ hidden: [], order: [] }), progress: /** @type {any} */ ({ hidden: [], order: [] }) };

  const homeIds = idsFor('home');
  const rawHomeHidden = Array.isArray(input?.home?.hidden) ? input.home.hidden : [];
  out.home.hidden = dedupe(rawHomeHidden.filter((id) => homeIds.has(id)));
  const rawHomeOrder = Array.isArray(input?.home?.order) ? input.home.order : [];
  const filteredHomeOrder = dedupe(rawHomeOrder.filter((id) => homeIds.has(id)));
  const homeOrder = filteredHomeOrder.length === LEGACY_HOME_ORDER.length
    && filteredHomeOrder.every((id, index) => id === LEGACY_HOME_ORDER[index])
    ? HOME_CARDS.map((card) => card.id)
    : filteredHomeOrder;
  // Modules added in a later release append to an existing athlete's order;
  // their saved choices are never reset by a catalogue expansion.
  for (const card of HOME_CARDS) if (!homeOrder.includes(card.id)) homeOrder.push(card.id);
  out.home.order = homeOrder;

  // The preview density is carried through only when it is a valid, explicit
  // choice. Absent or invalid values stay absent so a legacy record never
  // gains a stored Standard that would block a later Merge from filling it.
  const density = input?.home?.previewDensity;
  if (isHomePreviewDensity(density)) out.home.previewDensity = density;

  const progressIds = idsFor('progress');
  const rawHidden = Array.isArray(input?.progress?.hidden) ? input.progress.hidden : [];
  /** @type {string[]} */
  const expanded = [];
  for (const id of rawHidden) {
    if (progressIds.has(id)) { expanded.push(id); continue; }
    const successors = PROGRESS_CARD_ALIASES[id];
    if (successors) expanded.push(...successors);
    // Anything else is unknown and dropped, so a stale id cannot hide a card
    // that later reuses the name.
  }
  out.progress.hidden = dedupe(expanded.filter((id) => progressIds.has(id)));

  const rawOrder = Array.isArray(input?.progress?.order) ? input.progress.order : [];
  const bands = new Set(bandIds());
  const renamedOrder = rawOrder.map((id) => PROGRESS_ORDER_ALIASES[id] || id);
  const order = dedupe(renamedOrder.filter((id) => bands.has(id)));
  // A band added in a later release appears without editing anyone's array.
  for (const id of PROGRESS_CARDS.map((card) => card.id)) {
    if (!order.includes(id)) order.push(id);
  }
  out.progress.order = order;

  // Carry an explicit overview-metric preference only when valid; absent stays
  // absent so legacy data and Merge cannot inherit a stored default.
  if (isProgressStoryMetric(input?.progress?.storyMetric)) {
    out.progress.storyMetric = input.progress.storyMetric;
  }
  // The last selected range is additive too, but unlike the metric its default
  // is `30d`, so absence simply means default rather than a stored value.
  const range = normalizeProgressRangeSelection(input?.progress?.range);
  if (range) out.progress.range = range;

  return out;
}

/** @param {any} settings @param {'home'|'progress'} surface @param {string} id */
export function isCardVisible(settings, surface, id) {
  const ui = normalizeUi(settings?.ui);
  const bucket = ui[surface] || { hidden: [] };
  return !bucket.hidden.includes(id);
}

/**
 * Would hiding this card leave the surface with nothing? The sheet asks before
 * toggling so it can explain instead of springing back without a word.
 *
 * @param {any} settings @param {'home'|'progress'} surface @param {string} id
 */
export function canHideCard(settings, surface, id) {
  if (surface !== 'progress') return true;
  const ui = normalizeUi(settings?.ui);
  // Detail switches never count toward the minimum: turning off the body diagram
  // leaves the band, so it cannot be "the last card".
  if (PROGRESS_SUB_CARDS.some((card) => card.id === id)) return true;
  const hidden = new Set(ui.progress.hidden);
  hidden.add(id);
  const remaining = PROGRESS_CARDS.filter((card) => !hidden.has(card.id)).length;
  return remaining >= MIN_VISIBLE_PROGRESS_CARDS;
}

/** @param {any} settings @param {'home'|'progress'} surface @param {string} id @param {boolean} visible */
export function setCardVisible(settings, surface, id, visible) {
  if (!CARDS[surface] || !idsFor(surface).has(id)) return normalizeUi(settings?.ui);
  const ui = normalizeUi(settings?.ui);
  const hidden = new Set(ui[surface].hidden);

  if (visible) {
    hidden.delete(id);
  } else {
    if (!canHideCard(settings, surface, id)) return ui;
    hidden.add(id);
  }

  ui[surface].hidden = [...hidden];
  if (settings) settings.ui = ui;
  return ui;
}

/** @param {'home'|'progress'} surface @param {any} settings */
export function orderedCards(surface, settings) {
  const cards = cardsFor(surface);
  if (surface !== 'home' && surface !== 'progress') return cards;
  const ui = normalizeUi(settings?.ui);
  const byId = new Map(cards.map((card) => [card.id, card]));
  return ui[surface].order.map((id) => byId.get(id)).filter(Boolean);
}

/** True only when the stored order is a deliberate non-default sequence. */
export function hasCustomHomeOrder(settings) {
  const ui = normalizeUi(settings?.ui);
  const defaults = HOME_CARDS.map((card) => card.id);
  return ui.home.order.length !== defaults.length || ui.home.order.some((id, index) => id !== defaults[index]);
}

/**
 * Move a card one slot within the user's order. Keyboard-accessible
 * alternative to dragging, used by the sheet's up/down buttons.
 *
 * @param {any} settings @param {string} id @param {-1|1} direction
 * @param {'home'|'progress'} [surface]
 */
export function moveCard(settings, id, direction, surface = 'progress') {
  const bucketName = surface === 'home' ? 'home' : 'progress';
  const ui = normalizeUi(settings?.ui);
  const order = [...ui[bucketName].order];
  const from = order.indexOf(id);
  if (from < 0) return ui;
  const to = Math.max(0, Math.min(order.length - 1, from + direction));
  if (to === from) return ui;
  order.splice(to, 0, ...order.splice(from, 1));
  ui[bucketName].order = order;
  if (settings) settings.ui = ui;
  return ui;
}

/** @param {any} settings @param {'home'|'progress'} surface */
export function resetSurface(settings, surface) {
  const ui = settings?.ui;
  if (!CARDS[surface]) return ui;
  const bucket = { ...ui?.[surface], hidden: [] };
  if (surface === 'progress') bucket.order = PROGRESS_CARDS.map((card) => card.id);
  else {
    bucket.order = HOME_CARDS.map((card) => card.id);
    delete bucket.previewDensity;
  }
  const next = { ...ui, [surface]: bucket };
  if (settings) settings.ui = next;
  return next;
}
