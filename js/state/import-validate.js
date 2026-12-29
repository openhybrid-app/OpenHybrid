// @ts-check
// =============================================================================
// IMPORT VALIDATION + SANITIZATION (js/state/import-validate.js)
//
// Pure, DOM-free guards run BEFORE an imported JSON snapshot can replace live
// state (R17). The old import path did a shallow `currentWeek && weeks` check,
// so a malformed-but-shaped file could overwrite real training data, an
// oversized blob could be accepted, and a hostile `settings.avatarDataUrl`
// (which reaches an <img src>/CSS url() sink) rode straight into state.
//
// Contract:
//   - validateImport() deep-checks types/size/schema and NEVER returns ok for a
//     malformed file, so the caller can refuse without touching current state.
//   - sanitizeImportedState() drops an unsafe avatar (the one imported field
//     that reaches an HTML/CSS sink) losslessly — a real avatar is a
//     data:image;base64 URL and survives. It also repairs the routine library:
//     a routine that fails the shape/bounds contract is dropped rather than
//     letting an absurd set count or a non-array lift list into the app.
//   - importCounts() gives accurate numbers for an honest success/preview.
// =============================================================================
import {
  MAX_ROUTINE_FOLDERS, MAX_ROUTINE_LIFTS, MAX_ROUTINE_NOTE, MAX_ROUTINES, MAX_ROUTINE_SETS,
  normalizeRoutineCategory,
} from '../routines/store.js';
import { isGroupId } from '../workout/superset.js';
import { isUnsafeRecordKey, safeExternalHttpUrl } from '../util.js';
import { sanitizeExerciseName } from '../exercises/catalog.js';
import { normalizeSex } from '../profile/sex.js';
import { SET_CALC_VERSION, validCalculationSnapshot, validLoadModelFields } from '../workout/set-conventions.js';
import { sanitizeExerciseProgressionPrefs } from '../workout/exercise-setups.js';
import { isSetupId } from '../workout/setup-id.js';
import { normalizeCustomProfile } from '../exercises/custom-exercises.js';

import { isCanonicalShareStudioPrefs, normalizeShareStudioPrefs } from '../share/studio-prefs.js';
import { normalizeDashboardUi, normalizeProgressRangeSelection, normalizeUi } from '../ui/customize.js';
import { normalizeStrengthGoals } from '../dashboard/persistence-contract.js';
import { normalizeStudio3Prefs } from '../theme/tokens.studio3.js';
import { sanitizeActivityTitles } from '../activities/titles.js';
import { sanitizeActivityRecordings } from '../activities/recordings.js';
import { normalizeActivityType } from '../activities/classification.js';
import { normalizeTrainingMaxes } from '../progression/training-max-store.js';
import { normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan } from '../prescription/model.js';
import { validateSnapshot } from '../prescription/snapshot.js';
import { normalizeImportedMapPrefs } from '../map/map-preferences.js';
import { sanitizeGarminState } from '../health/garmin-model.js';
import { sanitizeManualActivities, normalizeManualActivity } from '../activities/manual-activities.js';
import { sanitizeProgramWeekOverrides } from '../programs/week-overrides.js';

// A whole-file guard: a backup is read into memory as one string, so the limit
// is a memory contract, not a product tier. 60 MB covers a heavy athlete's
// years of logged sets plus GPS route points (routes are the bulk) while still
// refusing a file that would OOM a low-end phone before validation could run.
export const MAX_IMPORT_BYTES = 60 * 1024 * 1024;
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;  // a resized avatar is tens of KB; 3 MB is generous

