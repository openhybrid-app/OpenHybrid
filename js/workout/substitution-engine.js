// @ts-check
// =============================================================================
// SUBSTITUTION ENGINE (js/workout/substitution-engine.js)
//
// Ranked, explainable exercise replacements built on the canonical catalogue
// owner (`js/workout/substitutions.js`) and the canonical exercise history
// owner (`js/workout/exercise-history.js`).
//
// HONESTY CONTRACT
//   • No two different exercises are claimed to be equivalent.
//   • Loads and records NEVER transfer between identities or equipment
//     profiles. A replacement uses its own history or asks for a starting load.
//   • Ranking is deterministic and reads only local state/catalogue metadata.
//
// PREFERENCES (additive settings key `settings.substitutions`):
//   {
//     preferred: { [sourceName]: replacementName },
//     excluded:  { [sourceName]: string[] },
//     history:   { [sourceName]: { [replacementName]: count } }
//   }
// Equipment-profile preferred substitutions take precedence over global ones.
// =============================================================================
import { getAlternativeSuggestions } from './substitutions.js';
import { resolveExercise } from '../exercises/catalog.js';
import { readAvailableEquipment, setActivePreferredSubstitution } from '../equipment-profiles.js';
import { exercisePerformanceHistory } from './exercise-history.js';
import { isValidWorkingSet } from '../set-utils.js';

export const SUBSTITUTION_DIFFERENCES = Object.freeze({
  equipment: 'Different equipment — set up the movement fresh',
  pattern: 'Different movement pattern — not a like-for-like substitute',
  unilateral: 'Single-side vs bilateral loading differs',
  bodyweight: 'Bodyweight/resistance type differs',
  records: 'Loads and records are not transferred between exercises',
});

export const TRAINING_OBJECTIVES = Object.freeze(['strength', 'hypertrophy', 'endurance']);

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanName(value) {
  return String(value == null ? '' : value).trim().slice(0, 80);
}

/** Normalize the additive substitution preference object. */
export function normalizeSubstitutionPrefs(raw) {
  const source = isObject(raw) ? /** @type {any} */ (raw) : {};
  /** @type {Record<string, string>} */
  const preferred = {};
  if (isObject(source.preferred)) {
    let count = 0;
    for (const [rawFrom, rawTo] of Object.entries(source.preferred)) {
      if (count >= 200) break;
      const from = cleanName(rawFrom);
      const to = cleanName(rawTo);
      if (!from || !to || from.toLowerCase() === to.toLowerCase()) continue;
      preferred[from] = to;
      count += 1;
    }
  }
  /** @type {Record<string, string[]>} */
  const excluded = {};
  if (isObject(source.excluded)) {
    let count = 0;
    for (const [rawFrom, rawList] of Object.entries(source.excluded)) {
      if (count >= 200) break;
      const from = cleanName(rawFrom);
      if (!from || !Array.isArray(rawList)) continue;
      const list = [];
      for (const rawItem of rawList) {
        const item = cleanName(rawItem);
        if (!item || list.includes(item) || item.toLowerCase() === from.toLowerCase()) continue;
        if (list.length >= 60) break;
        list.push(item);
      }
      if (list.length) { excluded[from] = list; count += 1; }
    }
  }
  /** @type {Record<string, Record<string, number>>} */
  const history = {};
  if (isObject(source.history)) {
    let count = 0;
    for (const [rawFrom, rawMap] of Object.entries(source.history)) {
      if (count >= 200) break;
      const from = cleanName(rawFrom);
      if (!from || !isObject(rawMap)) continue;
      /** @type {Record<string, number>} */
      const entries = {};
      let entriesCount = 0;
      for (const [rawTo, rawCount] of Object.entries(rawMap)) {
        if (entriesCount >= 60) break;
        const to = cleanName(rawTo);
        const n = Math.min(999, Math.max(0, Math.floor(Number(rawCount) || 0)));
        if (!to || !n || to.toLowerCase() === from.toLowerCase()) continue;
        entries[to] = n;
        entriesCount += 1;
      }
      if (entriesCount) { history[from] = entries; count += 1; }
    }
  }
  return { preferred, excluded, history };
}

export function readSubstitutionPrefs(state) {
  return normalizeSubstitutionPrefs(state?.settings?.substitutions);
}

function ensurePrefs(state) {
  if (!state) return null;
  if (!state.settings || typeof state.settings !== 'object') state.settings = {};
  const prefs = normalizeSubstitutionPrefs(state.settings.substitutions);
  state.settings.substitutions = prefs;
  return prefs;
}

/** Save/clear a global preferred alternative for a source exercise. */
export function setPreferredSubstitution(state, sourceName, replacementName) {
  const prefs = ensurePrefs(state);
  if (!prefs) return null;
  const from = cleanName(sourceName);
  const to = cleanName(replacementName);
  if (!from) return null;
  if (!to || to.toLowerCase() === from.toLowerCase()) {
    delete prefs.preferred[from];
    return null;
  }
  prefs.preferred[from] = to;
  return to;
}

