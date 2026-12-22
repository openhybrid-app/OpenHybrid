// @ts-check
// =============================================================================
// PLANNED-SESSION CLASSIFIER — one reading of "is this day a training day?"
//
// Kept dependency-free so both the completion policy and the week scheduler can
// use it. The scheduler used to carry its own `hasPlan` regex, which classified
// "No structured run" as a training day while the cockpit called it rest — a
// moved day could then target a rest date, and the week rail could demand a run
// that was explicitly not scheduled.
// =============================================================================

const RUN_WORDS = /\b(run|running|jog|jogging|interval|intervals|sprint|sprints|tempo)\b/;
const WALK_WORDS = /\b(walk|walking|hike|hiking)\b/;

function structuredActivity(blueprint) {
  const activity = blueprint?.activity;
  if (!activity || typeof activity !== 'object' || Array.isArray(activity)) return false;
  const modality = String(activity.modality || '').trim();
  if (!modality || modality === 'recovery' || modality === 'rest') return false;
  return ['run', 'cycle', 'cardio', 'hiit', 'conditioning', 'sport', 'motocross'].includes(modality);
}

function scheduledRun(blueprint) {
  if (structuredActivity(blueprint)) return true;
  const text = String(blueprint?.runs || '').trim().toLowerCase();
  if (!text) return false;
  // Explicit rest language is not a session (the cockpit has always read it so).
  if (text === 'rest' || text.includes('no running') || text.includes('no structured')
    || text.includes('no run')) return false;
  // A recovery label is rest unless it names actual running: "Recovery run" is a
  // run, "Recovery walk" is not. Walks never satisfy a planned run day, so a
  // walk-only label must not become a Run Day the athlete cannot complete.
  if (/^(rest|recovery)\b/.test(text) && !RUN_WORDS.test(text)) return false;
  if (WALK_WORDS.test(text) && !RUN_WORDS.test(text)) return false;
  return true;
}

/**
 * @param {any} blueprint a `program.days[day]` template
 * @returns {{ hasGym:boolean, hasRun:boolean, isRest:boolean, label:string }}
 */
export function classifyPlannedSession(blueprint) {
  const hasGym = Array.isArray(blueprint?.lifts) && blueprint.lifts.length > 0;
  const hasRun = scheduledRun(blueprint);
  return {
    hasGym,
    hasRun,
    isRest: !hasGym && !hasRun,
    label: hasGym && hasRun ? 'Hybrid Session'
      : hasGym ? 'Gym Session'
      : hasRun ? 'Run Day'
      : 'Rest Day',
  };
}

// A hybrid programme names the day's run in its title ("Push A + Easy Run").
// A strength-only record must not claim that run (docs/UI_REVIEW.md B4): if the
// blueprint prescribes a run and none was logged, drop the run-shaped segments
// of the title. The separator is the plan author's, not ours; a title with no
// separator is already strength-only and is left alone.
// Deliberately conservative: "row" and a bare "long" can be a lift/muscle
// (Barbell Row, Long Head), so only unambiguous run/cardio words are dropped.
const RUN_TITLE_SEGMENT = /\b(run|running|jog|jogging|cardio|conditioning|interval|intervals|tempo|hiit|race|station|stations|ski|erg|zone)\b|\blong\s+(?:run|effort)\b|\b\d+\s*k(?:m)?\b/i;

/**
 * @param {string|null|undefined} title
 * @param {any} blueprint program.days[day]
 * @param {boolean} runLogged whether a real (non-walk) run is stored for the day
 */
export function strengthSessionTitle(title, blueprint, runLogged) {
  const text = String(title || '').trim();
  if (!text) return '';
  const planned = classifyPlannedSession(blueprint);
  if (!planned.hasGym || !planned.hasRun || runLogged) return text;
  const parts = text.split(/\s*(?:\+|&|\/|—|–)\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return text;
  const kept = parts.filter((part) => !RUN_TITLE_SEGMENT.test(part));
  return kept.length ? kept.join(' + ') : '';
}
