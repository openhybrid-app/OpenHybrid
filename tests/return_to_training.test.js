// =============================================================================
// PHASE 3G — return after a break
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeReturnToTraining, applyReturnChoice, clearReturnPlan, hasReturnAdjustment,
  returnPlanLabel, returnWeightReductionPct, applyReturnWeightReduction, undoReturnChoice,
  RETURN_CHOICES,
} from '../js/workout/return-to-training.js';

const TODAY = '2026-12-23';

function makeProgram({ deload = false } = {}) {
  return {
    id: 'p_return', name: 'Return Plan', totalWeeks: 12,
    days: {
      mon: { title: 'Strength A', desc: 'Squat 3x5, Bench 3x5', lifts: ['Back Squat', 'Barbell Bench Press'], runs: 'Rest' },
      wed: { title: 'Strength B', desc: 'Deadlift 3x5', lifts: ['Conventional Deadlift'], runs: 'Rest' },
      fri: { title: 'Strength C', desc: 'Row 3x8', lifts: ['Barbell Row'], runs: 'Rest' },
    },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), {
      sets: 3, reps: '5', intensityLabel: deload && i + 1 === 4 ? 'Deload' : 'Build',
    }])),
  };
}

function completedWeek(weekKey, date, lift = 'Back Squat', equipmentProfileId = 'eqp_gym') {
  return {
    activationId: 'act_ret', programId: 'p_return', dates: { mon: date },
    lifts: { mon: { [lift]: [{ w: '80', r: '5', c: true, ...(equipmentProfileId ? { equipmentProfileId } : {}) }, { w: '80', r: '5', c: true }] } },
    liftMeta: { mon: {} }, sessionStatus: { mon: 'finished' },
  };
}

function makeState({ lastDate = '2026-12-01', sessionsBefore = 0, deloadWeek = false, importedOnly = false, importedDate = null } = {}) {
  const program = makeProgram({ deload: deloadWeek });
  const weeks = {};
  if (importedOnly) {
    weeks['arch:import:fit_1'] = {
      activationId: 'ignored', programId: 'p_return', source: 'import',
      dates: { mon: importedDate || lastDate },
      lifts: { mon: { 'Back Squat': [{ w: '70', r: '5', c: true }] } }, liftMeta: { mon: {} },
    };
  } else if (lastDate) {
    weeks['1'] = completedWeek('1', lastDate);
    for (let i = 0; i < sessionsBefore; i += 1) {
      const daysAgo = 8 + i * 3;
      const date = new Date(Date.parse(`${lastDate}T12:00:00Z`) - daysAgo * 86400000).toISOString().slice(0, 10);
      weeks[`hist_${i}`] = {
        activationId: 'act_ret', programId: 'p_return', dates: { mon: date },
        lifts: { mon: { 'Back Squat': [{ w: '75', r: '5', c: true }] } }, liftMeta: { mon: {} },
      };
    }
  }
  if (deloadWeek) {
    // Current program week is week 4 (deload).
  }
  // Current programme week 4 scaffold for upcoming sessions.
  weeks['4'] = {
    activationId: 'act_ret', programId: 'p_return', dates: {},
    lifts: {
      mon: { 'Back Squat': Array.from({ length: 3 }, () => ({ w: '', r: '', c: false })), 'Barbell Bench Press': Array.from({ length: 3 }, () => ({ w: '', r: '', c: false })) },
      wed: { 'Conventional Deadlift': Array.from({ length: 3 }, () => ({ w: '', r: '', c: false })) },
      fri: { 'Barbell Row': Array.from({ length: 3 }, () => ({ w: '', r: '', c: false })) },
    },
    liftOrder: { mon: ['Back Squat', 'Barbell Bench Press'], wed: ['Conventional Deadlift'], fri: ['Barbell Row'] },
    liftMeta: { mon: {}, wed: {}, fri: {} },
    sessionStatus: {},
  };
  return {
    currentWeek: deloadWeek ? '4' : '4', activeProgramId: 'p_return', activeActivationId: 'act_ret',
    activations: [{ id: 'act_ret', programId: 'p_return', startWeek: 1, status: 'active' }],
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, fitnessGoal: 'strength',
      equipmentProfiles: [{ id: 'eqp_gym', name: 'Gym', environmentKind: 'commercial', equipment: { barbell: true, rack: true, dumbbells: true, bench: true }, plateSetup: {} }],
      activeEquipmentProfileId: 'eqp_gym', exercisePrefs: {},
    },
    customPrograms: [program], weeks, startWeek: 1,
  };
}

