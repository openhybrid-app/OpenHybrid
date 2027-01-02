// @ts-check
// =============================================================================
// SETTINGS REGISTRY (js/settings/registry.js)
//
// ONE descriptor per stored setting. The store, search index, summary text,
// reset and migrations all read this list; no setting may exist outside it.
//
// A descriptor is deliberately declarative: key/path, section/page, type,
// default, choices or bounds, validator, copy, search keywords, visibility /
// enablement rules and an optional summary formatter. The runtime values still
// live in `appState` (settings.* or a documented root path); the registry is
// metadata and validation, not a second store.
//
// `group` is kept for the pre-Phase-4 settings cards. `section`/`page` are the
// new 13-row IA (profile, training, once, connections, data, about, system).
// =============================================================================
import { plural, isUnsafeRecordKey } from '../util.js';
import { hybridTrainingEnabled, moduleEnabled } from '../modules.js';
import { DEFAULT_REST_TIERS } from '../workout/rest-duration.js';
import { fromCanonicalWeight, normalizeWeightUnit } from '../metrics/weight-unit.js';
import { formatPace } from '../analytics/utils.js';
import { PALETTES, normalizePalette } from '../theme.js';
import { SEX_VALUES, sexLabel } from '../profile/sex.js';
import { defaultShareStudioPrefs, isCanonicalShareStudioPrefs } from '../share/studio-prefs.js';
import { restPresetFor } from './rest-presets.js';
import { cardsFor, hasCustomHomeOrder, homePreviewDensity, normalizeUi } from '../ui/customize.js';
import { formatHeightInput } from './numeric.js';
import { currentExperiencePreset, experiencePresetLabel } from '../experience-presets.js';
import { defaultStudio3Prefs, normalizeStudio3Prefs, accentDefinition } from '../theme/tokens.studio3.js';
import { DEFAULT_MAP_PREFS, normalizeMapPrefs } from '../map/map-preferences.js';

/**
 * @typedef {'text'|'number'|'select'|'toggle'|'time'|'object'|'system'} SettingType
 * @typedef {'profile'|'training'|'once'|'connections'|'data'|'about'|'system'} SettingsSection
 * @typedef {{ ok: boolean, reason?: string }} EnabledState
 */

/**
 * @typedef {{
 *   key: string,
 *   path?: string,
 *   storage?: 'settings'|'root',
 *   label: string,
 *   type: SettingType,
 *   group: 'profile'|'training'|'units'|'notifications'|'appearance'|'health'|'data'|'about'|'system',
 *   section: SettingsSection,
 *   page: string,
 *   default: unknown,
 *   keywords: string[],
 *   anchor?: string,
 *   footer?: string,
 *   required?: boolean, // must hold a canonical value; cannot be cleared or reset to a default
 *   choices?: ReadonlyArray<string|number>,
 *   min?: number,
 *   max?: number,
 *   step?: number,
 *   canonicalWeight?: boolean, // stored in kilograms; the control shows the display unit
 *   summary?: (state: any) => string,
 *   visibleWhen?: (state: any) => boolean,
 *   enabledWhen?: (state: any) => EnabledState,
 *   deprecated?: boolean,
 * }} SettingsEntry
 */

