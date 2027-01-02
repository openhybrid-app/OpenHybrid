// @ts-check
// =============================================================================
// GIT PUBLICATION PRIVACY CHECKS (scripts/lib/privacy-git.mjs)
//
// Mandatory Git operations fail closed: errors resolving ranges, changed paths,
// trees, blobs, tags or publication objects raise PrivacyInspectionError rather
// than becoming empty successful scans. Legitimate empty results are only
// returned when Git exits successfully with empty output.
// =============================================================================
import { execFileSync } from 'node:child_process';
import {
  PrivacyInspectionError, scanPathBuffer, scanText, validatePublicationIdentity,
} from './privacy-scan.mjs';

export { PrivacyInspectionError };

/** @param {string} root @param {string[]} args @param {{ input?: string | Buffer, binary?: boolean, maxBuffer?: number }} [options] */
export function git(root, args, options = {}) {
  const result = execFileSync('git', args, {
    cwd: root,
    input: options.input,
    encoding: options.binary ? undefined : 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: options.maxBuffer || 128 * 1024 * 1024,
  });
  if (options.binary) return /** @type {Buffer} */ (result);
  return String(result);
}

/**
 * Run a mandatory Git inspection operation; any failure throws fail-closed.
 * @param {string} root
 * @param {string[]} args
 * @param {string} rule
 * @param {{ input?: string | Buffer, binary?: boolean, maxBuffer?: number }} [options]
 */
export function inspectGit(root, args, rule, options = {}) {
  try {
    return git(root, args, options);
  } catch {
    throw new PrivacyInspectionError(rule);
  }
}

/**
 * Batch-read Git blobs; any missing object, non-blob or malformed response
 * fails closed.
 * @param {string} root
 * @param {string[]} shas
 * @returns {Map<string, Buffer>}
 */
export function readGitBlobs(root, shas) {
  const unique = [...new Set(shas.filter(Boolean))];
  /** @type {Map<string, Buffer>} */
  const out = new Map();
  if (unique.length === 0) return out;
  // Process bounded batches. A staged index can legitimately contain more raw
  // blob bytes than one process buffer (the repository already carries large
  // visual evidence), and batching preserves the exact fail-closed scan
  // without weakening any rule or inspecting fewer blobs.
  const BATCH_SIZE = 256;
  for (let start = 0; start < unique.length; start += BATCH_SIZE) {
    const batch = unique.slice(start, start + BATCH_SIZE);
    const data = /** @type {Buffer} */ (inspectGit(root, ['cat-file', '--batch'], 'blob-read-failed', {
      input: batch.join('\n') + '\n', binary: true, maxBuffer: 256 * 1024 * 1024,
    }));
    let offset = 0;
    for (const sha of batch) {
      const newline = data.indexOf(0x0a, offset);
      if (newline < 0) throw new PrivacyInspectionError('blob-read-failed');
      const header = data.toString('utf8', offset, newline).split(' ');
      offset = newline + 1;
      if (header[1] !== 'blob') throw new PrivacyInspectionError('blob-read-failed');
      const size = Number.parseInt(header[2] || '', 10);
      if (!Number.isFinite(size) || size < 0 || offset + size > data.length) {
        throw new PrivacyInspectionError('blob-read-failed');
      }
      out.set(sha, data.subarray(offset, offset + size));
      offset += size + 1;
    }
  }
  return out;
}

/** @param {string} root @param {string} commit */
export function listTree(root, commit) {
  const raw = inspectGit(root, ['ls-tree', '-r', '-z', commit], 'tree-read-failed');
  const entries = [];
  for (const record of raw.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    if (tab < 0) throw new PrivacyInspectionError('tree-read-failed');
    const meta = record.slice(0, tab).split(' ');
    const path = record.slice(tab + 1);
    if (meta.length < 3 || !path) throw new PrivacyInspectionError('tree-read-failed');
    if (meta[1] !== 'blob') continue;
    entries.push({ mode: meta[0], sha: meta[2], path });
  }
  return entries;
}