/** Exclude one replacement from suggestions for a source exercise. */
export function excludeSubstitution(state, sourceName, replacementName) {
  const prefs = ensurePrefs(state);
  if (!prefs) return false;
  const from = cleanName(sourceName);
  const to = cleanName(replacementName);
  if (!from || !to) return false;
  const list = prefs.excluded[from] || [];
  if (!list.some((name) => name.toLowerCase() === to.toLowerCase())) list.push(to);
  prefs.excluded[from] = list.slice(0, 60);
  return true;
}

export function clearExcludedSubstitutions(state, sourceName) {
  const prefs = ensurePrefs(state);
  if (!prefs) return false;
  delete prefs.excluded[cleanName(sourceName)];
  return true;
}

/** Record that the athlete accepted a substitution (used as a gentle prior). */
export function recordAcceptedSubstitution(state, sourceName, replacementName) {
  const prefs = ensurePrefs(state);
  if (!prefs) return false;
  const from = cleanName(sourceName);
  const to = cleanName(replacementName);
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) return false;
  const map = prefs.history[from] || {};
  map[to] = Math.min(999, (Number(map[to]) || 0) + 1);
  prefs.history[from] = map;
  return true;
}

/** Saved preference lookup: active equipment profile first, then global. Read-only. */
export function preferredSubstitutionFor(state, sourceName) {
  const key = cleanName(sourceName);
  const settings = state?.settings || {};
  const profiles = Array.isArray(settings.equipmentProfiles) ? settings.equipmentProfiles : [];
  const active = profiles.find((profile) => profile?.id === settings.activeEquipmentProfileId) || profiles[0] || null;
  const profileMap = active?.preferredSubstitutions && typeof active.preferredSubstitutions === 'object'
    ? active.preferredSubstitutions : {};
  const profileExact = profileMap[key]
    || profileMap[Object.keys(profileMap).find((name) => name.toLowerCase() === key.toLowerCase())]
    || '';
  if (profileExact) return { name: profileExact, source: 'environment' };
  const prefs = readSubstitutionPrefs(state);
  const exact = prefs.preferred[key] || prefs.preferred[Object.keys(prefs.preferred).find((k) => k.toLowerCase() === key.toLowerCase())] || '';
  return exact ? { name: exact, source: 'saved' } : null;
}

/**
 * Persist a preferred alternative in the athlete's chosen scope.
 * @param {any} state
 * @param {string} sourceName
 * @param {string} replacementName
 * @param {'environment'|'saved'} [scope]
 */
export function savePreferredSubstitution(state, sourceName, replacementName, scope = 'saved') {
  if (!state || !cleanName(sourceName) || !cleanName(replacementName)) return false;
  if (scope === 'environment') {
    setActivePreferredSubstitution(state, sourceName, replacementName);
    return true;
  }
  setPreferredSubstitution(state, sourceName, replacementName);
  return true;
}

function objectiveFromState(state, explicit) {
  if (TRAINING_OBJECTIVES.includes(explicit)) return explicit;
  const goal = String(state?.settings?.fitnessGoal || '').trim().toLowerCase();
  if (goal === 'endurance') return 'endurance';
  if (goal === 'hypertrophy') return 'hypertrophy';
  return 'strength';
}

function programLiftUsage(program) {
  /** @type {Record<string, number>} */
  const usage = {};
  if (!program?.days || typeof program.days !== 'object') return usage;
  for (const day of Object.values(program.days)) {
    const lifts = Array.isArray(/** @type {any} */ (day)?.lifts) ? /** @type {any} */ (day).lifts : [];
    for (const raw of lifts) {
      const name = typeof raw === 'string' ? raw.trim() : (raw && typeof raw === 'object' && typeof raw.name === 'string' ? raw.name.trim() : '');
      if (!name) continue;
      usage[name] = (usage[name] || 0) + 1;
    }
  }
  return usage;
}

function familiarityCount(state, name, exclude) {
  try {
    const rows = exercisePerformanceHistory(state, name, {
      scope: 'all',
      ...(exclude?.weekKey ? { exclude } : {}),
      beforeDate: exclude?.beforeDate,
    });
    return rows.length;
  } catch { return 0; }
}