// A safe raster-image data URL: data:image/<type>;base64,<base64>. Everything
// else — javascript:, data:text/html, an http(s) URL, or an attribute-breakout
// string like `x" onerror="…` — fails this test and is rejected.
const SAFE_IMAGE_DATA_URL = /^data:image\/(png|jpe?g|gif|webp|bmp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** True only for a safe, in-bounds base64 image data URL. */
export function isSafeImageDataUrl(url) {
  return typeof url === 'string'
    && url.length <= MAX_AVATAR_BYTES
    && SAFE_IMAGE_DATA_URL.test(url);
}

/** UTF-8 byte length (TextEncoder exists in Node and browsers). */
function byteLength(str) {
  return (typeof TextEncoder !== 'undefined') ? new TextEncoder().encode(str).length : String(str).length;
}

/**
 * Shallow-sanitized COPY of an imported state: strips an unsafe avatar data URL
 * while leaving everything else intact. Never mutates the input.
 * @param {any} state
 */
export function sanitizeImportedState(state) {
  return sanitizeImportedStateDetailed(state).state;
}

/**
 * The same sanitizer, with a record of everything it had to drop. Per-record
 * failures are what the import result sheet reports and what the downloadable
 * error log lists — a file whose routines were repaired must not be presented as
 * a clean import.
 *
 * @param {any} state
 * @returns {{ state: any, dropped: Array<{ kind: string, id: string, reason: string }> }}
 */
export function sanitizeImportedStateDetailed(state) {
  /** @type {Array<{ kind: string, id: string, reason: string }>} */
  const dropped = [];
  if (!state || typeof state !== 'object') return { state, dropped };
  const out = { ...state };
  // v0.21 additive activity history metadata. Custom titles and recording
  // summaries are bounded/sanitized maps; streams remain IndexedDB-owned.
  out.activityTitles = sanitizeActivityTitles(out.activityTitles, { dropped });
  if (Object.prototype.hasOwnProperty.call(out, 'strengthGoals')) {
    const goals = normalizeStrengthGoals(out.strengthGoals);
    for (const entry of goals.quarantined) {
      dropped.push({ kind: 'strength-goal', id: String(entry.id || ''), reason: `invalid strength goal: ${entry.reason}` });
    }
    out.strengthGoals = goals.goals;
  } else {
    delete out.strengthGoals;
  }
  out.activityRecordings = sanitizeActivityRecordings(out.activityRecordings, { dropped });
  out.manualActivities = sanitizeManualActivities(out.manualActivities, { dropped });
  if (!isRecord(out.plannedActivityLinks)) out.plannedActivityLinks = {};
  else {
    const links = {};
    for (const [key, value] of Object.entries(out.plannedActivityLinks)) {
      if (typeof key !== 'string' || key.length > 160 || !isRecord(value)) continue;
      const kind = value.kind === 'manual' || value.kind === 'recording' ? value.kind : null;
      const id = typeof value.id === 'string' ? value.id.slice(0, 120) : '';
      if (!kind || !id) continue;
      links[key] = { kind, id, ...(typeof value.rowId === 'string' ? { rowId: value.rowId.slice(0, 160) } : {}), ...(typeof value.linkedAt === 'string' ? { linkedAt: value.linkedAt.slice(0, 40) } : {}) };
    }
    out.plannedActivityLinks = links;
  }
  // Garmin Personal API data is portable training/health history; credentials
  // and live connection flags are device-only and never importable. The
  // sanitizer bounds daily summaries and provider activity metadata, drops any
  // credential-looking field and returns connection state unconfigured.
  if (out.garmin != null) out.garmin = sanitizeGarminState(out.garmin, { dropped });
  if (out.activityTypeOverrides != null) {
    const overrides = Object.create(null);
    const source = isRecord(out.activityTypeOverrides) ? out.activityTypeOverrides : {};
    let count = 0;
    for (const [key, value] of Object.entries(source)) {
      if (count >= 2000) break;
      if (!key || key.length > 220 || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      if (typeof value !== 'string') {
        dropped.push({ kind: 'activity type override', id: key, reason: 'invalid activity type override' });
        continue;
      }
      const normalized = normalizeActivityType(value, '');
      if (!normalized || normalized === 'other' && value !== 'other') {
        dropped.push({ kind: 'activity type override', id: key, reason: 'unsupported activity type override' });
        continue;
      }
      overrides[key] = normalized;
      count += 1;
    }
    out.activityTypeOverrides = overrides;
  } else {
    out.activityTypeOverrides = Object.create(null);
  }
  if (out.settings && typeof out.settings === 'object' && !Array.isArray(out.settings)) {
    const s = { ...out.settings };
    // Phase 3 scheduling/substitution preferences: additive, bounded, and
    // sanitized so a hostile import cannot store arbitrary structures.
    if (Object.hasOwn(s, 'schedulePreferences')) {
      const raw = isRecord(s.schedulePreferences) ? s.schedulePreferences : {};
      const days = (value) => (Array.isArray(value) ? value : []).filter((day) => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].includes(day)).slice(0, 7);
      const commitments = (Array.isArray(raw.fixedCommitments) ? raw.fixedCommitments : [])
        .filter((entry) => isRecord(entry) && ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].includes(entry.day) && typeof entry.label === 'string' && entry.label.trim())
        .slice(0, 12)
        .map((entry, index) => ({
          id: typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim().slice(0, 40) : `cm_${entry.day}_${index + 1}`,
          label: entry.label.replace(/[<>]/g, '').trim().slice(0, 60),
          day: entry.day,
        }));
      s.schedulePreferences = {
        scheduleType: ['fixed', 'flexible', 'rotating', 'hybrid'].includes(raw.scheduleType) ? raw.scheduleType : 'fixed',
        preferredDays: days(raw.preferredDays),
        unavailableDays: days(raw.unavailableDays),
        recoveryDays: days(raw.recoveryDays),
        rotatingOffset: Number.isFinite(Number(raw.rotatingOffset)) ? ((Math.round(Number(raw.rotatingOffset)) % 7) + 7) % 7 : 0,
        fixedCommitments: commitments,
      };
    }
    if (Object.hasOwn(s, 'substitutions')) {
      const raw = isRecord(s.substitutions) ? s.substitutions : {};
      const cleanMap = (value, maxKeys, maxItems) => {
        const result = Object.create(null);
        if (!isRecord(value)) return result;
        let keys = 0;
        for (const [key, val] of Object.entries(value)) {
          if (keys >= maxKeys) break;
          const k = String(key || '').trim().slice(0, 80);
          if (!k) continue;
          if (maxItems === 1) {
            if (typeof val !== 'string' || !val.trim()) continue;
            result[k] = val.trim().slice(0, 80);
          } else if (Array.isArray(val)) {
            const list = val.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim().slice(0, 80)).slice(0, maxItems);
            if (list.length) result[k] = list;
          } else if (isRecord(val)) {
            const counts = Object.create(null);
            let n = 0;
            for (const [target, count] of Object.entries(val)) {
              if (n >= maxItems) break;
              const name = String(target || '').trim().slice(0, 80);
              const num = Math.min(999, Math.max(0, Math.floor(Number(count) || 0)));
              if (!name || !num) continue;
              counts[name] = num;
              n += 1;
            }
            if (n) result[k] = counts;
          }
          keys += 1;
        }
        return result;
      };
      s.substitutions = {
        preferred: cleanMap(raw.preferred, 200, 1),
        excluded: cleanMap(raw.excluded, 200, 60),
        history: cleanMap(raw.history, 200, 60),
      };
    }
    // Profile environment metadata is additive and bounded on boot too.
    if (Array.isArray(s.equipmentProfiles)) {
      s.equipmentProfiles = s.equipmentProfiles.map((profile) => {
        if (!isRecord(profile)) return profile;
        const clean = { ...profile };
        if (Object.hasOwn(clean, 'environmentKind')
          && !['home', 'commercial', 'hotel', 'minimal', 'custom'].includes(clean.environmentKind)) {
          clean.environmentKind = 'custom';
        }
        return clean;
      });
    }
    if (Object.hasOwn(s, 'shareStudio')) {
      if (!isCanonicalShareStudioPrefs(s.shareStudio)) dropped.push({ kind: 'preference', id: 'shareStudio', reason: 'invalid or unsupported share design fields repaired' });
      s.shareStudio = normalizeShareStudioPrefs(s.shareStudio);
    }
    if (Object.hasOwn(s, 'studio3')) {
      if (!isRecord(s.studio3)) dropped.push({ kind: 'preference', id: 'studio3', reason: 'invalid Studio 3 appearance preferences repaired' });
      s.studio3 = normalizeStudio3Prefs(isRecord(s.studio3) ? s.studio3 : {});
    }
    if (Object.hasOwn(s, 'map')) {
      const rawMap = isRecord(s.map) ? s.map : {};
      const hadTileConsent = rawMap.tileConsent === true;
      const normalized = normalizeImportedMapPrefs(s.map);
      if (hadTileConsent) {
        dropped.push({ kind: 'preference', id: 'map.tileConsent', reason: 'map tile consent is device-local and was not imported' });
      } else if (JSON.stringify(normalized) !== JSON.stringify(s.map)) {
        dropped.push({ kind: 'preference', id: 'map', reason: 'invalid map preferences repaired' });
      }
      s.map = normalized;
    }
    // WLC-05 workout logging settings are additive with registry defaults;
    // legacy backups may omit them. Invalid imported values are dropped
    // (falling back to the safe default) and reported, never adopted.
    if (Object.hasOwn(s, 'effortTrackingMode') && !['off', 'rir', 'rpe'].includes(s.effortTrackingMode)) {
      delete s.effortTrackingMode;
      dropped.push({ kind: 'preference', id: 'effortTrackingMode', reason: 'invalid effort tracking mode repaired' });
    }
    for (const key of ['rateWarmupEffort', 'completeSetOnEffort']) {
      if (Object.hasOwn(s, key) && typeof s[key] !== 'boolean') {
        delete s[key];
        dropped.push({ kind: 'preference', id: key, reason: 'invalid workout logging toggle repaired' });
      }
    }
    // Settings 3.0 active-workout notification preferences are additive with
    // registry defaults. Invalid imported values are dropped (safe default wins)
    // and reported, never adopted.
    for (const key of ['activeWorkoutNotification', 'activeWorkoutSound']) {
      if (Object.hasOwn(s, key) && typeof s[key] !== 'boolean') {
        delete s[key];
        dropped.push({ kind: 'preference', id: key, reason: 'invalid active workout notification toggle repaired' });
      }
    }
    if (Object.hasOwn(s, 'activeWorkoutLockScreen') && !['full', 'summary', 'hidden'].includes(s.activeWorkoutLockScreen)) {
      delete s.activeWorkoutLockScreen;
      dropped.push({ kind: 'preference', id: 'activeWorkoutLockScreen', reason: 'invalid lock-screen detail repaired' });
    }
    // Training Intelligence 2.0 progression preferences are additive with
    // registry defaults. Unknown imported ids are dropped so a backup can never
    // put a bogus value in front of the settings control or progression engine.
    if (Object.hasOwn(s, 'progressionStrategy')
      && !['double', 'linear', 'rep-first', 'autoregulated'].includes(s.progressionStrategy)) {
      delete s.progressionStrategy;
      dropped.push({ kind: 'preference', id: 'progressionStrategy', reason: 'invalid progression strategy repaired' });
    }
    if (Object.hasOwn(s, 'progressionGoal')
      && !['strength', 'hypertrophy', 'endurance'].includes(s.progressionGoal)) {
      delete s.progressionGoal;
      dropped.push({ kind: 'preference', id: 'progressionGoal', reason: 'invalid progression focus repaired' });
    }
    if (Object.hasOwn(s, 'recoveryAwareProgression') && typeof s.recoveryAwareProgression !== 'boolean') {
      delete s.recoveryAwareProgression;
      dropped.push({ kind: 'preference', id: 'recoveryAwareProgression', reason: 'invalid recovery-aware progression toggle repaired' });
    }
    if (isRecord(s.ui) && isRecord(s.ui.progress) && Object.hasOwn(s.ui.progress, 'storyMetric')) {
      const metric = s.ui.progress.storyMetric;
      if (metric !== 'volume' && metric !== 'sets' && metric !== 'sessions') {
        const progress = { ...s.ui.progress };
        delete progress.storyMetric;
        s.ui = { ...s.ui, progress };
        dropped.push({ kind: 'preference', id: 'storyMetric', reason: 'invalid Progress overview metric repaired' });
      }
    }
    if (isRecord(s.ui) && isRecord(s.ui.progress) && Object.hasOwn(s.ui.progress, 'range')) {
      const normalized = normalizeProgressRangeSelection(s.ui.progress.range);
      const progress = { ...s.ui.progress };
      if (!normalized) {
        delete progress.range;
        dropped.push({ kind: 'preference', id: 'range', reason: 'invalid Progress range repaired' });
      } else if (JSON.stringify(progress.range) !== JSON.stringify(normalized)) {
        progress.range = normalized;
      }
      s.ui = { ...s.ui, progress };
    }
    if (isRecord(s.ui)) {
      // Device-local dashboard presentation preferences are validated against
      // the additive allowlist; malformed entries are dropped and reported.
      if (Object.hasOwn(s.ui, 'dashboard')) {
        const rawDashboard = s.ui.dashboard;
        const dashboard = normalizeDashboardUi(rawDashboard);
        if (dashboard) {
          s.ui = { ...s.ui, dashboard };
          if (rawDashboard != null && JSON.stringify(dashboard) !== JSON.stringify(rawDashboard)) {
            dropped.push({ kind: 'preference', id: 'dashboard', reason: 'invalid or unknown dashboard preferences repaired' });
          }
        } else {
          const { dashboard: _dropped, ...restUi } = s.ui;
          s.ui = restUi;
          if (rawDashboard != null) dropped.push({ kind: 'preference', id: 'dashboard', reason: 'invalid dashboard preferences repaired' });
        }
      }
      // Canonicalise the shared Home/Progress layout on import: the weekly
      // calendar stays pinned first while other saved relative order, hidden
      // choices and valid Progress preferences survive; unknown ids drop.
      const normalized = normalizeUi(s.ui);
      const nextUi = { ...s.ui, home: normalized.home, progress: normalized.progress };
      if (normalized.dashboard) nextUi.dashboard = normalized.dashboard;
      else delete nextUi.dashboard;
      s.ui = nextUi;
    }
    if (s.avatarDataUrl != null && !isSafeImageDataUrl(s.avatarDataUrl)) {
      delete s.avatarDataUrl; // drop hostile/oversized avatar rather than import it
    }
    // exercisePrefs carries a private reference link that reaches an href. A
    // stale/hostile value must not ride in; drop ONLY the link and keep the
    // note and every other preference. The input object is never mutated.
    // A non-object collection is emptied, and a null-prototype copy means a
    // `__proto__` key is stored as data instead of hitting the prototype setter.
    if (s.exercisePrefs != null) {
      const source = isRecord(s.exercisePrefs) ? s.exercisePrefs : {};
      const prefs = Object.create(null);
      for (const [key, value] of Object.entries(source)) {
        if (!isRecord(value)) {
          prefs[key] = value;
          continue;
        }
        const entry = { ...value };
        if (entry.link != null && !safeExternalHttpUrl(entry.link)) delete entry.link;
        if (Object.hasOwn(entry, 'custom')) {
          const normalizedCustom = normalizeCustomProfile(entry.custom);
          if (JSON.stringify(normalizedCustom) !== JSON.stringify(entry.custom)) {
            dropped.push({ kind: 'preference', id: key, reason: 'custom exercise metadata repaired' });
          }
          entry.custom = normalizedCustom;
        }
        if (Object.hasOwn(entry, 'loadModel')) {
          const model = validLoadModelFields(entry.loadModel);
          if (!sameKeys(entry.loadModel, model)) {
            dropped.push({ kind: 'preference', id: key, reason: 'invalid or unsupported exercise loading fields' });
          }
          if (isRecord(entry.loadModel)) entry.loadModel = model;
          else delete entry.loadModel;
        }
        prefs[key] = sanitizeExerciseProgressionPrefs(entry, key, dropped);
      }
      s.exercisePrefs = prefs;
    }
    // Favourites are a bounded id→true map. A hostile/oversized import cannot
    // smuggle arbitrary values or a prototype key into the star state.
    if (s.favouriteExercises != null) {
      const source = isRecord(s.favouriteExercises) ? s.favouriteExercises : {};
      const favourites = Object.create(null);
      let count = 0;
      for (const [key, value] of Object.entries(source)) {
        if (count >= 120) break;
        if (!key || key.length > 120) continue;
        if (value !== true) continue;
        favourites[key] = true;
        count += 1;
      }
      s.favouriteExercises = favourites;
    }
    // Sex is a required profile value. Legacy backups remain importable, but
    // `other` / `prefer_not_to_say` / missing / invalid values become unresolved
    // null here so the mandatory prompt resolves them before the app is usable.
    // A current-schema backup cannot bypass that by stamping a legacy value.
    if ('sex' in s || Object.keys(s).length > 0) s.sex = normalizeSex(s.sex);
    out.settings = s;
  }
  // Progress-photo METADATA only (the bytes live in IndexedDB and are never in
  // a JSON backup). The id IS the date, so a record that disagrees with its own
  // date can neither be viewed nor deleted by the UI — drop it instead of
  // letting a restore create an unusable row. One record per date.
  if (out.progressPhotos != null) {
    /** @type {Map<string, any>} */
    const byDate = new Map();
    for (const photo of Array.isArray(out.progressPhotos) ? out.progressPhotos : []) {
      const date = typeof photo?.date === 'string' ? photo.date : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || photo?.id !== `photo:${date}`) {
        dropped.push({ kind: 'photo', id: String(photo?.id || ''), reason: 'date and id disagree' });
        continue;
      }
      byDate.set(date, {
        id: photo.id,
        date,
        note: typeof photo.note === 'string' ? photo.note.slice(0, 140) : '',
        width: Number(photo.width) || 0,
        height: Number(photo.height) || 0,
        bytes: Number(photo.bytes) || 0,
        updatedAt: Number(photo.updatedAt) || 0,
      });
    }
    out.progressPhotos = [...byDate.values()];
  }
  // Routines are reusable session templates. A malformed record is dropped
  // (repaired array) so it cannot reach the cockpit with an absurd set count or
  // a non-array lift list; a non-array collection is emptied, never trusted.
  if (out.routines != null) {
    const routines = Array.isArray(out.routines) ? out.routines : [];
    out.routines = routines
      .filter((routine, index) => {
        if (isValidRoutine(routine) && index < MAX_ROUTINES) return true;
        dropped.push({
          kind: 'routine',
          id: String(routine?.id || ''),
          reason: index >= MAX_ROUTINES ? 'over the routine limit' : 'invalid routine shape',
        });
        return false;
      })
      .map((routine) => sanitizeRoutineNote(sanitizeRoutineCategory(sanitizeRoutineGroupIds(routine))));
  }
  if (out.libraryFolders != null) {
    const folders = Array.isArray(out.libraryFolders) ? out.libraryFolders : [];
    out.libraryFolders = folders
      .filter((folder, index) => {
        if (isValidRoutineFolder(folder) && index < MAX_ROUTINE_FOLDERS) return true;
        dropped.push({
          kind: 'folder',
          id: String(folder?.id || ''),
          reason: index >= MAX_ROUTINE_FOLDERS ? 'over the folder limit' : 'invalid folder shape',
        });
        return false;
      });
  }
  // A week schedule only maps a calendar week (Monday) → program day → date.
  // Anything else is dropped rather than trusted by the Home rail.
  if (out.weekSchedule != null) {
    const DAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
    const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
    const clean = {};
    const source = isRecord(out.weekSchedule) ? out.weekSchedule : {};
    for (const [week, moves] of Object.entries(source)) {
      if (!isDate(week) || !isRecord(moves)) continue;
      const days = {};
      for (const [day, date] of Object.entries(moves)) {
        if (DAYS.has(day) && isDate(date)) days[day] = date;
      }
      if (Object.keys(days).length) clean[week] = days;
    }
    out.weekSchedule = clean;
  }
  // Plans 3.0 additive schedule/versioning maps: bounded keys, strings and
  // allowed statuses only. Invalid records are dropped, never trusted.
  const DAY_SET = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  const isDateKey = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (out.weekScheduleMeta != null) {
    const clean = {};
    const source = isRecord(out.weekScheduleMeta) ? out.weekScheduleMeta : {};
    for (const [week, days] of Object.entries(source)) {
      if (!isDateKey(week) || !isRecord(days)) continue;
      const kept = {};
      for (const [day, meta] of Object.entries(days)) {
        if (!DAY_SET.has(day) || !isRecord(meta)) continue;
        const status = ['moved', 'postponed', 'skipped'].includes(meta.status) ? meta.status : 'moved';
        const item = { status };
        if (typeof meta.activationId === 'string') item.activationId = meta.activationId.slice(0, 100);
        if (typeof meta.programId === 'string') item.programId = meta.programId.slice(0, 100);
        if (isDateKey(meta.originalDate)) item.originalDate = meta.originalDate;
        if (isDateKey(meta.fromDate)) item.fromDate = meta.fromDate;
        if (typeof meta.movedAt === 'string' && meta.movedAt.length <= 40) item.movedAt = meta.movedAt;
        kept[day] = item;
      }
      if (Object.keys(kept).length) clean[week] = kept;
    }
    out.weekScheduleMeta = clean;
  }
  if (out.weekScheduleExtras != null) {
    const clean = {};
    const source = isRecord(out.weekScheduleExtras) ? out.weekScheduleExtras : {};
    let budget = 200;
    for (const [week, list] of Object.entries(source)) {
      if (!isDateKey(week) || !Array.isArray(list)) continue;
      /** @type {any[]} */
      const kept = [];
      for (const extra of list) {
        if (!isRecord(extra) || budget <= 0) continue;
        if (typeof extra.id !== 'string' || !extra.id || extra.id.length > 80) continue;
        if (!DAY_SET.has(extra.sourceDay) || !isDateKey(extra.date)) continue;
        if (typeof extra.createdAt !== 'string') continue;
        /** @type {any} */
        const item = {
          id: extra.id,
          sourceDay: extra.sourceDay,
          sourceWeekStart: isDateKey(extra.sourceWeekStart) ? extra.sourceWeekStart : week,
          date: extra.date,
          title: typeof extra.title === 'string' ? extra.title.slice(0, 90) : 'Workout',
          ...(typeof extra.activationId === 'string' ? { activationId: extra.activationId.slice(0, 100) } : {}),
          ...(typeof extra.programId === 'string' ? { programId: extra.programId.slice(0, 100) } : {}),
          createdAt: extra.createdAt.slice(0, 40),
        };
        if (Number.isInteger(Number(extra.sourceWeekNumber)) && Number(extra.sourceWeekNumber) >= 1) item.sourceWeekNumber = Number(extra.sourceWeekNumber);
        if (typeof extra.sessionId === 'string' && extra.sessionId.length <= 120) item.sessionId = extra.sessionId;
        if (typeof extra.sessionKey === 'string' && extra.sessionKey.length <= 160) item.sessionKey = extra.sessionKey;
        if (typeof extra.startedAt === 'string') item.startedAt = extra.startedAt.slice(0, 40);
        if (isRecord(extra.snapshot) && isRecord(extra.snapshot.day)) {
          const day = extra.snapshot.day;
          const snapDay = {
            title: typeof day.title === 'string' ? day.title.slice(0, 120) : 'Workout',
            badge: typeof day.badge === 'string' ? day.badge.slice(0, 40) : 'Training',
            color: typeof day.color === 'string' ? day.color.slice(0, 80) : 'var(--text-muted)',
            desc: typeof day.desc === 'string' ? day.desc.slice(0, 500) : '',
            runs: typeof day.runs === 'string' ? day.runs.slice(0, 240) : 'Rest',
            lifts: Array.isArray(day.lifts) ? day.lifts.filter((n) => typeof n === 'string' && n.trim()).slice(0, 80) : [],
          };
          const targets = {};
          if (isRecord(extra.snapshot.targets)) {
            for (const [name, target] of Object.entries(extra.snapshot.targets).slice(0, 100)) {
              if (!snapDay.lifts.includes(name) || !isRecord(target)) continue;
              const sets = Math.round(Number(target.sets));
              if (!Number.isInteger(sets) || sets < 1 || sets > 20) continue;
              targets[name] = {
                sets,
                reps: String(target.reps == null ? '' : target.reps).slice(0, 24),
                ...(typeof target.mode === 'string' && ['time', 'distance'].includes(target.mode) ? { mode: target.mode } : {}),
                ...(Number.isFinite(Number(target.sec)) && Number(target.sec) > 0 ? { sec: Math.min(86400, Number(target.sec)) } : {}),
                ...(Number.isFinite(Number(target.dist)) && Number(target.dist) > 0 ? { dist: Math.min(100000, Number(target.dist)) } : {}),
                ...(typeof target.loadMode === 'string' && ['weighted', 'bodyweight', 'assisted', 'banded'].includes(target.loadMode) ? { loadMode: target.loadMode } : {}),
                ...(Number.isFinite(Number(target.restSec)) && Number(target.restSec) > 0 ? { restSec: Math.min(900, Number(target.restSec)) } : {}),
              };
            }
          }
          item.snapshot = { day: snapDay, targets };
        }
        kept.push(item);
        budget -= 1;
      }
      if (kept.length) clean[week] = kept;
    }
    out.weekScheduleExtras = clean;
  }
  if (out.planRevisions != null) {
    const clean = {};
    const source = isRecord(out.planRevisions) ? out.planRevisions : {};
    let budget = 200;
    for (const [programId, list] of Object.entries(source)) {
      if (!Array.isArray(list) || !programId || programId.length > 140) continue;
      const kept = [];
      for (const revision of list.slice(-20)) {
        if (!isRecord(revision) || budget <= 0) continue;
        if (typeof revision.id !== 'string' || !revision.id || typeof revision.capturedAt !== 'string') continue;
        if (!isRecord(revision.snapshot) || !isRecord(revision.snapshot.days)) continue;
        kept.push({
          id: revision.id.slice(0, 80),
          capturedAt: revision.capturedAt.slice(0, 40),
          reason: typeof revision.reason === 'string' ? revision.reason.slice(0, 80) : 'Edit',
          name: typeof revision.name === 'string' ? revision.name.slice(0, 120) : '',
          totalWeeks: Number.isFinite(Number(revision.totalWeeks)) ? Math.max(1, Math.min(104, Math.round(Number(revision.totalWeeks)))) : 1,
          activationId: typeof revision.activationId === 'string' ? revision.activationId.slice(0, 100) : null,
          weekNumber: Number.isFinite(Number(revision.weekNumber)) ? Math.max(1, Math.round(Number(revision.weekNumber))) : null,
          snapshot: JSON.parse(JSON.stringify(revision.snapshot)),
        });
        budget -= 1;
      }
      if (kept.length) clean[programId] = kept;
    }
    out.planRevisions = clean;
  }
  return { state: out, dropped };
}

