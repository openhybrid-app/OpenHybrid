// @ts-check
// M3 — Unified progression recommendation contract, policies, stages, guards,
// overrides, malformed inputs and historical immutability. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EQUIPMENT, PLATES, DEST_BASE, destSets, evaluateInput, makeOccurrence, makeSet,
} from './m1_fixtures.mjs';
import {
  NEXT_SESSION_RECOMMENDATION_SCHEMA, NEXT_SESSION_RECOMMENDATION_VERSION,
  buildNextSessionRecommendation, buildOverriddenRecommendation,
  validateNextSessionRecommendation, serializeRecommendation,
  buildStructuredExplanation, resolveRecommendationPolicy,
  recommendationPolicySummary, recommendationTargetSummary,
  recommendationIsActionable, recommendationIsHeld,
} from '../docs/design/advanced-programming-0.41/m3/src/recommendation.js';
import {
  createM3SessionSnapshot, buildDestinationBlocks, buildRecommendationInputs,
} from '../docs/design/advanced-programming-0.41/m3/src/plan-adapter.js';
import { newOverrideId, overrideState } from '../docs/design/advanced-programming-0.41/m1/src/prescription/identity.js';
import { createTrainingMaxRecord } from '../docs/design/advanced-programming-0.41/m1/src/progression/training-max.js';
import { buildM2Example } from '../docs/design/advanced-programming-0.41/m2/src/examples.js';

const anchorTargets = (rec) => rec.targets.filter((t) => t.isAnchor);
const firstTarget = (rec) => anchorTargets(rec)[0] || rec.targets[0];
const policy = (preset, extra = {}) => ({ preset, ...extra });
const withPolicy = (preset, extra = {}) => policy(preset, extra);

function historyWith(sets, load, date = '2026-12-18', overrides = {}) {
  return makeOccurrence({
    date, load, reps: sets.map((s) => s.reps ?? s.r ?? 0),
    sets: sets.map((s, i) => ({
      setId: `pxs_${i + 1}`, class: 'working', reps: s.reps ?? s.r, loadKg: s.loadKg ?? s.load ?? load,
      completed: true, ...s,
    })),
    ...overrides,
  });
}

function evalWith({
  sets = destSets(), history = [makeOccurrence()], policyValue = policy('double'),
  context = {}, equipment = EQUIPMENT, dest = {}, destOverrides = {},
} = {}) {
  return buildNextSessionRecommendation(evaluateInput({
    sets, history,
    policy: policyValue, context, equipment,
    destOverrides: { ...dest, ...destOverrides },
  }));
}

test('M3 recommendation envelope wraps the accepted evaluator deterministically with validation and structured explanation', () => {
  const input = evaluateInput();
  const snapshot = JSON.stringify(input);
  const rec = buildNextSessionRecommendation(input);
  assert.equal(JSON.stringify(input), snapshot, 'input is never mutated');
  assert.equal(rec.schema, NEXT_SESSION_RECOMMENDATION_SCHEMA);
  assert.equal(rec.version, NEXT_SESSION_RECOMMENDATION_VERSION);
  assert.equal(rec.action, 'increase-reps');
  assert.equal(rec.status, 'actionable');
  assert.equal(rec.rule, 'double/rep-increase');
  assert.match(rec.recommendationId, /^rec_[a-z0-9]+$/);
  assert.equal(rec.targets.length, 4);
  for (const target of anchorTargets(rec)) {
    assert.equal(target.loadKg, 105);
    assert.equal(target.reps, 5);
  }
  assert.deepEqual(validateNextSessionRecommendation(rec), { ok: true, errors: [] });
  assert.equal(validateNextSessionRecommendation({ ...rec, action: 'explode' }).ok, false);
  assert.equal(validateNextSessionRecommendation({ ...rec, version: 2 }).ok, false);
  assert.equal(validateNextSessionRecommendation({ ...rec, recommendationId: 'bad' }).ok, false);
  assert.throws(() => serializeRecommendation({ ...rec, schema: 'wrong' }));
  const serialized = serializeRecommendation(rec);
  assert.equal(typeof serialized, 'string');
  assert.equal(serialized, serializeRecommendation(buildNextSessionRecommendation(input)), 'canonical serialization deterministic');
  const again = buildNextSessionRecommendation(evaluateInput());
  assert.equal(again.recommendationId, rec.recommendationId);
  assert.deepEqual(again, rec);
  assert.equal(recommendationIsActionable(rec), true);
  assert.equal(recommendationIsHeld(rec), false);
  assert.match(recommendationPolicySummary(rec), /Double progression/);
  assert.equal(recommendationTargetSummary(firstTarget(rec)), '105 kg × 5 reps');

  const structured = rec.explanationStructured;
  assert.deepEqual(structured, buildStructuredExplanation(rec));
  assert.equal(structured.result.action, 'increase-reps');
  assert.equal(structured.policy.preset, 'double');
  assert.equal(structured.lastTime.sessionDate, '2026-12-18');
  assert.equal(structured.target.length, 4);
  assert.equal(structured.target[0].summary, '105 kg × 5 reps');
  assert.ok(structured.lines.length > 0);
  assert.equal(structured.override, null);
});

