import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultShareStudioPrefs, normalizeShareStudioPrefs, isCanonicalShareStudioPrefs,
  withSharePreset, applySharePreset, removeSharePreset, mergeShareStudioPrefs, MAX_SHARE_PRESETS,
} from '../js/share/studio-prefs.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { settingsEntry, validateSettingValue } from '../js/settings/registry.js';

test('defaults are fresh, complete, canonical and JSON round-trip safe', () => {
  const a = defaultShareStudioPrefs();
  a.content.logo = false;
  assert.equal(defaultShareStudioPrefs().content.logo, true);
  assert.deepEqual(normalizeShareStudioPrefs(JSON.parse(JSON.stringify(a))), a);
  assert.equal(isCanonicalShareStudioPrefs(a), true);
  assert.equal(isCanonicalShareStudioPrefs(Object.fromEntries(Object.entries(a).reverse())), true);
  assert.equal(validateSettingValue(settingsEntry('shareStudio'), a).ok, true);
});

test('malformed preferences and photos cannot carry arbitrary data into storage', () => {
  const raw = { template: 'unknown', colors: { bg: '#AbC', text: 'url(https://example.test)' },
    content: { logo: false, extra: true }, photo: { zoom: 99, x: -250, dim: null, blur: true, dataUrl: 'data:image/png;base64,abc' },
    exerciseLimit: [], presets: [{ id: 'same', name: 'one', prefs: { photo: { dataUrl: 'private' } } }, { id: 'same', name: 'two' }] };
  const prefs = normalizeShareStudioPrefs(raw);
  assert.equal(prefs.template, 'summary');
  assert.equal(prefs.colors.bg, '#aabbcc');
  assert.equal(prefs.colors.text, defaultShareStudioPrefs().colors.text);
  assert.deepEqual(prefs.photo, { zoom: 3, x: -100, y: 0, dim: 35, blur: 0 });
  assert.equal(prefs.content.logo, false);
  assert.equal('extra' in prefs.content, false);
  assert.equal(prefs.exerciseLimit, 5);
  assert.equal(new Set(prefs.presets.map(p => p.id)).size, 2);
  assert.equal(JSON.stringify(prefs).includes('dataUrl'), false);
  assert.equal(validateSettingValue(settingsEntry('shareStudio'), raw).ok, false);
  const result = sanitizeImportedStateDetailed({ settings: { shareStudio: raw } });
  assert.deepEqual(result.state.settings.shareStudio, prefs);
  assert.equal(result.dropped[0].id, 'shareStudio');
  assert.equal(sanitizeImportedStateDetailed({ settings: { shareStudio: prefs } }).dropped.length, 0);
});

test('preset snapshots are detached, uniquely identified, applied and removed safely', () => {
  const first = withSharePreset({ ...defaultShareStudioPrefs(), aspect: 'story' }, 'Travel', 'preset-1');
  const second = withSharePreset({ ...first.prefs, aspect: 'square' }, 'Travel', 'preset-1');
  assert.equal(first.added, true);
  assert.notEqual(first.preset.id, second.preset.id);
  const saved = applySharePreset(second.prefs, first.preset.id);
  assert.equal(saved.aspect, 'story');
  assert.equal(saved.presets.length, 2);
  assert.equal(removeSharePreset(saved, first.preset.id).presets.length, 1);
  assert.equal(applySharePreset(saved, 'missing'), null);
});

test('backup merge retains different designs sharing a name and a device-local ID, idempotently', () => {
  const local = withSharePreset({ ...defaultShareStudioPrefs(), aspect: 'story' }, 'Workout').prefs;
  const incoming = withSharePreset({ ...defaultShareStudioPrefs(), aspect: 'square' }, 'Workout').prefs;
  const merged = mergeShareStudioPrefs(local, incoming);
  assert.equal(merged.aspect, 'story');
  assert.deepEqual(merged.presets.map(p => p.prefs.aspect), ['story', 'square']);
  assert.deepEqual(mergeShareStudioPrefs(merged, incoming), merged);
  assert.deepEqual(mergeShareStudioPrefs(defaultShareStudioPrefs(), incoming), incoming);
  const state = prefs => ({ currentWeek: '1', weeks: {}, settings: { shareStudio: prefs } });
  assert.deepEqual(mergeStates(state(local), state(incoming)).state.settings.shareStudio, merged);
});

test('preset capacity is enforced and a backup merge reports omissions', () => {
  let local = defaultShareStudioPrefs();
  for (let i = 0; i < MAX_SHARE_PRESETS; i++) local = withSharePreset(local, `Local ${i}`).prefs;
  assert.equal(withSharePreset(local, 'Overflow').added, false);
  const incoming = withSharePreset(defaultShareStudioPrefs(), 'Other').prefs;
  const omitted = [];
  assert.deepEqual(mergeShareStudioPrefs(local, incoming, omitted), local);
  assert.deepEqual(omitted, [incoming.presets[0].id]);
  const state = prefs => ({ currentWeek: '1', weeks: {}, settings: { shareStudio: prefs } });
  const result = mergeStates(state(local), state(incoming));
  assert.ok(result.report.dropped.some(item => item.kind === 'share preset'));
});
