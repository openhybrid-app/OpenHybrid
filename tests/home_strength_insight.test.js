// =============================================================================
// HOME STRENGTH INSIGHT (TI2)
//
// One grounded coaching action from recent training, and the precedence that
// keeps it from talking over a safety warning. Every assertion is about the
// selector or the thin Home context wrapper; renderers are covered in the real
// browser checks.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStrengthInsight, chooseHomeInsight, isDeloadWeek, nextPlannedStrengthDestination,
  selectCoachingAction,
} from '../js/home/strength-insight.js';
import { initEngine } from '../js/engine.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TODAY = '2026-11-20'; // Friday
const WEEK_START = '2026-11-16';
const ACT = 'act';
const PROGRAM_ID = 'ti2-test';

const rep = (r, extra = {}) => ({ c: true, w: '100', r: String(r), ...extra });

function weeklyModifiers(overrides = {}) {
  return Object.fromEntries(Array.from({ length: 12 }, (_, index) => {
    const week = String(index + 1);
    return [week, {
      sets: 4,
      reps: 5,
      intensityLabel: week === '4' ? 'Deload' : 'Working Sets',
      ...(overrides[week] || {}),
    }];
  }));
}

function makeProgram({ days = {}, modifiers = {} } = {}) {
  return {
    id: PROGRAM_ID,
    name: 'TI2 Test',
    totalWeeks: 12,
    progressionStyle: 'linear',
    weeklyVolModifiers: weeklyModifiers(modifiers),
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Lower', lifts: ['Back Squat'], runs: 'Rest', desc: 'Back Squat (4x5)' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      ...days,
    },
  };
}

const FRIDAY_ONLY = makeProgram({
  days: {
    mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
  },
});
const MON_WED_FRI = makeProgram({
  days: {
    mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    wed: { title: 'Lower', lifts: ['Back Squat'], runs: 'Rest', desc: 'Back Squat (4x5)' },
  },
});

function week({ dates = {}, lifts = {}, status = {}, activationId = ACT, programId = PROGRAM_ID, ...extra } = {}) {
  return {
    activationId,
    programId,
    dates,
    lifts,
    sessionStatus: status,
    runs: {},
    runSessions: {},
    gymStats: {},
    liftMeta: {},
    notes: {},
    bodyWeight: {},
    ...extra,
  };
}

function makeState({ weeks = {}, currentWeek = '6', weekStartedAt = WEEK_START, program = FRIDAY_ONLY, activationStartWeek = 1 } = {}) {
  return {
    activeProgramId: PROGRAM_ID,
    activeActivationId: ACT,
    activations: [{ id: ACT, programId: PROGRAM_ID, startWeek: activationStartWeek, status: 'active' }],
    currentWeek,
    weekStartedAt,
    weeks,
    settings: { weightUnit: 'kg', progressionIncrement: 2.5, equipmentProfiles: [] },
    customPrograms: [program],
    loadMetrics: { atl: 0, ctl: 0 },
    hybridScore: { history: [], xp: 0 },
  };
}

function destination({ date = TODAY, day = 'fri', weekNumber = 6, activationId = ACT, programId = PROGRAM_ID } = {}) {
  return { date, day, weekKey: String(weekNumber), weekNumber, activationId, programId };
}

function select(state, program = FRIDAY_ONLY, dest = destination()) {
  return selectCoachingAction(state, {
    program,
    destination: dest,
    today: TODAY,
    surface: 'home',
  });
}

test('a planned deload week is recognised; a conditional rule is not', () => {
  assert.equal(isDeloadWeek('Deload week'), true);
  assert.equal(isDeloadWeek('deload'), true);
  assert.equal(isDeloadWeek('Deload (40% Volume Reduction)'), true);
  assert.equal(isDeloadWeek('Deload if stalling — reset 10%'), false);
  assert.equal(isDeloadWeek('Working Sets'), false);
  assert.equal(isDeloadWeek(null), false);
});

