// @ts-check
// =============================================================================
// SETTINGS SUMMARIES (js/settings/summaries.js)
//
// Pure live previews shared by the category directory, page rows and search
// results. They read the same registered descriptors + state as the leaf
// controls, never a second copy of a preference.
// =============================================================================
import { APP_VERSION } from '../constants.js';
import { moduleEnabled, hybridTrainingEnabled } from '../modules.js';
import { normalizePalette, PALETTES } from '../theme.js';
import { DEFAULT_REST_TIERS } from '../workout/rest-duration.js';
import { restPresetFor } from './rest-presets.js';
import { settingsEntry, settingSummary } from './registry.js';
import { cardsFor, homePreviewDensity, hasCustomHomeOrder, normalizeUi } from '../ui/customize.js';
import { describeLastBackup } from '../portability/backup-status.js';
import { normalizeSyncFields } from '../health/health-fields.js';
import { currentExperiencePreset, experiencePresetLabel } from '../experience-presets.js';

const titleCase = (value) => {
  const text = String(value || '');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
};

/** @param {any} state @param {string} key */
export function settingPreview(state, key) {
  const entry = settingsEntry(key);
  return entry ? settingSummary(entry, state) : '';
}

/** @param {any} state @param {ReadonlyArray<string>} keys */
function joined(state, keys, separator = ' · ') {
  return keys.map((key) => settingPreview(state, key)).filter(Boolean).join(separator);
}

const REST_PRESET_LABELS = Object.freeze({
  hypertrophy: 'Standard',
  strength: 'Strength',
  efficient: 'Efficient',
});

/** @param {any} state */
export function restTierSummary(state) {
  const tiers = state?.settings?.restPeriods || DEFAULT_REST_TIERS;
  const preset = restPresetFor(tiers);
  if (preset) return `${REST_PRESET_LABELS[preset] || titleCase(preset)} preset`;
  const compound = Number(tiers?.compound) || 0;
  const minutes = Math.floor(compound / 60);
  const seconds = String(compound % 60).padStart(2, '0');
  return `Custom · ${minutes}:${seconds} compound`;
}

/** @param {unknown} value */
export function weeklyFrequencyLabel(value) {
  return ({
    low: '1–2 days / week',
    some: '3–4 days / week',
    high: '5–6 days / week',
    daily: 'Daily',
  }[String(value || 'some')] || '3–4 days / week');
}

/** @param {any} state */
function equipmentSummary(state) {
  const profiles = state?.settings?.equipmentProfiles;
  const profilesList = Array.isArray(profiles) ? profiles : [];
  const active = profilesList.find((profile) => profile?.id === state?.settings?.activeEquipmentProfileId) || profilesList[0];
  if (active?.name) {
    const kit = Object.values(active.equipment || {}).filter(Boolean).length;
    return kit ? `${active.name} · ${kit} kit types` : active.name;
  }
  const kit = Object.values(state?.settings?.equipment || {}).filter(Boolean).length;
  return kit ? `${kit} kit types` : 'Equipment profile';
}

/** @param {any} state */
function lookSummary(state) {
  const theme = ({ dark: 'Studio', light: 'Light', system: 'System' }[String(state?.settings?.theme || 'dark')]) || 'Studio';
  const palette = PALETTES.find((item) => item.id === normalizePalette(state?.settings?.palette))?.label || 'Studio dark';
  const text = settingPreview(state, 'textSize');
  const themePart = state?.settings?.theme === 'light' ? `Theme ${theme}` : `Theme ${theme} · ${palette}`;
  return [themePart, text && `Text ${text}`].filter(Boolean).join(' · ');
}

/** @param {any} state */
function layoutSummary(state) {
  const ui = normalizeUi(state?.settings?.ui);
  const hiddenHome = ui.home.hidden.length;
  const hiddenProgress = ui.progress.hidden.length;
  const progressDefaults = cardsFor('progress').map((card) => card.id);
  const customProgressOrder = ui.progress.order.length !== progressDefaults.length
    || ui.progress.order.some((id, index) => id !== progressDefaults[index]);
  const customized = hasCustomHomeOrder(state?.settings) || hiddenHome > 0 || hiddenProgress > 0
    || homePreviewDensity(state?.settings) === 'compact' || customProgressOrder;
  if (!customized) return 'Default layout';
  const bits = ['Customized'];
  if (hiddenHome) bits.push(`${hiddenHome} Home hidden`);
  if (homePreviewDensity(state?.settings) === 'compact') bits.push('Compact Home');
  if (hiddenProgress) bits.push(`${hiddenProgress} Progress hidden`);
  return bits.join(' · ');
}

