# Safe reconciliation of frozen 0.42.1 (PR #48) with 0.43.0

**Status:** documented strategy for later integration. Nothing in this document
has been executed against `main` or PR #48. PR #48 remains untouched, open and
draft pending physical owner acceptance.

## The situation

- The 0.42.1 release candidate is frozen at branch `opencode/remediation-0.42.1`,
  head `0827d841694b0147b6b4b31fb982fa2066897589`, draft PR #48 targeting `main`.
- `opencode/0.43.0-athlete-os` was created from that exact head so M0
  documentation and prototypes can be reviewed without disturbing 0.42.1.
- Public `main` is still at the 0.42.0 plus closeout commits
  (`f2dc9a42da3a3fd538859f6a95a479787df5ae84` at the time of M0).
- PR #48 is expected eventually to be squash-merged into `main`. A squash merge
  creates a **new commit** on `main` with the same tree as the approved PR head
  (or the tree of whatever final approved head exists then) but **different
  commit ancestry**. Plain `git merge main` or opening the 0.43.0 PR against
  `main` before that merge would either duplicate 0.42.1 history or include the
  entire 0.42.1 diff as if it were new 0.43.0 work.

## Rule zero — do not disturb the frozen candidate

Until the owner explicitly approves and merges PR #48:

- do not push to `opencode/remediation-0.42.1`;
- do not rebase, squash, amend, cherry-pick from or comment on PR #48;
- do not target `main` from `opencode/0.43.0-athlete-os` in a way that proposes
  merging 0.42.1 changes;
- do not regenerate or edit 0.42.1 release evidence or package version mirrors.

For M0 review the 0.43.0 draft PR uses `opencode/remediation-0.42.1` as its base
so the diff shown is only the M0 addition. When PR #48 lands, follow the
sequence below and retarget the draft PR to `main`.

## Recommended reconciliation sequence

1. **Wait for the approved exact head of PR #48 to merge** into `main` via the
   protected squash-merge process. Do not merge 0.43.0 first.
2. **Fetch and record identities.**
   ```bash
   git fetch public --prune
   git rev-parse public/main
   git rev-parse opencode/remediation-0.42.1   # must still be the approved head
   git rev-parse 0827d841694b0147b6b4b31fb982fa2066897589
   ```
   Record the squash-merge commit on `main` as `$SQUASH` and compare its tree
   with the approved PR head tree:
   ```bash
   git diff --quiet 0827d841694b0147b6b4b31fb982fa2066897589 "$SQUASH"
   ```
   If trees differ (for example PR #48 received further approved commits or the
   merge included conflict resolutions), treat the actual approved candidate
   tree as the new base and inspect the delta before rebasing; do not assume
   parity.
3. **Create a backup ref for the 0.43.0 work** (`opencode/0.43.0-athlete-os-pre-rebase`)
   in case the replay needs comparison.
4. **Replay only 0.43.0 commits onto the squashed main commit** — never merge
   the old 0.42.1 chain:
   ```bash
   git switch opencode/0.43.0-athlete-os
   git rebase --onto "$SQUASH" 0827d841694b0147b6b4b31fb982fa2066897589
   ```
   Because the tree at `$SQUASH` equals the tree at the 0.42.1 head, every
   0.43.0 commit patch should apply cleanly. If it does not, stop and inspect
   the conflicting commit; do not resolve by copying an entire file from the
   old base without checking the approved 0.42.1 tree.
5. **Prove no duplication and no loss:**
   ```bash
   git range-diff 0827d841694b0147b6b4b31fb982fa2066897589..opencode/0.43.0-athlete-os-pre-rebase \
                  "$SQUASH"..opencode/0.43.0-athlete-os
   git diff --stat "$SQUASH"..opencode/0.43.0-athlete-os
   ```
   The second diff must list only 0.43.0 files (M0 docs/prototype/scripts/test
   first, then later milestone changes). It must contain no 0.42.1-only file.
6. **Retarget the draft 0.43.0 PR** from `opencode/remediation-0.42.1` to
   `main`. GitHub should then show only the 0.43.0 commits/files. Do not close
   and recreate the branch; keep review history where practical.
7. **Re-run required verification** on the rebased exact head:
   `npm ci`, `npm run privacy:setup`, `npm run verify`, the full browser
   inventory (`npm run browser:verify` / `preflight` as risk requires), and
   confirm the 0.42.1 runtime/test baseline is still present. Because the M0
   change set is docs/scripts/test-only, the first rebase should also confirm
   `git diff --quiet "$SQUASH" -- js css index.html sw.js android package.json`
   for the M0 commit range.
8. **Do not bump `androidVersionCode` during reconciliation.** The version
   mirrors stay at the 0.42.1 values until the first 0.43.0 production change
   milestone, which will move to 0.43.0 / 1667 (subject to repository checks).

## If PR #48 changes or is replaced before merge

| Scenario | Safe action |
| --- | --- |
| PR #48 receives further approved commits | Rebase 0.43.0 onto the final approved head/tree using the same `--onto` approach; inspect the delta between the old and new 0.42.1 trees first. |
| PR #48 is closed without merging | Wait for a maintainer decision on the replacement base. Rebase 0.43.0 onto the actual `main` (0.42.0 + closeout) and, as a separate explicitly reviewed commit, re-apply any required 0.42.1 fixes that are still needed. Do not silently reintroduce an unmerged candidate. |
| 0.43.0 milestone branches exist before reconciliation | Each milestone branch is based on `opencode/0.43.0-athlete-os`; rebase the integration branch first, then replay/retarget milestone branches or merge them into the reconciled integration branch under review. Never merge the old 0.42.1 chain into a milestone branch. |
| Conflict during rebase | Prefer keeping the approved 0.42.1 tree and re-applying the 0.43.0 change on top. Do not resolve by accepting an older 0.42.1-side deletion or wholesale file replacement without comparing the three trees. |

## Why this preserves both changes

- **0.42.1 changes are not duplicated:** the base of the rebased 0.43.0 series
  is the squashed 0.42.1 commit on `main`; GitHub compares from `main`, so
  files untouched by 0.43.0 never appear in the 0.43.0 PR.
- **0.42.1 changes are not lost:** the new base tree contains every approved
  0.42.1 file; replaying only 0.43.0 commits cannot delete them unless a
  0.43.0 commit deliberately touches the same file, which review and the
  range-diff make visible.
- **Commit graph stays linear:** no merge commit from the old PR branch and no
  duplicate history that would confuse `blame`, release heads or comparison
  against the protected `main`.
- **M0 conflicts are minimal:** M0 only adds new files under
  `docs/design/athlete-os-0.43.0/`, two `scripts/athlete-os-043-*` scripts and
  a docs test, so the replay is expected to be conflict-free; later milestones
  touching shared files must rebase after this reconciliation.

## Milestone branch hygiene

Once PR #48 has merged and the 0.43.0 integration branch is rebased onto `main`:

- keep `opencode/0.43.0-athlete-os` as the integration branch;
- create scope branches such as `opencode/0.43.0-m1-personalisation`,
  `opencode/0.43.0-m2-desktop`, `opencode/0.43.0-m4-nutrition`,
  `opencode/0.43.0-m5-coaching`, `opencode/0.43.0-m3-sync` from the current
  integration head;
- integrate each milestone back into `opencode/0.43.0-athlete-os` only after
  its own review, tests and visual evidence, preserving the frozen 0.42.1
  release tag and public release history;
- never rewrite or force-push public release tags `v0.41.1`, `v0.42.0` or the
  future `v0.42.1` tag once published.
