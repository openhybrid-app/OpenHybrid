// @ts-check
// =============================================================================
// ACTIVITY TITLES — first-class per-workout custom names
//
// A custom title is stored separately from every underlying owner:
//   • state.activityTitles[activityKey] = { title, updatedAt }
//   • underlying programme day title, imported week.sessionTitle, Garmin
//     sourceTitle and activity type stay untouched.
// Reset removes only the custom entry and falls back to the existing original /
// programme-derived / system fallback title.
// =============================================================================

export const MAX_ACTIVITY_TITLE_LENGTH = 80;

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]+/g;

/** @param {unknown} value */
export function normalizeActivityTitleText(value) {
  return String(value ?? '').normalize('NFC').replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Validate and normalize a user-entered title. Unicode code points (including
 * emoji) count as one character; combining marks are normalized by NFC first.
 * @param {unknown} value
 * @returns {{ ok: true, title: string } | { ok: false, error: string }}
 */
export function validateActivityTitle(value) {
  const title = normalizeActivityTitleText(value);
  if (!title) return { ok: false, error: 'Enter a workout name.' };
  if (Array.from(title).length > MAX_ACTIVITY_TITLE_LENGTH) {
    return { ok: false, error: `Keep the name to ${MAX_ACTIVITY_TITLE_LENGTH} characters or fewer.` };
  }
  if (/[<>]/.test(title)) {
    // Not rejected for safety (rendering escapes); just kept as normal text.
    // Angle brackets are legitimate gym notation, so no special handling here.
  }
  return { ok: true, title };
}

/** Sanitize an imported custom title; invalid/empty entries are dropped. */
export function sanitizeActivityTitleEntry(value) {
  if (!value || typeof value !== 'object') return null;
  const raw = /** @type {any} */ (value).title;
  if (typeof raw !== 'string') return null;
  const checked = validateActivityTitle(raw);
  if (!checked.ok) return null;
  const updatedAt = Number(/** @type {any} */ (value).updatedAt);
  return { title: checked.title, updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0 };
}

/** Identity for a strength/day session; mirrors buildActivityHistory().id. */
export function strengthActivityKey(weekKey, day, sessionId = null) {
  return sessionId ? `strength:${sessionId}` : `strength:${encodeURIComponent(String(weekKey))}:${day}`;
}

/** Identity for one run/walk session; mirrors buildActivityHistory().id. */
export function runActivityKey(weekKey, day, sessionId = null, index = 0) {
  return sessionId ? `run:${sessionId}` : `run:${encodeURIComponent(String(weekKey))}:${day}:${index}`;
}

export function activityRecordKey(recordingId) {
  return `activity:${recordingId}`;
}

/** @param {any} state @param {string} activityKey */
export function getCustomActivityTitle(state, activityKey) {
  const entry = state?.activityTitles?.[activityKey];
  return typeof entry === 'string' ? entry : (typeof entry?.title === 'string' ? entry.title : '');
}

/**
 * Apply a custom title override to a base title without mutating state.
 * @param {any} state @param {string} activityKey @param {string} baseTitle
 */
export function resolveActivityTitle(state, activityKey, baseTitle) {
  return getCustomActivityTitle(state, activityKey) || String(baseTitle || '').trim();
}

/**
 * @param {any} state
 * @param {string} activityKey
 * @param {{ baseTitle?: string, importedTitle?: string, programTitle?: string, fallbackTitle?: string }} [parts]
 */
export function activityTitleDetails(state, activityKey, parts = {}) {
  const customTitle = getCustomActivityTitle(state, activityKey);
  const fallbackTitle = String(parts.fallbackTitle || parts.baseTitle || 'Workout').trim();
  const importedTitle = String(parts.importedTitle || '').trim();
  const programTitle = String(parts.programTitle || '').trim();
  const baseTitle = String(parts.baseTitle || importedTitle || programTitle || fallbackTitle).trim();
  return {
    activityKey,
    customTitle,
    originalTitle: importedTitle || null,
    programTitle: programTitle || null,
    fallbackTitle,
    baseTitle,
    title: customTitle || baseTitle,
    isCustom: !!customTitle,
  };
}

/**
 * Set a validated custom title. Returns the validation result; caller persists.
 * @param {any} state @param {string} activityKey @param {unknown} rawTitle
 */
export function setActivityTitle(state, activityKey, rawTitle) {
  const checked = validateActivityTitle(rawTitle);
  if (!checked.ok) return checked;
  if (!state || typeof state !== 'object') return { ok: false, error: 'Workout unavailable.' };
  if (!state.activityTitles || typeof state.activityTitles !== 'object' || Array.isArray(state.activityTitles)) {
    state.activityTitles = {};
  }
  state.activityTitles[activityKey] = { title: checked.title, updatedAt: Date.now() };
  return checked;
}

/** Remove only the user override, restoring the derived/imported name. */
export function resetActivityTitle(state, activityKey) {
  if (state?.activityTitles && typeof state.activityTitles === 'object') {
    delete state.activityTitles[activityKey];
  }
  return true;
}

/** Move a custom title when a merge/reassignment changes an activity's id. */
export function copyActivityTitle(state, fromKey, toKey) {
  const title = getCustomActivityTitle(state, fromKey);
  if (!title || !toKey) return false;
  if (!state.activityTitles || typeof state.activityTitles !== 'object') state.activityTitles = {};
  state.activityTitles[toKey] = { title, updatedAt: Date.now() };
  return true;
}

/**
 * Normalize the optional title map at the load/import boundary. Invalid keys
 * or values are reported/dropped rather than reaching the UI; bounded to a
 * generous number of custom names (500) so a hostile file cannot balloon state.
 * @param {any} raw
 * @param {{ dropped?: Array<{kind:string,id:string,reason:string}>, max?: number }} [options]
 */
export function sanitizeActivityTitles(raw, options = {}) {
  const out = Object.create(null);
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const max = Number(options.max) || 500;
  let count = 0;
  for (const [key, value] of Object.entries(source)) {
    if (count >= max) break;
    if (!key || key.length > 220 || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const entry = sanitizeActivityTitleEntry(value);
    if (!entry) {
      options.dropped?.push({ kind: 'activity title', id: key, reason: 'invalid custom workout title' });
      continue;
    }
    out[key] = entry;
    count += 1;
  }
  return out;
}


/** Resolve the title of a strength session/day using the canonical History id. */
export function strengthTitleFor(state, weekKey, day, baseTitle) {
  const week = state?.weeks?.[weekKey];
  const id = strengthActivityKey(weekKey, day, week?.sessionId || null);
  return resolveActivityTitle(state, id, baseTitle);
}

/** Resolve the title of a run/walk session using the canonical History id. */
export function runTitleFor(state, weekKey, day, sessionId, baseTitle, index = 0) {
  const id = runActivityKey(weekKey, day, sessionId || null, index);
  return resolveActivityTitle(state, id, baseTitle);
}

/** The strength activity id for a stored day slot. */
export function strengthTitleKeyFor(state, weekKey, day) {
  const week = state?.weeks?.[weekKey];
  return strengthActivityKey(weekKey, day, week?.sessionId || null);
}

/**
 * Any single custom title attached to a calendar day slot: a renamed strength
 * workout wins, otherwise a renamed single run/walk is used. Returns '' when
 * nothing has been renamed, so callers fall back to their planned/imported title.
 */
export function dayCustomActivityTitle(state, weekKey, day) {
  const week = state?.weeks?.[weekKey];
  if (!week || !day) return '';
  const strengthCustom = getCustomActivityTitle(state, strengthActivityKey(weekKey, day, week.sessionId || null));
  if (strengthCustom) return strengthCustom;
  const sessions = Array.isArray(week.runSessions?.[day]) ? week.runSessions[day] : [];
  if (sessions.length === 1) {
    const custom = getCustomActivityTitle(state, runActivityKey(weekKey, day, sessions[0]?.sessionId || null, 0));
    if (custom) return custom;
  }
  const legacy = week.runs?.[day];
  if (!sessions.length && legacy && ((parseFloat(legacy.dist) || 0) > 0 || String(legacy.time || '').trim())) {
    return getCustomActivityTitle(state, runActivityKey(weekKey, day, legacy.sessionId || null, 0));
  }
  return '';
}

/** Canonical custom-title key for the active cockpit slot (strength family). */
export function activeWorkoutTitleKey(state, weekKey, day) {
  const week = state?.weeks?.[weekKey];
  return strengthActivityKey(weekKey, day, week?.sessionId || null);
}
