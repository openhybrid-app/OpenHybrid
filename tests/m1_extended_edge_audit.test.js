import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateProgression } from '../docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js';
import { buildComparableEvidence } from '../docs/design/advanced-programming-0.41/m1/src/progression/evidence.js';
import { normalizeEffortTarget, normalizeEffortReading, evaluateEffort } from '../docs/design/advanced-programming-0.41/m1/src/progression/effort.js';
import {
  createTrainingMaxRecord, appendTrainingMaxRecord, resolveActiveTrainingMax, resolveExplicitTrainingMax,
} from '../docs/design/advanced-programming-0.41/m1/src/progression/training-max.js';
import { resolveEffectivePrescription } from '../docs/design/advanced-programming-0.41/m1/src/prescription/resolve.js';
import { normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan } from '../docs/design/advanced-programming-0.41/m1/src/prescription/model.js';
import { createPrescriptionSnapshot, validateSnapshot, getSessionSnapshot, isDeepFrozen } from '../docs/design/advanced-programming-0.41/m1/src/prescription/snapshot.js';
import { newOverrideId } from '../docs/design/advanced-programming-0.41/m1/src/prescription/identity.js';
import { accountPerformedSet } from '../docs/design/advanced-programming-0.41/m1/src/progression/set-accounting.js';
import { DEST_BASE, EQUIPMENT, destSets, evaluateInput, makeOccurrence, makeSet } from './m1_fixtures.mjs';

const TM = (overrides = {}) => createTrainingMaxRecord({
  trainingMaxId: 'tm_0_bench', exerciseId: 'barbell_bench_press', setupId: null,
  equipmentProfileId: 'gym_a', programId: null, valueKg: 120, effectiveDate: '2026-12-01',
  source: 'manual', createdAt: '2026-12-01T08:00:00.000Z', ...overrides,
});

function permutations(values) {
  if (values.length <= 1) return [values];
  const out = [];
  for (let i = 0; i < values.length; i += 1) {
    const rest = [...values.slice(0, i), ...values.slice(i + 1)];
    for (const tail of permutations(rest)) out.push([values[i], ...tail]);
  }
  return out;
}

test('extended audit: explicit training-max references win, stay scope/date exact and never fall back', () => {
  const program = {
    id: 'prog_tm', prescriptionPlan: {
      version: 2,
      days: {
        mon: [{
          blockId: 'pxb_0_bench', exerciseId: 'barbell_bench_press', exerciseName: 'Bench Press',
          trainingMaxId: 'tm_0_explicit',
          sets: [{ setId: 'pxs_0_top', order: 0, class: 'top', shape: 'reps', load: { kind: 'trainingMaxPercent', percent: 80 }, reps: { kind: 'fixed', reps: 5 } }],
        }],
        tue: [], wed: [], thu: [], fri: [], sat: [], sun: [],
      },
    },
  };
  const globalNewer = TM({ trainingMaxId: 'tm_0_global', valueKg: 100, effectiveDate: '2026-12-10' });
  const explicitOlder = TM({ trainingMaxId: 'tm_0_explicit', valueKg: 150, effectiveDate: '2026-12-01' });
  const resolve = (trainingMaxes, sessionDate = '2026-12-20', context = {}) => resolveEffectivePrescription({
    program, weekKey: '1', dayKey: 'mon', sessionDate, trainingMaxes,
    equipment: { unit: 'kg', stepKg: 2.5 },
    context: { programId: null, equipmentProfileId: 'gym_a', ...context },
  });
  const used = resolve([globalNewer, explicitOlder]);
  assert.equal(used.ok, true);
  assert.equal(used.blocks[0].sets[0].trainingMaxId, 'tm_0_explicit');
  assert.equal(used.blocks[0].sets[0].appliedLoadKg, 120);

  // Stale/wrong-scope/future explicit reference fails closed instead of using the active global record.
  assert.equal(resolve([globalNewer]).blocks[0].sets[0].resolved.status, 'needs-training-max');
  assert.equal(resolve([globalNewer, TM({ trainingMaxId: 'tm_0_explicit', equipmentProfileId: 'gym_b' })]).blocks[0].sets[0].resolved.status, 'needs-training-max');
  assert.equal(resolve([globalNewer, explicitOlder], '2026-11-30').blocks[0].sets[0].resolved.status, 'needs-training-max');
  assert.equal(resolveExplicitTrainingMax([globalNewer, explicitOlder], {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'gym_a', sessionDate: '2026-12-20',
  }, 'tm_0_explicit')?.valueKg, 150);
  assert.equal(resolveExplicitTrainingMax([globalNewer, explicitOlder], {
    exerciseId: 'barbell_squat', setupId: null, equipmentProfileId: 'gym_a', sessionDate: '2026-12-20',
  }, 'tm_0_explicit'), null);
  const otherProgram = TM({ trainingMaxId: 'tm_0_other_program', programId: 'prog_other', valueKg: 180 });
  assert.equal(resolveExplicitTrainingMax([otherProgram], {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'gym_a', programId: 'prog_1', sessionDate: '2026-12-20',
  }, 'tm_0_other_program'), null);
  assert.equal(resolveExplicitTrainingMax([globalNewer], {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'gym_a', programId: 'prog_1', sessionDate: '2026-12-20',
  }, 'tm_0_global')?.trainingMaxId, 'tm_0_global');

  // Set load-level explicit TM wins over the block reference.
  const setExplicit = {
    ...program,
    prescriptionPlan: {
      ...program.prescriptionPlan,
      days: {
        ...program.prescriptionPlan.days,
        mon: [{
          ...program.prescriptionPlan.days.mon[0],
          sets: [{
            ...program.prescriptionPlan.days.mon[0].sets[0],
            load: { kind: 'trainingMaxPercent', percent: 80, trainingMaxId: 'tm_0_set' },
          }],
        }],
      },
    },
  };
  const setTarget = resolveEffectivePrescription({
    program: setExplicit, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    trainingMaxes: [explicitOlder, TM({ trainingMaxId: 'tm_0_set', valueKg: 200 })],
    equipment: { unit: 'kg', stepKg: 2.5 }, context: { equipmentProfileId: 'gym_a' },
  });
  assert.equal(setTarget.blocks[0].sets[0].trainingMaxId, 'tm_0_set');
  assert.equal(setTarget.blocks[0].sets[0].appliedLoadKg, 160);
});

