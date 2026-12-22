// =============================================================================
// CHANGE CLASSIFICATION
//
// Documentation-only verification is a narrow, fail-closed promise: only root
// development docs and `docs/**` may skip the browser and Android suites. A
// shipped file, workflow, script, test or Android path must force the full
// suite, and an unreadable or empty diff must never look docs-only.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  classifyChangedPaths, classifyGitDiff, isCommitSha, isDocsOnlyPath, readChangedPaths,
} from '../scripts/lib/change-classification.mjs';

test('root development docs and docs/** are documentation-only', () => {
  const files = [
    'AGENTS.md', 'HANDOFF.md', 'PRODUCT.md', 'ARCHITECTURE.md', 'DESIGN_SYSTEM.md',
    'ROADMAP.md', 'ACCEPTANCE_CRITERIA.md', 'README.md', 'SECURITY.md', 'CLAUDE.md',
    'docs/design/ti2-one-coaching-action.md',
    'docs/screenshots/ti3-block-review/block-review-light-390.png',
  ];
  for (const file of files) assert.equal(isDocsOnlyPath(file), true, file);
  assert.deepEqual(classifyChangedPaths(files), { docsOnly: true, reason: `${files.length} documentation file(s)` });
});

test('shipped, executable and infrastructure paths force full verification', () => {
  const files = [
    'index.html', 'sw.js', 'manifest.json', 'NOTICE.md', 'LICENSES/Apache-2.0.txt',
    'css/styles.css', 'js/app.js', 'assets/brand/icon.svg', 'android/app/build.gradle.kts',
    'package.json', 'package-lock.json', 'scripts/run-browser-checks.mjs',
    'tests/browser_check_shards.test.js', '.github/workflows/verify.yml',
    'README', 'docs-extra/readme.md', 'Docs/readme.md',
    '/docs/readme.md', 'docs/../js/app.js', 'docs\\readme.md', 'docs/readme.md/',
  ];
  for (const file of files) assert.equal(isDocsOnlyPath(file), false, file);
});

test('an empty or malformed change set fails closed', () => {
  assert.equal(classifyChangedPaths([]).docsOnly, false);
  assert.equal(classifyChangedPaths(['docs/a.md', 'sw.js']).docsOnly, false);
  assert.equal(classifyChangedPaths(['docs/a.md', '']).docsOnly, false);
  assert.equal(classifyChangedPaths(['docs/a.md', null]).docsOnly, false);
});

test('the real diff classifies docs-only, code changes and a rename of a shipped file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'openhybrid-classify-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  try {
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    writeFileSync(path.join(dir, 'README.md'), 'base\n');
    mkdirSync(path.join(dir, 'docs'));
    writeFileSync(path.join(dir, 'docs', 'a.md'), 'base\n');
    mkdirSync(path.join(dir, 'js'));
    writeFileSync(path.join(dir, 'js', 'app.js'), 'base\n');
    git('add', '-A');
    git('commit', '-qm', 'base');
    const base = git('rev-parse', 'HEAD');

    writeFileSync(path.join(dir, 'README.md'), 'docs\n');
    writeFileSync(path.join(dir, 'docs', 'a.md'), 'docs\n');
    git('commit', '-qam', 'docs');
    const docsHead = git('rev-parse', 'HEAD');
    assert.equal(classifyGitDiff(base, docsHead, { cwd: dir }).docsOnly, true);

    writeFileSync(path.join(dir, 'sw.js'), 'code\n');
    git('add', '-A');
    git('commit', '-qm', 'code');
    const codeHead = git('rev-parse', 'HEAD');
    const code = classifyGitDiff(base, codeHead, { cwd: dir });
    assert.equal(code.docsOnly, false);
    assert.match(code.reason, /sw\.js/);

    // A shipped file moved into docs/ must not hide the deletion.
    git('mv', 'js/app.js', 'docs/app.js');
    git('commit', '-qm', 'rename');
    const renameHead = git('rev-parse', 'HEAD');
    const changed = readChangedPaths(codeHead, renameHead, { cwd: dir });
    assert.ok(changed.includes('js/app.js'), 'the deleted source remains in the change set');
    assert.equal(classifyGitDiff(codeHead, renameHead, { cwd: dir }).docsOnly, false);

    assert.equal(classifyGitDiff('0'.repeat(40), docsHead, { cwd: dir }).docsOnly, false);
    assert.equal(classifyGitDiff('missing', docsHead, { cwd: dir }).docsOnly, false);
    assert.equal(classifyGitDiff(base, 'missing', { cwd: dir }).docsOnly, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('only full 40-character commit SHAs are accepted as diff endpoints', () => {
  assert.equal(isCommitSha('a'.repeat(40)), true);
  assert.equal(isCommitSha('A'.repeat(40)), false);
  assert.equal(isCommitSha('a'.repeat(39)), false);
  assert.equal(isCommitSha(null), false);
  assert.throws(() => readChangedPaths('short', 'a'.repeat(40)), /40-character/);
});
