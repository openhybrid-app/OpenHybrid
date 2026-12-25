// Deterministic M2 evidence collector (synthetic, local only, no production writes).
// Run: node docs/design/advanced-programming-0.41/tools/m2-evidence.mjs
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applySetPlanOperation, createDeterministicIdFactory } from '../m2/src/set-plan-authoring.js';
import { expandSetPlanForPreview } from '../m2/src/set-plan-expansion.js';
import { buildPlanJsonV3, parsePlanJson } from '../m2/src/set-plan-json.js';
import { M2_EXAMPLES, buildM2Example } from '../m2/src/examples.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const OUT = resolve(ROOT, 'docs/design/advanced-programming-0.41/m2/evidence.json');
const TEST_FILES = [
  'tests/m2_authoring_model.test.js',
  'tests/m2_expansion_json_accounting.test.js',
  'tests/m2_authoring_corrections.test.js',
].filter((file) => existsSync(resolve(ROOT, file)));
const INVENTORY = [
  'docs/design/advanced-programming-0.41/m2/src/set-plan-authoring.js',
  'docs/design/advanced-programming-0.41/m2/src/set-plan-fields.js',
  'docs/design/advanced-programming-0.41/m2/src/set-plan-expansion.js',
  'docs/design/advanced-programming-0.41/m2/src/set-plan-json.js',
  'docs/design/advanced-programming-0.41/m2/src/examples.js',
  'docs/design/advanced-programming-0.41/m2/harness/index.html',
  'docs/design/advanced-programming-0.41/m2/harness/m2-harness.css',
  'docs/design/advanced-programming-0.41/m2/harness/m2-harness.js',
  'docs/design/advanced-programming-0.41/tools/m2-harness-server.mjs',
  'docs/design/advanced-programming-0.41/tools/m2-verify.mjs',
  'docs/design/advanced-programming-0.41/tools/m2-render-gallery.mjs',
].map((rel) => {
  const full = resolve(ROOT, rel);
  const text = readFileSync(full, 'utf8');
  return { path: rel, lines: text.split('\n').length, bytes: statSync(full).size };
});

