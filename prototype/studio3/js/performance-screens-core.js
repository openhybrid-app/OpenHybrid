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
  function readinessSummaryText(r) {
    if (!r) return 'No readiness data yet';
    const rec = r.recommendation || r.summary || '';
    return rec.replace(/\.$/, '');
  }
  function homeActiveCard(ui, act) {
    const total = act.sessionTotalSets || act.exercises.reduce((sum, ex) => sum + (ex.def.setsTarget || 0), 0);
    const done = act.exercises.reduce((sum, ex) => sum + ex.logged.filter(Boolean).length, 0);
    const cur = act.exercises[act.activeIndex] || act.exercises[0];
    const allDone = done >= total;
    const paused = !!act.paused;
    return '<section class="pf-card pf-home-active-card" aria-labelledby="pf-home-active-title">' +
      '<div class="pf-home-active-card__head"><div><p class="pf-eyebrow">Active workout' + (paused ? ' · paused' : '') + '</p><h2 id="pf-home-active-title">' + esc(ui.scenario.today.title === 'No workout planned yet' ? 'Strength workout' : ui.scenario.today.title) + '</h2></div><span class="pf-chip pf-chip--accent">' + done + ' / ' + total + ' sets</span></div>' +
      '<p class="pf-home-active-card__meta">' + icon('clock') + '<span>' + PF.fmtTime(act.elapsed, true) + '</span><span aria-hidden="true">·</span><span>' + (allDone ? 'All working sets logged' : 'Current: ' + esc(cur.def.short) + ' · set ' + (Math.min(cur.def.setsTarget, cur.logged.filter(Boolean).length + 1))) + '</span></p>' +
      '<div class="pf-progressline" role="progressbar" aria-label="Active workout progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + (total ? Math.round(done / total * 100) : 0) + '"><span style="width:' + (total ? Math.round(done / total * 100) : 0) + '%"></span></div>' +
      '<div class="pf-home-active-card__actions">' +
        '<button type="button" class="pf-btn pf-btn--primary pf-btn--lg" data-pf-action="' + (allDone ? 'finish-workout' : 'resume-workout') + '">' + icon(allDone ? 'check' : 'play') + (allDone ? 'Review &amp; finish' : (paused ? 'Resume workout' : 'Continue workout')) + '</button>' +
        '<button type="button" class="pf-btn pf-btn--ghost" data-pf-action="active-discard-home">' + icon('trash') + 'Discard draft</button>' +
      '</div>' +
      '<p class="pf-footnote">' + icon('shield') + ' Draft saved on this device. Leaving the screen will not lose logged sets.</p>' +
    '</section>';
  }
  PF.SCREENS.home = function home(ui) {
    const sc = ui.scenario;
    const homePrefs = ui.mem.prefs.home || PF.DEFAULT_PREFS.home;
    const readinessMode = homePrefs.readinessMode || 'auto';
    const hidden = homePrefs.hidden || [];
    const order = (homePrefs.sections && homePrefs.sections.length ? homePrefs.sections : PF.DEFAULT_PREFS.home.sections).filter((id) => !hidden.includes(id));
    const ready = sc.readiness;
    const week = sc.week || [];
    const today = sc.today;
    const readyAvailable = sc.readinessAvailable && ready;
    const hasActive = !!(ui.mem.active && !ui.mem.active.finished);
    const checkinDone = ui.mem.checkin.completed && !sc.empty;
    const greeting = scenarioGreeting(ui, sc);
    const readinessEnabled = readyAvailable || sc.noWearable || sc.empty;
    const readinessHtml = !readinessEnabled ? '' : (readyAvailable ? (function () {
      const recTone = ready.score < 55 ? 'is-low' : ready.score < 75 ? 'is-mid' : 'is-good';
      const interpretation = readinessSummaryText(ready);
      return '<section class="pf-card pf-readiness-card pf-readiness-card--' + readinessMode + ' ' + recTone + '" data-readiness="' + readinessMode + '" aria-labelledby="pf-ready-title">' +
        '<div class="pf-readiness-summary">' +
          '<div class="pf-readiness-score" aria-label="Readiness ' + ready.score + ' out of 100, ' + esc(ready.label) + '"><strong>' + ready.score + '</strong><span class="pf-readiness-score__label"><i class="pf-readiness-dot" aria-hidden="true"></i>' + esc(ready.label) + '</span></div>' +
          '<div class="pf-readiness-copy"><h2 id="pf-ready-title" class="pf-sr-only">Readiness summary</h2><p class="pf-readiness-line">' + esc(interpretation) + '</p>' +
            '<div class="pf-readiness-links"><button type="button" class="pf-textbtn" data-pf-action="readiness-why">Why this?</button><button type="button" class="pf-textbtn" data-pf-nav="recovery">Recovery ' + icon('chevronRight') + '</button></div>' +
          '</div>' +
        '</div>' +
        '<div class="pf-readiness-metrics" aria-label="Readiness metrics">' +
          '<div><span>HRV</span><strong>' + ready.hrv + ' <small>ms</small></strong><em>' + esc(ready.hrvDelta) + '</em></div>' +
          '<div><span>Resting HR</span><strong>' + ready.rhr + ' <small>bpm</small></strong><em>' + esc(ready.rhrDelta) + '</em></div>' +
          '<div><span>Sleep</span><strong>' + esc(ready.sleep) + '</strong><em>' + esc(ready.sleepDelta) + '</em></div>' +
          '<div><span>Load</span><strong>' + ready.load + '% <small>' + esc(ready.loadLabel) + '</small></strong><em>7-day</em></div>' +
        '</div>' +
      '</section>';
    })() : '<section class="pf-card pf-readiness-card pf-readiness-card--empty ' + (sc.empty ? 'is-new' : 'is-nowearable') + '" aria-labelledby="pf-ready-title">' +
      '<div class="pf-readiness-summary">' +
        '<div class="pf-readiness-score pf-readiness-score--empty"><strong>—</strong><span class="pf-readiness-score__label">' + (sc.empty ? 'No check-in' : 'No wearable') + '</span></div>' +
        '<div class="pf-readiness-copy"><h2 id="pf-ready-title" class="pf-readiness-title">' + (sc.empty ? 'Start with how you feel' : 'No wearable data') + '</h2><p class="pf-readiness-line">' + (sc.empty ? 'Complete a check-in or connect health data. Nothing is estimated.' : 'Add recovery context when you connect, or check in. Today’s workout is ready without it.') + '</p><div class="pf-readiness-links"><button type="button" class="pf-textbtn" data-pf-nav="connected">Connect</button><button type="button" class="pf-textbtn" data-pf-nav="checkin">Daily check-in</button></div></div>' +
      '</div>' +
    '</section>');

    let todayHtml = '';
    if (!hasActive) {
      if (today.restDay && !today.empty) {
        todayHtml = '<section class="pf-card pf-today pf-today--b1 pf-today--rest" aria-labelledby="pf-today-title">' +
          '<div class="pf-today-head"><div><p class="pf-eyebrow">' + (today.kicker ? esc(today.kicker) : 'Today') + '</p><h2 id="pf-today-title">' + esc(today.title) + '</h2></div><span class="pf-disc-tag ' + PF.disc(today.discipline).cls + '">' + PF.icon(PF.disc(today.discipline).icon) + esc(PF.disc(today.discipline).label) + '</span></div>' +
          '<p class="pf-today-intro">' + esc(today.intro) + '</p>' +
          (today.next ? '<p class="pf-today-next">' + icon('arrowRight') + esc(today.next) + '</p>' : '') +
          '<div class="pf-today-actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="plans">' + icon('calendar') + esc(today.nextAction || 'View plan') + '</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="recovery">' + icon('heartPulse') + 'Recovery</button></div>' +
        '</section>';
      } else if (today.empty) {
        todayHtml = '<section class="pf-card pf-today pf-today--b1 pf-today--empty" aria-labelledby="pf-today-title">' +
          '<div class="pf-today-head"><div><p class="pf-eyebrow">Getting started</p><h2 id="pf-today-title">No workout planned yet</h2></div></div>' +
          '<p class="pf-today-intro">Pick a structured program, or start with one exercise and set your baseline. Nothing is estimated before you train.</p>' +
          '<div class="pf-today-actions"><button type="button" class="pf-btn pf-btn--primary pf-btn--lg" data-pf-nav="plans">' + icon('layers') + 'Browse programs</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="start-empty-active">' + icon('play') + 'Start one exercise</button></div>' +
        '</section>';
      } else if (today.completed) {
        todayHtml = '<section class="pf-card pf-today pf-today--b1 pf-today--completed" aria-labelledby="pf-today-title">' +
          '<div class="pf-today-head"><div><p class="pf-eyebrow">' + esc(today.kicker || 'Completed today') + '</p><h2 id="pf-today-title">' + esc(today.title) + '</h2></div><span class="pf-chip pf-chip--good">' + icon('checkCircle') + 'Completed</span></div>' +
          '<p class="pf-today-intro">' + esc(today.intro) + '</p>' +
          '<div class="pf-today-actions"><button type="button" class="pf-btn pf-btn--primary pf-btn--lg" data-pf-nav="history">' + icon('history') + 'Review session</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="train">' + icon('plus') + 'Log another workout</button></div>' +
        '</section>';
      } else {
        const exList = (today.exercises || []).slice(0, 3).map((ex) => esc(ex.short || ex.name)).join(' · ');
        const startLabel = sc.lowReadiness ? 'Start lighter session' : (today.cta || 'Start workout');
        todayHtml = '<section class="pf-card pf-today pf-today--b1" aria-labelledby="pf-today-title">' +
          '<div class="pf-today-head"><div><p class="pf-eyebrow">Today' + (today.time ? ' · ' + esc(today.time) : '') + '</p><h2 id="pf-today-title">' + esc(today.title) + '</h2></div><span class="pf-disc-tag ' + PF.disc(today.discipline).cls + '">' + PF.icon(PF.disc(today.discipline).icon) + esc(today.kicker || PF.disc(today.discipline).label) + '</span></div>' +
          '<p class="pf-today-meta">' + esc(today.duration || '') + (today.sets ? ' · ' + today.sets + ' working sets' : '') + (today.volume ? ' · ' + esc(today.volume) : '') + '</p>' +
          (exList ? '<p class="pf-today-intro">' + exList + '</p>' : '') +
          (sc.lowReadiness || sc.incomplete ? '<p class="pf-today-flag">' + icon(sc.incomplete ? 'alert' : 'heartPulse') + '<span>' + esc(sc.incomplete ? 'Program needs details before the next block' : 'Low readiness — keep effort easy and stop early if needed') + '</span></p>' : '') +
          '<div class="pf-today-actions"><button type="button" class="pf-btn pf-btn--primary pf-btn--lg pf-btn--grow" data-pf-action="start-today" data-kind="' + esc(today.discipline || 'strength') + '">' + icon('play') + esc(startLabel) + '</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="preview-today" aria-label="Preview workout">' + icon('eye') + '</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="today-menu" aria-label="Workout actions">' + icon('more') + '</button></div>' +
        '</section>';
      }
    }

    const weekHtml = !week.length ? '' : '<section class="pf-card pf-week pf-week--b1" aria-labelledby="pf-week-title">' +
      '<div class="pf-card__head"><div><h2 id="pf-week-title">This week</h2><p class="pf-card__sub">' + esc(sc.weekLabel || '') + '</p></div><button type="button" class="pf-linkbtn" data-pf-nav="plans">Open plan ' + icon('chevronRight') + '</button></div>' +
      '<div class="pf-week-strip">' + week.map((d) => {
        const status = d.status || (d.isToday ? 'today' : 'upcoming');
        const statusLabel = status === 'today' ? 'Today' : status === 'completed' ? 'Done' : status === 'missed' || status === 'skipped' ? 'Missed' : status === 'moved' ? 'Moved' : status === 'rest' ? 'Rest' : status === 'recovery' ? 'Recovery' : 'Planned';
        const rawShort = d.short || d.title || '';
        const shortLabel = /Push/.test(rawShort) ? 'Hybrid' : rawShort;
        return '<button type="button" class="pf-daytile pf-daytile--' + esc(status) + ' ' + PF.disc(d.discipline || d.type).cls + '" data-pf-action="home-day" data-day="' + esc(d.iso) + '" aria-label="' + esc(d.dow + ' ' + d.num + ', ' + d.title + ', ' + statusLabel) + '">' +
          '<span class="pf-daytile__dow">' + esc(d.dow) + '</span><span class="pf-daytile__num">' + esc(d.num) + '</span><span class="pf-daytile__bar" aria-hidden="true"></span><span class="pf-daytile__title">' + esc(shortLabel) + '</span><span class="pf-daytile__status">' + PF.statusIcon(status) + '<em>' + statusLabel + '</em></span></button>';
      }).join('') + '</div>' +
    '</section>';

    const c = sc.coach;
    const coachAction = sc.empty ? 'data-pf-action="coach-action" data-kind="programs"' : sc.incomplete ? 'data-pf-action="open-program-editor"' : sc.missed ? 'data-pf-action="coach-action" data-kind="missed"' : sc.completedToday ? 'data-pf-nav="recovery"' : 'data-pf-action="coach-action" data-kind="why"';
    const coachHtml = !c ? '' : '<section class="pf-coach pf-coach--b1" aria-labelledby="pf-coach-title">' +
      '<p class="pf-eyebrow pf-coach__eyebrow">' + icon('spark') + 'Coaching · ' + esc(c.tag) + '</p>' +
      '<h2 id="pf-coach-title">' + esc(c.title) + '</h2>' +
      '<p>' + esc(c.body) + '</p>' +
      '<button type="button" class="pf-linkbtn" ' + coachAction + '>' + esc(c.action) + ' ' + icon('chevronRight') + '</button>' +
    '</section>';

    const recoveryHtml = !readyAvailable && !checkinDone ? '' : '<section class="pf-recovery-details pf-recovery-details--b1" aria-labelledby="pf-recovery-details-title">' +
      '<div class="pf-recovery-details__head"><h2 id="pf-recovery-details-title">Recovery details</h2><button type="button" class="pf-linkbtn" data-pf-nav="recovery">Recovery ' + icon('chevronRight') + '</button></div>' +
      '<div class="pf-recovery-details__grid">' +
        '<div><span>HRV</span><strong>' + (ready ? ready.hrv + ' ms' : '—') + '</strong></div>' +
        '<div><span>Resting HR</span><strong>' + (ready ? ready.rhr + ' bpm' : '—') + '</strong></div>' +
        '<div><span>Sleep</span><strong>' + (ready ? esc(ready.sleep) : '—') + '</strong></div>' +
        '<div><span>Training load</span><strong>' + (ready ? ready.load + '%' : '—') + '</strong></div>' +
      '</div>' +
      '<div class="pf-recovery-details__links"><button type="button" class="pf-textbtn" data-pf-nav="recovery">' + icon('heartPulse') + 'Open recovery</button><button type="button" class="pf-textbtn" data-pf-nav="checkin">' + icon('edit') + 'Daily check-in' + (checkinDone ? ' · logged' : '') + '</button></div>' +
    '</section>';

    let perfHtml = '';
    if (sc.performance) {
      const p = sc.performance;
      const metricDefs = {
        volume: { label: 'Strength volume', value: p.volume, note: p.volumeDelta, spark: p.volume === '—' ? [0, 0, 0, 0] : [15.8, 16.4, 17.2, 18.6], cls: 'pf-c-strength' },
        sessions: { label: 'Sessions', value: p.sessions, note: p.sessionsNote, spark: p.sessions === '0 / 2' ? [0, 0, 0, 0] : [4, 4, 3, 4], cls: 'pf-c-strength' },
        running: { label: 'Running', value: p.running, note: p.runningDelta, spark: p.running === '—' ? [0, 0, 0, 0] : [16.2, 17.6, 18.0, 18.4], cls: 'pf-c-running' },
        load: { label: 'Training load', value: p.load, note: p.loadNote, spark: p.load === '—' ? [0, 0, 0, 0] : [62, 70, 74, 68], cls: 'pf-c-conditioning' },
        readiness: { label: 'Avg readiness', value: ready ? String(ready.score) : '—', note: ready ? ready.label : 'No data', spark: ready ? ready.trend : [0, 0, 0, 0], cls: 'pf-c-recovery' },
        bodyweight: { label: 'Bodyweight', value: '80.6 kg', note: '−0.3 kg · 4 weeks', spark: [81.4, 81.0, 80.8, 80.6], cls: 'pf-c-accent' },
      };
      const chosen = (homePrefs.metrics && homePrefs.metrics.length ? homePrefs.metrics : PF.DEFAULT_PREFS.home.metrics).map((id) => [id, metricDefs[id]]).filter((x) => x[1]);
      perfHtml = '<section class="pf-card pf-perf pf-perf--b1" aria-labelledby="pf-perf-title">' +
        '<div class="pf-card__head"><div><h2 id="pf-perf-title">Performance</h2><p class="pf-card__sub">' + (sc.returning ? 'Last 4 weeks before your break' : 'Latest 4 weeks') + '</p></div><button type="button" class="pf-linkbtn" data-pf-nav="progress">Progress ' + icon('chevronRight') + '</button></div>' +
        '<div class="pf-perf-grid">' + chosen.map(([id, m]) => '<button type="button" class="pf-perf-item" data-pf-action="progress-metric" data-metric="' + id + '"><span>' + esc(m.label) + '</span><strong>' + esc(m.value) + '</strong><small>' + esc(m.note) + '</small>' + PF.sparkline(m.spark, { className: 'pf-spark ' + m.cls, label: m.label + ' trend' }) + '</button>').join('') + '</div>' +
      '</section>';
    } else {
      perfHtml = '<section class="pf-card pf-perf pf-perf--b1" aria-labelledby="pf-perf-title"><div class="pf-card__head"><h2 id="pf-perf-title">Performance</h2></div>' + PF.emptyState({ icon: 'chart', title: 'No training history yet', body: 'Complete a workout to see measured performance trends here. Nothing is estimated yet.', action: '<button type="button" class="pf-btn pf-btn--tonal" data-pf-nav="train">Start a workout</button>' }, ui) + '</section>';
    }

    const recentRows = (sc.recent || []).slice(0, 3).map((r) => {
      const dis = PF.disc(r.discipline);
      return '<li class="pf-recent-row"><span class="pf-disc-icon ' + dis.cls + '">' + icon(dis.icon) + '</span><div class="pf-recent-row__main"><strong>' + esc(r.title) + (r.pr ? ' <span class="pf-prbadge">' + icon('award') + (r.prLabel ? esc(r.prLabel) : 'PR') + '</span>' : '') + '</strong><small>' + esc(r.dateLabel) + ' · ' + r.stats.map((st) => esc(st.value)).join(' · ') + '</small></div>' + (r.status === 'Missed' ? PF.chip('Missed', 'pf-chip--warning', 'alert') : '<span class="pf-recent-row__chev">' + icon('chevronRight') + '</span>') + '</li>';
    }).join('');
    const recordRows = (sc.records || []).slice(0, 2).map((r) => '<li class="pf-record-row"><span class="pf-record-icon">' + icon('award') + '</span><div><strong>' + esc(r.exercise) + '</strong><small>' + esc(r.best) + (r.est ? ' · est. 1RM ' + esc(r.est) : '') + '</small></div><em>' + esc(r.date) + '</em></li>').join('');
    const recentHtml = '<section class="pf-card pf-recent pf-recent--b1" aria-labelledby="pf-recent-title">' +
      '<div class="pf-card__head"><h2 id="pf-recent-title">Recent activity</h2><button type="button" class="pf-linkbtn" data-pf-nav="history">History ' + icon('chevronRight') + '</button></div>' +
      (recentRows ? '<ul class="pf-recent-list">' + recentRows + '</ul>' : '<p class="pf-card__empty">No activity logged yet. Completed sessions will appear here.</p>') +
      (recordRows ? '<div class="pf-subsection"><div class="pf-subsection__head"><span>Recent records</span><button type="button" class="pf-linkbtn" data-pf-nav="progress">Progress ' + icon('chevronRight') + '</button></div><ul class="pf-record-list">' + recordRows + '</ul></div>' : '') +
    '</section>';

    const blocks = { week: weekHtml, coaching: coachHtml, recovery: recoveryHtml, performance: perfHtml, recent: recentHtml };
    const optionalHtml = order.map((id) => blocks[id] || '').join('');

    return '<div class="pf-page pf-home pf-home--b1">' +
      '<header class="pf-home-head pf-home-head--b1"><div class="pf-home-head__text"><p class="pf-eyebrow pf-home-date">' + esc(sc.dateLabel) + '</p><h1>' + greeting + '</h1></div></header>' +
      (hasActive ? homeActiveCard(ui, ui.mem.active) : '') +
      readinessHtml +
      todayHtml +
      '<div class="pf-home-blocks">' + optionalHtml + '</div>' +
      '<footer class="pf-home-foot"><span>Synthetic prototype data · local only</span><button type="button" class="pf-linkbtn" data-pf-nav="home-customise">' + icon('sliders') + 'Customise Home</button></footer>' +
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
  PF.ACTIONS['resume-workout'] = function (ui) { ui.navigate('active'); };
  PF.ACTIONS['active-discard-home'] = function (ui) {
    PF.openDialog(ui, { title: 'Discard active workout draft?', message: 'Logged sets from this in-progress session will be removed from this device. Planned sessions are unchanged. This cannot be undone.', confirmLabel: 'Discard draft', cancelLabel: 'Keep draft', tone: 'danger', icon: 'trash', onConfirm: () => { ui.mem.active = null; ui.draw(); PF.toast(ui, 'Workout draft discarded', 'danger'); } });
  };
  PF.ACTIONS['preview-today'] = function (ui) {
    const today = ui.scenario.today;
    const rows = (today.exercises || []).map((ex) => '<li class="pf-sheet-ex"><div><strong>' + esc(ex.name) + '</strong><small>' + ex.setsTarget + ' × ' + ex.repsTarget + ' @ RIR ' + ex.rir + ' · last ' + esc(ex.previousLabel || '') + '</small></div><span>' + ex.suggested + ' kg</span></li>').join('');
    PF.openSheet(ui, {
      eyebrow: (today.time ? 'Today · ' + today.time : 'Today') + ' · ' + today.kicker, title: today.title,
      body: '<p>' + esc(today.intro) + '</p>' + (rows ? '<ul class="pf-sheet-exlist">' + rows + '</ul>' : '') + '<p class="pf-footnote">' + esc(today.duration || '') + (today.sets ? ' · ' + today.sets + ' working sets' : '') + '</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' + (today.restDay || today.completed || today.empty ? '' : '<button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-today" data-kind="' + esc(today.discipline) + '">' + icon('play') + 'Start workout</button>'),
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
      bodyweight: !!ex.bodyweight, bodyweightMode: ex.bodyweightMode || 'added', unilateral: !!ex.unilateral,
      supersetRole: ex.supersetRole || '', timed: !!ex.timed, unit: ex.unit || '',
      dropSetIndex: ex.dropSetIndex == null ? null : ex.dropSetIndex, dropWeight: ex.dropWeight == null ? null : ex.dropWeight, dropReps: ex.dropReps || null,
      amrapIndex: ex.amrapIndex == null ? null : ex.amrapIndex, tempo: ex.tempo || '',
      setsTarget: ex.setsTarget || 3, repsTarget: ex.repsTarget || 5, rir: ex.rir == null ? 2 : ex.rir,
      rest: ex.restSeconds || ex.rest || 120, suggested: ex.suggested == null ? 0 : ex.suggested,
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
    if (['normal', 'paused', 'completed', 'edited', 'focus', 'tempo'].includes(scenario)) {
      baseDefs.forEach((d, i) => {
        d.effortMode = 'rir';
        if (i === 0) d.warmup = d.warmup || [{ label: 'Warm-up', weight: Math.round((d.suggested || 40) * 0.5), reps: 8, done: true }];
        if (scenario === 'tempo') d.tempo = i === 0 ? '3-1-1' : '2-0-1';
      });
      return baseDefs;
    }
    if (scenario === 'long' || scenario === 'long12') {
      const extras = [
        cloneDef({ name: 'Incline Dumbbell Press', short: 'Incline Press', setsTarget: 4, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 30, previous: 30, previousLabel: '30 kg × 10 × 3', muscle: 'Chest · Shoulders' }, {}),
        cloneDef({ name: 'Lateral Raise', short: 'Lateral Raise', setsTarget: 3, repsTarget: 12, rir: 2, restSeconds: 60, suggested: 12, previous: 12, previousLabel: '12 kg × 12 × 3', muscle: 'Shoulders' }, {}),
        cloneDef({ name: 'Cable Triceps Pushdown', short: 'Triceps Pushdown', setsTarget: 3, repsTarget: 12, rir: 2, restSeconds: 60, suggested: 25, previous: 25, previousLabel: '25 kg × 12 × 3', muscle: 'Triceps' }, {}),
        cloneDef({ name: 'Pull-up', short: 'Pull-up', setsTarget: 3, repsTarget: 8, rir: 2, restSeconds: 120, suggested: 0, previous: 0, previousLabel: '8 reps · bodyweight', muscle: 'Back · Biceps', bodyweight: true }, {}),
        cloneDef({ name: 'Walking Lunge', short: 'Walking Lunge', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 22.5, previous: 22.5, previousLabel: '22.5 kg × 10 × 3', muscle: 'Quadriceps · Glutes', unilateral: true }, {}),
      ];
      if (scenario === 'long12') {
        extras.push(
          cloneDef({ name: 'Single-Arm Dumbbell Row with Bench Support', short: 'Supported Single-Arm Row', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 32, previous: 30, previousLabel: '30 kg × 10 each side', muscle: 'Back · Biceps', unilateral: true }, {}),
          cloneDef({ name: 'Romanian Deadlift with Pause', short: 'Paused Romanian Deadlift', setsTarget: 3, repsTarget: 8, rir: 2, restSeconds: 90, suggested: 72.5, previous: 70, previousLabel: '70 kg × 8 × 3', muscle: 'Hamstrings · Glutes', tempo: '2-0-2' }, {}),
          cloneDef({ name: 'Face Pull with External Rotation', short: 'Face Pull', setsTarget: 3, repsTarget: 15, rir: 2, restSeconds: 60, suggested: 22.5, previous: 22.5, previousLabel: '22.5 kg × 15 × 3', muscle: 'Rear delts · Rotator cuff' }, {}),
          cloneDef({ name: 'Single-Leg Standing Calf Raise', short: 'Single-Leg Calf Raise', setsTarget: 3, repsTarget: 12, rir: 2, restSeconds: 60, suggested: 12, previous: 12, previousLabel: '12 kg × 12 each side', muscle: 'Calves', unilateral: true }, {}),
        );
      }
      const defs = baseDefs.map((d, i) => Object.assign({}, d, { setsTarget: i === 0 ? 5 : i === 1 ? 4 : 4, warmup: i === 0 ? [{ label: 'Warm-up', weight: 40, reps: 8, done: true }] : null }));
      return defs.concat(extras);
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
        cloneDef({ name: 'Single-Arm Dumbbell Row', short: '1-Arm Row', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 90, suggested: 32, previous: 30, previousLabel: '30 kg × 10 each side', muscle: 'Back · Biceps', unilateral: true, setup: 'Support one hand on the bench and keep the spine neutral.', cues: ['Pull the dumbbell toward the hip.', 'Keep the torso square to the floor.'], coach: 'Complete each side independently; rest after both sides are done. Keep the same load on each side.' }, {}),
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
    if (scenario === 'assisted') {
      return [
        cloneDef({ name: 'Assisted Pull-up', short: 'Assisted Pull-up', setsTarget: 3, repsTarget: 6, rir: 2, restSeconds: 120, suggested: 15, previous: 20, previousLabel: 'Assisted −20 kg × 6 × 3', muscle: 'Back · Biceps', bodyweight: true, bodyweightMode: 'assisted', coach: 'Lower assistance over time; stop with 2 reps in reserve.' }, {}),
        cloneDef({ name: 'Push-up', short: 'Push-up', setsTarget: 3, repsTarget: 10, rir: 2, restSeconds: 75, suggested: 0, previous: 0, previousLabel: '10 reps · bodyweight', muscle: 'Chest · Triceps', bodyweight: true }, {}),
      ];
    }
    if (scenario === 'timed') {
      return [
        cloneDef({ name: 'Hollow Body Hold', short: 'Hollow Hold', setsTarget: 3, repsTarget: 45, rir: 2, restSeconds: 60, suggested: 0, previous: 0, previousLabel: '45 s × 3', muscle: 'Core', bodyweight: true, timed: true, unit: 'sec', setup: 'Lower back stays pressed toward the floor.', cues: ['Lift shoulders and legs just off the floor.', 'Exhale as you reach long.'], coach: 'Keep breathing steadily; stop the hold when the lower back lifts.' }, {}),
        cloneDef({ name: 'Side Plank', short: 'Side Plank', setsTarget: 3, repsTarget: 30, rir: 2, restSeconds: 45, suggested: 0, previous: 0, previousLabel: '30 s each side × 3', muscle: 'Core · Obliques', bodyweight: true, timed: true, unit: 'sec', unilateral: true }, {}),
      ];
    }
    if (scenario === 'rpe') {
      return baseDefs.map((d, i) => Object.assign({}, d, { effortMode: i === 0 ? 'rpe' : i === 1 ? 'optional' : 'rir', rir: i === 0 ? 8 : d.rir, warmup: i === 0 ? [{ label: 'Warm-up', weight: 40, reps: 8, done: true }] : null }));
    }
    if (scenario === 'drop') {
      return baseDefs.map((d, i) => {
        if (i !== 0) return d;
        const w = Math.max(0, Math.round((d.suggested || 60) * 0.8 * 2) / 2);
        return cloneDef(d, { setsTarget: 4, dropSetIndex: 3, dropWeight: w, dropReps: 10, rir: 2, warmup: [{ label: 'Warm-up', weight: 40, reps: 8, done: true }] });
      });
    }
    if (scenario === 'amrap') {
      return baseDefs.map((d, i) => i === 0 ? cloneDef(d, { amrapIndex: d.setsTarget - 1, rir: 1, warmup: [{ label: 'Warm-up', weight: 40, reps: 8, done: true }] }) : d);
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
  function activeSetComplete(ex, set) {
    if (!set) return false;
    if (ex.def.unilateral) return !!(set.sidesDone && set.sidesDone.L && set.sidesDone.R);
    return true;
  }
  function activePendingSide(ex, idx) {
    const set = ex.logged[idx];
    if (!set || !set.sidesDone) return 'L';
    if (!set.sidesDone.L) return 'L';
    if (!set.sidesDone.R) return 'R';
    return 'L';
  }
  function activeLoggedCount(ex) { return ex.logged.filter((set) => activeSetComplete(ex, set)).length; }
  function activeSyncCount(ex) { ex.completed = activeLoggedCount(ex); return ex.completed; }
  function activeNextSetIndex(ex, from) {
    for (let i = from; i < ex.def.setsTarget; i += 1) {
      if (!activeSetComplete(ex, ex.logged[i]) && !ex.skipped.includes(i)) return i;
    }
    return ex.def.setsTarget;
  }
  function activeCurrentSetIndex(ex) { return activeNextSetIndex(ex, 0); }
  function activeExerciseComplete(ex) { return activeNextSetIndex(ex, 0) >= ex.def.setsTarget; }
  function activeAllDone(act) { return act.exercises.every((ex) => activeExerciseComplete(ex)); }
  function activeTotalCompleted(act) { return act.exercises.reduce((s, ex) => s + activeLoggedCount(ex), 0); }
  function activeVolume(act) {
    return act.exercises.reduce((sum, ex) => sum + ex.logged.reduce((s, set) => {
      if (!set) return s;
      if (ex.def.timed) return s;
      if (ex.def.bodyweight && ex.def.bodyweightMode === 'assisted') return s;
      if (set.sides) {
        const done = set.sidesDone || { L: true, R: true };
        if (done.L) s += (set.sides.lw || 0) * (set.sides.lr || 0);
        if (done.R) s += (set.sides.rw || 0) * (set.sides.rr || 0);
        return s;
      }
      return s + (set.w || 0) * (set.r || 0);
    }, 0), 0);
  }
  function activeNextIncomplete(act, from) {
    const cur = act.exercises[from];
    if (cur && cur.def.group && cur.def.group.startsWith('Superset')) {
      for (let step = 1; step <= act.exercises.length; step += 1) {
        const idx = (from + step) % act.exercises.length;
        if (act.exercises[idx].def.group === cur.def.group && !activeExerciseComplete(act.exercises[idx])) return idx;
      }
    }
    for (let step = 1; step <= act.exercises.length; step += 1) {
      const idx = (from + step) % act.exercises.length;
      if (!activeExerciseComplete(act.exercises[idx])) return idx;
    }
    return from;
  }
  function weightDisplay(def, weight, reps) {
    if (def.timed) return reps + ' s';
    if (def.bodyweight && def.bodyweightMode === 'assisted') return 'BW − ' + weight + ' kg';
    if (def.bodyweight) return Number(weight) ? 'BW + ' + weight + ' kg' : 'BW';
    return weight + ' kg';
  }
  function suggestedPair(def, idx) {
    const isDrop = def.dropSetIndex === idx;
    const isAmrap = def.amrapIndex === idx;
    const w = isDrop && def.dropWeight != null ? def.dropWeight : def.suggested;
    const r = isDrop && def.dropReps != null ? def.dropReps : def.repsTarget;
    return { w, r, isDrop, isAmrap, text: weightDisplay(def, w, r) + ' × ' + (def.timed ? r + ' s' : r + (isAmrap ? '+' : '')) };
  }
  function makeLoggedSet(def, opts) {
    const o = opts || {};
    const effort = o.effort === undefined ? effortDefault(def) : o.effort;
    if (def.unilateral) {
      const easy = o.values || { lw: def.suggested, lr: def.repsTarget, rw: def.suggested, rr: def.repsTarget };
      return { w: 0, r: 0, effort, sides: { lw: easy.lw, lr: easy.lr, rw: easy.rw, rr: easy.rr }, sidesDone: o.sidesDone || { L: true, R: true }, drop: !!o.drop, amrap: !!o.amrap, timed: !!def.timed, edited: !!o.edited };
    }
    return { w: o.w == null ? (def.timed ? 0 : def.suggested) : o.w, r: o.r == null ? def.repsTarget : o.r, effort, drop: !!o.drop, amrap: !!o.amrap, timed: !!def.timed, edited: !!o.edited };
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
        for (let i = 0; i < ex.def.setsTarget; i += 1) ex.logged[i] = makeLoggedSet(ex.def, { w: ex.def.suggested, r: ex.def.repsTarget });
        activeSyncCount(ex);
      });
      state.elapsed = 3312; state.rest = 0; state.resting = false; state.finished = true; state.pr = true;
    } else if (scenario === 'edited') {
      first.logged[0] = makeLoggedSet(first.def, { edited: true });
      activeSyncCount(first); first.edited = [0]; if (first.def.setsTarget > 1) first.skipped = [1];
      state.rest = 114; state.resting = true;
    } else if (scenario === 'paused') {
      state.paused = true; state.resting = false; state.rest = 0;
    } else if (scenario === 'unilateral') {
      first.logged[0] = makeLoggedSet(first.def, { sidesDone: { L: true, R: false } });
      activeSyncCount(first);
      state.rest = 0; state.resting = false;
    } else if (scenario === 'drop') {
      for (let i = 0; i < Math.min(3, first.def.setsTarget - 1); i += 1) first.logged[i] = makeLoggedSet(first.def, { w: first.def.suggested, r: first.def.repsTarget });
      activeSyncCount(first);
      const dropIdx = activeCurrentSetIndex(first);
      if (dropIdx < first.def.setsTarget && first.def.dropWeight != null) { first.weight = first.def.dropWeight; first.reps = first.def.dropReps || 10; }
      state.rest = 90; state.resting = true;
    } else if (scenario === 'amrap') {
      const idx = first.def.amrapIndex == null ? first.def.setsTarget - 1 : first.def.amrapIndex;
      for (let i = 0; i < idx; i += 1) first.logged[i] = makeLoggedSet(first.def, { w: first.def.suggested, r: first.def.repsTarget });
      activeSyncCount(first); first.reps = first.def.repsTarget;
      state.rest = 60; state.resting = true;
    } else if (scenario === 'assisted') {
      first.logged[0] = makeLoggedSet(first.def, { w: first.def.previous, r: first.def.repsTarget });
      activeSyncCount(first); first.weight = first.def.suggested; first.reps = first.def.repsTarget;
      state.rest = 102; state.resting = true;
    } else if (scenario === 'timed') {
      first.logged[0] = makeLoggedSet(first.def, { w: 0, r: first.def.repsTarget });
      activeSyncCount(first); first.reps = first.def.repsTarget;
      state.rest = 60; state.resting = true;
    } else {
      if (first.def.unilateral) first.logged[0] = makeLoggedSet(first.def, { w: first.def.suggested, r: first.def.repsTarget });
      else first.logged[0] = makeLoggedSet(first.def, { w: first.def.suggested, r: first.def.repsTarget });
      activeSyncCount(first);
      state.rest = 102; state.resting = true;
    }
    const cur = exercises[state.activeIndex];
    state.restTotal = cur.def.rest;
    if (scenario !== 'paused' && scenario !== 'completed' && scenario !== 'unilateral') state.rest = state.rest || 102;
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
  function activeUpdateLogDetail(ui) {
    const act = ui.mem.active;
    if (!act) return;
    const ex = act.exercises[act.activeIndex];
    const idx = activeCurrentSetIndex(ex);
    const btn = ui.app.querySelector('[data-pf-action="active-log"] .pf-logbtn__detail');
    if (!btn) return;
    const def = ex.def;
    const effort = effortShort(def.effortMode, ex.effort);
    if (def.timed) { btn.textContent = ex.reps + ' s · ' + effort; return; }
    if (def.unilateral) {
      const side = activePendingSide(ex, idx);
      btn.textContent = side === 'L' ? ex.leftWeight + ' kg × ' + ex.leftReps + ' · ' + effort + ' (Left)' : ex.rightWeight + ' kg × ' + ex.rightReps + ' · ' + effort + ' (Right)';
      return;
    }
    if (def.bodyweight && def.bodyweightMode === 'assisted') { btn.textContent = 'BW − ' + ex.weight + ' kg × ' + ex.reps + ' · ' + effort; return; }
    if (def.bodyweight) { btn.textContent = weightDisplay(def, ex.weight, ex.reps) + ' × ' + ex.reps + ' · ' + effort; return; }
    btn.textContent = ex.weight + ' kg × ' + ex.reps + ' · ' + effort;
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
  function activeUndoSnapshot(act) {
    return JSON.parse(JSON.stringify({ activeIndex: act.activeIndex, exercises: act.exercises, rest: act.rest, restTotal: act.restTotal, resting: act.resting, elapsed: act.elapsed }));
  }
  function applyUndoSnapshot(ui, snapshot) {
    const act = ui.mem.active;
    if (!act || !snapshot) return;
    act.activeIndex = snapshot.activeIndex;
    act.exercises = snapshot.exercises;
    act.rest = snapshot.rest; act.restTotal = snapshot.restTotal; act.resting = snapshot.resting;
    act.elapsed = snapshot.elapsed;
  }
  function activeToastUndo(ui, message, snapshot) {
    PF.toast(ui, message, 'success', { label: 'Undo', onSelect: () => { applyUndoSnapshot(ui, snapshot); ui.draw('[data-pf-action="active-log"], [data-pf-action="edit-set"]'); PF.toast(ui, 'Change undone'); } });
  }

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
    const exComplete = activeExerciseComplete(ex);
    const nextIncompleteIdx = !allDone ? activeNextIncomplete(act, act.activeIndex) : act.activeIndex;
    const pendingSide = def.unilateral ? activePendingSide(ex, currentSetIdx) : null;
    const curPair = suggestedPair(def, currentSetIdx);
    const isTimed = !!def.timed;

    let fields;
    if (isTimed) {
      fields = '<div class="pf-setfields pf-setfields--single">' +
        '<label class="pf-bigfield"><span class="pf-bigfield__label">Duration</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="numeric" step="1" min="0" value="' + ex.reps + '" data-pf-input="active-input" data-field="reps" aria-label="Hold duration in seconds"><small>sec</small></span></label>' +
      '</div>';
    } else if (def.unilateral) {
      fields = '<div class="pf-unilateral-grid">' +
        [['Left', 'leftWeight', 'leftReps', 'L'], ['Right', 'rightWeight', 'rightReps', 'R']].map(([side, wKey, rKey, code]) => {
          const partialSet = ex.logged[currentSetIdx];
          const state = partialSet && partialSet.sidesDone && def.unilateral ? (partialSet.sidesDone[code] ? 'Done' : (pendingSide === code ? 'Next' : 'Pending')) : (pendingSide === code ? 'Next' : '');
          return '<fieldset class="pf-sidegroup' + (pendingSide === code ? ' is-next' : '') + (partialSet && partialSet.sidesDone && partialSet.sidesDone[code] ? ' is-done' : '') + '"><legend>' + side + (state ? ' <span class="pf-side-state">' + state + '</span>' : '') + '</legend>' +
            '<div class="pf-setfields">' +
              '<label class="pf-bigfield"><span class="pf-bigfield__label">Weight</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="decimal" step="0.5" min="0" value="' + ex[wKey] + '" data-pf-input="active-input" data-field="' + wKey + '" aria-label="' + side + ' weight in kilograms"><small>kg</small></span></label>' +
              '<label class="pf-bigfield"><span class="pf-bigfield__label">Reps</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="numeric" step="1" min="0" value="' + ex[rKey] + '" data-pf-input="active-input" data-field="' + rKey + '" aria-label="' + side + ' repetitions"><small>reps</small></span></label>' +
            '</div>' +
          '</fieldset>';
        }).join('') +
      '</div>';
    } else {
      const weightLabel = def.bodyweight ? (def.bodyweightMode === 'assisted' ? 'Assist' : 'Added load') : 'Weight';
      const weightUnit = 'kg';
      const repsLabel = curPair.isAmrap ? 'Reps · AMRAP' : (def.unit === 'sec' ? 'Seconds' : 'Reps');
      const flag = curPair.isDrop ? ' <span class="pf-fieldflag">Drop</span>' : curPair.isAmrap ? ' <span class="pf-fieldflag">AMRAP</span>' : '';
      fields = '<div class="pf-setfields">' +
        '<label class="pf-bigfield"><span class="pf-bigfield__label">' + weightLabel + (curPair.isDrop ? ' <span class="pf-fieldflag">Drop</span>' : '') + '</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="decimal" step="0.5" min="0" value="' + ex.weight + '" data-pf-input="active-input" data-field="weight" aria-label="' + weightLabel + ' in kilograms"><small>' + weightUnit + '</small></span></label>' +
        '<span class="pf-setfields__divider" aria-hidden="true"></span>' +
        '<label class="pf-bigfield"><span class="pf-bigfield__label">' + repsLabel + '</span><span class="pf-bigfield__line"><input class="pf-biginput" type="number" inputmode="numeric" step="1" min="0" value="' + ex.reps + '" data-pf-input="active-input" data-field="reps" aria-label="Repetitions"><small>reps</small></span></label>' +
      '</div>';
    }

    let prevCompleteIdx = -1;
    for (let i = Math.min(currentSetIdx, def.setsTarget) - 1; i >= 0; i -= 1) {
      if (activeSetComplete(ex, ex.logged[i])) { prevCompleteIdx = i; break; }
    }
    const tools = '<div class="pf-form-tools">' +
      (prevCompleteIdx >= 0 && !curPair.isDrop ? '<button type="button" class="pf-textbtn" data-pf-action="repeat-previous-set">' + icon('reset') + 'Repeat set ' + (prevCompleteIdx + 1) + '</button>' : '') +
      (!isTimed ? '<button type="button" class="pf-textbtn" data-pf-action="plate-calc-open">' + icon('sliders') + 'Plates</button>' : '') +
      '<button type="button" class="pf-textbtn" data-pf-action="exercise-note-open">' + icon('edit') + (ex.note ? 'Edit exercise note' : 'Exercise note') + '</button>' +
    '</div>';
    const targetCompacts = '<p class="pf-target-compact">Prev ' + esc(def.previousLabel || '—') + ' · Target ' + esc(curPair.text) + ' · ' + esc(effortMode === 'rpe' ? 'RPE ' + effortDefault(def) : effortMode === 'optional' ? 'Effort optional' : 'RIR ' + def.rir) + '</p>';
    const form = allDone ? '<div class="pf-active-complete"><span class="pf-complete-icon">' + icon('checkCircle') + '</span><div><h3>All working sets logged</h3><p>Review your session or keep editing before finishing.</p></div><button type="button" class="pf-btn pf-btn--primary" data-pf-action="finish-workout">' + icon('check') + 'Finish &amp; review</button></div>' :
      exComplete ? '<div class="pf-active-complete"><span class="pf-complete-icon">' + icon('checkCircle') + '</span><div><h3>Exercise complete</h3><p>' + esc(def.short) + ' is complete. Continue or edit a logged set below.</p></div><button type="button" class="pf-btn pf-btn--primary" data-pf-action="active-ex" data-index="' + nextIncompleteIdx + '">' + icon('chevronRight') + 'Next exercise</button></div>' :
      '<form class="pf-setform" data-pf-submit="active-log" novalidate>' +
        fields +
        tools +
        '<div class="pf-effort">' +
          '<div class="pf-effort__head"><span class="pf-effort__label">' + (effortMode === 'rpe' ? 'RPE' : effortMode === 'optional' ? 'Effort · optional' : 'RIR') + '</span><small>' + esc(effortLabel) + '</small></div>' +
          '<div class="pf-effort__opts pf-effort__opts--' + (effortMode === 'optional' ? 'six' : 'five') + '" role="group" aria-label="' + (effortMode === 'rpe' ? 'RPE' : 'RIR') + '">' + effortBtns + '</div>' +
        '</div>' +
        '<button type="submit" class="pf-logbtn" data-pf-action="active-log">' +
          '<span class="pf-logbtn__main">' + icon('check') + (curPair.isDrop ? 'Log drop set ' : curPair.isAmrap ? 'Log AMRAP set ' : 'Log set ') + (currentSetIdx + 1) + (def.unilateral ? ' · ' + (pendingSide === 'L' ? 'Left' : 'Right') : '') + '</span>' +
          '<span class="pf-logbtn__detail">' + esc(isTimed ? ex.reps + ' s · ' + effortShort(effortMode, ex.effort) : def.unilateral ? (pendingSide === 'L' ? ex.leftWeight + ' kg × ' + ex.leftReps : ex.rightWeight + ' kg × ' + ex.rightReps) + ' · ' + effortShort(effortMode, ex.effort) : def.bodyweight && def.bodyweightMode === 'assisted' ? 'BW − ' + ex.weight + ' kg × ' + ex.reps + ' · ' + effortShort(effortMode, ex.effort) : weightDisplay(def, ex.weight, ex.reps) + ' × ' + ex.reps + ' · ' + effortShort(effortMode, ex.effort)) + '</span>' +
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
      const loggedSet = ex.logged[i];
      const complete = activeSetComplete(ex, loggedSet);
      const partial = !!loggedSet && !complete;
      const isSkipped = !loggedSet && ex.skipped.includes(i);
      const isCurrent = i === currentSetIdx && !allDone;
      const isNext = !complete && !partial && !isSkipped && i === nextSetIdx && !allDone && !isCurrent;
      const pair = suggestedPair(def, i);
      const flag = pair.isDrop ? ' <span class="pf-fieldflag">Drop</span>' : pair.isAmrap ? ' <span class="pf-fieldflag">AMRAP</span>' : '';
      if (complete) {
        const set = loggedSet;
        const edited = set.edited || ex.edited.includes(i);
        let weight, reps;
        if (def.unilateral && set.sides) {
          weight = set.sides.lw + ' / ' + set.sides.rw + ' kg';
          reps = set.sides.lr + ' / ' + set.sides.rr;
        } else if (def.timed) {
          weight = '—';
          reps = set.r + ' s';
        } else {
          weight = weightDisplay(def, set.w, set.r);
          reps = String(set.r) + (set.amrap ? '+' : '');
        }
        ledgerRows += '<tr class="pf-setrow pf-setrow--done"><th scope="row">' + (i + 1) + '</th><td>' + esc(weight) + '</td><td>' + esc(reps) + '</td><td>' + esc(effortShort(def.effortMode, set.effort)) + '</td><td><button type="button" class="pf-setstatus pf-setstatus--done" data-pf-action="edit-set" data-index="' + i + '" aria-label="Edit set ' + (i + 1) + '">' + icon('check') + (set.drop ? 'Drop' : set.amrap ? 'AMRAP' : edited ? 'Edited' : 'Done') + icon('edit') + '</button></td></tr>';
      } else if (partial) {
        const set = loggedSet;
        const doneSide = set.sidesDone && set.sidesDone.L ? 'Left done' : 'Right done';
        const lw = set.sides ? set.sides.lw : ex.leftWeight, rw = set.sides ? set.sides.rw : ex.rightWeight;
        const lr = set.sides ? set.sides.lr : ex.leftReps, rr = set.sides ? set.sides.rr : ex.rightReps;
        ledgerRows += '<tr class="pf-setrow pf-setrow--current"><th scope="row">' + (i + 1) + '</th><td>' + (set.sidesDone && set.sidesDone.L ? lw + ' / — kg' : '— / ' + rw + ' kg') + '</td><td>' + (set.sidesDone && set.sidesDone.L ? lr + ' / —' : '— / ' + rr) + '</td><td>' + esc(effortShort(def.effortMode, set.effort)) + '</td><td><button type="button" class="pf-setstatus pf-setstatus--done" data-pf-action="edit-set" data-index="' + i + '" aria-label="Edit set ' + (i + 1) + '">' + icon('check') + doneSide + icon('edit') + '</button></td></tr>';
      } else if (isSkipped) {
        ledgerRows += '<tr class="pf-setrow pf-setrow--skipped"><th scope="row">' + (i + 1) + '</th><td>—</td><td>—</td><td>—</td><td><span class="pf-setstatus pf-setstatus--skipped">' + icon('skip') + 'Skipped</span></td></tr>';
      } else {
        const status = isCurrent ? 'Current' : isNext ? 'Next' : 'Planned';
        const statusCls = isCurrent ? 'current' : isNext ? 'next' : 'planned';
        const wText = isCurrent ? (def.timed ? '—' : weightDisplay(def, ex.weight, ex.reps)) : (def.timed ? '—' : weightDisplay(def, pair.w, pair.r));
        const rText = isCurrent ? (def.timed ? ex.reps + ' s' : ex.reps + (pair.isAmrap ? '+' : '')) : (def.timed ? pair.r + ' s' : String(pair.r) + (pair.isAmrap ? '+' : ''));
        const effortText = isCurrent ? effortShort(def.effortMode, ex.effort) : effortShort(def.effortMode, def.effortMode === 'optional' ? null : def.rir);
        ledgerRows += '<tr class="pf-setrow pf-setrow--' + statusCls + '"><th scope="row">' + (i + 1) + '</th><td>' + esc(wText) + (isCurrent && pair.isDrop ? flag : (isNext && pair.isDrop ? flag : '')) + '</td><td>' + esc(rText) + '</td><td>' + esc(effortText) + '</td><td><span class="pf-setstatus pf-setstatus--' + statusCls + '">' + status + '</span></td></tr>';
      }
    }

    const sideStats = '<aside class="pf-active-side" aria-label="Session summary">' +
      '<section class="pf-card pf-session-summary"><div class="pf-card__head"><div><h2>' + esc(ui.scenario.today.title === 'No workout planned yet' ? 'Workout' : ui.scenario.today.title) + '</h2></div><span class="pf-chip pf-chip--sm">' + esc(ui.scenario.today.kicker) + '</span></div>' +
        '<dl class="pf-summary-stats"><div><dt>Elapsed</dt><dd>' + PF.fmtTime(act.elapsed, true) + '</dd></div><div><dt>Working sets</dt><dd>' + totalDone + ' / ' + totalSets + '</dd></div><div><dt>Volume</dt><dd>' + Math.round(activeVolume(act)).toLocaleString('en-US') + ' kg</dd></div><div><dt>Current</dt><dd>' + esc(def.short) + '</dd></div></dl>' +
        '<div class="pf-progressline" role="progressbar" aria-label="Session progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>' +
      '</section>' +
      '<section class="pf-card pf-active-queue"><p class="pf-eyebrow">Exercise queue</p><ol>' + act.exercises.map((item, idx) => '<li' + (idx === act.activeIndex ? ' class="is-current"' : '') + (activeExerciseComplete(item) ? ' class="is-done"' : '') + '><span>' + String(idx + 1).padStart(2, '0') + '</span><div><strong>' + esc((item.def.supersetRole ? item.def.supersetRole + ' · ' : '') + item.def.short) + '</strong><small>' + item.def.setsTarget + ' × ' + item.def.repsTarget + (item.def.timed ? ' s' : '') + (item.def.bodyweight ? ' · bodyweight' : ' @ ' + item.def.suggested + ' kg') + '</small></div><em>' + activeLoggedCount(item) + '/' + item.def.setsTarget + '</em></li>').join('') + '</ol></section>' +
      '<section class="pf-card pf-active-note"><p class="pf-eyebrow">Session note</p><p>' + (act.notes ? esc(act.notes) : 'No note added yet.') + '</p></section>' +
    '</aside>';

    const content = '<div class="pf-active-page' + (isFocus ? ' is-focus-mode' : '') + (act.paused ? ' is-paused' : '') + '">' +
      '<header class="pf-activebar">' +
        '<div class="pf-activebar__row">' +
          '<button type="button" class="pf-iconbtn" data-pf-action="active-back" aria-label="Leave workout">' + icon('chevronLeft') + '</button>' +
          '<div class="pf-activebar__title"><strong>' + esc(ui.scenario.today.title === 'No workout planned yet' ? 'Strength workout' : ui.scenario.today.title) + '</strong><span>' + esc(ui.scenario.today.kicker) + '</span></div>' +
          '<div class="pf-activebar__actions">' +
            '<button type="button" class="pf-iconbtn pf-activebar__exercises" data-pf-action="active-exercises" aria-label="All exercises">' + icon('list') + '</button>' +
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
      (act.paused ? '<div class="pf-paused-banner" role="status">' + icon('pause') + '<div><strong>Session paused</strong><span>Elapsed time and rest are frozen. Logged sets are safe.</span></div><button type="button" class="pf-btn pf-btn--primary pf-btn--sm" data-pf-action="active-pause">' + icon('play') + 'Resume</button></div>' : '') +
      '<div class="pf-active-layout">' +
        '<div class="pf-exrail" role="group" aria-label="Exercises — ' + act.exercises.length + ' total">' + exerciseNav + '</div>' +
        '<main class="pf-logger" id="main-content">' +
          '<section class="pf-card pf-exercise-card" aria-labelledby="pf-ex-title">' +
            '<div class="pf-exhead">' +
              '<div><p class="pf-eyebrow">Exercise ' + (act.activeIndex + 1) + ' of ' + act.exercises.length + ' · ' + esc(def.muscle) + (def.group ? ' · ' + esc(def.group) : '') + '</p><h1 id="pf-ex-title">' + (def.supersetRole ? '<span class="pf-superset-tag">' + esc(def.supersetRole) + '</span> ' : '') + esc(def.name) + '</h1></div>' +
              '<div class="pf-exhead__actions"><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="exercise-info" aria-label="Exercise information">' + icon('infoCircle') + '</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="active-menu" aria-label="Exercise options">' + icon('more') + '</button></div>' +
            '</div>' +
            (def.tempo || curPair.isDrop || curPair.isAmrap || def.bodyweight || def.timed || def.group ? '<div class="pf-exflags">' +
              (def.tempo ? '<span class="pf-exflag">' + icon('timer') + 'Tempo ' + esc(def.tempo) + '</span>' : '') +
              (curPair.isDrop ? '<span class="pf-exflag">' + icon('arrowDown') + 'Drop set · ' + (def.dropReps || 10) + ' reps</span>' : '') +
              (curPair.isAmrap ? '<span class="pf-exflag">' + icon('trendUp') + 'AMRAP · min ' + def.repsTarget + '</span>' : '') +
              (def.bodyweight ? '<span class="pf-exflag">' + icon('body') + (def.bodyweightMode === 'assisted' ? 'Assisted bodyweight' : 'Bodyweight') + '</span>' : '') +
              (def.timed ? '<span class="pf-exflag">' + icon('timer') + 'Timed hold</span>' : '') +
              (def.group ? '<span class="pf-exflag">' + icon('swap') + 'Superset · rest ' + PF.fmtTime(def.rest) + '</span>' : '') +
            '</div>' : '') +
            (ex.note ? '<p class="pf-exnote">' + icon('edit') + esc(ex.note) + '</p>' : '') +
            '<div class="pf-target-row">' +
              '<div class="pf-target-item"><span>Previous</span><strong>' + esc(def.previousLabel || (def.previous + ' kg × ' + def.repsTarget)) + '</strong></div>' +
              '<div class="pf-target-item pf-target-item--suggest"><span>' + (curPair.isDrop ? 'Drop target' : curPair.isAmrap ? 'AMRAP target' : 'Suggested') + '</span><strong>' + esc(curPair.text) + '</strong></div>' +
            '</div>' + targetCompacts +
            form +
          '</section>' +
          '<section class="pf-card pf-ledger" aria-labelledby="pf-ledger-title">' +
            '<div class="pf-card__head"><div><h2 id="pf-ledger-title">Set history</h2><p class="pf-card__sub">' + activeLoggedCount(ex) + ' of ' + def.setsTarget + ' sets complete</p></div></div>' +
            '<div class="pf-table-wrap"><table class="pf-table pf-set-table"><caption class="pf-sr-only">' + esc(def.name) + ' sets for today</caption><thead><tr><th scope="col">Set</th><th scope="col">' + (def.timed ? 'Hold' : 'Weight') + '</th><th scope="col">' + (def.timed ? 'Time' : 'Reps') + '</th><th scope="col">Effort</th><th scope="col">Status</th></tr></thead><tbody>' + ledgerRows + '</tbody></table></div>' +
          '</section>' +
          '<details class="pf-notes"><summary><span>' + icon('spark') + 'Coach note &amp; cues</span>' + icon('chevronDown') + '</summary><div class="pf-notes__body"><blockquote>' + esc(def.coach) + '</blockquote><div class="pf-notes__cols"><div><p class="pf-eyebrow">Setup</p><p>' + esc(def.setup) + '</p></div><div><p class="pf-eyebrow">Cues</p><ul>' + def.cues.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul></div></div><p class="pf-notes__safety">' + icon('shield') + esc(def.safety) + '</p></div></details>' +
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
    const ex = ui.mem.active.exercises[ui.mem.active.activeIndex];
    const idx = activeCurrentSetIndex(ex);
    if (ex.def.dropSetIndex === idx && ex.def.dropWeight != null && !ex.logged[idx]) { ex.weight = ex.def.dropWeight; ex.reps = ex.def.dropReps || 10; }
    ui.draw('[data-pf-action="active-ex"].is-active');
    scrollActiveTabIntoView(ui);
  };
  PF.ACTIONS['active-input'] = function (ui, el) {
    const act = ui.mem.active;
    if (!act) return;
    const ex = act.exercises[act.activeIndex];
    ex[el.dataset.field] = el.value;
    activeUpdateLogDetail(ui);
  };
  PF.ACTIONS['active-effort'] = function (ui, el) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const raw = el.dataset.value;
    ex.effort = raw === 'null' ? null : Number(raw);
    ui.draw('[data-pf-action="active-effort"][data-value="' + raw + '"]');
  };
  PF.ACTIONS['repeat-previous-set'] = function (ui) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const idx = activeCurrentSetIndex(ex);
    let prev = -1;
    for (let i = Math.min(idx, ex.def.setsTarget) - 1; i >= 0; i -= 1) { if (activeSetComplete(ex, ex.logged[i])) { prev = i; break; } }
    if (prev < 0) return;
    const set = ex.logged[prev];
    if (ex.def.unilateral && set.sides) { ex.leftWeight = set.sides.lw; ex.leftReps = set.sides.lr; ex.rightWeight = set.sides.rw; ex.rightReps = set.sides.rr; }
    else if (ex.def.timed) { ex.reps = set.r; }
    else { ex.weight = set.w; ex.reps = set.r; }
    if (set.effort !== undefined) ex.effort = set.effort;
    ui.draw('[data-pf-action="repeat-previous-set"]');
    PF.toast(ui, 'Copied set ' + (prev + 1) + ' values');
  };
  PF.ACTIONS['active-log'] = function (ui, el, event) {
    if (event && event.detail > 1) return;
    const act = ui.mem.active;
    if (!act) return;
    const ex = act.exercises[act.activeIndex];
    if (activeExerciseComplete(ex)) return;
    const idx = activeCurrentSetIndex(ex);
    if (idx >= ex.def.setsTarget) return;
    const def = ex.def;
    const effortVal = ex.effort === null || ex.effort === 'null' ? null : Number(ex.effort);
    const snapshot = activeUndoSnapshot(act);
    const pair = suggestedPair(def, idx);
    let message = 'Set ' + (idx + 1) + ' logged';
    if (def.unilateral) {
      const side = activePendingSide(ex, idx);
      const set = ex.logged[idx] || { w: 0, r: 0, effort: effortVal, sides: { lw: Number(ex.leftWeight) || def.suggested, lr: Math.round(Number(ex.leftReps) || def.repsTarget), rw: Number(ex.rightWeight) || def.suggested, rr: Math.round(Number(ex.rightReps) || def.repsTarget) }, sidesDone: { L: false, R: false } };
      set.sidesDone = set.sidesDone || { L: false, R: false };
      if (side === 'L') { set.sides.lw = Math.max(0, Number(ex.leftWeight) || 0); set.sides.lr = Math.max(1, Math.round(Number(ex.leftReps) || def.repsTarget)); set.sidesDone.L = true; ex.leftWeight = set.sides.lw; ex.leftReps = set.sides.lr; }
      else { set.sides.rw = Math.max(0, Number(ex.rightWeight) || 0); set.sides.rr = Math.max(1, Math.round(Number(ex.rightReps) || def.repsTarget)); set.sidesDone.R = true; ex.rightWeight = set.sides.rw; ex.rightReps = set.sides.rr; }
      set.effort = effortVal;
      ex.logged[idx] = set;
      const complete = activeSetComplete(ex, set);
      if (!complete) {
        activeSyncCount(ex);
        ui.draw('[data-pf-action="active-log"]');
        activeToastUndo(ui, 'Set ' + (idx + 1) + ' · ' + side + ' logged — complete ' + (side === 'L' ? 'Right' : 'Left'), snapshot);
        return;
      }
      message = 'Set ' + (idx + 1) + ' complete (both sides)';
    } else if (def.timed) {
      ex.reps = Math.max(1, Math.round(Number(ex.reps) || def.repsTarget));
      ex.logged[idx] = { w: 0, r: ex.reps, effort: effortVal, timed: true, drop: !!pair.isDrop, amrap: !!pair.isAmrap };
    } else if (def.bodyweight) {
      ex.weight = Math.max(0, Number(ex.weight) || 0);
      ex.reps = Math.max(1, Math.round(Number(ex.reps) || def.repsTarget));
      ex.logged[idx] = { w: ex.weight, r: ex.reps, effort: effortVal, drop: !!pair.isDrop, amrap: !!pair.isAmrap };
    } else {
      ex.weight = Math.max(0, Number(ex.weight) || def.suggested);
      ex.reps = Math.max(1, Math.round(Number(ex.reps) || def.repsTarget));
      ex.logged[idx] = { w: ex.weight, r: ex.reps, effort: effortVal, drop: !!pair.isDrop, amrap: !!pair.isAmrap };
    }
    activeSyncCount(ex);
    ex.skipped = ex.skipped.filter((s) => s !== idx);
    const nowExerciseComplete = activeExerciseComplete(ex);
    act.rest = def.rest; act.restTotal = def.rest; act.resting = !activeAllDone(act);
    if (activeAllDone(act)) {
      ui.draw('[data-pf-action="finish-workout"]');
      activeToastUndo(ui, 'All working sets logged — review and finish', snapshot);
      return;
    }
    if (nowExerciseComplete) {
      const next = activeNextIncomplete(act, act.activeIndex);
      if (next !== act.activeIndex) {
        act.activeIndex = next;
        const nextEx = act.exercises[next];
        const nidx = activeCurrentSetIndex(nextEx);
        if (nextEx.def.dropSetIndex === nidx && nextEx.def.dropWeight != null && !nextEx.logged[nidx]) { nextEx.weight = nextEx.def.dropWeight; nextEx.reps = nextEx.def.dropReps || 10; }
        message = ex.def.short + ' complete — next: ' + nextEx.def.short;
      }
    } else if (def.group && def.group.startsWith('Superset')) {
      const nextGroup = act.exercises.findIndex((item, i) => i !== act.activeIndex && item.def.group === def.group && !activeExerciseComplete(item));
      if (nextGroup !== -1) {
        act.activeIndex = nextGroup;
        message = 'Set ' + (idx + 1) + ' logged · next: ' + act.exercises[nextGroup].def.short + ' (superset)';
      }
    } else if (def.dropSetIndex === idx + 1 && def.dropWeight != null) {
      ex.weight = def.dropWeight; ex.reps = def.dropReps || 10;
      message = 'Working sets complete · drop set next';
    }
    ui.draw('[data-pf-action="active-log"]');
    scrollActiveTabIntoView(ui);
    activeToastUndo(ui, message, snapshot);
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
      title: 'Leave this workout?', message: 'Your draft and logged sets stay on this device. Home will offer Continue workout so nothing is lost.', confirmLabel: 'Leave & keep draft', cancelLabel: 'Keep training', icon: 'chevronLeft',
      onConfirm: () => ui.navigate('home'),
    });
  };
  PF.ACTIONS['finish-workout'] = function (ui) {
    const act = ui.mem.active;
    if (activeAllDone(act)) { ui.navigate('finish'); return; }
    PF.openDialog(ui, {
      title: 'Finish workout early?', message: 'You have completed ' + activeTotalCompleted(act) + ' of ' + act.sessionTotalSets + ' working sets. Finish now and review, or keep training.', confirmLabel: 'Finish & review', cancelLabel: 'Keep going', icon: 'check',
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
      body: '<p>' + esc(ex.def.coach) + '</p><div class="pf-info-grid"><div><span>Last time</span><strong>' + esc(ex.def.previousLabel || '—') + '</strong></div><div><span>Suggested</span><strong>' + esc(ex.def.bodyweight ? (ex.def.bodyweightMode === 'assisted' ? 'Assist ' + ex.def.suggested + ' kg' : 'Bodyweight') : ex.def.suggested + ' kg') + ' × ' + ex.def.repsTarget + '</strong></div><div><span>Rest</span><strong>' + PF.fmtTime(ex.def.rest) + '</strong></div><div><span>Equipment</span><strong>' + esc(lib ? lib.equipment : 'Standard gym') + '</strong></div></div><p class="pf-eyebrow">Setup</p><p>' + esc(ex.def.setup) + '</p><p class="pf-eyebrow">Cues</p><ul class="pf-bullet-list">' + ex.def.cues.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul><p class="pf-footnote">' + icon('shield') + ' ' + esc(ex.def.safety) + '</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' + (lib ? '<button type="button" class="pf-btn pf-btn--primary" data-pf-action="active-open-exercise" data-exercise="' + lib.id + '">Open guide</button>' : ''),
    });
  };
  PF.ACTIONS['active-open-exercise'] = function (ui, el) { PF.closeOverlays(ui); ui.mem.selectedExercise = el.dataset.exercise; ui.mem.librarySelected = el.dataset.exercise; ui.navigate('exercise-detail'); };
  PF.ACTIONS['active-exercises'] = function (ui) {
    const act = ui.mem.active;
    if (!act) return;
    const rows = act.exercises.map((item, idx) => {
      const done = (item.logged || []).filter(Boolean).length;
      const active = idx === act.activeIndex;
      return '<button type="button" class="pf-option' + (active ? ' is-selected' : '') + '" data-pf-action="active-exercise-pick" data-index="' + idx + '" aria-pressed="' + active + '">' +
        '<span class="pf-option__indicator">' + (active ? icon('checkCircle') : '') + '</span>' +
        '<div><strong>' + String(idx + 1).padStart(2, '0') + ' · ' + esc(item.def.name) + '</strong><span>' + done + ' / ' + item.def.setsTarget + ' sets' + (item.def.group ? ' · ' + esc(item.def.group) : '') + '</span></div>' +
      '</button>';
    }).join('');
    PF.openSheet(ui, { eyebrow: 'Workout', title: 'All exercises', body: '<p class="pf-sheet-lede">' + act.exercises.length + ' exercises in this session. Choose any exercise to jump straight to it.</p><div class="pf-option-list pf-picker-list">' + rows + '</div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' });
  };
  PF.ACTIONS['active-exercise-pick'] = function (ui, el) {
    const idx = Number(el.dataset.index);
    if (!ui.mem.active || !ui.mem.active.exercises[idx]) return;
    ui.mem.active.activeIndex = idx;
    PF.closeOverlays(ui);
    ui.draw('[data-pf-action="active-log"]');
    scrollActiveTabIntoView(ui);
    PF.toast(ui, 'Exercise ' + (idx + 1) + ': ' + ui.mem.active.exercises[idx].def.short);
  };
  PF.ACTIONS['rest-plus'] = function (ui) { const act = ui.mem.active; act.rest += 30; act.restTotal += 30; if (act.rest > 0) act.resting = true; updateActiveRestDom(ui); PF.toast(ui, 'Added 30 seconds of rest'); };
  PF.ACTIONS['active-menu'] = function (ui) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    PF.openMenu(ui, {
      title: ex.def.name + ' options',
      items: [
        { label: act.focusMode ? 'Turn off Focus mode' : 'Focus mode', desc: act.focusMode ? 'Show exercise rail and session summary' : 'Hide navigation and session panels', icon: 'target', trailing: act.focusMode ? 'On' : 'Off', onSelect: () => { act.focusMode = !act.focusMode; ui.draw('[data-pf-action="active-menu"]'); PF.toast(ui, act.focusMode ? 'Focus mode on' : 'Focus mode off'); } },
        { label: ex.note ? 'Edit exercise note' : 'Exercise note', desc: 'Note kept with this exercise', icon: 'edit', onSelect: () => PF.openExerciseNote(ui) },
        { label: 'Plate calculator', desc: 'Work out plates per side', icon: 'sliders', onSelect: () => PF.openPlateCalculator(ui) },
        { label: 'Exercise substitution', desc: 'Swap for a similar movement', icon: 'swap', onSelect: () => PF.openSubstitution(ui) },
        { label: 'Rest timer duration', desc: 'Default ' + PF.fmtTime(ex.def.rest) + ' for this exercise', icon: 'timer', onSelect: () => PF.openSheet(ui, { eyebrow: 'Exercise settings', title: 'Rest timer', body: '<div class="pf-option-list">' + [60, 90, 120, 150, 180].map((sec) => '<button type="button" class="pf-option" data-pf-action="set-rest-duration" data-seconds="' + sec + '"><div><strong>' + PF.fmtTime(sec) + '</strong><span>' + (sec === 180 ? 'Long strength rest' : sec === 60 ? 'Accessory rest' : 'Standard rest') + '</span></div></button>').join('') + '</div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' }) },
        { label: 'Add session note', desc: act.notes ? 'Edit note' : 'How is the session going?', icon: 'edit', onSelect: () => PF.openSheet(ui, { eyebrow: 'Session note', title: 'Session note', body: '<label class="pf-field"><span>Note</span><textarea rows="3" data-pf-note-input placeholder="Bar speed, energy, anything to remember…">' + esc(act.notes) + '</textarea></label>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="save-session-note">Save note</button>' }) },
        { label: 'Finish later', desc: 'Save draft and return to Home', icon: 'save', onSelect: () => { ui.navigate('home'); PF.toast(ui, 'Workout draft saved'); } },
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
  PF.openExerciseNote = function (ui) {
    const ex = ui.mem.active.exercises[ui.mem.active.activeIndex];
    PF.openSheet(ui, { eyebrow: 'Exercise note', title: ex.def.name, body: '<label class="pf-field"><span>Note</span><textarea rows="3" data-pf-exercise-note placeholder="Cue, setup or how this movement felt…">' + esc(ex.note || '') + '</textarea></label>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="save-exercise-note">Save note</button>' });
  };
  PF.ACTIONS['exercise-note-open'] = function (ui) { PF.openExerciseNote(ui); };
  PF.ACTIONS['save-exercise-note'] = function (ui) {
    const layer = ui.overlays[ui.overlays.length - 1];
    const ta = layer ? layer.querySelector('[data-pf-exercise-note]') : null;
    const ex = ui.mem.active.exercises[ui.mem.active.activeIndex];
    ex.note = ta ? ta.value.trim() : '';
    PF.closeOverlays(ui); ui.draw('[data-pf-action="exercise-note-open"]'); PF.toast(ui, ex.note ? 'Exercise note saved' : 'Exercise note cleared');
  };
  PF.plateBreakdown = function (target, bar) {
    const plates = [25, 20, 15, 10, 5, 2.5, 1.25];
    let perSide = Math.max(0, (Number(target) - Number(bar)) / 2);
    const counts = {};
    plates.forEach((p) => { const n = Math.floor((perSide + 1e-6) / p); if (n > 0) { counts[p] = n; perSide -= n * p; } });
    return { counts, leftover: Math.round(perSide * 100) / 100, plates };
  };
  PF.plateResultHtml = function (target, bar) {
    if (!Number.isFinite(Number(target)) || Number(target) <= 0) return '<p class="pf-card__empty">Enter a target weight to see the plate breakdown.</p>';
    if (Number(target) < Number(bar)) return '<p class="pf-card__empty">Target is below the ' + bar + ' kg bar.</p>';
    const b = PF.plateBreakdown(target, bar);
    const list = b.plates.filter((p) => b.counts[p]).map((p) => '<li><strong>' + p + ' kg</strong><span>× ' + b.counts[p] + ' per side</span></li>').join('');
    return '<p class="pf-plate-total">' + icon('dumbbell') + ' <strong>' + esc(String(target)) + ' kg</strong> total · ' + bar + ' kg bar · <strong>' + ((Number(target) - Number(bar)) / 2).toFixed(2).replace(/\.00$/, '') + ' kg</strong> per side</p>' +
      (list ? '<ul class="pf-plate-list">' + list + '</ul>' : '<p class="pf-card__empty">No plates needed beyond the bar.</p>') +
      (b.leftover > 0.001 ? '<p class="pf-footnote">Closest with available plates; ' + (b.leftover * 2).toFixed(2).replace(/\.00$/, '') + ' kg short of exact target.</p>' : '<p class="pf-footnote">Exact with available plates.</p>');
  };
  PF.openPlateCalculator = function (ui) {
    const ex = ui.mem.active.exercises[ui.mem.active.activeIndex];
    const startTarget = Number(ex.weight) || ex.def.suggested || 60;
    const bar = 20;
    ui._plateTarget = startTarget; ui._plateBar = bar;
    PF.openSheet(ui, {
      eyebrow: 'Plate calculator', title: 'Plates per side',
      body: '<div class="pf-plate-calc"><label class="pf-field"><span>Target weight (kg)</span><input type="number" step="0.5" min="0" inputmode="decimal" data-pf-plate-target value="' + esc(String(startTarget)) + '" aria-label="Target weight in kilograms"></label><label class="pf-field"><span>Bar</span><select data-pf-plate-bar aria-label="Bar weight">' + [20, 15, 10].map((b) => '<option value="' + b + '"' + (b === bar ? ' selected' : '') + '>' + b + ' kg bar</option>').join('') + '</select></label><div class="pf-plate-result" id="pf-plate-result" aria-live="polite">' + PF.plateResultHtml(startTarget, bar) + '</div></div>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="plate-use">Use this target</button>',
      onMount: (layer) => {
        const t = layer.querySelector('[data-pf-plate-target]'); const s = layer.querySelector('[data-pf-plate-bar]'); const out = layer.querySelector('#pf-plate-result');
        const update = () => { ui._plateTarget = Math.max(0, Number(t.value) || 0); ui._plateBar = Number(s.value) || 20; out.innerHTML = PF.plateResultHtml(ui._plateTarget, ui._plateBar); };
        if (t) t.addEventListener('input', update);
        if (s) s.addEventListener('change', update);
      },
    });
  };
  PF.ACTIONS['plate-calc-open'] = function (ui) { PF.openPlateCalculator(ui); };
  PF.ACTIONS['plate-use'] = function (ui) {
    const ex = ui.mem.active.exercises[ui.mem.active.activeIndex];
    if (Number(ui._plateTarget) > 0) { ex.weight = Math.round(Number(ui._plateTarget) * 2) / 2; }
    PF.closeOverlays(ui); ui.draw('[data-pf-action="plate-calc-open"]'); PF.toast(ui, 'Weight set to ' + ex.weight + ' kg');
  };
  PF.openSubstitution = function (ui) {
    const ex = ui.mem.active.exercises[ui.mem.active.activeIndex];
    const options = [
      { id: 'incline-dumbbell-press', name: 'Incline Dumbbell Press', short: 'Incline Press', muscle: 'Chest · Shoulders', suggested: 30, previous: 30, previousLabel: '30 kg × 10 × 3' },
      { id: 'dumbbell-bench-press', name: 'Dumbbell Bench Press', short: 'DB Bench Press', muscle: 'Chest · Triceps', suggested: 32, previous: 32, previousLabel: '32 kg × 8 × 3' },
      { id: 'chest-supported-row', name: 'Chest-Supported Row', short: 'Chest-Supported Row', muscle: 'Back · Biceps', suggested: 65, previous: 62.5, previousLabel: '62.5 kg × 8 × 3' },
      { id: 'seated-dumbbell-press', name: 'Seated Dumbbell Press', short: 'Seated DB Press', muscle: 'Shoulders · Triceps', suggested: 20, previous: 20, previousLabel: '20 kg × 6 × 3' },
    ].filter((o) => o.name !== ex.def.name);
    PF.openSheet(ui, {
      eyebrow: 'Exercise substitution', title: 'Replace ' + ex.def.name,
      body: '<p class="pf-sheet-lede">Choose a similar movement. Logged sets for this exercise stay with the session draft.</p><div class="pf-option-list">' + options.slice(0, 4).map((o) => '<button type="button" class="pf-option" data-pf-action="swap-ex-choose" data-substitute="' + o.id + '"><div><strong>' + esc(o.name) + '</strong><span>' + esc(o.muscle) + ' · typical ' + o.suggested + ' kg × ' + (o.id.includes('row') ? 8 : 6) + '</span></div></button>').join('') + '</div>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button>',
    });
  };
  PF.ACTIONS['swap-ex-choose'] = function (ui, el) {
    const id = el.dataset.substitute;
    const presets = {
      'incline-dumbbell-press': { name: 'Incline Dumbbell Press', short: 'Incline Press', muscle: 'Chest · Shoulders', suggested: 30, previous: 30, previousLabel: '30 kg × 10 × 3' },
      'dumbbell-bench-press': { name: 'Dumbbell Bench Press', short: 'DB Bench Press', muscle: 'Chest · Triceps', suggested: 32, previous: 32, previousLabel: '32 kg × 8 × 3' },
      'chest-supported-row': { name: 'Chest-Supported Row', short: 'Chest-Supported Row', muscle: 'Back · Biceps', suggested: 65, previous: 62.5, previousLabel: '62.5 kg × 8 × 3' },
      'seated-dumbbell-press': { name: 'Seated Dumbbell Press', short: 'Seated DB Press', muscle: 'Shoulders · Triceps', suggested: 20, previous: 20, previousLabel: '20 kg × 6 × 3' },
    };
    const sub = presets[id];
    const ex = ui.mem.active.exercises[ui.mem.active.activeIndex];
    if (!ex || !sub) return;
    const snapshot = activeUndoSnapshot(ui.mem.active);
    const oldName = ex.def.name;
    ex.def = Object.assign({}, ex.def, sub, { unilateral: false, bodyweight: false, timed: false, dropSetIndex: null, amrapIndex: null, tempo: '' });
    ex.weight = sub.suggested; ex.reps = ex.def.repsTarget; ex.note = 'Substituted for ' + oldName + '.';
    PF.closeOverlays(ui); ui.draw('#pf-ex-title');
    PF.toast(ui, 'Substituted with ' + sub.name, 'success', { label: 'Undo', onSelect: () => { applyUndoSnapshot(ui, snapshot); ui.draw('#pf-ex-title'); PF.toast(ui, 'Substitution undone'); } });
  };
  PF.ACTIONS['edit-set'] = function (ui, el) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const def = ex.def;
    const idx = Number(el.dataset.index);
    const set = ex.logged[idx];
    if (!set) return;
    const isUni = def.unilateral && set.sides;
    const body = '<p class="pf-sheet-lede">Update values or skip this set. Changes are reversible with Undo.</p>' +
      '<form class="pf-edit-setform" data-pf-submit="save-edited-set" data-index="' + idx + '">' +
        (isUni ? '<div class="pf-edit-grid"><label class="pf-field"><span>Left weight (kg)</span><input type="number" step="0.5" inputmode="decimal" data-edit-field="lw" value="' + set.sides.lw + '"></label><label class="pf-field"><span>Left ' + (def.timed ? 'seconds' : 'reps') + '</span><input type="number" data-edit-field="lr" value="' + set.sides.lr + '"></label><label class="pf-field"><span>Right weight (kg)</span><input type="number" step="0.5" inputmode="decimal" data-edit-field="rw" value="' + set.sides.rw + '"></label><label class="pf-field"><span>Right ' + (def.timed ? 'seconds' : 'reps') + '</span><input type="number" data-edit-field="rr" value="' + set.sides.rr + '"></label></div>'
          : (def.timed ? '<div class="pf-edit-grid"><label class="pf-field"><span>Duration (seconds)</span><input type="number" data-edit-field="r" value="' + set.r + '"></label></div>'
            : '<div class="pf-edit-grid"><label class="pf-field"><span>' + (def.bodyweight ? (def.bodyweightMode === 'assisted' ? 'Assist (kg)' : 'Added load (kg)') : 'Weight (kg)') + '</span><input type="number" step="0.5" inputmode="decimal" data-edit-field="w" value="' + set.w + '"></label><label class="pf-field"><span>Reps</span><input type="number" data-edit-field="r" value="' + set.r + '"></label></div>')) +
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
      const snapshot = activeUndoSnapshot(act);
      const val = (name) => form.querySelector('[data-edit-field="' + name + '"]')?.value;
      if (set.sides) {
        set.sides.lw = Math.max(0, Number(val('lw')) || set.sides.lw); set.sides.lr = Math.max(1, Math.round(Number(val('lr')) || set.sides.lr));
        set.sides.rw = Math.max(0, Number(val('rw')) || set.sides.rw); set.sides.rr = Math.max(1, Math.round(Number(val('rr')) || set.sides.rr));
      } else {
        set.r = Math.max(1, Math.round(Number(val('r')) || set.r));
        if (!ex.def.timed) set.w = Math.max(0, Number(val('w')) || set.w);
      }
      set.edited = true;
      if (!ex.edited.includes(idx)) ex.edited.push(idx);
      activeSyncCount(ex);
      PF.closeOverlays(ui); ui.draw('[data-pf-action="edit-set"][data-index="' + idx + '"]');
      activeToastUndo(ui, 'Set ' + (idx + 1) + ' updated', snapshot);
    }
  };
  PF.ACTIONS['skip-set'] = function (ui, el) {
    const act = ui.mem.active;
    const ex = act.exercises[act.activeIndex];
    const idx = Number(el.dataset.index);
    const snapshot = activeUndoSnapshot(act);
    PF.closeOverlays(ui);
    if (ex.logged[idx]) delete ex.logged[idx];
    if (!ex.skipped.includes(idx)) ex.skipped.push(idx);
    activeSyncCount(ex);
    if (activeExerciseComplete(ex) && !activeAllDone(act)) {
      const next = activeNextIncomplete(act, act.activeIndex);
      if (next !== act.activeIndex) act.activeIndex = next;
    }
    act.resting = !activeAllDone(act) && act.rest > 0;
    ui.draw();
    activeToastUndo(ui, 'Set ' + (idx + 1) + ' marked as skipped', snapshot);
  };

  // ═════════════════════════════════════════════════════════════════════════
  // PROGRESS
  // ═════════════════════════════════════════════════════════════════════════
  const METRICS = {
    strength: { label: 'Bench e1RM', title: 'Bench Press · estimated 1RM', shortTitle: 'Bench e1RM', unit: 'kg', mode: 'abs', note: 'Estimated from top working sets with the Epley formula. An estimate, not a tested max.' },
    volume: { label: 'Volume', title: 'Weekly strength volume', shortTitle: 'Weekly volume', unit: 't', mode: 'pct', note: 'Total load × reps across completed working sets, in tonnes.' },
    running: { label: 'Running', title: 'Weekly running distance', shortTitle: 'Running', unit: 'km', mode: 'pct', note: 'Completed outdoor and treadmill runs only; planned sessions are excluded.' },
    recovery: { label: 'Recovery', title: 'Readiness average', shortTitle: 'Readiness', unit: '', mode: 'abs', note: 'Readiness is a training guide built from your own baseline. It is not a medical measurement.' },
    load: { label: 'Training load', title: 'Training load', shortTitle: 'Load', unit: '%', mode: 'pct', note: 'Rolling training demand relative to recent capacity. A guide, not a medical measure.' },
    bodyweight: { label: 'Bodyweight', title: 'Bodyweight trend', shortTitle: 'Bodyweight', unit: 'kg', mode: 'abs', note: 'Logged morning readings. One reading is a data point, not a trend.' },
    conditioning: { label: 'Conditioning', title: 'Conditioning', shortTitle: 'Conditioning', empty: true },
  };
  const PROGRESS_PERIODS = {
    '7D': { label: '7 days', short: '7D' },
    '30D': { label: '30 days', short: '30D' },
    '3M': { label: '3 months', short: '3M' },
    '1Y': { label: '1 year', short: '1Y' },
    All: { label: 'All time', short: 'All' },
    Custom: { label: 'Custom range', short: 'Custom' },
    '4W': { label: '4 weeks', short: '4W', extra: true },
    '12W': { label: '12 weeks', short: '12W', extra: true },
    '6M': { label: '6 months', short: '6M', extra: true },
  };
  const PROGRESS_PERIOD_ORDER = ['7D', '30D', '3M', '1Y', 'All', 'Custom'];
  function progressMetricValues(metricKey) {
    if (metricKey === 'recovery') {
      const base = PD.recovery.trend || [76, 77, 80, 78, 81, 83, 82];
      return Array.from({ length: 52 }, (_, i) => {
        const t = i / 51;
        const tail = base[i % base.length];
        return Number((72 + t * 8 + Math.sin(i * 0.55) * 2.1 + (tail - 80) * 0.35).toFixed(1));
      });
    }
    if (metricKey === 'load') {
      const base = [54, 58, 62, 48, 66, 70, 64, 72, 74, 62, 70, 76, 72, 68];
      return Array.from({ length: 52 }, (_, i) => Number((50 + (i / 51) * 18 + Math.sin(i * 0.6) * 6 + (base[i % base.length] - 66) * 0.5).toFixed(1)));
    }
    const series = D.progress.series[metricKey] || D.progress.series.strength;
    if (series.length >= 52) return series.slice(-52);
    return Array.from({ length: 52 }, (_, i) => series[i % series.length]);
  }
  function progressLatest(metricKey, period, customRange) {
    if (METRICS[metricKey] && METRICS[metricKey].empty) return '—';
    const pts = progressSeriesFor(metricKey, period, customRange);
    if (!pts.length) return '—';
    const m = METRICS[metricKey] || METRICS.strength;
    return m.format ? m.format(pts[pts.length - 1].value) : (Math.round(pts[pts.length - 1].value * 10) / 10) + (m.unit ? ' ' + m.unit : '');
  }
  function makeDateLabels(startIso, count, totalDays) {
    const start = new Date(startIso + 'T12:00:00Z');
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const d = new Date(start.getTime());
      d.setUTCDate(d.getUTCDate() + Math.round((totalDays * i) / Math.max(1, count - 1)));
      out.push({ iso: d.toISOString().slice(0, 10), label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) });
    }
    return out;
  }
  function interpolateTail(vals, count) {
    const tail = vals.slice(-Math.min(6, vals.length));
    if (!tail.length) return Array.from({ length: count }, () => 0);
    if (count === 1) return [tail[tail.length - 1]];
    return Array.from({ length: count }, (_, i) => {
      const pos = (i / (count - 1)) * (tail.length - 1);
      const lo = Math.floor(pos), hi = Math.min(tail.length - 1, Math.ceil(pos));
      const frac = pos - lo;
      return Number((tail[lo] + (tail[hi] - tail[lo]) * frac).toFixed(1));
    });
  }
  function progressSeriesFor(metricKey, period, customRange) {
    if (period === 'Custom') {
      const range = customRange || { start: '2026-11-02', end: '2026-11-30' };
      const start = new Date(range.start + 'T12:00:00Z'), end = new Date(range.end + 'T12:00:00Z');
      const days = Math.max(1, Math.round((end - start) / 86400000) + 1);
      const count = Math.max(3, Math.min(12, Math.round(days / 3) + 1));
      const labels = makeDateLabels(range.start, count, Math.max(1, days - 1));
      const vals = interpolateTail(progressMetricValues(metricKey), count);
      return labels.map((d, i) => ({ label: d.label, iso: d.iso, value: vals[i] }));
    }
    const vals = progressMetricValues(metricKey);
    const weekly = D.progress.points('strength', '1Y');
    const labelsFromTail = (count) => weekly.slice(-count).map((p, i) => ({ label: p.label, iso: p.iso, value: vals[vals.length - count + i] }));
    if (period === '7D') {
      const count = 7;
      const labels = makeDateLabels('2026-11-24', count, 6);
      const iv = interpolateTail(vals, count);
      return labels.map((d, i) => ({ label: d.label, iso: d.iso, value: iv[i] }));
    }
    if (period === '30D') {
      const count = 10;
      const labels = makeDateLabels('2026-11-01', count, 29);
      const iv = interpolateTail(vals, count);
      return labels.map((d, i) => ({ label: d.label, iso: d.iso, value: iv[i] }));
    }
    if (period === '3M') return labelsFromTail(13);
    if (period === '1Y' || period === 'All') return labelsFromTail(52);
    if (period === '4W') return labelsFromTail(4);
    if (period === '12W') return labelsFromTail(12);
    if (period === '6M') return labelsFromTail(26);
    return labelsFromTail(4);
  }
  function progressPriorLast(metricKey, period) {
    if (period === 'All' || period === 'Custom') return null;
    const lookback = period === '7D' ? 1 : period === '30D' ? 4 : period === '3M' ? 13 : period === '4W' ? 4 : period === '12W' ? 12 : period === '6M' ? 26 : 52;
    const vals = progressMetricValues(metricKey);
    if (vals.length < lookback * 2) return null;
    return vals[vals.length - lookback - 1];
  }
  function progressInterpretation(metricKey, periodLabel, diff, unit, period) {
    const m = METRICS[metricKey] || METRICS.strength;
    if (m.empty) return '';
    const abs = Math.abs(diff);
    const amount = m.mode === 'pct' ? Math.round(abs) + '%' : (unit === '' ? Math.round(abs) : abs.toFixed(1) + ' ' + unit);
    const dir = diff > 0.05 ? 'up' : diff < -0.05 ? 'down' : 'steady';
    if (dir === 'steady') return esc(m.shortTitle) + ' is steady over ' + esc(periodLabel) + '. Keep the current pattern and review again next week.';
    const helpful = metricKey === 'bodyweight' ? (dir === 'down' ? 'The trend is gradual; keep protein and training consistent.' : 'Normal day-to-day fluctuation; watch the longer trend.') : metricKey === 'load' ? (dir === 'up' ? 'Training load is climbing; keep at least one easier day between key sessions.' : 'Load has eased — a useful window to recover and absorb training.') : metricKey === 'recovery' ? (dir === 'down' ? 'Recovery is trending lower; protect sleep and consider an easier session.' : 'Recovery is trending up; keep sessions at the planned effort.') : (dir === 'up' ? 'The trend supports the current block — keep effort honest and stop sets before form breaks.' : 'A dip worth checking against sleep, effort and recent missed sessions.');
    void period;
    return esc(m.shortTitle) + ' is ' + dir + ' ' + amount + ' over ' + esc(periodLabel) + '. ' + helpful;
  }
  PF.SCREENS.progress = function progress(ui) {
    const sc = ui.scenario;
    if (sc.empty) {
      return '<div class="pf-page pf-progress pf-progress--b1">' + PF.pageHead(ui, { title: 'Progress', sub: 'Measured trends and training history.', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="history">' + icon('clock') + 'History</button>' }) +
        '<div class="pf-card pf-empty-page">' + PF.emptyState({ icon: 'chart', title: 'No training data yet', body: 'Log your first workout and Progress will show measured trends, records and balance here. Nothing is estimated or shown before you train.', action: '<div class="pf-empty-actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="train">' + icon('play') + 'Start a workout</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="plans">Browse programs</button></div>' }, ui) + '</div></div>';
    }
    const P = ui.mem.progress;
    const period = PROGRESS_PERIODS[P.period] ? P.period : '30D';
    const metricKey = METRICS[P.metric] ? P.metric : 'strength';
    const metric = METRICS[metricKey];
    const periodLabel = period === 'Custom' ? (P.customRange ? P.customRange.label : 'Custom range') : PROGRESS_PERIODS[period].label;
    const pts = metric.empty ? [] : progressSeriesFor(metricKey, period, P.customRange);
    const unit = metric.unit || '';
    const fmtValue = metric.format || ((v) => unit === 't' ? v.toFixed(1) + ' t' : unit === 'kg' && metricKey === 'strength' ? v.toFixed(1) + ' kg' : unit === 'kg' ? v.toFixed(1) + ' kg' : unit ? Math.round(v) + ' ' + unit : String(Math.round(v)));
    let chartTitle = metric.title, chartBody = '', chartMeta = '', plainInterpretation = '';
    if (metric.empty) {
      chartMeta = '<div><h2 id="pf-chart-title">' + esc(metric.title) + '</h2><p class="pf-card__sub">' + esc(periodLabel) + '</p></div>';
      chartBody = PF.emptyState({ icon: 'timer', title: 'No conditioning sessions logged', body: 'No conditioning sessions were recorded in this period. Nothing has been estimated or filled in. When you log conditioning, its duration and load will appear here.', action: '<button type="button" class="pf-btn pf-btn--tonal" data-pf-action="progress-metric-set" data-metric="strength">Back to Strength</button>' }, ui);
    } else {
      const first = pts[0].value, last = pts[pts.length - 1].value;
      const diff = last - first;
      const delta = metric.mode === 'pct' ? (diff >= 0 ? '+' : '−') + Math.abs(Math.round((diff / first) * 100)) + '%' : (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(1) + (unit ? ' ' + unit : ' pts');
      const deltaClass = diff >= -0.05 ? 'pf-delta--good' : 'pf-delta--warning';
      const priorLast = progressPriorLast(metricKey, period);
      let compareText = 'Prior period not available';
      if (priorLast != null) {
        if (metric.mode === 'pct') compareText = (last >= priorLast ? '+' : '−') + Math.abs(((last - priorLast) / priorLast) * 100).toFixed(1) + '% vs prior period';
        else compareText = (last >= priorLast ? '+' : '−') + Math.abs(last - priorLast).toFixed(1) + (unit ? ' ' + unit : ' pts') + ' vs prior period';
      }
      const latestText = fmtValue(last);
      const sp = latestText.indexOf(' ');
      const big = sp > 0 ? latestText.slice(0, sp) : latestText;
      const smallUnit = sp > 0 ? latestText.slice(sp + 1) : '';
      const chart = PF.lineChart(pts, { width: 680, height: 248, className: 'pf-chart', label: metric.title + ', ' + periodLabel, format: (v) => unit === 't' ? v.toFixed(1) : unit === 'kg' ? v.toFixed(1) : Math.round(v), xLabels: pts.length > 12 ? 5 : Math.min(5, pts.length), inspect: true, id: 'progress-chart' });
      const lastPoint = pts[pts.length - 1];
      plainInterpretation = progressInterpretation(metricKey, periodLabel, diff, unit, period);
      chartMeta = '<div class="pf-chart-titleblock"><h2 id="pf-chart-title">' + esc(chartTitle) + '</h2><div class="pf-bigvalue"><strong>' + esc(big) + '</strong>' + (smallUnit ? '<span>' + esc(smallUnit) + '</span>' : '') + '</div><div class="pf-chart-meta"><span class="pf-delta ' + deltaClass + '">' + esc(delta) + ' over ' + esc(periodLabel) + '</span><span class="pf-compare">' + esc(compareText) + '</span></div></div>';
      chartBody = '<p class="pf-interpretation">' + plainInterpretation + '</p>' +
        '<div class="pf-chart-readout" data-pf-chart-readout aria-live="polite"><span class="pf-chart-readout__label">' + esc(lastPoint.label) + '</span><strong>' + esc(fmtValue(lastPoint.value)) + '</strong></div>' +
        '<div class="pf-chart-wrap">' + chart + '</div>' +
        (metricKey === 'strength' ? '<p class="pf-card__note">' + esc(metric.note) + '</p>' : '');
    }
    const periodBtns = PROGRESS_PERIOD_ORDER.map((p) => '<button type="button" class="pf-seg__btn" data-pf-action="progress-period" data-period="' + p + '" aria-pressed="' + (period === p) + '" aria-label="' + (p === 'Custom' ? 'Custom date range' : PROGRESS_PERIODS[p].label) + '">' + p + '</button>').join('');
    const metricKeys = Object.keys(METRICS);
    const metricBtns = metricKeys.map((m) => {
      const info = METRICS[m];
      const latest = progressLatest(m, period, P.customRange);
      return '<button type="button" class="pf-metrictab' + (metricKey === m ? ' is-active' : '') + '" data-pf-action="progress-metric-set" data-metric="' + m + '" aria-pressed="' + (metricKey === m) + '"><span>' + esc(info.label) + '</span><strong>' + esc(latest) + '</strong></button>';
    }).join('');
    const customNote = period === 'Custom' && P.customRange ? '<p class="pf-filter-note">' + icon('calendar') + 'Custom range: ' + esc(P.customRange.label) + ' <button type="button" class="pf-textbtn" data-pf-action="progress-period" data-period="Custom">Change</button></p>' : '';
    const headline = '<div class="pf-progress-head">' +
      '<div class="pf-progress-period" role="group" aria-label="Time period">' + '<span class="pf-toolbar-label">Period</span><div class="pf-seg pf-seg--period">' + periodBtns + '</div></div>' +
      '<div class="pf-headline-metrics" role="group" aria-label="Headline metric">' + metricBtns + '</div>' +
      customNote +
    '</div>';
    const noteForEmpty = metricKey === 'bodyweight' ? 'No bodyweight readings logged in this period.' : 'No readings in this period.';

    const pinnedIds = (P.pinnedExercises && P.pinnedExercises.length ? P.pinnedExercises : ['barbell-bench-press', 'back-squat', 'overhead-press']);
    const pinnedBtns = pinnedIds.map((id) => {
      const ex = PD.exercises.find((e) => e.id === id);
      if (!ex) return '';
      const spark = id.includes('bench') ? D.progress.points('strength', '4W').map((p) => p.value) : id.includes('squat') ? [105, 108, 112, 116, 119.6] : [46, 48, 51, 53, 55.4];
      return '<button type="button" class="pf-pinned-ex" data-pf-action="open-exercise" data-exercise="' + ex.id + '"><span><strong>' + esc(ex.name.replace(/^Barbell /, '')) + '</strong><small><span>' + esc(ex.best) + '</span>' + (ex.est !== '—' ? '<span>est. ' + esc(ex.est) + '</span>' : '') + '</small></span>' + PF.sparkline(spark, { className: 'pf-spark pf-c-strength', label: ex.name + ' progression' }) + '</button>';
    }).join('');
    const supportItems = [
      { label: 'Training load', value: '68%', note: '+2% · 7-day', metric: 'load' },
      { label: 'Average readiness', value: '82', note: 'Primed · 7-day', metric: 'recovery' },
      { label: 'Bodyweight', value: '80.6 kg', note: '−0.3 kg · 4 weeks', metric: 'bodyweight' },
      { label: 'Sessions', value: '4 / 4', note: '100% last week', metric: 'volume' },
    ].filter((t) => t.metric !== metricKey).map((t) => '<button type="button" class="pf-support-item" data-pf-action="progress-metric-set" data-metric="' + t.metric + '"><span>' + esc(t.label) + '</span><strong>' + esc(t.value) + '</strong><small>' + esc(t.note) + '</small></button>').join('');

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
    const recentActivity = PD.history.slice(0, 3).map((h) => '<li><button type="button" class="pf-minirow" data-pf-action="open-activity" data-activity="' + h.id + '"><span class="pf-disc-icon ' + PF.disc(h.discipline).cls + '">' + icon(PF.disc(h.discipline).icon) + '</span><span><strong>' + esc(h.title) + '</strong><small>' + esc(h.dateLabel) + ' · ' + h.stats.map((st) => esc(st.value)).join(' · ') + '</small></span>' + icon('chevronRight') + '</button></li>').join('');
    const effortBars = [['RIR 2', 64], ['RIR 1', 22], ['RIR 0', 7], ['Optional / none', 7]].map(([label, pct]) => '<div class="pf-effort-row"><span>' + label + '</span><div class="pf-muscle-track"><span style="width:' + pct + '%"></span></div><strong>' + pct + '%</strong></div>').join('');

    const body = headline +
      '<section class="pf-card pf-chart-card pf-chart-card--primary" aria-labelledby="pf-chart-title">' +
        '<div class="pf-card__head pf-chart-head">' + chartMeta + '</div>' + chartBody +
        '<div class="pf-pinned"><div class="pf-pinned__head"><span class="pf-toolbar-label">Pinned exercises</span><button type="button" class="pf-linkbtn" data-pf-action="open-exercise" data-exercise="barbell-bench-press">All exercises ' + icon('chevronRight') + '</button></div><div class="pf-pinned__list">' + pinnedBtns + '</div></div>' +
      '</section>' +
      '<div class="pf-support-grid" aria-label="Supporting metrics">' + supportItems + '</div>' +
      '<div class="pf-progress-grid pf-progress-grid--b1">' +
        '<section class="pf-card pf-muscle-card" aria-labelledby="pf-muscle-title"><div class="pf-card__head"><div><h2 id="pf-muscle-title">Muscle load</h2><p class="pf-card__sub">' + D.progress.muscleSummary.sets + ' working sets · last 4 weeks</p></div></div><div class="pf-body-map">' + PF.bodyMap(muscle) + '</div><ul class="pf-muscle-list">' + muscleRows + '</ul><p class="pf-card__note">' + esc(D.progress.muscleSummary.note) + '</p></section>' +
        '<section class="pf-card pf-records-card" aria-labelledby="pf-records-title"><div class="pf-card__head"><div><h2 id="pf-records-title">Personal records</h2><p class="pf-card__sub">Best completed sets · estimates labelled</p></div><div class="pf-minitabs" role="group" aria-label="Record type"><button type="button" data-pf-action="records-group" data-group="strength" aria-pressed="' + (prGroup === 'strength') + '">Strength</button><button type="button" data-pf-action="records-group" data-group="running" aria-pressed="' + (prGroup === 'running') + '">Running</button></div></div><div class="pf-table-wrap"><table class="pf-table pf-pr-table"><thead><tr><th scope="col">Exercise</th><th scope="col">Best</th><th scope="col">Est. 1RM / pace</th><th scope="col">Date</th></tr></thead><tbody>' + prRows + '</tbody></table></div><div class="pf-card__foot"><button type="button" class="pf-linkbtn" data-pf-nav="history">Historical detail ' + icon('chevronRight') + '</button></div></section>' +
        '<section class="pf-card pf-endurance-card" aria-labelledby="pf-endurance-title"><div class="pf-card__head"><div><h2 id="pf-endurance-title">Running performance</h2><p class="pf-card__sub">Completed runs only</p></div></div><div class="pf-endurance-grid"><div><span>5K best</span><strong>' + endurance.best5k + '</strong></div><div><span>10K best</span><strong>' + endurance.best10k + '</strong></div><div><span>Longest</span><strong>' + endurance.longest + '</strong></div><div><span>Last 4 weeks</span><strong>' + endurance.distance + '</strong></div></div><div class="pf-runbars" role="img" aria-label="Weekly running distance, last 8 weeks: ' + runWeeks.join(', ') + ' kilometres">' + runBars + '</div><p class="pf-card__note">' + endurance.runs + ' runs · ' + endurance.avgPace + ' average · ' + esc(endurance.note) + '</p><p class="pf-card__note pf-card__note--muted">' + icon('infoCircle') + ' Conditioning this period: 0 sessions logged · not estimated.</p></section>' +
        '<section class="pf-card pf-tools-card" aria-labelledby="pf-tools-title"><div class="pf-card__head"><div><h2 id="pf-tools-title">Analytics &amp; history</h2><p class="pf-card__sub">Set effort, measurements, reviews and projections</p></div></div>' +
          '<div class="pf-effort-summary"><p class="pf-eyebrow">Set effort · last 4 weeks</p>' + effortBars + '</div>' +
          '<div class="pf-tool-links"><button type="button" class="pf-btn pf-btn--tonal pf-btn--sm" data-pf-action="analytics-sheet" data-tool="measurements">' + icon('chart') + 'Measurements</button><button type="button" class="pf-btn pf-btn--tonal pf-btn--sm" data-pf-action="analytics-sheet" data-tool="review">' + icon('calendar') + 'Weekly review</button><button type="button" class="pf-btn pf-btn--tonal pf-btn--sm" data-pf-action="analytics-sheet" data-tool="projections">' + icon('trendUp') + 'Projections</button><button type="button" class="pf-btn pf-btn--tonal pf-btn--sm" data-pf-action="analytics-sheet" data-tool="set-effort">' + icon('sliders') + 'Set effort</button></div>' +
          '<div class="pf-recent-sessions"><p class="pf-eyebrow">Recent sessions</p><ul class="pf-minirow-list">' + recentActivity + '</ul></div>' +
        '</section>' +
      '</div>';

    return '<div class="pf-page pf-progress pf-progress--b1">' +
      PF.pageHead(ui, { title: 'Progress', sub: '', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="history">' + icon('clock') + 'History</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="recovery">' + icon('heartPulse') + 'Recovery</button>' }) +
      (ui.athleteState === 'returning' ? '<div class="pf-banner pf-banner--info">' + icon('rotate') + '<div><strong>Trends include your pre-break history.</strong><span>Recent training volume is lower because you have just returned after three weeks away.</span></div></div>' : '') +
      (metricKey === 'bodyweight' && !metric.empty && pts.length === 0 ? '<div class="pf-card pf-empty-page">' + PF.emptyState({ icon: 'chart', title: 'No readings', body: noteForEmpty }, ui) + '</div>' : body) +
    '</div>';
  };
  PF.ACTIONS['progress-period'] = function (ui, el) {
    const p = el.dataset.period;
    if (p === 'Custom') { if (ui.mem.progress.period === 'Custom' && ui.mem.progress.customRange) return; PF.openCustomRange(ui); return; }
    if (!PROGRESS_PERIODS[p]) return;
    ui.mem.progress.period = p;
    ui.draw('[data-pf-action="progress-period"][data-period="' + p + '"]');
  };
  PF.ACTIONS['progress-metric-set'] = function (ui, el) {
    const raw = el.dataset.metric;
    const m = raw === 'sessions' ? 'volume' : raw === 'readiness' ? 'recovery' : raw;
    if (!METRICS[m]) return;
    ui.mem.progress.metric = m;
    ui.draw('[data-pf-action="progress-metric-set"][data-metric="' + raw + '"]');
  };
  PF.ACTIONS['progress-metric'] = function (ui, el) {
    const raw = el.dataset.metric;
    ui.mem.progress.metric = raw === 'sessions' ? 'volume' : raw === 'readiness' ? 'recovery' : (METRICS[raw] ? raw : 'strength');
    ui.mem.progress.period = '30D';
    ui.navigate('progress');
  };
  PF.ACTIONS['records-group'] = function (ui, el) { ui.mem.progress.recordsGroup = el.dataset.group; ui.draw('[data-pf-action="records-group"][data-group="' + el.dataset.group + '"]'); };
  PF.ACTIONS['progress-custom'] = function (ui) { PF.openCustomRange(ui); };
  PF.ACTIONS['analytics-sheet'] = function (ui, el) {
    const tool = el.dataset.tool;
    const content = {
      measurements: { eyebrow: 'Measurements', title: 'Body measurements', body: '<p>Locally logged values. A single measurement is a data point, not a trend.</p><div class="pf-info-grid"><div><span>Bodyweight</span><strong>80.6 kg</strong></div><div><span>Waist</span><strong>82 cm</strong></div><div><span>Chest</span><strong>102 cm</strong></div><div><span>Upper arm</span><strong>37 cm</strong></div></div><p class="pf-footnote">Synthetic readings for the Studio 3.0 prototype. Units follow your profile preference.</p>' },
      review: { eyebrow: 'Review', title: 'Weekly review', body: '<div class="pf-insight-box"><strong>Week 4 · Build</strong><p>4 of 4 key sessions completed. Strength volume up 8% and running held at 18.4 km. One earlier missed session remains recorded; nothing was auto-filled.</p></div><ul class="pf-check-list"><li>' + icon('check') + 'Key sessions 4 / 4</li><li>' + icon('check') + 'Strength volume 18.6 t · +8%</li><li>' + icon('check') + 'Running 18.4 km · conversational effort held</li></ul>' },
      projections: { eyebrow: 'Projections · Estimate', title: 'Where the current trend leads', body: '<p>If the last four weeks continue unchanged, estimated Bench Press 1RM could reach about <strong>96 kg</strong> in six weeks and weekly running distance about <strong>19.5 km</strong>.</p><div class="pf-info-grid"><div><span>Bench e1RM · 6 weeks</span><strong>≈ 96 kg</strong></div><div><span>Running · 6 weeks</span><strong>≈ 19.5 km / week</strong></div></div><p class="pf-footnote">A projection is an estimate from the current synthetic trend, not a promise or a medical prediction. Recovery, missed sessions and program changes will move it.</p>' },
      'set-effort': { eyebrow: 'Set effort', title: 'How hard sets are being taken', body: '<p>Effort is recorded relative to failure using reps in reserve (RIR). RIR 0 is valid and means the set reached failure.</p><div class="pf-effort-summary">' + effortBars + '</div><p class="pf-footnote">Optional effort sets are kept separate and never estimated from load.</p>' },
    }[tool];
    if (!content) return;
    PF.openSheet(ui, { eyebrow: content.eyebrow, title: content.title, body: content.body, footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' });
  };
  PF.openCustomRange = function (ui) {
    const current = ui.mem.progress.customRange || { start: '2026-11-02', end: '2026-11-30' };
    PF.openSheet(ui, {
      eyebrow: 'Progress · Date range', title: 'Choose a custom range',
      body: '<p>Compare any period after your first logged activity. Dates use your local calendar.</p><div class="pf-date-range"><label class="pf-field"><span>Start date</span><input type="date" data-pf-custom-start value="' + esc(current.start) + '" aria-label="Start date"></label><label class="pf-field"><span>End date</span><input type="date" data-pf-custom-end value="' + esc(current.end) + '" aria-label="End date"></label></div><p class="pf-footnote">Prototype preview uses synthetic values mapped into the selected date range; no production calculation is changed.</p>',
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
  PF.ensureProgramMeta = function (program) {
    const p = program;
    if (!p.description) p.description = p.id === 'hybrid-16' ? 'Longer endurance build with a planned deload and race preparation.' : 'Balanced strength and aerobic base across the week.';
    if (!p.progression) p.progression = { mode: 'double', rule: 'Add 2.5 kg when all sets reach the top of the rep range at target RIR', loadStep: 2.5, deloadEvery: 4, deloadDrop: 40, deloadSets: 2 };
    if (!p.schedule) p.schedule = { mon: 'Upper Strength', tue: 'Lower Strength', wed: 'Recovery', thu: 'Push + Easy Run', fri: 'Recovery', sat: 'Long Run', sun: 'Rest' };
    if (!Array.isArray(p.routines) || !p.routines.length) {
      const lib = PD.routineLibrary || {};
      p.routines = Object.keys(lib).slice(0, 4).map((k) => JSON.parse(JSON.stringify(lib[k])));
    }
    return p;
  };
  PF.SCREENS.plans = function plans(ui) {
    const sc = ui.scenario;
    if (sc.empty) {
      return '<div class="pf-page pf-plans pf-plans--b1">' + PF.pageHead(ui, { title: 'Plans', sub: '' }) +
        '<div class="pf-card pf-empty-page">' + PF.emptyState({ icon: 'layers', title: 'No active program yet', body: 'Choose a structured program, create your own, or start with one routine. You can change or pause a program at any time.', action: '<div class="pf-empty-actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="open-discover-programs">' + icon('layers') + 'Discover programs</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="open-program-editor-new">' + icon('plus') + 'Create program</button></div>' }, ui) + '</div></div>';
    }
    const program = PF.ensureProgramMeta(currentProgram(ui));
    const cells = planCells(ui);
    const selected = cells.find((c) => c.iso === ui.mem.selectedDay) || cells[0];
    const view = ui.mem.planView || 'week';
    const currentWeek = program.currentWeek || 1;
    const weeks = program.weeks;
    const phases = program.phases && program.phases.length ? program.phases : [{ name: 'Build', start: 1, end: weeks, state: 'current', detail: 'Progressive training block.' }];
    const phaseNow = phases.find((p) => currentWeek >= p.start && currentWeek <= p.end) || phases[0];
    const weekNodes = Array.from({ length: weeks }, (_, i) => {
      const w = i + 1;
      const phase = phases.find((p) => w >= p.start && w <= p.end);
      const state = w < currentWeek ? 'done' : w === currentWeek ? 'current' : 'upcoming';
      const isDeload = phase && phase.name === 'Deload';
      return '<li class="pf-tlnode pf-tlnode--' + state + (isDeload ? ' is-deload' : '') + '" aria-label="Week ' + w + ', ' + esc(phase ? phase.name : '') + ', ' + state + '"><span class="pf-tlnode__dot">' + (state === 'done' ? icon('check') : isDeload ? icon('layers') : w) + '</span><small>W' + w + '</small></li>';
    }).join('');
    const phaseHtml = phases.map((p) => '<span class="pf-phase' + (p.state === 'current' ? ' is-current' : p.state === 'done' ? ' is-done' : '') + (p.name === 'Deload' ? ' is-deload' : '') + '"><strong>' + esc(p.name) + '</strong><em>W' + p.start + (p.end !== p.start ? '–' + p.end : '') + '</em></span>').join('');
    const timelineFill = weeks > 1 ? ((Math.min(currentWeek, weeks) - 1) / (weeks - 1)) * 100 : 0;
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
    const selectedLabel = new Date(selected.iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
    const disSel = PF.disc(selected.discipline);
    const selectedBtn = selected.isToday && selected.type === 'strength'
      ? '<button type="button" class="pf-btn pf-btn--primary" data-pf-action="start-today" data-kind="strength">' + icon('play') + 'Start ' + esc(selected.title) + '</button>'
      : selected.type === 'rest' ? '' : selected.type === 'recovery'
        ? '<button type="button" class="pf-btn pf-btn--tonal" data-pf-nav="checkin">' + icon('heartPulse') + 'Open daily check-in</button>'
        : '<button type="button" class="pf-btn pf-btn--tonal" data-pf-action="preview-day" data-day="' + selected.iso + '">' + icon('eye') + 'Session details</button>';
    const futureMilestones = phases.filter((p) => p.state !== 'done').map((p) => '<li><span class="pf-milestone__dot"></span><div><strong>' + esc(p.name) + (p.state === 'current' ? ' · now' : '') + '</strong><small>W' + p.start + (p.end !== p.start ? '–' + p.end : '') + ' · ' + esc(p.detail || '') + '</small></div></li>').join('');
    const adherence = D.plans.adhesions;
    return '<div class="pf-page pf-plans pf-plans--b1">' +
      PF.pageHead(ui, { title: 'Plans', sub: '' }) +
      '<section class="pf-card pf-program-overview" aria-labelledby="pf-program-title">' +
        '<div class="pf-program-id"><div class="pf-program-id__icon">' + icon('layers') + '</div><div class="pf-program-id__text"><p class="pf-eyebrow">Active program · Week ' + currentWeek + ' of ' + weeks + ' · ' + esc(phaseNow.name) + '</p><h2 id="pf-program-title">' + esc(program.name) + '</h2><p class="pf-card__sub">' + esc(program.goal) + ' · ' + weeks + ' weeks · ' + (program.routines ? program.routines.length : 0) + ' routines</p></div><div class="pf-program-id__actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="open-program-editor">' + icon('edit') + 'Edit program</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="program-switch">' + icon('swap') + 'Switch</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="program-menu" aria-label="Program actions">' + icon('more') + '</button></div></div>' +
        '<div class="pf-timeline-block">' +
          '<div class="pf-timeline-head"><span class="pf-toolbar-label" id="pf-timeline-label">Progression timeline</span><span class="pf-timeline-hint">' + (weeks > 8 ? weeks + ' weeks · scroll →' : weeks + ' weeks') + '</span></div>' +
          '<div class="pf-timeline-scroll' + (weeks > 8 ? ' is-long' : '') + '" tabindex="0" role="group" aria-label="Program timeline, ' + weeks + ' weeks"><div class="pf-timeline" style="--weeks:' + weeks + '"><div class="pf-timeline__rail"><span style="width:' + timelineFill + '%"></span></div><ol class="pf-timeline__weeks">' + weekNodes + '</ol></div></div>' +
          (weeks > 8 ? '<div class="pf-timeline-nav"><button type="button" class="pf-textbtn" data-pf-action="timeline-scroll" data-dir="-1">' + icon('chevronLeft') + 'Earlier weeks</button><button type="button" class="pf-textbtn" data-pf-action="timeline-scroll" data-dir="1">Later weeks' + icon('chevronRight') + '</button></div>' : '') +
          '<div class="pf-phases">' + phaseHtml + '</div>' +
          '<p class="pf-card__note"><strong>' + esc(phaseNow.name) + ':</strong> ' + esc(phaseNow.detail || '') + '</p>' +
        '</div>' +
      '</section>' +
      '<div class="pf-plans-grid">' +
        '<div class="pf-plans-main"><section class="pf-card pf-calcard pf-calcard--b1" aria-labelledby="pf-cal-title">' +
            '<div class="pf-card__head"><div><h2 id="pf-cal-title">Schedule</h2><p class="pf-card__sub">' + (view === 'month' ? 'December 2026' : 'Week of 30 November') + '</p></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Calendar view"><button type="button" class="pf-seg__btn" data-pf-action="plan-view" data-view="week" aria-pressed="' + (view === 'week') + '">Week</button><button type="button" class="pf-seg__btn" data-pf-action="plan-view" data-view="month" aria-pressed="' + (view === 'month') + '">Month</button></div></div>' +
            (view === 'week'
              ? '<div class="pf-agenda" role="group" aria-label="Week of 30 November">' + weekRows + '</div>'
              : '<div class="pf-month-dows" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="pf-month-grid" role="group" aria-label="December 2026">' + monthCells + '</div><div class="pf-callegend"><span><i class="pf-c-strength"></i>Strength</span><span><i class="pf-c-running"></i>Running</span><span><i class="pf-c-conditioning"></i>Conditioning</span><span><i class="pf-c-recovery"></i>Recovery</span></div>') +
          '</section></div>' +
        '<aside class="pf-plans-side">' +
          '<section class="pf-card pf-selected-day pf-selected-day--b1" aria-live="polite"><div class="pf-card__head"><div><p class="pf-eyebrow">Selected day</p><h3>' + esc(selectedLabel) + '</h3></div><span class="pf-disc-icon ' + disSel.cls + '">' + icon(disSel.icon) + '</span></div><h2>' + esc(selected.title) + '</h2><p class="pf-selected-meta">' + esc(selected.meta) + (selected.isToday ? ' · Today' : '') + (selected.moved ? ' · Moved' : '') + '</p><div class="pf-selected-actions">' + (selectedBtn || '') + '<button type="button" class="pf-btn pf-btn--ghost" data-pf-action="coach-action" data-kind="missed">' + icon('calendar') + 'Reschedule</button></div><button type="button" class="pf-linkbtn" data-pf-action="open-program-editor" data-tab="schedule">' + icon('sliders') + 'Edit weekly schedule</button></section>' +
          '<section class="pf-card pf-plans-insight" aria-labelledby="pf-insight-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-insight-title">Block progress</p></div><span class="pf-chip pf-chip--sm pf-chip--good">' + icon('trendUp') + 'On track</span></div><div class="pf-adherence__body"><div class="pf-adherence__ring">' + PF.ring(adherence.adherencePct, { size: 78, stroke: 7, className: 'pf-ring', label: 'Adherence ' + adherence.adherencePct + ' percent' }) + '<strong>' + adherence.adherencePct + '<small>%</small></strong></div><dl><div><dt>Key sessions</dt><dd>' + adherence.completed + ' / ' + adherence.total + '</dd></div><div><dt>Streak</dt><dd>' + (adherence.streakWeeks || 0) + ' weeks</dd></div><div><dt>This week</dt><dd>' + sc.weekDone + ' / ' + Math.max(1, sc.weekTotal) + '</dd></div></dl></div><div class="pf-plans-milestones"><p class="pf-eyebrow">Upcoming phases</p><ul class="pf-milestone-list">' + futureMilestones + '</ul></div></section>' +
        '</aside>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['timeline-scroll'] = function (ui, el) {
    const scroller = ui.app.querySelector('.pf-timeline-scroll');
    const dir = Number(el.dataset.dir) || 1;
    if (scroller) scroller.scrollBy({ left: dir * Math.max(120, scroller.clientWidth * 0.6), behavior: 'smooth' });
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
        { label: 'Edit phases & details', desc: 'Name, length, blocks and phases', icon: 'edit', onSelect: () => PF.openProgramEditor(ui, 'edit', 'phases') },
        { label: 'Edit weekly schedule', desc: 'Assign routines to weekdays', icon: 'calendar', onSelect: () => PF.openProgramEditor(ui, 'edit', 'schedule') },
        { label: 'Manage routines', desc: 'Edit exercises, sets, rest and supersets', icon: 'list', onSelect: () => PF.openProgramEditor(ui, 'edit', 'routines') },
        { label: 'Progression & deloads', desc: 'Rules, load steps and deload behaviour', icon: 'trendUp', onSelect: () => PF.openProgramEditor(ui, 'edit', 'progression') },
        { label: 'Discover programs', desc: 'Browse structured programs', icon: 'compass', onSelect: () => PF.openDiscoverPrograms(ui) },
        { label: 'Create new program', desc: 'Start from a blank program', icon: 'plusCircle', onSelect: () => PF.openProgramEditor(ui, 'new') },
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
      ui.mem.editor.program = {
        id: 'custom-new', name: 'New program', goal: 'Custom training plan', description: 'Describe the focus for this program.',
        weeks: 4, currentWeek: 1,
        phases: [{ name: 'Foundation', start: 1, end: 2, duration: 2, state: 'current', detail: 'Build a consistent base.' }, { name: 'Build', start: 3, end: 4, duration: 2, state: 'upcoming', detail: 'Progress load gradually.' }],
        schedule: { mon: 'Upper Strength', tue: 'Rest', wed: 'Lower Strength', thu: 'Recovery', fri: 'Rest', sat: 'Long Run', sun: 'Rest' },
        routines: [Object.assign({}, JSON.parse(JSON.stringify(PD.routineLibrary.upper)), { id: 'routine-day-1', title: 'Day 1 · Full body' })],
        progression: { mode: 'double', rule: 'Add 2.5 kg when all sets reach top of range at target RIR', loadStep: 2.5, deloadEvery: 4, deloadDrop: 40, deloadSets: 2 },
      };
    } else {
      const p = PF.ensureProgramMeta(JSON.parse(JSON.stringify(currentProgram(ui))));
      p.phases.forEach((ph) => { if (!ph.duration) ph.duration = Math.max(1, (ph.end || ph.start || 1) - (ph.start || 1) + 1); });
      ui.mem.editor.program = p;
    }
    ui.mem.editor.routineId = null; ui.mem.editor.routineDraft = null; ui.mem.editor.exerciseId = null;
    ui.mem.editor.dirty = false;
    ui.navigate('program-editor');
  };
  PF.ACTIONS['open-program-editor'] = function (ui, el) { PF.openProgramEditor(ui, 'edit', el && el.dataset.tab); };
  PF.ACTIONS['open-program-editor-new'] = function (ui) { PF.openProgramEditor(ui, 'new'); };
})();
