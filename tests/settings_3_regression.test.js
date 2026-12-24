// =============================================================================
// SETTINGS 3.0 REGRESSION CONTRACTS
//
// Focused coverage for the Milestone B changes: notification keys, deprecated
// completeSetOnEffort, health-connect page ownership, shortcuts/anchors,
// truthful previews, synonyms and retired onboarding store.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import {
  SETTINGS_LEGACY_PAGES,
  SETTINGS_PAGES,
  renderableSettings,
  settingAnchor,
  settingEnabled,
  settingSummary,
  settingsEntry,
  settingsForPage,
  validateSettingValue,
} from '../js/settings/registry.js';
import { profileSettingsHTML, renderSettingsPage } from '../js/settings/render.js';
import { searchSettings } from '../js/settings/search.js';
import { categorySummary, pageSummary, weeklyFrequencyLabel } from '../js/settings/summaries.js';
import { SETTINGS_CATEGORIES } from '../js/settings/categories.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const baseState = (settings = {}) => ({
  settings: {
    sex: 'male', name: 'Alex', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
    measurementUnit: 'cm', fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', weeklyFrequency: 'some',
    sessionMinutes: 45, progressionIncrement: 2.5, notificationsEnabled: false, notifFastingStage: true, activeWorkoutNotification: true,
    activeWorkoutSound: true, activeWorkoutLockScreen: 'summary', restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
    modules: { running: true, fasting: true, health: true, recovery: true }, equipmentProfiles: [], equipment: {},
    ...settings,
  },
  healthConnect: { connected: false, syncFields: { steps: true, restingHR: true, hrv: true, sleep: true } },
  garmin: {},
  prGoals: {},
});

test('navigation settings carry the new active-workout notification keys and defaults', () => {
  const notify = settingsEntry('activeWorkoutNotification');
  const sound = settingsEntry('activeWorkoutSound');
  const lock = settingsEntry('activeWorkoutLockScreen');
  assert.equal(notify.default, true);
  assert.equal(notify.page, 'training.reminders');
  assert.equal(sound.default, true);
  assert.equal(sound.page, 'training.reminders');
  assert.equal(lock.default, 'summary');
  assert.deepEqual([...lock.choices], ['full', 'summary', 'hidden']);
  // Sound and lock-screen detail depend on the active notification master.
  assert.equal(settingEnabled(baseState({ activeWorkoutNotification: false }), sound).ok, false);
  assert.equal(settingEnabled(baseState({ activeWorkoutNotification: false }), lock).ok, false);
  assert.equal(settingEnabled(baseState({ activeWorkoutNotification: true }), lock).ok, true);
  // Fasting nudges follow the workout-reminders master switch.
  const fasting = settingsEntry('notifFastingStage');
  assert.equal(settingEnabled(baseState({ notificationsEnabled: false }), fasting).ok, false);
  assert.equal(settingEnabled(baseState({ notificationsEnabled: true }), fasting).ok, true);
  assert.equal(validateSettingValue(lock, 'public').ok, false);
  assert.equal(validateSettingValue(lock, 'hidden').ok, true);
});

test('completeSetOnEffort stays registered and validated but deprecated and unrendered', () => {
  const entry = settingsEntry('completeSetOnEffort');
  assert.ok(entry);
  assert.equal(entry.default, true);
  assert.equal(entry.deprecated, true);
  assert.equal(renderableSettings().includes(entry), false);
  assert.equal(settingsForPage('training.workout').some((item) => item.key === 'completeSetOnEffort'), false);
  assert.equal(validateSettingValue(entry, 1).ok, false, 'invalid deprecated backups are refused');
  assert.equal(validateSettingValue(entry, true).ok, true);
  assert.equal(settingSummary(entry, { settings: {} }), 'On');
});

test('health settings point at the pages that own their controls', () => {
  for (const key of ['healthConnect.connected', 'healthConnect.lastSync', 'healthConnect.stepGoal', 'healthConnect.syncFields']) {
    assert.equal(settingsEntry(key)?.page, 'connections.health-connect', `${key} page drifted`);
  }
  assert.equal(settingsEntry('healthSourcePriority')?.page, 'connections.diagnostics');
  const health = searchSettings(baseState(), 'health connect');
  assert.ok(health.some((result) => result.context === 'healthConnect.stepGoal'));
  assert.equal(health.find((result) => result.context === 'healthConnect.stepGoal')?.summary, 'Connected apps · Health Connect');
});

