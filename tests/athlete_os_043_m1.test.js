// @ts-check
// 0.43.0 M1 — personalisation, backgrounds, dashboard presets, density, icons and lifecycle.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  STUDIO3_ICONS, STUDIO3_DENSITIES, STUDIO3_SEASON_ICON,
  defaultStudio3Prefs, normalizeStudio3Prefs, applyStudio3Tokens,
  seasonalAppIconForDate, effectiveSeasonalAppIcon, isSeasonWindow,
} from '../js/theme/tokens.studio3.js';
import {
  BACKGROUND_LIMITS, normalizeBackgroundMeta, normalizeBackgroundPrefs, validateBackgroundFile,
  optimizeBackgroundImage, validateBackgroundPack, missingBackgroundItems, newBackgroundId,
  buildBackgroundPack, saveBackgroundBlob, getBackgroundBlob, deleteBackgroundBlob, listBackgroundBlobIds,
  clearAppearanceDatabase, describeBackgroundStorageError,
} from '../js/appearance/backgrounds.js';
import { createSettingsStore } from '../js/settings/store.js';
import {
  HOME_CARDS, HOME_QUICK_ACTIONS, HOME_PRESET_LIMIT,
  normalizeUi, homeCardSize, homeShowGreeting, homeQuickActionPrefs, homeQuickActions,
  setHomeCardSize, setHomeShowGreeting, moveQuickAction, setQuickActionVisible, resetQuickActions,
  homePresets, saveHomePreset, applyHomePreset, duplicateHomePreset, renameHomePreset,
  deleteHomePreset, undoHomeLayout, snapshotHomeLayout, applyHomeLayoutSnapshot, resetSurface,
} from '../js/ui/customize.js';
import { settingsPageForRoute, settingsEntry } from '../js/settings/registry.js';
import { settingsRouteFromHash } from '../js/settings/route.js';
import { searchSettings } from '../js/settings/search.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { migrateState, CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { stripDeviceLocalForExport } from '../js/portability/export-sanitize.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TINY_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0xff, 0xd9]);
const TINY_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const b64 = (buf) => Buffer.from(buf).toString('base64');

function meta(overrides = {}) {
  return normalizeBackgroundMeta({
    id: 'bg_testridge01', name: 'Ridge', width: 1600, height: 900, bytes: 400_000,
    createdAt: '2027-01-02T00:00:00.000Z', ...overrides,
  });
}

function validPack() {
  const item = meta();
  const prefs = normalizeBackgroundPrefs({
    activeId: item.id, dim: 60, blur: 4, focusX: 25, focusY: 70, zoom: 130, scope: 'dashboard',
    items: [item],
  });
  return {
    format: 'openhybrid-appearance-pack', version: 1, exportedAt: '2027-01-02T00:00:00.000Z', includesBlobs: true,
    prefs, items: [{ meta: item, type: 'image/jpeg', dataBase64: b64(TINY_JPEG) }],
  };
}

test('M1 appearance prefs are additive, bounded and keep v24 shape when absent', () => {
  assert.equal(STUDIO3_ICONS.length, 12);
  assert.deepEqual(STUDIO3_ICONS.slice(-3).map((i) => i.id), ['newyear', 'easter', 'birthday']);
  assert.deepEqual(STUDIO3_DENSITIES.map((d) => d.id), ['comfortable', 'compact']);
  const d = defaultStudio3Prefs();
  assert.equal(d.appearance.density, 'comfortable');
  assert.equal(d.season.iconAuto, false);
  assert.equal(d.backgrounds.activeId, '');
  assert.deepEqual(d.backgrounds.items, []);
  assert.equal(d.backgrounds.scope, 'home');
  assert.equal(CURRENT_SCHEMA_VERSION, 24, 'M1 additive preferences do not require a schema bump');

  const hostile = normalizeStudio3Prefs({
    appearance: { density: 'tiny', mode: 'dark' },
    season: { iconAuto: 'yes', mode: 'auto', theme: 'christmas' },
    backgrounds: {
      activeId: 'bg_missing999', dim: 500, blur: -4, focusX: 999, focusY: 'x', zoom: 999, scope: 'toaster',
      items: [
        { id: 'bad id', name: 'x', width: 10, height: 10, bytes: 100, createdAt: 'bad' },
        { id: 'bg_aaaaaa11', name: '  First   image  ', width: 3200, height: 1800, bytes: 900000, createdAt: '2027-01-02T00:00:00Z' },
        { id: 'bg_aaaaaa11', name: 'duplicate', width: 500, height: 500, bytes: 500, createdAt: '2027-01-02T00:00:00Z' },
        { id: 'bg_bbbbbb22', name: 'Second', width: 900, height: 600, bytes: 250000, createdAt: '2027-01-02T00:00:00Z' },
        { id: 'bg_cccccc33', name: 'Third', width: 900, height: 600, bytes: 250000, createdAt: '2027-01-02T00:00:00Z' },
        { id: 'bg_dddddd44', name: 'Fourth dropped', width: 900, height: 600, bytes: 250000, createdAt: '2027-01-02T00:00:00Z' },
      ],
    },
  });
  assert.equal(hostile.appearance.mode, 'dark');
  assert.equal(hostile.appearance.density, 'comfortable');
  assert.equal(hostile.season.iconAuto, false);
  assert.equal(hostile.backgrounds.items.length, BACKGROUND_LIMITS.maxItems);
  assert.deepEqual(hostile.backgrounds.items.map((i) => i.id), ['bg_aaaaaa11', 'bg_bbbbbb22', 'bg_cccccc33']);
  assert.equal(hostile.backgrounds.items[0].name, 'First image');
  assert.equal(hostile.backgrounds.items[0].width, 3200);
  assert.equal(hostile.backgrounds.activeId, '', 'active id absent from the kept list is cleared');
  assert.equal(hostile.backgrounds.dim, 85);
  assert.equal(hostile.backgrounds.blur, 0);
  assert.equal(hostile.backgrounds.focusX, 100);
  assert.equal(hostile.backgrounds.focusY, 50);
  assert.equal(hostile.backgrounds.zoom, 200);
  assert.equal(hostile.backgrounds.scope, 'home');
  const validActive = normalizeBackgroundPrefs({ activeId: 'bg_bbbbbb22', items: hostile.backgrounds.items });
  assert.equal(validActive.activeId, 'bg_bbbbbb22');
  assert.equal(normalizeBackgroundMeta({ id: 'bg_x', width: 10, height: 10, bytes: 1 }), null);
  assert.match(newBackgroundId(), /^bg_[a-z0-9]{6,24}$/);
});

