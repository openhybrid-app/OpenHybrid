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
  // Approved Studio 3.0 reading order: Today → week strip (pinned) → coaching →
  // recovery details → performance → recent and optional historical modules.
  // Readiness itself is protected above Today and is not an optional card.
  { id: 'weekStrip', label: 'Weekly overview', note: 'Seven-day calendar directly below Today; can be hidden but stays pinned' },
  { id: 'insight', label: 'Training intelligence', note: 'One evidence-backed coaching action' },
  { id: 'recovery', label: 'Recovery details', note: 'Daily check-in and recovery shortcuts' },
  { id: 'strengthWeek', label: 'Weekly performance', note: 'Strength volume, training time, sessions and conditioning' },
  { id: 'recentActivity', label: 'Recent activity', note: 'Latest logged or imported sessions' },
  { id: 'recentPRs', label: 'Recent personal records', note: 'Latest genuine strength records' },
  { id: 'muscleMap', label: 'Muscle map', note: 'Muscles worked in your last strength session' },
  { id: 'enduranceWeek', label: 'Endurance this week', note: 'Distance and pace (Running module)' },
  { id: 'hybridBalance', label: 'Training balance', note: 'This week’s strength vs endurance split' },
  { id: 'bodyweight', label: 'Bodyweight', note: 'Latest weigh-in and 30-day trend' },
  { id: 'volumeGuide', label: 'Muscle volume', note: 'Focus-muscle coverage for the week' },
]);

/** The approved Studio 3.0 grouped section controls map onto canonical card ids. */
export const HOME_SECTION_GROUPS = Object.freeze([
  Object.freeze({ id: 'week', pinned: true, label: 'Weekly training calendar', hint: 'Stays directly below Today · show or hide', cardIds: Object.freeze(['weekStrip']) }),
  Object.freeze({ id: 'coaching', pinned: false, label: 'Coaching note', hint: 'One actionable recommendation', cardIds: Object.freeze(['insight']) }),
  Object.freeze({ id: 'recovery', pinned: false, label: 'Recovery details', hint: 'Daily check-in and recovery shortcuts', cardIds: Object.freeze(['recovery']) }),
  Object.freeze({ id: 'performance', pinned: false, label: 'Performance metrics', hint: 'Selected metrics with compact trends', cardIds: Object.freeze(['strengthWeek']) }),
  Object.freeze({ id: 'recent', pinned: false, label: 'Recent activity & records', hint: 'Latest workouts and records', cardIds: Object.freeze(['recentActivity', 'recentPRs']) }),
]);
export const HOME_PINNED_CARD = 'weekStrip';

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
const DASHBOARD_EXPERIENCES = new Set(['classic', 'next']);
const DASHBOARD_INTRO_STATES = new Set(['pending', 'accepted', 'declined', 'dismissed']);
const DASHBOARD_NAV_OPTIONS = new Set(['five', 'four']);
const DASHBOARD_TODAY_STYLES = new Set(['performance', 'athletic', 'overview']);
const DASHBOARD_INDICATOR_KINDS = new Set([
  'load', 'lift', 'goal', 'running', 'conditioning', 'cycling',
  'bodyweight', 'recovery', 'consistency', 'motorsport',
]);
const DASHBOARD_INDICATOR_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const DASHBOARD_CARD_IDS = new Set(['brief', 'readiness', 'weekStrip', 'indicators', 'upcoming', 'context']);

/**
 * Normalise the additive device-local athlete-dashboard preferences. Returns
 * null when no explicit dashboard preference object exists so legacy state
 * shape and exact normalizeUi comparisons remain unchanged.
 * @param {any} value
 */
