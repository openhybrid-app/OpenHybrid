# Historical volume recovery — complete backup integrity, snapshot verification and crash-safe transactions

**Status:** 0.41.0 foundation corrective pass preserved in the released **0.41.0 / Android versionCode 1662 / schema v24** build (see [`docs/release-notes/0.41.0.md`](../release-notes/0.41.0.md)). The foundation candidate was previously schema v23 and unreleased; the final 0.41.0 release adds additive schema v24 and M4–M8 implementation.

## R1 — Complete backup integrity (backup format v3)

`js/workout/volume-recovery.js` now emits and validates backup format **v3**
(`VOLUME_RECOVERY_BACKUP_VERSION = 3`, kind `openhybrid-volume-recovery`,
stored under the existing `openhybrid_volume_recovery_backup_v1` key so
installed-candidate bytes are never silently discarded):

- `entryCount`: explicit original number of ordered entries.
- Every entry has a deterministic `order` (0..n-1), canonical locator/key,
  occurrence/identity metadata, before/after presence flags and snapshots,
  fingerprints/content fingerprints and no duplicate keys/locators.
- `integrity`: deterministic 64-bit digest over canonical complete ordered
  payload: `version`, `kind`, `createdAt`, `dataset`, `entryCount`, and the
  ordered `entries` array (including every before/after field, order,
  fingerprint, metadata and occurrence).
- Validation rejects missing/inserted/duplicated entries, removed entries
  (count/order/integrity mismatch), reordered entries (order/integrity),
  modified entries/metadata/fingerprints, missing integrity, malformed
  dataset/flags/versions/snapshots, and non-increasing entry keys.

**Accidental corruption vs deliberate modification:** this digest is an
unkeyed deterministic local consistency check, not a cryptographic signature.
It reliably detects truncated writes, partial restores, accidental edits,
stale/incomplete payloads and internally inconsistent backups. A deliberate
local attacker who can rewrite localStorage and also recompute `entryCount`,
entry `order`, fields and `integrity` can construct a self-consistent backup;
without an external trusted/keyed anchor this cannot be distinguished from a
legitimately generated backup. Protection against deliberate modification is
the local-only device trust boundary, not the digest.

**Existing backup formats:** v1/v2 backups are rejected explicitly with
`reason: invalid-backup`, `detail: unsupported-backup-version` (and preserved
in `validateVolumeRecoveryBackup` results/UI). Their raw localStorage bytes are
never rewritten or removed by validation/rollback. The recovery UI displays that
an older/damaged backup is preserved but cannot be restored, disables Apply
while it exists, and offers Download backup plus explicit **Discard old
backup** confirmation. Valid v3 backups round-trip and restore normally.

## R2 — Original snapshot verification before rollback commit

Before any rollback mutation, every staged row is reconstructed from the
current row plus the backup entry's stored original presence flags/version/
snapshot; state is not mutated during reconstruction. Validation requires:

- exact before/after presence flags, `calcVersion === SET_CALC_VERSION` (2),
  valid calculation snapshot shape and metadata;
- original snapshot matches the known historical zero-implement external
  weighted defect signature (`external-load`, `weighted`,
  `implementsMovedPerRep === 0`, `combined`, `standard`) and the corrected
  snapshot is a valid recovered snapshot (`implementsMovedPerRep > 0`);
- reconstructed original row matches both `beforeFingerprint` and
  `beforeContentFingerprint`; current corrected row matches both after
  fingerprints, `after.calcVersion` and `after.calc`;
- stable identity/occurrence, date, lift ordinal/set count and ordering still
  match the backup;
- all entries pass before any commit; any mismatch rejects the complete
  rollback (`rollback-conflict` / `original-snapshot-mismatch`) leaving the
  exact state unchanged.

Legitimate historical defective snapshots (including their `implementsMovedPerRep: 0`
and suppressed PR/e1RM policy) remain restorable byte-for-byte.

## R3 — Crash-consistent recovery transaction

`js/workout/volume-recovery-transaction.js` implements a durable two-record
protocol over localStorage:

