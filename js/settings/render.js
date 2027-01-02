// @ts-check
// =============================================================================
// SETTINGS RENDERER (js/settings/render.js)
//
// Composes the registry + store + components into the top-level Settings page
// and every sub-page. Pages do not hand-roll rows: they select registered keys
// and add only the custom controls whose side effects already have an owner in
// settings.js (equipment, data/backup, Health Connect, rest tiers).
// =============================================================================
import { icon } from '../ui/icons.js';
import { formatCount } from '../util.js';
import { APP_VERSION } from '../constants.js';
import { APP_BUILD_ID } from '../build-info.js';
import { moduleEnabled, hybridTrainingEnabled } from '../modules.js';
import { getActiveEquipmentProfile, ensureEquipmentProfiles, EQUIPMENT_KEYS, EQUIPMENT_LABELS } from '../equipment-profiles.js';
import { latestWeighIn } from '../metrics/bodyweight.js';
import { getCatalogEntry, DIFFICULTY_LABELS } from '../programs/catalog.js';
import { resolveProgramForState } from '../programs/resolve.js';
import { buildProgramProgress } from '../programs/program-progress.js';
import { formatGroupedInteger, formatHeightInput, formatNumberInput, formatRestDuration } from './numeric.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { formatPaceValue, normalizePaceUnit } from '../analytics/utils.js';
import { DEFAULT_REST_TIERS } from '../workout/rest-duration.js';
import { normalizeSyncFields } from '../health/health-fields.js';
import {
  renderConnectedServicesBody, renderConnectedDiagnosticsBody,
  renderGarminDetailBody, renderHealthConnectDetailBody, renderActivityMatchingBody,
} from '../health/connected-services-view.js';
import { renderStudio3AppearancePage } from '../studio3/appearance-page.js';
import { renderStudio3BackgroundsPage, disposeBackgroundsPage } from '../studio3/backgrounds-page.js';
import { notificationPermissionState, restAlertPermissionState } from '../notifications.js';
import { describeLastBackup } from '../portability/backup-status.js';
import { listTrainingMaxes, trainingMaxUsage } from '../progression/training-max-store.js';
import { normalizeDeloadRule } from '../progression/policy.js';
import { currentExportAdapter, exportAdapterSummary } from '../portability/export-service.js';
import { automaticBackupSupported } from '../portability/auto-backup.js';
import { cachedRemoteBackupStatus } from '../portability/remote-backup.js';
import { renderSupportFunding, renderSupportLinksGroup } from '../support.js';
import {
  MAP_MODES, TILE_CONSENT_EXPLANATION, normalizeMapPrefs, readMapPrefs,
} from '../map/map-preferences.js';
import {
  settingsEntry, settingsForPage, settingsPageForRoute, settingEnabled, settingVisible,
  settingsPageById,
} from './registry.js';
import {
  SETTINGS_CATEGORIES, SETTINGS_CONTROL_ICONS, SETTINGS_CONTROL_TONES, SETTINGS_PAGE_META,
  settingsCategoryForRoute,
} from './categories.js';
import { searchSettings } from './search.js';
import {
  categorySummary as liveCategorySummary, pageSummary as livePageSummary, weeklyFrequencyLabel,
} from './summaries.js';
import {
  EXPERIENCE_PRESET_OPTIONS, currentExperiencePreset, experiencePresetLabel,
  normalizeExperienceCustom, readStoredExperiencePreset,
} from '../experience-presets.js';
import {
  dangerRow, dateControl, durationControl, escapeHTML, mountCollapsingTitle, numberControl, segmentedControl,
  selectList, settingsGroup, settingsPage, settingsRow, textControl, timeControl, toggleControl,
} from './components.js';

const titleCase = (value) => {
  const text = String(value || '');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
};

/** @param {any} state @param {any} store */
export function workoutSettingsHTML(state, store) {
  const profiles = ensureEquipmentProfiles(state);
  const active = getActiveEquipmentProfile(state);
  const options = profiles.map((profile) => `<option value="${escapeHTML(profile.id)}"${profile.id === active.id ? ' selected' : ''}>${escapeHTML(profile.name)}</option>`).join('');
  return `
    ${settingsGroup({
      label: 'During this workout',
      rows: [
        controlRow('workoutPresentation', state, store, { icon: 'sliders', tone: 'blue' }),
        controlRow('restTimerEnabled', state, store, { icon: 'clock', tone: 'blue' }),
        controlRow('suppressFinalSetRest', state, store, { icon: 'clock', tone: 'blue' }),
        controlRow('showPlateHints', state, store, { icon: 'scale', tone: 'teal' }),
        controlRow('autoWarmupRamp', state, store, { icon: 'activity', tone: 'orange' }),
        controlRow('keepAwake', state, store, { icon: 'clock', tone: 'green' }),
        controlRow('livePR', state, store, { icon: 'trophy', tone: 'pink' }),
      ],
      footnote: 'Workout view changes presentation only — entries, sets, rest timing and calculations stay intact.',
    })}
    ${settingsGroup({
      label: 'Equipment',
      rows: [
        settingsRow({ label: 'Active gym', icon: 'dumbbell', tone: 'green', control: `<select id="workoutEquipmentProfile" class="s-input s-input--select" aria-label="Active gym">${options}</select>` }),
        settingsRow({ label: 'Rest defaults', icon: 'clock', tone: 'orange', summary: `${Math.round((state?.settings?.restPeriods?.compound || 0) / 60)}:${String((state?.settings?.restPeriods?.compound || 0) % 60).padStart(2, '0')} compound`, nav: true, action: 'open-settings-page', context: 'training.timers' }),
      ],
      footnote: 'Changes save immediately and stay in effect when you close this sheet.',
    })}`;
}

/** Compact Current Program card preserved inside the Profile editor. */
function currentProgramEditorCard(state) {
  if (!state?.activeProgramId) return '';
  const activeCatalog = getCatalogEntry(state.activeProgramId);
  const activeProgram = resolveProgramForState(state, state.activeProgramId);
  if (!activeProgram) return '';
  const meta = activeCatalog || activeProgram;
  const progress = buildProgramProgress({ state, program: activeProgram, catalog: activeCatalog });
  const pct = Math.max(0, Math.min(100, progress?.duration.pct ?? 0));
  const metaLine = progress?.duration.completed
    ? `Completed · ${progress.duration.caption}`
    : `${progress?.duration.label || ''} · ${progress?.duration.pct ?? 0}% elapsed`;
  return `<div class="profile-section s-profile-program">
    <div class="profile-section-title">Current Program</div>
    <div class="profile-active-program">
      <div class="profile-active-prog-cover">
        <span class="profile-active-prog-icon">${escapeHTML(meta.icon || '📋')}</span>
      </div>
      <div class="profile-active-prog-info">
        <div class="profile-active-prog-name">${escapeHTML(meta.name || 'Current Program')}</div>
        <div class="profile-active-prog-meta">${escapeHTML(metaLine)} · ${escapeHTML(DIFFICULTY_LABELS[meta.difficulty]?.label || 'Intermediate')}</div>
        <div class="profile-active-prog-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"
             aria-valuenow="${progress?.duration.pct ?? 0}"
             aria-label="${escapeHTML(progress?.duration.ariaLabel || '')}">
          <div class="profile-active-prog-fill" style="width: ${pct}%"></div>
        </div>
      </div>
    </div>
  </div>`;
}

function profileHero(state) {
  const name = state?.settings?.name?.trim() || 'Athlete';
  const initials = name === 'Athlete' ? '?' : name.split(/\s+/).map((word) => word[0]?.toUpperCase()).slice(0, 2).join('');
  const goal = state?.settings?.fitnessGoal ? titleCase(String(state.settings.fitnessGoal).replace(/_/g, ' ')) : '';
  const level = state?.settings?.fitnessLevel ? titleCase(String(state.settings.fitnessLevel).replace(/_/g, ' ')) : '';
  const meta = [goal, level].filter(Boolean).join(' · ') || 'Training goal and experience';
  return `<section class="s-profile-hero" aria-label="Profile summary">
    <span class="settings-avatar-large s-profile-hero__avatar" id="settingsProfileHeroAvatar" aria-hidden="true">${escapeHTML(initials)}</span>
    <span class="s-profile-hero__copy">
      <span class="s-profile-hero__name" id="settingsProfileHeroName">${escapeHTML(name)}</span>
      <span class="s-profile-hero__meta" id="settingsProfileHeroMeta">${escapeHTML(meta)}</span>
      <span class="s-profile-hero__note">Saved automatically on this phone</span>
    </span>
  </section>`;
}