test('a warning insight is never replaced; safety suppresses the coaching line', () => {
  const warning = { text: 'Load spiking', tone: 'warning', nav: 'training-status' };
  const caution = { text: 'Fasting 18h', tone: 'caution', nav: 'custom:fasting' };
  const neutral = { text: '2 of 3 sessions done', tone: 'neutral', nav: 'progress' };
  const coaching = { text: 'Review your effort.', tone: 'coaching', action: 'Review your effort before adding weight.' };

  assert.equal(chooseHomeInsight(warning, coaching), warning);
  assert.equal(chooseHomeInsight(caution, coaching), caution);
  assert.equal(chooseHomeInsight(neutral, coaching), coaching);
  assert.equal(chooseHomeInsight(neutral, coaching, { safetyActive: true }), neutral);
  assert.equal(chooseHomeInsight(null, coaching), coaching);
  assert.equal(chooseHomeInsight(neutral, null), neutral);
});

test('planned deload wins and points at the exact plan week', () => {
  const state = makeState({ currentWeek: '4' });
  const coaching = select(state, FRIDAY_ONLY, destination({ weekNumber: 4 }));
  assert.equal(coaching.kind, 'deload');
  assert.equal(coaching.action, 'Follow your planned deload.');
  assert.equal(coaching.evidence, 'Week 4 already has lighter work scheduled.');
  assert.equal(coaching.linkLabel, 'View week 4');
  assert.deepEqual(coaching.link, { action: 'open-program-detail', programId: PROGRAM_ID, week: 4 });
  // The same date and sources are deterministic.
  assert.deepEqual(select(state, FRIDAY_ONLY, destination({ weekNumber: 4 })), coaching);
});

test('a conditional deload label is not evidence', () => {
  const program = makeProgram({
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
    modifiers: { 4: { intensityLabel: 'Deload if stalling — reset 10%' } },
  });
  const state = makeState({ currentWeek: '4' });
  assert.equal(select(state, program, destination({ weekNumber: 4 })), null);
});

test('deload supersedes a return claim', () => {
  const state = makeState({
    currentWeek: '4',
    weeks: {
      '1': week({
        dates: { fri: '2026-10-16' },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
      }),
    },
  });
  const coaching = select(state, FRIDAY_ONLY, destination({ weekNumber: 4 }));
  assert.equal(coaching.kind, 'deload');
});

