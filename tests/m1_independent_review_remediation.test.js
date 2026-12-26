import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateProgression } from '../docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js';
import { buildComparableEvidence } from '../docs/design/advanced-programming-0.41/m1/src/progression/evidence.js';
import { newOverrideId } from '../docs/design/advanced-programming-0.41/m1/src/prescription/identity.js';
import { DEST_BASE, EQUIPMENT, destSets, evaluateInput, makeOccurrence, makeSet } from './m1_fixtures.mjs';

const override = (target, extra = {}) => ({
  overrideId: newOverrideId({ suffix: 'r1', timestamp: 0 }),
  sessionOccurrenceId: 'ses_next',
  scope: 'session',
  target,
  ...extra,
});
const anchors = (result) => result.targets.filter((target) => target.isAnchor);
const automaticSnapshot = (result) => JSON.stringify({
  action: result.action,
  status: result.status,
  setCount: result.setCount,
  currentSetCount: result.currentSetCount,
  rule: result.rule,
  policy: result.policy,
  targets: result.targets,
  evidence: result.evidence,
  confidence: result.confidence,
  fallback: result.fallback ?? null,
  explanation: result.explanation,
  equipment: result.equipment ?? null,
  trainingMaxPreview: result.trainingMaxPreview ?? null,
  equipmentVerified: result.equipmentVerified,
});

test('independent defect 1: missing session binding, unknown IDs, mismatched cross-block and warm-up-only targets are ignored without mutation', () => {
  const base = evaluateProgression(evaluateInput());
  assert.equal(base.action, 'increase-reps');
  const cases = [
    ['missing session binding', override({ weightKg: 150, reps: 5 }, { sessionOccurrenceId: undefined }), 'invalid-override-ignored:missing-session-binding'],
    ['missing scope', override({ weightKg: 150, reps: 5 }, { scope: undefined }), 'invalid-override-ignored:invalid-scope'],
    ['unknown setId', override({ weightKg: 150, reps: 5 }, { setId: 'pxs_999' }), 'invalid-override-ignored:unknown-set'],
    ['unknown blockId', override({ weightKg: 150, reps: 5 }, { blockId: 'pxb_999' }), 'invalid-override-ignored:unknown-block'],
    ['malformed setId', override({ weightKg: 150, reps: 5 }, { setId: 'bad id' }), 'invalid-override-ignored:invalid-set-id'],
    ['malformed blockId', override({ weightKg: 150, reps: 5 }, { blockId: 7 }), 'invalid-override-ignored:invalid-block-id'],
  ];
  for (const [label, value, warning] of cases) {
    const result = evaluateProgression(evaluateInput({ context: { override: value } }));
    assert.equal(result.action, 'increase-reps', label);
    assert.equal(result.original, undefined, label);
    assert.ok(result.warnings.includes(warning), `${label}: ${result.warnings.join(',')}`);
    assert.equal(automaticSnapshot(result), automaticSnapshot(base), `${label}: automatic recommendation unchanged`);
  }
});

