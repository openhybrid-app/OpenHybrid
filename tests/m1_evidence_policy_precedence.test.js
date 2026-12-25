import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateProgression } from '../docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js';
import {
  classifyOccurrence, buildComparableEvidence, resolveReturnStage, returnStageForDays,
  detectRepeatedStall,
} from '../docs/design/advanced-programming-0.41/m1/src/progression/evidence.js';
import { evaluateEffort, normalizeEffortReading } from '../docs/design/advanced-programming-0.41/m1/src/progression/effort.js';
import {
  normalizeProgressionPolicy, resolvePolicy, resolveEffortTarget,
} from '../docs/design/advanced-programming-0.41/m1/src/progression/policy.js';
import { newOverrideId } from '../docs/design/advanced-programming-0.41/m1/src/prescription/identity.js';
import { EQUIPMENT, makeOccurrence, makeSet, evaluateInput, destSets } from './m1_fixtures.mjs';

const override = (target, extra = {}) => ({
  overrideId: newOverrideId({ suffix: 't1', timestamp: 0 }),
  sessionOccurrenceId: 'ses_next', scope: 'session', target, ...extra,
});

test('policy precedence: set > block > program > exercise > global > default; invalid skipped with chain', () => {
  assert.equal(resolvePolicy({ set: { preset: 'double' }, block: 'linear', program: 'rep-first', exercise: 'manual', global: 'autoregulated' }).source, 'set');
  assert.equal(resolvePolicy({ block: 'linear', program: 'double' }).source, 'block');
  assert.equal(resolvePolicy({ program: 'linear', exercise: 'double', global: 'manual' }).source, 'program');
  assert.equal(resolvePolicy({ exercise: 'rep-first', global: 'manual' }).source, 'exercise');
  assert.equal(resolvePolicy({ global: 'manual' }).source, 'global');
  assert.equal(resolvePolicy({}).source, 'default');
  const skipped = resolvePolicy({
    set: { preset: 'bogus' },
    block: { preset: 'double', guards: { stepGuard: 'bogus' } },
    program: 'rep',
    exercise: 'double',
    global: 'manual',
  });
  assert.equal(skipped.source, 'program');
  assert.equal(skipped.policy.preset, 'rep');
  assert.deepEqual(skipped.chain, [
    { source: 'set', valid: false, reason: 'invalid-policy-ignored' },
    { source: 'block', valid: false, reason: 'invalid-policy-ignored' },
    { source: 'program', valid: true },
  ]);
  const explicit = resolvePolicy({ explicit: 'linear', set: 'double', block: 'manual' });
  assert.equal(explicit.source, 'explicit');
  // Policy fields from the winning preset are filled; lower scopes do not merge fields.
  const setPolicy = resolvePolicy({ set: { preset: 'double', guards: { stepGuard: 'absolute' } }, block: 'manual' });
  assert.equal(setPolicy.policy.guards.stepGuard, 'absolute');
  assert.equal(setPolicy.policy.useGoalBuffer, true);
  assert.equal(resolveEffortTarget({
    set: { effort: { rirMin: 0, rirMax: 1 } },
    block: { effortTarget: { rirMin: 1, rirMax: 2 } },
    plan: { effortTarget: { rirMin: 2, rirMax: 3 } },
    exercise: { rirMin: 3, rirMax: 4 },
    policy: { effortRule: { target: { rirMin: 4, rirMax: 4 } } },
  }).source, 'set');
  assert.equal(resolveEffortTarget({ block: { effortTarget: { rirMin: 1, rirMax: 2 } }, plan: { effortTarget: { rirMin: 2, rirMax: 3 } } }).source, 'block');
  assert.equal(resolveEffortTarget({ plan: { effortTarget: { rirMin: 2, rirMax: 3 } }, exercise: { rirMin: 3, rirMax: 4 } }).source, 'plan');
  assert.equal(resolveEffortTarget({ exercise: { rirMin: 3, rirMax: 4 }, policy: { effortRule: { target: { rirMin: 4, rirMax: 4 } } } }).source, 'exercise');
  const invalidSetEffort = resolveEffortTarget({ set: { effort: { rirMin: 5 } }, block: { effortTarget: { rirMin: 1, rirMax: 2 } } });
  assert.equal(invalidSetEffort.source, 'block');
  assert.equal(invalidSetEffort.chain[0].valid, false);
});

