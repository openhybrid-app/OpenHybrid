# 11 — Shared data model and schema evolution

*Status: proposed. Schema v24 remains the only active schema; **no migration or
schema change is implemented or activated in M0**. Any new v25/v26/v27 migration
requires owner approval, implementation, tests, backup/restore round-trips and
evidence before activation.*

## 1. Ownership principles

- One live `appState` (`js/state.js`); localStorage remains the compact browser
  snapshot; IndexedDB holds binary/unbounded data (routes/photos/streams and,
  proposed, appearance media); split-storage slices hold unbounded archived
  collections; Android mirrors atomically.
- One source of truth per setting/metric/target/route/catalogue. New owners must
  be registered, pure where they compute, and never read DOM/localStorage.
- Additive migration only: snapshot/recovery gate, clone/migrate/validate,
  import validation, merge/restore/split-storage parity, old backups readable,
  future schema rejected safely. No silent discard.
- Device-local preferences vs athlete data vs secrets are explicitly separate.
  Sync operational state and secrets never enter portable `appState`/backups.

## 2. Existing state/storage surfaces to integrate with

| Surface | Current owner | 0.43.0 consideration |
| --- | --- | --- |
| Main state blob `hybrid_engine_v2_state` | `js/state.js`, migrations | Additive roots `nutrition` (v26), `coaching` (v27), `settings.studio3` extension (v25) |
| Split-storage DB `HybridStateSlicesDB` v1 | `js/state/split-storage.js` | Unbounded nutrition diary history may reuse tokenised slices (`nutritionEntries`/years) to stay under localStorage quota; adds store/version carefully (separate DB from `HybridTrainingDB` and backwards-compatible boot) |
| IndexedDB `HybridTrainingDB` v5 | `js/db.js` | Routes/photos/streams/backup staging remain; proposed new `appearanceMedia` store in v6 (or separate small DB) for personal backgrounds; no nutrition photos in 0.43.0 |
| Settings registry/store | `js/settings/registry.js`, `store.js` | Register every new visible setting; use validated transforms/bounds; existing `SETTINGS_KEY_ALIASES`/retired keys respected |
| Backup/import/merge/restore | `js/state/import-*`, `js/portability/*`, `restore-categories.js`, `backup-coverage.js` | New roots/media included from the milestone they are introduced; `MAX_IMPORT_BYTES` (60 MB) remains; encrypted backup format stable; credentials/secrets excluded |
| Android mirror | `StateMirrorBridge.kt`, `js/state/mirror.js` | Mirror compares `_saved_at`; new state roots automatically included after hydration; ensure large nutrition data does not bloat mirror beyond existing budgets (split-storage slices) |
| Nutrition / coaching / sync | new | See §3–§6; sync engine operational state outside `appState` |

## 3. Proposed additive schema milestones

Sequence is deliberately separated per milestone so each can be independently
reviewed, shipped (if approved) and rolled back; do not bundle into one
unreviewable migration.

### v24 → v25 — Personalisation completion (M1)

- Extend `settings.studio3` to normalized `version: 2` shape: additive
  `appearance.density`, `appearance.backgrounds` metadata (no binary data),
  `home.presets` bounded array, optional `home.greeting`/card style map (if
  placed under `studio3`; layout order/hidden remains canonical under
  `settings.ui` — decide in M1 implementation to avoid duplicating order).
- Migration: validate existing version 1 fields/defaults exactly, add missing
  defaults, repair invalid presets/card ids, preserve existing modes/accents/
  seasons/icons. No user-visible change to existing profiles.
- Backup/merge: device-local prefs merge safely; imported preset arrays
  validated/deduplicated/bounded; optional background media id only included
  when media present; stale media id without blob handled honestly.
- IndexedDB `appearanceMedia` store created additively (DB version bump or
  dedicated DB; migration must not block old cached clients unexpectedly — test
  version conflict/upgrade and fallback).
- No change to training/history/nutrition fields.

### v25 → v26 — Nutrition domain (M4)

- Add root `nutrition` validated/normalised to empty defaults by migration;
  existing profiles get module default **off** (or explicit owner policy),
  new profiles start empty; no fabricated entries/targets.
- Shape (illustrative; exact schema in M4 design review):

```ts
state.nutrition = {
  version: 1,
  targets: { unit, goalType, rateKgPerWeek?, targetWeightKg?, trainingDay, restDay, weeklyAverageKcal?, userConfirmedAt },
  mealGroups: [{ id, name, order, archived? }],
  entries: { [entryId]: DiaryEntry },          // or split-storage slice for older years
  waterByDate: { [date]: number },              // ml
  recipes: { [recipeId]: Recipe },              // includes immutable versions/snapshots
  customFoods: { [foodId]: CustomFood },
  favourites: [foodRef], recent: [foodRef],     // bounded; prune policy
  settings: { alcoholEnabled }
}
```

- Entries are snapshots (nutrient values at log time) with source/recipe
  version refs; recipes hold version history (or diary snapshots sufficient +
  current recipe version); custom foods/overrides separate from source data.
