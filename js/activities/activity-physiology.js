// @ts-check
import { recordingMatchesSession } from './attachment-scope.js';
import { strengthActivityKey, runActivityKey } from './titles.js';
// =============================================================================
// WORKOUT PHYSIOLOGICAL ENRICHMENT (js/activities/activity-physiology.js)
//
// Pure adapter joining an OpenHybrid strength/run workout with its genuinely
// linked Garmin/sensor recording. OpenHybrid remains authoritative for sets,
// exercises, load, RIR and volume; the recording only contributes real sensor
// summaries, timestamped samples and cautious derived observations. Set
// completion timestamps are points — never fabricated set intervals/rest periods.
// =============================================================================
import {
  formatDistance, formatDuration, isCompletedSet, isWarmupSet, isValidWorkingSet,
  setCompletedReps, setModeOf, setVolume,
} from '../set-utils.js';
import { parseStrengthDurationSeconds } from '../strength/duration.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { getRecording } from './recordings.js';
import { runSessionsForDay } from '../state/run-sessions.js';
import { accountStrengthSet } from '../workout/volume-accounting.js';

const MIN_VALID_HR = 20;
const MAX_VALID_HR = 250;
const DEFAULT_HR_TOLERANCE_SEC = 90;
const MIN_HR_TOLERANCE_SEC = 15;

