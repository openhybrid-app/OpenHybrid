// @ts-check
// =============================================================================
// PUBLIC-REPOSITORY PRIVACY SCANNER (scripts/lib/privacy-scan.mjs)
//
// Generic, fail-closed checks for public trees, staged content, commits, tags,
// release notes and publication artifacts. Rules contain no personal
// identifiers; findings never echo matched values: only a path/commit/ref,
// line number and rule id are reported.
// =============================================================================
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

export const APPROVED_PROJECT_IDENTITY = Object.freeze({
  name: 'OpenHybrid',
  email: 'noreply@openhybrid.app',
});

/** Public commit that anchors legacy-history-derived private identifiers. */
export const LEGACY_IDENTITY_BASELINE = '715d225a2a613c409cf49b6199651a6db61ef678';

const ALLOWED_EMAIL_DOMAINS = new Set([
  'openhybrid.app', 'example.com', 'example.org', 'example.net',
  'example.test', 'invalid', 'localhost',
]);
const ALLOWED_EMAILS = new Set(['noreply@github.com', 'a@b.com']);
const AUTOMATION_IDENTITIES = new Set([
  ['GitHub', 'noreply@github.com'].join('\0').toLowerCase(),
  ['dependabot[bot]', '49699333+dependabot[bot]@users.noreply.github.com'].join('\0').toLowerCase(),
  ['github-actions[bot]', '41898282+github-actions[bot]@users.noreply.github.com'].join('\0').toLowerCase(),
]);
const GENERIC_PERSONAL_TOKENS = new Set([
  'openhybrid', 'github', 'dependabot', 'github-actions', 'runner', 'root',
  // Generic executor account names, not attributable personal identifiers.
  'agent',
  'user', 'node', 'ubuntu', 'actions', 'localhost', 'admin', 'builder',
  'build', 'test', 'tests', 'mac', 'darwin', 'linux', 'windows', 'noreply',
  'git', 'mail', 'email', 'name', 'author', 'committer', 'tagger',
  'openhybrid-app', 'users', 'noreply.github.com',
]);
const PRIVATE_KEY_RE = new RegExp(
  '-----BEGIN ' + '(?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?' + 'PRIVATE KEY-----',
);
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const URL_RE = /\bhttps?:\/\/[^\s"'`<>)\]]+/gi;
const SENSITIVE_FILENAME = /(?:^|\/)(?:\.env(?:\..*)?|local\.properties|keystore\.properties|.*\.(?:jks|keystore|p12|pfx|pem|key))$/i;
const GITHUB_NOREPLY_RE = /^(?:\d+\+)?[A-Za-z0-9-]+@users\.noreply\.github\.com$/i;

const TEXT_RULES = [
  { id: 'personal-home-path', re: /(?:^|[^\w.-])\/(?:Users|home)\/[A-Za-z0-9._-]+\// },
  { id: 'windows-personal-home-path', re: /(?:^|[^A-Za-z0-9])[A-Za-z]:\\+Users\\+[A-Za-z0-9._-]+/i },
  { id: 'local-temp-absolute-path', re: /(?:^|[^\w.-])\/(?:private\/)?var\/folders\/[^\s"'<>`)\]]+/ },
  { id: 'private-workspace-path', re: /(?:^|[./])openHybrid-[A-Za-z0-9._-]+\// },
  { id: 'private-workspace-temp-path', re: /(?:^|[^\w.-])\/(?:private\/)?tmp\/opencode\/[^\s"'<>`)\]]+/ },
  {
    id: 'signing-certificate-subject',
    re: new RegExp([
      'CN=[^,\\n)]{2,},', '\\s*OU=[^,\\n)]{2,},', '\\s*O=[^,\\n)]{2,},',
      '\\s*L=[^,\\n)]{2,},', '\\s*ST=[^,\\n)]{2,},', '\\s*C=[A-Z]{2}',
    ].join('')),
  },
  { id: 'private-key-material', re: PRIVATE_KEY_RE },
  { id: 'high-confidence-token', re: new RegExp('\\b(?:' + 'ghp_|gho_|github_pat_|AKIA' + ')[A-Za-z0-9_]{16,}\\b') },
  { id: 'keystore-password-literal', re: /\b(?:storePassword|keyPassword|KEYSTORE_PASSWORD|KEY_PASSWORD)\b\s*[:=]\s*["'][^"']{4,}["']/ },
];
const AWS_KEY_RE = /\bAKIA[0-9A-Z]{16}\b/;
const GITHUB_TOKEN_RE = /\b(?:ghp_[A-Za-z0-9]{30,}|gho_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/;

/**
 * @typedef {{ rule: string, line?: number, entry?: string }} PrivacyFinding
 */

/** Fail-closed inspection error (never carries matched values). */
export class PrivacyInspectionError extends Error {
  /** @param {string} rule */
  constructor(rule) {
    super(`privacy inspection failed: ${rule}`);
    this.name = 'PrivacyInspectionError';
    this.rule = rule;
  }
}

/** @param {string[]} values */
function normalizeTokens(values = []) {
  const out = new Set();
  for (const raw of values) {
    const token = String(raw || '').trim().toLowerCase();
    if (token.length < 4 || GENERIC_PERSONAL_TOKENS.has(token)) continue;
    out.add(token);
  }
  return [...out].sort();
}

/** @param {string} text */
function maskUrls(text) {
  return text.replace(URL_RE, (value) => value.replace(/[^\n]/g, ' '));
}

/** @param {string} email */
export function isAllowedEmail(email) {
  const lower = email.toLowerCase();
  if (ALLOWED_EMAILS.has(lower)) return true;
  const domain = lower.split('@').pop() || '';
  if (ALLOWED_EMAIL_DOMAINS.has(domain)) return true;
  return domain.split('.').pop() === 'example';
}

/**
 * @param {string} text
 * @param {{ personalTokens?: string[] }} [options]
 * @returns {PrivacyFinding[]}
 */
export function scanText(text, options = {}) {
  /** @type {PrivacyFinding[]} */
  const findings = [];
  const tokens = normalizeTokens(options.personalTokens || []);
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const masked = maskUrls(line);
    const rules = new Set();
    for (const rule of TEXT_RULES) {
      if (rule.id === 'high-confidence-token') {
        if (GITHUB_TOKEN_RE.test(line) || AWS_KEY_RE.test(line)) rules.add(rule.id);
      } else if (rule.re.test(line)) {
        rules.add(rule.id);
      }
    }
    if (tokens.some((token) => line.toLowerCase().includes(token))) rules.add('personal-identifier');
    for (const match of masked.matchAll(new RegExp(EMAIL_RE.source, 'g'))) {
      if (!isAllowedEmail(match[0])) rules.add('personal-email-address');
    }
    for (const rule of rules) findings.push({ rule, line: index + 1 });
  }
  return findings;
}

/**
 * @param {string} file
 * @returns {PrivacyFinding[]}
 */
export function filenameFindings(file) {
  const findings = [];
  const normalized = String(file || '').replaceAll('\\', '/');
  if (SENSITIVE_FILENAME.test(normalized)) findings.push({ rule: 'credential-or-signing-file', line: 0 });
  for (const finding of scanText(normalized)) findings.push({ rule: `path-${finding.rule}`, line: 0 });
  return findings;
}

/**
 * @param {Buffer} buffer
 * @returns {PrivacyFinding[]}
 */
function scanPng(buffer) {
  const findings = [];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) { findings.push({ rule: 'unreadable-image-metadata', line: 0 }); break; }
    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt' || type === 'eXIf') {
      findings.push({ rule: 'png-text-metadata', line: 0 });
      if (type === 'tEXt') {
        const chunk = buffer.toString('utf8', dataStart, dataEnd);
        for (const finding of scanText(chunk)) findings.push({ ...finding, rule: `png-metadata-${finding.rule}` });
      } else if (type === 'zTXt') {
        const zero = buffer.indexOf(0, dataStart);
        if (zero >= 0 && zero + 2 <= dataEnd) {
          try {
            const chunk = zlib.inflateSync(buffer.subarray(zero + 2, dataEnd)).toString('utf8');
            for (const finding of scanText(chunk)) findings.push({ ...finding, rule: `png-metadata-${finding.rule}` });
          } catch { /* metadata presence already reported */ }
        }
      }
    }
    offset = dataEnd + 4;
  }
  return findings;
}

/**
 * @param {Buffer} buffer
 * @param {string} label
 * @param {{ personalTokens?: string[] }} options
 * @returns {PrivacyFinding[]}
 */
function scanZip(buffer, label, options) {
  /** @type {PrivacyFinding[]} */
  const findings = [];
  if (buffer.length < 22) return [{ rule: 'unreadable-archive-metadata', line: 0 }];
  let eocd = -1;
  const min = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= min; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) return [{ rule: 'unreadable-archive-metadata', line: 0 }];
  const count = buffer.readUInt16LE(eocd + 10);
  const size = buffer.readUInt32LE(eocd + 12);
  const start = buffer.readUInt32LE(eocd + 16);
  if (start + size > buffer.length) return [{ rule: 'unreadable-archive-metadata', line: 0 }];
  let offset = start;
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      findings.push({ rule: 'unreadable-archive-metadata', line: 0 });
      break;
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const nameEnd = offset + 46 + nameLength;
    if (nameEnd > buffer.length) { findings.push({ rule: 'unreadable-archive-metadata', line: 0 }); break; }
    const name = buffer.toString('utf8', offset + 46, nameEnd).replaceAll('\\', '/');
    for (const finding of filenameFindings(`${label}!${name}`)) findings.push({ ...finding, entry: name });
    for (const finding of scanText(name, options)) findings.push({ ...finding, rule: `archive-entry-${finding.rule}`, entry: name });
    const isDirectory = name.endsWith('/');
    if (!isDirectory && !(flags & 0x1) && (method === 0 || method === 8) && uncompressedSize <= 4 * 1024 * 1024 && compressedSize <= 8 * 1024 * 1024) {
      let data = null;
      try {
        if (localOffset + 30 <= buffer.length && buffer.readUInt32LE(localOffset) === 0x04034b50) {
          const localName = buffer.readUInt16LE(localOffset + 26);
          const localExtra = buffer.readUInt16LE(localOffset + 28);
          const dataStart = localOffset + 30 + localName + localExtra;
          const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
          if (compressed.length === compressedSize) {
            data = method === 0 ? compressed : zlib.inflateRawSync(compressed, { maxOutputLength: 4 * 1024 * 1024 });
          }
        }
      } catch { data = null; }
      if (data) {
        if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
          for (const finding of scanPng(data)) findings.push({ ...finding, entry: name });
        } else if (!data.subarray(0, Math.min(2048, data.length)).includes(0)) {
          for (const finding of scanText(data.toString('utf8'), options)) findings.push({ ...finding, entry: name });
        }
      }
    }
    offset = offset + 46 + nameLength + extraLength + commentLength;
  }
  return findings;
}

/**
 * @param {Buffer} buffer
 * @param {string} file
 * @param {{ personalTokens?: string[] }} [options]
 * @returns {PrivacyFinding[]}
 */
export function scanPathBuffer(buffer, file, options = {}) {
  /** @type {PrivacyFinding[]} */
  const findings = [...filenameFindings(file)];
  const lower = String(file || '').toLowerCase();
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    for (const finding of scanPng(buffer)) findings.push(finding);
    return findings;
  }
  const isZip = /\.(?:zip|apk|aab)$/i.test(lower) || (buffer.length >= 4 && buffer.readUInt32LE(0) === 0x04034b50);
  if (isZip) {
    for (const finding of scanZip(buffer, file, options)) findings.push(finding);
    return findings;
  }
  if (buffer.length <= 8 * 1024 * 1024 && !buffer.subarray(0, Math.min(2048, buffer.length)).includes(0)) {
    for (const finding of scanText(buffer.toString('utf8'), options)) findings.push(finding);
  }
  return findings;
}

