// =============================================================================
// MANDATORY SEX SELECTION — pure value, registry/store, import and merge rules
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SEX_OPTIONS,
  SEX_VALUES,
  getValidatedSex,
  isCanonicalSex,
  needsSexSelection,
  normalizeSex,
  sexLabel,
} from '../js/profile/sex.js';
import { settingsEntry, settingSummary, validateSettingValue } from '../js/settings/registry.js';
import { createSettingsStore, SettingsValidationError } from '../js/settings/store.js';
import { DEFAULT_REST_TIERS } from '../js/workout/rest-duration.js';
import { sanitizeImportedState, validateImport } from '../js/state/import-validate.js';
import { migrateState, CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { mergeStates } from '../js/state/import-merge.js';
import { wrapExport } from '../js/state/route-portability.js';

test('canonical sex values and options are exactly Male and Female', () => {
  assert.deepEqual([...SEX_VALUES], ['male', 'female']);
  assert.deepEqual(SEX_OPTIONS.map((option) => option.label), ['Male', 'Female']);
  assert.equal(normalizeSex('male'), 'male');
  assert.equal(normalizeSex('female'), 'female');
  assert.equal(normalizeSex(' Male '), 'male');
  for (const invalid of ['other', 'prefer_not_to_say', 'nonbinary', '', null, undefined, 1, {}, 'M', 'F']) {
    assert.equal(normalizeSex(invalid), null, `normalizeSex(${JSON.stringify(invalid)})`);
  }
  assert.equal(isCanonicalSex('male'), true);
  assert.equal(isCanonicalSex('female'), true);
  assert.equal(isCanonicalSex('Male'), false);
  assert.equal(isCanonicalSex(null), false);
  assert.equal(isCanonicalSex('other'), false);
  assert.equal(sexLabel('male'), 'Male');
  assert.equal(sexLabel('other'), '');
  assert.equal(getValidatedSex({ settings: { sex: 'female' } }), 'female');
  assert.equal(getValidatedSex({ settings: { sex: 'other' } }), null);
  assert.equal(getValidatedSex({ settings: {} }), null);
  assert.equal(needsSexSelection({ settings: { sex: null } }), true);
  assert.equal(needsSexSelection({ settings: { sex: 'other' } }), true);
  assert.equal(needsSexSelection({ settings: { sex: 'male' } }), false);
});

test('the registry exposes required Sex with only Male and Female choices', () => {
  const entry = settingsEntry('sex');
  assert.equal(entry.label, 'Sex');
  assert.equal(entry.required, true);
  assert.deepEqual([...entry.choices], ['male', 'female']);
  assert.equal(entry.default, null);
  assert.equal(validateSettingValue(entry, 'male').ok, true);
  assert.equal(validateSettingValue(entry, 'female').ok, true);
  assert.equal(validateSettingValue(entry, null).ok, false);
  assert.equal(validateSettingValue(entry, undefined).ok, false);
  assert.equal(validateSettingValue(entry, 'other').ok, false);
  assert.equal(validateSettingValue(entry, 'prefer_not_to_say').ok, false);
  assert.equal(validateSettingValue(entry, 'Male').ok, false);
  assert.equal(settingSummary(entry, { settings: { sex: 'female' } }), 'Female');
  assert.equal(settingSummary(entry, { settings: { sex: null } }), '');
});

function storeFixture(sex = 'male') {
  const state = {
    settings: {
      name: 'Alex', sex, weightUnit: 'kg', distanceUnit: 'km', theme: 'dark', palette: 'midnight',
      heightCm: 178, birthDate: '1990-04-12', trainingStartDate: null,
      defaultBodyWeight: 80, targetWeight: 76, rateGoal: -0.25,
      restPeriods: { ...DEFAULT_REST_TIERS },
    },
    prGoals: {}, thresholdPaceSeconds: null,
  };
  const saves = [];
  const store = createSettingsStore({
    getState: () => state,
    save: (suppress) => saves.push(suppress),
    storageKey: 'test_state',
    windowRef: null,
  });
  return { state, store, saves };
}

test('store writes accept Male/Female and reject clearing or legacy values', () => {
  const { state, store, saves } = storeFixture('male');
  store.set('sex', 'female');
  assert.equal(state.settings.sex, 'female');
  assert.deepEqual(saves, [true]);
  for (const bad of [null, undefined, '', 'other', 'prefer_not_to_say', 'Male', 1]) {
    assert.throws(() => store.set('sex', bad), SettingsValidationError, `set sex ${JSON.stringify(bad)}`);
  }
  assert.equal(state.settings.sex, 'female');
  assert.throws(() => store.setMany({ theme: 'light', sex: null }), SettingsValidationError);
  assert.equal(state.settings.theme, 'dark', 'atomic refusal leaves sibling settings untouched');
  assert.equal(state.settings.sex, 'female');
});

test('page reset cannot clear Sex or change a completed profile choice', () => {
  const { state, store } = storeFixture('female');
  const result = store.resetPage('profile.body');
  assert.equal(state.settings.sex, 'female');
  assert.ok(!result.changed.includes('sex'));
  assert.equal(result.after.sex, 'female');
  assert.equal(state.settings.targetWeight, null, 'ordinary profile.body settings still reset to defaults');
});

test('cross-tab sync ignores invalid/clearing Sex payloads and accepts a valid change', () => {
  const { state, store } = storeFixture('male');
  store.syncFromRaw(JSON.stringify({ settings: { sex: null } }), 'storage');
  store.syncFromRaw(JSON.stringify({ settings: { sex: 'other' } }), 'storage');
  store.syncFromRaw(JSON.stringify({ settings: { sex: 'prefer_not_to_say' } }), 'storage');
  assert.equal(state.settings.sex, 'male');
  store.syncFromRaw(JSON.stringify({ settings: { sex: 'female' } }), 'storage');
  assert.equal(state.settings.sex, 'female');
});

function legacyBackup(overrides = {}) {
  return {
    schemaVersion: 18,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    settings: { name: 'Legacy Athlete', onboardingComplete: true, weightUnit: 'kg', ...overrides },
    weeks: { '1': { lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } }, notes: { mon: 'keep me' } } },
    bodyWeightLog: [{ date: '2026-11-16', weight: 80 }],
    bodyMeasurements: [{ date: '2026-11-16', waist: 84 }],
    wellnessLog: [{ date: '2026-11-16', energy: 4 }],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
  };
}

