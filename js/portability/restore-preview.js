// @ts-check
// =============================================================================
// RESTORE PREVIEW 2.0
//
// Pure, bounded description shown before a backup can replace anything:
// creation date, originating app, format version, record counts, health and
// stream/GPS coverage, estimated restore size, date range, compatibility,
// potential conflicts with local data, encryption state, and category coverage.
//
// All manifest fields arrive from an untrusted file; they are normalized before
// display and never used to authorise a write. The committed archive/state is
// validated again by the archive reader and import validator.
// =============================================================================
import {
  BACKUP_KIND_LABELS, buildBackupCoverage, describeBackupCoverage, normalizeBackupCoverage,
  normalizeBackupKind, normalizeBackupPreview, snapshotStats,
} from './backup-coverage.js';
import { buildRestoreStateSummary, restoreStateSummaryLines } from './restore-state-summary.js';

const formatNumber = (value) => Number(value || 0).toLocaleString('en-AU');

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 KB';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n >= 10 * 1024 * 1024 ? 1 : 2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function validIso(value) {
  if (typeof value !== 'string' || !value || value.length > 80) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function dateFromShape(shape) {
  return {
    from: shape?.dateRange?.from || null,
    to: shape?.dateRange?.to || null,
  };
}

/**
 * Build the complete restore-preview model from normalized archive metadata.
 * @param {{
 *   preview?: any,
 *   coverage?: any,
 *   shape?: any,
 *   encrypted?: boolean,
 *   formatVersion?: number|null,
 *   archiveFormat?: string,
 *   backupKind?: string,
 *   createdAt?: string|null,
 *   appVersion?: string|null,
 *   schemaVersion?: number|null,
 *   appSchemaVersion?: number|null,
 *   fileSize?: number,
 *   uncompressedSize?: number|null,
 *   fileName?: string,
 *   localState?: any,
 *   legacy?: boolean,
 *   compressed?: boolean,
 *   state?: any,
 *   restoreMode?: 'replace'|'merge'|'onboarding',
 * }} input
 */
