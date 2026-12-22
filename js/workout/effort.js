// @ts-check
// =============================================================================
// EFFORT — one reading of the athlete's RIR / RPE.
//
// The set sheet records reps in reserve in HALF steps (0 … 4+, where 4+ stores
// 4). A stored set carries the RIR it was entered with and the derived
// `rpe = 10 - rir`; imported sets may carry only one of the two, or only a
// `failure` flag. Readers go through effortForSet() instead of re-deriving the
// pair, so the logger, the previous-workout panel and sRPE agree.
//
// Pure: no DOM, no state import. `rated` is false when the effort was INFERRED
// (a failed set with no rating) rather than entered — analytics may count that
// set as RPE 10, but the UI must not present it as a recorded rating.
// =============================================================================

/** The scale the picker offers. `4+` is stored as the maximum, 4. */
export const EFFORT_SCALE = Object.freeze({ MIN: 0, MAX: 4, STEP: 0.5 });

/** The three global presentation/entry modes for effort. */
export const EFFORT_MODES = Object.freeze(['off', 'rir', 'rpe']);

/**
 * Normalize the stored global effort setting. Unknown or legacy-missing
 * values fall back to the product default (`rir`).
 * @param {any} value
 * @param {'off'|'rir'|'rpe'} [fallback]
 * @returns {'off'|'rir'|'rpe'}
 */
export function normalizeEffortMode(value, fallback = 'rir') {
  const text = String(value ?? '').trim().toLowerCase();
  return /** @type {'off'|'rir'|'rpe'} */ (EFFORT_MODES.includes(text) ? text : fallback);
}

/**
 * Coerce a number-ish value without letting '' or an array become a number.
 * @param {any} value
 * @returns {number|null}
 */
function numeric(value) {
  if (value == null || Array.isArray(value)) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value === 'symbol') return null;
  try {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  } catch {
    // A hostile valueOf/getter must not break a read of the logger.
    return null;
  }
}

/**
 * True for the boolean flag the app writes and the string spellings an import
 * may carry. Used by the load-memo signature as well as by effortForSet(), so
 * a failed set invalidates cached ATL/CTL in both encodings.
 * @param {any} set
 * @returns {boolean}
 */
export function isFailedSet(set) {
  const value = set && typeof set === 'object' ? set.failure : false;
  return value === true || value === 'true' || value === 1 || value === '1';
}

/**
 * Snap an entered RIR to the nearest half step inside the scale.
 *
 * Out-of-range and non-finite values return null rather than being clamped:
 * a stored RIR 8 is not "4+", it is a value this scale cannot represent, and
 * silently turning it into 4 would rewrite the athlete's history.
 * @param {any} value
 * @returns {number|null}
 */
export function normalizeEffortRir(value) {
  const n = numeric(value);
  if (n == null || n < EFFORT_SCALE.MIN || n > EFFORT_SCALE.MAX) return null;
  return Math.round(n / EFFORT_SCALE.STEP) * EFFORT_SCALE.STEP;
}

/**
 * Read a stored set's effort.
 *
 * `rir` wins when both are present, matching the sheet's RIR-first model; a
 * set with only `rpe` (imported or legacy) derives RIR from it. A failed set
 * with no rating contributes RPE 10 but is NOT marked rated, because the
 * athlete never chose a number.
 * @param {any} set
 * @returns {{ rir: number|null, rpe: number|null, rated: boolean }}
 */
export function effortForSet(set) {
  const source = set && typeof set === 'object' && !Array.isArray(set) ? set : {};
  const storedRir = numeric(source.rir);
  const storedRpe = numeric(source.rpe);
  const rir = storedRir != null
    ? storedRir
    : (storedRpe != null ? Math.round((10 - storedRpe) * 100) / 100 : null);
  if (rir == null) {
    if (isFailedSet(source)) return { rir: 0, rpe: 10, rated: false };
    return { rir: null, rpe: null, rated: false };
  }
  return { rir, rpe: Math.round((10 - rir) * 100) / 100, rated: true };
}

/**
 * Compact effort label for a set row or detail. '' when nothing was recorded.
 * `style: 'reps-left'` keeps the previous-workout column's existing wording.
 * @param {any} set
 * @param {{ scale?: 'rir'|'rpe', style?: 'label'|'reps-left' }} [options]
 * @returns {string}
 */
export function formatEffort(set, { scale = 'rir', style = 'label' } = {}) {
  const effort = effortForSet(set);
  if (!effort.rated) return '';
  if (style === 'reps-left') return `${effort.rir} ${effort.rir === 1 ? 'rep' : 'reps'} left`;
  return scale === 'rpe' ? `RPE ${effort.rpe}` : `RIR ${effort.rir}`;
}

