// @ts-check
// =============================================================================
// BACKUP COVERAGE, PREVIEW AND SNAPSHOT STATS
//
// One pure description of what an openHybrid backup contains, what it
// deliberately leaves out, and how much user data it holds. The archive
// manifest, the encrypted container's clear preview, the restore preview sheet
// and the data-loss guard all read this module so they cannot disagree.
//
// A backup is either:
//   • compact — the complete training record and app state, without the large
//     GPS coordinate maps and parsed physiological sensor streams.
//   • comprehensive — compact plus GPS routes and parsed activity sensor
//     streams (the large physiological datasets).
//
// Neither kind stores original FIT files (openHybrid does not retain them),
// progress photo image bytes, or any credential/secret. Those facts are stated
// explicitly instead of being implied by a "complete" badge.
// =============================================================================

export const BACKUP_KINDS = Object.freeze(['compact', 'comprehensive']);
export const DEFAULT_BACKUP_KIND = 'comprehensive';
export const BACKUP_KIND_LABELS = Object.freeze({
  compact: 'Compact backup',
  comprehensive: 'Comprehensive backup',
});

/** Every category shown in Backup contents and restore previews. */
export const BACKUP_CATEGORIES = Object.freeze([
  { id: 'trainingHistory', label: 'Training history', detail: 'Logged strength sets, runs, walks, dates and notes', compact: true, comprehensive: true },
  { id: 'activeWorkouts', label: 'Active workouts', detail: 'The session and draft currently on this device', compact: true, comprehensive: true },
  { id: 'programsRoutines', label: 'Programs and routines', detail: 'Personal plans, activations, routines and folders', compact: true, comprehensive: true },
  { id: 'exerciseLibrary', label: 'Exercise catalogue customisations', detail: 'Custom exercises, favourites, substitutions and setup profiles', compact: true, comprehensive: true },
  { id: 'preferences', label: 'Preferences and dashboard', detail: 'Units, appearance, equipment, modules and Home layout', compact: true, comprehensive: true },
  { id: 'bodyRecovery', label: 'Body and recovery', detail: 'Weigh-ins, tape/body fat, wellness check-ins and fasting', compact: true, comprehensive: true },
  { id: 'healthHistory', label: 'Physiological history', detail: 'Saved Health Connect measurements and derived summaries', compact: true, comprehensive: true },
  { id: 'calculationEvidence', label: 'Calculation snapshots and records', detail: 'Immutable set calculation snapshots, personal records and progression settings', compact: true, comprehensive: true },
  { id: 'activitySummaries', label: 'Activity summaries and links', detail: 'Recording relationships, imported activity metadata and titles', compact: true, comprehensive: true },
  { id: 'gpsRoutes', label: 'GPS routes', detail: 'Detailed map coordinates for recorded activities', compact: false, comprehensive: true },
  { id: 'sensorStreams', label: 'Sensor streams', detail: 'Detailed heart rate, GPS, pace, power and lap samples parsed from FIT files', compact: false, comprehensive: true },
  { id: 'originalFitFiles', label: 'Original FIT files', detail: 'Not retained by openHybrid; parsed streams and summaries are backed up instead', compact: false, comprehensive: false },
  { id: 'photoImages', label: 'Progress photo images', detail: 'Exported separately as a photo ZIP; backups carry photo dates and notes only', compact: false, comprehensive: false },
]);

export const BACKUP_SECRET_EXCLUSIONS = Object.freeze([
  'Garmin API keys and bearer tokens',
  'WebDAV and Nextcloud app passwords',
  'Backup encryption passwords and recovery material',
  'Android Keystore material and device-bound keys',
  'Authentication cookies and session tokens',
  'Raw diagnostics and crash logs',
]);

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const int = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Math.max(0, Math.trunc(Number(value))) : fallback);
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const isDateKey = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Normalize a requested kind; unknown values fall back to comprehensive. */
export function normalizeBackupKind(value) {
  return value === 'compact' ? 'compact' : DEFAULT_BACKUP_KIND;
}