const finite = (value) => {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const validHr = (value) => {
  const n = finite(value);
  return n != null && n >= MIN_VALID_HR && n <= MAX_VALID_HR ? n : null;
};

const roundSec = (value) => Math.round(Number(value) * 10) / 10;

export function formatPhysiologyNumber(value, digits = 1) {
  const n = finite(value);
  if (n == null) return '';
  return String(Math.round(n * 10 ** digits) / 10 ** digits);
}

export function formatComfortableDuration(seconds) {
  const n = finite(seconds);
  if (n == null || n < 0) return '';
  const total = Math.round(n);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function setTypeLabelOf(set) {
  const code = String(set?.type || '').toUpperCase();
  if (code === 'W' || set?.isWarmup) return 'Warm-up';
  if (code === 'D') return 'Drop';
  if (code === 'F') return 'AMRAP';
  return 'Working';
}

function displayLoadValue(value, unit) {
  const n = finite(value);
  if (n == null || n <= 0) return '—';
  const converted = fromCanonicalWeight(n, unit);
  const rounded = Math.round((Number.isFinite(converted) ? converted : n) * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/** Compact, convention-aware Weight column text. Never changes stored work. */
function setWeightText(set, unit) {
  const calc = set?.calc && typeof set.calc === 'object' ? set.calc : null;
  const mode = calc?.loadMode || set?.loadMode || (set?.bw === true ? 'bodyweight' : null);
  if (mode === 'bodyweight') return 'BW';
  if (mode === 'assisted') {
    const assist = finite(set?.assistKg);
    return assist != null && assist > 0 ? `A ${displayLoadValue(assist, unit)} ${unit}` : 'Assist';
  }
  if (mode === 'banded') {
    const weight = displayLoadValue(set?.w, unit);
    return weight === '—' ? 'Band' : `${weight} ${unit} band`;
  }
  const weight = finite(set?.w);
  if (weight == null || weight <= 0) return 'BW';
  let text = `${displayLoadValue(weight, unit)} ${unit}`;
  const perImplement = (calc?.weightEntry === 'per-implement' && Number(calc?.implementsMovedPerRep) > 1)
    || ['each', 'per-side'].includes(String(set?.basis || ''));
  if (perImplement) text += unit === 'kg' ? ' each' : ' ea';
  else if (calc?.sideLogging === 'independent') text += ' /side';
  if (calc?.optionalAddedResistance === true) text = `+${text}`;
  return text;
}

/** Compact Reps column text, preserving timed/distance shapes. */
function setTargetText(set) {
  const mode = setModeOf(set);
  if (mode === 'time') return `${Math.round(finite(set?.sec) || 0)} s`;
  if (mode === 'distance') return `${formatDistance(finite(set?.dist) || 0)} m`;
  const reps = parseInt(set?.r, 10) || 0;
  return reps > 0 ? String(reps) : '—';
}

/** Human-readable convention detail for the progressive-disclosure panel. */
function setLoadDetail(set, unit) {
  const calc = set?.calc && typeof set.calc === 'object' ? set.calc : null;
  const mode = calc?.loadMode || set?.loadMode || (set?.bw === true ? 'bodyweight' : null);
  if (mode === 'bodyweight') return 'Bodyweight — no external load counted';
  if (mode === 'assisted') {
    const assist = finite(set?.assistKg);
    return assist != null && assist > 0
      ? `Assistance ${displayLoadValue(assist, unit)} ${unit} · body mass never counted`
      : 'Assisted bodyweight · body mass never counted';
  }
  if (mode === 'banded') return 'Band resistance · body mass never counted';
  const weight = finite(set?.w);
  if (weight == null || weight <= 0) return 'Unweighted bodyweight set';
  if (calc?.weightEntry === 'per-implement' && Number(calc?.implementsMovedPerRep) > 1) {
    return `${displayLoadValue(weight, unit)} ${unit} per hand/implement`;
  }
  if (calc?.sideLogging === 'independent') return `${displayLoadValue(weight, unit)} ${unit} per side`;
  if (calc?.optionalAddedResistance === true) return `${displayLoadValue(weight, unit)} ${unit} added resistance · body mass never counted`;
  return `${displayLoadValue(weight, unit)} ${unit} external load`;
}

function setRecordedDurationPlaceholder(set, unit, weightUnit) {
  return {
    mode: setModeOf(set),
    weightKg: finite(parseFloat(set?.w)) ?? 0,
    weightText: setWeightText(set, weightUnit),
    targetText: setTargetText(set),
    loadDetail: setLoadDetail(set, weightUnit),
    setTypeCode: String(set?.type || '').toUpperCase(),
    typeLabel: setTypeLabelOf(set),
    recordedDurationSec: null,
    recordedDurationEvidence: null,
  };
}

function formatSetLoad(set, unit, weightUnit) {
  const mode = setModeOf(set);
  const weight = parseFloat(set?.w);
  const load = Number.isFinite(weight) && weight > 0 && weightUnit !== 'bodyweight'
    ? `${Math.round((fromCanonicalWeight(weight, unit) || 0) * 10) / 10} ${unit}`
    : '';
  if (mode === 'time') return `${Math.round(Number(set?.sec) || 0)} s${load ? ` · +${load}` : ''}`;
  if (mode === 'distance') return `${Math.round(Number(set?.dist) || 0)} m${load ? ` · +${load}` : ''}`;
  const reps = parseInt(set?.r, 10) || 0;
  return `${load ? `${load} × ` : ''}${reps} rep${reps === 1 ? '' : 's'}`;
}

/** Collect authoritative strength performance + optional real completion times. */
export function collectStrengthPerformance(state, weekKey, day) {
  const week = state?.weeks?.[weekKey];
  const lifts = week?.lifts?.[day] || {};
  const stats = week?.gymStats?.[day] || {};
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const exercises = [];
  /** @type {any[]} */
  const exerciseBreakdown = [];
  /** @type {any[]} */
  const volumeRows = [];
  /** @type {any[]} */
  const setMarkers = [];
  let workingSets = 0;
  let warmupSets = 0;
  let partialSets = 0;
  let totalReps = 0;
  let volume = 0;
  let partialVolume = 0;
  let warmupVolume = 0;
  let structuredSets = 0;
  let structuredSegments = 0;
  let rirSum = 0;
  let rirCount = 0;
  let markerSeq = 0;
  const liftOrder = Array.isArray(week?.liftOrder?.[day]) ? week.liftOrder[day] : [];
  const names = Object.keys(lifts).sort((a, b) => {
    const ai = liftOrder.indexOf(a);
    const bi = liftOrder.indexOf(b);
    return (ai === -1 ? liftOrder.length : ai) - (bi === -1 ? liftOrder.length : bi);
  });
  for (const exercise of names) {
    const sets = lifts[exercise];
    if (!Array.isArray(sets)) continue;
    let exerciseWorking = 0;
    let exerciseWarmups = 0;
    let exercisePartial = 0;
    let exerciseWarmupVolume = 0;
    let exercisePartialVolume = 0;
    let exerciseStructured = 0;
    let exerciseStructuredSegments = 0;
    let exerciseVolume = 0;
    let exerciseReps = 0;
    let exerciseRirSum = 0;
    let exerciseRirCount = 0;
    let setNumber = 0;
    /** @type {any[]} */
    const exerciseSets = [];
    for (const set of sets) {
      if (!set || typeof set !== 'object') continue;
      const account = accountStrengthSet(set);
      if (account.warmup) {
        if (!isCompletedSet(set)) continue;
        warmupSets += 1;
        exerciseWarmups += 1;
        const warmupSetVolume = Number(account.warmupVolumeKg) || 0;
        warmupVolume += warmupSetVolume;
        exerciseWarmupVolume += warmupSetVolume;
        const rir = finite(set.rir) ?? (finite(set.rpe) != null ? 10 - Number(set.rpe) : null);
        const ts = finite(set.completedAt);
        exerciseSets.push({
          kind: 'warmup',
          setNumber: null,
          label: 'Warm-up',
          loadText: formatSetLoad(set, unit, unit),
          rir,
          reps: setCompletedReps(set),
          ...setRecordedDurationPlaceholder(set, unit, unit),
          timestamp: ts != null && ts > 0 ? ts : null,
          completedAt: ts != null && ts > 0 ? ts : null,
          markerId: null,
          nearbyHR: null,
        });
        continue;
      }
      if (account.partial) {
        partialSets += 1;
        exercisePartial += 1;
        const partialSetVolume = Number(account.partialVolumeKg) || 0;
        partialVolume += partialSetVolume;
        exercisePartialVolume += partialSetVolume;
        continue;
      }
      if (!account.working) continue;
      setNumber += 1;
      exerciseWorking += 1;
      workingSets += 1;
      if (account.structured === true) {
        exerciseStructured += 1;
        structuredSets += 1;
        exerciseStructuredSegments += Number(account.segmentCount) || 0;
        structuredSegments += Number(account.segmentCount) || 0;
      }
      const reps = setCompletedReps(set);
      totalReps += reps;
      exerciseReps += reps;
      const setVol = Number(account.workingVolumeKg) || 0;
      exerciseVolume += setVol;
      volume += setVol;
      const rir = finite(set.rir) ?? (finite(set.rpe) != null ? 10 - Number(set.rpe) : null);
      if (rir != null) {
        exerciseRirSum += rir;
        exerciseRirCount += 1;
        rirSum += rir;
        rirCount += 1;
      }
      const loadText = formatSetLoad(set, unit, unit);
      const ts = finite(set.completedAt);
      const hasTimestamp = ts != null && ts > 0;
      const markerId = hasTimestamp ? `set-${++markerSeq}` : null;
      exerciseSets.push({
        kind: 'working',
        setNumber,
        label: `Set ${setNumber}`,
        loadText,
        rir,
        reps,
        ...setRecordedDurationPlaceholder(set, unit, unit),
        timestamp: hasTimestamp ? ts : null,
        completedAt: hasTimestamp ? ts : null,
        markerId,
        nearbyHR: null,
      });
      if (hasTimestamp) {
        setMarkers.push({
          markerId,
          exercise,
          setNumber,
          timestamp: ts,
          completedAt: ts,
          loadText,
          rir,
          reps,
          label: `${exercise} · Set ${setNumber} · ${loadText}${rir != null ? ` · ${formatPhysiologyNumber(rir, 1)} RIR` : ''}`,
          elapsedSec: null,
          nearbyHR: null,
        });
      }
    }
    if (exerciseWorking > 0 || exercisePartial > 0) {
      if (exerciseWorking > 0) exercises.push(exercise);
      // Attach the exercise aggregate to the markers for quick breakdowns.
      for (const marker of setMarkers) {
        if (marker.exercise === exercise) {
          marker.exerciseWorkingSets = exerciseWorking;
          marker.exerciseVolume = exerciseVolume;
          marker.exerciseAvgRir = exerciseRirCount ? exerciseRirSum / exerciseRirCount : null;
        }
      }
      const group = {
        exercise,
        workingSets: exerciseWorking,
        warmupSets: exerciseWarmups,
        partialSets: exercisePartial,
        partialVolume: Math.round(exercisePartialVolume),
        warmupVolume: Math.round(exerciseWarmupVolume),
        structuredSets: exerciseStructured,
        structuredSegments: exerciseStructuredSegments,
        reps: exerciseReps,
        volume: Math.round(exerciseVolume),
        avgRir: exerciseRirCount ? Math.round((exerciseRirSum / exerciseRirCount) * 10) / 10 : null,
        sets: exerciseSets,
      };
      volumeRows.push(group);
      if (exerciseWorking > 0) exerciseBreakdown.push(group);
    }
  }
  setMarkers.sort((a, b) => a.timestamp - b.timestamp || a.setNumber - b.setNumber);
  const startTs = finite(stats.startTs);
  const finishedAt = finite(stats.finishedAt)
    ?? (() => {
      const iso = Date.parse(String(week?.sessionSummary?.[day]?.finishedAt || ''));
      return Number.isFinite(iso) ? iso : null;
    })();
  const loggedDuration = parseStrengthDurationSeconds(stats.time);
  const durationSec = loggedDuration != null && loggedDuration > 0
    ? loggedDuration
    : (startTs != null && finishedAt != null && finishedAt > startTs ? Math.round((finishedAt - startTs) / 1000) : null);
  return {
    exercises,
    exerciseBreakdown,
    volumeRows,
    workingSets,
    warmupSets,
    partialSets,
    totalReps,
    volume: Math.round(volume),
    partialVolume: Math.round(partialVolume),
    warmupVolume: Math.round(warmupVolume),
    structuredSets,
    structuredSegments,
    avgRir: rirCount ? Math.round((rirSum / rirCount) * 10) / 10 : null,
    startTs,
    finishedAt,
    durationSec,
    setMarkers,
    hasSetTimestamps: setMarkers.length > 0,
    weightUnit: unit,
  };
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function intervalSummary(values) {
  const clean = values.filter((value) => Number.isFinite(value) && value > 0).map(roundSec);
  if (!clean.length) return null;
  return {
    count: clean.length,
    minSec: Math.min(...clean),
    medianSec: roundSec(median(clean) ?? 0),
    maxSec: Math.max(...clean),
  };
}

/**
 * Normalise recorded HR samples without inventing readings:
 * - missing timestamps use elapsedSec when the recording start is known;
 * - invalid timestamps/HR are dropped;
 * - out-of-order entries are sorted;
 * - duplicate timestamps keep one deterministic reading.
 */
function normalizeHrSamples(samples, startTs) {
  const entries = [];
  const source = Array.isArray(samples) ? samples : [];
  source.forEach((sample, index) => {
    if (!sample || typeof sample !== 'object') return;
    const hr = validHr(sample.hr);
    if (hr == null) return;
    let timestamp = finite(sample.timestamp);
    if (timestamp == null && startTs != null) {
      const elapsed = finite(sample.elapsedSec);
      if (elapsed != null && elapsed >= 0) timestamp = startTs + elapsed * 1000;
    }
    if (timestamp == null || timestamp <= 0) return;
    const elapsedSec = finite(sample.elapsedSec);
    entries.push({
      timestamp,
      hr,
      elapsedSec: elapsedSec != null && elapsedSec >= 0 ? elapsedSec : null,
      sourceIndex: index,
    });
  });
  entries.sort((a, b) => a.timestamp - b.timestamp || a.sourceIndex - b.sourceIndex);
  const deduped = [];
  for (const entry of entries) {
    const previous = deduped[deduped.length - 1];
    if (previous && previous.timestamp === entry.timestamp) continue;
    deduped.push(entry);
  }
  return deduped;
}

function sampleIntervalSummary(hrSamples) {
  const intervals = [];
  for (let i = 1; i < hrSamples.length; i += 1) {
    const gap = (hrSamples[i].timestamp - hrSamples[i - 1].timestamp) / 1000;
    if (gap > 0) intervals.push(gap);
  }
  return intervalSummary(intervals);
}

/**
 * Conservative proximity window derived from the recording's real cadence.
 * A 60 s watcher allows ±90 s; a dense 1 s stream allows only ±15 s so a set
 * completion is never attributed to a sample far away in another effort.
 */
function hrProximityToleranceSec(cadenceMedianSec) {
  const cadence = finite(cadenceMedianSec);
  if (cadence == null || cadence <= 0) return DEFAULT_HR_TOLERANCE_SEC;
  return Math.round(Math.max(MIN_HR_TOLERANCE_SEC, Math.min(DEFAULT_HR_TOLERANCE_SEC, cadence * 1.5)));
}

function nearestHrSample(hrSamples, timestamp, toleranceMs) {
  let best = null;
  let bestDistance = Infinity;
  for (const sample of hrSamples) {
    const distance = Math.abs(sample.timestamp - timestamp);
    if (distance <= toleranceMs && distance < bestDistance) {
      best = sample;
      bestDistance = distance;
    }
  }
  if (!best) return null;
  return {
    value: best.hr,
    bpm: Math.round(best.hr),
    timestamp: best.timestamp,
    offsetSec: roundSec((best.timestamp - timestamp) / 1000),
  };
}

const SET_MATCH_WINDOW_SEC = 60;
const SET_MATCH_STRONG_SEC = 30;
const SET_MATCH_AMBIGUITY_MARGIN = 15;
const isRecordObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function recordedSetKind(raw) {
  if (!isRecordObject(raw)) return 'unknown';
  if (raw.setType === 'rest') return 'rest';
  if (raw.setType === 'active') return 'active';
  const reps = finite(raw.repetitions);
  const weight = finite(raw.weightKg);
  return (reps != null && reps > 0) || (weight != null && weight > 0) ? 'active' : 'unknown';
}

function normalizeRecordedSets(stream, recordingStartTs) {
  const source = Array.isArray(stream?.sets) ? stream.sets : [];
  const entries = source.map((raw, position) => {
    if (!isRecordObject(raw)) return null;
    const startTs = finite(raw.startTs)
      ?? (recordingStartTs != null && finite(raw.elapsedSec) != null
        ? recordingStartTs + Number(raw.elapsedSec) * 1000
        : null);
    const durationSec = finite(raw.durationSec);
    const elapsedSec = finite(raw.elapsedSec);
    const endTs = startTs != null && durationSec != null && durationSec >= 0
      ? startTs + durationSec * 1000
      : null;
    return {
      key: `rec-${position}`,
      position,
      index: finite(raw.index),
      kind: recordedSetKind(raw),
      startTs,
      elapsedSec,
      durationSec,
      endTs,
      repetitions: finite(raw.repetitions),
      weightKg: finite(raw.weightKg),
    };
  }).filter(Boolean);
  entries.sort((a, b) => {
    if (a.startTs != null && b.startTs != null) {
      if (a.startTs !== b.startTs) return a.startTs - b.startTs;
    } else if (a.startTs != null) {
      return -1;
    } else if (b.startTs != null) {
      return 1;
    } else if (a.elapsedSec != null && b.elapsedSec != null && a.elapsedSec !== b.elapsedSec) {
      return a.elapsedSec - b.elapsedSec;
    }
    if (a.index != null && b.index != null && a.index !== b.index) return a.index - b.index;
    return a.position - b.position;
  });
  entries.forEach((entry, order) => { entry.order = order; });
  return entries;
}

function setRepsCompatibility(row, recorded) {
  const rowMode = row?.mode || 'reps';
  const logged = finite(row?.reps);
  const watch = finite(recorded?.repetitions);
  if (rowMode !== 'reps') return { applicable: false, matched: false, exact: false, mismatch: false };
  if (logged == null || logged <= 0 || watch == null || watch <= 0) {
    return { applicable: false, matched: false, exact: false, mismatch: false };
  }
  if (logged === watch) return { applicable: true, matched: true, exact: true, mismatch: false };
  if (Math.abs(logged - watch) <= 1) return { applicable: true, matched: true, exact: false, mismatch: false };
  return { applicable: true, matched: false, exact: false, mismatch: true };
}

function setLoadCompatibility(row, recorded) {
  const logged = finite(row?.weightKg);
  const watch = finite(recorded?.weightKg);
  if (logged == null || logged <= 0 || watch == null || watch <= 0) {
    return { matched: false, conflict: false, conventionDifference: false };
  }
  const diff = Math.abs(logged - watch);
  const tolerance = Math.max(2.5, Math.max(logged, watch) * 0.1);
  if (diff <= tolerance) return { matched: true, conflict: false, conventionDifference: false };
  // Dumbbell/unilateral logging may store one implement while the watch
  // records both (or vice versa). The ratio is compatible evidence; the UI
  // always displays the authoritative OpenHybrid load.
  if (Math.abs(watch - logged * 2) <= tolerance || Math.abs(logged - watch * 2) <= tolerance) {
    return { matched: true, conflict: false, conventionDifference: true };
  }
  return { matched: false, conflict: true, conventionDifference: false };
}

function scoreTimestampSetPair(rowInfo, recorded) {
  const rowTimestamp = finite(rowInfo.row.timestamp);
  const endTs = finite(recorded.endTs);
  if (rowTimestamp == null || endTs == null) return null;
  const deltaSec = Math.abs(rowTimestamp - endTs) / 1000;
  if (!Number.isFinite(deltaSec) || deltaSec > SET_MATCH_WINDOW_SEC) return null;
  const strongTime = deltaSec <= SET_MATCH_STRONG_SEC;
  const reps = setRepsCompatibility(rowInfo.row, recorded);
  const load = setLoadCompatibility(rowInfo.row, recorded);
  if (load.conflict) return null;
  if (!strongTime && reps.mismatch) return null;
  if (deltaSec > 45 && !reps.matched && !load.matched) return null;
  let score = 120 - deltaSec * 1.5;
  if (reps.exact) score += 25;
  else if (reps.matched) score += 10;
  else if (reps.mismatch) score -= 30;
  if (load.matched) score += 12;
  if (load.conventionDifference) score -= 2;
  return { score: Math.max(1, score), deltaSec: roundSec(deltaSec), strongTime, reps, load };
}

function applyRecordedDuration(row, recorded, evidence) {
  if (recorded.durationSec != null && recorded.durationSec > 0) {
    row.recordedDurationSec = recorded.durationSec;
    row.recordedDurationEvidence = evidence;
  }
}

/**
 * Reconcile watch-recorded active sets to authoritative logged sets without
 * changing any logged exercise, load, rep or RIR. Timestamp proximity plus
 * compatible reps/load drives a monotonic (non-crossing) optimal assignment;
 * chronological sequence is used only when one side carries no usable
 * timestamps and every pair in order has positive compatible evidence.
 * Anything ambiguous/extra stays unassigned. Garmin rest intervals are never
 * assigned as set durations.
 */
export function reconcileRecordedSets(strength, stream, recordingStartTs) {
  const rows = [];
  for (const group of strength?.exerciseBreakdown || []) {
    for (const row of group.sets || []) {
      rows.push({ row, group, key: `row-${rows.length}`, index: rows.length });
    }
  }
  const allRecorded = normalizeRecordedSets(stream, recordingStartTs);
  const active = allRecorded.filter((entry) => entry.kind === 'active');
  const restEntries = allRecorded.filter((entry) => entry.kind === 'rest');
  const restIntervals = restEntries
    .filter((entry) => entry.durationSec != null && entry.durationSec > 0)
    .map((entry) => ({ durationSec: entry.durationSec, startTs: entry.startTs, endTs: entry.endTs }));

  const matchedRows = new Set();
  const matchedRecordings = new Set();
  let timestampMatched = 0;
  let sequenceMatched = 0;

  const timestampRows = rows
    .filter((info) => finite(info.row.timestamp) != null && finite(info.row.timestamp) > 0)
    .sort((a, b) => (Number(a.row.timestamp) - Number(b.row.timestamp)) || (a.index - b.index));
  const candidatePairs = new Map();
  const pairList = [];
  for (const rowInfo of timestampRows) {
    for (const recorded of active) {
      const pair = scoreTimestampSetPair(rowInfo, recorded);
      if (!pair) continue;
      const entry = { rowInfo, recorded, pair };
      pairList.push(entry);
      candidatePairs.set(`${rowInfo.key}:${recorded.key}`, entry);
    }
  }
  // Reject any row or recording whose best two candidate scores are near-tied:
  // an ambiguous association omits the duration rather than guessing.
  const ambiguousRows = new Set();
  const ambiguousRecordings = new Set();
  const byRow = new Map();
  const byRec = new Map();
  for (const entry of pairList) {
    if (!byRow.has(entry.rowInfo.key)) byRow.set(entry.rowInfo.key, []);
    byRow.get(entry.rowInfo.key).push(entry);
    if (!byRec.has(entry.recorded.key)) byRec.set(entry.recorded.key, []);
    byRec.get(entry.recorded.key).push(entry);
  }
  for (const [key, list] of byRow) {
    list.sort((a, b) => b.pair.score - a.pair.score);
    if (list.length > 1 && list[0].pair.score - list[1].pair.score < SET_MATCH_AMBIGUITY_MARGIN) ambiguousRows.add(key);
  }
  for (const [key, list] of byRec) {
    list.sort((a, b) => b.pair.score - a.pair.score);
    if (list.length > 1 && list[0].pair.score - list[1].pair.score < SET_MATCH_AMBIGUITY_MARGIN) ambiguousRecordings.add(key);
  }
  for (const [key, entry] of [...candidatePairs.entries()]) {
    if (ambiguousRows.has(entry.rowInfo.key) || ambiguousRecordings.has(entry.recorded.key)) candidatePairs.delete(key);
  }

  const rowList = timestampRows;
  const recList = active;
  const n = rowList.length;
  const m = recList.length;
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const trace = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      let best = dp[i - 1][j];
      let choice = 1;
      if (dp[i][j - 1] > best + 1e-9) { best = dp[i][j - 1]; choice = 2; }
      const candidate = candidatePairs.get(`${rowList[i - 1].key}:${recList[j - 1].key}`);
      if (candidate) {
        const withPair = dp[i - 1][j - 1] + candidate.pair.score;
        if (withPair > best + 1e-9) { best = withPair; choice = 3; }
      }
      dp[i][j] = best;
      trace[i][j] = choice;
    }
  }
  const matched = [];
  let ti = n;
  let tj = m;
  while (ti > 0 && tj > 0) {
    const choice = trace[ti][tj];
    if (choice === 3) {
      matched.push(candidatePairs.get(`${rowList[ti - 1].key}:${recList[tj - 1].key}`));
      ti -= 1;
      tj -= 1;
    } else if (choice === 1) {
      ti -= 1;
    } else {
      tj -= 1;
    }
  }
  for (const entry of matched) {
    matchedRows.add(entry.rowInfo.key);
    matchedRecordings.add(entry.recorded.key);
    timestampMatched += 1;
    applyRecordedDuration(entry.rowInfo.row, entry.recorded, {
      method: 'timestamp',
      deltaSec: entry.pair.deltaSec,
      strongTime: entry.pair.strongTime,
      repsMatched: entry.pair.reps.matched,
      repsMismatch: entry.pair.reps.mismatch,
      loadMatched: entry.pair.load.matched,
      loadConventionDifference: entry.pair.load.conventionDifference === true,
    });
  }

  const anyRowTimestamp = rows.some((info) => finite(info.row.timestamp) != null && finite(info.row.timestamp) > 0);
  const anyRecordingEnd = active.some((entry) => finite(entry.endTs) != null);
  if (matched.length === 0 && rows.length > 0 && active.length === rows.length && (!anyRowTimestamp || !anyRecordingEnd)) {
    const orderedRows = rows.slice().sort((a, b) => a.index - b.index);
    let reliable = true;
    for (let index = 0; index < orderedRows.length; index += 1) {
      const reps = setRepsCompatibility(orderedRows[index].row, active[index]);
      const load = setLoadCompatibility(orderedRows[index].row, active[index]);
      if (reps.mismatch || load.conflict || !(reps.matched || load.matched)) { reliable = false; break; }
    }
    if (reliable) {
      for (let index = 0; index < orderedRows.length; index += 1) {
        const rowInfo = orderedRows[index];
        const recorded = active[index];
        matchedRows.add(rowInfo.key);
        matchedRecordings.add(recorded.key);
        sequenceMatched += 1;
        applyRecordedDuration(rowInfo.row, recorded, {
          method: 'sequence',
          repsMatched: setRepsCompatibility(rowInfo.row, recorded).matched,
          loadMatched: setLoadCompatibility(rowInfo.row, recorded).matched,
        });
      }
    }
  }

  const unassignedActiveSets = active
    .filter((entry) => !matchedRecordings.has(entry.key))
    .map((entry) => ({
      durationSec: entry.durationSec,
      repetitions: entry.repetitions,
      weightKg: entry.weightKg,
      startTs: entry.startTs,
      endTs: entry.endTs,
    }));
  return {
    recordedSetCount: active.length + restEntries.length,
    activeSetCount: active.length,
    restIntervalCount: restEntries.length,
    matchedCount: matchedRows.size,
    timestampMatched,
    sequenceMatched,
    unassignedActiveSets,
    restIntervals,
  };
}

/**
 * Join authoritative workout performance with real recording physiology.
 * @param {any} state
 * @param {any} activity
 * @param {any} recording
 * @param {any} stream
 */
export function buildActivityPhysiologyModel(state, activity, recording, stream) {
  const attached = !!(recording && recording.attachmentKind && recording.attachmentKind !== 'standalone' && activity);
  const weekKey = activity?.week;
  const day = activity?.day;
  const isStrength = activity?.kind === 'strength';
  const strength = isStrength ? collectStrengthPerformance(state, weekKey, day) : null;
  const startTs = finite(recording?.startTs);
  const durationSec = finite(recording?.durationSec ?? recording?.elapsedSec);
  const endTs = finite(recording?.endTs) ?? (startTs != null && durationSec != null ? startTs + durationSec * 1000 : null);
  const samples = Array.isArray(stream?.samples) ? stream.samples : [];
  const hrSamples = normalizeHrSamples(samples, startTs);
  const intervalStats = sampleIntervalSummary(hrSamples);
  const toleranceSec = hrProximityToleranceSec(intervalStats?.medianSec);
  const toleranceMs = toleranceSec * 1000;
  const markerElapsed = [];
  if (strength && startTs != null) {
    for (const marker of strength.setMarkers) {
      const elapsedSec = (marker.timestamp - startTs) / 1000;
      if (elapsedSec < -5) continue;
      if (durationSec != null && elapsedSec > durationSec + 300) continue;
      markerElapsed.push({ ...marker, elapsedSec: Math.max(0, elapsedSec) });
    }
  }
  const setMarkers = markerElapsed.slice().sort((a, b) => a.elapsedSec - b.elapsedSec || a.timestamp - b.timestamp || a.setNumber - b.setNumber);
  // Attach the nearest recorded sample only when it falls inside the cadence-
  // aware proximity window. Never claim a set-average, peak or measured set HR.
  if (setMarkers.length) {
    for (const marker of setMarkers) {
      marker.nearbyHR = hrSamples.length
        ? nearestHrSample(hrSamples, marker.timestamp, toleranceMs)
        : null;
      if (marker.nearbyHR) {
        marker.nearbyHR.toleranceSec = toleranceSec;
        marker.nearbyHR.elapsedSec = roundSec((marker.nearbyHR.timestamp - startTs) / 1000);
      }
    }
    if (strength?.exerciseBreakdown) {
      const byMarker = new Map(setMarkers.map((marker) => [marker.markerId, marker.nearbyHR]));
      for (const group of strength.exerciseBreakdown) {
        for (const row of group.sets) {
          if (row.markerId && byMarker.has(row.markerId)) row.nearbyHR = byMarker.get(row.markerId) || null;
        }
      }
    }
  }
  // Exercise rows only appear from genuine captured set timestamps and an HR
  // sample within the cadence-aware conservative tolerance around each completion.
  const hrNearSets = strength && hrSamples.length && setMarkers.length
    ? [...new Set(setMarkers.map((marker) => marker.exercise))].map((exercise) => {
      const markers = setMarkers.filter((marker) => marker.exercise === exercise);
      const values = [];
      for (const marker of markers) {
        if (marker.nearbyHR) values.push(marker.nearbyHR.value);
      }
      if (!values.length) return null;
      return {
        exercise,
        matchedSets: values.length,
        unmatchedSets: markers.length - values.length,
        avgHR: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
        highestNearbyHR: Math.max(...values.map((value) => Math.round(value))),
        sets: markers.map((marker) => ({
          setNumber: marker.setNumber,
          completedAt: marker.timestamp,
          nearbyHR: marker.nearbyHR,
        })),
      };
    }).filter(Boolean)
    : [];
  // Elapsed wall-clock time between logged set-completion points. Duplicate
  // timestamps carry zero elapsed time and are not treated as a duration;
  // these are NOT measured rest periods and never subtract pauses.
  const orderedTimes = setMarkers.map((marker) => marker.timestamp).sort((a, b) => a - b);
  const betweenSetGapsSec = [];
  for (let i = 1; i < orderedTimes.length; i += 1) {
    const gapMs = orderedTimes[i] - orderedTimes[i - 1];
    if (gapMs > 0) betweenSetGapsSec.push(roundSec(gapMs / 1000));
  }
  const gapSummary = betweenSetGapsSec.length ? {
    count: betweenSetGapsSec.length,
    medianSec: roundSec(median(betweenSetGapsSec) ?? 0),
    minSec: Math.min(...betweenSetGapsSec),
    maxSec: Math.max(...betweenSetGapsSec),
    intervalsSec: betweenSetGapsSec,
  } : null;
  const recordedSetMatch = attached && isStrength && strength
    ? reconcileRecordedSets(strength, stream, startTs)
    : null;
  const sessionDensity = strength && strength.durationSec && strength.durationSec > 0
    ? Math.round((strength.workingSets / (strength.durationSec / 3600)) * 10) / 10
    : null;
  const provider = recording?.provider?.provider === 'garmin' ? 'garmin' : (recording ? 'fit' : null);
  const cadenceLabel = intervalStats
    ? `${formatPhysiologyNumber(intervalStats.medianSec, 0)} s median spacing`
    : 'cadence unavailable';
  const recordingSummary = recording ? {
    provider,
    sourceLabel: provider === 'garmin' ? 'Garmin recording linked' : 'Sensor recording linked',
    avgHR: finite(recording.avgHR),
    maxHR: finite(recording.maxHR),
    minHR: finite(recording.minHR),
    calories: finite(recording.activeCalories) ?? finite(recording.calories),
    caloriesLabel: finite(recording.activeCalories) != null ? 'Active calories' : 'Calories',
    aerobicTrainingEffect: finite(recording.aerobicTrainingEffect),
    anaerobicTrainingEffect: finite(recording.anaerobicTrainingEffect),
    durationSec,
    startTs,
    endTs,
    deviceLabel: recording.device?.model || recording.device?.productName || '',
    recordingId: recording.id || null,
    sampleCount: hrSamples.length,
    sampleIntervalSec: intervalStats ? Math.round(intervalStats.medianSec) : null,
    sampleIntervalSummary: intervalStats,
    gaps: recording.streamSummary?.gapCount ?? 0,
    smartRecordingSuspected: recording.streamSummary?.smartRecordingSuspected === true,
  } : null;
  return {
    attached,
    isStrength,
    strength,
    recordingSummary,
    setMarkers: attached ? setMarkers : [],
    totalSetMarkers: strength?.setMarkers?.length || 0,
    hrProximityToleranceSec: toleranceSec,
    timeline: {
      hasHrSamples: hrSamples.length > 0,
      hrSampleCount: hrSamples.length,
      setMarkerCount: attached ? setMarkers.length : 0,
      missingSetTimestamps: !!(strength && strength.workingSets > 0 && strength.setMarkers.length === 0),
      sampleIntervalSec: recordingSummary?.sampleIntervalSec ?? null,
      sampleIntervalSummary: intervalStats,
      smartRecordingSuspected: recordingSummary?.smartRecordingSuspected === true,
      note: 'Completed-set timestamps are points captured when you ticked a set; they are not measured set intervals or rest periods. Wearable sampling and sensor lag apply.',
    },
    hrNearSets,
    hrNearSetsNote: `Nearest recorded sample within ±${toleranceSec} s of a set-completion timestamp (${cadenceLabel}). Supporting context only — not a measured set average or peak HR; wearable sampling and sensor lag apply.`,
    betweenSetGaps: gapSummary,
    betweenSetGapsNote: 'Elapsed wall-clock time between logged set-completion timestamps, including the set itself and any rest between. Not a measured rest period.',
    recordedSetMatch,
    sessionDensity,
    sessionDensityLabel: sessionDensity != null ? `${sessionDensity} working sets/hour` : '',
  };
}

/** Linked Garmin/sensor summary for the session recap and share surfaces. */
export function buildRecapGarminSummary(state, weekKey, day, { sessionId = null, kind = null } = {}) {
  const week = state?.weeks?.[weekKey];
  if (!week) return null;
  const pending = Array.isArray(state?.garmin?.pendingRecordings)
    ? state.garmin.pendingRecordings.find((entry) => entry && entry.weekKey === String(weekKey) && entry.day === day && (!entry.sessionId || !sessionId || entry.sessionId === sessionId))
    : null;
  let recordingId = null;
  if (kind === 'run' && sessionId) {
    const run = runSessionsForDay(week, day).find((entry) => entry.sessionId === sessionId);
    recordingId = run?.recordingId || null;
  }
  if (!recordingId) {
    const attached = getRecording(state, week.attachedRecordingId);
    const id = kind === 'run' ? runActivityKey(weekKey, day, sessionId) : strengthActivityKey(weekKey, day, week.sessionId);
    if (recordingMatchesSession(attached, week, weekKey, day, id, kind || 'strength')) recordingId = attached.id;
    else recordingId = week.recordingId || null;
  }
  const recording = recordingId ? getRecording(state, recordingId) : null;
  if (recording) {
    const strength = kind === 'run' ? null : collectStrengthPerformance(state, weekKey, day);
    const physiology = buildActivityPhysiologyModel(state, { week: weekKey, day, kind: kind || 'strength' }, recording, null);
    return {
      linked: true,
      waiting: false,
      provider: recording.provider?.provider === 'garmin' ? 'garmin' : 'fit',
      recordingId: recording.id,
      sourceLabel: recording.provider?.provider === 'garmin' ? 'Garmin recording linked' : 'Sensor recording linked',
      avgHR: physiology.recordingSummary?.avgHR ?? null,
      maxHR: physiology.recordingSummary?.maxHR ?? null,
      calories: physiology.recordingSummary?.calories ?? null,
      caloriesLabel: physiology.recordingSummary?.caloriesLabel || 'Calories',
      aerobicTrainingEffect: physiology.recordingSummary?.aerobicTrainingEffect ?? null,
      anaerobicTrainingEffect: physiology.recordingSummary?.anaerobicTrainingEffect ?? null,
      durationSec: physiology.recordingSummary?.durationSec ?? null,
      strength: kind === 'run' ? null : strength,
      hasSetTimestamps: !!strength?.hasSetTimestamps,
      deviceLabel: physiology.recordingSummary?.deviceLabel || '',
    };
  }
  if (pending) {
    return {
      linked: false,
      waiting: true,
      provider: 'garmin',
      sourceLabel: 'Waiting for Garmin',
      copy: 'The Garmin recording will link automatically when it arrives.',
    };
  }
  return null;
}
