import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  EXPERIENCE_BLUEPRINTS,
  EXPERIENCE_PRESET_OPTIONS,
  applyExperiencePreset,
  applyOnboardingExperience,
  currentExperiencePreset,
  experiencePresetForInterests,
  experiencePresetLabel,
  experiencePresetSummary,
  inferExperiencePreset,
  isExperiencePresetId,
  markExperienceCustom,
  normalizeExperiencePresetId,
  readStoredExperiencePreset,
} from '../js/experience-presets.js';
import {
  applyModuleVisibility, moduleEnabled, setModuleEnabled, hybridTrainingEnabled, setHybridTraining,
} from '../js/modules.js';
import { normalizeUi } from '../js/ui/customize.js';
import {
  SETTINGS_REGISTRY, settingsEntry, validateSettingValue, settingSummary,
} from '../js/settings/registry.js';
import { pageSummary } from '../js/settings/summaries.js';
import { settingsCategoryForPage } from '../js/settings/categories.js';
import { migrateState } from '../js/state/migrations.js';
import { mergeStates } from '../js/state/import-merge.js';

function populatedState(settings = {}) {
  return {
    schemaVersion: 23,
    currentWeek: '2',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_1',
    activations: [{ id: 'act_1', programId: 'hybrid_engine', startWeek: 1, status: 'active', startedAt: '2026-11-01' }],
    settings: {
      sex: 'male',
      name: 'Test Athlete',
      onboardingComplete: true,
      weightUnit: 'kg',
      distanceUnit: 'km',
      theme: 'dark',
      ...settings,
    },
    weeks: {
      '2': {
        activationId: 'act_1',
        dates: { mon: '2026-11-30' },
        lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
        runs: { tue: { dist: '5', time: '25:00' } },
        runSessions: { tue: [{ sessionId: 'run_1', dist: '5', time: '25:00', localDate: '2026-12-01' }] },
        notes: { mon: 'Recorded note' },
        gymRpe: {}, gymStats: {}, bodyWeight: {}, liftMeta: {}, liftOrder: {},
      },
      'arch:act_0:1': {
        activationId: 'act_0',
        dates: { wed: '2026-10-21' },
        lifts: { wed: { Deadlift: [{ w: '140', r: '3', c: true }] } },
        runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {}, bodyWeight: {}, liftMeta: {}, liftOrder: {},
      },
    },
    bodyWeightLog: [{ date: '2026-11-30', weight: 82.4 }],
    wellnessLog: [{ date: '2026-11-30', sleep: 7.5, mood: 4, soreness: 2 }],
    fastingSession: { active: false, startTime: null, goal: 16, history: [{ startTime: '2026-11-20T20:00:00Z', endTime: '2026-11-21T12:00:00Z', durationHours: 16, goalHours: 16 }] },
    bodyMeasurements: [{ date: '2026-11-20', waist: 80 }],
  };
}

const recordsSnapshot = (state) => JSON.stringify({
  weeks: state.weeks,
  bodyWeightLog: state.bodyWeightLog,
  wellnessLog: state.wellnessLog,
  fastingSession: state.fastingSession,
  bodyMeasurements: state.bodyMeasurements,
  activations: state.activations,
});

test('all four presets are justified and carry honest copy', () => {
  assert.deepEqual(EXPERIENCE_PRESET_OPTIONS.map((option) => option.id), ['strength', 'hybrid', 'running', 'custom']);
  for (const option of EXPERIENCE_PRESET_OPTIONS) {
    assert.ok(option.label && option.summary && option.description);
    assert.ok(option.points.length >= 3);
    assert.equal(isExperiencePresetId(option.id), true);
  }
  assert.deepEqual(Object.keys(EXPERIENCE_BLUEPRINTS).sort(), ['hybrid', 'running', 'strength']);
  assert.equal(normalizeExperiencePresetId('sprinting'), null);
  assert.equal(normalizeExperiencePresetId('Strength'), null);
  assert.equal(isExperiencePresetId('custom'), true);
  assert.equal(experiencePresetLabel('running'), 'Running');
});

