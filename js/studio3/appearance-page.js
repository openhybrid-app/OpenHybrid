// @ts-check
// =============================================================================
// STUDIO 3.0 — Settings → Appearance & Personalisation pages
//
// Renders the additive production Settings surfaces:
//   appearance (overview), appearance/home, appearance/icons, appearance/seasons.
// All state is device-local under appState.settings.studio3 (validated store);
// theme derivation and launcher icon selection never call a network service.
// =============================================================================
import { settingsPage, settingsGroup, settingsRow } from '../settings/components.js';
import { icon } from '../ui/icons.js';
import { showToast } from '../toast.js';
import { confirmModal } from '../ui/confirm-modal.js';
import { escapeHtml } from '../util.js';
import {
  STUDIO3_ACCENTS, STUDIO3_APPEARANCE_MODES, STUDIO3_SURFACE_STYLES, STUDIO3_ICONS, STUDIO3_DENSITIES,
  STUDIO3_SEASONS, STUDIO3_HOME_METRICS, accentDefinition,
  normalizeStudio3Prefs, studio3PrefsFromState, normalizeHexColor, seasonDefinition,
  defaultStudio3Prefs, effectiveSeasonalAppIcon,
} from '../theme/tokens.studio3.js';
import {
  homeSectionGroups, moveHomeSection, setHomeSectionVisible, resetSurface, normalizeUi, normalizeDashboardUi, dashboardExperience,
  homePresets, homePresetById, saveHomePreset, applyHomePreset, duplicateHomePreset, renameHomePreset, deleteHomePreset,
  undoHomeLayout, recordHomeUndo, homeCardSize, setHomeCardSize, homeShowGreeting, setHomeShowGreeting,
  homeQuickActions, homeQuickActionPrefs, moveQuickAction, setQuickActionVisible, resetQuickActions,
  HOME_QUICK_ACTIONS, HOME_CARD_SIZES, homePreviewDensity, setHomePreviewDensity,
} from '../ui/customize.js';
import { settingsStore } from '../settings/store.js';
import { appIconSvg, seasonGlyphSvg, STUDIO3_SEASON_ART } from './art.js';
import { updateStudio3Prefs, setStudio3SeasonPreview, studio3PreviewSeason, syncNativeLauncherIconPreference } from './runtime.js';

const PAGE_TITLES = {
  appearance: 'Appearance & Personalisation',
  'appearance.home': 'Customise Home',
  'appearance.icons': 'App icon',
  'appearance.seasons': 'Seasonal themes',
};

const ui = { customOpen: false, hexDraft: '', hexError: '', colorDraft: null, mask: 'squircle', activeTab: 'appearance', presetNameDraft: '', presetFeedback: '', renamingId: '', renameDraft: '' };
let _iconChanging = false;
let _host = null;
let _pageId = 'appearance';
let _store = null;
let _state = null;

function currentState() { return _state || {}; }
function currentPrefs() { return normalizeStudio3Prefs(studio3PrefsFromState(currentState())); }
function fmtLabel(list, id) { return list.find((x) => x.id === id)?.label || id; }

function refresh(focusSelector = '') {
  if (!_host) return;
  renderStudio3AppearancePage(_host, _pageId, currentState(), _store);
  if (focusSelector) requestAnimationFrame(() => _host?.querySelector(focusSelector)?.focus?.({ preventScroll: true }));
}
function commit(updater, focus = '') {
  const next = updateStudio3Prefs(updater);
  if (!next) { showToast('Could not save that appearance preference', true); return; }
  ui.hexDraft = normalizeHexColor(next.appearance.customHex) || '';
  refresh(focus);
}

function nativeIconCapability() {
  const bridge = typeof window !== 'undefined' ? /** @type {any} */ (window).HybridLauncherIconBridge : null;
  if (!bridge || typeof bridge.setIcon !== 'function') return { hasBridge: false, supported: false };
  try {
    const supported = typeof bridge.supported === 'function' ? bridge.supported() === true : true;
    return { hasBridge: true, supported };
  } catch { return { hasBridge: true, supported: false }; }
}

/** Native switch with verification; never reports success unless confirmed. */
function applyNativeLauncherIcon(id) {
  const bridge = /** @type {any} */ (window).HybridLauncherIconBridge;
  if (!bridge || typeof bridge.setIcon !== 'function') return false;
  try {
    if (typeof bridge.supported === 'function' && bridge.supported() !== true) {
      showToast('Launcher icon switching is unavailable on this device; no icon was changed', true);
      return false;
    }
    if (bridge.setIcon(id) !== true) {
      showToast('Could not change the launcher icon; your previous icon is still active', true);
      return false;
    }
    if (typeof bridge.getSelected === 'function' && bridge.getSelected() !== id) {
      showToast('Could not confirm the launcher icon change; the selection was not saved', true);
      return false;
    }
    return true;
  } catch {
    showToast('Could not change the launcher icon; your previous icon is still active', true);
    return false;
  }
}

function dispatchHomeChanged() {
  try { document.dispatchEvent(new CustomEvent('app:dashboard-preference-changed')); } catch { /* non-browser test */ }
  try { document.dispatchEvent(new CustomEvent('appearance:backgrounds-changed')); } catch { /* non-browser test */ }
}

function updateHomeUi(mutator, focus = '', { refreshSurface = true } = {}) {
  const state = currentState();
  if (!state || !state.settings) return false;
  const beforeUi = normalizeUi(state.settings.ui);
  const beforeStudio = normalizeStudio3Prefs(studio3PrefsFromState(state));
  const detached = {
    settings: {
      ...state.settings,
      ui: JSON.parse(JSON.stringify(beforeUi)),
      studio3: JSON.parse(JSON.stringify(beforeStudio)),
    },
  };
  let result;
  try {
    // Mutate detached copies; the validated store must see the real old value
    // so its change detection, save and listeners all fire.
    result = mutator(detached.settings, detached);
  } catch (err) {
    showToast('Could not save that Home layout preference', true);
    return false;
  }
  if (result && typeof result === 'object' && result.ok === false) {
    showToast(result.reason || 'Could not save that Home layout preference', true);
    return false;
  }
  const afterUi = normalizeUi(detached.settings.ui);
  const afterStudio = normalizeStudio3Prefs(studio3PrefsFromState(detached));
  const uiChanged = JSON.stringify(afterUi) !== JSON.stringify(beforeUi);
  const studioChanged = JSON.stringify(afterStudio) !== JSON.stringify(beforeStudio);
  if (!uiChanged && !studioChanged) return false;
  const store = settingsStore();
  const changes = {};
  if (uiChanged) changes.ui = afterUi;
  if (studioChanged) changes.studio3 = afterStudio;
  if (store) {
    try { store.setMany(changes, { save: true, source: 'studio3-home' }); }
    catch { showToast('Could not save that Home layout preference', true); return false; }
  } else {
    if (uiChanged) state.settings.ui = afterUi;
    if (studioChanged) state.settings.studio3 = afterStudio;
  }
  dispatchHomeChanged();
  if (refreshSurface) refresh(focus);
  return true;
}

function segButtons(label, options, selected, attr, ariaRole = 'group') {
  return `<div class="s3-seg" role="${ariaRole}" aria-label="${escapeHtml(label)}">${options.map((o) => `<button type="button" class="s3-seg__btn${o.id === selected ? ' is-selected' : ''}" ${attr}="${escapeHtml(o.id)}" ${ariaRole === 'radiogroup' ? `role="radio" aria-checked="${o.id === selected}"` : `aria-pressed="${o.id === selected}"`}>${escapeHtml(o.label)}</button>`).join('')}</div>`;
}

function brandPreview(prefs) {
  const accent = prefs.appearance.accent === 'custom' ? (normalizeHexColor(prefs.appearance.customHex) || accentDefinition('teal').hex) : accentDefinition(prefs.appearance.accent).hex;
  return `<div class="s3-preview" aria-label="Live appearance preview">
    <div class="s3-preview__bar"><span class="s3-preview__brand"><span class="s3-preview__mark" aria-hidden="true"><i></i><i></i><b></b></span><strong>open<span>Hybrid</span></strong></span><span class="s3-preview__avatar">A</span></div>
    <p class="s3-preview__date">Today's session</p>
    <h2 class="s3-preview__greeting">Good morning, <em>Alex.</em></h2>
    <div class="s3-preview__grid"><div><span>Readiness</span><strong>82</strong><small>Ready</small></div><div><span>Bench e1RM</span><strong>93.3 kg</strong><small>+3.0 kg</small></div></div>
    <button type="button" class="s3-preview__cta" tabindex="-1">${icon('play')}Start workout</button>
    <div class="s3-preview__foot"><span class="s3-chip s3-chip--accent">Selected</span><span class="s3-chip s3-chip--good">Completed</span><span class="s3-chip s3-chip--warn">Attention</span><span class="s3-preview__swatch" style="background:${escapeHtml(accent)}"></span></div>
  </div>`;
}

