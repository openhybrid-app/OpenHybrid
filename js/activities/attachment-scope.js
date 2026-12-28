// @ts-check
// A legacy week-level recording pointer is not an attachment to every day.
// Explicit recording metadata must agree with the physical session. Unscoped
// legacy recordings may enrich a uniquely dated compatible session only.
import { activityTypeDefinition, normalizeActivityType } from './classification.js';
import { strengthActivityKey } from './titles.js';

/** @param {any} recording @param {any} week @param {string} weekKey @param {string} day @param {string} id @param {string} kind */
export function recordingMatchesSession(recording, week, weekKey, day, id, kind) {
  if (!recording) return false;
  if (recording.attachedWeekKey && String(recording.attachedWeekKey) !== String(weekKey)) return false;
  if (recording.attachedDay && recording.attachedDay !== day) return false;
  if (recording.linkedActivityId) {
    if (recording.linkedActivityId === id) return true;
    // Historical attachments used the exact slot key even when the session
    // later acquired a durable session id. Require both explicit slot fields
    // to agree before accepting that legacy alias.
    return kind === 'strength'
      && !!recording.attachedWeekKey && recording.attachedDay === day
      && recording.linkedActivityId === strengthActivityKey(weekKey, day);
  }
  // A day-only legacy link cannot choose between multiple runs.
  if (kind !== 'strength') return false;
  const def = activityTypeDefinition(normalizeActivityType(recording.activityType));
  if (def.kind === 'run') return false;
  if (recording.attachedDay) return true;
  const dates = Object.entries(week?.dates || {}).filter(([, date]) => !!date);
  if (recording.localDate) {
    const matches = dates.filter(([, date]) => date === recording.localDate);
    return matches.length === 1 && matches[0][0] === day;
  }
  return dates.length === 1 && dates[0][0] === day;
}
