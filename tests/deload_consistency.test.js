// =============================================================================
// PHASE 4B — ONE DELOAD TRUTH (D-10 / E5 / E5b)
//
// resolveProgramPhase is the single phase/deload owner (label, explicit flag,
// applied deload, custom classifier); conditional "Deload if…" rules are never
// this week's intent. Progression, stall list, strength insight, Hybrid Score,
// risk copy, recommendation, card, briefing and coach answers agree.
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAYS, buildSurfaces, completedSet, dateForOffset, fullWeekProgram, makeState, planDay,
  restDay, todayISO, weekdayKey, weekStartFor,
} from './helpers/phase4b-fixtures.js';
import { resolveProgramPhase, classifyPhase, isDeloadLabel } from '../js/programs/phase.js';
import { isDeloadModifier as modifierIsDeload } from '../js/schema.js';
import { isDeloadWeek as scoreIsDeload } from '../js/brain/hybrid-score/config.js';
import { isDeloadWeek as insightIsDeload } from '../js/home/strength-insight.js';
import { buildStallList } from '../js/analytics/stall-list.js';
import { selectCoachingAction } from '../js/home/strength-insight.js';
import { initEngine, computeDiagnosticForLift, resolveNextProgressionSlot } from '../js/engine.js';
import { evaluateAdaptiveProgression } from '../js/workout/adaptive-progression.js';
import { assessOvertrainingRisk } from '../js/brain/risk.js';
import { resolveDayDisposition } from '../js/brain/day-verdict.js';
import { resolveEffectiveDay } from '../js/coaching/effective-day.js';

const TODAY = todayISO();
const TODAY_DAY = weekdayKey(TODAY);

function programWithWeekModifier(modifier, extraWeeks = {}) {
  const mods = {};
  for (let week = 1; week <= 8; week += 1) {
    mods[String(week)] = { sets: 3, reps: '8', intensityLabel: 'Build' };
  }
  if (modifier) mods['2'] = modifier;
  Object.assign(mods, extraWeeks);
  return fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods,
  });
}

test('canonical phase resolver identifies label/flag/applied/custom deloads and rejects conditional rules', () => {
  const deloadLabel = programWithWeekModifier({ sets: 2, reps: '8', intensityLabel: 'Deload week' });
  assert.equal(resolveProgramPhase(deloadLabel, 2).isDeload, true);
  assert.equal(resolveProgramPhase(deloadLabel, 2).kind, 'deload');
  assert.equal(resolveProgramPhase(deloadLabel, 2).source, 'program');

  const flagged = programWithWeekModifier({ sets: 2, reps: '8', intensityLabel: 'Recovery week', deload: true });
  assert.equal(resolveProgramPhase(flagged, 2).isDeload, true, 'flag + non-leading label is a deload');
  assert.equal(modifierIsDeload(flagged.weeklyVolModifiers['2']), true);

  const flaggedOnly = programWithWeekModifier({ sets: 2, reps: '8', intensityLabel: 'Working Sets', deload: true });
  assert.equal(resolveProgramPhase(flaggedOnly, 2).isDeload, true, 'explicit flag alone is a deload');
  assert.equal(modifierIsDeload(flaggedOnly.weeklyVolModifiers['2']), true);

  const custom = programWithWeekModifier({ sets: 2, reps: '8', intensityLabel: 'Reduced-load recovery week' });
  assert.equal(resolveProgramPhase(custom, 2).isDeload, true);
  assert.equal(isDeloadLabel('Reduced-load recovery week'), true);

  const applied = programWithWeekModifier(null);
  const appliedState = { currentWeek: '2', deloadApplied: '2' };
  const appliedPhase = resolveProgramPhase(applied, 2, appliedState);
  assert.equal(appliedPhase.isDeload, true);
  assert.equal(appliedPhase.source, 'applied');
  assert.match(appliedPhase.label, /Applied deload/);
  const appliedOtherWeek = resolveProgramPhase(applied, 3, appliedState);
  assert.equal(appliedOtherWeek.isDeload, false);
  assert.equal(resolveProgramPhase(applied, 2, { currentWeek: '2', deloadApplied: '3' }).isDeload, false);

  const conditional = programWithWeekModifier({ sets: 3, reps: '8', intensityLabel: 'Deload if stalling — reset 10%' });
  assert.equal(resolveProgramPhase(conditional, 2).isDeload, false);
  assert.equal(classifyPhase('Deload if stalling — reset 10%'), 'work');
  assert.equal(isDeloadLabel('Deload if stalling — reset 10%'), false);
  assert.equal(modifierIsDeload(conditional.weeklyVolModifiers['2']), false);

  // Other consumers of label truth agree with the canonical owner.
  assert.equal(insightIsDeload('Deload if stalling — reset 10%'), false);
  assert.equal(insightIsDeload('Deload week'), true);
  assert.equal(scoreIsDeload({ currentWeek: '2', deloadApplied: '2' }, 'Build'), true);
  assert.equal(scoreIsDeload({ currentWeek: '2' }, 'Deload if stalling — reset 10%'), false);
  assert.equal(scoreIsDeload({ currentWeek: '2' }, 'Deload week'), true);
});