test('no dated history or recent training yields no break adjustment', () => {
  const empty = makeState({ lastDate: null });
  const none = analyzeReturnToTraining(empty, { today: TODAY });
  assert.equal(none.sufficient, false);
  assert.equal(none.reasonCode, 'no_activity_history');
  assert.match(none.message, /No dated training history/);

  const recent = makeState({ lastDate: '2026-12-15' });
  const analysis = analyzeReturnToTraining(recent, { today: TODAY });
  assert.equal(analysis.sufficient, false);
  assert.equal(analysis.reasonCode, 'recent_training');
  assert.match(analysis.message, /within your normal training rhythm/);
});

test('imported-only history is not treated as proven inactivity', () => {
  const imported = makeState({ importedOnly: true, importedDate: '2026-11-01' });
  const analysis = analyzeReturnToTraining(imported, { today: TODAY });
  assert.equal(analysis.sufficient, false);
  assert.equal(analysis.reasonCode, 'imported_history_only');
  assert.match(analysis.message, /Imported records alone do not show a break/);
  assert.equal(analysis.lastImportedDate, '2026-11-01');
});

test('15+ day break becomes an ease-back, 41+ day break becomes a restart with distinct proposal bounds', () => {
  const ease = analyzeReturnToTraining(makeState({ lastDate: '2026-12-01' }), { today: TODAY }); // 22d
  assert.equal(ease.sufficient, true);
  assert.equal(ease.stage, 'ease-back');
  assert.equal(ease.breakDays, 22);
  assert.ok(ease.recommended.weightPct > 0 && ease.recommended.weightPct <= 10);
  assert.ok(ease.evidence.some((line) => /Last logged session/.test(line)));
  assert.match(ease.message, /nothing is rewritten automatically/i);

  const restart = analyzeReturnToTraining(makeState({ lastDate: '2026-11-05' }), { today: TODAY }); // 48d
  assert.equal(restart.stage, 'restart');
  assert.ok(restart.recommended.weightPct >= ease.recommended.weightPct);
  assert.ok(restart.breakDays >= 41);
  assert.equal(restart.choices.length, RETURN_CHOICES.length);
  assert.ok(restart.choices.every((choice) => choice.description.length > 0));
});

test('previous consistency affects the proposal; planned deload avoids double load reduction', () => {
  const occasional = analyzeReturnToTraining(makeState({ lastDate: '2026-11-05', sessionsBefore: 0 }), { today: TODAY });
  const consistent = analyzeReturnToTraining(makeState({ lastDate: '2026-11-05', sessionsBefore: 8 }), { today: TODAY });
  assert.equal(occasional.consistency.consistent, false);
  assert.equal(consistent.consistency.consistent, true);
  assert.ok(consistent.recommended.weightPct <= occasional.recommended.weightPct);
  assert.ok(consistent.recommended.setsReduction <= occasional.recommended.setsReduction);

  const deload = analyzeReturnToTraining(makeState({ lastDate: '2026-11-05', deloadWeek: true }), { today: TODAY });
  assert.equal(deload.alreadyDeload, true);
  assert.equal(deload.recommended.weightPct, 0, 'no double load reduction in a planned deload week');
  assert.ok(deload.evidence.some((line) => /planned deload week/.test(line)));
});