test('Strength preset configures a dedicated strength experience without touching records', () => {
  const state = populatedState({ modules: { running: true, fasting: true, health: true, recovery: true } });
  const beforeRecords = recordsSnapshot(state);
  assert.equal(applyExperiencePreset(state, 'strength'), true);
  assert.equal(currentExperiencePreset(state), 'strength');
  assert.equal(moduleEnabled(state, 'running'), false);
  assert.equal(moduleEnabled(state, 'fasting'), false);
  assert.equal(moduleEnabled(state, 'health'), false);
  assert.equal(moduleEnabled(state, 'recovery'), true);
  assert.equal(hybridTrainingEnabled(state), false);
  const ui = normalizeUi(state.settings.ui);
  assert.equal(ui.home.order[0], 'weekStrip');
  assert.equal(ui.home.order.indexOf('recovery') < ui.home.order.indexOf('strengthWeek'), true);
  assert.deepEqual([...ui.progress.hidden], []);
  assert.equal(recordsSnapshot(state), beforeRecords, 'no training record may change');
  assert.equal(state.settings.experiencePreset, 'strength');
  assert.equal(state.settings.experienceCustom.modules.running, true, 'the previous setup is saved');
});

test('Hybrid and Running configure modules and layout, and every preset keeps records intact', () => {
  const state = populatedState();
  const beforeRecords = recordsSnapshot(state);
  applyExperiencePreset(state, 'hybrid');
  assert.equal(currentExperiencePreset(state), 'hybrid');
  assert.deepEqual(
    ['running', 'fasting', 'health', 'recovery'].map((id) => moduleEnabled(state, id)),
    [true, false, true, true],
  );
  assert.equal(hybridTrainingEnabled(state), true);
  const hybridUi = normalizeUi(state.settings.ui);
  assert.equal(hybridUi.home.hidden.length, 0);
  assert.equal(hybridUi.progress.hidden.length, 0);
  assert.equal(hybridUi.home.order[0], 'recovery');

  applyExperiencePreset(state, 'running');
  assert.equal(currentExperiencePreset(state), 'running');
  assert.deepEqual(
    ['running', 'fasting', 'health', 'recovery'].map((id) => moduleEnabled(state, id)),
    [true, false, true, true],
  );
  assert.equal(hybridTrainingEnabled(state), true);
  const runningUi = normalizeUi(state.settings.ui);
  assert.equal(runningUi.home.hidden.includes('hybridBalance'), true);
  assert.equal(runningUi.progress.hidden.includes('balance'), true);
  assert.equal(runningUi.home.order[1], 'enduranceWeek');
  assert.equal(runningUi.progress.order[1], 'endurance');
  assert.equal(recordsSnapshot(state), beforeRecords);
});

test('switching presets and back to Custom restores the exact previous Custom layout', () => {
  const customUi = {
    home: { hidden: ['bodyweight'], order: ['strengthWeek', 'weekStrip', 'recovery', 'insight', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'volumeGuide'] },
    progress: { hidden: ['reviews'], order: ['pulseshouldnotmatch', 'pulse', 'exercises', 'readiness', 'muscles', 'body', 'reviews', 'balance', 'endurance', 'fasting'], storyMetric: 'sets', range: { id: '3m' } },
  };
  const state = populatedState({
    modules: { running: true, fasting: false, health: true, recovery: true },
    hybridTraining: true,
    ui: customUi,
  });
  // A deliberately messy order is normalised against the catalogue, then must
  // survive a preset round trip exactly.
  const expectedUi = normalizeUi(customUi);
  assert.equal(applyExperiencePreset(state, 'strength'), true);
  assert.equal(applyExperiencePreset(state, 'running'), true);
  assert.equal(currentExperiencePreset(state), 'running');
  // The saved Custom snapshot survives intermediate preset switches.
  assert.equal(state.settings.experienceCustom.modules.fasting, false);
  assert.equal(applyExperiencePreset(state, 'custom'), true);
  assert.equal(currentExperiencePreset(state), 'custom');
  assert.equal(moduleEnabled(state, 'running'), true);
  assert.equal(moduleEnabled(state, 'fasting'), false);
  assert.equal(moduleEnabled(state, 'health'), true);
  assert.equal(moduleEnabled(state, 'recovery'), true);
  assert.equal(hybridTrainingEnabled(state), true);
  const restored = normalizeUi(state.settings.ui);
  assert.deepEqual(restored.home.hidden, expectedUi.home.hidden);
  assert.deepEqual(restored.home.order, expectedUi.home.order);
  assert.deepEqual(restored.progress.hidden, expectedUi.progress.hidden);
  assert.deepEqual(restored.progress.order, expectedUi.progress.order);
  assert.equal(restored.progress.storyMetric, 'sets');
  assert.deepEqual(restored.progress.range, { id: '3m' });
});