test('previews are truthful across defaults, custom rest, units, layout, connections and backup', () => {
  const state = baseState();
  assert.equal(settingSummary(settingsEntry('restPeriods'), state), 'Standard preset');
  assert.equal(settingSummary(settingsEntry('restPeriods'), baseState({ restPeriods: { warmup: 45, compound: 135, accessory: 120, isolation: 90 } })), 'Custom · 2:15 compound');
  assert.equal(settingSummary(settingsEntry('weeklyFrequency'), state), '3–4 days / week');
  assert.equal(weeklyFrequencyLabel('daily'), 'Daily');
  assert.equal(settingSummary(settingsEntry('ui'), state), 'Default layout');
  assert.match(settingSummary(settingsEntry('ui'), baseState({ ui: { home: { hidden: ['bodyweight'], order: [] } } })), /Customized/);
  assert.equal(settingSummary(settingsEntry('restAlertVolume'), state), '40%');
  assert.equal(pageSummary('training.timers', baseState({ restPeriods: { warmup: 45, compound: 135, accessory: 120, isolation: 90 } })), 'Custom · 2:15 compound · Sound On · Volume 40%');
  assert.match(pageSummary('training.workout', state), /^RIR · Standard view · Rest timer on · Progression \+2\.5 kg/);
  assert.match(pageSummary('connections.integrations', state), /Garmin not connected · Health Connect not connected · FIT import/);
  assert.match(pageSummary('connections.integrations', { ...state, garmin: { connected: true }, healthConnect: { connected: true, syncFields: {} } }), /Garmin connected · Health Connect connected/);
  assert.match(pageSummary('data.backup', state), /No backup recorded yet/);
  assert.match(pageSummary('data.backup', { ...state, lastBackupAt: new Date().toISOString() }), /Today/);
  assert.match(categorySummary('notifications', { ...state, settings: { ...state.settings, notificationsEnabled: true } }), /Active notification On · Reminders On · 07:30/);
  assert.match(categorySummary('personalisation', baseState({ theme: 'light', palette: 'forest', weightUnit: 'lbs', distanceUnit: 'mi' })), /^Light · lb · mi$/);
  assert.match(categorySummary('athlete', state), /Alex · Hybrid/);
});

test('search supports synonyms and current values without false equipment matches', () => {
  const state = baseState({ weightUnit: 'lbs', distanceUnit: 'mi' });
  assert.ok(searchSettings(state, 'imperial').some((result) => result.context === 'weightUnit'));
  assert.ok(searchSettings(state, 'pounds').some((result) => result.context === 'weightUnit'));
  assert.ok(searchSettings(state, 'vibration').some((result) => result.context === 'haptics'));
  assert.ok(searchSettings(state, 'ongoing').some((result) => result.context === 'activeWorkoutNotification'));
  assert.ok(searchSettings(state, 'lock screen').some((result) => result.context === 'activeWorkoutLockScreen'));
  assert.ok(searchSettings(state, 'restore').some((result) => result.context === 'data.backup'));
  const backup = searchSettings(state, 'backup');
  assert.equal(backup[0]?.context, 'data.backup');
  assert.ok(!backup.some((result) => result.context === 'equipment'));
  assert.match(searchSettings(state, 'active workout notification').find((result) => result.context === 'activeWorkoutNotification')?.value || '', /On/);
});

test('legacy leaf routes redirect instead of rendering dead leaves', () => {
  const legacy = Object.fromEntries(SETTINGS_LEGACY_PAGES.map((page) => [page.route, page.redirectTo]));
  assert.deepEqual(legacy, { watches: 'integrations', 'ai-coach': 'data' });
  assert.equal(SETTINGS_PAGES.length, 14);
  assert.ok(!SETTINGS_CATEGORIES.some((category) => category.leaves.includes('connections.coach')));
  assert.ok(!SETTINGS_CATEGORIES.some((category) => category.leaves.includes('connections.watches')));
});