test('background image validation, optimiser bounds and metadata removal path', async () => {
  assert.equal(validateBackgroundFile({ type: 'image/svg+xml', size: 100 }).ok, false);
  assert.equal(validateBackgroundFile({ type: 'image/jpeg', size: BACKGROUND_LIMITS.maxInputBytes + 1 }).ok, false);
  assert.equal(validateBackgroundFile({ type: 'image/jpeg', size: 1000 }).ok, true);
  await assert.rejects(() => optimizeBackgroundImage({ type: 'image/png', size: 1000 }, { decode: async () => ({ width: 0, height: 10 }) }), /dimensions/);
  await assert.rejects(() => optimizeBackgroundImage({ type: 'image/jpeg', size: BACKGROUND_LIMITS.maxInputBytes + 1 }), /larger/);

  const drawn = [];
  const decoded = { width: 2400, height: 1200, closed: false, close() { this.closed = true; } };
  let outputSize = 200_000;
  const makeCanvas = (w, h) => ({
    width: w, height: h,
    getContext: () => ({ fillStyle: '', fillRect() {}, drawImage: (_src, x, y, dw, dh) => drawn.push({ w: dw, h: dh }) }),
    toBlob: (cb, type, quality) => { drawn.push({ type, quality }); cb(new Blob([new Uint8Array(outputSize)], { type })); },
  });
  const result = await optimizeBackgroundImage(
    { type: 'image/jpeg', size: 1000 },
    { decode: async () => decoded, createCanvas: makeCanvas },
  );
  assert.equal(result.width, 1920, 'longest edge bounded to 1920');
  assert.equal(result.height, 960);
  assert.equal(result.type, 'image/jpeg');
  assert.ok(result.blob.size <= BACKGROUND_LIMITS.maxOutputBytes);
  assert.equal(decoded.closed, true, 'decoded bitmap released');
  // Retry reduces quality/scale when the first encoding is too large.
  drawn.length = 0;
  outputSize = BACKGROUND_LIMITS.maxOutputBytes + 1;
  let calls = 0;
  const retryCanvas = (w, h) => ({
    width: w, height: h,
    getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }),
    toBlob: (cb, type, quality) => {
      calls += 1;
      const size = calls < 3 ? BACKGROUND_LIMITS.maxOutputBytes + 1 : 120_000;
      cb(new Blob([new Uint8Array(size)], { type }));
    },
  });
  const retried = await optimizeBackgroundImage(
    { type: 'image/webp', size: 2000 },
    { decode: async () => ({ width: 1000, height: 1000, close() {} }), createCanvas: retryCanvas, type: 'image/webp' },
  );
  assert.ok(calls >= 3, 'encoder retries lower quality/scale');
  assert.ok(retried.blob.size <= BACKGROUND_LIMITS.maxOutputBytes);
  assert.equal(retried.type, 'image/webp');
});