export function normalizeDashboardUi(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  if (DASHBOARD_EXPERIENCES.has(value.experience)) out.experience = value.experience;
  if (DASHBOARD_INTRO_STATES.has(value.introduction)) out.introduction = value.introduction;
  const presentation = value.presentation && typeof value.presentation === 'object' && !Array.isArray(value.presentation)
    ? value.presentation : null;
  if (presentation) {
    const p = {};
    if (DASHBOARD_NAV_OPTIONS.has(presentation.nav)) p.nav = presentation.nav;
    if (DASHBOARD_TODAY_STYLES.has(presentation.todayStyle)) p.todayStyle = presentation.todayStyle;
    if (typeof presentation.artwork === 'boolean') p.artwork = presentation.artwork;
    if (Object.keys(p).length) out.presentation = p;
  }
  const performance = value.performance && typeof value.performance === 'object' && !Array.isArray(value.performance)
    ? value.performance : null;
  if (performance && Array.isArray(performance.indicators)) {
    const seen = new Set();
    const indicators = [];
    for (const raw of performance.indicators) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const id = String(raw.id == null ? '' : raw.id).trim();
      if (!DASHBOARD_INDICATOR_ID.test(id) || seen.has(id)) continue;
      const kind = String(raw.kind == null ? '' : raw.kind).trim();
      if (!DASHBOARD_INDICATOR_KINDS.has(kind)) continue;
      const entry = { id, kind, hidden: raw.hidden === true };
      if (kind === 'lift') {
        const lift = String(raw.lift == null ? '' : raw.lift).trim().slice(0, 80);
        if (!lift) continue;
        entry.lift = lift;
      }
      if (kind === 'goal') {
        const goalId = String(raw.goalId == null ? '' : raw.goalId).trim().slice(0, 80);
        if (!goalId) continue;
        entry.goalId = goalId;
      }
      seen.add(id);
      indicators.push(entry);
      if (indicators.length >= 16) break;
    }
    if (performance.custom === true) out.performance = { indicators, custom: true };
    else out.performance = { indicators };
  }
  if (value.cards && typeof value.cards === 'object' && !Array.isArray(value.cards)) {
    const orderRaw = Array.isArray(value.cards.order) ? value.cards.order : null;
    const hiddenRaw = Array.isArray(value.cards.hidden) ? value.cards.hidden : null;
    if (orderRaw || hiddenRaw) {
      const cards = {};
      if (orderRaw) {
        const seenCards = new Set();
        const order = [];
        for (const id of orderRaw) {
          if (typeof id !== 'string' || !DASHBOARD_CARD_IDS.has(id) || seenCards.has(id)) continue;
          seenCards.add(id);
          order.push(id);
        }
        cards.order = order;
      }
      if (hiddenRaw) {
        const hidden = [];
        const seenHidden = new Set();
        for (const id of hiddenRaw) {
          if (typeof id !== 'string' || !DASHBOARD_CARD_IDS.has(id) || seenHidden.has(id)) continue;
          seenHidden.add(id);
          hidden.push(id);
        }
        cards.hidden = hidden;
      }
      out.cards = cards;
    }
  }
  return Object.keys(out).length ? out : null;
}

function hasDashboardTrainingEvidence(state) {
  if (!state || typeof state !== 'object') return false;
  if (Array.isArray(state.manualActivities) && state.manualActivities.length) return true;
  if (Array.isArray(state.bodyWeightLog) && state.bodyWeightLog.length) return true;
  if (Array.isArray(state.wellnessLog) && state.wellnessLog.length) return true;
  if (Array.isArray(state.strengthGoals) && state.strengthGoals.length) return true;
  if (state.prGoals && typeof state.prGoals === 'object' && Object.keys(state.prGoals).length) return true;
  const weeks = state.weeks && typeof state.weeks === 'object' ? state.weeks : {};
  for (const week of Object.values(weeks)) {
    if (!week || typeof week !== 'object') continue;
    for (const dayLifts of Object.values(week.lifts || {})) {
      if (dayLifts && Object.values(dayLifts).some((sets) => Array.isArray(sets) && sets.length)) return true;
    }
    for (const sessions of Object.values(week.runSessions || {})) {
      if (Array.isArray(sessions) && sessions.length) return true;
    }
    for (const run of Object.values(week.runs || {})) {
      if (run && typeof run === 'object' && Object.keys(run).length) return true;
    }
    for (const status of Object.values(week.sessionStatus || {})) {
      if (status === 'finished' || status === 'in_progress') return true;
    }
    for (const stats of Object.values(week.gymStats || {})) {
      if (stats && typeof stats === 'object' && Object.keys(stats).length) return true;
    }
  }
  return false;
}

/**
 * A truly fresh installation has no prior stored blob and no training data.
 * Existing profiles (including restored backups on a new device) are not fresh
 * even when an old backup omitted the additive dashboard preference.
 * @param {any} state
 */
export function isFreshDashboardInstallation(state) {
  if (!state || typeof state !== 'object') return false;
  if (state._hadStoredState === true) return false;
  if (state._freshInstall === true) return true;
  if (hasDashboardTrainingEvidence(state)) return false;
  // A fresh profile is onboarding-incomplete, or a just-onboarded empty profile
  // with no historical data at all. A restored/older profile with any evidence
  // above is treated as existing.
  return state.settings?.onboardingComplete !== true || Object.keys(state.weeks || {}).length === 0;
}