test('return uses a graduated 14–41 day ease-back and a 42+ day restart', () => {
  const last = week({
    dates: { fri: '2026-10-16' },
    lifts: { fri: { 'Bench Press': [rep(5)] } },
    status: { fri: 'finished' },
  });
  const state = makeState({ weeks: { '1': last } });
  const coaching = select(state);
  assert.equal(coaching.kind, 'return');
  assert.equal(coaching.action, 'Ease back into this plan.');
  assert.equal(coaching.evidence, 'Last strength workout in this plan was 35 days ago.');
  assert.equal(coaching.returnStage, 'ease-back');
  assert.equal(coaching.linkLabel, 'View last workout');
  assert.equal(coaching.link.action, 'open-activity-detail');
  assert.match(coaching.link.activityId, /^strength:/);

  // 13 local days is still normal; 21 and 22 share the ease-back stage.
  const makeReturnState = (date) => makeState({
    weeks: {
      '1': week({
        dates: { fri: date },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(makeReturnState('2026-11-07')), null, '13 days stays normal');
  const at21 = select(makeReturnState('2026-10-30'));
  const at22 = select(makeReturnState('2026-10-29'));
  assert.equal(at21.action, 'Ease back into this plan.');
  assert.equal(at22.action, at21.action);
  assert.equal(at22.returnStage, 'ease-back');

  const restart = select(makeReturnState('2026-10-09'));
  assert.equal(restart.kind, 'return');
  assert.equal(restart.action, 'Choose a starting load when you warm up.');
  assert.equal(restart.returnStage, 'restart');
  assert.equal(restart.evidence, 'Last strength workout in this plan was 42 days ago.');
});

test('return ignores imported, one-off and other-activation strength work', () => {
  const imported = week({
    dates: { fri: '2026-10-23' },
    lifts: { fri: { 'Bench Press': [rep(5)] } },
    status: { fri: 'finished' },
    source: 'csv-import',
  });
  const oneOff = week({
    dates: { fri: '2026-10-30' },
    lifts: { fri: { 'Bench Press': [rep(5)] } },
    status: { fri: 'finished' },
    sessionId: 'one-off',
    sessionKind: 'empty',
  });
  const real = week({
    dates: { fri: '2026-10-16' },
    lifts: { fri: { 'Bench Press': [rep(5)] } },
    status: { fri: 'finished' },
  });
  const state = makeState({ weeks: { '1': real, 'arch:import': imported, 'oneoff': oneOff } });
  const coaching = select(state);
  assert.equal(coaching.kind, 'return');
  assert.equal(coaching.evidence, 'Last strength workout in this plan was 35 days ago.');

  const otherActivation = makeState({
    weeks: {
      '9': week({
        dates: { fri: '2026-10-16' },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
        activationId: 'other',
      }),
    },
  });
  assert.equal(select(otherActivation), null);
});

test('missed sessions require three opportunities, two misses, half missed, and a missed latest slot', () => {
  const state = makeState({
    currentWeek: '3',
    weeks: {
      '1': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
      }),
      '2': week({
        dates: { mon: '2026-11-09', wed: '2026-11-11' },
        lifts: {
          mon: { 'Bench Press': [rep(5)] },
          wed: { 'Back Squat': [rep(5)] },
        },
        status: { mon: 'finished', wed: 'finished' },
      }),
    },
  });
  const coaching = select(state, MON_WED_FRI, destination({ weekNumber: 3 }));
  assert.equal(coaching.kind, 'missed');
  assert.equal(coaching.action, 'Start with your next planned workout.');
  assert.equal(coaching.evidence, 'In the past 14 days, 3 of 6 scheduled strength sessions had no workout logged.');
  assert.equal(coaching.linkLabel, 'View this week’s plan');
  assert.deepEqual(coaching.link, { action: 'open-program-detail', programId: PROGRAM_ID, week: 3 });
});

test('missed: P=3/M=2 qualifies, P=3/M=1 does not, P=5/M=2 does not', () => {
  const plan = makeProgram({
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    },
  });
  // Window: Mon 9, Fri 13, Mon 16. StartWeek 2 excludes Fri 6.
  const twoMisses = makeState({
    currentWeek: '3',
    activationStartWeek: 2,
    weeks: {
      '2': week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(twoMisses, plan, destination({ weekNumber: 3 })).kind, 'missed');

  const oneMiss = makeState({
    currentWeek: '3',
    activationStartWeek: 2,
    weeks: {
      '2': week({
        dates: { mon: '2026-11-09', fri: '2026-11-13' },
        lifts: { mon: { 'Bench Press': [rep(5)] }, fri: { 'Bench Press': [rep(5)] } },
        status: { mon: 'finished', fri: 'finished' },
      }),
    },
  });
  assert.equal(select(oneMiss, plan, destination({ weekNumber: 3 })), null);

  // P=5/M=2: two of five is not half.
  const five = makeState({
    currentWeek: '3',
    activationStartWeek: 2,
    weeks: {
      '2': week({
        dates: { mon: '2026-11-09', wed: '2026-11-11', fri: '2026-11-13' },
        lifts: {
          mon: { 'Bench Press': [rep(5)] },
          wed: { 'Back Squat': [rep(5)] },
          fri: { 'Bench Press': [rep(5)] },
        },
        status: { mon: 'finished', wed: 'finished', fri: 'finished' },
      }),
    },
  });
  assert.equal(select(five, MON_WED_FRI, destination({ weekNumber: 3 })), null);
});

test('missed: runs, walks and unrelated one-offs on a strength day do not satisfy the plan', () => {
  const state = makeState({
    currentWeek: '3',
    weeks: {
      '1': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
      }),
      '2': week({
        dates: { mon: '2026-11-09', wed: '2026-11-11' },
        lifts: { mon: { 'Bench Press': [rep(5)] }, wed: { 'Back Squat': [rep(5)] } },
        status: { mon: 'finished', wed: 'finished' },
        runSessions: {
          mon: [{ sessionId: 'run-mon', dist: '5', time: '25:00', type: 'run', source: 'gps' }],
          wed: [{ sessionId: 'walk-wed', dist: '3', time: '30:00', type: 'walk', source: 'gps' }],
        },
      }),
      oneoff: week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
        sessionId: 'oneoff',
        sessionKind: 'empty',
      }),
      'run-only': week({
        dates: { fri: '2026-11-13' },
        runSessions: { fri: [{ sessionId: 'run-fri', dist: '5', time: '25:00', type: 'run', source: 'gps' }] },
      }),
      'walk-only': week({
        dates: { wed: '2026-11-18' },
        runSessions: { wed: [{ sessionId: 'walk-wed', dist: '3', time: '30:00', type: 'walk', source: 'gps' }] },
      }),
    },
  });
  const coaching = select(state, MON_WED_FRI, destination({ weekNumber: 3 }));
  assert.equal(coaching.kind, 'missed');
  assert.equal(coaching.evidence, 'In the past 14 days, 3 of 6 scheduled strength sessions had no workout logged.');
});