/**
 * @param {string} root
 * @param {string} file
 * @param {{ personalTokens?: string[] }} [options]
 */
export function scanPathOnDisk(root, file, options = {}) {
  const full = path.resolve(root, file);
  if (!existsSync(full) || !statSync(full).isFile()) {
    throw new PrivacyInspectionError('repository-file-resolution-failed');
  }
  try {
    return scanPathBuffer(readFileSync(full), file, options);
  } catch (error) {
    if (error instanceof PrivacyInspectionError) throw error;
    throw new PrivacyInspectionError('repository-file-read-failed');
  }
}

/** @param {string} root @param {{ includeUntracked?: boolean }} [options] */
export function listRepoFiles(root, options = {}) {
  const args = ['ls-files', '-z', '--cached'];
  if (options.includeUntracked) args.push('--others', '--exclude-standard');
  let out = '';
  try {
    out = execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  } catch {
    throw new PrivacyInspectionError('repository-file-listing-failed');
  }
  return [...new Set(out.split('\0').filter(Boolean))].sort();
}

/**
 * @param {string} root
 * @param {{ personalTokens?: string[], includeUntracked?: boolean }} [options]
 */
export function scanRepository(root, options = {}) {
  const findings = [];
  for (const file of listRepoFiles(root, { includeUntracked: options.includeUntracked })) {
    for (const finding of scanPathOnDisk(root, file, options)) findings.push({ file, ...finding });
  }
  return findings;
}

