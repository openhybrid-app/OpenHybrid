// @ts-check
// =============================================================================
// RANGE SUMMARY (js/analytics/range-summary.js)
//
// "What did this period add up to?" — the one header row the Progress plan
// specified (sessions · time · volume · sets) and the page never had.
//
// It composes values that already have owners: a session is the same strength /
// run / walk session Pulse counts, sets and tonnage come from `indexSlotsByDate`
// slot stats, and duration uses the canonical duration parsers. Nothing is
// re-derived and undated legacy work is excluded rather than guessed onto a day.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { indexSlotsByDate, gymTimeIsSession } from './weekly-aggregate.js';
import { parseStrengthDurationSeconds } from '../strength/duration.js';
import { parseDurationSeconds } from '../state/run-sessions.js';

/**
 * @param {any} state
 * @param {{ range: { id: string, startISO: string|null, endISO: string, days: number|null }, index?: any }} options
 */
export function buildRangeSummary(state, options) {
  const range = options?.range;
  if (!range) throw new Error('buildRangeSummary: range is required');
  const index = options.index || indexSlotsByDate(state);

  let strengthSessions = 0;
  let runSessions = 0;
  let walkSessions = 0;
  let workingSets = 0;
  let volumeKg = 0;
  let durationSec = 0;
  let sessionsWithDuration = 0;
  let runKm = 0;
  let walkKm = 0;
  /** @type {Set<string>} */
  const activeDates = new Set();

  for (const [date, slots] of index.allByDate) {
    if (range.startISO && date < range.startISO) continue;
    if (date > range.endISO) continue;
    for (const slot of slots) {
      const sets = slot.stats?.workingSets || 0;
      const strengthSession = sets > 0 || gymTimeIsSession(slot);
      if (strengthSession) {
        strengthSessions += 1;
        activeDates.add(date);
        const seconds = parseStrengthDurationSeconds(slot.gymStats?.time);
        durationSec += seconds;
        if (seconds > 0) sessionsWithDuration += 1;
      }
      workingSets += sets;
      volumeKg += slot.stats?.volumeKg || 0;
      for (const run of slot.runSessions || []) {
        const isWalk = run?.type === 'walk';
        const seconds = parseDurationSeconds(run?.time);
        const distanceKm = parseFloat(run?.dist) || 0;
        durationSec += seconds;
        if (seconds > 0) sessionsWithDuration += 1;
        activeDates.add(date);
        if (isWalk) {
          walkSessions += 1;
          walkKm += distanceKm;
        } else {
          runSessions += 1;
          runKm += distanceKm;
        }
      }
    }
  }

  const sessions = strengthSessions + runSessions + walkSessions;
  return {
    range,
    hasData: sessions > 0 || workingSets > 0,
    sessions,
    strengthSessions,
    runSessions,
    walkSessions,
    activeDays: activeDates.size,
    workingSets,
    volumeKg: Math.round(volumeKg),
    durationSec,
    sessionsWithDuration,
    durationMissing: Math.max(0, sessions - sessionsWithDuration),
    runKm: Math.round(runKm * 10) / 10,
    walkKm: Math.round(walkKm * 10) / 10,
  };
}