/** Accurate, cheap counts for the import success line / preview. */
export function importCounts(state) {
  const weeks = (state && state.weeks && typeof state.weeks === 'object' && !Array.isArray(state.weeks)) ? state.weeks : {};
  let runs = 0, loggedDays = 0;
  for (const wk of Object.values(weeks)) {
    if (!wk || typeof wk !== 'object') continue;
    const week = /** @type {any} */ (wk);
    const dayKeys = new Set([
      ...Object.keys(week.lifts || {}), ...Object.keys(week.runs || {}),
      ...Object.keys(week.runSessions || {}), ...Object.keys(week.notes || {}),
      ...Object.keys(week.gymRpe || {}), ...Object.keys(week.gymStats || {}),
    ]);
    for (const day of dayKeys) {
      const sessions = Array.isArray(week.runSessions?.[day])
        ? week.runSessions[day].filter(hasImportedRunData)
        : [];
      const legacyRun = sessions.length === 0 && hasImportedRunData(week.runs?.[day]) ? 1 : 0;
      runs += sessions.length + legacyRun;
      const strength = Object.values(week.lifts?.[day] || {}).some((sets) =>
        Array.isArray(sets) && sets.some((set) => isRecord(set) && (
          set.c === true || set.c === 'true' || set.c === 'on' || set.c === 1 ||
          String(set.w ?? '').trim() || String(set.r ?? '').trim()
        ))
      );
      const metadata = !!String(week.notes?.[day] || '').trim()
        || !!String(week.gymRpe?.[day] || '').trim()
        || Object.values(week.gymStats?.[day] || {}).some((value) =>
          Array.isArray(value) ? value.length > 0 : value != null && String(value).trim() !== ''
        );
      if (strength || sessions.length > 0 || legacyRun || metadata) loggedDays++;
    }
  }
  return {
    weeks: Object.keys(weeks).length,
    programs: Array.isArray(state && state.customPrograms) ? state.customPrograms.length : 0,
    routines: Array.isArray(state && state.routines) ? state.routines.length : 0,
    folders: Array.isArray(state && state.libraryFolders) ? state.libraryFolders.length : 0,
    bodyWeights: Array.isArray(state && state.bodyWeightLog) ? state.bodyWeightLog.length : 0,
    runs,
    loggedDays,
  };
}

