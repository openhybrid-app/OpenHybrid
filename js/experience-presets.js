// @ts-check
// =============================================================================
// EXPERIENCE PRESETS (js/experience-presets.js)
//
// Optional, purely presentational profiles over the EXISTING module switches
// and Home/Progress layout preferences. Four presets are justified because
// each expresses a distinct, common training setup:
//
//   Strength — strength logging, progression and recovery; optional Running and
//              Fasting hidden, hybrid cards hidden. Connected health integrations
//              are deliberately left exactly as the athlete configured them.
//   Hybrid   — strength + endurance + training load; Running and Recovery on,
//              hybrid presentation on, optional Fasting off. Health stays as set.
//   Running  — running and recovery foregrounded; strength logging stays
//              available, hybrid balance cards hidden. Health stays as set.
//   Custom   — the athlete's own combination. Choosing Custom (or changing a
//              module/card while a preset is active) restores/keeps their own
//              setup.
//
// Presets NEVER delete, rewrite or migrate training records, and training
// presets are deliberately independent of health integrations. They only write
// the preset-owned module switches (`running`, `fasting`, `recovery`),
// `hybridTraining` and the existing `ui` layout preference (`hidden` / `order`).
// `settings.modules.health`, Garmin/Health Connect credentials, permissions,
// provider history and background schedules are never changed by a preset. The
// previous Custom setup is kept so switching to a preset and back restores it
// exactly. Existing profiles with no stored preset keep every setting untouched
// and report Custom until they choose one.
// =============================================================================
import {
  applyModuleVisibility, hybridTrainingEnabled, moduleEnabled, MODULES,
} from './modules.js';
import { HOME_CARDS, PROGRESS_CARDS, normalizeUi } from './ui/customize.js';

const MODULE_IDS = Object.freeze(MODULES.map((module) => module.id));
/** Modules owned by the training presets. Health integrations are separate. */
const PRESET_MODULE_IDS = Object.freeze(MODULE_IDS.filter((id) => id !== 'health'));
const HOME_IDS = Object.freeze(HOME_CARDS.map((card) => card.id));
const PROGRESS_IDS = Object.freeze(PROGRESS_CARDS.map((card) => card.id));

/** @param {ReadonlyArray<string>} order @param {ReadonlyArray<string>} all */
function completeOrder(order, all) {
  const out = [];
  for (const id of order) if (all.includes(id) && !out.includes(id)) out.push(id);
  for (const id of all) if (!out.includes(id)) out.push(id);
  return out;
}

const DEFAULT_HOME_ORDER = completeOrder([], HOME_IDS);
const DEFAULT_PROGRESS_ORDER = completeOrder([], PROGRESS_IDS);

/**
 * @typedef {'strength'|'hybrid'|'running'|'custom'} ExperiencePresetId
 * @typedef {{ hidden: readonly string[], order: readonly string[] }} SurfaceLayout
 * @typedef {{
 *   modules: Record<'running'|'fasting'|'recovery', boolean>,
 *   hybridTraining: boolean,
 *   home: SurfaceLayout,
 *   progress: SurfaceLayout,
 * }} ExperienceLayout
 */

/** @type {ReadonlyArray<{ id: ExperiencePresetId, label: string, summary: string, description: string, points: ReadonlyArray<string> }>} */
export const EXPERIENCE_PRESET_OPTIONS = Object.freeze([
  Object.freeze({
    id: 'strength',
    label: 'Strength',
    summary: 'Lifting-first',
    description: 'A dedicated strength experience: lifts, progression and recovery stay first; running and optional extras are hidden while connected health stays exactly as you set it.',
    points: Object.freeze(['Strength and progression first', 'Running, hybrid balance and fasting hidden', 'Recovery and connected health kept as configured']),
  }),
  Object.freeze({
    id: 'hybrid',
    label: 'Hybrid',
    summary: 'Strength + endurance',
    description: 'The connected athlete experience: strength, running, training load and recovery together without optional extras. Health connections stay as configured.',
    points: Object.freeze(['Strength and endurance together', 'Hybrid balance and running analytics shown', 'Optional fasting hidden; health stays as set']),
  }),
  Object.freeze({
    id: 'running',
    label: 'Running',
    summary: 'Endurance-first',
    description: 'Endurance and recovery lead Home and Progress. Strength logging remains available whenever you lift, and health connections stay as configured.',
    points: Object.freeze(['Endurance and weekly overview first', 'Hybrid balance and strength summaries de-emphasised', 'Recovery, strength logging and health kept']),
  }),
  Object.freeze({
    id: 'custom',
    label: 'Custom',
    summary: 'Your own setup',
    description: 'Keep or restore your own combination of modules, Home cards and Progress sections.',
    points: Object.freeze(['Every module and card remains yours to choose', 'Restores your previous custom layout after exploring presets', 'Training records are never changed']),
  }),
]);

