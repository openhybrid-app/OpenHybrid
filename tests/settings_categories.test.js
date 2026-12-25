// =============================================================================
// V3 SETTINGS DIRECTORY — pure category and search contracts
//
// The six approved categories are a presentation layer over the existing 13
// `SETTINGS_PAGES` leaves plus Profile. These tests pin the complete mapping,
// the category routes/destinations, and the module-aware local search so the
// directory cannot silently omit or duplicate a leaf.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SETTINGS_CATEGORIES,
  SETTINGS_CATEGORY_BY_PAGE,
  settingsCategoryById,
  settingsCategoryForPage,
  settingsCategoryForRoute,
} from '../js/settings/categories.js';
import { searchSettings } from '../js/settings/search.js';
import { SETTINGS_PAGES, settingsPageById } from '../js/settings/registry.js';
import { settingsRouteFromHash, settingsHashForPage } from '../js/settings/route.js';
import {
  SETTINGS_CATEGORY_DESTINATIONS,
  SETTINGS_PAGE_DESTINATIONS,
  destinationById,
  resolveAction,
} from '../js/navigation/destinations.js';

const state = (overrides = {}) => ({
  settings: {
    name: 'Alex', theme: 'light', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
    fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', notificationsEnabled: true,
    modules: { running: true, fasting: true, health: true, recovery: true },
    equipmentProfiles: [], activeEquipmentProfileId: null,
    ...overrides,
  },
});

test('the approved Settings 3.0 seven categories are fixed and display in task order', () => {
  assert.deepEqual(SETTINGS_CATEGORIES.map((category) => category.label), [
    'Profile',
    'Training',
    'Connected apps',
    'Notifications',
    'Appearance',
    'Data & privacy',
    'About',
  ]);
  assert.equal(new Set(SETTINGS_CATEGORIES.map((category) => category.id)).size, 7);
  assert.equal(new Set(SETTINGS_CATEGORIES.map((category) => category.route)).size, 7);
  // Existing routes stay compatible; connected-apps is the one new route.
  assert.deepEqual(SETTINGS_CATEGORIES.map((category) => category.route), [
    'athlete', 'training', 'connected-apps', 'notifications', 'personalisation', 'data-storage', 'app-support',
  ]);
  for (const category of SETTINGS_CATEGORIES) {
    assert.ok(category.icon.trim(), `${category.id} needs an icon`);
    assert.ok(category.intro.trim(), `${category.id} needs a short intro`);
  }
});

test('every existing leaf and Profile appears in exactly one category', () => {
  const mapped = SETTINGS_CATEGORIES.flatMap((category) => category.leaves);
  assert.equal(new Set(mapped).size, mapped.length, 'a leaf is listed twice');
  const expected = ['profile', ...SETTINGS_PAGES.map((page) => page.id)].sort();
  assert.deepEqual([...mapped].sort(), expected);
  assert.deepEqual(
    Object.keys(SETTINGS_CATEGORY_BY_PAGE).sort(),
    expected,
    'page → category map drifted',
  );
  assert.equal(settingsCategoryForPage('data.backup')?.id, 'data-storage');
  assert.equal(settingsCategoryForPage('connections.integrations')?.id, 'connected-apps');
  assert.equal(settingsCategoryForPage('training.reminders')?.id, 'notifications');
  assert.equal(settingsCategoryForPage('once.look')?.id, 'personalisation');
  assert.equal(settingsCategoryForPage('profile')?.id, 'athlete');
  assert.equal(settingsCategoryForPage('training.reminders')?.id, 'notifications');
});

test('category routes do not collide with leaf routes, Profile or parser rules', () => {
  const leafRoutes = new Set([...SETTINGS_PAGES.map((page) => page.route), 'profile']);
  for (const category of SETTINGS_CATEGORIES) {
    assert.ok(!leafRoutes.has(category.route), `${category.route} collides with a leaf route`);
    assert.equal(settingsCategoryForRoute(category.route)?.id, category.id);
    assert.equal(settingsCategoryById(category.id)?.route, category.route);
    const route = settingsRouteFromHash(settingsHashForPage(category.route));
    assert.equal(route.page, category.route);
    assert.equal(route.rest.length, 0);
  }
});

