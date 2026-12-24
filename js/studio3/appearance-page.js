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
  STUDIO3_ACCENTS, STUDIO3_APPEARANCE_MODES, STUDIO3_SURFACE_STYLES, STUDIO3_ICONS,
  STUDIO3_SEASONS, STUDIO3_HOME_SECTIONS, STUDIO3_HOME_METRICS, accentDefinition,
  normalizeStudio3Prefs, studio3PrefsFromState, normalizeHexColor, seasonDefinition,
} from '../theme/tokens.studio3.js';
import { appIconSvg, seasonGlyphSvg, STUDIO3_SEASON_ART } from './art.js';
import { updateStudio3Prefs, setStudio3SeasonPreview, studio3PreviewSeason } from './runtime.js';

const PAGE_TITLES = {
  appearance: 'Appearance & Personalisation',
  'appearance.home': 'Customise Home',
  'appearance.icons': 'App icon',
  'appearance.seasons': 'Seasonal themes',
};

const ui = { customOpen: false, hexDraft: '', hexError: '', colorDraft: null, mask: 'squircle', activeTab: 'appearance' };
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

function applyNativeLauncherIcon(id) {
  const bridge = /** @type {any} */ (window).HybridLauncherIconBridge;
  if (!bridge) return true;
  try {
    if (typeof bridge.supported === 'function' && !bridge.supported()) return true;
    if (typeof bridge.setIcon === 'function' && bridge.setIcon(id) === false) { showToast('Could not change the launcher icon on this device', true); return false; }
  } catch { showToast('Could not change the launcher icon on this device', true); return false; }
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
  const links = settingsGroup({
    label: 'Personalisation',
    plain: true,
    rows: [
      settingsRow({ label: 'Customise Home', icon: 'sliders', tone: 'blue', summary: 'Readiness, metrics and optional sections', nav: true, action: 'open-settings-page', context: 'appearance.home' }),
      settingsRow({ label: 'Seasonal themes', icon: 'sparkle', tone: 'purple', summary: 'Off by default; optional seasonal personality', nav: true, action: 'open-settings-page', context: 'appearance.seasons' }),
      settingsRow({ label: 'App icon', icon: 'grid', tone: 'teal', summary: 'Device-local launcher icon · never changed automatically', nav: true, action: 'open-settings-page', context: 'appearance.icons' }),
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
      </section>
      <section class="s3-card"><div class="s3-card__head"><div><h2>Accent colour</h2><p class="s3-sub">${escapeHtml(selectedAccent.name)}${customSelected && customHex ? ' · ' + escapeHtml(customHex) : ''}</p></div><button type="button" class="s3-link" data-s3-custom-open="1">${icon('palette', { size: 16 })}Custom…</button></div>
        <div class="s3-swatches" role="group" aria-label="Accent colour">${swatches}${customSwatch}</div>
        ${customPanel}
        ${recent.length && !ui.customOpen ? `<div class="s3-recent" aria-label="Recent custom colours"><span>Recent</span>${recent.map((hex) => `<button type="button" class="s3-recent__chip" data-s3-custom-open="1" data-s3-recent-open="${escapeHtml(hex)}" aria-label="Edit recent custom colour ${escapeHtml(hex)}" style="background:${escapeHtml(hex)}"></button>`).join('')}</div>` : ''}
      </section>
      <section class="s3-card s3-links"><div class="s3-card__head"><h2>Personalise further</h2></div>${links}<div class="s3-actions"><button type="button" class="s3-btn s3-btn--quiet" data-s3-appearance-reset="1">${icon('reset', { size: 16 })}Reset appearance defaults</button></div></section>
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
  const order = h.sections.slice();
  const sections = order.map((id, idx) => {
    const sec = STUDIO3_HOME_SECTIONS.find((s) => s.id === id);
    if (!sec) return '';
    const shown = !h.hidden.includes(id);
    // The weekly calendar stays directly below Today; only optional modules
    // reorder. It can still be hidden.
    const pinnedPosition = id === 'week';
    return `<li class="s3-home-row${shown ? '' : ' is-hidden'}" data-s3-section="${escapeHtml(id)}">
      <div class="s3-home-row__copy"><strong>${escapeHtml(sec.label)}</strong><small>${escapeHtml(pinnedPosition ? 'Stays below Today · show or hide' : sec.hint)}</small></div>
      <div class="s3-home-row__actions">
        <button type="button" class="s3-iconbtn" data-s3-move="${escapeHtml(id)}" data-s3-dir="up" aria-label="Move ${escapeHtml(sec.label)} up" ${pinnedPosition || idx === 0 ? 'disabled' : ''}>${icon('chevron-up', { size: 16 })}</button>
        <button type="button" class="s3-iconbtn" data-s3-move="${escapeHtml(id)}" data-s3-dir="down" aria-label="Move ${escapeHtml(sec.label)} down" ${pinnedPosition || idx === order.length - 1 ? 'disabled' : ''}>${icon('chevron-down', { size: 16 })}</button>
        <label class="s3-switch"><input type="checkbox" data-s3-home-show="${escapeHtml(id)}" ${shown ? 'checked' : ''} aria-label="Show ${escapeHtml(sec.label)}"><span class="s3-switch__track" aria-hidden="true"><span></span></span></label>
      </div>
    </li>`;
  }).join('');
  return `<div class="s3-page">
    <div class="s3-grid s3-grid--home">
      <section class="s3-card"><div class="s3-card__head"><div><h2>Readiness summary</h2><p class="s3-sub">Compact keeps Start or Resume high on phones.</p></div></div>
        ${segButtons('Readiness summary display', [{ id: 'auto', label: 'Auto' }, { id: 'compact', label: 'Compact' }, { id: 'expanded', label: 'Expanded' }], h.readinessMode, 'data-s3-readiness')}
        <p class="s3-hint">Auto uses compact on phones and expanded on larger screens. Detailed recovery is always available from Recovery.</p>
        <div class="s3-protected">${icon('lock', { size: 16 })}<span><strong>Today's workout and active-session recovery</strong><small>Always shown near the top and cannot be hidden or reordered.</small></span></div>
      </section>
      <section class="s3-card"><div class="s3-card__head"><div><h2>Performance metrics</h2><p class="s3-sub">Choose up to four headline metrics.</p></div><span class="s3-chip">${h.metrics.length} / 4</span></div>
        <div class="s3-toggles" role="group" aria-label="Preferred performance metrics">${metrics}</div>
        <p class="s3-hint" role="status" data-s3-home-status></p>
      </section>
      <section class="s3-card s3-home-options"><div class="s3-card__head"><div><h2>Optional sections</h2><p class="s3-sub">Reorder optional modules with buttons — no dragging required.</p></div></div>
        <ul class="s3-home-list">${sections}</ul>
        <div class="s3-actions"><button type="button" class="s3-btn s3-btn--quiet" data-s3-home-reset="1">${icon('reset', { size: 16 })}Restore recommended defaults</button><button type="button" class="s3-btn s3-btn--primary" data-action="close-settings">${icon('eye', { size: 16 })}Preview Home</button></div>
      </section>
    </div>
  </div>`;
}

function iconHtml(state, prefs) {
  const selected = STUDIO3_ICONS.find((i) => i.id === prefs.appIcon) || STUDIO3_ICONS[0];
  const masks = [['circle', 'Circle'], ['squircle', 'Squircle'], ['rounded', 'Rounded'], ['square', 'Square']];
  const choices = STUDIO3_ICONS.map((ic) => {
    const sel = ic.id === selected.id;
    const note = { original: 'OpenHybrid teal signature', studio: 'Warm paper and charcoal', midnight: 'Deep navy contrast', arctic: 'Pale ice and teal', 'signature-teal': 'Rich teal with mint', 'performance-blue': 'Focused blue', stealth: 'Understated monochrome', christmas: 'Pine, cranberry and gold', halloween: 'Near-black, pumpkin and moon' }[ic.id] || '';
    return `<button type="button" class="s3-icon-choice${sel ? ' is-selected' : ''}" data-s3-icon="${escapeHtml(ic.id)}" aria-pressed="${sel}" aria-label="${escapeHtml(ic.name + ' app icon' + (sel ? ', selected' : ''))}"><span class="s3-icon-mask s3-icon-mask--${ui.mask}">${appIconSvg(ic.id)}</span><span class="s3-icon-choice__name">${escapeHtml(ic.name)}</span><span class="s3-icon-choice__note">${escapeHtml(note)}</span>${sel ? `<span class="s3-icon-choice__sel">${icon('check', { size: 12 })}Selected</span>` : ''}</button>`;
  }).join('');
  return `<div class="s3-page">
    <section class="s3-card s3-icon-hero"><div class="s3-icon-hero__preview"><div class="s3-icon-mask s3-icon-mask--${ui.mask} s3-icon-mask--lg">${appIconSvg(selected.id)}</div><div><p class="s3-eyebrow">Selected icon</p><h2>${escapeHtml(selected.name)}</h2><p class="s3-sub">Choose a launcher icon for this device. It never changes with your accent or seasonal theme.</p><div class="s3-chips"><span class="s3-chip">Device-local</span><span class="s3-chip">Independent of accent</span></div></div></div>
      <div class="s3-icon-hero__masks"><div><p class="s3-toolbar-label">Preview shape</p><div class="s3-mask-tabs" role="group" aria-label="Launcher shape preview">${masks.map(([id, label]) => `<button type="button" class="s3-mask-tab${ui.mask === id ? ' is-selected' : ''}" data-s3-mask="${id}" aria-pressed="${ui.mask === id}">${label}</button>`).join('')}</div></div><div class="s3-mono"><p class="s3-toolbar-label">Themed icon</p><div class="s3-mono__frame">${appIconSvg(selected.id, { mono: true })}</div><p class="s3-hint">Android can tint this single-colour icon to match your wallpaper theme.</p></div></div>
    </section>
    <section class="s3-card"><div class="s3-card__head"><div><h2>OpenHybrid icon collection</h2><p class="s3-sub">Nine original icons · selection is stored on this device only.</p></div><span class="s3-chip">9 icons</span></div><div class="s3-icon-grid">${choices}</div><div class="s3-actions"><button type="button" class="s3-btn s3-btn--quiet" data-s3-icon-reset="1">${icon('reset', { size: 16 })}Restore Original icon</button></div></section>
    <p class="s3-hint s3-hint--lock">${icon('info', { size: 14 })} Changing the icon is confirmed first. Active workouts and GPS sessions are never interrupted; launcher shortcuts may take a little longer to refresh.</p>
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
        <p class="s3-hint s3-hint--lock">${icon('lock', { size: 14 })} Seasonal themes stay local and never change your launcher icon automatically.</p>
      </aside>
    </div>
  </div>`;
}

function bind(host, pageId, state, prefs) {
  const q = (sel) => host.querySelector(sel);
  const qa = (sel) => [...host.querySelectorAll(sel)];
  const on = (el, ev, fn) => el?.addEventListener(ev, fn);
  qa('[data-s3-mode]').forEach((el) => on(el, 'click', () => commit((p) => ({ ...p, appearance: { ...p.appearance, mode: el.dataset.s3Mode } }), `[data-s3-mode="${el.dataset.s3Mode}"]`)));
  qa('[data-s3-surface]').forEach((el) => on(el, 'click', () => commit((p) => ({ ...p, appearance: { ...p.appearance, surfaceStyle: el.dataset.s3Surface } }), `[data-s3-surface="${el.dataset.s3Surface}"]`)));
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
  on(q('[data-s3-appearance-reset]'), 'click', () => { commit((p) => ({ ...p, appearance: { mode: 'system', accent: 'teal', customHex: '', surfaceStyle: 'neutral', recent: [] } })); showToast('Appearance defaults restored'); });
  // Home customisation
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
    const order = currentPrefs().home.sections.slice(); const idx = order.indexOf(id); const target = idx + dir;
    if (idx < 0 || target < 0 || target >= order.length) return;
    [order[idx], order[target]] = [order[target], order[idx]];
    commit((p) => ({ ...p, home: { ...p.home, sections: order } }), `[data-s3-move="${id}"][data-s3-dir="${dir < 0 ? 'up' : 'down'}"]`);
  }));
  qa('[data-s3-home-show]').forEach((el) => on(el, 'change', () => {
    const id = el.dataset.s3HomeShow; const hidden = currentPrefs().home.hidden.slice();
    const next = el.checked ? hidden.filter((x) => x !== id) : (hidden.includes(id) ? hidden : [...hidden, id]);
    commit((p) => ({ ...p, home: { ...p.home, hidden: next } }), `[data-s3-home-show="${id}"]`);
  }));
  on(q('[data-s3-home-reset]'), 'click', () => { commit((p) => ({ ...p, home: normalizeStudio3Prefs({}).home })); showToast('Home layout defaults restored'); });
  // Icons
  qa('[data-s3-mask]').forEach((el) => on(el, 'click', () => { ui.mask = el.dataset.s3Mask; refresh(`[data-s3-mask="${ui.mask}"]`); }));
  qa('[data-s3-icon]').forEach((el) => on(el, 'click', async () => {
    const id = el.dataset.s3Icon; const def = STUDIO3_ICONS.find((i) => i.id === id) || STUDIO3_ICONS[0];
    if (id === currentPrefs().appIcon) { showToast(`${def.name} is already selected`); return; }
    const ok = await confirmModal({ title: `Change app icon to ${def.name}?`, message: 'The launcher icon changes on this device only. Launcher shortcuts or pinned icons may keep the old icon until your launcher refreshes. An active workout or GPS session is never interrupted. You can restore Original at any time.', confirmLabel: 'Change icon', cancelLabel: 'Keep current' });
    if (!ok) return;
    if (!applyNativeLauncherIcon(id)) return;
    commit((p) => ({ ...p, appIcon: id }), `[data-s3-icon="${id}"]`); showToast(`App icon: ${def.name}`);
  }));
  on(q('[data-s3-icon-reset]'), 'click', async () => {
    if (currentPrefs().appIcon === 'original') { showToast('Original icon is already selected'); return; }
    const ok = await confirmModal({ title: 'Restore Original app icon?', message: 'This changes the device-local launcher icon back to Original. Launcher shortcuts may update the next time your launcher refreshes.', confirmLabel: 'Restore Original', cancelLabel: 'Cancel' });
    if (!ok) return;
    if (!applyNativeLauncherIcon('original')) return;
    commit((p) => ({ ...p, appIcon: 'original' }), '[data-s3-icon-reset]'); showToast('Original app icon restored');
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
