// =============================================================================
// ONBOARDING DRAFT + INTEREST MAPPING
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ONBOARDING_DRAFT_KEY, clearOnboardingDraft, readOnboardingDraft, sanitizeOnboardingDraft,
  writeOnboardingDraft,
} from '../js/onboarding/draft.js';
import {
  goalFromInterests, goalLabel, normalizeBodyGoal, onboardingSettings,
} from '../js/onboarding/preferences.js';

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    dump: () => Object.fromEntries(store),
  };
}

const validDraft = {
  v: 1, step: 3, profileOpen: true, name: '  Alex Morgan ', sex: 'female',
  interests: ['strength', 'running', 'strength', 'unknown'],
  level: 'advanced', frequency: 'high', sessionMinutes: 60, recovery: 'fresh',
  equipmentTier: 'home', weightGoal: 'cut', weightUnit: 'lb', distanceUnit: 'mi',
  bodyWeight: '165', program: 'fixture_plan',
};

test('valid draft fields are bounded, deduped and round-trip through storage', () => {
  const clean = sanitizeOnboardingDraft(validDraft);
  assert.equal(clean.name, 'Alex Morgan');
  assert.deepEqual(clean.interests, ['strength', 'running']);
  assert.equal(clean.step, 3);
  assert.equal(clean.sessionMinutes, 60);
  assert.equal(clean.weightUnit, 'lb');
  assert.equal(clean.distanceUnit, 'mi');
  assert.equal(clean.weightGoal, 'cut');

  const storage = memoryStorage();
  assert.equal(writeOnboardingDraft(validDraft, storage), true);
  const raw = JSON.parse(storage.dump()[ONBOARDING_DRAFT_KEY]);
  assert.equal(raw.name, 'Alex Morgan');
  assert.equal(raw.sex, 'female');
  assert.deepEqual(readOnboardingDraft(storage), clean);
  assert.equal(clearOnboardingDraft(storage), true);
  assert.equal(readOnboardingDraft(storage), null);
});

test('a draft cannot skip the required profile or inject invalid enums', () => {
  const noSex = sanitizeOnboardingDraft({ ...validDraft, sex: 'other', step: 4 });
  assert.equal(noSex.step, 1, 'missing/legacy Sex drops back to the profile step');
  assert.equal(noSex.sex, null);
  assert.equal(noSex.profileOpen, true, 'the profile panel stays open');

  const noName = sanitizeOnboardingDraft({ ...validDraft, name: '   ', step: 5 });
  assert.equal(noName.step, 1);
  assert.equal(noName.name, '');

  const invalid = sanitizeOnboardingDraft({
    ...validDraft,
    step: 99, level: 'wizard', frequency: 'always', sessionMinutes: 999, recovery: 'great',
    equipmentTier: 'moon', weightGoal: 'shred', weightUnit: 'stone', distanceUnit: 'furlong',
    interests: ['running', 'mobility'], bodyWeight: '9'.repeat(100),
  });
  assert.equal(invalid.step, 5);
  assert.equal(invalid.level, 'intermediate');
  assert.equal(invalid.frequency, 'some');
  assert.equal(invalid.sessionMinutes, 45);
  assert.equal(invalid.recovery, 'ok');
  assert.equal(invalid.equipmentTier, 'gym');
  assert.equal(invalid.weightGoal, 'maintain');
  assert.equal(invalid.weightUnit, 'kg');
  assert.equal(invalid.distanceUnit, 'km');
  assert.deepEqual(invalid.interests, ['running']);
  assert.equal(invalid.bodyWeight.length, 16);
});

test('corrupt, wrong-version or hostile draft data is ignored safely', () => {
  assert.equal(sanitizeOnboardingDraft(null), null);
  assert.equal(sanitizeOnboardingDraft({ ...validDraft, v: 2 }), null);
  const storage = memoryStorage();
  storage.setItem(ONBOARDING_DRAFT_KEY, '{not json');
  assert.equal(readOnboardingDraft(storage), null);
  storage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify({ ...validDraft, v: 0 }));
  assert.equal(readOnboardingDraft(storage), null);
  const throwing = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('blocked'); },
  };
  assert.equal(readOnboardingDraft(throwing), null);
  assert.equal(writeOnboardingDraft(validDraft, throwing), false);
  assert.equal(clearOnboardingDraft(throwing), false);
});

test('multi-interest choices map onto the existing fitnessGoal enum without new storage', () => {
  assert.equal(goalFromInterests(['strength']), 'strength');
  assert.equal(goalFromInterests(['running']), 'endurance');
  assert.equal(goalFromInterests(['strength', 'running']), 'hybrid');
  assert.equal(goalFromInterests(['running', 'strength']), 'hybrid');
  assert.equal(goalFromInterests([]), null);
  assert.equal(goalFromInterests(['mobility']), null);
  assert.equal(goalLabel('strength'), 'Strength first');
  assert.equal(goalLabel('endurance'), 'Run-focused');
  assert.equal(goalLabel('hybrid'), 'Hybrid');
  assert.equal(normalizeBodyGoal('cut'), 'cut');
  assert.equal(normalizeBodyGoal('shred'), 'maintain');

  const mapped = onboardingSettings({
    goal: goalFromInterests(['strength', 'running']), level: 'advanced', equipmentTier: 'home', weightGoal: 'bulk',
  });
  assert.equal(mapped.fitnessGoal, 'hybrid');
  assert.equal(mapped.fitnessLevel, 'advanced');
  assert.equal(mapped.equipmentTier, 'home');
  assert.equal(mapped.weightGoal, 'bulk');
  assert.equal(mapped.equipment.barbell, false);
  assert.equal('weightGoal' in onboardingSettings({ goal: 'strength', level: 'beginner', equipmentTier: 'gym', weightGoal: 'nonsense' }), false);
});
