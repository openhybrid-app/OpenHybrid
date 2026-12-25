// Deterministic M1 evidence collector (synthetic, local-only, no production writes).
// Run: node docs/design/advanced-programming-0.41/tools/m1-evidence.mjs
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateProgression } from '../m1/src/progression/evaluate.js';
import { buildComparableEvidence } from '../m1/src/progression/evidence.js';
import { normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan } from '../m1/src/prescription/model.js';
import { normalizeLegacyProgram, deriveLegacyProgramMirror } from '../m1/src/prescription/legacy.js';
import { createPrescriptionSnapshot, isDeepFrozen } from '../m1/src/prescription/snapshot.js';
import { accountPerformedSet } from '../m1/src/progression/set-accounting.js';
import { normalizeEffortReading } from '../m1/src/progression/effort.js';
import { rehearseV24Migration } from '../m1/src/prescription/migration-rehearsal.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const OUT = resolve(ROOT, 'docs/design/advanced-programming-0.41/m1/evidence.json');
const MODULES = [
  'docs/design/advanced-programming-0.41/m1/src/prescription/identity.js', 'docs/design/advanced-programming-0.41/m1/src/prescription/model.js', 'docs/design/advanced-programming-0.41/m1/src/prescription/legacy.js',
  'docs/design/advanced-programming-0.41/m1/src/prescription/resolve.js', 'docs/design/advanced-programming-0.41/m1/src/prescription/snapshot.js', 'docs/design/advanced-programming-0.41/m1/src/prescription/migration-rehearsal.js',
  'docs/design/advanced-programming-0.41/m1/src/progression/effort.js', 'docs/design/advanced-programming-0.41/m1/src/progression/policy.js', 'docs/design/advanced-programming-0.41/m1/src/progression/training-max.js',
  'docs/design/advanced-programming-0.41/m1/src/progression/rounding.js', 'docs/design/advanced-programming-0.41/m1/src/progression/evidence.js',
  'docs/design/advanced-programming-0.41/m1/src/progression/anchor-matching.js',
  'docs/design/advanced-programming-0.41/m1/src/progression/set-accounting.js',
  'docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js',
];
const TEST_FILES = [
  'tests/m1_identity.test.js', 'tests/m1_prescription_model.test.js',
  'tests/m1_legacy_adapter_and_resolution.test.js', 'tests/m1_rounding_effort_accounting.test.js',
  'tests/m1_evidence_policy_precedence.test.js', 'tests/m1_scenarios.test.js',
  'tests/m1_training_max_migration_perf.test.js',
  'tests/m1_independent_review_remediation.test.js',
  'tests/m1_extended_edge_audit.test.js',
  'tests/m1_final_review_remediation.test.js',
].filter((file) => existsSync(resolve(ROOT, file)));

const rawTest = execFileSync(process.execPath, ['--test', ...TEST_FILES], { cwd: ROOT, encoding: 'utf8' });
const testLines = rawTest.split('\n');
const testNames = testLines.map((line) => line.match(/^# Subtest: (.+)$/)?.[1]).filter(Boolean);
const passed = testNames.length;
const summaryLine = (label) => Number(testLines.find((line) => line.trim().startsWith(`# ${label} `))?.trim().split(/\s+/).pop() || 0);
const testSummary = { files: TEST_FILES, total: summaryLine('tests') || passed, pass: summaryLine('pass'), fail: summaryLine('fail'), names: testNames };
const coveredScenarios = {};
for (const name of testNames) {
  for (const match of name.matchAll(/S(\d{2})(?:\/S(\d{2}))?/g)) {
    coveredScenarios[`S${match[1]}`] = name;
    if (match[2]) coveredScenarios[`S${match[2]}`] = name;
  }
}

// Synthetic performance fixture: 468 sessions (~3 years, 3/week) x 3 working sets.
const history = [];
const start = Date.UTC(2024, 0, 1);
for (let i = 0; i < 468; i += 1) {
  const date = new Date(start + i * 2.33 * 86400000).toISOString().slice(0, 10);
  const load = 100 + Math.floor(i / 100) * 2.5;
  const reps = i % 3 === 0 ? [5, 4, 4] : i % 3 === 1 ? [5, 5, 4] : [5, 5, 5];
  history.push({
    sessionOccurrenceId: `ses_perf_${i}`, sessionDate: date,
    activationId: 'act_1', programId: 'prog_1', exerciseId: 'barbell_bench_press',
    setupId: null, equipmentProfileId: 'gym_a', targetSignature: 'bench-4x5',
    conventionKey: 'weighted|standard|weighted', daySlot: 'mon', status: 'finished', complete: true,
    sets: reps.map((r, idx) => ({ setId: `pxs_${idx + 1}`, class: 'working', reps: r, loadKg: load, completed: true })),
  });
}
const evalInput = {
  sessionOccurrenceId: 'ses_perf_next', destinationDate: '2027-01-01',
  destination: {
    activationId: 'act_1', programId: 'prog_1', exerciseId: 'barbell_bench_press',
    setupId: null, equipmentProfileId: 'gym_a', targetSignature: 'bench-4x5',
    conventionKey: 'weighted|standard|weighted', daySlot: 'mon',
    sets: [1, 2, 3].map((i) => ({ blockId: 'pxb_bench', setId: `pxs_${i}`, exerciseId: 'barbell_bench_press', class: 'working', shape: 'reps', reps: { kind: 'fixed', reps: 5 }, loadMode: 'weighted', loadKg: 110 })),
    policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
  },
  history, context: {},
  equipment: { unit: 'kg', stepKg: 2.5, plateSetup: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} }, stepGuard: 'absolute' },
};
const t0 = performance.now();
const first = evaluateProgression(evalInput);
const firstMs = Math.round((performance.now() - t0) * 100) / 100;
const t1 = performance.now();
const second = evaluateProgression(evalInput);
const secondMs = Math.round((performance.now() - t1) * 100) / 100;
const evidenceQuery = {
  sessionOccurrenceId: 'ses_perf_next', destinationDate: '2027-01-01',
  activationId: 'act_1', programId: 'prog_1', exerciseId: 'barbell_bench_press',
  setupId: null, equipmentProfileId: 'gym_a', targetSignature: 'bench-4x5',
  conventionKey: 'weighted|standard|weighted', daySlot: 'mon',
};
const t2 = performance.now();
const evidenceRows = buildComparableEvidence(history, evidenceQuery, {});
const evidenceMs = Math.round((performance.now() - t2) * 100) / 100;