test('missed: an untrustworthy anchor, conflicting identity or ambiguous move suppresses the candidate', () => {
  const baseWeeks = {
    '1': week({
      dates: { fri: '2026-11-06' },
      lifts: { fri: { 'Bench Press': [rep(5)] } },
      status: { fri: 'finished' },
    }),
    '2': week({
      dates: { mon: '2026-11-09', wed: '2026-11-11' },
      lifts: { mon: { 'Bench Press': [rep(5)] }, wed: { 'Back Squat': [rep(5)] } },
      status: { mon: 'finished', wed: 'finished' },
    }),
  };
  assert.equal(select(makeState({ currentWeek: '3', weekStartedAt: null, weeks: baseWeeks }), MON_WED_FRI, destination({ weekNumber: 3 })), null);

  const conflict = makeState({
    currentWeek: '3',
    weeks: {
      ...baseWeeks,
      '3': week({ activationId: 'other', programId: PROGRAM_ID, dates: {}, lifts: {} }),
    },
  });
  assert.equal(select(conflict, MON_WED_FRI, destination({ weekNumber: 3 })), null);

  const ambiguous = makeState({
    currentWeek: '3',
    weeks: baseWeeks,
  });
  ambiguous.weekSchedule = {
    '2026-11-16': { mon: '2026-11-18', wed: '2026-11-18' },
  };
  assert.equal(select(ambiguous, MON_WED_FRI, destination({ weekNumber: 3 })), null);
});