function hasImportedRunData(run) {
  if (!isRecord(run)) return false;
  return ['dist', 'time', 'rpe', 'pace', 'avgHR', 'maxHR', 'elev', 'cals', 'notes', 'splits']
    .some((key) => Array.isArray(run[key]) ? run[key].length > 0 : run[key] != null && String(run[key]).trim() !== '');
}

function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isValidWeek(week) {
  if (!isRecord(week)) return false;
  const objectMaps = ['lifts', 'runs', 'runSessions', 'notes', 'gymRpe', 'bodyWeight', 'gymStats', 'liftMeta', 'liftOrder', 'dates'];
  for (const key of objectMaps) {
    if (week[key] != null && !isRecord(week[key])) return false;
  }
  for (const dayLifts of Object.values(week.lifts || {})) {
    if (!isRecord(dayLifts)) return false;
    for (const sets of Object.values(dayLifts)) {
      if (!Array.isArray(sets) || sets.some(set => !isRecord(set))) return false;
    }
  }
  for (const sessions of Object.values(week.runSessions || {})) {
    if (!Array.isArray(sessions) || sessions.some(session => !isRecord(session))) return false;
  }
  return true;
}

function isValidCustomProgram(program) {
  if (!isRecord(program) || typeof program.id !== 'string' || typeof program.name !== 'string') return false;
  if (!isRecord(program.days)) return false;
  if (program.totalWeeks != null && (!Number.isFinite(Number(program.totalWeeks)) || Number(program.totalWeeks) < 1)) return false;
  for (const day of Object.values(program.days)) {
    if (!isRecord(day)) return false;
    if (day.lifts != null && (!Array.isArray(day.lifts) || day.lifts.some(lift => typeof lift !== 'string'))) return false;
    for (const field of ['title', 'badge', 'color', 'desc', 'runs']) {
      if (day[field] != null && typeof day[field] !== 'string') return false;
    }
  }
  return true;
}

