// @ts-check
// ==========================================
// STATE MANAGER — core state + sub-module wiring.
// Auth lives in ./state/auth.js
// Import/Export lives in ./state/import-export.js
// ==========================================
import { liftTarget, prescribeSetsForLift, reconcilePrescribedSets, reconcileCanonicalRows, jtRoleStampsForCtx, computeExercisePRs } from './engine.js';
import { hasCanonicalPlan } from './progression/canonical-plan.js';
import { getWeekModifier, getPrescriptionTarget } from './schema.js';
import { DEFAULT_REST_TIERS } from './workout/rest-duration.js';
import { defaultStudio3Prefs } from './theme/tokens.studio3.js';
import { isUsableProgram, resolveProgramForState } from './programs/resolve.js';
export { showToast } from './toast.js';
import { showToast, suppressSuccessToastsUntilNextTurn } from './toast.js';
import { secureRandomSuffix } from './util/secure-id.js';
import { safeAssignOwn } from './util.js';
import { recomputeLoadMetrics } from './brain/load_models.js';
import { initImportExport, triggerCSVExport, triggerBodyweightCSVExport, triggerMeasurementsCSVExport } from './state/import-export.js';
import { CURRENT_SCHEMA_VERSION, migrateState, snapshotBeforeMigration } from './state/migrations.js';
import { showMigrationRecovery } from './state/migration-recovery-ui.js';
import { preserveCorruptState, recoveryRawState } from './state/corrupt-state.js';
import { writeMirror, restoreStateMirror, mirrorSupported, clearMirror } from './state/mirror.js';
import { isCanonicalSex, normalizeSex } from './profile/sex.js';
import {
  ensureActivation, beginActivation, archiveForeignWeeks,
} from './state/activation-identity.js';
import { migrateLegacyRunSessions, runSessionsForDay } from './state/run-sessions.js';
import { sanitizeProgramWeekOverrides, dayBlueprintForWeek } from './programs/week-overrides.js';
import { programWeekStartISO, setProgramStartDate } from './programs/plan-dates.js';
import { addDaysISO, localDayKey } from './dates.js';
import { isCompletedSet, isValidWorkingSet } from './set-utils.js';
import { hasPerformedIndependentSide } from './workout/set-calculator.js';
import { isFailedSet } from './workout/effort.js';
import { sessionSetPlan, clearSessionSetPlan, clearDaySetPlans } from './workout/set-plan.js';
import { ensureEquipmentProfiles, projectActiveEquipmentProfile } from './equipment-profiles.js';
import { ensureRoutines } from './routines/store.js';
import { defaultShareStudioPrefs, normalizeShareStudioPrefs } from './share/studio-prefs.js';
import { defaultGarminState, sanitizeGarminState } from './health/garmin-model.js';
import { normalizeMapPrefs } from './map/map-preferences.js';
import { normalizeDashboardUi } from './ui/customize.js';
import { normalizeStrengthGoalsField } from './dashboard/persistence-contract.js';
import { markDashboardStateChanged } from './dashboard/cache-keys.js';
import { ensureTrainingMaxStore } from './progression/training-max-store.js';
import { planCustomExercise } from './exercises/custom.js';
import { rebindRestSourceRow } from './timers.js';
import {
  isSplitSnapshot, splitSnapshotToken, stripStorageMarkers, buildCompactSnapshot,
  splitStateSlices, materializeStateFromSlices, sliceCountsMatchMarker,
  readTokenSlices, writeTokenSlices, updateTokenSlices, cleanupTokensExcept, deleteTokenSlices,
  clearAllSliceData, mintSliceToken, isArchivedWeekKey, peekSliceDirty, clearSliceDirty, clearSliceDirtyIfGeneration,
  readSliceRows, markStateSlicesDirty, splitRootExtras, splitBootRootAction,
  hasSplitStorageMarkers, isValidSliceCounts, STORAGE_SLICE_COUNTS_KEY, STORAGE_SLICE_TOKEN_KEY,
} from './state/split-storage.js';
export { markStateSlicesDirty };
import {
  beginRecoveryGate,
  reconcileRecoveryGate,
  isRecoveryGatePending,
} from './state/recovery-gate.js';

export { triggerCSVExport, triggerBodyweightCSVExport, triggerMeasurementsCSVExport };

export const STORAGE_KEY = 'hybrid_engine_v2_state';
// Written beside the state so the native mirror can tell which copy is newer.
export const SAVED_AT_KEY = STORAGE_KEY + '_saved_at';

function _defaultStorage() {
  return (typeof localStorage !== 'undefined') ? localStorage : null;
}

// Base state configuration
/** @type {import('./types').AppState} */
export let appState = {
  currentWeek: "1",
  activeProgramId: "hybrid_engine",
  weekStartedAt: null,
  weekSchedule: {},
  weekScheduleMeta: {},
  weekScheduleExtras: {},
  planRevisions: {},
  weeks: {},
  exerciseStats: {},
  customExercises: [],
  customPrograms: [],
  trainingMaxes: [],
  // Reusable session templates and their folders. Deliberately NOT programs:
  // they never resolve through getProgramById and never own a week slot.
  routines: [],
  libraryFolders: [],
  bodyWeightLog: [],
  bodyMeasurements: [],
  thresholdPaceSeconds: null,
  deloadApplied: null,
  _deloadDismissedWeek: null,
  streakData: { current: 0, longest: 0, lastActivityDate: null },
  goalData: { milestones: [], completedCount: 0 },
  prGoals: {},
  loadMetrics: { atl: 0, ctl: 0 },
  healthConnect: { connected: false, lastSync: null, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [], stepGoal: 10000, syncFields: { steps: true, restingHR: true, hrv: true, sleep: true }, fieldStatus: {} },
  garmin: defaultGarminState(),
  wellnessLog: [],
  fastingSession: { active: false, startTime: null, goal: 16, history: [] },
  activityTitles: {},
  activityRecordings: {},
  activityTypeOverrides: {},
  manualActivities: [],
  plannedActivityLinks: {},
  programLibrary: {
    bookmarks: [],           // array of program IDs
    completions: [],         // array of { programId, completedAt, weeksCompleted }
    recentlyViewed: [],      // array of { programId, viewedAt } — capped at 20
    personalRatings: {},     // map of programId → { rating, review, ratedAt }
    activeFilters: {},       // persisted filter panel state
  },
};

export let activeTab = 'home';
export let selectedDay = 'mon';

export const DEFAULT_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export function setActiveTab(tab) { activeTab = tab; }
export function setSelectedDay(day) { selectedDay = day; }
export function setAppState(newState) { appState = newState; markDashboardStateChanged(appState); }

/**
 * Persist an imported state, and adopt it in memory ONLY after the write
 * succeeds. A quota failure must leave both the live state and the stored copy
 * exactly as they were, so an "Import failed" toast cannot describe a
 * half-import that a later autosave would write over current training.
 *
 * @param {any} nextState
 * @param {{ storage?: Storage, adopt?: (state:any)=>void, now?: Date }} [options]
 * @returns {string} the serialised state that was written
 */
export function commitImportedState(nextState, options = {}) {
  const storage = options.storage || _defaultStorage();
  if (!storage) throw new Error('Import needs device storage to save the backup.');
  const json = JSON.stringify(nextState);
  storage.setItem(STORAGE_KEY, json);      // may throw (quota) — nothing adopted yet
  (options.adopt || setAppState)(nextState);
  try {
    storage.setItem(SAVED_AT_KEY, (options.now || new Date()).toISOString());
  } catch { /* tie-breaker only; the state write already succeeded */ }
  return json;
}

/**
 * Split-storage-safe import commit used by Settings restore/merge/replace.
 * Writes a complete new slice token first, then the compact localStorage
 * snapshot pointing at it. If the compact write fails, the old generation stays
 * untouched (the new token is an unreferenced orphan cleaned on next boot).
 * Returns the full-state JSON string for the Android private mirror.
 *
 * @param {any} nextState
 * @param {{ storage?: Storage, adopt?: (state:any)=>void, now?: Date, useSlices?: boolean }} [options]
 * @returns {Promise<string>}
 */
export async function commitImportedStateSafe(nextState, options = {}) {
  const storage = options.storage || _defaultStorage();
  if (!storage) throw new Error('Import needs device storage to save the backup.');
  const now = options.now || new Date();
  const useSplit = !options.storage
    && options.useSlices !== false
    && typeof indexedDB !== 'undefined'
    && !_sliceFallback;
  const fullJson = JSON.stringify(stripStorageMarkers(nextState));
  if (useSplit) {
    const token = mintSliceToken();
    const slices = splitStateSlices(nextState);
    const written = await writeTokenSlices(token, slices);
    if (!written.ok) throw new Error('Device storage could not save the imported history.');
    const compact = buildCompactSnapshot(nextState, { token });
    const compactJson = JSON.stringify(compact);
    storage.setItem(STORAGE_KEY, compactJson); // may throw quota; old local/token intact
    try { storage.setItem(SAVED_AT_KEY, now.toISOString()); } catch { /* tie-breaker */ }
    (options.adopt || setAppState)(nextState);
    markDashboardStateChanged(nextState);
    _sliceToken = token;
    _sliceReady = true;
    _sliceFallback = false;
    _lastCommittedCompactJson = JSON.stringify(buildCompactSnapshot(nextState, { token: null }));
    _lastCommittedWasSplit = true;
    clearSliceDirty();
    _syncPersistedSliceRefs();
    _captureCommittedSplitRoot(storage);
    await _cleanupSplitTokens([token], storage);
    return fullJson;
  }
  // Non-IndexedDB/unit-storage fallback keeps the legacy full-state envelope.
  storage.setItem(STORAGE_KEY, fullJson);
  (options.adopt || setAppState)(nextState);
  markDashboardStateChanged(nextState);
  try { storage.setItem(SAVED_AT_KEY, now.toISOString()); } catch { /* tie-breaker */ }
  if (!options.storage) {
    _lastCommittedCompactJson = fullJson;
    _lastCommittedWasSplit = false;
    _committedSplitRoot = null;
  }
  return fullJson;
}

/**
 * Materialize a stored restore snapshot (legacy full state OR split compact
 * snapshot with its slice token) into a complete state object for settings
 * recovery/download flows.
 * @param {string} raw
 * @param {{ storage?: Storage }} [options]
 * @returns {Promise<any>}
 */
export async function materializeStoredStateRaw(raw, options = {}) {
  const parsed = JSON.parse(String(raw));
  if (!isSplitSnapshot(parsed)) {
    if (hasSplitStorageMarkers(parsed)) throw new Error('The previous split backup snapshot is invalid.');
    return stripStorageMarkers(parsed);
  }
  const token = splitSnapshotToken(parsed);
  const slices = await readTokenSlices(token);
  if (!slices.ok) throw new Error('The previous split backup slices could not be read.');
  const counts = sliceCountsMatchMarker(parsed, slices);
  if (!counts.ok) throw new Error('The previous split backup slices are incomplete.');
  return materializeStateFromSlices(parsed, slices);
}

/** Capture the exact compact local snapshot before a committed import/replace. */
export function captureStorageCommittedSnapshot(storage = _defaultStorage()) {
  if (!storage) return { raw: null, token: null };
  const raw = storage.getItem(STORAGE_KEY);
  let token = null;
  try { token = raw ? splitSnapshotToken(JSON.parse(raw)) : null; } catch { /* ignore */ }
  return { raw, token };
}

/**
 * Roll the committed storage + module pointers back to a previously captured
 * compact snapshot after a post-state-write restore failure (routes/streams).
 */
export async function rollbackCommittedStorage(snapshot, previousState, options = {}) {
  const storage = options.storage || _defaultStorage();
  if (!storage || !snapshot || typeof snapshot.raw !== 'string') return false;
  try {
    storage.setItem(STORAGE_KEY, snapshot.raw);
    try { storage.setItem(SAVED_AT_KEY, (options.now || new Date()).toISOString()); } catch { /* tie-breaker */ }
  } catch { return false; }
  const token = snapshot.token || null;
  _sliceToken = token;
  _sliceReady = !!token && typeof indexedDB !== 'undefined';
  _sliceFallback = false;
  _lastCommittedCompactJson = JSON.stringify(buildCompactSnapshot(previousState, { token: null }));
  _lastCommittedWasSplit = _sliceReady;
  clearSliceDirty();
  setAppState(previousState);
  _syncPersistedSliceRefs();
  if (_sliceReady) _captureCommittedSplitRoot(storage);
  else _committedSplitRoot = null;
  if (token) {
    await _cleanupSplitTokens([token], storage);
  }
  return true;
}

/** True when split storage currently owns archived weeks/recordings. */
export function splitStorageActive() {
  return _sliceReady && !_sliceFallback && !!_sliceToken;
}

/**
 * Clear split-storage tokens on full data reset. */
