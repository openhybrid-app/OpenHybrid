// @ts-check
// =============================================================================
// SET ENTRY (js/workout/set-entry.js) — roadmap Phase 2A
//
// Two of the set-row contract's requirements, modelled away from the DOM:
//
//   "previous values visible"
//   "invalid or incomplete input explained inline"
//
// PREVIOUS VALUES. The row already showed last time's numbers as input
// PLACEHOLDERS, which vanish the moment you type — exactly when you want to
// compare against them. `previousSetLabel` produces a label that can sit beside
// the field and stay put. Holds and carries get their own units.
//
// VALIDATION. Completion previously only asked "is this field non-empty?", so
// `-50` and `0` reps were both accepted. Neither is a real set, and a negative
// weight is not merely cosmetic: `setVolume` is `parseFloat(w) * parseInt(r)`,
// so one mistyped minus subtracts from tonnage, weekly volume, muscle credits
// and every landmark comparison built on them. This is the guard for that.
//
// The bounds are deliberately asymmetric. Impossible values are ERRORS and
// block the tick. Merely surprising ones are WARNINGS that inform and get out
// of the way — an athlete really can rep 120 bodyweight squats, and a logger
// that argues with them is a logger they stop using.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { plural } from '../util.js';
import {
  SET_MODE, formatDistance, formatDuration, isWarmupSet, parseDuration, setModeOf,
} from '../set-utils.js';

/**
 * The visual ghost for a blank row: the nearest earlier NON-warm-up set's
 * entered weight/reps, falling back to the coach's prescription.
 *
 * The ghost used to be the same prescription on every row, so after a set the
 * next row still showed the plan rather than what the athlete had just done.
 * Only ENTERED fields are copied; an empty row never seeds another empty row.
 *
 * @param {any[]} sets
 * @param {number} index
 * @param {{w?:any, r?:any}|null} [fallback]
 * @returns {{w:any, r:any}|null}
 */
export function ghostForRow(sets, index, fallback = null) {
  const normalise = (set) => (set ? { w: set.w ?? null, r: set.r ?? null } : null);
  if (!Array.isArray(sets) || index <= 0) return normalise(fallback);
  for (let i = index - 1; i >= 0; i--) {
    const set = sets[i];
    if (!set || isWarmupSet(set)) continue;
    const w = String(set.w ?? '').trim();
    const r = String(set.r ?? '').trim();
    if (w || r) return { w: w || null, r: r || null };
  }
  return normalise(fallback);
}

/**
 * Above these, a value is surprising but still possible, so it warns rather
 * than blocks. Weight is unit-agnostic on purpose: the app stores whatever unit
 * the athlete entered and never converts, so one bound has to cover both. It is
 * set at the loose (lbs) end so a legitimate heavy lbs load is never called
 * impossible — the cost of a missed warning is far lower than the cost of
 * refusing a real lift.
 */
export const SET_ENTRY_LIMITS = Object.freeze({
  maxReps: 100,
  maxWeight: 1500,
  maxSeconds: 24 * 60 * 60,
  maxMetres: 100000,
});

/**
 * @typedef {object} SetEntryMessage
 * @property {'weight'|'reps'|'value'} field
 * @property {'error'|'warning'} level
 * @property {string} text
 */

/**
 * Validate one set's entered values.
 *
 * `mode` defaults to reps, so every existing caller keeps its exact meaning.
 * Holds read the second input as seconds (`M:SS` or a plain count); carries
 * read it as metres.
 *
 * @param {{weight?: any, reps?: any, value?: any, sec?: any, dist?: any, mode?: string, type?: string, loadMode?: string}} entry
 * @returns {{ok: boolean, errors: SetEntryMessage[], warnings: SetEntryMessage[], firstErrorField: 'weight'|'reps'|'value'|null}}
 */