const on = (state, key) => state?.settings?.[key] !== false;
const moduleOn = (state, id) => moduleEnabled(state, id);
const timeText = (value) => {
  const hour = Number(value?.hour);
  const minute = Number(value?.minute);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return '';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

/** @param {ReadonlyArray<SettingsEntry>} entries */
const freeze = (entries) => Object.freeze(entries.map((entry) => Object.freeze(entry)));

/** @type {ReadonlyArray<SettingsEntry>} */
export const SETTINGS_REGISTRY = freeze([
  // ── Profile ────────────────────────────────────────────────────────────────
  { key: 'name', label: 'Name', type: 'text', group: 'profile', section: 'profile', page: 'profile.identity', default: '', keywords: ['name', 'athlete'], summary: (s) => s?.settings?.name || 'Athlete' },
  { key: 'avatarDataUrl', label: 'Avatar', type: 'object', group: 'profile', section: 'profile', page: 'profile.identity', default: null, keywords: ['photo', 'picture', 'avatar'], summary: () => 'Local photo' },
  { key: 'fitnessGoal', label: 'Training goal', type: 'select', group: 'profile', section: 'profile', page: 'profile.training-goal', default: 'hybrid', choices: ['strength', 'hybrid', 'endurance'], keywords: ['strength', 'endurance', 'hybrid'], footer: 'Used for plan recommendations and the Hybrid Score.', summary: (s) => titleCase(s?.settings?.fitnessGoal || 'hybrid') },
  { key: 'fitnessLevel', label: 'Experience', type: 'select', group: 'profile', section: 'profile', page: 'profile.training-goal', default: 'intermediate', choices: ['beginner', 'intermediate', 'advanced'], keywords: ['beginner', 'advanced'], footer: 'Used for plan recommendations and load suggestions.', summary: (s) => titleCase(s?.settings?.fitnessLevel || 'intermediate') },
  { key: 'weightGoal', label: 'Body goal', type: 'select', group: 'profile', section: 'profile', page: 'profile.training-goal', default: 'maintain', choices: ['cut', 'maintain', 'bulk'], keywords: ['cut', 'bulk', 'lose', 'gain'], summary: (s) => titleCase(s?.settings?.weightGoal || 'maintain') },
  { key: 'defaultBodyWeight', label: 'Body weight', type: 'number', group: 'profile', section: 'profile', page: 'profile.body', default: null, min: 20, max: 500, step: 0.1, canonicalWeight: true, keywords: ['bodyweight', 'mass', 'weight'], summary: (s) => weightUnitText(s?.settings?.defaultBodyWeight, s?.settings?.weightUnit || 'kg') },
  { key: 'targetWeight', label: 'Target weight', type: 'number', group: 'health', section: 'profile', page: 'profile.body', default: null, min: 20, max: 500, step: 0.1, canonicalWeight: true, keywords: ['goal', 'bodyweight', 'target'], summary: (s) => weightUnitText(s?.settings?.targetWeight, s?.settings?.weightUnit || 'kg') },
  { key: 'rateGoal', label: 'Weight rate goal', type: 'number', group: 'health', section: 'profile', page: 'profile.body', default: null, min: -2, max: 2, step: 0.05, canonicalWeight: true, keywords: ['goal', 'rate', 'bodyweight'], summary: (s) => {
    const stored = Number(s?.settings?.rateGoal);
    if (s?.settings?.rateGoal == null || !Number.isFinite(stored)) return '';
    const display = fromCanonicalWeight(stored, s?.settings?.weightUnit || 'kg');
    if (display == null) return '';
    const rounded = Math.round(display * 10) / 10;
    return `${rounded > 0 ? '+' : ''}${rounded} ${normalizeWeightUnit(s?.settings?.weightUnit || 'kg') === 'lbs' ? 'lb' : 'kg'}/wk`;
  } },
  { key: 'heightCm', label: 'Height', type: 'number', group: 'profile', section: 'profile', page: 'profile.body', default: null, min: 50, max: 300, step: 0.1, keywords: ['height', 'body'], summary: (s) => s?.settings?.heightCm ? `${formatHeightInput(s.settings.heightCm, s.settings.measurementUnit === 'in' ? 'in' : 'cm')} ${s.settings.measurementUnit === 'in' ? 'in' : 'cm'}` : '' },
  { key: 'birthDate', label: 'Date of birth', type: 'text', group: 'profile', section: 'profile', page: 'profile.body', default: null, keywords: ['birth', 'dob', 'age'], footer: 'Optional. Stored only for future calculations; nothing currently derives from it.', summary: (s) => s?.settings?.birthDate || '' },
  { key: 'sex', label: 'Sex', type: 'select', group: 'profile', section: 'profile', page: 'profile.body', default: null, required: true, choices: SEX_VALUES, keywords: ['sex', 'gender'], footer: 'Required. Used to ensure physiological and fitness calculations use the appropriate parameters.', summary: (s) => sexLabel(s?.settings?.sex) },
  { key: 'trainingStartDate', label: 'Training start', type: 'text', group: 'profile', section: 'profile', page: 'profile.training-goal', default: null, keywords: ['start', 'member', 'training'], footer: 'Optional personal record. Active program dates drive plans and schedules.', summary: (s) => s?.settings?.trainingStartDate || '' },
  { key: 'prGoals', path: 'prGoals', storage: 'root', label: 'Lift targets', type: 'object', group: 'profile', section: 'profile', page: 'profile.training-goal', default: {}, keywords: ['pr', 'goal', 'target', 'lift'], summary: (s) => `${Object.keys(s?.prGoals || {}).length} targets` },
  { key: 'weeklyFrequency', label: 'Training days per week', type: 'select', group: 'profile', section: 'training', page: 'training.schedule', default: 'some', choices: ['low', 'some', 'high', 'daily'], keywords: ['frequency', 'schedule', 'days'], footer: 'Starter-plan preference from setup. It does not change your active program.', summary: (s) => ({ low: '1–2 days / week', some: '3–4 days / week', high: '5–6 days / week', daily: 'Daily' }[String(s?.settings?.weeklyFrequency || 'some')] || '3–4 days / week') },
  { key: 'sessionMinutes', label: 'Typical session length', type: 'number', group: 'profile', section: 'training', page: 'training.schedule', default: 45, min: 15, max: 240, step: 1, keywords: ['time', 'minutes', 'length'], footer: 'Starter-plan preference from setup. It does not change your active program.', summary: (s) => `${s?.settings?.sessionMinutes || 45} min` },
  { key: 'equipmentTier', label: 'Equipment access', type: 'select', group: 'profile', section: 'once', page: 'once.equipment', default: 'gym', choices: ['home', 'gym'], keywords: ['home', 'gym'], footer: 'Derived from the active equipment profile.', summary: (s) => titleCase(s?.settings?.equipmentTier || 'gym') },
  { key: 'onboardingComplete', label: 'Setup complete', type: 'system', group: 'system', section: 'system', page: 'system', default: false, keywords: ['setup', 'onboarding'], summary: (s) => s?.settings?.onboardingComplete ? 'Yes' : 'No' },

  // ── Training ──────────────────────────────────────────────────────────────
  { key: 'effortTrackingMode', label: 'Effort tracking', type: 'select', group: 'training', section: 'training', page: 'training.workout', default: 'rir', choices: ['off', 'rir', 'rpe'], keywords: ['effort', 'rir', 'rpe', 'effort scale', 'reps in reserve', 'logging'], footer: 'Show RIR or RPE in each working set row. Switching to Off keeps stored ratings.', summary: (s) => ({ off: 'Off', rir: 'RIR', rpe: 'RPE' }[String(s?.settings?.effortTrackingMode || 'rir')] || 'RIR') },
  { key: 'workoutPresentation', label: 'Workout view', type: 'select', group: 'training', section: 'training', page: 'training.workout', default: 'standard', choices: ['standard', 'focus', 'compact'], keywords: ['workout view', 'focus mode', 'compact mode', 'presentation', 'logging view', 'layout'], footer: 'Switch any time, including mid-workout. Your entries, sets, rest timer and history stay the same.', summary: (s) => ({ standard: 'Standard', focus: 'Focus', compact: 'Compact' }[String(s?.settings?.workoutPresentation || 'standard')] || 'Standard') },
  { key: 'rateWarmupEffort', label: 'Rate warm-up sets', type: 'toggle', group: 'training', section: 'training', page: 'training.workout', default: false, keywords: ['effort', 'warmup', 'warm-up', 'rir', 'rpe'], footer: 'Off hides the effort cell on warm-up rows and keeps any stored ratings.', summary: (s) => s?.settings?.rateWarmupEffort === true ? 'On' : 'Off' },
  // Retained for backup/store compatibility only. The legacy opt-in key is
  // never rendered in Settings 3.0; a stored value is still validated and
  // preserved through backups.
  { key: 'completeSetOnEffort', label: 'Complete set when rating effort', type: 'toggle', group: 'training', section: 'training', page: 'training.workout', default: true, deprecated: true, keywords: ['effort', 'complete', 'rating', 'rest', 'logging'], footer: 'Rating an incomplete working set completes it and starts rest once. Editing a rating never restarts rest.', summary: () => 'On' },
  { key: 'progressionIncrement', label: 'Progression step', type: 'number', group: 'training', section: 'training', page: 'training.progression', default: 2.5, min: 0.25, max: 20, step: 0.25, canonicalWeight: true, keywords: ['increment', 'load', 'progression'], footer: 'Used for barbell plates and equipment without an owned ladder. An exercise setup can set its own step or weight ladder.', summary: (s) => weightUnitText(s?.settings?.progressionIncrement, s?.settings?.weightUnit || 'kg') },
  { key: 'progressionStrategy', label: 'Default progression strategy', type: 'select', group: 'training', section: 'training', page: 'training.progression', default: 'double', choices: ['double', 'linear', 'rep-first', 'autoregulated'], keywords: ['progression', 'strategy', 'coach', 'double', 'linear', 'rir'], footer: 'Applies when neither the plan nor an exercise chooses a style. Auto lets recorded effort steer the step; plan and exercise choices override this default.', summary: (s) => ({ double: 'Double', linear: 'Linear', 'rep-first': 'Rep-first', autoregulated: 'Autoregulated' }[String(s?.settings?.progressionStrategy || 'double')] || 'Double') },
  { key: 'progressionGoal', label: 'Resistance training focus', type: 'select', group: 'training', section: 'training', page: 'training.progression', default: 'strength', choices: ['strength', 'hypertrophy', 'endurance'], keywords: ['progression', 'hypertrophy', 'endurance', 'strength', 'goal'], footer: 'Builds an extra rep buffer before adding load: Strength +0, Hypertrophy +1, Endurance +2. Autoregulated uses recorded effort when ratings are valid.', summary: (s) => ({ strength: 'Strength', hypertrophy: 'Hypertrophy', endurance: 'Endurance' }[String(s?.settings?.progressionGoal || 'strength')] || 'Strength') },
  { key: 'recoveryAwareProgression', label: 'Recovery-aware progression', type: 'toggle', group: 'training', section: 'training', page: 'training.progression', default: true, keywords: ['recovery', 'readiness', 'fatigue', 'progression', 'hold'], footer: 'On holds load increases when existing readiness or load signals suggest caution. Home readiness and risk warnings still appear when Off.', summary: (s) => s?.settings?.recoveryAwareProgression === false ? 'Off' : 'On' },
  { key: 'autoAdvanceWeek', label: 'Auto-advance week', type: 'toggle', group: 'training', section: 'training', page: 'training.schedule', default: true, keywords: ['program week', 'advance', 'schedule'], summary: (s) => on(s, 'autoAdvanceWeek') ? 'On' : 'Off' },
  { key: 'previousValuesScope', label: 'Previous values', type: 'select', group: 'training', section: 'training', page: 'training.workout', default: 'all', choices: ['all', 'program'], keywords: ['history', 'last time', 'previous'], summary: (s) => s?.settings?.previousValuesScope === 'program' ? 'This program' : 'Any workout' },
  { key: 'showPlateHints', label: 'Plate hints', type: 'toggle', group: 'training', section: 'training', page: 'training.workout', default: false, keywords: ['plates', 'bar', 'hints', 'input'], summary: (s) => on(s, 'showPlateHints') ? 'On' : 'Off' },
  { key: 'autoWarmupRamp', label: 'Warm-up ramp', type: 'toggle', group: 'training', section: 'training', page: 'training.workout', default: false, keywords: ['warmup', 'ramp'], summary: (s) => on(s, 'autoWarmupRamp') ? 'On' : 'Off' },
  { key: 'restPeriods', label: 'Rest tiers', type: 'object', group: 'training', section: 'training', page: 'training.timers', default: DEFAULT_REST_TIERS, keywords: ['rest', 'timer', 'tiers', 'rest periods', 'preset'], summary: (s) => {
    const tiers = s?.settings?.restPeriods || DEFAULT_REST_TIERS;
    const preset = restPresetFor(tiers);
    if (preset) return `${{ hypertrophy: 'Standard', strength: 'Strength', efficient: 'Efficient' }[preset] || titleCase(preset)} preset`;
    const compound = Number(tiers?.compound) || 0;
    return `Custom · ${Math.floor(compound / 60)}:${String(compound % 60).padStart(2, '0')} compound`;
  } },
  { key: 'restOverrides', label: 'Remembered rests', type: 'object', group: 'training', section: 'training', page: 'training.workout', default: {}, keywords: ['rest', 'exercise', 'override'], summary: (s) => `${Object.keys(s?.settings?.restOverrides || {}).length} ${plural(Object.keys(s?.settings?.restOverrides || {}).length, 'lift')}` },
  { key: 'restTimerEnabled', anchor: 'rest-timer', label: 'Rest timer', type: 'toggle', group: 'training', section: 'training', page: 'training.workout', default: true, keywords: ['rest', 'timer'], summary: (s) => on(s, 'restTimerEnabled') ? 'On' : 'Off' },
  { key: 'suppressFinalSetRest', label: 'Skip rest after final set', type: 'toggle', group: 'training', section: 'training', page: 'training.workout', default: true, keywords: ['rest', 'timer', 'final set', 'last set', 'auto rest'], enabledWhen: (s) => ({ ok: on(s, 'restTimerEnabled'), reason: 'Turn the rest timer on first.' }), footer: 'On stops the timer starting after the session’s last remaining working set. Warm-up and drop rows keep their existing rules.', summary: (s) => on(s, 'suppressFinalSetRest') ? 'On' : 'Off' },
  { key: 'restAlertSound', label: 'Rest alert sound', type: 'toggle', group: 'appearance', section: 'training', page: 'training.timers', default: true, keywords: ['sound', 'rest', 'alert'], enabledWhen: (s) => ({ ok: on(s, 'restTimerEnabled'), reason: 'Turn the rest timer on first.' }), summary: (s) => on(s, 'restAlertSound') ? 'On' : 'Off' },
  { key: 'restAlertVolume', label: 'Rest alert volume', type: 'number', group: 'appearance', section: 'training', page: 'training.timers', default: 0.4, min: 0, max: 1, step: 0.05, keywords: ['sound', 'volume', 'rest'], enabledWhen: (s) => ({ ok: on(s, 'restTimerEnabled') && on(s, 'restAlertSound'), reason: 'Turn the rest timer and sound on first.' }), summary: (s) => `${Math.round((s?.settings?.restAlertVolume == null ? 0.4 : Number(s.settings.restAlertVolume)) * 100)}%` },
  { key: 'exercisePrefs', label: 'Exercise preferences', type: 'object', group: 'training', section: 'training', page: 'training.workout', default: {}, keywords: ['notes', 'rest', 'shape', 'load', 'exercise'], summary: (s) => `${Object.keys(s?.settings?.exercisePrefs || {}).length} ${plural(Object.keys(s?.settings?.exercisePrefs || {}).length, 'lift')}` },
  { key: 'schedulePreferences', label: 'Schedule preferences', type: 'object', group: 'training', section: 'training', page: 'training.schedule', default: { scheduleType: 'fixed', preferredDays: [], unavailableDays: [], recoveryDays: [], rotatingOffset: 0, fixedCommitments: [] }, keywords: ['schedule', 'gym', 'availability', 'missed', 'fixed', 'rotating'], summary: (s) => `${({ fixed: 'Fixed weekly', flexible: 'Flexible', rotating: 'Rotating', hybrid: 'Hybrid' }[String(s?.settings?.schedulePreferences?.scheduleType || 'fixed')] || 'Fixed weekly')} schedule` },
  { key: 'substitutions', label: 'Substitution preferences', type: 'object', group: 'training', section: 'training', page: 'training.workout', default: { preferred: {}, excluded: {}, history: {} }, keywords: ['substitute', 'swap', 'alternative', 'exclude', 'preferred'], summary: (s) => `${Object.keys(s?.settings?.substitutions?.preferred || {}).length} preferred ${plural(Object.keys(s?.settings?.substitutions?.preferred || {}).length, 'alternative')}` },
  { key: 'favouriteExercises', label: 'Favourite exercises', type: 'object', group: 'training', section: 'training', page: 'training.workout', default: {}, keywords: ['favourites', 'star', 'quick pick', 'exercise'], summary: (s) => `${Object.keys(s?.settings?.favouriteExercises || {}).length} ${plural(Object.keys(s?.settings?.favouriteExercises || {}).length, 'lift')}` },
  { key: 'musclePriorities', label: 'Muscle priorities', type: 'object', group: 'training', section: 'training', page: 'training.schedule', default: {}, keywords: ['volume', 'focus', 'muscle'], summary: (s) => `${Object.keys(s?.settings?.musclePriorities || {}).length} ${plural(Object.keys(s?.settings?.musclePriorities || {}).length, 'muscle')}` },
  { key: 'keepAwake', label: 'Keep screen awake', type: 'toggle', group: 'appearance', section: 'training', page: 'training.workout', default: true, keywords: ['screen', 'display', 'awake'], summary: (s) => on(s, 'keepAwake') ? 'On' : 'Off' },
  { key: 'livePR', label: 'Live PR alerts', type: 'toggle', group: 'appearance', section: 'training', page: 'training.workout', default: true, keywords: ['pr', 'record', 'banner', 'alert', 'haptics'], summary: (s) => on(s, 'livePR') ? 'On' : 'Off' },

  // ── Units and formats ─────────────────────────────────────────────────────
  { key: 'weightUnit', label: 'Weight unit', type: 'select', group: 'units', section: 'once', page: 'once.units', default: 'kg', choices: ['kg', 'lbs'], keywords: ['kg', 'lbs', 'pounds', 'unit'], summary: (s) => s?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg' },
  { key: 'distanceUnit', label: 'Distance unit', type: 'select', group: 'units', section: 'once', page: 'once.units', default: 'km', choices: ['km', 'mi'], keywords: ['km', 'miles', 'unit'], summary: (s) => s?.settings?.distanceUnit === 'mi' ? 'mi' : 'km' },
  { key: 'measurementUnit', label: 'Measurement unit', type: 'select', group: 'units', section: 'once', page: 'once.units', default: 'cm', choices: ['cm', 'in'], keywords: ['cm', 'inches', 'tape', 'unit'], summary: (s) => s?.settings?.measurementUnit === 'in' ? 'in' : 'cm' },
  { key: 'weekStartDay', label: 'Week starts on', type: 'select', group: 'units', section: 'training', page: 'training.schedule', default: 'mon', choices: ['mon', 'sun'], keywords: ['monday', 'sunday', 'week'], summary: (s) => s?.settings?.weekStartDay === 'sun' ? 'Sunday' : 'Monday' },
  { key: 'thresholdPaceSeconds', path: 'thresholdPaceSeconds', storage: 'root', label: 'Threshold pace', type: 'number', group: 'units', section: 'once', page: 'once.units', default: null, min: 60, max: 3600, keywords: ['pace', 'threshold', 'running'], visibleWhen: (s) => moduleOn(s, 'running'), summary: (s) => paceText(s?.thresholdPaceSeconds, s?.settings?.distanceUnit || 'km') },

  // ── Equipment ─────────────────────────────────────────────────────────────
  { key: 'equipment', label: 'Equipment', type: 'object', group: 'training', section: 'once', page: 'once.equipment', default: { barbell: true, rack: true, dumbbells: true, bench: true, cables: true, pullupBar: true, bands: false, kettlebells: false, ezBar: false, treadmill: false, machine: false, smith: false, suspension: false, abWheel: false, sled: false, sandbag: false, erg: false }, keywords: ['barbell', 'dumbbell', 'cable', 'rack', 'equipment'], summary: (s) => `${Object.values(s?.settings?.equipment || {}).filter(Boolean).length} available` },
  { key: 'bandWeights', label: 'Band weights', type: 'object', group: 'training', section: 'once', page: 'once.equipment', default: { L: 10, M: 20, H: 30 }, keywords: ['band', 'resistance', 'weight'], summary: (s) => bandSummary(s?.settings?.bandWeights, s?.settings?.weightUnit || 'kg') },
  { key: 'equipmentProfiles', label: 'Equipment profiles', type: 'object', group: 'training', section: 'once', page: 'once.equipment', default: [], keywords: ['gym', 'home', 'plates', 'profiles'], summary: (s) => `${(s?.settings?.equipmentProfiles || []).length} profiles` },
  { key: 'activeEquipmentProfileId', label: 'Active equipment profile', type: 'object', group: 'training', section: 'once', page: 'once.equipment', default: null, keywords: ['active', 'gym', 'profile'], summary: (s) => activeProfileName(s) },

  // ── Reminders ─────────────────────────────────────────────────────────────
  { key: 'reminderTime', label: 'Reminder time', type: 'time', group: 'notifications', section: 'training', page: 'training.reminders', default: { hour: 7, minute: 30 }, keywords: ['notification', 'reminder', 'time'], enabledWhen: (s) => ({ ok: on(s, 'notificationsEnabled'), reason: 'Turn workout reminders on first.' }), summary: (s) => timeText(s?.settings?.reminderTime) },
  { key: 'notificationsEnabled', label: 'Workout reminders', type: 'toggle', group: 'notifications', section: 'training', page: 'training.reminders', default: false, keywords: ['notification', 'reminder', 'alarm'], summary: (s) => on(s, 'notificationsEnabled') ? 'On' : 'Off' },
  { key: 'notifWeeklySummary', label: 'Weekly summary', type: 'toggle', group: 'notifications', section: 'training', page: 'training.reminders', default: false, keywords: ['notification', 'week', 'summary'], enabledWhen: (s) => ({ ok: on(s, 'notificationsEnabled'), reason: 'Turn workout reminders on first.' }), summary: (s) => on(s, 'notifWeeklySummary') ? 'On' : 'Off' },
  { key: 'notifStreak', label: 'Streak alert', type: 'toggle', group: 'notifications', section: 'training', page: 'training.reminders', default: false, keywords: ['notification', 'streak'], enabledWhen: (s) => ({ ok: on(s, 'notificationsEnabled'), reason: 'Turn workout reminders on first.' }), summary: (s) => on(s, 'notifStreak') ? 'On' : 'Off' },
  { key: 'streakAlertTime', label: 'Streak alert time', type: 'time', group: 'notifications', section: 'training', page: 'training.reminders', default: { hour: 20, minute: 0 }, keywords: ['notification', 'time', 'streak'], enabledWhen: (s) => ({ ok: on(s, 'notificationsEnabled') && on(s, 'notifStreak'), reason: 'Turn streak alerts on first.' }), summary: (s) => timeText(s?.settings?.streakAlertTime) },
  { key: 'notifMissedWorkout', label: 'Missed session alert', type: 'toggle', group: 'notifications', section: 'training', page: 'training.reminders', default: false, keywords: ['notification', 'missed', 'session'], enabledWhen: (s) => ({ ok: on(s, 'notificationsEnabled'), reason: 'Turn workout reminders on first.' }), summary: (s) => on(s, 'notifMissedWorkout') ? 'On' : 'Off' },
  { key: 'notifFastingStage', label: 'Fasting stage nudges', type: 'toggle', group: 'notifications', section: 'training', page: 'training.reminders', default: true, keywords: ['fasting', 'notification', 'stage'], visibleWhen: (s) => moduleOn(s, 'fasting'), enabledWhen: (s) => ({ ok: on(s, 'notificationsEnabled'), reason: 'Turn workout reminders on first.' }), summary: (s) => on(s, 'notifFastingStage') ? 'On' : 'Off' },
  { key: 'activeWorkoutNotification', label: 'Active workout notification', type: 'toggle', group: 'notifications', section: 'training', page: 'training.reminders', default: true, keywords: ['notification', 'ongoing', 'workout', 'timer', 'rest', 'lock screen', 'live update', 'android'], footer: 'Android shows an ongoing workout and rest countdown with Add 30 seconds, Skip rest and Return to workout. The in-app timer remains available when notifications are denied.', summary: (s) => on(s, 'activeWorkoutNotification') ? 'On' : 'Off' },
  { key: 'activeWorkoutSound', label: 'Active workout alert sound', type: 'toggle', group: 'notifications', section: 'training', page: 'training.reminders', default: true, keywords: ['notification', 'sound', 'workout', 'rest', 'vibration'], enabledWhen: (s) => ({ ok: on(s, 'activeWorkoutNotification'), reason: 'Turn the active workout notification on first.' }), summary: (s) => on(s, 'activeWorkoutSound') ? 'On' : 'Off' },
  { key: 'activeWorkoutLockScreen', label: 'Lock-screen detail', type: 'select', group: 'notifications', section: 'training', page: 'training.reminders', default: 'summary', choices: ['full', 'summary', 'hidden'], keywords: ['privacy', 'lock screen', 'notification', 'workout', 'detail'], enabledWhen: (s) => ({ ok: on(s, 'activeWorkoutNotification'), reason: 'Turn the active workout notification on first.' }), summary: (s) => ({ full: 'Full details', summary: 'Summary', hidden: 'Hidden' }[String(s?.settings?.activeWorkoutLockScreen || 'summary')] || 'Summary') },

  // ── Modules / fasting / appearance / data model ───────────────────────────
  { key: 'fastingDefault', label: 'Default fast length', type: 'number', group: 'health', section: 'once', page: 'once.modules', default: 16, min: 1, max: 72, step: 1, keywords: ['fasting', 'hours', 'protocol'], visibleWhen: (s) => moduleOn(s, 'fasting'), footer: 'Used when you start a fast without choosing a different length.', summary: (s) => `${s?.settings?.fastingDefault || 16} h` },
  { key: 'theme', label: 'Theme', type: 'select', group: 'appearance', section: 'once', page: 'once.look', default: 'dark', choices: ['dark', 'light', 'system'], keywords: ['light', 'dark', 'system', 'theme'], summary: (s) => titleCase(s?.settings?.theme || 'dark') },
  { key: 'palette', label: 'Palette', type: 'select', group: 'appearance', section: 'once', page: 'once.look', default: 'midnight', choices: PALETTES.map(p => p.id), keywords: ['colour', 'color', 'palette', 'accent'], summary: (s) => PALETTES.find(p => p.id === normalizePalette(s?.settings?.palette))?.label || 'Studio dark' },
  { key: 'reducedMotion', label: 'Motion', type: 'select', group: 'appearance', section: 'once', page: 'once.look', default: 'system', choices: ['system', 'reduce', 'full'], keywords: ['reduced motion', 'animation', 'accessibility'], summary: (s) => titleCase(s?.settings?.reducedMotion || 'system') },
  { key: 'textSize', label: 'Text size', type: 'select', group: 'appearance', section: 'once', page: 'once.look', default: 'default', choices: ['default', 'large', 'xlarge'], keywords: ['text', 'font', 'size', 'larger', 'accessibility'], summary: (s) => { const v = s?.settings?.textSize; return v === 'large' ? 'Large' : v === 'xlarge' ? 'Extra large' : 'Default'; } },
  { key: 'haptics', label: 'Haptics', type: 'toggle', group: 'appearance', section: 'once', page: 'once.look', default: true, keywords: ['vibration', 'haptic', 'buzz', 'feedback'], summary: (s) => s?.settings?.haptics === false ? 'Off' : 'On' },
  { key: 'shareStudio', label: 'Share Studio preferences', type: 'object', group: 'appearance', section: 'once', page: 'once.look', default: defaultShareStudioPrefs(), keywords: ['share', 'image', 'template', 'preset'], summary: () => 'Workout images' },
  { key: 'ui', label: 'Home and Progress layout', type: 'object', group: 'appearance', section: 'once', page: 'once.look', default: {}, keywords: ['customize', 'hidden', 'order', 'home layout', 'progress layout', 'layout', 'dashboard presets', 'preset', 'quick actions', 'greeting', 'card size', 'card density', 'background per preset'], summary: (s) => {
    const ui = normalizeUi(s?.settings?.ui);
    const hiddenHome = ui.home.hidden.length;
    const hiddenProgress = ui.progress.hidden.length;
    const compact = homePreviewDensity(s?.settings) === 'compact';
    const progressDefaults = cardsFor('progress').map((card) => card.id);
    const customProgressOrder = ui.progress.order.length !== progressDefaults.length
      || ui.progress.order.some((id, index) => id !== progressDefaults[index]);
    const extraLayout = !!ui.home.cardSize || typeof ui.home.showGreeting === 'boolean' || !!ui.home.quickActions || !!ui.home.activePresetId || (Array.isArray(ui.home.presets?.items) && ui.home.presets.items.length > 0);
    const customised = hasCustomHomeOrder(s?.settings) || hiddenHome > 0 || hiddenProgress > 0 || compact
      || customProgressOrder || extraLayout;
    if (!customised) return 'Default layout';
    const bits = ['Customized'];
    if (hiddenHome) bits.push(`${hiddenHome} Home hidden`);
    if (compact) bits.push('Compact Home');
    if (ui.home.cardSize) bits.push(`${ui.home.cardSize === 'compact' ? 'Compact' : ui.home.cardSize === 'spacious' ? 'Spacious' : 'Standard'} cards`);
    if (ui.home.activePresetId) bits.push('preset applied');
    if (Array.isArray(ui.home.presets?.items) && ui.home.presets.items.length) bits.push(`${ui.home.presets.items.length} saved ${ui.home.presets.items.length === 1 ? 'preset' : 'presets'}`);
    if (hiddenProgress) bits.push(`${hiddenProgress} Progress hidden`);
    return bits.join(' · ');
  } },
  { key: 'hybridTraining', label: 'Hybrid presentation', type: 'toggle', group: 'training', section: 'once', page: 'once.modules', default: true, keywords: ['running', 'strength', 'balance', 'hybrid'], summary: (s) => hybridTrainingEnabled(s) ? 'On' : 'Off' },
  { key: 'experiencePreset', label: 'Experience preset', type: 'select', group: 'training', section: 'once', page: 'once.modules', default: 'custom', choices: ['strength', 'hybrid', 'running', 'custom'], keywords: ['experience', 'preset', 'strength', 'hybrid', 'running', 'custom', 'personalisation', 'layout'], footer: 'Presets change only training layout. Health/Garmin connections, records and history are never changed.', summary: (s) => experiencePresetLabel(currentExperiencePreset(s)) },
  { key: 'experienceCustom', label: 'Saved Custom setup', type: 'system', group: 'system', section: 'system', page: 'system', default: {}, keywords: ['experience', 'custom', 'saved layout'], summary: () => 'Saved custom layout' },
  { key: 'modules', label: 'Feature modules', type: 'object', group: 'training', section: 'once', page: 'once.modules', default: {}, keywords: ['running', 'fasting', 'health', 'recovery', 'modules'], summary: (s) => `${['running', 'fasting', 'health', 'recovery'].filter((id) => moduleOn(s, id)).length} of 4 on` },
  { key: 'modules.running', path: 'settings.modules.running', label: 'Running & GPS', type: 'toggle', group: 'training', section: 'once', page: 'once.modules', default: true, keywords: ['running', 'gps', 'module'], summary: (s) => moduleOn(s, 'running') ? 'On' : 'Off' },
  { key: 'modules.fasting', path: 'settings.modules.fasting', label: 'Fasting', type: 'toggle', group: 'training', section: 'once', page: 'once.modules', default: true, keywords: ['fasting', 'module'], summary: (s) => moduleOn(s, 'fasting') ? 'On' : 'Off' },
  { key: 'modules.health', path: 'settings.modules.health', label: 'Health Connect', type: 'toggle', group: 'training', section: 'once', page: 'once.modules', default: true, keywords: ['health', 'connect', 'module'], summary: (s) => moduleOn(s, 'health') ? 'On' : 'Off' },
  { key: 'modules.recovery', path: 'settings.modules.recovery', label: 'Recovery & Load', type: 'toggle', group: 'training', section: 'once', page: 'once.modules', default: true, keywords: ['recovery', 'load', 'module'], summary: (s) => moduleOn(s, 'recovery') ? 'On' : 'Off' },

  // ── Root settings-like values ─────────────────────────────────────────────
  { key: 'healthConnect.connected', path: 'healthConnect.connected', storage: 'root', label: 'Health Connect', type: 'toggle', group: 'health', section: 'connections', page: 'connections.health-connect', default: false, keywords: ['health connect', 'android', 'integration'], summary: (s) => s?.healthConnect?.connected ? 'Connected' : 'Not connected' },
  { key: 'healthConnect.lastSync', path: 'healthConnect.lastSync', storage: 'root', label: 'Health Connect last sync', type: 'system', group: 'health', section: 'connections', page: 'connections.health-connect', default: null, keywords: ['health connect', 'sync'], summary: (s) => s?.healthConnect?.lastSync ? 'Synced' : 'Never' },
  { key: 'healthConnect.stepGoal', path: 'healthConnect.stepGoal', storage: 'root', label: 'Daily step goal', type: 'number', group: 'health', section: 'connections', page: 'connections.health-connect', default: 10000, min: 1000, max: 50000, step: 500, keywords: ['steps', 'goal', 'health'], visibleWhen: (s) => moduleOn(s, 'health'), summary: (s) => `${Number(s?.healthConnect?.stepGoal || 10000).toLocaleString('en-AU')} steps` },
  { key: 'healthSourcePriority', label: 'Preferred health source', type: 'select', group: 'health', section: 'connections', page: 'connections.diagnostics', default: 'garmin', choices: ['garmin', 'health-connect'], keywords: ['source', 'priority', 'garmin', 'health connect', 'conflict'], summary: (s) => s?.settings?.healthSourcePriority === 'health-connect' ? 'Health Connect first' : 'Garmin Connect first' },
  { key: 'healthConnect.syncFields', path: 'healthConnect.syncFields', storage: 'root', label: 'Health Connect data types', type: 'object', group: 'health', section: 'connections', page: 'connections.health-connect', default: { steps: true, restingHR: true, hrv: true, sleep: true }, keywords: ['health connect', 'steps', 'hrv', 'sleep'], visibleWhen: (s) => moduleOn(s, 'health'), summary: (s) => `${Object.values(s?.healthConnect?.syncFields || {}).filter(Boolean).length} types` },

  { key: 'map', label: 'Map display', type: 'object', group: 'data', section: 'data', page: 'data.backup', anchor: 'map', default: { ...DEFAULT_MAP_PREFS }, keywords: ['map', 'maps', 'route', 'gps', 'tiles', 'openstreetmap', 'offline', 'privacy', 'consent', 'interactive'], summary: (s) => {
    const prefs = normalizeMapPrefs(s?.settings?.map);
    if (prefs.mode === 'hidden') return 'Hidden';
    if (prefs.mode === 'interactive') return prefs.tileConsent ? 'Interactive map tiles on' : 'Interactive (tiles off)';
    return 'Route only (offline)';
  } },
  { key: 'studio3', label: 'Appearance & Personalisation', type: 'object', group: 'appearance', section: 'once', page: 'appearance', default: defaultStudio3Prefs(), anchor: 'studio3', keywords: ['appearance', 'theme', 'dark', 'light', 'amoled', 'accent', 'colour', 'color', 'custom', 'home layout', 'seasonal', 'christmas', 'halloween', 'new year', 'easter', 'birthday', 'icon', 'launcher', 'adaptive icon', 'monochrome', 'seasonal automatic icon', 'density', 'compact', 'comfortable', 'background', 'backgrounds', 'image', 'photo', 'wallpaper', 'personal background'], summary: (s) => { const p = normalizeStudio3Prefs(s?.settings?.studio3 || defaultStudio3Prefs()); return `${accentDefinition(p.appearance.accent === 'custom' ? 'teal' : p.appearance.accent).name} · ${p.appearance.mode === 'black' ? 'AMOLED' : titleCase(p.appearance.mode)}${p.appearance.density === 'compact' ? ' · Compact' : ''}${p.season.mode === 'off' ? '' : ' · ' + titleCase(p.season.mode === 'auto' ? 'Automatic season' : p.season.theme)}${p.season.iconAuto ? ' · seasonal icon auto' : ''}${p.backgrounds.activeId ? ' · personal background' : ''}`; } },

  // ── Retired / legacy stores (registered so nothing hides) ────────────────
  { key: 'recoveryFeel', label: 'Recovery feel (retired)', type: 'select', group: 'system', section: 'system', page: 'system', default: null, keywords: ['recovery', 'retired'], deprecated: true, summary: () => 'Retired' },
  { key: 'profileSections', path: 'profileSections', storage: 'root', label: 'Profile sections (legacy)', type: 'object', group: 'system', section: 'system', page: 'system', default: { order: null, hidden: [] }, keywords: ['profile', 'layout', 'legacy'], deprecated: true, summary: () => 'Legacy' },
  { key: 'dashboardTiles', path: 'dashboardTiles', storage: 'root', label: 'Dashboard tiles (legacy)', type: 'object', group: 'system', section: 'system', page: 'system', default: { order: null, hidden: null }, keywords: ['dashboard', 'layout', 'legacy'], deprecated: true, summary: () => 'Legacy' },
]);

const BY_KEY = new Map(SETTINGS_REGISTRY.map((entry) => [entry.key, entry]));

/** Old card ids that map to a new key/section. @type {Readonly<Record<string, string>>} */
export const SETTINGS_KEY_ALIASES = Object.freeze({
  goal: 'fitnessGoal',
  level: 'fitnessLevel',
  unit: 'weightUnit',
  distance: 'distanceUnit',
  measurement: 'measurementUnit',
});

/** Keys that exist in older backups but must never be offered again. */
export const RETIRED_SETTINGS_KEYS = Object.freeze(['recoveryFeel']);

/** Settings-like values that live at the state root, not under `settings`. */
export const NON_SETTINGS_STATE_KEYS = Object.freeze([
  'thresholdPaceSeconds',
  'healthConnect.stepGoal',
  'prGoals',
  'strengthGoals',
]);

/**
 * Top-level Settings rows and their pushed pages. `route` is the hash segment
 * after #/settings/; `page` is the registry page id. Settings 3.0 keeps the 12
 * canonical leaves; the dead Watches/AI Coach leaves are legacy redirects and
 * no longer appear in the rendered directory.
 * @type {ReadonlyArray<{id:string, label:string, route:string, section:string, redirectTo?:string}>}
 */
export const SETTINGS_PAGES = Object.freeze([
  { id: 'training.workout', label: 'Workout', route: 'workout', section: 'training' },
  { id: 'training.progression', label: 'Progression', route: 'progression', section: 'training' },
  { id: 'training.timers', label: 'Timer alerts', route: 'timer-alerts', section: 'training' },
  { id: 'training.schedule', label: 'Plan & schedule', route: 'plan-schedule', section: 'training' },
  { id: 'training.reminders', label: 'Reminders', route: 'reminders', section: 'training' },
  { id: 'once.units', label: 'Units & language', route: 'units', section: 'once' },
  { id: 'once.equipment', label: 'Equipment', route: 'equipment', section: 'once' },
  { id: 'appearance', label: 'Appearance & Personalisation', route: 'appearance', section: 'once' },
  { id: 'once.look', label: 'Look & Home', route: 'look-home', section: 'once' },
  { id: 'once.modules', label: 'Modules', route: 'modules', section: 'once' },
  { id: 'connections.integrations', label: 'Connected services', route: 'integrations', section: 'connections' },
  { id: 'connections.diagnostics', label: 'Data diagnostics', route: 'diagnostics', section: 'connections' },
  { id: 'data.backup', label: 'Data & backup', route: 'data', section: 'data' },
  { id: 'about', label: 'About', route: 'about', section: 'about' },
]);

/** Legacy leaf routes kept for old deep links; each redirects to a canonical leaf. */
export const SETTINGS_LEGACY_PAGES = Object.freeze([
  { id: 'connections.watches', label: 'Watches', route: 'watches', section: 'connections', redirectTo: 'integrations' },
  { id: 'connections.coach', label: 'AI Coach', route: 'ai-coach', section: 'connections', redirectTo: 'data' },
]);

/** Dedicated provider / matching detail screens reached from Connected services. */
export const SETTINGS_SUBPAGES = Object.freeze([
  { id: 'connections.garmin', label: 'Garmin Connect', route: 'garmin', section: 'connections' },
  { id: 'connections.health-connect', label: 'Health Connect', route: 'health-connect', section: 'connections' },
  { id: 'connections.matching', label: 'Activity matching', route: 'activity-matching', section: 'connections' },
  { id: 'appearance.home', label: 'Customise Home', route: 'appearance/home', section: 'once' },
  { id: 'appearance.icons', label: 'App icon', route: 'appearance/icons', section: 'once' },
  { id: 'appearance.seasons', label: 'Seasonal themes', route: 'appearance/seasons', section: 'once' },
  { id: 'appearance.backgrounds', label: 'Backgrounds', route: 'appearance/backgrounds', section: 'once' },
]);

const ALL_PAGES = [...SETTINGS_PAGES, ...SETTINGS_LEGACY_PAGES, ...SETTINGS_SUBPAGES];
const PAGE_BY_ROUTE = new Map(ALL_PAGES.map((page) => [page.route, page]));
const PAGE_BY_ID = new Map(ALL_PAGES.map((page) => [page.id, page]));

/** @param {string} route */
export function settingsPageForRoute(route) {
  return PAGE_BY_ROUTE.get(String(route || '')) || null;
}

/** @param {string} id */
export function settingsPageById(id) {
  return PAGE_BY_ID.get(String(id || '')) || null;
}

/** @param {string} section */
export function settingsPagesForSection(section) {
  return SETTINGS_PAGES.filter((page) => page.section === section);
}

/** @param {string} key */
export function settingsEntry(key) {
  const resolved = SETTINGS_KEY_ALIASES[String(key || '')] || String(key || '');
  return BY_KEY.get(resolved) || null;
}

export function settingsRegistryKeys() {
  return SETTINGS_REGISTRY.map((entry) => entry.key);
}

/** Entries the UI may render (deprecated stores are migration-only). */
export function renderableSettings() {
  return SETTINGS_REGISTRY.filter((entry) => !entry.deprecated && entry.type !== 'system');
}

/** @param {SettingsSection|string} section */
export function settingsForSection(section) {
  return renderableSettings().filter((entry) => entry.section === section);
}

/** @param {string} page */
export function settingsForPage(page) {
  return renderableSettings().filter((entry) => entry.page === page);
}

/** @param {Iterable<string>} keys */
export function missingSettingsKeys(keys) {
  return [...keys].filter((key) => !BY_KEY.has(key) && !RETIRED_SETTINGS_KEYS.includes(key));
}

/** Stable deep-link anchor for one setting. */
export function settingAnchor(entry) {
  return entry.anchor || String(entry.key).replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/\./g, '-').toLowerCase();
}

/** @param {string} anchor */
export function settingsEntryByAnchor(anchor) {
  const needle = String(anchor || '').toLowerCase();
  return SETTINGS_REGISTRY.find((entry) => settingAnchor(entry) === needle) || null;
}

/** @param {SettingsEntry} entry */
export function settingPath(entry) {
  return entry.path || `settings.${entry.key}`;
}

/** @param {any} state @param {SettingsEntry} entry */
export function readSetting(state, entry) {
  let cursor = state;
  for (const part of settingPath(entry).split('.')) {
    if (cursor == null || isUnsafeRecordKey(part)) return entry.default;
    cursor = cursor[part]; // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop.prototype-pollution-loop -- path parts come from the static settings registry and unsafe prototype keys are rejected before traversal
  }
  return cursor === undefined ? entry.default : cursor;
}

/** @param {any} state @param {SettingsEntry} entry @param {unknown} value */
export function writeSetting(state, entry, value) {
  if (!state) return;
  const parts = settingPath(entry).split('.');
  let cursor = state;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (isUnsafeRecordKey(part)) return;
    if (!cursor[part] || typeof cursor[part] !== 'object') cursor[part] = {};
    cursor = cursor[part]; // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop.prototype-pollution-loop -- path parts come from the static settings registry and unsafe prototype keys are rejected before traversal
  }
  const leaf = parts[parts.length - 1];
  if (isUnsafeRecordKey(leaf)) return;
  cursor[leaf] = value;
}

