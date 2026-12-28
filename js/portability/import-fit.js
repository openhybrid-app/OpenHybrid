// @ts-check
// =============================================================================
// FIT IMPORT (js/portability/import-fit.js)
//
// Comprehensive, local FIT import: native-unit binary validation + parsing,
// classification, metrics, streams for IndexedDB, deterministic identity,
// preview/duplicate/match planning, and atomic state+stream commit. Legacy pure
// mapping exports remain below for the older cockpit/batch contract tests.
// =============================================================================
// @ts-check
// =============================================================================
// BATCH FIT IMPORT (js/portability/import-fit.js)
//
// Garmin, Wahoo, Coros and Zwift all export .FIT activity files. The cockpit
// already imports one file into the current slot; this module turns a batch of
// parsed files into dated archived activities so a new phone can be populated
// without opening each slot first.
//
// Pure identity and mapping live here. The Settings handler owns file reading,
// the lazy parser and IndexedDB route writes.
// =============================================================================
import { markStateSlicesDirty } from '../state/split-storage.js';
import { dateKey } from '../dates.js';
import { extractSessionStats } from '../garmin.js';
import { findImportedRunSession, upsertRunSession } from '../state/run-sessions.js';
import { importFitBytes, FIT_LIMITS } from '../fit/fit-engine.js';
import { activityTypeDefinition, activityTypeOptions, normalizeActivityType, activityTypeLabel } from '../activities/classification.js';
import { validateActivityTitle } from '../activities/titles.js';
import { findPotentialManualDuplicates } from '../activities/accounting.js';
import {
  ensureActivityCollections, findImportMatches, applyStandaloneRecording, applyAttachRecording,
  applyLegacyEnrichment, applyRecordingUpdate, getRecording,
} from '../activities/recordings.js';
import { compareRecordings, reconcileActivityStreams } from '../activities/recording-reconcile.js';
import { referencedRecordingIds } from '../state/activity-stream-portability.js';
import {
  getActivityStream, putActivityStreams, deleteActivityStream, pruneActivityStreams,
} from '../db.js';


const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function dayFor(localDate) {
  const [y, m, d] = String(localDate).split('-').map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()];
}

function finiteTs(value) {
  return Number.isFinite(value) && value > 0 ? value : null;
}

function runStats(stats) {
  return {
    avgHR: stats?.avgHR != null ? Math.round(stats.avgHR) : '',
    maxHR: stats?.maxHR != null ? Math.round(stats.maxHR) : '',
    elev: stats?.elevation != null ? Math.round(stats.elevation) : '',
    descent: stats?.descent != null ? Math.round(stats.descent) : '',
    cals: stats?.calories != null ? Math.round(stats.calories) : '',
    avgCadence: stats?.avgCadence != null ? Math.round(stats.avgCadence) : '',
    cadenceUnit: stats?.cadenceUnit || '',
    cadenceNormalization: stats?.cadenceNormalization || null,
    trainingEffect: stats?.trainingEffect != null ? stats.trainingEffect : '',
    anaerobicTE: stats?.anaerobicTE != null ? stats.anaerobicTE : '',
    hrZones: stats?.hrZones || null,
    splits: stats?.splits || null,
    notes: '',
  };
}

/**
 * A parsed FIT document → one import candidate, or null when it has no usable
 * dated activity. Runs are tried first (distance + time); strength files fall
 * back to a time/HR-only gym activity because FIT usually carries no exercise
 * names. Guessing names from a category would corrupt the strength history.
 *
 * @param {any} garminData
 * @returns {null | {
 *   kind:'run'|'gym', localDate:string, day:string, startTs:number,
 *   sessionId:string, weekKey:string, run?:any, gym?:any,
 *   coordinates?:number[][], distanceKm?:number
 * }}
 */
/**
 * A FIT session carries the sport it was recorded as. Walking and hiking files
 * are real activity, but they are not RUNS: importing one as a run would put
 * walked kilometres into run distance and hand a walk a running pace.
 *
 * Defensive on purpose — an unknown shape returns false, which preserves the
 * previous behaviour rather than guessing.
 * @param {any} garminData
 */
