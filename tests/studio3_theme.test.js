// @ts-check
// Studio 3.0 M1/M6 — appearance derivation, compatibility, seasons and import safety.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO3_ACCENTS, STUDIO3_APPEARANCE_MODES, STUDIO3_ICONS, STUDIO3_SEASONS,
  defaultStudio3Prefs, normalizeStudio3Prefs, studio3PrefsFromState, legacySettingsMirror,
  normalizeHexColor, resolveStudio3Mode, deriveStudio3Palette, contrastHex,
  activeSeasonForDate, isSeasonWindow, easterSunday, isBirthdayDate,
} from '../js/theme/tokens.studio3.js';
import { settingsEntry, validateSettingValue } from '../js/settings/registry.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { migrateState, CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('M1 defaults: Follow system, Teal, neutral, seasons off, Original icon', () => {
  const d = defaultStudio3Prefs();
  assert.equal(d.appearance.mode, 'system');
  assert.equal(d.appearance.accent, 'teal');
  assert.equal(d.appearance.surfaceStyle, 'neutral');
  assert.equal(d.season.mode, 'off');
  assert.equal(d.season.theme, 'christmas');
  assert.equal(d.appIcon, 'original');
  assert.equal(STUDIO3_ACCENTS.length, 12);
  assert.equal(STUDIO3_APPEARANCE_MODES.length, 4);
  assert.equal(STUDIO3_ICONS.length, 12);
  assert.equal(STUDIO3_SEASONS.length, 5);
  assert.deepEqual(STUDIO3_APPEARANCE_MODES.map((m) => m.id), ['system', 'light', 'dark', 'black']);
});

test('normalization bounds arbitrary/partial prefs safely without throwing', () => {
  const p = normalizeStudio3Prefs({
    appearance: { mode: 'neon', accent: 'not-a-colour', customHex: '#12zzzz', surfaceStyle: 'glass', recent: ['#FF7F2A', 'bad', '#ff7f2a', '#abc'] },
    home: { readinessMode: 'huge', metrics: ['volume', 'bogus', 'volume', 'running', 'sleep', 'load', 'load', 'bodyweight'], sections: ['recent', 'bogus'], hidden: ['week', 'bogus'] },
    season: { mode: 'sometimes', theme: 'diwali', intensity: 'extreme', animations: 0, showDuringWorkouts: 'yes', birthdayEnabled: 1 },
    appIcon: 'unknown',
  });
  assert.equal(p.appearance.mode, 'system');
  assert.equal(p.appearance.accent, 'teal');
  assert.equal(p.appearance.customHex, '');
  assert.equal(p.appearance.surfaceStyle, 'neutral');
  assert.deepEqual(p.appearance.recent, ['#ff7f2a', '#bbaadd', '#aabbcc']);
  assert.equal(p.home.readinessMode, 'auto');
  assert.ok(p.home.metrics.length <= 4);
  assert.ok(p.home.metrics.includes('volume'));
  assert.equal(new Set(p.home.metrics).size, p.home.metrics.length);
  // Home order/visibility lives in the canonical settings.ui.home arrays, not
  // duplicated inside Studio 3 preferences.
  assert.equal('sections' in p.home, false);
  assert.equal('hidden' in p.home, false);
  assert.equal(p.season.mode, 'off');
  assert.equal(p.season.theme, 'christmas');
  assert.equal(p.season.intensity, 'subtle');
  assert.equal(p.season.animations, true);
  assert.equal(p.season.showDuringWorkouts, false);
  assert.equal(p.appIcon, 'original');
  assert.equal(normalizeStudio3Prefs(null).appearance.mode, 'system');
  assert.equal(normalizeHexColor('#AbC'), '#aabbcc');
  assert.equal(normalizeHexColor('#12345678'), null);
  assert.equal(normalizeHexColor('teal'), null);
});

