// @ts-check
// =============================================================================
// PUBLIC VERSION BUMP GATE (scripts/check-version-bump.mjs)
//
// Usage: node scripts/check-version-bump.mjs <baseSha> <headSha>
//
// Fails closed when a pull request changes production PWA or Android files
// without increasing package.json's public semantic version AND explicit
// androidVersionCode, or when either value moves backwards. Non-production
// (docs/tests/tooling) diffs need no bump. Run by the PR static verification
// job; `npm run verify` still checks the head version mirrors with `version:check`.
// =============================================================================
import { execFileSync } from 'node:child_process';
import { validateVersionProgression } from './lib/version-policy.mjs';

const [base, head] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(base || '') || !/^[0-9a-f]{40}$/.test(head || '')) {
  console.error('usage: node scripts/check-version-bump.mjs <baseSha> <headSha>');
  process.exit(2);
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

let baseVersion;
let headVersion;
let baseVersionCode;
let headVersionCode;
let changedFiles;
try {
  const basePkg = JSON.parse(git('show', `${base}:package.json`));
  const headPkg = JSON.parse(git('show', `${head}:package.json`));
  baseVersion = basePkg.version;
  headVersion = headPkg.version;
  baseVersionCode = basePkg.androidVersionCode;
  headVersionCode = headPkg.androidVersionCode;
  changedFiles = git('diff', '--name-only', '--no-renames', base, head)
    .split('\n').map((line) => line.trim()).filter(Boolean);
} catch (error) {
  console.error(`version bump check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const result = validateVersionProgression({
  baseVersion,
  headVersion,
  baseVersionCode,
  headVersionCode,
  changedFiles,
  allowLegacyTransition: true,
});
if (result.errors.length) {
  console.error('public version bump check FAILED:');
  for (const error of result.errors) console.error(`  - ${error}`);
  process.exit(1);
}
if (result.initialBaselineTransition) {
  console.log(`version bump check passed: initial pre-1.0 baseline ${baseVersion} -> ${headVersion} (versionCode ${baseVersionCode} -> ${headVersionCode})`);
} else if (result.bumped) {
  console.log(`version bump check passed: ${baseVersion} -> ${headVersion}, versionCode ${baseVersionCode} -> ${headVersionCode} (${result.productionFiles.length} production file(s) changed)`);
} else {
  console.log(`version bump check passed: ${baseVersion} unchanged, versionCode ${baseVersionCode} unchanged (no production application files changed)`);
}