/** @param {string} root @param {string[]} args */
function gitMaybe(root, args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024 });
  } catch { return ''; }
}

/** @param {string} root */
export function privateDenyFilePath(root) {
  const common = gitMaybe(root, ['rev-parse', '--git-common-dir']).trim();
  const base = common ? (common.startsWith('/') ? common : path.resolve(root, common)) : path.join(root, '.git');
  return path.join(base, 'privacy-private-identifiers.json');
}

/**
 * Read private local identifier tokens. This file lives only inside the Git
 * metadata directory and is never tracked or published.
 * @param {string} root
 * @returns {string[]}
 */
export function readPrivateTokens(root) {
  const file = privateDenyFilePath(root);
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return normalizeTokens(Array.isArray(parsed?.tokens) ? parsed.tokens : []);
  } catch {
    return [];
  }
}

/** @param {Set<string>} set @param {string} email */
function addEmailTokens(set, email) {
  const value = String(email || '').trim().toLowerCase();
  if (!value || !value.includes('@') || value === APPROVED_PROJECT_IDENTITY.email) return;
  const local = value.split('@')[0];
  const handle = local.includes('+') ? local.split('+').pop() : local;
  for (const candidate of [value, local, handle]) {
    if (candidate.length >= 4 && !GENERIC_PERSONAL_TOKENS.has(candidate)) set.add(candidate);
  }
}

