// @ts-check
// =============================================================================
// GIT PUBLICATION PRIVACY CHECKS (scripts/lib/privacy-git.mjs)
//
// Reads staged/tree/commit/tag objects and metadata without printing values.
// =============================================================================
import { execFileSync } from 'node:child_process';
import {
  filenameFindings, scanPathBuffer, scanText, validatePublicationIdentity,
} from './privacy-scan.mjs';

/** @param {string} root @param {string[]} args @param {{ input?: string | Buffer, binary?: boolean, allowFailure?: boolean, maxBuffer?: number }} [options] */
export function git(root, args, options = {}) {
  const result = execFileSync('git', args, {
    cwd: root,
    input: options.input,
    encoding: options.binary ? undefined : 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: options.maxBuffer || 128 * 1024 * 1024,
  });
  if (options.binary) return result;
  return String(result);
}

/** @param {string} root @param {string} branch @param {string} remote */
function gitTry(root, args) {
  try { return git(root, args); } catch { return ''; }
}

/**
 * Batch-read Git blobs.
 * @param {string} root
 * @param {string[]} shas
 * @returns {Map<string, Buffer>}
 */
export function readGitBlobs(root, shas) {
  const unique = [...new Set(shas.filter(Boolean))];
  /** @type {Map<string, Buffer>} */
  const out = new Map();
  if (unique.length === 0) return out;
  const data = /** @type {Buffer} */ (git(root, ['cat-file', '--batch'], {
    input: unique.join('\n') + '\n', binary: true, maxBuffer: 256 * 1024 * 1024,
  }));
  let offset = 0;
  for (const sha of unique) {
    const newline = data.indexOf(0x0a, offset);
    if (newline < 0) break;
    const header = data.toString('utf8', offset, newline).split(' ');
    offset = newline + 1;
    if (header[1] === 'missing') continue;
    const size = Number.parseInt(header[2] || '0', 10);
    if (!Number.isFinite(size) || size < 0 || offset + size > data.length) break;
    out.set(sha, data.subarray(offset, offset + size));
    offset += size + 1;
  }
  return out;
}

/** @param {string} root @param {string} commit */
export function listTree(root, commit) {
  const raw = git(root, ['ls-tree', '-r', '-z', commit]);
  const entries = [];
  for (const record of raw.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const meta = record.slice(0, tab).split(' ');
    const path = record.slice(tab + 1);
    if (meta[1] !== 'blob') continue;
    entries.push({ mode: meta[0], sha: meta[2], path });
  }
  return entries;
}

/** @param {string} root @param {string} commit */
export function changedPaths(root, commit) {
  const raw = gitTry(root, ['diff-tree', '--root', '-m', '--no-commit-id', '--name-only', '-r', '-z', commit]);
  return [...new Set(raw.split('\0').filter(Boolean))].sort();
}

/** @param {string} root @param {string} commit */
function commitMetadata(root, commit) {
  const raw = git(root, ['show', '-s', '--format=%an%x00%ae%x00%cn%x00%ce%x00%B', commit]);
  const parts = raw.split('\0');
  const [an = '', ae = '', cn = '', ce = ''] = parts;
  const message = parts.slice(4).join('\0');
  return { an, ae, cn, ce, message };
}

/**
 * @param {string} root
 * @param {string} commit
 * @param {{ personalTokens?: string[] }} [options]
 * @returns {Array<{kind:'commit', commit:string, rule:string, path?:string, line?:number, field?:string, entry?:string}>}
 */