test('evidence comparability rejects environment/setup/target/convention/slot/scope and blocked latest', () => {
  const dest = {
    sessionOccurrenceId: 'ses_next', activationId: 'act_1', programId: 'prog_1',
    exerciseId: 'barbell_bench_press', setupId: 'setup_a', equipmentProfileId: 'gym_a',
    targetSignature: '4x5', conventionKey: 'weighted|standard|weighted', daySlot: 'mon',
    destinationDate: '2026-12-20',
  };
  const baseRow = () => ({
    sessionOccurrenceId: 'ses_prev', sessionDate: '2026-12-18', activationId: 'act_1', programId: 'prog_1',
    exerciseId: 'barbell_bench_press', setupId: 'setup_a', equipmentProfileId: 'gym_a',
    targetSignature: '4x5', conventionKey: 'weighted|standard|weighted', daySlot: 'mon',
    status: 'finished', complete: true, sets: [{ class: 'working', reps: 5, loadKg: 100, completed: true }],
  });
  const cases = [
    ['environment-mismatch', { equipmentProfileId: 'gym_b' }],
    ['setup-mismatch', { setupId: 'setup_b' }],
    ['target-mismatch', { targetSignature: '4x8' }],
    ['convention-mismatch', { conventionKey: 'assisted' }],
    ['slot-mismatch', { daySlot: 'tue' }],
    ['activation-mismatch', { activationId: 'act_2' }],
    ['program-mismatch', { programId: 'prog_2' }],
    ['exercise-mismatch', { exerciseId: 'barbell_squat' }],
  ];
  for (const [reason, patch] of cases) {
    const row = { ...baseRow(), ...patch };
    const c = classifyOccurrence(row, dest);
    assert.equal(c.comparable, false, reason);
    assert.ok(c.identityReasons.includes(reason), `${reason}: ${c.identityReasons}`);
  }
  assert.equal(classifyOccurrence({ ...baseRow(), sessionDate: '2026-12-20' }, dest).identityReasons.includes('not-prior-date'), true);
  assert.equal(classifyOccurrence(baseRow(), { ...dest, sessionOccurrenceId: 'ses_x', setupId: null }).identityReasons.includes('setup-mismatch'), true);
  const env = classifyOccurrence({ ...baseRow(), equipmentProfileId: null }, dest);
  assert.equal(env.comparable, false);
  assert.ok(env.identityReasons.includes('environment-mismatch'));
  const allowed = classifyOccurrence({ ...baseRow(), equipmentProfileId: null }, dest, { allowLegacyEnvironment: true });
  assert.equal(allowed.comparable, true);
  assert.ok(allowed.warnings.includes('legacy-environment'));

  // Non-evidence contexts skipped; incomplete latest hard-blocks older clean rows.
  const clean = makeOccurrence({ id: 'ses_clean', date: '2026-12-10', sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 100, completed: true }] });
  const adapted = makeOccurrence({ id: 'ses_adapted', date: '2026-12-15', adapted: true, sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 100, completed: true }] });
  const skipped = makeOccurrence({ id: 'ses_skip', date: '2026-12-16', status: 'skipped' });
  const query = { ...dest, setupId: null, equipmentProfileId: 'gym_a', targetSignature: 'bench-4x5', conventionKey: 'weighted|standard|weighted', destinationDate: '2026-12-20' };
  const ev = buildComparableEvidence([adapted, skipped, clean], query, {});
  assert.equal(ev.latest.sessionOccurrenceId, 'ses_clean');
  assert.ok(ev.excluded.some((e) => e.reasons.includes('adapted-session')));
  assert.ok(ev.excluded.some((e) => e.reasons.includes('not-performed-session')));
  const substituted = makeOccurrence({ id: 'ses_sub', date: '2026-12-16', origin: 'swap', sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 100, completed: true }] });
  const subEv = buildComparableEvidence([substituted, clean], query, {});
  assert.equal(subEv.latest.sessionOccurrenceId, 'ses_clean', 'substituted row does not replace original identity evidence');
  assert.ok(subEv.excluded.some((e) => e.reasons.includes('substituted')));
  const incomplete = makeOccurrence({ id: 'ses_incomplete', date: '2026-12-17', complete: false });
  const blocked = buildComparableEvidence([incomplete, clean], query, {});
  assert.equal(blocked.latest, null);
  assert.deepEqual(blocked.blocked.reasons, ['incomplete']);
  assert.equal(blocked.comparable.length, 0);
  const return14 = resolveReturnStage({ destinationDate: '2026-12-15', lastCleanTrainingDate: '2026-12-01' });
  assert.deepEqual(return14, { stage: 'normal', days: 14 });
  assert.equal(resolveReturnStage({ destinationDate: '2026-12-16', lastCleanTrainingDate: '2026-12-01' }).stage, 'ease-back');
  assert.equal(resolveReturnStage({ destinationDate: '2027-01-12', lastCleanTrainingDate: '2026-12-01' }).stage, 'restart');
  assert.equal(returnStageForDays(41), 'ease-back');
  assert.equal(returnStageForDays(42), 'restart');
  const stall = detectRepeatedStall([
    makeOccurrence({ id: 'a', date: '2026-12-11', reps: [5, 4, 4], load: 100, sets: [5, 4, 4].map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 100, completed: true })) }),
    makeOccurrence({ id: 'b', date: '2026-12-04', reps: [5, 4, 4], load: 100, sets: [5, 4, 4].map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 100, completed: true })) }),
    makeOccurrence({ id: 'c', date: '2026-11-27', reps: [5, 4, 4], load: 100, sets: [5, 4, 4].map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 100, completed: true })) }),
  ], { shape: 'reps', threshold: 5 });
  assert.equal(stall.stalled, true);
  assert.equal(stall.spanDays, 14);
  const shortSpan = detectRepeatedStall([
    makeOccurrence({ id: 'a', date: '2026-12-11', sets: [{ setId: 'pxs_1', class: 'working', reps: 4, loadKg: 100, completed: true }] }),
    makeOccurrence({ id: 'b', date: '2026-12-04', sets: [{ setId: 'pxs_1', class: 'working', reps: 4, loadKg: 100, completed: true }] }),
    makeOccurrence({ id: 'c', date: '2026-12-01', sets: [{ setId: 'pxs_1', class: 'working', reps: 4, loadKg: 100, completed: true }] }),
  ], { shape: 'reps', threshold: 5 });
  assert.equal(shortSpan.stalled, false);
  assert.equal(shortSpan.reason, 'span-out-of-range');
});

