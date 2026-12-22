// @ts-check
// =============================================================================
// SHARE CAPTION (js/share/share-caption.js)
//
// The caption is the only text that leaves the app beside the image, so it is
// pure and shared by the legacy card and the Share Studio. It states the same
// numbers the recap shows, in the athlete's display units.
// =============================================================================

/**
 * @param {{
 *   title?: string,
 *   stats?: Array<{ label: string, value: string }>,
 *   prNames?: string[],
 *   brand?: boolean,
 * } | null} summary
 */
export function workoutShareCaption(summary) {
  if (!summary) return '';
  const parts = (summary.stats || []).slice(0, 3)
    .map((stat) => `${stat.value} ${String(stat.label || '').toLowerCase()}`);
  const prNames = Array.isArray(summary.prNames) ? summary.prNames : [];
  const prs = prNames.length
    ? `${prNames.length} PR${prNames.length === 1 ? '' : 's'} (${prNames.slice(0, 2).join(', ')}).`
    : '';
  const headline = summary.title || 'Workout';
  const facts = parts.length ? `${headline} — ${parts.join(' · ')}.` : headline;
  return [facts, prs, summary.brand !== false ? '#openHybrid' : ''].filter(Boolean).join(' ');
}