export function isWalkingSport(garminData) {
  if (!garminData || typeof garminData !== 'object') return false;
  const sessions = Array.isArray(garminData.sessions) ? garminData.sessions : [];
  const sport = String(
    sessions[0]?.sport
    || garminData.sport
    || garminData.activity?.sport
    || '',
  ).toLowerCase();
  return /walk|hik/.test(sport);
}

export function buildFitCandidate(garminData) {
  if (!garminData || typeof garminData !== 'object') return null;

  const run = extractSessionStats(garminData, true);
  const runStart = run.ok ? finiteTs(run.stats.startTs) : null;
  if (run.ok && run.distanceKm > 0 && runStart) {
    const localDate = dateKey(new Date(runStart));
    const sessionId = `run_fit_${runStart.toString(36)}`;
    return {
      kind: 'run',
      localDate,
      day: dayFor(localDate),
      startTs: runStart,
      sessionId,
      weekKey: `arch:fit:${runStart}`,
      distanceKm: run.distanceKm,
      coordinates: run.coordinates,
      run: {
        dist: run.distanceKm.toFixed(2),
        time: run.time,
        // Preserved so the import lands as the activity it actually was.
        type: isWalkingSport(garminData) ? 'walk' : 'run',
        rpe: '',
        ...runStats(run.stats),
      },
    };
  }

  const gym = extractSessionStats(garminData, false);
  const gymStart = gym.ok ? finiteTs(gym.stats.startTs) : null;
  if (!gym.ok || !gymStart) return null;
  if (gym.time === '0:00' && !(gym.stats.calories > 0)) return null;
  const localDate = dateKey(new Date(gymStart));
  const sessionId = `gym_fit_${gymStart.toString(36)}`;
  return {
    kind: 'gym',
    localDate,
    day: dayFor(localDate),
    startTs: gymStart,
    sessionId,
    weekKey: `arch:fitgym:${gymStart}`,
    gym: {
      time: gym.time,
      ...runStats(gym.stats),
      gymSets: gym.stats.gymSets || null,
    },
  };
}

function baseWeek(candidate) {
  return {
    activationId: 'imported',
    programId: 'imported',
    sessionId: candidate.sessionId,
    sessionTitle: candidate.kind === 'run' ? 'Imported Run' : 'Imported Strength Activity',
    source: 'fit-import',
    sourceActivityId: `fit:${candidate.startTs}`,
    dates: { [candidate.day]: candidate.localDate },
    lifts: { [candidate.day]: {} },
    liftOrder: { [candidate.day]: [] },
    liftMeta: { [candidate.day]: {} },
    notes: { [candidate.day]: '' },
    gymRpe: { [candidate.day]: '' },
    bodyWeight: {},
    gymStats: { [candidate.day]: {} },
    sessionStatus: { [candidate.day]: 'finished' },
    runs: {},
    runSessions: {},
  };
}

/**
 * Map dated candidates into archived weeks. Re-importing the same activity is
 * refused by its start timestamp, the same natural key the cockpit uses.
 *
 * @param {any} state
 * @param {Array<ReturnType<typeof buildFitCandidate>>} candidates
 */
export function applyFitImports(state, candidates) {
  if (!state || typeof state !== 'object') return { added: [], skipped: [] };
  if (!state.weeks || typeof state.weeks !== 'object') state.weeks = {};
  const added = [];
  const skipped = [];

  for (const candidate of candidates || []) {
    if (!candidate) continue;
    if (state.weeks[candidate.weekKey]) { skipped.push(candidate); continue; }

    if (candidate.kind === 'run') {
      if (findImportedRunSession(state, candidate.startTs, 'fit')) {
        skipped.push(candidate);
        continue;
      }
      const week = baseWeek(candidate);
      upsertRunSession(week, candidate.day, candidate.run, {
        sessionId: candidate.sessionId,
        source: 'fit',
        localDate: candidate.localDate,
        startTs: candidate.startTs,
      });
      state.weeks[candidate.weekKey] = week;
      added.push({ ...candidate, week });
      continue;
    }

    if (candidate.kind === 'gym') {
      const week = baseWeek(candidate);
      week.gymStats[candidate.day] = candidate.gym;
      state.weeks[candidate.weekKey] = week;
      added.push({ ...candidate, week });
    }
  }

  return { added, skipped };
}