test('manual module or layout changes move a preset to Custom and are kept next time', () => {
  const state = populatedState();
  applyExperiencePreset(state, 'strength');
  assert.equal(markExperienceCustom(state), true);
  assert.equal(currentExperiencePreset(state), 'custom');
  // The athlete turns Running back on while in Custom.
  setModuleEnabled(state, 'running', true);
  assert.equal(markExperienceCustom(state), false, 'already Custom');
  applyExperiencePreset(state, 'hybrid');
  // The saved Custom layout reflects the latest manual setup, not the old snapshot.
  assert.equal(state.settings.experienceCustom.modules.running, true);
  assert.equal(state.settings.experienceCustom.modules.health, false);
  applyExperiencePreset(state, 'custom');
  assert.equal(moduleEnabled(state, 'running'), true);
  assert.equal(moduleEnabled(state, 'health'), false);
  assert.equal(moduleEnabled(state, 'fasting'), false);
  assert.equal(hybridTrainingEnabled(state), false);
});

test('existing 0.36.1 profiles without a preset are never rewritten on upgrade', () => {
  const state = populatedState({
    modules: { running: true, fasting: true, health: true, recovery: true },
  });
  const before = JSON.stringify(state.settings);
  assert.equal(readStoredExperiencePreset(state.settings), null);
  assert.equal(inferExperiencePreset(state), 'custom');
  assert.equal(currentExperiencePreset(state), 'custom');
  assert.equal(JSON.stringify(state.settings), before, 'reading the preset must not mutate settings');
  // A profile whose current setup exactly matches a blueprint is described
  // honestly without gaining a stored choice.
  const matching = populatedState({
    modules: { running: true, fasting: false, health: true, recovery: true },
  });
  assert.equal(currentExperiencePreset(matching), 'hybrid');
  assert.equal(Object.hasOwn(matching.settings, 'experiencePreset'), false);
  assert.equal(pageSummary('once.modules', state).startsWith('Custom · 4 of 4 modules on'), true);
  assert.equal(experiencePresetSummary(matching).startsWith('Hybrid'), true);
});

test('onboarding focus maps to a preset without an extra step', () => {
  assert.equal(experiencePresetForInterests(['strength']), 'strength');
  assert.equal(experiencePresetForInterests(['running']), 'running');
  assert.equal(experiencePresetForInterests(['strength', 'running']), 'hybrid');
  assert.equal(experiencePresetForInterests([]), 'strength');
  const state = populatedState({ onboardingComplete: false });
  const root = { dataset: {} };
  assert.equal(applyOnboardingExperience(state, ['strength'], root), 'strength');
  assert.equal(root.dataset.moduleRunning, 'off');
  assert.equal(root.dataset.moduleFasting, 'off');
  assert.equal(root.dataset.moduleHealth, 'off');
  assert.equal(root.dataset.moduleRecovery, 'on');
  assert.equal(root.dataset.hybrid, 'off');

  const hybrid = populatedState({ onboardingComplete: false });
  assert.equal(applyOnboardingExperience(hybrid, ['strength', 'running'], { dataset: {} }), 'hybrid');
  assert.equal(moduleEnabled(hybrid, 'running'), true);
  assert.equal(hybridTrainingEnabled(hybrid), true);

  const running = populatedState({ onboardingComplete: false });
  assert.equal(applyOnboardingExperience(running, ['running'], { dataset: {} }), 'running');
  assert.equal(moduleEnabled(running, 'running'), true);
  assert.equal(moduleEnabled(running, 'fasting'), false);
  const ui = normalizeUi(running.settings.ui);
  assert.equal(ui.home.hidden.includes('hybridBalance'), true);
});

