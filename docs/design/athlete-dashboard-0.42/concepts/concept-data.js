/* Synthetic athlete data for the isolated 0.42 dashboard concepts.
   Deterministic, fictional, local-only. No real athlete data. */
window.ATHLETE_DASHBOARD_DATA = {
  athlete: { name: 'Avery Synthetic', goal: 'Hybrid strength + endurance', level: 'Intermediate', week: 'Week 3 of 8 · Build', date: 'Sunday 20 Dec 2026' },
  briefing: {
    headline: 'Ready for an easy aerobic day',
    summary: 'Recovery signals are near your usual range. You completed 5 of 6 planned sessions this week; keep today easy and protect Monday’s upper strength session.',
    readiness: 74,
    readinessStatus: 'Ready',
    confidence: 'Moderate confidence · 3 signals',
    recommendation: '30–40 min easy walk or Zone 2 run',
    reasons: [
      { label: 'Readiness', value: '74 / 100', tone: 'good', note: 'Resting HR and sleep near usual range; HRV moderately above baseline.' },
      { label: 'Load balance', value: '1.06×', tone: 'neutral', note: 'Acute load is near your 28-day baseline (EWMA). Context only, not an injury prediction.' },
      { label: 'Consistency', value: '5 / 6 sessions', tone: 'good', note: 'One planned session moved; no sessions missed silently.' },
      { label: 'Recovery debt', value: 'Low', tone: 'good', note: 'No sustained recovery deviation. Soreness is self-reported and local.' }
    ]
  },
  week: {
    start: '2026-12-14',
    days: [
      { date: '2026-12-14', short: 'Mon', title: 'Upper strength', type: 'strength', minutes: 60, load: 480, rpe: 8, status: 'completed', note: 'Bench 4×5 · Row 4×8 · Press 3×6', source: 'Logged in OpenHybrid', detail: '60 min · RPE 8 · 480 sRPE · 4,850 kg external volume' },
      { date: '2026-12-15', short: 'Tue', title: 'F45 Athletica', type: 'cond', minutes: 45, load: 360, rpe: 8, status: 'completed', note: 'Hybrid class · Cardio + resistance focus', source: 'Manual log · class focus Hybrid', detail: '45 min · RPE 8 · 360 sRPE · 14 min in HR zones 4–5' },
      { date: '2026-12-16', short: 'Wed', title: 'Recovery walk', type: 'walk', minutes: 30, load: 0, rpe: null, status: 'completed', note: 'Unrated · time on feet only', source: 'Manual log', detail: '30 min · effort unknown (RPE not recorded) · tracked separately from running' },
      { date: '2026-12-17', short: 'Thu', title: 'Lower strength', type: 'strength', minutes: 55, load: 440, rpe: 8, status: 'completed', note: 'Squat 4×5 · RDL 3×8 · Split squat 3×8', source: 'Logged in OpenHybrid', detail: '55 min · RPE 8 · 440 sRPE · 5,320 kg external volume' },
      { date: '2026-12-18', short: 'Fri', title: 'Easy run', type: 'run', minutes: 35, load: 175, rpe: 5, status: 'completed', note: '6.0 km · 5:50 /km average', source: 'FIT import', detail: '35 min · 6.0 km · RPE 5 · 175 sRPE · avg HR 142 bpm' },
      { date: '2026-12-19', short: 'Sat', title: 'Enduro practice', type: 'moto', minutes: 90, load: 0, rpe: null, status: 'completed', note: 'Motorised · recorded distance not human-powered', source: 'Garmin FIT', detail: '90 min · motorised · 38 km recorded (not human-powered) · avg HR 151 bpm · effort unknown' },
      { date: '2026-12-20', short: 'Sun', title: 'Rest', type: 'rest', minutes: 0, load: 0, rpe: null, status: 'rest', note: 'Rest day · optional easy walk', source: 'Plan', detail: 'No session logged' }
    ]
  },
  windows: {
    '7d': { label: 'Last 7 days', strengthMin: 115, conditioningMin: 45, runningMin: 35, walkingMin: 30, motorisedMin: 90, totalMin: 315, strengthLoad: 920, cardioLoad: 535, totalLoad: 1455, ratedSessions: 4, unratedSessions: 2, sessions: 6 },
    '28d': { label: 'Last 28 days', strengthMin: 470, conditioningMin: 205, runningMin: 186, walkingMin: 120, motorisedMin: 270, totalMin: 1251, strengthLoad: 3650, cardioLoad: 2280, totalLoad: 5930, ratedSessions: 17, unratedSessions: 4, sessions: 21 },
    '90d': { label: 'Last 90 days', strengthMin: 1460, conditioningMin: 615, runningMin: 540, walkingMin: 390, motorisedMin: 720, totalMin: 3725, strengthLoad: 11240, cardioLoad: 6840, totalLoad: 18080, ratedSessions: 49, unratedSessions: 9, sessions: 58 }
  },
  loadSeries: [460, 620, 710, 540, 880, 360, 720, 790, 660, 1010, 480, 720, 1455],
  loadLabels: ['W40', 'W41', 'W42', 'W43', 'W44', 'W45', 'W46', 'W47', 'W48', 'W49', 'W50', 'W51', 'This week'],
  fitness: [54, 56, 58, 59, 61, 62, 64, 65, 66, 67, 68, 70, 71],
  fatigue: [48, 51, 57, 44, 63, 32, 58, 61, 47, 72, 28, 49, 56],
  recovery: {
    hrv: { value: '62 ms', status: 'Elevated · +8% vs 28-day baseline', provenance: 'measured', spark: [54, 57, 55, 58, 60, 61, 62] },
    restingHr: { value: '49 bpm', status: 'Within your usual range', provenance: 'measured', spark: [51, 50, 50, 49, 50, 49, 49] },
    sleep: { value: '7.8 h', status: '8-day trend near target', provenance: 'measured', spark: [6.8, 7.2, 7.5, 7.1, 7.6, 7.9, 7.8] },
    soreness: { value: '2 / 5', status: 'Low · self-reported today', provenance: 'entered', spark: [2, 3, 2, 2, 3, 2, 2] },
    readiness: { value: '74', status: 'Ready · moderate confidence', provenance: 'estimated', spark: [66, 70, 68, 72, 69, 73, 74] }
  },
  strength: {
    highlights: [
      { exercise: 'Barbell Bench Press', best: '105 kg × 5', e1rm: '122.5 kg est.', change: '+2.5 kg', provenance: 'estimated', note: 'Epley estimate from a valid working set; not a tested max.' },
      { exercise: 'Barbell Back Squat', best: '140 kg × 5', e1rm: '163.3 kg est.', change: '+5 kg', provenance: 'estimated', note: 'Squat pattern consistent across last 4 weeks.' },
      { exercise: 'Weighted Pull-Up', best: '+20 kg × 8', e1rm: '25.3 kg est. added', change: '+2.5 kg', provenance: 'estimated', note: 'Only added load counts; body mass excluded from tonnage.' }
    ],
    muscleCredits: [
      { muscle: 'Quadriceps', credits: 12.5 }, { muscle: 'Chest', credits: 10 }, { muscle: 'Glutes', credits: 9.5 },
      { muscle: 'Back', credits: 8 }, { muscle: 'Shoulders', credits: 5.5 }, { muscle: 'Hamstrings', credits: 4 }
    ]
  },
  running: { weekKm: 6, monthKm: 42.6, pace: '5:50 /km', best: '10 km · 52:10', trend: 'Steady · pace trend +0.4%', provenance: 'measured' },
  conditioning: { weekSessions: 1, weekMin: 45, monthMin: 205, highIntensityMin: 14, note: 'F45 / HIIT duration and sRPE counted once; no fictitious sets or muscle volume.' },
  moto: { weekMin: 90, monthMin: 270, sessions: 4, avgHr: 151, note: 'Motorised duration and physiology retained separately; recorded distance never inflates running or cycling.' },
  body: { weight: '82.4 kg', change: '−0.2 kg / week (21-day trend)', goal: 'Target 80.0 kg · 2.4 kg to go', average7: '82.6 kg', provenance: 'measured', note: 'Weight fluctuates with water and food; this is not a fat or muscle measurement.' },
  records: [
    { title: 'Bench Press', value: '122.5 kg est. 1RM', date: '17 Dec 2026', kind: 'e1RM' },
    { title: 'Back Squat', value: '163.3 kg est. 1RM', date: '10 Dec 2026', kind: 'e1RM' },
    { title: '10 km', value: '52:10', date: '22 Nov 2026', kind: 'Run PB' },
    { title: 'Longest run', value: '12.0 km', date: '21 Nov 2026', kind: 'Distance' }
  ],
  provenanceNotes: [
    'Measured: FIT / Garmin recording samples, duration, distance and HR zones.',
    'User-entered: manual session duration, RPE, notes and class focus.',
    'Estimated: Epley e1RM, readiness composite, VDOT and provider Training Effect.',
    'Missing effort is shown as unknown, never zero.'
  ]
};