/** @param {any} state @param {any} store */
export function profileSettingsHTML(state, store) {
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
  const latest = latestWeighIn(state?.bodyWeightLog || []);
  const weightKg = latest ? latest.weight : (state?.settings?.defaultBodyWeight ?? null);
  const weightDisplay = weightKg != null && Number.isFinite(Number(weightKg))
    ? formatNumberInput(fromCanonicalWeight(Number(weightKg), unit), 1)
    : '';
  return `<div class="s-profile-editor">
    ${profileHero(state)}
    ${currentProgramEditorCard(state)}
    ${settingsGroup({
      label: 'Identity',
      rows: [
        settingsRow({ settingKey: 'name', label: 'Name', icon: 'user', tone: 'blue', control: textControl({ key: 'name', label: 'Name', value: state?.settings?.name || '', id: 'settingsNameInput', maxlength: 40 }) }),
        settingsRow({ settingKey: 'avatarDataUrl', label: 'Profile photo', icon: 'user', tone: 'purple', summary: state?.settings?.avatarDataUrl ? 'Photo set' : 'Initials', footnote: 'Stored only on this device.', control: '<button type="button" class="s-action" data-action="pick-avatar">Change</button>' }),
      ],
    })}
    ${settingsGroup({
      label: 'Body',
      rows: [
        settingsRow({
          settingKey: 'defaultBodyWeight',
          label: 'Latest weight',
          icon: 'scale',
          tone: 'teal',
          control: numberControl({ key: 'defaultBodyWeight', label: 'Body weight', value: weightDisplay, unit, decimals: 1, kind: 'weight', id: 'settingsBodyWeight' }),
          footnote: "Saves today's weigh-in.",
        }),
        controlRow('heightCm', state, store, { icon: 'scale', tone: 'teal' }),
        controlRow('birthDate', state, store, { icon: 'calendar', tone: 'purple' }),
        controlRow('sex', state, store, { icon: 'user', tone: 'slate' }),
        controlRow('targetWeight', state, store, { icon: 'scale', tone: 'green' }),
        controlRow('rateGoal', state, store, { icon: 'chart', tone: 'green' }),
      ],
      footnote: 'Weight and height follow your display units; stored values stay canonical and history is unchanged.',
    })}
    ${settingsGroup({
      label: 'Training goal',
      rows: [
        controlRow('fitnessGoal', state, store, { icon: 'dumbbell', tone: 'blue' }),
        controlRow('fitnessLevel', state, store, { icon: 'chart', tone: 'purple' }),
        controlRow('weightGoal', state, store, { icon: 'scale', tone: 'green' }),
        controlRow('trainingStartDate', state, store, { icon: 'calendar', tone: 'slate' }),
        settingsRow({ settingKey: 'prGoals', label: 'Lift targets', icon: 'trophy', tone: 'orange', summary: `${Object.keys(state?.prGoals || {}).length} set`, footnote: 'Edit individual lift targets in Progress.', nav: true, action: 'open-analytics', context: 'strength_pr' }),
      ],
    })}
    ${settingsGroup({
      label: 'History & measures',
      rows: [
        settingsRow({ label: 'Weight history', icon: 'chart', tone: 'blue', summary: 'Bodyweight log', nav: true, action: 'open-analytics', context: 'bodyweight' }),
        settingsRow({ label: 'Body measures', icon: 'scale', tone: 'teal', summary: 'Tape, body fat and photos', nav: true, action: 'open-analytics', context: 'measures' }),
      ],
    })}
  </div>`;
}

/** The single profile entry on the landing and Athlete category page. */
function profileEntry(state) {
  const name = state?.settings?.name?.trim() || 'Athlete';
  const initials = name === 'Athlete' ? '?' : name.split(/\s+/).map((word) => word[0]?.toUpperCase()).slice(0, 2).join('');
  const goal = state?.settings?.fitnessGoal ? titleCase(String(state.settings.fitnessGoal).replace(/_/g, ' ')) : '';
  const level = state?.settings?.fitnessLevel ? titleCase(String(state.settings.fitnessLevel).replace(/_/g, ' ')) : '';
  const meta = [goal, level].filter(Boolean).join(' · ') || 'Training goal and experience';
  const status = 'All data stays on this phone';
  return `<button type="button" class="settings-profile-card s-profile-card s-profile-card--hero" data-action="open-settings-profile" aria-label="Open Profile for ${escapeHTML(name)}">
    <span class="settings-avatar-large" id="settingsAvatarLarge" aria-hidden="true">${escapeHTML(initials)}</span>
    <span class="settings-profile-card__copy">
      <span class="settings-profile-card__eyebrow">Profile</span>
      <span class="settings-name-display" id="settingsNameDisplay">${escapeHTML(name)}</span>
      <span class="settings-profile-card__meta">${escapeHTML(meta)}</span>
      <span class="settings-profile-status" id="settingsProfileStatus">${escapeHTML(status)}</span>
    </span>
    <span class="s-row__chevron" aria-hidden="true">›</span>
  </button>`;
}

/** @param {string} pageId @param {any} state */
function pageSummary(pageId, state) {
  return livePageSummary(pageId, state) || '';
}

/** @param {string} pageId @param {any} state @param {any} store */
function navRow(pageId, state, store) {
  const page = settingsPageById(pageId);
  if (!page) return '';
  const meta = SETTINGS_PAGE_META[pageId] || { icon: 'sliders', tone: 'slate' };
  const summary = pageSummary(pageId, state);
  return settingsRow({
    label: page.label,
    icon: meta.icon,
    tone: meta.tone,
    summary,
    nav: true,
    action: 'open-settings-page',
    context: pageId,
    ariaLabel: `${page.label}: ${summary}`,
  });
}

/** @param {string} categoryId @param {any} state */
function categorySummary(categoryId, state) {
  return liveCategorySummary(categoryId, state) || '';
}

/** @param {string} categoryId @param {any} state @param {any} store */
function categoryRow(categoryId, state, store) {
  const category = SETTINGS_CATEGORIES.find((item) => item.id === categoryId);
  if (!category) return '';
  // A category with one leaf would add an empty intermediate tap. Open its
  // destination directly from the landing; the category overview route stays
  // available for deep links and compatibility.
  if (category.leaves.length === 1 && category.leaves[0] !== 'profile') {
    const leafId = category.leaves[0];
    const page = settingsPageById(leafId);
    if (page) {
      const meta = SETTINGS_PAGE_META[leafId] || { icon: category.icon, tone: category.tone };
      const summary = pageSummary(leafId, state);
      return settingsRow({
        label: page.label,
        icon: meta.icon || category.icon,
        tone: meta.tone || category.tone,
        summary,
        nav: true,
        action: 'open-settings-page',
        context: leafId,
        ariaLabel: `${page.label}: ${summary}`,
      });
    }
  }
  const summary = categorySummary(category.id, state);
  return settingsRow({
    label: category.label,
    icon: category.icon,
    tone: category.tone,
    summary,
    nav: true,
    action: 'open-settings-category',
    context: category.id,
    ariaLabel: `${category.label}: ${summary}`,
  });
}

/** @param {any} state */
function dataSummaryPanel(state) {
  const backup = describeLastBackup(state?.lastBackupAt);
  return `<section class="s-data-panel" aria-labelledby="settingsDataPanelTitle">
    <p class="s-data-panel__label">On this installation</p>
    <h2 class="s-data-panel__title" id="settingsDataPanelTitle">Your data</h2>
    <p class="s-data-panel__detail">Last export activity: ${escapeHTML(backup.detail)}</p>
    <button type="button" class="s-data-panel__action" data-action="open-settings-page" data-context="data.backup">Manage backup &amp; data</button>
  </section>`;
}

/** @param {any} state @param {any} store @param {string} query */
export function renderSettingsHome(host, state, store, query = '') {
  const rawQuery = String(query || '');
  const needle = rawQuery.trim();
  const results = needle ? searchSettings(state, needle) : [];
  const primaryCategories = SETTINGS_CATEGORIES.filter((category) => category.id !== 'athlete');
  const body = needle
    ? (results.length
      ? settingsGroup({
        label: 'Results',
        id: 'settingsSearchResults',
        rows: results.map((result) => settingsRow({
          label: result.label,
          icon: result.icon,
          tone: result.tone,
          summary: [result.summary, result.value].filter(Boolean).join(' · '),
          nav: true,
          action: 'open-settings-result',
          context: result.context,
          ariaLabel: result.ariaLabel,
        })),
      })
      : '<div class="s-empty" role="status"><strong>No settings match that search.</strong><span>Try backup, rest timer or units.</span></div>')
    : `${settingsGroup({
      label: 'Settings categories',
      id: 'settingsDirectory',
      plain: true,
      rows: primaryCategories.map((category) => categoryRow(category.id, state, store)),
    })}
    ${dataSummaryPanel(state)}`;
  host.innerHTML = `<div class="s-home${needle ? ' s-home--searching' : ''}">
    ${needle ? '' : `<div class="s-home__profile">${profileEntry(state)}</div>`}
    <label class="s-search">
      <span class="s-search__icon" aria-hidden="true">${icon('search', { size: 18 })}</span>
      <input id="settingsSearch" type="search" value="${escapeHTML(rawQuery)}" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false">
    </label>
    ${body}
  </div>`;
  return null;
}

