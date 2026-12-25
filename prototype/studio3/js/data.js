/*
 * Studio 3.0 — shared synthetic dataset for the three visual concepts.
 * Entirely fictional. No real athlete, health or training data.
 * Same values are consumed by Concepts A, B and C.
 */
(function () {
  'use strict';

  const TODAY = '2026-11-30';
  const DATE_LABEL = 'Monday, 30 November';
  const SHORT_DATE = 'Mon 30 Nov';

  function isoAdd(iso, days) {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }
  function shortDate(iso) {
    const d = new Date(iso + 'T12:00:00Z');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return d.getUTCDate() + ' ' + months[d.getUTCMonth()];
  }
  function weekdayShort(iso) {
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(iso + 'T12:00:00Z').getUTCDay()];
  }

  // 52 weekly dates ending Monday 23 November 2026 (last completed training week).
  const END = '2026-11-23';
  const WEEKS = Array.from({ length: 52 }, (_, i) => isoAdd(END, -(51 - i) * 7));
  const LABELS = WEEKS.map((iso) => shortDate(iso));

  const tail = {
    strength: [85.0, 85.6, 86.1, 86.8, 87.2, 87.9, 88.4, 89.6, 90.3, 90.9, 92.1, 93.3],
    volume: [13.8, 14.1, 14.6, 15.0, 15.3, 15.5, 15.8, 16.0, 16.4, 16.9, 17.2, 18.6],
    running: [11.2, 12.5, 13.8, 14.0, 15.2, 15.8, 16.2, 16.8, 17.2, 18.0, 17.6, 18.4],
    bodyweight: [81.4, 81.5, 81.3, 81.2, 81.1, 81.0, 80.9, 80.8, 80.8, 80.7, 80.7, 80.6],
  };

  function buildMetric(name) {
    const last12 = tail[name];
    const values = [];
    for (let i = 0; i < 40; i += 1) {
      const t = i / 39;
      if (name === 'strength') {
        values.push(Number((70.0 + 14.2 * Math.pow(t, 0.7) + Math.sin(i * 0.55) * 0.55).toFixed(1)));
      } else if (name === 'volume') {
        values.push(Number((10.2 + 3.2 * Math.pow(t, 0.8) + Math.sin(i * 0.62) * 0.35).toFixed(1)));
      } else if (name === 'running') {
        values.push(Number((8.8 + 2.2 * Math.pow(t, 0.7) + Math.sin(i * 0.5) * 1.1).toFixed(1)));
      } else {
        values.push(Number((82.1 - 0.7 * t + Math.sin(i * 0.42) * 0.16).toFixed(1)));
      }
    }
    values.push(...last12);
    // Stabilise junction between synthetic long history and the audited last 12 weeks.
    values[39] = name === 'strength' ? 84.5 : name === 'volume' ? 13.5 : name === 'running' ? 10.9 : 81.4;
    return values;
  }

  const SERIES = {
    strength: buildMetric('strength'),
    volume: buildMetric('volume'),
    running: buildMetric('running'),
    bodyweight: buildMetric('bodyweight'),
  };

  const PERIODS = {
    '4W': { count: 4, label: '4 weeks' },
    '12W': { count: 12, label: '12 weeks' },
    '6M': { count: 26, label: '6 months' },
    '1Y': { count: 52, label: '1 year' },
  };

  const METRICS = {
    strength: {
      id: 'strength', label: 'Strength', title: 'Bench Press · estimated 1RM', unit: 'kg',
      format: (v) => v.toFixed(1) + ' kg', deltaMode: 'abs',
      note: 'Estimated from top working sets with the Epley formula. An estimate, not a tested max.',
    },
    volume: {
      id: 'volume', label: 'Volume', title: 'Weekly strength volume', unit: 't',
      format: (v) => v.toFixed(1) + ' t', deltaMode: 'pct',
      note: 'Total load × reps across completed working sets, in tonnes.',
    },
    running: {
      id: 'running', label: 'Running', title: 'Weekly running distance', unit: 'km',
      format: (v) => v.toFixed(1) + ' km', deltaMode: 'pct',
      note: 'Completed outdoor and treadmill runs only; planned sessions are excluded.',
    },
    bodyweight: {
      id: 'bodyweight', label: 'Bodyweight', title: 'Bodyweight trend', unit: 'kg',
      format: (v) => v.toFixed(1) + ' kg', deltaMode: 'abs',
      note: 'Logged morning readings. A single measurement is a data point, not a trend.',
    },
  };

  function points(metric, period) {
    const count = PERIODS[period].count;
    const values = SERIES[metric].slice(-count);
    const labels = LABELS.slice(-count);
    return values.map((value, index) => ({ label: labels[index], iso: WEEKS[WEEKS.length - count + index], value }));
  }

  const weekDays = [
    { iso: '2026-11-30', dow: 'Mon', num: '30', type: 'strength', title: 'Upper Strength', short: 'Upper', meta: '10 sets · 55 min', status: 'today' },
    { iso: '2026-12-01', dow: 'Tue', num: '1', type: 'strength', title: 'Lower Strength', short: 'Lower', meta: '10 sets · 60 min', status: 'planned' },
    { iso: '2026-12-02', dow: 'Wed', num: '2', type: 'recovery', title: 'Recovery', short: 'Recovery', meta: 'Walk · mobility', status: 'planned' },
    { iso: '2026-12-03', dow: 'Thu', num: '3', type: 'hybrid', title: 'Push + Easy Run', short: 'Push + run', meta: '9 sets · 6 km easy', status: 'planned' },
    { iso: '2026-12-04', dow: 'Fri', num: '4', type: 'recovery', title: 'Recovery', short: 'Recovery', meta: 'Mobility', status: 'planned' },
    { iso: '2026-12-05', dow: 'Sat', num: '5', type: 'run', title: 'Long Run', short: 'Long run', meta: '12 km · conversational', status: 'planned' },
    { iso: '2026-12-06', dow: 'Sun', num: '6', type: 'rest', title: 'Rest', short: 'Rest', meta: 'Full rest', status: 'planned' },
  ];

  function sessionForDate(iso) {
    const dow = new Date(iso + 'T12:00:00Z').getUTCDay();
    const map = {
      1: { type: 'strength', title: 'Upper Strength', short: 'Upper', meta: '55 min · 10 sets' },
      2: { type: 'strength', title: 'Lower Strength', short: 'Lower', meta: '60 min · 10 sets' },
      3: { type: 'recovery', title: 'Recovery', short: 'Recovery', meta: 'Walk · mobility' },
      4: { type: 'hybrid', title: 'Push + Easy Run', short: 'Push + run', meta: '9 sets · 6 km easy' },
      5: { type: 'recovery', title: 'Recovery', short: 'Recovery', meta: 'Mobility' },
      6: { type: 'run', title: 'Long Run', short: 'Long run', meta: '12 km · conversational' },
      0: { type: 'rest', title: 'Rest', short: 'Rest', meta: 'Full rest' },
    };
    return Object.assign({ iso, dow: weekdayShort(iso), num: String(Number(iso.slice(8, 10))) }, map[dow]);
  }

  // Monday-first December 2026 grid, including 30 Nov and 1–3 Jan.
  const calendarCells = [];
  const gridStart = '2026-11-30';
  for (let i = 0; i < 35; i += 1) {
    const iso = isoAdd(gridStart, i);
    const inMonth = iso.startsWith('2026-12');
    const cell = sessionForDate(iso);
    cell.inMonth = inMonth;
    cell.isToday = iso === TODAY;
    cell.isPast = iso < TODAY;
    calendarCells.push(cell);
  }

  const exercises = [
    {
      id: 'bench', index: '01', name: 'Barbell Bench Press', short: 'Bench Press', muscle: 'Chest · Triceps',
      setsTarget: 4, repsTarget: 5, rir: 2, restSeconds: 180,
      suggested: 82.5, previous: 80, previousLabel: '80 kg × 5 × 4',
      previousSets: [{ w: 80, r: 5, rir: 2 }, { w: 80, r: 5, rir: 2 }, { w: 80, r: 5, rir: 2 }, { w: 80, r: 5, rir: 1 }],
      setup: 'Feet planted, shoulder blades set, bar over mid-chest.',
      cues: ['Lower to the lower chest with control.', 'Drive the bar up and slightly back over the shoulder.'],
      safety: 'Use a spotter or safeties for heavy working sets.',
      coach: 'All four sets hit 5 reps at 80 kg last week. Add 2.5 kg and keep RIR 2 — crisp reps, no grinders.',
      loadIncrement: 2.5,
    },
    {
      id: 'row', index: '02', name: 'Barbell Row', short: 'Barbell Row', muscle: 'Back · Biceps',
      setsTarget: 3, repsTarget: 8, rir: 2, restSeconds: 120,
      suggested: 72.5, previous: 70, previousLabel: '70 kg × 8 × 3',
      previousSets: [{ w: 70, r: 8, rir: 2 }, { w: 70, r: 8, rir: 2 }, { w: 70, r: 7, rir: 1 }],
      setup: 'Hips back, neutral spine, bar over mid-foot.',
      cues: ['Brace the trunk before each pull.', 'Pull to the lower ribs and lower under control.'],
      safety: 'Stop the set if the torso starts to heave.',
      coach: 'Last week reached 8, 8, 7 at RIR 2. Take 72.5 kg and keep the final rep clean rather than chasing a grinder.',
      loadIncrement: 2.5,
    },
    {
      id: 'ohp', index: '03', name: 'Overhead Press', short: 'Overhead Press', muscle: 'Shoulders · Triceps',
      setsTarget: 3, repsTarget: 5, rir: 2, restSeconds: 120,
      suggested: 47.5, previous: 45, previousLabel: '45 kg × 5 × 3',
      previousSets: [{ w: 45, r: 5, rir: 2 }, { w: 45, r: 5, rir: 2 }, { w: 45, r: 5, rir: 2 }],
      setup: 'Glutes squeezed, ribs down, bar at upper chest.',
      cues: ['Press the bar over the mid-foot.', 'Finish with the biceps beside the ears.'],
      safety: 'Lower to the shoulders under control; do not bounce.',
      coach: 'Three clean sets of 5 at 45 kg. Move to 47.5 kg and hold the same rep target.',
      loadIncrement: 2.5,
    },
  ];

  const DATA = {
    today: TODAY,
    dateLabel: DATE_LABEL,
    shortDate: SHORT_DATE,
    athlete: {
      firstName: 'Alex',
      name: 'Alex Morgan',
      initials: 'AM',
      plan: 'Synthetic Hybrid Build',
      block: 'Build',
      week: 5,
      totalWeeks: 8,
    },
    readiness: {
      score: 82,
      label: 'Primed',
      summary: 'Green light for the planned session.',
      hrv: 64, hrvBaseline: 61, hrvDelta: '+5%',
      rhr: 52, rhrDelta: 'steady',
      sleep: '7h 48m', sleepDelta: '+24m',
      load: 68,
      loadLabel: 'Moderate',
      loadRange: [60, 75],
      trend: [
        { day: 'Tue', value: 76 }, { day: 'Wed', value: 79 }, { day: 'Thu', value: 81 },
        { day: 'Fri', value: 78 }, { day: 'Sat', value: 84 }, { day: 'Sun', value: 86 }, { day: 'Mon', value: 82 },
      ],
      note: 'Synthetic readiness estimate — not a medical measurement.',
    },
    todaySession: {
      title: 'Upper Strength',
      kicker: 'Week 5 · Build',
      focus: 'Bench Press · Barbell Row · Overhead Press',
      duration: '55 min',
      sets: 10,
      volumeTarget: '4.1 t',
      plannedTime: '17:30',
      type: 'strength',
      exercises,
    },
    exercises,
    weekDays,
    weekSummary: { done: 0, total: 4, label: '0 of 4 key sessions completed this week' },
    coach: [
      {
        id: 'load', tag: 'Load', title: 'Add 2.5 kg to Bench Press',
        body: 'Four sets of 5 at 80 kg at RIR 2 earns the increase. Keep RIR 2 and stop the set if bar speed drops.',
        surface: 'Upper Strength',
      },
      {
        id: 'recovery', tag: 'Recovery', title: 'You are green for today',
        body: 'HRV is 5% above your baseline and resting heart rate is steady. Run the planned session as written.',
        surface: 'Readiness',
      },
      {
        id: 'week', tag: 'Week', title: 'Keep Thursday easy',
        body: 'Saturday’s 12 km long run is the key endurance session. Thursday’s 6 km stays conversational.',
        surface: 'Week 5',
      },
    ],
    recent: [
      { date: 'Sat 28 Nov', type: 'run', title: 'Long Run', stat: '12.4 km', meta: '1:04:18 · 5:11 /km' },
      { date: 'Thu 26 Nov', type: 'hybrid', title: 'Push + Easy Run', stat: '9 sets + 6.0 km', meta: '33:12 easy · 5:32 /km' },
      { date: 'Tue 24 Nov', type: 'strength', title: 'Lower Strength', stat: '6,910 kg', meta: '10 sets · Back Squat 102.5 × 5' },
    ],
    achievements: [
      { label: 'New bench best', value: '80 kg × 5', meta: '23 Nov · est. 1RM 93.3 kg' },
      { label: 'Longest run', value: '12.4 km', meta: '28 Nov · 5:11 /km' },
      { label: 'Consistency', value: '4-week streak', meta: '16 of 16 key sessions' },
    ],
    session: {
      planName: 'Synthetic Hybrid Build',
      name: 'Upper Strength',
      weekLabel: 'Week 5 · Build',
      elapsedDefault: 768, // 12:48
      initialCompleted: { bench: 1, row: 0, ohp: 0 },
      restDefault: 102, // seconds remaining on the default rest timer
      totalSets: 10,
      volumeInitial: 412.5,
      exercises,
      finishLabel: 'Finish workout',
    },
    progress: {
      periods: PERIODS,
      periodOrder: ['4W', '12W', '6M', '1Y'],
      metrics: METRICS,
      metricOrder: ['strength', 'volume', 'running', 'bodyweight'],
      points,
      kpis: [
        { id: 'volume', label: 'Weekly volume', value: '18.6 t', delta: '+8%', direction: 'up', note: 'vs prior 4 weeks' },
        { id: 'sessions', label: 'Sessions', value: '4 / 4', delta: '100%', direction: 'flat', note: 'last week adherence' },
        { id: 'running', label: 'Running', value: '18.4 km', delta: '+0.8 km', direction: 'up', note: 'vs prior 4 weeks' },
        { id: 'readiness', label: 'Avg readiness', value: '81', delta: '+3', direction: 'up', note: '7-day average' },
        { id: 'bodyweight', label: 'Bodyweight', value: '80.6 kg', delta: '−0.3 kg', direction: 'down', note: '4-week change' },
        { id: 'strength', label: 'Bench e1RM', value: '93.3 kg', delta: '+3.0 kg', direction: 'up', note: '4-week change' },
      ],
      prs: [
        { exercise: 'Barbell Bench Press', best: '80 kg × 5', est: '93.3 kg', date: '23 Nov 2026', group: 'strength' },
        { exercise: 'Back Squat', best: '102.5 kg × 5', est: '119.6 kg', date: '24 Nov 2026', group: 'strength' },
        { exercise: 'Romanian Deadlift', best: '82.5 kg × 8', est: '104.5 kg', date: '24 Nov 2026', group: 'strength' },
        { exercise: 'Overhead Press', best: '47.5 kg × 5', est: '55.4 kg', date: '26 Nov 2026', group: 'strength' },
        { exercise: '5K run', best: '22:48', est: '4:34 /km', date: '18 Nov 2026', group: 'running' },
        { exercise: '10K run', best: '47:36', est: '4:46 /km', date: '11 Nov 2026', group: 'running' },
      ],
      muscle: [
        { group: 'Chest', sets: 14, pct: 22 },
        { group: 'Back', sets: 13, pct: 20 },
        { group: 'Quadriceps', sets: 12, pct: 19 },
        { group: 'Shoulders', sets: 9, pct: 14 },
        { group: 'Hamstrings', sets: 7, pct: 11 },
        { group: 'Triceps', sets: 5, pct: 8 },
        { group: 'Glutes', sets: 4, pct: 6 },
      ],
      muscleSummary: { sets: 64, note: 'Working sets over the last 4 weeks. Balance is a guide, not a prescription.' },
      endurance: {
        distance: '18.4 km', runs: 2, avgPace: '5:18 /km',
        best5k: '22:48', best10k: '47:36', longest: '12.4 km',
        weekly: [11.2, 12.5, 13.8, 14.0, 15.2, 15.8, 16.2, 16.8, 17.2, 18.0, 17.6, 18.4],
        note: 'Easy pace held under 5:35 /km for both runs.',
      },
      conditioning: {
        sessions: 0,
        note: 'No conditioning sessions logged in this period. Nothing is estimated or filled in.',
      },
    },
    plans: {
      name: 'Synthetic Hybrid Build',
      goal: 'Hybrid strength and running',
      weeks: 8,
      currentWeek: 5,
      blocks: [
        { name: 'Foundation', weeks: '1–2', range: [1, 2], state: 'done', detail: 'Movement quality and baseline volume.' },
        { name: 'Build', weeks: '3–5', range: [3, 5], state: 'current', detail: 'Volume climbs 8–10% per week.' },
        { name: 'Peak', weeks: '6–7', range: [6, 7], state: 'upcoming', detail: 'Heaviest strength exposures with running maintained.' },
        { name: 'Taper', weeks: '8', range: [8, 8], state: 'upcoming', detail: 'Reduce volume, keep intensity crisp.' },
      ],
      adhesions: {
        adherencePct: 94,
        completed: 16, total: 17,
        weekDone: 0, weekTotal: 4,
        streakWeeks: 4,
        note: 'One key session missed in Week 2; every other planned session completed.',
      },
      calendarCells,
      weekDays,
      upcoming: [
        { iso: '2026-11-30', when: 'Today · 17:30', title: 'Upper Strength', detail: '55 min · 10 sets · 4.1 t planned', type: 'strength', status: 'today' },
        { iso: '2026-12-01', when: 'Tue 1 Dec', title: 'Lower Strength', detail: '60 min · 10 sets', type: 'strength', status: 'planned' },
        { iso: '2026-12-03', when: 'Thu 3 Dec', title: 'Push + Easy Run', detail: '9 sets + 6 km easy', type: 'hybrid', status: 'planned' },
        { iso: '2026-12-05', when: 'Sat 5 Dec', title: 'Long Run', detail: '12 km · 75 min · conversational', type: 'run', status: 'planned' },
      ],
      schedulingOptions: [
        { id: 'keep', label: 'Keep Saturday 5 Dec', detail: '12 km long run · 75 min' },
        { id: 'friday', label: 'Move to Friday 4 Dec', detail: 'Recovery becomes a 20 min shakeout' },
        { id: 'sunday', label: 'Move to Sunday 6 Dec', detail: 'Rest day becomes an easy walk' },
      ],
      editable: [
        { id: 'duration', label: 'Session time cap', value: '55 min', options: ['45 min', '55 min', '70 min'] },
        { id: 'progression', label: 'Auto-progression', value: 'On · add 2.5 kg when reps are met', options: ['On · add 2.5 kg when reps are met', 'Ask me each session', 'Off'] },
        { id: 'deload', label: 'Week 8 deload', value: 'On · 2 sets fewer, same reps', options: ['On · 2 sets fewer, same reps', 'On · 40% lighter', 'Off'] },
      ],
    },
    train: {
      quickStart: [
        { id: 'strength', title: 'Empty strength', detail: 'Start adding sets', type: 'strength', icon: 'dumbbell' },
        { id: 'run', title: 'Outdoor run', detail: 'GPS · distance or open', type: 'run', icon: 'run' },
        { id: 'conditioning', title: 'Conditioning', detail: 'Intervals or timer', type: 'conditioning', icon: 'timer' },
      ],
      routines: [
        { id: 'upper', title: 'Upper Strength', badge: 'Today', type: 'strength', meta: '55 min · 10 sets · Bench, Row, Press', last: 'Last: 23 Nov · 5,880 kg', exercises: ['Barbell Bench Press', 'Barbell Row', 'Overhead Press'] },
        { id: 'lower', title: 'Lower Strength', badge: 'Tue', type: 'strength', meta: '60 min · 10 sets · Squat, RDL, Lunge', last: 'Last: 24 Nov · 6,910 kg', exercises: ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'] },
        { id: 'push-run', title: 'Push + Easy Run', badge: 'Thu', type: 'hybrid', meta: '70 min · 9 sets + 6 km easy', last: 'Last: 26 Nov · 3,950 kg + 6 km', exercises: ['Incline Dumbbell Press', 'Lateral Raise', 'Cable Triceps Pushdown'] },
        { id: 'long-run', title: 'Long Run', badge: 'Sat', type: 'run', meta: '75 min · 12 km · conversational', last: 'Last: 28 Nov · 12.4 km', exercises: ['Warm-up walk', '12 km easy run', 'Easy walk home'] },
        { id: 'quick-lift', title: 'Lunch Break Express', badge: 'Custom', type: 'strength', meta: '25 min · 6 sets · Bench, Row', last: 'Last: 19 Nov · 2,980 kg', exercises: ['Barbell Bench Press', 'Barbell Row'] },
      ],
      exercisePreview: [
        { name: 'Barbell Bench Press', target: '4 × 5 @ 82.5 kg', last: '80 kg × 5', type: 'strength' },
        { name: 'Barbell Row', target: '3 × 8 @ 72.5 kg', last: '70 kg × 8', type: 'strength' },
        { name: 'Overhead Press', target: '3 × 5 @ 47.5 kg', last: '45 kg × 5', type: 'strength' },
      ],
    },
    ui: {
      nav: [
        { id: 'home', label: 'Home', icon: 'home' },
        { id: 'train', label: 'Train', icon: 'dumbbell' },
        { id: 'progress', label: 'Progress', icon: 'chart' },
        { id: 'plans', label: 'Plans', icon: 'calendar' },
      ],
    },
  };

  DATA.progress.points = points;
  DATA.progress.series = SERIES;
  window.STUDIO3_DATA = DATA;
})();
