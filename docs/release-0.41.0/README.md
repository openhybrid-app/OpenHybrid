# OpenHybrid 0.41.0 — consolidated release foundation (candidate, unreleased)

**Status:** draft candidate only. Production web and the public Android beta
remain **0.40.0 / versionCode 1660** until explicit owner release authorisation.
No merge to `main`, deployment, tag, public release, store publication or
production data migration is performed by this candidate.

## Release direction

Independent review accepted the M1/M2 contracts and the 0.40.1 corrections, and
directed that the next public milestone be a **single consolidated 0.41.0**
rather than a standalone 0.40.1 release:

- PR #37 work is converted to the **0.41.0 production foundation**; the
  existing branch/commit history and the `docs/hotfix-0.40.1/` review evidence
  are preserved.
- Candidate metadata is **version 0.41.0**, **Android versionCode 1662**
  (schema v23 unchanged). The privately signed 1661 artifact is preserved
  outside the repository and is never published as a standalone 0.40.1 release;
  versionCode 1662 strictly upgrades over both public 1660 and private 1661.
- No additional standalone 0.40.1 artifacts are generated.
- Accepted Advanced Programming M1/M2 is consolidated on a separate integration
  branch; M3 remains in its own stacked draft PR and production schema v24
  persistence stays disabled.

### PR ancestry note (R4)
- PR #37 (`opencode/hotfix-0.40.1`) and PR #38 (`opencode/consolidated-0.41.0`) share foundation commit `aba6e692b334068278f42e8c68f8f49add3abf1e`. PR #37 head `ca2978e98cf85427a28fa1eb86adc4c12b9d0463` adds only a generated-identity refresh to `js/build-info.js` and `sw.js`; all substantive production changes from PR #37 are present in the consolidated foundation (which also includes accepted M1/M2 parity and later recovery corrections) with its own regenerated identities for the final tree. No redundant build-identifier commit was introduced solely to force ancestry parity.

## Corrections in this foundation

### Part B — catalogue classification semantics
- `js/exercises/load-classification.js` now separates implements physically
  moved, weight-entry convention, rep-entry convention, sides performed,
  independent-side completion, external-load eligibility and PR/e1RM policy.
- Reported defects `og_3339` Dumbbell One Arm Lunge and `og_5095` Dumbbell
  Single Arm Overhead Lunge are explicitly reviewed overrides: one dumbbell,
  combined weight entry, per-side reps, unilateral paired sides —
  20 kg × 10 per side × 2 sides = **400 kg** (not 800 kg).
- Movement/equipment cues no longer assume unilateral equals one implement or
  dumbbell equipment equals a pair; goblet/pullover/single-arm/suitcase/
  alternating/farmers/double/split-squat/lunge/step-up/one-leg families have
  explicit family rules; ambiguous entries keep a conservative non-zero
  default and an explicit confirmation prompt.
- Shape rules distinguish static timed holds (plank holds, wall sits, dead
  hangs, isometric holds) from dynamic plank variants and carries; assistance
  bands and external-iron "assisted" names remain external load; support
  equipment (stability ball / suspension / rings) classifies as bodyweight.
- Deterministic 5,718-row review:
  - [`classification/LOAD-CLASSIFICATION-REVIEW.md`](classification/LOAD-CLASSIFICATION-REVIEW.md)
  - [`classification/exercise-load-classification.json`](classification/exercise-load-classification.json)
  - [`classification/load-classification-exceptions.json`](classification/load-classification-exceptions.json)
- Weighted repetition defaults calculating zero: **0**. The owner's exact
  original workout regression (4,680 + recovered 1,620 = 6,300 kg) and all
  convention-family golden numeric tests are retained and extended.

### Part C — historical recovery and rollback integrity
- `js/workout/volume-recovery.js` backup format **v3** adds explicit
  `entryCount`, deterministic per-entry `order` and a complete ordered
  payload/metadata integrity digest to the v2 bindings (dataset/profile/setup
  identity; activation/occurrence/date/lift ordinal/set count; stable set id or
  full-row fingerprints for weight, reps, completion, sides, exercise, setup,
  convention, note, effort and calculation snapshot). Validation rejects
  removed/inserted/duplicated/reordered/modified entries and altered
  metadata/flags/version/snapshots; legacy v1/v2 backups are rejected explicitly
  and preserved for download/explicit discard, never silently overwritten.
- R2 rollback reconstructs every original row without mutating state, validates
  its historical defect snapshot/presence flags/version against the known
  zero-implement signature and before/before-content fingerprints, and only
  commits after all entries pass (all-or-nothing).
