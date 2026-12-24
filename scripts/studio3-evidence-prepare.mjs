// @ts-check
// =============================================================================
// STUDIO 3.0 — local evidence preparation from a clean checkout
//
//   node scripts/studio3-evidence-prepare.mjs [--phase-a-only]
//
// Regenerates the gitignored exhaustive capture evidence in order:
//   1. Phase A baseline (0.39.0 runtime) + concepts + contact sheets
//   2. Phase B consolidated B+ captures/comparisons (requires Phase A baseline)
//   3. Phase B.1 captures/comparisons (requires baseline + Phase B)
//   4. Curated in-repo gallery (optimised, within the 10 MiB committed budget)
//
// Nothing in production is modified. Exhaustive captures stay untracked.
// =============================================================================
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const phaseAOnly = process.argv.includes('--phase-a-only');
const steps = [
  ['Phase A baseline/concepts/contact sheets', 'scripts/studio3-capture.mjs'],
  ...(phaseAOnly ? [] : [
    ['Phase B consolidated B+ captures', 'scripts/studio3p-capture.mjs'],
    ['Phase B.1 captures', 'scripts/studio3p1-capture.mjs'],
    ['Curated visual review gallery', 'scripts/studio3-gallery.mjs'],
  ]),
];
for (const [label, script] of steps) {
  console.log(`\n— ${label} (${script}) —`);
  const result = spawnSync(process.execPath, [path.join(ROOT, script)], { cwd: ROOT, stdio: 'inherit', env: process.env });
  if (result.status !== 0) {
    console.error(`Evidence preparation failed at step: ${label}`);
    process.exit(result.status || 1);
  }
}
console.log('\nStudio 3.0 local evidence preparation complete (exhaustive captures gitignored; gallery within budget).');
