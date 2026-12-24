/* Studio 3.0 preview controller — Phase A + consolidated Phase B (OpenHybrid Performance). */
(function () {
  'use strict';

  const DATA = window.STUDIO3_DATA;
  const mount = document.getElementById('prototypeMount');
  const frame = document.getElementById('deviceFrame');
  const stage = document.getElementById('stage');
  const embed = new URLSearchParams(location.search).get('embed') === '1';
  const embedParams = new URLSearchParams(location.search);

  const CONCEPTS = {
    baseline: {
      key: '0', name: 'Studio 2.0 baseline', short: '0.39.0 baseline',
      sub: 'Released Studio 2.0 visual layer',
      tag: 'Baseline · 0.39.0', title: 'Studio 2.0 baseline',
      note: 'Captured from the released 0.39.0 runtime with the same synthetic athlete. Chrome controls stay live in this preview.',
      colors: ['#20231f', '#f3f2ed', '#9fe4cf'],
    },
    a: {
      key: 'A', name: 'Athletic Minimal', short: 'Concept A',
      sub: 'Type-led, hairlines, one signal colour',
      tag: 'Concept A', title: 'Athletic Minimal',
      note: 'Phase A exploratory direction — preserved exactly as delivered.',
      notes: {
        home: 'Today-first editorial cover: oversized session title, a plain readiness strip, one primary action and a single week line.',
        train: 'A training index, not a second Home: quick-start row, routine list with live exercise previews and clear starting points.',
        active: 'Barbell-first logger: giant weight, reps and RIR; flat set ledger; rest timer as a quiet bottom bar.',
        progress: 'Chart-led and text-forward: period rail, large estimated 1RM, precise tables, no card grid.',
        plans: 'Calendar as editorial schedule: block timeline, week/month toggle, upcoming sessions and direct schedule controls.',
      },
      colors: ['#111312', '#ff5c38', '#9fe4cf'],
    },
    b: {
      key: 'B', name: 'Performance Dashboard', short: 'Concept B',
      sub: 'Dense, colour-coded control room',
      tag: 'Concept B', title: 'Performance Dashboard',
      note: 'Phase A exploratory direction — foundation for the consolidated B+ design.',
      notes: {
        home: 'Athlete control room: readiness ring, load bar, today’s session and week status visible at a glance.',
        train: 'Session launchpad: quick-start tiles, routine cards, exercise previews and the next prescribed targets.',
        active: 'Cockpit logging: active set fields, RIR scale, rest ring, live session totals and coach notes in one grid.',
        progress: 'Analytics console: colour-coded KPIs, switchable metric chart, PR table, muscle balance and endurance.',
        plans: 'Planning board: week/month calendar, 8-week block rail, adherence gauges, upcoming sessions and rescheduling.',
      },
      colors: ['#0a0e13', '#4da3ff', '#5be49b'],
    },
    c: {
      key: 'C', name: 'Premium Hybrid', short: 'Concept C',
      sub: 'Warm editorial craft, tonal surfaces',
      tag: 'Concept C', title: 'Premium Hybrid',
      note: 'Phase A exploratory direction — selected elements contribute to the consolidated B+ design.',
      notes: {
        home: 'Personal morning briefing: serif greeting, calm readiness arc, a considered session card and coaching voice.',
        train: 'Curated training studio: routine cards, featured session, quick-start pills and an exercise library entry.',
        active: 'Focused ritual: large serif load, tonal set card, pill RIR control, rest countdown and one-handed primary action.',
        progress: 'Refined analytics: gradient-filled hero chart, insight ledger, personal bests and balanced muscle tones.',
        plans: 'Programme as a journey: block timeline, elegant calendar, selected-day detail and calm editing sheets.',
      },
      colors: ['#101713', '#d8b56b', '#9fe4cf'],
    },
    'performance-teal': {
      key: 'T', name: 'OpenHybrid Performance — Teal', short: 'B+ Teal',
      sub: 'Preferred teal · consolidated B+',
      tag: 'B+ Teal · OpenHybrid Performance', title: 'OpenHybrid Performance — Teal',
      note: 'Consolidated OpenHybrid Performance design (B+): Concept B foundation with A’s logging clarity and C’s personal/readiness craft.',
      colors: ['#0e1211', '#3dd6b4', '#65e6a5'],
    },
    'performance-blue': {
      key: 'P', name: 'OpenHybrid Performance — Blue', short: 'B+ Blue',
      sub: 'Performance blue · consolidated B+',
      tag: 'B+ Blue · OpenHybrid Performance', title: 'OpenHybrid Performance — Blue',
      note: 'Identical layout, components, typography and interactions to B+ Teal — only the accent and supporting neutrals change.',
      colors: ['#080e17', '#4da3ff', '#5be49b'],
    },
  };

  const CORE_SCREENS = [
    { id: 'home', label: 'Home' },
    { id: 'train', label: 'Train' },
    { id: 'active', label: 'Active workout' },
    { id: 'progress', label: 'Progress' },
    { id: 'plans', label: 'Plans' },
  ];
  const EXTRA_GROUPS = [
    { label: 'Activity & training', screens: [
      { id: 'history', label: 'Activity History' },
      { id: 'strength-detail', label: 'Strength activity detail' },
      { id: 'running-detail', label: 'Running activity detail' },
      { id: 'library', label: 'Exercise Library' },
      { id: 'exercise-detail', label: 'Exercise detail' },
      { id: 'finish', label: 'Workout completion & review' },
      { id: 'run-live', label: 'Active GPS run' },
      { id: 'share', label: 'Share Studio' },
      { id: 'program-editor', label: 'Program editor' },
    ] },
    { label: 'Recovery & check-in', screens: [
      { id: 'recovery', label: 'Recovery dashboard' },
      { id: 'recovery-metric', label: 'Recovery metric detail' },
      { id: 'checkin', label: 'Daily check-in' },
    ] },
    { label: 'Settings & data', screens: [
      { id: 'settings', label: 'Settings' },
      { id: 'profile', label: 'Profile editor' },
      { id: 'connected', label: 'Connected apps' },
      { id: 'backup', label: 'Backup & restore' },
    ] },
    { label: 'Personalisation', screens: [
      { id: 'appearance', label: 'Appearance & Personalisation' },
      { id: 'home-customise', label: 'Customise Home' },
      { id: 'icons', label: 'App icon selection' },
      { id: 'seasons', label: 'Seasonal themes' },
    ] },
    { label: 'Entry & system', screens: [
      { id: 'onboarding', label: 'Onboarding & restore entry' },
      { id: 'components', label: 'Component kit' },
    ] },
  ];
  const EXTRA_SCREENS = EXTRA_GROUPS.reduce((list, g) => list.concat(g.screens), []);
  const ALL_SCREENS = CORE_SCREENS.concat(EXTRA_SCREENS);
  const PERFORMANCE_CONCEPTS = ['performance-teal', 'performance-blue'];
  const ATHLETE_STATES = [
    ['populated', 'Populated athlete'], ['empty', 'Empty athlete'], ['rest', 'Rest day'], ['deload', 'Deload week'], ['missed', 'Missed session'], ['returning', 'Returning after a break'],
    ['active', 'Active session'], ['low', 'Low readiness'], ['nowearable', 'No wearable data'], ['completed', 'Completed training'], ['incomplete', 'Incomplete programme'],
  ];
  const SCENARIOS = [
    ['normal', 'Normal strength session'], ['long', 'Long session · 8 exercises'], ['long12', 'Long session · 12 exercises'], ['superset', 'Superset + partner rest'], ['unilateral', 'Unilateral · left / right'], ['bodyweight', 'Bodyweight + warm-up'], ['rpe', 'RPE / optional effort'], ['drop', 'Drop set'], ['amrap', 'AMRAP set'], ['assisted', 'Assisted bodyweight'], ['timed', 'Timed set'], ['tempo', 'Tempo prescription'], ['paused', 'Paused session'], ['completed', 'All sets completed'], ['edited', 'Edited + skipped set'], ['focus', 'Focus mode'],
  ];
  const PERFORMANCE_NOTES = {
    home: 'Athlete dashboard: personalised greeting, readiness arc, structured today card, state-aware week calendar, coaching and recent records.',
    train: 'Training launcher: scheduled session, quick starts, saved and favourite routines, preview, recent workouts and library access.',
    active: 'Highest-priority logger: large inputs, full-width RIR, flat set ledger, sticky rest timer, focus mode and completion states. Use the Performance states controls to inspect scenarios.',
    progress: 'Analytics foundation: one cohesive filter bar, metric tiles with sparklines, inspectable charts, records, muscle map and endurance.',
    plans: 'Programme management: progression timeline, weekly agenda, monthly calendar, adherence, milestones and editing — switch to the 16-week program in Plans.',
    history: 'Activity History: searchable, filterable list with desktop master-detail and honest empty states.',
    'strength-detail': 'Strength activity detail: completed sets, PR highlight, muscle focus and activity actions.',
    'running-detail': 'Running activity detail: locally drawn synthetic route, splits, conditions and destructive delete confirmation.',
    library: 'Exercise Library: search, category tabs, equipment dropdown, favourites and desktop preview panel.',
    'exercise-detail': 'Exercise detail: overview, progression chart/history and technique tabs with favourite/add actions.',
    recovery: 'Recovery dashboard: readiness arc, drivers, 7-day trend, metric drilldowns and graceful no-device state.',
    'recovery-metric': 'Recovery metric detail: HRV, resting HR, sleep and training load tabs with inspectable 14-day charts.',
    checkin: 'Daily check-in: sleep, energy, mood, soreness and notes saved locally, shown separately from device measurements.',
    settings: 'Settings: profile, training, appearance, connected apps, backup and destructive reset confirmation.',
    profile: 'Profile editor: required explicit sex choice, units, body details and goals.',
    connected: 'Connected apps: Health Connect fields, Garmin key setup, local FIT import and privacy notes.',
    backup: 'Backup & restore: encrypted backup creation, restore preview with merge/replace, WebDAV and destructive unencrypted export.',
    'run-live': 'Active GPS run: synthetic route progress, live distance/time/pace, pause/resume, lap, audio cues and finish confirmation.',
    finish: 'Workout completion & review: summary stats, PR highlight, effort and note, save/share/edit/discard actions.',
    share: 'Share Studio: live share card preview, templates, formats, privacy-default toggles and local save feedback.',
    'program-editor': 'Program editor: editable phases and weeks, custom phase names, schedule template and routines management.',
    onboarding: 'Onboarding & restore entry: local-first welcome, explicit profile setup and restore from backup entry.',
    appearance: 'Appearance & Personalisation: Follow system / Light / Dark / AMOLED, 12 named accents + accessible custom HEX picker, surface style and live preview.',
    'home-customise': 'Customise Home: readiness size, preferred performance metrics, reorder and hide optional sections with accessible controls.',
    icons: 'App icon selection: nine original OpenHybrid adaptive icon previews, launcher mask previews, monochrome themed icon and restore-default.',
    seasons: 'Seasonal themes: Off, Automatic or Always on; Christmas, Halloween, New Year, Easter and optional birthday; preview, accent override, intensity, animations and workout visibility.',
    components: 'Component kit: shared buttons, inputs, selects, date pickers, tabs, toggles, sheets, menus, dialogs, toasts and loading/empty/error states.',
  };

  const SIZE_GROUPS = [
    { label: 'Mobile', kind: 'phone', sizes: ['320x568', '360x800', '390x844', '412x915', '430x932'] },
    { label: 'Mobile · keyboard', kind: 'phone', sizes: ['390x500'] },
    { label: 'Tablet', kind: 'tablet', sizes: ['768x1024', '1024x768'] },
    { label: 'Desktop', kind: 'desktop', sizes: ['1440x900', '1920x1080'] },
  ];
  const SIZES = {};
  SIZE_GROUPS.forEach((g) => g.sizes.forEach((s) => {
    const [width, height] = s.split('x').map(Number);
    SIZES[s] = { id: s, width, height, kind: g.kind, label: width + ' × ' + height };
  }));

  const isPerformance = (id) => PERFORMANCE_CONCEPTS.includes(id);

  function parseInitial() {
    const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
    const get = (name, fallback) => embedParams.get(name) || hash.get(name) || fallback;
    const concept = CONCEPTS[get('concept', 'a')] ? get('concept', 'a') : 'a';
    let screen = ALL_SCREENS.some((s) => s.id === get('screen', 'home')) ? get('screen', 'home') : 'home';
    if (!isPerformance(concept) && !CORE_SCREENS.some((s) => s.id === screen)) screen = 'home';
    const rawTheme = get('theme', 'dark');
    const theme = ['system', 'light', 'dark', 'black'].includes(rawTheme) ? rawTheme : 'dark';
    const vp = SIZES[get('vp', '390x844')] ? get('vp', '390x844') : '390x844';
    const athlete = ATHLETE_STATES.some(([id]) => id === get('athlete', 'populated')) ? get('athlete', 'populated') : 'populated';
    const scenario = SCENARIOS.some(([id]) => id === get('scenario', 'normal')) ? get('scenario', 'normal') : 'normal';
    return {
      concept, screen, theme, vp, athlete, scenario,
      appearance: get('appearance', ''), accent: get('accent', ''), custom: get('custom', ''), surface: get('surface', ''),
      season: get('season', ''), seasonMode: get('seasonMode', ''), seasonOverride: get('seasonOverride', ''), seasonIntensity: get('seasonIntensity', ''),
      icon: get('icon', ''), keyboard: get('keyboard', '') === '1', today: get('today', ''),
    };
  }

  const state = parseInitial();
  let currentCleanup = null;

  function screenNote() {
    if (isPerformance(state.concept)) {
      return PERFORMANCE_NOTES[state.screen] || CONCEPTS[state.concept].note;
    }
    const c = CONCEPTS[state.concept];
    if (state.concept === 'baseline' || !c.notes) return c.note;
    return c.notes[state.screen] || c.note;
  }

  function syncHash() {
    if (embed) return;
    let hash = '#concept=' + state.concept + '&screen=' + state.screen + '&theme=' + state.theme + '&vp=' + state.vp;
    if (isPerformance(state.concept)) hash += '&athlete=' + state.athlete + '&scenario=' + state.scenario;
    if (state.keyboard) hash += '&keyboard=1';
    if (state.season) hash += '&season=' + encodeURIComponent(state.season);
    try { history.replaceState(null, '', hash); } catch (_) { /* file:// may refuse */ }
  }

  function renderChrome() {
    const concept = CONCEPTS[state.concept];
    const size = SIZES[state.vp];
    const perf = isPerformance(state.concept);
    document.getElementById('stageConceptTag').textContent = concept.tag;
    document.getElementById('stageTitle').textContent = concept.title;
    document.getElementById('stageNote').textContent = screenNote();
    const themeLabel = state.theme === 'light' ? 'Light' : state.theme === 'black' ? 'AMOLED black' : state.theme === 'system' ? 'Follow system' : 'Dark';
    document.getElementById('stageViewport').textContent = size.label + ' · ' + themeLabel;
    document.getElementById('sizeLabel').textContent = size.label;
    const canvas = document.getElementById('canvasLink');
    if (canvas) {
      const p = new URLSearchParams({ embed: '1', concept: state.concept, screen: state.screen, theme: state.theme, vp: state.vp });
      if (perf) {
        p.set('athlete', state.athlete); p.set('scenario', state.scenario);
        if (state.keyboard) p.set('keyboard', '1');
        ['appearance', 'accent', 'custom', 'surface', 'season', 'seasonMode', 'seasonOverride', 'seasonIntensity', 'icon', 'today'].forEach((key) => { if (state[key]) p.set(key, state[key]); });
      }
      canvas.href = '?' + p.toString();
    }
    document.querySelectorAll('[data-concept-opt]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.conceptOpt === state.concept ? 'true' : 'false'));
    document.querySelectorAll('[data-screen-opt]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.screenOpt === state.screen ? 'true' : 'false'));
    document.querySelectorAll('[data-theme-opt]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.themeOpt === state.theme ? 'true' : 'false'));
    document.querySelectorAll('[data-size-opt]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sizeOpt === state.vp ? 'true' : 'false'));
    const extra = document.getElementById('extraScreenSelect');
    if (extra) {
      extra.disabled = !perf;
      extra.value = EXTRA_SCREENS.some((s) => s.id === state.screen) ? state.screen : '';
      extra.setAttribute('aria-label', perf ? 'More prototype screens' : 'More prototype screens — available for B+ only');
    }
    const perfControls = document.getElementById('performanceControls');
    if (perfControls) perfControls.hidden = !perf;
    const athleteSel = document.getElementById('athleteStateSelect');
    if (athleteSel) athleteSel.value = state.athlete;
    const scenarioWrap = document.getElementById('sessionScenarioWrap');
    if (scenarioWrap) scenarioWrap.hidden = !(perf && state.screen === 'active');
    const scenarioSel = document.getElementById('sessionScenarioSelect');
    if (scenarioSel) scenarioSel.value = state.scenario;
    const kbToggle = document.getElementById('keyboardToggle');
    if (kbToggle) kbToggle.checked = !!state.keyboard;
    document.documentElement.dataset.previewTheme = state.theme;
  }

  function updateFrame() {
    const size = SIZES[state.vp];
    frame.dataset.kind = size.kind;
    frame.style.setProperty('--vw', size.width + 'px');
    frame.style.setProperty('--vh', size.height + 'px');
    if (embed) return;
    const availW = Math.max(200, stage.clientWidth - 48);
    const availH = Math.max(200, stage.clientHeight - 40);
    const scale = Math.min(1, availW / size.width, availH / size.height);
    frame.style.setProperty('--stage-scale', String(Math.max(0.18, scale)));
  }

  function renderPrototype() {
    if (currentCleanup) { try { currentCleanup(); } catch (_) { /* noop */ } currentCleanup = null; }
    const size = SIZES[state.vp];
    const activeInside = mount.contains(document.activeElement);
    mount.innerHTML = '';
    mount.dataset.concept = state.concept;
    mount.dataset.screen = state.screen;
    mount.dataset.theme = state.theme;
    mount.dataset.viewport = state.vp;
    document.documentElement.dataset.prototypeTheme = state.theme;

    if (state.concept === 'baseline') {
      const img = new Image();
      img.className = 's3-baseline-img';
      img.alt = 'Released OpenHybrid 0.39.0 baseline, ' + state.screen + ' screen, ' + state.theme + ' theme, ' + size.label;
      img.src = '../../docs/design/studio-3.0/screenshots/baseline/' + state.theme + '/' + state.screen + '-' + state.vp + '.png';
      img.addEventListener('error', () => {
        mount.innerHTML = '<div class="s3-baseline-missing">Baseline capture for this viewport is being generated. Run <code>node scripts/studio3-capture.mjs</code> to refresh local evidence.</div>';
      }, { once: true });
      mount.appendChild(img);
    } else {
      const concept = window.STUDIO3_CONCEPTS && window.STUDIO3_CONCEPTS[state.concept];
      if (!concept) {
        mount.innerHTML = '<div class="s3-baseline-missing">Concept unavailable.</div>';
      } else {
        const app = document.createElement('div');
        app.className = 's3-app s3-concept-' + state.concept;
        app.dataset.theme = state.theme;
        app.dataset.screen = state.screen;
        mount.appendChild(app);
        const ctx = {
          data: DATA,
          concept: state.concept,
          screen: state.screen,
          theme: state.theme,
          athlete: state.athlete,
          scenario: state.scenario,
          appearance: state.appearance,
          accent: state.accent,
          custom: state.custom,
          surface: state.surface,
          season: state.season,
          seasonMode: state.seasonMode,
          seasonOverride: state.seasonOverride,
          seasonIntensity: state.seasonIntensity,
          icon: state.icon,
          keyboard: state.keyboard,
          today: state.today,
          viewport: { width: size.width, height: size.height, id: state.vp, kind: size.kind },
          freeze: embedParams.get('freeze') === '1',
          navigate(screen) {
            if (!ALL_SCREENS.some((s) => s.id === screen)) return;
            if (!isPerformance(state.concept) && !CORE_SCREENS.some((s) => s.id === screen)) return;
            state.screen = screen;
            syncHash(); renderChrome(); renderPrototype();
            if (!embed) mount.focus({ preventScroll: true });
          },
          setTheme(theme) {
            state.theme = ['light', 'dark', 'black', 'system'].includes(theme) ? theme : 'dark';
            syncHash(); renderChrome(); renderPrototype();
          },
        };
        currentCleanup = concept.render(app, ctx) || null;
      }
    }
    if (activeInside && !embed) mount.focus({ preventScroll: true });
  }

  function setState(partial) {
    Object.assign(state, partial);
    if (!isPerformance(state.concept) && !CORE_SCREENS.some((s) => s.id === state.screen)) state.screen = 'home';
    if (partial.concept && isPerformance(partial.concept) && !ALL_SCREENS.some((s) => s.id === state.screen)) state.screen = 'home';
    syncHash();
    renderChrome();
    updateFrame();
    renderPrototype();
  }

  function buildControls() {
    const conceptWrap = document.getElementById('conceptButtons');
    conceptWrap.innerHTML = Object.keys(CONCEPTS).map((id) => {
      const c = CONCEPTS[id];
      return '<button type="button" class="concept-btn" data-concept-opt="' + id + '" aria-pressed="false">' +
        '<span class="concept-btn__key" aria-hidden="true">' + c.key + '</span>' +
        '<span><span class="concept-btn__name">' + c.name + '</span><span class="concept-btn__sub">' + c.sub + '</span></span>' +
        '</button>';
    }).join('');
    conceptWrap.addEventListener('click', (event) => {
      const button = event.target.closest('[data-concept-opt]');
      if (button) setState({ concept: button.dataset.conceptOpt });
    });

    const screenWrap = document.getElementById('screenButtons');
    screenWrap.innerHTML = CORE_SCREENS.map((s) => '<button type="button" class="seg-btn" data-screen-opt="' + s.id + '" aria-pressed="false">' + s.label + '</button>').join('');
    screenWrap.addEventListener('click', (event) => {
      const button = event.target.closest('[data-screen-opt]');
      if (button) setState({ screen: button.dataset.screenOpt });
    });

    const extra = document.getElementById('extraScreenSelect');
    if (extra) {
      extra.innerHTML = '<option value="">More screens…</option>' + EXTRA_GROUPS.map((g) =>
        '<optgroup label="' + g.label + '">' + g.screens.map((s) => '<option value="' + s.id + '">' + s.label + '</option>').join('') + '</optgroup>'
      ).join('');
      extra.addEventListener('change', () => { if (extra.value) setState({ screen: extra.value }); });
    }

    const athleteSel = document.getElementById('athleteStateSelect');
    if (athleteSel) athleteSel.innerHTML = ATHLETE_STATES.map(([id, label]) => '<option value="' + id + '">' + label + '</option>').join('');
    if (athleteSel) athleteSel.addEventListener('change', () => setState({ athlete: athleteSel.value }));

    const scenarioSel = document.getElementById('sessionScenarioSelect');
    if (scenarioSel) scenarioSel.innerHTML = SCENARIOS.map(([id, label]) => '<option value="' + id + '">' + label + '</option>').join('');
    if (scenarioSel) scenarioSel.addEventListener('change', () => {
      const perf = isPerformance(state.concept);
      if (perf) {
        // Reset the active-session memory so the selected scenario takes effect.
        if (window.__PF_SESSION) window.__PF_SESSION.active = null;
      }
      setState({ scenario: scenarioSel.value });
    });
    const kbToggle = document.getElementById('keyboardToggle');
    if (kbToggle) kbToggle.addEventListener('change', () => setState({ keyboard: kbToggle.checked }));

    document.getElementById('themeButtons').addEventListener('click', (event) => {
      const button = event.target.closest('[data-theme-opt]');
      if (button) setState({ theme: button.dataset.themeOpt });
    });

    const sizeWrap = document.getElementById('sizeButtons');
    sizeWrap.innerHTML = SIZE_GROUPS.map((g) =>
      '<div class="size-group"><p class="size-group__label">' + g.label + '</p><div class="size-chips">' +
      g.sizes.map((s) => '<button type="button" class="size-chip" data-size-opt="' + s + '" aria-pressed="false" aria-label="' + SIZES[s].label + ' ' + g.label + ' canvas">' + s.replace('x', '×') + '</button>').join('') +
      '</div></div>'
    ).join('');
    sizeWrap.addEventListener('click', (event) => {
      const button = event.target.closest('[data-size-opt]');
      if (button) setState({ vp: button.dataset.sizeOpt });
    });
  }

  // Public API for automated visual checks and deep links.
  window.__studio3 = {
    get state() { return Object.assign({}, state); },
    set(partial) { setState(partial); },
    concepts: CONCEPTS,
    sizes: SIZES,
    coreScreens: CORE_SCREENS,
    extraScreens: EXTRA_SCREENS,
  };

  if (embed) {
    document.body.classList.add('embed');
    document.getElementById('previewRoot').classList.add('embed');
    renderChrome();
    updateFrame();
    renderPrototype();
    document.title = 'Studio 3.0 — ' + CONCEPTS[state.concept].name + ' — ' + state.screen;
  } else {
    buildControls();
    renderChrome();
    updateFrame();
    renderPrototype();
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => updateFrame());
      ro.observe(stage);
    }
    window.addEventListener('resize', updateFrame);
    window.addEventListener('hashchange', () => {
      const next = parseInitial();
      Object.assign(state, next);
      renderChrome(); updateFrame(); renderPrototype();
    });
  }
  window.__studio3Ready = true;
})();
