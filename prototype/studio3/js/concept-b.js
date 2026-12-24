/* Concept B — Performance Dashboard. Original prototype for Studio 3.0 Phase A. */
(function () {
  'use strict';

  const esc = (v) => S3.esc(v);
  const icon = (name, cls) => window.icon(name, cls);

  const TYPE_TAG = { strength: 'Strength', run: 'Run', hybrid: 'Hybrid', recovery: 'Recovery', rest: 'Rest' };
  const TYPE_ICON = { strength: 'dumbbell', run: 'run', hybrid: 'route', recovery: 'heart', rest: 'moon' };

  const ROUTINE_PREVIEWS = {
    upper: [
      { name: 'Barbell Bench Press', target: '4 × 5 @ 82.5 kg', last: '80 kg × 5', detail: 'Chest · Triceps' },
      { name: 'Barbell Row', target: '3 × 8 @ 72.5 kg', last: '70 kg × 8', detail: 'Back · Biceps' },
      { name: 'Overhead Press', target: '3 × 5 @ 47.5 kg', last: '45 kg × 5', detail: 'Shoulders · Triceps' },
    ],
    lower: [
      { name: 'Back Squat', target: '4 × 5 @ 105 kg', last: '102.5 kg × 5', detail: 'Quadriceps · Glutes' },
      { name: 'Romanian Deadlift', target: '3 × 8 @ 85 kg', last: '82.5 kg × 8', detail: 'Hamstrings · Glutes' },
      { name: 'Walking Lunge', target: '3 × 10 @ 24 kg', last: '22.5 kg × 10', detail: 'Quadriceps · Glutes' },
    ],
    'push-run': [
      { name: 'Incline Dumbbell Press', target: '3 × 10 @ 30 kg', last: '30 kg × 10', detail: 'Chest · Shoulders' },
      { name: 'Lateral Raise', target: '3 × 12 @ 12 kg', last: '12 kg × 12', detail: 'Shoulders' },
      { name: 'Cable Triceps Pushdown', target: '3 × 12 @ 25 kg', last: '25 kg × 12', detail: 'Triceps' },
      { name: 'Easy Run', target: '6 km conversational', last: '6.0 km · 33:12', detail: 'Endurance' },
    ],
    'long-run': [
      { name: 'Warm-up walk', target: '8 min easy', last: 'Completed', detail: 'Endurance' },
      { name: 'Long Run', target: '12 km conversational', last: '12.4 km · 5:11 /km', detail: 'Aerobic base' },
      { name: 'Easy walk home', target: '6 min', last: 'Completed', detail: 'Recovery' },
    ],
    'quick-lift': [
      { name: 'Barbell Bench Press', target: '3 × 5 @ 82.5 kg', last: '80 kg × 5', detail: 'Chest · Triceps' },
      { name: 'Barbell Row', target: '3 × 8 @ 72.5 kg', last: '70 kg × 8', detail: 'Back · Biceps' },
    ],
  };

  const KPI_META = [
    { id: 'volume', color: 'violet', values: [15.8, 16.4, 17.2, 18.6] },
    { id: 'sessions', color: 'green', values: [4, 4, 3, 4] },
    { id: 'running', color: 'cyan', values: [16.2, 18.0, 17.6, 18.4] },
    { id: 'readiness', color: 'amber', values: [76, 79, 81, 78, 84, 86, 82] },
  ];

  function render(app, ctx) {
    const D = ctx.data;
    const isNarrow = ctx.viewport.width < 700;
    const state = {
      activeExercise: 0,
      completed: { bench: 1, row: 0, ohp: 0 },
      logged: { bench: [{ w: 82.5, r: 5, rir: 2 }], row: [], ohp: [] },
      weight: { bench: D.exercises[0].suggested, row: D.exercises[1].suggested, ohp: D.exercises[2].suggested },
      reps: { bench: D.exercises[0].repsTarget, row: D.exercises[1].repsTarget, ohp: D.exercises[2].repsTarget },
      rir: { bench: 2, row: 2, ohp: 2 },
      elapsed: D.session.elapsedDefault,
      rest: D.session.restDefault,
      restTotal: 180,
      resting: true,
      paused: false,
      period: '4W',
      metric: 'strength',
      trainSelected: 'upper',
      planView: 'month',
      selectedDay: D.plans.calendarCells.find((c) => c.isToday).iso,
      moveSat: null,
      edits: { duration: 0, progression: 0, deload: 0 },
    };
    let timer = null;

    function navButtons(current, className) {
      return D.ui.nav.map((n) =>
        '<button type="button" class="' + className + '" data-nav="' + n.id + '"' +
        (n.id === current ? ' aria-current="page"' : '') + '>' +
        icon(n.icon) + '<span>' + esc(n.label) + '</span></button>'
      ).join('');
    }

    function brandMark() {
      return '<span class="b-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 2.6 20.4 7v10L12 21.4 3.6 17V7L12 2.6Z"/><path d="M8 14.2V9.8M12 15.4V8.6M16 14.2V9.8" stroke-linecap="round"/></svg></span>' +
        '<span class="b-wordmark">open<span>Hybrid</span></span>';
    }

    function rail(current) {
      return '<nav class="b-rail" aria-label="Desktop primary navigation">' +
        '<span class="b-rail__brand" aria-label="OpenHybrid">' + brandMark() + '</span>' +
        '<div class="b-rail__nav">' + navButtons(current, 'b-rail__item') + '</div>' +
        '<div class="b-rail__foot"><span class="b-avatar" title="Synthetic athlete">AM</span></div>' +
        '</nav>';
    }

    function topbar(screen) {
      const labels = { home: 'Overview', train: 'Train', progress: 'Progress', plans: 'Plans' };
      return '<header class="b-topbar">' +
        '<div class="b-topbar__left"><span class="b-topbar__brand">' + brandMark() + '</span>' +
          '<span class="b-crumb">' + esc(labels[screen] || 'Overview') + '</span></div>' +
        '<div class="b-topbar__right">' +
          '<span class="b-topbar__date">' + esc(D.shortDate) + '</span>' +
          '<span class="b-pill b-pill--green"><i aria-hidden="true"></i>' + D.readiness.score + ' · ' + esc(D.readiness.label) + '</span>' +
        '</div>' +
      '</header>';
    }

    function bottomNav(current) {
      return '<nav class="b-bottom" aria-label="Mobile primary navigation">' + navButtons(current, 'b-bottom__item') + '</nav>';
    }

    function shell(screen, content, opts) {
      const o = opts || {};
      return rail(screen) +
        '<div class="b-scroll' + (o.nav ? ' has-bottom-nav' : '') + (o.active ? ' is-active' : '') + '">' + content + '</div>' +
        (o.nav ? bottomNav(screen) : '');
    }

    function sheetHeaderIcon(name) {
      return icon(name);
    }

    // ── Home ───────────────────────────────────────────────────────────────
    function homeMarkup() {
      const dayTiles = D.weekDays.map((day) => {
        const status = day.status === 'today' ? ' today' : '';
        return '<li class="b-daytile b-type-' + day.type + status + '">' +
          '<span class="b-daytile__dow">' + day.dow + '</span>' +
          '<strong>' + day.num + '</strong>' +
          '<span class="b-daytile__label">' + esc(day.short) + '</span>' +
        '</li>';
      }).join('');
      const exerciseRows = D.exercises.map((ex) =>
        '<li><span class="b-ex-dot b-type-' + 'strength"></span><div><strong>' + esc(ex.name) + '</strong><small>' + ex.setsTarget + ' × ' + ex.repsTarget + ' · ' + ex.suggested + ' kg @ RIR ' + ex.rir + '</small></div><span class="b-chip b-chip--violet">' + ex.setsTarget + ' sets</span></li>'
      ).join('');
      const recentRows = D.recent.slice(0, 2).map((r) =>
        '<li><span class="b-type-icon b-type-bg-' + r.type + '">' + icon(TYPE_ICON[r.type]) + '</span><div><strong>' + esc(r.title) + '</strong><small>' + esc(r.date) + ' · ' + esc(r.stat) + '</small></div></li>'
      ).join('');
      const prRows = D.achievements.slice(0, 2).map((a) =>
        '<li><span>' + esc(a.label) + '</span><strong>' + esc(a.value) + '</strong><small>' + esc(a.meta) + '</small></li>'
      ).join('');

      const content = topbar('home') +
        '<main class="b-main b-home" id="main-content">' +
          '<header class="b-home-head"><h1>Overview</h1><p>Week ' + D.athlete.week + ' of ' + D.athlete.totalWeeks + ' · ' + esc(D.athlete.block) + ' block · Upper Strength today</p></header>' +
          '<div class="b-home-grid">' +
            '<section class="b-card b-ready b-area-ready" aria-labelledby="b-ready-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-ready-title">Readiness</p><p class="b-card__sub">Daily recovery signal</p></div><span class="b-pill b-pill--green"><i aria-hidden="true"></i>Primed</span></div>' +
              '<div class="b-ready__body">' +
                '<div class="b-ring-wrap">' + S3.ring(D.readiness.score, { size: 102, stroke: 9, className: 'b-ring b-ring--green', label: 'Readiness ' + D.readiness.score + ' out of 100' }) +
                  '<div class="b-ring-center"><strong>' + D.readiness.score + '</strong><span>/100</span></div></div>' +
                '<dl class="b-ready__stats">' +
                  '<div><dt>HRV</dt><dd>' + D.readiness.hrv + ' <small>ms</small></dd><em>' + esc(D.readiness.hrvDelta) + '</em></div>' +
                  '<div><dt>Resting HR</dt><dd>' + D.readiness.rhr + ' <small>bpm</small></dd><em>' + esc(D.readiness.rhrDelta) + '</em></div>' +
                  '<div><dt>Sleep</dt><dd>' + esc(D.readiness.sleep) + '</dd><em>' + esc(D.readiness.sleepDelta) + '</em></div>' +
                '</dl>' +
              '</div>' +
              '<div class="b-load">' +
                '<div class="b-load__head"><span>Training load</span><strong>' + D.readiness.load + '% · ' + esc(D.readiness.loadLabel) + '</strong></div>' +
                '<div class="b-load__track" role="img" aria-label="Training load ' + D.readiness.load + ' percent, moderate zone"><span class="b-load__zone" style="left:60%;width:15%"></span><span class="b-load__marker" style="left:' + D.readiness.load + '%"></span></div>' +
                '<div class="b-load__scale"><span>Rest</span><span>Moderate</span><span>High</span></div>' +
              '</div>' +
            '</section>' +

            '<section class="b-card b-today b-area-today" aria-labelledby="b-today-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow">Today · ' + esc(D.todaySession.plannedTime) + '</p><h2 id="b-today-title">' + esc(D.todaySession.title) + '</h2></div><span class="b-chip b-chip--violet">' + esc(D.todaySession.kicker) + '</span></div>' +
              '<div class="b-today__meta"><span>' + icon('clock') + D.todaySession.duration + '</span><span>' + icon('list') + D.todaySession.sets + ' sets</span><span>' + icon('chart') + esc(D.todaySession.volumeTarget) + '</span></div>' +
              '<ul class="b-ex-list">' + exerciseRows + '</ul>' +
              '<div class="b-today__actions">' +
                '<button type="button" class="b-btn b-btn--primary" data-nav="active">' + icon('play') + 'Start workout</button>' +
                '<button type="button" class="b-btn b-btn--ghost" data-nav="train">Preview</button>' +
              '</div>' +
            '</section>' +

            '<section class="b-card b-week b-area-week" aria-labelledby="b-week-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-week-title">Week ' + D.athlete.week + ' calendar</p><p class="b-card__sub">' + esc(D.weekSummary.label) + '</p></div><button type="button" class="b-linkbtn" data-nav="plans">Plan ' + icon('chevronRight') + '</button></div>' +
              '<ol class="b-week-strip">' + dayTiles + '</ol>' +
            '</section>' +

            '<section class="b-card b-coach b-area-coach" aria-labelledby="b-coach-title">' +
              '<div class="b-card__head"><div class="b-coach__tag">' + icon('spark') + '<span id="b-coach-title">Next best action</span></div><span class="b-chip b-chip--amber">Load</span></div>' +
              '<h3>Add <strong>2.5 kg</strong> to Bench Press</h3>' +
              '<p>Four sets of 5 at 80 kg at RIR 2 earns the increase. Keep RIR 2 and stop the set if bar speed drops.</p>' +
              '<button type="button" class="b-linkbtn b-linkbtn--accent" data-b-coach-why>Why this? ' + icon('arrowRight') + '</button>' +
            '</section>' +

            '<section class="b-card b-recent b-area-recent" aria-labelledby="b-recent-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-recent-title">Recent activity</p></div><span class="b-card__sub">Last 7 days</span></div>' +
              '<ul class="b-recent-list">' + recentRows + '</ul>' +
            '</section>' +

            '<section class="b-card b-prcard b-area-pr" aria-labelledby="b-pr-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-pr-title">Achievements</p></div><span class="b-card__sub">Synthetic PRs</span></div>' +
              '<ul class="b-pr-list">' + prRows + '</ul>' +
              '<p class="b-prcard__note">' + esc(D.achievements[2].value) + ' · ' + esc(D.achievements[2].meta) + '</p>' +
            '</section>' +
            '<section class="b-card b-pulse b-area-pulse" aria-labelledby="b-pulse-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-pulse-title">Training pulse</p><p class="b-card__sub">Load direction and daily readiness at a glance</p></div><span class="b-chip b-chip--cyan">Trend</span></div>' +
              '<div class="b-pulse__grid">' +
                '<div class="b-pulse__item">' +
                  '<div class="b-pulse__head"><span>Weekly strength volume</span><strong>18.6 t <em>+8%</em></strong></div>' +
                  '<div class="b-pulse__bars" role="img" aria-label="Weekly strength volume, last four weeks: 15.8, 16.4, 17.2 and 18.6 tonnes">' +
                    [15.8, 16.4, 17.2, 18.6].map((v) => '<span style="height:' + Math.round((v / 18.6) * 100) + '%"></span>').join('') +
                  '</div>' +
                  '<div class="b-pulse__axis" aria-hidden="true"><span>W-3</span><span>W-2</span><span>W-1</span><span>Last</span></div>' +
                '</div>' +
                '<div class="b-pulse__item">' +
                  '<div class="b-pulse__head"><span>Readiness · 7 days</span><strong>82 <em>today</em></strong></div>' +
                  '<div class="b-pulse__bars b-pulse__bars--readiness" role="img" aria-label="Readiness over the last seven days: ' + D.readiness.trend.map((d) => d.day + ' ' + d.value).join(', ') + '">' +
                    D.readiness.trend.map((d, i) => '<span class="' + (i === D.readiness.trend.length - 1 ? 'is-now' : '') + '" style="height:' + Math.max(24, Math.round(((d.value - 70) / 20) * 100)) + '%"></span>').join('') +
                  '</div>' +
                  '<div class="b-pulse__axis" aria-hidden="true">' + D.readiness.trend.map((d) => '<span>' + d.day.slice(0, 1) + '</span>').join('') + '</div>' +
                '</div>' +
                '<div class="b-pulse__note">' +
                  '<p><strong>Volume is climbing steadily.</strong> Three consecutive weeks above the 4-week average.</p>' +
                  '<p><strong>Readiness never dipped below 76.</strong> You enter Build week 5 with a green signal.</p>' +
                '</div>' +
              '</div>' +
            '</section>' +
          '</div>' +
        '</main>';
      return shell('home', content, { nav: true });
    }

    // ── Train ──────────────────────────────────────────────────────────────
    function trainMarkup() {
      const selected = D.train.routines.find((r) => r.id === state.trainSelected) || D.train.routines[0];
      const preview = ROUTINE_PREVIEWS[selected.id] || [];
      const quick = D.train.quickStart.map((q) =>
        '<button type="button" class="b-quick b-quick--' + q.type + '" data-b-quick="' + q.id + '">' +
          '<span class="b-quick__icon">' + icon(q.icon) + '</span>' +
          '<span><strong>' + esc(q.title) + '</strong><small>' + esc(q.detail) + '</small></span>' +
          icon('arrowRight') +
        '</button>'
      ).join('');
      const routineButtons = D.train.routines.map((r) =>
        '<button type="button" class="b-routine' + (r.id === selected.id ? ' is-selected' : '') + '" data-b-routine="' + r.id + '" aria-pressed="' + (r.id === selected.id) + '">' +
          '<span class="b-type-icon b-type-bg-' + r.type + '">' + icon(TYPE_ICON[r.type] || 'dumbbell') + '</span>' +
          '<span class="b-routine__info"><strong>' + esc(r.title) + '<em class="b-chip b-chip--' + (r.badge === 'Today' ? 'violet' : 'muted') + '">' + esc(r.badge) + '</em></strong><small>' + esc(r.meta) + '</small><small class="b-routine__last">' + esc(r.last) + '</small></span>' +
          icon('chevronRight') +
        '</button>'
      ).join('');
      const previewRows = preview.map((ex, i) =>
        '<li><span class="b-preview-index">' + String(i + 1).padStart(2, '0') + '</span>' +
          '<div class="b-preview-info"><strong>' + esc(ex.name) + '</strong><small>' + esc(ex.detail) + '</small></div>' +
          '<div class="b-preview-target"><span>Target</span><strong>' + esc(ex.target) + '</strong><small>Last ' + esc(ex.last) + '</small></div>' +
        '</li>'
      ).join('');

      const content = topbar('train') +
        '<main class="b-main b-train" id="main-content">' +
          '<header class="b-page-head">' +
            '<div><p class="b-eyebrow">Train</p><h1>Session launchpad</h1><p>Start fast, inspect the target, or open a saved routine.</p></div>' +
            '<div class="b-head-meta"><span class="b-chip b-chip--cyan">Week 5 · Build</span><span class="b-chip b-chip--muted">Upper Strength today</span></div>' +
          '</header>' +
          '<section class="b-train-today" aria-label="Today’s scheduled session">' +
            '<div class="b-train-today__text"><span class="b-type-icon b-type-bg-strength">' + icon('dumbbell') + '</span><div><p class="b-eyebrow">Next scheduled · Today ' + esc(D.todaySession.plannedTime) + '</p><h2>Upper Strength</h2><p>55 min · 10 sets · Bench Press, Barbell Row, Overhead Press</p></div></div>' +
            '<div class="b-train-today__actions"><button type="button" class="b-btn b-btn--primary" data-nav="active">' + icon('play') + 'Start today</button><button type="button" class="b-btn b-btn--ghost" data-nav="plans">View plan</button></div>' +
          '</section>' +
          '<section class="b-quick-section" aria-labelledby="b-quick-title">' +
            '<div class="b-section-head"><h2 id="b-quick-title">Quick start</h2><span>No routine required</span></div>' +
            '<div class="b-quick-grid">' + quick + '</div>' +
          '</section>' +
          '<div class="b-train-grid">' +
            '<section class="b-card b-routines" aria-labelledby="b-routines-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-routines-title">Saved routines</p><p class="b-card__sub">' + D.train.routines.length + ' routines · tap to preview</p></div><span class="b-chip b-chip--muted">' + icon('list') + 'List</span></div>' +
              '<div class="b-routine-list">' + routineButtons + '</div>' +
            '</section>' +
            '<section class="b-card b-preview" aria-live="polite" aria-labelledby="b-preview-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow">Routine preview</p><h2 id="b-preview-title">' + esc(selected.title) + '</h2><p class="b-card__sub">' + esc(selected.meta) + '</p></div><span class="b-chip b-chip--' + (selected.type === 'run' ? 'cyan' : selected.type === 'hybrid' ? 'amber' : 'violet') + '">' + esc(TYPE_TAG[selected.type] || 'Strength') + '</span></div>' +
              '<p class="b-preview__last">' + esc(selected.last) + '</p>' +
              '<ul class="b-preview-list">' + previewRows + '</ul>' +
              '<div class="b-preview__actions">' +
                '<button type="button" class="b-btn b-btn--primary" data-b-routine-start="' + esc(selected.id) + '">' + icon('play') + 'Start routine</button>' +
                '<button type="button" class="b-btn b-btn--ghost" data-b-routine-info="' + esc(selected.id) + '">Session details</button>' +
              '</div>' +
            '</section>' +
          '</div>' +
        '</main>';
      return shell('train', content, { nav: true });
    }

    // ── Active workout ─────────────────────────────────────────────────────
    function activeExercise() { return D.exercises[state.activeExercise]; }
    function totalCompleted() { return D.exercises.reduce((s, ex) => s + (state.completed[ex.id] || 0), 0); }
    function allDone() { return totalCompleted() >= D.session.totalSets; }
    function nextIncompleteIndex(from) {
      for (let step = 1; step <= D.exercises.length; step += 1) {
        const idx = (from + step) % D.exercises.length;
        if ((state.completed[D.exercises[idx].id] || 0) < D.exercises[idx].setsTarget) return idx;
      }
      return from;
    }
    function volumeSoFar() {
      return D.exercises.reduce((sum, ex) => sum + (state.logged[ex.id] || []).reduce((s, set) => s + set.w * set.r, 0), 0);
    }
    function tickerUpdate() {
      const el = app.querySelector('.b-elapsed');
      if (el) el.textContent = S3.fmtTime(state.elapsed, true);
      const time = app.querySelector('.b-rest-time');
      if (time) time.textContent = S3.fmtTime(state.rest);
      const fill = app.querySelector('.b-rest-fill');
      if (fill) fill.style.width = Math.max(0, Math.min(100, (state.rest / state.restTotal) * 100)) + '%';
      const ring = app.querySelector('.b-rest-ring-wrap .b-ring__value');
      if (ring) {
        const r = Number(ring.getAttribute('r'));
        const c = 2 * Math.PI * r;
        const dash = Math.max(0, Math.min(1, state.rest / state.restTotal)) * c;
        ring.setAttribute('stroke-dasharray', dash.toFixed(2) + ' ' + c.toFixed(2));
      }
      const stripVol = app.querySelector('.b-strip-volume');
      if (stripVol) stripVol.textContent = Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg';
      const sideVol = app.querySelector('.b-side-volume');
      if (sideVol) sideVol.textContent = Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg';
      const sideElapsed = app.querySelector('.b-session-elapsed');
      if (sideElapsed) sideElapsed.textContent = S3.fmtTime(state.elapsed, true);
    }

    function activeMarkup() {
      const ex = activeExercise();
      const exId = ex.id;
      const done = state.completed[exId] || 0;
      const total = totalCompleted();
      const pct = Math.round((total / D.session.totalSets) * 100);
      const restHidden = !state.resting || allDone();

      const exTabs = D.exercises.map((item, idx) => {
        const c = state.completed[item.id] || 0;
        const cls = 'b-exrail__tab' + (idx === state.activeExercise ? ' is-active' : '') + (c >= item.setsTarget ? ' is-done' : '');
        return '<button type="button" class="' + cls + '" data-b-ex="' + idx + '" aria-pressed="' + (idx === state.activeExercise) + '">' +
          '<span class="b-exrail__num">' + String(idx + 1).padStart(2, '0') + '</span>' +
          '<span class="b-exrail__name">' + esc(item.short) + '</span>' +
          '<span class="b-exrail__sets">' + c + '/' + item.setsTarget + '</span>' +
        '</button>';
      }).join('');

      let ledgerRows = '';
      for (let i = 0; i < ex.setsTarget; i += 1) {
        const isDone = i < done;
        const isNext = i === done;
        const loggedSet = isDone ? (state.logged[exId][i] || { w: ex.suggested, r: ex.repsTarget, rir: ex.rir }) : null;
        const weight = isDone ? loggedSet.w : (i === done ? Number(state.weight[exId]) || ex.suggested : ex.suggested);
        const reps = isDone ? loggedSet.r : (i === done ? Number(state.reps[exId]) || ex.repsTarget : ex.repsTarget);
        const rirVal = isDone ? loggedSet.rir : (i === done ? state.rir[exId] : ex.rir);
        ledgerRows += '<tr class="' + (isDone ? 'is-done' : isNext ? 'is-next' : 'is-upcoming') + '">' +
          '<th scope="row">' + (i + 1) + '</th>' +
          '<td>' + weight + ' <small>kg</small></td>' +
          '<td>' + reps + '</td>' +
          '<td><span class="b-rir-pill">' + rirVal + '</span></td>' +
          '<td>' + (isDone ? '<span class="b-status b-status--done">' + icon('check') + 'Done</span>' : isNext ? '<span class="b-status b-status--next">Next</span>' : '<span class="b-status b-status--todo">Planned</span>') + '</td>' +
        '</tr>';
      }

      const rirButtons = [4, 3, 2, 1, 0].map((v) =>
        '<button type="button" class="b-rir-btn" data-b-rir="' + v + '" aria-pressed="' + (state.rir[exId] === v) + '" aria-label="RIR ' + v + '">' + v + '</button>'
      ).join('');
      const rirHint = state.rir[exId] === 0 ? 'to failure' : state.rir[exId] + ' rep' + (state.rir[exId] === 1 ? '' : 's') + ' in reserve';
      const weightVal = state.weight[exId];
      const repsVal = state.reps[exId];

      const form = allDone()
        ? '<div class="b-complete"><span class="b-complete__icon">' + icon('checkCircle') + '</span><h2>All 10 sets logged</h2><p>Every planned working set is in. Review the session or finish.</p><button type="button" class="b-btn b-btn--primary b-btn--wide" data-b-finish>' + icon('check') + 'Finish workout</button></div>'
        : '<form class="b-set-form" data-b-form novalidate>' +
            '<div class="b-set-grid">' +
              '<label class="b-input-card"><span class="b-input-card__label">Weight</span><span class="b-input-card__line"><input data-b-weight type="number" inputmode="decimal" step="0.5" min="0" value="' + weightVal + '" aria-label="Weight in kilograms"><small>kg</small></span></label>' +
              '<label class="b-input-card"><span class="b-input-card__label">Reps</span><span class="b-input-card__line"><input data-b-reps type="number" inputmode="numeric" step="1" min="0" value="' + repsVal + '" aria-label="Repetitions"><small>reps</small></span></label>' +
            '</div>' +
            '<div class="b-rir-row">' +
              '<div class="b-rir-row__label"><span>RIR</span><small>' + esc(rirHint) + '</small></div>' +
              '<div class="b-rir-scale" role="group" aria-label="Reps in reserve">' + rirButtons + '</div>' +
            '</div>' +
            '<button type="submit" class="b-btn b-btn--primary b-btn--wide b-log-btn" data-b-log>' +
              '<span>' + icon('check') + 'Log set ' + (done + 1) + '</span><small>' + weightVal + ' kg × ' + repsVal + '</small>' +
            '</button>' +
          '</form>';

      const details = '<details class="b-card b-details">' +
        '<summary><span class="b-details__title">' + icon('info') + '<span>Coach notes &amp; cues</span></span><span class="b-details__meta">RIR ' + ex.rir + ' · ' + esc(ex.muscle) + '</span></summary>' +
        '<div class="b-details__body">' +
          '<p class="b-details__coach">' + esc(ex.coach) + '</p>' +
          '<div class="b-details__grid"><div><p class="b-eyebrow">Setup</p><p>' + esc(ex.setup) + '</p></div>' +
          '<div><p class="b-eyebrow">Cues</p><ul>' + ex.cues.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul></div></div>' +
          '<p class="b-details__safety">' + icon('shield') + esc(ex.safety) + '</p>' +
        '</div>' +
      '</details>';

      const side = '<aside class="b-side" aria-label="Session overview">' +
        '<section class="b-card b-session-card">' +
          '<div class="b-card__head"><div><p class="b-eyebrow">Session</p><p class="b-card__sub">Live totals</p></div><span class="b-chip b-chip--violet">Week 5</span></div>' +
          '<dl class="b-session-stats">' +
            '<div><dt>Elapsed</dt><dd class="b-session-elapsed">' + S3.fmtTime(state.elapsed, true) + '</dd></div>' +
            '<div><dt>Sets</dt><dd>' + total + ' <small>/ ' + D.session.totalSets + '</small></dd></div>' +
            '<div><dt>Volume</dt><dd class="b-side-volume">' + Math.round(volumeSoFar()).toLocaleString('en-AU') + ' <small>kg</small></dd></div>' +
            '<div><dt>Avg RIR</dt><dd>2.0</dd></div>' +
          '</dl>' +
          '<div class="b-session-progress"><span style="width:' + pct + '%"></span></div>' +
          '<p class="b-session-note">' + esc(D.session.weekLabel) + ' · ' + esc(D.session.planName) + '</p>' +
        '</section>' +
        '<section class="b-card b-upnext">' +
          '<p class="b-eyebrow">Exercise queue</p>' +
          '<ol class="b-upnext__list">' +
            D.exercises.map((item, idx) => {
              const c = state.completed[item.id] || 0;
              return '<li class="' + (idx === state.activeExercise ? 'is-current' : '') + (c >= item.setsTarget ? ' is-done' : '') + '">' +
                '<span class="b-upnext__num">' + String(idx + 1).padStart(2, '0') + '</span><div><strong>' + esc(item.short) + '</strong><small>' + item.setsTarget + ' × ' + item.repsTarget + ' @ ' + item.suggested + ' kg</small></div>' +
                '<span class="b-upnext__count">' + c + '/' + item.setsTarget + '</span></li>';
            }).join('') +
          '</ol>' +
        '</section>' +
      '</aside>';

      const activebar = '<header class="b-activebar">' +
        '<div class="b-activebar__row">' +
          '<button type="button" class="b-iconbtn" data-nav="home" aria-label="Back to Home">' + icon('chevronLeft') + '</button>' +
          '<div class="b-activebar__title"><strong>' + esc(D.session.name) + '</strong><span>' + esc(D.session.weekLabel) + '</span></div>' +
          '<div class="b-activebar__right"><span class="b-elapsed" aria-label="Elapsed time">' + S3.fmtTime(state.elapsed, true) + '</span>' +
            '<button type="button" class="b-iconbtn" data-b-pause aria-label="' + (state.paused ? 'Resume workout' : 'Pause workout') + '" aria-pressed="' + state.paused + '">' + icon(state.paused ? 'play' : 'pause') + '</button></div>' +
        '</div>' +
        '<div class="b-activebar__progress"><span style="width:' + pct + '%"></span></div>' +
      '</header>';
      const sessionStrip = '<div class="b-session-strip">' +
        '<span><strong>' + total + '</strong> / ' + D.session.totalSets + ' sets</span>' +
        '<span>Volume <strong class="b-strip-volume">' + Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg</strong></span>' +
        '<span class="b-session-strip__next">Next <strong>' + (allDone() ? 'Finish' : esc(ex.short)) + '</strong></span>' +
      '</div>';

      const rest = '<div class="b-rest' + (restHidden ? ' is-hidden' : '') + '">' +
        '<div class="b-rest__inner">' +
          '<div class="b-rest-ring-wrap">' + S3.ring((state.rest / state.restTotal) * 100, { size: 40, stroke: 4, className: 'b-ring b-ring--cyan', label: 'Rest progress' }) + icon('timer') + '</div>' +
          '<div class="b-rest__text"><span class="b-eyebrow">Rest timer</span><strong class="b-rest-time">' + S3.fmtTime(state.rest) + '</strong></div>' +
          '<div class="b-rest__track" role="progressbar" aria-label="Rest time remaining" aria-valuemin="0" aria-valuemax="' + state.restTotal + '" aria-valuenow="' + Math.max(0, state.rest) + '"><span class="b-rest-fill" style="width:' + Math.max(0, Math.min(100, (state.rest / state.restTotal) * 100)) + '%"></span></div>' +
          '<div class="b-rest__actions"><button type="button" class="b-rest__btn" data-b-rest-plus>+30s</button><button type="button" class="b-rest__btn b-rest__btn--skip" data-b-rest-skip>Skip</button></div>' +
        '</div>' +
      '</div>';

      const content = activebar +
        '<div class="b-scroll b-workout-scroll' + (restHidden ? '' : ' has-rest') + '">' +
          sessionStrip +
          '<div class="b-workout-grid">' +
            '<div class="b-exrail" role="group" aria-label="Exercises">' + exTabs + '</div>' +
            '<main class="b-logger" id="main-content">' +
              '<section class="b-card b-log-card" aria-labelledby="b-ex-title">' +
                '<div class="b-card__head"><div><p class="b-eyebrow">Exercise ' + String(state.activeExercise + 1).padStart(2, '0') + ' / ' + String(D.exercises.length).padStart(2, '0') + ' · ' + esc(ex.muscle) + '</p><h1 id="b-ex-title">' + esc(ex.name) + '</h1></div><span class="b-chip b-chip--violet">Strength</span></div>' +
                '<div class="b-target-strip">' +
                  '<div><span class="b-target-strip__label">Previous</span><strong>' + esc(ex.previousLabel) + '</strong><small>Last week · RIR ' + ex.previousSets[ex.previousSets.length - 1].rir + '</small></div>' +
                  '<div class="b-target-strip__suggest"><span class="b-target-strip__label">Suggested</span><strong>' + ex.suggested + ' kg × ' + ex.repsTarget + '</strong><small>+2.5 kg · RIR ' + ex.rir + '</small></div>' +
                '</div>' +
                form +
              '</section>' +
              '<section class="b-card b-ledger-card" aria-labelledby="b-ledger-title">' +
                '<div class="b-card__head"><div><p class="b-eyebrow" id="b-ledger-title">Today’s set log</p><p class="b-card__sub">' + done + ' of ' + ex.setsTarget + ' sets complete</p></div><span class="b-chip b-chip--green">' + done + '/' + ex.setsTarget + '</span></div>' +
                '<div class="b-table-wrap"><table class="b-table"><caption class="b-sr">' + esc(ex.name) + ' sets for today</caption>' +
                  '<thead><tr><th scope="col">Set</th><th scope="col">Weight</th><th scope="col">Reps</th><th scope="col">RIR</th><th scope="col">Status</th></tr></thead>' +
                  '<tbody>' + ledgerRows + '</tbody></table></div>' +
              '</section>' +
              details +
            '</main>' +
            side +
          '</div>' +
        '</div>' + rest;
      return rail('active') + content;
    }

    // ── Progress ───────────────────────────────────────────────────────────
    function progressMarkup() {
      const P = D.progress;
      const metricUnknown = state.metric === 'conditioning';
      const metric = metricUnknown ? null : P.metrics[state.metric];
      const periods = P.periodOrder.map((p) =>
        '<button type="button" class="b-seg__btn" data-b-period="' + p + '" aria-pressed="' + (state.period === p) + '" aria-label="' + esc(P.periods[p].label) + '">' + p + '</button>'
      ).join('');
      const metricChoices = P.metricOrder.concat(['conditioning']);
      const metricButtons = metricChoices.map((m) => {
        const label = m === 'conditioning' ? 'Conditioning' : P.metrics[m].label;
        return '<button type="button" class="b-chipbtn' + (state.metric === m ? ' is-active' : '') + '" data-b-metric="' + m + '" aria-pressed="' + (state.metric === m) + '">' + esc(label) + '</button>';
      }).join('');

      let mainBody = '';
      if (metricUnknown) {
        mainBody =
          '<section class="b-card b-empty" aria-labelledby="b-empty-title">' +
            '<span class="b-empty__icon">' + icon('info') + '</span>' +
            '<p class="b-eyebrow">Conditioning · ' + esc(P.periods[state.period].label) + '</p>' +
            '<h2 id="b-empty-title">No conditioning sessions logged</h2>' +
            '<p>There are no conditioning records for this period. Nothing has been estimated, inferred or filled in. Log a conditioning session or switch back to a metric with data.</p>' +
            '<button type="button" class="b-btn b-btn--primary" data-b-metric="strength">View strength trend</button>' +
          '</section>';
      } else {
        const pts = P.points(state.metric, state.period);
        const first = pts[0].value, last = pts[pts.length - 1].value;
        const count = P.periods[state.period].count;
        const series = P.series[state.metric];
        const priorPts = count * 2 <= series.length ? series.slice(-count * 2, -count) : null;
        let compareText = 'Prior period not available';
        if (priorPts) {
          const prevLast = priorPts[priorPts.length - 1];
          if (metric.deltaMode === 'pct') {
            const pct = ((last - prevLast) / prevLast) * 100;
            compareText = (pct >= 0 ? '+' : '−') + Math.abs(pct).toFixed(1) + '% vs prior period';
          } else {
            const diff = last - prevLast;
            compareText = (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(1) + ' ' + metric.unit + ' vs prior period';
          }
        }
        const diff = last - first;
        const deltaText = metric.deltaMode === 'pct'
          ? (diff >= 0 ? '+' : '−') + Math.abs(Math.round((diff / first) * 100)) + '%'
          : (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(1) + ' ' + metric.unit;
        const formatted = metric.format(last);
        const sp = formatted.indexOf(' ');
        const bigValue = sp > 0 ? formatted.slice(0, sp) : formatted;
        const bigUnit = sp > 0 ? formatted.slice(sp + 1) : '';
        const chartW = isNarrow ? 330 : 720;
        const chartH = isNarrow ? 190 : 255;
        const chart = S3.makeChart(pts, {
          width: chartW, height: chartH, padLeft: isNarrow ? 36 : 46, padRight: 14, padTop: 16, padBottom: 28,
          className: 'b-chart', label: metric.title + ', ' + P.periods[state.period].label, area: true, smooth: true,
          xLabels: isNarrow ? 3 : 5, format: (v) => (metric.unit === 't' ? v.toFixed(1) : Math.round(v)),
        }).svg;
        const kpiTiles = KPI_META.map((meta) => {
          const k = P.kpis.find((item) => item.id === meta.id);
          return '<article class="b-kpi b-kpi--' + meta.color + '">' +
            '<div class="b-kpi__top"><span>' + esc(k.label) + '</span>' + S3.sparkline(meta.values, { width: 74, height: 28, className: 'b-spark', label: k.label + ' trend' }) + '</div>' +
            '<strong>' + esc(k.value) + '</strong>' +
            '<div class="b-kpi__foot"><span class="b-delta b-delta--' + (k.direction === 'down' ? 'down' : k.direction === 'flat' ? 'flat' : 'up') + '">' + esc(k.delta) + '</span><small>' + esc(k.note) + '</small></div>' +
          '</article>';
        }).join('');
        const muscleColors = ['cyan', 'violet', 'green', 'amber', 'orange', 'pink', 'slate'];
        const muscleRows = P.muscle.map((m, i) =>
          '<li><div class="b-muscle__row"><span><i class="b-muscle__dot b-bg--' + muscleColors[i % muscleColors.length] + '"></i>' + esc(m.group) + '</span><span><strong>' + m.pct + '%</strong><small>' + m.sets + ' sets</small></span></div>' +
          '<div class="b-muscle__track"><span class="b-bg--' + muscleColors[i % muscleColors.length] + '" style="width:' + m.pct + '%"></span></div></li>'
        ).join('');
        const prRows = P.prs.map((pr) =>
          '<tr><th scope="row">' + esc(pr.exercise) + '</th><td>' + esc(pr.best) + '</td><td>' + esc(pr.est) + '</td><td><span class="b-chip b-chip--' + (pr.group === 'running' ? 'cyan' : 'violet') + '">' + (pr.group === 'running' ? 'Run' : 'Lift') + '</span></td></tr>'
        ).join('');
        const runWeeks = P.endurance.weekly;
        const maxRun = Math.max.apply(null, runWeeks);
        const runBars = runWeeks.slice(-8).map((v, i) =>
          '<span class="b-runbar" style="height:' + Math.round((v / maxRun) * 100) + '%" title="' + v.toFixed(1) + ' km"></span>'
        ).join('');
        mainBody =
          '<section class="b-kpis" aria-label="Key metrics">' + kpiTiles + '</section>' +
          '<div class="b-progress-grid">' +
            '<section class="b-card b-chart-card" aria-labelledby="b-chart-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-chart-title">' + esc(metric.title) + '</p><div class="b-bigvalue"><strong>' + esc(bigValue) + '</strong><span>' + esc(bigUnit) + '</span></div></div>' +
                '<div class="b-chart-delta"><span class="b-delta b-delta--up">' + esc(deltaText) + '</span><small>over ' + esc(P.periods[state.period].label) + '</small><small class="b-compare">' + esc(compareText) + '</small></div></div>' +
              '<div class="b-chart-wrap">' + chart + '</div>' +
              '<p class="b-card__note">' + esc(metric.note) + '</p>' +
            '</section>' +
            '<section class="b-card b-muscle" aria-labelledby="b-muscle-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-muscle-title">Muscle distribution</p><p class="b-card__sub">' + P.muscleSummary.sets + ' working sets · last 4 weeks</p></div><span class="b-chip b-chip--cyan">Balance</span></div>' +
              '<ul class="b-muscle__list">' + muscleRows + '</ul>' +
              '<p class="b-card__note">' + esc(P.muscleSummary.note) + '</p>' +
            '</section>' +
            '<section class="b-card b-pr-tablecard" aria-labelledby="b-pr-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-pr-title">Personal records</p><p class="b-card__sub">Best completed sets · estimates labelled</p></div><span class="b-chip b-chip--violet">6 records</span></div>' +
              '<div class="b-table-wrap"><table class="b-table b-table--prs"><thead><tr><th scope="col">Exercise</th><th scope="col">Best</th><th scope="col">Est. 1RM / pace</th><th scope="col">Type</th></tr></thead><tbody>' + prRows + '</tbody></table></div>' +
            '</section>' +
            '<section class="b-card b-endurance-card" aria-labelledby="b-endurance-title">' +
              '<div class="b-card__head"><div><p class="b-eyebrow" id="b-endurance-title">Endurance</p><p class="b-card__sub">Completed runs only</p></div><span class="b-chip b-chip--cyan">Run</span></div>' +
              '<dl class="b-endurance-stats"><div><dt>5K best</dt><dd>' + P.endurance.best5k + '</dd></div><div><dt>10K best</dt><dd>' + P.endurance.best10k + '</dd></div><div><dt>Longest</dt><dd>' + P.endurance.longest + '</dd></div><div><dt>Last 4 wks</dt><dd>' + P.endurance.distance + '</dd></div></dl>' +
              '<div class="b-runbars" role="img" aria-label="Weekly running distance, last 8 weeks: ' + runWeeks.slice(-8).join(', ') + ' kilometres">' + runBars + '</div>' +
              '<p class="b-card__note">' + esc(P.endurance.runs) + ' runs · ' + esc(P.endurance.avgPace) + ' average · ' + esc(P.endurance.note) + '</p>' +
            '</section>' +
          '</div>';
      }

      const content = topbar('progress') +
        '<main class="b-main b-progress" id="main-content">' +
          '<header class="b-page-head">' +
            '<div><p class="b-eyebrow">Progress</p><h1>Training analytics</h1><p>Load, consistency and endurance — measured, not guessed.</p></div>' +
            '<div class="b-head-meta"><span class="b-chip b-chip--muted">Updated today</span><span class="b-chip b-chip--green">4-week block</span></div>' +
          '</header>' +
          '<div class="b-filterbar">' +
            '<div class="b-seg" role="group" aria-label="Time period">' + periods + '</div>' +
            '<div class="b-filter-chips" role="group" aria-label="Metric">' + metricButtons + '</div>' +
          '</div>' +
          mainBody +
        '</main>';
      return shell('progress', content, { nav: true });
    }

    // ── Plans ──────────────────────────────────────────────────────────────
    function planCells() {
      const cells = D.plans.calendarCells.map((c) => Object.assign({}, c));
      if (state.moveSat === 'friday' || state.moveSat === 'sunday') {
        const sat = cells.find((c) => c.iso === '2026-12-05');
        const targetIso = state.moveSat === 'friday' ? '2026-12-04' : '2026-12-06';
        const target = cells.find((c) => c.iso === targetIso);
        Object.assign(sat, { type: 'recovery', title: 'Recovery', short: 'Recovery', meta: state.moveSat === 'friday' ? '20 min shakeout' : 'Easy walk' });
        Object.assign(target, { type: 'run', title: 'Long Run', short: 'Long run', meta: '12 km · conversational' });
      }
      return cells;
    }

    function plansMarkup() {
      const P = D.plans;
      const cells = planCells();
      const selected = cells.find((c) => c.iso === state.selectedDay) || cells[0];
      const selectedDate = new Date(selected.iso + 'T12:00:00Z').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

      const weekCells = cells.filter((c) => c.iso >= '2026-11-30' && c.iso <= '2026-12-06');
      const weekRows = weekCells.map((c) => {
        const isSelected = c.iso === state.selectedDay;
        return '<button type="button" class="b-weekrow' + (isSelected ? ' is-selected' : '') + (c.isToday ? ' is-today' : '') + '" data-b-day="' + c.iso + '" aria-pressed="' + isSelected + '">' +
          '<span class="b-weekrow__date"><strong>' + c.dow + '</strong><small>' + c.num + ' Dec</small></span>' +
          '<span class="b-type-icon b-type-bg-' + c.type + '">' + icon(TYPE_ICON[c.type] || 'moon') + '</span>' +
          '<span class="b-weekrow__info"><strong>' + esc(c.title) + '</strong><small>' + esc(c.meta) + '</small></span>' +
          '<span class="b-chip b-chip--' + (c.isToday ? 'cyan' : c.type === 'run' ? 'cyan' : c.type === 'strength' ? 'violet' : c.type === 'hybrid' ? 'amber' : 'muted') + '">' + (c.isToday ? 'Today' : esc(TYPE_TAG[c.type] || 'Day')) + '</span>' +
        '</button>';
      }).join('');

      const monthCells = cells.map((c) => {
        const isSelected = c.iso === state.selectedDay;
        const classes = 'b-monthcell b-type-' + c.type + (isSelected ? ' is-selected' : '') + (c.isToday ? ' is-today' : '') + (!c.inMonth ? ' is-out' : '');
        return '<button type="button" class="' + classes + '" data-b-day="' + c.iso + '" aria-pressed="' + isSelected + '" aria-label="' + esc(c.dow + ' ' + c.num + ' ' + c.title + (c.isToday ? ', today' : '')) + '">' +
          '<span class="b-monthcell__num">' + c.num + '</span>' +
          (c.type !== 'rest' ? '<span class="b-monthcell__tag"></span>' : '') +
        '</button>';
      }).join('');

      const selectedActions = selected.isToday && selected.type === 'strength'
        ? '<button type="button" class="b-btn b-btn--soft" data-nav="active">' + icon('play') + 'Start ' + esc(selected.title) + '</button>'
        : selected.type !== 'rest' && selected.type !== 'recovery'
          ? '<button type="button" class="b-btn b-btn--soft" data-b-session="' + selected.iso + '">' + icon('info') + 'Session details</button>'
          : '';

      const weekBlocks = Array.from({ length: P.weeks }, (_, i) => {
        const weekNo = i + 1;
        const block = P.blocks.find((b) => weekNo >= b.range[0] && weekNo <= b.range[1]);
        const cls = weekNo < P.currentWeek ? 'is-done' : weekNo === P.currentWeek ? 'is-current' : 'is-upcoming';
        return '<li class="' + cls + '"><span>W' + weekNo + '</span><small>' + esc(block ? block.name.slice(0, 4) : '') + '</small></li>';
      }).join('');

      const upcoming = P.upcoming.map((u) =>
        '<li><button type="button" class="b-upcoming' + (u.iso === state.selectedDay ? ' is-selected' : '') + '" data-b-day="' + u.iso + '">' +
          '<span class="b-type-icon b-type-bg-' + u.type + '">' + icon(TYPE_ICON[u.type] || 'dumbbell') + '</span>' +
          '<span class="b-upcoming__info"><strong>' + esc(u.title) + '</strong><small>' + esc(u.when) + ' · ' + esc(u.detail) + '</small></span>' +
          icon('chevronRight') +
        '</button></li>'
      ).join('');

      const content = topbar('plans') +
        '<main class="b-main b-plans" id="main-content">' +
          '<header class="b-page-head b-page-head--plans">' +
            '<div><p class="b-eyebrow">Plans</p><h1>' + esc(P.name) + '</h1><p>Week ' + P.currentWeek + ' of ' + P.weeks + ' · ' + esc(D.athlete.block) + ' block · ' + esc(P.goal) + '</p></div>' +
            '<div class="b-plan-actions"><button type="button" class="b-btn b-btn--primary" data-b-adjust>' + icon('calendar') + 'Reschedule</button><button type="button" class="b-btn b-btn--ghost" data-b-edit>' + icon('edit') + 'Edit plan</button></div>' +
          '</header>' +
          '<div class="b-plans-grid">' +
            '<div class="b-plans-main">' +
              '<section class="b-card b-blockcard" aria-labelledby="b-block-title">' +
                '<div class="b-card__head"><div><p class="b-eyebrow" id="b-block-title">Block timeline</p><p class="b-card__sub">Synthetic Hybrid Build · 8 weeks</p></div><span class="b-chip b-chip--cyan">Week ' + P.currentWeek + ' of ' + P.weeks + '</span></div>' +
                '<ol class="b-weekblocks">' + weekBlocks + '</ol>' +
                '<div class="b-blocklegend"><span><i class="b-bg--green"></i>Complete</span><span><i class="b-bg--cyan"></i>Current</span><span><i class="b-bg--line"></i>Upcoming</span></div>' +
                '<p class="b-blockcard__current"><strong>' + esc(D.athlete.block) + ' block:</strong> ' + esc(P.blocks.find((b) => b.state === 'current').detail) + '</p>' +
              '</section>' +
              '<section class="b-card b-calcard" aria-labelledby="b-cal-title">' +
                '<div class="b-card__head"><div><p class="b-eyebrow" id="b-cal-title">Calendar</p><h2>' + (state.planView === 'month' ? 'December 2026' : 'Week of 30 November') + '</h2></div>' +
                  '<div class="b-viewtoggle" role="group" aria-label="Calendar view"><button type="button" data-b-cal-view="week" aria-pressed="' + (state.planView === 'week') + '">' + icon('list') + 'Week</button><button type="button" data-b-cal-view="month" aria-pressed="' + (state.planView === 'month') + '">' + icon('grid') + 'Month</button></div></div>' +
                (state.planView === 'month'
                  ? '<div class="b-monthdows" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="b-monthgrid" role="group" aria-label="December 2026">' + monthCells + '</div><div class="b-callegend"><span><i class="b-type-dot b-type-bg-strength"></i>Strength</span><span><i class="b-type-dot b-type-bg-run"></i>Run</span><span><i class="b-type-dot b-type-bg-hybrid"></i>Hybrid</span><span><i class="b-type-dot b-type-bg-recovery"></i>Recovery</span></div>'
                  : '<div class="b-weeklist" role="group" aria-label="Week of 30 November">' + weekRows + '</div>') +
              '</section>' +
            '</div>' +
            '<aside class="b-plans-side">' +
              '<section class="b-card b-daycard" aria-live="polite" aria-labelledby="b-day-title">' +
                '<div class="b-card__head"><div><p class="b-eyebrow">Selected · ' + esc(selectedDate) + '</p><h2 id="b-day-title">' + esc(selected.title) + '</h2></div><span class="b-type-icon b-type-bg-' + selected.type + '">' + icon(TYPE_ICON[selected.type] || 'moon') + '</span></div>' +
                '<p class="b-daycard__meta">' + esc(selected.meta) + (selected.isToday ? ' · Today' : '') + '</p>' +
                '<p class="b-card__note">' + esc(selected.type === 'run' || selected.type === 'hybrid' ? 'Easy, conversational effort. Planned distance is a guide, not a test.' : selected.type === 'strength' ? 'Working sets use RIR targets shown in the active logger.' : selected.type === 'recovery' ? 'Optional low-intensity movement and mobility.' : 'Full rest. Nothing to make up.') + '</p>' +
                selectedActions +
              '</section>' +
              '<section class="b-card b-upcoming-card" aria-labelledby="b-up-title">' +
                '<div class="b-card__head"><div><p class="b-eyebrow" id="b-up-title">Upcoming</p><p class="b-card__sub">Next 4 sessions</p></div><button type="button" class="b-linkbtn" data-b-cal-view="week">Week ' + icon('chevronRight') + '</button></div>' +
                '<ul class="b-upcoming-list">' + upcoming + '</ul>' +
              '</section>' +
              '<section class="b-card b-adherence-card" aria-labelledby="b-ah-title">' +
                '<div class="b-card__head"><div><p class="b-eyebrow" id="b-ah-title">Adherence</p><p class="b-card__sub">Last 4 weeks</p></div><span class="b-chip b-chip--green">On track</span></div>' +
                '<div class="b-adherence__body">' +
                  '<div class="b-adherence__ring">' + S3.ring(P.adhesions.adherencePct, { size: 88, stroke: 8, className: 'b-ring b-ring--green', label: 'Adherence ' + P.adhesions.adherencePct + ' percent' }) + '<strong>' + P.adhesions.adherencePct + '<small>%</small></strong></div>' +
                  '<dl class="b-adherence__stats"><div><dt>Key sessions</dt><dd>' + P.adhesions.completed + ' / ' + P.adhesions.total + '</dd></div><div><dt>This week</dt><dd>' + P.adhesions.weekDone + ' / ' + P.adhesions.weekTotal + '</dd></div><div><dt>Streak</dt><dd>' + P.adhesions.streakWeeks + ' wks</dd></div></dl>' +
                '</div>' +
                '<p class="b-card__note">' + esc(P.adhesions.note) + '</p>' +
              '</section>' +
            '</aside>' +
          '</div>' +
        '</main>';
      return shell('plans', content, { nav: true });
    }

    // ── Sheets ─────────────────────────────────────────────────────────────
    function openCoachSheet() {
      S3.openSheet(app, {
        eyebrow: 'Coach · Load',
        title: 'Add 2.5 kg to Bench Press',
        body: '<p>Last week you completed four sets of five reps at 80 kg, all at RIR 2 or better. Under double progression, hitting the top of the rep range at the target RIR earns the next load increment.</p>' +
          '<div class="b-sheet-facts"><div><span>Last week</span><strong>80 kg × 5 × 4</strong></div><div><span>Suggested</span><strong>82.5 kg × 5 @ RIR 2</strong></div><div><span>Increment</span><strong>+2.5 kg (+3.1%)</strong></div></div>' +
          '<p>This is a synthetic coaching example. In the app the recommendation comes from your logged sets and current programme rules.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-sheet-close>Got it</button>',
      });
    }

    function openScheduleSheet() {
      const options = D.plans.schedulingOptions.map((opt) => {
        const active = (opt.id === 'keep' && !state.moveSat) || state.moveSat === opt.id;
        return '<button type="button" class="s3-sheet-option" data-b-sched="' + opt.id + '" aria-pressed="' + active + '"><strong>' + esc(opt.label) + '</strong><span>' + esc(opt.detail) + '</span></button>';
      }).join('');
      S3.openSheet(app, {
        eyebrow: 'Week 5 · Reschedule',
        title: 'Move Saturday’s long run',
        body: '<p>Pick a slot. This updates the prototype calendar only; no application storage is touched.</p>' + options,
        footer: '<button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button>',
        onMount(layer, close) {
          layer.querySelectorAll('[data-b-sched]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const id = btn.dataset.bSched;
              state.moveSat = id === 'keep' ? null : id;
              state.selectedDay = id === 'friday' ? '2026-12-04' : id === 'sunday' ? '2026-12-06' : '2026-12-05';
              close(); draw();
              S3.toast(app, id === 'keep' ? 'Long run stays on Saturday' : id === 'friday' ? 'Long run moved to Friday 4 Dec' : 'Long run moved to Sunday 6 Dec');
            });
          });
        },
      });
    }

    function openEditSheet() {
      const rows = D.plans.editable.map((item) => {
        const idx = state.edits[item.id] || 0;
        return '<div class="b-edit-row"><div><span class="b-edit-label">' + esc(item.label) + '</span><strong data-b-edit-value="' + item.id + '">' + esc(item.options[idx]) + '</strong></div>' +
          '<button type="button" class="b-btn b-btn--ghost b-btn--small" data-b-edit-cycle="' + item.id + '" aria-label="Change ' + esc(item.label) + '">Change</button></div>';
      }).join('');
      S3.openSheet(app, {
        eyebrow: 'Plan settings',
        title: 'Edit plan',
        body: '<p>Prototype controls only — editing stays in memory.</p>' + rows,
        footer: '<button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button><button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-b-edit-save>Save changes</button>',
        onMount(layer, close) {
          layer.querySelectorAll('[data-b-edit-cycle]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const item = D.plans.editable.find((e) => e.id === btn.dataset.bEditCycle);
              state.edits[item.id] = ((state.edits[item.id] || 0) + 1) % item.options.length;
              const out = layer.querySelector('[data-b-edit-value="' + item.id + '"]');
              if (out) out.textContent = item.options[state.edits[item.id]];
            });
          });
          const save = layer.querySelector('[data-b-edit-save]');
          if (save) save.addEventListener('click', () => { close(); S3.toast(app, 'Plan settings updated in this prototype'); });
        },
      });
    }

    function openQuickSheet(type) {
      if (type === 'strength') { ctx.navigate('active'); return; }
      const isRun = type === 'run';
      S3.openSheet(app, {
        eyebrow: isRun ? 'Quick start · Run' : 'Quick start · Conditioning',
        title: isRun ? 'Outdoor run' : 'Conditioning timer',
        body: isRun
          ? '<p>Outdoor GPS run setup preview.</p><div class="b-sheet-facts"><div><span>Mode</span><strong>Outdoor GPS</strong></div><div><span>Target</span><strong>Open distance</strong></div><div><span>Audio cues</span><strong>Every kilometre</strong></div></div><p>Phase A prototypes the visual language; the live run experience keeps its existing behaviour.</p>'
          : '<p>Conditioning timer setup preview.</p><div class="b-sheet-facts"><div><span>Format</span><strong>EMOM 12</strong></div><div><span>Work</span><strong>20 s · easy pace</strong></div><div><span>Rounds</span><strong>12</strong></div></div><p>Phase A prototypes the visual language; live conditioning setup keeps its existing behaviour.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-b-quick-ok>Start ' + (isRun ? 'run' : 'timer') + '</button><button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button>',
        onMount(layer, close) {
          const ok = layer.querySelector('[data-b-quick-ok]');
          if (ok) ok.addEventListener('click', () => { close(); S3.toast(app, isRun ? 'Run setup previewed' : 'Conditioning preview ready'); });
        },
      });
    }

    function openRoutineSheet(routineId) {
      const r = D.train.routines.find((item) => item.id === routineId);
      S3.openSheet(app, {
        eyebrow: 'Routine · ' + r.badge,
        title: r.title,
        body: '<p>' + esc(r.meta) + '</p><p>' + esc(r.last) + '</p><p>This visual prototype demonstrates the full active logger with today’s Upper Strength session. ' + esc(r.title) + ' keeps its existing behaviour in the shipped app.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-b-open-today>Open today’s workout</button><button type="button" class="s3-sheet-btn" data-sheet-close>Back</button>',
        onMount(layer, close) {
          const open = layer.querySelector('[data-b-open-today]');
          if (open) open.addEventListener('click', () => { close(); ctx.navigate('active'); });
        },
      });
    }

    function openSessionSheet(iso) {
      const cell = planCells().find((c) => c.iso === iso);
      if (!cell) return;
      S3.openSheet(app, {
        eyebrow: cell.dow + ' ' + cell.num + ' · Session',
        title: cell.title,
        body: '<p>' + esc(cell.meta) + '</p><div class="b-sheet-facts"><div><span>Type</span><strong>' + esc(TYPE_TAG[cell.type] || cell.type) + '</strong></div><div><span>Status</span><strong>' + (cell.isToday ? 'Today' : 'Planned') + '</strong></div></div><p>Session preview. The full app keeps every existing logging and scheduling control.</p>',
        footer: cell.isToday && cell.type === 'strength' ? '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-b-session-start>Start workout</button>' : '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-sheet-close>Close</button>',
        onMount(layer, close) {
          const start = layer.querySelector('[data-b-session-start]');
          if (start) start.addEventListener('click', () => { close(); ctx.navigate('active'); });
        },
      });
    }

    function finishWorkout() {
      S3.openSheet(app, {
        eyebrow: 'Session · Upper Strength',
        title: 'Workout complete',
        body: '<div class="b-finish-grid"><div><span>Sets</span><strong>' + D.session.totalSets + ' / ' + D.session.totalSets + '</strong></div><div><span>Volume</span><strong>' + Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg</strong></div><div><span>Elapsed</span><strong>' + S3.fmtTime(state.elapsed, true) + '</strong></div></div><p>Synthetic prototype summary. Saving a real session remains a local write to your own device in the app.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-b-finish-home>Back to Home</button><button type="button" class="s3-sheet-btn" data-sheet-close>Keep editing</button>',
        onMount(layer, close) {
          const home = layer.querySelector('[data-b-finish-home]');
          if (home) home.addEventListener('click', () => { close(); ctx.navigate('home'); });
        },
      });
    }

    // ── Render + events ───────────────────────────────────────────────────
    function markup() {
      switch (ctx.screen) {
        case 'train': return trainMarkup();
        case 'active': return activeMarkup();
        case 'progress': return progressMarkup();
        case 'plans': return plansMarkup();
        default: return homeMarkup();
      }
    }

    function draw(focusSelector) {
      const prev = app.querySelector('.b-scroll');
      const top = prev ? prev.scrollTop : 0;
      app.className = 's3-app s3-concept-b';
      app.dataset.theme = ctx.theme;
      app.dataset.screen = ctx.screen;
      app.innerHTML = markup();
      const next = app.querySelector('.b-scroll');
      if (next) next.scrollTop = top;
      if (focusSelector) {
        const target = app.querySelector(focusSelector);
        if (target) target.focus({ preventScroll: true });
      }
    }

    function handleClick(event) {
      const nav = event.target.closest('[data-nav]');
      if (nav) { event.preventDefault(); ctx.navigate(nav.dataset.nav); return; }

      if (ctx.screen === 'home') {
        if (event.target.closest('[data-b-coach-why]')) openCoachSheet();
        return;
      }

      if (ctx.screen === 'train') {
        const routine = event.target.closest('[data-b-routine]');
        if (routine) { state.trainSelected = routine.dataset.bRoutine; draw('[data-b-routine="' + state.trainSelected + '"]'); return; }
        const quick = event.target.closest('[data-b-quick]');
        if (quick) { openQuickSheet(quick.dataset.bQuick); return; }
        const start = event.target.closest('[data-b-routine-start]');
        if (start) {
          if (start.dataset.bRoutineStart === 'upper') ctx.navigate('active');
          else openRoutineSheet(start.dataset.bRoutineStart);
          return;
        }
        const info = event.target.closest('[data-b-routine-info]');
        if (info) openRoutineSheet(info.dataset.bRoutineInfo);
        return;
      }

      if (ctx.screen === 'active') {
        const tab = event.target.closest('[data-b-ex]');
        if (tab) { state.activeExercise = Number(tab.dataset.bEx); draw('.b-exrail__tab.is-active'); return; }
        const rir = event.target.closest('[data-b-rir]');
        if (rir) {
          const ex = activeExercise();
          state.rir[ex.id] = Number(rir.dataset.bRir);
          draw('[data-b-rir="' + state.rir[ex.id] + '"]');
          return;
        }
        if (event.target.closest('[data-b-rest-plus]')) { state.rest += 30; state.restTotal += 30; tickerUpdate(); S3.toast(app, 'Added 30 seconds of rest'); return; }
        if (event.target.closest('[data-b-rest-skip]')) { state.resting = false; state.rest = 0; draw('[data-b-weight]'); return; }
        if (event.target.closest('[data-b-pause]')) { state.paused = !state.paused; draw('[data-b-pause]'); return; }
        if (event.target.closest('[data-b-finish]')) { finishWorkout(); return; }
        return;
      }

      if (ctx.screen === 'progress') {
        const period = event.target.closest('[data-b-period]');
        if (period) { state.period = period.dataset.bPeriod; draw('[data-b-period="' + state.period + '"]'); return; }
        const metric = event.target.closest('[data-b-metric]');
        if (metric) { state.metric = metric.dataset.bMetric; draw('[data-b-metric="' + state.metric + '"]'); return; }
        return;
      }

      if (ctx.screen === 'plans') {
        const view = event.target.closest('[data-b-cal-view]');
        if (view) { state.planView = view.dataset.bCalView; draw('[data-b-cal-view="' + state.planView + '"]'); return; }
        const day = event.target.closest('[data-b-day]');
        if (day) {
          state.selectedDay = day.dataset.bDay;
          if (state.planView === 'week' && (state.selectedDay < '2026-11-30' || state.selectedDay > '2026-12-06')) state.planView = 'month';
          draw('[data-b-day="' + state.selectedDay + '"]');
          return;
        }
        if (event.target.closest('[data-b-adjust]')) { openScheduleSheet(); return; }
        if (event.target.closest('[data-b-edit]')) { openEditSheet(); return; }
        const session = event.target.closest('[data-b-session]');
        if (session) openSessionSheet(session.dataset.bSession);
      }
    }

    function handleInput(event) {
      if (ctx.screen !== 'active') return;
      const ex = activeExercise();
      if (event.target.matches('[data-b-weight]')) {
        state.weight[ex.id] = event.target.value;
        const small = app.querySelector('.b-log-btn small');
        if (small) small.textContent = event.target.value + ' kg × ' + (state.reps[ex.id] || ex.repsTarget);
      }
      if (event.target.matches('[data-b-reps]')) {
        state.reps[ex.id] = event.target.value;
        const small = app.querySelector('.b-log-btn small');
        if (small) small.textContent = (state.weight[ex.id] || ex.suggested) + ' kg × ' + event.target.value;
      }
    }

    function handleSubmit(event) {
      if (ctx.screen !== 'active') return;
      event.preventDefault();
      if (allDone()) return;
      const ex = activeExercise();
      const id = ex.id;
      const done = state.completed[id] || 0;
      if (done >= ex.setsTarget) return;
      const weight = Math.max(0, Number(state.weight[id]) || ex.suggested);
      const reps = Math.max(0, Math.round(Number(state.reps[id]) || ex.repsTarget));
      state.weight[id] = weight; state.reps[id] = reps;
      state.logged[id][done] = { w: weight, r: reps, rir: state.rir[id] };
      state.completed[id] = done + 1;
      state.rest = ex.restSeconds; state.restTotal = ex.restSeconds; state.resting = !allDone();
      if (done + 1 >= ex.setsTarget) {
        if (allDone()) { draw('[data-b-finish]'); S3.toast(app, 'All sets logged — finish when ready'); }
        else {
          state.activeExercise = nextIncompleteIndex(state.activeExercise);
          draw('[data-b-log]');
          S3.toast(app, ex.short + ' complete — ' + activeExercise().short + ' is next');
        }
      } else {
        draw('[data-b-log]');
        S3.toast(app, 'Set ' + (done + 1) + ' logged · rest ' + S3.fmtTime(ex.restSeconds));
      }
    }

    app.className = 's3-app s3-concept-b';
    app.dataset.theme = ctx.theme;
    app.dataset.screen = ctx.screen;
    app.innerHTML = markup();
    app.addEventListener('click', handleClick);
    app.addEventListener('input', handleInput);
    app.addEventListener('submit', handleSubmit);
    app.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const layer = app.querySelector(':scope > .s3-sheet-layer');
        if (layer) { event.stopPropagation(); S3.closeSheet(app); }
      }
    });

    if (ctx.screen === 'active' && !ctx.freeze) {
      timer = setInterval(() => {
        if (!state.paused) state.elapsed += 1;
        if (state.resting && !state.paused && state.rest > 0) {
          state.rest = Math.max(0, state.rest - 1);
          if (state.rest === 0) S3.toast(app, 'Rest complete — next set ready');
        }
        tickerUpdate();
      }, 1000);
    }

    return function cleanup() { if (timer) clearInterval(timer); };
  }

  window.STUDIO3_CONCEPTS = window.STUDIO3_CONCEPTS || {};
  window.STUDIO3_CONCEPTS.b = { id: 'b', name: 'Performance Dashboard', render };
})();
