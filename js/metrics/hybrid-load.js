// @ts-check
// =============================================================================
// UNIFIED HYBRID TRAINING LOAD (js/metrics/hybrid-load.js)
//
// One model over the canonical activity accounting path
// (`js/activities/accounting.js`). Every physical session is counted once,
// whether native strength, native/imported run, manual activity, standalone FIT
// recording or an attached sensor recording enriching a workout.
//
// Distinct dimensions are reported for the recent 7 days with 28/90-day and
// previous-28-day context:
//   • resistance workload (sRPE points + minutes + sets/muscle credits)
//   • cardiovascular / conditioning workload (rated non-walk running,
//     conditioning and endurance sRPE separately from motorised sport)
//   • high-intensity exposure (HR-zone 4–5 minutes where a recording has zones;
//     high-RPE sessions where rated; missing ≠ zero)
//   • external sport (motorised motocross/enduro/motorcycling minutes and
//     available physiological evidence; never added to running/cycling distance
//     or performance)
//   • session duration by modality (strength, running, conditioning, other
//     endurance, walking, motorised, mind-body, other)
//   • internal perceived effort coverage (sRPE only when RPE was supplied)
//   • session density and recent-vs-usual context (descriptive context, never
//     an injury prediction)
//
// Missing data is never zero-filled as poor performance. No muscle-specific
// resistance exposure is inferred from heart rate. Motorised distance is never
// treated as human-powered work.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { addDaysISO, localDayKey, todayKey } from '../dates.js';
import { buildActivityAccounting } from '../activities/accounting.js';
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
    walkingSessions: 0,
    externalSessions: 0,
    conditioningSessions: 0,
    externalEnduranceSessions: 0,
    motorisedSessions: 0,
    mindBodySessions: 0,
    // canonical timeline compatibility
    strengthLoad: 0,
    enduranceLoad: 0,
    walkLoad: 0,
    strengthMin: 0,
    enduranceMin: 0,
    walkMin: 0,
    unratedStrengthMin: 0,
    unratedEnduranceMin: 0,
    unratedExternalMin: 0,
    // modality-split load/minutes (each source counted once)
    runningLoad: 0,
    runningMin: 0,
    conditioningLoad: 0,
    conditioningMin: 0,
    externalEnduranceLoad: 0,
    externalEnduranceMin: 0,
    motorisedLoad: 0,
    motorisedMin: 0,
    mindBodyLoad: 0,
    mindBodyMin: 0,
    otherExternalLoad: 0,
    otherExternalMin: 0,
    ratedTimedMin: 0,
    unratedTimedMin: 0,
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

function cardioLoadOf(day) {
  return (Number(day.runningLoad) || 0)
    + (Number(day.conditioningLoad) || 0)
    + (Number(day.externalEnduranceLoad) || 0);
}

/**
 * @param {any} state
 * @param {{ todayISO?: string, tz?: string }} [options]
 */