test('every renderable setting resolves to a rendered row or honest anchor', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const previous = {
    window: globalThis.window, document: globalThis.document, Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement, getComputedStyle: globalThis.getComputedStyle,
  };
  Object.assign(globalThis, {
    window: dom.window, document: dom.window.document, Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle,
  });
  try {
    const state = baseState();
    const store = {
      get: (key) => settingsEntry(key) ? state.settings[key] ?? settingsEntry(key).default : undefined,
      summary: (key) => {
        const entry = settingsEntry(key);
        return entry ? settingSummary(entry, state) : '';
      },
    };
    const routeByPage = {
      'training.workout': 'workout', 'training.progression': 'progression', 'training.timers': 'timer-alerts', 'training.schedule': 'plan-schedule',
      'training.reminders': 'reminders', 'once.units': 'units', 'once.equipment': 'equipment',
      'once.look': 'look-home', 'once.modules': 'modules', 'connections.integrations': 'integrations',
      'connections.diagnostics': 'diagnostics', 'connections.health-connect': 'health-connect',
      'data.backup': 'data', appearance: 'appearance', about: 'about',
    };
    const htmlByRoute = new Map();
    for (const route of new Set(Object.values(routeByPage))) {
      const host = dom.window.document.createElement('div');
      dom.window.document.body.appendChild(host);
      renderSettingsPage(host, route, state, store);
      htmlByRoute.set(route, host.innerHTML);
    }
    const profileHost = dom.window.document.createElement('div');
    profileHost.innerHTML = profileSettingsHTML(state, store);
    const profileHtml = profileHost.innerHTML;

    for (const entry of renderableSettings()) {
      if (entry.page === 'system') continue;
      const page = String(entry.page);
      const html = page === 'profile' || page.startsWith('profile.') ? profileHtml : htmlByRoute.get(routeByPage[page]);
      assert.ok(html, `${entry.key}: no rendered page for ${page}`);
      const anchor = settingAnchor(entry);
      const present = html.includes(`data-setting-key="${entry.key}"`)
        || html.includes(`data-setting-anchor="${anchor}"`)
        || html.includes(`id="${anchor}"`);
      assert.ok(present, `${entry.key}: no row/anchor on ${page} (anchor ${anchor})`);
    }
    assert.match(profileHtml, /data-setting-key="name"/);
    assert.match(profileHtml, /data-setting-key="avatarDataUrl"/);
    assert.match(profileHtml, /data-setting-key="defaultBodyWeight"/);
    assert.match(profileHtml, /data-setting-key="prGoals"/);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  }
});

test('onboarding no longer writes the retired recoveryFeel setting; state defaults carry new keys', () => {
  const onboarding = read('js/onboarding.js');
  assert.doesNotMatch(onboarding, /settings\.recoveryFeel\s*=/);
  const stateSource = read('js/state.js');
  for (const key of ['activeWorkoutNotification: true', 'activeWorkoutSound: true', "activeWorkoutLockScreen: 'summary'", 'effortTrackingMode:', 'rateWarmupEffort:', 'measurementUnit:']) {
    assert.ok(stateSource.includes(key), `state.js default missing ${key}`);
  }
  const settingsSource = read('js/settings.js');
  assert.match(settingsSource, /setWorkoutLiveConfig/);
  assert.match(settingsSource, /activeWorkoutNotification/);
  assert.match(settingsSource, /visibility: lock === 'full' \? 'public' : lock === 'hidden' \? 'secret' : 'private'/);
  const fasting = read('js/fasting/fasting-nudge.js');
  assert.match(fasting, /notificationsEnabled !== true/);
});