test('M3 policy resolution preserves whole-policy precedence and source labels', () => {
  const resolved = resolveRecommendationPolicy({
    explicitPolicy: policy('manual'),
    setPolicy: policy('linear'),
    blockPolicy: policy('rep'),
    programPolicy: policy('double'),
    exercisePolicy: policy('autoregulated'),
    globalPolicy: policy('triple'),
  });
  assert.equal(resolved.policy.preset, 'manual');
  assert.equal(resolved.source, 'explicit');
  assert.equal(resolved.chain[0].source, 'explicit');
  assert.equal(resolved.sourceLabel, 'Explicit policy override');

  const invalidExplicit = resolveRecommendationPolicy({
    explicitPolicy: { preset: 'not-a-preset' },
    programPolicy: { preset: 'double', useGoalBuffer: false },
  });
  assert.equal(invalidExplicit.source, 'program');
  assert.equal(invalidExplicit.policy.preset, 'double');
  assert.equal(invalidExplicit.policy.useGoalBuffer, false);
  const fromBlock = resolveRecommendationPolicy({ blockPolicy: policy('autoregulated'), globalPolicy: policy('manual') });
  assert.equal(fromBlock.source, 'block');
  assert.equal(fromBlock.policy.preset, 'autoregulated');

  const programPolicyInput = evaluateInput();
  delete programPolicyInput.destination.policy;
  programPolicyInput.destination.programPolicy = { preset: 'double' };
  programPolicyInput.context = { globalProgression: { preset: 'manual' } };
  const rec = buildNextSessionRecommendation(programPolicyInput);
  assert.equal(rec.policy.source, 'program');
  assert.equal(rec.policy.preset, 'double');
  // Destination policy override wins as a whole policy.
  const overrideRec = evalWith({ policyValue: policy('manual') });
  assert.equal(overrideRec.action, 'maintain');
  assert.equal(overrideRec.status, 'held');
  assert.equal(firstTarget(overrideRec).loadKg, 105);
});