function appearanceHtml(state, prefs) {
  const ap = prefs.appearance;
  const selectedAccent = accentDefinition(ap.accent);
  const recent = ap.recent || [];
  const modeLabel = fmtLabel(STUDIO3_APPEARANCE_MODES, ap.mode);
  const swatches = STUDIO3_ACCENTS.map((p) => {
    const selected = ap.accent === p.id;
    return `<button type="button" class="s3-swatch${selected ? ' is-selected' : ''}" data-s3-accent="${escapeHtml(p.id)}" aria-pressed="${selected}" aria-label="${escapeHtml(p.name + ' accent' + (selected ? ', selected' : ''))}"><span class="s3-swatch__dot" style="background:${escapeHtml(p.hex)}"><span class="s3-swatch__tick" aria-hidden="true">${selected ? icon('check', { size: 14 }) : ''}</span></span><span class="s3-swatch__name">${escapeHtml(p.name)}</span></button>`;
  }).join('');
  const customSelected = ap.accent === 'custom';
  const customHex = normalizeHexColor(ap.customHex) || '';
  const customSwatch = `<button type="button" class="s3-swatch${customSelected ? ' is-selected' : ''}" data-s3-custom-open="1" aria-pressed="${customSelected}" aria-label="Custom colour${customSelected ? ', selected' : ''}"><span class="s3-swatch__dot s3-swatch__dot--custom"${customSelected && customHex ? ` style="background:${escapeHtml(customHex)}"` : ''}><span class="s3-swatch__tick" aria-hidden="true">${customSelected ? icon('check', { size: 14 }) : ''}</span></span><span class="s3-swatch__name">Custom</span></button>`;
  const customPanel = ui.customOpen ? `<div class="s3-custom" id="s3CustomPanel">
      <div class="s3-custom__top"><strong>Custom colour</strong><span class="s3-chip">${customSelected && customHex ? escapeHtml(customHex) : 'Choose a colour'}</span></div>
      <div class="s3-custom__inputs">
        <label class="s3-field s3-field--picker"><span>Colour picker</span><input type="color" data-s3-color value="${escapeHtml(normalizeHexColor(ui.colorDraft || customHex) || accentDefinition('teal').hex)}" aria-label="Choose custom colour"></label>
        <label class="s3-field"><span>HEX value</span><input type="text" data-s3-hex value="${escapeHtml(ui.hexDraft || customHex)}" placeholder="3DD6B4" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Custom colour HEX value" aria-describedby="s3HexError"></label>
      </div>
      <p class="s3-field-error" id="s3HexError" role="alert" ${ui.hexError ? '' : 'hidden'}>${escapeHtml(ui.hexError || 'Enter a valid 3- or 6-digit HEX colour, for example 3DD6B4 or 3DB.')}</p>
      ${recent.length ? `<div class="s3-recent" aria-label="Recent custom colours"><span>Recent</span>${recent.map((hex) => `<button type="button" class="s3-recent__chip" data-s3-recent="${escapeHtml(hex)}" aria-label="Use recent colour ${escapeHtml(hex)}" style="background:${escapeHtml(hex)}"></button>`).join('')}</div>` : ''}
      <div class="s3-actions"><button type="button" class="s3-btn s3-btn--quiet" data-s3-custom-reset="1">Reset to Teal</button><button type="button" class="s3-btn s3-btn--quiet" data-s3-custom-cancel="1">Cancel</button><button type="button" class="s3-btn s3-btn--primary" data-s3-custom-apply="1" ${normalizeHexColor(ui.hexDraft || customHex) ? '' : 'disabled'}>Apply colour</button></div>
    </div>` : '';
  const dashExperience = dashboardExperience(state?.settings, state);
  const dashControls = segButtons('Dashboard experience', [
    { id: 'classic', label: 'Classic' },
    { id: 'next', label: 'New dashboard' },
  ], dashExperience, 'data-s3-dashboard', 'radiogroup');
  const links = settingsGroup({
    label: 'Personalisation',
    plain: true,
    rows: [
      settingsRow({ label: 'Backgrounds', icon: 'image', tone: 'purple', summary: prefs.backgrounds.activeId ? 'Personal image active · local only' : 'Local images · off', nav: true, action: 'open-settings-page', context: 'appearance.backgrounds' }),
      settingsRow({ label: 'Customise Home', icon: 'sliders', tone: 'blue', summary: 'Presets, cards, quick actions, greeting and readiness', nav: true, action: 'open-settings-page', context: 'appearance.home' }),
      settingsRow({ label: 'Seasonal themes', icon: 'sparkle', tone: 'purple', summary: 'Off by default; optional seasonal personality', nav: true, action: 'open-settings-page', context: 'appearance.seasons' }),
      settingsRow({ label: 'App icon', icon: 'grid', tone: 'teal', summary: `${STUDIO3_ICONS.length} icons · seasonal automatic icon ${prefs.season.iconAuto ? 'on' : 'off'}`, nav: true, action: 'open-settings-page', context: 'appearance.icons' }),
    ],
  });
  return `<div class="s3-page" data-setting-key="studio3">
    <section class="s3-card s3-live" data-setting-anchor="studio3">
      <div class="s3-card__head"><div><p class="s3-eyebrow">Live preview</p><h2>${escapeHtml(selectedAccent.name)} · ${escapeHtml(modeLabel)}</h2></div><span class="s3-chip">${escapeHtml(ap.surfaceStyle === 'tinted' ? 'Tinted surfaces' : 'Neutral surfaces')}</span></div>
      ${brandPreview(prefs)}
      <p class="s3-hint">Your chosen colour is kept exactly as selected; text, buttons and surfaces adapt automatically for readable contrast.</p>
    </section>
    <div class="s3-grid">
      <section class="s3-card"><div class="s3-card__head"><div><h2>Appearance</h2><p class="s3-sub">Choose light, dark, true-black AMOLED, or follow your device.</p></div></div>
        ${segButtons('Appearance mode', STUDIO3_APPEARANCE_MODES, ap.mode, 'data-s3-mode', 'radiogroup')}
        <div class="s3-line"><div><strong>Surface style</strong><small>${ap.surfaceStyle === 'tinted' ? 'A subtle tint of your accent on surfaces' : 'Clean neutral surfaces'}</small></div>${segButtons('Surface style', STUDIO3_SURFACE_STYLES, ap.surfaceStyle, 'data-s3-surface')}</div>
        <div class="s3-line"><div><strong>Density</strong><small>${ap.density === 'compact' ? 'Tighter spacing while keeping 44px touch targets' : 'Comfortable default spacing'}</small></div>${segButtons('Interface density', STUDIO3_DENSITIES, ap.density, 'data-s3-density', 'radiogroup')}</div>
      </section>
      <section class="s3-card"><div class="s3-card__head"><div><h2>Accent colour</h2><p class="s3-sub">${escapeHtml(selectedAccent.name)}${customSelected && customHex ? ' · ' + escapeHtml(customHex) : ''}</p></div><button type="button" class="s3-link" data-s3-custom-open="1">${icon('palette', { size: 16 })}Custom…</button></div>
        <div class="s3-swatches" role="group" aria-label="Accent colour">${swatches}${customSwatch}</div>
        ${customPanel}
        ${recent.length && !ui.customOpen ? `<div class="s3-recent" aria-label="Recent custom colours"><span>Recent</span>${recent.map((hex) => `<button type="button" class="s3-recent__chip" data-s3-custom-open="1" data-s3-recent-open="${escapeHtml(hex)}" aria-label="Edit recent custom colour ${escapeHtml(hex)}" style="background:${escapeHtml(hex)}"></button>`).join('')}</div>` : ''}
      </section>
      <section class="s3-card s3-links"><div class="s3-card__head"><h2>Personalise further</h2></div>${links}
        <div class="s3-line"><div><strong>Dashboard experience</strong><small>New Today + Analytics experience (default for fresh installs); Classic remains available and reversible. Both use the same records, goals and history.</small></div>${dashControls}</div>
        <div class="s3-actions"><button type="button" class="s3-btn s3-btn--quiet" data-s3-appearance-reset="1">${icon('reset', { size: 16 })}Reset appearance defaults</button></div></section>
    </div>
    <p class="s3-hint s3-hint--lock">${icon('lock', { size: 14 })} Appearance preferences stay on this device and work offline.</p>
  </div>`;
}

