// =============================================================================
// TAP MAP CLASSIFIER (roadmap §24 / N0b)
//
// The rules that turn a crawled tap into a verdict. They are pure, so each one
// is pinned here instead of relying on the crawler's opinion.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  categoryOf,
  duplicateControls,
  expectedDestination,
  isProbeable,
  judgeReturn,
  judgeTap,
  summarise,
} from '../js/navigation/tap-map.js';

test('an action is categorised from the registry, never guessed', () => {
  assert.equal(categoryOf('open-settings'), 'navigate');
  assert.equal(categoryOf('open-bw-sheet'), 'sheet');
  assert.equal(categoryOf('close-bw-sheet'), 'dismiss');
  assert.equal(categoryOf('delete-activity'), 'destructive');
  // Both workout share entries now open the in-app Share Studio sheet; other
  // share entries (PR card, profile, progress…) still leave the app directly.
  assert.equal(categoryOf('share-workout-card'), 'sheet');
  assert.equal(categoryOf('share-activity'), 'sheet');
  assert.equal(categoryOf('share-pr-card'), 'external');
  assert.equal(categoryOf('set-unit'), 'mutate');
  assert.equal(categoryOf('not-a-real-action'), 'unknown');
});

test('only controls that leave the screen are probed', () => {
  assert.equal(isProbeable('open-analytics'), true);
  assert.equal(isProbeable('open-bw-sheet'), true);
  assert.equal(isProbeable('close-bw-sheet'), true);
  assert.equal(isProbeable('set-unit'), false);
  assert.equal(isProbeable('delete-activity'), false);
  assert.equal(isProbeable('share-profile'), false);
});

test('the expected destination resolves attributes, not just the action', () => {
  assert.equal(expectedDestination('open-analytics', { context: 'strength' }), 'progress/strength');
  assert.equal(expectedDestination('open-analytics', {}), 'progress/hub');
  assert.equal(expectedDestination('open-analytics', { context: 'nonsense' }), 'progress/hub');
  assert.equal(expectedDestination('switch-tab', { target: 'program' }), 'plans/home');
  assert.equal(expectedDestination('open-settings-page', { page: 'once.units' }), 'settings/once.units');
  assert.equal(expectedDestination('open-settings-category', { context: 'training' }), 'settings/training');
  assert.equal(categoryOf('open-settings-category'), 'navigate');
  assert.equal(expectedDestination('open-settings', { page: 'once.look' }), 'settings/once.look');
  assert.equal(expectedDestination('open-activities'), 'history/activities');
  assert.equal(categoryOf('open-activities-day'), 'navigate');
  assert.equal(expectedDestination('open-activities-day'), 'history/activities');
  assert.equal(categoryOf('history-calendar-day'), 'sheet');
  assert.equal(expectedDestination('history-calendar-day'), 'history/day');
  assert.equal(categoryOf('edit-activity'), 'sheet');
  assert.equal(expectedDestination('edit-activity'), 'history/edit');
  assert.equal(expectedDestination('set-unit'), null);
});

test('a navigation that lands where it promised is clean', () => {
  const result = judgeTap({
    action: 'open-activities', name: 'History', expected: 'history/activities',
    intent: 'navigate', landed: 'history/activities', before: 'home',
  });
  assert.equal(result.outcome, 'navigated');
  assert.equal(result.code, null);
});

test('a navigation that does nothing is a dead tap', () => {
  const result = judgeTap({
    action: 'open-browse', name: 'Browse', expected: 'plans/browse',
    intent: 'navigate', landed: 'plans/home', before: 'plans/home',
  });
  assert.equal(result.outcome, 'no-op');
  assert.equal(result.code, 'D1');
});

test('a navigation that opens another screen is reported, not excused', () => {
  const result = judgeTap({
    action: 'open-analytics', name: 'Load spiking', expected: 'progress/training-status',
    intent: 'navigate', landed: 'progress/recovery', before: 'home',
  });
  assert.equal(result.outcome, 'redirected');
  assert.equal(result.code, 'D3');
});

test('an alias redirect is recorded as a redirect, not a wrong destination', () => {
  const result = judgeTap({
    action: 'open-analytics', name: 'Streak', expected: 'progress/streak',
    intent: 'navigate', landed: 'progress/weekly-review', before: 'home',
    aliasOf: { destination: 'progress/weekly-review', tab: 'week' },
  });
  assert.equal(result.outcome, 'navigated');
  assert.equal(result.code, null);
});

