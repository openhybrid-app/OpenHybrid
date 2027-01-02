// @ts-check
// =============================================================================
// DESTINATION REGISTRY (js/navigation/destinations.js)
//
// ONE declaration of every screen and overlay the app can show, and of what a
// tap is allowed to do. Nothing here renders; it is the map the tap-map audit
// (roadmap §24 / N0) taps against and the guard test
// (`tests/destination_registry.test.js`) enforces.
//
// WHY IT EXISTS
//   The app reached ~120 screen states and 290 distinct `data-action` intents
//   with no single place that said where a tap goes. That let three defect
//   classes ship: a Home insight labelled "Load spiking" silently landed on
//   Recovery → Stats (`training-status`), eleven contexts were reached by no
//   control at all, and the retired Hybrid Score screen kept live links.
//
// THE FOUR RULES THIS FILE ENCODES
//   1. Every `data-action` in shipped source is declared, by INTENT:
//      navigate / sheet / dismiss / destructive / external / mutate.
//   2. Every destination a control can reach is declared, with its parent
//      (Back target), owning module and, where a module gates it, that gate.
//   3. A destination that no control reaches is either declared `root` (a tab)
//      or listed in `DECLARED_ORPHANS` — a ratchet that may only shrink.
//   4. An absorbed context is an `aliasOf` a real screen, never a second screen
//      pretending to be one.
//
// A `mutate` action changes values inside the current screen. It is declared so
// the inventory is complete, but the tap-map crawler does not probe it; the
// in-screen contracts are covered by `tap-audit-browser-check.mjs` (tap
// budgets), `touch-target-browser-check.mjs` (44px) and the unit suite.
// =============================================================================

/**
 * @typedef {'tab'|'face'|'screen'|'sheet'} DestinationKind
 * @typedef {'live'|'alias'|'orphan'|'retired'} DestinationStatus
 * @typedef {Object} Destination
 * @property {string} id            stable id, namespaced (`progress/strength`)
 * @property {DestinationKind} kind
 * @property {string} label         what the screen calls itself
 * @property {string} owner         module that renders it
 * @property {string|null} parent   destination Back returns to
 * @property {string|null} module   module switch that gates it, if any
 * @property {DestinationStatus} status
 * @property {boolean} [root]       reachable without a control (a tab)
 * @property {'control'|'flow'|'deep-link'} [reachedBy]
 * @property {{kind:'tab'|'hash', target?:string, value?:string}} [open]
 * @property {{destination:string, tab?:string}} [aliasOf]
 * @property {string} [note]
 */

import { SETTINGS_CATEGORIES, SETTINGS_CATEGORY_BY_PAGE } from '../settings/categories.js';

/**
 * Module switches that may gate a destination. `hybridTraining` is a
 * presentation preference, never a fifth module (AGENTS.md).
 * @type {ReadonlyArray<string>}
 */
export const MODULE_GATES = Object.freeze(['running', 'fasting', 'health', 'recovery', 'hybridTraining']);

/** Bottom-tab `data-target` → destination id. */
export const TAB_TARGETS = Object.freeze({
  home: 'home',
  workout: 'train',
  analytics: 'progress',
  program: 'plans',
});

/**
 * A tab lands on a face, not on the tab id: Train opens its landing, Progress
 * opens the hub, Plans opens the home. Judging a tab tap against the bare tab
 * id would report every working tab as a wrong destination.
 */
export const TAB_LANDING = Object.freeze({
  train: 'train/landing',
  progress: 'progress/hub',
  plans: 'plans/home',
});

/**
 * Settings page id (`SETTINGS_PAGES[].id`) → destination id. Kept in sync by
 * `tests/destination_registry.test.js`, which reads the real page list.
 * @type {Readonly<Record<string,string>>}
 */
export const SETTINGS_PAGE_DESTINATIONS = Object.freeze({
  'training.workout': 'settings/training.workout',
  'training.progression': 'settings/training.progression',
  'training.timers': 'settings/training.timers',
  'training.schedule': 'settings/training.schedule',
  'training.reminders': 'settings/training.reminders',
  'once.units': 'settings/once.units',
  'once.equipment': 'settings/once.equipment',
  appearance: 'settings/appearance',
  'once.look': 'settings/once.look',
  'once.modules': 'settings/once.modules',
  'connections.integrations': 'settings/connections.integrations',
  'connections.diagnostics': 'settings/connections.diagnostics',
  'data.backup': 'settings/data.backup',
  about: 'settings/about',
});

/**
 * Settings 3.0 category ids (`SETTINGS_CATEGORIES[].id`) → destination id.
 * Category pages are presentation routes over the existing leaves; they add no
 * stored setting or canonical leaf route. Kept in sync by tests/settings_categories.
 * @type {Readonly<Record<string,string>>}
 */
/** Subpages reached inside Connected services (not top-level category leaves). */
export const SETTINGS_SUBPAGE_DESTINATIONS = Object.freeze({
  'connections.garmin': 'settings/connections.garmin',
  'connections.health-connect': 'settings/connections.health-connect',
  'connections.matching': 'settings/connections.matching',
  'appearance.home': 'settings/appearance/home',
  'appearance.icons': 'settings/appearance/icons',
  'appearance.seasons': 'settings/appearance/seasons',
  'appearance.backgrounds': 'settings/appearance/backgrounds',
});

export const SETTINGS_CATEGORY_DESTINATIONS = Object.freeze(
  Object.fromEntries(SETTINGS_CATEGORIES.map((category) => [category.id, `settings/${category.id}`])),
);

/** Back target for a Settings leaf/Profile: its category page (or Settings). */
function settingsParentFor(pageId) {
  const category = SETTINGS_CATEGORY_BY_PAGE[pageId];
  return (category && SETTINGS_CATEGORY_DESTINATIONS[category]) || 'settings';
}

/** @type {ReadonlyArray<Destination>} */
const SETTINGS_CATEGORY_DESTINATION_ENTRIES = SETTINGS_CATEGORIES.map((category) => ({
  id: `settings/${category.id}`,
  kind: 'screen',
  label: category.label,
  owner: 'js/settings/render.js',
  parent: 'settings',
  module: null,
  status: 'live',
  open: { kind: 'hash', value: `/settings/${category.route}` },
}));

