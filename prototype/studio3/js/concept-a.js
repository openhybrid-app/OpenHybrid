/* Concept A — Athletic Minimal. Original prototype for Studio 3.0 Phase A. */
(function () {
  'use strict';

  const esc = (value) => S3.esc(value);
  const icon = (name, cls) => window.icon(name, cls);

  const ROUTINE_PREVIEWS = {
    upper: [
      { name: 'Barbell Bench Press', target: '4 × 5 @ 82.5 kg', last: '80 kg × 5', type: 'strength' },
      { name: 'Barbell Row', target: '3 × 8 @ 72.5 kg', last: '70 kg × 8', type: 'strength' },
      { name: 'Overhead Press', target: '3 × 5 @ 47.5 kg', last: '45 kg × 5', type: 'strength' },
    ],
    lower: [
      { name: 'Back Squat', target: '4 × 5 @ 105 kg', last: '102.5 kg × 5', type: 'strength' },
      { name: 'Romanian Deadlift', target: '3 × 8 @ 85 kg', last: '82.5 kg × 8', type: 'strength' },
      { name: 'Walking Lunge', target: '3 × 10 @ 24 kg', last: '22.5 kg × 10', type: 'strength' },
    ],
    'push-run': [
      { name: 'Incline Dumbbell Press', target: '3 × 10 @ 30 kg', last: '30 kg × 10', type: 'strength' },
      { name: 'Lateral Raise', target: '3 × 12 @ 12 kg', last: '12 kg × 12', type: 'strength' },
      { name: 'Cable Triceps Pushdown', target: '3 × 12 @ 25 kg', last: '25 kg × 12', type: 'strength' },
      { name: 'Easy Run', target: '6 km · conversational', last: '6.0 km · 33:12', type: 'run' },
    ],
    'long-run': [
      { name: 'Warm-up walk', target: '8 min · easy', last: 'Completed', type: 'run' },
      { name: 'Long Run', target: '12 km · conversational', last: '12.4 km · 5:11 /km', type: 'run' },
      { name: 'Easy walk home', target: '6 min', last: 'Completed', type: 'run' },
    ],
    'quick-lift': [
      { name: 'Barbell Bench Press', target: '3 × 5 @ 82.5 kg', last: '80 kg × 5', type: 'strength' },
      { name: 'Barbell Row', target: '3 × 8 @ 72.5 kg', last: '70 kg × 8', type: 'strength' },
    ],
  };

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
      finished: false,
      period: '4W',
      metric: 'strength',
      trainSelected: 'upper',
      planView: 'week',
      selectedDay: D.plans.calendarCells.find((c) => c.isToday).iso,
      moveSat: null,
      edits: { duration: 0, progression: 0, deload: 0 },
    };

    let timer = null;

    function navFor(current) {
      return D.ui.nav.map((n) =>
        '<button type="button" class="a-topnav__item" data-nav="' + n.id + '"' +
        (n.id === current ? ' aria-current="page"' : '') + '>' + esc(n.label) + '</button>'
      ).join('');
    }

    function bottomNav(current) {
      return '<nav class="a-bottom" aria-label="Mobile primary navigation">' +
        D.ui.nav.map((n) =>
          '<button type="button" class="a-tab" data-nav="' + n.id + '"' +
          (n.id === current ? ' aria-current="page"' : '') + '>' + esc(n.label) + '</button>'
        ).join('') + '</nav>';
    }

    function mast(current) {
      return '<header class="a-mast">' +
        '<button type="button" class="a-wordmark" data-nav="home" aria-label="OpenHybrid home">open<span>Hybrid</span><i aria-hidden="true">.</i></button>' +
        '<nav class="a-topnav" aria-label="Desktop primary navigation">' + navFor(current) + '</nav>' +
        '<span class="a-mast__date">' + esc(D.shortDate) + '</span>' +
        '</header>';
    }

    function shell(current, inner, opts) {
      const o = opts || {};
      return '<div class="a-scroll' + (o.nav ? ' has-bottom-nav' : '') + (o.active ? ' is-active' : '') + '">' +
        inner + '</div>' + (o.nav ? bottomNav(current) : '');
    }

    // ── Home ───────────────────────────────────────────────────────────────
    function homeMarkup() {
      const planRows = D.exercises.map((ex) =>
        '<li>' +
          '<span class="a-plan-index">' + esc(ex.index) + '</span>' +
          '<div class="a-plan-info"><h3>' + esc(ex.name) + '</h3><p>Last ' + esc(ex.previousLabel) + '</p></div>' +
          '<div class="a-plan-target"><strong>' + ex.setsTarget + ' × ' + ex.repsTarget + '</strong><span>' + ex.suggested + ' kg · RIR ' + ex.rir + '</span></div>' +
        '</li>'
      ).join('');
      const weekRows = D.weekDays.map((day) =>
        '<li class="a-week-day' + (day.status === 'today' ? ' is-today' : '') + '" data-type="' + esc(day.type) + '">' +
          '<span class="a-week-dow">' + esc(day.dow) + '</span>' +
          '<span class="a-week-num">' + esc(day.num) + '</span>' +
          '<span class="a-week-type">' + esc(day.short) + '</span>' +
        '</li>'
      ).join('');
      const bars = D.readiness.trend.map((d, i) =>
        '<span class="a-ready-bar' + (i === D.readiness.trend.length - 1 ? ' is-now' : '') + '" style="--h:' + d.value + '%" title="' + esc(d.day + ' ' + d.value) + '"></span>'
      ).join('');
      const recentRows = D.recent.slice(0, 2).map((r) =>
        '<li><span class="a-recent-date">' + esc(r.date) + '</span><div><strong>' + esc(r.title) + '</strong><span>' + esc(r.stat) + ' · ' + esc(r.meta) + '</span></div></li>'
      ).join('');
      const inner = mast('home') +
        '<main class="a-main a-home" id="main-content">' +
          '<div class="a-home-cols">' +
            '<div class="a-col a-col--left">' +
              '<section class="a-hero" aria-labelledby="a-home-title">' +
                '<p class="a-eyebrow">Week ' + D.athlete.week + ' / ' + D.athlete.totalWeeks + ' <span aria-hidden="true">·</span> ' + esc(D.athlete.block) + '</p>' +
                '<h1 id="a-home-title"><span>Upper</span> <span>Strength</span></h1>' +
                '<p class="a-focus">' + esc(D.todaySession.focus) + '</p>' +
                '<p class="a-meta">Today ' + esc(D.todaySession.plannedTime) + ' <span aria-hidden="true">·</span> ' + esc(D.todaySession.duration) + ' <span aria-hidden="true">·</span> ' + D.todaySession.sets + ' sets</p>' +
              '</section>' +
              '<section class="a-readiness" aria-labelledby="a-ready-title">' +
                '<div class="a-ready-top"><p class="a-eyebrow" id="a-ready-title">Readiness</p><span class="a-ready-status"><i aria-hidden="true"></i>' + esc(D.readiness.label) + '</span></div>' +
                '<div class="a-ready-main">' +
                  '<div class="a-ready-score"><strong>' + D.readiness.score + '</strong><span>/ 100</span></div>' +
                  '<dl class="a-ready-stats">' +
                    '<div><dt>HRV</dt><dd>' + D.readiness.hrv + ' <small>ms</small></dd></div>' +
                    '<div><dt>RHR</dt><dd>' + D.readiness.rhr + ' <small>bpm</small></dd></div>' +
                    '<div><dt>Sleep</dt><dd>' + esc(D.readiness.sleep) + '</dd></div>' +
                  '</dl>' +
                  '<div class="a-ready-trend" role="img" aria-label="Readiness over the last 7 days: ' + D.readiness.trend.map((t) => t.value).join(', ') + '">' +
                    '<span class="a-ready-trend__label">7 days</span><div class="a-ready-bars">' + bars + '</div>' +
                  '</div>' +
                '</div>' +
              '</section>' +
              '<section class="a-action" aria-label="Today’s workout action">' +
                '<button type="button" class="a-start" data-nav="active">' +
                  '<span class="a-start__text"><strong>Start workout</strong><small>' + esc(D.todaySession.duration) + ' · ' + D.todaySession.sets + ' sets</small></span>' +
                  icon('arrowRight') +
                '</button>' +
                '<button type="button" class="a-quiet-link" data-nav="train">Preview session ' + icon('arrowRight') + '</button>' +
              '</section>' +
            '</div>' +
            '<div class="a-col a-col--right">' +
              '<section class="a-week" aria-labelledby="a-week-title">' +
                '<div class="a-section-head"><h2 id="a-week-title">This week</h2><button type="button" class="a-textlink" data-nav="plans">Open plan ' + icon('arrowRight') + '</button></div>' +
                '<ol class="a-week-days">' + weekRows + '</ol>' +
              '</section>' +
              '<section class="a-plan-list" aria-labelledby="a-plan-title">' +
                '<div class="a-section-head"><h2 id="a-plan-title">Today’s plan</h2><span>' + D.todaySession.sets + ' sets</span></div>' +
                '<ol>' + planRows + '</ol>' +
              '</section>' +
              '<section class="a-coach" aria-labelledby="a-coach-title">' +
                '<p class="a-eyebrow" id="a-coach-title">Coach</p>' +
                '<p class="a-coach-line">Add <strong>2.5 kg</strong> to bench. Keep RIR 2.</p>' +
                '<p class="a-coach-detail">All four sets hit 5 reps at 80 kg last week. Earn the increase; stop the set if bar speed drops.</p>' +
              '</section>' +
              '<section class="a-recent" aria-labelledby="a-recent-title">' +
                '<div class="a-section-head"><h2 id="a-recent-title">Recent</h2><span>Latest</span></div>' +
                '<ul>' + recentRows +
                  '<li class="a-milestone"><span class="a-recent-date">Best</span><div><strong>Bench Press 80 kg × 5</strong><span>23 Nov · est. 1RM 93.3 kg</span></div></li>' +
                '</ul>' +
              '</section>' +
            '</div>' +
          '</div>' +
        '</main>';
      return shell('home', inner, { nav: true });
    }

    // ── Train ──────────────────────────────────────────────────────────────
    function trainMarkup() {
      const selected = D.train.routines.find((r) => r.id === state.trainSelected) || D.train.routines[0];
      const preview = ROUTINE_PREVIEWS[selected.id] || [];
      const quick = D.train.quickStart.map((q) =>
        '<button type="button" class="a-quick" data-a-quick="' + esc(q.id) + '">' +
          '<span class="a-quick__icon">' + icon(q.icon) + '</span>' +
          '<span><strong>' + esc(q.title) + '</strong><small>' + esc(q.detail) + '</small></span>' +
        '</button>'
      ).join('');
      const routineRows = D.train.routines.map((r) =>
        '<button type="button" class="a-routine' + (r.id === selected.id ? ' is-selected' : '') + '" data-a-routine="' + esc(r.id) + '" aria-pressed="' + (r.id === selected.id) + '">' +
          '<span class="a-routine__badge">' + esc(r.badge) + '</span>' +
          '<span class="a-routine__info"><strong>' + esc(r.title) + '</strong><small>' + esc(r.meta) + '</small></span>' +
          icon('chevronRight') +
        '</button>'
      ).join('');
      const exRows = preview.map((ex, i) =>
        '<li><span class="a-plan-index">' + String(i + 1).padStart(2, '0') + '</span>' +
          '<div class="a-plan-info"><h3>' + esc(ex.name) + '</h3><p>Last ' + esc(ex.last) + '</p></div>' +
          '<div class="a-plan-target"><strong>' + esc(ex.target) + '</strong><span>' + (ex.type === 'run' ? 'Endurance' : 'Strength') + '</span></div></li>'
      ).join('');
      const inner = mast('train') +
        '<main class="a-main a-train" id="main-content">' +
          '<header class="a-page-head">' +
            '<p class="a-eyebrow">Train</p>' +
            '<h1>Choose the work.</h1>' +
            '<p class="a-sub">Start something now, or open a routine. Today’s plan stays one tap away.</p>' +
          '</header>' +
          '<section class="a-quick-section" aria-labelledby="a-quick-title">' +
            '<div class="a-section-head"><h2 id="a-quick-title">Quick start</h2><span>No plan needed</span></div>' +
            '<div class="a-quick-grid">' + quick + '</div>' +
          '</section>' +
          '<div class="a-train-cols">' +
            '<section class="a-routines" aria-labelledby="a-routines-title">' +
              '<div class="a-section-head"><h2 id="a-routines-title">Routines</h2><span>' + D.train.routines.length + ' saved</span></div>' +
              '<div class="a-routine-list">' + routineRows + '</div>' +
            '</section>' +
            '<section class="a-routine-detail" aria-live="polite" aria-labelledby="a-routine-detail-title">' +
              '<p class="a-eyebrow">Routine preview</p>' +
              '<h2 id="a-routine-detail-title">' + esc(selected.title) + '</h2>' +
              '<p class="a-sub">' + esc(selected.meta) + '</p>' +
              '<p class="a-last">' + esc(selected.last) + '</p>' +
              '<ol class="a-plan-list a-plan-list--detail">' + exRows + '</ol>' +
              '<div class="a-detail-actions">' +
                '<button type="button" class="a-start a-start--compact" data-a-routine-start="' + esc(selected.id) + '">' +
                  '<span class="a-start__text"><strong>Start routine</strong><small>' + esc(selected.title) + '</small></span>' + icon('arrowRight') +
                '</button>' +
                '<button type="button" class="a-quiet-link" data-a-routine-info="' + esc(selected.id) + '">Session details</button>' +
              '</div>' +
            '</section>' +
          '</div>' +
        '</main>';
      return shell('train', inner, { nav: true });
    }

    // ── Active workout ─────────────────────────────────────────────────────
    function activeExercise() { return D.exercises[state.activeExercise]; }
    function totalCompleted() { return D.exercises.reduce((sum, ex) => sum + (state.completed[ex.id] || 0), 0); }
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
    function updateTickerDom() {
      const el = app.querySelector('.a-elapsed');
      if (el) el.textContent = S3.fmtTime(state.elapsed);
      const rest = app.querySelector('.a-rest-time');
      if (rest) rest.textContent = S3.fmtTime(state.rest);
      const fill = app.querySelector('.a-rest-fill');
      if (fill) fill.style.width = Math.max(0, Math.min(100, (state.rest / state.restTotal) * 100)) + '%';
      const vol = app.querySelector('.a-side-volume');
      if (vol) vol.textContent = Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg';
      const left = app.querySelector('.a-side-sets');
      if (left) left.textContent = totalCompleted() + ' / ' + D.session.totalSets;
    }

    function activeMarkup() {
      const ex = activeExercise();
      const exId = ex.id;
      const done = state.completed[exId] || 0;
      const total = totalCompleted();
      const pct = Math.round((total / D.session.totalSets) * 100);
      const restHidden = !state.resting || allDone();
      const exTabs = D.exercises.map((item, idx) =>
        '<button type="button" class="a-extab' + (idx === state.activeExercise ? ' is-active' : '') + (state.completed[item.id] >= item.setsTarget ? ' is-done' : '') + '" data-a-ex="' + idx + '" aria-pressed="' + (idx === state.activeExercise) + '">' +
          '<span class="a-extab__num">' + String(idx + 1).padStart(2, '0') + '</span>' +
          '<span class="a-extab__name">' + esc(item.short) + '</span>' +
          '<span class="a-extab__count">' + (state.completed[item.id] || 0) + ' / ' + item.setsTarget + '</span>' +
        '</button>'
      ).join('');

      let ledgerRows = '';
      for (let i = 0; i < ex.setsTarget; i += 1) {
        const isDone = i < done;
        const isNext = i === done;
        const loggedSet = isDone ? (state.logged[exId] && state.logged[exId][i]) || { w: ex.suggested, r: ex.repsTarget, rir: ex.rir } : null;
        const weight = isDone ? loggedSet.w : (i === done ? Number(state.weight[exId]) || ex.suggested : ex.suggested);
        const reps = isDone ? loggedSet.r : (i === done ? Number(state.reps[exId]) || ex.repsTarget : ex.repsTarget);
        const rir = isDone ? loggedSet.rir : (i === done ? state.rir[exId] : ex.rir);
        ledgerRows += '<tr class="' + (isDone ? 'is-done' : isNext ? 'is-next' : 'is-upcoming') + '">' +
          '<th scope="row">' + (i + 1) + '</th>' +
          '<td>' + weight + ' kg</td>' +
          '<td>' + reps + '</td>' +
          '<td>' + rir + '</td>' +
          '<td>' + (isDone ? icon('check') + '<span class="a-sr">Completed</span>' : isNext ? '<span class="a-next-tag">Next</span>' : '<span class="a-sr">Planned</span>') + '</td>' +
          '</tr>';
      }

      const rirOptions = [4, 3, 2, 1, 0].map((value) =>
        '<button type="button" class="a-rir__opt" data-a-rir="' + value + '" aria-pressed="' + (state.rir[exId] === value) + '">' + value + '</button>'
      ).join('');
      const weightVal = state.weight[exId];
      const repsVal = state.reps[exId];
      const rirText = state.rir[exId] === 0 ? 'to failure' : state.rir[exId] + ' rep' + (state.rir[exId] === 1 ? '' : 's') + ' in reserve';

      const form = allDone()
        ? '<div class="a-complete-block"><p class="a-eyebrow">Session complete</p><h2>All 10 sets logged.</h2><p>Every planned working set is in. Review or finish the session.</p><button type="button" class="a-log-btn" data-a-finish>' + icon('check') + ' Finish workout</button></div>'
        : '<form class="a-set-form" data-a-form novalidate>' +
            '<div class="a-set-fields">' +
              '<label class="a-field"><span class="a-field__label">Weight</span><span class="a-field__wrap"><input class="a-field__input" data-a-weight type="number" inputmode="decimal" step="0.5" min="0" value="' + weightVal + '" aria-label="Weight in kilograms"><span class="a-unit">kg</span></span></label>' +
              '<label class="a-field"><span class="a-field__label">Reps</span><span class="a-field__wrap"><input class="a-field__input" data-a-reps type="number" inputmode="numeric" step="1" min="0" value="' + repsVal + '" aria-label="Repetitions"><span class="a-unit">reps</span></span></label>' +
            '</div>' +
            '<div class="a-rir">' +
              '<div class="a-rir__head"><span id="a-rir-label">RIR</span><span class="a-rir__hint">' + esc(rirText) + '</span></div>' +
              '<div class="a-rir__opts" role="group" aria-labelledby="a-rir-label">' + rirOptions + '</div>' +
            '</div>' +
            '<button type="submit" class="a-log-btn" data-a-log>' +
              '<span>Log set ' + (done + 1) + '</span><small>' + weightVal + ' kg × ' + repsVal + '</small>' +
            '</button>' +
          '</form>';

      const details =
        '<details class="a-details">' +
          '<summary><span>Coach note &amp; cues</span><span class="a-details__hint">Open</span></summary>' +
          '<div class="a-details__body">' +
            '<p class="a-coach-note">' + esc(ex.coach) + '</p>' +
            '<p class="a-eyebrow">Setup</p><p>' + esc(ex.setup) + '</p>' +
            '<p class="a-eyebrow">Cues</p><ul>' + ex.cues.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul>' +
            '<p class="a-safety">' + icon('shield') + esc(ex.safety) + '</p>' +
          '</div>' +
        '</details>';

      const side =
        '<aside class="a-side" aria-label="Session overview">' +
          '<p class="a-eyebrow">Session</p>' +
          '<dl class="a-side-stats">' +
            '<div><dt>Elapsed</dt><dd>' + S3.fmtTime(state.elapsed, true) + '</dd></div>' +
            '<div><dt>Sets</dt><dd class="a-side-sets">' + total + ' / ' + D.session.totalSets + '</dd></div>' +
            '<div><dt>Volume</dt><dd class="a-side-volume">' + Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg</dd></div>' +
          '</dl>' +
          '<p class="a-eyebrow a-side-sub">Up next</p>' +
          '<ol class="a-side-list">' +
            D.exercises.map((item, idx) =>
              '<li' + (idx === state.activeExercise ? ' class="is-current"' : '') + '><span>' + esc(item.short) + '</span><small>' + (state.completed[item.id] || 0) + ' / ' + item.setsTarget + '</small></li>'
            ).join('') +
          '</ol>' +
          '<p class="a-side-note">' + esc(D.session.weekLabel) + ' · ' + esc(D.session.planName) + '</p>' +
        '</aside>';

      const top =
        '<header class="a-activebar">' +
          '<button type="button" class="a-iconbtn" data-nav="home" aria-label="Back to Home">' + icon('chevronLeft') + '</button>' +
          '<div class="a-activebar__title"><strong>' + esc(D.session.name) + '</strong><span>' + esc(D.session.weekLabel) + '</span></div>' +
          '<div class="a-activebar__meta"><span class="a-elapsed" aria-label="Elapsed time">' + S3.fmtTime(state.elapsed, true) + '</span>' +
            '<button type="button" class="a-iconbtn" data-a-pause aria-label="' + (state.paused ? 'Resume workout' : 'Pause workout') + '" aria-pressed="' + state.paused + '">' + icon(state.paused ? 'play' : 'pause') + '</button>' +
          '</div>' +
          '<div class="a-progressline" role="img" aria-label="' + total + ' of ' + D.session.totalSets + ' sets completed"><span style="width:' + pct + '%"></span></div>' +
        '</header>';

      const rest =
        '<div class="a-rest' + (restHidden ? ' is-hidden' : '') + '" aria-live="off">' +
          '<div class="a-rest__inner">' +
            '<div class="a-rest__label"><span class="a-eyebrow">Rest</span><strong class="a-rest-time">' + S3.fmtTime(state.rest) + '</strong></div>' +
            '<div class="a-rest__track" role="progressbar" aria-label="Rest time remaining" aria-valuemin="0" aria-valuemax="' + state.restTotal + '" aria-valuenow="' + Math.max(0, state.rest) + '"><span class="a-rest-fill" style="width:' + Math.max(0, Math.min(100, (state.rest / state.restTotal) * 100)) + '%"></span></div>' +
            '<div class="a-rest__actions">' +
              '<button type="button" class="a-rest__btn" data-a-rest-plus>+30s</button>' +
              '<button type="button" class="a-rest__btn a-rest__btn--skip" data-a-rest-skip>Skip rest</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      const inner =
        top +
        '<div class="a-scroll a-workout-scroll' + (restHidden ? '' : ' has-rest') + '">' +
          '<div class="a-workout-grid">' +
            '<div class="a-exrail" role="group" aria-label="Exercises">' + exTabs + '</div>' +
            '<main class="a-logger" id="main-content">' +
              '<div class="a-ex-head">' +
                '<p class="a-eyebrow">Exercise ' + String(state.activeExercise + 1).padStart(2, '0') + ' / ' + String(D.exercises.length).padStart(2, '0') + ' <span aria-hidden="true">·</span> ' + esc(ex.muscle) + '</p>' +
                '<h1>' + esc(ex.name) + '</h1>' +
                '<div class="a-targets">' +
                  '<div><span class="a-targets__label">Previous</span><strong>' + esc(ex.previousLabel) + '</strong></div>' +
                  '<div><span class="a-targets__label">Suggested</span><strong>' + ex.suggested + ' kg × ' + ex.repsTarget + ' <em>@ RIR ' + ex.rir + '</em></strong></div>' +
                '</div>' +
              '</div>' +
              form +
              '<div class="a-ledger">' +
                '<div class="a-section-head"><h2>Today’s sets</h2><span>' + done + ' of ' + ex.setsTarget + ' logged</span></div>' +
                '<table class="a-ledger-table"><caption class="a-sr">' + esc(ex.name) + ' sets for today</caption>' +
                  '<thead><tr><th scope="col">Set</th><th scope="col">Weight</th><th scope="col">Reps</th><th scope="col">RIR</th><th scope="col"><span class="a-sr">Status</span></th></tr></thead>' +
                  '<tbody>' + ledgerRows + '</tbody>' +
                '</table>' +
              '</div>' +
              details +
            '</main>' +
            side +
          '</div>' +
        '</div>' + rest;
      return inner;
    }

    // ── Progress ───────────────────────────────────────────────────────────
    function progressMarkup() {
      const P = D.progress;
      const metric = P.metrics[state.metric];
      const pts = P.points(state.metric, state.period);
      const first = pts[0].value;
      const last = pts[pts.length - 1].value;
      const diff = last - first;
      const deltaText = metric.deltaMode === 'pct'
        ? (diff >= 0 ? '+' : '−') + Math.abs(Math.round((diff / first) * 100)) + '%'
        : (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(1) + ' ' + metric.unit;
      const periodText = P.periods[state.period].label;
      const formatted = metric.format(last);
      const firstSpace = formatted.indexOf(' ');
      const bigValue = firstSpace > 0 ? formatted.slice(0, firstSpace) : formatted;
      const unit = firstSpace > 0 ? formatted.slice(firstSpace + 1) : '';
      const aChartW = isNarrow ? 356 : Math.max(700, Math.min(1160, ctx.viewport.width - 160));
      const chart = S3.makeChart(pts, {
        width: aChartW, height: isNarrow ? 178 : 236,
        padLeft: isNarrow ? 38 : 48, padRight: isNarrow ? 14 : 20, padTop: 16, padBottom: 30,
        className: 'a-chart', label: metric.title + ', ' + periodText, area: true, smooth: true,
        xLabels: isNarrow ? 3 : 5, format: (v) => (metric.unit === 't' ? v.toFixed(1) : Math.round(v)),
      }).svg;
      const periodBtns = P.periodOrder.map((p) =>
        '<button type="button" class="a-period" data-a-period="' + p + '" aria-pressed="' + (state.period === p) + '" aria-label="' + esc(P.periods[p].label) + '">' + p + '</button>'
      ).join('');
      const metricBtns = P.metricOrder.map((m) =>
        '<button type="button" class="a-metric" data-a-metric="' + m + '" aria-pressed="' + (state.metric === m) + '">' + esc(P.metrics[m].label) + '</button>'
      ).join('');
      const kpiTiles = P.kpis.slice(0, 4).map((k) =>
        '<div class="a-kpi"><span class="a-kpi__label">' + esc(k.label) + '</span><strong>' + esc(k.value) + '</strong><span class="a-kpi__delta">' + esc(k.delta) + ' <small>' + esc(k.note) + '</small></span></div>'
      ).join('');
      const prRows = P.prs.slice(0, 4).map((pr) =>
        '<tr><th scope="row">' + esc(pr.exercise) + '</th><td>' + esc(pr.best) + '</td><td>' + esc(pr.est) + '</td><td>' + esc(pr.date) + '</td></tr>'
      ).join('');
      const muscleRows = P.muscle.map((m) =>
        '<li><div class="a-balance__row"><span>' + esc(m.group) + '</span><span class="a-balance__pct">' + m.sets + ' sets <em>' + m.pct + '%</em></span></div>' +
        '<div class="a-balance__track"><span style="width:' + m.pct + '%"></span></div></li>'
      ).join('');
      const inner = mast('progress') +
        '<main class="a-main a-progress" id="main-content">' +
          '<header class="a-page-head a-page-head--row">' +
            '<div><p class="a-eyebrow">Progress</p><h1>Progress.</h1></div>' +
            '<p class="a-page-note">Measured work only.<br>Estimates are labelled.</p>' +
          '</header>' +
          '<div class="a-progress-controls">' +
            '<div class="a-periods" role="group" aria-label="Time period">' + periodBtns + '</div>' +
            '<div class="a-metrics" role="group" aria-label="Metric">' + metricBtns + '</div>' +
          '</div>' +
          '<section class="a-progress-hero" aria-labelledby="a-progress-title">' +
            '<div class="a-progress-hero__head">' +
              '<div><p class="a-eyebrow" id="a-progress-title">' + esc(metric.title) + '</p>' +
                '<div class="a-progress-number"><strong>' + esc(bigValue) + '</strong><span>' + esc(unit) + '</span></div></div>' +
              '<p class="a-progress-delta"><strong>' + esc(deltaText) + '</strong><span>over ' + esc(periodText) + '</span></p>' +
            '</div>' +
            '<div class="a-progress-chart">' + chart + '</div>' +
            '<p class="a-progress-foot">' + esc(metric.note) + '</p>' +
          '</section>' +
          '<section class="a-kpis" aria-label="Key numbers">' + kpiTiles + '</section>' +
          '<div class="a-progress-cols">' +
            '<section class="a-prs" aria-labelledby="a-prs-title">' +
              '<div class="a-section-head"><h2 id="a-prs-title">Personal records</h2><span>Last 4 weeks</span></div>' +
              '<table class="a-pr-table"><thead><tr><th scope="col">Lift</th><th scope="col">Best set</th><th scope="col">Est. 1RM</th><th scope="col">Date</th></tr></thead><tbody>' + prRows + '</tbody></table>' +
              '<div class="a-endurance">' +
                '<div class="a-section-head"><h2>Endurance</h2><span>Completed runs</span></div>' +
                '<dl class="a-endurance-stats">' +
                  '<div><dt>5K best</dt><dd>' + P.endurance.best5k + '</dd></div>' +
                  '<div><dt>10K best</dt><dd>' + P.endurance.best10k + '</dd></div>' +
                  '<div><dt>Longest</dt><dd>' + P.endurance.longest + '</dd></div>' +
                  '<div><dt>Last 4 weeks</dt><dd>' + P.endurance.distance + '</dd></div>' +
                '</dl>' +
                '<p class="a-progress-foot">' + esc(P.endurance.runs) + ' runs · ' + esc(P.endurance.avgPace) + ' average · ' + esc(P.endurance.note) + '</p>' +
              '</div>' +
            '</section>' +
            '<div class="a-progress-side">' +
              '<section class="a-balance" aria-labelledby="a-balance-title">' +
                '<div class="a-section-head"><h2 id="a-balance-title">Muscle balance</h2><span>' + P.muscleSummary.sets + ' sets</span></div>' +
                '<ul class="a-balance__list">' + muscleRows + '</ul>' +
                '<p class="a-progress-foot">' + esc(P.muscleSummary.note) + '</p>' +
              '</section>' +
              '<section class="a-conditioning" aria-labelledby="a-cond-title">' +
                '<div class="a-section-head"><h2 id="a-cond-title">Conditioning</h2><span>Empty</span></div>' +
                '<p class="a-empty">' + esc(P.conditioning.note) + '</p>' +
              '</section>' +
            '</div>' +
          '</div>' +
        '</main>';
      return shell('progress', inner, { nav: true });
    }

    // ── Plans ──────────────────────────────────────────────────────────────
    function planCells() {
      const cells = D.plans.calendarCells.map((c) => Object.assign({}, c));
      if (state.moveSat === 'friday' || state.moveSat === 'sunday') {
        const sat = cells.find((c) => c.iso === '2026-12-05');
        const targetIso = state.moveSat === 'friday' ? '2026-12-04' : '2026-12-06';
        const target = cells.find((c) => c.iso === targetIso);
        const longRun = { type: 'run', title: 'Long Run', short: 'Long run', meta: '12 km · conversational' };
        const recovery = state.moveSat === 'friday'
          ? { type: 'recovery', title: 'Recovery', short: 'Recovery', meta: '20 min shakeout' }
          : { type: 'recovery', title: 'Recovery', short: 'Recovery', meta: 'Easy walk' };
        Object.assign(sat, { type: 'recovery', title: 'Recovery', short: 'Recovery', meta: 'Easy walk' });
        Object.assign(target, longRun);
        if (state.moveSat === 'friday') {
          // Long run sits on Friday; Saturday becomes a recovery day.
          Object.assign(target, longRun);
          Object.assign(sat, recovery);
        } else {
          // Sunday becomes the long run; Saturday becomes recovery.
          Object.assign(target, longRun);
          Object.assign(sat, recovery);
        }
      }
      return cells;
    }

    function plansMarkup() {
      const P = D.plans;
      const cells = planCells();
      const selected = cells.find((c) => c.iso === state.selectedDay) || cells[0];
      const selectedLabel = selected.iso === D.today ? 'Today · Mon 30 Nov' : new Date(selected.iso + 'T12:00:00Z').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      const todayCell = cells.find((c) => c.isToday);

      const weekDays = cells.filter((c) => c.iso >= '2026-11-30' && c.iso <= '2026-12-06');
      const weekBtns = weekDays.map((c) => {
        const iso = c.iso;
        const isSelected = iso === state.selectedDay;
        const cls = 'a-day' + (isSelected ? ' is-selected' : '') + (c.isToday ? ' is-today' : '') + ' a-type-' + c.type;
        return '<button type="button" class="' + cls + '" data-a-day="' + iso + '" aria-pressed="' + isSelected + '" aria-label="' + esc(c.dow + ' ' + c.num + ' ' + c.title + (c.isToday ? ', today' : '')) + '">' +
          '<span class="a-day__dow">' + esc(c.dow) + '</span>' +
          '<strong class="a-day__num">' + esc(c.num) + '</strong>' +
          '<span class="a-day__title">' + esc(c.short) + '</span>' +
          '<i class="a-day__dot" aria-hidden="true"></i>' +
        '</button>';
      }).join('');

      const monthBtns = cells.map((c) => {
        const iso = c.iso;
        const isSelected = iso === state.selectedDay;
        const cls = 'a-monthcell' + (isSelected ? ' is-selected' : '') + (c.isToday ? ' is-today' : '') + (!c.inMonth ? ' is-out' : '') + ' a-type-' + c.type;
        return '<button type="button" class="' + cls + '" data-a-day="' + iso + '" aria-pressed="' + isSelected + '" aria-label="' + esc(c.dow + ' ' + c.num + ' ' + (c.inMonth ? 'December' : (c.iso < '2026-12-01' ? 'November' : 'January')) + ' ' + c.title + (c.isToday ? ', today' : '')) + '">' +
          '<span>' + esc(c.num) + '</span>' + (c.type !== 'rest' ? '<i class="a-day__dot" aria-hidden="true"></i>' : '') +
        '</button>';
      }).join('');

      const selectedAction = selected.isToday && selected.type === 'strength'
          ? '<button type="button" class="a-textlink a-textlink--action" data-nav="active">Start ' + esc(selected.title) + ' ' + icon('arrowRight') + '</button>'
          : selected.type !== 'rest'
            ? '<button type="button" class="a-textlink a-textlink--action" data-a-session-preview="' + selected.iso + '">Session details ' + icon('arrowRight') + '</button>'
            : '';

      const blockSegments = P.blocks.map((b) =>
        '<li class="a-block__seg is-' + b.state + '" style="--w:' + (b.range[1] - b.range[0] + 1) + '">' +
          '<div class="a-block__head"><span class="a-block__name">' + esc(b.name) + '</span><span class="a-block__weeks">' + esc(b.weeks) + '</span>' + (b.state === 'current' ? '<em>Now</em>' : '') + '</div>' +
          '<p>' + esc(b.detail) + '</p>' +
        '</li>'
      ).join('');

      const upcomingRows = P.upcoming.map((u) =>
        '<li><button type="button" class="a-upcoming__row' + (u.iso === state.selectedDay ? ' is-selected' : '') + '" data-a-day="' + esc(u.iso) + '" aria-pressed="' + (u.iso === state.selectedDay) + '">' +
          '<span class="a-upcoming__when">' + esc(u.when) + '</span>' +
          '<span class="a-upcoming__info"><strong>' + esc(u.title) + '</strong><small>' + esc(u.detail) + '</small></span>' +
          icon('chevronRight') +
        '</button></li>'
      ).join('');

      const inner = mast('plans') +
        '<main class="a-main a-plans" id="main-content">' +
          '<header class="a-page-head a-plans-head">' +
            '<div><p class="a-eyebrow">Plans</p><h1>' + esc(P.name) + '</h1>' +
              '<p class="a-sub">Week ' + P.currentWeek + ' of ' + P.weeks + ' · ' + esc(D.athlete.block) + ' block · ' + esc(P.goal) + '</p></div>' +
            '<div class="a-plan-actions">' +
              '<button type="button" class="a-plan-btn" data-a-adjust>' + icon('calendar') + 'Adjust week</button>' +
              '<button type="button" class="a-quiet-link" data-a-edit>' + icon('edit') + 'Edit plan</button>' +
            '</div>' +
          '</header>' +
          '<section class="a-block" aria-labelledby="a-block-title">' +
            '<div class="a-section-head"><h2 id="a-block-title">Block timeline</h2><span>Week ' + P.currentWeek + ' / ' + P.weeks + '</span></div>' +
            '<ol class="a-block__segs">' + blockSegments + '</ol>' +
          '</section>' +
          '<div class="a-plans-cols">' +
            '<section class="a-calendar" aria-labelledby="a-cal-title">' +
              '<div class="a-cal-head">' +
                '<h2 id="a-cal-title">Schedule</h2>' +
                '<div class="a-cal-toggle" role="group" aria-label="Calendar view">' +
                  '<button type="button" data-a-cal-view="week" aria-pressed="' + (state.planView === 'week') + '">Week</button>' +
                  '<button type="button" data-a-cal-view="month" aria-pressed="' + (state.planView === 'month') + '">Month</button>' +
                '</div>' +
              '</div>' +
              (state.planView === 'week'
                ? '<p class="a-cal-caption">Week of 30 November</p><div class="a-cal-week" role="group" aria-label="Week of 30 November">' + weekBtns + '</div>'
                : '<p class="a-cal-caption">December 2026</p><div class="a-month-dows" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="a-month-grid" role="group" aria-label="December 2026">' + monthBtns + '</div>') +
              '<div class="a-cal-legend" aria-label="Session types"><span><i class="a-leg a-type-strength"></i>Strength</span><span><i class="a-leg a-type-run"></i>Run</span><span><i class="a-leg a-type-hybrid"></i>Hybrid</span><span><i class="a-leg a-type-recovery"></i>Recovery</span></div>' +
              '<div class="a-day-detail">' +
                '<p class="a-eyebrow">' + esc(selectedLabel) + '</p>' +
                '<h3>' + esc(selected.title) + '</h3>' +
                '<p class="a-day-detail__meta">' + esc(selected.meta) + (selected.isToday ? ' <span>· Today</span>' : '') + '</p>' +
                selectedAction +
              '</div>' +
            '</section>' +
            '<aside class="a-plans-side">' +
              '<section class="a-upcoming" aria-labelledby="a-upcoming-title">' +
                '<div class="a-section-head"><h2 id="a-upcoming-title">Upcoming</h2><span>Next 4</span></div>' +
                '<ul>' + upcomingRows + '</ul>' +
              '</section>' +
              '<section class="a-adherence" aria-labelledby="a-ah-title">' +
                '<div class="a-section-head"><h2 id="a-ah-title">Adherence</h2><span>Last 4 weeks</span></div>' +
                '<dl class="a-adherence-stats">' +
                  '<div><dt>Adherence</dt><dd>' + P.adhesions.adherencePct + '<small>%</small></dd></div>' +
                  '<div><dt>Key sessions</dt><dd>' + P.adhesions.completed + '<small>/ ' + P.adhesions.total + '</small></dd></div>' +
                  '<div><dt>Streak</dt><dd>' + P.adhesions.streakWeeks + '<small>wks</small></dd></div>' +
                '</dl>' +
                '<p class="a-progress-foot">' + esc(P.adhesions.note) + '</p>' +
              '</section>' +
            '</aside>' +
          '</div>' +
        '</main>';
      return shell('plans', inner, { nav: true });
    }

    // ── Plan sheets ────────────────────────────────────────────────────────
    function openScheduleSheet() {
      const options = D.plans.schedulingOptions.map((opt) => {
        const active = (opt.id === 'keep' && !state.moveSat) || state.moveSat === opt.id;
        return '<button type="button" class="s3-sheet-option" data-a-sched="' + opt.id + '" aria-pressed="' + active + '"><strong>' + esc(opt.label) + '</strong><span>' + esc(opt.detail) + '</span></button>';
      }).join('');
      S3.openSheet(app, {
        eyebrow: 'Week 5 · Schedule',
        title: 'Adjust Saturday’s long run',
        body: '<p>Pick a new slot for the 12 km long run. This prototype updates the visual schedule only.</p>' + options,
        footer: '<button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button>',
        onMount(layer, close) {
          layer.querySelectorAll('[data-a-sched]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const id = btn.dataset.aSched;
              state.moveSat = id === 'keep' ? null : id;
              if (id === 'friday') state.selectedDay = '2026-12-04';
              if (id === 'sunday') state.selectedDay = '2026-12-06';
              if (id === 'keep') state.selectedDay = '2026-12-05';
              close();
              draw();
              S3.toast(app, id === 'keep' ? 'Long run stays on Saturday' : id === 'friday' ? 'Long run moved to Friday 4 Dec' : 'Long run moved to Sunday 6 Dec');
            });
          });
        },
      });
    }

    function openEditSheet() {
      const rows = D.plans.editable.map((item) => {
        const idx = state.edits[item.id] || 0;
        return '<div class="a-edit-row">' +
          '<div><span class="a-edit-label">' + esc(item.label) + '</span><strong data-a-edit-value="' + item.id + '">' + esc(item.options[idx]) + '</strong></div>' +
          '<button type="button" class="a-edit-cycle" data-a-edit-cycle="' + item.id + '" aria-label="Change ' + esc(item.label) + '">Change</button>' +
        '</div>';
      }).join('');
      S3.openSheet(app, {
        eyebrow: 'Plan settings',
        title: 'Edit plan',
        body: '<p>Prototype controls — nothing is saved to application storage.</p>' + rows,
        footer: '<button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button><button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-a-edit-save>Save changes</button>',
        onMount(layer, close) {
          layer.querySelectorAll('[data-a-edit-cycle]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const item = D.plans.editable.find((e) => e.id === btn.dataset.aEditCycle);
              state.edits[item.id] = ((state.edits[item.id] || 0) + 1) % item.options.length;
              const out = layer.querySelector('[data-a-edit-value="' + item.id + '"]');
              if (out) out.textContent = item.options[state.edits[item.id]];
            });
          });
          const save = layer.querySelector('[data-a-edit-save]');
          if (save) save.addEventListener('click', () => { close(); S3.toast(app, 'Plan settings updated in this prototype'); });
        },
      });
    }

    function openQuickSheet(type) {
      if (type === 'strength') {
        ctx.navigate('active');
        return;
      }
      const isRun = type === 'run';
      const body = isRun
        ? '<p>Outdoor GPS run setup preview.</p>' +
          '<div class="a-quick-summary"><div><span>Mode</span><strong>Outdoor GPS</strong></div><div><span>Target</span><strong>Open distance</strong></div><div><span>Audio cues</span><strong>Every kilometre</strong></div></div>' +
          '<p>Phase A prototypes the visual system; the live GPS run screen remains unchanged.</p>'
        : '<p>Conditioning timer setup preview.</p>' +
          '<div class="a-quick-summary"><div><span>Format</span><strong>EMOM 12</strong></div><div><span>Work</span><strong>20 s · easy pace</strong></div><div><span>Rounds</span><strong>12</strong></div></div>' +
          '<p>Phase A prototypes the visual system; live conditioning setup remains unchanged.</p>';
      S3.openSheet(app, {
        eyebrow: isRun ? 'Quick start · Run' : 'Quick start · Conditioning',
        title: isRun ? 'Outdoor run' : 'Conditioning timer',
        body: body,
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-a-quick-ok>Start ' + (isRun ? 'run' : 'timer') + '</button><button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button>',
        onMount(layer, close) {
          const ok = layer.querySelector('[data-a-quick-ok]');
          if (ok) ok.addEventListener('click', () => { close(); S3.toast(app, isRun ? 'Run setup previewed' : 'Conditioning preview ready'); });
        },
      });
    }

    function openSessionSheet(iso) {
      const cell = planCells().find((c) => c.iso === iso);
      if (!cell) return;
      S3.openSheet(app, {
        eyebrow: cell.dow + ' ' + cell.num + ' · Session preview',
        title: cell.title,
        body: '<p>' + esc(cell.meta) + '</p><p>' + esc((cell.type === 'run' || cell.type === 'hybrid') ? 'Endurance session with an easy, conversational pace target.' : cell.type === 'recovery' ? 'Recovery day: optional walk and mobility. No lifting planned.' : cell.type === 'rest' ? 'Full rest day. Nothing scheduled.' : 'Strength session with prescribed sets and RIR targets.') + '</p>',
        footer: cell.isToday && cell.type === 'strength' ? '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-a-session-start>Start workout</button>' : '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-sheet-close>Close</button>',
        onMount(layer, close) {
          const start = layer.querySelector('[data-a-session-start]');
          if (start) start.addEventListener('click', () => { close(); ctx.navigate('active'); });
        },
      });
    }

    function openRoutineSheet(routineId) {
      const r = D.train.routines.find((item) => item.id === routineId);
      S3.openSheet(app, {
        eyebrow: 'Routine · ' + r.badge,
        title: r.title,
        body: '<p>' + esc(r.meta) + '</p><p>' + esc(r.last) + '</p><p>This visual prototype demonstrates the full active logger with today’s Upper Strength session. ' + esc(r.title) + ' keeps its existing behaviour in the shipped app.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-a-open-today>Open today’s workout</button><button type="button" class="s3-sheet-btn" data-sheet-close>Back</button>',
        onMount(layer, close) {
          const open = layer.querySelector('[data-a-open-today]');
          if (open) open.addEventListener('click', () => { close(); ctx.navigate('active'); });
        },
      });
    }

    function finishWorkout() {
      S3.openSheet(app, {
        eyebrow: 'Session · Upper Strength',
        title: 'Workout complete.',
        body: '<div class="a-finish-summary"><div><span>Sets</span><strong>' + D.session.totalSets + ' / ' + D.session.totalSets + '</strong></div><div><span>Strength volume</span><strong>' + Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg</strong></div><div><span>Elapsed</span><strong>' + S3.fmtTime(state.elapsed, true) + '</strong></div></div>' +
          '<p>Synthetic prototype summary. In the app, saving writes the real completed session to your local state.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-a-finish-home>Back to Home</button><button type="button" class="s3-sheet-btn" data-sheet-close>Keep editing</button>',
        onMount(layer, close) {
          const home = layer.querySelector('[data-a-finish-home]');
          if (home) home.addEventListener('click', () => { close(); ctx.navigate('home'); });
        },
      });
    }

    function exerciseCompleteSheet(ex) {
      S3.openSheet(app, {
        eyebrow: 'Exercise complete',
        title: ex.name + ' done',
        body: '<p>All ' + ex.setsTarget + ' working sets are logged. Rest defaults to ' + S3.fmtTime(ex.restSeconds) + ' before the next exercise, or move straight on when ready.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-sheet-close>Next exercise</button>',
      });
    }

    // ── Routing / rendering ────────────────────────────────────────────────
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
      const prevScroll = app.querySelector('.a-scroll');
      const scrollTop = prevScroll ? prevScroll.scrollTop : 0;
      app.className = 's3-app s3-concept-a';
      app.dataset.theme = ctx.theme;
      app.dataset.screen = ctx.screen;
      app.innerHTML = markup();
      const nextScroll = app.querySelector('.a-scroll');
      if (nextScroll) nextScroll.scrollTop = scrollTop;
      if (focusSelector) {
        const target = app.querySelector(focusSelector);
        if (target) target.focus({ preventScroll: true });
      }
    }

    function handleClick(event) {
      const nav = event.target.closest('[data-nav]');
      if (nav) { event.preventDefault(); ctx.navigate(nav.dataset.nav); return; }

      if (ctx.screen === 'active') {
        const exTab = event.target.closest('[data-a-ex]');
        if (exTab) { state.activeExercise = Number(exTab.dataset.aEx); draw('.a-extab.is-active'); return; }
        const rir = event.target.closest('[data-a-rir]');
        if (rir) {
          const ex = activeExercise();
          state.rir[ex.id] = Number(rir.dataset.aRir);
          draw('[data-a-rir="' + state.rir[ex.id] + '"]');
          return;
        }
        if (event.target.closest('[data-a-rest-plus]')) {
          state.rest += 30; state.restTotal += 30; updateTickerDom();
          S3.toast(app, 'Added 30 seconds of rest');
          return;
        }
        if (event.target.closest('[data-a-rest-skip]')) {
          state.resting = false; state.rest = 0; draw('[data-a-weight]');
          return;
        }
        if (event.target.closest('[data-a-pause]')) {
          state.paused = !state.paused;
          draw('[data-a-pause]');
          return;
        }
        if (event.target.closest('[data-a-finish]')) {
          state.finished = true; finishWorkout(); return;
        }
        return;
      }

      if (ctx.screen === 'train') {
        const routine = event.target.closest('[data-a-routine]');
        if (routine) {
          state.trainSelected = routine.dataset.aRoutine;
          draw('[data-a-routine="' + state.trainSelected + '"]');
          return;
        }
        const quick = event.target.closest('[data-a-quick]');
        if (quick) { openQuickSheet(quick.dataset.aQuick); return; }
        const start = event.target.closest('[data-a-routine-start]');
        if (start) {
          if (start.dataset.aRoutineStart === 'upper') ctx.navigate('active');
          else openRoutineSheet(start.dataset.aRoutineStart);
          return;
        }
        const info = event.target.closest('[data-a-routine-info]');
        if (info) { openRoutineSheet(info.dataset.aRoutineInfo); return; }
        return;
      }

      if (ctx.screen === 'progress') {
        const period = event.target.closest('[data-a-period]');
        if (period) { state.period = period.dataset.aPeriod; draw('[data-a-period="' + state.period + '"]'); return; }
        const metric = event.target.closest('[data-a-metric]');
        if (metric) { state.metric = metric.dataset.aMetric; draw('[data-a-metric="' + state.metric + '"]'); return; }
        return;
      }

      if (ctx.screen === 'plans') {
        const view = event.target.closest('[data-a-cal-view]');
        if (view) { state.planView = view.dataset.aCalView; draw('[data-a-cal-view="' + state.planView + '"]'); return; }
        const day = event.target.closest('[data-a-day]');
        if (day) {
          state.selectedDay = day.dataset.aDay;
          if (state.planView === 'week' && (state.selectedDay < '2026-11-30' || state.selectedDay > '2026-12-06')) state.planView = 'month';
          draw('[data-a-day="' + state.selectedDay + '"].is-selected');
          return;
        }
        if (event.target.closest('[data-a-adjust]')) { openScheduleSheet(); return; }
        if (event.target.closest('[data-a-edit]')) { openEditSheet(); return; }
        const preview = event.target.closest('[data-a-session-preview]');
        if (preview) { openSessionSheet(preview.dataset.aSessionPreview); return; }
      }
    }

    function handleInput(event) {
      if (ctx.screen !== 'active') return;
      const ex = activeExercise();
      if (event.target.matches('[data-a-weight]')) {
        const value = event.target.value;
        state.weight[ex.id] = value;
        const btn = app.querySelector('[data-a-log]');
        if (btn) {
          const small = btn.querySelector('small');
          if (small) small.textContent = value + ' kg × ' + (state.reps[ex.id] || ex.repsTarget);
        }
      }
      if (event.target.matches('[data-a-reps]')) {
        const value = event.target.value;
        state.reps[ex.id] = value;
        const btn = app.querySelector('[data-a-log]');
        if (btn) {
          const small = btn.querySelector('small');
          if (small) small.textContent = (state.weight[ex.id] || ex.suggested) + ' kg × ' + value;
        }
      }
    }

    function handleSubmit(event) {
      if (ctx.screen !== 'active') return;
      event.preventDefault();
      if (allDone()) return;
      const ex = activeExercise();
      const exId = ex.id;
      const done = state.completed[exId] || 0;
      if (done >= ex.setsTarget) return;
      const weight = Math.max(0, Number(state.weight[exId]) || ex.suggested);
      const reps = Math.max(0, Math.round(Number(state.reps[exId]) || ex.repsTarget));
      state.weight[exId] = weight;
      state.reps[exId] = reps;
      state.logged[exId][done] = { w: weight, r: reps, rir: state.rir[exId] };
      state.completed[exId] = done + 1;
      state.rest = ex.restSeconds;
      state.restTotal = ex.restSeconds;
      state.resting = !allDone();
      if (done + 1 >= ex.setsTarget) {
        if (allDone()) {
          draw('[data-a-finish]');
          S3.toast(app, 'All sets logged — finish when ready');
        } else {
          const next = nextIncompleteIndex(state.activeExercise);
          state.activeExercise = next;
          draw('[data-a-log]');
          S3.toast(app, ex.short + ' complete — ' + activeExercise().short + ' is next');
        }
      } else {
        draw('[data-a-log]');
        S3.toast(app, 'Set ' + (done + 1) + ' logged · rest ' + S3.fmtTime(ex.restSeconds));
      }
    }

    app.className = 's3-app s3-concept-a';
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
        updateTickerDom();
      }, 1000);
    }

    return function cleanup() {
      if (timer) clearInterval(timer);
    };
  }

  window.STUDIO3_CONCEPTS = window.STUDIO3_CONCEPTS || {};
  window.STUDIO3_CONCEPTS.a = { id: 'a', name: 'Athletic Minimal', render };
})();