export function buildRestorePreview(input = {}) {
  const legacy = input.legacy === true;
  const encrypted = input.encrypted === true;
  const backupKind = normalizeBackupKind(input.backupKind || input.preview?.backupKind);
  const coverage = input.coverage
    ? normalizeBackupCoverage(input.coverage) || buildBackupCoverage({ backupKind })
    : buildBackupCoverage({ backupKind });
  const shape = input.shape && typeof input.shape === 'object' ? input.shape : null;
  const preview = input.preview
    ? normalizeBackupPreview(input.preview, { backupKind })
    : normalizeBackupPreview({
      backupKind,
      generatedAt: input.createdAt,
      appVersion: input.appVersion,
      workouts: shape?.loggedDays ?? 0,
      activities: shape?.runs ?? 0,
      programmes: shape?.programs ?? 0,
      routines: shape?.routines ?? 0,
      customExercises: shape?.exercises ?? 0,
      bodyWeights: shape?.bodyWeights ?? 0,
      measurements: shape?.measurements ?? 0,
      wellness: shape?.wellness ?? 0,
      progressPhotos: shape?.photos ?? 0,
      dateRange: dateFromShape(shape),
      schemaVersion: input.schemaVersion ?? shape?.schemaVersion ?? 0,
    }, { backupKind });
  const createdAt = validIso(preview.generatedAt || input.createdAt);
  const appVersion = preview.appVersion || (typeof input.appVersion === 'string' ? input.appVersion.slice(0, 80) : null);
  const schemaVersion = Number.isInteger(input.schemaVersion)
    ? input.schemaVersion
    : (Number.isInteger(preview.schemaVersion) ? preview.schemaVersion : null);
  const currentSchema = Number.isInteger(input.appSchemaVersion) ? input.appSchemaVersion : null;
  const fileSize = Math.max(0, Number(input.fileSize) || 0);
  const uncompressedSize = Number.isFinite(Number(input.uncompressedSize)) && Number(input.uncompressedSize) > 0
    ? Number(input.uncompressedSize)
    : null;

  let compatibility;
  if (schemaVersion == null || schemaVersion <= 0) {
    compatibility = { state: 'legacy', label: 'Legacy backup — upgraded safely during restore', detail: 'This older export is migrated in a detached copy before anything is written.' };
  } else if (currentSchema != null && schemaVersion > currentSchema) {
    compatibility = { state: 'newer', label: 'Made by a newer openHybrid version', detail: 'Update openHybrid before restoring this backup.' };
  } else if (currentSchema != null && schemaVersion < currentSchema) {
    compatibility = { state: 'upgrade', label: 'Compatible — older data will be upgraded', detail: `Backup schema v${schemaVersion} upgrades automatically to v${currentSchema} in a detached copy.` };
  } else {
    compatibility = { state: 'current', label: 'Compatible with this version', detail: `Backup schema v${schemaVersion ?? 'current'} matches this app.` };
  }

  const localStats = snapshotStats(input.localState || {});
  const localHasData = localStats.workouts > 0 || localStats.activities > 0 || localStats.bodyWeights > 0
    || localStats.measurements > 0 || localStats.wellness > 0 || localStats.programmes > 0
    || localStats.customExercises > 0 || localStats.notes > 0;
  const conflicts = {
    hasLocalData: localHasData,
    localWorkouts: localStats.workouts,
    localActivities: localStats.activities,
    localProgrammes: localStats.programmes,
    localCustomExercises: localStats.customExercises,
    incomingWorkouts: preview.workouts,
    incomingActivities: preview.activities,
    lines: [] ,
  };
  if (localHasData) {
    conflicts.lines.push(
      `This device already has ${formatNumber(localStats.workouts)} workout${localStats.workouts === 1 ? '' : 's'} and ${formatNumber(localStats.activities)} activit${localStats.activities === 1 ? 'y' : 'ies'}. Merge adds what is missing; Replace overwrites the local record.`,
    );
    if (preview.workouts < localStats.workouts || preview.activities < localStats.activities) {
      conflicts.lines.push('The backup holds fewer sessions than this device — Replace would remove the newer local sessions.');
    }
  } else {
    conflicts.lines.push('This device has no existing training history yet.');
  }
  if (!encrypted) {
    conflicts.lines.push('This file is not encrypted. Anyone who can open the file can read its contents.');
  }

  const categories = describeBackupCoverage(coverage, { backupKind });
  const healthParts = [
    `${formatNumber(preview.bodyWeights)} weigh-in${preview.bodyWeights === 1 ? '' : 's'}`,
    `${formatNumber(preview.measurements)} measure${preview.measurements === 1 ? '' : 'ment'}`,
    `${formatNumber(preview.wellness)} recovery check-in${preview.wellness === 1 ? '' : 's'}`,
    `${formatNumber(preview.healthConnectRecords)} Health Connect sample${preview.healthConnectRecords === 1 ? '' : 's'}`,
  ];
  const healthCoverage = {
    hasData: preview.bodyWeights > 0 || preview.measurements > 0 || preview.wellness > 0 || preview.healthConnectRecords > 0,
    summary: healthParts.join(' · '),
    bodyWeights: preview.bodyWeights,
    measurements: preview.measurements,
    wellness: preview.wellness,
    healthConnectRecords: preview.healthConnectRecords,
  };
  const streamIncluded = categories.find((category) => category.id === 'sensorStreams')?.included === true;
  const routesIncluded = categories.find((category) => category.id === 'gpsRoutes')?.included === true;
  const sensorCoverage = {
    included: streamIncluded,
    count: preview.streams,
    summary: !streamIncluded
      ? 'Sensor streams are not included in a compact backup'
      : preview.streams > 0
        ? `${formatNumber(preview.streams)} parsed sensor stream${preview.streams === 1 ? '' : 's'} included`
        : (legacy ? 'No streams in this legacy export' : 'No saved sensor streams'),
  };
  const gpsCoverage = {
    included: routesIncluded,
    count: preview.routes,
    summary: !routesIncluded
      ? 'GPS routes are not included in a compact backup'
      : preview.routes > 0
        ? `${formatNumber(preview.routes)} GPS route${preview.routes === 1 ? '' : 's'} included`
        : 'No saved GPS routes',
  };

  const kindLabel = legacy ? 'Legacy JSON backup' : BACKUP_KIND_LABELS[backupKind];
  const formatLabel = legacy
    ? 'Legacy JSON export'
    : encrypted
      ? `Encrypted OHB v${input.formatVersion || 2} (AES-256-GCM)`
      : `OHB v${input.formatVersion || 2}`;
  const dateRange = {
    from: preview.dateRange.from,
    to: preview.dateRange.to,
    summary: preview.dateRange.from && preview.dateRange.to
      ? `${preview.dateRange.from === preview.dateRange.to ? preview.dateRange.from : `${preview.dateRange.from} → ${preview.dateRange.to}`}`
      : 'No dated records',
  };
  const estimates = {
    fileSize,
    uncompressedSize,
    summary: uncompressedSize && uncompressedSize > fileSize
      ? `${formatBytes(fileSize)} backup file · expands to about ${formatBytes(uncompressedSize)}`
      : `${formatBytes(fileSize || shape?.estimatedBytes || 0)} backup file`,
  };
  const stateSummary = input.state ? buildRestoreStateSummary(input.state) : null;
  const completeArchive = coverage.complete === true;
  const restoreScope = {
    kind: legacy ? 'legacy-json' : !completeArchive ? 'partial' : backupKind === 'compact' ? 'compact' : 'full',
    complete: completeArchive,
    backupKind,
    label: legacy
      ? 'Legacy JSON backup'
      : !completeArchive
        ? 'Partial backup archive'
        : backupKind === 'compact'
          ? 'Compact backup archive'
          : 'Full backup archive',
    detail: legacy
      ? 'Training state restored from an older JSON export; routes and streams may need separate verification.'
      : !completeArchive
        ? 'Only complete, verified sections are applied; unverified local routes or streams are preserved.'
        : backupKind === 'compact'
          ? 'Training, settings, plans and history are included; GPS routes and sensor streams are omitted.'
          : 'Training, plans, schedule, settings, history, GPS routes and sensor streams are included; progress photo images use the separate photo ZIP.',
  };
  const restoreOperation = input.restoreMode === 'merge'
    ? { mode: 'merge', label: 'Merge into current data', detail: 'Adds selected categories or missing records; never switches your active program or moves your current week.' }
    : { mode: input.restoreMode === 'onboarding' ? 'full-restore' : 'replace', label: 'Full restore — replaces everything', detail: 'Restores the whole backup as this device’s app state; the local photo images stay here.' };

  return {
    legacy,
    encrypted,
    encryptionState: encrypted ? 'password-protected' : 'none',
    encryptionLabel: encrypted ? 'Encrypted — password required' : 'Not encrypted',
    backupKind,
    kindLabel,
    formatLabel,
    formatVersion: input.formatVersion ?? null,
    createdAt,
    createdAtLabel: createdAt ? createdAt : 'Unknown export time',
    appVersion: appVersion || null,
    appVersionLabel: appVersion || 'Unknown app version',
    schemaVersion,
    compatibility,
    counts: {
      workouts: preview.workouts,
      activities: preview.activities,
      programmes: preview.programmes,
      routines: preview.routines,
      customExercises: preview.customExercises,
      exercises: preview.exercises,
      sets: preview.sets,
      weeks: preview.weeks,
      recordings: preview.recordings,
      notes: preview.notes,
      calcSnapshots: preview.calcSnapshots,
      substitutions: preview.substitutions,
      progressPhotos: preview.progressPhotos,
    },
    healthCoverage,
    sensorCoverage,
    gpsCoverage,
    dateRange,
    estimates,
    restoreScope,
    restoreOperation,
    stateSummary,
    conflicts,
    categories,
    coverage,
    preview,
  };
}