test('background packs validate strictly and missing resources stay reportable', () => {
  const pack = validPack();
  const validated = validateBackgroundPack(pack);
  assert.equal(validated.ok, true);
  assert.equal(validated.items.length, 1);
  assert.equal(validated.prefs.activeId, 'bg_testridge01');
  assert.equal(validated.items[0].type, 'image/jpeg');
  assert.equal(validateBackgroundPack({ ...pack, format: 'other' }).ok, false);
  assert.equal(validateBackgroundPack({ ...pack, version: 2 }).ok, false);
  assert.equal(validateBackgroundPack({ ...pack, items: 'nope' }).ok, false);
  assert.equal(validateBackgroundPack({ ...pack, items: [{ ...pack.items[0], type: 'image/svg+xml' }] }).ok, false);
  assert.equal(validateBackgroundPack({ ...pack, items: [{ ...pack.items[0], type: 'image/png' }] }).ok, false, 'signature must match declared type');
  assert.equal(validateBackgroundPack({ ...pack, items: [{ ...pack.items[0], dataBase64: 'not-base64!!!' }] }).ok, false);
  const pngPack = { ...pack, items: [{ ...pack.items[0], type: 'image/png', dataBase64: b64(TINY_PNG) }] };
  assert.equal(validateBackgroundPack(pngPack).ok, true);
  // Duplicate metadata ids and extra/unknown metadata entries reject the whole pack.
  assert.equal(validateBackgroundPack({ ...pack, items: [pack.items[0], pack.items[0]] }).ok, false);
  assert.equal(validateBackgroundPack({ ...pack, prefs: { ...pack.prefs, items: [meta({ id: 'bg_other001' })] } }).ok, false);
  // Metadata without matching binary is reported, never silently forgotten.
  const prefs = normalizeBackgroundPrefs({
    activeId: 'bg_aaaaaa11',
    items: [meta(), meta({ id: 'bg_bbbbbb22', name: 'Second' })],
  });
  const missing = missingBackgroundItems(prefs, ['bg_testridge01']);
  assert.deepEqual(missing.map((m) => m.id), ['bg_bbbbbb22']);
  assert.deepEqual(missingBackgroundItems(prefs, new Set(['bg_testridge01', 'bg_bbbbbb22'])), []);
});

test('dashboard layout prefs stay canonical and optional when absent', () => {
  assert.deepEqual(normalizeUi(null).home, { hidden: [], order: HOME_CARDS.map((c) => c.id) });
  const settings = {};
  assert.equal(homeCardSize(settings), 'standard');
  assert.equal(homeShowGreeting(settings), true);
  assert.deepEqual(homeQuickActions(settings).map((a) => a.id), HOME_QUICK_ACTIONS.map((a) => a.id));
  setHomeCardSize(settings, 'compact');
  setHomeShowGreeting(settings, false);
  moveQuickAction(settings, 'logPast', -1);
  setQuickActionVisible(settings, 'checkIn', false);
  const prefs = homeQuickActionPrefs(settings);
  assert.equal(settings.ui.home.cardSize, 'compact');
  assert.equal(settings.ui.home.showGreeting, false);
  assert.equal(prefs.order[prefs.order.length - 2], 'logPast');
  assert.deepEqual(prefs.hidden, ['checkIn']);
  assert.equal(homeQuickActions(settings).length, HOME_QUICK_ACTIONS.length - 1);
  // The last quick action cannot be hidden.
  for (const id of HOME_QUICK_ACTIONS.map((a) => a.id)) setQuickActionVisible(settings, id, false);
  assert.equal(homeQuickActions(settings).length, 1, 'at least one quick action remains');
  resetQuickActions(settings);
  assert.deepEqual(homeQuickActions(settings).map((a) => a.id), HOME_QUICK_ACTIONS.map((a) => a.id));
  // Invalid new fields drop out of normalisation.
  const invalidHome = normalizeUi({ home: { cardSize: 'huge', showGreeting: 'yes', quickActions: { order: ['bogus'], hidden: ['bogus'] } } }).home;
  assert.deepEqual(invalidHome.quickActions, { order: HOME_QUICK_ACTIONS.map((a) => a.id), hidden: [] });
  assert.equal('cardSize' in invalidHome, false);
  assert.equal(normalizeUi({ home: { cardSize: 'huge', showGreeting: 'yes' } }).home.cardSize, undefined);
  assert.equal(normalizeUi({ home: { cardSize: 'huge', showGreeting: 'yes' } }).home.showGreeting, undefined);
  // Reset clears layout additions but preserves saved presets and undo; dense/compact legacy keys clear.
  resetSurface(settings, 'home');
  assert.equal(settings.ui.home.cardSize, undefined);
  assert.equal(settings.ui.home.showGreeting, undefined);
  assert.equal(settings.ui.home.quickActions, undefined);
});