export function scanCommit(root, commit, options = {}) {
  /** @type {any[]} */
  const findings = [];
  const meta = commitMetadata(root, commit);
  for (const finding of validatePublicationIdentity({ name: meta.an, email: meta.ae }, 'author', options)) {
    findings.push({ kind: 'commit', commit, field: 'author', rule: finding.rule });
  }
  for (const finding of validatePublicationIdentity({ name: meta.cn, email: meta.ce }, 'committer', options)) {
    findings.push({ kind: 'commit', commit, field: 'committer', rule: finding.rule });
  }
  for (const finding of scanText(meta.message, options)) {
    findings.push({ kind: 'commit', commit, field: 'message', rule: finding.rule, line: finding.line });
  }

  const changed = changedPaths(root, commit);
  if (changed.length === 0) return findings;
  const tree = listTree(root, commit);
  const byPath = new Map(tree.map((entry) => [entry.path, entry]));
  const relevant = changed.map((path) => byPath.get(path)).filter(Boolean);
  const blobs = readGitBlobs(root, relevant.map((entry) => entry.sha));
  for (const entry of relevant) {
    const buffer = blobs.get(entry.sha);
    if (!buffer) continue;
    for (const finding of scanPathBuffer(buffer, entry.path, options)) {
      findings.push({
        kind: 'commit', commit, path: entry.path, rule: finding.rule,
        line: finding.line, ...(finding.entry ? { entry: finding.entry } : {}),
      });
    }
  }
  return findings;
}

/**
 * @param {string} root
 * @param {string[]} commits
 * @param {{ personalTokens?: string[] }} options
 */
export function scanCommits(root, commits, options = {}) {
  const unique = [...new Set(commits)];
  /** @type {any[]} */
  const findings = [];
  for (const commit of unique) findings.push(...scanCommit(root, commit, options));
  return { commitCount: unique.length, findings };
}

/**
 * @param {string} root
 * @param {string} base
 * @param {string} head
 * @param {{ personalTokens?: string[] }} options
 */
export function scanCommitRange(root, base, head, options = {}) {
  const raw = gitTry(root, ['rev-list', '--reverse', `${base}..${head}`]);
  const commits = raw.split('\n').map((line) => line.trim()).filter(Boolean);
  return scanCommits(root, commits, options);
}

/**
 * @param {string} root
 * @param {string} refOrSha
 * @param {{ personalTokens?: string[] }} [options]
 */
export function scanTag(root, refOrSha, options = {}) {
  const resolved = gitTry(root, ['rev-parse', '--verify', refOrSha]).trim();
  /** @type {any[]} */
  const findings = [];
  if (!resolved) return { findings, targetCommit: '', annotated: false };
  const targetCommit = gitTry(root, ['rev-parse', '--verify', `${refOrSha}^{commit}`]).trim();
  const type = gitTry(root, ['cat-file', '-t', resolved]).trim();
  if (type !== 'tag') return { findings, targetCommit, annotated: false };
  const raw = git(root, ['cat-file', 'tag', resolved]);
  const split = raw.indexOf('\n\n');
  const headers = split >= 0 ? raw.slice(0, split) : raw;
  const message = split >= 0 ? raw.slice(split + 2) : '';
  const tagger = /^tagger (.+) <([^<>]+)> \d+ [+-]\d{4}$/m.exec(headers);
  if (!tagger) {
    findings.push({ kind: 'tag', ref: refOrSha, field: 'tagger', rule: 'unparseable-tagger-metadata' });
  } else {
    for (const finding of validatePublicationIdentity({ name: tagger[1], email: tagger[2] }, 'tagger', options)) {
      findings.push({ kind: 'tag', ref: refOrSha, field: 'tagger', rule: finding.rule });
    }
  }
  for (const finding of scanText(message, options)) {
    findings.push({ kind: 'tag', ref: refOrSha, field: 'message', rule: finding.rule, line: finding.line });
  }
  return { findings, targetCommit, annotated: true };
}

/**
 * Scan the index (what a commit would contain), reading blob content from Git
 * rather than the working tree.
 * @param {string} root
 * @param {{ personalTokens?: string[] }} [options]
 */
