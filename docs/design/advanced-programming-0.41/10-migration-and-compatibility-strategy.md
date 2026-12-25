# 10 — Migration and compatibility strategy

Status: **PROPOSED** (no migration is implemented in this Phase 1 branch).

## A. Is schema v24 genuinely necessary?

**Yes, if canonical per-set prescriptions, repeated exercise blocks, stable identities, immutable session prescription snapshots, training-max records and recommendation overrides are implemented.** v23 has no field that can represent per-set targets or block identity; squeezing those into `prescriptions[day][lift]`/`day.lifts` would either overwrite legacy meaning or create an unversioned second schema inside an object field. The prompt explicitly permits a correctly designed migration.

The migration is **additive and repair-only**; it does not rewrite historical training records or require athletes to adopt advanced features. Justification and alternatives:

| Option | Why rejected / accepted |
|---|---|
| Extend current `prescriptions[day][lift]` with optional `setPlan` array and add parallel metadata maps | Still name-keyed, cannot support repeated exercise blocks/stable set IDs cleanly; no place for session snapshot; high risk of partial dual-truth. Rejected. |
| Embed unversioned `v2: true` objects without schema bump | Violates current migration contract (`CURRENT_SCHEMA_VERSION` counts migrations), makes backup/validation/merge ambiguous. Rejected. |
| Replace legacy fields and force full migration of active programs/history | Destructive/risky; breaks 0.40 readers and old backups; history must remain untouched. Rejected. |
| **Add schema v24 migration with canonical plan/snapshot/TM fields and read adapters, preserving all v23 data** | **Recommended.** Adds new optional canonical structures for future edits/sessions; legacy fields remain valid/mirrored; archived weeks untouched; migration validates and repairs only. |

## B. Proposed schema v24 changes (additive)

`CURRENT_SCHEMA_VERSION` becomes 24 (`MIGRATIONS.length` 24). One migration `v23 → v24`:

1. Ensure `state.trainingMaxes = []` if absent/not array; normalize each entry (bounded, positive value, dates, source enum); drop malformed entries with structured repair report (not silent).
2. Ensure `state.progressionPolicies` optional array normalized/capped; if omitted, no change. Existing settings (`progressionStrategy`, `progressionIncrement`, `progressionGoal`, `recoveryAwareProgression`) remain canonical legacy globals.
3. For each `customPrograms[]` and stored program? Active/catalog programs are resolved from catalog; custom programs are in state. If a program already has `prescriptionPlan`, validate/normalize; otherwise **do not write one** during migration (read adapter generates canonical view). No changes to `days`, `prescriptions`, `weeklyVolModifiers`, `weekOverrides`.
4. Ensure optional weekday/session fields are absent; do not rewrite `weeks`/archived weeks. Do not add snapshots to old weeks. Ensure root flags remain; no new state store.
5. Validate invariants (arrays bounded, no mutated archived keys, weights unchanged exact, `unitBasis:'kg'`, existing fields byte-compare for untouched records). Failure leaves previous state recoverable through existing `StateMigrationError`/recovery gate.

Fields are only written by **new user actions/sessions after upgrade**:
- Program edit → writes `program.prescriptionPlan` (v2) for that program and keeps derived legacy mirrors for compatibility (see §C).
- First start/materialisation of a new session → writes `week.prescriptionSnapshot[day]` and uses `week.blocks[day]` canonical storage; old active week untouched until edited/restarted explicitly? Decision needed: active in-progress session at upgrade continues legacy shape until finished to avoid mid-workout conversion; new sessions after upgrade use canonical. This is safest and preserves active drafts.
- New training max actions → append `state.trainingMaxes` records; no mutation of old TMs.
- New session overrides → `week.recommendationOverrides[day]`, cleared on discard/finish expiry; not written for old sessions.
- New reduced-session context → `week.sessionContext[day]` optional (if owner approves); never inferred for old data.

No migration touches `weeks`, `runSessions`, photos, health, routes, activityRecordings, routines (unless routine saving later writes v2 prescription fields inside routine? Routines can be upgraded on save/new save; read adapter handles old routine prescriptions).

**Why not migrate legacy programs to v2 eagerly in migration?** Eager conversion of every imported/custom/program and routine risks rewriting preferences, losing fields unknown to this version, and creating huge diffs. Read adapters normalize on read; first intentional edit converts that object transactionally with snapshot/rollback. This also keeps migration idempotent and cheap for years of history.

## C. Legacy program compatibility and authority

Rules (from §05/§06):

