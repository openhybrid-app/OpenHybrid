/* OpenHybrid Performance (B+) — consolidated prototype controller. */
(function () {
  'use strict';
  const PF = window.PF = window.PF || {};
  PF.SCREENS = PF.SCREENS || {};
  PF.ACTIONS = PF.ACTIONS || {};
  const esc = PF.esc;

  function defaultSession() {
    return {
      railCollapsed: false,
      prefs: PF.clonePrefs(),
      iconMask: 'squircle',
      lastConcept: null,
      _initialized: false,
      _lastCtxTheme: null,
      profile: Object.assign({}, PF.profile),
      settings: Object.assign({}, PF.settings),
      checkin: Object.assign({}, PF.checkinDefaults, { soreness: [] }),
      connected: JSON.parse(JSON.stringify(PF.connected)),
      backup: Object.assign({}, PF.backup, { webdav: Object.assign({}, PF.backup.webdav) }),
      favourites: {},
      selectedExercise: 'barbell-bench-press',
      selectedRoutine: 'upper',
      selectedActivity: 'upper-strength',
      selectedDay: '2026-11-30',
      planView: 'week',
      programId: 'hybrid-8',
      moveSat: null,
      historyFilter: 'all',
      historySearch: '',
      historySelected: 'upper-strength',
      libraryCategory: 'all',
      librarySearch: '',
      librarySelected: 'barbell-bench-press',
      progress: { period: '30D', metric: 'strength', customRange: null, recordsGroup: 'strength', chartInspect: null, pinned: ['strength', 'volume', 'running'] },
      recoveryMetric: 'hrv',
      share: { template: 'stat', dark: true, notes: false, route: false, body: false, format: '4:5' },
      editor: { mode: 'edit', tab: 'phases', program: null, dirty: false, routineId: null, routineDraft: null, exerciseId: null },
      onboardingStep: 1,
      onboardingForm: { name: 'Alex', sex: '', units: 'kg', goal: 'Hybrid strength & running' },
      run: { running: true, elapsed: PF.liveRun.elapsed, distance: PF.liveRun.distanceKm, splits: PF.liveRun.splits.slice(), alerts: true, autoPause: false },
      active: null,
      mind: null,
    };
  }

  function mergePrefs(raw) {
    const d = PF.clonePrefs();
    if (!raw) return d;
    return {
      appearance: Object.assign(d.appearance, raw.appearance || {}),
      home: Object.assign(d.home, raw.home || {}),
      appIcon: raw.appIcon || d.appIcon,
      season: Object.assign(d.season, raw.season || {}),
    };
  }
  function ensureKeyedDefaults(sess) {
    PF.exercises.forEach((ex) => { if (!(ex.id in sess.favourites)) sess.favourites[ex.id] = !!ex.favourite; });
    sess.prefs = mergePrefs(sess.prefs);
    if (!sess.editor) sess.editor = { mode: 'edit', tab: 'phases', program: null, dirty: false, routineId: null, routineDraft: null, exerciseId: null };
    if (!sess.iconMask) sess.iconMask = 'squircle';
    if (!sess.editor.program) {
      const p = PF.programs[sess.programId] || PF.programs['hybrid-8'];
      sess.editor.program = JSON.parse(JSON.stringify(p));
    }
    if (!sess.active) sess.active = null;
    return sess;
  }

  function refreshAppearance(ui) {
    const prefs = ui.mem.prefs;
    const ap = prefs.appearance;
    const rawMode = ['system', 'light', 'dark', 'black'].includes(ap.mode) ? ap.mode : 'system';
    const mediaDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const resolved = rawMode === 'system' ? (mediaDark ? 'dark' : 'light') : rawMode;
    const accentId = PF.PALETTES.some((p) => p.id === ap.accent) ? ap.accent : 'teal';
    const palDef = PF.PALETTES.find((p) => p.id === accentId) || PF.PALETTES[0];
    const baseHex = accentId === 'custom' ? (PF.validateHex(ap.customHex) || '#3dd6b4') : palDef.hex;
    const surfaceStyle = ap.surfaceStyle === 'tinted' ? 'tinted' : 'neutral';
    const basePalette = PF.derivePalette(baseHex, resolved, { accentId, surfaceStyle });
    const sp = prefs.season;
    const seasonId = sp.preview || PF.activeSeasonForDate(ui.today || new Date(), sp, ui.mem.profile);
    const seasonMeta = seasonId ? PF.season(seasonId) : null;
    const focusMode = !!(ui.mem.active && ui.mem.active.focusMode && ui.screen === 'active');
    const workoutScreen = ui.screen === 'active' || ui.screen === 'run-live';
    const decorAllowed = !!seasonId && !(workoutScreen && !sp.showDuringWorkouts) && !focusMode && ui.screen !== 'share' && ui.screen !== 'onboarding';
    const seasonApplied = decorAllowed && sp.accentOverride;
    const activePalette = seasonApplied && seasonMeta
      ? PF.derivePalette(seasonMeta.accent, resolved, { accentId: 'season', surfaceStyle })
      : basePalette;
    ui.rawTheme = rawMode;
    ui.theme = resolved;
    ui.themeResolved = resolved;
    ui.accentId = accentId;
    ui.accent = accentId;
    ui.surfaceStyle = surfaceStyle;
    ui.palette = activePalette;
    ui.basePalette = basePalette;
    ui.seasonId = seasonId;
    ui.seasonMeta = seasonMeta;
    ui.decorAllowed = decorAllowed;
    ui.seasonApplied = seasonApplied;
    ui.brandSeason = decorAllowed ? seasonId : null;
    if (ui.app) {
      ui.app.dataset.theme = resolved;
      ui.app.dataset.accent = accentId;
      ui.app.dataset.season = decorAllowed && seasonId ? seasonId : '';
      PF.applyPalette(ui.app, activePalette, rawMode);
      if (seasonMeta) {
        ui.app.style.setProperty('--pf-season-secondary', seasonMeta.secondary);
        ui.app.style.setProperty('--pf-season-secondary-soft', seasonMeta.secondarySoft);
        ui.app.style.setProperty('--pf-season-glow', seasonMeta.glow);
      } else {
        ui.app.style.removeProperty('--pf-season-secondary');
        ui.app.style.removeProperty('--pf-season-secondary-soft');
        ui.app.style.removeProperty('--pf-season-glow');
      }
    }
  }
  PF.refreshAppearance = refreshAppearance;

  function buildUi(app, ctx) {
    const win = window;
    if (!win.__PF_SESSION) win.__PF_SESSION = defaultSession();
    const mem = ensureKeyedDefaults(win.__PF_SESSION);
    if (!mem._initialized) {
      mem._initialized = true;
      const ap = mem.prefs.appearance;
      const ctxAppearance = ctx.appearance || ctx.theme || 'system';
      ap.mode = ['system', 'light', 'dark', 'black'].includes(ctxAppearance) ? ctxAppearance : 'dark';
      if (ctx.concept === 'performance-blue') ap.accent = 'blue';
      if (ctx.accent && PF.PALETTES.some((p) => p.id === ctx.accent)) ap.accent = ctx.accent;
      if (ctx.custom && PF.validateHex(ctx.custom)) { ap.accent = 'custom'; ap.customHex = PF.validateHex(ctx.custom); }
      if (ctx.surface === 'tinted' || ctx.surface === 'neutral') ap.surfaceStyle = ctx.surface;
      if (ctx.season) {
        const sid = PF.season(ctx.season).id;
        mem.prefs.season.theme = sid;
        mem.prefs.season.mode = ctx.seasonMode || 'on';
        if (ctx.seasonOverride === '0') mem.prefs.season.accentOverride = false;
        if (ctx.seasonIntensity === 'festive' || ctx.seasonIntensity === 'subtle') mem.prefs.season.intensity = ctx.seasonIntensity;
        if (sid === 'birthday') mem.prefs.season.birthdayEnabled = true;
      }
      if (ctx.icon && PF.APP_ICONS.some((i) => i.id === ctx.icon)) { mem.prefs.appIcon = ctx.icon; }
      mem.lastConcept = ctx.concept;
      mem._lastCtxTheme = ctx.theme;
    } else {
      // Workbench theme control / external ctx theme changes sync the preference.
      if (mem._lastCtxTheme && ctx.theme && mem._lastCtxTheme !== ctx.theme) {
        mem.prefs.appearance.mode = ['system', 'light', 'dark', 'black'].includes(ctx.theme) ? ctx.theme : mem.prefs.appearance.mode;
        mem._lastCtxTheme = ctx.theme;
      }
      if (mem.lastConcept !== ctx.concept && (ctx.concept === 'performance-teal' || ctx.concept === 'performance-blue')) {
        if (mem.prefs.appearance.accent === 'teal' || mem.prefs.appearance.accent === 'blue') mem.prefs.appearance.accent = ctx.concept === 'performance-blue' ? 'blue' : 'teal';
        mem.lastConcept = ctx.concept;
      }
    }
    const ui = {
      app, ctx, data: PF, base: ctx.data, mem,
      screen: ctx.screen, theme: 'dark', accentId: 'teal', accent: 'teal', rawTheme: 'dark',
      athleteState: ctx.athlete || 'populated', sessionScenario: ctx.scenario || 'normal',
      viewport: ctx.viewport, freeze: !!ctx.freeze,
      keyboardOpen: !!ctx.keyboard,
      today: ctx.today || null,
      overlays: [], _toastTimer: null, _toastAction: null,
      scenario: PF.scenario(ctx.athlete || 'populated'),
      profile: mem.profile,
      settings: mem.settings,
      navigate(screen) { PF.closeOverlays(ui); ctx.navigate(screen); },
      setTheme(theme) { PF.closeOverlays(ui); ctx.setTheme(theme); },
      draw(focusSelector, opts) { draw(ui, focusSelector, opts); },
      closeOverlays() { PF.closeOverlays(ui); },
    };
    ui.scenario = PF.scenario(ui.athleteState);
    ui.programMeta = PF.programs[mem.programId] || PF.programs['hybrid-8'];
    if (ui.athleteState === 'active' && !mem.active && PF.initActiveState) {
      const prevScreen = ui.screen; ui.screen = 'active'; PF.initActiveState(ui); ui.screen = prevScreen;
    }
    if (ui.screen === 'active' && PF.initActiveState) {
      PF.initActiveState(ui);
    } else if (ui.screen === 'finish' && PF.initFinishState) {
      PF.initFinishState(ui);
    }
    refreshAppearance(ui);
    return ui;
  }

  function getScreenOutput(ui) {
    const def = PF.SCREENS[ui.screen] || PF.SCREENS.home;
    const out = typeof def === 'function' ? def(ui) : def.html(ui);
    if (typeof out === 'string') return { content: out, shell: {}, floating: '' };
    return { content: out.content || '', shell: out.shell || {}, floating: out.floating || '' };
  }

  function draw(ui, focusSelector, opts) {
    const o = opts || {};
    const app = ui.app;
    refreshAppearance(ui);
    const prevScroll = app.querySelector('.pf-scroll');
    const scrollTop = prevScroll ? prevScroll.scrollTop : 0;
    const out = getScreenOutput(ui);
    app.className = 's3-app s3-concept-performance';
    app.dataset.theme = ui.theme;
    app.dataset.accent = ui.accentId;
    app.dataset.screen = ui.screen;
    app.dataset.athlete = ui.athleteState;
    app.dataset.scenario = ui.sessionScenario;
    app.dataset.keyboard = ui.keyboardOpen ? 'open' : 'closed';
    app.innerHTML = PF.shell(ui, out.content, Object.assign({ floating: out.floating }, out.shell));
    const sc = app.querySelector('.pf-scroll');
    if (sc) sc.scrollTop = o.keepScroll === false ? 0 : scrollTop;
    if (focusSelector) {
      const target = app.querySelector(focusSelector);
      if (target) {
        target.focus({ preventScroll: !!o.preventScroll });
        if (o.caretEnd && typeof target.setSelectionRange === 'function' && typeof target.value === 'string') {
          const len = target.value.length;
          try { target.setSelectionRange(len, len); } catch (_) { /* some input types */ }
        }
      }
    }
  }

  function onClick(event) {
    const ui = event.currentTarget._pfUi;
    if (!ui) return;
    const toastBtn = event.target.closest('[data-pf-toast-action]');
    if (toastBtn) {
      event.preventDefault();
      const pending = ui._toastAction;
      const node = toastBtn.closest('.pf-toast');
      if (node) node.remove();
      ui._toastAction = null;
      if (pending && typeof pending.onSelect === 'function') pending.onSelect();
      return;
    }
    const nav = event.target.closest('[data-pf-nav]');
    if (nav) {
      event.preventDefault();
      const target = nav.getAttribute('data-pf-nav');
      if (target) ui.navigate(target);
      return;
    }
    const actionEl = event.target.closest('[data-pf-action]');
    if (actionEl) {
      const name = actionEl.dataset.pfAction;
      const fn = PF.ACTIONS[name];
      if (fn) {
        if (!actionEl.matches('input, select, textarea')) event.preventDefault();
        fn(ui, actionEl, event);
      }
      return;
    }
    const point = event.target.closest('[data-pf-point]');
    if (point) { inspectPoint(ui, point); }
  }
  function onInput(event) {
    const ui = event.currentTarget._pfUi;
    if (!ui) return;
    const el = event.target.closest('[data-pf-input]');
    if (!el) return;
    const fn = PF.ACTIONS[el.dataset.pfInput];
    if (fn) fn(ui, el, event);
  }
  function onChange(event) {
    const ui = event.currentTarget._pfUi;
    if (!ui) return;
    const el = event.target.closest('[data-pf-change]');
    if (!el) return;
    const fn = PF.ACTIONS[el.dataset.pfChange];
    if (fn) fn(ui, el, event);
  }
  function onSubmit(event) {
    const ui = event.currentTarget._pfUi;
    if (!ui) return;
    const el = event.target.closest('form[data-pf-submit]');
    if (!el) return;
    event.preventDefault();
    const fn = PF.ACTIONS[el.dataset.pfSubmit];
    if (fn) fn(ui, el, event);
  }
  function onKeyDown(event) {
    const ui = event.currentTarget._pfUi;
    if (!ui) return;
    if (event.key === 'Escape') {
      if (ui.overlays.length) { event.preventDefault(); PF.closeOverlays(ui); return; }
    }
    const chart = event.target.closest && event.target.closest('.pf-chart[tabindex="0"]');
    if (chart && (event.key === 'ArrowRight' || event.key === 'ArrowLeft' || event.key === 'Home' || event.key === 'End')) {
      const pts = Array.from(chart.querySelectorAll('[data-pf-point]'));
      if (!pts.length) return;
      event.preventDefault();
      let idx = pts.findIndex((p) => p.classList.contains('is-active'));
      if (event.key === 'Home') idx = 0;
      else if (event.key === 'End') idx = pts.length - 1;
      else if (event.key === 'ArrowRight') idx = idx < 0 ? pts.length - 1 : (idx + 1) % pts.length;
      else idx = idx < 0 ? 0 : (idx - 1 + pts.length) % pts.length;
      inspectPoint(ui, pts[idx]);
    }
  }
  function inspectPoint(ui, point) {
    const app = ui.app;
    app.querySelectorAll('[data-pf-point].is-active').forEach((n) => n.classList.remove('is-active'));
    point.classList.add('is-active');
    const readout = app.querySelector('[data-pf-chart-readout]');
    if (readout) {
      readout.innerHTML = '<span class="pf-chart-readout__label">' + esc(point.dataset.label || '') + '</span><strong>' + esc(point.dataset.value || '') + '</strong>';
      readout.classList.add('is-active');
    }
  }
  function onFocusIn(event) {
    const ui = event.currentTarget._pfUi;
    if (!ui) return;
    const point = event.target.closest && event.target.closest('[data-pf-point]');
    if (point) inspectPoint(ui, point);
    const chart = event.target.closest && event.target.closest('.pf-chart[tabindex="0"]');
    if (chart) {
      const pts = Array.from(chart.querySelectorAll('[data-pf-point]'));
      if (pts.length) inspectPoint(ui, pts[pts.length - 1]);
    }
  }

  function tick(ui) {
    const app = ui.app;
    if (ui.freeze) return;
    const active = ui.mem.active;
    if (ui.screen === 'active' && active) {
      if (!active.paused) {
        active.elapsed += 1;
        if (active.resting && active.rest > 0) {
          active.rest -= 1;
          if (active.rest === 0) { active.resting = false; }
        }
        if (active.scenario === 'edited') active.elapsed += 0;
      }
      const e = app.querySelector('.pf-active-elapsed');
      if (e) e.textContent = PF.fmtTime(active.elapsed, true);
      const r = app.querySelector('.pf-rest-time');
      if (r) r.textContent = PF.fmtTime(active.rest);
      const fill = app.querySelector('.pf-rest-fill');
      if (fill) fill.style.width = Math.max(0, Math.min(100, (active.rest / active.restTotal) * 100)) + '%';
      const ring = app.querySelector('.pf-rest-ring .pf-ring__value');
      if (ring) {
        const rr = Number(ring.getAttribute('r'));
        const c = 2 * Math.PI * rr;
        ring.setAttribute('stroke-dasharray', (Math.max(0, Math.min(1, active.rest / active.restTotal)) * c).toFixed(1) + ' ' + c.toFixed(1));
      }
      const ready = app.querySelector('.pf-rest-status');
      if (ready) ready.textContent = active.rest > 0 ? 'Resting' : (active.paused ? 'Paused' : 'Ready');
    }
    if (ui.screen === 'run-live' && ui.mem.run.running) {
      ui.mem.run.elapsed += 1;
      ui.mem.run.distance += 1 / 326;
      const el = app.querySelector('.pf-run-elapsed');
      if (el) el.textContent = PF.fmtTime(ui.mem.run.elapsed, true);
      const dist = app.querySelector('.pf-run-distance');
      if (dist) dist.textContent = ui.mem.run.distance.toFixed(2);
      const pace = Math.round(ui.mem.run.elapsed / Math.max(0.01, ui.mem.run.distance));
      const pe = app.querySelector('.pf-run-pace');
      if (pe) pe.textContent = PF.fmtTime(pace) + ' /km';
    }
  }

  PF.render = function render(app, ctx) {
    const ui = buildUi(app, ctx);
    app._pfUi = ui;
    draw(ui);
    app.addEventListener('click', onClick);
    app.addEventListener('input', onInput);
    app.addEventListener('change', onChange);
    app.addEventListener('submit', onSubmit);
    app.addEventListener('keydown', onKeyDown);
    app.addEventListener('focusin', onFocusIn);
    const timer = setInterval(() => tick(ui), 1000);
    return function cleanup() {
      clearInterval(timer);
      clearTimeout(ui._toastTimer);
      PF.closeOverlays(ui);
      app.removeEventListener('click', onClick);
      app.removeEventListener('input', onInput);
      app.removeEventListener('change', onChange);
      app.removeEventListener('submit', onSubmit);
      app.removeEventListener('keydown', onKeyDown);
      app.removeEventListener('focusin', onFocusIn);
    };
  };

  PF.ACTIONS['rail-toggle'] = function (ui) {
    ui.mem.railCollapsed = !ui.mem.railCollapsed;
    ui.draw('[data-pf-action="rail-toggle"]');
  };

  window.STUDIO3_CONCEPTS = window.STUDIO3_CONCEPTS || {};
  window.STUDIO3_CONCEPTS['performance-teal'] = { id: 'performance-teal', name: 'OpenHybrid Performance (Teal)', render: PF.render };
  window.STUDIO3_CONCEPTS['performance-blue'] = { id: 'performance-blue', name: 'OpenHybrid Performance (Blue)', render: PF.render };
})();