test('dashboard presets: curated layout-only, save/apply/duplicate/rename/delete/undo + background snapshots', () => {
  const settings = {
    ui: { home: { order: HOME_CARDS.map((c) => c.id), hidden: [] } },
    studio3: normalizeStudio3Prefs({
      appearance: { mode: 'dark', accent: 'violet' },
      home: { readinessMode: 'expanded', metrics: ['volume', 'sessions'] },
      backgrounds: normalizeBackgroundPrefs({ activeId: 'bg_aaaaaa11', items: [meta(), meta({ id: 'bg_aaaaaa11', name: 'Active' })] }),
    }),
  };
  const presets = homePresets(settings);
  assert.equal(presets.filter((p) => p.builtin).length, 7);
  assert.deepEqual(presets.filter((p) => p.builtin).map((p) => p.id), ['balanced', 'strength', 'running', 'hybrid', 'conditioning', 'motorsport', 'minimal']);
  assert.ok(presets.every((p) => p.builtin || p.id.startsWith('pre_')));

  const minimal = applyHomePreset(settings, 'minimal');
  assert.equal(minimal.ok, true);
  assert.equal(settings.ui.home.cardSize, 'compact');
  assert.equal(settings.ui.home.showGreeting, false);
  assert.equal(settings.ui.home.activePresetId, 'minimal');
  assert.deepEqual(settings.ui.home.hidden.includes('insight'), true);
  assert.equal(settings.studio3.home.metrics.length, 1);
  assert.equal(settings.studio3.home.readinessMode, 'compact');
  // Layout-only: existing session data, theme mode/accent and background untouched by a built-in preset.
  assert.equal(settings.studio3.appearance.accent, 'violet');
  assert.equal(settings.studio3.backgrounds.activeId, 'bg_aaaaaa11');

  assert.equal(undoHomeLayout(settings).ok, true);
  assert.equal(settings.ui.home.cardSize, undefined);
  assert.equal(settings.ui.home.showGreeting, undefined);
  assert.equal(settings.studio3.home.readinessMode, 'expanded');
  assert.equal(undoHomeLayout(settings).ok, false, 'undo is one level and consumed');
  assert.equal(settings.ui.home.activePresetId, undefined);

  // Apply a non-minimal preset then customise its card size: active preset marker clears.
  assert.equal(applyHomePreset(settings, 'running').ok, true);
  assert.equal(settings.ui.home.activePresetId, 'running');
  setHomeCardSize(settings, 'spacious');
  assert.equal(settings.ui.home.activePresetId, undefined, 'manual layout change clears active preset marker');

  // Save a named preset captures current layout, Studio home display and optional background.
  const saved = saveHomePreset(settings, '  Ridge   focus  ', { id: 'pre_ridgetest' });
  assert.equal(saved.ok, true);
  assert.equal(saved.preset.name, 'Ridge focus');
  assert.equal(settings.ui.home.activePresetId, saved.preset.id);
  assert.equal(saved.preset.layout.backgroundId, 'bg_aaaaaa11');
  assert.equal(saved.preset.layout.cardSize, 'spacious');
  assert.deepEqual(saved.preset.layout.studioHome.metrics, ['duration', 'conditioning', 'sessions', 'volume']);
  assert.equal(saveHomePreset(settings, 'ridge focus').ok, false, 'duplicate names rejected');
  assert.equal(saveHomePreset(settings, '   ').ok, false, 'empty name rejected');

  // A preset with no background restores the theme background when applied.
  assert.equal(applyHomePreset(settings, 'balanced').ok, true);
  // built-in has no backgroundId: background stays; clearing via snapshot proves conditional restore.
  const noBgSnapshot = snapshotHomeLayout(settings);
  noBgSnapshot.backgroundId = '';
  applyHomeLayoutSnapshot(settings, noBgSnapshot, { recordUndo: true, label: 'Clear image' });
  assert.equal(settings.studio3.backgrounds.activeId, '');
  assert.equal(saveHomePreset(settings, 'Plain layout').ok, true);
  const savedWithBg = homePresets(settings).find((p) => p.id === saved.preset.id);
  assert.equal(savedWithBg.layout.backgroundId, 'bg_aaaaaa11');
  assert.equal(applyHomePreset(settings, saved.preset.id).ok, true);
  assert.equal(settings.studio3.backgrounds.activeId, 'bg_aaaaaa11');
  const plain = homePresets(settings).find((p) => p.name === 'Plain layout');
  assert.equal(applyHomePreset(settings, plain.id).ok, true);
  assert.equal(settings.studio3.backgrounds.activeId, '');

  // Duplicate, rename, delete and undo deletion restores the preset list.
  const dup = duplicateHomePreset(settings, saved.preset.id);
  assert.equal(dup.ok, true);
  assert.equal(dup.preset.name, 'Ridge focus copy');
  assert.equal(dup.preset.layout.backgroundId, 'bg_aaaaaa11');
  assert.equal(renameHomePreset(settings, dup.preset.id, 'Travel').ok, true);
  assert.equal(renameHomePreset(settings, dup.preset.id, 'Plain layout').ok, false, 'rename collision rejected');
  assert.equal(renameHomePreset(settings, 'minimal', 'Nope').ok, false, 'built-in cannot be renamed');
  assert.equal(deleteHomePreset(settings, 'minimal').ok, false, 'built-in cannot be deleted');
  assert.equal(deleteHomePreset(settings, dup.preset.id).ok, true);
  assert.equal(homePresets(settings).some((p) => p.name === 'Travel'), false);
  const undone = undoHomeLayout(settings);
  assert.equal(undone.ok, true);
  assert.equal(homePresets(settings).some((p) => p.name === 'Travel'), true, 'undo restores deleted preset');
});