test('extended audit: invalid dates, superseding scope, malformed effort targets and strict plan repair', () => {
  const block = { blockId: 'pxb_0_a', exerciseId: 'barbell_bench_press', exerciseName: 'Bench', sets: [{ setId: 'pxs_0_a', order: 0, class: 'working', shape: 'reps', load: { kind: 'absolute', kg: 100 }, reps: { kind: 'fixed', reps: 5 } }] };
  const program = { id: 'p', prescriptionPlan: { version: 2, days: { mon: [block], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } } };
  assert.equal(resolveEffectivePrescription({ program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-02-30', trainingMaxes: [] }).ok, false);
  assert.equal(resolveEffectivePrescription({ program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20', trainingMaxes: [] }).ok, true);

  const base = TM();
  const otherExercise = TM({ trainingMaxId: 'tm_0_squat', exerciseId: 'barbell_squat' });
  assert.equal(appendTrainingMaxRecord([base, otherExercise], {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'gym_a', programId: null,
    valueKg: 122.5, effectiveDate: '2026-12-15', source: 'tested', supersedes: 'tm_0_squat',
  }, { idFactory: () => 'tm_0_next', nowISO: '2026-12-15T08:00:00.000Z' }).reason, 'superseded-scope-mismatch');

  assert.equal(normalizeEffortTarget({ rirMax: 2 }), null);
  assert.equal(normalizeEffortTarget({ rirMin: 1 }), null);
  assert.equal(normalizeEffortTarget({ rirMin: 1, targetRirMin: 2, rirMax: 3 }), null);
  assert.equal(normalizeEffortTarget({ rirMin: 1, targetRirMin: 1, rirMax: 2, targetRirMax: 2 }).rirMin, 1);
  assert.equal(normalizeEffortReading({ rir: 6, failure: false }).rated, false);
  assert.equal(normalizeEffortReading({ rir: 2, rpe: 7 }).conflict, true);
  assert.equal(evaluateEffort([{ rir: 6 }, { rir: 7 }, { failure: false }], null).hard, false);

  const corruptBlock = { ...block, exerciseId: '', exerciseName: '' };
  const corrupted = { version: 2, days: { ...program.prescriptionPlan.days, mon: [corruptBlock] } };
  const validated = validateProgramPrescriptionPlan(corrupted);
  assert.equal(validated.ok, false);
  const repaired = normalizeProgramPrescriptionPlan(corrupted);
  assert.equal(repaired.ok, true);
  assert.equal(repaired.plan.days.mon.length, 0, 'malformed required identity drops block');
  assert.ok(repaired.adjustments.some((item) => item.kind === 'block-dropped'));
});

test('extended audit: duplicate/missing session identities, contradictory completion flags and snapshot validation', () => {
  const query = {
    sessionOccurrenceId: 'ses_next', activationId: 'act_1', programId: 'prog_1',
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'gym_a',
    targetSignature: 'bench-4x5', conventionKey: 'weighted|standard|weighted', daySlot: 'mon', destinationDate: '2026-12-20',
  };
  const clean = makeOccurrence({ id: 'ses_clean', date: '2026-12-18', sets: [1, 2, 3, 4].map((i) => ({ setId: `pxs_${i}`, class: 'working', reps: 5, loadKg: 105, completed: true })) });
  const missingId = { ...clean, sessionOccurrenceId: undefined };
  const missingEvidence = buildComparableEvidence([missingId], query, {});
  assert.equal(missingEvidence.latest, null);
  assert.ok(missingEvidence.excluded.some((item) => item.reasons.includes('missing-session-identity')));
  const duplicateId = [{ ...clean }, { ...clean, sessionDate: '2026-12-17' }];
  const duplicateEvidence = buildComparableEvidence(duplicateId, query, {});
  assert.equal(duplicateEvidence.latest, null);
  assert.equal(duplicateEvidence.excluded.filter((item) => item.reasons.includes('duplicate-session-identity')).length, 2);

  const contradictory = makeOccurrence({
    id: 'ses_contradiction', date: '2026-12-19', complete: true, status: 'finished',
    sets: [1, 2, 3, 4].map((i) => ({ setId: `pxs_${i}`, class: 'working', reps: 5, loadKg: 105, completed: i !== 4 })),
  });
  const held = evaluateProgression(evaluateInput({ history: [contradictory, clean] }));
  assert.equal(held.action, 'maintain');
  assert.ok(held.warnings.some((warning) => warning.startsWith('incomplete-latest')));

  const missingCompletedField = makeOccurrence({
    id: 'ses_missing_completed', date: '2026-12-19', complete: true, status: 'finished',
    sets: [1, 2, 3, 4].map((i) => ({ setId: `pxs_${i}`, class: 'working', reps: 5, loadKg: 105 })),
  });
  const missingCompleted = evaluateProgression(evaluateInput({ history: [missingCompletedField, clean] }));
  assert.equal(missingCompleted.action, 'maintain');
  assert.ok(missingCompleted.warnings.includes('anchor-evidence:incomplete-anchor-set'));

  const snapshotInput = {
    sessionOccurrenceId: 'ses_0_audit', programId: 'prog_1', activationId: 'act_1', weekKey: '1', dayKey: 'mon',
    sessionDate: '2026-12-20', capturedAt: '2026-12-20T08:00:00.000Z', unit: 'kg',
    program: { id: 'prog_1', prescriptionPlan: { version: 2, days: programForSnapshot().prescriptionPlan.days } },
    equipment: EQUIPMENT, context: { programId: 'prog_1', equipmentProfileId: 'gym_a' },
  };
  const snapshot = createPrescriptionSnapshot(snapshotInput);
  assert.equal(isDeepFrozen(snapshot), true);
  assert.equal(validateSnapshot(snapshot, { sessionOccurrenceId: 'ses_0_audit' }).ok, true);
  const minimal = {
    version: 1, sessionOccurrenceId: 'ses_1_a', sessionDate: '2026-12-20', capturedAt: '2026-12-20T08:00:00Z',
    blocks: [{ blockId: 'pxb_1_a', sets: [{ setId: 'pxs_1_a' }] }, { blockId: 'pxb_1_a', sets: [{ setId: 'pxs_2_a' }] }, { blockId: 'pxb_2_a', sets: [{ setId: 'pxs_1_a' }] }],
  };
  const badSnapshot = validateSnapshot(minimal);
  assert.equal(badSnapshot.ok, false);
  assert.ok(badSnapshot.errors.includes('duplicate blockId in snapshot'));
  assert.ok(badSnapshot.errors.includes('duplicate setId in snapshot'));
  const mismatched = { ...minimal, sessionOccurrenceId: 'ses_other', blocks: [{ blockId: 'pxb_1_a', sets: [{ setId: 'pxs_1_a' }] }] };
  const lookup = getSessionSnapshot({ sessionSnapshots: { ses_1_a: mismatched } }, 'ses_1_a');
  assert.equal(lookup.status, 'invalid');
  assert.equal(lookup.snapshot, null);
});

function programForSnapshot() {
  return { id: 'prog_snap', prescriptionPlan: { version: 2, days: { mon: [{ blockId: 'pxb_0_bench', exerciseId: 'barbell_bench_press', exerciseName: 'Bench Press', sets: [{ setId: 'pxs_0_top', order: 0, class: 'top', shape: 'reps', load: { kind: 'absolute', kg: 100 }, reps: { kind: 'fixed', reps: 5 } }] }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } } };
}

test('extended audit: restart needs-input is honestly equipment-unverified and legacy/malformed structure accounting stays bounded', () => {
  const sets = destSets([{ loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }]);
  const history = [makeOccurrence({ date: '2026-12-01', reps: [5, 5, 5, 5], load: 100 })];
  const restart = evaluateProgression(evaluateInput({ sets, history, destinationDate: '2027-01-12' }));
  assert.equal(restart.action, 'resume');
  assert.equal(restart.status, 'needs-input');
  assert.equal(restart.equipmentVerified, false);
  assert.equal(restart.targets.find((target) => target.isAnchor).equipmentVerified, false);

  const malformedDrop = accountPerformedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', loadKg: 100, completed: true, segments: [],
  });
  assert.equal(malformedDrop.workingSets, 0);
  assert.equal(malformedDrop.prEligible, false);
  assert.equal(malformedDrop.e1rmEligible, false);
  const partialSides = accountPerformedSet({
    class: 'working', shape: 'reps', loadMode: 'weighted', loadKg: 30, completed: true,
    sides: { left: { completed: true, reps: 8, loadKg: 30 }, right: { completed: false, reps: 5, loadKg: 30 } },
  });
  assert.equal(partialSides.workingSets, 0);
  assert.equal(partialSides.completed, false);
  assert.equal(partialSides.partial, true);
  assert.ok(partialSides.partialVolumeKg > 0);
});

test('extended audit invariants: missing required anchor, invalid override binding and unrelated history never mutate an automatic increase', () => {
  const base = evaluateProgression(evaluateInput());
  assert.equal(base.action, 'increase-reps');
  for (const missingIndex of [1, 2, 3, 4]) {
    const sets = [1, 2, 3, 4].filter((index) => index !== missingIndex)
      .map((index) => ({ setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true }));
    const result = evaluateProgression(evaluateInput({ history: [makeOccurrence({ sets })] }));
    assert.notEqual(result.action, 'increase-weight', `missing pxs_${missingIndex}`);
    assert.notEqual(result.action, 'increase-reps', `missing pxs_${missingIndex}`);
    assert.ok(result.warnings.includes('anchor-evidence:missing-anchor-set'));
  }
  const overrideBase = JSON.stringify({ action: base.action, targets: base.targets, rule: base.rule });
  for (const setId of ['pxs_unknown', 'pxs_999', 'pxs_primary_typo']) {
    const invalid = { overrideId: newOverrideId({ suffix: 'i1', timestamp: 0 }), sessionOccurrenceId: 'ses_next', scope: 'session', target: { weightKg: 150, reps: 5 }, setId };
    const result = evaluateProgression(evaluateInput({ context: { override: invalid } }));
    assert.equal(JSON.stringify({ action: result.action, targets: result.targets, rule: result.rule }), overrideBase, setId);
    assert.ok(result.warnings.includes('invalid-override-ignored:unknown-set'), setId);
  }
  const unrelated = [
    makeOccurrence({ id: 'ses_unrelated', date: '2026-12-19', exerciseId: 'barbell_squat', complete: false, sets: [{ setId: 'pxs_sq_1', class: 'working', reps: 2, loadKg: 40, completed: false }] }),
    makeOccurrence({ id: 'ses_other_env', date: '2026-12-19', equipmentProfileId: 'gym_b', sets: [1, 2, 3, 4].map((i) => ({ setId: `pxs_${i}`, class: 'working', reps: 1, loadKg: 30, completed: true })) }),
    makeOccurrence({ id: 'ses_adapted_new', date: '2026-12-19', adapted: true, sets: [1, 2, 3, 4].map((i) => ({ setId: `pxs_${i}`, class: 'working', reps: 1, loadKg: 30, completed: true })) }),
  ];
  const isolated = evaluateProgression(evaluateInput({ history: [makeOccurrence(), ...unrelated] }));
  assert.equal(isolated.action, base.action);
  assert.equal(isolated.rule, base.rule);
  assert.equal(JSON.stringify(isolated.targets), JSON.stringify(base.targets));
});

test('extended audit: missing load metrics, performed-set identities and assisted evidence fail closed without unsupported progress', () => {
  const missingLoad = evaluateProgression(evaluateInput({
    history: [makeOccurrence({
      sets: [
        { setId: 'pxs_1', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_2', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_3', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_4', class: 'working', reps: 5, completed: true },
      ],
    })],
  }));
  assert.equal(missingLoad.action, 'maintain');
  assert.ok(missingLoad.warnings.includes('anchor-evidence:missing-load'));

  const performedOnlyIds = makeOccurrence({
    sets: [1, 2, 3, 4].map((index) => ({
      performedSetId: `pfs_1_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true,
    })),
  });
  const noSetLinks = evaluateProgression(evaluateInput({ history: [performedOnlyIds] }));
  assert.equal(noSetLinks.action, 'maintain');
  assert.ok(noSetLinks.warnings.includes('anchor-evidence:missing-evidence-identity'));
  const duplicatePerformed = makeOccurrence({
    sets: [1, 2, 3, 4].map((index) => ({
      performedSetId: 'pfs_1_dup', setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true,
    })),
  });
  const duplicate = evaluateProgression(evaluateInput({ history: [duplicatePerformed] }));
  assert.equal(duplicate.action, 'maintain');
  assert.ok(duplicate.warnings.includes('anchor-evidence:duplicate-evidence-set'));

  const assistedDest = destSets([{ exerciseId: 'assisted_pull_up', loadMode: 'assisted', loadKg: null, assistKg: 20, reps: { kind: 'fixed', reps: 8 } }]);
  const assistedHistory = [makeOccurrence({
    dest: { exerciseId: 'assisted_pull_up', targetSignature: 'assist-1x8', conventionKey: 'assisted', loadMode: 'assisted' },
    sets: [{ setId: 'pxs_1', class: 'working', reps: 8, completed: true, loadMode: 'assisted' }],
  })];
  const missingAssist = evaluateProgression(evaluateInput({
    sets: assistedDest, history: assistedHistory,
    destOverrides: { exerciseId: 'assisted_pull_up', targetSignature: 'assist-1x8', conventionKey: 'assisted', loadMode: 'assisted' },
    policy: { preset: 'assisted' },
  }));
  assert.equal(missingAssist.action, 'maintain');
  assert.ok(missingAssist.warnings.includes('anchor-evidence:missing-assist'));
});

test('extended audit invariants: identical valid inputs are order independent and structurals remain deterministic', () => {
  const rows = [
    makeOccurrence({
      id: 'ses_latest', date: '2026-12-18', load: 105,
      sets: [
        { setId: 'pxs_4', class: 'working', reps: 4, loadKg: 105, completed: true },
        { setId: 'pxs_2', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_1', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_3', class: 'working', reps: 4, loadKg: 105, completed: true },
      ],
    }),
    makeOccurrence({ id: 'ses_older', date: '2026-12-11', load: 105, reps: [5, 5, 4, 4] }),
    makeOccurrence({ id: 'ses_old_incomplete', date: '2026-12-04', complete: false, sets: [1, 2, 3, 4].map((i) => ({ setId: `pxs_${i}`, class: 'working', reps: 5, loadKg: 105, completed: i === 1 })) }),
    makeOccurrence({ id: 'ses_unrelated', date: '2026-12-15', exerciseId: 'barbell_squat', status: 'finished', complete: false, sets: [{ setId: 'pxs_sq_1', class: 'working', reps: 2, loadKg: 40, completed: false }] }),
  ];
  const expected = evaluateProgression(evaluateInput({ history: rows }));
  assert.equal(expected.action, 'increase-reps');
  const firstSetOrder = rows[0].sets;
  for (const rowOrder of permutations(rows)) {
    for (const setOrder of permutations(firstSetOrder).slice(0, 4)) {
      const permuted = rowOrder.map((row) => row.sessionOccurrenceId === 'ses_latest' ? { ...row, sets: setOrder } : row);
      const result = evaluateProgression(evaluateInput({ history: permuted }));
      assert.equal(result.action, expected.action);
      assert.equal(result.status, expected.status);
      assert.equal(result.rule, expected.rule);
      assert.equal(result.recommendationId, expected.recommendationId);
      assert.equal(JSON.stringify(result.targets), JSON.stringify(expected.targets));
      assert.deepEqual(result.warnings, expected.warnings);
    }
  }
});
