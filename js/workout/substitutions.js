// @ts-check
// Exercise substitutions derive from the canonical catalogue. This keeps
// identity, movement and equipment rules aligned with search and analytics.
import {
  EXERCISES, equipmentLabel, movementLabel, resolveExercise,
} from '../exercises/catalog.js';
import { bundledProgramCount } from '../exercises/program-frequency.js';

const PATTERN_BY_MOVEMENT = Object.freeze({
  squat: 'squat', lunge: 'squat', hinge: 'hinge',
  horizontal_push: 'hpush', vertical_push: 'vpush',
  horizontal_pull: 'hpull', vertical_pull: 'vpull',
  elbow_flexion: 'biceps', elbow_extension: 'triceps',
  core: 'core', carry: 'core', isometric: 'core', grip: 'grip',
});

const PATTERN_REASON = Object.freeze({
  squat: 'Similar squat or single-leg pattern',
  hinge: 'Similar hip-hinge pattern',
  hip_extension: 'Similar glute-dominant hip extension',
  hpush: 'Similar horizontal pressing movement',
  vpush: 'Similar vertical pressing movement',
  hpull: 'Similar horizontal pulling movement',
  vpull: 'Similar vertical pulling movement',
  biceps: 'Similar elbow-flexion movement',
  triceps: 'Similar elbow-extension movement',
  lateral: 'Similar lateral shoulder movement',
  core: 'Similar trunk or core pattern',
  grip: 'Similar grip and forearm demand',
});

const PATTERN_SHORT = Object.freeze({
  squat: 'squat', hinge: 'hip hinge', hip_extension: 'hip extension',
  hpush: 'horizontal press', vpush: 'vertical press', hpull: 'horizontal pull',
  vpull: 'vertical pull', biceps: 'curl', triceps: 'triceps extension',
  lateral: 'lateral raise', core: 'core', grip: 'grip',
});

const OLYMPIC_TERMS = /\b(clean|snatch|jerk|high pull|thruster|muscle-up|burpee|swing)\b/i;

const NOISE_NAME = /—|\bPov\b|V\.\s*\d|Stability Ball|Bosu|Suspender|Resistance Band Walk/i;

const MUSCLE_NAMES = Object.freeze({
  chest: 'chest', upper_chest: 'upper chest', lats: 'lats', upper_back: 'upper back',
  traps: 'traps', erectors: 'erectors', quads: 'quads', hamstrings: 'hamstrings',
  glutes: 'glutes', adductors: 'adductors', calves: 'calves',
  front_delts: 'front delts', side_delts: 'side delts', rear_delts: 'rear delts',
  biceps: 'biceps', triceps: 'triceps', brachialis: 'brachialis',
  forearms: 'forearms', core: 'core',
});

function patternFor(item) {
  if (!item) return null;
  // Hip thrusts/bridges are technically hinges, but a deadlift is not a
  // substitute an athlete expects under "same movement". Split the glute-
  // dominant, low-erector hinge out before the broad movement map.
  const gluteDominantHinge = item.movement === 'hinge'
    && (item.muscles?.glutes || 0) >= 1
    && (item.muscles?.erectors || 0) === 0
    && (item.muscles?.hamstrings || 0) <= 0.25;
  const hingeOrLungeName = /deadlift|clean|snatch|swing|high pull|lunge/i.test(item.name || '');
  if (!hingeOrLungeName && (gluteDominantHinge || /hip thrust|glute bridge/i.test(item.name || ''))) {
    return 'hip_extension';
  }
  if (item.movement === 'shoulder_isolation') {
    if (item.muscles?.rear_delts) return 'hpull';
    if (item.muscles?.side_delts) return 'lateral';
    return 'vpush';
  }
  return PATTERN_BY_MOVEMENT[item.movement] || null;
}

/** Classify a known exercise or explicit historical alias. */
export function classifyMovement(name) {
  return patternFor(resolveExercise(name));
}

const SETTING_EQUIPMENT = new Set([
  'barbell', 'rack', 'bench', 'dumbbells', 'cables', 'pullupBar', 'bands',
  'kettlebells', 'ezBar', 'machine', 'smith', 'suspension', 'abWheel',
  'sled', 'sandbag', 'erg', 'plates', 'treadmill',
]);

function hasEquipment(required, available) {
  const tracked = (required || []).filter((key) => SETTING_EQUIPMENT.has(key));
  if (!tracked.length) return true;
  if (!available || Object.keys(available).length === 0) return true;
  return tracked.every((key) => available[key] === true
    || (key === 'plates' && available.barbell === true));
}

/**
 * Ranked substitutes from the same practical movement family. Canonical IDs
 * prevent the current exercise returning under a different alias.
 */