test('every category resolves to a declared settings child destination and route', () => {
  assert.deepEqual(
    Object.keys(SETTINGS_CATEGORY_DESTINATIONS).sort(),
    SETTINGS_CATEGORIES.map((category) => category.id).sort(),
  );
  for (const category of SETTINGS_CATEGORIES) {
    const destinationId = SETTINGS_CATEGORY_DESTINATIONS[category.id];
    assert.equal(destinationId, `settings/${category.id}`);
    const destination = destinationById(destinationId);
    assert.ok(destination, `${destinationId} is missing`);
    assert.equal(destination.parent, 'settings');
    assert.equal(destination.kind, 'screen');
    assert.equal(destination.status, 'live');
    assert.equal(destination.open.value, `/settings/${category.route}`);
    assert.deepEqual(resolveAction('open-settings-category', { context: category.id }), {
      destination: destinationId, dynamic: 'settings-category',
    });
  }
});

test('each Settings leaf and Profile targets its category page on Back', () => {
  for (const category of SETTINGS_CATEGORIES) {
    for (const leafId of category.leaves) {
      const destinationId = leafId === 'profile' ? 'profile' : SETTINGS_PAGE_DESTINATIONS[leafId];
      const destination = destinationById(destinationId);
      assert.ok(destination, `${leafId}: destination missing`);
      assert.equal(destination.parent, `settings/${category.id}`, `${leafId}: Back parent drifted`);
    }
  }
});

test('search returns leaves and exact settings with a category path', () => {
  const backup = searchSettings(state(), 'backup');
  assert.equal(backup[0]?.kind, 'page');
  assert.equal(backup[0]?.context, 'data.backup');
  assert.equal(backup[0]?.label, 'Data & backup');
  assert.equal(backup[0]?.summary, 'Data & privacy');
  assert.ok(!backup.some((result) => /equipment/i.test(result.label)), 'backup must not match Equipment');

  const theme = searchSettings(state(), 'theme');
  assert.equal(theme.find((result) => result.kind === 'setting' && result.context === 'theme')?.summary, 'Appearance · Look & Home');
  assert.equal(theme.find((result) => result.kind === 'page' && result.context === 'once.look')?.summary, 'Appearance');
  assert.equal(theme.find((result) => result.context === 'theme')?.value, 'Light');

  const fuzzy = searchSettings(state(), 'thm');
  assert.ok(fuzzy.some((result) => result.kind === 'setting' && result.context === 'theme'));

  const profile = searchSettings(state(), 'name');
  const profileSetting = profile.find((result) => result.context === 'name');
  assert.equal(profileSetting?.summary, 'Profile');
  assert.equal(profileSetting?.value, 'Alex');

  const units = searchSettings(state(), 'kg');
  assert.equal(units[0]?.context, 'once.units');
  assert.ok(!units.some((result) => result.label === 'Timer alerts'), 'short queries do not match inside unrelated words');
  assert.equal(searchSettings(state(), '   ').length, 0);
});

test('search ranks an exact setting label above a page keyword and finds provider details', () => {
  const height = searchSettings(state(), 'height');
  assert.equal(height[0]?.context, 'heightCm', 'exact Height label outranks the Profile page keyword');
  assert.ok(height.some((result) => result.kind === 'page' && result.context === 'profile'));

  const profile = searchSettings(state(), 'profile');
  assert.equal(profile[0]?.context, 'profile');
  assert.equal(profile.find((result) => result.context === 'name')?.summary, 'Profile');
  assert.ok(!profile.some((result) => /Profile · Profile/.test(`${result.summary} ${result.ariaLabel}`)));

  const garmin = searchSettings(state(), 'garmin');
  assert.ok(garmin.some((result) => result.kind === 'page' && result.context === 'connections.garmin'));
  const health = searchSettings(state(), 'health connect');
  assert.ok(health.some((result) => result.kind === 'page' && result.context === 'connections.health-connect'));
  const matching = searchSettings(state(), 'activity matching');
  assert.ok(matching.some((result) => result.kind === 'page' && result.context === 'connections.matching'));
});