/** @param {string} key @param {any} state @param {any} store @param {{icon?:string,tone?:string}} [meta] */
function controlRow(key, state, store, meta = {}) {
  const entry = settingsEntry(key);
  if (!entry || entry.deprecated || entry.type === 'system' || entry.type === 'object') return '';
  if (!settingVisible(state, entry)) return '';
  const enabled = settingEnabled(state, entry);
  const value = store.get(key);
  const label = entry.label;
  const reason = enabled.ok ? '' : (enabled.reason || 'Not available.');
  const base = { key, label, disabled: !enabled.ok, reason };
  let control = '';
  if (entry.type === 'toggle') {
    control = toggleControl({ ...base, checked: value !== false });
  } else if (entry.type === 'select') {
    const optionLabel = (choice) => {
      if (entry.key === 'palette') return choice === 'midnight' ? 'Studio dark' : titleCase(String(choice).replace(/_/g, ' '));
      // Unit symbols keep their canonical SI-style lowercase spelling.
      if (entry.key === 'weightUnit') return choice === 'lbs' ? 'lbs' : 'kg';
      if (entry.key === 'distanceUnit') return choice === 'mi' ? 'mi' : 'km';
      if (entry.key === 'measurementUnit') return choice === 'in' ? 'in' : 'cm';
      if (entry.key === 'effortTrackingMode') return ({ off: 'Off', rir: 'RIR', rpe: 'RPE' }[String(choice)] || titleCase(String(choice)));
      if (entry.key === 'workoutPresentation') return ({ standard: 'Standard', focus: 'Focus', compact: 'Compact' }[String(choice)] || titleCase(String(choice)));
      if (entry.key === 'experiencePreset') return experiencePresetLabel(/** @type {any} */ (choice));
      if (entry.key === 'weeklyFrequency') return ({ low: '1–2 / wk', some: '3–4 / wk', high: '5–6 / wk', daily: 'Daily' }[String(choice)] || titleCase(String(choice)));
      if (entry.key === 'activeWorkoutLockScreen') return ({ full: 'Full', summary: 'Summary', hidden: 'Hidden' }[String(choice)] || titleCase(String(choice)));
      // Keep the four-option strategy selector on one line at 320px while the
      // full "Autoregulated (RIR)" name stays in the Program Editor and summary.
      if (entry.key === 'progressionStrategy') return ({ double: 'Double', linear: 'Linear', 'rep-first': 'Rep-first', autoregulated: 'Auto' }[String(choice)] || titleCase(String(choice)));
      return titleCase(String(choice).replace(/_/g, ' '));
    };
    control = segmentedControl({ key, label, value, disabled: !enabled.ok, options: (entry.choices || []).map((choice) => ({ value: choice, label: optionLabel(choice) })) });
  } else if (entry.type === 'number') {
    if (entry.key === 'restAlertVolume') {
      const percent = value == null || !Number.isFinite(Number(value)) ? 40 : Number(value) * 100;
      control = numberControl({ key, label, value: formatNumberInput(percent, 1), unit: '%', decimals: 1, kind: 'percent', disabled: !enabled.ok });
    } else if (entry.key === 'thresholdPaceSeconds') {
      const unit = normalizePaceUnit(state?.settings?.distanceUnit);
      const text = formatPaceValue(value, unit);
      const errorId = 's-field-error-thresholdPaceSeconds';
      control = `<span class="s-number s-number--pace">
        <input id="settingsThresholdPace" class="s-input s-number__input s-input--time" type="text" inputmode="text" enterkeyhint="done" autocomplete="off" spellcheck="false" data-setting-pace="${escapeHTML(entry.key)}" value="${escapeHTML(text)}" placeholder="4:30" aria-label="${escapeHTML(label)} in minutes per ${unit}" aria-describedby="${errorId}" ${enabled.ok ? '' : 'disabled'}>
        <span class="s-input__unit" id="settingsThresholdPaceUnit">/${unit}</span>
        <span class="s-number__error" id="${errorId}" role="alert" hidden></span>
      </span>`;
    } else if (entry.key === 'heightCm') {
      const heightUnit = state?.settings?.measurementUnit === 'in' ? 'in' : 'cm';
      const hasHeight = value != null && value !== '' && Number.isFinite(Number(value)) && Number(value) > 0;
      control = numberControl({
        key,
        label,
        value: hasHeight ? formatHeightInput(value, heightUnit) : '',
        unit: heightUnit,
        decimals: 1,
        kind: 'height',
        placeholder: heightUnit === 'in' ? "e.g. 70 or 5'10\"" : 'e.g. 175',
        disabled: !enabled.ok,
      });
    } else if (entry.canonicalWeight === true) {
      const unit = state?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
      const unset = value == null || value === '' || !Number.isFinite(Number(value));
      const display = unset ? null : fromCanonicalWeight(Number(value), unit);
      control = numberControl({
        key,
        label,
        value: unset || display == null ? '' : formatNumberInput(display, 2),
        unit,
        decimals: 2,
        kind: 'weight',
        placeholder: 'Not set',
        disabled: !enabled.ok,
      });
    } else {
      const fallbackUnit = entry.key === 'sessionMinutes' ? 'min' : entry.key === 'fastingDefault' ? 'h' : '';
      const unset = value == null || value === '' || (entry.default == null && Number(value) === 0 && (entry.min ?? 0) > 0);
      const decimals = entry.step != null && entry.step < 1 ? 2 : 0;
      const integer = decimals === 0;
      control = numberControl({
        key,
        label,
        value: unset ? '' : formatNumberInput(value ?? entry.default ?? 0, decimals),
        unit: fallbackUnit,
        decimals,
        integer,
        kind: 'number',
        disabled: !enabled.ok,
      });
    }
  } else if (entry.type === 'time') {
    const v = value || {};
    const text = `${String(v.hour ?? 0).padStart(2, '0')}:${String(v.minute ?? 0).padStart(2, '0')}`;
    const id = entry.key === 'reminderTime' ? 'settingsReminderTime' : entry.key === 'streakAlertTime' ? 'settingsStreakAlertTime' : '';
    control = timeControl({ key, label, value: text, disabled: !enabled.ok, id });
  } else if (entry.type === 'text') {
    if (entry.key === 'birthDate' || entry.key === 'trainingStartDate') {
      control = dateControl({ key, label, value: String(value || ''), disabled: !enabled.ok });
    } else {
      const placeholder = entry.key === 'birthDate' ? 'YYYY-MM-DD' : entry.key === 'trainingStartDate' ? 'YYYY-MM-DD' : '';
      control = textControl({ key, label, value: String(value ?? ''), placeholder, disabled: !enabled.ok });
    }
  }
  return settingsRow({
    label,
    settingKey: key,
    icon: meta.icon || SETTINGS_CONTROL_ICONS[key] || 'sliders',
    tone: meta.tone || SETTINGS_CONTROL_TONES[key] || 'slate',
    footnote: entry.footer,
    control,
    disabled: !enabled.ok,
    disabledReason: reason,
  });
}

/** Truthful reminder status copy shared by render and live sync. */
function notificationsStatusCopy(state, permission = notificationPermissionState()) {
  const s = state?.settings || {};
  if (!s.notificationsEnabled) {
    if (permission === 'denied') return 'Notifications are blocked in your device settings. Allow them there before turning reminders on.';
    if (permission === 'unsupported') return 'This browser cannot show notifications; reminders are unavailable here.';
    return 'Enable Workout reminders to receive daily training nudges.';
  }
  if (permission === 'denied') return 'Notifications are blocked in your device settings. Allow them there to receive reminders.';
  if (permission === 'unsupported') return 'This browser cannot show notifications; reminders are unavailable here.';
  if (permission !== 'granted') return 'Reminders are on, but notification permission is off. Allow notifications to receive them.';
  const rt = s.reminderTime || { hour: 7, minute: 30 };
  const display = `${String(rt.hour ?? 7).padStart(2, '0')}:${String(rt.minute ?? 30).padStart(2, '0')}`;
  return `Reminders active — one nudge at ${display} on planned training days you haven't logged.`;
}