/** @type {ReadonlyArray<Destination>} */
export const DESTINATIONS = Object.freeze([
  // ── Bottom-tab destinations ────────────────────────────────────────────────
  { id: 'home', kind: 'tab', label: 'Home', owner: 'js/home.js', parent: null, module: null, status: 'live', root: true, open: { kind: 'tab', target: 'home' } },
  { id: 'train', kind: 'tab', label: 'Train', owner: 'js/train/view-train-landing.js', parent: null, module: null, status: 'live', root: true, open: { kind: 'tab', target: 'workout' } },
  { id: 'progress', kind: 'tab', label: 'Progress', owner: 'js/analytics.js', parent: null, module: null, status: 'live', root: true, open: { kind: 'tab', target: 'analytics' } },
  { id: 'plans', kind: 'tab', label: 'Plans', owner: 'js/programs/library.js', parent: null, module: null, status: 'live', root: true, open: { kind: 'tab', target: 'program' } },
  { id: 'settings', kind: 'screen', label: 'Settings', owner: 'js/settings/render.js', parent: null, module: null, status: 'live', root: true, open: { kind: 'hash', value: '/settings' } },
  { id: 'profile', kind: 'screen', label: 'Profile', owner: 'js/athlete-profile.js', parent: settingsParentFor('profile'), module: null, status: 'live', open: { kind: 'hash', value: '/settings/profile' } },

  // ── Settings: Settings 3.0 seven-category directory (presentation routes) ──
  ...SETTINGS_CATEGORY_DESTINATION_ENTRIES,

  // ── Train faces ────────────────────────────────────────────────────────────
  { id: 'train/landing', kind: 'face', label: 'Train', owner: 'js/train/view-train-landing.js', parent: 'train', module: null, status: 'live', root: true },
  { id: 'train/library', kind: 'face', label: 'Exercises', owner: 'js/exercises/view-library.js', parent: 'train/landing', module: null, status: 'live' },
  { id: 'train/exercise', kind: 'face', label: 'Exercise', owner: 'js/exercises/view-library-detail.js', parent: 'train/library', module: null, status: 'live' },
  { id: 'train/cockpit', kind: 'face', label: 'Active workout', owner: 'js/workout.js', parent: 'train/landing', module: null, status: 'live' },

  // ── Progress: the hub and its 24 real screens ──────────────────────────────
  { id: 'progress/hub', kind: 'screen', label: 'Progress', owner: 'js/analytics/views/view-progress-hub.js', parent: 'progress', module: null, status: 'live', root: true },
  { id: 'progress/strength', kind: 'screen', label: 'Strength', owner: 'js/analytics/views/view-strength.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/strength_pr', kind: 'screen', label: 'Records', owner: 'js/analytics/views/view-strength.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/strength-metric', kind: 'screen', label: 'Strength metric', owner: 'js/analytics/views/view-strength-metric.js', parent: 'progress/strength', module: null, status: 'live' },
  { id: 'progress/strength-volume', kind: 'screen', label: 'Volume', owner: 'js/analytics/views/view-strength-volume.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/weekly-volume', kind: 'screen', label: 'Weekly volume', owner: 'js/analytics/views/view-strength-volume.js', parent: 'progress/strength-volume', module: null, status: 'orphan', aliasOf: { destination: 'progress/strength-volume' }, note: 'Absorbed into Volume; no control reaches it.' },
  { id: 'progress/strength-volume-trends', kind: 'screen', label: 'Volume trends', owner: 'js/analytics/views/view-strength-volume.js', parent: 'progress/strength-volume', module: null, status: 'orphan', aliasOf: { destination: 'progress/strength-volume' }, note: 'Absorbed into Volume; no control reaches it.' },
  { id: 'progress/gym-performance', kind: 'screen', label: 'Gym performance', owner: 'js/analytics/views/view-strength-volume.js', parent: 'progress/strength-volume', module: null, status: 'orphan', aliasOf: { destination: 'progress/strength-volume' }, note: 'Absorbed into Volume; no control reaches it.' },
  { id: 'progress/exercise', kind: 'screen', label: 'Exercise', owner: 'js/analytics/views/view-strength-entity.js', parent: 'progress/strength', module: null, status: 'live' },
  { id: 'progress/muscle', kind: 'screen', label: 'Muscle', owner: 'js/analytics/views/view-strength-entity.js', parent: 'progress/muscle-load', module: null, status: 'live' },
  { id: 'progress/muscle-load', kind: 'screen', label: 'Muscle load', owner: 'js/analytics/views/view-muscle-load.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/set-effort', kind: 'screen', label: 'Set effort', owner: 'js/analytics/views/view-set-effort.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/bodyweight', kind: 'screen', label: 'Body weight', owner: 'js/analytics/views/view-bodyweight.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/measures', kind: 'screen', label: 'Measures', owner: 'js/analytics/views/view-measures.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/weekly-review', kind: 'screen', label: 'Review', owner: 'js/analytics/views/view-reviews.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/monthly-report', kind: 'screen', label: 'Review · Month', owner: 'js/analytics/views/view-monthly-report.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/year-review', kind: 'screen', label: 'Review · Year', owner: 'js/analytics/views/view-year-review.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'progress/recovery', kind: 'screen', label: 'Recovery & load', owner: 'js/analytics/views/view-recovery.js', parent: 'progress/hub', module: 'recovery', status: 'live' },
  { id: 'progress/recovery-metric', kind: 'screen', label: 'Recovery metric', owner: 'js/analytics/views/view-recovery-metric.js', parent: 'progress/recovery', module: 'recovery', status: 'live' },
  { id: 'progress/recovery-performance', kind: 'screen', label: 'Recovery performance', owner: 'js/analytics/views/view-recovery-performance.js', parent: 'progress/recovery-metrics', module: 'recovery', status: 'live' },
  { id: 'progress/recovery-metrics', kind: 'screen', label: 'All recovery metrics', owner: 'js/analytics/views/view-recovery-metrics.js', parent: 'progress/recovery', module: 'recovery', status: 'live' },
  { id: 'progress/training-load', kind: 'screen', label: 'Training load', owner: 'js/analytics/views/view-training-load.js', parent: 'progress/recovery', module: 'recovery', status: 'live' },
  { id: 'progress/running', kind: 'screen', label: 'Running', owner: 'js/analytics/views/view-running.js', parent: 'progress/hub', module: 'running', status: 'live' },
  { id: 'progress/running-metric', kind: 'screen', label: 'Running metric', owner: 'js/analytics/views/view-running-metric.js', parent: 'progress/running', module: 'running', status: 'live' },
  { id: 'progress/run-performance', kind: 'screen', label: 'Run performance', owner: 'js/analytics/views/view-run-performance.js', parent: 'progress/running', module: 'running', status: 'live' },
  { id: 'progress/projections', kind: 'screen', label: 'Projections', owner: 'js/analytics/views/view-projections.js', parent: 'progress/hub', module: 'running', status: 'live' },
  { id: 'progress/fasting', kind: 'screen', label: 'Fasting', owner: 'js/analytics/views/view-fasting.js', parent: 'progress/hub', module: 'fasting', status: 'live' },
  { id: 'progress/hybrid-score', kind: 'screen', label: 'Hybrid Score', owner: 'js/brain/hybrid-score/ui.js', parent: 'progress/hub', module: null, status: 'orphan', note: 'Retired as a destination (AGENTS.md); kept for the one-release compatibility window. No control reaches it.' },

  // ── Progress: absorbed contexts (aliases, never second screens) ────────────
  // These resolve to a tab of a real screen. A control that enters one must be
  // labelled for where it lands — the tap-map audit (roadmap §24 / N0c) records
  // the mismatch, and the fix lives in the surface that owns the link.
  { id: 'progress/recovery-score', kind: 'screen', label: 'Recovery · Stats', owner: 'js/analytics.js', parent: 'progress/hub', module: 'recovery', status: 'alias', aliasOf: { destination: 'progress/recovery', tab: 'stats' }, note: 'Home readiness row and check-in land here.' },
  { id: 'progress/training-status', kind: 'screen', label: 'Recovery · Stats', owner: 'js/analytics.js', parent: 'progress/hub', module: 'recovery', status: 'alias', aliasOf: { destination: 'progress/recovery', tab: 'stats' }, note: 'Home load insight explicitly names Recovery & load stats.' },
  { id: 'progress/load-focus', kind: 'screen', label: 'Recovery · Stats', owner: 'js/analytics.js', parent: 'progress/hub', module: 'recovery', status: 'orphan', aliasOf: { destination: 'progress/recovery', tab: 'stats' }, note: 'No control reaches it; deep link only.' },
  { id: 'progress/stress-balance', kind: 'screen', label: 'Recovery · Stats', owner: 'js/analytics.js', parent: 'progress/hub', module: 'recovery', status: 'orphan', aliasOf: { destination: 'progress/recovery', tab: 'stats' }, note: 'No control reaches it; deep link only.' },
  { id: 'progress/progress', kind: 'screen', label: 'Review · Week', owner: 'js/analytics.js', parent: 'progress/hub', module: null, status: 'alias', aliasOf: { destination: 'progress/weekly-review', tab: 'week' } },
  { id: 'progress/streak', kind: 'screen', label: 'Review · Week', owner: 'js/analytics.js', parent: 'progress/hub', module: null, status: 'alias', aliasOf: { destination: 'progress/weekly-review', tab: 'week' } },
  { id: 'progress/goal-progress', kind: 'screen', label: 'Review · Week', owner: 'js/analytics.js', parent: 'progress/hub', module: null, status: 'orphan', aliasOf: { destination: 'progress/weekly-review', tab: 'week' }, note: 'No control reaches it; deep link only.' },
  { id: 'progress/run-crossref', kind: 'screen', label: 'Running · Stats', owner: 'js/analytics.js', parent: 'progress/hub', module: 'running', status: 'orphan', aliasOf: { destination: 'progress/running', tab: 'stats' }, note: 'No control reaches it; deep link only.' },
  { id: 'progress/vdot', kind: 'screen', label: 'Running · Stats', owner: 'js/analytics.js', parent: 'progress/hub', module: 'running', status: 'orphan', aliasOf: { destination: 'progress/running', tab: 'stats' }, note: 'No control reaches it; deep link only.' },
  { id: 'progress/avg-pace', kind: 'screen', label: 'Running · Stats', owner: 'js/analytics.js', parent: 'progress/hub', module: 'running', status: 'orphan', aliasOf: { destination: 'progress/running', tab: 'stats' }, note: 'No control reaches it; deep link only.' },
  { id: 'progress/weekly-summary', kind: 'screen', label: 'Review · Month', owner: 'js/analytics.js', parent: 'progress/hub', module: null, status: 'orphan', aliasOf: { destination: 'progress/monthly-report', tab: 'month' }, note: 'Notification deep link; no in-app control.' },

  // ── Settings: root + 12 canonical pages (legacy watches/ai-coach redirect by route) ──
  { id: 'settings/training.workout', kind: 'screen', label: 'Workout', owner: 'js/settings/render.js', parent: settingsParentFor('training.workout'), module: null, open: { kind: 'hash', value: '/settings/workout' }, status: 'live' },
  { id: 'settings/training.progression', kind: 'screen', label: 'Progression', owner: 'js/settings/render.js', parent: settingsParentFor('training.progression'), module: null, open: { kind: 'hash', value: '/settings/progression' }, status: 'live' },
  { id: 'settings/training.timers', kind: 'screen', label: 'Timer alerts', owner: 'js/settings/render.js', parent: settingsParentFor('training.timers'), module: null, open: { kind: 'hash', value: '/settings/timer-alerts' }, status: 'live' },
  { id: 'settings/training.schedule', kind: 'screen', label: 'Plan & schedule', owner: 'js/settings/render.js', parent: settingsParentFor('training.schedule'), module: null, open: { kind: 'hash', value: '/settings/plan-schedule' }, status: 'live' },
  { id: 'settings/training.reminders', kind: 'screen', label: 'Reminders', owner: 'js/settings/render.js', parent: settingsParentFor('training.reminders'), module: null, open: { kind: 'hash', value: '/settings/reminders' }, status: 'live' },
  { id: 'settings/once.units', kind: 'screen', label: 'Units & language', owner: 'js/settings/render.js', parent: settingsParentFor('once.units'), module: null, open: { kind: 'hash', value: '/settings/units' }, status: 'live' },
  { id: 'settings/once.equipment', kind: 'screen', label: 'Equipment', owner: 'js/settings/render.js', parent: settingsParentFor('once.equipment'), module: null, open: { kind: 'hash', value: '/settings/equipment' }, status: 'live' },
  { id: 'settings/appearance', kind: 'screen', label: 'Appearance & Personalisation', owner: 'js/settings/render.js', parent: settingsParentFor('appearance'), module: null, open: { kind: 'hash', value: '/settings/appearance' }, status: 'live' },
  { id: 'settings/appearance/home', kind: 'screen', label: 'Customise Home', owner: 'js/studio3/appearance-page.js', parent: 'settings/appearance', module: null, open: { kind: 'hash', value: '/settings/appearance/home' }, status: 'live' },
  { id: 'settings/appearance/icons', kind: 'screen', label: 'App icon', owner: 'js/studio3/appearance-page.js', parent: 'settings/appearance', module: null, open: { kind: 'hash', value: '/settings/appearance/icons' }, status: 'live' },
  { id: 'settings/appearance/seasons', kind: 'screen', label: 'Seasonal themes', owner: 'js/studio3/appearance-page.js', parent: 'settings/appearance', module: null, open: { kind: 'hash', value: '/settings/appearance/seasons' }, status: 'live' },
  { id: 'settings/appearance/backgrounds', kind: 'screen', label: 'Backgrounds', owner: 'js/studio3/backgrounds-page.js', parent: 'settings/appearance', module: null, open: { kind: 'hash', value: '/settings/appearance/backgrounds' }, status: 'live' },
  { id: 'settings/once.look', kind: 'screen', label: 'Look & Home', owner: 'js/settings/render.js', parent: settingsParentFor('once.look'), module: null, open: { kind: 'hash', value: '/settings/look-home' }, status: 'live' },
  { id: 'settings/once.modules', kind: 'screen', label: 'Modules', owner: 'js/settings/render.js', parent: settingsParentFor('once.modules'), module: null, open: { kind: 'hash', value: '/settings/modules' }, status: 'live' },
  { id: 'settings/connections.integrations', kind: 'screen', label: 'Connected services', owner: 'js/settings/render.js', parent: settingsParentFor('connections.integrations'), module: 'health', open: { kind: 'hash', value: '/settings/integrations' }, status: 'live' },
  { id: 'settings/connections.diagnostics', kind: 'screen', label: 'Data diagnostics', owner: 'js/settings/render.js', parent: settingsParentFor('connections.diagnostics'), module: 'health', open: { kind: 'hash', value: '/settings/diagnostics' }, status: 'live' },
  { id: 'settings/connections.garmin', kind: 'screen', label: 'Garmin Connect', owner: 'js/settings/render.js', parent: 'settings/connections.integrations', module: 'health', open: { kind: 'hash', value: '/settings/garmin' }, status: 'live' },
  { id: 'settings/connections.health-connect', kind: 'screen', label: 'Health Connect', owner: 'js/settings/render.js', parent: 'settings/connections.integrations', module: 'health', open: { kind: 'hash', value: '/settings/health-connect' }, status: 'live' },
  { id: 'settings/connections.matching', kind: 'screen', label: 'Activity matching', owner: 'js/settings/render.js', parent: 'settings/connections.integrations', module: 'health', open: { kind: 'hash', value: '/settings/activity-matching' }, status: 'live' },
  { id: 'settings/data.backup', kind: 'screen', label: 'Data & backup', owner: 'js/settings/render.js', parent: settingsParentFor('data.backup'), module: null, open: { kind: 'hash', value: '/settings/data' }, status: 'live' },
  { id: 'settings/about', kind: 'screen', label: 'About', owner: 'js/settings/render.js', parent: settingsParentFor('about'), module: null, open: { kind: 'hash', value: '/settings/about' }, status: 'live' },

  // ── Plans ─────────────────────────────────────────────────────────────────
  { id: 'plans/home', kind: 'face', label: 'Plans', owner: 'js/programs/library.js', parent: 'plans', module: null, status: 'live', root: true },
  { id: 'plans/browse', kind: 'screen', label: 'Browse', owner: 'js/programs/library.js', parent: 'plans/home', module: null, status: 'live' },
  { id: 'plans/detail', kind: 'screen', label: 'Plan', owner: 'js/programs/detail.js', parent: 'plans/home', module: null, status: 'live' },
  { id: 'plans/editor', kind: 'screen', label: 'Edit plan', owner: 'js/program_builder.js', parent: 'plans/home', module: null, status: 'live' },
  { id: 'plans/calendar', kind: 'screen', label: 'Training calendar', owner: 'js/programs/calendar.js', parent: 'plans/home', module: null, status: 'live' },

  // ── History ───────────────────────────────────────────────────────────────
  { id: 'history/activities', kind: 'screen', label: 'History', owner: 'js/activities.js', parent: null, module: null, status: 'live', note: 'Returns to the surface that opened it.' },
  { id: 'history/day', kind: 'sheet', label: 'Day', owner: 'js/activities/calendar.js', parent: 'history/activities', module: null, status: 'live' },
  { id: 'history/detail', kind: 'screen', label: 'Activity', owner: 'js/activities.js', parent: 'history/activities', module: null, status: 'live' },
  { id: 'history/edit', kind: 'sheet', label: 'Edit activity', owner: 'js/workout/edit-saved.js', parent: 'history/detail', module: null, status: 'live' },

  // ── Overlays (sheets, modals, panels) ─────────────────────────────────────
  { id: 'sheet/exercise-detail', kind: 'sheet', label: 'Exercise guide', owner: 'js/exercises/detail.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/add-exercise', kind: 'sheet', label: 'Add exercise', owner: 'js/workout/exercise-picker.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/swap', kind: 'sheet', label: 'Swap exercise', owner: 'js/workout/exercise-picker.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/set', kind: 'sheet', label: 'Set options', owner: 'js/workout/set-sheet.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/effort', kind: 'sheet', label: 'Effort', owner: 'js/workout/effort-picker.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/rate-set', kind: 'sheet', label: 'Rate set', owner: 'js/workout/rest-rating-ui.js', parent: 'train/cockpit', module: null, status: 'live', reachedBy: 'control', note: 'In-dock non-modal effort scale; rest clock and controls remain live.' },
  { id: 'sheet/exercise-options', kind: 'sheet', label: 'Exercise options', owner: 'js/workout/exercise-options.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/plate', kind: 'sheet', label: 'Plates', owner: 'js/workout/plates.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/weigh-in', kind: 'sheet', label: 'Weigh-in', owner: 'js/bodyweight-sheet.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/measurements', kind: 'sheet', label: 'Measurements', owner: 'js/measurements-sheet.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/photo', kind: 'sheet', label: 'Progress photo', owner: 'js/ui/photo-viewer.js', parent: 'progress/measures', module: null, status: 'live' },
  { id: 'sheet/customize', kind: 'sheet', label: 'Customize', owner: 'js/ui/customize-sheet.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/move-day', kind: 'sheet', label: 'Move session', owner: 'js/home/move-day-sheet.js', parent: 'home', module: null, status: 'live' },
  { id: 'sheet/licenses', kind: 'sheet', label: 'Licences', owner: 'js/settings/licenses-sheet.js', parent: 'settings/about', module: null, status: 'live' },
  { id: 'sheet/records', kind: 'sheet', label: 'Records', owner: 'js/analytics/records-sheet.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/progress-compare', kind: 'sheet', label: 'Compare periods', owner: 'js/analytics/compare-sheet.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'sheet/all-lifts', kind: 'sheet', label: 'All lifts', owner: 'js/analytics/all-lifts-sheet.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/lighter-week', kind: 'sheet', label: 'Lighter week', owner: 'js/analytics/views/view-lighter-week.js', parent: 'progress/hub', module: null, status: 'live' },
  { id: 'sheet/quick-start', kind: 'sheet', label: 'Quick start', owner: 'js/train/train-landing.js', parent: 'train/landing', module: null, status: 'live' },
  { id: 'sheet/finish', kind: 'sheet', label: 'Finish workout', owner: 'js/workout.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/program-workout-picker', kind: 'sheet', label: 'Choose workout', owner: 'js/app.js', parent: 'train/landing', module: null, status: 'live' },
  { id: 'sheet/create-plan', kind: 'sheet', label: 'New plan', owner: 'js/programs/create-sheet.js', parent: 'plans/home', module: null, status: 'live' },
  { id: 'sheet/plan-filters', kind: 'sheet', label: 'Plan filters', owner: 'js/programs/library.js', parent: 'plans/browse', module: null, status: 'live' },
  { id: 'sheet/library-filters', kind: 'sheet', label: 'Exercise filters', owner: 'js/exercises/view-library.js', parent: 'train/library', module: null, status: 'live' },
  { id: 'sheet/action-menu', kind: 'sheet', label: 'Actions', owner: 'js/ui/action-menu.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/routine-folder', kind: 'sheet', label: 'Folder', owner: 'js/app.js', parent: 'plans/home', module: null, status: 'live' },
  { id: 'sheet/routine-category', kind: 'sheet', label: 'Category', owner: 'js/app.js', parent: 'plans/home', module: null, status: 'live' },
  { id: 'sheet/past-session', kind: 'sheet', label: 'Log past session', owner: 'js/workout/backdated-session.js', parent: 'history/activities', module: null, status: 'live' },
  { id: 'sheet/quick-run', kind: 'sheet', label: 'Run', owner: 'js/gps-tracker.js', parent: null, module: 'running', status: 'live' },
  { id: 'sheet/workout-settings', kind: 'sheet', label: 'Workout settings', owner: 'js/app.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/reset', kind: 'sheet', label: 'Reset data', owner: 'js/app.js', parent: 'settings/data.backup', module: null, status: 'live' },
  { id: 'sheet/fasting-detail', kind: 'sheet', label: 'Fast', owner: 'js/fasting.js', parent: null, module: 'fasting', status: 'live' },
  { id: 'sheet/run-logger', kind: 'sheet', label: 'Log run', owner: 'js/run-logger.js', parent: 'train/cockpit', module: 'running', status: 'live' },
  { id: 'sheet/fit-time', kind: 'sheet', label: 'Fit workout to time', owner: 'js/workout/time-adaptation-sheet.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/quick-builder', kind: 'sheet', label: 'Build a workout', owner: 'js/workout/quick-builder-sheet.js', parent: 'train/landing', module: null, status: 'live' },
  { id: 'sheet/return-break', kind: 'sheet', label: 'Return after a break', owner: 'js/workout/return-sheet.js', parent: 'home', module: null, status: 'live' },
  { id: 'sheet/schedule', kind: 'sheet', label: 'Schedule & missed sessions', owner: 'js/schedule/adaptive-sheet.js', parent: 'home', module: null, status: 'live' },
  { id: 'sheet/environment', kind: 'sheet', label: 'Gym & equipment', owner: 'js/equipment/environment-sheet.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/share-studio', kind: 'sheet', label: 'Share Studio', owner: 'js/share/studio.js', parent: null, module: null, status: 'live', note: 'Returns to the workout receipt or History detail that opened it.' },
  { id: 'sheet/session-recap', kind: 'sheet', label: 'Session recap', owner: 'js/session-recap.js', parent: 'train/cockpit', module: null, status: 'live', reachedBy: 'flow', note: 'Opened by the finish flow (app:open-recap), not by a control.' },
  { id: 'sheet/today-summary', kind: 'sheet', label: "Today's session", owner: 'js/app.js', parent: 'home', module: null, status: 'live' },
  { id: 'sheet/rating', kind: 'sheet', label: 'Rate plan', owner: 'js/app.js', parent: 'plans/detail', module: null, status: 'live' },
  { id: 'sheet/compare', kind: 'sheet', label: 'Compare', owner: 'js/programs/compare-ui.js', parent: 'plans/detail', module: null, status: 'live' },
  { id: 'sheet/backup-export', kind: 'sheet', label: 'Create encrypted backup', owner: 'js/settings/backup-sheets.js', parent: 'settings/data.backup', module: null, status: 'live' },
  { id: 'sheet/backup-remote-setup', kind: 'sheet', label: 'Remote backup settings', owner: 'js/settings/backup-sheets.js', parent: 'settings/data.backup', module: null, status: 'live' },
  { id: 'sheet/backup-remote-history', kind: 'sheet', label: 'Remote backups', owner: 'js/settings/backup-sheets.js', parent: 'settings/data.backup', module: null, status: 'live' },
  { id: 'sheet/backup-contents', kind: 'sheet', label: 'Backup contents', owner: 'js/settings/backup-sheets.js', parent: 'settings/data.backup', module: null, status: 'live' },
  { id: 'sheet/storage-diagnostics', kind: 'sheet', label: 'Storage and recovery', owner: 'js/settings/backup-sheets.js', parent: 'settings/data.backup', module: null, status: 'live' },
  { id: 'sheet/volume-recovery', kind: 'sheet', label: 'Workout volume check', owner: 'js/workout/volume-recovery-ui.js', parent: 'settings/data.backup', module: null, status: 'live' },  { id: 'sheet/volume-breakdown', kind: 'sheet', label: 'Volume breakdown', owner: 'js/workout/volume-breakdown.js', parent: 'train/cockpit', module: null, status: 'live' },
  { id: 'sheet/next-target-why', kind: 'sheet', label: 'Why this target', owner: 'js/progression/recommendation-ui.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/progression-history', kind: 'sheet', label: 'Progression history', owner: 'js/progression/recommendation-ui.js', parent: null, module: null, status: 'live', reachedBy: 'flow', note: 'Opened from Exercise options progression history.' },
  { id: 'sheet/progression-policy', kind: 'sheet', label: 'Progression rules', owner: 'js/progression/policy-ui.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/training-max-manager', kind: 'sheet', label: 'Training maxes', owner: 'js/progression/training-max-ui.js', parent: null, module: null, status: 'live' },
  { id: 'sheet/set-plan-builder', kind: 'sheet', label: 'Set plan', owner: 'js/workout/set-plan-builder-ui.js', parent: 'plans/editor', module: null, status: 'live' },
]);

/** @type {Readonly<Record<string, Destination>>} */
const BY_ID = Object.freeze(Object.fromEntries(DESTINATIONS.map((d) => [d.id, d])));

// Browser observation contract for the existing managed roots. Selectors are
// unique to a destination, not one generic dialog treated as every sheet.
export const SHEET_ROOTS = Object.freeze({
  'history/day': '#historyDaySheet', 'history/edit': '#editSavedSheet',
  'sheet/exercise-detail': '#exerciseDetailModal', 'sheet/add-exercise': '#addExerciseModal',
  'sheet/swap': '#swapExerciseModal', 'sheet/set': '#setSheet', 'sheet/plate': '#plateSheet',
  'sheet/effort': '#effortPicker',
  'sheet/rate-set': '#restRatingPanel',
  'sheet/exercise-options': '.exercise-config-overlay', 'sheet/weigh-in': '#bwSheet',
  'sheet/measurements': '#measurementsSheet', 'sheet/photo': '#photoViewer',
  'sheet/share-studio': '#shareStudio, .share-studio, .actd-share-dialog',
  'sheet/customize': '#customizeSheet', 'sheet/move-day': '[aria-labelledby="moveSheetTitle"]',
  'sheet/licenses': '#licensesSheet', 'sheet/records': '[aria-labelledby="recordsTitle"]',
  'sheet/progress-compare': '#progressCompareSheet',
  'sheet/all-lifts': '[aria-labelledby="allLiftsTitle"]', 'sheet/quick-start': '#quickStartSheet',
  'sheet/lighter-week': '#lighterWeekSheet',
  'sheet/finish': '#summaryModal', 'sheet/program-workout-picker': '#programWorkoutPicker',
  'sheet/fit-time': '#featureSheet-fit-time',
  'sheet/quick-builder': '#featureSheet-quick-builder',
  'sheet/return-break': '#featureSheet-return-break',
  'sheet/schedule': '#featureSheet-schedule',
  'sheet/environment': '#featureSheet-environment',
  'sheet/create-plan': '#plansStartSheet', 'sheet/plan-filters': '#plansFilterSheet',
  'sheet/library-filters': '#libraryFilterSheet',
  'sheet/action-menu': '.action-menu, [role="menu"]', 'sheet/routine-folder': '#routineFolderSheet',
  'sheet/routine-category': '#routineCategorySheet', 'sheet/past-session': '[aria-label="Log a past session"]',
  'sheet/quick-run': '#activityScreen', 'sheet/workout-settings': '#workoutSettingsSheet',
  'sheet/reset': '#confirmResetModal', 'sheet/fasting-detail': '#fastingSheet',
  'sheet/run-logger': '#runLoggerModal', 'sheet/session-recap': '#sessionRecapScreen',
  'sheet/today-summary': '#todaySummaryModal', 'sheet/rating': '#programRatingModal',
  'sheet/compare': '#programCompareModal',
  'sheet/backup-export': '#encryptedExportSheet',
  'sheet/backup-remote-setup': '#remoteBackupSetupSheet',
  'sheet/backup-remote-history': '#remoteBackupsSheet',
  'sheet/backup-contents': '#backupContentsSheet',
  'sheet/storage-diagnostics': '#storageDiagnosticsSheet',
  'sheet/volume-recovery': '#volumeRecoverySheet',
  'sheet/volume-breakdown': '#featureSheet-volume-breakdown',
  'sheet/next-target-why': '#featureSheet-next-target-why',
  'sheet/progression-history': '#featureSheet-progression-history',
  'sheet/progression-policy': '#featureSheet-policy-sheet',
  'sheet/training-max-manager': '#featureSheet-training-max-manager',
  'sheet/set-plan-builder': '#featureSheet-set-plan-builder',
});

/** Destinations no control reaches today. This list may only shrink. */
export const DECLARED_ORPHANS = Object.freeze([
  'progress/hybrid-score',
  'progress/load-focus',
  'progress/stress-balance',
  'progress/goal-progress',
  'progress/run-crossref',
  'progress/vdot',
  'progress/avg-pace',
  'progress/weekly-volume',
  'progress/strength-volume-trends',
  'progress/gym-performance',
  'progress/weekly-summary',
]);

// =============================================================================
// ACTION INTENTS
//
// `navigate`  changes the visible destination.
// `sheet`     opens (or switches) an overlay.
// `dismiss`   closes an overlay or returns one level.
// `destructive` deletes or replaces stored data; the crawler never probes it.
// `external`  leaves the app (share sheet, file picker, OS permission, backup).
// `mutate`    changes values inside the current screen.
//
// Three navigations depend on an attribute and are resolved by
// `resolveAction()`: `switch-tab` (data-target), `open-analytics`
// (data-context) and `open-settings-page` (data-page).
// =============================================================================

/** @type {Readonly<Record<string,string>>} */
export const NAVIGATE = Object.freeze({
  'open-settings': 'settings',
  'open-settings-result': 'settings',
  'open-settings-profile': 'profile',
  'open-profile': 'profile',
  'back-to-settings': 'settings',
  'open-volume-guide': 'progress/strength_pr',
  'open-activities': 'history/activities',
  'open-activities-day': 'history/activities',
  'open-activity-detail': 'history/detail',
  'open-session-detail': 'history/detail',
  'history-day-full': 'history/activities',
  'home-open-day-activity': 'history/detail',
  'view-activation-activities': 'history/activities',
  'open-program-detail': 'plans/detail',
  'open-browse': 'plans/browse',
  'close-browse': 'plans/home',
  'close-program-detail': 'plans/home',
  'open-builder': 'plans/editor',
  'close-builder': 'plans/home',
  'open-plans-calendar': 'plans/calendar',
  'close-plans-calendar': 'plans/home',
  'back-to-train-landing': 'train/landing',
  'open-exercise-library': 'train/library',
  'open-exercise-detail': 'train/exercise',
  'back-to-exercise-library': 'train/library',
  'ex-lib-clear-filters': 'train/library',
  'ex-lib-remove-filter': 'train/library',
  'ex-lib-muscle-clear': 'train/library',
  'ex-lib-scope': 'train/library',
  'ex-lib-detail-tab': 'train/exercise',
  'ex-lib-range': 'train/exercise',
  'ex-lib-metric': 'train/exercise',
  'ex-lib-custom-save': 'train/exercise',
  'ex-lib-custom-archive': 'train/exercise',
  'ex-lib-custom-restore': 'train/exercise',
  'open-train-cockpit': 'train/cockpit',
  'start-today-workout': 'train/cockpit',
  'start-empty-workout': 'train/cockpit',
  'start-routine': 'train/cockpit',
  'qs-workout': 'train/cockpit',
  'ob-finish': 'home',
  'open-wellness-checkin': 'progress/recovery-score',
  'open-fasting-analytics': 'progress/fasting',
  'recap-open-progress': 'progress/hub',
  'recap-open-history': 'history/activities',
});

/** @type {Readonly<Record<string,string>>} */
export const SHEET_ACTIONS = Object.freeze({
  'el-info': 'sheet/exercise-detail',
  'b-exercise-info': 'sheet/exercise-detail',
  'open-add-exercise': 'sheet/add-exercise',
  'swap-exercise': 'sheet/swap',
  'swap-browse-all': 'sheet/swap',
  'open-set-sheet': 'sheet/set',
  'open-effort-picker': 'sheet/effort',
  'open-rest-rating': 'sheet/rate-set',
  'edit-set-note': 'sheet/set',
  'edit-set-rest': 'sheet/set',
  'set-sheet-plates': 'sheet/plate',
  'open-exercise-options': 'sheet/exercise-options',
  'b-exercise-settings': 'sheet/exercise-options',
  'open-bw-sheet': 'sheet/weigh-in',
  'open-lighter-week': 'sheet/lighter-week',
  'open-ms-sheet': 'sheet/measurements',
  'photo-view': 'sheet/photo',
  'share-activity': 'sheet/share-studio',
  'share-workout-card': 'sheet/share-studio',
  'open-customize': 'sheet/customize',
  'move-day': 'sheet/move-day',
  'open-licenses': 'sheet/licenses',
  'open-records': 'sheet/records',
  'open-progress-compare': 'sheet/progress-compare',
  'open-all-lifts': 'sheet/all-lifts',
  'open-quick-start': 'sheet/quick-start',
  'qs-run': 'sheet/quick-run',
  'qs-walk': 'sheet/quick-run',
  'quick-activity': 'sheet/quick-run',
  'qs-fast': 'sheet/fasting-detail',
  'open-finish-modal': 'sheet/finish',
  'open-fit-time-sheet': 'sheet/fit-time',
  'open-environment-sheet': 'sheet/environment',
  'open-schedule-sheet': 'sheet/schedule',
  'open-quick-builder': 'sheet/quick-builder',
  'open-return-sheet': 'sheet/return-break',
  'toggle-workout-pause': 'train/cockpit',
  'open-program-workout-picker': 'sheet/program-workout-picker',
  'show-program-workouts': 'sheet/program-workout-picker',
  'show-copy-workouts': 'sheet/program-workout-picker',
  'open-create-program': 'sheet/create-plan',
  'open-plans-create-menu': 'sheet/action-menu',
  'open-plan-filters': 'sheet/plan-filters',
  'ex-lib-open-filters': 'sheet/library-filters',
  'open-program-menu': 'sheet/action-menu',
  'open-routine-menu': 'sheet/action-menu',
  'open-routine-folder-menu': 'sheet/action-menu',
  'open-plan-menu': 'sheet/action-menu',
  'b-day-menu': 'sheet/action-menu',
  'choose-routine-folder': 'sheet/routine-folder',
  'create-routine-folder': 'sheet/routine-folder',
  'choose-routine-category': 'sheet/routine-category',
  'open-routine-category': 'sheet/routine-category',
  'log-past-session': 'sheet/past-session',
  'open-workout-settings': 'sheet/workout-settings',
  'open-reset-modal': 'sheet/reset',
  'open-fasting-detail': 'sheet/fasting-detail',
  'open-run-logger': 'sheet/run-logger',
  'open-compare': 'sheet/compare',
  'open-compare-picker': 'sheet/compare',
  'open-today-summary': 'sheet/today-summary',
  'open-encrypted-export-sheet': 'sheet/backup-export',
  'open-remote-backup-sheet': 'sheet/backup-remote-setup',
  'open-remote-backups-sheet': 'sheet/backup-remote-history',
  'open-backup-contents-sheet': 'sheet/backup-contents',
  'open-storage-diagnostics-sheet': 'sheet/storage-diagnostics',
  'open-volume-recovery': 'sheet/volume-recovery',
  'edit-activity': 'history/edit',
  'rate-program': 'sheet/rating',
  'history-calendar-day': 'history/day',
  'open-volume-breakdown': 'sheet/volume-breakdown',
  'open-target-why': 'sheet/next-target-why',
  'open-preview-target-why': 'sheet/next-target-why',
  'open-recap-target-why': 'sheet/next-target-why',
  'b-open-target-policy': 'sheet/progression-policy',
  'b-edit-exercise-policy': 'sheet/progression-policy',
  'b-open-program-policy': 'sheet/progression-policy',
  'b-open-program-deload': 'sheet/progression-policy',
  'open-deload-defaults': 'sheet/progression-policy',
  'open-training-max-manager': 'sheet/training-max-manager',
  'b-manage-tm': 'sheet/training-max-manager',
  'b-open-set-plan': 'sheet/set-plan-builder',
  'b-edit-set-plan': 'sheet/set-plan-builder',
});

/** @type {ReadonlyArray<string>} */
export const DISMISS_ACTIONS = Object.freeze([
  'close-history-day',
  'close-activities',
  'close-edit-saved',
  'close-all-lifts',
  'close-records',
  'close-progress-compare',
  'close-program-workout-picker',
  'dismiss-rest',
  'cancel-week-advance',
  'close-routine-category-sheet',
  'close-routine-folder-sheet',
  'close-action-menu',
  'close-compare',
  'close-settings',
  'close-quick-start',
  'cancel-quick-activity',
  'close-session-recap',
  'close-run-logger',
  'close-today-summary',
  'close-today-summary-nav',
  'close-bw-sheet',
  'close-lighter-week',
  'close-measurements-sheet',
  'close-rating-modal',
  'close-pr-goal-modal',
  'close-exercise-detail',
  'fast-cancel-edit-start',
  'fast-cancel-edit-end',
  'close-fasting-detail',
  'fast-cancel-history-edit',
  'close-move-day',
  'dismiss-backup-nudge',
  'ob-back',
  'close-program-text',
  'close-plan-start',
  'close-plan-filters',
  'ex-lib-close-filters',
  'close-workout-settings',
  'close-licenses',
  'close-customize',
  'close-photo-viewer',
  'close-plate-sheet',
  'close-set-sheet',
  'close-effort-picker',
  'close-rest-rating',
  'close-add-exercise',
  'close-swap-exercise',
  'close-reset-modal',
  'close-finish-modal',
  'cancel-finish-modal',
  'dismiss-set-rows-hint',
]);

/** @type {ReadonlyArray<string>} */
export const DESTRUCTIVE_ACTIONS = Object.freeze([
  'delete-activity',
  'delete-bw-row',
  'delete-ms-row',
  'delete-photo',
  'delete-program',
  'delete-routine',
  'delete-routine-folder',
  'discard-finish-workout',
  'execute-reset',
  'equipment-profile-delete',
  'set-sheet-remove',
  'reset-settings-page',
  'reset-customize',
  'reset-all-data',
  'measures-delete',
  'garmin-disconnect',
  'garmin-delete-health-data',
  'hc-delete-data',
]);

/** @type {ReadonlyArray<string>} */
export const EXTERNAL_ACTIONS = Object.freeze([
  'auto-backup-disable',
  'auto-backup-folder',
  'auto-backup-now',
  'copy-brief',
  'copy-example',
  'copy-prompt',
  'copy-schema',
  'export-bodyweight-csv',
  'export-context',
  'export-example',
  'export-schema',
  'export-csv',
  'export-data',
  'export-compact-data',
  'remote-backup-now',
  'remote-backup-retry',
  'remote-backup-disconnect',
  'download-import-backup',
  'export-measurements-csv',
  'export-photos',
  'export-program-json',
  'export-routine-json',
  'export-training-context',
  'import-data',
  'import-external-csv',
  'import-fit-files',
  'import-photos',
  'import-plan-json',
  'import-routine-json',
  'open-plan-paste',
  'open-training-context-sheet',
  'pick-avatar',
  'request-notifications',
  'request-rest-alert-permissions',
  'retry-set-effort',
  'retry-muscle-volume',
  'gps-start',
  'hc-sync-now',
  'hc-toggle-connect',
  'garmin-connect',
  'garmin-sync-now',
  'garmin-import-history',
  'download-connected-diagnostics',
  'ob-notif-enable',
  'ob-import-backup',
  'share-pr-card',
  'share-profile',
  'share-progress',
  'share-exercise-progress',
  'share-score-card',
  'share-year-review',
]);

/** @type {ReadonlyArray<string>} */
export const MUTATE_ACTIONS = Object.freeze([
  'ack-overtraining',
  'garmin-review-link',
  'garmin-review-separate',
  'garmin-review-ignore',
  'garmin-review-retry',
  'garmin-review-restore',
  'garmin-restore-ignored',
  'unlink-garmin-recording',
  'garmin-relink-recording',
  'set-health-source-priority',
  'append-drop-set',
  'append-set',
  'apply-lighter-week',
  'apply-suggested-load',
  'append-warmup-set',
  'b-close-day',
  'b-close-picker',
  'b-close-target',
  'b-copy-day',
  'b-copy-week',
  'b-day-runs',
  'b-day-title',
  'b-lift-target',
  'b-mark-rest',
  'b-mark-training',
  'b-move-down',
  'b-move-up',
  'b-open-issue',
  'b-open-picker',
  'b-pick-custom',
  'b-pick-exercise',
  'b-preview-week',
  'b-prog-apply',
  'b-prog-deload',
  'b-prog-mode',
  'b-prog-shape',
  'b-prog-style',
  'b-prog-style-reset',
  'b-program-focus',
  'b-program-name',
  'b-program-weeks',
  'b-remove-lift',
  'b-row-menu',
  'b-section',
  'b-select-day',
  'b-target-clear',
  'b-target-save',
  'b-undo',
  'b-week-deload',
  'b-week-label',
  'b-week-reps',
  'b-week-sets',
  'browse-facet',
  'browse-kind',
  'bw-range',
  'bw-step',
  'bw-use-last',
  'change-activity-type',
  'clear-activity-date',
  'clear-browse-filters',
  'clear-browse-query',
  'clear-routine-filter',
  'clear-set-rest',
  'coach-ask',
  'compare-pick',
  'compare-reset',
  'confirm-add-exercise',
  'confirm-add-selected',
  'confirm-pr-goal',
  'confirm-week-advance',
  'copy-past-workout',
  'copy-program-text',
  'customize-program',
  'customize-reveal-section',
  'cycle-load',
  'cycle-set-mode',
  'cycle-set-type',
  'detail-week-current',
  'detail-week-step',
  'detach-recording',
  'duplicate-program',
  'edit-active-program',
  'edit-bw-row',
  'edit-ms-row',
  'edit-routine-note',
  'el-favourite',
  'el-clear-selection',
  'el-move-selected',
  'el-pick',
  'el-remove-selected',
  'equipment-plates-reset',
  'equipment-profile-add',
  'expand-band',
  'expand-run',
  'rename-active-workout',
  'rename-activity',
  'set-activity-chart',
  'fa-cal-next',
  'fa-cal-prev',
  'fa-tab-overview',
  'fa-tab-stats',
  'fast-edit-end-time',
  'fast-edit-history',
  'fast-edit-start-time',
  'fast-save-end-time',
  'fast-save-history',
  'fast-save-start-time',
  'fast-set-protocol',
  'fast-start',
  'fast-stop',
  'filter-activities',
  'gps-pause',
  'gps-resume',
  'gps-stop',
  'history-calendar-next',
  'history-calendar-prev',
  'history-show-more',
  'home-week-next',
  'home-week-prev',
  'home-week-recap',
  'home-week-today',
  'jump-to-exercise',
  'link-superset',
  'log-all-target',
  'make-active-from-detail',
  'make-active-program',
  'measure-range',
  'measurement-site',
  'measurement-unit',
  'measures-mode',
  'move-customize',
  'move-routine-folder-down',
  'move-routine-folder-up',
  'move-routine-to-folder',
  'ms-sheet-photo-remove',
  'ob-back-recovery',
  'ob-body-goal',
  'ob-dist-unit',
  'ob-equipment',
  'ob-frequency',
  'ob-interest',
  'ob-level',
  'ob-next',
  'ob-notif-skip',
  'ob-program',
  'ob-quick-start',
  'ob-recovery',
  'ob-session',
  'ob-sex',
  'ob-start-new',
  'ob-unit',
  'sex-gate-choice',
  'sex-gate-save',
  'el-show-more',
  'ex-lib-more',
  'ex-lib-favourite',
  'ex-lib-create',
  'plate-use-weight',
  'program-text-copy',
  'program-text-select-all',
  'qs-retry',
  'rating-star',
  'remove-from-superset',
  'remove-machine-stack',
  'remove-set',
  'rename-routine',
  'rename-routine-folder',
  'reset-rest-override',
  'reset-rest-overrides',
  'apply-experience-preset',
  'restore-experience-layout',
  'set-sheet-weight',
  'pick-rest-rating',
  'pick-effort',
  'clear-effort',
  'toggle-effort-failure',
  'toggle-side-check',
  'rest-adjust',
  'rest-pause',
  'rest-preset',
  'restore-import-backup',
  'restore-program',
  'resume-program-activation',
  'save',
  'save-as-routine',
  'save-bw-goal',
  'save-bw-sheet',
  'save-day-as-routine',
  'save-edit-saved',
  'save-machine-stack',
  'save-measurements-sheet',
  'save-run-log',
  'select-program-workout',
  'set-day',
  'set-dist-unit',
  'set-fasting-default',
  'set-fitness-goal',
  'set-fitness-level',
  'set-history-view',
  'set-load-mode',
  'set-palette',
  'set-pr-goal',
  'set-previous-scope',
  'set-profile-answer',
  'set-progression',
  'set-reduced-motion',
  'set-sheet-band',
  'set-sheet-basis',
  'set-sheet-custom-rest',
  'set-sheet-duplicate',
  'set-sheet-insert-above',
  'set-sheet-insert-below',
  'set-sheet-load',
  'set-sheet-mode',
  'set-sheet-note',
  'set-sheet-rest',
  'set-sheet-sides',
  'set-sheet-tempo',
  'set-sheet-type',
  'set-theme',
  'set-unit',
  'set-week-start',
  'set-weight-goal',
  'show-ss-panel',
  'start-timer',
  'progress-pin-exercise',
  'pin-exercise',
  'custom-range-apply',
  'custom-range-cancel',
  'enable-map-tiles',
  'map-mode',
  'map-muscle',
  'route-map-expand',
  'route-map-reset',
  'set-map-consent',
  'set-map-mode',
  'toggle-multi-select',
  'muscle-filter',
  'story-metric',
  'submit-program-rating',
  'swap-confirm-custom',
  'swap-pick',
  'swap-save-preferred',
  'swap-exclude',
  'toggle-accordion',
  'toggle-activity-menu',
  'toggle-load-basis',
  'toggle-plan-day',
  'toggle-set-failure',
  'toggle-today-card',
  'workout-options',
  'undo-move',
  'undo-activity-delete',
  'unlink-superset',
  'use-previous-values',
  'week-step',
  'plans-tab',
  'toggle-plan-saved',
  'create-routine',
  'duplicate-routine',
  'favourite-routine',
  'add-routine-to-program',
  'b-move-day-to',
  'b-duplicate-day-to',
  'b-use-routine',
  'b-apply-routine',
  'b-picker-filter',
  'b-picker-equipment-mine',
  'b-picker-multi',
  'b-pick-selected',
  'b-picker-favourite',
  'b-copy-week-forward',
  'b-retry-save',
  'b-restore-revision',
  'b-duplicate-week',
  'b-day-activity',
  'plans-calendar-week',
  'plans-calendar-move',
  'plans-calendar-skip',
  'plans-calendar-postpone',
  'plans-calendar-unskip',
  'plans-calendar-copy',
  'plans-calendar-copy-to',
  'plans-calendar-remove-copy',
  'plans-calendar-set-start-date',
  'plans-calendar-edit-copy',
  'plans-calendar-log-activity',
  'plans-calendar-match-activity',
  'plans-calendar-link-activity',
  'plans-calendar-start-copy',
  'open-manual-activity-log',
  'open-conditioning-timer',
  'edit-recording-details',
  'b-day-progression',
  'b-day-reset-override',
  'b-week-layout-future',
  'b-week-layout-reset',
  'b-week-scope',
  'save-session-context',
]);

/**
 * Actions whose destination comes from an attribute.
 * @type {Readonly<Record<string,'tab'|'analytics-context'|'settings-page'|'settings-category'>>}
 */
export const DYNAMIC_NAVIGATE = Object.freeze({
  'switch-tab': 'tab',
  'tile-nav': 'tab',
  'open-analytics': 'analytics-context',
  'open-settings-page': 'settings-page',
  'open-settings-category': 'settings-category',
});

/** Every declared action id, by intent. Built once so callers cannot drift. */
export const ACTION_INTENTS = Object.freeze((() => {
  /** @type {Record<string,string>} */
  const out = {};
  for (const [action, destination] of Object.entries(NAVIGATE)) out[action] = `navigate:${destination}`;
  for (const action of Object.keys(DYNAMIC_NAVIGATE)) out[action] = 'navigate:dynamic';
  for (const [action, destination] of Object.entries(SHEET_ACTIONS)) out[action] = `sheet:${destination}`;
  for (const action of DISMISS_ACTIONS) out[action] = 'dismiss';
  for (const action of DESTRUCTIVE_ACTIONS) out[action] = 'destructive';
  for (const action of EXTERNAL_ACTIONS) out[action] = 'external';
  for (const action of MUTATE_ACTIONS) out[action] = 'mutate';
  return out;
})());

/** @param {string} id */
export function destinationById(id) {
  return BY_ID[id] || null;
}

/**
 * Which destination an action goes to, or null when it does not leave the
 * screen. `attributes` are the element's data attributes (`target`, `context`,
 * `page`).
 * @param {string} action
 * @param {{target?:string|null, nav?:string|null, context?:string|null, page?:string|null}} [attributes]
 * @returns {{destination:string, dynamic?:string}|null}
 */
export function resolveAction(action, attributes = {}) {
  const dynamic = DYNAMIC_NAVIGATE[action];
  if (dynamic === 'tab') {
    const destination = TAB_TARGETS[attributes.target || attributes.nav || ''] || null;
    return destination ? { destination, dynamic } : null;
  }  if (dynamic === 'analytics-context') {
    // A missing context is the hub; an unknown one falls back to it in the router.
    const context = attributes.context || 'hub';
    const destination = BY_ID[`progress/${context}`] ? `progress/${context}` : 'progress/hub';
    return { destination, dynamic };
  }
  if (dynamic === 'settings-page') {
    // The settings rows carry the page id in `data-context`; older callers use
    // `data-page`. Accept both so the destination is the page, not Settings.
    const pageId = attributes.page || attributes.context || '';
    const destination = SETTINGS_PAGE_DESTINATIONS[pageId] || SETTINGS_SUBPAGE_DESTINATIONS[pageId] || 'settings';
    return { destination, dynamic };
  }
  if (dynamic === 'settings-category') {
    const categoryId = attributes.page || attributes.context || '';
    const destination = SETTINGS_CATEGORY_DESTINATIONS[categoryId] || 'settings';
    return { destination, dynamic };
  }
  // The gear opens Settings, but a row may name the page it should land on.
  if (action === 'open-settings' && attributes.page) {
    return { destination: SETTINGS_PAGE_DESTINATIONS[attributes.page] || 'settings', dynamic: 'settings-page' };
  }
  if (NAVIGATE[action]) return { destination: NAVIGATE[action] };
  if (SHEET_ACTIONS[action]) return { destination: SHEET_ACTIONS[action] };
  return null;
}

/**
 * Every declared action that lands on a destination.
 * @param {string} destinationId
 * @returns {string[]}
 */
export function entryActionsFor(destinationId) {
  const out = [];
  for (const [action, destination] of Object.entries(NAVIGATE)) if (destination === destinationId) out.push(action);
  for (const [action, destination] of Object.entries(SHEET_ACTIONS)) if (destination === destinationId) out.push(action);
  return out.sort();
}

/** Destinations reached only by a tab or a hash, so they need no control. */
export function isRoot(destinationId) {
  const destination = BY_ID[destinationId];
  return !!(destination && destination.root);
}

/** Destinations a module switch hides. */
export function destinationsForModule(moduleId) {
  return DESTINATIONS.filter((destination) => destination.module === moduleId);
}

/** Declared orphans, for the ratchet's failure message. */
export function orphanDestinations() {
  return DECLARED_ORPHANS.slice();
}
