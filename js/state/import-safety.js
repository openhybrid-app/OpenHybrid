// @ts-check
// =============================================================================
// IMPORT PRE-COMMIT REVISION
//
// An import preview can sit open while a workout, photo or GPS save changes the
// live state. The replacement writer must not act on the revision the athlete
// confirmed. This signature covers persisted user state but ignores derived
// bookkeeping that normal saves rewrite (load metrics, backup timestamps).
// =============================================================================

const IGNORED_KEYS = new Set([
  'loadMetrics',       // recomputed on every local save
  'lastBackupAt',      // export metadata, not athlete data
  '_hadStoredState',   // boot-only marker
  '_justOnboarded',    // onboarding-only marker
]);

/**
 * A stable signature of the user state that matters to a Replace. Returns null
 * when the state cannot be serialised, which callers must treat as unsafe.
 * @param {any} state
 * @returns {string|null}
 */
export function stateRevision(state) {
  try {
    return JSON.stringify(state, (key, value) => (IGNORED_KEYS.has(key) ? undefined : value));
  } catch {
    return null;
  }
}

/**
 * True when the live state no longer matches the captured revision.
 * @param {any} state
 * @param {string|null} capturedRevision
 * @returns {boolean}
 */
export function revisionChanged(state, capturedRevision) {
  if (!capturedRevision) return true;
  const current = stateRevision(state);
  return current == null || current !== capturedRevision;
}