- **Committed backup key** `openhybrid_volume_recovery_backup_v1`: last
  committed v3 rollback backup.
- **Transaction journal key** `openhybrid_volume_recovery_tx_v1`: versioned,
  integrity-digested journal with `txId`, operation (`apply`/`rollback`),
  `createdAt`, `ownerTabId`, `leaseExpiresAt`, `baseCommittedRaw` (previous
  committed backup raw), `stagedBackupRaw` (new v3 backup raw for apply; null
  for rollback) and `startLayout` (per-entry `before`/`after` state at start).

### Protocol

1. Reconcile any pending journal and verify no other transaction is active;
   read the committed backup and verify it is valid v3 before apply.
2. Apply/rollback mutates in-memory rows only after preview/validation.
3. Write and read-back-verify the journal **before** awaiting `saveState()`.
   The previous committed backup is not touched in this phase.
4. Await the existing atomic workout state save (full local state or split
   storage slices + compact root; archived-week shell replacement remains
   compatible).
5. Verify the journal is still ours (`exact raw`/`txId`), the committed backup
   still equals `baseCommittedRaw` and current rows equal the target layout.
   Then commit the backup change (apply: verify-write staged v3 backup; rollback:
   verify-remove committed backup), read back and verify, then remove and
   verify-remove the journal. Any failure returns an explicit error and keeps
   the journal/previous backup for reconciliation; success is never reported
   when write/restore/remove verification fails.
6. On cancellation/save failure, abort only if the journal still belongs to
   this transaction and the committed backup is still the base; otherwise fail
   closed without overwriting newer records.

### Crash reconciliation (startup + opening recovery sheet)

App bootstrap awaits `reconcileVolumeRecoveryOnStartup` after state is loaded;
opening Check workout volume reconciles again. **Authoritative persisted state
first:** before any abort/commit/repair decision reconciliation reads the
authoritative workout state from local storage (and materializes split-storage
archived/recording slices when the split marker is present), computes a
deterministic content generation over schema/activation/program/weeks, and
bases every decision on that persisted state — never solely on a caller's
possibly stale in-memory snapshot. If storage/JSON/split slices/state cannot be
established, reconciliation fails closed with
`authoritative-state-unavailable`, preserving the journal and committed backup.
A stale other tab whose in-memory state differs from the authoritative target
therefore finalizes the authoritative backup/rollback outcome (returning
`inMemoryStale: true`) instead of aborting/repairing from stale memory; mixed
partial-state repair requires the in-memory snapshot to match the authoritative
content generation, otherwise it fails closed with `stale-in-memory-state`.
Independently reproduced before this correction against `46123a72`: after lease
expiry a stale tab returned `{ ok: true, action: 'aborted', operation: 'apply' }`
and removed the journal while authoritative persisted state was corrected. After
the correction the same stale tab returns `committed-apply` (or
`committed-rollback`), promotes/clears the authoritative backup, removes the
journal, leaves stale memory untouched and subsequent reconciliation returns
`action: 'none'`; real two-tab Chromium apply/rollback regressions cover it.
Outcomes:

| Observed state | Journal | Result |
|---|---|---|
| Rows match recorded `startLayout` (state save never committed) | apply/rollback | Abort journal, keep previous committed backup |
| Rows match target (`after` for apply; `before` for rollback; backup commit may be mid-flight) | apply/rollback | Finalize: promote staged backup for apply or clear committed backup for rollback; remove journal idempotently |
| Mixed before/after rows (e.g. interruption across split-storage slice/root writes) | apply/rollback | Reconstruct rows to `startLayout` from validated snapshots, persist through `saveState`, verify layout, then abort while keeping previous backup; if persistence fails, restore in-memory mixed state, preserve journal/backup and report failure |
| Rows missing/modified/conflicting | any | Fail closed; preserve journal and committed backup for review; no success |
| Journal malformed/tampered integrity | any | Preserve raw journal/backup; report `invalid-journal`; no overwrite |
| Journal owned by another tab inside lease | any | Refuse to reconcile/overwrite (`transaction-active-in-other-tab`); row/tab transaction left intact |
| Expired orphan lease | any | Reconcile as above |
| Previous backup removal/write/restore fails | any | Explicit failure; journal preserves previous/staged raw until a later verified reconciliation |