test('M3 all 15 policy methods produce deterministic canonical actions and targets', () => {
  // manual
  assert.equal(evalWith({ policyValue: policy('manual') }).action, 'maintain');
  // linear: all hit -> increase-weight; miss -> maintain
  const allHit = [5, 5, 5, 5].map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 105, completed: true }));
  const linearHit = evalWith({ history: [makeOccurrence({ sets: allHit })], policyValue: policy('linear') });
  assert.equal(linearHit.action, 'increase-weight');
  assert.equal(firstTarget(linearHit).loadKg, 107.5);
  assert.equal(evalWith({ policyValue: policy('linear') }).action, 'maintain');
  // rep
  const rep = evalWith({ history: [makeOccurrence({ sets: allHit })], policyValue: policy('rep') });
  assert.equal(rep.action, 'increase-reps');
  assert.equal(firstTarget(rep).reps, 6);
  // double
  assert.equal(evalWith().action, 'increase-reps');
  // triple default adds a set on first success
  const triple = evalWith({ history: [makeOccurrence({ sets: allHit })], policyValue: policy('triple'), context: { successStreak: 0 } });
  assert.equal(triple.action, 'add-set');
  assert.equal(triple.setCount, 5);
  // autoregulated easier effort with target RIR 1-1 -> load increase
  const easySets = allHit.map((s) => ({ ...s, rir: 2 }));
  const auto = evalWith({
    history: [makeOccurrence({ sets: easySets })],
    policyValue: policy('autoregulated'),
    destOverrides: { setEffortTarget: { rirMin: 1, rirMax: 1 } },
  });
  assert.equal(auto.action, 'increase-weight');
  // autoregulated hard/unrated does not increase
  const autoHard = evalWith({
    history: [makeOccurrence({ sets: allHit.map((s) => ({ ...s, rir: 0 })) })],
    policyValue: policy('autoregulated'),
  });
  assert.equal(autoHard.action, 'maintain');
  // percentage / training-max
  const pct = evalWith({ history: [makeOccurrence({ sets: allHit })], policyValue: policy('percentage') });
  assert.equal(pct.action, 'increase-weight');
  assert.equal(firstTarget(pct).loadKg, 107.5);
  const tm = evalWith({
    history: [makeOccurrence({ sets: allHit })],
    policyValue: policy('training-max', { loadRule: { mode: 'trainingMaxCycle', stepKg: 2.5 } }),
    context: { trainingMaxValueKg: 120, trainingMaxId: 'tm_0_m3' },
  });
  assert.equal(tm.action, 'increase-weight');
  assert.equal(tm.trainingMaxPreview.nextValueKg, 122.5);
  // top-set-backoff convenience preset advances top anchor when all hit
  const topSets = destSets([{ class: 'top', loadKg: 105 }, { class: 'backoff', loadKg: 90 }, { class: 'backoff', loadKg: 90 }]);
  const topHist = makeOccurrence({ sets: [
    { setId: 'pxs_1', class: 'top', reps: 5, loadKg: 105, completed: true },
    { setId: 'pxs_2', class: 'backoff', reps: 5, loadKg: 90, completed: true },
    { setId: 'pxs_3', class: 'backoff', reps: 5, loadKg: 90, completed: true },
  ] });
  const top = evalWith({ sets: topSets, history: [topHist], policyValue: policy('top-set-backoff') });
  assert.equal(top.action, 'increase-weight');
  assert.equal(firstTarget(top).loadKg, 107.5);
  // volume-accumulation add-set after configured successes
  const vol = evalWith({
    history: [makeOccurrence({ sets: allHit })],
    policyValue: policy('volume-accumulation', { volumeRule: { mode: 'addSet', everyNSuccesses: 2, maxSets: 8 } }),
    context: { successStreak: 1 },
  });
  assert.equal(vol.action, 'add-set');
  assert.equal(vol.setCount, 5);
  // time
  const timeSets = destSets(Array.from({ length: 3 }, () => ({ shape: 'time', durationSec: 30, reps: null, loadKg: null, loadMode: 'bodyweight', class: 'working' })));
  const timeHist = makeOccurrence({ dest: { targetSignature: 'hold', conventionKey: 'bodyweight' }, sets: [1, 2, 3].map((i) => ({ setId: `pxs_${i}`, class: 'working', shape: 'time', durationSec: 30, completed: true, loadMode: 'bodyweight' })) });
  const time = evalWith({ sets: timeSets, history: [timeHist], policyValue: policy('time'), destOverrides: { conventionKey: 'bodyweight', targetSignature: 'hold' } });
  assert.equal(time.action, 'increase-duration');
  assert.equal(firstTarget(time).durationSec, 35);
  // distance
  const distSets = destSets(Array.from({ length: 3 }, () => ({ shape: 'distance', distanceM: 40, reps: null, loadKg: 20, class: 'working' })));
  const distHist = makeOccurrence({ dest: { targetSignature: 'carry', conventionKey: 'weighted|standard|weighted' }, sets: [1, 2, 3].map((i) => ({ setId: `pxs_${i}`, class: 'working', shape: 'distance', distanceM: 40, loadKg: 20, completed: true })) });
  const dist = evalWith({ sets: distSets, history: [distHist], policyValue: policy('distance'), destOverrides: { targetSignature: 'carry', conventionKey: 'weighted|standard|weighted' } });
  assert.equal(dist.action, 'increase-distance');
  assert.equal(firstTarget(dist).distanceM, 42);
  // bodyweight
  const bwSets = destSets(Array.from({ length: 3 }, () => ({ exerciseId: 'pull_up', loadMode: 'bodyweight', loadKg: null, reps: { kind: 'range', min: 8, max: 10 } })));
  const bwHist = makeOccurrence({ sets: [1, 2, 3].map((i) => ({ setId: `pxs_${i}`, class: 'working', reps: 10, completed: true, loadMode: 'bodyweight' })), dest: { exerciseId: 'pull_up', targetSignature: 'pullup', conventionKey: 'bodyweight' } });
  const bw = evalWith({ sets: bwSets, history: [bwHist], policyValue: policy('bodyweight'), destOverrides: { exerciseId: 'pull_up', targetSignature: 'pullup', conventionKey: 'bodyweight', loadMode: 'bodyweight' } });
  assert.equal(bw.action, 'increase-reps');
  assert.equal(firstTarget(bw).reps, 11);
  // weighted calisthenics total-load-ratio
  const wcSets = destSets([{ exerciseId: 'weighted_pull_up', loadMode: 'addedLoad', loadKg: 10, reps: { kind: 'fixed', reps: 5 } }]);
  const wcHist = makeOccurrence({ load: 10, reps: [5], sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 10, completed: true, loadMode: 'addedLoad' }], dest: { exerciseId: 'weighted_pull_up', targetSignature: 'wp', conventionKey: 'addedLoad' } });
  const wc = evalWith({
    sets: wcSets, history: [wcHist],
    policyValue: policy('weighted-calisthenics', { loadRule: { stepKg: 2.5 }, guards: { stepGuard: 'total-load-ratio' } }),
    destOverrides: { exerciseId: 'weighted_pull_up', targetSignature: 'wp', conventionKey: 'addedLoad', loadMode: 'addedLoad' },
    equipment: { ...EQUIPMENT, loadMode: 'addedLoad', ladder: [0, 2.5, 5, 7.5, 10, 12.5, 15], bodyweightKg: 80, stepGuard: 'total-load-ratio' },
  });
  assert.equal(wc.action, 'increase-weight');
  assert.equal(firstTarget(wc).loadKg, 12.5);
  // assisted
  const asSets = destSets([{ exerciseId: 'assisted_pull_up', loadMode: 'assisted', loadKg: null, assistKg: 20, reps: { kind: 'fixed', reps: 8 } }]);
  const asHist = makeOccurrence({ load: null, reps: [8], sets: [{ setId: 'pxs_1', class: 'working', reps: 8, assistKg: 20, completed: true, loadMode: 'assisted' }], dest: { exerciseId: 'assisted_pull_up', targetSignature: 'assist', conventionKey: 'assisted' } });
  const assisted = evalWith({ sets: asSets, history: [asHist], policyValue: policy('assisted', { loadRule: { stepKg: 2.5 } }), destOverrides: { exerciseId: 'assisted_pull_up', targetSignature: 'assist', conventionKey: 'assisted', loadMode: 'assisted' } });
  assert.equal(assisted.action, 'reduce-assistance');
  assert.equal(firstTarget(assisted).assistKg, 17.5);
});