const VALID_IDS = new Set(EXPERIENCE_PRESET_OPTIONS.map((option) => option.id));

/** @param {unknown} value @returns {value is ExperiencePresetId} */
export function isExperiencePresetId(value) {
  return typeof value === 'string' && VALID_IDS.has(/** @type {ExperiencePresetId} */ (value));
}

/** @param {unknown} value */
export function normalizeExperiencePresetId(value) {
  return isExperiencePresetId(value) ? /** @type {ExperiencePresetId} */ (value) : null;
}

/** @param {ExperiencePresetId} id */
export function experiencePresetLabel(id) {
  return EXPERIENCE_PRESET_OPTIONS.find((option) => option.id === id)?.label || 'Custom';
}

/**
 * Blueprints written by a non-custom preset. `fasting` is deliberately off in
 * the preset configurations so optional fasting does not clutter a fresh setup;
 * the existing default experience (all modules on) is preserved untouched for
 * existing users and can be restored through Custom or the Modules page. Health
 * integrations are deliberately absent: presets never switch `health` on or
 * off, so explicit disablement and provider connections remain untouched.
 * @type {Readonly<Record<'strength'|'hybrid'|'running', ExperienceLayout>>}
 */
export const EXPERIENCE_BLUEPRINTS = Object.freeze({
  strength: Object.freeze({
    modules: Object.freeze({ running: false, fasting: false, recovery: true }),
    hybridTraining: false,
    home: Object.freeze({
      hidden: Object.freeze([]),
      order: Object.freeze(completeOrder([
        'weekStrip', 'recovery', 'strengthWeek', 'insight', 'recentActivity',
        'recentPRs', 'muscleMap', 'bodyweight', 'volumeGuide',
      ], HOME_IDS)),
    }),
    progress: Object.freeze({
      hidden: Object.freeze([]),
      order: Object.freeze(completeOrder([
        'pulse', 'readiness', 'exercises', 'muscles', 'body', 'reviews', 'balance', 'endurance', 'fasting',
      ], PROGRESS_IDS)),
    }),
  }),
  hybrid: Object.freeze({
    modules: Object.freeze({ running: true, fasting: false, recovery: true }),
    hybridTraining: true,
    home: Object.freeze({
      hidden: Object.freeze([]),
      order: Object.freeze(completeOrder([], HOME_IDS)),
    }),
    progress: Object.freeze({
      hidden: Object.freeze([]),
      order: Object.freeze(completeOrder([], PROGRESS_IDS)),
    }),
  }),
  running: Object.freeze({
    modules: Object.freeze({ running: true, fasting: false, recovery: true }),
    hybridTraining: true,
    home: Object.freeze({
      hidden: Object.freeze(['hybridBalance']),
      order: Object.freeze(completeOrder([
        'weekStrip', 'enduranceWeek', 'recovery', 'recentActivity', 'strengthWeek',
        'insight', 'bodyweight', 'recentPRs', 'muscleMap', 'volumeGuide', 'hybridBalance',
      ], HOME_IDS)),
    }),
    progress: Object.freeze({
      hidden: Object.freeze(['balance']),
      order: Object.freeze(completeOrder([
        'pulse', 'endurance', 'readiness', 'reviews', 'body', 'exercises', 'muscles', 'balance', 'fasting',
      ], PROGRESS_IDS)),
    }),
  }),
});

/**
 * Raw stored preset id, or null when the profile predates presets / never chose
 * one. Reading the own property matters: a registry default must not masquerade
 * as an explicit choice for an upgraded profile.
 * @param {any} settings
 * @returns {ExperiencePresetId|null}
 */
export function readStoredExperiencePreset(settings) {
  if (!settings || typeof settings !== 'object') return null;
  if (!Object.hasOwn(settings, 'experiencePreset')) return null;
  return normalizeExperiencePresetId(settings.experiencePreset);
}

