/* OpenHybrid Performance (B+) — Appearance & Personalisation screens and interactions. */
(function () {
  'use strict';
  const PF = window.PF;
  const esc = PF.esc;
  const icon = PF.icon;

  function swatchStyle(p) {
    if (p.id === 'custom') return 'background:conic-gradient(from 210deg,#e03d52,#e2a12e,#2e9e67,#4da3ff,#8b6cf6,#e03d52)';
    return 'background:' + p.hex;
  }

  PF.SCREENS.appearance = function appearance(ui) {
    const ap = ui.mem.prefs.appearance;
    const pal = PF.PALETTES.find((p) => p.id === ap.accent) || PF.PALETTES[0];
    const customHex = ap.customHex || '';
    const mode = ap.mode || 'system';
    const surface = ap.surfaceStyle || 'neutral';
    const seasonActive = ui.seasonId;
    const seasonName = seasonActive ? PF.season(seasonActive).name : '';
    const iconName = PF.appIcon(ui.mem.prefs.appIcon).name;
    const homeMode = ui.mem.prefs.home.readinessMode || 'auto';
    const visibleCount = PF.HOME_SECTIONS.filter((x) => !x.protected && !(ui.mem.prefs.home.hidden || []).includes(x.id)).length;
    const recent = ap.recent || [];
    const swatches = PF.PALETTES.map((p) => {
      const selected = p.id === 'custom' ? ap.accent === 'custom' : ap.accent === p.id;
      const customStyle = p.id === 'custom' && ap.accent === 'custom' && customHex ? 'background:' + customHex : swatchStyle(p);
      const hiddenMark = p.id === 'custom' && !customHex && ap.accent !== 'custom' ? ' pf-accent-swatch--custom-empty' : '';
      return '<button type="button" class="pf-accent-swatch' + (selected ? ' is-selected' : '') + hiddenMark + '" data-pf-action="' + (p.id === 'custom' ? 'open-custom-colour' : 'appearance-accent') + '"' + (p.id !== 'custom' ? ' data-value="' + p.id + '"' : '') + ' aria-pressed="' + selected + '" aria-label="' + esc(p.name + ' accent' + (selected ? ', selected' : '')) + '"><span class="pf-accent-swatch__dot" style="' + customStyle + '"><span class="pf-accent-swatch__tick" aria-hidden="true">' + (selected ? icon('check') : '') + '</span></span><span class="pf-accent-swatch__name">' + esc(p.name) + '</span></button>';
    }).join('');
    const modes = PF.APPEARANCE_MODES.map((m) => '<button type="button" role="radio" aria-checked="' + (mode === m.id) + '" data-pf-action="appearance-mode" data-value="' + m.id + '" class="' + (mode === m.id ? 'is-selected' : '') + '">' + esc(m.label) + '</button>').join('');
    const surfaces = PF.SURFACE_STYLES.map((s) => '<button type="button" data-pf-action="appearance-surface" data-value="' + s.id + '" aria-pressed="' + (surface === s.id) + '">' + esc(s.label) + '</button>').join('');
    const pMeta = ui.palette.meta;
    const preview = '<section class="pf-card pf-appearance-live" aria-labelledby="pf-appearance-live-title">' +
      '<div class="pf-appearance-live__head"><div><p class="pf-eyebrow">Live preview</p><h2 id="pf-appearance-live-title">' + esc(pal.name) + ' · ' + esc((PF.APPEARANCE_MODES.find((m) => m.id === mode) || {}).label || '') + '</h2></div><span class="pf-chip pf-chip--sm">' + esc(ui.themeResolved === 'black' ? 'AMOLED' : ui.themeResolved === 'light' ? 'Light' : 'Dark') + '</span></div>' +
      '<div class="pf-appearance-preview"><div class="pf-appearance-preview__bar"><span class="pf-preview-brand">' + PF.brandMark(ui.brandSeason) + '<span class="pf-preview-brand__name">open<span>Hybrid</span></span></span><span class="pf-preview-avatar">AM</span></div>' +
        '<p class="pf-preview-date">Monday, 30 November</p><h3 class="pf-preview-greeting">Good morning, <em>Alex.</em></h3>' +
        '<div class="pf-preview-grid"><div><span>Readiness</span><strong>82</strong><small>Primed</small></div><div><span>Bench e1RM</span><strong>93.3 kg</strong><small>+3.0 kg</small></div></div>' +
        '<button type="button" class="pf-btn pf-btn--primary pf-appearance-preview__cta" tabindex="-1">' + icon('play') + 'Start workout</button>' +
        '<div class="pf-appearance-preview__foot"><span class="pf-chip pf-chip--accent">Selected</span><span class="pf-chip pf-chip--good">Completed</span><span class="pf-chip pf-chip--warning">Attention</span><span class="pf-preview-swatch" aria-hidden="true"></span></div>' +
      '</div>' +
      '<p class="pf-footnote">Original choice <strong>' + esc(pMeta.original) + '</strong> · derived action ' + esc(pMeta.actionBg) + ' · text ' + esc(pMeta.accentText) + '. Rendering adjusts automatically for readable contrast.</p>' +
      '</section>';
    return '<div class="pf-page pf-appearance-page">' +
      PF.pageHead(ui, { title: 'Appearance & Personalisation', sub: 'Theme, accent, Home layout and app identity.', back: { label: 'Settings', screen: 'settings' } }) +
      preview +
      '<div class="pf-appearance-grid">' +
        '<section class="pf-card pf-appearance-section"><div class="pf-card__head"><h2>Appearance</h2></div>' +
          '<div class="pf-seg pf-seg--wide pf-mode-seg" role="radiogroup" aria-label="Appearance mode">' + modes + '</div>' +
          '<p class="pf-card__note">Follow system uses your device light or dark setting. AMOLED uses a true black background with separated surfaces.</p>' +
          '<div class="pf-settingline"><div><strong>Surface style</strong><small>' + (surface === 'tinted' ? 'Subtle accent tint on surfaces' : 'Neutral surfaces') + '</small></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Surface style">' + surfaces + '</div></div>' +
        '</section>' +
        '<section class="pf-card pf-appearance-section"><div class="pf-card__head"><div><h2>Accent colour</h2><p class="pf-card__sub">' + esc(pal.name) + (ap.accent === 'custom' && customHex ? ' · ' + esc(customHex) : '') + '</p></div><button type="button" class="pf-linkbtn" data-pf-action="open-custom-colour">' + icon('palette') + 'Custom…</button></div>' +
          '<div class="pf-accent-grid" role="group" aria-label="Accent colour">' + swatches + '</div>' +
          (recent.length ? '<div class="pf-recent-colours" aria-label="Recent custom colours"><span class="pf-toolbar-label">Recent</span>' + recent.map((h) => '<button type="button" class="pf-recent-chip" data-pf-action="open-custom-colour" data-hex="' + esc(h) + '" aria-label="Edit recent custom colour ' + esc(h) + '" style="background:' + esc(h) + '"></button>').join('') + '</div>' : '') +
          '<p class="pf-card__note">Every accent derives accessible text, action, tint and focus tones for light, dark and AMOLED. Semantic success, warning, error and discipline colours stay distinct.</p>' +
        '</section>' +
        '<section class="pf-card pf-appearance-section pf-appearance-links"><div class="pf-card__head"><h2>Personalisation</h2></div>' +
          '<button type="button" class="pf-settingrow" data-pf-nav="icons"><span class="pf-settingrow__icon">' + icon('image') + '</span><span><strong>App icon</strong><small>' + esc(iconName) + ' · launcher masks & monochrome themed icon</small></span>' + icon('chevronRight') + '</button>' +
          '<button type="button" class="pf-settingrow" data-pf-nav="seasons"><span class="pf-settingrow__icon">' + icon('sparkles') + '</span><span><strong>Seasonal themes</strong><small>' + (seasonActive ? esc(seasonName) + ' active' : 'Off') + ' · automatic or always on</small></span>' + icon('chevronRight') + '</button>' +
          '<button type="button" class="pf-settingrow" data-pf-nav="home-customise"><span class="pf-settingrow__icon">' + icon('grid') + '</span><span><strong>Customise Home</strong><small>' + (homeMode === 'compact' ? 'Compact' : homeMode === 'expanded' ? 'Expanded' : 'Auto') + ' readiness · ' + visibleCount + ' optional sections shown</small></span>' + icon('chevronRight') + '</button>' +
          '<div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="appearance-reset">' + icon('reset') + 'Reset appearance defaults</button></div>' +
        '</section>' +
      '</div>' +
      '<p class="pf-footnote">' + icon('lock') + ' Preferences stay on this device. The chosen colour is stored separately from the derived rendered variants; no colour service or network is used.</p>' +
    '</div>';
  };

  PF.customPreviewHtml = function (ui, hex) {
    const mode = ui.themeResolved || 'dark';
    if (!hex) {
      return '<div class="pf-custom-preview pf-custom-preview--invalid"><p>Enter a valid 6-digit HEX colour to preview.</p></div>';
    }
    const palette = PF.derivePalette(hex, mode, { accentId: 'custom', surfaceStyle: ui.mem.prefs.appearance.surfaceStyle || 'neutral' });
    const t = palette.tokens;
    return '<div class="pf-custom-preview" style="background:' + t['--pf-panel'] + ';color:' + t['--pf-ink'] + ';border-color:' + t['--pf-line'] + '">' +
      '<div class="pf-custom-preview__top"><span class="pf-custom-preview__brand"><span style="display:inline-block;width:22px;height:22px;border-radius:7px;background:' + t['--pf-action'] + ';color:' + t['--pf-action-ink'] + ';display:inline-flex;align-items:center;justify-content:center;font-weight:800">' + icon('dumbbell') + '</span><strong style="color:' + t['--pf-ink'] + '">openHybrid</strong></span><span class="pf-chip" style="background:' + t['--pf-accent-soft'] + ';color:' + t['--pf-accent'] + '">Selected</span></div>' +
      '<p style="margin:8px 0 2px;font-size:.7rem;color:' + t['--pf-muted'] + '">Sample action and chart</p>' +
      '<div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap"><button type="button" tabindex="-1" class="pf-btn pf-btn--primary" style="background:' + t['--pf-action'] + ';color:' + t['--pf-action-ink'] + '">Start workout</button><button type="button" tabindex="-1" class="pf-btn pf-btn--tonal" style="background:' + t['--pf-accent-soft'] + ';color:' + t['--pf-accent'] + '">Tonal</button><span style="font-size:.75rem;font-weight:700;color:' + t['--pf-accent'] + '">Accent text</span></div>' +
      '<div style="display:flex;align-items:flex-end;gap:5px;height:42px;margin-top:12px;padding:7px 8px;border-radius:10px;background:' + t['--pf-bg-2'] + '">' + [32, 48, 42, 64, 76, 58, 86].map((h, i) => '<span style="flex:1;height:' + h + '%;border-radius:4px 4px 2px 2px;background:' + (i === 6 ? t['--pf-action'] : t['--pf-accent-soft-strong']) + '"></span>').join('') + '</div>' +
      '<p style="margin:8px 0 0;font-size:.65rem;color:' + t['--pf-muted'] + '">Derived text, action, tinted surfaces, focus and chart tones for ' + esc(mode === 'black' ? 'AMOLED' : mode) + '.</p></div>';
  };

  PF.openCustomColour = function (ui, initialHex) {
    const ap = ui.mem.prefs.appearance;
    const startHex = PF.validateHex(initialHex || ap.customHex || '#3dd6b4') || '#3dd6b4';
    ui._customHex = startHex;
    const recent = ap.recent || [];
    PF.openSheet(ui, {
      eyebrow: 'Appearance · Custom accent', title: 'Choose a custom colour',
      body: '<p class="pf-sheet-lede">Pick any RGB colour, enter a HEX value, and check the derived accessible tones before applying.</p>' +
        '<div data-pf-custom-preview>' + PF.customPreviewHtml(ui, startHex) + '</div>' +
        '<div class="pf-custom-inputs">' +
          '<label class="pf-field pf-field--colour"><span>Colour picker</span><input type="color" data-pf-input="custom-hex" data-color-input value="' + esc(startHex) + '" aria-label="Custom accent colour picker"></label>' +
          '<label class="pf-field pf-field--hex"><span>HEX value</span><input type="text" data-pf-input="custom-hex" data-hex-input value="' + esc(startHex) + '" placeholder="#3dd6b4" maxlength="7" inputmode="text" autocomplete="off" spellcheck="false" aria-describedby="pf-custom-hex-error"><small class="pf-field-hint">3 or 6 hex digits, e.g. #3dd6b4</small></label>' +
        '</div>' +
        '<p class="pf-form-error" id="pf-custom-hex-error" role="alert" hidden></p>' +
        (recent.length ? '<div class="pf-recent-colours pf-recent-colours--sheet" aria-label="Recent custom colours"><span class="pf-toolbar-label">Recent</span>' + recent.map((h) => '<button type="button" class="pf-recent-chip" data-pf-action="custom-recent" data-hex="' + esc(h) + '" aria-label="Use recent colour ' + esc(h) + '" style="background:' + esc(h) + '"></button>').join('') + '</div>' : '') +
        '<p class="pf-footnote">Action, text, focus and tinted variants are derived automatically from your chosen colour for the active appearance. Your original HEX value is preserved.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-action="custom-reset">Reset to Teal</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="custom-apply">Apply colour</button>',
    });
  };

  PF.ACTIONS['appearance-mode'] = function (ui, el) {
    const value = el.dataset.value;
    ui.mem.prefs.appearance.mode = value;
    ui.draw('[data-pf-action="appearance-mode"][data-value="' + value + '"]');
    const label = (PF.APPEARANCE_MODES.find((m) => m.id === value) || {}).label || value;
    PF.toast(ui, 'Appearance: ' + label);
  };
  PF.ACTIONS['appearance-accent'] = function (ui, el) {
    const value = el.dataset.value;
    if (!PF.PALETTES.some((p) => p.id === value)) return;
    ui.mem.prefs.appearance.accent = value;
    ui.draw('[data-pf-action="appearance-accent"][data-value="' + value + '"]');
    PF.toast(ui, (PF.PALETTES.find((p) => p.id === value) || {}).name + ' accent applied');
  };
  PF.ACTIONS['appearance-surface'] = function (ui, el) {
    const value = el.dataset.value === 'tinted' ? 'tinted' : 'neutral';
    ui.mem.prefs.appearance.surfaceStyle = value;
    ui.draw('[data-pf-action="appearance-surface"][data-value="' + value + '"]');
    PF.toast(ui, value === 'tinted' ? 'Tinted surfaces enabled' : 'Neutral surfaces enabled');
  };
  PF.ACTIONS['open-custom-colour'] = function (ui, el) { PF.openCustomColour(ui, el && el.dataset.hex); };
  PF.ACTIONS['custom-hex'] = function (ui, el) {
    const layer = ui.overlays[ui.overlays.length - 1];
    if (!layer) return;
    const raw = el.value;
    const valid = PF.validateHex(raw);
    const hexInput = layer.querySelector('[data-hex-input]');
    const colorInput = layer.querySelector('[data-color-input]');
    const err = layer.querySelector('#pf-custom-hex-error');
    const apply = layer.querySelector('[data-pf-action="custom-apply"]');
    const preview = layer.querySelector('[data-pf-custom-preview]');
    if (el !== colorInput && colorInput && valid) colorInput.value = valid;
    if (el !== hexInput && hexInput && valid) hexInput.value = valid;
    if (valid) {
      ui._customHex = valid;
      if (err) { err.hidden = true; err.textContent = ''; }
      if (preview) preview.innerHTML = PF.customPreviewHtml(ui, valid);
      if (apply) apply.disabled = false;
    } else {
      ui._customHex = null;
      if (err) { err.hidden = false; err.textContent = 'Enter a valid 3- or 6-digit HEX colour, for example #3dd6b4.'; }
      if (preview) preview.innerHTML = PF.customPreviewHtml(ui, null);
      if (apply) apply.disabled = true;
    }
  };
  PF.ACTIONS['custom-recent'] = function (ui, el) {
    const hex = PF.validateHex(el.dataset.hex);
    if (!hex) return;
    ui._customHex = hex;
    const layer = ui.overlays[ui.overlays.length - 1];
    if (layer) {
      const hi = layer.querySelector('[data-hex-input]'); const ci = layer.querySelector('[data-color-input]'); const pv = layer.querySelector('[data-pf-custom-preview]'); const ap = layer.querySelector('[data-pf-action="custom-apply"]'); const err = layer.querySelector('#pf-custom-hex-error');
      if (hi) hi.value = hex; if (ci) ci.value = hex; if (pv) pv.innerHTML = PF.customPreviewHtml(ui, hex); if (ap) ap.disabled = false; if (err) err.hidden = true;
    }
  };
  PF.ACTIONS['custom-apply'] = function (ui) {
    const hex = ui._customHex;
    if (!PF.validateHex(hex)) return;
    const ap = ui.mem.prefs.appearance;
    ap.accent = 'custom';
    ap.customHex = hex;
    ap.recent = [hex].concat((ap.recent || []).filter((x) => x.toLowerCase() !== hex.toLowerCase())).slice(0, 8);
    ui._customHex = null;
    PF.closeOverlays(ui);
    ui.draw('[data-pf-action="open-custom-colour"]');
    PF.toast(ui, 'Custom accent ' + hex + ' applied');
  };
  PF.ACTIONS['custom-reset'] = function (ui) {
    const ap = ui.mem.prefs.appearance;
    ap.accent = 'teal'; ap.customHex = '';
    ui._customHex = null;
    PF.closeOverlays(ui);
    ui.draw('[data-pf-action="appearance-accent"][data-value="teal"]');
    PF.toast(ui, 'Accent reset to OpenHybrid Teal');
  };
  PF.ACTIONS['appearance-reset'] = function (ui) {
    ui.mem.prefs.appearance = PF.clonePrefs().appearance;
    ui.draw('[data-pf-action="appearance-reset"]');
    PF.toast(ui, 'Appearance defaults restored');
  };

  // ── App icon selection ────────────────────────────────────────────────────
  PF.SCREENS.icons = function icons(ui) {
    const selected = PF.appIcon(ui.mem.prefs.appIcon);
    const mask = ui.mem.iconMask || 'squircle';
    const masks = PF.ICON_MASKS.map((m) => '<button type="button" data-pf-action="icon-mask" data-value="' + m.id + '" aria-pressed="' + (mask === m.id) + '">' + esc(m.label) + '</button>').join('');
    const choices = PF.APP_ICONS.map((ic) => {
      const isSel = ic.id === selected.id;
      return '<button type="button" class="pf-icon-choice' + (isSel ? ' is-selected' : '') + '" data-pf-action="icon-select" data-icon="' + ic.id + '" aria-pressed="' + isSel + '" aria-label="' + esc(ic.name + ' app icon' + (isSel ? ', selected' : '')) + '">' +
        '<span class="pf-icon-mask pf-icon-mask--' + mask + '">' + PF.appIconSvg(ic.id) + '</span>' +
        '<span class="pf-icon-choice__name">' + esc(ic.name) + '</span>' +
        '<span class="pf-icon-choice__note">' + esc(ic.note) + '</span>' +
        (isSel ? '<span class="pf-icon-choice__sel">' + icon('check') + 'Selected</span>' : '') +
      '</button>';
    }).join('');
    return '<div class="pf-page pf-icons-page">' +
      PF.pageHead(ui, { title: 'App icon', sub: 'Choose a launcher icon on this device.', back: { label: 'Appearance', screen: 'appearance' } }) +
      '<section class="pf-card pf-icon-hero"><div class="pf-icon-hero__preview"><div class="pf-icon-mask pf-icon-mask--' + mask + ' pf-icon-mask--lg">' + PF.appIconSvg(selected.id) + '</div><div><p class="pf-eyebrow">Selected icon</p><h2>' + esc(selected.name) + '</h2><p class="pf-card__sub">' + esc(selected.note) + '</p><div class="pf-icon-hero__chips"><span class="pf-chip pf-chip--sm">Independent of accent</span><span class="pf-chip pf-chip--sm">Device-local</span></div></div></div>' +
        '<div class="pf-icon-hero__masks"><div><p class="pf-toolbar-label">Launcher mask preview</p><div class="pf-minitabs" role="group" aria-label="Launcher mask preview">' + masks + '</div></div>' +
          '<div class="pf-mono-preview"><p class="pf-toolbar-label">Monochrome themed icon</p><div class="pf-mono-frame">' + PF.appIconSvg(selected.id, { mono: true }) + '</div><p class="pf-footnote">Android themed icons tint the single-colour layer to the launcher palette.</p></div></div>' +
      '</section>' +
      '<section class="pf-section" aria-labelledby="pf-icon-collection-title"><div class="pf-section-head"><h2 id="pf-icon-collection-title">OpenHybrid icon collection</h2><span>9 original icons</span></div><div class="pf-icon-grid">' + choices + '</div></section>' +
      '<div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="icon-reset">' + icon('reset') + 'Restore Original icon</button></div>' +
      '<p class="pf-footnote">' + icon('infoCircle') + ' Prototype only: no Android manifest, activity-alias or signing change is made. Launcher icon changes are device-local and never change automatically with accent or seasonal themes.</p>' +
    '</div>';
  };
  PF.ACTIONS['icon-mask'] = function (ui, el) { ui.mem.iconMask = el.dataset.value; ui.draw('[data-pf-action="icon-mask"][data-value="' + el.dataset.value + '"]'); };
  PF.ACTIONS['icon-select'] = function (ui, el) {
    const id = el.dataset.icon;
    const ic = PF.appIcon(id);
    if (id === ui.mem.prefs.appIcon) { PF.toast(ui, ic.name + ' is already selected'); return; }
    PF.openDialog(ui, {
      eyebrow: 'App icon', title: 'Change app icon to ' + ic.name + '?',
      message: 'The launcher icon changes on this device only. Launcher shortcuts and pinned home-screen icons may keep the previous icon, and an active workout or GPS run is never interrupted. You can restore Original at any time.',
      confirmLabel: 'Change icon', cancelLabel: 'Keep current', icon: 'image',
      onConfirm: () => { ui.mem.prefs.appIcon = id; ui.draw('[data-pf-action="icon-select"][data-icon="' + id + '"]'); PF.toast(ui, 'App icon: ' + ic.name); },
    });
  };
  PF.ACTIONS['icon-reset'] = function (ui) {
    if (ui.mem.prefs.appIcon === 'original') { PF.toast(ui, 'Original icon is already selected'); return; }
    PF.openDialog(ui, {
      title: 'Restore Original app icon?', message: 'This changes the device-local launcher icon back to Original. Launcher shortcuts may update the next time the launcher refreshes.',
      confirmLabel: 'Restore Original', cancelLabel: 'Cancel', icon: 'reset',
      onConfirm: () => { ui.mem.prefs.appIcon = 'original'; ui.draw('[data-pf-action="icon-reset"]'); PF.toast(ui, 'Original app icon restored'); },
    });
  };

  // ── Seasonal themes ───────────────────────────────────────────────────────
  PF.seasonModeLabel = function (mode) { return mode === 'auto' ? 'Automatic' : mode === 'on' ? 'Always on' : 'Off'; };
  PF.SCREENS.seasons = function seasons(ui) {
    const p = ui.mem.prefs.season;
    const active = ui.seasonId;
    const selected = PF.season(p.theme);
    const previewSeason = PF.season(p.preview || p.theme);
    const previewPalette = PF.derivePalette(previewSeason.accent, ui.themeResolved || 'dark', { accentId: 'season', surfaceStyle: ui.mem.prefs.appearance.surfaceStyle || 'neutral' });
    const status = active ? (p.preview ? previewSeason.name + ' · preview' : PF.season(active).name + ' · active') : (p.mode === 'auto' ? 'Automatic · off-season' : 'Off');
    const cards = PF.SEASONS.map((s) => {
      const isSel = p.theme === s.id;
      const isPreview = p.preview === s.id;
      return '<button type="button" class="pf-season-card' + (isSel ? ' is-selected' : '') + (isPreview ? ' is-previewing' : '') + '" data-pf-action="season-theme" data-season="' + s.id + '" aria-pressed="' + isSel + '" aria-label="' + esc(s.name + ' seasonal theme' + (isSel ? ', selected' : '')) + '">' +
        '<span class="pf-season-card__art" style="--s-primary:' + s.accent + ';--s-secondary:' + s.secondary + ';--s-glow:' + s.glow + '">' + PF.seasonSvg(s.id, 'ornament') + '</span>' +
        '<span class="pf-season-card__body"><strong>' + esc(s.name) + '</strong><small>' + esc(s.windowText) + '</small></span>' +
        (isPreview ? '<span class="pf-chip pf-chip--sm pf-chip--accent">Preview</span>' : (isSel ? '<span class="pf-icon-choice__sel">' + icon('check') + '</span>' : '')) +
      '</button>';
    }).join('');
    const modes = ['off', 'auto', 'on'].map((m) => '<button type="button" data-pf-action="season-mode" data-value="' + m + '" aria-pressed="' + (p.mode === m) + '">' + (m === 'off' ? 'Off' : m === 'auto' ? 'Automatic' : 'Always on') + '</button>').join('');
    const intensities = ['subtle', 'festive'].map((v) => '<button type="button" data-pf-action="season-intensity" data-value="' + v + '" aria-pressed="' + (p.intensity === v) + '">' + (v === 'subtle' ? 'Subtle' : 'Festive') + '</button>').join('');
    return '<div class="pf-page pf-seasons-page">' +
      PF.pageHead(ui, { title: 'Seasonal themes', sub: 'Optional personality, off by default. Your chosen appearance is preserved.', back: { label: 'Appearance', screen: 'appearance' } }) +
      '<section class="pf-card pf-season-status-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Current season</p><h2>' + esc(status) + '</h2><p class="pf-card__sub">' + esc(active ? PF.season(active).windowText : selected.windowText) + '</p></div>' + (active ? PF.chip(PF.season(active).name, 'pf-chip--accent', 'sparkles') : PF.chip('Normal appearance', 'pf-chip--muted', 'moon')) + '</div>' +
        '<div class="pf-season-preview" style="background:' + previewPalette.tokens['--pf-bg'] + ';color:' + previewPalette.tokens['--pf-ink'] + ';border-color:' + previewPalette.tokens['--pf-line'] + '">' +
          '<div class="pf-season-preview__deco" aria-hidden="true"><span style="color:' + previewPalette.tokens['--pf-accent'] + '">' + PF.seasonSvg(previewSeason.id, 'header') + '</span><span style="color:' + previewSeason.glow + '">' + PF.seasonSvg(previewSeason.id, 'ornament') + '</span></div>' +
          '<p class="pf-preview-date">December preview</p><div class="pf-season-preview__brand">' + PF.brandMark(previewSeason.id) + '<strong>openHybrid</strong></div>' +
          '<p class="pf-season-preview__line">Tasteful seasonal accents with all controls, charts and text kept clear.</p>' +
          '<div class="pf-season-preview__row"><span class="pf-chip" style="background:' + previewPalette.tokens['--pf-accent'] + ';color:' + previewPalette.tokens['--pf-action-ink'] + '">' + esc(previewSeason.name) + '</span><span class="pf-chip" style="background:' + previewPalette.tokens['--pf-accent-soft'] + ';color:' + previewPalette.tokens['--pf-accent'] + '">' + esc(previewSeason.accentName) + '</span><button type="button" tabindex="-1" class="pf-btn pf-btn--primary" style="background:' + previewPalette.tokens['--pf-action'] + ';color:' + previewPalette.tokens['--pf-action-ink'] + '">Start workout</button></div>' +
        '</div>' +
      '</section>' +
      '<div class="pf-seasons-layout">' +
        '<div class="pf-seasons-main">' +
          '<section class="pf-card pf-appearance-section"><div class="pf-card__head"><h2>Season</h2></div><div class="pf-season-grid">' + cards + '</div></section>' +
          '<section class="pf-card pf-appearance-section"><div class="pf-card__head"><div><h2>Activation</h2><p class="pf-card__sub">Automatic windows use local device time</p></div><span class="pf-chip pf-chip--sm">' + esc(PF.seasonModeLabel(p.mode)) + '</span></div>' +
            '<div class="pf-seg pf-seg--wide" role="group" aria-label="Seasonal activation">' + modes + '</div>' +
            '<p class="pf-card__note">Christmas 1–31 Dec · New Year 1–7 Jan · Halloween 24–31 Oct · Easter Good Friday–Easter Monday. Birthday is optional and uses your stored birthday only when explicitly enabled.</p>' +
            '<div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="season-preview" data-season="' + p.theme + '">' + icon('eye') + (p.preview ? 'Stop preview' : 'Preview') + '</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="season-restore">' + icon('reset') + 'Restore normal appearance</button></div>' +
          '</section>' +
        '</div>' +
        '<aside class="pf-seasons-side">' +
          '<section class="pf-card pf-appearance-section"><div class="pf-card__head"><h2>Controls</h2></div>' +
            '<div class="pf-settingline"><div><strong>Seasonal accent override</strong><small>Temporary; your accent returns afterwards</small></div>' + PF.switch('Seasonal accent override', p.accentOverride, ' data-pf-change="season-toggle" data-key="accentOverride"', '') + '</div>' +
            '<div class="pf-settingline"><div><strong>Decoration intensity</strong><small>' + (p.intensity === 'festive' ? 'More visible seasonal accents' : 'Restrained seasonal accents') + '</small></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Decoration intensity">' + intensities + '</div></div>' +
            '<div class="pf-settingline"><div><strong>Seasonal animations</strong><small>Disabled automatically with reduced motion</small></div>' + PF.switch('Seasonal animations', p.animations, ' data-pf-change="season-toggle" data-key="animations"', '') + '</div>' +
            '<div class="pf-settingline"><div><strong>Show during workouts</strong><small>Off keeps logging, rest and GPS clear</small></div>' + PF.switch('Show during workouts', p.showDuringWorkouts, ' data-pf-change="season-toggle" data-key="showDuringWorkouts"', '') + '</div>' +
            (ui.mem.profile && ui.mem.profile.dob ? '<div class="pf-settingline"><div><strong>Birthday celebration</strong><small>Optional · stored birthday ' + esc(ui.mem.profile.dob) + '</small></div>' + PF.switch('Birthday celebration', p.birthdayEnabled, ' data-pf-change="season-toggle" data-key="birthdayEnabled"', '') + '</div>' : '') +
            '<div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="icons">' + icon('image') + 'Choose matching app icon</button></div>' +
            '<p class="pf-footnote">' + icon('shield') + ' Launcher icon never changes automatically. No decorations cover controls, charts or text, and no seasonal assets load while disabled.</p>' +
          '</section>' +
        '</aside>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['season-mode'] = function (ui, el) {
    const value = ['off', 'auto', 'on'].includes(el.dataset.value) ? el.dataset.value : 'off';
    ui.mem.prefs.season.mode = value;
    if (value === 'off') ui.mem.prefs.season.preview = null;
    ui.draw('[data-pf-action="season-mode"][data-value="' + value + '"]');
    PF.toast(ui, 'Seasonal theme: ' + PF.seasonModeLabel(value));
  };
  PF.ACTIONS['season-theme'] = function (ui, el) {
    const id = PF.season(el.dataset.season).id;
    ui.mem.prefs.season.theme = id;
    if (ui.mem.prefs.season.preview) ui.mem.prefs.season.preview = id;
    ui.draw('[data-pf-action="season-theme"][data-season="' + id + '"]');
  };
  PF.ACTIONS['season-preview'] = function (ui) {
    const p = ui.mem.prefs.season;
    p.preview = p.preview ? null : p.theme;
    ui.draw('[data-pf-action="season-preview"]');
    PF.toast(ui, p.preview ? PF.season(p.preview).name + ' preview on' : 'Preview stopped');
  };
  PF.ACTIONS['season-intensity'] = function (ui, el) {
    const v = el.dataset.value === 'festive' ? 'festive' : 'subtle';
    ui.mem.prefs.season.intensity = v;
    ui.draw('[data-pf-action="season-intensity"][data-value="' + v + '"]');
  };
  PF.ACTIONS['season-toggle'] = function (ui, el) {
    ui.mem.prefs.season[el.dataset.key] = el.checked;
    ui.draw('[data-pf-change="season-toggle"][data-key="' + el.dataset.key + '"]');
  };
  PF.ACTIONS['season-restore'] = function (ui) {
    const p = ui.mem.prefs.season;
    p.mode = 'off'; p.preview = null;
    ui.draw('[data-pf-action="season-restore"]');
    PF.toast(ui, 'Normal appearance restored');
  };

  // ── Home customisation ────────────────────────────────────────────────────
  PF.SCREENS['home-customise'] = function homeCustomise(ui) {
    const h = ui.mem.prefs.home;
    const hidden = h.hidden || [];
    const order = h.sections && h.sections.length ? h.sections.slice() : PF.DEFAULT_PREFS.home.sections.slice();
    PF.HOME_SECTIONS.forEach((sec) => { if (!sec.protected && !order.includes(sec.id)) order.push(sec.id); });
    const optional = order.map((id) => PF.HOME_SECTIONS.find((s) => s.id === id)).filter(Boolean);
    const modes = ['auto', 'compact', 'expanded'].map((m) => '<button type="button" data-pf-action="home-readiness" data-value="' + m + '" aria-pressed="' + (h.readinessMode === m) + '">' + (m === 'auto' ? 'Auto' : m === 'compact' ? 'Compact' : 'Expanded') + '</button>').join('');
    const rows = optional.map((sec, idx) => {
      const shown = !hidden.includes(sec.id);
      return '<li class="pf-home-opt' + (shown ? '' : ' is-hidden') + '" data-section="' + sec.id + '">' +
        '<div class="pf-home-opt__main"><strong>' + esc(sec.label) + '</strong><small>' + esc(sec.hint) + '</small></div>' +
        '<div class="pf-home-opt__actions">' +
          '<button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="home-move" data-section="' + sec.id + '" data-dir="up" aria-label="Move ' + esc(sec.label) + ' up"' + (idx === 0 ? ' disabled' : '') + '>' + icon('arrowUp') + '</button>' +
          '<button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="home-move" data-section="' + sec.id + '" data-dir="down" aria-label="Move ' + esc(sec.label) + ' down"' + (idx === optional.length - 1 ? ' disabled' : '') + '>' + icon('arrowDown') + '</button>' +
          PF.switch(sec.label, shown, ' data-pf-change="home-show" data-section="' + sec.id + '"', '') +
        '</div></li>';
    }).join('');
    const metrics = PF.HOME_METRICS.map((m) => '<button type="button" class="pf-togglebtn" data-pf-action="home-metric" data-metric="' + m.id + '" aria-pressed="' + (h.metrics || []).includes(m.id) + '">' + esc(m.label) + '</button>').join('');
    return '<div class="pf-page pf-home-customise-page">' +
      PF.pageHead(ui, { title: 'Customise Home', sub: 'Optional sections, readiness size and performance metrics.', back: { label: 'Appearance', screen: 'appearance' } }) +
      '<div class="pf-home-customise-grid">' +
        '<section class="pf-card pf-appearance-section"><div class="pf-card__head"><div><h2>Readiness summary</h2><p class="pf-card__sub">Compact keeps the Start action high on phones</p></div></div>' +
          '<div class="pf-seg pf-seg--compact" role="group" aria-label="Readiness display">' + modes + '</div>' +
          '<p class="pf-card__note">Auto uses compact on phones and expanded on larger screens. Detailed recovery stays one tap away in the Recovery screen and optional sections.</p>' +
          '<div class="pf-protected-list"><div class="pf-protected-row">' + icon('lock') + '<span><strong>Today’s workout & active-session recovery</strong><small>Always shown and kept near the top. Cannot be hidden or reordered.</small></span></div></div>' +
        '</section>' +
        '<section class="pf-card pf-appearance-section"><div class="pf-card__head"><div><h2>Performance metrics</h2><p class="pf-card__sub">Choose up to four headline metrics</p></div><span class="pf-chip pf-chip--sm">' + (h.metrics || []).length + ' / 4</span></div>' +
          '<div class="pf-toggle-group" role="group" aria-label="Preferred performance metrics">' + metrics + '</div>' +
        '</section>' +
        '<section class="pf-card pf-appearance-section pf-home-options"><div class="pf-card__head"><div><h2>Optional sections</h2><p class="pf-card__sub">Reorder or hide — no drag required</p></div></div>' +
          '<ul class="pf-home-opt-list">' + rows + '</ul>' +
          '<div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="home-reset">' + icon('reset') + 'Restore recommended defaults</button><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="home">' + icon('eye') + 'Preview Home</button></div>' +
        '</section>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['home-readiness'] = function (ui, el) {
    ui.mem.prefs.home.readinessMode = el.dataset.value;
    ui.draw('[data-pf-action="home-readiness"][data-value="' + el.dataset.value + '"]');
  };
  PF.ACTIONS['home-move'] = function (ui, el) {
    const order = (ui.mem.prefs.home.sections && ui.mem.prefs.home.sections.length ? ui.mem.prefs.home.sections.slice() : PF.DEFAULT_PREFS.home.sections.slice());
    const id = el.dataset.section;
    const idx = order.indexOf(id);
    const dir = el.dataset.dir === 'up' ? -1 : 1;
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= order.length) return;
    [order[idx], order[target]] = [order[target], order[idx]];
    ui.mem.prefs.home.sections = order;
    ui.draw('[data-pf-action="home-move"][data-section="' + id + '"][data-dir="' + el.dataset.dir + '"]');
    PF.toast(ui, 'Section moved ' + (dir < 0 ? 'up' : 'down'));
  };
  PF.ACTIONS['home-show'] = function (ui, el) {
    const id = el.dataset.section;
    const hidden = (ui.mem.prefs.home.hidden || []).slice();
    if (el.checked) ui.mem.prefs.home.hidden = hidden.filter((x) => x !== id);
    else if (!hidden.includes(id)) { hidden.push(id); ui.mem.prefs.home.hidden = hidden; }
    ui.draw('[data-pf-change="home-show"][data-section="' + id + '"]');
  };
  PF.ACTIONS['home-metric'] = function (ui, el) {
    const id = el.dataset.metric;
    const list = (ui.mem.prefs.home.metrics || []).slice();
    const idx = list.indexOf(id);
    if (idx >= 0) {
      if (list.length <= 1) { PF.toast(ui, 'Keep at least one performance metric'); return; }
      list.splice(idx, 1);
    } else {
      if (list.length >= 4) { PF.toast(ui, 'Choose up to four performance metrics'); return; }
      list.push(id);
    }
    ui.mem.prefs.home.metrics = list;
    ui.draw('[data-pf-action="home-metric"][data-metric="' + id + '"]');
  };
  PF.ACTIONS['home-reset'] = function (ui) {
    ui.mem.prefs.home = PF.clonePrefs().home;
    ui.draw('[data-pf-action="home-reset"]');
    PF.toast(ui, 'Home layout defaults restored');
  };
})();