test('feedback adjusts the heuristic without medical claims, and manual overrides clamp safely', () => {
  const base = analyzeReturnToTraining(makeState({ lastDate: '2026-12-01' }), { today: TODAY, feedback: 'fresh' });
  const rusty = analyzeReturnToTraining(makeState({ lastDate: '2026-12-01' }), { today: TODAY, feedback: 'rusty' });
  assert.ok(base.recommended.weightPct <= rusty.recommended.weightPct);
  assert.ok(rusty.recommended.setsReduction >= base.recommended.setsReduction);
  const manual = analyzeReturnToTraining(makeState({ lastDate: '2026-12-01' }), {
    today: TODAY, manualWeightPct: 999, manualSetsReduction: 99,
  });
  assert.equal(manual.recommended.weightPct, 30, 'manual weight reduction clamps to 30%');
  assert.equal(manual.recommended.setsReduction, 4, 'manual set reduction clamps to 4');
  assert.doesNotMatch(JSON.stringify(rusty), /diagnos|illness|injured/i);
});

test('new exercise and changed equipment get their own baseline notes', () => {
  const state = makeState({ lastDate: '2026-12-01' });
  // Today (Wed) is the next upcoming session. Add an untrained lift there and
  // record the deadlift last on a different gym profile.
  state.customPrograms[0].days.wed.lifts.push('Face Pull');
  state.weeks['4'].lifts.wed['Face Pull'] = [{ w: '', r: '', c: false }];
  state.weeks['hist_equip'] = {
    activationId: 'act_ret', programId: 'p_return', dates: { wed: '2026-11-25' },
    lifts: { wed: { 'Conventional Deadlift': [{ w: '100', r: '5', c: true, equipmentProfileId: 'eqp_hotel' }] } },
    liftMeta: { wed: {} },
  };
  const analysis = analyzeReturnToTraining(state, { today: TODAY });
  const facePull = analysis.exercises.find((entry) => entry.name === 'Face Pull');
  assert.ok(facePull);
  assert.equal(facePull.newExercise, true);
  assert.match(facePull.note, /New exercise|conservative starting load/i);
  const deadlift = analysis.exercises.find((entry) => entry.name === 'Conventional Deadlift');
  assert.equal(deadlift.equipmentChanged, true);
  assert.match(deadlift.note, /Different equipment/);
  assert.ok(analysis.evidence.some((line) => /own baseline/.test(line)));
});

test('allowing the user to decline/resume unchanged leaves the plan and weeks untouched', () => {
  const state = makeState({ lastDate: '2026-12-01' });
  const analysis = analyzeReturnToTraining(state, { today: TODAY });
  const before = JSON.stringify(state.weeks);
  const result = applyReturnChoice(state, analysis, 'resume', { today: TODAY });
  assert.equal(result.ok, true);
  assert.equal(state.returnPlan, undefined);
  assert.equal(JSON.stringify(state.weeks), before);
  assert.equal(hasReturnAdjustment(state), false);
});