test('M3 stage D guards: incomplete, deload, return stages, stall, recovery and hard effort with precedence', () => {
  // Incomplete latest blocks even older complete evidence.
  const incomplete = buildNextSessionRecommendation(evaluateInput({ history: [makeOccurrence({ complete: false })] }));
  assert.equal(incomplete.action, 'maintain');
  assert.match(incomplete.warnings.join(' '), /incomplete-latest/);

  // Deload wins over return/stall/recovery/hard.
  const deload = evalWith({
    context: { deload: true, recoverySignal: 'high', lastCleanTrainingDate: '2026-10-01' },
    history: [makeOccurrence({ sets: destSets().map((s, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 5, loadKg: 105, completed: true, rir: 0 })) })],
  });
  assert.equal(deload.action, 'deload');
  assert.equal(deload.status, 'held');
  assert.equal(deload.adjustments.find((a) => a.type === 'deload').applied, true);
  assert.equal(deload.adjustments.find((a) => a.type === 'recovery-hold').applied, false);

  // Return ease-back 15-41 days; restart >=42 requires starting load.
  const ease = evalWith({ history: [makeOccurrence({ date: '2026-11-25', sets: destSets().map((s, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 5, loadKg: 105, completed: true })) })] });
  assert.equal(ease.evidence.returnDays, 25);
  assert.equal(ease.action, 'resume');
  assert.equal(ease.status, 'held');
  assert.equal(firstTarget(ease).loadKg, 105);
  const restart = evalWith({ history: [makeOccurrence({ date: '2026-11-01', sets: destSets().map((s, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 5, loadKg: 105, completed: true })) })] });
  assert.equal(restart.evidence.returnStage, 'restart');
  assert.equal(restart.action, 'resume');
  assert.equal(restart.status, 'needs-input');
  assert.equal(firstTarget(restart).loadKg, null);
  assert.equal(restart.equipmentVerified, false);

  // Repeated stall unrated -> reduce-volume; hard/recovery -> reduce-weight when feasible.
  const missDates = ['2026-12-04', '2026-12-11', '2026-12-18'];
  const missHistory = missDates.map((date, index) => makeOccurrence({ id: `ses_miss_${index}`, date, reps: [5, 4, 4, 4], load: 105 }));
  const stalled = evalWith({ history: missHistory, policyValue: policy('double'), destOverrides: { destinationDate: '2026-12-20' } });
  assert.equal(stalled.evidence.stall.stalled, true);
  assert.equal(stalled.action, 'reduce-volume');
  assert.equal(stalled.setCount, 3);
  assert.equal(firstTarget(stalled).loadKg, 105);
  const hardHistory = missDates.map((date, index) => makeOccurrence({
    id: `ses_hard_${index}`, date, reps: [5, 4, 4, 4], load: 105,
    sets: [5, 4, 4, 4].map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 105, completed: true, ...(date === '2026-12-18' ? { rir: 0 } : {}) })),
  }));
  const stallHard = evalWith({ history: hardHistory });
  assert.equal(stallHard.action, 'reduce-weight');
  assert.ok(firstTarget(stallHard).loadKg < 105);

  // Recovery holds an otherwise automatic increase.
  const allHit = destSets().map((s, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 5, loadKg: 105, completed: true }));
  const recovery = evalWith({ history: [makeOccurrence({ sets: allHit })], context: { recoverySignal: 'high' } });
  assert.equal(recovery.action, 'maintain');
  assert.equal(recovery.status, 'held');
  assert.equal(recovery.adjustments.find((a) => a.type === 'recovery-hold').applied, true);
  assert.equal(firstTarget(recovery).loadKg, 105);

  // Hard effort/failure holds otherwise automatic increase.
  const hard = evalWith({ history: [makeOccurrence({ sets: allHit.map((s, i) => ({ ...s, rir: 0 })) })] });
  assert.equal(hard.action, 'maintain');
  assert.equal(hard.status, 'held');
  assert.equal(hard.adjustments.find((a) => a.type === 'hard-effort').applied, true);
  assert.equal(firstTarget(hard).loadKg, 105);
});