test('independent defect 1: override target scope validates cross-block, ambiguity, warm-up and field/mode compatibility', () => {
  const base = evaluateProgression(evaluateInput());
  // Cross-block: valid set pxs_3 belongs to block pxb_other, not pxb_bench.
  const blockTwoSet = makeSet({ blockId: 'pxb_other', setId: 'pxs_other', exerciseId: 'barbell_bench_press' });
  const destSetsTwoBlocks = [...destSets(), blockTwoSet];
  const cross = evaluateProgression(evaluateInput({
    sets: destSetsTwoBlocks,
    context: { override: override({ weightKg: 150 }, { blockId: 'pxb_bench', setId: 'pxs_other' }) },
  }));
  assert.notEqual(cross.action, 'manual-selection');
  assert.ok(cross.warnings.includes('invalid-override-ignored:cross-block-target'));

  // Ambiguous duplicate canonical set identity in the destination.
  const duplicateSets = destSets();
  duplicateSets[1] = makeSet({ setId: 'pxs_1', order: 1, loadKg: 105 });
  const ambiguous = evaluateProgression(evaluateInput({
    sets: duplicateSets,
    context: { override: override({ weightKg: 150, reps: 5 }, { setId: 'pxs_1' }) },
  }));
  assert.notEqual(ambiguous.action, 'manual-selection');
  assert.ok(ambiguous.warnings.includes('invalid-override-ignored:ambiguous-set'));

  // Warm-up-only explicit target.
  const warmSets = destSets();
  warmSets.push(makeSet({ setId: 'pxs_w', order: 4, class: 'warmup', loadKg: 40 }));
  const warmSet = evaluateProgression(evaluateInput({
    sets: warmSets,
    context: { override: override({ weightKg: 150 }, { setId: 'pxs_w' }) },
  }));
  assert.notEqual(warmSet.action, 'manual-selection');
  assert.ok(warmSet.warnings.includes('invalid-override-ignored:warmup-target'));
  const warmOnlyBlockSets = [makeSet({ blockId: 'pxb_warm', setId: 'pxs_w1', class: 'warmup', loadKg: 40 }), ...destSets()];
  const warmBlock = evaluateProgression(evaluateInput({
    sets: warmOnlyBlockSets,
    context: { override: override({ weightKg: 150 }, { blockId: 'pxb_warm' }) },
  }));
  assert.notEqual(warmBlock.action, 'manual-selection');
  assert.ok(warmBlock.warnings.includes('invalid-override-ignored:warmup-target'));

  // Field incompatible with target load mode or shape.
  const bodyweightSets = destSets([{ loadMode: 'bodyweight', loadKg: null, reps: { kind: 'range', min: 8, max: 10 } }, { loadMode: 'bodyweight', loadKg: null }]);
  const bodyweightInput = evaluateInput({
    sets: bodyweightSets,
    destOverrides: { loadMode: 'bodyweight', conventionKey: 'bodyweight', targetSignature: 'pullup' },
    history: [makeOccurrence({ load: null, reps: [10, 10], dest: { loadMode: 'bodyweight', conventionKey: 'bodyweight', targetSignature: 'pullup' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 10, completed: true, loadMode: 'bodyweight' }, { setId: 'pxs_2', class: 'working', reps: 10, completed: true, loadMode: 'bodyweight' }] })],
    policy: { preset: 'bodyweight' },
  });
  const weightOnBodyweight = evaluateProgression({ ...bodyweightInput, context: { override: override({ weightKg: 120, reps: 10 }) } });
  assert.notEqual(weightOnBodyweight.action, 'manual-selection');
  assert.ok(weightOnBodyweight.warnings.includes('invalid-override-ignored:incompatible-weight-mode'));

  const timeSets = destSets([{ shape: 'time', durationSec: 45, reps: null, loadMode: 'bodyweight', loadKg: null }]);
  const timeHistory = [makeOccurrence({ targetSignature: 'time', conventionKey: 'time', sets: [{ setId: 'pxs_1', class: 'working', durationSec: 45, completed: true, loadMode: 'bodyweight' }] })];
  const repsOnTime = evaluateProgression(evaluateInput({
    sets: timeSets,
    history: timeHistory,
    destOverrides: { targetSignature: 'time', conventionKey: 'time' },
    policy: { preset: 'time' },
    context: { override: override({ reps: 8 }) },
  }));
  assert.notEqual(repsOnTime.action, 'manual-selection');
  assert.ok(repsOnTime.warnings.includes('invalid-override-ignored:incompatible-reps-shape'));

  const validIgnored = evaluateProgression(evaluateInput({ context: { override: override({ weightKg: 150 }, { setId: 'pxs_999' }) } }));
  assert.equal(anchors(validIgnored).every((target) => target.loadKg === 105), true, 'first working set not redirected');
  assert.equal(validIgnored.equipmentVerified, base.equipmentVerified);
});