const ROUTINE_MODES = ['reps', 'time', 'distance'];
const ROUTINE_BASES = ['total', 'each', 'per-side'];
const LOAD_MODES = ['weighted', 'bodyweight', 'assisted', 'banded'];
const BAND_SIZES = ['L', 'M', 'H'];

/** A prescription must be a bounded, finite set of fields the cockpit can read. */
function isValidRoutinePrescription(prescription) {
  if (!isRecord(prescription)) return false;
  const sets = Number(prescription.sets);
  if (!Number.isInteger(sets) || sets < 1 || sets > MAX_ROUTINE_SETS) return false;
  for (const field of ['reps', 'weight', 'sec', 'dist', 'restSec']) {
    if (prescription[field] != null && prescription[field] !== ''
      && !Number.isFinite(Number(prescription[field]))) return false;
  }
  if (prescription.assistKg != null && prescription.assistKg !== ''
    && !(Number.isFinite(Number(prescription.assistKg))
      && Number(prescription.assistKg) >= 0 && Number(prescription.assistKg) <= 10000)) return false;
  for (const field of ['targetRirMin', 'targetRirMax']) {
    if (prescription[field] != null && prescription[field] !== ''
      && !(Number.isFinite(Number(prescription[field]))
        && Number(prescription[field]) >= 0 && Number(prescription[field]) <= 4)) return false;
  }
  for (const field of ['targetRpeMin', 'targetRpeMax']) {
    if (prescription[field] != null && prescription[field] !== ''
      && !(Number.isFinite(Number(prescription[field]))
        && Number(prescription[field]) >= 6 && Number(prescription[field]) <= 10)) return false;
  }
  if (prescription.targetRirMin != null && prescription.targetRirMax != null
    && prescription.targetRirMin !== '' && prescription.targetRirMax !== ''
    && Number(prescription.targetRirMin) > Number(prescription.targetRirMax)) return false;
  if (prescription.targetRpeMin != null && prescription.targetRpeMax != null
    && prescription.targetRpeMin !== '' && prescription.targetRpeMax !== ''
    && Number(prescription.targetRpeMin) > Number(prescription.targetRpeMax)) return false;
  if (prescription.mode != null && !ROUTINE_MODES.includes(prescription.mode)) return false;
  if (prescription.basis != null && !ROUTINE_BASES.includes(prescription.basis)) return false;
  if (prescription.loadMode != null && !LOAD_MODES.includes(prescription.loadMode)) return false;
  if (prescription.band != null && !BAND_SIZES.includes(prescription.band)) return false;
  if (prescription.bw != null && prescription.bw !== true) return false;
  // `groupId` is optional and sanitized separately: one malformed circuit tag
  // must not throw away an otherwise valid routine.
  return true;
}

/**
 * Drop malformed circuit tags from a routine WITHOUT mutating the imported
 * object or rejecting the routine. `isValidRoutine` deliberately ignores the
 * field, so this is the one place the A…Z / AA…ZZ contract is enforced.
 * @param {any} routine
 * @returns {any}
 */
function sanitizeRoutineGroupIds(routine) {
  if (!isRecord(routine?.prescriptions)) return routine;
  const next = JSON.parse(JSON.stringify(routine));
  for (const byLift of Object.values(next.prescriptions)) {
    if (!isRecord(byLift)) continue;
    for (const prescription of Object.values(byLift)) {
      if (isRecord(prescription) && prescription.groupId != null && !isGroupId(prescription.groupId)) {
        delete prescription.groupId;
      }
    }
  }
  return next;
}

/**
 * Repair a routine category WITHOUT dropping the routine. An unknown/obsolete
 * category is removed; the routine stays unfiled rather than disappearing from
 * a filter it can never match.
 * @param {any} routine
 * @returns {any}
 */
function sanitizeRoutineCategory(routine) {
  if (!isRecord(routine) || routine.category == null) return routine;
  const category = normalizeRoutineCategory(routine.category);
  if (category) return routine.category === category ? routine : { ...routine, category };
  const next = { ...routine };
  delete next.category;
  return next;
}

/**
 * Repair a routine note WITHOUT dropping the routine. An overlong note is
 * truncated to the store's cap; a non-string note is removed (there is no
 * honest text to recover from `42` or `{}`). The input is never mutated.
 * @param {any} routine
 * @returns {any}
 */
function sanitizeRoutineNote(routine) {
  if (!isRecord(routine) || routine.note == null) return routine;
  const next = { ...routine };
  if (typeof routine.note === 'string') {
    const note = routine.note.trim().slice(0, MAX_ROUTINE_NOTE);
    if (note) next.note = note;
    else delete next.note;
  } else {
    delete next.note;
  }
  return next;
}

/**
 * A reusable session template must be readable by History, the builder and the
 * cockpit: string id/name, a bounded day record whose lifts are string arrays,
 * and bounded prescriptions. It is NOT a program and is never validated as one.
 * @param {any} routine
 */
export function isValidRoutine(routine) {
  if (!isRecord(routine)) return false;
  if (typeof routine.id !== 'string' || !routine.id.trim()) return false;
  if (typeof routine.name !== 'string' || !routine.name.trim()) return false;
  if (routine.kind != null && routine.kind !== 'routine') return false;
  if (routine.folderId != null && typeof routine.folderId !== 'string') return false;
  if (routine.sortOrder != null && !Number.isFinite(Number(routine.sortOrder))) return false;
  // `note` is optional free text. It is deliberately NOT validated here: a
  // malformed note must never drop an otherwise valid routine. sanitizeImportedState
  // repairs it (truncate to MAX_ROUTINE_NOTE / remove a non-string) afterwards.
  if (!isRecord(routine.days)) return false;
  const days = Object.keys(routine.days);
  if (!days.length || days.length > 7) return false;
  if (!isRecord(routine.prescriptions)) return false;
  let liftCount = 0;
  for (const day of days) {
    const entry = routine.days[day];
    if (!isRecord(entry)) return false;
    if (!Array.isArray(entry.lifts)) return false;
    if (entry.lifts.length > MAX_ROUTINE_LIFTS) return false;
    if (entry.lifts.some((lift) => typeof lift !== 'string' || !lift.trim())) return false;
    for (const field of ['title', 'badge', 'color', 'desc', 'runs']) {
      if (entry[field] != null && typeof entry[field] !== 'string') return false;
    }
    // Every listed lift needs its own prescription. A routine with a lift but no
    // sets/reps is a "0 exercises" record the Start action cannot open, and one
    // missing prescription would seed an empty card — refuse the routine whole.
    if (entry.lifts.length) {
      const dayPrescriptions = routine.prescriptions[day];
      if (!isRecord(dayPrescriptions)) return false;
      for (const lift of entry.lifts) {
        if (!isValidRoutinePrescription(dayPrescriptions[lift])) return false;
      }
      liftCount += entry.lifts.length;
    }
  }
  if (!liftCount) return false;
  for (const byLift of Object.values(routine.prescriptions)) {
    if (!isRecord(byLift)) return false;
    for (const [lift, prescription] of Object.entries(byLift)) {
      if (!lift.trim() || !isValidRoutinePrescription(prescription)) return false;
    }
  }
  return true;
}

/** A routine folder is metadata only: a string id/name and an optional order. */
export function isValidRoutineFolder(folder) {
  if (!isRecord(folder)) return false;
  if (typeof folder.id !== 'string' || !folder.id.trim()) return false;
  if (typeof folder.name !== 'string' || !folder.name.trim()) return false;
  if (folder.sortOrder != null && !Number.isFinite(Number(folder.sortOrder))) return false;
  for (const field of ['createdAt', 'updatedAt']) {
    if (folder[field] != null && typeof folder[field] !== 'string') return false;
  }
  return true;
}

