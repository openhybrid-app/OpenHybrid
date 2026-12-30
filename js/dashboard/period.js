// @ts-check
// All input is provided by the caller. No storage, DOM, preview fixtures or caches.
import { ACTIVITY_CATEGORIES, buildActivityAccounting } from '../../js/activities/accounting.js';
import { inRange } from '../../js/analytics/ranges.js';
import { indexSlotsByDate } from '../../js/analytics/weekly-aggregate.js';
import { strengthPeriod } from './strength-model.js';

export function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

export function formatNumberText(value) {
  return Math.round(Number(value) || 0).toLocaleString('en-AU');
}

export function loadDisplaySummary({ knownLoad, sessionCount, loadKnownSessions, ratedSessions, unratedSessions }) {
  const total = Math.max(0, Number(sessionCount) || 0);
  const known = Math.max(0, Number(loadKnownSessions) || 0);
  const rated = Math.max(0, Number(ratedSessions) || 0);
  const unknown = Math.max(0, total - known);
  const knownValue = round1(knownLoad);
  const unrated = Math.max(0, Number(unratedSessions) || 0);
  const missingDuration = Math.max(0, unknown - unrated);
  const ratedWording = known === rated
    ? `${known} of ${total} session${total === 1 ? '' : 's'} rated`
    : `${known} of ${total} sessions with known load`;
  let state = 'complete';
  if (total === 0) state = 'empty';
  else if (known === 0) state = 'unknown';
  else if (unknown > 0) state = 'partial';
  const coverageParts = [];
  if (unrated > 0) coverageParts.push(`${unrated} unrated (effort unknown)`);
  if (missingDuration > 0) coverageParts.push(`${missingDuration} missing duration`);
  const coverageText = total === 0
    ? 'No sessions recorded'
    : `${ratedWording}${coverageParts.length ? ` · ${coverageParts.join(' · ')}` : ''}`;
  if (state === 'empty') {
    return {
      state, hasKnownLoad: false, knownLoad: knownValue, sessionCount: total,
      loadKnownSessions: known, ratedSessions: rated, unratedSessions: unrated,
      unknownSessions: 0, coverageText, headline: 'No sessions',
      valueText: '—', unit: '', detail: 'Nothing logged in this window.',
      tooltip: 'No sessions recorded. Missing effort is not zero load.',
    };
  }
  if (state === 'unknown') {
    const parts = [];
    if (unrated > 0) parts.push(`${unrated} unrated`);
    if (missingDuration > 0) parts.push(`${missingDuration} missing duration`);
    return {
      state, hasKnownLoad: false, knownLoad: knownValue, sessionCount: total,
      loadKnownSessions: known, ratedSessions: rated, unratedSessions: unrated,
      unknownSessions: unknown, coverageText, headline: 'Load unknown',
      valueText: 'Unknown', unit: '', detail: `Load unknown — ${parts.join(', ') || 'no rated sessions'}.`,
      tooltip: `Load is unknown, not zero: 0 of ${total} sessions have both RPE and duration.`,
    };
  }
  if (state === 'partial') {
    const unknownParts = [];
    if (unrated > 0) unknownParts.push(`${unrated} unrated (effort unknown)`);
    if (missingDuration > 0) unknownParts.push(`${missingDuration} missing duration`);
    return {
      state, hasKnownLoad: true, knownLoad: knownValue, sessionCount: total,
      loadKnownSessions: known, ratedSessions: rated, unratedSessions: unrated,
      unknownSessions: unknown, coverageText, headline: formatNumberText(knownValue),
      valueText: formatNumberText(knownValue), unit: 'pts known',
      detail: `Partially known total — ${unknownParts.join(' · ') || `${unknown} session${unknown === 1 ? '' : 's'} without known load`}.`,
      tooltip: `Known sRPE load from ${known} of ${total} sessions; missing effort or duration is unknown, not zero.`,
    };
  }
  return {
    state, hasKnownLoad: true, knownLoad: knownValue, sessionCount: total,
    loadKnownSessions: known, ratedSessions: rated, unratedSessions: unrated,
    unknownSessions: 0, coverageText, headline: formatNumberText(knownValue),
    valueText: formatNumberText(knownValue), unit: 'pts',
    detail: 'Every session has duration and RPE; load total is complete.',
    tooltip: `Complete sRPE load from ${known} of ${total} rated sessions.`,
  };
}