export async function clearSplitStorageForReset() {
  _sliceReady = false;
  _sliceFallback = false;
  _sliceToken = null;
  _persistedArchivedRefs = new Map();
  _persistedRecordingRefs = new Map();
  _lastCommittedCompactJson = null;
  _committedSplitRoot = null;
  _storageConflictNotified = false;
  _splitConflictDetected = false;
  _storageFailureNotified = false;
  clearSliceDirty();
  try { await clearAllSliceData(); } catch { /* best-effort */ }
}

export function emitStorageLoadedEvent() {
  document.dispatchEvent(
    new CustomEvent('app:storage-loaded', {
      detail: { 
        week: appState.currentWeek, 
        activeProgramId: appState.activeProgramId 
      }
    })
  );
}

// ==========================================
// UNIVERSAL PROGRAM RESOLVER
// ==========================================
export { isUsableProgram, resolveProgramForState };

export function getProgramById(id) {
  return resolveProgramForState(appState, id);
}

export function getActiveProgramIssue(state = appState) {
  const id = state?.activeProgramId;
  if (!id || resolveProgramForState(state, id)) return null;
  const customRecordExists = Array.isArray(state?.customPrograms)
    && state.customPrograms.some(program => program?.id === id);
  return {
    id,
    reason: customRecordExists ? 'corrupt' : 'missing',
    title: 'Program unavailable',
    message: 'The saved program could not be loaded. Your logged history is still safe. Choose a replacement below or create a new program.',
  };
}

// ==========================================
// PROGRAM LIBRARY — Bookmarks, Completions, Ratings
// ==========================================

function ensureProgramLibrary() {
  if (!appState.programLibrary) {
    appState.programLibrary = { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} };
  }
}

export function toggleBookmark(programId) {
  ensureProgramLibrary();
  const lib = appState.programLibrary;
  const idx = lib.bookmarks.indexOf(programId);
  if (idx === -1) {
    lib.bookmarks.push(programId);
  } else {
    lib.bookmarks.splice(idx, 1);
  }
  saveStateToLocalStorage(true);
  return lib.bookmarks.includes(programId);
}

export function isBookmarked(programId) {
  return appState.programLibrary?.bookmarks?.includes(programId) ?? false;
}

export function markProgramCompleted(programId, weeksCompleted) {
  ensureProgramLibrary();
  const existing = appState.programLibrary.completions.find(c => c.programId === programId);
  if (existing) {
    existing.completedAt = new Date().toISOString();
    existing.weeksCompleted = weeksCompleted;
  } else {
    appState.programLibrary.completions.push({ programId, completedAt: new Date().toISOString(), weeksCompleted });
  }
  saveStateToLocalStorage(true);
}

export function isProgramCompleted(programId) {
  return appState.programLibrary?.completions?.some(c => c.programId === programId) ?? false;
}

export function recordRecentlyViewed(programId) {
  ensureProgramLibrary();
  const lib = appState.programLibrary;
  lib.recentlyViewed = lib.recentlyViewed.filter(v => v.programId !== programId);
  lib.recentlyViewed.unshift({ programId, viewedAt: new Date().toISOString() });
  if (lib.recentlyViewed.length > 20) lib.recentlyViewed.length = 20;
  // Autosave (debounced, no toast): viewing a program shouldn't fire a
  // "Saved" toast or an immediate write on every detail open.
  saveStateToLocalStorage(true);
}

export function savePersonalRating(programId, rating, review = '') {
  ensureProgramLibrary();
  appState.programLibrary.personalRatings[programId] = { rating, review, ratedAt: new Date().toISOString() };
  saveStateToLocalStorage(true);
}

export function getPersonalRating(programId) {
  return appState.programLibrary?.personalRatings?.[programId] ?? null;
}

// ==========================================
// PROGRAM LIBRARY CRUD LOGIC
// ==========================================

// A collision-resistant program id. Date.now() alone repeats when two programs
// are created in the same millisecond (e.g. fork-then-duplicate), which would
// mint two records with the SAME id — a genuine identity hazard.
function newProgramId() {
  return `prog_${Date.now()}_${secureRandomSuffix(6)}`;
}

export function createCustomProgram(name, totalWeeks, focus, philosophy) {
  const id = newProgramId();
  const newProg = {
    id,
    name: name || "New Custom Program",
    totalWeeks: parseInt(totalWeeks, 10) || 12,
    dossier: { creator: "You", focus: focus || "Custom Focus", philosophy: philosophy || "A custom built training block." },
    days: {},
    weeklyVolModifiers: {}
  };
  
  ['mon','tue','wed','thu','fri','sat','sun'].forEach(d => {
    newProg.days[d] = { title: "Rest", badge: "Rest", color: "var(--text-muted)", desc: "", runs: "Rest", lifts: [] };
  });
  
  for(let i = 1; i <= newProg.totalWeeks; i++) {
    // Empty label → the builder shows the "Phase label (e.g. Build, Peak)"
    // placeholder instead of a meaningless "Custom Block" repeated down every
    // week (which read as "why are all 12 rows identical?").
    newProg.weeklyVolModifiers[i.toString()] = { sets: 3, reps: 10, intensityLabel: "" };
  }
  
  if (!appState.customPrograms) appState.customPrograms = [];
  if (Array.isArray(appState.customPrograms)) appState.customPrograms.forEach((program) => { try { sanitizeProgramWeekOverrides(program); } catch (_) { /* leave program untouched */ } });
  appState.customPrograms.push(newProg);
  saveStateToLocalStorage(true);
  return id;
}

// Copy a program into the user's editable customPrograms.
// Identity model (three explicit states of `isPrimaryCustomization`):
//   true      → the ONE primary customization a built-in's Customize reopens
//   false     → a deliberate, independent variant (e.g. the Duplicate action)
//   undefined → a legacy copy from before this field existed
// `primary` is only ever true for the first fork of a built-in (see
// customizeProgram); an explicit Duplicate leaves it false so it can never
// compete with the primary. Cloning never inherits primary status.
export function duplicateCustomProgram(id, { primary = false, keepName = false } = {}) {
  const source = getProgramById(id);
  if (!source) return null;
  const newProg = JSON.parse(JSON.stringify(source));
  newProg.id = newProgramId();
  // keepName is for the "make the ACTIVE program editable" path, where the copy
  // is the same plan the user is already following — a "(Copy)" suffix there
  // would read as an unrelated program.
  newProg.name = keepName ? newProg.name : newProg.name + " (Copy)";
  // A fork is authored by the user, not the original coach — keep it honest
  // ("by You") and out of the verified-author UI.
  if (newProg.dossier) newProg.dossier.creator = "You";
  if (newProg.author) newProg.author = { name: "You", type: "custom", verified: false };
  // Source attribution: a copy of a library/built-in program remembers its
  // origin. A copy of another custom program inherits that program's origin, so
  // a variant of a customization still points at the built-in template.
  const sourceIsCustom = (appState.customPrograms || []).some(p => p?.id === id);
  newProg.sourceProgramId = sourceIsCustom ? (source.sourceProgramId || null) : id;
  newProg.isPrimaryCustomization = primary === true;

  if (!appState.customPrograms) appState.customPrograms = [];
  appState.customPrograms.push(newProg);
  saveStateToLocalStorage(true);
  return newProg.id;
}

// A program the user owns and can edit in place (lives in customPrograms), as
// opposed to a shared built-in/library template that must be forked before edit.
export function isCustomProgram(id) {
  return (appState.customPrograms || []).some(p => p?.id === id);
}

// The single primary customization of a built-in/library template, if one
// exists. Resolved by an explicit flag — never by array order or first match —
// so intentionally-duplicated variants can never be opened by mistake.
export function findPrimaryCustomization(sourceId) {
  if (!sourceId) return null;
  return (appState.customPrograms || []).find(
    p => p?.sourceProgramId === sourceId && p?.isPrimaryCustomization === true,
  ) || null;
}

// Backward-compatibility for copies made before isPrimaryCustomization existed
// (flag undefined). If a template has no explicit primary and exactly ONE such
// legacy copy, adopt it as the primary and return its id. Ambiguous cases
// (multiple legacy copies) are left untouched — we never guess which was
// intended. Idempotent, and never touches deliberate variants (flag === false).
export function adoptLegacyPrimaryCustomization(sourceId) {
  if (!sourceId) return null;
  const list = appState.customPrograms || [];
  if (list.some(p => p?.sourceProgramId === sourceId && p?.isPrimaryCustomization === true)) return null;
  const legacy = list.filter(p => p?.sourceProgramId === sourceId && p?.isPrimaryCustomization == null);
  if (legacy.length !== 1) return null;
  legacy[0].isPrimaryCustomization = true;
  saveStateToLocalStorage(true);
  return legacy[0].id;
}

// Make the ACTIVE program editable in place, transparently.
//
// If the active program is a shared built-in/catalog template, back it with an
// editable personal program (reuse an existing primary copy, else fork one that
// KEEPS the original name) and TRANSFER the active identity to it. This is NOT a
// program switch: the same activation, the same currentWeek and all logged
// history are preserved — only `activeProgramId` (and the active activation
// record's programId, so a later resume/hydration can't restore the built-in)
// move to the personal id. Untouched future weeks re-derive from the personal
// definition on the next edit via reconcileActiveProgramEdits.
//
// A no-op for an already-personal active program (edited in place elsewhere).
// Returns the program id that is active afterwards.
export function ensureActiveProgramEditable() {
  const activeId = appState.activeProgramId;
  if (!activeId || isCustomProgram(activeId)) return activeId;

  let personalId = findPrimaryCustomization(activeId)?.id || adoptLegacyPrimaryCustomization(activeId);
  if (!personalId) personalId = duplicateCustomProgram(activeId, { primary: true, keepName: true });
  if (!personalId) return activeId;

  ensureActivation(appState); // guarantee a record exists before we retarget it
  appState.activeProgramId = personalId;
  const activation = (appState.activations || []).find(a => a?.id === appState.activeActivationId);
  if (activation) activation.programId = personalId;
  saveStateToLocalStorage(true);
  return personalId;
}

/**
 * Has this plan ever been trained? A plan that has recorded runs must not be
 * deleted: activations store `programId` (not a name), so removing the record
 * makes History fall back to a generic title and "Previous program runs" lose
 * the plan's name. Archive it instead — the record stays resolvable and is
 * simply hidden from Plans.
 * @param {string} programId
 */
export function planHasRecordedRuns(programId) {
  if (!programId) return false;
  const activations = Array.isArray(appState.activations) ? appState.activations : [];
  if (activations.some((record) => record?.programId === programId)) return true;
  const completions = appState.programLibrary?.completions || [];
  return completions.some((completion) => completion?.programId === programId);
}

export function isProgramArchived(programId) {
  return !!appState.customPrograms?.find((p) => p?.id === programId)?.archived;
}

/** Hide a personal plan without destroying its history attribution. */
export function archiveCustomProgram(id) {
  if (appState.activeProgramId === id) {
    return { success: false, message: 'Cannot archive the currently active program.' };
  }
  const program = appState.customPrograms?.find((p) => p?.id === id);
  if (!program) return { success: false, message: 'No custom program found.' };
  program.archived = true;
  program.archivedAt = new Date().toISOString();
  saveStateToLocalStorage(true);
  return { success: true };
}

export function restoreCustomProgram(id) {
  const program = appState.customPrograms?.find((p) => p?.id === id);
  if (!program) return { success: false, message: 'No custom program found.' };
  delete program.archived;
  delete program.archivedAt;
  saveStateToLocalStorage(true);
  return { success: true };
}

export function deleteCustomProgram(id) {
  if (appState.activeProgramId === id) {
    return { success: false, message: "Cannot delete the currently active program." };
  }
  if (!appState.customPrograms) return { success: false, message: "No custom programs found." };
  // A trained plan keeps its identity so History and past runs can still name it.
  if (planHasRecordedRuns(id)) {
    return {
      success: false,
      needsArchive: true,
      message: "This plan has recorded training. Archive it instead — that keeps your history intact.",
    };
  }
  appState.customPrograms = appState.customPrograms.filter(p => p.id !== id);
  saveStateToLocalStorage(true);
  return { success: true };
}

// ==========================================
// INIT & SCHEMA
// ==========================================
export function determineDefaultCalendarDay() {
  const idx = new Date().getDay();
  const crossMap = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  selectedDay = crossMap[idx];
}

/**
 * Blueprint exercises that this session has explicitly replaced. The swap's
 * `replaces` stamp travels with the replacement, so a boot/reload cannot
 * re-seed the old exercise beside it and turn one substitution into two.
 * @param {any} week
 * @param {string} day
 */
function replacedBlueprintNames(week, day) {
  const names = new Set();
  const meta = week?.liftMeta?.[day];
  if (!meta || typeof meta !== 'object') return names;
  for (const record of Object.values(meta)) {
    if (record && typeof record === 'object' && record.origin === 'swap'
      && typeof record.replaces === 'string' && record.replaces) {
      names.add(record.replaces);
    }
  }
  return names;
}

