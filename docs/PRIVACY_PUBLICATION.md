# Privacy-safe publication workflow

This repository is public. Personal identifiers, private workspace paths,
personal mailboxes, credentials and unapproved author metadata must not reach a
public remote in any tree, staged index, intermediate commit, tag, release note
or publication artifact.

## One-time local setup per worktree

Requirements: Node.js 20.19+ or 22.12+, npm and Git.

```bash
npm ci
npm run privacy:setup
npm run privacy:setup:check
```

`npm run privacy:setup` deterministically:

- snapshots pre-existing local identity/workspace hints into a private file
  inside the Git metadata directory (never tracked or published);
- configures repository-local Git author/committer identity to the approved
  project identity `OpenHybrid <noreply@openhybrid.app>`;
- configures worktree-local `core.hooksPath` to `.githooks` for
  `pre-commit`, `commit-msg` and `pre-push` privacy checks.

The installer and `--check` never print private tokens. Do not bypass hooks
with `--no-verify`; fix the finding instead. If hooks are missing or the check
fails, do not push.

## What is checked

The shared scanner (`scripts/lib/privacy-scan.mjs`), Git object adapter
(`scripts/lib/privacy-git.mjs`) and CLI (`scripts/privacy-check.mjs`) enforce
generic fail-closed rules without embedding personal identifiers:

- **Pre-commit (staged index):** reads staged blobs from Git (not the working
  tree), rejects personal home/temp/workspace paths, personal identifiers,
  personal email addresses, credential/signing material, sensitive filenames,
  PNG text metadata and archive entry findings; verifies the configured author
  and committer identity.
- **Commit-msg:** scans the commit message before the commit exists.
- **Pre-push:** inspects every newly published commit in the proposed
  publication range — not only the final tree. Commits already reachable from
  this remote's advertised head or remote-tracking branches (for example,
  unchanged `main` commits included after rebasing an older branch) are already
  published and excluded; the advertised remote head and tracking refs are
  resolved explicitly and fail closed. A sensitive value introduced in one new
  commit and removed in a subsequent new commit is still detected and the push
  is blocked locally.
  Author/committer metadata and messages are checked, and annotated tag
  metadata/messages are checked for every pushed tag. Every non-deletion ref
  update is inspected or explicitly rejected: branch heads and tags
  (annotated and lightweight) are supported; other ref namespaces and
  unsupported/unresolvable objects fail closed. Deletions are skipped
  legitimately.
- **Fail-closed inspection:** mandatory Git operations (commit-range
  resolution, changed-path enumeration, tree/blob reads, staged index reads,
  tag/publication-object resolution) fail the check on error instead of
  converting failures into empty successful results. Only Git-successful
  empty ranges/commits are treated as legitimate no-op inspections.
- **Release publication:** release guards audit annotated tag metadata/messages
  and release notes; release asset preparation audits notes, checksums and
  artifact files (including ZIP/APK/AAB entry names, text entries and PNG
  metadata) before upload/publication.
- **CI:** `Required verification` includes an always-on `Privacy audit` job for
  every PR base/head range and release verification, independent of local
  hooks. It also validates repository tree content and generated evidence /
  screenshot metadata. Documentation-only PRs cannot skip it.

Manual artifact modes for release operators:

```bash
npm run privacy:check
node scripts/privacy-check.mjs --base=<base-sha> --head=<head-sha>
node scripts/privacy-check.mjs --tag=<tag-ref> --release-notes=<file>
node scripts/privacy-check.mjs --artifact=<file-or-directory>
```

## Approved publication identity and attribution

- **Approved project identity:** `OpenHybrid <noreply@openhybrid.app>` for
  author, committer and annotated tagger. Repository-local Git config provides
  this identity for development commits and tags.
- **Legitimate third-party contributors:** existing attribution is preserved.
  GitHub noreply identities are accepted for third-party author/committer
  attribution; project automation identities (`GitHub`,
  `dependabot[bot]`, `github-actions[bot]`) are accepted where GitHub generates
  them. Private mailbox metadata is not accepted for new publications.
- **GitHub web squash/merge and release publication:** GitHub-hosted UI merges
  and release publication attribute activity to the authenticated GitHub
  account, not to repository-local Git config. If a maintainer's personal
  GitHub account performs a web squash/merge, the resulting squash commit and
  GitHub Release carry that account's GitHub handle/noreply metadata, which
  ordinary repository configuration cannot override. Use a local squash/merge
  commit with the approved project identity and pre-push hooks, or an approved
  project GitHub App/bot account, when GitHub-side attribution must also use
  the project identity.
- **Automated workflows:** workflow-authored commits or tags must explicitly set
  an approved project or automation identity and pass the same privacy gate.
  Release workflow guards verify annotated tags; local tag creation uses the
  repo-local project identity and pre-push tag audit.
- **Protected branch merges:** `Required verification` must pass on the exact
  PR head; the exact resulting merge commit must still be checked if attribution
  is enforced at publication time.

## Development workflow requirement

All development, generated evidence, fixtures, screenshots and release notes
must pass local privacy verification **before** any push to a public remote and
before any publication artifact is uploaded or released. Apply this step to
every future milestone. If a privacy check fails, stop and remediate; do not
bypass hooks, publish around CI, or claim completion while known historical
exposure remains accessible.