function activeWorkoutOrRecording(state) {
  if (!state || typeof state !== 'object') return false;
  if (state.activeStrengthSessionKey) return true;
  for (const week of Object.values(state.weeks || {})) {
    if (week && Object.values(week.sessionStatus || {}).some((status) => status === 'in_progress')) return true;
  }
  if (typeof localStorage !== 'undefined') {
    try {
      if (localStorage.getItem('hybrid_engine_v2_state_active_gps_session')) return true;
    } catch { /* storage unavailable */ }
  }
  return false;
}

/**
 * Resolve the effective dashboard experience.
 * - An explicit saved `experience` always wins.
 * - Accepted/declined/dismissed introduction choices are remembered.
 * - A fresh installation defaults to New dashboard.
 * - Existing installations without a choice stay on Classic until introduced.
 * @param {any} settings
 * @param {any} [state]
 */
export function dashboardExperience(settings, state = null) {
  const dashboard = normalizeDashboardUi(settings?.ui?.dashboard);
  if (dashboard?.experience === 'next') return 'next';
  if (dashboard?.experience === 'classic') return 'classic';
  if (dashboard?.introduction === 'accepted') return 'next';
  if (dashboard?.introduction === 'declined' || dashboard?.introduction === 'dismissed' || dashboard?.introduction === 'pending') return 'classic';
  if (state) return isFreshDashboardInstallation(state) ? 'next' : 'classic';
  if (settings?.onboardingComplete !== true) return 'next';
  return 'classic';
}

/**
 * Show the one-time non-destructive introduction only for an existing
 * installation without an explicit choice, and never during onboarding,
 * an active workout or a live recording.
 * @param {any} state
 */
export function shouldShowDashboardIntroduction(state) {
  if (!state || typeof state !== 'object') return false;
  const dashboard = normalizeDashboardUi(state.settings?.ui?.dashboard);
  if (dashboard?.experience === 'classic' || dashboard?.experience === 'next') return false;
  if (['accepted', 'declined', 'dismissed'].includes(dashboard?.introduction)) return false;
  if (isFreshDashboardInstallation(state)) return false;
  if (state.settings?.onboardingComplete !== true) return false;
  if (activeWorkoutOrRecording(state)) return false;
  return true;
}

/** Persist the introduction response (device-local). */
export function setDashboardIntroduction(settings, status) {
  if (!settings || typeof settings !== 'object' || !DASHBOARD_INTRO_STATES.has(status)) return null;
  const ui = normalizeUi(settings.ui);
  const current = normalizeDashboardUi(settings.ui?.dashboard) || {};
  const dashboard = normalizeDashboardUi({ ...current, introduction: status });
  ui.dashboard = dashboard || { introduction: status };
  settings.ui = ui;
  return settings.ui;
}

/** Persist the optional reversible experience switch on settings.ui. */
export function setDashboardExperience(settings, experience) {
  if (!settings || typeof settings !== 'object') return null;
  const ui = normalizeUi(settings.ui);
  const current = normalizeDashboardUi(settings.ui?.dashboard) || {};
  const next = { ...current, experience: experience === 'next' ? 'next' : 'classic' };
  const dashboard = normalizeDashboardUi(next);
  ui.dashboard = dashboard || { experience: next.experience };
  settings.ui = ui;
  return settings.ui;
}

/**
 * Strip device-local dashboard presentation preferences from an exported
 * snapshot. Portable layout transfer is a separate explicit opt-in action.
 * @param {any} state
 */
export function stripDeviceLocalDashboardForExport(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return state;
  const rawSettings = state.settings;
  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) return state;
  const rawUi = rawSettings.ui;
  if (!rawUi || typeof rawUi !== 'object' || Array.isArray(rawUi)
    || !Object.prototype.hasOwnProperty.call(rawUi, 'dashboard')) return state;
  const { dashboard: _localDashboard, ...restUi } = rawUi;
  return { ...state, settings: { ...rawSettings, ui: restUi } };
}

/**
 * Preserve only this device's validated dashboard preferences after an import
 * or replace restore. Incoming device-local layout is never adopted implicitly.
 * @param {any} nextState
 * @param {any} localState
 */