function homeHtml(state, prefs) {
  const h = prefs.home;
  const metrics = STUDIO3_HOME_METRICS.map((m) => {
    const on = h.metrics.includes(m.id);
    return `<button type="button" class="s3-toggle${on ? ' is-on' : ''}" data-s3-metric="${escapeHtml(m.id)}" aria-pressed="${on}">${escapeHtml(m.label)}</button>`;
  }).join('');
  const groups = homeSectionGroups(state.settings);
  const sections = groups.map((group, idx) => {
    const shown = group.visible;
    const pinned = group.pinned === true;
    const partial = group.hiddenCount > 0 && group.hiddenCount < group.cardIds.length;
    const hint = pinned ? 'Stays directly below Today · show or hide' : `${group.hint}${partial ? ' · partly hidden in Customise Home' : ''}`;
    return `<li class="s3-home-row${shown ? '' : ' is-hidden'}" data-s3-section="${escapeHtml(group.id)}">
      <div class="s3-home-row__copy"><strong>${escapeHtml(group.label)}</strong><small>${escapeHtml(hint)}</small></div>
      <div class="s3-home-row__actions">
        <button type="button" class="s3-iconbtn" data-s3-move="${escapeHtml(group.id)}" data-s3-dir="up" aria-label="Move ${escapeHtml(group.label)} up" ${pinned || idx <= 1 ? 'disabled' : ''}>${icon('chevron-up', { size: 16 })}</button>
        <button type="button" class="s3-iconbtn" data-s3-move="${escapeHtml(group.id)}" data-s3-dir="down" aria-label="Move ${escapeHtml(group.label)} down" ${pinned || idx === groups.length - 1 ? 'disabled' : ''}>${icon('chevron-down', { size: 16 })}</button>
        <label class="s3-switch"><input type="checkbox" data-s3-home-show="${escapeHtml(group.id)}" ${shown ? 'checked' : ''} aria-label="Show ${escapeHtml(group.label)}"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label>
      </div>
    </li>`;
  }).join('');

  // Dashboard presets (layout-only curated layouts + named custom snapshots).
  const uiHome = normalizeUi(state.settings?.ui).home;
  const presets = homePresets(state.settings);
  const builtins = presets.filter((preset) => preset.builtin);
  const custom = presets.filter((preset) => !preset.builtin);
  const activePresetId = uiHome.activePresetId || '';
  const builtinCards = builtins.map((rawPreset) => {
    const preset = /** @type {any} */ (rawPreset);
    const applied = activePresetId === preset.id;
    return `<li class="s3-preset${applied ? ' is-applied' : ''}" data-s3-preset="${escapeHtml(preset.id)}">
      <div class="s3-preset__copy"><strong>${escapeHtml(preset.name)}</strong><small>${escapeHtml(preset.description || '')}</small></div>
      <div class="s3-preset__actions">
        <button type="button" class="s3-btn ${applied ? 's3-btn--quiet' : 's3-btn--primary'}" data-s3-preset-apply="${escapeHtml(preset.id)}" aria-label="Apply ${escapeHtml(preset.name)} layout">${applied ? 'Applied' : 'Apply'}</button>
        <button type="button" class="s3-iconbtn" data-s3-preset-duplicate="${escapeHtml(preset.id)}" aria-label="Duplicate ${escapeHtml(preset.name)} as a saved preset" title="Duplicate">${icon('copy', { size: 16 })}</button>
      </div>
    </li>`;
  }).join('');
  const customCards = custom.map((preset) => {
    if (ui.renamingId === preset.id) {
      return `<li class="s3-preset s3-preset--renaming" data-s3-preset="${escapeHtml(preset.id)}">
        <label class="s3-field"><span>Rename ${escapeHtml(preset.name)}</span><input type="text" data-s3-preset-rename-input value="${escapeHtml(ui.renameDraft || preset.name)}" maxlength="48" autocomplete="off"></label>
        <div class="s3-preset__actions">
          <button type="button" class="s3-btn s3-btn--primary" data-s3-preset-rename-save="${escapeHtml(preset.id)}">Save name</button>
          <button type="button" class="s3-btn s3-btn--quiet" data-s3-preset-rename-cancel="1">Cancel</button>
        </div>
      </li>`;
    }
    const applied = activePresetId === preset.id;
    return `<li class="s3-preset${applied ? ' is-applied' : ''}" data-s3-preset="${escapeHtml(preset.id)}">
      <div class="s3-preset__copy"><strong>${escapeHtml(preset.name)}${applied ? ' <span class="s3-chip s3-chip--accent">Applied</span>' : ''}</strong><small>Saved layout${preset.layout?.backgroundId ? ' · includes a personal background' : ''}</small></div>
      <div class="s3-preset__actions">
        <button type="button" class="s3-btn ${applied ? 's3-btn--quiet' : 's3-btn--primary'}" data-s3-preset-apply="${escapeHtml(preset.id)}" aria-label="Apply ${escapeHtml(preset.name)} layout">${applied ? 'Applied' : 'Apply'}</button>
        <button type="button" class="s3-iconbtn" data-s3-preset-rename="${escapeHtml(preset.id)}" aria-label="Rename ${escapeHtml(preset.name)}" title="Rename">${icon('edit', { size: 16 })}</button>
        <button type="button" class="s3-iconbtn" data-s3-preset-duplicate="${escapeHtml(preset.id)}" aria-label="Duplicate ${escapeHtml(preset.name)}" title="Duplicate">${icon('copy', { size: 16 })}</button>
        <button type="button" class="s3-iconbtn s3-btn--danger" data-s3-preset-delete="${escapeHtml(preset.id)}" aria-label="Delete ${escapeHtml(preset.name)}" title="Delete">${icon('trash', { size: 16 })}</button>
      </div>
    </li>`;
  }).join('');
  const undo = uiHome.undo;
  const undoLabel = undo?.label ? `Undo · ${undo.label}` : 'Undo last change';

  // Layout controls: size/density/greeting/quick actions.
  const cardSize = homeCardSize(state.settings);
  const previewDensity = homePreviewDensity(state.settings);
  const showGreeting = homeShowGreeting(state.settings);
  const quickPrefs = homeQuickActionPrefs(state.settings);
  const quickRows = quickPrefs.order.map((id, idx) => {
    const def = HOME_QUICK_ACTIONS.find((entry) => entry.id === id);
    if (!def) return '';
    const visible = !quickPrefs.hidden.includes(id);
    return `<li class="s3-quick-row${visible ? '' : ' is-hidden'}" data-s3-quick="${escapeHtml(id)}">
      <div class="s3-home-row__copy"><strong>${escapeHtml(def.label)}</strong><small>${visible ? 'Shown in Home quick actions' : 'Hidden (data untouched)'}</small></div>
      <div class="s3-home-row__actions">
        <button type="button" class="s3-iconbtn" data-s3-quick-move="${escapeHtml(id)}" data-s3-dir="up" aria-label="Move ${escapeHtml(def.label)} up" ${idx === 0 ? 'disabled' : ''}>${icon('chevron-up', { size: 16 })}</button>
        <button type="button" class="s3-iconbtn" data-s3-quick-move="${escapeHtml(id)}" data-s3-dir="down" aria-label="Move ${escapeHtml(def.label)} down" ${idx === quickPrefs.order.length - 1 ? 'disabled' : ''}>${icon('chevron-down', { size: 16 })}</button>
        <label class="s3-switch"><input type="checkbox" data-s3-quick-show="${escapeHtml(id)}" ${visible ? 'checked' : ''} aria-label="Show ${escapeHtml(def.label)} quick action"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label>
      </div>
    </li>`;
  }).join('');

  return `<div class="s3-page s3-page--home" data-s3-home-page>
    <section class="s3-card s3-presets" data-s3-presets>
      <div class="s3-card__head"><div><p class="s3-eyebrow">Dashboard presets</p><h2>Starting layouts &amp; saved presets</h2><p class="s3-sub">Presets change Home layout only — cards, quick actions, greeting, density and an optional personal background. Programmes, history, goals and calculations are never changed.</p></div><span class="s3-chip">${builtins.length + custom.length} presets</span></div>
      ${ui.presetFeedback ? `<p class="s3-hint" role="status" data-s3-preset-feedback>${escapeHtml(ui.presetFeedback)}</p>` : ''}
      <p class="s3-toolbar-label">Curated layouts</p>
      <ul class="s3-preset-list">${builtinCards}</ul>
      <div class="s3-preset-save">
        <label class="s3-field"><span>Save current layout as a named preset</span><input type="text" data-s3-preset-name value="${escapeHtml(ui.presetNameDraft || '')}" maxlength="48" placeholder="e.g. Travel week" autocomplete="off"></label>
        <button type="button" class="s3-btn s3-btn--primary" data-s3-preset-save="1">${icon('bookmark', { size: 16 })}Save preset</button>
      </div>
      ${custom.length ? `<p class="s3-toolbar-label">Your saved presets</p><ul class="s3-preset-list">${customCards}</ul>` : '<p class="s3-hint">No saved presets yet. Saving captures the current layout; applying a preset updates the canonical Home layout in one step.</p>'}
      <div class="s3-actions">
        <button type="button" class="s3-btn s3-btn--quiet" data-s3-home-undo="1" ${undo ? '' : 'disabled'}>${icon('reset', { size: 16 })}${escapeHtml(undoLabel)}</button>
        <button type="button" class="s3-btn s3-btn--quiet" data-s3-home-reset="1">${icon('reset', { size: 16 })}Restore recommended defaults</button>
      </div>
      <p class="s3-hint">Undo restores the layout before the last preset, reset or move. Saved presets survive resets; deleting a saved preset can also be undone.</p>
    </section>
    <div class="s3-grid s3-grid--home">
      <section class="s3-card"><div class="s3-card__head"><div><h2>Readiness summary</h2><p class="s3-sub">Compact keeps Start or Resume high on phones.</p></div></div>
        ${segButtons('Readiness summary display', [{ id: 'auto', label: 'Auto' }, { id: 'compact', label: 'Compact' }, { id: 'expanded', label: 'Expanded' }], h.readinessMode, 'data-s3-readiness')}
        <p class="s3-hint">Auto uses compact on phones and expanded on larger screens. Daily readiness stays above Today; detailed recovery remains in Recovery.</p>
        <div class="s3-protected">${icon('lock', { size: 16 })}<span><strong>Daily readiness, Today's workout and active-session recovery</strong><small>Always shown near the top and cannot be hidden or reordered.</small></span></div>
      </section>
      <section class="s3-card"><div class="s3-card__head"><div><h2>Performance metrics</h2><p class="s3-sub">Choose up to four headline metrics.</p></div><span class="s3-chip">${h.metrics.length} / 4</span></div>
        <div class="s3-toggles" role="group" aria-label="Preferred performance metrics">${metrics}</div>
        <p class="s3-hint" role="status" data-s3-home-status></p>
      </section>
      <section class="s3-card s3-home-appearance"><div class="s3-card__head"><div><h2>Card size &amp; greeting</h2><p class="s3-sub">Adjust dashboard cards and the optional greeting without changing any training data.</p></div></div>
        <div class="s3-line"><div><strong>Card size</strong><small>${cardSize === 'compact' ? 'Compact cards fit more on screen' : cardSize === 'spacious' ? 'Spacious cards give each module room' : 'Standard dashboard card sizing'}</small></div>${segButtons('Dashboard card size', HOME_CARD_SIZES, cardSize, 'data-s3-card-size')}</div>
        <div class="s3-line"><div><strong>Home card density</strong><small>${previewDensity === 'compact' ? 'Compact spacing for Classic Home modules' : 'Standard spacing for Classic Home modules'}</small></div>${segButtons('Home card density', [{ id: 'standard', label: 'Standard' }, { id: 'compact', label: 'Compact' }], previewDensity, 'data-s3-preview-density')}</div>
        <div class="s3-line"><div><strong>Greeting</strong><small>${showGreeting ? 'Shows your time-of-day greeting' : 'Shows a neutral “Today” heading instead'}</small></div><label class="s3-switch"><input type="checkbox" data-s3-show-greeting="1" ${showGreeting ? 'checked' : ''} aria-label="Show greeting"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label></div>
      </section>
      <section class="s3-card s3-home-options"><div class="s3-card__head"><div><h2>Home sections</h2><p class="s3-sub">The weekly calendar stays directly below Today. Reorder other sections with buttons — no dragging required.</p></div></div>
        <ul class="s3-home-list">${sections}</ul>
        <p class="s3-hint">These controls share one saved layout with Customise Home, so hiding or moving a module in either place stays in sync. Use Customise Home for the remaining optional modules.</p>
      </section>
      <section class="s3-card s3-home-quick"><div class="s3-card__head"><div><h2>Quick actions</h2><p class="s3-sub">Choose which Home quick actions appear and in what order. Fasting status stays contextual when active.</p></div><span class="s3-chip">${quickPrefs.order.filter((id) => !quickPrefs.hidden.includes(id)).length} shown</span></div>
        <ul class="s3-home-list">${quickRows}</ul>
        <p class="s3-hint" role="status" data-s3-quick-status>At least one quick action stays visible. Reordering uses buttons for keyboard and touch parity.</p>
        <div class="s3-actions"><button type="button" class="s3-btn s3-btn--quiet" data-s3-quick-reset="1">${icon('reset', { size: 16 })}Reset quick actions</button></div>
      </section>
    </div>
  </div>`;
}

