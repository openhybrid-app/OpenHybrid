// @ts-check
// =============================================================================
// SETTINGS DIRECTORY (js/settings/categories.js)
//
// Settings 3.0 seven-category presentation. Pure metadata: no stored
// preference, store key or canonical leaf route changes here. Existing category
// routes are retained where practical; `connected-apps` is the one new route.
// Existing registry leaves (`SETTINGS_PAGES`, plus Profile) appear in exactly
// one category. Legacy leaf routes (`watches`, `ai-coach`) redirect to their
// canonical owners in the registry and are not listed as leaves.
// =============================================================================

/**
 * @typedef {{
 *   id: string,
 *   route: string,
 *   label: string,
 *   icon: string,
 *   tone: string,
 *   intro: string,
 *   leaves: ReadonlyArray<string>,
 * }} SettingsCategory
 */

/** @type {ReadonlyArray<SettingsCategory>} */
export const SETTINGS_CATEGORIES = Object.freeze([
  {
    id: 'athlete',
    route: 'athlete',
    label: 'Profile',
    icon: 'user',
    tone: 'teal',
    intro: 'Your local profile, body details and training goal.',
    leaves: Object.freeze(['profile']),
  },
  {
    id: 'training',
    route: 'training',
    label: 'Training',
    icon: 'dumbbell',
    tone: 'blue',
    intro: 'Workout logging, progression, timers, schedule, modules and the equipment you train with.',
    leaves: Object.freeze(['training.workout', 'training.progression', 'training.timers', 'training.schedule', 'once.modules', 'once.equipment']),
  },
  {
    id: 'connected-apps',
    route: 'connected-apps',
    label: 'Connected apps',
    icon: 'activity',
    tone: 'teal',
    intro: 'Garmin Connect, Health Connect, activity matching and diagnostics.',
    leaves: Object.freeze(['connections.integrations', 'connections.diagnostics']),
  },
  {
    id: 'notifications',
    route: 'notifications',
    label: 'Notifications',
    icon: 'bell',
    tone: 'orange',
    intro: 'Active workout updates, rest alerts and training reminders.',
    leaves: Object.freeze(['training.reminders']),
  },
  {
    id: 'personalisation',
    route: 'personalisation',
    label: 'Appearance',
    icon: 'sparkle',
    tone: 'purple',
    intro: 'Theme, accent colour, personalisation, seasonal themes, text size, units and Home layout.',
    leaves: Object.freeze(['appearance', 'once.look', 'once.units']),
  },
  {
    id: 'data-storage',
    route: 'data-storage',
    label: 'Data & privacy',
    icon: 'download',
    tone: 'green',
    intro: 'Backup, restore, export, storage and privacy for the data kept on this device.',
    leaves: Object.freeze(['data.backup']),
  },
  {
    id: 'app-support',
    route: 'app-support',
    label: 'About',
    icon: 'book',
    tone: 'slate',
    intro: 'Version, build, diagnostics, licences and acknowledgements.',
    leaves: Object.freeze(['about']),
  },
]);

/**
 * Leaf page/target id (`SETTINGS_PAGES[].id` or `profile`) → category id.
 * @type {Readonly<Record<string,string>>}
 */
export const SETTINGS_CATEGORY_BY_PAGE = Object.freeze(
  Object.fromEntries(SETTINGS_CATEGORIES.flatMap((category) =>
    category.leaves.map((leaf) => [leaf, category.id]))),
);

/**
 * Presentation metadata for every Settings leaf, including profile.
 * `keywords` power the local leaf search; optional `module` mirrors the
 * destination module gate so hidden entry points yield no search result.
 * @type {Readonly<Record<string, {icon:string, tone:string, keywords:ReadonlyArray<string>, module?:string}>>}
 */
