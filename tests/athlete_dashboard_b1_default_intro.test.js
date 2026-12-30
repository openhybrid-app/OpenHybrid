// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase B.1 — default, upgrade introduction and restore
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dashboardExperience, shouldShowDashboardIntroduction, isFreshDashboardInstallation,
  setDashboardIntroduction, setDashboardExperience, normalizeDashboardUi,
  restoreDashboardPrefsForDevice,
} from '../js/ui/customize.js';
import { stripDeviceLocalForExport } from '../js/portability/export-sanitize.js';
import {
  normalizeDashboardPreferences, exportAdditivePayload, importAdditivePayload,
} from '../js/dashboard/persistence-contract.js';
import { buildA2State, PREVIEW_TODAY } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
function freshState() {
  return {
    schemaVersion: 24, currentWeek: '1', weeks: {}, manualActivities: [], bodyWeightLog: [], wellnessLog: [], strengthGoals: [], prGoals: {},
    settings: { onboardingComplete: false, ui: {} },
  };
}
function existingState(extra = {}) {
  const state = buildA2State('experienced');
  state.schemaVersion = 24;
  state._hadStoredState = true;
  delete state.settings.ui.dashboard;
  return { ...state, ...extra };
}
function explicitState(experience) {
  const state = freshState();
  state.settings.ui.dashboard = { experience };
  return state;
}

test('B1 R7: fresh installs default to New dashboard; explicit preferences always win', () => {
  const fresh = freshState();
  assert.equal(isFreshDashboardInstallation(fresh), true);
  assert.equal(dashboardExperience(fresh.settings, fresh), 'next');
  assert.equal(shouldShowDashboardIntroduction(fresh), false, 'fresh installs are not shown the upgrade intro');

  // After onboarding a fresh empty profile still defaults to New until an explicit choice exists.
  const onboardedFresh = freshState();
  onboardedFresh.settings.onboardingComplete = true;
  assert.equal(dashboardExperience(onboardedFresh.settings, onboardedFresh), 'next');

  // Explicit Classic/New override fresh/existing heuristics in both directions.
  assert.equal(dashboardExperience(explicitState('classic').settings), 'classic');
  assert.equal(dashboardExperience(explicitState('next').settings), 'next');
  const existing = existingState();
  existing.settings.ui.dashboard = { experience: 'next' };
  assert.equal(dashboardExperience(existing.settings, existing), 'next');
  assert.equal(shouldShowDashboardIntroduction(existing), false, 'explicit preference suppresses intro');
  const freshClassic = explicitState('classic');
  assert.equal(dashboardExperience(freshClassic.settings, freshClassic), 'classic');
});

test('B1 R7: existing installations stay Classic until a remembered non-destructive introduction choice', () => {
  const existing = existingState();
  assert.equal(isFreshDashboardInstallation(existing), false);
  assert.equal(dashboardExperience(existing.settings, existing), 'classic', 'existing installs retain current Classic experience');
  assert.equal(shouldShowDashboardIntroduction(existing), true);

  // Accepting switches immediately and remembers the choice.
  const accepted = clone(existing);
  setDashboardIntroduction(accepted.settings, 'accepted');
  setDashboardExperience(accepted.settings, 'next');
  assert.equal(dashboardExperience(accepted.settings, accepted), 'next');
  assert.equal(shouldShowDashboardIntroduction(accepted), false);
  assert.equal(normalizeDashboardUi(accepted.settings.ui.dashboard).introduction, 'accepted');

  // Keeping Classic remembers decline and never re-prompts.
  const kept = clone(existing);
  setDashboardIntroduction(kept.settings, 'declined');
  setDashboardExperience(kept.settings, 'classic');
  assert.equal(dashboardExperience(kept.settings, kept), 'classic');
  assert.equal(shouldShowDashboardIntroduction(kept), false);

  // Dismiss/Escape remembers dismissal and keeps Classic (without forcing an explicit Classic pref).
  const dismissed = clone(existing);
  setDashboardIntroduction(dismissed.settings, 'dismissed');
  assert.equal(dashboardExperience(dismissed.settings, dismissed), 'classic');
  assert.equal(shouldShowDashboardIntroduction(dismissed), false);
  const normalized = normalizeDashboardPreferences({ introduction: 'dismissed' });
  assert.equal(normalized.preferences.introduction, 'dismissed');
  assert.equal(normalizeDashboardPreferences({ introduction: 'later' }).quarantined[0].reason, 'invalid-introduction');

  // Repeated launch-equivalent resolution stays stable.
  for (let i = 0; i < 3; i += 1) {
    assert.equal(dashboardExperience(dismissed.settings, dismissed), 'classic');
    assert.equal(shouldShowDashboardIntroduction(dismissed), false);
  }
});