export function emptyCategoryTotals() {
  return Object.fromEntries(ACTIVITY_CATEGORIES.map((category) => [category, {
    minutes: 0, load: 0, sessions: 0, ratedMinutes: 0, unratedMinutes: 0,
  }]));
}

/** Sum canonical daily output and canonical sessions for one inclusive window. */
export function canonicalRangeTotals(accounting, range) {
  const categories = emptyCategoryTotals();
  let totalLoad = 0;
  let totalMinutes = 0;
  for (const row of accounting.daily) {
    if (!inRange(row.date, range)) continue;
    totalLoad += Number(row.total) || 0;
    for (const category of ACTIVITY_CATEGORIES) {
      const source = row.categories?.[category];
      if (!source) continue;
      const bucket = categories[category];
      bucket.minutes += Number(source.min) || 0;
      bucket.load += Number(source.load) || 0;
      bucket.sessions += Number(source.sessions) || 0;
      bucket.ratedMinutes += Number(source.ratedMin) || 0;
      bucket.unratedMinutes += Number(source.unratedMin) || 0;
    }
  }
  const sessions = accounting.sessions
    .filter((session) => inRange(session.localDate, range))
    .sort((a, b) => String(b.localDate).localeCompare(String(a.localDate))
      || Number(b.startTs || 0) - Number(a.startTs || 0)
      || String(a.id).localeCompare(String(b.id)));
  for (const category of ACTIVITY_CATEGORIES) totalMinutes += categories[category].minutes;
  let highIntensityMinutes = null;
  let zoneSessions = 0;
  let recordedMotorisedDistanceM = 0;
  for (const session of sessions) {
    if (session.physiology?.highIntensityMin != null) {
      highIntensityMinutes = (highIntensityMinutes || 0) + Number(session.physiology.highIntensityMin);
      zoneSessions += 1;
    }
    if (session.category === 'motorised' && session.recordedDistanceM != null) {
      recordedMotorisedDistanceM += Number(session.recordedDistanceM) || 0;
    }
  }
  const activeDaySet = new Set(sessions.map((session) => session.localDate).filter(Boolean));
  const ratedSessions = sessions.filter((session) => session.rpe != null).length;
  const unratedSessions = sessions.filter((session) => session.rpe == null).length;
  const loadKnownSessions = sessions.filter((session) => session.rpe != null && Number(session.durationSec) > 0).length;
  const loadUnknownSessions = sessions.length - loadKnownSessions;
  const loadDisplay = loadDisplaySummary({
    knownLoad: totalLoad,
    sessionCount: sessions.length,
    loadKnownSessions,
    ratedSessions,
    unratedSessions,
  });
  return {
    range,
    sessions,
    sessionCount: sessions.length,
    activeDays: activeDaySet.size,
    ratedSessions,
    unratedSessions,
    loadKnownSessions,
    loadUnknownSessions,
    loadDisplay,
    totalLoad: round1(totalLoad),
    totalMinutes: round1(totalMinutes),
    categories,
    highIntensityMinutes: highIntensityMinutes == null ? null : round1(highIntensityMinutes),
    zoneSessions,
    recordedMotorisedDistanceM: recordedMotorisedDistanceM > 0 ? recordedMotorisedDistanceM : null,
  };
}


export function dashboardSource(state, { todayISO, tz }) {
  const index = indexSlotsByDate(state, { tz });
  const accounting = buildActivityAccounting(state, { throughDate: todayISO, tz, index });
  function period(range) {
    const strength = strengthPeriod(state, index, range, todayISO);
    const observed = { ...range, endISO: strength.throughISO };
    const totals = canonicalRangeTotals(accounting, observed);
    return { totals, strengthTotals: strength.totals, goals: strength.goals,
      throughISO: strength.throughISO, requestedRange: range };
  }
  return { index, accounting, period };
}