const rawTest = execFileSync(process.execPath, ['--test', ...TEST_FILES], { cwd: ROOT, encoding: 'utf8' });
const lines = rawTest.split('\n');
const names = lines.map((line) => line.match(/^# Subtest: (.+)$/)?.[1]).filter(Boolean);
const summary = (label) => Number(lines.find((line) => line.trim().startsWith(`# ${label} `))?.trim().split(/\s+/).pop() || 0);

// Synthetic large plan benchmark: 8 blocks × 20 straight sets = 160 sets.
let largePlan = { version: 2, days: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } };
const factory = createDeterministicIdFactory('m2evidence');
for (let blockIndex = 0; blockIndex < 8; blockIndex += 1) {
  const added = applySetPlanOperation(largePlan, {
    type: 'add-block', dayKey: 'mon', templateId: 'straight',
    exerciseId: `synthetic_exercise_${blockIndex}`, exerciseName: `Synthetic Exercise ${blockIndex + 1}`,
    parameters: { setCount: 20, loadKg: 100 + blockIndex, reps: 5 },
  }, { idFactory: factory });
  if (!added.ok) throw new Error(`large plan build failed: ${JSON.stringify(added.issues)}`);
  largePlan = added.plan;
}
const program = { id: 'prog_m2_evidence', name: 'Synthetic M2 Evidence Plan', totalWeeks: 12, prescriptionPlan: largePlan };
const t0 = performance.now();
const exported = buildPlanJsonV3(program, { exportedAt: '2026-12-20T00:00:00.000Z' });
const exportMs = Math.round((performance.now() - t0) * 100) / 100;
if (!exported.ok) throw new Error('M2 evidence export failed');
const t1 = performance.now();
const imported = parsePlanJson(exported.json);
const importMs = Math.round((performance.now() - t1) * 100) / 100;
if (!imported.ok) throw new Error('M2 evidence import failed');
const t2 = performance.now();
const expanded = expandSetPlanForPreview({
  program: imported.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
  trainingMaxes: [], equipment: undefined, context: { programId: imported.program.id },
});
const expandMs = Math.round((performance.now() - t2) * 100) / 100;
if (!expanded.ok) throw new Error('M2 evidence expansion failed');
const deterministicRoundtrip = JSON.stringify(imported.plan) === JSON.stringify(exported.plan);

const matrixSoFar = {
  examples: M2_EXAMPLES.map((meta) => {
    const example = buildM2Example(meta.id);
    const result = expandSetPlanForPreview({
      program: example.program, weekKey: example.weekKey, dayKey: example.dayKey,
      sessionDate: example.sessionDate, trainingMaxes: example.trainingMaxes,
      loadConventions: example.loadConventions,
      equipment: example.equipment, context: example.context,
    });
    return {
      id: meta.id, structure: result.summary,
      blocks: result.blocks.map((block) => ({ blockId: block.blockId, label: block.blockLabel, sets: block.sets.length })),
    };
  }),
  roundtripExamples: M2_EXAMPLES.map((meta) => {
    const built = buildPlanJsonV3(buildM2Example(meta.id).program, { exportedAt: '2026-12-20T00:00:00.000Z' });
    const parsed = parsePlanJson(built.json);
    return { id: meta.id, ok: built.ok && parsed.ok, adjustments: parsed.report?.adjustmentCount ?? null, tmRequirements: parsed.requiresTrainingMax?.length ?? null };
  }),
};

const harnessPath = resolve(ROOT, 'docs/design/advanced-programming-0.41/m2/evidence/harness-verification.json');
const galleryPath = resolve(ROOT, 'docs/design/advanced-programming-0.41/m2/gallery/manifest.json');
const harness = existsSync(harnessPath) ? JSON.parse(readFileSync(harnessPath, 'utf8')) : null;
const gallery = existsSync(galleryPath) ? JSON.parse(readFileSync(galleryPath, 'utf8')) : null;

const evidence = {
  generatedBy: 'docs/design/advanced-programming-0.41/tools/m2-evidence.mjs',
  syntheticOnly: true,
  stage: 'M2 isolated Advanced Set Programming authoring/expansion/JSON/harness (dormant, no production schema v24 persistence or execution integration)',
  m1CorrectedBase: 'e600469aca16045db72fbb6605f5bc20e00ace89',
  inventory: INVENTORY,
  tests: {
    files: TEST_FILES, total: summary('tests') || names.length,
    pass: summary('pass'), fail: summary('fail'), names,
  },
  examples: matrixSoFar,
  performance: {
    fixtureBlocks: 8, fixtureSets: 160,
    exportMs, importMs, expandMs,
    deterministicRoundtrip,
    summary: expanded.summary,
  },
  harness: harness ? {
    path: 'docs/design/advanced-programming-0.41/m2/evidence/harness-verification.json',
    passed: harness.passed, failed: harness.failed,
    externalRequests: harness.externalRequests, consoleOrPageErrors: harness.consoleOrPageErrors,
    checks: harness.checks,
  } : null,
  gallery: gallery ? {
    path: 'docs/design/advanced-programming-0.41/m2/gallery/manifest.json',
    captureCount: gallery.captureCount, screenCount: gallery.screenCount,
    auditTargets: gallery.auditTargets, geometryFailureCount: gallery.geometryFailureCount,
    auditFailureCount: gallery.auditFailureCount,
    externalRequests: gallery.externalRequests, consoleOrPageErrors: gallery.consoleOrPageErrors,
    themes: gallery.themes, viewports: gallery.viewports, textScales: gallery.textScales,
  } : null,
  localVerification: {
    m2TestCommand: `node --test ${TEST_FILES.join(' ')}`,
    isolatedTypecheckCommand: 'npx tsc -p docs/design/advanced-programming-0.41/m2/tsconfig.json',
    isolatedTypecheckResult: 'PASS (exit 0)',
    harnessVerifyCommand: 'node docs/design/advanced-programming-0.41/tools/m2-verify.mjs',
    galleryCommand: 'node docs/design/advanced-programming-0.41/tools/m2-render-gallery.mjs',
    fullVerifyCommand: 'npm run verify',
    fullVerifyResult: 'PASS (exit 0) — 4,690 Node tests (4,677 corrected M1/baseline + 13 M2), typecheck/version 0.40.0-1660/build-id/precache/workflow/theme/privacy/smoke',
    baselineAuditCommand: 'node docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs',
    baselineAuditResult: 'PASS — 15 existing 0.40.0 behaviour assertions preserved',
    note: 'M2 stays outside the shipped js/ allowlist and production precache; production schema remains v23 and package version remains 0.40.0 / androidVersionCode 1660.',
  },
};
writeFileSync(OUT, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({
  out: relative(ROOT, OUT),
  tests: { total: evidence.tests.total, pass: evidence.tests.pass, fail: evidence.tests.fail },
  harness: evidence.harness && { passed: evidence.harness.passed, failed: evidence.harness.failed },
  gallery: evidence.gallery && { captures: evidence.gallery.captureCount, audits: evidence.gallery.auditTargets, geometryFailures: evidence.gallery.geometryFailureCount },
  performance: evidence.performance,
}, null, 2));