test('B1 R7: introduction is deferred during active workouts/recordings and while onboarding incomplete; dismissal respected', () => {
  const active = existingState();
  active.activeStrengthSessionKey = 'session:active';
  assert.equal(dashboardExperience(active.settings, active), 'classic');
  assert.equal(shouldShowDashboardIntroduction(active), false, 'active workout is never interrupted');
  delete active.activeStrengthSessionKey;
  assert.equal(shouldShowDashboardIntroduction(active), true, 'eligible again after active workout completes');

  const inProgress = existingState();
  const week = Object.values(inProgress.weeks).find((w) => w?.sessionStatus);
  week.sessionStatus.mon = 'in_progress';
  assert.equal(shouldShowDashboardIntroduction(inProgress), false);
  week.sessionStatus.mon = 'finished';
  assert.equal(shouldShowDashboardIntroduction(inProgress), true);

  const onboarding = freshState();
  onboarding.settings.onboardingComplete = false;
  onboarding._hadStoredState = true;
  onboarding.manualActivities = [{ id: 'm1', localDate: '2026-01-01', durationSec: 600 }];
  assert.equal(shouldShowDashboardIntroduction(onboarding), false, 'never overlay onboarding');

  // Settings overlay / an open dialog guard is covered by the browser flow; dismissal persists in state.
  const dismissed = clone(existingState());
  setDashboardIntroduction(dismissed.settings, 'dismissed');
  dismissed.settings.ui.dashboard.experience = undefined;
  assert.equal(shouldShowDashboardIntroduction(dismissed), false);
});

test('B1 R7: backups without dashboard settings preserve local prefs and behave safely on fresh/existing devices', () => {
  const existing = existingState();
  // General backup strips device-local dashboard prefs.
  const stripped = stripDeviceLocalForExport(existing);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped.settings.ui, 'dashboard'), false);

  // Restoring onto same device keeps explicit local preference + dismissal.
  const localWithPrefs = clone(existing);
  localWithPrefs.settings.ui.dashboard = { experience: 'next', introduction: 'accepted', presentation: { nav: 'four', artwork: false } };
  const restoredNext = restoreDashboardPrefsForDevice(clone(stripped), localWithPrefs);
  assert.equal(restoredNext.settings.ui.dashboard.experience, 'next');
  assert.equal(restoredNext.settings.ui.dashboard.presentation.nav, 'four');
  assert.equal(shouldShowDashboardIntroduction(restoredNext), false);

  // Fresh device restoring an older backup without dashboard settings gets safe Classic + intro (not forced New).
  const restoredExistingBackup = restoreDashboardPrefsForDevice(clone(stripped), freshState());
  restoredExistingBackup.settings.onboardingComplete = true;
  assert.equal(Object.prototype.hasOwnProperty.call(restoredExistingBackup.settings.ui, 'dashboard'), false);
  assert.equal(isFreshDashboardInstallation(restoredExistingBackup), false);
  assert.equal(dashboardExperience(restoredExistingBackup.settings, restoredExistingBackup), 'classic');
  assert.equal(shouldShowDashboardIntroduction(restoredExistingBackup), true);

  // Portable payload carries introduction only when layout layout is explicitly included.
  const goalsOnly = JSON.parse(exportAdditivePayload(localWithPrefs, { includeLayout: false }));
  assert.equal('dashboardPreferences' in goalsOnly, false);
  const withLayout = JSON.parse(exportAdditivePayload(localWithPrefs, { includeLayout: true }));
  assert.equal(withLayout.dashboardPreferences.experience, 'next');
  assert.equal(withLayout.dashboardPreferences.introduction, 'accepted');
  // Restore requires explicit opt-in; merge keeps local.
  const result = importAdditivePayload(JSON.stringify(withLayout), existing, { mode: 'restore', restoreLayout: false });
  assert.equal(result.ok, true);
  assert.equal(result.layout.applied, false);
  assert.equal(result.layout.applied, false);
  assert.equal(result.layout.preserved, true);
  assert.equal(result.layoutApplied, false);
  assert.equal(normalizeDashboardUi(result.state.settings.ui.dashboard)?.experience, undefined);
  assert.equal(normalizeDashboardUi(result.state.settings.ui.dashboard)?.presentation?.nav, 'five');
});

test('B1 R7: real boot with no stored state seeds New dashboard; an existing stored profile stays Classic with intro pending', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  globalThis.document = { dispatchEvent() {}, addEventListener() {}, removeEventListener() {}, hidden: false };
  globalThis.CustomEvent ??= class CustomEvent {
    constructor(type, options = {}) { this.type = type; this.detail = options.detail; }
  };
  const freshModule = await import('../js/state.js?b1-fresh-default-test');
  await freshModule.pullEngineDataFromStorage();
  assert.equal(freshModule.appState._hadStoredState, false);
  assert.equal(normalizeDashboardUi(freshModule.appState.settings.ui.dashboard)?.experience, 'next');
  assert.equal(shouldShowDashboardIntroduction(freshModule.appState), false);

  // Existing stored profile from before the dashboard preference: no automatic switch.
  const old = buildA2State('experienced');
  old.schemaVersion = 24;
  delete old.settings.ui.dashboard;
  const store2 = new Map([[freshModule.STORAGE_KEY, JSON.stringify(old)]]);
  globalThis.localStorage = {
    getItem: (key) => store2.get(key) ?? null,
    setItem: (key, value) => store2.set(key, String(value)),
    removeItem: (key) => store2.delete(key),
  };
  const existingModule = await import('../js/state.js?b1-existing-intro-test');
  await existingModule.pullEngineDataFromStorage();
  assert.equal(existingModule.appState._hadStoredState, true);
  const rawDash = normalizeDashboardUi(existingModule.appState.settings.ui?.dashboard);
  assert.equal(rawDash?.experience, undefined, 'existing profile is not silently switched');
  assert.equal(dashboardExperience(existingModule.appState.settings, existingModule.appState), 'classic');
  assert.equal(shouldShowDashboardIntroduction(existingModule.appState), true);
});