/** Experience preset chooser rendered at the top of the Modules page. */
function experiencePresetPanelHTML(state) {
  const current = currentExperiencePreset(state);
  const stored = readStoredExperiencePreset(state?.settings);
  const cards = EXPERIENCE_PRESET_OPTIONS.map((option) => {
    const selected = option.id === current;
    return `<button type="button" class="s-experience-card${selected ? ' is-selected' : ''}"
      data-action="apply-experience-preset" data-preset="${escapeHTML(option.id)}"
      aria-pressed="${selected ? 'true' : 'false'}">
      <span class="s-experience-card__top">
        <span class="s-experience-card__title">${escapeHTML(option.label)}</span>
        <span class="s-experience-card__tag">${escapeHTML(option.summary)}</span>
        <span class="s-experience-card__check" aria-hidden="true">${selected ? icon('check', { size: 16 }) : ''}</span>
      </span>
      <span class="s-experience-card__desc">${escapeHTML(option.description)}</span>
    </button>`;
  }).join('');
  const untouched = current === 'custom' && !stored;
  const hasSavedCustom = !!normalizeExperienceCustom(state?.settings?.experienceCustom);
  const canRestorePrevious = !!stored && stored !== 'custom' && hasSavedCustom;
  const restoreAction = canRestorePrevious
    ? `<div class="s-experience-restore-row">
        <button type="button" class="s-action s-experience-restore" data-action="restore-experience-layout">Restore previous layout</button>
        <span>Returns to your saved Custom layout without changing health connections.</span>
      </div>`
    : '';
  return `<div class="s-experience-panel" role="group" aria-labelledby="sExperienceLabel" data-setting-key="experiencePreset">
    <div class="s-experience-panel__head">
      <strong id="sExperienceLabel">Experience preset</strong>
      <span class="s-experience-current" data-experience-current>Current · ${escapeHTML(experiencePresetLabel(current))}</span>
    </div>
    <div class="s-experience-grid">${cards}</div>
    ${restoreAction}
    <p class="s-experience-panel__note">${untouched
      ? 'Your existing setup is preserved as Custom. Choose a preset only when you want a tailored training layout.'
      : 'Presets only change training layout. Your Health/Garmin connections, permissions and data stay as you configured them; workouts, runs, measurements, history and exports are kept.'}</p>
  </div>`;
}

/** @param {string} pageId @param {any} state @param {any} store */
function genericGroups(pageId, state, store) {
  const entries = settingsForPage(pageId);
  const groups = [];
  const seen = new Set();
  const add = (label, keys, options = {}) => {
    const rows = keys.filter((key) => !seen.has(key)).map((key) => {
      seen.add(key);
      return controlRow(key, state, store);
    }).filter(Boolean);
    if (rows.length) groups.push(settingsGroup({ label, rows, footnote: options.footnote, anchor: options.anchor }));
  };
  if (pageId === 'training.workout') {
    add('Workout logging', ['workoutPresentation', 'effortTrackingMode', 'rateWarmupEffort', 'previousValuesScope', 'showPlateHints', 'keepAwake', 'livePR']);
    add('Warm-up', ['autoWarmupRamp']);
    add('Rest timer', ['restTimerEnabled', 'suppressFinalSetRest']);
    const rest = state?.settings?.restPeriods || DEFAULT_REST_TIERS;
    groups.push(settingsGroup({
      label: 'Rest defaults',
      anchor: 'rest-defaults',
      rows: [settingsRow({
        label: 'Rest by exercise type',
        icon: 'clock', tone: 'orange',
        summary: `${Math.round((rest.compound || 0) / 60)}:${String((rest.compound || 0) % 60).padStart(2, '0')} compound`,
        nav: true, action: 'open-settings-page', context: 'training.timers',
      })],
    }));
    const overrideEntries = Object.entries(state?.settings?.restOverrides || {});
    const overrideRows = overrideEntries.length
      ? overrideEntries.map(([lift, seconds]) => settingsRow({
        label: lift,
        icon: 'clock',
        tone: 'slate',
        summary: `${Math.floor(Number(seconds) / 60)}:${String(Number(seconds) % 60).padStart(2, '0')} · Custom`,
        control: `<button type="button" class="s-action" data-action="reset-rest-override" data-lift="${escapeHTML(lift)}">Default</button>`,
      }))
      : [settingsRow({ label: 'No overrides', icon: 'clock', tone: 'slate', footnote: 'The ± buttons in the rest timer remember a per-exercise rest.' })];
    groups.push(settingsGroup({
      label: 'Rest overrides',
      anchor: 'rest-overrides',
      rows: overrideRows,
      footnote: 'Default uses the tier above; Custom is this lift only. Reset reverts one lift.',
    }));
    groups.push(settingsGroup({
      label: 'Exercise options',
      rows: [
        settingsRow({ settingKey: 'exercisePrefs', label: 'Exercise options', icon: 'dumbbell', tone: 'blue', summary: `${Object.keys(state?.settings?.exercisePrefs || {}).length} custom`, footnote: 'Shape, load, progression and notes are managed from an exercise card.', nav: true, action: 'open-exercise-library' }),
        settingsRow({ settingKey: 'substitutions', label: 'Substitution preferences', icon: 'shuffle', tone: 'purple', summary: `${Object.keys(state?.settings?.substitutions?.preferred || {}).length} preferred · ${Object.keys(state?.settings?.substitutions?.excluded || {}).length} with exclusions`, footnote: 'Saved from the swap sheet; preferred alternatives and exclusions stay on this device.' }),
        settingsRow({ settingKey: 'favouriteExercises', label: 'Favourite exercises', icon: 'bookmark', tone: 'pink', summary: `${Object.keys(state?.settings?.favouriteExercises || {}).length} ${Object.keys(state?.settings?.favouriteExercises || {}).length === 1 ? 'exercise' : 'exercises'}`, footnote: 'Star exercises in the Exercise Library.', nav: true, action: 'open-exercise-library' }),
      ],
    }));
  } else if (pageId === 'training.schedule') {
    add('Week', ['autoAdvanceWeek', 'weekStartDay']);
    add('Plan shape', ['weeklyFrequency', 'sessionMinutes']);
    const scheduleType = String(state?.settings?.schedulePreferences?.scheduleType || 'fixed');
    const scheduleLabel = ({ fixed: 'Fixed weekly', flexible: 'Flexible', rotating: 'Rotating', hybrid: 'Hybrid' }[scheduleType] || 'Fixed weekly');
    groups.push(settingsGroup({
      label: 'Adaptive schedule',
      rows: [settingsRow({ settingKey: 'schedulePreferences', label: 'Schedule preferences', icon: 'calendar', tone: 'blue', summary: `${scheduleLabel} · availability and fixed commitments`, footnote: 'Manage preferred/unavailable days, fixed commitments and missed sessions in the schedule sheet.', nav: true, action: 'open-schedule-sheet' })],
    }));
    const priorities = Object.keys(state?.settings?.musclePriorities || {}).length;
    groups.push(settingsGroup({
      label: 'Focus',
      rows: [settingsRow({ settingKey: 'musclePriorities', label: 'Muscle priorities', icon: 'chart', tone: 'green', summary: `${priorities} muscle${priorities === 1 ? '' : 's'}`, footnote: 'Set targets in Progress → Volume Guide.', nav: true, action: 'open-volume-guide' })],
    }));
  } else if (pageId === 'training.reminders') {
    add('Active workout notification', ['activeWorkoutNotification', 'activeWorkoutSound', 'activeWorkoutLockScreen']);
    add('Workout reminders', ['notificationsEnabled', 'reminderTime']);
    add('Other alerts', ['notifWeeklySummary', 'notifStreak', 'streakAlertTime', 'notifMissedWorkout'], {
      footnote: 'Browser/PWA reminders run while OpenHybrid is open; Android may deliver them later in the background.',
    });
    if (moduleEnabled(state, 'fasting')) add('Fasting', ['notifFastingStage'], {
      footnote: 'Uses the workout reminders switch and runs while the app is open.',
    });
    const permission = notificationPermissionState();
    const showPermission = state?.settings?.notificationsEnabled === true && permission !== 'granted';
    if (showPermission) {
      const denied = permission === 'denied';
      const unsupported = permission === 'unsupported';
      groups.unshift(settingsGroup({
        label: denied ? 'Notifications blocked' : unsupported ? 'Notifications unavailable' : 'Allow notifications',
        id: 'settingsNotificationPermissionGroup',
        rows: [settingsRow({
          id: 'settingsNotifPermission',
          label: denied ? 'Notifications blocked' : unsupported ? 'Notifications unavailable' : 'Allow notifications',
          icon: denied ? 'info' : 'bell',
          tone: denied ? 'red' : unsupported ? 'slate' : 'orange',
          footnote: denied
            ? 'Allow openHybrid notifications in your device settings, then return here.'
            : unsupported
              ? 'This browser cannot show reminders.'
              : 'Reminders need notification permission.',
          control: permission === 'default'
            ? '<button type="button" class="s-action" data-action="request-notifications">Allow</button>'
            : '',
        })],
      }));
    }
    const status = notificationsStatusCopy(state, permission);
    groups.push(`<p class="s-group__footnote" id="settingsNotifStatus"${showPermission ? ' hidden' : ''}>${escapeHTML(status)}</p>`);
  } else if (pageId === 'once.units') {
    add('Units', ['weightUnit', 'distanceUnit', 'measurementUnit']);
    if (moduleEnabled(state, 'running')) add('Running', ['thresholdPaceSeconds']);
  } else if (pageId === 'once.look') {
    add('Theme', ['theme', 'palette', 'reducedMotion']);
    groups.push('<p class="s-group__footnote">Palettes shape dark mode; Light keeps its own palette.</p>');
    add('Text & feedback', ['textSize', 'haptics']);
    groups.push(settingsGroup({
      label: 'Layout',
      rows: [
        settingsRow({ settingKey: 'ui', label: 'Home layout', icon: 'home', tone: 'blue', summary: store.summary('ui') || 'Cards and order', nav: true, action: 'open-customize', context: 'home' }),
        settingsRow({ label: 'Progress layout', icon: 'chart', tone: 'green', summary: 'Sections and order', nav: true, action: 'open-customize', context: 'progress' }),
        settingsRow({ settingKey: 'shareStudio', label: 'Share Studio style', icon: 'sparkle', tone: 'purple', summary: 'Templates & colours', footnote: 'Open Share Studio from a saved workout or activity to change its template and colours.' }),
      ],
      footnote: 'The Home header sliders button opens the same Home layout sheet.',
    }));
  } else if (pageId === 'training.progression') {
    add('Progression strategy', ['progressionStrategy', 'progressionGoal']);
    add('Load step', ['progressionIncrement']);
    add('Recovery', ['recoveryAwareProgression']);
    const tmRecords = listTrainingMaxes(state);
    const tmUsed = new Set(trainingMaxUsage(state).keys()).size;
    const deload = normalizeDeloadRule(state?.settings?.deloadDefaults);
    const deloadSummary = deload
      ? `${deload.volumeReduce === 'halve' ? 'Half sets' : deload.volumeReduce === 'percent' ? `Volume −${deload.volumePercent}%` : 'No volume change'} · ${deload.loadReduce === 'percent' ? `load −${deload.loadPercent}%` : 'no load change'}`
      : 'Half sets · no load change';
    groups.push(settingsGroup({
      label: 'Training maxes',
      rows: [settingsRow({
        label: 'Training maxes', icon: 'dumbbell', tone: 'blue',
        summary: `${tmRecords.length} record${tmRecords.length === 1 ? '' : 's'}${tmUsed ? ` · ${tmUsed} exercise${tmUsed === 1 ? '' : 's'} used` : ''}`,
        footnote: 'Dated working references for percentage loads. Editing appends a new dated record and never rewrites history or frozen sessions.',
        control: '<button type="button" class="s-action" data-action="open-training-max-manager">Manage</button>',
      })],
    }));
    groups.push(settingsGroup({
      label: 'Deload defaults',
      rows: [settingsRow({
        label: 'Deload defaults', icon: 'activity', tone: 'orange',
        summary: deloadSummary,
        footnote: 'Planned deloads only reduce shown targets after preview; completed history is never rewritten. A plan can override this default.',
        control: '<button type="button" class="s-action" data-action="open-deload-defaults">Edit</button>',
      })],
    }));
  } else if (pageId === 'training.timers') {
    add('Rest alerts', ['restAlertSound', 'restAlertVolume']);
  } else if (pageId === 'once.modules') {
    groups.push(settingsGroup({
      label: 'Experience',
      anchor: 'experience',
      rows: [experiencePresetPanelHTML(state)],
      footnote: 'Switch presets at any time. Custom restores your own saved setup; connected health services stay exactly as configured and every record is preserved.',
    }));
    add('Presentation', ['hybridTraining']);
    add('Feature modules', ['modules.running', 'modules.fasting', 'modules.health', 'modules.recovery'], { anchor: 'modules' });
    if (moduleEnabled(state, 'fasting')) add('Fasting', ['fastingDefault']);
  } else {
    add('Settings', entries.map((entry) => entry.key));
  }
  return groups.join('');
}