/** @param {any} state @param {ExperiencePresetId} id */
export function matchesExperienceBlueprint(state, id) {
  if (id === 'custom') return false;
  const blueprint = EXPERIENCE_BLUEPRINTS[id];
  if (!blueprint) return false;
  const settings = state?.settings || {};
  for (const moduleId of PRESET_MODULE_IDS) {
    if (moduleEnabled(state, moduleId) !== blueprint.modules[moduleId]) return false;
  }
  if (hybridTrainingEnabled(state) !== blueprint.hybridTraining) return false;
  const ui = normalizeUi(settings.ui);
  for (const surface of ['home', 'progress']) {
    const actual = ui[surface];
    const expected = blueprint[surface];
    const hiddenA = [...actual.hidden].sort();
    const hiddenB = [...expected.hidden].sort();
    if (hiddenA.length !== hiddenB.length || hiddenA.some((value, index) => value !== hiddenB[index])) return false;
    const orderA = surface === 'home'
      ? completeOrder(actual.order, HOME_IDS)
      : completeOrder(actual.order, PROGRESS_IDS);
    const orderB = surface === 'home'
      ? completeOrder(expected.order, HOME_IDS)
      : completeOrder(expected.order, PROGRESS_IDS);
    if (orderA.some((value, index) => value !== orderB[index])) return false;
  }
  return true;
}

/** Best match for an unlabelled (pre-preset) profile, without mutating it. */
export function inferExperiencePreset(state) {
  for (const id of /** @type {ReadonlyArray<ExperiencePresetId>} */ (['strength', 'hybrid', 'running'])) {
    if (matchesExperienceBlueprint(state, id)) return id;
  }
  return 'custom';
}

/**
 * The athlete's active preset. An explicit stored choice wins; an upgraded
 * profile without one is described honestly as Custom unless its current setup
 * exactly matches a preset blueprint (read-only, never rewritten on upgrade).
 * @param {any} state
 * @returns {ExperiencePresetId}
 */
export function currentExperiencePreset(state) {
  const stored = readStoredExperiencePreset(state?.settings);
  if (stored) return stored;
  return inferExperiencePreset(state);
}

/** @param {any} state */
export function experiencePresetSummary(state) {
  const id = currentExperiencePreset(state);
  const label = experiencePresetLabel(id);
  const option = EXPERIENCE_PRESET_OPTIONS.find((entry) => entry.id === id);
  return `${label}${option?.summary ? ` · ${option.summary}` : ''}`;
}

/** Normalize one surface layout against the live catalogue. */
function normalizeLayout(raw, allIds) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const hidden = [...new Set((Array.isArray(source.hidden) ? source.hidden : [])
    .filter((id) => typeof id === 'string' && allIds.includes(id)))];
  const order = completeOrder(Array.isArray(source.order) ? source.order : [], allIds);
  return { hidden, order };
}

/** Snapshot the athlete's own current configuration. */
function snapshotCustom(settings) {
  const ui = normalizeUi(settings?.ui);
  /** @type {Record<string, boolean>} */
  const modules = {};
  for (const id of PRESET_MODULE_IDS) {
    modules[id] = typeof settings?.modules?.[id] === 'boolean' ? settings.modules[id] : true;
  }
  return {
    modules,
    hybridTraining: typeof settings?.hybridTraining === 'boolean' ? settings.hybridTraining : true,
    home: normalizeLayout(ui.home, HOME_IDS),
    progress: normalizeLayout(ui.progress, PROGRESS_IDS),
  };
}

/** Validate a stored Custom snapshot; null when absent or malformed. */
export function normalizeExperienceCustom(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!raw.modules || typeof raw.modules !== 'object' || Array.isArray(raw.modules)) return null;
  if (!raw.home || !raw.progress) return null;
  /** @type {Record<string, boolean>} */
  const modules = {};
  for (const id of PRESET_MODULE_IDS) {
    if (typeof raw.modules[id] !== 'boolean') return null;
    modules[id] = raw.modules[id];
  }
  return {
    modules,
    hybridTraining: raw.hybridTraining !== false,
    home: normalizeLayout(raw.home, HOME_IDS),
    progress: normalizeLayout(raw.progress, PROGRESS_IDS),
  };
}

/**
 * Apply a layout to existing settings.ui while preserving unrelated progress
 * preferences (story metric, saved range, an explicit legacy Home density).
 */
function writeLayout(settings, layout) {
  const base = normalizeUi(settings.ui);
  settings.ui = {
    ...base,
    home: {
      ...base.home,
      hidden: [...layout.home.hidden],
      order: [...layout.home.order],
    },
    progress: {
      ...base.progress,
      hidden: [...layout.progress.hidden],
      order: [...layout.progress.order],
    },
  };
  // Keep only the documented UI shape; normalizeUi carries optional fields.
  settings.ui = normalizeUi(settings.ui);
  if (layout.home && Object.hasOwn(layout.home, 'previewDensity') && layout.home.previewDensity) {
    settings.ui.home.previewDensity = layout.home.previewDensity;
  }
}