export const SETTINGS_PAGE_META = Object.freeze({
  profile: {
    icon: 'user', tone: 'teal', module: '',
    keywords: ['profile', 'athlete', 'name', 'avatar', 'photo', 'identity', 'body', 'weight', 'height', 'birth', 'goals', 'training goal', 'experience', 'sex', 'measurements'],
  },
  'training.workout': {
    icon: 'dumbbell', tone: 'blue', module: '',
    keywords: ['workout', 'logging', 'defaults', 'previous values', 'progression', 'plate hints', 'warm up', 'warmup', 'keep awake', 'live pr', 'rest timer', 'exercise options', 'favourite exercises'],
  },
  'training.progression': {
    icon: 'chart', tone: 'green', module: '',
    keywords: ['progression', 'progress', 'increment', 'step', 'load', 'double', 'linear', 'rep first', 'autoregulated', 'rir', 'rpe', 'effort', 'recovery aware', 'strategy', 'goal', 'hypertrophy', 'endurance', 'strength', 'training max', 'training maxes', 'tm', 'percentage', 'deload', 'deload defaults', 'set plan'],
  },
  'training.timers': {
    icon: 'clock', tone: 'orange', module: '',
    keywords: ['timer', 'rest', 'rest timer', 'rest alert', 'sound', 'volume', 'background alerts', 'rest tiers', 'rest periods', 'presets'],
  },
  'training.schedule': {
    icon: 'calendar', tone: 'purple', module: '',
    keywords: ['plan', 'schedule', 'week', 'week start', 'auto advance', 'training days', 'session length', 'frequency', 'muscle priorities'],
  },
  'training.reminders': {
    icon: 'gauge', tone: 'pink', module: '',
    keywords: ['reminders', 'notifications', 'notify', 'alerts', 'weekly summary', 'streak', 'missed session', 'fasting nudges', 'reminder time', 'active workout', 'live update', 'lock screen', 'rest notification', 'sound', 'vibration'],
  },
  'once.units': {
    icon: 'scale', tone: 'teal', module: '',
    keywords: ['units', 'language', 'kg', 'lbs', 'pounds', 'km', 'miles', 'distance', 'measurement', 'cm', 'inches', 'pace', 'threshold pace', 'imperial', 'metric'],
  },
  'once.equipment': {
    icon: 'dumbbell', tone: 'green', module: '',
    keywords: ['equipment', 'gym', 'profiles', 'kit', 'plates', 'barbell', 'dumbbells', 'bands', 'machine stacks', 'rack'],
  },
  'appearance': {
    icon: 'sparkle', tone: 'purple', module: '',
    keywords: ['appearance', 'personalisation', 'theme', 'dark', 'light', 'amoled', 'black', 'system', 'accent', 'colour', 'color', 'custom colour', 'density', 'compact', 'home layout', 'customise home', 'dashboard presets', 'presets', 'quick actions', 'greeting', 'seasonal themes', 'christmas', 'halloween', 'new year', 'easter', 'birthday', 'app icon', 'launcher icon', 'adaptive icon', 'monochrome', 'seasonal automatic icon', 'backgrounds', 'background image', 'wallpaper'],
  },
  'appearance.home': {
    icon: 'sliders', tone: 'blue', module: '',
    keywords: ['customise home', 'readiness', 'performance metrics', 'optional sections', 'reorder', 'hide sections', 'home layout', 'dashboard presets', 'preset', 'save preset', 'duplicate', 'rename', 'delete', 'undo', 'card size', 'card density', 'greeting', 'quick actions', 'background per preset'],
  },
  'appearance.icons': {
    icon: 'grid', tone: 'teal', module: '',
    keywords: ['app icon', 'launcher icon', 'icons', 'christmas icon', 'halloween icon', 'new year icon', 'easter icon', 'birthday icon', 'monochrome', 'adaptive icon', 'seasonal automatic icon', 'auto icon'],
  },
  'appearance.seasons': {
    icon: 'sparkle', tone: 'purple', module: '',
    keywords: ['seasonal themes', 'christmas', 'halloween', 'new year', 'easter', 'birthday', 'festive', 'snowfall', 'seasonal accent'],
  },
  'appearance.backgrounds': {
    icon: 'image', tone: 'purple', module: '',
    keywords: ['background', 'backgrounds', 'background image', 'personal background', 'home background', 'photo', 'image', 'wallpaper', 'dim', 'blur', 'focus', 'zoom', 'background pack', 'backup backgrounds', 'missing image'],
  },
  'once.look': {
    icon: 'sparkle', tone: 'blue', module: '',
    keywords: ['look', 'home', 'appearance', 'theme', 'dark', 'night', 'light', 'studio', 'palette', 'contrast', 'motion', 'reduced motion', 'text size', 'font size', 'haptics', 'home layout', 'progress layout'],
  },
  'once.modules': {
    icon: 'sliders', tone: 'orange', module: '',
    keywords: ['modules', 'running', 'fasting', 'health', 'recovery', 'hybrid', 'feature modules', 'experience', 'preset', 'strength', 'hybrid', 'running', 'custom', 'personalisation', 'layout', 'home', 'progress'],
  },
  'connections.integrations': {
    icon: 'activity', tone: 'teal', module: 'health',
    keywords: ['integrations', 'connected apps', 'connected services', 'health connect', 'garmin', 'health', 'steps', 'sleep', 'hrv', 'heart rate', 'sync', 'fit', 'source priority', 'watch', 'watches', 'activity matching', 'permissions'],
  },
  'connections.diagnostics': {
    icon: 'info', tone: 'teal', module: 'health',
    keywords: ['diagnostics', 'health data', 'garmin', 'health connect', 'sync errors', 'fields', 'sources', 'export', 'permissions'],
  },
  'data.backup': {
    icon: 'download', tone: 'slate', module: '',
    keywords: ['data', 'privacy', 'backup', 'storage', 'export', 'import', 'restore', 'reset', 'delete', 'csv', 'json', 'transfer', 'portability', 'auto backup'],
  },
  about: {
    icon: 'book', tone: 'slate', module: '',
    keywords: ['about', 'app', 'support', 'version', 'build', 'updates', 'source', 'licence', 'licenses', 'privacy', 'diagnostics', 'acknowledgements', 'notices'],
  },
});