export function scanStaged(root, options = {}) {
  const raw = git(root, ['ls-files', '--stage', '-z']);
  const entries = [];
  for (const record of raw.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const [mode, sha, stage] = record.slice(0, tab).split(' ');
    const path = record.slice(tab + 1);
    if (mode === '160000') continue;
    entries.push({ mode, sha, stage, path });
  }
  const blobs = readGitBlobs(root, entries.map((entry) => entry.sha));
  /** @type {any[]} */
  const findings = [];
  for (const entry of entries) {
    const buffer = blobs.get(entry.sha);
    if (!buffer) continue;
    for (const finding of scanPathBuffer(buffer, entry.path, options)) {
      findings.push({
        kind: 'staged', path: entry.path, rule: finding.rule,
        line: finding.line, ...(finding.entry ? { entry: finding.entry } : {}),
      });
    }
  }
  return findings;
}

/**
 * Validate the local identity that a new commit/tag would record.
 * @param {string} root
 * @param {{ personalTokens?: string[] }} [options]
 */
export function checkConfiguredIdentity(root, options = {}) {
  const configured = (key) => gitTry(root, ['config', '--get', key]).trim();
  const authorName = process.env.GIT_AUTHOR_NAME || configured('user.name');
  const authorEmail = process.env.GIT_AUTHOR_EMAIL || configured('user.email');
  const committerName = process.env.GIT_COMMITTER_NAME || configured('user.name');
  const committerEmail = process.env.GIT_COMMITTER_EMAIL || configured('user.email');
  /** @type {any[]} */
  const findings = [];
  for (const finding of validatePublicationIdentity({ name: authorName, email: authorEmail }, 'author', options)) {
    findings.push({ kind: 'configuration', role: 'author', rule: finding.rule });
  }
  for (const finding of validatePublicationIdentity({ name: committerName, email: committerEmail }, 'committer', options)) {
    findings.push({ kind: 'configuration', role: 'committer', rule: finding.rule });
  }
  return findings;
}

/**
 * Resolve commit/tag updates announced on stdin to a pre-push hook.
 * @param {string} root
 * @param {string} remoteName
 * @param {string} stdinText
 * @param {{ personalTokens?: string[] }} [options]
 */
export function scanPrePush(root, remoteName, stdinText, options = {}) {
  /** @type {Set<string>} */
  const commitSet = new Set();
  /** @type {Array<{ref:string, sha:string}>} */
  const tags = [];
  const remotePattern = remoteName || 'origin';
  for (const line of stdinText.split('\n')) {
    if (!line.trim()) continue;
    const [localRef, localSha, _remoteRef, remoteSha] = line.trim().split(/\s+/);
    if (!localRef || !localSha || /^0+$/.test(localSha)) continue;
    if (localRef.startsWith('refs/tags/')) {
      tags.push({ ref: localRef, sha: localSha });
      const type = gitTry(root, ['cat-file', '-t', localSha]).trim();
      const commit = type === 'tag'
        ? gitTry(root, ['rev-parse', '--verify', `${localSha}^{commit}`]).trim()
        : (type === 'commit' ? localSha : '');
      if (commit) {
        const newCommits = gitTry(root, ['rev-list', commit, '--not', `--remotes=${remotePattern}`]);
        for (const sha of newCommits.split('\n')) if (sha.trim()) commitSet.add(sha.trim());
      }
      continue;
    }
    if (!localRef.startsWith('refs/heads/')) continue;
    if (remoteSha && !/^0+$/.test(remoteSha) && remoteSha !== localSha) {
      const range = gitTry(root, ['rev-list', `${remoteSha}..${localSha}`]);
      if (range.trim()) {
        for (const sha of range.split('\n')) if (sha.trim()) commitSet.add(sha.trim());
        continue;
      }
    }
    const excluded = gitTry(root, ['rev-list', localSha, '--not', `--remotes=${remotePattern}`]);
    for (const sha of excluded.split('\n')) if (sha.trim()) commitSet.add(sha.trim());
  }
  const commits = scanCommits(root, [...commitSet], options);
  /** @type {any[]} */
  const findings = [...commits.findings];
  for (const tag of tags) {
    for (const finding of scanTag(root, tag.sha, options).findings) {
      findings.push({ ...finding, ref: tag.ref });
    }
  }
  return { commitCount: commits.commitCount, tagCount: tags.length, findings };
}