function ownHistoryFor(state, name, exclude) {
  try {
    const rows = exercisePerformanceHistory(state, name, {
      scope: 'all',
      ...(exclude?.weekKey ? { exclude } : {}),
      beforeDate: exclude?.beforeDate,
    });
    const latest = rows[0] || null;
    if (!latest) return { hasHistory: false, latest: null };
    return {
      hasHistory: true,
      latest: {
        date: latest.date,
        exerciseName: latest.exerciseName,
        workingSets: Array.isArray(latest.workingSets) ? latest.workingSets.length : 0,
        weight: latest.weight,
        reps: latest.reps,
        e1rm: latest.e1rm,
        setupId: latest.setupId || null,
      },
    };
  } catch { return { hasHistory: false, latest: null }; }
}

function loadGuidanceFor(state, candidateName, history, availableEquipment) {
  const item = resolveExercise(candidateName);
  const bodyweightOnly = !!item && (item.equipment || []).every((key) => key === 'bodyweight') && !item.bodyweight;
  if (history.hasHistory && history.latest) {
    return {
      ownHistory: true,
      needsStartingWeight: false,
      latest: history.latest,
      message: `Uses ${item?.name || candidateName}'s own history (${history.latest.weight || 'bodyweight'} × ${history.latest.reps} on ${history.latest.date}). No load is copied from the original exercise.`,
    };
  }
  if (bodyweightOnly && item?.bodyweight) {
    return {
      ownHistory: false,
      needsStartingWeight: false,
      latest: null,
      message: 'Bodyweight movement — no external starting weight is needed.',
    };
  }
  const available = availableEquipment || {};
  const kit = item?.equipment || [];
  const missing = kit.filter((key) => !['bodyweight', 'other', 'bench', 'mat'].includes(key) && available[key] !== true);
  return {
    ownHistory: false,
    needsStartingWeight: true,
    latest: null,
    message: `No reliable history for ${item?.name || candidateName}. Enter a conservative starting weight — the original exercise's load is not transferred.`
      + (missing.length ? ` Check availability: ${missing.join(', ')}.` : ''),
  };
}

function objectiveScore(item, objective) {
  let score = 0;
  const reasons = [];
  if (objective === 'strength') {
    if (item.compound) { score += 10; reasons.push('Compound movement suits a strength focus'); }
  } else if (objective === 'hypertrophy') {
    if (item.compound) score += 6;
    const primaryCount = Object.values(item.muscles || {}).filter((credit) => Number(credit) >= 1).length;
    if (primaryCount === 1) { score += 5; reasons.push('Directly targets the same primary muscle'); }
    else score += 3;
  } else if (objective === 'endurance') {
    if (item.bodyweight) { score += 10; reasons.push('Bodyweight option suits higher-repetition endurance work'); }
    else if (!item.compound) score += 3;
    if (item.unilateral) score += 2;
  }
  return { score, reasons };
}

/**
 * Ranked, explainable replacements for one exercise.
 *
 * @param {{ state?: any, sourceName: string, available?: Record<string, boolean>|null,
 *   objective?: string|null, favourites?: string[], program?: any, todayLifts?: string[],
 *   exclude?: { weekKey?: string, day?: string, beforeDate?: string }|null,
 *   exclusions?: string[], restrictions?: string[], limit?: number,
 *   includeExcluded?: boolean }} options
 */