/** Per-setting control icons (shared by leaf controls and search results). */
export const SETTINGS_CONTROL_ICONS = Object.freeze({
  effortTrackingMode: 'sliders', workoutPresentation: 'sliders', experiencePreset: 'sparkle',
  rateWarmupEffort: 'activity', completeSetOnEffort: 'check',
  restTimerEnabled: 'clock', previousValuesScope: 'clipboard', progressionIncrement: 'chart',
  showPlateHints: 'scale', autoWarmupRamp: 'activity', keepAwake: 'clock', livePR: 'trophy',
  restAlertSound: 'activity', restAlertVolume: 'activity', autoAdvanceWeek: 'calendar',
  weekStartDay: 'calendar', weeklyFrequency: 'calendar', sessionMinutes: 'clock',
  notificationsEnabled: 'gauge', reminderTime: 'clock', notifWeeklySummary: 'chart',
  activeWorkoutNotification: 'activity', activeWorkoutSound: 'bell', activeWorkoutLockScreen: 'bell',
  notifStreak: 'flame', notifMissedWorkout: 'calendar', streakAlertTime: 'clock',
  notifFastingStage: 'flame', weightUnit: 'scale', distanceUnit: 'run', measurementUnit: 'scale',
  thresholdPaceSeconds: 'run', theme: 'sparkle', palette: 'sparkle', reducedMotion: 'activity',
  hybridTraining: 'activity', fastingDefault: 'flame', recoveryAwareProgression: 'activity',
});

/** Per-setting control tones (shared by leaf controls and search results). */
export const SETTINGS_CONTROL_TONES = Object.freeze({
  effortTrackingMode: 'blue', workoutPresentation: 'blue', experiencePreset: 'purple',
  rateWarmupEffort: 'orange', completeSetOnEffort: 'green',
  restTimerEnabled: 'blue', previousValuesScope: 'purple', progressionIncrement: 'green',
  showPlateHints: 'teal', autoWarmupRamp: 'orange', keepAwake: 'blue', livePR: 'pink',
  restAlertSound: 'orange', restAlertVolume: 'orange', autoAdvanceWeek: 'purple',
  weekStartDay: 'purple', weeklyFrequency: 'purple', sessionMinutes: 'purple',
  notificationsEnabled: 'pink', reminderTime: 'pink', notifWeeklySummary: 'pink',
  activeWorkoutNotification: 'blue', activeWorkoutSound: 'orange', activeWorkoutLockScreen: 'purple',
  notifStreak: 'orange', notifMissedWorkout: 'red', streakAlertTime: 'orange',
  notifFastingStage: 'orange', weightUnit: 'teal', distanceUnit: 'blue', measurementUnit: 'teal',
  thresholdPaceSeconds: 'blue', theme: 'blue', palette: 'purple', reducedMotion: 'green',
  hybridTraining: 'green', fastingDefault: 'orange', recoveryAwareProgression: 'green',
});

/** @param {string} id */
export function settingsCategoryById(id) {
  const wanted = String(id || '');
  return SETTINGS_CATEGORIES.find((category) => category.id === wanted || category.route === wanted) || null;
}

/** @param {string} route */
export function settingsCategoryForRoute(route) {
  const wanted = String(route || '');
  return SETTINGS_CATEGORIES.find((category) => category.route === wanted || category.id === wanted) || null;
}

/** @param {string} pageId */
export function settingsCategoryForPage(pageId) {
  const categoryId = SETTINGS_CATEGORY_BY_PAGE[String(pageId || '')];
  return categoryId ? settingsCategoryById(categoryId) : null;
}