test('M3 equipment feasibility, owned ladders, plate rounding, total-load ratio and caps', () => {
  const ladder = [10, 15, 20, 22.5, 25, 27.5, 30];
  const sets = destSets([{ reps: 8, loadKg: 25 }, { reps: 8, loadKg: 25 }, { reps: 8, loadKg: 25 }]);
  const hist = makeOccurrence({ reps: [8, 8, 8], load: 25, dest: { targetSignature: 'db', conventionKey: 'weighted' } });
  const absolute = evalWith({
    sets, history: [hist], destOverrides: { targetSignature: 'db', conventionKey: 'weighted' },
    equipment: { ...EQUIPMENT, ladder, stepGuard: 'absolute' },
  });
  assert.equal(absolute.action, 'increase-weight');
  assert.equal(firstTarget(absolute).loadKg, 27.5);
  assert.equal(absolute.equipment.rule, 'owned-ladder');
  assert.equal(absolute.equipment.requestedKg, 27.5);
  assert.equal(absolute.equipment.appliedKg, 27.5);

  const sets20 = destSets([{ reps: 8, loadKg: 20 }, { reps: 8, loadKg: 20 }, { reps: 8, loadKg: 20 }]);
  const hist20 = makeOccurrence({ reps: [8, 8, 8], load: 20, dest: { targetSignature: 'db', conventionKey: 'weighted' } });
  const blocked = evalWith({
    sets: sets20, history: [hist20], destOverrides: { targetSignature: 'db', conventionKey: 'weighted' },
    equipment: { ...EQUIPMENT, ladder, stepGuard: 'legacy-ratio' },
  });
  assert.equal(blocked.action, 'maintain');
  assert.equal(blocked.status, 'held');
  assert.equal(firstTarget(blocked).loadKg, 20);
  assert.ok(blocked.warnings.some((w) => w.includes('equipment-step-guard')));

  const cap = evalWith({
    sets: destSets([{ reps: 8, loadKg: 30 }, { reps: 8, loadKg: 30 }, { reps: 8, loadKg: 30 }]),
    history: [makeOccurrence({ reps: [8, 8, 8], load: 30, dest: { targetSignature: 'db', conventionKey: 'weighted' } })],
    destOverrides: { targetSignature: 'db', conventionKey: 'weighted' },
    equipment: { ...EQUIPMENT, ladder, stepGuard: 'absolute' },
  });
  assert.equal(cap.action, 'maintain');
  assert.ok(cap.warnings.some((w) => w.includes('equipment-cap')));
  assert.equal(firstTarget(cap).requestedLoadKg, 32.5);
  assert.equal(firstTarget(cap).loadKg, 30);
});

