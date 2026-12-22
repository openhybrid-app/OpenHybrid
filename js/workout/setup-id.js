// @ts-check
// =============================================================================
// SETUP IDENTITY (js/workout/setup-id.js)
//
// Tiny dependency-free helpers for the optional per-exercise setup stamp on a
// completed set. Legacy sets have no setupId and remain valid; no setup is
// invented for them. A mixed or malformed identity is never treated as a
// comparable setup.
// =============================================================================

export const MAX_SETUP_ID_LENGTH = 48;

/** @param {unknown} value */
export function isSetupId(value) {
  if (typeof value !== 'string') return false;
  const text = value.trim();
  return text.length > 0 && text.length <= MAX_SETUP_ID_LENGTH
    && /^[A-Za-z0-9_.:-]+$/.test(text);
}

/**
 * Normalize one stored setup reference. Absent/blank means legacy "no setup"
 * (null). A present but malformed value returns null plus ok:false so callers
 * can fail closed instead of silently comparing it as legacy.
 * @param {unknown} value
 * @returns {{ ok: boolean, id: string|null }}
 */
export function readSetupId(value) {
  if (value == null) return { ok: true, id: null };
  if (typeof value !== 'string') return { ok: false, id: null };
  if (value.trim() === '') return { ok: true, id: null };
  return isSetupId(value) ? { ok: true, id: value.trim() } : { ok: false, id: null };
}

/**
 * Uniform setup identity across a set list (working sets only; callers pass the
 * sets they want compared). Missing/blank entries are the legacy null bucket.
 * Any malformed value or mixture of setups returns ok:false.
 * @param {any[]} sets
 * @returns {{ ok: boolean, setupId: string|null }}
 */
export function uniformSetupIdForSets(sets) {
  const list = Array.isArray(sets) ? sets : [];
  let seen = false;
  let value = null;
  for (const set of list) {
    const reading = readSetupId(set?.setupId);
    if (!reading.ok) return { ok: false, setupId: null };
    if (!seen) {
      seen = true;
      value = reading.id;
    } else if (reading.id !== value) {
      return { ok: false, setupId: null };
    }
  }
  return { ok: true, setupId: seen ? value : null };
}
