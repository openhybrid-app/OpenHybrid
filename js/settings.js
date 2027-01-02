// ==========================================
// SETTINGS
// ==========================================
import {
  saveStateToLocalStorage, commitImportedState, commitImportedStateSafe, cancelPendingLocalSave,
  setPersistenceSuspended, STORAGE_KEY, SAVED_AT_KEY, getProgramById, selectedDay,
  materializeStoredStateRaw, clearSplitStorageForReset, splitStorageActive,
  captureStorageCommittedSnapshot, rollbackCommittedStorage,
} from './state.js';
import {
  writeMirrorConfirmed, mirrorSupported, mirrorImportNotice, clearMirror, mirrorStatus,
} from './state/mirror.js';
import { isDemoActive } from './demo/isolation.js';
function demoBlocked(message = 'Demo mode is temporary. This action is disabled here.') {
  showToast(message, true);
  return true;
}
import {
  putRouteRecords, putRoutes, replaceRouteRecords, replaceRoutes, clearRouteDatabase,
  saveMapToDB, getRoutePreservationSnapshot,
  getAllActivityStreams, putActivityStreams, replaceActivityStreams, pruneActivityStreams,
  getAllActivityStreamKeys, iterateActivityStreamBatches, getAllRouteRecords,
  clearBackupStagingStreams, putBackupStagingStreams, replaceActivityStreamsFromStaging, mergeActivityStreamsFromStaging,
} from './db.js';
import {
  referencedStreamsForState, referencedRecordingIds,
  sanitizeActivityStreamRecord, STREAM_LIMITS,
} from './state/activity-stream-portability.js';
import {
  isUnsupportedExportVersion, parseImport, sanitizeRoutes, sanitizeRouteRecords,
  EXPORT_FORMAT, EXPORT_VERSION, ROUTE_LIMITS,
} from './state/route-portability.js';
import { stateRevision, revisionChanged } from './state/import-safety.js';
import { findPreservedRouteConflict } from './state/import-route-safety.js';
import { CURRENT_SCHEMA_VERSION, isStateMigrationError, migrateState } from './state/migrations.js';
import {
  describeImport, importPreviewLines, mergeStates, replacementReport, withImportDrops,
} from './state/import-merge.js';
import {
  askImportMode, closeImportSheet, setImportBusy, showImportOutcome,
} from './settings/import-sheet.js';
import { buildTrainingContext, trainingContextFilename } from './portability/training-context.js';
import { openTrainingContextSheet } from './portability/training-context-sheet.js';
import {
  setRestTiers, setRestTimerEnabled, setRestOverrides, initRestPersistence, setRestAlertConfig,
  clearRestTimerPersistence, setWorkoutLiveConfig,
} from './timers.js';
import { todayKey, startOfProgramWeek } from './dates.js';
import { formatCount } from './util.js';
import {
  normalizeMapPrefs, readMapPrefs, restoreMapPrefsForDevice, writeMapPrefs,
} from './map/map-preferences.js';
import { stripDeviceLocalForExport } from './portability/export-sanitize.js';
import { restoreDashboardPrefsForDevice } from './ui/customize.js';
import { clearAppearanceDatabase } from './appearance/backgrounds.js';
import { normalizeStrengthGoalsField } from './dashboard/persistence-contract.js';
import { releaseWorkoutWakeLock } from './workout/keep-awake.js';
import { parseWorkoutCsv, previewWorkoutCsvImport, applyWorkoutCsvImport, CSV_IMPORT_LIMITS, decodeCsvBytes } from './portability/import-workout-csv.js';
import { moduleEnabled, setModuleEnabled, applyModuleVisibility, hybridTrainingEnabled, setHybridTraining } from './modules.js';
import {
  applyExperiencePreset, currentExperiencePreset, experiencePresetLabel, markExperienceCustom,
} from './experience-presets.js';
import { applyWorkoutPresentation } from './workout/presentation.js';
import * as equipmentProfiles from './equipment-profiles.js';
import { displayWeightString, fromCanonicalWeight, normalizeWeightUnit, toCanonicalWeight } from './metrics/weight-unit.js';
import { latestWeighIn } from './metrics/bodyweight.js';
import { listPhotos } from './photos/library.js';
import { applyPalette, normalizePalette } from './theme.js';
import { applyThemeTokens } from './theme/tokens.js';
import { normalizeStudio3Prefs, studio3PrefsFromState } from './theme/tokens.studio3.js';
import { updateStudio3Prefs } from './studio3/runtime.js';
import { applyMotionPreference, normalizeMotionPreference } from './ui/motion.js';
import { applyTextSize } from './ui/text-size.js';
import { openLicensesSheet, closeLicensesSheet } from './settings/licenses-sheet.js';
import { looksLikeBodyCsv, parseBodyCsv, applyBodyweightCsvImport } from './portability/import-body-csv.js';
import {
  looksLikeMeasurementsCsv, parseMeasurementsCsv, applyMeasurementsCsvImport, hasBodyFatColumn,
} from './portability/import-measurements-csv.js';
import { openFitImportFlow } from './activities/import-dialog.js';
import { dayCustomActivityTitle } from './activities/titles.js';
import { activeWorkoutWeekKey, activeWorkoutDay } from './workout/one-off-session.js';
import { resolveExercise, EXERCISES } from './exercises/catalog.js';
import { exportResultMessage, saveTextExport, exportBackupArchive, exportProtectedBackupArchive } from './portability/export-service.js';
import { ARCHIVE_MIME, backupArchiveFilename, openBackupArchive, detectBackupArchive } from './portability/backup-archive.js';
import {
  detectEncryptedBackup, openEncryptedBackup, validateNewBackupPassword, backupPasswordHint,
  encryptionAvailable, PBKDF2_DEFAULT_ITERATIONS,
} from './portability/backup-crypto.js';
import { buildBackupCoverage, describeBackupCoverage, normalizeBackupKind, snapshotStats } from './portability/backup-coverage.js';
import { projectStateForMergeCategories, selectionIncludesHistory, describeSelectedCategories } from './portability/restore-categories.js';
import { buildRestorePreview, restorePreviewLines } from './portability/restore-preview.js';
import {
  buildRestoreStateSummary, normalizeRestoredPlanIdentity, restoreStateSummaryLines,
} from './portability/restore-state-summary.js';
import {
  setRestoreResumeHandoff, suppressRestoreAutoAdvance,
} from './portability/restore-handoff.js';
import { clearOnboardingDraft } from './onboarding/draft.js';
import { readLegacyBackupEvents } from './portability/legacy-backup-stream.js';
import { isSplitSnapshot, hasSplitStorageMarkers } from './state/split-storage.js';
import { APP_VERSION } from './constants.js';
import { APP_BUILD_ID } from './build-info.js';
import { describeAutomaticBackupStatus, exportActivityRecorded } from './portability/backup-status.js';
import {
  automaticBackupSupported,
  getAutomaticBackupStatus,
  chooseAutomaticBackupFolder,
  disableAutomaticBackup,
  buildCompleteBackup,
  runAutomaticBackup,
} from './portability/auto-backup.js';
import { askBackupPassword, closeBackupPasswordSheet } from './settings/backup-password-sheet.js';
import {
  askEncryptedExportOptions, openRemoteBackupSetupSheet, openRemoteBackupsHistorySheet,
  openBackupContentsSheet, openStorageDiagnosticsSheet,
} from './settings/backup-sheets.js';
import {
  configureRemoteBackup, updateRemoteBackupPreferences, disconnectRemoteBackup, getRemoteBackupStatus,
  testRemoteConnection, listRemoteBackups, deleteRemoteBackup, openRemoteBackupSource, runRemoteBackup,
  waitForRemoteUploadOutcome, checkScheduledRemoteBackup, retryPendingRemoteUpload,
  describeRemoteBackupStatus, describeBackupHealth, remoteBackupSupported, cachedRemoteBackupStatus,
} from './portability/remote-backup.js';

const _esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Rest tier <-> "m:ss" helpers. Inputs accept "2:30", "150", or "2".
const _fmtRest = (sec) => {
  const n = parseInt(sec, 10) || 0;
  return `${Math.floor(n / 60)}:${(n % 60).toString().padStart(2, '0')}`;
};
const _parseRest = (str) => {
  if (str == null) return null;
  const s = String(str).trim();
  if (!s) return null;
  if (s.includes(':')) {
    const [m, sec] = s.split(':');
    return (parseInt(m, 10) || 0) * 60 + (parseInt(sec, 10) || 0);
  }
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
};
import { showToast } from './state.js';
import { copyTextToClipboard } from './ui/clipboard.js';
import { rearmReminder, notificationsGranted, notificationPermissionState, requestNotificationPermission, cancelReminders } from './notifications.js';
import { confirmModal, textPromptModal } from './ui/confirm-modal.js';
import { isHealthBridgeAvailable, getHealthAvailability, getHealthBackgroundSync, connectAndSync, syncHealthConnect, describeFieldStatus } from './health/health-bridge.js';
import { HEALTH_FIELDS, normalizeSyncFields, selectedFieldIds, isSupportedField } from './health/health-fields.js';
import {
  isGarminBridgeAvailable, getGarminBridgeAvailability, getGarminNativeStatus,
  saveGarminApiKey, clearGarminCredentials, syncGarmin, deleteGarminImportedHealthData,
} from './health/garmin-bridge.js';
import { defaultGarminState } from './health/garmin-model.js';
import { configureGarminNativeSync } from './health/garmin-bridge.js';
import { notifyGarminSurfaceOpened } from './health/garmin-sync.js';
import { setGarminActivityState, resolveGarminReview } from './activities/garmin-ingest.js';
import { buildConnectedDiagnostics, sanitizeDiagnosticsExport, describeProviderError } from './health/connected-diagnostics.js';
import {
  isSafeImageDataUrl,
  validateImport,
  importReasonMessage,
  MAX_IMPORT_BYTES,
} from './state/import-validate.js';
import { SETTINGS_TABS, settingsGroupForLabel, sectionMatchesQuery, firstMatchingRow } from './settings/nav.js';
import { formatGroupedInteger, formatHeightInput, formatNumberInput, formatRestDuration, parseClockTime, parseGroupedInteger, parseHeightInput, parseNumericInput, parseRestInput } from './settings/numeric.js';
import { icon as settingsIcon } from './ui/icons.js';
import { formatPaceValue, normalizePaceUnit } from './analytics/utils.js';
import { SETTINGS_HASH, settingsHashForPage, settingsRouteFromHash } from './settings/route.js';
import { configureSettingsStore, settingsStore } from './settings/store.js';
import { profileSettingsHTML, renderSettingsHome, renderSettingsPage, workoutSettingsHTML } from './settings/render.js';
import { openManagedModal, closeManagedModal, modalStackDepth, suspendManagedModal } from './ui/modal-stack.js';
import { destinationById, SETTINGS_PAGE_DESTINATIONS, SETTINGS_SUBPAGE_DESTINATIONS } from './navigation/destinations.js';
import { captureReturn, goBack, navigationIsTraversing, navigationOrigin, pushNavigation, retireNavigation } from './navigation/history.js';
import { settingAnchor, settingsEntry, settingsEntryByAnchor, settingsPageById, settingsPageForRoute } from './settings/registry.js';
import { SETTINGS_CATEGORIES, settingsCategoryById, settingsCategoryForPage, settingsCategoryForRoute } from './settings/categories.js';
import { REST_PRESETS, restPresetFor } from './settings/rest-presets.js';
import { DEFAULT_REST_TIERS } from './workout/rest-duration.js';
import { openTrainingMaxManager } from './progression/training-max-ui.js';
import { openDeloadRuleSheet } from './progression/policy-ui.js';
import { normalizeDeloadRule } from './progression/policy.js';
import { beginCanonicalSession, findSessionForDay, setSessionContext } from './workout/session-runtime.js';

let _getState;
let _importInFlight = false;
let _garminSettingsBound = false;
const ACTIVE_GPS_STORAGE_KEY = `${STORAGE_KEY}_active_gps_session`;
let _autoBackupUiRequest = 0;
let _remoteBackupUiRequest = 0;
let _lastAutoBackupModel = null;
let _lastRemoteBackupModel = null;
let _settingsGroup = 'profile';
let _settingsHashBound = false;
let _settingsPreviousFocus = null;
let _settingsReturnScroll = 0;
let _settingsRoute = '';
let _settingsNavigation = null;
let _settingsRefreshBound = false;

function _applyResetEffects(page) {
  const state = _getState?.();
  if (!state) return;
  applyWorkoutPresentation(state.settings);
  if (page === 'once.look') {
    _applyTheme(state.settings.theme || 'dark');
    applyPalette(document.documentElement, normalizePalette(state.settings.palette));
    applyMotionPreference(normalizeMotionPreference(state.settings.reducedMotion));
  } else if (page === 'once.modules') {
    applyModuleVisibility(state);
    document.dispatchEvent(new CustomEvent('app:modules-changed', { detail: { reset: true } }));
  } else if (page === 'training.reminders') {
    applyLiveWorkoutNotificationConfig(state);
    if (state.settings.notificationsEnabled) rearmReminder();
    else cancelReminders();
  } else if (page === 'training.timers') {
    setRestTiers(state.settings.restPeriods || DEFAULT_REST_TIERS);
    setRestAlertConfig({ sound: state.settings.restAlertSound !== false, volume: state.settings.restAlertVolume ?? 0.4 });
  }
}

/** Re-apply display-only settings after ANOTHER tab changed them. */
export function applySyncedSettings(keys = []) {
  const state = _getState?.();
  if (!state || typeof document === 'undefined') return;
  const changed = new Set(Array.isArray(keys) ? keys : []);
  if (!changed.size || changed.has('theme') || changed.has('palette')) {
    _applyTheme(state.settings?.theme || 'dark');
    applyPalette(document.documentElement, normalizePalette(state.settings?.palette));
  }
  if (changed.has('textSize')) applyTextSize(state.settings?.textSize || 'default');
  if (changed.has('reducedMotion')) {
    applyMotionPreference(normalizeMotionPreference(state.settings?.reducedMotion));
  }
  if (changed.has('activeWorkoutNotification') || changed.has('activeWorkoutSound') || changed.has('activeWorkoutLockScreen')) {
    applyLiveWorkoutNotificationConfig(state);
  }
  if (!changed.size || changed.has('workoutPresentation')) applyWorkoutPresentation(state.settings);
}

function _showUndoToast(message, onUndo) {
  document.getElementById('settingsUndoToast')?.remove();
  const toast = document.createElement('div');
  toast.id = 'settingsUndoToast';
  toast.className = 's-undo';
  toast.setAttribute('role', 'status');
  toast.innerHTML = `<span>${message}</span><button type="button" class="s-undo__btn">Undo</button>`;
  const close = () => toast.remove();
  toast.querySelector('.s-undo__btn')?.addEventListener('click', () => { close(); onUndo(); });
  document.body.appendChild(toast);
  setTimeout(close, 6000);
}

function _currentSettingsRoute() {
  if (typeof location === 'undefined') return '';
  return settingsRouteFromHash(_settingsRoute || location.hash)?.page || '';
}

function _refreshSettingsSurface() {
  const route = _currentSettingsRoute();
  // A control change re-renders the page; keep the athlete where they were.
  if (route) _showSettings(route, '', { preservePosition: true });
  else {
    const host = document.getElementById('settingsPageHost');
    const state = _getState?.();
    const store = settingsStore();
    if (host && state && store) renderSettingsHome(host, state, store, document.getElementById('settingsSearch')?.value || '');
  }
}

function _openSettingResult(key, trigger) {
  if (!key) return;
  const entry = settingsEntry(key);
  if (entry) {
    const rawPage = String(entry.page || '');
    if (rawPage === 'profile' || rawPage.startsWith('profile.')) {
      openSettings('profile', settingAnchor(entry), trigger);
      return;
    }
    const page = settingsPageById(rawPage);
    if (page) openSettings(page.route, settingAnchor(entry), trigger);
    return;
  }
  if (key === 'profile') {
    openSettings('profile', '', trigger);
    return;
  }
  const page = settingsPageById(key);
  if (page) {
    openSettings(page.route, '', trigger);
    return;
  }
  const category = settingsCategoryById(key) || settingsCategoryForRoute(key);
  if (category) openSettings(category.route, '', trigger);
}

function _numberFieldScope(input) {
  return input?.closest?.('.s-number') || null;
}

function _setNumberFieldError(input, message) {
  const scope = _numberFieldScope(input);
  const error = scope?.querySelector('.s-number__error');
  if (error) {
    error.textContent = message || '';
    error.hidden = !message;
  }
  if (message) input?.setAttribute?.('aria-invalid', 'true');
  else input?.removeAttribute?.('aria-invalid');
}

function _displayNumberFieldValue(input, key) {
  const state = _getState?.();
  const entry = settingsEntry(key);
  if (!entry || !state) return input?.defaultValue || '';
  if (key === 'healthConnect.stepGoal') {
    const value = state?.healthConnect?.stepGoal ?? entry.default ?? 10000;
    return formatGroupedInteger(value);
  }
  const stored = settingsStore()?.get(key);
  if (stored == null || stored === '' || !Number.isFinite(Number(stored))) return '';
  const decimals = Number(input?.getAttribute?.('data-number-decimals') ?? 2);
  if (entry.canonicalWeight === true) {
    const unit = state?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
    const display = fromCanonicalWeight(Number(stored), unit);
    return display == null ? '' : formatNumberInput(display, decimals);
  }
  if (entry.key === 'heightCm') {
    const unit = state?.settings?.measurementUnit === 'in' ? 'in' : 'cm';
    return formatHeightInput(Number(stored), unit);
  }
  if (entry.key === 'restAlertVolume') return formatNumberInput(Number(stored) * 100, decimals);
  return formatNumberInput(Number(stored), decimals);
}

function _revertNumberField(input) {
  if (!input) return;
  _setNumberFieldError(input, '');
  input.value = input.defaultValue || '';
}

let _numberFieldCommitting = false;

/** Commit a direct numeric field. Invalid/empty drafts never write zero. */
function _commitNumberField(input) {
  if (!input || _numberFieldCommitting) return;
  const key = input.getAttribute('data-setting-number') || '';
  const entry = settingsEntry(key);
  const state = _getState?.();
  if (!entry || !state) return;
  const raw = input.value;
  const kind = input.getAttribute('data-number-kind') || (entry.canonicalWeight ? 'weight' : 'number');
  let parsed;
  let value;
  if (kind === 'height') {
    const unit = state?.settings?.measurementUnit === 'in' ? 'in' : 'cm';
    parsed = parseHeightInput(raw, unit);
    if (parsed.ok) value = parsed.value;
  } else if (kind === 'weight') {
    const unit = state?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
    const unitLabel = unit === 'lb' ? 'lb' : 'kg';
    const min = entry.min != null && Number.isFinite(Number(fromCanonicalWeight(entry.min, unit)))
      ? Math.ceil(Number(fromCanonicalWeight(entry.min, unit)) * 100) / 100 : -Infinity;
    const max = entry.max != null && Number.isFinite(Number(fromCanonicalWeight(entry.max, unit)))
      ? Math.floor(Number(fromCanonicalWeight(entry.max, unit)) * 100) / 100 : Infinity;
    parsed = parseNumericInput(raw, {
      min, max, decimals: 2, unit: unitLabel,
      unitAliases: unit === 'lb' ? ['lbs', 'pound', 'pounds'] : ['kg', 'kgs'],
    });
    if (parsed.ok) value = parsed.value;
  } else if (kind === 'percent') {
    parsed = parseNumericInput(raw, { min: 0, max: 100, decimals: 1, unit: '%' });
    if (parsed.ok) value = parsed.value / 100;
  } else if (kind === 'steps') {
    parsed = parseGroupedInteger(raw, { min: entry.min ?? 1000, max: entry.max ?? 50000 });
    if (parsed.ok) value = parsed.value;
  } else {
    const decimals = Number(input.getAttribute('data-number-decimals') ?? 2);
    const integer = input.getAttribute('data-number-integer') === '1';
    parsed = parseNumericInput(raw, {
      min: entry.min ?? -Infinity, max: entry.max ?? Infinity, decimals, integer,
    });
    if (parsed.ok) value = parsed.value;
  }
  if (!parsed.ok) {
    _setNumberFieldError(input, parsed.error || 'Enter a valid number.');
    return;
  }
  _setNumberFieldError(input, '');
  // Blurring before the re-render lets the change event settle before the
  // focused input's row is replaced; otherwise removing a focused control can
  // race its blur handler while innerHTML swaps the page.
  _runCommittedField(input, () => _applySettingControl(key, value), `[data-setting-number="${key}"]`);
}

/** Blur a draft field, apply its save, then restore focus to its replacement row. */
function _runCommittedField(input, apply, preferredSelector = '') {
  if (_numberFieldCommitting) return;
  _numberFieldCommitting = true;
  const rowKey = input.closest?.('[data-setting-key]')?.getAttribute('data-setting-key') || '';
  try {
    if (document.activeElement === input) input.blur();
    apply();
    const scope = document.querySelector('#settingsProfilePanel.active, #settingsPanel.active') || document;
    if (rowKey) {
      const row = [...scope.querySelectorAll('[data-setting-key]')]
        .find((el) => el.getAttribute('data-setting-key') === rowKey);
      const next = (preferredSelector ? row?.querySelector(preferredSelector) : null)
        || row?.querySelector('input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled])');
      next?.focus?.({ preventScroll: true });
    } else if (preferredSelector) {
      // Rows without their own setting key (the four rest tiers share one
      // stored object) still restore focus to the exact replacement field.
      scope.querySelector(preferredSelector)?.focus?.({ preventScroll: true });
    }
  } finally {
    _numberFieldCommitting = false;
  }
}

/** Commit a rest-duration field against the stored rest tiers. */
function _commitDurationField(input) {
  if (!input) return;
  const key = input.getAttribute('data-setting-duration') || '';
  const field = key.startsWith('restPeriods.') ? key.slice('restPeriods.'.length) : '';
  if (!['warmup', 'compound', 'accessory', 'isolation'].includes(field)) return;
  const parsed = parseRestInput(input.value, { allowZero: field === 'warmup' });
  if (!parsed.ok) {
    _setNumberFieldError(input, parsed.error || 'Enter a valid rest duration.');
    return;
  }
  const current = settingsStore()?.get('restPeriods') || { ...DEFAULT_REST_TIERS };
  const next = { ...current, [field]: parsed.seconds };
  _setNumberFieldError(input, '');
  _runCommittedField(input, () => _applySettingControl('restPeriods', next), `[data-setting-duration="${key}"]`);
}

/** Commit a native time input; empty/invalid values never overwrite storage. */
function _commitTimeField(input) {
  if (!input) return;
  const key = input.getAttribute('data-setting-time') || '';
  if (!settingsEntry(key)) return;
  const parsed = parseClockTime(input.value);
  if (!parsed.ok) {
    _setNumberFieldError(input, parsed.error || 'Choose a time.');
    return;
  }
  _setNumberFieldError(input, '');
  _runCommittedField(input, () => _applySettingControl(key, parsed.value));
}

/** Revert a plain draft field (Escape) without letting the overlay close. */
function _revertDraftField(input) {
  if (!input) return;
  input.value = input.defaultValue || '';
  _setNumberFieldError(input, '');
}

function _commitDateField(input) {
  if (!input) return;
  const key = input.getAttribute('data-setting-date') || '';
  const entry = settingsEntry(key);
  if (!entry) return;
  const text = String(input.value || '').trim();
  const scope = _numberFieldScope(input);
  const error = scope?.querySelector('.s-number__error');
  if (text && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    if (error) { error.textContent = 'Use YYYY-MM-DD.'; error.hidden = false; }
    input.setAttribute('aria-invalid', 'true');
    return;
  }
  if (error) { error.hidden = true; error.textContent = ''; }
  input.removeAttribute('aria-invalid');
  _runCommittedField(input, () => _applySettingControl(key, text || null), `[data-setting-date="${key}"]`);
}

/**
 * Apply one registered change. Existing setters remain the owners of side
 * effects (theme application, unit conversion, timers, notifications); the
 * fallback writes through the validated store.
 * @param {string} key
 * @param {any} value
 */
function _applySettingControl(key, value) {
  const entry = settingsEntry(key);
  if (!entry) return;
  // ST6: a canonical-weight setting is stored in kilograms; every control hands
  // us a display number, so convert once here before any setter or validator.
  if (entry.canonicalWeight === true && value != null && value !== '') {
    const appState = _ensureSettings();
    const kg = toCanonicalWeight(value, appState.settings.weightUnit);
    if (kg != null) value = kg;
  }
  const done = () => { _refreshSettingsSurface(); };
  switch (key) {
    case 'weightUnit': setWeightUnit(value); done(); return;
    case 'distanceUnit': setDistanceUnit(value); done(); return;
    case 'theme': setTheme(value); done(); return;
    case 'palette': setPalette(value); done(); return;
    case 'reducedMotion': setReducedMotion(value); done(); return;
    case 'textSize':
      try { settingsStore()?.set('textSize', value); } catch { /* validated by the store */ }
      applyTextSize(document.documentElement, value);
      done();
      return;
    case 'haptics':
      try { settingsStore()?.set('haptics', value); } catch { /* validated by the store */ }
      done();
      return;
    case 'fitnessGoal': setFitnessGoal(value); done(); return;
    case 'weightGoal': setWeightGoal(value); done(); return;
    case 'defaultBodyWeight': {
      const appState = _ensureSettings();
      appState.settings.defaultBodyWeight = value;
      if (!appState.bodyWeightLog) appState.bodyWeightLog = [];
      const today = todayKey();
      const idx = appState.bodyWeightLog.findIndex((entry) => entry.date === today);
      if (idx >= 0) appState.bodyWeightLog[idx].weight = value;
      else appState.bodyWeightLog.push({ date: today, weight: value });
      saveStateToLocalStorage(true);
      const unit = appState.settings.weightUnit === 'lbs' ? 'lbs' : 'kg';
      showToast(`Body weight saved: ${displayWeightString(value, appState.settings.weightUnit, { decimals: 1 })} ${unit === 'lbs' ? 'lb' : 'kg'}`);
      done();
      return;
    }
    case 'healthConnect.stepGoal': {
      try {
        settingsStore()?.set(key, value);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'That setting could not be saved', true);
        return;
      }
      showToast(`Step goal: ${formatCount(_getState?.()?.healthConnect?.stepGoal ?? value)}`);
      done();
      return;
    }
    case 'restPeriods': {
      try {
        settingsStore()?.set('restPeriods', value);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Rest tiers could not be saved', true);
        return;
      }
      setRestTiers(value);
      done();
      return;
    }
    case 'reminderTime': {
      const appState = _ensureSettings();
      appState.settings.reminderTime = { hour: Number(value.hour), minute: Number(value.minute) };
      saveStateToLocalStorage(true);
      rearmReminder();
      const display = `${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}`;
      showToast(`Reminder set for ${display}`);
      done();
      return;
    }
    case 'streakAlertTime': {
      const appState = _ensureSettings();
      appState.settings.streakAlertTime = { hour: Number(value.hour), minute: Number(value.minute) };
      saveStateToLocalStorage(true);
      rearmReminder();
      showToast(`Streak alert set for ${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}`);
      done();
      return;
    }
    case 'fitnessLevel': setFitnessLevel(value); done(); return;
    case 'weekStartDay': setWeekStartDay(value); done(); return;
    case 'fastingDefault': setFastingDefault(value); done(); return;
    case 'notificationsEnabled': {
      if (value !== true) { setNotificationsEnabled(false); done(); return; }
      const permission = notificationPermissionState();
      if (permission === 'granted') { setNotificationsEnabled(true); done(); return; }
      if (permission === 'denied' || permission === 'unsupported') {
        setNotificationsEnabled(false);
        showToast(permission === 'unsupported' ? 'This browser cannot show reminders.' : 'Notifications are blocked in your device settings.', true);
        done();
        return;
      }
      requestNotificationPermission().then(({ granted }) => {
        setNotificationsEnabled(granted === true);
        showToast(granted ? 'Workout reminders enabled' : 'Notification permission was not granted.', !granted);
        _refreshSettingsSurface();
      });
      return;
    }
    case 'activeWorkoutNotification':
    case 'activeWorkoutSound':
    case 'activeWorkoutLockScreen':
      try { settingsStore()?.set(key, value); } catch (error) { showToast(error instanceof Error ? error.message : 'That setting could not be saved', true); }
      applyLiveWorkoutNotificationConfig(_getState?.());
      done();
      return;
    case 'notifWeeklySummary': setNotifToggle('weeklySummary', value); done(); return;
    case 'notifStreak': setNotifToggle('streak', value); done(); return;
    case 'notifMissedWorkout': setNotifToggle('missed', value); done(); return;
    case 'notifFastingStage': setNotifToggle('fasting', value); done(); return;
    case 'restTimerEnabled': setRestTimerEnabledSetting(value); done(); return;
    case 'restAlertSound': setRestAlertSoundSetting(value); done(); return;
    case 'restAlertVolume': setRestAlertVolumeSetting(value); done(); return;
    case 'showPlateHints': setShowPlateHints(value); done(); return;
    case 'autoWarmupRamp': setAutoWarmupRamp(value); done(); return;
    case 'keepAwake': setKeepAwake(value); done(); return;
    case 'livePR': setLivePR(value); done(); return;
    case 'progressionIncrement': setProgressionIncrement(value); done(); return;
    case 'previousValuesScope': setPreviousValuesScope(value); done(); return;
    case 'autoAdvanceWeek': setAutoAdvanceWeek(value); done(); return;
    case 'hybridTraining': toggleHybridTraining(value); done(); return;
    case 'modules.running': toggleModule('running', value); done(); return;
    case 'modules.fasting': toggleModule('fasting', value); done(); return;
    case 'modules.health': toggleModule('health', value); done(); return;
    case 'modules.recovery': toggleModule('recovery', value); done(); return;
    default:
      try { settingsStore()?.set(key, value); done(); }
      catch (error) { showToast(error instanceof Error ? error.message : 'That setting could not be saved', true); }
  }
}