/** @param {any} state @param {any} store */
function equipmentPage(state, store) {
  const profiles = ensureEquipmentProfiles(state);
  const active = getActiveEquipmentProfile(state);
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
  const weightUnit = unit === 'lb' ? 'lbs' : 'kg';
  const profileOptions = profiles.map((profile) => `<option value="${escapeHTML(profile.id)}"${profile.id === active.id ? ' selected' : ''}>${escapeHTML(profile.name)}</option>`).join('');
  const equipmentGrid = EQUIPMENT_KEYS.map((key) => {
    const label = EQUIPMENT_LABELS[key] || titleCase(key);
    return `<label class="s-equipment-option">
      <input type="checkbox" data-equipment="${escapeHTML(key)}" ${active.equipment?.[key] ? 'checked' : ''} aria-label="${escapeHTML(label)}">
      <span class="s-equipment-option__mark" aria-hidden="true"></span>
      <span class="s-equipment-option__label">${escapeHTML(label)}</span>
    </label>`;
  }).join('');
  const bandValue = (raw, fallback) => {
    const displayed = fromCanonicalWeight(Number(raw ?? fallback), weightUnit);
    return formatNumberInput(displayed ?? fallback, 1);
  };
  const bandControl = (id, field, label, raw, fallback, tone) => settingsRow({
    label,
    icon: 'activity',
    tone,
    control: `<span class="s-number">
      <input id="${id}" class="s-input s-number__input" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" spellcheck="false" data-band-field="${field}" value="${escapeHTML(bandValue(raw, fallback))}" aria-label="${label} weight in ${unit}" aria-describedby="s-field-error-band-${field}">
      <span class="s-number__unit">${unit}</span>
      <span class="s-number__error" id="s-field-error-band-${field}" role="alert" hidden></span>
    </span>`,
  });
  const plateSetup = active.plateSetup?.[unit === 'lb' ? 'lb' : 'kg'];
  return `
    ${settingsGroup({
      label: 'Gym profiles',
      anchor: 'equipment-profiles',
      rows: [
        settingsRow({ settingKey: 'activeEquipmentProfileId', label: 'Active profile', icon: 'dumbbell', tone: 'green', control: `<select id="settingsEquipmentProfile" class="s-input s-input--select s-profile-select" aria-label="Equipment profile">${profileOptions}</select>` }),
        settingsRow({ settingKey: 'equipmentTier', label: 'Equipment access', icon: 'home', tone: 'slate', summary: titleCase(state?.settings?.equipmentTier || 'gym'), footnote: 'Derived from the active equipment profile.' }),
        settingsRow({ label: 'Profile name', icon: 'book', tone: 'slate', control: `<input id="settingsEquipmentProfileName" class="s-input s-wide-input" type="text" value="${escapeHTML(active.name)}" maxlength="32" data-setting-draft aria-label="Equipment profile name">` }),
        settingsRow({ label: 'Manage profiles', icon: 'plus', tone: 'blue', footnote: 'Each profile keeps its own kit, plates, dumbbells and band weights.', control: `<span class="s-inline-actions"><button type="button" class="s-action" data-action="equipment-profile-add">Add profile</button><button type="button" class="s-action s-action--danger" data-action="equipment-profile-delete">Delete profile</button></span>` }),
      ],
    })}
    ${settingsGroup({
      label: 'Available equipment',
      anchor: 'equipment',
      rows: [`<div class="s-equipment-grid" role="group" aria-label="Available equipment">${equipmentGrid}</div>`],
      footnote: 'Select everything available in this profile. Program fit and exercise swaps read this kit.',
    })}
    ${settingsGroup({
      label: 'Barbell plates',
      rows: [
        settingsRow({
          label: 'Bar weight',
          icon: 'scale',
          tone: 'teal',
          control: `<span class="s-number">
            <input id="settingsPlateBar" class="s-input s-number__input" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" spellcheck="false" data-setting-draft value="${escapeHTML(plateSetup?.bar ?? '')}" aria-label="Bar weight in ${unit}" aria-describedby="s-field-error-settingsPlateBar">
            <span class="s-number__unit" id="settingsPlateBarUnit">${unit}</span>
            <span class="s-number__error" id="s-field-error-settingsPlateBar" role="alert" hidden></span>
          </span>`,
        }),
        settingsRow({
          label: 'Plates',
          icon: 'scale',
          tone: 'teal',
          control: `<span class="s-number s-number--wide">
            <input id="settingsPlates" class="s-input s-number__input" type="text" inputmode="text" enterkeyhint="done" autocomplete="off" spellcheck="false" data-setting-draft value="${escapeHTML((plateSetup?.plates || []).join(', '))}" placeholder="25, 20, 15, 10" aria-label="Bar plate sizes in ${unit}" aria-describedby="s-field-error-settingsPlates">
            <span class="s-number__error" id="s-field-error-settingsPlates" role="alert" hidden></span>
          </span>`,
          footnote: `Comma-separated plate sizes in ${unit}.`,
        }),
        settingsRow({
          label: 'Pairs you own',
          icon: 'scale',
          tone: 'slate',
          footnote: 'Blank means unlimited; 0 means none.',
          control: `<span class="s-plate-count-wrap"><span class="s-plate-counts" id="settingsPlateCounts"></span><span class="s-number__error" id="settingsPlateCountsError" role="alert" hidden></span></span>`,
        }),
        settingsRow({ label: 'Reset plates', icon: 'activity', tone: 'slate', control: '<button type="button" class="s-action" data-action="equipment-plates-reset">Reset to standard</button>' }),
      ],
    })}
    ${settingsGroup({
      label: 'Dumbbells & bands',
      anchor: 'band-weights',
      rows: [
        settingsRow({
          label: `Dumbbells (${unit})`,
          icon: 'dumbbell',
          tone: 'orange',
          control: `<span class="s-number s-number--wide">
            <input id="settingsDumbbells" class="s-input s-number__input" type="text" inputmode="text" enterkeyhint="done" autocomplete="off" spellcheck="false" data-setting-draft value="${escapeHTML((active.dumbbells?.[unit === 'lb' ? 'lb' : 'kg'] || []).join(', '))}" placeholder="5, 7.5, 10, 12.5" aria-label="Dumbbell weights in ${unit}" aria-describedby="s-field-error-settingsDumbbells">
            <span class="s-number__error" id="s-field-error-settingsDumbbells" role="alert" hidden></span>
          </span>`,
          footnote: `Comma-separated dumbbell weights in ${unit}.`,
        }),
        bandControl('settingsBandLight', 'L', 'Light band', active.bandWeights?.L, 10, 'green'),
        bandControl('settingsBandMed', 'M', 'Medium band', active.bandWeights?.M, 20, 'orange'),
        bandControl('settingsBandHeavy', 'H', 'Heavy band', active.bandWeights?.H, 30, 'red'),
      ],
      footnote: 'Band values are stored in kilograms and shown in your display unit; they feed assisted and banded set loads.',
    })}
    ${settingsGroup({
      label: 'Machine stacks',
      rows: [
        settingsRow({ label: 'Exercise', icon: 'dumbbell', tone: 'purple', control: '<select id="settingsStackExercise" class="s-input s-input--select" aria-label="Machine exercise"></select>' }),
        settingsRow({
          label: 'Weights',
          icon: 'scale',
          tone: 'purple',
          control: `<span class="s-number s-number--wide">
            <input id="settingsStackWeights" class="s-input s-number__input" type="text" inputmode="text" enterkeyhint="done" autocomplete="off" spellcheck="false" data-setting-draft placeholder="5, 10, 15, 20" aria-label="Machine stack weights in ${unit}" aria-describedby="s-field-error-settingsStackWeights">
            <span class="s-number__error" id="s-field-error-settingsStackWeights" role="alert" hidden></span>
          </span>`,
        }),
        settingsRow({ label: 'Save stack', icon: 'plus', tone: 'purple', control: '<button type="button" class="s-action" data-action="save-machine-stack">Save stack</button>' }),
        `<div id="settingsStackList" class="s-stack-list"></div>`,
      ],
      footnote: 'Stack values follow the current display unit. Saved stacks speed up load entry for machines.',
    })}`;
}

