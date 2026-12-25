# 10 — Schema v24 migration, compatibility and rollback design (normative after review)

**Status:** normative design for the proposed additive **schema v24**. **v24 persistence is not enabled in Phase 1 or M1.** M1 only implements an isolated in-memory migration rehearsal with synthetic fixtures; production `js/state/migrations.js`, `CURRENT_SCHEMA_VERSION` (still 23), storage, UI and shipped files are untouched.

## A. Why v24 is required and what is canonical

v23 has no field that can represent per-set targets, structured segments, repeated exercise blocks, stable occurrence identity, training-max records or immutable session snapshots. Extending name-keyed maps with unversioned sidecars would create a competing writable authority. The approved direction is:

- **Additive migration** `v23 → v24`. No historical workout, archive, set value or PR field is rewritten.
- **One canonical plan authority:** `program.prescriptionPlan` version 2 for programs that are intentionally edited to structured plans. Legacy programs remain legacy until deliberately edited; a read adapter normalizes them in memory on every read without writing. No legacy `prescriptions`/`days.lifts` mirror is persisted alongside a v2 plan. Legacy mirrors are derived on demand for export or old-reader diagnostics only.
- **One canonical session authority:** new sessions write ordered blocks under `week.sessions[sessionOccurrenceId]` with their own `sessionOccurrenceId`, `scheduledOccurrenceId`, `sessionDate`, snapshot, overrides and context (see [`06`](06-data-model-specification.md) §A/§D). Old weeks keep legacy `week.lifts[day]` untouched. No day-keyed snapshot/override map exists.
- **One canonical training-max store:** `state.trainingMaxes` (immutable dated records), not scattered settings/program fields.
- **No production schema activation in M1.** M1 provides pure types/normalizers, adapters, snapshots, accounting, evidence/policy/rounding/evaluator and an isolated migration rehearsal; M4/M5/M8 production integration remains subject to later approval.

Rejected alternatives: unversioned `v2` flags inside legacy maps; eager conversion of every legacy program/routine during migration (high diff and unknown-field loss risk); replacing/rewriting old weeks; dual persisted legacy/canonical writes.

## B. v24 additive state shape and migration transaction

When enabled by an approved implementation PR, `CURRENT_SCHEMA_VERSION` becomes 24 and a single `v23 → v24` migration step will:

1. Validate the input is a v23 state object (or a lower version after earlier steps); reject future/invalid input via the existing recovery gate.
2. Clone/validate in an isolated transaction. Set `schemaVersion: 24`.
3. Ensure `state.trainingMaxes` is an array (empty if absent); validate/normalize each record (bounded ≤2,000 total, ≤200/exercise); drop malformed records with a structured repair report. Never invent values.
4. Optionally normalize existing `program.prescriptionPlan` if a v24 plan is already present (for idempotent backup restore paths); never create plans for legacy programs and never write legacy mirror fields.
5. Leave `weeks` (numeric, archived, one-off), `runSessions`, photos/routes/IndexedDB references, activity recordings, health data, PRs, activation records and custom exercise data byte-identical. Do not add snapshots, blocks, overrides or contexts to old weeks.
6. Run invariant validation (bounded collections, untouched protected fields deep-equal, schema stamp present) before commit.

**No v24 data is written until explicit user actions after upgrade:** a deliberate program/routine edit creates a v2 plan transactionally; starting a new session mints a `sessionOccurrenceId` and writes a frozen snapshot and canonical session blocks; a training-max action appends a dated record; a session override is stored only under the current `sessionOccurrenceId`; an optional reduced-training marker is stored only for that session occurrence.

## C. Failure, interruption, validation and recovery model

The existing reliability primitives remain the foundation (and must not be weakened):