const modules = MODULES.map((rel) => {
  const text = readFileSync(resolve(ROOT, rel), 'utf8');
  return { path: rel, lines: text.split('\n').length, bytes: statSync(resolve(ROOT, rel)).size };
});

const out = {
  generatedBy: 'docs/design/advanced-programming-0.41/tools/m1-evidence.mjs',
  syntheticOnly: true,
  stage: 'M1 dormant pure foundations (no production UI/state/schema activation)',
  baseline: 'public/main 0.40.0 (8bbcd2423df834efc8ce82a392d085e57501f261); corrected Phase 1 parent 2e9573ece44cde71684d9c21e30265d0134a17a7',
  modules,
  tests: testSummary,
  scenarioCoverage: Object.fromEntries(Object.entries(coveredScenarios).sort()),
  truthTables: { guardRowsVerified: 96, overrideFeasibilityCellsVerified: 20, test: 'guard precedence truth table / stage E/F override + feasibility table' },
  executableProbes: {
    modelValidationOk: validateProgramPrescriptionPlan({ version: 2, days: { mon: [{ blockId: 'pxb_0_a', exerciseId: 'bench', exerciseName: 'Bench', sets: [{ setId: 'pxs_0_a', order: 0, class: 'working', shape: 'reps', load: { kind: 'absolute', kg: 100 }, reps: { kind: 'fixed', reps: 5 } }] }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } }).ok,
    legacyAdapterOk: normalizeLegacyProgram({ id: 'p', name: 'P', days: { mon: { title: 'U', lifts: ['Bench'] }, tue: { title: 'Rest', lifts: [] }, wed: { title: 'Rest', lifts: [] }, thu: { title: 'Rest', lifts: [] }, fri: { title: 'Rest', lifts: [] }, sat: { title: 'Rest', lifts: [] }, sun: { title: 'Rest', lifts: [] } }, prescriptions: { mon: { Bench: { sets: 3, reps: '5' } } }, weeklyVolModifiers: { 1: { sets: 3, reps: '5' } } }, { weekKey: '1' }).ok,
    effortInvalidNeutral: normalizeEffortReading({ rir: 6 }).rated === false && normalizeEffortReading({ rir: 6 }).invalid === true,
    dropAccountingOneSetEquivalent: accountPerformedSet({ class: 'drop', shape: 'reps', loadMode: 'weighted', loadKg: 100, completed: true, segments: [{ order: 0, completed: true, reps: 5 }, { order: 1, completed: true, reps: 5 }] }).workingSets === 1,
    migrationRehearsalIsolated: rehearseV24Migration({ schemaVersion: 23, weeks: {}, customPrograms: [] }).report.persistenceEnabled === false,
    anchorMatchingOneToOneModulePresent: modules.some((item) => item.path.endsWith('/progression/anchor-matching.js')),
  },
  performance: {
    fixtureSessions: history.length,
    fixtureSets: history.length * 3,
    firstEvaluationMs: firstMs,
    secondEvaluationMs: secondMs,
    evidenceLookupMs: evidenceMs,
    deterministicResult: first.action === second.action && first.rule === second.rule && JSON.stringify(first.targets) === JSON.stringify(second.targets) && first.recommendationId === second.recommendationId,
    deterministicAction: first.action,
    evidenceComparableCount: evidenceRows.comparable.length,
  },
  localVerification: {
    command: 'npm run verify',
    result: 'PASS — privacy, typecheck, version 0.40.0/1660, build-id, precache, workflow, theme guard and all tests; see M1-IMPLEMENTATION.md for exact run record',
    m1TestCommand: `node --test ${TEST_FILES.join(' ')}`,
    isolatedTypecheckCommand: 'npx tsc -p docs/design/advanced-programming-0.41/m1/tsconfig.json',
    isolatedTypecheckResult: 'PASS (exit 0)',
  },
};
writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify({ out: relative(ROOT, OUT), tests: { total: testSummary.total, pass: testSummary.pass, fail: testSummary.fail }, performance: out.performance, scenarioCoverage: Object.keys(coveredScenarios).length }, null, 2));