/** @param {any} state */
function mapSettingsGroup(state) {
  const prefs = normalizeMapPrefs(readMapPrefs(state));
  const modeLabel = prefs.mode === 'interactive'
    ? (prefs.tileConsent ? 'Interactive map tiles on' : 'Interactive map (tiles not allowed)')
    : prefs.mode === 'hidden' ? 'Hidden' : 'Route only (offline)';
  const modeButtons = `<div class="s-segmented" role="group" aria-label="Map display mode">
    <button type="button" class="s-segmented__chip${prefs.mode === 'route' ? ' is-selected' : ''}" data-action="set-map-mode" data-map-mode="route" aria-pressed="${prefs.mode === 'route'}">Route only</button>
    <button type="button" class="s-segmented__chip${prefs.mode === 'interactive' ? ' is-selected' : ''}" data-action="set-map-mode" data-map-mode="interactive" aria-pressed="${prefs.mode === 'interactive'}">Interactive</button>
    <button type="button" class="s-segmented__chip${prefs.mode === 'hidden' ? ' is-selected' : ''}" data-action="set-map-mode" data-map-mode="hidden" aria-pressed="${prefs.mode === 'hidden'}">Hidden</button>
  </div>`;
  const consentControl = `<button type="button" class="s-action" data-action="set-map-consent" data-allow="${prefs.tileConsent ? 'false' : 'true'}">${prefs.tileConsent ? 'Turn off map tiles' : 'Allow map tiles'}</button>`;
  return settingsGroup({
    label: 'Maps & route privacy',
    anchor: 'map',
    rows: [
      settingsRow({
        id: 'settingsMapModeRow', label: 'Map display', icon: 'map-pin', tone: 'teal',
        summary: modeLabel, control: modeButtons,
        footnote: 'Route only draws your recorded GPS outline on this device with no network requests. Hidden removes maps completely. Interactive loads OpenStreetMap tiles only after you allow them.',
      }),
      settingsRow({
        id: 'settingsMapConsentRow', label: 'Map tile provider consent', icon: 'download', tone: prefs.tileConsent ? 'green' : 'slate',
        summary: prefs.tileConsent ? 'OpenStreetMap tiles allowed' : 'No third-party map requests',
        control: consentControl,
        footnote: TILE_CONSENT_EXPLANATION.message,
      }),
    ],
    footnote: 'Your GPS track, workout sets and notes are never sent to a map tile provider. Changing this affects live, recap and activity maps.',
  });
}

