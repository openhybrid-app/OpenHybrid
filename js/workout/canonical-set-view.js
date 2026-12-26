// @ts-check
// =============================================================================
// CANONICAL SET VIEW (js/workout/canonical-set-view.js)
//
// Maps a structured prescription/performance row to the primary contiguous
// piece used for PR/e1RM eligibility. Structured drop/rest-pause/myo/cluster
// parents count one working set-equivalent, but records and e1RM never sum
// separated segments: only the primary/best single piece is eligible. Legacy
// rows pass through unchanged. Pure, dependency-free.
// =============================================================================
const STRUCTURED = new Set(['drop', 'restPause', 'myoRep', 'cluster']);
const truthy = (value) => value === true || value === 'true' || value === 1 || value === '1' || value === 'on' || value === 'c';

export function isCanonicalSetRow(row) {
  return !!row && typeof row === 'object' && (
    typeof row.setId === 'string'
    || typeof row.blockId === 'string'
    || STRUCTURED.has(String(row.class || ''))
    || Array.isArray(row.targetSegments)
    || Array.isArray(row.segments)
  );
}

export function isCanonicalStructuredRow(row) {
  if (!row || typeof row !== 'object') return false;
  return STRUCTURED.has(String(row.class || '')) && (Array.isArray(row.segments) || Array.isArray(row.targetSegments));
}

function segmentValue(segment, shape) {
  if (shape === 'time') return Number(segment?.sec ?? segment?.durationSec) || 0;
  if (shape === 'distance') return Number(segment?.dist ?? segment?.distanceM) || 0;
  return Number(segment?.r ?? segment?.reps) || 0;
}

export function primarySegmentForSet(row) {
  if (!row || typeof row !== 'object') return null;
  const segments = Array.isArray(row.segments) ? row.segments : [];
  const completed = segments.filter((segment) => segment && typeof segment === 'object' && truthy(segment.c ?? segment.completed));
  if (!completed.length) return null;
  if (String(row.class || '') === 'cluster') {
    const shape = row.shape || row.mode || 'reps';
    let best = null;
    for (const segment of completed) {
      const value = segmentValue(segment, shape);
      if (!best || value > segmentValue(best, shape)
        || (value === segmentValue(best, shape) && (Number(segment.order) || 0) < (Number(best.order) || 0))) {
        best = segment;
      }
    }
    return best || null;
  }
  // Primary contiguous piece: earliest completed segment in order (activation
  // for myo-reps, first drop/rest-pause segment).
  return completed.slice().sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))[0] || null;
}

/**
 * The set object existing record/e1RM consumers should judge. For structured
 * rows this is a synthetic view of the primary piece; otherwise the row itself.
 */
export function canonicalRecordView(row) {
  if (!row || typeof row !== 'object') return row;
  if (!isCanonicalStructuredRow(row)) return row;
  const primary = primarySegmentForSet(row);
  if (!primary) {
    return { ...row, c: false, type: '', role: '', segments: undefined, targetSegments: undefined, calc: undefined, calcVersion: undefined, r: '', sec: '', dist: '', w: '' };
  }
  const shape = row.shape || row.mode || 'reps';
  const load = primary.w ?? primary.loadKg ?? row.w ?? row.loadKg;
  /** @type {any} */
  const view = {
    ...row,
    class: 'working',
    type: '',
    role: '',
    segments: undefined,
    targetSegments: undefined,
    calc: undefined,
    calcVersion: undefined,
    c: true,
    mode: shape,
    r: shape === 'reps' ? String(primary.r ?? primary.reps ?? '') : '',
    sec: shape === 'time' ? (primary.sec ?? primary.durationSec ?? '') : '',
    dist: shape === 'distance' ? (primary.dist ?? primary.distanceM ?? '') : '',
    w: load != null && load !== '' ? String(load) : '',
    __canonicalOriginal: row,
  };
  return view;
}

export { STRUCTURED as STRUCTURED_CLASSES };