test('M1 compatibility: existing theme/palette settings map into Studio 3 without rewriting them', () => {
  assert.equal(studio3PrefsFromState({ settings: { theme: 'light', palette: 'slate' } }).appearance.mode, 'light');
  assert.equal(studio3PrefsFromState({ settings: { theme: 'light', palette: 'slate' } }).appearance.accent, 'blue');
  assert.equal(studio3PrefsFromState({ settings: { theme: 'dark', palette: 'forest' } }).appearance.accent, 'forest');
  assert.equal(studio3PrefsFromState({ settings: { theme: 'system', palette: 'ember' } }).appearance.accent, 'sunset');
  assert.equal(studio3PrefsFromState({}).appearance.mode, 'system');
  assert.deepEqual(legacySettingsMirror({ appearance: { mode: 'black', accent: 'custom' } }), { theme: 'dark', palette: 'midnight' });
  assert.deepEqual(legacySettingsMirror({ appearance: { mode: 'light', accent: 'blue' } }), { theme: 'light', palette: 'slate' });
  // Stored Studio 3 prefs win over legacy mirrors.
  const stored = studio3PrefsFromState({ settings: { theme: 'dark', palette: 'slate', studio3: { appearance: { mode: 'black', accent: 'violet' } } } });
  assert.equal(stored.appearance.mode, 'black');
  assert.equal(stored.appearance.accent, 'violet');
  assert.equal(resolveStudio3Mode('system', true), 'dark');
  assert.equal(resolveStudio3Mode('system', false), 'light');
  assert.equal(resolveStudio3Mode('black', false), 'black');
});

test('M1 colour derivation clears AA tokens for arbitrary RGB across modes and surfaces', () => {
  const colours = ['#3dd6b4', '#4da3ff', '#ffffff', '#000000', '#ffff00', '#ff0000', '#00ff00', '#0000ff', '#808080', '#123456'];
  for (const mode of /** @type {const} */ (['light', 'dark', 'black'])) {
    for (const surfaceStyle of /** @type {const} */ (['neutral', 'tinted'])) {
      for (const hex of colours) {
        const p = deriveStudio3Palette(hex, mode, { accentId: 'custom', surfaceStyle });
        const t = p.tokens;
        for (const [a, b] of [
          ['--text', '--surface-1'], ['--text-2', '--surface-1'], ['--text-3', '--surface-2'],
          ['--action-ink', '--action-fill'], ['--accent', '--surface-1'], ['--accent', '--surface-2'],
          ['--success-text', '--surface-1'], ['--warning-text', '--surface-1'], ['--danger-text', '--surface-1'],
        ]) {
          assert.ok(contrastHex(t[a], t[b]) >= 4.5, `${mode}/${surfaceStyle}/${hex}: ${a} on ${b} = ${contrastHex(t[a], t[b]).toFixed(2)}`);
        }
        assert.ok(contrastHex(t['--action-fill'], t['--surface-1']) >= 3, `${mode}/${surfaceStyle}/${hex}: action boundary vs surface`);
        assert.equal(p.meta.original, normalizeHexColor(hex));
      }
    }
  }
  assert.ok(deriveStudio3Palette('#ffffff', 'light', {}).meta.original === '#ffffff');
});

test('M1 named light teal prefers a darker action with white ink; custom colours stay automatic', () => {
  const teal = deriveStudio3Palette('#3dd6b4', 'light', { accentId: 'teal', surfaceStyle: 'neutral' });
  assert.equal(teal.tokens['--action-ink'], '#ffffff');
  assert.ok(contrastHex(teal.tokens['--action-fill'], teal.tokens['--action-ink']) >= 4.5);
  assert.ok(contrastHex(teal.tokens['--action-fill'], teal.tokens['--background'] || teal.tokens['--bg']) >= 3);
  const customWhite = deriveStudio3Palette('#ffffff', 'light', { accentId: 'custom', surfaceStyle: 'neutral' });
  assert.ok(contrastHex(customWhite.tokens['--action-ink'], customWhite.tokens['--action-fill']) >= 4.5);
  // Original choice is preserved separately from derived action/accent tokens.
  assert.equal(customWhite.meta.original, '#ffffff');
});