/** @param {any} state */
function connectionsSummary(state) {
  const healthOn = moduleEnabled(state, 'health');
  if (!healthOn) return 'Health module off · FIT import available';
  const g = state?.garmin || {};
  const hc = state?.healthConnect || {};
  const garmin = g.connected === true
    ? 'Garmin connected'
    : g.configured === true ? 'Garmin key saved' : 'Garmin not connected';
  const health = hc.connected === true ? 'Health Connect connected' : 'Health Connect not connected';
  return `${garmin} · ${health} · FIT import`;
}

/** @param {any} state */
function integrationSettingsSummary(state) {
  const hc = state?.healthConnect || {};
  const types = Object.values(normalizeSyncFields(hc.syncFields)).filter(Boolean).length;
  return `${hc.connected === true ? 'Connected' : 'Not connected'} · ${types} data types · preferred ${state?.settings?.healthSourcePriority === 'health-connect' ? 'Health Connect' : 'Garmin'}`;
}

/** @param {any} state */
function diagnosticsSummary(state) {
  const preferred = state?.settings?.healthSourcePriority === 'health-connect' ? 'Health Connect' : 'Garmin Connect';
  const g = state?.garmin || {};
  const hc = state?.healthConnect || {};
  const errors = [g.lastError ? 'Garmin needs attention' : '', hc.connected === true ? 'Health Connect synced' : ''].filter(Boolean);
  return [`Preferred ${preferred}`, ...errors, 'Fields & export'].join(' · ');
}

/** @param {any} state */
function backupSummary(state) {
  const backup = describeLastBackup(state?.lastBackupAt);
  if (!backup.hasBackup) return 'No backup recorded yet';
  return `Last export activity: ${backup.detail}`;
}

/** @param {any} state */
function remindersSummary(state) {
  const active = settingPreview(state, 'activeWorkoutNotification');
  const master = state?.settings?.notificationsEnabled === true;
  const time = settingPreview(state, 'reminderTime') || '07:30';
  return [active ? `Active notification ${active}` : '', master ? `Reminders On · ${time}` : 'Reminders off'].filter(Boolean).join(' · ');
}

/** @param {any} state */
function modulesSummary(state) {
  const count = ['running', 'fasting', 'health', 'recovery'].filter((id) => moduleEnabled(state, id)).length;
  const preset = experiencePresetLabel(currentExperiencePreset(state));
  return `${preset} · ${count} of 4 modules on${hybridTrainingEnabled(state) ? '' : ' · Hybrid presentation off'}`;
}

/** @param {any} state */
function unitsSummary(state) {
  const units = joined(state, ['weightUnit', 'distanceUnit', 'measurementUnit']);
  const pace = settingPreview(state, 'thresholdPaceSeconds');
  return [units || 'kg · km · cm', pace ? `Pace ${pace}` : ''].filter(Boolean).join(' · ');
}

/**
 * Meaningful current-value preview for one Settings leaf.
 * @param {string} pageId
 * @param {any} state
 */
