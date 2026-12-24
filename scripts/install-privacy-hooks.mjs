// @ts-check
// =============================================================================
// LOCAL PRIVACY HOOK AND IDENTITY INSTALLER
//
//   node scripts/install-privacy-hooks.mjs             # install idempotently
//   node scripts/install-privacy-hooks.mjs --check     # verify only
//   node scripts/install-privacy-hooks.mjs --root <dir>
//
// Installs repository-local project identity, a private (Git-metadata-only)
// snapshot of pre-existing local identifiers, and worktree-local core.hooksPath
// `.githooks` for pre-commit, commit-msg and pre-push privacy gates.
// =============================================================================
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  APPROVED_PROJECT_IDENTITY, collectInstallSnapshotTokens, privateDenyFilePath,
} from './lib/privacy-scan.mjs';

const argv = process.argv.slice(2);
const argValue = (name) => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] || '' : '';
};
const checkOnly = argv.includes('--check');
const cwd = path.resolve(argValue('--root') || process.cwd());
const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
let root;
try { root = git(['rev-parse', '--show-toplevel']); }
catch {
  console.error('Not inside a Git work tree.');
  process.exit(1);
}
const hooks = ['pre-commit', 'commit-msg', 'pre-push'];
const hookDir = path.join(root, '.githooks');

function verify() {
  const failures = [];
  for (const name of hooks) {
    const file = path.join(hookDir, name);
    if (!existsSync(file)) failures.push(`missing hook ${name}`);
    else if (!statSync(file).isFile()) failures.push(`hook ${name} is not a file`);
    else if ((statSync(file).mode & 0o111) === 0) failures.push(`hook ${name} is not executable`);
  }
  const localName = execFileSync('git', ['config', '--local', '--get', 'user.name'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().toString();
  const localEmail = execFileSync('git', ['config', '--local', '--get', 'user.email'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().toString();
  if (localName !== APPROVED_PROJECT_IDENTITY.name) failures.push('repository-local user.name is not the approved project identity');
  if (localEmail.toLowerCase() !== APPROVED_PROJECT_IDENTITY.email) failures.push('repository-local user.email is not the approved project identity');
  let hooksPath = '';
  try { hooksPath = execFileSync('git', ['config', '--get', 'core.hooksPath'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().toString(); } catch { hooksPath = ''; }
  if (hooksPath !== '.githooks') failures.push('effective core.hooksPath is not .githooks');
  const privateFile = privateDenyFilePath(root);
  if (!existsSync(privateFile)) failures.push('private identifier snapshot is missing');
  else {
    try {
      const parsed = JSON.parse(readFileSync(privateFile, 'utf8'));
      if (!Array.isArray(parsed?.tokens)) failures.push('private identifier snapshot is malformed');
    } catch { failures.push('private identifier snapshot is malformed'); }
  }
  return failures;
}

if (checkOnly) {
  const failures = verify();
  if (failures.length) {
    console.error('Local privacy setup check FAILED:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log('Local privacy setup OK — repository-local identity, private snapshot and pre-commit/commit-msg/pre-push hooks verified.');
  process.exit(0);
}

// Snapshot existing local/private identifiers BEFORE changing identity.
const tokens = collectInstallSnapshotTokens(root);
writeFileSync(privateDenyFilePath(root), `${JSON.stringify({ tokens }, null, 2)}\n`, { mode: 0o600 });
try { chmodSync(privateDenyFilePath(root), 0o600); } catch { /* best-effort permissions */ }

git(['config', '--local', 'extensions.worktreeConfig', 'true']);
git(['config', '--local', 'user.name', APPROVED_PROJECT_IDENTITY.name]);
git(['config', '--local', 'user.email', APPROVED_PROJECT_IDENTITY.email]);
git(['config', '--worktree', 'core.hooksPath', '.githooks']);
for (const name of hooks) {
  const file = path.join(hookDir, name);
  if (!existsSync(file)) {
    console.error(`Cannot install hooks: missing ${path.relative(root, file)}`);
    process.exit(1);
  }
  try { chmodSync(file, 0o755); } catch { /* Windows compatibility */ }
}
const failures = verify();
if (failures.length) {
  console.error('Local privacy setup FAILED:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('Local privacy setup installed — repository-local identity configured, private snapshot retained in Git metadata, and pre-commit/commit-msg/pre-push hooks active via .githooks.');