test('M6 seasonal boundaries, rollover, Easter computus and optional stored birthday', () => {
  assert.equal(isSeasonWindow('christmas', '2026-12-01'), true);
  assert.equal(isSeasonWindow('christmas', '2026-12-31'), true);
  assert.equal(isSeasonWindow('christmas', '2026-11-30'), false);
  assert.equal(isSeasonWindow('christmas', '2027-01-01'), false);
  assert.equal(isSeasonWindow('halloween', '2026-10-24'), true);
  assert.equal(isSeasonWindow('halloween', '2026-10-31'), true);
  assert.equal(isSeasonWindow('halloween', '2026-10-23'), false);
  assert.equal(isSeasonWindow('newyear', '2027-01-01'), true);
  assert.equal(isSeasonWindow('newyear', '2027-01-07'), true);
  assert.equal(isSeasonWindow('newyear', '2027-01-08'), false);
  assert.equal(easterSunday(2026).getMonth(), 3);
  assert.equal(easterSunday(2026).getDate(), 5);
  assert.equal(isSeasonWindow('easter', '2026-04-03'), true);
  assert.equal(isSeasonWindow('easter', '2026-04-06'), true);
  assert.equal(isSeasonWindow('easter', '2026-04-02'), false);
  assert.equal(isSeasonWindow('easter', '2026-04-07'), false);
  assert.equal(isBirthdayDate('2026-06-15', '1990-06-15'), true);
  assert.equal(isBirthdayDate('2026-06-16', '1990-06-15'), false);
  assert.equal(isBirthdayDate('2024-02-29', '1990-02-29'), false);
  const offPrefs = { season: { mode: 'off', theme: 'christmas' } };
  assert.equal(activeSeasonForDate(offPrefs, {}, '2026-12-10'), null);
  const auto = { season: { mode: 'auto', theme: 'christmas', birthdayEnabled: true } };
  assert.equal(activeSeasonForDate(auto, {}, '2026-12-10'), 'christmas');
  assert.equal(activeSeasonForDate(auto, {}, '2026-07-10'), null);
  const autoNy = { season: { mode: 'auto', theme: 'newyear', birthdayEnabled: true } };
  assert.equal(activeSeasonForDate(autoNy, {}, '2027-01-03'), 'newyear');
  assert.equal(activeSeasonForDate({ season: { mode: 'on', theme: 'halloween' } }, {}, '2026-07-10'), 'halloween');
  assert.equal(activeSeasonForDate(auto, { settings: { birthDate: '1990-06-15' } }, '2026-06-15'), 'birthday');
  assert.equal(activeSeasonForDate({ season: { mode: 'auto', theme: 'christmas', birthdayEnabled: false } }, { settings: { birthDate: '1990-06-15' } }, '2026-06-15'), null);
  assert.equal(activeSeasonForDate({ season: { mode: 'auto', theme: 'birthday', birthdayEnabled: true } }, { settings: { birthDate: '1990-06-15' } }, '2026-06-15'), 'birthday');
});

test('M6 registry entry and import/backup validation keep Studio 3 prefs local and bounded', () => {
  const entry = settingsEntry('studio3');
  assert.ok(entry);
  assert.equal(entry.page, 'appearance');
  assert.equal(entry.type, 'object');
  assert.equal(entry.storage, undefined);
  assert.equal(validateSettingValue(entry, {}).ok, true);
  assert.equal(validateSettingValue(entry, 4).ok, false);
  assert.equal(entry.summary({ settings: { studio3: defaultStudio3Prefs() } }).includes('OpenHybrid Teal'), true);

  const raw = { schemaVersion: CURRENT_SCHEMA_VERSION, settings: { sex: 'female', theme: 'light', palette: 'slate', studio3: { appearance: { mode: 'black', accent: 'custom', customHex: '#12ABEF', recent: ['#12abef', 'bad'] }, season: { mode: 'bogus', theme: 'christmas' } } }, weeks: {} };
  raw.settings.studio3.appearance.recent.push('x'.repeat(200));
  const res = sanitizeImportedStateDetailed(JSON.parse(JSON.stringify(raw)));
  assert.equal(res.state.settings.studio3.appearance.customHex, '#12abef');
  assert.equal(res.state.settings.studio3.appearance.mode, 'black');
  assert.equal(res.state.settings.studio3.season.mode, 'off');
  assert.deepEqual(res.state.settings.studio3.appearance.recent, ['#12abef', '#bbaadd']);
  assert.equal(res.state.settings.theme, 'light');
  assert.equal(res.state.settings.palette, 'slate');

  const nonObject = sanitizeImportedStateDetailed({ schemaVersion: CURRENT_SCHEMA_VERSION, settings: { sex: 'male', studio3: 'evil' }, weeks: {} });
  assert.equal(typeof nonObject.state.settings.studio3, 'object');
  assert.equal(nonObject.state.settings.studio3.appearance.mode, 'system');
  assert.ok(nonObject.dropped.some((d) => d.id === 'studio3'));
});

