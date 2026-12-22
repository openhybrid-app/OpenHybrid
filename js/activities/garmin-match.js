// @ts-check
// =============================================================================
// GARMIN ↔ OPENHYBRID MATCHING EVIDENCE (js/activities/garmin-match.js)
//
// Deterministic, explainable evidence scoring shared by automatic Garmin
// ingestion and manual FIT preview. A single same-day workout is NEVER enough
// for automatic linking: high confidence requires timestamp evidence and a
// unique best candidate. Same-day-only or ambiguous candidates require review;
// incompatible/low evidence remains separate. Explicit links/decisions always
// win upstream. No storage, DOM or network access.
// =============================================================================
import {
  activityTypeDefinition, normalizeActivityType,
} from './classification.js';

export const GARMIN_MATCH_RULES_VERSION = 2;
export const GARMIN_MATCH_THRESHOLDS = Object.freeze({
  high: 9,
  medium: 2,
  competitionMargin: 3,
});

const DAY_MS = 86_400_000;
const finite = (value) => {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const CONDITIONING_OVERLAY_TYPES = new Set(['functional', 'hiit', 'cardio', 'circuit', 'cross_training']);

function localDateDiffDays(a, b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(a || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(b || ''))) return null;
  const ta = Date.parse(`${a}T12:00:00Z`);
  const tb = Date.parse(`${b}T12:00:00Z`);
  return Number.isFinite(ta) && Number.isFinite(tb) ? Math.abs(ta - tb) / DAY_MS : null;
}

export function matchEvidenceLabels(reasons = []) {
  const labels = {
    same_date: 'Same local day',
    start_time: 'Starts within 2 minutes of the OpenHybrid session',
    nearby_start: 'Starts close to the OpenHybrid session',
    start_difference: 'Start times are more than 45 minutes apart',
    overlapping_time: 'Recording intervals overlap',
    matching_duration: 'Durations match',
    similar_duration: 'Durations are similar',
    extended_recording: 'Garmin recording runs longer — the watch may have been stopped late',
    duration_difference: 'Durations differ',
    activity_type: 'Compatible activity type',
    conditioning_overlay: 'Conditioning recording can enrich a strength workout',
    set_timestamps_overlap: 'Logged set timestamps fall inside the recording interval',
    timestamp_unavailable: 'A trustworthy start time is unavailable for one side',
    cross_midnight: 'Times overlap across midnight',
    start_conflict: 'Start times are too far apart',
    date_conflict: 'Local dates differ',
    type_conflict: 'Activity types are incompatible',
    incompatible_candidate: 'Existing recording or session is not attachable',
  };
  return reasons.map((code) => labels[code] || String(code));
}

/**
 * Score one Garmin/FIT recording against one OpenHybrid workout candidate.
 * @param {any} recording
 * @param {any} candidate
 */