/** Ordered plain-language lines for the restore preview sheet. */
export function restorePreviewLines(model) {
  if (!model) return [];
  const lines = [
    `${model.kindLabel} · ${model.formatLabel} · created ${model.createdAtLabel}`,
    `From openHybrid ${model.appVersionLabel} · schema ${model.schemaVersion ?? 'legacy'} · ${model.compatibility.label}${model.compatibility.state === 'current' ? '' : ` — ${model.compatibility.detail}`}`,
    `Encryption: ${model.encryptionLabel}`,
    `Workouts: ${formatNumber(model.counts.workouts)} · Activities: ${formatNumber(model.counts.activities)} · Programmes: ${formatNumber(model.counts.programmes)} · Routines: ${formatNumber(model.counts.routines)} · Custom exercises: ${formatNumber(model.counts.customExercises)}`,
    `Health data: ${model.healthCoverage.summary}`,
    `Sensor streams: ${model.sensorCoverage.summary} · GPS routes: ${model.gpsCoverage.summary}`,
    `Date range: ${model.dateRange.summary} · Size: ${model.estimates.summary}`,
    ...model.conflicts.lines,
  ];
  if (model.restoreScope) lines.push(`Restore scope: ${model.restoreScope.label} — ${model.restoreScope.detail}`);
  if (model.stateSummary) lines.push(...restoreStateSummaryLines(model.stateSummary));
  return lines;
}