function iconHtml(state, prefs) {
  const selected = STUDIO3_ICONS.find((i) => i.id === prefs.appIcon) || STUDIO3_ICONS[0];
  const native = nativeIconCapability();
  const previewOnly = !native.supported;
  const previewLabel = previewOnly ? 'Previewing' : 'Selected';
  const masks = [['circle', 'Circle'], ['squircle', 'Squircle'], ['rounded', 'Rounded'], ['square', 'Square']];
  const choices = STUDIO3_ICONS.map((ic) => {
    const sel = ic.id === selected.id;
    const note = { original: 'OpenHybrid teal signature', studio: 'Warm paper and charcoal', midnight: 'Deep navy contrast', arctic: 'Pale ice and teal', 'signature-teal': 'Rich teal with mint', 'performance-blue': 'Focused blue', stealth: 'Understated monochrome', christmas: 'Pine, cranberry and gold', halloween: 'Near-black, pumpkin and moon', newyear: 'Navy, winter white and gold', easter: 'Lavender, mint and spring', birthday: 'Plum, blush and candlelight' }[ic.id] || '';
    return `<button type="button" class="s3-icon-choice${sel ? ' is-selected' : ''}" data-s3-icon="${escapeHtml(ic.id)}" aria-pressed="${sel}" aria-label="${escapeHtml(ic.name + ' app icon' + (sel ? (previewOnly ? ', previewing' : ', selected') : ''))}"><span class="s3-icon-mask s3-icon-mask--${ui.mask}">${appIconSvg(ic.id)}</span><span class="s3-icon-choice__name">${escapeHtml(ic.name)}</span><span class="s3-icon-choice__note">${escapeHtml(note)}</span>${sel ? `<span class="s3-icon-choice__sel">${icon('check', { size: 12 })}${previewLabel}</span>` : ''}</button>`;
  }).join('');
  const statusChip = previewOnly ? '<span class="s3-chip s3-chip--warn">Preview only</span>' : '<span class="s3-chip">Device-local</span>';
  const heroNote = previewOnly
    ? (native.hasBridge ? 'Launcher icon switching is unavailable on this device; icons are shown as previews only.' : 'This browser or installed PWA cannot change its Home screen icon. Icons are shown as previews only.')
    : 'Choose a launcher icon for this device. It is applied on-device only and never changes with your accent. Seasonal automatic icons are opt-in and off by default.';
  const seasonalAuto = prefs.season.iconAuto === true;
  const effectiveId = effectiveSeasonalAppIcon(prefs, state, new Date());
  const effectiveName = STUDIO3_ICONS.find((ic) => ic.id === effectiveId)?.name || effectiveId;
  const autoNote = seasonalAuto
    ? `On · currently ${effectiveName}${effectiveId !== prefs.appIcon ? ' (seasonal window)' : ''}. Base icon returns outside seasonal windows.`
    : 'Off by default. Your chosen base icon stays until you change it.';
  const footNote = previewOnly
    ? 'Preview only: choosing an icon here does not change a browser or installed PWA Home screen icon. On the Android app, the icon is applied locally on that device.'
    : 'Changing the icon affects this device\'s launcher entry only. Launcher refresh timing varies by device; your training data and settings are not changed.';
  return `<div class="s3-page" data-s3-icon-mode="${previewOnly ? 'preview' : 'native'}">
    <section class="s3-card s3-icon-hero"><div class="s3-icon-hero__preview"><div class="s3-icon-mask s3-icon-mask--${ui.mask} s3-icon-mask--lg">${appIconSvg(selected.id)}</div><div><p class="s3-eyebrow">${previewOnly ? 'Icon preview' : 'Selected icon'}</p><h2>${escapeHtml(selected.name)}</h2><p class="s3-sub">${escapeHtml(heroNote)}</p><div class="s3-chips">${statusChip}<span class="s3-chip">Independent of accent</span></div></div></div>
      <div class="s3-icon-hero__masks"><div><p class="s3-toolbar-label">Preview shape</p><div class="s3-mask-tabs" role="group" aria-label="Launcher shape preview">${masks.map(([id, label]) => `<button type="button" class="s3-mask-tab${ui.mask === id ? ' is-selected' : ''}" data-s3-mask="${id}" aria-pressed="${ui.mask === id}">${label}</button>`).join('')}</div></div><div class="s3-mono"><p class="s3-toolbar-label">Themed icon preview</p><div class="s3-mono__frame">${appIconSvg(selected.id, { mono: true })}</div><p class="s3-hint">On Android 13+, themed icons can tint this single-colour layer to match wallpaper colours.</p></div></div>
    </section>
    <section class="s3-card s3-icon-auto"><div class="s3-card__head"><div><h2>Seasonal automatic icon</h2><p class="s3-sub">Optional and off by default. When enabled, the launcher entry switches to a seasonal icon during its calendar window (Christmas, Halloween, New Year, Easter and your enabled birthday) and returns to your chosen base icon afterwards.</p></div><span class="s3-chip">${seasonalAuto ? 'On' : 'Off'}</span></div>
      <div class="s3-line"><div><strong>Change launcher icon automatically for seasonal windows</strong><small>${escapeHtml(autoNote)}</small></div><label class="s3-switch"><input type="checkbox" data-s3-icon-auto="1" ${seasonalAuto ? 'checked' : ''} aria-label="Seasonal automatic launcher icon"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label></div>
      <p class="s3-hint">${previewOnly ? 'Preview only on this device: no Home screen icon is changed.' : 'Applied on this device only using the same verified icon switch and rollback as manual selection.'}</p>
    </section>
    <section class="s3-card"><div class="s3-card__head"><div><h2>OpenHybrid icon collection</h2><p class="s3-sub">${STUDIO3_ICONS.length} original icons · ${previewOnly ? 'preview selection stays local and does not change a launcher icon' : 'selection is stored on this device only'}</p></div><span class="s3-chip">${STUDIO3_ICONS.length} icons</span></div><div class="s3-icon-grid">${choices}</div><div class="s3-actions"><button type="button" class="s3-btn s3-btn--quiet" data-s3-icon-reset="1">${icon('reset', { size: 16 })}Restore Original icon</button></div></section>
    <p class="s3-hint s3-hint--lock">${icon('info', { size: 14 })}${escapeHtml(footNote)}</p>
  </div>`;
}