- **Pre-migration raw copy:** before writing a migrated state, keep the exact pre-migration blob in the existing `..._pre_migration` side key (or equivalent recovery store on quota-limited platforms) so a failed/ambiguous migration can be inspected/exported.
- **Transaction + validation:** each migration step runs on a clone, is stamped and validated before replacing the last-good state; a failure surfaces `StateMigrationError` and the existing blocking recovery UI with export of preserved raw data. No partial migrated state is committed.
- **Interrupted migrations:** on next boot the stored `schemaVersion` is authoritative. If the live blob was never replaced, retry from v23 (idempotent step; the pre-migration copy is preserved until success). If a new blob was partially written to storage, the existing corruption/recovery path quarantines it under the corrupt key instead of silently overwriting it; the mirror and pre-migration copy provide recovery candidates. No assumptions are made that a process kill happened at a clean boundary.
- **Storage quota failure:** migrate/write in memory first; writes follow existing order (pre-migration snapshot/marker, then live state) and fail without adopting unpersisted state. If localStorage rejects the new larger state, existing quota fallback (drop recomputable caches / split storage where available) runs; if still impossible, the app keeps previous valid state, reports storage failure honestly, and offers backup export. New state is never silently trimmed of history/PRs/training data.
- **Corrupt or incomplete data:** import/restore validation runs before adoption. A corrupt/missing v24 plan is reported and falls back to the program's intact legacy fields if they exist (without writing a mirror); an invalid snapshot is not invented—performed rows remain readable with `legacy-unknown`. Malformed training-max/policy/override entries are dropped/repaired with a report; critical unrecoverable state fails closed through the existing recovery screen. Never silently discard entire weeks or real sets.
- **Rollback/compensation within the app:** edits keep existing draft/cancel/Undo/revision recovery and storage-first rollback; cancelling a plan conversion/session start/override leaves previous state untouched. Migrating backup restore keeps the previous live backup/snapshot for undo according to existing replace/merge contracts.

## D. Required scenario handling

| Scenario | Required behaviour |
|---|---|
| **v23 backup restored into v24 app** | Backup preview validates v23 schema; restore runs the same v0→v23→v24 migration path in memory before replacing/merging; existing weeks/PRs/archives remain identical; new fields default empty. User sees restore summary/coverage including any repairs. Restoring after v24 exists is a normal backup restore, not a schema downgrade. |
| **v24 backup restored/merged** | Validate all new collections and references; merge local wins on same-ID conflicts, dedupe identical records, repair collisions with report, cap bounded collections. Snapshot/override/context travel only with their owning session occurrence. No partial adoption on validation failure. |
| **Active workout during upgrade** | An in-progress legacy workout stays in legacy `week.lifts` shape until it finishes/discards; no mid-session conversion or snapshot fabrication. The cockpit adapter reads both legacy and new sessions. Finishing saves that session in legacy shape (old week untouched); the next new session uses canonical session/snapshot storage. Restarting/discarding uses existing draft rules; restart after upgrade mints a new `sessionOccurrenceId`. |
| **Corrupt/incomplete active draft** | Existing corrupt/draft recovery rules apply; never promote a corrupt draft to history or overwrite completed sets. If a new session snapshot is missing, performed rows stay readable with warnings rather than inventing a prescription. |
| **Archived history** | `arch:*` weeks and old numeric completed weeks are never rewritten, renumbered or re-keyed. Archived weeks remain eligible for all-time history/PR reads through the legacy adapter. Split archived slices keep their existing schema/data unchanged. |
| **IndexedDB** | Existing object stores (`HybridTrainingDB` v5: routes/photos/streams/recordings) and `HybridStateSlicesDB` slice storage are not dropped or upgraded by v24. Archived weeks/recordings referenced by state keep their same ids; slice serialization includes new root/week fields only when new writes occur; quota/failure rollback keeps previous token. Rehearsal and later integration tests must verify slice round-trip and quota failure. |
| **Android persistence mirror** | The mirror stores the full `appState` JSON. New v24 fields are included automatically after save. Boot restore compares saved-at timestamps and only prefers a newer mirror; restored v24 data runs the same schema guard/validation. A mirror written after migration but before localStorage commit is recoverable if newer; a mirror still at v23 is migrated after restore. Native bridges need no new permission/store; full-state serialization, size and restore tests are required in the enabling PR. |
| **Backup merge and replacement** | Merge previews show categories/counts and conflicts; local wins existing same-id entities; imported new entities append; bounded caps/repairs are disclosed; cancel writes nothing. Replace validates/migrates staged backup fully before atomically replacing; previous state snapshot is retained for recovery; failed replace leaves live state unchanged. All new fields (TM records, v2 plans, session snapshots/overrides/context) are covered in backup coverage and encrypted round-trip. |
| **Future-schema detection** | Existing guard: any state/backup with `schemaVersion > CURRENT_SCHEMA_VERSION` is refused (`future-schema`) without migration; UI explains updating the app is required. Shared plan/routine JSON with a newer version is likewise refused/reported, never partially parsed. |
| **Older application version encountering newer data** | Older 0.40 builds refuse schema >23 via migration/import guards and must not open/modify v24 state. No silent downgrade, no pretending a v23 backup of new data exists automatically. Users needing a rollback must keep the pre-upgrade backup or use the newer app to export; v24-only structured sessions cannot be truthfully rendered by 0.40. Documentation must say this clearly. |
| **Recovery without losing newly recorded workouts** | Do not revert application code as a rollback strategy: v24 data written after upgrade is not readable by 0.40, and reverting code alone can strand newly recorded sessions. Prefer forward fixes/new app build; if an older build is unavoidable, preserve the v24 state/pre-migration/mirror files and full export first, and only restore a pre-upgrade backup knowing sessions recorded after upgrade require the newer app to export/re-import. The migration must never overwrite/delete the only copy of new workouts during failure recovery. |