/** @param {Set<string>} set @param {string} name */
function addNameToken(set, name) {
  const value = String(name || '').trim().toLowerCase();
  if (value === APPROVED_PROJECT_IDENTITY.name.toLowerCase()) return;
  if (value.length >= 4 && !GENERIC_PERSONAL_TOKENS.has(value)) set.add(value);
}

/** @param {string} root @param {Set<string>} set */
function addLegacyBaselineTokens(root, set) {
  if (!gitMaybe(root, ['cat-file', '-e', `${LEGACY_IDENTITY_BASELINE}^{commit}`])) return;
  const log = gitMaybe(root, ['log', '--format=%an%x00%ae%x00%cn%x00%ce%x00', LEGACY_IDENTITY_BASELINE]);
  for (const record of log.split('\0')) {
    const value = record.trim();
    if (!value) continue;
    if (value.includes('@')) addEmailTokens(set, value);
    else addNameToken(set, value);
  }
  const refs = gitMaybe(root, ['for-each-ref', '--format=%(objecttype)%00%(objectname)%00%(refname)', 'refs/tags']);
  for (const line of refs.split('\n')) {
    if (!line.trim()) continue;
    const [type, object, ref] = line.split('\0');
    if (type !== 'tag' || !object || !ref) continue;
    const peeled = gitMaybe(root, ['rev-parse', `${ref}^{commit}`]).trim();
    if (!peeled || !gitMaybe(root, ['merge-base', '--is-ancestor', peeled, LEGACY_IDENTITY_BASELINE])) continue;
    const raw = gitMaybe(root, ['cat-file', 'tag', object]);
    const tagger = /^tagger (.+) <([^<>]+)> \d+ [+-]\d{4}$/m.exec(raw);
    if (!tagger) continue;
    if (!isApprovedProjectIdentity({ name: tagger[1], email: tagger[2] })
      && !isApprovedAutomationIdentity({ name: tagger[1], email: tagger[2] })) {
      addNameToken(set, tagger[1]);
      addEmailTokens(set, tagger[2]);
    }
  }
}

/**
 * Collect private identifiers for local checks: private metadata snapshot,
 * legacy public baseline attribution and local workspace/remote hints.
 * @param {string} root
 * @param {{ includeEnvironment?: boolean, includePrivateFile?: boolean, includeBaseline?: boolean }} [options]
 * @returns {string[]}
 */
export function collectPersonalTokens(root, options = {}) {
  const set = new Set();
  if (options.includePrivateFile !== false) {
    for (const token of readPrivateTokens(root)) set.add(token);
  }
  if (options.includeBaseline !== false) addLegacyBaselineTokens(root, set);
  if (options.includeEnvironment) {
    for (const value of [process.env.USER, process.env.USERNAME, process.env.LOGNAME, process.env.COMPUTERNAME, process.env.HOSTNAME]) {
      if (value) addNameToken(set, value);
    }
    try { addNameToken(set, os.userInfo().username); } catch { /* ignore */ }
    try { addNameToken(set, os.homedir().split(/[\\/]/).filter(Boolean).pop() || ''); } catch { /* ignore */ }
    try { addNameToken(set, os.hostname().split('.')[0]); } catch { /* ignore */ }
    const remotes = gitMaybe(root, ['config', '--get-regexp', '^remote\\..*\\.url$']);
    for (const line of remotes.split('\n')) {
      const url = line.trim().split(/\s+/).slice(1).join(' ');
      if (!url) continue;
      const matched = /github\.com[:/]([^/]+)\//i.exec(url);
      if (matched && matched[1].toLowerCase() !== 'openhybrid-app') addNameToken(set, matched[1]);
    }
  }
  return normalizeTokens([...set]);
}