test('M3 overrides preserve complete original recommendation, validate scope/compatibility and reject invalid overrides', () => {
  const baseInput = evaluateInput();
  const base = buildNextSessionRecommendation(baseInput);
  const override = {
    overrideId: newOverrideId({ suffix: 'm3ov', timestamp: 0 }),
    sessionOccurrenceId: 'ses_next',
    scope: 'session',
    target: { weightKg: 110, reps: 5 },
    createdAt: '2026-12-20T08:00:00.000Z',
  };
  const overridden = buildOverriddenRecommendation(baseInput, override);
  assert.equal(overridden.action, 'manual-selection');
  assert.equal(overridden.status, 'actionable');
  assert.equal(overridden.override.scope, 'session');
  assert.equal(overridden.original.action, base.action);
  assert.equal(overridden.original.targets[0].loadKg, base.targets[0].loadKg);
  assert.equal(overridden.original.rule, base.rule);
  for (const target of anchorTargets(overridden)) {
    assert.equal(target.loadKg, 110);
    assert.equal(target.reps, 5);
  }
  assert.equal(overridden.explanationStructured.override.target.weightKg, 110);
  assert.ok(overridden.explanation.some((line) => /Your override/.test(line)));

  // Rejected override leaves automatic recommendation untouched except warning.
  const invalidCases = [
    { ...override, sessionOccurrenceId: 'ses_other' },
    { ...override, scope: 'forever' },
    { ...override, target: { weightKg: 110, reps: 5, durationSec: 30 } },
    { ...override, target: { weightKg: -1 } },
    { ...override, target: {} },
    { ...override, expiresAt: '2026-12-19T00:00:00.000Z' },
  ];
  for (const invalid of invalidCases) {
    const result = buildOverriddenRecommendation(baseInput, invalid);
    assert.equal(result.action, base.action, JSON.stringify(invalid));
    assert.equal(result.status, base.status);
    assert.deepEqual(result.targets, base.targets);
    assert.equal(result.recommendationId, base.recommendationId);
    assert.ok(result.warnings.some((w) => w.startsWith('invalid-override-ignored:')));
    assert.equal(result.original, undefined);
  }
  const expiredState = overrideState(override, { sessionEnded: true, nowISO: '2026-12-20T09:00:00.000Z' });
  assert.equal(expiredState.active, false);

  // Explicit block/set override applies only to selected set, preserving others.
  const setTargetOverride = {
    ...override,
    setId: 'pxs_2',
    target: { weightKg: 110, reps: 5 },
  };
  const selected = buildOverriddenRecommendation(baseInput, setTargetOverride);
  assert.equal(selected.targets[0].loadKg, 105);
  assert.equal(selected.targets[1].loadKg, 110);
});