## E. Rollback design — truthful guarantees

1. **Schema-level compensation:** because the migration is additive and committed transactionally, the pre-migration copy is a recoverable pre-upgrade snapshot. This is a data copy, not an automatic schema downgrade.
2. **Application code rollback:** reverting to a build that only understands v23 **does not safely open the v24 state**. Such a build will refuse it or risk ignoring fields. No claim is made that code rollback alone is safe.
3. **Feature rollback:** advanced features can be left dormant behind code paths without activating v24. Once v24 persistence is enabled and users create v2 plans/sessions/overrides, rolling back that write path requires a forward-compatible reader or export/restore plan approved by maintainers; legacy programs that were never converted remain readable through their original fields only if the app can read v24 state, which an older build cannot.
4. **Operational recommendation:** before enabling v24, ship backup/export guidance, retain pre-migration and mirror copies, support forward-fix builds, and rehearse real backup restore + interrupted migration + quota failure. Never advertise “downgrade by installing the old version” as lossless rollback.

## F. Compatibility contracts and test plan summary

- Legacy reads: programs without v2 plan, archived/legacy weeks, legacy set rows, legacy type `D` accounting, straight-set parity, routine/plan imports and old backups all stay readable with existing semantics. Current 0.40 production defaults and UI do not change in M1.
- New writes only (later milestones): one canonical authority per object; legacy mirrors derived at export time only; no dual writes.
- Old/new data boundaries: `v23` backup → v24 app upgrade is supported; `v24` state/backup in v23 app is refused with clear recovery copy; `v24` plan JSON requires a newer version. No networked sync/account is added; future sync compatibility relies on stable ids, immutable snapshots and deterministic merge rules.
- Tests required before enabling persistence (full matrix in [`11`](11-regression-test-specification.md)): migration deep compare/archives unchanged, interrupted/future/corrupt/quota paths, active legacy workout preservation, multiple same-day sessions, backup/import/merge/replace/roundtrip, split storage/IndexedDB, Android mirror full-state, shared plan/routine JSON excludes personal TMs and metadata, old backup restore, and no loss of new sessions on failure recovery.
- **M1 rehearsal only:** isolated pure module and synthetic tests simulate migration, rollback-on-failure, active draft preservation, multi-session identity and merge reports in memory. No production migration entry is added and no v24 write path is enabled.