export function verifyWeekStorageSchema(wk) {
  const activeProgram = getProgramById(appState.activeProgramId);
  // An unknown/deleted/corrupt active ID is a recovery state, not permission to
  // seed the default plan into that ID's week. Leave state untouched until the
  // user explicitly chooses a replacement from Programs.
  if (!activeProgram) return false;
  if (!appState.weeks) appState.weeks = {};
  // Every seeded/edited week belongs to the current program run, so make sure one
  // exists to stamp ownership with (backfills legacy/boot states harmlessly).
  const activationId = ensureActivation(appState);

  if (!appState.weeks[wk]) {
    appState.weeks[wk] = { runs: {}, runSessions: {}, lifts: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {}, liftMeta: {}, liftOrder: {}, dates: {},
      activationId, programId: appState.activeProgramId };
    DEFAULT_DAYS.forEach(d => {
      appState.weeks[wk].runs[d] = { dist: '', time: '', rpe: '' };
      appState.weeks[wk].runSessions[d] = [];
      appState.weeks[wk].notes[d] = '';
      appState.weeks[wk].gymRpe[d] = '';
      appState.weeks[wk].bodyWeight[d] = '';
      appState.weeks[wk].gymStats[d] = { time: '', avgHR: '', maxHR: '', cals: '' };
      appState.weeks[wk].lifts[d] = {};
    });

    DEFAULT_DAYS.forEach(d => {
      const dayBlueprint = dayBlueprintForWeek(activeProgram, wk, d);
      // Ignore blank/whitespace lift names (custom-builder programs can carry
      // empty rows) so they never seed a junk lift key or pollute liftOrder.
      const liftNames = (dayBlueprint?.lifts || []).filter(n => typeof n === 'string' && n.trim());
      if (liftNames.length > 0) {
        const weekModifier = getWeekModifier(activeProgram, wk);

        liftNames.forEach(liftName => {
          appState.weeks[wk].lifts[d][liftName] =
            prescribeSetsForLift(wk, d, liftName, dayBlueprint.desc, weekModifier, { program: activeProgram, week: wk, dayKey: d, state: appState });
        });
        // Stamp the explicit display order (blueprint order). Render reads this
        // instead of object-key enumeration, which would otherwise float any
        // integer-like keys to the top and scramble the prescribed sequence.
        appState.weeks[wk].liftOrder[d] = [...liftNames];
      }
    });
  }
  // Defensive schema repair for imported/current-version snapshots that lack
  // the v4 sidecar. This adopts any legacy projection before creating arrays.
  migrateLegacyRunSessions({ weeks: { [wk]: appState.weeks[wk] } }, DEFAULT_DAYS);

  // Older builds materialised every lift from the week-wide 3×10 fallback when
  // an authored target was a range/max prescription or lived in the lift name.
  // Reconcile only the active program's scaffold: untouched rows resize exactly;
  // user-entered/completed rows are never removed and only gain missing rows.
  const week = appState.weeks[wk];
  if (!week.lifts || typeof week.lifts !== 'object') week.lifts = {};
  const modifier = getWeekModifier(activeProgram, wk);
  DEFAULT_DAYS.forEach((day) => {
    const blueprint = dayBlueprintForWeek(activeProgram, wk, day);
    const replaced = replacedBlueprintNames(week, day);
    for (const liftName of (blueprint?.lifts || [])) {
      // A swapped-in exercise owns this blueprint slot. Re-seeding the old name
      // here would duplicate the exercise on every reload; leave any suspect
      // legacy rows exactly as stored rather than rewriting them.
      if (replaced.has(liftName)) continue;
      // A set the athlete DELETED must not be padded back. This pass runs on
      // boot, week nav, run logging and GPS finish, so without this an ✕ in the
      // cockpit undid itself moments later — and removing an exercise's last set
      // (the only way to drop it from today) re-seeded the whole exercise.
      const ownPlan = sessionSetPlan(week, day, liftName);
      if (ownPlan === 0) {
        if (week.lifts[day]) delete week.lifts[day][liftName];
        const order = week.liftOrder?.[day];
        if (Array.isArray(order)) week.liftOrder[day] = order.filter((n) => n !== liftName);
        continue;
      }
      if (ownPlan != null) continue; // the athlete owns this lift's set count today
      const ctx = { program: activeProgram, week: wk, dayKey: day, state: appState };
      const target = liftTarget(blueprint.desc, liftName, modifier, ctx);
      const existing = week.lifts?.[day]?.[liftName];
      const reconciled = hasCanonicalPlan(activeProgram)
        ? reconcileCanonicalRows(existing, prescribeSetsForLift(wk, day, liftName, blueprint.desc, modifier, ctx))
        : reconcilePrescribedSets(existing, target.sets, jtRoleStampsForCtx(ctx, liftName));
      if (!week.lifts[day]) week.lifts[day] = {};
      week.lifts[day][liftName] = reconciled;
    }
  });
  return true;
}

// A set counts as "logged" (real history, never discard on a program switch)
// once it's completed or carries an entered weight. Prescribed-but-untouched
// sets seed w:'' with only a rep target, so they don't qualify.
function liftHasLoggedData(sets) {
  return Array.isArray(sets) && sets.some(s => s && (isCompletedSet(s) || hasPerformedIndependentSide(s) || (s.w !== '' && s.w != null)));
}

/**
 * An explicit session substitution/alternative is the athlete's decision for
 * that day, not scaffolding. A later program edit must not wipe it (and must
 * not relabel its performed work), so the day is preserved like recorded work.
 */
function dayHasSessionCustomisation(week, day) {
  const meta = week?.liftMeta?.[day];
  if (!meta || typeof meta !== 'object') return false;
  return Object.values(meta).some((record) => record && typeof record === 'object'
    && (record.origin === 'swap' || record.origin === 'alternative'));
}

function dayHasRecordedActivity(week, day) {
  if (!week || !day) return false;
  if (week.sessionStatus?.[day] === 'in_progress' || week.sessionStatus?.[day] === 'finished') return true;
  if (Object.values(week.lifts?.[day] || {}).some(liftHasLoggedData)) return true;
  if (runSessionsForDay(week, day).some(run => run && (run.dist || run.time || run.rpe || run.completed))) return true;
  const legacyRun = week.runs?.[day];
  if (legacyRun && (legacyRun.dist || legacyRun.time || legacyRun.rpe)) return true;
  const stats = week.gymStats?.[day];
  return !!(week.notes?.[day] || week.gymRpe?.[day] || week.dates?.[day]
    || stats?.time || stats?.avgHR || stats?.maxHR || stats?.cals);
}

/**
 * Reconcile edits to the active custom program into materialised, untouched
 * workout days. Any day with real activity or an explicit session lifecycle is
 * preserved byte-for-byte. Past weeks/days of the active activation — including
 * unstarted planned days — are historical plan evidence and are never silently
 * rewritten; only today/future unstarted scaffolding is rebuilt.
 * Returns counts plus a plain-language impact summary for the editor.
 */
export function reconcileActiveProgramEdits(programId) {
  if (!programId || appState.activeProgramId !== programId) {
    return { updatedDays: 0, preservedDays: 0 };
  }
  const program = getProgramById(programId);
  if (!program?.days) return { updatedDays: 0, preservedDays: 0 };
  const activationId = ensureActivation(appState);
  if (!appState.weeks?.[appState.currentWeek]) verifyWeekStorageSchema(appState.currentWeek);
  const activation = Array.isArray(appState.activations)
    ? appState.activations.find((record) => record?.id === activationId) || null
    : null;
  const todayKey = localDayKey(new Date());
  const currentWeekNumber = Math.max(1, parseInt(String(appState.currentWeek || '1'), 10) || 1);
  const hasReliableAnchor = !!(appState.weekStartedAt
    || localDayKey(activation?.startDate)
    || localDayKey(activation?.startedAt)
    || Object.values(appState.weeks || {}).some((week) => week && localDayKey(week.weekStart)));
  const DAY_OFFSET = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };

  let updatedDays = 0;
  let preservedDays = 0;
  let preservedHistoryDays = 0;
  for (const [wk, week] of Object.entries(appState.weeks || {})) {
    if (!/^\d+$/.test(wk) || !week || (week.activationId && week.activationId !== activationId)) continue;
    if (!week.lifts || typeof week.lifts !== 'object') week.lifts = {};
    if (!week.liftOrder || typeof week.liftOrder !== 'object') week.liftOrder = {};
    const wkNum = parseInt(wk, 10);
    const weekStart = localDayKey(week.weekStart) || (hasReliableAnchor ? programWeekStartISO(appState, wkNum, activation) : null);
    const pastWeek = wkNum < currentWeekNumber;
    const modifier = getWeekModifier(program, wk);
    for (const day of DEFAULT_DAYS) {
      if (dayHasRecordedActivity(week, day) || dayHasSessionCustomisation(week, day)) {
        preservedDays++;
        continue;
      }
      let pastDay = pastWeek;
      if (!pastDay && weekStart && todayKey && wkNum >= currentWeekNumber) {
        const scheduledDate = addDaysISO(weekStart, DAY_OFFSET[day] || 0);
        if (scheduledDate && scheduledDate < todayKey) pastDay = true;
      }
      if (pastDay) {
        preservedDays++;
        preservedHistoryDays++;
        continue;
      }
      const blueprint = dayBlueprintForWeek(program, wk, day) || {};
      const liftNames = (blueprint.lifts || []).filter(name => typeof name === 'string' && name.trim());
      const next = {};
      for (const liftName of liftNames) {
        next[liftName] = prescribeSetsForLift(wk, day, liftName, blueprint.desc, modifier, { program, week: wk, dayKey: day, state: appState });
      }
      week.lifts[day] = next;
      week.liftOrder[day] = [...liftNames];
      clearDaySetPlans(week, day);
      updatedDays++;
    }
  }
  return { updatedDays, preservedDays, preservedHistoryDays };
}

// ── Plans 3.0 program revisions, start date and safe restore ─────────────────

const REVISION_FIELDS = ['name', 'totalWeeks', 'days', 'weeklyVolModifiers', 'prescriptions', 'prescriptionPlan', 'weekOverrides', 'progressionStyle', 'deloadRule', 'dossier'];
const MAX_PROGRAM_REVISIONS = 12;

function revisionSnapshot(program) {
  /** @type {any} */
  const snapshot = {};
  for (const field of REVISION_FIELDS) {
    if (program?.[field] !== undefined) snapshot[field] = JSON.parse(JSON.stringify(program[field]));
  }
  if (!snapshot.days || typeof snapshot.days !== 'object') snapshot.days = {};
  return snapshot;
}

/**
 * Store a bounded snapshot of a plan definition before it changes. Snapshots
 * contain PLAN content only (never logged weeks/training history) and are
 * deduplicated against the newest existing revision.
 */
export function captureProgramRevision(programId, programOrSnapshot, options = {}) {
  if (!programId) return null;
  if (!appState.planRevisions || typeof appState.planRevisions !== 'object' || Array.isArray(appState.planRevisions)) {
    appState.planRevisions = {};
  }
  const source = programOrSnapshot?.snapshot || programOrSnapshot;
  const snapshot = revisionSnapshot(source);
  const list = Array.isArray(appState.planRevisions[programId]) ? appState.planRevisions[programId] : [];
  const signature = JSON.stringify(snapshot);
  if (list.length && JSON.stringify(list[list.length - 1]?.snapshot) === signature) return null;
  const revision = {
    id: `rev_${Date.now().toString(36)}_${secureRandomSuffix(5)}`,
    capturedAt: new Date().toISOString(),
    reason: String(options.reason || 'Edited plan').slice(0, 80),
    name: String(snapshot.name || 'Plan').slice(0, 120),
    totalWeeks: Math.max(1, Math.min(104, parseInt(String(snapshot.totalWeeks || 1), 10) || 1)),
    activationId: options.activationId || appState.activeActivationId || null,
    weekNumber: Number.isFinite(Number(options.weekNumber)) ? Math.max(1, Math.round(Number(options.weekNumber)))
      : Math.max(1, parseInt(String(appState.currentWeek || 1), 10) || 1),
    snapshot,
  };
  list.push(revision);
  if (list.length > MAX_PROGRAM_REVISIONS) list.splice(0, list.length - MAX_PROGRAM_REVISIONS);
  appState.planRevisions[programId] = list;
  return revision;
}

/** Saved revisions for one plan, newest first (read-only copies). */
export function listProgramRevisions(programId) {
  const list = appState.planRevisions?.[programId];
  return Array.isArray(list) ? list.slice().reverse() : [];
}

/**
 * Restore a saved plan revision. The current definition is snapshotted first
 * so the restore itself is reversible; logged training and past days are never
 * touched (active reconciles only today/future untouched scaffolding).
 */