/** Day-keyed maps whose value must be an object, never a scalar or a list. */
const WEEK_DAY_MAPS = ['runs', 'notes', 'gymRpe', 'bodyWeight', 'gymStats', 'liftMeta', 'liftOrder', 'dates'];

function sameKeys(original, clean) {
  return isRecord(original) && Object.keys(original).length === Object.keys(clean).length;
}

function cleanSide(side) {
  if (!isRecord(side)) return null;
  const result = {};
  for (const key of ['w', 'r', 'sec', 'dist']) {
    const value = side[key];
    if (value === '') result[key] = value;
    else if ((typeof value === 'number' || (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)))
      && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1000000
      && (key !== 'r' || Number.isSafeInteger(Number(value)))) result[key] = value;
  }
  if ([true, false, 'true', 'on', 1].includes(side.c)) result.c = side.c;
  if (side.rir === null || (typeof side.rir === 'number' && side.rir >= 0 && side.rir <= 10)) result.rir = side.rir;
  if (side.rpe === null || (typeof side.rpe === 'number' && side.rpe >= 0 && side.rpe <= 10)) result.rpe = side.rpe;
  if (typeof side.failure === 'boolean') result.failure = side.failure;
  if (typeof side.note === 'string' && side.note.length <= 140) result.note = side.note;
  return result;
}

function repairSetConventions(set, id, dropped) {
  const hasAssist = Object.hasOwn(set, 'assistKg');
  const hasCompletedAt = Object.hasOwn(set, 'completedAt');
  if (!hasAssist && !hasCompletedAt && !['setupId', 'loadModel', 'calcVersion', 'calc', 'sides', 'tempo'].some((key) => Object.hasOwn(set, key))) return set;
  const next = { ...set };
  const report = (reason) => dropped.push({ kind: 'set', id, reason });
  if (hasCompletedAt) {
    const ts = Number(set.completedAt);
    if (set.c === true && Number.isFinite(ts) && ts > 0 && ts <= 1e15) next.completedAt = ts;
    else {
      delete next.completedAt;
      report('invalid completed-set timestamp');
    }
  }
  if (Object.hasOwn(set, 'setupId')) {
    if (isSetupId(set.setupId)) {
      const clean = String(set.setupId).trim();
      if (clean !== set.setupId) next.setupId = clean;
    } else {
      delete next.setupId;
      report('invalid setup identity');
    }
  }
  if (hasAssist) {
    const assistance = set.assistKg;
    const valid = assistance === ''
      || ((typeof assistance === 'number' || (typeof assistance === 'string' && /^\d+(?:\.\d+)?$/.test(assistance.trim())))
        && Number.isFinite(Number(assistance)) && Number(assistance) >= 0 && Number(assistance) <= 10000);
    if (!valid) {
      delete next.assistKg;
      report('invalid assistance load');
    }
  }
  if (Object.hasOwn(set, 'loadModel')) {
    const model = validLoadModelFields(set.loadModel);
    if (!sameKeys(set.loadModel, model)) report('invalid or unsupported set loading fields');
    if (isRecord(set.loadModel)) next.loadModel = model;
    else delete next.loadModel;
  }
  if (Object.hasOwn(set, 'calcVersion') || Object.hasOwn(set, 'calc')) {
    if (set.calcVersion === SET_CALC_VERSION && validCalculationSnapshot(set.calc)) {
      next.calc = { ...validLoadModelFields(set.calc), version: SET_CALC_VERSION, loadMode: set.calc.loadMode };
      if (!sameKeys(set.calc, next.calc)) report('invalid or unsupported calculation snapshot fields');
    } else {
      delete next.calcVersion;
      delete next.calc;
      report('invalid or unsupported calculation snapshot');
    }
  }
  if (Object.hasOwn(set, 'sides')) {
    const sides = {};
    for (const side of ['left', 'right']) {
      const original = set.sides?.[side];
      if (original === undefined) continue;
      const clean = cleanSide(original);
      if (clean && Object.keys(clean).length) sides[side] = clean;
      if (!clean || !sameKeys(original, clean)) report(`invalid ${side} side fields`);
    }
    if (!sameKeys(set.sides, sides)) report('invalid or unsupported side rows');
    if (Object.keys(sides).length) next.sides = sides;
    else delete next.sides;
  }
  if (Object.hasOwn(set, 'tempo') && (typeof set.tempo !== 'string' || !/^\d-\d-\d$/.test(set.tempo))) {
    delete next.tempo;
    report('invalid tempo');
  }
  return next;
}

/**
 * Repair ONE week record in place on a copy. Anything unreadable is dropped and
 * reported rather than taking the whole file down with it: an athlete's only
 * backup must not be refused because one old lift row was written differently.
 * @param {string} key
 * @param {any} week
 * @param {Array<{kind:string,id:string,reason:string}>} dropped
 */
function repairWeek(key, week, dropped) {
  const next = { ...week };
  for (const key of ['recordingId', 'attachedRecordingId']) {
    if (week[key] != null) {
      if (typeof week[key] !== 'string' || !/^fit_[0-9a-f]{8,32}$/.test(week[key])) {
        delete next[key];
        dropped.push({ kind: 'week', id: `${key}.${key}`, reason: `invalid ${key}` });
      }
    }
  }
  if (typeof week.activityType === 'string') {
    const normalized = normalizeActivityType(week.activityType, 'other');
    if (normalized !== week.activityType) next.activityType = normalized;
  }
  if (week.activityClass != null && !['strength', 'run', 'activity'].includes(week.activityClass)) {
    delete next.activityClass;
  }

  if (week.lifts != null && !isRecord(week.lifts)) {
    dropped.push({ kind: 'week', id: `${key}.lifts`, reason: 'lifts is not a day map' });
    next.lifts = {};
  } else if (isRecord(week.lifts)) {
    const lifts = {};
    for (const [day, dayLifts] of Object.entries(week.lifts)) {
      if (!isRecord(dayLifts)) {
        dropped.push({ kind: 'week', id: `${key}.lifts.${day}`, reason: 'day is not a lift map' });
        continue;
      }
      const clean = {};
      for (const [lift, sets] of Object.entries(dayLifts)) {
        if (!Array.isArray(sets)) {
          dropped.push({ kind: 'set', id: `${key}.${day}.${lift}`, reason: 'sets is not a list' });
          continue;
        }
        const rows = sets.flatMap((set, index) => {
          const id = `${key}.${day}.${lift}[${index}]`;
          if (isRecord(set)) return [repairSetConventions(set, id, dropped)];
          dropped.push({ kind: 'set', id, reason: 'set is not an object' });
          return [];
        });
        clean[lift] = rows;
      }
      lifts[day] = clean;
    }
    next.lifts = lifts;
  }

  if (week.runSessions != null && !isRecord(week.runSessions)) {
    dropped.push({ kind: 'week', id: `${key}.runSessions`, reason: 'runSessions is not a day map' });
    next.runSessions = {};
  } else if (isRecord(week.runSessions)) {
    const sessions = {};
    for (const [day, list] of Object.entries(week.runSessions)) {
      if (!Array.isArray(list)) {
        dropped.push({ kind: 'run', id: `${key}.${day}`, reason: 'sessions is not a list' });
        continue;
      }
      sessions[day] = list.filter((session, index) => {
        if (isRecord(session)) return true;
        dropped.push({ kind: 'run', id: `${key}.${day}[${index}]`, reason: 'run is not an object' });
        return false;
      });
    }
    next.runSessions = sessions;
  }

  for (const field of WEEK_DAY_MAPS) {
    if (week[field] == null || isRecord(week[field])) continue;
    dropped.push({ kind: 'week', id: `${key}.${field}`, reason: `${field} is not a map` });
    next[field] = {};
  }
  return next;
}

function sanitizeImportedProgramPlans(programs, dropped) {
  if (!Array.isArray(programs)) return programs;
  let counter = 0;
  const idFactory = (prefix) => `${prefix}_imp_${(counter += 1).toString(36)}`;
  for (const program of programs) {
    if (!isRecord(program) || !Object.hasOwn(program, 'prescriptionPlan')) continue;
    if (!isRecord(program.prescriptionPlan) || program.prescriptionPlan.version !== 2) {
      delete program.prescriptionPlan;
      dropped.push({ kind: 'program', id: String(program.id || ''), reason: 'invalid structured prescription plan dropped; legacy fields remain' });
      continue;
    }
    const check = validateProgramPrescriptionPlan(program.prescriptionPlan);
    if (!check.ok) {
      delete program.prescriptionPlan;
      dropped.push({ kind: 'program', id: String(program.id || ''), reason: 'invalid structured prescription plan dropped; legacy fields remain' });
      continue;
    }
    const normalized = normalizeProgramPrescriptionPlan(program.prescriptionPlan, { idFactory });
    if (!normalized.ok) {
      delete program.prescriptionPlan;
      dropped.push({ kind: 'program', id: String(program.id || ''), reason: 'invalid structured prescription plan dropped; legacy fields remain' });
    } else {
      program.prescriptionPlan = normalized.plan;
    }
  }
  return programs;
}


