/* OpenHybrid Performance (B+) — core screens: Home, Train, Active workout, Progress, Plans. */
(function () {
  'use strict';
  const PF = window.PF;
  const esc = PF.esc;
  const icon = PF.icon;
  const D = PF.D;
  const PD = window.PF_DATA;

  // ── Shared helpers ───────────────────────────────────────────────────────
  function greetingName(ui) {
    return ui.profile && ui.profile.firstName ? ui.profile.firstName : 'Alex';
  }
  function scenarioGreeting(ui, sc) {
    return String(sc.greeting || 'Good morning, <em>Alex.</em>').replace('Alex', esc(greetingName(ui)));
  }
  function weekContext(sc) {
    return 'Week ' + sc.weekNum + ' of ' + sc.weeks + ' · ' + esc(sc.phase) + ' block · Synthetic Hybrid Build';
  }
  function homeDayList(sc) {
    return sc.week || [];
  }
  function stateChip(sc) {
    if (sc.missed) return PF.chip('1 missed session', 'pf-chip--warning', 'alert');
    if (sc.deload) return PF.chip('Deload week', 'pf-chip--warning', 'layers');
    if (sc.returning) return PF.chip('Returning after a break', 'pf-chip--info', 'rotate');
    if (sc.restDay && !sc.empty) return PF.chip('Rest day', 'pf-chip--muted', 'moon');
    return '';
  }

  // ═════════════════════════════════════════════════════════════════════════
  // HOME
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.home = function home(ui) {
    const sc = ui.scenario;
    const ready = sc.readiness;
    const week = homeDayList(sc);
    const today = sc.today;
    const checkinDone = ui.mem.checkin.completed && !sc.empty;

    const readyCard = sc.readinessAvailable && ready ? (function () {
      const loadPct = Math.max(0, Math.min(100, ready.load));
      const trendBars = ready.trend.map((v, i) => '<span class="' + (i === ready.trend.length - 1 ? 'is-now' : '') + '" style="height:' + Math.max(18, Math.round(((v - 60) / 40) * 100)) + '%"></span>').join('');
      return '<section class="pf-card pf-ready pf-area-ready" aria-labelledby="pf-ready-title">' +
        '<div class="pf-card__head"><div><p class="pf-eyebrow">Recovery & readiness</p><h2 id="pf-ready-title">Readiness</h2></div>' + PF.chip(ready.label, 'pf-chip--good', 'heartPulse') + '</div>' +
        '<div class="pf-ready-body">' +
          '<div class="pf-arc-wrap">' + PF.arcGauge(ready.score) + '<div class="pf-arc-center"><strong>' + ready.score + '</strong><span>out of 100</span></div></div>' +
          '<div class="pf-ready-detail">' +
            '<dl class="pf-ready-metrics">' +
              '<div><dt>HRV</dt><dd>' + ready.hrv + ' <small>ms</small></dd><em>' + esc(ready.hrvDelta) + '</em></div>' +
              '<div><dt>Resting HR</dt><dd>' + ready.rhr + ' <small>bpm</small></dd><em>' + esc(ready.rhrDelta) + '</em></div>' +
              '<div><dt>Sleep</dt><dd>' + esc(ready.sleep) + '</dd><em>' + esc(ready.sleepDelta) + '</em></div>' +
              '<div><dt>Training load</dt><dd>' + ready.load + '% <small>' + esc(ready.loadLabel) + '</small></dd><em>7-day</em></div>' +
            '</dl>' +
            '<div class="pf-loadbar" role="img" aria-label="Training load ' + ready.load + ' percent, ' + esc(ready.loadLabel) + '"><span class="pf-loadbar__zone" style="left:60%;width:15%"></span><span class="pf-loadbar__marker" style="left:' + loadPct + '%"></span></div>' +
            '<p class="pf-ready-rec">' + icon('spark') + '<span>' + esc(ready.recommendation) + '</span></p>' +
          '</div>' +
        '</div>' +
        '<div class="pf-ready-foot">' +
          '<div class="pf-ready-trend"><span class="pf-eyebrow">7-day readiness</span><div class="pf-ready-bars" role="img" aria-label="Readiness over the last 7 days: ' + ready.trend.join(', ') + '">' + trendBars + '</div></div>' +
          '<div class="pf-ready-actions">' +
            '<button type="button" class="pf-textbtn" data-pf-action="readiness-why">Why this?</button>' +
            '<button type="button" class="pf-textbtn" data-pf-nav="recovery">Recovery details</button>' +
            '<button type="button" class="pf-textbtn" data-pf-nav="checkin">' + (checkinDone ? icon('checkCircle') + ' Check-in done' : 'Daily check-in') + '</button>' +
          '</div>' +
        '</div>' +
      '</section>';
    })() : '<section class="pf-card pf-ready pf-area-ready" aria-labelledby="pf-ready-title">' +
      '<div class="pf-card__head"><div><p class="pf-eyebrow">Recovery & readiness</p><h2 id="pf-ready-title">Readiness</h2></div>' + PF.chip('No data yet', 'pf-chip--muted', 'infoCircle') + '</div>' +
      '<div class="pf-ready-empty">' +
        '<div class="pf-arc-wrap pf-arc-wrap--empty"><div class="pf-arc-empty"><strong>—</strong><span>No score</span></div></div>' +
        '<div><h3>No readiness data yet</h3><p>Connect Health Connect or complete a daily check-in to see readiness. Nothing is estimated until there is real data to show.</p>' +
          '<div class="pf-ready-actions"><button type="button" class="pf-btn pf-btn--tonal" data-pf-nav="connected">' + icon('heartPulse') + 'Connect health data</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="checkin">Daily check-in</button></div></div>' +
      '</div>' +
    '</section>';

    let todayBody = '';
    if (today.restDay) {
      todayBody = '<div class="pf-today-rest">' +
        '<span class="pf-today-rest__icon">' + icon(today.title === 'No workout planned yet' ? 'calendar' : 'moon') + '</span>' +
        '<h3>' + (today.empty ? 'Choose how to begin' : 'Take the day easy') + '</h3>' +
        '<p>' + esc(today.intro) + '</p>' +
        (today.next ? '<p class="pf-today-rest__next">' + icon('arrowRight') + esc(today.next) + '</p>' : '') +
        '<div class="pf-today-actions">' +
          (today.empty
            ? '<button type="button" class="pf-btn pf-btn--primary" data-pf-nav="plans">' + icon('layers') + 'Browse programs</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="train">' + icon('play') + 'Quick start</button>'
            : '<button type="button" class="pf-btn pf-btn--primary" data-pf-nav="plans">' + icon('calendar') + '' + esc(today.nextAction || 'View plan') + '</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="start-today" data-kind="recovery">' + icon('heartPulse') + 'Easy recovery</button>') +
        '</div></div>';
    } else {
      const exRows = today.exercises.map((ex) => '<li><div><strong>' + esc(ex.name) + '</strong><small>Last ' + esc(ex.previousLabel || (ex.previous + ' kg × ' + ex.repsTarget)) + '</small></div><span>' + ex.setsTarget + ' × ' + ex.repsTarget + '<small>' + ex.suggested + ' kg · RIR ' + ex.rir + '</small></span></li>').join('');
      todayBody = '<p class="pf-today-context">' + (sc.empty ? 'Nothing scheduled yet' : 'Synthetic Hybrid Build · Week ' + sc.weekNum + ' · ' + esc(sc.phase)) + '</p>' +
        '<div class="pf-today-meta"><span>' + icon('clock') + esc(today.duration) + '</span><span>' + icon('list') + today.sets + ' working sets</span>' + (today.volume ? '<span>' + icon('chart') + esc(today.volume) + ' planned</span>' : '') + '</div>' +
        '<ul class="pf-today-ex">' + exRows + '</ul>' +
        '<div class="pf-today-actions">' +
          '<button type="button" class="pf-btn pf-btn--primary pf-btn--grow" data-pf-action="start-today" data-kind="' + esc(today.discipline || 'strength') + '">' + icon('play') + esc(today.cta || 'Start workout') + '</button>' +
          '<button type="button" class="pf-btn pf-btn--ghost" data-pf-action="preview-today">' + icon('eye') + 'Preview</button>' +
          '<button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="today-menu" aria-label="Workout actions">' + icon('more') + '</button>' +
        '</div>';
    }

    const todayCard = '<section class="pf-card pf-today pf-area-today" aria-labelledby="pf-today-title">' +
      '<div class="pf-card__head"><div><p class="pf-eyebrow">Today' + (today.time ? ' · ' + esc(today.time) : '') + '</p><h2 id="pf-today-title">' + esc(today.title) + '</h2></div>' +
        '<span class="pf-disc-tag ' + PF.disc(today.discipline).cls + '">' + PF.icon(PF.disc(today.discipline).icon) + esc(today.kicker || PF.disc(today.discipline).label) + '</span></div>' +
      todayBody +
      '</section>';

    const dayTiles = week.map((d) => {
      const status = d.status || (d.isToday ? 'today' : 'upcoming');
      const statusLabel = status === 'today' ? 'Today' : status === 'completed' ? 'Completed' : status === 'missed' || status === 'skipped' ? 'Missed' : status === 'moved' ? 'Moved' : status === 'rest' ? 'Rest' : status === 'recovery' ? 'Recovery' : 'Scheduled';
      return '<button type="button" class="pf-daytile pf-daytile--' + esc(status) + ' ' + PF.disc(d.discipline || d.type).cls + '" data-pf-action="home-day" data-day="' + esc(d.iso) + '" aria-label="' + esc(d.dow + ' ' + d.num + ', ' + d.title + ', ' + statusLabel) + '">' +
        '<span class="pf-daytile__dow">' + esc(d.dow) + '</span>' +
        '<span class="pf-daytile__num">' + esc(d.num) + '</span>' +
        '<span class="pf-daytile__bar" aria-hidden="true"></span>' +
        '<span class="pf-daytile__title">' + esc(d.short || d.title) + '</span>' +
        '<span class="pf-daytile__status">' + PF.statusIcon(status) + '<em>' + statusLabel + '</em></span>' +
      '</button>';
    }).join('');
    const weekLegend = '<div class="pf-week-legend" aria-label="Calendar state key"><span>' + icon('checkCircle') + 'Done</span><span>' + icon('alert') + 'Missed</span><span>' + icon('swap') + 'Moved</span><span>' + icon('heartPulse') + 'Recovery</span><span>' + icon('moon') + 'Rest</span></div>';
    const weekCard = '<section class="pf-card pf-week pf-area-week" aria-labelledby="pf-week-title">' +
      '<div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-week-title">Weekly training calendar</p><p class="pf-card__sub">' + esc(sc.weekLabel) + '</p></div><button type="button" class="pf-linkbtn" data-pf-nav="plans">Open plan ' + icon('chevronRight') + '</button></div>' +
      '<div class="pf-week-strip">' + dayTiles + '</div>' + weekLegend +
      '</section>';

    const coach = sc.coach;
    const coachAction = sc.empty ? 'data-pf-action="coach-action" data-kind="programs"' : (sc.missed ? 'data-pf-action="coach-action" data-kind="missed"' : 'data-pf-action="coach-action" data-kind="why"');
    const coachCard = '<section class="pf-card pf-coach pf-area-coach" aria-labelledby="pf-coach-title">' +
      '<div class="pf-card__head"><div class="pf-coach__title">' + icon('spark') + '<h2 id="pf-coach-title">Coaching</h2></div>' + PF.chip(coach.tag, 'pf-chip--accent', '') + '</div>' +
      '<h3>' + esc(coach.title) + '</h3>' +
      '<p>' + esc(coach.body.length > 190 ? coach.body.slice(0, 185).trim() + '…' : coach.body) + '</p>' +
      '<button type="button" class="pf-textbtn pf-textbtn--accent" ' + coachAction + '>' + esc(coach.action) + ' ' + icon('arrowRight') + '</button>' +
      '</section>';

    let perfCard = '';
    if (sc.performance) {
      const p = sc.performance;
      const sparkVolume = [15.8, 16.4, 17.2, 18.6];
      const sparkRunning = [16.2, 17.6, 18.0, 18.4];
      perfCard = '<section class="pf-card pf-perf pf-area-perf" aria-labelledby="pf-perf-title">' +
        '<div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-perf-title">Weekly performance</p><p class="pf-card__sub">' + (sc.returning ? 'Last 4 weeks before your break' : 'Latest 4 weeks') + '</p></div><button type="button" class="pf-linkbtn" data-pf-nav="progress">All analytics ' + icon('chevronRight') + '</button></div>' +
        '<div class="pf-perf-grid">' +
          '<button type="button" class="pf-perf-item" data-pf-action="progress-metric" data-metric="volume"><span>Strength volume</span><strong>' + esc(p.volume) + '</strong><small>' + esc(p.volumeDelta) + '</small>' + PF.sparkline(p.volume === '—' ? [0, 0, 0, 0] : sparkVolume, { className: 'pf-spark pf-c-strength', label: 'Weekly strength volume' }) + '</button>' +
          '<button type="button" class="pf-perf-item" data-pf-action="progress-metric" data-metric="strength"><span>Sessions</span><strong>' + esc(p.sessions) + '</strong><small>' + esc(p.sessionsNote) + '</small>' + PF.sparkline(p.sessions === '0 / 2' ? [0, 0, 0, 0] : [4, 4, 3, 4], { className: 'pf-spark pf-c-strength', label: 'Sessions completed' }) + '</button>' +
          '<button type="button" class="pf-perf-item" data-pf-action="progress-metric" data-metric="running"><span>Running</span><strong>' + esc(p.running) + '</strong><small>' + esc(p.runningDelta) + '</small>' + PF.sparkline(p.running === '—' ? [0, 0, 0, 0] : sparkRunning, { className: 'pf-spark pf-c-running', label: 'Weekly running distance' }) + '</button>' +
          '<button type="button" class="pf-perf-item" data-pf-action="progress-metric" data-metric="load"><span>Training load</span><strong>' + esc(p.load) + '</strong><small>' + esc(p.loadNote) + '</small>' + PF.sparkline(p.load === '—' ? [0, 0, 0, 0] : [62, 70, 74, 68], { className: 'pf-spark pf-c-conditioning', label: 'Training load trend' }) + '</button>' +
        '</div>' +
      '</section>';
    } else {
      perfCard = '<section class="pf-card pf-perf pf-area-perf" aria-labelledby="pf-perf-title">' +
        '<div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-perf-title">Weekly performance</p></div></div>' +
        PF.emptyState({ icon: 'chart', title: 'No training history yet', body: 'Complete your first workout and your weekly volume, sessions, running and load will appear here. Nothing is estimated yet.', action: '<button type="button" class="pf-btn pf-btn--tonal" data-pf-nav="train">Start a workout</button>' }) +
      '</section>';
    }

    const recentRows = (sc.recent || []).slice(0, 3).map((r) => {
      const dis = PF.disc(r.discipline);
      return '<li class="pf-recent-row"><span class="pf-disc-icon ' + dis.cls + '">' + icon(dis.icon) + '</span>' +
        '<div class="pf-recent-row__main"><strong>' + esc(r.title) + (r.pr ? ' <span class="pf-prbadge">' + icon('award') + (r.prLabel ? esc(r.prLabel) : 'PR') + '</span>' : '') + '</strong><small>' + esc(r.dateLabel) + ' · ' + r.stats.map((s) => esc(s.value)).join(' · ') + '</small></div>' +
        (r.status === 'Missed' ? PF.chip('Missed', 'pf-chip--warning', 'alert') : '<span class="pf-recent-row__chev">' + icon('chevronRight') + '</span>') + '</li>';
    }).join('');
    const recordRows = (sc.records || []).map((r) => '<li class="pf-record-row"><span class="pf-record-icon">' + icon('award') + '</span><div><strong>' + esc(r.exercise) + '</strong><small>' + esc(r.best) + (r.est ? ' · est. 1RM ' + esc(r.est) : '') + '</small></div><em>' + esc(r.date) + '</em></li>').join('');
    const recentCard = '<section class="pf-card pf-recent pf-area-recent" aria-labelledby="pf-recent-title">' +
      '<div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-recent-title">Recent activity & records</p></div><button type="button" class="pf-linkbtn" data-pf-nav="history">History ' + icon('chevronRight') + '</button></div>' +
      (recentRows ? '<ul class="pf-recent-list">' + recentRows + '</ul>' : '<p class="pf-card__empty">No activity logged yet. Your completed sessions will appear here.</p>') +
      '<div class="pf-subsection"><div class="pf-subsection__head"><span>Recent personal records</span><button type="button" class="pf-linkbtn" data-pf-nav="progress">Progress ' + icon('chevronRight') + '</button></div>' +
        (recordRows ? '<ul class="pf-record-list">' + recordRows + '</ul>' : '<p class="pf-card__empty">Records will appear as you train.</p>') +
      '</div>' +
    '</section>';

    return '<div class="pf-page pf-home">' +
      '<header class="pf-home-head">' +
        '<div class="pf-home-head__text"><p class="pf-eyebrow">' + esc(sc.dateLabel) + '</p><h1>' + scenarioGreeting(ui, sc) + '</h1><p class="pf-sub">' + weekContext(sc) + '</p></div>' +
        '<div class="pf-home-head__meta">' + stateChip(sc) +
          '<button type="button" class="pf-btn pf-btn--tonal pf-home-checkin" data-pf-nav="checkin">' + icon(checkinDone ? 'checkCircle' : 'edit') + (checkinDone ? 'Check-in done' : 'Daily check-in') + '</button>' +
        '</div>' +
      '</header>' +
      (sc.missed ? '<div class="pf-banner pf-banner--warning" role="status">' + icon('alert') + '<div><strong>One missed session this week.</strong><span>Saturday’s Long Run was not logged. Move it or skip it without stacking extra load.</span></div><button type="button" class="pf-textbtn" data-pf-action="coach-action" data-kind="missed">Reschedule</button></div>' : '') +
      (sc.returning ? '<div class="pf-banner pf-banner--info" role="status">' + icon('rotate') + '<div><strong>Returning after a 3-week break.</strong><span>Start at about 70% of previous load for two sessions before returning to full working weights.</span></div></div>' : '') +
      '<div class="pf-home-grid">' + readyCard + todayCard + weekCard + coachCard + perfCard + recentCard + '</div>' +
      '<footer class="pf-home-foot"><span>' + esc(PD.symptomNote) + '</span><button type="button" class="pf-textbtn" data-pf-nav="onboarding">Onboarding & restore preview</button></footer>' +
    '</div>';
  };

  // Home actions
  PF.ACTIONS['readiness-why'] = function (ui) {
    const r = ui.scenario.readiness;
    if (!r) return;
    PF.openSheet(ui, {
      eyebrow: 'Recovery & readiness', title: 'What is shaping today’s readiness?',
      body: '<p>' + esc(r.summary) + '</p><div class="pf-sheet-list">' + r.drivers.map((d) => '<div class="pf-sheet-row"><div><strong>' + esc(d.label) + '</strong><small>' + esc(d.note) + '</small></div><span>' + esc(d.value) + '</span></div>').join('') + '</div><p class="pf-footnote">' + esc(r.footnote) + ' ' + esc(r.synced) + '</p><p>Readiness is a training guide, not a medical assessment. If you feel unwell, prioritise how you feel over any score.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="recovery">View recovery dashboard</button>',
    });
  };
  PF.ACTIONS['start-today'] = function (ui, el) {
    const kind = el.dataset.kind || 'strength';
    if (kind === 'running' || kind === 'run') { ui.navigate('run-live'); return; }
    if (kind === 'recovery') { ui.navigate('checkin'); return; }
    ui.mem.active = null;
    ui.navigate('active');
  };
  PF.ACTIONS['preview-today'] = function (ui) {
    const today = ui.scenario.today;
    const rows = (today.exercises || []).map((ex) => '<li class="pf-sheet-ex"><div><strong>' + esc(ex.name) + '</strong><small>' + ex.setsTarget + ' × ' + ex.repsTarget + ' @ RIR ' + ex.rir + ' · last ' + esc(ex.previousLabel || '') + '</small></div><span>' + ex.suggested + ' kg</span></li>').join('');
    PF.openSheet(ui, {
      eyebrow: (today.time ? 'Today · ' + today.time : 'Today') + ' · ' + today.kicker, title: today.title,
      body: '<p>' + esc(today.intro) + '</p>' + (rows ? '<ul class="pf-sheet-exlist">' + rows + '</ul>' : '') + '<p class="pf-footnote">' + esc(today.duration || '') + (today.sets ? ' · ' + today.sets + ' working sets' : '') + '</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' + (today.restDay ? '' : '<button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-today" data-kind="' + esc(today.discipline) + '">' + icon('play') + 'Start workout</button>'),
    });
  };
  PF.ACTIONS['today-menu'] = function (ui) {
    const sc = ui.scenario;
    PF.openMenu(ui, {
      title: 'Workout actions',
      items: [
        { label: 'Preview workout', desc: 'See exercises and targets', icon: 'eye', onSelect: () => PF.ACTIONS['preview-today'](ui) },
        { label: 'Swap workout', desc: 'Choose another session for today', icon: 'swap', onSelect: () => PF.openSheet(ui, { eyebrow: 'Today · Swap', title: 'Choose a session', body: '<p>Swapping replaces today’s planned Upper Strength in this prototype.</p><div class="pf-option-list">' + ['Lower Strength', 'Push + Easy Run', 'Long Run', 'Recovery walk'].map((n, i) => '<button type="button" class="pf-option" data-pf-menu-item="' + i + '" data-swap-demo="' + esc(n) + '"><strong>' + esc(n) + '</strong><span>' + (i === 0 ? '60 min · strength' : i === 1 ? '70 min · hybrid' : i === 2 ? '75 min · running' : '20 min · recovery') + '</span></button>').join('') + '</div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button>', onMount: (layer) => { layer.querySelectorAll('[data-swap-demo]').forEach((b) => b.addEventListener('click', () => { PF.closeOverlays(ui); PF.toast(ui, b.dataset.swapDemo + ' selected for today (prototype)'); })); } }) },
        { label: 'Reschedule session', desc: 'Move today’s session to another day', icon: 'calendar', onSelect: () => PF.openScheduleSheet(ui) },
        { label: 'Skip today', desc: 'Mark today as skipped', icon: 'skip', danger: true, onSelect: () => PF.openDialog(ui, { title: 'Skip today’s workout?', message: 'Today’s session will be marked as skipped. Your planned work stays in the program so you can move it later.', confirmLabel: 'Skip workout', cancelLabel: 'Keep it', tone: 'danger', icon: 'skip', onConfirm: () => { const d = ui.scenario.week.find((x) => x.isToday); if (d) d.status = 'missed'; ui.draw(); PF.toast(ui, 'Today marked as skipped'); } }) },
        { label: 'Start empty workout', desc: 'Log exercises without a routine', icon: 'plusCircle', onSelect: () => { const s = sc.today; PF.openSheet(ui, { eyebrow: 'Quick start', title: 'Empty strength workout', body: '<p>Start with a blank session and add exercises as you go. In this prototype the active logger opens with the current Upper Strength example.</p>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-empty-active">' + icon('play') + 'Open logger</button>' }); } },
      ],
    });
  };
  PF.ACTIONS['start-empty-active'] = function (ui) { PF.closeOverlays(ui); ui.navigate('active'); };
  PF.ACTIONS['home-day'] = function (ui, el) {
    const iso = el.dataset.day;
    const day = ui.scenario.week.find((d) => d.iso === iso);
    if (!day) return;
    PF.openSheet(ui, {
      eyebrow: day.dow + ' ' + day.num + ' · ' + day.meta, title: day.title,
      body: '<p>' + (day.type === 'run' || day.type === 'hybrid' ? 'Endurance session with an easy, conversational effort target.' : day.type === 'recovery' || day.type === 'rest' ? 'Recovery day: optional low-intensity movement and mobility.' : 'Strength session with prescribed working sets and RIR targets.') + '</p><p class="pf-footnote">Status: ' + esc(day.status || 'upcoming') + '</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="plans">Open plan</button>',
    });
  };
  PF.ACTIONS['coach-action'] = function (ui, el) {
    const kind = el.dataset.kind;
    if (kind === 'programs') { ui.navigate('plans'); return; }
    if (kind === 'missed') { PF.openScheduleSheet(ui, { missed: true }); return; }
    const c = ui.scenario.coach;
    PF.openSheet(ui, {
      eyebrow: 'Coaching · ' + c.tag, title: c.title,
      body: '<p>' + esc(c.body) + '</p><div class="pf-insight-box"><strong>How this is calculated</strong><p>' + (ui.scenario.returning ? 'Returning athletes start from previous working loads with a 30% reduction for two sessions. Inputs: last logged load, time since last session and prescribed RIR.' : ui.scenario.deload ? 'Deload weeks are part of the program block. Inputs: planned phase, recent training volume and readiness trend.' : 'Weight changes follow double progression: reach the top of the rep range at the prescribed RIR, then increase load by the smallest available increment.') + '</p></div><p class="pf-footnote">' + esc(c.metric) + ' · Recommendation from your local training data.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--primary" data-pf-close>Got it</button>',
      onMount: (layer) => { layer.querySelector('[data-pf-close].pf-btn')?.focus(); },
    });
  };
  PF.ACTIONS['progress-metric'] = function (ui, el) {
    const metric = el.dataset.metric;
    if (metric) { ui.mem.progress.metric = metric === 'load' ? 'load' : metric; ui.mem.progress.period = '4W'; }
    ui.navigate('progress');
  };
  PF.openScheduleSheet = function (ui, opts) {
    const o = opts || {};
    const current = ui.mem.moveSat || 'keep';
    const options = [
      { id: 'keep', label: 'Keep Saturday 5 Dec', detail: '12 km long run · 75 min' },
      { id: 'friday', label: 'Move to Friday 4 Dec', detail: 'Friday recovery becomes a 20 min shakeout' },
      { id: 'sunday', label: 'Move to Sunday 6 Dec', detail: 'Sunday rest becomes an easy walk' },
    ];
    PF.openSheet(ui, {
      eyebrow: o.missed ? 'Missed session · Reschedule' : 'Week 5 · Schedule',
      title: o.missed ? 'Reschedule Saturday’s Long Run' : 'Reschedule a session',
      body: '<p>' + (o.missed ? 'Saturday’s 12 km long run was missed. Move it to a free slot or skip it for this week.' : 'Move Saturday’s long run if the week needs it. This updates the prototype calendar only.') + '</p>' +
        '<div class="pf-option-list">' + options.map((opt) => '<button type="button" class="pf-option" data-pf-action="choose-schedule" data-schedule="' + opt.id + '" aria-pressed="' + (current === opt.id) + '"><span class="pf-option__indicator">' + (current === opt.id ? icon('checkCircle') : '') + '</span><div><strong>' + esc(opt.label) + '</strong><span>' + esc(opt.detail) + '</span></div></button>').join('') + '</div>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button>',
    });
  };
  PF.ACTIONS['choose-schedule'] = function (ui, el) {
    const id = el.dataset.schedule;
    ui.mem.moveSat = id === 'keep' ? null : id;
    ui.mem.selectedDay = id === 'friday' ? '2026-12-04' : id === 'sunday' ? '2026-12-06' : '2026-12-05';
    PF.closeOverlays(ui);
    if (ui.screen === 'plans') ui.draw('[data-pf-action="select-day"].is-selected'); else ui.draw();
    PF.toast(ui, id === 'keep' ? 'Long run stays on Saturday 5 Dec' : id === 'friday' ? 'Long run moved to Friday 4 Dec' : 'Long run moved to Sunday 6 Dec');
  };

  // ═════════════════════════════════════════════════════════════════════════
  // TRAIN
  // ═════════════════════════════════════════════════════════════════════════
  const ROUTINES = [
    { id: 'upper', title: 'Upper Strength', badge: 'Today', discipline: 'strength', meta: '55 min · 10 sets · Bench, Row, OHP', last: 'Last: 23 Nov · 5,880 kg', favourite: true },
    { id: 'lower', title: 'Lower Strength', badge: 'Tue', discipline: 'strength', meta: '60 min · 10 sets · Squat, RDL, Lunge', last: 'Last: 24 Nov · 6,910 kg', favourite: true },
    { id: 'push-run', title: 'Push + Easy Run', badge: 'Thu', discipline: 'conditioning', meta: '70 min · 9 sets + 6 km easy', last: 'Last: 26 Nov · 3,950 kg + 6 km', favourite: false },
    { id: 'long-run', title: 'Long Run', badge: 'Sat', discipline: 'running', meta: '75 min · 12 km · conversational', last: 'Last: 28 Nov · 12.4 km', favourite: true },
    { id: 'lunch', title: 'Lunch Break Express', badge: 'Custom', discipline: 'strength', meta: '25 min · 6 sets · Bench, Row', last: 'Last: 19 Nov · 2,980 kg', favourite: false },
  ];
  const ROUTINE_PREVIEW = {
    upper: [
      { name: 'Barbell Bench Press', target: '4 × 5 @ 82.5 kg', last: '80 kg × 5', detail: 'Chest · Triceps', rir: 2 },
      { name: 'Barbell Row', target: '3 × 8 @ 72.5 kg', last: '70 kg × 8', detail: 'Back · Biceps', rir: 2 },
      { name: 'Overhead Press', target: '3 × 5 @ 47.5 kg', last: '45 kg × 5', detail: 'Shoulders · Triceps', rir: 2 },
    ],
    lower: [
      { name: 'Back Squat', target: '4 × 5 @ 105 kg', last: '102.5 kg × 5', detail: 'Quadriceps · Glutes', rir: 2 },
      { name: 'Romanian Deadlift', target: '3 × 8 @ 85 kg', last: '82.5 kg × 8', detail: 'Hamstrings · Glutes', rir: 2 },
      { name: 'Walking Lunge', target: '3 × 10 @ 24 kg', last: '22.5 kg × 10', detail: 'Quadriceps · Glutes', rir: 2 },
    ],
    'push-run': [
      { name: 'Incline Dumbbell Press', target: '3 × 10 @ 30 kg', last: '30 kg × 10', detail: 'Chest · Shoulders', rir: 2 },
      { name: 'Lateral Raise', target: '3 × 12 @ 12 kg', last: '12 kg × 12', detail: 'Shoulders', rir: 2 },
      { name: 'Cable Triceps Pushdown', target: '3 × 12 @ 25 kg', last: '25 kg × 12', detail: 'Triceps', rir: 2 },
      { name: 'Easy Run', target: '6 km conversational', last: '6.0 km · 33:12', detail: 'Endurance', rir: '—' },
    ],
    'long-run': [
      { name: 'Warm-up walk', target: '8 min easy', last: 'Completed', detail: 'Endurance', rir: '—' },
      { name: 'Long Run', target: '12 km conversational', last: '12.4 km · 5:11 /km', detail: 'Aerobic base', rir: '—' },
      { name: 'Easy walk home', target: '6 min', last: 'Completed', detail: 'Recovery', rir: '—' },
    ],
    lunch: [
      { name: 'Barbell Bench Press', target: '3 × 5 @ 82.5 kg', last: '80 kg × 5', detail: 'Chest · Triceps', rir: 2 },
      { name: 'Barbell Row', target: '3 × 8 @ 72.5 kg', last: '70 kg × 8', detail: 'Back · Biceps', rir: 2 },
    ],
  };
  PF.ROUTINES = ROUTINES;

  PF.SCREENS.train = function train(ui) {
    const sc = ui.scenario;
    const today = sc.today;
    const selected = ROUTINES.find((r) => r.id === ui.mem.selectedRoutine) || ROUTINES[0];
    const preview = ROUTINE_PREVIEW[selected.id] || ROUTINE_PREVIEW.upper;
    const routineRows = ROUTINES.map((r) => {
      const fav = r.id === 'upper' || r.id === 'lower' || r.id === 'long-run' ? true : (r.id === 'push-run' ? false : r.id === 'lunch' ? false : !!r.favourite);
      void fav;
      const isFav = r.id === 'upper' || r.id === 'lower' || r.id === 'long-run' ? true : r.id === 'lunch' ? false : false;
      // Favourites are toggleable in session memory for prototype:
      const favourite = ui.mem.favouriteRoutines ? !!ui.mem.favouriteRoutines[r.id] : isFav;
      return { r, favourite };
    });
    if (!ui.mem.favouriteRoutines) {
      ui.mem.favouriteRoutines = { upper: true, lower: true, 'push-run': false, 'long-run': true, lunch: false };
    }
    const showFav = ui.mem.routineFilter === 'favourites';
    const visibleRoutines = routineRows.filter((x) => !showFav || ui.mem.favouriteRoutines[x.r.id]);
    const routineHtml = visibleRoutines.map(({ r }) => {
      const dis = PF.disc(r.discipline);
      const isSelected = r.id === selected.id;
      const fav = !!ui.mem.favouriteRoutines[r.id];
      return '<div class="pf-routine' + (isSelected ? ' is-selected' : '') + '">' +
        '<button type="button" class="pf-routine__main" data-pf-action="select-routine" data-routine="' + r.id + '" aria-pressed="' + isSelected + '">' +
          '<span class="pf-disc-icon ' + dis.cls + '">' + icon(dis.icon) + '</span>' +
          '<span class="pf-routine__info"><strong>' + esc(r.title) + ' <em class="pf-chip pf-chip--sm ' + dis.cls + '">' + esc(r.badge) + '</em></strong><small>' + esc(r.meta) + '</small><small class="pf-routine__last">' + esc(r.last) + '</small></span>' +
        '</button>' +
        '<button type="button" class="pf-iconbtn pf-star' + (fav ? ' is-on' : '') + '" data-pf-action="toggle-routine-fav" data-routine="' + r.id + '" aria-pressed="' + fav + '" aria-label="' + (fav ? 'Remove ' : 'Add ') + esc(r.title) + (fav ? ' from favourites' : ' to favourites') + '">' + icon('star') + '</button>' +
      '</div>';
    }).join('');
    const previewRows = preview.map((ex, i) => '<li><span class="pf-preview__num">' + String(i + 1).padStart(2, '0') + '</span><div class="pf-preview__info"><strong>' + esc(ex.name) + '</strong><small>' + esc(ex.detail) + '</small></div><div class="pf-preview__target"><span>Target</span><strong>' + esc(ex.target) + '</strong><small>Last ' + esc(ex.last) + '</small></div></li>').join('');
    const recentList = PD.history.slice(0, 3).map((h) => {
      const dis = PF.disc(h.discipline);
      return '<button type="button" class="pf-minirow" data-pf-action="open-activity" data-activity="' + h.id + '"><span class="pf-disc-icon ' + dis.cls + '">' + icon(dis.icon) + '</span><span><strong>' + esc(h.title) + '</strong><small>' + esc(h.dateLabel) + ' · ' + h.stats.map((s) => esc(s.value)).join(' · ') + '</small></span>' + icon('chevronRight') + '</button>';
    }).join('');
    const favEx = PD.exercises.filter((ex) => (ui.mem.favourites && ui.mem.favourites[ex.id]) || ex.id === 'barbell-bench-press').slice(0, 4);
    const favExRows = favEx.map((ex) => '<button type="button" class="pf-minirow" data-pf-action="open-exercise" data-exercise="' + ex.id + '"><span class="pf-exercise-avatar">' + icon('dumbbell') + '</span><span><strong>' + esc(ex.name) + '</strong><small>' + esc(ex.muscle) + ' · ' + esc(ex.equipment) + '</small></span>' + icon('chevronRight') + '</button>').join('');

    const todayCard = today.restDay ? '<section class="pf-card pf-train-today pf-train-today--rest">' +
        '<div class="pf-train-today__text"><span class="pf-disc-icon pf-c-recovery">' + icon(today.empty ? 'layers' : 'moon') + '</span><div><p class="pf-eyebrow">' + (today.empty ? 'No active plan' : 'Today · Rest day') + '</p><h2>' + esc(today.title) + '</h2><p>' + esc(today.intro) + '</p></div></div>' +
        '<div class="pf-train-today__actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="plans">' + icon('calendar') + (today.empty ? 'Browse programs' : 'View plan') + '</button></div>' +
      '</section>' : '<section class="pf-card pf-train-today">' +
        '<div class="pf-train-today__text"><span class="pf-disc-icon pf-c-strength">' + icon('dumbbell') + '</span><div><p class="pf-eyebrow">Next scheduled · Today ' + esc(today.time) + ' · ' + esc(today.kicker) + '</p><h2>' + esc(today.title) + '</h2><p>' + esc(today.intro) + '</p><p class="pf-train-today__meta">' + esc(today.duration) + ' · ' + today.sets + ' working sets · ' + esc(today.volume || '') + ' planned</p></div></div>' +
        '<div class="pf-train-today__actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-today" data-kind="strength">' + icon('play') + esc(today.cta || 'Start today’s session') + '</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="preview-today">' + icon('eye') + 'Preview</button></div>' +
      '</section>';

    const quick = [
      { id: 'strength', label: 'Strength workout', desc: 'Start empty, add sets as you go', discipline: 'strength', icon: 'dumbbell' },
      { id: 'run', label: 'Outdoor GPS run', desc: 'Tracked route, pace and splits', discipline: 'running', icon: 'run' },
      { id: 'conditioning', label: 'Conditioning', desc: 'Timers, intervals and circuits', discipline: 'conditioning', icon: 'timer' },
      { id: 'mobility', label: 'Mobility', desc: 'Guided stretch and mobility flow', discipline: 'mobility', icon: 'body' },
    ].map((q) => '<button type="button" class="pf-quickbtn ' + PF.disc(q.discipline).cls + '" data-pf-action="quick-start" data-kind="' + q.id + '"><span class="pf-disc-icon ' + PF.disc(q.discipline).cls + '">' + icon(q.icon) + '</span><span class="pf-quickbtn__text"><strong>' + esc(q.label) + '</strong><small>' + esc(q.desc) + '</small></span>' + icon('chevronRight') + '</button>').join('');

    return '<div class="pf-page pf-train">' +
      PF.pageHead(ui, { title: 'Train', sub: 'Start a session or open a saved routine.', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="library">' + icon('book') + 'Exercise library</button><button type="button" class="pf-btn pf-btn--ghost pf-hide-mobile" data-pf-nav="history">' + icon('clock') + 'History</button>' }) +
      todayCard +
      '<section class="pf-section" aria-labelledby="pf-quick-title"><div class="pf-section-head"><h2 id="pf-quick-title">Quick start</h2><span>No routine needed</span></div><div class="pf-quick-grid">' + quick + '</div></section>' +
      '<div class="pf-train-grid">' +
        '<section class="pf-card pf-routines" aria-labelledby="pf-routines-title">' +
          '<div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-routines-title">Saved routines</p><p class="pf-card__sub">' + ROUTINES.length + ' routines · choose one to preview</p></div><div class="pf-minitabs" role="group" aria-label="Routine filter"><button type="button" data-pf-action="routine-filter" data-filter="all" aria-pressed="' + (!showFav) + '">All</button><button type="button" data-pf-action="routine-filter" data-filter="favourites" aria-pressed="' + showFav + '">' + icon('star') + 'Favourites</button></div></div>' +
          '<div class="pf-routine-list">' + (routineHtml || PF.emptyState({ title: 'No favourite routines yet', body: 'Tap the star on a routine to keep it close.', icon: 'star' })) + '</div>' +
        '</section>' +
        '<section class="pf-card pf-preview" aria-labelledby="pf-preview-title">' +
          '<div class="pf-card__head"><div><p class="pf-eyebrow">Routine preview</p><h2 id="pf-preview-title">' + esc(selected.title) + '</h2><p class="pf-card__sub">' + esc(selected.meta) + '</p></div><span class="pf-chip ' + PF.disc(selected.discipline).cls + '">' + esc(PF.disc(selected.discipline).label) + '</span></div>' +
          '<p class="pf-preview__last">' + icon('clock') + esc(selected.last) + '</p>' +
          '<ul class="pf-preview-list">' + previewRows + '</ul>' +
          '<div class="pf-preview__actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-routine" data-routine="' + selected.id + '">' + icon('play') + 'Start routine</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="routine-details" data-routine="' + selected.id + '">Details</button></div>' +
        '</section>' +
      '</div>' +
      '<div class="pf-train-lower">' +
        '<section class="pf-card pf-recent-workouts" aria-labelledby="pf-recentw-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-recentw-title">Recent workouts</p></div><button type="button" class="pf-linkbtn" data-pf-nav="history">View history ' + icon('chevronRight') + '</button></div><div class="pf-minirow-list">' + recentList + '</div></section>' +
        '<section class="pf-card pf-fav-exercises" aria-labelledby="pf-favex-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-favex-title">Favourite exercises</p></div><button type="button" class="pf-linkbtn" data-pf-nav="library">Library ' + icon('chevronRight') + '</button></div><div class="pf-minirow-list">' + (favExRows || '<p class="pf-card__empty">No favourite exercises yet.</p>') + '</div></section>' +
      '</div>' +
    '</div>';
  };

  PF.ACTIONS['select-routine'] = function (ui, el) { ui.mem.selectedRoutine = el.dataset.routine; ui.draw('[data-pf-action="select-routine"][data-routine="' + el.dataset.routine + '"]'); };
  PF.ACTIONS['routine-filter'] = function (ui, el) { ui.mem.routineFilter = el.dataset.filter; ui.draw('[data-pf-action="routine-filter"][data-filter="' + el.dataset.filter + '"]'); };
  PF.ACTIONS['toggle-routine-fav'] = function (ui, el) {
    const id = el.dataset.routine;
    ui.mem.favouriteRoutines[id] = !ui.mem.favouriteRoutines[id];
    PF.toast(ui, (ui.mem.favouriteRoutines[id] ? 'Added ' : 'Removed ') + 'routine ' + (ui.mem.favouriteRoutines[id] ? 'to' : 'from') + ' favourites');
    ui.draw('[data-pf-action="toggle-routine-fav"][data-routine="' + id + '"]');
  };
  PF.ACTIONS['start-routine'] = function (ui, el) {
    const id = el.dataset.routine;
    if (id === 'long-run') { ui.navigate('run-live'); return; }
    if (id === 'upper') { ui.mem.active = null; ui.navigate('active'); return; }
    PF.ACTIONS['routine-details'](ui, el);
  };
  PF.ACTIONS['routine-details'] = function (ui, el) {
    const r = ROUTINES.find((x) => x.id === el.dataset.routine) || ROUTINES[0];
    const rows = (ROUTINE_PREVIEW[r.id] || []).map((ex) => '<li class="pf-sheet-ex"><div><strong>' + esc(ex.name) + '</strong><small>' + esc(ex.detail) + ' · ' + esc(ex.target) + '</small></div><span>RIR ' + esc(String(ex.rir)) + '</span></li>').join('');
    PF.openSheet(ui, {
      eyebrow: 'Routine · ' + r.badge, title: r.title,
      body: '<p>' + esc(r.meta) + '</p><p class="pf-footnote">' + esc(r.last) + '</p><ul class="pf-sheet-exlist">' + rows + '</ul><p>This consolidated prototype demonstrates the live logger with today’s Upper Strength session. Other routines keep their existing application behaviour.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' + (r.id === 'upper' ? '<button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-routine" data-routine="upper">' + icon('play') + 'Start routine</button>' : ''),
    });
  };
  PF.ACTIONS['quick-start'] = function (ui, el) {
    const kind = el.dataset.kind;
    if (kind === 'strength') {
      PF.openSheet(ui, { eyebrow: 'Quick start · Strength', title: 'Empty strength workout', body: '<p>Start with a blank session and add exercises as you go. Your previous values are offered when you add a movement.</p><div class="pf-sheet-note">' + icon('infoCircle') + '<span>Prototype: opens the active logger with the current session example.</span></div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="quick-strength-open">' + icon('play') + 'Start empty workout</button>' });
      return;
    }
    if (kind === 'run') {
      PF.openSheet(ui, { eyebrow: 'Outdoor GPS run', title: 'Start a run', body: '<div class="pf-option-list pf-option-list--plain"><div class="pf-option"><div><strong>GPS accuracy</strong><span>High accuracy · uses location while the run is active</span></div></div><div class="pf-option"><div><strong>Target</strong><span>Open distance</span></div></div><div class="pf-option"><div><strong>Audio cues</strong><span>Every kilometre and at 5 minutes</span></div></div></div><p class="pf-footnote">Map shown in the live run view is drawn locally as a synthetic route.</p>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-run">' + icon('run') + 'Start GPS run</button>' });
      return;
    }
    if (kind === 'conditioning') {
      PF.openSheet(ui, { eyebrow: 'Quick start · Conditioning', title: 'Conditioning session', body: '<div class="pf-option-list"><button type="button" class="pf-option is-selected"><div><strong>EMOM 12</strong><span>20 s easy work at the top of each minute</span></div></button><button type="button" class="pf-option"><div><strong>Intervals 30 / 30</strong><span>12 rounds of 30 s work and 30 s recovery</span></div></button></div><p class="pf-footnote">Conditioning is logged as its own discipline and never mixed into strength volume.</p>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-conditioning">' + icon('timer') + 'Start timer</button>' });
      return;
    }
    PF.openSheet(ui, { eyebrow: 'Quick start · Mobility', title: 'Mobility reset', body: '<p>10 minutes · Hips, thoracic spine and ankles. Follow at your own pace; stop if anything feels sharp.</p><ul class="pf-bullet-list"><li>World’s Greatest Stretch · 5 each side</li><li>Half-kneeling hip flexor stretch · 45 s each side</li><li>Cat-cow · 10 slow reps</li></ul>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-mobility">' + icon('body') + 'Start mobility flow</button>' });
  };
  PF.ACTIONS['quick-strength-open'] = function (ui) { PF.closeOverlays(ui); ui.mem.active = null; ui.navigate('active'); };
  PF.ACTIONS['start-run'] = function (ui) { PF.closeOverlays(ui); ui.mem.run = { running: true, elapsed: PF.liveRun.elapsed, distance: PF.liveRun.distanceKm, splits: PF.liveRun.splits.slice(), alerts: true, autoPause: false }; ui.navigate('run-live'); };
  PF.ACTIONS['start-conditioning'] = function (ui) { PF.closeOverlays(ui); PF.toast(ui, 'Conditioning timer ready — prototype preview'); };
  PF.ACTIONS['start-mobility'] = function (ui) { PF.closeOverlays(ui); PF.toast(ui, 'Mobility flow ready — prototype preview'); };
  PF.ACTIONS['open-exercise'] = function (ui, el) { if (el.dataset.exercise) { ui.mem.selectedExercise = el.dataset.exercise; ui.mem.librarySelected = el.dataset.exercise; } ui.navigate('exercise-detail'); };
  PF.ACTIONS['open-activity'] = function (ui, el) { const id = el.dataset.activity || 'upper-strength'; ui.mem.selectedActivity = id; const item = PD.history.find((h) => h.id === id); if (item && (item.discipline === 'running' || item.id.includes('run'))) ui.navigate('running-detail'); else if (item && item.discipline === 'strength') ui.navigate('strength-detail'); else ui.navigate('history'); };

  // ═════════════════════════════════════════════════════════════════════════
  // ACTIVE WORKOUT
  // ═════════════════════════════════════════════════════════════════════════
  function cloneDef(ex, extra) {
    const base = {
      id: ex.id || ex.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: ex.name, short: ex.short || ex.name.replace(/^Barbell |^Dumbbell /, ''),
      muscle: ex.muscle || 'Strength', group: ex.group || '', effortMode: ex.effortMode || 'rir',
      bodyweight: !!ex.bodyweight, unilateral: !!ex.unilateral, supersetRole: ex.supersetRole || '', group: ex.group || '',
      setsTarget: ex.setsTarget || 3, repsTarget: ex.repsTarget || 5, rir: ex.rir == null ? 2 : ex.rir,
      rest: ex.restSeconds || 120, suggested: ex.suggested == null ? 0 : ex.suggested,
      previous: ex.previous == null ? ex.suggested : ex.previous, previousLabel: ex.previousLabel || '',
      setup: ex.setup || 'Set up with a stable base and a braced trunk.', cues: ex.cues || ['Move with control.', 'Stop the set if technique changes.'],
      safety: ex.safety || 'Use a spotter or safeties for heavy working sets.', coach: ex.coach || 'Keep the target effort honest and stop when form changes.',
      loadIncrement: ex.loadIncrement || 2.5, warmup: ex.warmup || null,
    };
    return Object.assign(base, extra || {});
  }
  function buildActiveDefs(ui, scenario) {
    const sc = ui.scenario;
    const todayEx = (sc.today.exercises && sc.today.exercises.length ? sc.today.exercises : D.exercises);
    const baseDefs = todayEx.map((ex) => cloneDef(ex, {}));
    if (scenario === 'normal' || scenario === 'paused' || scenario === 'completed' || scenario === 'edited' || scenario === 'focus') {
      baseDefs.forEach((d, i) => { d.effortMode = 'rir'; if (i === 0) d.warmup = [{ label: 'Warm-up', weight: Math.round(d.suggested * 0.5), reps: 8, done: true }]; });
      return baseDefs;
    }
    if (scenario === 'long') {
      const extra = [
        cloneDef({ name: 'Incline Dumbbell Press', short: 'Incline Press', setsTarget: 4, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 30, previous: 30, previousLabel: '30 kg × 10 × 3', muscle: 'Chest · Shoulders' }, {}),
        cloneDef({ name: 'Lateral Raise', short: 'Lateral Raise', setsTarget: 3, repsTarget: 12, rir: 2, restSeconds: 60, suggested: 12, previous: 12, previousLabel: '12 kg × 12 × 3', muscle: 'Shoulders' }, {}),
        cloneDef({ name: 'Cable Triceps Pushdown', short: 'Triceps Pushdown', setsTarget: 3, repsTarget: 12, rir: 2, restSeconds: 60, suggested: 25, previous: 25, previousLabel: '25 kg × 12 × 3', muscle: 'Triceps' }, {}),
        cloneDef({ name: 'Pull-up', short: 'Pull-up', setsTarget: 3, repsTarget: 8, rir: 2, restSeconds: 120, suggested: 0, previous: 0, previousLabel: '8 reps · bodyweight', muscle: 'Back · Biceps', bodyweight: true }, {}),
        cloneDef({ name: 'Walking Lunge', short: 'Walking Lunge', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 22.5, previous: 22.5, previousLabel: '22.5 kg × 10 × 3', muscle: 'Quadriceps · Glutes', unilateral: true }, {}),
      ];
      const defs = baseDefs.map((d, i) => Object.assign({}, d, { setsTarget: i === 0 ? 5 : i === 1 ? 4 : 4, warmup: i === 0 ? [{ label: 'Warm-up', weight: 40, reps: 8, done: true }] : null }));
      return defs.concat(extra);
    }
    if (scenario === 'superset') {
      return [
        cloneDef({ name: 'Barbell Row', short: 'Barbell Row', setsTarget: 3, repsTarget: 8, rir: 2, restSeconds: 75, suggested: 72.5, previous: 70, previousLabel: '70 kg × 8 × 3', muscle: 'Back · Biceps', group: 'Superset A', supersetRole: 'A1' }, {}),
        cloneDef({ name: 'Overhead Press', short: 'Overhead Press', setsTarget: 3, repsTarget: 5, rir: 2, restSeconds: 75, suggested: 47.5, previous: 45, previousLabel: '45 kg × 5 × 3', muscle: 'Shoulders · Triceps', group: 'Superset A', supersetRole: 'A2' }, {}),
        cloneDef({ name: 'Incline Dumbbell Press', short: 'Incline Press', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 30, previous: 30, previousLabel: '30 kg × 10 × 3', muscle: 'Chest · Shoulders' }, {}),
        cloneDef({ name: 'Lateral Raise', short: 'Lateral Raise', setsTarget: 3, repsTarget: 12, rir: 2, restSeconds: 60, suggested: 12, previous: 12, previousLabel: '12 kg × 12 × 3', muscle: 'Shoulders' }, {}),
      ];
    }
    if (scenario === 'unilateral') {
      return [
        cloneDef({ name: 'Single-Arm Dumbbell Row', short: '1-Arm Row', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 32, previous: 30, previousLabel: '30 kg × 10 each side', muscle: 'Back · Biceps', unilateral: true, setup: 'Support one hand on the bench and keep the spine neutral.', cues: ['Pull the dumbbell toward the hip.', 'Keep the torso square to the floor.'], coach: 'Complete both sides before resting. Keep the same load on each side.' }, {}),
        cloneDef({ name: 'Walking Lunge', short: 'Walking Lunge', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 22.5, previous: 22.5, previousLabel: '22.5 kg × 10 each side', muscle: 'Quadriceps · Glutes', unilateral: true }, {}),
        cloneDef({ name: 'Single-Leg Romanian Deadlift', short: 'Single-Leg RDL', setsTarget: 3, repsTarget: 8, rir: 2, restSeconds: 75, suggested: 16, previous: 16, previousLabel: '16 kg × 8 each side', muscle: 'Hamstrings · Glutes', unilateral: true }, {}),
      ];
    }
    if (scenario === 'bodyweight') {
      return [
        cloneDef({ name: 'Pull-up', short: 'Pull-up', setsTarget: 4, repsTarget: 6, rir: 2, restSeconds: 120, suggested: 0, previous: 0, previousLabel: '6 reps · bodyweight', muscle: 'Back · Biceps', bodyweight: true, warmup: [{ label: 'Warm-up', weight: 0, reps: '2 × 5 scap pulls', done: true }], setup: 'Hang from the bar with shoulders active.', cues: ['Start from a full hang without relaxing the shoulders.', 'Keep ribs down and drive elbows to the floor.', 'Clear the bar with the chin; lower with control.'], coach: 'Bodyweight reps: add load only when all four sets reach 6 clean reps at RIR 2.' }, {}),
        cloneDef({ name: 'Push-up', short: 'Push-up', setsTarget: 3, repsTarget: 12, rir: 2, restSeconds: 75, suggested: 0, previous: 0, previousLabel: '12 reps · bodyweight', muscle: 'Chest · Triceps', bodyweight: true, coach: 'Keep a straight line from shoulders to ankles; elevate hands if needed.' }, {}),
        cloneDef({ name: 'Walking Lunge', short: 'Walking Lunge', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 0, previous: 0, previousLabel: '10 reps per side · bodyweight', muscle: 'Quadriceps · Glutes', bodyweight: true, unilateral: true }, {}),
      ];
    }
    if (scenario === 'rpe') {
      return baseDefs.map((d, i) => Object.assign({}, d, { effortMode: i === 0 ? 'rpe' : i === 1 ? 'optional' : 'rir', rir: i === 0 ? 8 : d.rir, warmup: i === 0 ? [{ label: 'Warm-up', weight: 40, reps: 8, done: true }] : null }));
    }
    return baseDefs;
  }
  function effortDefault(def) { return def.effortMode === 'rpe' ? 8 : def.effortMode === 'optional' ? null : def.rir; }
  function effortOptions(mode) {
    if (mode === 'rpe') return [10, 9, 8, 7, 6].map((v) => ({ value: v, label: String(v), aria: 'RPE ' + v }));
    if (mode === 'optional') return [null, 4, 3, 2, 1, 0].map((v) => ({ value: v, label: v === null ? '—' : String(v), aria: v === null ? 'No effort recorded' : 'RIR ' + v }));
    return [4, 3, 2, 1, 0].map((v) => ({ value: v, label: String(v), aria: 'RIR ' + v }));
  }
  function effortTitle(mode, value) {
    if (mode === 'rpe') return 'RPE ' + value + ' · approx. ' + Math.max(0, 10 - Number(value)) + ' reps in reserve';
    if (mode === 'optional') return value === null || value === 'null' ? 'Optional effort not recorded' : 'RIR ' + value + (Number(value) === 0 ? ' · to failure' : ' · ' + value + ' rep' + (Number(value) === 1 ? '' : 's') + ' in reserve');
    return 'RIR ' + value + (Number(value) === 0 ? ' · to failure' : ' · ' + value + ' rep' + (Number(value) === 1 ? '' : 's') + ' in reserve');
  }
  function effortShort(mode, value) {
    if (mode === 'rpe') return 'RPE ' + value;
    if (mode === 'optional') return value === null || value === 'null' ? '—' : 'RIR ' + value;
    return 'RIR ' + value;
  }
  function activeDefaultState(ui, scenario) {
    const defs = buildActiveDefs(ui, scenario);
    const exercises = defs.map((def) => ({
      id: def.id, def, completed: 0, skipped: [], logged: [], edited: [],
      weight: def.suggested, reps: def.repsTarget, effort: effortDefault(def),
      leftWeight: def.suggested, rightWeight: def.suggested, leftReps: def.repsTarget, rightReps: def.repsTarget,
      note: '',
    }));
    const first = exercises[0];
    const totalSets = exercises.reduce((s, ex) => s + ex.def.setsTarget, 0);
    const state = {
      key: scenario + '|' + ui.athleteState, scenario, exercises, activeIndex: 0,
      elapsed: 768, rest: 102, restTotal: first.def.rest, resting: true, paused: false,
      focusMode: scenario === 'focus', finished: false, pr: false, notes: '', restAlerts: true,
      sessionTotalSets: totalSets, restDurationDefault: first.def.rest,
    };
    if (scenario === 'completed') {
      exercises.forEach((ex) => {
        for (let i = 0; i < ex.def.setsTarget; i += 1) {
          ex.logged[i] = { w: ex.def.suggested, r: ex.def.repsTarget, effort: effortDefault(ex.def), sides: ex.def.unilateral ? { lw: ex.def.suggested, rw: ex.def.suggested, lr: ex.def.repsTarget, rr: ex.def.repsTarget } : null };
        }
        ex.completed = ex.def.setsTarget;
      });
      state.elapsed = 3312; state.rest = 0; state.resting = false; state.finished = true; state.pr = true;
    } else if (scenario === 'edited') {
      first.logged[0] = { w: first.def.suggested, r: first.def.repsTarget, effort: effortDefault(first.def), sides: first.def.unilateral ? { lw: first.def.suggested, rw: first.def.suggested, lr: first.def.repsTarget, rr: first.def.repsTarget } : null, edited: true };
      first.completed = 1; first.edited = [0];
      if (first.def.setsTarget > 1) first.skipped = [1];
      state.rest = 114; state.resting = true;
    } else if (scenario === 'paused') {
      state.paused = true; state.resting = false; state.rest = 0;
      first.completed = 0;
    } else {
      // one completed working set at open, rest running — same realistic mid-session state as Phase A
      first.logged[0] = { w: first.def.suggested, r: first.def.repsTarget, effort: effortDefault(first.def), sides: first.def.unilateral ? { lw: first.def.suggested, rw: first.def.suggested, lr: first.def.repsTarget, rr: first.def.repsTarget } : null };
      first.completed = 1;
      if (scenario === 'superset') { state.activeIndex = 0; }
      state.rest = 102; state.resting = true;
      if (first.def.warmup) { /* warm-up already done in definition */ }
    }
    const cur = exercises[state.activeIndex];
    state.restTotal = cur.def.rest;
    if (scenario !== 'paused' && scenario !== 'completed') state.rest = scenario === 'edited' ? 114 : 102;
    return state;
  }
  PF.initActiveState = function (ui) {
    const scenario = ui.sessionScenario === 'normal' ? 'normal' : ui.sessionScenario;
    const key = scenario + '|' + ui.athleteState;
    if (ui.mem.active && ui.mem.active.key === key) return;
    ui.mem.active = activeDefaultState(ui, scenario);
  };
  PF.initFinishState = function (ui) {
    if (!ui.mem.active) ui.mem.active = activeDefaultState(ui, 'normal');
  };
  function activeLoggedCount(ex) { return ex.logged.filter(Boolean).length; }
  function activeSyncCount(ex) { ex.completed = activeLoggedCount(ex); return ex.completed; }
  function activeNextSetIndex(ex, from) {
    for (let i = from; i < ex.def.setsTarget; i += 1) {
      if (!ex.logged[i] && !ex.skipped.includes(i)) return i;
    }
    return ex.def.setsTarget;
  }
  function activeCurrentSetIndex(ex) {
    const idx = activeNextSetIndex(ex, 0);
    return idx >= ex.def.setsTarget ? ex.def.setsTarget : idx;
  }
  function activeExerciseComplete(ex) { return activeNextSetIndex(ex, 0) >= ex.def.setsTarget; }
  function activeAllDone(act) { return act.exercises.every((ex) => activeExerciseComplete(ex)); }
  function activeTotalCompleted(act) { return act.exercises.reduce((s, ex) => s + activeLoggedCount(ex), 0); }
  function activeVolume(act) {
    return act.exercises.reduce((sum, ex) => sum + ex.logged.reduce((s, set) => {
      if (!set) return s;
      if (set.sides) return s + (set.sides.lw * set.sides.lr + set.sides.rw * set.sides.rr);
      return s + (set.w || 0) * (set.r || 0);
    }, 0), 0);
  }
  function activeNextIncomplete(act, from) {
    const cur = act.exercises[from];
    if (cur.def.group && cur.def.group.startsWith('Superset')) {
      for (let step = 1; step <= act.exercises.length; step += 1) {
        const idx = (from + step) % act.exercises.length;
        const ex = act.exercises[idx];
        if (ex.def.group === cur.def.group && !activeExerciseComplete(ex)) return idx;
      }
    }
    for (let step = 1; step <= act.exercises.length; step += 1) {
      const idx = (from + step) % act.exercises.length;
      if (!activeExerciseComplete(act.exercises[idx])) return idx;
    }
    return from;
  }
  function activeLogButtonLabel(act, ex) {
    const setIdx = activeCurrentSetIndex(ex);
    if (ex.def.unilateral) return 'Log set ' + (setIdx + 1) + ' · both sides';
    if (ex.def.bodyweight) return 'Log set ' + (setIdx + 1) + ' · bodyweight' + (Number(ex.weight) > 0 ? ' + ' + ex.weight + ' kg' : '');
    return 'Log set ' + (setIdx + 1) + ' · ' + ex.weight + ' kg × ' + ex.reps;
  }
  function activeUpdateLogDetail(ui, el) {
    const act = ui.mem.active;
    if (!act) return;
    const ex = act.exercises[act.activeIndex];
    const btn = ui.app.querySelector('[data-pf-action="active-log"] .pf-logbtn__detail');
    if (btn) {
      btn.textContent = ex.def.unilateral ? (ex.leftWeight + ' × ' + ex.leftReps + ' / ' + ex.rightWeight + ' × ' + ex.rightReps) : (ex.def.bodyweight ? (Number(ex.weight) ? '+' + ex.weight + ' kg × ' : 'BW × ') + ex.reps : ex.weight + ' kg × ' + ex.reps);
    }
  }
  function updateActiveRestDom(ui) {
    const act = ui.mem.active;
    const time = ui.app.querySelector('.pf-rest-time');
    if (time && act) time.textContent = PF.fmtTime(act.rest);
    const fill = ui.app.querySelector('.pf-rest-fill');
    if (fill && act) fill.style.width = Math.max(0, Math.min(100, (act.rest / act.restTotal) * 100)) + '%';
    const label = ui.app.querySelector('.pf-rest-status');
    if (label && act) label.textContent = act.paused ? 'Paused' : act.rest > 0 ? 'Resting' : 'Ready';
    const ring = ui.app.querySelector('.pf-rest-ring .pf-ring__value');
    if (ring && act) {
      const rr = Number(ring.getAttribute('r')), c = 2 * Math.PI * rr;
      ring.setAttribute('stroke-dasharray', (Math.max(0, Math.min(1, act.rest / act.restTotal)) * c).toFixed(1) + ' ' + c.toFixed(1));
    }
  }

  PF.activeFloating = function (ui) {
    const act = ui.mem.active;
    if (!act) return '';
    const pct = act.restTotal ? (act.rest / act.restTotal) * 100 : 0;
    return '<div class="pf-restbar" role="group" aria-label="Rest timer">' +
      '<div class="pf-restbar__inner">' +
        '<div class="pf-restbar__time">' +
          '<span class="pf-rest-ring">' + PF.ring(pct, { size: 38, stroke: 4, className: 'pf-ring', label: 'Rest timer progress' }) + icon('timer') + '</span>' +
          '<span class="pf-restbar__clock"><small class="pf-rest-status">' + (act.paused ? 'Paused' : act.rest > 0 ? 'Resting' : 'Ready') + '</small><strong class="pf-rest-time">' + PF.fmtTime(act.rest) + '</strong></span>' +
        '</div>' +
        '<div class="pf-restbar__track" role="progressbar" aria-label="Rest time remaining" aria-valuemin="0" aria-valuemax="' + act.restTotal + '" aria-valuenow="' + Math.max(0, act.rest) + '"><span class="pf-rest-fill" style="width:' + Math.max(0, Math.min(100, pct)) + '%"></span></div>' +
        '<div class="pf-restbar__actions">' +
          '<button type="button" class="pf-restbtn" data-pf-action="rest-minus" aria-label="Subtract 15 seconds">−15s</button>' +
          '<button type="button" class="pf-restbtn" data-pf-action="rest-plus" aria-label="Add 30 seconds">+30s</button>' +
          '<button type="button" class="pf-iconbtn pf-iconbtn--border pf-bell' + (act.restAlerts ? ' is-on' : '') + '" data-pf-action="rest-alerts" aria-pressed="' + act.restAlerts + '" aria-label="Rest timer alerts">' + icon('bell') + '</button>' +
          '<button type="button" class="pf-restbtn pf-restbtn--skip" data-pf-action="rest-skip">Skip</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  };

  PF.SCREENS.active = function active(ui) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const def = ex.def;
    const currentSetIdx = activeCurrentSetIndex(ex);
    const allDone = activeAllDone(act);
    const totalDone = activeTotalCompleted(act);
    const totalSets = act.sessionTotalSets;
    const pct = Math.round((totalDone / totalSets) * 100);
    const isFocus = act.focusMode;
    const exerciseNav = act.exercises.map((item, idx) => {
      const done = activeExerciseComplete(item);
      const label = (item.def.group ? item.def.supersetRole + ' · ' : '') + item.def.short;
      return '<button type="button" class="pf-extab' + (idx === act.activeIndex ? ' is-active' : '') + (done ? ' is-done' : '') + '" data-pf-action="active-ex" data-index="' + idx + '" aria-pressed="' + (idx === act.activeIndex) + '">' +
        '<span class="pf-extab__num">' + String(idx + 1).padStart(2, '0') + '</span>' +
        '<span class="pf-extab__name">' + esc(label) + '</span>' +
        '<span class="pf-extab__sets">' + activeLoggedCount(item) + '/' + item.def.setsTarget + '</span>' +
      '</button>';
    }).join('');
    const effortMode = def.effortMode || 'rir';
    const effortBtns = effortOptions(effortMode).map((o) => {
      const selected = o.value === ex.effort || (o.value === null && (ex.effort === null || ex.effort === 'null'));
      return '<button type="button" class="pf-effort__opt" data-pf-action="active-effort" data-value="' + (o.value === null ? 'null' : o.value) + '" aria-pressed="' + selected + '" aria-label="' + esc(o.aria) + '">' + esc(o.label) + '</button>';
    }).join('');
    const effortLabel = effortTitle(effortMode, ex.effort);

    let fields;
    if (def.unilateral) {
      fields = '<div class="pf-unilateral-grid">' +
        [['Left', 'leftWeight', 'leftReps'], ['Right', 'rightWeight', 'rightReps']].map(([side, wKey, rKey]) =>
          '<fieldset class="pf-sidegroup"><legend>' + side + '</legend>' +
            '<div class="pf-setfields">' +
              '<label class="pf-bigfield"><span class="pf-bigfield__label">Weight</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="decimal" step="0.5" min="0" value="' + ex[wKey] + '" data-pf-input="active-input" data-field="' + wKey + '" aria-label="' + side + ' weight in kilograms"><small>kg</small></span></label>' +
              '<label class="pf-bigfield"><span class="pf-bigfield__label">Reps</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="numeric" step="1" min="0" value="' + ex[rKey] + '" data-pf-input="active-input" data-field="' + rKey + '" aria-label="' + side + ' repetitions"><small>reps</small></span></label>' +
            '</div>' +
          '</fieldset>').join('') +
      '</div>';
    } else {
      fields = '<div class="pf-setfields">' +
        '<label class="pf-bigfield"><span class="pf-bigfield__label">' + (def.bodyweight ? 'Added load' : 'Weight') + '</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="decimal" step="0.5" min="0" value="' + ex.weight + '" data-pf-input="active-input" data-field="weight" aria-label="' + (def.bodyweight ? 'Added load in kilograms' : 'Weight in kilograms') + '"><small>kg</small></span></label>' +
        '<span class="pf-setfields__divider" aria-hidden="true"></span>' +
        '<label class="pf-bigfield"><span class="pf-bigfield__label">Reps</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="numeric" step="1" min="0" value="' + ex.reps + '" data-pf-input="active-input" data-field="reps" aria-label="Repetitions"><small>reps</small></span></label>' +
      '</div>';
    }

    const exComplete = activeExerciseComplete(ex);
    const nextIncompleteIdx = !allDone ? activeNextIncomplete(act, act.activeIndex) : act.activeIndex;
    const form = allDone ? '<div class="pf-active-complete"><span class="pf-complete-icon">' + icon('checkCircle') + '</span><div><h3>All working sets logged</h3><p>Every planned set for this session is saved in the session draft. Review your workout or keep editing before finishing.</p></div><button type="button" class="pf-btn pf-btn--primary" data-pf-action="finish-workout">' + icon('check') + 'Finish & review</button></div>' :
      exComplete ? '<div class="pf-active-complete"><span class="pf-complete-icon">' + icon('checkCircle') + '</span><div><h3>Exercise complete</h3><p>' + esc(def.short) + ' has no remaining sets. Continue with the next exercise or edit a logged set in the history below.</p></div><button type="button" class="pf-btn pf-btn--primary" data-pf-action="active-ex" data-index="' + nextIncompleteIdx + '">' + icon('chevronRight') + 'Next exercise</button></div>' :
      '<form class="pf-setform" data-pf-submit="active-log" novalidate>' +
        fields +
        '<div class="pf-effort">' +
          '<div class="pf-effort__head"><span class="pf-effort__label">' + (effortMode === 'rpe' ? 'RPE' : effortMode === 'optional' ? 'Effort (optional)' : 'RIR') + '</span><small>' + esc(effortLabel) + '</small></div>' +
          '<div class="pf-effort__opts pf-effort__opts--' + (effortMode === 'optional' ? 'six' : 'five') + '" role="group" aria-label="' + (effortMode === 'rpe' ? 'RPE' : 'RIR') + '">' + effortBtns + '</div>' +
        '</div>' +
        '<button type="submit" class="pf-logbtn" data-pf-action="active-log">' +
          '<span class="pf-logbtn__main">' + icon('check') + 'Log set ' + (currentSetIdx + 1) + '</span>' +
          '<span class="pf-logbtn__detail">' + esc(def.unilateral ? ex.leftWeight + ' × ' + ex.leftReps + ' / ' + ex.rightWeight + ' × ' + ex.rightReps : def.bodyweight ? (Number(ex.weight) ? '+' + ex.weight + ' kg × ' : 'BW × ') + ex.reps : ex.weight + ' kg × ' + ex.reps + ' · ' + effortShort(effortMode, ex.effort)) + '</span>' +
        '</button>' +
      '</form>';

    let ledgerRows = '';
    if (def.warmup) {
      def.warmup.forEach((w) => {
        ledgerRows += '<tr class="pf-setrow pf-setrow--warmup"><th scope="row">W</th><td>' + (w.weight ? w.weight + ' kg' : 'BW') + '</td><td>' + (typeof w.reps === 'number' ? w.reps : esc(w.reps)) + '</td><td>—</td><td><span class="pf-setstatus pf-setstatus--done">' + (w.done ? icon('check') + 'Warm-up' : 'Warm-up') + '</span></td></tr>';
      });
    }
    const nextSetIdx = activeNextSetIndex(ex, currentSetIdx + 1);
    for (let i = 0; i < def.setsTarget; i += 1) {
      const doneSet = ex.logged[i];
      const isDone = !!doneSet;
      const isSkipped = !isDone && ex.skipped.includes(i);
      const isCurrent = i === currentSetIdx && !isDone && !isSkipped && !allDone;
      const isNext = !isDone && !isSkipped && i === nextSetIdx && !allDone;
      if (isDone) {
        const set = doneSet || { w: def.suggested, r: def.repsTarget, effort: effortDefault(def) };
        const edited = set.edited || ex.edited.includes(i);
        const weight = def.unilateral && set.sides ? set.sides.lw + ' / ' + set.sides.rw : def.bodyweight && !set.w ? 'BW' : set.w;
        const reps = def.unilateral && set.sides ? set.sides.lr + ' / ' + set.sides.rr : set.r;
        ledgerRows += '<tr class="pf-setrow pf-setrow--done"><th scope="row">' + (i + 1) + '</th><td>' + esc(weight) + (def.bodyweight && !set.w ? '' : ' kg') + '</td><td>' + esc(reps) + '</td><td>' + esc(effortShort(def.effortMode, set.effort)) + '</td><td><button type="button" class="pf-setstatus pf-setstatus--done" data-pf-action="edit-set" data-index="' + i + '" aria-label="Edit set ' + (i + 1) + '">' + icon('check') + (edited ? 'Edited' : 'Done') + icon('edit') + '</button></td></tr>';
      } else if (isSkipped) {
        ledgerRows += '<tr class="pf-setrow pf-setrow--skipped"><th scope="row">' + (i + 1) + '</th><td>' + (def.bodyweight ? 'BW' : ex.weight + ' kg') + '</td><td>—</td><td>—</td><td><span class="pf-setstatus pf-setstatus--skipped">' + icon('skip') + 'Skipped</span></td></tr>';
      } else {
        const status = isCurrent ? 'Current' : isNext ? 'Next' : 'Planned';
        const statusCls = isCurrent ? 'current' : isNext ? 'next' : 'planned';
        const weightText = def.unilateral ? ex.leftWeight + ' / ' + ex.rightWeight : def.bodyweight ? (Number(ex.weight) ? '+' + ex.weight : 'BW') : ex.weight;
        const weightUnit = def.bodyweight && !Number(ex.weight) ? '' : ' kg';
        const repsText = def.unilateral ? ex.leftReps + ' / ' + ex.rightReps : ex.reps;
        const effortText = effortShort(def.effortMode, ex.effort);
        ledgerRows += '<tr class="pf-setrow pf-setrow--' + statusCls + '"><th scope="row">' + (i + 1) + '</th><td>' + esc(weightText) + weightUnit + '</td><td>' + esc(repsText) + '</td><td>' + esc(effortText) + '</td><td><span class="pf-setstatus pf-setstatus--' + statusCls + '">' + status + '</span></td></tr>';
      }
    }

    const sideStats = '<aside class="pf-active-side" aria-label="Session summary">' +
      '<section class="pf-card pf-session-summary"><div class="pf-card__head"><div><p class="pf-eyebrow">Session</p><h2>' + esc(ui.scenario.today.title === 'No workout planned yet' ? 'Workout' : ui.scenario.today.title) + '</h2></div><span class="pf-chip pf-chip--sm">' + esc(ui.scenario.today.kicker) + '</span></div>' +
        '<dl class="pf-summary-stats"><div><dt>Elapsed</dt><dd>' + PF.fmtTime(act.elapsed, true) + '</dd></div><div><dt>Working sets</dt><dd>' + totalDone + ' / ' + totalSets + '</dd></div><div><dt>Volume</dt><dd>' + Math.round(activeVolume(act)).toLocaleString('en-US') + ' kg</dd></div><div><dt>Current</dt><dd>' + esc(def.short) + '</dd></div></dl>' +
        '<div class="pf-progressline" role="progressbar" aria-label="Session progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>' +
      '</section>' +
      '<section class="pf-card pf-active-queue"><p class="pf-eyebrow">Exercise queue</p><ol>' + act.exercises.map((item, idx) => '<li' + (idx === act.activeIndex ? ' class="is-current"' : '') + (activeExerciseComplete(item) ? ' class="is-done"' : '') + '><span>' + String(idx + 1).padStart(2, '0') + '</span><div><strong>' + esc((item.def.supersetRole ? item.def.supersetRole + ' · ' : '') + item.def.short) + '</strong><small>' + item.def.setsTarget + ' × ' + item.def.repsTarget + (item.def.bodyweight ? ' · bodyweight' : ' @ ' + item.def.suggested + ' kg') + '</small></div><em>' + activeLoggedCount(item) + '/' + item.def.setsTarget + '</em></li>').join('') + '</ol></section>' +
      '<section class="pf-card pf-active-note"><p class="pf-eyebrow">Session note</p><p>' + (act.notes ? esc(act.notes) : 'No note added yet. Add how the session feels from the exercise menu.') + '</p></section>' +
    '</aside>';

    const content = '<div class="pf-active-page' + (isFocus ? ' is-focus-mode' : '') + (act.paused ? ' is-paused' : '') + '">' +
      '<header class="pf-activebar">' +
        '<div class="pf-activebar__row">' +
          '<button type="button" class="pf-iconbtn" data-pf-action="active-back" aria-label="Leave workout">' + icon('chevronLeft') + '</button>' +
          '<div class="pf-activebar__title"><strong>' + esc(ui.scenario.today.title === 'No workout planned yet' ? 'Strength workout' : ui.scenario.today.title) + '</strong><span>' + esc(ui.scenario.today.kicker) + '</span></div>' +
          '<div class="pf-activebar__actions">' +
            '<button type="button" class="pf-iconbtn" data-pf-action="active-pause" aria-label="' + (act.paused ? 'Resume workout' : 'Pause workout') + '" aria-pressed="' + act.paused + '">' + icon(act.paused ? 'play' : 'pause') + '</button>' +
            '<button type="button" class="pf-btn pf-btn--finish" data-pf-action="finish-workout">' + icon('check') + 'Finish</button>' +
          '</div>' +
        '</div>' +
        '<div class="pf-activebar__status">' +
          '<span class="pf-activebar__elapsed">' + icon('clock') + '<span class="pf-active-elapsed">' + PF.fmtTime(act.elapsed, true) + '</span></span>' +
          '<div class="pf-active-progress" role="progressbar" aria-label="Session progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>' +
          '<span class="pf-activebar__sets">' + totalDone + ' / ' + totalSets + ' sets</span>' +
        '</div>' +
      '</header>' +
      (act.paused ? '<div class="pf-paused-banner" role="status">' + icon('pause') + '<div><strong>Session paused</strong><span>Elapsed time and rest are frozen. Your logged sets are safe.</span></div><button type="button" class="pf-btn pf-btn--primary pf-btn--sm" data-pf-action="active-pause">' + icon('play') + 'Resume</button></div>' : '') +
      '<div class="pf-active-layout">' +
        '<div class="pf-exrail" role="group" aria-label="Exercises — ' + act.exercises.length + ' total">' + exerciseNav + '</div>' +
        '<main class="pf-logger" id="main-content">' +
          '<section class="pf-card pf-exercise-card" aria-labelledby="pf-ex-title">' +
            '<div class="pf-exhead">' +
              '<div><p class="pf-eyebrow">Exercise ' + (act.activeIndex + 1) + ' of ' + act.exercises.length + ' · ' + esc(def.muscle) + (def.group ? ' · ' + esc(def.group) : '') + '</p><h1 id="pf-ex-title">' + (def.supersetRole ? '<span class="pf-superset-tag">' + esc(def.supersetRole) + '</span> ' : '') + esc(def.name) + '</h1></div>' +
              '<div class="pf-exhead__actions"><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="exercise-info" aria-label="Exercise information">' + icon('infoCircle') + '</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="active-menu" aria-label="Exercise options">' + icon('settings') + '</button></div>' +
            '</div>' +
            '<div class="pf-target-row">' +
              '<div class="pf-target-item"><span>Previous</span><strong>' + esc(def.previousLabel || (def.previous + ' kg × ' + def.repsTarget)) + '</strong><small>' + (def.supersetRole ? 'Superset partner rests between sides' : 'Last completed session') + '</small></div>' +
              '<div class="pf-target-item pf-target-item--suggest"><span>Suggested</span><strong>' + (def.bodyweight ? (Number(def.suggested) ? '+' + def.suggested + ' kg × ' : 'Bodyweight × ') : def.suggested + ' kg × ') + def.repsTarget + '</strong><small>' + (effortMode === 'rpe' ? 'RPE ' + effortDefault(def) : effortMode === 'optional' ? 'Effort optional' : 'RIR ' + def.rir) + (def.group ? ' · rest ' + PF.fmtTime(def.rest) : '') + '</small></div>' +
            '</div>' +
            form +
          '</section>' +
          '<section class="pf-card pf-ledger" aria-labelledby="pf-ledger-title">' +
            '<div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-ledger-title">Set history</p><p class="pf-card__sub">' + esc(def.name) + ' · ' + ex.completed + ' of ' + def.setsTarget + ' working sets</p></div><span class="pf-chip pf-chip--sm">' + (def.unilateral ? 'Per side' : def.bodyweight ? 'Bodyweight' : 'Loaded') + '</span></div>' +
            '<div class="pf-table-wrap"><table class="pf-table pf-set-table"><caption class="pf-sr-only">' + esc(def.name) + ' sets for today</caption><thead><tr><th scope="col">Set</th><th scope="col">Weight</th><th scope="col">Reps</th><th scope="col">Effort</th><th scope="col">Status</th></tr></thead><tbody>' + ledgerRows + '</tbody></table></div>' +
          '</section>' +
          '<details class="pf-notes"><summary><span>' + icon('spark') + 'Coach note &amp; form cues</span><small>' + esc(def.muscle) + '</small>' + icon('chevronDown') + '</summary><div class="pf-notes__body"><blockquote>' + esc(def.coach) + '</blockquote><div class="pf-notes__cols"><div><p class="pf-eyebrow">Setup</p><p>' + esc(def.setup) + '</p></div><div><p class="pf-eyebrow">Execution cues</p><ul>' + def.cues.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul></div></div><p class="pf-notes__safety">' + icon('shield') + esc(def.safety) + '</p></div></details>' +
        '</main>' +
        sideStats +
      '</div>' +
    '</div>';

    return {
      content,
      floating: PF.activeFloating(ui),
      shell: { appClass: 'pf-active-shell' + (act.focusMode ? ' is-focus-mode' : '') },
    };
  };

  PF.ACTIONS['active-ex'] = function (ui, el) {
    ui.mem.active.activeIndex = Number(el.dataset.index);
    ui.draw('[data-pf-action="active-ex"].is-active');
    scrollActiveTabIntoView(ui);
  };
  PF.ACTIONS['active-input'] = function (ui, el) {
    const act = ui.mem.active;
    if (!act) return;
    const ex = act.exercises[act.activeIndex];
    const field = el.dataset.field;
    ex[field] = el.value;
    activeUpdateLogDetail(ui, el);
  };
  PF.ACTIONS['active-effort'] = function (ui, el) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const raw = el.dataset.value;
    ex.effort = raw === 'null' ? null : Number(raw);
    ui.draw('[data-pf-action="active-effort"][data-value="' + raw + '"]');
  };
  PF.ACTIONS['active-log'] = function (ui) {
    const act = ui.mem.active;
    if (!act) return;
    const ex = act.exercises[act.activeIndex];
    if (activeExerciseComplete(ex)) return;
    const idx = activeCurrentSetIndex(ex);
    if (idx >= ex.def.setsTarget) return;
    const effortVal = ex.effort === null || ex.effort === 'null' ? null : Number(ex.effort);
    if (ex.def.unilateral) {
      const lw = Math.max(0, Number(ex.leftWeight) || 0), rw = Math.max(0, Number(ex.rightWeight) || 0);
      const lr = Math.max(0, Math.round(Number(ex.leftReps) || ex.def.repsTarget)), rr = Math.max(0, Math.round(Number(ex.rightReps) || ex.def.repsTarget));
      ex.logged[idx] = { w: 0, r: 0, effort: effortVal, sides: { lw, rw, lr, rr } };
      ex.leftWeight = lw; ex.rightWeight = rw; ex.leftReps = lr; ex.rightReps = rr;
    } else if (ex.def.bodyweight) {
      ex.weight = Math.max(0, Number(ex.weight) || 0);
      ex.reps = Math.max(0, Math.round(Number(ex.reps) || ex.def.repsTarget));
      ex.logged[idx] = { w: ex.weight, r: ex.reps, effort: effortVal };
    } else {
      ex.weight = Math.max(0, Number(ex.weight) || ex.def.suggested);
      ex.reps = Math.max(0, Math.round(Number(ex.reps) || ex.def.repsTarget));
      ex.logged[idx] = { w: ex.weight, r: ex.reps, effort: effortVal };
    }
    activeSyncCount(ex);
    ex.skipped = ex.skipped.filter((s) => s !== idx);
    act.rest = ex.def.rest; act.restTotal = ex.def.rest; act.resting = !activeAllDone(act);
    const nowExerciseComplete = activeExerciseComplete(ex);
    let message = 'Set ' + (idx + 1) + ' logged · rest ' + PF.fmtTime(ex.def.rest);
    if (activeAllDone(act)) {
      ui.draw('[data-pf-action="finish-workout"]');
      PF.toast(ui, 'All working sets logged — review and finish');
      return;
    }
    if (nowExerciseComplete) {
      const next = activeNextIncomplete(act, act.activeIndex);
      if (next !== act.activeIndex) {
        act.activeIndex = next;
        message = ex.def.short + ' complete — next: ' + act.exercises[next].def.short;
      }
    } else if (ex.def.group && ex.def.group.startsWith('Superset')) {
      const nextGroup = act.exercises.findIndex((item, i) => i !== act.activeIndex && item.def.group === ex.def.group && !activeExerciseComplete(item));
      if (nextGroup !== -1) {
        act.activeIndex = nextGroup;
        message = 'Set ' + (idx + 1) + ' logged · next: ' + act.exercises[nextGroup].def.short + ' (superset)';
      }
    }
    ui.draw('[data-pf-action="active-log"]');
    scrollActiveTabIntoView(ui);
    PF.toast(ui, message, 'success');
  };
  function scrollActiveTabIntoView(ui) {
    const scroll = ui.app.querySelector('.pf-exrail');
    const active = ui.app.querySelector('.pf-extab.is-active');
    if (scroll && active && scroll.scrollWidth > scroll.clientWidth) {
      const target = active.offsetLeft - scroll.clientWidth / 2 + active.clientWidth / 2;
      scroll.scrollLeft = Math.max(0, target);
    }
  }
  PF.ACTIONS['active-pause'] = function (ui) {
    const act = ui.mem.active;
    act.paused = !act.paused;
    updateActiveRestDom(ui);
    ui.draw('[data-pf-action="active-pause"]');
    PF.toast(ui, act.paused ? 'Workout paused' : 'Workout resumed');
  };
  PF.ACTIONS['active-back'] = function (ui) {
    PF.openDialog(ui, {
      title: 'Leave workout?', message: 'Your logged sets are saved as a session draft on this device. You can resume from Home or Train.', confirmLabel: 'Leave session', cancelLabel: 'Keep training', icon: 'chevronLeft',
      onConfirm: () => ui.navigate('home'),
    });
  };
  PF.ACTIONS['finish-workout'] = function (ui) {
    const act = ui.mem.active;
    if (activeAllDone(act)) { ui.navigate('finish'); return; }
    PF.openDialog(ui, {
      title: 'Finish workout early?', message: 'You have logged ' + activeTotalCompleted(act) + ' of ' + act.sessionTotalSets + ' working sets. You can finish now and review, or keep training.', confirmLabel: 'Finish & review', cancelLabel: 'Keep going', icon: 'check',
      onConfirm: () => ui.navigate('finish'),
    });
  };
  PF.ACTIONS['rest-plus'] = function (ui) { const act = ui.mem.active; act.rest += 30; act.restTotal += 30; if (act.rest > 0) act.resting = true; updateActiveRestDom(ui); PF.toast(ui, 'Added 30 seconds of rest'); };
  PF.ACTIONS['rest-minus'] = function (ui) { const act = ui.mem.active; act.rest = Math.max(0, act.rest - 15); if (act.rest === 0) act.resting = false; updateActiveRestDom(ui); PF.toast(ui, 'Removed 15 seconds of rest'); };
  PF.ACTIONS['rest-skip'] = function (ui) { const act = ui.mem.active; act.rest = 0; act.resting = false; updateActiveRestDom(ui); ui.draw('[data-pf-action="active-log"]'); PF.toast(ui, 'Rest skipped'); };
  PF.ACTIONS['rest-alerts'] = function (ui) { const act = ui.mem.active; act.restAlerts = !act.restAlerts; ui.draw('.pf-restbar'); PF.toast(ui, act.restAlerts ? 'Rest alerts on' : 'Rest alerts muted'); };
  PF.ACTIONS['exercise-info'] = function (ui) {
    const ex = ui.mem.active.exercises[ui.mem.active.activeIndex];
    const lib = PD.exercises.find((e) => e.name === ex.def.name);
    PF.openSheet(ui, {
      eyebrow: 'Exercise info · ' + ex.def.muscle, title: ex.def.name,
      body: '<p>' + esc(ex.def.coach) + '</p><div class="pf-info-grid"><div><span>Last time</span><strong>' + esc(ex.def.previousLabel || '—') + '</strong></div><div><span>Suggested</span><strong>' + (ex.def.bodyweight ? 'Bodyweight' : ex.def.suggested + ' kg') + ' × ' + ex.def.repsTarget + '</strong></div><div><span>Rest</span><strong>' + PF.fmtTime(ex.def.rest) + '</strong></div><div><span>Equipment</span><strong>' + esc(lib ? lib.equipment : 'Standard gym') + '</strong></div></div><p class="pf-eyebrow">Setup</p><p>' + esc(ex.def.setup) + '</p><p class="pf-eyebrow">Cues</p><ul class="pf-bullet-list">' + ex.def.cues.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul><p class="pf-footnote">' + icon('shield') + ' ' + esc(ex.def.safety) + '</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' + (lib ? '<button type="button" class="pf-btn pf-btn--primary" data-pf-action="active-open-exercise" data-exercise="' + lib.id + '">Open exercise library page</button>' : ''),
    });
  };
  PF.ACTIONS['active-open-exercise'] = function (ui, el) { PF.closeOverlays(ui); ui.mem.selectedExercise = el.dataset.exercise; ui.mem.librarySelected = el.dataset.exercise; ui.navigate('exercise-detail'); };
  PF.ACTIONS['active-menu'] = function (ui) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    PF.openMenu(ui, {
      title: ex.def.name + ' options',
      items: [
        { label: act.focusMode ? 'Turn off Focus mode' : 'Focus mode', desc: act.focusMode ? 'Show exercise rail and session summary' : 'Hide navigation and session panels', icon: 'target', trailing: act.focusMode ? 'On' : 'Off', onSelect: () => { act.focusMode = !act.focusMode; ui.draw('[data-pf-action="active-menu"]'); PF.toast(ui, act.focusMode ? 'Focus mode on' : 'Focus mode off'); } },
        { label: 'Rest timer duration', desc: 'Default ' + PF.fmtTime(ex.def.rest) + ' for this exercise', icon: 'timer', onSelect: () => PF.openSheet(ui, { eyebrow: 'Exercise settings', title: 'Rest timer', body: '<p>Adjust the default rest for this exercise. You can always add or subtract time during the session.</p><div class="pf-option-list">' + [60, 90, 120, 150, 180].map((sec) => '<button type="button" class="pf-option" data-pf-action="set-rest-duration" data-seconds="' + sec + '"><div><strong>' + PF.fmtTime(sec) + '</strong><span>' + (sec === 180 ? 'Long strength rest' : sec === 60 ? 'Accessory rest' : 'Standard rest') + '</span></div></button>').join('') + '</div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' }) },
        { label: 'Swap exercise', desc: 'Choose a similar movement', icon: 'swap', onSelect: () => PF.openSheet(ui, { eyebrow: 'Swap exercise', title: 'Choose a replacement', body: '<p>Alternatives are ranked by movement pattern and equipment. This prototype previews the choice.</p><div class="pf-option-list">' + (ROUTINE_PREVIEW[ui.mem.selectedRoutine] || ROUTINE_PREVIEW.upper).slice(0, 3).map((r) => '<button type="button" class="pf-option" data-swap-ex="' + esc(r.name) + '"><div><strong>' + esc(r.name) + '</strong><span>' + esc(r.target) + '</span></div></button>').join('') + '</div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button>', onMount: (layer) => { layer.querySelectorAll('[data-swap-ex]').forEach((b) => b.addEventListener('click', () => { PF.closeOverlays(ui); PF.toast(ui, b.dataset.swapEx + ' would replace ' + ex.def.name + ' (prototype)'); })); } }) },
        { label: 'Add session note', desc: act.notes ? 'Edit note' : 'How does the session feel?', icon: 'edit', onSelect: () => PF.openSheet(ui, { eyebrow: 'Session note', title: 'How is it going?', body: '<label class="pf-field"><span>Note</span><textarea rows="3" data-pf-note-input placeholder="Bar speed, energy, anything to remember…">' + esc(act.notes) + '</textarea></label>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="save-session-note">Save note</button>' }) },
        { label: 'Finish later', desc: 'Save and return to Home', icon: 'save', onSelect: () => { PF.toast(ui, 'Session saved as draft'); ui.navigate('home'); } },
      ],
    });
  };
  PF.ACTIONS['set-rest-duration'] = function (ui, el) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const sec = Number(el.dataset.seconds);
    ex.def.rest = sec; act.restTotal = sec; act.rest = sec;
    PF.closeOverlays(ui); ui.draw(); PF.toast(ui, 'Rest timer set to ' + PF.fmtTime(sec));
  };
  PF.ACTIONS['save-session-note'] = function (ui) {
    const layer = ui.overlays[ui.overlays.length - 1];
    const ta = layer ? layer.querySelector('[data-pf-note-input]') : null;
    ui.mem.active.notes = ta ? ta.value.trim() : '';
    PF.closeOverlays(ui); ui.draw('.pf-active-note'); PF.toast(ui, 'Session note saved');
  };
  PF.ACTIONS['edit-set'] = function (ui, el) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const idx = Number(el.dataset.index);
    const set = ex.logged[idx];
    if (!set) return;
    const isUni = ex.def.unilateral && set.sides;
    const body = '<p>Update the recorded values or skip this set. Changes stay local to this prototype.</p>' +
      '<form class="pf-edit-setform" data-pf-submit="save-edited-set" data-index="' + idx + '">' +
        (isUni ? '<div class="pf-edit-grid"><label class="pf-field"><span>Left weight (kg)</span><input type="number" step="0.5" data-edit-field="lw" value="' + set.sides.lw + '"></label><label class="pf-field"><span>Left reps</span><input type="number" data-edit-field="lr" value="' + set.sides.lr + '"></label><label class="pf-field"><span>Right weight (kg)</span><input type="number" step="0.5" data-edit-field="rw" value="' + set.sides.rw + '"></label><label class="pf-field"><span>Right reps</span><input type="number" data-edit-field="rr" value="' + set.sides.rr + '"></label></div>'
          : '<div class="pf-edit-grid"><label class="pf-field"><span>Weight (kg)</span><input type="number" step="0.5" data-edit-field="w" value="' + set.w + '"></label><label class="pf-field"><span>Reps</span><input type="number" data-edit-field="r" value="' + set.r + '"></label></div>') +
        '<div class="pf-dialog__actions"><button type="button" class="pf-btn pf-btn--danger-ghost" data-pf-action="skip-set" data-index="' + idx + '">Skip set</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="submit" class="pf-btn pf-btn--primary">Update set</button></div>' +
      '</form>';
    PF.openSheet(ui, { eyebrow: 'Set ' + (idx + 1), title: 'Edit recorded set', body, size: 'sm' });
  };
  PF.ACTIONS['save-edited-set'] = function (ui, form) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const idx = Number(form.dataset.index);
    const set = ex.logged[idx];
    if (set) {
      const val = (name) => form.querySelector('[data-edit-field="' + name + '"]')?.value;
      if (set.sides) {
        set.sides.lw = Math.max(0, Number(val('lw')) || set.sides.lw); set.sides.lr = Math.max(0, Math.round(Number(val('lr')) || set.sides.lr));
        set.sides.rw = Math.max(0, Number(val('rw')) || set.sides.rw); set.sides.rr = Math.max(0, Math.round(Number(val('rr')) || set.sides.rr));
      } else {
        set.w = Math.max(0, Number(val('w')) || set.w); set.r = Math.max(0, Math.round(Number(val('r')) || set.r));
      }
      set.edited = true;
      if (!ex.edited.includes(idx)) ex.edited.push(idx);
      PF.closeOverlays(ui); ui.draw('[data-pf-action="edit-set"][data-index="' + idx + '"]'); PF.toast(ui, 'Set ' + (idx + 1) + ' updated');
    }
  };
  PF.ACTIONS['skip-set'] = function (ui, el) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const idx = Number(el.dataset.index);
    PF.closeOverlays(ui);
    if (ex.logged[idx]) delete ex.logged[idx];
    if (!ex.skipped.includes(idx)) ex.skipped.push(idx);
    activeSyncCount(ex);
    if (activeExerciseComplete(ex) && !activeAllDone(act)) {
      const next = activeNextIncomplete(act, act.activeIndex);
      if (next !== act.activeIndex) act.activeIndex = next;
    }
    act.resting = !activeAllDone(act) && act.rest > 0;
    ui.draw(); PF.toast(ui, 'Set ' + (idx + 1) + ' marked as skipped');
  };

  // ═════════════════════════════════════════════════════════════════════════
  // PROGRESS
  // ═════════════════════════════════════════════════════════════════════════
  const METRICS = {
    strength: { label: 'Strength', title: 'Bench Press · estimated 1RM', unit: 'kg', mode: 'abs', note: 'Estimated from top working sets with the Epley formula. An estimate, not a tested max.' },
    volume: { label: 'Volume', title: 'Weekly strength volume', unit: 't', mode: 'pct', note: 'Total load × reps across completed working sets, in tonnes.' },
    running: { label: 'Running', title: 'Weekly running distance', unit: 'km', mode: 'pct', note: 'Completed runs only; planned sessions are excluded.' },
    bodyweight: { label: 'Bodyweight', title: 'Bodyweight trend', unit: 'kg', mode: 'abs', note: 'Logged morning readings. One reading is a point, not a trend.' },
    load: { label: 'Load', title: 'Training load', unit: '%', mode: 'pct', note: 'Rolling training demand relative to recent capacity. A guide, not a medical measure.', local: [54, 58, 61, 59, 64, 66, 68, 64, 67, 70, 72, 68] },
    conditioning: { label: 'Conditioning', title: 'Conditioning', empty: true },
  };
  function progressPoints(metric, period) {
    if (metric === 'load') {
      const pts = D.progress.points('strength', period === 'Custom' ? '4W' : period);
      const vals = METRICS.load.local.slice(-pts.length);
      return pts.map((p, i) => ({ label: p.label, iso: p.iso, value: vals[i] }));
    }
    return D.progress.points(metric, period === 'Custom' ? '4W' : period);
  }
  function progressPrior(metric, period) {
    if (metric === 'load') return null;
    const count = D.progress.periods[period === 'Custom' ? '4W' : period] ? D.progress.periods[period === 'Custom' ? '4W' : period].count : 4;
    const series = D.progress.series[metric];
    if (!series || count * 2 > series.length) return null;
    return series.slice(-count * 2, -count);
  }
  PF.SCREENS.progress = function progress(ui) {
    const sc = ui.scenario;
    if (sc.empty) {
      return '<div class="pf-page pf-progress">' + PF.pageHead(ui, { title: 'Progress', sub: 'Training trends, records and balance.' }) +
        '<div class="pf-card pf-empty-page">' + PF.emptyState({ icon: 'chart', title: 'No training data yet', body: 'Log your first workout and Progress will show measured trends, records and balance here. Nothing is estimated or filled in before you train.', action: '<div class="pf-empty-actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="train">' + icon('play') + 'Start a workout</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="plans">Browse programs</button></div>' }) + '</div></div>';
    }
    const P = ui.mem.progress;
    const period = P.period;
    const metricKey = P.metric;
    const metric = METRICS[metricKey] || METRICS.strength;
    const periodLabel = period === 'Custom' ? (P.customRange ? P.customRange.label : 'Custom range') : D.progress.periods[period].label;
    const pts = metric.empty ? [] : progressPoints(metricKey, period).map((p) => Object.assign({}, p));
    if (metricKey === 'load' && P.period === 'Custom' && P.customRange) {
      // keep labels for clarity
    }
    let chartHtml = '', chartHead = '', chartDelta = '', chartDeltaClass = 'pf-delta--good', compareText = '';
    if (metric.empty) {
      chartHead = '<div><p class="pf-eyebrow">Conditioning · ' + esc(periodLabel) + '</p><h2>No conditioning sessions logged</h2></div>';
      chartHtml = PF.emptyState({ icon: 'timer', title: 'Nothing logged here yet', body: 'No conditioning sessions were recorded in this period. Nothing has been estimated or filled in. When you log conditioning, its load and duration will appear here.', action: '<button type="button" class="pf-btn pf-btn--tonal" data-pf-action="progress-metric-set" data-metric="strength">Return to Strength</button>' });
    } else {
      const first = pts[0].value, last = pts[pts.length - 1].value;
      const diff = last - first;
      const delta = metric.mode === 'pct' ? (diff >= 0 ? '+' : '−') + Math.abs(Math.round((diff / first) * 100)) + '%' : (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(1) + ' ' + metric.unit;
      chartDelta = delta + ' over ' + periodLabel;
      chartDeltaClass = diff >= 0 ? 'pf-delta--good' : 'pf-delta--neutral';
      const prior = progressPrior(metricKey, period);
      if (prior && prior.length) {
        const prevLast = prior[prior.length - 1];
        if (metric.mode === 'pct') compareText = (last >= prevLast ? '+' : '−') + Math.abs(((last - prevLast) / prevLast) * 100).toFixed(1) + '% vs prior period';
        else compareText = (last >= prevLast ? '+' : '−') + Math.abs(last - prevLast).toFixed(1) + ' ' + metric.unit + ' vs prior period';
      } else compareText = 'Prior period not available';
      const fmtValue = metric.format || ((v) => v.toFixed(1) + ' ' + metric.unit);
      const latest = fmtValue(last);
      const sp = latest.indexOf(' ');
      const big = sp > 0 ? latest.slice(0, sp) : latest;
      const unit = sp > 0 ? latest.slice(sp + 1) : metric.unit;
      const chartW = 620, chartH = 252;
      const chart = PF.lineChart(pts, { width: chartW, height: chartH, className: 'pf-chart', label: metric.title + ', ' + periodLabel, format: (v) => metric.unit === 't' ? v.toFixed(1) : metric.unit === 'kg' && metricKey === 'strength' ? Math.round(v) : metric.unit === 'kg' ? v.toFixed(1) : Math.round(v), xLabels: 4, inspect: true, id: 'progress-chart' });
      const lastPoint = pts[pts.length - 1];
      chartHead = '<div><p class="pf-eyebrow">' + esc(metric.title) + '</p><div class="pf-bigvalue"><strong>' + esc(big) + '</strong><span>' + esc(unit) + '</span></div></div>' +
        '<div class="pf-chart-meta"><span class="pf-delta ' + chartDeltaClass + '">' + esc(chartDelta) + '</span><span class="pf-compare">' + esc(compareText) + '</span></div>';
      chartHtml = '<div class="pf-chart-readout" data-pf-chart-readout aria-live="polite"><span class="pf-chart-readout__label">' + esc(lastPoint.label) + '</span><strong>' + esc(fmtValue(lastPoint.value)) + '</strong></div>' +
        '<div class="pf-chart-wrap">' + chart + '</div>' +
        '<p class="pf-card__note">' + esc(metric.note) + '</p>';
      void metricKey;
    }
    const periodBtns = ['4W', '12W', '6M', '1Y', 'Custom'].map((p) => '<button type="button" class="pf-seg__btn" data-pf-action="progress-period" data-period="' + p + '" aria-pressed="' + (period === p) + '" aria-label="' + (p === 'Custom' ? 'Custom date range' : D.progress.periods[p].label) + '">' + p + '</button>').join('');
    const metricBtns = Object.keys(METRICS).map((m) => '<button type="button" class="pf-metrictab" data-pf-action="progress-metric-set" data-metric="' + m + '" aria-pressed="' + (metricKey === m) + '">' + esc(METRICS[m].label) + '</button>').join('');
    const tiles = [
      { id: 'strength', label: 'Bench e1RM', value: '93.3 kg', delta: '+3.0 kg', note: 'over 4 weeks', spark: D.progress.points('strength', '4W').map((p) => p.value), color: 'pf-c-strength' },
      { id: 'volume', label: 'Weekly volume', value: '18.6 t', delta: '+8%', note: 'vs prior 4 weeks', spark: D.progress.points('volume', '4W').map((p) => p.value), color: 'pf-c-strength' },
      { id: 'running', label: 'Running', value: '18.4 km', delta: '+0.8 km', note: 'vs prior 4 weeks', spark: D.progress.points('running', '4W').map((p) => p.value), color: 'pf-c-running' },
      { id: 'load', label: 'Training load', value: '68%', delta: '+2%', note: '7-day average', spark: [58, 62, 66, 70, 68, 66, 68], color: 'pf-c-conditioning' },
    ].map((t) => '<button type="button" class="pf-stat pf-stat--click' + (metricKey === t.id ? ' is-active' : '') + '" data-pf-action="progress-metric-set" data-metric="' + t.id + '" aria-pressed="' + (metricKey === t.id) + '"><span class="pf-stat__label">' + esc(t.label) + '</span><strong class="pf-stat__value">' + esc(t.value) + '</strong><span class="pf-stat__foot"><em class="pf-delta pf-delta--good">' + esc(t.delta) + '</em><small>' + esc(t.note) + '</small></span>' + PF.sparkline(t.spark, { className: 'pf-spark ' + t.color, label: t.label + ' trend' }) + '</button>').join('');

    const muscle = D.progress.muscle;
    const muscleRows = muscle.map((m) => '<li><div class="pf-muscle-row"><span>' + esc(m.group) + '</span><span><strong>' + m.pct + '%</strong><small>' + m.sets + ' sets</small></span></div><div class="pf-muscle-track"><span style="width:' + m.pct + '%"></span></div></li>').join('');
    const prGroup = P.recordsGroup || 'strength';
    const prRows = D.progress.prs.filter((pr) => pr.group === prGroup).map((pr) => {
      const libEx = PD.exercises.find((e) => e.name === pr.exercise);
      return '<tr><th scope="row">' + (libEx ? '<button type="button" class="pf-linkbtn pf-linkbtn--dark" data-pf-action="open-exercise" data-exercise="' + libEx.id + '">' + esc(pr.exercise) + '</button>' : esc(pr.exercise)) + '</th><td>' + esc(pr.best) + '</td><td>' + esc(pr.est) + '</td><td>' + esc(pr.date) + '</td></tr>';
    }).join('');
    const endurance = D.progress.endurance;
    const runWeeks = endurance.weekly.slice(-8);
    const maxRun = Math.max.apply(null, runWeeks);
    const runBars = runWeeks.map((v) => '<span style="height:' + Math.round((v / maxRun) * 100) + '%" title="' + v.toFixed(1) + ' km"></span>').join('');

    const body = '<div class="pf-progress-toolbar" role="group" aria-label="Analytics filters">' +
        '<div class="pf-progress-toolbar__group"><span class="pf-toolbar-label">Period</span><div class="pf-seg" role="group" aria-label="Time period">' + periodBtns + '</div></div>' +
        '<div class="pf-progress-toolbar__group pf-progress-toolbar__group--metrics"><span class="pf-toolbar-label">Metric</span><div class="pf-metrictabs" role="group" aria-label="Metric">' + metricBtns + '</div></div>' +
      '</div>' +
      (period === 'Custom' && P.customRange ? '<p class="pf-filter-note">' + icon('calendar') + 'Showing custom range: ' + esc(P.customRange.label) + ' <button type="button" class="pf-textbtn" data-pf-action="progress-custom">Change</button></p>' : '') +
      '<div class="pf-stat-grid pf-stat-grid--4">' + tiles + '</div>' +
      '<div class="pf-progress-grid">' +
        '<section class="pf-card pf-chart-card" aria-labelledby="pf-chart-title"><div class="pf-card__head pf-chart-head">' + chartHead + '</div>' + chartHtml + '</section>' +
        '<section class="pf-card pf-muscle-card" aria-labelledby="pf-muscle-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-muscle-title">Muscle distribution</p><p class="pf-card__sub">' + D.progress.muscleSummary.sets + ' working sets · last 4 weeks</p></div><span class="pf-chip pf-chip--sm">Balance</span></div><div class="pf-body-map">' + PF.bodyMap(muscle) + '</div><ul class="pf-muscle-list">' + muscleRows + '</ul><p class="pf-card__note">' + esc(D.progress.muscleSummary.note) + '</p></section>' +
        '<section class="pf-card pf-records-card" aria-labelledby="pf-records-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-records-title">Personal records</p><p class="pf-card__sub">Best completed sets · estimates labelled</p></div><div class="pf-minitabs" role="group" aria-label="Record type"><button type="button" data-pf-action="records-group" data-group="strength" aria-pressed="' + (prGroup === 'strength') + '">Strength</button><button type="button" data-pf-action="records-group" data-group="running" aria-pressed="' + (prGroup === 'running') + '">Running</button></div></div><div class="pf-table-wrap"><table class="pf-table pf-pr-table"><thead><tr><th scope="col">Exercise</th><th scope="col">Best</th><th scope="col">Est. 1RM / pace</th><th scope="col">Date</th></tr></thead><tbody>' + prRows + '</tbody></table></div>' + (prGroup === 'strength' ? '<div class="pf-card__foot"><button type="button" class="pf-linkbtn" data-pf-action="open-exercise" data-exercise="barbell-bench-press">Open Bench Press analytics ' + icon('chevronRight') + '</button></div>' : '') + '</section>' +
        '<section class="pf-card pf-endurance-card" aria-labelledby="pf-endurance-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-endurance-title">Endurance</p><p class="pf-card__sub">Completed runs only</p></div><span class="pf-chip pf-chip--sm pf-c-running">Run</span></div><div class="pf-endurance-grid"><div><span>5K best</span><strong>' + endurance.best5k + '</strong></div><div><span>10K best</span><strong>' + endurance.best10k + '</strong></div><div><span>Longest</span><strong>' + endurance.longest + '</strong></div><div><span>Last 4 weeks</span><strong>' + endurance.distance + '</strong></div></div><div class="pf-runbars" role="img" aria-label="Weekly running distance, last 8 weeks: ' + runWeeks.join(', ') + ' kilometres">' + runBars + '</div><p class="pf-card__note">' + endurance.runs + ' runs · ' + endurance.avgPace + ' average · ' + esc(endurance.note) + '</p><p class="pf-card__note pf-card__note--muted">' + icon('infoCircle') + ' Conditioning this period: 0 sessions logged · not estimated.</p><div class="pf-card__foot"><button type="button" class="pf-linkbtn" data-pf-nav="history">Training history & comparisons ' + icon('chevronRight') + '</button></div></section>' +
      '</div>';

    return '<div class="pf-page pf-progress">' +
      PF.pageHead(ui, { title: 'Progress', sub: 'Training trends, records and balance.', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="history">' + icon('clock') + 'History</button><button type="button" class="pf-btn pf-btn--ghost pf-hide-mobile" data-pf-nav="recovery">' + icon('heartPulse') + 'Recovery</button>' }) +
      (ui.athleteState === 'returning' ? '<div class="pf-banner pf-banner--info">' + icon('rotate') + '<div><strong>Trends include your pre-break history.</strong><span>Recent training volume is lower because you have just returned after three weeks away.</span></div></div>' : '') +
      body +
    '</div>';
  };
  PF.ACTIONS['progress-period'] = function (ui, el) {
    const p = el.dataset.period;
    if (p === 'Custom') { PF.openCustomRange(ui); return; }
    ui.mem.progress.period = p;
    ui.draw('[data-pf-action="progress-period"][data-period="' + p + '"]');
  };
  PF.ACTIONS['progress-metric-set'] = function (ui, el) { ui.mem.progress.metric = el.dataset.metric; ui.draw('[data-pf-action="progress-metric-set"][data-metric="' + el.dataset.metric + '"]'); };
  PF.ACTIONS['records-group'] = function (ui, el) { ui.mem.progress.recordsGroup = el.dataset.group; ui.draw('[data-pf-action="records-group"][data-group="' + el.dataset.group + '"]'); };
  PF.ACTIONS['progress-custom'] = function (ui) { PF.openCustomRange(ui); };
  PF.openCustomRange = function (ui) {
    const current = ui.mem.progress.customRange || { start: '2026-11-02', end: '2026-11-30' };
    PF.openSheet(ui, {
      eyebrow: 'Progress · Date range', title: 'Choose a custom range',
      body: '<p>Compare any period after your first logged activity. Dates use your local calendar.</p><div class="pf-date-range"><label class="pf-field"><span>Start date</span><input type="date" data-pf-custom-start value="' + esc(current.start) + '" aria-label="Start date"></label><label class="pf-field"><span>End date</span><input type="date" data-pf-custom-end value="' + esc(current.end) + '" aria-label="End date"></label></div><p class="pf-footnote">This prototype previews the selected range using the latest 4 weeks of trend values.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="apply-custom-range">Apply range</button>',
    });
  };
  PF.ACTIONS['apply-custom-range'] = function (ui) {
    const layer = ui.overlays[ui.overlays.length - 1];
    const start = layer.querySelector('[data-pf-custom-start]')?.value || '2026-11-02';
    const end = layer.querySelector('[data-pf-custom-end]')?.value || '2026-11-30';
    const fmt = (v) => { const d = new Date(v + 'T12:00:00Z'); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
    ui.mem.progress.period = 'Custom';
    ui.mem.progress.customRange = { start, end, label: fmt(start) + ' – ' + fmt(end) };
    PF.closeOverlays(ui);
    ui.draw('[data-pf-action="progress-period"][data-period="Custom"]');
    PF.toast(ui, 'Custom range applied: ' + ui.mem.progress.customRange.label);
  };

  // ═════════════════════════════════════════════════════════════════════════
  // PLANS
  // ═════════════════════════════════════════════════════════════════════════
  function currentProgram(ui) { return PF.programs[ui.mem.programId] || PF.programs['hybrid-8']; }
  PF.currentProgram = currentProgram;
  function planCells(ui) {
    const cells = D.plans.calendarCells.map((c) => Object.assign({}, c));
    if (ui.mem.moveSat === 'friday' || ui.mem.moveSat === 'sunday') {
      const sat = cells.find((c) => c.iso === '2026-12-05');
      const targetIso = ui.mem.moveSat === 'friday' ? '2026-12-04' : '2026-12-06';
      const target = cells.find((c) => c.iso === targetIso);
      Object.assign(sat, { type: 'recovery', discipline: 'recovery', title: 'Recovery', short: 'Recovery', meta: ui.mem.moveSat === 'friday' ? '20 min shakeout' : 'Easy walk', moved: true });
      Object.assign(target, { type: 'run', discipline: 'running', title: 'Long Run', short: 'Long run', meta: '12 km · conversational', moved: true });
    }
    return cells.map((c) => Object.assign(c, {
      discipline: c.type === 'run' ? 'running' : c.type === 'hybrid' ? 'conditioning' : c.type === 'recovery' ? 'recovery' : c.type === 'strength' ? 'strength' : 'rest',
      status: c.isToday ? 'today' : c.isPast && c.type !== 'rest' && c.type !== 'recovery' ? 'completed' : c.type === 'rest' ? 'rest' : c.type === 'recovery' ? 'recovery' : 'scheduled',
    }));
  }
  PF.planCells = planCells;
  PF.SCREENS.plans = function plans(ui) {
    const sc = ui.scenario;
    if (sc.empty) {
      return '<div class="pf-page pf-plans">' + PF.pageHead(ui, { title: 'Plans', sub: 'Programs, calendar and scheduling.' }) +
        '<div class="pf-card pf-empty-page">' + PF.emptyState({ icon: 'layers', title: 'No active program yet', body: 'Choose a structured program, create your own, or start with a single routine. You can change or pause a program at any time.', action: '<div class="pf-empty-actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="open-discover-programs">' + icon('layers') + 'Discover programs</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="open-program-editor-new">' + icon('plus') + 'Create program</button></div>' }) + '</div></div>';
    }
    const program = currentProgram(ui);
    const cells = planCells(ui);
    const selected = cells.find((c) => c.iso === ui.mem.selectedDay) || cells[0];
    const view = ui.mem.planView || 'week';
    const currentWeek = program.currentWeek;
    const weeks = program.weeks;
    const phaseNow = program.phases.find((p) => currentWeek >= p.start && currentWeek <= p.end) || program.phases[0];
    const weekNodes = Array.from({ length: weeks }, (_, i) => {
      const w = i + 1;
      const phase = program.phases.find((p) => w >= p.start && w <= p.end);
      const state = w < currentWeek ? 'done' : w === currentWeek ? 'current' : 'upcoming';
      const isDeload = phase && phase.name === 'Deload';
      return '<li class="pf-tlnode pf-tlnode--' + state + (isDeload && state !== 'current' ? ' pf-tlnode--deload' : '') + (phase && phase.name === 'Deload' ? ' is-deload' : '') + '" aria-label="Week ' + w + ', ' + esc(phase ? phase.name : '') + ', ' + state + '"><span class="pf-tlnode__dot">' + (state === 'done' ? icon('check') : isDeload ? icon('layers') : w) + '</span><small>W' + w + '</small></li>';
    }).join('');
    const phaseHtml = program.phases.map((p) => '<span class="pf-phase' + (p.state === 'current' ? ' is-current' : p.state === 'done' ? ' is-done' : '') + (p.name === 'Deload' ? ' is-deload' : '') + '"><strong>' + esc(p.name) + '</strong><em>W' + p.start + (p.end !== p.start ? '–' + p.end : '') + '</em></span>').join('');
    const timelineFill = weeks > 1 ? ((currentWeek - 1) / (weeks - 1)) * 100 : 0;

    const weekCells = cells.filter((c) => c.iso >= '2026-11-30' && c.iso <= '2026-12-06');
    const weekRows = weekCells.map((c) => {
      const isSel = c.iso === selected.iso;
      const dis = PF.disc(c.discipline);
      return '<button type="button" class="pf-agendarow' + (isSel ? ' is-selected' : '') + (c.isToday ? ' is-today' : '') + (c.moved ? ' is-moved' : '') + '" data-pf-action="select-day" data-day="' + c.iso + '" aria-pressed="' + isSel + '"><span class="pf-agendarow__date"><strong>' + c.dow + '</strong><small>' + c.num + '</small></span><span class="pf-disc-icon ' + dis.cls + '">' + icon(dis.icon) + '</span><span class="pf-agendarow__info"><strong>' + esc(c.title) + '</strong><small>' + esc(c.meta) + '</small></span><span class="pf-agendarow__tag">' + (c.isToday ? 'Today' : c.moved ? 'Moved' : dis.label) + '</span></button>';
    }).join('');
    const monthCells = cells.map((c) => {
      const isSel = c.iso === selected.iso;
      const dis = PF.disc(c.discipline);
      return '<button type="button" class="pf-monthcell' + (isSel ? ' is-selected' : '') + (c.isToday ? ' is-today' : '') + (!c.inMonth ? ' is-out' : '') + (c.moved ? ' is-moved' : '') + ' ' + dis.cls + '" data-pf-action="select-day" data-day="' + c.iso + '" aria-pressed="' + isSel + '" aria-label="' + esc(c.dow + ' ' + c.num + ' ' + c.title + (c.isToday ? ', today' : '') + (c.moved ? ', moved' : '')) + '"><span>' + c.num + '</span>' + (c.type !== 'rest' ? '<i aria-hidden="true"></i>' : '') + '</button>';
    }).join('');
    const selectedLabel = new Date(selected.iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    const disSel = PF.disc(selected.discipline);
    const selectedBtn = selected.isToday && selected.type === 'strength'
      ? '<button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-today" data-kind="strength">' + icon('play') + 'Start ' + esc(selected.title) + '</button>'
      : selected.type === 'rest'
        ? ''
        : selected.type === 'recovery'
          ? '<button type="button" class="pf-btn pf-btn--tonal" data-pf-nav="checkin">' + icon('heartPulse') + 'Open daily check-in</button>'
          : '<button type="button" class="pf-btn pf-btn--tonal" data-pf-action="preview-day" data-day="' + selected.iso + '">' + icon('eye') + 'Session details</button>';
    const programOptions = Object.values(PF.programs).map((p) => '<button type="button" class="pf-option' + (p.id === program.id ? ' is-selected' : '') + '" data-pf-action="switch-program" data-program="' + p.id + '"><span class="pf-option__indicator">' + (p.id === program.id ? icon('checkCircle') : '') + '</span><div><strong>' + esc(p.name) + '</strong><span>' + p.weeks + ' weeks · ' + esc(p.goal) + '</span></div></button>').join('');
    const futureMilestones = program.phases.filter((p) => p.state !== 'done').map((p) => '<li><span class="pf-milestone__dot"></span><div><strong>' + esc(p.name) + (p.state === 'current' ? ' · in progress' : '') + '</strong><small>Weeks ' + p.start + (p.end !== p.start ? '–' + p.end : '') + ' · ' + esc(p.detail) + '</small></div></li>').join('');
    const adherence = D.plans.adhesions;

    const programHead = '<section class="pf-program-head"><div class="pf-program-head__main"><div class="pf-program-head__icon">' + icon('layers') + '</div><div><p class="pf-eyebrow">Active program</p><h2>' + esc(program.name) + '</h2><p class="pf-sub">' + esc(program.goal) + ' · ' + program.weeks + ' weeks · Week ' + currentWeek + ' of ' + program.weeks + ' · ' + esc(phaseNow.name) + '</p></div></div><div class="pf-program-head__actions"><button type="button" class="pf-btn pf-btn--ghost pf-program-switch" data-pf-action="program-switch">' + icon('swap') + 'Switch program' + icon('chevronDown') + '</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="coach-action" data-kind="missed">' + icon('calendar') + 'Reschedule</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="open-program-editor">' + icon('edit') + 'Edit program</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="program-menu" aria-label="Program actions">' + icon('more') + '</button></div></section>';

    return '<div class="pf-page pf-plans">' +
      PF.pageHead(ui, { title: 'Plans', sub: 'Programs, calendar and scheduling.' }) +
      programHead +
      '<section class="pf-card pf-timeline-card" aria-labelledby="pf-timeline-title">' +
        '<div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-timeline-title">Program progression</p><p class="pf-card__sub">' + esc(program.name) + ' · ' + weeks + ' weeks' + (weeks > 8 ? ' · scroll the week strip' : '') + '</p></div><span class="pf-chip pf-chip--sm pf-chip--accent">Week ' + currentWeek + ' of ' + weeks + '</span></div>' +
        '<div class="pf-timeline-scroll' + (weeks > 8 ? ' is-long' : '') + '"><div class="pf-timeline" style="--weeks:' + weeks + '">' +
          '<div class="pf-timeline__rail"><span style="width:' + timelineFill + '%"></span></div>' +
          '<ol class="pf-timeline__weeks">' + weekNodes + '</ol>' +
        '</div></div>' +
        '<div class="pf-phases">' + phaseHtml + '</div>' +
        '<p class="pf-card__note"><strong>' + esc(phaseNow.name) + ':</strong> ' + esc(phaseNow.detail) + '</p>' +
      '</section>' +
      '<div class="pf-plans-grid">' +
        '<div class="pf-plans-main">' +
          '<section class="pf-card pf-calcard" aria-labelledby="pf-cal-title">' +
            '<div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-cal-title">Schedule</p><h2>' + (view === 'month' ? 'December 2026' : 'Week of 30 November') + '</h2></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Calendar view"><button type="button" class="pf-seg__btn" data-pf-action="plan-view" data-view="week" aria-pressed="' + (view === 'week') + '">Week</button><button type="button" class="pf-seg__btn" data-pf-action="plan-view" data-view="month" aria-pressed="' + (view === 'month') + '">Month</button></div></div>' +
            (view === 'week'
              ? '<div class="pf-agenda" role="group" aria-label="Week of 30 November">' + weekRows + '</div>'
              : '<div class="pf-month-dows" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="pf-month-grid" role="group" aria-label="December 2026">' + monthCells + '</div><div class="pf-callegend"><span><i class="pf-c-strength"></i>Strength</span><span><i class="pf-c-running"></i>Running</span><span><i class="pf-c-conditioning"></i>Conditioning</span><span><i class="pf-c-recovery"></i>Recovery</span></div>') +
          '</section>' +
        '</div>' +
        '<aside class="pf-plans-side">' +
          '<section class="pf-card pf-selected-day" aria-live="polite">' +
            '<div class="pf-card__head"><p class="pf-eyebrow">Selected · ' + esc(selectedLabel) + '</p><span class="pf-disc-icon ' + disSel.cls + '">' + icon(disSel.icon) + '</span></div>' +
            '<h2>' + esc(selected.title) + '</h2>' +
            '<p class="pf-selected-meta">' + esc(selected.meta) + (selected.isToday ? ' · Today' : '') + (selected.moved ? ' · Moved' : '') + '</p>' +
            '<p class="pf-card__note">' + esc(selected.type === 'run' || selected.type === 'hybrid' ? 'Easy, conversational effort. Planned distance is a guide, not a test.' : selected.type === 'strength' ? 'Working sets use the RIR targets shown in the active workout.' : selected.type === 'recovery' ? 'Optional low-intensity movement and mobility.' : 'Full rest. Nothing to make up.') + '</p>' +
            (selectedBtn ? '<div class="pf-selected-actions">' + selectedBtn + '</div>' : '') +
          '</section>' +
          '<section class="pf-card pf-adherence" aria-labelledby="pf-adherence-title">' +
            '<div class="pf-card__head"><p class="pf-eyebrow" id="pf-adherence-title">Training adherence</p><span class="pf-chip pf-chip--sm pf-chip--good">' + icon('trendUp') + 'On track</span></div>' +
            '<div class="pf-adherence__body"><div class="pf-adherence__ring">' + PF.ring(adherence.adherencePct, { size: 86, stroke: 8, className: 'pf-ring', label: 'Adherence ' + adherence.adherencePct + ' percent' }) + '<strong>' + adherence.adherencePct + '<small>%</small></strong></div><dl><div><dt>Key sessions</dt><dd>' + adherence.completed + ' / ' + adherence.total + '</dd></div><div><dt>Streak</dt><dd>' + (adherence.streakWeeks || adherence.streak || 0) + ' weeks</dd></div><div><dt>This week</dt><dd>' + sc.weekDone + ' / ' + Math.max(1, sc.weekTotal) + '</dd></div></dl></div>' +
            '<p class="pf-card__note">' + esc(adherence.note) + '</p>' +
          '</section>' +
          '<section class="pf-card pf-milestones" aria-labelledby="pf-milestones-title"><div class="pf-card__head"><p class="pf-eyebrow" id="pf-milestones-title">Upcoming milestones</p></div><ul class="pf-milestone-list">' + futureMilestones + '</ul></section>' +
        '</aside>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['plan-view'] = function (ui, el) { ui.mem.planView = el.dataset.view; ui.draw('[data-pf-action="plan-view"][data-view="' + el.dataset.view + '"]'); };
  PF.ACTIONS['select-day'] = function (ui, el) {
    ui.mem.selectedDay = el.dataset.day;
    if (ui.mem.planView === 'week' && (ui.mem.selectedDay < '2026-11-30' || ui.mem.selectedDay > '2026-12-06')) ui.mem.planView = 'month';
    ui.draw('[data-pf-action="select-day"].is-selected');
  };
  PF.ACTIONS['preview-day'] = function (ui, el) {
    const cell = planCells(ui).find((c) => c.iso === el.dataset.day);
    if (!cell) return;
    PF.openSheet(ui, { eyebrow: cell.dow + ' ' + cell.num + ' · ' + PF.disc(cell.discipline).label, title: cell.title, body: '<p>' + esc(cell.meta) + '</p><p>' + (cell.type === 'run' ? 'Easy, conversational effort; distance is a guide, not a test.' : 'Working sets and RIR targets follow the active program.') + '</p><p class="pf-footnote">' + (cell.isToday ? 'Today' : 'Planned') + ' · ' + esc(D.athlete.plan) + '</p>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' });
  };
  PF.ACTIONS['program-switch'] = function (ui) {
    const program = currentProgram(ui);
    PF.openSheet(ui, { eyebrow: 'Plans', title: 'Switch program', body: '<p>Switching changes the active program preview. Your history stays intact.</p><div class="pf-option-list">' + Object.values(PF.programs).map((p) => '<button type="button" class="pf-option' + (p.id === program.id ? ' is-selected' : '') + '" data-pf-action="switch-program" data-program="' + p.id + '"><span class="pf-option__indicator">' + (p.id === program.id ? icon('checkCircle') : '') + '</span><div><strong>' + esc(p.name) + '</strong><span>' + p.weeks + ' weeks · ' + esc(p.goal) + '</span></div></button>').join('') + '</div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button>' });
  };
  PF.ACTIONS['switch-program'] = function (ui, el) {
    const id = el.dataset.program;
    if (!PF.programs[id]) return;
    ui.mem.programId = id;
    ui.mem.editor.program = JSON.parse(JSON.stringify(PF.programs[id]));
    ui.mem.editor.dirty = false;
    PF.closeOverlays(ui);
    ui.draw();
    PF.toast(ui, 'Active program: ' + PF.programs[id].name + ' (' + PF.programs[id].weeks + ' weeks)');
  };
  PF.ACTIONS['program-menu'] = function (ui) {
    PF.openMenu(ui, {
      title: 'Program actions',
      items: [
        { label: 'Discover programs', desc: 'Browse structured programs', icon: 'compass', onSelect: () => PF.openDiscoverPrograms(ui) },
        { label: 'Create new program', desc: 'Start from a blank program', icon: 'plusCircle', onSelect: () => PF.openProgramEditor(ui, 'new') },
        { label: 'Manage routines', desc: 'Edit, reorder and favourite routines', icon: 'list', onSelect: () => PF.openProgramEditor(ui, 'edit', 'routines') },
        { label: 'Pause program', desc: 'Keep history, stop scheduled sessions', icon: 'pause', onSelect: () => PF.openDialog(ui, { title: 'Pause this program?', message: 'Scheduled sessions will stop appearing on Home and Train. You can resume or choose another program at any time.', confirmLabel: 'Pause program', cancelLabel: 'Keep active', icon: 'pause', onConfirm: () => PF.toast(ui, 'Program paused (prototype)') }) },
      ],
    });
  };
  PF.openDiscoverPrograms = function (ui) {
    const list = Object.values(PF.programs).concat([{ id: 'maintenance-6', name: '5K Strength Maintenance', goal: 'Keep strength while sharpening 5K pace', weeks: 6, phases: [{ name: 'Foundation', start: 1, end: 2, state: 'upcoming' }, { name: 'Build', start: 3, end: 4, state: 'upcoming' }, { name: 'Peak', start: 5, end: 5, state: 'upcoming' }, { name: 'Taper', start: 6, end: 6, state: 'upcoming' }] }]);
    PF.openSheet(ui, {
      eyebrow: 'Program discovery', title: 'Find a program',
      body: '<p>Structured plans for strength, running and hybrid training. All programs can be edited after you choose them.</p><div class="pf-program-cards">' + list.map((p) => '<article class="pf-program-card"><div><p class="pf-eyebrow">' + p.weeks + ' weeks · ' + esc(p.goal) + '</p><h3>' + esc(p.name) + '</h3><p>' + p.phases.map((ph) => esc(ph.name)).join(' · ') + '</p></div><button type="button" class="pf-btn pf-btn--tonal pf-btn--sm" data-pf-action="use-program" data-program="' + p.id + '">Use program</button></article>').join('') + '</div>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>',
    });
  };
  PF.ACTIONS['open-discover-programs'] = function (ui) { PF.openDiscoverPrograms(ui); };
  PF.ACTIONS['use-program'] = function (ui, el) {
    const id = el.dataset.program;
    if (!PF.programs[id]) {
      PF.programs[id] = { id, name: '5K Strength Maintenance', goal: 'Keep strength while sharpening 5K pace', weeks: 6, currentWeek: 2, phases: [{ name: 'Foundation', start: 1, end: 2, state: 'current', detail: 'Easy running and two strength sessions.' }, { name: 'Build', start: 3, end: 4, state: 'upcoming', detail: 'Add pace work while keeping loads.' }, { name: 'Peak', start: 5, end: 5, state: 'upcoming', detail: 'Race-pace 5K efforts.' }, { name: 'Taper', start: 6, end: 6, state: 'upcoming', detail: 'Short and sharp.' }] };
    }
    ui.mem.programId = id;
    ui.mem.editor.program = JSON.parse(JSON.stringify(PF.programs[id]));
    PF.closeOverlays(ui); ui.draw();
    PF.toast(ui, PF.programs[id].name + ' is now your active program (prototype)');
  };
  PF.openProgramEditor = function (ui, mode, tab) {
    ui.mem.editor.mode = mode || 'edit';
    ui.mem.editor.tab = tab || 'phases';
    if (mode === 'new') {
      ui.mem.editor.program = { id: 'custom-new', name: 'New program', goal: 'Custom training plan', weeks: 4, currentWeek: 1, phases: [{ name: 'Foundation', start: 1, end: 2, state: 'current', detail: 'Build a consistent base.' }, { name: 'Build', start: 3, end: 4, state: 'upcoming', detail: 'Progress load gradually.' }] };
    } else {
      ui.mem.editor.program = JSON.parse(JSON.stringify(currentProgram(ui)));
    }
    ui.mem.editor.dirty = false;
    ui.navigate('program-editor');
  };
  PF.ACTIONS['open-program-editor'] = function (ui) { PF.openProgramEditor(ui, 'edit'); };
  PF.ACTIONS['open-program-editor-new'] = function (ui) { PF.openProgramEditor(ui, 'new'); };
})();
