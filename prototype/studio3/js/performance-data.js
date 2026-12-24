/* OpenHybrid Performance (B+) — extended synthetic dataset for the consolidated prototype.
 * Entirely fictional. Extends the Phase A synthetic athlete for Studio 3.0 Phase B.
 * No real athlete, health, location or personal data.
 */
(function () {
  'use strict';
  const D = window.STUDIO3_DATA;

  const programs = {
    'hybrid-8': {
      id: 'hybrid-8', name: 'Synthetic Hybrid Build', goal: 'Hybrid strength and running',
      description: 'Balanced strength and aerobic base with two quality strength days and one long run.',
      weeks: 8, currentWeek: 5, length: '8-week program',
      progression: { mode: 'double', rule: 'Add 2.5 kg when all sets reach the top of the rep range at target RIR', loadStep: 2.5, deloadEvery: 4, deloadDrop: 40 },
      schedule: { mon: 'Upper Strength', tue: 'Lower Strength', wed: 'Recovery', thu: 'Push + Easy Run', fri: 'Recovery', sat: 'Long Run', sun: 'Rest' },
      phases: [
        { name: 'Foundation', start: 1, end: 2, state: 'done', detail: 'Movement quality and baseline volume.' },
        { name: 'Build', start: 3, end: 5, state: 'current', detail: 'Volume climbs 8–10% per week.' },
        { name: 'Peak', start: 6, end: 7, state: 'upcoming', detail: 'Heaviest strength exposures with running maintained.' },
        { name: 'Taper', start: 8, end: 8, state: 'upcoming', detail: 'Reduce volume, keep intensity crisp.' },
      ],
    },
    'hybrid-16': {
      id: 'hybrid-16', name: 'Autumn Hybrid Base', goal: '16-week strength and endurance base',
      description: 'Longer endurance build with a planned deload and custom race-preparation phase.',
      weeks: 16, currentWeek: 8, length: '16-week program',
      progression: { mode: 'double', rule: 'Add load after the top set reaches target reps at RIR 2', loadStep: 2.5, deloadEvery: 4, deloadDrop: 35 },
      schedule: { mon: 'Upper Strength', tue: 'Lower Strength', wed: 'Recovery', thu: 'Push + Easy Run', fri: 'Recovery', sat: 'Long Run', sun: 'Rest' },
      phases: [
        { name: 'Foundation', start: 1, end: 4, state: 'done', detail: 'Aerobic base and movement quality.' },
        { name: 'Build', start: 5, end: 8, state: 'current', detail: 'Volume builds with two quality sessions each week.' },
        { name: 'Peak', start: 9, end: 11, state: 'upcoming', detail: 'Race-specific strength maintenance.' },
        { name: 'Deload', start: 12, end: 12, state: 'upcoming', detail: 'One lighter week to absorb the load.' },
        { name: 'Race Prep', start: 13, end: 15, state: 'upcoming', detail: 'Custom phase: sharpen pace and taper strength volume.' },
        { name: 'Taper', start: 16, end: 16, state: 'upcoming', detail: 'Short sharpening and full recovery.' },
      ],
    },
  };

  const FAVOURITE_DEFAULT = { 'barbell-bench-press': true, 'back-squat': true, 'pull-up': true };

  const exercises = [
    { id: 'barbell-bench-press', name: 'Barbell Bench Press', category: 'Strength', muscle: 'Chest', secondary: 'Triceps, Shoulders', equipment: 'Barbell', level: 'Intermediate', best: '80 kg × 5', last: '80 kg × 5', est: '93.3 kg', cues: ['Set shoulder blades down and back.', 'Lower to the lower chest with control.', 'Drive the bar up and slightly back.'], overview: 'Horizontal upper-body press for chest, triceps and front deltoids.' },
    { id: 'back-squat', name: 'Back Squat', category: 'Strength', muscle: 'Quadriceps', secondary: 'Glutes, Hamstrings', equipment: 'Barbell', level: 'Intermediate', best: '102.5 kg × 5', last: '102.5 kg × 5', est: '119.6 kg', cues: ['Brace before descending.', 'Keep knees tracking over the toes.', 'Drive the floor away.'], overview: 'Lower-body knee-dominant compound for quads, glutes and trunk strength.' },
    { id: 'romanian-deadlift', name: 'Romanian Deadlift', category: 'Strength', muscle: 'Hamstrings', secondary: 'Glutes, Back', equipment: 'Barbell', level: 'Intermediate', best: '82.5 kg × 8', last: '82.5 kg × 8', est: '104.5 kg', cues: ['Push hips back with a neutral spine.', 'Keep the bar close to the legs.', 'Stand tall by squeezing the glutes.'], overview: 'Hip-hinge pattern loading the hamstrings and glutes with an eccentric stretch.' },
    { id: 'overhead-press', name: 'Overhead Press', category: 'Strength', muscle: 'Shoulders', secondary: 'Triceps, Core', equipment: 'Barbell', level: 'Intermediate', best: '47.5 kg × 5', last: '45 kg × 5', est: '55.4 kg', cues: ['Squeeze glutes and keep ribs down.', 'Bar starts over the upper chest.', 'Finish with biceps beside the ears.'], overview: 'Standing vertical press for shoulder and triceps strength.' },
    { id: 'barbell-row', name: 'Barbell Row', category: 'Strength', muscle: 'Back', secondary: 'Biceps, Rear delts', equipment: 'Barbell', level: 'Intermediate', best: '72.5 kg × 8', last: '70 kg × 8', est: '91.8 kg', cues: ['Hinge with a neutral spine.', 'Pull toward the lower ribs.', 'Lower under control.'], overview: 'Horizontal pull for the upper back, lats and elbow flexors.' },
    { id: 'pull-up', name: 'Pull-up', category: 'Strength', muscle: 'Back', secondary: 'Biceps, Core', equipment: 'Bodyweight', level: 'Intermediate', best: '8 reps', last: '7 reps', est: '—', cues: ['Start from a full hang.', 'Keep ribs down and shoulders active.', 'Clear the bar with the chin.'], overview: 'Bodyweight vertical pull for the lats and biceps.' },
    { id: 'walking-lunge', name: 'Walking Lunge', category: 'Strength', muscle: 'Quadriceps', secondary: 'Glutes, Hamstrings', equipment: 'Dumbbells', level: 'Beginner', best: '22.5 kg × 10', last: '22.5 kg × 10', est: '—', cues: ['Long step, soft front knee.', 'Stay tall through the torso.', 'Push through the whole front foot.'], overview: 'Unilateral lower-body exercise for strength and balance.' },
    { id: 'incline-dumbbell-press', name: 'Incline Dumbbell Press', category: 'Strength', muscle: 'Chest', secondary: 'Shoulders, Triceps', equipment: 'Dumbbells', level: 'Beginner', best: '30 kg × 10', last: '30 kg × 10', est: '—', cues: ['Set the bench to 30 degrees.', 'Press over the collarbone.', 'Lower until the elbows are level with the torso.'], overview: 'Incline pressing variation emphasising the upper chest.' },
    { id: 'lateral-raise', name: 'Lateral Raise', category: 'Strength', muscle: 'Shoulders', secondary: '—', equipment: 'Dumbbells', level: 'Beginner', best: '12 kg × 12', last: '12 kg × 12', est: '—', cues: ['Slight soft elbow.', 'Lead with the elbows.', 'Lower over two seconds.'], overview: 'Shoulder abduction accessory for lateral deltoids.' },
    { id: 'cable-triceps-pushdown', name: 'Cable Triceps Pushdown', category: 'Strength', muscle: 'Triceps', secondary: '—', equipment: 'Cable', level: 'Beginner', best: '25 kg × 12', last: '25 kg × 12', est: '—', cues: ['Pin elbows to the sides.', 'Extend fully without leaning.', 'Return under control.'], overview: 'Isolated triceps accessory using a cable stack.' },
    { id: 'worlds-greatest-stretch', name: "World's Greatest Stretch", category: 'Mobility', muscle: 'Hips', secondary: 'Hamstrings, Thoracic spine', equipment: 'Bodyweight', level: 'Beginner', best: '—', last: '5 reps each side', est: '—', cues: ['Step into a lunge.', 'Rotate the chest open.', 'Reach long through the back arm.'], overview: 'Dynamic mobility drill for hips, hamstrings and thoracic rotation.' },
    { id: 'hip-flexor-stretch', name: 'Half-Kneeling Hip Flexor Stretch', category: 'Mobility', muscle: 'Hips', secondary: 'Quadriceps', equipment: 'Bodyweight', level: 'Beginner', best: '—', last: '45 s each side', est: '—', cues: ['Tuck the pelvis gently.', 'Squeeze the glute of the kneeling leg.', 'Stay tall through the torso.'], overview: 'Low-intensity mobility hold for hip flexors and quads.' },
  ];
  exercises.forEach((ex) => { ex.favourite = !!FAVOURITE_DEFAULT[ex.id]; });

  const history = [
    { id: 'long-run', date: '2026-11-28', dateLabel: 'Sat 28 Nov', discipline: 'running', title: 'Long Run', subtitle: 'Aerobic base · conversational', stats: [{ label: 'Distance', value: '12.4 km' }, { label: 'Time', value: '1:04:18' }, { label: 'Pace', value: '5:11 /km' }], source: 'Logged in app', status: 'Completed', pr: false },
    { id: 'push-easy-run', date: '2026-11-26', dateLabel: 'Thu 26 Nov', discipline: 'conditioning', title: 'Push + Easy Run', subtitle: 'Hybrid session · push accessories + easy 6 km', stats: [{ label: 'Strength', value: '9 sets' }, { label: 'Run', value: '6.0 km' }, { label: 'Time', value: '33:12' }], source: 'Logged in app', status: 'Completed', pr: false },
    { id: 'lower-strength', date: '2026-11-24', dateLabel: 'Tue 24 Nov', discipline: 'strength', title: 'Lower Strength', subtitle: 'Back Squat · Romanian Deadlift · Walking Lunge', stats: [{ label: 'Volume', value: '6,910 kg' }, { label: 'Sets', value: '10' }, { label: 'Time', value: '60:05' }], source: 'Logged in app', status: 'Completed', pr: true, prLabel: 'Back Squat 102.5 kg × 5' },
    { id: 'upper-strength', date: '2026-11-23', dateLabel: 'Mon 23 Nov', discipline: 'strength', title: 'Upper Strength', subtitle: 'Barbell Bench Press · Barbell Row · Overhead Press', stats: [{ label: 'Volume', value: '5,880 kg' }, { label: 'Sets', value: '10' }, { label: 'Time', value: '55:12' }], source: 'Logged in app', status: 'Completed', pr: true, prLabel: 'Bench Press 80 kg × 5' },
    { id: 'easy-run', date: '2026-11-21', dateLabel: 'Sat 21 Nov', discipline: 'running', title: 'Easy Run', subtitle: 'Zone 2 · conversational pace', stats: [{ label: 'Distance', value: '5.0 km' }, { label: 'Time', value: '26:48' }, { label: 'Pace', value: '5:22 /km' }], source: 'Logged in app', status: 'Completed', pr: false },
    { id: 'lunch-lift', date: '2026-11-19', dateLabel: 'Thu 19 Nov', discipline: 'strength', title: 'Lunch Break Express', subtitle: 'Barbell Bench Press · Barbell Row', stats: [{ label: 'Volume', value: '2,980 kg' }, { label: 'Sets', value: '6' }, { label: 'Time', value: '25:10' }], source: 'Logged in app', status: 'Completed', pr: false },
    { id: '5k-time-trial', date: '2026-11-18', dateLabel: 'Wed 18 Nov', discipline: 'running', title: '5K Time Trial', subtitle: 'Road loop · hard effort', stats: [{ label: 'Distance', value: '5.0 km' }, { label: 'Time', value: '22:48' }, { label: 'Pace', value: '4:34 /km' }], source: 'Logged in app', status: 'Completed', pr: true, prLabel: '5K best · 22:48' },
    { id: 'mobility-reset', date: '2026-11-16', dateLabel: 'Mon 16 Nov', discipline: 'mobility', title: 'Mobility Reset', subtitle: 'Hips · thoracic spine · ankles', stats: [{ label: 'Duration', value: '20:00' }, { label: 'Focus', value: 'Hips' }, { label: 'Effort', value: 'Easy' }], source: 'Logged in app', status: 'Completed', pr: false },
    { id: 'imported-walk', date: '2026-11-15', dateLabel: 'Sun 15 Nov', discipline: 'recovery', title: 'Recovery Walk', subtitle: 'Imported from FIT · easy recovery walk', stats: [{ label: 'Distance', value: '4.1 km' }, { label: 'Time', value: '48:20' }, { label: 'Pace', value: '11:47 /km' }], source: 'Imported FIT', status: 'Completed', pr: false },
  ];

  const runRoute = [
    [34, 190], [60, 160], [88, 152], [110, 120], [150, 108], [188, 122], [214, 96], [252, 72], [288, 84], [310, 116], [340, 140], [352, 174], [326, 204], [286, 212], [250, 196], [214, 216], [174, 224], [138, 206], [104, 214], [68, 206], [34, 190],
  ];
  const longRunSplits = [
    { km: 1, pace: '5:18', time: '5:18', hr: 142 }, { km: 2, pace: '5:16', time: '10:34', hr: 146 }, { km: 3, pace: '5:14', time: '15:48', hr: 148 },
    { km: 4, pace: '5:12', time: '21:00', hr: 149 }, { km: 5, pace: '5:10', time: '26:10', hr: 150 }, { km: 6, pace: '5:09', time: '31:19', hr: 151 },
    { km: 7, pace: '5:11', time: '36:30', hr: 151 }, { km: 8, pace: '5:08', time: '41:38', hr: 152 }, { km: 9, pace: '5:07', time: '46:45', hr: 153 },
    { km: 10, pace: '5:05', time: '51:50', hr: 154 }, { km: 11, pace: '5:02', time: '56:52', hr: 156 }, { km: 12, pace: '4:58', time: '61:50', hr: 159 },
  ];

  const recoveryDays = ['17 Nov', '18 Nov', '19 Nov', '20 Nov', '21 Nov', '22 Nov', '23 Nov', '24 Nov', '25 Nov', '26 Nov', '27 Nov', '28 Nov', '29 Nov', '30 Nov'];
  const recovery = {
    score: 82, label: 'Primed', summary: 'Green light for the planned session.',
    hrv: 64, hrvBaseline: 61, hrvDelta: '+5%', rhr: 52, rhrBaseline: 53, rhrDelta: 'steady', sleep: '7h 48m', sleepDelta: '+24m',
    load: 68, loadLabel: 'Moderate', loadRange: [60, 75],
    trend: [76, 77, 80, 78, 81, 83, 82],
    days: recoveryDays,
    hrvSeries: [58, 60, 62, 59, 61, 63, 62, 60, 63, 65, 64, 66, 65, 64],
    rhrSeries: [54, 54, 53, 54, 53, 52, 52, 53, 52, 51, 52, 51, 52, 52],
    sleepSeries: [7.1, 7.2, 7.0, 7.4, 7.3, 7.6, 7.5, 7.4, 7.6, 7.7, 7.5, 7.8, 7.6, 7.8],
    loadSeries: [54, 58, 62, 48, 66, 70, 64, 72, 74, 62, 70, 76, 72, 68],
    recommendation: 'You are green for today. Run Upper Strength as planned and keep your working sets at RIR 2.',
    drivers: [
      { label: 'HRV', value: '64 ms', note: '5% above your 61 ms baseline', tone: 'good' },
      { label: 'Resting heart rate', value: '52 bpm', note: 'Steady against your baseline', tone: 'good' },
      { label: 'Sleep', value: '7h 48m', note: '24 minutes above your recent average', tone: 'good' },
      { label: 'Training load', value: '68% · Moderate', note: 'Inside the planned build corridor', tone: 'neutral' },
    ],
    footnote: 'Synthetic readiness estimate for the prototype — not a medical measurement.',
    synced: 'Today 08:00 · Health Connect',
  };

  const recoveryMetrics = {
    hrv: { id: 'hrv', label: 'HRV', title: 'Heart rate variability', unit: 'ms', value: '64 ms', average: '61 ms', delta: '+5%', description: 'Beat-to-beat variation measured overnight. A higher value against your own baseline can indicate good recovery.', source: 'Measured overnight · last synced 08:00', values: recovery.hrvSeries, baseline: 61, points: recoveryDays },
    rhr: { id: 'rhr', label: 'Resting HR', title: 'Resting heart rate', unit: 'bpm', value: '52 bpm', average: '53 bpm', delta: '−1 bpm', description: 'Heart rate at rest during sleep. Compare with your own baseline rather than population averages.', source: 'Measured overnight · last synced 08:00', values: recovery.rhrSeries, baseline: 53, points: recoveryDays },
    sleep: { id: 'sleep', label: 'Sleep', title: 'Sleep duration', unit: 'h', value: '7h 48m', average: '7.4 h', delta: '+24m', description: 'Total sleep duration measured overnight. Consistency matters more than one perfect night.', source: 'Measured overnight · last synced 08:00', values: recovery.sleepSeries, baseline: 7.4, points: recoveryDays },
    load: { id: 'load', label: 'Training load', title: 'Training load', unit: '%', value: '68%', average: '66%', delta: '+2%', description: 'A rolling view of recent training demand relative to your recent capacity. It is a training guide, not a medical measure.', source: 'Calculated from logged training · local', values: recovery.loadSeries, baseline: 65, points: recoveryDays },
  };

  const profile = {
    name: 'Alex Morgan', firstName: 'Alex', initials: 'AM', sex: 'male', height: '178 cm', weight: '80.6 kg',
    units: 'kg', weekStart: 'Monday', goals: ['Strength', 'Running'], primaryGoal: 'Hybrid strength & running',
    defaultRIR: 2, restAlerts: true, autoRest: true, theme: 'dark', textSize: 'Default', email: '',
  };

  const checkinDefaults = {
    completed: true, completedAt: 'Today 07:40', sleepQuality: 4, energy: 4, mood: 4, soreness: [], notes: 'Slept well. Minor hamstring tightness from Tuesday.',
    options: { sleep: ['Poor', 'Fair', 'Okay', 'Good', 'Great'], energy: ['Drained', 'Low', 'Okay', 'Good', 'Fresh'], mood: ['Low', 'Flat', 'Okay', 'Good', 'Great'], sorenessAreas: ['Shoulders', 'Lower back', 'Knees', 'Hamstrings', 'Calves', 'Wrists'] },
  };

  const connected = {
    healthConnect: { name: 'Health Connect', status: 'Connected', lastSync: 'Today 08:00', fields: [{ id: 'steps', label: 'Steps', enabled: true }, { id: 'sleep', label: 'Sleep', enabled: true }, { id: 'rhr', label: 'Resting heart rate', enabled: true }, { id: 'hrv', label: 'HRV', enabled: true }, { id: 'history', label: 'Read history older than 30 days', enabled: false }], note: 'Read-only on-device access. You can change or revoke permissions at any time.' },
    garmin: { name: 'Garmin Connect', status: 'Not connected', note: 'Optional Android integration. A personal API key is sealed in Android Keystore and never leaves your device.' },
  };

  const settings = {
    units: 'kg', distance: 'km', weekStart: 'Monday', theme: 'dark', textSize: 'Default', defaultRIR: 2,
    restAlerts: true, autoRest: true, sound: true, haptic: true,
  };

  const backup = {
    lastBackup: '28 Nov 2026 · 08:12', size: '1.2 MB', method: 'Encrypted local file',
    lastRestore: 'Never restored on this device',
    contents: ['Training history & sets', 'Programs & routines', 'Body measurements', 'Health summaries (optional)', 'GPS routes & photos (optional)'],
    webdav: { configured: false, endpoint: '' },
  };

  const shareTemplates = [
    { id: 'minimal', name: 'Minimal', desc: 'Typography-led, compact stats' },
    { id: 'stat', name: 'Stat card', desc: 'Hero metric with exercise highlights' },
    { id: 'split', name: 'Split', desc: 'Workout and route / balance side by side' },
  ];

  const liveRun = {
    title: 'Outdoor Run', distanceKm: 4.82, elapsed: 1574, paceSeconds: 326, hr: 152, gps: 'Strong GPS', battery: '78%',
    route: runRoute, splits: [{ km: 1, pace: '5:28' }, { km: 2, pace: '5:26' }, { km: 3, pace: '5:24' }, { km: 4, pace: '5:25' }],
  };

  const exerciseTemplate = (id, name, sets, reps, rir, rest, extra) => Object.assign({
    id, name, sets, reps, rir, effortMode: 'rir', rest, superset: '', tempo: '', note: '', substitute: '',
  }, extra || {});

  const routineLibrary = {
    upper: {
      id: 'upper', title: 'Upper Strength', discipline: 'strength', badge: 'Today',
      meta: '55 min · 10 sets · Bench, Row, Press', last: 'Last: 23 Nov · 5,880 kg', description: 'Primary upper-body strength session.',
      exercises: [
        exerciseTemplate('bench', 'Barbell Bench Press', 4, 5, 2, 180, { substitute: 'Incline Dumbbell Press' }),
        exerciseTemplate('row', 'Barbell Row', 3, 8, 2, 120, { substitute: 'Chest-Supported Row' }),
        exerciseTemplate('ohp', 'Overhead Press', 3, 5, 2, 120, { substitute: 'Seated Dumbbell Press' }),
      ],
      progression: 'Double progression · add 2.5 kg at top of range',
    },
    lower: {
      id: 'lower', title: 'Lower Strength', discipline: 'strength', badge: 'Tue',
      meta: '60 min · 10 sets · Squat, RDL, Lunge', last: 'Last: 24 Nov · 6,910 kg', description: 'Squat, hinge and unilateral lower-body strength.',
      exercises: [
        exerciseTemplate('squat', 'Back Squat', 4, 5, 2, 210, { substitute: 'Front Squat' }),
        exerciseTemplate('rdl', 'Romanian Deadlift', 3, 8, 2, 150, { substitute: 'Trap Bar Deadlift' }),
        exerciseTemplate('lunge', 'Walking Lunge', 3, 10, 2, 90, { substitute: 'Split Squat' }),
      ],
      progression: 'Double progression · add 2.5 kg when all reps are clean',
    },
    'push-run': {
      id: 'push-run', title: 'Push + Easy Run', discipline: 'conditioning', badge: 'Thu',
      meta: '70 min · 9 sets + 6 km easy', last: 'Last: 26 Nov · 3,950 kg + 6 km', description: 'Upper-body push accessories followed by an easy aerobic run.',
      exercises: [
        exerciseTemplate('incline', 'Incline Dumbbell Press', 3, 10, 2, 90, { substitute: 'Flat Dumbbell Press' }),
        exerciseTemplate('lateral', 'Lateral Raise', 3, 12, 2, 60, { substitute: 'Cable Lateral Raise' }),
        exerciseTemplate('triceps', 'Cable Triceps Pushdown', 3, 12, 2, 60, { substitute: 'Overhead Triceps Extension' }),
      ],
      progression: 'Add reps before load · no failure sets',
    },
    'long-run': {
      id: 'long-run', title: 'Long Run', discipline: 'running', badge: 'Sat',
      meta: '75 min · 12 km · conversational', last: 'Last: 28 Nov · 12.4 km', description: 'Aerobic base run kept conversational.',
      exercises: [
        exerciseTemplate('warmup-walk', 'Warm-up walk', 1, 8, 4, 60, { unit: 'min' }),
        exerciseTemplate('long-run', 'Long Run', 1, 12, 4, 0, { unit: 'km' }),
        exerciseTemplate('cooldown-walk', 'Easy walk home', 1, 6, 4, 0, { unit: 'min' }),
      ],
      progression: 'Add 1 km per week while keeping conversational effort',
    },
    lunch: {
      id: 'lunch', title: 'Lunch Break Express', discipline: 'strength', badge: 'Custom',
      meta: '25 min · 6 sets · Bench, Row', last: 'Last: 19 Nov · 2,980 kg', description: 'Short full-upper session for busy days.',
      exercises: [
        exerciseTemplate('bench', 'Barbell Bench Press', 3, 5, 2, 120, { superset: 'A', substitute: 'Dumbbell Bench Press' }),
        exerciseTemplate('row', 'Barbell Row', 3, 8, 2, 120, { superset: 'A', substitute: 'Seated Row' }),
      ],
      progression: 'Keep load steady · stop at RIR 2',
    },
  };

  const PF_BASE = {
    programs, exercises, history, recovery, recoveryMetrics, profile, checkinDefaults, connected, settings, backup, shareTemplates, runRoute, longRunSplits, liveRun,
    symptomNote: 'Synthetic data only — no real athlete, health or location information.',
    programmesDefault: 'hybrid-8', routineLibrary,
  };

  function baseWeek() {
    return D.weekDays.map((d) => Object.assign({}, d, {
      status: d.status === 'today' ? 'today' : d.type === 'rest' ? 'rest' : 'upcoming',
      discipline: d.type === 'run' ? 'running' : d.type === 'hybrid' ? 'conditioning' : d.type === 'recovery' ? 'recovery' : d.type === 'strength' ? 'strength' : 'rest',
    }));
  }

  function scenario(id) {
    const week = baseWeek();
    const todayBase = { title: 'Upper Strength', kicker: 'Week 5 · Build', time: '17:30', duration: '55 min', sets: 10, volume: '4.1 t', discipline: 'strength', exercises: D.exercises, intro: 'Bench Press · Barbell Row · Overhead Press', cta: 'Start workout', secondary: 'Preview', restDay: false };
    const base = {
      id: 'populated', empty: false, restDay: false, returning: false, missed: false, deload: false,
      dateLabel: 'Monday, 30 November', shortDate: 'Mon 30 Nov', weekNum: 5, weeks: 8, phase: 'Build',
      greeting: 'Good morning, <em>Alex.</em>', readiness: recovery, readinessAvailable: true,
      today: todayBase, week, weekDone: 0, weekTotal: 4, weekLabel: '0 of 4 key sessions completed this week',
      coach: { tag: 'Load', title: 'Add 2.5 kg to Bench Press', body: 'All four sets hit 5 reps at 80 kg at RIR 2 last week. Double progression earns the increase; keep RIR 2 and stop the set if bar speed drops.', action: 'Why this recommendation?', metric: 'Strength · Bench Press' },
      recent: history.slice(0, 4), records: D.progress.prs.slice(0, 3),
      performance: { volume: '18.6 t', volumeDelta: '+8% vs prior 4 weeks', sessions: '4 / 4', sessionsNote: '100% last week', running: '18.4 km', runningDelta: '+0.8 km vs prior 4 weeks', load: '68%', loadNote: 'Moderate · inside corridor' },
      adherence: { pct: 94, completed: 16, total: 17, streak: 4, note: 'One key session missed in Week 2; every other planned session completed.' },
    };
    if (id === 'empty') {
      return Object.assign({}, base, {
        id: 'empty', empty: true, readinessAvailable: false, readiness: null,
        greeting: 'Welcome, <em>Alex.</em>', dateLabel: 'Monday, 30 November',
        today: { title: 'No workout planned yet', kicker: 'New athlete', time: '', duration: '', sets: 0, volume: '', discipline: 'strength', exercises: [], intro: 'Choose a plan or start with one exercise. You can change this at any time.', cta: '', secondary: '', restDay: true, empty: true },
        week: week.map((d) => Object.assign({}, d, { title: d.type === 'rest' ? 'Rest' : 'Open', short: d.type === 'rest' ? 'Rest' : 'Open', meta: 'Nothing scheduled', status: d.isToday ? 'today' : d.type === 'rest' ? 'rest' : 'upcoming', discipline: d.type === 'rest' ? 'rest' : 'unscheduled' })),
        weekDone: 0, weekTotal: 0, weekLabel: 'Nothing scheduled yet',
        coach: { tag: 'Get started', title: 'Start with one session', body: 'There is no training history yet. Choose a program for structure, or log a single exercise to set your baseline. Nothing is estimated until you log real work.', action: 'Browse programs', metric: 'Getting started' },
        recent: [], records: [],
        performance: null, adherence: null,
      });
    }
    if (id === 'rest') {
      const restWeek = week.map((d, i) => Object.assign({}, d, { status: i === 6 ? 'today' : i < 6 ? 'completed' : d.status }));
      return Object.assign({}, base, {
        id: 'rest', restDay: true, dateLabel: 'Sunday, 6 December', shortDate: 'Sun 6 Dec',
        weekDone: 3, weekTotal: 4, weekLabel: '3 of 4 key sessions completed this week', week: restWeek,
        readiness: Object.assign({}, recovery, { score: 86, label: 'Recovered', summary: 'You are recovered and ready for the next training week.', recommendation: 'Take the full rest day. A short walk or mobility session is optional.' }),
        today: { title: 'Rest Day', kicker: 'Week 5 · Recovery', time: '', duration: '', sets: 0, volume: '', discipline: 'recovery', exercises: [], intro: 'Nothing scheduled today. Your next session is Upper Strength on Monday.', cta: '', secondary: 'View week', restDay: true, next: 'Next · Mon 7 Dec · Upper Strength', nextAction: 'Preview next week' },
        coach: { tag: 'Recovery', title: 'Keep today genuinely easy', body: 'Readiness is high, but the adaptation happens during rest. If you move, keep it to a 20–30 minute walk or light mobility — no extra sets.', action: 'Why this matters?', metric: 'Recovery · Rest day' },
      });
    }
    if (id === 'deload') {
      return Object.assign({}, base, {
        id: 'deload', deload: true, weekNum: 5, phase: 'Deload', weekLabel: 'Deload week · 2 of 4 key sessions completed',
        weekDone: 2, weekTotal: 4,
        greeting: 'Good morning, <em>Alex.</em>',
        readiness: Object.assign({}, recovery, { score: 76, label: 'Steady', summary: 'A planned lighter week — keep effort comfortable.', recommendation: 'Keep loads light. Reduce working sets and finish every set at RIR 4.' }),
        today: { title: 'Upper Strength', kicker: 'Week 5 · Deload', time: '17:30', duration: '35 min', sets: 6, volume: '2.4 t', discipline: 'strength', exercises: D.exercises.map((ex) => Object.assign({}, ex, { setsTarget: 2, rir: 4, suggested: Math.round(ex.suggested * 0.9 * 2) / 2 })), intro: 'Deload session · 2 sets per exercise at RIR 4', cta: 'Start deload session', secondary: 'Preview', restDay: false },
        coach: { tag: 'Deload', title: 'Hold loads light this week', body: 'This is a planned deload, not a lost week. Use about 90% of your usual load, stop each exercise two sets early, and finish at RIR 4 so you absorb the last block.', action: 'Why deload now?', metric: 'Deload · Week 5' },
        performance: { volume: '12.4 t', volumeDelta: 'Planned lighter week', sessions: '2 / 4', sessionsNote: 'Deload week in progress', running: '10.0 km', runningDelta: 'Easy running only', load: '42%', loadNote: 'Light · recovery corridor' },
      });
    }
    if (id === 'missed') {
      const missedWeek = week.map((d, i) => i === 5 ? Object.assign({}, d, { status: 'missed', title: 'Long Run', short: 'Long run', meta: 'Missed · 12 km', moved: true }) : d);
      return Object.assign({}, base, {
        id: 'missed', missed: true, week: missedWeek,
        weekLabel: '3 of 4 key sessions completed · 1 missed',
        readiness: Object.assign({}, recovery, { score: 79, label: 'Ready', summary: 'Recovered and ready to resume the plan.' }),
        coach: { tag: 'Missed session', title: 'Saturday’s Long Run was missed', body: 'You missed Saturday’s 12 km long run, not a disaster. Move an easy 8–10 km run to Wednesday or keep this week as it is and continue with the build. Do not stack the missed run on top of today’s Upper Strength session.', action: 'Reschedule or skip', metric: 'Week 5 · Long Run' },
        recent: history.slice(0, 3).concat([{ id: 'missed-run-row', date: '2026-11-28', dateLabel: 'Sat 28 Nov', discipline: 'running', title: 'Long Run', subtitle: 'Missed session · not logged', stats: [{ label: 'Planned', value: '12.0 km' }, { label: 'Status', value: 'Missed' }, { label: 'Action', value: 'Reschedule' }], source: 'Plan', status: 'Missed', pr: false }]),
      });
    }
    if (id === 'returning') {
      const returnExercises = D.exercises.map((ex) => Object.assign({}, ex, { setsTarget: 2, rir: 4, suggested: Math.round((ex.previous * 0.7) * 2) / 2 }));
      return Object.assign({}, base, {
        id: 'returning', returning: true, dateLabel: 'Monday, 30 November', shortDate: 'Mon 30 Nov',
        greeting: 'Welcome back, <em>Alex.</em>',
        readiness: Object.assign({}, recovery, { score: 71, label: 'Rebuilding', summary: 'Returning after a 3-week break — start conservatively.', hrv: 58, hrvDelta: '−5%', rhr: 55, rhrDelta: '+2 bpm', sleep: '7h 05m', sleepDelta: '−18m', load: 32, loadLabel: 'Light', recommendation: 'Start at 60–70% of your previous load. Stop with 4 reps in reserve and reassess tomorrow.' }),
        today: { title: 'Return after break', kicker: 'Week 1 · Re-entry', time: '17:30', duration: '35 min', sets: 6, volume: '2.1 t', discipline: 'strength', exercises: returnExercises, intro: '2 sets per exercise · RIR 4 · 70% of previous load', cta: 'Start return session', secondary: 'Preview', restDay: false },
        coach: { tag: 'Returning', title: 'Ease back in for two weeks', body: 'You have not logged training for three weeks. This session uses about 70% of your last working loads and stops at RIR 4. If you feel good tomorrow, keep the second return session at the same load rather than adding weight.', action: 'How was this calculated?', metric: 'Returning · Week 1' },
        weekLabel: 'Return week · 0 of 2 key sessions completed', weekDone: 0, weekTotal: 2,
        week: week.map((d, i) => [0, 2, 4, 6].includes(i) ? Object.assign({}, d, { status: d.isToday ? 'today' : d.type === 'rest' ? 'rest' : 'upcoming', title: d.isToday ? 'Return after break' : d.type === 'rest' || d.type === 'recovery' ? 'Recovery' : 'Easy session', short: d.isToday ? 'Return' : d.type === 'rest' || d.type === 'recovery' ? 'Recovery' : 'Easy', meta: d.isToday ? '6 sets · 35 min' : '20–30 min easy', discipline: d.type === 'rest' || d.type === 'recovery' ? 'recovery' : d.isToday ? 'strength' : 'running' }) : d),
        performance: { volume: '—', volumeDelta: 'No training logged in the last 3 weeks', sessions: '0 / 2', sessionsNote: 'Return week', running: '—', runningDelta: 'No recent runs', load: '32%', loadNote: 'Light · re-entry corridor' },
        recent: [{ id: 'return-gap', date: '2026-11-07', dateLabel: 'Sat 7 Nov', discipline: 'running', title: 'Long Run', subtitle: 'Last logged session · 3 weeks ago', stats: [{ label: 'Distance', value: '10.2 km' }, { label: 'Time', value: '53:40' }, { label: 'Pace', value: '5:16 /km' }], source: 'Logged in app', status: 'Completed', pr: false }],
      });
    }
    if (id === 'active') {
      return Object.assign({}, base, {
        id: 'active', activeSession: true,
        greeting: 'Good morning, <em>Alex.</em>',
        weekDone: 0, weekTotal: 4,
        today: Object.assign({}, todayBase, { cta: 'Resume workout' }),
      });
    }
    if (id === 'low') {
      return Object.assign({}, base, {
        id: 'low', lowReadiness: true,
        readiness: Object.assign({}, recovery, { score: 44, label: 'Low readiness', summary: 'Pull back today and protect recovery.', recommendation: 'Keep today easy: use 2 lighter working sets at RIR 4, or switch to a 20-minute walk or mobility.', hrv: 52, hrvDelta: '−12%', rhr: 58, rhrDelta: '+5 bpm', sleep: '6h 20m', sleepDelta: '−52m', load: 84, loadLabel: 'High', hrvDeltaTone: 'warning' }),
        coach: { tag: 'Recovery first', title: 'Reduce today’s load', body: 'Readiness is well below your baseline. Keep the session short, stay at RIR 4 and stop if you feel worse. A recovery walk is a valid choice today.', action: 'Why this recommendation?', metric: 'Readiness · Low' },
      });
    }
    if (id === 'nowearable') {
      return Object.assign({}, base, {
        id: 'nowearable', readinessAvailable: false, readiness: null, noWearable: true,
        greeting: 'Good morning, <em>Alex.</em>',
        coach: { tag: 'Training load', title: 'Add 2.5 kg to Bench Press', body: 'All four sets hit 5 reps at 80 kg at RIR 2 last week. Double progression earns the increase; keep RIR 2 and stop the set if bar speed drops.', action: 'Why this recommendation?', metric: 'Strength · Bench Press' },
      });
    }
    if (id === 'completed') {
      return Object.assign({}, base, {
        id: 'completed', completedToday: true, weekDone: 1, weekLabel: '1 of 4 key sessions completed this week',
        dateLabel: 'Monday, 30 November', greeting: 'Good evening, <em>Alex.</em>',
        readiness: Object.assign({}, recovery, { score: 78, label: 'Recovered', summary: 'Session complete — recovery is underway.', recommendation: 'Refuel, hydrate and keep the rest of the evening easy. Next session: Lower Strength on Tuesday.' }),
        today: { title: 'Upper Strength', kicker: 'Completed today', time: '17:30', duration: '55 min', sets: 10, volume: '4.1 t', discipline: 'strength', exercises: D.exercises, intro: '10 working sets logged · new Bench Press best', cta: 'Log another workout', secondary: 'Review session', restDay: false, completed: true },
        coach: { tag: 'Recovery', title: 'Wind down after today’s session', body: 'You completed Upper Strength with a new Bench Press best. Keep the evening easy and aim for a consistent sleep window before Lower Strength on Tuesday.', action: 'Open recovery', metric: 'Recovery · Post-session' },
        week: week.map((d, i) => i === 0 ? Object.assign({}, d, { status: 'completed', title: 'Upper Strength', meta: 'Completed · 10 sets' }) : d),
      });
    }
    if (id === 'incomplete') {
      return Object.assign({}, base, {
        id: 'incomplete', incomplete: true, programIncomplete: true,
        greeting: 'Good morning, <em>Alex.</em>',
        coach: { tag: 'Programme incomplete', title: 'Finish your next block', body: 'Week 5 has no end date for the Build phase. Set the phase length so sessions and deloads can be scheduled correctly.', action: 'Review programme', metric: 'Programme · Needs details' },
        today: Object.assign({}, todayBase, { kicker: 'Week 5 · Phase incomplete', cta: 'Start workout' }),
      });
    }
    return base;
  }

  window.PF_DATA = Object.assign({}, PF_BASE, { scenario, baseWeek, history, exercises, longRunSplits, runRoute, recovery, recoveryMetrics, routineLibrary });
})();