- R3 `js/workout/volume-recovery-transaction.js` implements crash-consistent
  staged/committed backup records through a durable integrity-digested journal:
  previous committed backup is untouched until the state save resolves; reload
  reconciles from authoritative persisted state (including split-storage
  archived slices and content generation), never solely from stale in-memory
  state; aborted/committed/mixed states reconcile safely; failures are explicit
  and preserved; tab ownership/lease prevents stale tabs overwriting newer
  transactions. Full design/limitations/regression evidence:
  [`RECOVERY-INTEGRITY.md`](RECOVERY-INTEGRITY.md).
- `applyVolumeRecovery` and `rollbackVolumeRecovery` validate every row and
  preview fingerprint **before any mutation**; rollback is all-or-nothing,
  rejects changed/deleted/reordered/replaced/duplicated rows, changed setup or
  snapshot, active sessions and missing/malformed backups, and leaves the exact
  state unchanged on rejection.
- Preview planning exposes a `planFingerprint`; apply rejects stale previews
  when workouts or settings changed after review (including while the confirm
  dialog is open). Explicit ambiguous convention choices are preserved.
- `js/workout/volume-recovery-ui.js` binds Apply/Rollback to reviewed
  previews, uses the crash-safe transaction for both paths, blocks while a
  legacy/damaged backup exists (with download/explicit discard), reconciles on
  startup/open, and never reports success for failed write/remove/restore
  verification. Backups remain available across reload/restart via local
  storage and participate in split-storage/Android save paths.
- `applyVolumeRecovery`/`rollbackVolumeRecovery` replace only touched
  week/day/lift shells so split-storage slice diffing sees archived-week
  corrections and rollbacks (instead of in-place row mutation). The extended
  recovery browser check verifies archived-week split-storage apply/reload,
  journal quota failure, save failure, rollback save/remove failures,
  previous-backup preservation, pending-transaction reload before/after state
  commit, concurrent-tab blocking, legacy v2 preservation/explicit discard and
  delayed rollback in regular and 200% text layouts; unit tests cover complete
  backup integrity, original-snapshot reconstruction and every transaction
  crash boundary.

### Part D — consolidated accounting parity
- Production `js/workout/volume-accounting.js` now covers the same structured
  segment matrix (drop/rest-pause/myo/cluster one set-equivalent, segment volume
  once, timed/distance aggregate) and exposes work seconds/distance alongside
  working/partial/warm-up totals.
- M1 `set-accounting.js` aligns eligibility/records with the frozen explicit
  convention (`e1rmPolicy`, weighted-bodyweight added load, per-side
  eligibility) while retaining its legacy adapter.
- Cross-implementation golden tests live in
  `tests/release_041_accounting_parity.test.js`; intentional legacy/structured
  differences are documented in
  [`ACCOUNTING-PARITY.md`](ACCOUNTING-PARITY.md).

### Android 0.41.0 / versionCode 1662 candidate (unreleased, private)

- Rebuilt after the R1–R3 recovery correction from production tree commit
  `d770ffd0fb4ee6c01547bb423fdadfc085f40cb6` with the existing project signing
  identity (not committed/uploaded) and `garminPersonal=true` for both
  **signed release APK** (`4,707,718` bytes; SHA-256
  `c9146eef78820e6bd9d8ea6233073c42959f4ce789291ab9141d087d0f016513`) and
  **signed AAB** (`5,705,363` bytes; SHA-256
  `a50aaa66baca699cdc019cf438a95b4e7b0222ffebbac3db455cd111e42fb9c7`),
  retained privately outside the repository. Subsequent release-evidence
  commits do not change the packaged production tree. No standalone 0.40.1
  artifacts are produced; private 1661 APK/AAB remain preserved unchanged.
- `verify-android-release.mjs` passed: `app.openhybrid.android 0.41.0 (1662)`,
  release certificate `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`,
  non-debuggable, targetSdk 36, compiled Garmin Personal bridge markers.
- Local Android verification passed: `gradle testDebugUnitTest lintDebug
  assembleDebug assembleDebugAndroidTest` (BUILD SUCCESSFUL) and
  `assembleRelease bundleRelease` with signing; emulator instrumentation
  `scripts/android-personal-upgrade-check.sh` passed 7 credential-store tests,
  4 staged-sync tests and restart seed/verify. Emulator in-place installs
  verified upgrade over both preserved public `0.40.0 / 1660` and private
  `0.40.1 / 1661` APKs to `0.41.0 / 1662`, with successful activity launch.
  Physical-device acceptance and live connected-service validation remain
  separate manual maintainer gates.

### Shared verification
Commands and exact results are recorded in the final delivery/handoff; the
exact-head draft PR checks remain the merge gate. Production remains 0.40.0
(`versionCode` 1660, schema v23).