export function buildSubstitutionRecommendations(options) {
  const { state = null, sourceName, available: explicitAvailable = null } = options || /** @type {any} */ ({});
  const source = resolveExercise(sourceName);
  if (!source) return [];
  const prefs = readSubstitutionPrefs(state);
  const available = explicitAvailable || (state ? readAvailableEquipment(state) : {});
  const objective = objectiveFromState(state, options.objective);
  const favourites = new Set(Array.isArray(options.favourites)
    ? options.favourites
    : Object.keys(state?.settings?.favouriteExercises || {}));
  const usage = programLiftUsage(options.program);
  const todayLifts = Array.isArray(options.todayLifts) ? options.todayLifts : [];
  const excludedNames = new Set(
    [...(options.exclusions || []), ...(options.restrictions || []), ...(prefs.excluded[sourceName] || []),
      ...(prefs.excluded[source.name] || [])]
      .map((name) => cleanName(name).toLowerCase()).filter(Boolean));
  const preferred = preferredSubstitutionFor(state, sourceName)
    || preferredSubstitutionFor(state, source.name);

  const familiarity = {};
  for (const base of getAlternativeSuggestions(sourceName, {
    available, favourites, limit: 40, maxTier: 'close',
  }).concat(getAlternativeSuggestions(sourceName, { available, favourites, limit: 40 }))) {
    if (!(base.name in familiarity)) familiarity[base.name] = familiarityCount(state, base.name, options.exclude);
  }

  const raw = getAlternativeSuggestions(sourceName, {
    available,
    favourites: /** @type {any} */ (favourites),
    familiarity: /** @type {any} */ (familiarity),
    limit: 60,
  });

  const rows = [];
  for (const base of raw) {
    if (excludedNames.has(base.name.toLowerCase())) continue;
    // Skip duplicate suggestions from the two source calls.
    if (rows.some((row) => row.name === base.name)) continue;
    const item = resolveExercise(base.name) || {};
    const itemHistory = ownHistoryFor(state, base.name, options.exclude);
    const loadGuidance = loadGuidanceFor(state, base.name, itemHistory, available);
    const isPreferred = !!preferred && preferred.name.toLowerCase() === base.name.toLowerCase();
    const acceptedCount = Number(
      prefs.history[sourceName]?.[base.name]
      ?? prefs.history[source.name]?.[base.name]
      ?? 0,
    );
    const objectiveResult = objectiveScore({ ...item, ...base }, objective);
    const inProgramme = (usage[base.name] || 0) > 0;
    const alreadyToday = todayLifts.some((name) => cleanName(name).toLowerCase() === base.name.toLowerCase());

    let score = Number(base.score) || 0;
    const reasons = [...(base.reasons || [])];
    const differences = [];
    const flags = [];

    if (isPreferred) {
      score += 100;
      reasons.unshift(preferred.source === 'environment'
        ? 'Saved preferred alternative for this gym'
        : 'Your saved preferred alternative');
      flags.push('preferred');
    }
    if (acceptedCount > 0) {
      score += Math.min(24, Math.log2(acceptedCount + 1) * 10);
      reasons.push(`Accepted before as a substitute (${acceptedCount}×)`);
      flags.push('used-before');
    }
    if (favourites.has(base.name) || favourites.has(base.id)) {
      score += 8;
      reasons.push('Saved favourite');
      flags.push('favourite');
    }
    score += objectiveResult.score;
    for (const reason of objectiveResult.reasons) reasons.push(reason);
    if (inProgramme) {
      score += 4;
      reasons.push('Already used in your programme');
    }
    if (alreadyToday) {
      score -= 12;
      flags.push('already-in-workout');
      differences.push('Already in today\'s workout — check the duplication');
    }
    if ((base.tier || 'broader') !== 'close') {
      differences.push(SUBSTITUTION_DIFFERENCES.pattern);
    }
    if (base.unilateral !== source.unilateral) differences.push(SUBSTITUTION_DIFFERENCES.unilateral);
    if ((base.equipment || []).join('|') !== (source.equipment || []).join('|')) {
      differences.push(SUBSTITUTION_DIFFERENCES.equipment);
    }
    if (!!base.bodyweight !== !!source.bodyweight) differences.push(SUBSTITUTION_DIFFERENCES.bodyweight);
    if (!differences.length) differences.push(SUBSTITUTION_DIFFERENCES.records);
    if (loadGuidance.needsStartingWeight) {
      reasons.push('Needs its own starting weight');
    } else if (loadGuidance.ownHistory) {
      reasons.push('Has its own usable history');
    }

    rows.push({
      name: base.name,
      id: base.id,
      tier: base.tier === 'close' ? 'close' : 'broader',
      score: Math.round(score * 100) / 100,
      reasons: reasons.slice(0, 5),
      differences,
      equivalent: false,
      recordsTransfer: false,
      pattern: base.pattern || null,
      equipment: base.equipment || [],
      equipmentLabels: base.equipmentLabels || [],
      bodyweight: !!base.bodyweight,
      unilateral: !!base.unilateral,
      compound: !!base.compound,
      objective,
      preferred: isPreferred,
      acceptedCount,
      inProgramme,
      alreadyToday,
      flags,
      loadGuidance,
    });
  }

  rows.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const limit = Math.max(1, Math.min(20, Math.floor(Number(options.limit) || 8)));
  const selected = rows.slice(0, limit);
  // Always keep a saved preferred alternative visible if it exists.
  if (preferred && !selected.some((row) => row.name.toLowerCase() === preferred.name.toLowerCase())) {
    const missing = rows.find((row) => row.name.toLowerCase() === preferred.name.toLowerCase());
    if (missing) selected.unshift(missing);
  }
  return selected;
}

/**
 * Whether an exercise needs its weight re-entered after a substitution.
 * Never returns a transferred original load.
 */
export function replacementWeightGuidance(state, sourceName, replacementName, options = {}) {
  const recs = buildSubstitutionRecommendations({ state, sourceName, ...options });
  const match = recs.find((row) => row.name.toLowerCase() === cleanName(replacementName).toLowerCase());
  if (match) return match.loadGuidance;
  const history = ownHistoryFor(state, replacementName, options.exclude);
  return loadGuidanceFor(state, replacementName, history, state ? readAvailableEquipment(state) : {});
}

/** Convenience: usable values from a candidate's own latest history. */
export function replacementLatestValues(state, replacementName, options = {}) {
  const history = ownHistoryFor(state, replacementName, options.exclude);
  if (!history.hasHistory || !history.latest) return null;
  return history.latest;
}

export { isValidWorkingSet };