test('M3 malformed inputs fail closed deterministically, never mutate input and never fabricate targets', () => {
  const cases = [
    null, {}, { sessionOccurrenceId: 'bad', destinationDate: '2026-12-20' },
    evaluateInput({ destinationDate: 'not-a-date' }),
    evaluateInput({ sessionOccurrenceId: 'ses_next', sets: [] }),
    evaluateInput({ sets: destSets([{ reps: { kind: 'legacy', text: 'AMRAP-ish' }, setId: 'pxs_1' }]), destOverrides: { sets: [makeSet({ setId: 'pxs_1', reps: { kind: 'legacy', text: 'AMRAP-ish' } })] } }),
  ];
  for (const input of cases) {
    let snapshot = null;
    try { snapshot = JSON.stringify(input); } catch { snapshot = null; }
    const rec = buildNextSessionRecommendation(input);
    assert.ok(['insufficient-evidence', 'maintain'].includes(rec.action));
    assert.ok(['needs-input', 'unavailable', 'held'].includes(rec.status));
    assert.ok(Array.isArray(rec.warnings));
    if (snapshot != null) assert.equal(JSON.stringify(input), snapshot, 'malformed input not mutated');
    const again = buildNextSessionRecommendation(input);
    assert.equal(again.recommendationId, rec.recommendationId);
    assert.deepEqual(again, rec);
  }
  // Missing training max on resolved set is an honest needs-input, no 0 kg fallback.
  const tmMissing = buildNextSessionRecommendation(evaluateInput({
    sets: destSets([{ load: { kind: 'trainingMaxPercent', percent: 87.5 }, loadMode: 'weighted', loadKg: null, resolved: { status: 'needs-training-max' } }]),
    history: [],
  }));
  assert.equal(tmMissing.action, 'insufficient-evidence');
  assert.equal(tmMissing.status, 'needs-input');
  assert.equal(tmMissing.rule, 'needs-training-max');
  assert.ok(tmMissing.warnings.includes('needs-training-max'));
});