/** @param {string} root @param {string} commit */
export function changedPaths(root, commit) {
  const raw = inspectGit(
    root, ['diff-tree', '--root', '-m', '--no-commit-id', '--name-only', '-r', '-z', commit],
    'changed-path-enumeration-failed',
  );
  return [...new Set(raw.split('\0').filter(Boolean))].sort();
}

/** @param {string} root @param {string} commit */
function commitMetadata(root, commit) {
  const raw = inspectGit(root, ['show', '-s', '--format=%an%x00%ae%x00%cn%x00%ce%x00%B', commit], 'commit-metadata-read-failed');
  const parts = raw.split('\0');
  const [an = '', ae = '', cn = '', ce = ''] = parts;
  const message = parts.slice(4).join('\0');
  return { an, ae, cn, ce, message };
}

/**
 * @param {string} root
 * @param {string} commit
 * @param {{ personalTokens?: string[] }} [options]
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
    if (!buffer) throw new PrivacyInspectionError('blob-read-failed');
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
  const SHA_RE = /^[0-9a-f]{40}$/;
  if (!SHA_RE.test(base) || !SHA_RE.test(head)) {
    throw new PrivacyInspectionError('commit-range-resolution-failed');
  }
  const raw = inspectGit(root, ['rev-list', '--reverse', `${base}..${head}`], 'commit-range-resolution-failed');
  const commits = raw.split('\n').map((line) => line.trim()).filter(Boolean);
  return scanCommits(root, commits, options);
}

/**
 * @param {string} root
 * @param {string} refOrSha
 * @param {{ personalTokens?: string[] }} [options]
 */