/** @param {SettingsEntry} entry @param {any} value @returns {{ ok: boolean, reason?: string }} */
export function validateSettingValue(entry, value) {
  const isNullish = value === null || value === undefined;
  switch (entry.type) {
    case 'text':
      if (isNullish && entry.default === null) return { ok: true };
      if (typeof value !== 'string') return { ok: false, reason: 'Must be text.' };
      if (entry.key === 'name' && value.length > 40) return { ok: false, reason: 'Keep the name under 40 characters.' };
      return { ok: true };
    case 'number': {
      if (isNullish && entry.default === null) return { ok: true };
      const number = Number(value);
      if (!Number.isFinite(number)) return { ok: false, reason: 'Must be a number.' };
      if (entry.min != null && number < entry.min) return { ok: false, reason: `Must be at least ${entry.min}.` };
      if (entry.max != null && number > entry.max) return { ok: false, reason: `Must be at most ${entry.max}.` };
      return { ok: true };
    }
    case 'select':
      if (entry.required) {
        if (isNullish) return { ok: false, reason: 'Choose Male or Female.' };
        if (Array.isArray(entry.choices) && entry.choices.length && !entry.choices.includes(value)) {
          return { ok: false, reason: `Choose one of: ${entry.choices.join(', ')}.` };
        }
        return { ok: true };
      }
      if (isNullish && entry.default === null) return { ok: true };
      if (Array.isArray(entry.choices) && entry.choices.length && !entry.choices.includes(value)) {
        return { ok: false, reason: 'Not one of the allowed values.' };
      }
      return { ok: true };
    case 'toggle':
      return typeof value === 'boolean' ? { ok: true } : { ok: false, reason: 'Must be on or off.' };
    case 'time': {
      if (!value || typeof value !== 'object') return { ok: false, reason: 'Invalid time.' };
      const hour = Number(value.hour);
      const minute = Number(value.minute);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) return { ok: false, reason: 'Hour must be 0–23.' };
      if (!Number.isInteger(minute) || minute < 0 || minute > 59) return { ok: false, reason: 'Minute must be 0–59.' };
      return { ok: true };
    }
    case 'object':
      if (entry.key === 'shareStudio') return isCanonicalShareStudioPrefs(value) ? { ok: true } : { ok: false, reason: 'Invalid share design.' };
      return value !== undefined && typeof value === 'object' ? { ok: true } : { ok: false, reason: 'Invalid object.' };
    default:
      return { ok: true };
  }
}

