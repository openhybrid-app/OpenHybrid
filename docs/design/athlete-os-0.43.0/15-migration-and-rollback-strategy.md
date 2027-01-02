# 15 — Migration and rollback strategy

*Status: proposed. No schema/migration is activated in M0. Active schema stays
v24. Reconciliation with the frozen 0.42.1 candidate is in
[RECONCILIATION-0.42.1.md](RECONCILIATION-0.42.1.md).*

## 1. Migration rules (all milestones)

1. **Additive, ordered, reusable framework.** Each change is one
   `MIGRATIONS[i]` step (or split-storage/IndexedDB additive upgrade) with
   input clone, transformation, version stamp and validation. Never reorder or
   renumber existing entries. `CURRENT_SCHEMA_VERSION` increases only when a
   migration activates.
2. **Snapshot + recovery gate before migration.** Existing mechanisms
   (`snapshotBeforeMigration`, `migration-recovery-ui.js`, `recovery-gate.js`)
   remain; migration failure stops and leaves input recoverable; never delete
   the last good copy.
3. **Validate at every boundary:** boot hydration, migration output, import,
   merge, Android mirror restore, sync apply, split-storage hydration. Reject
   unknown future schema safely; repair malformed new fields with a report
   rather than silent loss.
4. **Backup before activation.** Before a release that bumps schema, the app
   snapshot/backup path is verified; owner docs/device upgrade test includes
   upgrade from public 0.42.0/0.42.1 with synthetic multi-year data; pre-release
   backup restore tested.
5. **Independent milestones:** v25 (M1), v26 (M4), v27 (M5) are separate
   migrations with separate tests/reviews and can be held back independently.
   Sync operational state is not a schema root (device-local store outside
   portable backups).
6. **No feature requires a migration to read old data:** reading v24 remains
   supported normally; new modules default off/empty; disabling a module never
   deletes its data.
7. **Old backups readable:** a v24 (and earlier) backup imports into the new
   schema through migrations/validators, with new domains initialized empty and
   existing data preserved. Newer backups are rejected by older apps with clear
   honest message (never partial import).
8. **Tombstones/merge:** merge never drops recoverable records; same-id
   conflicts preserved/reported or renamed honestly; Undo restores exact data.
9. **Android mirror:** mirror restore compares timestamps/version; migration
   happens after hydrate; byte-identical checks and recovery tested; no split
   Storage race on cold start.

## 2. Per-schema change checklist

For each vN migration:

- [ ] Owner-approved shape/defaults/module policy recorded; roadmap/docs updated
      at implementation (not M0).
- [ ] Pure migration function idempotent/validated; unit tests with vN−1 normal,
      sparse, malformed-but-recoverable, unknown-field, legacy shapes; test
      double-run and fail-injected rollback.
- [ ] `import-validate.js` sanitises new roots/fields/bounds/UTF-8/lengths;
      personal data replacement/merge preserves existing data; reject future
      schema.
- [ ] `import-merge.js` deterministic identity/field merge; duplicate handling;
      recovery snapshot/Undo.
- [ ] `split-storage.js` if used: token atomic write/orphan cleanup/hydration
      counts/hash checks; boot failure recovery.
- [ ] `restore-categories.js` and `backup-coverage.js` include new data and
      explicit exclusions (secrets, device-local, opt-in media).
- [ ] Portability: full JSON/compact/encrypted backup round-trip; large diary
      slice round-trip; old backup upgrade; export/import on fresh profile.
- [ ] Android: mirror restore, cold start, migration display, backup/restore
      bridge; emulator tests + physical device gate.
- [ ] Browser checks for in-app import preview/confirm/Undo/cancel/no-write and
      migration recovery UI.
- [ ] Honest in-app migration report (repaired/dropped reasons); never silent.
- [ ] Rollback note added to release notes; backup/restore instructions.
- [ ] `npm run verify` + `preflight` + relevant Android checks green on exact
      head; documentation/inventories updated.

## 3. Rollback strategy

OpenHybrid is pre-1.0 and local-first, so rollback means restoring a
pre-migration copy, not downgrading unknown state silently:

- **Per-device rollback:** keep pre-migration snapshot/backup (in-app recovery
  copy/Android mirror/manual backup) until migration verified; if a release is
  withdrawn before owner acceptance, install previous signed APK/PWA and restore
  the verified backup/state. Do not open a newer backup in older app (rejected
  safely). Document steps for Android chosen-folder/auto-backup/mirror and
  exported encrypted/JSON backup.
- **Web PWA:** previous service-worker caches/versions remain controlled by
  existing update flow; maintainers can hold/rollback production deployment
  manually per `docs/DEPLOYMENT.md` (not automatic in this programme). Server
  version stays optional and separately versioned; static PWA update does not
  force server connection.
- **Server rollback (M3):** container image/tag previous version retained;
  SQLite schema migrations versioned; before any server upgrade automatic
  backup; downgrade only with verified pre-upgrade backup/restore on isolated
  volume, never run older server against newer schema without restore; restore
  increments generation/epoch so clients reconcile safely (appendix 19).
  Server data is also exportable as standard OpenHybrid profile backup, so a
  user can move to standalone/another server via import.
- **Feature flags/disable:** new modules (nutrition/coaching/sync/backgrounds)
  can be disabled in UI without deleting data or breaking core app; if a
  milestone reveals a defect, disable surface/route gate while preserving data
  and continuing to serve the rest of 0.43.0 if review approves (release scope
  may be split by milestone; do not ship unreviewed half-migrated schema).
- **No automatic destructive downgrade:** older app refuses unknown schema or
  offers recovery instructions; never “reset to continue” automatically.

## 4. Milestone activation and split-release policy

- M0: docs/prototypes/tests only; schema unchanged v24; package version
  unchanged (docs-only change per `docs/versioning.md`).
- M1 implementation: v25 only after approval; production version bump to 0.43.0
  / 1667 occurs at the first production change, not before; subsequent
  milestones may keep 0.43.0 pre-release candidate or separate RC version per
  owner/release policy (final release identity decided then).
- M2 largely no schema (if using existing settings.ui) or included in v25 if M1
  and M2 merge; avoid two separate migrations for shared prefs by designing
  shape once in M1 architecture gate.
- M4 v26 (nutrition) after v25 shipped/reviewed; M5 v27 after v26 if nutrition
  inputs included in schema (coaching decisions migration independent of
  nutrition).
- M3 server/schema separate; client sync no portable schema root; still updates
  import/merge mappings for new entity codecs and may add deterministic legacy
  IDs additively (must be validated/migrated carefully; if added to appState,
  bump schema with its own reviewed migration, otherwise derive via codec
  mapping tested deterministically).
- M6 integration may bump schema only if cross-feature fields required;
  separate reviewed migration.
- Each milestone can be independently reviewed and held; do not ship a schema
  ahead of its feature/review.