function cleanImportedOverrideTarget(raw) {
  if (!isRecord(raw)) return null;
  const clean = {};
  for (const key of ['weightKg', 'reps', 'durationSec', 'distanceM', 'sets', 'assistKg', 'band']) {
    if (!Object.prototype.hasOwnProperty.call(raw, key) || raw[key] == null || raw[key] === '') continue;
    if (key === 'band') {
      if (['L', 'M', 'H'].includes(String(raw[key]))) clean.band = String(raw[key]);
      continue;
    }
    const n = Number(raw[key]);
    if (!Number.isFinite(n)) continue;
    if (key === 'weightKg' && !(n > 0 && n <= 1500)) continue;
    if (key === 'assistKg' && !(n >= 0 && n <= 1100)) continue;
    if (key === 'reps' && (!Number.isInteger(n) || n < 1 || n > 100)) continue;
    if (key === 'durationSec' && (!Number.isInteger(n) || n < 1 || n > 86400)) continue;
    if (key === 'distanceM' && !(n > 0 && n <= 100000)) continue;
    if (key === 'sets' && (!Number.isInteger(n) || n < 1 || n > 20)) continue;
    clean[key] = Math.round(n * 100) / 100;
  }
  return Object.keys(clean).length ? clean : null;
}

function cleanImportedOverride(entry, sessionId) {
  if (!isRecord(entry) || entry.sessionOccurrenceId !== sessionId || entry.scope !== 'session') return null;
  const overrideId = typeof entry.overrideId === 'string' && /^ovr_[A-Za-z0-9_-]{1,72}$/.test(entry.overrideId)
    ? entry.overrideId : null;
  if (!overrideId) return null;
  const target = cleanImportedOverrideTarget(entry.target);
  if (!target) return null;
  const originalAction = isRecord(entry.original) ? entry.original.action : null;
  const original = isRecord(entry.original) ? {
    ...(typeof originalAction === 'string' ? { action: originalAction.slice(0, 40) } : {}),
    ...(typeof entry.original.targetSummary === 'string' ? { targetSummary: entry.original.targetSummary.slice(0, 120) } : {}),
    ...(typeof entry.original.policySource === 'string' ? { policySource: entry.original.policySource.slice(0, 60) } : {}),
    ...(typeof entry.original.recommendationId === 'string' ? { recommendationId: entry.original.recommendationId.slice(0, 80) } : {}),
  } : null;
  return {
    overrideId,
    sessionOccurrenceId: sessionId,
    recommendationId: typeof entry.recommendationId === 'string' ? entry.recommendationId.slice(0, 80) : null,
    scope: 'session',
    blockId: typeof entry.blockId === 'string' && /^pxb_[A-Za-z0-9_-]{1,72}$/.test(entry.blockId) ? entry.blockId : null,
    setId: typeof entry.setId === 'string' && /^pxs_[A-Za-z0-9_-]{1,72}$/.test(entry.setId) ? entry.setId : null,
    target,
    ...(typeof entry.reason === 'string' && entry.reason.trim() ? { reason: entry.reason.trim().slice(0, 240) } : {}),
    original: original && Object.keys(original).length ? original : null,
    equipmentVerified: entry.equipmentVerified === true,
    createdAt: typeof entry.createdAt === 'string' && entry.createdAt.length <= 40 ? entry.createdAt : null,
    ...(typeof entry.expiresAt === 'string' && entry.expiresAt.length <= 40 ? { expiresAt: entry.expiresAt } : {}),
  };
}

function cleanImportedContext(ctx, sessionId) {
  if (!isRecord(ctx)) return null;
  const clean = { sessionOccurrenceId: sessionId };
  if (ctx.reducedTraining === true) clean.reducedTraining = true;
  if (ctx.adapted === true) clean.adapted = true;
  if (ctx.deload === true) clean.deload = true;
  if (typeof ctx.reason === 'string' && ctx.reason.trim()) clean.reason = ctx.reason.trim().slice(0, 40);
  if (typeof ctx.note === 'string' && ctx.note.trim()) clean.note = ctx.note.trim().slice(0, 140);
  if (typeof ctx.createdAt === 'string' && ctx.createdAt.length <= 40) clean.createdAt = ctx.createdAt;
  return Object.keys(clean).length > 1 ? clean : null;
}

function sanitizeWeekSessionFields(weeks, dropped) {
  for (const [weekKey, week] of Object.entries(isRecord(weeks) ? weeks : {})) {
    if (!isRecord(week)) continue;
    const has = ['sessions', 'sessionSnapshots', 'sessionOverrides', 'sessionContexts']
      .some((key) => Object.hasOwn(week, key));
    if (!has) continue;
    // A week with any new-field malformed value is repaired field by field,
    // keeping historical rows untouched.
    for (const key of ['sessions', 'sessionSnapshots', 'sessionOverrides', 'sessionContexts']) {
      if (week[key] != null && !isRecord(week[key])) {
        dropped.push({ kind: 'week', id: `${weekKey}.${key}`, reason: `${key} must be an occurrence-keyed object` });
        delete week[key];
      }
    }
    const sessions = {};
    if (isRecord(week.sessions)) {
      for (const [sessionId, session] of Object.entries(week.sessions)) {
        if (!isRecord(session) || session.sessionOccurrenceId !== sessionId
          || !Array.isArray(session.blocks)
          || !['in_progress', 'finished', 'discarded'].includes(String(session.status))) {
          dropped.push({ kind: 'session', id: `${weekKey}.${sessionId}`, reason: 'invalid session occurrence record' });
          continue;
        }
        if (session.status === 'discarded') continue;
        const blocks = [];
        for (const block of session.blocks) {
          if (!isRecord(block) || typeof block.blockId !== 'string' || !Array.isArray(block.sets)) {
            dropped.push({ kind: 'session', id: `${weekKey}.${sessionId}`, reason: 'invalid session block' });
            continue;
          }
          blocks.push(block);
        }
        sessions[sessionId] = { ...session, blocks };
      }
      week.sessions = sessions;
    }
    if (isRecord(week.sessionSnapshots)) {
      const snapshots = {};
      for (const [sessionId, snapshot] of Object.entries(week.sessionSnapshots)) {
        const check = validateSnapshot(snapshot, { sessionOccurrenceId: sessionId });
        if (!check.ok || !isRecord(sessions[sessionId])) {
          dropped.push({ kind: 'snapshot', id: `${weekKey}.${sessionId}`, reason: check.ok ? 'snapshot has no owning session' : check.errors[0] || 'invalid snapshot' });
          continue;
        }
        snapshots[sessionId] = snapshot;
      }
      if (Object.keys(snapshots).length) week.sessionSnapshots = snapshots;
      else delete week.sessionSnapshots;
    }
    if (isRecord(week.sessionOverrides)) {
      const overrides = {};
      for (const [sessionId, list] of Object.entries(week.sessionOverrides)) {
        const session = sessions[sessionId];
        if (!session || session.status === 'finished' || !Array.isArray(list)) continue;
        const kept = [];
        const seenOverrideIds = new Set();
        for (const entry of list) {
          const clean = cleanImportedOverride(entry, sessionId);
          if (!clean || seenOverrideIds.has(clean.overrideId)) continue;
          kept.push(clean);
          seenOverrideIds.add(clean.overrideId);
        }
        if (kept.length) overrides[sessionId] = kept;
        else dropped.push({ kind: 'override', id: `${weekKey}.${sessionId}`, reason: 'invalid or expired session override dropped' });
      }
      if (Object.keys(overrides).length) week.sessionOverrides = overrides;
      else delete week.sessionOverrides;
    }
    if (isRecord(week.sessionContexts)) {
      const contexts = {};
      for (const [sessionId, ctx] of Object.entries(week.sessionContexts)) {
        const clean = sessions[sessionId] ? cleanImportedContext(ctx, sessionId) : null;
        if (!clean) {
          dropped.push({ kind: 'session-context', id: `${weekKey}.${sessionId}`, reason: 'invalid or orphaned session context' });
          continue;
        }
        contexts[sessionId] = clean;
      }
      if (Object.keys(contexts).length) week.sessionContexts = contexts;
      else delete week.sessionContexts;
    }
  }
  return weeks;
}