/** @param {any} state */
function ensureStateSettings(state) {
  if (!state || typeof state !== 'object') return null;
  if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) state.settings = {};
  return state.settings;
}

/**
 * Apply one preset to a state object. Mutates ONLY presentation preferences
 * (modules, hybridTraining, ui.layout, experiencePreset and the saved Custom
 * snapshot). Returns false for an unknown id.
 * @param {any} state
 * @param {ExperiencePresetId} id
 */
export function applyExperiencePreset(state, id) {
  if (!isExperiencePresetId(id)) return false;
  const settings = ensureStateSettings(state);
  if (!settings) return false;

  const stored = readStoredExperiencePreset(settings);
  const current = currentExperiencePreset(state);
  if (id === 'custom') {
    // Selecting the already-active Custom preset is idempotent: recent manual
    // changes are never replaced by an older snapshot.
    if (stored === 'custom') return true;
    if (stored == null) {
      // Unlabelled/upgraded profile: keep the current layout exactly as-is,
      // mark the explicit choice and remember it as its Custom setup.
      settings.experiencePreset = 'custom';
      settings.experienceCustom = snapshotCustom(settings);
      return true;
    }
    // Leaving a preset written by this feature. Restore the saved Custom
    // layout when one exists; never touch `settings.modules.health` (health
    // integrations are independent of training presets).
    const custom = normalizeExperienceCustom(settings.experienceCustom);
    if (custom) {
      settings.modules = {
        ...(settings.modules || {}),
        ...custom.modules,
      };
      settings.hybridTraining = custom.hybridTraining;
      writeLayout(settings, custom);
      settings.experienceCustom = custom;
    } else {
      settings.experienceCustom = snapshotCustom(settings);
    }
    settings.experiencePreset = 'custom';
    return true;
  }

  // Keep the athlete's own setup before the first preset is applied, and
  // refresh it whenever they are currently in Custom. Switching between two
  // presets never overwrites the saved Custom layout.
  if (current === 'custom' || !normalizeExperienceCustom(settings.experienceCustom)) {
    settings.experienceCustom = snapshotCustom(settings);
  }

  const blueprint = EXPERIENCE_BLUEPRINTS[id];
  settings.modules = { ...(settings.modules || {}), ...blueprint.modules };
  settings.hybridTraining = blueprint.hybridTraining;
  writeLayout(settings, blueprint);
  settings.experiencePreset = id;
  return true;
}

/**
 * Record that the athlete manually changed modules or layout. If a preset was
 * active, the configuration is now Custom; the Custom snapshot is refreshed to
 * the athlete's actual manual setup so a later switch can never restore a
 * stale layout over recent changes. Health preferences are never part of the
 * snapshot because presets do not own them.
 * @param {any} state
 */
export function markExperienceCustom(state) {
  const settings = ensureStateSettings(state);
  if (!settings) return false;
  const stored = readStoredExperiencePreset(settings);
  let becameCustom = false;
  if (stored && stored !== 'custom') {
    settings.experiencePreset = 'custom';
    becameCustom = true;
  } else if (!stored && inferExperiencePreset(state) === 'custom') {
    // An unlabelled upgraded profile that drifted from every blueprint is Custom
    // too; marking it explicitly keeps the choice stable after later edits.
    settings.experiencePreset = 'custom';
    becameCustom = true;
  }
  if (settings.experiencePreset === 'custom' || inferExperiencePreset(state) === 'custom') {
    settings.experienceCustom = snapshotCustom(settings);
  }
  return becameCustom;
}

/**
 * Onboarding focus → initial experience preset. Both interests map to Hybrid;
 * a single domain maps to that domain's dedicated preset. No extra onboarding
 * step is introduced.
 * @param {Iterable<string>} interests
 * @returns {'strength'|'hybrid'|'running'}
 */
export function experiencePresetForInterests(interests) {
  const chosen = new Set([...(interests || [])].filter((item) => item === 'strength' || item === 'running'));
  if (chosen.has('strength') && chosen.has('running')) return 'hybrid';
  if (chosen.has('running')) return 'running';
  return 'strength';
}

/**
 * Apply the preset matching onboarding interests and publish the module DOM
 * hooks for the current environment. Pure state mutation + optional root;
 * callers still own persistence.
 * @param {any} state
 * @param {Iterable<string>} interests
 * @param {HTMLElement|null} [root]
 */
export function applyOnboardingExperience(state, interests, root = null) {
  const id = experiencePresetForInterests(interests);
  const applied = applyExperiencePreset(state, id);
  if (applied) applyModuleVisibility(state, root || undefined);
  return applied ? id : null;
}