export function getSubstitutions(name, available = {}, limit = 6) {
  const source = resolveExercise(name);
  const pattern = patternFor(source);
  if (!source || !pattern) return [];
  return EXERCISES
    .filter((candidate) => candidate.id !== source.id)
    .filter((candidate) => candidate.category !== 'conditioning')
    .filter((candidate) => patternFor(candidate) === pattern)
    .filter((candidate) => hasEquipment(candidate.equipment, available))
    .slice(0, limit)
    .map((candidate) => ({
      name: candidate.name,
      pattern,
      equip: candidate.equipment.filter((key) => key !== 'bodyweight'),
      bodyweight: candidate.bodyweight,
    }));
}

/** @param {any} familiarity @param {any} item */
function familiarityOf(familiarity, item) {
  if (!familiarity || !item) return 0;
  const keys = [item.name, item.id];
  if (Array.isArray(familiarity)) {
    return keys.some((key) => familiarity.includes(key)) ? 2 : 0;
  }
  if (familiarity instanceof Set) {
    return keys.some((key) => familiarity.has(key)) ? 2 : 0;
  }
  if (typeof familiarity === 'object') {
    for (const key of keys) {
      const value = Number(familiarity[key]);
      if (Number.isFinite(value) && value > 0) return Math.min(10, Math.log2(value + 1) * 3);
    }
  }
  return 0;
}

function primaryMuscles(item) {
  return Object.entries(item?.muscles || {})
    .filter(([, credit]) => Number(credit) >= 1)
    .map(([muscle]) => muscle);
}

function supportingMuscles(item) {
  return Object.entries(item?.muscles || {})
    .filter(([, credit]) => Number(credit) > 0 && Number(credit) < 1)
    .map(([muscle]) => muscle);
}