test('legacy backups stay importable and normalize unresolved Sex without losing data', () => {
  for (const legacy of ['other', 'prefer_not_to_say', undefined, null, 'invalid']) {
    const backup = legacyBackup();
    if (legacy !== undefined) backup.settings.sex = legacy;
    const checked = validateImport(backup, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
    assert.equal(checked.ok, true);
    assert.equal(checked.state.settings.sex, null);
    const migrated = migrateState(checked.state);
    assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
    assert.equal(migrated.settings.sex, null);
    assert.equal(migrated.settings.name, 'Legacy Athlete');
    assert.equal(migrated.weeks['1'].lifts.mon['Back Squat'][0].w, '100');
    assert.equal(migrated.weeks['1'].notes.mon, 'keep me');
    assert.deepEqual(migrated.bodyWeightLog, [{ date: '2026-11-16', weight: 80 }]);
    assert.deepEqual(migrated.bodyMeasurements, [{ date: '2026-11-16', waist: 84 }]);
    assert.deepEqual(migrated.wellnessLog, [{ date: '2026-11-16', energy: 4 }]);
  }
  // A current-schema backup cannot sneak a legacy value past import either.
  const current = legacyBackup({ sex: 'prefer_not_to_say' });
  current.schemaVersion = CURRENT_SCHEMA_VERSION;
  const checked = validateImport(current, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true);
  assert.equal(checked.state.settings.sex, null);
});

test('valid imported sex survives validation, migration and export round-trip', () => {
  for (const sex of ['male', 'female']) {
    const backup = legacyBackup({ sex });
    backup.schemaVersion = CURRENT_SCHEMA_VERSION;
    const checked = validateImport(backup, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
    assert.equal(checked.ok, true);
    const migrated = migrateState(checked.state);
    assert.equal(migrated.settings.sex, sex);
    const wrapped = wrapExport(migrated, {}, {});
    assert.equal(wrapped.state.settings.sex, sex);
    // Sanitizer is lossless for a valid canonical value.
    assert.equal(sanitizeImportedState({ settings: { sex } }).settings.sex, sex);
  }
});

test('merge preserves a local valid Sex, fills unresolved from a valid import, and never imports legacy values', () => {
  const base = (sex) => ({
    schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1', activeProgramId: '', activeActivationId: null,
    settings: { name: 'Mine', onboardingComplete: true, ...(sex !== undefined ? { sex } : {}) },
    weeks: {}, bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [], weekSchedule: {},
    prGoals: {}, programLibrary: {}, fastingSession: {},
  });
  const imported = (sex) => ({
    ...base(), settings: { name: 'Imported', onboardingComplete: true, ...(sex !== undefined ? { sex } : {}) },
  });

  assert.equal(mergeStates(base('male'), imported('female')).state.settings.sex, 'male');
  assert.equal(mergeStates(base('female'), imported(null)).state.settings.sex, 'female');
  assert.equal(mergeStates(base(null), imported('female')).state.settings.sex, 'female');
  assert.equal(mergeStates(base(undefined), imported('male')).state.settings.sex, 'male');
  assert.equal(mergeStates(base('male'), imported('other')).state.settings.sex, 'male');
  assert.equal(mergeStates(base(null), imported('prefer_not_to_say')).state.settings.sex, null);
  assert.equal(mergeStates(base(null), imported(undefined)).state.settings.sex, null);
});
