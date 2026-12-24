// =============================================================================
// SUPPORT, CONTACT AND OPTIONAL FUNDING — verified destinations and privacy
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FUNDING_URL,
  SUPPORT_EMAILS,
  SUPPORT_URLS,
  configuredFundingUrl,
  fundingProviderLabel,
  renderSupportFunding,
  renderSupportLinksGroup,
} from '../js/support.js';
import { aboutPageHTML, renderSettingsPage } from '../js/settings/render.js';
import { scanText } from '../scripts/lib/privacy-scan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const SAMPLE = 'https://ko-fi.com/synthetic-support';
const OFFICIAL_FUNDING = 'https://ko-fi.com/openhybrid';
const EMPTY_STATE = { settings: {}, healthConnect: {}, prGoals: {} };
const STORE = { summary: () => '' };

test('official contact emails and public URLs are spelled exactly and use HTTPS', () => {
  assert.deepEqual(SUPPORT_EMAILS, {
    general: 'contact@openhybrid.app',
    support: 'support@openhybrid.app',
    security: 'security@openhybrid.app',
  });
  assert.deepEqual(SUPPORT_URLS, {
    documentation: 'https://github.com/openhybrid-app/OpenHybrid#readme',
    bugReport: 'https://github.com/openhybrid-app/OpenHybrid/issues/new?template=bug_report.yml',
    featureRequest: 'https://github.com/openhybrid-app/OpenHybrid/issues/new?template=feature_request.yml',
    source: 'https://github.com/openhybrid-app/OpenHybrid',
    securityAdvisory: 'https://github.com/openhybrid-app/OpenHybrid/security/advisories/new',
    funding: 'https://ko-fi.com/openhybrid',
  });
  for (const url of Object.values(SUPPORT_URLS)) assert.match(url, /^https:\/\//);
  const source = read('js/support.js');
  for (const forbidden of ['protonmail', 'gmail.com', 'forwarding']) {
    assert.equal(source.toLowerCase().includes(forbidden.toLowerCase()), false, `support config must not expose ${forbidden}`);
  }
  assert.deepEqual(scanText(source), [], 'support config must not expose personal data');
});

test('the verified Ko-fi destination is configured and invalid values stay hidden', () => {
  assert.equal(FUNDING_URL, OFFICIAL_FUNDING);
  assert.equal(configuredFundingUrl(), OFFICIAL_FUNDING);
  assert.equal(fundingProviderLabel(), 'Ko-fi');
  assert.match(renderSupportFunding(), /href="https:\/\/ko-fi\.com\/openhybrid"/);
  assert.equal(configuredFundingUrl(SAMPLE), SAMPLE);

  for (const invalid of [
    null, 42, {}, '', '   ', 'not a url',
    'http://ko-fi.com/openhybrid',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'https://ko-fi.com.evil.example/openhybrid',
    'https://evil.example/ko-fi.com/openhybrid',
    'https://user:pass@ko-fi.com/openhybrid',
    'https://ko-fi.com@evil.example/openhybrid',
    'https://ko-fi.com/',
    'https://ko-fi.com:8443/openhybrid',
    '//ko-fi.com/openhybrid',
  ]) {
    assert.equal(configuredFundingUrl(invalid), '', `must reject ${String(invalid)}`);
    assert.equal(fundingProviderLabel(invalid), '');
    assert.equal(renderSupportFunding(invalid), '');
  }
  assert.doesNotMatch(aboutPageHTML(EMPTY_STATE, ''), /Support OpenHybrid|Buy me a coffee|ko-fi\.com/i,
    'About must not expose a funding entry when no valid URL is supplied');
});

test('funding is one optional external link with warm, non-pressuring copy', () => {
  const html = renderSupportFunding();
  assert.match(html, />Support OpenHybrid</);
  assert.match(html, />Buy me a coffee</);
  assert.match(html, /Ko-fi · optional/);
  assert.match(html, /free, open source and independently developed/);
  assert.match(html, /Every contribution is appreciated, and all features remain available to everyone/);
  assert.match(html, /<a class="s-row s-row--nav"[^>]*href="https:\/\/ko-fi\.com\/openhybrid"[^>]*target="_blank"[^>]*rel="noopener noreferrer">/);
  assert.match(html, /s-row__external[^>]*>↗</);
  assert.match(html, /aria-label="Support OpenHybrid on Ko-fi — opens in your browser"/);
  assert.equal((html.match(/<a\b/g) || []).length, 1, 'one primary external action only');
  assert.doesNotMatch(html, /premium|subscribe|paywall|unlock|exclusive|urgent|hurry|mailto:|@/i);
});

test('Help and support renders every official destination as an external link or email action', () => {
  const html = renderSupportLinksGroup();
  assert.match(html, />Help &amp; support</);
  for (const label of [
    'Documentation', 'Report a bug', 'Suggest a feature', 'Contact support',
    'Report a security vulnerability', 'View source code',
  ]) assert.match(html, new RegExp(`>${label}<`));

  for (const href of [
    SUPPORT_URLS.documentation,
    SUPPORT_URLS.bugReport,
    SUPPORT_URLS.featureRequest,
    SUPPORT_URLS.source,
  ]) {
    assert.ok(html.includes(`href="${href.replace(/&/g, '&amp;')}"`), `missing ${href}`);
  }
  assert.ok(html.includes('target="_blank"'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
  assert.match(html, /s-row__external[^>]*>↗</);

  for (const email of [SUPPORT_EMAILS.support, SUPPORT_EMAILS.security]) {
    assert.ok(html.includes(`href="mailto:${email}"`), `missing mailto ${email}`);
    assert.ok(html.includes(`data-copy-email="${email}"`), `missing copy action ${email}`);
    assert.ok(html.includes(`aria-label="Copy ${email}"`), `missing copy label ${email}`);
  }
  assert.match(html, /Private disclosure only — never post vulnerabilities in public issues\./);
  assert.match(html, /no data is attached automatically/i);
  assert.doesNotMatch(html, /mailto:contact@openhybrid\.app/, 'app support row covers support and security only');
  assert.equal((html.match(/href="mailto:/g) || []).length, 2);
  assert.equal((html.match(/data-copy-email=/g) || []).length, 2);
  // No button/anchor nesting: email actions are separate 44px controls in the row control.
  assert.doesNotMatch(html, /<a[^>]*>[^<]*<button/);
});

test('About renders installed build, help, support and diagnostics together', () => {
  const html = aboutPageHTML(EMPTY_STATE);
  for (const label of [
    'Installed version', 'Internal build', 'Licences &amp; acknowledgements',
    'Documentation', 'Report a bug', 'Suggest a feature', 'Contact support',
    'Report a security vulnerability', 'View source code', 'Buy me a coffee', 'Diagnostics',
  ]) assert.match(html, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const host = { innerHTML: '', querySelector: () => null };
  renderSettingsPage(host, 'about', EMPTY_STATE, STORE);
  assert.match(host.innerHTML, /mailto:support@openhybrid\.app/);
  assert.match(host.innerHTML, /mailto:security@openhybrid\.app/);
  assert.match(host.innerHTML, /href="https:\/\/ko-fi\.com\/openhybrid"/);
});

test('support module has no network, storage, analytics or logging side effects', () => {
  const source = read('js/support.js');
  for (const forbidden of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'localStorage', 'sessionStorage', 'console.', 'document.cookie', 'iframe', '<script']) {
    assert.equal(source.includes(forbidden), false, `js/support.js must not use ${forbidden}`);
  }
  const sw = read('sw.js');
  assert.doesNotMatch(sw, /ko-fi\.com|mailto:/, 'no support destination may be precached or fetched by the service worker');
});

test('support and funding stay optional and absent from prompts, paywalls and app state', () => {
  for (const rel of ['js/app.js', 'js/onboarding.js', 'js/home.js', 'js/workout.js']) {
    assert.doesNotMatch(read(rel), /ko-fi\.com|Buy me a coffee|support@openhybrid\.app|security@openhybrid\.app/i, `${rel} must not prompt or upsell support`);
  }
  assert.doesNotMatch(read('js/state.js'), /fundingUrl|ko-fi\.com|support@openhybrid\.app/i, 'support destinations are not app state');
  assert.match(read('.github/FUNDING.yml'), /^ko_fi: openhybrid\s*$/m);
});

test('public documentation and metadata carry the official channels and no placeholders', () => {
  const files = ['README.md', 'SUPPORT.md', 'SECURITY.md', 'CONTRIBUTING.md', 'PRIVACY.md', 'docs/legal/privacy-policy.md', 'docs/store-listing.md', '.github/ISSUE_TEMPLATE/config.yml'];
  for (const rel of files) {
    const text = read(rel);
    for (const forbidden of ['protonmail', 'gmail.com', 'mailbox forwarding']) {
      assert.equal(text.toLowerCase().includes(forbidden.toLowerCase()), false, `${rel} must not expose ${forbidden}`);
    }
    assert.deepEqual(scanText(text), [], `${rel} must not expose personal data`);
  }
  const readme = read('README.md');
  assert.match(readme, /contact@openhybrid\.app/);
  assert.match(readme, /support@openhybrid\.app/);
  assert.match(readme, /security@openhybrid\.app/);
  assert.match(readme, /https:\/\/ko-fi\.com\/openhybrid/);
  assert.match(readme, /docs\/screenshots\/readme\/support-ko-fi\.svg/);
  assert.match(read('SUPPORT.md'), /support@openhybrid\.app/);
  assert.match(read('SUPPORT.md'), /security@openhybrid\.app/);
  assert.match(read('SECURITY.md'), /security@openhybrid\.app/);
  assert.match(read('SECURITY.md'), /private vulnerability reporting/);
  assert.match(read('SECURITY.md'), /no guaranteed\s+response time or disclosure deadline/i);
  assert.doesNotMatch(read('SECURITY.md'), /will respond within|guarantee(?:d)? (?:reply|fix) within|within \d+ (?:hours|business days)/i);
  assert.match(read('CONTRIBUTING.md'), /support@openhybrid\.app/);
  assert.match(read('.github/ISSUE_TEMPLATE/config.yml'), /security@openhybrid\.app/);
  assert.match(read('.github/ISSUE_TEMPLATE/config.yml'), /SUPPORT\.md/);
});