function listNames(keys) {
  const names = keys.map((key) => MUSCLE_NAMES[key] || key.replaceAll('_', ' '));
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** @param {any} item */
function equipmentPhrase(item) {
  const keys = (item.equipment || []).filter((key) => key !== 'bodyweight');
  if (!keys.length) return 'Bodyweight only — no equipment needed';
  if (keys.includes('machine') || keys.includes('smith')) {
    return `Machine-supported option (${keys.map(equipmentLabel).join(', ')})`;
  }
  return `Uses ${keys.map(equipmentLabel).join(' + ')}`;
}

/**
 * Explainable substitution suggestions. Close alternatives share the practical
 * movement pattern and primary muscles; broader alternatives train an
 * overlapping primary muscle through a different pattern. Performance records
 * and working weights never transfer automatically between identities.
 *
 * @param {string} name
 * @param {{
 *   available?: Record<string, boolean>|null,
 *   favourites?: Iterable<string>|string[]|null,
 *   familiarity?: Record<string, number>|string[]|Set<string>|null,
 *   limit?: number,
 *   maxTier?: 'close'|'broader',
 * }} [options]
 */
export function getAlternativeSuggestions(name, options = {}) {
  const source = resolveExercise(name);
  const pattern = patternFor(source);
  if (!source || !pattern) return [];
  const available = options.available || null;
  const favourites = options.favourites
    ? (options.favourites instanceof Set ? options.favourites : new Set(options.favourites))
    : null;
  const sourcePrimary = primaryMuscles(source);
  const sourceSupporting = supportingMuscles(source);
  const limit = Math.max(1, Math.min(20, Math.floor(Number(options.limit) || 6)));

  const sourceName = source.name || '';
  const sourceOlympic = OLYMPIC_TERMS.test(sourceName);
  const rows = [];
  for (const candidate of EXERCISES) {
    if (candidate.id === source.id || candidate.category === 'conditioning') continue;
    if (candidate.category === 'mobility') continue;
    if (NOISE_NAME.test(candidate.name || '') && !NOISE_NAME.test(sourceName)) continue;
    if (OLYMPIC_TERMS.test(candidate.name || '') && !sourceOlympic) continue;
    const candidatePattern = patternFor(candidate);
    const candidatePrimary = primaryMuscles(candidate);
    const candidateSupporting = supportingMuscles(candidate);
    const primaryOverlap = sourcePrimary.filter((muscle) => candidate.muscles?.[muscle] > 0);
    const sharedPrimary = candidatePrimary.filter((muscle) => sourcePrimary.includes(muscle));
    const sharedOther = [...sourcePrimary, ...sourceSupporting]
      .filter((muscle) => candidate.muscles?.[muscle] > 0 && !sharedPrimary.includes(muscle));
    const samePattern = candidatePattern === pattern;
    const movementMatch = candidate.movement === source.movement;
    // Broader alternatives must share a primary mover; overlapping support
    // muscles alone are not a meaningful substitute for a strength movement.
    if (!samePattern && sharedPrimary.length === 0) continue;
    if (samePattern && sharedPrimary.length === 0 && sharedOther.length === 0 && sourcePrimary.length > 0) continue;
    if (!hasEquipment(candidate.equipment, available)) continue;

    const tier = samePattern && (sharedPrimary.length > 0 || (sourcePrimary.length === 0 && candidatePrimary.length === 0))
      ? 'close'
      : 'broader';
    if (options.maxTier === 'close' && tier !== 'close') continue;

    const favourite = favourites && (favourites.has(candidate.name) || favourites.has(candidate.id));
    const familiarityScore = familiarityOf(options.familiarity, candidate);
    const programmeCount = bundledProgramCount(candidate.id);
    let score = 0;
    if (samePattern) score += 40;
    if (movementMatch) score += 15;
    score += sharedPrimary.length * 30;
    score += primaryOverlap.length * 5;
    score += sharedOther.length * 4;
    if (candidate.unilateral === source.unilateral) score += 4;
    if (candidate.compound === source.compound) score += 3;
    const equipmentOverlap = (candidate.equipment || []).filter((key) => (source.equipment || []).includes(key)).length;
    score += equipmentOverlap * 4;
    if (favourite) score += 5;
    score += familiarityScore;
    if (programmeCount > 0) score += Math.min(12, Math.log2(programmeCount + 1) * 2.5);
    if (candidate.instructions?.length) score += 16;
    else if (/—|\bPov\b|V\.\s*\d/i.test(candidate.name || '')) score -= 12;
    const kitShort = (candidate.equipment || [])
      .filter((key) => key !== 'bodyweight' && key !== 'other')
      .map(equipmentLabel)
      .slice(0, 2)
      .join(' + ') || 'Bodyweight';
    let reason = samePattern
      ? `Similar ${PATTERN_SHORT[pattern] || 'movement'}`
      : `Trains ${listNames(sharedPrimary)} via another pattern`;
    if (samePattern && sharedPrimary.length) reason += ` · ${listNames(sharedPrimary)}`;
    reason += ` · ${kitShort}`;

    const reasons = [];
    if (samePattern) reasons.push(PATTERN_REASON[pattern] || `Similar ${movementLabel(source.movement).toLowerCase()} movement`);
    else if (sharedPrimary.length) reasons.push(`Trains ${listNames(sharedPrimary)} through a different pattern`);
    if (sharedPrimary.length && samePattern) reasons.push(`Shares primary muscles (${listNames(sharedPrimary)})`);
    else if (sharedOther.length && !sharedPrimary.length) reasons.push(`Also works ${listNames(sharedOther)}`);
    else if (primaryOverlap.length && samePattern && sharedPrimary.length) {
      reasons.push(`Also loads ${listNames(primaryOverlap.filter((muscle) => !sharedPrimary.includes(muscle)))}`);
    }
    if (candidate.unilateral !== source.unilateral) {
      reasons.push(candidate.unilateral ? 'Single-side option' : 'Bilateral option');
    }
    reasons.push(equipmentPhrase(candidate));

    rows.push({
      name: candidate.name,
      id: candidate.id,
      pattern: candidatePattern,
      tier,
      reasons,
      reason,
      programmeCount,
      equipment: [...candidate.equipment],
      equipmentLabels: candidate.equipment.map(equipmentLabel),
      equip: candidate.equipment.filter((key) => key !== 'bodyweight'),
      bodyweight: candidate.bodyweight,
      unilateral: candidate.unilateral,
      compound: candidate.compound,
      available: true,
      recordsTransfer: false,
      score,
    });
  }

  rows.sort((a, b) =>
    (a.tier === b.tier ? 0 : a.tier === 'close' ? -1 : 1)
    || b.score - a.score
    || a.name.localeCompare(b.name));
  const close = rows.filter((item) => item.tier === 'close');
  const broader = rows.filter((item) => item.tier === 'broader');
  let selected = close.slice(0, limit);
  if (broader.length && limit >= 2) {
    // Reserve one slot for a broader option so the distinction stays visible
    // even when a large movement family has many close matches.
    if (selected.length >= limit) selected[selected.length - 1] = broader[0];
    else selected = selected.concat(broader.slice(0, limit - selected.length));
  } else if (!selected.length) {
    selected = broader.slice(0, limit);
  }
  return selected.sort((a, b) =>
    (a.tier === b.tier ? 0 : a.tier === 'close' ? -1 : 1)
    || b.score - a.score
    || a.name.localeCompare(b.name));
}