export function restoreProgramRevision(programId, revisionId) {
  const program = appState.customPrograms?.find((item) => item?.id === programId);
  if (!program) return { ok: false, message: 'Only personal plans can restore revisions.' };
  const list = appState.planRevisions?.[programId];
  const revision = Array.isArray(list) ? list.find((item) => item?.id === revisionId) : null;
  if (!revision?.snapshot) return { ok: false, message: 'That revision is no longer available.' };
  if (JSON.stringify(revisionSnapshot(program)) === JSON.stringify(revision.snapshot)) {
    return { ok: false, message: 'This plan already matches that revision.' };
  }
  captureProgramRevision(programId, program, { reason: `Before restoring ${revision.name || 'revision'}` });
  for (const field of REVISION_FIELDS) {
    if (revision.snapshot[field] !== undefined) program[field] = JSON.parse(JSON.stringify(revision.snapshot[field]));
    else delete program[field];
  }
  if (appState.activeProgramId === programId) reconcileActiveProgramEdits(programId);
  saveStateToLocalStorage(true);
  return { ok: true, revision, message: 'Revision restored — logged training is untouched.' };
}

/** Edit the active activation's calendar start date (local YYYY-MM-DD). */
export function setActiveProgramStartDate(dateISO) {
  ensureActivation(appState);
  const result = setProgramStartDate(appState, dateISO);
  if (result.ok) saveStateToLocalStorage(true);
  return result;
}

// Begin a fresh run of a program: mint a new activation identity and vacate every
// numeric week owned by the PREVIOUS run into the archive (logged history kept for
// analytics, empty scaffolding dropped). After this, the numeric program-week slots
// are clean for the new run — the caller seeds the chosen start week. Returns the
// new activation id. Used by both a program SWITCH and a same-program RESTART: each
// is a distinct run, so a restart never inherits the prior run's completed state.
export function startProgramActivation(programId, startWeek = 1) {
  beginActivation(appState, programId, startWeek);
  return archiveForeignWeeks(appState);
}

// Re-point a single week at the *active* program: add the new program's
// exercises, drop the previous program's unlogged scaffolding, and rebuild
// liftOrder (new blueprint order first, retained logged lifts appended). This
// replaces stale scaffolding so a program switch doesn't leave a week showing
// the union of both programs. Logged sets are always preserved.
export function reseedActiveProgramIntoWeek(wk) {
  const activationId = ensureActivation(appState);
  // ISOLATION GUARD: if this numeric slot is owned by a PREVIOUS activation, it
  // holds a different program run's logged history. Archive it (kept for
  // analytics/PRs) and clear the slot so the new run seeds clean — a previous
  // program's completed lifts can never be appended to this workout.
  if (appState.weeks?.[wk] && appState.weeks[wk].activationId &&
      appState.weeks[wk].activationId !== activationId) {
    archiveForeignWeeks(appState);
  }
  verifyWeekStorageSchema(wk); // ensures the week object exists & is shaped (fresh if just vacated)
  const program = getProgramById(appState.activeProgramId);
  if (!program?.days) return;
  const weekModifier = getWeekModifier(program, wk);
  const week = appState.weeks[wk];
  if (!week.lifts) week.lifts = {};
  if (!week.liftOrder) week.liftOrder = {};
  // Stamp ownership so a later switch can recognise this run's weeks.
  week.activationId = activationId;
  week.programId = appState.activeProgramId;

  DEFAULT_DAYS.forEach(d => {
    const dayBlueprint = dayBlueprintForWeek(program, wk, d);
    const blueprintLifts = (dayBlueprint?.lifts || []).filter(n => typeof n === 'string' && n.trim());
    if (!week.lifts[d]) week.lifts[d] = {};
    const existing = week.lifts[d];
    const dayMeta = week.liftMeta?.[d] || {};
    const swapsByReplaced = new Map();
    const explicitSessionLifts = new Set();
    for (const [name, record] of Object.entries(dayMeta)) {
      if (!record || typeof record !== 'object') continue;
      if (record.origin === 'swap' && typeof record.replaces === 'string' && record.replaces) {
        swapsByReplaced.set(record.replaces, name);
      }
      if (record.origin === 'swap' || record.origin === 'alternative') explicitSessionLifts.add(name);
    }

    // 1. Drop old, unlogged scaffolding that isn't in the new blueprint. An
    //    explicit swap/alternative is the athlete's session decision, not
    //    scaffolding, so it survives even before its first completed set.
    for (const liftName of Object.keys(existing)) {
      if (blueprintLifts.includes(liftName)) continue;
      if (explicitSessionLifts.has(liftName)) continue;
      if (!liftHasLoggedData(existing[liftName])) delete existing[liftName];
    }
    // 2. Seed new blueprint lifts, AND re-prescribe kept-but-unlogged ones so an
    //    unlogged lift's row count always matches THIS program+week's target.
    //    Without the re-prescribe, a lift shared by both programs (e.g. "Bench
    //    Press") keeps the *old* program's set count while the cockpit label
    //    recomputes to the new one — the "Target: 3 × 8 but 4 rows" bug. Logged
    //    sets are never touched (liftHasLoggedData guard).
    blueprintLifts.forEach(liftName => {
      // A swapped-in exercise owns this blueprint slot. Re-seeding the replaced
      // name would put both exercises in the same position on every activation
      // pass; the replacement stays exactly as the athlete left it.
      if (swapsByReplaced.has(liftName)) return;
      if (!existing[liftName] || !liftHasLoggedData(existing[liftName])) {
        existing[liftName] = prescribeSetsForLift(wk, d, liftName, dayBlueprint?.desc, weekModifier, { program, week: wk, dayKey: d, state: appState });
        // Re-prescribed from this program+week's target — the athlete's own set
        // count belonged to the scaffolding that was just replaced.
        clearSessionSetPlan(week, d, liftName);
      }
    });
    // 3. Rebuild order: the blueprint with each swapped slot in place, then
    //    explicit alternatives and retained logged lifts in their prior order.
    const orderedBlueprint = blueprintLifts
      .map((name) => swapsByReplaced.get(name) || name)
      .filter((name) => name && Object.hasOwn(existing, name));
    const priorOrder = Array.isArray(week.liftOrder?.[d]) ? week.liftOrder[d] : Object.keys(existing);
    const retained = priorOrder.filter((name) =>
      Object.hasOwn(existing, name) && !orderedBlueprint.includes(name));
    for (const name of Object.keys(existing)) {
      if (!orderedBlueprint.includes(name) && !retained.includes(name)) retained.push(name);
    }
    week.liftOrder[d] = [...orderedBlueprint, ...retained];
  });
}

// ==========================================
// CLOUD PERSISTENCE
// ==========================================
//
// recomputeLoadMetrics() rebuilds the full daily CTL/ATL timeline (Date math +
// sort over every logged day) — far too heavy to run on every keystroke-save.
// It only depends on per-day RPE/duration, so we memoise on a cheap signature
// of exactly those fields and skip the rebuild when nothing relevant changed.
let _loadSig = null;
let _loadCache = { atl: 0, ctl: 0 };

function loadMetricsSignature(state) {
  const parts = [state.weekStartedAt || '', state.currentWeek || '', localDayKey(new Date()) || ''];
  const weeks = state.weeks || {};
  for (const wk of Object.keys(weeks)) {
    const wd = weeks[wk];
    if (!wd) continue;
    parts.push(JSON.stringify([wk, wd.sessionId, wd.activationId, wd.programId, wd.recordingId, wd.attachedRecordingId, wd.dates]));
    for (const d of DEFAULT_DAYS) {
      const gr = wd.gymRpe?.[d];
      const gt = wd.gymStats?.[d]?.time;
      const runSig = runSessionsForDay(wd, d)
        .map(run => `${run.sessionId || ''}:${run.rpe || ''}/${run.time || ''}/${run.localDate || ''}/${run.recordingId || ''}/${run.activityType || run.type || ''}`)
        .join(',');
      // Session RPE can fall back to the MEAN of per-set RPE/RIR when the
      // source has no session-level number, and an unrated failed set counts as
      // RPE 10. The memo must see all three fields, or toggling Failure leaves
      // stale ATL/CTL cached.
      const setRpeSig = Object.values(wd.lifts?.[d] || {})
        .flat()
        .filter((set) => isValidWorkingSet(set)
          && (set.rpe != null || set.rir != null || isFailedSet(set)))
        .map(set => `${set.rpe ?? ''}:${set.rir ?? ''}:${isFailedSet(set) ? 1 : 0}`)
        .join(',');
      if (gr || gt || runSig || setRpeSig) {
        parts.push(`${wk}${d}:${gr || ''}/${gt || ''}/${runSig}/${setRpeSig}`);
      }
    }
  }
  // Manual activities and standalone/imported recordings also contribute dated
  // sRPE load. Omitting them left ATL/CTL cached stale after logging, editing or
  // reclassifying a non-strength activity.
  const manuals = Array.isArray(state.manualActivities) ? state.manualActivities : [];
  for (const activity of manuals) {
    if (!activity) continue;
    parts.push(`m:${activity.id || ''}:${activity.localDate || ''}:${activity.activityType || ''}:${activity.durationSec ?? ''}:${activity.rpe ?? ''}:${activity.linkedRecordingId || ''}:${activity.activitySubtype || ''}`);
  }
  const recordings = state.activityRecordings && typeof state.activityRecordings === 'object' && !Array.isArray(state.activityRecordings)
    ? state.activityRecordings : {};
  for (const [id, recording] of Object.entries(recordings)) {
    if (!recording || typeof recording !== 'object') continue;
    parts.push(`r:${id}:${recording.activityType || ''}:${recording.localDate || ''}:${recording.durationSec ?? ''}:${recording.elapsedSec ?? ''}:${recording.sessionRpe ?? recording.rpe ?? ''}:${recording.attachmentKind || ''}:${recording.activitySubtype || ''}:${recording.attachedWeekKey || ''}:${recording.attachedDay || ''}:${recording.linkedActivityId || ''}`);
  }
  return parts.join('|');
}

// Exported for the regression test that proves a failure toggle invalidates the
// memo. Production callers use memoizedLoadMetrics() below.
export { loadMetricsSignature };

function memoizedLoadMetrics(state) {
  const sig = loadMetricsSignature(state);
  if (sig === _loadSig) return _loadCache;
  _loadSig = sig;
  _loadCache = recomputeLoadMetrics(state);
  return _loadCache;
}

// Local-write coalescing. Serialising the entire appState to localStorage on
// every weight/rep keystroke is wasteful for large histories. High-frequency,
// low-criticality edits (typing) go through scheduleLocalSave() and coalesce
// into one write; critical events (set complete, finish, run save) still call
// saveStateToLocalStorage() for an immediate write. A debounced flush always
// serialises the CURRENT appState, so it can never persist stale data.
let _localTimer = null;
let _localPending = false;
let _persistenceSuspended = false;
const LOCAL_DEBOUNCE_MS = 400;
// Dev instrumentation: set localStorage.openhybridPersistDebug='1' to log slow writes.
let _persistDebug = false;
try { _persistDebug = typeof localStorage !== 'undefined' && localStorage.getItem('openhybridPersistDebug') === '1'; } catch { /* ignore */ }
const PERSIST_WARN_MS = 16; // one frame budget

// ---- Split-storage runtime state (archived weeks + activity recordings) ----
let _sliceReady = false;
let _sliceFallback = false;
let _sliceToken = null;
let _persistedArchivedRefs = new Map();
let _persistedRecordingRefs = new Map();
let _lastCommittedCompactJson = null;
let _lastCommittedWasSplit = false;
let _sliceFlushPromise = null;
let _rollbackEventScheduled = false;
let _committedSplitRoot = null; // { absent:true } | { token, countsSig } | { invalid:true }
let _storageConflictNotified = false;
let _splitConflictDetected = false;

function _now() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

function _readSplitRootSignature(storage = _defaultStorage()) {
  if (!storage) return { ok: false, reason: 'storage-unavailable' };
  let raw;
  try { raw = storage.getItem(STORAGE_KEY); } catch { return { ok: false, reason: 'storage-read-failed' }; }
  if (!raw) return { ok: true, absent: true };
  try {
    const parsed = JSON.parse(raw);
    if (!isSplitSnapshot(parsed) || !isValidSliceCounts(parsed[STORAGE_SLICE_COUNTS_KEY])) {
      return { ok: false, reason: 'root-invalid' };
    }
    return {
      ok: true,
      absent: false,
      token: parsed[STORAGE_SLICE_TOKEN_KEY],
      countsSig: JSON.stringify(parsed[STORAGE_SLICE_COUNTS_KEY]),
    };
  } catch {
    return { ok: false, reason: 'root-unreadable' };
  }
}

function _captureCommittedSplitRoot(storage = _defaultStorage()) {
  const sig = _readSplitRootSignature(storage);
  if (!sig.ok) { _committedSplitRoot = { invalid: true }; return; }
  _committedSplitRoot = sig.absent
    ? { absent: true }
    : { token: sig.token, countsSig: sig.countsSig };
}

function _splitRootMatchesCommitted(storage = _defaultStorage()) {
  if (!_committedSplitRoot) return true;
  const sig = _readSplitRootSignature(storage);
  if (!sig.ok) return false;
  if (_committedSplitRoot.absent) return !!sig.absent;
  if (sig.absent || _committedSplitRoot.invalid) return false;
  return sig.token === _committedSplitRoot.token && sig.countsSig === _committedSplitRoot.countsSig;
}

