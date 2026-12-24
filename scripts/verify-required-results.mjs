// @ts-check
// =============================================================================
// REQUIRED VERIFICATION AGGREGATE (scripts/verify-required-results.mjs)
//
// Runs in the single aggregate job. It:
//   1. Independently recomputes the documentation-only classification from the
//      checked-out diff (never trusting the classifier job output alone);
//   2. Applies the fail-closed dependency policy;
//   3. On a full run, validates every browser shard report: exact inventory,
//      run, attempt, head SHA, PR head SHA and passing status.
//
// Environment: EVENT_NAME, BASE_SHA, HEAD_SHA, CLASSIFY_RESULT,
// CLASSIFY_DOCS_ONLY, PRIVACY_RESULT, STATIC_RESULT, BROWSER_RESULT, ANDROID_RESULT,
// PR_HEAD_SHA, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GITHUB_SHA.
// Arguments: the downloaded shard report paths (a literal glob is ignored).
// =============================================================================
import { readFileSync } from 'node:fs';
import { classifyGitDiff, isCommitSha } from './lib/change-classification.mjs';
import { requiredVerificationErrors } from './lib/verification-policy.mjs';
import { validateBrowserShardReports } from './lib/browser-check-report.mjs';

const env = process.env;
const errors = [];
const isPullRequest = env.EVENT_NAME === 'pull_request';
if (isPullRequest) {
  // The exact base/head/PR-head triple is required on a PR. A missing env value
  // must never silently weaken the provenance check or the classification.
  if (!isCommitSha(env.BASE_SHA)) errors.push('the pull-request base SHA is missing or malformed');
  if (!isCommitSha(env.HEAD_SHA)) errors.push('the pull-request head SHA is missing or malformed');
  if (!isCommitSha(env.PR_HEAD_SHA)) errors.push('the pull-request PR head SHA is missing or malformed');
}
const recomputed = classifyGitDiff(env.BASE_SHA || '', env.HEAD_SHA || '');
errors.push(...requiredVerificationErrors({
  eventName: env.EVENT_NAME || '',
  classifyResult: env.CLASSIFY_RESULT || '',
  classifyDocsOnly: env.CLASSIFY_DOCS_ONLY || null,
  recomputedDocsOnly: recomputed.docsOnly,
  privacyResult: env.PRIVACY_RESULT || '',
  staticResult: env.STATIC_RESULT || '',
  browserResult: env.BROWSER_RESULT || '',
  androidResult: env.ANDROID_RESULT || '',
}));

if (!recomputed.docsOnly) {
  // A docs-only run has no report artifacts; a full run must validate them.
  const files = process.argv.slice(2).filter((file) => !/[*?]/.test(file));
  if (files.length === 0) {
    errors.push('no browser shard reports were downloaded for a full verification run');
  } else {
    const reports = [];
    for (const file of files) {
      try {
        reports.push(JSON.parse(readFileSync(file, 'utf8')));
      } catch (error) {
        errors.push(`cannot read browser report ${file}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (reports.length === files.length) {
      const validation = validateBrowserShardReports(reports, {
        runId: env.GITHUB_RUN_ID || null,
        headSha: env.GITHUB_SHA || null,
        prHeadSha: env.PR_HEAD_SHA || null,
        currentAttempt: Number.parseInt(env.GITHUB_RUN_ATTEMPT || '', 10) || null,
      });
      errors.push(...validation.errors);
    }
  }
}

if (errors.length) {
  console.error(`Required verification FAILED (${errors.length}):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(recomputed.docsOnly
  ? `Required verification OK — docs-only change set (${recomputed.reason}); browser and Android correctly skipped.`
  : 'Required verification OK — static, all browser shards and Android verification passed.');