test('M1 data lifecycle: v24 profiles keep navigation, identity, history, active workouts and malformed settings safe', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 24);
  const base = {
    schemaVersion: 24,
    settings: {
      sex: 'female', theme: 'dark', palette: 'slate', onboardingComplete: true,
      ui: {
        home: { order: ['insight', 'recovery', ...HOME_CARDS.map((c) => c.id).filter((id) => !['insight', 'recovery'].includes(id))], hidden: ['bodyweight'] },
        dashboard: { experience: 'next', presentation: { nav: 'four', todayStyle: 'athletic', artwork: true } },
        progress: { hidden: ['endurance'], order: [] },
      },
      studio3: normalizeStudio3Prefs({
        appearance: { mode: 'black', accent: 'custom', customHex: '#12ABEF', density: 'compact' },
        home: { readinessMode: 'expanded', metrics: ['volume', 'sessions'] },
        season: { mode: 'auto', theme: 'christmas', iconAuto: false },
        backgrounds: normalizeBackgroundPrefs({ activeId: 'bg_aaaaaa11', items: [meta(), meta({ id: 'bg_aaaaaa11', name: 'Active' })] }),
        appIcon: 'newyear',
      }),
    },
    activeStrengthSessionKey: '2026-11-30_active',
    weeks: { '1': { lifts: { mon: { 'Bench Press': [{ w: 80, r: 5, c: true }] } }, sessionStatus: { mon: 'in_progress' } } },
    manualActivities: [{ id: 'run_1', date: '2026-11-28', type: 'run', distanceKm: 6 }],
    history: Array.from({ length: 120 }, (_, i) => ({ id: `h${i}`, date: `2026-10-${String((i % 28) + 1).padStart(2, '0')}` })),
  };
  const migrated = migrateState(JSON.parse(JSON.stringify(base)));
  assert.equal(migrated.schemaVersion, 24, 'no schema bump for additive preferences');
  assert.equal(migrated.settings.ui.dashboard.experience, 'next');
  assert.equal(migrated.settings.ui.dashboard.presentation.nav, 'four');
  assert.equal(migrated.settings.studio3.appearance.mode, 'black');
  assert.equal(migrated.settings.studio3.appearance.accent, 'custom');
  assert.equal(migrated.settings.studio3.appearance.density, 'compact');
  assert.equal(migrated.settings.studio3.appIcon, 'newyear');
  assert.equal(migrated.settings.studio3.backgrounds.items.length, 2);
  assert.equal(migrated.activeStrengthSessionKey, '2026-11-30_active');
  assert.equal(migrated.history.length, 120);

  // M1 mutations on top survive serialization and validation without data loss.
  const state = JSON.parse(JSON.stringify(migrated));
  saveHomePreset(state.settings, 'My layout', { id: 'pre_mytest01' });
  applyHomePreset(state.settings, 'balanced');
  applyHomePreset(state.settings, 'pre_mytest01');
  assert.equal(state.settings.ui.home.activePresetId, 'pre_mytest01');
  const roundTripped = JSON.parse(JSON.stringify(state));
  const sanitized = sanitizeImportedStateDetailed(roundTripped);
  assert.equal(sanitized.state.settings.sex, 'female');
  assert.equal(sanitized.state.settings.studio3.appearance.density, 'compact');
  assert.equal(sanitized.state.settings.studio3.backgrounds.items.length, 2);
  assert.equal(sanitized.state.settings.studio3.appearance.accent, 'custom');
  assert.equal(sanitized.state.settings.ui.dashboard.experience, 'next');
  assert.equal(sanitized.state.settings.ui.dashboard.presentation.nav, 'four');
  assert.equal(sanitized.state.settings.ui.home.presets.items.length, 1);
  assert.equal(sanitized.state.activeStrengthSessionKey, '2026-11-30_active');
  assert.equal(sanitized.state.history.length, 120);
  const exported = stripDeviceLocalForExport(roundTripped);
  assert.equal(exported.settings.ui.dashboard, undefined, 'device-local dashboard presentation stays device-local');
  assert.equal(exported.settings.studio3.backgrounds.items.length, 2, 'background metadata is portable but binary is never in state');
  assert.equal(JSON.stringify(exported).includes('data:image'), false);

  // Malformed new settings are repaired, never crash, and unknown preset/background ids drop.
  const malformed = JSON.parse(JSON.stringify(base));
  malformed.settings.ui.home = {
    order: ['weekStrip', 'not-a-card'], hidden: ['bogus'],
    cardSize: 'enormous', showGreeting: 'yes',
    quickActions: { order: ['logPast', 'nope'], hidden: ['nope'] },
    presets: { items: [{ id: 'bad', name: '', layout: {} }, { id: 'pre_okay001', name: 'Okay', layout: { order: ['insight'], hidden: ['nope'] } }] },
    activePresetId: 'pre_okay001',
    undo: { layout: { order: ['bogus'] }, label: 'x', presets: { items: [] } },
  };
  malformed.settings.studio3.backgrounds = { activeId: 'nope', items: [{ id: 'bad' }, meta()], dim: 'loud', scope: 'everywhere' };
  const repaired = sanitizeImportedStateDetailed(malformed).state;
  assert.equal(repaired.settings.ui.home.order[0], 'weekStrip');
  assert.equal(repaired.settings.ui.home.hidden.length, 0);
  assert.equal(repaired.settings.ui.home.presets.items.length, 1);
  assert.equal(repaired.settings.ui.home.presets.items[0].id, 'pre_okay001');
  assert.equal(repaired.settings.ui.home.activePresetId, 'pre_okay001');
  assert.equal(repaired.settings.studio3.backgrounds.items.length, 1);
  assert.equal(repaired.settings.studio3.backgrounds.activeId, '');
  assert.equal(repaired.settings.studio3.backgrounds.dim, 55);
  assert.equal(repaired.settings.studio3.backgrounds.scope, 'home');
  assert.equal(repaired.weeks['1'].lifts.mon['Bench Press'].length, 1);

  // Merge keeps local background metadata and layout rather than adopting incoming device data implicitly.
  const local = JSON.parse(JSON.stringify(state));
  local.settings.ui.home.hidden = ['bodyweight'];
  local.settings.studio3.backgrounds = normalizeBackgroundPrefs({ activeId: 'bg_aaaaaa11', items: [meta({ id: 'bg_aaaaaa11' })] });
  const incoming = JSON.parse(JSON.stringify(state));
  incoming.settings.ui.home.hidden = ['insight'];
  incoming.settings.studio3.backgrounds = normalizeBackgroundPrefs({ activeId: '', items: [meta({ id: 'bg_bbbbbb22', name: 'Other device' })] });
  incoming.settings.name = 'Incoming name';
  const merged = mergeStates(local, incoming).state;
  assert.equal(merged.settings.name, 'Incoming name', 'portable profile fields still merge');
  assert.equal(merged.settings.studio3.backgrounds.activeId, 'bg_aaaaaa11');
  assert.deepEqual(merged.settings.studio3.backgrounds.items.map((i) => i.id), ['bg_aaaaaa11']);
  assert.ok(merged.settings.ui.home.hidden.includes('bodyweight'));
  assert.equal(merged.settings.ui.dashboard.experience, 'next');
});

