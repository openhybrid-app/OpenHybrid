// @ts-check
// =============================================================================
// REQUIRED-VERIFICATION POLICY (scripts/lib/verification-policy.mjs)
//
// The aggregate job is the one authoritative result. It recomputes the change
// classification instead of trusting the classifier job and accepts a skipped
// browser/Android suite ONLY when the checked-out diff independently proves the
// change is documentation-only. Missing, skipped, stale or misclassified
// evidence therefore fails closed.
// =============================================================================

/**
 * @typedef {Object} RequiredVerificationInput
 * @property {string} eventName
 * @property {string} classifyResult
 * @property {string|null} classifyDocsOnly
 * @property {boolean} recomputedDocsOnly
 * @property {string} privacyResult
 * @property {string} staticResult
 * @property {string} browserResult
 * @property {string} androidResult
 */

/**
 * @param {RequiredVerificationInput} input
 * @returns {string[]}
 */
export function requiredVerificationErrors(input) {
  const errors = [];
  const isPullRequest = input.eventName === 'pull_request';

  // The classifier is a required dependency for every pull request. A failed,
  // cancelled or skipped classifier must never be interpreted as docs-only.
  if (isPullRequest && input.classifyResult !== 'success') {
    errors.push(`change classification did not succeed (${input.classifyResult || 'missing'})`);
  }

  if (input.privacyResult !== 'success') {
    errors.push(`privacy audit did not pass (${input.privacyResult || 'missing'})`);
  }

  if (input.recomputedDocsOnly) {
    // Docs-only is valid only for a PR and only when the classifier agreed.
    if (!isPullRequest) errors.push('docs-only verification is only valid for a pull request');
    if (input.classifyDocsOnly !== 'true') {
      errors.push('the classifier did not report docs-only for an independently docs-only diff');
    }
    if (input.staticResult !== 'success') errors.push('static verification did not pass');
    if (input.browserResult !== 'skipped') {
      errors.push(`browser verification did not skip a docs-only change set (${input.browserResult || 'missing'})`);
    }
    if (input.androidResult !== 'skipped') {
      errors.push(`Android verification did not skip a docs-only change set (${input.androidResult || 'missing'})`);
    }
    return errors;
  }

  if (input.staticResult !== 'success') errors.push('static verification did not pass');
  if (input.browserResult !== 'success') {
    errors.push(`browser verification did not pass (${input.browserResult || 'missing'})`);
  }
  if (input.androidResult !== 'success') {
    errors.push(`Android verification did not pass (${input.androidResult || 'missing'})`);
  }
  return errors;
}