test('malformed/conflicting effort values are neutral in evaluation, never hard or zero RIR', () => {
  assert.equal(evaluateEffort([{ rir: 6 }, { rir: 8 }], { rirMin: 1, rirMax: 2 }).status, 'unrated');
  assert.equal(evaluateEffort([{ rir: 6, failure: false }], null).hard, false);
  assert.equal(normalizeEffortReading({ rir: 1.2 }).invalid, true);
  assert.equal(normalizeEffortReading({ rir: 1, rpe: 7 }).conflict, true);
  assert.equal(evaluateEffort([{ rir: 1, rpe: 7 }, { rir: 2, rpe: 8 }], { rirMin: 1, rirMax: 2 }).hard, false);
  const sets = destSets([{ reps: 5, loadKg: 100 }]);
  const history = [makeOccurrence({ load: 100, reps: [5], sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 100, completed: true, rir: 6 }] })];
  const result = evaluateProgression(evaluateInput({ sets, history, destinationDate: '2026-12-20' }));
  assert.equal(result.action, 'increase-weight');
  assert.equal(result.evidence.effort.invalidCount, 1);
  assert.equal(result.evidence.effort.hard, false);
});

// Exhaustive 96-row guard truth table (independent expectation matching 18-precedence-truth-table.md).
test('guard precedence truth table: all 96 combinations produce the table winner', () => {
  const rets = ['normal', 'ease-back', 'restart'];
  let checked = 0;
  for (const deload of [false, true]) {
    for (const ret of rets) {
      for (const stall of [false, true]) {
        for (const recovery of [false, true]) {
          for (const hard of [false, true]) {
            for (const baseIncrease of [false, true]) {
              const sets = destSets([{ reps: { kind: 'fixed', reps: 5 }, loadKg: 100 }]);
              const history = [makeOccurrence({
                date: '2026-12-10', load: 100, reps: [5],
                sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 100, completed: true, failure: hard }],
              })];
              const context = {
                deload, returnStage: ret, repeatedStall: stall,
                recoverySignal: recovery ? 'watch' : null,
                lastCleanTrainingDate: '2026-12-10',
              };
              const policy = baseIncrease
                ? { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } }
                : { preset: 'manual', guards: { stepGuard: 'absolute' } };
              const result = evaluateProgression(evaluateInput({
                sets, history, destinationDate: '2026-12-20', context, policy,
                equipment: { ...EQUIPMENT, stepGuard: 'absolute' },
              }));
              let expectedAction;
              let expectedStatus;
              let expectedRule;
              if (deload) { expectedAction = 'deload'; expectedStatus = 'held'; expectedRule = 'guard/deload'; }
              else if (ret === 'restart') { expectedAction = 'resume'; expectedStatus = 'needs-input'; expectedRule = 'guard/return-restart'; }
              else if (ret === 'ease-back') { expectedAction = 'resume'; expectedStatus = 'held'; expectedRule = 'guard/return-easeback'; }
              else if (stall) {
                if (hard || recovery) { expectedAction = 'reduce-weight'; expectedStatus = 'actionable'; expectedRule = 'guard/repeated-stall-reduce-weight'; }
                else { expectedAction = 'reduce-volume'; expectedStatus = 'actionable'; expectedRule = 'guard/repeated-stall-reduce-volume'; }
              } else if (recovery && baseIncrease) { expectedAction = 'maintain'; expectedStatus = 'held'; expectedRule = 'guard/recovery-hold'; }
              else if (hard) { expectedAction = 'maintain'; expectedStatus = 'held'; expectedRule = 'guard/hard-effort'; }
              else if (baseIncrease) { expectedAction = 'increase-weight'; expectedStatus = 'actionable'; expectedRule = 'double/load-increase'; }
              else { expectedAction = 'maintain'; expectedStatus = 'held'; expectedRule = 'manual/maintain'; }
              const label = `d=${deload} r=${ret} s=${stall} rec=${recovery} hard=${hard} base=${baseIncrease}`;
              assert.equal(result.action, expectedAction, label);
              assert.equal(result.status, expectedStatus, label);
              assert.equal(result.rule, expectedRule, label);
              const applied = result.adjustments.filter((a) => a.applied).map((a) => a.type);
              if (deload) assert.ok(applied.includes('deload'), label);
              if (!deload && ret === 'ease-back') assert.ok(applied.includes('return'), label);
              if (!deload && ret === 'restart') assert.ok(applied.includes('return'), label);
              if (!deload && ret === 'normal' && stall) assert.ok(applied.includes('repeated-stall'), label);
              if (!deload && ret === 'normal' && !stall && recovery && baseIncrease) assert.ok(applied.includes('recovery-hold'), label);
              if (!deload && ret === 'normal' && !stall && !(recovery && baseIncrease) && hard) assert.ok(applied.includes('hard-effort'), label);
              checked += 1;
            }
          }
        }
      }
    }
  }
  assert.equal(checked, 96);
});