function seasonsHtml(state, prefs) {
  const sp = prefs.season;
  const previewId = studio3PreviewSeason();
  const active = previewId || (sp.mode === 'on' ? sp.theme : null);
  const previewSeason = seasonDefinition(previewId || sp.theme) || STUDIO3_SEASONS[0];
  const cards = STUDIO3_SEASONS.map((s) => {
    const sel = sp.theme === s.id;
    const isPreview = previewId === s.id;
    return `<button type="button" class="s3-season-card${sel ? ' is-selected' : ''}${isPreview ? ' is-previewing' : ''}" data-s3-season="${escapeHtml(s.id)}" aria-pressed="${sel}" aria-label="${escapeHtml(s.name + ' seasonal theme' + (sel ? ', selected' : ''))}"><span class="s3-season-card__art" style="background:${escapeHtml(s.accent)};color:${escapeHtml(s.glow)}">${seasonGlyphSvg(s.id, 'ornament')}</span><span class="s3-season-card__body"><strong>${escapeHtml(s.name)}</strong><small>${escapeHtml(s.windowText)}</small></span>${isPreview ? '<span class="s3-chip s3-chip--accent">Preview</span>' : sel ? `<span class="s3-icon-choice__sel">${icon('check', { size: 12 })}</span>` : ''}</button>`;
  }).join('');
  const status = previewId ? `${seasonDefinition(previewId)?.name || previewId} preview` : sp.mode === 'off' ? 'Off' : sp.mode === 'auto' ? 'Automatic' : `${seasonDefinition(sp.theme)?.name || sp.theme} · On`;
  const birthdayRow = state?.settings?.birthDate ? `<div class="s3-line"><div><strong>Birthday celebration</strong><small>Uses your saved birthday locally · never collected for decoration</small></div><label class="s3-switch"><input type="checkbox" data-s3-season-toggle="birthdayEnabled" ${sp.birthdayEnabled ? 'checked' : ''} aria-label="Birthday celebration"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label></div>` : '';
  return `<div class="s3-page">
    <section class="s3-card"><div class="s3-card__head"><div><p class="s3-eyebrow">Current season</p><h2>${escapeHtml(status)}</h2><p class="s3-sub">${escapeHtml(previewSeason.windowText)}</p></div><span class="s3-chip">${sp.mode === 'off' && !previewId ? 'Normal appearance' : sp.mode === 'auto' ? 'Automatic' : 'Seasonal'}</span></div>
      <div class="s3-season-preview" style="--s3-season-accent:${escapeHtml(previewSeason.accent)};--s3-season-secondary:${escapeHtml(previewSeason.secondary)};--s3-season-glow:${escapeHtml(previewSeason.glow)}"><div class="s3-season-preview__deco">${seasonGlyphSvg(previewSeason.id, 'header')}<span class="s3-season-preview__art">${STUDIO3_SEASON_ART[previewSeason.id]?.illustration || ''}</span></div><p class="s3-eyebrow">Preview</p><strong class="s3-season-preview__brand">openHybrid</strong><p class="s3-season-preview__line">Restrained seasonal accents keep your session, charts and controls clear.</p><div class="s3-actions"><span class="s3-chip s3-chip--accent">${escapeHtml(previewSeason.name)}</span><span class="s3-chip">${escapeHtml(sp.intensity === 'festive' ? 'Festive' : 'Subtle')}</span></div></div>
    </section>
    <div class="s3-grid s3-grid--seasons">
      <div class="s3-col"><section class="s3-card"><div class="s3-card__head"><h2>Season</h2></div><div class="s3-season-grid">${cards}</div></section>
        <section class="s3-card"><div class="s3-card__head"><div><h2>Activation</h2><p class="s3-sub">Automatic windows use local device time.</p></div><span class="s3-chip">${sp.mode === 'off' ? 'Off' : sp.mode === 'auto' ? 'Automatic' : 'Always on'}</span></div>${segButtons('Seasonal activation', [{ id: 'off', label: 'Off' }, { id: 'auto', label: 'Automatic' }, { id: 'on', label: 'Always on' }], sp.mode, 'data-s3-season-mode')}<p class="s3-hint">Christmas 1–31 Dec · New Year 1–7 Jan · Halloween 24–31 Oct · Easter Good Friday–Easter Monday. Birthday is optional and only appears when explicitly enabled.</p><div class="s3-actions"><button type="button" class="s3-btn s3-btn--primary" data-s3-season-preview="1">${icon('eye', { size: 16 })}${previewId ? 'Stop preview' : 'Preview'}</button><button type="button" class="s3-btn s3-btn--quiet" data-s3-season-restore="1">${icon('reset', { size: 16 })}Restore normal appearance</button></div></section></div>
      <aside class="s3-card"><div class="s3-card__head"><h2>Controls</h2></div>
        <div class="s3-line"><div><strong>Seasonal accent</strong><small>Temporary; your chosen accent returns afterwards</small></div><label class="s3-switch"><input type="checkbox" data-s3-season-toggle="accentOverride" ${sp.accentOverride ? 'checked' : ''} aria-label="Seasonal accent override"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label></div>
        <div class="s3-line"><div><strong>Decoration amount</strong><small>${sp.intensity === 'festive' ? 'More visible seasonal accents' : 'Restrained seasonal accents'}</small></div>${segButtons('Decoration amount', [{ id: 'subtle', label: 'Subtle' }, { id: 'festive', label: 'Festive' }], sp.intensity, 'data-s3-season-intensity')}</div>
        <div class="s3-line"><div><strong>Seasonal animations</strong><small>Disabled automatically when reduced motion is on</small></div><label class="s3-switch"><input type="checkbox" data-s3-season-toggle="animations" ${sp.animations ? 'checked' : ''} aria-label="Seasonal animations"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label></div>
        <div class="s3-line"><div><strong>Show during workouts</strong><small>Off keeps logging and rest clear</small></div><label class="s3-switch"><input type="checkbox" data-s3-season-toggle="showDuringWorkouts" ${sp.showDuringWorkouts ? 'checked' : ''} aria-label="Show during workouts"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label></div>
        ${birthdayRow}
        <p class="s3-hint s3-hint--lock">${icon('lock', { size: 14 })} Seasonal themes stay local and never change your launcher icon automatically unless you enable Seasonal automatic icon in App icon.</p>
      </aside>
    </div>
  </div>`;
}

