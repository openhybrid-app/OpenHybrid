// @ts-check
// =============================================================================
// IMPORT ROUTE ATTRIBUTION SAFETY
//
// A Replace that cannot prove complete GPS coverage keeps the local route store.
// Those preserved routes must not be reachable through the legacy week/day
// fallback from an unrelated imported run. This pure guard finds every imported
// run that would use that fallback and reports whether a preserved route exists
// in one of the slots the lookup could reach.
// =============================================================================
import { runSessionsForDay } from './run-sessions.js';
import { slotKey } from './route-identity.js';

const LEGACY_SESSION_PREFIX = 'run_legacy_';
const DAY_KEYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

/**
 * @param {any} state imported/migrated state
 * @param {{ records?: any[], legacyKeys?: string[] }} [snapshot] preserved route store
 * @returns {{ weekKey: string, day: string, sessionId: string|null, reason: 'activation-slot'|'legacy-week-day' } | null}
 */
export function findPreservedRouteConflict(state, snapshot = {}) {
  const records = Array.isArray(snapshot.records) ? snapshot.records : [];
  const legacyKeys = new Set((Array.isArray(snapshot.legacyKeys) ? snapshot.legacyKeys : []).map(String));
  const slots = new Set();
  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    if (typeof record.slotKey === 'string' && record.slotKey) {
      slots.add(record.slotKey);
    } else if (record.week != null && record.day != null) {
      slots.add(slotKey(record.activationId, String(record.week), String(record.day)));
    }
  }

  const activationsFor = (week) => {
    const out = new Set();
    if (week && typeof week === 'object' && week.activationId) out.add(String(week.activationId));
    if (state && typeof state === 'object' && state.activeActivationId) out.add(String(state.activeActivationId));
    out.add('legacy');
    return out;
  };

  const weeks = state && typeof state === 'object' && state.weeks && typeof state.weeks === 'object'
    ? state.weeks : {};
  for (const [weekKey, week] of Object.entries(weeks)) {
    if (!week || typeof week !== 'object') continue;
    for (const day of DAY_KEYS) {
      for (const session of runSessionsForDay(week, day)) {
        if (!session || typeof session !== 'object') continue;
        const sessionId = typeof session.sessionId === 'string' ? session.sessionId : '';
        // A modern session id resolves exactly (or not at all); it never falls
        // back to another route for the slot.
        if (sessionId && !sessionId.startsWith(LEGACY_SESSION_PREFIX)) continue;
        if (legacyKeys.has(`${weekKey}_${day}`)) {
          return { weekKey, day, sessionId: sessionId || null, reason: 'legacy-week-day' };
        }
        for (const activation of activationsFor(week)) {
          if (slots.has(slotKey(activation, weekKey, day))) {
            return { weekKey, day, sessionId: sessionId || null, reason: 'activation-slot' };
          }
        }
      }
    }
  }
  return null;
}