// ── Comprehensive FIT import service (v0.21) ────────────────────────────────

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const LEGACY_IMPORT_SOURCES = new Set(['fit-import', 'garmin', 'fit-history', 'csv-import']);

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

/**
 * Parse File/Blob-like objects (or pre-read `{ fileName, size, arrayBuffer() }`)
 * with the comprehensive FIT engine. Never throws; failures become items.
 * @param {Array<any>} files
 * @param {{ limits?: Partial<typeof FIT_LIMITS> }} [options]
 */
export async function parseFitFiles(files, options = {}) {
  const list = Array.from(files || []);
  const maxBytes = Number(options.limits?.maxFileBytes) || FIT_LIMITS.maxFileBytes;
  const out = [];
  for (const file of list) {
    const fileName = String(file?.name || file?.fileName || 'activity.fit').slice(0, 160);
    const fileSize = Number(file?.size ?? file?.fileSize) || 0;
    if (fileSize > maxBytes) {
      out.push({ ok: false, fileName, fileSize, error: 'That FIT file is too large to import.' });
      continue;
    }
    try {
      let buffer;
      if (typeof file?.arrayBuffer === 'function') buffer = await file.arrayBuffer();
      else if (file?.bytes instanceof Uint8Array) buffer = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength);
      else if (file?.buffer instanceof ArrayBuffer || ArrayBuffer.isView(file?.buffer)) {
        const view = file.buffer instanceof ArrayBuffer ? new Uint8Array(file.buffer) : new Uint8Array(file.buffer.buffer, file.buffer.byteOffset, file.buffer.byteLength);
        buffer = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
      } else {
        out.push({ ok: false, fileName, fileSize, error: 'That file could not be read.' });
        continue;
      }
      const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      const result = await importFitBytes(bytes, { fileName, fileSize: fileSize || bytes.byteLength, limits: options.limits });
      if (!result?.ok) {
        out.push({ ok: false, fileName, fileSize, error: result?.reason || 'Those FIT files could not be read.' });
        continue;
      }
      out.push({
        ok: true,
        fileName,
        fileSize: fileSize || bytes.byteLength,
        recording: result.recording,
        stream: result.stream,
      });
    } catch (error) {
      out.push({ ok: false, fileName, fileSize, error: 'That FIT file could not be read.' });
    }
  }
  return out;
}