test('module-disabled settings and integration leaf never appear in search', () => {
  const healthOff = state({
    modules: { running: true, fasting: true, health: false, recovery: true },
  });
  const health = searchSettings(healthOff, 'health connect');
  assert.ok(!health.some((result) => result.kind === 'page' && result.context === 'connections.integrations'));
  assert.ok(!health.some((result) => result.context === 'healthConnect.stepGoal'));
  assert.ok(!health.some((result) => result.context === 'healthConnect.syncFields'));
  assert.ok(!health.some((result) => ['connections.garmin', 'connections.health-connect', 'connections.matching'].includes(result.context)));
  assert.ok(health.some((result) => result.context === 'modules.health'), 'the module switch stays reachable');

  const runningOff = state({
    modules: { running: false, fasting: true, health: true, recovery: true },
  });
  const pace = searchSettings(runningOff, 'threshold pace');
  assert.ok(!pace.some((result) => result.context === 'thresholdPaceSeconds'));
  assert.ok(pace.some((result) => result.kind === 'page' && result.context === 'once.units'), 'Units stays available');
});

test('long leaf labels and summaries are carried as plain metadata for escaping', () => {
  const long = 'A very long custom title';
  const odd = state({ name: `${long} <script>` });
  const results = searchSettings(odd, 'profile');
  assert.equal(results[0]?.kind, 'page');
  assert.equal(results[0]?.context, 'profile');
  for (const result of results) {
    assert.equal(typeof result.label, 'string');
    assert.equal(typeof result.summary, 'string');
  }
  assert.ok(settingsPageById('data.backup'));
});

test('search synonyms, category labels and live value previews stay truthful', () => {
  const dark = searchSettings(state({ theme: 'dark' }), 'night');
  assert.ok(dark.some((result) => result.context === 'theme'), 'night finds the theme setting');
  const text = searchSettings(state(), 'font size');
  assert.ok(text.some((result) => result.context === 'textSize'), 'font size finds text size');
  const lock = searchSettings(state(), 'lockscreen');
  assert.ok(lock.some((result) => result.context === 'activeWorkoutNotification'), 'lockscreen finds active notification');
  const privacy = searchSettings(state(), 'data privacy');
  assert.equal(privacy[0]?.context, 'data.backup', 'category label finds its leaf');
  const appearance = searchSettings(state(), 'appearance');
  assert.ok(appearance.some((result) => result.kind === 'page' && result.context === 'once.look'));
  const rest = searchSettings(state({ restPeriods: { warmup: 45, compound: 135, accessory: 120, isolation: 90 } }), 'rest');
  assert.equal(rest.find((result) => result.context === 'restPeriods')?.value, 'Custom · 2:15 compound');
  const reminders = searchSettings(state(), 'reminders');
  assert.match(reminders.find((result) => result.context === 'training.reminders')?.value || '', /Active notification On/);
  const frequency = searchSettings(state({ weeklyFrequency: 'some' }), 'training days');
  assert.equal(frequency.find((result) => result.context === 'weeklyFrequency')?.value, '3–4 days / week');
  const layout = searchSettings(state({ ui: { home: { hidden: ['bodyweight'], order: [] } } }), 'home layout');
  assert.match(layout.find((result) => result.context === 'ui')?.value || '', /Customized/);
  assert.ok(searchSettings(state(), 'kg').every((result) => result.context !== 'window'));
});

test('legacy Watches and AI Coach routes resolve as redirects, not category leaves', () => {
  assert.deepEqual(
    SETTINGS_PAGES.map((page) => page.id).sort(),
    ['about', 'appearance', 'connections.diagnostics', 'connections.integrations', 'data.backup', 'once.equipment', 'once.look', 'once.modules', 'once.units', 'training.progression', 'training.reminders', 'training.schedule', 'training.timers', 'training.workout'],
  );
  assert.equal(settingsCategoryForPage('connections.watches'), null);
  assert.equal(settingsCategoryForPage('connections.coach'), null);
});