test('backup sanitization and merge preserve valid notification prefs and repair invalid ones', () => {
  const clean = sanitizeImportedStateDetailed({
    currentWeek: '1', weeks: {},
    settings: { sex: 'male', activeWorkoutNotification: false, activeWorkoutSound: false, activeWorkoutLockScreen: 'hidden', notifFastingStage: false },
  });
  assert.equal(clean.state.settings.activeWorkoutNotification, false);
  assert.equal(clean.state.settings.activeWorkoutSound, false);
  assert.equal(clean.state.settings.activeWorkoutLockScreen, 'hidden');
  assert.equal(clean.state.settings.notifFastingStage, false);
  assert.equal(clean.dropped.length, 0);

  const hostile = sanitizeImportedStateDetailed({
    currentWeek: '1', weeks: {},
    settings: { sex: 'male', activeWorkoutNotification: 'yes', activeWorkoutSound: 1, activeWorkoutLockScreen: 'public' },
  });
  assert.equal('activeWorkoutNotification' in hostile.state.settings, false);
  assert.equal('activeWorkoutSound' in hostile.state.settings, false);
  assert.equal('activeWorkoutLockScreen' in hostile.state.settings, false);
  assert.deepEqual(hostile.dropped.map((entry) => entry.id).sort(), ['activeWorkoutLockScreen', 'activeWorkoutNotification', 'activeWorkoutSound']);

  const merged = mergeStates(
    { currentWeek: '1', weeks: {}, settings: { sex: 'male', activeWorkoutNotification: true, activeWorkoutLockScreen: 'summary' } },
    { currentWeek: '1', weeks: {}, settings: { sex: 'male', activeWorkoutNotification: false, activeWorkoutSound: false, activeWorkoutLockScreen: 'hidden' } },
  );
  assert.equal(merged.state.settings.activeWorkoutNotification, true, 'explicit local preference wins');
  assert.equal(merged.state.settings.activeWorkoutSound, false, 'missing local preference is filled');
  assert.equal(merged.state.settings.activeWorkoutLockScreen, 'summary');
});


test('Settings 4.0 focuses progression on its own page and uses direct numeric fields', () => {
  const state = baseState({ heightCm: 175, targetWeight: 70 });
  assert.equal(settingsEntry('progressionIncrement').page, 'training.progression');
  assert.equal(settingsEntry('progressionStrategy').page, 'training.progression');
  assert.equal(settingsEntry('progressionGoal').page, 'training.progression');
  assert.equal(settingsEntry('recoveryAwareProgression').page, 'training.progression');
  assert.equal(settingsForPage('training.workout').some((entry) => entry.key === 'progressionIncrement'), false);
  assert.equal(settingsForPage('training.progression').length, 4);
  assert.match(pageSummary('training.progression', state), /^Double · Strength · \+2\.5 kg/);
  assert.ok(searchSettings(state, 'progression').some((result) => result.kind === 'page' && result.context === 'training.progression'));
  assert.ok(searchSettings(state, 'load step').some((result) => result.context === 'progressionIncrement'));

  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const previous = {
    window: globalThis.window, document: globalThis.document, Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement, getComputedStyle: globalThis.getComputedStyle,
  };
  Object.assign(globalThis, {
    window: dom.window, document: dom.window.document, Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle,
  });
  try {
    const store = {
      get: (key) => settingsEntry(key) ? state.settings[key] ?? settingsEntry(key).default : undefined,
      summary: (key) => settingSummary(settingsEntry(key), state),
    };
    const host = dom.window.document.createElement('div');
    dom.window.document.body.appendChild(host);
    renderSettingsPage(host, 'progression', state, store);
    const html = host.innerHTML;
    assert.match(html, /data-setting-number="progressionIncrement"/);
    assert.match(html, /data-number-kind="weight"/);
    assert.match(html, /data-number-unit(?:="")?>kg</);
    assert.doesNotMatch(html, /data-setting-step=/, 'progression uses direct numeric entry');

    const profileHost = dom.window.document.createElement('div');
    profileHost.innerHTML = profileSettingsHTML(state, store);
    const profileHtml = profileHost.innerHTML;
    assert.match(profileHtml, /class="s-profile-editor"/);
    assert.match(profileHtml, /class="s-profile-hero"/);
    assert.match(profileHtml, /data-setting-number="heightCm"/);
    assert.match(profileHtml, /data-number-kind="height"/);
    assert.match(profileHtml, /data-setting-number="defaultBodyWeight"/);
    assert.match(profileHtml, /data-setting-date="birthDate"/);
    assert.doesNotMatch(profileHtml, /data-setting-step=/, 'Profile uses direct numeric entry');
    assert.doesNotMatch(profileHtml, /render-here|Lifetime/, 'Profile is an editor, not the analytics page');

    const imperial = baseState({ heightCm: 177.8, weightUnit: 'lbs', measurementUnit: 'in', targetWeight: 70 });
    const imperialHost = dom.window.document.createElement('div');
    imperialHost.innerHTML = profileSettingsHTML(imperial, {
      get: (key) => settingsEntry(key) ? imperial.settings[key] ?? settingsEntry(key).default : undefined,
      summary: (key) => settingSummary(settingsEntry(key), imperial),
    });
    assert.match(imperialHost.innerHTML, /data-setting-number="heightCm"[^>]*value="70"/);
    assert.match(imperialHost.innerHTML, /data-setting-number="targetWeight"[^>]*value="154\.32"/);
    assert.match(imperialHost.innerHTML, /data-number-unit(?:="")?>in</);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  }
});