function applyLiveWorkoutNotificationConfig(state) {
  const s = state?.settings || {};
  const lock = String(s.activeWorkoutLockScreen || 'summary');
  setWorkoutLiveConfig({
    enabled: s.activeWorkoutNotification !== false,
    sound: s.activeWorkoutSound !== false,
    visibility: lock === 'full' ? 'public' : lock === 'hidden' ? 'secret' : 'private',
  });
}

function activeWorkoutSettingsTitle(state) {
  const weekKey = activeWorkoutWeekKey(state);
  const day = activeWorkoutDay(state, selectedDay || 'mon');
  const week = state?.weeks?.[weekKey] || {};
  const blueprint = getProgramById(state?.activeProgramId)?.days?.[day];
  const base = week.sessionTitle || blueprint?.title || 'Workout';
  return dayCustomActivityTitle(state, weekKey, day) || base;
}

export function openWorkoutSettings() {
  const sheet = document.getElementById('workoutSettingsSheet');
  const host = document.getElementById('workoutSettingsContent');
  const state = _getState?.();
  const store = settingsStore();
  if (!sheet || !host || !state || !store) return;
  const currentTitle = activeWorkoutSettingsTitle(state);
  const wk = activeWorkoutWeekKey(state);
  const day = activeWorkoutDay(state, selectedDay || 'mon');
  const weekData = state.weeks?.[wk];
  const session = findSessionForDay(weekData, day);
  const ctx = weekData?.sessionContexts?.[session?.sessionOccurrenceId] || {};
  const sessionContextHTML = `<div class="workout-settings-session-context" aria-label="Session context">
    <div class="settings-row">
      <div><strong>Session context</strong><small>Optional, only for this workout. This only records your own context; it is not a diagnosis.</small></div>
    </div>
    <label class="workout-settings-context-check"><input type="checkbox" id="workoutSettingsReduced" ${ctx.reducedTraining === true ? 'checked' : ''}> <span><strong>Reduced training</strong><small>Recorded in history and volume, excluded from progression evidence and return staging.</small></span></label>
    <label class="workout-settings-context-field"><span>Reason (optional)</span><select id="workoutSettingsReducedReason">
      <option value="">Not specified</option>
      ${[['illness', 'Illness'], ['travel', 'Travel'], ['fatigue', 'Fatigue'], ['other', 'Other']].map(([value, label]) => `<option value="${value}"${ctx.reason === value ? ' selected' : ''}>${label}</option>`).join('')}
    </select></label>
    <label class="workout-settings-context-field"><span>Note (optional)</span><input type="text" id="workoutSettingsContextNote" maxlength="140" value="${_esc(ctx.note || '')}" placeholder="Your own words, never inferred"></label>
    <button type="button" class="s-action workout-settings-context-save" data-action="save-session-context">Save session context</button>
  </div>`;
  host.innerHTML = `
    <div class="workout-settings-title-card">
      <div class="workout-settings-title-copy">
        <span class="workout-settings-title-label">Workout</span>
        <strong id="workoutSettingsActivityTitle">${_esc(currentTitle)}</strong>
      </div>
      <button type="button" class="s-action" data-action="rename-active-workout">Rename</button>
    </div>` + workoutSettingsHTML(state, store) + sessionContextHTML;
  sheet.classList.add('active');
  sheet.removeAttribute('inert');
  sheet.setAttribute('aria-hidden', 'false');
  openManagedModal(sheet, { initialFocus: '[data-action="close-workout-settings"]' });
}

export function closeWorkoutSettings() {
  const sheet = document.getElementById('workoutSettingsSheet');
  if (!sheet) return;
  sheet.classList.remove('active');
  sheet.setAttribute('aria-hidden', 'true');
  closeManagedModal(sheet);
}

document.addEventListener('app:state-rolled-back', () => {
  const state = _getState?.();
  if (!state) return;
  try { _refreshSettingsSurface(); } catch (err) { console.warn('Settings re-render after rollback failed:', err); }
  try {
    const s = state.settings || {};
    _applyTheme(s.theme || 'dark');
    applyPalette(document.documentElement, s.palette);
    applyTextSize(document.documentElement, s.textSize);
    applyMotionPreference(normalizeMotionPreference(s.reducedMotion));
    setRestTiers(s.restPeriods);
    setRestTimerEnabled(s.restTimerEnabled);
    setRestAlertConfig({ sound: s.restAlertSound !== false, volume: s.restAlertVolume == null ? 0.4 : s.restAlertVolume });
    setRestOverrides(s.restOverrides || {});
    applyLiveWorkoutNotificationConfig(state);
    if (s.notificationsEnabled) rearmReminder(); else cancelReminders();
  } catch (err) { console.warn('Settings side-effect reconcile failed:', err); }
});

export function initSettings(getStateFn) {
  _getState = getStateFn;
  configureSettingsStore({
    getState: () => _getState(),
    save: () => saveStateToLocalStorage(true),
    onChange: (detail) => {
      if (typeof document !== 'undefined') {
        document.dispatchEvent(new CustomEvent('settings:changed', { detail }));
      }
    },
  });
  // The displayed identifiers come from the bundled APP_VERSION and generated
  // APP_BUILD_ID in settings/render.js; scripts/version.mjs --check and
  // scripts/build-id.mjs --check keep them synced with package.json, Android and
  // the shipped runtime bytes.
  _setupSettingsNavigation();
  _initDesktopSettingsRail();
  if (typeof document !== 'undefined' && !_garminSettingsBound) {
    _garminSettingsBound = true;
    document.addEventListener('app:garmin-synced', () => {
      const page = settingsRouteFromHash(_settingsRoute)?.page || '';
      if (!['integrations', 'diagnostics', 'garmin', 'health-connect', 'activity-matching'].includes(page)) return;
      refreshConnectedServicesStatus().catch(() => {});
      try { _refreshSettingsSurface(); } catch (_) { /* best effort */ }
    });
  }
  if (typeof document !== 'undefined' && !_settingsRefreshBound) {
    _settingsRefreshBound = true;
    document.addEventListener('app:settings-refresh', () => {
      if (!document.getElementById('settingsOverlay')?.classList.contains('active')) return;
      try { _refreshSettingsSurface(); } catch (_) { /* best effort */ }
    });
    document.addEventListener('app:dismiss-settings', () => {
      if (!document.getElementById('settingsOverlay')?.classList.contains('active')) return;
      closeSettings({ replaceHash: true });
    });
  }
  if (!_settingsHashBound && typeof window !== 'undefined') {
    _settingsHashBound = true;
    window.addEventListener('hashchange', applySettingsRouteFromHash);
    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('[data-setting-segment], [data-setting-step], [data-action="open-settings-page"], [data-action="open-settings-category"], [data-action="open-settings-result"], [data-action="open-workout-settings"], [data-action="close-workout-settings"], [data-action="reset-rest-override"], [data-action="reset-settings-page"], [data-action="open-customize"], [data-action="open-licenses"], [data-action="close-licenses"], [data-copy-email], [data-action="apply-experience-preset"], [data-action="restore-experience-layout"], [data-action="open-training-max-manager"], [data-action="open-deload-defaults"], [data-action="save-session-context"]') : null;
      if (!target) return;
      const action = target.getAttribute('data-action');
      if (action === 'apply-experience-preset' || action === 'restore-experience-layout') {
        const restore = action === 'restore-experience-layout';
        const preset = restore ? 'custom' : (target.getAttribute('data-preset') || '');
        const state = _getState?.();
        if (!state || (restore && !state.settings?.experienceCustom) || !applyExperiencePreset(state, /** @type {any} */ (preset))) return;
        applyModuleVisibility(state);
        void saveStateToLocalStorage(true).then((saved) => {
          const active = currentExperiencePreset(state);
          document.dispatchEvent(new CustomEvent('app:modules-changed', { detail: { preset: active, saved, restored: restore } }));
          if (!saved) return;
          document.dispatchEvent(new CustomEvent('app:experience-changed', { detail: { preset: active, label: experiencePresetLabel(active), restored: restore } }));
          showToast(restore ? 'Previous layout restored' : `Experience set to ${experiencePresetLabel(active)}`);
          _refreshSettingsSurface();
          requestAnimationFrame(() => {
            document.querySelector(`#settingsPageHost [data-action="apply-experience-preset"][data-preset="${active}"]`)?.focus?.({ preventScroll: true });
          });
        });
        return;
      }
      if (target.hasAttribute('data-copy-email')) {
        event.preventDefault();
        const email = target.getAttribute('data-copy-email') || '';
        if (!/^[a-z0-9._%+-]+@openhybrid\.app$/i.test(email)) return;
        void copyTextToClipboard(email).then((ok) => {
          showToast(ok ? `${email} copied` : `Could not copy ${email}`, !ok);
        });
        return;
      }
      if (action === 'open-licenses') { openLicensesSheet(); return; }
      if (action === 'close-licenses') { closeLicensesSheet(); return; }
      if (target.hasAttribute('data-setting-segment')) {
        const key = target.getAttribute('data-setting-segment') || '';
        const entry = settingsEntry(key);
        const raw = target.getAttribute('data-value') || '';
        const value = entry?.type === 'number' ? Number(raw) : raw;
        _applySettingControl(key, value);
        return;
      }
      if (target.hasAttribute('data-setting-step')) {
        const key = target.getAttribute('data-setting-step') || '';
        const entry = settingsEntry(key);
        const direction = Number(target.getAttribute('data-direction')) === 1 ? 1 : -1;
        const stored = settingsStore()?.get(key);
        const isUnset = stored == null || stored === ''
          || (entry?.default == null && Number(stored) === 0 && (entry?.min ?? 0) > 0);
        // Decreasing an unset optional value must be a no-op, not a jump to min.
        if (isUnset && direction < 0) return;
        const current = Number(stored ?? entry?.default ?? 0);
        let next = current + direction * (entry?.step || 1);
        if (entry?.key === 'restAlertVolume') next = Math.round((Number(settingsStore()?.get(key) ?? 0.4) * 100) + direction * 5);
        if (entry?.min != null) next = Math.max(entry.min, next);
        if (entry?.max != null) next = Math.min(entry.max, next);
        _applySettingControl(key, entry?.key === 'restAlertVolume' ? next / 100 : next);
        return;
      }
      if (target.getAttribute('data-action') === 'open-settings-page') {
        const page = target.getAttribute('data-context') || '';
        if (page) openSettings(page, '', target);
        return;
      }
      if (target.getAttribute('data-action') === 'open-settings-category') {
        const category = target.getAttribute('data-context') || '';
        if (category) openSettings(category, '', target);
        return;
      }
      if (target.getAttribute('data-action') === 'reset-settings-page') {
        const page = target.getAttribute('data-page') || '';
        confirmModal({ title: 'Reset this page?', message: 'Every setting on this page returns to its default. Logged training is untouched.', confirmLabel: 'Reset page', danger: true })
          .then((confirmed) => {
            if (!confirmed) return;
            const result = settingsStore()?.resetPage(page);
            if (!result) return;
            _applyResetEffects(page);
            _refreshSettingsSurface();
            _showUndoToast(`${result.changed.length} setting${result.changed.length === 1 ? '' : 's'} reset`, () => {
              settingsStore()?.restore(result.before);
              _applyResetEffects(page);
              _refreshSettingsSurface();
            });
          });
        return;
      }
      if (target.getAttribute('data-action') === 'reset-rest-override') {
        const lift = target.getAttribute('data-lift') || '';
        const state = _getState?.();
        if (state && lift) {
          delete state.settings.restOverrides[lift];
          setRestOverrides(state.settings.restOverrides);
          saveStateToLocalStorage(true);
          _refreshSettingsSurface();
        }
        return;
      }
      if (target.getAttribute('data-action') === 'open-workout-settings') { openWorkoutSettings(); return; }
      if (target.getAttribute('data-action') === 'open-training-max-manager') {
        const state = _getState?.();
        if (!state) return;
        openTrainingMaxManager({
          state,
          onSaved: () => { saveStateToLocalStorage(true); try { _refreshSettingsSurface(); } catch (_) {} },
          onClose: () => { try { _refreshSettingsSurface(); } catch (_) {} },
        });
        return;
      }
      if (target.getAttribute('data-action') === 'open-deload-defaults') {
        const state = _getState?.();
        if (!state) return;
        openDeloadRuleSheet({
          title: 'Deload defaults',
          scopeLabel: 'App default',
          policy: { preset: 'double' },
          deloadRule: normalizeDeloadRule(state.settings?.deloadDefaults),
          allowDeloadRule: true,
          onSave: ({ deloadRule }) => {
            if (!state.settings) state.settings = {};
            if (deloadRule) state.settings.deloadDefaults = deloadRule;
            else delete state.settings.deloadDefaults;
            saveStateToLocalStorage(true);
            try { _refreshSettingsSurface(); } catch (_) {}
            showToast(deloadRule ? 'Deload default saved' : 'Deload default reset');
          },
        });
        return;
      }
      if (target.getAttribute('data-action') === 'save-session-context') {
        const state = _getState?.();
        if (!state) return;
        const wk = activeWorkoutWeekKey(state);
        const day = activeWorkoutDay(state, selectedDay || 'mon');
        const week = state.weeks?.[wk];
        if (!week) return;
        let session = findSessionForDay(week, day);
        if (!session) session = beginCanonicalSession(state, { weekKey: wk, dayKey: day });
        if (!session) return;
        const reduced = !!document.getElementById('workoutSettingsReduced')?.checked;
        const reason = document.getElementById('workoutSettingsReducedReason')?.value || '';
        const note = document.getElementById('workoutSettingsContextNote')?.value || '';
        setSessionContext(state, wk, day, { reducedTraining: reduced, ...(reason ? { reason } : {}), note });
        saveStateToLocalStorage(true).then((saved) => {
          if (saved === false) { showToast('Could not save that session context', true); return; }
          showToast(reduced ? 'Recorded as reduced training for this session' : 'Session context saved');
          try { _refreshSettingsSurface(); } catch (_) {}
          try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) {}
        });
        return;
      }
      if (target.getAttribute('data-action') === 'close-workout-settings') { closeWorkoutSettings(); return; }
      if (target.getAttribute('data-action') === 'open-settings-result') {
        _openSettingResult(target.getAttribute('data-context') || '', target);
      }
    });

    document.addEventListener('change', (event) => {
      const el = event.target;
      if (!(el instanceof HTMLInputElement)) return;
      if (el.hasAttribute('data-setting-number')) { _commitNumberField(el); return; }
      if (el.hasAttribute('data-setting-duration')) { _commitDurationField(el); return; }
      if (el.hasAttribute('data-setting-time')) { _commitTimeField(el); return; }
      if (el.hasAttribute('data-setting-date')) { _commitDateField(el); return; }
      if (el.id === 'workoutEquipmentProfile') { selectEquipmentProfile(el.value); return; }
      const toggleKey = el.getAttribute('data-setting-key');
      if (toggleKey && el.type === 'checkbox') { _applySettingControl(toggleKey, el.checked); return; }
      const radioKey = el.getAttribute('data-setting-radio');
      if (radioKey && el.type === 'radio') { _applySettingControl(radioKey, el.value); return; }
      const textKey = el.getAttribute('data-setting-text');
      if (textKey) {
        if (el.id === 'settingsNameInput') return;
        const entry = settingsEntry(textKey);
        _applySettingControl(textKey, entry?.type === 'number' ? Number(el.value) : el.value);
      }
    });

    document.addEventListener('input', (event) => {
      const el = event.target;
      if (!(el instanceof HTMLInputElement)) return;
      if (el.hasAttribute('data-setting-number') || el.hasAttribute('data-setting-duration') || el.hasAttribute('data-setting-time') || el.hasAttribute('data-setting-draft') || el.hasAttribute('data-band-field') || el.hasAttribute('data-setting-pace')) {
        _setNumberFieldError(el, '');
        if (el.hasAttribute('data-plate-count')) {
          const countsError = document.getElementById('settingsPlateCountsError');
          if (countsError) { countsError.textContent = ''; countsError.hidden = true; }
        }
        if (el.hasAttribute('data-setting-draft') || el.hasAttribute('data-band-field') || el.hasAttribute('data-setting-pace')) return;
      }
      if (el.id === 'settingsSearch') {
        const host = document.getElementById('settingsPageHost');
        const state = _getState?.();
        const store = settingsStore();
        if (host && state && store) {
          renderSettingsHome(host, state, store, el.value);
          const next = document.getElementById('settingsSearch');
          if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
        }
        return;
      }
      const sliderKey = el.getAttribute('data-setting-slider');
      if (sliderKey) {
        const entry = settingsEntry(sliderKey);
        _applySettingControl(sliderKey, entry?.key === 'restAlertVolume' ? Number(el.value) / 100 : Number(el.value));
      }
    });

    document.addEventListener('keydown', (event) => {
      const numberField = event.target instanceof Element ? event.target.closest('[data-setting-number]') : null;
      if (numberField) {
        if (event.key === 'Enter') { event.preventDefault(); _commitNumberField(numberField); return; }
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); _revertNumberField(numberField); return; }
      }
      const dateField = event.target instanceof Element ? event.target.closest('[data-setting-date]') : null;
      if (dateField && event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        dateField.value = dateField.defaultValue || '';
        const dateError = _numberFieldScope(dateField)?.querySelector('.s-number__error');
        if (dateError) { dateError.textContent = ''; dateError.hidden = true; }
        dateField.removeAttribute('aria-invalid');
        return;
      }
      const durationField = event.target instanceof Element ? event.target.closest('[data-setting-duration]') : null;
      if (durationField) {
        if (event.key === 'Enter') { event.preventDefault(); _commitDurationField(durationField); return; }
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); _revertNumberField(durationField); return; }
      }
      const timeField = event.target instanceof Element ? event.target.closest('[data-setting-time]') : null;
      if (timeField) {
        if (event.key === 'Enter') { event.preventDefault(); _commitTimeField(timeField); return; }
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); _revertNumberField(timeField); return; }
      }
      const paceField = event.target instanceof Element ? event.target.closest('[data-setting-pace]') : null;
      if (paceField) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); _revertNumberField(paceField); return; }
        if (event.key === 'Enter') { event.preventDefault(); paceField.blur(); return; }
      }
      const bandField = event.target instanceof Element ? event.target.closest('[data-band-field]') : null;
      if (bandField) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); _revertNumberField(bandField); return; }
        if (event.key === 'Enter') { event.preventDefault(); bandField.blur(); return; }
      }
      const draftField = event.target instanceof Element ? event.target.closest('[data-setting-draft]') : null;
      if (draftField) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); _revertDraftField(draftField); return; }
        if (event.key === 'Enter') { event.preventDefault(); draftField.blur(); return; }
      }
      const overlay = document.getElementById('settingsOverlay');
      if (!overlay?.classList.contains('active') || event.defaultPrevented || modalStackDepth()) return;
      if (event.key === 'Escape') { event.preventDefault(); backSettingsRoute(); return; }
      if (event.key !== 'Tab') return;
      const panel = document.querySelector('#settingsProfilePanel.active, #settingsPanel.active');
      if (!panel) return;
      const focusables = [...panel.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.getClientRects().length > 0);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }
}

function _settingsSections() {
  return [...document.querySelectorAll('#settingsPanel .settings-section')];
}

/** Is this card hidden by a feature-module switch (not by the search filter)? */
function _sectionEnabledByModules(section) {
  const moduleId = section.getAttribute('data-module');
  return !moduleId || moduleEnabled(_getState?.(), moduleId);
}

function _setupSettingsNavigation() {
  const tabs = document.getElementById('settingsTabs');
  const search = document.getElementById('settingsSearch');
  if (!tabs) return;
  const sections = _settingsSections();
  sections.forEach((section) => {
    const label = section.querySelector('.settings-section-label:not(.settings-section-label--sub)')?.textContent?.trim() || '';
    section.dataset.settingsGroup = settingsGroupForLabel(label);
  });
  if (!tabs.childElementCount) {
    // These are FILTERS over one scrolling list, not a tablist with tabpanels.
    // Claiming role="tab" made assistive tech announce a nonexistent tabpanel
    // relationship (arrow keys, aria-controls, one-panel-per-tab). Buttons with
    // aria-pressed describe exactly what happens.
    tabs.setAttribute('role', 'group');
    tabs.innerHTML = SETTINGS_TABS.map((tab) => `<button type="button" class="settings-tab" data-settings-tab="${tab.id}" aria-pressed="false">${tab.label}</button>`).join('');
    tabs.addEventListener('click', (event) => {
      const button = /** @type {HTMLElement|null} */ (event.target instanceof Element ? event.target.closest('[data-settings-tab]') : null);
      if (!button) return;
      _settingsGroup = button.getAttribute('data-settings-tab') || 'profile';
      const input = document.getElementById('settingsSearch');
      if (input) input.value = '';
      const body = document.querySelector('#settingsPanel .settings-body');
      if (body) body.scrollTop = 0;
      _applySettingsFilter();
    });
    search?.addEventListener('input', () => {
      const body = document.querySelector('#settingsPanel .settings-body');
      if (body) body.scrollTop = 0;
      _applySettingsFilter();
    });
  }
  if (!document.getElementById('settingsNoResults')) {
    const empty = document.createElement('p');
    empty.id = 'settingsNoResults';
    empty.className = 'settings-empty';
    empty.setAttribute('role', 'status');
    empty.textContent = 'No settings match that search.';
    empty.hidden = true;
    document.querySelector('#settingsPanel .settings-body')?.appendChild(empty);
  }
  _applySettingsFilter();
}

