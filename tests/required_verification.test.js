// =============================================================================
// REQUIRED-VERIFICATION AGGREGATE
//
// End-to-end checks of `scripts/verify-required-results.mjs`: the aggregate
// recomputes the docs-only classification from a real git diff, applies the
// fail-closed policy and validates the actual shard-report format. A skipped,
// missing, stale or mismatched result must exit non-zero.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BROWSER_CHECK_SHARD_COUNT, partitionBrowserChecks,
} from '../scripts/lib/browser-check-inventory.mjs';
import { buildBrowserCheckReport } from '../scripts/lib/browser-check-report.mjs';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/verify-required-results.mjs');

function makeRepo() {
  const dir = mkdtempSync(path.join(tmpdir(), 'openhybrid-required-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  writeFileSync(path.join(dir, 'README.md'), 'base\n');
  mkdirSync(path.join(dir, 'docs'));
  writeFileSync(path.join(dir, 'docs', 'a.md'), 'base\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  writeFileSync(path.join(dir, 'docs', 'a.md'), 'docs\n');
  git('commit', '-qam', 'docs');
  const docsHead = git('rev-parse', 'HEAD');
  writeFileSync(path.join(dir, 'sw.js'), 'code\n');
  git('add', '-A');
  git('commit', '-qm', 'code');
  const codeHead = git('rev-parse', 'HEAD');
  return { dir, git, base, docsHead, codeHead };
}

const PR_HEAD = 'a'.repeat(40);
const OTHER_PR_HEAD = 'b'.repeat(40);

function writeReports(dir, { runId = 'run-x', headSha = 'head-x', prHeadSha = PR_HEAD, attempt = 1, omitShard = 0 } = {}) {
  const files = [];
  for (const shard of partitionBrowserChecks()) {
    if (shard.index === omitShard) continue;
    const report = buildBrowserCheckReport({
      shard: { index: shard.index, total: BROWSER_CHECK_SHARD_COUNT },
      results: shard.checks.map((entry) => ({
        script: entry.script, ok: true, attempts: 1, timedOut: false, seconds: entry.seconds,
      })),
      startedAt: '2026-12-07T00:00:00.000Z',
      elapsedSeconds: shard.totalSeconds,
      concurrency: 3,
      retries: 1,
      provenance: { runId, runAttempt: attempt, headSha, prHeadSha, workflow: 'verify' },
    });
    const file = path.join(dir, `shard-${shard.index}-attempt-${attempt}.json`);
    writeFileSync(file, JSON.stringify(report));
    files.push(file);
  }
  return files;
}

function runAggregate(repo, env, files = []) {
  return spawnSync(process.execPath, [SCRIPT, ...files], {
    cwd: repo.dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      EVENT_NAME: 'pull_request',
      BASE_SHA: repo.base,
      HEAD_SHA: repo.docsHead,
      CLASSIFY_RESULT: 'success',
      CLASSIFY_DOCS_ONLY: 'true',
      PRIVACY_RESULT: 'success',
      STATIC_RESULT: 'success',
      BROWSER_RESULT: 'skipped',
      ANDROID_RESULT: 'skipped',
      PR_HEAD_SHA: PR_HEAD,
      GITHUB_RUN_ID: 'run-x',
      GITHUB_RUN_ATTEMPT: '1',
      GITHUB_SHA: 'head-x',
      ...env,
    },
  });
}

test('a proven docs-only diff passes without reports', () => {
  const repo = makeRepo();
  try {
    const result = runAggregate(repo);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /docs-only/);
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

test('a docs-only diff fails when the classifier disagrees', () => {
  const repo = makeRepo();
  try {
    const result = runAggregate(repo, { CLASSIFY_DOCS_ONLY: 'false' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /did not report docs-only/);
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

test('the privacy audit must pass even for a proven docs-only change set', () => {
  const repo = makeRepo();
  try {
    const missing = runAggregate(repo, { PRIVACY_RESULT: '' });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /privacy audit did not pass/);

    const failed = runAggregate(repo, { PRIVACY_RESULT: 'failure' });
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /privacy audit did not pass \(failure\)/);
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

test('a full diff passes only with every valid shard report', () => {
  const repo = makeRepo();
  try {
    const files = writeReports(repo.dir);
    const result = runAggregate(repo, {
      HEAD_SHA: repo.codeHead,
      CLASSIFY_DOCS_ONLY: 'false',
      BROWSER_RESULT: 'success',
      ANDROID_RESULT: 'success',
    }, files);
    assert.equal(result.status, 0, result.stderr);
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

test('a full diff fails with missing, stale or mismatched reports', () => {
  const repo = makeRepo();
  const env = {
    HEAD_SHA: repo.codeHead,
    CLASSIFY_DOCS_ONLY: 'false',
    BROWSER_RESULT: 'success',
    ANDROID_RESULT: 'success',
  };
  try {
    const missing = runAggregate(repo, env);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /no browser shard reports/);

    const omitted = runAggregate(repo, env, writeReports(repo.dir, { omitShard: 2 }));
    assert.equal(omitted.status, 1);
    assert.match(omitted.stderr, /expected 3 shard reports, got 2|shard 2 report is missing/);

    const stale = runAggregate(repo, env, writeReports(repo.dir, { runId: 'old-run' }));
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /run id old-run does not match run-x/);

    const wrongHead = runAggregate(repo, env, writeReports(repo.dir, { prHeadSha: OTHER_PR_HEAD }));
    assert.equal(wrongHead.status, 1);
    assert.match(wrongHead.stderr, new RegExp(`PR head ${OTHER_PR_HEAD} does not match ${PR_HEAD}`));
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

test('a pull request without the exact base/head/PR-head triple fails closed', () => {
  const repo = makeRepo();
  try {
    const missingPrHead = runAggregate(repo, { PR_HEAD_SHA: '' });
    assert.equal(missingPrHead.status, 1);
    assert.match(missingPrHead.stderr, /PR head SHA is missing or malformed/);

    const missingHead = runAggregate(repo, { HEAD_SHA: '' });
    assert.equal(missingHead.status, 1);
    assert.match(missingHead.stderr, /head SHA is missing or malformed/);
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

test('a docs-only skip is invalid outside a pull request', () => {
  const repo = makeRepo();
  try {
    const result = runAggregate(repo, { EVENT_NAME: 'workflow_call' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /only valid for a pull request/);
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});
