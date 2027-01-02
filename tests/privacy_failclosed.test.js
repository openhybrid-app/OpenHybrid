// =============================================================================
// FAIL-CLOSED PRIVACY INSPECTION & PRE-PUSH FORMAT COVERAGE FIXTURES
//
// Synthetic fixtures only. Proves mandatory Git failures never look like empty
// successful scans and every non-deletion pre-push ref update is inspected or
// explicitly rejected.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PrivacyInspectionError, changedPaths, inspectGit, listTree, readGitBlobs,
  scanCommit, scanCommitRange, scanTag,
} from '../scripts/lib/privacy-git.mjs';

const SOURCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLASH = String.fromCharCode(47);
const syntheticPath = () => [SLASH, 'Users', 'synthetic-person', 'project', 'secret.txt'].join(SLASH);
const missingSha = () => 'f'.repeat(40);
const missingRemoteSha = () => 'e'.repeat(40);
const syntheticEmail = () => ['synthetic.legacy', 'example.invalid'].join('@');

function run(cmd, args, options = {}) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    ...options,
    env: { ...process.env, ...(options.env || {}) },
  });
}

function git(cwd, args, options = {}) {
  const result = run('git', args, { cwd, ...options });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr || result.stdout}`);
  return result;
}

function copyScripts(work) {
  mkdirSync(path.join(work, 'scripts/lib'), { recursive: true });
  for (const file of [
    'scripts/lib/privacy-scan.mjs', 'scripts/lib/privacy-git.mjs', 'scripts/privacy-check.mjs',
  ]) copyFileSync(path.join(SOURCE_ROOT, file), path.join(work, file));
}

function makeRepo() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'openhybrid-privacy-failclosed-'));
  copyScripts(root);
  git(root, ['init', '-q', '-b', 'main']);
  git(root, ['config', '--local', 'user.name', 'OpenHybrid']);
  git(root, ['config', '--local', 'user.email', 'noreply@openhybrid.app']);
  writeFileSync(path.join(root, 'README.md'), 'base\n');
  git(root, ['add', 'README.md']);
  git(root, ['commit', '-q', '-m', 'chore: base']);
  const base = git(root, ['rev-parse', 'HEAD']).stdout.trim();
  return { root, base };
}

function cleanup(repo) {
  try { rmSync(repo.root, { recursive: true, force: true }); } catch { /* best effort */ }
}

function cli(repo, args, input = '') {
  return run(process.execPath, ['scripts/privacy-check.mjs', ...args], { cwd: repo.root, input });
}

function assertInspectionError(fn, rule) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof PrivacyInspectionError, `expected PrivacyInspectionError, got ${error}`);
    assert.equal(error.rule, rule);
    return true;
  });
}

test('blob batch reader returns every staged blob across bounded Git batches', () => {
  const repo = makeRepo();
  try {
    const shas = [];
    for (let i = 0; i < 270; i += 1) {
      const created = spawnSync('git', ['hash-object', '-w', '--stdin'], {
        cwd: repo.root, input: `synthetic fixture ${i}\n`, encoding: 'utf8',
      });
      assert.equal(created.status, 0, created.stderr);
      shas.push(created.stdout.trim());
    }
    const blobs = readGitBlobs(repo.root, [...shas, shas[0]]);
    assert.equal(blobs.size, 270, 'deduplicates and reads across batch boundaries');
    assert.equal(blobs.get(shas[0]).toString('utf8'), 'synthetic fixture 0\n');
    assert.equal(blobs.get(shas[269]).toString('utf8'), 'synthetic fixture 269\n');
    assertInspectionError(() => readGitBlobs(repo.root, [missingSha()]), 'blob-read-failed');
  } finally { cleanup(repo); }
});

test('mandatory Git operations fail closed instead of returning empty successful results', () => {
  const repo = makeRepo();
  try {
    assertInspectionError(() => changedPaths(repo.root, missingSha()), 'changed-path-enumeration-failed');
    assertInspectionError(() => listTree(repo.root, missingSha()), 'tree-read-failed');
    assertInspectionError(() => readGitBlobs(repo.root, [missingSha()]), 'blob-read-failed');
    assertInspectionError(() => scanCommit(repo.root, missingSha(), { personalTokens: [] }), 'commit-metadata-read-failed');
    assertInspectionError(() => scanCommitRange(repo.root, repo.base, missingSha(), { personalTokens: [] }), 'commit-range-resolution-failed');
    assertInspectionError(() => scanCommitRange(repo.root, 'not-a-sha', repo.base, { personalTokens: [] }), 'commit-range-resolution-failed');
    assertInspectionError(() => scanTag(repo.root, 'refs/tags/does-not-exist'), 'tag-resolution-failed');
    assertInspectionError(() => inspectGit(repo.root, ['cat-file', '-e', missingSha()], 'explicit-check-failed'), 'explicit-check-failed');

    const empty = scanCommitRange(repo.root, repo.base, repo.base, { personalTokens: [] });
    assert.deepEqual(empty, { commitCount: 0, findings: [] }, 'base==head is a legitimate empty range');
  } finally { cleanup(repo); }
});

test('CLI commit-range failures fail closed while a legitimate empty range passes', () => {
  const repo = makeRepo();
  try {
    const failed = cli(repo, [`--base=${repo.base}`, `--head=${missingSha()}`]);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /inspection \[commit-range-resolution-failed\]/);
    assert.equal(failed.stderr.includes(missingSha()), false);

    const malformed = cli(repo, ['--base=bad', `--head=${repo.base}`]);
    assert.notEqual(malformed.status, 0);
    assert.match(malformed.stderr, /malformed-base-or-head-sha/);

    const empty = cli(repo, [`--base=${repo.base}`, `--head=${repo.base}`]);
    assert.equal(empty.status, 0, empty.stderr);
    assert.match(empty.stdout, /Privacy check PASS/);
    assert.match(empty.stdout, /tree clean/);
  } finally { cleanup(repo); }
});

test('pre-push inspects branch updates, lightweight tags and deletions', () => {
  const repo = makeRepo();
  try {
    writeFileSync(path.join(repo.root, 'clean.txt'), 'clean update\n');
    git(repo.root, ['add', 'clean.txt']);
    git(repo.root, ['commit', '-q', '-m', 'chore: clean update']);
    const cleanUpdate = git(repo.root, ['rev-parse', 'HEAD']).stdout.trim();

    const update = cli(repo, ['--pre-push', 'origin', 'https://example.invalid/remote.git'],
      `refs/heads/main ${cleanUpdate} refs/heads/main ${repo.base}\n`);
    assert.equal(update.status, 0, update.stderr);
    assert.match(update.stdout, /1 commit\(s\)/);
    assert.match(update.stdout, /0 deletion\(s\)/);

    const lightweight = cli(repo, ['--pre-push', 'origin', 'https://example.invalid/remote.git'],
      `refs/tags/v0.0.1 ${cleanUpdate} refs/tags/v0.0.1 ${'0'.repeat(40)}\n`);
    assert.equal(lightweight.status, 0, lightweight.stderr);
    assert.match(lightweight.stdout, /1 tag\(s\)/);

    const deletion = cli(repo, ['--pre-push', 'origin', 'https://example.invalid/remote.git'],
      `(delete) ${'0'.repeat(40)} refs/tags/v0.0.1 ${cleanUpdate}\n`);
    assert.equal(deletion.status, 0, deletion.stderr);
    assert.match(deletion.stdout, /1 deletion\(s\)/);
    assert.match(deletion.stdout, /0 commit\(s\)/);
  } finally { cleanup(repo); }
});

test('pre-push blocks sensitive intermediate content in existing-branch update ranges', () => {
  const repo = makeRepo();
  try {
    git(repo.root, ['switch', '-q', '-c', 'bad-update']);
    writeFileSync(path.join(repo.root, 'secret.txt'), `${syntheticPath()}\n`);
    git(repo.root, ['add', 'secret.txt']);
    git(repo.root, ['commit', '-q', '--no-verify', '-m', 'test: sensitive update']);
    const bad = git(repo.root, ['rev-parse', 'HEAD']).stdout.trim();
    writeFileSync(path.join(repo.root, 'secret.txt'), 'now clean\n');
    git(repo.root, ['add', 'secret.txt']);
    git(repo.root, ['commit', '-q', '--no-verify', '-m', 'test: cleanup update']);

    const update = cli(repo, ['--pre-push', 'origin', 'https://example.invalid/remote.git'],
      `refs/heads/feature ${git(repo.root, ['rev-parse', 'HEAD']).stdout.trim()} refs/heads/feature ${repo.base}\n`);
    assert.notEqual(update.status, 0);
    assert.match(update.stderr + update.stdout, new RegExp(`commit ${bad.slice(0, 10)}`));
    assert.match(update.stderr + update.stdout, /\[personal-home-path\]/);
    assert.equal((update.stderr + update.stdout).includes(syntheticPath()), false);
  } finally { cleanup(repo); }
});

test('pre-push rejects malformed, unsupported and unresolvable publication updates', () => {
  const repo = makeRepo();
  try {
    const zero = '0'.repeat(40);
    const blob = git(repo.root, ['hash-object', '-w', '--stdin'], { input: 'blob payload\n' }).stdout.trim();

    const cases = [
      ['malformed line', `refs/heads/main ${repo.base} refs/heads/main\n`, /malformed-pre-push-update/],
      ['invalid object id', `refs/heads/main not-a-sha refs/heads/main ${zero}\n`, /invalid-pre-push-object-id/],
      ['unsupported ref namespace', `refs/notes/commits ${repo.base} refs/notes/commits ${zero}\n`, /unsupported-publication-ref/],
      ['branch pointing to blob', `refs/heads/weird ${blob} refs/heads/weird ${zero}\n`, /unsupported-publication-object-type/],
      ['remote branch object missing', `refs/heads/main ${repo.base} refs/heads/main ${missingRemoteSha()}\n`, /inspection \[publication-object-resolution-failed\]/],
      ['local branch object missing', `refs/heads/main ${missingSha()} refs/heads/main ${zero}\n`, /inspection \[publication-object-resolution-failed\]/],
      ['tag pointing to blob', `refs/tags/bad ${blob} refs/tags/bad ${zero}\n`, /inspection \[unsupported-tag-object-type\]/],
      ['tag object missing', `refs/tags/missing ${missingSha()} refs/tags/missing ${zero}\n`, /inspection \[tag-read-failed\]/],
    ];
    for (const [label, line, pattern] of cases) {
      const result = cli(repo, ['--pre-push', 'origin', 'https://example.invalid/remote.git'], line);
      assert.notEqual(result.status, 0, label);
      assert.match(result.stderr + result.stdout, pattern, label);
      assert.equal((result.stderr + result.stdout).includes(syntheticEmail()), false, `${label} must not echo metadata`);
    }

    const remoteBlob = cli(repo, ['--pre-push', 'origin', 'https://example.invalid/remote.git'],
      `refs/heads/main ${repo.base} refs/heads/main ${blob}\n`);
    assert.notEqual(remoteBlob.status, 0);
    assert.match(remoteBlob.stderr + remoteBlob.stdout, /unsupported-remote-object-type/);
  } finally { cleanup(repo); }
});

test('pre-push excludes commits already reachable from remote tracking refs on existing-branch updates', () => {
  const repo = makeRepo();
  try {
    // A published main commit containing a sensitive-looking fixture path is
    // already public; rebasing an older feature branch onto it must not report
    // that pre-existing commit as newly published.
    git(repo.root, ['switch', '-q', '-c', 'published-main']);
    writeFileSync(path.join(repo.root, 'historic.txt'), `${syntheticPath()}\n`);
    git(repo.root, ['add', 'historic.txt']);
    git(repo.root, ['commit', '-q', '--no-verify', '-m', 'test: historic published fixture']);
    const published = git(repo.root, ['rev-parse', 'HEAD']).stdout.trim();
    git(repo.root, ['update-ref', 'refs/remotes/origin/main', published]);
    git(repo.root, ['switch', '-q', '-c', 'feature']);
    writeFileSync(path.join(repo.root, 'clean.txt'), 'clean feature change\n');
    git(repo.root, ['add', 'clean.txt']);
    git(repo.root, ['commit', '-q', '--no-verify', '-m', 'test: clean feature']);
    const clean = git(repo.root, ['rev-parse', 'HEAD']).stdout.trim();

    const update = cli(repo, ['--pre-push', 'origin', 'https://example.invalid/remote.git'],
      `refs/heads/feature ${clean} refs/heads/feature ${repo.base}\n`);
    assert.equal(update.status, 0, update.stderr + update.stdout);
    assert.match(update.stdout, /1 commit\(s\)/, 'only the newly published feature commit is scanned');
    assert.equal((update.stderr + update.stdout).includes(syntheticPath()), false);

    writeFileSync(path.join(repo.root, 'new-leak.txt'), `${syntheticPath()}\n`);
    git(repo.root, ['add', 'new-leak.txt']);
    git(repo.root, ['commit', '-q', '--no-verify', '-m', 'test: new sensitive update']);
    const blocked = cli(repo, ['--pre-push', 'origin', 'https://example.invalid/remote.git'],
      `refs/heads/feature ${git(repo.root, ['rev-parse', 'HEAD']).stdout.trim()} refs/heads/feature ${repo.base}\n`);
    assert.notEqual(blocked.status, 0);
    assert.match(blocked.stderr + blocked.stdout, /\[personal-home-path\]/);
    assert.equal((blocked.stderr + blocked.stdout).includes(syntheticPath()), false);
  } finally { cleanup(repo); }
});