export function pageSummary(pageId, state) {
  switch (pageId) {
    case 'training.workout': {
      const effort = settingPreview(state, 'effortTrackingMode') || 'RIR';
      const step = settingPreview(state, 'progressionIncrement');
      const restTimer = state?.settings?.restTimerEnabled === false ? 'Rest timer off' : 'Rest timer on';
      const view = settingPreview(state, 'workoutPresentation');
      return [effort, view && `${view} view`, restTimer, step ? `Progression +${step}` : ''].filter(Boolean).join(' · ');
    }
    case 'training.progression': {
      const step = settingPreview(state, 'progressionIncrement');
      const strategy = settingPreview(state, 'progressionStrategy') || 'Double';
      const goal = settingPreview(state, 'progressionGoal');
      const cautious = state?.settings?.recoveryAwareProgression === false ? 'Recovery holds off' : '';
      return [strategy, goal, step ? `+${step}` : '', cautious].filter(Boolean).join(' · ');
    }
    case 'training.timers':
      return [restTierSummary(state), settingPreview(state, 'restAlertSound') ? `Sound ${settingPreview(state, 'restAlertSound')}` : '', settingPreview(state, 'restAlertVolume') ? `Volume ${settingPreview(state, 'restAlertVolume')}` : ''].filter(Boolean).join(' · ');
    case 'training.schedule':
      return [settingPreview(state, 'weekStartDay'), settingPreview(state, 'weeklyFrequency'), settingPreview(state, 'sessionMinutes'), state?.settings?.autoAdvanceWeek === false ? 'Auto-advance off' : 'Auto-advance on'].filter(Boolean).join(' · ');
    case 'training.reminders':
      return remindersSummary(state);
    case 'once.units':
      return unitsSummary(state);
    case 'once.equipment':
      return equipmentSummary(state);
    case 'once.look':
      return [lookSummary(state), layoutSummary(state)].filter(Boolean).join(' · ');
    case 'once.modules':
      return modulesSummary(state);
    case 'appearance':
      return settingSummary(settingsEntry('studio3'), state);
    case 'appearance.home': {
      const ui = normalizeUi(state?.settings?.ui);
      const presets = Array.isArray(ui.home.presets?.items) ? ui.home.presets.items.length : 0;
      const bits = [];
      if (ui.home.activePresetId) bits.push(`Preset: ${ui.home.activePresetId}`);
      bits.push(`${ui.home.hidden.length} hidden`);
      if (ui.home.cardSize) bits.push(`${ui.home.cardSize} cards`);
      if (presets) bits.push(`${presets} saved`);
      return bits.join(' · ');
    }
    case 'appearance.icons':
      return settingSummary(settingsEntry('studio3'), state);
    case 'appearance.seasons':
      return settingSummary(settingsEntry('studio3'), state);
    case 'appearance.backgrounds': {
      const bg = state?.settings?.studio3?.backgrounds;
      const count = Array.isArray(bg?.items) ? bg.items.length : 0;
      return `${count} saved${bg?.activeId ? ' · in use' : ''}`;
    }
    case 'connections.integrations':
      return connectionsSummary(state);
    case 'connections.diagnostics':
      return diagnosticsSummary(state);
    case 'connections.garmin': {
      const g = state?.garmin || {};
      if (g.lastError) return 'Needs attention';
      if (g.connected === true) return g.lastSync ? 'Connected' : 'Ready to sync';
      return g.configured === true ? 'Key saved' : 'Not connected';
    }
    case 'connections.health-connect':
      return state?.healthConnect?.connected === true ? 'Connected' : 'Not connected';
    case 'connections.matching': {
      const meta = state?.garmin?.activities && typeof state.garmin.activities === 'object' ? state.garmin.activities : {};
      const values = Object.values(meta);
      const review = values.filter((item) => item?.state === 'needs-review').length;
      const errors = values.filter((item) => item?.state === 'error').length;
      if (review) return `${review} need${review === 1 ? 's' : ''} review`;
      return errors ? `${errors} sync issue${errors === 1 ? '' : 's'}` : 'All caught up';
    }
    case 'data.backup':
      return backupSummary(state);
    case 'about':
      return `openHybrid v${APP_VERSION}`;
    default:
      return '';
  }
}

/**
 * Live preview for a Search result page; `about` stays short so it fits rows.
 * @param {string} pageId
 * @param {any} state
 */
export function pageSearchPreview(pageId, state) {
  if (pageId === 'about') return `openHybrid v${APP_VERSION}`;
  if (pageId === 'profile') {
    const name = String(state?.settings?.name || '').trim();
    return name || '';
  }
  if (pageId === 'connections.diagnostics') return integrationSettingsSummary(state);
  if (pageId === 'connections.integrations') return integrationSettingsSummary(state);
  return pageSummary(pageId, state);
}

/**
 * Meaningful live preview for one category directory row.
 * @param {string} categoryId
 * @param {any} state
 */
export function categorySummary(categoryId, state) {
  switch (categoryId) {
    case 'athlete': {
      const name = String(state?.settings?.name || '').trim() || 'Athlete';
      const goal = settingPreview(state, 'fitnessGoal') || 'Hybrid';
      return `${name} · ${goal}`;
    }
    case 'training': {
      const equipment = equipmentSummary(state);
      const effort = settingPreview(state, 'effortTrackingMode') || 'RIR';
      return `${equipment} · Effort ${effort}`;
    }
    case 'connected-apps':
      return connectionsSummary(state);
    case 'notifications':
      return remindersSummary(state);
    case 'personalisation': {
      const theme = state?.settings?.theme === 'light'
        ? 'Light'
        : `${settingPreview(state, 'theme') || 'Studio'}${state?.settings?.palette && normalizePalette(state.settings.palette) !== 'midnight' ? ` · ${PALETTES.find((p) => p.id === normalizePalette(state.settings.palette))?.label || ''}` : ''}`;
      const units = joined(state, ['weightUnit', 'distanceUnit']) || 'kg · km';
      return `${theme} · ${units}`;
    }
    case 'data-storage': {
      const backup = describeLastBackup(state?.lastBackupAt);
      if (!backup.hasBackup) return 'No backup recorded yet';
      return `Last backup: ${backup.label}${backup.stale ? ' · worth refreshing' : ''}`;
    }
    case 'app-support':
      return `openHybrid v${APP_VERSION} · diagnostics, licences`;
    default:
      return '';
  }
}