export function validateSetEntry(entry = {}) {
  /** @type {SetEntryMessage[]} */
  const errors = [];
  /** @type {SetEntryMessage[]} */
  const warnings = [];
  const mode = entry.mode === SET_MODE.TIME || entry.mode === SET_MODE.DISTANCE
    ? entry.mode : SET_MODE.REPS;

  const rawWeight = String(entry.weight ?? '').trim();
  const rawValue = String(
    entry.value ?? (mode === SET_MODE.TIME ? entry.sec : mode === SET_MODE.DISTANCE ? entry.dist : entry.reps) ?? ''
  ).trim();
  const valueField = mode === SET_MODE.REPS ? 'reps' : 'value';
  // Bodyweight and assisted rows derive their effective load from body mass and
  // band assistance, so a blank weight there is normal, not incomplete.
  const weightRequired = (entry.loadMode || 'weighted') === 'weighted';

  if (!rawWeight) {
    if (weightRequired) errors.push({ field: 'weight', level: 'error', text: 'Enter the weight.' });
  } else {
    const weight = Number(rawWeight);
    if (!Number.isFinite(weight)) {
      errors.push({ field: 'weight', level: 'error', text: 'Weight must be a number.' });
    } else if (weight < 0) {
      // The defect this whole module exists for.
      errors.push({ field: 'weight', level: 'error', text: 'Weight cannot be negative.' });
    } else if (weight > SET_ENTRY_LIMITS.maxWeight) {
      warnings.push({ field: 'weight', level: 'warning', text: `Over ${SET_ENTRY_LIMITS.maxWeight} — check the number.` });
    }
  }

  if (!rawValue) {
    const text = mode === SET_MODE.TIME ? 'Enter the time.'
      : mode === SET_MODE.DISTANCE ? 'Enter the distance.' : 'Enter the reps.';
    errors.push({ field: valueField, level: 'error', text });
  } else if (mode === SET_MODE.TIME) {
    const seconds = parseDuration(rawValue);
    if (seconds == null) {
      errors.push({ field: 'value', level: 'error', text: 'Time must be MM:SS or seconds.' });
    } else if (seconds > SET_ENTRY_LIMITS.maxSeconds) {
      warnings.push({ field: 'value', level: 'warning', text: 'Over 24 hours — check the time.' });
    }
  } else if (mode === SET_MODE.DISTANCE) {
    const metres = Number(rawValue);
    if (!Number.isFinite(metres)) {
      errors.push({ field: 'value', level: 'error', text: 'Distance must be a number.' });
    } else if (metres < 1) {
      // A completed carry of zero metres is a set that did not happen.
      errors.push({ field: 'value', level: 'error', text: 'At least 1 m.' });
    } else if (metres > SET_ENTRY_LIMITS.maxMetres) {
      warnings.push({ field: 'value', level: 'warning', text: `Over ${SET_ENTRY_LIMITS.maxMetres} m — check the number.` });
    }
  } else {
    const reps = Number(rawValue);
    if (!Number.isFinite(reps)) {
      errors.push({ field: 'reps', level: 'error', text: 'Reps must be a number.' });
    } else if (!Number.isInteger(reps)) {
      errors.push({ field: 'reps', level: 'error', text: 'Whole reps only.' });
    } else if (reps < 1) {
      // A completed set of zero reps is a set that did not happen. It also reads
      // as done in the cockpit while isValidWorkingSet drops it from analytics —
      // the screen and the numbers would disagree.
      errors.push({ field: 'reps', level: 'error', text: 'At least 1 rep.' });
    } else if (reps > SET_ENTRY_LIMITS.maxReps) {
      warnings.push({ field: 'reps', level: 'warning', text: `Over ${SET_ENTRY_LIMITS.maxReps} reps — check the number.` });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    firstErrorField: errors.length ? errors[0].field : null,
  };
}

/**
 * The one message to show on the row. Errors outrank warnings; the weight field
 * is read before the value field so the message order matches the row's layout.
 * @param {ReturnType<typeof validateSetEntry>} result
 * @returns {SetEntryMessage|null}
 */
export function primarySetEntryMessage(result) {
  if (!result) return null;
  const ordered = [...result.errors, ...result.warnings];
  if (!ordered.length) return null;
  const byField = (field) => ordered.find((m) => m.field === field);
  return byField('weight') || byField('reps') || byField('value') || ordered[0];
}

/**
 * Last time's numbers for this set, formatted to sit next to the fields and
 * stay visible while typing. Reads the stored shape, so a hold shows its time
 * and a carry shows its distance instead of a fabricated rep count.
 *
 * Returns null rather than a placeholder string when there is nothing to show:
 * a first-ever session must read as blank, not as "-- × --", which looks like
 * data that failed to load.
 *
 * @param {{w?: any, r?: any, sec?: any, dist?: any, mode?: string, loadMode?: string, bw?: any, calc?: any, assistKg?: any, sides?: any}|null|undefined} previousSet
 * @param {string} [unit] the athlete's own unit — this app never converts, it labels
 * @returns {{text: string, label: string}|null}
 */
export function previousSetLabel(previousSet, unit = 'kg') {
  if (!previousSet) return null;
  const sides = previousSet.sides && typeof previousSet.sides === 'object' ? previousSet.sides : null;
  if (sides && (sides.left || sides.right)) {
    const part = (side) => side && typeof side === 'object'
      ? previousSetLabel({ ...previousSet, ...side, sides: undefined }, unit)?.label?.replace(/^Last time: /, '') || ''
      : '';
    const text = `L ${part(sides.left) || '—'} · R ${part(sides.right) || '—'}`;
    return { text: `Last ${text}`, label: `Last time: ${text}` };
  }
  const mode = setModeOf(previousSet);
  const loadMode = previousSet.calc?.loadMode || previousSet.loadMode;
  const assistedLoad = loadMode === 'assisted';
  const bodyweightLoad = previousSet.bw === true || loadMode === 'bodyweight' || assistedLoad;
  const weight = Number(String(previousSet.w ?? '').trim());
  const hasWeight = !bodyweightLoad && Number.isFinite(weight) && weight > 0;
  const assist = Number(String(previousSet.assistKg ?? '').trim());
  const hasAssist = assistedLoad && Number.isFinite(assist) && assist > 0;

  let value = '';
  if (mode === SET_MODE.TIME) {
    const seconds = Number(previousSet.sec);
    if (Number.isFinite(seconds) && seconds > 0) value = formatDuration(seconds);
  } else if (mode === SET_MODE.DISTANCE) {
    const metres = Number(previousSet.dist);
    if (Number.isFinite(metres) && metres > 0) value = `${formatDistance(metres)}m`;
  } else {
    const reps = Number(String(previousSet.r ?? '').trim());
    if (Number.isFinite(reps) && reps > 0) value = trimNumber(reps);
  }
  if (!value && !hasWeight && !hasAssist) return null;

  const weightPart = hasAssist ? `Assist ${trimNumber(assist)}${unit}`
    : hasWeight ? `${trimNumber(weight)}${unit}${loadMode === 'banded' ? ' band' : ''}` : '';
  const base = weightPart && value ? `${weightPart} × ${value}`
    : weightPart ? weightPart : value;
  const text = weightPart || mode !== SET_MODE.REPS
    ? base : `${value} ${plural(value, 'rep')}`;
  return { text: `Last ${text}`, label: `Last time: ${text}` };
}

/**
 * One source for row labels: warm-ups and working sets are numbered
 * independently (W1/W2, S1/S2/S3) so a warm-up inserted above a working set
 * never shifts the working-set count. Drop/AMRAP rows keep their historic
 * single-letter marker (D/F) and are not numbered.
 * @param {any[]} sets
 * @returns {string[]}
 */
export function setRowNumberLabels(sets) {
  let warmups = 0;
  let working = 0;
  return (Array.isArray(sets) ? sets : []).map((set) => {
    const type = set?.type;
    if (type === 'W') return `W${++warmups}`;
    if (type === 'D') return 'D';
    if (type === 'F') return 'F';
    return `S${++working}`;
  });
}

/**
 * The row's set label: `S1` working, `W1` warm-up, `D` drop, `F` AMRAP.
 * When the full row list is supplied the working/warm-up number is
 * independent per category; without context, the absolute index keeps the
 * historical fallback bounded.
 * @param {string} type
 * @param {number} setIndex
 * @param {string[]|null} [labels]
 */
export function setRowNumberLabel(type, setIndex, labels = null) {
  if (Array.isArray(labels) && typeof labels[setIndex] === 'string' && labels[setIndex]) {
    return labels[setIndex];
  }
  if (type === 'D') return 'D';
  if (type === 'F') return 'F';
  const key = type === 'W' ? 'W' : 'S';
  return `${key}${Math.max(0, Number(setIndex) || 0) + 1}`;
}

/**
 * How this set compares with the same set index last session.
 *
 * ONE rule, used by the row template and by the in-place refresh after a tick —
 * otherwise the comparison would only appear on the next full re-render, which
 * is exactly the "did it save?" doubt the column exists to remove. A hold/carry
 * compares its seconds/metres first; a rep set keeps weight first (heavier at
 * the same reps is the stronger signal), then reps.
 *
 * @param {{ c?: any, w?: any, r?: any, sec?: any, dist?: any, mode?: string } | null | undefined} current
 * @param {{ c?: any, w?: any, r?: any, sec?: any, dist?: any, mode?: string } | null | undefined} prior
 * @returns {{ glyph: string, tone: 'up'|'down'|'same', label: string } | null}
 */
export function compareWithPrevious(current, prior) {
  if (!current || !prior || !current.c) return null;
  const mode = setModeOf(current);
  if (mode !== setModeOf(prior)) return null;
  const value = (set) => mode === SET_MODE.TIME ? Number(set.sec) || 0
    : mode === SET_MODE.DISTANCE ? Number(set.dist) || 0
    : parseInt(set.r, 10) || 0;
  const currentValue = value(current);
  const priorValue = value(prior);
  if (currentValue <= 0 || priorValue <= 0) return null;
  const currentWeight = Number.parseFloat(current.w);
  const priorWeight = Number.parseFloat(prior.w);
  const delta = mode === SET_MODE.REPS
    ? ((Number.isFinite(currentWeight) ? currentWeight : 0) - (Number.isFinite(priorWeight) ? priorWeight : 0)) || currentValue - priorValue
    : currentValue - priorValue
      || ((Number.isFinite(currentWeight) ? currentWeight : 0) - (Number.isFinite(priorWeight) ? priorWeight : 0));
  return delta > 0 ? { glyph: '↑', tone: 'up', label: 'better than last time' }
    : delta < 0 ? { glyph: '↓', tone: 'down', label: 'lower than last time' }
      : { glyph: '=', tone: 'same', label: 'matched last time' };
}

/**
 * The PREVIOUS column of a set row: the same prior set, compressed to one
 * glanceable token. `60×6`, `60×1:30`, `20×20m`, or `8` for an unloaded set.
 * Returns null when there is no honest prior set to show — the row then renders
 * an em dash rather than a blank that reads as "loading".
 * @param {{w?: any, r?: any, sec?: any, dist?: any, mode?: string, loadMode?: string, bw?: any, calc?: any, assistKg?: any, sides?: any}|null|undefined} previousSet
 * @param {string} [unit]
 * @returns {{ text: string, label: string } | null}
 */
export function previousSetCompact(previousSet, unit = 'kg') {
  if (!previousSet) return null;
  const sides = previousSet.sides && typeof previousSet.sides === 'object' ? previousSet.sides : null;
  if (sides && (sides.left || sides.right)) {
    const part = (side) => side && typeof side === 'object'
      ? previousSetCompact({ ...previousSet, ...side, sides: undefined }, unit)?.text || ''
      : '';
    const text = `L ${part(sides.left) || '—'} · R ${part(sides.right) || '—'}`;
    return { text, label: `Last time: ${text}` };
  }
  const mode = setModeOf(previousSet);
  const loadMode = previousSet.calc?.loadMode || previousSet.loadMode;
  const bodyweightLoad = previousSet.bw === true || loadMode === 'bodyweight' || loadMode === 'assisted';

  const weight = Number(String(previousSet.w ?? '').trim());
  const hasWeight = !bodyweightLoad && Number.isFinite(weight) && weight > 0;

  let value = '';
  if (mode === SET_MODE.TIME) {
    const seconds = Number(previousSet.sec);
    if (Number.isFinite(seconds) && seconds > 0) value = formatDuration(seconds);
  } else if (mode === SET_MODE.DISTANCE) {
    const metres = Number(previousSet.dist);
    if (Number.isFinite(metres) && metres > 0) value = `${formatDistance(metres)}m`;
  } else {
    const reps = Number(String(previousSet.r ?? '').trim());
    if (Number.isFinite(reps) && reps > 0) value = trimNumber(reps);
  }
  if (!value && !hasWeight) return null;

  const weightPart = hasWeight ? trimNumber(weight) : '';
  const text = weightPart && value ? `${weightPart}×${value}` : (weightPart || value);
  const full = previousSetLabel(previousSet, unit);
  return { text, label: full?.label || `Last time: ${text}` };
}

/** 100.0 → "100", 102.5 → "102.5". Stored weights are strings of both shapes. */
function trimNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}
