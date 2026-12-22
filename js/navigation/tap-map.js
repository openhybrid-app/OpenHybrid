// @ts-check
// =============================================================================
// TAP MAP — PURE CLASSIFIER (js/navigation/tap-map.js)
//
// The browser crawl (scripts/tap-map-browser-check.mjs) records facts; this file
// decides what they mean. Nothing here touches the DOM, so every verdict rule is
// unit-tested instead of being asserted by a script nobody can read.
//
// A control is judged against the registry (`destinations.js`), never against a
// hand-written expectation. That is what makes "where should this go?" a fact
// rather than an opinion.
// =============================================================================
import { ACTION_INTENTS, TAB_LANDING, resolveAction } from './destinations.js';

/**
 * @typedef {'D1'|'D3'|'D4'|'D5'|'D8'} DefectCode
 * @typedef {Object} Control
 * @property {string} action
 * @property {string} name      accessible name as measured
 * @property {string} role
 * @property {number} width
 * @property {number} height
 * @property {boolean} [enabled]
 * @property {{destination:string}|null} [resolution]
 * @property {string} [intent]
 * @typedef {Object} TapResult
 * @property {string} destination  origin destination id
 * @property {string} action
 * @property {string} name
 * @property {string} intent
 * @property {string|null} expected
 * @property {string} landed
 * @property {string} outcome
 * @property {DefectCode|null} code
 * @property {string} [note]
 */

/** Human wording for each defect code (roadmap §24.3). */
export const DEFECT_LABELS = Object.freeze({
  D1: 'Dead tap — nothing happened',
  D3: 'Wrong destination — a different screen opened',
  D4: 'Dead end — closing did not return to the same screen',
  D5: 'Duplicate — two controls share one destination',
  D8: 'Unknown affordance — no accessible name',
});

const PROBE_INTENTS = new Set(['navigate', 'sheet', 'dismiss']);

/**
 * @param {string} action
 * @returns {'navigate'|'sheet'|'dismiss'|'destructive'|'external'|'mutate'|'unknown'}
 */
export function categoryOf(action) {
  const value = ACTION_INTENTS[action];
  if (!value) return 'unknown';
  return /** @type {any} */ (value.split(':')[0]);
}

/** A control the crawler may tap: it leaves the screen, opens a sheet or closes one. */
export function isProbeable(action) {
  return PROBE_INTENTS.has(categoryOf(action));
}

/**
 * The destination a control should reach, or null when it only closes something.
 * @param {string} action
 * @param {{target?:string|null, nav?:string|null, context?:string|null, page?:string|null}} [attributes]
 */
export function expectedDestination(action, attributes = {}) {
  const resolved = resolveAction(action, attributes);
  if (!resolved) return null;
  // A tab opens its landing face (Train → landing, Progress → hub).
  return TAB_LANDING[resolved.destination] || resolved.destination;
}

/**
 * Judge one tap.
 *
 * @param {{action:string, name:string, expected:string|null, intent:string,
 *          landed:string, before:string, openedSheet?:string|null,
 *          aliasOf?:{destination:string, tab?:string}|null}} input
 * @returns {TapResult}
 */
export function judgeTap(input) {
  const { action, name, expected, intent, landed, before, openedSheet = null, aliasOf = null } = input;
  /** @type {TapResult} */
  const result = { destination: before, action, name, intent, expected, landed, outcome: 'ok', code: null };

  if (!name || !name.trim()) {
    result.code = 'D8';
    result.note = 'control has no accessible name';
    return result;
  }

  if (intent === 'navigate') {
    // An alias is a redirect by design; the review decides whether the entry
    // that used it is labelled honestly. It is not a "wrong destination" bug in
    // itself.
    const target = aliasOf ? aliasOf.destination : expected;
    if (landed === target) {
      result.outcome = 'navigated';
      return result;
    }
    if (landed === before) {
      result.outcome = 'no-op';
      result.code = 'D1';
      result.note = 'screen did not change';
      return result;
    }
    result.outcome = 'redirected';
    result.code = 'D3';
    result.note = `expected ${target}, landed ${landed}`;
    return result;
  }

  if (intent === 'sheet') {
    if (openedSheet && openedSheet === expected) {
      result.outcome = 'sheet';
      return result;
    }
    if (openedSheet) {
      result.outcome = 'sheet';
      result.code = 'D3';
      result.note = `expected sheet ${expected}, opened ${openedSheet}`;
      return result;
    }
    result.outcome = 'no-op';
    result.code = 'D1';
    result.note = 'no sheet opened';
    return result;
  }

  if (intent === 'dismiss') {
    if (landed !== before) {
      result.outcome = 'dismissed';
      return result;
    }
    result.outcome = 'dismissed';
    result.note = 'nothing was open to close';
    return result;
  }

  result.outcome = 'declared-not-probed';
  result.note = `${intent} controls are inventoried, not probed`;
  return result;
}

/**
 * A sheet must hand back the screen it covered. Closing is where a history
 * marker bug has already blanked the app, so the return is asserted, not
 * assumed.
 * @param {{before:string, after:string}} input
 */
export function judgeReturn({ before, after }) {
  return after === before
    ? { code: /** @type {DefectCode|null} */ (null), note: 'returned to the same screen' }
    : { code: /** @type {DefectCode} */ ('D4'), note: `expected ${before}, returned to ${after}` };
}

/**
 * Two controls that land on the same place on one screen compete for the same
 * intent. Pinned primary actions (a tab, a close button) are excluded by the
 * caller.
 * @param {Control[]} controls
 * @returns {{action:string, name:string, destination:string}[]}
 */
export function duplicateControls(controls) {
  const byTarget = new Map();
  for (const control of controls) {
    const destination = control.resolution && control.resolution.destination;
    if (!destination) continue;
    const key = destination;
    if (!byTarget.has(key)) byTarget.set(key, []);
    byTarget.get(key).push({ action: control.action, name: control.name, destination });
  }
  const duplicates = [];
  for (const [destination, entries] of byTarget) {
    if (entries.length < 2) continue;
    for (const entry of entries.slice(1)) duplicates.push({ ...entry, destination });
  }
  return duplicates;
}

/**
 * Count results by code, ranked most frequent first, with the worst code first
 * on a tie (D1 before D3 before D4 before D5 before D8).
 * @param {TapResult[]} results
 */
export function summarise(results) {
  /** @type {Record<string, number>} */
  const counts = { ok: 0, probed: 0, declared: 0, disabled: 0, unclickable: 0, originFailures: 0 };
  for (const result of results) {
    if (result.outcome === 'declared-not-probed') counts.declared += 1;
    else if (result.outcome === 'disabled') counts.disabled += 1;
    else if (result.outcome === 'unclickable') counts.unclickable += 1;
    else if (result.outcome === 'origin-unreachable' || result.outcome === 'origin-lost') counts.originFailures += 1;
    else {
      counts.probed += 1;
      if (result.code) counts[result.code] = (counts[result.code] || 0) + 1;
      else counts.ok += 1;
    }
  }
  return counts;
}
