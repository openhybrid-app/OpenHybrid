// @ts-check
// =============================================================================
// REQUIRED PRIVACY GATE (scripts/privacy-check.mjs)
//
// Modes:
//   default            tree + local unpushed commits (+ CI range/tag env)
//   --base/--head      exact PR/publication commit range (CI)
//   --tag <ref>        annotated tag metadata/message
//   --release-notes    release notes file
//   --artifact         publication artifact file/directory/APK/ZIP
//   --staged           pre-commit staged index plus configured identity
//   --commit-msg file  commit-msg hook message check
//   --pre-push r url   pre-push hook refs from stdin
//
// Findings never echo matched sensitive values.
// =============================================================================
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectPersonalTokens, scanPublicationArtifact, scanReleaseNotes, scanRepository, scanText,
} from './lib/privacy-scan.mjs';
import {
  checkConfiguredIdentity, git, scanCommitRange, scanPrePush, scanStaged, scanTag,
} from './lib/privacy-git.mjs';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHA_RE = /^[0-9a-f]{40}$/;

function parseOptions(argv) {
  const out = { tags: [], releaseNotes: [], artifacts: [], base: '', head: '', root: '', help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--staged') out.staged = true;
    else if (arg === '--commit-msg') { out.commitMsg = argv[++i] || ''; }
    else if (arg === '--pre-push') { out.prePush = true; out.remoteName = argv[++i] || 'origin'; out.remoteUrl = argv[++i] || ''; }
    else if (arg.startsWith('--root=')) out.root = arg.slice(7);
    else if (arg === '--root') out.root = argv[++i] || '';
    else if (arg.startsWith('--base=')) out.base = arg.slice(7);
    else if (arg === '--base') out.base = argv[++i] || '';
    else if (arg.startsWith('--head=')) out.head = arg.slice(7);
    else if (arg === '--head') out.head = argv[++i] || '';
    else if (arg.startsWith('--tag=')) out.tags.push(arg.slice(6));
    else if (arg === '--tag') out.tags.push(argv[++i] || '');
    else if (arg.startsWith('--release-notes=')) out.releaseNotes.push(arg.slice(16));
    else if (arg === '--release-notes') out.releaseNotes.push(argv[++i] || '');
    else if (arg.startsWith('--artifact=')) out.artifacts.push(arg.slice(11));
    else if (arg === '--artifact') out.artifacts.push(argv[++i] || '');
  }
  return out;
}

function formatFinding(finding) {
  const loc = finding.entry ? `${finding.path || finding.label || ''}!${finding.entry}` : (finding.path || finding.label || '');
  const line = finding.line ? `:${finding.line}` : '';
  switch (finding.kind) {
    case 'file': return `${finding.file}${line} [${finding.rule}]`;
    case 'staged': return `staged:${loc}${line} [${finding.rule}]`;
    case 'commit': {
      const where = finding.path ? `${loc}${line} ` : (finding.field ? `${finding.field} ` : '');
      return `commit ${String(finding.commit).slice(0, 10)}: ${where}[${finding.rule}]`;
    }
    case 'tag': return `tag ${finding.ref || 'ref'}: ${finding.field || 'metadata'}${line} [${finding.rule}]`;
    case 'configuration': return `local-git-${finding.role || 'identity'} [${finding.rule}]`;
    case 'release-notes': return `release-notes:${finding.label || 'notes'}${line} [${finding.rule}]`;
    case 'artifact': return `artifact:${finding.label || 'artifact'}${line} [${finding.rule}]`;
    case 'commit-msg': return `commit-message${line} [${finding.rule}]`;
    default: return `${finding.kind || 'finding'}:${String(finding.rule || 'unknown')}`;
  }
}

