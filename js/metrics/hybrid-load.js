// @ts-check
// =============================================================================
// UNIFIED HYBRID TRAINING LOAD (js/metrics/hybrid-load.js) — Milestone E
//
// Builds on the canonical dated owners rather than replacing them:
//   • dailyLoadBreakdownTimeline / strengthSessionRpe — existing strength+run
//     sRPE, minutes, walk separation and unrated-session evidence;
//   • buildActivityHistory + activityRecordings — every real activity row once
//     (strength, run, F45/HIIT, motocross, cycling, walking, etc.);
//   • buildVolumeGuideModel — the one strength muscle-credit owner.
//
// The model deliberately does NOT reduce training to one misleading number.
// Distinct dimensions are reported for the recent 7 days with 28/90-day and
// previous-28-day context:
//   - resistance workload (sRPE points + minutes + sets/muscle credits)
//   - cardiovascular / conditioning workload (rated non-walk endurance sRPE,
//     conditioning minutes, imported endurance minutes)
//   - high-intensity exposure (HR-zone 4–5 minutes where a FIT recording has
//     zones; high-RPE sessions where rated; missing ≠ zero)
//   - external sport (motorised motocross/enduro/motorcycling minutes and
//     available physiological evidence; never added to running/cycling distance
//     or performance)
//   - session duration by modality (including walks separately)
//   - internal perceived effort coverage (sRPE only when RPE was supplied)
//   - session density and recent-vs-usual context (descriptive context, never
//     an injury prediction)
//
// Missing data is never zero-filled as poor performance. No muscle-specific
// resistance exposure is inferred from heart rate. Motorised distance is never
// treated as human-powered work.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { addDaysISO, localDayKey, todayKey } from '../dates.js';
import { dailyLoadBreakdownTimeline, strengthSessionRpe } from './training-load.js';
import { buildActivityHistory } from '../activities/model.js';
import { activityTypeDefinition, normalizeActivityType } from '../activities/classification.js';
import { runSessionsForDay } from '../state/run-sessions.js';
import { buildVolumeGuideModel } from '../analytics/volume-guide.js';

const WINDOW_DAYS = 90;