function completedSetCount(list) {
  if (!Array.isArray(list)) return 0;
  let count = 0;
  for (const set of list) {
    if (!isRecord(set)) continue;
    if (set.c === true || set.done === true) count += 1;
    else if (set.r != null && String(set.r).trim() !== '') count += 1;
    else if (set.sec != null || set.dist != null) count += 1;
  }
  return count;
}

function anyPerformedSet(list) {
  if (!Array.isArray(list)) return false;
  return list.some((set) => isRecord(set) && (
    set.c === true || set.done === true
    || (set.r != null && String(set.r).trim() !== '')
    || set.sec != null || set.dist != null
  ));
}

/**
 * Authoritative content statistics used for previews, manifests, fingerprints
 * and the data-loss guard. Pure and tolerant of sparse/legacy state.
 * @param {any} state
 * @param {{ routeCount?: number, streamCount?: number, recordingCount?: number }} [dbCounts]
 */
export function snapshotStats(state, dbCounts = {}) {
  const weeks = isRecord(state?.weeks) ? state.weeks : {};
  let strengthSessions = 0;
  let runSessions = 0;
  let sets = 0;
  let exercisesCount = 0;
  let notes = 0;
  let weeksWithContent = 0;
  let archivedWeeks = 0;
  let calcSnapshots = 0;
  let substitutions = 0;
  let earliest = '';
  let latest = '';
  const exercises = new Set();

  const noteDate = (value) => {
    if (!isDateKey(value)) return;
    if (!earliest || value < earliest) earliest = value;
    if (!latest || value > latest) latest = value;
  };

  for (const [weekKey, week] of Object.entries(weeks)) {
    if (!isRecord(week)) continue;
    if (weekKey.startsWith('arch:')) archivedWeeks += 1;
    let weekHas = false;
    for (const day of DAY_KEYS) {
      const date = week.dates?.[day];
      noteDate(date);
      let dayStrength = false;
      const dayLifts = week.lifts?.[day];
      if (isRecord(dayLifts)) {
        for (const [lift, list] of Object.entries(dayLifts)) {
          if (!Array.isArray(list)) continue;
          const done = completedSetCount(list);
          if (!done && !anyPerformedSet(list)) continue;
          dayStrength = true;
          sets += done;
          if (!exercises.has(lift)) { exercises.add(lift); exercisesCount += 1; }
          for (const set of list) {
            if (!isRecord(set)) continue;
            if (set.calcSnapshot && isRecord(set.calcSnapshot)) calcSnapshots += 1;
            if (set.calcVersion != null || set.setLoadModel != null) calcSnapshots += 1;
          }
        }
      }
      const dayLiftsMeta = week.liftMeta?.[day];
      if (isRecord(dayLiftsMeta)) {
        for (const meta of Object.values(dayLiftsMeta)) {
          if (isRecord(meta) && (meta.origin === 'swap' || meta.replaces)) substitutions += 1;
        }
      }
      if (dayStrength) {
        strengthSessions += 1;
        weekHas = true;
      }
      const sessions = Array.isArray(week.runSessions?.[day]) ? week.runSessions[day] : [];
      if (sessions.length) {
        runSessions += sessions.length;
        weekHas = true;
        for (const run of sessions) if (isRecord(run)) noteDate(run.localDate || date);
      } else if (isRecord(week.runs?.[day]) && Object.values(week.runs[day]).some((value) => value != null && String(value).trim() !== '')) {
        runSessions += 1;
        weekHas = true;
      }
      if (String(week.notes?.[day] || '').trim()) notes += 1;
      if (String(week.sessionTitle || '').trim()) weekHas = true;
      const stats = week.gymStats?.[day];
      if (isRecord(stats) && Object.values(stats).some((value) => value != null && String(value).trim() !== '')) {
        if (!dayStrength) { strengthSessions += 1; dayStrength = true; }
        weekHas = true;
      }
      if (isRecord(week.sessionSummary?.[day])) weekHas = true;
    }
    if (weekHas) weeksWithContent += 1;
  }

  const recordings = isRecord(state?.activityRecordings) ? Object.values(state.activityRecordings).filter(isRecord) : [];
  for (const recording of recordings) noteDate(recording.localDate);
  const bodyWeightLog = Array.isArray(state?.bodyWeightLog) ? state.bodyWeightLog : [];
  const bodyMeasurements = Array.isArray(state?.bodyMeasurements) ? state.bodyMeasurements : [];
  const wellnessLog = Array.isArray(state?.wellnessLog) ? state.wellnessLog : [];
  const progressPhotos = Array.isArray(state?.progressPhotos) ? state.progressPhotos : [];
  for (const entry of [...bodyWeightLog, ...bodyMeasurements, ...wellnessLog, ...progressPhotos]) {
    if (isRecord(entry)) noteDate(entry.date);
  }

  const hc = isRecord(state?.healthConnect) ? state.healthConnect : {};
  const healthConnectRecords = ['hrv', 'restingHR', 'sleep', 'steps'].reduce(
    (sum, key) => sum + (Array.isArray(hc[key]) ? hc[key].length : 0),
    0,
  );
  const customExercises = Array.isArray(state?.customExercises) ? state.customExercises.filter((name) => typeof name === 'string' && name.trim()).length : 0;
  const customPrograms = Array.isArray(state?.customPrograms) ? state.customPrograms.filter(isRecord).length : 0;
  const routineCount = Array.isArray(state?.routines) ? state.routines.filter(isRecord).length : 0;
  const activeProgramId = typeof state?.activeProgramId === 'string' ? state.activeProgramId : '';
  const customProgramIds = new Set((Array.isArray(state?.customPrograms) ? state.customPrograms : []).map((program) => program?.id).filter(Boolean));
  const programmes = customPrograms + (activeProgramId && !customProgramIds.has(activeProgramId) ? 1 : 0);

  let sessionSnapshotsCount = 0;
  let structuredSetsCount = 0;
  for (const week of Object.values(weeks)) {
    if (!isRecord(week)) continue;
    if (isRecord(week.sessionSnapshots)) sessionSnapshotsCount += Object.keys(week.sessionSnapshots).length;
    for (const dayLifts of Object.values(isRecord(week.lifts) ? week.lifts : {})) {
      if (!isRecord(dayLifts)) continue;
      for (const list of Object.values(dayLifts)) {
        if (!Array.isArray(list)) continue;
        for (const set of list) {
          if (isRecord(set) && (Array.isArray(set.segments) || Array.isArray(set.targetSegments))) structuredSetsCount += 1;
        }
      }
    }
  }
  const trainingMaxesCount = Array.isArray(state?.trainingMaxes) ? state.trainingMaxes.length : 0;
  return {
    schemaVersion: Number.isInteger(state?.schemaVersion) ? state.schemaVersion : 0,
    trainingMaxes: trainingMaxesCount,
    sessionSnapshots: sessionSnapshotsCount,
    structuredSets: structuredSetsCount,
    weeks: Object.keys(weeks).length,
    archivedWeeks,
    weeksWithContent,
    workouts: strengthSessions,
    strengthSessions,
    activities: runSessions,
    sets,
    exercises: exercisesCount,
    notes,
    calcSnapshots,
    substitutions,
    programmes,
    routines: routineCount,
    customExercises,
    bodyWeights: bodyWeightLog.length,
    measurements: bodyMeasurements.length,
    wellness: wellnessLog.length,
    progressPhotos: progressPhotos.length,
    healthConnectRecords,
    recordings: recordings.length,
    routes: int(dbCounts.routeCount),
    streams: int(dbCounts.streamCount),
    dateRange: { from: earliest || null, to: latest || null },
  };
}