function _currentRootToken(storage = _defaultStorage()) {
  const sig = _readSplitRootSignature(storage);
  return sig.ok && !sig.absent ? sig.token : null;
}

function _handleSplitConflict() {
  _splitConflictDetected = true;
  _persistenceSuspended = true;
  suppressSuccessToastsUntilNextTurn();
  if (!_storageConflictNotified) {
    _storageConflictNotified = true;
    if (typeof document !== 'undefined') {
      showToast('Training data changed in another tab — reload to continue with the latest data.', true);
    }
  }
  _restoreCommittedLiveState({ keepSlices: true });
  _emitRollbackReconcile('split-storage-conflict');
  return false;
}

// One honest warning per failure streak: a full localStorage must never look
// like a successful save.
let _storageFailureNotified = false;
function _notifyStorageFailure(mirrored = false) {
  if (_storageFailureNotified) return;
  _storageFailureNotified = true;
  suppressSuccessToastsUntilNextTurn();
  if (typeof document === 'undefined') return;
  showToast(
    mirrored
      ? 'Device storage is full — this change was saved in the app’s private mirror.'
      : 'Device storage is full — this change was not saved. Export a backup now or free some space.',
    true,
  );
}

function _backupSnapshotToken(storage = _defaultStorage()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY + '_backup');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return splitSnapshotToken(parsed);
  } catch { return null; }
}

function _syncPersistedSliceRefs() {
  _persistedArchivedRefs = new Map();
  const weeks = appState?.weeks && typeof appState.weeks === 'object' ? appState.weeks : {};
  for (const [key, value] of Object.entries(weeks)) {
    if (isArchivedWeekKey(key)) _persistedArchivedRefs.set(key, value);
  }
  _persistedRecordingRefs = new Map();
  const recordings = appState?.activityRecordings && typeof appState.activityRecordings === 'object'
    ? appState.activityRecordings : {};
  for (const [id, value] of Object.entries(recordings)) {
    if (value && typeof value === 'object' && typeof value.id === 'string') _persistedRecordingRefs.set(id, value);
  }
}

function _collectSliceChanges() {
  const currentArchived = new Map();
  const weeks = appState?.weeks && typeof appState.weeks === 'object' ? appState.weeks : {};
  for (const [key, value] of Object.entries(weeks)) {
    if (isArchivedWeekKey(key)) currentArchived.set(key, value);
  }
  const currentRecordings = new Map();
  const recordings = appState?.activityRecordings && typeof appState.activityRecordings === 'object'
    ? appState.activityRecordings : {};
  for (const [id, value] of Object.entries(recordings)) {
    if (value && typeof value === 'object' && typeof value.id === 'string') currentRecordings.set(id, value);
  }
  const dirty = peekSliceDirty();
  const archiveUpserts = {};
  const archiveDeletes = [];
  const archiveKeys = new Set([
    ..._persistedArchivedRefs.keys(), ...currentArchived.keys(),
    ...(dirty.archivesAll ? currentArchived.keys() : []),
    ...(dirty.archiveKeys || []),
  ]);
  for (const key of archiveKeys) {
    const had = _persistedArchivedRefs.has(key);
    const has = currentArchived.has(key);
    const changed = had !== has || (had && _persistedArchivedRefs.get(key) !== currentArchived.get(key));
    if (!changed && !dirty.archivesAll && !(dirty.archiveKeys || []).includes(key)) continue;
    if (has) archiveUpserts[key] = currentArchived.get(key);
    else if (had) archiveDeletes.push(key);
  }
  const recordingUpserts = {};
  const recordingDeletes = [];
  const recordingIds = new Set([
    ..._persistedRecordingRefs.keys(), ...currentRecordings.keys(),
    ...(dirty.recordings ? currentRecordings.keys() : []),
  ]);
  for (const id of recordingIds) {
    const had = _persistedRecordingRefs.has(id);
    const has = currentRecordings.has(id);
    const changed = had !== has || (had && _persistedRecordingRefs.get(id) !== currentRecordings.get(id));
    if (!changed && !dirty.recordings) continue;
    if (has) recordingUpserts[id] = currentRecordings.get(id);
    else if (had) recordingDeletes.push(id);
  }
  return { archiveUpserts, archiveDeletes, recordingUpserts, recordingDeletes };
}

function _hasSliceChanges(changes) {
  return !!changes && (
    Object.keys(changes.archiveUpserts).length > 0
    || changes.archiveDeletes.length > 0
    || Object.keys(changes.recordingUpserts).length > 0
    || changes.recordingDeletes.length > 0
  );
}

function _restoreCommittedLiveState({ keepSlices = true } = {}) {
  if (!_lastCommittedCompactJson) return false;
  let snapshot;
  try { snapshot = JSON.parse(_lastCommittedCompactJson); }
  catch { return false; }
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return false;
  if (!_lastCommittedWasSplit) {
    // Legacy fallback snapshot contains the whole state document.
    for (const key of Object.keys(appState)) { try { delete appState[key]; } catch { /* ignore */ } }
    safeAssignOwn(appState, snapshot);
    return true;
  }
  const archived = {};
  if (keepSlices) {
    const weeks = appState?.weeks && typeof appState.weeks === 'object' ? appState.weeks : {};
    for (const [key, value] of Object.entries(weeks)) {
      if (isArchivedWeekKey(key)) archived[key] = value;
    }
  }
  const recordings = keepSlices && appState?.activityRecordings && typeof appState.activityRecordings === 'object'
    ? appState.activityRecordings : {};
  for (const key of Object.keys(appState)) { try { delete appState[key]; } catch { /* ignore */ } }
  safeAssignOwn(appState, snapshot);
  appState.weeks = { ...(snapshot.weeks && typeof snapshot.weeks === 'object' ? snapshot.weeks : {}), ...archived };
  appState.activityRecordings = recordings;
  // Rest rating holds the exact committed row object; the snapshot rebuild
  // replaces row identities, so rebind by stable identity/signature before any
  // renderer can mistake a rollback for a deleted source.
  try { rebindRestSourceRow(appState); } catch { /* timer module unavailable */ }
  return true;
}

function _emitRollbackReconcile(reason) {
  if (typeof document === 'undefined') return;
  if (_rollbackEventScheduled) return;
  _rollbackEventScheduled = true;
  setTimeout(() => {
    _rollbackEventScheduled = false;
    try {
      document.dispatchEvent(new CustomEvent('app:state-save-failed', { detail: { reason } }));
    } catch { /* ignore */ }
  }, 0);
}

async function _reloadSlicesIntoStateFromToken() {
  if (!_sliceToken) return false;
  const slices = await readTokenSlices(_sliceToken);
  if (!slices.ok) return false;
  const weeks = appState?.weeks && typeof appState.weeks === 'object' ? { ...appState.weeks } : {};
  for (const key of Object.keys(weeks)) if (isArchivedWeekKey(key)) delete weeks[key];
  for (const [key, value] of Object.entries(slices.archivedWeeks)) weeks[key] = value;
  appState.weeks = weeks;
  appState.activityRecordings = { ...slices.recordings };
  _syncPersistedSliceRefs();
  return true;
}

async function _rollbackCommittedSliceChanges(flushResult) {
  if (!flushResult || !flushResult.token || !flushResult.previous || !flushResult.changes) return;
  const { token, previous, changes } = flushResult;
  const reverse = {
    archiveUpserts: previous.archivedWeeks,
    archiveDeletes: Object.keys(changes.archiveUpserts).filter((key) => !(key in previous.archivedWeeks)),
    recordingUpserts: previous.recordings,
    recordingDeletes: Object.keys(changes.recordingUpserts).filter((id) => !(id in previous.recordings)),
  };
  await updateTokenSlices(token, reverse);
  _restoreCommittedLiveState({ keepSlices: false });
  await _reloadSlicesIntoStateFromToken();
  clearSliceDirty();
}

async function _flushSliceChanges(changes) {
  if (!_sliceReady || _sliceFallback || !_sliceToken || !_hasSliceChanges(changes)) {
    clearSliceDirty();
    return { ok: true, noop: true };
  }
  const token = _sliceToken;
  const dirtyGeneration = peekSliceDirty().generation;
  const previous = await readSliceRows(token, {
    archiveKeys: [...Object.keys(changes.archiveUpserts), ...changes.archiveDeletes],
    recordingIds: [...Object.keys(changes.recordingUpserts), ...changes.recordingDeletes],
  });
  if (!previous.ok) return { ok: false, reason: 'slice-previous-read' };
  const result = await updateTokenSlices(token, changes);
  if (!result.ok) return { ok: false, reason: 'slice-write' };
  // Advance persisted refs only to what THIS transaction wrote. A rapid next
  // mutation may have landed during the await; it must stay distinguishable as
  // an unpersisted change for the queued save.
  for (const key of changes.archiveDeletes) _persistedArchivedRefs.delete(key);
  for (const [key, value] of Object.entries(changes.archiveUpserts)) _persistedArchivedRefs.set(key, value);
  for (const id of changes.recordingDeletes) _persistedRecordingRefs.delete(id);
  for (const [id, value] of Object.entries(changes.recordingUpserts)) _persistedRecordingRefs.set(id, value);
  clearSliceDirtyIfGeneration(dirtyGeneration);
  return { ok: true, previous, changes, token };
}

async function _handleFailedSlicePersist(reason = 'slice-write') {
  // Read the committed token first, then restore the committed live document
  // and reattach those committed slices. (Restoring after reloading used to
  // wipe the archived weeks/recordings with the live-only baseline snapshot.)
  const committed = _sliceToken ? await readTokenSlices(_sliceToken) : { ok: false };
  const fallbackArchived = {};
  const weeksNow = appState?.weeks && typeof appState.weeks === 'object' ? appState.weeks : {};
  for (const [key, value] of Object.entries(weeksNow)) {
    if (isArchivedWeekKey(key)) fallbackArchived[key] = value;
  }
  const fallbackRecordings = appState?.activityRecordings && typeof appState.activityRecordings === 'object'
    ? { ...appState.activityRecordings } : {};
  _restoreCommittedLiveState({ keepSlices: false });
  const archivedSource = committed?.ok ? committed.archivedWeeks : fallbackArchived;
  const recordingsSource = committed?.ok ? committed.recordings : fallbackRecordings;
  const weeks = appState?.weeks && typeof appState.weeks === 'object' ? { ...appState.weeks } : {};
  for (const [key, value] of Object.entries(archivedSource || {})) {
    if (isArchivedWeekKey(key)) weeks[key] = value;
  }
  appState.weeks = weeks;
  appState.activityRecordings = { ...(recordingsSource || {}) };
  _syncPersistedSliceRefs();
  clearSliceDirty();
  _notifyStorageFailure(false);
  _emitRollbackReconcile(reason);
}

// Import/reset are destructive writes that replace or remove the local key. A
// debounced flush or a pagehide during their reload window would otherwise write
// the OLD in-memory state back over the new bytes. Cancel the pending timer
// before the write, and suspend persistence entirely for a reset.
export function cancelPendingLocalSave() {
  if (_localTimer) { clearTimeout(_localTimer); _localTimer = null; }
  _localPending = false;
}

export function setPersistenceSuspended(suspended) {
  _persistenceSuspended = !!suspended;
  if (_persistenceSuspended) cancelPendingLocalSave();
}