function finish(failures, summary) {
  const unique = [...new Set(failures.map(formatFinding))];
  if (unique.length) {
    console.error(`Privacy check FAILED (${unique.length}):`);
    for (const failure of unique) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(`Privacy check PASS — ${summary}; 0 findings.`);
}

function readStdin() {
  try { return readFileSync(0, 'utf8'); } catch { return ''; }
}

const argv = process.argv.slice(2);
const options = parseOptions(argv);
const root = path.resolve(options.root || SCRIPT_ROOT);

if (options.help) {
  console.log('Usage: node scripts/privacy-check.mjs [--staged | --commit-msg <file> | --pre-push <remote> <url> | --base <sha> --head <sha> | --tag <ref> | --release-notes <file> | --artifact <path>]');
  process.exit(0);
}

if (options.staged) {
  const personalTokens = collectPersonalTokens(root, { includeEnvironment: true });
  const failures = [
    ...checkConfiguredIdentity(root, { personalTokens }).map((finding) => ({ ...finding, kind: 'configuration' })),
    ...scanStaged(root, { personalTokens }),
  ];
  finish(failures, 'staged index and configured identity clean');
}

if (options.commitMsg) {
  if (!options.commitMsg || !existsSync(options.commitMsg)) {
    finish([{ kind: 'file', file: 'commit-message', rule: 'missing-commit-message-file' }], 'commit message');
  }
  const personalTokens = collectPersonalTokens(root, { includeEnvironment: true });
  const findings = scanText(readFileSync(options.commitMsg, 'utf8'), { personalTokens })
    .map((finding) => ({ kind: 'commit-msg', rule: finding.rule, line: finding.line }));
  finish(findings, 'commit message clean');
}

if (options.prePush) {
  const personalTokens = collectPersonalTokens(root, { includeEnvironment: true });
  const stdin = readStdin();
  const result = scanPrePush(root, options.remoteName, stdin, { personalTokens });
  finish(result.findings, `${result.commitCount} commit(s), ${result.tagCount} tag(s) validated before push`);
}

const personalTokens = collectPersonalTokens(root, { includeEnvironment: true });
const failures = [];

for (const finding of scanRepository(root, { includeUntracked: true, personalTokens })) {
  failures.push({ kind: 'file', ...finding });
}

const base = options.base || process.env.PRIVACY_BASE_SHA || '';
const head = options.head || process.env.PRIVACY_HEAD_SHA || '';
let commitsScanned = 0;
if (base || head) {
  if (!SHA_RE.test(base) || !SHA_RE.test(head)) {
    failures.push({ kind: 'file', file: 'privacy-range', rule: 'malformed-base-or-head-sha' });
  } else {
    const result = scanCommitRange(root, base, head, { personalTokens });
    commitsScanned = result.commitCount;
    failures.push(...result.findings);
  }
} else if (process.env.PRIVACY_SKIP_LOCAL_UNPUSHED !== '1' && process.env.CI !== 'true' && process.env.GITHUB_ACTIONS !== 'true') {
  try {
    const raw = git(root, ['rev-list', 'HEAD', '--not', '--remotes']);
    const commits = raw.split('\n').map((line) => line.trim()).filter(Boolean);
    if (commits.length) {
      const { scanCommits } = await import('./lib/privacy-git.mjs');
      const result = scanCommits(root, commits, { personalTokens });
      commitsScanned += result.commitCount;
      failures.push(...result.findings);
    }
  } catch { /* no commit history yet */ }
}

const tagRefs = [...options.tags];
if (process.env.PRIVACY_TAG_REF) tagRefs.push(process.env.PRIVACY_TAG_REF);
let tagsScanned = 0;
for (const ref of [...new Set(tagRefs.filter(Boolean))]) {
  let resolved = '';
  try { resolved = git(root, ['rev-parse', '--verify', `${ref}^{commit}`]).trim(); } catch { resolved = ''; }
  if (!resolved) {
    failures.push({ kind: 'tag', ref: ref.startsWith('refs/') ? ref : `refs/tags/${ref}`, field: 'metadata', rule: 'unresolvable-tag-ref' });
    continue;
  }
  tagsScanned += 1;
  failures.push(...scanTag(root, ref, { personalTokens }).findings);
}

let releaseNotesScanned = 0;
for (const notePath of options.releaseNotes) {
  if (!notePath || !existsSync(notePath) || !statSync(notePath).isFile()) {
    failures.push({ kind: 'release-notes', label: notePath ? path.basename(notePath) : 'missing', rule: 'unreadable-release-notes' });
    continue;
  }
  releaseNotesScanned += 1;
  for (const finding of scanReleaseNotes(notePath, { personalTokens })) {
    failures.push({ kind: 'release-notes', ...finding });
  }
}

let artifactsScanned = 0;
for (const artifactPath of options.artifacts) {
  if (!artifactPath || !existsSync(artifactPath)) {
    failures.push({ kind: 'artifact', label: artifactPath ? path.basename(artifactPath) : 'missing', rule: 'missing-publication-artifact' });
    continue;
  }
  artifactsScanned += 1;
  try {
    for (const finding of scanPublicationArtifact(artifactPath, { personalTokens })) {
      failures.push({ kind: 'artifact', ...finding });
    }
  } catch (error) {
    failures.push({ kind: 'artifact', label: path.basename(artifactPath), rule: 'unreadable-publication-artifact' });
  }
}

const parts = ['tree clean'];
if (commitsScanned) parts.push(`${commitsScanned} commit(s) validated`);
if (tagsScanned) parts.push(`${tagsScanned} tag(s) validated`);
if (releaseNotesScanned) parts.push(`${releaseNotesScanned} release note file(s) validated`);
if (artifactsScanned) parts.push(`${artifactsScanned} artifact(s) validated`);
finish(failures, parts.join('; '));