export function restoreDashboardPrefsForDevice(nextState, localState) {
  if (!nextState || typeof nextState !== 'object' || Array.isArray(nextState)) return nextState;
  if (!nextState.settings || typeof nextState.settings !== 'object' || Array.isArray(nextState.settings)) nextState.settings = {};
  const local = normalizeDashboardUi(localState?.settings?.ui?.dashboard);
  const rawUi = nextState.settings.ui && typeof nextState.settings.ui === 'object' && !Array.isArray(nextState.settings.ui)
    ? nextState.settings.ui : {};
  if (local) nextState.settings.ui = { ...rawUi, dashboard: local };
  else if (Object.prototype.hasOwnProperty.call(rawUi, 'dashboard')) {
    const { dashboard: _incomingDashboard, ...restUi } = rawUi;
    nextState.settings.ui = restUi;
  }
  return nextState;
}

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
  // The weekly calendar is always pinned first so it renders directly below
  // Today when visible; other saved preferences retain their relative order.
  out.home.order = [HOME_PINNED_CARD, ...homeOrder.filter((id) => id !== HOME_PINNED_CARD)];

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

  const dashboard = normalizeDashboardUi(input.dashboard);
  if (dashboard) out.dashboard = dashboard;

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
  if (surface === 'home') {
    // Weekly calendar is pinned first; no card may move above it or displace it.
    if (id === HOME_PINNED_CARD) return ui;
    const to = Math.max(1, Math.min(order.length - 1, from + direction));
    if (to === from) return ui;
    order.splice(to, 0, ...order.splice(from, 1));
  } else {
    const to = Math.max(0, Math.min(order.length - 1, from + direction));
    if (to === from) return ui;
    order.splice(to, 0, ...order.splice(from, 1));
  }
  ui[bucketName].order = order;
  if (settings) settings.ui = ui;
  return ui;
}

/** Grouped Studio 3 section view backed by the same canonical order/hidden arrays. */
export function homeSectionGroups(settings) {
  const ui = normalizeUi(settings?.ui);
  const order = ui.home.order;
  const hidden = new Set(ui.home.hidden);
  const groups = HOME_SECTION_GROUPS.map((group) => {
    const memberPositions = group.cardIds.map((id) => order.indexOf(id)).filter((idx) => idx >= 0);
    const hiddenCount = group.cardIds.filter((id) => hidden.has(id)).length;
    return {
      ...group,
      visible: hiddenCount < group.cardIds.length,
      allVisible: hiddenCount === 0,
      hiddenCount,
      position: memberPositions.length ? Math.min(...memberPositions) : Number.MAX_SAFE_INTEGER,
    };
  });
  return groups.sort((a, b) => (a.pinned ? -1 : b.pinned ? 1 : a.position - b.position));
}

/** Move one grouped section one slot among the non-pinned optional groups. */
export function moveHomeSection(settings, groupId, direction) {
  const ui = normalizeUi(settings?.ui);
  const group = HOME_SECTION_GROUPS.find((entry) => entry.id === groupId);
  if (!group || group.pinned) return ui;
  const groups = homeSectionGroups(settings).filter((entry) => !entry.pinned);
  const index = groups.findIndex((entry) => entry.id === groupId);
  const other = groups[index + (direction < 0 ? -1 : 1)];
  if (index < 0 || !other) return ui;
  const order = ui.home.order;
  const memberIds = new Set([...group.cardIds, ...other.cardIds]);
  const remaining = order.filter((id) => !memberIds.has(id));
  const thisCards = order.filter((id) => group.cardIds.includes(id));
  const otherCards = order.filter((id) => other.cardIds.includes(id));
  const otherFirst = Math.min(...other.cardIds.map((id) => order.indexOf(id)).filter((idx) => idx >= 0));
  const beforeCount = order.slice(0, otherFirst).filter((id) => remaining.includes(id)).length;
  const beforeRemaining = remaining.slice(0, beforeCount);
  const afterRemaining = remaining.slice(beforeCount);
  const nextOrder = direction < 0
    ? [...beforeRemaining, ...thisCards, ...otherCards, ...afterRemaining]
    : [...beforeRemaining, ...otherCards, ...thisCards, ...afterRemaining];
  const nextUi = normalizeUi({ ...ui, home: { ...ui.home, order: nextOrder } });
  if (settings) settings.ui = nextUi;
  return nextUi;
}

/** Show/hide every card belonging to a grouped section (week allowed to hide). */
export function setHomeSectionVisible(settings, groupId, visible) {
  const group = HOME_SECTION_GROUPS.find((entry) => entry.id === groupId);
  const ui = normalizeUi(settings?.ui);
  if (!group) return ui;
  const hidden = new Set(ui.home.hidden);
  for (const id of group.cardIds) {
    if (visible) hidden.delete(id);
    else hidden.add(id);
  }
  const nextUi = normalizeUi({ ...ui, home: { ...ui.home, hidden: [...hidden] } });
  if (settings) settings.ui = nextUi;
  return nextUi;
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