test('M3 plan adapter resolves canonical M2 plans, training maxes, deload rules and frozen snapshots', () => {
  const percentage = buildM2Example('percentage-block');
  const early = buildDestinationBlocks({
    program: percentage.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    sessionOccurrenceId: 'ses_m3_plan1', trainingMaxes: percentage.trainingMaxes,
    equipment: percentage.equipment, context: percentage.context,
  });
  assert.equal(early.ok, true);
  assert.equal(early.destinations.length, 1);
  assert.equal(early.destinations[0].sets[0].loadKg, 105, '87.5% of 120 kg training max resolves to 105');
  assert.equal(early.destinations[0].sets[1].loadKg, 90, 'back-off % of top resolves after rounding');
  assert.equal(early.destinations[0].sets[1].class, 'backoff');

  // New dated TM record supersedes old record and changes percentage loads.
  const records = [
    ...percentage.trainingMaxes,
    createTrainingMaxRecord({
      trainingMaxId: 'tm_0_bench130', exerciseId: 'barbell_bench_press', setupId: null,
      equipmentProfileId: 'gym_a', programId: null, valueKg: 130, effectiveDate: '2026-12-25',
      source: 'manual', createdAt: '2026-12-24T08:00:00.000Z',
    }, { idFactory: () => 'tm_0_bench130', nowISO: '2026-12-24T08:00:00.000Z' }),
  ];
  assert.ok(records.every(Boolean));
  const later = buildDestinationBlocks({
    program: percentage.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-26',
    sessionOccurrenceId: 'ses_m3_plan2', trainingMaxes: records,
    equipment: percentage.equipment, context: percentage.context,
  });
  assert.equal(later.ok, true);
  assert.equal(later.destinations[0].sets[0].loadKg, 112.5, '87.5% of 130 = 113.75 ties 112.5/115; nearest rule chooses lower');
  assert.notEqual(later.destinations[0].sets[0].loadKg, early.destinations[0].sets[0].loadKg);

  // Deload rule reduces working sets/load through resolution and sets deload guard context.
  const bench = buildM2Example('bench-top-backoff');
  const planWithDeload = {
    ...bench.program,
    prescriptionPlan: {
      ...bench.program.prescriptionPlan,
      deloadRule: { volumeReduce: 'halve', loadReduce: 'percent', loadPercent: 10, durationWeeks: 1, autoApply: false },
    },
  };
  const deloadBuilt = buildDestinationBlocks({
    program: planWithDeload, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    sessionOccurrenceId: 'ses_m3_deload', trainingMaxes: bench.trainingMaxes,
    equipment: bench.equipment, context: { ...bench.context, deload: true },
  });
  assert.equal(deloadBuilt.ok, true);
  assert.equal(deloadBuilt.context.deload, true);
  assert.equal(deloadBuilt.resolution.deloadApplied, true);
  assert.equal(deloadBuilt.destinations[0].sets.length, 2, 'halved 4 sets -> 2 sets with floor');
  assert.ok(deloadBuilt.destinations[0].sets[0].loadKg < 105, 'deload load percentage applied');

  // Frozen snapshot is immutable after later program/TM edits.
  const snap = createM3SessionSnapshot({
    sessionOccurrenceId: 'ses_m3_snap', programId: 'prog_1', activationId: 'act_1',
    program: percentage.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    capturedAt: '2026-12-20T08:00:00.000Z', trainingMaxes: percentage.trainingMaxes,
    equipment: percentage.equipment, context: percentage.context,
  });
  const snapJson = JSON.stringify(snap);
  assert.equal(Object.isFrozen(snap), true);
  percentage.program.prescriptionPlan.days.mon[0].sets[0].load.percent = 10;
  assert.equal(JSON.stringify(snap), snapJson, 'snapshot unchanged by source plan edit');
  assert.equal(snap.blocks[0].sets[0].resolved.loadKg, 105);
});