function finite(value) {
  if (value == null || value === '' || typeof value === 'boolean' || Array.isArray(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function round0(value) {
  return Math.round(Number(value) || 0);
}

function zeroDay(date) {
  return {
    date,
    sessions: 0,
    strengthSessions: 0,
    runSessions: 0,
    externalSessions: 0,
    conditioningSessions: 0,
    externalEnduranceSessions: 0,
    motorisedSessions: 0,
    mindBodySessions: 0,
    // canonical timeline
    strengthLoad: 0,
    enduranceLoad: 0,
    walkLoad: 0,
    strengthMin: 0,
    enduranceMin: 0,
    walkMin: 0,
    unratedStrengthMin: 0,
    unratedEnduranceMin: 0,
    // external activity dimensions
    conditioningMin: 0,
    externalEnduranceMin: 0,
    motorisedMin: 0,
    mindBodyMin: 0,
    otherExternalMin: 0,
    externalPerceivedLoad: 0,
    externalRatedMin: 0,
    externalUnratedMin: 0,
    providerTrainingLoad: 0,
    providerTrainingLoadSessions: 0,
    // physiological evidence from recordings attached to any activity
    zoneHighSec: 0,
    zoneTotalSec: 0,
    zoneSessions: 0,
    recordingSessions: 0,
    physiologySessions: 0,
    aerobicTeSum: 0,
    anaerobicTeSum: 0,
    teSessions: 0,
    hrSessions: 0,
    maxTeAnaerobic: 0,
    hardSessions: 0,
    ratedSessions: 0,
  };
}

function validRpe(value) {
  const n = finite(value);
  return n != null && n > 0 && n <= 10 ? n : null;
}

function hrZoneInfo(recording) {
  const zones = recording?.hrZones && Array.isArray(recording.hrZones.zones) ? recording.hrZones.zones : null;
  if (!zones || !zones.length) return null;
  let total = 0;
  let high = 0;
  for (const zone of zones) {
    const seconds = Math.max(0, finite(zone?.seconds) || 0);
    const number = Number(zone?.zone) || Number(String(zone?.label || '').replace(/[^0-9]/g, '')) || 0;
    total += seconds;
    if (number >= 4) high += seconds;
  }
  if (!(total > 0)) return null;
  return { totalSec: total, highSec: high, highMin: high / 60 };
}

function recordingRpe(state, recording, row) {
  const direct = validRpe(recording?.sessionRpe ?? recording?.rpe ?? row?.rpe);
  if (direct != null) return direct;
  const week = row?.week ? state?.weeks?.[row.week] : null;
  const rated = validRpe(week?.gymRpe?.[row?.day]);
  return rated;
}

function categoryForType(type) {
  const def = activityTypeDefinition(normalizeActivityType(type));
  if (def.motorized) return 'motorised';
  if (def.conditioning) return 'conditioning';
  if (def.group === 'mind-body') return 'mindBody';
  if (def.group === 'endurance') return 'endurance';
  return 'other';
}

function aggregateDayRange(daysByDate, today, startOffset, endOffset) {
  const totals = zeroDay('window');
  let daysTrained = 0;
  for (let offset = endOffset; offset >= startOffset; offset -= 1) {
    const date = addDaysISO(today, -offset);
    const day = daysByDate.get(date);
    if (!day) continue;
    if (day.sessions > 0) daysTrained += 1;
    for (const key of Object.keys(totals)) {
      if (key === 'date') continue;
      totals[key] += Number(day[key]) || 0;
    }
  }
  totals.daysTrained = daysTrained;
  return totals;
}

function toleranceFor(current7, prior28Total, label) {
  const priorWeekly = (Number(prior28Total) || 0) / 4;
  if (priorWeekly <= 0) {
    return {
      label, current7: round1(current7), priorWeekly: 0, ratio: null, status: 'building',
      text: 'Building a usual baseline — log more weeks to compare.',
    };
  }
  const ratio = Math.round((Number(current7) / priorWeekly) * 100) / 100;
  let status = 'near';
  if (ratio < 0.8) status = 'below';
  else if (ratio > 1.5) status = 'well-above';
  else if (ratio > 1.3) status = 'above';
  const word = status === 'below' ? 'below' : status === 'near' ? 'near' : status === 'above' ? 'above' : 'well above';
  return {
    label,
    current7: round1(current7),
    priorWeekly: round1(priorWeekly),
    ratio,
    status,
    text: `7-day load is ${word} your previous 4-week weekly average (${ratio.toFixed(2)}×). Context, not a prediction.`,
  };
}

/**
 * @param {any} state
 * @param {{ todayISO?: string, tz?: string }} [options]
 */
export function buildHybridTrainingLoad(state, options = {}) {
  const today = localDayKey(options.todayISO || todayKey(options.tz)) || todayKey();
  const start90 = addDaysISO(today, -(WINDOW_DAYS - 1));
  const daysByDate = new Map();
  for (let offset = WINDOW_DAYS - 1; offset >= 0; offset -= 1) {
    const date = addDaysISO(today, -offset);
    daysByDate.set(date, zeroDay(date));
  }
  const dayFor = (date) => daysByDate.get(date) || null;

  // ── 1. Canonical dated strength/run sRPE + minutes ────────────────────────
  let timeline = [];
  try { timeline = dailyLoadBreakdownTimeline(state, { throughDate: today, tz: options.tz }); } catch { timeline = []; }
  for (const row of timeline) {
    const day = dayFor(row.date);
    if (!day) continue;
    day.strengthLoad += Number(row.strength) || 0;
    day.enduranceLoad += Number(row.endurance) || 0;
    day.walkLoad += Number(row.walkLoad) || 0;
    day.strengthMin += Number(row.strengthMin) || 0;
    day.enduranceMin += Number(row.enduranceMin) || 0;
    day.walkMin += Number(row.walkMin) || 0;
    day.unratedStrengthMin += Number(row.unratedStrengthMin) || 0;
    day.unratedEnduranceMin += Number(row.unratedEnduranceMin) || 0;
  }

  // ── 2. One activity row per real session (strength / run / external) ─────
  let history = [];
  try { history = buildActivityHistory(state) || []; } catch { history = []; }
  const seenRecordingDate = new Set();
  const toleranceExternal = [];
  for (const row of history) {
    const date = localDateOf(row);
    const day = dayFor(date);
    if (!day) continue;
    day.sessions += 1;
    const kind = row.kind;
    if (kind === 'strength') day.strengthSessions += 1;
    else if (kind === 'run') day.runSessions += 1;
    else day.externalSessions += 1;

    // Session-level RPE / hard-effort evidence (never invented).
    if (kind === 'strength') {
      const week = state?.weeks?.[row.week];
      const rpe = validRpe(strengthSessionRpe(week, row.day));
      if (rpe != null) {
        day.ratedSessions += 1;
        if (rpe >= 8) day.hardSessions += 1;
      }
    } else if (kind === 'run') {
      const rpe = validRpe(row.run?.rpe ?? row.rpe);
      if (rpe != null) {
        day.ratedSessions += 1;
        if (rpe >= 8) day.hardSessions += 1;
      }
    }

    const recording = row.recordingId ? state?.activityRecordings?.[row.recordingId] : null;
    if (recording && typeof recording === 'object') {
      const recKey = `${date}\u0000${row.recordingId}`;
      if (!seenRecordingDate.has(recKey)) {
        seenRecordingDate.add(recKey);
        day.recordingSessions += 1;
        let hasPhysiology = false;
        const zone = hrZoneInfo(recording);
        if (zone) {
          day.zoneHighSec += zone.highSec;
          day.zoneTotalSec += zone.totalSec;
          day.zoneSessions += 1;
          hasPhysiology = true;
        }
        const aerobicTe = finite(recording.aerobicTrainingEffect);
        const anaerobicTe = finite(recording.anaerobicTrainingEffect);
        if (aerobicTe != null || anaerobicTe != null) {
          day.teSessions += 1;
          if (aerobicTe != null) day.aerobicTeSum += aerobicTe;
          if (anaerobicTe != null) {
            day.anaerobicTeSum += anaerobicTe;
            day.maxTeAnaerobic = Math.max(day.maxTeAnaerobic, anaerobicTe);
          }
          hasPhysiology = true;
        }
        if (finite(recording.avgHR) != null || finite(recording.maxHR) != null) {
          day.hrSessions += 1;
          hasPhysiology = true;
        }
        const providerLoad = finite(recording.trainingLoad);
        if (providerLoad != null && providerLoad > 0) {
          day.providerTrainingLoad += providerLoad;
          day.providerTrainingLoadSessions += 1;
        }
        if (hasPhysiology) day.physiologySessions += 1;
      }
    }

    if (kind !== 'activity') continue;
    // Standalone non-run/non-strength imported activity: canonical timeline
    // does not count its duration/load (runs and strength already are counted).
    const durationSec = finite(row.durationSeconds) ?? finite(recording?.durationSec) ?? finite(recording?.elapsedSec) ?? 0;
    const durationMin = Math.max(0, durationSec / 60);
    const category = categoryForType(row.activityType || recording?.activityType);
    if (category === 'conditioning') {
      day.conditioningMin += durationMin;
      day.conditioningSessions += 1;
    } else if (category === 'motorised') {
      day.motorisedMin += durationMin;
      day.motorisedSessions += 1;
    } else if (category === 'mindBody') {
      day.mindBodyMin += durationMin;
    } else if (category === 'endurance') {
      day.externalEnduranceMin += durationMin;
      day.externalEnduranceSessions += 1;
    } else {
      day.otherExternalMin += durationMin;
    }
    const rpe = recordingRpe(state, recording, row);
    if (rpe != null) {
      day.externalPerceivedLoad += rpe * durationMin;
      day.externalRatedMin += durationMin;
      day.ratedSessions += 1;
      if (rpe >= 8) day.hardSessions += 1;
    } else if (durationMin > 0) {
      day.externalUnratedMin += durationMin;
    }
    if (category === 'motorised' || category === 'conditioning') {
      toleranceExternal.push({
        date, title: String(row.title || ''), activityType: String(row.activityType || 'other'),
        category, durationMin: round1(durationMin), rpe,
        highIntensityMin: recording ? hrZoneInfo(recording)?.highMin ?? null : null,
        aerobicTe: recording ? finite(recording.aerobicTrainingEffect) : null,
        anaerobicTe: recording ? finite(recording.anaerobicTrainingEffect) : null,
        source: row.origin === 'imported' ? 'Garmin/FIT import' : 'OpenHybrid',
      });
    }
  }

  // ── 3. Windows & distinct dimensions ──────────────────────────────────────
  const last7 = aggregateDayRange(daysByDate, today, 0, 6);
  const last28 = aggregateDayRange(daysByDate, today, 0, 27);
  // Previous 4 weeks before the recent 7 days (offsets 7–34) so the recent week is never part of its own baseline.
  const prior28 = aggregateDayRange(daysByDate, today, 7, 34);
  const last90 = aggregateDayRange(daysByDate, today, 0, 89);

  const nonWalkEnduranceLoad7 = Math.max(0, last7.enduranceLoad - last7.walkLoad);
  const nonWalkEnduranceLoad28 = Math.max(0, last28.enduranceLoad - last28.walkLoad);
  const nonWalkEnduranceLoadPrior = Math.max(0, prior28.enduranceLoad - prior28.walkLoad);

  const ratedTimedMin7 = Math.max(0, last7.strengthMin - last7.unratedStrengthMin)
    + Math.max(0, (last7.enduranceMin - last7.walkMin) - last7.unratedEnduranceMin)
    + last7.externalRatedMin;
  const unratedTimedMin7 = last7.unratedStrengthMin + last7.unratedEnduranceMin + last7.externalUnratedMin;
  const effortCoveragePct = (ratedTimedMin7 + unratedTimedMin7) > 0
    ? Math.round((ratedTimedMin7 / (ratedTimedMin7 + unratedTimedMin7)) * 100)
    : null;
  const highIntensityAvailable = last7.zoneSessions > 0;
  const highIntensityMin7 = highIntensityAvailable ? round1(last7.zoneHighSec / 60) : null;

  // Distinct workload descriptors. These are intentionally NOT merged into one
  // score; each carries its evidence and limitation.
  const resistanceLoad7 = last7.strengthLoad;
  const cardiovascularRatedLoad7 = nonWalkEnduranceLoad7 + last7.externalPerceivedLoad;
  const conditioningMinutes7 = last7.conditioningMin;
  const conditioningSessions7 = last7.conditioningSessions;
  const externalEnduranceMinutes7 = last7.externalEnduranceMin;
  const motorisedMinutes7 = last7.motorisedMin;
  const motorisedSessions7 = last7.motorisedSessions;
  const walkingMinutes7 = last7.walkMin;

  const resistanceTolerance = toleranceFor(resistanceLoad7, prior28.strengthLoad, 'Resistance load');
  const cardiovascularTolerance = toleranceFor(cardiovascularRatedLoad7, nonWalkEnduranceLoadPrior + prior28.externalPerceivedLoad, 'Cardiovascular load');
  const conditioningTolerance = toleranceFor(conditioningMinutes7, prior28.conditioningMin, 'Conditioning minutes');
  const sessionTolerance = toleranceFor(last7.sessions, prior28.sessions, 'Session frequency');

  let muscleExposure = null;
  try {
    if (state && typeof state === 'object') {
      const guide = buildVolumeGuideModel(state, { today });
      const trained = (guide.muscles || [])
        .filter((muscle) => muscle.logged.total > 0)
        .sort((a, b) => b.logged.total - a.logged.total);
      muscleExposure = {
        weekStart: guide.weekStart,
        weekEnd: guide.weekEnd,
        isCurrentWeek: guide.isCurrentWeek,
        totalCredits: round1((guide.muscles || []).reduce((sum, muscle) => sum + muscle.logged.total, 0)),
        muscles: trained.slice(0, 6).map((muscle) => ({
          id: muscle.id, label: muscle.name || muscle.id,
          credits: round1(muscle.logged.total), direct: round1(muscle.logged.direct), indirect: round1(muscle.logged.indirect),
        })),
      };
    }
  } catch { muscleExposure = null; }

  const externalRecent = toleranceExternal
    .filter((entry) => entry.date >= addDaysISO(today, -27))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8);

  // Compact chart series (presentation consumers only; no composite score).
  const daily7 = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = addDaysISO(today, -offset);
    const day = dayFor(date) || zeroDay(date);
    daily7.push({
      date,
      strengthLoad: round1(day.strengthLoad),
      cardioLoad: round1(Math.max(0, day.enduranceLoad - day.walkLoad) + day.externalPerceivedLoad),
      conditioningMin: round1(day.conditioningMin),
      motorisedMin: round1(day.motorisedMin),
      walkingMin: round1(day.walkMin),
      sessions: day.sessions,
    });
  }
  const jsDay = new Date(`${today}T12:00:00Z`).getUTCDay();
  const mondayOffset = -((jsDay + 6) % 7);
  const currentMonday = addDaysISO(today, mondayOffset);
  const weeklyTrend = [];
  const aggregateRange = (startISO, length) => {
    let sessions = 0; let strengthLoad = 0; let cardioLoad = 0; let conditioningMin = 0; let motorisedMin = 0;
    for (let index = 0; index < length; index += 1) {
      const date = addDaysISO(startISO, index);
      if (date > today) break;
      const day = daysByDate.get(date);
      if (!day) continue;
      sessions += day.sessions;
      strengthLoad += day.strengthLoad;
      cardioLoad += Math.max(0, day.enduranceLoad - day.walkLoad) + day.externalPerceivedLoad;
      conditioningMin += day.conditioningMin;
      motorisedMin += day.motorisedMin;
    }
    return { sessions, strengthLoad: round1(strengthLoad), cardioLoad: round1(cardioLoad), conditioningMin: round1(conditioningMin), motorisedMin: round1(motorisedMin) };
  };
  for (let weeksAgo = 5; weeksAgo >= 0; weeksAgo -= 1) {
    const weekStart = addDaysISO(currentMonday, -7 * weeksAgo);
    const totals = aggregateRange(weekStart, 7);
    weeklyTrend.push({ weekStart, ...totals });
  }
  let muscleTrend = [];
  try {
    if (state && typeof state === 'object') {
      for (let weeksAgo = 3; weeksAgo >= 0; weeksAgo -= 1) {
        const weekStart = addDaysISO(currentMonday, -7 * weeksAgo);
        const guide = buildVolumeGuideModel(state, { weekStart, today });
        const credits = (guide.muscles || []).reduce((sum, muscle) => sum + (Number(muscle.logged?.total) || 0), 0);
        muscleTrend.push({ weekStart, credits: round1(credits) });
      }
    }
  } catch { muscleTrend = []; }

  return {
    today,
    windows: {
      last7,
      last28,
      prior28,
      last90,
    },
    series: {
      daily7,
      weeklyTrend,
      muscleTrend,
    },
    // Scalar summaries for consumers that need a compact context.
    summary: {
      sessions7: last7.sessions,
      activeDays7: last7.daysTrained,
      strengthSessions7: last7.strengthSessions,
      runSessions7: last7.runSessions,
      externalSessions7: last7.externalSessions,
      resistanceLoad7: round1(resistanceLoad7),
      resistanceLoad28: round1(last28.strengthLoad),
      cardiovascularRatedLoad7: round1(cardiovascularRatedLoad7),
      cardiovascularRatedLoad28: round1(nonWalkEnduranceLoad28 + last28.externalPerceivedLoad),
      conditioningMinutes7: round1(conditioningMinutes7),
      conditioningSessions7,
      externalEnduranceMinutes7: round1(externalEnduranceMinutes7),
      motorisedMinutes7: round1(motorisedMinutes7),
      motorisedSessions7,
      walkingMinutes7: round1(walkingMinutes7),
      strengthMinutes7: round1(last7.strengthMin),
      nonWalkEnduranceMinutes7: round1(Math.max(0, last7.enduranceMin - last7.walkMin)),
      highIntensityMinutes7: highIntensityMin7,
      highIntensityAvailable,
      zoneCoverage: { recordings7: last7.recordingSessions, zoneSessions7: last7.zoneSessions, physiologySessions7: last7.physiologySessions, teSessions7: last7.teSessions },
      effortCoveragePct,
      ratedSessions7: last7.ratedSessions,
      hardSessions7: last7.hardSessions,
      providerTrainingLoad7: round1(last7.providerTrainingLoad),
      providerTrainingLoadSessions7: last7.providerTrainingLoadSessions,
      hardEffortMinutes7: null,
      totalCanonicalLoad7: round1(last7.strengthLoad + last7.enduranceLoad),
      tolerance: {
        resistance: resistanceTolerance,
        cardiovascular: cardiovascularTolerance,
        conditioning: conditioningTolerance,
        sessions: sessionTolerance,
      },
    },
    dimensions: {
      resistance: {
        label: 'Resistance training',
        load7: round1(resistanceLoad7),
        load28: round1(last28.strengthLoad),
        minutes7: round1(last7.strengthMin),
        unratedMinutes7: round1(last7.unratedStrengthMin),
        sessions7: last7.strengthSessions,
        tolerance: resistanceTolerance,
        muscleExposure,
        note: 'sRPE load only when session duration and RPE exist; sets and muscle credits come from logged strength work, never from heart rate.',
      },
      cardiovascular: {
        label: 'Cardiovascular & conditioning',
        ratedLoad7: round1(cardiovascularRatedLoad7),
        ratedLoad28: round1(nonWalkEnduranceLoad28 + last28.externalPerceivedLoad),
        runMinutes7: round1(Math.max(0, last7.enduranceMin - last7.walkMin)),
        conditioningMinutes7: round1(conditioningMinutes7),
        conditioningSessions7,
        externalEnduranceMinutes7: round1(externalEnduranceMinutes7),
        externalEnduranceSessions7: last7.externalEnduranceSessions,
        tolerance: cardiovascularTolerance,
        note: 'Conditioning (F45/HIIT/functional/cardio) contributes duration and rated sRPE when supplied; imported endurance sessions are shown separately from logged runs. Walking is excluded.',
      },
      highIntensity: {
        label: 'High-intensity exposure',
        zoneMinutes7: highIntensityMin7,
        zoneSessions7: last7.zoneSessions,
        recordingsWithZones7: last7.zoneSessions,
        recordings7: last7.recordingSessions,
        hardRpeSessions7: last7.hardSessions,
        teSessions7: last7.teSessions,
        maxAnaerobicTe7: last7.teSessions ? round1(last7.maxTeAnaerobic) : null,
        available: highIntensityAvailable,
        note: 'HR-zone 4–5 minutes appear only when a FIT recording supplies zone data; otherwise this reads as unavailable, not zero. Hard-RPE sessions are counted separately.',
      },
      externalSport: {
        label: 'External sport (motorised)',
        minutes7: round1(motorisedMinutes7),
        minutes28: round1(last28.motorisedMin),
        sessions7: motorisedSessions7,
        sessions28: last28.motorisedSessions,
        highIntensityMinutes7: null,
        recent: externalRecent.filter((entry) => entry.category === 'motorised'),
        note: 'Motocross, enduro and motorcycling contribute session duration and available physiological evidence only. Motorised distance never inflates running/cycling distance or performance.',
      },
      duration: {
        label: 'Session duration',
        strengthMinutes7: round1(last7.strengthMin),
        nonWalkEnduranceMinutes7: round1(Math.max(0, last7.enduranceMin - last7.walkMin)),
        walkingMinutes7: round1(last7.walkMin),
        conditioningMinutes7: round1(conditioningMinutes7),
        externalEnduranceMinutes7: round1(externalEnduranceMinutes7),
        motorisedMinutes7: round1(motorisedMinutes7),
        mindBodyMinutes7: round1(last7.mindBodyMin),
        otherExternalMinutes7: round1(last7.otherExternalMin),
      },
      internalEffort: {
        label: 'Internal perceived effort',
        perceivedLoad7: round1(resistanceLoad7 + cardiovascularRatedLoad7),
        coveragePct: effortCoveragePct,
        ratedSessions7: last7.ratedSessions,
        hardSessions7: last7.hardSessions,
        unratedStrengthMinutes7: round1(last7.unratedStrengthMin),
        unratedEnduranceMinutes7: round1(last7.unratedEnduranceMin),
        unratedExternalMinutes7: round1(last7.externalUnratedMin),
        providerTrainingLoad7: round1(last7.providerTrainingLoad),
        providerTrainingLoadSessions7: last7.providerTrainingLoadSessions,
        note: 'sRPE = RPE × minutes only for rated sessions. Unrated sessions remain visible as minutes; provider training load (when present) is kept in its own units.',
      },
      density: {
        label: 'Training density & tolerance',
        sessions7: last7.sessions,
        activeDays7: last7.daysTrained,
        hardSessions7: last7.hardSessions,
        sessions28: last28.sessions,
        activeDays28: last28.daysTrained,
        tolerance: {
          resistance: resistanceTolerance,
          cardiovascular: cardiovascularTolerance,
          conditioning: conditioningTolerance,
          sessions: sessionTolerance,
        },
        note: 'Recent 7-day work is compared with the athlete’s own previous 4-week weekly average. Ratios are descriptive training-load context, not injury predictions.',
      },
    },
    walking: {
      minutes7: round1(walkingMinutes7),
      load7: round1(last7.walkLoad),
      note: 'Walking is time on feet. It is tracked separately and never treated as equivalent to a hard interval session.',
    },
    externalRecent,
    hasData: last7.sessions > 0 || last28.sessions > 0 || last90.sessions > 0,
    notes: [
      'Heart-rate, training-effect and calorie values are device estimates, not direct measurements of effort or recovery.',
      'Perceived load uses session RPE × minutes only when RPE was supplied; unrated work is never assigned a guessed RPE.',
      'Muscle exposure comes only from logged strength sets and the shared muscle-credit owner.',
      'Recent-vs-usual ratios are context for your own training, not injury predictions or medical advice.',
    ],
  };
}

function localDateOf(row) {
  const date = row?.localDate;
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  return null;
}

// Keep helper available for tests/other consumers; no hidden state.
export { hrZoneInfo, validRpe };
