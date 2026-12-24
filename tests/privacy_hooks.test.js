// =============================================================================
// PRIVACY HOOKS / PUBLICATION-RANGE REGRESSION FIXTURES
//
// Uses a disposable Git repository and synthetic values only. Proves staged,
// message, intermediate-commit, push, tag and artifact gates block before a
// normal push reaches a remote.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLASH = String.fromCharCode(47);
const syntheticPath = () => [SLASH, 'Users', 'synthetic-person', 'project', 'private-note.txt'].join(SLASH);
const syntheticNoreply = () => ['12345+third-party-contributor', 'users.noreply.github.com'].join('@');
const syntheticLegacyEmail = () => ['synthetic.legacy', 'example.invalid'].join('@');
const syntheticOutsiderEmail = () => ['synthetic.outsider', 'example.invalid'].join('@');
const syntheticTaggerEmail = () => ['synthetic.tagger', 'example.invalid'].join('@');
const cleanOther = []

function run(cmd, args, options = {}) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    ...options,
    env: { ...process.env, ...(options.env || {}) },
  });
}

function git(cwd, args, options = {}) {
  const result = run('git', args, { cwd, ...options });
  if (!options.allowFailure && result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr || result.stdout}`);
  }
  return result;
}

function copyFixture(repo) {
  mkdirSync(path.join(repo, 'scripts/lib'), { recursive: true });
  mkdirSync(path.join(repo, '.githooks'), { recursive: true });
  for (const file of [
    'scripts/lib/privacy-scan.mjs', 'scripts/lib/privacy-git.mjs',
    'scripts/privacy-check.mjs', 'scripts/install-privacy-hooks.mjs',
  ]) copyFileSync(path.join(SOURCE_ROOT, file), path.join(repo, file));
  for (const hook of ['pre-commit', 'commit-msg', 'pre-push']) {
    const dest = path.join(repo, '.githooks', hook);
    copyFileSync(path.join(SOURCE_ROOT, '.githooks', hook), dest);
    chmodSync(dest, 0o755);
  }
}

function makeFixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'openhybrid-privacy-hook-'));
  const work = path.join(root, 'work');
  const remote = path.join(root, 'remote.git');
  mkdirSync(work, { recursive: true });
  copyFixture(work);
  git(work, ['init', '-q', '-b', 'main']);
  git(work, ['init', '-q', '--bare', remote]);
  git(work, ['config', '--local', 'user.name', 'Synthetic Legacy']);
  git(work, ['config', '--local', 'user.email', syntheticLegacyEmail()]);
  const install = run(process.execPath, ['scripts/install-privacy-hooks.mjs'], { cwd: work });
  assert.equal(install.status, 0, install.stderr);
  writeFileSync(path.join(work, 'README.md'), 'base fixture\n');
  git(work, ['add', 'README.md']);
  git(work, ['commit', '-q', '-m', 'chore: base fixture']);
  const base = git(work, ['rev-parse', 'HEAD']).stdout.trim();
  git(work, ['remote', 'add', 'origin', remote]);
  const pushed = git(work, ['push', '-q', '-u', 'origin', 'main']);
  assert.equal(pushed.status, 0, pushed.stderr);
  return { root, work, remote, base };
}

function cleanup(fixture) {
  try { rmSync(fixture.root, { recursive: true, force: true }); } catch { /* best effort */ }
}

test('local privacy setup deterministically installs approved identity and executable hooks', () => {
  const fixture = makeFixture();
  try {
    const { work } = fixture;
    assert.equal(git(work, ['config', '--local', '--get', 'user.name']).stdout.trim(), 'OpenHybrid');
    assert.equal(git(work, ['config', '--local', '--get', 'user.email']).stdout.trim(), 'noreply@openhybrid.app');
    assert.equal(git(work, ['config', '--get', 'core.hooksPath']).stdout.trim(), '.githooks');
    for (const hook of ['pre-commit', 'commit-msg', 'pre-push']) {
      assert.equal(existsSync(path.join(work, '.githooks', hook)), true);
    }
    const privateFile = path.join(work, '.git', 'privacy-private-identifiers.json');
    assert.equal(existsSync(privateFile), true);
    const before = readFileSync(privateFile, 'utf8');
    const tokens = JSON.parse(before).tokens;
    assert.ok(tokens.includes('synthetic legacy'));
    const again = run(process.execPath, ['scripts/install-privacy-hooks.mjs'], { cwd: work });
    assert.equal(again.status, 0, again.stderr);
    assert.equal(readFileSync(privateFile, 'utf8'), before, 'reinstall is deterministic');
    const check = run(process.execPath, ['scripts/install-privacy-hooks.mjs', '--check'], { cwd: work });
    assert.equal(check.status, 0, check.stderr);
    assert.match(check.stdout, /Local privacy setup OK/);
    git(work, ['config', '--local', 'user.name', 'Synthetic Wrong']);
    const failed = run(process.execPath, ['scripts/install-privacy-hooks.mjs', '--check'], { cwd: work });
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /approved project identity/);
  } finally { cleanup(fixture); }
});

test('pre-commit blocks staged personal content before a commit exists', () => {
  const fixture = makeFixture();
  try {
    const { work, base } = fixture;
    writeFileSync(path.join(work, 'staged-note.txt'), `leak ${syntheticPath()}\n`);
    git(work, ['add', 'staged-note.txt']);
    const attempt = git(work, ['commit', '-m', 'test: staged leak'], { allowFailure: true });
    assert.notEqual(attempt.status, 0);
    assert.match(attempt.stderr + attempt.stdout, /\[personal-home-path\]/);
    assert.equal(git(work, ['rev-parse', 'HEAD']).stdout.trim(), base);
    git(work, ['reset', '--hard', '-q', base]);
  } finally { cleanup(fixture); }
});

test('commit-msg blocks a sensitive commit message before a commit exists', () => {
  const fixture = makeFixture();
  try {
    const { work, base } = fixture;
    writeFileSync(path.join(work, 'clean-note.txt'), 'clean staged content\n');
    git(work, ['add', 'clean-note.txt']);
    const attempt = git(work, ['commit', '-m', `test: ${syntheticPath()}`], { allowFailure: true });
    assert.notEqual(attempt.status, 0);
    assert.match(attempt.stderr + attempt.stdout, /commit-message.*\[personal-home-path\]/);
    assert.equal(git(work, ['rev-parse', 'HEAD']).stdout.trim(), base);
    git(work, ['reset', '--hard', '-q', base]);
  } finally { cleanup(fixture); }
});

test('pre-push detects a sensitive value introduced in one commit and removed in a later commit', () => {
  const fixture = makeFixture();
  try {
    const { work, remote, base } = fixture;
    git(work, ['switch', '-q', '-c', 'feature']);
    writeFileSync(path.join(work, 'temporary-note.txt'), `temporary ${syntheticPath()}\n`);
    git(work, ['add', 'temporary-note.txt']);
    git(work, ['commit', '-q', '--no-verify', '-m', 'test: introduce synthetic value']);
    const introduced = git(work, ['rev-parse', 'HEAD']).stdout.trim();
    git(work, ['rm', '-q', 'temporary-note.txt']);
    git(work, ['commit', '-q', '--no-verify', '-m', 'test: remove synthetic value']);
    const push = git(work, ['push', '-u', 'origin', 'feature'], { allowFailure: true });
    assert.notEqual(push.status, 0);
    const output = push.stderr + push.stdout;
    assert.match(output, new RegExp(`commit ${introduced.slice(0, 10)}`));
    assert.match(output, /\[personal-home-path\]/);
    assert.equal(output.includes(syntheticPath()), false, 'hook output must not echo the matched value');
    assert.notEqual(git(remote, ['rev-parse', '--verify', 'refs/heads/feature'], { allowFailure: true }).status, 0);
    assert.notEqual(git(remote, ['cat-file', '-e', `${introduced}^{commit}`], { allowFailure: true }).status, 0);
    git(work, ['switch', '-q', 'main']);
    git(work, ['branch', '-q', '-D', 'feature']);
    assert.equal(git(work, ['rev-parse', 'HEAD']).stdout.trim(), base);

    git(work, ['switch', '-q', '-c', 'clean-feature']);
    writeFileSync(path.join(work, 'clean.txt'), 'clean publication content\n');
    git(work, ['add', 'clean.txt']);
    git(work, ['commit', '-q', '-m', 'test: clean publication']);
    const cleanPush = git(work, ['push', '-u', 'origin', 'clean-feature'], { allowFailure: true });
    assert.equal(cleanPush.status, 0, cleanPush.stderr);
    assert.equal(git(remote, ['rev-parse', '--verify', 'refs/heads/clean-feature'], { allowFailure: true }).status, 0);
  } finally { cleanup(fixture); }
});

test('pre-push blocks unapproved commit metadata while preserving third-party GitHub attributions', () => {
  const fixture = makeFixture();
  try {
    const { work, remote } = fixture;
    git(work, ['switch', '-q', '-c', 'bad-metadata']);
    writeFileSync(path.join(work, 'note.txt'), 'clean content\n');
    git(work, ['add', 'note.txt']);
    git(work, ['commit', '-q', '--no-verify', '-m', 'test: unapproved identity'], {
      env: { GIT_AUTHOR_NAME: 'Synthetic Outsider', GIT_AUTHOR_EMAIL: syntheticOutsiderEmail(), GIT_COMMITTER_NAME: 'Synthetic Outsider', GIT_COMMITTER_EMAIL: syntheticOutsiderEmail() },
    });
    const denied = git(work, ['push', '-u', 'origin', 'bad-metadata'], { allowFailure: true });
    assert.notEqual(denied.status, 0);
    assert.match(denied.stderr + denied.stdout, /\[unapproved-author-identity\]/);
    assert.match(denied.stderr + denied.stdout, /\[unapproved-committer-identity\]/);
    assert.equal((denied.stderr + denied.stdout).includes(syntheticOutsiderEmail()), false);
    assert.notEqual(git(remote, ['rev-parse', '--verify', 'refs/heads/bad-metadata'], { allowFailure: true }).status, 0);
    git(work, ['switch', '-q', 'main']);
    git(work, ['branch', '-q', '-D', 'bad-metadata']);

    git(work, ['switch', '-q', '-c', 'third-party']);
    writeFileSync(path.join(work, 'contrib.txt'), 'legitimate third-party change\n');
    git(work, ['add', 'contrib.txt']);
    git(work, ['commit', '-q', '--no-verify', '-m', 'test: third-party attribution'], {
      env: { GIT_AUTHOR_NAME: 'Third Party Contributor', GIT_AUTHOR_EMAIL: syntheticNoreply(), GIT_COMMITTER_NAME: 'Third Party Contributor', GIT_COMMITTER_EMAIL: syntheticNoreply() },
    });
    const allowed = git(work, ['push', '-u', 'origin', 'third-party'], { allowFailure: true });
    assert.equal(allowed.status, 0, allowed.stderr);
  } finally { cleanup(fixture); }
});

test('pre-push audits annotated tag metadata and tag messages', () => {
  const fixture = makeFixture();
  try {
    const { work, remote } = fixture;
    git(work, ['tag', '-a', 'v0.0.1', '-m', 'clean synthetic release notes']);
    const cleanPush = git(work, ['push', '-q', 'origin', 'refs/tags/v0.0.1'], { allowFailure: true });
    assert.equal(cleanPush.status, 0, cleanPush.stderr);
    assert.equal(git(remote, ['rev-parse', '--verify', 'refs/tags/v0.0.1'], { allowFailure: true }).status, 0);

    git(work, ['-c', 'core.hooksPath=/dev/null', 'tag', '-a', 'v0.0.2', '-m', `notes ${syntheticPath()}`]);
    const badMessage = git(work, ['push', 'origin', 'refs/tags/v0.0.2'], { allowFailure: true });
    assert.notEqual(badMessage.status, 0);
    assert.match(badMessage.stderr + badMessage.stdout, /tag .*message.*\[personal-home-path\]/);
    assert.notEqual(git(remote, ['rev-parse', '--verify', 'refs/tags/v0.0.2'], { allowFailure: true }).status, 0);

    git(work, ['-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Synthetic Tagger', '-c', `user.email=${syntheticTaggerEmail()}`, 'tag', '-a', 'v0.0.3', '-m', 'clean synthetic release notes']);
    const badTagger = git(work, ['push', 'origin', 'refs/tags/v0.0.3'], { allowFailure: true });
    assert.notEqual(badTagger.status, 0);
    assert.match(badTagger.stderr + badTagger.stdout, /\[unapproved-tagger-identity\]/);
    assert.equal((badTagger.stderr + badTagger.stdout).includes(syntheticTaggerEmail()), false);
    assert.notEqual(git(remote, ['rev-parse', '--verify', 'refs/tags/v0.0.3'], { allowFailure: true }).status, 0);
  } finally { cleanup(fixture); }
});

test('publication artifact and release-notes gates reject leaked values without echo', () => {
  const fixture = makeFixture();
  try {
    const { root, work } = fixture;
    const notes = path.join(root, 'release-notes.txt');
    writeFileSync(notes, `release note ${syntheticPath()}\n`);
    const badNotes = run(process.execPath, ['scripts/privacy-check.mjs', '--release-notes', notes], { cwd: work });
    assert.notEqual(badNotes.status, 0);
    assert.match(badNotes.stderr, /release-notes:release-notes\.txt:1 \[personal-home-path\]/);
    assert.equal((badNotes.stderr + badNotes.stdout).includes(syntheticPath()), false);

    const cleanNotes = path.join(root, 'clean-notes.txt');
    writeFileSync(cleanNotes, 'User-facing release notes with no personal data.\n');
    const okNotes = run(process.execPath, ['scripts/privacy-check.mjs', '--release-notes', cleanNotes], { cwd: work });
    assert.equal(okNotes.status, 0, okNotes.stderr);

    const artifact = path.join(root, 'artifact.txt');
    writeFileSync(artifact, `artifact payload ${syntheticPath()}\n`);
    const badArtifact = run(process.execPath, ['scripts/privacy-check.mjs', '--artifact', artifact], { cwd: work });
    assert.notEqual(badArtifact.status, 0);
    assert.match(badArtifact.stderr, /artifact:artifact\.txt:1 \[personal-home-path\]/);
    assert.equal((badArtifact.stderr + badArtifact.stdout).includes(syntheticPath()), false);
  } finally { cleanup(fixture); }
});
