// @ts-check
// =============================================================================
// FINISH REVIEW — the unfinished-workout preview shown before Finish.
//
// Reuses the ONE canonical session recap / activity detail model and renderer
// (buildSessionRecap + renderSessionRecapHTML) that History and the saved
// receipt already use. It never writes completion, records, progression or
// events: overrides (the not-yet-saved duration/effort/notes fields) are applied
// to a shallow copy for display only, and the only write is the existing
// transactional Finish path.
// =============================================================================
import { buildSessionRecap, renderSessionRecapHTML } from '../session-recap.js';
import { insightsForSession } from '../analytics/insights/build-insights.js';
import { dateKey } from '../dates.js';

/**
 * Return a shallow display-only state copy with provisional finish fields and
 * today's date for an undated draft. Never mutates the live state.
 * @param {any} state
 * @param {string} weekKey
 * @param {string} day
 * @param {{ duration?: string, gymRpe?: string, notes?: string }} [overrides]
 */
export function buildFinishPreviewState(state, weekKey, day, overrides = {}) {
  if (!state?.weeks?.[weekKey]) return state;
  const week = state.weeks[weekKey];
  /** @type {any} */
  const previewWeek = { ...week };
  if (overrides.notes !== undefined) {
    previewWeek.notes = { ...(week.notes || {}), [day]: String(overrides.notes ?? '') };
  }
  if (overrides.duration !== undefined && String(overrides.duration ?? '').trim() !== '') {
    previewWeek.gymStats = {
      ...(week.gymStats || {}),
      [day]: { ...(week.gymStats?.[day] || {}), time: String(overrides.duration) },
    };
  }
  if (overrides.gymRpe !== undefined && String(overrides.gymRpe ?? '').trim() !== '') {
    previewWeek.gymRpe = { ...(week.gymRpe || {}), [day]: String(overrides.gymRpe) };
  }
  if (!previewWeek.dates?.[day]) {
    previewWeek.dates = { ...(previewWeek.dates || {}), [day]: dateKey() };
  }
  return { ...state, weeks: { ...state.weeks, [weekKey]: previewWeek } };
}

/**
 * Build the History-equivalent detailed preview for one draft workout.
 * Returns the same Summary | Breakdown presentation with provisional notice.
 * @param {any} state
 * @param {{ weekKey: string, day: string, title?: string, tab?: 'summary'|'breakdown', overrides?: { duration?: string, gymRpe?: string, notes?: string } }} options
 */
export function buildFinishReviewHTML(state, { weekKey, day, title = 'Workout', tab = 'summary', overrides = {} } = /** @type {any} */ ({})) {
  const previewState = buildFinishPreviewState(state, weekKey, day, overrides);
  const recap = buildSessionRecap(previewState, weekKey, day, null, 'all');
  if (recap.empty) {
    return {
      recap,
      html: '<div class="finish-review__notice" role="note">Nothing logged yet. Complete a working set before finishing.</div>',
    };
  }
  let insights = [];
  try { insights = insightsForSession(previewState, recap.types); } catch (_) { insights = []; }
  const detail = renderSessionRecapHTML(recap, insights, state?.thresholdPaceSeconds || null, tab, {
    share: false,
    title,
    subtitle: 'Workout preview · not saved yet',
    mapCollapsed: true,
  });
  return {
    recap,
    html: `<div class="finish-review__notice" role="note">Preview only — sets, records and progression are saved when you finish.</div>
      <div class="finish-review__detail" data-finish-tab="${tab === 'breakdown' ? 'breakdown' : 'summary'}">${detail}</div>`,
  };
}
