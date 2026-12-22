// @ts-check

export const SET_MODE = Object.freeze({ REPS: 'reps', TIME: 'time', DISTANCE: 'distance' });

/**
 * Canonical "is this set completed?" check. Tolerates every legacy encoding of
 * the `c` flag (`true`, `'true'`, `'on'`, `1`) that has appeared in stored data.
 * @param {any} s
 * @returns {boolean}
 */
export function isCompletedSet(s) {
  if (!s) return false;
  return s.c === true || s.c === 'true' || s.c === 'on' || s.c === 1;
}

/**
 * Warm-up sets are excluded from volume / e1RM. Covers both the current `type`
 * marker and the legacy `isWarmup` flag.
 * @param {any} s
 * @returns {boolean}
 */
export function isWarmupSet(s) {
  return !!(s && (s.type === 'W' || s.isWarmup));
}

/**
 * The shape this set is logged in.
 *
 * An explicit `mode` always wins. A stored set with no mode but a positive rep
 * count is a legacy rep set even on an exercise whose default is a hold — a
 * Plank logged as reps before this field existed must keep rendering as reps.
 * @param {any} s
 * @returns {'reps'|'time'|'distance'}
 */
export function setModeOf(s) {
  if (s?.mode === SET_MODE.TIME) return SET_MODE.TIME;
  if (s?.mode === SET_MODE.DISTANCE) return SET_MODE.DISTANCE;
  if (s?.mode === SET_MODE.REPS) return SET_MODE.REPS;
  // Tolerate a value written before its mode was stamped (a draft typed into a
  // time/distance row): the positive value is the honest signal. Legacy sets
  // have neither field and stay reps.
  if ((Number(s?.sec) || 0) > 0) return SET_MODE.TIME;
  if ((Number(s?.dist) || 0) > 0) return SET_MODE.DISTANCE;
  return SET_MODE.REPS;
}