export function scanTag(root, refOrSha, options = {}) {
  const resolved = inspectGit(root, ['rev-parse', '--verify', refOrSha], 'tag-resolution-failed').trim();
  if (!resolved) throw new PrivacyInspectionError('tag-resolution-failed');
  const type = inspectGit(root, ['cat-file', '-t', resolved], 'tag-read-failed').trim();
  if (type === 'commit') return { findings: [], targetCommit: resolved, annotated: false };
  if (type !== 'tag') throw new PrivacyInspectionError('unsupported-tag-object-type');

  const raw = inspectGit(root, ['cat-file', 'tag', resolved], 'tag-read-failed');
  const split = raw.indexOf('\n\n');
  const headers = split >= 0 ? raw.slice(0, split) : raw;
  const message = split >= 0 ? raw.slice(split + 2) : '';
  const targetType = /^type (.+)$/m.exec(headers)?.[1]?.trim() || '';
  const targetCommit = /^object ([0-9a-f]{40})$/m.exec(headers)?.[1]?.trim() || '';
  if (!targetCommit || targetType !== 'commit') throw new PrivacyInspectionError('unsupported-tag-target-type');
  const targetFound = inspectGit(root, ['cat-file', '-t', targetCommit], 'tag-target-resolution-failed').trim();
  if (targetFound !== 'commit') throw new PrivacyInspectionError('tag-target-resolution-failed');

  /** @type {any[]} */
  const findings = [];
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
 * rather than the working tree. Missing staged blobs fail closed.
 * @param {string} root
 * @param {{ personalTokens?: string[] }} [options]
 */
export function scanStaged(root, options = {}) {
  const raw = inspectGit(root, ['ls-files', '--stage', '-z'], 'staged-index-read-failed');
  const entries = [];
  for (const record of raw.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    if (tab < 0) throw new PrivacyInspectionError('staged-index-read-failed');
    const [mode, sha, stage] = record.slice(0, tab).split(' ');
    const path = record.slice(tab + 1);
    if (!mode || !sha || !path) throw new PrivacyInspectionError('staged-index-read-failed');
    if (mode === '160000') continue;
    entries.push({ mode, sha, stage, path });
  }
  const blobs = readGitBlobs(root, entries.map((entry) => entry.sha));
  /** @type {any[]} */
  const findings = [];
  for (const entry of entries) {
    const buffer = blobs.get(entry.sha);
    if (!buffer) throw new PrivacyInspectionError('blob-read-failed');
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
  const configured = (key) => {
    try { return git(root, ['config', '--get', key]).trim(); } catch { return ''; }
  };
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
 * Every non-deletion ref update is inspected or explicitly rejected. Unresolvable
 * or unsupported publication objects fail closed.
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
  /** @type {any[]} */
  const findings = [];
  const remotePattern = remoteName || 'origin';
  let deletions = 0;
  const SHA_RE = /^[0-9a-f]{40}$/;
  const ZERO_RE = /^0{40}$/;

  for (const rawLine of stdinText.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const fields = line.split(/\s+/);
    if (fields.length !== 4) {
      findings.push({ kind: 'ref', rule: 'malformed-pre-push-update' });
      continue;
    }
    const [_localRef, localSha, remoteRef, remoteSha] = fields;
    if (!remoteRef || !remoteRef.startsWith('refs/')) {
      findings.push({ kind: 'ref', rule: 'invalid-pre-push-ref' });
      continue;
    }
    if (ZERO_RE.test(localSha)) {
      deletions += 1;
      continue;
    }
    if (!SHA_RE.test(localSha) || !SHA_RE.test(remoteSha)) {
      findings.push({ kind: 'ref', rule: 'invalid-pre-push-object-id' });
      continue;
    }
    if (!remoteRef.startsWith('refs/heads/') && !remoteRef.startsWith('refs/tags/')) {
      findings.push({ kind: 'ref', rule: 'unsupported-publication-ref' });
      continue;
    }
    for (const finding of scanText(remoteRef, options)) {
      findings.push({ kind: 'ref', rule: `publication-ref-${finding.rule}` });
    }

    if (remoteRef.startsWith('refs/heads/')) {
      const type = inspectGit(root, ['cat-file', '-t', localSha], 'publication-object-resolution-failed').trim();
      if (type !== 'commit') {
        findings.push({ kind: 'ref', rule: 'unsupported-publication-object-type' });
        continue;
      }
      let raw = '';
      if (!ZERO_RE.test(remoteSha)) {
        const remoteType = inspectGit(root, ['cat-file', '-t', remoteSha], 'publication-object-resolution-failed').trim();
        if (remoteType !== 'commit') {
          findings.push({ kind: 'ref', rule: 'unsupported-remote-object-type' });
          continue;
        }
        // Only commits newly published by this update are inspected: exclude
        // the advertised remote head and every commit already reachable from
        // this remote's tracking branches (e.g. main commits merged into an
        // older feature branch before rebasing). Fail closed if resolution fails.
        raw = inspectGit(root, ['rev-list', localSha, '--not', remoteSha, `--remotes=${remotePattern}`], 'commit-range-resolution-failed');
      } else {
        raw = inspectGit(root, ['rev-list', localSha, '--not', `--remotes=${remotePattern}`], 'commit-range-resolution-failed');
      }
      for (const sha of raw.split('\n')) if (sha.trim()) commitSet.add(sha.trim());
      continue;
    }

    // refs/tags/*
    const tag = scanTag(root, localSha, options);
    tags.push({ ref: remoteRef, sha: localSha });
    for (const finding of tag.findings) findings.push({ ...finding, ref: remoteRef });
    const raw = inspectGit(root, ['rev-list', tag.targetCommit, '--not', `--remotes=${remotePattern}`], 'commit-range-resolution-failed');
    for (const sha of raw.split('\n')) if (sha.trim()) commitSet.add(sha.trim());
  }

  const commits = scanCommits(root, [...commitSet], options);
  return {
    commitCount: commits.commitCount,
    tagCount: tags.length,
    deletionCount: deletions,
    findings: [...commits.findings, ...findings],
  };
}