test('an alias cannot excuse a landing on any other destination', () => {
  const result = judgeTap({
    action: 'open-analytics', name: 'Streak', expected: 'progress/streak',
    intent: 'navigate', landed: 'progress/strength', before: 'home',
    aliasOf: { destination: 'progress/weekly-review', tab: 'week' },
  });
  assert.equal(result.code, 'D3');
});

test('a sheet that opens the wrong overlay is reported', () => {
  const result = judgeTap({
    action: 'open-bw-sheet', name: 'Log weigh-in', expected: 'sheet/weigh-in',
    intent: 'sheet', landed: 'home', before: 'home', openedSheet: 'sheet/measurements',
  });
  assert.equal(result.code, 'D3');
  assert.equal(result.outcome, 'sheet');
});

test('a sheet that opens nothing is a dead tap', () => {
  const result = judgeTap({
    action: 'open-records', name: 'Records', expected: 'sheet/records',
    intent: 'sheet', landed: 'progress/hub', before: 'progress/hub', openedSheet: null,
  });
  assert.equal(result.code, 'D1');
});

test('a dismiss that closes something is clean', () => {
  const result = judgeTap({
    action: 'close-bw-sheet', name: 'Close', expected: null,
    intent: 'dismiss', landed: 'home', before: 'home',
  });
  assert.equal(result.outcome, 'dismissed');
  assert.equal(result.code, null);
});

test('a control with no accessible name is its own defect', () => {
  const result = judgeTap({
    action: 'open-settings', name: '  ', expected: 'settings',
    intent: 'navigate', landed: 'settings', before: 'home',
  });
  assert.equal(result.code, 'D8');
});

test('mutation and outbound controls are inventoried, never probed', () => {
  const result = judgeTap({
    action: 'share-workout-card', name: 'Share', expected: null,
    intent: 'external', landed: 'train/cockpit', before: 'train/cockpit',
  });
  assert.equal(result.outcome, 'declared-not-probed');
  assert.equal(result.code, null);
});

test('closing a sheet must hand back the same screen', () => {
  assert.equal(judgeReturn({ before: 'progress/measures', after: 'progress/measures' }).code, null);
  assert.equal(judgeReturn({ before: 'progress/measures', after: 'about:blank' }).code, 'D4');
  assert.equal(judgeReturn({ before: 'progress/measures', after: 'home' }).code, 'D4');
});

test('two controls for one destination are one too many', () => {
  const duplicates = duplicateControls([
    { action: 'open-activities', name: 'History', role: 'button', width: 44, height: 44, resolution: { destination: 'history/activities' } },
    { action: 'open-activities', name: 'See all', role: 'button', width: 44, height: 44, resolution: { destination: 'history/activities' } },
    { action: 'open-records', name: 'Records', role: 'button', width: 44, height: 44, resolution: { destination: 'sheet/records' } },
  ]);
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].name, 'See all');
});

test('the summary separates probed taps from declared controls', () => {
  const counts = summarise([
    { destination: 'home', action: 'a', name: 'A', intent: 'navigate', expected: 'settings', landed: 'settings', outcome: 'navigated', code: null },
    { destination: 'home', action: 'b', name: 'B', intent: 'navigate', expected: 'plans', landed: 'home', outcome: 'no-op', code: 'D1' },
    { destination: 'home', action: 'c', name: 'C', intent: 'mutate', expected: null, landed: 'home', outcome: 'declared-not-probed', code: null },
    { destination: 'home', action: 'd', name: 'D', intent: 'navigate', expected: null, landed: 'home', outcome: 'unclickable', code: null },
    { destination: 'home', action: 'e', name: 'E', intent: 'navigate', expected: null, landed: 'home', outcome: 'disabled', code: null },
    { destination: 'settings', action: '', name: '', intent: 'origin', expected: 'settings', landed: 'home', outcome: 'origin-unreachable', code: null },
  ]);
  assert.equal(counts.probed, 2);
  assert.equal(counts.declared, 1);
  assert.equal(counts.ok, 1);
  assert.equal(counts.D1, 1);
  assert.equal(counts.disabled, 1);
  assert.equal(counts.unclickable, 1);
  assert.equal(counts.originFailures, 1);
});