// The one place that actually serialises + writes local state. Cancels any
// pending debounce (it just wrote the latest), recomputes memoized load metrics,
// and — in dev — warns when a single write blows the frame budget. On failure it
// restores the last committed state immediately and schedules a DOM reconcile.
function writeLocalNow({
  requireLocal = false, notifyFailure = true, allowPendingSlices = false, handleFailure = true,
} = {}) {
  if (_persistenceSuspended) return false;
  markDashboardStateChanged(appState);
  if (!requireLocal) cancelPendingLocalSave();
  // Do not turn boot's empty defaults into a "returning" local profile while
  // the recovery welcome is waiting. A JSON restore writes its real data
  // directly or releases this gate; deliberate onboarding completion does too.
  if (isRecoveryGatePending()) return false;
  if (_sliceReady && !_sliceFallback && _sliceToken && !allowPendingSlices) {
    const pendingChanges = _collectSliceChanges();
    if (_hasSliceChanges(pendingChanges)) {
      // A dirty slice mutation escaped the awaited save path (e.g., pagehide).
      // Order slices before the compact snapshot; never write a mismatched pair.
      void saveStateToLocalStorage(true, { requireLocal, notifyFailure });
      return false;
    }
  }
  appState.loadMetrics = memoizedLoadMetrics(appState);
  const t0 = _persistDebug ? _now() : 0;
  const splitActive = _sliceReady && !_sliceFallback && !!_sliceToken;
  if (splitActive && !_splitRootMatchesCommitted()) {
    return _handleSplitConflict();
  }
  const json = splitActive
    ? JSON.stringify(buildCompactSnapshot(appState, { token: _sliceToken }))
    : JSON.stringify(appState);
  const liveBaselineJson = splitActive
    ? JSON.stringify(buildCompactSnapshot(appState, { token: null }))
    : json;
  const savedAt = new Date().toISOString();
  const mirrorOn = mirrorSupported();
  let saved = false;
  try {
    localStorage.setItem(STORAGE_KEY, json);
    // Only the Android build has a mirror to compare against; browser/PWA
    // builds keep their single-write budget.
    if (mirrorOn) {
      try { localStorage.setItem(SAVED_AT_KEY, savedAt); } catch { /* tie-breaker only */ }
    }
    saved = true;
  } catch (e) {
    // Large-history quota recovery: `exerciseStats` and `loadMetrics` are
    // derived caches rebuilt from logged sets on every load. If the full state
    // is too large for localStorage (for example a browser without IndexedDB
    // slice support), persist the same records without those caches rather than
    // rejecting a valid workout save. User data is never dropped here.
    const quotaError = !splitActive && (
      String((/** @type {any} */ (e))?.name || '') === 'QuotaExceededError'
      || /quota/i.test(String((/** @type {any} */ (e))?.message || ''))
    );
    if (quotaError) {
      try {
        const trimmed = { ...appState };
        delete trimmed.exerciseStats;
        delete trimmed.loadMetrics;
        const trimmedJson = JSON.stringify(trimmed);
        if (trimmedJson.length < json.length) {
          localStorage.setItem(STORAGE_KEY, trimmedJson);
          if (mirrorOn) {
            try { localStorage.setItem(SAVED_AT_KEY, savedAt); } catch { /* tie-breaker only */ }
          }
          saved = true;
        }
      } catch { /* fall through to the honest failure path */ }
    }
    if (!saved) console.error('Failed to save state locally:', e);
  }
  if (!saved) {
    suppressSuccessToastsUntilNextTurn();
    if (handleFailure) {
      if (notifyFailure) _notifyStorageFailure(false);
      // Restore the last committed document into the existing appState object so
      // memory, persisted storage and the next render all describe the same truth.
      _restoreCommittedLiveState({ keepSlices: true });
      _emitRollbackReconcile('local-save-failed');
    }
    if (_persistDebug) {
      const dt = _now() - t0;
      if (dt > PERSIST_WARN_MS) console.warn(`[persist] failed local write ${dt.toFixed(1)}ms`);
    }
    return false;
  }
  _storageFailureNotified = false;
  _lastCommittedCompactJson = liveBaselineJson;
  _lastCommittedWasSplit = splitActive;
  if (splitActive) _captureCommittedSplitRoot();
  else _committedSplitRoot = null;
  if (requireLocal) cancelPendingLocalSave();
  // Android app-private mirror receives the FULL state (all archived weeks and
  // recording metadata) even when localStorage stores a compact split snapshot,
  // so WebView storage eviction/corruption still recovers complete history.
  if (mirrorOn) {
    const mirrorJson = splitActive ? JSON.stringify(appState) : json;
    void writeMirror(mirrorJson);
  }
  if (_persistDebug) {
    const dt = _now() - t0;
    if (dt > PERSIST_WARN_MS) console.warn(`[persist] local write ${dt.toFixed(1)}ms (state ~${json.length} bytes)`);
  }
  return saved;
}

// Debounced local persist for rapid, non-critical edits (typing weight/reps).
// Coalesces a burst of keystrokes into a single serialize. Crash safety:
// critical actions never use this path, and flushLocalSave() runs on
// pagehide/visibilitychange so a backgrounded app persists the last keystroke.
export function scheduleLocalSave() {
  markDashboardStateChanged(appState);
  _localPending = true;
  if (!_localTimer) {
    _localTimer = setTimeout(() => { _localTimer = null; if (_localPending) writeLocalNow(); }, LOCAL_DEBOUNCE_MS);
  }
}

/** True when a debounced local write has not been serialised yet. */
export function hasPendingLocalSave() {
  return _localPending || _localTimer != null;
}

// Force any pending debounced LOCAL write to happen now (before unload/reads).
export function flushLocalSave() {
  if (_localPending || _localTimer) return writeLocalNow();
  return false;
}

if (typeof window !== 'undefined') {
  // Never lose the last debounced local write when the app is backgrounded or
  // killed. There is no cloud copy to flush to any more.
  window.addEventListener('pagehide', flushLocalSave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushLocalSave(); });
}

export async function saveStateToLocalStorage(suppressToast = false, options = {}) {
  if (_persistenceSuspended) return false;
  markDashboardStateChanged(appState);
  if (_sliceReady && !_sliceFallback && _sliceToken && !_splitRootMatchesCommitted()) {
    return _handleSplitConflict();
  }
  if (_sliceReady && !_sliceFallback && _sliceToken) {
    // Serialise dirty slice writes; handle a concurrent flush without
    // overwriting newer committed changes.
    while (_sliceFlushPromise) {
      try { await _sliceFlushPromise; } catch { /* previous caller handles its own failure */ }
    }
    if (!_splitRootMatchesCommitted()) return _handleSplitConflict();
    const changes = _collectSliceChanges();
    if (_hasSliceChanges(changes)) {
      const task = (async () => {
        const flush = await _flushSliceChanges(changes);
        if (!flush.ok) {
          await _handleFailedSlicePersist(flush.reason || 'slice-write');
          return false;
        }
        // Another tab may have committed a newer generation while the slice
        // transaction was in flight. Roll back best-effort and never write the
        // stale compact root over its newer one.
        if (!_splitRootMatchesCommitted()) {
          await _rollbackCommittedSliceChanges(flush).catch(() => {});
          return _handleSplitConflict();
        }
        // Newer synchronous mutations may have landed while the slice
        // transaction was in flight; allow this compact write to reflect the
        // current live state (its queued slice save will follow independently).
        const saved = writeLocalNow({ ...options, allowPendingSlices: true, handleFailure: false });
        if (!saved) {
          if (_splitConflictDetected) return false;
          suppressSuccessToastsUntilNextTurn();
          _notifyStorageFailure(false);
          await _rollbackCommittedSliceChanges(flush);
          _emitRollbackReconcile('slice-save-failed');
          return false;
        }
        return true;
      })();
      _sliceFlushPromise = task.then(() => undefined, () => undefined).finally(() => { _sliceFlushPromise = null; });
      const savedLocally = await task;
      if (!suppressToast && savedLocally) showToast('Saved on this device ✓');
      return savedLocally;
    }
  }
  // Critical/explicit save: write local immediately (also cancels any pending
  // debounced local write, since we just persisted the latest state).
  const savedLocally = writeLocalNow(options);
  if (!suppressToast && savedLocally) showToast('Saved on this device ✓');
  return savedLocally;
}


async function _adoptExistingSplitRoot(raw) {
  const parsed = JSON.parse(raw);
  if (!isSplitSnapshot(parsed)) return false;
  const token = splitSnapshotToken(parsed);
  const slices = await readTokenSlices(token);
  if (!slices.ok) return false;
  const counts = sliceCountsMatchMarker(parsed, slices);
  if (!counts.ok) return false;
  const adopted = materializeStateFromSlices(parsed, slices);
  adopted._hadStoredState = true;
  setAppState(adopted);
  _sliceToken = token;
  _sliceReady = true;
  _sliceFallback = false;
  _lastCommittedCompactJson = JSON.stringify(buildCompactSnapshot(adopted, { token: null }));
  _lastCommittedWasSplit = true;
  _syncPersistedSliceRefs();
  _captureCommittedSplitRoot();
  return true;
}

async function _finalizeSplitStorageOnBootUnlocked({ legacyNeedsSplit, splitTokenLoaded, rootExtras = null, bootRootRaw = null, sweepOrphans = true }) {
  // Another tab may have committed while this boot read localStorage. Adopt a
  // valid newer split generation instead of overwriting it or deleting slices.
  if (typeof localStorage !== 'undefined') {
    const reloadRequired = () => {
      const error = { reloadRequired: true };
      if (typeof document !== 'undefined') showMigrationRecovery(error, document, () => location.reload());
      return error;
    };
    let currentRaw = null;
    try { currentRaw = localStorage.getItem(STORAGE_KEY); } catch { currentRaw = bootRootRaw; }
    if (currentRaw !== bootRootRaw) {
      if (currentRaw && await _adoptExistingSplitRoot(currentRaw)) return;
      throw reloadRequired();
    }
    // Raw equality is not enough: the early read happened before this lock.
    // Compare the committed token so a legacy boot whose early read preceded
    // another tab's migration adopts that generation instead of migrating a
    // second time (two migrations would race their token cleanup and could
    // delete every committed token's slices).
    let currentToken = null;
    if (currentRaw) {
      try { currentToken = splitSnapshotToken(JSON.parse(currentRaw)); } catch { currentToken = null; }
    }
    const rootDecision = splitBootRootAction({ currentToken, loadedToken: splitTokenLoaded });
    if (rootDecision === 'adopt') {
      if (await _adoptExistingSplitRoot(currentRaw)) return;
      throw reloadRequired();
    }
    if (rootDecision === 'reload') {
      // The split generation loaded before the lock was replaced or reset by
      // another tab; fail closed instead of reviving its stale slices.
      throw reloadRequired();
    }
  }
  _persistedArchivedRefs = new Map();
  _persistedRecordingRefs = new Map();
  clearSliceDirty();
  const hasIDB = typeof indexedDB !== 'undefined';
  if (!hasIDB) {
    // No IndexedDB (unit/legacy environment): keep the legacy full-state path.
    _sliceReady = false;
    _sliceFallback = true;
    _sliceToken = null;
    _lastCommittedCompactJson = JSON.stringify(appState);
    _lastCommittedWasSplit = false;
    _committedSplitRoot = null;
    return;
  }
  if (legacyNeedsSplit) {
    const token = mintSliceToken();
    const slices = splitStateSlices(appState);
    const written = await writeTokenSlices(token, slices);
    if (!written.ok) {
      // Never replace the legacy full localStorage document if slice persistence
      // failed. Keep the existing full-write path working until a retry succeeds.
      console.warn('Split-storage migration could not save archived history; keeping full local state.');
      _sliceReady = false;
      _sliceFallback = true;
      _sliceToken = null;
      _lastCommittedCompactJson = JSON.stringify(appState);
      _lastCommittedWasSplit = false;
      _committedSplitRoot = null;
      _syncPersistedSliceRefs();
      return;
    }
    const compact = buildCompactSnapshot(appState, { token });
    const compactJson = JSON.stringify(compact);
    try {
      localStorage.setItem(STORAGE_KEY, compactJson);
    } catch (error) {
      // Verified slices exist under the new token, but compact snapshot did not
      // land: keep legacy bytes untouched and retry on the next boot, removing
      // the uncommitted orphan token.
      console.warn('Split-storage migration could not replace the compact local snapshot:', error);
      if (sweepOrphans) {
        const keeps = [];
        const rootToken = _currentRootToken();
        if (rootToken) keeps.push(rootToken);
        const backupToken = _backupSnapshotToken();
        if (backupToken) keeps.push(backupToken);
        await cleanupTokensExcept(keeps);
      } else {
        // No cross-tab mutex: delete only this tab's unreferenced token. A
        // concurrent tab may already have committed another root.
        await deleteTokenSlices(token);
      }
      _sliceReady = false;
      _sliceFallback = true;
      _sliceToken = null;
      _lastCommittedCompactJson = JSON.stringify(appState);
      _lastCommittedWasSplit = false;
      _committedSplitRoot = null;
      _syncPersistedSliceRefs();
      return;
    }
    _sliceToken = token;
    _sliceReady = true;
    _sliceFallback = false;
    _lastCommittedCompactJson = JSON.stringify(buildCompactSnapshot(appState, { token: null }));
    _lastCommittedWasSplit = true;
    _syncPersistedSliceRefs();
    _captureCommittedSplitRoot();
    if (sweepOrphans) {
      const keeps = [token];
      const rootToken = _currentRootToken();
      if (rootToken) keeps.push(rootToken);
      const backupToken = _backupSnapshotToken();
      if (backupToken) keeps.push(backupToken);
      await cleanupTokensExcept(keeps);
    }
    return;
  }
  if (splitTokenLoaded) {
    if (rootExtras && rootExtras.count > 0) {
      // Merge older cached-client root additions into the token before the
      // compact snapshot drops them, then rewrite the marker counts. Verify the
      // merge read-back; on failure keep the legacy full-write path so no data
      // is dropped.
      const merged = await updateTokenSlices(splitTokenLoaded, {
        archiveUpserts: rootExtras.archivedWeeks,
        recordingUpserts: rootExtras.recordings,
      });
      const readBack = merged.ok ? await readTokenSlices(splitTokenLoaded) : { ok: false };
      if (!merged.ok || !readBack.ok) {
        console.warn('Split-storage root additions could not be merged; keeping full local state.');
        _sliceReady = false;
        _sliceFallback = true;
        _sliceToken = null;
        _lastCommittedCompactJson = JSON.stringify(appState);
        _lastCommittedWasSplit = false;
        _committedSplitRoot = null;
        _syncPersistedSliceRefs();
        return;
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(buildCompactSnapshot(appState, { token: splitTokenLoaded })));
      } catch (error) {
        console.warn('Split-storage marker update could not be written:', error);
        _sliceReady = false;
        _sliceFallback = true;
        _sliceToken = null;
        _lastCommittedCompactJson = JSON.stringify(appState);
        _lastCommittedWasSplit = false;
        _committedSplitRoot = null;
        _syncPersistedSliceRefs();
        return;
      }
    }
    _sliceToken = splitTokenLoaded;
    _sliceReady = true;
    _sliceFallback = false;
    _lastCommittedCompactJson = JSON.stringify(buildCompactSnapshot(appState, { token: null }));
    _lastCommittedWasSplit = true;
    _syncPersistedSliceRefs();
    _captureCommittedSplitRoot();
    if (sweepOrphans) {
      const keeps = [splitTokenLoaded];
      const rootToken = _currentRootToken();
      if (rootToken) keeps.push(rootToken);
      const backupToken = _backupSnapshotToken();
      if (backupToken) keeps.push(backupToken);
      await cleanupTokensExcept(keeps);
    }
    return;
  }
  // Brand-new install: mint a token now; the first save/later import persists it.
  _sliceToken = mintSliceToken();
  _sliceReady = true;
  _sliceFallback = false;
  _lastCommittedCompactJson = JSON.stringify(buildCompactSnapshot(appState, { token: null }));
  _lastCommittedWasSplit = true;
  _syncPersistedSliceRefs();
  _captureCommittedSplitRoot();
  if (sweepOrphans) {
    const keeps = [_sliceToken];
    const rootToken = _currentRootToken();
    if (rootToken) keeps.push(rootToken);
    const backupToken = _backupSnapshotToken();
    if (backupToken) keeps.push(backupToken);
    await cleanupTokensExcept(keeps);
  }
}