- `program.prescriptionPlan.version === 2` authoritative if present; writer updates legacy mirrors for compatibility with older readers of exports and existing modules not yet migrated. Mirrors include `days[day].lifts` (ordered names; repeated blocks collapsed? Problem: repeated blocks cannot be represented in names list without duplicate names; legacy mirror can keep one entry per unique display name or first occurrence? Older app cannot render repeated blocks anyway; mirror should preserve all unique names in first-occurrence order, with note that older clients won't show repeats. The new app always uses plan, not mirror. Keep mirror documented as compatibility only, not used for authority. For simple plans with no repeats, mirror is exact legacy shape including prescriptions/week modifiers/deload flags.)
- Read adapter `normalizeProgramPrescription(program)`:
  - If plan v2 exists → use directly.
  - Else build blocks from legacy `day.lifts` names: one block per name (unique), sets from `effectiveTargetFor`/prescription fields; expand N sets (deload applied at resolution not expansion? Snapshot stores resolved sets; canonical template retains base prescription and deload guard resolves; legacy deload week modifier maps to resolution-time halve, preserving exact existing floor 2 behavior). Legacy inline/week modifiers/J&T model handled by adapter layer; J&T authored programs keep their existing model adapter/output; training max percentage from J&T without TM remains `needs-training-max` (no fabricated load).
  - Legacy `type`/fields on performed sets read into canonical view via `legacyToCanonicalSets`.
- Editing a legacy program: create v2 plan from adapter, then mutate draft; preserve all fields/shape semantics via parity tests; save transactionally with existing snapshot/rollback/Undo. If exception during conversion, abort with error and keep legacy object intact.
- Deleting/archiving programs/routines: existing archive semantics preserved; deleting program never deletes archived history; `programId` resolution still works for archived/retired catalog.

## D. History protection and snapshot strategy

- **No rewrite of old weeks:** archived imports (`arch:import:*`, `arch:fit:*`, old numeric archived slices) and existing finished sessions remain exactly as-is; readable via adapters with `legacy` provenance. No recomputation changes historical displayed values; new recommendation policy only uses compatible legacy rows when allowed.
- **New sessions freeze:** `week.prescriptionSnapshot[day]` captured at session start/materialisation (before first completed set), including resolved set targets, policies, TM record used, environment/setup, unit, warnings. Program edits later never touch snapshot or logged sets. At Finish, summary stores snapshot version/reference.
- **Mid-upgrade active session:** if an athlete upgrades while a session is in progress, existing `week.lifts` draft/history stays legacy for that session; snapshot not retrofitted; next new session uses blocks/snapshot. Drafts/flush code must handle both shapes in the adapter.
- **Saved workout edits:** `edit-saved.js` draft/commit can correct performed values and add/remove sets; it must not rewrite `prescriptionSnapshot` or historical prescribed fields unless a separate explicit correction flow is added in a later release; preview shows before/after and whether snapshot differs; snapshot preservation documented.
- **Repeated blocks in history:** new sessions store blockId/block order; History/recap show repeated blocks distinctly; analytics aggregate by canonical exerciseId across blocks using canonical day view; old name-keyed records unchanged.
- **Deletion/Undo:** deleting a day/workout or editing saved deletes/mutates only that record; Undo restores exact snapshot/IDs/sets; cleanup of orphan block metadata routed through same owner.
- **PRs/e1RM:** existing stamps/records remain; new contribution matrix applies to new structured sets/segments; legacy type D/W rows keep legacy analytics values (see §06 contribution matrix note) and are excluded from new progression anchors as configured. Do not silently change historical PR counts for old logs; document any behaviour difference for new logs and test both.

## E. Backup, export, import and merge

### E.1 What is included

- **Full OHB/JSON encrypted backups**: all new `state.trainingMaxes`, `prescriptionPolicies`, v2 plan fields, snapshot/override/sessionContext fields inside weeks, plus legacy data. Backup coverage categories update descriptions (`Calculation snapshots and records` includes TMs/policies; `programsRoutines` includes set plans; `activeWorkouts` includes snapshot/overrides). Backup category version stays v1 archive with schema v24 state; older backup files v23/v0 readable through migrations/adapters. No new secret/remote dependency.
- **Training context export** (not backup): optional plan snapshot fields compact; personal TMs should be included only if user includes settings/plan context? Training context is explicitly user-selected/privacy-filtered; default exclude TM/personal policies/setup definitions unless coach context option includes plan details? Existing context includes plan targets/current week; decide: include plan blocks/set structure/percent labels, but **exclude personal training-max values unless explicitly opted in** (or label privacy flag) to avoid sharing more than expected; document in UI. Future design review item.
- **Plan JSON/Routine JSON** (shared, portable templates): include canonical set plan/blocks; exclude personal TM values, history, overrides, setup IDs/stamps; percentage targets remain `trainingMaxPercent` with exercise identity and require recipient to set own TM. Version bump plan JSON v3; routine JSON v2 if set plan supported. Legacy v1/v2 parse remains. Adjustment report lists any unknown/unsupported fields/classes/lost fields; duplicates fingerprint.
- **CSV export/import**: strength CSV keeps existing columns and append optional canonical fields? For v24 new rows, existing rows should still flatten performed sets; repeated blocks need distinct names? CSV has one exercise column; include `BlockId`/`SetId`/`ExerciseId` optional appended columns, preserve existing columns order/backwards import; import maps blocks or falls back legacy; CSV remains exchange not full backup (settings/prescriptions/TM/history notes? existing disclosure). Holds/carries preserve mode; drop segments maybe flatten with `SetType`/`ParentSetId`/`Segment` columns or exclude from CSV? Simpler: each performed set/segment row with metadata; legacy import accepts old columns; CSV cannot preserve prescription snapshots/TM/policies (existing disclosure). Tests for roundtrip where supported.
- **Split storage (`split-storage.js`/`HybridStateSlicesDB`)**: `prescriptionPlan` lives in compact root `customPrograms`; `trainingMaxes` and `progressionPolicies` in compact root; snapshots/overrides/sessionContext live in week records (numeric active weeks root; archived weeks in slices). Split storage counts/serialization must include new fields in compact snapshot/slices; tests verify archives with snapshots survive splitting/reload/import. Bounded TMs keep root small; if > threshold, future compaction/slice optional; current bound 2,000 records manageable.
- **Android mirror** (`js/state/mirror.js`, `StateMirrorSafe.kt`): full appState JSON mirror automatically includes new fields; no Kotlin schema-specific changes needed beyond size/validation; ensure max size/import bounds still okay (mirror compares timestamp; full state serialization). Test restored backup/mirror old/new; schema migration runs after hydration if needed.
- **Android auto-backup / WebDAV**: uses same OHB archive; no change to encryption/format version; new schema inside state; restore preview reads coverage/merge.

### E.2 Validation, merge, repair

- `state/import-validate.js` extends with validators for:
  - `trainingMaxes` array cap/count, record IDs unique, canonical kg value finite >0 ≤1500, dates real, source enum, setup/env refs valid strings, duplicates/collisions repaired/reported (never silently overwrite local; drop malformed with kind/reason report).
  - `progressionPolicies` normalized via policy parser; unknown fields dropped/report; IDs unique; cap count; reject circular parent/inheritance.
  - `program.prescriptionPlan`: validate via same `normalizeProgramPrescriptionPlan` with report; bounds blocks/day, sets/block, segments, text lengths, enum values, references (`percentOfSet.refSetId` earlier set), IDs unique; if invalid plan cannot be safely normalized, **keep legacy fields** and report omission rather than destroy program; if legacy mirror conflicts with plan, authoritative plan wins on current app and report conflict.
  - Week `prescriptionSnapshot`, `blocks`, `recommendationOverrides`, `sessionContext`: bounded, shape-validated; snapshots immutable; invalid snapshot omitted/reported but performed sets kept; overrides invalid ignored; ensure legacy `lifts` and new `blocks` both not duplicated/mixed; if a week has both, treat blocks canonical and report.
  - Import `sex`, units, schema unchanged rules still apply (sex canonical/null, etc.).
- **Merge:** existing `import-merge.js` local-wins rules extend:
  - TMs: merge by id; if same ID different content, keep local and report conflict; if different IDs same exercise/setup/env/date, keep both? Deterministic active selection needs tie-break; better keep both with generated IDs? IDs immutable; same-date different value conflict local wins and imported reported omitted. Deduplicate identical IDs. Cap total after merge with report.
  - Policies: local policy ID wins; identical dedupe; no auto overwrite of local/program policies.
  - Plans: local program id wins (existing behavior for custom programs); imported plan gets new id when not local; no merge of set plans into existing local program.
  - Weeks/snapshots: existing session identity merges (sessionId/activity), local winner; imported old/archived weeks preserved under unique keys; snapshots travel with their week; no snapshot mixing; report conflicts.
  - Overrides/sessionContext: travel with week only; local wins same session.
  - Replace: full replace with validated imported state; if imported schema older migrate first; restore previous snapshot recovery gate preserved.
- **Import atomicity:** validation/staging before commit; failure/rollback existing; no partial writes; report adjustments summary to UI (counts/categories, no sensitive details), preview before replace; merge report honest.

### E.3 Older/newer versions

- **Older data into 0.41:** v0–v23 states migrate sequentially then adapters work; missing new fields default; no mandatory advanced conversion. Backup files old OHB/JSON remain restorable through existing legacy stream/migration paths; tests.
- **Newer data into older app (forward compatibility):** not guaranteed beyond existing unknown-field tolerance; plan JSON v3 is rejected by older versions? Existing `program-json` refuses newer version; good. Backups created by 0.41 contain schema 24; older 0.40 migration code refuses `from > CURRENT_SCHEMA_VERSION` via recovery gate (existing behavior); document users must use 0.41+ to restore newer backups, preserve old backups. No silent downgrade.
- **Rollback of feature use:** athlete can ignore advanced features; old simple programs still work; if they create v2 plans, older app can't render them if mirror missing? Keep legacy mirror in export for unique-name simple plans so downgrade at least shows simple targets; document repeated blocks/advanced sets are not representable in 0.40 and remain in new fields. Export always includes both when practical, but authority in 0.41 remains plan v2.
- **Catalog/retired programs:** existing catalog IDs/models preserved; J&T model adapter preserved; no catalog program content required to migrate; new catalog/recipes to be added in implementation later as data.

## F. Migration and compatibility test plan (summary; full matrix §11)

Required before merge:

- `tests/state_migrations.test.js`: v23→v24 idempotence? Migrations run once; snapshot deep compare old data unchanged (weeks/archives byte-identical), new fields defaults, malformed TMs/policies repaired with report, migration failure recovery.
- `tests/import_validate.test.js`, `import_merge`, `import_roundtrip`, `import_safety`, `import_atomicity`: valid/invalid plan/snapshot/TM/policies; merge local wins/dedupe/cap; replace/migration; no mutation on failed import/cancel; sex/units preserved.
- `tests/program_json.test.js`: plan v2 legacy read still works; v3 export/import set plans/TM references without personal TMs; adjustment reports; duplicates; unknown field drop reported.
- `tests/backup_archive`, `backup_coverage_guard`, `backup_trust_wiring`, `backup_crypto`, `auto_backup`, `remote_backup`: new fields included in compact/comprehensive; preview coverage/counts; encrypted roundtrip; old backup restore; auto backup fingerprint changes on TM/plan edits.
- Split storage tests: new fields survive compact/slice write/read and orphan cleanup; archived week snapshots restore; Android mirror JS tests/mirror restore; no Kotlin-specific assumptions break Android unit/Gradle/instrumentation checks.
- `tests/program_editor`/`prescriptions`: legacy plan conversion on edit preserves exact resolved targets/outputs for straight sets and deload; cancel edits leaves legacy program untouched; undo restores; repeated blocks copy/rename/delete preserve IDs as specified.
- Browser tests for backup/restore/merge with synthetic v23 fixture and new v24 fixture; offline reload; plan import preview; no writes on cancel.
- Performance fixture with 3 years synthetic history + TMs/policies/snapshots; migration time measured (linear in state size; no O(n²)); recommendation index benchmark.

## G. Rollback/reversibility

- Migration v23→v24 is additive; previous `state` data fields remain; app can continue reading v24 state? Older app won't (schema guard). Maintainer rollback path is existing production rollback (previous Worker/APK) with user data backup; no automatic downgrade.
- Within app, all new program/set plan edits use existing undo/revision/snapshot recovery and storage-first rollback; cancelling conversion/edit leaves legacy state unchanged; deleting advanced structures from a draft doesn't rewrite history.
- Migration failure stops at failed step, preserves previous version input via existing recovery gate; no partial commit.
- Release can ship schema v24 with feature flags/read adapters; if advanced UI adoption is low, legacy path remains; removing legacy fields is deferred to a later major migration after multiple releases and explicit owner decision.

## H. Open migration decisions for owner

1. Approve schema v24 additive migration vs defer advanced features until v24 accepted.
2. Confirm **new sessions use canonical `week.blocks[]`** vs storing by block ID inside a mirrored name map; the proposal chooses canonical `blocks[]` + read adapter for legacy `lifts` (bigger M5 change, cleanest model).
3. Confirm legacy type D rows retain historical legacy accounting (recommended) while new structured sets use the new contribution matrix; or apply matrix retroactively (not recommended: changes historical analytics).
4. Confirm plan JSON version bump to 3 / routine JSON 2 and export of TM references without personal values.
5. Confirm whether explicit `sessionContext.reducedTraining` field ships in 0.41 or later (needed for clean illness/reduced scenario; can approximate via return/time-adapt flags if deferred).
6. Confirm `trainingMaxes` global store + program/block override model and caps (2,000 records).