/**
 * Repair a parsed state record by record: drop what cannot be read, report it,
 * keep everything else. The security decisions live in `sanitizeImportedState`
 * and the refusals in `validateImport`; this function only makes a legacy file
 * importable instead of refusing it whole.
 * @param {any} parsed
 * @returns {{ state: any, dropped: Array<{kind:string,id:string,reason:string}> }}
 */
export function repairImportedState(parsed) {
  /** @type {Array<{kind: string, id: string, reason: string}>} */
  const dropped = [];
  const out = { ...parsed };

  const weeks = {};
  for (const [key, week] of Object.entries(isRecord(parsed.weeks) ? parsed.weeks : {})) {
    if (!isRecord(week)) {
      dropped.push({ kind: 'week', id: key, reason: 'week is not an object' });
      continue;
    }
    weeks[key] = repairWeek(key, week, dropped);
  }
  sanitizeWeekSessionFields(weeks, dropped);
  out.weeks = weeks;

  {
    let tmCounter = 0;
    const tm = normalizeTrainingMaxes(parsed.trainingMaxes, {
      idFactory: (prefix) => `${prefix}_imp_${(tmCounter += 1).toString(36)}`,
      timestamp: 0,
    });
    if (!Array.isArray(parsed.trainingMaxes) && parsed.trainingMaxes != null) {
      dropped.push({ kind: 'training-max', id: '', reason: 'trainingMaxes is not a list' });
    }
    for (const item of tm.dropped) dropped.push(item);
    out.trainingMaxes = tm.records;
  }

  if (parsed.customPrograms != null && !Array.isArray(parsed.customPrograms)) {
    dropped.push({ kind: 'program', id: '', reason: 'programs is not a list' });
    out.customPrograms = [];
  } else if (Array.isArray(parsed.customPrograms)) {
    out.customPrograms = parsed.customPrograms.filter((program, index) => {
      if (isValidCustomProgram(program)) return true;
      dropped.push({ kind: 'program', id: String(program?.id ?? index), reason: 'invalid program shape' });
      return false;
    }).map((program) => sanitizeProgramWeekOverrides(program));
    sanitizeImportedProgramPlans(out.customPrograms, dropped);
  }

  // Custom exercises are typed display names, not id-keyed records. Repair the
  // list record by record so a legacy/hostile entry cannot carry markup into
  // state, and collapse case-insensitive duplicates (one name is one lift).
  if (parsed.customExercises != null && !Array.isArray(parsed.customExercises)) {
    dropped.push({ kind: 'exercise', id: '', reason: 'custom exercises is not a list' });
    out.customExercises = [];
  } else if (Array.isArray(parsed.customExercises)) {
    const seen = new Set();
    out.customExercises = [];
    parsed.customExercises.forEach((raw, index) => {
      if (typeof raw !== 'string') {
        dropped.push({ kind: 'exercise', id: String(index), reason: 'name is not text' });
        return;
      }
      const name = sanitizeExerciseName(raw);
      if (!name) {
        dropped.push({ kind: 'exercise', id: String(index), reason: 'empty name' });
        return;
      }
      const key = name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.customExercises.push(name);
    });
  }

  const DATE_LISTS = [
    ['bodyWeightLog', 'bodyWeight'],
    ['bodyMeasurements', 'measurements'],
    ['wellnessLog', 'wellness'],
  ];
  for (const [field, kind] of DATE_LISTS) {
    const value = parsed[field];
    if (value == null) continue;
    if (!Array.isArray(value)) {
      dropped.push({ kind, id: '', reason: 'not a list' });
      out[field] = [];
      continue;
    }
    out[field] = value.filter((entry) => {
      if (isRecord(entry) && /^\d{4}-\d{2}-\d{2}$/.test(String(entry.date || ''))) return true;
      dropped.push({ kind, id: String(entry?.date || ''), reason: 'no valid date' });
      return false;
    });
  }

  if (parsed.routines != null && !Array.isArray(parsed.routines)) {
    dropped.push({ kind: 'routine', id: '', reason: 'routines is not a list' });
    out.routines = [];
  }
  if (parsed.libraryFolders != null && !Array.isArray(parsed.libraryFolders)) {
    dropped.push({ kind: 'folder', id: '', reason: 'folders is not a list' });
    out.libraryFolders = [];
  }
  if (parsed.settings != null && !isRecord(parsed.settings)) {
    dropped.push({ kind: 'settings', id: '', reason: 'settings is not an object' });
    out.settings = {};
  }
  return { state: out, dropped };
}

/**
 * Check every nested record key without recursion. Imported JSON can be deeply
 * nested, so the guard must not depend on the JavaScript call-stack limit.
 * @param {any} value
 */
function hasUnsafeRecordKey(value) {
  const pending = [value];
  const seen = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== 'object' || seen.has(current)) continue;
    seen.add(current);
    for (const key of Object.keys(current)) {
      if (isUnsafeRecordKey(key)) return true;
      pending.push(current[key]);
    }
  }
  return false;
}

/**
 * Validate a parsed import BEFORE it may replace live state.
 *
 * Two different jobs, deliberately separated:
 *
 *   • REFUSE only what cannot be a backup or must never be adopted — a
 *     non-object, a reserved (`__proto__`) key, no `currentWeek`, no `weeks`
 *     map, a newer schema, an oversized file. These touch no stored data.
 *   • REPAIR every record-level shape problem and report it. A malformed week,
 *     a lift whose sets are not a list, a federated old program or a routine
 *     collection written as an object is dropped and listed in the import log;
 *     the rest of the file still imports. An athlete's only backup must not be
 *     refused because one row predates today's writer.
 *
 * @param {any} parsed
 * @param {{ currentSchemaVersion?: number, rawText?: string }} [opts]
 * @returns {{ ok:false, reason:string } | { ok:true, state:any, counts:ReturnType<typeof importCounts>, dropped: Array<{kind:string,id:string,reason:string}> }}
 */
export function validateImport(parsed, { currentSchemaVersion = Infinity, rawText } = {}) {
  if (rawText != null && byteLength(rawText) > MAX_IMPORT_BYTES) return { ok: false, reason: 'too-large' };
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, reason: 'not-object' };
  // JSON can carry `__proto__` as data at any depth. Repair rebuilds nested
  // record maps, where assigning that key would change the map's prototype.
  if (hasUnsafeRecordKey(parsed)) return { ok: false, reason: 'reserved-key' };
  if (typeof parsed.currentWeek !== 'string' && typeof parsed.currentWeek !== 'number') return { ok: false, reason: 'no-current-week' };
  if (!parsed.weeks || typeof parsed.weeks !== 'object' || Array.isArray(parsed.weeks)) return { ok: false, reason: 'no-weeks' };
  // Future schema: refuse rather than run partial/unknown migrations. (migrateState
  // also guards this; refusing here keeps current state untouched with a clear message.)
  if (Number.isInteger(parsed.schemaVersion) && parsed.schemaVersion > currentSchemaVersion) return { ok: false, reason: 'future-schema' };

  const repaired = repairImportedState(parsed);
  const { state, dropped } = sanitizeImportedStateDetailed(repaired.state);
  return {
    ok: true,
    state,
    counts: importCounts(state),
    dropped: [...repaired.dropped, ...dropped],
  };
}

/** User-facing copy for a validation failure. Always reassures nothing was lost. */
export function importReasonMessage(reason, details = {}) {
  switch (reason) {
    case 'too-large': {
      const size = Number(details.bytes) > 0
        ? `${Math.round(Number(details.bytes) / (1024 * 1024) * 10) / 10} MB`
        : '';
      const limit = `${Math.round(MAX_IMPORT_BYTES / (1024 * 1024))} MB`;
      return `That backup is ${size || 'larger than the limit'} — over the ${limit} import limit. GPS routes are usually the bulk of it.`;
    }
    case 'future-schema': return 'This backup is from a newer app version. Update openHybrid, then import.';
    case 'reserved-key': return 'That file uses reserved field names, so it was refused for safety. Your data was not replaced.';
    case 'no-current-week':
    case 'no-weeks':
    case 'not-object':
      return 'That file is not an openHybrid backup — it has no training weeks. Your data was not replaced.';
    default:
      return 'That file could not be read as an openHybrid backup. Your data was not replaced.';
  }
}