test('Settings 4.0 renders direct numeric, duration, time, equipment and notification contracts', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const previous = {
    window: globalThis.window, document: globalThis.document, Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement, getComputedStyle: globalThis.getComputedStyle,
    Notification: globalThis.Notification,
  };
  Object.assign(globalThis, {
    window: dom.window, document: dom.window.document, Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle,
  });
  dom.window.Notification = { permission: 'default' };
  globalThis.Notification = dom.window.Notification;
  try {
    const state = baseState({ notificationsEnabled: true });
    const store = {
      get: (key) => settingsEntry(key) ? state.settings[key] ?? settingsEntry(key).default : undefined,
      summary: (key) => settingsEntry(key) ? settingSummary(settingsEntry(key), state) : '',
    };
    const htmlFor = (route) => {
      const host = dom.window.document.createElement('div');
      dom.window.document.body.appendChild(host);
      renderSettingsPage(host, route, state, store);
      return host.innerHTML;
    };

    const schedule = htmlFor('plan-schedule');
    assert.match(schedule, /data-setting-number="sessionMinutes"/);
    assert.match(schedule, /data-setting-number="sessionMinutes"[^>]*data-number-integer="1"/);
    assert.match(schedule, /data-setting-key="sessionMinutes"[\s\S]*data-number-unit(?:="")?>min</);
    assert.match(schedule, /data-setting-key="weeklyFrequency"/);
    const modules = htmlFor('modules');
    assert.match(modules, /data-setting-number="fastingDefault"[\s\S]*data-number-unit(?:="")?>h</);
    assert.match(modules, /Starter-plan|Used when you start a fast/);

    const timers = htmlFor('timer-alerts');
    assert.match(timers, /data-setting-duration="restPeriods\.compound" value="3:00"/);
    assert.match(timers, /data-setting-duration="restPeriods\.warmup" value="0:45"/);
    assert.doesNotMatch(timers, /data-setting-step=/);

    const reminders = htmlFor('reminders');
    assert.match(reminders, /data-setting-key="notificationsEnabled"/);
    assert.match(reminders, /data-setting-time="reminderTime" value="07:30"/);
    assert.match(reminders, /data-setting-time="streakAlertTime" value="20:00"/);
    assert.match(reminders, /id="settingsNotificationPermissionGroup-title"[\s\S]*id="settingsNotifPermission"[\s\S]*data-action="request-notifications"/);
    assert.match(reminders, /id="settingsNotifStatus"/);
    assert.equal((reminders.match(/id="settingsNotifStatus"/g) || []).length, 1, 'one status line, not duplicated');
    assert.equal((reminders.match(/id="settingsNotifPermission"/g) || []).length, 1, 'one permission row inside a group');

    const equipment = htmlFor('equipment');
    assert.match(equipment, /class="s-equipment-grid"/);
    assert.match(equipment, /data-equipment="barbell"/);
    assert.match(equipment, /data-setting-key="equipmentTier"/);
    assert.match(equipment, /id="settingsPlateBar"[\s\S]*data-setting-draft/);
    assert.match(equipment, /id="settingsBandLight"[\s\S]*s-number__unit">kg</);
    assert.match(equipment, /class="s-equipment-option"/);

    const data = htmlFor('data');
    assert.match(data, /Backup archives do not include progress photo images/);
    assert.match(data, /separate photo ZIP/);
    assert.match(data, /App state text/);
    assert.match(data, /id="settingsDownloadBackupBtn"/);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  }
});