function stableHash(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i * 31) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Lightweight change-detection fingerprint for automatic backups. This is not
 * a security hash; it only decides whether a new snapshot differs from the last
 * successfully backed-up one so we avoid redundant uploads.
 * @param {any} state
 * @param {{ routeCount?: number, streamCount?: number, recordingCount?: number }} [dbCounts]
 */
export function snapshotFingerprint(state, dbCounts = {}) {
  let body = '';
  try { body = JSON.stringify(state); }
  catch { body = ''; }
  const counts = `${int(dbCounts.routeCount)}:${int(dbCounts.streamCount)}:${int(dbCounts.recordingCount)}`;
  return `${stableHash(body)}-${stableHash(counts)}-${body.length}`;
}

/**
 * Explicit coverage manifest for a backup of the given kind.
 * @param {{ state?: any, backupKind?: string, routeCount?: number, streamCount?: number }} [options]
 */
export function buildBackupCoverage(options = {}) {
  const backupKind = normalizeBackupKind(options.backupKind);
  const comprehensive = backupKind === 'comprehensive';
  /** @type {Record<string, boolean>} */
  const includes = {};
  for (const category of BACKUP_CATEGORIES) {
    includes[category.id] = comprehensive ? category.comprehensive === true : category.compact === true;
  }
  return {
    version: 2,
    backupKind,
    complete: true,
    partial: false,
    reasons: [],
    photosIncluded: false,
    photoScope: 'separate-zip',
    rawFitFiles: {
      included: false,
      reason: 'openHybrid stores parsed sensor streams and activity summaries, not original FIT files.',
    },
    includes,
    exclusions: [...BACKUP_SECRET_EXCLUSIONS],
    counts: {
      routes: int(options.routeCount),
      activityStreams: int(options.streamCount),
    },
  };
}