- `settings.modules.nutrition` boolean in existing modules map; register in
  `js/modules.js`/registry (`settings.modules.*`) and Settings search; default
  off/absent false for existing profiles (implementation detail validated by
  migration tests).
- **Storage strategy decision (recommended):** keep current/recent diary
  entries in `appState` for quick synchronous models; move older years
  (or above a threshold such as 5,000 entries) into tokenised split-storage
  slices following `js/state/split-storage.js` semantics so localStorage/
  mirror budgets hold for a decade of logging. Boot hydrates slices before
  ready. Backup/export/merge/restore include slices exactly like archived weeks
  (reuse existing token/count validation, orphan cleanup, atomic writes). If
  this complexity is judged too high for M4, the alternative is a dedicated
  IndexedDB diary store with explicit async hydration and backup iteration;
  owner/architecture decision D7. Do not put an unbounded decade of diary
  entries in plain localStorage.
- **No food database** in `appState`: bundled/pack data live read-only in
  code/IndexedDB pack store with version/hash/licence; user corrections/
  favourites are user data (favourites/recent bounded/synced opt-in; packs
  local, not backed up).

### v26 → v27 — Coaching decisions (M5)

- Add root `coaching`: `{ version: 1, decisions: { [recommendationId]: Decision }, preferences?: {...} }`
  where decision stores `state`, `optionId`, `decidedAt`, `inputFingerprint`,
  `ruleId`, optional `note`, `reversibleUntil?`. **Do not persist derived
  recommendation text/evidence as truth**; it is recomputed from canonical
  models and fingerprint compared to decision. If faithful history/audit is
  desired, store a bounded decision log with snapshot text separately from
  active state.
- Dismissals/snoozes expire/change fingerprint when inputs change; accepted
  decision is only an acknowledgement/preview record; owning surfaces perform
  any actual change via existing flows.
- Export/import/merge validates decisions (unknown ids preserved safely or
  dropped with report; timestamps validated; bound log size).

### Sync operational state — **no `appState` schema root (recommended)**

- Device identity, server URL, tokens, last sequence, outbox/conflict queue,
  blobs pending, sync logs live in a **device-local sync store** (separate
  IndexedDB/local storage namespace) excluded from `appState` export, standard
  backup and Android mirror? (Device identity could optionally be mirrored if
  needed for Android process death; tokens must live in Android Keystore; web
  token in browser storage scoped/cleared on disconnect.) Never exported in a
  profile backup; exporting a sync-enabled profile does not move credentials.
- `appState` gains only user-visible sync preference if needed (e.g. “sync
  enabled” boolean could remain in device-local sync store; keep out of
  portable state). If a UI setting is registered, mark device-local/secret-free
  and exclude from export/merge.
- Entity codecs map the existing/appState entities to sync entities (appendix
  19). No new schema version required for sync itself; if later an entity needs
  persistent revision metadata, prefer the separate sync store over polluting
  portable state. Existing `_saved_at` is not a sync conflict clock.

## 4. Stable entity identity for sync

Stable IDs are a prerequisite for M3; define at migration/creation time and
never reuse. Existing identities reused where present; legacy gaps filled
additively without changing display/history:

| Entity type | Stable id source | Notes |
| --- | --- | --- |
| Programme/plan | `program:<id>` | Custom/saved programme id; catalog built-ins referenced by id not synced as user edits; archived used plan preserved |
| Activation/run | `activation:<activationId>` | Existing `act_*` |
| Week slot | `week:<weekKey>` (numeric active or `arch:<id>:n`) | Preserve archived keys; sync entity carries owner activation/context; no reuse across programmes |
| Strength session occurrence | `session:<sessionOccurrenceId>` (e.g. `weekKey:day:kind`) | Existing occurrence-key identity/snapshots; legacy weeks derive deterministic id from stable slot+source+date at migration; never date-only merge |
| Session set | embedded array with stable set `setId`/blockId | Field-level/per-set edits within session entity; structured segments preserved |
| Set-plan/progression policy/training maxes | ids from existing owners (`trainingMax` record ids, plan ids) | Append-only records; editing supersedes with new record id |
| Routine/folder | `routine:<rtn_id>`, `folder:<fld_id>` | Existing ids; folder membership one-way |
| Run session | `run:<sessionId>` | Existing `runSessions` stable id; legacy `runs` migrated/derived deterministically |
| Manual activity | `manualActivity:<id>` | Existing manual activity ids; source links preserved |
| FIT/Garmin/imported recording | `recording:<recordingId>` | Stable hash/id; standalone/attached links reconcile; blob refs content-addressed |
| Activity titles/overrides | derived per activity id (`activityTitle:<activityKey>`) | Reset removes only override |
| Bodyweight entry | `bodyweight:<entryId>` | If legacy rows lack id, additive migration assigns deterministic id from date+value+creation sequence during v25/v26? (plan at M3 pre-migration; avoid changing list order) |
| Measurement entry | `measurement:<entryId>` | Same; canonical units in entity |
| Goal (`strengthGoals`/stage) | `goal:<id>` | Existing goal ids if present; assign at migration if not |
| Profile/settings | `profile:<profileId>` for shared identity fields (name, sex, goals, units? units device-local) | Field-level merge; device-local prefs excluded |
| Nutrition diary entry | `nutritionEntry:<entryId>` | Client-generated `nut_` UUID; immutable snapshot; never recreated on copy (new id) |
| Water/day | `water:<date>` | Small scalar entity per local date; conflict date merge explicit |
| Recipe | `recipe:<recipeId>` with versions embedded/append-only | Recipe version immutable snapshot; new version new revision, old diary entries reference old version |
| Custom food/override | `customFood:<foodId>` | Client UUID; provenance/override link |
| Nutrition targets | `nutritionTargets:main` (or profile key) | Field-level merge for training/rest targets; user-confirmed; conflicts explicit |
| Coaching decision | `coachingDecision:<recommendationId>` | Fingerprint-scoped; dismissal/snooze/acceptance sync; conflicts explicit |
| Settings/presentation | synced personal settings entities (e.g. `settings:<group>`) vs device-local store | Theme/density/backgrounds/frosted? device-local by default; athlete profile/goals/units optional sync; explicit owner decision D12 |