function _withSplitStorageLock(run) {
  const locks = typeof navigator !== 'undefined' && navigator.locks
    && typeof navigator.locks.request === 'function' ? navigator.locks : null;
  if (locks) {
    return locks.request('openhybrid-split-storage', { mode: 'exclusive' }, () => run(true));
  }
  // Without Web Locks there is no cross-tab mutex. Every commit still writes a
  // complete verified token before the compact root changes and stale tabs
  // still refuse conflicting saves, so a lock-less boot/commit is data-safe as
  // long as it does not sweep other token generations that a concurrent tab
  // may be committing. Skip destructive cleanup; orphan rows are swept on a
  // future lock-capable boot.
  return run(false);
}

/** Serialize orphan-token cleanup with boot/import commits and keep live roots. */
async function _cleanupSplitTokens(keepTokens = [], storage = _defaultStorage()) {
  return _withSplitStorageLock((locked) => {
    if (!locked) return { ok: true, removed: 0, skipped: true };
    const keeps = [...keepTokens];
    const rootToken = _currentRootToken(storage);
    if (rootToken) keeps.push(rootToken);
    const backupToken = _backupSnapshotToken(storage);
    if (backupToken) keeps.push(backupToken);
    return cleanupTokensExcept(keeps);
  });
}

async function _finalizeSplitStorageOnBoot(options) {
  return _withSplitStorageLock((locked) => _finalizeSplitStorageOnBootUnlocked({ ...options, sweepOrphans: locked }));
}

