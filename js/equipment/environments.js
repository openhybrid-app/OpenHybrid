// @ts-check
// =============================================================================
// TRAINING ENVIRONMENTS (js/equipment/environments.js)
//
// Session-level equipment switching on top of the one profile owner
// (`js/equipment-profiles.js`). Supports persistent vs temporary switches,
// preserves the profile that was active when a set was completed, and never
// assumes two gyms' machine weights are comparable.
//
// ADDITIVE STORAGE on the numeric/one-off week record:
//   week.equipmentByDay[day]   = profile id used for that session
//   week.equipmentTemporary[day] = { previousProfileId, switchedAt }
// Completed sets get `equipmentProfileId` via stampSetEquipmentProfile when
// completed (legacy sets without a stamp stay comparable only with legacy).
//
// No location/GPS permission, no tracking, no network.
// =============================================================================
import {
  ensureEquipmentProfiles, getActiveEquipmentProfile,
  getEquipmentProfileById, switchEquipmentProfile, getActivePreferredSubstitution,
} from '../equipment-profiles.js';
import { isCompletedSet } from '../set-utils.js';

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** The profile used for a workout session (falls back to the active profile). */
export function sessionEquipmentProfileId(state, weekKey, day) {
  const week = state?.weeks?.[String(weekKey)];
  const stored = week?.equipmentByDay?.[day];
  if (typeof stored === 'string' && getEquipmentProfileById(state, stored)) return stored;
  return getActiveEquipmentProfile(state)?.id || null;
}

/** The profile record used for a workout session. */
export function sessionEquipmentProfile(state, weekKey, day) {
  const id = sessionEquipmentProfileId(state, weekKey, day);
  return (id && getEquipmentProfileById(state, id)) || getActiveEquipmentProfile(state);
}

/** Whether the session has a temporary switch pending restore. */
export function sessionEquipmentIsTemporary(state, weekKey, day) {
  return !!state?.weeks?.[String(weekKey)]?.equipmentTemporary?.[day];
}

/**
 * Switch the equipment profile for a session.
 * @param {any} state
 * @param {string} profileId
 * @param {{ weekKey: string|number, day: string, temporary?: boolean }} options
 */
export function switchSessionEquipmentProfile(state, profileId, options = /** @type {any} */ ({})) {
  const weekKey = String(options.weekKey ?? '');
  const day = options.day;
  if (!state || !profileId || !weekKey || !day) return { ok: false, reason: 'Choose a gym profile first.' };
  ensureEquipmentProfiles(state);
  ensureWeekCollections(state, weekKey);
  const week = state.weeks[weekKey];
  const currentActive = getActiveEquipmentProfile(state)?.id || null;
  const before = sessionEquipmentProfileId(state, weekKey, day);
  if (before === profileId && currentActive === profileId && !week.equipmentTemporary?.[day]) {
    return { ok: true, unchanged: true, profileId, temporary: false };
  }
  if (options.temporary === false) {
    // Persistent switch: update the global active profile and clear any temp mark.
    if (!switchEquipmentProfile(state, profileId)) return { ok: false, reason: 'That gym profile no longer exists.' };
    week.equipmentByDay[day] = profileId;
    if (week.equipmentTemporary) delete week.equipmentTemporary[day];
    return { ok: true, profileId, temporary: false, previousProfileId: before };
  }
  // Temporary switch: remember the profile to restore when this workout ends.
  const previousProfileId = week.equipmentTemporary?.[day]?.previousProfileId
    ?? (currentActive || before);
  if (!switchEquipmentProfile(state, profileId)) return { ok: false, reason: 'That gym profile no longer exists.' };
  week.equipmentByDay[day] = profileId;
  week.equipmentTemporary[day] = { previousProfileId, switchedAt: new Date().toISOString() };
  return { ok: true, profileId, temporary: true, previousProfileId, previousSessionProfileId: before };
}

/**
 * End a session's temporary equipment switch (finish, discard or back out).
 * The used profile stays recorded on `week.equipmentByDay` for history/review.
 * @param {any} state @param {string|number} weekKey @param {string} day
 */
