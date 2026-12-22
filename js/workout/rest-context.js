// @ts-check
// =============================================================================
// REST NEXT-SET CONTEXT (js/workout/rest-context.js)
//
// Presentation only. The rest dock shows the row the cockpit already marks as
// next (`refreshNextSetState`); this module only formats the values that row
// already carries. It must never derive a load, rep target or prescription.
// =============================================================================

const clean = (value) => String(value ?? '').trim();

function basisSuffix(basis) {
  const value = clean(basis);
  if (value === 'each') return ' each';
  if (value === 'per-side') return ' per side';
  if (value === 'total') return ' total';
  return '';
}

/**
 * The row's load mode decides what its number means. Bodyweight and assisted
 * values are effective moving mass, not an external prescription; banded values
 * are the band's resistance. An unknown mode omits the number rather than
 * presenting an ambiguous load as a target.
 */
function loadLabel(input, weight, unit) {
  const loadMode = clean(input.loadMode);
  if (loadMode === 'bodyweight') return 'bodyweight';
  if (loadMode === 'assisted') {
    const assist = clean(input.assist);
    return assist ? `Assist ${assist} ${unit}` : 'assisted';
  }
  if (loadMode === 'banded') return weight ? `${weight} ${unit} band` : 'band';
  if (loadMode === 'weighted') {
    return weight ? `${weight} ${unit}${basisSuffix(input.loadBasis)}` : '';
  }
  return '';
}

/**
 * Format only values the next row already carries. Missing values are omitted
 * rather than guessed; a blank row therefore shows the exercise and set only.
 *
 * @param {{
 *   mode?: string,
 *   loadMode?: string,
 *   loadBasis?: string,
 *   weight?: string|number|null,
 *   assist?: string|number|null,
 *   reps?: string|number|null,
 *   time?: string|number|null,
 *   distance?: string|number|null,
 *   unit?: string,
 * }} input
 */
export function formatRestNextSetTarget(input = {}) {
  const mode = clean(input.mode) || 'reps';
  const unit = input.unit === 'lbs' ? 'lbs' : 'kg';
  const weight = clean(input.weight);
  const reps = clean(input.reps);
  const time = clean(input.time);
  const distance = clean(input.distance);
  const load = loadLabel(input, weight, unit);
  const value = mode === 'time'
    ? time
    : mode === 'distance'
      ? (distance ? `${distance} m` : '')
      : reps;
  if (!load && !value) return '';
  if (!load) return mode === 'reps' ? `${value} reps` : value;
  if (!value) return load;
  return mode === 'reps' ? `${load} × ${value}` : `${load} · ${value}`;
}

/**
 * The one line rendered under the rest clock. The set label comes from the
 * existing row (`S3`, `W2`), so warm-ups and working sets keep their own name.
 *
 * @param {{
 *   exercise?: string,
 *   setLabel?: string,
 *   mode?: string,
 *   loadMode?: string,
 *   loadBasis?: string,
 *   weight?: string|number|null,
 *   assist?: string|number|null,
 *   reps?: string|number|null,
 *   time?: string|number|null,
 *   distance?: string|number|null,
 *   unit?: string,
 * }} input
 */
export function formatRestNextSetContext(input = {}) {
  const exercise = clean(input.exercise);
  if (!exercise) return '';
  const label = clean(input.setLabel);
  const target = formatRestNextSetTarget(input);
  return [`Next: ${exercise}`, label, target].filter(Boolean).join(' · ');
}

export function finalRestNextSetContext() {
  return 'Final set — finish when ready';
}
