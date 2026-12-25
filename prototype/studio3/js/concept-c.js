/* Concept C — Premium Hybrid. Original prototype for Studio 3.0 Phase A. */
(function () {
  'use strict';

  const esc = (v) => S3.esc(v);
  const icon = (name, cls) => window.icon(name, cls);

  const TYPE_LABEL = { strength: 'Strength', run: 'Run', hybrid: 'Hybrid', recovery: 'Recovery', rest: 'Rest' };
  const TYPE_ICON = { strength: 'dumbbell', run: 'run', hybrid: 'route', recovery: 'heart', rest: 'moon' };

  const ROUTINE_PREVIEWS = {
    upper: [
      { name: 'Barbell Bench Press', target: '4 × 5 · 82.5 kg', last: '80 kg × 5', note: 'RIR 2' },
      { name: 'Barbell Row', target: '3 × 8 · 72.5 kg', last: '70 kg × 8', note: 'RIR 2' },
      { name: 'Overhead Press', target: '3 × 5 · 47.5 kg', last: '45 kg × 5', note: 'RIR 2' },
    ],
    lower: [
      { name: 'Back Squat', target: '4 × 5 · 105 kg', last: '102.5 kg × 5', note: 'RIR 2' },
      { name: 'Romanian Deadlift', target: '3 × 8 · 85 kg', last: '82.5 kg × 8', note: 'RIR 2' },
      { name: 'Walking Lunge', target: '3 × 10 · 24 kg', last: '22.5 kg × 10', note: 'RIR 2' },
    ],
    'push-run': [
      { name: 'Incline Dumbbell Press', target: '3 × 10 · 30 kg', last: '30 kg × 10', note: 'Strength' },
      { name: 'Lateral Raise', target: '3 × 12 · 12 kg', last: '12 kg × 12', note: 'Strength' },
      { name: 'Cable Triceps Pushdown', target: '3 × 12 · 25 kg', last: '25 kg × 12', note: 'Strength' },
      { name: 'Easy Run', target: '6 km · conversational', last: '6.0 km · 33:12', note: 'Endurance' },
    ],
    'long-run': [
      { name: 'Warm-up walk', target: '8 minutes · easy', last: 'Completed', note: 'Endurance' },
      { name: 'Long Run', target: '12 km · conversational', last: '12.4 km · 5:11 /km', note: 'Endurance' },
      { name: 'Easy walk home', target: '6 minutes', last: 'Completed', note: 'Recovery' },
    ],
    'quick-lift': [
      { name: 'Barbell Bench Press', target: '3 × 5 · 82.5 kg', last: '80 kg × 5', note: 'RIR 2' },
      { name: 'Barbell Row', target: '3 × 8 · 72.5 kg', last: '70 kg × 8', note: 'RIR 2' },
    ],
  };

  function arcGauge(score) {
    return '<svg class="c-arc" viewBox="0 0 180 104" role="img" aria-label="Readiness ' + score + ' out of 100">' +
      '<path class="c-arc__track" d="M20 92 A70 70 0 0 1 160 92" pathLength="100"/>' +
      '<path class="c-arc__value" d="M20 92 A70 70 0 0 1 160 92" pathLength="100" stroke-dasharray="' + score + ' 100"/>' +
    '</svg>';
  }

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
      planView: 'week',
      selectedDay: D.plans.calendarCells.find((c) => c.isToday).iso,
      moveSat: null,
      edits: { duration: 0, progression: 0, deload: 0 },
    };
    let timer = null;

    function navList(current, className) {
      return D.ui.nav.map((n) =>
        '<button type="button" class="' + className + '" data-nav="' + n.id + '"' +
        (n.id === current ? ' aria-current="page"' : '') + '>' +
        icon(n.icon) + '<span>' + esc(n.label) + '</span></button>'
      ).join('');
    }

    function brandMark() {
      return '<span class="c-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none"><path d="M12 2.5 21 12l-9 9.5L3 12l9-9.5Z" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.5v9M8.5 12h7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></span>' +
        '<span class="c-wordmark">open<span>Hybrid</span></span>';
    }

    function rail(current) {
      return '<nav class="c-rail" aria-label="Desktop primary navigation">' +
        '<button type="button" class="c-rail__brand" data-nav="home" aria-label="OpenHybrid home">' + brandMark() + '</button>' +
        '<div class="c-rail__nav">' + navList(current, 'c-rail__item') + '</div>' +
        '<div class="c-rail__foot">' +
          '<span class="c-avatar" aria-hidden="true">AM</span>' +
          '<div><strong>Alex Morgan</strong><small>Week ' + D.athlete.week + ' of ' + D.athlete.totalWeeks + ' · ' + esc(D.athlete.block) + '</small></div>' +
        '</div>' +
      '</nav>';
    }

    function top(screen) {
      return '<header class="c-top">' +
        '<button type="button" class="c-top__brand" data-nav="home" aria-label="OpenHybrid home">' + brandMark() + '</button>' +
        '<div class="c-top__right"><span class="c-top__date">' + esc(D.shortDate) + '</span><span class="c-avatar" aria-label="Synthetic athlete Alex Morgan">AM</span></div>' +
      '</header>';
    }

    function bottomNav(current) {
      return '<nav class="c-dock" aria-label="Mobile primary navigation">' + navList(current, 'c-dock__item') + '</nav>';
    }

    function shell(screen, content, opts) {
      const o = opts || {};
      return rail(screen) +
        '<div class="c-scroll' + (o.nav ? ' has-dock' : '') + (o.active ? ' is-active' : '') + '">' + content + '</div>' +
        (o.nav ? bottomNav(screen) : '');
    }

    // ── Home ───────────────────────────────────────────────────────────────
    function homeMarkup() {
      const weekDays = D.weekDays.map((d) =>
        '<li class="c-week-day' + (d.status === 'today' ? ' is-today' : '') + ' c-type-' + d.type + '">' +
          '<span class="c-week-day__dow">' + d.dow + '</span>' +
          '<span class="c-week-day__num">' + d.num + '</span>' +
          '<span class="c-week-day__label">' + esc(d.short) + '</span>' +
        '</li>'
      ).join('');
      const exRows = D.exercises.map((ex) =>
        '<li><div><strong>' + esc(ex.name) + '</strong><small>Last ' + esc(ex.previousLabel) + '</small></div><span>' + ex.setsTarget + ' × ' + ex.repsTarget + '<small>' + ex.suggested + ' kg</small></span></li>'
      ).join('');
      const recent = D.recent.slice(0, 2).map((r) =>
        '<li><span class="c-recent-icon">' + icon(TYPE_ICON[r.type] || 'dumbbell') + '</span><div><strong>' + esc(r.title) + '</strong><small>' + esc(r.date) + ' · ' + esc(r.stat) + ' · ' + esc(r.meta) + '</small></div></li>'
      ).join('');

      const left =
        '<div class="c-home-left">' +
          '<section class="c-greeting" aria-labelledby="c-home-title">' +
            '<p class="c-eyebrow">' + esc(D.dateLabel) + '</p>' +
            '<h1 id="c-home-title">Good morning, <em>Alex.</em></h1>' +
            '<p class="c-greeting__sub">Week ' + D.athlete.week + ' of ' + D.athlete.totalWeeks + ' · ' + esc(D.athlete.block) + ' block · ' + esc(D.athlete.plan) + '</p>' +
          '</section>' +
          '<section class="c-ready-card c-surface-gradient" aria-labelledby="c-ready-title">' +
            '<div class="c-card-head"><div><p class="c-eyebrow" id="c-ready-title">Readiness</p><p class="c-ready-sub">Today’s recovery signal</p></div><span class="c-badge c-badge--mint"><i aria-hidden="true"></i>' + esc(D.readiness.label) + '</span></div>' +
            '<div class="c-ready-body">' +
              '<div class="c-arc-wrap">' + arcGauge(D.readiness.score) +
                '<div class="c-arc-center"><strong>' + D.readiness.score + '</strong><span>out of 100</span></div>' +
              '</div>' +
              '<dl class="c-ready-stats">' +
                '<div><dt>HRV</dt><dd>' + D.readiness.hrv + ' <small>ms</small></dd><em>' + esc(D.readiness.hrvDelta) + '</em></div>' +
                '<div><dt>Resting HR</dt><dd>' + D.readiness.rhr + ' <small>bpm</small></dd><em>' + esc(D.readiness.rhrDelta) + '</em></div>' +
                '<div><dt>Sleep</dt><dd>' + esc(D.readiness.sleep) + '</dd><em>' + esc(D.readiness.sleepDelta) + '</em></div>' +
              '</dl>' +
            '</div>' +
            '<p class="c-ready-foot">' + esc(D.readiness.summary) + ' <span>·</span> Training load ' + D.readiness.load + '% · ' + esc(D.readiness.loadLabel) + '</p>' +
          '</section>' +
          '<section class="c-today-card" aria-labelledby="c-today-title">' +
            '<div class="c-card-head"><p class="c-eyebrow">Today · ' + esc(D.todaySession.plannedTime) + '</p><span class="c-badge">' + esc(D.todaySession.kicker) + '</span></div>' +
            '<h2 id="c-today-title">' + esc(D.todaySession.title) + '</h2>' +
            '<p class="c-today-focus">' + esc(D.todaySession.focus) + '</p>' +
            '<p class="c-today-meta">' + esc(D.todaySession.duration) + ' <span>·</span> ' + D.todaySession.sets + ' sets <span>·</span> ' + esc(D.todaySession.volumeTarget) + ' planned</p>' +
            '<ul class="c-today-ex">' + exRows + '</ul>' +
            '<div class="c-today-actions">' +
              '<button type="button" class="c-btn c-btn--primary" data-nav="active">' + icon('play') + 'Start session</button>' +
              '<button type="button" class="c-btn c-btn--ghost" data-nav="train">Preview</button>' +
            '</div>' +
          '</section>' +
        '</div>';

      const right =
        '<div class="c-home-right">' +
          '<section class="c-week" aria-labelledby="c-week-title">' +
            '<div class="c-section-head"><h2 id="c-week-title">This week</h2><button type="button" class="c-textlink" data-nav="plans">Open plan ' + icon('arrowRight') + '</button></div>' +
            '<ol class="c-week-days">' + weekDays + '</ol>' +
          '</section>' +
          '<section class="c-coach-card" aria-labelledby="c-coach-title">' +
            '<div class="c-card-head"><p class="c-eyebrow" id="c-coach-title">A note from your coach</p><span class="c-badge c-badge--brass">Load</span></div>' +
            '<blockquote>“Add <em>2.5 kg</em> to bench. Keep RIR 2.”</blockquote>' +
            '<p>All four sets hit 5 reps at 80 kg last week. Earn the increase; stop the set if bar speed drops.</p>' +
            '<button type="button" class="c-textlink c-textlink--brass" data-c-coach>Why this recommendation ' + icon('arrowRight') + '</button>' +
          '</section>' +
          '<section class="c-recent" aria-labelledby="c-recent-title">' +
            '<div class="c-section-head"><h2 id="c-recent-title">Recently</h2><span>Last 7 days</span></div>' +
            '<ul class="c-recent-list">' + recent + '</ul>' +
            '<p class="c-best-line"><span aria-hidden="true">✦</span> New best · Bench Press 80 kg × 5 <small>23 Nov</small></p>' +
          '</section>' +
          '<section class="c-consistency" aria-labelledby="c-cons-title">' +
            '<div class="c-card-head"><p class="c-eyebrow" id="c-cons-title">Consistency</p><span class="c-badge c-badge--mint">On track</span></div>' +
            '<div class="c-consistency__body"><strong>16 <small>/ 17</small></strong><div><span>key sessions completed</span><small>94% adherence · 4-week streak</small></div></div>' +
            '<div class="c-progress-hair" role="img" aria-label="94 percent adherence"><span style="width:94%"></span></div>' +
          '</section>' +
        '</div>';

      const content = top('home') +
        '<main class="c-main c-home" id="main-content">' +
          '<div class="c-home-cols">' + left + right + '</div>' +
        '</main>';
      return shell('home', content, { nav: true });
    }

    // ── Train ──────────────────────────────────────────────────────────────
    function trainMarkup() {
      const selected = D.train.routines.find((r) => r.id === state.trainSelected) || D.train.routines[0];
      const preview = ROUTINE_PREVIEWS[selected.id] || [];
      const quick = D.train.quickStart.map((q) =>
        '<button type="button" class="c-quickbtn c-quickbtn--' + q.type + '" data-c-quick="' + q.id + '" aria-label="' + esc(q.title + ' — ' + q.detail) + '">' +
          '<span class="c-quickbtn__icon">' + icon(q.icon) + '</span>' +
          '<span class="c-quickbtn__text"><strong>' + esc(q.title) + '</strong><small>' + esc(q.detail) + '</small></span>' +
        '</button>'
      ).join('');
      const routineCards = D.train.routines.map((r) =>
        '<button type="button" class="c-routine-card' + (r.id === selected.id ? ' is-selected' : '') + '" data-c-routine="' + r.id + '" aria-pressed="' + (r.id === selected.id) + '">' +
          '<span class="c-routine-card__top"><span class="c-routine-card__icon c-type-bg-' + r.type + '">' + icon(TYPE_ICON[r.type] || 'dumbbell') + '</span><em>' + esc(r.badge) + '</em></span>' +
          '<strong>' + esc(r.title) + '</strong>' +
          '<small>' + esc(r.meta) + '</small>' +
        '</button>'
      ).join('');
      const previewRows = preview.map((ex, i) =>
        '<li><span class="c-preview-num">' + String(i + 1).padStart(2, '0') + '</span>' +
          '<div><strong>' + esc(ex.name) + '</strong><small>' + esc(ex.note) + ' · last ' + esc(ex.last) + '</small></div>' +
          '<span class="c-preview-target">' + esc(ex.target) + '</span>' +
        '</li>'
      ).join('');

      const content = top('train') +
        '<main class="c-main c-train" id="main-content">' +
          '<header class="c-page-head">' +
            '<p class="c-eyebrow">Train</p>' +
            '<h1>Train with intention.</h1>' +
            '<p class="c-page-sub">Choose today’s shape — or begin with a single movement.</p>' +
          '</header>' +
          '<section class="c-featured c-surface-gradient" aria-labelledby="c-feat-title">' +
            '<div class="c-featured__text">' +
              '<p class="c-eyebrow">Today · ' + esc(D.todaySession.plannedTime) + ' · Week ' + D.athlete.week + '</p>' +
              '<h2 id="c-feat-title">Upper Strength</h2>' +
              '<p class="c-featured__meta">' + esc(D.todaySession.duration) + ' <span>·</span> ' + D.todaySession.sets + ' sets <span>·</span> ' + esc(D.todaySession.focus) + '</p>' +
            '</div>' +
            '<ol class="c-feature-list">' + D.exercises.map((ex) => '<li><span>' + esc(ex.name) + '</span><small>' + ex.setsTarget + ' × ' + ex.repsTarget + ' · ' + ex.suggested + ' kg</small></li>').join('') + '</ol>' +
            '<div class="c-featured__actions"><button type="button" class="c-btn c-btn--primary" data-nav="active">' + icon('play') + 'Begin session</button><button type="button" class="c-textlink c-textlink--brass" data-nav="plans">View plan ' + icon('arrowRight') + '</button></div>' +
          '</section>' +
          '<section class="c-quick-section" aria-labelledby="c-quick-title">' +
            '<div class="c-section-head"><h2 id="c-quick-title">Quick start</h2><span>No routine needed</span></div>' +
            '<div class="c-quick-grid">' + quick + '</div>' +
          '</section>' +
          '<section class="c-routines-section" aria-labelledby="c-routines-title">' +
            '<div class="c-section-head"><h2 id="c-routines-title">Your routines</h2><span>' + D.train.routines.length + ' saved</span></div>' +
            '<div class="c-routine-cards">' + routineCards + '</div>' +
            '<div class="c-routine-detail" aria-live="polite">' +
              '<div class="c-routine-detail__head"><div><p class="c-eyebrow">Inside this routine</p><h3>' + esc(selected.title) + '</h3><p>' + esc(selected.last) + '</p></div><span class="c-badge">' + esc(TYPE_LABEL[selected.type] || 'Strength') + '</span></div>' +
              '<ol class="c-preview-list">' + previewRows + '</ol>' +
              '<div class="c-routine-detail__actions"><button type="button" class="c-btn c-btn--primary" data-c-routine-start="' + esc(selected.id) + '">' + icon('play') + 'Start routine</button><button type="button" class="c-textlink" data-c-routine-info="' + esc(selected.id) + '">Session details</button></div>' +
            '</div>' +
          '</section>' +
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
      const el = app.querySelector('.c-elapsed');
      if (el) el.textContent = S3.fmtTime(state.elapsed, true);
      const rest = app.querySelector('.c-rest-time');
      if (rest) rest.textContent = S3.fmtTime(state.rest);
      app.querySelectorAll('.c-side-volume').forEach((node) => { node.textContent = Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg'; });
      const ring = app.querySelector('.c-rest-ring .c-ring__value');
      if (ring) {
        const r = Number(ring.getAttribute('r'));
        const c = 2 * Math.PI * r;
        ring.setAttribute('stroke-dasharray', (Math.max(0, Math.min(1, state.rest / state.restTotal)) * c).toFixed(2) + ' ' + c.toFixed(2));
      }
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
        const cls = 'c-extab' + (idx === state.activeExercise ? ' is-active' : '') + (c >= item.setsTarget ? ' is-done' : '');
        return '<button type="button" class="' + cls + '" data-c-ex="' + idx + '" aria-pressed="' + (idx === state.activeExercise) + '">' +
          '<span class="c-extab__n">' + String(idx + 1).padStart(2, '0') + '</span>' +
          '<span class="c-extab__name">' + esc(item.short) + '</span>' +
          '<span class="c-extab__s">' + c + ' / ' + item.setsTarget + '</span>' +
        '</button>';
      }).join('');

      let pillItems = '';
      for (let i = 0; i < ex.setsTarget; i += 1) {
        const isDone = i < done;
        const isNext = i === done;
        const logged = isDone ? (state.logged[exId][i] || { w: ex.suggested, r: ex.repsTarget, rir: ex.rir }) : null;
        const w = isDone ? logged.w : (i === done ? Number(state.weight[exId]) || ex.suggested : ex.suggested);
        const r = isDone ? logged.r : (i === done ? Number(state.reps[exId]) || ex.repsTarget : ex.repsTarget);
        const rir = isDone ? logged.rir : (i === done ? state.rir[exId] : ex.rir);
        const status = isDone ? 'complete' : isNext ? 'next' : 'planned';
        pillItems += '<li class="c-setpill c-setpill--' + status + '">' +
          '<span class="c-setpill__top"><span>Set ' + (i + 1) + '</span>' + (isDone ? icon('check') : '') + '</span>' +
          '<strong>' + w + '<small> kg</small> × ' + r + '</strong>' +
          '<small>RIR ' + rir + ' · ' + status + '</small>' +
        '</li>';
      }

      const rirButtons = [4, 3, 2, 1, 0].map((v) =>
        '<button type="button" class="c-rir-opt" data-c-rir="' + v + '" aria-pressed="' + (state.rir[exId] === v) + '" aria-label="RIR ' + v + '">' + v + '</button>'
      ).join('');
      const rirHint = state.rir[exId] === 0 ? 'to failure' : state.rir[exId] + ' rep' + (state.rir[exId] === 1 ? '' : 's') + ' in reserve';
      const weightVal = state.weight[exId];
      const repsVal = state.reps[exId];

      const form = allDone()
        ? '<div class="c-finished"><span class="c-finished__mark">' + icon('check') + '</span><h2>All ten sets are yours.</h2><p>Every planned working set is logged. Take a breath, then finish or keep editing.</p><button type="button" class="c-btn c-btn--primary" data-c-finish>' + icon('check') + 'Finish workout</button></div>'
        : '<form class="c-set-form" data-c-form novalidate>' +
            '<div class="c-set-fields">' +
              '<label class="c-bigfield"><span class="c-bigfield__label">Weight</span><span class="c-bigfield__line"><input data-c-weight type="number" inputmode="decimal" step="0.5" min="0" value="' + weightVal + '" aria-label="Weight in kilograms"><small>kg</small></span></label>' +
              '<span class="c-set-divider" aria-hidden="true"></span>' +
              '<label class="c-bigfield"><span class="c-bigfield__label">Reps</span><span class="c-bigfield__line"><input data-c-reps type="number" inputmode="numeric" step="1" min="0" value="' + repsVal + '" aria-label="Repetitions"><small>reps</small></span></label>' +
            '</div>' +
            '<div class="c-rir-line">' +
              '<div class="c-rir-line__head"><span class="c-rir-label">RIR</span><small>' + esc(rirHint) + '</small></div>' +
              '<div class="c-rir-pills" role="group" aria-label="Reps in reserve">' + rirButtons + '</div>' +
            '</div>' +
            '<button type="submit" class="c-btn c-btn--primary c-complete-btn" data-c-log>' +
              '<span>' + icon('check') + 'Complete set ' + (done + 1) + '</span><small>' + weightVal + ' kg × ' + repsVal + '</small>' +
            '</button>' +
          '</form>';

      const details = '<details class="c-notes">' +
        '<summary><span class="c-notes__title">' + icon('spark') + '<span>Coach note &amp; form cues</span></span><span class="c-notes__meta">' + esc(ex.muscle) + '</span>' + icon('chevronDown', 'c-chevron') + '</summary>' +
        '<div class="c-notes__body">' +
          '<blockquote>' + esc(ex.coach) + '</blockquote>' +
          '<div class="c-notes__cols"><div><p class="c-eyebrow">Setup</p><p>' + esc(ex.setup) + '</p></div><div><p class="c-eyebrow">Cues</p><ul>' + ex.cues.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul></div></div>' +
          '<p class="c-notes__safety">' + icon('shield') + esc(ex.safety) + '</p>' +
        '</div>' +
      '</details>';

      const side = '<aside class="c-side" aria-label="Session overview">' +
        '<section class="c-side-card">' +
          '<p class="c-eyebrow">Session</p>' +
          '<h2>' + esc(D.session.name) + '</h2>' +
          '<p class="c-side-card__sub">' + esc(D.session.weekLabel) + '</p>' +
          '<dl class="c-side-stats">' +
            '<div><dt>Elapsed</dt><dd class="c-side-elapsed">' + S3.fmtTime(state.elapsed, true) + '</dd></div>' +
            '<div><dt>Working sets</dt><dd>' + total + ' <small>/ ' + D.session.totalSets + '</small></dd></div>' +
            '<div><dt>Volume</dt><dd class="c-side-volume">' + Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg</dd></div>' +
            '<div><dt>Next</dt><dd>' + (allDone() ? 'Finish' : esc(ex.short)) + '</dd></div>' +
          '</dl>' +
          '<div class="c-progress-hair" role="img" aria-label="' + pct + ' percent of sets complete"><span style="width:' + pct + '%"></span></div>' +
        '</section>' +
        '<section class="c-side-card c-side-card--quiet">' +
          '<p class="c-eyebrow">Plan rhythm</p>' +
          '<p class="c-side-quote">Week 5 of 8. Volume climbs, then holds before Peak.</p>' +
          '<div class="c-side-mini"><span>Week 5</span><span>8 weeks</span></div>' +
        '</section>' +
      '</aside>';

      const activebar = '<header class="c-activebar">' +
        '<button type="button" class="c-iconbtn" data-nav="home" aria-label="Back to Home">' + icon('chevronLeft') + '</button>' +
        '<div class="c-activebar__title"><strong>' + esc(D.session.name) + '</strong><span>' + esc(D.session.weekLabel) + '</span></div>' +
        '<div class="c-activebar__right"><span class="c-elapsed" aria-label="Elapsed time">' + S3.fmtTime(state.elapsed, true) + '</span>' +
          '<button type="button" class="c-iconbtn" data-c-pause aria-label="' + (state.paused ? 'Resume workout' : 'Pause workout') + '" aria-pressed="' + state.paused + '">' + icon(state.paused ? 'play' : 'pause') + '</button></div>' +
        '<div class="c-activebar__track"><span style="width:' + pct + '%"></span></div>' +
      '</header>';

      const rest = '<section class="c-rest-card' + (restHidden ? ' is-hidden' : '') + '" aria-label="Rest timer">' +
        '<div class="c-rest-ring">' + S3.ring((state.rest / state.restTotal) * 100, { size: 46, stroke: 4, className: 'c-ring c-ring--brass', label: 'Rest progress' }) + '</div>' +
        '<div class="c-rest-info"><p class="c-eyebrow">Rest</p><strong class="c-rest-time">' + S3.fmtTime(state.rest) + '</strong></div>' +
        '<div class="c-rest-actions"><button type="button" class="c-pillbtn" data-c-rest-plus>+30s</button><button type="button" class="c-pillbtn c-pillbtn--quiet" data-c-rest-skip>Skip rest</button></div>' +
      '</section>';

      const content =
        activebar +
        '<div class="c-scroll c-workout-scroll">' +
          '<div class="c-workout-grid">' +
            '<div class="c-exrail" role="group" aria-label="Exercises">' + exTabs + '</div>' +
            '<main class="c-logger" id="main-content">' +
              '<section class="c-set-card c-surface-gradient" aria-labelledby="c-ex-title">' +
                '<div class="c-ex-head">' +
                  '<p class="c-eyebrow">Exercise ' + String(state.activeExercise + 1).padStart(2, '0') + ' / ' + String(D.exercises.length).padStart(2, '0') + ' · ' + esc(ex.muscle) + '</p>' +
                  '<h1 id="c-ex-title">' + esc(ex.name) + '</h1>' +
                  '<div class="c-prev-row"><span><em>Previous</em> ' + esc(ex.previousLabel) + '</span><span class="c-prev-row__suggest"><em>Suggested</em> ' + ex.suggested + ' kg × ' + ex.repsTarget + ' · RIR ' + ex.rir + '</span></div>' +
                '</div>' +
                form +
                '<ol class="c-set-strip" aria-label="Today’s sets for ' + esc(ex.name) + '">' + pillItems + '</ol>' +
              '</section>' +
              rest +
              details +
            '</main>' +
            side +
          '</div>' +
        '</div>';
      return rail('active') + content;
    }

    // ── Progress ───────────────────────────────────────────────────────────
    function progressMarkup() {
      const P = D.progress;
      const isConditioning = state.metric === 'conditioning';
      const metric = isConditioning ? null : P.metrics[state.metric];
      const periodBtns = P.periodOrder.map((p) =>
        '<button type="button" class="c-period" data-c-period="' + p + '" aria-pressed="' + (state.period === p) + '" aria-label="' + esc(P.periods[p].label) + '">' + p + '</button>'
      ).join('');
      const metricBtns = P.metricOrder.concat(['conditioning']).map((m) => {
        const label = m === 'conditioning' ? 'Conditioning' : P.metrics[m].label;
        return '<button type="button" class="c-metric" data-c-metric="' + m + '" aria-pressed="' + (state.metric === m) + '">' + esc(label) + '</button>';
      }).join('');

      let body = '';
      if (isConditioning) {
        body = '<section class="c-empty-card c-surface-gradient" aria-labelledby="c-empty-title">' +
          '<span class="c-empty-card__mark" aria-hidden="true">' + icon('info') + '</span>' +
          '<p class="c-eyebrow">Conditioning · ' + esc(P.periods[state.period].label) + '</p>' +
          '<h2 id="c-empty-title">Nothing logged here yet.</h2>' +
          '<p>No conditioning sessions were recorded in this period. We have not estimated or inferred any values. When you log conditioning, its load and duration will appear here.</p>' +
          '<button type="button" class="c-btn c-btn--primary" data-c-metric="strength">Return to strength</button>' +
        '</section>';
      } else {
        const pts = P.points(state.metric, state.period);
        const first = pts[0].value, last = pts[pts.length - 1].value;
        const count = P.periods[state.period].count;
        const series = P.series[state.metric];
        const priorPts = count * 2 <= series.length ? series.slice(-count * 2, -count) : null;
        let compare = 'Prior period not available';
        if (priorPts) {
          const prevLast = priorPts[priorPts.length - 1];
          if (metric.deltaMode === 'pct') compare = (last >= prevLast ? '+' : '−') + Math.abs(((last - prevLast) / prevLast) * 100).toFixed(1) + '% vs prior period';
          else compare = (last >= prevLast ? '+' : '−') + Math.abs(last - prevLast).toFixed(1) + ' ' + metric.unit + ' vs prior period';
        }
        const diff = last - first;
        const delta = metric.deltaMode === 'pct'
          ? (diff >= 0 ? '+' : '−') + Math.abs(Math.round((diff / first) * 100)) + '%'
          : (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(1) + ' ' + metric.unit;
        const formatted = metric.format(last);
        const sp = formatted.indexOf(' ');
        const big = sp > 0 ? formatted.slice(0, sp) : formatted;
        const unit = sp > 0 ? formatted.slice(sp + 1) : '';
        const chartW = isNarrow ? 334 : 620;
        const chartH = isNarrow ? 190 : 250;
        let chart = S3.makeChart(pts, {
          width: chartW, height: chartH, padLeft: isNarrow ? 36 : 44, padRight: 14, padTop: 18, padBottom: 28,
          className: 'c-chart', label: metric.title + ', ' + P.periods[state.period].label, area: true, smooth: true,
          xLabels: isNarrow ? 3 : 5, format: (v) => (metric.unit === 't' ? v.toFixed(1) : Math.round(v)),
        }).svg;
        const svgOpenEnd = chart.indexOf('>');
        if (svgOpenEnd !== -1) {
          const defs = '<defs><linearGradient id="cAreaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>';
          chart = chart.slice(0, svgOpenEnd + 1) + defs + chart.slice(svgOpenEnd + 1);
        }

        const snapshot = P.kpis.map((k) =>
          '<li><span class="c-snap-label">' + esc(k.label) + '</span><strong>' + esc(k.value) + '</strong><span class="c-snap-delta">' + esc(k.delta) + ' <small>' + esc(k.note) + '</small></span></li>'
        ).join('');
        const insights = [
          { title: 'Bench strength is trending up.', body: 'Estimated 1RM rose ' + Math.max(0, diff).toFixed(1) + ' ' + metric.unit + ' over ' + P.periods[state.period].label + '. That is an estimate from working sets, not a tested max.' },
          { title: 'Volume is doing the work.', body: 'Weekly strength volume reached 18.6 tonnes, up 8% on the prior four weeks.' },
          { title: 'Endurance is holding steady.', body: 'Two completed runs totalling 18.4 km last week. Easy pace stayed under 5:35 /km.' },
        ].map((it, i) =>
          '<li><span class="c-insight-num">0' + (i + 1) + '</span><div><strong>' + esc(it.title) + '</strong><p>' + esc(it.body) + '</p></div></li>'
        ).join('');
        const prRows = P.prs.map((pr) =>
          '<tr><th scope="row">' + esc(pr.exercise) + '</th><td>' + esc(pr.best) + '</td><td>' + esc(pr.est) + '</td><td class="c-pr-date">' + esc(pr.date) + '</td></tr>'
        ).join('');
        const muscleRows = P.muscle.map((m) =>
          '<li><div class="c-muscle-row"><span>' + esc(m.group) + '</span><span><strong>' + m.pct + '%</strong><small>' + m.sets + ' sets</small></span></div><div class="c-muscle-track"><span style="width:' + m.pct + '%"></span></div></li>'
        ).join('');
        const runWeeks = P.endurance.weekly.slice(-8);
        const maxRun = Math.max.apply(null, runWeeks);
        const runBars = runWeeks.map((v) => '<span style="height:' + Math.round((v / maxRun) * 100) + '%" title="' + v.toFixed(1) + ' km"></span>').join('');

        body =
          '<div class="c-progress-grid">' +
            '<section class="c-chart-card c-surface-gradient c-area-chart" aria-labelledby="c-chart-title">' +
              '<div class="c-chart-head"><div><p class="c-eyebrow" id="c-chart-title">' + esc(metric.title) + '</p><div class="c-bigvalue"><strong>' + esc(big) + '</strong><span>' + esc(unit) + '</span></div></div>' +
                '<div class="c-chart-meta"><span class="c-delta-pill">' + esc(delta) + ' over ' + esc(P.periods[state.period].label) + '</span><span class="c-compare">' + esc(compare) + '</span></div></div>' +
              '<div class="c-chart-wrap">' + chart + '</div>' +
              '<p class="c-card-note">' + esc(metric.note) + '</p>' +
            '</section>' +
            '<section class="c-snapshot" aria-labelledby="c-snap-title">' +
              '<div class="c-card-head"><div><p class="c-eyebrow" id="c-snap-title">Snapshot</p><p class="c-card-sub">Latest 4 weeks</p></div><span class="c-badge">Measured</span></div>' +
              '<ul class="c-snapshot-list">' + snapshot + '</ul>' +
            '</section>' +
            '<section class="c-insights c-area-insights" aria-labelledby="c-insights-title">' +
              '<div class="c-card-head"><div><p class="c-eyebrow" id="c-insights-title">What changed</p><p class="c-card-sub">Read plainly</p></div></div>' +
              '<ol class="c-insight-list">' + insights + '</ol>' +
            '</section>' +
            '<section class="c-pr-card c-area-pr" aria-labelledby="c-pr-title">' +
              '<div class="c-card-head"><div><p class="c-eyebrow" id="c-pr-title">Personal records</p><p class="c-card-sub">Best completed sets · estimates labelled</p></div><span class="c-badge">6 records</span></div>' +
              '<div class="c-table-wrap"><table class="c-pr-table"><thead><tr><th scope="col">Lift</th><th scope="col">Best set</th><th scope="col">Est. 1RM</th><th scope="col" class="c-pr-date">Date</th></tr></thead><tbody>' + prRows + '</tbody></table></div>' +
            '</section>' +
            '<section class="c-balance c-area-balance" aria-labelledby="c-balance-title">' +
              '<div class="c-card-head"><div><p class="c-eyebrow" id="c-balance-title">Muscle balance</p><p class="c-card-sub">' + P.muscleSummary.sets + ' working sets · last 4 weeks</p></div><span class="c-badge">Balance</span></div>' +
              '<ul class="c-muscle-list">' + muscleRows + '</ul>' +
              '<p class="c-card-note">' + esc(P.muscleSummary.note) + '</p>' +
            '</section>' +
            '<section class="c-endurance c-area-endurance" aria-labelledby="c-endu-title">' +
              '<div class="c-card-head"><div><p class="c-eyebrow" id="c-endu-title">Endurance</p><p class="c-card-sub">Completed runs only</p></div><span class="c-badge">Run</span></div>' +
              '<dl class="c-endurance-stats"><div><dt>5K best</dt><dd>' + P.endurance.best5k + '</dd></div><div><dt>10K best</dt><dd>' + P.endurance.best10k + '</dd></div><div><dt>Longest</dt><dd>' + P.endurance.longest + '</dd></div><div><dt>Last 4 weeks</dt><dd>' + P.endurance.distance + '</dd></div></dl>' +
              '<div class="c-runbars" role="img" aria-label="Weekly running distance, last 8 weeks: ' + runWeeks.join(', ') + ' kilometres">' + runBars + '</div>' +
              '<p class="c-card-note">' + esc(P.endurance.runs) + ' runs · ' + esc(P.endurance.avgPace) + ' average · ' + esc(P.endurance.note) + '</p>' +
            '</section>' +
          '</div>';
      }

      const content = top('progress') +
        '<main class="c-main c-progress" id="main-content">' +
          '<header class="c-page-head">' +
            '<p class="c-eyebrow">Progress</p>' +
            '<h1>Progress, seen clearly.</h1>' +
            '<p class="c-page-sub">Quiet evidence of the work — measured, compared and never invented.</p>' +
          '</header>' +
          '<div class="c-progress-controls">' +
            '<div class="c-periods" role="group" aria-label="Time period">' + periodBtns + '</div>' +
            '<div class="c-metrics" role="group" aria-label="Metric">' + metricBtns + '</div>' +
          '</div>' +
          body +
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
      const selectedLabel = new Date(selected.iso + 'T12:00:00Z').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
      const weekCells = cells.filter((c) => c.iso >= '2026-11-30' && c.iso <= '2026-12-06');

      const timelineWeeks = Array.from({ length: P.weeks }, (_, i) => {
        const w = i + 1;
        const cls = w < P.currentWeek ? 'is-done' : w === P.currentWeek ? 'is-current' : 'is-upcoming';
        return '<li class="' + cls + '"><span class="c-tl-dot">' + (w < P.currentWeek ? icon('check') : w) + '</span><small>W' + w + '</small></li>';
      }).join('');
      const timelineFill = ((P.currentWeek - 1) / (P.weeks - 1)) * 100;
      const phases = P.blocks.map((b) => '<span style="flex:' + (b.range[1] - b.range[0] + 1) + '" class="' + (b.state === 'current' ? 'is-current' : b.state === 'done' ? 'is-done' : '') + '">' + esc(b.name) + '</span>').join('');

      const weekRows = weekCells.map((c) => {
        const isSelected = c.iso === state.selectedDay;
        return '<button type="button" class="c-agenda-row' + (isSelected ? ' is-selected' : '') + (c.isToday ? ' is-today' : '') + '" data-c-day="' + c.iso + '" aria-pressed="' + isSelected + '">' +
          '<span class="c-agenda-date"><strong>' + c.dow + '</strong><small>' + c.num + '</small></span>' +
          '<span class="c-agenda-dot c-type-bg-' + c.type + '">' + icon(TYPE_ICON[c.type] || 'moon') + '</span>' +
          '<span class="c-agenda-info"><strong>' + esc(c.title) + '</strong><small>' + esc(c.meta) + '</small></span>' +
          '<span class="c-agenda-tag">' + (c.isToday ? 'Today' : esc(TYPE_LABEL[c.type] || 'Day')) + '</span>' +
        '</button>';
      }).join('');

      const monthCells = cells.map((c) => {
        const isSelected = c.iso === state.selectedDay;
        const cls = 'c-monthcell c-type-' + c.type + (isSelected ? ' is-selected' : '') + (c.isToday ? ' is-today' : '') + (!c.inMonth ? ' is-out' : '');
        return '<button type="button" class="' + cls + '" data-c-day="' + c.iso + '" aria-pressed="' + isSelected + '" aria-label="' + esc(c.dow + ' ' + c.num + ' ' + c.title + (c.isToday ? ', today' : '')) + '">' +
          '<span class="c-monthcell__n">' + c.num + '</span>' + (c.type !== 'rest' ? '<span class="c-monthcell__dot"></span>' : '') +
        '</button>';
      }).join('');

      const selectedButton = selected.isToday && selected.type === 'strength'
        ? '<button type="button" class="c-btn c-btn--soft" data-nav="active">' + icon('play') + 'Begin ' + esc(selected.title) + '</button>'
        : selected.type !== 'rest' && selected.type !== 'recovery'
          ? '<button type="button" class="c-btn c-btn--soft" data-c-session="' + selected.iso + '">' + icon('info') + 'Session details</button>'
          : '';

      const upcomingRows = P.upcoming.map((u) =>
        '<li><button type="button" class="c-upcoming-row' + (u.iso === state.selectedDay ? ' is-selected' : '') + '" data-c-day="' + u.iso + '">' +
          '<span class="c-upcoming-date">' + esc(u.when) + '</span>' +
          '<span class="c-upcoming-info"><strong>' + esc(u.title) + '</strong><small>' + esc(u.detail) + '</small></span>' +
          icon('chevronRight') +
        '</button></li>'
      ).join('');

      const content = top('plans') +
        '<main class="c-main c-plans" id="main-content">' +
          '<header class="c-page-head c-plans-head">' +
            '<div><p class="c-eyebrow">Plans</p><h1>' + esc(P.name) + '</h1><p class="c-page-sub">Week ' + P.currentWeek + ' of ' + P.weeks + ' · ' + esc(D.athlete.block) + ' block · ' + esc(P.goal) + '</p></div>' +
            '<div class="c-plans-actions"><button type="button" class="c-btn c-btn--primary" data-c-adjust>' + icon('calendar') + 'Shape this week</button><button type="button" class="c-btn c-btn--ghost" data-c-edit>' + icon('edit') + 'Edit plan</button></div>' +
          '</header>' +
          '<div class="c-plans-grid">' +
            '<div class="c-plans-main">' +
              '<section class="c-block-card" aria-labelledby="c-block-title">' +
                '<div class="c-card-head"><div><p class="c-eyebrow" id="c-block-title">The journey</p><p class="c-card-sub">8-week block · week ' + P.currentWeek + ' in focus</p></div><span class="c-badge c-badge--brass">' + esc(D.athlete.block) + '</span></div>' +
                '<div class="c-timeline">' +
                  '<div class="c-timeline__rail"><span style="width:' + timelineFill + '%"></span></div>' +
                  '<ol class="c-timeline__weeks">' + timelineWeeks + '</ol>' +
                '</div>' +
                '<div class="c-timeline__phases">' + phases + '</div>' +
                '<p class="c-block-note"><strong>' + esc(D.athlete.block) + ':</strong> ' + esc(P.blocks.find((b) => b.state === 'current').detail) + '</p>' +
              '</section>' +
              '<section class="c-cal-card" aria-labelledby="c-cal-title">' +
                '<div class="c-card-head"><div><p class="c-eyebrow" id="c-cal-title">Schedule</p><h2>' + (state.planView === 'month' ? 'December 2026' : 'Week of 30 November') + '</h2></div>' +
                  '<div class="c-view-toggle" role="group" aria-label="Calendar view"><button type="button" data-c-cal-view="week" aria-pressed="' + (state.planView === 'week') + '">Week</button><button type="button" data-c-cal-view="month" aria-pressed="' + (state.planView === 'month') + '">Month</button></div></div>' +
                (state.planView === 'week'
                  ? '<div class="c-agenda" role="group" aria-label="Week of 30 November">' + weekRows + '</div>'
                  : '<div class="c-month-dows" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="c-month-grid" role="group" aria-label="December 2026">' + monthCells + '</div><div class="c-cal-legend"><span><i class="c-type-dot c-type-bg-strength"></i>Strength</span><span><i class="c-type-dot c-type-bg-run"></i>Run</span><span><i class="c-type-dot c-type-bg-hybrid"></i>Hybrid</span><span><i class="c-type-dot c-type-bg-recovery"></i>Recovery</span></div>') +
              '</section>' +
            '</div>' +
            '<aside class="c-plans-side">' +
              '<section class="c-selected-card c-surface-gradient" aria-live="polite" aria-labelledby="c-selected-title">' +
                '<div class="c-card-head"><p class="c-eyebrow">Selected · ' + esc(selectedLabel) + '</p><span class="c-selected-icon c-type-bg-' + selected.type + '">' + icon(TYPE_ICON[selected.type] || 'moon') + '</span></div>' +
                '<h2 id="c-selected-title">' + esc(selected.title) + '</h2>' +
                '<p class="c-selected-meta">' + esc(selected.meta) + (selected.isToday ? ' · Today' : '') + '</p>' +
                '<p class="c-selected-note">' + esc(selected.type === 'run' || selected.type === 'hybrid' ? 'Easy, conversational effort. The planned distance is a guide, not a test.' : selected.type === 'strength' ? 'Working sets use the RIR targets shown in the active logger.' : selected.type === 'recovery' ? 'Optional low-intensity movement and mobility.' : 'Full rest. Nothing to make up.') + '</p>' +
                selectedButton +
              '</section>' +
              '<section class="c-adherence-card" aria-labelledby="c-adh-title">' +
                '<div class="c-card-head"><p class="c-eyebrow" id="c-adh-title">Adherence</p><span class="c-badge c-badge--mint">On track</span></div>' +
                '<div class="c-adherence-main"><strong>' + P.adhesions.adherencePct + '<small>%</small></strong><div><span>key sessions completed</span><small>' + P.adhesions.completed + ' of ' + P.adhesions.total + ' · ' + P.adhesions.streakWeeks + '-week streak</small></div></div>' +
                '<div class="c-progress-hair" role="img" aria-label="' + P.adhesions.adherencePct + ' percent adherence"><span style="width:' + P.adhesions.adherencePct + '%"></span></div>' +
                '<p class="c-card-note">' + esc(P.adhesions.note) + '</p>' +
              '</section>' +
              '<section class="c-upcoming-card" aria-labelledby="c-up-title">' +
                '<div class="c-card-head"><div><p class="c-eyebrow" id="c-up-title">Coming up</p><p class="c-card-sub">Next 4 sessions</p></div></div>' +
                '<ul class="c-upcoming-list">' + upcomingRows + '</ul>' +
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
        title: 'Why add 2.5 kg?',
        body: '<p>Last week you completed four sets of five reps at 80 kg, all at RIR 2 or better. Under double progression, reaching the top of the rep range at the target RIR earns the next load increment.</p>' +
          '<div class="c-sheet-facts"><div><span>Last week</span><strong>80 kg × 5 × 4</strong></div><div><span>Suggested today</span><strong>82.5 kg × 5 · RIR 2</strong></div><div><span>Increment</span><strong>+2.5 kg</strong></div></div>' +
          '<p>Synthetic coaching example. In the app, the recommendation is calculated from your own logged sets and programme rules.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-sheet-close>Understood</button>',
      });
    }

    function openScheduleSheet() {
      const options = D.plans.schedulingOptions.map((opt) => {
        const active = (opt.id === 'keep' && !state.moveSat) || state.moveSat === opt.id;
        return '<button type="button" class="s3-sheet-option" data-c-sched="' + opt.id + '" aria-pressed="' + active + '"><strong>' + esc(opt.label) + '</strong><span>' + esc(opt.detail) + '</span></button>';
      }).join('');
      S3.openSheet(app, {
        eyebrow: 'Week 5 · Schedule',
        title: 'Shape this week',
        body: '<p>Move Saturday’s long run if the week needs it. This updates the prototype calendar only.</p>' + options,
        footer: '<button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button>',
        onMount(layer, close) {
          layer.querySelectorAll('[data-c-sched]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const id = btn.dataset.cSched;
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
        return '<div class="c-edit-row"><div><span class="c-edit-label">' + esc(item.label) + '</span><strong data-c-edit-value="' + item.id + '">' + esc(item.options[idx]) + '</strong></div>' +
          '<button type="button" class="c-pillbtn" data-c-edit-cycle="' + item.id + '" aria-label="Change ' + esc(item.label) + '">Change</button></div>';
      }).join('');
      S3.openSheet(app, {
        eyebrow: 'Plan settings',
        title: 'Edit plan',
        body: '<p>Prototype controls only — nothing is saved to application storage.</p>' + rows,
        footer: '<button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button><button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-c-edit-save>Save changes</button>',
        onMount(layer, close) {
          layer.querySelectorAll('[data-c-edit-cycle]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const item = D.plans.editable.find((e) => e.id === btn.dataset.cEditCycle);
              state.edits[item.id] = ((state.edits[item.id] || 0) + 1) % item.options.length;
              const out = layer.querySelector('[data-c-edit-value="' + item.id + '"]');
              if (out) out.textContent = item.options[state.edits[item.id]];
            });
          });
          const save = layer.querySelector('[data-c-edit-save]');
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
          ? '<p>A calm outdoor run, tracked by GPS when you are ready.</p><div class="c-sheet-facts"><div><span>Mode</span><strong>Outdoor GPS</strong></div><div><span>Target</span><strong>Open distance</strong></div><div><span>Audio cues</span><strong>Every kilometre</strong></div></div><p>Phase A prototypes the visual language; the live run screen keeps its existing behaviour.</p>'
          : '<p>A simple conditioning timer, without extra clutter.</p><div class="c-sheet-facts"><div><span>Format</span><strong>EMOM 12</strong></div><div><span>Work</span><strong>20 s · easy pace</strong></div><div><span>Rounds</span><strong>12</strong></div></div><p>Phase A prototypes the visual language; live conditioning setup keeps its existing behaviour.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-c-quick-ok>Start ' + (isRun ? 'run' : 'timer') + '</button><button type="button" class="s3-sheet-btn" data-sheet-close>Cancel</button>',
        onMount(layer, close) {
          const ok = layer.querySelector('[data-c-quick-ok]');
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
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-c-open-today>Open today’s workout</button><button type="button" class="s3-sheet-btn" data-sheet-close>Back</button>',
        onMount(layer, close) {
          const open = layer.querySelector('[data-c-open-today]');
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
        body: '<p>' + esc(cell.meta) + '</p><div class="c-sheet-facts"><div><span>Type</span><strong>' + esc(TYPE_LABEL[cell.type] || cell.type) + '</strong></div><div><span>Status</span><strong>' + (cell.isToday ? 'Today' : 'Planned') + '</strong></div></div><p>A preview of this session. In the app, all existing logging and scheduling controls remain available.</p>',
        footer: cell.isToday && cell.type === 'strength' ? '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-c-session-start>Begin workout</button>' : '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-sheet-close>Close</button>',
        onMount(layer, close) {
          const start = layer.querySelector('[data-c-session-start]');
          if (start) start.addEventListener('click', () => { close(); ctx.navigate('active'); });
        },
      });
    }

    function finishWorkout() {
      S3.openSheet(app, {
        eyebrow: 'Session · Upper Strength',
        title: 'A session well done.',
        body: '<div class="c-finish-grid"><div><span>Sets</span><strong>' + D.session.totalSets + ' / ' + D.session.totalSets + '</strong></div><div><span>Volume</span><strong>' + Math.round(volumeSoFar()).toLocaleString('en-AU') + ' kg</strong></div><div><span>Elapsed</span><strong>' + S3.fmtTime(state.elapsed, true) + '</strong></div></div><p>Synthetic prototype summary. In the app, saving writes the completed session to your local state only.</p>',
        footer: '<button type="button" class="s3-sheet-btn s3-sheet-btn--primary" data-c-finish-home>Back to Home</button><button type="button" class="s3-sheet-btn" data-sheet-close>Keep editing</button>',
        onMount(layer, close) {
          const home = layer.querySelector('[data-c-finish-home]');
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
      const prev = app.querySelector('.c-scroll');
      const top = prev ? prev.scrollTop : 0;
      app.className = 's3-app s3-concept-c';
      app.dataset.theme = ctx.theme;
      app.dataset.screen = ctx.screen;
      app.innerHTML = markup();
      const next = app.querySelector('.c-scroll');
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
        if (event.target.closest('[data-c-coach]')) openCoachSheet();
        return;
      }

      if (ctx.screen === 'train') {
        const routine = event.target.closest('[data-c-routine]');
        if (routine) { state.trainSelected = routine.dataset.cRoutine; draw('[data-c-routine="' + state.trainSelected + '"]'); return; }
        const quick = event.target.closest('[data-c-quick]');
        if (quick) { openQuickSheet(quick.dataset.cQuick); return; }
        const start = event.target.closest('[data-c-routine-start]');
        if (start) {
          if (start.dataset.cRoutineStart === 'upper') ctx.navigate('active');
          else openRoutineSheet(start.dataset.cRoutineStart);
          return;
        }
        const info = event.target.closest('[data-c-routine-info]');
        if (info) openRoutineSheet(info.dataset.cRoutineInfo);
        return;
      }

      if (ctx.screen === 'active') {
        const tab = event.target.closest('[data-c-ex]');
        if (tab) { state.activeExercise = Number(tab.dataset.cEx); draw('.c-extab.is-active'); return; }
        const rir = event.target.closest('[data-c-rir]');
        if (rir) {
          const ex = activeExercise();
          state.rir[ex.id] = Number(rir.dataset.cRir);
          draw('[data-c-rir="' + state.rir[ex.id] + '"]');
          return;
        }
        if (event.target.closest('[data-c-rest-plus]')) { state.rest += 30; state.restTotal += 30; tickerUpdate(); S3.toast(app, 'Added 30 seconds of rest'); return; }
        if (event.target.closest('[data-c-rest-skip]')) { state.resting = false; state.rest = 0; draw('[data-c-weight]'); return; }
        if (event.target.closest('[data-c-pause]')) { state.paused = !state.paused; draw('[data-c-pause]'); return; }
        if (event.target.closest('[data-c-finish]')) { finishWorkout(); return; }
        return;
      }

      if (ctx.screen === 'progress') {
        const period = event.target.closest('[data-c-period]');
        if (period) { state.period = period.dataset.cPeriod; draw('[data-c-period="' + state.period + '"]'); return; }
        const metric = event.target.closest('[data-c-metric]');
        if (metric) { state.metric = metric.dataset.cMetric; draw('[data-c-metric="' + state.metric + '"]'); return; }
        return;
      }

      if (ctx.screen === 'plans') {
        const view = event.target.closest('[data-c-cal-view]');
        if (view) { state.planView = view.dataset.cCalView; draw('[data-c-cal-view="' + state.planView + '"]'); return; }
        const day = event.target.closest('[data-c-day]');
        if (day) {
          state.selectedDay = day.dataset.cDay;
          if (state.planView === 'week' && (state.selectedDay < '2026-11-30' || state.selectedDay > '2026-12-06')) state.planView = 'month';
          draw('[data-c-day="' + state.selectedDay + '"]');
          return;
        }
        if (event.target.closest('[data-c-adjust]')) { openScheduleSheet(); return; }
        if (event.target.closest('[data-c-edit]')) { openEditSheet(); return; }
        const session = event.target.closest('[data-c-session]');
        if (session) openSessionSheet(session.dataset.cSession);
      }
    }

    function handleInput(event) {
      if (ctx.screen !== 'active') return;
      const ex = activeExercise();
      if (event.target.matches('[data-c-weight]')) {
        state.weight[ex.id] = event.target.value;
        const small = app.querySelector('.c-complete-btn small');
        if (small) small.textContent = event.target.value + ' kg × ' + (state.reps[ex.id] || ex.repsTarget);
      }
      if (event.target.matches('[data-c-reps]')) {
        state.reps[ex.id] = event.target.value;
        const small = app.querySelector('.c-complete-btn small');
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
        if (allDone()) { draw('[data-c-finish]'); S3.toast(app, 'All sets logged — finish when ready'); }
        else {
          state.activeExercise = nextIncompleteIndex(state.activeExercise);
          draw('[data-c-log]');
          S3.toast(app, ex.short + ' complete — ' + activeExercise().short + ' is next');
        }
      } else {
        draw('[data-c-log]');
        S3.toast(app, 'Set ' + (done + 1) + ' logged · rest ' + S3.fmtTime(ex.restSeconds));
      }
    }

    app.className = 's3-app s3-concept-c';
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
  window.STUDIO3_CONCEPTS.c = { id: 'c', name: 'Premium Hybrid', render };
})();
