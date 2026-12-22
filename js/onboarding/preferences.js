// @ts-check
// Canonical translation from onboarding answers to durable Settings values.
// Keep this DOM-free so every answer combination is directly testable.

const GOALS = new Set(['strength', 'hybrid', 'endurance']);
const LEVELS = ['beginner', 'intermediate', 'advanced', 'elite'];
const INTERESTS = new Set(['strength', 'running']);
const BODY_GOALS = new Set(['cut', 'maintain', 'bulk']);

/**
 * Map explicit training interests onto the existing durable fitnessGoal enum.
 * Selecting both domains means the balanced hybrid goal; one domain keeps that
 * domain first. No new storage is introduced for interests.
 * @param {Iterable<string>} interests
 * @returns {'strength'|'hybrid'|'endurance'|null}
 */
export function goalFromInterests(interests) {
  const chosen = new Set([...(interests || [])].filter((item) => INTERESTS.has(item)));
  if (chosen.has('strength') && chosen.has('running')) return 'hybrid';
  if (chosen.has('strength')) return 'strength';
  if (chosen.has('running')) return 'endurance';
  return null;
}

/** Human label for the mapped focus (used in onboarding summary/preview). */
export function goalLabel(goal) {
  return goal === 'strength' ? 'Strength first' : goal === 'endurance' ? 'Run-focused' : 'Hybrid';
}

/** Accept only a canonical body goal so Settings/recommendations keep one enum. */
export function normalizeBodyGoal(goal) {
  return BODY_GOALS.has(goal) ? goal : 'maintain';
}

const EQUIPMENT_BY_TIER = Object.freeze({
  home: Object.freeze({
    barbell: false,
    rack: false,
    dumbbells: true,
    bench: true,
    cables: false,
    pullupBar: true,
    bands: true,
    kettlebells: true,
    // An EZ bar is a deliberate opt-in — never assumed from a tier.
    ezBar: false,
    treadmill: false,
  }),
  gym: Object.freeze({
    barbell: true,
    rack: true,
    dumbbells: true,
    bench: true,
    cables: true,
    pullupBar: true,
    bands: true,
    kettlebells: true,
    ezBar: false,
    treadmill: true,
  }),
});

export function equipmentForTier(tier) {
  return { ...(EQUIPMENT_BY_TIER[tier] || EQUIPMENT_BY_TIER.gym) };
}

/** Durable settings owned by the existing onboarding controls. */
export function onboardingSettings(answers = {}) {
  const goal = GOALS.has(answers.goal) ? answers.goal : 'hybrid';
  const level = LEVELS.includes(answers.level) ? answers.level : 'intermediate';
  const equipmentTier = answers.equipmentTier === 'home' ? 'home' : 'gym';
  const weightGoal = BODY_GOALS.has(answers.weightGoal) ? answers.weightGoal : null;
  return {
    fitnessGoal: goal,
    fitnessLevel: level,
    equipmentTier,
    equipment: equipmentForTier(equipmentTier),
    ...(weightGoal ? { weightGoal } : {}),
  };
}

/** Explain when a recommended program differs from the selected experience. */
export function difficultyDisclosure(programDifficulty, selectedLevel) {
  const programIndex = LEVELS.indexOf(String(programDifficulty || '').toLowerCase());
  const userIndex = LEVELS.indexOf(String(selectedLevel || '').toLowerCase());
  if (programIndex < 0) return { label: 'Open level', relation: 'unknown', explanation: '' };

  const label = LEVELS[programIndex][0].toUpperCase() + LEVELS[programIndex].slice(1);
  if (userIndex < 0 || programIndex === userIndex) {
    return { label, relation: 'match', explanation: 'Matches your selected experience.' };
  }
  const gap = programIndex - userIndex;
  if (gap === 1) {
    return { label, relation: 'stretch', explanation: 'A step up — included as a supported stretch option.' };
  }
  if (gap === -1) {
    return { label, relation: 'easier', explanation: 'A step down — included for a gentler start.' };
  }
  return {
    label,
    relation: gap > 0 ? 'advanced' : 'easier',
    explanation: gap > 0
      ? 'Above your selected experience — review the workload before choosing.'
      : 'Below your selected experience — useful for a conservative restart.',
  };
}