export function endSessionEquipmentTemporary(state, weekKey, day) {
  const week = state?.weeks?.[String(weekKey)];
  const pending = week?.equipmentTemporary?.[day];
  if (!week || !pending) return { restored: false };
  const restoreId = pending.previousProfileId;
  if (restoreId && getEquipmentProfileById(state, restoreId)) {
    switchEquipmentProfile(state, restoreId);
  }
  delete week.equipmentTemporary[day];
  return { restored: true, profileId: restoreId || null };
}

/** Clear temporary equipment state for an active one-off discard. */
export function endAllTemporaryEquipmentForWeek(state, weekKey) {
  const week = state?.weeks?.[String(weekKey)];
  if (!week?.equipmentTemporary) return;
  for (const day of Object.keys(week.equipmentTemporary)) endSessionEquipmentTemporary(state, weekKey, day);
}

function ensureWeekCollections(state, weekKey) {
  if (!state.weeks || typeof state.weeks !== 'object') state.weeks = {};
  if (!isObject(state.weeks[weekKey])) state.weeks[weekKey] = {};
  const week = state.weeks[weekKey];
  if (!isObject(week.equipmentByDay)) week.equipmentByDay = {};
  if (!isObject(week.equipmentTemporary)) week.equipmentTemporary = {};
}

/**
 * Stamp a newly completed set with the exact equipment environment active at
 * completion. Never rewrites an existing stamp or historical row.
 * @param {any} set @param {any} state @param {{ weekKey?: string|number, day?: string }|null} [context]
 */
export function stampSetEquipmentProfile(set, state, context = null) {
  if (!set || !isCompletedSet(set) || set.equipmentProfileId) return set;
  let profileId = null;
  if (context?.weekKey && context?.day) profileId = sessionEquipmentProfileId(state, context.weekKey, context.day);
  if (!profileId) {
    ensureEquipmentProfiles(state);
    profileId = getActiveEquipmentProfile(state)?.id || null;
  }
  if (profileId) set.equipmentProfileId = profileId;
  return set;
}

/**
 * Whether two completed sets came from the same equipment environment. Legacy
 * unstamped history is treated as compatible (never retroactively re-labelled),
 * while two different explicit profile ids are never directly comparable.
 */
export function sameEquipmentEnvironment(a, b) {
  const aId = typeof a === 'string' ? a : a?.equipmentProfileId;
  const bId = typeof b === 'string' ? b : b?.equipmentProfileId;
  if (!aId || !bId) return true;
  return aId === bId;
}

/**
 * Filter a session history to the active/current environment: stamped rows from
 * a DIFFERENT profile are excluded; legacy unstamped rows remain visible. A
 * machine weight in Gym A is never used as the previous load for Gym B.
 */
export function filterHistoryForEnvironment(rows, activeProfileId) {
  if (!Array.isArray(rows)) return [];
  if (!activeProfileId) return rows;
  return rows.filter((row) => {
    if (!row) return false;
    const profileId = row.equipmentProfileId
      || (Array.isArray(row.workingSets) ? uniformEquipmentProfileId(row.workingSets) : null);
    return !profileId || profileId === activeProfileId;
  });
}

function uniformEquipmentProfileId(sets) {
  const ids = new Set((Array.isArray(sets) ? sets : [])
    .filter((set) => set && isCompletedSet(set) && typeof set.equipmentProfileId === 'string' && set.equipmentProfileId)
    .map((set) => set.equipmentProfileId));
  return ids.size === 1 ? [...ids][0] : null;
}

/**
 * Profile-specific preferred alternative for an exercise (re-exported so the
 * substitution UI reads one owner).
 */
export function preferredAlternativeForSession(state, weekKey, day, exerciseName) {
  const id = sessionEquipmentProfileId(state, weekKey, day);
  const profile = id ? getEquipmentProfileById(state, id) : null;
  const map = profile?.preferredSubstitutions || {};
  const key = String(exerciseName || '').trim();
  return map[key] || getActivePreferredSubstitution(state, key) || '';
}
