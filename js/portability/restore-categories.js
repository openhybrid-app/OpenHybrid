// @ts-check
// =============================================================================
// RESTORE SELECTED CATEGORIES (MERGE ONLY)
//
// A selected-category restore is additive: it projects the validated incoming
// state to coherent domains and merges them through the existing mergeStates
// contract. Replace always restores the whole backup. Domains that can carry
// references are kept together:
//   • Training history includes its routes/streams and activity metadata.
//   • Plans and exercise setup both include custom exercise names, because a
//     routine or a setup can reference a custom lift; the union cannot dangle.
//   • Atomic current state (active program/activation) is only adopted by the
//     existing fresh-device merge rules, never moved by a selection.
// =============================================================================

/** @type {ReadonlyArray<{ id: string, label: string, detail: string }>} */
export const RESTORE_MERGE_CATEGORIES = Object.freeze([
  { id: 'history', label: 'Training history & activities', detail: 'Logged workouts, runs, activity recordings, GPS routes and sensor streams' },
  { id: 'plans', label: 'Plans, routines & schedules', detail: 'Personal programs, routines, folders, schedule moves and custom exercises' },
  { id: 'setup', label: 'Exercise library & setup', detail: 'Custom exercises, favourites, equipment profiles, progression and set defaults' },
  { id: 'body', label: 'Body & recovery', detail: 'Weigh-ins, tape/body fat, wellness check-ins, fasting history, provider daily health summaries and photo metadata' },
  { id: 'preferences', label: 'Preferences & dashboard', detail: 'Units, appearance, modules, Profile, PR goals and Home/Progress layout' },
]);

const ALL_IDS = RESTORE_MERGE_CATEGORIES.map((category) => category.id);
const HISTORY_KEYS = [
  'weeks', 'activityTitles', 'activityTypeOverrides', 'activityRecordings', 'manualActivities', 'plannedActivityLinks',
  'streakData', 'goalData', 'hybridScore', 'overtrainingAck', '_overtrainingPushedDate', 'streakFreezes',
];
const PLAN_KEYS = ['customPrograms', 'routines', 'libraryFolders', 'programLibrary', 'weekSchedule', 'weekScheduleMeta', 'weekScheduleExtras', 'planRevisions', 'customExercises'];
const SETUP_SETTINGS_KEYS = [
  'exercisePrefs', 'favouriteExercises', 'equipmentProfiles', 'activeEquipmentProfileId', 'equipment',
  'equipmentTier', 'bandWeights', 'restOverrides', 'restPeriods', 'showPlateHints', 'autoWarmupRamp',
  'progressionIncrement', 'progressionStrategy', 'progressionGoal', 'recoveryAwareProgression',
  'previousValuesScope', 'livePR', 'effortTrackingMode', 'rateWarmupEffort', 'completeSetOnEffort',
];
const BODY_KEYS = ['bodyWeightLog', 'bodyMeasurements', 'wellnessLog', 'fastingSession', 'progressPhotos', 'garmin'];
const PREFERENCE_KEYS = ['settings', 'profileSections', 'dashboardTiles', 'prGoals', 'strengthGoals', 'thresholdPaceSeconds', 'deloadApplied', '_deloadDismissedWeek'];

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * Normalize a requested selection. Returns `null` for all categories (plain
 * full merge); returns a de-duplicated array in canonical order for a subset.
 * Unknown ids are ignored; an empty result is treated as no selection -> null
 * so callers can refuse before writing instead of silently merging nothing.
 * @param {unknown} selected
 * @returns {string[]|null}
 */
export function normalizeMergeCategories(selected) {
  if (!Array.isArray(selected)) return null;
  const wanted = new Set(selected.filter((id) => typeof id === 'string'));
  if (!wanted.size) return null;
  const ordered = ALL_IDS.filter((id) => wanted.has(id));
  return ordered.length === ALL_IDS.length ? null : ordered;
}

/** True when a category selection explicitly excludes training history/routes/streams. */
export function selectionIncludesHistory(selected) {
  const normalized = normalizeMergeCategories(selected);
  return normalized == null ? true : normalized.includes('history');
}

/**
 * Project a validated incoming state to coherent selected domains. Keys not
 * selected are omitted so the existing mergeStates rules leave local copies
 * untouched; mergeStates initialises every domain from current state.
 * @param {any} state
 * @param {string[]|null|undefined} selected
 */
export function projectStateForMergeCategories(state, selected) {
  const normalized = normalizeMergeCategories(selected);
  if (!normalized || !isRecord(state)) return state;
  const picked = new Set(normalized);
  /** @type {any} */
  const out = {
    schemaVersion: state.schemaVersion,
    currentWeek: state.currentWeek,
  };
  const copyKey = (key) => {
    if (Object.prototype.hasOwnProperty.call(state, key)) out[key] = state[key];
  };
  if (picked.has('history')) {
    for (const key of HISTORY_KEYS) copyKey(key);
  }
  if (picked.has('plans')) {
    for (const key of PLAN_KEYS) copyKey(key);
    // Personal training-max records are required by canonical percentage plans;
    // keep them with the plan domain so references never dangle after merge.
    copyKey('trainingMaxes');
  }
  if (picked.has('setup')) {
    copyKey('customExercises');
    copyKey('trainingMaxes');
  }
  if (picked.has('body')) {
    for (const key of BODY_KEYS) copyKey(key);
  }
  if (picked.has('preferences')) {
    for (const key of PREFERENCE_KEYS) {
      if (key === 'settings') continue;
      copyKey(key);
    }
  }
  // Only a plans merge may adopt the file's active program/activation identity;
  // a history-only or body/preferences merge must leave the current program and
  // current week completely untouched.
  if (picked.has('plans')) {
    copyKey('activeProgramId');
    copyKey('activeActivationId');
  }
  // Settings merge key-by-key through the existing mergeSettings rules.
  if (isRecord(state.settings)) {
    if (picked.has('preferences')) {
      out.settings = { ...state.settings };
    } else if (picked.has('setup')) {
      /** @type {Record<string, any>} */
      const subset = {};
      for (const key of SETUP_SETTINGS_KEYS) {
        if (Object.prototype.hasOwnProperty.call(state.settings, key)) subset[key] = state.settings[key];
      }
      out.settings = subset;
    }
  }
  return out;
}

/** Human-readable confirmation copy for a selected-category merge. */
export function describeSelectedCategories(selected) {
  const normalized = normalizeMergeCategories(selected);
  if (!normalized) return 'Every category in this backup will be merged.';
  const labels = RESTORE_MERGE_CATEGORIES
    .filter((category) => normalized.includes(category.id))
    .map((category) => category.label.toLowerCase());
  return `Merge only: ${labels.join(', ')}. Other local data is left untouched.`;
}
