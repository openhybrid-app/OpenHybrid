// =============================================================================
// REQUIRED-VERIFICATION POLICY
//
// The aggregate job must never accept a skipped browser or Android suite unless
// the independently recomputed diff is documentation-only. These cases are the
// fail-closed matrix behind that promise.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { requiredVerificationErrors } from '../scripts/lib/verification-policy.mjs';

const docsOnly = {
  eventName: 'pull_request',
  classifyResult: 'success',
  classifyDocsOnly: 'true',
  recomputedDocsOnly: true,
  privacyResult: 'success',
  staticResult: 'success',
  browserResult: 'skipped',
  androidResult: 'skipped',
};

const full = {
  eventName: 'pull_request',
  classifyResult: 'success',
  classifyDocsOnly: 'false',
  recomputedDocsOnly: false,
  privacyResult: 'success',
  staticResult: 'success',
  browserResult: 'success',
  androidResult: 'success',
};

test('a proven docs-only PR may skip browser and Android', () => {
  assert.deepEqual(requiredVerificationErrors(docsOnly), []);
});

test('a full PR requires static, browser and Android success', () => {
  assert.deepEqual(requiredVerificationErrors(full), []);
});

test('skipping the suites is refused when the aggregate recomputes a full diff', () => {
  const errors = requiredVerificationErrors({ ...docsOnly, recomputedDocsOnly: false }).join('\n');
  assert.match(errors, /browser verification did not pass \(skipped\)/);
  assert.match(errors, /Android verification did not pass \(skipped\)/);
});

test('a docs-only recomputation is refused when the classifier disagreed or failed', () => {
  assert.match(requiredVerificationErrors({ ...docsOnly, classifyDocsOnly: 'false' }).join('\n'), /did not report docs-only/);
  assert.match(requiredVerificationErrors({ ...docsOnly, classifyResult: 'failure' }).join('\n'), /classification did not succeed/);
  assert.match(requiredVerificationErrors({ ...docsOnly, classifyResult: 'skipped' }).join('\n'), /classification did not succeed/);
  assert.match(requiredVerificationErrors({ ...docsOnly, classifyDocsOnly: null }).join('\n'), /did not report docs-only/);
});

test('docs-only is invalid outside a pull request', () => {
  const errors = requiredVerificationErrors({ ...docsOnly, eventName: 'workflow_call' }).join('\n');
  assert.match(errors, /only valid for a pull request/);
});

test('the privacy audit fails closed even for docs-only and full runs', () => {
  for (const base of [docsOnly, full]) {
    for (const value of ['', 'skipped', 'failure', 'cancelled']) {
      assert.match(requiredVerificationErrors({ ...base, privacyResult: value }).join('\n'), /privacy audit did not pass/);
    }
  }
});

test('a docs-only run that did not actually skip the suites is refused', () => {
  assert.match(requiredVerificationErrors({ ...docsOnly, browserResult: 'success' }).join('\n'), /did not skip/);
  assert.match(requiredVerificationErrors({ ...docsOnly, browserResult: 'failure' }).join('\n'), /did not skip/);
  assert.match(requiredVerificationErrors({ ...docsOnly, androidResult: 'failure' }).join('\n'), /did not skip/);
  assert.match(requiredVerificationErrors({ ...docsOnly, staticResult: 'failure' }).join('\n'), /static verification did not pass/);
});

test('a full run never accepts skipped or failed dependencies', () => {
  for (const [key, value] of [
    ['staticResult', 'skipped'], ['staticResult', 'failure'],
    ['browserResult', 'skipped'], ['browserResult', 'failure'],
    ['androidResult', 'skipped'], ['androidResult', 'failure'],
  ]) {
    assert.notDeepEqual(requiredVerificationErrors({ ...full, [key]: value }), [], `${key}=${value}`);
  }
});