function dataPage(state) {
  const backup = describeLastBackup(state?.lastBackupAt);
  const raw = (() => { try { return localStorage.getItem('hybrid_engine_v2_state') || ''; } catch { return ''; } })();
  const kb = raw ? Math.max(1, Math.round(new Blob([raw]).size / 1024)) : 0;
  const saveMethod = exportAdapterSummary(currentExportAdapter());
  const remoteStatus = cachedRemoteBackupStatus();
  const remoteConfigured = remoteStatus?.configured === true;
  const remoteActionRows = remoteConfigured ? [
    settingsRow({ id: 'settingsRemoteBackupNowRow', label: 'Backup now', icon: 'download', tone: 'green', control: '<button type="button" class="s-action" id="settingsRemoteBackupNowBtn" data-action="remote-backup-now">Back up now</button>' }),
    settingsRow({ id: 'settingsRemoteBackupHistoryRow', label: 'Remote backups', icon: 'clock', tone: 'blue', control: '<button type="button" class="s-action" id="settingsRemoteBackupHistoryBtn" data-action="open-remote-backups-sheet">Restore or manage</button>' }),
    settingsRow({ id: 'settingsRemoteBackupRetryRow', label: 'Pending upload', icon: 'activity', tone: 'orange', hidden: remoteStatus?.pendingUpload !== true, style: remoteStatus?.pendingUpload === true ? '' : 'display:none;', control: '<button type="button" class="s-action" id="settingsRemoteBackupRetryBtn" data-action="remote-backup-retry">Retry upload</button>' }),
    settingsRow({ id: 'settingsRemoteBackupDisconnectRow', label: 'Disconnect server', icon: 'activity', tone: 'slate', control: '<button type="button" class="s-action" id="settingsRemoteBackupDisconnectBtn" data-action="remote-backup-disconnect">Disconnect</button>' }),
  ] : [];
  const autoBackupRows = automaticBackupSupported() ? [
    settingsRow({ id: 'settingsAutoBackupFolderRow', label: 'Backup folder', icon: 'download', tone: 'blue', control: '<button type="button" class="s-action" id="settingsAutoBackupFolderBtn" data-action="auto-backup-folder">Choose</button>' }),
    settingsRow({ id: 'settingsAutoBackupNowRow', label: 'Manual backup', icon: 'download', tone: 'green', control: '<button type="button" class="s-action" id="settingsAutoBackupNowBtn" data-action="auto-backup-now" style="display:none;">Back up now</button>' }),
    settingsRow({ id: 'settingsAutoBackupDisableRow', label: 'Automatic backup', icon: 'activity', tone: 'slate', control: '<button type="button" class="s-action" id="settingsAutoBackupDisableBtn" data-action="auto-backup-disable" style="display:none;">Turn off</button>' }),
  ] : [];
  return `
    ${settingsGroup({
      label: 'Backup',
      rows: [
        `<div class="s-status backup-health" id="settingsBackupHealthStatus"><span class="auto-backup-status__indicator" id="settingsBackupHealthIndicator" aria-hidden="true"></span><span><strong id="settingsBackupHealthLabel">Checking backup status…</strong><small id="settingsBackupHealthDetail"></small></span></div>`,
        settingsRow({ label: 'Create backup', icon: 'download', tone: 'teal', summary: 'OHB v2 archive · training, settings, GPS routes and sensor streams', nav: true, action: 'export-data' }),
        settingsRow({ label: 'Create encrypted backup', icon: 'download', tone: 'purple', summary: 'Password-protected · compact or comprehensive', nav: true, action: 'open-encrypted-export-sheet' }),
        settingsRow({ label: 'Create compact backup', icon: 'download', tone: 'blue', summary: 'Smaller · no GPS routes or sensor streams', nav: true, action: 'export-compact-data' }),
        settingsRow({ label: 'Last export activity', icon: 'clock', tone: backup.stale ? 'orange' : 'green', summary: backup.detail }),
        settingsRow({ label: 'Save method', icon: 'download', tone: 'slate', summary: saveMethod }),
        settingsRow({ label: 'Backup contents', icon: 'book', tone: 'slate', summary: 'What is included, excluded and private', nav: true, action: 'open-backup-contents-sheet' }),
      ],
      footnote: 'Backup archives do not include progress photo images — use Progress → Measures → Export photos for the separate photo ZIP. Unencrypted archives are readable by anyone; credentials are never included. Device-bound Android permissions, backup folders, server credentials and Health Connect grants must be set up again on a new device.',
    })}
    ${settingsGroup({
      label: 'Restore & import',
      rows: [
        settingsRow({ label: 'Import backup', icon: 'download', tone: 'blue', summary: 'Merge or replace · OHB or JSON · encrypted or unencrypted', nav: true, action: 'import-data' }),
        settingsRow({ label: 'Download previous import backup', icon: 'download', tone: 'orange', summary: 'The copy taken before your last import', nav: true, action: 'download-import-backup', id: 'settingsDownloadBackupBtn' }),
        settingsRow({ label: 'Restore previous import backup', icon: 'activity', tone: 'orange', nav: true, action: 'restore-import-backup', id: 'settingsRestoreBackupBtn' }),
        settingsRow({ label: 'Import from another app', icon: 'download', tone: 'green', summary: 'OpenGym · Strong · Hevy CSV', nav: true, action: 'import-external-csv' }),
        settingsRow({ label: 'Check workout volume', icon: 'activity', tone: 'teal', summary: 'Preview and recover historical 0 kg calculation snapshots', nav: true, action: 'open-volume-recovery' }),
      ],
      footnote: 'Merge adds missing records; Replace first saves a recoverable copy. Re-importing is safe. FIT activity files import from Connected services.',
    })}
    ${settingsGroup({
      label: 'Automatic backup',
      rows: [
        `<div class="s-status" id="settingsAutoBackupStatus"><span class="auto-backup-status__indicator" id="settingsAutoBackupIndicator" aria-hidden="true"></span><span><strong id="settingsAutoBackupLabel">Checking automatic backup…</strong><small id="settingsAutoBackupDetail"></small></span></div>`,
        ...autoBackupRows,
      ],
      footnote: 'Android can save complete portable backups to a chosen folder. Photo images use the separate ZIP.',
    })}
    ${settingsGroup({
      label: 'Encrypted remote backup',
      rows: [
        `<div class="s-status" id="settingsRemoteBackupStatus"><span class="auto-backup-status__indicator" id="settingsRemoteBackupIndicator" aria-hidden="true"></span><span><strong id="settingsRemoteBackupLabel">Checking encrypted remote backup…</strong><small id="settingsRemoteBackupDetail"></small></span></div>`,
        settingsRow({ id: 'settingsRemoteBackupConnectRow', label: 'WebDAV server', icon: 'activity', tone: 'purple', summary: 'Nextcloud or any HTTPS WebDAV server · your own server', control: `<button type="button" class="s-action" id="settingsRemoteBackupConnectBtn" data-action="open-remote-backup-sheet">${remoteConfigured ? 'Change' : 'Connect'}</button>` }),
        ...remoteActionRows,
      ],
      footnote: 'Always AES-256-GCM encrypted on this device before upload. Android keeps credentials in Keystore and runs scheduled uploads in the background; browsers keep a session-only connection. Backups stay on your own server.',
    })}
    ${settingsGroup({
      label: 'Other exports',
      rows: [
        settingsRow({ label: 'Training context (JSON)', icon: 'book', tone: 'purple', summary: 'Compact, no personal data', nav: true, action: 'export-training-context' }),
        settingsRow({ label: 'Training context & AI brief', icon: 'book', tone: 'purple', summary: 'Range · Markdown · AI prompt', nav: true, action: 'open-training-context-sheet' }),
        settingsRow({ label: 'Spreadsheet (CSV)', icon: 'download', tone: 'green', summary: 'Workout history', nav: true, action: 'export-csv' }),
        settingsRow({ label: 'Bodyweight (CSV)', icon: 'scale', tone: 'teal', summary: 'Date and weight', nav: true, action: 'export-bodyweight-csv' }),
        settingsRow({ label: 'Measurements (CSV)', icon: 'scale', tone: 'teal', summary: 'Tape and body fat', nav: true, action: 'export-measurements-csv' }),
      ],
      footnote: 'Separate from the backup archive; not a full-app restore.',
    })}
    ${settingsGroup({
      label: 'Storage',
      rows: [
        settingsRow({ label: 'App state text', icon: 'download', tone: 'slate', summary: kb ? `${kb.toLocaleString('en-AU')} KB · routes and photos are separate` : 'Empty' }),
        settingsRow({ label: 'Storage & recovery diagnostics', icon: 'activity', tone: 'blue', summary: 'Local storage, IndexedDB, streams and recovery mirror', nav: true, action: 'open-storage-diagnostics-sheet' }),
      ],
      footnote: 'Data lives only on this device. Uninstalling or clearing browser data removes it; keep a backup.',
    })}
    ${mapSettingsGroup(state)}
    ${settingsGroup({
      label: 'Danger zone',
      rows: [dangerRow({ label: 'Reset all data', description: 'Delete every workout, run, route, measurement, setting and progress photo. Export a backup archive and the separate photo ZIP first.', action: 'reset-all-data' })],
    })}
    <input type="file" id="settingsImportFile" aria-label="Choose backup file to import" accept=".ohb,.json,application/vnd.openhybrid.backup,application/json,application/octet-stream,text/plain" class="hidden-input">
    <input type="file" id="settingsExternalCsvFile" aria-label="Choose a workout CSV" accept=".csv,text/csv" class="hidden-input">
    <input type="file" id="settingsFitFiles" aria-label="Choose FIT activity files" accept=".fit" multiple class="hidden-input">`;
}

/** Health Connect field switches are only live once the athlete has connected. */
function hcToggle(state, field, id, label) {
  const connected = state?.healthConnect?.connected === true;
  const fields = normalizeSyncFields(state?.healthConnect?.syncFields);
  return `<label class="s-switch${connected ? '' : ' is-disabled'}">
    <input type="checkbox" id="${id}" data-hc-field="${field}" ${fields[field] ? 'checked' : ''} ${connected ? '' : 'disabled'} aria-label="${label}">
    <span class="s-switch__track"></span>
  </label>`;
}
function hcDisabled(state) {
  const connected = state?.healthConnect?.connected === true;
  return connected ? {} : { disabled: true, disabledReason: 'Connect Health Connect first.' };
}

/** Connected services: Garmin Connect, Health Connect, FIT import and diagnostics. @param {any} state */
function integrationsPage(state) {
  return renderConnectedServicesBody(state);
}

/** Prominent installed-build version at the top of About. */
function installedVersionPanel() {
  return `<section class="s-data-panel s-version-panel" aria-labelledby="settingsInstalledVersionTitle">
    <p class="s-data-panel__label">Installed version</p>
    <h2 class="s-data-panel__title" id="settingsInstalledVersionTitle">openHybrid v${escapeHTML(APP_VERSION)}</h2>
    <p class="s-version-panel__build">Internal build <span id="settingsInstalledBuildId">${escapeHTML(APP_BUILD_ID)}</span></p>
    <p class="s-data-panel__detail">The version running on this device. This public version and internal build identify the app running here; nothing fetches a newer release automatically.</p>
  </section>`;
}

/**
 * About page body. Public links come from js/support.js; the funding group
 * remains dormant if no verified funding URL is configured.
 * @param {any} state
 * @param {unknown} [fundingUrl]
 */
export function aboutPageHTML(state, fundingUrl = undefined) {
  return `
    ${installedVersionPanel()}
    ${settingsGroup({
      label: 'App',
      rows: [
        settingsRow({ label: 'Updates', icon: 'download', tone: 'blue', summary: 'Manual install · no background update check', footnote: 'OpenHybrid never checks for updates automatically. Install a newer version from the project releases page when you choose to update.' }),
        settingsRow({ label: 'Licences & acknowledgements', icon: 'book', tone: 'slate', summary: 'AGPL-3.0 · third-party notices', nav: true, action: 'open-licenses' }),
      ],
    })}
    ${renderSupportLinksGroup()}
    ${renderSupportFunding(fundingUrl)}
    ${settingsGroup({
      label: 'Diagnostics',
      rows: [
        settingsRow({ label: 'Diagnostics', icon: 'activity', tone: 'green', summary: 'Storage, app data and recovery status', footnote: 'Local only · no account. On-device storage and recovery diagnostics.', nav: true, action: 'open-storage-diagnostics-sheet' }),
      ],
      footnote: 'Your data never leaves this phone unless you export it.',
    })}`;
}