export function scoreRecordingCandidate(recording, candidate) {
  if (!recording || !candidate) {
    return {
      score: 0, confidence: 'low', conflict: true, compatible: false, canAttach: false,
      reasons: ['incompatible_candidate'], reasonLabels: matchEvidenceLabels(['incompatible_candidate']),
      evidence: { rulesVersion: GARMIN_MATCH_RULES_VERSION },
    };
  }
  const recType = normalizeActivityType(recording.activityType || 'other');
  const candType = normalizeActivityType(
    candidate.activityType || (candidate.kind === 'run' ? 'running' : 'strength'),
  );
  const recDef = activityTypeDefinition(recType);
  const candDef = activityTypeDefinition(candType);
  const sameClass = recDef.kind === candDef.kind;
  const conditioningOverlay = CONDITIONING_OVERLAY_TYPES.has(recType) && candDef.kind === 'strength';
  const compatible = sameClass || conditioningOverlay;
  const reasons = [];
  const base = {
    rulesVersion: GARMIN_MATCH_RULES_VERSION,
    recordingStartTs: finite(recording.startTs),
    candidateStartTs: finite(candidate.startTs ?? candidate.sessionStartTs),
  };
  if (!compatible) {
    reasons.push('type_conflict');
    return {
      score: 0, confidence: 'low', conflict: true, compatible: false, canAttach: false,
      reasons, reasonLabels: matchEvidenceLabels(reasons),
      evidence: { ...base, recordingType: recType, candidateType: candType },
    };
  }

  const startRec = finite(recording.startTs);
  const durRec = finite(recording.durationSec ?? recording.elapsedSec);
  const endRec = finite(recording.endTs) ?? (startRec != null && durRec != null ? startRec + durRec * 1000 : null);
  const startCand = finite(candidate.startTs ?? candidate.sessionStartTs);
  const durCand = finite(candidate.durationSec);
  const endCand = finite(candidate.endTs ?? candidate.finishedAt)
    ?? (startCand != null && durCand != null ? startCand + durCand * 1000 : null);
  const recDate = typeof recording.localDate === 'string' ? recording.localDate : null;
  const candDate = typeof candidate.localDate === 'string' ? candidate.localDate : null;
  const sameDate = !!recDate && !!candDate && recDate === candDate;
  let conflict = false;
  let crossMidnight = false;
  let score = 0;

  if (recDate && candDate && !sameDate) {
    const dayDiff = localDateDiffDays(recDate, candDate);
    if (startRec != null && startCand != null && dayDiff != null && dayDiff <= 1.1
      && Math.abs(startRec - startCand) <= 4 * 60 * 60 * 1000) {
      crossMidnight = true;
      reasons.push('cross_midnight');
    } else {
      conflict = true;
      reasons.push('date_conflict');
    }
  }
  if (sameDate) {
    reasons.push('same_date');
    score += 2;
  }
  if (sameClass) {
    reasons.push('activity_type');
    score += 2;
  } else if (conditioningOverlay) {
    reasons.push('conditioning_overlay');
    score += 1;
  }

  const bothStarts = startRec != null && startCand != null;
  let startDeltaMin = null;
  if (bothStarts) {
    startDeltaMin = Math.abs(startRec - startCand) / 60000;
    if (startDeltaMin <= 2) {
      reasons.push('start_time');
      score += 7;
    } else if (startDeltaMin <= 10) {
      reasons.push('nearby_start');
      score += 5;
    } else if (startDeltaMin <= 30) {
      reasons.push('nearby_start');
      score += 2;
    } else if (startDeltaMin > 45) {
      conflict = true;
      reasons.push('start_conflict');
    } else {
      reasons.push('start_difference');
    }
    if (!conflict && endRec != null && endCand != null && startRec < endCand && endRec > startCand) {
      reasons.push('overlapping_time');
      score += 3;
    }
  } else {
    reasons.push('timestamp_unavailable');
  }

  if (!conflict && bothStarts && endRec != null && endCand != null) {
    const durDifference = Math.abs(endRec - endCand);
    const maxDur = Math.max(endRec - startRec, endCand - startCand);
    if (maxDur > 0) {
      const ratio = durDifference / maxDur;
      if (durDifference <= 180000 || ratio <= 0.13) {
        // 3 minutes or ~13%: comfortably matching duration.
        reasons.push('matching_duration');
        score += 3;
      } else if (startDeltaMin != null && startDeltaMin <= 10 && (endRec - startRec) >= (endCand - startCand) * 1.5) {
        // Owner forgot to stop the watch; a strong start/overlap still matches.
        reasons.push('extended_recording');
      } else if (startDeltaMin != null && startDeltaMin <= 10 && (endCand - startCand) > (endRec - startRec) * 1.5) {
        reasons.push('duration_difference');
      } else if (ratio <= 0.4) {
        reasons.push('similar_duration');
        score += 1;
      } else {
        conflict = true;
        reasons.push('duration_difference');
      }
    }
  }

  const setTimes = Array.isArray(candidate.setTimestamps)
    ? candidate.setTimestamps.map(finite).filter((v) => v != null)
    : [];
  if (setTimes.length && startRec != null && endRec != null) {
    const inside = setTimes.filter((ts) => ts >= startRec - 2 * 60 * 1000 && ts <= endRec + 2 * 60 * 1000).length;
    if (inside > 0) {
      reasons.push('set_timestamps_overlap');
      score += 1;
    }
  }

  let confidence = 'low';
  if (!conflict) {
    if (score >= GARMIN_MATCH_THRESHOLDS.high) confidence = 'high';
    else if (score >= GARMIN_MATCH_THRESHOLDS.medium && (sameDate || score >= 4)) confidence = 'medium';
  }
  const canAttach = !conflict && candidate.kind !== 'activity';
  return {
    score,
    confidence,
    conflict,
    compatible,
    canAttach,
    reasons,
    reasonLabels: matchEvidenceLabels(reasons),
    evidence: {
      ...base,
      sameDate,
      crossMidnight,
      startDeltaMin: startDeltaMin == null ? null : Math.round(startDeltaMin * 10) / 10,
      recordingDurationSec: endRec != null && startRec != null ? Math.round((endRec - startRec) / 1000) : durRec,
      candidateDurationSec: endCand != null && startCand != null ? Math.round((endCand - startCand) / 1000) : durCand,
      setTimestampCount: setTimes.length,
      rulesVersion: GARMIN_MATCH_RULES_VERSION,
    },
  };
}

/**
 * Decide automatic link vs review vs separate from scored candidates.
 * A single same-day candidate without strong timestamp evidence is only
 * medium/review; a tie/near-tie on high candidates is also review.
 */
export function chooseRecordingMatch(scoredCandidates = []) {
  const candidates = (Array.isArray(scoredCandidates) ? scoredCandidates : [])
    .filter((entry) => entry && entry.compatible !== false && entry.conflict !== true && entry.canAttach !== false)
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0)
      || String(a.localDate || '').localeCompare(String(b.localDate || ''))
      || String(a.activityId || '').localeCompare(String(b.activityId || '')));
  if (!candidates.length) return { decision: 'separate', match: null, reason: 'no-compatible-match', candidates: [] };
  const top = candidates[0];
  const close = candidates.slice(1).filter((entry) => {
    const margin = Number(top.score || 0) - Number(entry.score || 0);
    return margin < GARMIN_MATCH_THRESHOLDS.competitionMargin;
  });
  if (top.confidence === 'high' && close.length === 0) {
    return { decision: 'auto', match: top, reason: 'high-confidence-unique', candidates };
  }
  if (top.confidence === 'high' || top.confidence === 'medium' || close.length > 0) {
    return {
      decision: 'review',
      match: top,
      reason: close.length > 0 ? 'ambiguous-candidates' : 'needs-review',
      candidates,
    };
  }
  return { decision: 'separate', match: null, reason: 'low-confidence', candidates };
}