/**
 * Validate an untrusted coverage object from an archive manifest. Returns a
 * safe value or null. Never trusts arbitrary large strings/objects.
 */
export function normalizeBackupCoverage(raw) {
  if (!isRecord(raw)) return null;
  const backupKind = raw.backupKind === 'compact' || raw.backupKind === 'comprehensive'
    ? raw.backupKind
    : null;
  const includes = {};
  if (isRecord(raw.includes)) {
    for (const category of BACKUP_CATEGORIES) {
      if (typeof raw.includes[category.id] === 'boolean') includes[category.id] = raw.includes[category.id];
    }
  }
  return {
    version: 2,
    backupKind,
    complete: raw.complete === true,
    partial: raw.partial === true,
    reasons: Array.isArray(raw.reasons)
      ? raw.reasons.filter((reason) => typeof reason === 'string').map((reason) => reason.slice(0, 200)).slice(0, 20)
      : [],
    photosIncluded: raw.photosIncluded === true,
    photoScope: typeof raw.photoScope === 'string' && raw.photoScope.length <= 40 ? raw.photoScope : 'separate-zip',
    rawFitFiles: {
      included: false,
      reason: 'openHybrid stores parsed sensor streams and activity summaries, not original FIT files.',
    },
    includes,
    exclusions: [...BACKUP_SECRET_EXCLUSIONS],
    counts: {
      routes: int(raw.counts?.routes),
      activityStreams: int(raw.counts?.activityStreams),
    },
  };
}

/**
 * Compact preview metadata embedded in manifests and encrypted headers. The
 * restore preview uses this for the initial picture; counts that require
 * decrypting the full archive are never claimed from untrusted metadata alone
 * until the archive manifest itself has been verified.
 * @param {any} state
 * @param {{ backupKind?: string, routeCount?: number, streamCount?: number, recordingCount?: number, createdAt?: string, appVersion?: string|null }} [options]
 */
export function buildBackupPreview(state, options = {}) {
  const backupKind = normalizeBackupKind(options.backupKind);
  const stats = snapshotStats(state, {
    routeCount: options.routeCount,
    streamCount: options.streamCount,
    recordingCount: options.recordingCount,
  });
  return {
    backupKind,
    generatedAt: typeof options.createdAt === 'string' ? options.createdAt : new Date().toISOString(),
    appVersion: typeof options.appVersion === 'string' ? options.appVersion.slice(0, 80) : null,
    workouts: stats.workouts,
    activities: stats.activities,
    sets: stats.sets,
    exercises: stats.exercises,
    programmes: stats.programmes,
    routines: stats.routines,
    customExercises: stats.customExercises,
    weeks: stats.weeks,
    archivedWeeks: stats.archivedWeeks,
    recordings: stats.recordings,
    routes: stats.routes,
    streams: stats.streams,
    bodyWeights: stats.bodyWeights,
    measurements: stats.measurements,
    wellness: stats.wellness,
    progressPhotos: stats.progressPhotos,
    healthConnectRecords: stats.healthConnectRecords,
    notes: stats.notes,
    calcSnapshots: stats.calcSnapshots,
    substitutions: stats.substitutions,
    dateRange: {
      from: isDateKey(stats.dateRange.from) ? stats.dateRange.from : null,
      to: isDateKey(stats.dateRange.to) ? stats.dateRange.to : null,
    },
    schemaVersion: stats.schemaVersion,
  };
}