/** Render a category directory page (V3 presentation route). */
function renderSettingsCategory(host, category, state, store) {
  let body;
  if (category.leaves.length === 1 && category.leaves[0] === 'profile') {
    body = `<div class="s-profile-entry-wrap">${profileEntry(state)}</div>`;
  } else {
    const rows = category.leaves
      .filter((leafId) => {
        const meta = SETTINGS_PAGE_META[leafId];
        return !meta?.module || moduleEnabled(state, meta.module);
      })
      .map((leafId) => navRow(leafId, state, store))
      .filter(Boolean);
    body = `${settingsGroup({
      label: `${category.label} settings`,
      id: `settings-category-${category.id}`,
      plain: true,
      rows,
    })}`;
  }
  host.innerHTML = settingsPage({
    title: category.label,
    backLabel: 'Settings',
    backAction: 'back-to-settings',
    intro: category.intro,
    groups: [body],
  });
  const pageEl = host.querySelector('.s-page');
  if (pageEl) mountCollapsingTitle(pageEl);
  return pageEl;
}

/**
 * Render a pushed page. Returns the page element (or null for the directory).
 * Category routes render their leaf directory without changing leaf routes.
 * @param {HTMLElement} host
 * @param {string} route
 * @param {any} state
 * @param {any} store
 */
export function renderSettingsPage(host, route, state, store) {
  const category = settingsCategoryForRoute(route);
  if (category) return renderSettingsCategory(host, category, state, store);
  let page = settingsPageForRoute(route);
  if (page?.redirectTo) {
    const target = settingsPageForRoute(page.redirectTo);
    if (target) page = target;
  }
  if (!page) {
    renderSettingsHome(host, state, store, '');
    return null;
  }
  if (page.id === 'appearance.backgrounds') return renderStudio3BackgroundsPage(host, state, store);
  disposeBackgroundsPage();
  if (page.id === 'appearance') return renderStudio3AppearancePage(host, 'appearance', state, store);
  if (page.id === 'appearance.home') return renderStudio3AppearancePage(host, 'appearance.home', state, store);
  if (page.id === 'appearance.icons') return renderStudio3AppearancePage(host, 'appearance.icons', state, store);
  if (page.id === 'appearance.seasons') return renderStudio3AppearancePage(host, 'appearance.seasons', state, store);
  let body = '';
  let intro = '';
  let footer = '';
  if (page.id === 'once.equipment') body = equipmentPage(state, store);
  else if (page.id === 'data.backup') body = dataPage(state);
  else if (page.id === 'connections.integrations') { body = integrationsPage(state); intro = 'Connect a service, import an activity file or review matching recordings. Everything stays on this phone.'; }
  else if (page.id === 'connections.garmin') { body = renderGarminDetailBody(state); intro = ''; }
  else if (page.id === 'connections.health-connect') { body = renderHealthConnectDetailBody(state); intro = ''; }
  else if (page.id === 'connections.matching') { body = renderActivityMatchingBody(state); intro = ''; }
  else if (page.id === 'connections.diagnostics') { body = renderConnectedDiagnosticsBody(state); intro = 'Sources, sync status, field availability and a privacy-safe export.'; }
  else if (page.id === 'connections.watches') body = settingsGroup({
    label: 'Watches',
    rows: [settingsRow({
      label: 'Import FIT files', icon: 'download', tone: 'blue',
      summary: 'Garmin, Wahoo, Coros, Zwift', nav: true, action: 'import-fit-files',
    })],
    footnote: 'Watches import as FIT files. Nothing pairs over Bluetooth, and the files are read on this phone.',
  });
  else if (page.id === 'connections.coach') body = settingsGroup({ label: 'AI Coach', rows: [settingsRow({ label: 'Not set up', icon: 'sparkle', tone: 'purple', footnote: 'openHybrid has no AI provider or API key. Use Data & backup → Training context to take a compact summary to any external tool.' })] });
  else if (page.id === 'about') body = aboutPageHTML(state);
  else {
    body = genericGroups(page.id, state, store);
    if (page.id === 'training.timers') body += timersPage(state, store);
  }
  if (['training.workout', 'training.progression', 'training.timers', 'training.schedule', 'training.reminders', 'once.look', 'once.modules'].includes(page.id)) {
    body += `<button type="button" class="s-reset-page" data-action="reset-settings-page" data-page="${escapeHTML(page.id)}">Reset ${escapeHTML(page.label)} to defaults</button>`;
  }
  const connectedStudio = ['connections.integrations', 'connections.garmin', 'connections.health-connect', 'connections.matching', 'connections.diagnostics'].includes(page.id);
  host.innerHTML = settingsPage({
    title: page.label,
    backLabel: 'Settings',
    backAction: 'back-to-settings',
    variant: connectedStudio ? 'studio' : undefined,
    groups: [body],
    intro,
    footer,
  });
  const pageEl = host.querySelector('.s-page');
  if (pageEl) mountCollapsingTitle(pageEl);
  return pageEl;
}

/** @param {any} state @param {any} store */
function timersPage(state, store) {
  const rest = state?.settings?.restPeriods || DEFAULT_REST_TIERS;
  const input = (id, label, value, key) => durationControl({ key, id, label, value: formatRestDuration(value) });
  const alert = restAlertPermissionState();
  const alertVisible = alert.supported && state?.settings?.restTimerEnabled !== false;
  const notificationBlocked = alert.notifications !== 'granted' || alert.channel === 'blocked';
  const exactMissing = alert.exact !== 'granted' || alert.approximate === true;
  const alertLabel = notificationBlocked
    ? 'Background rest alerts blocked'
    : exactMissing ? 'Background rest alerts' : 'Background rest alerts on';
  const alertNote = notificationBlocked
    ? (alert.notifications !== 'granted'
      ? 'Allow openHybrid notifications in Android settings.'
      : 'Allow the Rest Timer notification channel in Android settings.')
    : exactMissing
      ? 'Android may delay the alert. Allow exact alarms for reliable timing.'
      : 'One notification when a background rest ends.';
  const canAskNotifications = alert.notifications !== 'granted' && alert.asked !== true;
  const canOpenSettings = alert.channel === 'blocked' || exactMissing;
  const alertAction = canAskNotifications || canOpenSettings
    ? `<button type="button" class="s-action" data-action="request-rest-alert-permissions">${notificationBlocked && canAskNotifications ? 'Allow' : notificationBlocked ? 'Settings' : 'Allow exact'}</button>`
    : '';
  const alertRow = alertVisible
    ? settingsRow({
      label: alertLabel,
      icon: 'clock',
      tone: notificationBlocked ? 'red' : exactMissing ? 'orange' : 'green',
      footnote: alertNote,
      control: alertAction,
    })
    : '';
  return `
    ${alertRow ? settingsGroup({ label: 'Background alerts', rows: [alertRow] }) : ''}
    ${settingsGroup({
      label: 'Rest tiers',
      anchor: 'rest-periods',
      rows: [
        `<div class="s-preset-row" role="group" aria-label="Rest presets">
          <button type="button" class="s-segmented__chip" data-action="rest-preset" data-preset="efficient" aria-pressed="false">Efficient</button>
          <button type="button" class="s-segmented__chip" data-action="rest-preset" data-preset="hypertrophy" aria-pressed="false">Standard</button>
          <button type="button" class="s-segmented__chip" data-action="rest-preset" data-preset="strength" aria-pressed="false">Strength</button>
        </div>`,
        settingsRow({ label: 'Warm-up', icon: 'activity', tone: 'green', control: input('settingsRestWarmup', 'Warm-up rest', rest.warmup, 'restPeriods.warmup') }),
        settingsRow({ label: 'Compound', icon: 'dumbbell', tone: 'red', control: input('settingsRestCompound', 'Compound rest', rest.compound, 'restPeriods.compound') }),
        settingsRow({ label: 'Accessory', icon: 'dumbbell', tone: 'orange', control: input('settingsRestAccessory', 'Accessory rest', rest.accessory, 'restPeriods.accessory') }),
        settingsRow({ label: 'Isolation', icon: 'dumbbell', tone: 'green', control: input('settingsRestIsolation', 'Isolation rest', rest.isolation, 'restPeriods.isolation') }),
      ],
      footnote: 'Warm-up rest is separate from working-set tiers. The timer ± buttons remember a per-exercise working-set override; these are the defaults.',
    })}
`;
}
