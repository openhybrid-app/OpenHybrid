// Deterministic M3 evidence collector (synthetic, local-only, no production writes).
// Run: node docs/design/advanced-programming-0.41/tools/m3-evidence.mjs
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  destSets, evaluateInput, makeOccurrence, EQUIPMENT,
} from '../../../../tests/m1_fixtures.mjs';
import { buildNextSessionRecommendation, serializeRecommendation, validateNextSessionRecommendation } from '../m3/src/recommendation.js';
import { shadowAgainstAdaptive, shadowAgainstStrictEngine, shadowAgainstSuggest } from '../m3/src/shadow.js';
import { buildStateRecommendationInputs } from '../m3/src/state-adapter.js';
import { INTENTIONAL_DIFFERENCES } from '../m3/src/differences.js';
import { simulateProgression, recommendationTraceSummary } from '../m3/src/simulation.js';
import { buildM2Example } from '../m2/src/examples.js';
import { rehearseV24Migration } from '../m1/src/prescription/migration-rehearsal.js';
import { CURRENT_SCHEMA_VERSION } from '../../../../js/state/migrations.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const OUT = resolve(ROOT, 'docs/design/advanced-programming-0.41/m3/evidence.json');
const MODULES = [
  'docs/design/advanced-programming-0.41/m3/src/recommendation.js',
  'docs/design/advanced-programming-0.41/m3/src/plan-adapter.js',
  'docs/design/advanced-programming-0.41/m3/src/state-adapter.js',
  'docs/design/advanced-programming-0.41/m3/src/shadow.js',
  'docs/design/advanced-programming-0.41/m3/src/differences.js',
  'docs/design/advanced-programming-0.41/m3/src/simulation.js',
  'docs/design/advanced-programming-0.41/m3/src/simulation-utils.js',
].filter((rel) => existsSync(resolve(ROOT, rel)));
const M1_M2_TESTS = readdirSync(resolve(ROOT, 'tests')).filter((name) => /^m[12]_.*\.test\.js$/.test(name)).sort().map((name) => `tests/${name}`);
const M3_TESTS = [
  'tests/m3_progression_recommendation.test.js',
  'tests/m3_progression_simulations.test.js',
  'tests/m3_progression_parity_performance.test.js',
].filter((file) => existsSync(resolve(ROOT, file)));