test('stage E/F override + feasibility table: all 20 cells preserve original and honest equipmentVerified', () => {
  const feasibleSets = destSets([{ loadKg: 100 }]);
  const feasibleHistory = [makeOccurrence({ load: 100, reps: [5], sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 100, completed: true }] })];
  const capSets = destSets([{ reps: { kind: 'range', min: 8, max: 12 }, loadKg: 30 }]);
  const capHistory = [makeOccurrence({ load: 30, reps: [12], dest: { targetSignature: 'db-3x12', conventionKey: 'weighted|standard|weighted' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 12, loadKg: 30, completed: true }] })];
  const capDest = { targetSignature: 'db-3x12', conventionKey: 'weighted|standard|weighted' };
  const capEquip = { ...EQUIPMENT, ladder: [30], stepGuard: 'absolute' };
  const recoverySets = destSets([{ loadKg: 100 }]);
  const recoveryHistory = feasibleHistory;
  const stallSets = destSets([{ loadKg: 100 }]);
  const stallHistory = [
    makeOccurrence({ id: 's3', date: '2026-12-11', load: 100, reps: [4], sets: [{ setId: 'pxs_1', class: 'working', reps: 4, loadKg: 100, completed: true, failure: true }] }),
    makeOccurrence({ id: 's2', date: '2026-12-04', load: 100, reps: [4], sets: [{ setId: 'pxs_1', class: 'working', reps: 4, loadKg: 100, completed: true, failure: true }] }),
    makeOccurrence({ id: 's1', date: '2026-11-27', load: 100, reps: [4], sets: [{ setId: 'pxs_1', class: 'working', reps: 4, loadKg: 100, completed: true, failure: true }] }),
  ];
  const categories = {
    'increase-feasible': () => evaluateInput({ sets: feasibleSets, history: feasibleHistory, policy: { preset: 'double', useGoalBuffer: false }, equipment: { ...EQUIPMENT, stepGuard: 'absolute' } }),
    'increase-infeasible': () => evaluateInput({ sets: capSets, history: capHistory, destinationDate: '2026-12-20', destOverrides: capDest, policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } }, equipment: capEquip }),
    'hold-maintain': () => evaluateInput({ sets: recoverySets, history: recoveryHistory, context: { recoverySignal: 'watch' }, policy: { preset: 'double', useGoalBuffer: false } }),
    'decrease-feasible': () => evaluateInput({ sets: stallSets, history: stallHistory, policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } }, equipment: { ...EQUIPMENT, stepGuard: 'absolute' } }),
    'needs-input': () => evaluateInput({ sets: destSets([{ loadKg: 100 }]), history: [] }),
  };
  const overrides = {
    none: null,
    'valid-feasible': { target: { weightKg: 105, reps: 5 }, extra: {} },
    'valid-infeasible': { target: { weightKg: 104, reps: 5 }, extra: {} },
    'invalid-expired': { target: { weightKg: 105, reps: 5 }, extra: { expiresAt: '2026-12-20T00:00:00.000Z' } },
  };
  for (const [catName, makeInput] of Object.entries(categories)) {
    for (const [ovName, ov] of Object.entries(overrides)) {
      const input = makeInput();
      if (ov) {
        const feasibleWeight = catName === 'increase-infeasible' ? 30 : 105;
        const infeasibleWeight = catName === 'increase-infeasible' ? 31 : 104;
        const target = {
          weightKg: ovName === 'valid-infeasible' ? infeasibleWeight : feasibleWeight,
          reps: 5,
        };
        input.context = { ...(input.context || {}), override: override(target, ov.extra) };
      }
      const result = evaluateProgression(input);
      const label = `${catName}/${ovName}`;
      if (ovName === 'none') {
        assert.notEqual(result.action, 'manual-selection', label);
        assert.equal(result.override, undefined, label);
        continue;
      }
      if (ovName === 'invalid-expired') {
        assert.notEqual(result.action, 'manual-selection', label);
        assert.ok(result.warnings.some((w) => w.includes('invalid-override-ignored')), label);
        assert.equal(result.original, undefined, label);
        continue;
      }
      assert.equal(result.action, 'manual-selection', label);
      assert.equal(result.status, 'actionable', label);
      assert.ok(result.original, label);
      assert.notEqual(result.original.action, 'manual-selection', label);
      if (ovName === 'valid-feasible') {
        assert.equal(result.override.equipmentVerified, true, label);
        assert.equal(result.equipmentVerified, true, label);
        assert.equal(result.warnings.some((w) => w.includes('manual-target-not-equipment-verified')), false, label);
      } else {
        assert.equal(result.override.equipmentVerified, false, label);
        assert.equal(result.equipmentVerified, false, label);
        assert.ok(result.warnings.some((w) => w.includes('manual-target-not-equipment-verified')), label);
      }
      // Original warnings/action must not be suppressed by the override.
      if (result.original.warnings.length) {
        for (const warning of result.original.warnings) assert.ok(result.warnings.includes(warning), label);
      }
    }
  }
});