test('density, personal background scrim and seasonal automatic icons derive safely', () => {
  const props = new Map();
  const root = {
    dataset: {},
    style: {
      colorScheme: '',
      setProperty(k, v) { props.set(k, v); },
      removeProperty(k) { props.delete(k); },
    },
  };
  applyStudio3Tokens(root, normalizeStudio3Prefs({
    appearance: { mode: 'dark', density: 'compact' },
    backgrounds: { dim: 50, scope: 'home' },
  }), { resolvedMode: 'dark', seasonId: null });
  assert.equal(root.dataset.density, 'compact');
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(root.dataset.s3BgScope, 'home');
  assert.match(props.get('--s3-bg-scrim'), /^rgba\(8, 12, 11, 0\.59\)$/);
  const lightProps = new Map();
  const lightRoot = { dataset: {}, style: { colorScheme: '', setProperty(k, v) { lightProps.set(k, v); }, removeProperty(k) {} } };
  applyStudio3Tokens(lightRoot, normalizeStudio3Prefs({ appearance: { mode: 'light' }, backgrounds: { dim: 0 } }), { resolvedMode: 'light' });
  assert.match(lightProps.get('--s3-bg-scrim'), /^rgba\(242, 247, 245, 0\.38\)$/);
  assert.equal(lightRoot.dataset.density, 'comfortable');

  const base = normalizeStudio3Prefs({ appIcon: 'studio', season: { iconAuto: false, birthdayEnabled: true } });
  const state = { settings: { birthDate: '1990-06-15' } };
  assert.equal(seasonalAppIconForDate(base, state, '2026-12-15'), null, 'seasonal icon auto is off by default');
  assert.equal(effectiveSeasonalAppIcon(base, state, '2026-12-15'), 'studio');
  const auto = normalizeStudio3Prefs({ ...base, season: { ...base.season, iconAuto: true, birthdayEnabled: true } });
  assert.equal(seasonalAppIconForDate(auto, state, '2026-12-15'), 'christmas');
  assert.equal(seasonalAppIconForDate(auto, state, '2026-10-28'), 'halloween');
  assert.equal(seasonalAppIconForDate(auto, state, '2027-01-03'), 'newyear');
  assert.equal(seasonalAppIconForDate(auto, state, '2026-06-15'), 'birthday');
  assert.equal(seasonalAppIconForDate(auto, state, '2026-04-05'), 'easter');
  assert.equal(seasonalAppIconForDate(normalizeStudio3Prefs({ ...auto, season: { ...auto.season, birthdayEnabled: false } }), state, '2026-04-05'), 'easter');
  assert.equal(seasonalAppIconForDate(auto, state, '2026-11-30'), null);
  assert.equal(effectiveSeasonalAppIcon(auto, state, '2026-11-30'), 'studio');
  for (const [season, icon] of Object.entries(STUDIO3_SEASON_ICON)) {
    assert.ok(STUDIO3_ICONS.some((entry) => entry.id === icon), `${season} maps to a shipped icon`);
  }
  // Easter window check uses the computus helper; 2026 Good Friday–Easter Monday is 3–6 April.
  assert.equal(isSeasonWindow('easter', '2026-04-03'), true);
  assert.equal(isSeasonWindow('easter', '2026-04-06'), true);
});