test('missed: a later logged strength opportunity makes the sequence stale', () => {
  const state = makeState({
    currentWeek: '3',
    weeks: {
      '1': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
      }),
      '2': week({
        dates: { mon: '2026-11-09', wed: '2026-11-11' },
        lifts: { mon: { 'Bench Press': [rep(5)] }, wed: { 'Back Squat': [rep(5)] } },
        status: { mon: 'finished', wed: 'finished' },
      }),
      '3': week({
        dates: { fri: '2026-11-20' },
        lifts: { fri: { 'Bench Press': [rep(5)] } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(state, MON_WED_FRI, destination({ weekNumber: 3 })), null);
});

test('effort: a prescribed effort range prevents Home contradicting the engine', () => {
  const sessions = {
    '4': week({
      dates: { fri: '2026-11-06' },
      lifts: { fri: { 'Bench Press': [
        rep(5, { rir: '0', tr: '5' }), rep(5, { rir: '1', tr: '5' }),
        rep(5, { rir: '0', tr: '5' }), rep(5, { rir: '1', tr: '5' }),
      ] } },
      status: { fri: 'finished' },
    }),
    '5': week({
      dates: { fri: '2026-11-13' },
      lifts: { fri: { 'Bench Press': [
        rep(5, { rir: '1', tr: '5' }), rep(5, { rir: '0', tr: '5' }),
        rep(5, { rir: '1', tr: '5' }), rep(5, { rir: '0', tr: '5' }),
      ] } },
      status: { fri: 'finished' },
    }),
  };
  const withPrescription = (target) => ({
    ...FRIDAY_ONLY,
    prescriptions: { fri: { 'Bench Press': { sets: 4, reps: '5', ...target } } },
  });
  const state = makeState({ weeks: sessions });
  // Prescribed 0–1 RIR: the recorded effort is in range, so it is not a
  // reason to hold/review before adding weight.
  assert.equal(select(state, withPrescription({ targetRirMin: 0, targetRirMax: 1 })), null);
  // Prescribed 2–3 RIR: the same 0–1 RIR ratings are genuinely harder than
  // the plan, so the review prompt still owns the Home slot.
  const harder = select(state, withPrescription({ targetRirMin: 2, targetRirMax: 3 }));
  assert.equal(harder?.kind, 'effort');
  assert.equal(harder?.action, 'Review your effort before adding weight.');
});

test('effort: two latest finished performances, each with two low ratings and half coverage', () => {
  const state = makeState({
    weeks: {
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: {
          fri: {
            'Bench Press': [
              rep(5, { rir: '0', tr: '5' }),
              rep(5, { rir: '1', tr: '5' }),
              rep(5, { tr: '5' }),
              rep(5, { rir: '3', tr: '5' }),
            ],
          },
        },
        status: { fri: 'finished' },
      }),
      '5': week({
        dates: { fri: '2026-11-13' },
        lifts: {
          fri: {
            'Bench Press': [
              rep(5, { rir: '1', tr: '5' }),
              rep(5, { rir: '1', tr: '5' }),
              rep(5, { tr: '5' }),
              rep(5, { tr: '5' }),
            ],
          },
        },
        status: { fri: 'finished' },
      }),
    },
  });
  const coaching = select(state);
  assert.equal(coaching.kind, 'effort');
  assert.equal(coaching.action, 'Review your effort before adding weight.');
  assert.equal(coaching.evidence, '4 of 5 rated sets for Bench Press were within 1 rep of failure across 2 workouts.');
  assert.equal(coaching.linkLabel, 'View latest workout');
  assert.ok(coaching.link.activityId);
});

test('effort: low coverage, a lone near-failure rating and contradictory ratings do not qualify', () => {
  const lowCoverage = makeState({
    weeks: {
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' }), rep(5), rep(5)] } },
        status: { fri: 'finished' },
      }),
      '5': week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5), rep(5), rep(5)] } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(lowCoverage), null);

  const loneNear = makeState({
    weeks: {
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '3' })] } },
        status: { fri: 'finished' },
      }),
      '5': week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '1' }), rep(5, { rir: '1' })] } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(loneNear), null);

  // A direct RIR 0 contradicted by RPE 8 is not an explicit rating under the
  // shared conflict guard; the remaining ratings cannot reach 50% coverage.
  const contradictory = makeState({
    weeks: {
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0', rpe: '8' }), rep(5, { rir: '1' }), rep(5)] } },
        status: { fri: 'finished' },
      }),
      '5': week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '1' }), rep(5, { rir: '1' }), rep(5)] } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(contradictory), null);
});

test('effort: stale earlier evidence cannot reappear after the two latest performances fail', () => {
  const state = makeState({
    weeks: {
      '3': week({
        dates: { fri: '2026-10-30' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' })] } },
        status: { fri: 'finished' },
      }),
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5), rep(5), rep(5)] } },
        status: { fri: 'finished' },
      }),
      '5': week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5), rep(5), rep(5)] } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(state), null);
});

test('effort: an intervening planned occurrence retires the unchanged pair', () => {
  const state = makeState({
    weeks: {
      '3': week({
        dates: { fri: '2026-10-30' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' })] } },
        status: { fri: 'finished' },
      }),
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' })] } },
        status: { fri: 'finished' },
      }),
    },
  });
  // 13 Nov was a planned Friday, but no workout was logged. The pair from
  // 30 Oct + 6 Nov has already had its next slot.
  assert.equal(select(state), null);
});

test('effort: ties break on pooled near-failure count, then programme order', () => {
  const state = makeState({
    weeks: {
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: {
          'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' }), rep(5, { rir: '3' })],
          'Barbell Row': [rep(5, { rir: '0' }), rep(5, { rir: '3' })],
        } },
        status: { fri: 'finished' },
      }),
      '5': week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: {
          'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' }), rep(5, { rir: '3' })],
          'Barbell Row': [rep(5, { rir: '0' }), rep(5, { rir: '3' })],
        } },
        status: { fri: 'finished' },
      }),
    },
  });
  const program = makeProgram({
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Bench Press', 'Barbell Row'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    },
  });
  assert.equal(select(state, program).exercise, 'Bench Press');

  // Equal pooled evidence: programme order wins.
  const equal = makeState({
    weeks: {
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: {
          'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' })],
          'Barbell Row': [rep(5, { rir: '0' }), rep(5, { rir: '1' })],
        } },
        status: { fri: 'finished' },
      }),
      '5': week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: {
          'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' })],
          'Barbell Row': [rep(5, { rir: '0' }), rep(5, { rir: '1' })],
        } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(equal, program).exercise, 'Bench Press');
  const reversed = makeProgram({
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Barbell Row', 'Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    },
  });
  assert.equal(select(equal, reversed).exercise, 'Barbell Row');
});

