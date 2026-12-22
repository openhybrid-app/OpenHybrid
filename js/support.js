// @ts-check
// =============================================================================
// SUPPORT, CONTACT AND OPTIONAL FUNDING (js/support.js)
//
// THE single source of truth for public support, contact and optional funding
// destinations. No personal relay address, credential or private
// identifier is stored here. Static links only: no request is made until the
// user explicitly selects one; emails open in the user's own mail app and
// nothing is attached to them by the app.
// =============================================================================
import { escapeHTML, settingsGroup, settingsRow } from './settings/components.js';

/** Official public email addresses (owner-provisioned, never private forwards). */
export const SUPPORT_EMAILS = Object.freeze({
  general: 'contact@openhybrid.app',
  support: 'support@openhybrid.app',
  security: 'security@openhybrid.app',
});

/** Official public destinations. */
export const SUPPORT_URLS = Object.freeze({
  documentation: 'https://github.com/openhybrid-app/OpenHybrid#readme',
  bugReport: 'https://github.com/openhybrid-app/OpenHybrid/issues/new?template=bug_report.yml',
  featureRequest: 'https://github.com/openhybrid-app/OpenHybrid/issues/new?template=feature_request.yml',
  source: 'https://github.com/openhybrid-app/OpenHybrid',
  securityAdvisory: 'https://github.com/openhybrid-app/OpenHybrid/security/advisories/new',
  funding: 'https://ko-fi.com/openhybrid',
});

/** Owner-supplied verified funding destination. */
export const FUNDING_URL = SUPPORT_URLS.funding;

/** Only approved HTTPS provider hosts are accepted; no http or embedded userinfo. */
const APPROVED_HOSTS = Object.freeze({
  'ko-fi.com': 'Ko-fi',
  'www.ko-fi.com': 'Ko-fi',
});

/**
 * Return a safe, canonical external funding link or '' when unconfigured.
 * @param {unknown} raw
 * @returns {string}
 */
export function configuredFundingUrl(raw = FUNDING_URL) {
  if (typeof raw !== 'string') return '';
  const text = raw.trim();
  if (!text) return '';
  let url;
  try { url = new URL(text); } catch { return ''; }
  if (url.protocol !== 'https:') return '';
  if (url.username || url.password || url.port) return '';
  const host = url.hostname.toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(APPROVED_HOSTS, host)) return '';
  if (url.pathname.length <= 1) return '';
  return url.href;
}

/**
 * Display label for a validated funding destination.
 * @param {unknown} raw
 * @returns {string}
 */
export function fundingProviderLabel(raw = FUNDING_URL) {
  const url = configuredFundingUrl(raw);
  if (!url) return '';
  try {
    const host = new URL(url).hostname.toLowerCase();
    return /** @type {Record<string, string>} */ (APPROVED_HOSTS)[host] || '';
  } catch { return ''; }
}

/** One external informational link row. */
function supportLinkRow({ label, icon, tone, summary, href, ariaLabel }) {
  return settingsRow({ label, icon, tone, summary, href, nav: true, ariaLabel });
}

/** Email destination with an explicit mailto action and always-available copy fallback. */
function supportEmailRow({ label, email, icon, tone, footnote }) {
  return settingsRow({
    label,
    icon,
    tone,
    summary: email,
    footnote,
    control: `<span class="s-inline-actions">
      <a class="s-action" href="mailto:${escapeHTML(email)}" aria-label="Email ${escapeHTML(email)} — opens your email app">Email <span aria-hidden="true">↗</span></a>
      <button type="button" class="s-action" data-copy-email="${escapeHTML(email)}" aria-label="Copy ${escapeHTML(email)}">Copy</button>
    </span>`,
  });
}

/** Settings → About help, documentation, contact, security and source group. */
export function renderSupportLinksGroup() {
  return settingsGroup({
    label: 'Help & support',
    rows: [
      supportLinkRow({
        label: 'Documentation', icon: 'book', tone: 'blue',
        summary: 'README · guides & usage', href: SUPPORT_URLS.documentation,
        ariaLabel: 'Open documentation — opens in your browser',
      }),
      supportLinkRow({
        label: 'Report a bug', icon: 'bug', tone: 'orange',
        summary: 'GitHub Issues', href: SUPPORT_URLS.bugReport,
        ariaLabel: 'Report a bug on GitHub — opens in your browser',
      }),
      supportLinkRow({
        label: 'Suggest a feature', icon: 'sparkle', tone: 'purple',
        summary: 'GitHub Issues', href: SUPPORT_URLS.featureRequest,
        ariaLabel: 'Suggest a feature on GitHub — opens in your browser',
      }),
      supportEmailRow({
        label: 'Contact support', email: SUPPORT_EMAILS.support, icon: 'mail', tone: 'teal',
        footnote: 'Opens your email app. Use Copy if no mail app is available.',
      }),
      supportEmailRow({
        label: 'Report a security vulnerability', email: SUPPORT_EMAILS.security, icon: 'shield', tone: 'red',
        footnote: 'Private disclosure only — never post vulnerabilities in public issues.',
      }),
      supportLinkRow({
        label: 'View source code', icon: 'link', tone: 'blue',
        summary: 'GitHub · AGPL-3.0', href: SUPPORT_URLS.source,
        ariaLabel: 'View source code on GitHub — opens in your browser',
      }),
    ],
    footnote: 'Documentation and source open in your browser. Support emails are sent from your own email app; no data is attached automatically.',
  });
}

/**
 * Settings → About support group. Returns '' when no verified destination is
 * configured so the UI never ships a dead link or placeholder.
 * @param {unknown} raw
 * @returns {string}
 */
export function renderSupportFunding(raw = FUNDING_URL) {
  const url = configuredFundingUrl(raw);
  if (!url) return '';
  const provider = fundingProviderLabel(url) || 'the project page';
  return settingsGroup({
    label: 'Support OpenHybrid',
    rows: [settingsRow({
      label: 'Buy me a coffee',
      icon: 'heart',
      tone: 'pink',
      summary: `${provider} · optional`,
      nav: true,
      href: url,
      ariaLabel: `Support OpenHybrid on ${provider} — opens in your browser`,
    })],
    footnote: 'Completely optional. OpenHybrid is free, open source and independently developed — if it has become part of your training routine, you can help support its continued development by buying me a coffee. Every contribution is appreciated, and all features remain available to everyone.',
  });
}