test('M1 settings routes, search and Android resources are registered', () => {
  assert.equal(settingsPageForRoute('appearance/backgrounds')?.id, 'appearance.backgrounds');
  assert.equal(settingsRouteFromHash('#/settings/appearance/backgrounds')?.page, 'appearance');
  const entry = settingsEntry('studio3');
  for (const keyword of ['background', 'backgrounds', 'density', 'launcher', 'adaptive icon', 'seasonal automatic icon']) {
    assert.ok(entry.keywords.includes(keyword), `studio3 keywords include ${keyword}`);
  }
  const results = searchSettings({ settings: { studio3: defaultStudio3Prefs() } }, 'backgrounds');
  assert.ok(results.some((r) => r.context === 'appearance.backgrounds'), 'background page is searchable');
  const presetResults = searchSettings({ settings: {} }, 'dashboard presets');
  assert.ok(presetResults.some((r) => r.context === 'appearance.home' || r.context === 'ui'));

  const bridge = readFileSync(path.join(ROOT, 'android/app/src/main/java/app/openhybrid/android/Studio3LauncherIconBridge.kt'), 'utf8');
  const manifest = readFileSync(path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  for (const [id, alias] of [['newyear', 'NewYear'], ['easter', 'Easter'], ['birthday', 'Birthday']]) {
    assert.ok(bridge.includes(`"${id}" to "LauncherIcon${alias}"`), `bridge maps ${id}`);
    assert.ok(manifest.includes(`android:name=".LauncherIcon${alias}"`), `manifest alias ${alias}`);
    const slug = id;
    assert.ok(existsSync(path.join(ROOT, `android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_${slug}.xml`)));
    for (const layer of ['background', 'foreground', 'mono']) {
      const file = path.join(ROOT, `android/app/src/main/res/drawable/ic_launcher_${slug}_${layer}.xml`);
      assert.ok(existsSync(file), `${id} ${layer}`);
      const xml = readFileSync(file, 'utf8');
      assert.doesNotMatch(xml, /<circle\b/, `${id} ${layer} uses VectorDrawable-valid paths instead of SVG circle tags`);
      assert.match(xml, /<vector\b[^>]*android:viewportWidth="108"/, `${id} ${layer} is a valid vector drawable`);
    }
    assert.ok(manifest.includes(`android:icon="@mipmap/ic_launcher_${slug}"`));
  }
  assert.equal((manifest.match(/<activity-alias\s+android:name="\.LauncherIcon/g) || []).length, 12);
});

test('background binary storage round-trips locally and low-storage failures are honest', async () => {
  const id = 'bg_storage01';
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
  await saveBackgroundBlob(id, { blob: new Blob([bytes], { type: 'image/jpeg' }), type: 'image/jpeg', width: 640, height: 400, createdAt: '2027-01-02T00:00:00.000Z' });
  const record = await getBackgroundBlob(id);
  assert.ok(record && record.blob instanceof Blob);
  assert.equal(record.blob.size, bytes.length);
  assert.equal(record.type, 'image/jpeg');
  assert.equal(record.width, 640);
  assert.ok((await listBackgroundBlobIds()).includes(id));
  assert.equal(await getBackgroundBlob('bg_missing99'), null);
  assert.equal(await deleteBackgroundBlob(id), true);
  assert.equal(await getBackgroundBlob(id), null);
  await assert.rejects(() => saveBackgroundBlob('bad id', { blob: new Blob([bytes]) }), /Invalid background identifier/);
  await assert.rejects(() => saveBackgroundBlob('bg_oversize01', { blob: new Blob([new Uint8Array(BACKGROUND_LIMITS.maxOutputBytes + 1)]) }), /size limit/);
  await assert.rejects(() => saveBackgroundBlob('bg_notblob001', { blob: 'nope' }), /Invalid background image data/);
  // A failed write leaves the store usable and prior entries intact.
  await saveBackgroundBlob('bg_prior0001', { blob: new Blob([bytes], { type: 'image/jpeg' }), type: 'image/jpeg', width: 100, height: 100 });
  await assert.rejects(() => saveBackgroundBlob('bg_toobig0001', { blob: new Blob([new Uint8Array(BACKGROUND_LIMITS.maxOutputBytes + 1)]) }));
  assert.ok(await getBackgroundBlob('bg_prior0001'));
  // Quota/storage failure copy and unavailable storage path.
  const quota = Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
  assert.match(describeBackgroundStorageError(quota), /not enough local storage/i);
  assert.match(describeBackgroundStorageError(new Error('blocked')), /could not be saved on this device/i);
  const savedIdb = globalThis.indexedDB;
  try {
    // @ts-ignore test-only removal of the IndexedDB global
    delete globalThis.indexedDB;
    await assert.rejects(() => saveBackgroundBlob('bg_unavail001', { blob: new Blob([bytes]) }), /could not be saved|unavailable/i);
    assert.equal(await getBackgroundBlob('bg_prior0001'), null, 'reads fail closed when IndexedDB is unavailable');
  } finally {
    globalThis.indexedDB = savedIdb;
  }
  assert.ok(await getBackgroundBlob('bg_prior0001'), 'existing local images remain after a storage failure');
  await clearAppearanceDatabase();
});

test('cross-tab settings sync carries new layout/studio3 prefs without dropping siblings', () => {
  const state = {
    settings: {
      theme: 'dark', palette: 'midnight',
      ui: { home: { hidden: ['bodyweight'], order: HOME_CARDS.map((c) => c.id), cardSize: 'compact', showGreeting: false, quickActions: { order: ['weighIn', 'checkIn', 'emptyWorkout', 'logActivity', 'logPast'], hidden: ['logPast'] } }, progress: { hidden: [], order: [] } },
      studio3: normalizeStudio3Prefs({ appearance: { mode: 'dark', accent: 'violet', density: 'compact' }, backgrounds: { activeId: 'bg_prior0001', items: [meta({ id: 'bg_prior0001' })] }, season: { iconAuto: true } }),
    },
  };
  const store = createSettingsStore({ getState: () => state });
  const incoming = JSON.parse(JSON.stringify(state));
  incoming.settings.ui.home.hidden = ['insight'];
  incoming.settings.ui.home.showGreeting = true;
  incoming.settings.studio3.appearance.accent = 'forest';
  incoming.settings.studio3.appearance.density = 'comfortable';
  incoming.settings.studio3.backgrounds.dim = 40;
  incoming.settings.studio3.backgrounds.items.push(meta({ id: 'bg_other002' }));
  incoming.settings.studio3.season.iconAuto = false;
  const changed = store.syncFromRaw(JSON.stringify(incoming), 'storage');
  assert.deepEqual(changed.sort(), ['studio3', 'ui']);
  const synced = normalizeUi(state.settings.ui);
  assert.deepEqual(synced.home.hidden, ['insight']);
  assert.equal(synced.home.showGreeting, true);
  assert.equal(synced.home.cardSize, 'compact');
  assert.deepEqual(synced.progress.hidden, []);
  assert.ok(synced.progress.order.length >= 8, 'Progress siblings survive the cross-tab sync');
  const studio = normalizeStudio3Prefs(state.settings.studio3);
  assert.equal(studio.appearance.accent, 'forest');
  assert.equal(studio.appearance.density, 'comfortable');
  assert.equal(studio.backgrounds.dim, 40);
  assert.equal(studio.backgrounds.items.length, 2);
  assert.equal(studio.season.iconAuto, false);
  // A malformed cross-tab value (wrong type) is rejected without wiping valid prefs.
  const rejected = store.syncFromRaw(JSON.stringify({ settings: { studio3: 'evil', ui: 'evil' } }), 'storage');
  assert.deepEqual(rejected, []);
  assert.equal(normalizeStudio3Prefs(state.settings.studio3).appearance.accent, 'forest');
});

test('M1 production gallery manifest and evidence are present and synthetic-only', () => {
  const dir = path.join(ROOT, 'docs/design/athlete-os-0.43.0/m1/gallery');
  const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.syntheticDataOnly, true);
  assert.equal(manifest.phase, 'M1');
  assert.equal(manifest.captures.length, 18);
  for (const capture of manifest.captures) {
    assert.ok(existsSync(path.join(dir, capture.file)), `missing M1 capture ${capture.file}`);
    assert.ok(capture.title.length > 4 && capture.caption.length > 10);
  }
  assert.ok(existsSync(path.join(dir, 'index.html')));
  const evidence = readFileSync(path.join(ROOT, 'docs/design/athlete-os-0.43.0/M1-PERSONALISATION.md'), 'utf8');
  for (const required of ['HybridAppearanceDB', 'no schema v25 bump', '79 passed, 0 failed', 'Background pack', 'Missing', 'Physical Pixel 8 Pro']) {
    assert.ok(evidence.includes(required), `M1 evidence documents ${required}`);
  }
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '0.43.0');
  assert.equal(pkg.androidVersionCode, 1667);
});
