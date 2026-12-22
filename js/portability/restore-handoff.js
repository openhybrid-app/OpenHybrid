// @ts-check
// =============================================================================
// RESTORE HANDOFF (js/portability/restore-handoff.js)
//
// Two one-shot, session-scoped UI hints after a full welcome restore:
//   • offer to resume an unfinished workout once the restored Home is shown;
//   • suppress the automatic "start next week?" prompt for that first restored
//     boot, so restoring an old backup never advances/asks to advance a plan
//     merely because calendar time passed.
// They live in sessionStorage (never backups/state) and are consumed once.
// =============================================================================
export const RESTORE_RESUME_HANDOFF_KEY = 'openhybrid_restore_resume_v1';
export const RESTORE_AUTO_ADVANCE_SUPPRESSION_KEY = 'openhybrid_restore_no_auto_advance_v1';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function defaultStorage(storage) {
  if (storage !== undefined) return storage;
  try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { return null; }
}

export function handoffForWorkout(workout) {
  if (!isRecord(workout) || workout.present !== true) return null;
  const title = cleanText(workout.title, 120) || 'Unfinished workout';
  const day = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].includes(workout.day) ? workout.day : null;
  return {
    v: 1,
    kind: workout.kind === 'one-off' ? 'one-off' : 'program',
    weekKey: cleanText(workout.weekKey, 160) || null,
    day,
    title,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(workout.date || '')) ? workout.date : null,
  };
}

/** @param {any} workout @param {Storage|undefined|null} [storage] */
export function setRestoreResumeHandoff(workout, storage) {
  const clean = handoffForWorkout(workout);
  const store = defaultStorage(storage);
  if (!store) return false;
  try {
    if (clean) store.setItem(RESTORE_RESUME_HANDOFF_KEY, JSON.stringify(clean));
    else store.removeItem(RESTORE_RESUME_HANDOFF_KEY);
    return true;
  } catch { return false; }
}

/** @param {Storage|undefined|null} [storage] */
export function peekRestoreResumeHandoff(storage) {
  const store = defaultStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(RESTORE_RESUME_HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.v !== 1) return null;
    const title = cleanText(parsed.title, 120);
    if (!title) return null;
    return {
      v: 1,
      kind: parsed.kind === 'one-off' ? 'one-off' : 'program',
      weekKey: cleanText(parsed.weekKey, 160) || null,
      day: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].includes(parsed.day) ? parsed.day : null,
      title,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.date || '')) ? parsed.date : null,
    };
  } catch { return null; }
}

/** @param {Storage|undefined|null} [storage] */
export function clearRestoreResumeHandoff(storage) {
  const store = defaultStorage(storage);
  if (!store) return false;
  try { store.removeItem(RESTORE_RESUME_HANDOFF_KEY); return true; } catch { return false; }
}

/** Mark the next boot as a restored session (no automatic week-advance prompt). */
export function suppressRestoreAutoAdvance(storage) {
  const store = defaultStorage(storage);
  if (!store) return false;
  try { store.setItem(RESTORE_AUTO_ADVANCE_SUPPRESSION_KEY, '1'); return true; } catch { return false; }
}

/** Consume the one-boot suppression; true only for the restored launch. */
export function consumeRestoreAutoAdvanceSuppression(storage) {
  const store = defaultStorage(storage);
  if (!store) return false;
  try {
    const active = store.getItem(RESTORE_AUTO_ADVANCE_SUPPRESSION_KEY) === '1';
    if (active) store.removeItem(RESTORE_AUTO_ADVANCE_SUPPRESSION_KEY);
    return active;
  } catch { return false; }
}