### Entity scope classification

| Class | Examples | Default transport |
| --- | --- | --- |
| **Synced athlete content** | sessions, runs/activities, recordings metadata, programmes, routines, bodyweight/measurements, goals, training maxes, nutrition entries/recipes/custom foods/targets, coaching decisions, profile fields | Entity operation log, explicit sync-enabled |
| **Synced personal settings (opt-in)** | units, training preferences, coaching presentation if preferred | Field-level entities; background/theme/launcher/UI layout stay device-local unless user turns on a specific “sync layout/settings” option (recommended off) |
| **Device-local preferences** | appearance mode/accent/season, text size/density, backgrounds, launcher icon, card order? (layout could be device-specific; default local, optional export), sync connection, food online consent, barcode consent | Never leave device except explicit backup/export if chosen; never in manifest sync |
| **Secrets / credentials** | Garmin API keys/tokens, Health Connect permission state, server tokens, pairing secrets, WebDAV password, backup encryption password | Secure platform storage only; never in `appState`, export, backup, sync payloads |
| **Blobs** | GPS routes, progress photos, FIT sensor streams, appearance backgrounds, (no food images) | Content-addressed blob store; explicit opt-in per category for sync (appearance backgrounds excluded); route/streams/photos synced if sync enabled and user chooses; resumable |

## 5. Portability rules for new domains

Every new domain must implement, test and document:

1. **Validation/sanitisation** at localStorage hydration, migration and import
   boundaries (bounds, types, unknown fields, malformed arrays/maps, privacy
   limit). Preserve recoverable data or report exclusions; never silently drop
   valid records.
2. **Migration** snapshot/recovery gate; each vN→vN+1 idempotent/validated;
   never rewrite historical completed records.
3. **Merge** deterministic identity/field rules with Undo/recovery snapshot;
   duplicate IDs from same history merged safely; conflicting same-id records
   handled conservatively (keep distinct/recovered copy or surface conflict,
   never lose data).
4. **Replace/restore categories** (existing `restore-categories.js`) include
   new domains with explicit selection; cancel/Undo restores exact previous
   state; credentials/device-local prefs excluded by default.
5. **Backup coverage map** updated (`backup-coverage.js`, diagnostics) so
   users see what is included/excluded; encrypted/full/compact backups handle
   new data and large diary slices; `MAX_IMPORT_BYTES` errors are clear/safe.
6. **Old backups** (v24 and earlier) import into current schema (migrations
   run/validate), with no new fields fabricated beyond empty defaults.
   Unknown future schema still rejected safely with clear message.
7. **Forward compatibility:** if an older app opens a newer backup, it must
   refuse safely rather than drop unknown data; current import version checks
   preserved.
8. **Android mirror** restores include new roots/slices with same timestamp
   conflict semantics and byte-identical checks in tests; large data stays
   within mirror budgets.

## 6. Schema activation gates (not satisfied in M0)

Before activating any migration:

- owner approval of exact shape/defaults/module default in the milestone spec;
- unit tests for migration from v24 (and vN−1) including corrupt/partial/legacy
  samples, idempotence, validation, unknown fields;
- import/export/merge/replace/restore/undo round-trip tests and encrypted
  backup compatibility; Android mirror restore test;
- split-storage slice atomic-write/orphan/recovery tests if used;
- backup size/large-dataset budget and performance tests;
- existing 5,000+ Node tests + 104 browser checks green plus new browser checks;
- honest migration report in-app if anything repaired/partially migrated;
- rollback plan in [15-migration-and-rollback-strategy.md](15-migration-and-rollback-strategy.md).