function bind(host, pageId, state, prefs) {
  const q = (sel) => host.querySelector(sel);
  const qa = (sel) => [...host.querySelectorAll(sel)];
  const on = (el, ev, fn) => el?.addEventListener(ev, fn);
  qa('[data-s3-dashboard]').forEach((el) => on(el, 'click', () => {
    const mode = el.dataset.s3Dashboard === 'next' ? 'next' : 'classic';
    const state = currentState();
    if (!state?.settings) return;
    const nextUi = normalizeUi(state.settings.ui);
    const dashboard = /** @type {any} */ (normalizeDashboardUi(nextUi.dashboard)) || {};
    dashboard.experience = mode;
    nextUi.dashboard = normalizeDashboardUi(dashboard) || { experience: mode };
    try {
      const store = settingsStore();
      if (store?.get('ui') !== undefined) store.set('ui', nextUi, { save: true, source: 'dashboard-experience' });
      else state.settings.ui = nextUi;
    } catch { showToast('Could not save dashboard experience', true); return; }
    document.dispatchEvent(new CustomEvent('app:dashboard-experience-changed'));
    showToast(mode === 'next' ? 'New dashboard enabled' : 'Classic dashboard restored');
    refresh(`[data-s3-dashboard="${mode}"]`);
  }));
  qa('[data-s3-mode]').forEach((el) => on(el, 'click', () => commit((p) => ({ ...p, appearance: { ...p.appearance, mode: el.dataset.s3Mode } }), `[data-s3-mode="${el.dataset.s3Mode}"]`)));
  qa('[data-s3-surface]').forEach((el) => on(el, 'click', () => commit((p) => ({ ...p, appearance: { ...p.appearance, surfaceStyle: el.dataset.s3Surface } }), `[data-s3-surface="${el.dataset.s3Surface}"]`)));
  qa('[data-s3-density]').forEach((el) => on(el, 'click', () => commit((p) => ({ ...p, appearance: { ...p.appearance, density: el.dataset.s3Density } }), `[data-s3-density="${el.dataset.s3Density}"]`)));
  qa('[data-s3-accent]').forEach((el) => on(el, 'click', () => commit((p) => ({ ...p, appearance: { ...p.appearance, accent: el.dataset.s3Accent } }), `[data-s3-accent="${el.dataset.s3Accent}"]`)));
  qa('[data-s3-custom-open]').forEach((el) => on(el, 'click', () => { ui.customOpen = true; ui.hexDraft = el.dataset.s3RecentOpen || prefs.appearance.customHex || ''; ui.colorDraft = ui.hexDraft || null; ui.hexError = ''; refresh('[data-s3-hex]'); }));
  qa('[data-s3-hex]').forEach((el) => {
    on(el, 'input', () => {
      ui.hexDraft = el.value;
      const norm = normalizeHexColor(el.value);
      const err = q('#s3HexError'); const apply = q('[data-s3-custom-apply]'); const color = q('[data-s3-color]');
      if (norm) { ui.hexError = ''; ui.colorDraft = norm; if (color) color.value = norm; if (apply) apply.disabled = false; if (err) { err.hidden = true; err.textContent = ''; } el.removeAttribute('aria-invalid'); }
      else { ui.hexError = 'Enter a valid 3- or 6-digit HEX colour, for example 3DD6B4 or 3DB.'; if (apply) apply.disabled = true; if (err) { err.hidden = false; err.textContent = ui.hexError; } el.setAttribute('aria-invalid', 'true'); }
    });
  });
  qa('[data-s3-color]').forEach((el) => on(el, 'input', () => { ui.colorDraft = el.value; ui.hexDraft = el.value; const hex = q('[data-s3-hex]'); if (hex) hex.value = el.value; ui.hexError = ''; const err = q('#s3HexError'); if (err) err.hidden = true; const apply = q('[data-s3-custom-apply]'); if (apply) apply.disabled = false; }));
  qa('[data-s3-recent]').forEach((el) => on(el, 'click', () => { ui.hexDraft = el.dataset.s3Recent; ui.colorDraft = ui.hexDraft; const hex = q('[data-s3-hex]'); if (hex) hex.value = ui.hexDraft; const color = q('[data-s3-color]'); if (color) color.value = ui.hexDraft; const apply = q('[data-s3-custom-apply]'); if (apply) apply.disabled = false; const err = q('#s3HexError'); if (err) err.hidden = true; }));
  on(q('[data-s3-custom-apply]'), 'click', () => {
    const hex = normalizeHexColor(ui.hexDraft);
    if (!hex) return;
    commit((p) => ({ ...p, appearance: { ...p.appearance, accent: 'custom', customHex: hex, recent: [hex, ...(p.appearance.recent || []).filter((x) => x.toLowerCase() !== hex.toLowerCase())].slice(0, 8) } }));
    ui.customOpen = false; ui.hexDraft = hex; ui.colorDraft = hex; ui.hexError = '';
    showToast(`Custom accent ${hex} applied`);
  });
  on(q('[data-s3-custom-cancel]'), 'click', () => { ui.customOpen = false; ui.hexError = ''; refresh('[data-s3-custom-open]'); });
  on(q('[data-s3-custom-reset]'), 'click', () => { ui.customOpen = false; ui.hexDraft = ''; ui.colorDraft = null; ui.hexError = ''; commit((p) => ({ ...p, appearance: { ...p.appearance, accent: 'teal' } })); showToast('Accent reset to OpenHybrid Teal'); });
  on(q('[data-s3-appearance-reset]'), 'click', () => { commit((p) => ({ ...p, appearance: { mode: 'system', accent: 'teal', customHex: '', surfaceStyle: 'neutral', density: 'comfortable', recent: [] } })); showToast('Appearance defaults restored'); });
  // Home customisation — grouped controls backed by the canonical ui.home layout.
  qa('[data-s3-readiness]').forEach((el) => on(el, 'click', () => commit((p) => ({ ...p, home: { ...p.home, readinessMode: el.dataset.s3Readiness } }), `[data-s3-readiness="${el.dataset.s3Readiness}"]`)));
  qa('[data-s3-metric]').forEach((el) => on(el, 'click', () => {
    const id = el.dataset.s3Metric; const list = currentPrefs().home.metrics.slice(); const idx = list.indexOf(id);
    const status = q('[data-s3-home-status]');
    if (idx >= 0) { if (list.length <= 1) { if (status) status.textContent = 'Keep at least one performance metric.'; return; } list.splice(idx, 1); }
    else { if (list.length >= 4) { if (status) status.textContent = 'Choose up to four performance metrics.'; return; } list.push(id); }
    commit((p) => ({ ...p, home: { ...p.home, metrics: list } }), `[data-s3-metric="${id}"]`);
    if (status) status.textContent = '';
  }));
  qa('[data-s3-move]').forEach((el) => on(el, 'click', () => {
    const id = el.dataset.s3Move; const dir = el.dataset.s3Dir === 'up' ? -1 : 1;
    if (id === 'week') return;
    updateHomeUi((settings) => moveHomeSection(settings, id, dir), `[data-s3-move="${id}"][data-s3-dir="${dir < 0 ? 'up' : 'down'}"]`);
  }));
  qa('[data-s3-home-show]').forEach((el) => on(el, 'change', () => {
    const id = el.dataset.s3HomeShow;
    updateHomeUi((settings) => setHomeSectionVisible(settings, id, el.checked), `[data-s3-home-show="${id}"]`);
  }));

  // Presets, undo, card size and quick actions (canonical settings.ui.home).
  qa('[data-s3-preset-apply]').forEach((el) => on(el, 'click', () => {
    const id = el.getAttribute('data-s3-preset-apply') || '';
    const preset = homePresetById(currentState().settings, id);
    if (!preset) return;
    const ok = updateHomeUi((settings) => applyHomePreset(settings, id), '[data-s3-preset-apply]');
    if (ok) {
      ui.presetFeedback = `${preset.name} applied.`;
      showToast(`${preset.name} layout applied`);
      refresh(`[data-s3-preset-apply="${id}"]`);
    }
  }));
  const nameInput = q('[data-s3-preset-name]');
  if (nameInput) on(nameInput, 'input', () => { ui.presetNameDraft = /** @type {HTMLInputElement} */ (nameInput).value; });
  on(q('[data-s3-preset-save]'), 'click', () => {
    const input = q('[data-s3-preset-name]');
    const name = input instanceof HTMLInputElement ? input.value : (ui.presetNameDraft || '');
    ui.presetNameDraft = name;
    /** @type {any} */ let saved = null;
    const ok = updateHomeUi((settings) => {
      const result = saveHomePreset(settings, name);
      if (result.ok) saved = result.preset;
      return result;
    }, '[data-s3-preset-save]', { refreshSurface: false });
    if (ok && saved) {
      ui.presetNameDraft = '';
      ui.presetFeedback = `Saved “${saved.name}” from the current layout.`;
      showToast(`Preset saved: ${saved.name}`);
      refresh('[data-s3-preset-name]');
    }
  });
  qa('[data-s3-preset-duplicate]').forEach((el) => on(el, 'click', () => {
    const id = el.getAttribute('data-s3-preset-duplicate') || '';
    /** @type {any} */ let copy = null;
    const ok = updateHomeUi((settings) => {
      const result = duplicateHomePreset(settings, id);
      if (result.ok) copy = result.preset;
      return result;
    }, `[data-s3-preset="${id}"]`);
    if (ok && copy) { ui.presetFeedback = `Duplicated as “${copy.name}”.`; showToast(`Saved preset duplicated: ${copy.name}`); refresh(`[data-s3-preset="${id}"]`); }
  }));
  qa('[data-s3-preset-rename]').forEach((el) => on(el, 'click', () => {
    const id = el.getAttribute('data-s3-preset-rename') || '';
    const preset = homePresetById(currentState().settings, id);
    if (!preset) return;
    ui.renamingId = id; ui.renameDraft = preset.name;
    refresh('[data-s3-preset-rename-input]');
  }));
  const renameInput = q('[data-s3-preset-rename-input]');
  if (renameInput) on(renameInput, 'input', () => { ui.renameDraft = /** @type {HTMLInputElement} */ (renameInput).value; });
  qa('[data-s3-preset-rename-save]').forEach((el) => on(el, 'click', () => {
    const id = el.getAttribute('data-s3-preset-rename-save') || '';
    const input = q('[data-s3-preset-rename-input]');
    const name = input instanceof HTMLInputElement ? input.value : (ui.renameDraft || '');
    const ok = updateHomeUi((settings) => renameHomePreset(settings, id, name), '[data-s3-presets]', { refreshSurface: false });
    if (ok) {
      ui.renamingId = ''; ui.renameDraft = '';
      ui.presetFeedback = `Preset renamed to “${name.trim().slice(0, 48)}”.`;
      showToast('Preset renamed');
      refresh('[data-s3-presets]');
    }
  }));
  qa('[data-s3-preset-rename-cancel]').forEach((el) => on(el, 'click', () => { ui.renamingId = ''; ui.renameDraft = ''; refresh('[data-s3-presets]'); }));
  qa('[data-s3-preset-delete]').forEach((el) => on(el, 'click', async () => {
    const id = el.getAttribute('data-s3-preset-delete') || '';
    const preset = homePresetById(currentState().settings, id);
    if (!preset || preset.builtin) return;
    const confirmed = await confirmModal({
      title: `Delete “${preset.name}”?`,
      message: 'The saved preset is removed. Your current Home layout and training data stay unchanged. Undo restores the preset.',
      confirmLabel: 'Delete preset', cancelLabel: 'Keep preset', danger: true,
    });
    if (!confirmed) return;
    const ok = updateHomeUi((settings) => deleteHomePreset(settings, id), '[data-s3-presets]', { refreshSurface: false });
    if (ok) { ui.presetFeedback = `Deleted “${preset.name}”. Use Undo to restore it.`; showToast(`Preset deleted: ${preset.name}`); refresh('[data-s3-presets]'); }
  }));
  on(q('[data-s3-home-undo]'), 'click', () => {
    /** @type {any} */ let undone = null;
    const ok = updateHomeUi((settings) => {
      const result = undoHomeLayout(settings);
      if (result.ok) undone = result;
      return result;
    }, '[data-s3-home-undo]', { refreshSurface: false });
    if (ok) {
      ui.presetFeedback = undone?.label ? `Undid: ${undone.label}.` : 'Last layout change undone.';
      showToast('Last Home layout change undone');
      refresh('[data-s3-home-undo]');
    }
  });
  qa('[data-s3-card-size]').forEach((el) => on(el, 'click', () => {
    updateHomeUi((settings) => setHomeCardSize(settings, el.getAttribute('data-s3-card-size') || ''), `[data-s3-card-size="${el.getAttribute('data-s3-card-size')}"]`);
  }));
  qa('[data-s3-preview-density]').forEach((el) => on(el, 'click', () => {
    updateHomeUi((settings) => setHomePreviewDensity(settings, el.getAttribute('data-s3-preview-density') || ''), `[data-s3-preview-density="${el.getAttribute('data-s3-preview-density')}"]`);
  }));
  qa('[data-s3-show-greeting]').forEach((el) => on(el, 'change', () => {
    updateHomeUi((settings) => setHomeShowGreeting(settings, /** @type {HTMLInputElement} */ (el).checked), '[data-s3-show-greeting]');
  }));
  qa('[data-s3-quick-move]').forEach((el) => on(el, 'click', () => {
    const id = el.getAttribute('data-s3-quick-move') || '';
    const dir = el.getAttribute('data-s3-dir') === 'up' ? -1 : 1;
    updateHomeUi((settings) => moveQuickAction(settings, id, dir), `[data-s3-quick-move="${id}"][data-s3-dir="${dir < 0 ? 'up' : 'down'}"]`);
  }));
  qa('[data-s3-quick-show]').forEach((el) => on(el, 'change', () => {
    const id = el.getAttribute('data-s3-quick-show') || '';
    const checked = /** @type {HTMLInputElement} */ (el).checked;
    if (!checked) {
      const visible = homeQuickActions(currentState().settings).filter((entry) => entry.id !== id).length;
      if (visible < 1) {
        /** @type {HTMLInputElement} */ (el).checked = true;
        const status = q('[data-s3-quick-status]');
        if (status) status.textContent = 'Keep at least one quick action visible.';
        return;
      }
    }
    updateHomeUi((settings) => setQuickActionVisible(settings, id, checked), `[data-s3-quick-show="${id}"]`);
  }));
  on(q('[data-s3-quick-reset]'), 'click', () => {
    updateHomeUi((settings) => resetQuickActions(settings), '[data-s3-quick-reset]');
  });
  on(q('[data-s3-home-reset]'), 'click', () => {
    let changed = false;
    changed = updateHomeUi((settings) => {
      recordHomeUndo(settings, 'Reset Home layout');
      resetSurface(settings, 'home');
      const currentStudio = normalizeStudio3Prefs(studio3PrefsFromState({ settings }));
      const defaults = defaultStudio3Prefs().home;
      settings.studio3 = normalizeStudio3Prefs({
        ...currentStudio,
        home: { ...currentStudio.home, readinessMode: defaults.readinessMode, metrics: defaults.metrics.slice() },
      });
      return true;
    }, '[data-s3-home-reset]');
    if (changed) {
      ui.presetFeedback = 'Home layout restored to defaults. Undo restores the previous layout.';
      showToast('Home layout defaults restored');
      refresh('[data-s3-home-reset]');
    }
  });

  // Icons — native switching on Android, explicitly preview-only elsewhere.
  qa('[data-s3-mask]').forEach((el) => on(el, 'click', () => { ui.mask = el.dataset.s3Mask; refresh(`[data-s3-mask="${ui.mask}"]`); }));
  qa('[data-s3-icon]').forEach((el) => on(el, 'click', async () => {
    const id = el.dataset.s3Icon; const def = STUDIO3_ICONS.find((i) => i.id === id) || STUDIO3_ICONS[0];
    if (_iconChanging) return;
    const native = nativeIconCapability();
    const previewOnly = !native.supported;
    const prefsNow = currentPrefs();
    if (id === prefsNow.appIcon) { showToast(`${def.name} is already ${previewOnly ? 'previewed' : 'selected'}${prefsNow.season.iconAuto ? ' as the base icon' : ''}`); return; }
    _iconChanging = true;
    try {
      const seasonalOn = prefsNow.season.iconAuto === true;
      const ok = previewOnly
        ? await confirmModal({
            title: `Preview ${def.name} icon?`,
            message: 'This is a preview only. A browser or installed PWA cannot change its Home screen icon; the Android app applies the selected icon on-device only.',
            confirmLabel: 'Preview icon',
            cancelLabel: 'Keep current',
          })
        : await confirmModal({
            title: `Change app icon to ${def.name}?`,
            message: `The launcher icon changes on this device only.${seasonalOn ? ' Seasonal automatic icons are on: a seasonal icon may temporarily override this base icon during its calendar window.' : ''} Launcher refresh timing varies by device; sometimes launcher shortcuts or pinned icons keep the old icon until the launcher refreshes. Your saved training data is not changed. You can restore Original at any time.`,
            confirmLabel: 'Change icon',
            cancelLabel: 'Keep current',
          });
      if (!ok) return;
      if (!previewOnly && !applyNativeLauncherIcon(id)) return;
      commit((p) => ({ ...p, appIcon: id }), `[data-s3-icon="${id}"]`);
      if (!previewOnly && seasonalOn) {
        const effective = effectiveSeasonalAppIcon(currentPrefs(), currentState(), new Date());
        const synced = syncNativeLauncherIconPreference(currentState());
        const effectiveName = STUDIO3_ICONS.find((ic) => ic.id === effective)?.name || effective;
        showToast(effective !== id && synced === effective
          ? `Base icon saved: ${def.name}. Seasonal automatic icon active: ${effectiveName}`
          : `Launcher icon changed on this device: ${def.name}`);
      } else {
        showToast(previewOnly ? `Previewing ${def.name} — launcher icon not changed` : `Launcher icon changed on this device: ${def.name}`);
      }
      refresh(`[data-s3-icon="${id}"]`);
    } finally { _iconChanging = false; }
  }));
  qa('[data-s3-icon-auto]').forEach((el) => on(el, 'change', async () => {
    const want = /** @type {HTMLInputElement} */ (el).checked;
    const native = nativeIconCapability();
    const previewOnly = !native.supported;
    if (want) {
      const next = updateStudio3Prefs((p) => ({ ...p, season: { ...p.season, iconAuto: true } }));
      if (!next) { refresh('[data-s3-icon-auto]'); return; }
      if (!previewOnly) {
        const effective = effectiveSeasonalAppIcon(next, currentState(), new Date());
        const result = syncNativeLauncherIconPreference(currentState());
        const effectiveName = STUDIO3_ICONS.find((ic) => ic.id === effective)?.name || effective;
        if (result === effective) showToast(`Seasonal automatic icons on — active icon: ${effectiveName}`);
        else showToast('Seasonal automatic icons on; the launcher icon could not be changed right now', true);
      } else {
        showToast('Seasonal automatic icons on (preview only — no launcher icon changed)');
      }
      refresh('[data-s3-icon-auto]');
      return;
    }
    const base = currentPrefs().appIcon;
    if (!previewOnly && !applyNativeLauncherIcon(base)) {
      /** @type {HTMLInputElement} */ (el).checked = true;
      return;
    }
    const next = updateStudio3Prefs((p) => ({ ...p, season: { ...p.season, iconAuto: false } }));
    if (!next) { refresh('[data-s3-icon-auto]'); return; }
    showToast(previewOnly ? 'Seasonal automatic icons off (preview only)' : `Seasonal automatic icons off — launcher icon: ${STUDIO3_ICONS.find((ic) => ic.id === base)?.name || base}`);
    refresh('[data-s3-icon-auto]');
  }));
  on(q('[data-s3-icon-reset]'), 'click', async () => {
    if (_iconChanging) return;
    const native = nativeIconCapability();
    const previewOnly = !native.supported;
    const prefsNow = currentPrefs();
    if (prefsNow.appIcon === 'original') { showToast(`Original icon is already ${previewOnly ? 'previewed' : 'selected'}`); return; }
    _iconChanging = true;
    try {
      const ok = previewOnly
        ? await confirmModal({
            title: 'Preview Original icon?',
            message: 'This restores the Original preview only. A browser or installed PWA cannot change its Home screen icon.',
            confirmLabel: 'Preview Original',
            cancelLabel: 'Cancel',
          })
        : await confirmModal({
            title: 'Restore Original app icon?',
            message: `This changes the device-local launcher icon back to Original.${prefsNow.season.iconAuto ? ' Seasonal automatic icons remain on and may apply a seasonal icon during its window.' : ''} Launcher refresh timing varies by device, and shortcuts may update later when your launcher refreshes. Your saved training data is not changed.`,
            confirmLabel: 'Restore Original',
            cancelLabel: 'Cancel',
          });
      if (!ok) return;
      if (!previewOnly && !applyNativeLauncherIcon('original')) return;
      commit((p) => ({ ...p, appIcon: 'original' }), '[data-s3-icon-reset]');
      if (!previewOnly && prefsNow.season.iconAuto) syncNativeLauncherIconPreference(currentState());
      showToast(previewOnly ? 'Original icon preview restored — launcher icon not changed' : 'Launcher icon restored on this device: Original');
      refresh('[data-s3-icon-reset]');
    } finally { _iconChanging = false; }
  });
  // Seasons
  qa('[data-s3-season]').forEach((el) => on(el, 'click', () => { const id = el.dataset.s3Season; commit((p) => ({ ...p, season: { ...p.season, theme: id } }), `[data-s3-season="${id}"]`); if (studio3PreviewSeason()) setStudio3SeasonPreview(id); }));
  qa('[data-s3-season-mode]').forEach((el) => on(el, 'click', () => { const mode = el.dataset.s3SeasonMode; setStudio3SeasonPreview(null); commit((p) => ({ ...p, season: { ...p.season, mode } }), `[data-s3-season-mode="${mode}"]`); showToast(`Seasonal theme: ${mode === 'off' ? 'Off' : mode === 'auto' ? 'Automatic' : 'Always on'}`); }));
  qa('[data-s3-season-intensity]').forEach((el) => on(el, 'click', () => commit((p) => ({ ...p, season: { ...p.season, intensity: el.dataset.s3SeasonIntensity } }), `[data-s3-season-intensity="${el.dataset.s3SeasonIntensity}"]`)));
  on(q('[data-s3-season-preview]'), 'click', () => { const current = studio3PreviewSeason(); const next = current ? null : currentPrefs().season.theme; setStudio3SeasonPreview(next); refresh('[data-s3-season-preview]'); showToast(next ? `${seasonDefinition(next)?.name || next} preview on` : 'Preview stopped'); });
  on(q('[data-s3-season-restore]'), 'click', () => { setStudio3SeasonPreview(null); commit((p) => ({ ...p, season: { ...p.season, mode: 'off' } })); showToast('Normal appearance restored'); });
  qa('[data-s3-season-toggle]').forEach((el) => on(el, 'change', () => {
    const key = el.dataset.s3SeasonToggle;
    if (key === 'birthdayEnabled' && !state?.settings?.birthDate) return;
    commit((p) => ({ ...p, season: { ...p.season, [key]: el.checked } }), `[data-s3-season-toggle="${key}"]`);
  }));
  void q; void qa;
}

/**
 * Render one of the Studio 3 appearance pages into the Settings host.
 * @param {HTMLElement} host
 * @param {string} pageId
 * @param {any} state
 * @param {any} store
 */
export function renderStudio3AppearancePage(host, pageId, state, store) {
  _host = host; _pageId = pageId; _store = store; _state = state;
  syncNativeLauncherIconPreference(state);
  const prefs = normalizeStudio3Prefs(studio3PrefsFromState(state));
  const title = PAGE_TITLES[pageId] || PAGE_TITLES.appearance;
  const isSub = pageId !== 'appearance';
  const backLabel = isSub ? 'Appearance' : 'Settings';
  const content = pageId === 'appearance.home' ? homeHtml(state, prefs) : pageId === 'appearance.icons' ? iconHtml(state, prefs) : pageId === 'appearance.seasons' ? seasonsHtml(state, prefs) : appearanceHtml(state, prefs);
  host.innerHTML = settingsPage({ title, backLabel, backAction: 'back-to-settings', groups: [content] });
  bind(host, pageId, state, prefs);
  const pageEl = host.querySelector('.s-page');
  if (pageEl instanceof HTMLElement) pageEl.dataset.s3Page = pageId;
  return pageEl;
}
