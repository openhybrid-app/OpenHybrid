// @ts-check
// =============================================================================
// READINESS BAND MODEL (js/analytics/readiness-band.js)
//
// The Progress hub's answer to "can I push today?" — a TODAY-scoped band (like
// Pulse is the current week), built from the one shared readiness snapshot.
// It never re-derives the score: `buildReadinessSnapshot` owns it, and this
// module only chooses what a compact band can say.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { formatDayMonthShort } from '../dates.js';
import { buildReadinessSnapshot } from './readiness.js';

const HRV_LABEL = Object.freeze({
  elevated: 'Elevated',
  baseline: 'Baseline',
  suppressed: 'Suppressed',
  low: 'Low',
});

/**
 * Only signals that actually contributed to the score are shown, so the band
 * never implies a reading it did not use. Three short items fit one phone line.
 * @param {any} snapshot
 */
function signalItems(snapshot) {
  const ready = snapshot.ready || {};
  const available = Array.isArray(ready.available) ? ready.available : [];
  const items = [];
  if (available.includes('load') && snapshot.hasLoad && snapshot.ctl > 0) {
    items.push({ label: 'Load', value: `${(snapshot.atl / snapshot.ctl).toFixed(2)}` });
  }
  const sleepHours = Number(snapshot.signals.sleepHours);
  if (available.includes('sleep') && Number.isFinite(sleepHours) && sleepHours > 0) {
    // Format the reading once to one decimal; raw binary float arithmetic can
    // otherwise leak values like 6.6000000000000005 into the band.
    items.push({ label: 'Sleep', value: `${sleepHours.toFixed(1)} h` });
  }
  if (available.includes('hrv') && snapshot.signals.hrvStat) {
    items.push({ label: 'HRV', value: HRV_LABEL[snapshot.signals.hrvStat.status] || 'Baseline' });
  }
  if (available.includes('restingHr') && snapshot.signals.latestRestingHr?.bpm) {
    items.push({ label: 'Resting HR', value: `${snapshot.signals.latestRestingHr.bpm}` });
  }
  return items.slice(0, 3);
}

/**
 * @param {any} state
 * @param {{ todayISO?: string }} [options]
 */
export function buildReadinessBandModel(state, options = {}) {
  const snapshot = buildReadinessSnapshot(state, options);
  const ready = snapshot.ready;
  return {
    hasData: !!ready.hasData,
    todayISO: snapshot.todayISO,
    dateLabel: formatDayMonthShort(snapshot.todayISO),
    score: ready.score,
    status: ready.status || '',
    baselineBuilding: ready.baselineBuilding === true,
    baseline: snapshot.baseline || ready.baseline || null,
    baselineStatus: ready.baselineStatus || snapshot.baseline?.status || null,
    recommendation: ready.recommendation || '',
    confidence: ready.confidence || 'none',
    inputCount: ready.inputCount || 0,
    limiting: ready.limiting || null,
    tone: ready.tone || 'none',
    // A check-in is the one input the athlete can add in 30 seconds, so the band
    // offers it precisely when it is missing.
    checkInDone: !!snapshot.signals.todayWellness,
    signals: signalItems(snapshot),
  };
}
