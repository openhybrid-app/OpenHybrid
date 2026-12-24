/* OpenHybrid Performance (B+) — extended application screens. */
(function () {
  'use strict';
  const PF = window.PF;
  const esc = PF.esc;
  const icon = PF.icon;
  const D = PF.D;
  const PD = window.PF_DATA;
  const ROUTINES = PF.ROUTINES || [];

  function routeSvg(route, opts) {
    const o = Object.assign({ progress: 1, label: 'Synthetic park loop route', live: false }, opts || {});
    const pts = route.map(([x, y]) => [10 + (x / 390) * 340, 8 + (y / 250) * 218]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    return '<svg class="pf-route" viewBox="0 0 360 240" role="img" aria-label="' + esc(o.label) + '">' +
      '<rect class="pf-route__bg" x="0" y="0" width="360" height="240" rx="14"/>' +
      '<path class="pf-route__water" d="M250 156c24-14 55-8 74 10s15 42-12 50-58-2-72-22-10-28 10-38Z"/>' +
      '<path class="pf-route__park" d="M38 34c30-14 82-12 112 8s24 52-6 70-78 18-108-4S8 48 38 34Z"/>' +
      '<path class="pf-route__road" d="M-10 85C60 70 90 112 160 102s90-58 212-40M20 235c30-62 78-62 124-36s86 42 146 8M118 0c-6 60 22 90 16 154s-28 52-24 100"/>' +
      '<path class="pf-route__road pf-route__road--minor" d="M0 160c74-12 118 14 180 2s100-24 190-12M58 0c12 50 44 68 42 122M280 0c-12 70 8 112-14 160s-2 52 12 90"/>' +
      '<path class="pf-route__path" d="' + d + '"/>' +
      (o.live ? '<path class="pf-route__live" d="' + d + '" pathLength="100" stroke-dasharray="' + Math.max(0, Math.min(100, o.progress)) + ' 100"/>' : '') +
      '<circle class="pf-route__start" cx="' + pts[0][0].toFixed(1) + '" cy="' + pts[0][1].toFixed(1) + '" r="5"/>' +
      '<circle class="pf-route__end" cx="' + pts[pts.length - 1][0].toFixed(1) + '" cy="' + pts[pts.length - 1][1].toFixed(1) + '" r="5.5"/>' +
      '<text class="pf-route__maptext" x="58" y="62">Synthetic Park</text><text class="pf-route__maptext pf-route__maptext--water" x="282" y="188">Lake</text>' +
      '</svg>';
  }
  PF.routeSvg = routeSvg;

  // ═════════════════════════════════════════════════════════════════════════
  // HISTORY
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.history = function history(ui) {
    if (ui.athleteState === 'empty') {
      return '<div class="pf-page">' + PF.pageHead(ui, { title: 'History', sub: 'Every completed strength, running, conditioning and recovery record.' }) +
        '<div class="pf-card pf-empty-page">' + PF.emptyState({ icon: 'history', title: 'No activity history yet', body: 'Completed workouts and runs will appear here as an exact record. Nothing is pre-filled or estimated.', action: '<button type="button" class="pf-btn pf-btn--primary" data-pf-nav="train">' + icon('play') + 'Start a workout</button>' }) + '</div></div>';
    }
    const filter = ui.mem.historyFilter || 'all';
    const q = (ui.mem.historySearch || '').trim().toLowerCase();
    const filters = [['all', 'All'], ['strength', 'Strength'], ['running', 'Running'], ['conditioning', 'Conditioning'], ['recovery', 'Recovery'], ['mobility', 'Mobility']];
    const filtered = PD.history.filter((h) => (filter === 'all' || h.discipline === filter) && (!q || (h.title + ' ' + h.subtitle + ' ' + h.stats.map((s) => s.value).join(' ')).toLowerCase().includes(q)));
    const selected = PD.history.find((h) => h.id === ui.mem.historySelected) || filtered[0] || PD.history[0];
    const rows = filtered.map((h) => {
      const dis = PF.disc(h.discipline);
      const active = selected && h.id === selected.id;
      return '<li class="pf-history-row' + (active ? ' is-selected' : '') + '"><button type="button" class="pf-history-row__main" data-pf-action="history-select" data-id="' + h.id + '" aria-pressed="' + active + '">' +
        '<span class="pf-history-row__date"><strong>' + esc(h.dateLabel.split(' ')[0]) + '</strong><small>' + esc(h.dateLabel.split(' ').slice(1).join(' ')) + '</small></span>' +
        '<span class="pf-disc-icon ' + dis.cls + '">' + icon(dis.icon) + '</span>' +
        '<span class="pf-history-row__info"><strong>' + esc(h.title) + (h.pr ? ' <em class="pf-prbadge">' + icon('award') + (h.prLabel ? esc(h.prLabel) : 'PR') + '</em>' : '') + '</strong><small>' + esc(h.subtitle) + '</small><span class="pf-history-row__stats">' + h.stats.map((s) => '<span><small>' + esc(s.label) + '</small><strong>' + esc(s.value) + '</strong></span>').join('') + '</span><span class="pf-history-row__source">' + esc(h.source) + (h.status === 'Missed' ? ' · Missed' : '') + '</span></span>' +
      '</button>' + icon('chevronRight') + '</li>';
    }).join('');
    const summary = '<div class="pf-stat-grid pf-stat-grid--3">' +
      PF.statTile({ label: 'Logged sessions', value: String(PD.history.length), foot: '<span>All disciplines</span>', icon: 'history', color: 'pf-c-accent' }) +
      PF.statTile({ label: 'Strength volume', value: '22.6 t', foot: '<span>Last 4 weeks</span>', icon: 'dumbbell', color: 'pf-c-strength' }) +
      PF.statTile({ label: 'Running distance', value: '27.3 km', foot: '<span>Last 4 weeks</span>', icon: 'run', color: 'pf-c-running' }) +
    '</div>';
    let detail = '';
    if (selected) {
      const dis = PF.disc(selected.discipline);
      const isRun = selected.discipline === 'running';
      detail = '<section class="pf-card pf-history-detail" aria-live="polite"><div class="pf-card__head"><div><p class="pf-eyebrow">' + esc(selected.dateLabel) + ' · ' + esc(selected.source) + '</p><h2>' + esc(selected.title) + '</h2><p class="pf-card__sub">' + esc(selected.subtitle) + '</p></div><span class="pf-disc-icon ' + dis.cls + '">' + icon(dis.icon) + '</span></div>' +
        '<div class="pf-history-detail__stats">' + selected.stats.map((s) => '<div><span>' + esc(s.label) + '</span><strong>' + esc(s.value) + '</strong></div>').join('') + '</div>' +
        (selected.pr ? '<p class="pf-prline">' + icon('award') + '<span><strong>Personal record</strong> ' + esc(selected.prLabel || 'New best') + '</span></p>' : '') +
        (isRun ? '<div class="pf-history-map">' + routeSvg(PD.runRoute, { label: 'Synthetic route for ' + selected.title }) + '</div>' : '<ul class="pf-history-detail__list">' + (selected.id === 'upper-strength' ? ['Barbell Bench Press · 4 × 5 @ 80 kg', 'Barbell Row · 3 × 8 @ 70 kg', 'Overhead Press · 3 × 5 @ 45 kg'] : selected.id === 'lower-strength' ? ['Back Squat · 4 × 5 @ 102.5 kg', 'Romanian Deadlift · 3 × 8 @ 82.5 kg', 'Walking Lunge · 3 × 10 @ 22.5 kg'] : ['Exercise details recorded with this session']).map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>') +
        '<div class="pf-history-detail__actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="open-activity" data-activity="' + selected.id + '">' + icon('external') + 'Open full detail</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="share">' + icon('share') + 'Share</button></div>' +
      '</section>';
    }
    return '<div class="pf-page pf-history">' +
      PF.pageHead(ui, { title: 'Activity History', sub: 'Every completed strength, running, conditioning and recovery record.', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-action="import-activity">' + icon('upload') + 'Import FIT</button>' }) +
      summary +
      '<div class="pf-filtercard"><div class="pf-search"><label class="pf-sr-only" for="pf-history-search">Search activities</label>' + icon('search') + '<input id="pf-history-search" type="search" placeholder="Search activities, exercises or stats" value="' + esc(ui.mem.historySearch || '') + '" data-pf-input="history-search" autocomplete="off"></div><div class="pf-tabs pf-tabs--scroll" role="group" aria-label="Filter by discipline">' + filters.map(([id, label]) => '<button type="button" data-pf-action="history-filter" data-filter="' + id + '" aria-pressed="' + (filter === id) + '">' + label + '</button>').join('') + '</div></div>' +
      '<div class="pf-history-layout">' +
        (rows ? '<section class="pf-card pf-history-list" aria-label="Activities"><p class="pf-resultcount">' + filtered.length + ' activit' + (filtered.length === 1 ? 'y' : 'ies') + (q ? ' matching “' + esc(ui.mem.historySearch) + '”' : '') + '</p><ul>' + rows + '</ul></section>' : '<section class="pf-card pf-history-list">' + PF.emptyState({ icon: 'search', title: 'No activities match these filters', body: 'Try a different search term or clear the filters to see every logged activity.', action: '<button type="button" class="pf-btn pf-btn--tonal" data-pf-action="history-clear">Clear filters</button>' }) + '</section>') +
        detail +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['history-filter'] = function (ui, el) { ui.mem.historyFilter = el.dataset.filter; ui.draw('[data-pf-action="history-filter"][data-filter="' + el.dataset.filter + '"]'); };
  PF.ACTIONS['history-search'] = function (ui, el) { ui.mem.historySearch = el.value; ui.draw('#pf-history-search', { caretEnd: true }); };
  PF.ACTIONS['history-clear'] = function (ui) { ui.mem.historyFilter = 'all'; ui.mem.historySearch = ''; ui.draw('#pf-history-search'); };
  PF.ACTIONS['history-select'] = function (ui, el) {
    const item = PD.history.find((h) => h.id === el.dataset.id);
    if (!item) return;
    ui.mem.historySelected = item.id;
    if (ui.viewport.width < 980) {
      ui.mem.selectedActivity = item.id;
      const isRun = item.discipline === 'running' || item.id.includes('run');
      ui.navigate(isRun ? 'running-detail' : item.discipline === 'strength' ? 'strength-detail' : 'history');
      return;
    }
    ui.draw('[data-pf-action="history-select"][data-id="' + item.id + '"]');
  };
  PF.ACTIONS['import-activity'] = function (ui) {
    PF.openSheet(ui, {
      eyebrow: 'Import activity', title: 'Import a FIT file',
      body: '<div class="pf-dropzone">' + icon('upload') + '<strong>Choose a .fit activity file</strong><span>Files are read on this device and never uploaded.</span><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="import-preview">Choose file</button></div><p class="pf-footnote">Import preview will classify the activity and check for duplicates before anything is saved.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button>',
    });
  };
  PF.ACTIONS['import-preview'] = function (ui) {
    PF.closeOverlays(ui);
    PF.openSheet(ui, {
      eyebrow: 'Import preview', title: 'Synthetic-Trail-Run.fit',
      body: '<div class="pf-info-grid"><div><span>Detected</span><strong>Running · outdoor</strong></div><div><span>Duration</span><strong>00:38:12</strong></div><div><span>Distance</span><strong>7.1 km</strong></div><div><span>Duplicate check</span><strong>No match found</strong></div></div><p>This is a synthetic preview. Importing would add one running record to History; nothing is attached automatically.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="import-confirm">Import 1 activity</button>',
    });
  };
  PF.ACTIONS['import-confirm'] = function (ui) { PF.closeOverlays(ui); PF.toast(ui, 'Synthetic FIT preview imported (prototype)'); };

  // ═════════════════════════════════════════════════════════════════════════
  // STRENGTH DETAIL
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS['strength-detail'] = function strengthDetail(ui) {
    const item = PD.history.find((h) => h.id === (ui.mem.selectedActivity || 'upper-strength')) || PD.history.find((h) => h.id === 'upper-strength');
    const isUpper = item.id === 'upper-strength';
    const sets = isUpper ? [
      { name: 'Barbell Bench Press', muscle: 'Chest · Triceps', sets: [{ n: 1, w: 80, r: 5, rir: 2 }, { n: 2, w: 80, r: 5, rir: 2 }, { n: 3, w: 80, r: 5, rir: 2 }, { n: 4, w: 80, r: 5, rir: 1 }], pr: '80 kg × 5' },
      { name: 'Barbell Row', muscle: 'Back · Biceps', sets: [{ n: 1, w: 70, r: 8, rir: 2 }, { n: 2, w: 70, r: 8, rir: 2 }, { n: 3, w: 70, r: 8, rir: 2 }] },
      { name: 'Overhead Press', muscle: 'Shoulders · Triceps', sets: [{ n: 1, w: 45, r: 5, rir: 2 }, { n: 2, w: 45, r: 5, rir: 2 }, { n: 3, w: 45, r: 5, rir: 2 }] },
    ] : [
      { name: 'Back Squat', muscle: 'Quadriceps · Glutes', sets: [{ n: 1, w: 102.5, r: 5, rir: 2 }, { n: 2, w: 102.5, r: 5, rir: 2 }, { n: 3, w: 102.5, r: 5, rir: 2 }, { n: 4, w: 102.5, r: 5, rir: 2 }], pr: '102.5 kg × 5' },
      { name: 'Romanian Deadlift', muscle: 'Hamstrings · Glutes', sets: [{ n: 1, w: 82.5, r: 8, rir: 2 }, { n: 2, w: 82.5, r: 8, rir: 2 }, { n: 3, w: 82.5, r: 8, rir: 2 }] },
      { name: 'Walking Lunge', muscle: 'Quadriceps · Glutes', sets: [{ n: 1, w: 22.5, r: 10, rir: 2 }, { n: 2, w: 22.5, r: 10, rir: 2 }, { n: 3, w: 22.5, r: 10, rir: 2 }] },
    ];
    const setTables = sets.map((ex) => '<div class="pf-detail-ex"><div class="pf-detail-ex__head"><div><h3>' + esc(ex.name) + '</h3><span>' + esc(ex.muscle) + '</span></div>' + (ex.pr ? PF.chip('PR ' + ex.pr, 'pf-chip--record', 'award') : '') + '</div><div class="pf-table-wrap"><table class="pf-table pf-table--compact"><thead><tr><th scope="col">Set</th><th scope="col">Weight</th><th scope="col">Reps</th><th scope="col">Effort</th><th scope="col">State</th></tr></thead><tbody>' + ex.sets.map((s) => '<tr><th scope="row">' + s.n + '</th><td>' + s.w + ' kg</td><td>' + s.r + '</td><td>RIR ' + s.rir + '</td><td><span class="pf-setstatus pf-setstatus--done">' + icon('check') + 'Done</span></td></tr>').join('') + '</tbody></table></div></div>').join('');
    return '<div class="pf-page pf-activity-detail">' +
      PF.pageHead(ui, { eyebrow: 'Strength activity · ' + esc(item.dateLabel) + ' · ' + esc(item.source), title: isUpper ? 'Upper Strength' : 'Lower Strength', sub: 'Synthetic Hybrid Build · Week 4 · Build block', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="share">' + icon('share') + 'Share</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="activity-menu" aria-label="Activity actions">' + icon('more') + '</button>' }) +
      '<div class="pf-detail-summary"><div class="pf-stat-grid pf-stat-grid--4">' +
        PF.statTile({ label: 'Duration', value: isUpper ? '55:12' : '60:05', foot: '<span>Recorded session time</span>', icon: 'clock' }) +
        PF.statTile({ label: 'Strength volume', value: isUpper ? '5,880 kg' : '6,910 kg', foot: '<span>Load × reps</span>', icon: 'dumbbell', color: 'pf-c-strength' }) +
        PF.statTile({ label: 'Working sets', value: '10', foot: '<span>Completed</span>', icon: 'list', color: 'pf-c-strength' }) +
        PF.statTile({ label: 'Exercises', value: '3', foot: '<span>No skipped sets</span>', icon: 'layers', color: 'pf-c-strength' }) +
      '</div>' + (item.pr ? '<div class="pf-prbanner">' + icon('award') + '<div><strong>New personal record</strong><span>' + (isUpper ? 'Bench Press 80 kg × 5 · estimated 1RM 93.3 kg' : 'Back Squat 102.5 kg × 5 · estimated 1RM 119.6 kg') + '</span></div></div>' : '') + '</div>' +
      '<div class="pf-detail-grid">' +
        '<section class="pf-card pf-detail-sets" aria-labelledby="pf-detail-ex-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-detail-ex-title">Exercise breakdown</p><p class="pf-card__sub">Completed working sets · effort recorded</p></div><span class="pf-chip pf-chip--sm">' + (isUpper ? 'Upper' : 'Lower') + '</span></div>' + setTables + '</section>' +
        '<aside class="pf-detail-side">' +
          '<section class="pf-card pf-detail-focus"><div class="pf-card__head"><div><p class="pf-eyebrow">Muscle focus</p><p class="pf-card__sub">Working sets in this session</p></div></div><div class="pf-body-map pf-body-map--compact">' + PF.bodyMap(isUpper ? D.progress.muscle.slice(0, 4) : D.progress.muscle.slice(1, 5)) + '</div><div class="pf-focus-list">' + (isUpper ? ['Chest · 4 sets', 'Back · 3 sets', 'Shoulders · 3 sets'] : ['Quadriceps · 4 sets', 'Hamstrings · 3 sets', 'Glutes · 3 sets']).map((l) => '<span>' + icon('check') + l + '</span>').join('') + '</div></section>' +
          '<section class="pf-card pf-detail-notes"><div class="pf-card__head"><p class="pf-eyebrow">Session note</p></div><p>“Felt strong today. Bar speed stayed quick on bench and row; kept the last bench set at RIR 1.”</p><div class="pf-detail-tags"><span>' + icon('moon') + 'Slept 7h 48m</span><span>' + icon('heartPulse') + 'Readiness 82</span></div></section>' +
        '</aside>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['activity-menu'] = function (ui) {
    PF.openMenu(ui, {
      title: 'Activity actions',
      items: [
        { label: 'Share activity', icon: 'share', onSelect: () => ui.navigate('share') },
        { label: 'Edit workout', icon: 'edit', onSelect: () => PF.openSheet(ui, { eyebrow: 'Edit workout', title: 'Edit recorded session', body: '<p>Editing an existing session keeps its original date and updates the record in place. In the app this uses the existing set logger and save path.</p><div class="pf-info-grid"><div><span>Session</span><strong>Upper Strength</strong></div><div><span>Sets</span><strong>10 recorded</strong></div></div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="activity-edit-demo">Open editor</button>' }) },
        { label: 'Delete activity', icon: 'trash', danger: true, onSelect: () => PF.openDialog(ui, { title: 'Delete this activity?', message: 'This removes the strength session from History. It does not change your active program. In the app this action offers an Undo bar after deleting.', confirmLabel: 'Delete activity', tone: 'danger', onConfirm: () => { PF.closeOverlays(ui); PF.toast(ui, 'Activity deleted (prototype)', 'danger'); ui.navigate('history'); } }) },
      ],
    });
  };
  PF.ACTIONS['activity-edit-demo'] = function (ui) { PF.closeOverlays(ui); PF.toast(ui, 'Recorded session editor ready (prototype)'); };

  // ═════════════════════════════════════════════════════════════════════════
  // RUNNING DETAIL
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS['running-detail'] = function runningDetail(ui) {
    const splits = PD.longRunSplits;
    const maxPace = 340;
    const splitRows = splits.map((s) => '<tr><th scope="row">' + s.km + '</th><td>' + esc(s.pace) + '</td><td>' + esc(s.time) + '</td><td>' + s.hr + ' bpm</td><td><span class="pf-splitbar" aria-hidden="true"><span style="width:' + Math.round(100 - (parseInt(s.pace.split(':')[0], 10) * 60 + parseInt(s.pace.split(':')[1], 10) - 290) / (maxPace - 290) * 70) + '%"></span></span></td></tr>').join('');
    return '<div class="pf-page pf-activity-detail pf-run-detail">' +
      PF.pageHead(ui, { eyebrow: 'Running activity · Sat 28 Nov 2026 · Logged in app', title: 'Long Run', sub: 'Aerobic base · conversational effort · synthetic park loop', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="share">' + icon('share') + 'Share</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="run-detail-menu" aria-label="Activity actions">' + icon('more') + '</button>' }) +
      '<div class="pf-stat-grid pf-stat-grid--4">' +
        PF.statTile({ label: 'Distance', value: '12.4 km', foot: '<span>Outdoor GPS</span>', icon: 'route', color: 'pf-c-running' }) +
        PF.statTile({ label: 'Time', value: '1:04:18', foot: '<span>Moving time</span>', icon: 'clock', color: 'pf-c-running' }) +
        PF.statTile({ label: 'Average pace', value: '5:11 /km', foot: '<span>Last km 4:58</span>', icon: 'trendUp', color: 'pf-c-running' }) +
        PF.statTile({ label: 'Average HR', value: '152 bpm', foot: '<span>Max 159 bpm</span>', icon: 'heartPulse', color: 'pf-c-recovery' }) +
      '</div>' +
      '<div class="pf-run-detail-grid">' +
        '<section class="pf-card pf-route-card" aria-labelledby="pf-route-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-route-title">Route</p><p class="pf-card__sub">Locally drawn synthetic route · no map tiles loaded</p></div><span class="pf-chip pf-chip--sm pf-c-running">12.4 km</span></div>' + routeSvg(PD.runRoute, { label: 'Synthetic park loop for Long Run, 12.4 kilometres' }) + '<div class="pf-route-meta"><span>' + icon('mapPin') + 'Synthetic Park loop</span><span>' + icon('trendUp') + '+86 m elevation</span><span>' + icon('heartPulse') + '152 bpm avg</span></div></section>' +
        '<section class="pf-card pf-splits-card" aria-labelledby="pf-splits-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-splits-title">Splits</p><p class="pf-card__sub">Pace, elapsed time and heart rate per kilometre</p></div></div><div class="pf-table-wrap"><table class="pf-table pf-splits-table"><thead><tr><th scope="col">Km</th><th scope="col">Pace</th><th scope="col">Elapsed</th><th scope="col">HR</th><th scope="col">Pace</th></tr></thead><tbody>' + splitRows + '</tbody></table></div></section>' +
      '</div>' +
      '<div class="pf-detail-grid pf-detail-grid--even">' +
        '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Session note</p></div><p>Steady conversational effort throughout. Kept the last two kilometres slightly quicker without pushing above RPE 5.</p></section>' +
        '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Conditions & gear</p></div><div class="pf-info-grid"><div><span>Weather</span><strong>14°C · light cloud</strong></div><div><span>Shoes</span><strong>Road trainers · 68 km</strong></div><div><span>Surface</span><strong>Path & road</strong></div><div><span>Source</span><strong>Logged in app</strong></div></div></section>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['run-detail-menu'] = function (ui) {
    PF.openMenu(ui, {
      title: 'Run actions',
      items: [
        { label: 'Share run', icon: 'share', onSelect: () => ui.navigate('share') },
        { label: 'Add note', icon: 'edit', onSelect: () => PF.openSheet(ui, { eyebrow: 'Run note', title: 'Add a note', body: '<label class="pf-field"><span>Note</span><textarea rows="3" placeholder="How did the run feel?">Steady conversational effort throughout.</textarea></label>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="simple-save-toast" data-message="Run note saved">Save note</button>' }) },
        { label: 'Delete run', icon: 'trash', danger: true, onSelect: () => PF.openDialog(ui, { title: 'Delete this run?', message: 'The run and its route will be removed from History. This cannot be undone after the Undo bar closes.', confirmLabel: 'Delete run', tone: 'danger', onConfirm: () => { PF.closeOverlays(ui); PF.toast(ui, 'Run deleted (prototype)', 'danger'); ui.navigate('history'); } }) },
      ],
    });
  };
  PF.ACTIONS['simple-save-toast'] = function (ui, el) { PF.closeOverlays(ui); PF.toast(ui, el.dataset.message || 'Saved'); };

  // ═════════════════════════════════════════════════════════════════════════
  // EXERCISE LIBRARY + EXERCISE DETAIL
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.library = function library(ui) {
    const favMap = ui.mem.favourites || {};
    const cat = ui.mem.libraryCategory || 'all';
    const equip = ui.mem.libraryEquip || 'all';
    const q = (ui.mem.librarySearch || '').trim().toLowerCase();
    const categories = [['all', 'All'], ['Strength', 'Strength'], ['Mobility', 'Mobility']];
    const equipment = ['all', 'Barbell', 'Dumbbells', 'Bodyweight', 'Cable'];
    const filtered = PD.exercises.filter((ex) => (cat === 'all' || ex.category === cat) && (equip === 'all' || ex.equipment === equip) && (!q || (ex.name + ' ' + ex.muscle + ' ' + ex.equipment + ' ' + ex.secondary).toLowerCase().includes(q)));
    const selected = PD.exercises.find((ex) => ex.id === (ui.mem.librarySelected || 'barbell-bench-press')) || PD.exercises[0];
    const rows = filtered.map((ex) => {
      const isSel = selected && ex.id === selected.id;
      const fav = !!favMap[ex.id];
      return '<li class="pf-librow' + (isSel ? ' is-selected' : '') + '"><button type="button" class="pf-librow__main" data-pf-action="library-select" data-exercise="' + ex.id + '" aria-pressed="' + isSel + '"><span class="pf-exercise-avatar">' + icon(ex.category === 'Mobility' ? 'body' : 'dumbbell') + '</span><span class="pf-librow__info"><strong>' + esc(ex.name) + '</strong><small>' + esc(ex.muscle) + (ex.secondary && ex.secondary !== '—' ? ' · ' + esc(ex.secondary) : '') + ' · ' + esc(ex.equipment) + '</small></span><span class="pf-chip pf-chip--sm">' + esc(ex.category) + '</span></button><button type="button" class="pf-iconbtn pf-star' + (fav ? ' is-on' : '') + '" data-pf-action="favourite-exercise" data-exercise="' + ex.id + '" aria-pressed="' + fav + '" aria-label="' + (fav ? 'Remove ' + esc(ex.name) + ' from favourites' : 'Add ' + esc(ex.name) + ' to favourites') + '">' + icon('star') + '</button></li>';
    }).join('');
    const preview = '<section class="pf-card pf-lib-preview" aria-live="polite"><div class="pf-card__head"><div><p class="pf-eyebrow">Exercise preview</p><h2>' + esc(selected.name) + '</h2><p class="pf-card__sub">' + esc(selected.muscle) + ' · ' + esc(selected.equipment) + ' · ' + esc(selected.level) + '</p></div><button type="button" class="pf-iconbtn pf-star' + (favMap[selected.id] ? ' is-on' : '') + '" data-pf-action="favourite-exercise" data-exercise="' + selected.id + '" aria-pressed="' + !!favMap[selected.id] + '" aria-label="Toggle favourite">' + icon('star') + '</button></div><p>' + esc(selected.overview) + '</p><dl class="pf-info-grid"><div><span>Best</span><strong>' + esc(selected.best) + '</strong></div><div><span>Last</span><strong>' + esc(selected.last) + '</strong></div><div><span>Est. 1RM</span><strong>' + esc(selected.est) + '</strong></div><div><span>Category</span><strong>' + esc(selected.category) + '</strong></div></dl><ul class="pf-bullet-list">' + selected.cues.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul><div class="pf-lib-preview__actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="open-exercise" data-exercise="' + selected.id + '">' + icon('book') + 'Open exercise guide</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="add-exercise-workout" data-exercise="' + selected.id + '">' + icon('plus') + 'Add to workout</button></div></section>';
    return '<div class="pf-page pf-library">' +
      PF.pageHead(ui, { title: 'Exercise Library', sub: 'Reviewed technique guides, cues and your training history for 5,718 exercises.', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="train">' + icon('dumbbell') + 'Train</button>' }) +
      '<div class="pf-filtercard"><div class="pf-search">' + icon('search') + '<label class="pf-sr-only" for="pf-lib-search">Search exercises</label><input id="pf-lib-search" type="search" placeholder="Search exercises, muscles or equipment" value="' + esc(ui.mem.librarySearch || '') + '" data-pf-input="library-search" autocomplete="off"></div><div class="pf-filterrow"><div class="pf-tabs" role="group" aria-label="Exercise category">' + categories.map(([id, label]) => '<button type="button" data-pf-action="library-category" data-category="' + id + '" aria-pressed="' + (cat === id) + '">' + label + '</button>').join('') + '</div><label class="pf-inline-select"><span>Equipment</span><select data-pf-change="library-equip" aria-label="Filter by equipment">' + equipment.map((eq) => '<option value="' + eq + '"' + (equip === eq ? ' selected' : '') + '>' + (eq === 'all' ? 'All equipment' : eq) + '</option>').join('') + '</select>' + icon('chevronDown') + '</label></div></div>' +
      '<div class="pf-lib-layout">' +
        (rows ? '<section class="pf-card pf-lib-list" aria-label="Exercises"><p class="pf-resultcount">Showing ' + filtered.length + ' of ' + PD.exercises.length + ' sample entries · 5,718 in the full library</p><ul>' + rows + '</ul></section>' : '<section class="pf-card pf-lib-list">' + PF.emptyState({ icon: 'search', title: 'No exercises match', body: 'Try a broader search or clear the category and equipment filters.', action: '<button type="button" class="pf-btn pf-btn--tonal" data-pf-action="library-clear">Clear filters</button>' }) + '</section>') +
        (filtered.length ? preview : '') +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['library-search'] = function (ui, el) { ui.mem.librarySearch = el.value; ui.draw('#pf-lib-search', { caretEnd: true }); };
  PF.ACTIONS['library-category'] = function (ui, el) { ui.mem.libraryCategory = el.dataset.category; ui.draw('[data-pf-action="library-category"][data-category="' + el.dataset.category + '"]'); };
  PF.ACTIONS['library-equip'] = function (ui, el) { ui.mem.libraryEquip = el.value; ui.draw('[data-pf-change="library-equip"]'); };
  PF.ACTIONS['library-clear'] = function (ui) { ui.mem.libraryCategory = 'all'; ui.mem.libraryEquip = 'all'; ui.mem.librarySearch = ''; ui.draw('#pf-lib-search'); };
  PF.ACTIONS['favourite-exercise'] = function (ui, el) {
    const id = el.dataset.exercise;
    ui.mem.favourites[id] = !ui.mem.favourites[id];
    PF.toast(ui, (ui.mem.favourites[id] ? 'Added ' : 'Removed ') + (PD.exercises.find((e) => e.id === id)?.name || 'exercise') + (ui.mem.favourites[id] ? ' to favourites' : ' from favourites'));
    ui.draw('[data-pf-action="favourite-exercise"][data-exercise="' + id + '"]');
  };
  PF.ACTIONS['library-select'] = function (ui, el) {
    const id = el.dataset.exercise;
    ui.mem.librarySelected = id;
    if (ui.viewport.width < 980) { ui.mem.selectedExercise = id; ui.navigate('exercise-detail'); return; }
    ui.draw('[data-pf-action="library-select"][data-exercise="' + id + '"]');
  };
  PF.ACTIONS['add-exercise-workout'] = function (ui, el) { PF.toast(ui, (PD.exercises.find((e) => e.id === el.dataset.exercise)?.name || 'Exercise') + ' added to your next workout (prototype)'); };

  PF.SCREENS['exercise-detail'] = function exerciseDetail(ui) {
    const ex = PD.exercises.find((e) => e.id === (ui.mem.selectedExercise || 'barbell-bench-press')) || PD.exercises[0];
    const fav = !!ui.mem.favourites[ex.id];
    const tab = ui.mem.exerciseTab || 'overview';
    const histPts = D.progress.points('strength', '12W');
    const strengthChart = PF.lineChart(histPts, { className: 'pf-chart', label: 'Estimated 1RM history for ' + ex.name, width: 620, height: 240, format: (v) => v.toFixed(1), xLabels: 4, inspect: true });
    const sessions = [
      { date: 'Mon 23 Nov', title: 'Upper Strength', detail: '4 × 5 @ 80 kg · RIR 2', pr: true },
      { date: 'Mon 16 Nov', title: 'Upper Strength', detail: '4 × 5 @ 77.5 kg · RIR 2' },
      { date: 'Mon 9 Nov', title: 'Upper Strength', detail: '4 × 5 @ 75 kg · RIR 2' },
      { date: 'Mon 2 Nov', title: 'Upper Strength', detail: '4 × 5 @ 72.5 kg · RIR 2' },
    ];
    let body = '';
    if (tab === 'overview') {
      body = '<div class="pf-detail-grid">' +
        '<section class="pf-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Overview</p><h2>How to perform it</h2></div></div><p>' + esc(ex.overview) + '</p><ul class="pf-bullet-list pf-bullet-list--numbered">' + ex.cues.map((c, i) => '<li><span>' + (i + 1) + '</span><p>' + esc(c) + '</p></li>').join('') + '</ul><div class="pf-note-box">' + icon('shield') + '<span>Use a spotter or safeties for heavy working sets. Stop the set if technique changes.</span></div></section>' +
        '<aside class="pf-detail-side"><section class="pf-card pf-detail-focus"><div class="pf-card__head"><div><p class="pf-eyebrow">Muscles worked</p><p class="pf-card__sub">Primary · ' + esc(ex.muscle) + '</p></div></div><div class="pf-body-map pf-body-map--compact">' + PF.bodyMap(D.progress.muscle.slice(0, 5)) + '</div><div class="pf-focus-list"><span>' + icon('target') + 'Primary · ' + esc(ex.muscle) + '</span><span>' + icon('layers') + 'Secondary · ' + esc(ex.secondary) + '</span><span>' + icon('dumbbell') + esc(ex.equipment) + ' · ' + esc(ex.level) + '</span></div></section>' +
        '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Your best</p></div><div class="pf-info-grid"><div><span>Best set</span><strong>' + esc(ex.best) + '</strong></div><div><span>Estimated 1RM</span><strong>' + esc(ex.est) + '</strong></div><div><span>Last performed</span><strong>' + esc(ex.last) + '</strong></div><div><span>Category</span><strong>' + esc(ex.category) + '</strong></div></div></section></aside>' +
      '</div>';
    } else if (tab === 'history') {
      body = '<div class="pf-detail-grid"><section class="pf-card pf-ex-history-chart"><div class="pf-card__head"><div><p class="pf-eyebrow">Strength progression</p><p class="pf-card__sub">Estimated 1RM · last 12 weeks</p></div><span class="pf-chip pf-chip--sm pf-c-strength">' + icon('trendUp') + ' +8.3 kg</span></div>' + strengthChart + '<p class="pf-card__note">Estimated from top working sets with the Epley formula. An estimate, not a tested max.</p></section><aside class="pf-detail-side"><section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Recent sessions</p></div><ul class="pf-session-list">' + sessions.map((s) => '<li><div><strong>' + esc(s.title) + (s.pr ? ' <em class="pf-prbadge">' + icon('award') + 'PR</em>' : '') + '</strong><small>' + esc(s.date) + ' · ' + esc(s.detail) + '</small></div>' + icon('chevronRight') + '</li>').join('') + '</ul><button type="button" class="pf-linkbtn" data-pf-nav="history">View all history ' + icon('chevronRight') + '</button></section><section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Record</p></div><p class="pf-record-big">' + esc(ex.best) + '</p><p class="pf-card__note">Set 23 Nov 2026 · ' + esc(ex.est) + ' estimated 1RM</p></section></aside></div>';
    } else {
      body = '<div class="pf-detail-grid"><section class="pf-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Technique guide</p><h2>Set up, execute, finish</h2></div><span class="pf-chip pf-chip--sm">Reviewed</span></div><div class="pf-technique-steps">' + ex.cues.map((c, i) => '<div class="pf-technique-step"><span>' + (i + 1) + '</span><div><strong>' + ['Set up', 'Execute', 'Finish'][i % 3] + '</strong><p>' + esc(c) + '</p></div></div>').join('') + '</div><div class="pf-note-box">' + icon('shield') + '<span>Use a spotter or safeties for heavy working sets. Stop the set if technique changes.</span></div></section><aside class="pf-detail-side"><section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">At a glance</p></div><dl class="pf-info-grid"><div><span>Equipment</span><strong>' + esc(ex.equipment) + '</strong></div><div><span>Level</span><strong>' + esc(ex.level) + '</strong></div><div><span>Primary</span><strong>' + esc(ex.muscle) + '</strong></div><div><span>Secondary</span><strong>' + esc(ex.secondary) + '</strong></div></dl></section><section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Coaching cue</p></div><p>Keep the same setup every set so your logged loads stay comparable over time.</p></section></aside></div>';
    }
    return '<div class="pf-page pf-exercise-detail">' +
      PF.pageHead(ui, { eyebrow: 'Exercise guide · ' + esc(ex.category), title: ex.name, sub: esc(ex.muscle) + ' · ' + esc(ex.equipment) + ' · ' + esc(ex.level), actions: '<button type="button" class="pf-btn pf-btn--ghost pf-favbtn' + (fav ? ' is-on' : '') + '" data-pf-action="favourite-exercise" data-exercise="' + ex.id + '" aria-pressed="' + fav + '">' + icon('star') + (fav ? 'Favourite' : 'Add to favourites') + '</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="add-exercise-workout" data-exercise="' + ex.id + '">' + icon('plus') + 'Add to workout</button>' }) +
      '<div class="pf-tabs pf-tabs--underline" role="tablist" aria-label="Exercise guide sections">' + [['overview', 'Overview'], ['history', 'History'], ['technique', 'Technique']].map(([id, label]) => '<button type="button" role="tab" aria-selected="' + (tab === id) + '" data-pf-action="exercise-tab" data-tab="' + id + '">' + label + '</button>').join('') + '</div>' +
      body +
    '</div>';
  };
  PF.ACTIONS['exercise-tab'] = function (ui, el) { ui.mem.exerciseTab = el.dataset.tab; ui.draw('[data-pf-action="exercise-tab"][data-tab="' + el.dataset.tab + '"]'); };

  // ═════════════════════════════════════════════════════════════════════════
  // RECOVERY DASHBOARD + METRIC DETAIL + CHECK-IN
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.recovery = function recovery(ui) {
    const sc = ui.scenario;
    const r = sc.readiness;
    if (!sc.readinessAvailable || !r) {
      return '<div class="pf-page pf-recovery">' + PF.pageHead(ui, { title: 'Recovery', sub: 'Readiness and recovery signals, explained.' }) +
        '<div class="pf-card pf-empty-page">' + PF.emptyState({ icon: 'heartPulse', title: 'No recovery data yet', body: 'Connect Health Connect or complete a daily check-in to see readiness. OpenHybrid will not fabricate a score or physiological reading when none exists.', action: '<div class="pf-empty-actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="connected">' + icon('heartPulse') + 'Connect health data</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="checkin">' + icon('edit') + 'Daily check-in</button></div>' }) + '</div></div>';
    }
    const cleanScore = r.score;
    const trendPts = r.trend.map((v, i) => ({ label: ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon'][i] || 'Day ' + (i + 1), value: v }));
    const chart = PF.lineChart(trendPts, { className: 'pf-chart', label: 'Readiness over the last 7 days: ' + r.trend.join(', '), width: 560, height: 190, format: (v) => Math.round(v), xLabels: 7, inspect: true });
    const metricCards = [
      { id: 'hrv', label: 'HRV', value: r.hrv + ' ms', delta: r.hrvDelta, note: 'Baseline ' + r.hrvBaseline + ' ms', icon: 'heartPulse', cls: 'pf-c-recovery' },
      { id: 'rhr', label: 'Resting HR', value: r.rhr + ' bpm', delta: r.rhrDelta, note: 'Baseline ' + r.rhrBaseline + ' bpm', icon: 'heart', cls: 'pf-c-recovery' },
      { id: 'sleep', label: 'Sleep', value: r.sleep, delta: r.sleepDelta, note: 'Last night', icon: 'moon', cls: 'pf-c-mobility' },
      { id: 'load', label: 'Training load', value: r.load + '%', delta: r.loadLabel, note: '7-day rolling', icon: 'chart', cls: 'pf-c-conditioning' },
    ].map((m) => '<button type="button" class="pf-stat pf-metric-card" data-pf-action="open-recovery-metric" data-metric="' + m.id + '"><span class="pf-stat__label">' + icon(m.icon) + esc(m.label) + '</span><strong class="pf-stat__value">' + esc(m.value) + '</strong><span class="pf-stat__foot"><em class="pf-delta pf-delta--good">' + esc(m.delta) + '</em><small>' + esc(m.note) + '</small></span>' + icon('chevronRight') + '</button>').join('');
    return '<div class="pf-page pf-recovery">' +
      PF.pageHead(ui, { title: 'Recovery', sub: 'Readiness and recovery signals, explained.', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-action="recovery-sync">' + icon('sync') + 'Sync</button><button type="button" class="pf-btn pf-btn--primary" data-pf-nav="checkin">' + icon('edit') + 'Daily check-in</button>' }) +
      '<div class="pf-recovery-hero pf-card"><div class="pf-ready-body"><div class="pf-arc-wrap">' + PF.arcGauge(cleanScore) + '<div class="pf-arc-center"><strong>' + cleanScore + '</strong><span>out of 100</span></div></div><div class="pf-recovery-hero__text"><div class="pf-recovery-hero__head"><p class="pf-eyebrow">Today’s readiness</p>' + PF.chip(r.label, 'pf-chip--good', 'heartPulse') + '</div><h2>' + esc(r.summary) + '</h2><p class="pf-recovery-rec">' + icon('spark') + esc(r.recommendation) + '</p><p class="pf-footnote">' + esc(r.synced) + ' · ' + esc(r.footnote) + '</p></div></div></div>' +
      '<div class="pf-stat-grid pf-stat-grid--4 pf-metric-grid">' + metricCards + '</div>' +
      '<div class="pf-recovery-grid">' +
        '<section class="pf-card" aria-labelledby="pf-recovery-trend-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-recovery-trend-title">Recovery trend</p><p class="pf-card__sub">Readiness · last 7 days</p></div><span class="pf-chip pf-chip--sm pf-c-recovery">' + icon('trendUp') + 'Stable</span></div><div class="pf-chart-readout" data-pf-chart-readout aria-live="polite"><span>Tap or focus a point</span></div>' + chart + '<p class="pf-card__note">Readiness is a training guide built from your own baseline. It is not a medical measurement.</p></section>' +
        '<section class="pf-card" aria-labelledby="pf-drivers-title"><div class="pf-card__head"><div><p class="pf-eyebrow" id="pf-drivers-title">What is influencing your score</p></div></div><ul class="pf-driver-list">' + r.drivers.map((d) => '<li><span class="pf-driver-dot pf-driver-dot--' + d.tone + '">' + icon(d.tone === 'good' ? 'check' : 'infoCircle') + '</span><div><strong>' + esc(d.label) + '</strong><small>' + esc(d.note) + '</small></div><em>' + esc(d.value) + '</em></li>').join('') + '</ul></section>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['recovery-sync'] = function (ui) { PF.toast(ui, 'Health Connect synced · just now (prototype)'); };
  PF.ACTIONS['open-recovery-metric'] = function (ui, el) { ui.mem.recoveryMetric = el.dataset.metric || 'hrv'; ui.navigate('recovery-metric'); };

  PF.SCREENS['recovery-metric'] = function recoveryMetric(ui) {
    const sc = ui.scenario;
    if (!sc.readinessAvailable) {
      return '<div class="pf-page">' + PF.pageHead(ui, { title: 'Recovery metric', sub: 'Measured recovery signals.' }) + '<div class="pf-card pf-empty-page">' + PF.emptyState({ icon: 'heartPulse', title: 'No measured recovery data', body: 'Connect Health Connect to see HRV, resting heart rate, sleep and training load trends. No values are estimated or filled in.', action: '<button type="button" class="pf-btn pf-btn--primary" data-pf-nav="connected">' + icon('heartPulse') + 'Connect health data</button>' }) + '</div></div>';
    }
    const key = ui.mem.recoveryMetric || 'hrv';
    const m = PD.recoveryMetrics[key] || PD.recoveryMetrics.hrv;
    const pts = m.points.map((label, i) => ({ label, value: m.values[i] }));
    const chart = PF.lineChart(pts, { className: 'pf-chart', label: m.title + ' over 14 days', width: 620, height: 250, format: (v) => m.unit === 'h' ? v.toFixed(1) : Math.round(v), xLabels: 4, inspect: true });
    const tabs = ['hrv', 'rhr', 'sleep', 'load'].map((id) => '<button type="button" role="tab" aria-selected="' + (key === id) + '" data-pf-action="recovery-metric-tab" data-metric="' + id + '">' + esc(PD.recoveryMetrics[id].label) + '</button>').join('');
    return '<div class="pf-page pf-recovery-metric">' +
      PF.pageHead(ui, { title: m.title, sub: 'Recovery metric detail · last 14 days', actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="recovery">' + icon('heartPulse') + 'Recovery overview</button>' }) +
      '<div class="pf-tabs pf-tabs--underline" role="tablist" aria-label="Recovery metric">' + tabs + '</div>' +
      '<div class="pf-metric-detail-grid">' +
        '<section class="pf-card pf-chart-card"><div class="pf-card__head pf-chart-head"><div><p class="pf-eyebrow">' + esc(m.title) + '</p><div class="pf-bigvalue"><strong>' + esc(m.value.split(' ')[0]) + '</strong><span>' + esc(m.value.split(' ').slice(1).join(' ')) + '</span></div><p class="pf-card__sub">14-day average ' + esc(m.average) + ' · baseline ' + esc(String(m.baseline)) + (m.unit === 'h' ? ' h' : ' ' + m.unit) + '</p></div><span class="pf-delta pf-delta--good">' + esc(m.delta) + '</span></div><div class="pf-chart-readout" data-pf-chart-readout aria-live="polite"><span>Tap or focus a point</span></div>' + chart + '<p class="pf-card__note">' + esc(m.source) + '</p></section>' +
        '<aside class="pf-detail-side"><section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">What this means</p></div><p>' + esc(m.description) + '</p><p class="pf-footnote">Compare against your own baseline rather than population averages. Illness, alcohol, travel and hard training can all change overnight readings.</p></section><section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Recent readings</p></div><ul class="pf-reading-list">' + pts.slice(-5).reverse().map((p) => '<li><span>' + esc(p.label) + '</span><strong>' + esc(m.unit === 'h' ? p.value.toFixed(1) + ' h' : Math.round(p.value) + ' ' + m.unit) + '</strong></li>').join('') + '</ul></section></aside>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['recovery-metric-tab'] = function (ui, el) { ui.mem.recoveryMetric = el.dataset.metric; ui.draw('[data-pf-action="recovery-metric-tab"][data-metric="' + el.dataset.metric + '"]'); };

  PF.SCREENS.checkin = function checkin(ui) {
    const c = ui.mem.checkin;
    const opts = PD.checkinDefaults.options;
    const rating = (field, label, labels) => '<fieldset class="pf-rating"><legend>' + label + '</legend><div class="pf-rating__opts">' + labels.map((text, i) => '<button type="button" class="pf-rating__opt" data-pf-action="checkin-rating" data-field="' + field + '" data-value="' + (i + 1) + '" aria-pressed="' + (c[field] === i + 1) + '"><span>' + (i + 1) + '</span><small>' + esc(text) + '</small></button>').join('') + '</div></fieldset>';
    const areaBtns = opts.sorenessAreas.map((a) => '<button type="button" class="pf-togglebtn" data-pf-action="checkin-sore" data-area="' + esc(a) + '" aria-pressed="' + c.soreness.includes(a) + '">' + esc(a) + '</button>').join('');
    return '<div class="pf-page pf-checkin">' +
      PF.pageHead(ui, { title: 'Daily check-in', sub: 'Monday, 30 November · How you feel today.', actions: c.completed ? '<span class="pf-chip pf-chip--good">' + icon('checkCircle') + 'Completed ' + esc(c.completedAt || 'today') + '</span>' : '<span class="pf-chip pf-chip--muted">' + icon('infoCircle') + 'Not logged yet</span>' }) +
      '<form class="pf-checkin-form" data-pf-submit="checkin-save" novalidate>' +
        '<section class="pf-card pf-checkin-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Subjective check-in</p><h2>How are you feeling today?</h2></div></div><div class="pf-rating-grid">' + rating('sleepQuality', 'Sleep quality', opts.sleep) + rating('energy', 'Energy', opts.energy) + rating('mood', 'Mood', opts.mood) + '</div></section>' +
        '<section class="pf-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Soreness</p><p class="pf-card__sub">Tap any areas that feel sore or tight. Leave blank if none.</p></div></div><div class="pf-toggle-group">' + areaBtns + '</div></section>' +
        '<section class="pf-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Notes</p><p class="pf-card__sub">Optional · kept on this device</p></div></div><label class="pf-field"><span class="pf-sr-only">Check-in notes</span><textarea rows="3" data-pf-input="checkin-notes" placeholder="Anything worth remembering today?">' + esc(c.notes || '') + '</textarea></label></section>' +
        '<div class="pf-form-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="checkin-skip">Skip today</button><button type="submit" class="pf-btn pf-btn--primary">' + icon('check') + 'Save check-in</button></div>' +
        '<p class="pf-footnote">' + icon('lock') + 'Check-ins are stored locally. Subjective check-ins are shown separately from device measurements and never presented as a medical assessment.</p>' +
      '</form>' +
    '</div>';
  };
  PF.ACTIONS['checkin-rating'] = function (ui, el) { const f = el.dataset.field; const v = Number(el.dataset.value); ui.mem.checkin[f] = ui.mem.checkin[f] === v ? null : v; ui.draw('[data-pf-action="checkin-rating"][data-field="' + f + '"][data-value="' + v + '"]'); };
  PF.ACTIONS['checkin-sore'] = function (ui, el) {
    const area = el.dataset.area; const list = ui.mem.checkin.soreness;
    const i = list.indexOf(area); if (i >= 0) list.splice(i, 1); else list.push(area);
    ui.draw('[data-pf-action="checkin-sore"][data-area="' + CSS.escape(area) + '"]');
  };
  PF.ACTIONS['checkin-notes'] = function (ui, el) { ui.mem.checkin.notes = el.value; };
  PF.ACTIONS['checkin-save'] = function (ui) {
    const c = ui.mem.checkin;
    if (c.sleepQuality == null || c.energy == null || c.mood == null) {
      PF.toast(ui, 'Choose a rating for sleep, energy and mood first', 'error'); return;
    }
    c.completed = true; c.completedAt = 'Just now';
    ui.draw();
    PF.toast(ui, 'Daily check-in saved');
  };
  PF.ACTIONS['checkin-skip'] = function (ui) { ui.navigate('home'); PF.toast(ui, 'Check-in skipped for today'); };

  // ═════════════════════════════════════════════════════════════════════════
  // SETTINGS + PROFILE + CONNECTED + BACKUP
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.settings = function settings(ui) {
    const s = ui.mem.settings;
    const row = (iconName, title, desc, screen) => '<button type="button" class="pf-settingrow" data-pf-nav="' + screen + '"><span class="pf-settingrow__icon">' + icon(iconName) + '</span><span><strong>' + esc(title) + '</strong><small>' + esc(desc) + '</small></span>' + icon('chevronRight') + '</button>';
    return '<div class="pf-page pf-settings">' +
      PF.pageHead(ui, { title: 'Settings', sub: 'Preferences, data and connected apps.' }) +
      '<div class="pf-settings-grid">' +
        '<section class="pf-card pf-settings-group"><div class="pf-card__head"><h2>Appearance &amp; profile</h2></div>' + row('palette', 'Appearance & Personalisation', 'Theme, accent, app icon, seasons and Home layout', 'appearance') + row('user', 'Profile editor', 'Name, sex, units and goals', 'profile') + row('users', 'Connected apps', 'Health Connect, Garmin and imports', 'connected') + row('database', 'Backup & restore', 'Encrypted backups, restore and export', 'backup') + '</section>' +
        '<section class="pf-card pf-settings-group"><div class="pf-card__head"><p class="pf-eyebrow">Training preferences</p></div>' +
          '<div class="pf-settingline"><div><strong>Units</strong><small>Weight and distance display</small></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Units"><button type="button" data-pf-action="setting-units" data-value="kg" aria-pressed="' + (s.units === 'kg') + '">kg</button><button type="button" data-pf-action="setting-units" data-value="lbs" aria-pressed="' + (s.units === 'lbs') + '">lbs</button></div></div>' +
          '<div class="pf-settingline"><div><strong>Week starts on</strong><small>Used by calendars and weekly totals</small></div><label class="pf-inline-select"><select data-pf-change="setting-select" data-key="weekStart" aria-label="Week starts on">' + ['Monday', 'Sunday'].map((v) => '<option' + (s.weekStart === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' + icon('chevronDown') + '</label></div>' +
          '<div class="pf-settingline"><div><strong>Default effort target</strong><small>Used when no RIR is prescribed</small></div><label class="pf-inline-select"><select data-pf-change="setting-select" data-key="defaultRIR" aria-label="Default RIR">' + [1, 2, 3, 4].map((v) => '<option value="' + v + '"' + (Number(s.defaultRIR) === v ? ' selected' : '') + '>RIR ' + v + '</option>').join('') + '</select>' + icon('chevronDown') + '</label></div>' +
          PF.switch('Rest timer alerts', s.restAlerts, ' data-pf-change="setting-toggle" data-key="restAlerts"', 'Notification and sound when rest ends') +
          PF.switch('Auto-start rest timer', s.autoRest, ' data-pf-change="setting-toggle" data-key="autoRest"', 'Start counting down after each logged set') +
        '</section>' +
        '<section class="pf-card pf-settings-group"><div class="pf-card__head"><p class="pf-eyebrow">Appearance</p></div>' +
          '<div class="pf-settingline"><div><strong>Theme</strong><small>Dark or light appearance</small></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Theme"><button type="button" data-pf-action="setting-theme" data-value="dark" aria-pressed="' + (ui.theme === 'dark') + '">Dark</button><button type="button" data-pf-action="setting-theme" data-value="light" aria-pressed="' + (ui.theme === 'light') + '">Light</button></div></div>' +
          '<div class="pf-settingline"><div><strong>Text size</strong><small>Prototype uses system text scaling</small></div><label class="pf-inline-select"><select data-pf-change="setting-select" data-key="textSize" aria-label="Text size">' + ['Default', 'Large', 'Extra large'].map((v) => '<option' + (s.textSize === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' + icon('chevronDown') + '</label></div>' +
        '</section>' +
        '<section class="pf-card pf-settings-group"><div class="pf-card__head"><p class="pf-eyebrow">System & about</p></div>' + row('layers', 'Component kit', 'Shared buttons, inputs, sheets and states', 'components') + '<button type="button" class="pf-settingrow" data-pf-action="about-open"><span class="pf-settingrow__icon">' + icon('infoCircle') + '</span><span><strong>About openHybrid</strong><small>OpenHybrid 0.39.0 production baseline · Studio 3.0 Phase B prototype</small></span>' + icon('chevronRight') + '</button></section>' +
        '<section class="pf-card pf-settings-group pf-danger-zone"><div class="pf-card__head"><div><p class="pf-eyebrow">Data & privacy</p></div></div><p class="pf-card__sub">Your training and health data stays on this device unless you explicitly export or back it up. There is no OpenHybrid account or cloud sync.</p><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="danger-reset-open">' + icon('trash') + 'Reset local data…</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="backup">' + icon('lock') + 'Backup & restore</button></div></section>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['setting-units'] = function (ui, el) { ui.mem.settings.units = el.dataset.value; ui.mem.profile.units = el.dataset.value; ui.draw('[data-pf-action="setting-units"][data-value="' + el.dataset.value + '"]'); PF.toast(ui, 'Units set to ' + el.dataset.value); };
  PF.ACTIONS['setting-select'] = function (ui, el) { const key = el.dataset.key; ui.mem.settings[key] = key === 'defaultRIR' ? Number(el.value) : el.value; PF.toast(ui, 'Setting saved'); };
  PF.ACTIONS['setting-toggle'] = function (ui, el) { ui.mem.settings[el.dataset.key] = el.checked; PF.toast(ui, (el.checked ? 'Enabled ' : 'Disabled ') + el.dataset.key.replace(/([A-Z])/g, ' $1').toLowerCase()); };
  PF.ACTIONS['setting-theme'] = function (ui, el) { const theme = el.dataset.value; ui.mem.settings.theme = theme; ui.setTheme(theme); };
  PF.ACTIONS['about-open'] = function (ui) { PF.openSheet(ui, { eyebrow: 'About', title: 'openHybrid', body: '<p>OpenHybrid is a local-first hybrid strength and running trainer. Production baseline: 0.39.0. This screen is a Studio 3.0 Phase B.1 design prototype.</p><div class="pf-info-grid"><div><span>Licence</span><strong>AGPL-3.0-only</strong></div><div><span>Data location</span><strong>On this device</strong></div><div><span>Account</span><strong>None</strong></div><div><span>Telemetry</span><strong>None</strong></div></div><p class="pf-footnote">Third-party notices and licence texts are available from Settings → About in the shipped app.</p>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Close</button>' }); };
  PF.ACTIONS['danger-reset-open'] = function (ui) { PF.openDialog(ui, { title: 'Reset all local data?', message: 'This permanently removes your training history, programs, body measurements and preferences from this device. Exported backups are not affected. This cannot be undone.', confirmLabel: 'Reset local data', cancelLabel: 'Cancel', tone: 'danger', onConfirm: () => { PF.toast(ui, 'Local reset confirmed (prototype only)', 'danger'); } }); };

  PF.SCREENS.profile = function profileScreen(ui) {
    const p = ui.mem.profile;
    const goals = ['Strength', 'Running', 'Hybrid strength & running', 'General fitness'];
    return '<div class="pf-page pf-profile">' +
      PF.pageHead(ui, { title: 'Profile', sub: 'Your athlete details and training preferences.' }) +
      '<form class="pf-profile-form" data-pf-submit="profile-save" novalidate>' +
        '<section class="pf-card pf-profile-top"><div class="pf-profile-avatar">' + PF.avatar(p.initials, 'lg') + '<button type="button" class="pf-btn pf-btn--ghost pf-btn--sm" data-pf-action="profile-photo">' + icon('upload') + 'Change photo</button></div><div class="pf-profile-id"><p class="pf-eyebrow">Athlete</p><h2>' + esc(p.name) + '</h2><p class="pf-card__sub">All profile data stays on this device.</p></div></section>' +
        '<div class="pf-form-grid">' +
          '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Personal details</p></div>' +
            '<label class="pf-field"><span>Full name</span><input type="text" data-pf-input="profile-field" data-field="name" value="' + esc(p.name) + '" autocomplete="name"></label>' +
            '<fieldset class="pf-requiredfield"><legend>Sex <em>Required</em></legend><p class="pf-field-hint">Used for training calculations. Choose explicitly — values are stored canonically as male or female.</p><div class="pf-seg pf-seg--wide" role="group" aria-label="Sex">' + [['male', 'Male'], ['female', 'Female']].map(([v, label]) => '<button type="button" data-pf-action="profile-sex" data-value="' + v + '" aria-pressed="' + (p.sex === v) + '">' + label + '</button>').join('') + '</div></fieldset>' +
            '<div class="pf-field-row"><label class="pf-field"><span>Date of birth</span><input type="date" data-pf-input="profile-field" data-field="dob" value="' + esc(p.dob || '1989-04-12') + '"></label><label class="pf-field"><span>Height</span><input type="text" data-pf-input="profile-field" data-field="height" value="' + esc(p.height) + '" inputmode="decimal"></label></div>' +
          '</section>' +
          '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Training profile</p></div>' +
            '<div class="pf-settingline"><div><strong>Units</strong><small>Weight display</small></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Units"><button type="button" data-pf-action="profile-units" data-value="kg" aria-pressed="' + (p.units === 'kg') + '">kg</button><button type="button" data-pf-action="profile-units" data-value="lbs" aria-pressed="' + (p.units === 'lbs') + '">lbs</button></div></div>' +
            '<label class="pf-field"><span>Bodyweight</span><input type="text" data-pf-input="profile-field" data-field="weight" value="' + esc(p.weight) + '" inputmode="decimal"></label>' +
            '<fieldset class="pf-goalfield"><legend>Primary goal</legend><div class="pf-toggle-group">' + goals.map((g) => '<button type="button" class="pf-togglebtn" data-pf-action="profile-goal" data-goal="' + esc(g) + '" aria-pressed="' + (p.primaryGoal === g) + '">' + esc(g) + '</button>').join('') + '</div></fieldset>' +
          '</section>' +
        '</div>' +
        '<div class="pf-form-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="settings">Cancel</button><button type="submit" class="pf-btn pf-btn--primary">' + icon('save') + 'Save changes</button></div>' +
      '</form>' +
    '</div>';
  };
  PF.ACTIONS['profile-field'] = function (ui, el) {
    const key = el.dataset.field; ui.mem.profile[key] = el.value;
    if (key === 'name') {
      const parts = el.value.trim().split(/\s+/);
      ui.mem.profile.firstName = parts[0] || 'Athlete';
      ui.mem.profile.initials = ((parts[0] || 'A')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }
  };
  PF.ACTIONS['profile-sex'] = function (ui, el) { ui.mem.profile.sex = el.dataset.value; ui.draw('[data-pf-action="profile-sex"][data-value="' + el.dataset.value + '"]'); };
  PF.ACTIONS['profile-units'] = function (ui, el) { ui.mem.profile.units = el.dataset.value; ui.mem.settings.units = el.dataset.value; ui.draw('[data-pf-action="profile-units"][data-value="' + el.dataset.value + '"]'); };
  PF.ACTIONS['profile-goal'] = function (ui, el) { ui.mem.profile.primaryGoal = el.dataset.goal; ui.draw('[data-pf-action="profile-goal"][data-goal="' + CSS.escape(el.dataset.goal) + '"]'); };
  PF.ACTIONS['profile-photo'] = function (ui) { PF.toast(ui, 'Photo picker preview — local file only'); };
  PF.ACTIONS['profile-save'] = function (ui) {
    if (!ui.mem.profile.name.trim()) { PF.toast(ui, 'Enter a name before saving', 'error'); return; }
    ui.navigate('settings');
    PF.toast(ui, 'Profile saved');
  };

  PF.SCREENS.connected = function connected(ui) {
    const hc = ui.mem.connected.healthConnect;
    const gm = ui.mem.connected.garmin;
    const connected = hc.status === 'Connected';
    return '<div class="pf-page pf-connected">' +
      PF.pageHead(ui, { title: 'Connected apps', sub: 'Optional on-device integrations. You stay in control of every permission.' }) +
      '<div class="pf-settings-grid">' +
        '<section class="pf-card pf-conn-card"><div class="pf-card__head"><div class="pf-conn-title"><span class="pf-disc-icon pf-c-recovery">' + icon('heartPulse') + '</span><div><h2>Health Connect</h2><p class="pf-card__sub">Android · read-only on-device access</p></div></div>' + PF.chip(hc.status, connected ? 'pf-chip--good' : 'pf-chip--muted', connected ? 'checkCircle' : 'infoCircle') + '</div>' +
          (connected
            ? '<p class="pf-card__sub">Last synced ' + esc(hc.lastSync) + '</p><div class="pf-conn-fields">' + hc.fields.map((f) => PF.switch(f.label, f.enabled, ' data-pf-change="connected-field" data-field="' + f.id + '"' + (f.id === 'history' ? ' data-hc-history="true"' : ''))).join('') + '</div><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="connected-sync">' + icon('sync') + 'Sync now</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="connected-open-hc">' + icon('settings') + 'Open system permissions</button></div>'
            : '<p>Connect Health Connect to read selected health fields on this device. Nothing leaves your phone.</p><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="connected-connect-hc">Connect Health Connect</button></div>') +
          '<p class="pf-card__note">' + esc(hc.note) + '</p>' +
        '</section>' +
        '<section class="pf-card pf-conn-card"><div class="pf-card__head"><div class="pf-conn-title"><span class="pf-disc-icon pf-c-conditioning">' + icon('watch') + '</span><div><h2>Garmin Connect</h2><p class="pf-card__sub">Optional Android integration · personal API</p></div></div>' + PF.chip(gm.status, gm.status === 'Connected' ? 'pf-chip--good' : 'pf-chip--muted', gm.status === 'Connected' ? 'checkCircle' : 'infoCircle') + '</div><p>' + esc(gm.note) + '</p>' + (gm.status === 'Connected' ? '<p class="pf-card__sub">Last synced Today 07:55</p><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="connected-disconnect-garmin">Disconnect Garmin</button></div>' : '<div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="connected-garmin-setup">' + icon('lock') + 'Set up Garmin Connect</button></div>') + '</section>' +
        '<section class="pf-card pf-conn-card pf-conn-import"><div class="pf-card__head"><div class="pf-conn-title"><span class="pf-disc-icon pf-c-running">' + icon('upload') + '</span><div><h2>Import FIT files</h2><p class="pf-card__sub">Garmin, Coros, Wahoo and other .fit exports</p></div></div></div><p>Import activity files from your device storage. Files are parsed locally; nothing is uploaded and duplicates are checked before saving.</p><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="import-activity">' + icon('upload') + 'Import activity file</button></div></section>' +
        '<section class="pf-card pf-privacy-card"><div class="pf-card__head"><p class="pf-eyebrow">Privacy & permissions</p></div><p>OpenHybrid has no account, backend or analytics. Connected-app credentials stay sealed on this device. You can change or revoke permissions at any time; denying a permission never deletes training data.</p><p class="pf-footnote">' + icon('shield') + ' Data from connected apps is included in backups unless you choose a kind that excludes it.</p></section>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['connected-field'] = function (ui, el) { const f = ui.mem.connected.healthConnect.fields.find((x) => x.id === el.dataset.field); if (f) f.enabled = el.checked; PF.toast(ui, (f ? f.label : 'Field') + (el.checked ? ' enabled' : ' disabled')); };
  PF.ACTIONS['connected-sync'] = function (ui, el) {
    el.disabled = true; el.classList.add('is-loading');
    const old = el.innerHTML; el.innerHTML = '<span class="pf-spinner" aria-hidden="true"></span>Syncing…';
    setTimeout(() => { ui.mem.connected.healthConnect.lastSync = 'Today · just now'; PF.toast(ui, 'Health Connect synced'); ui.draw(); }, 900);
    void old;
  };
  PF.ACTIONS['connected-open-hc'] = function (ui) { PF.toast(ui, 'System Health Connect permissions would open here (prototype)'); };
  PF.ACTIONS['connected-connect-hc'] = function (ui) { ui.mem.connected.healthConnect.status = 'Connected'; ui.mem.connected.healthConnect.lastSync = 'Today · just now'; ui.draw(); PF.toast(ui, 'Health Connect connected (prototype)'); };
  PF.ACTIONS['connected-garmin-setup'] = function (ui) {
    PF.openSheet(ui, {
      eyebrow: 'Garmin Connect', title: 'Connect with a personal API key',
      body: '<p>Create a Garmin Connect Personal API key in your Garmin account, then paste it here. The key is sealed in Android Keystore on this device and never uploaded to OpenHybrid.</p><label class="pf-field"><span>Personal API key</span><input type="password" data-pf-garmin-key placeholder="Paste key" autocomplete="off"></label><p class="pf-footnote">' + icon('lock') + ' Stored only on this device. You can disconnect at any time.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="connected-garmin-save">Connect Garmin</button>',
    });
  };
  PF.ACTIONS['connected-garmin-save'] = function (ui) { PF.closeOverlays(ui); ui.mem.connected.garmin.status = 'Connected'; ui.draw(); PF.toast(ui, 'Garmin Connect connected (prototype)'); };
  PF.ACTIONS['connected-disconnect-garmin'] = function (ui) { PF.openDialog(ui, { title: 'Disconnect Garmin Connect?', message: 'Synced Garmin summaries already in your local history stay on this device. Future syncs will stop.', confirmLabel: 'Disconnect', cancelLabel: 'Keep connected', onConfirm: () => { ui.mem.connected.garmin.status = 'Not connected'; ui.draw(); PF.toast(ui, 'Garmin Connect disconnected'); } }); };

  PF.SCREENS.backup = function backup(ui) {
    const b = ui.mem.backup;
    return '<div class="pf-page pf-backup">' +
      PF.pageHead(ui, { title: 'Backup & restore', sub: 'Encrypted backups, restore and export.' }) +
      '<div class="pf-backup-grid">' +
        '<section class="pf-card pf-backup-status"><div class="pf-card__head"><div><p class="pf-eyebrow">Backup status</p><h2>' + esc(b.lastBackup) + '</h2></div><span class="pf-chip pf-chip--good">' + icon('shield') + 'Protected</span></div><p class="pf-card__sub">' + esc(b.method) + ' · ' + esc(b.size) + ' · last restore: ' + esc(b.lastRestore) + '</p><ul class="pf-check-list">' + b.contents.map((c) => '<li>' + icon('check') + esc(c) + '</li>').join('') + '</ul><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="backup-create-open">' + icon('lock') + 'Create encrypted backup</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="backup-restore-open">' + icon('download') + 'Restore from backup</button></div></section>' +
        '<section class="pf-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Remote backup</p><p class="pf-card__sub">Optional WebDAV / Nextcloud</p></div><span class="pf-chip pf-chip--sm">' + (b.webdav.configured ? 'Connected' : 'Not configured') + '</span></div><p>Upload encrypted backups to a server you control. OpenHybrid never sees your password or backup contents.</p><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="webdav-open">' + icon('wifi') + (b.webdav.configured ? 'Manage connection' : 'Configure WebDAV') + '</button></div></section>' +
        '<section class="pf-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Unencrypted export</p><p class="pf-card__sub">Plain JSON · handle with care</p></div><span class="pf-chip pf-chip--sm pf-chip--warning">' + icon('alert') + 'Less private</span></div><p>Exports a plain-text copy of your training data. Anyone who has the file can read it. Use an encrypted backup unless another app requires JSON.</p><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--ghost pf-btn--danger-ghost" data-pf-action="backup-export-open">Export unencrypted JSON…</button></div></section>' +
        '<section class="pf-card pf-privacy-card"><div class="pf-card__head"><p class="pf-eyebrow">How backups work</p></div><p>Encrypted backups are created locally with a password you choose. OpenHybrid does not store the password and cannot recover it. Keep your backup file and password separate.</p><p class="pf-footnote">' + icon('lock') + ' Android folder backups are labelled as unencrypted in the app.</p></section>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['backup-create-open'] = function (ui) {
    PF.openSheet(ui, {
      eyebrow: 'Backup', title: 'Create encrypted backup',
      body: '<p>Choose a strong password. It encrypts the file on this device and is never stored by OpenHybrid.</p><label class="pf-field"><span>Password</span><input type="password" data-pf-backup-pass placeholder="At least 8 characters" autocomplete="new-password"></label><label class="pf-field"><span>Confirm password</span><input type="password" data-pf-backup-pass2 placeholder="Repeat password" autocomplete="new-password"></label><fieldset class="pf-goalfield"><legend>Include in backup</legend><div class="pf-checkgroup"><label class="pf-check"><input type="checkbox" checked><span>Training history & sets</span></label><label class="pf-check"><input type="checkbox" checked><span>GPS routes & photos</span></label><label class="pf-check"><input type="checkbox" checked><span>Health readings & summaries</span></label></div></fieldset>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="backup-create">' + icon('lock') + 'Create backup</button>',
    });
  };
  PF.ACTIONS['backup-create'] = function (ui) {
    const layer = ui.overlays[ui.overlays.length - 1];
    const p1 = layer.querySelector('[data-pf-backup-pass]')?.value || '';
    const p2 = layer.querySelector('[data-pf-backup-pass2]')?.value || '';
    if (p1.length < 8) { PF.toast(ui, 'Use a password with at least 8 characters', 'error'); return; }
    if (p1 !== p2) { PF.toast(ui, 'Passwords do not match', 'error'); return; }
    const btn = layer.querySelector('[data-pf-action="backup-create"]');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="pf-spinner" aria-hidden="true"></span>Encrypting…'; }
    setTimeout(() => {
      PF.closeOverlays(ui);
      ui.mem.backup.lastBackup = 'Today · just now'; ui.mem.backup.size = '1.2 MB';
      ui.draw(); PF.toast(ui, 'Encrypted backup created locally');
    }, 800);
  };
  PF.ACTIONS['backup-restore-open'] = function (ui) {
    PF.openSheet(ui, {
      eyebrow: 'Restore', title: 'Restore from backup',
      body: '<div class="pf-dropzone">' + icon('download') + '<strong>openhybrid-backup-2026-11-28.ohb</strong><span>Encrypted backup · 1.2 MB · synthetic preview file</span><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="backup-preview-file">Preview this backup</button></div><p class="pf-footnote">You will choose how to merge before anything changes.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button>',
    });
  };
  PF.ACTIONS['backup-preview-file'] = function (ui) {
    PF.closeOverlays(ui);
    PF.openSheet(ui, {
      eyebrow: 'Restore preview', title: 'What is inside?',
      body: '<div class="pf-info-grid"><div><span>Created</span><strong>28 Nov 2026</strong></div><div><span>Size</span><strong>1.2 MB</strong></div><div><span>Sessions</span><strong>34 records</strong></div><div><span>Programs</span><strong>2 + routines</strong></div><div><span>Routes</span><strong>4 recordings</strong></div><div><span>Health</span><strong>Selected summaries</strong></div></div><p>Restoring can replace local data or merge it. Replace is destructive; merge keeps local records and adds records missing from this device.</p>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="restore-merge">Merge with local data</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="restore-replace">Replace local data</button>',
    });
  };
  PF.ACTIONS['restore-merge'] = function (ui) { PF.closeOverlays(ui); ui.mem.backup.lastRestore = 'Today · merged'; ui.draw(); PF.toast(ui, 'Backup merged with local data (prototype)'); };
  PF.ACTIONS['restore-replace'] = function (ui) {
    PF.openDialog(ui, { title: 'Replace local data?', message: 'This replaces every local training record, program, measurement and preference with the backup. Any local work not in the backup will be lost. This is a destructive action.', confirmLabel: 'Replace local data', cancelLabel: 'Cancel', tone: 'danger', onConfirm: () => { ui.mem.backup.lastRestore = 'Today · replaced'; ui.draw(); PF.toast(ui, 'Backup restored — local data replaced (prototype)', 'danger'); } });
  };
  PF.ACTIONS['webdav-open'] = function (ui) {
    const w = ui.mem.backup.webdav;
    PF.openSheet(ui, {
      eyebrow: 'WebDAV / Nextcloud', title: w.configured ? 'Manage remote backup' : 'Configure WebDAV backup',
      body: '<p>Upload encrypted backups to a WebDAV server you control. Credentials are sealed on this device.</p><label class="pf-field"><span>Server URL</span><input type="url" data-pf-webdav-url placeholder="https://cloud.example.com/remote.php/dav/files/alex" value="' + esc(w.endpoint || '') + '"></label><label class="pf-field"><span>Username</span><input type="text" autocomplete="username" placeholder="Your WebDAV username"></label><label class="pf-field"><span>App password</span><input type="password" autocomplete="off" placeholder="Stored sealed on device"></label>',
      footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="webdav-save">' + icon('save') + 'Save connection</button>',
    });
  };
  PF.ACTIONS['webdav-save'] = function (ui) {
    const layer = ui.overlays[ui.overlays.length - 1];
    const url = layer.querySelector('[data-pf-webdav-url]')?.value || '';
    ui.mem.backup.webdav.configured = true;
    ui.mem.backup.webdav.endpoint = url || 'https://cloud.example.com/remote.php/dav/files/alex';
    PF.closeOverlays(ui); ui.draw(); PF.toast(ui, 'WebDAV configured (prototype)');
  };
  PF.ACTIONS['backup-export-open'] = function (ui) {
    PF.openDialog(ui, { title: 'Export unencrypted JSON?', message: 'The exported file will contain your training history, programs and measurements in plain text. Anyone with the file can read it. Only continue if you need an unencrypted export.', confirmLabel: 'Export unencrypted', cancelLabel: 'Cancel', tone: 'danger', icon: 'alert', onConfirm: () => PF.toast(ui, 'Unencrypted export prepared (prototype)', 'danger') });
  };

  // ═════════════════════════════════════════════════════════════════════════
  // LIVE RUN
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS['run-live'] = function runLive(ui) {
    const run = ui.mem.run;
    const pace = run.distance > 0.05 ? Math.round(run.elapsed / run.distance) : 0;
    const progress = Math.min(100, Math.max(4, (run.distance / 5.5) * 100));
    const splits = run.splits.slice(-4).map((s) => '<li><span>Km ' + s.km + '</span><strong>' + esc(s.pace) + '</strong><small>/km</small></li>').join('');
    const content = '<div class="pf-run-page' + (run.running ? '' : ' is-paused') + '">' +
      '<h1 class="pf-sr-only">Active GPS run</h1>' +
      '<header class="pf-focusbar"><button type="button" class="pf-iconbtn" data-pf-action="run-close" aria-label="End run">' + icon('chevronLeft') + '</button><div class="pf-focusbar__title"><strong>Outdoor Run</strong><span>' + (run.running ? 'Recording GPS' : 'Run paused') + '</span></div><div class="pf-focusbar__actions"><button type="button" class="pf-iconbtn pf-iconbtn--border' + (run.alerts ? ' is-on' : '') + '" data-pf-action="run-audio" aria-pressed="' + run.alerts + '" aria-label="Audio cues">' + icon('bell') + '</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="run-menu" aria-label="Run options">' + icon('more') + '</button></div></header>' +
      '<main class="pf-run-layout">' +
        '<section class="pf-card pf-run-map-card">' +
          '<div class="pf-run-map-wrap">' + routeSvg(PD.runRoute, { progress, live: true, label: 'Live synthetic route, ' + run.distance.toFixed(2) + ' kilometres completed' }) + '<div class="pf-run-map__badges"><span class="pf-chip pf-chip--sm pf-c-running">' + icon('mapPin') + esc(PD.liveRun.gps) + '</span><span class="pf-chip pf-chip--sm">' + icon('battery') + esc(PD.liveRun.battery) + '</span></div></div>' +
          '<div class="pf-run-map__foot"><span>' + icon('route') + 'Synthetic Park loop · no map tiles loaded</span><button type="button" class="pf-textbtn" data-pf-action="run-lap">' + icon('plusCircle') + 'Lap</button></div>' +
        '</section>' +
        '<section class="pf-card pf-run-stats-card">' +
          '<div class="pf-run-primary"><span class="pf-eyebrow">Distance</span><div class="pf-run-distance-wrap"><strong class="pf-run-distance">' + run.distance.toFixed(2) + '</strong><span>km</span></div></div>' +
          '<div class="pf-run-statgrid"><div><span>Time</span><strong class="pf-run-elapsed">' + PF.fmtTime(run.elapsed, true) + '</strong></div><div><span>Pace</span><strong class="pf-run-pace">' + (pace ? PF.fmtTime(pace) : '—') + ' /km</strong></div><div><span>Avg HR</span><strong>' + PD.liveRun.hr + ' bpm</strong></div><div><span>Status</span><strong>' + (run.running ? 'Tracking' : 'Paused') + '</strong></div></div>' +
          '<div class="pf-run-controls"><button type="button" class="pf-btn pf-btn--primary pf-btn--lg" data-pf-action="run-pause">' + icon(run.running ? 'pause' : 'play') + (run.running ? 'Pause' : 'Resume') + '</button><button type="button" class="pf-btn pf-btn--ghost pf-btn--lg" data-pf-action="run-finish">' + icon('check') + 'Finish</button></div>' +
          '<div class="pf-run-splits"><p class="pf-eyebrow">Recent splits</p><ul>' + (splits || '<li><span>No full kilometre yet</span><strong>—</strong></li>') + '</ul></div>' +
        '</section>' +
      '</main>' +
    '</div>';
    return { content, shell: { rail: false, topbar: false, dock: false } };
  };
  PF.ACTIONS['run-pause'] = function (ui) { const r = ui.mem.run; r.running = !r.running; ui.draw(); PF.toast(ui, r.running ? 'Run resumed' : 'Run paused'); };
  PF.ACTIONS['run-lap'] = function (ui) {
    const r = ui.mem.run; const nextKm = r.splits.length + 1;
    r.splits.push({ km: nextKm, pace: '5:26' });
    ui.draw(); PF.toast(ui, 'Lap ' + nextKm + ' recorded · 5:26 /km');
  };
  PF.ACTIONS['run-audio'] = function (ui) { const r = ui.mem.run; r.alerts = !r.alerts; ui.draw(); PF.toast(ui, r.alerts ? 'Audio cues on' : 'Audio cues muted'); };
  PF.ACTIONS['run-menu'] = function (ui) {
    PF.openMenu(ui, { title: 'Run options', items: [
      { label: 'Auto-pause', desc: 'Pause when you stop moving', icon: 'pause', trailing: 'On', onSelect: () => PF.toast(ui, 'Auto-pause is on (prototype)') },
      { label: 'Audio cues', desc: 'Every kilometre and 5 minutes', icon: 'bell', trailing: ui.mem.run.alerts ? 'On' : 'Off', onSelect: () => PF.ACTIONS['run-audio'](ui) },
      { label: 'End without saving', desc: 'Discard this run', icon: 'trash', danger: true, onSelect: () => PF.openDialog(ui, { title: 'End run without saving?', message: 'This run will not be added to History. This cannot be undone.', confirmLabel: 'Discard run', tone: 'danger', onConfirm: () => { PF.closeOverlays(ui); ui.navigate('home'); } }) },
    ] });
  };
  PF.ACTIONS['run-close'] = function (ui) {
    PF.openDialog(ui, { title: 'End this run?', message: 'You can finish and save the run, or keep running. Ending without saving discards the current distance and time.', confirmLabel: 'Finish run', cancelLabel: 'Keep running', icon: 'flag', onConfirm: () => { PF.closeOverlays(ui); ui.mem.run.running = false; ui.mem.selectedActivity = 'long-run'; ui.navigate('running-detail'); } });
  };
  PF.ACTIONS['run-finish'] = function (ui) {
    const r = ui.mem.run;
    PF.openDialog(ui, { title: 'Finish run?', message: 'Save ' + r.distance.toFixed(2) + ' km in ' + PF.fmtTime(r.elapsed, true) + ' to History?', confirmLabel: 'Finish & review', cancelLabel: 'Keep running', icon: 'flag', onConfirm: () => { PF.closeOverlays(ui); r.running = false; ui.mem.selectedActivity = 'long-run'; ui.navigate('running-detail'); } });
  };

  // ═════════════════════════════════════════════════════════════════════════
  // WORKOUT COMPLETION & REVIEW
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.finish = function finish(ui) {
    const act = ui.mem.active || { elapsed: 3312, sessionTotalSets: 10 };
    const totalVol = 4102.5;
    const pb = (ui.mem.finishMood || 'Moderate');
    const rows = [
      { name: 'Barbell Bench Press', sets: '4 × 5 · 82.5 kg', detail: 'RIR 2 · PR', est: '96.3 kg e1RM' },
      { name: 'Barbell Row', sets: '3 × 8 · 72.5 kg', detail: 'RIR 2', est: '91.8 kg e1RM' },
      { name: 'Overhead Press', sets: '3 × 5 · 47.5 kg', detail: 'RIR 2', est: '55.4 kg e1RM' },
    ].map((r) => '<li class="pf-finish-ex"><div><strong>' + esc(r.name) + (r.detail.includes('PR') ? ' <em class="pf-prbadge">' + icon('award') + 'PR</em>' : '') + '</strong><small>' + esc(r.sets) + ' · ' + esc(r.detail) + '</small></div><span>' + esc(r.est) + '</span></li>').join('');
    const content = '<div class="pf-finish-page">' +
      '<header class="pf-focusbar"><button type="button" class="pf-iconbtn" data-pf-nav="home" aria-label="Back to Home">' + icon('close') + '</button><div class="pf-focusbar__title"><strong>Workout review</strong><span>Monday, 30 November · 17:30</span></div><div class="pf-focusbar__actions"><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-nav="share" aria-label="Share workout">' + icon('share') + '</button></div></header>' +
      (ui.seasonId ? '<div class="pf-season-celebration pf-season-celebration--' + ui.seasonId + '" role="status">' + PF.seasonSvg(ui.seasonId, 'ornament') + '<div class="pf-season-celebration__art">' + (ui.seasonId === 'christmas' ? PF.seasonArt('christmas', 'empty') : '') + '</div><span>' + (ui.seasonId === 'christmas' ? 'Session complete — Merry Christmas from OpenHybrid.' : ui.seasonId === 'halloween' ? 'Session complete — happy Halloween training.' : ui.seasonId === 'newyear' ? 'Session complete — a strong start to the year.' : ui.seasonId === 'easter' ? 'Session complete — enjoy the spring reset.' : 'Session complete — happy birthday!') + '</span></div>' : '') +
      '<main class="pf-finish-main">' +
        '<div class="pf-finish-head"><span class="pf-finish-check">' + icon('check') + '</span><div><p class="pf-eyebrow">Upper Strength · Week 5 · Build</p><h1>Workout complete</h1><p class="pf-sub">All planned working sets are logged and saved as a completed session.</p></div></div>' +
        '<div class="pf-finish-stats"><div class="pf-stat"><span class="pf-stat__label">Duration</span><strong class="pf-stat__value">55:12</strong></div><div class="pf-stat"><span class="pf-stat__label">Working sets</span><strong class="pf-stat__value">10 / 10</strong></div><div class="pf-stat"><span class="pf-stat__label">Volume</span><strong class="pf-stat__value">4,102 kg</strong></div><div class="pf-stat"><span class="pf-stat__label">Personal records</span><strong class="pf-stat__value">1</strong></div></div>' +
        '<div class="pf-prbanner pf-prbanner--big">' + icon('award') + '<div><strong>New personal record · Bench Press 82.5 kg × 5</strong><span>Estimated 1RM 96.3 kg, up from 93.3 kg on 23 November. First time at this load.</span></div></div>' +
        '<div class="pf-finish-grid">' +
          '<section class="pf-card"><div class="pf-card__head"><div><p class="pf-eyebrow">Exercise breakdown</p><p class="pf-card__sub">Working sets completed today</p></div><button type="button" class="pf-linkbtn" data-pf-nav="history">History ' + icon('chevronRight') + '</button></div><ul class="pf-finish-ex-list">' + rows + '</ul></section>' +
          '<aside class="pf-finish-side"><section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">How did that feel?</p></div><div class="pf-moodbtns" role="group" aria-label="Session effort">' + ['Easy', 'Moderate', 'Hard', 'All out'].map((m) => '<button type="button" data-pf-action="finish-mood" data-mood="' + m + '" aria-pressed="' + (pb === m) + '">' + m + '</button>').join('') + '</div><label class="pf-field"><span>Session note</span><textarea rows="2" placeholder="Optional note for your history">Strong session. Bar speed stayed quick on bench.</textarea></label></section><section class="pf-card pf-finish-actions-card"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="finish-save">' + icon('save') + 'Save & finish</button><div class="pf-finish-actionrow"><button type="button" class="pf-btn pf-btn--tonal" data-pf-nav="share">' + icon('share') + 'Share workout</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-nav="active">' + icon('edit') + 'Edit workout</button></div><button type="button" class="pf-btn pf-btn--ghost pf-btn--danger-ghost" data-pf-action="finish-discard">Discard workout</button></section></aside>' +
        '</div>' +
      '</main>' +
    '</div>';
    return { content, shell: { topbar: false, dock: false } };
  };
  PF.ACTIONS['finish-mood'] = function (ui, el) { ui.mem.finishMood = el.dataset.mood; ui.draw('[data-pf-action="finish-mood"][data-mood="' + el.dataset.mood + '"]'); };
  PF.ACTIONS['finish-save'] = function (ui) { ui.mem.active = null; ui.navigate('home'); PF.toast(ui, 'Workout saved to History', 'success', { label: 'Undo', onSelect: () => { ui.navigate('finish'); PF.toast(ui, 'Save undone — review restored'); } }); };
  PF.ACTIONS['finish-discard'] = function (ui) {
    PF.openDialog(ui, { title: 'Discard this workout?', message: 'The completed sets from this session will not be saved to History. Your program stays unchanged. This cannot be undone.', confirmLabel: 'Discard workout', cancelLabel: 'Keep reviewing', tone: 'danger', onConfirm: () => { PF.closeOverlays(ui); PF.toast(ui, 'Workout discarded (prototype)', 'danger'); ui.navigate('home'); } });
  };

  // ═════════════════════════════════════════════════════════════════════════
  // SHARE STUDIO
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.share = function share(ui) {
    const s = ui.mem.share;
    const template = PD.shareTemplates.find((t) => t.id === s.template) || PD.shareTemplates[1];
    const cardInner = s.template === 'minimal'
      ? '<div class="pf-share-card__brand">' + PF.brandMark() + '<span>open<span>Hybrid</span></span></div><div class="pf-share-card__minimal"><p class="pf-eyebrow">' + esc(s.dark ? 'Mon 30 Nov 2026' : 'Mon 30 Nov 2026') + '</p><h2>Upper<br>Strength.</h2><p>Week 5 · Build</p><div class="pf-share-card__minline"><span>55:12</span><span>10 sets</span><span>4,102 kg</span></div><p class="pf-share-card__small">New best · Bench Press 82.5 kg × 5</p></div><div class="pf-share-card__foot">Synthetic demo card · openHybrid</div>'
      : s.template === 'split'
        ? '<div class="pf-share-card__brand">' + PF.brandMark() + '<span>open<span>Hybrid</span></span></div><div class="pf-share-card__split"><div><p class="pf-eyebrow">Mon 30 Nov · Week 5</p><h2>Upper Strength</h2><p class="pf-share-card__pr">' + icon('award') + 'New PR · Bench 82.5 kg × 5</p><ul><li>Bench Press <strong>4 × 5 @ 82.5 kg</strong></li><li>Barbell Row <strong>3 × 8 @ 72.5 kg</strong></li><li>Overhead Press <strong>3 × 5 @ 47.5 kg</strong></li></ul></div><div class="pf-share-card__splitstats"><div><strong>55:12</strong><span>Duration</span></div><div><strong>10</strong><span>Sets</span></div><div><strong>4.1 t</strong><span>Volume</span></div></div></div><div class="pf-share-card__foot">Synthetic demo card · openHybrid</div>'
        : '<div class="pf-share-card__brand">' + PF.brandMark() + '<span>open<span>Hybrid</span></span></div><div class="pf-share-card__stat"><p class="pf-eyebrow">Upper Strength · Mon 30 Nov</p><div class="pf-share-card__heronum"><strong>4,102</strong><span>kg</span></div><p class="pf-share-card__statlabel">Total volume · 10 working sets · 55:12</p><div class="pf-share-card__pr">' + icon('award') + 'New PR · Bench Press 82.5 kg × 5</div><ul class="pf-share-card__chips"><li>' + icon('dumbbell') + 'Bench Press</li><li>' + icon('dumbbell') + 'Barbell Row</li><li>' + icon('dumbbell') + 'Overhead Press</li></ul></div><div class="pf-share-card__foot">Synthetic demo card · openHybrid</div>';
    return '<div class="pf-share-page">' +
      '<h1 class="pf-sr-only">Share Studio</h1>' +
      '<header class="pf-focusbar"><button type="button" class="pf-iconbtn" data-pf-nav="finish" aria-label="Back to workout review">' + icon('chevronLeft') + '</button><div class="pf-focusbar__title"><strong>Share Studio</strong><span>Local preview · on-device</span></div><div class="pf-focusbar__actions"><button type="button" class="pf-btn pf-btn--primary pf-btn--sm" data-pf-action="share-save">' + icon('download') + 'Save image</button></div></header>' +
      '<main class="pf-share-layout">' +
        '<section class="pf-share-preview" aria-label="Share card preview"><div class="pf-share-canvas pf-share-canvas--' + (s.format === '1:1' ? 'square' : s.format === '9:16' ? 'story' : 'portrait') + (s.dark ? ' is-dark' : ' is-light') + '"><div class="pf-share-card">' + cardInner + '</div></div><p class="pf-footnote">Preview updates live. Public sharing is optional; nothing is uploaded from OpenHybrid.</p></section>' +
        '<aside class="pf-card pf-share-controls"><div class="pf-card__head"><div><p class="pf-eyebrow">Design</p><h2>Share card</h2></div><span class="pf-chip pf-chip--sm">' + icon('lock') + 'On-device</span></div>' +
          '<fieldset class="pf-controlgroup"><legend>Template</legend><div class="pf-template-grid">' + PD.shareTemplates.map((t) => '<button type="button" class="pf-templatebtn' + (s.template === t.id ? ' is-selected' : '') + '" data-pf-action="share-template" data-template="' + t.id + '" aria-pressed="' + (s.template === t.id) + '"><strong>' + esc(t.name) + '</strong><small>' + esc(t.desc) + '</small></button>').join('') + '</div></fieldset>' +
          '<div class="pf-sharing-rows"><div class="pf-settingline"><div><strong>Background</strong><small>Card style, independent of app theme</small></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Card background"><button type="button" data-pf-action="share-dark" data-value="true" aria-pressed="' + s.dark + '">Dark</button><button type="button" data-pf-action="share-dark" data-value="false" aria-pressed="' + !s.dark + '">Light</button></div></div>' +
          '<div class="pf-settingline"><div><strong>Format</strong><small>Share destination</small></div><div class="pf-seg pf-seg--compact" role="group" aria-label="Card format"><button type="button" data-pf-action="share-format" data-value="4:5" aria-pressed="' + (s.format === '4:5') + '">4:5</button><button type="button" data-pf-action="share-format" data-value="1:1" aria-pressed="' + (s.format === '1:1') + '">1:1</button><button type="button" data-pf-action="share-format" data-value="9:16" aria-pressed="' + (s.format === '9:16') + '">9:16</button></div></div></div>' +
          '<fieldset class="pf-controlgroup"><legend>Include in image</legend>' + PF.switch('Session notes', s.notes, ' data-pf-change="share-toggle" data-key="notes"', 'Off by default for privacy') + PF.switch('GPS route', s.route, ' data-pf-change="share-toggle" data-key="route"', 'Only when a run route exists') + PF.switch('Bodyweight', s.body, ' data-pf-change="share-toggle" data-key="body"', 'Off by default') + '</fieldset>' +
          '<div class="pf-share-actions"><button type="button" class="pf-btn pf-btn--primary pf-btn--lg" data-pf-action="share-save">' + icon('download') + 'Save image</button><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="share-copy">' + icon('copy') + 'Copy caption</button><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="share-native">' + icon('share') + 'Share…</button></div>' +
          '<p class="pf-footnote">' + icon('shield') + ' Profile, notes, routes and bodyweight are excluded by default. Nothing is shared until you choose to share it.</p>' +
        '</aside>' +
      '</main>' +
    '</div>';
  };
  PF.ACTIONS['share-template'] = function (ui, el) { ui.mem.share.template = el.dataset.template; ui.draw('[data-pf-action="share-template"][data-template="' + el.dataset.template + '"]'); };
  PF.ACTIONS['share-dark'] = function (ui, el) { ui.mem.share.dark = el.dataset.value === 'true'; ui.draw('[data-pf-action="share-dark"][data-value="' + el.dataset.value + '"]'); };
  PF.ACTIONS['share-format'] = function (ui, el) { ui.mem.share.format = el.dataset.value; ui.draw('[data-pf-action="share-format"][data-value="' + el.dataset.value + '"]'); };
  PF.ACTIONS['share-toggle'] = function (ui, el) { ui.mem.share[el.dataset.key] = el.checked; PF.toast(ui, (el.checked ? 'Included ' : 'Excluded ') + el.dataset.key + ' from share card'); };
  PF.ACTIONS['share-save'] = function (ui, el) { el.disabled = true; const old = el.innerHTML; el.innerHTML = '<span class="pf-spinner" aria-hidden="true"></span>Rendering…'; setTimeout(() => { PF.toast(ui, 'Share card saved as image locally (prototype)'); el.disabled = false; el.innerHTML = old; }, 700); };
  PF.ACTIONS['share-copy'] = function (ui) { PF.toast(ui, 'Caption copied: “Upper Strength — 10 sets, 4,102 kg. New Bench Press PR.”'); };
  PF.ACTIONS['share-native'] = function (ui) { PF.toast(ui, 'System share sheet would open here (prototype)'); };

  // ═════════════════════════════════════════════════════════════════════════
  // PROGRAM EDITOR
  // ═════════════════════════════════════════════════════════════════════════
  PF.reflowProgram = function reflowProgram(program, currentWeek) {
    let cursor = 1;
    program.phases.forEach((p) => {
      p.duration = Math.max(1, p.duration || (p.end - p.start + 1) || 1);
      p.start = cursor; p.end = cursor + p.duration - 1; cursor = p.end + 1;
      p.state = p.end < currentWeek ? 'done' : (p.start <= currentWeek && currentWeek <= p.end ? 'current' : 'upcoming');
    });
    program.weeks = Math.max(1, cursor - 1);
    if (program.currentWeek) program.currentWeek = Math.min(program.currentWeek, program.weeks);
    return program;
  };
  function editorCurrentWeek(ui, p) {
    if (p.id === 'hybrid-16') return 8;
    if (ui.mem.editor.mode === 'new') return 1;
    return Math.min(p.currentWeek || 5, p.weeks || 5);
  }
  function editorPhaseTimeline(p, currentWeek) {
    return Array.from({ length: p.weeks }, (_, i) => {
      const w = i + 1;
      const ph = p.phases.find((x) => w >= x.start && w <= x.end);
      const st = w < currentWeek ? 'done' : w === currentWeek ? 'current' : 'upcoming';
      return '<li class="pf-tlnode pf-tlnode--' + st + (ph && ph.name === 'Deload' ? ' is-deload' : '') + '"><span class="pf-tlnode__dot">' + (st === 'done' ? icon('check') : ph && ph.name === 'Deload' ? icon('layers') : w) + '</span><small>W' + w + '</small></li>';
    }).join('');
  }
  function selectedRoutine(ui, p) {
    if (!p.routines || !p.routines.length) return null;
    if (!ui.mem.editor.routineId) return null;
    return p.routines.find((r) => r.id === ui.mem.editor.routineId) || null;
  }
  PF.SCREENS['program-editor'] = function programEditor(ui) {
    const e = ui.mem.editor;
    const p = PF.ensureProgramMeta(e.program || JSON.parse(JSON.stringify(PF.ensureProgramMeta(currentProgram(ui)))));
    e.program = p;
    if (!p.phases.every((ph) => ph.duration)) PF.reflowProgram(p, p.id === 'hybrid-16' ? 8 : (e.mode === 'new' ? 1 : (p.currentWeek || 5)));
    const isNew = e.mode === 'new';
    const currentWeek = editorCurrentWeek(ui, p);
    PF.reflowProgram(p, currentWeek);
    const tab = e.tab || 'phases';
    let body = '';
    if (tab === 'phases') {
      const phaseRows = p.phases.map((ph, i) => '<div class="pf-editor-phase"><div class="pf-editor-phase__num">' + String(i + 1).padStart(2, '0') + '</div><div class="pf-editor-phase__fields"><label class="pf-field pf-field--inline"><span class="pf-sr-only">Phase ' + (i + 1) + ' name</span><input type="text" value="' + esc(ph.name) + '" data-pf-change="editor-phase-name" data-index="' + i + '" aria-label="Phase ' + (i + 1) + ' name"></label><div class="pf-editor-phase__meta"><span class="pf-chip pf-chip--sm' + (ph.name === 'Deload' ? ' pf-chip--warning' : ph.state === 'current' ? ' pf-chip--accent' : '') + '">' + esc(ph.state) + '</span><small>Weeks ' + ph.start + '–' + ph.end + '</small></div></div><div class="pf-stepper"><button type="button" data-pf-action="editor-weeks-dec" data-index="' + i + '" aria-label="Remove one week from ' + esc(ph.name) + '">' + icon('minus') + '</button><span>' + ph.duration + ' wk</span><button type="button" data-pf-action="editor-weeks-inc" data-index="' + i + '" aria-label="Add one week to ' + esc(ph.name) + '">' + icon('plus') + '</button></div>' + (p.phases.length > 1 ? '<button type="button" class="pf-iconbtn pf-remove" data-pf-action="editor-phase-remove" data-index="' + i + '" aria-label="Remove ' + esc(ph.name) + ' phase">' + icon('trash') + '</button>' : '') + '</div>').join('');
      body = '<div class="pf-editor-grid"><section class="pf-card pf-editor-main"><div class="pf-card__head"><div><h2>Program details</h2><p class="pf-card__sub">Name, duration, blocks and phases</p></div><span class="pf-chip pf-chip--sm">' + p.weeks + ' weeks</span></div>' +
        '<div class="pf-form-grid pf-form-grid--two"><label class="pf-field"><span>Program name</span><input type="text" value="' + esc(p.name) + '" data-pf-input="editor-name"></label><label class="pf-field"><span>Goal</span><input type="text" value="' + esc(p.goal) + '" data-pf-input="editor-goal"></label></div>' +
        '<label class="pf-field"><span>Description</span><textarea rows="2" data-pf-input="editor-description" placeholder="What is this program for?">' + esc(p.description || '') + '</textarea></label>' +
        '<div class="pf-settingline pf-editor-duration"><div><strong>Total duration</strong><small>Adjusts the final phase; all phase lengths can be edited below</small></div><div class="pf-stepper"><button type="button" data-pf-action="editor-total-dec" aria-label="Remove one week from program">' + icon('minus') + '</button><span>' + p.weeks + ' wk</span><button type="button" data-pf-action="editor-total-inc" aria-label="Add one week to program">' + icon('plus') + '</button></div></div>' +
        '<div class="pf-editor-section-head"><h3>Blocks &amp; phases</h3><span class="pf-card__sub">Variable lengths supported</span></div>' +
        '<div class="pf-editor-phases">' + phaseRows + '</div>' +
        '<button type="button" class="pf-btn pf-btn--ghost" data-pf-action="editor-phase-add">' + icon('plus') + 'Add phase</button></section>' +
        '<aside class="pf-card pf-editor-preview"><div class="pf-card__head"><div><h2>Timeline preview</h2><p class="pf-card__sub">' + esc(p.name) + ' · ' + p.weeks + ' weeks</p></div><span class="pf-chip pf-chip--sm pf-chip--accent">Week ' + Math.min(currentWeek, p.weeks) + '</span></div><div class="pf-timeline-scroll' + (p.weeks > 8 ? ' is-long' : '') + '"><div class="pf-timeline" style="--weeks:' + p.weeks + '"><div class="pf-timeline__rail"><span style="width:' + ((Math.min(currentWeek, p.weeks) - 1) / Math.max(1, p.weeks - 1) * 100) + '%"></span></div><ol class="pf-timeline__weeks">' + editorPhaseTimeline(p, currentWeek) + '</ol></div></div><div class="pf-phases">' + p.phases.map((ph) => '<span class="pf-phase' + (ph.state === 'current' ? ' is-current' : ph.name === 'Deload' ? ' is-deload' : '') + '"><strong>' + esc(ph.name) + '</strong><em>W' + ph.start + (ph.end !== ph.start ? '–' + ph.end : '') + '</em></span>').join('') + '</div></aside></div>';
    } else if (tab === 'schedule') {
      const defaults = { mon: 'Upper Strength', tue: 'Lower Strength', wed: 'Recovery', thu: 'Push + Easy Run', fri: 'Recovery', sat: 'Long Run', sun: 'Rest' };
      const sched = Object.assign({}, defaults, p.schedule || {});
      const routineNames = (p.routines || []).map((r) => r.title);
      const baseOptions = ['Upper Strength', 'Lower Strength', 'Push + Easy Run', 'Long Run', 'Recovery', 'Rest', 'Rest day'];
      const options = Array.from(new Set(baseOptions.concat(routineNames)));
      const dayLabels = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
      body = '<section class="pf-card pf-editor-main"><div class="pf-card__head"><div><h2>Weekly schedule</h2><p class="pf-card__sub">Repeatable week · applies across the program</p></div><button type="button" class="pf-btn pf-btn--ghost pf-btn--sm" data-pf-action="editor-tab" data-tab="routines">' + icon('list') + 'Manage routines</button></div><div class="pf-editor-week">' + Object.keys(defaults).map((dow) => {
        const val = sched[dow] || defaults[dow];
        const vals = options.includes(val) ? options : options.concat([val]);
        const disc = val.includes('Run') ? (val === 'Push + Easy Run' ? 'conditioning' : 'running') : val === 'Recovery' ? 'recovery' : (val === 'Rest' || val === 'Rest day') ? 'rest' : 'strength';
        return '<div class="pf-editor-day"><span class="pf-editor-day__disc pf-disc-icon ' + PF.disc(disc).cls + '">' + icon(PF.disc(disc).icon) + '</span><div><strong>' + dayLabels[dow] + '</strong><small>' + ((val === 'Rest' || val === 'Rest day' || val === 'Recovery') ? 'Recovery day' : 'Scheduled session') + '</small></div><label class="pf-inline-select"><span class="pf-sr-only">' + dayLabels[dow] + ' session</span><select data-pf-change="editor-schedule" data-day="' + dow + '" aria-label="' + dayLabels[dow] + ' session">' + vals.map((o) => '<option' + (o === val ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>' + icon('chevronDown') + '</label><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="editor-open-routine" data-session="' + esc(val) + '" aria-label="Edit ' + dayLabels[dow] + ' routine" title="Edit routine">' + icon('edit') + '</button></div>';
      }).join('') + '</div><p class="pf-card__note">Assign any routine to a weekday. Editing a routine updates every weekday that uses it. Completed history is never rewritten.</p></section>';
    } else if (tab === 'routines') {
      if (!e.routineId && p.routines.length) e.routineId = p.routines[0].id;
      const sel = selectedRoutine(ui, p);
      const rows = p.routines.map((r, i) => '<li class="pf-editor-routine' + (sel && r.id === sel.id ? ' is-selected' : '') + '"><button type="button" class="pf-editor-routine__main" data-pf-action="routine-select" data-routine="' + r.id + '" aria-pressed="' + !!(sel && r.id === sel.id) + '"><span class="pf-disc-icon ' + PF.disc(r.discipline).cls + '">' + icon(PF.disc(r.discipline).icon) + '</span><span><strong>' + esc(r.title) + '</strong><small>' + (r.exercises ? r.exercises.length : 0) + ' exercises · ' + esc((r.exercises || []).reduce((s, x) => s + (Number(x.sets) || 0), 0)) + ' sets</small></span></button><div class="pf-editor-routine__actions"><button type="button" class="pf-iconbtn pf-star' + (ui.mem.favouriteRoutines && ui.mem.favouriteRoutines[r.id] ? ' is-on' : '') + '" data-pf-action="editor-routine-fav" data-routine="' + r.id + '" aria-pressed="' + !!(ui.mem.favouriteRoutines && ui.mem.favouriteRoutines[r.id]) + '" aria-label="Favourite ' + esc(r.title) + '">' + icon('star') + '</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="editor-routine-up" data-index="' + i + '" aria-label="Move ' + esc(r.title) + ' up"' + (i === 0 ? ' disabled' : '') + '>' + icon('chevronUp') + '</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="editor-routine-down" data-index="' + i + '" aria-label="Move ' + esc(r.title) + ' down"' + (i === p.routines.length - 1 ? ' disabled' : '') + '>' + icon('chevronDown') + '</button></div></li>').join('');
      let editorPanel = '<div class="pf-routine-editor pf-routine-editor--empty"><p class="pf-card__empty">Select a routine to edit its exercises, sets, effort targets, rest and supersets.</p><button type="button" class="pf-btn pf-btn--primary" data-pf-action="editor-routine-new">' + icon('plus') + 'Create routine</button></div>';
      if (sel) {
        const exRows = (sel.exercises || []).map((ex, idx) => '<li class="pf-routine-ex" data-ex-index="' + idx + '"><span class="pf-routine-ex__num">' + String(idx + 1).padStart(2, '0') + '</span><div class="pf-routine-ex__head"><strong>' + esc(ex.name) + '</strong><span class="pf-routine-ex__actions"><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="routine-ex-move" data-index="' + idx + '" data-dir="-1" aria-label="Move ' + esc(ex.name) + ' up"' + (idx === 0 ? ' disabled' : '') + '>' + icon('chevronUp') + '</button><button type="button" class="pf-iconbtn pf-iconbtn--border" data-pf-action="routine-ex-move" data-index="' + idx + '" data-dir="1" aria-label="Move ' + esc(ex.name) + ' down"' + (idx === (sel.exercises || []).length - 1 ? ' disabled' : '') + '>' + icon('chevronDown') + '</button><button type="button" class="pf-iconbtn pf-remove" data-pf-action="routine-ex-remove" data-index="' + idx + '" aria-label="Remove ' + esc(ex.name) + '">' + icon('trash') + '</button></span></div><div class="pf-routine-ex__fields">' +
          '<label class="pf-minifield"><span>Sets</span><input type="number" inputmode="numeric" min="1" max="12" step="1" value="' + (ex.sets || 3) + '" data-pf-change="routine-ex-field" data-index="' + idx + '" data-field="sets"></label>' +
          '<label class="pf-minifield"><span>Reps</span><input type="number" inputmode="numeric" min="1" max="100" step="1" value="' + (ex.reps || 8) + '" data-pf-change="routine-ex-field" data-index="' + idx + '" data-field="reps"></label>' +
          '<label class="pf-minifield"><span>Effort</span><select data-pf-change="routine-ex-field" data-index="' + idx + '" data-field="effortMode"><option value="rir"' + ((ex.effortMode || 'rir') === 'rir' ? ' selected' : '') + '>RIR</option><option value="rpe"' + (ex.effortMode === 'rpe' ? ' selected' : '') + '>RPE</option></select></label>' +
          '<label class="pf-minifield"><span>' + ((ex.effortMode || 'rir') === 'rpe' ? 'RPE' : 'RIR') + ' target</span><input type="number" inputmode="numeric" min="0" max="10" step="1" value="' + (ex.rir == null ? 2 : ex.rir) + '" data-pf-change="routine-ex-field" data-index="' + idx + '" data-field="rir"></label>' +
          '<label class="pf-minifield"><span>Rest (s)</span><input type="number" inputmode="numeric" min="0" max="600" step="15" value="' + (ex.rest || 90) + '" data-pf-change="routine-ex-field" data-index="' + idx + '" data-field="rest"></label>' +
          '<label class="pf-minifield"><span>Superset</span><select data-pf-change="routine-ex-field" data-index="' + idx + '" data-field="superset"><option value="">None</option>' + ['A', 'B', 'C', 'D'].map((g) => '<option value="' + g + '"' + (ex.superset === g ? ' selected' : '') + '>' + g + '</option>').join('') + '</select></label>' +
          '<label class="pf-minifield pf-minifield--wide"><span>Tempo</span><input type="text" placeholder="e.g. 3-1-1" value="' + esc(ex.tempo || '') + '" data-pf-change="routine-ex-field" data-index="' + idx + '" data-field="tempo"></label>' +
          '<label class="pf-minifield pf-minifield--wide"><span>Substitute</span><input type="text" placeholder="Alternative movement" value="' + esc(ex.substitute || '') + '" data-pf-change="routine-ex-field" data-index="' + idx + '" data-field="substitute"></label>' +
        '</div></li>').join('');
        editorPanel = '<div class="pf-routine-editor"><div class="pf-card__head"><div><p class="pf-eyebrow">Editing routine</p><h2>' + esc(sel.title) + '</h2></div><div class="pf-routine-editor__head-actions"><button type="button" class="pf-btn pf-btn--ghost pf-btn--sm" data-pf-action="editor-routine-duplicate" data-routine="' + sel.id + '">' + icon('copy') + 'Duplicate</button><button type="button" class="pf-btn pf-btn--ghost pf-btn--sm" data-pf-action="routine-done">Done</button></div></div>' +
          '<label class="pf-field"><span>Routine name</span><input type="text" value="' + esc(sel.title) + '" data-pf-input="routine-name" data-routine="' + sel.id + '"></label>' +
          '<div class="pf-form-grid pf-form-grid--two"><label class="pf-field"><span>Focus</span><select data-pf-change="routine-discipline" data-routine="' + sel.id + '">' + ['strength', 'running', 'conditioning', 'mobility'].map((d) => '<option value="' + d + '"' + (sel.discipline === d ? ' selected' : '') + '>' + d[0].toUpperCase() + d.slice(1) + '</option>').join('') + '</select></label><label class="pf-field"><span>Description</span><input type="text" value="' + esc(sel.description || '') + '" data-pf-input="routine-description" data-routine="' + sel.id + '"></label></div>' +
          '<div class="pf-routine-ex-list">' + (exRows || '<p class="pf-card__empty">No exercises yet. Add the first movement below.</p>') + '</div>' +
          '<div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="routine-add-exercise" data-routine="' + sel.id + '">' + icon('plus') + 'Add exercise</button><button type="button" class="pf-btn pf-btn--ghost pf-btn--danger-ghost" data-pf-action="routine-remove" data-routine="' + sel.id + '">' + icon('trash') + 'Remove routine</button></div>' +
          '<p class="pf-footnote">' + (sel.exercises || []).length + ' exercises · ' + esc(sel.progression || 'Routine-level progression uses the program rule by default.') + '</p></div>';
      }
      body = '<div class="pf-routines-layout"><section class="pf-card pf-routine-master"><div class="pf-card__head"><div><h2>Routines</h2><p class="pf-card__sub">' + p.routines.length + ' reusable routines</p></div><button type="button" class="pf-btn pf-btn--tonal pf-btn--sm" data-pf-action="editor-routine-new">' + icon('plus') + 'New routine</button></div><ul class="pf-editor-routines">' + rows + '</ul></section>' + editorPanel + '</div>';
    } else {
      const prog = p.progression || {};
      const modes = [['double', 'Double progression'], ['linear', 'Linear load'], ['percent', 'Percentage'], ['rpe', 'RPE-led'], ['custom', 'Custom']];
      const deloadModes = [['both', 'Reduce load & sets'], ['load', 'Reduce load only'], ['sets', 'Reduce sets only']];
      body = '<section class="pf-card pf-editor-main"><div class="pf-card__head"><div><h2>Progression &amp; deloads</h2><p class="pf-card__sub">Default rule applied when a routine does not override it</p></div></div>' +
        '<div class="pf-form-grid pf-form-grid--two"><label class="pf-field"><span>Progression rule</span><select data-pf-change="progression-field" data-field="mode">' + modes.map(([v, l]) => '<option value="' + v + '"' + ((prog.mode || 'double') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label><label class="pf-field"><span>Load increment (kg)</span><input type="number" step="0.5" min="0.5" inputmode="decimal" value="' + (prog.loadStep == null ? 2.5 : prog.loadStep) + '" data-pf-change="progression-field" data-field="loadStep"></label></div>' +
        '<label class="pf-field"><span>Rule description</span><input type="text" value="' + esc(prog.rule || '') + '" data-pf-input="progression-rule"></label>' +
        '<div class="pf-form-grid pf-form-grid--two"><label class="pf-field"><span>Deload every (weeks)</span><input type="number" min="0" max="12" step="1" value="' + (prog.deloadEvery == null ? 4 : prog.deloadEvery) + '" data-pf-change="progression-field" data-field="deloadEvery"></label><label class="pf-field"><span>Deload load reduction (%)</span><input type="number" min="0" max="60" step="5" value="' + (prog.deloadDrop == null ? 40 : prog.deloadDrop) + '" data-pf-change="progression-field" data-field="deloadDrop"></label><label class="pf-field"><span>Sets removed in deload</span><input type="number" min="0" max="4" step="1" value="' + (prog.deloadSets == null ? 2 : prog.deloadSets) + '" data-pf-change="progression-field" data-field="deloadSets"></label><label class="pf-field"><span>Deload behaviour</span><select data-pf-change="progression-field" data-field="deloadMode">' + deloadModes.map(([v, l]) => '<option value="' + v + '"' + ((prog.deloadMode || 'both') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label></div>' +
        '<div class="pf-insight-box"><strong>What happens each block</strong><p>' + esc(prog.rule || 'Add load when all sets reach the top of the rep range at target RIR.') + ' Deload every ' + (prog.deloadEvery == null ? 4 : prog.deloadEvery) + ' weeks: reduce load by ' + (prog.deloadDrop == null ? 40 : prog.deloadDrop) + '% and remove ' + (prog.deloadSets == null ? 2 : prog.deloadSets) + ' sets.</p></div>' +
        '<p class="pf-footnote">Changes apply when you save the program. Deloads are planned phases — existing logged history is never edited.</p></section>';
    }
    const tabs = [['phases', 'Program'], ['schedule', 'Schedule'], ['routines', 'Routines'], ['progression', 'Progression']].map(([id, label]) => '<button type="button" role="tab" aria-selected="' + (tab === id) + '" data-pf-action="editor-tab" data-tab="' + id + '">' + label + '</button>').join('');
    const content = '<div class="pf-page pf-editor pf-editor--b1">' +
      PF.pageHead(ui, { eyebrow: isNew ? 'New program' : 'Program editor', title: isNew ? 'Create program' : 'Edit program', sub: (e.dirty ? 'Unsaved changes · ' : '') + esc(p.name) + ' · ' + p.weeks + ' weeks', back: { label: 'Plans', screen: 'plans' }, actions: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-action="editor-discard">Discard</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="editor-save">' + icon('save') + 'Save changes</button>' }) +
      '<div class="pf-tabs pf-tabs--underline" role="tablist" aria-label="Program editor sections">' + tabs + '</div>' +
      body +
    '</div>';
    return { content, shell: { topbar: false, dock: true } };
  };
  PF.ACTIONS['editor-tab'] = function (ui, el) { ui.mem.editor.tab = el.dataset.tab; ui.draw('[data-pf-action="editor-tab"][data-tab="' + el.dataset.tab + '"]'); };
  PF.ACTIONS['editor-name'] = function (ui, el) { ui.mem.editor.program.name = el.value; ui.mem.editor.dirty = true; };
  PF.ACTIONS['editor-goal'] = function (ui, el) { ui.mem.editor.program.goal = el.value; ui.mem.editor.dirty = true; };
  PF.ACTIONS['editor-description'] = function (ui, el) { ui.mem.editor.program.description = el.value; ui.mem.editor.dirty = true; };
  PF.ACTIONS['editor-phase-name'] = function (ui, el) { const p = ui.mem.editor.program; const idx = Number(el.dataset.index); if (p.phases[idx]) p.phases[idx].name = el.value; ui.mem.editor.dirty = true; };
  PF.ACTIONS['editor-phase-add'] = function (ui) { const p = ui.mem.editor.program; p.phases.push({ name: 'Custom phase', duration: 1, state: 'upcoming', detail: 'Custom phase — describe the focus for this block.' }); PF.reflowProgram(p, editorCurrentWeek(ui, p)); ui.mem.editor.dirty = true; ui.draw('[data-pf-action="editor-phase-add"]'); PF.toast(ui, 'Custom phase added'); };
  PF.ACTIONS['editor-phase-remove'] = function (ui, el) { const p = ui.mem.editor.program; if (p.phases.length <= 1) return; p.phases.splice(Number(el.dataset.index), 1); PF.reflowProgram(p, editorCurrentWeek(ui, p)); ui.mem.editor.dirty = true; ui.draw(); PF.toast(ui, 'Phase removed'); };
  PF.ACTIONS['editor-weeks-inc'] = function (ui, el) { const p = ui.mem.editor.program; const ph = p.phases[Number(el.dataset.index)]; if (ph) { ph.duration = Math.min(52, (ph.duration || (ph.end - ph.start + 1)) + 1); PF.reflowProgram(p, editorCurrentWeek(ui, p)); ui.mem.editor.dirty = true; ui.draw('[data-pf-action="editor-weeks-inc"][data-index="' + el.dataset.index + '"]'); } };
  PF.ACTIONS['editor-weeks-dec'] = function (ui, el) { const p = ui.mem.editor.program; const ph = p.phases[Number(el.dataset.index)]; if (ph) { ph.duration = Math.max(1, (ph.duration || (ph.end - ph.start + 1)) - 1); PF.reflowProgram(p, editorCurrentWeek(ui, p)); ui.mem.editor.dirty = true; ui.draw('[data-pf-action="editor-weeks-dec"][data-index="' + el.dataset.index + '"]'); } };
  PF.ACTIONS['editor-total-inc'] = function (ui) { const p = ui.mem.editor.program; const ph = p.phases[p.phases.length - 1]; if (!ph || p.weeks >= 52) return; ph.duration = (ph.duration || (ph.end - ph.start + 1)) + 1; PF.reflowProgram(p, editorCurrentWeek(ui, p)); ui.mem.editor.dirty = true; ui.draw('[data-pf-action="editor-total-inc"]'); };
  PF.ACTIONS['editor-total-dec'] = function (ui) { const p = ui.mem.editor.program; const ph = p.phases[p.phases.length - 1]; if (!ph || p.weeks <= p.phases.length) return; ph.duration = Math.max(1, (ph.duration || (ph.end - ph.start + 1)) - 1); PF.reflowProgram(p, editorCurrentWeek(ui, p)); ui.mem.editor.dirty = true; ui.draw('[data-pf-action="editor-total-dec"]'); };
  PF.ACTIONS['editor-schedule'] = function (ui, el) { const p = ui.mem.editor.program; p.schedule = p.schedule || {}; p.schedule[el.dataset.day] = el.value; ui.mem.editor.dirty = true; ui.draw('[data-pf-change="editor-schedule"][data-day="' + el.dataset.day + '"]'); PF.toast(ui, 'Schedule updated'); };
  PF.ACTIONS['editor-open-routine'] = function (ui, el) {
    const p = ui.mem.editor.program;
    const wanted = el.dataset.session;
    const found = (p.routines || []).find((r) => r.title === wanted);
    if (!found) { PF.toast(ui, wanted + ' is a recovery/rest entry — no routine to edit'); return; }
    ui.mem.editor.tab = 'routines'; ui.mem.editor.routineId = found.id; ui.draw();
  };
  PF.ACTIONS['editor-routine-fav'] = function (ui, el) { ui.mem.favouriteRoutines = ui.mem.favouriteRoutines || { upper: true, lower: true, 'push-run': false, 'long-run': true, lunch: false }; ui.mem.favouriteRoutines[el.dataset.routine] = !ui.mem.favouriteRoutines[el.dataset.routine]; ui.draw('[data-pf-action="editor-routine-fav"][data-routine="' + el.dataset.routine + '"]'); };
  PF.ACTIONS['editor-routine-up'] = function (ui, el) { const p = ui.mem.editor.program; const i = Number(el.dataset.index); if (i <= 0) return; const arr = p.routines; [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; ui.mem.editor.dirty = true; ui.draw('[data-pf-action="editor-routine-up"][data-index="' + (i - 1) + '"]'); };
  PF.ACTIONS['editor-routine-down'] = function (ui, el) { const p = ui.mem.editor.program; const i = Number(el.dataset.index); if (i >= p.routines.length - 1) return; const arr = p.routines; [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; ui.mem.editor.dirty = true; ui.draw('[data-pf-action="editor-routine-down"][data-index="' + (i + 1) + '"]'); };
  PF.ACTIONS['routine-select'] = function (ui, el) { ui.mem.editor.routineId = el.dataset.routine; ui.draw('[data-pf-action="routine-select"][data-routine="' + el.dataset.routine + '"]'); };
  PF.ACTIONS['routine-done'] = function (ui) { ui.mem.editor.routineId = null; ui.draw(); };
  PF.ACTIONS['editor-routine-new'] = function (ui) {
    const p = ui.mem.editor.program;
    PF.openSheet(ui, { eyebrow: 'New routine', title: 'Create routine', body: '<p class="pf-sheet-lede">Name the routine, then add exercises and set targets. It is saved with the program when you press Save changes.</p><label class="pf-field"><span>Routine name</span><input type="text" data-pf-routine-new-name placeholder="e.g. Saturday Accessories"></label><label class="pf-field"><span>Focus</span><select data-pf-routine-new-disc><option value="strength">Strength</option><option value="running">Running</option><option value="conditioning">Conditioning</option><option value="mobility">Mobility</option></select></label>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="routine-new-save">Create routine</button>' });
    void p;
  };
  PF.ACTIONS['routine-new-save'] = function (ui) {
    const layer = ui.overlays[ui.overlays.length - 1];
    const nameEl = layer && layer.querySelector('[data-pf-routine-new-name]'); const discEl = layer && layer.querySelector('[data-pf-routine-new-disc]');
    const name = (nameEl && nameEl.value.trim()) || 'New routine';
    const id = 'routine-' + Date.now();
    const p = ui.mem.editor.program;
    p.routines = p.routines || [];
    p.routines.push({ id, title: name, discipline: discEl ? discEl.value : 'strength', description: '', meta: '0 exercises', last: 'New routine', exercises: [], progression: 'Uses program progression rule' });
    ui.mem.editor.routineId = id; ui.mem.editor.dirty = true;
    PF.closeOverlays(ui); ui.draw('[data-pf-action="routine-select"][data-routine="' + id + '"]'); PF.toast(ui, name + ' created');
  };
  PF.ACTIONS['editor-routine-duplicate'] = function (ui, el) {
    const p = ui.mem.editor.program;
    const src = (p.routines || []).find((r) => r.id === el.dataset.routine);
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src)); copy.id = 'routine-' + Date.now(); copy.title = src.title + ' (copy)';
    p.routines.push(copy); ui.mem.editor.routineId = copy.id; ui.mem.editor.dirty = true;
    ui.draw('[data-pf-action="editor-routine-duplicate"]'); PF.toast(ui, 'Routine duplicated');
  };
  PF.ACTIONS['routine-remove'] = function (ui, el) {
    const p = ui.mem.editor.program;
    const r = (p.routines || []).find((x) => x.id === el.dataset.routine);
    if (!r || p.routines.length <= 1) { PF.toast(ui, 'Keep at least one routine in the program', 'error'); return; }
    PF.openDialog(ui, { title: 'Remove ' + r.title + '?', message: 'The routine is removed from this program draft. You can still Discard before saving to restore it.', confirmLabel: 'Remove routine', cancelLabel: 'Keep routine', tone: 'danger', onConfirm: () => { p.routines = p.routines.filter((x) => x.id !== r.id); ui.mem.editor.routineId = p.routines.length ? p.routines[0].id : null; ui.mem.editor.dirty = true; ui.draw(); PF.toast(ui, 'Routine removed'); } });
  };
  PF.ACTIONS['routine-name'] = function (ui, el) { const p = ui.mem.editor.program; const r = (p.routines || []).find((x) => x.id === el.dataset.routine); if (r) { r.title = el.value; ui.mem.editor.dirty = true; } };
  PF.ACTIONS['routine-description'] = function (ui, el) { const p = ui.mem.editor.program; const r = (p.routines || []).find((x) => x.id === el.dataset.routine); if (r) { r.description = el.value; ui.mem.editor.dirty = true; } };
  PF.ACTIONS['routine-discipline'] = function (ui, el) { const p = ui.mem.editor.program; const r = (p.routines || []).find((x) => x.id === el.dataset.routine); if (r) { r.discipline = el.value; ui.mem.editor.dirty = true; ui.draw('[data-pf-change="routine-discipline"][data-routine="' + el.dataset.routine + '"]'); } };
  PF.ACTIONS['routine-add-exercise'] = function (ui) {
    const list = PD.exercises || [];
    PF.openSheet(ui, { eyebrow: 'Exercise picker', title: 'Add exercise', body: '<p class="pf-sheet-lede">Choose a movement. Sets, reps, effort and rest defaults can be edited after adding.</p><label class="pf-search pf-search--field">' + icon('search') + '<input type="search" data-pf-picker-search placeholder="Search exercises" aria-label="Search exercises"></label><div class="pf-option-list pf-picker-list">' + list.map((ex) => '<button type="button" class="pf-option" data-pf-action="routine-exercise-pick" data-ex-id="' + ex.id + '"><span class="pf-exercise-avatar">' + icon(ex.category === 'Mobility' ? 'body' : 'dumbbell') + '</span><div><strong>' + esc(ex.name) + '</strong><span>' + esc(ex.muscle) + ' · ' + esc(ex.equipment) + '</span></div></button>').join('') + '</div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button>', onMount: (layer) => { const input = layer.querySelector('[data-pf-picker-search]'); if (input) input.addEventListener('input', () => { const q = input.value.trim().toLowerCase(); layer.querySelectorAll('.pf-picker-list .pf-option').forEach((btn) => { const t = (btn.textContent || '').toLowerCase(); btn.hidden = q && !t.includes(q); }); }); } });
  };
  PF.ACTIONS['routine-exercise-pick'] = function (ui, el) {
    const p = ui.mem.editor.program;
    const r = selectedRoutine(ui, p) || (p.routines && p.routines[0]);
    if (!r) return;
    const ex = (PD.exercises || []).find((x) => x.id === el.dataset.exId);
    if (!ex) return;
    r.exercises = r.exercises || [];
    r.exercises.push({ id: ex.id, name: ex.name, sets: 3, reps: 8, effortMode: 'rir', rir: 2, rest: 90, superset: '', tempo: '', note: '', substitute: '' });
    ui.mem.editor.dirty = true;
    PF.closeOverlays(ui); ui.draw('[data-pf-action="routine-add-exercise"]'); PF.toast(ui, ex.name + ' added to ' + r.title);
  };
  PF.ACTIONS['routine-ex-field'] = function (ui, el) {
    const p = ui.mem.editor.program;
    const r = selectedRoutine(ui, p);
    if (!r) return;
    const idx = Number(el.dataset.index); const ex = r.exercises && r.exercises[idx];
    if (!ex) return;
    const field = el.dataset.field;
    if (['sets', 'reps', 'rir', 'rest'].includes(field)) ex[field] = Math.max(0, Math.round(Number(el.value) || 0));
    else ex[field] = el.value;
    ui.mem.editor.dirty = true;
    if (field === 'effortMode') ui.draw('[data-pf-change="routine-ex-field"][data-index="' + idx + '"][data-field="effortMode"]');
  };
  PF.ACTIONS['routine-ex-move'] = function (ui, el) { const p = ui.mem.editor.program; const r = selectedRoutine(ui, p); if (!r) return; const i = Number(el.dataset.index); const j = i + (Number(el.dataset.dir) || 0); if (j < 0 || j >= r.exercises.length) return; [r.exercises[i], r.exercises[j]] = [r.exercises[j], r.exercises[i]]; ui.mem.editor.dirty = true; ui.draw('[data-pf-action="routine-ex-move"][data-index="' + i + '"][data-dir="' + el.dataset.dir + '"]'); };
  PF.ACTIONS['routine-ex-remove'] = function (ui, el) { const p = ui.mem.editor.program; const r = selectedRoutine(ui, p); if (!r) return; const i = Number(el.dataset.index); r.exercises.splice(i, 1); ui.mem.editor.dirty = true; ui.draw('[data-pf-action="routine-add-exercise"]'); PF.toast(ui, 'Exercise removed'); };
  PF.ACTIONS['progression-field'] = function (ui, el) {
    const p = ui.mem.editor.program; p.progression = p.progression || {};
    const f = el.dataset.field;
    if (['loadStep', 'deloadEvery', 'deloadDrop', 'deloadSets'].includes(f)) p.progression[f] = Math.max(0, Number(el.value) || 0);
    else p.progression[f] = el.value;
    ui.mem.editor.dirty = true;
    if (f === 'mode' || f === 'deloadMode') ui.draw('[data-pf-change="progression-field"][data-field="' + f + '"]');
  };
  PF.ACTIONS['progression-rule'] = function (ui, el) { const p = ui.mem.editor.program; p.progression = p.progression || {}; p.progression.rule = el.value; ui.mem.editor.dirty = true; };
  PF.ACTIONS['editor-discard'] = function (ui) {
    if (!ui.mem.editor.dirty) { ui.navigate('plans'); return; }
    PF.openDialog(ui, { title: 'Discard unsaved changes?', message: 'Your edits to this program have not been saved. Discarding leaves the active program unchanged.', confirmLabel: 'Discard changes', cancelLabel: 'Keep editing', tone: 'danger', onConfirm: () => { PF.closeOverlays(ui); ui.mem.editor.dirty = false; ui.navigate('plans'); } });
  };
  PF.ACTIONS['editor-save'] = function (ui) {
    const p = ui.mem.editor.program;
    if (!String(p.name || '').trim()) { PF.toast(ui, 'Add a program name before saving', 'error'); return; }
    PF.ensureProgramMeta(p);
    PF.reflowProgram(p, editorCurrentWeek(ui, p));
    p.id = p.id === 'custom-new' ? 'custom-' + Date.now() : p.id;
    p.currentWeek = Math.min(p.currentWeek || (p.id === 'hybrid-16' ? 8 : (ui.mem.editor.mode === 'new' ? 1 : 5)), p.weeks);
    p.phases.forEach((ph) => { ph.detail = ph.detail || 'Custom phase — describe the focus for this block.'; });
    p.length = p.weeks + '-week program';
    PF.programs[p.id] = JSON.parse(JSON.stringify(p));
    ui.mem.programId = p.id;
    ui.mem.editor.dirty = false;
    ui.navigate('plans');
    PF.toast(ui, p.name + ' saved');
  };

  // ═════════════════════════════════════════════════════════════════════════
  // ONBOARDING
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.onboarding = function onboarding(ui) {
    const step = ui.mem.onboardingStep || 1;
    const f = ui.mem.onboardingForm || { name: 'Alex', sex: '', units: 'kg', goal: 'Hybrid strength & running' };
    const steps = '<ol class="pf-ob-steps" aria-label="Onboarding progress">' + [1, 2, 3].map((n) => '<li class="' + (n === step ? 'is-current' : n < step ? 'is-done' : '') + '"><span>' + (n < step ? icon('check') : n) + '</span><small>' + ['Welcome', 'Profile', 'Ready'][n - 1] + '</small></li>').join('') + '</ol>';
    let body = '';
    if (step === 1) {
      body = '<div class="pf-ob-hero"><p class="pf-eyebrow">Local-first hybrid training</p><h1>Welcome to openHybrid</h1><p>Strength and endurance training in one calm place. No account, no ads, no cloud sync — your training and health data stay on this device unless you choose to export or back it up.</p></div>' +
        '<div class="pf-ob-cards"><section class="pf-card pf-ob-card"><span class="pf-ob-card__icon">' + icon('user') + '</span><h2>New here?</h2><p>Set up your athlete profile, units and training goal. It takes about a minute and you can change everything later.</p><button type="button" class="pf-btn pf-btn--primary" data-pf-action="ob-start-new">' + icon('arrowRight') + 'Set up a new profile</button></section><section class="pf-card pf-ob-card"><span class="pf-ob-card__icon">' + icon('download') + '</span><h2>Already have a backup?</h2><p>Restore from an encrypted openHybrid backup or import a JSON export from another device.</p><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="ob-restore">' + icon('download') + 'Restore from backup</button><p class="pf-footnote">You will preview what is inside before anything is replaced.</p></section></div>' +
        '<div class="pf-ob-demo"><button type="button" class="pf-textbtn" data-pf-action="ob-demo">' + icon('playCircle') + 'Explore with synthetic demo data</button></div>';
    } else if (step === 2) {
      body = '<div class="pf-ob-form-wrap"><div class="pf-ob-hero"><p class="pf-eyebrow">Step 2 of 3</p><h1>Tell us about you</h1><p>These details keep training calculations and units accurate. Sex is required and stored canonically as male or female; choose it explicitly.</p></div>' +
        '<form class="pf-card pf-ob-form" id="pf-ob-form" data-pf-submit="ob-step2-next" novalidate>' +
          '<label class="pf-field"><span>Name</span><input type="text" data-pf-input="ob-field" data-field="name" value="' + esc(f.name || '') + '" autocomplete="given-name" placeholder="First name"></label>' +
          '<fieldset class="pf-requiredfield"><legend>Sex <em>Required</em></legend><div class="pf-seg pf-seg--wide" role="group" aria-label="Sex">' + [['male', 'Male'], ['female', 'Female']].map(([v, label]) => '<button type="button" data-pf-action="ob-sex" data-value="' + v + '" aria-pressed="' + (f.sex === v) + '">' + label + '</button>').join('') + '</div><p class="pf-field-hint">Required for training calculations. No default is assumed.</p></fieldset>' +
          '<fieldset class="pf-requiredfield"><legend>Preferred units</legend><div class="pf-seg pf-seg--wide" role="group" aria-label="Preferred units">' + [['kg', 'Kilograms · km'], ['lbs', 'Pounds · miles']].map(([v, label]) => '<button type="button" data-pf-action="ob-units" data-value="' + v + '" aria-pressed="' + (f.units === v) + '">' + label + '</button>').join('') + '</div></fieldset>' +
          '<fieldset class="pf-goalfield"><legend>Primary goal</legend><div class="pf-toggle-group">' + ['Hybrid strength & running', 'Strength', 'Running', 'General fitness'].map((g) => '<button type="button" class="pf-togglebtn" data-pf-action="ob-goal" data-goal="' + esc(g) + '" aria-pressed="' + (f.goal === g) + '">' + esc(g) + '</button>').join('') + '</div></fieldset>' +
          '<p class="pf-form-error" id="pf-ob-error" role="alert" hidden></p>' +
          '<div class="pf-form-actions"><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="ob-back">' + icon('chevronLeft') + 'Back</button><button type="submit" class="pf-btn pf-btn--primary">' + icon('arrowRight') + 'Continue</button></div>' +
        '</form></div>';
    } else {
      body = '<div class="pf-ob-hero"><p class="pf-eyebrow">Step 3 of 3</p><h1>You’re ready, ' + esc(f.name || 'athlete') + '.</h1><p>Your profile is set up locally. You can connect health data, restore a backup or change preferences at any time in Settings.</p></div>' +
        '<div class="pf-ob-cards"><section class="pf-card pf-ob-card"><h2>Profile summary</h2><dl class="pf-info-grid"><div><span>Name</span><strong>' + esc(f.name || '—') + '</strong></div><div><span>Sex</span><strong>' + (f.sex === 'female' ? 'Female' : 'Male') + '</strong></div><div><span>Units</span><strong>' + (f.units === 'lbs' ? 'Pounds · miles' : 'Kilograms · km') + '</strong></div><div><span>Primary goal</span><strong>' + esc(f.goal || 'Hybrid strength & running') + '</strong></div></dl></section><section class="pf-card pf-ob-card"><h2>What happens now?</h2><ul class="pf-check-list"><li>' + icon('check') + 'Choose a program or start with one exercise</li><li>' + icon('check') + 'Connect Health Connect if you want recovery context</li><li>' + icon('check') + 'Your data stays on this device unless you export it</li></ul></section></div>' +
        '<div class="pf-form-actions pf-form-actions--center"><button type="button" class="pf-btn pf-btn--ghost" data-pf-action="ob-back">' + icon('chevronLeft') + 'Back</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="ob-finish">' + icon('check') + 'Enter OpenHybrid</button></div>';
    }
    const content = '<div class="pf-onboarding-page"><header class="pf-ob-top">' + PF.brand() + '<button type="button" class="pf-textbtn" data-pf-nav="home">Skip to app</button></header><main class="pf-ob-main">' + steps + body + '</main><footer class="pf-ob-foot">' + icon('lock') + 'Local-first · no account · AGPL-3.0-only · data stays on this device</footer></div>';
    return { content, shell: { rail: false, topbar: false, dock: false } };
  };
  PF.ACTIONS['ob-start-new'] = function (ui) { ui.mem.onboardingStep = 2; ui.draw('[data-pf-action="ob-start-new"]'); };
  PF.ACTIONS['ob-restore'] = function (ui) { ui.navigate('backup'); };
  PF.ACTIONS['ob-demo'] = function (ui) { ui.navigate('home'); PF.toast(ui, 'Exploring with synthetic demo data'); };
  PF.ACTIONS['ob-field'] = function (ui, el) { ui.mem.onboardingForm[el.dataset.field] = el.value; };
  PF.ACTIONS['ob-sex'] = function (ui, el) { ui.mem.onboardingForm.sex = el.dataset.value; ui.draw('[data-pf-action="ob-sex"][data-value="' + el.dataset.value + '"]'); };
  PF.ACTIONS['ob-units'] = function (ui, el) { ui.mem.onboardingForm.units = el.dataset.value; ui.draw('[data-pf-action="ob-units"][data-value="' + el.dataset.value + '"]'); };
  PF.ACTIONS['ob-goal'] = function (ui, el) { ui.mem.onboardingForm.goal = el.dataset.goal; ui.draw('[data-pf-action="ob-goal"][data-goal="' + CSS.escape(el.dataset.goal) + '"]'); };
  PF.ACTIONS['ob-back'] = function (ui) { ui.mem.onboardingStep = Math.max(1, (ui.mem.onboardingStep || 1) - 1); ui.draw('[data-pf-action="ob-back"]'); };
  PF.ACTIONS['ob-step2-next'] = function (ui) {
    const f = ui.mem.onboardingForm;
    if (!String(f.name || '').trim() || !f.sex) {
      const err = ui.app.querySelector('#pf-ob-error');
      if (err) { err.hidden = false; err.textContent = !String(f.name || '').trim() ? 'Enter your name to continue.' : 'Choose male or female — this field is required and has no default.'; }
      PF.toast(ui, 'Complete the required fields to continue', 'error');
      return;
    }
    ui.mem.onboardingStep = 3; ui.draw('#pf-ob-form');
  };
  PF.ACTIONS['ob-finish'] = function (ui) {
    const f = ui.mem.onboardingForm;
    if (f.name) { ui.mem.profile.name = f.name.trim(); ui.mem.profile.firstName = f.name.trim().split(/\s+/)[0]; ui.mem.profile.initials = f.name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase(); }
    if (f.sex) ui.mem.profile.sex = f.sex;
    if (f.units) { ui.mem.profile.units = f.units; ui.mem.settings.units = f.units; }
    if (f.goal) ui.mem.profile.primaryGoal = f.goal;
    ui.mem.onboardingStep = 1;
    ui.navigate('home');
    PF.toast(ui, 'Profile saved locally');
  };

  // ═════════════════════════════════════════════════════════════════════════
  // COMPONENT KIT
  // ═════════════════════════════════════════════════════════════════════════
  PF.SCREENS.components = function components(ui) {
    const m = ui.mem.components || (ui.mem.components = { step: 2, toggle: true, select: 'kg', date: '2026-11-30', search: '' });
    return '<div class="pf-page pf-components">' +
      PF.pageHead(ui, { title: 'Component kit', sub: 'Shared OpenHybrid Performance controls, states and overlays.' }) +
      '<div class="pf-kit-grid">' +
        '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Buttons & actions</p></div><div class="pf-kit-row"><button type="button" class="pf-btn pf-btn--primary" data-pf-action="kit-toast">' + icon('check') + 'Primary</button><button type="button" class="pf-btn pf-btn--tonal">Secondary</button><button type="button" class="pf-btn pf-btn--ghost">Ghost</button><button type="button" class="pf-btn pf-btn--ghost" disabled>Disabled</button><button type="button" class="pf-btn pf-btn--danger-ghost">' + icon('trash') + 'Destructive</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="kit-loading">' + icon('play') + 'Simulate loading</button></div><div class="pf-kit-row"><button type="button" class="pf-iconbtn pf-iconbtn--border" aria-label="Icon button example">' + icon('settings') + '</button><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="kit-sheet">' + icon('layers') + 'Open bottom sheet</button><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="kit-dialog">' + icon('alert') + 'Open dialog</button><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="kit-menu">' + icon('more') + 'Open menu</button></div></section>' +
        '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Inputs & selection</p></div><div class="pf-form-grid pf-form-grid--two"><label class="pf-field"><span>Text input</span><input type="text" placeholder="Placeholder"></label><label class="pf-field"><span>Search</span><span class="pf-search pf-search--field">' + icon('search') + '<input type="search" placeholder="Search" value="' + esc(m.search) + '" data-pf-input="kit-search" aria-label="Search example"></span></label><label class="pf-field"><span>Dropdown</span><label class="pf-inline-select pf-inline-select--field"><select data-pf-change="kit-select" aria-label="Unit example"><option value="kg"' + (m.select === 'kg' ? ' selected' : '') + '>Kilograms</option><option value="lbs"' + (m.select === 'lbs' ? ' selected' : '') + '>Pounds</option></select>' + icon('chevronDown') + '</label></label><label class="pf-field"><span>Date picker</span><input type="date" value="' + esc(m.date) + '" data-pf-change="kit-date" aria-label="Date example"></label></div><div class="pf-kit-row"><div class="pf-stepper"><button type="button" data-pf-action="kit-step-dec" aria-label="Decrease value">' + icon('minus') + '</button><span>' + m.step + '</span><button type="button" data-pf-action="kit-step-inc" aria-label="Increase value">' + icon('plus') + '</button></div><div class="pf-seg" role="group" aria-label="Tabs example">' + ['Overview', 'History', 'Technique'].map((t, i) => '<button type="button" data-pf-action="kit-tab" data-tab="' + t + '" aria-pressed="' + ((m.tab || 'Overview') === t) + '">' + t + '</button>').join('') + '</div></div><div class="pf-kit-row">' + PF.switch('Toggle control', m.toggle, ' data-pf-change="kit-toggle"') + '<div class="pf-toggle-group"><button type="button" class="pf-togglebtn" data-pf-action="kit-chip" aria-pressed="' + (m.chip || false) + '">Filter chip</button></div></div></section>' +
        '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Feedback & states</p></div><div class="pf-kit-feedback"><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="kit-toast">' + icon('spark') + 'Show toast</button><button type="button" class="pf-btn pf-btn--tonal" data-pf-action="kit-loading-state">' + icon('spinner') + 'Show loading state</button></div><div class="pf-banner pf-banner--error" role="alert">' + icon('alert') + '<div><strong>Something went wrong</strong><span>We could not complete that action. Your data was not changed. Try again.</span></div><button type="button" class="pf-textbtn" data-pf-action="kit-retry">Retry</button></div><div class="pf-kit-skeleton"><p class="pf-eyebrow">Loading placeholder</p>' + PF.skeleton(3) + '</div><div class="pf-kit-empty">' + PF.emptyState({ icon: 'chart', title: 'Empty state example', body: 'Missing data is shown as no data — never as zero performance.', action: '<button type="button" class="pf-btn pf-btn--tonal pf-btn--sm">Optional action</button>' }) + '</div></section>' +
        '<section class="pf-card"><div class="pf-card__head"><p class="pf-eyebrow">Semantic states</p></div><div class="pf-kit-tags">' + ['Strength', 'Running', 'Conditioning', 'Recovery', 'Mobility'].map((t) => '<span class="pf-disc-tag ' + PF.disc(t.toLowerCase()).cls + '">' + icon(PF.disc(t.toLowerCase()).icon) + t + '</span>').join('') + '<span class="pf-chip pf-chip--good">' + icon('checkCircle') + 'Completed</span><span class="pf-chip pf-chip--muted">' + icon('clock') + 'Upcoming</span><span class="pf-chip pf-chip--warning">' + icon('alert') + 'Warning</span><span class="pf-chip pf-chip--record">' + icon('award') + 'Record</span><span class="pf-chip pf-chip--danger">' + icon('trash') + 'Destructive</span></div><p class="pf-card__note">Colour is never the only carrier: every state includes an icon and text label, and buttons use explicit verbs.</p><div class="pf-inline-actions"><button type="button" class="pf-btn pf-btn--ghost pf-btn--danger-ghost" data-pf-action="kit-destructive">' + icon('trash') + 'Destructive confirmation…</button></div></section>' +
      '</div>' +
    '</div>';
  };
  PF.ACTIONS['kit-toast'] = function (ui) { PF.toast(ui, 'Feedback toast — changes saved', 'success'); };
  PF.ACTIONS['kit-loading'] = function (ui, el) { el.disabled = true; const old = el.innerHTML; el.innerHTML = '<span class="pf-spinner" aria-hidden="true"></span>Loading…'; setTimeout(() => { el.disabled = false; el.innerHTML = old; PF.toast(ui, 'Action completed'); }, 900); };
  PF.ACTIONS['kit-sheet'] = function (ui) { PF.openSheet(ui, { eyebrow: 'Bottom sheet', title: 'Choose an option', body: '<p>Sheets are used for focused creation, selection and editing. Escape, backdrop click and Close dismiss without saving.</p><div class="pf-option-list"><button type="button" class="pf-option" data-pf-action="kit-sheet-pick" data-value="A"><span class="pf-option__indicator"></span><div><strong>Option A</strong><span>Keeps your existing value</span></div></button><button type="button" class="pf-option" data-pf-action="kit-sheet-pick" data-value="B"><span class="pf-option__indicator"></span><div><strong>Option B</strong><span>Demonstrates selection state</span></div></button></div>', footer: '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>Cancel</button><button type="button" class="pf-btn pf-btn--primary" data-pf-action="kit-sheet-save">Save selection</button>' }); };
  PF.ACTIONS['kit-sheet-pick'] = function (ui, el) { el.parentElement.querySelectorAll('.pf-option').forEach((b) => { b.classList.remove('is-selected'); b.setAttribute('aria-pressed', 'false'); b.querySelector('.pf-option__indicator').innerHTML = ''; }); el.classList.add('is-selected'); el.setAttribute('aria-pressed', 'true'); el.querySelector('.pf-option__indicator').innerHTML = icon('checkCircle'); };
  PF.ACTIONS['kit-sheet-save'] = function (ui) { PF.closeOverlays(ui); PF.toast(ui, 'Selection saved'); };
  PF.ACTIONS['kit-dialog'] = function (ui) { PF.openDialog(ui, { title: 'Confirmation dialog', message: 'Dialogs ask for an explicit decision before a meaningful action. Cancel is always available and focus returns to the trigger.', confirmLabel: 'Confirm action', cancelLabel: 'Cancel', onConfirm: () => PF.toast(ui, 'Confirmed') }); };
  PF.ACTIONS['kit-menu'] = function (ui) { PF.openMenu(ui, { title: 'Contextual menu', items: [{ label: 'First action', desc: 'Primary item', icon: 'check', onSelect: () => PF.toast(ui, 'First action chosen') }, { label: 'Second action', desc: 'Secondary item', icon: 'edit', onSelect: () => PF.toast(ui, 'Second action chosen') }, { label: 'Destructive action', desc: 'Requires confirmation', icon: 'trash', danger: true, onSelect: () => PF.openDialog(ui, { title: 'Delete item?', message: 'This cannot be undone.', confirmLabel: 'Delete', tone: 'danger', onConfirm: () => PF.toast(ui, 'Deleted (prototype)', 'danger') }) }] }); };
  PF.ACTIONS['kit-select'] = function (ui, el) { ui.mem.components.select = el.value; PF.toast(ui, 'Dropdown changed to ' + el.value); };
  PF.ACTIONS['kit-date'] = function (ui, el) { ui.mem.components.date = el.value; PF.toast(ui, 'Date selected: ' + el.value); };
  PF.ACTIONS['kit-step-dec'] = function (ui) { ui.mem.components.step = Math.max(0, ui.mem.components.step - 1); ui.draw('[data-pf-action="kit-step-dec"]'); };
  PF.ACTIONS['kit-step-inc'] = function (ui) { ui.mem.components.step += 1; ui.draw('[data-pf-action="kit-step-inc"]'); };
  PF.ACTIONS['kit-tab'] = function (ui, el) { ui.mem.components.tab = el.dataset.tab; ui.draw('[data-pf-action="kit-tab"][data-tab="' + el.dataset.tab + '"]'); };
  PF.ACTIONS['kit-toggle'] = function (ui, el) { ui.mem.components.toggle = el.checked; PF.toast(ui, 'Toggle ' + (el.checked ? 'on' : 'off')); };
  PF.ACTIONS['kit-chip'] = function (ui, el) { ui.mem.components.chip = !ui.mem.components.chip; el.setAttribute('aria-pressed', String(ui.mem.components.chip)); };
  PF.ACTIONS['kit-loading-state'] = function (ui, el) { const old = el.innerHTML; el.disabled = true; el.innerHTML = '<span class="pf-spinner" aria-hidden="true"></span>Loading…'; setTimeout(() => { el.disabled = false; el.innerHTML = old; PF.toast(ui, 'Loaded'); }, 1200); };
  PF.ACTIONS['kit-retry'] = function (ui) { PF.toast(ui, 'Retrying action (prototype)'); };
  PF.ACTIONS['kit-destructive'] = function (ui) { PF.openDialog(ui, { title: 'Destructive confirmation', message: 'This demonstrates a destructive action that requires explicit confirmation. Cancel keeps everything unchanged.', confirmLabel: 'Delete permanently', cancelLabel: 'Cancel', tone: 'danger', onConfirm: () => PF.toast(ui, 'Destructive action confirmed (prototype)', 'danger') }); };
  PF.ACTIONS['kit-search'] = function (ui, el) { ui.mem.components.search = el.value; };
})();