test('effort: only an exercise in the next workout is flagged; mixed-domain runs do not change it', () => {
  const state = makeState({
    weeks: {
      '4': week({
        dates: { fri: '2026-11-06', tue: '2026-11-03' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' })] } },
        status: { fri: 'finished' },
        runSessions: { tue: [{ sessionId: 'run-1', dist: '15', time: '80:00', type: 'run', source: 'gps' }] },
      }),
      '5': week({
        dates: { fri: '2026-11-13', tue: '2026-11-10' },
        lifts: { fri: { 'Bench Press': [rep(5, { rir: '0' }), rep(5, { rir: '1' })] } },
        status: { fri: 'finished' },
        runSessions: { tue: [{ sessionId: 'run-2', dist: '15', time: '80:00', type: 'run', source: 'gps' }] },
      }),
    },
  });
  const rowOnly = makeProgram({
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Barbell Row'], runs: 'Rest', desc: 'Barbell Row (4x5)' },
    },
  });
  assert.equal(select(state, rowOnly), null);
  const mixed = makeProgram({
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      tue: { title: 'Long Run', lifts: [], runs: 'Long run', desc: '' },
      fri: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    },
  });
  assert.equal(select(state, mixed).kind, 'effort');
});

test('repeated rep misses use TI1 evidence and point at the latest workout', () => {
  const missed = (date) => week({
    dates: { fri: date },
    lifts: { fri: { 'Bench Press': [rep(4, { tr: '5' }), rep(4, { tr: '5' }), rep(4, { tr: '5' }), rep(4, { tr: '5' })] } },
    status: { fri: 'finished' },
  });
  const state = makeState({
    weeks: {
      '3': missed('2026-10-30'),
      '4': missed('2026-11-06'),
      '5': missed('2026-11-13'),
    },
  });
  initEngine(() => state, () => DAYS);
  const coaching = select(state);
  assert.equal(coaching.kind, 'miss');
  assert.equal(coaching.action, 'Review the sets that missed your target.');
  assert.equal(coaching.evidence, 'Bench Press missed 5 reps in 3 comparable workouts.');
  assert.equal(coaching.linkLabel, 'View latest workout');
  assert.match(coaching.link.activityId, /^strength:/);
});

test('rep misses: a newer successful occurrence supersedes the three-miss evidence', () => {
  const set = (reps) => [rep(reps, { tr: '5' }), rep(reps, { tr: '5' }), rep(reps, { tr: '5' }), rep(reps, { tr: '5' })];
  const state = makeState({
    weeks: {
      '3': week({ dates: { fri: '2026-10-30' }, lifts: { fri: { 'Bench Press': set(4) } }, status: { fri: 'finished' } }),
      '4': week({ dates: { fri: '2026-11-06' }, lifts: { fri: { 'Bench Press': set(4) } }, status: { fri: 'finished' } }),
      '5': week({ dates: { fri: '2026-11-13' }, lifts: { fri: { 'Bench Press': set(4) } }, status: { fri: 'finished' } }),
      '6': week({ dates: { fri: '2026-11-20' }, lifts: { fri: { 'Bench Press': set(5) } }, status: { fri: 'finished' } }),
    },
  });
  initEngine(() => state, () => DAYS);
  assert.equal(select(state, FRIDAY_ONLY, destination({ date: '2026-11-27', weekNumber: 7 })), null);
});