test('M1/migration compatibility: v23 state migrates without schema break and preserves absent Studio 3 prefs fallback', () => {
  const state = { schemaVersion: 23, settings: { sex: 'male', theme: 'light', palette: 'forest', weightUnit: 'kg' }, weeks: {}, currentWeek: '1' };
  const migrated = migrateState(state);
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.settings.theme, 'light');
  assert.equal(migrated.settings.palette, 'forest');
  const prefs = studio3PrefsFromState(migrated);
  assert.equal(prefs.appearance.mode, 'light');
  assert.equal(prefs.appearance.accent, 'forest');
});


test('M6 Android launcher icon aliases, bridge and drawables are present and consistent', () => {
  const manifest = readFileSync(path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  const bridge = readFileSync(path.join(ROOT, 'android/app/src/main/java/app/openhybrid/android/Studio3LauncherIconBridge.kt'), 'utf8');
  const main = readFileSync(path.join(ROOT, 'android/app/src/main/java/app/openhybrid/android/MainActivity.kt'), 'utf8');
  const icons = new Set(STUDIO3_ICONS.map((icon) => icon.id));
  assert.equal(icons.size, 12);
  const aliasNames = {
    original: 'Original', studio: 'Studio', midnight: 'Midnight', arctic: 'Arctic',
    'signature-teal': 'SignatureTeal', 'performance-blue': 'PerformanceBlue', stealth: 'Stealth',
    christmas: 'Christmas', halloween: 'Halloween', newyear: 'NewYear',
    easter: 'Easter', birthday: 'Birthday',
  };
  const aliasBlocks = [...manifest.matchAll(/<activity-alias\s+android:name="\.LauncherIcon(\w+)"([\s\S]*?)<\/activity-alias>/g)];
  assert.equal(aliasBlocks.length, 12, 'exactly twelve launcher aliases, including Original');
  for (const [id, alias] of Object.entries(aliasNames)) {
    assert.ok(bridge.includes(`"${id}" to "LauncherIcon${alias}"`), `bridge maps ${id}`);
    const block = aliasBlocks.find((match) => match[1] === alias);
    assert.ok(block, `manifest declares LauncherIcon${alias}`);
    // MainActivity is the direct target; no extra transparent trampoline activity.
    assert.match(block[2], /android:targetActivity="\.MainActivity"/);
    assert.match(block[2], /<action android:name="android\.intent\.action\.MAIN"/);
    assert.match(block[2], /<category android:name="android\.intent\.category\.LAUNCHER"/);
    assert.match(block[2], /android:exported="true"/);
    assert.equal(/android:enabled="true"/.test(block[2]), id === 'original', `${id} enabled state`);
  }
  assert.equal(manifest.includes('LauncherIconActivity'), false, 'no extra trampoline activity remains');
  assert.equal(existsSync(path.join(ROOT, 'android/app/src/main/java/app/openhybrid/android/LauncherIconActivity.kt')), false);
  assert.match(main, /Studio3LauncherIconBridge\.repair\(this\)/);
  assert.match(main, /addJavascriptInterface\(Studio3LauncherIconBridge\(this@MainActivity\), "HybridLauncherIconBridge"\)/);
  // Discovery must include manifest-disabled aliases; switching must verify and may use atomic API.
  assert.match(bridge, /PackageManager\.MATCH_DISABLED_COMPONENTS/);
  assert.match(bridge, /getComponentEnabledSetting/);
  assert.match(bridge, /setComponentEnabledSettings/);
  assert.match(bridge, /PackageManager\.DONT_KILL_APP/);
  assert.match(bridge, /verifyOnly\(/);
  assert.match(bridge, /restoreSnapshot\(/);
  for (const [id, alias] of Object.entries(aliasNames)) {
    if (id === 'original') continue;
    const slug = id.replace(/-/g, '_');
    const icon = `mipmap-anydpi-v26/ic_launcher_${slug}.xml`;
    assert.ok(existsSync(path.join(ROOT, 'android/app/src/main/res', icon)), `${icon} exists`);
    const adaptive = readFileSync(path.join(ROOT, 'android/app/src/main/res', icon), 'utf8');
    for (const layer of ['background', 'foreground', 'mono']) {
      assert.ok(adaptive.includes(`@drawable/ic_launcher_${slug}_${layer}`), `${icon} ${layer} layer`);
      assert.ok(existsSync(path.join(ROOT, `android/app/src/main/res/drawable/ic_launcher_${slug}_${layer}.xml`)), `drawable ${slug}_${layer}`);
    }
    assert.ok(manifest.includes(`android:icon="@mipmap/ic_launcher_${slug}"`), `alias ${alias} uses ${slug} icon`);
  }
});