export function buildHybridTrainingLoad(state, options = {}) {
  const today = localDayKey(options.todayISO || todayKey(options.tz)) || todayKey();
  const daysByDate = new Map();
  for (let offset = WINDOW_DAYS - 1; offset >= 0; offset -= 1) {
    const date = addDaysISO(today, -offset);
    daysByDate.set(date, zeroDay(date));
  }
  const dayFor = (date) => daysByDate.get(date) || null;

  // ── 1. One canonical accounting pass over every physical session ──────────
  let accounting;
  try {
    accounting = buildActivityAccounting(state, { throughDate: today, tz: options.tz });
  } catch {
    accounting = { sessions: [], daily: [], duplicates: [], excluded: [] };
  }
  for (const row of accounting.daily) {
    const day = dayFor(row.date);
    if (!day) continue;
    const cats = row.categories;
    day.strengthLoad += Number(cats.strength.load) || 0;
    day.strengthMin += Number(cats.strength.min) || 0;
    day.unratedStrengthMin += Number(cats.strength.unratedMin) || 0;
    day.enduranceLoad += Number(row.endurance) || 0;
    day.enduranceMin += Number(row.enduranceMin) || 0;
    day.walkLoad += Number(cats.walking.load) || 0;
    day.walkMin += Number(cats.walking.min) || 0;
    day.runningLoad += Number(cats.running.load) || 0;
    day.runningMin += Number(cats.running.min) || 0;
    day.conditioningLoad += Number(cats.conditioning.load) || 0;
    day.conditioningMin += Number(cats.conditioning.min) || 0;
    day.externalEnduranceLoad += Number(cats.endurance.load) || 0;
    day.externalEnduranceMin += Number(cats.endurance.min) || 0;
    day.motorisedLoad += Number(cats.motorised.load) || 0;
    day.motorisedMin += Number(cats.motorised.min) || 0;
    day.mindBodyLoad += Number(cats.mindBody.load) || 0;
    day.mindBodyMin += Number(cats.mindBody.min) || 0;
    day.otherExternalLoad += Number(cats.other.load) || 0;
    day.otherExternalMin += Number(cats.other.min) || 0;
    day.unratedEnduranceMin += (Number(cats.running.unratedMin) || 0) + (Number(cats.endurance.unratedMin) || 0);
    day.unratedExternalMin += (Number(cats.conditioning.unratedMin) || 0)
      + (Number(cats.motorised.unratedMin) || 0)
      + (Number(cats.mindBody.unratedMin) || 0)
      + (Number(cats.other.unratedMin) || 0);
  }

  const seenRecordingDate = new Set();
  const toleranceExternal = [];
  let lastUpdated = null;
  for (const session of accounting.sessions) {
    if (session.localDate && session.localDate <= today && (!lastUpdated || session.localDate > lastUpdated)) {
      lastUpdated = session.localDate;
    }
    const date = session.localDate;
    const day = dayFor(date);
    if (!day) continue;
    const durationMin = Math.max(0, (Number(session.durationSec) || 0) / 60);
    const rpe = validRpe(session.rpe);
    day.sessions += 1;
    if (session.category === 'strength') day.strengthSessions += 1;
    else if (session.category === 'running') day.runSessions += 1;
    else if (session.category === 'walking') { day.walkingSessions += 1; day.runSessions += 1; }
    else day.externalSessions += 1;
    if (session.category === 'conditioning') day.conditioningSessions += 1;
    else if (session.category === 'motorised') day.motorisedSessions += 1;
    else if (session.category === 'endurance') day.externalEnduranceSessions += 1;
    else if (session.category === 'mindBody') day.mindBodySessions += 1;

    if (rpe != null) {
      day.ratedSessions += 1;
      if (rpe >= 8) day.hardSessions += 1;
    }
    if (session.category !== 'walking' && durationMin > 0) {
      if (rpe != null) day.ratedTimedMin += durationMin;
      else day.unratedTimedMin += durationMin;
    }

    const recording = session.provider;
    if (recording && typeof recording === 'object' && session.recordingId) {
      const recKey = `${date}\u0000${session.recordingId}`;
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
          day.providerTrainingLoad = (Number(day.providerTrainingLoad) || 0) + providerLoad;
          day.providerTrainingLoadSessions = (Number(day.providerTrainingLoadSessions) || 0) + 1;
        }
        if (hasPhysiology) day.physiologySessions += 1;
      }
    }

    if (session.category === 'motorised' || session.category === 'conditioning') {
      toleranceExternal.push({
        date,
        title: String(session.title || ''),
        activityType: String(session.activityType || 'other'),
        category: session.category,
        durationMin: round1(durationMin),
        rpe,
        highIntensityMin: recording ? hrZoneInfo(recording)?.highMin ?? null : null,
        aerobicTe: recording ? finite(recording.aerobicTrainingEffect) : null,
        anaerobicTe: recording ? finite(recording.anaerobicTrainingEffect) : null,
        source: session.origin === 'imported' ? 'Garmin/FIT import' : 'OpenHybrid',
      });
    }
  }

  // ── 2. Windows & distinct dimensions ──────────────────────────────────────
  const last7 = aggregateDayRange(daysByDate, today, 0, 6);
  const last28 = aggregateDayRange(daysByDate, today, 0, 27);
  // Previous 4 weeks before the recent 7 days (offsets 7–34) so the recent week is never part of its own baseline.
  const prior28 = aggregateDayRange(daysByDate, today, 7, 34);
  const last90 = aggregateDayRange(daysByDate, today, 0, 89);

  const cardio7 = cardioLoadOf(last7);
  const cardio28 = cardioLoadOf(last28);
  const cardioPrior = cardioLoadOf(prior28);
  const runningMinutes7 = last7.runningMin;
  const conditioningMinutes7 = last7.conditioningMin;
  const conditioningSessions7 = last7.conditioningSessions;
  const externalEnduranceMinutes7 = last7.externalEnduranceMin;
  const motorisedMinutes7 = last7.motorisedMin;
  const motorisedSessions7 = last7.motorisedSessions;
  const walkingMinutes7 = last7.walkMin;
  const motorisedLoad7 = last7.motorisedLoad;
  const ratedTimedMin7 = last7.ratedTimedMin;
  const unratedTimedMin7 = last7.unratedTimedMin;
  const effortCoveragePct = (ratedTimedMin7 + unratedTimedMin7) > 0
    ? Math.round((ratedTimedMin7 / (ratedTimedMin7 + unratedTimedMin7)) * 100)
    : null;
  const highIntensityAvailable = last7.zoneSessions > 0;
  const highIntensityMin7 = highIntensityAvailable ? round1(last7.zoneHighSec / 60) : null;
  const totalRecordedMinutes7 = last7.strengthMin + last7.runningMin + last7.walkMin
    + last7.conditioningMin + last7.externalEnduranceMin + last7.motorisedMin
    + last7.mindBodyMin + last7.otherExternalMin;
  const totalPerceivedLoad7 = last7.strengthLoad
    + last7.runningLoad + last7.conditioningLoad + last7.externalEnduranceLoad
    + last7.motorisedLoad + last7.mindBodyLoad + last7.otherExternalLoad;

  // Distinct workload descriptors. These are intentionally NOT merged into one
  // score; each carries its evidence and limitation.
  const resistanceLoad7 = last7.strengthLoad;
  const cardiovascularRatedLoad7 = cardio7;
  const resistanceTolerance = toleranceFor(resistanceLoad7, prior28.strengthLoad, 'Resistance load');
  const cardiovascularTolerance = toleranceFor(cardiovascularRatedLoad7, cardioPrior, 'Cardiovascular load');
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
      cardioLoad: round1(cardioLoadOf(day)),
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
      cardioLoad += cardioLoadOf(day);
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

  const ambiguousDuplicates = (accounting.duplicates || []).filter((entry) => entry.ambiguous === true);

  return {
    today,
    lastUpdated,
    ambiguousDuplicateCount: ambiguousDuplicates.length,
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
    // Transparency: canonical accounting evidence for debugging/explanation.
    duplicates: accounting.duplicates || [],
    excluded: accounting.excluded || [],
    // Scalar summaries for consumers that need a compact context.
    summary: {
      sessions7: last7.sessions,
      activeDays7: last7.daysTrained,
      strengthSessions7: last7.strengthSessions,
      runSessions7: last7.runSessions,
      walkingSessions7: last7.walkingSessions,
      externalSessions7: last7.externalSessions,
      resistanceLoad7: round1(resistanceLoad7),
      resistanceLoad28: round1(last28.strengthLoad),
      cardiovascularRatedLoad7: round1(cardiovascularRatedLoad7),
      cardiovascularRatedLoad28: round1(cardio28),
      conditioningMinutes7: round1(conditioningMinutes7),
      conditioningSessions7,
      externalEnduranceMinutes7: round1(externalEnduranceMinutes7),
      motorisedMinutes7: round1(motorisedMinutes7),
      motorisedSessions7,
      motorisedLoad7: round1(motorisedLoad7),
      walkingMinutes7: round1(walkingMinutes7),
      strengthMinutes7: round1(last7.strengthMin),
      nonWalkEnduranceMinutes7: round1(runningMinutes7),
      runningMinutes7: round1(runningMinutes7),
      totalRecordedMinutes7: round1(totalRecordedMinutes7),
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
        ratedLoad28: round1(cardio28),
        runMinutes7: round1(runningMinutes7),
        conditioningMinutes7: round1(conditioningMinutes7),
        conditioningSessions7,
        externalEnduranceMinutes7: round1(externalEnduranceMinutes7),
        externalEnduranceSessions7: last7.externalEnduranceSessions,
        tolerance: cardiovascularTolerance,
        note: 'Running, conditioning (F45/HIIT/functional/cardio) and other human-powered endurance each contribute duration and rated sRPE once when supplied. Walking and motorised sport are kept separate.',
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
        perceivedLoad7: round1(motorisedLoad7),
        perceivedLoad28: round1(last28.motorisedLoad),
        highIntensityMinutes7: null,
        recent: externalRecent.filter((entry) => entry.category === 'motorised'),
        note: 'Motocross, enduro and motorcycling contribute session duration, session-RPE load and available physiological evidence only. Motorised distance never inflates running/cycling distance or performance.',
      },
      duration: {
        label: 'Session duration',
        strengthMinutes7: round1(last7.strengthMin),
        runningMinutes7: round1(runningMinutes7),
        nonWalkEnduranceMinutes7: round1(runningMinutes7),
        walkingMinutes7: round1(walkingMinutes7),
        conditioningMinutes7: round1(conditioningMinutes7),
        externalEnduranceMinutes7: round1(externalEnduranceMinutes7),
        motorisedMinutes7: round1(motorisedMinutes7),
        mindBodyMinutes7: round1(last7.mindBodyMin),
        otherExternalMinutes7: round1(last7.otherExternalMin),
        totalRecordedMinutes7: round1(totalRecordedMinutes7),
      },
      internalEffort: {
        label: 'Internal perceived effort',
        perceivedLoad7: round1(totalPerceivedLoad7),
        coveragePct: effortCoveragePct,
        ratedSessions7: last7.ratedSessions,
        hardSessions7: last7.hardSessions,
        unratedStrengthMinutes7: round1(last7.unratedStrengthMin),
        unratedEnduranceMinutes7: round1(last7.unratedEnduranceMin),
        unratedExternalMinutes7: round1(last7.unratedExternalMin),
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
      'Each physical session is counted once across manual, native and imported sources; ambiguous same-day similar records are flagged for review, never auto-merged.',
      'Muscle exposure comes only from logged strength sets and the shared muscle-credit owner.',
      'Recent-vs-usual ratios are context for your own training, not injury predictions or medical advice.',
    ],
  };
}

// Keep helper available for tests/other consumers; no hidden state.
export { hrZoneInfo, validRpe };