test('rep misses tie by programme order and never duplicate an effort message', () => {
  const missed = (date) => week({
    dates: { fri: date },
    lifts: { fri: {
      'Bench Press': [rep(4, { tr: '5' }), rep(4, { tr: '5' }), rep(4, { tr: '5' }), rep(4, { tr: '5' })],
      'Barbell Row': [rep(4, { tr: '5' }), rep(4, { tr: '5' }), rep(4, { tr: '5' }), rep(4, { tr: '5' })],
    } },
    status: { fri: 'finished' },
  });
  const state = makeState({
    weeks: {
      '3': missed('2026-10-30'),
      '4': missed('2026-11-06'),
      '5': missed('2026-11-13'),
    },
  });
  initEngine(() => state, () => DAYS);
  const program = makeProgram({
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Bench Press', 'Barbell Row'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    },
  });
  assert.equal(select(state, program).exercise, 'Bench Press');

  const reversed = makeProgram({
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Barbell Row', 'Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    },
  });
  assert.equal(select(state, reversed).exercise, 'Barbell Row');

  // The same rows carry low ratings, so effort owns the message.
  const effortState = makeState({
    weeks: {
      '4': week({
        dates: { fri: '2026-11-06' },
        lifts: { fri: { 'Bench Press': [rep(4, { tr: '5', rir: '0' }), rep(4, { tr: '5', rir: '1' }), rep(4, { tr: '5' }), rep(4, { tr: '5' })] } },
        status: { fri: 'finished' },
      }),
      '5': week({
        dates: { fri: '2026-11-13' },
        lifts: { fri: { 'Bench Press': [rep(4, { tr: '5', rir: '0' }), rep(4, { tr: '5', rir: '1' }), rep(4, { tr: '5' }), rep(4, { tr: '5' })] } },
        status: { fri: 'finished' },
      }),
    },
  });
  assert.equal(select(effortState, FRIDAY_ONLY).kind, 'effort');
});

test('buildStrengthInsight guards Home context and supersedes the generic line only when safe', () => {
  const base = {
    activeProgramId: 'hybrid_engine',
    activeActivationId: ACT,
    currentWeek: '4',
    weekStartedAt: WEEK_START,
    activations: [{ id: ACT, programId: 'hybrid_engine', startWeek: 1, status: 'active' }],
    weeks: { '4': { activationId: ACT, programId: 'hybrid_engine', dates: {}, lifts: {}, gymStats: {}, runSessions: {} } },
    settings: { weightUnit: 'kg', equipmentProfiles: [] },
  };
  const model = { rec: { badge: 'Ready' } };
  assert.equal(buildStrengthInsight(base, model, { safetyActive: true, selectedDay: 'wed' }), null);
  assert.equal(buildStrengthInsight(base, { rec: { badge: 'Session Done' } }, { selectedDay: 'wed' }), null);
  assert.equal(buildStrengthInsight(base, model, {}), null);
  assert.equal(buildStrengthInsight({ ...base, activeProgramId: 'missing_program' }, model, { selectedDay: 'wed' }), null);
  assert.equal(buildStrengthInsight(base, model, { selectedDay: 'wed', scheduledDay: '' }), null);
  assert.equal(buildStrengthInsight({
    ...base,
    weeks: { '4': { ...base.weeks['4'], sessionStatus: { wed: 'finished' } } },
  }, model, { selectedDay: 'wed' }), null);
  assert.equal(buildStrengthInsight({
    ...base,
    weeks: { '4': { ...base.weeks['4'], lifts: { wed: { 'Back Squat': [rep(5)] } } } },
  }, model, { selectedDay: 'wed' }), null);

  const deload = buildStrengthInsight(base, model, { selectedDay: 'wed', scheduledDay: 'wed' });
  assert.equal(deload.kind, 'deload');
  assert.equal(deload.action, 'Follow your planned deload.');
});

test('nextPlannedStrengthDestination stays inside seven days and yields to today', () => {
  const state = makeState({ currentWeek: '3' });
  const next = nextPlannedStrengthDestination(state, FRIDAY_ONLY, '2026-11-18');
  assert.deepEqual(next, {
    date: '2026-11-20',
    day: 'fri',
    weekKey: '3',
    weekNumber: 3,
    activationId: ACT,
    programId: PROGRAM_ID,
  });
  assert.equal(nextPlannedStrengthDestination(state, FRIDAY_ONLY, '2026-11-20', {
    todayGymFinishedOrAbsent: false,
  }), null);
  assert.equal(nextPlannedStrengthDestination({ ...state, weekStartedAt: null }, FRIDAY_ONLY, '2026-11-18'), null);
});
