// @ts-check
// =============================================================================
// SESSION OUTLINE (js/workout/session-outline.js) — roadmap Phase 2A
//
// "Add a lightweight session outline so users can see what remains without
// scrolling through every expanded control."
//
// The cockpit already collapses completed and inactive exercises, but answering
// "how much is left?" still meant scrolling the whole accordion and counting.
// This models a compact, glanceable index of the session: one entry per
// exercise with its set progress, plus the totals that answer the question
// directly.
//
// Counting rules match the logger EXACTLY — a set counts as done when
// `isCompletedSet` says so, and warm-ups are excluded from the working-set
// count the same way the rest of the app excludes them. An outline that
// disagreed with the card beneath it would be worse than no outline.
//
// PURE. No DOM, no state mutation.
// =============================================================================

import { setProgressCounts, warmupProgressLabel } from './session-progress.js';

/**
 * @typedef {object} OutlineEntry
 * @property {string} name        the stored lift key (used to target its card)
 * @property {number} total       working sets prescribed/logged
 * @property {number} done        working sets completed
 * @property {number} remaining   working sets still to do
 * @property {number} warmupsDone completed warm-up sets
 * @property {number} warmupTotal warm-up sets logged
 * @property {'done'|'active'|'todo'} status
 * @property {boolean} started    at least one set completed
 */

/**
 * Build the outline for one session.
 *
 * @param {Record<string, any[]>} lifts   day lifts: name → sets array
 * @param {string[]} order                the order the cockpit renders them in
 * @param {{activeLift?: string|null}} [options]
 */
export function buildSessionOutline(lifts, order, options = {}) {
  const active = options.activeLift || null;
  const names = Array.isArray(order) && order.length
    ? order.filter((name) => Array.isArray(lifts?.[name]))
    : Object.keys(lifts || {}).filter((name) => Array.isArray(lifts[name]));

  /** @type {OutlineEntry[]} */
  const entries = names.map((name) => {
    const counts = setProgressCounts(lifts[name] || []);
    const done = counts.workingDone;
    const total = counts.workingTotal;
    const complete = total > 0 && done === total;
    return {
      name,
      total,
      done,
      remaining: counts.workingRemaining,
      warmupsDone: counts.warmupsDone,
      warmupTotal: counts.warmupTotal,
      started: done > 0 || counts.warmupsDone > 0,
      status: complete ? 'done' : (name === active ? 'active' : 'todo'),
    };
  });

  const exercisesDone = entries.filter((entry) => entry.status === 'done').length;
  const setsDone = entries.reduce((sum, entry) => sum + entry.done, 0);
  const setsTotal = entries.reduce((sum, entry) => sum + entry.total, 0);
  const warmupsDone = entries.reduce((sum, entry) => sum + (entry.warmupsDone || 0), 0);
  const warmupsTotal = entries.reduce((sum, entry) => sum + (entry.warmupTotal || 0), 0);

  return {
    entries,
    exercisesDone,
    exercisesTotal: entries.length,
    setsDone,
    setsTotal,
    setsRemaining: Math.max(0, setsTotal - setsDone),
    warmupsDone,
    warmupsTotal,
    // A session with no prescribed sets at all is not "100% complete" — that
    // would congratulate someone for an empty workout.
    complete: entries.length > 0 && exercisesDone === entries.length && setsTotal > 0,
    empty: entries.length === 0,
  };
}

/**
 * One short line answering "how much is left?". Deliberately states remaining
 * work rather than a percentage: "4 sets left" is actionable, "62%" is not.
 * @param {ReturnType<typeof buildSessionOutline>} outline
 */
export function outlineSummaryLine(outline) {
  if (!outline || outline.empty) return 'No exercises in this session yet.';
  const warmupsDone = Math.max(0, Number(outline.warmupsDone) || 0);
  const warm = warmupsDone > 0 ? warmupProgressLabel(warmupsDone) : '';
  if (outline.setsTotal === 0) {
    if (warmupsDone > 0) return `0 of 0 working sets · ${warm}.`;
    return `${outline.exercisesTotal} exercise${outline.exercisesTotal === 1 ? '' : 's'} · no sets prescribed yet.`;
  }
  if (outline.complete) {
    return `All ${outline.exercisesTotal} exercise${outline.exercisesTotal === 1 ? '' : 's'} complete.${warm ? ` ${warm}.` : ''}`;
  }
  if (outline.setsDone === 0) {
    return `${outline.setsTotal} set${outline.setsTotal === 1 ? '' : 's'} to go.${warm ? ` ${warm}.` : ''}`;
  }
  return `${outline.setsRemaining} set${outline.setsRemaining === 1 ? '' : 's'} left · ${outline.exercisesDone} of ${outline.exercisesTotal} exercises done${warm ? ` · ${warm}` : ''}`;
}

const EQUIPMENT_ABBREVIATIONS = /** @type {ReadonlyArray<readonly [RegExp, string]>} */ (Object.freeze([
  [/\bbarbell\b/gi, 'BB'],
  [/\bdumbbells?\b/gi, 'DB'],
  [/\bkettlebells?\b/gi, 'KB'],
  [/\be?z[\s-]?bar\b/gi, 'EZ Bar'],
  [/\bssb\b/gi, 'SSB'],
  [/\bbodyweight\b/gi, 'BW'],
  [/\bmedicine ball\b/gi, 'Med Ball'],
  [/\bexercise ball\b/gi, 'Ball'],
  [/\bstability ball\b/gi, 'Ball'],
  [/\bsuspension\b/gi, 'Susp'],
]));

/**
 * A short, recognisable rail label. Equipment is abbreviated rather than
 * stripped so Barbell Bench Press (BB Bench Press) and Dumbbell Bench Press
 * (DB Bench Press) cannot collapse into the same index entry. Repeated block
 * suffixes are preserved so duplicate exercise blocks remain distinct, while
 * the full stored name stays the accessible name and tooltip.
 * @param {string} name
 * @returns {string}
 */
export function shortExerciseName(name) {
  let cleaned = String(name || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  let blockSuffix = '';
  const block = cleaned.match(/^(.*?)\s*·\s*Block\s*(\d+)$/i);
  if (block) {
    cleaned = block[1].trim();
    blockSuffix = ` · B${block[2]}`;
  }
  for (const [pattern, replacement] of EQUIPMENT_ABBREVIATIONS) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  const words = cleaned.split(' ').filter(Boolean);
  const core = words.slice(0, 4).join(' ');
  return `${core}${blockSuffix}`.trim();
}