Storage read/write/quota/removal exceptions are caught and reported with
explicit reasons (`storage-read-failed`, `journal-write-failed`,
`backup-write-failed`, `backup-remove-failed`, `journal-remove-failed`,
`restore-failed`, `repair-persist-failed`, `transaction-conflict`). The UI
never shows the success status for a failed/partial commit; it directs the user
to reload/reconcile while preserving any pending journal.

### Concurrency and compatibility

- Each tab has a stable sessionStorage tab id; journals carry an owner and
  lease. Fresh foreign journals block; expired orphans reconcile from the
  authoritative persisted state/generation; stale tabs compare exact journal
  raw + committed base and fail `transaction-conflict` rather than overwriting
  newer journal/backup values. Two-tab Chromium coverage exercises both apply
  and rollback with stale in-memory state, expired leases and interrupted
  finalisation.
- Split-storage/archived-week compatibility is retained through immutable
  week/day/lift shell replacement and browser coverage of split slice writes,
  reloads and rollback; no schema or state format migration is added.
- Legacy/damaged committed backups are never silently destroyed; explicit
  discard is required.

## R4 — Ancestry clarification

PR #37 head `ca2978e98cf85427a28fa1eb86adc4c12b9d0463` and PR #38 branch
`opencode/consolidated-0.41.0` diverged after shared foundation commit
`aba6e692b334068278f42e8c68f8f49add3abf1e` only because PR #37 received the
follow-up generated-identity refresh commit `ca2978e9` (which changed only
`js/build-info.js` and `sw.js`). PR #38 retains all substantive production
changes from PR #37 (`aba6e692` is an ancestor and its production tree changes
are included in the consolidated merge/parity commits) and carries its own
refreshed generated identities for the final consolidated tree. No redundant
build-identifier commit was added solely to force identical ancestry.

## Regression evidence (R5)

Independently reproduced on pre-correction commit `447d0b7c516721dd6b19705d6b095faa6fe608ba`:

- R1 missing backup entry: `{"ok":true,"restoredSetCount":1,...}` (rollback
  accepted a 1-entry subset of the original 2-entry backup and restored one
  row).
- R2 altered before snapshot (`before.calc.implementsMovedPerRep = 2`):
  `{"ok":true,"restoredSetCount":2,...}` and restored the altered value.

After correction, `tests/release_041_recovery_hardening.test.js` (11 tests)
covers v3 count/order/integrity, removed/inserted/duplicated/reordered/modified
entries, legacy v1/v2 preservation, altered before snapshots/flags/versions/
fingerprints/metadata, legitimate historical restoration, every apply/rollback
crash boundary, mixed-row repair failure/retry, backup-write/remove/restore
failures, read failures, stale/concurrent tabs, lease expiry, corrupt journal
preservation, stale-tab authoritative-state apply/rollback and
authoritative-unavailable/split-state/stale-repair fail-closed regressions.
`tests/release_041_recovery_integrity.test.js` (8 tests)
and `tests/hotfix_volume_recovery.test.js` retain identity/atomicity/idempotence
and split-storage shell replacement. `scripts/hotfix-volume-recovery-browser-check.mjs`
covers real-Chromium apply/rollback, reload/restart reconciliation before and
after state commit, archived-week split slices, quota/save/remove failures,
previous backup retention, concurrent-tab blocking, real two-tab stale-memory
apply and rollback reconciliation with expired leases, explicit legacy-backup
discard and layout/200% text.

## Remaining limitations

- LocalStorage/local-device trust boundary and unkeyed digest limitation above;
  no cryptographic/anchor-backed tamper resistance is claimed.
- No physical-device or live connected-service acceptance is claimed here.
- Production remains 0.40.0/1660; this correction is an unreleased candidate.