test('independent defect 1: valid explicit set/block and default primary-block overrides remain scoped and preserve original', () => {
  const secondBlock = [
    makeSet({ blockId: 'pxb_other', setId: 'pxs_o1', order: 4, exerciseId: 'barbell_bench_press', class: 'backoff' }),
    makeSet({ blockId: 'pxb_other', setId: 'pxs_o2', order: 5, exerciseId: 'barbell_bench_press', class: 'backoff' }),
  ];
  const sets = [...destSets(), ...secondBlock];

  const bySet = evaluateProgression(evaluateInput({
    sets,
    context: { override: override({ weightKg: 150, reps: 5 }, { blockId: 'pxb_bench', setId: 'pxs_2' }) },
  }));
  assert.equal(bySet.action, 'manual-selection');
  assert.equal(bySet.override.equipmentVerified, true);
  assert.equal(bySet.targets.find((target) => target.setId === 'pxs_2').loadKg, 150);
  assert.equal(bySet.targets.find((target) => target.setId === 'pxs_2').reps, 5);
  assert.equal(bySet.targets.filter((target) => target.loadKg === 150).length, 1, 'explicit set only');
  assert.equal(bySet.targets.find((target) => target.setId === 'pxs_1').loadKg, 105);
  assert.equal(bySet.original.action, 'increase-reps');
  assert.equal(bySet.original.targets.find((target) => target.setId === 'pxs_2').loadKg, 105);

  const byBlock = evaluateProgression(evaluateInput({
    sets,
    context: { override: override({ weightKg: 120, reps: 5 }, { blockId: 'pxb_other' }) },
  }));
  assert.equal(byBlock.action, 'manual-selection');
  assert.equal(byBlock.targets.filter((target) => target.blockId === 'pxb_other' && target.loadKg === 120).length, 2);
  assert.equal(byBlock.targets.filter((target) => target.blockId === 'pxb_bench').every((target) => target.loadKg === 105), true);

  const defaultPrimary = evaluateProgression(evaluateInput({
    sets,
    context: { override: override({ weightKg: 110, reps: 5 }) },
  }));
  assert.equal(defaultPrimary.action, 'manual-selection');
  assert.equal(defaultPrimary.targets.filter((target) => target.blockId === 'pxb_bench' && target.loadKg === 110).length, 4);
  assert.equal(defaultPrimary.targets.filter((target) => target.blockId === 'pxb_other').every((target) => target.loadKg === 105), true);
  assert.equal(defaultPrimary.original.action, 'increase-reps');
});