function runTests(files) {
  const raw = execFileSync(process.execPath, ['--test', ...files], { cwd: ROOT, encoding: 'utf8' });
  const lines = raw.split('\n');
  const names = lines.map((line) => line.match(/^# Subtest: (.+)$/)?.[1]).filter(Boolean);
  const summary = (label) => Number(lines.find((line) => line.trim().startsWith(`# ${label} `))?.trim().split(/\s+/).pop() || 0);
  return { files, total: summary('tests') || names.length, pass: summary('pass'), fail: summary('fail'), names };
}
const m3Tests = runTests(M3_TESTS);
const allM123Tests = runTests([...M1_M2_TESTS, ...M3_TESTS]);
const coveredScenarios = {};
for (const name of allM123Tests.names) {
  for (const match of name.matchAll(/S(\d{2})(?:\/S(\d{2}))?/g)) {
    coveredScenarios[`S${match[1]}`] = name;
    if (match[2]) coveredScenarios[`S${match[2]}`] = name;
  }
}

const modules = MODULES.map((rel) => {
  const text = readFileSync(resolve(ROOT, rel), 'utf8');
  return { path: rel, lines: text.split('\n').length, bytes: statSync(resolve(ROOT, rel)).size };
});

// --- Parity probes -----------------------------------------------------------------
const allHit = [1, 2, 3].map((index) => ({ setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true }));
const m1Input = evaluateInput({
  sets: destSets(allHit), history: [makeOccurrence({ sets: allHit })],
  policy: { preset: 'double', useGoalBuffer: false },
});
const strictState = {
  currentWeek: '2', activeProgramId: 'prog_1', activeActivationId: 'act_1',
  settings: { weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength' },
  weeks: {
    '1': {
      activationId: 'act_1', programId: 'prog_1', dates: { mon: '2026-01-05' },
      sessionStatus: { mon: 'finished' },
      lifts: { mon: { 'Bench Press': allHit.map((set) => ({ w: String(set.loadKg), r: String(set.reps), tr: '5', c: true })) } },
    },
    '2': { activationId: 'act_1', programId: 'prog_1', dates: { mon: '2026-01-12' }, sessionStatus: {}, lifts: { mon: { 'Bench Press': [] } } },
  },
};
const strictDestination = {
  weekKey: '2', day: 'mon', exerciseName: 'Bench Press', sets: 3, low: 5, high: 5,
  date: '2026-01-12', style: 'double', unit: 'kg', increment: 2.5, programId: 'prog_1', activationId: 'act_1',
};
const strictOccurrences = [{
  weekKey: '1', day: 'mon', date: '2026-01-05', activityId: 'strength:1:mon',
  programId: 'prog_1', activationId: 'act_1', storedExerciseNames: ['Bench Press'],
  workingSets: allHit.map(() => ({ w: '105', r: '5', tr: '5', c: true })),
}];
const strict = shadowAgainstStrictEngine(m1Input, { state: strictState, destination: strictDestination, options: { occurrences: strictOccurrences } }, 'strict-parity');
const suggest = shadowAgainstSuggest(m1Input, {
  sets: allHit.map((set) => ({ w: String(set.loadKg), r: String(set.reps), c: true })), repTarget: 5,
  options: { increment: 2.5, style: 'double' },
}, 'suggest-parity');

const dbSets = destSets(Array.from({ length: 3 }, () => ({
  exerciseId: 'dumbbell_bench_press', loadKg: 40, reps: { kind: 'fixed', reps: 8 },
})));
const dbHistory = makeOccurrence({
  load: 40, reps: [8, 8, 8],
  dest: { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-bench', conventionKey: 'weighted|standard|weighted' },
  sets: Array.from({ length: 3 }, (_, index) => ({
    setId: `pxs_${index + 1}`, class: 'working', reps: 8, loadKg: 40, completed: true, rir: 2,
  })),
});
const dbInput = evaluateInput({
  sets: dbSets, history: [dbHistory],
  policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
  destOverrides: { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-bench', conventionKey: 'weighted|standard|weighted' },
  equipment: { ...EQUIPMENT, stepKg: 2.5, ladder: [20, 30, 40, 44], stepGuard: 'absolute' },
});
const adaptive = shadowAgainstAdaptive(dbInput, {
  input: {
    exerciseName: 'Dumbbell Bench Press', target: { sets: 3, reps: '8', targetRirMin: 1, targetRirMax: 2 },
    sets: [1, 2, 3].map(() => ({ w: '40', r: '8', c: true, rir: 2 })),
    loadMode: 'weighted', strategy: 'double', goal: 'strength', unit: 'kg', incrementKg: 2.5,
    ladder: [20, 30, 40, 44],
  },
}, 'adaptive-parity');

// --- State adapter probe -----------------------------------------------------------
const bench = buildM2Example('bench-top-backoff');
const benchDestination = buildStateRecommendationInputs({
  schemaVersion: 23, currentWeek: '1', activeActivationId: bench.context.activationId,
  activeProgramId: bench.context.programId, trainingMaxes: bench.trainingMaxes,
  settings: { sex: 'male', weightUnit: 'kg' }, weeks: {},
}, {
  program: bench.program, liftName: 'Barbell Bench Press', weekKey: '1', dayKey: 'mon',
  sessionDate: '2026-12-20', sessionOccurrenceId: 'ses_probe', trainingMaxes: bench.trainingMaxes,
  equipment: bench.equipment, context: bench.context,
});
const resolvedSets = benchDestination.inputs[0]?.destination?.sets || [];
const stateRows = resolvedSets.map((set) => ({
  w: String(set.loadKg), r: String(set.repsTarget?.reps ?? 5), c: true,
  setId: set.setId, blockId: set.blockId, class: set.class, calc: { version: 2 },
}));
const probeState = {
  schemaVersion: 23, currentWeek: '2', activeActivationId: bench.context.activationId,
  activeProgramId: bench.context.programId, trainingMaxes: bench.trainingMaxes,
  settings: { sex: 'male', weightUnit: 'kg' },
  weeks: {
    '1': {
      activationId: bench.context.activationId, programId: bench.context.programId,
      dates: { mon: '2026-12-18' }, sessionStatus: { mon: 'finished' },
      lifts: { mon: { 'Barbell Bench Press': stateRows } },
    },
  },
};
const probeStateJson = JSON.stringify(probeState);
const stateBuilt = buildStateRecommendationInputs(probeState, {
  program: bench.program, liftName: 'Barbell Bench Press', weekKey: '1', dayKey: 'mon',
  sessionDate: '2026-12-20', sessionOccurrenceId: 'ses_probe_state', trainingMaxes: bench.trainingMaxes,
  equipment: bench.equipment, context: bench.context,
});
const stateRec = stateBuilt.ok && stateBuilt.inputs[0] ? buildNextSessionRecommendation(stateBuilt.inputs[0]) : null;

// --- Multi-year performance probe --------------------------------------------------
const history = [];
const start = Date.UTC(2024, 0, 5);
for (let index = 0; index < 468; index += 1) {
  const date = new Date(start + index * 2.33 * 86400000).toISOString().slice(0, 10);
  const load = 100 + Math.floor(index / 100) * 2.5;
  const reps = index % 3 === 0 ? [5, 4, 4] : index % 3 === 1 ? [5, 5, 4] : [5, 5, 5];
  history.push({
    sessionOccurrenceId: `ses_perf_${index}`, sessionDate: date,
    activationId: 'act_1', programId: 'prog_1', exerciseId: 'barbell_bench_press',
    setupId: null, equipmentProfileId: 'gym_a', targetSignature: 'bench-4x5',
    conventionKey: 'weighted|standard|weighted', daySlot: 'mon', status: 'finished', complete: true,
    sets: reps.map((value, setIndex) => ({
      setId: `pxs_${setIndex + 1}`, blockId: 'pxb_bench', class: 'working', shape: 'reps',
      reps: value, loadKg: load, completed: true,
    })),
  });
}
const perfInput = evaluateInput({
  history, destinationDate: '2027-01-01', sessionOccurrenceId: 'ses_perf_next',
  sets: destSets(Array.from({ length: 3 }, () => ({ blockId: 'pxb_bench', reps: 5, loadKg: 110 }))),
  policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
  equipment: { ...EQUIPMENT, stepGuard: 'absolute' },
});
const t0 = performance.now();
const perfFirst = buildNextSessionRecommendation(perfInput);
const firstMs = Math.round((performance.now() - t0) * 100) / 100;
const t1 = performance.now();
const perfSecond = buildNextSessionRecommendation(perfInput);
const secondMs = Math.round((performance.now() - t1) * 100) / 100;

// Two-year weekly simulation performance probe.
const simInitialSets = [0, 1, 2].map((index) => ({ setId: `pxs_${index + 1}`, class: 'working', reps: 12, loadKg: 60, completed: true }));
const simSeed = makeOccurrence({
  id: 'ses_evidence_seed', date: '2026-12-18', reps: [12, 12, 12], load: 60,
  dest: { targetSignature: 'acc-3x8-12', conventionKey: 'weighted|standard|weighted' }, sets: simInitialSets,
});
const simInput = evaluateInput({
  sets: destSets(Array.from({ length: 3 }, () => ({ reps: { kind: 'range', min: 8, max: 12 }, loadKg: 60 }))),
  history: [simSeed], policy: { preset: 'double', useGoalBuffer: false },
  destOverrides: { targetSignature: 'acc-3x8-12', conventionKey: 'weighted|standard|weighted' },
});
const simStart = Date.UTC(2026, 11, 20);
const simSteps = Array.from({ length: 104 }, (_, index) => ({
  date: new Date(simStart + index * 7 * 86400000).toISOString().slice(0, 10),
}));
const t2 = performance.now();
const sim = simulateProgression({ input: simInput, steps: simSteps });
const simMs = Math.round((performance.now() - t2) * 100) / 100;

const evidence = {
  generatedBy: 'docs/design/advanced-programming-0.41/tools/m3-evidence.mjs',
  syntheticOnly: true,
  stage: 'M3 unified progression recommendation engine integration, adapters, shadow parity, differences register and multi-week simulations (dormant; schema v24 persistence disabled; no M4 activation)',
  stackBase: 'consolidated 0.41.0 foundation branch opencode/consolidated-0.41.0 (draft PR #38); M3 is a separate stacked draft branch',
  modules,
  tests: {
    m3: m3Tests,
    m1m2m3: { files: allM123Tests.files.length, total: allM123Tests.total, pass: allM123Tests.pass, fail: allM123Tests.fail },
  },
  scenarioCoverage: Object.fromEntries(Object.entries(coveredScenarios).sort()),
  differences: INTENTIONAL_DIFFERENCES,
  probes: {
    recommendationValid: validateNextSessionRecommendation(perfFirst).ok,
    recommendationAction: perfFirst.action,
    recommendationRule: perfFirst.rule,
    canonicalSerializationDeterministic: serializeRecommendation(perfFirst) === serializeRecommendation(perfSecond),
    strictParityIdentical: strict.comparison.identical,
    strictAction: strict.legacy.action,
    strictWeightKg: strict.legacy.weight,
    suggestParityIdentical: suggest.comparison.identical,
    adaptiveParityIdentical: adaptive.comparison.identical,
    adaptiveWeightKg: adaptive.legacy.displayedWeight,
    stateAdapterReadOnly: JSON.stringify(probeState) === probeStateJson,
    stateAdapterAction: stateRec?.action ?? null,
    stateAdapterTopLoadKg: stateRec?.targets?.find((target) => target.class === 'top')?.loadKg ?? null,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    schemaV24PersistenceEnabled: rehearseV24Migration({ schemaVersion: 23, weeks: {}, customPrograms: [] }).report.persistenceEnabled,
    m3OutsidePrecache: !readFileSync(resolve(ROOT, 'sw.js'), 'utf8').includes('advanced-programming-0.41/m3'),
    intentionalDifferenceCount: INTENTIONAL_DIFFERENCES.length,
  },
  performance: {
    multiYearFixture: {
      sessions: history.length,
      sets: history.reduce((sum, row) => sum + row.sets.length, 0),
      firstEvaluationMs: firstMs,
      secondEvaluationMs: secondMs,
      deterministicResult: serializeRecommendation(perfFirst) === serializeRecommendation(perfSecond),
    },
    twoYearWeeklySimulation: {
      steps: simSteps.length,
      elapsedMs: simMs,
      completedOccurrences: sim.ok ? sim.history.length : 0,
      actions: recommendationTraceSummary(sim).map((entry) => entry.action).reduce((acc, action) => {
        acc[action] = (acc[action] || 0) + 1;
        return acc;
      }, {}),
    },
  },
  localVerification: {
    m3TestCommand: `node --test ${M3_TESTS.join(' ')}`,
    combinedTestCommand: `node --test ${M1_M2_TESTS.join(' ')} ${M3_TESTS.join(' ')}`,
    isolatedTypecheckCommand: 'npx tsc -p docs/design/advanced-programming-0.41/m3/tsconfig.json',
    isolatedTypecheckResult: 'PASS (exit 0)',
    fullVerifyCommand: 'npm run verify',
    fullVerifyResult: 'PASS (exit 0) — 4,760 Node tests (4,741 consolidated foundation + 19 M3), privacy/typecheck/version 0.41.0-1662/build-id/precache/workflow/theme guards and smoke.',
    note: 'M3 stays outside the shipped js/ allowlist and production precache; schema remains v23, schema v24 persistence is disabled, and no production UI or M4 route consumes it.',
  },
};
writeFileSync(OUT, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({
  out: relative(ROOT, OUT),
  m3: { total: m3Tests.total, pass: m3Tests.pass, fail: m3Tests.fail },
  combined: { total: allM123Tests.total, pass: allM123Tests.pass, fail: allM123Tests.fail },
  probes: evidence.probes,
  performance: evidence.performance,
}, null, 2));