/**
 * Collect tokens to snapshot at hook-install time before the local identity is
 * set to the approved project identity. Includes existing local identity/env.
 * @param {string} root
 */
export function collectInstallSnapshotTokens(root) {
  const set = new Set(collectPersonalTokens(root, { includeEnvironment: true, includePrivateFile: true, includeBaseline: true }));
  const configName = gitMaybe(root, ['config', '--local', '--get', 'user.name']).trim();
  const configEmail = gitMaybe(root, ['config', '--local', '--get', 'user.email']).trim();
  if (configName) addNameToken(set, configName);
  if (configEmail) addEmailTokens(set, configEmail);
  for (const line of gitMaybe(root, ['remote', '-v']).split('\n')) {
    const matched = /github\.com[:/]([^/]+)\//i.exec(line);
    if (matched && matched[1].toLowerCase() !== 'openhybrid-app') addNameToken(set, matched[1]);
  }
  return normalizeTokens([...set]);
}

/** @param {{ name?: string, email?: string }} identity */
export function isApprovedProjectIdentity(identity) {
  return String(identity?.name || '').trim() === APPROVED_PROJECT_IDENTITY.name
    && String(identity?.email || '').trim().toLowerCase() === APPROVED_PROJECT_IDENTITY.email;
}

/** @param {{ name?: string, email?: string }} identity */
export function isApprovedAutomationIdentity(identity) {
  const key = [String(identity?.name || '').trim(), String(identity?.email || '').trim()].join('\0').toLowerCase();
  return AUTOMATION_IDENTITIES.has(key);
}

/** @param {string} email */
export function isGitHubNoreplyEmail(email) {
  return GITHUB_NOREPLY_RE.test(String(email || '').trim());
}

/** @param {{ name?: string, email?: string }} identity */
export function isAllowedPublicationIdentity(identity) {
  return isApprovedProjectIdentity(identity)
    || isApprovedAutomationIdentity(identity)
    || isGitHubNoreplyEmail(String(identity?.email || '').trim());
}

/**
 * @param {{ name?: string, email?: string }} identity
 * @param {'author'|'committer'|'tagger'} role
 * @param {{ personalTokens?: string[] }} [options]
 * @returns {PrivacyFinding[]}
 */
export function validatePublicationIdentity(identity, role, options = {}) {
  const name = String(identity?.name || '').trim();
  const email = String(identity?.email || '').trim();
  if (!name || !email) return [{ rule: `unapproved-${role}-identity`, line: 0 }];
  const combined = `${name} ${email}`;
  const tokens = normalizeTokens(options.personalTokens || []);
  /** @type {PrivacyFinding[]} */
  const findings = [];
  if (tokens.some((token) => combined.toLowerCase().includes(token))) {
    findings.push({ rule: `personal-identifier-in-${role}-metadata`, line: 0 });
  }
  for (const finding of scanText(combined)) {
    if (finding.rule === 'personal-email-address') continue;
    findings.push({ rule: `unsafe-${role}-metadata`, line: 0 });
  }
  if (!isAllowedPublicationIdentity({ name, email })) {
    findings.push({ rule: `unapproved-${role}-identity`, line: 0 });
  }
  return findings;
}

/** @param {string} file @param {{ personalTokens?: string[] }} [options] */
export function scanReleaseNotes(file, options = {}) {
  const label = path.basename(file) || 'release-notes.txt';
  let buffer;
  try {
    buffer = readFileSync(file);
  } catch {
    throw new PrivacyInspectionError('release-notes-read-failed');
  }
  const findings = scanPathBuffer(buffer, label, options);
  return findings.map((finding) => ({ ...finding, label }));
}

/**
 * Scan a file/directory as a publication artifact (ZIP/APK/AAB/PNG/text).
 * @param {string} target
 * @param {{ personalTokens?: string[] }} [options]
 */
export function scanPublicationArtifact(target, options = {}) {
  /** @type {Array<PrivacyFinding & { label: string }>} */
  const findings = [];
  const stat = statSync(target);
  if (stat.isDirectory()) {
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) {
          const buffer = readFileSync(full);
          const label = path.relative(target, full).replaceAll('\\', '/') || path.basename(full);
          for (const finding of scanPathBuffer(buffer, label, options)) findings.push({ ...finding, label });
        }
      }
    };
    walk(target);
    return findings;
  }
  const label = path.basename(target) || 'artifact';
  for (const finding of scanPathBuffer(readFileSync(target), label, options)) findings.push({ ...finding, label });
  return findings;
}