test('module visibility DOM hooks reflect preset modules', () => {
  const state = populatedState();
  applyExperiencePreset(state, 'strength');
  const root = { dataset: {} };
  applyModuleVisibility(state, root);
  assert.deepEqual({ ...root.dataset }, {
    moduleRunning: 'off', moduleFasting: 'off', moduleHealth: 'off', moduleRecovery: 'on', hybrid: 'off',
  });
  setHybridTraining(state, true);
  applyModuleVisibility(state, root);
  assert.equal(root.dataset.hybrid, 'on');
});

test('v23 upgrade and merge keep existing settings/layout and preserve explicit choices', () => {
  const upgraded = populatedState({
    modules: { running: true, fasting: true, health: true, recovery: true },
    ui: { home: { hidden: ['bodyweight'], order: [] }, progress: { hidden: ['fasting'], order: [] } },
  });
  upgraded.schemaVersion = 23;
  const before = JSON.stringify(upgraded.settings);
  migrateState(upgraded, {});
  assert.equal(upgraded.schemaVersion, 23);
  assert.equal(JSON.stringify(upgraded.settings), before, 'v23 migration leaves presentation settings untouched');
  assert.equal(Object.hasOwn(upgraded.settings, 'experiencePreset'), false);

  const local = populatedState();
  applyExperiencePreset(local, 'strength');
  const localPreset = JSON.parse(JSON.stringify(local.settings));
  const imported = populatedState();
  applyExperiencePreset(imported, 'running');
  const { state: merged } = mergeStates(local, imported);
  assert.equal(merged.settings.experiencePreset, 'strength', 'local explicit preset wins a merge');
  assert.deepEqual(merged.settings.experienceCustom, localPreset.experienceCustom);
  assert.equal(merged.settings.modules.running, false, 'local Strength module choices survive a merge');
});

test('registry entries are valid, searchable and summarised from the one state', () => {
  for (const key of ['experiencePreset', 'experienceCustom', 'workoutPresentation']) {
    assert.ok(settingsEntry(key), `${key} must be registered`);
  }
  assert.ok(SETTINGS_REGISTRY.some((entry) => entry.key === 'experiencePreset'));
  assert.equal(validateSettingValue(settingsEntry('experiencePreset'), 'strength').ok, true);
  assert.equal(validateSettingValue(settingsEntry('experiencePreset'), 'elite').ok, false);
  assert.equal(validateSettingValue(settingsEntry('workoutPresentation'), 'focus').ok, true);
  assert.equal(validateSettingValue(settingsEntry('workoutPresentation'), 'zoom').ok, false);
  assert.equal(settingsCategoryForPage('once.modules').id, 'training');
  const state = populatedState();
  assert.doesNotThrow(() => settingSummary(settingsEntry('experiencePreset'), state));
  assert.equal(settingSummary(settingsEntry('experiencePreset'), state), 'Custom');
  assert.deepEqual(
    ['standard', 'focus', 'compact'].map((value) => {
      const copy = populatedState({ workoutPresentation: value });
      return settingSummary(settingsEntry('workoutPresentation'), copy);
    }),
    ['Standard', 'Focus', 'Compact'],
  );
  assert.match(pageSummary('once.modules', state), /^Custom · 4 of 4 modules on/);
});