export async function pullEngineDataFromStorage() {
  beginRecoveryGate();
  let localData = null;
  let rawLocal = null;
  // The Android shell's private mirror is the durable copy when WebView
  // storage was cleared, is corrupt, or failed a quota write. It only wins if
  // it is newer than localStorage; the browser path no-ops.
  // Read and parse the local blob FIRST. The mirror restore below writes its copy
  // over localStorage, so parsing afterwards destroyed an unreadable blob before
  // it could be quarantined (no _corrupt copy, no recovery screen, no signal).
  let corruptRaw = null;
  let corruptDetected = false;
  let splitTokenLoaded = null;
  let splitLoadError = null;
  let legacyNeedsSplit = false;
  let splitRootExtrasData = null;
  try {
    rawLocal = localStorage.getItem(STORAGE_KEY);
    if (rawLocal !== null && !String(rawLocal).trim()) {
      throw new SyntaxError('Saved state is empty.');
    }
    if (rawLocal) {
      const parsed = JSON.parse(rawLocal);
      if (isSplitSnapshot(parsed) || hasSplitStorageMarkers(parsed)) {
        if (!isSplitSnapshot(parsed)) {
          splitLoadError = { reason: 'split-snapshot-invalid' };
        } else {
          const token = splitSnapshotToken(parsed);
          const slices = await readTokenSlices(token);
          if (!slices.ok) {
            splitLoadError = { reason: 'slice-read-failed' };
          } else {
            const counts = sliceCountsMatchMarker(parsed, slices);
            if (!counts.ok) {
              splitLoadError = { reason: counts.reason || 'slice-count-mismatch', counts };
            } else {
              localData = materializeStateFromSlices(parsed, slices);
              splitTokenLoaded = token;
              const rootExtras = splitRootExtras(parsed);
              if (rootExtras.count > 0) splitRootExtrasData = rootExtras;
            }
          }
        }
      } else {
        stripStorageMarkers(parsed);
        localData = parsed;
        legacyNeedsSplit = true;
      }
    }
  } catch (e) {
    corruptDetected = true;
    corruptRaw = rawLocal;
    preserveCorruptState(localStorage, STORAGE_KEY, rawLocal);
    console.error('Failed to parse local storage:', e);
  }
  let mirrorRestore = null;
  try {
    mirrorRestore = await restoreStateMirror({
      storage: _defaultStorage(),
      stateKey: STORAGE_KEY,
      savedAtKey: SAVED_AT_KEY,
    });
  } catch (e) {
    console.warn('State mirror restore failed:', e);
  }
  if (mirrorRestore && mirrorRestore.restored && mirrorRestore.state) {
    localData = mirrorRestore.state;
    stripStorageMarkers(localData);
    rawLocal = JSON.stringify(localData);
    splitTokenLoaded = null;
    splitLoadError = null;
    legacyNeedsSplit = true;
    console.info('Restored app state from the Android private mirror.');
  }
  // No readable local copy and no valid mirror: stop before onboarding or any
  // convenience save can overwrite bytes that may still be recoverable. This
  // includes an Android mirror that exists but fails additive validation: it
  // may still hold recoverable history, so show the recovery gate instead of
  // treating the device as a fresh install or overwriting the mirror copy.
  const invalidMirrorNeedsRecovery = !localData
    && mirrorRestore && !mirrorRestore.restored
    && mirrorRestore.reason === 'mirror-invalid' && !!mirrorRestore.raw;
  if ((corruptDetected || invalidMirrorNeedsRecovery) && !(mirrorRestore && mirrorRestore.restored && mirrorRestore.state)) {
    if (typeof document !== 'undefined') {
      const mirrorRecoveryRaw = invalidMirrorNeedsRecovery ? mirrorRestore.raw : null;
      showMigrationRecovery({ corrupt: true }, document, () => location.reload(), {
        getRawState: () => recoveryRawState(_defaultStorage(), STORAGE_KEY) || mirrorRecoveryRaw,
        onStartFresh: () => {
          cancelPendingLocalSave();
          setPersistenceSuspended(true);
          try {
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem(STORAGE_KEY + '_corrupt');
            localStorage.removeItem(STORAGE_KEY + '_backup');
            localStorage.removeItem(SAVED_AT_KEY);
          } catch { /* recovery best-effort */ }
          clearMirror();
          location.reload();
        },
      });
    }
    throw new Error('The saved openHybrid data could not be read.');
  }

  if (splitLoadError && !localData) {
    const error = new Error('Long-history storage slices could not be loaded.');
    if (typeof document !== 'undefined') {
      showMigrationRecovery(error, document, () => location.reload(), {
        getRawState: () => recoveryRawState(_defaultStorage(), STORAGE_KEY),
      });
    }
    throw error;
  }

  const baseDefaults = {
    trainingMaxes: [],
    schemaVersion: 0, // 0 = legacy/unstamped; migrateState() upgrades + stamps on load
    currentWeek: '1', activeProgramId: 'hybrid_engine', weekStartedAt: null,
    weeks: {}, exerciseStats: {}, customExercises: [], customPrograms: [],
    activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    manualActivities: [], plannedActivityLinks: {},
    // ST9: metadata for the last successful manual JSON export. Not a setting.
    lastBackupAt: null,
    // Presentation-only: when the athlete last dismissed Home's backup nudge.
    // Root metadata beside lastBackupAt, never a setting.
    backupNudgeDismissedAt: null,
    routines: [], libraryFolders: [], bodyWeightLog: [], weekSchedule: {},
    weekScheduleMeta: {}, weekScheduleExtras: {}, planRevisions: {},
    thresholdPaceSeconds: null, deloadApplied: null, _deloadDismissedWeek: null,
    streakData: { current: 0, longest: 0, lastActivityDate: null },
    goalData: { milestones: [], completedCount: 0 },
    prGoals: {},
    // Additive athlete-dashboard goals (schema v24; legacy numeric prGoals above stay untouched).
    strengthGoals: [],
    loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: { connected: false, lastSync: null, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [], stepGoal: 10000, syncFields: { steps: true, restingHR: true, hrv: true, sleep: true }, fieldStatus: {} },
    garmin: defaultGarminState(),
    wellnessLog: [],
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
settings: { name: '', sex: null, studio3: defaultStudio3Prefs(), weightUnit: 'kg', distanceUnit: 'km', measurementUnit: 'cm', progressionIncrement: 2.5, progressionStrategy: 'double', progressionGoal: 'strength', recoveryAwareProgression: true, defaultBodyWeight: null, heightCm: null, birthDate: null, trainingStartDate: null, autoAdvanceWeek: true, theme: 'dark', reducedMotion: 'system', textSize: 'default', haptics: true, onboardingComplete: false, fitnessGoal: 'hybrid', weightGoal: 'maintain', fitnessLevel: 'intermediate', equipmentTier: 'gym', weekStartDay: 'mon', weeklyFrequency: 'some', sessionMinutes: 45, fastingDefault: 16, reminderTime: { hour: 7, minute: 30 }, notificationsEnabled: false, notifWeeklySummary: false, notifStreak: false, streakAlertTime: { hour: 20, minute: 0 }, notifMissedWorkout: false, notifFastingStage: true, activeWorkoutNotification: true, activeWorkoutSound: true, activeWorkoutLockScreen: 'summary', musclePriorities: {}, equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: true, pullupBar: true, bands: false, kettlebells: false, ezBar: false, treadmill: false, machine: false, smith: false, suspension: false, abWheel: false, sled: false, sandbag: false, erg: false }, bandWeights: { L: 10, M: 20, H: 30 }, equipmentProfiles: [], activeEquipmentProfileId: null, restPeriods: { ...DEFAULT_REST_TIERS }, restTimerEnabled: true, suppressFinalSetRest: true, restAlertSound: true, restAlertVolume: 0.4, restOverrides: {}, exercisePrefs: {}, favouriteExercises: {}, previousValuesScope: 'all', effortTrackingMode: 'rir', rateWarmupEffort: false, showPlateHints: false, autoWarmupRamp: false, keepAwake: true, livePR: true, hybridTraining: true, modules: {}, ui: {}, targetWeight: null, rateGoal: null, palette: 'midnight', avatarDataUrl: null, shareStudio: defaultShareStudioPrefs(), map: { mode: 'route', tileConsent: false, overlay: 'standard', tileTemplate: '' }, schedulePreferences: { scheduleType: 'fixed', preferredDays: [], unavailableDays: [], recoveryDays: [], rotatingOffset: 0, fixedCommitments: [] }, substitutions: { preferred: {}, excluded: {}, history: {} } },
    profileSections: { order: null, hidden: [] },
    dashboardTiles: { order: null, hidden: null },   // hidden:null = focused default set (R4)
    hybridScore: { history: [], xp: 0, lastRecordedDate: null },
    overtrainingAck: null,        // { sig, date } — acknowledged risk condition (R10)
    _overtrainingPushedDate: null,
    streakFreezes: { available: 1, used: [], earnedTier: 0 },   // R7 streak protection
  };

  // Always seed defaults so a brand-new install (no localData) still
  // has every top-level key — notably `settings`, which the schema-patch block
  // below dereferences. Settings is deep-merged so keys added in later versions
  // reach returning users instead of being shadowed by their stored object.
  if (localData && typeof localData === 'object') stripStorageMarkers(localData);
  appState = {
    ...baseDefaults,
    ...(localData || {}),
    settings: { ...baseDefaults.settings, ...(localData && localData.settings) },
  };

  // Whether this device had a real saved openHybrid blob when the app loaded. This is
  // the honest "returning user" signal for onboarding: a brand-new install has
  // none. It must be read here, before verifyWeekStorageSchema() seeds an empty
  // week scaffold — otherwise every fresh user looks like they already have data
  // and onboarding (and its provisional-Score reveal) never shows.
  appState._hadStoredState = localData != null;

  // Schema Patching
  // A saved profile with an explicit empty/missing active program is kept as
  // "no active plan" so a restored no-plan backup never silently activates the
  // default plan. A fresh install still gets the base default above.
  if (appState.activeProgramId === undefined) appState.activeProgramId = "hybrid_engine";
  if (!appState.exerciseStats) appState.exerciseStats = {};
  // `exerciseStats` is DERIVED from the logged sets, so rebuild it on load.
  // Without this it only refreshed when a set was ticked, so a workout deleted
  // (or an import replacing history) left the stale max standing until the next
  // time the athlete happened to log something — and the cockpit's PR gate
  // reads that max, so a deleted lift could keep suppressing real PRs.
  try {
    computeExercisePRs(appState, appState.exerciseStats);
  } catch (e) { console.warn('Could not rebuild exercise PRs on load:', e); }
  if (!appState.weeks) appState.weeks = {};
  if (!appState.activityTitles || typeof appState.activityTitles !== 'object' || Array.isArray(appState.activityTitles)) appState.activityTitles = {};
  if (!appState.activityRecordings || typeof appState.activityRecordings !== 'object' || Array.isArray(appState.activityRecordings)) appState.activityRecordings = {};
  if (!appState.activityTypeOverrides || typeof appState.activityTypeOverrides !== 'object' || Array.isArray(appState.activityTypeOverrides)) appState.activityTypeOverrides = {};
  if (!Array.isArray(appState.manualActivities)) appState.manualActivities = [];
  if (!appState.plannedActivityLinks || typeof appState.plannedActivityLinks !== 'object' || Array.isArray(appState.plannedActivityLinks)) appState.plannedActivityLinks = {};
  if (!appState.customExercises) appState.customExercises = [];
  if (!appState.customPrograms) appState.customPrograms = [];
  // Routine arrays are additive and independent of the program; this keeps
  // imports/backups from an older build readable before the migration stamps.
  ensureRoutines(appState);
  if (!appState.bodyWeightLog) appState.bodyWeightLog = [];
  if (!appState.weekSchedule || typeof appState.weekSchedule !== 'object' || Array.isArray(appState.weekSchedule)) appState.weekSchedule = {};
  if (!appState.weekScheduleMeta || typeof appState.weekScheduleMeta !== 'object' || Array.isArray(appState.weekScheduleMeta)) appState.weekScheduleMeta = {};
  if (!appState.weekScheduleExtras || typeof appState.weekScheduleExtras !== 'object' || Array.isArray(appState.weekScheduleExtras)) appState.weekScheduleExtras = {};
  if (!appState.planRevisions || typeof appState.planRevisions !== 'object' || Array.isArray(appState.planRevisions)) appState.planRevisions = {};
  if (appState.thresholdPaceSeconds === undefined) appState.thresholdPaceSeconds = null;
  if (appState.deloadApplied === undefined) appState.deloadApplied = null;
  if (!appState.streakData) appState.streakData = { current: 0, longest: 0, lastActivityDate: null };
  if (!appState.goalData) appState.goalData = { milestones: [], completedCount: 0 };
  if (!appState.loadMetrics) appState.loadMetrics = { atl: 0, ctl: 0 };
  if (!appState.healthConnect) appState.healthConnect = { connected: false, lastSync: null, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [], stepGoal: 10000, syncFields: { steps: true, restingHR: true, hrv: true, sleep: true }, fieldStatus: {} };
  if (!appState.garmin || typeof appState.garmin !== 'object' || Array.isArray(appState.garmin)) {
    appState.garmin = defaultGarminState();
  } else {
    appState.garmin = sanitizeGarminState(appState.garmin, { preserveConnection: true });
  }
  if (!appState.wellnessLog) appState.wellnessLog = [];
  if (!appState.fastingSession) appState.fastingSession = { active: false, startTime: null, goal: 16, history: [] };
  if (!appState.prGoals) appState.prGoals = {};
  // Additive dashboard goals and device-local presentation preferences are
  // normalised on every load without a schema bump; malformed entries never
  // block boot or erase valid siblings. Legacy numeric prGoals stay verbatim.
  const bootGoals = normalizeStrengthGoalsField(appState);
  appState.strengthGoals = bootGoals.present ? bootGoals.goals : [];
  if (appState.settings && typeof appState.settings === 'object') {
    const rawUi = appState.settings.ui && typeof appState.settings.ui === 'object' && !Array.isArray(appState.settings.ui)
      ? appState.settings.ui : null;
    if (rawUi && Object.prototype.hasOwnProperty.call(rawUi, 'dashboard')) {
      const dashboard = normalizeDashboardUi(rawUi.dashboard);
      if (dashboard) appState.settings.ui = { ...rawUi, dashboard };
      else {
        const { dashboard: _droppedDashboard, ...rest } = rawUi;
        appState.settings.ui = rest;
      }
    }
    // Fresh installations default to the New Athlete Dashboard. Existing
    // installs without an explicit device-local preference stay on Classic and
    // receive the non-destructive introduction instead.
    if (appState._hadStoredState !== true) {
      const rawUi = appState.settings.ui && typeof appState.settings.ui === 'object' && !Array.isArray(appState.settings.ui)
        ? appState.settings.ui : {};
      const current = normalizeDashboardUi(rawUi.dashboard);
      if (!current?.experience && !current?.introduction) {
        appState.settings.ui = { ...rawUi, dashboard: { ...(current || {}), experience: 'next' } };
      }
    }
  }
  if (!appState.profileSections) appState.profileSections = { order: null, hidden: [] };
  if (!appState.dashboardTiles) appState.dashboardTiles = { order: null, hidden: null };
  // One-time migration of dashboard tile layout from the legacy standalone
  // localStorage keys into synced app state. The legacy keys are removed so a
  // later "reset tiles" can't be silently resurrected from them on next load.
  try {
    if (appState.dashboardTiles.order == null) {
      const _legacyOrder = localStorage.getItem('dashboardTileOrder');
      if (_legacyOrder) appState.dashboardTiles.order = JSON.parse(_legacyOrder);
    }
    if (!appState.dashboardTiles.hidden || appState.dashboardTiles.hidden.length === 0) {
      const _legacyHidden = localStorage.getItem('dashboardTilesHidden');
      if (_legacyHidden) appState.dashboardTiles.hidden = JSON.parse(_legacyHidden);
    }
    localStorage.removeItem('dashboardTileOrder');
    localStorage.removeItem('dashboardTilesHidden');
  } catch {}
  if (!['default', 'large', 'xlarge'].includes(appState.settings.textSize)) appState.settings.textSize = 'default';
  appState.settings.shareStudio = normalizeShareStudioPrefs(appState.settings.shareStudio);
  if (typeof appState.settings.haptics !== 'boolean') appState.settings.haptics = true;
  if (typeof appState.lastBackupAt !== 'string' || Number.isNaN(Date.parse(appState.lastBackupAt))) appState.lastBackupAt = null;
  if (typeof appState.backupNudgeDismissedAt !== 'string' || Number.isNaN(Date.parse(appState.backupNudgeDismissedAt))) appState.backupNudgeDismissedAt = null;
  if (!appState.settings.avatarDataUrl && appState.settings.avatarDataUrl !== null) appState.settings.avatarDataUrl = null;
  if (!appState.settings.bandWeights) appState.settings.bandWeights = { L: 10, M: 20, H: 30 };
  if (!appState.settings.restPeriods) appState.settings.restPeriods = { ...DEFAULT_REST_TIERS };
  if (appState.settings.restPeriods.warmup === undefined) appState.settings.restPeriods.warmup = DEFAULT_REST_TIERS.warmup;
  if (appState.settings.restAlertSound === undefined) appState.settings.restAlertSound = true;
  if (appState.settings.restAlertVolume === undefined) appState.settings.restAlertVolume = 0.4;
  if (appState.settings.restTimerEnabled === undefined) appState.settings.restTimerEnabled = true;
  if (appState.settings.suppressFinalSetRest === undefined) appState.settings.suppressFinalSetRest = true;
  if (appState.settings.weightGoal === undefined) appState.settings.weightGoal = 'maintain';
  if (!appState.settings.restOverrides) appState.settings.restOverrides = {};
  if (!appState.settings.exercisePrefs || typeof appState.settings.exercisePrefs !== 'object') appState.settings.exercisePrefs = {};
  // Phase 3 additive scheduling/substitution preferences (validated shape;
  // older backups omit them and receive safe defaults without a schema bump).
  if (!appState.settings.schedulePreferences || typeof appState.settings.schedulePreferences !== 'object' || Array.isArray(appState.settings.schedulePreferences)) {
    appState.settings.schedulePreferences = { scheduleType: 'fixed', preferredDays: [], unavailableDays: [], recoveryDays: [], rotatingOffset: 0, fixedCommitments: [] };
  }
  if (!appState.settings.substitutions || typeof appState.settings.substitutions !== 'object' || Array.isArray(appState.settings.substitutions)) {
    appState.settings.substitutions = { preferred: {}, excluded: {}, history: {} };
  }
  if (!appState.settings.favouriteExercises || typeof appState.settings.favouriteExercises !== 'object' || Array.isArray(appState.settings.favouriteExercises)) {
    appState.settings.favouriteExercises = {};
  }
  if (appState.settings.previousValuesScope !== 'program') appState.settings.previousValuesScope = 'all';
  // Device-local map preferences stay bounded on every boot; a locally stored
  // boolean consent remains intact, malformed/legacy values fail closed.
  appState.settings.map = normalizeMapPrefs(appState.settings.map);

  // Run versioned schema migrations before any save-capable sub-module starts.
  // A failed step leaves localStorage byte-for-byte untouched, blocks the rest
  // of boot, and presents an explicit retry path instead of running on a
  // partially upgraded blob.
  try {
    if (rawLocal && (Number(localData?.schemaVersion) || 0) < CURRENT_SCHEMA_VERSION) {
      snapshotBeforeMigration(localStorage, STORAGE_KEY, rawLocal);
    }
    migrateState(appState);
  } catch (migrationError) {
    showMigrationRecovery(migrationError);
    throw migrationError;
  }

  // Ensure the v24 training-max store is normalized on every boot path (even
  // a current-schema blob that skipped migration).
  ensureTrainingMaxStore(appState);

  // Even a stamped blob can carry a legacy/manual value; converge it to the
  // canonical value or the temporary unresolved null. Never invent a choice.
  if (!isCanonicalSex(appState.settings.sex)) {
    appState.settings.sex = normalizeSex(appState.settings.sex);
  }

  // Keep the active profile and the legacy projection fields in lockstep even
  // when a backup/import predates profiles or carries a stale projection.
  ensureEquipmentProfiles(appState);
  projectActiveEquipmentProfile(appState);

  verifyWeekStorageSchema(appState.currentWeek);

  // Split long-history payloads out of localStorage BEFORE releasing the save
  // gate. A failed legacy split leaves the original full local bytes untouched
  // and keeps the existing full-write path; a successful one writes verified
  // token slices, then the compact snapshot marker.
  let bootRootRaw = null;
  try { bootRootRaw = localStorage.getItem(STORAGE_KEY); } catch { /* storage unavailable */ }
  await _finalizeSplitStorageOnBoot({
    legacyNeedsSplit: legacyNeedsSplit && localData != null,
    splitTokenLoaded,
    rootExtras: splitRootExtrasData,
    bootRootRaw,
  });

  reconcileRecoveryGate({
    hadLocalState: localData != null,
    onboardingComplete: appState.settings?.onboardingComplete === true,
  });

  appState.loadMetrics = recomputeLoadMetrics(appState);

  // Wire up sub-modules now that state is live
  initImportExport({
    getState:    () => appState,
    defaultDays: DEFAULT_DAYS,
  });

  markDashboardStateChanged(appState);
  try {
    emitStorageLoadedEvent();
  } catch (err) {
    console.warn('Storage loaded event dispatch failed.', err);
  }
}

/**
 * Add a typed custom exercise through the shared sanitiser/deduplicator.
 * Returns the decision so a screen can explain a refusal instead of silently
 * doing nothing (the old function accepted markup and exact-duplicate only).
 * @param {string} exerciseName
 */
/**
 * @param {string} exerciseName
 * @param {{ persist?: boolean }} [options] `persist:false` registers in memory
 *   so a caller can commit the library entry and the workout change in ONE
 *   local write, then roll both back together if that write fails.
 */
export function saveNewCustomExerciseToLibrary(exerciseName, options = {}) {
  if (!Array.isArray(appState.customExercises)) appState.customExercises = [];
  const plan = planCustomExercise(exerciseName, appState.customExercises);
  if (!plan.ok) return plan;
  appState.customExercises.push(plan.name);
  if (options.persist !== false) saveStateToLocalStorage(true);
  return plan;
}