/** @param {any} state @param {SettingsEntry} entry */
export function settingVisible(state, entry) {
  return typeof entry.visibleWhen === 'function' ? !!entry.visibleWhen(state) : true;
}

/** @param {any} state @param {SettingsEntry} entry */
export function settingEnabled(state, entry) {
  if (!settingVisible(state, entry)) return { ok: false, reason: 'Hidden.' };
  if (typeof entry.enabledWhen !== 'function') return { ok: true };
  return entry.enabledWhen(state) || { ok: true };
}

/** @param {SettingsEntry} entry @param {any} state */
export function settingSummary(entry, state) {
  try {
    if (typeof entry.summary === 'function') return String(entry.summary(state) || '');
  } catch { /* a broken formatter must never break a page */ }
  return '';
}

function titleCase(value) {
  const text = String(value || '');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

/**
 * ST6: a stored KILOGRAM value summarised in the athlete's display unit.
 */
function weightUnitText(value, unit) {
  const stored = Number(value);
  if (!Number.isFinite(stored) || stored <= 0) return '';
  const display = fromCanonicalWeight(stored, unit);
  if (display == null) return '';
  const rounded = Math.round(display * 10) / 10;
  return `${rounded} ${normalizeWeightUnit(unit) === 'lbs' ? 'lb' : 'kg'}`;
}

function paceText(seconds, unit) {
  const total = Number(seconds);
  return Number.isFinite(total) && total > 0 ? formatPace(total, unit) : '';
}

function bandSummary(weights, unit) {
  const values = weights || {};
  if (!values.L && !values.M && !values.H) return '';
  const normalized = normalizeWeightUnit(unit);
  const display = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const shown = fromCanonicalWeight(n, normalized);
    return shown == null ? 0 : Math.round(Number(shown) * 10) / 10;
  };
  return `L ${display(values.L)} · M ${display(values.M)} · H ${display(values.H)} ${normalized === 'lbs' ? 'lb' : 'kg'}`;
}

function activeProfileName(state) {
  const profiles = state?.settings?.equipmentProfiles || [];
  const active = profiles.find((profile) => profile.id === state?.settings?.activeEquipmentProfileId);
  return active?.name || profiles[0]?.name || '';
}