function engineFixture(week2Modifier, { applied = null } = {}) {
  const mods = {};
  for (let week = 1; week <= 8; week += 1) {
    mods[String(week)] = { sets: 3, reps: '5–8', intensityLabel: 'Build' };
  }
  if (week2Modifier) mods['2'] = week2Modifier;
  const program = {
    id: 'p_deload', name: 'Deload Consistency Plan', totalWeeks: 8, progressionStyle: 'double',
    days: { mon: { title: 'Upper', desc: 'Bench Press (3x5–8).', lifts: ['Bench Press'], runs: 'Rest' } },
    weeklyVolModifiers: mods,
  };
  const state = {
    currentWeek: '2', activeProgramId: program.id, activeActivationId: 'act_d',
    deloadApplied: applied,
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, progressionStrategy: 'double',
      progressionGoal: 'strength', exercisePrefs: {},
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Gym', equipment: { barbell: true, rack: true, dumbbells: true, bench: true },
        plateSetup: { kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} } },
        dumbbells: { kg: [10, 15, 20, 22.5, 25], lb: [] },
      }],
      activeEquipmentProfileId: 'eqp_default',
    },
    weeks: {
      '1': {
        activationId: 'act_d', programId: program.id, dates: { mon: '2026-01-05' },
        sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Bench Press': [completedSet(60, 8), completedSet(60, 8), completedSet(60, 8)] } },
        liftMeta: { mon: {} }, runs: {}, runSessions: {},
      },
      '2': {
        activationId: 'act_d', programId: program.id, dates: { mon: '2026-01-12' },
        lifts: { mon: { 'Bench Press': [] } }, liftMeta: { mon: {} }, runs: {}, runSessions: {},
      },
    },
  };
  initEngine(() => state, () => DAYS);
  return { program, state };
}