test('reducing weight/sets applies only to the next unstarted session, keeps completed work, and Undo restores it', () => {
  const state = makeState({ lastDate: '2026-12-01', sessionsBefore: 4 });
  const analysis = analyzeReturnToTraining(state, { today: TODAY });
  assert.ok(analysis.recommended.weightPct > 0);
  // Next upcoming session is Wednesday; put a completed set on Friday to prove
  // other completed work is preserved while Wednesday is trimmed.
  state.weeks['4'].lifts.fri['Barbell Row'][0].c = true;
  state.weeks['4'].lifts.fri['Barbell Row'][0].w = '55';
  const weekBefore = JSON.stringify(state.weeks['4']);
  const result = applyReturnChoice(state, analysis, 'reduce-weight', { today: TODAY, manualWeightPct: 12, manualSetsReduction: 1 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(result.applied.weightPct > 0);
  assert.ok(state.returnPlan);
  assert.equal(state.returnPlan.mode, 'reduce-weight');
  assert.equal(state.returnPlan.sessionDay, 'wed');
  assert.equal(returnWeightReductionPct(state, '4', 'wed'), state.returnPlan.weightReductionPct);
  assert.equal(returnWeightReductionPct(state, '4', 'mon'), 0, 'only the chosen next session gets the adjustment');
  assert.equal(applyReturnWeightReduction(state, '4', 'wed', 100), Math.floor(100 * (1 - state.returnPlan.weightReductionPct / 100) * 2) / 2);
  // Completed work on another day is preserved; Wednesday's rows trimmed but
  // never below one.
  const deadlift = state.weeks['4'].lifts.wed['Conventional Deadlift'];
  assert.ok(deadlift.length >= 1 && deadlift.length <= 3);
  assert.ok(state.weeks['4'].lifts.fri['Barbell Row'].some((set) => set.c === true && set.w === '55'));
  // Nothing outside the session's scaffold changed (program untouched, history untouched).
  assert.equal(JSON.stringify(state.customPrograms[0].days.mon.lifts), JSON.stringify(['Back Squat', 'Barbell Bench Press']));
  assert.equal(state.weeks['1'].lifts.mon['Back Squat'][0].w, '80');
  assert.ok(returnPlanLabel(state).length > 0);
  // Undo restores exact day scaffold and plan.
  assert.equal(undoReturnChoice(state, result.snapshot), true);
  assert.equal(JSON.stringify(state.weeks['4']), weekBefore);
  assert.equal(state.returnPlan, undefined);
  assert.equal(hasReturnAdjustment(state), false);
});

test('lighter return session selects the lightest upcoming session', () => {
  const state = makeState({ lastDate: '2026-12-01', sessionsBefore: 2 });
  const analysis = analyzeReturnToTraining(state, { today: TODAY });
  assert.ok(analysis.recommended.lighterSessionDay);
  const result = applyReturnChoice(state, analysis, 'lighter-session', { today: TODAY });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.target.day, analysis.recommended.lighterSessionDay);
  assert.equal(state.returnPlan.mode, 'lighter-session');
});

test('repeat current week re-anchors only the calendar week, preserving logged history and supporting undo', () => {
  const state = makeState({ lastDate: '2026-12-01' });
  const analysis = analyzeReturnToTraining(state, { today: TODAY });
  state.weekStartedAt = '2026-12-14';
  const beforeHistory = JSON.stringify(Object.fromEntries(Object.entries(state.weeks).filter(([key]) => key !== '4')));
  const result = applyReturnChoice(state, analysis, 'repeat-week', { today: TODAY, now: new Date('2026-12-23T09:00:00Z') });
  assert.equal(result.ok, true, result.reason);
  assert.equal(state.currentWeek, '4', 'the programme week number is unchanged');
  assert.equal(state.weekStartedAt, '2026-12-21', 'calendar anchor moves to this Monday');
  assert.ok(Array.isArray(state.weekRepeats) && state.weekRepeats.some((entry) => entry.week === 4));
  assert.equal(JSON.stringify(Object.fromEntries(Object.entries(state.weeks).filter(([key]) => key !== '4'))), beforeHistory, 'logged history unchanged');
  assert.equal(undoReturnChoice(state, result.snapshot), true);
  assert.equal(state.weekStartedAt, '2026-12-14');
});

test('clearing a pending return plan is safe and idempotent', () => {
  const state = makeState({ lastDate: '2026-12-01' });
  const analysis = analyzeReturnToTraining(state, { today: TODAY });
  applyReturnChoice(state, analysis, 'reduce-sets', { today: TODAY });
  assert.equal(hasReturnAdjustment(state), true);
  assert.equal(clearReturnPlan(state), true);
  assert.equal(state.returnPlan, undefined);
  assert.equal(clearReturnPlan(state), true);
});