function formatMatchLabel(match) {
  const kind = match.kind === 'run' ? 'run' : match.kind === 'strength' ? 'strength workout' : 'activity';
  let date = match.localDate || '';
  if (date) {
    const parsed = new Date(`${date}T12:00:00`);
    if (Number.isFinite(parsed.getTime())) date = parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  const title = String(match.title || (kind === 'run' ? 'Run' : 'Strength workout')).trim();
  return `${title} (${kind}${date ? ` · ${date}` : ''})`;
}

function formatAlternateMatchLabel(match) {
  const date = match?.localDate || '';
  let shortDate = date;
  if (date) {
    const parsed = new Date(`${date}T12:00:00`);
    if (Number.isFinite(parsed.getTime())) shortDate = parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  const title = String(match?.title || 'saved recording').trim();
  return `${title}${shortDate ? ` (${shortDate})` : ''}`;
}

/**
 * Build the preview model the import modal renders and the plan reads. Duplicate
 * detection is by deterministic recording id; legacy matches are suggestions
 * only — attachment is never auto-selected. Alternate exports with a distinct
 * id default to skip and require an explicit merge/replace/new choice.
 * @param {any} state
 * @param {Array<any>} parsedItems
 */
export function previewFitItems(state, parsedItems) {
  const items = [];
  for (let index = 0; index < (parsedItems || []).length; index += 1) {
    const item = parsedItems[index];
    const key = `fit-${index}-${item?.recording?.id || 'file'}`;
    if (!item?.ok) {
      items.push({
        key, index, status: 'error', fileName: item?.fileName || 'activity.fit',
        fileSize: item?.fileSize || 0, error: item?.error || 'That FIT file could not be read.',
      });
      continue;
    }
    const recording = item.recording;
    const found = findImportMatches(state, recording);
    const duplicate = found.duplicateRecording === true;
    const reconciliation = found.reconciliation || null;
    const alternateMatches = (found.alternateRecordingMatches || []).slice(0, 4);
    const matchOptions = (found.matches || []).filter((match) => match && match.activityId && !match.conflict).slice(0, 6);
    const options = [];
    if (duplicate) {
      options.push({ value: 'skip', label: 'Skip — already imported' });
      options.push({
        value: 'update',
        label: reconciliation?.relation === 'existing-richer'
          ? 'Update saved recording (keep richer saved data)'
          : 'Update saved recording data',
      });
      if (reconciliation?.conflict) {
        options.push({ value: 'replace', label: 'Replace saved sensor data (destructive)' });
      }
    } else if (alternateMatches.length) {
      // Alternate exports of a saved workout are potential matches only: never
      // auto-merge and never silently create a second row.
      options.push({ value: 'skip', label: 'Skip — matches a saved recording' });
      alternateMatches.forEach((alt, altIndex) => {
        options.push({
          value: `update-match:${altIndex}`,
          label: `Update ${formatAlternateMatchLabel(alt)} (keep richer data)`,
        });
        options.push({
          value: `replace-match:${altIndex}`,
          label: `Replace sensor data for ${formatAlternateMatchLabel(alt)} (destructive)`,
        });
      });
      options.push({ value: 'new', label: `Import as separate new ${activityTypeLabel(recording.activityType).toLowerCase()} activity` });
    } else {
      options.push({ value: 'new', label: `Import as new ${activityTypeLabel(recording.activityType).toLowerCase()} activity` });
      matchOptions.forEach((match, matchIndex) => {
        const legacy = LEGACY_IMPORT_SOURCES.has(String(match.weekSource || ''));
        const kind = legacy ? 'enrich' : 'attach';
        options.push({
          value: `${kind}:${matchIndex}`,
          label: legacy ? `Enrich ${formatMatchLabel(match)}` : `Attach to ${formatMatchLabel(match)}`,
        });
      });
    }
    const selectedType = normalizeActivityType(
      duplicate ? (found.existingRecording?.activityType || recording.activityType) : recording.activityType,
      recording.activityType || 'other',
    );
    const canEditTitle = !duplicate && alternateMatches.length === 0;
    const manualMatches = findPotentialManualDuplicates(state, recording);
    const manualWarnings = manualMatches.map((match) => `Possible duplicate manual activity: “${match.title}” on ${match.localDate}. ${match.reason} Importing creates a separate activity until you explicitly link or remove one — nothing is auto-merged.`);
    const baseWarnings = Array.isArray(recording.warnings) ? recording.warnings : [];
    items.push({
      key, index, status: 'ready', fileName: item.fileName, fileSize: item.fileSize,
      recording, stream: item.stream,
      duplicate,
      existingRecording: found.existingRecording || null,
      reconciliation,
      alternateMatches,
      matches: matchOptions,
      manualMatches,
      options,
      defaultMode: duplicate || alternateMatches.length ? 'skip' : 'new',
      selectedType,
      types: activityTypeOptions(),
      canEditTitle,
      titleValue: recording.originalTitle || recording.title || '',
      warnings: [...baseWarnings, ...manualWarnings],
    });
  }
  return items;
}

/**
 * Resolve UI choices into executable actions. Unknown modes, missing matches
 * and invalid titles become explicit failed actions instead of throwing.
 * @param {any[]} previewItems
 * @param {Record<string, { mode?: string, activityType?: string, title?: string }>} [choices]
 */
export function buildFitImportPlan(previewItems, choices = {}) {
  const actions = [];
  for (const item of previewItems || []) {
    if (item.status === 'error') {
      actions.push({ kind: 'error', fileName: item.fileName, error: item.error });
      continue;
    }
    const choice = choices[item.key] || {};
    const mode = String(choice.mode || item.defaultMode || 'new');
    const allowed = new Set((item.options || []).map((option) => option.value));
    if (!allowed.has(mode)) {
      actions.push({ kind: 'error', fileName: item.fileName, recordingId: item.recording?.id || null, error: 'Choose how to import this file.' });
      continue;
    }
    if (mode === 'skip') {
      actions.push({
        kind: 'skip', fileName: item.fileName, recordingId: item.recording?.id || null,
        activityType: item.recording?.activityType || null,
      });
      continue;
    }
    const recording = clone(item.recording);
    const selectedType = normalizeActivityType(choice.activityType || recording.activityType, recording.activityType || 'other');
    if (selectedType !== recording.activityType) {
      recording.activityType = selectedType;
      recording.activityTypeSource = 'user';
      recording.activityClass = activityTypeDefinition(selectedType).kind;
    }
    let customTitle = null;
    if (item.canEditTitle && choice.title != null && String(choice.title).trim() !== '' && String(choice.title).trim() !== String(item.titleValue || '').trim()) {
      const checked = validateActivityTitle(choice.title);
      if (checked.ok === false) {
        actions.push({ kind: 'error', fileName: item.fileName, recordingId: recording.id, error: checked.error });
        continue;
      }
      customTitle = checked.title;
    }
    if (mode === 'new' || mode === 'update' || mode === 'replace') {
      actions.push({
        kind: mode, recording, stream: item.stream, fileName: item.fileName,
        fileSize: item.fileSize, customTitle: mode === 'new' ? customTitle : null,
        targetRecordingId: mode === 'new' ? null : recording.id,
        originalTitle: item.recording?.originalTitle || item.recording?.title || '',
      });
      continue;
    }
    if (mode.startsWith('update-match:') || mode.startsWith('replace-match:')) {
      const [kindRaw, altIndexRaw] = mode.split(':');
      const alternate = (item.alternateMatches || [])[Number(altIndexRaw)];
      if (!alternate?.recordingId) {
        actions.push({ kind: 'error', fileName: item.fileName, recordingId: recording.id, error: 'The matched saved recording is no longer available.' });
        continue;
      }
      actions.push({
        kind: kindRaw === 'replace-match' ? 'replace' : 'update',
        recording, stream: item.stream, fileName: item.fileName, fileSize: item.fileSize,
        customTitle: null, targetRecordingId: alternate.recordingId, match: alternate,
        originalTitle: item.recording?.originalTitle || item.recording?.title || '',
      });
      continue;
    }
    const [kind, matchIndexRaw] = mode.split(':');
    const match = (item.matches || [])[Number(matchIndexRaw)];
    if ((kind !== 'attach' && kind !== 'enrich') || !match) {
      actions.push({ kind: 'error', fileName: item.fileName, recordingId: recording.id, error: 'The selected workout is no longer available.' });
      continue;
    }
    actions.push({
      kind, recording, stream: item.stream, match, fileName: item.fileName,
      fileSize: item.fileSize, customTitle,
      originalTitle: item.recording?.originalTitle || item.recording?.title || '',
    });
  }
  return actions;
}

function snapshotState(state) {
  return JSON.parse(JSON.stringify(state || {}));
}

function applyStateInPlace(target, source) {
  for (const key of Object.keys(target)) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) delete target[key];
  }
  for (const [key, value] of Object.entries(source)) target[key] = value;
}