const RIR_GLYPHS = Object.freeze({ 0: '0', 0.5: '½', 1: '1', 1.5: '1½', 2: '2', 2.5: '2½', 3: '3', 3.5: '3½', 4: '4+' });
const RPE_GLYPHS = Object.freeze({ 10: '10', 9.5: '9½', 9: '9', 8.5: '8½', 8: '8', 7.5: '7½', 7: '7', 6.5: '6½', 6: '6' });

/**
 * The one ordered source of truth for both scales, picker, inline cell and
 * rest-dock rating. Values ascend from hardest (RIR 0 / RPE 10) to easiest
 * (RIR 4+ / RPE 6 or less), matching the existing sheet order.
 */
export const EFFORT_OPTIONS = Object.freeze(Array.from(
  { length: Math.round((EFFORT_SCALE.MAX - EFFORT_SCALE.MIN) / EFFORT_SCALE.STEP) + 1 },
  (_, index) => {
    const rir = EFFORT_SCALE.MIN + (index * EFFORT_SCALE.STEP);
    const rpe = Math.round((10 - rir) * 100) / 100;
    const top = rir === EFFORT_SCALE.MAX;
    const rirAria = top
      ? '4 or more reps in reserve'
      : `${rir} ${rir === 1 ? 'rep' : 'reps'} in reserve`;
    const rpeAria = top
      ? 'RPE 6 or less — 4 or more reps in reserve'
      : `RPE ${rpe} — ${rirAria}`;
    return Object.freeze({
      rir,
      rpe,
      label: RIR_GLYPHS[rir],
      rpeLabel: RPE_GLYPHS[rpe],
      ariaLabel: rirAria,
      rpeAriaLabel: rpeAria,
      tone: rir <= 0 ? 'danger' : rir <= 1 ? 'warning' : 'neutral',
    });
  },
));

/** @param {number} value */
function exactOptionRir(value) {
  const n = numeric(value);
  if (n == null) return null;
  return EFFORT_OPTIONS.find((option) => Math.abs(option.rir - n) < 1e-9) || null;
}

/** @param {number} value */
function exactOptionRpe(value) {
  const n = numeric(value);
  if (n == null) return null;
  return EFFORT_OPTIONS.find((option) => Math.abs(option.rpe - n) < 1e-9) || null;
}

/** @param {number} value */
function effortNumberText(value) {
  return String(Math.round(Number(value) * 100) / 100);
}

/**
 * Pure model for the inline effort cell. Keeps stored precision intact even
 * when an imported value is not one of the logger's half steps; only the
 * display is formatted, the stored fields are never rewritten.
 * @param {any} set
 * @param {'off'|'rir'|'rpe'|string} [mode]
 * @param {number} [index] zero-based set index
 */
export function effortCellModel(set, mode = 'rir', index = 0) {
  const scale = normalizeEffortMode(mode) === 'rpe' ? 'rpe' : 'rir';
  const effort = effortForSet(set);
  const setNumber = Math.max(0, Number(index) || 0) + 1;
  if (!effort.rated) {
    return {
      rated: false,
      text: '—',
      ariaLabel: `Set ${setNumber} effort: not rated. Rate effort`,
      title: 'Rate effort',
      toneClass: 'effort-tone-unrated',
      rir: null,
      rpe: null,
      rirAttr: '',
    };
  }
  let text;
  let ariaLabel;
  let title;
  if (scale === 'rpe') {
    const option = exactOptionRpe(effort.rpe);
    text = option ? option.rpeLabel : effortNumberText(effort.rpe);
    ariaLabel = `Set ${setNumber} effort: ${option ? option.rpeAriaLabel : `RPE ${text}`}. Edit effort`;
    title = `RPE ${effortNumberText(effort.rpe)}`;
  } else {
    const option = exactOptionRir(effort.rir);
    text = option ? option.label : effortNumberText(effort.rir);
    ariaLabel = `Set ${setNumber} effort: ${option ? option.ariaLabel : `RIR ${text}`}. Edit effort`;
    title = `RIR ${effortNumberText(effort.rir)}`;
  }
  return {
    rated: true,
    text,
    ariaLabel,
    title,
    toneClass: effort.rir <= 0 ? 'effort-tone-danger' : effort.rir <= 1 ? 'effort-tone-warning' : 'effort-tone-neutral',
    rir: effort.rir,
    rpe: effort.rpe,
    rirAttr: effortNumberText(effort.rir),
  };
}