test('independent defect 2: missing, extra, duplicate, block-mismatched and unrelated structured evidence cannot generate an increase', () => {
  const cases = [
    {
      label: 'sets 2,3,4 only (missing required set 1)',
      sets: [2, 3, 4].map((index) => ({ setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true })),
      warning: 'anchor-evidence:missing-anchor-set',
      detailKey: 'missingSetIds',
      detail: ['pxs_1'],
    },
    {
      label: 'valid 4 sets plus unmatched failed 2-rep set',
      sets: [
        { setId: 'pxs_1', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_2', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_3', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_4', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_bogus', class: 'working', reps: 2, loadKg: 105, completed: true },
      ],
      warning: 'anchor-evidence:unmatched-evidence-set',
      detailKey: 'extraSetIds',
      detail: ['pxs_bogus'],
    },
    {
      label: 'duplicate performed set identity',
      sets: [
        { setId: 'pxs_1', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_2', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_3', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_4', class: 'working', reps: 5, loadKg: 105, completed: true },
        { setId: 'pxs_4', class: 'working', reps: 2, loadKg: 105, completed: true },
      ],
      warning: 'anchor-evidence:duplicate-evidence-set',
      detailKey: 'setId',
      detail: 'pxs_4',
    },
    {
      label: 'cross-block performed identity',
      sets: [1, 2, 3, 4].map((index) => ({ blockId: index === 4 ? 'pxb_other' : 'pxb_bench', setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true })),
      warning: 'anchor-evidence:block-mismatch',
      detailKey: 'setId',
      detail: 'pxs_4',
    },
    {
      label: 'entirely unrelated performed identities',
      sets: [1, 2, 3, 4].map((index) => ({ setId: `pxs_other_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true })),
      warning: 'anchor-evidence:unmatched-evidence-set',
      detailKey: 'extraSetIds',
      detail: ['pxs_other_1', 'pxs_other_2', 'pxs_other_3', 'pxs_other_4'],
    },
  ];
  for (const testCase of cases) {
    const result = evaluateProgression(evaluateInput({ history: [makeOccurrence({ sets: testCase.sets })] }));
    assert.equal(result.action, 'maintain', testCase.label);
    assert.equal(result.status, 'held', testCase.label);
    assert.equal(anchors(result).every((target) => target.loadKg === 105), true, testCase.label);
    assert.ok(result.warnings.includes(testCase.warning), `${testCase.label}: ${result.warnings.join(',')}`);
    const excluded = result.evidence.excluded.find((item) => item.reasons?.includes(`anchor-${testCase.warning.split(':')[1]}`));
    assert.ok(excluded, `${testCase.label}: evidence exclusion present`);
    assert.deepEqual(excluded[testCase.detailKey], testCase.detail, testCase.label);
  }

  // Destination anchor duplicate identity is ambiguous, not matched positionally.
  const duplicateDest = destSets();
  duplicateDest[1] = makeSet({ setId: 'pxs_1', order: 1, loadKg: 105 });
  const ambiguous = evaluateProgression(evaluateInput({ sets: duplicateDest }));
  assert.equal(ambiguous.action, 'maintain');
  assert.ok(ambiguous.warnings.some((warning) => warning.includes('ambiguous-anchor-identity')));
});

test('independent defect 2: structured identity matching is one-to-one, order independent and permits genuine legacy fallback only with compatible structure', () => {
  // Reordered performed sets still map by exact identity.
  const structuredHistory = [makeOccurrence({
    sets: [
      { setId: 'pxs_4', class: 'working', reps: 4, loadKg: 105, completed: true },
      { setId: 'pxs_2', class: 'working', reps: 5, loadKg: 105, completed: true },
      { setId: 'pxs_1', class: 'working', reps: 5, loadKg: 105, completed: true },
      { setId: 'pxs_3', class: 'working', reps: 4, loadKg: 105, completed: true },
    ],
  })];
  const reordered = evaluateProgression(evaluateInput({ history: structuredHistory }));
  assert.equal(reordered.action, 'increase-reps');
  assert.equal(anchors(reordered).length, 4);

  // Genuine legacy evidence (no canonical set/block identities) may use positional mapping.
  const legacyHistory = [makeOccurrence({
    sets: [
      { class: 'warmup', reps: 10, loadKg: 40, completed: true },
      { class: 'working', reps: 5, loadKg: 105, completed: true },
      { class: 'working', reps: 5, loadKg: 105, completed: true },
      { class: 'working', reps: 5, loadKg: 105, completed: true },
      { class: 'working', reps: 5, loadKg: 105, completed: true },
    ],
  })];
  const legacy = evaluateProgression(evaluateInput({ history: legacyHistory }));
  assert.equal(legacy.action, 'increase-weight');
  assert.equal(anchors(legacy).every((target) => target.loadKg === 107.5), true);

  // Mixed canonical + identity-less evidence is rejected, not partially positionally matched.
  const mixedIds = evaluateProgression(evaluateInput({
    history: [makeOccurrence({
      sets: [
        { setId: 'pxs_1', class: 'working', reps: 5, loadKg: 105, completed: true },
        { class: 'working', reps: 5, loadKg: 105, completed: true },
        { class: 'working', reps: 5, loadKg: 105, completed: true },
        { class: 'working', reps: 5, loadKg: 105, completed: true },
      ],
    })],
  }));
  assert.equal(mixedIds.action, 'maintain');
  assert.ok(mixedIds.warnings.includes('anchor-evidence:missing-evidence-identity'));

  // Legacy evidence with the wrong shape/count cannot silently map across anchors.
  const legacyShort = evaluateProgression(evaluateInput({
    history: [makeOccurrence({
      sets: [1, 2, 3].map(() => ({ class: 'working', reps: 5, loadKg: 105, completed: true })),
    })],
  }));
  assert.equal(legacyShort.action, 'maintain');
  assert.ok(legacyShort.warnings.includes('anchor-evidence:legacy-anchor-count-mismatch'));

  // Repeated destination blocks cannot use unstructured legacy positional fallback.
  const repeatedSets = [
    ...destSets().slice(0, 2),
    makeSet({ blockId: 'pxb_second', setId: 'pxs_b1', order: 2, loadKg: 105 }),
    makeSet({ blockId: 'pxb_second', setId: 'pxs_b2', order: 3, loadKg: 105 }),
  ];
  const repeatedLegacy = evaluateProgression(evaluateInput({
    sets: repeatedSets,
    history: [makeOccurrence({
      sets: [1, 2, 3, 4].map(() => ({ class: 'working', reps: 5, loadKg: 105, completed: true })),
    })],
  }));
  assert.equal(repeatedLegacy.action, 'maintain');
  assert.ok(repeatedLegacy.warnings.includes('anchor-evidence:ambiguous-legacy-blocks'));
});

test('independent defect 2: repeated exercise blocks keep distinct identities and foreign-block evidence cannot contaminate the evaluated block', () => {
  const destinationSets = [
    makeSet({ blockId: 'pxb_block_a', setId: 'pxs_a1', order: 0, loadKg: 105 }),
    makeSet({ blockId: 'pxb_block_a', setId: 'pxs_a2', order: 1, loadKg: 105 }),
  ];
  const historySets = [
    { blockId: 'pxb_block_b', setId: 'pxs_b1', class: 'working', reps: 2, loadKg: 80, completed: true },
    { blockId: 'pxb_block_b', setId: 'pxs_b2', class: 'working', reps: 2, loadKg: 80, completed: true },
    { blockId: 'pxb_block_a', setId: 'pxs_a1', class: 'working', reps: 5, loadKg: 105, completed: true },
    { blockId: 'pxb_block_a', setId: 'pxs_a2', class: 'working', reps: 5, loadKg: 105, completed: true },
  ];
  const result = evaluateProgression(evaluateInput({
    sets: destinationSets,
    history: [makeOccurrence({
      targetSignature: 'bench-repeat',
      sets: historySets,
    })],
    destOverrides: { targetSignature: 'bench-repeat' },
    policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
    equipment: { ...EQUIPMENT, stepGuard: 'absolute' },
  }));
  assert.equal(result.action, 'increase-weight');
  assert.equal(anchors(result).every((target) => target.loadKg === 107.5), true);

  // A performed set carrying destination blockId but wrong set identity remains conflicting.
  const wrongSet = evaluateProgression(evaluateInput({
    sets: destinationSets,
    history: [makeOccurrence({
      targetSignature: 'bench-repeat',
      sets: [
        { blockId: 'pxb_block_a', setId: 'pxs_a1', class: 'working', reps: 5, loadKg: 105, completed: true },
        { blockId: 'pxb_block_a', setId: 'pxs_a2', class: 'working', reps: 5, loadKg: 105, completed: true },
        { blockId: 'pxb_block_a', setId: 'pxs_a3', class: 'working', reps: 2, loadKg: 105, completed: true },
      ],
    })],
    destOverrides: { targetSignature: 'bench-repeat' },
  }));
  assert.equal(wrongSet.action, 'maintain');
  assert.ok(wrongSet.warnings.includes('anchor-evidence:unmatched-evidence-set'));
});

test('independent defect 3: only the latest otherwise-comparable incomplete occurrence hard-blocks; older incomplete rows are excluded', () => {
  const olderIncomplete = makeOccurrence({
    id: 'ses_old_incomplete', date: '2026-12-07', complete: false,
    sets: [1, 2, 3, 4].map((index) => ({ setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: index !== 4 })),
  });
  const newerComplete = makeOccurrence({
    id: 'ses_new_complete', date: '2026-12-18', load: 105, reps: [5, 5, 5, 5],
    sets: [1, 2, 3, 4].map((index) => ({ setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true })),
  });
  const input = evaluateInput({ history: [olderIncomplete, newerComplete] });
  const result = evaluateProgression(input);
  assert.equal(result.action, 'increase-weight');
  assert.equal(result.status, 'actionable');
  assert.equal(result.evidence.latest.sessionOccurrenceId, 'ses_new_complete');
  assert.equal(result.evidence.blocked, null);
  assert.equal(anchors(result).every((target) => target.loadKg === 107.5), true);
  const excluded = result.evidence.excluded.find((item) => item.sessionOccurrenceId === 'ses_old_incomplete');
  assert.ok(excluded);
  assert.ok(excluded.reasons.includes('older-incomplete-session'));
  assert.ok(!result.warnings.some((warning) => warning.startsWith('incomplete-latest')));

  // Reversed input order produces the identical recommendation.
  const reversed = evaluateProgression(evaluateInput({ history: [newerComplete, olderIncomplete] }));
  assert.equal(JSON.stringify(reversed.targets), JSON.stringify(result.targets));
  assert.equal(reversed.recommendationId, result.recommendationId);

  // Genuinely latest incomplete occurrence still protects against older clean substitution.
  const latestIncomplete = makeOccurrence({ id: 'ses_latest_incomplete', date: '2026-12-19', complete: false });
  const blocked = evaluateProgression(evaluateInput({ history: [newerComplete, latestIncomplete] }));
  assert.equal(blocked.action, 'maintain');
  assert.equal(blocked.status, 'held');
  assert.equal(blocked.evidence.latest, null);
  assert.ok(blocked.warnings.some((warning) => warning.startsWith('incomplete-latest')));
});

test('independent defect 3: same-day ties, date ties and stall windows treat incomplete evidence deterministically', () => {
  const effective = { targetSignature: 'bench-3x5', conventionKey: 'weighted|standard|weighted' };
  const miss = (id, date, startedAt, complete = true, reps = [5, 4, 4]) => makeOccurrence({
    id, date, startedAt, complete, load: 100, reps, ...effective,
    dest: effective,
    sets: reps.map((r, index) => ({ setId: `pxs_${index + 1}`, class: 'working', reps: r, loadKg: 100, completed: complete ? true : index === 0 })),
  });
  const dest = destSets([{ loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }]);
  const evalAt = (history, destinationDate = '2026-12-15') => evaluateProgression(evaluateInput({
    sets: dest, history, destinationDate, destOverrides: effective,
    policy: { preset: 'double', useGoalBuffer: false },
  }));

  // Same date: the later-starting incomplete occurrence blocks even when the earlier one is complete.
  const sameDay = [
    miss('ses_morning', '2026-12-14', '2026-12-14T07:00:00.000Z', true),
    miss('ses_evening', '2026-12-14', '2026-12-14T18:00:00.000Z', false),
  ];
  const blocked = evalAt(sameDay);
  assert.equal(blocked.action, 'maintain');
  assert.ok(blocked.warnings.some((warning) => warning.startsWith('incomplete-latest')));
  const blockedReversed = evalAt([...sameDay].reverse());
  assert.equal(blockedReversed.evidence.blocked?.sessionOccurrenceId, 'ses_evening');
  assert.equal(blockedReversed.rule, blocked.rule);

  // Same date: the later-starting complete occurrence wins; earlier incomplete is excluded.
  const completeLater = [
    miss('ses_evening', '2026-12-14', '2026-12-14T18:00:00.000Z', true, [5, 5, 5]),
    miss('ses_morning', '2026-12-14', '2026-12-14T07:00:00.000Z', false),
  ];
  const allowed = evalAt(completeLater, '2026-12-15');
  assert.equal(allowed.action, 'increase-weight');
  assert.equal(allowed.evidence.latest.sessionOccurrenceId, 'ses_evening');
  assert.ok(allowed.evidence.excluded.some((item) => item.sessionOccurrenceId === 'ses_morning' && item.reasons.includes('older-incomplete-session')));

  // Date tie with no startedAt uses sessionOccurrenceId descending deterministically.
  const tieComplete = miss('ses_a', '2026-12-14', undefined, true, [5, 5, 5]);
  const tieIncomplete = miss('ses_b', '2026-12-14', undefined, false);
  for (const history of [[tieComplete, tieIncomplete], [tieIncomplete, tieComplete]]) {
    const tie = evalAt(history);
    assert.equal(tie.action, 'maintain');
    assert.equal(tie.evidence.blocked?.sessionOccurrenceId, 'ses_b');
  }

  // Older incomplete occurrence is excluded from stall windows, not treated as a miss or blocker.
  const stallHistory = [
    miss('ses_stall_3', '2026-12-11'),
    miss('ses_old_incomplete', '2026-12-08', '2026-12-08T08:00:00.000Z', false),
    miss('ses_stall_2', '2026-12-04'),
    miss('ses_stall_1', '2026-11-27'),
  ];
  const stalled = evalAt(stallHistory);
  assert.equal(stalled.evidence.stall.stalled, true);
  assert.equal(stalled.action, 'reduce-volume');
  assert.ok(stalled.evidence.excluded.some((item) => item.sessionOccurrenceId === 'ses_old_incomplete' && item.reasons.includes('older-incomplete-session')));
  assert.deepEqual(stalled.evidence.stall.sessionOccurrenceIds, ['ses_stall_3', 'ses_stall_2', 'ses_stall_1']);
});