/**
 * Commit a FIT import plan atomically across appState and IndexedDB streams.
 *
 * @param {any} state live appState object (mutated in place only on success)
 * @param {any[]} actions from buildFitImportPlan
 * @param {{
 *   saveState?: (suppressToast?: boolean) => Promise<boolean>|boolean,
 *   getStream?: (id:string)=>Promise<any|null>,
 *   putStreams?: (streams:any[])=>Promise<{ok:boolean,written:number}>,
 *   deleteStream?: (id:string)=>Promise<boolean>,
 *   pruneStreams?: (ids:Iterable<string>)=>Promise<{ok:boolean,removed:number}>,
 * }} [deps]
 */
export async function commitFitImportActions(state, actions, deps = {}) {
  const streams = {
    get: deps.getStream || getActivityStream,
    put: deps.putStreams || putActivityStreams,
    del: deps.deleteStream || deleteActivityStream,
    prune: deps.pruneStreams || pruneActivityStreams,
  };
  const saveState = deps.saveState || (async () => true);
  if (!isRecord(state)) return { ok: false, reason: 'missing-state', error: 'Training data is not ready.' };
  let baseline;
  let working;
  try {
    baseline = snapshotState(state);
    working = clone(baseline);
  } catch {
    return { ok: false, reason: 'state-serialize-failed', error: 'Training data could not be prepared for import.' };
  }
  ensureActivityCollections(working);
  const results = [];
  const streamsToWrite = new Map();
  const priorStreams = new Map();
  const baselineLoaded = new Set();
  const replacedIds = new Set();

  const streamWithId = (stream, id) => ({ ...stream, id, recordingId: id });
  const loadBaselineStream = async (id) => {
    if (baselineLoaded.has(id)) return { ok: true, prior: priorStreams.get(id) ?? null };
    try {
      const prior = await streams.get(id);
      priorStreams.set(id, prior ?? null);
      baselineLoaded.add(id);
      return { ok: true, prior: prior ?? null };
    } catch {
      return { ok: false };
    }
  };
  const rollbackStreams = async (list) => {
    /** @type {Array<{id:string, operation:string, message:string}>} */
    const errors = [];
    for (const stream of list) {
      const prior = priorStreams.get(stream.id);
      try {
        if (prior) {
          const restored = await streams.put([prior]);
          if (restored && restored.ok === false) {
            errors.push({ id: stream.id, operation: 'restore', message: 'previous sensor stream could not be restored' });
          }
        } else {
          const removed = await streams.del(stream.id);
          if (removed === false) {
            errors.push({ id: stream.id, operation: 'delete', message: 'new sensor stream could not be removed' });
          }
        }
      } catch {
        errors.push({
          id: stream.id,
          operation: prior ? 'restore' : 'delete',
          message: prior ? 'previous sensor stream could not be restored' : 'new sensor stream could not be removed',
        });
      }
    }
    return { failed: errors.length > 0, errors };
  };
  const rollbackMessage = (base, rollback) => {
    if (!rollback.failed) return base;
    const count = rollback.errors.length;
    return `${base} Sensor data rollback also failed for ${count} recording${count === 1 ? '' : 's'}; check the saved activity data before importing again.`;
  };

  for (const action of actions || []) {
    const fileName = action.fileName || 'activity.fit';
    if (action.kind === 'error') {
      results.push({ status: 'failed', fileName, recordingId: action.recordingId || null, error: action.error || 'Import failed.' });
      continue;
    }
    if (action.kind === 'skip') {
      results.push({
        status: 'skipped', fileName, recordingId: action.recordingId || null,
        activityType: action.activityType || null, reason: 'Already imported',
      });
      continue;
    }
    const recording = action.recording;
    if (!recording || !recording.id) {
      results.push({ status: 'failed', fileName, recordingId: null, error: 'Recording identity is missing.' });
      continue;
    }
    try {
      if (action.kind === 'new') {
        const res = applyStandaloneRecording(working, recording, { stream: action.stream });
        if (!res.ok) {
          results.push({
            status: res.reason === 'already-imported' ? 'skipped' : 'failed', fileName, recordingId: recording.id,
            activityType: recording.activityType, error: res.reason === 'already-imported' ? 'Already imported.' : 'This activity could not be added.',
          });
          continue;
        }
        if (action.stream) streamsToWrite.set(recording.id, streamWithId(action.stream, recording.id));
        if (action.customTitle) {
          const currentId = res.activityId;
          const checked = validateActivityTitle(action.customTitle);
          if (checked.ok && checked.title !== (action.originalTitle || '').trim()) {
            working.activityTitles[currentId] = { title: checked.title, updatedAt: Date.now() };
          }
        }
        results.push({
          status: 'imported', fileName, recordingId: recording.id, activityId: res.activityId,
          weekKey: res.weekKey, day: res.day, activityType: recording.activityType,
          title: recording.originalTitle || recording.title || '',
        });
      } else if (action.kind === 'update' || action.kind === 'replace') {
        const targetId = action.targetRecordingId || recording.id;
        const existing = getRecording(working, targetId);
        if (!existing) {
          results.push({ status: 'failed', fileName, recordingId: targetId, error: 'The saved recording could not be found.', activityType: recording.activityType });
          continue;
        }
        const mode = action.kind === 'replace' ? 'replace' : 'merge';
        const comparison = compareRecordings(recording, existing);
        let reconciledStream = null;
        let streamReport = null;
        if (action.stream) {
          const loaded = await loadBaselineStream(targetId);
          if (!loaded.ok) {
            return { ok: false, reason: 'stream-read-failed', error: 'Activity sensor data could not be read safely. Nothing was imported.', results };
          }
          const baseStream = streamsToWrite.get(targetId) || loaded.prior;
          const reconciled = reconcileActivityStreams(baseStream, action.stream, { mode, recordingId: targetId });
          reconciledStream = reconciled.stream;
          streamReport = reconciled.report;
        } else if (mode === 'merge' && streamsToWrite.has(targetId)) {
          reconciledStream = streamsToWrite.get(targetId);
        }
        const res = applyRecordingUpdate(working, recording, existing, {
          mode,
          stream: action.stream || null,
          reconciledStream,
          streamReport,
          comparison,
          targetRecordingId: targetId,
          now: Date.now(),
        });
        if (!res.ok) {
          results.push({ status: 'failed', fileName, recordingId: targetId, error: 'The saved recording could not be updated.', activityType: recording.activityType });
          continue;
        }
        if (reconciledStream) streamsToWrite.set(targetId, streamWithId(reconciledStream, targetId));
        results.push({
          status: 'updated', fileName, recordingId: targetId, sourceRecordingId: recording.id,
          activityId: res.activityId, weekKey: existing.attachedWeekKey, day: existing.attachedDay,
          activityType: res.recording.activityType, mode: action.kind,
          reconciliation: streamReport,
        });
      } else if (action.kind === 'attach' || action.kind === 'enrich') {
        const match = action.match;
        const existingForIncoming = getRecording(working, recording.id);
        let reconciledStream = null;
        let streamReport = null;
        if (action.stream) {
          if (existingForIncoming) {
            const loaded = await loadBaselineStream(recording.id);
            if (!loaded.ok) {
              return { ok: false, reason: 'stream-read-failed', error: 'Activity sensor data could not be read safely. Nothing was imported.', results };
            }
            const baseStream = streamsToWrite.get(recording.id) || loaded.prior;
            const reconciled = reconcileActivityStreams(baseStream, action.stream, { mode: 'merge', recordingId: recording.id });
            reconciledStream = reconciled.stream;
            streamReport = reconciled.report;
          } else {
            reconciledStream = streamWithId(action.stream, recording.id);
          }
        }
        const res = action.kind === 'attach'
          ? applyAttachRecording(working, recording, match, {
            stream: reconciledStream || action.stream, reconciledStream, streamReport,
            reconcileStandalone: action.reconcileStandalone === true,
          })
          : applyLegacyEnrichment(working, recording, match, { stream: reconciledStream || action.stream, reconciledStream, streamReport });
        if (!res.ok) {
          results.push({
            status: 'failed', fileName, recordingId: recording.id,
            error: res.reason === 'recording-exists-standalone' ? 'This recording already belongs to a separate activity.' : 'The selected workout could not be updated.',
            activityType: recording.activityType,
          });
          continue;
        }
        if (res.replacedRecordingId) replacedIds.add(res.replacedRecordingId);
        if (reconciledStream) streamsToWrite.set(recording.id, streamWithId(reconciledStream, recording.id));
        if (action.customTitle && res.activityId) {
          const checked = validateActivityTitle(action.customTitle);
          if (checked.ok && checked.title !== (action.originalTitle || '').trim()) {
            working.activityTitles[res.activityId] = { title: checked.title, updatedAt: Date.now() };
          }
        }
        results.push({
          status: action.kind === 'attach' ? 'attached' : 'enriched', fileName,
          recordingId: recording.id, activityId: res.activityId, weekKey: res.weekKey, day: res.day,
          activityType: recording.activityType, reconciliation: streamReport,
        });
      }
    } catch (error) {
      results.push({ status: 'failed', fileName, recordingId: recording.id, activityType: recording.activityType, error: 'This activity could not be added.' });
    }
  }

  const countStatus = (list, status) => list.filter((result) => result.status === status).length;
  const changeCount = countStatus(results, 'imported') + countStatus(results, 'updated') + countStatus(results, 'attached') + countStatus(results, 'enriched');
  if (changeCount === 0) {
    return {
      ok: true, results,
      counts: {
        imported: 0, updated: 0, attached: 0, enriched: 0,
        skipped: countStatus(results, 'skipped'), failed: countStatus(results, 'failed'),
      },
      totalChanged: 0, writtenStreams: 0, cleanupFailed: false,
      cleanupErrors: [], rollbackFailed: false, rollbackErrors: [],
    };
  }
  const keepIds = new Set(referencedRecordingIds(working));
  const writeList = [...streamsToWrite.values()].filter((stream) => keepIds.has(stream.id));
  if (writeList.length) {
    let written;
    try { written = await streams.put(writeList); }
    catch { written = { ok: false }; }
    if (!written?.ok) {
      const rollback = await rollbackStreams(writeList);
      return {
        ok: false,
        reason: 'stream-save-failed',
        error: rollbackMessage('Activity sensor data could not be saved on this device. Nothing was imported.', rollback),
        rollbackFailed: rollback.failed,
        rollbackErrors: rollback.errors,
        results,
      };
    }
  }

  applyStateInPlace(state, working);
  let saved = true;
  try {
    markStateSlicesDirty({ allArchives: true, recordings: true });
    const saveResult = await saveState(true);
    saved = saveResult !== false;
  } catch {
    saved = false;
  }
  if (!saved) {
    applyStateInPlace(state, baseline);
    const rollback = await rollbackStreams(writeList);
    return {
      ok: false,
      reason: 'state-save-failed',
      error: rollbackMessage('This device could not save the imported activities. Nothing was imported.', rollback),
      rollbackFailed: rollback.failed,
      rollbackErrors: rollback.errors,
      results,
    };
  }

  let cleanupFailed = false;
  const cleanupErrors = [];
  for (const id of replacedIds) {
    if (writeList.some((stream) => stream.id === id)) continue;
    try {
      const ok = await streams.del(id);
      if (ok === false) { cleanupFailed = true; cleanupErrors.push({ id, operation: 'delete', message: 'replaced sensor stream could not be removed' }); }
    } catch {
      cleanupFailed = true;
      cleanupErrors.push({ id, operation: 'delete', message: 'replaced sensor stream could not be removed' });
    }
  }
  try {
    const pruned = await streams.prune(keepIds);
    if (pruned && pruned.ok === false) {
      cleanupFailed = true;
      cleanupErrors.push({ operation: 'prune', message: 'unreferenced sensor streams could not be pruned' });
    }
  } catch {
    cleanupFailed = true;
    cleanupErrors.push({ operation: 'prune', message: 'unreferenced sensor streams could not be pruned' });
  }

  const count = (status) => results.filter((result) => result.status === status).length;
  const counts = {
    imported: count('imported'), updated: count('updated'), attached: count('attached'),
    enriched: count('enriched'), skipped: count('skipped'), failed: count('failed'),
  };
  return {
    ok: true,
    results,
    counts,
    totalChanged: counts.imported + counts.updated + counts.attached + counts.enriched,
    writtenStreams: writeList.length,
    cleanupFailed,
    cleanupErrors,
    rollbackFailed: false,
    rollbackErrors: [],
  };
}

/** Human summary used by toasts after an import. */
export function summarizeFitImportResult(result) {
  if (!result?.ok) return result?.error || 'Import failed.';
  const c = result.counts || {};
  const parts = [];
  if (c.imported) parts.push(`${c.imported} added`);
  if (c.updated) parts.push(`${c.updated} updated`);
  if (c.attached) parts.push(`${c.attached} attached`);
  if (c.enriched) parts.push(`${c.enriched} enriched`);
  if (c.skipped) parts.push(`${c.skipped} skipped`);
  if (c.failed) parts.push(`${c.failed} failed`);
  if (!parts.length) return 'Nothing changed.';
  return `FIT import: ${parts.join(' · ')}${result.cleanupFailed ? ' (some orphaned sensor data could not be cleaned up)' : ''}`;
}