/**
 * Normalize preview metadata from an untrusted archive/encrypted header.
 * @param {any} raw
 * @param {any} [fallback]
 */
export function normalizeBackupPreview(raw, fallback = {}) {
  const source = isRecord(raw) ? raw : {};
  const boundedInt = (value) => Math.min(1_000_000_000, int(value));
  const range = isRecord(source.dateRange) ? source.dateRange : {};
  const backupKind = source.backupKind === 'compact' || source.backupKind === 'comprehensive'
    ? source.backupKind
    : normalizeBackupKind(fallback.backupKind);
  const text = (value, max = 80) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);
  return {
    backupKind,
    generatedAt: text(source.generatedAt, 80) || text(fallback.generatedAt, 80),
    appVersion: text(source.appVersion, 80) || text(fallback.appVersion, 80),
    workouts: boundedInt(source.workouts),
    activities: boundedInt(source.activities),
    sets: boundedInt(source.sets),
    exercises: boundedInt(source.exercises),
    programmes: boundedInt(source.programmes),
    routines: boundedInt(source.routines),
    customExercises: boundedInt(source.customExercises),
    weeks: boundedInt(source.weeks),
    archivedWeeks: boundedInt(source.archivedWeeks),
    recordings: boundedInt(source.recordings),
    routes: boundedInt(source.routes),
    streams: boundedInt(source.streams),
    bodyWeights: boundedInt(source.bodyWeights),
    measurements: boundedInt(source.measurements),
    wellness: boundedInt(source.wellness),
    progressPhotos: boundedInt(source.progressPhotos),
    healthConnectRecords: boundedInt(source.healthConnectRecords),
    notes: boundedInt(source.notes),
    calcSnapshots: boundedInt(source.calcSnapshots),
    substitutions: boundedInt(source.substitutions),
    dateRange: {
      from: isDateKey(range.from) ? range.from : null,
      to: isDateKey(range.to) ? range.to : null,
    },
    schemaVersion: boundedInt(source.schemaVersion),
  };
}

/**
 * Human-readable coverage rows for Backup contents and restore preview.
 * @param {any} coverage
 * @param {{ backupKind?: string }} [options]
 */
export function describeBackupCoverage(coverage, options = {}) {
  const backupKind = options?.backupKind;
  const kind = normalizeBackupKind(coverage?.backupKind || backupKind);
  const includes = isRecord(coverage?.includes) ? coverage.includes : {};
  return BACKUP_CATEGORIES.map((category) => {
    const included = typeof includes[category.id] === 'boolean'
      ? includes[category.id]
      : (kind === 'comprehensive' ? category.comprehensive === true : category.compact === true);
    return {
      id: category.id,
      label: category.label,
      detail: category.detail,
      included,
      reason: included ? '' : (category.id === 'gpsRoutes' || category.id === 'sensorStreams'
        ? 'Not included in a compact backup. Choose a comprehensive backup to include it.'
        : category.id === 'originalFitFiles'
          ? 'Original FIT files are not stored by openHybrid.'
          : category.id === 'photoImages'
            ? 'Use Progress → Measures → Export photos for the separate photo ZIP.'
            : 'Not included.'),
    };
  });
}

/** True when a snapshot represents a real, structurally intact app state. */
export function snapshotStateLooksIntact(state) {
  return !!state
    && typeof state === 'object'
    && !Array.isArray(state)
    && !!state.weeks
    && typeof state.weeks === 'object'
    && !Array.isArray(state.weeks);
}