test('E5/E5b: progression holds for every deload variant (flag/label/applied) and still trains the prescribed session', () => {
  const variants = [
    { name: 'leading label', modifier: { sets: 2, reps: '5–8', intensityLabel: 'Deload week' }, applied: null },
    { name: 'flag + non-leading label', modifier: { sets: 2, reps: '5–8', intensityLabel: 'Recovery week', deload: true }, applied: null },
    { name: 'flag-only label', modifier: { sets: 2, reps: '5–8', intensityLabel: 'Working Sets', deload: true }, applied: null },
    { name: 'applied deload on Build', modifier: { sets: 2, reps: '5–8', intensityLabel: 'Build' }, applied: '2' },
  ];
  for (const variant of variants) {
    const { program, state } = engineFixture(variant.modifier, { applied: variant.applied });
    assert.equal(resolveProgramPhase(program, 2, state).isDeload, true, variant.name);
    const diag = computeDiagnosticForLift('2', 'mon', 'Bench Press', 8, {
      program, target: { sets: 3, reps: '5–8' }, date: '2026-01-12', progressionStyle: 'double',
    });
    assert.equal(diag.progression, null, `${variant.name}: no load-up progression`);
    assert.match(diag.focusNote, /deload/i, `${variant.name}: focus note explains hold`);
    const nextSlot = resolveNextProgressionSlot(state, {
      weekKey: '2', day: 'mon', exerciseName: 'Bench Press', date: '2026-01-12',
      program, programId: program.id, activationId: 'act_d', unit: 'kg',
    });
    assert.equal(nextSlot, null, `${variant.name}: no next progression slot during deload`);
  }

  // Direct adaptive evaluator also holds when plannedDeload truth is passed.
  const adaptiveHold = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press',
    target: { sets: 3, reps: '8–10' },
    sets: [completedSet(20, 10), completedSet(20, 10), completedSet(20, 10)],
    strategy: 'double', goal: 'strength', unit: 'kg', incrementKg: 2.5,
    shape: 'reps', setupId: null, plannedDeload: true,
  });
  assert.equal(adaptiveHold.action, 'hold');
  assert.equal(adaptiveHold.outcome, 'planned-deload');

  // Conditional "Deload if…" does not trigger the guard.
  const conditional = engineFixture({ sets: 3, reps: '5–8', intensityLabel: 'Deload if stalling — reset 10%' });
  assert.equal(resolveProgramPhase(conditional.program, 2, conditional.state).isDeload, false);
  const conditionalDiag = computeDiagnosticForLift('2', 'mon', 'Bench Press', 8, {
    program: conditional.program, target: { sets: 3, reps: '5–8' }, date: '2026-01-12', progressionStyle: 'double',
  });
  assert.doesNotMatch(conditionalDiag.focusNote || '', /Planned deload week/i);

  // The deload prescription is still a real training session in EffectiveDay.
  const program = programWithWeekModifier({ sets: 2, reps: '8', intensityLabel: 'Deload week' });
  program.weekOverrides = undefined;
  const state = {
    ...makeState(program, { today: TODAY }).state,
    currentWeek: '2', weekStartedAt: weekStartFor(TODAY),
    weeks: {
      ...makeState(program, { today: TODAY }).state.weeks,
    },
  };
  // Build a week 2 state with deload modifier (makeState writes week 2 only).
  const week2 = {
    activationId: 'act_p4b', programId: program.id, dates: { [TODAY_DAY]: TODAY },
    lifts: { [TODAY_DAY]: { 'Bench Press': [{ c: false, w: '', r: '8' }, { c: false, w: '', r: '8' }] } },
    liftMeta: { [TODAY_DAY]: {} }, sessionStatus: {}, gymStats: {}, runs: {}, runSessions: {},
  };
  state.weeks = { ...state.weeks, '2': week2 };
  const effective = resolveEffectiveDay({ state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(effective.programmeContext.isDeload, true);
  assert.equal(effective.items.length, 1);
  assert.equal(effective.items[0].state, 'planned');
  assert.equal(effective.items[0].kind.hasGym, true);
  const disposition = resolveDayDisposition({
    state, program, effectiveDay: effective, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  assert.equal(disposition.mode, 'deload');
  assert.equal(disposition.progressionPolicy, 'hold-planned-deload');
  // An adapted/return session during deload keeps one primary hold policy and
  // does not stack automatic reductions.
  week2.sessionAdaptations = { [TODAY_DAY]: { setsTrimmed: 1 } };
  week2.returnAdjustments = { [TODAY_DAY]: { mode: 'reduce-weight', weightReductionPct: 10 } };
  const combo = resolveEffectiveDay({ state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(combo.items[0].fields.adapted, true);
  assert.equal(combo.items[0].fields.returnAdjusted, true);
  assert.equal(combo.programmeContext.isDeload, true);
  const comboDisp = resolveDayDisposition({
    state, program, effectiveDay: combo, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  assert.equal(comboDisp.mode, 'deload');
  assert.equal(comboDisp.progressionPolicy, 'hold-planned-deload');
  assert.equal(comboDisp.flags.isAdapted, true);
  assert.equal(comboDisp.flags.isReturnAdjusted, true);
  assert.match(comboDisp.advice, /no extra reduction is stacked/i);
  assert.doesNotMatch(comboDisp.advice, /push|primed/i);
});

test('stall list and strength insight use canonical deload truth; conditional rules do not suppress', () => {
  const baseProgram = {
    id: 'stall_p', name: 'Stall Plan', totalWeeks: 8,
    days: {
      wed: { title: 'Lower', lifts: ['Back Squat'], runs: 'Rest', desc: 'Back Squat (4x5)' },
      fri: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [
      String(i + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' },
    ])),
  };
  const miss = () => ({ w: '100', r: '4', tr: 5, c: true });
  const misses = [miss(), miss(), miss(), miss()];
  const state = {
    currentWeek: '4', activeProgramId: 'stall_p', activeActivationId: 'act_s',
    weekStartedAt: '2026-11-23T09:00:00+11:00',
    settings: { weightUnit: 'kg', equipmentProfiles: [] },
    activations: [{ id: 'act_s', programId: 'stall_p', startWeek: 1, status: 'active' }],
    weeks: {
      '1': { activationId: 'act_s', programId: 'stall_p', dates: { wed: '2026-11-04' }, sessionStatus: { wed: 'finished' }, lifts: { wed: { 'Back Squat': misses } }, liftMeta: { wed: {} }, gymStats: {}, runSessions: {} },
      '2': { activationId: 'act_s', programId: 'stall_p', dates: { wed: '2026-11-11' }, sessionStatus: { wed: 'finished' }, lifts: { wed: { 'Back Squat': misses } }, liftMeta: { wed: {} }, gymStats: {}, runSessions: {} },
      '3': { activationId: 'act_s', programId: 'stall_p', dates: { wed: '2026-11-18' }, sessionStatus: { wed: 'finished' }, lifts: { wed: { 'Back Squat': misses } }, liftMeta: { wed: {} }, gymStats: {}, runSessions: {} },
      '4': { activationId: 'act_s', programId: 'stall_p', dates: { wed: '2026-11-25' }, lifts: {}, sessionStatus: {}, liftMeta: { wed: {} }, gymStats: {}, runSessions: {} },
    },
  };
  initEngine(() => state, () => DAYS);
  const normal = buildStallList(state, baseProgram);
  assert.ok(normal.length >= 1, 'control: repeated misses are listed on a normal week');

  // Labelled deload
  const labelled = structuredClone(baseProgram);
  labelled.weeklyVolModifiers['4'] = { sets: 2, reps: 5, intensityLabel: 'Deload week' };
  assert.deepEqual(buildStallList(state, labelled), []);

  // Flag + non-leading label
  const flagged = structuredClone(baseProgram);
  flagged.weeklyVolModifiers['4'] = { sets: 2, reps: 5, intensityLabel: 'Recovery week', deload: true };
  assert.deepEqual(buildStallList(state, flagged), []);

  // Applied deload on a Working Sets label
  const appliedState = { ...state, deloadApplied: '4' };
  assert.deepEqual(buildStallList(appliedState, baseProgram), []);

  // Conditional rule does not suppress the normal list.
  const conditional = structuredClone(baseProgram);
  conditional.weeklyVolModifiers['4'] = { sets: 4, reps: 5, intensityLabel: 'Deload if stalling — reset 10%' };
  assert.equal(buildStallList(state, conditional).length, normal.length);

  // Strength-insight coaching action: canonical deload (label, flagged, applied)
  // beats return/missed/effort; conditional rule is not a deload.
  const insightProgram = {
    id: 'ins_p', name: 'Insight Plan', totalWeeks: 12, progressionStyle: 'linear',
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [
      String(i + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' },
    ])),
  };
  const insightState = {
    activeProgramId: 'ins_p', activeActivationId: 'act_i',
    activations: [{ id: 'act_i', programId: 'ins_p', startWeek: 1, status: 'active' }],
    currentWeek: '6', weekStartedAt: '2026-11-16', weeks: {},
    settings: { weightUnit: 'kg', progressionIncrement: 2.5, equipmentProfiles: [] },
    loadMetrics: { atl: 0, ctl: 0 }, hybridScore: { history: [], xp: 0 },
  };
  const destination = { date: '2026-11-20', day: 'fri', weekKey: '6', weekNumber: 6, activationId: 'act_i', programId: 'ins_p' };
  const select = (program, state = insightState) => selectCoachingAction(state, {
    program, destination, today: '2026-11-20', surface: 'home',
  });

  const labelDeload = structuredClone(insightProgram);
  labelDeload.weeklyVolModifiers['6'] = { sets: 2, reps: 5, intensityLabel: 'Deload week' };
  assert.equal(select(labelDeload).kind, 'deload');
  const flagDeload = structuredClone(insightProgram);
  flagDeload.weeklyVolModifiers['6'] = { sets: 2, reps: 5, intensityLabel: 'Recovery week', deload: true };
  assert.equal(select(flagDeload).kind, 'deload');
  assert.equal(select(insightProgram, { ...insightState, deloadApplied: '6' }).kind, 'deload');
  const conditionalProgram = structuredClone(insightProgram);
  conditionalProgram.weeklyVolModifiers['6'] = { sets: 4, reps: 5, intensityLabel: 'Deload if stalling — reset 10%' };
  assert.notEqual(select(conditionalProgram)?.kind, 'deload');
});

test('risk/recovery copy respects a planned deload without repeating a deload demand', () => {
  const baseModel = {
    load: { hasData: true, acwr: 1.6, tsb: -30 },
    ready: { hasData: true, score: 35, confidence: 'high' },
    baseline: { sufficient: true, status: 'established' },
  };
  const state = {
    currentWeek: '2', weeks: {},
    healthConnect: { sleep: [
      { date: dateForOffset(-2, TODAY), totalHours: 5.2 },
      { date: dateForOffset(-3, TODAY), totalHours: 5.4 },
      { date: dateForOffset(-4, TODAY), totalHours: 5.5 },
    ] },
  };
  const buildProgram = (label) => fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods: {
      '1': { sets: 3, reps: '8', intensityLabel: 'Build' },
      '2': label === 'Flagged'
        ? { sets: 2, reps: '8', intensityLabel: 'Recovery week', deload: true }
        : { sets: 2, reps: '8', intensityLabel: label },
    },
  });
  const normalRisk = assessOvertrainingRisk(baseModel, state, DAYS, {
    todayISO: TODAY, program: buildProgram('Build'),
  });
  assert.equal(normalRisk.level, 'high');
  assert.equal(normalRisk.deloadPlanned, false);
  assert.match(normalRisk.advice, /Consider a deload week/i);

  for (const label of ['Deload week', 'Flagged']) {
    const risk = assessOvertrainingRisk(baseModel, state, DAYS, {
      todayISO: TODAY, program: buildProgram(label),
    });
    assert.equal(risk.level, 'high', `${label} still reports high fatigue`);
    assert.equal(risk.deloadPlanned, true, `${label} is recognised as planned deload`);
    assert.match(risk.headline, /High fatigue — stay in recovery/);
    assert.doesNotMatch(risk.advice, /Consider a deload week/i, `${label}: no duplicate deload demand`);
    assert.match(risk.advice, /hold the reduced load|already/i);
  }
});

test('deload surfaces agree across recommendation, card, briefing, coach and disposition', () => {
  const program = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Deload Upper', ['Bench Press']) },
    mods: {
      '1': { sets: 2, reps: '8', intensityLabel: 'Deload week' },
    },
  });
  const made = makeState(program, { today: TODAY });
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  assert.equal(surfaces.effectiveDay.programmeContext.isDeload, true);
  assert.equal(surfaces.disposition.mode, 'deload');
  assert.equal(surfaces.model.rec.mode, 'deload');
  assert.equal(surfaces.card.state, 'ready');
  assert.equal(surfaces.briefing.disposition.mode, 'deload');
  assert.equal(surfaces.qa.intent, 'train-today');
  for (const text of [
    surfaces.rec.headline, surfaces.rec.advice, surfaces.card.guidance,
    surfaces.briefing.mission.text, surfaces.qa.answer,
  ]) {
    assert.doesNotMatch(text, /\bpush\b|primed|PR attempt|high-intensity/i);
  }
  assert.match(surfaces.briefing.mission.text, /keep it light/i);
  assert.match(surfaces.qa.answer, /Deload|keep it light/i);
  assert.equal(surfaces.disposition.progressionPolicy, 'hold-planned-deload');
});