function _applySettingsFilter() {
  const query = (document.getElementById('settingsSearch')?.value || '').trim().toLowerCase();
  let shown = 0;
  let firstHit = null;
  _settingsSections().forEach((section) => {
    const inGroup = !!query || section.dataset.settingsGroup === _settingsGroup;
    const matches = sectionMatchesQuery(section, query, {
      isModuleEnabled: (moduleId) => moduleEnabled(_getState?.(), moduleId),
    });
    section.hidden = !(inGroup && matches);
    section.querySelectorAll('.settings-search-hit').forEach((row) => row.classList.remove('settings-search-hit'));
    // The no-results state must agree with what the athlete can actually see:
    // a card hidden by a module switch does not count just because its words
    // match, or the panel would look empty with no explanation.
    if (!section.hidden && _sectionEnabledByModules(section)) {
      shown++;
      if (!firstHit && query) {
        firstHit = firstMatchingRow(section, query, {
          isModuleEnabled: (moduleId) => moduleEnabled(_getState?.(), moduleId),
        });
      }
    }
  });
  if (firstHit) {
    firstHit.classList.add('settings-search-hit');
    const body = document.querySelector('#settingsPanel .settings-body');
    if (body) {
      const rowRect = firstHit.getBoundingClientRect();
      const bodyRect = body.getBoundingClientRect();
      if (rowRect.top < bodyRect.top || rowRect.bottom > bodyRect.bottom) {
        body.scrollTop += rowRect.top - bodyRect.top - Math.max(0, (bodyRect.height - rowRect.height) / 2);
      }
    }
  }
  document.querySelectorAll('#settingsTabs [data-settings-tab]').forEach((button) => {
    const active = !query && button.getAttribute('data-settings-tab') === _settingsGroup;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const empty = document.getElementById('settingsNoResults');
  if (empty) empty.hidden = shown > 0;
}

// ==========================================
// ROUTE — /settings and /settings/profile
//
// The app is a static PWA (GitHub Pages under a sub-path and an Android
// WebViewAssetLoader origin), so a History-API path cannot be refreshed without
// a server rewrite. The route token is therefore kept in the hash and still
// reads as `/settings`:
//   #/settings            Settings
//   #/settings/profile    Profile
//   #/settings/<page>     a future settings page
// Legacy `#profile` / `#settings` hashes redirect to the canonical route.
// ==========================================

function _homeUrl() {
  return `${location.pathname}${location.search}`;
}

function settingsReturnLabel() {
  const route = settingsRouteFromHash(_settingsRoute);
  if (route) {
    if (route.page === 'profile') return 'Profile';
    return settingsPageForRoute(route.page)?.label
      || settingsCategoryForRoute(route.page)?.label
      || 'Settings';
  }
  const active = document.querySelector('.view-container.active')?.id;
  return ({ 'view-home': 'Home', 'view-workout': 'Train', 'view-analytics': 'Progress', 'view-program': 'Plans' })[active] || 'Home';
}

function paintSettingsBackLabel(panel, fallback) {
  const back = panel?.querySelector('[data-action="back-to-settings"], [data-action="close-settings"]:not([hidden])');
  if (!back) return;
  const currentPage = settingsRouteFromHash(_settingsRoute)?.page || '';
  const subpage = ['garmin', 'health-connect', 'activity-matching'].includes(currentPage);
  const label = subpage ? 'Connected services' : (navigationOrigin('settings') || fallback);
  back.setAttribute('aria-label', `Back to ${label}`);
  back.classList.toggle('s-back--compact', !subpage && label.length > 16);
  const text = back.querySelector('span:last-child');
  if (text) text.textContent = label;
}

function _findSettingAnchorTarget(root, anchor) {
  if (!root) return null;
  const entry = settingsEntryByAnchor(anchor) || settingsEntry(anchor);
  const key = entry ? entry.key : String(anchor);
  const slug = entry ? settingAnchor(entry) : String(anchor);
  const byKey = [...root.querySelectorAll('[data-setting-key]')]
    .find((el) => el.getAttribute('data-setting-key') === key);
  if (byKey) return byKey;
  return [...root.querySelectorAll('[data-setting-anchor]')]
    .find((el) => el.getAttribute('data-setting-anchor') === slug || el.getAttribute('data-setting-anchor') === String(anchor)) || null;
}

function _scrollToSettingAnchor(root, page, anchor) {
  if (!anchor) return;
  const overlay = document.getElementById('settingsOverlay');
  setTimeout(() => {
    if (!overlay?.classList.contains('active') || _settingsRoute !== settingsHashForPage(page) + '/' + anchor) return;
    const target = _findSettingAnchorTarget(root, anchor);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('is-pulse');
    setTimeout(() => target.classList.remove('is-pulse'), 1200);
  }, 60);
}

/** Studio 2.0 desktop Settings category rail (same routes/owner as mobile). */
function _initDesktopSettingsRail() {
  const rail = typeof document !== 'undefined' ? document.getElementById('settingsDesktopRail') : null;
  if (!rail) return;
  if (rail.dataset.studioRail !== '1') {
    rail.dataset.studioRail = '1';
    const item = (iconName, label, attrs = '', extraClass = '') => `<button type="button" class="s-rail__item${extraClass}" aria-label="${String(label ?? '')}" ${attrs}><span class="s-rail__icon" aria-hidden="true">${settingsIcon(iconName, { size: 18 })}</span><span class="s-rail__label">${String(label ?? '')}</span></button>`;
    rail.innerHTML = `
      <div class="s-rail__brand" aria-hidden="true"><span class="s-rail__brand-lockup"><span class="brand-mark"><i></i><i></i><b></b></span><span class="s-rail__brand-word">open<span>Hybrid</span></span></span><span class="s-rail__brand-tag">Studio 3.0</span></div>
      <p class="s-rail__section">Settings</p>
      <button type="button" class="s-rail__item" data-settings-rail="home" aria-label="All settings"><span class="s-rail__icon" aria-hidden="true">${settingsIcon('sliders', { size: 18 })}</span><span class="s-rail__label">All settings</span></button>
      ${SETTINGS_CATEGORIES.map((category) => item(category.icon, category.label, `data-settings-rail="${String(category.route)}"`)).join('')}
      <div class="s-rail__foot">
        <button type="button" class="s-rail__item s-rail__item--quiet" data-settings-rail="app" aria-label="Back to app"><span class="s-rail__icon" aria-hidden="true">${settingsIcon('home', { size: 18 })}</span><span class="s-rail__label">Back to app</span></button>
      </div>`;
    rail.addEventListener('click', (event) => {
      const target = /** @type {HTMLElement|null} */ (event.target instanceof Element ? event.target.closest('[data-settings-rail]') : null);
      if (!target) return;
      const route = target.getAttribute('data-settings-rail') || '';
      if (route === 'app') { closeSettings(); return; }
      if (route === 'home') { openSettings(''); return; }
      openSettings(route);
    });
  }
}

function _syncDesktopSettingsRail(page = '') {
  const rail = typeof document !== 'undefined' ? document.getElementById('settingsDesktopRail') : null;
  if (!rail) return;
  const direct = settingsCategoryForRoute(page);
  const byPage = !direct && page ? settingsCategoryForPage(page) : null;
  const activeRoute = direct?.route || byPage?.route || 'home';
  rail.querySelectorAll('[data-settings-rail]').forEach((item) => {
    const selected = item.getAttribute('data-settings-rail') === activeRoute;
    item.classList.toggle('is-active', selected);
    if (selected) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
  });
}

function _showSettings(page, anchor = '', options = {}) {
  const overlay = document.getElementById('settingsOverlay');
  const panel = document.getElementById('settingsPanel');
  const profilePanel = document.getElementById('settingsProfilePanel');
  if (!overlay || !panel || !profilePanel) return;
  const preservePosition = options.preservePosition === true;
  _settingsRoute = location.hash;
  const pageHost = document.getElementById('settingsPageHost');
  const previousScroll = preservePosition ? (pageHost?.scrollTop || 0) : 0;
  const activeRowKey = preservePosition
    ? document.activeElement?.closest?.('[data-setting-key]')?.getAttribute('data-setting-key') || null
    : null;

  if (!overlay.classList.contains('active')) {
    _settingsPreviousFocus = document.activeElement;
    _settingsReturnScroll = window.scrollY || 0;
    overlay.classList.add('active');
    overlay.removeAttribute('inert');
    overlay.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('settings-route');
    document.getElementById('app-root')?.setAttribute('inert', '');
    document.querySelector('.bottom-nav')?.setAttribute('inert', '');
  }

  if (page === 'profile') {
    panel.classList.remove('active');
    profilePanel.classList.add('active');
    const rootHeader = document.getElementById('settingsRootHeader');
    if (rootHeader) rootHeader.hidden = true;
    const profileHost = document.getElementById('settingsProfileContent');
    const profileState = _getState?.();
    const profileScroller = profilePanel.querySelector('.settings-body');
    const previousProfileScroll = preservePosition ? (profileScroller?.scrollTop || 0) : 0;
    const activeProfileKey = preservePosition
      ? document.activeElement?.closest?.('[data-setting-key]')?.getAttribute('data-setting-key') || null
      : null;
    if (profileHost && profileState) {
      profileHost.innerHTML = profileSettingsHTML(profileState, settingsStore());
      _refreshAvatar();
    }
    paintSettingsBackLabel(profilePanel, 'Settings');
    if (preservePosition) {
      if (profileScroller) profileScroller.scrollTop = previousProfileScroll;
      if (activeProfileKey) {
        const row = [...profilePanel.querySelectorAll('[data-setting-key]')]
          .find((el) => el.getAttribute('data-setting-key') === activeProfileKey);
        const next = row?.querySelector('input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled])');
        next?.focus?.({ preventScroll: true });
      }
    } else if (!options.restoring) {
      requestAnimationFrame(() => {
        profilePanel.querySelector('[data-action="back-to-settings"]')?.focus?.();
      });
    }
    if (anchor && !options.restoring) _scrollToSettingAnchor(profilePanel, page, anchor);
  } else {
    profilePanel.classList.remove('active');
    panel.classList.add('active');
    const rootHeader = document.getElementById('settingsRootHeader');
    if (rootHeader) rootHeader.hidden = !!(page && (settingsPageForRoute(page) || settingsCategoryForRoute(page)));
    const host = document.getElementById('settingsPageHost');
    const state = _getState?.();
    const store = settingsStore();
    if (host && state && store) {
      if (page) renderSettingsPage(host, page, state, store);
      else renderSettingsHome(host, state, store, options.query ?? document.getElementById('settingsSearch')?.value ?? '');
      host.dataset.remoteConfigured = String(cachedRemoteBackupStatus()?.configured === true);
    }
    paintSettingsBackLabel(page ? host : panel, page ? 'Settings' : 'Home');
    _syncDesktopSettingsRail(page || '');
    if (host) host.scrollTop = preservePosition ? previousScroll : 0;
    _syncSettingsUI();
    _setupSettingsNavigation();
    if (['integrations', 'diagnostics', 'garmin', 'health-connect', 'activity-matching'].includes(page)) {
      setTimeout(() => {
        refreshConnectedServicesStatus().catch(() => {});
        if (['integrations', 'garmin', 'activity-matching'].includes(page)) {
          notifyGarminSurfaceOpened(() => _getState?.(), saveStateToLocalStorage, {
            onStateChange: () => { try { _refreshSettingsSurface(); } catch (_) { /* surface refresh best effort */ } },
          }).catch(() => {});
        }
      }, 0);
    }
    if (!preservePosition && !options.restoring) (page ? host : panel)?.querySelector('[data-action="back-to-settings"], [data-action="close-settings"]:not([hidden])')?.focus({ preventScroll: true });
    if (preservePosition && activeRowKey && host) {
      // The control the athlete just pressed was destroyed by the re-render.
      // Focus its replacement and restore the scroll, never the top of the page.
      const row = [...host.querySelectorAll('[data-setting-key]')]
        .find((el) => el.dataset.settingKey === activeRowKey);
      const next = row?.querySelector('input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])');
      next?.focus?.({ preventScroll: true });
      host.scrollTop = previousScroll;
    }
    if (anchor && !options.restoring) _scrollToSettingAnchor(host, page, anchor);
  }
}

function _hideSettings() {
  const overlay = document.getElementById('settingsOverlay');
  const panel = document.getElementById('settingsPanel');
  const profilePanel = document.getElementById('settingsProfilePanel');
  _settingsRoute = '';
  const search = document.getElementById('settingsSearch');
  if (search) search.value = '';
  panel?.classList.remove('active');
  profilePanel?.classList.remove('active');
  overlay?.classList.remove('active');
  overlay?.setAttribute('aria-hidden', 'true');
  overlay?.setAttribute('inert', '');
  document.documentElement.classList.remove('settings-route');
  document.getElementById('app-root')?.removeAttribute('inert');
  document.querySelector('.bottom-nav')?.removeAttribute('inert');
  const restoreY = _settingsReturnScroll || 0;
  window.scrollTo(0, restoreY);
  const previous = _settingsPreviousFocus;
  _settingsPreviousFocus = null;
  try { previous?.focus?.({ preventScroll: true }); } catch { /* best effort */ }
}

function resolveSettings(page, anchor = '') {
  // Studio 3 appearance subpages share the /settings/appearance prefix:
  // #/settings/appearance/home|icons|seasons|backgrounds arrive as page='appearance' + rest[0].
  if (page === 'appearance' && ['home', 'icons', 'seasons', 'backgrounds'].includes(anchor)) {
    const subRoute = `appearance/${anchor}`;
    if (settingsPageForRoute(subRoute)) { page = subRoute; anchor = ''; }
  }
  let entry = settingsPageForRoute(page);
  if (entry?.redirectTo) {
    entry = settingsPageForRoute(entry.redirectTo) || entry;
    page = entry.route;
  }
  const category = settingsCategoryForRoute(page);
  const gate = entry && destinationById(SETTINGS_PAGE_DESTINATIONS[entry.id] || SETTINGS_SUBPAGE_DESTINATIONS[entry.id])?.module;
  const setting = anchor ? (settingsEntryByAnchor(anchor) || settingsEntry(anchor)) : null;
  const settingMatchesPage = !!setting && (
    page === 'profile'
      ? (setting.page === 'profile' || String(setting.page || '').startsWith('profile.'))
      : setting.page === entry?.id
  );
  const settingAvailable = !!setting && (!setting.visibleWhen || setting.visibleWhen(_getState?.()));
  let target = '';
  if (page === 'profile') target = 'profile';
  else if (entry) target = !gate || moduleEnabled(_getState?.(), gate) ? page : '';
  else if (category) target = category.route;
  return {
    page: target,
    anchor: settingMatchesPage && settingAvailable ? anchor : '',
  };
}

function showResolvedSettings(route, options = {}) {
  const { page, anchor } = route;
  const canonical = settingsHashForPage(page) + (anchor ? '/' + anchor : '');
  if (location.hash !== canonical) history.replaceState(history.state, '', canonical);
  _showSettings(page, anchor, options);
}

export function applySettingsRouteFromHash() {
  if (typeof window === 'undefined' || location.hash === _settingsRoute || navigationIsTraversing()) return;
  const route = settingsRouteFromHash(location.hash);
  if (route) showResolvedSettings(resolveSettings(route.page, route.rest[0]));
  else if (_settingsRoute) _hideSettings();
}

/** Give a directly loaded leaf the same parent traversal as a local push. */
export function hasSettingsDeepLink() {
  return typeof location !== 'undefined' && !!settingsRouteFromHash(location.hash);
}

export function initializeSettingsDeepLink(onReturn) {
  if (!hasSettingsDeepLink()) return;
  const route = settingsRouteFromHash(location.hash);
  if (!route) return;
  const target = resolveSettings(route.page, route.rest[0]);
  history.replaceState(history.state, '', _homeUrl());
  openSettings('', '', undefined, onReturn);
  if (target.page) openSettings(target.page, target.anchor);
}

/** Open a Settings route through the shell. Settings owns its live search and page. */
export function openSettings(page = '', anchor = '', trigger = document.activeElement, onReturn = null) {
  const target = resolveSettings(settingsPageById(page)?.route || page, anchor);
  const url = settingsHashForPage(target.page) + (target.anchor ? '/' + target.anchor : '');
  if (_settingsRoute === url) return;
  const prior = settingsRouteFromHash(_settingsRoute);
  let sheet = !prior && suspendManagedModal(trigger);
  const priorEntry = _settingsNavigation;
  const shell = document.querySelector('.view-container.active');
  const host = document.getElementById('settingsPageHost');
  const overlay = document.getElementById('settingsOverlay');
  const query = document.getElementById('settingsSearch')?.value || '';
  const restore = prior ? captureReturn(overlay, trigger, host) : captureReturn(shell, trigger);
  const entry = pushNavigation({
    owner: 'settings', url, label: sheet?.label || settingsReturnLabel(),
    back: () => {
      _settingsNavigation = priorEntry;
      if (prior) showResolvedSettings(resolveSettings(prior.page, prior.rest[0]), { restoring: true, query });
      else {
        _hideSettings();
        onReturn?.();
      }
      if (sheet) sheet.resume();
      else restore();
    },
    forward: () => {
      if (sheet) sheet = suspendManagedModal(document.activeElement);
      _settingsNavigation = entry;
      showResolvedSettings(resolveSettings(target.page, target.anchor));
    },
  });
  entry.priorSettingsEntry = priorEntry;
  _settingsNavigation = entry;
  // A route opened from a closing sheet is painted immediately while its
  // history entry waits for that sheet's marker to be consumed.
  _showSettings(target.page, target.anchor);
  _settingsRoute = url;
}

export function closeSettings(options = {}) {
  if (!options.replaceHash && goBack('settings')) return;
  if (options.replaceHash) {
    for (let entry = _settingsNavigation; entry; entry = entry.priorSettingsEntry) retireNavigation(entry);
  }
  _settingsNavigation = null;
  history.replaceState(history.state, '', _homeUrl());
  _hideSettings();
}

export function backToSettings() {
  if (goBack('settings')) return;
  const currentRoute = settingsRouteFromHash(_settingsRoute);
  const currentPage = currentRoute?.page || '';
  if (['garmin', 'health-connect', 'activity-matching'].includes(currentPage)) {
    showResolvedSettings({ page: 'integrations', anchor: '' });
    return;
  }
  if (currentPage === 'appearance' && currentRoute?.rest?.[0] && ['home', 'icons', 'seasons', 'backgrounds'].includes(currentRoute.rest[0])) {
    showResolvedSettings({ page: 'appearance', anchor: '' });
    return;
  }
  showResolvedSettings({ page: '', anchor: '' });
}

export function backSettingsRoute() {
  if (_settingsRoute === SETTINGS_HASH) closeSettings();
  else backToSettings();
}

// ==========================================
// SYNC UI → STATE
// ==========================================
function _plateUnit(appState) {
  return appState.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
}

function _renderPlateCounts(setup, unit) {
  const host = document.getElementById('settingsPlateCounts');
  if (!host) return;
  host.innerHTML = setup.plates.map((plate) => {
    const count = setup.counts?.[String(plate)];
    return `<label class="settings-plate-count"><span>${plate}</span><input type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" data-setting-draft data-plate-count="${plate}" value="${count == null ? '' : count}" placeholder="∞" aria-label="${plate} ${unit} plates, pairs owned"></label>`;
  }).join('');
}

let _stackExercises = null;
function _machineExercises() {
  if (_stackExercises) return _stackExercises;
  _stackExercises = EXERCISES
    .filter((exercise) => (exercise.equipment || []).some((key) => key === 'machine' || key === 'cables'))
    .map((exercise) => ({ id: exercise.id, name: exercise.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return _stackExercises;
}

function _renderMachineStacks(appState, unit) {
  const select = document.getElementById('settingsStackExercise');
  if (select && select.options.length === 0) {
    select.innerHTML = _machineExercises()
      .map((exercise) => `<option value="${_esc(exercise.id)}">${_esc(exercise.name)}</option>`)
      .join('');
  }
  const host = document.getElementById('settingsStackList');
  if (!host) return;
  const profile = equipmentProfiles.getActiveEquipmentProfile(appState);
  const key = unit === 'lb' ? 'lb' : 'kg';
  const stacks = equipmentProfiles.normalizeMachineStacks(profile.machineStacks);
  const entries = Object.entries(stacks).filter(([, stack]) => stack.unit === key);
  host.innerHTML = entries.length
    ? entries.map(([id, stack]) => {
      const name = resolveExercise(id)?.name || id;
      return `<div class="settings-stack-row"><span><strong>${_esc(name)}</strong> · ${stack.weights.join(', ')} ${key}</span><button type="button" class="settings-text-btn" data-action="remove-machine-stack" data-exercise="${_esc(id)}">Remove</button></div>`;
    }).join('')
    : `<div class="settings-hint">No ${key} stacks saved yet.</div>`;
}

function _syncPlateSetupUI(appState) {
  const unit = _plateUnit(appState);
  const setup = equipmentProfiles.getActivePlateSetup(appState, unit);
  const barInput = document.getElementById('settingsPlateBar');
  if (barInput && document.activeElement !== barInput) { barInput.value = setup.bar; barInput.defaultValue = String(setup.bar); _setNumberFieldError(barInput, ''); }
  const platesInput = document.getElementById('settingsPlates');
  if (platesInput && document.activeElement !== platesInput) { platesInput.value = setup.plates.join(', '); platesInput.defaultValue = platesInput.value; _setNumberFieldError(platesInput, ''); }
  const barUnit = document.getElementById('settingsPlateBarUnit');
  if (barUnit) barUnit.textContent = unit;
  const countsError = document.getElementById('settingsPlateCountsError');
  if (countsError) { countsError.textContent = ''; countsError.hidden = true; }
  _renderPlateCounts(setup, unit);

  const dumbbells = equipmentProfiles.getActiveDumbbells(appState, unit);
  const dumbbellInput = document.getElementById('settingsDumbbells');
  if (dumbbellInput && document.activeElement !== dumbbellInput) { dumbbellInput.value = dumbbells.join(', '); dumbbellInput.defaultValue = dumbbellInput.value; _setNumberFieldError(dumbbellInput, ''); }
  _renderMachineStacks(appState, unit);
}

function _syncSettingsUI() {
  if (!_getState) return;
  const appState = _getState();
  const s = appState.settings || {};
  void _syncAutomaticBackupUI();
  void _syncRemoteBackupUI();

  const restoreBackupBtn = document.getElementById('settingsRestoreBackupBtn');
  if (restoreBackupBtn) restoreBackupBtn.style.display = hasImportBackup() ? '' : 'none';
  const downloadBackupBtn = document.getElementById('settingsDownloadBackupBtn');
  if (downloadBackupBtn) downloadBackupBtn.style.display = hasImportBackup() ? '' : 'none';

  document.querySelectorAll('[data-module-toggle]').forEach((input) => {
    input.checked = moduleEnabled(appState, input.getAttribute('data-module-toggle'));
  });
  document.querySelectorAll('[data-hybrid-toggle]').forEach((input) => {
    input.checked = hybridTrainingEnabled(appState);
  });

  // Equipment profiles: the selector and active name reflect the stored
  // profiles; the checkboxes below edit the active profile's kit.
  const profiles = equipmentProfiles.ensureEquipmentProfiles(appState);
  const activeProfile = equipmentProfiles.getActiveEquipmentProfile(appState);
  const profileSelect = document.getElementById('settingsEquipmentProfile');
  if (profileSelect) {
    profileSelect.innerHTML = '';
    for (const profile of profiles) {
      const option = document.createElement('option');
      option.value = profile.id;
      option.textContent = profile.name;
      profileSelect.appendChild(option);
    }
    profileSelect.value = activeProfile.id;
  }
  const profileName = document.getElementById('settingsEquipmentProfileName');
  if (profileName && document.activeElement !== profileName) {
    profileName.value = activeProfile.name;
    profileName.defaultValue = activeProfile.name;
  }
  const deleteProfileBtn = document.querySelector('[data-action="equipment-profile-delete"]');
  if (deleteProfileBtn) deleteProfileBtn.disabled = profiles.length <= 1;

  const nameInput = document.getElementById('settingsNameInput');
  if (nameInput) nameInput.value = s.name || '';

  const heroMeta = document.getElementById('settingsProfileHeroMeta');
  if (heroMeta) {
    const goal = s.fitnessGoal ? String(s.fitnessGoal).replace(/_/g, ' ') : '';
    const level = s.fitnessLevel ? String(s.fitnessLevel).replace(/_/g, ' ') : '';
    const meta = [goal, level].filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' · ');
    heroMeta.textContent = meta || 'Training goal and experience';
  }

  const bwInput = document.getElementById('settingsBodyWeight');
  if (bwInput) {
    const latest = latestWeighIn(appState.bodyWeightLog || []);
    // Storage is kilograms; the field shows the athlete's unit.
    if (document.activeElement !== bwInput) {
      bwInput.value = latest
        ? displayWeightString(latest.weight, s.weightUnit, { decimals: 1 })
        : (s.defaultBodyWeight ? displayWeightString(s.defaultBodyWeight, s.weightUnit, { decimals: 1 }) : '');
      bwInput.defaultValue = bwInput.value;
    }
  }

  _setToggleActive('[data-action="set-unit"]',        `[data-unit="${s.weightUnit || 'kg'}"]`);
  _setToggleActive('[data-action="set-dist-unit"]',   `[data-unit="${s.distanceUnit || 'km'}"]`);
  _setToggleActive('[data-action="set-progression"]', `[data-kg="${s.progressionIncrement || 2.5}"]`);
  _setToggleActive('[data-action="set-previous-scope"]', `[data-scope="${s.previousValuesScope === 'program' ? 'program' : 'all'}"]`);
  _setToggleActive('[data-action="set-theme"]',       `[data-theme-val="${s.theme || 'dark'}"]`);
  _setToggleActive('[data-action="set-palette"]',     `[data-palette="${normalizePalette(s.palette)}"]`);
  _setToggleActive('[data-action="set-reduced-motion"]', `[data-motion="${normalizeMotionPreference(s.reducedMotion)}"]`);
  _setToggleActive('[data-action="set-fitness-goal"]',`[data-goal="${s.fitnessGoal || 'hybrid'}"]`);
  _setToggleActive('[data-action="set-weight-goal"]',`[data-weight-goal="${s.weightGoal || 'maintain'}"]`);
  _setToggleActive('[data-action="set-fitness-level"]',`[data-level="${s.fitnessLevel || 'intermediate'}"]`);
  _setToggleActive('[data-action="set-week-start"]',  `[data-day="${s.weekStartDay || 'mon'}"]`);
  _setToggleActive('[data-action="set-fasting-default"]',`[data-hours="${s.fastingDefault || 16}"]`);

  const weekEl = document.getElementById('settingsCurrentWeek');
  if (weekEl) weekEl.textContent = _getState().currentWeek || '1';

  const autoAdv = document.getElementById('settingsAutoAdvance');
  if (autoAdv) autoAdv.checked = s.autoAdvanceWeek !== false;

  const threshEl = document.getElementById('settingsThresholdPace');
  if (threshEl) {
    const unit = normalizePaceUnit(s.distanceUnit);
    if (document.activeElement !== threshEl) {
      threshEl.value = appState.thresholdPaceSeconds
        ? formatPaceValue(appState.thresholdPaceSeconds, unit)
        : '';
      threshEl.defaultValue = threshEl.value;
    }
    const unitEl = document.getElementById('settingsThresholdPaceUnit');
    if (unitEl) unitEl.textContent = `/${unit}`;
  }

  // Equipment checkboxes — active profile.
  const eq = activeProfile.equipment;
  equipmentProfiles.EQUIPMENT_KEYS.forEach(key => {
    const el = document.querySelector(`[data-equipment="${key}"]`);
    // ezBar (like bands/kettlebells/treadmill) is opt-in: only checked when the
    // active profile explicitly has it.
    if (el) el.checked = !!eq[key];
  });

  // Resistance band weights are canonical kg; show them in the chosen unit.
  const bw = activeProfile.bandWeights || {};
  const bandUnit = s.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const bandDisplay = (value, fallback) => formatNumberInput(fromCanonicalWeight(Number(value ?? fallback), bandUnit) ?? fallback, 1);
  const bl = document.getElementById('settingsBandLight');
  const bm = document.getElementById('settingsBandMed');
  const bh = document.getElementById('settingsBandHeavy');
  for (const [el, value, fallback] of [[bl, bw.L, 10], [bm, bw.M, 20], [bh, bw.H, 30]]) {
    if (!el || document.activeElement === el) continue;
    el.value = bandDisplay(value, fallback);
    el.defaultValue = el.value;
    const error = el.closest('.s-number')?.querySelector('.s-number__error');
    if (error) { error.textContent = ''; error.hidden = true; }
    el.removeAttribute('aria-invalid');
  }

  // Plate setup for the active profile and current weight unit.
  _syncPlateSetupUI(appState);

  // The plate-hint preference is a logger default, not part of the profile's
  // plate data, so it is synced here even if the equipment card is rebuilt.
  const showHints = document.getElementById('settingsShowPlateHints');
  if (showHints) showHints.checked = s.showPlateHints === true;

  // Rest tiers + auto-timer toggle
  const rp = s.restPeriods || { ...DEFAULT_REST_TIERS };
  const rw = document.getElementById('settingsRestWarmup');
  const rc = document.getElementById('settingsRestCompound');
  const ra = document.getElementById('settingsRestAccessory');
  const ri = document.getElementById('settingsRestIsolation');
  for (const [el, value] of [
    [rw, rp.warmup ?? DEFAULT_REST_TIERS.warmup],
    [rc, rp.compound ?? DEFAULT_REST_TIERS.compound],
    [ra, rp.accessory ?? DEFAULT_REST_TIERS.accessory],
    [ri, rp.isolation ?? DEFAULT_REST_TIERS.isolation],
  ]) {
    if (!el || document.activeElement === el) continue;
    el.value = formatRestDuration(value);
    el.defaultValue = el.value;
    const error = el.closest('.s-number')?.querySelector('.s-number__error');
    if (error) { error.textContent = ''; error.hidden = true; }
    el.removeAttribute('aria-invalid');
  }
  _setRestPresetActive(restPresetFor(rp));
  const rEnabled = document.getElementById('settingsRestEnabled');
  if (rEnabled) rEnabled.checked = s.restTimerEnabled !== false;
  const suppressFinalToggle = document.querySelector('input[data-setting-key="suppressFinalSetRest"]');
  if (suppressFinalToggle instanceof HTMLInputElement) suppressFinalToggle.checked = s.suppressFinalSetRest !== false;
  const rSound = document.getElementById('settingsRestAlertSound');
  if (rSound) rSound.checked = s.restAlertSound !== false;
  const rVolume = document.getElementById('settingsRestAlertVolume');
  const rVolumeValue = document.getElementById('settingsRestAlertVolumeValue');
  const volume = s.restAlertVolume == null ? 0.4 : s.restAlertVolume;
  if (rVolume) rVolume.value = String(Math.round(volume * 100));
  if (rVolumeValue) rVolumeValue.textContent = `${Math.round(volume * 100)}%`;
  const autoWarmup = document.getElementById('settingsAutoWarmup');
  if (autoWarmup) autoWarmup.checked = s.autoWarmupRamp === true;
  const keepAwake = document.getElementById('settingsKeepAwake');
  if (keepAwake) keepAwake.checked = s.keepAwake !== false;
  const livePR = document.getElementById('settingsLivePR');
  if (livePR) livePR.checked = s.livePR !== false;

  // Notification toggles. The master switch is a stored preference, not the OS
  // permission: a granted permission with the switch off must stay off.
  const notifCheckbox = document.getElementById('settingsNotifications');
  if (notifCheckbox) notifCheckbox.checked = !!s.notificationsEnabled;

  const notifWeekly   = document.getElementById('settingsNotifWeeklySummary');
  const notifStreak   = document.getElementById('settingsNotifStreak');
  const notifMissed   = document.getElementById('settingsNotifMissedWorkout');
  const notifFasting  = document.getElementById('settingsNotifFastingStage');
  if (notifWeekly) notifWeekly.checked = !!s.notifWeeklySummary;
  if (notifStreak)  notifStreak.checked  = !!s.notifStreak;
  if (notifMissed)  notifMissed.checked  = !!s.notifMissedWorkout;
  if (notifFasting) notifFasting.checked = s.notifFastingStage !== false;

  // Reminder time picker
  const rtEl = document.getElementById('settingsReminderTime');
  if (rtEl && document.activeElement !== rtEl) {
    const rt = s.reminderTime || { hour: 7, minute: 30 };
    rtEl.value = `${String(rt.hour).padStart(2, '0')}:${String(rt.minute).padStart(2, '0')}`;
    rtEl.defaultValue = rtEl.value;
  }

  // Streak alert time picker
  const satEl = document.getElementById('settingsStreakAlertTime');
  if (satEl && document.activeElement !== satEl) {
    const sat = s.streakAlertTime || { hour: 20, minute: 0 };
    satEl.value = `${String(sat.hour).padStart(2, '0')}:${String(sat.minute).padStart(2, '0')}`;
    satEl.defaultValue = satEl.value;
  }


  // Notification status text (single copy; the permission group owns prompts).
  const notifStatusEl = document.getElementById('settingsNotifStatus');
  if (notifStatusEl) {
    const permission = notificationPermissionState();
    if (!s.notificationsEnabled) {
      notifStatusEl.textContent = permission === 'denied'
        ? 'Notifications are blocked in your device settings. Allow them there before turning reminders on.'
        : permission === 'unsupported'
          ? 'This browser cannot show notifications; reminders are unavailable here.'
          : 'Enable Workout reminders to receive daily training nudges.';
      notifStatusEl.hidden = false;
    } else if (permission !== 'granted') {
      notifStatusEl.hidden = true;
    } else {
      const rt = s.reminderTime || { hour: 7, minute: 30 };
      const display = `${String(rt.hour).padStart(2, '0')}:${String(rt.minute).padStart(2, '0')}`;
      notifStatusEl.textContent = `Reminders active — one nudge at ${display} on planned training days you haven't logged.`;
      notifStatusEl.hidden = false;
    }
  }

  _refreshAvatar();
  _syncHealthConnectUI();
}

function _paintAutomaticBackupStatus(model) {
  const label = document.getElementById('settingsAutoBackupLabel');
  const detail = document.getElementById('settingsAutoBackupDetail');
  const indicator = document.getElementById('settingsAutoBackupIndicator');
  const folderRow = document.getElementById('settingsAutoBackupFolderRow');
  const nowRow = document.getElementById('settingsAutoBackupNowRow');
  const disableRow = document.getElementById('settingsAutoBackupDisableRow');
  const folderBtn = document.getElementById('settingsAutoBackupFolderBtn');
  const nowBtn = document.getElementById('settingsAutoBackupNowBtn');
  const disableBtn = document.getElementById('settingsAutoBackupDisableBtn');
  const profileStatus = document.getElementById('settingsProfileStatus');
  if (profileStatus) profileStatus.textContent = model.profile;
  if (label) label.textContent = model.label;
  if (detail) detail.textContent = model.detail;
  indicator?.classList.toggle('is-on', model.indicatorOn);
  if (folderRow) folderRow.style.display = model.showFolder ? '' : 'none';
  if (nowRow) nowRow.style.display = model.showNow ? '' : 'none';
  if (disableRow) disableRow.style.display = model.showDisable ? '' : 'none';
  if (folderBtn) {
    folderBtn.style.display = model.showFolder ? '' : 'none';
    folderBtn.textContent = model.folderAction;
  }
  if (nowBtn) nowBtn.style.display = model.showNow ? '' : 'none';
  if (disableBtn) disableBtn.style.display = model.showDisable ? '' : 'none';
}

function _paintBackupHealth() {
  const label = document.getElementById('settingsBackupHealthLabel');
  const detail = document.getElementById('settingsBackupHealthDetail');
  const indicator = document.getElementById('settingsBackupHealthIndicator');
  if (!label || !detail) return;
  const model = describeBackupHealth({
    state: _getState?.(),
    localAuto: _lastAutoBackupModel,
    remote: _lastRemoteBackupModel,
  });
  label.textContent = model.label;
  detail.textContent = model.detail;
  if (indicator) {
    indicator.classList.toggle('is-on', model.tone === 'success');
  }
}

async function _syncAutomaticBackupUI() {
  const request = ++_autoBackupUiRequest;
  const label = document.getElementById('settingsAutoBackupLabel');
  const detail = document.getElementById('settingsAutoBackupDetail');
  if (!label || !detail) return;

  if (!automaticBackupSupported()) {
    _lastAutoBackupModel = describeAutomaticBackupStatus(null, { supported: false });
    _paintAutomaticBackupStatus(_lastAutoBackupModel);
    _paintBackupHealth();
    return;
  }

  label.textContent = 'Checking automatic backup…';
  detail.textContent = '';
  const status = await getAutomaticBackupStatus();
  if (request !== _autoBackupUiRequest) return;
  _lastAutoBackupModel = describeAutomaticBackupStatus(status, { supported: true });
  _paintAutomaticBackupStatus(_lastAutoBackupModel);
  _paintBackupHealth();
}

async function _syncRemoteBackupUI() {
  const request = ++_remoteBackupUiRequest;
  const label = document.getElementById('settingsRemoteBackupLabel');
  const detail = document.getElementById('settingsRemoteBackupDetail');
  if (!label || !detail) return;
  label.textContent = 'Checking encrypted remote backup…';
  detail.textContent = '';
  const status = await getRemoteBackupStatus();
  if (request !== _remoteBackupUiRequest) return;
  const configured = status.configured === true;
  const pageHost = document.getElementById('settingsPageHost');
  if (pageHost && pageHost.dataset.remoteConfigured !== undefined
    && (pageHost.dataset.remoteConfigured === 'true') !== configured) {
    // The action rows are rendered only when configured so hidden rows never
    // sit squeezed in the Settings layout; refresh now that the real status is known.
    _refreshSettingsSurface();
    return;
  }
  _lastRemoteBackupModel = describeRemoteBackupStatus(status, { supported: true });
  label.textContent = _lastRemoteBackupModel.label;
  detail.textContent = _lastRemoteBackupModel.detail;
  document.getElementById('settingsRemoteBackupIndicator')?.classList.toggle('is-on', _lastRemoteBackupModel.indicatorOn);
  const connectBtn = document.getElementById('settingsRemoteBackupConnectBtn');
  if (connectBtn) connectBtn.textContent = configured ? 'Change' : 'Connect';
  if (configured) {
    const retryRow = document.getElementById('settingsRemoteBackupRetryRow');
    if (retryRow) {
      const showRetry = status.pendingUpload === true;
      retryRow.hidden = !showRetry;
      retryRow.style.display = showRetry ? '' : 'none';
    }
  }
  _paintBackupHealth();
}

function _syncBackupCenterStatus() {
  return _syncRemoteBackupUI();
}

function _setToggleActive(groupSelector, activeSelector) {
  document.querySelectorAll(groupSelector).forEach(b => b.classList.remove('active'));
  // Scope the value match to the group: several data-* values (data-day, data-goal,
  // data-level, data-unit) also exist in the cockpit/onboarding, which appear earlier
  // in the DOM, so an unscoped querySelector would highlight the wrong element (or
  // nothing in this group). Compound the selectors so we always hit this group's button.
  document.querySelector(groupSelector + activeSelector)?.classList.add('active');
}

/** Highlight the preset whose tiers exactly match the stored ones; none if custom. */
function _setRestPresetActive(name) {
  document.querySelectorAll('[data-action="rest-preset"]').forEach((button) => {
    const selected = !!name && button.getAttribute('data-preset') === name;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

// ==========================================
// AVATAR
// ==========================================
// Render initials or a validated avatar image into `el` via DOM nodes — never by
// interpolating the (possibly imported/hostile) avatar URL into an innerHTML
// string, which was an attribute-breakout XSS sink. img.src is a property
// assignment, so its value can never inject markup, and the URL must still pass
// the image-data-URL allowlist before it is used at all.
function _paintAvatar(el, initials, avatarUrl, radius, withOverlay) {
  el.textContent = ''; // clear existing children
  if (avatarUrl && isSafeImageDataUrl(avatarUrl)) {
    const img = document.createElement('img');
    img.src = avatarUrl;
    img.alt = 'Avatar';
    img.style.cssText = `width:100%;height:100%;object-fit:cover;border-radius:${radius};`;
    el.appendChild(img);
  } else {
    el.textContent = initials; // plain text — never interpreted as markup
  }
  if (withOverlay) {
    const overlay = document.createElement('div');
    overlay.className = 'settings-avatar-camera-overlay';
    overlay.textContent = '📷';
    el.appendChild(overlay);
  }
}

function _refreshAvatar() {
  if (!_getState) return;
  const s    = _getState().settings || {};
  const name = s.name || '';
  const initials = name.trim()
    ? name.trim().split(/\s+/).map(w => w[0].toUpperCase()).slice(0, 2).join('')
    : '?';
  const avatarUrl = s.avatarDataUrl || null;

  const btnEl   = document.getElementById('profileAvatarInitials');
  const largeEl = document.getElementById('settingsAvatarLarge');
  const nameEl  = document.getElementById('settingsNameDisplay');

  if (btnEl)   _paintAvatar(btnEl, initials, avatarUrl, '50%', false);
  if (largeEl) _paintAvatar(largeEl, initials, avatarUrl, 'inherit', false);
  if (nameEl)  nameEl.textContent = name.trim() || 'Athlete';
  const heroAvatar = document.getElementById('settingsProfileHeroAvatar');
  if (heroAvatar) _paintAvatar(heroAvatar, initials, avatarUrl, '50%', false);
  const heroName = document.getElementById('settingsProfileHeroName');
  if (heroName) heroName.textContent = name.trim() || 'Athlete';
}

export function openAvatarPicker() {
  document.getElementById('avatarFilePicker')?.click();
}

export function handleAvatarFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const MAX = 320;
      const scale  = Math.min(1, MAX / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width  = Math.round(img.width  * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const appState = _ensureSettings();
      appState.settings.avatarDataUrl = dataUrl;
      saveStateToLocalStorage(true);
      _refreshAvatar();
      showToast('Profile photo updated ✓');
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

// ==========================================
// SAVE HANDLERS
// ==========================================
function _ensureSettings() {
  const appState = _getState();
  if (!appState.settings) appState.settings = {};
  return appState;
}

export function saveName() {
  const input = document.getElementById('settingsNameInput');
  const val = input?.value?.trim() || '';
  const appState = _ensureSettings();
  appState.settings.name = val;
  if (input) { input.value = val; input.defaultValue = val; }
  saveStateToLocalStorage(true);
  _refreshAvatar();
}

export function saveBodyWeight() {
  const appState = _ensureSettings();
  const display = parseFloat(document.getElementById('settingsBodyWeight')?.value);
  if (isNaN(display)) return;
  // The field is in the athlete's unit; storage is canonical kilograms.
  const val = toCanonicalWeight(display, appState.settings.weightUnit);
  if (val == null) return;
  appState.settings.defaultBodyWeight = val;
  if (!appState.bodyWeightLog) appState.bodyWeightLog = [];
  const today = todayKey();
  const idx = appState.bodyWeightLog.findIndex(l => l.date === today);
  if (idx >= 0) appState.bodyWeightLog[idx].weight = val;
  else appState.bodyWeightLog.push({ date: today, weight: val });
  saveStateToLocalStorage(true);
  showToast(`Body weight saved: ${display} ${appState.settings.weightUnit || 'kg'}`);
}

function _syncWeightUnitSelection(unit) {
  _setToggleActive('[data-action="set-unit"]', `[data-unit="${unit}"]`);
  const bwUnit = document.getElementById('settingsBodyWeightUnit');
  if (bwUnit) bwUnit.textContent = unit;
  _syncPlateSetupUI(_ensureSettings());
}

export function setWeightUnit(unit) {
  const appState = _ensureSettings();
  const from = normalizeWeightUnit(appState.settings.weightUnit);
  const to = normalizeWeightUnit(unit);
  // DISPLAY ONLY (ST6): stored weights are always kilograms, so this rewrites
  // nothing, needs no confirmation and cannot drift. Every weight on screen is
  // derived from that one value, so repaint now.
  appState.settings.weightUnit = to;
  saveStateToLocalStorage(true);
  _syncWeightUnitSelection(to);
  if (from !== to) showToast(`Showing weights in ${to} — stored data unchanged`);
  document.dispatchEvent(new Event('app:storage-loaded'));
}

// Clear all remembered per-exercise rest adjustments.
export function resetRestOverrides() {
  const appState = _ensureSettings();
  appState.settings.restOverrides = {};
  setRestOverrides({});
  saveStateToLocalStorage(true);
  showToast('Remembered rests cleared');
}

export function setProgressionIncrement(kg) {
  const appState = _ensureSettings();
  appState.settings.progressionIncrement = kg;
  saveStateToLocalStorage(true);
  _setToggleActive('[data-action="set-progression"]', `[data-kg="${kg}"]`);
  const unit = appState.settings.weightUnit === 'lbs' ? 'lbs' : 'kg';
  showToast(`Progression step: ${kg} ${unit}`);
}

export function setPreviousValuesScope(scope) {
  const appState = _ensureSettings();
  appState.settings.previousValuesScope = scope === 'program' ? 'program' : 'all';
  saveStateToLocalStorage(true);
  _setToggleActive('[data-action="set-previous-scope"]', `[data-scope="${appState.settings.previousValuesScope}"]`);
  showToast(appState.settings.previousValuesScope === 'program'
    ? 'Last performed: this program'
    : 'Last performed: any workout');
}

function _syncStudio3Appearance(appState, patch) {
  const current = studio3PrefsFromState(appState);
  const next = normalizeStudio3Prefs({ ...current, appearance: { ...current.appearance, ...patch } });
  // Keep the one canonical Studio 3 preference object in step with legacy
  // Look controls; if the runtime is not initialised (boot) store it directly.
  if (!updateStudio3Prefs(() => next)) appState.settings.studio3 = next;
}

export function setTheme(mode) {
  const appState = _ensureSettings();
  appState.settings.theme = mode;
  saveStateToLocalStorage(true);
  _applyTheme(mode);
  _syncStudio3Appearance(appState, { mode: ['light', 'dark', 'system'].includes(mode) ? mode : 'system' });
  _setToggleActive('[data-action="set-theme"]', `[data-theme-val="${mode}"]`);
  const label = mode === 'light' ? 'Light' : mode === 'system' ? 'System' : 'Dark';
  showToast(`${label} mode`);
}

function _applyTheme(mode) {
  if (mode === 'system') {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = prefersDark ? 'dark' : 'light';
  } else {
    document.documentElement.dataset.theme = mode;
  }
  applyThemeTokens(document.documentElement);
}

export function setPalette(id) {
  const appState = _ensureSettings();
  const palette = normalizePalette(id);
  appState.settings.palette = palette;
  saveStateToLocalStorage(true);
  applyPalette(document.documentElement, palette);
  const accent = palette === 'slate' ? 'blue' : palette === 'forest' ? 'forest' : palette === 'ember' ? 'sunset' : 'teal';
  _syncStudio3Appearance(appState, { accent });
  _setToggleActive('[data-action="set-palette"]', `[data-palette="${palette}"]`);
  showToast(`${palette.charAt(0).toUpperCase() + palette.slice(1)} palette`);
}

/**
 * Accessibility preference for decorative motion. `system` follows the OS;
 * `reduce`/`full` override it. Applies immediately and persists.
 * @param {'system'|'reduce'|'full'} value
 */
export function setReducedMotion(value) {
  const appState = _ensureSettings();
  const pref = normalizeMotionPreference(value);
  appState.settings.reducedMotion = pref;
  saveStateToLocalStorage(true);
  const effective = applyMotionPreference(pref);
  _setToggleActive('[data-action="set-reduced-motion"]', `[data-motion="${pref}"]`);
  showToast(pref === 'system'
    ? `Motion follows your device (${effective === 'reduce' ? 'reduced' : 'full'})`
    : (pref === 'reduce' ? 'Reduced motion on' : 'Full motion on'));
}

export function setDistanceUnit(unit) {
  const appState = _ensureSettings();
  appState.settings.distanceUnit = unit;
  saveStateToLocalStorage(true);
  _setToggleActive('[data-action="set-dist-unit"]', `[data-unit="${unit}"]`);
  showToast(`Distance unit: ${unit}`);
  document.dispatchEvent(new Event('app:storage-loaded')); // refresh tiles
}

export function setMapMode(mode) {
  const appState = _ensureSettings();
  const next = normalizeMapPrefs({ ...readMapPrefs(appState), mode });
  if (!['interactive', 'route', 'hidden'].includes(next.mode)) return;
  writeMapPrefs(appState, { mode: next.mode });
  saveStateToLocalStorage(true);
  try { _refreshSettingsSurface(); } catch (_) { /* best effort */ }
  try { document.dispatchEvent(new CustomEvent('map:preferences-changed', { detail: { prefs: next } })); } catch (_) { /* optional */ }
  showToast(next.mode === 'hidden' ? 'Maps hidden' : next.mode === 'interactive'
    ? (next.tileConsent ? 'Interactive map tiles on' : 'Interactive map — allow map tiles when ready')
    : 'Route only — maps stay offline');
}

export function setMapTileConsent(allow) {
  const appState = _ensureSettings();
  const allowed = allow === true;
  const next = writeMapPrefs(appState, { tileConsent: allowed, ...(allowed ? {} : {}) });
  saveStateToLocalStorage(true);
  try { _refreshSettingsSurface(); } catch (_) { /* best effort */ }
  try { document.dispatchEvent(new CustomEvent('map:preferences-changed', { detail: { prefs: next } })); } catch (_) { /* optional */ }
  showToast(allowed
    ? 'Interactive map tiles allowed — only map tiles are requested, never your route or workout'
    : 'Map tiles turned off — maps stay on this device');
}

export function stepCurrentWeek(delta) {
  const appState = _getState();
  const activeProgram = window._hybridGetProgram?.();
  const maxWeek = activeProgram?.totalWeeks || 12;
  const current = parseInt(appState.currentWeek, 10);
  const next = Math.max(1, Math.min(maxWeek, current + delta));
  if (next === current) return;
  appState.currentWeek = next.toString();
  appState.weekStartedAt = startOfProgramWeek();
  appState.weekAdvanceSnoozedUntil = null;
  saveStateToLocalStorage(true);
  const el = document.getElementById('settingsCurrentWeek');
  if (el) el.textContent = next;
  showToast(`Week ${next}`);
  document.dispatchEvent(new Event('app:storage-loaded'));
}

export function setAutoAdvanceWeek(enabled) {
  const appState = _ensureSettings();
  appState.settings.autoAdvanceWeek = enabled;
  saveStateToLocalStorage(true);
}

export function setFitnessGoal(goal) {
  const appState = _ensureSettings();
  appState.settings.fitnessGoal = goal;
  saveStateToLocalStorage(true);
  _setToggleActive('[data-action="set-fitness-goal"]', `[data-goal="${goal}"]`);
  const labels = { strength: 'Strength First', hybrid: 'True Hybrid', endurance: 'Run-Focused' };
  showToast(`Goal: ${labels[goal] || goal}`);
}

export function setWeightGoal(goal) {
  const appState = _ensureSettings();
  appState.settings.weightGoal = goal;
  saveStateToLocalStorage(true);
  _setToggleActive('[data-action="set-weight-goal"]', `[data-weight-goal="${goal}"]`);
  const labels = { cut: 'Cutting', maintain: 'Maintaining', bulk: 'Bulking' };
  showToast(`Weight goal: ${labels[goal] || goal}`);
}

export function setFitnessLevel(level) {
  const appState = _ensureSettings();
  appState.settings.fitnessLevel = level;
  saveStateToLocalStorage(true);
  _setToggleActive('[data-action="set-fitness-level"]', `[data-level="${level}"]`);
  const labels = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
  showToast(`Level: ${labels[level] || level}`);
}

export function setWeekStartDay(day) {
  const appState = _ensureSettings();
  appState.settings.weekStartDay = day;
  saveStateToLocalStorage(true);
  _setToggleActive('[data-action="set-week-start"]', `[data-day="${day}"]`);
  showToast(`Week starts on ${day === 'mon' ? 'Monday' : 'Sunday'}`);
  // Every calendar surface (Home rail, Progress analytics, History, "this week"
  // totals) is derived from this preference, so the visible one must repaint
  // now rather than on the next unrelated navigation (S-F3).
  document.dispatchEvent(new Event('app:storage-loaded'));
}

export function setFastingDefault(hours) {
  const appState = _ensureSettings();
  appState.settings.fastingDefault = hours;
  saveStateToLocalStorage(true);
  _setToggleActive('[data-action="set-fasting-default"]', `[data-hours="${hours}"]`);
  showToast(`Default fast: ${hours}h`);
  document.dispatchEvent(new Event('app:storage-loaded'));
}

export function saveReminderTime() {
  const val = document.getElementById('settingsReminderTime')?.value;
  if (!val) return;
  const [hourStr, minuteStr] = val.split(':');
  const hour   = parseInt(hourStr,   10);
  const minute = parseInt(minuteStr, 10);
  if (isNaN(hour) || isNaN(minute)) return;
  const appState = _ensureSettings();
  appState.settings.reminderTime = { hour, minute };
  saveStateToLocalStorage(true);
  rearmReminder();
  const display = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  showToast(`Reminder set for ${display}`);
  const statusEl = document.getElementById('settingsNotifStatus');
  if (statusEl) statusEl.textContent = `Reminders active — one nudge at ${display} on planned training days you haven't logged.`;
}

export function setNotifToggle(type, enabled) {
  const appState = _ensureSettings();
  if (type === 'weeklySummary')   appState.settings.notifWeeklySummary = enabled;
  else if (type === 'streak')     appState.settings.notifStreak = enabled;
  else if (type === 'missed')     appState.settings.notifMissedWorkout = enabled;
  else if (type === 'fasting')    appState.settings.notifFastingStage = enabled;
  saveStateToLocalStorage(true);
  rearmReminder();
}

/**
 * Persist the master reminder switch. Permission is requested by the caller;
 * this only records the athlete's choice and arms/cancels the timers.
 * @param {boolean} enabled
 */
export function setNotificationsEnabled(enabled) {
  const appState = _ensureSettings();
  appState.settings.notificationsEnabled = !!enabled;
  saveStateToLocalStorage(true);
  if (enabled) rearmReminder();
  else cancelReminders();
}

export function saveStreakAlertTime() {
  const val = document.getElementById('settingsStreakAlertTime')?.value;
  if (!val) return;
  const [hourStr, minuteStr] = val.split(':');
  const hour   = parseInt(hourStr,   10);
  const minute = parseInt(minuteStr, 10);
  if (isNaN(hour) || isNaN(minute)) return;
  const appState = _ensureSettings();
  appState.settings.streakAlertTime = { hour, minute };
  saveStateToLocalStorage(true);
  rearmReminder();
  showToast(`Streak alert set for ${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`);
}

export function toggleEquipment(key, enabled) {
  const appState = _ensureSettings();
  equipmentProfiles.ensureEquipmentProfiles(appState);
  equipmentProfiles.setActiveEquipmentKey(appState, key, enabled);
  saveStateToLocalStorage(true);
}

// Switch the active gym/home profile. The legacy projection fields are updated
// by the model so program fit, swaps and plate hints see the new kit at once.
export function selectEquipmentProfile(id) {
  const appState = _ensureSettings();
  if (!equipmentProfiles.switchEquipmentProfile(appState, id)) return;
  saveStateToLocalStorage(true);
  _syncSettingsUI();
  const active = equipmentProfiles.getActiveEquipmentProfile(appState);
  showToast(`Equipment profile: ${active.name}`);
  document.dispatchEvent(new CustomEvent('app:equipment-changed', { detail: { id: active.id } }));
}

export function addEquipmentProfileFromUI() {
  const appState = _ensureSettings();
  const profile = equipmentProfiles.addEquipmentProfile(appState);
  saveStateToLocalStorage(true);
  _syncSettingsUI();
  showToast(`Added ${profile.name}`);
  document.dispatchEvent(new CustomEvent('app:equipment-changed', { detail: { id: profile.id } }));
}

export function saveEquipmentProfileName() {
  const appState = _ensureSettings();
  const input = document.getElementById('settingsEquipmentProfileName');
  if (!input) return;
  const active = equipmentProfiles.getActiveEquipmentProfile(appState);
  if (!equipmentProfiles.renameEquipmentProfile(appState, active.id, input.value)) {
    input.value = active.name;
    input.defaultValue = active.name;
    return;
  }
  saveStateToLocalStorage(true);
  input.defaultValue = input.value.trim();
  _syncSettingsUI();
}

export async function deleteActiveEquipmentProfile() {
  const appState = _ensureSettings();
  const active = equipmentProfiles.getActiveEquipmentProfile(appState);
  const confirmed = await confirmModal({
    title: 'Delete equipment profile?',
    message: `"${active.name}" will be removed. Your workouts are not affected.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!confirmed) return;
  if (!equipmentProfiles.deleteEquipmentProfile(appState, active.id)) {
    showToast('Keep at least one equipment profile');
    return;
  }
  saveStateToLocalStorage(true);
  _syncSettingsUI();
  const next = equipmentProfiles.getActiveEquipmentProfile(appState);
  showToast(`Using ${next.name}`);
  document.dispatchEvent(new CustomEvent('app:equipment-changed', { detail: { id: next.id } }));
}

// Persist the three rest tiers from the Settings inputs. Invalid drafts stay
// visible with an inline error and never replace the stored value.
export function saveRestPeriods() {
  const appState = _ensureSettings();
  const cur = appState.settings.restPeriods || { ...DEFAULT_REST_TIERS };
  const fields = [
    ['warmup', 'settingsRestWarmup', true],
    ['compound', 'settingsRestCompound', false],
    ['accessory', 'settingsRestAccessory', false],
    ['isolation', 'settingsRestIsolation', false],
  ];
  const next = { ...cur };
  let valid = true;
  for (const [field, id, allowZero] of fields) {
    const input = document.getElementById(id);
    if (!input) continue;
    const parsed = parseRestInput(input.value, { allowZero });
    if (!parsed.ok) { _setNumberFieldError(input, parsed.error || 'Enter a valid rest duration.'); valid = false; continue; }
    _setNumberFieldError(input, '');
    next[field] = parsed.seconds;
    input.value = formatRestDuration(parsed.seconds);
    input.defaultValue = input.value;
  }
  if (!valid) return false;
  appState.settings.restPeriods = next;
  setRestTiers(next);
  _setRestPresetActive(restPresetFor(next));
  saveStateToLocalStorage(true);
  return true;
}

// Apply a preset to the four tiers and reflect it in the inputs.
export function applyRestPreset(name) {
  const preset = REST_PRESETS[name];
  if (!preset) return;
  const appState = _ensureSettings();
  const next = {
    warmup: preset.warmup ?? DEFAULT_REST_TIERS.warmup,
    compound: preset.compound,
    accessory: preset.accessory,
    isolation: preset.isolation,
  };
  appState.settings.restPeriods = { ...next };
  setRestTiers(next);
  for (const [field, id] of [
    ['warmup', 'settingsRestWarmup'], ['compound', 'settingsRestCompound'],
    ['accessory', 'settingsRestAccessory'], ['isolation', 'settingsRestIsolation'],
  ]) {
    const input = document.getElementById(id);
    if (!input) continue;
    input.value = formatRestDuration(next[field]);
    input.defaultValue = input.value;
    _setNumberFieldError(input, '');
  }
  _setRestPresetActive(name);
  saveStateToLocalStorage(true);
}

// Toggle the auto rest timer on/off.
export function setRestTimerEnabledSetting(enabled) {
  const appState = _ensureSettings();
  appState.settings.restTimerEnabled = !!enabled;
  setRestTimerEnabled(!!enabled);
  saveStateToLocalStorage(true);
}

export function setRestAlertSoundSetting(enabled) {
  const appState = _ensureSettings();
  appState.settings.restAlertSound = !!enabled;
  setRestAlertConfig({ sound: !!enabled, volume: appState.settings.restAlertVolume });
  saveStateToLocalStorage(true);
}

export function setRestAlertVolumeSetting(value) {
  const appState = _ensureSettings();
  const volume = Math.max(0, Math.min(1, Number(value) || 0));
  appState.settings.restAlertVolume = volume;
  setRestAlertConfig({ sound: appState.settings.restAlertSound !== false, volume });
  const label = document.getElementById('settingsRestAlertVolumeValue');
  if (label) label.textContent = `${Math.round(volume * 100)}%`;
  saveStateToLocalStorage(true);
}

// Band weights are canonical kilograms (used by banded/assisted load maths);
// the fields display and validate in the athlete's chosen weight unit.
export function saveBandWeights() {
  const appState = _ensureSettings();
  const weightUnit = appState.settings.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const displayUnit = weightUnit === 'lbs' ? 'lb' : 'kg';
  const maxDisplay = weightUnit === 'lbs' ? 2204 : 1000;
  const read = (id) => {
    const el = document.getElementById(id);
    if (!el) return null;
    const parsed = parseNumericInput(el.value, {
      min: 0, max: maxDisplay, decimals: 2, unit: displayUnit,
      unitAliases: weightUnit === 'lbs' ? ['lbs', 'pound', 'pounds'] : ['kg', 'kgs'],
    });
    if (!parsed.ok) {
      _setNumberFieldError(el, parsed.error || `Enter 0 or more ${displayUnit}.`);
      return null;
    }
    const kg = toCanonicalWeight(parsed.value, weightUnit);
    if (kg == null || !Number.isFinite(kg)) {
      _setNumberFieldError(el, `Enter 0 or more ${displayUnit}.`);
      return null;
    }
    _setNumberFieldError(el, '');
    el.defaultValue = formatNumberInput(parsed.value, 1);
    return kg;
  };
  const L = read('settingsBandLight');
  const M = read('settingsBandMed');
  const H = read('settingsBandHeavy');
  if (L == null || M == null || H == null) return;
  equipmentProfiles.ensureEquipmentProfiles(appState);
  equipmentProfiles.updateActiveBandWeights(appState, { L, M, H });
  saveStateToLocalStorage(true);
}

/** @returns {Record<string, number>|null} null when a counts field is invalid */
function _readPlateCounts() {
  /** @type {Record<string, number>} */
  const counts = {};
  let problem = '';
  document.querySelectorAll('[data-plate-count]').forEach((input) => {
    const size = input.getAttribute('data-plate-count');
    const raw = String(input.value ?? '').trim();
    if (!size || raw === '') { input.removeAttribute('aria-invalid'); return; }
    if (!/^\d+$/.test(raw) || Number(raw) > 999) {
      problem = 'Enter whole pairs from 0 to 999.';
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    input.removeAttribute('aria-invalid');
    counts[size] = Number(raw);
  });
  const error = document.getElementById('settingsPlateCountsError');
  if (error) { error.textContent = problem; error.hidden = !problem; }
  return problem ? null : counts;
}

export function savePlateCounts() {
  const appState = _ensureSettings();
  const unit = _plateUnit(appState);
  const counts = _readPlateCounts();
  if (!counts) return;
  equipmentProfiles.setActivePlateSetup(appState, unit, { counts });
  saveStateToLocalStorage(true);
  _syncPlateSetupUI(appState);
}

export function saveDumbbells() {
  const appState = _ensureSettings();
  const unit = _plateUnit(appState);
  const input = document.getElementById('settingsDumbbells');
  const raw = String(input?.value ?? '').trim();
  const tokens = raw ? raw.split(/[,\s]+/).filter(Boolean) : [];
  const invalid = tokens.some((token) => !/^\d+(?:\.\d+)?$/.test(token) || Number(token) <= 0);
  const list = equipmentProfiles.normalizeWeightList(raw);
  if (invalid || (tokens.length > 0 && list.length === 0)) {
    _setNumberFieldError(input, 'Enter positive weights like 5, 7.5, 10.');
    return;
  }
  _setNumberFieldError(input, '');
  equipmentProfiles.setActiveDumbbells(appState, unit, raw);
  saveStateToLocalStorage(true);
  _syncPlateSetupUI(appState);
}

export function saveMachineStack() {
  const appState = _ensureSettings();
  const unit = _plateUnit(appState);
  const id = document.getElementById('settingsStackExercise')?.value || '';
  const input = document.getElementById('settingsStackWeights');
  const raw = input?.value || '';
  const list = equipmentProfiles.normalizeWeightList(raw);
  if (!id) {
    showToast('Pick a machine exercise first', true);
    return;
  }
  if (!list.length) {
    _setNumberFieldError(input, 'Enter positive weights like 10, 20, 30.');
    return;
  }
  _setNumberFieldError(input, '');
  equipmentProfiles.setActiveMachineStack(appState, id, unit, raw);
  saveStateToLocalStorage(true);
  _syncPlateSetupUI(appState);
  if (input) { input.value = ''; input.defaultValue = ''; }
  showToast('Machine stack saved');
}

export function removeMachineStack(id) {
  const appState = _ensureSettings();
  if (!equipmentProfiles.removeActiveMachineStack(appState, id)) return;
  saveStateToLocalStorage(true);
  _syncPlateSetupUI(appState);
  showToast('Machine stack removed');
}

// Persist the active profile's bar/plates for the current weight unit. Invalid
// drafts show inline errors and never replace the stored setup.
export function savePlateSetup() {
  const appState = _ensureSettings();
  const unit = _plateUnit(appState);
  equipmentProfiles.ensureEquipmentProfiles(appState);
  const barInput = document.getElementById('settingsPlateBar');
  const platesInput = document.getElementById('settingsPlates');
  const barParsed = parseNumericInput(barInput?.value, { min: 0.5, max: 500, decimals: 2, unit });
  if (!barParsed.ok) {
    _setNumberFieldError(barInput, barParsed.error || 'Enter a bar weight.');
    return;
  }
  _setNumberFieldError(barInput, '');
  const plateRaw = String(platesInput?.value ?? '').trim();
  const tokens = plateRaw ? plateRaw.split(/[,\s]+/).filter(Boolean) : [];
  const plates = equipmentProfiles.parsePlateList(plateRaw);
  const invalidPlates = tokens.length === 0 || tokens.some((token) => !/^\d+(?:\.\d+)?$/.test(token) || Number(token) <= 0) || plates.length === 0;
  if (invalidPlates) {
    _setNumberFieldError(platesInput, 'Enter positive plate sizes like 25, 20, 2.5.');
    return;
  }
  _setNumberFieldError(platesInput, '');
  const counts = document.querySelector('[data-plate-count]')
    ? _readPlateCounts()
    : equipmentProfiles.getActivePlateSetup(appState, unit).counts;
  if (!counts) return;
  equipmentProfiles.setActivePlateSetup(appState, unit, { bar: barParsed.value, plates, counts });
  saveStateToLocalStorage(true);
  _syncPlateSetupUI(appState);
  showToast(`Plate setup saved (${unit})`);
}

export function setAutoWarmupRamp(enabled) {
  const appState = _ensureSettings();
  appState.settings.autoWarmupRamp = !!enabled;
  saveStateToLocalStorage(true);
  showToast(enabled ? 'Auto warm-up ramp on' : 'Auto warm-up ramp off');
}

export function setShowPlateHints(enabled) {
  const appState = _ensureSettings();
  appState.settings.showPlateHints = !!enabled;
  saveStateToLocalStorage(true);
  showToast(enabled ? 'Plate hints on' : 'Plate hints off');
}

export function setKeepAwake(enabled) {
  const appState = _ensureSettings();
  appState.settings.keepAwake = !!enabled;
  saveStateToLocalStorage(true);
  // The preference is immediate: turning it off must let a running workout's
  // screen sleep without waiting for the next cockpit render.
  if (!enabled) releaseWorkoutWakeLock();
  showToast(enabled ? 'Keep screen awake during workouts' : 'Keep-awake off');
}

export function setLivePR(enabled) {
  const appState = _ensureSettings();
  appState.settings.livePR = !!enabled;
  saveStateToLocalStorage(true);
  showToast(enabled ? 'Live PR alerts on' : 'Live PR alerts off');
}

export function resetPlateSetup() {
  const appState = _ensureSettings();
  const unit = _plateUnit(appState);
  equipmentProfiles.resetActivePlateSetup(appState, unit);
  saveStateToLocalStorage(true);
  _syncPlateSetupUI(appState);
  showToast(`Standard ${unit} plates restored`);
}

export function toggleModule(id, on) {
  const appState = _getState();
  if (!setModuleEnabled(appState, id, on)) return;
  const becameCustom = markExperienceCustom(appState);
  applyModuleVisibility(appState);
  saveStateToLocalStorage(true);
  document.dispatchEvent(new CustomEvent('app:modules-changed', { detail: { id, on: !!on } }));
  // A card hidden by the module switch must stop counting as a search result
  // immediately, while the panel is open.
  _applySettingsFilter();
  if (becameCustom && _currentSettingsRoute() === 'modules') {
    _refreshSettingsSurface();
    requestAnimationFrame(() => {
      const input = document.querySelector(`#settingsPageHost input[data-setting-key="modules.${id}"]`);
      input?.focus?.({ preventScroll: true });
    });
  }
}

/**
 * Hybrid training: hides the hybrid-only Home surfaces. It deliberately does
 * NOT touch the four feature modules — an athlete who wants a strength-only
 * dashboard still chooses Running/Recovery/Health/Fasting one by one below.
 */
export function toggleHybridTraining(on) {
  const appState = _getState();
  if (!setHybridTraining(appState, on)) return;
  const becameCustom = markExperienceCustom(appState);
  applyModuleVisibility(appState);
  saveStateToLocalStorage(true);
  document.dispatchEvent(new CustomEvent('app:modules-changed', { detail: { hybrid: !!on } }));
  _applySettingsFilter();
  if (becameCustom && _currentSettingsRoute() === 'modules') {
    _refreshSettingsSurface();
    requestAnimationFrame(() => {
      const input = document.querySelector('#settingsPageHost input[data-setting-key="hybridTraining"]');
      input?.focus?.({ preventScroll: true });
    });
  }
}

// ==========================================
// DATA EXPORT / IMPORT / RESET
// ==========================================
async function _performBackupExport({ kind = 'comprehensive', encrypted = false, password = '' } = {}) {
  const appState = _getState();
  if (!appState) return;
  const backupKind = normalizeBackupKind(kind);
  let snapshot = null;
  try { snapshot = stripDeviceLocalForExport(JSON.parse(JSON.stringify(appState))); } catch { snapshot = null; }
  if (!snapshot) { showToast('Training data could not be prepared for export.', true); return; }
  if (encrypted && !encryptionAvailable()) {
    showToast('Encrypted backups are unavailable because this browser or WebView has no WebCrypto support.', true);
    return;
  }
  const day = todayKey();
  const filename = encrypted
    ? (backupKind === 'compact' ? `openhybrid-encrypted-compact-${day}.ohb` : `openhybrid-encrypted-${day}.ohb`)
    : backupKind === 'compact'
      ? `openhybrid-compact-${day}.ohb`
      : backupArchiveFilename(day);
  showToast(encrypted ? 'Encrypting backup…' : backupKind === 'compact' ? 'Writing compact backup…' : 'Writing complete backup…');
  const file = { filename, mime: ARCHIVE_MIME };
  const deps = {
    appVersion: APP_VERSION,
    archiveVersion: 2,
    backupKind,
    getRoutes: getAllRouteRecords,
    streamBatches: iterateActivityStreamBatches(),
    onProgress: (event) => {
      if (event.phase === 'export' && event.sections > 1) {
        showToast(encrypted ? `Encrypting backup… section ${event.sections}` : `Writing complete backup… section ${event.sections}`);
      }
    },
  };
  let exported;
  try {
    exported = encrypted
      ? await exportProtectedBackupArchive(snapshot, file, password, deps)
      : await exportBackupArchive(snapshot, file, deps);
  } catch {
    showToast('Export stopped: GPS routes or activity sensor streams could not be read safely.', true);
    return;
  }
  const result = exported.result;
  const n = exported.summary?.routeCount || 0;
  // The timestamp records export ACTIVITY: a confirmed save or a browser
  // download that only started. Cancelled/failed exports leave it untouched.
  if (exportActivityRecorded(result)) {
    appState.lastBackupAt = new Date().toISOString();
    await saveStateToLocalStorage(true);
    // Let Home drop its backup nudge without waiting for the next visit.
    document.dispatchEvent(new CustomEvent('app:backup-exported'));
  }
  const label = encrypted
    ? `Encrypted backup${n ? ` (${n} route${n === 1 ? '' : 's'})` : ''}`
    : backupKind === 'compact'
      ? `Compact backup${n ? ` (${n} route${n === 1 ? '' : 's'})` : ''}`
      : n ? `Complete backup (${n} route${n === 1 ? '' : 's'})` : 'Complete backup';
  const copy = exportResultMessage(result, label);
  showToast(copy.message, copy.error);
  if (typeof document !== 'undefined') void _syncBackupCenterStatus();
}

export async function exportData() {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Backup exports are disabled here.'); return; }
  return _performBackupExport({ kind: 'comprehensive', encrypted: false });
}

export async function exportCompactData() {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Backup exports are disabled here.'); return; }
  return _performBackupExport({ kind: 'compact', encrypted: false });
}

export async function exportEncryptedData() {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Backup exports are disabled here.'); return; }
  const choice = await askEncryptedExportOptions();
  if (!choice) return;
  return _performBackupExport({ kind: choice.kind, encrypted: true, password: choice.password });
}

/**
 * Export a compact context for an external coach/AI: goals, active plan and the
 * last eight weeks. Deliberately not a backup — no name, notes, routes, photos
 * or health records.
 */
export async function exportTrainingContext() {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Exports are disabled here.'); return; }
  const appState = _getState();
  const context = buildTrainingContext(appState, {
    program: getProgramById(appState.activeProgramId),
    todayISO: todayKey(),
    recentWeeks: 8,
  });
  const result = await saveTextExport({
    filename: trainingContextFilename(todayKey()),
    content: JSON.stringify(context, null, 2),
    mime: 'application/json',
  });
  const copy = exportResultMessage(result, 'Training context');
  showToast(copy.message, copy.error);
}

/**
 * Open the training context options sheet (date range, detail, inclusion
 * groups, Markdown/AI brief, plan schema). Keeps the one-click JSON download
 * above intact for existing workflows.
 */
export function openTrainingContextOptions() {
  const appState = _getState();
  openTrainingContextSheet({
    state: appState,
    program: getProgramById(appState.activeProgramId),
    todayISO: todayKey(),
  });
}

export async function selectAutomaticBackupFolder() {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Automatic backups are disabled here.'); return; }
  const selected = await chooseAutomaticBackupFolder();
  if (selected?.status === 'cancelled') {
    showToast('Folder selection cancelled. Automatic backup is unchanged.');
    return;
  }
  if (!selected?.configured) {
    showToast(selected?.message || 'Automatic backup folder was not selected.', true);
    void _syncAutomaticBackupUI();
    return;
  }
  showToast('Backup folder selected. Writing the first backup…');
  const written = await runAutomaticBackup('setup', { force: true });
  showToast(written?.status === 'saved'
    ? 'Automatic backup saved ✓'
    : written?.message || 'The folder was saved, but the first backup could not be written.', written?.status !== 'saved');
  void _syncAutomaticBackupUI();
}

export async function backupNow() {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Automatic backups are disabled here.'); return; }
  showToast('Writing complete backup archive…');
  let result = await runAutomaticBackup('manual', { force: true });
  if (result?.status === 'blocked-data-loss') {
    const ok = await confirmModal({
      title: 'Automatic backup paused',
      message: result.message || 'This snapshot looks much smaller than the last successful backup. If you intentionally deleted data, confirm this backup once.',
      confirmLabel: 'Back up anyway',
    });
    if (!ok) {
      showToast('Automatic backup paused — nothing was written.', true);
      void _syncAutomaticBackupUI();
      return;
    }
    result = await runAutomaticBackup('manual', { force: true, allowReduction: true });
  }
  const copy = result?.status === 'saved'
    ? 'Automatic backup saved ✓'
    : result?.status === 'not-configured'
      ? 'Choose a backup folder first.'
      : result?.status === 'current'
        ? 'Automatic backup is already current for today.'
        : result?.message || 'Automatic backup failed.';
  showToast(copy, result?.status !== 'saved' && result?.status !== 'current');
  void _syncAutomaticBackupUI();
}

export async function turnOffAutomaticBackup() {
  const ok = await confirmModal({
    title: 'Turn off automatic backups?',
    message: 'Existing backup files remain in your chosen folder. openHybrid will stop writing new ones.',
    confirmLabel: 'Turn off',
  });
  if (!ok) return;
  const result = await disableAutomaticBackup();
  showToast(result?.status === 'disabled' ? 'Automatic backups turned off' : result?.message || 'Could not turn off automatic backups.', result?.status !== 'disabled');
  void _syncAutomaticBackupUI();
}

/* ------------------------------------------------------------------------- */
/* Encrypted remote backup (WebDAV / Nextcloud)                              */
/* ------------------------------------------------------------------------- */

export async function openRemoteBackupSetup() {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Remote backup is disabled here.'); return; }
  const status = await getRemoteBackupStatus();
  const platform = status.platform || (remoteBackupSupported() ? 'android' : 'browser');
  const configured = status.configured === true;
  const outcome = await openRemoteBackupSetupSheet({
    status,
    platform,
    onTest: async (values) => {
      const result = await testRemoteConnection(values);
      if (!result.ok) return { ok: false, message: result.message || 'Could not connect to the WebDAV server.' };
      return {
        ok: true,
        message: result.folderExists === false
          ? 'Connected. The backup folder will be created on the first backup.'
          : 'Connected. The server accepted the address, username, app password and backup folder.',
      };
    },
    onSave: async (values) => {
      const result = await configureRemoteBackup(values);
      if (result?.status === 'error') return { ok: false, message: result.message || 'Could not save the remote backup settings.' };
      return { ok: true };
    },
  });
  if (outcome === 'saved') {
    showToast(configured ? 'Remote backup settings saved' : 'Encrypted remote backup connected');
    await _syncRemoteBackupUI();
  }
}

export async function remoteBackupNow() {
  const appState = _getState();
  if (!appState) return;
  showToast('Preparing encrypted backup…');
  let result = await runRemoteBackup(appState, { force: true, reason: 'manual' });
  if (result?.status === 'blocked-data-loss') {
    const ok = await confirmModal({
      title: 'Remote backup paused',
      message: result.message || 'This snapshot looks much smaller than the last successful backup. If you intentionally deleted data, confirm this backup once.',
      confirmLabel: 'Back up anyway',
    });
    if (!ok) {
      showToast('Remote backup paused — nothing was uploaded.', true);
      void _syncRemoteBackupUI();
      return;
    }
    result = await runRemoteBackup(appState, { force: true, reason: 'manual', allowReduction: true });
  }
  if (result?.status === 'blocked-data-loss' || result?.status === 'blocked' || result?.status === 'error') {
    showToast(result.message || 'Remote backup failed.', true);
    void _syncRemoteBackupUI();
    return;
  }
  if (result?.status === 'not-configured') {
    showToast('Connect a remote backup server first.', true);
    return;
  }
  if (result?.status === 'current') {
    showToast(result.message || 'No meaningful changes since the last backup.');
    void _syncRemoteBackupUI();
    return;
  }
  if (result?.status === 'saved') {
    showToast('Encrypted backup uploaded ✓');
    void _syncRemoteBackupUI();
    return;
  }
  if (result?.status === 'queued') {
    showToast('Encrypted backup prepared — uploading…');
    const after = await waitForRemoteUploadOutcome(undefined, { timeoutMs: 12000 });
    if (after?.lastError) showToast(after.lastError, true);
    else if (after?.pendingUpload) showToast('Upload queued — openHybrid will finish when your server is reachable.');
    else showToast('Encrypted backup uploaded ✓');
    void _syncRemoteBackupUI();
  }
}

async function _restoreRemoteBackup(name) {
  if (_importInFlight) { showToast('A restore is already running.', true); return false; }
  showToast('Downloading remote backup…');
  let downloaded = null;
  try {
    downloaded = await openRemoteBackupSource(name);
  } catch (error) {
    showToast(error?.message || 'The remote backup could not be downloaded.', true);
    return false;
  }
  return handleImportSource(downloaded.source, {
    fileName: downloaded.name || name,
    fileSize: downloaded.size || 0,
    release: downloaded.release,
  });
}

export async function openRemoteBackupsManager() {
  const status = await getRemoteBackupStatus();
  if (!status.configured) {
    showToast('Connect a remote backup server first.', true);
    return;
  }
  await openRemoteBackupsHistorySheet({
    status,
    list: () => listRemoteBackups(),
    remove: (name) => deleteRemoteBackup(name),
    restore: (name) => _restoreRemoteBackup(name),
    refreshParent: () => { void _syncRemoteBackupUI(); },
  });
}

export async function retryRemoteUpload() {
  showToast('Requesting a retry for the pending upload…');
  const result = await retryPendingRemoteUpload();
  if (result?.status === 'error') {
    showToast(result.message || 'The pending upload could not be retried.', true);
    return;
  }
  showToast('Upload queued — it will finish when your server is reachable.');
  void _syncRemoteBackupUI();
}

export async function disconnectRemoteBackupAction() {
  const ok = await confirmModal({
    title: 'Disconnect remote backup?',
    message: 'The server app password and backup password are removed from this phone. Existing encrypted backups stay on your server and can be restored with your backup password.',
    confirmLabel: 'Disconnect',
  });
  if (!ok) return;
  const result = await disconnectRemoteBackup();
  showToast(result?.status === 'disabled' || result?.configured === false
    ? 'Remote backup disconnected'
    : result?.message || 'Could not disconnect remote backup.', result?.status === 'error');
  void _syncRemoteBackupUI();
}

export function openBackupContents() {
  openBackupContentsSheet({ kind: 'comprehensive', coverage: buildBackupCoverage({ backupKind: 'comprehensive' }) });
}

export async function openStorageDiagnostics() {
  const appState = _getState() || {};
  let raw = '';
  try { raw = localStorage.getItem(STORAGE_KEY) || ''; } catch { /* unavailable */ }
  const kb = raw ? Math.max(1, Math.round(new Blob([raw]).size / 1024)) : 0;
  const archivedWeeks = Object.keys(appState.weeks || {}).filter((key) => String(key).startsWith('arch:')).length;
  const recordings = Object.keys(appState.activityRecordings || {}).length;
  const [routes, streams] = await Promise.all([
    getAllRouteRecords().then((list) => (Array.isArray(list) ? list.length : null)).catch(() => null),
    getAllActivityStreamKeys().then((list) => (Array.isArray(list) ? list.length : null)).catch(() => null),
  ]);
  let mirror = null;
  try { if (mirrorSupported()) mirror = await mirrorStatus(); } catch { mirror = null; }
  const mirrorLabel = !mirrorSupported()
    ? 'Not available in browser'
    : mirror?.status === 'ok'
      ? (mirror.exists ? `Saved${mirror.bytes ? ` · ${Math.max(1, Math.round(Number(mirror.bytes) / 1024)).toLocaleString('en-AU')} KB` : ''}` : 'No mirror yet')
      : 'Status unavailable';
  openStorageDiagnosticsSheet({
    diagnostics: {
      stateText: kb ? `${kb.toLocaleString('en-AU')} KB` : 'Empty',
      splitActive: splitStorageActive(),
      archivedWeeks,
      recordings,
      routes,
      streams,
      photos: listPhotos(appState).length,
      mirror: !!mirrorSupported(),
      mirrorLabel,
      indexedDb: typeof indexedDB !== 'undefined',
    },
  });
}

const IMPORT_STREAM_BATCH_MAX = 16;
const IMPORT_STREAM_BATCH_BYTES = 2 * 1024 * 1024;

function _newStreamStager() {
  let batch = [];
  let bytes = 0;
  let staged = 0;
  return {
    async add(stream) {
      batch.push(stream);
      bytes += JSON.stringify(stream).length + 1;
      staged += 1;
      if (batch.length >= IMPORT_STREAM_BATCH_MAX || bytes >= IMPORT_STREAM_BATCH_BYTES) await this.flush();
    },
    async flush() {
      if (!batch.length) return;
      const result = await putBackupStagingStreams(batch);
      if (!result.ok) throw Object.assign(new Error('Device storage is full — the backup could not be staged. Free some space and try again.'), { userMessage: true });
      batch = [];
      bytes = 0;
    },
    get staged() { return staged; },
  };
}

function _streamScopeFor({ present, sanitizedCount, dropped, issues, coverage, overallComplete }) {
  const issueCount = dropped + issues.length;
  const coverageComplete = !!coverage && typeof coverage === 'object' && !Array.isArray(coverage)
    && coverage.complete === true
    && Number.isInteger(coverage.count)
    && coverage.count === sanitizedCount;
  const verified = present && issueCount === 0 && coverageComplete && overallComplete !== false;
  let reason = 'complete-stream-read';
  if (!present) reason = 'absent';
  else if (issueCount) reason = 'stream-repairs';
  else if (!coverageComplete) reason = 'missing-coverage';
  else if (overallComplete === false) reason = 'partial-archive';
  return {
    present,
    verified,
    complete: verified && coverage.complete === true,
    count: sanitizedCount,
    reason,
  };
}

/**
 * Prepare an OHB archive for preview/commit. Every section is checksum-verified
 * and decompressed with bounded limits; sanitized sensor streams are staged in
 * IndexedDB before any live data is touched. No writes occur here beyond the
 * dispose-only staging store (cleared on cancel/failure/success).
 * @param {any} source
 * @param {{ fileName?: string, fileSize?: number, signal?: AbortSignal, onProgress?: Function }} [options]
 */
export async function prepareArchiveImport(source, options = {}) {
  const { fileName = '', fileSize = Number(source?.size) || 0, signal, onProgress } = options;
  await clearBackupStagingStreams();
  let stage;
  let archive = null;
  try {
    archive = await openBackupArchive(source, { signal });
    const manifest = archive.manifest;
    const overallComplete = manifest.coverage?.complete === true;
    const backupKind = manifest.backupKind === 'compact' ? 'compact' : 'comprehensive';
    const coverageIncludes = manifest.coverage?.includes && typeof manifest.coverage.includes === 'object'
      ? manifest.coverage.includes : null;
    const routesIncluded = coverageIncludes ? coverageIncludes.gpsRoutes !== false : true;
    const streamsIncluded = coverageIncludes ? coverageIncludes.sensorStreams !== false : true;
    let progressAt = 0;
    const reportProgress = (event) => {
      const now = Date.now();
      if (now - progressAt < 120) return;
      progressAt = now;
      try { onProgress?.(event); } catch { /* ignore */ }
    };
    // State first (small bounded section).
    const rawState = await archive.readState();
    const checked = validateImport(rawState, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
    if (!checked.ok) throw Object.assign(new Error(importReasonMessage(checked.reason, { bytes: fileSize })), { userMessage: true });
    let migratedState;
    try { migratedState = normalizeRestoredPlanIdentity(migrateState(checked.state)); }
    catch (error) {
      throw Object.assign(new Error(isStateMigrationError(error)
        ? 'Import stopped safely: this file could not be upgraded.'
        : 'Import failed while reading the file.'), { userMessage: true });
    }
    // Routes (chunked, independently checksummed). A compact backup explicitly
    // omits routes: it is NOT verified-empty, so Replace preserves local maps.
    let routeResult = { routeRecords: [], routes: {}, dropped: 0, issues: [] };
    let routeScope;
    let routeDropCount = 0;
    if (!routesIncluded) {
      routeScope = { verified: false, source: 'none', count: 0, reason: 'not-included' };
    } else {
      const routeRaw = await archive.readRoutes();
      routeResult = sanitizeRouteRecords(routeRaw);
      routeDropCount = routeResult.dropped;
      const routeVerified = overallComplete && routeDropCount === 0
        && routeResult.issues.length === 0
        && manifest.counts.routes === routeResult.routeRecords.length;
      routeScope = routeVerified
        ? { verified: true, source: 'records', count: routeResult.routeRecords.length, reason: 'rich-records' }
        : { verified: false, source: 'none', count: 0, reason: routeDropCount ? 'route-repairs' : (!overallComplete ? 'partial-archive' : 'missing-coverage') };
    }
    // Streams: stream-sanitize + stage one bounded batch at a time.
    stage = _newStreamStager();
    let rawStreamCount = 0;
    let sanitizedCount = 0;
    let dropped = 0;
    const issues = [];
    const seenIds = new Set();
    let streamScope;
    let streamStaged = false;
    if (!streamsIncluded) {
      streamScope = { present: false, verified: false, complete: false, count: 0, reason: 'not-included' };
    } else {
      for await (const batch of archive.streamBatches({ signal })) {
        if (!Array.isArray(batch)) throw new Error('A backup stream section is not a list.');
        for (const raw of batch) {
          rawStreamCount += 1;
          const itemIssues = [];
          const clean = sanitizeActivityStreamRecord(raw, itemIssues);
          if (!clean || (clean.id && seenIds.has(clean.id))) {
            dropped += 1;
            issues.push(...(itemIssues.length ? itemIssues.slice(0, 5) : [{ kind: 'activity stream', id: String(raw?.id || '').slice(0, 120), reason: clean ? 'duplicate activity stream id' : 'invalid activity stream' }]));
            if (issues.length > 1000) issues.length = 1000;
            continue;
          }
          seenIds.add(clean.id);
          sanitizedCount += 1;
          await stage.add(clean);
        }
        reportProgress({ phase: 'read', streams: rawStreamCount });
      }
      await stage.flush();
      if (rawStreamCount !== manifest.counts.activityStreams) {
        // Manifest/count mismatch is already rejected by the archive reader; keep a guard.
        throw new Error('The backup stream count does not match its manifest.');
      }
      streamScope = _streamScopeFor({
        present: true,
        sanitizedCount,
        dropped,
        issues,
        coverage: manifest.activityStreamsCoverage
          || (manifest.version >= 2
            ? { complete: overallComplete && manifest.counts.activityStreams === sanitizedCount, count: sanitizedCount }
            : { complete: overallComplete, count: sanitizedCount }),
        overallComplete,
      });
      streamStaged = stage.staged > 0;
    }
    const meta = {
      schemaVersion: manifest.schemaVersion ?? migratedState.schemaVersion,
      appVersion: manifest.appVersion || null,
      exportedAt: manifest.createdAt || null,
      formatVersion: manifest.version,
    };
    const encryptionPreview = options.encryptionPreview && typeof options.encryptionPreview === 'object'
      ? options.encryptionPreview : null;
    return {
      state: migratedState,
      routeRecords: routeResult.routeRecords,
      routes: {},
      routeScope,
      routeCount: routeResult.routeRecords.length,
      routeDrops: routeResult.issues,
      routeDropCount,
      activityStreams: [],
      streamStaged,
      legacyStreaming: false,
      archive: true,
      archiveSummary: {
        format: manifest.version >= 2 ? 'OHB v2' : 'OHB v1',
        version: manifest.version,
        backupKind,
        complete: overallComplete,
        encrypted: options.encrypted === true,
        encryptionPreview,
        preview: manifest.preview || null,
        coverage: manifest.coverage || null,
        totalUncompressedBytes: archive.totalUncompressedBytes || null,
        photosIncluded: manifest.coverage?.photosIncluded === true,
        routesIncluded,
        streamsIncluded,
        sections: manifest.sections.length,
        streamSections: manifest.counts.streamSections,
        routeSections: manifest.counts.routeSections,
        rawStreams: rawStreamCount,
      },
      activityStreamScope: streamScope,
      activityStreamCount: sanitizedCount,
      stagedStreamCount: streamStaged ? stage.staged : 0,
      legacy: false,
      meta,
      shape: describeImport(migratedState, meta),
      dropped: [
        ...(Array.isArray(checked.dropped) ? checked.dropped : []),
        ...routeResult.issues,
        ...issues,
      ],
      fileName,
      fileSize,
    };
  } catch (error) {
    await clearBackupStagingStreams();
    throw error;
  }
}

/**
 * Bounded streaming reader for oversized legacy v2–v4 JSON backups. Applies
 * the same validation/sanitization/scope semantics as parseImport while
 * staging sensor streams in IndexedDB instead of holding the whole JSON string.
 * @param {any} source
 * @param {{ fileName?: string, fileSize?: number, signal?: AbortSignal, onProgress?: Function, chunkBytes?: number, maxItemBytes?: number }} [options]
 */
export async function prepareLegacyStreamImport(source, options = {}) {
  const { fileName = '', fileSize = Number(source?.size) || 0, signal, onProgress } = options;
  await clearBackupStagingStreams();
  let stage = null;
  try {
    stage = _newStreamStager();
    const fields = new Map();
    const presence = new Set();
    const routeRecordsRaw = [];
    let routeRecordCount = 0;
    let streamRawCount = 0;
    let sanitizedCount = 0;
    let streamDropped = 0;
    const streamIssues = [];
    const seenIds = new Set();
    let progressAt = 0;

    for await (const event of readLegacyBackupEvents(source, {
      signal, chunkBytes: options.chunkBytes, maxItemBytes: options.maxItemBytes,
    })) {
      if (event.type === 'field') {
        fields.set(event.key, event.value);
        presence.add(event.key);
        if (event.key === 'state' && event.value && typeof event.value === 'object') {
          // keep state object in fields; validate after envelope checks
        }
      } else if (event.type === 'array-count') {
        presence.add(event.key);
      } else if (event.type === 'routeRecord') {
        presence.add('routeRecords');
        routeRecordCount += 1;
        if (routeRecordsRaw.length < ROUTE_LIMITS.maxRoutes + 1) routeRecordsRaw.push(event.value);
      } else if (event.type === 'stream') {
        presence.add('activityStreams');
        streamRawCount += 1;
        const itemIssues = [];
        const clean = sanitizeActivityStreamRecord(event.value, itemIssues);
        if (!clean || (clean.id && seenIds.has(clean.id))) {
          streamDropped += 1;
          streamIssues.push(...(itemIssues.length ? itemIssues.slice(0, 5) : [{ kind: 'activity stream', id: String(event.value?.id || '').slice(0, 120), reason: clean ? 'duplicate activity stream id' : 'invalid activity stream' }]));
          if (streamIssues.length > 1000) streamIssues.length = 1000;
          continue;
        }
        seenIds.add(clean.id);
        sanitizedCount += 1;
        await stage.add(clean);
        const now = Date.now();
        if (now - progressAt >= 120) {
          progressAt = now;
          try { onProgress?.({ phase: 'read', streams: streamRawCount }); } catch { /* ignore */ }
        }
      }
    }
    await stage.flush();

    const format = fields.get('format');
    if (format != null && format !== EXPORT_FORMAT) throw Object.assign(new Error('Import failed: this is not an openHybrid backup.'), { userMessage: true });
    if (format == null) {
      // Raw appState JSON without an envelope is supported only by the bounded
      // in-memory importer; oversize raw states are outside supported exports.
      throw Object.assign(new Error('That file is not an openHybrid JSON backup.'), { userMessage: true });
    }
    const version = fields.get('version');
    if (!Number.isInteger(version) || version < 2 || version > EXPORT_VERSION) {
      throw Object.assign(new Error(isUnsupportedExportVersion({ format: EXPORT_FORMAT, version })
        ? 'This backup uses a newer export format. Update openHybrid, then import.'
        : 'Import failed: this is not an openHybrid backup.'), { userMessage: true });
    }
    const rawState = fields.get('state');
    if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
      throw Object.assign(new Error('That file is not an openHybrid backup — it has no training weeks. Your data was not replaced.'), { userMessage: true });
    }
    const checked = validateImport(rawState, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
    if (!checked.ok) throw Object.assign(new Error(importReasonMessage(checked.reason, { bytes: fileSize })), { userMessage: true });
    let migratedState;
    try { migratedState = normalizeRestoredPlanIdentity(migrateState(checked.state)); }
    catch (error) {
      throw Object.assign(new Error(isStateMigrationError(error)
        ? 'Import stopped safely: this file could not be upgraded.'
        : 'Import failed while reading the file.'), { userMessage: true });
    }
    // Reuse parseImport for the exact legacy route-scope semantics without
    // feeding the (potentially huge) stream array back through memory.
    const envelope = {
      format: EXPORT_FORMAT,
      version,
      state: migratedState,
      routeRecords: routeRecordsRaw,
      routes: fields.get('routes') && typeof fields.get('routes') === 'object' && !Array.isArray(fields.get('routes')) ? fields.get('routes') : {},
      routeCoverage: fields.get('routeCoverage'),
      activityStreams: [],
      activityStreamsCoverage: fields.get('activityStreamsCoverage'),
    };
    const routeParsed = parseImport(envelope);
    if (!routeParsed) throw Object.assign(new Error('Import failed: this is not an openHybrid backup.'), { userMessage: true });
    const streamScope = _streamScopeFor({
      present: presence.has('activityStreams'),
      sanitizedCount,
      dropped: streamDropped,
      issues: streamIssues,
      coverage: fields.get('activityStreamsCoverage'),
      overallComplete: true,
    });
    if (!presence.has('activityStreamsCoverage') && presence.has('activityStreams')) {
      streamScope.verified = false;
      streamScope.complete = false;
      streamScope.reason = 'missing-coverage';
    }
    const meta = {
      schemaVersion: Number.isInteger(fields.get('schemaVersion')) ? fields.get('schemaVersion') : migratedState.schemaVersion,
      appVersion: typeof fields.get('appVersion') === 'string' && fields.get('appVersion') ? fields.get('appVersion') : null,
      exportedAt: typeof fields.get('exportedAt') === 'string' ? fields.get('exportedAt') : null,
      formatVersion: version,
    };
    return {
      state: migratedState,
      routeRecords: routeParsed.routeRecords,
      routes: routeParsed.routes,
      routeScope: routeParsed.routeScope,
      routeCount: routeParsed.routeScope.source === 'routes'
        ? Object.keys(routeParsed.routes).length
        : routeParsed.routeRecords.length,
      routeDrops: routeParsed.routeDrops || [],
      routeDropCount: routeParsed.routeDropCount || 0,
      activityStreams: [],
      streamStaged: true,
      legacyStreaming: true,
      activityStreamScope: streamScope,
      activityStreamCount: sanitizedCount,
      stagedStreamCount: stage.staged,
      legacy: false,
      meta,
      shape: describeImport(migratedState, meta),
      dropped: [
        ...(Array.isArray(checked.dropped) ? checked.dropped : []),
        ...(routeParsed.routeDrops || []),
        ...streamIssues,
      ],
      fileName,
      fileSize,
    };
  } catch (error) {
    await clearBackupStagingStreams();
    throw error;
  }
}

async function _importPreparedSource(prepared, options = {}) {
  const {
    skipConfirm = false, fileName = prepared.fileName || '', fileSize = prepared.fileSize || 0,
    restoreContext = 'settings',
  } = options;
  if (_importInFlight) {
    showToast('An import is already running.', true);
    return false;
  }
  _importInFlight = true;
  try {
    return await _importPreparedNow(prepared, { skipConfirm, fileName, fileSize, restoreContext });
  } finally {
    _importInFlight = false;
    if (prepared.streamStaged) {
      try { await clearBackupStagingStreams(); } catch { /* best-effort */ }
    }
  }
}

async function _promptAndOpenEncrypted(source, fileName = '') {
  let opened = null;
  const answer = await askBackupPassword({
    fileName: fileName || 'this backup',
    title: 'Unlock encrypted backup',
    message: `Enter the password used to encrypt ${fileName || 'this backup'}.`,
    submitLabel: 'Unlock backup',
    onSubmit: async (password) => {
      try {
        opened = await openEncryptedBackup(source, password);
        return { ok: true };
      } catch (error) {
        if (error?.code === 'authentication-failed') {
          return { ok: false, message: 'That password did not unlock this backup, or the file is damaged or was modified.' };
        }
        return { ok: false, message: error?.message || 'Could not unlock this backup.' };
      }
    },
  });
  if (!answer || !opened) return null;
  return opened;
}

async function _prepareEncryptedArchive(source, fileName, fileSize, showProgress = false) {
  const opened = await _promptAndOpenEncrypted(source, fileName);
  if (!opened) return null;
  showToast('Reading encrypted backup…');
  try {
    return await prepareArchiveImport(opened.source, {
      fileName, fileSize,
      encrypted: true,
      encryptionPreview: opened.preview,
      onProgress: (event) => {
        if (showProgress && event.phase === 'read') {
          showToast(`Reading backup archive… ${event.streams} sensor stream${event.streams === 1 ? '' : 's'}`);
        }
      },
    });
  } catch (error) {
    showToast(error?.message || 'That encrypted backup could not be read.', true);
    return null;
  }
}

/**
 * Remote/streaming restore entry: accepts a random-access source (Blob or the
 * Android private-file adapter), previews through the same validated archive
 * and restore flow, and releases the downloaded cache in all outcomes.
 * @param {any} source
 * @param {{ fileName?: string, fileSize?: number, release?: () => void|Promise<void> }} [meta]
 */
export async function handleImportSource(source, meta = {}) {
  const fileName = meta.fileName || '';
  const fileSize = Number(meta.fileSize) || Number(source?.size) || 0;
  let prepared = null;
  try {
    if (await detectEncryptedBackup(source)) {
      const opened = await _promptAndOpenEncrypted(source, fileName);
      if (!opened) return false;
      showToast('Reading encrypted backup…');
      try {
        prepared = await prepareArchiveImport(opened.source, {
          fileName, fileSize, encrypted: true, encryptionPreview: opened.preview,
        });
      } catch (error) {
        showToast(error?.message || 'That encrypted backup could not be read.', true);
        return false;
      }
    } else if (await detectBackupArchive(source)) {
      showToast('Reading backup archive…');
      try {
        prepared = await prepareArchiveImport(source, {
          fileName, fileSize,
          onProgress: (event) => {
            if (event.phase === 'read') showToast(`Reading backup archive… ${event.streams} sensor stream${event.streams === 1 ? '' : 's'}`);
          },
        });
      } catch (error) {
        showToast(error?.message || 'That backup archive could not be read.', true);
        return false;
      }
    } else {
      showToast('That remote file is not an OpenHybrid backup.', true);
      return false;
    }
  } finally {
    if (typeof meta.release === 'function') {
      try { await meta.release(); } catch { /* best-effort cache cleanup */ }
    }
  }
  if (!prepared) return false;
  return _importPreparedSource(prepared, { fileName, fileSize });
}

export async function handleImportFile(file, options = {}) {
  if (!file) return false;
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Real backup imports are disabled here.'); return false; }
  if (options.forceArchive) {
    showToast('Reading backup archive…');
    try {
      const prepared = await prepareArchiveImport(file, {
        fileName: file.name || '', fileSize: Number(file.size) || 0,
        onProgress: (event) => {
          if (event.phase === 'read') showToast(`Reading backup archive… ${event.streams} sensor stream${event.streams === 1 ? '' : 's'}`);
        },
      });
      return await _importPreparedSource(prepared, {
        skipConfirm: options.skipConfirm === true,
        fileName: file.name || '', fileSize: Number(file.size) || 0,
        restoreContext: options.restoreContext || 'settings',
      });
    } catch (error) {
      showToast(error?.message || 'That backup archive could not be read.', true);
      return false;
    }
  }
  if (await detectEncryptedBackup(file)) {
    const prepared = await _prepareEncryptedArchive(file, file.name || '', Number(file.size) || 0, true);
    if (!prepared) return false;
    return await _importPreparedSource(prepared, {
      skipConfirm: options.skipConfirm === true,
      fileName: file.name || '', fileSize: Number(file.size) || 0,
      restoreContext: options.restoreContext || 'settings',
    });
  }
  const isArchive = await detectBackupArchive(file);
  if (isArchive) {
    showToast('Reading backup archive…');
    try {
      const prepared = await prepareArchiveImport(file, {
        fileName: file.name || '', fileSize: Number(file.size) || 0,
        onProgress: (event) => {
          if (event.phase === 'read') showToast(`Reading backup archive… ${event.streams} sensor stream${event.streams === 1 ? '' : 's'}`);
        },
      });
      return await _importPreparedSource(prepared, {
        skipConfirm: options.skipConfirm === true,
        fileName: file.name || '', fileSize: Number(file.size) || 0,
        restoreContext: options.restoreContext || 'settings',
      });
    } catch (error) {
      showToast(error?.message || 'That backup archive could not be read.', true);
      return false;
    }
  }
  // Legacy JSON envelope: small files keep the existing whole-string path;
  // oversized legitimate backups are read in bounded streaming pieces.
  if (Number(file.size) > MAX_IMPORT_BYTES) {
    showToast('Reading large backup in bounded sections…');
    try {
      const prepared = await prepareLegacyStreamImport(file, {
        fileName: file.name || '', fileSize: Number(file.size) || 0,
        onProgress: (event) => {
          if (event.phase === 'read') showToast(`Reading large backup… ${event.streams} sensor stream${event.streams === 1 ? '' : 's'}`);
        },
      });
      return await _importPreparedSource(prepared, {
        skipConfirm: options.skipConfirm === true,
        fileName: file.name || '', fileSize: Number(file.size) || 0,
        restoreContext: options.restoreContext || 'settings',
      });
    } catch (error) {
      showToast(error?.message || 'That backup file could not be read.', true);
      return false;
    }
  }
  // The picker is deliberately widened (`.json` + `application/json` +
  // `application/octet-stream` + `text/plain`) because some Android document
  // providers report a JSON file as octet-stream and would otherwise grey it
  // out. That means a non-JSON pick is possible: the parser decides, not the
  // MIME type.
  showToast('Reading backup…');
  const reader = new FileReader();
  return new Promise((resolve) => {
    reader.onerror = () => { showToast('That file could not be read.', true); resolve(false); };
    reader.onabort = () => { showToast('Reading the backup was stopped.', true); resolve(false); };
    reader.onload = (e) => {
      void _importRawText(String(e.target?.result || ''), {
        fileName: file.name || '',
        fileSize: Number(file.size) || 0,
        restoreContext: options.restoreContext || 'settings',
      }).then(resolve, () => resolve(false));
    };
    reader.readAsText(file);
  });
}

export function triggerImport() {
  document.getElementById('settingsImportFile')?.click();
}

export function triggerExternalCsvImport() {
  document.getElementById('settingsExternalCsvFile')?.click();
}

/** Close Settings, refresh the live views, and optionally show imported history. */
function _finishImport({ history = false } = {}) {
  // An import exits the whole route, rather than popping to its parent page
  // after History has already opened. No asynchronous Back may cover it again.
  closeSettings({ replaceHash: true });
  document.dispatchEvent(new Event('app:storage-loaded'));
  if (history) document.dispatchEvent(new CustomEvent('app:open-activities'));
}

export function triggerFitImport() {
  document.getElementById('settingsFitFiles')?.click();
}

/**
 * Comprehensive FIT import for Garmin/Wahoo/Coros/Zwift exports. Opens the
 * shared preview dialog; sensor streams go to IndexedDB and the state summary
 * links into History. Re-importing the same file is detected by deterministic
 * recording id.
 *
 * @param {FileList|File[]|null} fileList
 */
export async function handleFitFiles(fileList) {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. File imports are disabled here.'); return false; }
  const files = [...(fileList || [])];
  if (!files.length) return;
  const result = await openFitImportFlow(files, {
    getState: _getState,
    saveState: (suppress) => saveStateToLocalStorage(suppress),
    showToast: (message, isError) => showToast(message, isError),
    openHistory: false,
    onComplete: () => { _finishImport({ history: true }); },
  });
  return result;
}

export async function handleExternalCsvFile(file) {
  if (!file) return;
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. File imports are disabled here.'); return; }
  if (file.size > CSV_IMPORT_LIMITS.maxBytes) {
    showToast('That CSV is too large to import.', true);
    return;
  }
  let text;
  try {
    // Read bytes so Excel's UTF-16 export is decoded correctly instead of
    // arriving as mojibake headers that look like an empty file.
    text = decodeCsvBytes(await file.arrayBuffer());
  } catch {
    try { text = await file.text(); }
    catch {
      showToast('That file could not be read.', true);
      return;
    }
  }
  // Storage is canonical kilograms; the parsers convert whatever unit the file
  // declares into that target, so a lb export imports exactly.
  const unit = 'kg';

  if (looksLikeBodyCsv(text)) {
    let body;
    try {
      body = parseBodyCsv(text, { unit });
    } catch (error) {
      showToast(error?.message || 'That bodyweight CSV could not be read.', true);
      return;
    }
    const existing = new Set((_getState()?.bodyWeightLog || []).map((e) => e.date));
    const already = body.entries.filter((e) => existing.has(e.date)).length;
    const ok = await confirmModal({
      title: 'Import bodyweight history?',
      message: [
        `${body.entries.length} weigh-in${body.entries.length === 1 ? '' : 's'} from ${body.entries[0].date} to ${body.entries.at(-1).date}.`,
        already ? `${already} date${already === 1 ? '' : 's'} already have a measurement and will be left unchanged.` : '',
        hasBodyFatColumn(text) ? 'This file also contains body fat. Weigh-in import keeps weigh-ins only — import the Body fat (%) CSV separately.' : '',
        '',
        'Only missing dates are added. Your existing measurements are never overwritten.',
      ].filter(Boolean).join('\n'),
      confirmLabel: 'Import weigh-ins',
    });
    if (!ok) return;
    const state = _getState();
    const previousBody = JSON.parse(JSON.stringify(state.bodyWeightLog || []));
    const result = applyBodyweightCsvImport(state, body);
    if (!result.added) {
      showToast('Those weigh-ins are already in your log.');
      return;
    }
    const weighSaved = await saveStateToLocalStorage(false);
    if (!weighSaved) {
      state.bodyWeightLog = previousBody;
      showToast('That bodyweight CSV could not be saved on this device. Nothing was imported.', true);
      return;
    }
    showToast(
      `Imported ${result.added} weigh-in${result.added === 1 ? '' : 's'}${result.skipped ? ` · ${result.skipped} existing skipped` : ''}`,
    );
    _finishImport();
    return;
  }

  if (looksLikeMeasurementsCsv(text)) {
    let measured;
    try {
      measured = parseMeasurementsCsv(text, { unit });
    } catch (error) {
      showToast(error?.message || 'That measurements CSV could not be read.', true);
      return;
    }
    const existing = new Set((_getState()?.bodyMeasurements || []).map((e) => e.date));
    const already = measured.entries.filter((e) => existing.has(e.date)).length;
    const ok = await confirmModal({
      title: 'Import body measurements?',
      message: [
        `${measured.entries.length} measurement date${measured.entries.length === 1 ? '' : 's'} from ${measured.entries[0].date} to ${measured.entries.at(-1).date}.`,
        already ? `${already} date${already === 1 ? '' : 's'} already have measurements and will be left unchanged.` : '',
        '',
        'Only missing dates are added. Existing measurements are never overwritten.',
      ].filter(Boolean).join('\n'),
      confirmLabel: 'Import measurements',
    });
    if (!ok) return;
    const state = _getState();
    const previousMeasurements = JSON.parse(JSON.stringify(state.bodyMeasurements || []));
    const result = applyMeasurementsCsvImport(state, measured);
    if (!result.added) {
      showToast('Those dates already have measurements — existing entries are never overwritten.');
      return;
    }
    const measureSaved = await saveStateToLocalStorage(false);
    if (!measureSaved) {
      state.bodyMeasurements = previousMeasurements;
      showToast('That measurements CSV could not be saved on this device. Nothing was imported.', true);
      return;
    }
    showToast(
      `Imported ${result.added} measurement date${result.added === 1 ? '' : 's'}${result.skipped ? ` · ${result.skipped} existing skipped` : ''}`,
    );
    _finishImport();
    return;
  }

  let parsed;
  try {
    parsed = parseWorkoutCsv(text, { unit });
  } catch (error) {
    showToast(error?.message || 'That CSV could not be read.', true);
    return;
  }
  if (!parsed.sessions.length) {
    showToast('No importable workouts found in that CSV.', true);
    return;
  }
  const preview = previewWorkoutCsvImport(_getState(), parsed);
  const newSetsLabel = preview.newSessions === parsed.sessions.length
    ? `${parsed.totalSets} strength set${parsed.totalSets === 1 ? '' : 's'}`
    : `${parsed.totalSets} strength set${parsed.totalSets === 1 ? '' : 's'} in ${parsed.sessions.length} session${parsed.sessions.length === 1 ? '' : 's'}`;

  const ok = await confirmModal({
    title: 'Import workout history?',
    message: [
      `${preview.newSessions} workout${preview.newSessions === 1 ? '' : 's'} · ${newSetsLabel}`,
      preview.duplicates ? `${preview.duplicates} session${preview.duplicates === 1 ? '' : 's'} already exist and will be skipped (skip duplicates; nothing existing is overwritten).` : '',
      parsed.cardioRows ? `${parsed.cardioRows} cardio row${parsed.cardioRows === 1 ? '' : 's'} will be imported as run data.` : '',
      preview.includesConventions ? 'Convention/calculation columns detected and preserved on the imported sets.' : 'No convention columns found — rows keep their legacy stored meaning.',
      preview.includesSides ? 'Side columns or side rows detected; completed sides are kept and partial sides stay partial.' : '',
      preview.includesAssistBand ? 'Assist/band columns detected and preserved.' : '',
      'Weights are stored in kilograms; any lb cells are converted on import.',
      parsed.skippedInvalid ? `${parsed.skippedInvalid} row${parsed.skippedInvalid === 1 ? '' : 's'} had no usable date, exercise or set value and will be skipped.` : '',
      parsed.skippedUnsupported ? `${parsed.skippedUnsupported} unsupported row${parsed.skippedUnsupported === 1 ? '' : 's'} will be skipped.` : '',
      'CSV is a strength-history exchange, not a backup: settings, programs, routines, routes, photos, setup definitions and exported session HR/calorie/bodyweight columns are not restored.',
      '',
      'They are added as archived history. Your current program and active workout are left alone. Re-importing the same file will not duplicate sessions.',
    ].filter(Boolean).join('\n'),
    confirmLabel: 'Import history',
  });
  if (!ok) return;

  const state = _getState();
  const previousCustomExercises = Array.isArray(state.customExercises) ? state.customExercises.slice() : state.customExercises;
  const result = applyWorkoutCsvImport(state, parsed, {
    resolveName: (name) => resolveExercise(name)?.name || null,
  });
  if (!result.added.length) {
    showToast('Those workouts are already in your history.');
    return;
  }
  const historySaved = await saveStateToLocalStorage(false);
  if (!historySaved) {
    // A failed local write must not leave imported sessions only in memory.
    for (const key of result.added) delete state.weeks[key];
    state.customExercises = previousCustomExercises;
    showToast('That CSV could not be saved on this device. Nothing was imported.', true);
    return;
  }
  const parts = [
    `${result.added.length} workout${result.added.length === 1 ? '' : 's'}`,
    `${result.sets} set${result.sets === 1 ? '' : 's'}`,
    result.runs ? `${result.runs} run${result.runs === 1 ? '' : 's'}` : '',
    result.skipped.length ? `${result.skipped.length} duplicate${result.skipped.length === 1 ? '' : 's'} skipped` : '',
  ].filter(Boolean);
  showToast(`Imported ${parts.join(' · ')}`);
  _finishImport({ history: true });
}

/** Read + validate + migrate a file into a detached state. Never throws. */
async function _prepareImport(rawText, { fileName = '', fileSize = 0 } = {}) {
  if (!String(rawText || '').trim()) {
    showToast('That file is empty.', true);
    return null;
  }
  let parsed;
  try { parsed = JSON.parse(rawText); }
  catch { showToast('Import failed: that is not valid JSON.', true); return null; }

  if (isUnsupportedExportVersion(parsed)) {
    showToast('This backup uses a newer export format. Update openHybrid, then import.', true);
    return null;
  }

  // Accepts BOTH the versioned envelope (with routes) AND legacy raw-appState
  // exports, and validates the shape before touching stored data.
  const result = parseImport(parsed);
  if (!result) {
    showToast('Import failed: this is not an openHybrid backup.', true);
    return null;
  }
  const checked = validateImport(result.state, {
    currentSchemaVersion: CURRENT_SCHEMA_VERSION,
    rawText,
  });
  if (!checked.ok) {
    showToast(importReasonMessage(checked.reason, { bytes: fileSize }), true);
    return null;
  }

  // Upgrade a detached in-memory copy before touching the live state key. A
  // migration failure therefore leaves the current bytes intact.
  let migratedState;
  try {
    migratedState = normalizeRestoredPlanIdentity(migrateState(checked.state));
  } catch (error) {
    showToast(isStateMigrationError(error)
      ? 'Import stopped safely: this file could not be upgraded.'
      : 'Import failed while reading the file.', true);
    return null;
  }

  const meta = {
    schemaVersion: result.meta?.schemaVersion ?? migratedState.schemaVersion,
    appVersion: result.meta?.appVersion,
    exportedAt: result.meta?.exportedAt,
    formatVersion: result.meta?.formatVersion,
  };
  return {
    state: migratedState,
    routeRecords: result.routeRecords,
    routes: result.routes,
    routeScope: result.routeScope,
    routeCount: result.routeScope.source === 'routes'
      ? Object.keys(result.routes).length
      : result.routeRecords.length,
    activityStreams: referencedStreamsForState(migratedState, result.activityStreams || []),
    activityStreamScope: result.activityStreamScope || { present: false, verified: false, complete: false, count: 0, reason: 'legacy-state' },
    activityStreamCount: Array.isArray(result.activityStreams) ? result.activityStreams.length : 0,
    legacy: result.legacy,
    meta,
    shape: describeImport(migratedState, meta),
    dropped: [
      ...(Array.isArray(checked.dropped) ? checked.dropped : []),
      ...(Array.isArray(result.routeDrops) ? result.routeDrops : []),
      ...(Array.isArray(result.activityStreamIssues) ? result.activityStreamIssues : []),
    ],
    fileName,
    fileSize,
  };
}

/** The validated local photo metadata a JSON Replace must leave attached. */
function _localPhotoMetadata(state) {
  return listPhotos(state).map((photo) => ({ ...photo }));
}

/** A pending GPS recording owns route/state writes; Replace waits for it. */
function _hasActiveGpsSession() {
  try { return !!localStorage.getItem(ACTIVE_GPS_STORAGE_KEY); } catch { return false; }
}

/** The actionable stop message for a stale or unsafe Replace. */
function _stopReplace(message) {
  closeImportSheet();
  showToast(message, true);
  return false;
}

function _staleReplaceMessage() {
  return 'Your data changed while preparing the import. The replace was stopped before changing anything. Review the backup again.';
}

function _routeConflictMessage(skipConfirm) {
  return skipConfirm
    ? 'This state-only copy contains runs that cannot be matched safely to the GPS routes on this device. The restore was stopped before changing your data. Import a backup with verified GPS instead.'
    : 'This backup does not prove its GPS scope, and its runs could show GPS routes already on this device. The replace was stopped before changing your data. Choose Merge, or use a backup with verified GPS.';
}

/** The pre-import snapshot, with routes when they can be read safely. */
async function _snapshotCurrentState(currentState) {
  try {
    const built = await buildCompleteBackup(currentState);
    return built.content;
  } catch {
    // Routes are an IndexedDB read that can fail; a snapshot without them is
    // still a complete copy of every logged set, which is the point. Keep it in
    // the legacy state-only shape: a v4 envelope with an empty route list would
    // falsely claim verified GPS coverage.
    try { return JSON.stringify(stripDeviceLocalForExport(currentState)); }
    catch { return null; }
  }
}

/**
 * Validate, migrate and commit an import. With `skipConfirm` (the explicit
 * "restore previous import backup" action) the sheet is bypassed and the file
 * replaces the live state, exactly as the recovery path always did.
 */
async function _importRawText(rawText, options = {}) {
  if (_importInFlight) {
    showToast('An import is already running.', true);
    return false;
  }
  _importInFlight = true;
  try {
    return await _importRawTextNow(rawText, options);
  } finally {
    _importInFlight = false;
  }
}

async function _importRawTextNow(rawText, { skipConfirm = false, fileName = '', fileSize = 0, restoreContext = 'settings', confirmClearGoals = false } = {}) {
  const prepared = await _prepareImport(rawText, { fileName, fileSize });
  if (!prepared) return false;
  return _importPreparedNow(prepared, { skipConfirm, fileName, fileSize, restoreContext, confirmClearGoals });
}

async function _importPreparedNow(prepared, { skipConfirm = false, fileName = '', fileSize = 0, restoreContext = 'settings', confirmClearGoals = false } = {}) {
  const current = _getState();
  if (!current) { showToast('Training data is not ready yet.', true); return false; }
  const revisionAtStart = stateRevision(current);
  const onboardingRestore = restoreContext === 'onboarding';

  let mode = 'replace';
  /** @type {string[]|null} */
  let selectedMergeCategories = null;
  let restorePreviewModel = null;
  let restoreSummary = null;
  if (!skipConfirm) {
    const previewLines = importPreviewLines(prepared.shape, {
      fileName: prepared.fileName,
      fileSize: prepared.fileSize,
    });
    const repairCount = prepared.dropped.reduce((sum, entry) => {
      const count = Number(entry?.count);
      return sum + (Number.isInteger(count) && count > 0 ? count : 1);
    }, 0);
    if (repairCount) {
      previewLines.push(`${repairCount} record${repairCount === 1 ? '' : 's'} need repair; details will be in the import result.`);
    }
    if (prepared.archive) {
      const summary = prepared.archiveSummary || {};
      const encrypted = summary.encrypted === true;
      restorePreviewModel = buildRestorePreview({
        preview: summary.preview,
        coverage: summary.coverage,
        shape: prepared.shape,
        state: prepared.state,
        restoreMode: onboardingRestore ? 'onboarding' : undefined,
        encrypted,
        formatVersion: summary.version || prepared.meta?.formatVersion || null,
        backupKind: summary.backupKind || 'comprehensive',
        createdAt: prepared.meta?.exportedAt || summary.preview?.generatedAt || null,
        appVersion: prepared.meta?.appVersion || summary.preview?.appVersion || null,
        schemaVersion: prepared.meta?.schemaVersion ?? null,
        appSchemaVersion: CURRENT_SCHEMA_VERSION,
        fileSize: prepared.fileSize || 0,
        uncompressedSize: summary.totalUncompressedBytes || null,
        localState: current,
      });
      restoreSummary = restorePreviewModel.stateSummary;
      if (summary.complete) {
        previewLines.push(summary.routesIncluded !== false && summary.streamsIncluded !== false
          ? 'Complete backup archive — training, custom names, recordings, GPS routes and sensor streams are included. Progress photo images use the separate photo ZIP.'
          : 'Compact backup archive — training, settings, programs and activity summaries are included. GPS routes and sensor streams are not included; routes and streams already on this device are kept on Replace. Progress photo images use the separate photo ZIP.');
      } else {
        previewLines.push('Partial backup archive — only complete sections are applied; unverified routes or sensor streams already on this device are preserved.');
      }
      previewLines.push(`Format: ${restorePreviewModel.formatLabel} · ${restorePreviewModel.kindLabel} · created ${restorePreviewModel.createdAtLabel} · from openHybrid ${restorePreviewModel.appVersionLabel}`);
      previewLines.push(`Encryption: ${restorePreviewModel.encryptionLabel}`);
      previewLines.push(`Workouts: ${restorePreviewModel.counts.workouts} · Activities: ${restorePreviewModel.counts.activities} · Programs: ${restorePreviewModel.counts.programmes} · Routines: ${restorePreviewModel.counts.routines} · Custom exercises: ${restorePreviewModel.counts.customExercises}`);
      previewLines.push(`Health data: ${restorePreviewModel.healthCoverage.summary}`);
      previewLines.push(`Sensor streams: ${restorePreviewModel.sensorCoverage.summary} · GPS routes: ${restorePreviewModel.gpsCoverage.summary}`);
      previewLines.push(`Date range: ${restorePreviewModel.dateRange.summary} · Restore size: ${restorePreviewModel.estimates.summary}`);
      previewLines.push(`Compatibility: ${restorePreviewModel.compatibility.label}${restorePreviewModel.compatibility.state === 'current' ? '' : ` — ${restorePreviewModel.compatibility.detail}`}`);
      previewLines.push(`Conflicts: ${restorePreviewModel.conflicts.lines.join(' ')}`);
      previewLines.push(`Restore scope: ${restorePreviewModel.restoreScope.label} — ${restorePreviewModel.restoreScope.detail}`);
      previewLines.push(...restoreStateSummaryLines(restoreSummary));
      prepared.restorePreview = restorePreviewModel;
    } else if (!prepared.archive) {
      previewLines.push('This file is not encrypted — anyone who can open it can read its contents.');
      restoreSummary = buildRestoreStateSummary(prepared.state);
      const scopeLabel = prepared.legacy ? 'Legacy JSON backup' : 'JSON training backup';
      const createdLabel = prepared.meta?.exportedAt || 'Unknown export time';
      const appVersionLabel = prepared.meta?.appVersion || 'Unknown app version';
      previewLines.push(`Format: ${scopeLabel} · created ${createdLabel} · from openHybrid ${appVersionLabel}`);
      previewLines.push(`Restore scope: ${scopeLabel} — ${prepared.legacy
        ? 'Training state restored from an older JSON export; routes and streams may need separate verification.'
        : 'Backup JSON restored as the whole state; GPS routes use the verified route scope.'}`);
      previewLines.push(...restoreStateSummaryLines(restoreSummary));
      prepared.restorePreview = {
        stateSummary: restoreSummary,
        restoreScope: { label: scopeLabel },
        restoreOperation: {
          mode: onboardingRestore ? 'full-restore' : 'replace',
          label: onboardingRestore ? 'Full restore — replaces everything' : 'Restore backup',
          detail: 'Restores the whole backup as this device’s app state.',
        },
      };
    }
    if (!onboardingRestore) {
      previewLines.push('Restore modes: Merge never switches your active program or moves your current week — it adds selected categories or missing records. Full restore (Replace) makes this file the whole state.');
    }
    if (prepared.legacyStreaming) {
      previewLines.push('Large legacy backup read in bounded sections. Your current data is unchanged until you confirm.');
    }
    const choice = await askImportMode({
      fileName: prepared.fileName,
      photoCount: prepared.shape.photos,
      previewLines,
      routeScope: prepared.routeScope,
      routeCount: prepared.routeCount,
      onboarding: onboardingRestore,
      restoreSummary,
      restorePreview: prepared.restorePreview || null,
    });
    if (!choice) { closeImportSheet(); return false; }
    mode = onboardingRestore ? 'replace' : choice.mode;
    selectedMergeCategories = mode === 'merge' ? choice.categories : null;
  }

  // Additive strength goals are fail-closed replacement data: if the backup
  // carried malformed/incomplete goal rows (including null or a non-array),
  // repair-dropping them must never silently remove valid local goals. Merge
  // still imports its valid siblings and reports rejects in the result sheet.
  const malformedGoals = mode === 'replace' && Array.isArray(prepared.dropped)
    ? prepared.dropped.filter((entry) => entry?.kind === 'strength-goal')
    : [];
  const directGoalFieldInvalid = mode === 'replace'
    && Object.prototype.hasOwnProperty.call(prepared.state, 'strengthGoals')
    && !Array.isArray(prepared.state.strengthGoals);
  if (malformedGoals.length || directGoalFieldInvalid) {
    const detail = malformedGoals[0]?.reason
      ? ` (${malformedGoals[0].reason})`
      : directGoalFieldInvalid && prepared.state.strengthGoals === null ? ' (goals-null)' : '';
    return _stopReplace(`This backup contains malformed strength-goal data${detail}, so it was not restored. Your existing goals and training were left unchanged.`);
  }

  // An explicit empty list is an intentional clear, not a legacy omission.
  // Replacing local goals with it requires a dedicated confirmation; missing
  // strengthGoals (older v24 backup) keeps local goals below instead.
  const incomingExplicitEmptyGoals = Object.prototype.hasOwnProperty.call(prepared.state, 'strengthGoals')
    && Array.isArray(prepared.state.strengthGoals)
    && prepared.state.strengthGoals.length === 0;
  const localGoalsCount = normalizeStrengthGoalsField(current).goals.length;
  if (mode === 'replace' && incomingExplicitEmptyGoals && localGoalsCount > 0 && confirmClearGoals !== true) {
    const approved = await confirmModal({
      title: 'Clear strength goals?',
      message: `This backup contains an empty strength-goal list. Replacing will remove ${localGoalsCount} existing goal${localGoalsCount === 1 ? '' : 's'} on this device. Your training history, programmes, routines, settings and legacy PR goals in the backup follow the restore's normal scope.`,
      confirmLabel: 'Replace and clear goals',
      cancelLabel: 'Cancel',
      danger: true,
    });
    if (!approved) {
      return _stopReplace('Replace cancelled. Your existing strength goals and training data were left unchanged.');
    }
  }

  if (!skipConfirm) {
    setImportBusy(onboardingRestore ? 'Restoring your backup…' : mode === 'replace' ? 'Replacing your data…' : 'Merging your backup…');
  }

  // A GPS recording owns the route/state write path. Replacing underneath it
  // would let an older finishing save clobber the restored data, so fail closed
  // before the first live write.
  if (mode === 'replace' && _hasActiveGpsSession()) {
    return _stopReplace('Finish or discard the active GPS recording before replacing data.');
  }

  const routeCount = prepared.routeCount;

  // Snapshot BEFORE any write. The rolling localStorage copy is what the
  // "Restore previous import backup" row restores; the downloadable JSON is
  // what the result sheet offers, so the snapshot is a real file, not a promise.
  // The recovery entry has no result sheet, so it skips that second route read.
  // Large streaming restores avoid building a huge legacy v4 snapshot string;
  // the rolling previous compact state still backs "Restore previous import
  // backup" and post-commit failures roll back state + routes below.
  const skipHeavySnapshot = onboardingRestore
    || !!prepared.streamStaged
    || Object.keys(current?.weeks || {}).some((key) => String(key).startsWith('arch:'))
    || Object.keys(current?.activityRecordings || {}).length > 0;
  const snapshotJson = (skipConfirm || skipHeavySnapshot) ? null : await _snapshotCurrentState(current);
  const previousRouteRecords = (prepared.streamStaged && !skipConfirm)
    ? await getAllRouteRecords().catch(() => null)
    : null;
  const previousStorageSnapshot = captureStorageCommittedSnapshot();

  // The preview may have been open while a workout/photo/GPS save changed the
  // live state, and the snapshot itself is asynchronous. Re-check the exact
  // revision before any mutation; any change stops the replace untouched.
  if (mode === 'replace') {
    if (_getState() !== current || revisionChanged(current, revisionAtStart)) {
      return _stopReplace(_staleReplaceMessage());
    }
    if (_hasActiveGpsSession()) {
      return _stopReplace('Finish or discard the active GPS recording before replacing data.');
    }
    // Unverified scope keeps the local route store. Refuse the replace when an
    // imported legacy/weak run could reach one of those preserved routes.
    if (!prepared.routeScope.verified) {
      let routeSnapshot;
      try {
        routeSnapshot = await getRoutePreservationSnapshot();
      } catch {
        return _stopReplace('GPS routes could not be read safely. The replace was stopped before changing your data.');
      }
      if (findPreservedRouteConflict(prepared.state, routeSnapshot)) {
        return _stopReplace(_routeConflictMessage(skipConfirm));
      }
      // The route read is another async boundary; repeat the fence.
      if (_getState() !== current || revisionChanged(current, revisionAtStart)) {
        return _stopReplace(_staleReplaceMessage());
      }
      if (_hasActiveGpsSession()) {
        return _stopReplace('Finish or discard the active GPS recording before replacing data.');
      }
    }
  }

  // Capture the local photo metadata only after the final fence. There is no
  // await between this read and the state write, so it is the pre-commit copy.
  const localPhotos = mode === 'replace' ? _localPhotoMetadata(current) : null;
  let merged = null;
  if (mode === 'merge') {
    const incoming = selectedMergeCategories
      ? projectStateForMergeCategories(prepared.state, selectedMergeCategories)
      : prepared.state;
    merged = mergeStates(current, incoming);
  }
  const nextState = merged ? merged.state : prepared.state;
  if (!nextState.settings || typeof nextState.settings !== 'object' || Array.isArray(nextState.settings)) {
    nextState.settings = {};
  }
  // Explicit map tile consent is device-local. Restore/import preserves this
  // device's existing consent state (including a prior revocation) and never
  // adopts permission from the imported file.
  nextState.settings.map = restoreMapPrefsForDevice(nextState.settings.map, current?.settings?.map);
  // Device-local dashboard presentation/layout preferences are never adopted
  // implicitly from a backup; portable layout transfer has its own explicit
  // export/restore opt-in flow.
  restoreDashboardPrefsForDevice(nextState, current);
  // Older backups predate additive strength goals. A replace/restore must not
  // erase goals already on this device when the file has no additive field.
  if (mode === 'replace' && !Object.prototype.hasOwnProperty.call(nextState, 'strengthGoals')) {
    const localGoals = normalizeStrengthGoalsField(current);
    nextState.strengthGoals = localGoals.present ? localGoals.goals : [];
  }
  // JSON never carries photo bytes. A Replace keeps the local, addressable
  // metadata verbatim and never adopts the file's metadata-only references.
  if (mode === 'replace') {
    nextState.progressPhotos = localPhotos;
    // Health Connect is a device grant. Restored history is portable, but the
    // connection flag/permission status must never cross devices implicitly.
    if (nextState.healthConnect && typeof nextState.healthConnect === 'object' && !Array.isArray(nextState.healthConnect)) {
      nextState.healthConnect = {
        ...nextState.healthConnect,
        connected: false,
        lastSync: null,
        background: {},
        fieldStatus: {},
      };
    }
  }
  if (onboardingRestore) {
    nextState.settings.onboardingComplete = true;
    delete nextState._justOnboarded;
  }
  const report = withImportDrops(merged ? merged.report : replacementReport(nextState), prepared.dropped);

  // ── The write. Storage first, memory second: a quota failure leaves the
  // current state — in memory and on disk — untouched instead of adopting a
  // backup that was never saved. Only THIS block may claim "unchanged".
  let importedJson = '';
  try {
    if (!skipConfirm) {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) localStorage.setItem(STORAGE_KEY + '_backup', stored);
    }
    cancelPendingLocalSave();
    importedJson = await commitImportedStateSafe(nextState);
  } catch (error) {
    closeImportSheet();
    if (prepared.streamStaged) { try { await clearBackupStagingStreams(); } catch { /* best-effort */ } }
    showToast(isStateMigrationError(error)
      ? 'Import stopped safely: this file could not be upgraded.'
      : 'Import failed while saving — your data is unchanged.', true);
    return false;
  }

  async function rollbackStreamingFailure() {
    try { if (previousRouteRecords) await replaceRouteRecords(previousRouteRecords); } catch { /* best-effort */ }
    try { await clearBackupStagingStreams(); } catch { /* best-effort */ }
    try { await rollbackCommittedStorage(previousStorageSnapshot, current); } catch { /* best-effort */ }
    closeImportSheet();
    showToast('Restore failed before replacing saved data — your previous training data was kept.', true);
  }

  // ── After a successful commit nothing below may claim the data was untouched.
  if (!skipConfirm) setImportBusy('Restoring GPS routes…');
  // A Replace only touches routes when the envelope proves its GPS scope. The
  // replacement is one route-store transaction; unknown/ambiguous scope keeps
  // the local routes and never falls back to deleting the shared database.
  let restoredRouteCount = 0;
  let routesFailed = false;
  let routeCountMismatch = false;
  let routeOutcome = 'untouched';
  if (mode === 'replace') {
    if (prepared.routeScope.verified) {
      try {
        const result = prepared.routeScope.source === 'routes'
          ? await replaceRoutes(prepared.routes)
          : await replaceRouteRecords(prepared.routeRecords);
        restoredRouteCount = result.written;
        if (!result.ok) {
          routesFailed = true;
          routeOutcome = 'failed';
        } else if (result.written !== prepared.routeScope.count) {
          // The verified envelope promised this many records; a different count
          // means the commit cannot be described as a complete route restore.
          routesFailed = true;
          routeCountMismatch = true;
          routeOutcome = 'count-mismatch';
        } else {
          routeOutcome = result.written ? 'restored' : 'cleared-empty';
        }
      } catch {
        routesFailed = true;
        routeOutcome = 'failed';
      }
    } else {
      routeOutcome = prepared.routeScope.reason === 'route-repairs' ? 'preserved-repairs' : 'preserved-unknown';
    }
  } else if (selectedMergeCategories && !selectionIncludesHistory(selectedMergeCategories)) {
    routeOutcome = 'untouched';
  } else {
    try {
      restoredRouteCount = prepared.routeRecords.length
        ? await putRouteRecords(prepared.routeRecords)
        : await putRoutes(prepared.routes);
      routeOutcome = restoredRouteCount ? 'restored' : 'untouched';
    } catch {
      routesFailed = true;
      routeOutcome = 'failed';
    }
  }

  if (prepared.streamStaged && (routesFailed || routeCountMismatch)) {
    await rollbackStreamingFailure();
    return false;
  }

  // Activity sensor streams: Replace only rewrites them when the backup proves
  // a complete stream read; otherwise local streams are preserved. Merge keeps
  // existing local streams and adds new incoming streams whose recording
  // summary exists in the merged state, then removes unreferenced streams.
  let restoredStreamCount = 0;
  let streamsFailed = false;
  let streamOutcome = 'untouched';
  if (mode === 'replace') {
    if (prepared.activityStreamScope.verified) {
      try {
        const result = prepared.streamStaged
          ? await replaceActivityStreamsFromStaging(referencedRecordingIds(nextState))
          : await replaceActivityStreams(prepared.activityStreams);
        restoredStreamCount = result.written;
        if (!result.ok) {
          streamsFailed = true;
          streamOutcome = 'failed';
        } else {
          streamOutcome = result.written ? 'restored' : 'cleared-empty';
        }
      } catch {
        streamsFailed = true;
        streamOutcome = 'failed';
      }
    } else {
      streamOutcome = prepared.activityStreamScope.reason === 'stream-repairs' ? 'preserved-repairs' : 'preserved-unknown';
    }
  } else if (selectedMergeCategories && !selectionIncludesHistory(selectedMergeCategories)) {
    streamOutcome = 'untouched';
  } else {
    try {
      const keepIds = new Set(referencedRecordingIds(nextState));
      if (prepared.streamStaged) {
        const existingKeys = await getAllActivityStreamKeys();
        const result = await mergeActivityStreamsFromStaging(keepIds, existingKeys);
        if (!result.ok) throw new Error('stream-write-failed');
        restoredStreamCount = result.written;
      } else {
        const existingStreams = await getAllActivityStreams();
        const existingIds = new Set(existingStreams.map((stream) => stream?.id).filter(Boolean));
        const incoming = prepared.activityStreams.filter((stream) => keepIds.has(stream.id) && !existingIds.has(stream.id));
        if (incoming.length) {
          const result = await putActivityStreams(incoming);
          if (!result.ok) throw new Error('stream-write-failed');
          restoredStreamCount = result.written;
        }
        const prune = await pruneActivityStreams(keepIds);
        if (!prune.ok) streamsFailed = true;
      }
      streamOutcome = restoredStreamCount ? 'restored' : 'untouched';
    } catch {
      streamsFailed = true;
      streamOutcome = 'failed';
    }
  }
  if (prepared.streamStaged && streamsFailed) {
    await rollbackStreamingFailure();
    return false;
  }

  // Inspect the real Android mirror result. Browser/PWA builds have no bridge;
  // an applicable Android failure or a still-queued write is a partial outcome,
  // not a complete cross-store restore.
  let mirrorOutcome = { applicable: false, confirmed: true, status: 'unavailable' };
  if (mirrorSupported()) {
    try {
      const result = await writeMirrorConfirmed(importedJson);
      mirrorOutcome = {
        applicable: true,
        confirmed: result.status === 'saved' || result.status === 'unchanged',
        status: result.status,
        cause: result.cause || null,
      };
    } catch {
      mirrorOutcome = { applicable: true, confirmed: false, status: 'error' };
    }
  }
  const mirrorNote = mirrorImportNotice(mirrorOutcome);

  if (onboardingRestore) {
    // Welcome restore is a full, deliberate replacement: keep no prefilled
    // setup draft, and hand one-shot resume/auto-advance hints to the reloaded
    // restored Home.
    clearOnboardingDraft();
    if (restoreSummary?.unfinishedWorkout?.present) setRestoreResumeHandoff(restoreSummary.unfinishedWorkout);
    else setRestoreResumeHandoff(null);
    suppressRestoreAutoAdvance();
  }

  if (skipConfirm) {
    const routeCopy = routeCountMismatch
      ? `The GPS route update committed ${restoredRouteCount} of ${prepared.routeScope.count} verified routes. Re-import the copy before relying on its maps.`
      : routesFailed
        ? 'GPS routes could not be updated; the routes already on this device were kept.'
        : routeOutcome === 'preserved-unknown'
          ? (prepared.routeScope.reason === 'not-included'
            ? 'Compact backup does not include GPS routes; routes on this device were kept.'
            : 'GPS routes and progress photos on this device were kept.')
          : routeOutcome === 'preserved-repairs'
            ? 'GPS routes on this device were kept because the copy needed route repair.'
            : routeOutcome === 'cleared-empty'
              ? 'The copy confirmed no GPS routes; routes on this device were cleared.'
              : restoredRouteCount
                ? `${restoredRouteCount} GPS route${restoredRouteCount === 1 ? '' : 's'} restored; progress photos on this device were kept.`
                : 'Progress photos on this device were kept.';
    const streamCopy = streamsFailed
      ? ' Activity sensor streams could not be updated; re-import a full backup.'
      : prepared.activityStreamScope?.reason === 'not-included'
        ? ' Sensor streams were not included in this compact backup and were kept.'
        : restoredStreamCount ? `${restoredStreamCount} sensor stream${restoredStreamCount === 1 ? '' : 's'} restored.` : '';
    showToast(`Training restored. ${routeCopy}${streamCopy ? ` ${streamCopy}` : ''}${mirrorNote ? ` ${mirrorNote}` : ''} Reloading…`);
    setTimeout(() => location.reload(), 1200);
    return true;
  }

  showImportOutcome({
    report,
    fileName: prepared.fileName,
    snapshotJson,
    snapshotDownload: !snapshotJson && prepared.streamStaged ? () => downloadImportBackup() : null,
    snapshotName: `openhybrid-before-import-${todayKey()}.json`,
    autoReload: true,
    onboardingRestore,
  });
  // Training, GPS and photos each report their own outcome. Never let a
  // committed training import read as a complete restore when routes or photos
  // were kept or the route write failed.
  const summary = document.getElementById('importResultSummary');
  if (summary) {
    const notes = [];
    if (onboardingRestore) {
      notes.push({ warning: false, text: 'Onboarding complete — your restored Home opens after reload. Existing workout history stays available in Progress and History.' });
      if (restoreSummary) {
        for (const line of restoreStateSummaryLines(restoreSummary)) notes.push({ warning: false, text: line });
      }
    }
    if (routeCountMismatch) {
      notes.push({
        warning: true,
        text: `Your training imported, but the GPS route update committed ${restoredRouteCount} of ${prepared.routeScope.count} verified routes. Re-import the file or restore the previous copy before relying on the maps.`,
      });
    } else if (routesFailed) {
      notes.push({
        warning: true,
        text: routeCount
          ? `Your training imported, but ${routeCount} GPS route${routeCount === 1 ? '' : 's'} could not be restored. The routes already on this device were kept. Re-import the file to try again.`
          : 'Your training imported, but the GPS route update failed. The routes already on this device were kept.',
      });
    } else if (mode === 'replace' && routeOutcome === 'cleared-empty') {
      notes.push({ warning: false, text: 'No GPS routes were in this backup. GPS routes on this device were cleared for the replacement.' });
    } else if (mode === 'replace' && routeOutcome === 'preserved-unknown') {
      notes.push({
        warning: false,
        text: prepared.routeScope.reason === 'legacy-state'
          ? 'This copy is training state only; GPS routes already on this device were kept.'
          : prepared.routeScope.reason === 'not-included'
            ? 'This compact backup does not include GPS routes; routes already on this device were kept.'
            : 'GPS routes already on this device were kept because this file does not confirm its GPS scope.',
      });
    } else if (mode === 'replace' && routeOutcome === 'preserved-repairs') {
      notes.push({ warning: false, text: 'GPS routes already on this device were kept because this file\'s route data needed repair.' });
    } else if (restoredRouteCount) {
      notes.push({ warning: false, text: `${restoredRouteCount} GPS route${restoredRouteCount === 1 ? '' : 's'} restored` });
    }
    if (streamsFailed) {
      notes.push({
        warning: true,
        text: mode === 'replace'
          ? 'Your training imported, but saved activity sensor streams could not be restored. Re-import the file or restore the previous copy before relying on activity charts.'
          : 'Your training imported, but some activity sensor streams could not be saved. Re-import the file to try again.',
      });
    } else if (mode === 'replace' && prepared.activityStreamScope.reason === 'stream-repairs') {
      notes.push({ warning: false, text: 'Activity sensor streams already on this device were kept because this file\'s stream data needed repair.' });
    } else if (mode === 'replace' && prepared.activityStreamScope.reason === 'not-included') {
      notes.push({ warning: false, text: 'This compact backup does not include sensor streams; streams already on this device were kept.' });
    } else if (mode === 'replace' && prepared.activityStreamScope.verified && streamOutcome === 'cleared-empty' && prepared.activityStreamCount > 0) {
      notes.push({ warning: false, text: 'The backup confirmed no activity sensor streams; streams on this device were cleared.' });
    } else if (restoredStreamCount) {
      notes.push({ warning: false, text: `${restoredStreamCount} activity sensor stream${restoredStreamCount === 1 ? '' : 's'} restored` });
    }
    if (mode === 'replace') {
      notes.push({ warning: false, text: 'Progress photos already on this device were kept; this backup does not contain photo images.' });
    } else if (selectedMergeCategories) {
      notes.push({ warning: false, text: describeSelectedCategories(selectedMergeCategories) });
    }
    if (mirrorNote) notes.push({ warning: true, text: mirrorNote });
    for (const entry of notes) {
      const note = document.createElement('p');
      note.className = entry.warning ? 'imp__warn' : 'imp__fact';
      note.textContent = entry.text;
      summary.appendChild(note);
    }
  }
  if (!report.totals.added && !report.totals.updated) {
    // An identical re-import is a success, not a silent no-op: the sheet says so.
    summary?.setAttribute('data-noop', 'true');
  }
  return true;
}

/** True when an import/restore has left a previous copy behind. */
export function hasImportBackup() {
  try { return !!localStorage.getItem(STORAGE_KEY + '_backup'); } catch { return false; }
}

/**
 * Save the copy taken before the last import as a JSON file. The rolling
 * localStorage copy is what "Restore previous import backup" reads; this is the
 * same data made portable, so a snapshot exists outside the device too.
 */
export async function downloadImportBackup() {
  let raw = null;
  try { raw = localStorage.getItem(STORAGE_KEY + '_backup'); } catch { /* storage unavailable */ }
  if (!raw) {
    showToast('There is no previous import backup on this device yet.', true);
    return;
  }
  let content = raw;
  // Split snapshots reference retained archived-week/recording slices; rebuild
  // the complete state before exporting the state-only rolling copy.
  try {
    const parsed = JSON.parse(raw);
    if (isSplitSnapshot(parsed)) {
      const full = await materializeStoredStateRaw(raw);
      content = JSON.stringify(stripDeviceLocalForExport(full), null, 2);
    } else if (hasSplitStorageMarkers(parsed)) {
      throw new Error('The previous split snapshot is invalid.');
    } else {
      content = JSON.stringify(stripDeviceLocalForExport(parsed), null, 2);
    }
  } catch { /* keep the stored bytes exactly as they are */ }
  const result = await saveTextExport({
    filename: `openhybrid-before-import-${todayKey()}.json`,
    content,
    mime: 'application/json',
  });
  const copy = exportResultMessage(result, 'Previous import backup');
  showToast(copy.message, copy.error);
}

/** Restore the single rolling copy written before the last import. */
export async function restoreImportBackup() {
  let raw = null;
  try { raw = localStorage.getItem(STORAGE_KEY + '_backup'); } catch { /* storage unavailable */ }
  if (!raw) { showToast('No previous import backup was found', true); return; }
  const ok = await confirmModal({
    title: 'Restore the previous data?',
    message: 'This replaces the current training data with the copy saved before your last import. GPS routes and progress photos already on this device are kept; this copy is training state only. Export a backup first if you are unsure.',
    confirmLabel: 'Restore previous data',
    cancelLabel: 'Cancel',
    danger: true,
  });
  if (!ok) return;
  let rawToImport = raw;
  try {
    const parsed = JSON.parse(raw);
    if (isSplitSnapshot(parsed)) rawToImport = JSON.stringify(await materializeStoredStateRaw(raw));
    else if (hasSplitStorageMarkers(parsed)) {
      showToast('The previous import backup could not be read safely.', true);
      return;
    }
  } catch {
    showToast('The previous import backup could not be read safely.', true);
    return;
  }
  await _importRawText(rawToImport, { skipConfirm: true });
}

export async function confirmResetAllData() {
  if (isDemoActive()) { demoBlocked('Demo mode is temporary. Use Reset demo from the Demo mode panel instead.'); return; }
  const ok = await confirmModal({
    title: 'Reset all training data?',
    message: 'Every workout, run, route, measurement, setting and progress photo on this device will be cleared. The previous import recovery copy is removed too. Files you already exported are not deleted.',
    confirmLabel: 'Reset everything', danger: true,
  });
  if (!ok) return;
  const typed = await textPromptModal({
    title: 'Type DELETE to confirm',
    message: 'A backup archive restores training, settings and GPS routes. Progress photos need the separate photo ZIP. Both are removed from this device by Reset, so export them first if you have not already.',
    label: 'Confirmation word',
    placeholder: 'DELETE',
    confirmLabel: 'Delete all data',
    maxLength: 12,
  });
  if (String(typed || '').trim().toUpperCase() !== 'DELETE') return;
  // Stop any pending debounce and block pagehide/visibility flushes from writing
  // the old in-memory state back after the keys are removed. The reload below is
  // the only path out of this state.
  setPersistenceSuspended(true);
  // Clear the real state key (+ rolling backups) and the GPS-route IndexedDB.
  // The previous code removed a dead 'hybridAppState' key, so reset was a no-op.
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_KEY + '_backup');
  localStorage.removeItem(STORAGE_KEY + '_active_gps_session');
  localStorage.removeItem(STORAGE_KEY + '_active_conditioning_session');
  // A pre-migration snapshot and quarantined corrupt copy both contain the
  // athlete's old training data; Reset must not leave either behind.
  localStorage.removeItem(STORAGE_KEY + '_pre_migration');
  localStorage.removeItem(STORAGE_KEY + '_corrupt');
  localStorage.removeItem(SAVED_AT_KEY);
  clearOnboardingDraft();
  clearRestTimerPersistence();
  try { await clearRouteDatabase(); } catch { /* best-effort */ }
  try { await clearAppearanceDatabase(); } catch { /* best-effort */ }
  await clearSplitStorageForReset();
  try { await clearBackupStagingStreams(); } catch { /* best-effort */ }
  await clearMirror();
  showToast('Data cleared — reloading…');
  setTimeout(() => location.reload(), 1200);
}

// ==========================================
// HEALTH CONNECT
// ==========================================
function _syncHealthConnectUI() {
  if (!_getState) return;
  const hc = _getState().healthConnect || {};
  const connected = hc.connected === true;
  const indicator = document.getElementById('hcStatusIndicator');
  const statusCard = document.getElementById('hcStatusCard');
  const statusLabel = document.getElementById('hcStatusLabel');
  const lastSync = document.getElementById('hcLastSync');
  const connectBtn = document.getElementById('hcConnectBtn');
  const syncNowBtn = document.getElementById('hcSyncNowBtn');
  const stepGoalInput = document.getElementById('settingsStepGoal');
  if (statusCard) statusCard.setAttribute('data-state', connected ? 'ok' : 'off');
  if (indicator) indicator.className = `cs-dot cs-dot--${connected ? 'ok' : 'off'}`;
  if (statusLabel) statusLabel.textContent = connected ? 'Connected' : 'Not connected';
  if (lastSync) {
    lastSync.textContent = hc.lastSync
      ? `Last sync ${new Date(hc.lastSync).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
      : 'Android Health Connect reads the fields you enable.';
  }
  if (connectBtn) connectBtn.textContent = connected ? 'Disconnect' : 'Connect';
  if (syncNowBtn) {
    syncNowBtn.disabled = !connected;
    syncNowBtn.style.display = '';
  }
  if (stepGoalInput) stepGoalInput.value = formatCount(hc.stepGoal || 10000);
  document.querySelectorAll('[data-hc-field]').forEach((el) => {
    el.disabled = !connected;
    const label = el.closest('.s-switch');
    label?.classList.toggle('is-disabled', !connected);
  });
}

export async function hcToggleConnect() {
  if (!_getState) return;
  const appState = _getState();
  const hc = appState.healthConnect;

  if (hc.connected) {
    hc.connected = false;
    hc.lastSync  = null;
    saveStateToLocalStorage(true);
    _syncHealthConnectUI();
    _refreshSettingsSurface();
    showToast('Health Connect disconnected');
    return;
  }

  // Real native bridge only — no phantom "connected" state on the web/PWA.
  if (!isHealthBridgeAvailable()) {
    showToast('Health Connect is only available in the Android app.', true);
    return;
  }
  const status = getHealthAvailability();
  if (status === 'NOT_INSTALLED') {
    showToast('Install/update Health Connect to continue.', true);
    return;
  }
  if (status !== 'AVAILABLE') {
    showToast('Health Connect is not supported on this device.', true);
    return;
  }

  // Persist the normalized selection (drops any legacy unsupported keys) so the
  // request path asks for EXACTLY the fields the user has enabled.
  hc.syncFields = normalizeSyncFields(hc.syncFields);
  const selected = selectedFieldIds(hc.syncFields);
  if (!selected.length) {
    showToast('Select at least one data type to sync.', true);
    return;
  }
  showToast('Opening Health Connect…');
  try {
    const { dayCount, fieldsWithData } = await connectAndSync(appState, saveStateToLocalStorage, { days: 90, fields: selected });
    _syncHealthConnectUI();
    _refreshSettingsSurface();
    if (dayCount > 0 && fieldsWithData > 0) showToast(`Health Connect synced (${dayCount} days) ✓`);
    else showToast('Connected — no recent data found for the selected types.');
  } catch (err) {
    _syncHealthConnectUI();
    if (err?.message === 'permissions-denied' || err?.message === 'permissions-revoked') { showToast('No Health Connect permissions were granted.', true); return; }
    if (err?.message === 'no-fields-selected') { showToast('Select at least one data type to sync.', true); return; }
    if (err?.message !== 'bridge-timeout') console.warn('Health Connect connect failed:', err);
    showToast('Could not connect to Health Connect.', true);
  }
}

export async function hcSyncNow() {
  if (!_getState) return;
  if (!isHealthBridgeAvailable()) { showToast('Sync requires the Android app.', true); return; }
  const appState = _getState();
  const hc = appState.healthConnect || (appState.healthConnect = {});
  hc.syncFields = normalizeSyncFields(hc.syncFields);
  const selected = selectedFieldIds(hc.syncFields);
  if (!selected.length) { showToast('Select at least one data type to sync.', true); return; }
  showToast('Syncing…');
  try {
    const { dayCount, fieldsWithData } = await syncHealthConnect(appState, saveStateToLocalStorage, { days: 90, fields: selected });
    _syncHealthConnectUI();
    _refreshSettingsSurface();
    if (dayCount > 0 && fieldsWithData > 0) showToast(`Synced ${dayCount} days ✓`);
    else showToast('No new data for the selected types.');
  } catch (err) {
    _syncHealthConnectUI();
    if (err?.message === 'permissions-revoked') { showToast('Health Connect permissions were revoked — reconnect to sync.', true); return; }
    if (err?.message === 'no-fields-selected') { showToast('Select at least one data type to sync.', true); return; }
    if (err?.message !== 'bridge-timeout') console.warn('Health Connect sync failed:', err);
    showToast('Sync failed.', true);
  }
}

export function saveStepGoal() {
  const input = document.getElementById('settingsStepGoal');
  // The field shows "10,000" (a grouped value a person can read); accept the
  // separators and digits only, and keep the stored value a plain number.
  const val = parseInt(String(input?.value || '').replace(/[^\d]/g, ''), 10);
  if (!Number.isFinite(val) || val < 1000 || val > 50000) {
    if (input) input.value = formatCount(_getState()?.healthConnect?.stepGoal || 10000);
    return;
  }
  const appState = _getState();
  appState.healthConnect.stepGoal = val;
  if (input) input.value = formatCount(val);
  saveStateToLocalStorage(true);
  showToast(`Step goal: ${formatCount(val)}`);
}

export function hcToggleSyncField(field, enabled) {
  if (!isSupportedField(field)) return; // never persist an unsupported (fake) toggle
  const appState = _getState();
  const hc = appState.healthConnect || (appState.healthConnect = {});
  hc.syncFields = normalizeSyncFields(hc.syncFields);
  hc.syncFields[field] = !!enabled;
  saveStateToLocalStorage(true);
  // Turning a field off means we stop reading it; reflect that immediately.
  _syncHealthConnectUI();
  _refreshSettingsSurface();
}

/** Delete stored Health Connect readings without touching workouts or Garmin
 * data. The device permission/connection selection is kept. */
export async function hcDeleteData() {
  const ok = await confirmModal({
    title: 'Delete imported Health Connect data?',
    message: 'Stored Health Connect steps, sleep, HRV and resting heart rate readings will be removed from this phone. Garmin data, logged workouts, activities and your Health Connect field choices stay. You can sync again to rebuild recent history.',
    confirmLabel: 'Delete Health Connect data',
    danger: true,
  });
  if (!ok) return;
  const state = _getState?.();
  if (!state) return;
  const hc = state.healthConnect || (state.healthConnect = {});
  hc.hrv = [];
  hc.restingHR = [];
  hc.sleep = [];
  hc.steps = [];
  hc.fieldStatus = {};
  hc.lastSync = null;
  hc.background = null;
  await saveStateToLocalStorage(true);
  _refreshSettingsSurface();
  showToast('Health Connect data deleted');
}

// ==========================================
// GARMIN CONNECT PERSONAL API (personal Android build)
// ==========================================
let _connectedRefreshInFlight = false;

function _garminState(state) {
  if (!state.garmin || typeof state.garmin !== 'object' || Array.isArray(state.garmin)) {
    state.garmin = defaultGarminState();
  }
  return state.garmin;
}

function _garminErrorMessage(error) {
  const code = String(error?.message || error || 'sync-failed').slice(0, 64);
  return describeProviderError(code);
}

/** Reconcile display-only connection state with native Keystore status and
 * read the background Health Connect cache metadata. Never carries a key. */
export async function refreshConnectedServicesStatus() {
  if (_connectedRefreshInFlight) return;
  const state = _getState?.();
  if (!state) return;
  _connectedRefreshInFlight = true;
  let changed = false;
  try {
    const availability = getGarminBridgeAvailability();
    if (availability === 'AVAILABLE') {
      try {
        const status = await getGarminNativeStatus();
        if (status && status.ok === true) {
          const g = _garminState(state);
          const configured = status.configured === true;
          if (g.configured !== configured) {
            g.configured = configured;
            if (!configured) g.connected = false;
            changed = true;
          }
          if (!configured && g.connected) { g.connected = false; changed = true; }
        }
      } catch { /* keep stored display state when native status is unavailable */ }
    }
    if (isHealthBridgeAvailable()) {
      try {
        const bg = await getHealthBackgroundSync();
        if (bg && bg.ok === true) {
          const next = {
            syncedAt: typeof bg.syncedAt === 'string' ? bg.syncedAt.slice(0, 40) : null,
            grantedFields: Array.isArray(bg.grantedFields) ? bg.grantedFields.filter((f) => typeof f === 'string').slice(0, 16) : [],
            fieldCount: Number(bg.fieldCount) || 0,
          };
          const hc = state.healthConnect || (state.healthConnect = {});
          if (JSON.stringify(hc.background || null) !== JSON.stringify(next)) {
            hc.background = next;
            changed = true;
          }
        }
      } catch { /* background cache is optional */ }
    }
  } finally {
    _connectedRefreshInFlight = false;
  }
  if (changed) {
    try { await saveStateToLocalStorage(true); } catch { /* keep in-memory state */ }
    _refreshSettingsSurface();
  }
}

function _garminSyncSummary(result) {
  const parts = [];
  const days = Number(result?.healthDaysTouched) || Number(result?.dailyDays) || 0;
  if (days > 0) parts.push(`${days} health day${days === 1 ? '' : 's'}`);
  const a = result?.activitiesSummary;
  if (a) {
    if (a.imported) parts.push(`${a.imported} activit${a.imported === 1 ? 'y' : 'ies'} added`);
    if (a.enriched) parts.push(`${a.enriched} linked`);
    if (a.linked) parts.push(`${a.linked} already synced`);
    if (a.review) parts.push(`${a.review} need review`);
    if (a.errors) parts.push(`${a.errors} failed`);
    if (a.pending) parts.push(`${a.pending} waiting`);
    if (a.sourceDeleted) parts.push(`${a.sourceDeleted} removed at source`);
  }
  return parts.length ? parts.join(' · ') : 'No new data';
}

export async function garminConnect() {
  const state = _getState?.();
  if (!state) return;
  if (!isGarminBridgeAvailable()) {
    showToast('Garmin Connect requires the personal Android build.', true);
    return;
  }
  const input = document.getElementById('garminApiKeyInput');
  const key = String(input?.value || '').trim();
  if (input) input.value = '';
  if (!key) { showToast('Paste your Garmin Personal API key first.', true); input?.focus?.(); return; }
  showToast('Checking your Garmin key…');
  try {
    await saveGarminApiKey(state, key, saveStateToLocalStorage);
  } catch (err) {
    showToast(_garminErrorMessage(err), true);
    _refreshSettingsSurface();
    return;
  }
  showToast('Key saved securely — syncing Garmin…');
  await configureGarminNativeSync({
    syncHealth: state.garmin?.syncHealth !== false,
    syncActivities: state.garmin?.syncActivities !== false,
  }).catch(() => {});
  try {
    const result = await syncGarmin(state, saveStateToLocalStorage, {
      days: 30, recentDays: 7, activityLimit: 50, maxDownloads: 25, timeoutMs: 300000,
    });
    if (result.ok === false) {
      showToast(_garminErrorMessage(result.reason), true);
    } else {
      showToast(`Garmin connected · ${_garminSyncSummary(result)}`);
    }
  } catch (err) {
    const g = _garminState(state);
    g.lastError = String(err?.message || 'network-error').slice(0, 64);
    try { await saveStateToLocalStorage(true); } catch { /* in-memory */ }
    showToast(_garminErrorMessage(err), true);
  }
  _refreshSettingsSurface();
}

export async function garminSyncNow({ importHistory = false } = {}) {
  const state = _getState?.();
  if (!state) return;
  if (!isGarminBridgeAvailable()) {
    showToast('Garmin Connect requires the personal Android build.', true);
    return;
  }
  if (importHistory) {
    const ok = await confirmModal({
      title: 'Import 12 months from Garmin Connect?',
      message: 'OpenHybrid will request up to a year of daily health summaries and activity summaries from your Garmin account. New activities download their original FIT files; large imports may take a minute and continue on the next sync if more than 25 activities are waiting.',
      confirmLabel: 'Import 12 months',
      cancelLabel: 'Cancel',
    });
    if (!ok) return;
  }
  showToast(importHistory ? 'Importing 12 months from Garmin…' : 'Syncing Garmin…');
  try {
    const result = await syncGarmin(state, saveStateToLocalStorage, {
      days: importHistory ? 365 : 30,
      recentDays: importHistory ? 0 : 7,
      activityLimit: importHistory ? 100 : 50,
      maxActivityPages: importHistory ? 10 : 3,
      maxDownloads: 25,
      timeoutMs: importHistory ? 420000 : 240000,
    });
    if (result.ok === false) showToast(_garminErrorMessage(result.reason), true);
    else showToast(`Garmin synced · ${_garminSyncSummary(result)}${result.activitiesSummary?.pending ? ' · sync again to continue' : ''}`);
  } catch (err) {
    const g = _garminState(state);
    g.lastError = String(err?.message || 'network-error').slice(0, 64);
    try { await saveStateToLocalStorage(true); } catch { /* in-memory */ }
    showToast(_garminErrorMessage(err), true);
  }
  _refreshSettingsSurface();
}

export async function garminDisconnect() {
  const state = _getState?.();
  if (!state) return;
  const ok = await confirmModal({
    title: 'Disconnect Garmin Connect?',
    message: 'The saved Garmin Personal API key and cached token will be removed from this phone. Stored Garmin health readings and imported activities stay until you delete them separately.',
    confirmLabel: 'Disconnect Garmin',
    danger: true,
  });
  if (!ok) return;
  try {
    await clearGarminCredentials(state, saveStateToLocalStorage);
    showToast('Garmin disconnected');
  } catch (err) {
    showToast(_garminErrorMessage(err), true);
  }
  _refreshSettingsSurface();
}

export async function garminDeleteHealthData() {
  const state = _getState?.();
  if (!state) return;
  const ok = await confirmModal({
    title: 'Delete stored Garmin health data?',
    message: 'Stored Garmin daily health summaries and sync diagnostics will be removed from this phone. Imported activities and their recordings stay in History; your Garmin key and connection stay. Sync again to rebuild recent history.',
    confirmLabel: 'Delete Garmin health data',
    danger: true,
  });
  if (!ok) return;
  deleteGarminImportedHealthData(state);
  await saveStateToLocalStorage(true);
  _refreshSettingsSurface();
  showToast('Garmin health data deleted');
}

export function garminToggleSyncScope(scope, enabled) {
  const state = _getState?.();
  if (!state) return;
  const g = _garminState(state);
  if (scope === 'health') g.syncHealth = !!enabled;
  else if (scope === 'activities') g.syncActivities = !!enabled;
  else return;
  void configureGarminNativeSync({
    syncHealth: g.syncHealth !== false, syncActivities: g.syncActivities !== false,
  }).catch(() => {});
  saveStateToLocalStorage(true);
}

export async function garminReviewAction(mode, target) {
  const state = _getState?.();
  if (!state) return;
  const id = target?.getAttribute?.('data-activity-id') || target?.closest?.('[data-activity-id]')?.getAttribute('data-activity-id') || '';
  if (!id) return;
  if (mode === 'restore-ignored') {
    const single = target?.getAttribute?.('data-action') === 'garmin-review-restore' && id;
    let restored = 0;
    if (single) {
      if (setGarminActivityState(state, id, 'restore').ok) restored = 1;
    } else {
      const meta = state.garmin?.activities || {};
      for (const [activityId, entry] of Object.entries(meta)) {
        if (entry?.state === 'ignored') {
          if (setGarminActivityState(state, activityId, 'restore').ok) restored += 1;
        }
      }
    }
    await saveStateToLocalStorage(true);
    _refreshSettingsSurface();
    try { document.dispatchEvent(new CustomEvent('app:garmin-synced', { detail: { reason: 'restore', ok: true } })); } catch (_) { /* best effort */ }
    showToast(restored ? `${restored} ignored activit${restored === 1 ? 'y' : 'ies'} restored for the next sync` : 'No ignored activities to restore');
    return;
  }
  showToast(mode === 'link' ? 'Linking Garmin activity…' : mode === 'separate' ? 'Importing Garmin activity…' : 'Updating Garmin activity…');
  try {
    const result = await resolveGarminReview(state, id, mode, { saveState: saveStateToLocalStorage });
    if (result?.ok === false) showToast(describeProviderError(result.reason), true);
    else if (mode === 'link') showToast('Garmin activity linked');
    else if (mode === 'separate') showToast('Garmin activity imported separately');
    else if (mode === 'retry') { _refreshSettingsSurface(); await garminSyncNow(); return; }
    else if (mode === 'ignore') showToast('Garmin activity ignored');
    else showToast('Garmin activity updated');
    try { document.dispatchEvent(new CustomEvent('app:garmin-synced', { detail: { reason: 'review', ok: true } })); } catch (_) { /* best effort */ }
  } catch (err) {
    showToast(_garminErrorMessage(err), true);
  }
  _refreshSettingsSurface();
}

export function setHealthSourcePriority(source) {
  const value = source === 'health-connect' ? 'health-connect' : 'garmin';
  const state = _getState?.();
  if (!state) return;
  try {
    settingsStore()?.set('healthSourcePriority', value);
  } catch {
    if (!state.settings) state.settings = {};
    state.settings.healthSourcePriority = value;
    saveStateToLocalStorage(true);
  }
  _refreshSettingsSurface();
  showToast(value === 'health-connect' ? 'Health Connect preferred for shared days' : 'Garmin Connect preferred for shared days');
}

export async function downloadConnectedDiagnostics() {
  const state = _getState?.();
  if (!state) return;
  const diagnostics = buildConnectedDiagnostics(state, {
    appVersion: APP_VERSION,
    buildId: APP_BUILD_ID,
    garminBridge: { availability: getGarminBridgeAvailability(), ok: null },
    healthConnectAvailable: isHealthBridgeAvailable(),
    healthConnectAvailability: isHealthBridgeAvailable() ? 'AVAILABLE' : 'NOT_SUPPORTED',
    healthConnectBackground: state.healthConnect?.background || {},
  });
  const exported = sanitizeDiagnosticsExport(diagnostics);
  const result = await saveTextExport({
    filename: `openhybrid-connected-diagnostics-${todayKey()}.json`,
    content: JSON.stringify(exported, null, 2),
    mime: 'application/json',
  });
  const copy = exportResultMessage(result, 'Connected health diagnostics');
  showToast(copy.message, copy.error);
}

// Called from Android native layer via window.onHealthConnectData(payload)
window.onHealthConnectData = function(payload) {
  try {
    const data = typeof payload === 'string' ? JSON.parse(payload) : payload;
    const appState = window._hybridGetState?.();
    if (!appState) return;
    const hc = appState.healthConnect;
    // Legacy native push path — accept only supported contract fields.
    if (data.hrv)       hc.hrv       = data.hrv;
    if (data.restingHR) hc.restingHR = data.restingHR;
    if (data.sleep)     hc.sleep     = data.sleep;
    if (data.steps)     hc.steps     = data.steps;
    hc.connected = true;
    hc.lastSync  = Date.now();
    saveStateToLocalStorage(true);
    _syncHealthConnectUI();
    document.dispatchEvent(new Event('app:storage-loaded'));
  } catch(e) { console.warn('Health Connect data error', e); }
};

// ==========================================
// BOOT: apply saved settings on load
// ==========================================
export function applySettingsOnBoot(appState) {
  const s = appState.settings || {};
  applyWorkoutPresentation(s);
  // Push rest config into the (state-free) timers module, and give it a
  // callback so a live ± adjustment persists back into settings.restOverrides.
  setRestTiers(s.restPeriods);
  setRestTimerEnabled(s.restTimerEnabled);
  setRestAlertConfig({
    sound: s.restAlertSound !== false,
    volume: s.restAlertVolume == null ? 0.4 : s.restAlertVolume,
  });
  applyLiveWorkoutNotificationConfig(appState);
  setRestOverrides(s.restOverrides || {});
  initRestPersistence((overrides) => {
    const st = _getState?.();
    if (!st) return;
    if (!st.settings) st.settings = {};
    st.settings.restOverrides = overrides;
    saveStateToLocalStorage(true);
  });
  _applyTheme(s.theme || 'dark');
  applyPalette(document.documentElement, s.palette);
  applyTextSize(document.documentElement, s.textSize);
  const motionPref = normalizeMotionPreference(s.reducedMotion);
  applyMotionPreference(motionPref);
  if (motionPref === 'system') {
    window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
      if (normalizeMotionPreference(_getState?.()?.settings?.reducedMotion) === 'system') {
        applyMotionPreference('system');
      }
    });
  }

  // Re-apply system theme if OS preference changes at runtime
  if (s.theme === 'system') {
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      if (_getState?.()?.settings?.theme === 'system') {
        document.documentElement.dataset.theme = e.matches ? 'dark' : 'light';
        applyThemeTokens(document.documentElement);
      }
    });
  }

  _refreshAvatar();
  window._hybridGetState = _getState;
}
